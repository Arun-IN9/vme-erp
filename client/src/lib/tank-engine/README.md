# Parametric Tank Configurator Engine - Developer Guide

This directory contains a standalone, client-side, zero-dependency mathematical and 3D rendering engine for parametric RCC storage tanks. It replaces Revit as the estimation and visualization runtime inside the ERP.

---

## Directory Structure

```
tank-engine/
├── types.ts              # Interface contracts for params, BBS, BOQ, and Rates
├── geometry.ts           # Procedural WebGL geometry definitions (ThreeJS)
├── rebar.ts              # Mathematical engine for rebar counts, spacing, and BBS
├── boq.ts                # Takeoff calculations for concrete, formwork, steel, and excavation
├── pricing.ts            # Cost estimates matching BOQ quantities to the Rate Card
└── components/
    ├── TankViewer.tsx    # WebGL visualizer (InstancedMesh, OrbitControls, clipping planes)
    └── TankConfigurator.tsx  # User control panels, presets, and Quotation manager
```

---

## Extending the Engine to New Tank "Types"

The architecture is fully decoupled, making it easy to add new geometric variations (such as Rectangular Tanks, Double Compartment Tanks, or Bolted Steel Silos). 

To add a new tank type (e.g., **Rectangular Tank**):

### Step 1: Extend parameter types in `types.ts`
Add parameters specific to the new shape to the `TankParameters` interface:
```typescript
export interface TankParameters {
  // Common params...
  shapeType: "cylindrical" | "rectangular";
  length?: number; // meters (for rectangular)
  width?: number;  // meters (for rectangular)
}
```

### Step 2: Implement shape geometry branch in `geometry.ts`
Modify the procedural mesh constructors to generate box shapes when `shapeType === "rectangular"`:
```typescript
export function createWallGeometry(params: TankParameters): THREE.BufferGeometry {
  if (params.shapeType === "rectangular") {
    // 1. Create a 2D rectangular profile with thickness
    const shape = new THREE.Shape();
    const l = params.length!;
    const w = params.width!;
    const t = params.wallThickness / 1000;
    
    // Draw outer rectangle box
    shape.moveTo(-l/2 - t, -w/2 - t);
    shape.lineTo(l/2 + t, -w/2 - t);
    shape.lineTo(l/2 + t, w/2 + t);
    shape.lineTo(-l/2 - t, w/2 + t);
    
    // Create inner cavity hole
    const hole = new THREE.Path();
    hole.moveTo(-l/2, -w/2);
    hole.lineTo(-l/2, w/2);
    hole.lineTo(l/2, w/2);
    hole.lineTo(l/2, -w/2);
    shape.holes.push(hole);

    // 2. Extrude along vertical height
    const extrudeSettings = { depth: params.height, bevelEnabled: false, curveSegments: 1 };
    const geometry = new THREE.ExtrudeGeometry(shape, extrudeSettings);
    geometry.rotateX(-Math.PI / 2);
    return geometry;
  }
  
  // Existing cylindrical logic...
}
```

### Step 3: Implement rebar logic in `rebar.ts`
Modify `calculateBBS` to compute rectangular rebar distribution (straight vertical/horizontal mesh grids on four walls instead of circular radial layout and loops):
```typescript
export function calculateBBS(params: TankParameters): BBSItem[] {
  if (params.shapeType === "rectangular") {
    // Calculate wall perimeters, vertical reinforcement bars per face,
    // and horizontal straight bars with standard 90-degree corner L-hooks.
    // ...
    return rectangularBbsList;
  }
  // ...
}
```

### Step 4: Implement quantities calculation in `boq.ts`
Update `calculateBOQ` to handle surface area and volume math for rectangular boxes:
```typescript
const wallConcrete = ((length * width) - ((length - 2*tWall) * (width - 2*tWall))) * height;
```

---

## Performance Considerations

1. **Geometry Reuse:** Dispose of geometries and materials on unmount or on input change to prevent WebGL context memory leaks.
2. **Instanced Rendering:** To support smooth 60fps renders on average laptops, do NOT compile individual meshes for rebar elements. Always use `THREE.InstancedMesh` and update their transform matrices using coordinates arrays.
