/**
 * VME Precast Official Client Drawings Registry
 * Links standard tanks (15KL, 25KL, 30KL, 45KL, 50KL, 50KL HD, Unsize; monolithic 6 / 10.5 / 12.5 KL)
 * to their verified production drawings stored in public/drawings/pt-tank/ and public/drawings/monolithic-tank/
 */
import { ES_TANKS, findEsTank } from "./tank-es-schedules.ts";
import { MONO_STD_TANKS, findMonoStdTank } from "./tank-reference.ts";

export interface TankDrawingRef {
  sheetNo: string;
  title: string;
  type: "Mould" | "Reinforcement" | "BBS" | "Layout" | "Connection" | "Full Set";
  element: "PW-01" | "PW-02" | "PW-03" | "PW-04" | "SS-02" | "Cover Slab" | "Tank" | "General";
  url: string;
  fileName: string;
}

export interface TankModelDrawings {
  tankKey: string;
  name: string;
  capacityKL: number;
  clearDims: { L: number; W: number; H: number };
  drawings: TankDrawingRef[];
  combinedUrl?: string;
  construction?: "Post-tensioned" | "Monolithic";
}

/** Manholes as configured (manholesConfig JSON): sizes and, when given, positions on the cover. */
type MhCfg = { x?: number; y?: number; sizeL?: number; sizeW?: number };
function manholesOf(inputs?: Record<string, unknown>): MhCfg[] {
  const raw = inputs?.["manholesConfig"];
  if (!raw) return [];
  try { const v = typeof raw === "string" ? JSON.parse(raw) : raw; return Array.isArray(v) ? (v as MhCfg[]) : []; } catch { return []; }
}
/** Two openings neither in line along the length nor at the same end: the arrangement on the client's two-manhole drawing. */
function twoDiagonal(m: MhCfg[]): boolean {
  if (m.length !== 2) return false;
  const [a, b] = m as [MhCfg, MhCfg];
  if ([a.x, a.y, b.x, b.y].some(v => v === undefined || v === null || isNaN(Number(v)))) return false;
  const aw = Number(a.sizeL) || 600, ad = Number(a.sizeW) || 600, bw = Number(b.sizeL) || 600, bd = Number(b.sizeW) || 600;
  const ax = Number(a.x), ay = Number(a.y), bx = Number(b.x), by = Number(b.y);
  return !(ax < bx + bw && bx < ax + aw) && !(ay < by + bd && by < ay + ad);
}
/** Client cover slab with two manholes at opposite corners (VMEPP COVER SLAB 2 MANHOLE, ESP23078 ES-PL-02 rev 0,
 *  05-10-23), drawn for the 12.5 KL 3 × 1.8 m tank; the 10.5 KL tank shares that cover. */
const MONO_COVER_2MH: TankDrawingRef = {
  sheetNo: "COVER SLAB(M)",
  title: "ES-PL-02 Cover Slab 3x1.8m (10.5 / 12.5 KL) with two manholes (plan, section reinforcement)",
  type: "Reinforcement",
  element: "Cover Slab",
  url: "/drawings/monolithic-tank/12.5kl/ES-PL-02 Cover Slab 3x1.8m 2 Manholes.pdf",
  fileName: "MONO_3x1.8_ES-PL-02_2_Manholes.pdf",
};
const usesMonoCover2mh = (model: TankModelDrawings | null, inputs?: Record<string, unknown>) =>
  !!model && (model.tankKey === "12.5KL MONO" || model.tankKey === "10.5KL MONO") && twoDiagonal(manholesOf(inputs));

