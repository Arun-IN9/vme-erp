---
phase: 3
plan: 1
wave: 1
---

# Plan 3.1: Production Drafting Parity — Wall Cut Edges, Extension Witness Lines & Corbel/Dowel Markings

## Objective
Enable precast draftspersons and production engineers to immediately identify every dimension mark on the physical wall panel by adding exact cut edges, 4 corbel column pockets (200mm wide), central 750mm column recess, vertical/horizontal extension witness lines linking dimension strings to wall features, and split starter dowel groups matching `PW-02(M).pdf` / `pw02m_reference.png` 1:1.

## Context
- `pw02m_reference.png` (Client Original Reference Drawing)
- `pw02m_text.json` (Exact PDF Coordinate and Text Mapping)
- `src/components/drawings/PW01MouldDrawing.tsx`
- `src/components/drawing-sheets.tsx`

## Tasks

<task type="auto">
  <name>Task 1: Render Physical Cut Edges, 4 Corbel Pockets & 750mm Column Recess on Wall Face</name>
  <files>src/components/drawings/PW01MouldDrawing.tsx</files>
  <action>
    On the main Elevation wall panel in `PrecastLongWallMouldSvg`:
    1. Draw solid black notch/cut-edge blocks at top-left (0 to 50mm) and top-right (5650 to 5700mm) corners.
    2. Render the 4 physical column pocket cutouts (200mm wide each) dropping into the corbel:
       - Pocket 1 at X = 511 to 711 mm (width 200 mm)
       - Pocket 2 at X = 2160 to 2360 mm (width 200 mm)
       - Pocket 3 at X = 3339 to 3539 mm (width 200 mm)
       - Pocket 4 at X = 4989 to 5189 mm (width 200 mm)
       matching Tier 8 dimensions: 511 | 200 | 1449 | 200 | 979 | 200 | 1450 | 200 | 511.
    3. Render the central 750mm column recess (X = 2475 to 3225 mm) with vertical rebate lines and central diamond/recess hatch at the base.
    4. Render the 4 erection sleeve / lifting anchor insert boxes (`N1`/`N4`) along the top edge at X = 610, 2260, 3440, 5090 mm.
  </action>
  <verify>npx tsc --noEmit</verify>
  <done>All 4 corbel pockets, 50mm corner cut edges, central 750mm column recess, and sleeve inserts are distinctly visible on the physical wall face.</done>
</task>

<task type="auto">
  <name>Task 2: Add Vertical & Horizontal Extension Witness Lines Linking Dimensions to Wall Features</name>
  <files>src/components/drawings/PW01MouldDrawing.tsx</files>
  <action>
    Add CAD extension witness lines (thin lines with architectural slashes) so draftspersons can trace dimensions directly to the physical marks on the wall:
    1. Vertical witness lines extending from Tier 1 (5700) down to the outer left and right wall edges.
    2. Vertical witness lines extending from Tier 2 (1020 | 1435 | 790 | 1435 | 1020) down to corbel end returns and step lines.
    3. Vertical witness lines extending from Tier 3 (610 | 1650 | 1180 | 1650 | 610) down to the erection sleeve insert boxes.
    4. Vertical witness lines extending from Tier 4 (2475 | 750 | 2475) down to the 750mm central column recess.
    5. Vertical witness lines extending from Tier 8 (511 | 200 | 1449 | 200 | 979 | 200 | 1450 | 200 | 511) down to the edges of all 4 corbel pockets.
    6. Horizontal witness lines extending left from elevation levels: 630 (corbel drop), 1770 (mid zone), 750 (toe), 3035 (duct level), and overall 3150.
  </action>
  <verify>npx tsc --noEmit</verify>
  <done>Every dimension tick is directly connected to its corresponding physical cut edge, corbel pocket, or recess on the wall via extension witness lines.</done>
</task>

<task type="auto">
  <name>Task 3: Split Starter Dowel Groups with Central 750mm Recess Gap & Corbel Hole Details</name>
  <files>src/components/drawings/PW01MouldDrawing.tsx</files>
  <action>
    1. Split the bottom starter dowels into two distinct groups matching the client drawing:
       - Left dowel group: X = 50 to 2475 mm (width 2425 mm) with bars spaced at 100mm c/c.
       - Center gap: X = 2475 to 3225 mm (width 750 mm) with NO dowels, showing the central base notch block.
       - Right dowel group: X = 3225 to 5650 mm (width 2425 mm) with bars spaced at 100mm c/c.
       - Align dimension row: 50 | T10@100C/C | 50 | 750 | 50 | T10@100C/C | 50 with exact witness lines to the dowel group boundaries.
    2. On the corbel shelf:
       - Draw the rectangular rebate opening on the left corbel with dimension lines: 100 150 150 and 100 100.
       - Draw the circular PT duct hole on the right corbel with dimensions 250 150 and leader arrow pointing to 40Ø hole.
    3. Ensure Section 3 (Plan View) reflects the matching 4 corbel pockets, central column recess, and rebar dowel projections.
  </action>
  <verify>npx tsc --noEmit</verify>
  <done>Starter dowels show the authentic two-group layout separated by the 750mm central recess, corbel internal cutouts and holes match Image 2 exactly, and plan section reflects identical geometry.</done>
</task>

## Success Criteria
- [ ] Draftspersons can clearly identify each cut edge and mark on the wall face.
- [ ] Dimension ticks are visibly linked to wall features via vertical and horizontal witness lines.
- [ ] 4 corbel pockets (200mm), 750mm central column recess, and 50mm corner cutouts appear distinctly on the wall.
- [ ] Bottom starter dowels are split into two 2425mm groups with a central 750mm recess gap.
- [ ] TypeScript compiles cleanly with 0 errors (`npx tsc --noEmit`).
