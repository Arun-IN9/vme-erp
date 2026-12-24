-- Migration to auto-provision all missing employee logins into auth.users, auth.identities, and public.user_roles

CREATE EXTENSION IF NOT EXISTS pgcrypto;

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
  FOR rec IN (SELECT emp_code FROM public.employee_code ORDER BY emp_code) LOOP
    raw_code := upper(trim(rec.emp_code));
    IF raw_code = '' THEN
      CONTINUE;
    END IF;
    
    emp_email := lower(raw_code || '@employee.precast.erp');
    dummy_pwd := raw_code || '#SecureEmployee2026!';
    
    -- Check if user already exists in auth.users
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
        instance_id,
        id,
        aud,
        role,
        email,
        encrypted_password,
        email_confirmed_at,
        raw_app_meta_data,
        raw_user_meta_data,
        is_super_admin,
        created_at,
        updated_at
      ) VALUES (
        '00000000-0000-0000-0000-000000000000',
        new_user_id,
        'authenticated',
        'authenticated',
        emp_email,
        extensions.crypt(dummy_pwd, extensions.gen_salt('bf')),
        now(),
        '{"provider":"email","providers":["email"]}'::jsonb,
        jsonb_build_object('employee_code', raw_code, 'role', 'Employee'),
        FALSE,
        now(),
        now()
      );

      INSERT INTO auth.identities (
        id,
        user_id,
        identity_data,
        provider,
        provider_id,
        last_sign_in_at,
        created_at,
        updated_at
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

      -- Assign Employee role
      INSERT INTO public.user_roles (user_id, role)
      VALUES (new_user_id, 'Employee'::public.app_role)
      ON CONFLICT (user_id, role) DO NOTHING;
      
      created_count := created_count + 1;
    END IF;
  END LOOP;

  -- Ensure any existing users also have identities linked
  INSERT INTO auth.identities (
    id,
    user_id,
    identity_data,
    provider,
    provider_id,
    last_sign_in_at,
    created_at,
    updated_at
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

  RETURN json_build_object(
    'success', true,
    'created_count', created_count,
    'existing_count', existing_count,
    'total', created_count + existing_count
  );
END;
$$;

REVOKE ALL ON FUNCTION public.provision_missing_employee_auth_users() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.provision_missing_employee_auth_users() TO anon, authenticated;
