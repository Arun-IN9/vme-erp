-- Migration: Create nmr and nmr_attendance tables for Human Resources NMR Option

-- 1. Create nmr credentials table
CREATE TABLE IF NOT EXISTS public.nmr (
    s_no SERIAL PRIMARY KEY,
    department TEXT NOT NULL UNIQUE,
    username TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    salt TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);

-- 2. Create nmr_attendance table
CREATE TABLE IF NOT EXISTS public.nmr_attendance (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    s_no INT,
    emp_code TEXT,
    emp_name TEXT,
    contractor TEXT,
    department TEXT,
    check_in TEXT,
    check_out TEXT,
    work_hours NUMERIC,
    total_hours NUMERIC,
    dept_in_time TIMESTAMPTZ,
    dept_out_time TIMESTAMPTZ,
    break_hrs NUMERIC DEFAULT 0,
    total_hrs NUMERIC,
    attendance_date DATE,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);

-- Index for efficient querying by attendance_date and department/emp_code
CREATE INDEX IF NOT EXISTS idx_nmr_attendance_date ON public.nmr_attendance(attendance_date);
CREATE INDEX IF NOT EXISTS idx_nmr_attendance_dept ON public.nmr_attendance(department);
CREATE INDEX IF NOT EXISTS idx_nmr_attendance_emp_code ON public.nmr_attendance(emp_code);

-- Enable RLS on both tables
ALTER TABLE public.nmr ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nmr_attendance ENABLE ROW LEVEL SECURITY;

-- Create permissive RLS policies for anonymous and authenticated access
DROP POLICY IF EXISTS "Allow public access to nmr" ON public.nmr;
CREATE POLICY "Allow public access to nmr" ON public.nmr FOR ALL USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Allow public access to nmr_attendance" ON public.nmr_attendance;
CREATE POLICY "Allow public access to nmr_attendance" ON public.nmr_attendance FOR ALL USING (true) WITH CHECK (true);

-- Grant privileges
GRANT ALL ON public.nmr TO anon, authenticated, service_role;
GRANT ALL ON public.nmr_attendance TO anon, authenticated, service_role;
GRANT USAGE, SELECT ON SEQUENCE public.nmr_s_no_seq TO anon, authenticated, service_role;
