# Phase 9: 3D Model Dynamism, Multi-Select Batch Dimension Editor & Studio Card Removal

## Goal
1. **Remove Image 2 Portion Completely**: Remove the bay sequencer track ribbon (`BAYS: 76 · TURNS: 10`), scrollable bay cards list, and the manual slab stack / piece dimension editor pane from `WallBuilder` (`src/components/wall-builder.tsx`), keeping the workspace clean and focused on the 3D model and catalog.
2. **Make 3D Model Dynamic & Fix Side Collapse**: Fix coordinate trajectory and geometry in `wall.ts` where wall segments at corners or ground delta steps collapse or fold, and upgrade `model-view.tsx` with dynamic 360° free orbit, standard mouse wheel zoom (without needing Ctrl), right-click / middle-click panning, dynamic model centroid pivot, and instant preset view buttons (Top, Front, Back, Left, Right, Iso, Fit).
3. **3D Multi-Selection & Simultaneous Batch Dimension Update**: Implement multi-selection in 3D (via Multi-Select mode toggle or Shift+Click), display a live list of selected items, and allow simultaneous batch dimension updates (Height, Thickness, Width, Concrete Grade) across all selected pieces at once.

---

## Task Breakdown

### Task 1: Remove Image 2 Portion Completely from WallBuilder
- **Target Files:**
  - `src/components/wall-builder.tsx`
  - `src/routes/configurator.tsx`
- **Actions:**
  - In `src/components/wall-builder.tsx`:
    - Remove the middle/right column containing:
      - Track Ribbon (`BAYS: {bays.length} · TURNS: {totalAngleTurns}`)
      - Scrollable Bay Cards List (`Bay 1 (7.00m)`, `Bay 2...`)
      - Bottom Bay Stack Inspector (`Manual Slab Stack`, `Angle & Ground`, `Footing & Post`, Quick Templates, Piece Cards with `W`, `H`, `T` inputs)
    - Retain and streamline the Product Catalog palette (Standard Library & Custom items with category filtering and "+ Fit" actions) as a clean collapsible or fixed sidebar.
  - In `src/routes/configurator.tsx`:
    - Adjust layout for `wallLayout === "split"` and `"3d"` so the 3D visualizer expands smoothly and uses the full available space without visual clutter.

### Task 2: Fix 3D Model Coordinate Collapse & Make 3D Model Dynamic
- **Target Files:**
  - `src/lib/products/wall.ts`
  - `src/components/model-view.tsx`
  - `src/components/configurator/model-view.tsx`
- **Actions:**
  - In `src/lib/products/wall.ts`:
    - Fix corner column and panel trajectory geometry: ensure corner angle turns apply to the junction vertex and bisector normal so bays never fold backwards or collapse into negative boxes.
    - Clamp ground delta steps and column height calculations to avoid exaggerated vertical post drop-downs on sloped ground.
    - Ensure `orientedBox` handles all angle orientations without vertex order inversion.
  - In `src/components/model-view.tsx`:
    - **Free 360° Orbit**: Remove the restrictive `el` clamp (allow -89° to +89° or smooth wrapping) and eliminate orbit drift by anchoring rotation directly to the dynamic 3D bounding box center.
    - **Natural Mouse / Touch Controls**:
      - Normal mouse wheel zooms in/out directly (no `Ctrl` or `Meta` required).
      - Left-click drag orbits freely around the model centroid.
      - Right-click drag or middle-click drag (and Shift+Left-drag) pans smoothly in 2D screen space.
    - **Preset Views & Quick Framing**:
      - Add viewport navigation buttons: `Isometric`, `Top`, `Front`, `Back`, `Left`, `Right`, and `Fit View` (`⛶`).
      - Double-clicking any element centers and frames the camera on that element.

### Task 3: 3D Multi-Selection & Simultaneous Batch Dimension Editing
- **Target Files:**
  - `src/components/model-view.tsx`
  - `src/components/configurator/model-view.tsx`
- **Actions:**
  - **Multi-Select State**:
    - Add `isMultiSelectMode` toggle button in the 3D toolbar.
    - Support clicking elements to add/remove them from selection (or Shift+Click in standard mode).
    - Render a prominent highlight glow / outline on all selected 3D pieces.
  - **Selected Items List Panel**:
    - Display an interactive floating or docked panel: **"Selected Elements ({count})"**.
    - Show cards/chips for each selected piece with its mark/bay and type.
    - Include "Select All Slabs", "Select All Posts", "Deselect All" quick buttons.
  - **Simultaneous Batch Dimension Update**:
    - Expose shared dimension inputs in the batch editor:
      - Height (H) [mm]
      - Thickness (T) [mm]
      - Width / Length (L) [mm]
      - Concrete Grade (M25, M30, M35, M40, etc.)
    - When the user applies changes, batch-update all selected pieces in `inputs.baysConfig` simultaneously and trigger live re-render.
    - Provide clear toast feedback indicating the number of pieces updated.

---

## Verification Plan

### Automated Checks
- `npx tsc --noEmit` must pass with exit code 0.

### Manual Verification
1. Open tab `4. 3D Model`:
   - Verify Image 2 portion (bay cards list, manual slab stack editor) is completely removed.
   - Verify product catalog is clean and the 3D viewer has full space.
2. 3D Navigation & Dynamism:
   - Orbit 360° freely around the entire 76-bay wall compound.
   - Zoom with mouse wheel smoothly.
   - Click view presets (Top, Front, Iso, Side) to verify smooth orientation change.
   - Check the right side of the model to verify no collapsed or folding walls.
3. Multi-Selection & Batch Dimension Update:
   - Click `Multi-Select` button or Shift+Click multiple wall panels.
   - Verify selected pieces appear in the "Selected Elements" list.
   - Change Height to `1500mm` and Thickness to `150mm` in the batch editor.
   - Verify all selected pieces update simultaneously in 3D and in the configuration.
