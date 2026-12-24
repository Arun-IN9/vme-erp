-- =============================================================================
-- SECURITY FIX — FOR REVIEW ONLY. NOT APPLIED. DO NOT RUN WITHOUT OWNER SIGN-OFF.
-- =============================================================================
-- Target: live Supabase (Lovable Cloud) project, schema `public`.
-- Read security-fix/README.md first: it lists every screen that calls these
-- functions and what changes for each one.
--
-- What this closes:
--   1. admin_set_user_password (both overloads): callable by anon with no check;
--      lets anyone set the password of ANY auth user (including Admin).
--   2. change_employee_password: callable by anon with no check; lets anyone set
--      any employee's portal password; accepts plaintext.
--   3. admin_list_portal_users: callable by anon; leaks every portal login.
--      admin_list_employee_auth: any logged-in user can list employee logins.
--   4. user_module_permissions: any logged-in user can INSERT/UPDATE/DELETE,
--      i.e. grant themselves 'admin-user-management' and pass every admin check.
--      has_module_permission also trusted user-editable user_metadata.emp_code.
--   5. auto_assign_demo_role (trigger on auth.users): public sign-up is open and
--      auto-confirmed, so signing up as e.g. hr-admin@vendorsphere.in or an unused
--      <role>@precast.erp address auto-grants that role (Admin/HR Admin/Management).
--
--   6. provision_missing_employee_auth_users: an old anon grant survived.
--
-- Rules kept: same function names, signatures and return types; existing
-- bodies are unchanged except for a caller check added in front, and
-- has_module_permission / change_employee_password no longer trusting the
-- user-editable user_metadata.emp_code. One new helper (can_manage_users).
-- No table, column or data is changed.
--
-- Who counts as a "user manager" (same as assertAdmin() in
-- client/src/lib/admin-users.functions.ts and the labour_billing_login policy):
--   role Admin, HR Admin or Management, OR a granted module row for
--   'admin-user-management' / 'admin-roles-permissions'.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 0a. has_module_permission — same signature and result, but it no longer
--     trusts auth.users.raw_user_meta_data->>'emp_code'. Any logged-in user can
--     edit their own user_metadata (supabase.auth.updateUser({ data })), so
--     setting emp_code to an admin-granted employee's code currently passes
--     this check (it guards labour_billing_login and, below, user admin).
--     Still matched: p.user_id = the user, or the code in the user's
--     <CODE>@employee.precast.erp login email (not user-editable).
--     The roles page writes user_id on every row of a user who has a login,
--     so real grants keep working. Q6 in verify_live_readonly.sql lists grants
--     with user_id NULL so you can check.
-- -----------------------------------------------------------------------------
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
  v_prefix text;
  v_codes text[] := ARRAY[]::text[];
  v_num int;
BEGIN
  IF _user_id IS NULL OR _module_keys IS NULL OR cardinality(_module_keys) = 0 THEN
    RETURN false;
  END IF;

  SELECT lower(coalesce(u.email, ''))
  INTO v_email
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
REVOKE ALL ON FUNCTION public.has_module_permission(uuid, text[]) FROM anon;
GRANT EXECUTE ON FUNCTION public.has_module_permission(uuid, text[]) TO authenticated;

