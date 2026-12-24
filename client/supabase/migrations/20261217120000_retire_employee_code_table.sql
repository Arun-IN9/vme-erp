-- Migration: Retire public.employee_code and move all employee login/password logic to the 4 HR tables
-- Tables: vme_staff, vme_management, blue_collar_employees, subcontractor_labour
-- Safe to run in Supabase SQL Editor.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Ensure password column exists on all 4 HR tables
ALTER TABLE public.vme_staff ADD COLUMN IF NOT EXISTS password TEXT;
ALTER TABLE public.vme_management ADD COLUMN IF NOT EXISTS password TEXT;
ALTER TABLE public.blue_collar_employees ADD COLUMN IF NOT EXISTS password TEXT;
ALTER TABLE public.subcontractor_labour ADD COLUMN IF NOT EXISTS password TEXT;

-- 2. If public.employee_code still exists, backfill any passwords from employee_code into the 4 HR tables
--    so users whose passwords were reset in /admin/users do not lose their current password.
DO $$
BEGIN
  IF to_regclass('public.employee_code') IS NOT NULL THEN
    UPDATE public.vme_staff s
    SET password = ec.password
    FROM public.employee_code ec
    WHERE ec.password IS NOT NULL AND ec.password <> ''
      AND lower(trim(s.emp_id)) = lower(trim(ec.emp_code));

    UPDATE public.blue_collar_employees b
    SET password = ec.password
    FROM public.employee_code ec
    WHERE ec.password IS NOT NULL AND ec.password <> ''
      AND lower(trim(b.emp_id)) = lower(trim(ec.emp_code));

    UPDATE public.vme_management m
    SET password = ec.password
    FROM public.employee_code ec
    WHERE ec.password IS NOT NULL AND ec.password <> ''
      AND lower(trim(m.emp_id)) = lower(trim(ec.emp_code));

    UPDATE public.subcontractor_labour sl
    SET password = ec.password
    FROM public.employee_code ec
    WHERE ec.password IS NOT NULL AND ec.password <> ''
      AND lower(trim(sl.employee_code)) = lower(trim(ec.emp_code));
  END IF;
END $$;

-- 3. Populate default bcrypt-hashed code for any HR rows still missing a password
UPDATE public.vme_staff
SET password = extensions.crypt(upper(trim(emp_id)), extensions.gen_salt('bf', 10))
WHERE (password IS NULL OR password = '') AND emp_id IS NOT NULL AND trim(emp_id) <> '';

UPDATE public.blue_collar_employees
SET password = extensions.crypt(upper(trim(emp_id)), extensions.gen_salt('bf', 10))
WHERE (password IS NULL OR password = '') AND emp_id IS NOT NULL AND trim(emp_id) <> '';

UPDATE public.vme_management
SET password = extensions.crypt(upper(trim(emp_id)), extensions.gen_salt('bf', 10))
WHERE (password IS NULL OR password = '') AND emp_id IS NOT NULL AND trim(emp_id) <> '';

UPDATE public.subcontractor_labour
SET password = extensions.crypt(upper(trim(employee_code)), extensions.gen_salt('bf', 10))
WHERE (password IS NULL OR password = '') AND employee_code IS NOT NULL AND trim(employee_code) <> '';

-- 4. Functional indexes on trimmed lowercase employee codes for fast login & reset lookups
CREATE INDEX IF NOT EXISTS idx_vme_staff_emp_id_lower ON public.vme_staff (lower(trim(emp_id)));
CREATE INDEX IF NOT EXISTS idx_blue_collar_emp_id_lower ON public.blue_collar_employees (lower(trim(emp_id)));
CREATE INDEX IF NOT EXISTS idx_vme_management_emp_id_lower ON public.vme_management (lower(trim(emp_id)));
CREATE INDEX IF NOT EXISTS idx_subcontractor_labour_code_lower ON public.subcontractor_labour (lower(trim(employee_code)));

