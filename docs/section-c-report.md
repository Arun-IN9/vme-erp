# Section C, Step A: missing columns and tables

**Date:** 2026-12-24. **Status: approved and built, not released.** This is the report from before the work. Changes since then:
steps are in `section-c-release.md`; fixes that change amounts (items 5 total, 7, 8, 10, 11, 13, 15, 16, 17c and most of section 5) wait in
`section-c-pending-amounts.md`; the SQL has 31 columns, not 32, because 16a waits too.

**How it was checked:** a parser read every database call in `client/src` and compared it with local `vme_erp_dev`
(156 tables, built from the 2026-12-23 live export). Each item was then read in the code. "Live" below means that export;
live itself was not contacted. Nothing was run in a browser. Paths start at `client/src/`.

**Fix types:** **DB** = add to the database. **CODE** = correct the code. The line numbers are where the wrong name is used.

---

## 1. Decisions needed

| # | Question | Recommendation |
|---|---|---|
| D1 | Management salary and bank details: add columns to `vme_management`? | **No.** Every signed-in user can read `vme_management`, so all staff could see management pay. Keep it in `employee_salary_details` and `employee_bank_details`, which only HR Admin, Admin and the employee can read. |
| D2 | Add `user_id` to the employee tables (item 18)? | **No.** Every signed-in user can edit those tables, so anyone could link their login to someone else. Use the employee code from the login; Phase 2 does the lookup on the server. |
| D3 | Logins with no employee are treated as employee **00001**, so they can see that person's leave and payslips. Stop this? | **Yes.** Show "This login is not linked to an employee". |
| D4 | Create `customer_master`? | **No.** No screen can add customers to it, so the list would stay empty. Use the customers in `sales_enquiries`. |
| D5 | Banking > "Bank & Cash Book Entries" uses `general_ledger_entries`, which a migration dropped on purpose and replaced with journals. | Show the journal lines read-only, and send users to Bank Vouchers to add entries. |
| D6 | Who may use the new RA Bills, Bank Guarantees and Fixed Assets tables? | Admin, Management, Accounts, Billing Team. RA Bills also Sales, as for sales invoices today. |
| D7 | Include the extra problems in section 5? | **Yes**, they are the same kind of fault. |

---

## 2. Saves that fail (items 1 to 6)

| # | Screen | File and line | Missing on live | Fix |
|---|---|---|---|---|
| 1a | Salary Master, blue-collar | `routes/hr.salary-master.tsx` 510, 515, 517, 518, 520, 521 | `blue_collar_employees`: `salary`, `travel_allowance`, `epf_deduction`, `esi_deduction`, `final_salary`, `effective_from` | **CODE:** drop `salary` (`fixed_salary` is already sent); `travel_allowance` becomes `travelling_allowance`, also in the load (line ~262). **DB:** add the other 4, with **no default**: a default of 0 would hide the values in `employee_salary_details`. |
| 1b | Salary Master, management | same file, 528–538 | `vme_management`: all 11 salary fields | **CODE (D1):** remove this update. The next step already saves to `employee_salary_details`, and the screen already reads from there. |
| 2 | Employee financials, management | `components/hr/EmployeeFinancialsModal.tsx` 251–255 | `vme_management`: `bank_name`, `account_number`, `branch`, `ifsc_code`, `pan_number` | **CODE (D1):** remove this update; `employee_bank_details` (line 271) already stores them. |
| 3 | Sales Order, add/edit customer | `routes/sales.orders.tsx` 1307–1311 (save), 700 (load) | `sales_enquiries`: `address_line1`, `address_line2`, `city`, `state`, `gst_no`; the load also asks for `mobile`, `project_name` | **DB:** add the 5 and `mobile`. **CODE:** drop `project_name` from the load. Also repairs the same save in the Configurator (`lib/topography-survey-db.ts` 605–612). |
| 4 | Masters > Rates | `routes/masters.rates.tsx` 264, 266, 313, 315, 379 | `rate_history`: `old_rate`, `reason` | **DB:** add both. |
| 5 | Purchase Orders after a GRN | `lib/purchase-module-types.ts` 1524, 1533 | `purchase_order_lines.received_quantity`, `purchase_orders.total_amount` | **DB:** add both. **CODE:** the app would store the value still *outstanding* as `total_amount`; store ordered quantity x rate instead. No screen shows either column yet. |
| 6a | Sales & RA Billing, invoice | `routes/accounts.billing.tsx` 152–171 (save), 54 (load), 327–342 (table) | `sales_invoices`: 20 fields; the join to `customer_master`; a link to `cost_centre_master` | **CODE:** use the live names: `date` > `invoice_date`, `total_taxable_value` > `invoice_amount`, `grand_total` > `total_amount`, `remarks` > `notes`, `customer_id` > `customer_name`; fill `tax_amount`. **DB:** add 15: `cost_centre_id`, `project_id`, `place_of_supply`, rate and amount for CGST/SGST/IGST, 3 freight fields, `eway_bill_no`, `irn_no`, `reverse_charge`. |
| 6b | Sales & RA Billing, challan | same file, 233–241 (save), 72 (load), 423–429 (table) | `delivery_challans`: 7 fields | **CODE:** `challan_no` > `dc_number`, `date` > `dc_date`, `recipient_name` > `client_name`, `recipient_address` > `site_address`, `vehicle_no` > `vehicle_number`, `items_json` > `items`; also send `id` and `project_name`, which live requires. **DB:** add `cost_centre_id`. Does not use or change the pending Delivery Challan fix. |

