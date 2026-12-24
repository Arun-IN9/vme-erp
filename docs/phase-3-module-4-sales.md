# Phase 3, module 4: Sales (2026-12-24)

Number 2 in your list. No amount, screen or access-rule change.

## Moved to the new server
`sales_enquiries`, `sales_quotes`, `sales_invoices`, `sales_order_documents`, `delivery_challans`, `tender_rate_cards`, `enquiry_topography_surveys`, `ra_bills`.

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
| Loads (Admin, employee) | 8 tables, 29 rows, 14 numeric totals: all equal |
| Saves | 5 tables with data: update and upsert. Insert: the copy of an existing row was saved in 1 table and refused by a database rule in 3; empty tables given a made-up row. All as plain SQL |
| Screens (Admin) | One screen crashes, see below |

## Problems found (not caused by the move, not changed)
- **Sales → Cost & Profit Ledger crashes** ("This page didn't load", React error 185). The original screen from your 2026-12-23 backup crashes the same way on this data, so it is not caused by the move. Cause: an effect resets screen state while the lists are still loading, again and again. It should happen on live too (not checked). Fixing it means changing the screen: tell me if you want it.
- The same screen asks `project_elements` for `concrete_volume`, which does not exist, so production orders cannot load there.
- Customer names on sales invoices come from `customer_master`, which does not exist in the database.

## Not tested
- Creating an enquiry, quote, order, invoice or delivery challan by clicking through the screen.
- PDF and print output.
- Live refresh between two users on these screens.
