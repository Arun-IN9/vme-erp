// Consultant bar schedules for reference tanks:
// 1. Monolithic Tanks (6 KL, 10.5 KL, 12.5 KL) per client production BBS sheets
// 2. 25KL PT reference tank (ESP22077): PW-01(S), PW-02(R), SS-02(S).
import type { Bar, Rod, Vec3 } from "../engine.ts";
import { shapedBar, type Dims, type ShapeCode } from "../shapes.ts";
import { ES_TANKS, esPieceBars, esPieceWeight, esTankBars, findEsTank, type EsTankKey } from "./tank-es-schedules.ts";

type Row = [mark: string, dia: number, shape: ShapeCode, dims: Dims, qty: number];

const PW01: Row[] = [
  ["A", 8, "M_T1", { A: 83, B: 150, C: 189, D: 149, E: 189 }, 6], ["B", 8, "Shape 10", { A: 350, B: 170, C: 83, D: 160, E: 296 }, 17],
  ["C", 8, "M_17", { B: 170, C: 2670, D: 170 }, 22], ["D", 8, "M_00", { B: 3120 }, 20],
  ["D1", 10, "M_17", { B: 150, C: 75, D: 150 }, 4], ["D2", 10, "M_17", { B: 300, C: 75, D: 300 }, 4],
  ["D3", 10, "M_17", { B: 350, C: 54, D: 350 }, 20], ["D4", 10, "M_17", { B: 350, C: 75, D: 350 }, 12],
  ["E", 10, "M_17A", { B: 500, C: 550 }, 25], ["E1", 10, "M_17A", { B: 500, C: 585 }, 25],
  ["F", 10, "Shape 1", { A: 460, B: 173, C: 173, D: 159, E: 195 }, 2], ["F1", 10, "Shape 1", { A: 460, B: 173, C: 173, D: 159, E: 195 }, 2],
  ["F2", 10, "Shape 1", { A: 427, B: 207, C: 109, D: 172, E: 450 }, 2], ["F3", 10, "Shape 1", { A: 449, B: 207, C: 131, D: 172, E: 450 }, 6],
  ["G", 10, "M_00", { B: 2480 }, 4], ["H", 12, "M_17", { B: 324, C: 122, D: 324 }, 4], ["H1", 12, "M_17", { B: 402, C: 66, D: 402 }, 8],
];
const PW02: Row[] = [
  ["A", 8, "Shape 10", { A: 350, B: 170, C: 83, D: 140, E: 303 }, 22], ["B", 8, "M_00", { B: 3120 }, 18], ["B1", 8, "M_00", { B: 3080 }, 17],
  ["C", 8, "M_17", { B: 425, C: 49, D: 425 }, 9], ["D", 8, "M_T1", { A: 83, B: 161, C: 189, D: 163, E: 190 }, 6],
  ["E", 10, "Shape 1", { A: 365, B: 168, C: 190, D: 132, E: 275 }, 2], ["E1", 10, "Shape 1", { A: 365, B: 170, C: 190, D: 135, E: 275 }, 2],
  ["E2", 10, "Shape 1", { A: 617, B: 207, C: 132, D: 170, E: 605 }, 8], ["F", 10, "M_17A", { B: 559, C: 550 }, 32], ["F1", 10, "M_17A", { B: 559, C: 585 }, 32],
  ["G", 10, "M_00", { B: 3160 }, 4], ["I", 12, "M_17", { B: 170, C: 66, D: 170 }, 4], ["I1", 12, "M_17", { B: 404, C: 65, D: 404 }, 8],
];
const SS02: Row[] = [
  ["A", 8, "M_17", { B: 400, C: 69, D: 400 }, 30], ["A1", 8, "M_17", { B: 400, C: 90, D: 400 }, 45],
  ["B", 10, "M_00", { B: 1800 }, 10], ["B1", 10, "M_00", { B: 2700 }, 50], ["B2", 10, "M_00", { B: 3700 }, 20],
  ["C", 10, "M_T2", { A: 95, B: 253, C: 90, E: 90 }, 10], ["D", 10, "Shape 12", { A: 800, B: 200, D: 253 }, 16],
  ["E", 12, "M_00", { B: 2700 }, 8], ["E1", 12, "M_00", { B: 3700 }, 8], ["F", 16, "M_00", { B: 3700 }, 8], ["F1", 16, "M_00", { B: 2700 }, 8],
];
/** Scheduled weights on the consultant sheets, kg — for the reconciliation check. */
export const REFERENCE_WEIGHTS = { "PW-01": 131.84, "PW-02": 125.87, "SS-02": 306.21 };

export interface TankVerifiedRebarData {
  "PW-01"?: number;
  "PW-02"?: number;
  "PW-03"?: number;
  "PW-04"?: number;
  "Coverslab"?: number;
  "Solid Slab"?: number;
}

/** Scheduled rebar steel per precast piece (kg), from the ES production bar schedules (tank-es-schedules.ts).
 *  PW-01/PW-03 = short walls, PW-02/PW-04 = long walls, Coverslab = SS-02 cover slab, Solid Slab = 30 KL precast SS-01 base.
 *  50 KL is the heavy-duty (HD) design. 21 KL has no ES drawings. */
export const VERIFIED_PT_TANK_WEIGHTS: Record<string, TankVerifiedRebarData> = Object.fromEntries(
  (Object.keys(ES_TANKS) as EsTankKey[]).map((k) => [k, {
    "PW-01": esPieceWeight(k, "PW-01"), "PW-02": esPieceWeight(k, "PW-02"),
    "PW-03": esPieceWeight(k, "PW-01"), "PW-04": esPieceWeight(k, "PW-02"),
    Coverslab: esPieceWeight(k, "SS-02"),
    ...(ES_TANKS[k].base === "Precast" ? { "Solid Slab": esPieceWeight(k, "Base slab") } : {}),
  }]),
);

/** Capacity key (25KL, 30KL, 45KL, 50KL HD) for a tank whose clear size is exactly an ES reference size; any other
 *  size is a customized tank and gets its quantities from its own bars. */
export function getTankCapacityKey(inputs: Record<string, any>, _effectiveLitres?: number): string | null {
  return findEsTank(Number(inputs["length"]) || 0, Number(inputs["width"]) || 0, Number(inputs["height"]) || 0);
}

/** 30 KL SS-02 cover slab, earlier hand-entered approximation (superseded by the ES schedule, see get30KLSolidSlabBars). */
export const SS02_30KL_ROWS: Bar[] = [
  // Edge U-bars
  { element: "SS-02", mark: "A", dia: 8, shape: "M_17", dims: { B: 400, C: 69, D: 400 }, count: 34, n: 1, length: 869, notes: "Perimeter U-bar" },
  { element: "SS-02", mark: "A1", dia: 8, shape: "M_17", dims: { B: 400, C: 90, D: 400 }, count: 52, n: 1, length: 890, notes: "Perimeter U-bar" },
  // Main mat bars (10mm Fe500D)
  { element: "SS-02", mark: "B", dia: 10, shape: "M_00", dims: { B: 1800 }, count: 12, n: 1, length: 1800, notes: "Straight bottom mesh" },
  { element: "SS-02", mark: "B1", dia: 10, shape: "M_00", dims: { B: 2700 }, count: 56, n: 1, length: 2700, notes: "Transverse bottom/top mesh" },
  { element: "SS-02", mark: "B2", dia: 10, shape: "M_00", dims: { B: 4200 }, count: 26, n: 1, length: 4200, notes: "Longitudinal bottom/top mesh" },
  // Manhole trimmers & links
  { element: "SS-02", mark: "C", dia: 10, shape: "M_T2", dims: { A: 95, B: 253, C: 90, E: 90 }, count: 12, n: 1, length: 778, notes: "Manhole trimmer closed link" },
  { element: "SS-02", mark: "D", dia: 10, shape: "Shape 12", dims: { A: 800, B: 200, D: 253 }, count: 16, n: 1, length: 1253, notes: "Manhole corner diagonal bar" },
  // 12mm & 16mm main flexural & trimmer bars
  { element: "SS-02", mark: "E", dia: 12, shape: "M_00", dims: { B: 2700 }, count: 10, n: 1, length: 2700, notes: "Transverse trimmer bar" },
  { element: "SS-02", mark: "E1", dia: 12, shape: "M_00", dims: { B: 4200 }, count: 10, n: 1, length: 4200, notes: "Longitudinal trimmer bar" },
  { element: "SS-02", mark: "F", dia: 16, shape: "M_00", dims: { B: 4200 }, count: 8, n: 1, length: 4200, notes: "Heavy longitudinal flexural bar" },
  { element: "SS-02", mark: "F1", dia: 16, shape: "M_00", dims: { B: 2700 }, count: 10, n: 1, length: 2700, notes: "Heavy transverse flexural bar" },
];

/** 30 KL SS-02 cover slab as scheduled by ES (379.04 kg). The hand-made SS02_30KL_ROWS above is kept for reference only. */
export function get30KLSolidSlabBars(): Bar[] {
  return esPieceBars("30KL", "SS-02");
}

const bars = (element: string, rows: Row[]): Bar[] => rows.map(([mark, dia, shape, dims, qty]) => shapedBar(element, mark, dia, shape, dims, qty));
export const referencePanelBars = (panel: string) => bars(panel, panel === "PW-01" || panel === "PW-03" ? PW01 : PW02);
export const referenceRoofBars = () => bars("SS-02", SS02);

// =========================================================================
// MONOLITHIC TANKS PRODUCTION REBAR SCHEDULES (Client Verified)
// =========================================================================

/** ES cover slab schedule ES-PL-02(S) "3x1.8x2.4m-12.5KL" (151.77 kg). The 10.5 KL cover slab drawing is the same
 *  sheet (both tanks are 3.0 × 1.8 m in plan), so 10.5 KL and 12.5 KL share it. Marks match the drawing:
 *  B / B1 / B2 / B3 T12 @100 mesh, C–C3 T12 corner diagonals, D / D1 T16 manhole trimmers, A T8 channel links. */
