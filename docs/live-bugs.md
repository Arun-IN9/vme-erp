# Live bugs: Rate Analysis and Delivery Challan

**Date:** 2026-12-23. **Status: nothing here has been applied.** No app code was changed and live was not touched.
**For:** the Lovable team. Line numbers match the latest Lovable code (commit `dc9acde`), paths start at `src/`.

| | Bug 1: Rate Analysis | Bug 2: Delivery Challan |
|---|---|---|
| Effect | Saving **deletes** the project's rates | Saving on the Sales screen **stores nothing** |
| What the user sees | "saved" message | "created successfully" message |
| Rows in the 2026-12-23 export | 0 rates | 2 challans, both from the Dispatch page |

## Do this now, before any fix

1. Do not press **Save Analysis** on Project Tracker or Tender Estimate.
2. Do not use **Sales > Delivery Challan** to create or edit challans. The Dispatch page saves correctly and shows errors.
3. Take a fresh backup of live and keep it. Do not clean up `project_rate_revisions`.

## Order for the fix

1. Back up live, then run the read-only checks in `sql/03-check-lost-data-READONLY.sql`.
2. Test everything on a copy or test project first (section 8 of each bug).
3. Run `sql/01-...sql` and `sql/02-...sql` on live, then release the code **straight after**. New code without the SQL
   shows an error on every save. Old code with the new columns can blank details of Dispatch-page challans.
4. Recover the rates with `sql/04-recover-rate-analysis.sql`.
5. Send a new export, so that our local database can be rebuilt to match live again.

---

# Bug 1: Rate Analysis

## 1.1 What happens

The user presses **Save Analysis**. The app deletes all old rates of the project, then tries to add the new ones.
The database refuses the new ones, but the app does not check and says "saved". The project now has no rates.
The screen then fills in default rates, so the loss is easy to miss.

## 1.2 Cause

The app sends a field `project_code`. The live table `project_rate_analysis` has no such column (it uses `project_id`),
so the whole insert is refused. The Supabase client **returns** errors instead of throwing them, so the `try/catch` never sees it.

| File | Lines | Problem |
|---|---|---|
| `src/routes/project-tracker.tsx` | 2108 | sends `project_code` |
| | 2131–2135 | deletes old rates first, as a separate step |
| | 2137 | insert result is not checked |
| | 2139–2141 | errors would only go to the browser console |
| | 1755–1760 | also reads by `project_code`, which always fails, silently |
| | 1778–1816 | shows default rates when no rates are found or loading failed |
| `src/routes/tender-estimate.tsx` | 474 | sends `project_code` |
| | 498–502, 504, 506–508 | same delete, unchecked insert, hidden error |
| | 436–442 | same read by `project_code` |

Git history: these save lines date from **2026-08-07** (Tender Estimate) and **2026-08-11** (Project Tracker).
The last rates logged in the database are from 2026-08-06, which fits.

**Removing `project_code` alone is not enough.** Delete-then-insert would still lose rates on any other error, and it resets all
`*_revised` rates and `execution_history`, because the screen does not send them. The log shows this happened on 2026-08-06:
32 entries that day have only zeros.

## 1.3 Code fix

Needs `sql/01-rate-analysis-save-function.sql` on the database first.

`src/routes/project-tracker.tsx`

