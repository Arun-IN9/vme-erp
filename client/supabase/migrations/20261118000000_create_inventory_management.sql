-- ============================================================================
-- Migration: Dedicated Inventory Management Tables (Supabase Cloud)
-- Tables: public.inventory_raw_materials, public.inventory_transactions
-- Seed: All 47 Standard Raw Materials (Concrete: 30, Reinforcement: 13, Strands: 4)
-- ============================================================================

-- 1. Raw Materials Master & Live Stock Table
CREATE TABLE IF NOT EXISTS public.inventory_raw_materials (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  material_code TEXT UNIQUE NOT NULL,
  material_name TEXT UNIQUE NOT NULL,
  category TEXT NOT NULL DEFAULT 'Concrete',
  uom TEXT NOT NULL DEFAULT 'Tn',
  current_stock NUMERIC(14, 4) NOT NULL DEFAULT 0,
  min_level NUMERIC(14, 4) NOT NULL DEFAULT 0,
  unit_rate NUMERIC(12, 2) NOT NULL DEFAULT 0,
  mix_key TEXT,
  steel_key TEXT,
  aliases TEXT[] DEFAULT '{}',
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_inv_rm_category ON public.inventory_raw_materials(category);
CREATE INDEX IF NOT EXISTS idx_inv_rm_mix_key ON public.inventory_raw_materials(mix_key);
CREATE INDEX IF NOT EXISTS idx_inv_rm_steel_key ON public.inventory_raw_materials(steel_key);

-- 2. Inventory Stock Transactions Ledger Table
CREATE TABLE IF NOT EXISTS public.inventory_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  material_id UUID NOT NULL REFERENCES public.inventory_raw_materials(id) ON DELETE CASCADE,
  material_name TEXT NOT NULL,
  transaction_type TEXT NOT NULL CHECK (
    transaction_type IN (
      'GRN_RECEIPT',
      'GRN_REVERSAL',
      'CASTING_ISSUE',
      'MANUAL_ADJUSTMENT',
      'OPENING_STOCK'
    )
  ),
  quantity_delta NUMERIC(14, 4) NOT NULL,
  balance_after NUMERIC(14, 4) NOT NULL DEFAULT 0,
  uom TEXT NOT NULL DEFAULT 'Tn',
  reference_type TEXT NOT NULL DEFAULT 'MANUAL',
  reference_id TEXT,
  reference_no TEXT,
  project_code TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_inv_tx_material_id ON public.inventory_transactions(material_id);
CREATE INDEX IF NOT EXISTS idx_inv_tx_reference ON public.inventory_transactions(reference_type, reference_id);
CREATE INDEX IF NOT EXISTS idx_inv_tx_created_at ON public.inventory_transactions(created_at DESC);

-- 3. Enable RLS with open access for authenticated & anon ERP clients
ALTER TABLE public.inventory_raw_materials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_transactions ENABLE ROW LEVEL SECURITY;
Load older messages
Conversation Log
option A, proceed
Running npx tsc --noEmit to verify the updated Inventory UI, strict QC: Pass GRN sync, Option A auto-registration, and GRN-aligned table layout.

All requested updates have been implemented and verified (npx tsc --noEmit passed with 0 errors):

1. Inventory UI Cleaned Up (
src/routes/inventory.tsx
)
Removed the Mix Design Rules (Option B) tab (only Current Stock and Stock Ledger remain).
Removed the Sync Sheet (47) button (only + Add Raw Material remains).
(The hardcoded Option B concrete mix design & strict casting stock-blocking logic remains active in 
src/lib/inventory-service.ts
).
2. Strict QC RESULT = Pass Trigger + Option A Auto-Registration (
src/lib/inventory-service.ts
)
Strict Pass-Only Stock Updates:
Only GRNs with qc_test_result === "Pass" (and status !== "Rejected") add accepted_qty to Inventory stock and log GRN_RECEIPT.
Conditional and Fail GRNs do not add stock; if a previously Pass GRN is edited to Conditional or Fail (or deleted), its stock is automatically reversed via GRN_REVERSAL.
Updated GRN toast feedback in 
src/routes/accounts.purchases.tsx
 to clearly confirm whether stock was added (QC Pass) or held/reversed (Conditional/Fail).
Option A (Auto-Add Unmatched Pass GRN Items):
If a Pass GRN contains an item not matching any of the 47 standard raw materials, it is automatically created in inventory_raw_materials (with inferred category such as Accessories / Other) and its accepted quantity is added cleanly.
Automatic Sync of Existing Pass GRNs:
Opening /inventory runs an idempotent reconciliation (reconcilePassedGrnsToInventory()) against Purchases GRNs, automatically syncing your existing Pass GRNs (VME/GRN/2627/0002–0010) into both Current Stock and Stock Ledger without ever double-counting.
3. Current Stock Table Rearranged According to GRN Data
GRN-First Sorting: Materials that received stock via Pass GRNs automatically appear at the top of the table, ordered by most recent GRN Receipt Date (newest first), followed by other positive-stock materials and then 0-stock items.
GRN-Aligned Columns: Code | Raw Material (with category badge) | Unit | Last GRN / PO | Vendor / Supplier | Receipt Date | GRN Accepted | Current Stock | Min Level | Rate (₹) | Value (₹) | Actions
The search bar now also matches by GRN number, PO number, and Vendor / Supplier.
Top KPI card now displays live GRNs Synced (QC Pass) count.
(No git commit was run, per your policy.)


1. remove the code, Last GRN / PO	Vendor / Supplier	Receipt Date	GRN Accepted these colms, in action colm remove the stock button.Add the S.no Colm
2. in Add New Raw Material remove the Material Code field no needed.
3. add the cotegory colm and move the category there, and remove the Mix: 12mm Agg like that batches in Raw Material colm no needed.
4. in stock ledger at the Reference colm when clicking the respective GRN want to open in the same page with back option, that GRN wants to view only.
5. in Current stock tab all the data want to present in single line.
6. in stock ledger remove the Add raw material button, it want to show in the current stock tab. 
explain. dont proceed
Here is the exact plan for all 6 updates — no changes have been made yet:

1. Current Stock Table Columns & Actions (
inventory.tsx
)
Removed Columns: Code, Last GRN / PO, Vendor / Supplier, Receipt Date, and GRN Accepted.
Added Columns:
S.No as the first column (1, 2, 3, ...).
Category as its own dedicated column (moving the Concrete / Reinforcement / Strands / Other badge out of Raw Material into this column).
Cleaned Raw Material Column: Remove all inline badges (Mix: 12mm Agg, Mix: 20mm Agg, Mix: Cement, and the inline category pill) so the column displays only the clean raw material name.
Cleaned Actions Column: Remove the Stock adjust button (keeping only the Edit pencil and Delete trash icons).
Resulting 9-Column Layout: S.No | Raw Material | Category | Unit | Current Stock | Min Level | Rate (₹) | Value (₹) | Actions (GRN-first sorting stays active in the background so items with received stock still appear at the top.)
2. Single-Line Rows in Current Stock Tab
Apply whitespace-nowrap across all headers and cells in the Current Stock table so every row stays on a single crisp horizontal line with uniform row height (no multi-line wrapping).
3. Remove Material Code Field in Add / Edit Raw Material Modal
Remove the Material Code input field from the Add New Raw Material (and Edit) dialog.
material_code will continue to be auto-generated silently in the background by 
inventory-service.ts
 to satisfy the Supabase unique constraint without cluttering the form.
4. Clickable GRN Reference in Stock Ledger (Same-Page View-Only + Back)
Make the GRN number in the Stock Ledger Reference column (e.g., VME/GRN/2627/0010) clickable whenever it corresponds to a GRN record in purchaseGrns.
Clicking a GRN opens 
PurchaseDocumentForm
 in the same page with:
docType="GRN"
readOnly={true} (strictly view-only — all fields disabled, no Save/Delete buttons)
onBack={() => setViewingGrn(null)} (clicking Back returns directly to the Stock Ledger tab).
5. + Add Raw Material Button Only on Current Stock Tab
Track the active tab (stock vs ledger) in state so:
+ Add Raw Material appears only when on the Current Stock tab (and is hidden on Stock Ledger).
Clicking Back from a viewed GRN returns directly to the Stock Ledger tab.
6. Existing Business Logic Preserved
Supabase Cloud storage (inventory_raw_materials & inventory_transactions), strict QC: Pass GRN auto-sync, Option A auto-registration, Option B concrete mix design deductions, and strict casting stock-blocking remain completely unchanged.
Let me know if you want me to proceed!


proceed
Running npx tsc --noEmit to verify the Inventory Management refinements.

All 6 Inventory Management refinements have been implemented in 
src/routes/inventory.tsx
 and verified (npx tsc --noEmit passed with 0 errors):

Current Stock Table Columns & Actions:
Removed Code, Last GRN / PO, Vendor / Supplier, Receipt Date, and GRN Accepted columns.
Added S.No as the first column and a dedicated Category column (Concrete, Reinforcement, Strands, Other, etc.).
Removed inline badges (Mix: 12mm Agg, Mix: 20mm Agg, category pill) from the Raw Material column so it displays only the clean material name.
Removed the Stock button from Actions (only Edit and Delete icons remain).
Final 9-column table: S.No | Raw Material | Category | Unit | Current Stock | Min Level | Rate (₹) | Value (₹) | Actions.
Single-Line Row Layout:
Applied whitespace-nowrap across all headers and cells so every row renders on a single clean horizontal line.
Removed Material Code Field in Add / Edit Raw Material Modal:
Removed the Material Code input from the dialog (material_code auto-generates silently in the background).
In-Page View-Only GRN Viewer from Stock Ledger:
Clicking any GRN number in the Stock Ledger Reference column (e.g., VME/GRN/2627/0010) opens 
PurchaseDocumentForm
 in the same page in strict read-only mode (readOnly={true}, no Save/Delete controls) with a Back button that returns directly to the Stock Ledger tab.
+ Add Raw Material Button Scoped to Current Stock Tab:
Visible only on the Current Stock tab and hidden when viewing Stock Ledger.
(All existing Supabase Cloud sync, QC: Pass GRN trigger, Option B concrete mix deductions, and casting stock-blocking logic remain untouched. No git commit was executed.)








DROP POLICY IF EXISTS "Allow all access to inventory_raw_materials" ON public.inventory_raw_materials;
CREATE POLICY "Allow all access to inventory_raw_materials"
  ON public.inventory_raw_materials
  FOR ALL
  TO public
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "Allow all access to inventory_transactions" ON public.inventory_transactions;
CREATE POLICY "Allow all access to inventory_transactions"
  ON public.inventory_transactions
  FOR ALL
  TO public
  USING (true)
  WITH CHECK (true);

-- 4. Seed all 47 Raw Materials (Idempotent)
INSERT INTO public.inventory_raw_materials (
  material_code, material_name, category, uom, current_stock, min_level, unit_rate, mix_key, steel_key, aliases
) VALUES
  -- Concrete (30)
  ('RM-CON-001', '12mm Aggregate', 'Concrete', 'Tn', 0, 10, 1250, 'agg12', NULL, ARRAY['12.5mm Aggregate', '12mm Agg', 'Aggregate 12mm', 'Aggregate 12.5mm']),
  ('RM-CON-002', '20mm Aggregate', 'Concrete', 'Tn', 0, 10, 1250, 'agg20', NULL, ARRAY['Aggregate 20mm', '20mm Agg']),
  ('RM-CON-003', '40mm Blue Metal', 'Concrete', 'Tn', 0, 5, 1100, NULL, NULL, ARRAY['40mm Aggregate', 'Blue Metal 40mm']),
  ('RM-CON-004', 'Admixture', 'Concrete', 'Ltrs', 0, 100, 130, 'admix', NULL, ARRAY['Chemical Admixture', 'Superplasticizer']),
  ('RM-CON-005', 'Aluminium Powder-PY-ALU. POWDER  - CO66', 'Concrete', 'Kg', 0, 5, 0, NULL, NULL, ARRAY['Aluminium Powder', 'PY-ALU POWDER CO66']),
  ('RM-CON-006', 'Bindonite', 'Concrete', 'Kg', 0, 25, 0, NULL, NULL, ARRAY['Bentonite']),
  ('RM-CON-007', 'Calsium Formate', 'Concrete', 'Kg', 0, 25, 0, NULL, NULL, ARRAY['Calcium Formate']),
  ('RM-CON-008', 'Cement Bag-50Kg OPC', 'Concrete', 'Bags', 0, 50, 420, NULL, NULL, ARRAY['Cement OPC 53', 'Cement OPC 50Kg', 'OPC 53 Cement Bag']),
  ('RM-CON-009', 'Cement Bags - 50 Kgs PPC', 'Concrete', 'Bags', 0, 50, 390, NULL, NULL, ARRAY['Cement PPC 50Kg', 'PPC Cement Bag']),
  ('RM-CON-010', 'Cement Bulker OPC 53G', 'Concrete', 'Tn', 0, 15, 5650, 'cement', NULL, ARRAY['Cement', 'Cement Bulker', 'OPC 53G Bulker', 'OPC 53 Cement', 'Bulk Cement']),
  ('RM-CON-011', 'Concria Dry-shake- Red-25Kg', 'Concrete', 'Bags', 0, 10, 0, NULL, NULL, ARRAY['Concria Dry Shake Red']),
  ('RM-CON-012', 'Concria Nano Silicate', 'Concrete', 'Ltrs', 0, 20, 0, NULL, NULL, ARRAY[]::TEXT[]),
  ('RM-CON-013', 'Concria Shield Sealer', 'Concrete', 'Ltrs', 0, 20, 0, NULL, NULL, ARRAY[]::TEXT[]),
  ('RM-CON-014', 'Copper coted Steel Fibre Dia0.30mm-Lengt-13mm', 'Concrete', 'Kg', 0, 25, 0, NULL, NULL, ARRAY['Copper Coated Steel Fibre', 'Steel Fibre 0.30mm']),
  ('RM-CON-015', 'Fiber- Cem Fil Anti-Crak HP 67/36 S48', 'Concrete', 'Kg', 0, 20, 0, NULL, NULL, ARRAY['Cem Fil Anti-Crak HP']),
  ('RM-CON-016', 'Fiber- PP Fibre-12mm', 'Concrete', 'Kg', 0, 20, 0, NULL, NULL, ARRAY['PP Fibre 12mm', 'Polypropylene Fiber']),
  ('RM-CON-017', 'Fiber-Cem-FIL Anti-Crak(R) HD 12mm', 'Concrete', 'Kg', 0, 20, 0, NULL, NULL, ARRAY['Cem Fil Anti-Crak HD 12mm']),
  ('RM-CON-018', 'Flyash', 'Concrete', 'Tn', 0, 5, 1000, 'flyash', NULL, ARRAY['Fly Ash', 'Fly-Ash']),
  ('RM-CON-019', 'GGBS-JSW Brand-50Kg bag', 'Concrete', 'Bags', 0, 20, 0, NULL, NULL, ARRAY['GGBS', 'GGBS 50Kg']),
  ('RM-CON-020', 'MA.P.E./C-C 8008', 'Concrete', 'Kg', 0, 10, 0, NULL, NULL, ARRAY['MAPE C-C 8008']),
  ('RM-CON-021', 'Metal Sand', 'Concrete', 'Tn', 0, 15, 1250, 'msand', NULL, ARRAY['M-Sand', 'M Sand', 'Manufactured Sand', 'River Sand']),
  ('RM-CON-022', 'PVA Fiber', 'Concrete', 'Kg', 0, 10, 0, NULL, NULL, ARRAY['PVA Fibre']),
  ('RM-CON-023', 'RMC-M 7.5', 'Concrete', 'm³', 0, 0, 0, NULL, NULL, ARRAY['RMC M7.5', 'RMC-M7.5']),
  ('RM-CON-024', 'RMC-M10', 'Concrete', 'm³', 0, 0, 0, NULL, NULL, ARRAY['RMC M10']),
  ('RM-CON-025', 'RMC-M20', 'Concrete', 'm³', 0, 0, 0, NULL, NULL, ARRAY['RMC M20']),
  ('RM-CON-026', 'RMC-M25', 'Concrete', 'm³', 0, 0, 0, NULL, NULL, ARRAY['RMC M25']),
  ('RM-CON-027', 'RMC-M30', 'Concrete', 'm³', 0, 0, 0, NULL, NULL, ARRAY['RMC M30']),
  ('RM-CON-028', 'RMC-M35', 'Concrete', 'm³', 0, 0, 0, NULL, NULL, ARRAY['RMC M35']),
  ('RM-CON-029', 'RMC-M40', 'Concrete', 'm³', 0, 0, 0, NULL, NULL, ARRAY['RMC M40']),
  ('RM-CON-030', 'RMC-M50', 'Concrete', 'm³', 0, 0, 0, NULL, NULL, ARRAY['RMC M50']),

  -- Reinforcement (13)
  ('RM-REINF-001', 'GI Weld Mesh 12*12*0.8mm', 'Reinforcement', 'Sqm', 0, 50, 0, NULL, 'gi_weld_mesh_12_12_0_8', ARRAY['GI Weld Mesh 12x12x0.8mm']),
  ('RM-REINF-002', 'GI Weld Mesh 18*18*1.2mm', 'Reinforcement', 'Sqm', 0, 50, 0, NULL, 'gi_weld_mesh_18_18_1_2', ARRAY['GI Weld Mesh 18x18x1.2mm']),
  ('RM-REINF-003', 'MS Weld Mesh 100*100*4mm', 'Reinforcement', 'Sqm', 0, 50, 0, NULL, 'ms_weld_mesh_100_100_4', ARRAY['MS Weld Mesh 100x100x4mm']),
  ('RM-REINF-004', 'MS Weld Mesh 100*100*5mm', 'Reinforcement', 'Sqm', 0, 50, 0, NULL, 'ms_weld_mesh_100_100_5', ARRAY['MS Weld Mesh 100x100x5mm']),
  ('RM-REINF-005', 'MS Weld Mesh 75*75*2.5mm', 'Reinforcement', 'Sqm', 0, 50, 0, NULL, 'ms_weld_mesh_75_75_2_5', ARRAY['MS Weld Mesh 75x75x2.5mm']),
  ('RM-REINF-006', 'Steel - 06mm', 'Reinforcement', 'MT', 0, 2, 61000, NULL, 'steel_06', ARRAY['Steel 6mm', 'Steel 06mm', 'TMT 6mm', 'TMT 06mm', 'Fe500 6mm']),
  ('RM-REINF-007', 'Steel - 08mm', 'Reinforcement', 'MT', 0, 2, 61000, NULL, 'steel_08', ARRAY['Steel 8mm', 'Steel 08mm', 'TMT 8mm', 'TMT 08mm', 'Fe500 8mm']),
  ('RM-REINF-008', 'Steel - 10mm', 'Reinforcement', 'MT', 0, 2, 61000, NULL, 'steel_10', ARRAY['Steel 10mm', 'TMT 10mm', 'Fe500 10mm']),
  ('RM-REINF-009', 'Steel - 12mm', 'Reinforcement', 'MT', 0, 5, 61000, NULL, 'steel_12', ARRAY['Steel 12mm', 'TMT 12mm', 'Steel Fe500 12mm', 'TMT Rebar Fe500D 12mm']),
  ('RM-REINF-010', 'Steel - 16mm', 'Reinforcement', 'MT', 0, 5, 61000, NULL, 'steel_16', ARRAY['Steel 16mm', 'TMT 16mm', 'Steel Fe500 16mm', 'TMT Rebar Fe500D 16mm']),
  ('RM-REINF-011', 'Steel - 20mm', 'Reinforcement', 'MT', 0, 2, 61000, NULL, 'steel_20', ARRAY['Steel 20mm', 'TMT 20mm', 'Steel Fe500 20mm']),
  ('RM-REINF-012', 'Steel - 25mm', 'Reinforcement', 'MT', 0, 2, 61000, NULL, 'steel_25', ARRAY['Steel 25mm', 'TMT 25mm', 'Steel Fe500 25mm']),
  ('RM-REINF-013', 'Steel - 32mm', 'Reinforcement', 'MT', 0, 2, 61000, NULL, 'steel_32', ARRAY['Steel 32mm', 'TMT 32mm', 'Steel Fe500 32mm']),

  -- Strands (4)
  ('RM-STR-001', '3mm 3ply wire', 'Strands', 'MT', 0, 1, 70000, NULL, '3mm_3ply_wire', ARRAY['3mm 3 ply wire', '3 ply wire']),
  ('RM-STR-002', 'Strands 15.9mm Unoiled (HTS-LRPC)', 'Strands', 'MT', 0, 2, 70000, NULL, 'strands_15_2', ARRAY['Strands 15.2mm Unoiled (HTS-LRPC)', 'Strands 15.9mm', 'Strands 15.2mm', 'HTS-LRPC 15.9mm']),
  ('RM-STR-003', 'Strands 12.9mm Unoiled (HTS-LRPC)', 'Strands', 'MT', 0, 2, 70000, NULL, 'strands_12_9', ARRAY['Strands 12.9mm', 'HTS-LRPC 12.9mm']),
  ('RM-STR-004', 'Strands 9.5mm Unoiled (HTS-LRPC)', 'Strands', 'MT', 0, 2, 70000, NULL, 'strands_9_5', ARRAY['Strands 9.5mm', 'HTS-LRPC 9.5mm'])
ON CONFLICT (material_name) DO NOTHING;