export const TANK_DRAWINGS_REGISTRY: Record<string, TankModelDrawings> = {
  "15KL": {
    tankKey: "15KL",
    name: "15KL Tank · PT",
    capacityKL: 15,
    clearDims: { L: 3000, W: 2500, H: 2000 },
    combinedUrl: "/drawings/pt-tank/15kl/15000L TANK PRODUCTION DRAWING COMBINED.pdf",
    drawings: [
      {
        sheetNo: "PW-01(M)",
        title: "PW-01 Short Wall Mould Drawing",
        type: "Mould",
        element: "PW-01",
        url: "/drawings/pt-tank/15kl/PW-01(M).pdf",
        fileName: "15KL_PW-01(M).pdf",
      },
      {
        sheetNo: "PW-01(R)",
        title: "PW-01 Short Wall Reinforcement Drawing",
        type: "Reinforcement",
        element: "PW-01",
        url: "/drawings/pt-tank/15kl/PW-01(R).pdf",
        fileName: "15KL_PW-01(R).pdf",
      },
      {
        sheetNo: "PW-01(S)",
        title: "PW-01 Short Wall Bar Bending Schedule (BBS)",
        type: "BBS",
        element: "PW-01",
        url: "/drawings/pt-tank/15kl/PW-01(S).pdf",
        fileName: "15KL_PW-01(S).pdf",
      },
      {
        sheetNo: "PW-02(M)",
        title: "PW-02 Long Wall Mould Drawing",
        type: "Mould",
        element: "PW-02",
        url: "/drawings/pt-tank/15kl/PW-02(M).pdf",
        fileName: "15KL_PW-02(M).pdf",
      },
      {
        sheetNo: "PW-02(R)",
        title: "PW-02 Long Wall Reinforcement Drawing",
        type: "Reinforcement",
        element: "PW-02",
        url: "/drawings/pt-tank/15kl/PW-02(R).pdf",
        fileName: "15KL_PW-02(R).pdf",
      },
      {
        sheetNo: "SS-02(M)",
        title: "SS-02 Base Slab Mould Drawing",
        type: "Mould",
        element: "SS-02",
        url: "/drawings/pt-tank/15kl/SS-02(M).pdf",
        fileName: "15KL_SS-02(M).pdf",
      },
      {
        sheetNo: "SS-02(R)",
        title: "SS-02 Base Slab Reinforcement Drawing",
        type: "Reinforcement",
        element: "SS-02",
        url: "/drawings/pt-tank/15kl/SS-02(R).pdf",
        fileName: "15KL_SS-02(R).pdf",
      },
      {
        sheetNo: "SS-02(S)",
        title: "SS-02 Base Slab Bar Bending Schedule",
        type: "BBS",
        element: "SS-02",
        url: "/drawings/pt-tank/15kl/SS-02(S).pdf",
        fileName: "15KL_SS-02(S).pdf",
      },
      {
        sheetNo: "ES-PL-01",
        title: "ES-PL-01 Tank General Arrangement & Details",
        type: "Layout",
        element: "General",
        url: "/drawings/pt-tank/15kl/ES-PL-01.pdf",
        fileName: "15KL_ES-PL-01.pdf",
      },
      {
        sheetNo: "ES-PL-02",
        title: "ES-PL-02 Connection Details",
        type: "Connection",
        element: "General",
        url: "/drawings/pt-tank/15kl/ES-PL-02.pdf",
        fileName: "15KL_ES-PL-02.pdf",
      },
      {
        sheetNo: "COMBINED",
        title: "Complete 15000L Production Drawing Combined Set",
        type: "Full Set",
        element: "General",
        url: "/drawings/pt-tank/15kl/15000L TANK PRODUCTION DRAWING COMBINED.pdf",
        fileName: "15000L_Combined_Production_Drawings.pdf",
      },
    ],
  },

  "25KL": {
    tankKey: "25KL",
    name: "25KL Tank · PT",
    capacityKL: 25,
    clearDims: { L: 3500, W: 2500, H: 3000 },
    combinedUrl: "/drawings/pt-tank/25kl/25000L TANK COMBINED.pdf",
    drawings: [
      {
        sheetNo: "PW-01(M)",
        title: "PW-01 Short Wall Mould Drawing (150mm Thk)",
        type: "Mould",
        element: "PW-01",
        url: "/drawings/pt-tank/25kl/PW-01(M).pdf",
        fileName: "25KL_PW-01(M).pdf",
      },
      {
        sheetNo: "PW-01(R)",
        title: "PW-01 Short Wall Reinforcement Drawing",
        type: "Reinforcement",
        element: "PW-01",
        url: "/drawings/pt-tank/25kl/PW-01(R).pdf",
        fileName: "25KL_PW-01(R).pdf",
      },
      {
        sheetNo: "PW-02(M)",
        title: "PW-02 Long Wall Mould Drawing",
        type: "Mould",
        element: "PW-02",
        url: "/drawings/pt-tank/25kl/PW-02(M).pdf",
        fileName: "25KL_PW-02(M).pdf",
      },
      {
        sheetNo: "PW-02(R)",
        title: "PW-02 Long Wall Reinforcement Drawing",
        type: "Reinforcement",
        element: "PW-02",
        url: "/drawings/pt-tank/25kl/PW-02(R).pdf",
        fileName: "25KL_PW-02(R).pdf",
      },
      {
        sheetNo: "SS-02(M)",
        title: "SS-02 Base Slab Mould Drawing",
        type: "Mould",
        element: "SS-02",
        url: "/drawings/pt-tank/25kl/SS-02(M).pdf",
        fileName: "25KL_SS-02(M).pdf",
      },
      {
        sheetNo: "ES-PL-01",
        title: "ES-PL-01 25000L Tank Details & Layout",
        type: "Layout",
        element: "General",
        url: "/drawings/pt-tank/25kl/ES-PL-01.pdf",
        fileName: "25KL_ES-PL-01.pdf",
      },
      {
        sheetNo: "COMBINED",
        title: "25000L Tank Combined Drawing Set",
        type: "Full Set",
        element: "General",
        url: "/drawings/pt-tank/25kl/25000L TANK COMBINED.pdf",
        fileName: "25000L_Combined_Drawings.pdf",
      },
      {
        sheetNo: "ES-PL-01-SOIL",
        title: "ES-PL-01 (3m Soil Filling on Top Slab - New Dowels)",
        type: "Layout",
        element: "General",
        url: "/drawings/pt-tank/25kl-soil/NEW Dowel Bar method/ES-PL-01 (1).pdf",
        fileName: "25KL_3mSoil_ES-PL-01.pdf",
      },
      {
        sheetNo: "SS-02(M)-SOIL",
        title: "SS-02(M) Base Slab (3m Soil Filling)",
        type: "Mould",
        element: "SS-02",
        url: "/drawings/pt-tank/25kl-soil/NEW Dowel Bar method/SS-02(M).pdf",
        fileName: "25KL_3mSoil_SS-02(M).pdf",
      },
      {
        sheetNo: "SS-02(R)-SOIL",
        title: "SS-02(R) Base Slab Reinf (3m Soil Filling)",
        type: "Reinforcement",
        element: "SS-02",
        url: "/drawings/pt-tank/25kl-soil/NEW Dowel Bar method/SS-02(R).pdf",
        fileName: "25KL_3mSoil_SS-02(R).pdf",
      },
    ],
  },

  "30KL": {
    tankKey: "30KL",
    name: "30KL Tank · PT",
    capacityKL: 30,
    clearDims: { L: 4000, W: 2500, H: 3000 },
    combinedUrl: "/drawings/pt-tank/30kl/30 KL Tank.pdf",
    drawings: [
      {
        sheetNo: "30KL-FULL",
        title: "30 KL Tank Full Drawing Set",
        type: "Full Set",
        element: "General",
        url: "/drawings/pt-tank/30kl/30 KL Tank.pdf",
        fileName: "30KL_Tank_Full_Set.pdf",
      },
    ],
  },

  "45KL": {
    tankKey: "45KL",
    name: "45KL Tank · PT (Verified BBS 2049.78 kg)",
    capacityKL: 45,
    clearDims: { L: 6000, W: 2500, H: 3000 },
    combinedUrl: "/drawings/pt-tank/45kl/45 KL Tank.pdf",
    drawings: [
      {
        sheetNo: "PW-01(M)",
        title: "PW-01 Short Wall Mould Drawing",
        type: "Mould",
        element: "PW-01",
        url: "/drawings/pt-tank/45kl/PW-01(M).pdf",
        fileName: "45KL_PW-01(M).pdf",
      },
      {
        sheetNo: "PW-01(R)",
        title: "PW-01 Short Wall Reinforcement Drawing",
        type: "Reinforcement",
        element: "PW-01",
        url: "/drawings/pt-tank/45kl/PW-01(R).pdf",
        fileName: "45KL_PW-01(R).pdf",
      },
      {
        sheetNo: "PW-01(S)",
        title: "PW-01 Short Wall Bar Bending Schedule (BBS)",
        type: "BBS",
        element: "PW-01",
        url: "/drawings/pt-tank/45kl/PW-01(S).pdf",
        fileName: "45KL_PW-01(S).pdf",
      },
      {
        sheetNo: "PW-02(M)",
        title: "PW-02 Long Wall Mould Drawing",
        type: "Mould",
        element: "PW-02",
        url: "/drawings/pt-tank/45kl/PW-02(M).pdf",
        fileName: "45KL_PW-02(M).pdf",
      },
      {
        sheetNo: "PW-02(R)",
        title: "PW-02 Long Wall Reinforcement Drawing",
        type: "Reinforcement",
        element: "PW-02",
        url: "/drawings/pt-tank/45kl/PW-02(R).pdf",
        fileName: "45KL_PW-02(R).pdf",
      },
      {
        sheetNo: "PW-02(S)",
        title: "PW-02 Long Wall Bar Bending Schedule (BBS)",
        type: "BBS",
        element: "PW-02",
        url: "/drawings/pt-tank/45kl/PW-02(S).pdf",
        fileName: "45KL_PW-02(S).pdf",
      },
      {
        sheetNo: "SS-02(M)",
        title: "SS-02 Base Slab Mould Drawing",
        type: "Mould",
        element: "SS-02",
        url: "/drawings/pt-tank/45kl/SS-02(M).pdf",
        fileName: "45KL_SS-02(M).pdf",
      },
      {
        sheetNo: "SS-02(R)",
        title: "SS-02 Base Slab Reinforcement Drawing",
        type: "Reinforcement",
        element: "SS-02",
        url: "/drawings/pt-tank/45kl/SS-02(R).pdf",
        fileName: "45KL_SS-02(R).pdf",
      },
      {
        sheetNo: "45KL-SS-02-MH",
        title: "45 KL SS-02(M) with 2 Man Holes",
        type: "Mould",
        element: "SS-02",
        url: "/drawings/pt-tank/45kl/45 KL SS-02(M)-2 Man hole.pdf",
        fileName: "45KL_SS-02(M)_2Manhole.pdf",
      },
      {
        sheetNo: "ES-PL-01",
        title: "ES-PL-01 Tank Details & Precast Layout",
        type: "Layout",
        element: "General",
        url: "/drawings/pt-tank/45kl/ES-PL-01.pdf",
        fileName: "45KL_ES-PL-01.pdf",
      },
      {
        sheetNo: "ES-SE-02",
        title: "ES-SE-02 Wall Footing Section",
        type: "Connection",
        element: "General",
        url: "/drawings/pt-tank/45kl/ES-SE-02.pdf",
        fileName: "45KL_ES-SE-02.pdf",
      },
      {
        sheetNo: "45-PL-01(M)",
        title: "45-PL-01 Layout Mould Drawing",
        type: "Layout",
        element: "General",
        url: "/drawings/pt-tank/45kl/45-PL-01 Layout(M).pdf",
        fileName: "45-PL-01_Layout(M).pdf",
      },
      {
        sheetNo: "45-PL-01(S)",
        title: "45-PL-01 Layout Steel Drawing",
        type: "Reinforcement",
        element: "General",
        url: "/drawings/pt-tank/45kl/45-PL-01 Layout (S).pdf",
        fileName: "45-PL-01_Layout(S).pdf",
      },
      {
        sheetNo: "COMBINED",
        title: "45 KL Complete Production Drawing Set",
        type: "Full Set",
        element: "General",
        url: "/drawings/pt-tank/45kl/45 KL Tank.pdf",
        fileName: "45KL_Tank_Full_Set.pdf",
      },
    ],
  },

  "50KL": {
    tankKey: "50KL",
    name: "50KL Tank · PT",
    capacityKL: 50,
    clearDims: { L: 6700, W: 2500, H: 3000 },
    drawings: [
      {
        sheetNo: "PW-01(M)",
        title: "PW-01 Short Wall Mould Drawing",
        type: "Mould",
        element: "PW-01",
        url: "/drawings/pt-tank/50kl/PW-01(M).pdf",
        fileName: "50KL_PW-01(M).pdf",
      },
      {
        sheetNo: "PW-01(R)",
        title: "PW-01 Short Wall Reinforcement Drawing",
        type: "Reinforcement",
        element: "PW-01",
        url: "/drawings/pt-tank/50kl/PW-01(R).pdf",
        fileName: "50KL_PW-01(R).pdf",
      },
      {
        sheetNo: "PW-01(S)",
        title: "PW-01 Short Wall Bar Bending Schedule (BBS)",
        type: "BBS",
        element: "PW-01",
        url: "/drawings/pt-tank/50kl/PW-01(S).pdf",
        fileName: "50KL_PW-01(S).pdf",
      },
      {
        sheetNo: "PW-02(M1)",
        title: "PW-02 Long Wall Mould Drawing (Type 1)",
        type: "Mould",
        element: "PW-02",
        url: "/drawings/pt-tank/50kl/PW-02(M1).pdf",
        fileName: "50KL_PW-02(M1).pdf",
      },
      {
        sheetNo: "PW-02(M2)",
        title: "PW-02 Long Wall Mould Drawing (Type 2)",
        type: "Mould",
        element: "PW-02",
        url: "/drawings/pt-tank/50kl/PW-02(M2).pdf",
        fileName: "50KL_PW-02(M2).pdf",
      },
      {
        sheetNo: "PW-02(R)",
        title: "PW-02 Long Wall Reinforcement Drawing",
        type: "Reinforcement",
        element: "PW-02",
        url: "/drawings/pt-tank/50kl/PW-02(R).pdf",
        fileName: "50KL_PW-02(R).pdf",
      },
      {
        sheetNo: "PW-02(S)",
        title: "PW-02 Long Wall Bar Bending Schedule (BBS)",
        type: "BBS",
        element: "PW-02",
        url: "/drawings/pt-tank/50kl/PW-02(S).pdf",
        fileName: "50KL_PW-02(S).pdf",
      },
      {
        sheetNo: "SS-02(M)",
        title: "SS-02 Base Slab Mould Drawing",
        type: "Mould",
        element: "SS-02",
        url: "/drawings/pt-tank/50kl/SS-02(M).pdf",
        fileName: "50KL_SS-02(M).pdf",
      },
      {
        sheetNo: "SS-02(R1)",
        title: "SS-02 Base Slab Reinforcement Drawing (Rev 1)",
        type: "Reinforcement",
        element: "SS-02",
        url: "/drawings/pt-tank/50kl/SS-02(R1).pdf",
        fileName: "50KL_SS-02(R1).pdf",
      },
      {
        sheetNo: "SS-02(R2)",
        title: "SS-02 Base Slab Reinforcement Drawing (Rev 2)",
        type: "Reinforcement",
        element: "SS-02",
        url: "/drawings/pt-tank/50kl/SS-02(R2).pdf",
        fileName: "50KL_SS-02(R2).pdf",
      },
      {
        sheetNo: "ES-PL-01",
        title: "ES-PL-01 50000L Tank Details & Layout",
        type: "Layout",
        element: "General",
        url: "/drawings/pt-tank/50kl/ES-PL-01.pdf",
        fileName: "50KL_ES-PL-01.pdf",
      },
      {
        sheetNo: "ES-PL-02",
        title: "ES-PL-02 Connection Details",
        type: "Connection",
        element: "General",
        url: "/drawings/pt-tank/50kl/ES-PL-02.pdf",
        fileName: "50KL_ES-PL-02.pdf",
      },
      {
        sheetNo: "ES-SE-02",
        title: "ES-SE-02 Foundation Section",
        type: "Connection",
        element: "General",
        url: "/drawings/pt-tank/50kl/ES-SE-02.pdf",
        fileName: "50KL_ES-SE-02.pdf",
      },
    ],
  },

  "50KL HD": {
    tankKey: "50KL HD",
    name: "50KL HD Tank · PT (Heavy Duty)",
    capacityKL: 50,
    clearDims: { L: 6700, W: 2500, H: 3000 },
    drawings: [
      {
        sheetNo: "PW-01(M)",
        title: "PW-01 Short Wall Mould Drawing (HD)",
        type: "Mould",
        element: "PW-01",
        url: "/drawings/pt-tank/50kl-hd/PW-01(M).pdf",
        fileName: "50KL_HD_PW-01(M).pdf",
      },
      {
        sheetNo: "PW-01(R)",
        title: "PW-01 Short Wall Reinforcement Drawing (HD)",
        type: "Reinforcement",
        element: "PW-01",
        url: "/drawings/pt-tank/50kl-hd/PW-01(R).pdf",
        fileName: "50KL_HD_PW-01(R).pdf",
      },
      {
        sheetNo: "PW-01(S)",
        title: "PW-01 Short Wall Bar Bending Schedule (HD)",
        type: "BBS",
        element: "PW-01",
        url: "/drawings/pt-tank/50kl-hd/PW-01(S).pdf",
        fileName: "50KL_HD_PW-01(S).pdf",
      },
      {
        sheetNo: "PW-02(M)",
        title: "PW-02 Long Wall Mould Drawing (HD)",
        type: "Mould",
        element: "PW-02",
        url: "/drawings/pt-tank/50kl-hd/PW-02(M).pdf",
        fileName: "50KL_HD_PW-02(M).pdf",
      },
      {
        sheetNo: "PW-02(R)",
        title: "PW-02 Long Wall Reinforcement Drawing (HD)",
        type: "Reinforcement",
        element: "PW-02",
        url: "/drawings/pt-tank/50kl-hd/PW-02(R).pdf",
        fileName: "50KL_HD_PW-02(R).pdf",
      },
      {
        sheetNo: "PW-02(S)",
        title: "PW-02 Long Wall Bar Bending Schedule (HD)",
        type: "BBS",
        element: "PW-02",
        url: "/drawings/pt-tank/50kl-hd/PW-02(S).pdf",
        fileName: "50KL_HD_PW-02(S).pdf",
      },
      {
        sheetNo: "SS-02(M)",
        title: "SS-02 Base Slab Mould Drawing (HD)",
        type: "Mould",
        element: "SS-02",
        url: "/drawings/pt-tank/50kl-hd/SS-02(M).pdf",
        fileName: "50KL_HD_SS-02(M).pdf",
      },
      {
        sheetNo: "SS-02(R)",
        title: "SS-02 Base Slab Reinforcement Drawing (HD)",
        type: "Reinforcement",
        element: "SS-02",
        url: "/drawings/pt-tank/50kl-hd/SS-02(R).pdf",
        fileName: "50KL_HD_SS-02(R).pdf",
      },
      {
        sheetNo: "ES-PL-01",
        title: "ES-PL-01 50000L Tank Details & Layout (HD)",
        type: "Layout",
        element: "General",
        url: "/drawings/pt-tank/50kl-hd/ES-PL-01.pdf",
        fileName: "50KL_HD_ES-PL-01.pdf",
      },
      {
        sheetNo: "ES-PL-02",
        title: "ES-PL-02 Connection Details (HD)",
        type: "Connection",
        element: "General",
        url: "/drawings/pt-tank/50kl-hd/ES-PL-02.pdf",
        fileName: "50KL_HD_ES-PL-02.pdf",
      },
      {
        sheetNo: "ES-SE-02",
        title: "ES-SE-02 Foundation Section (HD)",
        type: "Connection",
        element: "General",
        url: "/drawings/pt-tank/50kl-hd/ES-SE-02.pdf",
        fileName: "50KL_HD_ES-SE-02.pdf",
      },
    ],
  },

  "27KL": {
    tankKey: "27KL",
    name: "27KL Tank · Unsize",
    capacityKL: 27,
    clearDims: { L: 3500, W: 2500, H: 3100 },
    drawings: [
      {
        sheetNo: "PW-01(M)",
        title: "PW-01(M) Short Wall Mould Drawing (27000L)",
        type: "Mould",
        element: "PW-01",
        url: "/drawings/pt-tank/unsize/27 KL Tank/Final PDF/PW-01(M) - 27000-Layout1.pdf",
        fileName: "27KL_PW-01(M).pdf",
      },
      {
        sheetNo: "PW-01(R)",
        title: "PW-01(R) Short Wall Reinforcement Drawing",
        type: "Reinforcement",
        element: "PW-01",
        url: "/drawings/pt-tank/unsize/27 KL Tank/Final PDF/PW-01(R).pdf",
        fileName: "27KL_PW-01(R).pdf",
      },
      {
        sheetNo: "PW-02(M)",
        title: "PW-02(M) Long Wall Mould Drawing (27000L)",
        type: "Mould",
        element: "PW-02",
        url: "/drawings/pt-tank/unsize/27 KL Tank/Final PDF/PW-02(M) - 27000-Layout1.pdf",
        fileName: "27KL_PW-02(M).pdf",
      },
      {
        sheetNo: "PW-02(R)",
        title: "PW-02(R) Long Wall Reinforcement Drawing",
        type: "Reinforcement",
        element: "PW-02",
        url: "/drawings/pt-tank/unsize/27 KL Tank/Final PDF/PW-02(R).pdf",
        fileName: "27KL_PW-02(R).pdf",
      },
      {
        sheetNo: "SS-02(R)",
        title: "SS-02(R) Base Slab Reinforcement Drawing",
        type: "Reinforcement",
        element: "SS-02",
        url: "/drawings/pt-tank/unsize/27 KL Tank/Final PDF/27 KLD SS-02(R)[1]-Layout1.pdf",
        fileName: "27KL_SS-02(R).pdf",
      },
      {
        sheetNo: "ES-PL-01",
        title: "ES-PL-01 27000L Tank Details & Layout",
        type: "Layout",
        element: "General",
        url: "/drawings/pt-tank/unsize/27 KL Tank/Final PDF/ES-PL-01 - 27000 (2)-Layout1.pdf",
        fileName: "27KL_ES-PL-01.pdf",
      },
      {
        sheetNo: "Cover Slab",
        title: "27000L Cover Slab Drawing",
        type: "Mould",
        element: "Cover Slab",
        url: "/drawings/pt-tank/unsize/27 KL Tank/Final PDF/27000 (2)-Cover Slab.pdf",
        fileName: "27KL_Cover_Slab.pdf",
      },
    ],
  },

  "6KL MONO": {
    tankKey: "6KL MONO",
    name: "6KL Tank · Monolithic HD",
    capacityKL: 6,
    construction: "Monolithic",
    clearDims: { L: 2000, W: 1500, H: 2000 },
    drawings: [
      {
        sheetNo: "ES-PL-01",
        title: "ES-PL-01 2x1.5x2m-6KL Tank Plan, Section & Reinforcement",
        type: "Layout",
        element: "Tank",
        url: "/drawings/monolithic-tank/6kl/ES-PL-01 6KL Tank.pdf",
        fileName: "6KL_MONO_ES-PL-01.pdf",
      },
      {
        sheetNo: "TANK(M)",
        title: "ES-PL-01 2x1.5x2m-6KL Tank (plan, section, inserts)",
        type: "Mould",
        element: "Tank",
        url: "/drawings/monolithic-tank/6kl/ES-PL-01 6KL Tank.pdf",
        fileName: "6KL_MONO_ES-PL-01.pdf",
      },
      {
        sheetNo: "TANK(R)",
        title: "ES-PL-01 2x1.5x2m-6KL Tank Section Reinforcement",
        type: "Reinforcement",
        element: "Tank",
        url: "/drawings/monolithic-tank/6kl/ES-PL-01 6KL Tank.pdf",
        fileName: "6KL_MONO_ES-PL-01.pdf",
      },
      {
        sheetNo: "COVER SLAB(M)",
        title: "ES-PL-02 Cover Slab 2x1.5x2m-6KL (plan, section, inserts)",
        type: "Mould",
        element: "Cover Slab",
        url: "/drawings/monolithic-tank/6kl/ES-PL-02 6KL Cover Slab.pdf",
        fileName: "6KL_MONO_ES-PL-02.pdf",
      },
      {
        sheetNo: "COVER SLAB(R)",
        title: "ES-PL-02 Cover Slab 2x1.5x2m-6KL Reinforcement",
        type: "Reinforcement",
        element: "Cover Slab",
        url: "/drawings/monolithic-tank/6kl/ES-PL-02 6KL Cover Slab.pdf",
        fileName: "6KL_MONO_ES-PL-02.pdf",
      },
    ],
  },

  "10.5KL MONO": {
    tankKey: "10.5KL MONO",
    name: "10.5KL Tank · Monolithic HD",
    capacityKL: 10.5,
    construction: "Monolithic",
    clearDims: { L: 3000, W: 1800, H: 2000 },
    drawings: [
      {
        sheetNo: "ES-PL-01",
        title: "ES-PL-01 3x1.8x2m-10.5KL Tank Plan, Section & Reinforcement",
        type: "Layout",
        element: "Tank",
        url: "/drawings/monolithic-tank/10.5kl/ES-PL-01 10.5KL Tank.pdf",
        fileName: "10.5KL_MONO_ES-PL-01.pdf",
      },
      {
        sheetNo: "TANK(M)",
        title: "ES-PL-01 3x1.8x2m-10.5KL Tank (plan, section, inserts)",
        type: "Mould",
        element: "Tank",
        url: "/drawings/monolithic-tank/10.5kl/ES-PL-01 10.5KL Tank.pdf",
        fileName: "10.5KL_MONO_ES-PL-01.pdf",
      },
      {
        sheetNo: "TANK(R)",
        title: "ES-PL-01 3x1.8x2m-10.5KL Tank Section Reinforcement",
        type: "Reinforcement",
        element: "Tank",
        url: "/drawings/monolithic-tank/10.5kl/ES-PL-01 10.5KL Tank.pdf",
        fileName: "10.5KL_MONO_ES-PL-01.pdf",
      },
      {
        sheetNo: "COVER SLAB(M)",
        title: "ES-PL-02 Cover Slab 3x1.8m (10.5 / 12.5 KL) (plan, section, inserts)",
        type: "Mould",
        element: "Cover Slab",
        url: "/drawings/monolithic-tank/10.5kl/ES-PL-02 Cover Slab 3x1.8m.pdf",
        fileName: "10.5KL_MONO_ES-PL-02.pdf",
      },
      {
        sheetNo: "COVER SLAB(R)",
        title: "ES-PL-02 Cover Slab 3x1.8m (10.5 / 12.5 KL) Reinforcement",
        type: "Reinforcement",
        element: "Cover Slab",
        url: "/drawings/monolithic-tank/10.5kl/ES-PL-02 Cover Slab 3x1.8m.pdf",
        fileName: "10.5KL_MONO_ES-PL-02.pdf",
      },
      {
        sheetNo: "COVER SLAB(S)",
        title: "ES-PL-02(S) Cover Slab BBS 3x1.8m (10.5 / 12.5 KL)",
        type: "BBS",
        element: "Cover Slab",
        url: "/drawings/monolithic-tank/10.5kl/ES-PL-02(S) Cover Slab BBS 3x1.8m.pdf",
        fileName: "10.5KL_MONO_ES-PL-02(S).pdf",
      },
    ],
  },

  "12.5KL MONO": {
    tankKey: "12.5KL MONO",
    name: "12.5KL Tank · Monolithic HD",
    capacityKL: 12.5,
    construction: "Monolithic",
    clearDims: { L: 3000, W: 1800, H: 2400 },
    drawings: [
      {
        sheetNo: "ES-PL-01",
        title: "ES-PL-01 3x1.8x2.4m-12.5KL Tank Plan, Section & Reinforcement",
        type: "Layout",
        element: "Tank",
        url: "/drawings/monolithic-tank/12.5kl/ES-PL-01 12.5KL Tank.pdf",
        fileName: "12.5KL_MONO_ES-PL-01.pdf",
      },
      {
        sheetNo: "TANK(M)",
        title: "ES-PL-01 3x1.8x2.4m-12.5KL Tank (plan, section, inserts)",
        type: "Mould",
        element: "Tank",
        url: "/drawings/monolithic-tank/12.5kl/ES-PL-01 12.5KL Tank.pdf",
        fileName: "12.5KL_MONO_ES-PL-01.pdf",
      },
      {
        sheetNo: "TANK(R)",
        title: "ES-PL-01 3x1.8x2.4m-12.5KL Tank Section Reinforcement",
        type: "Reinforcement",
        element: "Tank",
        url: "/drawings/monolithic-tank/12.5kl/ES-PL-01 12.5KL Tank.pdf",
        fileName: "12.5KL_MONO_ES-PL-01.pdf",
      },
      {
        sheetNo: "COVER SLAB(M)",
        title: "ES-PL-02 Cover Slab 3x1.8m (10.5 / 12.5 KL) (plan, section, inserts)",
        type: "Mould",
        element: "Cover Slab",
        url: "/drawings/monolithic-tank/12.5kl/ES-PL-02 Cover Slab 3x1.8m.pdf",
        fileName: "12.5KL_MONO_ES-PL-02.pdf",
      },
      {
        sheetNo: "COVER SLAB(R)",
        title: "ES-PL-02 Cover Slab 3x1.8m (10.5 / 12.5 KL) Reinforcement",
        type: "Reinforcement",
        element: "Cover Slab",
        url: "/drawings/monolithic-tank/12.5kl/ES-PL-02 Cover Slab 3x1.8m.pdf",
        fileName: "12.5KL_MONO_ES-PL-02.pdf",
      },
      {
        sheetNo: "COVER SLAB(S)",
        title: "ES-PL-02(S) Cover Slab BBS 3x1.8m (10.5 / 12.5 KL)",
        type: "BBS",
        element: "Cover Slab",
        url: "/drawings/monolithic-tank/12.5kl/ES-PL-02(S) Cover Slab BBS 3x1.8m.pdf",
        fileName: "12.5KL_MONO_ES-PL-02(S).pdf",
      },
    ],
  },
};