export const MONO_COVER_SLAB_3x1_8_BARS: Bar[] = [
  { element: "Cover Slab", mark: "A", dia: 8, shape: "Rebar Shape 13", length: 785, count: 14, n: 1, dims: { A: 304, B: 65, C: 304, D: 65 }, notes: "ES-PL-02(S) · ISMC channel link" },
  { element: "Cover Slab", mark: "B", dia: 12, shape: "M_00", length: 970, count: 7, n: 1, dims: { B: 970 }, notes: "ES-PL-02(S) · T12 @100 (beside manhole)" },
  { element: "Cover Slab", mark: "B1", dia: 12, shape: "M_00", length: 1970, count: 27, n: 1, dims: { B: 1970 }, notes: "ES-PL-02(S) · T12 @100 across width" },
  { element: "Cover Slab", mark: "B2", dia: 12, shape: "M_00", length: 2170, count: 7, n: 1, dims: { B: 2170 }, notes: "ES-PL-02(S) · T12 @100 (beside manhole)" },
  { element: "Cover Slab", mark: "B3", dia: 12, shape: "M_00", length: 3170, count: 14, n: 1, dims: { B: 3170 }, notes: "ES-PL-02(S) · T12 @100 along length" },
  { element: "Cover Slab", mark: "C", dia: 12, shape: "Shape 10", length: 1202, count: 2, n: 1, dims: { A: 220, B: 724, C: 272 }, notes: "ES-PL-02(S) · manhole corner diagonal" },
  { element: "Cover Slab", mark: "C1", dia: 12, shape: "Shape 10", length: 1217, count: 2, n: 1, dims: { A: 248, B: 820, C: 164 }, notes: "ES-PL-02(S) · manhole corner diagonal" },
  { element: "Cover Slab", mark: "C2", dia: 12, shape: "Shape 10", length: 1224, count: 2, n: 1, dims: { A: 187, B: 691, C: 360 }, notes: "ES-PL-02(S) · manhole corner diagonal" },
  { element: "Cover Slab", mark: "C3", dia: 12, shape: "Shape 10", length: 1229, count: 2, n: 1, dims: { A: 190, B: 875, C: 177 }, notes: "ES-PL-02(S) · manhole corner diagonal" },
  { element: "Cover Slab", mark: "D", dia: 16, shape: "M_00", length: 1970, count: 4, n: 1, dims: { B: 1970 }, notes: "ES-PL-02(S) · T16 manhole trimmer" },
  { element: "Cover Slab", mark: "D1", dia: 16, shape: "M_00", length: 3170, count: 4, n: 1, dims: { B: 3170 }, notes: "ES-PL-02(S) · T16 manhole trimmer" },
];

/** Standard monolithic tanks as drawn by ES (ES-PL-01 tank, ES-PL-02 cover slab, job ESP23078):
 *  base 125 thick projecting 125 beyond the wall; cover slab 150 thick, 50 wider than the wall face all round;
 *  one 600 × 600 manhole positioned as on ES-PL-02 (manholeEnd = from the far end, manholeSide = from the front edge;
 *  the 3.3 m cover sheet's chain 400 + 600 + 2250 = 3250 does not close, so the 400 from the near end is kept → 2300);
 *  8 × 12.7Ø lifting inserts in the tank, 4 × 12.7Ø lifting strands in the cover slab. */
export const MONO_STD_TANKS = {
  "6KL": { L: 2000, W: 1500, H: 2000, wallT: 85, baseT: 125, baseProj: 125, roofT: 150, roofProj: 50, manholeEnd: 1235, manholeSide: 735, tankVolM3: 1.97, coverVolM3: 0.42 },
  "10.5KL": { L: 3000, W: 1800, H: 2000, wallT: 100, baseT: 125, baseProj: 125, roofT: 150, roofProj: 50, manholeEnd: 2300, manholeSide: 1075, tankVolM3: 3.29, coverVolM3: 0.79 },
  "12.5KL": { L: 3000, W: 1800, H: 2400, wallT: 100, baseT: 125, baseProj: 125, roofT: 150, roofProj: 50, manholeEnd: 2300, manholeSide: 1075, tankVolM3: 3.78, coverVolM3: 0.79 },
} as const;
export type MonoStdKey = keyof typeof MONO_STD_TANKS;
export function findMonoStdTank(L: number, W: number, H: number): MonoStdKey | null {
  for (const [k, v] of Object.entries(MONO_STD_TANKS)) if (v.L === Number(L) && v.W === Number(W) && v.H === Number(H)) return k as MonoStdKey;
  return null;
}

/** Client sheets call the kinked lifting bar 12.9 mm but weigh it at different rates (6 KL 0.75 kg/m, 12.5 KL 0.89 kg/m).
 *  Weighed as 12 mm (0.89 kg/m) until the client confirms. */
const KINKED_NOTE = "Kinked lifting bar — sheet says 12.9 mm; weighed as 12 mm until client confirms";

/** 6 KL Monolithic Tank Schedule (client sheet, tank body 213.46 kg): Tank body 214.45 kg + Cover slab 88.35 kg */
export const MONOLITHIC_6KL_BARS: Bar[] = [
  // Member: Tank Body (214.38 kg)
  { element: "Tank", mark: "T1", dia: 8, shape: "Straight", length: 1850, count: 36, n: 1, dims: { B: 1850 }, notes: "Straight bottom bar (width)" },
  { element: "Tank", mark: "T2", dia: 8, shape: "Straight", length: 2350, count: 26, n: 1, dims: { B: 2350 }, notes: "Straight bottom bar (length)" },
  { element: "Tank", mark: "T3", dia: 8, shape: "Rectangle 2100x1600 + lap", length: 8200, count: 13, n: 1, dims: { A: 800, B: 2100, C: 1600 }, notes: "Wall perimeter closed ring + lap" },
  { element: "Tank", mark: "T4", dia: 8, shape: "L-bar 1000+300", length: 1300, count: 50, n: 1, dims: { B: 1000, C: 300 }, notes: "Wall starter L-bar (inner face)" },
  { element: "Tank", mark: "T5", dia: 8, shape: "L-bar 2050+400", length: 2450, count: 50, n: 1, dims: { B: 2050, C: 400 }, notes: "Wall full-height starter L-bar (outer face)" },
  { element: "Tank", mark: "T6", dia: 10, shape: "Straight", length: 1600, count: 4, n: 1, dims: { B: 1600 }, notes: "Top rim / stiffener straight bar (width)" },
  { element: "Tank", mark: "T7", dia: 10, shape: "Straight", length: 2100, count: 4, n: 1, dims: { B: 2100 }, notes: "Top rim / stiffener straight bar (length)" },
  { element: "Tank", mark: "T8", dia: 10, shape: "U-bar 150+330+320", length: 700, count: 21, n: 1, dims: { B: 150, C: 330, D: 320 }, notes: "Top rim edge U-bar" },
  { element: "Tank", mark: "T9", dia: 12, shape: "Straight", length: 1600, count: 4, n: 1, dims: { B: 1600 }, notes: "Corner / junction straight bar (width)" },
  { element: "Tank", mark: "T10", dia: 12, shape: "Straight", length: 2100, count: 4, n: 1, dims: { B: 2100 }, notes: "Corner / junction straight bar (length)" },
  { element: "Tank", mark: "T11", dia: 12, shape: "L-bar 1200+300", length: 1500, count: 7, n: 1, dims: { B: 1200, C: 300 }, notes: "Wall corner splice L-bar" },
  { element: "Tank", mark: "T12", dia: 12, shape: "Kinked bar", length: 2000, count: 4, n: 1, dims: { B: 2000 }, notes: KINKED_NOTE },

  // Member: Cover Slab (88.28 kg)
  { element: "Cover Slab", mark: "CS1", dia: 12, shape: "Straight + 75 hook each end (1600+150 = 1750)", length: 1750, count: 22, n: 1, dims: { B: 75, C: 1600, D: 75 }, notes: "Main slab bar with 75mm end hooks" },
  { element: "Cover Slab", mark: "CS2", dia: 12, shape: "Straight + 75 hook each end (2100+150 = 2250)", length: 2250, count: 16, n: 1, dims: { B: 75, C: 2100, D: 75 }, notes: "Cross slab bar with 75mm end hooks" },
  { element: "Cover Slab", mark: "CS3", dia: 16, shape: "Straight", length: 2000, count: 4, n: 1, dims: { B: 2000 }, notes: "Heavy duty trimmer bar along length" },
  { element: "Cover Slab", mark: "CS4", dia: 16, shape: "Straight", length: 1500, count: 4, n: 1, dims: { B: 1500 }, notes: "Heavy duty trimmer bar across width" },
];

/** 12.5 KL Monolithic Tank Schedule (client sheet, tank body 342.34 kg): Tank body 342.48 kg + Cover slab 150.00 kg */
export const MONOLITHIC_12_5KL_BARS: Bar[] = [
  // Member: Tank Body (342.38 kg)
  { element: "Tank", mark: "T1", dia: 8, shape: "Straight (bottom)", length: 2200, count: 44, n: 1, dims: { B: 2200 }, notes: "Straight bottom bar across width" },
  { element: "Tank", mark: "T2", dia: 8, shape: "Straight (bottom)", length: 3400, count: 36, n: 1, dims: { B: 3400 }, notes: "Straight bottom bar along length" },
  { element: "Tank", mark: "T3", dia: 8, shape: "L-bar 2450+400", length: 2850, count: 65, n: 1, dims: { B: 2450, C: 400 }, notes: "Outer wall full-height starter L-bar" },
  { element: "Tank", mark: "T4", dia: 8, shape: "L-bar 1000+300", length: 1500, count: 65, n: 1, dims: { B: 1000, C: 300 }, notes: "Inner wall starter L-bar (sheet: 300 + 1000, cut 1500)" },
  { element: "Tank", mark: "T5", dia: 8, shape: "Rectangle 3100x1900 + lap", length: 10800, count: 16, n: 1, dims: { A: 800, B: 3100, C: 1900 }, notes: "Wall perimeter closed ring + lap" },
  { element: "Tank", mark: "T6", dia: 10, shape: "Straight", length: 1900, count: 4, n: 1, dims: { B: 1900 }, notes: "Straight trimmer bar across width" },
  { element: "Tank", mark: "T7", dia: 10, shape: "Straight", length: 3100, count: 4, n: 1, dims: { B: 3100 }, notes: "Straight trimmer bar along length" },
  { element: "Tank", mark: "T8", dia: 10, shape: "U-bar 60+300+300", length: 700, count: 21, n: 1, dims: { B: 60, C: 300, D: 300 }, notes: "Wall top rim edge U-bar" },
  { element: "Tank", mark: "T9", dia: 12, shape: "Straight (inner top roof)", length: 1900, count: 4, n: 1, dims: { B: 1900 }, notes: "Inner top rim straight bar across width" },
  { element: "Tank", mark: "T10", dia: 12, shape: "Straight (inner top roof)", length: 3100, count: 4, n: 1, dims: { B: 3100 }, notes: "Inner top rim straight bar along length" },
  { element: "Tank", mark: "T11", dia: 12, shape: "Straight", length: 1500, count: 7, n: 1, dims: { B: 1500 }, notes: "Inner top rim straight bar" },
  { element: "Tank", mark: "T12", dia: 12, shape: "Straight", length: 1600, count: 4, n: 1, dims: { B: 1600 }, notes: "Stiffener straight bar across width" },
  { element: "Tank", mark: "T13", dia: 12, shape: "Straight", length: 2100, count: 4, n: 1, dims: { B: 2100 }, notes: "Stiffener straight bar along length" },
  { element: "Tank", mark: "T14", dia: 12, shape: "Kinked bar", length: 2000, count: 8, n: 1, dims: { B: 2000 }, notes: KINKED_NOTE },

  // Member: Cover Slab — ES-PL-02(S) schedule (see MONO_COVER_SLAB_3x1_8_BARS)
  ...MONO_COVER_SLAB_3x1_8_BARS,
];

