---
phase: 2
plan: 1
wave: 1
gap_closure: false
---

# Plan 2.1: PW-02 & PW-04 Long Wall Mould Drawing Engine for Tanks > 40KL

## Objective
Implement complete CAD parity for precast long wall mould drawings (`PW-02(M)` and `PW-04(M)`) based on the client's verified 45KL shop drawing (`PW-02(M).pdf`). When a user views or exports drawings for tanks above 40KL (including 45KL, 50KL, and customized tanks > 40KL), the system will render the verified 5700mm long wall mould drawing with exact 5-view layout, 5-tier dimension chains, Section 1 (1:40), Section 2 (1:40), Section 3 Plan (1:40), 107 starter dowels, 4 fabrication schedules (Volume 2.74 m³, Weight 6860.25 kg), and synchronized vector PDF/DXF export.

## Context
Load these files for context:
- .gsd/SPEC.md
- .gsd/ROADMAP.md
- .gsd/phases/2/RESEARCH.md
- src/components/drawings/PW01MouldDrawing.tsx
- src/components/drawing-sheets.tsx
- src/lib/sheets.ts
- src/lib/products/tank-drawings-registry.ts

## Tasks

<task type="auto">
  <name>Implement parametric PW-02 / PW-04 long wall mould drawing in PW01MouldDrawing.tsx</name>
  <files>
    src/components/drawings/PW01MouldDrawing.tsx
  </files>
  <action>
    Update PrecastPanelMouldDrawing in src/components/drawings/PW01MouldDrawing.tsx to detect whether the active panel is a short wall (PW-01 / PW-03) or a long wall (PW-02 / PW-04) and whether capacity is > 40KL:
    1. For Long Walls (PW-02 / PW-04):
       - Dynamic panel length: anchor to 5700 mm for 45KL (or scaled parametrically L - returns for customized tanks).
       - Visual scale: Use 1:40 scale for elevation and section views to fit the 5700mm panel cleanly within the A3 landscape viewport.
       - View A (Elevation):
         * Top Tier 1: LENGTH (5700) with 90° bend into left vertical drop (3150).
         * Top Tier 2: CORBEL (1020 | 1435 | 790 | 1435 | 1020) summing to 5700, bending into vertical zones (630 corbel drop | 1770 mid | 750 toe).
         * Top Tier 3: N1/N4 / ERECTION SLEEVE (610 | 1650 | 1180 | 1650 | 610).
         * Top Tier 4: N2 RECESS / COLUMN SLEEVE (610 | 2475 | 750 | 2475 | 610) with pocket markers.
         * Vertical PT duct chain on left edge with markers at 495, 630, 930, 1770, 3035 levels.
         * Bottom starter dowels: 107 bars of T10 @ 100 C/C across 850 | 1000 | 1000 | 1000 | 1000 | 850 spans.
       - View 1 (Section 1 - Vertical Section 1:40):
         * Wall thickness 125mm, corbel projection 175mm (300mm total top width).
         * Top rebate pocket 50 x 150 x 200 mm.
         * Starter dowel projection 495mm with 90° hook, callout N5.
         * Duct levels at 495, 630, 930, 3035 mm.
       - View 2 (Section 2 - Sleeve Section 1:40):
         * Cross-section through erection sleeve / column pocket.
       - View 3 (Section 3 - Plan Section 1:40):
         * 5700mm plan view with 1020mm returns, 3660mm corbel, 40Ø PT duct holes, rebar annotation L1 -T16 @ 150 mm.
       - View 4 (Detail 4 - Notch Detail 1:10):
         * Stepped rebate notch polygon with 50, 50, 10 mm dimensions.
       - View 5 (3D Isometric View):
         * Axonometric projection showing the 5700mm elongated wall panel with corbel nib, side duct pockets, and starter dowels.
       - 4 Fabrication Schedules:
         * Weight Schedule: Dwg.No PW-02 (or PW-04), Volume 2.74 m³, Weight 6860.25 kg.
         * Insert Schedule: N1 (RR-SA-3.0-160 count 4), N4 (RR-SA-1.4-160 count 8), N10 (40 Dia Duct count 4).
         * Typical Schedule: PW-02 (Count 1), PW-04 (Count 1) -> Total 2 units.
         * Projecting Bar Schedule: Ref.No N5, 10 mm, Count 107.
       - Title strip: Element NO: PW-02 (or PW-04), Sheet No: PW-02(M) (or PW-04(M)), Scale 1:40.
    2. Maintain full backward compatibility for short walls (PW-01 / PW-03 at 1:30 scale with 2750mm geometry).
  </action>
  <verify>
    Run npx tsc --noEmit to ensure 0 TypeScript compilation errors.
  </verify>
  <done>
    PrecastPanelMouldDrawing renders accurate 5700mm PW-02(M) / PW-04(M) drawing for tanks > 40KL matching client PDF PW-02(M).pdf.
  </done>
</task>

<task type="auto">
  <name>Wire customized tank sheet routing and synchronize vector PDF / DXF export</name>
  <files>
    src/components/drawing-sheets.tsx
    src/lib/sheets.ts
  </files>
  <action>
    1. In src/components/drawing-sheets.tsx:
       - Update isPrecastWallMould and isPW01CAD checks to support PW-02(M) and PW-04(M) when rendered in customized tanks of size above 40KL.
       - Ensure that selecting PW-02(M) or PW-04(M) in the sheet selector displays the newly enhanced long wall mould drawing.
    2. In src/lib/sheets.ts:
       - Update pw01MouldGeometry / customRender to support long walls (PW-02 / PW-04) for tanks > 40KL, drawing the 5700mm geometry, 1020/1435/790/1435/1020 corbel chain, 107 dowel bars, and solid black schedule table headers in vector PDF and DXF streams.
  </action>
  <verify>
    Run npx tsc --noEmit to verify build validity.
  </verify>
  <done>
    Customized and >40KL tanks render PW-02(M) and PW-04(M) seamlessly on-screen and export cleanly to vector PDF and DXF with zero type errors.
  </done>
</task>

## Must-Haves
After all tasks complete, verify:
- [ ] PW-02(M) and PW-04(M) render exact 5700mm client shop drawing layout for 45KL and customized tanks > 40KL.
- [ ] 4 schedule tables display 2.74 m³, 6860.25 kg, 107 starter dowels, and typical count of 2 (PW-02 & PW-04).
- [ ] Interactive on-screen SVG and exported PDF/DXF drawings are aligned.
- [ ] npx tsc --noEmit passes with 0 errors.

## Success Criteria
- [ ] All tasks pass verification
- [ ] 0 TypeScript errors
