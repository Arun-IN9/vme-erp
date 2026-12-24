-- Add columns to cost_centre_master
ALTER TABLE public.cost_centre_master
ADD COLUMN IF NOT EXISTS project_id UUID REFERENCES public.project_master(id) ON DELETE CASCADE,
ADD COLUMN IF NOT EXISTS budget_limit NUMERIC(15, 2) DEFAULT 0.00;

-- Add cost_centre_id to transaction tables
ALTER TABLE public.site_daily_purchases
ADD COLUMN IF NOT EXISTS cost_centre_id UUID REFERENCES public.cost_centre_master(id) ON DELETE SET NULL;

ALTER TABLE public.site_daily_nmr_reports
ADD COLUMN IF NOT EXISTS cost_centre_id UUID REFERENCES public.cost_centre_master(id) ON DELETE SET NULL;

ALTER TABLE public.site_daily_rate_reports
ADD COLUMN IF NOT EXISTS cost_centre_id UUID REFERENCES public.cost_centre_master(id) ON DELETE SET NULL;

ALTER TABLE public.site_daily_machinery_logs
ADD COLUMN IF NOT EXISTS cost_centre_id UUID REFERENCES public.cost_centre_master(id) ON DELETE SET NULL;

ALTER TABLE public.site_daily_cash_book
ADD COLUMN IF NOT EXISTS cost_centre_id UUID REFERENCES public.cost_centre_master(id) ON DELETE SET NULL;

ALTER TABLE public.site_daily_inward_log
ADD COLUMN IF NOT EXISTS cost_centre_id UUID REFERENCES public.cost_centre_master(id) ON DELETE SET NULL;