```diff
--- a/src/routes/project-tracker.tsx
+++ b/src/routes/project-tracker.tsx
@@ -1743,21 +1743,11 @@ function ProjectTrackerPage() {
   const rateAnalysisQuery = useQuery<any[]>({
     queryKey: ["project_rate_analysis", selectedProject?.id, selectedProjectCode],
-    enabled: !!(selectedProject?.id || selectedProjectCode),
+    enabled: !!selectedProject?.id,
     queryFn: async () => {
-      let data: any[] | null = null;
-      if (selectedProject?.id) {
-        const res = await (supabase as any)
-          .from("project_rate_analysis")
-          .select("*")
-          .eq("project_id", selectedProject.id);
-        data = res.data;
-      }
-      if ((!data || data.length === 0) && selectedProjectCode) {
-        const res = await (supabase as any)
-          .from("project_rate_analysis")
-          .select("*")
-          .eq("project_code", selectedProjectCode);
-        data = res.data;
-      }
+      const { data, error } = await (supabase as any)
+        .from("project_rate_analysis")
+        .select("*")
+        .eq("project_id", selectedProject.id);
+      if (error) throw error;
       return (data || []) as any[];
     }
@@ -1776,4 +1766,6 @@ function ProjectTrackerPage() {
       });
       setEditingRateAnalysisRows(Array.from(uniqueMap.values()));
+    } else if (!rateAnalysisQuery.isSuccess) {
+      setEditingRateAnalysisRows([]); // still loading, or loading failed: do not show default rates
     } else if (selectedProjectCode) {
       try {
@@ -1816,5 +1808,5 @@ function ProjectTrackerPage() {
       }
     }
-  }, [rateAnalysisQuery.data, selectedProjectCode, dbElements, linkedSalesQuote, calculatedGradeMaterialCosts]);
+  }, [rateAnalysisQuery.data, rateAnalysisQuery.isSuccess, selectedProjectCode, dbElements, linkedSalesQuote, calculatedGradeMaterialCosts]);
 
   const dprsQuery = useQuery({
@@ -2099,5 +2091,6 @@ function ProjectTrackerPage() {
   const saveRateAnalysisMutation = useMutation({
     mutationFn: async (rows: any[]) => {
-      if (!selectedProject?.id && !selectedProjectCode) return;
+      if (!selectedProject?.id) throw new Error("Select a project first.");
+      if (!rateAnalysisQuery.isSuccess) throw new Error("The existing rates have not loaded. Reload the page and try again.");
 
       const uniqueRowsMap = new Map<string, any>();
@@ -2106,6 +2099,4 @@ function ProjectTrackerPage() {
         if (cleanName) {
           const item: any = {
-            project_code: selectedProjectCode,
-            ...(selectedProject?.id ? { project_id: selectedProject.id } : {}),
             element_name: cleanName,
             grade: r.grade || "M50",
@@ -2128,16 +2119,14 @@ function ProjectTrackerPage() {
 
       const payload = Array.from(uniqueRowsMap.values());
-      try {
-        if (selectedProject?.id) {
-          await (supabase as any).from("project_rate_analysis").delete().eq("project_id", selectedProject.id);
-        } else if (selectedProjectCode) {
-          await (supabase as any).from("project_rate_analysis").delete().eq("project_code", selectedProjectCode);
-        }
-        if (payload.length > 0) {
-          await (supabase as any).from("project_rate_analysis").insert(payload);
-        }
-      } catch (e: any) {
-        console.warn("Supabase project_rate_analysis save warning:", e?.message);
-      }
+      if (payload.length === 0) throw new Error("There are no rates to save. The existing rates were kept.");
+
+      // One database transaction: the old rates change only if every new rate is saved.
+      const loadedIds = (rateAnalysisQuery.data || []).map((r: any) => r.id).filter(Boolean);
+      const { error } = await (supabase as any).rpc("save_project_rate_analysis", {
+        p_project_id: selectedProject.id,
+        p_rows: payload,
+        p_loaded_ids: loadedIds,
+      });
+      if (error) throw error;
     },
     onSuccess: () => {
@@ -4494,5 +4483,5 @@ function ProjectTrackerPage() {
                         <Plus className="w-3.5 h-3.5 mr-1" /> Add Row
                       </Button>
-                      <Button size="sm" onClick={() => saveRateAnalysisMutation.mutate(editingRateAnalysisRows)} className="h-8 font-mono text-[10px] uppercase tracking-wider font-bold bg-primary hover:bg-primary/90">
+                      <Button size="sm" disabled={!rateAnalysisQuery.isSuccess || saveRateAnalysisMutation.isPending} onClick={() => saveRateAnalysisMutation.mutate(editingRateAnalysisRows)} className="h-8 font-mono text-[10px] uppercase tracking-wider font-bold bg-primary hover:bg-primary/90">
                         <Save className="w-3.5 h-3.5 mr-1" /> Save Analysis
                       </Button>
```