-- 5. Update verify_employee_code to check all 4 HR tables directly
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
  clean_code := lower(trim(coalesce(_emp_code, '')));
  IF clean_code = '' THEN
    RETURN FALSE;
  END IF;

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

  -- 3. Check vme_management
  IF stored_hash IS NULL THEN
    SELECT password INTO stored_hash
    FROM public.vme_management
    WHERE lower(trim(emp_id)) IN (clean_code, unpadded_code, padded_code)
      AND password IS NOT NULL AND password <> ''
    LIMIT 1;
  END IF;

  -- 4. Check subcontractor_labour
  IF stored_hash IS NULL THEN
    SELECT password INTO stored_hash
    FROM public.subcontractor_labour
    WHERE lower(trim(employee_code)) IN (clean_code, unpadded_code, padded_code)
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

-- 6. Update change_employee_password to update all 4 HR tables directly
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
  affected_rows int := 0;
  step_rows int := 0;
BEGIN
  clean_code := lower(trim(coalesce(_emp_code, '')));
  IF clean_code = '' THEN
    RETURN FALSE;
  END IF;

  IF clean_code ~ '^[0-9]+$' THEN
    unpadded_code := (clean_code::int)::text;
    padded_code := lpad((clean_code::int)::text, 5, '0');
  ELSE
    unpadded_code := clean_code;
    padded_code := clean_code;
  END IF;

  UPDATE public.vme_staff
  SET password = _new_password
  WHERE lower(trim(emp_id)) IN (clean_code, unpadded_code, padded_code);
  GET DIAGNOSTICS step_rows = ROW_COUNT;
  affected_rows := affected_rows + step_rows;

  UPDATE public.blue_collar_employees
  SET password = _new_password
  WHERE lower(trim(emp_id)) IN (clean_code, unpadded_code, padded_code);
  GET DIAGNOSTICS step_rows = ROW_COUNT;
  affected_rows := affected_rows + step_rows;

  UPDATE public.vme_management
  SET password = _new_password
  WHERE lower(trim(emp_id)) IN (clean_code, unpadded_code, padded_code);
  GET DIAGNOSTICS step_rows = ROW_COUNT;
  affected_rows := affected_rows + step_rows;

  UPDATE public.subcontractor_labour
  SET password = _new_password
  WHERE lower(trim(employee_code)) IN (clean_code, unpadded_code, padded_code);
  GET DIAGNOSTICS step_rows = ROW_COUNT;
  affected_rows := affected_rows + step_rows;

  RETURN affected_rows > 0;
END;
$function$;

