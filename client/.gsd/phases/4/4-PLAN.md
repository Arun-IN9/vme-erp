---
phase: 4
plan: 1
wave: 1
---

# Plan 4.1: Eliminate View Overlaps & Achieve 1:1 Parity with Original Client Drawing (PW-02)

## Objective
Fix the critical layout collision in the generated drawing (Section 3's dimension strings overlapping Elevation dowels and Elevation title), strictly enforce 5700mm nominal panel length, replace solid black base block with diagonal cross-hatch (X-envelope) box, render internal starter dowel embedment lines into the wall face, correct stepped witness lines, and align Section 3 dowel loops, 3D view, and callouts with `PW-02(M).pdf` / Image 2.

## Tasks

<task type="auto">
  <name>Task 1: Eliminate Vertical View Overlap & Enforce 5700mm Nominal Length</name>
  <files>src/components/drawings/PW01MouldDrawing.tsx</files>
  <action>
    1. In `PrecastLongWallMouldSvg`:
       - Fix `L`: for PW-02 / PW-04 panels, strictly enforce `L = 5700` (so Tier 1 and Section 3 always display `5700`, not `6100`).
       - Rebalance vertical placement:
         - Elevation View: keep at Y=46.
         - Elevation bottom dowels project from Y=eh (62) to Y=72.
         - Dowel dimension rows: Row 1 at Y=75, Row 2 at Y=81.
         - Elevation Title Circle A: place cleanly at Y=92 (or eh + 28), in dedicated clear space.
         - Move Section 3 down to Y=158 (with its top dimensions at Y=-22 to -2, meaning Y=136 to Y=156, leaving clean margin below Elevation Title A and zero overlap!).
  </action>
  <verify>npx tsc --noEmit</verify>
  <done>Zero text/dimension collisions between Elevation view and Section 3; Tier 1 and Plan dimension cleanly display 5700.</done>
</task>

<task type="auto">
  <name>Task 2: Authentic Wall Face Geometry: X-Hatch Base Box & Internal Dowel Embedment</name>
  <files>src/components/drawings/PW01MouldDrawing.tsx</files>
  <action>
    1. Replace the solid black notch block at the base of the central 750mm recess with the authentic diagonal cross-hatch box:
       - Rectangle outline: `x={recessX1} y={eh - 3.5} width={recessW} height="3.5" className="cad-thick" fill="#fff"`
       - Diagonal X lines: from `(recessX1, eh-3.5)` to `(recessX2, eh)` and from `(recessX1, eh)` to `(recessX2, eh-3.5)`.
    2. Render internal starter dowel embedment lines extending 250mm upward into the wall face:
       - Left group (25 bars): vertical lines from `y = eh - 6` up to `y = eh` at 100mm c/c flanking the recess.
       - Right group (25 bars): vertical lines from `y = eh - 6` up to `y = eh` at 100mm c/c flanking the recess.
    3. Add stepped witness line routing on the upper-left of top dimension tiers matching Image 2.
  </action>
  <verify>npx tsc --noEmit</verify>
  <done>Base box has true CAD X-hatch and starter dowels show authentic internal embedment lines on the wall panel face.</done>
</task>

<task type="auto">
  <name>Task 3: Section 3 Rebar Loops, 3D Isometric View & Detail 3 Polish</name>
  <files>src/components/drawings/PW01MouldDrawing.tsx</files>
  <action>
    1. Section 3 (Plan View):
       - Group the projecting rebar dowel loops with leader callouts `L1`, `L`, `K`, `J -T16 @150 mm` and dimension `930` exactly as in Image 2.
       - Ensure Section 3 title `3 SECTION 1:40` is positioned cleanly below the loops.
    2. View 4 (3D Isometric View):
       - Refine 3D view to reflect the stepped corbel shelf, the column pockets on top, and the central recess gap at base.
    3. Notch Detail & Section Cut Indicators:
       - Polish Section 1 and Section 2 arrows on Elevation to match Image 2.
       - Polish Detail 3 callout with revision cloud.
  </action>
  <verify>npx tsc --noEmit</verify>
  <done>Section 3, 3D View, and all section callouts match Image 2 1:1 with clean typography and zero overlaps.</done>
</task>

## Success Criteria
- [ ] No dimension text or view titles overlap anywhere on the sheet.
- [ ] All length dimensions for PW-02/PW-04 display 5700 mm.
- [ ] Central 750mm recess base box has true diagonal X-hatch.
- [ ] Starter dowels show embedment lines inside the wall face.
- [ ] Section 3 rebar loop bundle, Section 1, Section 2, and 3D View match Image 2.
- [ ] TypeScript compiles cleanly with 0 errors (`npx tsc --noEmit`).