`src/routes/tender-estimate.tsx`

```diff
--- a/src/routes/tender-estimate.tsx
+++ b/src/routes/tender-estimate.tsx
@@ -423,23 +423,13 @@ function TenderEstimatePage() {
 
   const rateAnalysisQuery = useQuery<any[]>({
-    queryKey: ["project_rate_analysis", selectedProjectCode],
-    enabled: !!selectedProjectCode,
+    queryKey: ["project_rate_analysis", selectedProject?.id, selectedProjectCode],
+    enabled: !!selectedProject?.id,
     queryFn: async () => {
-      let data: any[] | null = null;
-      if (selectedProject?.id) {
-        const res = await (supabase as any)
-          .from("project_rate_analysis")
-          .select("*")
-          .eq("project_id", selectedProject.id);
-        data = res.data;
-      }
-      if (!data || data.length === 0) {
-        const res = await (supabase as any)
-          .from("project_rate_analysis")
-          .select("*")
-          .eq("project_code", selectedProjectCode);
-        data = res.data;
-      }
-      return data || [];
+      const { data, error } = await (supabase as any)
+        .from("project_rate_analysis")
+        .select("*")
+        .eq("project_id", selectedProject.id);
+      if (error) throw error;
+      return (data || []) as any[];
     }
   });
@@ -465,5 +455,6 @@ function TenderEstimatePage() {
   const saveRateAnalysisMutation = useMutation({
     mutationFn: async (rows: any[]) => {
-      if (!selectedProjectCode) return;
+      if (!selectedProject?.id) throw new Error("Select a project first.");
+      if (!rateAnalysisQuery.isSuccess) throw new Error("The existing rates have not loaded. Reload the page and try again.");
 
       const uniqueRowsMap = new Map<string, any>();
@@ -472,6 +463,4 @@ function TenderEstimatePage() {
         if (cleanName) {
           const item: any = {
-            project_code: selectedProjectCode,
-            ...(selectedProject?.id ? { project_id: selectedProject.id } : {}),
             element_name: cleanName,
             grade: r.grade || "M50",
@@ -494,17 +483,14 @@ function TenderEstimatePage() {
 
       const payload = Array.from(uniqueRowsMap.values());
-
-      try {
-        if (selectedProject?.id) {
-          await (supabase as any).from("project_rate_analysis").delete().eq("project_id", selectedProject.id);
-        } else {
-          await (supabase as any).from("project_rate_analysis").delete().eq("project_code", selectedProjectCode);
-        }
-        if (payload.length > 0) {
-          await (supabase as any).from("project_rate_analysis").insert(payload);
-        }
-      } catch (e: any) {
-        console.warn("Supabase project_rate_analysis save warning:", e?.message);
-      }
+      if (payload.length === 0) throw new Error("There are no rates to save. The existing rates were kept.");
+
+      // One database transaction: the old rates change only if every new rate is saved.
+      const loadedIds = (rateAnalysisQuery.data || []).map((r: any) => r.id).filter(Boolean);
+      const { error } = await (supabase as any).rpc("save_project_rate_analysis", {
+        p_project_id: selectedProject.id,
+        p_rows: payload,
+        p_loaded_ids: loadedIds,
+      });
+      if (error) throw error;
     },
     onSuccess: () => {
@@ -1210,5 +1196,5 @@ function TenderEstimatePage() {
                         ))}
                       </select>
-                      <Button size="sm" onClick={() => saveRateAnalysisMutation.mutate(editingRateAnalysisRows)} className="h-8 font-mono text-[10px] uppercase tracking-wider font-bold bg-primary hover:bg-primary/90">
+                      <Button size="sm" disabled={!rateAnalysisQuery.isSuccess || saveRateAnalysisMutation.isPending} onClick={() => saveRateAnalysisMutation.mutate(editingRateAnalysisRows)} className="h-8 font-mono text-[10px] uppercase tracking-wider font-bold bg-primary hover:bg-primary/90">
                         <Save className="w-3.5 h-3.5 mr-1" /> Save Analysis
                       </Button>
@@ -1485,5 +1471,5 @@ function TenderEstimatePage() {
                         <Plus className="w-3.5 h-3.5 mr-1" /> Add Row
                       </Button>
-                      <Button size="sm" onClick={() => saveRateAnalysisMutation.mutate(editingRateAnalysisRows)} className="h-8 font-mono text-[10px] uppercase tracking-wider font-bold bg-primary hover:bg-primary/90">
+                      <Button size="sm" disabled={!rateAnalysisQuery.isSuccess || saveRateAnalysisMutation.isPending} onClick={() => saveRateAnalysisMutation.mutate(editingRateAnalysisRows)} className="h-8 font-mono text-[10px] uppercase tracking-wider font-bold bg-primary hover:bg-primary/90">
                         <Save className="w-3.5 h-3.5 mr-1" /> Save Analysis
                       </Button>
```

