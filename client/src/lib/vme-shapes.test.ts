// Engineering Validation Suite for VME Reinforcement Shape Library and BBS Calculation
// Tests both IS 2502 / BS 8666 compliance and legacy consultant compatibility.

import { SHAPES, cutLength, type ShapeCode, type Dim } from "./shapes";
import {
  calculateAngleBendDeduction,
  getStandardHookLength,
  calculateCustomShapeGeometry,
  DEFAULT_VME_CUSTOM_SHAPES,
  type CustomRebarShapeDef,
} from "./custom-shapes-db";

console.log("==================================================================");
console.log("   VME REINFORCEMENT SHAPE LIBRARY & BBS CALCULATION TEST SUITE   ");
console.log("==================================================================");

let totalPassed = 0;
let totalFailed = 0;

function assertEqual(testName: string, actual: number, expected: number, tolerance = 1) {
  const diff = Math.abs(actual - expected);
  if (diff <= tolerance) {
    console.log(`[PASS] ${testName}: actual=${actual}, expected=${expected}`);
    totalPassed++;
  } else {
    console.error(`[FAIL] ${testName}: actual=${actual}, expected=${expected} (diff=${diff})`);
    totalFailed++;
  }
}

// -------------------------------------------------------------
// Test Case 1: Client's Specific Test Case (U-Bar Elongation Deduction)
// 10 mm diameter U-bar with A=100, B=500, C=500
// Gross sum = 1,100 mm. 2 × 90° bends = 4d = 40 mm deduction.
// Net cutting length MUST BE 1,060 mm.
// -------------------------------------------------------------
const clientUBarLen = cutLength("U-Bar", { A: 100, B: 500, C: 500 }, 10);
assertEqual("Client U-Bar 10mm (A=100, B=500, C=500)", clientUBarLen, 1060);

const clientLegacyUBarLen = cutLength("M_17", { A: 100, B: 500, C: 500 }, 10);
assertEqual("Client Legacy M_17 with A/B/C 10mm", clientLegacyUBarLen, 1060);

// -------------------------------------------------------------
// Test Case 2: Straight Bar (No bend deduction)
// 12 mm dia, A=2500 mm -> 2500 mm
// -------------------------------------------------------------
const straightLen = cutLength("Straight Bar", { A: 2500 }, 12);
assertEqual("Straight Bar 12mm (A=2500)", straightLen, 2500);

// -------------------------------------------------------------
// Test Case 3: L-Bar (90°) (1 × 90° bend = 2d deduction)
// 12 mm dia, A=400, B=600 -> Gross=1000, Deduction=24 -> 976 mm
// -------------------------------------------------------------
const lBarLen = cutLength("L-Bar (90°)", { A: 400, B: 600 }, 12);
assertEqual("L-Bar (90°) 12mm (A=400, B=600)", lBarLen, 976);

// -------------------------------------------------------------
// Test Case 4: Z-Bar (2 × 90° bends = 4d deduction)
// 16 mm dia, A=300, B=400, C=300 -> Gross=1000, Deduction=64 -> 936 mm
// -------------------------------------------------------------
const zBarLen = cutLength("Z-Bar", { A: 300, B: 400, C: 300 }, 16);
assertEqual("Z-Bar 16mm (A=300, B=400, C=300)", zBarLen, 936);

// -------------------------------------------------------------
// Test Case 5: Cranked Bar (2 × 45° bends = 2d deduction)
// 16 mm dia, A=500, B=300, C=500 -> Gross=1300, Deduction=32 -> 1268 mm
// -------------------------------------------------------------
const crankedLen = cutLength("Cranked Bar", { A: 500, B: 300, C: 500 }, 16);
assertEqual("Cranked Bar 16mm (A=500, B=300, C=500)", crankedLen, 1268);

// -------------------------------------------------------------
// Test Case 6: Bent-Up Bar (2 × 45° bends = 4d deduction per shape formula)
// 16 mm dia, A=300, B=300, C=1000, D=300, E=300 -> Gross=2200, Deduction=64 -> 2136 mm
// -------------------------------------------------------------
const bentUpLen = cutLength("Bent-Up Bar", { A: 300, B: 300, C: 1000, D: 300, E: 300 }, 16);
assertEqual("Bent-Up Bar 16mm (Gross=2200, 4 bends)", bentUpLen, 2136);

// -------------------------------------------------------------
// Test Case 7: Beam Stirrup with 135° Hooks (3 × 90° + 2 × 135° = 12d deduction)
// 8 mm dia, B=400, C=300, D=400, E=300, A=100 (hook allowance per end)
// Gross = 400 + 300 + 400 + 300 + 200 = 1600. Deduction = 12 × 8 = 96.
// Net = 1600 - 96 = 1504 mm.
// -------------------------------------------------------------
const stirrup135Len = cutLength(
  "Beam Stirrup with 135° Hooks",
  { A: 100, B: 400, C: 300, D: 400, E: 300 },
  8,
);
assertEqual("Beam Stirrup with 135° Hooks 8mm", stirrup135Len, 1504);

// -------------------------------------------------------------
// Test Case 8: Circular Link (Hoop circumference + lap)
// 10 mm dia, A=500 (Core dia), B=400 (lap)
// Length = π × 500 + 400 = 1570.79 + 400 = 1971 mm.
// -------------------------------------------------------------
const circularLinkLen = cutLength("Circular Link", { A: 500, B: 400 }, 10);
assertEqual("Circular Link 10mm (Dia=500, Lap=400)", circularLinkLen, 1971);

