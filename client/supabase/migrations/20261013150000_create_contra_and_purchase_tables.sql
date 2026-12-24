-- Migration: Consolidated Contra Vouchers, Bill Allocations, and Credit/Debit Notes
-- Combines core contra, enhanced deposit/withdrawal attributes, and purchase accounting

-- 1. Contra Vouchers Table
CREATE TABLE IF NOT EXISTS public.contra_vouchers (
    id TEXT PRIMARY KEY,
    contra_no TEXT NOT NULL UNIQUE,
    contra_type TEXT NOT NULL, -- 'CASH_DEPOSIT' | 'CASH_WITHDRAWAL' | 'ACCOUNT_TRANSFER'
    transaction_date DATE NOT NULL,
    value_date DATE NOT NULL,
    amount NUMERIC NOT NULL DEFAULT 0,
    
    -- Cash Deposit Specifics & Multi-mode Enhancements
    depositor_name TEXT,
    depositor_phone TEXT,
    destination_bank_id TEXT,
    destination_bank_name TEXT,
    destination_account_no TEXT,
    destination_ifsc TEXT,
    destination_branch TEXT,
    deposit_ref_no TEXT,
    cash_denominations JSONB,
    deposit_mode TEXT,          -- 'Cash Challan / CDM' | 'Cheque' | 'DD' | 'NEFT/RTGS/IMPS' | 'Direct Cash'
    deposit_channel TEXT,       -- 'COUNTER' | 'CDM'
    deposit_slip_no TEXT,
    realization_date DATE,
    cheque_status TEXT,         -- 'Realized' | 'Pending' | 'Bounced'
    drawer_name TEXT,
    drawer_bank TEXT,
    drawer_branch TEXT,
    remitter_name TEXT,
    remitter_bank TEXT,
    remitter_account_no TEXT,
    remitter_ifsc TEXT,
    utr_no TEXT,
    dd_payable_at TEXT,
    dd_issuing_bank TEXT,
    
    -- Cash Withdrawal Specifics & Multi-mode Enhancements
    withdrawal_method TEXT,     -- 'ATM' | 'CHEQUE' | 'DEMAND_DRAFT' | 'BANK_COUNTER' | 'OTHER'
    cheque_type TEXT,           -- 'SELF' | 'BEARER' | 'ORDER'
    source_bank_id TEXT,
    source_bank_name TEXT,
    source_account_no TEXT,
    source_ifsc TEXT,
    cheque_no TEXT,
    cheque_date DATE,
    payee_name TEXT,
    atm_txn_ref TEXT,
    card_last_four TEXT,
    atm_location TEXT,
    terminal_id TEXT,
    dd_no TEXT,
    dd_date DATE,
    dd_beneficiary TEXT,
    bank_charges NUMERIC DEFAULT 0,
    counter_slip_no TEXT,
    authorized_person TEXT,
    id_proof_details TEXT,
    recipient_name TEXT,
    beneficiary_name TEXT,
    beneficiary_account_no TEXT,
    beneficiary_ifsc TEXT,
    mode_description TEXT,
    
    -- Account Transfer Specifics
    transfer_mode TEXT,         -- 'NEFT' | 'RTGS' | 'IMPS' | 'INTERNAL' | 'CHEQUE'
    transfer_ref_no TEXT,
    
    -- Accounting Ledger Postings & Audit
    ledger_debit TEXT,
    ledger_credit TEXT,
    cost_centre_id TEXT,
    cost_centre_name TEXT,
    purpose TEXT,
    remarks TEXT,
    attachment_url TEXT,
    attachment_name TEXT,
    status TEXT NOT NULL DEFAULT 'Confirmed', -- 'Confirmed' | 'Pending' | 'Cancelled'
    audit_trail JSONB DEFAULT '[]'::jsonb,
    created_by TEXT,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_by TEXT,
    updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_contra_vouchers_type ON public.contra_vouchers(contra_type);
CREATE INDEX IF NOT EXISTS idx_contra_vouchers_date ON public.contra_vouchers(transaction_date);
CREATE INDEX IF NOT EXISTS idx_contra_vouchers_no ON public.contra_vouchers(contra_no);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.contra_vouchers TO authenticated;
GRANT ALL ON public.contra_vouchers TO service_role;
ALTER TABLE public.contra_vouchers ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow authenticated to manage contra_vouchers" ON public.contra_vouchers;
CREATE POLICY "Allow authenticated to manage contra_vouchers" ON public.contra_vouchers FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- 2. Bill-to-Bill Payment Allocations Table
CREATE TABLE IF NOT EXISTS public.purchase_bill_allocations (
    id TEXT PRIMARY KEY,
    payment_voucher_id TEXT,
    payment_voucher_no TEXT,
    invoice_id TEXT NOT NULL,
    invoice_number TEXT NOT NULL,
    vendor_id TEXT,
    vendor_name TEXT NOT NULL,
    allocated_amount NUMERIC NOT NULL DEFAULT 0,
    allocation_date DATE NOT NULL DEFAULT CURRENT_DATE,
    reference_no TEXT,
    remarks TEXT,
    created_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_purchase_bill_alloc_invoice ON public.purchase_bill_allocations(invoice_id);
CREATE INDEX IF NOT EXISTS idx_purchase_bill_alloc_voucher ON public.purchase_bill_allocations(payment_voucher_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.purchase_bill_allocations TO authenticated;
GRANT ALL ON public.purchase_bill_allocations TO service_role;
ALTER TABLE public.purchase_bill_allocations ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow authenticated to manage purchase_bill_allocations" ON public.purchase_bill_allocations;
CREATE POLICY "Allow authenticated to manage purchase_bill_allocations" ON public.purchase_bill_allocations FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- 3. Credit Notes & Debit Notes Table
CREATE TABLE IF NOT EXISTS public.purchase_credit_debit_notes (
    id TEXT PRIMARY KEY,
    note_no TEXT NOT NULL UNIQUE,
    note_type TEXT NOT NULL, -- 'DEBIT_NOTE' | 'CREDIT_NOTE'
    note_date DATE NOT NULL,
    invoice_id TEXT,
    invoice_number TEXT NOT NULL,
    po_number TEXT,
    vendor_id TEXT,
    vendor_name TEXT NOT NULL,
    reason TEXT NOT NULL, -- 'Purchase Return' | 'Rate Difference' | 'Short Quantity' | 'Discount / Rebate' | 'Damaged Material' | 'Other'
    taxable_amount NUMERIC NOT NULL DEFAULT 0,
    cgst_amount NUMERIC DEFAULT 0,
    sgst_amount NUMERIC DEFAULT 0,
    igst_amount NUMERIC DEFAULT 0,
    total_amount NUMERIC NOT NULL DEFAULT 0,
    items JSONB,
    remarks TEXT,
    status TEXT NOT NULL DEFAULT 'Active',
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_purchase_cdn_type ON public.purchase_credit_debit_notes(note_type);
CREATE INDEX IF NOT EXISTS idx_purchase_cdn_invoice ON public.purchase_credit_debit_notes(invoice_number);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.purchase_credit_debit_notes TO authenticated;
GRANT ALL ON public.purchase_credit_debit_notes TO service_role;
ALTER TABLE public.purchase_credit_debit_notes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow authenticated to manage purchase_credit_debit_notes" ON public.purchase_credit_debit_notes;
CREATE POLICY "Allow authenticated to manage purchase_credit_debit_notes" ON public.purchase_credit_debit_notes FOR ALL TO authenticated USING (true) WITH CHECK (true);
