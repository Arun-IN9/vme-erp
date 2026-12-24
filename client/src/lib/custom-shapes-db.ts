// VME Custom Reinforcement Shape Database & Center-Line Geometry Engine
// Supports straight segments, arcs, arbitrary bend angles (45°, 90°, 135°), end hooks, and variable bend radii per IS 2502 / BS 8666.

export type BendDirection = "left" | "right" | "straight";
export type SegmentType = "straight" | "arc";
export type HookType = "none" | "90_bend" | "135_hook" | "180_hook";

export interface CustomSegment {
  id: string;
  name: string; // e.g. "A", "B", "C"
  type: SegmentType;
  length: number; // in mm
  arcRadius?: number; // for curved segments in mm
  arcAngleDeg?: number; // for curved segments in degrees
  bendAngleToNextDeg: number; // e.g. 90, 45, 135
  bendDirection: BendDirection;
  bendRadiusMultiplier?: number; // e.g. 2 for 2d, 3 for 3d
}

export interface CustomHookConfig {
  type: HookType;
  lengthMm?: number; // optional custom hook extension
}

export interface CustomRebarShapeDef {
  id: string;
  code: string; // e.g. "VME-S51", "HAIRPIN-01"
  name: string; // e.g. "Retaining Wall Corner Dowel"
  description?: string;
  defaultDia: number; // e.g. 10, 12, 16, 20
  segments: CustomSegment[];
  startHook: CustomHookConfig;
  endHook: CustomHookConfig;
  innerBendRadiusMult: number; // default 2d
  createdAt: string;
}

export interface CustomShapeCalculationResult {
  grossSegmentsLength: number;
  hooksLength: number;
  totalGrossLength: number;
  totalBendDeduction: number;
  netCuttingLength: number;
  unitWeightKgPerM: number;
  totalBarWeightKg: number;
  bendDetails: {
    bendIndex: number;
    angleDeg: number;
    deductionMm: number;
    description: string;
  }[];
  sketchPts: [number, number][];
  sketchLabels: [string, number, number][];
  hookLines?: [number, number][];
}

const STORAGE_KEY = "precast:vme_custom_rebar_shapes";
export const CUSTOM_SHAPES_UPDATED_EVENT = "precast:custom_rebar_shapes_updated";

/**
 * Standard bend deduction per angle in degrees based on bar diameter d:
 * • 45° bend  = 1 × d
 * • 90° bend  = 2 × d
 * • 135° bend = 3 × d
 * • 180° bend = 4 × d
 * Arbitrary angle = (angle / 45) × d
 */
export function calculateAngleBendDeduction(angleDeg: number, dia: number): number {
  if (angleDeg <= 0) return 0;
  if (Math.abs(angleDeg - 45) < 1) return Math.round(1 * dia);
  if (Math.abs(angleDeg - 90) < 1) return Math.round(2 * dia);
  if (Math.abs(angleDeg - 135) < 1) return Math.round(3 * dia);
  if (Math.abs(angleDeg - 180) < 1) return Math.round(4 * dia);
  return Math.round((angleDeg / 45) * dia);
}

/**
 * Standard hook allowance length per IS 2502:
 * • 90° bend hook: 10d (net addition: 10d - 2d deduction = 8d)
 * • 135° seismic hook: 10d (net addition: 10d - 3d deduction = 7d)
 * • 180° hook: 11d (net addition: 11d - 4d deduction = 7d)
 */
export function getStandardHookLength(
  type: HookType,
  dia: number,
  customLen?: number,
): { grossLen: number; deduction: number; netAddition: number } {
  if (type === "none") return { grossLen: 0, deduction: 0, netAddition: 0 };
  const minLen = Math.max(75, 10 * dia);
  const grossLen = customLen && customLen > 0 ? customLen : minLen;

  let deduction = 0;
  if (type === "90_bend") deduction = 2 * dia;
  else if (type === "135_hook") deduction = 3 * dia;
  else if (type === "180_hook") deduction = 4 * dia;

  const netAddition = Math.max(0, grossLen - deduction);
  return { grossLen, deduction, netAddition };
}

/**
 * Center-line geometry and cutting length calculation engine
 */
