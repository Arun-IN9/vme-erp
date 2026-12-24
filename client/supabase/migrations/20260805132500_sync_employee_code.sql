-- Create a trigger function to sync hr_employees.employee_id to employee_code.emp_code
CREATE OR REPLACE FUNCTION public.sync_employee_code_on_insert()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.employee_id IS NOT NULL THEN
    INSERT INTO employee_code (emp_code, password)
    VALUES (NEW.employee_id, NEW.employee_id)
    ON CONFLICT (emp_code) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Create the trigger
DROP TRIGGER IF EXISTS hr_employees_sync_employee_code ON public.hr_employees;
CREATE TRIGGER hr_employees_sync_employee_code
AFTER INSERT OR UPDATE OF employee_id ON public.hr_employees
FOR EACH ROW
EXECUTE FUNCTION public.sync_employee_code_on_insert();

-- Run a one-time sync for any recently created employees that are missing
INSERT INTO employee_code (emp_code, password)
SELECT DISTINCT employee_id, employee_id FROM public.hr_employees
WHERE employee_id IS NOT NULL
ON CONFLICT (emp_code) DO NOTHING;
