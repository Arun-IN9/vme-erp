---
milestone: Precast Wall Mould Drawing 1:1 Client Parity
version: 1.0.0
updated: 2026-10-16T16:40:00+05:30
---

# Roadmap

> **Current Phase:** Phase 1 — Drawing Geometry, Layout & CAD Styling Parity
> **Status:** planning

## Must-Haves (from SPEC)

- [ ] Exact 5-view CAD layout matching client sheet: View A (Elevation 1:30), View 1 (Vertical Section 1:30), View 2 (Horizontal Plan Section 1:30), View 3 (Notch Detail 1:10), View 4 (3D Isometric View).
- [ ] 6-tier horizontal dimension strings with witness lines, 45° architectural slash markers, and vertical PT duct elevation chains.
- [ ] 4 fabrication schedules with solid black header bands and white typography.
- [ ] Complete title strip with VME Precast & ES Structural Consultant details and revision schedule.
- [ ] Dynamic parametric binding to active tank run across 15KL, 25KL, 30KL, 45KL tanks and all wall panels.
- [ ] Full parity between interactive SVG view, 300 DPI single-sheet PDF export, and multi-sheet vector engine (`sheetsPdf` / `sheetsDxf`).

---

## Phases

### Phase 1: Drawing Geometry, Layout & CAD Styling Parity
**Status:** 🔄 Planning / Ready
**Objective:** Align the SVG layout, extension witness lines, 45° tick marks, section cuts 1 & 2, detail 3 callout, 4 schedule tables, and title strip in `PW01MouldDrawing.tsx` to match the client's reference drawing (`media_1791552570218.png` & `media_1791552591144.png`).

**Plans:**
- [x] Plan 1.1: Refine 5-view layout, witness lines, dimension chains, callouts, and schedule table geometry.
- [x] Plan 1.2: Synchronize vector PDF engine (`sheetsPdf`) and DXF engine (`sheetsDxf`) for exact export parity.

---

### Phase 2: PW-02 & PW-04 Long Wall Mould Drawing Engine (> 40KL & Customized Tanks)
**Status:** ✅ Complete
**Objective:** Integrate the client-verified 45KL long wall mould drawing (`PW-02(M).pdf`) into the CAD engine for `PW-02` and `PW-04` panels across all tanks above 40KL and customized dimensions.
**Depends on:** Phase 1

**Plans:**
- [x] Plan 2.1: PW-02 & PW-04 Long Wall Mould Drawing Engine for Tanks > 40KL

---

### Phase 3: Production Drafting Parity — Wall Cut Edges, Extension Witness Lines & Corbel/Dowel Markings
**Status:** ✅ Complete
**Objective:** Complete visual and drafting parity with `pw02m_reference.png` by rendering physical cut edges, 4 corbel column pockets, 750mm central column recess, extension witness lines linking dimension strings to wall features, and split starter dowel groups.
**Depends on:** Phase 2

**Plans:**
- [x] Plan 3.1: Production Drafting Parity — Wall Cut Edges, Extension Witness Lines & Corbel/Dowel Markings

---

### Phase 4: Eliminate View Overlaps & Achieve 1:1 Parity with Original Client Drawing (PW-02)
**Status:** ✅ Complete
**Objective:** Eliminate view overlaps, strictly enforce 5700mm nominal panel length, replace solid black base block with diagonal cross-hatch, add internal starter dowel embedment lines, and align Section 3, 3D view, and callouts with Image 2.
**Depends on:** Phase 3

**Plans:**
- [x] Plan 4.1: Eliminate View Overlaps & Achieve 1:1 Parity with Original Client Drawing (PW-02)

---

### Phase 5: Standard Product Creator for Compound Wall & Drain (Upload Drawing, BBS & Dimensions with Live 3D Editor Integration)
**Status:** ✅ Complete
**Objective:** Add quick-action icons on Configurator page cards for Compound Wall and U-Shape Drain to open a dedicated modal where clients upload drawings (PDF/DWG/DXF/Image), specify parametric dimensions, configure BBS tables with automated steel weights, and immediately open and render the product in the 3D tool editor.
**Depends on:** Phase 4