/** @deprecated Superseded: the client's 10.5 KL bar sheet sums to ~335 kg for the tank body, not 290 kg. Kept only for reference; not used. */
export const VERIFIED_MONOLITHIC_10_5KL_BOQ = {
  tankBody: {
    steelKgByDia: { 8: 242.84, 10: 27.04, 12: 17.73 },
    totalSteelKg: 290.00,
    concreteM3: 3.06,
  },
  coverSlab: {
    steelKgByDia: { 12: 126.00, 16: 33.00 },
    totalSteelKg: 160.00,
    concreteM3: 0.96,
  },
  totalSteelKg: 450.00,
  totalConcreteM3: 4.02,
} as const;

/** 10.5 KL Monolithic Tank Schedule (HD 150 c/c, client sheet — no total written): Tank body 334.98 kg + Cover slab 150.00 kg */
export const MONOLITHIC_10_5KL_BARS: Bar[] = [
  // Member: Tank Body (10.5 KLD - Tank - HD @ 150 c/c)
  { element: "Tank", mark: "T1", dia: 8, shape: "Straight (bottom)", length: 3390, count: 30, n: 1, dims: { B: 3390 }, notes: "Straight bottom bar along length (150 c/c)" },
  { element: "Tank", mark: "T2", dia: 8, shape: "Straight (bottom)", length: 2190, count: 46, n: 1, dims: { B: 2190 }, notes: "Straight bottom bar across width (150 c/c)" },
  { element: "Tank", mark: "T3", dia: 8, shape: "L-bar 2070+400", length: 2460, count: 67, n: 1, dims: { B: 2070, C: 400 }, notes: "Outer wall full-height starter L-bar (150 c/c)" },
  { element: "Tank", mark: "T4", dia: 8, shape: "L-bar 1000+400", length: 1390, count: 67, n: 1, dims: { B: 1000, C: 400 }, notes: "Inner wall starter L-bar (150 c/c)" },
  { element: "Tank", mark: "T5", dia: 8, shape: "Rectangle 3100x1900 + lap", length: 10720, count: 16, n: 1, dims: { A: 800, B: 3100, C: 1900 }, notes: "Wall perimeter closed ring + lap" },
  { element: "Tank", mark: "T6", dia: 10, shape: "Straight", length: 1900, count: 6, n: 1, dims: { B: 1900 }, notes: "Top stiffener straight bar across width" },
  { element: "Tank", mark: "T7", dia: 10, shape: "Straight", length: 3100, count: 6, n: 1, dims: { B: 3100 }, notes: "Top stiffener straight bar along length" },
  { element: "Tank", mark: "T8", dia: 10, shape: "U-bar 500+60+500", length: 1020, count: 40, n: 1, dims: { B: 500, C: 60, D: 500 }, notes: "Wall top rim edge U-bar" },
  { element: "Tank", mark: "T9", dia: 12, shape: "Straight", length: 1900, count: 4, n: 1, dims: { B: 1900 }, notes: "Corner / top rim straight bar across width" },
  { element: "Tank", mark: "T10", dia: 12, shape: "Straight", length: 3100, count: 4, n: 1, dims: { B: 3100 }, notes: "Corner / top rim straight bar along length" },
  { element: "Tank", mark: "T11", dia: 12, shape: "L-bar 1000+600", length: 1550, count: 7, n: 1, dims: { B: 1000, C: 600 }, notes: "Corner splice L-bar" },
  { element: "Tank", mark: "T12", dia: 12, shape: "Kinked bar", length: 2000, count: 8, n: 1, dims: { B: 2000 }, notes: KINKED_NOTE },

  // Member: Cover Slab — ES-PL-02(S) schedule (see MONO_COVER_SLAB_3x1_8_BARS)
  ...MONO_COVER_SLAB_3x1_8_BARS,
];


export function getMonolithicTankBars(capacityKL: number): Bar[] {
  if (Math.abs(capacityKL - 6) <= 1) return MONOLITHIC_6KL_BARS;
  if (Math.abs(capacityKL - 10.5) <= 1) return MONOLITHIC_10_5KL_BARS;
  if (Math.abs(capacityKL - 12.5) <= 1.5) return MONOLITHIC_12_5KL_BARS;
  return MONOLITHIC_6KL_BARS;
}

