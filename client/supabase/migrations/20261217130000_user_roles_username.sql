-- Migration: Add username column to public.user_roles for Portal Users & update admin_list_portal_users
-- Safe to run in Supabase SQL Editor.

ALTER TABLE public.user_roles ADD COLUMN IF NOT EXISTS username TEXT;

-- Backfill username for existing portal users (non-@employee.precast.erp)
UPDATE public.user_roles ur
SET username = coalesce(
  nullif(trim(u.raw_user_meta_data->>'username'), ''),
  nullif(trim(u.raw_user_meta_data->>'full_name'), ''),
  split_part(u.email, '@', 1)
)
FROM auth.users u
WHERE ur.user_id = u.id
  AND (ur.username IS NULL OR trim(ur.username) = '')
  AND u.email IS NOT NULL
  AND lower(u.email) NOT LIKE '%@employee.precast.erp';

-- Recreate admin_list_portal_users to also return username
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
  GROUP BY u.id, u.email, u.created_at, u.last_sign_in_at, u.raw_user_meta_data
  ORDER BY u.email;
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_portal_users() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_list_portal_users() TO authenticated, anon;

NOTIFY pgrst, 'reload schema';
