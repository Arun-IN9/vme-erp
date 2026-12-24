CREATE TABLE public.hr_employee_emergency_contacts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.hr_employees(id) ON DELETE CASCADE,
  contact_name text NOT NULL,
  relationship text NOT NULL,
  phone_number text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.hr_employee_experience (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.hr_employees(id) ON DELETE CASCADE,
  company_name text NOT NULL,
  designation text NOT NULL,
  start_date date,
  end_date date,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.hr_employee_qualifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.hr_employees(id) ON DELETE CASCADE,
  degree text NOT NULL,
  institution text NOT NULL,
  year_of_passing text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- RLS & Grants
GRANT SELECT, INSERT, UPDATE, DELETE ON public.hr_employee_emergency_contacts TO authenticated;
GRANT ALL ON public.hr_employee_emergency_contacts TO service_role;
ALTER TABLE public.hr_employee_emergency_contacts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth manage hr_employee_emergency_contacts" ON public.hr_employee_emergency_contacts FOR ALL USING (auth.uid() IS NOT NULL) WITH CHECK (auth.uid() IS NOT NULL);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.hr_employee_experience TO authenticated;
GRANT ALL ON public.hr_employee_experience TO service_role;
ALTER TABLE public.hr_employee_experience ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth manage hr_employee_experience" ON public.hr_employee_experience FOR ALL USING (auth.uid() IS NOT NULL) WITH CHECK (auth.uid() IS NOT NULL);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.hr_employee_qualifications TO authenticated;
GRANT ALL ON public.hr_employee_qualifications TO service_role;
ALTER TABLE public.hr_employee_qualifications ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth manage hr_employee_qualifications" ON public.hr_employee_qualifications FOR ALL USING (auth.uid() IS NOT NULL) WITH CHECK (auth.uid() IS NOT NULL);

-- ============ SHIFTS ============
CREATE TABLE public.hr_shifts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shift_name text NOT NULL,
  start_time time NOT NULL,
  end_time time NOT NULL,
  grace_minutes int NOT NULL DEFAULT 15,
  break_minutes int NOT NULL DEFAULT 60,
  department_id uuid REFERENCES public.hr_departments(id) ON DELETE SET NULL,
  is_night_shift boolean NOT NULL DEFAULT false,
  headcount int NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.hr_shifts TO authenticated;
GRANT ALL ON public.hr_shifts TO service_role;
ALTER TABLE public.hr_shifts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth manage hr_shifts" ON public.hr_shifts FOR ALL USING (auth.uid() IS NOT NULL) WITH CHECK (auth.uid() IS NOT NULL);

-- ============ ATTENDANCE REGULARIZATIONS ============
CREATE TABLE public.hr_attendance_regularizations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.hr_employees(id) ON DELETE CASCADE,
  log_date date NOT NULL,
  punch_type text NOT NULL CHECK (punch_type IN ('in','out')),
  requested_time time NOT NULL,
  reason text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  approver_id uuid REFERENCES public.hr_employees(id) ON DELETE SET NULL,
  approver_comment text,
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX hr_reg_emp_idx ON public.hr_attendance_regularizations(employee_id);
CREATE INDEX hr_reg_status_idx ON public.hr_attendance_regularizations(status);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.hr_attendance_regularizations TO authenticated;
GRANT ALL ON public.hr_attendance_regularizations TO service_role;
ALTER TABLE public.hr_attendance_regularizations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth manage hr_attendance_regularizations" ON public.hr_attendance_regularizations FOR ALL USING (auth.uid() IS NOT NULL) WITH CHECK (auth.uid() IS NOT NULL);