**Adding the columns alone would not fix item 6.** Live requires `customer_name` on invoices, and `id`, `project_name` and
`site_address` on challans; the screen sends none of them. The invoice table would also crash on existing invoices,
because it formats fields that are empty there.

---

## 3. Data that doesn't load (items 7 to 18)

| # | Screen | File and line | Missing on live | Fix |
|---|---|---|---|---|
| 7a | Accounts Reports, sales invoices | `components/accounts-reports/useAccountsReportData.ts` 52, 53 | `sales_invoices.date`; `customer_master`; cost centre link | **CODE:** `invoice_date` and `customer_name`. The link comes from 6a. |
| 7b | Accounts Reports, budgets | same file, 103 | `project_master.budget_material/labor/subcontract/overhead` | **CODE:** drop them. No screen enters them, and the chart uses `tender_amount` first. |
| 8 | Inventory Valuation | `routes/accounts.inventory.tsx` 20, 34, 182–199 | `item_master`: `item_code`, `unit_of_measure`, `item_group`, `standard_cost`, `valuation_method` | **CODE:** `item_no`, `item_uom`, `item_type`; cost = average cost in `stock_ledger`, or "no cost recorded". To check: which `item_type` values mean Raw Material, WIP and Finished Good. |
| 9 | Bank Reconciliation | `routes/accounts.bank-reconciliation.tsx` 301, 302 | `project_master.client_name` | **CODE:** projects store no client. Read names from `sales_invoices` and `sales_quotes`, as Bank Vouchers does. Remove the 5 made-up customers (325–329). |
| 10 | Subcontractor Billing | `routes/subcontractor-billing.tsx` 718, 723 | `project_elements`: `volume`, `length`, `width`, `height`, `steel_weight`, `steel` | **CODE:** drop them; sizes are already read from `mould_data`/`steel_data`. **Check past bills:** where steel had no recorded quantity, the screen used 120 kg because the element was not found. |
| 11 | Project Master | `routes/project-master.tsx` 292 | `project_elements.project_name` | **CODE:** drop it; elements are matched by project code. |
| 12 | Standard Products | `routes/standard-products.tsx` 184 | `project_master`: `name`, `client` | **CODE:** `project_name`; drop `client` (not shown). |
| 13 | Production Report | `routes/production-report.tsx` 314, 327, 328 | `daily_progress_reports.date` | **CODE:** `work_date`. |
| 14 | HR Approvals | `routes/hr.approvals.tsx` 373, 423 | `departments.name` | **CODE:** `department_name`, matched on `department_id` (not `id`; employee codes point to `department_id`). |
| 15 | HR Cost Sheet | `routes/hr.cost-sheet.tsx` 96, 105 | `vme_staff.salary` | **CODE:** use `basic_salary` and the real `hra`. The 12% PF estimate stays. |
| 16a | Site Daily Reports, store issues | `routes/site-daily.reports.tsx` 169 | `site_daily_store_issues.cost_centre_id`; its filter also uses `wo_id`, which this table lacks | **DB:** add `cost_centre_id`. **CODE:** fill it in `routes/site-daily.entries.tsx` 777, and do not filter store issues by `wo_id`. Old issues have no cost centre and are matched by site only. |
| 16b | Site Daily Reports, work orders | same file, 100 | `work_orders`: `project_code`, `project_name` | **CODE:** match on `project_id` only. |
| 17a | Tank orders | `lib/tanks-management.ts` 350, 372 | `work_orders.valid_until` | **CODE:** `valid_to`. |
| 17b | Configurator | `components/configurator/elements-schedule.tsx` 3255, 3275 | `project_elements.quotation_no` | **CODE:** read it from `mould_data`, as Profit and Loss Summary does. |
| 17c | Profit and Loss Summary | `routes/project-tracker.tsx` 1557 | `production_orders.project_id` | **CODE:** match the project code in `production_orders.project` (comma-separated list). |
| 18a | Login | `routes/auth.tsx` 344, 349, 354, 358 | `user_id` on the employee tables | **CODE (D2, D3):** use the code from the login; remove the 00001 fallback. |
| 18b | "My" pages | `routes/me.tsx` 34, 42, 50, 58, 67, 101; `me.attendance.tsx` 246, 254, 255; `me.leave.tsx` 70, 85; `me.payroll.tsx` 41, 45; `me.profile.tsx` 32, 36, 40, 54, 55; `me.settings.tsx` 66; `me.dashboard.tsx` 38, 63 | same | same |
| 18c | Site Daily Masters, assign engineer | `routes/site-daily.masters.tsx` 131 | `vme_staff.user_id` | **CODE:** list logins with the existing function `cash_user_options`. Admin only, as the assignment already is. |

