-- Migration: Create accounts_imprest table for Staff Imprest / Petty Cash Advances
CREATE TABLE IF NOT EXISTS public.accounts_imprest (
    id TEXT PRIMARY KEY,
    imprest_no TEXT NOT NULL UNIQUE,
    transaction_date DATE NOT NULL,
    
    -- Staff details from vme_staff
    staff_id TEXT,
    staff_name TEXT NOT NULL,
    emp_code TEXT NOT NULL,
    department TEXT,
    designation TEXT,
    
    -- Staff Bank / Account details
    staff_bank_name TEXT,
    staff_account_no TEXT,
    staff_ifsc TEXT,
    staff_branch TEXT,
    staff_upi_id TEXT,
    staff_pan TEXT,
    
    -- Transaction details
    amount NUMERIC NOT NULL DEFAULT 0,
    amount_in_words TEXT,
    payment_mode TEXT NOT NULL, -- 'UPI' | 'NEFT' | 'RTGS' | 'CHEQUE' | 'CASH'
    
    -- Company Bank details
    company_bank_id TEXT,
    company_bank_name TEXT,
    company_account_no TEXT,
    company_ifsc TEXT,
    company_branch TEXT,
    
    -- Mode-specific fields (similar to Contra)
    reference_no TEXT,          -- UPI Ref ID or NEFT/RTGS UTR
    utr_no TEXT,
    cheque_no TEXT,
    cheque_date DATE,
    cheque_type TEXT,           -- 'A/C PAYEE' | 'BEARER' | 'ORDER'
    cheque_clearance_date DATE,
    cash_voucher_no TEXT,
    handed_over_by TEXT,
    handed_over_to TEXT,
    bank_charges NUMERIC DEFAULT 0,
    
    -- Metadata & Accounting
    purpose TEXT,
    remarks TEXT,
    cost_centre_id TEXT,
    cost_centre_name TEXT,
    status TEXT NOT NULL DEFAULT 'Pending', -- 'Pending' | 'Settled'
    outstanding_amount NUMERIC DEFAULT 0,
    settled_date DATE,
    settled_amount NUMERIC DEFAULT 0,
    attachment_url TEXT,
    attachment_name TEXT,
    created_by TEXT,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_accounts_imprest_date ON public.accounts_imprest(transaction_date);
CREATE INDEX IF NOT EXISTS idx_accounts_imprest_emp_code ON public.accounts_imprest(emp_code);
CREATE INDEX IF NOT EXISTS idx_accounts_imprest_status ON public.accounts_imprest(status);
CREATE INDEX IF NOT EXISTS idx_accounts_imprest_no ON public.accounts_imprest(imprest_no);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.accounts_imprest TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.accounts_imprest TO anon;
GRANT ALL ON public.accounts_imprest TO service_role;

ALTER TABLE public.accounts_imprest ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow authenticated and anon to manage accounts_imprest" ON public.accounts_imprest;
CREATE POLICY "Allow authenticated and anon to manage accounts_imprest" ON public.accounts_imprest FOR ALL USING (true) WITH CHECK (true);
