import { TankParameters, BBSItem, BOQQuantities } from "./types";

/**
 * Computes Bill of Quantities (BOQ) line items based on Rectangular tank parameters and BBS
 */
export function calculateBOQ(params: TankParameters, bbs: BBSItem[]): BOQQuantities {
  const {
    length: tankL,
    width: tankW,
    height,
    wallThickness,
    baseThickness,
    manholeSize,
    nozzleCount,
  } = params;

  const tWallM = wallThickness / 1000;
  const tBaseM = baseThickness / 1000;
  const mSizeM = manholeSize / 1000;
  
  // Base slab dimensions (walls + 200mm slab projection)
  const baseSlabProjection = 0.2;
  const baseL = tankL + 2 * tWallM + 2 * baseSlabProjection;
  const baseW = tankW + 2 * tWallM + 2 * baseSlabProjection;

  // 1. Concrete Volume (m3)
  // Base slab volume
  const baseConcrete = baseL * baseW * tBaseM;
  
  // Wall volume
  const outerWallArea = (tankL + 2 * tWallM) * (tankW + 2 * tWallM);
  const innerWallArea = tankL * tankW;
  const wallCrossSectionArea = outerWallArea - innerWallArea;
  const wallConcrete = wallCrossSectionArea * height;

  // Roof slab volume (standard slab with square cutout)
  let roofConcrete = 0;
  const roofThickness = params.roofThickness / 1000; 
  if (params.roofType === "flat") {
    const totalRoofArea = (tankL + 2 * tWallM) * (tankW + 2 * tWallM);
    const manholeArea = mSizeM * mSizeM;
    roofConcrete = (totalRoofArea - manholeArea) * roofThickness;
  }

  const concreteVolume = baseConcrete + wallConcrete + roofConcrete;

  // 2. Steel Rebar Weight (kg)
  const steelRebarWeight = bbs.reduce((sum, item) => sum + item.totalWeight, 0);

  // 3. Formwork Area (m2)
  const baseFormwork = 2 * (baseL + baseW) * tBaseM; // base slab vertical edges
  const wallOuterFormwork = 2 * ((tankL + 2 * tWallM) + (tankW + 2 * tWallM)) * height; // Outer wall surface
  const wallInnerFormwork = 2 * (tankL + tankW) * height; // Inner wall surface
  
  let roofFormwork = 0;
  if (params.roofType === "flat") {
    // Bottom shuttering of flat roof slab (inner width x height - manhole cutout area)
    const roofInnerCeiling = (tankL * tankW) - (mSizeM * mSizeM);
    // Vertical shuttering around square manhole sides
    const manholeEdgeFormwork = 4 * mSizeM * roofThickness;
    roofFormwork = roofInnerCeiling + manholeEdgeFormwork;
  }

  const formworkArea = baseFormwork + wallOuterFormwork + wallInnerFormwork + roofFormwork;

  // 4. Waterproofing Area (m2)
  // Waterproofing applied to internal wall face and inside base slab floor
  const internalBaseArea = tankL * tankW;
  const internalWallArea = 2 * (tankL + tankW) * height;
  const waterproofingArea = internalBaseArea + internalWallArea;

  // 5. Steel Plate & Structural Steel Weight (kg)
  // Manhole cover plate weight (approx 45kg) + nozzles (15kg each) + safety ladder (45kg)
  const manholeCoverWeight = 45;
  const nozzleUnitWeight = 15;
  const ladderWeight = 45;
  const steelPlateWeight = manholeCoverWeight + nozzleCount * nozzleUnitWeight + ladderWeight;

  // 6. Excavation Volume (m3)
  // Excavation pit length/width = base slab + 1.0 meter workspace clearance on all sides
  // Depth = base thickness + 0.3m sand / subbase bedding
  const excavationL = baseL + 1.0;
  const excavationW = baseW + 1.0;
  const excavationDepth = tBaseM + 0.3;
  const excavationVolume = excavationL * excavationW * excavationDepth;

  return {
    concreteVolume: Number(concreteVolume.toFixed(2)),
    steelRebarWeight: Number(steelRebarWeight.toFixed(2)),
    formworkArea: Number(formworkArea.toFixed(2)),
    waterproofingArea: Number(waterproofingArea.toFixed(2)),
    steelPlateWeight: Number(steelPlateWeight.toFixed(2)),
    excavationVolume: Number(excavationVolume.toFixed(2)),
  };
}
