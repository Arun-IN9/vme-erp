# Security fix: admin and password functions (for review, NOT applied)

**Status:** written and tested on a local throwaway PostgreSQL 17 copy that was rebuilt from
`client/supabase/migrations`. Nothing has been run against the live Supabase / Lovable project.

| File | What it is |
|---|---|
| `20261222180000_lock_down_admin_auth_rpcs.sql` | The fix: one transaction. It lives outside `client/supabase/migrations/` on purpose, so nothing applies it by accident. |
| `verify_live_readonly.sql` | Read-only checks (`SELECT` only). Run them before the fix to confirm the problems and after it to confirm they are closed. |

## 1. What the fix closes

| # | Problem (today) | Fix |
|---|---|---|
| 1 | `admin_set_user_password` (2 overloads) can be called **without login** and has no check, so anyone can set any user's password, including Admin's. | Remove `anon` access. The caller must be a *user manager* (below). Only an **Admin** can reset an **Admin's** password. |
| 2 | `change_employee_password` can be called **without login** and has no check, so anyone can set any employee's portal password. It also accepts plaintext. | Remove `anon` access. The caller must be a user manager **or** the employee themselves. The new value must be a bcrypt hash (both callers already send one). |
| 3 | `admin_list_portal_users` can be called **without login** and returns every portal login. `admin_list_employee_auth` can be called by any logged-in user. | Remove `anon` access. The caller must be a user manager. |
| 4 | `user_module_permissions`: any logged-in user can insert, update or delete rows, so they can grant themselves `admin-user-management` and then pass every admin check. | Only user managers can insert, update or delete. Reading is unchanged (the sidebar needs it). |
| 5 | Sign-up is open and auto-confirmed, and the `auto_assign_demo_role` trigger gives roles by email prefix on `@precast.erp` **and `@vendorsphere.in`**. Signing up as `hr-admin@vendorsphere.in` therefore makes you HR Admin. | The trigger only handles `@precast.erp` and never assigns Admin, Management, HR Admin or Accounts. Existing users and roles are not touched. |
| 6 | `provision_missing_employee_auth_users` is still callable by `anon`: an old explicit grant survived a later `REVOKE … FROM PUBLIC`. It creates logins with guessable passwords. | Remove `anon` access. Both callers are logged-in HR screens. |
| 7 | `has_module_permission` trusts `user_metadata.emp_code`, which **any user can edit for their own account** (`supabase.auth.updateUser({ data })`). Setting it to the code of an employee who holds an admin module grant passes the admin checks. I confirmed this on the test copy. | It now matches only on `user_id` or the `<CODE>@employee.precast.erp` login email. The employee self-check in #2 uses the email only. Grants saved from the Roles page carry `user_id`, so they keep working. Run **Q6** first: a row with `user_id` NULL that belongs to a *portal* (non-employee) user stops counting, and that user needs to be saved again on the Roles page. |

**"User manager"** is defined in the new helper `public.can_manage_users(uid)`. It covers role **Admin**, **HR Admin** or
**Management**, or a granted `admin-user-management` / `admin-roles-permissions` module row. That is the same
rule the app already uses in `assertAdmin()` (`client/src/lib/admin-users.functions.ts`) and in the
`labour_billing_login` policy, so nobody who can use these screens today loses access.

## 2. Which screens call these functions, and whether they keep working