## 1.4 How old data is protected

- The save is one database function, so one transaction: if any row fails, the old rates stay exactly as they were.
- Existing rows are updated, not deleted and re-created. Revised rates and history are kept.
- A row is removed only if the user removed it on the screen, and only after the new rates are stored in the same transaction.
- An empty list, a missing name, a repeated element or an unknown project is refused.
- Every failure reaches `onError`, which shows the message. Saving is blocked until the existing rates have loaded.

## 1.5 Database change (separate file, not applied)

`docs/sql/01-rate-analysis-save-function.sql` adds one function, `save_project_rate_analysis`. No table or row changes.
Only signed-in users can call it.

## 1.6 Check what was lost on live (read-only)

Run **R1, R2, R3** in `docs/sql/03-check-lost-data-READONLY.sql`. The file runs in a read-only transaction.

In the 2026-12-23 export:

| Check | Result |
|---|---|
| Rates stored now | 0, for all 5 projects |
| Revision log | 76 rows, all for **1** project, 18 different elements |
| Elements with real values in the log | 15 |
| Elements with only zeros in the log | 3 |

The log cannot show projects that were deleted, or rates removed before the log started on 2026-07-29.

## 1.7 Recovery from `project_rate_revisions`

Use `docs/sql/04-recover-rate-analysis.sql`: preview first, check with the costing team, then restore. It ends with `ROLLBACK`,
so it changes nothing until someone changes that to `COMMIT`. It only adds missing rows and never overwrites.

| Can be recovered (15 elements) | Cannot be recovered from the log |
|---|---|
| Project and element name | Original (base) rates: concrete, steel, strands, labour, consumables, machinery |
| Revised rates: concrete for 13 elements, steel 12, labour 12 | Original margin |
| Revised margin: 9 elements | Grade, rebar density, strands density |
| Additional costs: 2 elements | `execution_history` |
| Date of the revision | Values for the 3 zero-only elements, and who made a change |

- For 5 of the 15 elements the only real values come from the log's first fill on 2026-07-29, so they may be old.
- A 0 can mean "zero" or "never entered". The log does not say which.
- Restored rows have base rates of 0 and no grade. **Enter these again before using the costing screens.** Sources: signed quotes,
  Excel sheets, purchase orders.
- The only full recovery is a live backup from **before the loss** (about 2026-08-06). Ask Lovable/Supabase support if one still exists.

## 1.8 Test the fix (test project or copy, not live)

1. Note the rates of a project, including one with a revised rate. Change one rate, press **Save Analysis**, reload: the change is there and the
   other rates and the revised rate are the same.
2. Add a row, save, reload: it is there. Remove it, save, reload: only that row is gone.
3. Repeat 1 and 2 on the Tender Estimate screen.
4. **Failed save:** on the test database run
   `REVOKE EXECUTE ON FUNCTION public.save_project_rate_analysis(uuid, jsonb, uuid[]) FROM authenticated;` then save.
   An error must appear, no success message, and all old rates must still be there after a reload. Undo with `GRANT EXECUTE ... TO authenticated;`.
