-- Create a secure RPC function for employees to change their own passwords
-- This bypasses RLS and allows for explicit permission checks.

CREATE OR REPLACE FUNCTION public.change_employee_password(_emp_code text, _new_password text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $function$
DECLARE
  jwt_email text;
  caller_emp_code text;
BEGIN
  -- Extract the email from the JWT (e.g. '00049@employee.precast.erp')
  jwt_email := coalesce(auth.jwt() ->> 'email', '');
  caller_emp_code := lower(split_part(jwt_email, '@', 1));

  -- Verify that the person changing the password is the employee themselves OR an HR Admin
  IF caller_emp_code <> lower(trim(_emp_code)) THEN
    IF NOT public.has_role(auth.uid(), 'HR Admin') THEN
      RAISE EXCEPTION 'Unauthorized: You can only change your own password.';
    END IF;
  END IF;

  -- Update the password
  UPDATE public.employee_code 
  SET password = _new_password
  WHERE lower(trim(emp_code)) = lower(trim(_emp_code));

  -- Return true if at least one row was updated
  IF FOUND THEN
    RETURN true;
  ELSE
    RAISE EXCEPTION 'Employee code not found in the database.';
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION public.change_employee_password(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.change_employee_password(text, text) TO anon, authenticated;

-- Tell PostgREST to reload its schema cache
NOTIFY pgrst, 'reload schema';