/**
 * Identify matching standard tank drawings based on preset name or inputs
 */
export function findTankModelDrawings(
  presetOrCapacity?: string,
  inputs?: { length?: number; width?: number; height?: number }
): TankModelDrawings | null {
  if (presetOrCapacity) {
    const norm = presetOrCapacity.toUpperCase();
    if (norm.includes("MONOLITHIC") || norm.includes("MONO")) {
      if (norm.includes("12.5KL") || norm.includes("12.5 KL")) return TANK_DRAWINGS_REGISTRY["12.5KL MONO"] || null;
      if (norm.includes("10.5KL") || norm.includes("10.5 KL")) return TANK_DRAWINGS_REGISTRY["10.5KL MONO"] || null;
      if (/(^|[^0-9.])6 ?KL/.test(norm)) return TANK_DRAWINGS_REGISTRY["6KL MONO"] || null;
    }
    if (norm.includes("50KL HD") || (norm.includes("50KL") && norm.includes("HEAVY"))) {
      return TANK_DRAWINGS_REGISTRY["50KL HD"] || null;
    }
    // 50 KL is supplied as the heavy-duty (HD) design; the "50KL" (MD) set is kept for reference only.
    if (norm.includes("50KL")) return TANK_DRAWINGS_REGISTRY["50KL HD"] || null;
    if (norm.includes("45KL")) return TANK_DRAWINGS_REGISTRY["45KL"] || null;
    if (norm.includes("30KL")) return TANK_DRAWINGS_REGISTRY["30KL"] || null;
    if (norm.includes("27KL")) return TANK_DRAWINGS_REGISTRY["27KL"] || null;
    if (norm.includes("25KL")) return TANK_DRAWINGS_REGISTRY["25KL"] || null;
    if (norm.includes("15KL")) return TANK_DRAWINGS_REGISTRY["15KL"] || null;
  }

  // Fallback match by clear dimensions (exact: any other size is a customized tank and gets generated drawings)
  if (inputs?.length && inputs?.width && inputs?.height) {
    const { length: L, width: W, height: H } = inputs;
    for (const model of Object.values(TANK_DRAWINGS_REGISTRY)) {
      if (model.tankKey === "50KL") continue; // same size as 50KL HD; HD is the supplied design
      const cons = (inputs as any).construction;
      if (cons && (cons === "Monolithic") !== (model.construction === "Monolithic")) continue; // PT vs monolithic sets
      if (
        model.clearDims.L === Number(L) &&
        model.clearDims.W === Number(W) &&
        model.clearDims.H === Number(H)
      ) {
        return model;
      }
    }
  }

  return null;
}

