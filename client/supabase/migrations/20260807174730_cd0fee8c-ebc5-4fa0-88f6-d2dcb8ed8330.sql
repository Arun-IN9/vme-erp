
-- 1. Remove wrongly granted Admin role from hr-admin demo account
DELETE FROM public.user_roles ur
USING auth.users u
WHERE ur.user_id = u.id
  AND u.email = 'hr-admin@precast.erp'
  AND ur.role = 'Admin'::public.app_role;

-- 2. Fix trigger: only exact 'admin' prefix gets Admin
CREATE OR REPLACE FUNCTION public.auto_assign_demo_role()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  prefix text;
  mapped public.app_role;
BEGIN
  IF NEW.email IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.email NOT LIKE '%@precast.erp' AND NEW.email NOT LIKE '%@vendorsphere.in' THEN
    RETURN NEW;
  END IF;

  prefix := split_part(NEW.email, '@', 1);
  mapped := CASE prefix
    WHEN 'admin' THEN 'Admin'
    WHEN 'design-team' THEN 'Design Team'
    WHEN 'planning-team' THEN 'Planning Team'
    WHEN 'production-team' THEN 'Production Team'
    WHEN 'qc-team' THEN 'QC Team'
    WHEN 'store-team' THEN 'Store Team'
    WHEN 'billing-team' THEN 'Billing Team'
    WHEN 'management' THEN 'Management'
    WHEN 'hr-admin' THEN 'HR Admin'
    WHEN 'employee' THEN 'Employee'
    WHEN 'site-engineer' THEN 'Site Engineer'
    WHEN 'accounts' THEN 'Accounts'
    ELSE NULL
  END::public.app_role;

  IF mapped IS NOT NULL THEN
    INSERT INTO public.user_roles (user_id, role)
    VALUES (NEW.id, mapped)
    ON CONFLICT (user_id, role) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$function$;

-- 3. Secure employee-code verification for the login screen (no public table read)
CREATE OR REPLACE FUNCTION public.verify_employee_code(_emp_code text, _password text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.employee_code
    WHERE lower(emp_code) = lower(trim(_emp_code))
      AND password = _password
  )
$function$;

REVOKE ALL ON FUNCTION public.verify_employee_code(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.verify_employee_code(text, text) TO anon, authenticated;