5. Go offline in the browser tools and save: an error appears and nothing is lost.
6. Remove every row and save: "There are no rates to save" appears and the old rates stay.
7. Run R1 again: the row counts match the screen.

---

# Bug 2: Delivery Challan (Sales screen)

## 2.1 What happens

The user fills in a challan on **Sales > Delivery Challan** and saves. The app says "created successfully", but the challan is not stored
and does not appear in the list. The app still marks the chosen elements as **Dispatched**, so stock can look sent with no challan behind it.
Editing fails the same way.

## 2.2 Cause

The screen sends 61 fields. **25 of them do not exist** in the live table, so the whole save is refused, and the result is not checked.
The columns are in the repo migration `20260923180000_update_delivery_challans_vme_format.sql`, but live never received it.

Missing: `order_no`, `order_date`; `bill_to_` and `place_of_supply_` each with `name`, `address`, `contact_person`, `contact_no`, `email`, `gstin`, `pan`;
`sub_total`, `sgst_rate`, `sgst_amount`, `cgst_rate`, `cgst_amount`, `igst_rate`, `igst_amount`, `total_amount`, `total_amount_in_words`.

| File | Lines | Problem |
|---|---|---|
| `src/lib/delivery-challan-types.ts` | 228–303 | builds the 61 fields (correct once the columns exist) |
| `src/routes/sales.delivery-challan.tsx` | 1311 | save result is not checked |
| | 1313–1327 | marks elements Dispatched even when the challan was refused |
| | 1328–1332 | hides errors, then always shows success and closes the form |
| | 1342–1346 | delete result is not checked, always says "deleted" |
| | 294–301 | a failed list load looks like "no challans", which also restarts DC numbers at 801 |
| | 1175 | lets Dispatch-page challans be opened here, although they store items and trip details differently |

This save code dates from **2026-09-23**. `src/routes/accounts.billing.tsx:245` also fails to create challans (older field names), but it does show the
error. It is listed in `MIGRATION.md` §11.

## 2.3 Code fix

Needs `sql/02-delivery-challan-columns-and-save-function.sql` on the database first.

`src/routes/sales.delivery-challan.tsx`

