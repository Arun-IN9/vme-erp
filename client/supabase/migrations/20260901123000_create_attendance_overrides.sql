-- Migration: Create HR Attendance Overrides Table for Permanent Audit Trail
-- Only stores overrides for records whose original status is Half Day (HD) or Missed Punch (MP).
CREATE TABLE IF NOT EXISTS public.hr_attendance_overrides (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_id TEXT NOT NULL,
    employee_name TEXT,
    attendance_date DATE NOT NULL,
    -- Original (recorded) values — preserved for audit
    original_status TEXT NOT NULL,        -- 'Half Day' | 'Missed Punch'
    original_check_in TEXT,               -- formatted time string, e.g. "09:00 AM"
    original_check_out TEXT,              -- formatted time string, e.g. "01:00 PM"
    original_attendance_ref TEXT,         -- optional: reference to source attendance record id
    -- Updated (HR-corrected) values
    updated_status TEXT NOT NULL,         -- e.g. 'Present'
    updated_check_in TEXT NOT NULL,       -- e.g. "09:00 AM"
    updated_check_out TEXT NOT NULL,      -- e.g. "06:00 PM"
    updated_total_hours TEXT NOT NULL,    -- HH:mm display, e.g. "09:00"
    updated_total_minutes INTEGER DEFAULT 0, -- integer minutes for calculations
    -- Audit fields
    reason TEXT NOT NULL,
    updated_by_id UUID REFERENCES auth.users(id),
    updated_by_name TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    CONSTRAINT hr_attendance_overrides_emp_date_unique UNIQUE (employee_id, attendance_date)
);

-- Enable RLS
ALTER TABLE public.hr_attendance_overrides ENABLE ROW LEVEL SECURITY;

-- Drop existing policies if any
DROP POLICY IF EXISTS "Allow select for authenticated users" ON public.hr_attendance_overrides;
DROP POLICY IF EXISTS "Allow insert for authenticated users" ON public.hr_attendance_overrides;
DROP POLICY IF EXISTS "Allow update for authenticated users" ON public.hr_attendance_overrides;

-- RLS Policies: all authenticated users can read (employee sees own override in ESS)
CREATE POLICY "Allow select for authenticated users" ON public.hr_attendance_overrides
    FOR SELECT TO authenticated USING (true);

-- Insert / Update restricted to authenticated users (HR role enforced by application layer)
CREATE POLICY "Allow insert for authenticated users" ON public.hr_attendance_overrides
    FOR INSERT TO authenticated WITH CHECK (true);

CREATE POLICY "Allow update for authenticated users" ON public.hr_attendance_overrides
    FOR UPDATE TO authenticated USING (true);
