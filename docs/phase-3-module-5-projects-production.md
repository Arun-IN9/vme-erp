# Phase 3, module 5: Projects and production (2026-12-24)

Number 3 in your list. No amount, screen or access-rule change.

## Moved to the new server
`bom_items`, `bom_master`, `dispatches`, `erection_entries`, `location`, `production_orders`, `production_order_elements`, `production_orders_costing`, `production_plans`, `production_plan_items`, `project_design_mix_proportions`, `project_rate_analysis`, `project_rate_revisions`, `project_raw_material_rates`, `revit_sync_batches`, `routing_operations`, `post_production_expenses`.
The function `project_has_ra_bills` and `save_post_production_expenses` behave as in plain SQL. Element drawings are stored under `server/storage/element-drawings/` with the same role limits as live.

Also now writable (used by several modules): `work_orders`, `work_order_lines`, `project_master`, `project_elements`,
`project_production_rates`, `daily_progress_reports`, `hr_payroll_runs`, `hr_payslips`.

## How it was tested
On a throwaway copy of local `vme_erp` (data of 2026-12-23), sync off, live never contacted.

- **Loads and money totals:** every row of every table through the new server equals what the database gives the same
  user, and every numeric column adds up the same. Checked as Admin and as one ordinary employee. File links are
  rewritten to the local server on the way out; turned back, they are identical.
- **Saves:** through the same server calls the screens make. One existing row of each writable table was updated and
  upserted; a copy of a row (or a made-up row for an empty table) was inserted, then deleted. Each call succeeded or was
  refused exactly as the same statement in plain SQL.
- **Screens:** every screen opened in a real browser as Admin, looking for refused requests, error messages and crashes.
  Save buttons were **not** clicked.

## Results
| Check | Result |
|---|---|
| Loads (Admin, employee) | 17 tables, 208 rows, 22 numeric totals: all equal |
| Saves | 9 tables with data: update and upsert. Insert, including made-up rows for the empty tables: as plain SQL |
| Screens (Admin) | Errors on 5 screens, all from the missing columns or table below |

## Problems found (not caused by the move, not changed)
- Production order and raw material pages: `project_elements.name` does not exist, so the elements of an order do not load.
- Production report: `daily_progress_reports.date` does not exist (another date is used).
- Project master: `project_elements.project_name` does not exist.
- Planning: the table `project_design_mix` does not exist (default mixes are used).

## Not tested
- Saving from the screens, including BBS, BOQ and Revit import.
- Uploading an element drawing from the screen (the server upload is tested).
- Excel and PDF files.
