-- =============================================================================
-- READ-ONLY checks for the live Supabase database. Every statement is a SELECT.
-- Run them one at a time in the Supabase SQL editor (it only shows the last
-- result of a script). Run once BEFORE the fix (to confirm the problems) and
-- once AFTER (to confirm they are closed).
--
-- Q10 and Q11 run bcrypt on a few rows: a few seconds of CPU, no writes.
-- Never save this file with a real password pasted into it.
-- =============================================================================


-- Q1. Who can execute the sensitive functions, and does the body check the caller?
--     BEFORE fix, expect anon_can_execute = true and body_checks_caller = false for
--     admin_set_user_password (x2), change_employee_password, admin_list_portal_users.
--     AFTER fix: anon_can_execute = false and body_checks_caller = true for those
--     plus admin_list_employee_auth.
--     verify_employee_code / nmr_* / ensure_labour_billing_auth_user stay anon:
--     the login page calls them before a session exists.
SELECT p.oid::regprocedure                                   AS function,
       p.prosecdef                                           AS security_definer,
       has_function_privilege('anon', p.oid, 'EXECUTE')          AS anon_can_execute,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_can_execute,
       (p.prosrc ~* '(can_manage_users|has_role\s*\(\s*auth\.uid)') AS body_checks_caller
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN ('admin_set_user_password', 'change_employee_password',
                    'admin_list_portal_users', 'admin_list_employee_auth',
                    'ensure_labour_billing_auth_user', 'provision_missing_employee_auth_users',
                    'verify_employee_code', 'nmr_login_lookup', 'nmr_verify_hash',
                    'has_role', 'has_module_permission', 'can_manage_users')
ORDER BY 1;


-- Q2. Every SECURITY DEFINER function in public that a logged-out visitor can run.
SELECT p.oid::regprocedure AS function
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.prosecdef
  AND has_function_privilege('anon', p.oid, 'EXECUTE')
ORDER BY 1;


-- Q3. user_module_permissions policies and grants.
--     BEFORE fix: policy "Allow admin full access ..." with cmd ALL, qual = true.
SELECT policyname, cmd, roles, qual, with_check
FROM pg_policies
WHERE schemaname = 'public' AND tablename = 'user_module_permissions'
ORDER BY policyname;

SELECT grantee, string_agg(privilege_type, ', ' ORDER BY privilege_type) AS privileges
FROM information_schema.role_table_grants
WHERE table_schema = 'public' AND table_name = 'user_module_permissions'
  AND grantee IN ('anon', 'authenticated')
GROUP BY grantee;


-- Q4. Triggers on auth.users, and whether self sign-up can grant powerful roles.
SELECT t.tgname, t.tgfoid::regproc AS function, t.tgenabled
FROM pg_trigger t
WHERE t.tgrelid = 'auth.users'::regclass AND NOT t.tgisinternal;

SELECT p.proname,
       p.prosrc ~ 'vendorsphere'               AS allows_vendorsphere_domain,
       p.prosrc ~ $q$'admin' THEN 'Admin'$q$     AS auto_grants_admin,
       p.prosrc ~ $q$'hr-admin'$q$               AS auto_grants_hr_admin,
       p.prosrc ~ $q$'management'$q$             AS auto_grants_management
FROM pg_proc p
WHERE p.proname IN ('auto_assign_demo_role', 'auto_confirm_new_user');


-- Q5. Every account that currently has admin power by role, newest first.
--     Look for accounts you don't recognise, and updated_at values you can't
--     explain (admin_set_user_password bumps updated_at when it changes a password).
SELECT u.id, u.email, u.created_at, u.updated_at, u.last_sign_in_at,
       array_agg(r.role::text ORDER BY r.role::text) AS roles
FROM auth.users u
JOIN public.user_roles r ON r.user_id = u.id
WHERE r.role IN ('Admin', 'HR Admin', 'Management')
GROUP BY u.id, u.email, u.created_at, u.updated_at, u.last_sign_in_at
ORDER BY u.created_at DESC;

--     has_role() also treats this hard-coded account as HR Admin:
SELECT id, email, created_at, updated_at, last_sign_in_at
FROM auth.users WHERE email = '00534@employee.precast.erp';


-- Q6. Module grants that give admin power (these pass assertAdmin()).
SELECT p.emp_code, p.user_id, u.email, p.module_key, p.granted_by,
       p.created_at, p.updated_at
FROM public.user_module_permissions p
LEFT JOIN auth.users u ON u.id = p.user_id
WHERE p.is_granted
  AND p.module_key IN ('admin-user-management', 'admin-roles-permissions')
ORDER BY p.updated_at DESC NULLS LAST;


-- Q7. Who has changed user_module_permissions (from the audit trigger).
--     Rows whose user_roles has no Admin / HR Admin / Management are suspicious.
SELECT occurred_at, user_email, user_roles, action, record_label, changes
FROM public.audit_events
WHERE table_name = 'user_module_permissions'
ORDER BY occurred_at DESC
LIMIT 200;


