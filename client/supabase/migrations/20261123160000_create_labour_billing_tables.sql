-- ==============================================================================
-- Unified Master Migration: Single Table "labour_bills_overall" & Cloud Storage
-- ==============================================================================

-- 1. Rename nmr_labour_bills to labour_bills_overall (if it exists)
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.tables 
        WHERE table_schema = 'public' AND table_name = 'nmr_labour_bills'
    ) AND NOT EXISTS (
        SELECT 1 FROM information_schema.tables 
        WHERE table_schema = 'public' AND table_name = 'labour_bills_overall'
    ) THEN
        ALTER TABLE public.nmr_labour_bills RENAME TO labour_bills_overall;
    END IF;
END $$;

-- 2. Drop the redundant duplicate table labour_bills (all bills are unified into labour_bills_overall)
DROP TABLE IF EXISTS public.labour_bills CASCADE;

-- 3. Create labour_bills_overall if not exists
CREATE TABLE IF NOT EXISTS public.labour_bills_overall (
    id TEXT PRIMARY KEY,
    bill_no TEXT NOT NULL UNIQUE,
    bill_date DATE NOT NULL,
    billing_period_start DATE NOT NULL,
    billing_period_end DATE NOT NULL,
    department TEXT NOT NULL,
    work_order_no TEXT NOT NULL,
    work_order_id TEXT,
    contractor_id TEXT,
    company_name TEXT NOT NULL,
    company_address TEXT,
    company_gstin TEXT,
    subcontractor_name TEXT NOT NULL,
    subcontractor_so TEXT,
    subcontractor_address TEXT,
    subcontractor_gstin TEXT,
    subcontractor_pan TEXT,
    items JSONB NOT NULL DEFAULT '[]'::jsonb,
    other_deductions JSONB DEFAULT '[]'::jsonb,
    total_other_deductions NUMERIC(15, 2) DEFAULT 0,
    sub_total NUMERIC(15, 2) NOT NULL DEFAULT 0,
    total NUMERIC(15, 2) NOT NULL DEFAULT 0,
    tds_pct NUMERIC(5, 2) DEFAULT 1,
    tds_amount NUMERIC(15, 2) DEFAULT 0,
    retention_pct NUMERIC(5, 2) DEFAULT 0,
    retention_amount NUMERIC(15, 2) DEFAULT 0,
    round_off NUMERIC(15, 2) DEFAULT 0,
    grand_total NUMERIC(15, 2) NOT NULL DEFAULT 0,
    grand_total_words TEXT,
    status TEXT NOT NULL DEFAULT 'Draft',
    created_by TEXT,
    hr_approved_at TIMESTAMPTZ,
    hr_approved_by TEXT,
    accounts_approved_at TIMESTAMPTZ,
    accounts_approved_by TEXT,
    rejection_reason TEXT,
    rejected_at TIMESTAMPTZ,
    rejected_by TEXT,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);

-- Performance Indexes
CREATE INDEX IF NOT EXISTS idx_labour_bills_overall_bill_no ON public.labour_bills_overall(bill_no);
CREATE INDEX IF NOT EXISTS idx_labour_bills_overall_dept ON public.labour_bills_overall(department);
CREATE INDEX IF NOT EXISTS idx_labour_bills_overall_status ON public.labour_bills_overall(status);
CREATE INDEX IF NOT EXISTS idx_labour_bills_overall_dates ON public.labour_bills_overall(bill_date, billing_period_start, billing_period_end);

-- Enable RLS
ALTER TABLE public.labour_bills_overall ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow authenticated full access to labour_bills_overall" ON public.labour_bills_overall;
CREATE POLICY "Allow authenticated full access to labour_bills_overall" 
    ON public.labour_bills_overall 
    FOR ALL 
    TO authenticated 
    USING (true) 
    WITH CHECK (true);

DROP POLICY IF EXISTS "Allow anon full access to labour_bills_overall" ON public.labour_bills_overall;
CREATE POLICY "Allow anon full access to labour_bills_overall" 
    ON public.labour_bills_overall 
    FOR ALL 
    TO anon, public 
    USING (true) 
    WITH CHECK (true);

GRANT ALL ON public.labour_bills_overall TO anon, authenticated, service_role;

-- 4. Backward-compatible view for old queries
CREATE OR REPLACE VIEW public.nmr_labour_bills AS 
SELECT * FROM public.labour_bills_overall;

-- 5. Create table for Project Production Piece Rates
CREATE TABLE IF NOT EXISTS public.project_production_rates (
    project_code TEXT PRIMARY KEY,
    project_id TEXT,
    project_name TEXT,
    steel_rate NUMERIC(10, 2) NOT NULL DEFAULT 5,
    mould_rate NUMERIC(10, 2) NOT NULL DEFAULT 350,
    concrete_rate NUMERIC(10, 2) NOT NULL DEFAULT 150,
    mould_rates JSONB NOT NULL DEFAULT '[]'::jsonb,
    updated_at TIMESTAMPTZ DEFAULT now()
);

ALTER TABLE public.project_production_rates ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow authenticated full access to project_production_rates" ON public.project_production_rates;
CREATE POLICY "Allow authenticated full access to project_production_rates" 
    ON public.project_production_rates FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow anon full access to project_production_rates" ON public.project_production_rates;
CREATE POLICY "Allow anon full access to project_production_rates" 
    ON public.project_production_rates FOR ALL TO anon, public USING (true) WITH CHECK (true);

GRANT ALL ON public.project_production_rates TO anon, authenticated, service_role;

-- 6. Password reset function for Admin User Management
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE OR REPLACE FUNCTION public.admin_set_user_password(_user_id uuid, _new_password text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth, extensions AS $$
BEGIN
  UPDATE auth.users
  SET encrypted_password = extensions.crypt(_new_password, extensions.gen_salt('bf')),
      updated_at = now()
  WHERE id = _user_id;
  RETURN FOUND;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_set_user_password(_new_password text, _user_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth, extensions AS $$
BEGIN
  UPDATE auth.users
  SET encrypted_password = extensions.crypt(_new_password, extensions.gen_salt('bf')),
      updated_at = now()
  WHERE id = _user_id;
  RETURN FOUND;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_set_user_password(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_set_user_password(uuid, text) TO authenticated, anon;
REVOKE ALL ON FUNCTION public.admin_set_user_password(text, uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_set_user_password(text, uuid) TO authenticated, anon;

-- 7. Enable Realtime broadcast
DO $$
BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.labour_bills_overall;
    ALTER PUBLICATION supabase_realtime ADD TABLE public.project_production_rates;
EXCEPTION
    WHEN duplicate_object THEN NULL;
    WHEN undefined_object THEN NULL;
END $$;