-- -----------------------------------------------------------------------------
-- 0b. Helper: can the given user manage users / permissions?
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.can_manage_users(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT _user_id IS NOT NULL AND (
       public.has_role(_user_id, 'Admin'::public.app_role)
    OR public.has_role(_user_id, 'HR Admin'::public.app_role)
    OR public.has_role(_user_id, 'Management'::public.app_role)
    OR public.has_module_permission(_user_id, ARRAY['admin-user-management', 'admin-roles-permissions'])
  );
$$;

REVOKE ALL ON FUNCTION public.can_manage_users(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.can_manage_users(uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.can_manage_users(uuid) TO authenticated;

-- -----------------------------------------------------------------------------
-- 1. admin_set_user_password — both overloads (uuid,text) and (text,uuid)
--    Body unchanged; caller must be a user manager; only an Admin may reset an
--    Admin's password (stops HR Admin / module-granted users taking over Admin).
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_set_user_password(_user_id uuid, _new_password text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth, extensions AS $$
BEGIN
  IF NOT public.can_manage_users(auth.uid()) THEN
    RAISE EXCEPTION 'Forbidden: administrator access required' USING ERRCODE = '42501';
  END IF;
  IF public.has_role(_user_id, 'Admin'::public.app_role)
     AND NOT public.has_role(auth.uid(), 'Admin'::public.app_role) THEN
    RAISE EXCEPTION 'Forbidden: only an Admin can reset an Admin password' USING ERRCODE = '42501';
  END IF;

  UPDATE auth.users
  SET encrypted_password = extensions.crypt(_new_password, extensions.gen_salt('bf')),
      updated_at = now()
  WHERE id = _user_id;
  RETURN FOUND;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_set_user_password(_new_password text, _user_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth, extensions AS $$
BEGIN
  IF NOT public.can_manage_users(auth.uid()) THEN
    RAISE EXCEPTION 'Forbidden: administrator access required' USING ERRCODE = '42501';
  END IF;
  IF public.has_role(_user_id, 'Admin'::public.app_role)
     AND NOT public.has_role(auth.uid(), 'Admin'::public.app_role) THEN
    RAISE EXCEPTION 'Forbidden: only an Admin can reset an Admin password' USING ERRCODE = '42501';
  END IF;

  UPDATE auth.users
  SET encrypted_password = extensions.crypt(_new_password, extensions.gen_salt('bf')),
      updated_at = now()
  WHERE id = _user_id;
  RETURN FOUND;
END;
$$;

-- CREATE OR REPLACE keeps old grants, so revoke explicitly.
REVOKE ALL ON FUNCTION public.admin_set_user_password(uuid, text) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_set_user_password(uuid, text) FROM anon;
GRANT EXECUTE ON FUNCTION public.admin_set_user_password(uuid, text) TO authenticated;
REVOKE ALL ON FUNCTION public.admin_set_user_password(text, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_set_user_password(text, uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.admin_set_user_password(text, uuid) TO authenticated;

-- -----------------------------------------------------------------------------
-- 2. change_employee_password
--    Body copied from 20261217120000_retire_employee_code_table.sql, unchanged.
--    Added: caller must be logged in AND (a user manager OR the employee whose
--    code it is). New value must be a bcrypt hash — both callers
--    (admin.users.tsx, me.settings.tsx) already send bcryptjs hashes, so
--    plaintext passwords can no longer be stored.
-- -----------------------------------------------------------------------------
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
  -- added for the caller check
  v_uid uuid := auth.uid();
  v_email text;
  v_target_norm text;
  v_is_self boolean := false;
BEGIN
  -- ---- caller check (added) ----
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Forbidden: login required' USING ERRCODE = '42501';
  END IF;

  IF _new_password IS NULL OR _new_password !~ '^\$2[aby]\$[0-9]{2}\$.{53}$' THEN
    RAISE EXCEPTION 'Password must be sent as a bcrypt hash' USING ERRCODE = '22023';
  END IF;

  IF NOT public.can_manage_users(v_uid) THEN
    -- Self-service: the caller's own employee code, taken ONLY from the login
    -- email <CODE>@employee.precast.erp. user_metadata.emp_code is NOT used:
    -- users can edit their own metadata. Codes are compared with leading
    -- zeros removed, like the body below does.
    SELECT lower(coalesce(u.email, ''))
      INTO v_email
      FROM auth.users u WHERE u.id = v_uid;

    v_target_norm := lower(trim(coalesce(_emp_code, '')));
    IF v_target_norm ~ '^[0-9]+$' THEN v_target_norm := ltrim(v_target_norm, '0'); END IF;

    IF v_email LIKE '%@employee.precast.erp' THEN
      v_is_self := v_target_norm <> '' AND v_target_norm =
        CASE WHEN split_part(v_email, '@', 1) ~ '^[0-9]+$'
             THEN ltrim(split_part(v_email, '@', 1), '0')
             ELSE split_part(v_email, '@', 1) END;
    END IF;

    IF NOT v_is_self THEN
      RAISE EXCEPTION 'Forbidden: you can only change your own password' USING ERRCODE = '42501';
    END IF;
  END IF;
  -- ---- end caller check; original body follows ----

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
REVOKE ALL ON FUNCTION public.change_employee_password(text, text) FROM anon;
GRANT EXECUTE ON FUNCTION public.change_employee_password(text, text) TO authenticated;

-- -----------------------------------------------------------------------------
-- 3. admin_list_portal_users / admin_list_employee_auth
--    Same columns and query; caller must be a user manager.
--    admin_list_employee_auth changes from LANGUAGE sql to plpgsql only so it
--    can raise; signature and result are identical (.range() still works).
-- -----------------------------------------------------------------------------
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
  IF NOT public.can_manage_users(auth.uid()) THEN
    RAISE EXCEPTION 'Forbidden: administrator access required' USING ERRCODE = '42501';
  END IF;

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
REVOKE ALL ON FUNCTION public.admin_list_portal_users() FROM anon;
GRANT EXECUTE ON FUNCTION public.admin_list_portal_users() TO authenticated;

CREATE OR REPLACE FUNCTION public.admin_list_employee_auth()
RETURNS TABLE (
  id uuid,
  email text,
  last_sign_in_at timestamptz,
  roles text[]
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
BEGIN
  IF NOT public.can_manage_users(auth.uid()) THEN
    RAISE EXCEPTION 'Forbidden: administrator access required' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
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
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_employee_auth() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.admin_list_employee_auth() FROM anon;
GRANT EXECUTE ON FUNCTION public.admin_list_employee_auth() TO authenticated;

-- -----------------------------------------------------------------------------
-- 3b. provision_missing_employee_auth_users — creates auth logins with the
--     predictable '<CODE>#SecureEmployee2026!' password. Its last migration
--     grants only `authenticated`, but an earlier explicit anon grant survives
--     (REVOKE ... FROM PUBLIC does not remove it). Callers (hr.employees.tsx,
--     BulkEmployeeImportModal.tsx) are logged-in HR screens. Grant only.
-- -----------------------------------------------------------------------------
REVOKE ALL ON FUNCTION public.provision_missing_employee_auth_users() FROM anon;

-- -----------------------------------------------------------------------------
-- 4. user_module_permissions — writes limited to user managers.
--    Read stays open (sidebar/navigation hydrates from it after login).
--    service_role (supabaseAdmin in admin-users.functions.ts) bypasses RLS
--    and is unaffected.
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Allow admin full access to user_module_permissions" ON public.user_module_permissions;

CREATE POLICY "User managers insert user_module_permissions"
  ON public.user_module_permissions FOR INSERT TO authenticated
  WITH CHECK (public.can_manage_users(auth.uid()));

CREATE POLICY "User managers update user_module_permissions"
  ON public.user_module_permissions FOR UPDATE TO authenticated
  USING (public.can_manage_users(auth.uid()))
  WITH CHECK (public.can_manage_users(auth.uid()));

CREATE POLICY "User managers delete user_module_permissions"
  ON public.user_module_permissions FOR DELETE TO authenticated
  USING (public.can_manage_users(auth.uid()));

-- Optional tightening (NOT enabled): stop logged-out visitors reading the
-- permission list. Enable only after confirming no screen reads it before login.
-- DROP POLICY IF EXISTS "Allow public read user_module_permissions" ON public.user_module_permissions;
-- CREATE POLICY "Authenticated read user_module_permissions"
--   ON public.user_module_permissions FOR SELECT TO authenticated USING (true);

-- -----------------------------------------------------------------------------
-- 5. auto_assign_demo_role — stop self sign-up from granting powerful roles.
--    Existing users and their roles are NOT touched (trigger runs on INSERT only).
--    Removed: @vendorsphere.in domain, and auto-grant of Admin / Management /
--    HR Admin / Accounts. Those roles must be given in Admin → Users.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.auto_assign_demo_role()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  prefix text;
  mapped public.app_role;
BEGIN
  IF NEW.email IS NULL THEN
    RETURN NEW;
  END IF;

  IF lower(NEW.email) NOT LIKE '%@precast.erp' THEN
    RETURN NEW;
  END IF;

  prefix := split_part(lower(NEW.email), '@', 1);
  mapped := CASE prefix
    WHEN 'design-team' THEN 'Design Team'
    WHEN 'planning-team' THEN 'Planning Team'
    WHEN 'production-team' THEN 'Production Team'
    WHEN 'qc-team' THEN 'QC Team'
    WHEN 'store-team' THEN 'Store Team'
    WHEN 'billing-team' THEN 'Billing Team'
    WHEN 'employee' THEN 'Employee'
    WHEN 'site-engineer' THEN 'Site Engineer'
    WHEN 'sales' THEN 'Sales'
    ELSE NULL
  END::public.app_role;

  IF mapped IS NOT NULL THEN
    INSERT INTO public.user_roles (user_id, role)
    VALUES (NEW.id, mapped)
    ON CONFLICT (user_id, role) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$function$;

COMMIT;

NOTIFY pgrst, 'reload schema';

-- -----------------------------------------------------------------------------
-- Rollback (only if something critical breaks): re-run, in order,
--   20261123160000_create_labour_billing_tables.sql   (admin_set_user_password part)
--   20261217120000_retire_employee_code_table.sql     (change_employee_password part)
--   20261217133000_filter_portal_users_and_employee_auth_rpc.sql
--   20261028121500_create_role_permissions.sql         (policies part)
--   20260914155740_8d14d329-...sql                     (auto_assign_demo_role part)
-- That re-opens the holes; prefer fixing forward.
-- -----------------------------------------------------------------------------
