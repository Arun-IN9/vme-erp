import * as THREE from "three";
import { TankParameters } from "./types";

/**
 * Creates the concrete hollow wall (extruded rectangular ring profile)
 */
export function createWallGeometry(params: TankParameters): THREE.ExtrudeGeometry {
  const { length: tankL, width: tankW, height, wallThickness } = params;
  const tWallM = wallThickness / 1000;
  
  const halfL_outer = tankL / 2 + tWallM;
  const halfW_outer = tankW / 2 + tWallM;
  
  const halfL_inner = tankL / 2;
  const halfW_inner = tankW / 2;

  // Create ring shape (outer rectangle with an inner rectangle hole)
  const shape = new THREE.Shape();
  shape.moveTo(-halfL_outer, -halfW_outer);
  shape.lineTo(halfL_outer, -halfW_outer);
  shape.lineTo(halfL_outer, halfW_outer);
  shape.lineTo(-halfL_outer, halfW_outer);
  shape.closePath();

  const holePath = new THREE.Path();
  holePath.moveTo(-halfL_inner, -halfW_inner);
  holePath.lineTo(-halfL_inner, halfW_inner);
  holePath.lineTo(halfL_inner, halfW_inner);
  holePath.lineTo(halfL_inner, -halfW_inner);
  holePath.closePath();
  shape.holes.push(holePath);

  const extrudeSettings = {
    depth: height,
    bevelEnabled: false,
    steps: 1,
    curveSegments: 1,
  };

  const geometry = new THREE.ExtrudeGeometry(shape, extrudeSettings);
  // Align it vertically (pointing upwards along positive Y axis)
  geometry.rotateX(-Math.PI / 2);
  
  return geometry;
}

/**
 * Creates the base slab geometry (rectangular box)
 */
export function createBaseGeometry(params: TankParameters): THREE.BoxGeometry {
  const { length: tankL, width: tankW, wallThickness, baseThickness } = params;
  const tWallM = wallThickness / 1000;
  const baseSlabProjection = 0.2; // 200mm slab projection
  
  const baseL = tankL + 2 * tWallM + 2 * baseSlabProjection;
  const baseW = tankW + 2 * tWallM + 2 * baseSlabProjection;
  const baseHeight = baseThickness / 1000;

  const geometry = new THREE.BoxGeometry(baseL, baseHeight, baseW);
  // Translate so the top of base slab sits exactly at y = 0
  geometry.translate(0, -baseHeight / 2, 0);
  
  return geometry;
}

/**
 * Creates the flat roof slab geometry with a corner square manhole cutout
 */
export function createRoofGeometry(params: TankParameters): THREE.BufferGeometry | null {
  const { length: tankL, width: tankW, wallThickness, manholeSize, height, roofType, concreteCover } = params;
  if (roofType !== "flat") return null;

  const tWallM = wallThickness / 1000;
  const mSizeM = manholeSize / 1000;
  const coverM = concreteCover / 1000;

  const halfL_outer = tankL / 2 + tWallM;
  const halfW_outer = tankW / 2 + tWallM;
  const halfM = mSizeM / 2;

  // Create shape (outer rectangle)
  const shape = new THREE.Shape();
  shape.moveTo(-halfL_outer, -halfW_outer);
  shape.lineTo(halfL_outer, -halfW_outer);
  shape.lineTo(halfL_outer, halfW_outer);
  shape.lineTo(-halfL_outer, halfW_outer);
  shape.closePath();

  // Position the manhole cutout in the top-right corner of the roof (with standard structural clearance)
  const mX = halfL_outer - halfM - coverM - 0.15;
  const mZ = halfW_outer - halfM - coverM - 0.15;

  const holePath = new THREE.Path();
  holePath.moveTo(mX - halfM, mZ - halfM);
  holePath.lineTo(mX - halfM, mZ + halfM);
  holePath.lineTo(mX + halfM, mZ + halfM);
  holePath.lineTo(mX + halfM, mZ - halfM);
  holePath.closePath();
  shape.holes.push(holePath);

  const roofThickness = params.roofThickness / 1000;
  const extrudeSettings = {
    depth: roofThickness,
    bevelEnabled: false,
    steps: 1,
    curveSegments: 1,
  };

  const geometry = new THREE.ExtrudeGeometry(shape, extrudeSettings);
  // Align it vertically and translate to sit at the top of the wall
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(0, height, 0);
  
  return geometry;
}

/**
 * Returned empty list because user requested no inlet/outlet nozzles rendered in the 3D model
 */
export function createNozzleGeometries(params: TankParameters): THREE.BufferGeometry[] {
  return [];
}
