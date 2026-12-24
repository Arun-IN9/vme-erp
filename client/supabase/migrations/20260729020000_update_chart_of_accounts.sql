-- Phase 1: Chart of Accounts Update

-- Ensure the table exists first (in case it was dropped or this is a fresh setup)
CREATE TABLE IF NOT EXISTS public.ledger_accounts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    account_code TEXT UNIQUE NOT NULL,
    account_name TEXT NOT NULL,
    account_group TEXT NOT NULL,
    opening_balance NUMERIC DEFAULT 0,
    created_at TIMESTAMPTZ DEFAULT now() NOT NULL
);

-- Since we are wiping for a clean slate and ledger_accounts is referenced by general_ledger_entries,
-- we truncate with CASCADE to clear out old test data.
TRUNCATE TABLE public.ledger_accounts CASCADE;

-- Add new columns safely
ALTER TABLE public.ledger_accounts ADD COLUMN IF NOT EXISTS sub_group TEXT;
ALTER TABLE public.ledger_accounts ADD COLUMN IF NOT EXISTS account_type TEXT; -- 'Debit' or 'Credit'
ALTER TABLE public.ledger_accounts ADD COLUMN IF NOT EXISTS is_control_account BOOLEAN DEFAULT false;
ALTER TABLE public.ledger_accounts ADD COLUMN IF NOT EXISTS allow_manual_journal BOOLEAN DEFAULT true;

-- Rename status to is_active (status is currently TEXT) safely
ALTER TABLE public.ledger_accounts DROP COLUMN IF EXISTS status;
ALTER TABLE public.ledger_accounts ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT true;

