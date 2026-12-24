ALTER TABLE public.employee_loans DROP CONSTRAINT IF EXISTS employee_loans_status_check;
ALTER TABLE public.employee_loans ADD CONSTRAINT employee_loans_status_check CHECK (status IN ('active', 'completed', 'waiting'));
