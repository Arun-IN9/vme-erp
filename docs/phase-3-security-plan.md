# Security fixes: proposal (2026-12-24)

> **Decision (owner, 2026-12-24): deferred until the migration is done. Live and the existing access rules stay as
> they are. This plan is MANDATORY before any deployment or cutover: the new server must not run on a network others
> can reach until it is done.** It listens on this computer only (`HOST=127.0.0.1` in `server/`).

**Nothing here is applied. No access rule, function or live setting has been changed.** Facts come from your code and
from the rules in the 2026-12-23 export, loaded in local `vme_erp`. Live was not contacted, so it may differ: run the
read-only `security-fix/verify_live_readonly.sql` there first.

## How serious, in order

| # | Today | Who can do it |
|---|---|---|
| 1 | Set any user's password, including Admin (`admin_set_user_password`, `change_employee_password`) | anyone, not logged in |
| 2 | Reset the labour billing login password (`admin_reset_nmr_password`) | anyone, not logged in |
| 3 | Reset every employee's password to a guessable one (`provision_missing_employee_auth_users`) | anyone, not logged in |
| 4 | Add, change, delete employees on the attendance server, through `/api/public/attendance` (no login check in the code; not tried) | anyone who can reach the deployed app |
| 5 | Read 26 tables, including face registration | anyone, not logged in |
| 6 | Read, change, delete other people's records, salary, vouchers; give themselves modules | any employee |
| 7 | Receive everyone's password hash, Aadhaar, bank account, salary in the browser | any employee |
| 8 | Read, **change and delete every labour bill** through the view `nmr_labour_bills`, which skips the table's rules (tried on the local copy and rolled back) | anyone, not logged in |

The new local server is not exposed to 1 to 3 (it does not run those functions) or to 5 (no login, no data).
It follows the database rules, so 6 and 7 apply to it.

`security-fix/` (written earlier, waiting for you) already closes 1, the logged-out part of 3, and the self-granting of
modules in 6. **It does not cover 2, the signed-in part of 3, 4, 5, 7 or the rest of 6.**

## Other findings (all must be closed before deployment)

