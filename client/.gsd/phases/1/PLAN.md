---
phase: 1
plan: 1
wave: 1
gap_closure: false
---

# Plan 1.1: Precast Wall Mould Drawing 1:1 Client Sheet Parity

## Objective
Refine and align the precast wall panel mould drawing component (`PW01MouldDrawing.tsx`) and vector rendering engine (`sheets.ts`) to achieve 100% visual and engineering fidelity with the client's original shop drawings (`media_1791552570218.png` and `media_1791552591144.png`), including exact 5-view placement, 6-tier dimension strings with true extension witness lines and 45° architectural slashes, section cut callouts, detail 3 bubble, solid black table headers, and consultant title block.

## Context
Load these files for context:
- .gsd/SPEC.md
- .gsd/ROADMAP.md
- src/components/drawings/PW01MouldDrawing.tsx
- src/lib/sheets.ts
- src/components/configurator/drawing-sheets.tsx

## Tasks

<task type="auto">
  <name>Align PW01MouldDrawing SVG CAD layout, witness lines, callouts and schedules</name>
  <files>
    src/components/drawings/PW01MouldDrawing.tsx
  </files>
  <action>
    Review client reference drawings (media_1791552570218.png and media_1791552591144.png) and update PrecastPanelMouldDrawing in PW01MouldDrawing.tsx:
    1. Ensure all 6 top dimension tiers on View A (Elevation) have dashed/thin witness lines extending from the element boundary to the dimension line, terminated with 45° architectural slash markers:
       - Tier 1: LENGTH (2750)
       - Tier 2: GEOMETRY (125 | 2500 | 125)
       - Tier 3: RECESS (25 25 | 75 | 2500 | 75 | 25 25)
       - Tier 4: N1/N4 (570 | 1610 | 570)
       - Tier 5: N2 (63 | 2625 | 63)
       - Tier 6: CORBEL (125 | 2500 | 125)
    2. Ensure left vertical dimension tiers match:
       - Overall 3150
       - Corbel/Mid/Toe breakdown (660 | 1760 | 730)
       - PT duct vertical spacing chain (264, 6x 325, 296, 60, 35) with 75mm offset markers
       - Left auxiliary chain (300, 400x5, etc.)
    3. Ensure bottom starter dowel chain matches:
       - 125 | 50 | 733 | 50 | 733 | 50 | 733 | 50 | 125
       - Dowel projection 495 (with 105 and 485 breakdown)
       - Labels: T10@100C/C, T10-U BAR N5
    4. Callouts & section cut symbols:
       - Section cut 1 on top-right of Elevation (circle 1 with arrow pointing right)
       - Section cut 2 on bottom-left of Elevation (circle 2 with arrow pointing down)
       - Detail 3 bubble (dashed circle with callout leader) on the stepped rebate notch
    5. View 1 (Vertical Section 1:30):
       - Wall 125mm + Corbel 175mm (300mm total top width)
       - Top stepped rebate (50mm x 150mm x 200mm)
       - Projecting starter dowel with 90° hook, dimensions 55, 35 35, callout N5
       - Dimensions: 125 LENGTH, 125 RECESS, 63 63 N1/N4, 175 125 CORBEL, vertical 3150, 660, 1760, 730, bar level 3035
    6. View 2 (Horizontal Section 1:30):
       - Clear corbel shelf 2500, end returns 125, rebate notch callout 3 PW-01(M)
       - Dimensions: 2750, 2500, 2625, 2500; left 125, 125, 275, 150, 175, 125; dowels 220, 995, 995, 220, label K -(2)-T20
    7. View 3 (Notch Detail 1:10):
       - Stepped notch polygon with dimensions 50 50, 10
    8. View 4 (3D View):
       - Axonometric 3D projection showing corbel step, PT duct side pockets, starter dowels, and lifting loops
    9. Tables & Title block:
       - 4 fabrication tables with solid black header bands and crisp white text
       - Complete title strip with VME Precast Products & ES Structural Consultant info and revision schedule

    AVOID: Hardcoding values that break when switching tank capacities; preserve parametric computation from sheet and r.
    USE: Exact SVG coordinate scaling and clean stroke classes.
  </action>
  <verify>
    Check visual rendering in browser and verify type checking with npx tsc --noEmit
  </verify>
  <done>
    On-screen drawing visually matches media_1791552570218.png and media_1791552591144.png with 0 TypeScript errors.
  </done>
</task>

<task type="auto">
  <name>Synchronize vector PDF and DXF engines in sheets.ts</name>
  <files>
    src/lib/sheets.ts
  </files>
  <action>
    Update pw01MouldGeometry and customRender in src/lib/sheets.ts to ensure complete parity with PW01MouldDrawing.tsx:
    1. Ensure customRender draws all 6 top dimension chains, witness lines, 45° slashes, section cut arrows (1 & 2), detail bubble (3), and complete left/bottom dimension chains.
    2. Ensure solid black table headers with white text are rendered for all 4 tables in the vector PDF stream.
    3. Ensure DXF ENTITIES output includes all matching line and text entities for AutoCAD export.
  </action>
  <verify>
    Run npx tsc --noEmit to ensure zero type errors.
  </verify>
  <done>
    Vector PDF and DXF generation outputs complete, styled CAD drawings matching the on-screen sheet.
  </done>
</task>

## Must-Haves
After all tasks complete, verify:
- [ ] Interactive on-screen drawing matches client reference template.
- [ ] Export PDF (Sheet) and Export PDF (All) output identical high-resolution drawings with solid black headers and all annotations.
- [ ] Switching between tank sizes and panels updates dimensions dynamically.
- [ ] npx tsc --noEmit passes cleanly.

## Success Criteria
- [ ] All tasks verified passing
- [ ] 0 TypeScript compilation errors
