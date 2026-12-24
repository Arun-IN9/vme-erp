---
phase: 8
plan: 1
wave: 1
gap_closure: false
---

# Plan 8.1: Stepped Elevation & 3D View Clean-up, Dynamic Height Auto-Fit, Streamlined Navigation, and Full View Mode

## Objective
Address the 4 specific Stepped Elevation requirements:
1. **Hide Summary Metric Cards** (`BOUNDARY RUN`, `BAYS / POSTS`, `SLABS & PIECES`, `CONCRETE VOLUME`, `REINFORCEMENT`, `TOTAL WEIGHT`) on both the **Stepped Elevation** tab and the **3D Model** tab to provide an uncluttered studio layout.
2. **Dynamic Auto-Fitting on X & Y:** Ensure steep, stepped, or sloped elevations (including down-to-up and up-to-down transitions) are 100% visible and centered dynamically without cutting off panels, pads, or step callouts at the top/bottom.
3. **Streamline Side Navigation:**
   - Remove the redundant separate header row that displays `"Prev Side Side X (P-0xx → P-0yy) (...) Next Side"`, leaving only the direct side selection pills.
   - Replace `< Left` and `Right >` panning buttons in the main toolbar with `< Prev Side` and `Next Side >` (or `< Prev Bay` and `Next Bay >` in single-bay mode).
4. **Full View / Full Screen Mode:** Provide a Full View option for Stepped Elevation (mirroring 3D Model full screen) with keyboard shortcut support (Escape to exit) and responsive SVG viewport expansion.

## Context
Load these files for context:
- `src/routes/configurator.tsx`
- `src/components/configurator/site-run-planner.tsx`

## Tasks

<task type="auto">
  <name>Task 1: Hide KPI Metric Cards on Stepped Elevation & 3D Model Tabs</name>
  <files>
    src/routes/configurator.tsx
  </files>
  <action>
    In `src/routes/configurator.tsx`:
    - Update the condition rendering the top KPI metric card strip (`r.summary.map...`):
      Change `{tab !== "customized" && tab !== "preview3d" && (` to:
      `{tab !== "customized" && tab !== "preview3d" && tab !== "elevation" && tab !== "visualizer" && (`
    - Verify that when switching to "3. Stepped Elevation" or "4. 3D Model", the KPI cards are hidden, providing maximum vertical canvas space.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    Metric cards (Boundary run, bays/posts, pieces, concrete, steel, weight) are hidden on Stepped Elevation and 3D Model tabs.
  </done>
</task>

<task type="auto">
  <name>Task 2: Dynamic Stepped Elevation Auto-Fitting (X & Y Bounds)</name>
  <files>
    src/components/configurator/site-run-planner.tsx
  </files>
  <action>
    In `src/components/configurator/site-run-planner.tsx`:
    - Refactor `handleFitElevView()`:
      1. Calculate horizontal bounds (`minX`, `maxX`) across all displayed bays.
      2. Calculate vertical bounds (`minY`, `maxY`) across all displayed bays considering ground delta (`195 - Math.round(b.groundDeltaMm / 10)`), wall height (top at `groundY - 145`), and foundation pads (bottom at `groundY + 110`).
      3. Compute dual scaling: `scaleX = (containerW - 80) / (maxX - minX)` and `scaleY = (containerH - 80) / (maxY - minY)`.
      4. Use `fitScale = Math.min(1.4, Math.max(0.25, Math.min(scaleX, scaleY)))`.
      5. Compute centering pans:
         `targetPanX = containerW / 2 - ((minX + maxX) / 2) * fitScale`
         `targetPanY = containerH / 2 - ((minY + maxY) / 2) * fitScale`
      6. Set both `elevZoom` and `elevPan` with calculated X and Y offsets.
    - Increase default container height from cramped 360px to responsive `h-[460px] lg:h-[500px]` (or `h-[calc(100vh-14rem)]`) to give steep runs ample vertical room.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    Stepped elevations with down-to-up or up-to-down slopes dynamically fit both horizontally and vertically without clipping.
  </done>
</task>

<task type="auto">
  <name>Task 3: Streamline Side Navigation (Prev/Next Side in Toolbar, Remove Redundant Line)</name>
  <files>
    src/components/configurator/site-run-planner.tsx
  </files>
  <action>
    In `src/components/configurator/site-run-planner.tsx`:
    - In the top toolbar, replace the `< Left` and `Right >` buttons with contextual `< Prev Side` and `Next Side >` buttons (or `< Prev Bay` / `Next Bay >` in single-bay mode).
    - Remove the redundant separate line above the side pills (`< Prev Side  3 Side 3 (P-027 → P-036) (...) Next Side >`).
    - Keep only the clean, scrollable horizontal side quick selector pills (`Side 1 (...)`, `Side 2 (...)`, etc.).
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    Redundant side detail line is removed; toolbar provides direct Prev/Next Side buttons; side pills row is compact and uncluttered.
  </done>
</task>

<task type="auto">
  <name>Task 4: Full View Option for Stepped Elevation</name>
  <files>
    src/components/configurator/site-run-planner.tsx
  </files>
  <action>
    In `src/components/configurator/site-run-planner.tsx`:
    - Add `isElevFullScreen` state (boolean).
    - Add a "Full View" / "Exit Full View" button in the Stepped Elevation header with `Maximize2` / `Minimize2` icons.
    - When `isElevFullScreen` is true:
      - Render full-screen overlay/modal (`fixed inset-0 z-50 bg-background flex flex-col p-3`) with dedicated header, side pills, and full-height SVG canvas.
      - Add keydown listener for `Escape` to close full view.
      - Automatically trigger `handleFitElevView()` on full view toggle to fit the expanded canvas.
  </action>
  <verify>
    npx tsc --noEmit
  </verify>
  <done>
    Stepped elevation has a dedicated Full View button that expands to full screen with ESC key support and auto-fitting.
  </done>
</task>

## Must-Haves
- [ ] Metric cards strip hidden on Stepped Elevation and 3D Model tabs.
- [ ] Stepped elevation dynamically computes Y bounds so down-to-up slopes are fully visible.
- [ ] Redundant side title/prev/next line removed; Prev/Next buttons placed in toolbar.
- [ ] Stepped elevation features Full View option with maximize/minimize.
- [ ] `npx tsc --noEmit` exits with code 0.
- [ ] NO automatic git commits.
