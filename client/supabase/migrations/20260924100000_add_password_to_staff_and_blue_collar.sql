-- 1. Add missing columns to vme_staff, blue_collar_employees, and subcontractor_labour
ALTER TABLE public.vme_staff ADD COLUMN IF NOT EXISTS password TEXT;
ALTER TABLE public.vme_staff ADD COLUMN IF NOT EXISTS epf_number TEXT;
ALTER TABLE public.vme_staff ADD COLUMN IF NOT EXISTS department_id TEXT;
ALTER TABLE public.vme_staff ADD COLUMN IF NOT EXISTS designation_id TEXT;
ALTER TABLE public.vme_staff ADD COLUMN IF NOT EXISTS location_id TEXT;

ALTER TABLE public.blue_collar_employees ADD COLUMN IF NOT EXISTS password TEXT;
ALTER TABLE public.blue_collar_employees ADD COLUMN IF NOT EXISTS department_id TEXT;
ALTER TABLE public.blue_collar_employees ADD COLUMN IF NOT EXISTS designation_id TEXT;
ALTER TABLE public.blue_collar_employees ADD COLUMN IF NOT EXISTS location_id TEXT;

ALTER TABLE public.vme_management ADD COLUMN IF NOT EXISTS department_id TEXT;
ALTER TABLE public.vme_management ADD COLUMN IF NOT EXISTS designation_id TEXT;
ALTER TABLE public.vme_management ADD COLUMN IF NOT EXISTS location_id TEXT;

ALTER TABLE public.subcontractor_labour ADD COLUMN IF NOT EXISTS department_id TEXT;
ALTER TABLE public.subcontractor_labour ADD COLUMN IF NOT EXISTS designation_id TEXT;
ALTER TABLE public.subcontractor_labour ADD COLUMN IF NOT EXISTS location_id TEXT;
ALTER TABLE public.subcontractor_labour ADD COLUMN IF NOT EXISTS bill_type TEXT DEFAULT 'NMR';
ALTER TABLE public.subcontractor_labour ADD COLUMN IF NOT EXISTS per_month_salary NUMERIC;
ALTER TABLE public.subcontractor_labour ADD COLUMN IF NOT EXISTS per_day_salary NUMERIC;
ALTER TABLE public.subcontractor_labour ADD COLUMN IF NOT EXISTS per_hour_salary NUMERIC;

-- 2. Populate missing passwords and master IDs from employee_code / departments / designations / areas
UPDATE public.vme_staff s
SET password = COALESCE(
  (SELECT ec.password FROM public.employee_code ec WHERE lower(trim(ec.emp_code)) = lower(trim(s.emp_id)) LIMIT 1),
  s.emp_id
)
WHERE s.password IS NULL OR s.password = '';

UPDATE public.blue_collar_employees b
SET password = COALESCE(
  (SELECT ec.password FROM public.employee_code ec WHERE lower(trim(ec.emp_code)) = lower(trim(b.emp_id)) LIMIT 1),
  b.emp_id
)
WHERE b.password IS NULL OR b.password = '';

-- Backfill department_id from employee_code or departments table if null
UPDATE public.vme_staff s
SET department_id = COALESCE(
  s.department_id,
  (SELECT ec.department_id FROM public.employee_code ec WHERE lower(trim(ec.emp_code)) = lower(trim(s.emp_id)) LIMIT 1)
)
WHERE s.department_id IS NULL;

UPDATE public.blue_collar_employees b
SET department_id = COALESCE(
  b.department_id,
  (SELECT ec.department_id FROM public.employee_code ec WHERE lower(trim(ec.emp_code)) = lower(trim(b.emp_id)) LIMIT 1)
)
WHERE b.department_id IS NULL;

-- Populate missing per_month_salary for existing subcontractor labour
UPDATE public.subcontractor_labour
SET per_month_salary = ROUND(per_day_salary * 26)
WHERE (per_month_salary IS NULL OR per_month_salary = 0) AND per_day_salary IS NOT NULL AND per_day_salary > 0;

-- 3. Update verify_employee_code RPC to authenticate against vme_staff & blue_collar_employees
CREATE EXTENSION IF NOT EXISTS pgcrypto;

DROP FUNCTION IF EXISTS public.verify_employee_code(text, text);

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

  -- 2. Check blue_collar_employees if not found in staff
  IF stored_hash IS NULL THEN
    SELECT password INTO stored_hash 
    FROM public.blue_collar_employees
    WHERE lower(trim(emp_id)) IN (clean_code, unpadded_code, padded_code)
      AND password IS NOT NULL AND password <> ''
    LIMIT 1;
  END IF;

  -- 3. Fallback to employee_code for any legacy records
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

  -- Plain text check (for initial passwords matching raw emp_code or default text)
  IF left(stored_hash, 1) <> '$' THEN
    RETURN stored_hash = _password;
  END IF;

  -- Bcrypt check for $2b$ hashes
  IF left(stored_hash, 4) = '$2b$' THEN
    RETURN extensions.crypt(_password, '$2a$' || substr(stored_hash, 5)) = ('$2a$' || substr(stored_hash, 5));
  END IF;

  RETURN extensions.crypt(_password, stored_hash) = stored_hash;
END;
$function$;

REVOKE ALL ON FUNCTION public.verify_employee_code(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.verify_employee_code(text, text) TO anon, authenticated;

-- 4. Update change_employee_password RPC to update vme_staff & blue_collar_employees
DROP FUNCTION IF EXISTS public.change_employee_password(text, text);

CREATE OR REPLACE FUNCTION public.change_employee_password(_emp_code text, _new_password text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $function$
DECLARE
  jwt_email text;
  caller_emp_code text;
  updated_rows int := 0;
  clean_code text;
  unpadded_code text;
  padded_code text;
BEGIN
  jwt_email := coalesce(auth.jwt() ->> 'email', '');
  caller_emp_code := lower(split_part(jwt_email, '@', 1));
  clean_code := lower(trim(_emp_code));

  IF clean_code ~ '^[0-9]+$' THEN
    unpadded_code := (clean_code::int)::text;
    padded_code := lpad((clean_code::int)::text, 5, '0');
  ELSE
    unpadded_code := clean_code;
    padded_code := clean_code;
  END IF;

  -- Authorization check: employee can update own password, or HR Admin / Admin can update any
  IF caller_emp_code <> clean_code AND caller_emp_code <> unpadded_code AND caller_emp_code <> padded_code THEN
    IF NOT public.has_role(auth.uid(), 'HR Admin') AND NOT public.has_role(auth.uid(), 'Admin') THEN
      RAISE EXCEPTION 'Unauthorized: You can only change your own password.';
    END IF;
  END IF;

  -- Update vme_staff
  UPDATE public.vme_staff 
  SET password = _new_password
  WHERE lower(trim(emp_id)) IN (clean_code, unpadded_code, padded_code);
  GET DIAGNOSTICS updated_rows = ROW_COUNT;

  -- Update blue_collar_employees
  UPDATE public.blue_collar_employees 
  SET password = _new_password
  WHERE lower(trim(emp_id)) IN (clean_code, unpadded_code, padded_code);
  IF ROW_COUNT > 0 THEN
    updated_rows := updated_rows + ROW_COUNT;
  END IF;

  -- Also sync to employee_code table for backward compatibility
  UPDATE public.employee_code
  SET password = _new_password
  WHERE lower(trim(emp_code)) IN (clean_code, unpadded_code, padded_code);

  RETURN true;
END;
$function$;

REVOKE ALL ON FUNCTION public.change_employee_password(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.change_employee_password(text, text) TO anon, authenticated;

NOTIFY pgrst, 'reload schema';
