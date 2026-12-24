-- Allow employees/users explicitly granted User Management or Roles & Permissions
-- in public.user_module_permissions to view and manage labour_billing_login rows
-- without requiring a full Admin / HR Admin role.

CREATE OR REPLACE FUNCTION public.has_module_permission(
  _user_id uuid,
  _module_keys text[]
)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_email text;
  v_meta_code text;
  v_prefix text;
  v_codes text[] := ARRAY[]::text[];
  v_num int;
BEGIN
  IF _user_id IS NULL OR _module_keys IS NULL OR cardinality(_module_keys) = 0 THEN
    RETURN false;
  END IF;

  SELECT
    lower(coalesce(u.email, '')),
    upper(trim(coalesce(u.raw_user_meta_data->>'emp_code', '')))
  INTO v_email, v_meta_code
  FROM auth.users u
  WHERE u.id = _user_id;

  IF v_email LIKE '%@employee.precast.erp' THEN
    v_prefix := upper(trim(split_part(v_email, '@', 1)));
    IF v_prefix <> '' AND v_prefix <> 'EMPLOYEE' THEN
      v_codes := array_append(v_codes, v_prefix);
      IF v_prefix ~ '^[0-9]+$' THEN
        v_num := v_prefix::int;
        v_codes := array_append(v_codes, v_num::text);
        v_codes := array_append(v_codes, lpad(v_num::text, 5, '0'));
      END IF;
    END IF;
  END IF;

  IF v_meta_code <> '' THEN
    v_codes := array_append(v_codes, v_meta_code);
    IF v_meta_code ~ '^[0-9]+$' THEN
      v_num := v_meta_code::int;
      v_codes := array_append(v_codes, v_num::text);
      v_codes := array_append(v_codes, lpad(v_num::text, 5, '0'));
    END IF;
  END IF;

  RETURN EXISTS (
    SELECT 1
    FROM public.user_module_permissions p
    WHERE p.is_granted = true
      AND p.module_key = ANY(_module_keys)
      AND (
        p.user_id = _user_id
        OR (cardinality(v_codes) > 0 AND upper(trim(p.emp_code)) = ANY(v_codes))
      )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.has_module_permission(uuid, text[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.has_module_permission(uuid, text[]) TO authenticated;

DROP POLICY IF EXISTS "Admins manage nmr logins" ON public.labour_billing_login;
CREATE POLICY "Admins manage nmr logins" ON public.labour_billing_login
  FOR ALL TO authenticated
  USING (
    has_role(auth.uid(), 'Admin'::app_role)
    OR has_role(auth.uid(), 'HR Admin'::app_role)
    OR public.has_module_permission(auth.uid(), ARRAY['admin-user-management', 'admin-roles-permissions'])
  )
  WITH CHECK (
    has_role(auth.uid(), 'Admin'::app_role)
    OR has_role(auth.uid(), 'HR Admin'::app_role)
    OR public.has_module_permission(auth.uid(), ARRAY['admin-user-management', 'admin-roles-permissions'])
  );

NOTIFY pgrst, 'reload schema';
