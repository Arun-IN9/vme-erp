import { cutLength, type ShapeCode } from "./shapes";
import type { Bar } from "./engine";

export interface ElementHole {
  id: string;
  type: "circle" | "rect" | "cut" | "polygon";
  name: string;
  x: number; // distance from left edge to center in mm (or min-X for cut)
  y: number; // distance from bottom / invert to center in mm (or min-Y for cut)
  dia?: number; // for circular hole in mm (e.g. 110, 160, 200)
  width?: number; // for rectangular opening or run of angled cut in mm
  height?: number; // for rectangular opening or rise of angled cut in mm
  points?: [number, number][]; // vertex coordinates in mm for hand-drawn polygon
  pathD?: string; // SVG path data for hand-drawn freehand sketch
  notes?: string;
  isNotch?: boolean;
  edge?: "top" | "bottom" | "left" | "right" | null;
  corner?: "tl" | "tr" | "bl" | "br" | null;
  angle?: number; // degrees for angled corner cut, e.g. 65
  notchCorner?: "top-left" | "top-right" | "bottom-left" | "bottom-right" | "edge-top" | "edge-bottom" | "edge-left" | "edge-right";
  approved?: boolean; // Engineer approval override for rule checks
  customSpecs?: string[];
  trimmers?: {
    barDia: number; // e.g. 12
    topCount: number; // e.g. 2
    botCount: number; // e.g. 2
    sideCount: number; // e.g. 2
    diagonalCount: number; // e.g. 4
    anchorageLen: number; // e.g. 450
  };
}

export interface BBSBarItem {
  id: string;
  elementMark: string;
  mark: string;
  desc: string;
  dia: number;
  shape: ShapeCode;
  dims: Record<string, number>;
  count: number;
  cutLengthMm: number;
  totalLengthM: number;
  unitWeightKgM: number;
  totalWeightKg: number;
  isTrimmer?: boolean;
  notes?: string;
}

export interface CalculatedElementBBS {
  bars: BBSBarItem[];
  grossSteelKg: number;
  steelDeductionKg: number;
  trimmerAdditionKg: number;
  netSteelKg: number;
  grossVolumeM3: number;
  volumeDeductionM3: number;
  netVolumeM3: number;
  grossWeightTonnes: number;
  netWeightTonnes: number;
}

/**
 * Standard unit weight of rebar in kg/m: (dia^2) / 162
 */
export function getUnitWeightKgM(dia: number): number {
  return Number(((dia * dia) / 162).toFixed(3));
}

/**
 * Common engineering penetration presets
 */
export interface PenetrationPreset {
  id: string;
  label: string;
  category: string;
  type: "circle" | "rect" | "cut";
  dia?: number;
  width?: number;
  height?: number;
  desc: string;
  isNotch?: boolean;
  edge?: "top" | "bottom" | "left" | "right";
  corner?: "tl" | "tr" | "bl" | "br";
  angle?: number;
  notchCorner?: "top-left" | "top-right" | "bottom-left" | "bottom-right" | "edge-top" | "edge-bottom" | "edge-left" | "edge-right";
}

/**
 * Common engineering penetration presets grouped by industry-standard precast category
 */