/** Generates exact 3D placed rods for Monolithic Tanks */
export function getMonolithicTankRods(
  capacityKL: number,
  d: { L: number; W: number; H: number; t: number; tb: number; tr: number }
): Rod[] {
  const { L, W, H, t, tb, tr } = d;
  const is12 = Math.abs(capacityKL - 12.5) <= 1.5;
  const is10 = Math.abs(capacityKL - 10.5) <= 1;
  const is6 = !is12 && !is10;

  const rods: Rod[] = [];

  // ----------------------------------------------------
  // 1. TANK BODY 3D REBAR
  // ----------------------------------------------------
  if (is6) {
    // 6 KL Tank Body: L=2000, W=1500, H=2000
    // T1: 8mm Straight bottom bars (1850mm, 36 Nos) along y
    const xStep36 = (L + 2 * t - 160) / 35;
    for (let i = 0; i < 36; i++) {
      const x = -t + 80 + i * xStep36;
      rods.push({
        group: "Tank", dia: 8, set: "Horizontal", shape: "M_00", mark: "T1",
        desc: "8mm Straight Bottom Bar (1850mm)",
        pts: [[x, -t + 25, -tb + 30], [x, -t + 25 + 1850, -tb + 30]],
      });
    }

    // T2: 8mm Straight bottom bars (2350mm, 26 Nos) along x
    const yStep26 = (W + 2 * t - 160) / 25;
    for (let i = 0; i < 26; i++) {
      const y = -t + 80 + i * yStep26;
      rods.push({
        group: "Tank", dia: 8, set: "Horizontal", shape: "M_00", mark: "T2",
        desc: "8mm Straight Bottom Bar (2350mm)",
        pts: [[-t + 25, y, -tb + 40], [-t + 25 + 2350, y, -tb + 40]],
      });
    }

    // T3: 8mm Rectangle 2100x1600 + lap (8200mm, 13 Nos)
    const zStep13 = (H - 120) / 12;
    for (let i = 0; i < 13; i++) {
      const z = 60 + i * zStep13;
      rods.push({
        group: "Tank", dia: 8, set: "Links", shape: "Rectangle 2100x1600 + lap", mark: "T3",
        desc: "8mm Wall Perimeter Ring Tie (8200mm)",
        pts: [
          [-t + 25, -t + 25, z],
          [L + t - 25, -t + 25, z],
          [L + t - 25, W + t - 25, z],
          [-t + 25, W + t - 25, z],
          [-t + 25, -t + 25, z],
          [-t + 25, -t + 25 + 800, z],
        ],
      });
    }

    // T4: 8mm L-bar 1000+300 = 1300 (50 Nos)
    // Distributed around inner perimeter
    const nLong4 = 16, nShort4 = 9;
    const stepX4 = L / (nLong4 - 1), stepY4 = W / (nShort4 - 1);
    for (let i = 0; i < nLong4; i++) {
      const x = i * stepX4;
      rods.push({
        group: "Tank", dia: 8, set: "L-bars / Dowels", shape: "M_17A", mark: "T4",
        desc: "8mm L-Bar 1000+300 Inner Starter",
        pts: [[x, 300, -tb + 30], [x, 30, -tb + 30], [x, 30, 1000]],
      });
      rods.push({
        group: "Tank", dia: 8, set: "L-bars / Dowels", shape: "M_17A", mark: "T4",
        desc: "8mm L-Bar 1000+300 Inner Starter",
        pts: [[x, W - 300, -tb + 30], [x, W - 30, -tb + 30], [x, W - 30, 1000]],
      });
    }
    for (let i = 1; i < nShort4 - 1; i++) {
      const y = i * stepY4;
      rods.push({
        group: "Tank", dia: 8, set: "L-bars / Dowels", shape: "M_17A", mark: "T4",
        desc: "8mm L-Bar 1000+300 Inner Starter",
        pts: [[300, y, -tb + 30], [30, y, -tb + 30], [30, y, 1000]],
      });
      rods.push({
        group: "Tank", dia: 8, set: "L-bars / Dowels", shape: "M_17A", mark: "T4",
        desc: "8mm L-Bar 1000+300 Inner Starter",
        pts: [[L - 300, y, -tb + 30], [L - 30, y, -tb + 30], [L - 30, y, 1000]],
      });
    }

    // T5: 8mm L-bar 2050+400 = 2450 (50 Nos)
    // Distributed around outer perimeter (full height)
    for (let i = 0; i < nLong4; i++) {
      const x = i * stepX4;
      rods.push({
        group: "Tank", dia: 8, set: "L-bars / Dowels", shape: "M_17A", mark: "T5",
        desc: "8mm L-Bar 2050+400 Outer Full Height Starter",
        pts: [[x, 400, -tb + 30], [x, -t + 25, -tb + 30], [x, -t + 25, H - 30]],
      });
      rods.push({
        group: "Tank", dia: 8, set: "L-bars / Dowels", shape: "M_17A", mark: "T5",
        desc: "8mm L-Bar 2050+400 Outer Full Height Starter",
        pts: [[x, W - 400, -tb + 30], [x, W + t - 25, -tb + 30], [x, W + t - 25, H - 30]],
      });
    }
    for (let i = 1; i < nShort4 - 1; i++) {
      const y = i * stepY4;
      rods.push({
        group: "Tank", dia: 8, set: "L-bars / Dowels", shape: "M_17A", mark: "T5",
        desc: "8mm L-Bar 2050+400 Outer Full Height Starter",
        pts: [[400, y, -tb + 30], [-t + 25, y, -tb + 30], [-t + 25, y, H - 30]],
      });
      rods.push({
        group: "Tank", dia: 8, set: "L-bars / Dowels", shape: "M_17A", mark: "T5",
        desc: "8mm L-Bar 2050+400 Outer Full Height Starter",
        pts: [[L - 400, y, -tb + 30], [L + t - 25, y, -tb + 30], [L + t - 25, y, H - 30]],
      });
    }

    // T6 & T7: 10mm Straight (1600mm & 2100mm, 4 Nos each) at top rim
    rods.push(
      { group: "Tank", dia: 10, set: "Horizontal", shape: "M_00", mark: "T6", desc: "10mm Straight Top Stiffener", pts: [[-t + 30, -t / 2, H - 40], [-t + 30, W + t / 2, H - 40]] },
      { group: "Tank", dia: 10, set: "Horizontal", shape: "M_00", mark: "T6", desc: "10mm Straight Top Stiffener", pts: [[L + t - 30, -t / 2, H - 40], [L + t - 30, W + t / 2, H - 40]] },
      { group: "Tank", dia: 10, set: "Horizontal", shape: "M_00", mark: "T6", desc: "10mm Straight Top Stiffener", pts: [[-t + 30, -t / 2, H - 70], [-t + 30, W + t / 2, H - 70]] },
      { group: "Tank", dia: 10, set: "Horizontal", shape: "M_00", mark: "T6", desc: "10mm Straight Top Stiffener", pts: [[L + t - 30, -t / 2, H - 70], [L + t - 30, W + t / 2, H - 70]] },
      { group: "Tank", dia: 10, set: "Horizontal", shape: "M_00", mark: "T7", desc: "10mm Straight Top Stiffener", pts: [[-t / 2, -t + 30, H - 40], [L + t / 2, -t + 30, H - 40]] },
      { group: "Tank", dia: 10, set: "Horizontal", shape: "M_00", mark: "T7", desc: "10mm Straight Top Stiffener", pts: [[-t / 2, W + t - 30, H - 40], [L + t / 2, W + t - 30, H - 40]] },
      { group: "Tank", dia: 10, set: "Horizontal", shape: "M_00", mark: "T7", desc: "10mm Straight Top Stiffener", pts: [[-t / 2, -t + 30, H - 70], [L + t / 2, -t + 30, H - 70]] },
      { group: "Tank", dia: 10, set: "Horizontal", shape: "M_00", mark: "T7", desc: "10mm Straight Top Stiffener", pts: [[-t / 2, W + t - 30, H - 70], [L + t / 2, W + t - 30, H - 70]] },
    );

    // T8: 10mm U-bar 50+330+320 (700mm, 21 Nos) at top rim
    const uStep8 = (2 * (L + W)) / 21;
    for (let i = 0; i < 21; i++) {
      const pos = i * uStep8;
      let px = 0, py = 0, alongX = true;
      if (pos < L) { px = pos; py = -t / 2; alongX = true; }
      else if (pos < L + W) { px = L + t / 2; py = pos - L; alongX = false; }
      else if (pos < 2 * L + W) { px = 2 * L + W - pos; py = W + t / 2; alongX = true; }
      else { px = -t / 2; py = 2 * (L + W) - pos; alongX = false; }

      const p0: Vec3 = alongX ? [px, py - 35, H - 320] : [px - 35, py, H - 320];
      const p1: Vec3 = alongX ? [px, py - 35, H - 20] : [px - 35, py, H - 20];
      const p2: Vec3 = alongX ? [px, py + 35, H - 20] : [px + 35, py, H - 20];
      const p3: Vec3 = alongX ? [px, py + 35, H - 330] : [px + 35, py, H - 330];
      rods.push({ group: "Tank", dia: 10, set: "U-bars", shape: "M_17", mark: "T8", desc: "10mm Top Rim U-Bar", pts: [p0, p1, p2, p3] });
    }

    // T9 & T10: 12mm Straight (1600mm & 2100mm, 4 Nos each)
    rods.push(
      { group: "Tank", dia: 12, set: "Horizontal", shape: "M_00", mark: "T9", desc: "12mm Straight Corner Stiffener", pts: [[-t + 30, -t / 2, 40], [-t + 30, W + t / 2, 40]] },
      { group: "Tank", dia: 12, set: "Horizontal", shape: "M_00", mark: "T9", desc: "12mm Straight Corner Stiffener", pts: [[L + t - 30, -t / 2, 40], [L + t - 30, W + t / 2, 40]] },
      { group: "Tank", dia: 12, set: "Horizontal", shape: "M_00", mark: "T9", desc: "12mm Straight Corner Stiffener", pts: [[-t + 30, -t / 2, H / 2], [-t + 30, W + t / 2, H / 2]] },
      { group: "Tank", dia: 12, set: "Horizontal", shape: "M_00", mark: "T9", desc: "12mm Straight Corner Stiffener", pts: [[L + t - 30, -t / 2, H / 2], [L + t - 30, W + t / 2, H / 2]] },
      { group: "Tank", dia: 12, set: "Horizontal", shape: "M_00", mark: "T10", desc: "12mm Straight Corner Stiffener", pts: [[-t / 2, -t + 30, 40], [L + t / 2, -t + 30, 40]] },
      { group: "Tank", dia: 12, set: "Horizontal", shape: "M_00", mark: "T10", desc: "12mm Straight Corner Stiffener", pts: [[-t / 2, W + t - 30, 40], [L + t / 2, W + t - 30, 40]] },
      { group: "Tank", dia: 12, set: "Horizontal", shape: "M_00", mark: "T10", desc: "12mm Straight Corner Stiffener", pts: [[-t / 2, -t + 30, H / 2], [L + t / 2, -t + 30, H / 2]] },
      { group: "Tank", dia: 12, set: "Horizontal", shape: "M_00", mark: "T10", desc: "12mm Straight Corner Stiffener", pts: [[-t / 2, W + t - 30, H / 2], [L + t / 2, W + t - 30, H / 2]] },
    );

    // T11: 12mm L-bar 1200+300 = 1500 (7 Nos) at corners
    const cornerPts11: [number, number, 1 | -1, 1 | -1][] = [
      [-t + 25, -t + 25, 1, 1], [L + t - 25, -t + 25, -1, 1],
      [L + t - 25, W + t - 25, -1, -1], [-t + 25, W + t - 25, 1, -1],
      [-t + 25, -t + 25, 1, 1], [L + t - 25, -t + 25, -1, 1], [L + t - 25, W + t - 25, -1, -1]
    ];
    cornerPts11.forEach(([cx, cy, sx, sy], idx) => {
      const cz = 100 + idx * 250;
      rods.push({
        group: "Tank", dia: 12, set: "L-bars / Dowels", shape: "M_17A", mark: "T11",
        desc: "12mm Wall Corner Splice L-Bar",
        pts: [[cx + sx * 300, cy, cz], [cx, cy, cz], [cx, cy + sy * 1200, cz]],
      });
    });

    // T12: 12mm Kinked bar 2000 (4 Nos) lifting loops at 4 corners
    const liftCorners: [number, number][] = [[-t / 2, -t / 2], [L + t / 2, -t / 2], [L + t / 2, W + t / 2], [-t / 2, W + t / 2]];
    liftCorners.forEach(([lx, ly]) => {
      rods.push({
        group: "Tank", dia: 12, set: "Lifting bars", shape: "Shape 12", mark: "T12",
        desc: "12mm Kinked Lifting Loop (2000mm)",
        pts: [
          [lx, ly, H - 900],
          [lx, ly, H + 80],
          [lx + 40, ly + 40, H + 80],
          [lx + 40, ly + 40, H - 900],
        ],
      });
    });

    // ----------------------------------------------------
    // COVER SLAB 3D REBAR (6 KL)
    // ----------------------------------------------------
    // CS1: 12mm Straight + 75 hook (1750mm, 22 Nos) across width
    const cs1Step = (L + 2 * t - 100) / 21;
    for (let i = 0; i < 22; i++) {
      const x = -t + 50 + i * cs1Step;
      rods.push({
        group: "Cover Slab", dia: 12, set: "Horizontal", shape: "M_17", mark: "CS1",
        desc: "12mm Hooked Main Slab Bar (1750mm)",
        pts: [[x, -t + 25, H + 25], [x, -t + 25, H + tr - 25], [x, W + t - 25, H + tr - 25], [x, W + t - 25, H + 25]],
      });
    }

    // CS2: 12mm Straight + 75 hook (2250mm, 16 Nos) along length
    const cs2Step = (W + 2 * t - 100) / 15;
    for (let i = 0; i < 16; i++) {
      const y = -t + 50 + i * cs2Step;
      rods.push({
        group: "Cover Slab", dia: 12, set: "Horizontal", shape: "M_17", mark: "CS2",
        desc: "12mm Hooked Cross Slab Bar (2250mm)",
        pts: [[-t + 25, y, H + 25], [-t + 25, y, H + tr - 37], [L + t - 25, y, H + tr - 37], [L + t - 25, y, H + 25]],
      });
    }

    // CS3: 16mm Straight (2000mm, 4 Nos) along length
    for (let i = 0; i < 4; i++) {
      const y = W / 2 - 200 + i * 130;
      rods.push({
        group: "Cover Slab", dia: 16, set: "Edge bars", shape: "M_00", mark: "CS3",
        desc: "16mm Heavy Duty Straight Bar (2000mm)",
        pts: [[-t + 50, y, H + tr / 2], [-t + 50 + 2000, y, H + tr / 2]],
      });
    }

    // CS4: 16mm Straight (1500mm, 4 Nos) across width
    for (let i = 0; i < 4; i++) {
      const x = L / 2 - 200 + i * 130;
      rods.push({
        group: "Cover Slab", dia: 16, set: "Edge bars", shape: "M_00", mark: "CS4",
        desc: "16mm Heavy Duty Straight Bar (1500mm)",
        pts: [[x, -t + 50, H + tr / 2 + 16], [x, -t + 50 + 1500, H + tr / 2 + 16]],
      });
    }
  } else {
    // 10.5 KL (custom HD counts) and 12.5 KL Tanks: L=3000, W=1800, H=2000 / 2400
    const countT1 = is10 ? 30 : 44;
    const countT2 = is10 ? 46 : 36;
    const countL = is10 ? 67 : 65;
    const countT67 = is10 ? 6 : 4;
    const countU8 = is10 ? 40 : 21;

    // T1: 8mm Straight bottom bars across width
    const xStep44 = (L + 2 * t - 160) / Math.max(1, countT1 - 1);
    for (let i = 0; i < countT1; i++) {
      const x = -t + 80 + i * xStep44;
      rods.push({
        group: "Tank", dia: 8, set: "Horizontal", shape: "M_00", mark: "T1",
        desc: `8mm Straight Bottom Bar (${is10 ? "3390mm" : "2200mm"})`,
        pts: [[x, -t + 25, -tb + 30], [x, -t + 25 + 2200, -tb + 30]],
      });
    }

    // T2: 8mm Straight bottom bars along length
    const yStep36 = (W + 2 * t - 160) / Math.max(1, countT2 - 1);
    for (let i = 0; i < countT2; i++) {
      const y = -t + 80 + i * yStep36;
      rods.push({
        group: "Tank", dia: 8, set: "Horizontal", shape: "M_00", mark: "T2",
        desc: `8mm Straight Bottom Bar (${is10 ? "2190mm" : "3400mm"})`,
        pts: [[-t + 25, y, -tb + 40], [-t + 25 + 3400, y, -tb + 40]],
      });
    }

    // T3 & T4: 8mm L-bars
    const perimStep65 = (2 * (L + W)) / countL;
    for (let i = 0; i < countL; i++) {
      const pos = i * perimStep65;
      let px = 0, py = 0;
      if (pos < L) { px = pos; py = -t + 25; }
      else if (pos < L + W) { px = L + t - 25; py = pos - L; }
      else if (pos < 2 * L + W) { px = 2 * L + W - pos; py = W + t - 25; }
      else { px = -t + 25; py = 2 * (L + W) - pos; }

      // Outer L-bar
      rods.push({
        group: "Tank", dia: 8, set: "L-bars / Dowels", shape: "M_17A", mark: "T3",
        desc: is10 ? "8mm L-Bar 2070+400 Full Height Starter" : "8mm L-Bar 2450+400 Full Height Starter",
        pts: [[px, py < W / 2 ? py + 400 : py - 400, -tb + 30], [px, py, -tb + 30], [px, py, H - 30]],
      });
      // Inner L-bar
      rods.push({
        group: "Tank", dia: 8, set: "L-bars / Dowels", shape: "M_17A", mark: "T4",
        desc: is10 ? "8mm L-Bar 1000+400 Inner Starter" : "8mm L-Bar 1200+300 Inner Starter",
        pts: [[px, py < W / 2 ? py + (is10 ? 400 : 300) : py - (is10 ? 400 : 300), -tb + 30], [px, py, -tb + 30], [px, py, is10 ? 1000 : 1200]],
      });
    }

    // T5: 8mm Rectangle 3100x1900 + lap (16 Nos)
    const zStep16 = (H - 120) / 15;
    for (let i = 0; i < 16; i++) {
      const z = 60 + i * zStep16;
      rods.push({
        group: "Tank", dia: 8, set: "Links", shape: "Rectangle 3100x1900 + lap", mark: "T5",
        desc: `8mm Wall Perimeter Ring Tie (${is10 ? "10720mm" : "10800mm"})`,
        pts: [
          [-t + 25, -t + 25, z],
          [L + t - 25, -t + 25, z],
          [L + t - 25, W + t - 25, z],
          [-t + 25, W + t - 25, z],
          [-t + 25, -t + 25, z],
          [-t + 25, -t + 25 + 800, z],
        ],
      });
    }

    // T6 & T7: 10mm Straight (1900mm & 3100mm)
    for (let k = 0; k < countT67; k++) {
      const zOff = 40 + (k % 3) * 30;
      const onOtherSide = k % 2 === 1;
      rods.push(
        { group: "Tank", dia: 10, set: "Horizontal", shape: "M_00", mark: "T6", desc: "10mm Straight Stiffener", pts: [[onOtherSide ? L + t - 30 : -t + 30, -t / 2, H - zOff], [onOtherSide ? L + t - 30 : -t + 30, W + t / 2, H - zOff]] },
        { group: "Tank", dia: 10, set: "Horizontal", shape: "M_00", mark: "T7", desc: "10mm Straight Stiffener", pts: [[-t / 2, onOtherSide ? W + t - 30 : -t + 30, H - zOff], [L + t / 2, onOtherSide ? W + t - 30 : -t + 30, H - zOff]] },
      );
    }

    // T8: 10mm U-bar at top rim
    const uStep8_12 = (2 * (L + W)) / countU8;
    for (let i = 0; i < countU8; i++) {
      const pos = i * uStep8_12;
      let px = 0, py = 0, alongX = true;
      if (pos < L) { px = pos; py = -t / 2; alongX = true; }
      else if (pos < L + W) { px = L + t / 2; py = pos - L; alongX = false; }
      else if (pos < 2 * L + W) { px = 2 * L + W - pos; py = W + t / 2; alongX = true; }
      else { px = -t / 2; py = 2 * (L + W) - pos; alongX = false; }

      const drop = is10 ? 500 : 300;
      const p0: Vec3 = alongX ? [px, py - 35, H - drop] : [px - 35, py, H - drop];
      const p1: Vec3 = alongX ? [px, py - 35, H - 20] : [px - 35, py, H - 20];
      const p2: Vec3 = alongX ? [px, py + 35, H - 20] : [px + 35, py, H - 20];
      const p3: Vec3 = alongX ? [px, py + 35, H - drop] : [px + 35, py, H - drop];
      rods.push({ group: "Tank", dia: 10, set: "U-bars", shape: "M_17", mark: "T8", desc: "10mm Top Rim U-Bar", pts: [p0, p1, p2, p3] });
    }

    // T9 & T10: 12mm Straight inner top roof (1900mm & 3100mm, 4 Nos each)
    rods.push(
      { group: "Tank", dia: 12, set: "Horizontal", shape: "M_00", mark: "T9", desc: "12mm Straight Inner Top Bar", pts: [[-t + 30, 20, H - 50], [-t + 30, W - 20, H - 50]] },
      { group: "Tank", dia: 12, set: "Horizontal", shape: "M_00", mark: "T9", desc: "12mm Straight Inner Top Bar", pts: [[L + t - 30, 20, H - 50], [L + t - 30, W - 20, H - 50]] },
      { group: "Tank", dia: 12, set: "Horizontal", shape: "M_00", mark: "T9", desc: "12mm Straight Inner Top Bar", pts: [[-t + 30, 20, H - 90], [-t + 30, W - 20, H - 90]] },
      { group: "Tank", dia: 12, set: "Horizontal", shape: "M_00", mark: "T9", desc: "12mm Straight Inner Top Bar", pts: [[L + t - 30, 20, H - 90], [L + t - 30, W - 20, H - 90]] },
      { group: "Tank", dia: 12, set: "Horizontal", shape: "M_00", mark: "T10", desc: "12mm Straight Inner Top Bar", pts: [[20, -t + 30, H - 50], [L - 20, -t + 30, H - 50]] },
      { group: "Tank", dia: 12, set: "Horizontal", shape: "M_00", mark: "T10", desc: "12mm Straight Inner Top Bar", pts: [[20, W + t - 30, H - 50], [L - 20, W + t - 30, H - 50]] },
      { group: "Tank", dia: 12, set: "Horizontal", shape: "M_00", mark: "T10", desc: "12mm Straight Inner Top Bar", pts: [[20, -t + 30, H - 90], [L - 20, -t + 30, H - 90]] },
      { group: "Tank", dia: 12, set: "Horizontal", shape: "M_00", mark: "T10", desc: "12mm Straight Inner Top Bar", pts: [[20, W + t - 30, H - 90], [L - 20, W + t - 30, H - 90]] },
    );

    // T11: 12mm L-bar 1200+300 = 1500 (7 Nos)
    const cornerPts11_12: [number, number, 1 | -1, 1 | -1][] = [
      [-t + 25, -t + 25, 1, 1], [L + t - 25, -t + 25, -1, 1],
      [L + t - 25, W + t - 25, -1, -1], [-t + 25, W + t - 25, 1, -1],
      [-t + 25, -t + 25, 1, 1], [L + t - 25, -t + 25, -1, 1], [L + t - 25, W + t - 25, -1, -1]
    ];
    cornerPts11_12.forEach(([cx, cy, sx, sy], idx) => {
      const cz = 120 + idx * 300;
      rods.push({
        group: "Tank", dia: 12, set: "L-bars / Dowels", shape: "M_17A", mark: "T11",
        desc: "12mm Corner Splice L-Bar",
        pts: [[cx + sx * 300, cy, cz], [cx, cy, cz], [cx, cy + sy * 1200, cz]],
      });
    });

    // T12 & T13: 12mm Straight (1600mm & 2100mm, 4 Nos each)
    rods.push(
      { group: "Tank", dia: 12, set: "Horizontal", shape: "M_00", mark: "T12", desc: "12mm Stiffener Straight Bar", pts: [[-t + 30, 50, H / 3], [-t + 30, 50 + 1600, H / 3]] },
      { group: "Tank", dia: 12, set: "Horizontal", shape: "M_00", mark: "T12", desc: "12mm Stiffener Straight Bar", pts: [[L + t - 30, 50, H / 3], [L + t - 30, 50 + 1600, H / 3]] },
      { group: "Tank", dia: 12, set: "Horizontal", shape: "M_00", mark: "T12", desc: "12mm Stiffener Straight Bar", pts: [[-t + 30, 50, (2 * H) / 3], [-t + 30, 50 + 1600, (2 * H) / 3]] },
      { group: "Tank", dia: 12, set: "Horizontal", shape: "M_00", mark: "T12", desc: "12mm Stiffener Straight Bar", pts: [[L + t - 30, 50, (2 * H) / 3], [L + t - 30, 50 + 1600, (2 * H) / 3]] },
      { group: "Tank", dia: 12, set: "Horizontal", shape: "M_00", mark: "T13", desc: "12mm Stiffener Straight Bar", pts: [[50, -t + 30, H / 3], [50 + 2100, -t + 30, H / 3]] },
      { group: "Tank", dia: 12, set: "Horizontal", shape: "M_00", mark: "T13", desc: "12mm Stiffener Straight Bar", pts: [[50, W + t - 30, H / 3], [50 + 2100, W + t - 30, H / 3]] },
      { group: "Tank", dia: 12, set: "Horizontal", shape: "M_00", mark: "T13", desc: "12mm Stiffener Straight Bar", pts: [[50, -t + 30, (2 * H) / 3], [50 + 2100, -t + 30, (2 * H) / 3]] },
      { group: "Tank", dia: 12, set: "Horizontal", shape: "M_00", mark: "T13", desc: "12mm Stiffener Straight Bar", pts: [[50, W + t - 30, (2 * H) / 3], [50 + 2100, W + t - 30, (2 * H) / 3]] },
    );

    // T14: 12mm Kinked bar 2000 (8 Nos)
    const liftPts8: [number, number][] = [
      [-t / 2, -t / 2], [L / 2, -t / 2], [L + t / 2, -t / 2],
      [L + t / 2, W + t / 2], [L / 2, W + t / 2], [-t / 2, W + t / 2],
      [-t / 2, W / 2], [L + t / 2, W / 2]
    ];
    liftPts8.forEach(([lx, ly]) => {
      rods.push({
        group: "Tank", dia: 12, set: "Lifting bars", shape: "Shape 12", mark: "T14",
        desc: "12mm Kinked Lifting Loop (2000mm)",
        pts: [
          [lx, ly, H - 900],
          [lx, ly, H + 80],
          [lx + 40, ly + 40, H + 80],
          [lx + 40, ly + 40, H - 900],
        ],
      });
    });

    // ----------------------------------------------------
    // COVER SLAB 3D REBAR (12.5 KL & 10.5 KL)
    // ----------------------------------------------------
    // CS1: 12mm Straight + 75 hook (3300mm, 20 Nos) along length
    const cs1Step12 = (W + 2 * t - 100) / 19;
    for (let i = 0; i < 20; i++) {
      const y = -t + 50 + i * cs1Step12;
      rods.push({
        group: "Cover Slab", dia: 12, set: "Horizontal", shape: "M_17", mark: "CS1",
        desc: "12mm Hooked Main Slab Bar (3300mm)",
        pts: [[-t + 25, y, H + 25], [-t + 25, y, H + tr - 25], [L + t - 25, y, H + tr - 25], [L + t - 25, y, H + 25]],
      });
    }

    // CS2: 12mm Straight + 75 hook (2100mm, 32 Nos) across width
    const cs2Step12 = (L + 2 * t - 100) / 31;
    for (let i = 0; i < 32; i++) {
      const x = -t + 50 + i * cs2Step12;
      rods.push({
        group: "Cover Slab", dia: 12, set: "Horizontal", shape: "M_17", mark: "CS2",
        desc: "12mm Hooked Cross Slab Bar (2100mm)",
        pts: [[x, -t + 25, H + 25], [x, -t + 25, H + tr - 37], [x, W + t - 25, H + tr - 37], [x, W + t - 25, H + 25]],
      });
    }

    // CS3: 16mm Straight (3000mm, 4 Nos) along length
    for (let i = 0; i < 4; i++) {
      const y = W / 2 - 250 + i * 160;
      rods.push({
        group: "Cover Slab", dia: 16, set: "Edge bars", shape: "M_00", mark: "CS3",
        desc: "16mm Heavy Duty Straight Bar (3000mm)",
        pts: [[-t + 50, y, H + tr / 2], [-t + 50 + 3000, y, H + tr / 2]],
      });
    }

    // CS4: 16mm Straight (2000mm, 4 Nos) across width
    for (let i = 0; i < 4; i++) {
      const x = L / 2 - 250 + i * 160;
      rods.push({
        group: "Cover Slab", dia: 16, set: "Edge bars", shape: "M_00", mark: "CS4",
        desc: "16mm Heavy Duty Straight Bar (2000mm)",
        pts: [[x, -t + 50, H + tr / 2 + 16], [x, -t + 50 + 2000, H + tr / 2 + 16]],
      });
    }
  }

  return rods;
}