// -------------------------------------------------------------
// Test Case 9: Chair Bar (Slab High Chair: 4 × 90° bends = 8d deduction)
// 12 mm dia, A=150, B=180, C=250, D=180, E=150
// Gross = 910 mm. Deduction = 8 × 12 = 96 mm. Net = 814 mm.
// -------------------------------------------------------------
const chairBarLen = cutLength("Chair Bar", { A: 150, B: 180, C: 250, D: 180, E: 150 }, 12);
assertEqual("Chair Bar 12mm (Gross=910, 4 bends)", chairBarLen, 814);

// -------------------------------------------------------------
// Test Case 10: Spiral / Helical Bar per IS 456
// 10 mm dia, Core Dia=400, Pitch=100, Height=1000
// Turns = 10, per turn = sqrt((π*400)^2 + 100^2) = 1260.59 mm
// Finishing turns = 2 * π * 400 = 2513.27 mm
// Total = 10 * 1260.59 + 2513.27 = 15119 mm
// -------------------------------------------------------------
const spiralLen = cutLength("Spiral / Helical Bar", { A: 400, B: 100, C: 1000 }, 10);
assertEqual("Spiral Bar 10mm (Dia=400, Pitch=100, Ht=1000)", spiralLen, 15119);

// -------------------------------------------------------------
// Test Case 11: Hairpin Bar (IS 2502 semi-circle loop)
// 10 mm dia, A=600, B=120, C=600
// Length = A + C + (π * B / 2) - 2d = 600 + 600 + 188.5 - 20 = 1369 mm.
// -------------------------------------------------------------
const hairpinLen = cutLength("Hairpin Bar", { A: 600, B: 120, C: 600 }, 10);
assertEqual("Hairpin Bar 10mm (A=600, B=120, C=600)", hairpinLen, 1369);

// -------------------------------------------------------------
// Test Case 12: Custom Multi-Segment Shape Center-Line Geometry Engine
// Custom shape with 3 segments and 135° hook
// -------------------------------------------------------------
const testCustomDef: CustomRebarShapeDef = {
  id: "test-custom-1",
  code: "CUSTOM-C1",
  name: "Custom Angle Tie",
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
      length: 400,
      bendAngleToNextDeg: 45,
      bendDirection: "left",
    },
    {
      id: "s3",
      name: "C",
      type: "straight",
      length: 350,
      bendAngleToNextDeg: 0,
      bendDirection: "straight",
    },
  ],
  startHook: { type: "90_bend" },
  endHook: { type: "none" },
  innerBendRadiusMult: 2,
  createdAt: new Date().toISOString(),
};

const geoResult = calculateCustomShapeGeometry(testCustomDef, 12, { A: 300, B: 400, C: 350 });
// Gross segments: 300 + 400 + 350 = 1050
// Start hook: 90_bend (10d = 120mm, deduction 2d = 24mm -> net addition 96mm)
// Inter-segment bends: 90° (2d = 24mm) + 45° (1d = 12mm) = 36mm deduction
// Net length = 1050 + 96 - 36 = 1110 mm
assertEqual("Custom Geometry Engine Net Cutting Length", geoResult.netCuttingLength, 1110);
assertEqual("Custom Geometry Engine Total Gross Length", geoResult.totalGrossLength, 1170);
assertEqual("Custom Geometry Engine Total Bend Deduction", geoResult.totalBendDeduction, 60);

// -------------------------------------------------------------
// Test Case 13: Backward Compatibility for Legacy Consultant Shapes
// -------------------------------------------------------------
const legacyCases: {
  shape: ShapeCode;
  dia: number;
  dims: Record<string, number>;
  expected: number;
  name: string;
}[] = [
  { shape: "M_00", dia: 12, dims: { B: 1000 }, expected: 1000, name: "Legacy M_00 straight" },
  {
    shape: "M_17",
    dia: 10,
    dims: { B: 100, C: 500, D: 500 },
    expected: 1060,
    name: "Legacy M_17 consultant dims",
  },
  {
    shape: "M_17A",
    dia: 10,
    dims: { B: 300, C: 600 },
    expected: 880,
    name: "Legacy M_17A consultant dims",
  },
  {
    shape: "Shape 10",
    dia: 8,
    dims: { A: 350, B: 170, C: 83, D: 160, E: 296 },
    expected: 1008,
    name: "Legacy Shape 10 (PW-01 B)",
  },
  {
    shape: "Shape 10",
    dia: 8,
    dims: { A: 350, B: 170, C: 83, D: 140, E: 303 },
    expected: 995,
    name: "Legacy Shape 10 (PW-02 A)",
  },
  {
    shape: "M_T1",
    dia: 8,
    dims: { A: 83, B: 150, C: 189, D: 149, E: 189 },
    expected: 782,
    name: "Legacy M_T1 (PW-01 A)",
  },
];

for (const tc of legacyCases) {
  const len = cutLength(tc.shape, tc.dims as any, tc.dia);
  assertEqual(`Legacy ${tc.name}`, len, tc.expected, 2);
}

console.log("------------------------------------------------------------------");
console.log(`SUMMARY: Total Passed: ${totalPassed}, Total Failed: ${totalFailed}`);
console.log("==================================================================");

if (totalFailed > 0) {
  process.exit(1);
} else {
  console.log("ALL ENGINEERING VALIDATION TESTS PASSED WITH 100% SUCCESS!");
}
