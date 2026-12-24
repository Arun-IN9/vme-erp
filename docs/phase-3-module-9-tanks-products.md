# Phase 3, module 9: Tanks, configurator and products (2026-12-24)

Number 7 in your list. No amount, screen or access-rule change.

## Moved to the new server
`tank_units`, `tank_unit_stage_log`, `tank_stock_plan`, `tank_stock_summary`, `standard_product_library`, `product_enquiries`.
The product library and product enquiry routes work against the local database in the built app. Tank functions that succeeded: create stock pieces, cast for stock, ensure order units, add order tanks, link elements.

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
| Loads (Admin, employee) | 6 tables, 83 rows, 27 numeric totals: all equal |
| Saves | 5 tables: update and upsert, as plain SQL |
| Screens (Admin) | Product screens load; the configurator cannot save or list |

## Problems found (not caused by the move, not changed)
- The configurator needs tables that are not in the database (`configurations`, `configuration_versions`, `configuration_events`, `projects`, organisation and notification tables). The same is true on live, as far as the export shows.

## Not tested
- Success of allocating, assigning, moving and returning tank pieces: with my test inputs the database refused them, the same way as in plain SQL.
- 3D views and saving a product design from the screen.
