---
phase: 7
plan: 1
wave: 1
gap_closure: false
---

# Plan 7.1: Streamline Standard Product Creator Modal (Clean Dropdown, Empty Inputs, Zero Mock BBS, Deduplicate Actions)

## Objective
Streamline and professionalize the product creation modal (`AddStandardProductModal`) based on user feedback:
1. Simplify the Element Type dropdown options to display **only the element type names** without definitions or dimensions.
2. Remove verbose helper copy, the "STANDARD CATALOG PIECE" badge, and the "Drawing Title / Sheet Description" input field.
3. Keep all dimension input fields **empty by default** (no pre-filled mock numbers) so the user enters real data, with subtle placeholders.
4. Suppress predefined/dummy size and weight metrics on the initial Element Type & Drawing tab.
5. Start BBS schedule with **zero mock rows** (empty state), allowing user to input manually or paste from Excel/CSV.
6. Remove duplicate "Save to Catalog Only" and "Save & Open in 3D Editor" action buttons inside the BBS tab body, keeping them exclusively in the modal footer.

## Context
Load these files for context:
- `src/components/configurator/add-standard-product-modal.tsx`
- `src/components/configurator/standard-products-view.tsx`
- `src/routes/configurator.tsx`

## Tasks

<task type="auto">
  <name>UI & Copy Clean-up: Dropdown, Badges, Subtitles & Removed Fields</name>
  <files>
    src/components/configurator/add-standard-product-modal.tsx
  </files>
  <action>
    1. In the Precast Element Type dropdown:
       - Show **only the element type** in each option:
         - Wall: `Column / Posts`, `Footing / Pocket Base`, `Retaining Wall`, `Hollow Core / Wall Panel`, `Wall Coping Beam`
         - Drain: `U-Drain Channel`, `Drain Cover Slab`, `Collection Pit / Sump`, `Box Culvert Cell`
       - Remove all appended descriptions, dimensions, and parenthetical notes from option labels.
    2. Remove the subtitle below the modal title ("Select element type from dropdown, upload drawing, set parametric dimensions, and generate BBS schedule.").
    3. Remove the badge ("STANDARD CATALOG PIECE" / "BESPOKE CUSTOM ELEMENT") from the modal header. Keep only the title and the clean product system pill ("Compound Wall" / "Drain System").
    4. Remove the helper text to the right of the dropdown ("Selecting auto-populates product mark, dimensions & structural BBS schedule").
    5. Remove the "Drawing Title / Sheet Description" form input field completely. Keep only Product Title, Element Mark, and Concrete Grade.
    
    AVOID: Keeping cluttering subtitles, verbose hints, or unnecessary sheet description inputs.
    USE: Clean, compact professional forms.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    Dropdown shows only clean element types, verbose subtitles and badges are removed, and Drawing Title / Sheet Description input is deleted.
  </done>
</task>

<task type="auto">
  <name>Empty Dimension Inputs by Default & Clean Tab 1 Metrics</name>
  <files>
    src/components/configurator/add-standard-product-modal.tsx
  </files>
  <action>
    1. In `Dimensions & Specs` tab:
       - Clear all pre-filled default dimension state values (initialize to empty strings or null/undefined, e.g. `wallH: number | ""` initialized to `""`).
       - Ensure inputs render empty textboxes (`value={wallH || ""}`) with helpful subtle placeholders (`placeholder="e.g. 3400"`).
       - User types in their own values; changing the element type dropdown does not overwrite or force mock numbers into the textboxes.
    2. In `Element Type & Drawing` tab:
       - Do not show predefined dimensions, concrete volume, steel weight, or piece weight numbers.
       - In modal footer, when on Tab 1 or when dimensions are not yet entered, display a clean empty state or omit the geometry metrics pill until values are actually provided.
    
    AVOID: Forcing hardcoded default dimensions that the user has to delete and replace.
    USE: Blank inputs with standard placeholder hints.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    Dimension textboxes are blank by default, and Tab 1 does not display predefined dummy metrics.
  </done>
</task>

<task type="auto">
  <name>Zero Mock BBS Rows & Deduplicate Save Buttons</name>
  <files>
    src/components/configurator/add-standard-product-modal.tsx
  </files>
  <action>
    1. BBS Schedule Initialization:
       - Initialize `bbsRows` state to empty array `[]`.
       - Remove default/mock BBS row injection when switching element types.
       - When BBS has 0 bars, render a clean empty state:
         "No rebar bars added yet. Click '+ Add Bar' to add manually or 'Paste CSV / Excel' to import schedule."
       - In tab header, show badge `0 bars` or omit badge if empty.
    2. Deduplicate Save Action Buttons:
       - In the BBS tab body (`activeTab === "bbs"`), remove the bottom duplicate buttons `Save to Catalog Only` and `Save & Open in 3D Editor`.
       - Only provide the Back button (`← Back: Dimensions`) inside the tab body, while the persistent modal footer houses the single primary `Save to Catalog Only` and `⚡ Save & Open in 3D Editor` action buttons.
    
    AVOID: Rendering duplicate save buttons in both tab content and modal footer.
    USE: Single unified action footer.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    BBS tab opens with 0 rows ready for manual or Excel entry, and Save buttons appear only once in the modal footer.
  </done>
</task>

## Must-Haves
- [ ] Dropdown options display only the clean element type name without definitions or dimensions.
- [ ] Subtitle text, "STANDARD CATALOG PIECE" badge, and "Selecting auto-populates..." hint are removed.
- [ ] "Drawing Title / Sheet Description" field is removed.
- [ ] Tab 1 does not display predefined dimensions, concrete volume, or steel weight.
- [ ] Dimension textboxes in Tab 2 are empty by default for user entry.
- [ ] BBS starts with 0 bars (no mock/dummy rebar data).
- [ ] Save buttons are not duplicated inside the BBS tab body.
- [ ] `npx tsc --noEmit` exits with code 0.

## Success Criteria
- [ ] Clean, professional modal UI matching all 7 user requests.
- [ ] No regression in saving or opening in 3D Editor.
