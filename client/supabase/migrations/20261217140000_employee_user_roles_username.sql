-- Migration: Populate user_roles.username with emp_code for employee logins & keep it updated in provision_missing_employee_auth_users
-- Safe to run in Supabase SQL Editor.

-- 1. Backfill existing employee rows in public.user_roles
UPDATE public.user_roles ur
SET username = upper(split_part(u.email, '@', 1))
FROM auth.users u
WHERE ur.user_id = u.id
  AND (ur.username IS NULL OR trim(ur.username) = '')
  AND u.email IS NOT NULL
  AND lower(u.email) LIKE '%@employee.precast.erp'
  AND lower(u.email) <> 'employee@employee.precast.erp';

-- 2. Update provision_missing_employee_auth_users so future provisioned employees also store emp_code in user_roles.username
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

      UPDATE public.user_roles ur
      SET username = raw_code
      FROM auth.users u
      WHERE ur.user_id = u.id
        AND lower(u.email) = emp_email
        AND (ur.username IS NULL OR trim(ur.username) = '');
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

NOTIFY pgrst, 'reload schema';