REVOKE ALL ON FUNCTION public.change_employee_password(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.change_employee_password(text, text) TO anon, authenticated;

-- 7. RPC for /admin/users -> Employee Logins tab
CREATE OR REPLACE FUNCTION public.admin_list_employee_logins()
RETURNS TABLE (
  emp_code text,
  department_id text,
  source_table text,
  created_at timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT DISTINCT ON (upper(trim(t.emp_code)))
    upper(trim(t.emp_code)) AS emp_code,
    t.department_id,
    t.source_table,
    t.created_at
  FROM (
    SELECT emp_id::text AS emp_code, department_id::text AS department_id, 'vme_staff'::text AS source_table, created_at
    FROM public.vme_staff
    WHERE emp_id IS NOT NULL AND trim(emp_id) <> ''
    UNION ALL
    SELECT emp_id::text AS emp_code, department_id::text AS department_id, 'vme_management'::text AS source_table, created_at
    FROM public.vme_management
    WHERE emp_id IS NOT NULL AND trim(emp_id) <> ''
    UNION ALL
    SELECT emp_id::text AS emp_code, department_id::text AS department_id, 'blue_collar_employees'::text AS source_table, created_at
    FROM public.blue_collar_employees
    WHERE emp_id IS NOT NULL AND trim(emp_id) <> ''
    UNION ALL
    SELECT employee_code::text AS emp_code, department_id::text AS department_id, 'subcontractor_labour'::text AS source_table, created_at
    FROM public.subcontractor_labour
    WHERE employee_code IS NOT NULL AND trim(employee_code) <> ''
  ) t
  ORDER BY upper(trim(t.emp_code)), t.created_at DESC NULLS LAST;
$$;

REVOKE ALL ON FUNCTION public.admin_list_employee_logins() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_list_employee_logins() TO authenticated;

-- 8. Update provision_missing_employee_auth_users to read from the 4 HR tables instead of employee_code
CREATE OR REPLACE FUNCTION public.provision_missing_employee_auth_users()
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
  rec RECORD;
  new_user_id uuid;
  raw_code text;
  emp_email text;
  dummy_pwd text;
  created_count int := 0;
  existing_count int := 0;
BEGIN
  FOR rec IN (
    SELECT DISTINCT upper(trim(code)) AS emp_code
    FROM (
      SELECT emp_id AS code FROM public.vme_staff WHERE emp_id IS NOT NULL AND trim(emp_id) <> ''
      UNION ALL
      SELECT emp_id AS code FROM public.vme_management WHERE emp_id IS NOT NULL AND trim(emp_id) <> ''
      UNION ALL
      SELECT emp_id AS code FROM public.blue_collar_employees WHERE emp_id IS NOT NULL AND trim(emp_id) <> ''
      UNION ALL
      SELECT employee_code AS code FROM public.subcontractor_labour WHERE employee_code IS NOT NULL AND trim(employee_code) <> ''
    ) all_emps
    ORDER BY 1
  ) LOOP
    raw_code := rec.emp_code;
    IF raw_code = '' THEN
      CONTINUE;
    END IF;

    emp_email := lower(raw_code || '@employee.precast.erp');
    dummy_pwd := raw_code || '#SecureEmployee2026!';

    IF EXISTS (SELECT 1 FROM auth.users WHERE lower(email) = emp_email) THEN
      existing_count := existing_count + 1;
      UPDATE auth.users
      SET
        email_confirmed_at = coalesce(email_confirmed_at, now()),
        encrypted_password = extensions.crypt(dummy_pwd, extensions.gen_salt('bf'))
      WHERE lower(email) = emp_email;
    ELSE
      new_user_id := gen_random_uuid();

      INSERT INTO auth.users (
        instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
        confirmation_token, recovery_token, email_change_token_new, email_change,
        email_change_token_current, reauthentication_token, phone_change, phone_change_token,
        raw_app_meta_data, raw_user_meta_data, is_super_admin, created_at, updated_at
      ) VALUES (
        '00000000-0000-0000-0000-000000000000',
        new_user_id,
        'authenticated',
        'authenticated',
        emp_email,
        extensions.crypt(dummy_pwd, extensions.gen_salt('bf')),
        now(),
        '', '', '', '',
        '', '', '', '',
        '{"provider":"email","providers":["email"]}'::jsonb,
        jsonb_build_object('employee_code', raw_code, 'role', 'Employee'),
        FALSE,
        now(),
        now()
      );

      INSERT INTO auth.identities (
        id, user_id, identity_data, provider, provider_id, last_sign_in_at, created_at, updated_at
      ) VALUES (
        new_user_id,
        new_user_id,
        json_build_object('sub', new_user_id::text, 'email', emp_email)::jsonb,
        'email',
        new_user_id::text,
        NULL,
        now(),
        now()
      ) ON CONFLICT DO NOTHING;

      INSERT INTO public.user_roles (user_id, role, username)
      VALUES (new_user_id, 'Employee'::public.app_role, raw_code)
      ON CONFLICT (user_id, role) DO UPDATE
      SET username = coalesce(nullif(trim(user_roles.username), ''), EXCLUDED.username);

      created_count := created_count + 1;
    END IF;
  END LOOP;

  INSERT INTO auth.identities (
    id, user_id, identity_data, provider, provider_id, last_sign_in_at, created_at, updated_at
  )
  SELECT
    u.id,
    u.id,
    json_build_object('sub', u.id::text, 'email', u.email)::jsonb,
    'email',
    u.id::text,
    u.last_sign_in_at,
    coalesce(u.created_at, now()),
    coalesce(u.updated_at, now())
  FROM auth.users u
  WHERE NOT EXISTS (
    SELECT 1 FROM auth.identities i WHERE i.user_id = u.id
  )
  ON CONFLICT DO NOTHING;

  RETURN json_build_object('created_count', created_count, 'existing_count', existing_count);
END;
$$;

REVOKE ALL ON FUNCTION public.provision_missing_employee_auth_users() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.provision_missing_employee_auth_users() TO authenticated;

-- Note: public.employee_code is kept intact as a legacy/backup table (no longer read or written by the app).

NOTIFY pgrst, 'reload schema';
