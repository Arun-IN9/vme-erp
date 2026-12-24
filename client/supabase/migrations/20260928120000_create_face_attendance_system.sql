-- Migration: Create face_registration and face_attendance tables
CREATE TABLE IF NOT EXISTS public.face_registration (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_code TEXT NOT NULL UNIQUE,
    employee_name TEXT NOT NULL,
    employee_category TEXT,
    face_descriptor JSONB NOT NULL,
    photo_url TEXT,
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT now(),
    updated_at TIMESTAMPTZ DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.face_registration TO authenticated;
GRANT ALL ON public.face_registration TO service_role;
ALTER TABLE public.face_registration ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow authenticated to manage face_registration" ON public.face_registration;
CREATE POLICY "Allow authenticated to manage face_registration" ON public.face_registration
    FOR ALL TO authenticated
    USING (true)
    WITH CHECK (true);

CREATE INDEX IF NOT EXISTS idx_face_reg_emp_code ON public.face_registration(employee_code);

-- Create face_attendance table
CREATE TABLE IF NOT EXISTS public.face_attendance (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_code TEXT NOT NULL,
    employee_name TEXT NOT NULL,
    employee_category TEXT,
    punch_type TEXT NOT NULL CHECK (punch_type IN ('CHECK_IN', 'CHECK_OUT')),
    punch_time TIMESTAMPTZ DEFAULT now(),
    location_code TEXT NOT NULL,
    location_name TEXT NOT NULL,
    latitude DOUBLE PRECISION NOT NULL,
    longitude DOUBLE PRECISION NOT NULL,
    gps_accuracy_meters DOUBLE PRECISION,
    match_score DOUBLE PRECISION,
    snapshot_url TEXT,
    device_info TEXT,
    created_at TIMESTAMPTZ DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.face_attendance TO authenticated;
GRANT ALL ON public.face_attendance TO service_role;
ALTER TABLE public.face_attendance ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow authenticated to manage face_attendance" ON public.face_attendance;
CREATE POLICY "Allow authenticated to manage face_attendance" ON public.face_attendance
    FOR ALL TO authenticated
    USING (true)
    WITH CHECK (true);

CREATE INDEX IF NOT EXISTS idx_face_att_emp_time ON public.face_attendance(employee_code, punch_time DESC);
CREATE INDEX IF NOT EXISTS idx_face_att_date ON public.face_attendance(punch_time DESC);