| Finding | Closed by |
|---|---|
| Sign-up is open; `hr-admin@vendorsphere.in` gets HR Admin automatically | `security-fix/` #5 (stage 0) |
| A user can pass admin checks by editing their own `user_metadata.emp_code` | `security-fix/` #7 (stage 0) |
| Anyone can list all logins (`admin_list_portal_users`, `admin_list_employee_auth`) | `security-fix/` #3 (stage 0) |
| The Admin password is written in the browser code; contra and purchase screens sign in with it by themselves | change the password on live; remove the code (the new server build already drops it) |
| Default passwords for labour billing logins are written in `client/src/lib/nmr-auth.ts` | remove, and reset those passwords |
| Attendance vendor token written in `client/vite.config.ts`, `client/server/server.ts`, `convert.ts` | stage 2 |
| Product enquiries, post-production expenses, product library and assistant chat routes check no login (chat uses the service key) | stage 2: require login |
| `view_site_daily_*`, `tank_stock_summary`, `bank_account_balances` answer logged-out requests under their table rules | stage 3 |
| `hr-documents` files open to anyone with the link; any signed-in user can upload or overwrite | stage 6 |
| Plain-text passwords remain in employee tables | stage 6 |
| Every employee can read all salary, NMR and billing records (checked again in module 3) | stages 4 and 5 |
| **New server:** the app's server routes use a service key that skips every access rule. It is accepted only from this computer, but product enquiries reach it with no login, as on live | stage 2; give each deployment its own key; keep the port closed to the network |
| **New server:** `/api/product-library` accepts add and delete with no login, under the logged-out database rules (mirrors the app's own route) | stage 2 |
| **New server, `vite dev` / `preview`:** forwards `/api/product-library` to the local server; do not run these on a shared network | never use them for deployment |

## Stages

Each stage is one add-only migration (no data change, no rename or drop of tables or columns), applied to local first,
then as a matching SQL file you run on Supabase. Do them in this order, one at a time.

### Stage 0: apply `security-fix/` on live (your step, urgent)
Screens: Admin → Users password reset (HR Admin and Management can no longer reset an Admin's). Do not run the old SQL
script that screen offers when blocked: it reopens the hole. Test and roll back: its README.

### Stage 1: the functions it misses
| Change | Could break |
|---|---|
| `admin_reset_nmr_password`: only user managers | Admin → Users, labour billing password reset |
| `provision_missing_employee_auth_users`: only user managers, and only create missing logins, never reset existing ones | HR "add employee" and bulk import. Anyone relying on it to reset a forgotten password |
| `admin_list_employee_logins`, `mark_inactive_by_punch_date`: remove public and signed-in access | No caller found in the app. Check outside scripts |

Login functions (`verify_employee_code`, `nmr_login_lookup`, `nmr_verify_hash`, `ensure_labour_billing_auth_user`) must
stay callable before login. They let someone guess passwords; the new server's sign-in limits attempts.

### Stage 2: the attendance routes
| Change | Could break |
|---|---|
| `/api/public/attendance`: require a signed-in HR/Admin for add, change, delete; signed-in for reading | Every HR screen that reads or writes attendance, if it does not send the login token (today it may not: code change needed). The face kiosk and any device or script calling this address |
| Change the vendor token (it is written in the source code) | Attendance stops until the new token is set in the server settings |
| `server/convert.ts`, `server/server.ts` (ports 3001, 5000; started by `npm run dev`) forward writes with no login | No screen calls their attendance paths. Listen on this computer only, or remove those paths |

### Stage 3: no data without login
Remove logged-out access to the 26 tables, and make `nmr_labour_bills` follow its table's rules
(`security_invoker`, no access for logged-out). The labour bill screens must then be tested under each role.
Could break: the face kiosk's location list, `/api/product-library`, product enquiries. The list of screens used without
login is in `MIGRATION.md` §10.1.

### Stage 4: an employee sees and changes only their own records
Tables: the four employee tables, face registration and attendance, attendance overrides, EL requests.
Own record = employee code in the login email, as the leave rules already do.

| Change | Could break |
|---|---|
| Read: own row; all rows for the roles you name | Any screen used by another role that lists people: names go blank (accounts imprest and vouchers, cost sheet, payroll, approvals by department heads) |
| A small "directory" (code, name, department only) for everyone | Screens must be changed to use it where they need other people's names |
| Change: HR roles all; an employee only their own password | My Settings |
| Face data: own, plus a kiosk account | **The kiosk compares a face against everyone.** Run under an ordinary login it would only recognise that person |
| Delete: Admin and HR Admin | HR screens used by other roles |

A blocked change can look successful: the database reports no error and saves nothing. Each screen must be checked for it.

### Stage 5: money tables and the rest
Salary, NMR, imprest, bank and vouchers, ledgers, work orders: by role. An employee can read 73 further tables, change
51 and delete 48. This needs a table of module × role from you; without it, screens will lose data they need.

### Stage 6: passwords and documents
- Never send password or hash columns to the browser. Row rules cannot hide columns, and hiding columns breaks the
  41 places that select everything. My Settings and HR → Employees read passwords today, so they need code changes.
  On the new server this can be done in the server; on Supabase it needs more work.
- Hash the remaining plain-text passwords (a data change, so separate approval).
- Make `hr-documents` private with expiring links. Stored links and document viewing need code changes.

## How to test each stage
1. A written table first: role × table × read, add, change, delete. You approve it.
2. Script on a throwaway copy: every role (logged out, Employee, HR Admin, Admin, Accounts, Management, Site Engineer,
   Subcontractor Supervisor, labour billing) tries each action inside a rolled-back transaction. Result must equal the table.
3. Screens in a browser for each role, checking for empty lists, "saved" with nothing saved, and errors.
4. On live: apply outside working hours, then one login per role checks the screens named for that stage.

## How to roll back
- Before each stage, save the current rules, grants and function bodies of everything it touches into a rollback SQL
  file, and test that file on the copy (apply, roll back, compare).
- Stages run in one transaction, so a failure changes nothing. Undo on Supabase = run the rollback file.
  On the local server it is a new migration (applied ones are never edited). Code changes are reverted by you from git.
- Rolling back reopens the hole that stage closed.

## Decisions needed
1. Which roles see all employees? Salary and bank details?
2. Do Department Heads or Supervisors need their team's records? How is a team defined?
3. Is the face kiosk in use, where, and under which login?
4. Does any outside tool write to Supabase or the attendance address?
5. Stage 4 and later: apply on the new server only, or on live too? (You asked that employees see what they see on live.)
