import { TankParameters, BBSItem } from "./types";

/**
 * Calculates the unit weight of a steel rebar based on its diameter (d^2 / 162).
 */
export function getUnitWeight(diameterInMm: number): number {
  return (diameterInMm * diameterInMm) / 162;
}

/**
 * Computes the complete Bar Bending Schedule (BBS) for a parametric Rectangular tank
 */
export function calculateBBS(params: TankParameters): BBSItem[] {
  const bbs: BBSItem[] = [];

  const {
    length: tankL,
    width: tankW,
    height,
    wallThickness,
    baseThickness,
    manholeSize,
    concreteCover,
    verticalBarDia,
    verticalBarSpacing,
    hoopBarDia,
    hoopBarSpacing,
    baseMeshDia,
    baseMeshSpacing,
    ringBeamBarDia,
    ringBeamBarCount,
  } = params;

  const tWallM = wallThickness / 1000;
  const tBaseM = baseThickness / 1000;
  const coverM = concreteCover / 1000;
  const mSizeM = manholeSize / 1000;

  // Base slab dimensions (walls + 200mm slab projection)
  const baseSlabProjection = 0.2;
  const baseL = tankL + 2 * tWallM + 2 * baseSlabProjection;
  const baseW = tankW + 2 * tWallM + 2 * baseSlabProjection;

  // Anchorage / development length coefficient
  const devLengthCoef = 50;

  // ----------------------------------------------------
  // 1. VERTICAL WALL BARS (Inner & Outer Face on 4 Walls)
  // ----------------------------------------------------
  const verticalDevLength = devLengthCoef * (verticalBarDia / 1000);
  const verticalCutLength = height + verticalDevLength + 0.15; // height + slab anchorage + top hooks

  // Circumference of inner and outer vertical layers
  const innerPerimeter = 2 * (tankL + tankW);
  const outerPerimeter = 2 * (tankL + 2 * tWallM + tankW + 2 * tWallM);

  const spacingM = verticalBarSpacing / 1000;
  const innerVCount = Math.ceil(innerPerimeter / spacingM);
  const outerVCount = Math.ceil(outerPerimeter / spacingM);
  const totalVCount = innerVCount + outerVCount;

  const verticalUnitWeight = getUnitWeight(verticalBarDia);
  const totalVWeight = totalVCount * verticalCutLength * verticalUnitWeight;

  bbs.push({
    mark: "V-01",
    description: "Vertical Wall Reinforcement (Inner & Outer Face)",
    diameter: verticalBarDia,
    shape: "L-Shape Anchor Link",
    spacing: verticalBarSpacing,
    count: totalVCount,
    cuttingLength: Number(verticalCutLength.toFixed(3)),
    unitWeight: Number(verticalUnitWeight.toFixed(3)),
    totalWeight: Number(totalVWeight.toFixed(2)),
  });

  // ----------------------------------------------------
  // 2. HORIZONTAL WALL TIES (Wrapping Links)
  // ----------------------------------------------------
  const hoopLapLength = devLengthCoef * (hoopBarDia / 1000);
  const hoopSpacingM = hoopBarSpacing / 1000;
  const tieCount = Math.ceil((height - 2 * coverM) / hoopSpacingM) + 1;

  // Inner and outer loop perimeters
  const innerTieL = tankL + 2 * coverM;
  const innerTieW = tankW + 2 * coverM;
  const innerTiePerimeter = 2 * (innerTieL + innerTieW);

  const outerTieL = tankL + 2 * tWallM - 2 * coverM;
  const outerTieW = tankW + 2 * tWallM - 2 * coverM;
  const outerTiePerimeter = 2 * (outerTieL + outerTieW);

  // Hoop cutting lengths including corner laps
  const innerTieCutLength = innerTiePerimeter + hoopLapLength + 0.2; // perimeter + lap + standard hook extensions
  const outerTieCutLength = outerTiePerimeter + hoopLapLength + 0.2;

  const hoopUnitWeight = getUnitWeight(hoopBarDia);
  const innerTiesWeight = tieCount * innerTieCutLength * hoopUnitWeight;
  const outerTiesWeight = tieCount * outerTieCutLength * hoopUnitWeight;

  bbs.push({
    mark: "H-01",
    description: "Horizontal Wrapping Links (Inner Face)",
    diameter: hoopBarDia,
    shape: "Rectangular Loop Link",
    spacing: hoopBarSpacing,
    count: tieCount,
    cuttingLength: Number(innerTieCutLength.toFixed(3)),
    unitWeight: Number(hoopUnitWeight.toFixed(3)),
    totalWeight: Number(innerTiesWeight.toFixed(2)),
  });

  bbs.push({
    mark: "H-02",
    description: "Horizontal Wrapping Links (Outer Face)",
    diameter: hoopBarDia,
    shape: "Rectangular Loop Link",
    spacing: hoopBarSpacing,
    count: tieCount,
    cuttingLength: Number(outerTieCutLength.toFixed(3)),
    unitWeight: Number(hoopUnitWeight.toFixed(3)),
    totalWeight: Number(outerTiesWeight.toFixed(2)),
  });

  // ----------------------------------------------------
  // 3. BASE SLAB REINFORCEMENT (Two-way Orthogonal Grid)
  // ----------------------------------------------------
  // Orthogonal grid top & bottom layers (4 meshes total)
  const baseMeshUnitWeight = getUnitWeight(baseMeshDia);
  const meshSpacingM = baseMeshSpacing / 1000;

  // X-direction bars running along length
  const xBarLength = baseL - 2 * coverM + 2 * (12 * baseMeshDia / 1000); // length + hooks
  const xBarCountPerLayer = Math.ceil((baseW - 2 * coverM) / meshSpacingM) + 1;

  // Y-direction bars running along width
  const yBarLength = baseW - 2 * coverM + 2 * (12 * baseMeshDia / 1000);
  const yBarCountPerLayer = Math.ceil((baseL - 2 * coverM) / meshSpacingM) + 1;

  // 2 layers (Top & Bottom)
  const totalXBarCount = xBarCountPerLayer * 2;
  const totalYBarCount = yBarCountPerLayer * 2;

  const totalBaseWeight = 
    (totalXBarCount * xBarLength + totalYBarCount * yBarLength) * baseMeshUnitWeight;

  bbs.push({
    mark: "BS-01",
    description: "Base Slab - Two Way Reinforcement (Top & Bottom layer)",
    diameter: baseMeshDia,
    shape: "Straight with Hooks",
    spacing: baseMeshSpacing,
    count: totalXBarCount + totalYBarCount,
    cuttingLength: Number(((xBarLength + yBarLength) / 2).toFixed(3)), // Average cutting length
    unitWeight: Number(baseMeshUnitWeight.toFixed(3)),
    totalWeight: Number(totalBaseWeight.toFixed(2)),
  });

  // ----------------------------------------------------
  // 4. ROOF SLAB REINFORCEMENT (With central manhole cutout)
  // ----------------------------------------------------
  // Same dimensions as outer walls: (L + 2*tWall) x (W + 2*tWall)
  const roofL = tankL + 2 * tWallM;
  const roofW = tankW + 2 * tWallM;

  const roofMeshDia = verticalBarDia; // Assume top slab uses wall bar dia
  const roofMeshSpacing = verticalBarSpacing;
  const roofUnitWeight = getUnitWeight(roofMeshDia);
  const roofSpacingM = roofMeshSpacing / 1000;

  // Compute number of bars that would cross the square manhole cutout
  const xBarsCrossCutout = Math.floor(mSizeM / roofSpacingM);
  const yBarsCrossCutout = Math.floor(mSizeM / roofSpacingM);

  // Total bars if no cutout
  const rawXBarCount = Math.ceil((roofW - 2 * coverM) / roofSpacingM) + 1;
  const rawYBarCount = Math.ceil((roofL - 2 * coverM) / roofSpacingM) + 1;

  // Subtract cutting length inside the cutout area
  const xBarTotalLength = (rawXBarCount * (roofL - 2 * coverM)) - (xBarsCrossCutout * mSizeM);
  const yBarTotalLength = (rawYBarCount * (roofW - 2 * coverM)) - (yBarsCrossCutout * mSizeM);

  // 4 Diagonal Trimming corner bars around manhole square
  const trimBarCount = 8; // 2 bars per corner
  const trimBarLength = 1.2; // 1.2m diagonal trim bars
  const trimBarsWeight = trimBarCount * trimBarLength * getUnitWeight(12); // 12mm trim bars

  const totalRoofWeight = (xBarTotalLength + yBarTotalLength) * roofUnitWeight + trimBarsWeight;

  bbs.push({
    mark: "RF-01",
    description: "Roof Slab Grid (Trimming bars around manhole included)",
    diameter: roofMeshDia,
    shape: "Grid with Cutout",
    spacing: roofMeshSpacing,
    count: rawXBarCount + rawYBarCount + trimBarCount,
    cuttingLength: Number(((xBarTotalLength + yBarTotalLength) / (rawXBarCount + rawYBarCount)).toFixed(3)),
    unitWeight: Number(roofUnitWeight.toFixed(3)),
    totalWeight: Number(totalRoofWeight.toFixed(2)),
  });

  return bbs;
}
