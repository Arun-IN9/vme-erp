-- Migration: Add location to face_registration, password to subcontractor_labour, and update auth RPCs

-- 1. Add location column to face_registration table
ALTER TABLE public.face_registration 
ADD COLUMN IF NOT EXISTS location TEXT;

CREATE INDEX IF NOT EXISTS idx_face_reg_location ON public.face_registration(location);

-- 2. Add password column to subcontractor_labour table
ALTER TABLE public.subcontractor_labour 
ADD COLUMN IF NOT EXISTS password TEXT;

-- 3. Enable pgcrypto for random blowfish salting
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Set default password as same as their employee_code using random salting
UPDATE public.subcontractor_labour
SET password = extensions.crypt(trim(employee_code), extensions.gen_salt('bf'))
WHERE employee_code IS NOT NULL 
  AND trim(employee_code) <> '' 
  AND (password IS NULL OR password = '' OR left(password, 1) <> '$');

-- 4. Update verify_employee_code RPC function to support subcontractor_labour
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

  -- 2. Check blue_collar_employees
  IF stored_hash IS NULL THEN
    SELECT password INTO stored_hash 
    FROM public.blue_collar_employees
    WHERE lower(trim(emp_id)) IN (clean_code, unpadded_code, padded_code)
      AND password IS NOT NULL AND password <> ''
    LIMIT 1;
  END IF;

  -- 3. Check subcontractor_labour
  IF stored_hash IS NULL THEN
    SELECT password INTO stored_hash 
    FROM public.subcontractor_labour
    WHERE lower(trim(employee_code)) IN (clean_code, unpadded_code, padded_code)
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

  -- Plain text check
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

-- 5. Update change_employee_password RPC function to support subcontractor_labour
DROP FUNCTION IF EXISTS public.change_employee_password(text, text);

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
  hashed_pwd text;
BEGIN
  clean_code := lower(trim(_emp_code));
  IF clean_code ~ '^[0-9]+$' THEN
    unpadded_code := (clean_code::int)::text;
    padded_code := lpad((clean_code::int)::text, 5, '0');
  ELSE
    unpadded_code := clean_code;
    padded_code := clean_code;
  END IF;

  hashed_pwd := extensions.crypt(_new_password, extensions.gen_salt('bf'));

  -- Update vme_staff
  UPDATE public.vme_staff
  SET password = hashed_pwd
  WHERE lower(trim(emp_id)) IN (clean_code, unpadded_code, padded_code);

  -- Update blue_collar_employees
  UPDATE public.blue_collar_employees
  SET password = hashed_pwd
  WHERE lower(trim(emp_id)) IN (clean_code, unpadded_code, padded_code);

  -- Update subcontractor_labour
  UPDATE public.subcontractor_labour
  SET password = hashed_pwd
  WHERE lower(trim(employee_code)) IN (clean_code, unpadded_code, padded_code);

  -- Update legacy employee_code
  UPDATE public.employee_code
  SET password = hashed_pwd
  WHERE lower(trim(emp_code)) IN (clean_code, unpadded_code, padded_code);

  RETURN true;
END;
$function$;

REVOKE ALL ON FUNCTION public.change_employee_password(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.change_employee_password(text, text) TO anon, authenticated;