**Plans:**
- [x] Plan 5.1: Create AddStandardProductModal with Drawing Upload, Dimensions & BBS Editor
- [x] Plan 5.2: Integrate Quick Action Icon on Configurator Page (Cards & Library Header)
- [x] Plan 5.3: Implement Direct 3D Tool Editor Loading & Rendering
- [x] Plan 5.4: Validation & TypeScript Verification

---

### Phase 6: Standard & Customized Product Creator (Element-First Selection & Dual-Mode Tab Support)
**Status:** ✅ Complete
**Objective:** Enhance the product creator modal so that it asks for the Element Type first (Column, Footing, Retaining wall, Hollow Core Slab, Coping for Wall; Channel, Cover Slab, Collection Pit, Box Culvert for Drain), provides a dual-mode tab switcher between Standard Product and Customized Element in the same modal, exposes custom blockout/miter parameters for bespoke elements, and links into the library and 3D visualizer.
**Depends on:** Phase 5

**Plans:**
- [x] Plan 6.1: Standard & Customized Product Creator (Element-First Selection & Dual-Mode Tab)

---

### Phase 7: Streamline Product Creator Modal (Clean Dropdown, Empty Inputs, Zero Mock BBS, Deduplicate Actions)
**Status:** ✅ Complete
**Objective:** Clean up `AddStandardProductModal` to show only clean element type names in the dropdown, remove verbose helper text and badges, delete the Drawing Title field, keep all dimension inputs empty by default, start BBS with 0 bars, and eliminate duplicate save buttons.
**Depends on:** Phase 6

**Plans:**
- [x] Plan 7.1: Streamline Standard Product Creator Modal (Clean Dropdown, Empty Inputs, Zero Mock BBS, Deduplicate Actions)

---

### Phase 8: Stepped Elevation & 3D Studio Enhancements (Card Cleanup, Dynamic Height Fit, Navigation & Full View)
**Status:** ✅ Complete
**Objective:** Hide summary KPI cards on Stepped Elevation and 3D Model tabs, dynamically fit down-to-up sloped elevations on both X & Y axes, streamline side navigation by moving Prev/Next to toolbar and removing redundant line, and add full view option.
**Depends on:** Phase 7

**Plans:**
- [x] Plan 8.1: Stepped Elevation & 3D View Clean-up, Dynamic Height Auto-Fit, Streamlined Navigation, and Full View Mode

---

### Phase 9: 3D Model Dynamism, Multi-Select Batch Dimension Editor & Studio Card Removal
**Status:** ✅ Complete
**Objective:** Remove the bay sequencer track and manual slab stack portion (Image 2) from WallBuilder, fix coordinate collapse and make 3D model dynamic with 360° free orbit, mouse wheel zoom, view presets, and implement 3D multi-select with list view and simultaneous batch dimension editing.
**Depends on:** Phase 8

**Plans:**
- [x] Plan 9.1: 3D Model Dynamism, Multi-Select Batch Dimension Editor & Studio Card Removal

---

### Phase 10: Standard & Custom Elements by Type, 3D Shift/Ctrl Multi-Select & Rule-Based Auto-Configurator
**Status:** ✅ Complete
**Objective:** Enable Shift/Ctrl multi-selection in the 3D model viewport, organize the Product Catalog by Precast Element Type (Footing, Column, Retaining Wall, Wall Slab, Coping) showing Standard & Custom elements side-by-side, and introduce a dedicated Rule Engine tab to subdivide wall perimeter/sides by modular bay span rules (3m or 5m slabs), select standard products, compute total element counts, finalize & regenerate the entire 3D model, and subsequently replace custom elements.
**Depends on:** Phase 9

