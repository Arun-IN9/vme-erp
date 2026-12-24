-- =========================================================================================
-- RUN THIS IN SUPABASE SQL EDITOR TO FIX EVERYTHING FOR USER MANAGEMENT
-- =========================================================================================

-- 1. Populate missing auth.identities so Supabase Auth can list all users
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

-- 2. Ensure all auth.users rows have correct required metadata and confirmed status
UPDATE auth.users
SET 
  aud = 'authenticated',
  role = 'authenticated',
  email_confirmed_at = coalesce(email_confirmed_at, now()),
  raw_app_meta_data = coalesce(raw_app_meta_data, '{"provider":"email","providers":["email"]}'::jsonb),
  raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb)
WHERE email LIKE '%@employee.precast.erp';

-- 3. Ensure all employee user roles are mapped
INSERT INTO public.user_roles (user_id, role)
SELECT u.id, 'Employee'::public.app_role
FROM auth.users u
WHERE u.email LIKE '%@employee.precast.erp'
ON CONFLICT (user_id, role) DO NOTHING;

-- 4. Create admin_list_portal_users RPC to list users reliably
CREATE OR REPLACE FUNCTION public.admin_list_portal_users()
RETURNS TABLE (
  id uuid,
  email text,
  created_at timestamptz,
  last_sign_in_at timestamptz,
  roles text[]
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
BEGIN
  RETURN QUERY
  SELECT 
    u.id,
    u.email::text,
    u.created_at,
    u.last_sign_in_at,
    coalesce(
      array_agg(r.role::text) FILTER (WHERE r.role IS NOT NULL),
      ARRAY[]::text[]
    ) AS roles
  FROM auth.users u
  LEFT JOIN public.user_roles r ON r.user_id = u.id
  GROUP BY u.id, u.email, u.created_at, u.last_sign_in_at
  ORDER BY u.email;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_portal_users() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_list_portal_users() TO authenticated, anon;
