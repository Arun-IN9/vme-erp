# P5: Subcontractor Billing, proposed change and its effect

**Status: proposal. Not in the code.** File: `client/src/routes/subcontractor-billing.tsx`.

## Why

The screen asks `project_elements` for six columns that do not exist, so no element ever loads. When a work log has no
quantity, the bill uses 120 kg of steel or 2.8 m³ of concrete. Labour rates saved on an element are ignored as well.

Removing the six columns alone is not safe. Two more faults would then start to matter:

1. The query reads at most 1,000 elements. Later ones would silently keep 120 kg / 2.8 m³.
2. A work log finds its element by mark only. If two projects both have a `WP-01`, the bill could use the other project's steel.

## The change (three parts)

```diff
+import { fetchAllRange } ...            // reads 1,000 rows at a time until done

 // 1. Load only columns that exist, for the projects in the work logs, all pages
-  .select("id, mark, type, sub_type, mould_data, steel_data, project_code, volume, length, width, height, steel_weight, steel");
+  .select("id, mark, type, sub_type, mould_data, steel_data, project_code")
+  .in("project_code", projectCodesInWorkLogs)
+  .order("id")                          // read in pages

 // 2. Match the element inside the same project
-  const spec = parsedDbElements.find(el => el.mark === d.element_id || el.id === d.element_id);
+  const spec = parsedDbElements.find(el =>
+    el.id === d.element_id || (el.mark === d.element_id && el.projectCode === cleanProj));

 // 3. If the elements cannot be loaded, do not allow a bill
+  if (elementsFailed) { toast.error("Project elements could not be loaded. Bill not created."); return; }
```

The calculation itself does not change.

## Effect on a new bill

| Work log | Element has | Now | After | Difference |
|---|---|---|---|---|
| Steel, quantity 95 kg logged | 210 kg | 95 kg × ₹5 = ₹475 | the same | **0** |
| Steel, no quantity | 210 kg | 120 kg × ₹5 = ₹600 | 210 kg × ₹5 = ₹1,050 | **+₹450** |
| Steel, no quantity | 90 kg | 120 kg × ₹5 = ₹600 | 90 kg × ₹5 = ₹450 | **−₹150** |
| Steel, no quantity | nothing recorded | ₹600 | ₹600 (still assumed) | **0** |
| Concrete, no quantity | 3.5 m³ | 2.8 × ₹150 = ₹420 | 3.5 × ₹150 = ₹525 | **+₹105** |
| Mould | own labour rate ₹400 | 1 × ₹350 = ₹350 | 1 × ₹400 = ₹400 | **+₹50** |

The examples use the screen's fallback rates (steel ₹5/kg, concrete ₹150/m³, mould ₹350). A project's own rates apply where they are set.

- **A quantity in the work log always wins**, before and after. An element's own **labour rate**, however, also changes lines that have a logged quantity.
- **Saved bills do not change.** Only new bills do. `docs/sql/06-check-120kg-bills-READONLY.sql` lists old bills to check.
- I do not know the total effect on real bills: that needs query 06 on live, which only you run.

## Decisions needed

1. Apply the change for new bills? (recommended: yes)
2. May an element's own labour rate replace the project rate? (recommended: yes, this is what the code was written to do)
3. When nothing is recorded: keep 120 kg / 2.8 m³, or stop and ask for the quantity? (recommended: stop and ask; until you decide, it stays as it is)

## Also seen, not part of P5

The same screen loads only the newest 1,000 work logs. If live has more, older work is missing from bills without a message.
