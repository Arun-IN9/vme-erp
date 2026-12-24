# Section C: release and rollback

The owner runs these steps. Nothing here has been run on live.

**Files:** `docs/sql/05-section-c-columns-and-tables.sql` (31 columns, 6 tables, 3 functions; it changes no existing data) and the
changed files in `client/src`. `server/db/migrations/0004_section_c.sql` is the same SQL for the local database. Do not run it on Supabase.

## Before

1. If you can, do steps 4 to 7 on a test Supabase project first. The screens have not been clicked through yet, because the app talks only to Supabase.
2. Take a full backup of live and check that the file opens.
3. Run these and keep the results private:
   - `sql/06-check-120kg-bills-READONLY.sql`: subcontractor bills with assumed quantities.
   - `sql/07-check-blue-collar-salary-READONLY.sql`: salaries that were only half saved.

## Release (at a quiet time)

4. Supabase > SQL Editor: run the whole of `sql/05-section-c-columns-and-tables.sql`. It is safe to run twice. If it stops with a
   lock timeout, nothing was changed; run it again.
5. Release the new code **straight after**. New code without the SQL shows an error on these saves.
6. Ask users to reload the page.

## Check after

7. Use test records, and reload the page after each save:
   - Salary Master: a blue-collar salary. The history must show it.
   - Employee financials: bank details of a management employee.
   - Sales Order: add a customer, then change the address.
   - Masters > Rates: change a rate; the old rate is in the history.
   - GRN on a purchase order: no error message.
   - Sales & RA Billing: one invoice inside Tamil Nadu, one outside, one RA bill, one challan.
   - Post-production expenses in Project Tracker.
   - Sign in as an employee and open "My" pages.
8. Send a new database export, so that the local database can be compared with live again.

## What users will notice

- Failed saves and loads now show a message. Some screens in `section-c-pending-amounts.md` show one every time until you decide.
- **The demo login `employee@precast.erp` no longer works**, because it showed the data of employee 00001.
- Logins not linked to an employee see "This login is not linked to an employee" on the "My" pages.
- A project with RA bills cannot be deleted.
- Banking > Cash Book is read-only. Entries are made in Bank Vouchers.
- On an invoice, the state code decides CGST + SGST or IGST. It is filled from the customer's GSTIN, or 33 if there is none, and can be edited. **Check it on each invoice.**
- Customer add/edit stores the first address and first contact, GSTIN, phone and email. Extra addresses, PAN and website are not reloaded, as before.

## Rollback

1. Release the previous code. **This is normally enough**: keep the new columns and tables, because they may already hold data.
2. Only if the SQL must go too: run `sql/05-rollback.sql` after step 1. It stops without changing anything if a new column or table has data.
3. Restore the backup only if data was damaged. It loses everything entered since the backup.

## Easy to change after the accounts team confirms

- **D5, cash book:** `client/src/components/accounts/BankCashBookTab.tsx`. The list `BANK_CASH_GROUPS` decides which ledgers are shown.
- **D6, who may use RA Bills, Bank Guarantees and Fixed Assets:** the two role lists in the function `can_use_finance_table`
  (section 3 of the SQL file). Edit them and run only that function again.
