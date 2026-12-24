-- Migration: Filter admin_list_portal_users to non-employee accounts & add admin_list_employee_auth for chunked loading
-- Safe to run in Supabase SQL Editor.

DROP FUNCTION IF EXISTS public.admin_list_portal_users();

CREATE OR REPLACE FUNCTION public.admin_list_portal_users()
RETURNS TABLE (
  id uuid,
  email text,
  created_at timestamptz,
  last_sign_in_at timestamptz,
  roles text[],
  username text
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
    ) AS roles,
    coalesce(
      max(nullif(trim(r.username), '')),
      nullif(trim(u.raw_user_meta_data->>'username'), ''),
      nullif(trim(u.raw_user_meta_data->>'full_name'), '')
    )::text AS username
  FROM auth.users u
  LEFT JOIN public.user_roles r ON r.user_id = u.id
  WHERE u.email IS NOT NULL
    AND lower(u.email) NOT LIKE '%@employee.precast.erp'
  GROUP BY u.id, u.email, u.created_at, u.last_sign_in_at, u.raw_user_meta_data
  ORDER BY u.email;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_portal_users() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_list_portal_users() TO authenticated, anon;

-- Dedicated RPC for Employee Logins tab (supports .range() chunking past 1,000 rows)
CREATE OR REPLACE FUNCTION public.admin_list_employee_auth()
RETURNS TABLE (
  id uuid,
  email text,
  last_sign_in_at timestamptz,
  roles text[]
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
  SELECT
    u.id,
    u.email::text,
    u.last_sign_in_at,
    coalesce(
      array_agg(r.role::text) FILTER (WHERE r.role IS NOT NULL),
      ARRAY[]::text[]
    ) AS roles
  FROM auth.users u
  LEFT JOIN public.user_roles r ON r.user_id = u.id
  WHERE u.email IS NOT NULL
    AND lower(u.email) LIKE '%@employee.precast.erp'
  GROUP BY u.id, u.email, u.last_sign_in_at
  ORDER BY u.email;
$$;

REVOKE ALL ON FUNCTION public.admin_list_employee_auth() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_list_employee_auth() TO authenticated;

NOTIFY pgrst, 'reload schema';