/**
 * Checks whether user has entered customized dimensions differing from standard catalogue
 */
export function isCustomizedTank(inputs?: { length?: number; width?: number; height?: number; wallT?: number; baseT?: number; roofT?: number; baseProj?: number; tankHolesConfig?: any }): boolean {
  if (!inputs) return false;
  if (inputs.tankHolesConfig) {
    try {
      const parsed = typeof inputs.tankHolesConfig === "string" ? JSON.parse(inputs.tankHolesConfig) : inputs.tankHolesConfig;
      if (parsed && typeof parsed === "object") {
        for (const v of Object.values(parsed)) {
          if (Array.isArray(v) && v.length > 0) return true;
          if (v && typeof v === "object" && Array.isArray((v as any).holes) && (v as any).holes.length > 0) return true;
        }
      }
    } catch {}
  }
  if (!inputs?.length || !inputs?.width || !inputs?.height) return false;
  const match = findTankModelDrawings(undefined, inputs);
  if (!match) return true;
  // more than one manhole: the client's sheets show one, so the generated sheets (which draw every opening) apply — except
  // the 10.5 / 12.5 KL monolithic cover with two openings at opposite corners, which the client drew (MONO_COVER_2MH)
  if (manholesOf(inputs as Record<string, unknown>).length > 1 && !usesMonoCover2mh(match, inputs as Record<string, unknown>)) return true;
  // Monolithic standard size drawn by ES (ES-PL-01 / 02): other thicknesses, projection or cover overhang → generated sheets
  const monoKey = findMonoStdTank(Number(inputs.length), Number(inputs.width), Number(inputs.height));
  if (monoKey && match.construction === "Monolithic") {
    const m = MONO_STD_TANKS[monoKey];
    const given = (v: unknown) => v !== undefined && v !== null && v !== "" && !isNaN(Number(v));
    const differs = (v: unknown, want: number) => given(v) && Number(v) !== want;
    const ii = inputs as any;
    if (differs(inputs.wallT, m.wallT) || differs(inputs.baseT, m.baseT) || differs(inputs.roofT, m.roofT) || differs(inputs.baseProj, m.baseProj)
      || differs(ii.roofProjL, m.roofProj) || differs(ii.roofProjW, m.roofProj)) return true;
    return false;
  }
  // ES size with other wall / base / roof thicknesses or base projection: the bar schedule is re-dimensioned
  // (tank-es-schedules.ts), so the official drawings no longer apply and the sheets are generated.
  const esKey = findEsTank(Number(inputs.length), Number(inputs.width), Number(inputs.height));
  if (esKey) {
    const es = ES_TANKS[esKey];
    const differs = (v: unknown, want: number) => v !== undefined && v !== null && v !== "" && Number(v) > 0 && Number(v) !== want;
    const projDiffers = inputs.baseProj !== undefined && inputs.baseProj !== null && (inputs.baseProj as unknown) !== "" && !isNaN(Number(inputs.baseProj)) && Number(inputs.baseProj) !== es.baseProj;
    if (differs(inputs.wallT, es.wallT) || differs(inputs.baseT, es.baseT) || differs(inputs.roofT, es.roofT) || projDiffers) return true;
  }
  return false;
}

