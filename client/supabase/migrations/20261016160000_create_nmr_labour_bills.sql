-- Migration: Create nmr_labour_bills table for centralized cross-module labour billing
-- Supports Wall Panel, HR, Accounts, Admin roles with real-time cloud synchronization

CREATE TABLE IF NOT EXISTS public.nmr_labour_bills (
    id TEXT PRIMARY KEY,
    bill_no TEXT NOT NULL UNIQUE,
    bill_date DATE NOT NULL,
    billing_period_start DATE NOT NULL,
    billing_period_end DATE NOT NULL,
    department TEXT NOT NULL,
    work_order_id TEXT,
    work_order_no TEXT,
    contractor_id TEXT,
    
    -- Company Details
    company_name TEXT,
    company_address TEXT,
    company_gstin TEXT,

    -- Subcontractor Details
    subcontractor_name TEXT,
    subcontractor_so TEXT,
    subcontractor_address TEXT,
    subcontractor_gstin TEXT,
    subcontractor_pan TEXT,

    -- Line Items & Deductions (JSONB)
    items JSONB NOT NULL DEFAULT '[]'::jsonb,
    other_deductions JSONB DEFAULT '[]'::jsonb,
    total_other_deductions NUMERIC(15, 2) DEFAULT 0,

    -- Financial Totals & Tax
    sub_total NUMERIC(15, 2) DEFAULT 0,
    total NUMERIC(15, 2) DEFAULT 0,
    tds_pct NUMERIC(5, 2) DEFAULT 1,
    tds_amount NUMERIC(15, 2) DEFAULT 0,
    retention_pct NUMERIC(5, 2) DEFAULT 0,
    retention_amount NUMERIC(15, 2) DEFAULT 0,
    round_off NUMERIC(15, 2) DEFAULT 0,
    grand_total NUMERIC(15, 2) DEFAULT 0,
    grand_total_words TEXT,
    net_payable_total NUMERIC(15, 2) DEFAULT 0,

    -- Status & Workflow
    status TEXT NOT NULL DEFAULT 'Draft',
    created_by TEXT,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now(),

    -- Approvals & Rejections
    hr_approved_at TIMESTAMPTZ,
    hr_approved_by TEXT,
    accounts_approved_at TIMESTAMPTZ,
    accounts_approved_by TEXT,
    rejected_at TIMESTAMPTZ,
    rejected_by TEXT,
    rejection_reason TEXT
);

-- Performance Indexes
CREATE INDEX IF NOT EXISTS idx_nmr_labour_bills_bill_no ON public.nmr_labour_bills(bill_no);
CREATE INDEX IF NOT EXISTS idx_nmr_labour_bills_dept ON public.nmr_labour_bills(department);
CREATE INDEX IF NOT EXISTS idx_nmr_labour_bills_status ON public.nmr_labour_bills(status);
CREATE INDEX IF NOT EXISTS idx_nmr_labour_bills_created_at ON public.nmr_labour_bills(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_nmr_labour_bills_dates ON public.nmr_labour_bills(billing_period_start, billing_period_end);

-- Enable Row Level Security (RLS)
ALTER TABLE public.nmr_labour_bills ENABLE ROW LEVEL SECURITY;

-- Permissive policies for authenticated and anon users across all roles (Admin, HR, Accounts, Wall Panel)
DROP POLICY IF EXISTS "Allow authenticated full access to nmr_labour_bills" ON public.nmr_labour_bills;
CREATE POLICY "Allow authenticated full access to nmr_labour_bills" 
    ON public.nmr_labour_bills 
    FOR ALL 
    TO authenticated 
    USING (true) 
    WITH CHECK (true);

DROP POLICY IF EXISTS "Allow anon full access to nmr_labour_bills" ON public.nmr_labour_bills;
CREATE POLICY "Allow anon full access to nmr_labour_bills" 
    ON public.nmr_labour_bills 
    FOR ALL 
    TO anon, public 
    USING (true) 
    WITH CHECK (true);

-- Grant permissions to public roles
GRANT ALL ON public.nmr_labour_bills TO anon, authenticated, service_role;

-- Enable Realtime broadcast on nmr_labour_bills
DO $$
BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.nmr_labour_bills;
EXCEPTION
    WHEN duplicate_object THEN NULL;
    WHEN undefined_object THEN NULL;
END $$;