-- Q8. Accounts on the auto-role domains (self sign-up gets a role here).
--     Unknown addresses = someone used the open sign-up.
SELECT u.email, u.created_at, u.last_sign_in_at,
       array_agg(r.role::text) FILTER (WHERE r.role IS NOT NULL) AS roles
FROM auth.users u
LEFT JOIN public.user_roles r ON r.user_id = u.id
WHERE u.email ~* '@(precast\.erp|vendorsphere\.in)$'
GROUP BY u.id, u.email, u.created_at, u.last_sign_in_at
ORDER BY u.created_at DESC;


-- Q9. (Optional) Supabase auth log: recent sign-ins / sign-ups / password changes
--     made through the Auth API. Changes made by admin_set_user_password do NOT
--     appear here (it writes auth.users directly) — use Q5 updated_at for those.
SELECT created_at, payload->>'action' AS action, payload->>'actor_username' AS actor,
       ip_address
FROM auth.audit_log_entries
ORDER BY created_at DESC
LIMIT 200;


-- Q10. Which accounts still use the shared password that is hard-coded in
--      client/src/routes/auth.tsx (DEMO_PASSWORD, line 20) — the same value is in
--      lib/contra-types.ts and lib/purchase-module-types.ts for admin@precast.erp.
--      Replace the placeholder in your editor only; do not save it.
SELECT u.email, u.last_sign_in_at
FROM auth.users u
WHERE u.email ~* '@(precast\.erp|portal\.precast\.erp|vendorsphere\.in)$'
  AND u.encrypted_password = extensions.crypt('PASTE_DEMO_PASSWORD_HERE', u.encrypted_password);


-- Q11. Powerful accounts whose Supabase password is the predictable
--      '<CODE>#SecureEmployee2026!' pattern written by the login page.
--      Anyone who knows the employee code can sign in to these directly.
WITH powerful AS (
  SELECT DISTINCT u.id, u.email, u.encrypted_password
  FROM auth.users u
  LEFT JOIN public.user_roles r ON r.user_id = u.id
  WHERE (u.email ILIKE '%@employee.precast.erp' OR u.email ILIKE '%@labour.precast.erp')
    AND (r.role IN ('Admin', 'HR Admin', 'Management', 'Accounts', 'Finance')
         OR public.has_module_permission(u.id, ARRAY['admin-user-management', 'admin-roles-permissions'])
         OR u.email = '00534@employee.precast.erp')
)
SELECT email,
       encrypted_password = extensions.crypt(upper(split_part(email, '@', 1)) || '#SecureEmployee2026!',
                                             encrypted_password) AS uses_predictable_password
FROM powerful
ORDER BY email;


-- Q13. Employees whose portal password is still the default = their own code.
--      Migrations 20260924100000 / 20261029130000 set password = emp_id
--      (plaintext in one, bcrypt of the code in the other).
--      Part A is cheap (plaintext compare).
SELECT 'vme_staff' AS tbl, count(*) FILTER (WHERE password = trim(emp_id)) AS plaintext_equals_code,
       count(*) FILTER (WHERE password !~ '^\$2[aby]\$') AS any_plaintext, count(*) AS total
FROM public.vme_staff
UNION ALL
SELECT 'blue_collar_employees', count(*) FILTER (WHERE password = trim(emp_id)),
       count(*) FILTER (WHERE password !~ '^\$2[aby]\$'), count(*) FROM public.blue_collar_employees
UNION ALL
SELECT 'vme_management', count(*) FILTER (WHERE password = trim(emp_id)),
       count(*) FILTER (WHERE password !~ '^\$2[aby]\$'), count(*) FROM public.vme_management
UNION ALL
SELECT 'subcontractor_labour', count(*) FILTER (WHERE password = trim(employee_code)),
       count(*) FILTER (WHERE password !~ '^\$2[aby]\$'), count(*) FROM public.subcontractor_labour;

--      Part B (optional, CPU heavy: one bcrypt per row, ~0.1 s each — run off-hours):
--      bcrypt-hashed passwords that are still the employee code.
SELECT 'vme_staff' AS tbl, count(*) AS hashed_default
FROM public.vme_staff
WHERE password ~ '^\$2[aby]\$' AND password = extensions.crypt(trim(emp_id), password)
UNION ALL
SELECT 'vme_management', count(*) FROM public.vme_management
WHERE password ~ '^\$2[aby]\$' AND password = extensions.crypt(trim(emp_id), password);


-- Q12. Context: tables any logged-out visitor can reach through RLS.
SELECT tablename, policyname, cmd, roles, qual, with_check
FROM pg_policies
WHERE schemaname = 'public'
  AND (roles @> ARRAY['anon']::name[] OR roles @> ARRAY['public']::name[])
ORDER BY tablename, policyname;
