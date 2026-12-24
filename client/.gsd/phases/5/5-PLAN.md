# Phase 5 Plan: Standard Product Creator for Compound Wall & Drain (Upload Drawing, BBS & Dimensions with Live 3D Editor Integration)

## Objective
Create an intuitive, rich client workflow on the Configurator page to add Standard Products for **Compound Wall** and **U-Shape Drain**. Clients can upload Drawing files (PDF/DWG/DXF/Image), input/extract Dimensions & structural specifications, configure a Bar Bending Schedule (BBS) with auto-calculated steel weights, and immediately load and interact with the newly added product inside the 3D tool editor.

---

## Tasks

<task id="5.1">
<title>Create AddStandardProductModal Component with Drawing Upload, Dimensions & BBS Editor</title>
<description>
Create `src/components/configurator/add-standard-product-modal.tsx`:
1. **Product Type Switcher:** Tabbed or dropdown selection between **Compound Wall (`wall`)** and **U-Shape Drain (`drain`)**, pre-selected based on the card clicked.
2. **Drawing Upload Section:**
   - Drag & drop and file input supporting `.pdf`, `.dwg`, `.dxf`, `.png`, `.jpg`.
   - File metadata display (name, size, format badge).
   - Drawing Number and Drawing Name fields with auto-population from filename.
   - DXF/text automatic dimension and title extraction fallback.
3. **Dimensions & Geometry Specs Section:**
   - **For Compound Wall:**
     - Element Subtype: H-Column, Wall Panel (HCS), Stepped Pocket Footing, Retaining Wall, Coping Beam.
     - Dimensions: Height ($H$), Length / Spacing ($L$), Thickness ($T$).
     - Specific details: Groove width & depth, socket embedment, top sleeve diameter (for columns), pedestal & pocket dimensions (for footings).
     - Concrete Grade: M30, M35, M40, M50.
   - **For U-Shape Drain:**
     - Element Subtype: Standard U-Drain, Heavy-Duty U-Drain with Cover Slab, Drop Sump Pit / Catchment Chamber.
     - Dimensions: Internal Clear Width ($W$), Internal Clear Depth ($D$), Unit Length ($L$), Wall Thickness ($T_w$), Base Thickness ($T_b$).
     - Cover Slab: Has Cover (Yes/No), Cover Thickness ($T_c$), Load Class (Medium / Heavy Duty).
     - Concrete Grade: M35, M40, M45.
   - Live Volume & Weight Calculation: Computes concrete volume ($\text{m}^3$) and piece weight ($\text{tonnes}$) on the fly.
4. **BBS (Bar Bending Schedule) Section:**
   - Interactive rebar table with columns: Bar Mark, Diameter ($\varnothing$ mm), Shape Code (`M_00` Straight, `M_17` L-Bend, `M_T1` Link/Stirrup, etc.), Quantity (Nos), Cutting Length (mm), Calculated Weight (kg, using $\frac{d^2}{162} \times \frac{L}{1000} \times \text{Nos}$), Description/Notes.
   - Action to add, remove, and duplicate rebar rows.
   - Option to paste / import CSV or TSV rebar schedules.
   - Real-time totals: Total Steel Weight (kg), Steel Density ($\text{kg/m}^3$).
5. **Preview & Actions:**
   - Real-time summary pill with dimensions, concrete volume, steel weight, and total weight.
   - Primary action: **"Save & Open in 3D Editor"** (and secondary "Save to Catalog Only").
</description>
<files>
`src/components/configurator/add-standard-product-modal.tsx`
</files>
</task>

<task id="5.2">
<title>Integrate Quick Action Icon on Configurator Page (Cards & Library Header)</title>
<description>
Update `src/routes/configurator.tsx`:
1. In `Catalog` component:
   - On **Module 02 / CPW (Compound Wall)** card: Add an icon button `+ Add Standard Product` (`<PlusCircle className="size-3.5" />`) on the card header/status row and an explicit action button beside `Configure product`.
   - On **Module 03 / USD (U-Shape Drain)** card: Add an icon button `+ Add Standard Product` (`<PlusCircle className="size-3.5" />`) on the card header/status row and an explicit action button beside `Configure product`.
   - In the **Customized Precast Pieces & CAD Library** section header: Add an `+ Add Standard Product` button that opens the modal.
2. Maintain modal state `standardProductModalOpen: boolean` and `standardProductModalKey: "wall" | "drain"`.
3. Provide tooltip / clear label: *"Add Standard Product (Upload Drawing, BBS & Dimensions)"*.
</description>
<files>
`src/routes/configurator.tsx`
</files>
</task>

<task id="5.3">
<title>Implement Direct 3D Tool Editor Loading & Rendering</title>
<description>
In `src/routes/configurator.tsx`:
1. When user clicks **"Save & Open in 3D Editor"** in `AddStandardProductModal`:
   - Persist product via `saveCustomizedItem` in `src/lib/customized-db.ts` and optionally `saveRevitStandardProduct` in `src/lib/product-library.ts`.
   - Trigger `handleAddCustomPieceToLayout(savedItem)`:
     - For **Compound Wall (`wall`)**:
       - Adds a bay containing the newly added element (or column / footing / retaining piece) into `inputs.baysConfig`.
       - Sets `view = "workspace"`.
       - Sets `tab = "visualizer"`.
       - In `Visualizer`, the 3D canvas viewport immediately renders the 3D model with the custom product and rebar cages.
     - For **U-Shape Drain (`drain`)**:
       - Injects the new drain piece into `inputs.piecesConfig`.
       - Sets `view = "workspace"`.
       - Sets `tab = "visualizer"`.
       - In `Visualizer`, the 3D canvas viewport immediately renders the 3D drain channel with the custom piece.
   - Display a success toast: `"Standard Product '[Name]' added and opened in 3D Editor!"`.
2. Ensure both `WallBuilder` (`src/components/wall-builder.tsx`) and `PieceBuilder` (`src/components/piece-builder.tsx`) refresh their library items so the newly added product is visible in the side builder palette.
</description>
<files>
`src/routes/configurator.tsx`, `src/components/wall-builder.tsx`, `src/components/piece-builder.tsx`
</files>
</task>

<task id="5.4">
<title>Validation & TypeScript Verification</title>
<description>
1. Run `npx tsc --noEmit` and ensure 0 TypeScript compilation errors.
2. Verify that clicking "+ Add Standard Product" on Compound Wall card opens the modal with Wall defaults.
3. Verify that clicking "+ Add Standard Product" on Drain card opens the modal with Drain defaults.
4. Verify that adding a product opens the 3D visualizer in the tool editor with full interactive 3D rendering.
</description>
<files>
`src/components/configurator/add-standard-product-modal.tsx`, `src/routes/configurator.tsx`
</files>
</task>

---

## Verification Criteria
- [ ] Icon to add standard product is prominently visible on both Compound Wall and U-Shape Drain cards on the Configurator page.
- [ ] Modal allows uploading Drawing (PDF/DWG/DXF/image), configuring Dimensions, and creating/uploading BBS with automated rebar weight calculations.
- [ ] Clicking "Save & Open in 3D Editor" navigates directly to the 3D Editor viewport and renders the newly created piece in 3D.
- [ ] `npx tsc --noEmit` exits with code 0.