// =========================================================================
// 45 KL POST-TENSIONED TANK PRODUCTION BBS SCHEDULES (Client Verified)
// =========================================================================

/** 45 KL Rebar schedule for PW-02 (and PW-04): 393 bars, 553.41 kg */
export const PW02_45KL_ROWS: Bar[] = [
  { element: "PW-02", mark: "A", dia: 8, shape: "Rebar Shape 21", dims: { A: 141, B: 220, C: 80, D: 221, E: 135, G: 64 }, count: 26, n: 1, length: 790, notes: "Total: 20529mm, 8.11kg" },
  { element: "PW-02", mark: "B", dia: 8, shape: "M_T1", dims: { A: 83, B: 690, C: 248, D: 690, E: 248, G: 83 }, count: 22, n: 1, length: 1981, notes: "Total: 43589mm, 17.22kg" },
  { element: "PW-02", mark: "C", dia: 8, shape: "M_00", dims: { B: 3070 }, count: 100, n: 1, length: 3070, notes: "Total: 307000mm, 121.29kg" },
  { element: "PW-02", mark: "C1", dia: 8, shape: "M_00", dims: { B: 5570 }, count: 43, n: 1, length: 5570, notes: "Total: 239500mm, 94.62kg" },
  { element: "PW-02", mark: "D", dia: 10, shape: "M_17A", dims: { B: 500, C: 500 }, count: 75, n: 1, length: 979, notes: "Total: 73445mm, 45.34kg" },
  { element: "PW-02", mark: "D1", dia: 10, shape: "M_17A", dims: { B: 509, C: 496 }, count: 25, n: 1, length: 985, notes: "Total: 24617mm, 15.20kg" },
  { element: "PW-02", mark: "E", dia: 10, shape: "Rebar Shape 1", dims: { A: 469, B: 211, C: 169, D: 174, E: 410 }, count: 2, n: 1, length: 1351, notes: "Total: 2701mm, 1.67kg" },
  { element: "PW-02", mark: "E1", dia: 10, shape: "Rebar Shape 1", dims: { A: 467, B: 256, C: 90, D: 203, E: 481 }, count: 1, n: 1, length: 1414, notes: "Total: 1414mm, 0.87kg" },
  { element: "PW-02", mark: "F", dia: 10, shape: "M_T1", dims: { A: 96, B: 231, C: 120, D: 231, E: 120, G: 96 }, count: 3, n: 1, length: 826, notes: "Total: 2477mm, 1.53kg" },
  { element: "PW-02", mark: "F1", dia: 10, shape: "Rebar Shape 1", dims: { A: 278, B: 299, C: 90, D: 249, E: 353 }, count: 1, n: 1, length: 1184, notes: "Total: 1184mm, 0.73kg" },
  { element: "PW-02", mark: "G", dia: 10, shape: "Rebar Shape 1", dims: { A: 278, B: 248, C: 90, D: 198, E: 353 }, count: 5, n: 1, length: 1083, notes: "Total: 5413mm, 3.34kg" },
  { element: "PW-02", mark: "H", dia: 10, shape: "M_17", dims: { B: 1000, C: 51, D: 1000 }, count: 50, n: 1, length: 2016, notes: "Total: 100799mm, 62.23kg" },
  { element: "PW-02", mark: "I", dia: 12, shape: "M_17", dims: { B: 400, C: 65, D: 400 }, count: 2, n: 1, length: 818, notes: "Total: 1637mm, 1.46kg" },
  { element: "PW-02", mark: "I1", dia: 12, shape: "M_17", dims: { B: 400, C: 65, D: 400 }, count: 2, n: 1, length: 819, notes: "Total: 1638mm, 1.46kg" },
  { element: "PW-02", mark: "I2", dia: 12, shape: "M_17", dims: { B: 450, C: 69, D: 450 }, count: 2, n: 1, length: 923, notes: "Total: 1846mm, 1.64kg" },
  { element: "PW-02", mark: "J", dia: 16, shape: "M_17A", dims: { B: 3080, C: 1200 }, count: 6, n: 1, length: 4254, notes: "Total: 25522mm, 40.33kg" },
  { element: "PW-02", mark: "K", dia: 16, shape: "M_17A", dims: { B: 1190, C: 1200 }, count: 5, n: 1, length: 2364, notes: "Total: 11818mm, 18.68kg" },
  { element: "PW-02", mark: "L", dia: 16, shape: "Rebar Shape 8", dims: { A: 1190, B: 232, C: 230, D: 1200 }, count: 5, n: 1, length: 2773, notes: "Total: 13865mm, 21.91kg" },
  { element: "PW-02", mark: "L1", dia: 16, shape: "Rebar Shape 8", dims: { A: 3080, B: 232, C: 230, D: 1200 }, count: 6, n: 1, length: 4663, notes: "Total: 27978mm, 44.22kg" },
  { element: "PW-02", mark: "M", dia: 16, shape: "M_00", dims: { B: 690 }, count: 4, n: 1, length: 690, notes: "Total: 2760mm, 4.36kg" },
  { element: "PW-02", mark: "N", dia: 20, shape: "M_00", dims: { B: 2360 }, count: 2, n: 1, length: 2360, notes: "Total: 4719mm, 11.65kg" },
  { element: "PW-02", mark: "N1", dia: 20, shape: "M_00", dims: { B: 2400 }, count: 6, n: 1, length: 2400, notes: "Total: 14398mm, 35.55kg" },
];

