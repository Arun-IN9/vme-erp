-- ============ ENUMS ============
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'HR Admin';
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'Department Head';
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'Employee';
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'Subcontractor Supervisor';
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'Finance';

DO $$ BEGIN
  CREATE TYPE public.employee_category AS ENUM ('staff','rathinam','sub_contractor');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.employee_status AS ENUM ('active','notice','resigned','terminated');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.request_status AS ENUM ('pending','approved','rejected','cancelled');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.attendance_status AS ENUM ('present','absent','late','half_day','leave','od','holiday','weekoff');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.payroll_status AS ENUM ('draft','processed','paid');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ============ HELPER: updated_at trigger ============
-- (public.update_updated_at_column already exists)

-- ============ DEPARTMENTS ============
CREATE TABLE public.hr_departments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  head_employee_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.hr_departments TO authenticated;
GRANT ALL ON public.hr_departments TO service_role;
ALTER TABLE public.hr_departments ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth manage hr_departments" ON public.hr_departments FOR ALL
  USING (auth.uid() IS NOT NULL) WITH CHECK (auth.uid() IS NOT NULL);
CREATE TRIGGER trg_hr_departments_updated BEFORE UPDATE ON public.hr_departments
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ============ EMPLOYEES ============
CREATE TABLE public.hr_employees (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id text NOT NULL UNIQUE,
  user_id uuid,
  category public.employee_category NOT NULL DEFAULT 'staff',
  full_name text NOT NULL,
  dob date,
  gender text,
  blood_group text,
  photo_url text,
  mobile text,
  alternate_mobile text,
  email text,
  permanent_address text,
  current_address text,
  aadhar text,
  pan text,
  uan text,
  esi_no text,
  bank_account text,
  ifsc text,
  bank_name text,
  department_id uuid REFERENCES public.hr_departments(id) ON DELETE SET NULL,
  designation text,
  date_of_joining date,
  reporting_manager_id uuid REFERENCES public.hr_employees(id) ON DELETE SET NULL,
  employment_type text,
  biometric_id text,
  biometric_source text,
  status public.employee_status NOT NULL DEFAULT 'active',
  date_of_exit date,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX hr_employees_dept_idx ON public.hr_employees(department_id);
CREATE INDEX hr_employees_category_idx ON public.hr_employees(category);
CREATE INDEX hr_employees_biometric_idx ON public.hr_employees(biometric_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.hr_employees TO authenticated;
GRANT ALL ON public.hr_employees TO service_role;
ALTER TABLE public.hr_employees ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth manage hr_employees" ON public.hr_employees FOR ALL
  USING (auth.uid() IS NOT NULL) WITH CHECK (auth.uid() IS NOT NULL);
CREATE TRIGGER trg_hr_employees_updated BEFORE UPDATE ON public.hr_employees
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
ALTER TABLE public.hr_departments
  ADD CONSTRAINT hr_departments_head_fk FOREIGN KEY (head_employee_id)
  REFERENCES public.hr_employees(id) ON DELETE SET NULL;

-- ============ SUB CONTRACTORS (HR side, separate from existing subcontractor_master) ============
CREATE TABLE public.hr_sub_contractors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  company_name text NOT NULL,
  agreement_ref text,
  contract_start date,
  contract_end date,
  contact_person text,
  mobile text,
  email text,
  status text NOT NULL DEFAULT 'active',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.hr_sub_contractors TO authenticated;
GRANT ALL ON public.hr_sub_contractors TO service_role;
ALTER TABLE public.hr_sub_contractors ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth manage hr_sub_contractors" ON public.hr_sub_contractors FOR ALL
  USING (auth.uid() IS NOT NULL) WITH CHECK (auth.uid() IS NOT NULL);
CREATE TRIGGER trg_hr_sub_contractors_updated BEFORE UPDATE ON public.hr_sub_contractors
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ============ SUB CONTRACTOR WORKERS ============
CREATE TABLE public.hr_sub_contractor_workers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sub_contractor_id uuid NOT NULL REFERENCES public.hr_sub_contractors(id) ON DELETE CASCADE,
  worker_code text,
  full_name text NOT NULL,
  id_proof_type text,
  id_proof_number text,
  photo_url text,
  mobile text,
  department_id uuid REFERENCES public.hr_departments(id) ON DELETE SET NULL,
  site text,
  wage_rate numeric(12,2) NOT NULL DEFAULT 0,
  biometric_id text,
  status text NOT NULL DEFAULT 'active',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX hr_workers_contractor_idx ON public.hr_sub_contractor_workers(sub_contractor_id);
CREATE INDEX hr_workers_biometric_idx ON public.hr_sub_contractor_workers(biometric_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.hr_sub_contractor_workers TO authenticated;
GRANT ALL ON public.hr_sub_contractor_workers TO service_role;
ALTER TABLE public.hr_sub_contractor_workers ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth manage hr_workers" ON public.hr_sub_contractor_workers FOR ALL
  USING (auth.uid() IS NOT NULL) WITH CHECK (auth.uid() IS NOT NULL);
CREATE TRIGGER trg_hr_workers_updated BEFORE UPDATE ON public.hr_sub_contractor_workers
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ============ HR DOCUMENTS ============
CREATE TABLE public.hr_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid REFERENCES public.hr_employees(id) ON DELETE CASCADE,
  worker_id uuid REFERENCES public.hr_sub_contractor_workers(id) ON DELETE CASCADE,
  doc_type text NOT NULL,
  doc_name text,
  storage_path text NOT NULL,
  uploaded_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.hr_documents TO authenticated;
GRANT ALL ON public.hr_documents TO service_role;
ALTER TABLE public.hr_documents ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth manage hr_documents" ON public.hr_documents FOR ALL
  USING (auth.uid() IS NOT NULL) WITH CHECK (auth.uid() IS NOT NULL);
CREATE TRIGGER trg_hr_documents_updated BEFORE UPDATE ON public.hr_documents
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ============ SALARY STRUCTURES ============
CREATE TABLE public.hr_salary_structures (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.hr_employees(id) ON DELETE CASCADE,
  ctc numeric(14,2) NOT NULL DEFAULT 0,
  basic numeric(12,2) NOT NULL DEFAULT 0,
  hra numeric(12,2) NOT NULL DEFAULT 0,
  allowances jsonb NOT NULL DEFAULT '{}'::jsonb,
  deductions jsonb NOT NULL DEFAULT '{}'::jsonb,
  effective_from date NOT NULL DEFAULT CURRENT_DATE,
  effective_to date,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX hr_salary_emp_idx ON public.hr_salary_structures(employee_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.hr_salary_structures TO authenticated;
GRANT ALL ON public.hr_salary_structures TO service_role;
ALTER TABLE public.hr_salary_structures ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth manage hr_salary" ON public.hr_salary_structures FOR ALL
  USING (auth.uid() IS NOT NULL) WITH CHECK (auth.uid() IS NOT NULL);
CREATE TRIGGER trg_hr_salary_updated BEFORE UPDATE ON public.hr_salary_structures
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ============ ATTENDANCE LOGS ============
CREATE TABLE public.hr_attendance_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  person_kind text NOT NULL CHECK (person_kind IN ('employee','worker')),
  employee_id uuid REFERENCES public.hr_employees(id) ON DELETE CASCADE,
  worker_id uuid REFERENCES public.hr_sub_contractor_workers(id) ON DELETE CASCADE,
  biometric_id text,
  log_date date NOT NULL,
  in_time timestamptz,
  out_time timestamptz,
  total_hours numeric(6,2) NOT NULL DEFAULT 0,
  source text NOT NULL DEFAULT 'manual',
  status public.attendance_status NOT NULL DEFAULT 'present',
  is_late boolean NOT NULL DEFAULT false,
  remarks text,
  imported_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX hr_attendance_date_idx ON public.hr_attendance_logs(log_date);
CREATE INDEX hr_attendance_emp_idx ON public.hr_attendance_logs(employee_id);
CREATE INDEX hr_attendance_worker_idx ON public.hr_attendance_logs(worker_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.hr_attendance_logs TO authenticated;
GRANT ALL ON public.hr_attendance_logs TO service_role;
ALTER TABLE public.hr_attendance_logs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth manage hr_attendance" ON public.hr_attendance_logs FOR ALL
  USING (auth.uid() IS NOT NULL) WITH CHECK (auth.uid() IS NOT NULL);
CREATE TRIGGER trg_hr_attendance_updated BEFORE UPDATE ON public.hr_attendance_logs
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ============ LEAVE TYPES, BALANCES, REQUESTS ============
CREATE TABLE public.hr_leave_types (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  max_days_per_year numeric(6,2) NOT NULL DEFAULT 0,
  carry_forward boolean NOT NULL DEFAULT false,
  is_paid boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.hr_leave_types TO authenticated;
GRANT ALL ON public.hr_leave_types TO service_role;
ALTER TABLE public.hr_leave_types ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth manage hr_leave_types" ON public.hr_leave_types FOR ALL
  USING (auth.uid() IS NOT NULL) WITH CHECK (auth.uid() IS NOT NULL);
CREATE TRIGGER trg_hr_leave_types_updated BEFORE UPDATE ON public.hr_leave_types
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

INSERT INTO public.hr_leave_types (code, name, max_days_per_year, carry_forward, is_paid) VALUES
  ('CL','Casual Leave',12,false,true),
  ('SL','Sick Leave',12,false,true),
  ('EL','Earned Leave',15,true,true),
  ('CO','Comp Off',0,true,true),
  ('LOP','Loss of Pay',0,false,false);

CREATE TABLE public.hr_leave_balances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.hr_employees(id) ON DELETE CASCADE,
  leave_type_id uuid NOT NULL REFERENCES public.hr_leave_types(id) ON DELETE CASCADE,
  year int NOT NULL,
  balance numeric(6,2) NOT NULL DEFAULT 0,
  consumed numeric(6,2) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (employee_id, leave_type_id, year)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.hr_leave_balances TO authenticated;
GRANT ALL ON public.hr_leave_balances TO service_role;
ALTER TABLE public.hr_leave_balances ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth manage hr_leave_balances" ON public.hr_leave_balances FOR ALL
  USING (auth.uid() IS NOT NULL) WITH CHECK (auth.uid() IS NOT NULL);
CREATE TRIGGER trg_hr_leave_balances_updated BEFORE UPDATE ON public.hr_leave_balances
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TABLE public.hr_leave_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.hr_employees(id) ON DELETE CASCADE,
  leave_type_id uuid NOT NULL REFERENCES public.hr_leave_types(id),
  start_date date NOT NULL,
  end_date date NOT NULL,
  days numeric(6,2) NOT NULL DEFAULT 1,
  reason text,
  status public.request_status NOT NULL DEFAULT 'pending',
  approver_id uuid REFERENCES public.hr_employees(id),
  approver_comment text,
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX hr_leave_req_emp_idx ON public.hr_leave_requests(employee_id);
CREATE INDEX hr_leave_req_status_idx ON public.hr_leave_requests(status);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.hr_leave_requests TO authenticated;
GRANT ALL ON public.hr_leave_requests TO service_role;
ALTER TABLE public.hr_leave_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth manage hr_leave_requests" ON public.hr_leave_requests FOR ALL
  USING (auth.uid() IS NOT NULL) WITH CHECK (auth.uid() IS NOT NULL);
CREATE TRIGGER trg_hr_leave_requests_updated BEFORE UPDATE ON public.hr_leave_requests
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ============ OD & PERMISSION REQUESTS ============
CREATE TABLE public.hr_od_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.hr_employees(id) ON DELETE CASCADE,
  od_date date NOT NULL,
  purpose text NOT NULL,
  location text,
  status public.request_status NOT NULL DEFAULT 'pending',
  approver_id uuid REFERENCES public.hr_employees(id),
  approver_comment text,
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.hr_od_requests TO authenticated;
GRANT ALL ON public.hr_od_requests TO service_role;
ALTER TABLE public.hr_od_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth manage hr_od_requests" ON public.hr_od_requests FOR ALL
  USING (auth.uid() IS NOT NULL) WITH CHECK (auth.uid() IS NOT NULL);
CREATE TRIGGER trg_hr_od_requests_updated BEFORE UPDATE ON public.hr_od_requests
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TABLE public.hr_permission_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.hr_employees(id) ON DELETE CASCADE,
  perm_date date NOT NULL,
  from_time time NOT NULL,
  to_time time NOT NULL,
  reason text,
  status public.request_status NOT NULL DEFAULT 'pending',
  approver_id uuid REFERENCES public.hr_employees(id),
  approver_comment text,
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.hr_permission_requests TO authenticated;
GRANT ALL ON public.hr_permission_requests TO service_role;
ALTER TABLE public.hr_permission_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth manage hr_perm_requests" ON public.hr_permission_requests FOR ALL
  USING (auth.uid() IS NOT NULL) WITH CHECK (auth.uid() IS NOT NULL);
CREATE TRIGGER trg_hr_perm_requests_updated BEFORE UPDATE ON public.hr_permission_requests
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ============ PAYROLL ============
CREATE TABLE public.hr_payroll_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  run_month int NOT NULL CHECK (run_month BETWEEN 1 AND 12),
  run_year int NOT NULL,
  category public.employee_category NOT NULL,
  status public.payroll_status NOT NULL DEFAULT 'draft',
  processed_by uuid,
  processed_at timestamptz,
  total_gross numeric(14,2) NOT NULL DEFAULT 0,
  total_deductions numeric(14,2) NOT NULL DEFAULT 0,
  total_net numeric(14,2) NOT NULL DEFAULT 0,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (run_month, run_year, category)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.hr_payroll_runs TO authenticated;
GRANT ALL ON public.hr_payroll_runs TO service_role;
ALTER TABLE public.hr_payroll_runs ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth manage hr_payroll_runs" ON public.hr_payroll_runs FOR ALL
  USING (auth.uid() IS NOT NULL) WITH CHECK (auth.uid() IS NOT NULL);
CREATE TRIGGER trg_hr_payroll_runs_updated BEFORE UPDATE ON public.hr_payroll_runs
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TABLE public.hr_payslips (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payroll_run_id uuid NOT NULL REFERENCES public.hr_payroll_runs(id) ON DELETE CASCADE,
  employee_id uuid NOT NULL REFERENCES public.hr_employees(id) ON DELETE CASCADE,
  payable_days numeric(6,2) NOT NULL DEFAULT 0,
  lop_days numeric(6,2) NOT NULL DEFAULT 0,
  earnings jsonb NOT NULL DEFAULT '{}'::jsonb,
  deductions jsonb NOT NULL DEFAULT '{}'::jsonb,
  gross_pay numeric(14,2) NOT NULL DEFAULT 0,
  total_deductions numeric(14,2) NOT NULL DEFAULT 0,
  net_pay numeric(14,2) NOT NULL DEFAULT 0,
  pdf_path text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (payroll_run_id, employee_id)
);
CREATE INDEX hr_payslips_emp_idx ON public.hr_payslips(employee_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.hr_payslips TO authenticated;
GRANT ALL ON public.hr_payslips TO service_role;
ALTER TABLE public.hr_payslips ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth manage hr_payslips" ON public.hr_payslips FOR ALL
  USING (auth.uid() IS NOT NULL) WITH CHECK (auth.uid() IS NOT NULL);
CREATE TRIGGER trg_hr_payslips_updated BEFORE UPDATE ON public.hr_payslips
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TABLE public.hr_payroll_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key text NOT NULL UNIQUE,
  value jsonb NOT NULL,
  description text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.hr_payroll_settings TO authenticated;
GRANT ALL ON public.hr_payroll_settings TO service_role;
ALTER TABLE public.hr_payroll_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth manage hr_payroll_settings" ON public.hr_payroll_settings FOR ALL
  USING (auth.uid() IS NOT NULL) WITH CHECK (auth.uid() IS NOT NULL);
CREATE TRIGGER trg_hr_payroll_settings_updated BEFORE UPDATE ON public.hr_payroll_settings
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

INSERT INTO public.hr_payroll_settings (key, value, description) VALUES
  ('pf', '{"enabled":true,"employee_percent":12,"employer_percent":12,"wage_ceiling":15000}'::jsonb, 'Provident Fund'),
  ('esi', '{"enabled":true,"employee_percent":0.75,"employer_percent":3.25,"wage_ceiling":21000}'::jsonb, 'Employee State Insurance'),
  ('pt', '{"enabled":true,"state":"Tamil Nadu","slabs":[{"min":0,"max":21000,"amount":0},{"min":21001,"max":30000,"amount":135},{"min":30001,"max":45000,"amount":315},{"min":45001,"max":60000,"amount":690},{"min":60001,"max":75000,"amount":1025},{"min":75001,"max":999999999,"amount":1250}]}'::jsonb, 'Professional Tax (TN half-yearly slabs)'),
  ('tds', '{"enabled":false,"flat_percent":0}'::jsonb, 'Tax Deducted at Source'),
  ('currency', '{"symbol":"₹","code":"INR"}'::jsonb, 'Currency');

CREATE TABLE public.hr_attendance_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key text NOT NULL UNIQUE,
  value jsonb NOT NULL,
  description text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.hr_attendance_settings TO authenticated;
GRANT ALL ON public.hr_attendance_settings TO service_role;
ALTER TABLE public.hr_attendance_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth manage hr_att_settings" ON public.hr_attendance_settings FOR ALL
  USING (auth.uid() IS NOT NULL) WITH CHECK (auth.uid() IS NOT NULL);
CREATE TRIGGER trg_hr_att_settings_updated BEFORE UPDATE ON public.hr_attendance_settings
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

INSERT INTO public.hr_attendance_settings (key, value, description) VALUES
  ('shift', '{"shift_start":"09:00","grace_minutes":15,"half_day_after_minutes":120,"full_day_hours":8}'::jsonb, 'Shift defaults'),
  ('week_off', '{"days":[0]}'::jsonb, 'Weekly off days (0=Sun..6=Sat)');

-- ============ COST ENTRIES ============
CREATE TABLE public.hr_cost_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  department_id uuid REFERENCES public.hr_departments(id) ON DELETE SET NULL,
  category public.employee_category NOT NULL,
  cost_month int NOT NULL CHECK (cost_month BETWEEN 1 AND 12),
  cost_year int NOT NULL,
  total_cost numeric(14,2) NOT NULL DEFAULT 0,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (department_id, category, cost_month, cost_year)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.hr_cost_entries TO authenticated;
GRANT ALL ON public.hr_cost_entries TO service_role;
ALTER TABLE public.hr_cost_entries ENABLE ROW LEVEL SECURITY;
CREATE POLICY "auth manage hr_cost_entries" ON public.hr_cost_entries FOR ALL
  USING (auth.uid() IS NOT NULL) WITH CHECK (auth.uid() IS NOT NULL);
CREATE TRIGGER trg_hr_cost_entries_updated BEFORE UPDATE ON public.hr_cost_entries
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- ============ SEED DEPARTMENTS ============
INSERT INTO public.hr_departments (code, name) VALUES
  ('PRD','Production'),
  ('QC','Quality Control'),
  ('DSG','Design'),
  ('PLN','Planning'),
  ('STR','Stores'),
  ('BIL','Billing & Accounts'),
  ('HR','Human Resources'),
  ('ADM','Administration'),
  ('MGT','Management');