/**
 * Find exact matching client PDF drawing for a specific sheet number (e.g. "PW-01(M)")
 */
export function findOfficialDrawingForSheet(
  sheetNumber: string,
  modelDrawings: TankModelDrawings | null,
  inputs?: Record<string, unknown>
): TankDrawingRef | null {
  if (!modelDrawings || !sheetNumber) return null;
  const normSheet = sheetNumber.toUpperCase().replace(/\s+/g, "");
  // monolithic 3 × 1.8 cover with two diagonal manholes: the client's two-manhole drawing; its bar schedule is the
  // generated one (the client BBS sheet is for one opening)
  if (usesMonoCover2mh(modelDrawings, inputs) && normSheet.startsWith("COVERSLAB(")) {
    if (normSheet === "COVERSLAB(S)") return null;
    return { ...MONO_COVER_2MH, sheetNo: normSheet.replace("COVERSLAB", "COVER SLAB") };
  }

  // 1. Direct match
  const direct = modelDrawings.drawings.find(d =>
    d.sheetNo.toUpperCase().replace(/\s+/g, "") === normSheet
  );
  if (direct) return direct;

  // 2. Normalized prefix match
  const partial = modelDrawings.drawings.find(d => {
    const dNorm = d.sheetNo.toUpperCase();
    return (
      (normSheet.includes("PW-01(M)") && dNorm.includes("PW-01(M)")) ||
      (normSheet.includes("PW-01(R)") && dNorm.includes("PW-01(R)")) ||
      (normSheet.includes("PW-01(S)") && dNorm.includes("PW-01(S)")) ||
      (normSheet.includes("PW-02(M)") && dNorm.includes("PW-02(M)")) ||
      (normSheet.includes("PW-02(R)") && dNorm.includes("PW-02(R)")) ||
      (normSheet.includes("PW-02(S)") && dNorm.includes("PW-02(S)")) ||
      (normSheet.includes("SS-02(M)") && dNorm.includes("SS-02(M)")) ||
      (normSheet.includes("SS-02(R)") && dNorm.includes("SS-02(R)")) ||
      (normSheet.includes("SS-02(S)") && dNorm.includes("SS-02(S)")) ||
      (normSheet.includes("ES-PL-01") && dNorm.includes("ES-PL-01"))
    );
  });
  if (partial) return partial;

  // 3. Wall aliases: PW-03 uses PW-01 (identical short wall), PW-04 uses PW-02 (identical long wall)
  if (normSheet.includes("PW-03(M)")) {
    const m = modelDrawings.drawings.find(d => d.sheetNo.toUpperCase().includes("PW-01(M)"));
    if (m) return { ...m, sheetNo: "PW-03(M)" };
  }
  if (normSheet.includes("PW-03(R)")) {
    const m = modelDrawings.drawings.find(d => d.sheetNo.toUpperCase().includes("PW-01(R)"));
    if (m) return { ...m, sheetNo: "PW-03(R)" };
  }
  if (normSheet.includes("PW-03(S)")) {
    const m = modelDrawings.drawings.find(d => d.sheetNo.toUpperCase().includes("PW-01(S)"));
    if (m) return { ...m, sheetNo: "PW-03(S)" };
  }
  if (normSheet.includes("PW-04(M)")) {
    const m = modelDrawings.drawings.find(d => d.sheetNo.toUpperCase().includes("PW-02(M)"));
    if (m) return { ...m, sheetNo: "PW-04(M)" };
  }
  if (normSheet.includes("PW-04(R)")) {
    const m = modelDrawings.drawings.find(d => d.sheetNo.toUpperCase().includes("PW-02(R)"));
    if (m) return { ...m, sheetNo: "PW-04(R)" };
  }
  if (normSheet.includes("PW-04(S)")) {
    const m = modelDrawings.drawings.find(d => d.sheetNo.toUpperCase().includes("PW-02(S)"));
    if (m) return { ...m, sheetNo: "PW-04(S)" };
  }

  // 4. Slab aliases: SS-01 uses SS-02 drawings
  if (normSheet.includes("SS-01(M)")) {
    const m = modelDrawings.drawings.find(d => d.sheetNo.toUpperCase().includes("SS-02(M)"));
    if (m) return { ...m, sheetNo: "SS-01(M)" };
  }
  if (normSheet.includes("SS-01(R)")) {
    const m = modelDrawings.drawings.find(d => d.sheetNo.toUpperCase().includes("SS-02(R)"));
    if (m) return { ...m, sheetNo: "SS-01(R)" };
  }

  // 5. Fallback to combined full set if available
  if (modelDrawings.combinedUrl) {
    return {
      sheetNo: normSheet,
      title: `${normSheet} (${modelDrawings.name})`,
      type: "Full Set",
      element: "General",
      url: modelDrawings.combinedUrl,
      fileName: `${modelDrawings.tankKey}_Full_Set.pdf`,
    };
  }

  return null;
}