/** 45 KL Rebar schedule for PW-01 (and PW-03): 255 bars, 266.70 kg */
export const PW01_45KL_ROWS: Bar[] = [
  { element: "PW-01", mark: "A", dia: 8, shape: "Rebar Shape 21", dims: { A: 175, B: 220, C: 80, D: 221, E: 135, G: 120 }, count: 13, n: 1, length: 879, notes: "Total: 11429mm, 4.52kg" },
  { element: "PW-01", mark: "B", dia: 8, shape: "Rebar Shape 6", dims: { A: 57, B: 161, C: 2592, D: 161, E: 57 }, count: 22, n: 1, length: 2962, notes: "Total: 65154mm, 25.74kg" },
  { element: "PW-01", mark: "C", dia: 8, shape: "M_00", dims: { B: 3070 }, count: 55, n: 1, length: 3070, notes: "Total: 168850mm, 66.71kg" },
  { element: "PW-01", mark: "C1", dia: 8, shape: "M_00", dims: { B: 3090 }, count: 8, n: 1, length: 3090, notes: "Total: 24720mm, 9.77kg" },
  { element: "PW-01", mark: "D", dia: 8, shape: "Rebar Shape 7", dims: { A: 55, B: 182, C: 2670, D: 182, E: 55 }, count: 22, n: 1, length: 3077, notes: "Total: 67703mm, 26.75kg" },
  { element: "PW-01", mark: "C", dia: 10, shape: "M_T1", dims: { A: 96, B: 190, C: 240, D: 190, E: 240, G: 96 }, count: 3, n: 1, length: 982, notes: "Total: 2947mm, 1.82kg" },
  { element: "PW-01", mark: "E", dia: 10, shape: "M_17", dims: { B: 445, C: 65, D: 445 }, count: 4, n: 1, length: 914, notes: "Total: 3657mm, 2.26kg" },
  { element: "PW-01", mark: "E1", dia: 10, shape: "M_17", dims: { B: 499, C: 65, D: 499 }, count: 24, n: 1, length: 1022, notes: "Total: 24523mm, 15.14kg" },
  { element: "PW-01", mark: "E2", dia: 10, shape: "M_17", dims: { B: 990, C: 51, D: 990 }, count: 28, n: 1, length: 1996, notes: "Total: 55887mm, 34.50kg" },
  { element: "PW-01", mark: "F", dia: 10, shape: "Rebar Shape 1", dims: { A: 199, B: 242, C: 106, D: 195, E: 160 }, count: 8, n: 1, length: 818, notes: "Total: 6548mm, 4.04kg" },
  { element: "PW-01", mark: "G", dia: 10, shape: "M_17A", dims: { B: 500, C: 500 }, count: 56, n: 1, length: 979, notes: "Total: 54839mm, 33.85kg" },
  { element: "PW-01", mark: "H", dia: 10, shape: "Rebar Shape 1", dims: { A: 413, B: 221, C: 178, D: 188, E: 365 }, count: 2, n: 1, length: 1282, notes: "Total: 2564mm, 1.58kg" },
  { element: "PW-01", mark: "I", dia: 12, shape: "M_17", dims: { B: 451, C: 65, D: 451 }, count: 2, n: 1, length: 921, notes: "Total: 1841mm, 1.64kg" },
  { element: "PW-01", mark: "I1", dia: 12, shape: "M_17", dims: { B: 450, C: 121, D: 450 }, count: 2, n: 1, length: 975, notes: "Total: 1949mm, 1.73kg" },
  { element: "PW-01", mark: "I2", dia: 12, shape: "M_17", dims: { B: 451, C: 64, D: 451 }, count: 2, n: 1, length: 920, notes: "Total: 1840mm, 1.64kg" },
  { element: "PW-01", mark: "J", dia: 20, shape: "M_00", dims: { B: 2690 }, count: 2, n: 1, length: 2690, notes: "Total: 5380mm, 13.28kg" },
  { element: "PW-01", mark: "K", dia: 20, shape: "M_17", dims: { B: 1068, C: 2330, D: 1068 }, count: 2, n: 1, length: 4400, notes: "Total: 8800mm, 21.73kg" },
];