export const PENETRATION_PRESETS: PenetrationPreset[] = [
  // ─── 1. MEP Pipes & Sleeves ──────────────────────────────────────────
  {
    id: "pipe-50",
    label: "Ø50 mm Electrical / Conduit Sleeve",
    category: "MEP Pipes & Sleeves",
    type: "circle",
    dia: 50,
    desc: "50mm PVC conduit sleeve for electrical & sensor wiring",
  },
  {
    id: "pipe-75",
    label: "Ø75 mm Scupper / Greywater Pipe",
    category: "MEP Pipes & Sleeves",
    type: "circle",
    dia: 75,
    desc: "75mm drain sleeve for rainwater scuppers & greywater",
  },
  {
    id: "pipe-100",
    label: "Ø100 mm Vent / Breather Pipe",
    category: "MEP Pipes & Sleeves",
    type: "circle",
    dia: 100,
    desc: "100mm ventilation / breather opening",
  },
  {
    id: "pipe-110",
    label: "Ø110 mm Inlet Pipe (DN100 / 4\" UPVC)",
    category: "MEP Pipes & Sleeves",
    type: "circle",
    dia: 110,
    desc: "Standard 110mm gravity inlet pipe sleeve",
  },
  {
    id: "pipe-160",
    label: "Ø160 mm Outlet Pipe (DN150 / 6\" UPVC)",
    category: "MEP Pipes & Sleeves",
    type: "circle",
    dia: 160,
    desc: "160mm UPVC drainage / main discharge pipe",
  },
  {
    id: "pipe-200",
    label: "Ø200 mm Drainage Sleeve (DN200 / 8\")",
    category: "MEP Pipes & Sleeves",
    type: "circle",
    dia: 200,
    desc: "200mm storm sewer / industrial sleeve",
  },
  {
    id: "pipe-250",
    label: "Ø250 mm Main Utility Duct (DN250 / 10\")",
    category: "MEP Pipes & Sleeves",
    type: "circle",
    dia: 250,
    desc: "250mm diameter bulk utility sleeve",
  },
  {
    id: "pipe-315",
    label: "Ø315 mm Trunk Sewer Pipe (DN300 / 12\")",
    category: "MEP Pipes & Sleeves",
    type: "circle",
    dia: 315,
    desc: "315mm external diameter main sewer pipe",
  },

  // ─── 2. Access Openings & Manholes ──────────────────────────────────
  {
    id: "mh-rect-300",
    label: "300 × 300 mm Inspection Handhole",
    category: "Access Openings & Manholes",
    type: "rect",
    width: 300,
    height: 300,
    desc: "Square MEP / chamber handhole inspection opening",
  },
  {
    id: "mh-dia-450",
    label: "Ø450 mm Circular Inspection Hatch",
    category: "Access Openings & Manholes",
    type: "circle",
    dia: 450,
    desc: "450mm circular cleanout & dip-stick inspection opening",
  },
  {
    id: "mh-rect-450",
    label: "450 × 450 mm Service Access Hatch",
    category: "Access Openings & Manholes",
    type: "rect",
    width: 450,
    height: 450,
    desc: "Compact personnel service access hatch",
  },
  {
    id: "mh-rect-600",
    label: "600 × 600 mm Square Manhole",
    category: "Access Openings & Manholes",
    type: "rect",
    width: 600,
    height: 600,
    desc: "Standard 600×600 inspection manhole",
  },
  {
    id: "mh-dia-600",
    label: "Ø600 mm Circular Manhole",
    category: "Access Openings & Manholes",
    type: "circle",
    dia: 600,
    desc: "600mm dia inspection manhole cover opening",
  },
  {
    id: "mh-rect-750",
    label: "750 × 750 mm Double-Seal Cover Hatch",
    category: "Access Openings & Manholes",
    type: "rect",
    width: 750,
    height: 750,
    desc: "750×750mm heavy-duty double seal chamber access",
  },
  {
    id: "mh-rect-900",
    label: "900 × 900 mm Pump & Equipment Hatch",
    category: "Access Openings & Manholes",
    type: "rect",
    width: 900,
    height: 900,
    desc: "Submersible pump and equipment removal hatch",
  },

  // ─── 3. Edge Notches & Bearing Pockets ──────────────────────────────
  {
    id: "notch-left-100",
    label: "100 × 200 mm Post-End Notch",
    category: "Edge Notches & Bearing Pockets",
    type: "rect",
    width: 100,
    height: 200,
    desc: "Post / column rebate interlocking slot",
    isNotch: true,
    edge: "left",
  },
  {
    id: "notch-bot-150",
    label: "150 × 100 mm Base Weep / Grout Notch",
    category: "Edge Notches & Bearing Pockets",
    type: "rect",
    width: 150,
    height: 100,
    desc: "Base flush weep notch / shear key grouting pocket",
    isNotch: true,
    edge: "bottom",
  },
  {
    id: "notch-top-200",
    label: "200 × 150 mm Top Edge Notch",
    category: "Edge Notches & Bearing Pockets",
    type: "rect",
    width: 200,
    height: 150,
    desc: "Top edge notch for pipe crossings or beam pockets",
    isNotch: true,
    edge: "top",
  },
  {
    id: "notch-top-250",
    label: "250 × 200 mm Beam Seat / Pocket Notch",
    category: "Edge Notches & Bearing Pockets",
    type: "rect",
    width: 250,
    height: 200,
    desc: "Precast beam bearing seat recess pocket",
    isNotch: true,
    edge: "top",
  },
  {
    id: "notch-top-300",
    label: "300 × 150 mm Coping / Tie-Beam Pocket",
    category: "Edge Notches & Bearing Pockets",
    type: "rect",
    width: 300,
    height: 150,
    desc: "Perimeter tie-beam or coping notch",
    isNotch: true,
    edge: "top",
  },

  // ─── 4. Corner Splays & Chamfers ─────────────────────────────────────
  {
    id: "cut-corner-200-45",
    label: "Angled Corner Cut (200mm @ 45° Chamfer)",
    category: "Corner Splays & Chamfers",
    type: "cut",
    width: 200,
    height: 200,
    angle: 45,
    corner: "br",
    desc: "Standard 45° corner chamfer cut",
  },
  {
    id: "cut-corner-300-45",
    label: "Angled Corner Cut (300mm @ 45° Haunch)",
    category: "Corner Splays & Chamfers",
    type: "cut",
    width: 300,
    height: 300,
    angle: 45,
    corner: "br",
    desc: "Wide 45° haunch / corner transition cut",
  },
  {
    id: "cut-corner-300-65",
    label: "Angled Corner Cut (300mm @ 65° Splay)",
    category: "Corner Splays & Chamfers",
    type: "cut",
    width: 300,
    height: 643,
    angle: 65,
    corner: "br",
    desc: "Angular chamfer corner cut at 65°",
  },
  {
    id: "notch-step-500",
    label: "Stepped Terrain Splay (500 × 300 mm)",
    category: "Corner Splays & Chamfers",
    type: "rect",
    width: 500,
    height: 300,
    desc: "Stepped foundation footing profile cut for sloping ground",
    isNotch: true,
    edge: "bottom",
  },

  // ─── 5. Doors, Windows & Louvers ─────────────────────────────────────
  {
    id: "arch-vent-300",
    label: "300 × 150 mm Ventilation Cut-Out",
    category: "Doors, Windows & Louvers",
    type: "rect",
    width: 300,
    height: 150,
    desc: "Wall louver ventilation opening",
  },
  {
    id: "arch-vent-600",
    label: "600 × 400 mm Exhaust Fan Opening",
    category: "Doors, Windows & Louvers",
    type: "rect",
    width: 600,
    height: 400,
    desc: "Wall-mounted industrial exhaust fan opening",
  },
  {
    id: "arch-grille-600",
    label: "600 × 600 mm Square Air Grille Opening",
    category: "Doors, Windows & Louvers",
    type: "rect",
    width: 600,
    height: 600,
    desc: "Standard 600×600 ventilation louver / grille",
  },
  {
    id: "arch-porthole-250",
    label: "Ø250 mm Decorative Round Porthole",
    category: "Doors, Windows & Louvers",
    type: "circle",
    dia: 250,
    desc: "Architectural decorative round opening",
  },
  {
    id: "arch-window-900",
    label: "900 × 1200 mm Window Opening",
    category: "Doors, Windows & Louvers",
    type: "rect",
    width: 900,
    height: 1200,
    desc: "Modular precast substation / cabin window opening",
  },
  {
    id: "arch-door-900",
    label: "900 × 2100 mm Standard Doorway Opening",
    category: "Doors, Windows & Louvers",
    type: "rect",
    width: 900,
    height: 2100,
    desc: "Single leaf personnel door opening",
    edge: "bottom",
  },
  {
    id: "arch-gate-1200",
    label: "1200 × 1800 mm Gate Opening",
    category: "Doors, Windows & Louvers",
    type: "rect",
    width: 1200,
    height: 1800,
    desc: "Passage / vehicle gate opening",
    edge: "bottom",
  },
  {
    id: "arch-servicedoor-1200",
    label: "1200 × 2100 mm Equipment Service Doorway",
    category: "Doors, Windows & Louvers",
    type: "rect",
    width: 1200,
    height: 2100,
    desc: "Wide equipment / utility service doorway",
    edge: "bottom",
  },

  // ─── 6. Lifting, Drainage & Infill Voids ──────────────────────────────
  {
    id: "void-lifting-50",
    label: "Ø50 mm Lifting Hole",
    category: "Lifting, Drainage & Infill Voids",
    type: "circle",
    dia: 50,
    desc: "Demag / clutch lifting anchor hole",
  },
  {
    id: "void-grout-75",
    label: "Ø75 mm Grout / Infill Core Hole",
    category: "Lifting, Drainage & Infill Voids",
    type: "circle",
    dia: 75,
    desc: "Vertical shear key / post-tension duct grout hole",
  },
  {
    id: "drain-scupper-150",
    label: "150 × 75 mm Scupper / Weep Slit",
    category: "Lifting, Drainage & Infill Voids",
    type: "rect",
    width: 150,
    height: 75,
    desc: "Drainage scupper slit for stormwater escape",
    isNotch: true,
    edge: "bottom",
  },
  {
    id: "drain-catchpit-400",
    label: "400 × 250 mm Catch-Pit Inlet",
    category: "Lifting, Drainage & Infill Voids",
    type: "rect",
    width: 400,
    height: 250,
    desc: "Catchment storm drain entry opening",
  },
  {
    id: "drain-gully-500",
    label: "500 × 300 mm Kerb Gully Chute Opening",
    category: "Lifting, Drainage & Infill Voids",
    type: "rect",
    width: 500,
    height: 300,
    desc: "Kerb drainage chute inlet for road runoff",
    edge: "bottom",
  },
];

