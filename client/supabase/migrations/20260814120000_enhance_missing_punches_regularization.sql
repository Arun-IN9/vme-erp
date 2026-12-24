-- Migration: Missing Punch Regularization & Requests
CREATE TABLE IF NOT EXISTS public.hr_missing_punch_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_id TEXT NOT NULL,
    employee_name TEXT,
    department TEXT,
    designation TEXT,
    request_date DATE NOT NULL,
    actual_check_in TIMESTAMP WITH TIME ZONE,
    actual_check_out TIMESTAMP WITH TIME ZONE,
    missing_check_in TIMESTAMP WITH TIME ZONE,
    missing_check_out TIMESTAMP WITH TIME ZONE,
    reason TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
    approved_by UUID REFERENCES auth.users(id),
    approved_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Enable RLS
ALTER TABLE public.hr_missing_punch_requests ENABLE ROW LEVEL SECURITY;

-- Drop existing policies if any
DROP POLICY IF EXISTS "Allow select for authenticated users" ON public.hr_missing_punch_requests;
DROP POLICY IF EXISTS "Allow insert for authenticated users" ON public.hr_missing_punch_requests;
DROP POLICY IF EXISTS "Allow update for authenticated users" ON public.hr_missing_punch_requests;

-- RLS Policies
CREATE POLICY "Allow select for authenticated users" ON public.hr_missing_punch_requests
    FOR SELECT TO authenticated USING (true);

CREATE POLICY "Allow insert for authenticated users" ON public.hr_missing_punch_requests
    FOR INSERT TO authenticated WITH CHECK (true);

CREATE POLICY "Allow update for authenticated users" ON public.hr_missing_punch_requests
    FOR UPDATE TO authenticated USING (true);