/** 45 KL Rebar schedule for SS-02 cover slab: 89 bars, 409.56 kg (the 45 KL base is cast in situ) */
export const SS02_45KL_ROWS: Bar[] = [
  { element: "SS-02", mark: "A", dia: 8, shape: "M_T2", dims: { A: 81, B: 70, C: 235, D: 70, E: 235, G: 81 }, count: 11, n: 1, length: 670, notes: "Total: 7367mm, 2.91kg" },
  { element: "SS-02", mark: "A1", dia: 8, shape: "M_T2", dims: { A: 81, B: 70, C: 235, D: 70, E: 235, G: 81 }, count: 8, n: 1, length: 670, notes: "Total: 5357mm, 2.12kg" },
  { element: "SS-02", mark: "B", dia: 10, shape: "Rebar Shape 27", dims: { A: 600, B: 623, C: 429 }, count: 1, n: 1, length: 1641, notes: "Total: 1641mm, 1.01kg" },
  { element: "SS-02", mark: "C", dia: 10, shape: "M_00", dims: { B: 5185 }, count: 5, n: 1, length: 5185, notes: "Total: 25925mm, 16.00kg" },
  { element: "SS-02", mark: "C1", dia: 10, shape: "M_00", dims: { B: 6170 }, count: 14, n: 1, length: 6170, notes: "Total: 86380mm, 53.32kg" },
  { element: "SS-02", mark: "C2", dia: 10, shape: "M_00", dims: { B: 969 }, count: 2, n: 1, length: 969, notes: "Total: 1938mm, 1.20kg" },
  { element: "SS-02", mark: "C3", dia: 10, shape: "M_00", dims: { B: 765 }, count: 2, n: 1, length: 765, notes: "Total: 1530mm, 0.94kg" },
  { element: "SS-02", mark: "D", dia: 16, shape: "M_00", dims: { B: 1685 }, count: 5, n: 1, length: 1685, notes: "Total: 8425mm, 13.31kg" },
  { element: "SS-02", mark: "D1", dia: 16, shape: "M_00", dims: { B: 2670 }, count: 4, n: 1, length: 2670, notes: "Total: 10680mm, 16.88kg" },
  { element: "SS-02", mark: "D2", dia: 16, shape: "M_00", dims: { B: 6170 }, count: 2, n: 1, length: 6170, notes: "Total: 12340mm, 19.50kg" },
  { element: "SS-02", mark: "E", dia: 16, shape: "Rebar Shape 7", dims: { A: 1200, B: 70, C: 2670, D: 70, E: 1200 }, count: 35, n: 1, length: 5105, notes: "Total: 178668mm, 282.36kg" },
];

/** Scheduled weights on the 45KL client sheets, kg */
export const WEIGHTS_45KL = { "PW-01": 266.70, "PW-02": 553.41, "PW-03": 266.70, "PW-04": 553.41, "SS-02": 409.56, total: 2049.78 };

/** Returns scheduled bars for 45KL tank element */
export function get45KLPanelBars(panelId: string): Bar[] {
  if (panelId === "PW-01" || panelId === "PW-03") {
    return PW01_45KL_ROWS.map(b => ({ ...b, element: panelId }));
  }
  if (panelId === "PW-02" || panelId === "PW-04") {
    return PW02_45KL_ROWS.map(b => ({ ...b, element: panelId }));
  }
  if (panelId === "SS-02") {
    return SS02_45KL_ROWS.map(b => ({ ...b, element: "SS-02" }));
  }
  return [];
}

/** Returns all scheduled bars for 45KL tank */
export function getAll45KLTankBars(): Bar[] {
  return [
    ...PW01_45KL_ROWS.map(b => ({ ...b, element: "PW-01" })),
    ...PW02_45KL_ROWS.map(b => ({ ...b, element: "PW-02" })),
    ...PW01_45KL_ROWS.map(b => ({ ...b, element: "PW-03" })),
    ...PW02_45KL_ROWS.map(b => ({ ...b, element: "PW-04" })),
    ...SS02_45KL_ROWS.map(b => ({ ...b, element: "SS-02" })),
  ];
}

/** 50 KL = heavy-duty ES design (50 KL Tank HD drawings); these used to alias the 45 KL schedules, which was wrong. */
export const PW02_50KL_ROWS: Bar[] = esPieceBars("50KL HD", "PW-02");
export const PW01_50KL_ROWS: Bar[] = esPieceBars("50KL HD", "PW-01");
export const SS02_50KL_ROWS: Bar[] = esPieceBars("50KL HD", "SS-02");
export const WEIGHTS_50KL = {
  "PW-01": esPieceWeight("50KL HD", "PW-01"), "PW-02": esPieceWeight("50KL HD", "PW-02"),
  "PW-03": esPieceWeight("50KL HD", "PW-01"), "PW-04": esPieceWeight("50KL HD", "PW-02"),
  "SS-02": esPieceWeight("50KL HD", "SS-02"),
};
export function get50KLPanelBars(panelId: string): Bar[] {
  if (panelId === "PW-01" || panelId === "PW-03") return esPieceBars("50KL HD", "PW-01", panelId);
  if (panelId === "PW-02" || panelId === "PW-04") return esPieceBars("50KL HD", "PW-02", panelId);
  if (panelId === "SS-02") return esPieceBars("50KL HD", "SS-02");
  return [];
}
export const getAll50KLTankBars = (): Bar[] => esTankBars("50KL HD");

