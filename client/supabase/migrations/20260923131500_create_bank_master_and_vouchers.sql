-- Migration to create bank_master and bank_vouchers tables in Supabase
-- This enables live multi-user database storage for Bank Master, Bank Vouchers, and Bank Ledger.

-- 1. Create bank_master table
CREATE TABLE IF NOT EXISTS public.bank_master (
    id TEXT PRIMARY KEY,
    bank_name TEXT NOT NULL,
    account_name TEXT NOT NULL,
    account_number TEXT NOT NULL,
    masked_account_number TEXT,
    branch TEXT,
    ifsc TEXT,
    account_type TEXT DEFAULT 'Current Account',
    opening_balance NUMERIC DEFAULT 0,
    opening_balance_date DATE DEFAULT CURRENT_DATE,
    ledger_account_id TEXT,
    ledger_account_name TEXT,
    status TEXT DEFAULT 'Active',
    remarks TEXT,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);

-- Row Level Security & Permissions for bank_master
GRANT SELECT, INSERT, UPDATE, DELETE ON public.bank_master TO authenticated;
GRANT ALL ON public.bank_master TO service_role;
ALTER TABLE public.bank_master ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow authenticated to manage bank_master" ON public.bank_master;
CREATE POLICY "Allow authenticated to manage bank_master" ON public.bank_master
    FOR ALL TO authenticated
    USING (true)
    WITH CHECK (true);

-- 2. Create bank_vouchers table
CREATE TABLE IF NOT EXISTS public.bank_vouchers (
    id TEXT PRIMARY KEY,
    voucher_no TEXT NOT NULL,
    voucher_type TEXT NOT NULL, -- 'RECEIPT' | 'PAYMENT'
    transaction_date DATE NOT NULL,
    valid_date DATE,
    bank_account_id TEXT NOT NULL,
    bank_name TEXT NOT NULL,
    account_number TEXT,
    party_id TEXT,
    party_name TEXT NOT NULL,
    party_type TEXT,
    amount NUMERIC NOT NULL DEFAULT 0,
    payment_mode TEXT NOT NULL,
    reference_no TEXT,
    cost_centre_id TEXT,
    cost_centre_name TEXT,
    project_id TEXT,
    project_name TEXT,
    payment_category TEXT,
    payment_sub_type TEXT,
    invoice_id TEXT,
    invoice_reference TEXT,
    purpose TEXT NOT NULL,
    accounting_ledger_id TEXT,
    accounting_ledger_name TEXT,
    status TEXT NOT NULL DEFAULT 'Pending', -- 'Pending' | 'Reconciled' | 'Posted' | 'Cancelled'
    reconciliation_status TEXT DEFAULT 'Unreconciled',
    bank_statement_date DATE,
    bank_statement_reference TEXT,
    reconciled_date DATE,
    reconciled_by TEXT,
    reconciled_notes TEXT,
    approved_by TEXT,
    approved_at TIMESTAMPTZ,
    approval_notes TEXT,
    created_by TEXT,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_by TEXT,
    updated_at TIMESTAMPTZ DEFAULT now(),
    posted_by TEXT,
    posted_at TIMESTAMPTZ,
    cancelled_by TEXT,
    cancelled_at TIMESTAMPTZ,
    cancellation_reason TEXT
);

-- Row Level Security & Permissions for bank_vouchers
GRANT SELECT, INSERT, UPDATE, DELETE ON public.bank_vouchers TO authenticated;
GRANT ALL ON public.bank_vouchers TO service_role;
ALTER TABLE public.bank_vouchers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow authenticated to manage bank_vouchers" ON public.bank_vouchers;
CREATE POLICY "Allow authenticated to manage bank_vouchers" ON public.bank_vouchers
    FOR ALL TO authenticated
    USING (true)
    WITH CHECK (true);

-- Create indexes for fast querying in live environment
CREATE INDEX IF NOT EXISTS idx_bank_master_status ON public.bank_master(status);
CREATE INDEX IF NOT EXISTS idx_bank_vouchers_bank_account ON public.bank_vouchers(bank_account_id);
CREATE INDEX IF NOT EXISTS idx_bank_vouchers_transaction_date ON public.bank_vouchers(transaction_date);
CREATE INDEX IF NOT EXISTS idx_bank_vouchers_status ON public.bank_vouchers(status);
CREATE INDEX IF NOT EXISTS idx_bank_vouchers_voucher_no ON public.bank_vouchers(voucher_no);