```diff
--- a/src/routes/sales.delivery-challan.tsx
+++ b/src/routes/sales.delivery-challan.tsx
@@ -169,4 +169,5 @@ function SalesDeliveryChallanPage() {
   const [isCreateOpen, setIsCreateOpen] = useState(false);
   const [editingDC, setEditingDC] = useState<DeliveryChallan | null>(null);
+  const [isSavingDC, setIsSavingDC] = useState(false);
   const [viewingDC, setViewingDC] = useState<DeliveryChallan | null>(null);
   const [copyTitle, setCopyTitle] = useState<string>("ORIGINAL FOR CONSIGNEE");
@@ -289,15 +290,16 @@ function SalesDeliveryChallanPage() {
 
   // 3. Delivery Challans
-  const { data: deliveryChallans = [], isLoading, refetch } = useQuery<DeliveryChallan[]>({
+  const { data: deliveryChallans = [], isLoading, refetch, isSuccess: challansLoaded } = useQuery<DeliveryChallan[]>({
     queryKey: ["sales_delivery_challans_list_v2"],
     queryFn: async () => {
-      try {
-        const { data, error } = await (supabase as any)
-          .from("delivery_challans")
-          .select("*")
-          .order("dc_date", { ascending: false });
-        if (!error && data && Array.isArray(data)) return data;
-      } catch (e) {}
-      return [];
+      const { data, error } = await (supabase as any)
+        .from("delivery_challans")
+        .select("*")
+        .order("dc_date", { ascending: false });
+      if (error) {
+        toast.error(`Could not load delivery challans: ${error.message}`);
+        throw error;
+      }
+      return data || [];
     }
   });
@@ -1174,4 +1176,9 @@ function SalesDeliveryChallanPage() {
   // Open Edit Dialog
   const handleOpenEdit = (dc: DeliveryChallan) => {
+    // Dispatch-page challans store items and trip details differently; this form would overwrite them
+    if (!String(dc.id).startsWith("dc-")) {
+      toast.error("This challan was made on the Dispatch page. Please edit it there.");
+      return;
+    }
     setEditingDC(dc);
     setSelectedProjectId(dc.project_id || "");
@@ -1225,4 +1232,9 @@ function SalesDeliveryChallanPage() {
   // Save Delivery Challan
   const handleSaveDC = async () => {
+    if (isSavingDC) return;
+    if (!challansLoaded) {
+      toast.error("The existing challans have not loaded. Reload the page before saving.");
+      return;
+    }
     if (!dcNumber.trim()) {
       toast.error("Please enter DC Number");
@@ -1250,4 +1262,5 @@ function SalesDeliveryChallanPage() {
 
     const payload: DeliveryChallan = {
+      ...(editingDC || {}), // keep fields this form does not show (driver, LR, e-way dates, weight)
       id: dcId,
       dc_number: dcNumber.trim(),
@@ -1258,5 +1271,5 @@ function SalesDeliveryChallanPage() {
       transporter_name: transporterName.trim() || undefined,
       vehicle_number: vehicleNumber.trim().toUpperCase(),
-      vehicle_type: "Trailer / Flatbed (40ft)",
+      vehicle_type: editingDC?.vehicle_type || "Trailer / Flatbed (40ft)",
       
       supplier_name: VME_COMPANY_DETAILS.supplier.name,
@@ -1307,25 +1320,18 @@ function SalesDeliveryChallanPage() {
     const cleanDb = sanitizeDeliveryChallanForDb(payload);
 
-    // 1. Supabase Persistence
+    // One database transaction: the challan and its elements are saved together or not at all.
+    const elementIds = validItems.map((it: any) => it.element_id).filter(Boolean);
+    setIsSavingDC(true);
     try {
-      await (supabase as any).from("delivery_challans").upsert(cleanDb, { onConflict: "id" });
-
-      if (payload.status === "Dispatched" || payload.status === "Delivered") {
-        const elementIds = validItems.map((it: any) => it.element_id).filter(Boolean);
-        const marks = validItems.map((it: any) => it.mark).filter(Boolean);
-        if (elementIds.length > 0) {
-          await (supabase as any)
-            .from("project_elements")
-            .update({ status: "Dispatched" })
-            .in("id", elementIds);
-        } else if (marks.length > 0) {
-          await (supabase as any)
-            .from("project_elements")
-            .update({ status: "Dispatched" })
-            .in("mark", marks);
-        }
-      }
-    } catch (e) {
-      console.warn("Supabase upsert warning:", e);
+      const { error } = await (supabase as any).rpc("save_delivery_challan", {
+        p_challan: cleanDb,
+        p_element_ids: elementIds,
+      });
+      if (error) throw error;
+    } catch (e: any) {
+      toast.error(`Delivery Note DC ${payload.dc_number} was NOT saved: ${e?.message || "unknown error"}`);
+      return; // keep the form open so nothing typed is lost
+    } finally {
+      setIsSavingDC(false);
     }
 
@@ -1340,7 +1346,10 @@ function SalesDeliveryChallanPage() {
     if (!window.confirm(`Are you sure you want to delete Delivery Note DC "${dcNo}"?`)) return;
 
-    try {
-      await (supabase as any).from("delivery_challans").delete().eq("id", id);
-    } catch (e) {}
+    const { data: deleted, error } = await (supabase as any)
+      .from("delivery_challans").delete().eq("id", id).select("id");
+    if (error || !deleted?.length) {
+      toast.error(`Delivery Note DC ${dcNo} was NOT deleted: ${error?.message || "not found"}`);
+      return;
+    }
 
     toast.success(`Delivery Note DC ${dcNo} deleted.`);
@@ -2322,5 +2331,5 @@ function SalesDeliveryChallanPage() {
               Cancel
             </Button>
-            <Button onClick={handleSaveDC} className="bg-sky-600 hover:bg-sky-700 text-white text-xs gap-1.5">
+            <Button onClick={handleSaveDC} disabled={isSavingDC} className="bg-sky-600 hover:bg-sky-700 text-white text-xs gap-1.5">
               <Check className="h-4 w-4" /> {editingDC ? "Update Delivery Note" : "Save & Generate Delivery Note"}
             </Button>
```