-- Add constraint for control accounts (cannot allow manual journal if it's a control account)
ALTER TABLE public.ledger_accounts DROP CONSTRAINT IF EXISTS check_control_account_manual_journal;
ALTER TABLE public.ledger_accounts ADD CONSTRAINT check_control_account_manual_journal 
  CHECK (NOT (is_control_account = true AND allow_manual_journal = true));

-- Pre-seed standard accounts
INSERT INTO public.ledger_accounts (account_code, account_name, account_group, sub_group, account_type, is_control_account, allow_manual_journal) VALUES
  -- ASSETS
  -- Cash & Bank (Debit)
  ('AST-001', 'Cash in Hand', 'Asset', 'Cash & Bank', 'Debit', false, true),
  ('AST-002', 'HDFC Bank Current A/c', 'Asset', 'Cash & Bank', 'Debit', false, true),
  ('AST-003', 'SBI Bank Overdraft A/c', 'Asset', 'Cash & Bank', 'Debit', false, true),
  
  -- Accounts Receivable (Debit) - Control Accounts
  ('AST-010', 'Accounts Receivable - Trade', 'Asset', 'Accounts Receivable', 'Debit', true, false),
  ('AST-011', 'Retention Money Receivable', 'Asset', 'Accounts Receivable', 'Debit', true, false),
  ('AST-012', 'Advances to Employees', 'Asset', 'Accounts Receivable', 'Debit', false, true),
  
  -- Raw Material Inventory (Debit)
  ('AST-020', 'Cement Inventory', 'Asset', 'Raw Material Inventory', 'Debit', true, false),
  ('AST-021', 'Steel & Rebar Inventory', 'Asset', 'Raw Material Inventory', 'Debit', true, false),
  ('AST-022', 'Consumables & Hardware Inventory', 'Asset', 'Raw Material Inventory', 'Debit', true, false),
  ('AST-023', 'Strands & PT Inventory', 'Asset', 'Raw Material Inventory', 'Debit', true, false),
  
  -- WIP & Finished Goods (Debit)
  ('AST-030', 'Work In Progress (WIP) Inventory', 'Asset', 'WIP Inventory', 'Debit', true, false),
  ('AST-031', 'Finished Goods Inventory', 'Asset', 'Finished Goods Inventory', 'Debit', true, false),
  
  -- Fixed Assets (Debit)
  ('AST-040', 'Plant & Machinery', 'Asset', 'Fixed Assets', 'Debit', false, true),
  ('AST-041', 'Moulds & Shutters', 'Asset', 'Fixed Assets', 'Debit', false, true),
  ('AST-042', 'Vehicles & Cranes', 'Asset', 'Fixed Assets', 'Debit', false, true),
  ('AST-043', 'Office Equipment & Computers', 'Asset', 'Fixed Assets', 'Debit', false, true),
  ('AST-049', 'Accumulated Depreciation', 'Asset', 'Fixed Assets', 'Credit', false, true),

  -- LIABILITIES
  -- Accounts Payable (Credit) - Control Accounts
  ('LIA-001', 'Accounts Payable - Vendors', 'Liability', 'Accounts Payable', 'Credit', true, false),
  ('LIA-002', 'Accounts Payable - Subcontractors', 'Liability', 'Accounts Payable', 'Credit', true, false),
  ('LIA-003', 'Advances from Customers', 'Liability', 'Accounts Payable', 'Credit', false, true),
  
  -- Short Term Loans & Taxes (Credit)
  ('LIA-010', 'GST Payable', 'Liability', 'Taxes Payable', 'Credit', false, true),
  ('LIA-011', 'TDS Payable', 'Liability', 'Taxes Payable', 'Credit', false, true),
  ('LIA-012', 'PF & ESI Payable', 'Liability', 'Taxes Payable', 'Credit', false, true),
  ('LIA-020', 'Working Capital Loan', 'Liability', 'Short Term Loans', 'Credit', false, true),

  -- EQUITY
  ('EQT-001', 'Share Capital', 'Equity', 'Share Capital', 'Credit', false, true),
  ('EQT-002', 'Retained Earnings', 'Equity', 'Retained Earnings', 'Credit', false, true),

  -- INCOME / REVENUE
  ('REV-001', 'Sales - Precast Elements', 'Revenue', 'Sales Revenue', 'Credit', false, true),
  ('REV-002', 'Sales - Erection Services', 'Revenue', 'Sales Revenue', 'Credit', false, true),
  ('REV-003', 'Scrap Sales', 'Revenue', 'Other Income', 'Credit', false, true),

  -- EXPENSE
  -- Cost of Goods Sold (Debit)
  ('EXP-001', 'Cost of Goods Sold (COGS)', 'Expense', 'Cost of Goods Sold', 'Debit', false, true),
  
  -- Direct Labor (Debit)
  ('EXP-010', 'Direct Labor - Factory', 'Expense', 'Direct Labor', 'Debit', false, true),
  ('EXP-011', 'Direct Labor - Erection', 'Expense', 'Direct Labor', 'Debit', false, true),
  
  -- Manufacturing Overhead (Debit)
  ('EXP-020', 'Factory Rent & Leases', 'Expense', 'Manufacturing Overhead', 'Debit', false, true),
  ('EXP-021', 'Electricity & Utilities (Factory)', 'Expense', 'Manufacturing Overhead', 'Debit', false, true),
  ('EXP-022', 'Consumables & Small Tools', 'Expense', 'Manufacturing Overhead', 'Debit', false, true),
  ('EXP-023', 'Machinery Fuel & Diesel', 'Expense', 'Manufacturing Overhead', 'Debit', false, true),
  ('EXP-024', 'Depreciation - Factory Assets', 'Expense', 'Manufacturing Overhead', 'Debit', false, true),
  ('EXP-025', 'Overhead Absorbed (Clearing)', 'Expense', 'Manufacturing Overhead', 'Credit', true, false),

  -- Variances (Debit Normal)
  ('EXP-030', 'Material Price Variance', 'Expense', 'Variance - Price', 'Debit', true, false),
  ('EXP-031', 'Material Usage Variance', 'Expense', 'Variance - Quantity', 'Debit', true, false),
  ('EXP-032', 'Labor Efficiency Variance', 'Expense', 'Variance - Efficiency', 'Debit', true, false),
  ('EXP-033', 'Overhead Volume Variance', 'Expense', 'Variance - Efficiency', 'Debit', true, false),

  -- Operating Expenses (Debit)
  ('EXP-040', 'Office Rent', 'Expense', 'Operating Expenses', 'Debit', false, true),
  ('EXP-041', 'Salaries & Wages (Admin)', 'Expense', 'Operating Expenses', 'Debit', false, true),
  ('EXP-042', 'Marketing & Sales Expense', 'Expense', 'Operating Expenses', 'Debit', false, true),
  ('EXP-043', 'Legal & Professional Fees', 'Expense', 'Operating Expenses', 'Debit', false, true),
  ('EXP-044', 'Travel & Accommodation', 'Expense', 'Operating Expenses', 'Debit', false, true);
