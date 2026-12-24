# Made-up figures in the app

For the owner. **None of these were changed.** Paths start at `client/src/`. Line numbers are from 2026-12-24.

| Screen | File and line | What it shows |
|---|---|---|
| Accounts Reports | `components/accounts-reports/useAccountsReportData.ts` 633 | Budget of Rs 50,00,000 when a project has none |
| | 635 | "Actual" = 82% of budget when a project has no sales |
| | 155, 669 | Payment days are **random numbers** and change on every load |
| | 148 | Taxable value = 84.7% of the total when it is not recorded |
| HR Cost Sheet | `routes/hr.cost-sheet.tsx` 82 | Contractor Cost is always Rs 11.20 L |
| | 108, 112 | HRA = 40% of basic, PF = 12% of basic |
| Purchases | `lib/purchase-module-types.ts` 755-777 | Demo orders when there are no orders |
| ERP assistant | `lib/erp-assistant-tools.ts` 219-222 | Labour billing Rs 18,42,650, subcontractors Rs 12,30,000, NMR Rs 4,85,200, and overtime **always** Rs 1,27,450 |
| Bank Reconciliation | `routes/accounts.bank-reconciliation.tsx` 317 onwards | 5 sample customers when there are none |
| | 335 onwards | 3 sample projects when there are none |
| Subcontractor Billing | `routes/subcontractor-billing.tsx` 765, 901 | 120 kg of steel when none is recorded |
| | 760, 910 | 2.8 m3 of concrete when none is recorded |
| | 801 onwards | Default labour rates (350 mould, 150 concrete and others) |
| | 243-245 | **The same GSTIN, PAN and address on every subcontractor's bill** |
| Project Master | `routes/project-master.tsx` 1347 | 1.72 m3 per element without sizes |
| Goods receipt (database) | function `accept_grn_and_post_inventory` | Rate of Rs 1,000 when no rate is found |

Look at these first: the GSTIN and PAN on subcontractor bills, the random payment days, and the assistant's totals.