| Function / table | Called from | Who uses it | After the fix |
|---|---|---|---|
| `admin_set_user_password` | `routes/admin.users.tsx:1345,1352` (Reset password dialog, portal user) | Admin / user managers on Admin → Users | ✅ Works. HR Admin / Management resetting an **Admin** account now gets "only an Admin can reset an Admin password". |
| | `lib/admin-users.functions.ts:225` (`resetPortalUserPassword` server fn, runs with the caller's token after `assertAdmin`) | same | ✅ Works. |
| `change_employee_password` | `routes/admin.users.tsx:1334` (portal reset also syncs the HR password), `:1414,1421` (employee reset) | Admin / user managers | ✅ Works. They send bcrypt hashes. |
| | `routes/me.settings.tsx:150` (My Settings → Change password) | The logged-in employee (`<CODE>@employee.precast.erp`) | ✅ Works for the employee's own code, with or without leading zeros (`123` = `00123`). Tested. |
| `admin_list_portal_users` | `lib/admin-users.functions.ts:124` (`listPortalUsers`, after `assertAdmin`) | Admin → Users list | ✅ Works. |
| `admin_list_employee_auth` | `routes/admin.users.tsx:666`, `routes/admin.roles-permissions.tsx:174` | Admin pages | ✅ Works. |
| `user_module_permissions` writes | `lib/permissions.ts` `saveUserModulePermissions` / `resetUserToRoleDefaults` (from `admin.roles-permissions.tsx:619`); `lib/admin-users.functions.ts:298,334` | Roles & Permissions page (UI allows only Admin or module-granted users) | ✅ Works. The server functions use the service-role client, which bypasses RLS. |
| `user_module_permissions` reads | `lib/permissions.ts:538`, `admin.roles-permissions.tsx:204`, `assertAdmin` | Everyone (sidebar) | ✅ Unchanged. |
| `provision_missing_employee_auth_users` | `routes/hr.employees.tsx:1294`, `components/hr/BulkEmployeeImportModal.tsx:1191` | Logged-in HR | ✅ Works. Only `anon` was removed. |
| **Login page** (`routes/auth.tsx`) | `verify_employee_code`, `nmr_login_lookup`, `nmr_verify_hash`, `ensure_labour_billing_auth_user` | Before login | ✅ **Not touched.** These must stay callable before login. |

**What people will see:** nothing, apart from the "only an Admin can reset an Admin password"
message for HR Admin / Management. Blocked calls return an error. The admin reset dialog then falls through to its
other methods and finally shows **"Supabase SQL function required… run the script below"**, which offers an old SQL script
(`admin.users.tsx:1244`, `ADMIN_SET_PASSWORD_SQL`). **Nobody should run that script: it grants `anon` again and
undoes fix #1.** Removing that notice is a small code change that needs your approval.

## 3. Local test results (throwaway PG17 copy of the replayed migrations)

| Test | Result |
|---|---|
| Logged-out: `admin_set_user_password` / `change_employee_password` / `admin_list_portal_users` | `permission denied` ✅ |
| Plain logged-in user resets Admin's password / lists users | `Forbidden: administrator access required` ✅ |
| HR Admin resets Admin's password | `Forbidden: only an Admin can reset an Admin password` ✅ |
| HR Admin resets an employee login; Admin resets own password (both overloads) | `true` ✅ |
| Employee `00123` changes own password, passing `123` | `true`, row updated with the bcrypt hash ✅ |
| Employee `00123` changes `00456`'s password | `Forbidden: you can only change your own password` ✅ |
| Employee sends a plaintext password | `Password must be sent as a bcrypt hash` ✅ |
| Employee with module grant (`emp_code 777`, login `00777@…`) resets others, lists users, edits grants | Allowed ✅ |
| Plain user / logged-out visitor inserts a grant | `violates row-level security policy` ✅. Update/delete affect 0 rows; read still works ✅ |
| Admin inserts / updates / deletes a grant | OK ✅ |
| User who set their own `user_metadata.emp_code` to a granted employee's code: admin check, list users, change that employee's password | Before the fix: **passes**. After: `false` / `Forbidden` ✅ |
| Grant matched by `user_id` (portal user) | still `true` ✅ |
| Sign-up as `hr-admin@vendorsphere.in`, `management@precast.erp` | no role ✅. `production-team@precast.erp` still gets Production Team ✅ |
| `verify_live_readonly.sql` inside `BEGIN READ ONLY … ROLLBACK` | Runs. Q9 needs `auth.audit_log_entries`, which exists only on real Supabase. |

## 4. How to roll it out (your call, nothing done yet)

1. Run `verify_live_readonly.sql` **Q1–Q8 and Q13 part A** on live and keep the output.
   - Q5–Q8 show whether anyone has already abused these holes (unknown admins, grants, sign-ups).
2. Make sure a backup / point-in-time restore point exists.
3. Apply the fix SQL through Lovable Cloud's SQL editor (or as a Lovable migration).
4. Run Q1, Q3 and Q4 again. Expect `anon_can_execute = false` and `body_checks_caller = true`.
5. Smoke-test on live:
   - admin login
   - Admin → Users → reset a portal password and an employee password
   - an employee changing their own password in My Settings
   - Roles & Permissions → save
   - an employee-code login
   - an NMR department login
6. If all is fine, copy the file into `client/supabase/migrations/` so the repo matches live.

## 5. If you change the hard-coded admin password: what is affected

The same password is hard-coded in three files: `routes/auth.tsx:20` (`DEMO_PASSWORD`), `lib/contra-types.ts:238` and
`lib/purchase-module-types.ts:86`. I searched the rest of the repo (scripts, `client/server`, `server/`, SQL, config)
and found no other copy.

| What | Effect of changing **admin@precast.erp**'s password |
|---|---|
| `ensureContraAuth()`: Accounts → **Contra** (`fetchContraVouchers`, `saveContraVoucher`) | If the browser has **no session**, these pages silently log in **as admin** today. After the change that login fails quietly, and the page loads or saves nothing until the user signs in. Logged-in users see no difference. This is the desired result: today any visitor to those pages becomes admin, and the audit log records "admin" as the actor. |
| `ensurePurchaseAuth()`: tax invoices (`fetchTaxInvoices`, `saveTaxInvoice`). Imported by accounts.purchases, bank-vouchers, credit-debit-notes, vendor-ledger, inventory, stock-forecast, work-orders, the GRN PDF viewer and accounts reports | Same as above. |
| Login page: typing `admin` | Maps to `admin@precast.erp` and uses the **typed** password, so the admin just types the new one. No code change needed. |
| NMR department login fallback (`auth.tsx:101`) | Signs in as **production-team@precast.erp** with the same shared password, and only when `ensure_labour_billing_auth_user` fails. Unaffected **unless** you also change production-team's password. In that case, NMR users whose department login can't be provisioned get no session and the NMR screens fail. |
| Other demo accounts with the same password | Q10 lists every `@precast.erp` / `@portal.precast.erp` account that still uses it. Each one is exposed the same way and should be changed. production-team has the NMR caveat above. |
| People and devices that share the admin login | They need the new password. Existing sessions stay valid until they expire, so sign out all sessions for the account in the Supabase dashboard. |
| The old password | It stays in the code and in git/Lovable history, so treat it as permanently burned. **Never put the new password in code.** Removing `ensureContraAuth` / `ensurePurchaseAuth` and the `ADMIN_SET_PASSWORD_SQL` notice is a code change that needs your approval. The Express migration removes all of them anyway. |

## 6. Still open after this fix (needs code / login changes; the Express migration solves these)

1. **Predictable employee logins.** The login page sets every employee's Supabase password to
   `<CODE>#SecureEmployee2026!` (`auth.tsx:195,240,292`). Anyone who knows an employee code can sign in to Supabase
   directly as that employee, skipping the real password. If that employee has a powerful role (check with **Q11**), the attacker has it too. That includes
   `00534`, which `has_role()` always treats as HR Admin.
2. **Department logins.** `ensure_labour_billing_auth_user` is callable without login and creates `<dept>@labour.precast.erp`
   users with a fixed password.
3. **Open sign-up.** Anyone can create an auto-confirmed account and become "authenticated". About 99 tables allow every
   authenticated user to read and write.
4. **About 50 policies open to logged-out visitors** (Q12). They include `salary_records`, `hr_payslips`, `hr_payroll_runs`,
   `employee_loans`, `subcontractor_payments` and `sales_order_documents`. Some of these "public" policies may still check
   `auth.uid()` inside; Q12 shows the condition.
5. **Default passwords and readable hashes.** Migrations set every employee's portal password to their own employee code (plaintext in
   one migration; my local copy has 90 such rows). **Q13** counts them on live. The employee tables are readable by
   any logged-in user, so their password hashes are too (`me.settings.tsx` reads `password` in the browser).
6. **Browser secrets.** `VITE_GEMINI_API_KEY` and the attendance API token are in the browser bundle. Rotate both.

Items 1–3 can't be fixed in SQL without breaking the current login, because the browser has to know those passwords.
Under the Express plan in `MIGRATION.md`, login moves to the server and these go away.