**Plans:**
- [x] Plan 10.1: 3D Shift/Ctrl Multi-Select Fix & Product Catalog Grouped by Element Type
- [x] Plan 10.2: Rule-Based Total Elements Auto-Configurator & 3D Synchronization

---

### Phase 11: HR Module Comprehensive UI/UX Refinement & Layout Consolidation
**Status:** ✅ Complete
**Objective:** Execute all 17 UI/UX refinements across HR Dashboard, Employees, Inactive Employees, Salary Master, Sub-Contractor Hub, Attendance & Error Punches, Departments, NMR, Labour Billing, Approvals, Calendar, Payroll, and Reports.

**Plans:**
- [x] Plan 11.1: Core Dashboard & Employee Management Refinement (Items 1, 2, 3)
- [x] Plan 11.2: Salary Master & Sub-Contractor Management Refinement (Items 4, 5, 6)
- [x] Plan 11.3: Attendance & Error Punches Consolidation (Items 7, 8, 12)
- [x] Plan 11.4: Departments, NMR & Labour Billing Refinement (Items 9, 10, 11)
- [x] Plan 11.5: Approvals, Calendar, Payroll & Reports Refinement (Items 13, 14, 15, 16, 17)

---

### Phase 12: Bi-Directional 3D & Stepped Elevation Synchronization, Autosave, Live BBS/BOQ Workout & Zero-Variance Conclusion Audit
**Status:** ✅ Complete
**Objective:** Establish 100% seamless bi-directional synchronization between the 3D Model, Stepped Elevation, and 2D Plan Layout with persistent autosave on change / "Save Changes" / "Done". Eliminate data divergence, automatically recalculate BBS and BOQ workout lines in real-time below the active views, and provide an end-to-end Conclusion & Data Parity Audit report verifying zero variance across 2D, Stepped Elevation, 3D Model, BBS, and BOQ.
**Depends on:** Phase 10

**Plans:**
- [x] Plan 12.1: Bi-Directional SSOT Synchronization & Autosave between 3D Model and Stepped Elevation
- [x] Plan 12.2: Live BBS & BOQ Real-Time Calculation & Synchronized Inline Summary Workout
- [x] Plan 12.3: End-to-End Conclusion & Zero-Variance Data Parity Audit (2D, Stepped Elevation, 3D, BBS, BOQ)

---

## Progress Summary

| Phase | Status | Plans | Complete |
|-------|--------|-------|----------|
| 1 | ✅ Complete | 2/2 | 100% |
| 2 | ✅ Complete | 1/1 | 100% |
| 3 | ✅ Complete | 1/1 | 100% |
| 4 | ✅ Complete | 1/1 | 100% |
| 5 | ✅ Complete | 4/4 | 100% |
| 6 | ✅ Complete | 1/1 | 100% |
| 7 | ✅ Complete | 1/1 | 100% |
| 8 | ✅ Complete | 1/1 | 100% |
| 9 | ✅ Complete | 1/1 | 100% |
| 10 | ✅ Complete | 2/2 | 100% |
| 11 | ✅ Complete | 5/5 | 100% |
| 12 | ✅ Complete | 3/3 | 100% |

---

## Timeline

| Phase | Started | Completed | Duration |
|-------|---------|-----------|----------|
| 1 | 2026-10-11 | 2026-10-12 | — |
| 2 | 2026-10-12 | 2026-10-13 | — |
| 3 | 2026-10-13 | 2026-10-13 | — |
| 4 | 2026-10-13 | 2026-10-13 | — |
| 5 | 2026-10-13 | 2026-10-13 | — |
| 6 | 2026-10-13 | 2026-10-13 | — |
| 7 | 2026-10-13 | 2026-10-13 | 10 min |
| 8 | 2026-10-13 | 2026-10-13 | 8 min |
| 9 | 2026-10-13 | 2026-10-13 | 15 min |
| 10 | 2026-10-14 | 2026-10-14 | 20 min |
| 11 | 2026-10-15 | 2026-10-15 | — |
| 12 | 2026-10-21 | 2026-10-21 | 45 min |

