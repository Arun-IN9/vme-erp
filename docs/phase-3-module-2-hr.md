# Phase 3, module 2: HR core (2026-12-24)

**Status: moved and tested locally. Sync is off. Nothing on live was touched. Not committed: you commit.**
Off by default; without `VITE_AUTH_MODE=express` the app works with Supabase as before.

## Logged-out requests (checked first)

The new server gives a logged-out visitor **nothing**: all 168 tables answer 401, with no token, a made-up token, a
token signed with another secret, an unsigned token and a made-up cookie. Admin and data routes also answer 401.
Only logo and HR document links are public, as their buckets are on Supabase.

**Live is different.** By the database rules in your schema, a logged-out visitor can read 26 tables, including
`face_registration`, `face_attendance`, `site_nmr_attendance`, `user_module_permissions` and labour bills. (Read from
your rules on the local copy; live was not contacted.)

## Who can see what: the same as live, and it exposes a lot

The server runs each request under your existing database rules; on the 32 tables checked, an employee got exactly
what those rules allow. Measured with one ordinary employee login on a copy of your data:

| An ordinary employee can | Records of other people |
|---|---|
| Read, **change and delete** staff records | 100 of 101 |
| Read, change and delete management, blue collar, subcontractor worker records | all 46, 46, 1053 |
| Read, change and delete face registration and face attendance | all |
| Read, change and delete salary records, NMR attendance, imprest accounts (bank numbers), bank and cash vouchers | all |
| Read and change attendance overrides | all 283 |
| **Change their own module permissions** (give themselves modules) | allowed |
| Give themselves the Admin role | refused |

- Those records hold password hashes, Aadhaar, PAN, bank account and salary. **Every screen an employee opens downloads
  the whole employee list with those fields**, including screens that then say "Access Restricted".
- So an employee can set another person's HR password and sign in as them. A few passwords are still plain text.
- Protected from other employees: leave, permission, on-duty, missing punch and reactivation requests, bank details,
  salary details, employee codes, roles, audit events.
- `provision_missing_employee_auth_users` resets **every** employee's Supabase password to the guessable pattern. It has
  no role check and is granted to logged-out visitors. `security-fix/` removes the logged-out grant only: any signed-in
  employee could still call it. **The new server does not run it** (it is not needed: a login is created at first sign-in).
- `hr-documents` is a public bucket: anyone with a file's link can open it without signing in.

None of this was changed. Tightening it on the new server is possible and needs your decision.

## Moved

Employees (all four kinds, with bank, salary and loan records), attendance, leave / permission / on-duty / missing punch
requests and approvals, face registration and attendance, reactivations, subcontractors, notifications, HR documents,
live updates. 27 tables, on top of module 1.

## Tests

| Test | Result |
|---|---|
| Server (types and all tests) | 127 of 127 |
| HR screens as Admin and HR Admin | open with data, no page errors |
| Screens as an employee | self-service opens; HR, admin and Masters screens say Access Restricted |
| Bulk import: Staff, Blue Collar, Subcontractor, Management | 2 of 2 saved each, from the app's own template |
| Exports, Excel and PDF: areas, designations, locations, departments, vendors, employees, inactive lists, subcontractors, leave report | files open with the records (see below) |
| Approve a request as HR Admin (copy of data) | saved; a second open tab updated without reload |
| Build with the new server off | no new code in it; login still goes to Supabase |

**Not tested**

- Attendance export (no attendance feed locally, so the button stays off), permission and on-duty report exports (no
  approved records this month), cost centre export. Approvals has no export. Masters screens have no import.
- Applying for leave with an attachment, adding one employee by the form, payroll tabs.

Export gaps, as on screen: designations file has 89 of 90 codes, subcontractors 101 of 103 companies.

## What changes locally

- **Attendance server:** `npm run dev` and `npm run preview` forward attendance requests to your real server, and HR
  screens can add, edit and delete employees there. With the new server on, both answer 404 (`ATTENDANCE_PROXY=on`
  restores them). Tested against a fake server: 12 requests each, none forwarded while blocked.
  **Not covered:** the app's own route `/api/public/attendance` in a built or deployed app, which forwards when the
  attendance token is set on that server, and ports 3001 and 5000 from `npm run dev` (no screen calls them).
- HR screens save status changes when opened, as on live. Without the attendance feed one subcontractor worker became inactive.
- Payroll figures on the HR dashboard and reports are empty until module 3 (`salary_records` is not moved).
- Project lists in the top bar are still empty.

## Files to download

Lovable Cloud, Storage section. Keep the same folders and names, under `server/storage/` (git ignores it):

| Bucket | Files | Put in | Needed |
|---|---|---|---|
| `hr-documents` | 62 (`avatars`, `documents`, `leave-attachments`, `photos`) | `server/storage/hr-documents/` | now |
| `company-assets` | 8 (`logo`) | `server/storage/company-assets/` | now (logo) |
| `element-drawings` | 5 | `server/storage/element-drawings/` | with the Projects module |
| `ifc-models` | 3 | `server/storage/ifc-models/` | with the Projects module |

`payslips` and `employee-photos` are empty; the `database_export_*` buckets are not needed. These are personal documents:
keep them on this computer only.

## Database

`vme_erp` got migrations `0006` and `0007` (live update triggers; no data change).

## Next

Proposed security fixes: `docs/phase-3-security-plan.md`. Module 3 is payroll, NMR and labour billing. It is waiting for your OK.