-- Create ledger table
CREATE TABLE IF NOT EXISTS public.cost_ledger_entries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    cost_centre_id UUID NOT NULL REFERENCES public.cost_centre_master(id) ON DELETE CASCADE,
    source_table TEXT NOT NULL,
    source_id UUID NOT NULL,
    date DATE NOT NULL,
    cost_category TEXT NOT NULL CHECK (cost_category IN ('RAW_MATERIAL', 'LABOUR', 'MACHINERY', 'TRANSPORT', 'OVERHEAD')),
    amount NUMERIC(15, 2) NOT NULL,
    transaction_type TEXT NOT NULL CHECK (transaction_type IN ('DEBIT', 'CREDIT')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Enable RLS and permissions on ledger
ALTER TABLE public.cost_ledger_entries ENABLE ROW LEVEL SECURITY;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cost_ledger_entries TO authenticated;
GRANT ALL ON public.cost_ledger_entries TO service_role;

CREATE POLICY "Authenticated access cost_ledger_entries" ON public.cost_ledger_entries
    FOR ALL TO authenticated USING (auth.uid() IS NOT NULL) WITH CHECK (auth.uid() IS NOT NULL);




-- Create trigger function to sync transactions to ledger
CREATE OR REPLACE FUNCTION public.sync_transaction_to_ledger_fn()
RETURNS TRIGGER AS $$
DECLARE
    v_category TEXT;
    v_amount NUMERIC(15, 2);
    v_type TEXT := 'DEBIT'; -- Default debit increases cost
BEGIN
    -- On delete, remove ledger entry
    IF TG_OP = 'DELETE' THEN
        DELETE FROM public.cost_ledger_entries
        WHERE source_table = TG_TABLE_NAME AND source_id = OLD.id;
        RETURN OLD;
    END IF;

    -- If cost_centre_id is NULL, delete any existing ledger entry and exit
    IF NEW.cost_centre_id IS NULL THEN
        DELETE FROM public.cost_ledger_entries
        WHERE source_table = TG_TABLE_NAME AND source_id = NEW.id;
        RETURN NEW;
    END IF;

    -- Determine category and amount
    IF TG_TABLE_NAME = 'site_daily_purchases' THEN
        v_category := 'RAW_MATERIAL';
        v_amount := NEW.qty * NEW.rate;
    ELSIF TG_TABLE_NAME = 'site_daily_nmr_reports' THEN
        v_category := 'LABOUR';
        v_amount := NEW.qty * NEW.rate;
    ELSIF TG_TABLE_NAME = 'site_daily_rate_reports' THEN
        v_category := 'LABOUR';
        v_amount := NEW.qty * NEW.rate;
    ELSIF TG_TABLE_NAME = 'site_daily_machinery_logs' THEN
        v_category := 'MACHINERY';
        v_amount := NEW.qty * NEW.rate;
    ELSIF TG_TABLE_NAME = 'site_daily_cash_book' THEN
        -- In Cash Book, Debit matches standard overheads, Credit is outgoing payment/expense
        -- If amount_cr > 0 it is an expense, so DEBIT cost ledger
        -- If amount_dt > 0 it might be receipt/income, we could handle it as CREDIT to cost ledger
        IF NEW.amount_cr > 0 THEN
            v_category := 'OVERHEAD';
            v_amount := NEW.amount_cr;
            v_type := 'DEBIT';
        ELSIF NEW.amount_dt > 0 THEN
            v_category := 'OVERHEAD';
            v_amount := NEW.amount_dt;
            v_type := 'CREDIT';
        ELSE
            -- No financial value, remove from ledger if exists
            DELETE FROM public.cost_ledger_entries
            WHERE source_table = TG_TABLE_NAME AND source_id = NEW.id;
            RETURN NEW;
        END IF;
    ELSIF TG_TABLE_NAME = 'site_daily_inward_log' THEN
        v_category := 'RAW_MATERIAL';
        v_amount := NEW.qty * NEW.rate;
    END IF;

    -- Standard upsert by source_table and source_id helper
    IF EXISTS (SELECT 1 FROM public.cost_ledger_entries WHERE source_table = TG_TABLE_NAME AND source_id = NEW.id) THEN
        UPDATE public.cost_ledger_entries
        SET cost_centre_id = NEW.cost_centre_id,
            date = NEW.date,
            cost_category = v_category,
            amount = v_amount,
            transaction_type = v_type
        WHERE source_table = TG_TABLE_NAME AND source_id = NEW.id;
    ELSE
        INSERT INTO public.cost_ledger_entries (cost_centre_id, source_table, source_id, date, cost_category, amount, transaction_type)
        VALUES (NEW.cost_centre_id, TG_TABLE_NAME, NEW.id, NEW.date, v_category, v_amount, v_type);
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Create ledger sync triggers on all transaction tables
DROP TRIGGER IF EXISTS trg_purchases_ledger_sync ON public.site_daily_purchases;
CREATE TRIGGER trg_purchases_ledger_sync
AFTER INSERT OR UPDATE OR DELETE ON public.site_daily_purchases
FOR EACH ROW EXECUTE FUNCTION public.sync_transaction_to_ledger_fn();

DROP TRIGGER IF EXISTS trg_nmr_ledger_sync ON public.site_daily_nmr_reports;
CREATE TRIGGER trg_nmr_ledger_sync
AFTER INSERT OR UPDATE OR DELETE ON public.site_daily_nmr_reports
FOR EACH ROW EXECUTE FUNCTION public.sync_transaction_to_ledger_fn();

DROP TRIGGER IF EXISTS trg_rate_ledger_sync ON public.site_daily_rate_reports;
CREATE TRIGGER trg_rate_ledger_sync
AFTER INSERT OR UPDATE OR DELETE ON public.site_daily_rate_reports
FOR EACH ROW EXECUTE FUNCTION public.sync_transaction_to_ledger_fn();

DROP TRIGGER IF EXISTS trg_machinery_ledger_sync ON public.site_daily_machinery_logs;
CREATE TRIGGER trg_machinery_ledger_sync
AFTER INSERT OR UPDATE OR DELETE ON public.site_daily_machinery_logs
FOR EACH ROW EXECUTE FUNCTION public.sync_transaction_to_ledger_fn();

DROP TRIGGER IF EXISTS trg_cash_book_ledger_sync ON public.site_daily_cash_book;
CREATE TRIGGER trg_cash_book_ledger_sync
AFTER INSERT OR UPDATE OR DELETE ON public.site_daily_cash_book
FOR EACH ROW EXECUTE FUNCTION public.sync_transaction_to_ledger_fn();

DROP TRIGGER IF EXISTS trg_inward_ledger_sync ON public.site_daily_inward_log;
CREATE TRIGGER trg_inward_ledger_sync
AFTER INSERT OR UPDATE OR DELETE ON public.site_daily_inward_log
FOR EACH ROW EXECUTE FUNCTION public.sync_transaction_to_ledger_fn();


-- Create trigger function to allocate cost when a project element is Casted (marked completed in factory)
CREATE OR REPLACE FUNCTION public.allocate_casted_element_cost_fn()
RETURNS TRIGGER AS $$
DECLARE
    v_proj_id UUID;
    v_proj_cc_id UUID;
    v_fact_cc_id UUID;
    
    v_volume NUMERIC(15, 2) := 0;
    v_rebar NUMERIC(15, 2) := 0;
    v_strands NUMERIC(15, 2) := 0;
    
    v_concrete_rate NUMERIC(15, 2) := 5000.00;
    v_steel_rate NUMERIC(15, 2) := 62000.00; -- Rate is per Tonne in DB (e.g. ₹62,000)
    v_strand_rate NUMERIC(15, 2) := 82000.00;
    
    v_concrete_cost NUMERIC(15, 2) := 0;
    v_steel_cost NUMERIC(15, 2) := 0;
    v_strand_cost NUMERIC(15, 2) := 0;
    v_total_cost NUMERIC(15, 2) := 0;
BEGIN
    -- On delete or if status changed away from 'Casted', remove any allocation entries
    IF TG_OP = 'DELETE' OR (TG_OP = 'UPDATE' AND OLD.status = 'Casted' AND NEW.status != 'Casted') THEN
        DELETE FROM public.cost_ledger_entries
        WHERE (source_table = 'project_elements' OR source_table = 'project_elements_credit') AND source_id = OLD.id;
        RETURN OLD;
    END IF;

    -- Only proceed if status is Casted
    IF NEW.status != 'Casted' THEN
        RETURN NEW;
    END IF;

    -- 1. Find Project ID
    SELECT id INTO v_proj_id 
    FROM public.project_master 
    WHERE project_code = NEW.project_code 
    LIMIT 1;

    IF v_proj_id IS NULL THEN
        RETURN NEW;
    END IF;

    -- 2. Find Project Site / Erection Cost Centre
    SELECT id INTO v_proj_cc_id
    FROM public.cost_centre_master
    WHERE project_id = v_proj_id AND type = 'Site'
    LIMIT 1;

    IF v_proj_cc_id IS NULL THEN
        SELECT id INTO v_proj_cc_id
        FROM public.cost_centre_master
        WHERE project_id = v_proj_id
        LIMIT 1;
    END IF;

    -- 3. Find Factory Stock Cost Centre
    SELECT id INTO v_fact_cc_id
    FROM public.cost_centre_master
    WHERE type = 'Factory' OR cost_centre_id = 'FACTORY_STOCK'
    ORDER BY created_at
    LIMIT 1;

    -- If either cost centre is missing, skip allocation
    IF v_proj_cc_id IS NULL OR v_fact_cc_id IS NULL THEN
        RETURN NEW;
    END IF;

    -- 4. Calculate actual theoretical raw materials consumed
    v_volume := COALESCE((NEW.mould_data->'paramValues'->>'volume')::numeric, 0.00);
    
    -- Steel / Reinforcement Weight (kg)
    SELECT COALESCE(SUM(val.value::text::numeric), 0.00) INTO v_rebar
    FROM jsonb_each(COALESCE(NEW.steel_data->'matValues', '{}'::jsonb)) val
    WHERE val.key LIKE '%rebar%' OR val.key LIKE '%steel%' OR val.key LIKE '%bar%' OR val.key LIKE '%dia%';

    -- Strands Weight (kg)
    SELECT COALESCE(SUM(val.value::text::numeric), 0.00) INTO v_strands
    FROM jsonb_each(COALESCE(NEW.steel_data->'matValues', '{}'::jsonb)) val
    WHERE val.key LIKE '%strand%' OR val.key LIKE '%wire%';

    -- 5. Fetch dynamic rates from rate_masters
    SELECT COALESCE(MIN(rate), 5000.00) INTO v_concrete_rate FROM public.rate_masters WHERE name ILIKE '%M40%' OR name ILIKE '%Concrete%' LIMIT 1;
    SELECT COALESCE(MIN(rate), 62000.00) INTO v_steel_rate FROM public.rate_masters WHERE category = 'Steel' AND name NOT ILIKE '%GST%' AND name NOT ILIKE '%strand%' LIMIT 1;
    SELECT COALESCE(MIN(rate), 82000.00) INTO v_strand_rate FROM public.rate_masters WHERE category = 'Steel' AND name ILIKE '%strand%' AND name NOT ILIKE '%GST%' LIMIT 1;

    IF v_rebar = 0 AND (NEW.steel_data->'paramValues'->>'steelDensity') IS NOT NULL THEN
        v_rebar := v_volume * (NEW.steel_data->'paramValues'->>'steelDensity')::numeric;
    END IF;

    -- Compute costs (Steel / strands rate is per Tonne in DB, so divide kg by 1000)
    v_concrete_cost := v_volume * v_concrete_rate;
    v_steel_cost := (v_rebar / 1000.00) * v_steel_rate;
    v_strand_cost := (v_strands / 1000.00) * v_strand_rate;
    
    v_total_cost := v_concrete_cost + v_steel_cost + v_strand_cost;

    IF v_total_cost <= 0 THEN
        RETURN NEW;
    END IF;

    -- 6. Post Allocation Ledger Entries
    -- Debit Project Cost Centre (increases project cost)
    IF EXISTS (SELECT 1 FROM public.cost_ledger_entries WHERE source_table = 'project_elements' AND source_id = NEW.id AND cost_centre_id = v_proj_cc_id) THEN
        UPDATE public.cost_ledger_entries
        SET amount = v_total_cost,
            date = COALESCE(NEW.casted_date::date, CURRENT_DATE)
        WHERE source_table = 'project_elements' AND source_id = NEW.id AND cost_centre_id = v_proj_cc_id;
    ELSE
        INSERT INTO public.cost_ledger_entries (cost_centre_id, source_table, source_id, date, cost_category, amount, transaction_type)
        VALUES (v_proj_cc_id, 'project_elements', NEW.id, COALESCE(NEW.casted_date::date, CURRENT_DATE), 'RAW_MATERIAL', v_total_cost, 'DEBIT');
    END IF;

    -- Credit Factory Cost Centre (deducts from factory inventory stock)
    IF EXISTS (SELECT 1 FROM public.cost_ledger_entries WHERE source_table = 'project_elements_credit' AND source_id = NEW.id) THEN
        UPDATE public.cost_ledger_entries
        SET amount = v_total_cost,
            date = COALESCE(NEW.casted_date::date, CURRENT_DATE)
        WHERE source_table = 'project_elements_credit' AND source_id = NEW.id;
    ELSE
        INSERT INTO public.cost_ledger_entries (cost_centre_id, source_table, source_id, date, cost_category, amount, transaction_type)
        VALUES (v_fact_cc_id, 'project_elements_credit', NEW.id, COALESCE(NEW.casted_date::date, CURRENT_DATE), 'RAW_MATERIAL', v_total_cost, 'CREDIT');
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Create trigger on project_elements
DROP TRIGGER IF EXISTS trg_element_casted_allocation ON public.project_elements;
CREATE TRIGGER trg_element_casted_allocation
AFTER UPDATE OF status OR DELETE ON public.project_elements
FOR EACH ROW EXECUTE FUNCTION public.allocate_casted_element_cost_fn();


-- ============================================================================
-- BACKFILL LEGACY DATA
-- ============================================================================

-- 1. Create a default Factory Stock Cost Centre if it doesn't exist
INSERT INTO public.cost_centre_master (id, cost_centre_id, cost_centre, type, status)
SELECT '00000000-0000-0000-0000-000000000001'::uuid, 'FACTORY_STOCK', 'Factory Stock / Raw Materials', 'Factory', 'Active'
WHERE NOT EXISTS (SELECT 1 FROM public.cost_centre_master WHERE cost_centre_id = 'FACTORY_STOCK');

-- 2. Create a default Site Cost Centre for each Project if none exists
INSERT INTO public.cost_centre_master (project_id, cost_centre_id, cost_centre, type, status)
SELECT pm.id, 'CC_' || pm.project_code, pm.project_name || ' - General Site', 'Site', 'Active'
FROM public.project_master pm
WHERE NOT EXISTS (SELECT 1 FROM public.cost_centre_master cc WHERE cc.project_id = pm.id);

-- 3. Link project master fields if missing
UPDATE public.project_master pm
SET site_costcentre = (SELECT id FROM public.cost_centre_master cc WHERE cc.project_id = pm.id AND cc.type = 'Site' LIMIT 1),
    factory_costcentre = '00000000-0000-0000-0000-000000000001'::uuid
WHERE site_costcentre IS NULL OR factory_costcentre IS NULL;

-- 4. Backfill existing site daily transactions matching work orders
UPDATE public.site_daily_purchases tx
SET cost_centre_id = cc.id
FROM public.work_orders wo
JOIN public.cost_centre_master cc ON cc.project_id = wo.project_id
WHERE tx.wo_id = wo.id AND tx.cost_centre_id IS NULL;

UPDATE public.site_daily_nmr_reports tx
SET cost_centre_id = cc.id
FROM public.work_orders wo
JOIN public.cost_centre_master cc ON cc.project_id = wo.project_id
WHERE tx.wo_id = wo.id AND tx.cost_centre_id IS NULL;

UPDATE public.site_daily_rate_reports tx
SET cost_centre_id = cc.id
FROM public.work_orders wo
JOIN public.cost_centre_master cc ON cc.project_id = wo.project_id
WHERE tx.wo_id = wo.id AND tx.cost_centre_id IS NULL;

UPDATE public.site_daily_machinery_logs tx
SET cost_centre_id = cc.id
FROM public.work_orders wo
JOIN public.cost_centre_master cc ON cc.project_id = wo.project_id
WHERE tx.wo_id = wo.id AND tx.cost_centre_id IS NULL;

-- 5. Fallback remaining NULL entries to the default factory stock cost centre
UPDATE public.site_daily_purchases SET cost_centre_id = '00000000-0000-0000-0000-000000000001'::uuid WHERE cost_centre_id IS NULL;
UPDATE public.site_daily_nmr_reports SET cost_centre_id = '00000000-0000-0000-0000-000000000001'::uuid WHERE cost_centre_id IS NULL;
UPDATE public.site_daily_rate_reports SET cost_centre_id = '00000000-0000-0000-0000-000000000001'::uuid WHERE cost_centre_id IS NULL;
UPDATE public.site_daily_machinery_logs SET cost_centre_id = '00000000-0000-0000-0000-000000000001'::uuid WHERE cost_centre_id IS NULL;
UPDATE public.site_daily_cash_book SET cost_centre_id = '00000000-0000-0000-0000-000000000001'::uuid WHERE cost_centre_id IS NULL;
UPDATE public.site_daily_inward_log SET cost_centre_id = '00000000-0000-0000-0000-000000000001'::uuid WHERE cost_centre_id IS NULL;