/** Generates exact 3D placed rods for 45KL Tank (PW-01, PW-02, PW-03, PW-04, Base slab) */
export function get45KLTankRods(d: { L: number; W: number; H: number; t: number; tb: number; proj: number }): Rod[] {
  const { L, W, H, t, tb, proj } = d;
  const c = 35; // cover mm
  const rods: Rod[] = [];

  // Panels geometry:
  // PW-04: front wall along X (x: -t, y: -t, w: L + t, d: t)
  // PW-02: back wall along X (x: 0, y: W, w: L + t, d: t)
  // PW-01: left wall along Y (x: -t, y: 0, w: t, d: W + t)
  // PW-03: right wall along Y (x: L, y: -t, w: t, d: W + t)

  // 1. PW-02 & PW-04 (Long Walls, length ~ L + t = 6200mm, height ~ 3070mm)
  const longPanels = [
    { id: "PW-02", x0: 0, y0: W, alongX: true, len: L + t },
    { id: "PW-04", x0: -t, y0: -t, alongX: true, len: L + t },
  ];
  longPanels.forEach(p => {
    const yMid = p.y0 + t / 2;
    // Mark C: 8mm vertical bars (3070mm, 100 Nos, 2 curtains of 50)
    const xStep50 = (p.len - 2 * c) / 49;
    for (let i = 0; i < 50; i++) {
      const x = p.x0 + c + i * xStep50;
      rods.push(
        { group: p.id, dia: 8, set: "Vertical", shape: "M_00", mark: "C", desc: "8mm Vertical Wall Bar", pts: [[x, p.y0 + c, -tb + c], [x, p.y0 + c, H - c]] },
        { group: p.id, dia: 8, set: "Vertical", shape: "M_00", mark: "C", desc: "8mm Vertical Wall Bar", pts: [[x, p.y0 + t - c, -tb + c], [x, p.y0 + t - c, H - c]] }
      );
    }
    // Mark C1: 8mm horizontal bars (5570mm, 43 Nos, distributed across height)
    const zStep43 = (H + tb - 2 * c) / 21;
    for (let i = 0; i < 21; i++) {
      const z = -tb + c + i * zStep43;
      rods.push(
        { group: p.id, dia: 8, set: "Horizontal", shape: "M_00", mark: "C1", desc: "8mm Horizontal Mesh Bar", pts: [[p.x0 + c, p.y0 + c + 10, z], [p.x0 + c + 5570, p.y0 + c + 10, z]] },
        { group: p.id, dia: 8, set: "Horizontal", shape: "M_00", mark: "C1", desc: "8mm Horizontal Mesh Bar", pts: [[p.x0 + c, p.y0 + t - c - 10, z], [p.x0 + c + 5570, p.y0 + t - c - 10, z]] }
      );
    }
    // Mark D & D1: 10mm L-bars (500+500, starter dowels into base, 100 Nos total)
    for (let i = 0; i < 50; i++) {
      const x = p.x0 + c + i * xStep50;
      rods.push(
        { group: p.id, dia: 10, set: "L-bars / Dowels", shape: "M_17A", mark: "D", desc: "10mm Starter Dowel L-Bar", pts: [[x, p.y0 + c, 500], [x, p.y0 + c, -tb + c], [x, p.y0 < W / 2 ? p.y0 - 500 : p.y0 + 500, -tb + c]] },
        { group: p.id, dia: 10, set: "L-bars / Dowels", shape: "M_17A", mark: "D1", desc: "10mm Starter Dowel L-Bar", pts: [[x, p.y0 + t - c, 500], [x, p.y0 + t - c, -tb + c], [x, p.y0 < W / 2 ? p.y0 - 500 : p.y0 + 500, -tb + c]] }
      );
    }
    // Mark H: 10mm U-bars (1000+51+1000, 50 Nos at wall top)
    for (let i = 0; i < 50; i++) {
      const x = p.x0 + c + i * xStep50;
      rods.push({
        group: p.id, dia: 10, set: "U-bars", shape: "M_17", mark: "H", desc: "10mm Wall Top U-Bar",
        pts: [[x, p.y0 + c, H - 1000], [x, p.y0 + c, H - c], [x, p.y0 + t - c, H - c], [x, p.y0 + t - c, H - 1000]],
      });
    }
    // Mark B: 8mm M_T1 links (22 Nos)
    const zStep22 = (H - 200) / 21;
    for (let i = 0; i < 22; i++) {
      const z = c + i * zStep22;
      rods.push({
        group: p.id, dia: 8, set: "Links", shape: "M_T1", mark: "B", desc: "8mm Closed Link (690x248)",
        pts: [[p.x0 + 100, p.y0 + c, z], [p.x0 + 790, p.y0 + c, z], [p.x0 + 790, p.y0 + t - c, z], [p.x0 + 100, p.y0 + t - c, z], [p.x0 + 100, p.y0 + c, z]],
      });
    }
    // Mark J & K: 16mm L-bars
    for (let i = 0; i < 6; i++) {
      const z = 200 + i * 400;
      rods.push({
        group: p.id, dia: 16, set: "L-bars / Dowels", shape: "M_17A", mark: "J", desc: "16mm Splice L-Bar",
        pts: [[p.x0 + p.len - c, yMid, z], [p.x0 + p.len - 3080, yMid, z], [p.x0 + p.len - 3080, yMid < W / 2 ? yMid + 1200 : yMid - 1200, z]],
      });
    }
  });

  // 2. PW-01 & PW-03 (Short Walls, length ~ W + t = 2700mm, height ~ 3070mm)
  const shortPanels = [
    { id: "PW-01", x0: -t, y0: 0, len: W + t },
    { id: "PW-03", x0: L, y0: -t, len: W + t },
  ];
  shortPanels.forEach(p => {
    const xMid = p.x0 + t / 2;
    // Mark C: 8mm vertical bars (3070mm, 55 Nos, 2 curtains of ~27)
    const yStep27 = (p.len - 2 * c) / 26;
    for (let i = 0; i < 27; i++) {
      const y = p.y0 + c + i * yStep27;
      rods.push(
        { group: p.id, dia: 8, set: "Vertical", shape: "M_00", mark: "C", desc: "8mm Vertical Wall Bar", pts: [[p.x0 + c, y, -tb + c], [p.x0 + c, y, H - c]] },
        { group: p.id, dia: 8, set: "Vertical", shape: "M_00", mark: "C", desc: "8mm Vertical Wall Bar", pts: [[p.x0 + t - c, y, -tb + c], [p.x0 + t - c, y, H - c]] }
      );
    }
    // Mark B & D: 8mm Shape 6 & 7 horizontal bars (22 Nos each)
    const zStep22 = (H + tb - 2 * c) / 21;
    for (let i = 0; i < 22; i++) {
      const z = -tb + c + i * zStep22;
      rods.push(
        { group: p.id, dia: 8, set: "Horizontal", shape: "Rebar Shape 6", mark: "B", desc: "8mm Horizontal Shape 6 Bar", pts: [[p.x0 + c + 10, p.y0 + c, z], [p.x0 + c + 10, p.y0 + p.len - c, z]] },
        { group: p.id, dia: 8, set: "Horizontal", shape: "Rebar Shape 7", mark: "D", desc: "8mm Horizontal Shape 7 Bar", pts: [[p.x0 + t - c - 10, p.y0 + c, z], [p.x0 + t - c - 10, p.y0 + p.len - c, z]] }
      );
    }
    // Mark G: 10mm L-bars (500+500, starter dowels into base, 56 Nos)
    for (let i = 0; i < 28; i++) {
      const y = p.y0 + c + i * yStep27;
      rods.push(
        { group: p.id, dia: 10, set: "L-bars / Dowels", shape: "M_17A", mark: "G", desc: "10mm Starter Dowel L-Bar", pts: [[p.x0 + c, y, 500], [p.x0 + c, y, -tb + c], [p.x0 < L / 2 ? p.x0 - 500 : p.x0 + 500, y, -tb + c]] },
        { group: p.id, dia: 10, set: "L-bars / Dowels", shape: "M_17A", mark: "G", desc: "10mm Starter Dowel L-Bar", pts: [[p.x0 + t - c, y, 500], [p.x0 + t - c, y, -tb + c], [p.x0 < L / 2 ? p.x0 - 500 : p.x0 + 500, y, -tb + c]] }
      );
    }
    // Mark E2: 10mm U-bars (990+51+990, 28 Nos at wall top)
    for (let i = 0; i < 28; i++) {
      const y = p.y0 + c + i * yStep27;
      rods.push({
        group: p.id, dia: 10, set: "U-bars", shape: "M_17", mark: "E2", desc: "10mm Wall Top U-Bar",
        pts: [[p.x0 + c, y, H - 990], [p.x0 + c, y, H - c], [p.x0 + t - c, y, H - c], [p.x0 + t - c, y, H - 990]],
      });
    }
    // Mark K: 20mm U-bar (1068+2330+1068, 2 Nos)
    rods.push(
      { group: p.id, dia: 20, set: "Edge bars", shape: "M_17", mark: "K", desc: "20mm Heavy Tie U-Bar", pts: [[xMid, p.y0 + c, H / 3], [xMid, p.y0 + c + 2330, H / 3], [xMid, p.y0 + c + 2330, H / 3 - 1068]] },
      { group: p.id, dia: 20, set: "Edge bars", shape: "M_17", mark: "K", desc: "20mm Heavy Tie U-Bar", pts: [[xMid, p.y0 + c, (2 * H) / 3], [xMid, p.y0 + c + 2330, (2 * H) / 3], [xMid, p.y0 + c + 2330, (2 * H) / 3 - 1068]] }
    );
  });

  // 3. Base Slab (SS-02 Schedule, 409.56 kg)
  // Slab dims: Lb = L + 2*(t + proj), Wb = W + 2*(t + proj)
  const xBase0 = -t - proj + c, xBase1 = L + t + proj - c;
  const yBase0 = -t - proj + c, yBase1 = W + t + proj - c;
  const zBot = -tb + c, zTop = -c;

  // Mark E: 16mm Shape 7 bars (5105mm, 35 Nos across width) with upturned legs A=1200, E=1200, C=2670
  const xStep35 = (xBase1 - xBase0) / 34;
  for (let i = 0; i < 35; i++) {
    const x = xBase0 + i * xStep35;
    rods.push({
      group: "Base slab", dia: 16, set: "Horizontal", shape: "Rebar Shape 7", mark: "E",
      desc: "16mm Base Slab Main Transverse Bar with Upturned Legs",
      pts: [[x, yBase0, zBot + 250], [x, yBase0, zBot], [x, yBase0 + 2670, zBot], [x, yBase0 + 2670, zBot + 250]],
    });
  }

  // Mark C1: 10mm straight bars (6170mm, 14 Nos along length)
  const yStep14 = (yBase1 - yBase0) / 13;
  for (let i = 0; i < 14; i++) {
    const y = yBase0 + i * yStep14;
    rods.push({
      group: "Base slab", dia: 10, set: "Horizontal", shape: "M_00", mark: "C1",
      desc: "10mm Base Slab Longitudinal Mesh Bar (6170mm)",
      pts: [[xBase0, y, zBot + 15], [xBase0 + 6170, y, zBot + 15]],
    });
  }

  // Mark D2: 16mm straight bars (6170mm, 2 Nos along length at top)
  rods.push(
    { group: "Base slab", dia: 16, set: "Horizontal", shape: "M_00", mark: "D2", desc: "16mm Base Slab Top Longitudinal Bar (6170mm)", pts: [[xBase0, yBase0 + 100, zTop - 15], [xBase0 + 6170, yBase0 + 100, zTop - 15]] },
    { group: "Base slab", dia: 16, set: "Horizontal", shape: "M_00", mark: "D2", desc: "16mm Base Slab Top Longitudinal Bar (6170mm)", pts: [[xBase0, yBase1 - 100, zTop - 15], [xBase0 + 6170, yBase1 - 100, zTop - 15]] }
  );

  // Mark C: 10mm straight bars (5185mm, 5 Nos)
  for (let i = 0; i < 5; i++) {
    const y = yBase0 + 200 + i * 300;
    rods.push({
      group: "Base slab", dia: 10, set: "Horizontal", shape: "M_00", mark: "C",
      desc: "10mm Base Slab Mesh Bar (5185mm)",
      pts: [[xBase0 + 500, y, zBot + 25], [xBase0 + 500 + 5185, y, zBot + 25]],
    });
  }

  // Mark A & A1: 8mm M_T2 links (19 Nos total around edges)
  const xStep19 = (xBase1 - xBase0) / 18;
  for (let i = 0; i < 19; i++) {
    const x = xBase0 + i * xStep19;
    rods.push({
      group: "Base slab", dia: 8, set: "Links", shape: "M_T2", mark: i < 11 ? "A" : "A1",
      desc: "8mm Base Slab Edge Closed Link (235x70)",
      pts: [[x, yBase0 + 20, zBot], [x, yBase0 + 255, zBot], [x, yBase0 + 255, zTop], [x, yBase0 + 20, zTop], [x, yBase0 + 20, zBot]],
    });
  }

  return rods;
}

export const get50KLTankRods = get45KLTankRods;