/**
 * Calculate the exact Bar Bending Schedule (BBS) and concrete deductions
 * for any precast element (Compound Wall panel, Column, Footing, Drain unit)
 * when free-sketch holes / cutouts are added or modified.
 */
export function calculateElementBBSWithHoles(
  element: {
    mark: string;
    name?: string;
    length: number; // L in mm
    width: number;  // W/Depth in mm
    height: number; // H in mm
    thickness: number; // T in mm
    grade?: string;
    category?: string;
  },
  holes: ElementHole[]
): CalculatedElementBBS {
  const L = Math.max(100, Math.round(element.length));
  const H = Math.max(100, Math.round(element.height));
  const T = Math.max(40, Math.round(element.thickness || element.width || 100));
  const cat = (element.category || "").toLowerCase();
  const isCol = cat.includes("col") || cat.includes("post");
  const isFooting = cat.includes("footing") || cat.includes("pf");
  const isDrain = cat.includes("drain") || cat.includes("trough");
  const isSlab = cat.includes("slab") || (element.mark || "").startsWith("SS") || (element.name || "").toLowerCase().includes("slab");

  const effectiveW = isSlab ? Math.max(100, Math.round(element.width || 1000)) : T;
  const effectiveT = isSlab ? Math.max(40, Math.round(element.thickness || (element.height <= 350 ? element.height : 150) || 150)) : T;

  // Gross concrete volume
  const grossVolM3 = isSlab
    ? Number(((L * effectiveW * effectiveT) / 1e9).toFixed(4))
    : Number(((L * H * T) / 1e9).toFixed(4));
  let volDeductionM3 = 0;

  holes.forEach(h => {
    const penT = isSlab ? effectiveT : T;
    if (h.type === "circle" && h.dia) {
      const r = h.dia / 2;
      const holeVol = (Math.PI * r * r * penT) / 1e9;
      volDeductionM3 += holeVol;
    } else if (h.type === "rect" && h.width && h.height) {
      const holeVol = (h.width * h.height * penT) / 1e9;
      volDeductionM3 += holeVol;
    } else if (h.type === "cut" && h.width && h.height) {
      const holeVol = (0.5 * h.width * h.height * penT) / 1e9;
      volDeductionM3 += holeVol;
    } else if (h.type === "polygon") {
      let areaMm2 = 0;
      if (h.points && h.points.length >= 3) {
        let sum = 0;
        for (let i = 0; i < h.points.length; i++) {
          const [x1, y1] = h.points[i]!;
          const [x2, y2] = h.points[(i + 1) % h.points.length]!;
          sum += x1 * y2 - x2 * y1;
        }
        areaMm2 = Math.abs(sum) / 2;
      }
      if (!areaMm2 && h.width && h.height) {
        areaMm2 = h.width * h.height * 0.85;
      }
      const holeVol = (areaMm2 * penT) / 1e9;
      volDeductionM3 += holeVol;
    }
  });

  const netVolM3 = Math.max(0.005, Number((grossVolM3 - volDeductionM3).toFixed(4)));

  // Generate Base Reinforcement Grid for this element
  const bars: BBSBarItem[] = [];

  if (isCol) {
    // Column Reinforcement
    const mainDia = 16;
    const linkDia = 8;
    const mainCount = 4;
    const mainLen = H + 600; // includes foundation embedment
    const linkSpacing = 150;
    const linkCount = Math.max(4, Math.floor(H / linkSpacing));
    const linkPerimeter = 2 * (L - 60) + 2 * (T - 60) + 150; // closed link with hooks

    bars.push({
      id: "col-main",
      elementMark: element.mark,
      mark: "01",
      desc: "Vertical Main Longitudinal Bars Fe500D",
      dia: mainDia,
      shape: "M_00",
      dims: { B: mainLen },
      count: mainCount,
      cutLengthMm: mainLen,
      totalLengthM: Number(((mainCount * mainLen) / 1000).toFixed(2)),
      unitWeightKgM: getUnitWeightKgM(mainDia),
      totalWeightKg: Number((mainCount * (mainLen / 1000) * getUnitWeightKgM(mainDia)).toFixed(2)),
      notes: "Main vertical corner bars",
    });

    bars.push({
      id: "col-links",
      elementMark: element.mark,
      mark: "02",
      desc: "Confining Lateral Ties / Links @ 150 c/c",
      dia: linkDia,
      shape: "M_T2",
      dims: { A: L - 60, B: T - 60, C: 75 },
      count: linkCount,
      cutLengthMm: linkPerimeter,
      totalLengthM: Number(((linkCount * linkPerimeter) / 1000).toFixed(2)),
      unitWeightKgM: getUnitWeightKgM(linkDia),
      totalWeightKg: Number((linkCount * (linkPerimeter / 1000) * getUnitWeightKgM(linkDia)).toFixed(2)),
      notes: "Closed shear ties with 135° seismic hooks",
    });
  } else if (isFooting) {
    // Pocket Footing Grid
    const meshDia = 12;
    const meshSpacing = 125;
    const xCount = Math.max(3, Math.floor(L / meshSpacing));
    const yCount = Math.max(3, Math.floor(H / meshSpacing));
    const xLen = L - 80;
    const yLen = H - 80;

    bars.push({
      id: "ftg-mesh-x",
      elementMark: element.mark,
      mark: "F1",
      desc: "Bottom Mesh Longitudinal Bottom Layer",
      dia: meshDia,
      shape: "M_00",
      dims: { B: xLen },
      count: yCount,
      cutLengthMm: xLen,
      totalLengthM: Number(((yCount * xLen) / 1000).toFixed(2)),
      unitWeightKgM: getUnitWeightKgM(meshDia),
      totalWeightKg: Number((yCount * (xLen / 1000) * getUnitWeightKgM(meshDia)).toFixed(2)),
      notes: "Bottom reinforcing mat in X direction",
    });

    bars.push({
      id: "ftg-mesh-y",
      elementMark: element.mark,
      mark: "F2",
      desc: "Bottom Mesh Transverse Top Layer",
      dia: meshDia,
      shape: "M_00",
      dims: { B: yLen },
      count: xCount,
      cutLengthMm: yLen,
      totalLengthM: Number(((xCount * yLen) / 1000).toFixed(2)),
      unitWeightKgM: getUnitWeightKgM(meshDia),
      totalWeightKg: Number((xCount * (yLen / 1000) * getUnitWeightKgM(meshDia)).toFixed(2)),
      notes: "Bottom reinforcing mat in Y direction",
    });
  } else {
    // Wall Panel, Slab or Drain Unit
    const horizDia = 10;
    const vertDia = 8;
    const horizSpacing = 200;
    const vertSpacing = 200;
    const spanY = isSlab ? effectiveW : H;
    const numHoriz = Math.max(2, Math.floor(spanY / horizSpacing));
    const numVert = Math.max(2, Math.floor(L / vertSpacing));
    const horizLen = L - 50;
    const vertLen = spanY - 50;

    // Check bar intersections with holes to deduct steel length
    let horizDeductedM = 0;
    let vertDeductedM = 0;

    holes.forEach(h => {
      const hW = h.dia || h.width || 150;
      const hH = h.dia || h.height || 150;
      // Bars cut across hole
      const cutHCount = Math.max(1, Math.floor(hH / horizSpacing));
      const cutVCount = Math.max(1, Math.floor(hW / vertSpacing));
      horizDeductedM += (cutHCount * hW) / 1000;
      vertDeductedM += (cutVCount * hH) / 1000;
    });

    const netHorizLenM = Math.max(0.5, (numHoriz * horizLen) / 1000 - horizDeductedM);
    const netVertLenM = Math.max(0.5, (numVert * vertLen) / 1000 - vertDeductedM);

    bars.push({
      id: "panel-h",
      elementMark: element.mark,
      mark: "H1",
      desc: holes.length > 0 ? "Horizontal Reinforcement (Trimmings Deducted)" : "Horizontal Reinforcement Fe500D @ 200 c/c",
      dia: horizDia,
      shape: "M_00",
      dims: { B: horizLen },
      count: numHoriz,
      cutLengthMm: horizLen,
      totalLengthM: Number(netHorizLenM.toFixed(2)),
      unitWeightKgM: getUnitWeightKgM(horizDia),
      totalWeightKg: Number((netHorizLenM * getUnitWeightKgM(horizDia)).toFixed(2)),
      notes: holes.length > 0 ? `Deducted ${horizDeductedM.toFixed(2)}m for openings` : "Full-length horizontal grid bars",
    });

    bars.push({
      id: "panel-v",
      elementMark: element.mark,
      mark: "V1",
      desc: holes.length > 0 ? "Vertical Reinforcement (Trimmings Deducted)" : "Vertical Distribution Bars @ 200 c/c",
      dia: vertDia,
      shape: "M_00",
      dims: { B: vertLen },
      count: numVert,
      cutLengthMm: vertLen,
      totalLengthM: Number(netVertLenM.toFixed(2)),
      unitWeightKgM: getUnitWeightKgM(vertDia),
      totalWeightKg: Number((netVertLenM * getUnitWeightKgM(vertDia)).toFixed(2)),
      notes: holes.length > 0 ? `Deducted ${vertDeductedM.toFixed(2)}m for openings` : "Vertical face reinforcement",
    });

    if (isDrain) {
      // Drain Channel U-Stirrup / Links
      const uDia = 8;
      const uCount = Math.max(3, Math.floor(L / 250));
      const uLen = 2 * (H - 50) + (element.width || 600) + 100;
      bars.push({
        id: "drain-u-bar",
        elementMark: element.mark,
        mark: "U1",
        desc: "Modular U-Trough Closed Reinforcement Loop",
        dia: uDia,
        shape: "M_17",
        dims: { A: H - 50, B: element.width || 600, C: H - 50 },
        count: uCount,
        cutLengthMm: uLen,
        totalLengthM: Number(((uCount * uLen) / 1000).toFixed(2)),
        unitWeightKgM: getUnitWeightKgM(uDia),
        totalWeightKg: Number((uCount * (uLen / 1000) * getUnitWeightKgM(uDia)).toFixed(2)),
        notes: "Outer shell confining U-bar",
      });
    }
  }

  // Base Gross Steel
  const grossSteelKg = Number(bars.reduce((s, b) => s + b.totalWeightKg, 0).toFixed(2));
  let trimmerAdditionKg = 0;
  let steelDeductionKg = 0;

  // Add Trimmer Bars & Opening Details for each Hole
  holes.forEach((hole, hIdx) => {
    const holeIdx = hIdx + 1;
    const isCircle = hole.type === "circle";
    const hW = isCircle ? (hole.dia || 150) : (hole.width || 250);
    const hH = isCircle ? (hole.dia || 150) : (hole.height || 250);
    const trimmerDia = hole.trimmers?.barDia || 12;
    const unitWt = getUnitWeightKgM(trimmerDia);
    const anchorage = hole.trimmers?.anchorageLen || Math.max(350, Math.round(40 * trimmerDia)); // 40d anchorage

    // Deduct interrupted steel
    const dedKg = Number((((hW + hH) / 1000) * getUnitWeightKgM(10) * 1.5).toFixed(2));
    steelDeductionKg += dedKg;

    // 1. Horizontal Trimmer Bars (Top & Bottom)
    const horizTrimLen = Math.min(L - 40, hW + 2 * anchorage);
    const horizTrimCount = (hole.trimmers?.topCount || 2) + (hole.trimmers?.botCount || 2);
    const horizTrimWt = Number((horizTrimCount * (horizTrimLen / 1000) * unitWt).toFixed(2));
    trimmerAdditionKg += horizTrimWt;

    bars.push({
      id: `trim-h-${hole.id}`,
      elementMark: element.mark,
      mark: `TH-${String(holeIdx).padStart(2, "0")}`,
      desc: `Opening #${holeIdx} Top & Bottom Trimmer Bars (${hole.name || (isCircle ? `Ø${hW}mm` : `${hW}×${hH}mm`)})`,
      dia: trimmerDia,
      shape: "M_00",
      dims: { B: horizTrimLen },
      count: horizTrimCount,
      cutLengthMm: horizTrimLen,
      totalLengthM: Number(((horizTrimCount * horizTrimLen) / 1000).toFixed(2)),
      unitWeightKgM: unitWt,
      totalWeightKg: horizTrimWt,
      isTrimmer: true,
      notes: `IS 456 cl 26: 2T${trimmerDia} Top & 2T${trimmerDia} Bottom with ${anchorage}mm anchorage`,
    });

    // 2. Vertical Trimmer Bars (Left & Right)
    const vertTrimLen = Math.min(H - 40, hH + 2 * anchorage);
    const vertTrimCount = (hole.trimmers?.sideCount || 2) * 2; // 2 on left, 2 on right
    const vertTrimWt = Number((vertTrimCount * (vertTrimLen / 1000) * unitWt).toFixed(2));
    trimmerAdditionKg += vertTrimWt;

    bars.push({
      id: `trim-v-${hole.id}`,
      elementMark: element.mark,
      mark: `TV-${String(holeIdx).padStart(2, "0")}`,
      desc: `Opening #${holeIdx} Side Vertical Trimmer Bars`,
      dia: trimmerDia,
      shape: "M_00",
      dims: { B: vertTrimLen },
      count: vertTrimCount,
      cutLengthMm: vertTrimLen,
      totalLengthM: Number(((vertTrimCount * vertTrimLen) / 1000).toFixed(2)),
      unitWeightKgM: unitWt,
      totalWeightKg: vertTrimWt,
      isTrimmer: true,
      notes: `2T${trimmerDia} each side along jambs of opening`,
    });

    // 3. Corner Crack Control Bars (45° diagonal for rectangular openings)
    if (!isCircle) {
      const diagDia = 10;
      const diagLen = 650;
      const diagCount = hole.trimmers?.diagonalCount || 4;
      const diagWt = Number((diagCount * (diagLen / 1000) * getUnitWeightKgM(diagDia)).toFixed(2));
      trimmerAdditionKg += diagWt;

      bars.push({
        id: `trim-diag-${hole.id}`,
        elementMark: element.mark,
        mark: `CD-${String(holeIdx).padStart(2, "0")}`,
        desc: `Opening #${holeIdx} 45° Corner Crack Control Diagonal Bars`,
        dia: diagDia,
        shape: "M_00",
        dims: { B: diagLen },
        count: diagCount,
        cutLengthMm: diagLen,
        totalLengthM: Number(((diagCount * diagLen) / 1000).toFixed(2)),
        unitWeightKgM: getUnitWeightKgM(diagDia),
        totalWeightKg: diagWt,
        isTrimmer: true,
        notes: "45° diagonal bars across re-entrant corners to prevent shrinkage cracking",
      });
    } else {
      // Circular Core Stirrup / Enclosure Link
      const linkDia = 8;
      const linkPerim = Math.round(Math.PI * (hW + 60)) + 120;
      const linkCount = 2;
      const linkWt = Number((linkCount * (linkPerim / 1000) * getUnitWeightKgM(linkDia)).toFixed(2));
      trimmerAdditionKg += linkWt;

      bars.push({
        id: `trim-circ-${hole.id}`,
        elementMark: element.mark,
        mark: `CL-${String(holeIdx).padStart(2, "0")}`,
        desc: `Opening #${holeIdx} Core Sleeve Helical/Enclosure Link`,
        dia: linkDia,
        shape: "M_T2",
        dims: { A: hW + 40, B: hW + 40, C: 60 },
        count: linkCount,
        cutLengthMm: linkPerim,
        totalLengthM: Number(((linkCount * linkPerim) / 1000).toFixed(2)),
        unitWeightKgM: getUnitWeightKgM(linkDia),
        totalWeightKg: linkWt,
        isTrimmer: true,
        notes: "Circular sleeve reinforcement collar",
      });
    }
  });

  const netSteelKg = Number((grossSteelKg - steelDeductionKg + trimmerAdditionKg).toFixed(2));
  const concreteDensity = 2.45; // tonnes/m3
  const grossWeightTonnes = Number((grossVolM3 * concreteDensity + grossSteelKg / 1000).toFixed(3));
  const netWeightTonnes = Number((netVolM3 * concreteDensity + netSteelKg / 1000).toFixed(3));

  return {
    bars,
    grossSteelKg,
    steelDeductionKg: Number(steelDeductionKg.toFixed(2)),
    trimmerAdditionKg: Number(trimmerAdditionKg.toFixed(2)),
    netSteelKg,
    grossVolumeM3: grossVolM3,
    volumeDeductionM3: Number(volDeductionM3.toFixed(4)),
    netVolumeM3: netVolM3,
    grossWeightTonnes,
    netWeightTonnes,
  };
}