export function calculateCustomShapeGeometry(
  shape: CustomRebarShapeDef,
  overrideDia?: number,
  overrideDims?: Record<string, number | undefined>,
): CustomShapeCalculationResult {
  const dia = overrideDia && overrideDia > 0 ? overrideDia : shape.defaultDia || 12;

  // 1. Calculate segment lengths
  let grossSegmentsLength = 0;
  const segmentsWithDims = shape.segments.map((seg, idx) => {
    const dimLetter = seg.name || String.fromCharCode(65 + idx);
    let len = seg.length;
    if (
      overrideDims &&
      overrideDims[dimLetter] !== undefined &&
      Number(overrideDims[dimLetter]) > 0
    ) {
      len = Number(overrideDims[dimLetter]);
    }
    grossSegmentsLength += len;
    return { ...seg, name: dimLetter, length: len };
  });

  // 2. Hook allowances
  const startHookCalc = getStandardHookLength(
    shape.startHook?.type || "none",
    dia,
    shape.startHook?.lengthMm,
  );
  const endHookCalc = getStandardHookLength(
    shape.endHook?.type || "none",
    dia,
    shape.endHook?.lengthMm,
  );
  const hooksLength = startHookCalc.grossLen + endHookCalc.grossLen;

  // 3. Bend deductions between consecutive segments
  const bendDetails: {
    bendIndex: number;
    angleDeg: number;
    deductionMm: number;
    description: string;
  }[] = [];
  let totalBendDeduction = 0;

  for (let i = 0; i < segmentsWithDims.length - 1; i++) {
    const seg = segmentsWithDims[i]!;
    if (seg.bendDirection !== "straight" && seg.bendAngleToNextDeg > 0) {
      const ded = calculateAngleBendDeduction(seg.bendAngleToNextDeg, dia);
      totalBendDeduction += ded;
      bendDetails.push({
        bendIndex: i + 1,
        angleDeg: seg.bendAngleToNextDeg,
        deductionMm: ded,
        description: `Bend ${i + 1} (${seg.bendAngleToNextDeg}° ${seg.bendDirection}) = -${ded} mm`,
      });
    }
  }

  // Add hook bend deductions
  if (startHookCalc.deduction > 0) {
    totalBendDeduction += startHookCalc.deduction;
    bendDetails.unshift({
      bendIndex: 0,
      angleDeg:
        shape.startHook.type === "90_bend" ? 90 : shape.startHook.type === "135_hook" ? 135 : 180,
      deductionMm: startHookCalc.deduction,
      description: `Start Hook (${shape.startHook.type.replace("_", " ")}) = -${startHookCalc.deduction} mm`,
    });
  }

  if (endHookCalc.deduction > 0) {
    totalBendDeduction += endHookCalc.deduction;
    bendDetails.push({
      bendIndex: segmentsWithDims.length,
      angleDeg:
        shape.endHook.type === "90_bend" ? 90 : shape.endHook.type === "135_hook" ? 135 : 180,
      deductionMm: endHookCalc.deduction,
      description: `End Hook (${shape.endHook.type.replace("_", " ")}) = -${endHookCalc.deduction} mm`,
    });
  }

  const totalGrossLength = grossSegmentsLength + hooksLength;
  const netCuttingLength = Math.max(0, Math.round(totalGrossLength - totalBendDeduction));
  const unitWeightKgPerM = Number(((dia * dia) / 162).toFixed(3));
  const totalBarWeightKg = Number(((netCuttingLength / 1000) * unitWeightKgPerM).toFixed(3));

  // 4. Generate SVG 2D layout points normalized to a standard box (100 x 60)
  const rawPts: [number, number][] = [];
  const rawLabels: [string, number, number][] = [];
  let curX = 0;
  let curY = 0;
  let curAngleRad = 0;

  rawPts.push([curX, curY]);

  for (let i = 0; i < segmentsWithDims.length; i++) {
    const seg = segmentsWithDims[i]!;
    const segLen = Math.max(30, seg.length); // visual scaling
    const nextX = curX + Math.cos(curAngleRad) * segLen;
    const nextY = curY + Math.sin(curAngleRad) * segLen;

    const midX = (curX + nextX) / 2;
    const midY = (curY + nextY) / 2;

    rawLabels.push([seg.name, midX, midY]);
    rawPts.push([nextX, nextY]);

    curX = nextX;
    curY = nextY;

    if (i < segmentsWithDims.length - 1 && seg.bendDirection !== "straight") {
      const turnSign = seg.bendDirection === "right" ? 1 : -1;
      const turnAngleRad = (seg.bendAngleToNextDeg * Math.PI) / 180;
      curAngleRad += turnSign * turnAngleRad;
    }
  }

  // Normalize raw points into [14, 86] x [12, 48]
  let minX = Infinity,
    maxX = -Infinity,
    minY = Infinity,
    maxY = -Infinity;
  for (const [x, y] of rawPts) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }

  const spanX = Math.max(1, maxX - minX);
  const spanY = Math.max(1, maxY - minY);
  const targetW = 72;
  const targetH = 36;
  const scale = Math.min(targetW / spanX, targetH / spanY);

  const offsetX = 50 - ((minX + maxX) / 2) * scale;
  const offsetY = 30 - ((minY + maxY) / 2) * scale;

  const sketchPts: [number, number][] = rawPts.map(([x, y]) => [
    Math.round(x * scale + offsetX),
    Math.round(y * scale + offsetY),
  ]);

  const sketchLabels: [string, number, number][] = rawLabels.map(([label, x, y]) => [
    label,
    Math.round(x * scale + offsetX),
    Math.round(y * scale + offsetY - 4),
  ]);

  // Hook extension lines
  const hookLines: [number, number][] = [];
  if (shape.startHook?.type !== "none" && sketchPts.length >= 2) {
    const p0 = sketchPts[0]!;
    const p1 = sketchPts[1]!;
    const dx = p0[0] - p1[0];
    const dy = p0[1] - p1[1];
    hookLines.push([p0[0], p0[1]], [p0[0] + (dy !== 0 ? 8 : 0), p0[1] + (dx !== 0 ? 8 : 0)]);
  }
  if (shape.endHook?.type !== "none" && sketchPts.length >= 2) {
    const pn = sketchPts[sketchPts.length - 1]!;
    const prev = sketchPts[sketchPts.length - 2]!;
    const dx = pn[0] - prev[0];
    const dy = pn[1] - prev[1];
    hookLines.push([pn[0], pn[1]], [pn[0] - (dy !== 0 ? 8 : 0), pn[1] - (dx !== 0 ? 8 : 0)]);
  }

  return {
    grossSegmentsLength,
    hooksLength,
    totalGrossLength,
    totalBendDeduction,
    netCuttingLength,
    unitWeightKgPerM,
    totalBarWeightKg,
    bendDetails,
    sketchPts,
    sketchLabels,
    hookLines,
  };
}

