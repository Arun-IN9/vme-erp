-- VME Precast ERP: Accounts Module Schema Migration

-- 1. Company Master Table
CREATE TABLE IF NOT EXISTS public.company_master (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    company_name TEXT NOT NULL,
    gstin TEXT NOT NULL,
    pan TEXT NOT NULL,
    tan TEXT,
    registered_address TEXT NOT NULL,
    state_code TEXT NOT NULL, -- e.g. "33" for Tamil Nadu
    registration_type TEXT NOT NULL DEFAULT 'Regular', -- 'Regular', 'Composition', 'SEZ'
    financial_year_start DATE NOT NULL,
    financial_year_end DATE NOT NULL,
    status TEXT DEFAULT 'Active',
    created_at TIMESTAMPTZ DEFAULT now() NOT NULL
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.company_master TO authenticated;
GRANT ALL ON public.company_master TO service_role;
ALTER TABLE public.company_master ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated can manage company_master" ON public.company_master FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- 2. Customer / Client Master Table
CREATE TABLE IF NOT EXISTS public.customer_master (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_name TEXT NOT NULL,
    gstin TEXT,
    pan TEXT,
    billing_address TEXT NOT NULL,
    site_address TEXT,
    state_code TEXT NOT NULL, -- Place of supply calculation
    payment_terms TEXT DEFAULT '30 Days',
    msme_status TEXT DEFAULT 'Non-MSME', -- 'Micro', 'Small', 'Medium', 'Non-MSME'
    is_govt BOOLEAN DEFAULT false, -- Drives GST TDS deductions
    credit_limit NUMERIC DEFAULT 0,
    status TEXT DEFAULT 'Active',
    created_at TIMESTAMPTZ DEFAULT now() NOT NULL
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.customer_master TO authenticated;
GRANT ALL ON public.customer_master TO service_role;
ALTER TABLE public.customer_master ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated can manage customer_master" ON public.customer_master FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- 3. Modify Project Master with accounts-centric details
ALTER TABLE public.project_master ADD COLUMN IF NOT EXISTS client_id UUID REFERENCES public.customer_master(id) ON DELETE SET NULL;
ALTER TABLE public.project_master ADD COLUMN IF NOT EXISTS site_state_code TEXT DEFAULT '33';
ALTER TABLE public.project_master ADD COLUMN IF NOT EXISTS contract_type TEXT DEFAULT 'Works Contract'; -- 'Works Contract', 'Pure Supply'
ALTER TABLE public.project_master ADD COLUMN IF NOT EXISTS start_date DATE;
ALTER TABLE public.project_master ADD COLUMN IF NOT EXISTS expected_end_date DATE;
ALTER TABLE public.project_master ADD COLUMN IF NOT EXISTS project_manager TEXT;
ALTER TABLE public.project_master ADD COLUMN IF NOT EXISTS budget_material NUMERIC DEFAULT 0;
ALTER TABLE public.project_master ADD COLUMN IF NOT EXISTS budget_labor NUMERIC DEFAULT 0;
ALTER TABLE public.project_master ADD COLUMN IF NOT EXISTS budget_subcontract NUMERIC DEFAULT 0;
ALTER TABLE public.project_master ADD COLUMN IF NOT EXISTS budget_overhead NUMERIC DEFAULT 0;

-- 4. Subcontractor Master Modifications
ALTER TABLE public.subcontractor_master ADD COLUMN IF NOT EXISTS pan_no TEXT;
ALTER TABLE public.subcontractor_master ADD COLUMN IF NOT EXISTS tds_section TEXT DEFAULT '194C';
ALTER TABLE public.subcontractor_master ADD COLUMN IF NOT EXISTS msme_status TEXT DEFAULT 'Non-MSME';

-- 5. Chart of Accounts Ledger Accounts Table
CREATE TABLE IF NOT EXISTS public.ledger_accounts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    account_code TEXT UNIQUE NOT NULL, -- Standard alphanumeric: AST-001, EXP-020 etc.
    account_name TEXT NOT NULL,
    account_group TEXT NOT NULL, -- 'Asset', 'Liability', 'Equity', 'Revenue', 'Expense'
    opening_balance NUMERIC DEFAULT 0,
    status TEXT DEFAULT 'Active',
    created_at TIMESTAMPTZ DEFAULT now() NOT NULL
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ledger_accounts TO authenticated;
GRANT ALL ON public.ledger_accounts TO service_role;
ALTER TABLE public.ledger_accounts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated can manage ledger_accounts" ON public.ledger_accounts FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- Seed Ledger Accounts
INSERT INTO public.ledger_accounts (account_code, account_name, account_group) VALUES
('AST-001', 'Cash in Hand', 'Asset'),
('AST-002', 'HDFC Bank A/c', 'Asset'),
('AST-003', 'SBI Bank A/c', 'Asset'),
('AST-004', 'Retention Money Receivable', 'Asset'),
('AST-005', 'TDS Receivable (TDS on-us)', 'Asset'),
('AST-006', 'GST Input Tax Credit (CGST)', 'Asset'),
('AST-007', 'GST Input Tax Credit (SGST)', 'Asset'),
('AST-008', 'GST Input Tax Credit (IGST)', 'Asset'),
('AST-009', 'Raw Material Inventory', 'Asset'),
('AST-010', 'Finished Goods Inventory', 'Asset'),
('LIA-001', 'Mobilization Advances received', 'Liability'),
('LIA-002', 'CGST Output Payable', 'Liability'),
('LIA-003', 'SGST Output Payable', 'Liability'),
('LIA-004', 'IGST Output Payable', 'Liability'),
('LIA-005', 'TDS Payable (Section 194C)', 'Liability'),
('LIA-006', 'TDS Payable (Section 194J)', 'Liability'),
('LIA-007', 'TDS Payable (Section 194Q)', 'Liability'),
('REV-001', 'Product Sales (Precast Goods)', 'Revenue'),
('REV-002', 'Works Contract Revenue (Projects)', 'Revenue'),
('EXP-001', 'Direct Material Consumption Cost', 'Expense'),
('EXP-002', 'Subcontractor / Labour Cost', 'Expense'),
('EXP-003', 'Machinery Hire Cost', 'Expense'),
('EXP-004', 'Freight & Transport Cost', 'Expense'),
('EXP-005', 'Project Site Overheads', 'Expense'),
('EXP-006', 'Factory Overheads & Depreciation', 'Expense')
ON CONFLICT (account_code) DO NOTHING;

-- 6. General Ledger Entries (Bookkeeping Ledger)
CREATE TABLE IF NOT EXISTS public.general_ledger_entries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    ledger_account_id UUID NOT NULL REFERENCES public.ledger_accounts(id) ON DELETE RESTRICT,
    project_id UUID REFERENCES public.project_master(id) ON DELETE SET NULL, -- Project is first-class dimension
    date DATE NOT NULL DEFAULT CURRENT_DATE,
    debit_amount NUMERIC DEFAULT 0,
    credit_amount NUMERIC DEFAULT 0,
    voucher_no TEXT,
    source_table TEXT,
    source_id UUID,
    narration TEXT,
    created_at TIMESTAMPTZ DEFAULT now() NOT NULL
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.general_ledger_entries TO authenticated;
GRANT ALL ON public.general_ledger_entries TO service_role;
ALTER TABLE public.general_ledger_entries ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated can manage general_ledger_entries" ON public.general_ledger_entries FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- 7. Sales Invoices (Product Sales)
CREATE TABLE IF NOT EXISTS public.sales_invoices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    invoice_no TEXT NOT NULL UNIQUE, -- FY wise prefix, e.g. VME/26-27/001
    date DATE NOT NULL DEFAULT CURRENT_DATE,
    customer_id UUID NOT NULL REFERENCES public.customer_master(id) ON DELETE RESTRICT,
    project_id UUID REFERENCES public.project_master(id) ON DELETE SET NULL,
    place_of_supply TEXT NOT NULL, -- state code
    total_taxable_value NUMERIC NOT NULL DEFAULT 0,
    cgst_rate NUMERIC DEFAULT 0,
    cgst_amount NUMERIC DEFAULT 0,
    sgst_rate NUMERIC DEFAULT 0,
    sgst_amount NUMERIC DEFAULT 0,
    igst_rate NUMERIC DEFAULT 0,
    igst_amount NUMERIC DEFAULT 0,
    freight_charges NUMERIC DEFAULT 0,
    freight_gst_rate NUMERIC DEFAULT 0,
    freight_gst_amount NUMERIC DEFAULT 0,
    grand_total NUMERIC NOT NULL DEFAULT 0,
    eway_bill_no TEXT,
    irn_no TEXT,
    qr_code_ref TEXT,
    reverse_charge BOOLEAN DEFAULT false,
    remarks TEXT,
    created_at TIMESTAMPTZ DEFAULT now() NOT NULL
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sales_invoices TO authenticated;
GRANT ALL ON public.sales_invoices TO service_role;
ALTER TABLE public.sales_invoices ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated can manage sales_invoices" ON public.sales_invoices FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- 8. Delivery Challans
CREATE TABLE IF NOT EXISTS public.delivery_challans (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    challan_no TEXT NOT NULL UNIQUE,
    date DATE NOT NULL DEFAULT CURRENT_DATE,
    project_id UUID REFERENCES public.project_master(id) ON DELETE SET NULL,
    recipient_name TEXT,
    recipient_address TEXT,
    vehicle_no TEXT,
    driver_name TEXT,
    items_json JSONB, -- list of items, quantities, UOMs
    status TEXT DEFAULT 'Pending', -- 'Pending', 'Converted to Invoice'
    linked_invoice_id UUID REFERENCES public.sales_invoices(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT now() NOT NULL
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.delivery_challans TO authenticated;
GRANT ALL ON public.delivery_challans TO service_role;
ALTER TABLE public.delivery_challans ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated can manage delivery_challans" ON public.delivery_challans FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- 9. RA Bills / Milestone Invoices (Project Works Contract Billing)
CREATE TABLE IF NOT EXISTS public.ra_bills (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    bill_no TEXT NOT NULL UNIQUE, -- Sequential numbering
    date DATE NOT NULL DEFAULT CURRENT_DATE,
    project_id UUID NOT NULL REFERENCES public.project_master(id) ON DELETE RESTRICT,
    milestone_description TEXT NOT NULL,
    certified_value NUMERIC NOT NULL DEFAULT 0,
    gst_rate NUMERIC DEFAULT 18,
    gst_amount NUMERIC NOT NULL DEFAULT 0,
    retention_percent NUMERIC DEFAULT 5,
    retention_amount NUMERIC DEFAULT 0,
    mobilization_adjustment NUMERIC DEFAULT 0, -- Deduct mobilization advance
    tds_deducted_by_client NUMERIC DEFAULT 0, -- TDS Section 194C / GST TDS
    net_payable NUMERIC NOT NULL DEFAULT 0,
    status TEXT DEFAULT 'Pending', -- 'Pending', 'Certified', 'Paid'
    remarks TEXT,
    created_at TIMESTAMPTZ DEFAULT now() NOT NULL
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ra_bills TO authenticated;
GRANT ALL ON public.ra_bills TO service_role;
ALTER TABLE public.ra_bills ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated can manage ra_bills" ON public.ra_bills FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- 10. Purchase Bills (General or Project Site Delivery)
CREATE TABLE IF NOT EXISTS public.purchase_bills (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    bill_no TEXT NOT NULL,
    date DATE NOT NULL DEFAULT CURRENT_DATE,
    supplier_name TEXT NOT NULL,
    supplier_gstin TEXT,
    project_id UUID REFERENCES public.project_master(id) ON DELETE SET NULL, -- Project is first-class dimension
    taxable_value NUMERIC NOT NULL DEFAULT 0,
    cgst_amount NUMERIC DEFAULT 0,
    sgst_amount NUMERIC DEFAULT 0,
    igst_amount NUMERIC DEFAULT 0,
    grand_total NUMERIC NOT NULL DEFAULT 0,
    tds_applicable BOOLEAN DEFAULT false,
    tds_section TEXT, -- e.g. 194Q, 194C
    tds_amount NUMERIC DEFAULT 0,
    itc_eligible BOOLEAN DEFAULT true, -- Blocked credits filter
    status TEXT DEFAULT 'Pending', -- 'Pending', 'Paid'
    created_at TIMESTAMPTZ DEFAULT now() NOT NULL
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.purchase_bills TO authenticated;
GRANT ALL ON public.purchase_bills TO service_role;
ALTER TABLE public.purchase_bills ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated can manage purchase_bills" ON public.purchase_bills FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- 11. Subcontractor Bills (Project-wise Works Bills)
CREATE TABLE IF NOT EXISTS public.subcontractor_bills (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    bill_no TEXT NOT NULL UNIQUE,
    date DATE NOT NULL DEFAULT CURRENT_DATE,
    subcontractor_id UUID NOT NULL REFERENCES public.subcontractor_master(id) ON DELETE RESTRICT,
    project_id UUID NOT NULL REFERENCES public.project_master(id) ON DELETE RESTRICT,
    work_certified_value NUMERIC NOT NULL DEFAULT 0,
    retention_percent NUMERIC DEFAULT 5,
    retention_amount NUMERIC DEFAULT 0,
    tds_rate NUMERIC DEFAULT 2, -- typically 1% or 2% under 194C
    tds_amount NUMERIC DEFAULT 0,
    net_payable NUMERIC NOT NULL DEFAULT 0,
    status TEXT DEFAULT 'Pending', -- 'Pending', 'Approved', 'Paid'
    created_at TIMESTAMPTZ DEFAULT now() NOT NULL
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.subcontractor_bills TO authenticated;
GRANT ALL ON public.subcontractor_bills TO service_role;
ALTER TABLE public.subcontractor_bills ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated can manage subcontractor_bills" ON public.subcontractor_bills FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- 12. Retention Ledger Table (tracks retention release dates)
CREATE TABLE IF NOT EXISTS public.retention_ledger (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID NOT NULL REFERENCES public.project_master(id) ON DELETE RESTRICT,
    type TEXT NOT NULL, -- 'Receivable' (held by client), 'Payable' (held from subcontractor)
    source_table TEXT NOT NULL, -- 'ra_bills' or 'subcontractor_bills'
    source_id UUID NOT NULL,
    amount NUMERIC NOT NULL DEFAULT 0,
    expected_release_date DATE,
    status TEXT DEFAULT 'Held', -- 'Held', 'Released'
    created_at TIMESTAMPTZ DEFAULT now() NOT NULL
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.retention_ledger TO authenticated;
GRANT ALL ON public.retention_ledger TO service_role;
ALTER TABLE public.retention_ledger ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated can manage retention_ledger" ON public.retention_ledger FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- 13. Mobilization Advance Ledger Table
CREATE TABLE IF NOT EXISTS public.mobilization_advance_ledger (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    project_id UUID NOT NULL REFERENCES public.project_master(id) ON DELETE RESTRICT,
    received_date DATE NOT NULL DEFAULT CURRENT_DATE,
    amount NUMERIC NOT NULL DEFAULT 0,
    adjusted_amount NUMERIC DEFAULT 0,
    balance_amount NUMERIC NOT NULL DEFAULT 0,
    remarks TEXT,
    created_at TIMESTAMPTZ DEFAULT now() NOT NULL
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.mobilization_advance_ledger TO authenticated;
GRANT ALL ON public.mobilization_advance_ledger TO service_role;
ALTER TABLE public.mobilization_advance_ledger ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated can manage mobilization_advance_ledger" ON public.mobilization_advance_ledger FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- 14. Bank Guarantees Tracker Table
CREATE TABLE IF NOT EXISTS public.bank_guarantees (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    bg_no TEXT NOT NULL UNIQUE,
    bg_type TEXT NOT NULL, -- 'EMD', 'Performance BG', 'Advance BG'
    project_id UUID REFERENCES public.project_master(id) ON DELETE SET NULL,
    amount NUMERIC NOT NULL DEFAULT 0,
    issuing_bank TEXT NOT NULL,
    issue_date DATE NOT NULL,
    expiry_date DATE NOT NULL,
    claim_expiry_date DATE,
    bank_charges NUMERIC DEFAULT 0,
    status TEXT DEFAULT 'Active', -- 'Active', 'Released', 'Expired'
    remarks TEXT,
    created_at TIMESTAMPTZ DEFAULT now() NOT NULL
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.bank_guarantees TO authenticated;
GRANT ALL ON public.bank_guarantees TO service_role;
ALTER TABLE public.bank_guarantees ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated can manage bank_guarantees" ON public.bank_guarantees FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- 15. Fixed Asset Registry Table
CREATE TABLE IF NOT EXISTS public.fixed_assets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    asset_name TEXT NOT NULL,
    asset_category TEXT NOT NULL, -- 'Plant & Machinery', 'Buildings', 'Vehicles', 'Office Equipment'
    purchase_cost NUMERIC NOT NULL DEFAULT 0,
    purchase_date DATE NOT NULL,
    companies_act_dep_rate NUMERIC DEFAULT 0, -- Schedule II Rate
    income_tax_dep_rate NUMERIC DEFAULT 0, -- IT Act Block Rate
    status TEXT DEFAULT 'Active',
    created_at TIMESTAMPTZ DEFAULT now() NOT NULL
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.fixed_assets TO authenticated;
GRANT ALL ON public.fixed_assets TO service_role;
ALTER TABLE public.fixed_assets ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated can manage fixed_assets" ON public.fixed_assets FOR ALL TO authenticated USING (true) WITH CHECK (true);
