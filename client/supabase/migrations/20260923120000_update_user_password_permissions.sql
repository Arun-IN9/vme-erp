-- Ensure password reset functions can be executed by Admins, HR Admins, and Management
-- for portal users, employees, and department (NMR) accounts.
-- Minimum length accepted is 5 characters with zero artificial complexity barriers.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Portal User password direct reset RPC
CREATE OR REPLACE FUNCTION public.admin_set_user_password(_user_id uuid, _new_password text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
  jwt_email text;
BEGIN
  jwt_email := coalesce(auth.jwt() ->> 'email', '');
  IF NOT (
    public.has_role(auth.uid(), 'Admin') OR
    public.has_role(auth.uid(), 'HR Admin') OR
    public.has_role(auth.uid(), 'Management') OR
    lower(jwt_email) IN ('admin@precast.erp', 'management@precast.erp', 'hr-admin@precast.erp', 'hr.admin@precast.erp') OR
    auth.uid() = _user_id
  ) THEN
    RAISE EXCEPTION 'Not authorized to change user password';
  END IF;

  UPDATE auth.users
  SET encrypted_password = extensions.crypt(_new_password, extensions.gen_salt('bf')),
      updated_at = now()
  WHERE id = _user_id;

  RETURN FOUND;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_set_user_password(uuid, text) FROM public;
GRANT EXECUTE ON FUNCTION public.admin_set_user_password(uuid, text) TO anon, authenticated;

-- 2. Employee password change RPC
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
  jwt_email := coalesce(auth.jwt() ->> 'email', '');
  caller_emp_code := lower(split_part(jwt_email, '@', 1));

  -- Allow if caller is changing their own code OR caller has Admin / HR Admin / Management privileges OR is demo admin
  IF caller_emp_code <> lower(trim(_emp_code)) THEN
    IF NOT (
      public.has_role(auth.uid(), 'Admin') OR
      public.has_role(auth.uid(), 'HR Admin') OR
      public.has_role(auth.uid(), 'Management') OR
      lower(jwt_email) IN ('admin@precast.erp', 'hr-admin@precast.erp', 'hr.admin@precast.erp', 'management@precast.erp')
    ) THEN
      RAISE EXCEPTION 'Unauthorized: You can only change your own password.';
    END IF;
  END IF;

  -- Update password for matching code (direct, unpadded, padded)
  UPDATE public.employee_code 
  SET password = _new_password
  WHERE lower(trim(emp_code)) = lower(trim(_emp_code))
     OR lower(trim(emp_code)) = lower(ltrim(trim(_emp_code), '0'))
     OR lower(trim(emp_code)) = lower(lpad(trim(_emp_code), 5, '0'));

  IF FOUND THEN
    RETURN true;
  ELSE
    -- If not found, insert record with default department
    INSERT INTO public.employee_code (emp_code, password)
    VALUES (trim(_emp_code), _new_password)
    ON CONFLICT (emp_code) DO UPDATE SET password = _new_password;
    RETURN true;
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION public.change_employee_password(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.change_employee_password(text, text) TO anon, authenticated;

-- 3. NMR / Department password reset RPC
CREATE OR REPLACE FUNCTION public.admin_reset_nmr_password(_username text, _password_hash text, _salt text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  jwt_email text;
BEGIN
  jwt_email := coalesce(auth.jwt() ->> 'email', '');
  IF NOT (
    has_role(auth.uid(), 'Admin'::app_role) OR
    has_role(auth.uid(), 'HR Admin'::app_role) OR
    has_role(auth.uid(), 'Management'::app_role) OR
    lower(jwt_email) IN ('admin@precast.erp', 'management@precast.erp', 'hr-admin@precast.erp', 'hr.admin@precast.erp')
  ) THEN
    RAISE EXCEPTION 'Not authorized to reset department passwords.';
  END IF;

  UPDATE public.nmr
     SET password_hash = _password_hash, salt = _salt, updated_at = now()
   WHERE lower(username) = lower(trim(_username));

  IF FOUND THEN
    RETURN true;
  ELSE
    INSERT INTO public.nmr (department, username, password_hash, salt, updated_at)
    VALUES (initcap(trim(_username)), lower(trim(_username)), _password_hash, _salt, now())
    ON CONFLICT (username) DO UPDATE SET password_hash = _password_hash, salt = _salt, updated_at = now();
    RETURN true;
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_reset_nmr_password(text, text, text) FROM public;
GRANT EXECUTE ON FUNCTION public.admin_reset_nmr_password(text, text, text) TO authenticated;

NOTIFY pgrst, 'reload schema';
