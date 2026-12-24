-- Phase 4 to 10: Complete Sub-Ledger, Inventory, BOM, Costing & Production Engine Schema

-- ============================================================================
-- PHASE 4: SUB-LEDGER BASELINE (AP / AR)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.vendor_sub_ledger (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    vendor_id UUID NOT NULL REFERENCES public.subcontractor_master(id) ON DELETE CASCADE,
    document_type TEXT NOT NULL, -- 'Bill', 'Payment', 'DebitNote'
    document_no TEXT NOT NULL,
    entry_date DATE NOT NULL,
    journal_entry_id UUID REFERENCES public.journal_entries(id) ON DELETE SET NULL,
    debit NUMERIC(15, 2) DEFAULT 0 NOT NULL,
    credit NUMERIC(15, 2) DEFAULT 0 NOT NULL,
    balance NUMERIC(15, 2) DEFAULT 0 NOT NULL,
    created_at TIMESTAMPTZ DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.customer_sub_ledger (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID NOT NULL REFERENCES public.project_master(id) ON DELETE CASCADE,
    document_type TEXT NOT NULL, -- 'Invoice', 'Receipt', 'CreditNote'
    document_no TEXT NOT NULL,
    entry_date DATE NOT NULL,
    journal_entry_id UUID REFERENCES public.journal_entries(id) ON DELETE SET NULL,
    debit NUMERIC(15, 2) DEFAULT 0 NOT NULL,
    credit NUMERIC(15, 2) DEFAULT 0 NOT NULL,
    balance NUMERIC(15, 2) DEFAULT 0 NOT NULL,
    created_at TIMESTAMPTZ DEFAULT now() NOT NULL
);

-- RLS for Sub-Ledgers
ALTER TABLE public.vendor_sub_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_sub_ledger ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Auth manage vendor_sub_ledger" ON public.vendor_sub_ledger FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Auth manage customer_sub_ledger" ON public.customer_sub_ledger FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- ============================================================================
-- PHASE 5: INVENTORY FOUNDATION
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.item_master (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    item_code TEXT UNIQUE NOT NULL,
    item_name TEXT NOT NULL,
    item_group TEXT NOT NULL, -- 'Raw Material', 'Finished Good', 'Consumable'
    unit_of_measure TEXT NOT NULL, -- 'm3', 'MT', 'Kg', 'Nos'
    standard_cost NUMERIC(15, 2) DEFAULT 0 NOT NULL,
    current_stock NUMERIC(15, 3) DEFAULT 0 NOT NULL,
    valuation_method TEXT DEFAULT 'StandardCost' CHECK (valuation_method IN ('StandardCost', 'MovingAverage', 'FIFO')),
    is_active BOOLEAN DEFAULT true NOT NULL,
    created_at TIMESTAMPTZ DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.stock_ledger (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    item_id UUID NOT NULL REFERENCES public.item_master(id) ON DELETE CASCADE,
    movement_type TEXT NOT NULL, -- 'GRN', 'IssueToProduction', 'FinishedGoodsReceipt', 'Adjustment'
    reference_no TEXT NOT NULL,
    movement_date DATE NOT NULL,
    quantity NUMERIC(15, 3) NOT NULL, -- Positive for IN, Negative for OUT
    unit_cost NUMERIC(15, 2) NOT NULL,
    total_value NUMERIC(15, 2) NOT NULL,
    journal_entry_id UUID REFERENCES public.journal_entries(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT now() NOT NULL
);

ALTER TABLE public.item_master ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stock_ledger ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Auth manage item_master" ON public.item_master FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Auth manage stock_ledger" ON public.stock_ledger FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- Trigger to update current_stock in item_master automatically
CREATE OR REPLACE FUNCTION update_item_stock() RETURNS TRIGGER AS $$
BEGIN
    UPDATE public.item_master 
    SET current_stock = current_stock + NEW.quantity
    WHERE id = NEW.item_id;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trigger_update_item_stock
AFTER INSERT ON public.stock_ledger
FOR EACH ROW EXECUTE FUNCTION update_item_stock();

-- ============================================================================
-- PHASE 6: BILL OF MATERIALS (BOM) & ROUTING
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.bom_master (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    finished_good_id UUID NOT NULL REFERENCES public.item_master(id) ON DELETE CASCADE,
    bom_version TEXT NOT NULL DEFAULT 'V1',
    description TEXT,
    total_standard_cost NUMERIC(15, 2) DEFAULT 0 NOT NULL,
    is_active BOOLEAN DEFAULT true NOT NULL,
    created_at TIMESTAMPTZ DEFAULT now() NOT NULL,
    UNIQUE(finished_good_id, bom_version)
);

CREATE TABLE IF NOT EXISTS public.bom_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    bom_id UUID NOT NULL REFERENCES public.bom_master(id) ON DELETE CASCADE,
    component_item_id UUID NOT NULL REFERENCES public.item_master(id) ON DELETE RESTRICT,
    quantity_required NUMERIC(15, 3) NOT NULL,
    unit_cost NUMERIC(15, 2) NOT NULL,
    total_cost NUMERIC(15, 2) NOT NULL,
    created_at TIMESTAMPTZ DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS public.routing_operations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    bom_id UUID NOT NULL REFERENCES public.bom_master(id) ON DELETE CASCADE,
    operation_sequence INT NOT NULL,
    operation_name TEXT NOT NULL, -- e.g., 'Casting', 'Moulding', 'Demoulding'
    cost_center_id UUID REFERENCES public.cost_centre_master(id) ON DELETE SET NULL,
    standard_labor_hours NUMERIC(10, 2) DEFAULT 0 NOT NULL,
    standard_labor_rate NUMERIC(15, 2) DEFAULT 0 NOT NULL,
    standard_overhead_rate NUMERIC(15, 2) DEFAULT 0 NOT NULL,
    total_operation_cost NUMERIC(15, 2) DEFAULT 0 NOT NULL,
    created_at TIMESTAMPTZ DEFAULT now() NOT NULL
);

ALTER TABLE public.bom_master ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bom_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.routing_operations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Auth manage bom_master" ON public.bom_master FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Auth manage bom_items" ON public.bom_items FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Auth manage routing_operations" ON public.routing_operations FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- Function for BOM Standard Cost Rollup
CREATE OR REPLACE FUNCTION calculate_bom_standard_cost(target_bom_id UUID) RETURNS NUMERIC AS $$
DECLARE
    mat_cost NUMERIC := 0;
    op_cost NUMERIC := 0;
    grand_total NUMERIC := 0;
BEGIN
    SELECT COALESCE(SUM(total_cost), 0) INTO mat_cost FROM public.bom_items WHERE bom_id = target_bom_id;
    SELECT COALESCE(SUM(total_operation_cost), 0) INTO op_cost FROM public.routing_operations WHERE bom_id = target_bom_id;
    
    grand_total := mat_cost + op_cost;

    UPDATE public.bom_master SET total_standard_cost = grand_total WHERE id = target_bom_id;
    
    -- Also update target finished_good item standard_cost
    UPDATE public.item_master SET standard_cost = grand_total 
    WHERE id = (SELECT finished_good_id FROM public.bom_master WHERE id = target_bom_id);

    RETURN grand_total;
END;
$$ LANGUAGE plpgsql;

-- ============================================================================
-- PHASE 7 & 8: PRODUCTION ORDERS & FINANCIAL COSTING LIFECYCLE
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.production_orders_costing (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    order_no TEXT UNIQUE NOT NULL,
    finished_good_id UUID NOT NULL REFERENCES public.item_master(id) ON DELETE RESTRICT,
    bom_id UUID REFERENCES public.bom_master(id) ON DELETE RESTRICT,
    target_quantity NUMERIC(15, 3) NOT NULL,
    completed_quantity NUMERIC(15, 3) DEFAULT 0 NOT NULL,
    status TEXT NOT NULL DEFAULT 'Created' CHECK (status IN ('Created', 'Released', 'In-Progress', 'Completed', 'Closed')),
    
    -- Financial Accumulators
    actual_material_cost NUMERIC(15, 2) DEFAULT 0 NOT NULL,
    actual_labor_cost NUMERIC(15, 2) DEFAULT 0 NOT NULL,
    actual_overhead_cost NUMERIC(15, 2) DEFAULT 0 NOT NULL,
    standard_total_cost NUMERIC(15, 2) DEFAULT 0 NOT NULL,
    
    -- Variances calculated on Order Closure
    material_price_variance NUMERIC(15, 2) DEFAULT 0 NOT NULL,
    material_usage_variance NUMERIC(15, 2) DEFAULT 0 NOT NULL,
    labor_efficiency_variance NUMERIC(15, 2) DEFAULT 0 NOT NULL,
    overhead_variance NUMERIC(15, 2) DEFAULT 0 NOT NULL,
    
    created_at TIMESTAMPTZ DEFAULT now() NOT NULL
);

ALTER TABLE public.production_orders_costing ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Auth manage production_orders_costing" ON public.production_orders_costing FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- ============================================================================
-- PHASE 9: PERIOD-END COSTING RUN LOGS
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.costing_run_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    run_date DATE NOT NULL,
    period_id UUID NOT NULL REFERENCES public.fiscal_periods(id) ON DELETE RESTRICT,
    orders_closed INT DEFAULT 0 NOT NULL,
    total_variance_posted NUMERIC(15, 2) DEFAULT 0 NOT NULL,
    status TEXT DEFAULT 'Completed' NOT NULL,
    created_at TIMESTAMPTZ DEFAULT now() NOT NULL
);

ALTER TABLE public.costing_run_logs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Auth manage costing_run_logs" ON public.costing_run_logs FOR ALL TO authenticated USING (true) WITH CHECK (true);
