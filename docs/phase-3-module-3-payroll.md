# Phase 3, module 3: payroll, NMR, labour billing (2026-12-24)

**Status: moved and tested locally. Sync is off. Nothing on live was touched. Not committed: you commit.**
No screen, amount or access rule was changed.

## Moved
Salary records and payroll audit, blue collar overtime, NMR and site NMR attendance, labour bills, subcontractor
payments, payroll runs and payslips (read). Read only, until their own module: work orders and lines, projects, project
elements, production rates, daily progress reports, labour billing logins.

## Tests
| Test | Result |
|---|---|
| Server types and tests | 130 of 130 |
| Server answers against the database, 19 tables, as Admin and as an employee | identical |
| Record a salary, then Accounts marks it paid | saved and audited; net unchanged |
| Generate labour bills (13) with the form's defaults | saved; lines add up to the bill total, as on existing bills |
| HR approves and rejects a bill | saved; a second open tab updated |
| NMR time entry: Admin, and a labour billing login | saved |
| Screens as Admin, HR Admin, employee | no page errors; HR Admin and employee are refused where the app refuses them |
| Build with the new server off | no new code in it; login still goes to Supabase |

**Not tested:** adding a loan, EL gains, blue collar salary and overtime billing, bulk pay, salary master edits, Excel
and PDF downloads, subcontractor payments, rate labour billing, the Accounts approval of a bill, manual deductions.

## Behaviour to know
- **Subcontractor billing** asks for six element columns that do not exist in your database, so it shows "Could not load
  project elements" and may use assumed steel and concrete quantities. The same query fails on live. Not changed.
- **Live updates differ from live.** The export publishes only `labour_bills_overall` (and `project_production_rates`)
  for realtime. The new server also refreshes HR screens by itself (module 2), which live does not.
- Receipt upload for subcontractor payments goes to a bucket (`documents`) that does not exist, on live too.
- Not moved: revit sync (the top bar's request is refused), inventory, daily machinery.

## Security
New: a logged-out visitor can read, change and delete labour bills through the view `nmr_labour_bills` on Supabase.
Recorded with all other findings in `docs/phase-3-security-plan.md` (deferred; mandatory before deployment).

## Also changed
- The new server now listens on this computer only (it listened on the whole network).
- Local `vme_erp` got migrations `0008` and `0009` (live update triggers; no data change).

## Next
Module 4 in `MIGRATION.md` is Sales. Waiting for your OK.
