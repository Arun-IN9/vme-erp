-- Migration: Add password to vme_management and update employee authentication functions
-- Description: Enables password storage with random salting for Others/Management, syncs to employee_code, and extends verify_employee_code & change_employee_password

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Add password column to vme_management
ALTER TABLE public.vme_management 
ADD COLUMN IF NOT EXISTS password TEXT;

-- 2. Populate existing vme_management rows with random-salted bcrypt hashes
UPDATE public.vme_management
SET password = extensions.crypt(trim(emp_id), extensions.gen_salt('bf', 10))
WHERE (password IS NULL OR password = '') AND emp_id IS NOT NULL AND emp_id <> '';

-- 3. Sync all vme_management rows to employee_code registry
INSERT INTO public.employee_code (emp_code, password, department_id)
SELECT 
  trim(m.emp_id), 
  m.password, 
  m.department_id
FROM public.vme_management m
WHERE m.emp_id IS NOT NULL AND m.emp_id <> ''
ON CONFLICT (emp_code) DO UPDATE
SET 
  password = EXCLUDED.password,
  department_id = COALESCE(EXCLUDED.department_id, employee_code.department_id);

-- 4. Update verify_employee_code function to authenticate vme_staff, blue_collar_employees, and vme_management
CREATE OR REPLACE FUNCTION public.verify_employee_code(_emp_code text, _password text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $function$
DECLARE
  stored_hash text;
  clean_code text;
  unpadded_code text;
  padded_code text;
BEGIN
  clean_code := lower(trim(_emp_code));
  IF clean_code ~ '^[0-9]+$' THEN
    unpadded_code := (clean_code::int)::text;
    padded_code := lpad((clean_code::int)::text, 5, '0');
  ELSE
    unpadded_code := clean_code;
    padded_code := clean_code;
  END IF;

  -- 1. Check vme_staff
  SELECT password INTO stored_hash 
  FROM public.vme_staff
  WHERE lower(trim(emp_id)) IN (clean_code, unpadded_code, padded_code)
    AND password IS NOT NULL AND password <> ''
  LIMIT 1;

  -- 2. Check blue_collar_employees
  IF stored_hash IS NULL THEN
    SELECT password INTO stored_hash 
    FROM public.blue_collar_employees
    WHERE lower(trim(emp_id)) IN (clean_code, unpadded_code, padded_code)
      AND password IS NOT NULL AND password <> ''
    LIMIT 1;
  END IF;

  -- 3. Check vme_management (Others / Management)
  IF stored_hash IS NULL THEN
    SELECT password INTO stored_hash 
    FROM public.vme_management
    WHERE lower(trim(emp_id)) IN (clean_code, unpadded_code, padded_code)
      AND password IS NOT NULL AND password <> ''
    LIMIT 1;
  END IF;

  -- 4. Fallback to employee_code
  IF stored_hash IS NULL THEN
    SELECT password INTO stored_hash 
    FROM public.employee_code
    WHERE lower(trim(emp_code)) IN (clean_code, unpadded_code, padded_code)
      AND password IS NOT NULL AND password <> ''
    LIMIT 1;
  END IF;

  IF stored_hash IS NULL THEN
    RETURN FALSE;
  END IF;

  -- Plain text fallback check
  IF left(stored_hash, 1) <> '$' THEN
    RETURN stored_hash = _password;
  END IF;

  -- Bcrypt check for $2b$ / $2a$ hashes
  IF left(stored_hash, 4) = '$2b$' THEN
    RETURN extensions.crypt(_password, '$2a$' || substr(stored_hash, 5)) = ('$2a$' || substr(stored_hash, 5));
  END IF;

  RETURN extensions.crypt(_password, stored_hash) = stored_hash;
END;
$function$;

REVOKE ALL ON FUNCTION public.verify_employee_code(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.verify_employee_code(text, text) TO anon, authenticated;

-- 5. Update change_employee_password function to support vme_management
CREATE OR REPLACE FUNCTION public.change_employee_password(_emp_code text, _new_password text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $function$
DECLARE
  clean_code text;
  unpadded_code text;
  padded_code text;
BEGIN
  clean_code := lower(trim(_emp_code));
  IF clean_code ~ '^[0-9]+$' THEN
    unpadded_code := (clean_code::int)::text;
    padded_code := lpad((clean_code::int)::text, 5, '0');
  ELSE
    unpadded_code := clean_code;
    padded_code := clean_code;
  END IF;

  -- Update vme_staff
  UPDATE public.vme_staff 
  SET password = _new_password
  WHERE lower(trim(emp_id)) IN (clean_code, unpadded_code, padded_code);

  -- Update blue_collar_employees
  UPDATE public.blue_collar_employees 
  SET password = _new_password
  WHERE lower(trim(emp_id)) IN (clean_code, unpadded_code, padded_code);

  -- Update vme_management
  UPDATE public.vme_management
  SET password = _new_password
  WHERE lower(trim(emp_id)) IN (clean_code, unpadded_code, padded_code);

  -- Update employee_code table
  UPDATE public.employee_code
  SET password = _new_password
  WHERE lower(trim(emp_code)) IN (clean_code, unpadded_code, padded_code);

  RETURN true;
END;
$function$;

REVOKE ALL ON FUNCTION public.change_employee_password(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.change_employee_password(text, text) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';