Employees who sign in with their employee code are found today without `user_id`. Item 18 affects the other logins.

---

## 4. Missing tables and functions (item 19)

38 names: **create 6, do not create 32.**

### 4.1 Create (used by screens in the menu)

New tables get RLS and no anonymous access. Two of the old migrations allowed anonymous access; that part is not copied.

| Table | Screen | File and line | Note |
|---|---|---|---|
| `ra_bills` | Sales & RA Billing; Accounts Reports | `routes/accounts.billing.tsx` 63, 217; `useAccountsReportData.ts` 68 | Deleting a project would also delete its RA bills (`lib/project-deletion.ts` 115). Fix: refuse to delete a project that has RA bills. |
| `bank_guarantees` | Banking & BGs | `routes/accounts.banking.tsx` 54, 107 | |
| `fixed_assets` | Fixed Assets | `routes/accounts.assets.tsx` 57, 78 | |
| `post_production_expenses` | Profit and Loss Summary; Cost Profit Ledger | `lib/post-production-expenses.ts` 105, 170, 181; two `routes/api.*` files | **Today "saved successfully" appears and nothing is stored.** The save deletes, then inserts, so it needs one all-or-nothing save function. In no migration: columns come from the code. |
| `enquiry_topography_surveys` | Configurator surveys | `lib/topography-survey-db.ts` 366, 431, 506 | Today surveys are not stored in the database, but the app reports success. The old migration also lacks a unique `enquiry_id`, without which every save fails. |
| `project_3d_layouts` | Configurator, Status Tracker | `lib/project-3d-service.ts` 60, 160, 182 | Works today through `project_elements`. MIGRATION.md D8 plans to use this table. |

### 4.2 Do not create, but correct the code

| Name | Where | Fix |
|---|---|---|
| `customer_master` | `accounts.billing.tsx` 44, 54; `useAccountsReportData.ts` 52; `sales.delivery-challan.tsx` 243 | D4. The Delivery Challan line stays for that task; it only finds no extra customers. |
| `general_ledger_entries` | `accounts.banking.tsx` 63, 135 | D5 |
| `hr_company_holidays` | `components/payroll/AttendanceBreakdownModal.tsx` 141 | Use `holiday_calender`. Affects attendance summaries when the caller passes no holidays. |
| `project_design_mix` | `routes/planning.tsx` 486 | Use `project_design_mix_proportions`, converted to the format the calculation expects. **Planned material quantities will change** for projects with their own mix; Planning should check them. |
| `subcontractor_billing`, `hr_nmr_entries` | `lib/erp-assistant-tools.ts` 203, 204 | Use `labour_bills_overall` and `nmr_labour_bills`. **The assistant now answers with made-up totals** (Rs 18,42,650 and others, lines 219–222); remove them. |
| `tender_analysis`, `element_actuals_log`, `project_mix_designs` | `routes/project-tracker.tsx` 1709, 1724, 1837, 1866 | Remove the calls: results unused, or replaced by `project_design_mix_proportions`. |
| `subcontractor_bills`, `retention_ledger`, `mobilization_advance_ledger` | `lib/project-deletion.ts` 116–118 | Remove these deletes; nothing writes to these tables. |

