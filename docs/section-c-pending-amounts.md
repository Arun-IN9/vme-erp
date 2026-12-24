# Section C: fixes waiting for your answer

These fixes change amounts or planned quantities, so **they are not in the code**. Until you decide, these screens show the same
figures as before. The only change is a message where data could not be loaded (not on P12, the ERP assistant).

Answer with the number and "yes", or with a correction.

| # | Screen | Today | After the fix | Question |
|---|---|---|---|---|
| P1 | Purchase Orders: `total_amount` after a GRN | Not stored. No screen reads it. | Ordered quantity x rate is stored | Ordered value (recommended), or value still to be received? |
| P2 | Accounts Reports | Sales invoices and project budgets do not load, so sales count as nil | Real sales appear. Budgets would also appear, **with the made-up 82% "actual"** for projects without sales | Load sales now, and budgets only after the 82% is removed? (recommended) |
| P3 | Inventory Valuation | No items load, value 0 | Stock x average cost from `stock_ledger`; items without a cost show "no cost recorded" | Is average cost right? Which item types are Raw Material, WIP and Finished Good? |
| P4 | BOM; Production Costing; AP & AR Sub-Ledgers | Nothing loads, totals 0 | Stored records and their totals appear | OK to show them? (recommended: yes) |
| P5 | Subcontractor Billing: elements | No elements load. Steel without a logged quantity is billed as 120 kg, concrete as 2.8 m3 | The element's own steel, volume and labour rates are used. 120 / 2.8 stay only where the element has nothing recorded | OK for **new** bills? (recommended: yes, after checking old bills with `sql/06`) |
| P6 | Site Daily Reports: store issues and work orders | Store issue cost is missing, and work orders are not matched to the project | Store issues get a cost centre and count in the daily cost. Costs linked to the project's work orders also count | OK for the daily cost to go up? Needs one more column (`site_daily_store_issues.cost_centre_id`). It is **not** in the SQL, because adding it changes the report at once. |
| P7 | HR Cost Sheet, by department | Salaries do not load, cost 0 | `basic_salary` and the real HRA are used. PF stays an estimate (12%) | Use basic + real HRA? |
| P8 | Profit and Loss Summary; Cost Profit Ledger; Production Order details; Raw material page | Production orders or their elements do not load | Actual cost, profit and material quantities appear | OK? (recommended: yes) |
| P9 | Production Report: casting dates | The element's own casting or creation date is used | The date from the work log is used, so output **moves between days and months** | OK? Reports already sent out may differ. |
| P10 | Planning: design mix | Every project uses the standard mix | Projects with their own mix use it, so **planned materials change** | Planning team to check one project first |
| P11 | Attendance breakdown: holidays | Company holidays are missing when the page does not pass them | Holidays count, which can change paid days | OK? (recommended: yes) HR to check one month. |
| P12 | ERP assistant: labour billing | Answers with made-up totals | Real totals from the bills, or "no data" | OK? (recommended: yes) |
| P13 | Project Master: element list | No elements load | Elements appear, but the screen counts **1.72 m3 for each element** because it does not load the sizes | Show the elements with volumes from their saved sizes, and "not recorded" otherwise? (recommended) |

P9 and P13 were first approved as plain name fixes. Reading the calculations showed that they change figures, so they are here.
