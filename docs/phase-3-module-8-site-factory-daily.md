# Phase 3, module 8: Site and factory daily (2026-12-24)

Number 6 in your list. No amount, screen or access-rule change.

## Moved to the new server
`site_daily_accounting_heads`, `site_daily_cash_book`, `site_daily_designations`, `site_daily_inward_log`, `site_daily_items`, `site_daily_machinery`, `site_daily_machinery_logs`, `site_daily_nmr_labour`, `site_daily_nmr_reports`, `site_daily_purchases`, `site_daily_rate_reports`, `site_daily_rates`, `site_daily_reports`, `site_daily_site_engineers`, `site_daily_store_issues`, `site_daily_units`, `site_master`, `view_site_daily_cash_book`, `view_site_daily_reports`.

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
| Loads (Admin, employee) | 19 tables, 62 rows, 31 numeric totals: all equal |
| Saves | 14 tables: update and upsert. Insert: 10 copied rows saved, 4 refused like plain SQL; empty tables given made-up rows |
| Screens (Admin) | Site daily reports shows errors (missing columns) |

## Problems found (not caused by the move, not changed)
- Site daily reports: `site_daily_store_issues.cost_centre_id` and `work_orders.project_code` do not exist.

## Not tested
- Entering a daily report through the screen, with its attachments.
- The database triggers that post site entries to the cost ledger were not checked separately (unchanged, they run in the same database).