/**
 * Built-in default VME custom shape templates
 */
export const DEFAULT_VME_CUSTOM_SHAPES: CustomRebarShapeDef[] = [
  {
    id: "vme-z-bar",
    code: "Z-Bar",
    name: "Z-Bar Anchor Tie",
    description: "Opposite 90° bends with web and parallel flanges",
    defaultDia: 12,
    segments: [
      {
        id: "s1",
        name: "A",
        type: "straight",
        length: 300,
        bendAngleToNextDeg: 90,
        bendDirection: "right",
      },
      {
        id: "s2",
        name: "B",
        type: "straight",
        length: 450,
        bendAngleToNextDeg: 90,
        bendDirection: "left",
      },
      {
        id: "s3",
        name: "C",
        type: "straight",
        length: 300,
        bendAngleToNextDeg: 0,
        bendDirection: "straight",
      },
    ],
    startHook: { type: "none" },
    endHook: { type: "none" },
    innerBendRadiusMult: 2,
    createdAt: new Date().toISOString(),
  },
  {
    id: "vme-hairpin",
    code: "Hairpin Bar",
    name: "Hairpin Dowel Bar",
    description: "Two parallel legs connected by 180° loop bend",
    defaultDia: 10,
    segments: [
      {
        id: "s1",
        name: "A",
        type: "straight",
        length: 600,
        bendAngleToNextDeg: 90,
        bendDirection: "right",
      },
      {
        id: "s2",
        name: "B",
        type: "straight",
        length: 120,
        bendAngleToNextDeg: 90,
        bendDirection: "right",
      },
      {
        id: "s3",
        name: "C",
        type: "straight",
        length: 600,
        bendAngleToNextDeg: 0,
        bendDirection: "straight",
      },
    ],
    startHook: { type: "none" },
    endHook: { type: "none" },
    innerBendRadiusMult: 2,
    createdAt: new Date().toISOString(),
  },
  {
    id: "vme-chair-bar",
    code: "Chair Bar",
    name: "Reinforcement Support High Chair",
    description: "Slab high chair with 2 support feet, vertical risers, and top deck",
    defaultDia: 12,
    segments: [
      {
        id: "s1",
        name: "A",
        type: "straight",
        length: 150,
        bendAngleToNextDeg: 90,
        bendDirection: "left",
      },
      {
        id: "s2",
        name: "B",
        type: "straight",
        length: 180,
        bendAngleToNextDeg: 90,
        bendDirection: "right",
      },
      {
        id: "s3",
        name: "C",
        type: "straight",
        length: 250,
        bendAngleToNextDeg: 90,
        bendDirection: "right",
      },
      {
        id: "s4",
        name: "D",
        type: "straight",
        length: 180,
        bendAngleToNextDeg: 90,
        bendDirection: "left",
      },
      {
        id: "s5",
        name: "E",
        type: "straight",
        length: 150,
        bendAngleToNextDeg: 0,
        bendDirection: "straight",
      },
    ],
    startHook: { type: "none" },
    endHook: { type: "none" },
    innerBendRadiusMult: 2,
    createdAt: new Date().toISOString(),
  },
];

let inMemoryShapes: CustomRebarShapeDef[] = [...DEFAULT_VME_CUSTOM_SHAPES];

/**
 * Storage helpers
 */
export function getCustomRebarShapes(): CustomRebarShapeDef[] {
  return inMemoryShapes;
}

export function saveCustomRebarShape(shape: CustomRebarShapeDef): void {
  try {
    const existing = inMemoryShapes;
    const idx = existing.findIndex(
      (s) => s.id === shape.id || s.code.toLowerCase() === shape.code.toLowerCase(),
    );
    if (idx >= 0) {
      inMemoryShapes[idx] = shape;
    } else {
      inMemoryShapes.push(shape);
    }
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent(CUSTOM_SHAPES_UPDATED_EVENT, { detail: shape }));
    }
  } catch (err) {
    console.error("Failed to save custom rebar shape:", err);
  }
}

export function deleteCustomRebarShape(id: string): void {
  try {
    inMemoryShapes = inMemoryShapes.filter((s) => s.id !== id && s.code !== id);
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent(CUSTOM_SHAPES_UPDATED_EVENT, { detail: { id } }));
    }
  } catch (err) {
    console.error("Failed to delete custom rebar shape:", err);
  }
}
