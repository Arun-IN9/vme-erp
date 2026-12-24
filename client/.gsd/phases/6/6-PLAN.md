---
phase: 6
plan: 1
wave: 1
gap_closure: false
---

# Plan 6.1: Standard & Customized Product Creator (Element-First Selection & Dual-Mode Tab)

## Objective
Enhance the product creation modal (`AddStandardProductModal`) so that:
1. It **first asks the user for the Element Type** upon opening (Column, Footing, Retaining Wall, Hollow Core Slab, Coping for Wall; and U-Drain Channel, Cover Slab, Collection Pit, Box Culvert for Drain) via an interactive visual selection card grid that pre-populates relevant specs and BBS templates.
2. It provides a **dual-mode tab switcher** inside the modal header to toggle between **Standard Product** (factory catalog repeat component) and **Customized Element** (bespoke piece with custom pipe sleeve blockouts, site bevel cuts, special heights, and custom reinforcement).
3. Seamlessly persists the element type, creation mode, and engineering parameters into `customized-db` and `product-library`, categorizing the piece in `StandardProductsView` and immediately mounting it in the 3D tool editor.

## Context
Load these files for context:
- `src/components/configurator/add-standard-product-modal.tsx`
- `src/components/configurator/standard-products-view.tsx`
- `src/lib/customized-db.ts`
- `src/lib/product-library.ts`
- `src/lib/customized-3d.ts`

## Tasks

<task type="auto">
  <name>Dual-Mode Switcher Tab: Standard Product vs Customized Element</name>
  <files>
    src/components/configurator/add-standard-product-modal.tsx
  </files>
  <action>
    Update `AddStandardProductModal`:
    1. Add top header mode tab switcher:
       - `[📦 Standard Product]` (default)
       - `[🛠️ Customized Element]`
    2. Maintain state `creationMode: "standard" | "customized"`.
    3. Dynamically update modal title and badge:
       - Standard Mode: "Add Standard Product" with badge `STANDARD CATALOG PIECE`.
       - Customized Mode: "Add Customized Element" with badge `BESPOKE CUSTOM FABRICATION`.
    4. Provide quick mode switching without losing entered drawing files or dimension values.
    5. Pass `creationMode` to the saved item inputs (`item.inputs["creationMode"] = creationMode`, `item.inputs["isCustom"] = creationMode === "customized" ? 1 : 0`).
    
    AVOID: Creating separate modals or forcing page navigation.
    USE: In-modal dual-mode tab switcher for unified UX.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    Modal header contains tab switcher between Standard Product and Customized Element, switching updates titles and badges seamlessly.
  </done>
</task>

<task type="auto">
  <name>Element-First Wizard Step (Ask Element Type First)</name>
  <files>
    src/components/configurator/add-standard-product-modal.tsx
  </files>
  <action>
    Restructure wizard tabs in `AddStandardProductModal`:
    1. Tabs sequence:
       - `1. Element Type` (Default active tab on open)
       - `2. Upload Drawing & Metadata`
       - `3. Dimensions & Customization`
       - `4. Bar Bending Schedule (BBS)`
    2. Step 1 UI (`activeTab === "element_type"`):
       - Present an interactive visual card grid for element selection:
         **For Compound Wall (`productKey === "wall"`):**
         - 🏛️ **Column / Posts:** Precast H-Column, PT Precast Column, Corner Column
         - 🧱 **Footing / Pocket Base:** Stepped Pocket Footing, Drop-in Socket Base Pad
         - 🛡️ **Retaining Wall:** Earth Retaining Wall Unit (with weepholes), Heavy L-Shape Retaining
         - 🔲 **Hollow Core Slab / Wall Panel:** Prestressed HCS Panel, Solid Wall Slab (PW-01 / PW-02)
         - 🧢 **Wall Coping Beam:** Precast Coping Cap Beam with dual underside drip grooves
         **For Drainage System (`productKey === "drain"`):**
         - 🥣 **U-Drain Channel Section:** Monolithic U-Drain waterway trough
         - 🔲 **Drain Cover Slab:** Heavy Duty (IRC Class AA) & Light Duty Precast Cover Slabs
         - 🕳️ **Collection Pit / Drop Sump:** Catchment chamber with drop collection pit
         - 📦 **Box Culvert:** 4-sided monolithic box culvert cell for stormwater crossings
    3. Selecting an element type card:
       - Visually highlights the selected card with an active border, checkmark, and theme glow.
       - Pre-populates recommended product title, drawing mark prefix, parametric dimensions, and element-specific BBS template.
       - Displays "Next: Upload Drawing & Metadata →" button to proceed to Step 2.
    
    AVOID: Forcing users to fill drawing info before knowing what element type is being created.
    USE: Visual element cards as the first step for instant clarity.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    Opening the modal immediately presents Element Type selection as Step 1 with visual cards for all Wall and Drain element types.
  </done>
</task>

<task type="auto">
  <name>Customized Engineering Controls, Persistence & 3D Integration</name>
  <files>
    src/components/configurator/add-standard-product-modal.tsx
    src/components/configurator/standard-products-view.tsx
    src/lib/customized-db.ts
  </files>
  <action>
    1. In Step 3 (Dimensions & Specs):
       - When `creationMode === "customized"`, render an expandable **Bespoke Engineering & Customization** panel:
         - **Pipe Sleeve Blockouts:** Diameter selection (None, 50mm, 75mm, 100mm, 150mm), Face (Left Wall, Right Wall, Bottom Invert, Top Sleeve), X-offset and Z-height.
         - **Site Cut / Angle Adaptation:** Cut type (Square 90°, 45° Miter Cut, Skew Angle Cut, Corner Notch), cut angle ($^\circ$).
         - **Custom Inserts & Hardware:** Lifting sockets, starter dowels, PT strand anchorages.
    2. In `handleSaveAndOpen`:
       - Explicitly store `elementType` in `item.inputs["elementType"]`.
       - Store `creationMode` ("standard" | "customized"), `isCustom: creationMode === "customized"`.
       - Store blockout and site cut parameters in `item.inputs`.
       - Save into `customized-db` and `product-library`.
    3. In `StandardProductsView`:
       - Verify newly created elements appear immediately under their corresponding element category filters (`column`, `footing`, `retaining`, `hollow_core`, `coping`; or `channel`, `cover`, `pit`, `culvert`).
       - Support opening standard and customized elements in the 3D tool editor.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    Customized elements store bespoke parameters, categorize under their element types in the library, and open in the 3D visualizer.
  </done>
</task>

## Must-Haves
After all tasks complete, verify:
- [ ] Opening "Add Standard Product" asks for the **Element Type first** (Step 1) with visual cards.
- [ ] Modal header includes a dual-mode tab switcher between **Standard Product** and **Customized Element**.
- [ ] Selecting an Element Type adapts the form, dimensions, element mark, and BBS template.
- [ ] In Customized Element mode, custom blockouts and site cut options are configurable.
- [ ] Saving immediately registers the product under its element type category and opens in 3D Editor.
- [ ] `npx tsc --noEmit` exits with code 0.

## Success Criteria
- [ ] All tasks verified passing
- [ ] Must-haves confirmed
- [ ] No regressions in existing drawings or 3D visualizer