/**
 * Return all standard tanks as formatted StandardProduct objects for display in the Standard Products Catalog
 */
export function getAllStandardTankProducts(): any[] {
  return Object.values(TANK_DRAWINGS_REGISTRY).filter(model => model.tankKey !== "50KL").map(model => {
    const { L, W, H } = model.clearDims;
    const vol = Math.round(((L * W * H) / 1e9) * 100) / 100;
    const concreteVol = Math.round((vol * 0.28) * 100) / 100;
    const steelKg = Math.round(model.capacityKL * 46);
    const weightT = Math.round((concreteVol * 2.5) * 10) / 10;
    const mainDwg = model.drawings[0];

    return {
      id: `std-tank-${model.tankKey.toLowerCase().replace(/[^a-z0-9]/g, "-")}`,
      code: `PWT-${model.tankKey.replace(/\s+/g, "-")}`,
      name: `${model.name} (${model.capacityKL} KL)`,
      category: "Tanks",
      subCategory: "Precast Water Tank",
      price: model.capacityKL * 16500,
      unit: "unit",
      rate_type: "per_unit",
      capacity_litres: model.capacityKL * 1000,
      dimensions: `${L} × ${W} × ${H} mm`,
      concrete_grade: "M35",
      volume: concreteVol,
      steel_weight: steelKg / 1000, // MT (product library unit)
      steel_weight_kg: steelKg,
      weight: `${weightT} Tons`,
      surface_area: Math.round(((2 * (L + W) * H + L * W) / 1e6) * 10) / 10,
      load_rating: model.tankKey.includes("HD") ? "Heavy Duty (Traffic Load)" : "Standard Duty",
      features: model.construction === "Monolithic" ? "Monolithic Precast Tank (walls + base cast in one), Precast Cover Slab with Manhole, Precast Manhole Cover" : "Post-Tensioned Pinwheel Wall Panels (PW-01, PW-02), Precast Cover Slab (SS-02), Cast-in-situ Base",
      drawing_file_name: mainDwg?.fileName || `${model.tankKey}_Drawing.pdf`,
      drawing_file_url: model.combinedUrl || mainDwg?.url || "",
      drawing_number: mainDwg?.sheetNo || "ES-PL-01",
      drawing_title: `${model.name} Production Drawings`,
      drawings: model.drawings.map((d, idx) => ({
        id: `dwg-${model.tankKey}-${idx}`,
        title: d.title,
        type: (d.type === "Mould" ? "mould" : d.type === "Reinforcement" ? "steel" : d.type === "Layout" ? "tank_general" : "finished") as any,
        fileName: d.fileName,
        fileUrl: d.url,
        uploadedAt: "Verified Client Standard",
        elementMark: d.element,
      })),
      element_payload: [
        {
          mark: "PW-01",
          sub_type: "Water Tank Wall",
          grade: "M35",
          volume: Math.round((((W + 250) * 125 * (H + 150)) / 1e9) * 100) / 100,
          weight: Math.round((((W + 250) * 125 * (H + 150)) / 1e9) * 2.5 * 10) / 10,
          mould_dwg: "PW-01(M)",
          mould_file_name: `${model.tankKey}_PW-01(M).pdf`,
          mould_file_url: model.drawings.find(d => d.sheetNo.includes("PW-01(M)"))?.url || "",
          steel_dwg: "PW-01(R)",
          steel_file_name: `${model.tankKey}_PW-01(R).pdf`,
          steel_file_url: model.drawings.find(d => d.sheetNo.includes("PW-01(R)"))?.url || "",
          drawing_url: model.drawings.find(d => d.sheetNo.includes("PW-01(M)"))?.url || "",
        },
        {
          mark: "PW-02",
          sub_type: "Water Tank Wall",
          grade: "M35",
          volume: Math.round((((L + 125) * 125 * (H + 150)) / 1e9) * 100) / 100,
          weight: Math.round((((L + 125) * 125 * (H + 150)) / 1e9) * 2.5 * 10) / 10,
          mould_dwg: "PW-02(M)",
          mould_file_name: `${model.tankKey}_PW-02(M).pdf`,
          mould_file_url: model.drawings.find(d => d.sheetNo.includes("PW-02(M)"))?.url || "",
          steel_dwg: "PW-02(R)",
          steel_file_name: `${model.tankKey}_PW-02(R).pdf`,
          steel_file_url: model.drawings.find(d => d.sheetNo.includes("PW-02(R)"))?.url || "",
          drawing_url: model.drawings.find(d => d.sheetNo.includes("PW-02(M)"))?.url || "",
        },
        {
          mark: "SS-02",
          sub_type: "Water Tank Cover",
          grade: "M35",
          volume: Math.round(((L * W * 150) / 1e9) * 100) / 100,
          weight: Math.round(((L * W * 150) / 1e9) * 2.5 * 10) / 10,
          mould_dwg: "SS-02(M)",
          mould_file_name: `${model.tankKey}_SS-02(M).pdf`,
          mould_file_url: model.drawings.find(d => d.sheetNo.includes("SS-02(M)"))?.url || "",
          steel_dwg: "SS-02(R)",
          steel_file_name: `${model.tankKey}_SS-02(R).pdf`,
          steel_file_url: model.drawings.find(d => d.sheetNo.includes("SS-02(R)"))?.url || "",
          drawing_url: model.drawings.find(d => d.sheetNo.includes("SS-02(M)"))?.url || "",
        },
      ],
      specs: {
        dimensions: `${L} × ${W} × ${H} mm`,
        concreteGrade: "M35",
        volume: concreteVol,
        steelWeight: steelKg,
        weight: `${weightT} Tons`,
        surfaceArea: Math.round(((2 * (L + W) * H + L * W) / 1e6) * 10) / 10,
        loadRating: model.tankKey.includes("HD") ? "Heavy Duty (Traffic Load)" : "Standard Duty",
        features: model.construction === "Monolithic" ? "Monolithic Precast Tank (walls + base cast in one), Precast Cover Slab with Manhole, Precast Manhole Cover" : "Post-Tensioned Pinwheel Wall Panels (PW-01, PW-02), Precast Cover Slab (SS-02), Cast-in-situ Base",
        sourceModel: `${model.construction === "Monolithic" ? "Monolithic Tank" : "PT Tank"} — ${model.name}`,
        drawing_file_name: mainDwg?.fileName || `${model.tankKey}_Drawing.pdf`,
        drawing_file_url: model.combinedUrl || mainDwg?.url || "",
        drawing_number: mainDwg?.sheetNo || "ES-PL-01",
        drawing_title: `${model.name} Production Drawings`,
      },
    };
  });
}

