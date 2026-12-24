# Phase 3, module 7: Accounts (2026-12-24)

Number 5 in your list. No amount, screen or access-rule change.

## Moved to the new server
`account_groups`, `accounts_imprest`, `bank_account_balances`, `bank_guarantees`, `bank_master`, `bank_vouchers`, `cash_master`, `cash_vouchers`, `contra_vouchers`, `customer_sub_ledger`, `vendor_sub_ledger`, `fiscal_periods`, `fiscal_years`, `fixed_assets`, `journal_entries`, `journal_lines`, `ledger_accounts`, `ledger_balances`.
Functions that succeeded, same as plain SQL: cash box save, cash book, box summary, post and reverse manual journal, create fiscal year, save bank account. Refused the same way as plain SQL: cash voucher (my input had no ledger), closing a month out of order.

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
| Loads (Admin, employee) | 18 tables, 244 rows, 22 numeric totals: all equal |
| Saves | 13 tables with data: update and upsert. Every insert of a copied row was refused by the same database rule as in plain SQL; empty tables given made-up rows |
| Screens (Admin) | Errors on 4 screens (missing columns or table) |

## Problems found (not caused by the move, not changed)
- Bill of materials and production costing: `item_master.item_code` does not exist.
- Sub ledgers: `subcontractor_master.name` and `project_master.name` do not exist.
- Accounts reports: `project_master.budget_material` does not exist and `customer_master` is missing.

## Not tested
- A successful cash voucher save, and so approving, cancelling and rejecting one.
- Deleting a bank account or cash box.
- Bank reconciliation and financial reports checked only for loading, not for figures worked out on screen.