### 4.3 Do not create: not used by any screen

| Names | Why |
|---|---|
| `configurations`, `configuration_versions`, `configuration_events`, `projects`, `organisations`, `org_members`, `org_invites`, `rule_sets`, `rate_sets`, `audit_log`, `export_jobs`, `config_comments`, `notifications`, `presets` and the function `accept_invites` | The Configurator's team and saved-design screens (`components/platform.tsx`, `cloud-configs.tsx`, `projects.tsx`) are not opened from anywhere, so nobody can save a design. The Configurator still makes a few background reads that find nothing; remove them. |
| `customer_quotations`, `product_work_orders` | Functions in `lib/product-library.ts` (3509–3720) that no screen calls |
| `company_master`, `purchase_bills` | Only in a migration |
| `hr_employees`, `nmr` | Dropped, and renamed to `labour_billing_login`. Only old scripts outside `client/src` use them. Do not bring back `hr_employees`: `initialize_monthly_payroll` starts working differently if it exists. |

---

## 5. Also found, not on the team's list (D7)

| Screen | File and line | Problem | Fix |
|---|---|---|---|
| Production Order details | `routes/production-orders.$orderId.tsx` 545, 580; `production-orders.raw-material.$orderId.tsx` 91 | asks for `project_elements.name`; falls back to an order without its elements | **CODE:** drop it |
| Cost Profit Ledger | `routes/sales.cost-profit-ledger.tsx` 130 | asks for `concrete_volume`, `steel_weight`; no production orders load | **CODE:** drop them |
| BOM; Production Costing | `routes/accounts.bom.tsx` 17; `accounts.production-costing.tsx` 17 | `item_master`: `item_code`, `unit_of_measure` | **CODE:** as item 8 |
| AP & AR Sub-Ledgers | `routes/accounts.sub-ledgers.tsx` 19, 32 | `subcontractor_master.name`, `project_master.name` | **CODE:** `company_name`, `project_name` |
| Purchase bills | `lib/purchase-module-types.ts` 1783 | no `purchase_invoices.attachments`; only the first file is kept | **DB:** add it |
| Site Daily Dashboard | `routes/site-daily.dashboard.tsx` 48 | join from a view to `site_master`; **probably** fails, not confirmed | test first |

Made-up figures, for the owner to know (not missing columns, so not changed unless you ask): Accounts Reports invents payment days at
random and uses 82% of budget as "actual" (`useAccountsReportData.ts` 620, 622, 656); HR Cost Sheet always shows Contractor Cost
Rs 11.20 L (`hr.cost-sheet.tsx` 81); Purchases shows demo orders when there are none (`purchase-module-types.ts` 757).

---

## 6. After approval

1. **SQL:** `docs/sql/05-section-c-columns-and-tables.sql`, add-only: 32 columns (31 for the 19 items, 1 from section 5), 6 tables, 1 save
   function. The same SQL goes in `server/db/migrations/0004_...`; `0001` stays as the copy of live.
2. **Errors:** every save and load above checks its result, shows the error, and says "saved" only when it was.
3. **Test** on `vme_erp_dev` (port 5433) only. Note: `server/.env` points to `vme_erp`, so the test commands will name `vme_erp_dev` explicitly.
4. **Test limit:** the React app still talks to Supabase, not to local PostgreSQL. The saves and loads can be tested as SQL with a signed-in user,
   but clicking through the screens needs a test Supabase project (or Phase 3).
5. **Release order on Supabase:** backup, SQL, then code straight after. Until live has the SQL, `schema-diff` will list these additions.
