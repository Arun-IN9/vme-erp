# Phase 3, module 6: Purchases and inventory (2026-12-24)

Number 4 in your list. No amount, screen or access-rule change.

## Moved to the new server
`purchase_orders`, `purchase_order_lines`, `purchase_invoices`, `purchase_bill_allocations`, `purchase_credit_debit_notes`, `goods_receipt_notes`, `stock_ledger`, `inventory_transactions`, `inventory_location_stock`, `inventory_material_issues`, `inventory_stock_adjustments`, `inventory_stock_layers`, `inventory_stock_returns`, `inventory_stock_transfers`.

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
| Loads (Admin, employee) | 14 tables, 532 rows, 38 numeric totals: all equal |
| Saves | 11 tables with data: update and upsert. `purchase_orders`, `purchase_order_lines`, `stock_ledger` are empty: made-up rows, as plain SQL |
| Screens (Admin) | Stock screen under Accounts shows errors (missing column) |

## Problems found (not caused by the move, not changed)
- `item_master.item_code` does not exist, so items and stock movements do not load on Accounts → Inventory.

## Not tested
- Creating a purchase order, goods receipt or purchase invoice by clicking through the screen.
- The effect of a receipt on stock quantities from the screen (the database trigger is unchanged).
