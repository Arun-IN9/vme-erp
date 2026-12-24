-- Migration: Create hr_reactivation_requests table for Workforce Reactivations & Approvals
CREATE TABLE IF NOT EXISTS public.hr_reactivation_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    emp_code TEXT NOT NULL UNIQUE,
    emp_name TEXT NOT NULL,
    category TEXT DEFAULT 'Subcontractor',
    contractor_name TEXT DEFAULT '—',
    department TEXT DEFAULT '—',
    designation TEXT DEFAULT '—',
    days_inactive INTEGER DEFAULT 10,
    last_punch_date TEXT,
    rejoined_punch_time TEXT NOT NULL,
    rejoined_punch_device TEXT DEFAULT 'Main Plant Gate Biometric',
    snapshot_url TEXT,
    punch_source TEXT DEFAULT 'biometric',
    status TEXT NOT NULL DEFAULT 'pending',
    approved_by TEXT,
    approved_at TIMESTAMPTZ,
    rejected_by TEXT,
    rejected_at TIMESTAMPTZ,
    rejection_reason TEXT,
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);

-- Permissions & RLS
GRANT SELECT, INSERT, UPDATE, DELETE ON public.hr_reactivation_requests TO anon, authenticated;
GRANT ALL ON public.hr_reactivation_requests TO service_role;
ALTER TABLE public.hr_reactivation_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow all users to manage hr_reactivation_requests" ON public.hr_reactivation_requests;
CREATE POLICY "Allow all users to manage hr_reactivation_requests" ON public.hr_reactivation_requests
    FOR ALL TO public
    USING (true)
    WITH CHECK (true);

-- Indexes for ultra fast lookup
CREATE INDEX IF NOT EXISTS idx_hr_react_emp_code ON public.hr_reactivation_requests(emp_code);
CREATE INDEX IF NOT EXISTS idx_hr_react_status ON public.hr_reactivation_requests(status);
CREATE INDEX IF NOT EXISTS idx_hr_react_created_at ON public.hr_reactivation_requests(created_at DESC);