Two choices to know about:
- Dispatch-page challans can no longer be edited on this screen. Today such an edit is silently refused; once the columns exist it would
  blank the driver, LR, weight and remarks.
- The old "match elements by mark" step is dropped. It read a field the items do not have, so it never ran, and marks repeat across projects.

## 2.4 How old data is protected

- The challan and the "Dispatched" marks are one transaction: both are stored, or neither.
- If the save fails, an error appears and the form stays open with everything the user typed.
- A DC number used by another challan, or a field the table does not have, is refused with a clear message.
- Editing keeps fields this form does not show.

## 2.5 Database change (separate file, not applied)

`docs/sql/02-delivery-challan-columns-and-save-function.sql` adds the 25 columns and one function, `save_delivery_challan`.
Existing rows are not changed. Only signed-in users can call the function. It is not in our `0001`, which must match live as it is today.

## 2.6 Check what was lost on live (read-only)

Run **D1 to D4** in `docs/sql/03-check-lost-data-READONLY.sql`. In the 2026-12-23 export:

| Check | Result |
|---|---|
| Challans created on the Sales screen | **0** |
| Challans from the Dispatch page | 2 |
| Elements marked Dispatched | 13, of which **2** are on no stored challan |
| Audit log entries for those marks | none (the log starts on 2026-12-16) |

The database kept no record of refused challans, so it cannot say how many were lost. Compare D4 with the paper DC book. The screen may
also have offered the **same DC number more than once**, because the earlier challan was never stored.

## 2.7 Recovery

`project_rate_revisions` holds rates only, so it cannot help here.

| Can be found | Cannot be recovered from the database |
|---|---|
| The 2 elements marked Dispatched without a challan (D2) | The challans: number, date, customer, vehicle, items, amounts |
| Printed or PDF copies, the paper DC book, e-way bill portal, transporter LR copies | Anything with no copy outside the ERP |

After the fix, enter the missing challans again from those copies with their **original** DC number and date. Then correct any element that was marked
Dispatched but not sent.

## 2.8 Test the fix (test project or copy, not live)

1. Create a challan with one yard element, save, reload: it is in the list with the right order number, addresses and totals, and the element is Dispatched.
2. Edit it, save, reload: the change is there and nothing else changed.
3. **Failed save:** create another challan with the same DC number and a different element. An error appears, the form stays open, no challan is added, and that
   element is **not** Dispatched.
4. Go offline and save: an error appears and the form stays open.
5. Try to edit a Dispatch-page challan: the message sends you to the Dispatch page, and its data is unchanged.
6. Delete a test challan: it disappears after a reload. Offline, delete shows an error.
7. Create a challan on the Dispatch page: it still works as before.

---

# What was tested here

On temporary local copies of the database (PostgreSQL 17), since deleted:

- The old Rate Analysis insert fails with `column "project_code" ... does not exist`.
- Files 01 and 02 can be run twice without harm. All 61 challan fields exist after 02.
- Rates: refused saves left every old row unchanged; a good save kept revised rates and history, removed only the row the user removed, and kept a row the screen
  had not loaded.
- Challans: create and edit work; a duplicate number, unknown field, bad date or failed element update stored nothing.
- File 03 ran read-only. File 04 restored 15 rows, and a second run added none.
- The changed code files parse without syntax errors.

**Not tested:** the changed screens in a browser, a full TypeScript build, and anything on live. Sections 1.8 and 2.8 cover this.
