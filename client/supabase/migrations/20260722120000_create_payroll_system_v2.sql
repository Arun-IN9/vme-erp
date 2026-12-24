-- Migration: Create Payroll System V2 tables & schema enhancements
-- Description: Supports VME Employee Monthly Payroll, Subcontractor Payouts, Audit Logging, and Payment History

-- 1. Create or enhance hr_payroll_runs
CREATE TABLE IF NOT EXISTS public.hr_payroll_runs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    run_month INT NOT NULL CHECK (run_month BETWEEN 1 AND 12),
    run_year INT NOT NULL CHECK (run_year >= 2020),
    category TEXT NOT NULL DEFAULT 'staff',
    cutoff_date DATE NOT NULL DEFAULT CURRENT_DATE,
    status TEXT NOT NULL DEFAULT 'Draft' CHECK (status IN ('Draft', 'Processed', 'Paid', 'On Hold')),
    total_gross DECIMAL(12, 2) DEFAULT 0.00,
    total_deductions DECIMAL(12, 2) DEFAULT 0.00,
    total_net DECIMAL(12, 2) DEFAULT 0.00,
    created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    approved_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. Create or enhance hr_payslips
CREATE TABLE IF NOT EXISTS public.hr_payslips (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    payroll_run_id UUID REFERENCES public.hr_payroll_runs(id) ON DELETE CASCADE,
    employee_id UUID REFERENCES public.hr_employees(id) ON DELETE CASCADE,
    role_snapshot TEXT NOT NULL DEFAULT 'Employee',
    payable_days DECIMAL(5, 2) NOT NULL DEFAULT 30,
    lop_days DECIMAL(5, 2) DEFAULT 0.00,
    gross_pay DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
    total_deductions DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
    net_pay DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
    is_partial BOOLEAN DEFAULT FALSE,
    partial_reason TEXT CHECK (partial_reason IS NULL OR partial_reason IN ('Leave Deduction', 'Advance Recovery', 'Penalty', 'Late Joining', 'Custom')),
    partial_remarks TEXT,
    is_locked BOOLEAN DEFAULT FALSE,
    locked_at TIMESTAMPTZ,
    earnings_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    deductions_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 3. Create subcontractor_payments table
CREATE TABLE IF NOT EXISTS public.subcontractor_payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    subcontractor_id INT NOT NULL,
    subcontractor_name TEXT NOT NULL,
    project_code TEXT NOT NULL,
    total_payable DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
    total_paid DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
    status TEXT NOT NULL DEFAULT 'Pending' CHECK (status IN ('Pending', 'Partial', 'Paid')),
    last_synced_at TIMESTAMPTZ DEFAULT NOW(),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT unique_subcon_project_payment UNIQUE(subcontractor_id, project_code)
);

-- 4. Create subcontractor_payment_logs table
CREATE TABLE IF NOT EXISTS public.subcontractor_payment_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    payment_id UUID REFERENCES public.subcontractor_payments(id) ON DELETE CASCADE,
    subcontractor_id INT NOT NULL,
    amount_paid DECIMAL(12, 2) NOT NULL CHECK (amount_paid > 0),
    payment_mode TEXT NOT NULL CHECK (payment_mode IN ('Bank Transfer', 'UPI', 'Cash', 'Cheque')),
    remarks TEXT,
    proof_url TEXT,
    created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    is_reversed BOOLEAN DEFAULT FALSE,
    reversed_at TIMESTAMPTZ,
    reversed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    reversal_reason TEXT
);

-- 5. Create hr_payroll_audit_logs
CREATE TABLE IF NOT EXISTS public.hr_payroll_audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    entity_type TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    action TEXT NOT NULL,
    old_value TEXT,
    new_value TEXT,
    performed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    remarks TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Enable RLS
ALTER TABLE public.hr_payroll_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hr_payslips ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subcontractor_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subcontractor_payment_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.hr_payroll_audit_logs ENABLE ROW LEVEL SECURITY;

-- Permissive policies for workspace environment
CREATE POLICY "Allow public read access to hr_payroll_runs" ON public.hr_payroll_runs FOR SELECT USING (true);
CREATE POLICY "Allow public all access to hr_payroll_runs" ON public.hr_payroll_runs FOR ALL USING (true);

CREATE POLICY "Allow public read access to hr_payslips" ON public.hr_payslips FOR SELECT USING (true);
CREATE POLICY "Allow public all access to hr_payslips" ON public.hr_payslips FOR ALL USING (true);

CREATE POLICY "Allow public read access to subcontractor_payments" ON public.subcontractor_payments FOR SELECT USING (true);
CREATE POLICY "Allow public all access to subcontractor_payments" ON public.subcontractor_payments FOR ALL USING (true);

CREATE POLICY "Allow public read access to subcontractor_payment_logs" ON public.subcontractor_payment_logs FOR SELECT USING (true);
CREATE POLICY "Allow public all access to subcontractor_payment_logs" ON public.subcontractor_payment_logs FOR ALL USING (true);

CREATE POLICY "Allow public read access to hr_payroll_audit_logs" ON public.hr_payroll_audit_logs FOR SELECT USING (true);
CREATE POLICY "Allow public all access to hr_payroll_audit_logs" ON public.hr_payroll_audit_logs FOR ALL USING (true);
