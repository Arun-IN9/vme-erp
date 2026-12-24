import { asPerM, fck, flexure, mesh, meshRods, spaced, type Rod, verdict, type Bar, type Box, type Check, type Inputs, type ProductModule, type Vec3 } from "../engine.ts";
import { shapedBar } from "../shapes.ts";

export type DrainPiece = {
  id: string;
  mark: string; // e.g. "UD-01", "UD-02 [Custom Ø160]", "UD-03"
  type: "standard" | "custom";
  customItemId?: string | undefined;
  length: number; // mm
  width?: number | undefined;
  depth?: number | undefined;
  wallT?: number | undefined;
  baseT?: number | undefined;
  coverT?: number | undefined;
  hasCover?: boolean | undefined;
  pipeHole?: string | undefined;
  holeFace?: string | undefined;
  holeX?: number | undefined;
  holeZ?: number | undefined;
  siteCut?: string | undefined;
  customBBS?: string | undefined;
  customNotes?: string | undefined;
  turnAngleDeg?: number | undefined;
  angle?: number | undefined;
  sideIdx?: number | undefined;
  sideName?: string | undefined;
  startChainageM?: number | undefined;
  endChainageM?: number | undefined;
};

export function getDefaultDrainPieces(i: Inputs): DrainPiece[] {
  const Lu = Number(i["unitLength"]) || 1500;
  const W = Number(i["width"]) || 600;
  const D = Number(i["depth"]) || 600;
  const run = Number(i["run"]) || 60000;
  const totalCount = Math.max(1, Math.min(6, Math.ceil(run / Lu)));
  
  const hasHole = i["pipeHole"] && i["pipeHole"] !== "None";
  const isMiter = i["siteCut"] === "45° Miter (End)";
  const isStep = i["siteCut"] === "Step-down (150mm)";
  
  const list: DrainPiece[] = [];
  for (let k = 0; k < totalCount; k++) {
    const isCustom0 = k === 0 && (hasHole || isMiter || isStep || i["customBBS"]);
    list.push({
      id: `dp-${k + 1}`,
      mark: isCustom0 ? `UD-${String(k + 1).padStart(2, "0")} (Custom)` : `UD-${String(k + 1).padStart(2, "0")}`,
      type: isCustom0 ? "custom" : "standard",
      length: isCustom0 && isMiter ? Lu - 200 : Lu,
      width: W,
      depth: D,
      pipeHole: isCustom0 ? String(i["pipeHole"] ?? "None") : "None",
      holeFace: isCustom0 ? String(i["holeFace"] ?? "Left wall") : "Left wall",
      holeX: isCustom0 ? Number(i["holeX"]) || Lu / 2 : Lu / 2,
      holeZ: isCustom0 ? Number(i["holeZ"]) || D / 2 : D / 2,
      siteCut: isCustom0 ? String(i["siteCut"] ?? "None") : "None",
      customBBS: isCustom0 && i["customBBS"] ? String(i["customBBS"]) : undefined,
    });
  }
  return list;
}

type In = {
  length?: number;
  run?: number;
  fgl?: number;
  invertLevel?: number;
  height?: number;
  depth?: number;
  width?: number;
  spacing?: number;
  unitLength?: number;
  gradient?: number;
  wallT?: number;
  baseT?: number;
  coverT?: number;
  load?: string;
  cover?: string;
  finish?: string;
  bearing?: number;
  grade?: string;
  pipeHole?: string;
  holeFace?: string;
  holeX?: number;
  holeZ?: number;
  siteCut?: string;
  customBBS?: string;
  piecesConfig?: string;
  baysConfig?: string;
  sidesConfig?: string;
};

// Company product list: [internal W, internal H, wall, cover slab width, cover slab thickness] mm.
// Cover slab width = W + one wall, i.e. it bears on half of each wall.
const MEDIUM: number[][] = [
  [600, 600, 75, 675, 75], [600, 750, 75, 675, 75], [600, 900, 75, 675, 75], [600, 1200, 100, 700, 75],
  [750, 600, 75, 825, 75], [750, 750, 75, 825, 75], [750, 900, 75, 825, 75], [750, 1200, 100, 850, 75],
  [900, 600, 100, 1000, 75], [900, 750, 100, 1000, 75], [900, 900, 100, 1000, 75], [900, 1200, 100, 1000, 75],
  [1200, 600, 100, 1300, 100], [1200, 750, 100, 1300, 100], [1200, 900, 100, 1300, 100], [1200, 1200, 100, 1300, 100],
];
const HEAVY: number[][] = [
  [600, 600, 100, 700, 150], [600, 750, 150, 750, 150], [600, 900, 150, 750, 150], [600, 1200, 150, 750, 150],
  ...[750, 900, 1200].flatMap(w => [600, 750, 900, 1200].map(h => [w, h, 150, w + 150, 175])),
];
const catalogue = [...MEDIUM.map(r => ["Medium duty", r] as const), ...HEAVY.map(r => ["Heavy duty", r] as const)].map(([duty, [width, depth, wall, coverW, coverT]]) => ({
  band: `USD-${width}x${depth}-${duty === "Heavy duty" ? "HD" : "MD"}`, duty, width: width!, depth: depth!, wall: wall!, coverW: coverW!, coverT: coverT!, source: "Product list (dimensions only)",
}));
// Reinforcement is not in the product list yet — placeholder bars by size, heavy duty steps up one row.
const reinforcement = [
  { upTo: 600, wallBars: "T10@150", baseBars: "T10@150", coverBars: "T10@150" },
  { upTo: 900, wallBars: "T10@125", baseBars: "T10@125", coverBars: "T12@150" },
  { upTo: 1200, wallBars: "T12@150", baseBars: "T12@150", coverBars: "T12@125" },
  { upTo: Infinity, wallBars: "T12@125", baseBars: "T12@125", coverBars: "T16@150" },
];
const loads: Record<string, { surcharge: number; wheel: number }> = { "Medium duty": { surcharge: 10, wheel: 25 }, "Heavy duty": { surcharge: 20, wheel: 57 } };
const COVER = 30, WASTAGE = 0.02, SHOWN = 6;
const presetName = (r: (typeof catalogue)[number]) => `Drain ${r.width / 1000} × ${r.depth / 1000} (${r.duty === "Heavy duty" ? "Heavy" : "Medium"} Duty)`;

export const drain: ProductModule = {
  key: "drain", name: "U-Shape Drain", code: "USD", status: "In development", defaultName: "Drain 0.6 × 0.6 MD",
  description: "Precast channel system with cover slabs in medium and heavy duty, per the company product list.",
  specs: ["32 standard sizes", "Cover slabs", "Medium / heavy duty", "Pipe sleeve & site cuts"],
  fields: [
    { key: "length", label: "Total length (Layout run)", unit: "mm", min: 1000, max: 2000000, step: 500 },
    { key: "fgl", label: "Finished Ground Level (FGL)", unit: "m", min: 0, max: 5000, step: 0.1 },
    { key: "invertLevel", label: "Invert Level (RL)", unit: "m", min: 0, max: 5000, step: 0.1 },
    { key: "depth", label: "Drain depth (FGL to Invert)", unit: "mm", min: 300, max: 3000, step: 25 },
    { key: "width", label: "Internal width", unit: "mm", min: 300, max: 2500, step: 25 },
    { key: "spacing", label: "Precast unit length c/c", unit: "mm", min: 500, max: 3000, step: 50 },
    { key: "gradient", label: "Invert gradient 1 in", min: 100, max: 2000 },
    { key: "wallT", label: "Wall thickness", unit: "mm", min: 60, max: 300, step: 5 },
    { key: "baseT", label: "Base slab thickness", unit: "mm", min: 75, max: 350, step: 5 },
    { key: "coverT", label: "Cover slab thickness", unit: "mm", min: 50, max: 300, step: 5 },
    { key: "load", label: "Duty / Traffic Load", options: ["Medium duty", "Heavy duty"] },
    { key: "finish", label: "Top cover slab", options: ["Cover slab", "None"] },
    { key: "bearing", label: "Safe bearing capacity", unit: "kN/m²", min: 50, max: 400 },
    { key: "grade", label: "Concrete grade", options: ["M35", "M40", "M30"] },
  ],
  defaults: {
    length: 60000,
    run: 60000,
    fgl: 100.0,
    invertLevel: 99.4,
    depth: 600,
    height: 600,
    width: 600,
    spacing: 1500,
    unitLength: 1500,
    wallT: 75,
    baseT: 100,
    coverT: 75,
    load: "Medium duty",
    finish: "Cover slab",
    cover: "Yes",
    bearing: 100,
    gradient: 500,
    grade: "M35",
  },
  presets: catalogue.map(r => ({
    name: presetName(r),
    inputs: {
      length: 60000,
      run: 60000,
      width: r.width,
      depth: r.depth,
      height: r.depth,
      wallT: r.wall,
      baseT: r.wall + 25,
      coverT: r.coverT,
      load: r.duty,
      spacing: 1500,
      unitLength: 1500,
      fgl: 100.0,
      invertLevel: Number((100.0 - r.depth / 1000).toFixed(2)),
      finish: "Cover slab",
      cover: "Yes",
      bearing: 100,
      gradient: 500,
      grade: "M35",
    }
  })),
  ruleSet: { id: "UD-RS-02", version: 1, status: "Draft", table: catalogue },
  label: i => `${i["width"]} × ${i["depth"] || i["height"]} · ${(Number(i["length"] || i["run"] || 60000) / 1000).toFixed(1)} m`,
  compute(raw: Inputs, rows?: Record<string, string | number>[]) {
    const i = raw as unknown as In, table = (rows ?? catalogue) as typeof catalogue;
    const W = Number(i.width) || 600;
    const D = Number(i.depth) || Number(i.height) || 600;
    const t = Number(i.wallT) || 75;
    const tb = Number(i.baseT) || 100;
    const tc = Number(i.coverT) || 75;
    const Lu = Number(i.spacing) || Number(i.unitLength) || 1500;
    const totalRun = Number(i.length) || Number(i.run) || 60000;
    const loadName = i.load || "Medium duty";
    const load = loads[loadName] ?? loads["Medium duty"]!;
    const hasCover = i.finish === "Cover slab" || i.cover === "Yes" || (!i.finish && i.cover !== "No");
    const c = COVER;
    const gradient = Number(i.gradient) || 500;
    const listed = table.find(r => r.width === W && r.depth === D && r.duty === loadName);
    const rIdx = Math.min(reinforcement.length - 1, reinforcement.findIndex(r => Math.max(W, D) <= r.upTo) + (loadName === "Heavy duty" ? 1 : 0));
    const bars = reinforcement[rIdx]!, WB = mesh(bars.wallBars), BB = mesh(bars.baseBars), CB = mesh(bars.coverBars);
    const outer = W + 2 * t, coverW = W + t; // cover sits on half of each wall

    // Check if multi-piece configuration is supplied
    let customPieces: DrainPiece[] | null = null;
    if (i.piecesConfig) {
      try {
        const parsed = typeof i.piecesConfig === "string" ? JSON.parse(i.piecesConfig) : i.piecesConfig;
        if (Array.isArray(parsed) && parsed.length > 0) {
          customPieces = parsed;
        }
      } catch {
        customPieces = null;
      }
    }

    // Customization parsing for single/default unit
    const hasHole = i.pipeHole && i.pipeHole !== "None";
    const holeDia = hasHole ? parseInt(i.pipeHole!.replace(/\D/g, ""), 10) || 160 : 0;
    const holeX = Math.max(holeDia / 2 + 50, Math.min(Lu - holeDia / 2 - 50, Number(i.holeX) || Lu / 2));
    const holeZ = Math.max(holeDia / 2 + 50, Math.min(D - holeDia / 2 - 50, Number(i.holeZ) || D / 2));
    const onLeft = hasHole && (i.holeFace === "Left wall" || i.holeFace === "Both walls");
    const onRight = hasHole && (i.holeFace === "Right wall" || i.holeFace === "Both walls");
    const onInvert = hasHole && i.holeFace === "Base invert";
    const isMiter = i.siteCut === "45° Miter (End)";
    const isStep = i.siteCut === "Step-down (150mm)";

    // Wall subdivision helper for 3D representation around a hole
    const createSubdividedWall = (x0: number, y0: number, z0: number, w0: number, d0: number, h0: number, hx: number, hz: number, hd: number, itemK: number): Box[] => {
      const half = hd / 2;
      const xLeft = Math.max(0, hx - half), xRight = Math.min(w0, hx + half);
      const zBot = Math.max(0, hz - half), zTop = Math.min(h0, hz + half);
      return [
        // Left segment
        ...(xLeft > 0 ? [{ group: "U channel", item: itemK, layer: "concrete" as const, x: x0, y: y0, z: z0, w: xLeft, d: d0, h: h0 }] : []),
        // Right segment
        ...(w0 > xRight ? [{ group: "U channel", item: itemK, layer: "concrete" as const, x: x0 + xRight, y: y0, z: z0, w: w0 - xRight, d: d0, h: h0 }] : []),
        // Bottom under hole
        ...(zBot > 0 ? [{ group: "U channel", item: itemK, layer: "concrete" as const, x: x0 + xLeft, y: y0, z: z0, w: xRight - xLeft, d: d0, h: zBot }] : []),
        // Top over hole
        ...(h0 > zTop ? [{ group: "U channel", item: itemK, layer: "concrete" as const, x: x0 + xLeft, y: y0, z: z0 + zTop, w: xRight - xLeft, d: d0, h: h0 - zTop }] : []),
      ];
    };

    // Helper: Build 8 3D vertices for oriented prism along any trajectory in X/Y/Z
    const orientedBox = (
      p1: [number, number],
      p2: [number, number],
      thickness: number,
      zBot: number,
      zTop: number,
      group: string,
      item: number,
      layer: "concrete" | "water" = "concrete"
    ): Box => {
      const dx = p2[0] - p1[0], dy = p2[1] - p1[1];
      const len = Math.hypot(dx, dy) || 1;
      const ux = dx / len, uy = dy / len;
      const nx = -uy, ny = ux;
      const halfT = thickness / 2;

      const c0: Vec3 = [p1[0] - nx * halfT, p1[1] - ny * halfT, zBot];
      const c1: Vec3 = [p2[0] - nx * halfT, p2[1] - ny * halfT, zBot];
      const c2: Vec3 = [p2[0] + nx * halfT, p2[1] + ny * halfT, zBot];
      const c3: Vec3 = [p1[0] + nx * halfT, p1[1] + ny * halfT, zBot];
      const c4: Vec3 = [c0[0], c0[1], zTop];
      const c5: Vec3 = [c1[0], c1[1], zTop];
      const c6: Vec3 = [c2[0], c2[1], zTop];
      const c7: Vec3 = [c3[0], c3[1], zTop];

      const minX = Math.min(...[c0[0], c1[0], c2[0], c3[0]]);
      const maxX = Math.max(...[c0[0], c1[0], c2[0], c3[0]]);
      const minY = Math.min(...[c0[1], c1[1], c2[1], c3[1]]);
      const maxY = Math.max(...[c0[1], c1[1], c2[1], c3[1]]);

      const netVolM3 = (len * thickness * Math.max(0, zTop - zBot)) / 1e9;

      return {
        group,
        item,
        layer,
        x: minX,
        y: minY,
        z: zBot,
        w: maxX - minX || 1,
        d: maxY - minY || 1,
        h: zTop - zBot,
        corners: [c0, c1, c2, c3, c4, c5, c6, c7],
        netVolM3,
      };
    };

    // Two U lifting hooks (C3) per cover slab, legs cast in, loop 60 mm proud.
    const hooks = (b: Box): Rod[] => [b.x + b.w / 4, b.x + (3 * b.w) / 4].map(px => {
      const yc = b.y + b.d / 2, z0 = b.z + 25, z1 = b.z + b.h + 60;
      return { group: b.group, item: b.item, dia: 10, set: "Lifting bars" as const, pts: [[px, yc - 37, z0], [px, yc - 37, z1], [px, yc + 38, z1], [px, yc + 38, z0]] };
    });

    // 1. If piece-by-piece assembly is provided, compute granular multi-piece model
    if (customPieces && customPieces.length > 0) {
      const boxes: Box[] = [];
      const rods: Rod[] = [];
      let totalLength = 0;
      let totalConcrete = 0;
      const barList: Bar[] = [];
      const inserts: Record<string, [string, string, number][]> = {};
      const sections: Record<string, number> = {};
      let customPiecesCount = 0;

      const estTotalRun = customPieces.reduce((s, p) => s + (p.length || Lu), 0);
      const isSiteRun = estTotalRun > 20000;
      let curX = 0, curY = 0, headingDeg = 0;
      customPieces.forEach((piece, k) => {
        const pLen = piece.length || Lu;
        const pW = piece.width || W;
        const pD = piece.depth || D;
        const pt = piece.wallT || t;
        const ptb = piece.baseT || tb;
        const ptc = piece.coverT || tc;
        const pHasCover = piece.hasCover !== undefined ? piece.hasCover : hasCover;
        const pOuter = pW + 2 * pt;
        const pCoverW = pW + pt;

        // True precast engineering proportions (elongated channel with length 2-3x width):
        const visScale = isSiteRun ? Math.max(1.0, Math.min(1.35, 1000 / (pOuter || 750))) : 1.0;
        const visPOuter = pOuter * visScale;
        const visPW = pW * visScale;
        const visPt = pt * visScale;
        const visCoverW = pCoverW * visScale;
        const visDepth = pD * visScale;
        const visBaseT = ptb * visScale;
        const visCoverT = ptc * visScale;

        const pHasHole = piece.pipeHole && piece.pipeHole !== "None";
        const pHoleDia = pHasHole ? parseInt(piece.pipeHole!.replace(/\D/g, ""), 10) || 160 : 0;
        const pHoleX = Math.max(pHoleDia / 2 + 50, Math.min(pLen - pHoleDia / 2 - 50, Number(piece.holeX) || pLen / 2));
        const pHoleZ = Math.max(pHoleDia / 2 + 50, Math.min(pD - pHoleDia / 2 - 50, Number(piece.holeZ) || pD / 2));
        const pOnLeft = pHasHole && (piece.holeFace === "Left wall" || piece.holeFace === "Both walls");
        const pOnRight = pHasHole && (piece.holeFace === "Right wall" || piece.holeFace === "Both walls");
        const pIsMiter = piece.siteCut === "45° Miter (End)";
        const pIsStep = piece.siteCut === "Step-down (150mm)";

        if (pHasHole || pIsMiter || pIsStep || piece.customBBS || piece.type === "custom") {
          customPiecesCount++;
        }

        const uLen = pIsMiter ? Math.max(200, pLen - 200) : pLen;
        const uDepth = pIsStep ? Math.max(300, pD - 150) : pD;

        // Calculate oriented segment endpoints in 3D
        const turnDeg = piece.turnAngleDeg !== undefined ? piece.turnAngleDeg : (piece.angle || 0);
        const rad = (headingDeg * Math.PI) / 180;
        const ux = Math.cos(rad), uy = Math.sin(rad);
        const nx = -uy, ny = ux;

        const pStart: [number, number] = [curX, curY];
        const pEnd: [number, number] = [curX + ux * uLen, curY + uy * uLen];

        // Lean concrete bedding under precast U-channel
        boxes.push(orientedBox(pStart, pEnd, visPOuter + 160 * visScale, -80 * visScale, 0, "Bedding concrete", k));

        // Base slab
        boxes.push(orientedBox(pStart, pEnd, visPOuter, 0, visBaseT, "U channel", k));

        // Left wall
        const leftOffset = -(visPW / 2 + visPt / 2);
        const pLeftStart: [number, number] = [pStart[0] + nx * leftOffset, pStart[1] + ny * leftOffset];
        const pLeftEnd: [number, number] = [pEnd[0] + nx * leftOffset, pEnd[1] + ny * leftOffset];
        boxes.push(orientedBox(pLeftStart, pLeftEnd, visPt, visBaseT, visBaseT + visDepth, "U channel", k));

        // Right wall
        const rightOffset = +(visPW / 2 + visPt / 2);
        const pRightStart: [number, number] = [pStart[0] + nx * rightOffset, pStart[1] + ny * rightOffset];
        const pRightEnd: [number, number] = [pEnd[0] + nx * rightOffset, pEnd[1] + ny * rightOffset];
        boxes.push(orientedBox(pRightStart, pRightEnd, visPt, visBaseT, visBaseT + visDepth, "U channel", k));

        // Water flow inside channel
        const waterDepth = Math.max(80, Math.round(visDepth * 0.35));
        boxes.push(orientedBox(pStart, pEnd, visPW - 20, visBaseT, visBaseT + waterDepth, "Water flow", k, "water"));

        // Cover slab
        if (pHasCover) {
          boxes.push(orientedBox(pStart, pEnd, visCoverW, visBaseT + visDepth, visBaseT + visDepth + visCoverT, "Cover slab", k));
        }

        // At turns or start/end of a site run: place a precast inspection catchpit chamber
        if (isSiteRun && (k === 0 || k === customPieces.length - 1 || Math.abs(turnDeg) > 10)) {
          const pitW = visPOuter + 300;
          const pitH = visBaseT + visDepth + visCoverT + 80;
          const pitP1: [number, number] = [curX - ux * (pitW * 0.4), curY - uy * (pitW * 0.4)];
          const pitP2: [number, number] = [curX + ux * (pitW * 0.4), curY + uy * (pitW * 0.4)];
          boxes.push(orientedBox(pitP1, pitP2, pitW, 0, pitH, "Catchpit chamber", k));
        }

        // Reinforcement: keep modular detail dense and site runs clean
        if (!isSiteRun) {
          const isDenseRebar = customPieces.length <= 8 || k < 4 || k === customPieces.length - 1 || pHasHole || pIsMiter || pIsStep;
          if (isDenseRebar) {
            const pUBoxes = boxes.filter(b => b.item === k);
            const pCoverBoxes = pUBoxes.filter(b => b.group === "Cover slab");
            if (pHasCover && pCoverBoxes.length > 0) {
              const cb = pCoverBoxes[0]!;
              rods.push(...meshRods(cb, 25, [{ along: "y", ...CB }, { along: "x", ...CB }], 1), ...hooks(cb));
            }
            const baseRods = meshRods({ group: "U channel", item: k, layer: "concrete", x: pStart[0], y: -pOuter / 2, z: 0, w: uLen, d: pOuter, h: ptb }, c, [{ along: "y", ...WB }, { along: "x", ...BB }], 1);
            rods.push(...baseRods);
            const leftWallRods = meshRods({ group: "U channel", item: k, layer: "concrete", x: pStart[0], y: -(pW / 2 + pt), z: ptb, w: uLen, d: pt, h: uDepth }, c, [{ along: "z", ...WB }, { along: "x", ...BB }], 1);
            const rightWallRods = meshRods({ group: "U channel", item: k, layer: "concrete", x: pStart[0], y: pW / 2, z: ptb, w: uLen, d: pt, h: uDepth }, c, [{ along: "z", ...WB }, { along: "x", ...BB }], 1);
            rods.push(...leftWallRods, ...rightWallRods);
          }
        }

        // Advance trajectory to next piece
        curX = pEnd[0];
        curY = pEnd[1];
        headingDeg += turnDeg;

        // Concrete volume calculation for piece k
        const pHoleDeduction = pHasHole ? ((Math.PI * (pHoleDia / 2) ** 2 * pt) / 1e9) * (pOnLeft && pOnRight ? 2 : 1) : 0;
        const pUnitVol = Math.max(0.01, ((pOuter * ptb + 2 * pt * uDepth) * uLen) / 1e9 - pHoleDeduction);
        const pCoverVol = pHasCover ? (pCoverW * ptc * uLen) / 1e9 : 0;
        totalConcrete += pUnitVol + pCoverVol;
        totalLength += pLen;

        // Scheduled bar list for piece k
        const pieceTag = piece.mark || `UD-${String(k + 1).padStart(2, "0")}`;
        const pTrSpan = pHoleDia + 200;

        if (piece.customBBS) {
          try {
            const parsed = typeof piece.customBBS === "string" ? JSON.parse(piece.customBBS) : piece.customBBS;
            if (Array.isArray(parsed) && parsed.length > 0) {
              parsed.forEach((p: any) => {
                barList.push({
                  element: pieceTag,
                  mark: p.mark || "B1",
                  dia: Number(p.dia) || 10,
                  shape: p.shape || "M_00",
                  count: Number(p.qty ?? p.count) || 1,
                  length: Number(p.length) || 1000,
                  n: 1,
                  dims: p.dims || { B: Number(p.length) || 1000 },
                });
              });
            }
          } catch {
            // fallback
          }
        } else {
          barList.push(
            shapedBar(pieceTag, "U1", WB.dia, "M_17", { B: uDepth + ptb - 2 * c, C: pOuter - 2 * c, D: uDepth + ptb - 2 * c }, spaced(uLen, WB.s, c), 1),
            shapedBar(pieceTag, "U2", BB.dia, "M_00", { B: uLen - 2 * c }, 2 * spaced(uDepth + ptb, WB.s, c) + spaced(pOuter, BB.s, c), 1)
          );
          if (pHasHole) {
            barList.push(
              shapedBar(pieceTag, "TH1", 10, "M_00", { B: pTrSpan }, 2 * (pOnLeft && pOnRight ? 2 : 1), 1),
              shapedBar(pieceTag, "TV1", 10, "M_00", { B: Math.min(uDepth - 2 * c, pTrSpan) }, 2 * (pOnLeft && pOnRight ? 2 : 1), 1)
            );
          }
          if (pHasCover) {
            barList.push(
              shapedBar(`${pieceTag} Cover`, "C1", CB.dia, "M_00", { B: pCoverW - 50 }, spaced(uLen, CB.s, 25), 1),
              shapedBar(`${pieceTag} Cover`, "C2", CB.dia, "M_00", { B: uLen - 50 }, spaced(pCoverW, CB.s, 25), 1),
              shapedBar(`${pieceTag} Cover`, "C3", 10, "M_17", { B: 250, C: 75, D: 250 }, 2, 1)
            );
          }
        }

        if (pHasHole) {
          inserts[pieceTag] = [["SL-01", `PVC Sleeve Ø${pHoleDia} mm (${piece.holeFace})`, pOnLeft && pOnRight ? 2 : 1]];
          sections[pieceTag] = pOuter / 2;
        }
      });

      const totalPieces = customPieces.length;
      const f = fck(i.grade || "M35"), h = (D + tb) / 1000, Ka = 0.33;
      const Mw = (Ka * 18 * h ** 3) / 6 + (Ka * load.surcharge * h ** 2) / 2;
      const Mrw = flexure(asPerM(WB.dia, WB.s), 1000, t - c - WB.dia / 2, f), Mrb = flexure(asPerM(BB.dia, BB.s), 1000, tb - c - BB.dia / 2, f);
      const span = (W + t / 2) / 1000, be = 1.2 * span + 0.3;
      const Mc = (load.wheel * 1.25 * span) / 4 / be + (25 * (tc / 1000) * span ** 2) / 8, Mrc = flexure(asPerM(CB.dia, CB.s), 1000, tc - 25 - CB.dia / 2, f);
      const unitT = (totalConcrete / totalPieces) * 2.5;

      const checks: Check[] = [
        { name: "Piece-by-Piece Assembly", result: "PASS", basis: `${totalPieces} precast pieces (${customPiecesCount} customized) · ${(totalLength / 1000).toFixed(1)}m total run` },
        { name: "Wall bending", result: verdict(1.5 * Mw <= Mrw), basis: `Mu ${(1.5 * Mw).toFixed(2)} ≤ Mr ${Mrw.toFixed(2)} kN·m/m · earth + ${load.surcharge} kN/m² surcharge, ${bars.wallBars}` },
        { name: "Base slab", result: verdict(1.5 * Mw <= Mrb), basis: `Mu ${(1.5 * Mw).toFixed(2)} ≤ Mr ${Mrb.toFixed(2)} kN·m/m · ${bars.baseBars}` },
        hasCover
          ? { name: "Cover slab wheel load", result: verdict(1.5 * Mc <= Mrc), basis: `Mu ${(1.5 * Mc).toFixed(2)} ≤ Mr ${Mrc.toFixed(2)} kN·m/m · ${load.wheel} kN wheel, ${coverW} × ${tc} slab, ${bars.coverBars}` }
          : { name: "Cover slab wheel load", result: "PASS", basis: "No cover slab" },
        { name: "Lifting and handling", result: verdict(unitT * 1.5 <= 5), basis: `Avg unit ${unitT.toFixed(2)} t × 1.5 ≤ 5 t (2 × 2.5 t)` },
      ];

      const summary: [string, string][] = [
        ["Total pieces", `${totalPieces} (${customPiecesCount} Custom)`],
        ["Run length", `${(totalLength / 1000).toFixed(1)} m`],
        ["Fall over run", `${Math.round(totalLength / gradient)} mm`],
      ];

      return {
        summary,
        band: { id: "USD-CUSTOM-ASSEMBLY", detail: `Piece Assembly: ${totalPieces} units · ${customPiecesCount} customized pieces · Wall ${t}mm · Base ${tb}mm`, source: "Precast Piece Studio", approved: true },
        boxes, rods, viewNote: `Piece-by-piece assembly: ${totalPieces} pieces (${customPiecesCount} customized), ${(totalLength / 1000).toFixed(1)}m run`,
        concrete: totalConcrete, bars: barList, checks,
        inserts, sections,
        lots: [
          ["Mould amortisation & setup", 45000],
          ["Joint sealant + lifting hooks", totalPieces * 180],
          ...(customPiecesCount > 0 ? [["Custom sleeve fabrication & coring", customPiecesCount * 650] as [string, number]] : []),
        ],
        basis: { unit: "metre", qty: totalLength / 1000 },
        notes: [
          `Concrete ${i.grade || "M35"}; cover ${c} mm`,
          "Reinforcement Fe500D to IS 1786",
          `Piece-by-piece assembled run: ${totalPieces} pieces total with individual piece marks`,
          `Laid to 1 in ${gradient}; total length ${(totalLength / 1000).toFixed(2)} m`,
        ],
      };
    }

    const units = Math.ceil(totalRun / Lu), order = Math.ceil(units * (1 + WASTAGE));
    const boxes: Box[] = [];

    for (let k = 0; k < Math.min(units, SHOWN); k++) {
      const x = k * Lu;
      const uLen = isMiter && k === 0 ? Lu - 200 : Lu;
      const uDepth = isStep && k === 0 ? Math.max(300, D - 150) : D;

      // Base slab
      if (onInvert && k === 0) {
        boxes.push(...createSubdividedWall(x, 0, 0, uLen, outer, tb, holeX, outer / 2, holeDia, k));
      } else {
        boxes.push({ group: "U channel", item: k, layer: "concrete", x, y: 0, z: 0, w: uLen, d: outer, h: tb });
      }

      // Left wall
      if (onLeft && k === 0) {
        boxes.push(...createSubdividedWall(x, 0, tb, uLen, t, uDepth, holeX, holeZ, holeDia, k));
      } else {
        boxes.push({ group: "U channel", item: k, layer: "concrete", x, y: 0, z: tb, w: uLen, d: t, h: uDepth });
      }

      // Right wall
      if (onRight && k === 0) {
        boxes.push(...createSubdividedWall(x, t + W, tb, uLen, t, uDepth, holeX, holeZ, holeDia, k));
      } else {
        boxes.push({ group: "U channel", item: k, layer: "concrete", x, y: t + W, z: tb, w: uLen, d: t, h: uDepth });
      }

      if (hasCover) {
        boxes.push({ group: "Cover slab", item: k, layer: "concrete", x, y: t / 2, z: tb + uDepth, w: uLen, d: coverW, h: tc });
      }
    }

    // Generate base rods
    const rods: Rod[] = [];
    for (let k = 0; k < Math.min(units, SHOWN); k++) {
      const x = k * Lu;
      const uBoxes = boxes.filter(b => b.item === k);
      const coverBoxes = uBoxes.filter(b => b.group === "Cover slab");

      if (hasCover && coverBoxes.length > 0) {
        const cb = coverBoxes[0]!;
        rods.push(...meshRods(cb, 25, [{ along: "y", ...CB }, { along: "x", ...CB }], 1), ...hooks(cb));
      }

      // Base rods
      const baseRods = meshRods({ group: "U channel", item: k, layer: "concrete", x, y: 0, z: 0, w: Lu, d: outer, h: tb }, c, [{ along: "y", ...WB }, { along: "x", ...BB }], 1);
      rods.push(...baseRods);

      // Left wall rods
      const leftWallRods = meshRods({ group: "U channel", item: k, layer: "concrete", x, y: 0, z: tb, w: Lu, d: t, h: D }, c, [{ along: "z", ...WB }, { along: "x", ...BB }], 1);
      // Right wall rods
      const rightWallRods = meshRods({ group: "U channel", item: k, layer: "concrete", x, y: t + W, z: tb, w: Lu, d: t, h: D }, c, [{ along: "z", ...WB }, { along: "x", ...BB }], 1);

      // If hole is present, clip wall rods that pass through the opening
      const filterHole = (rList: Rod[], isHoleFace: boolean) => {
        if (!isHoleFace || k !== 0) return rList;
        const rad = holeDia / 2 + 25;
        return rList.filter(r => {
          return !r.pts.some(p => {
            const dx = p[0] - (x + holeX), dz = p[2] - (tb + holeZ);
            return Math.hypot(dx, dz) < rad;
          });
        });
      };

      rods.push(...filterHole(leftWallRods, !!onLeft));
      rods.push(...filterHole(rightWallRods, !!onRight));

      // Add Trimmer Bars around pipe opening
      if (hasHole && k === 0 && (onLeft || onRight)) {
        const faces = [onLeft ? t / 2 : null, onRight ? t + W + t / 2 : null].filter((y): y is number => y !== null);
        const trDia = 10, trSpan = holeDia + 200;
        faces.forEach(yf => {
          // Horizontal trimmer above & below
          rods.push({ group: "U channel", item: k, dia: trDia, set: "Horizontal" as const, pts: [[x + holeX - trSpan / 2, yf, tb + holeZ - holeDia / 2 - 25], [x + holeX + trSpan / 2, yf, tb + holeZ - holeDia / 2 - 25]] });
          rods.push({ group: "U channel", item: k, dia: trDia, set: "Horizontal" as const, pts: [[x + holeX - trSpan / 2, yf, tb + holeZ + holeDia / 2 + 25], [x + holeX + trSpan / 2, yf, tb + holeZ + holeDia / 2 + 25]] });
          // Vertical trimmer left & right
          rods.push({ group: "U channel", item: k, dia: trDia, set: "Vertical" as const, pts: [[x + holeX - holeDia / 2 - 25, yf, tb + Math.max(c, holeZ - trSpan / 2)], [x + holeX - holeDia / 2 - 25, yf, tb + Math.min(D - c, holeZ + trSpan / 2)]] });
          rods.push({ group: "U channel", item: k, dia: trDia, set: "Vertical" as const, pts: [[x + holeX + holeDia / 2 + 25, yf, tb + Math.max(c, holeZ - trSpan / 2)], [x + holeX + holeDia / 2 + 25, yf, tb + Math.min(D - c, holeZ + trSpan / 2)]] });
        });
      }
    }

    const holeDeduction = hasHole ? ((Math.PI * (holeDia / 2) ** 2 * t) / 1e9) * (onLeft && onRight ? 2 : 1) : 0;
    const unitVol = Math.max(0.01, ((outer * tb + 2 * t * D) * Lu) / 1e9 - holeDeduction);
    const coverVol = (coverW * tc * Lu) / 1e9;
    const concrete = order * (unitVol + (hasCover ? coverVol : 0));

    // Scheduled bar list
    const trimmersCount = hasHole ? (onLeft && onRight ? 8 : 4) : 0;
    const trSpan = holeDia + 200;
    let barList: Bar[] = [
      shapedBar("U channel", "U1", WB.dia, "M_17", { B: D + tb - 2 * c, C: outer - 2 * c, D: D + tb - 2 * c }, spaced(Lu, WB.s, c), order), // U-bar around the section
      shapedBar("U channel", "U2", BB.dia, "M_00", { B: Lu - 2 * c }, 2 * spaced(D + tb, WB.s, c) + spaced(outer, BB.s, c), order),
      ...(hasHole ? [
        shapedBar("U channel", "TH1", 10, "M_00", { B: trSpan }, 2 * (onLeft && onRight ? 2 : 1), order), // horizontal trimmers
        shapedBar("U channel", "TV1", 10, "M_00", { B: Math.min(D - 2 * c, trSpan) }, 2 * (onLeft && onRight ? 2 : 1), order), // vertical trimmers
      ] : []),
      ...(hasCover ? [
        shapedBar("Cover slab", "C1", CB.dia, "M_00", { B: coverW - 50 }, spaced(Lu, CB.s, 25), order),
        shapedBar("Cover slab", "C2", CB.dia, "M_00", { B: Lu - 50 }, spaced(coverW, CB.s, 25), order),
        shapedBar("Cover slab", "C3", 10, "M_17", { B: 250, C: 75, D: 250 }, 2, order), // lifting hook
      ] : []),
    ];

    // If custom / imported BBS from drawing is supplied, override or append to barList
    if (i.customBBS) {
      try {
        const parsed = typeof i.customBBS === "string" ? JSON.parse(i.customBBS) : i.customBBS;
        if (Array.isArray(parsed) && parsed.length > 0) {
          barList = parsed.map((p: any) => ({
            element: p.element || "U channel",
            mark: p.mark || "B1",
            dia: Number(p.dia) || 10,
            shape: p.shape || "M_00",
            count: Number(p.qty ?? p.count) || 1,
            length: Number(p.length) || 1000,
            n: Number(p.n) || order,
            dims: p.dims || { B: Number(p.length) || 1000 },
          }));
        }
      } catch {
        // keep calculated barList
      }
    }

    // Wall: cantilever, Ka 0.33, γ 18 kN/m³, plus surcharge. Base carries the wall moment. Cover: simply supported on half-wall bearings under one wheel.
    const f = fck(i.grade || "M35"), h = (D + tb) / 1000, Ka = 0.33;
    const Mw = (Ka * 18 * h ** 3) / 6 + (Ka * load.surcharge * h ** 2) / 2;
    const Mrw = flexure(asPerM(WB.dia, WB.s), 1000, t - c - WB.dia / 2, f), Mrb = flexure(asPerM(BB.dia, BB.s), 1000, tb - c - BB.dia / 2, f);
    const span = (W + t / 2) / 1000, be = 1.2 * span + 0.3;
    const Mc = (load.wheel * 1.25 * span) / 4 / be + (25 * (tc / 1000) * span ** 2) / 8, Mrc = flexure(asPerM(CB.dia, CB.s), 1000, tc - 25 - CB.dia / 2, f);
    const unitT = unitVol * 2.5;

    const holeRatio = hasHole ? holeDia / D : 0;
    const checks: Check[] = [
      { name: "Product list size", result: listed && t >= listed.wall && tc >= listed.coverT ? "PASS" : "REVIEW",
        basis: listed ? `${listed.band}: wall ${t} / ${listed.wall}, cover ${tc} / ${listed.coverT} mm${t < listed.wall || tc < listed.coverT ? " — thinner than listed" : ""}` : "Custom size — not in the product list" },
      { name: "Wall bending", result: verdict(1.5 * Mw <= Mrw), basis: `Mu ${(1.5 * Mw).toFixed(2)} ≤ Mr ${Mrw.toFixed(2)} kN·m/m · earth + ${load.surcharge} kN/m² surcharge, ${bars.wallBars}` },
      { name: "Base slab", result: verdict(1.5 * Mw <= Mrb), basis: `Mu ${(1.5 * Mw).toFixed(2)} ≤ Mr ${Mrb.toFixed(2)} kN·m/m · ${bars.baseBars}` },
      hasCover
        ? { name: "Cover slab wheel load", result: verdict(1.5 * Mc <= Mrc), basis: `Mu ${(1.5 * Mc).toFixed(2)} ≤ Mr ${Mrc.toFixed(2)} kN·m/m · ${load.wheel} kN wheel, ${coverW} × ${tc} slab, ${bars.coverBars}` }
        : { name: "Cover slab wheel load", result: "PASS", basis: "No cover slab" },
      { name: "Lifting and handling", result: verdict(unitT * 1.5 <= 5), basis: `Unit ${unitT.toFixed(2)} t × 1.5 ≤ 5 t (2 × 2.5 t)` },
      ...(hasHole ? [{
        name: "Pipe opening aspect",
        result: (holeRatio <= 0.5 ? "PASS" : holeRatio <= 0.65 ? "REVIEW" : "FAIL") as "PASS" | "REVIEW" | "FAIL",
        basis: `Hole Ø${holeDia} mm on ${D} mm wall (${Math.round(holeRatio * 100)}% of depth) · ${trimmersCount} trimmer bars added`
      }] : []),
    ];

    const inserts: Record<string, [string, string, number][]> = hasHole
      ? { "U channel": [["SL-01", `PVC Sleeve Ø${holeDia} mm (${i.holeFace})`, onLeft && onRight ? 2 : 1]] }
      : {};

    const sections: Record<string, number> = hasHole
      ? { "U channel": outer / 2 }
      : {};

    const summary: [string, string][] = [
      ["Units (incl. 2% wastage)", `${order}`],
      ["Fall over run", `${Math.round(totalRun / gradient)} mm`],
      ["Invert Level (RL)", `${Number(raw.invertLevel || 99.4).toFixed(2)} m (FGL ${Number(raw.fgl || 100.0).toFixed(2)} m)`],
      ...(hasHole ? [["Pipe sleeve", `Ø${holeDia} mm @ X=${holeX}mm`] as [string, string]] : []),
    ];

    return {
      summary,
      band: { id: listed?.band ?? "Custom", detail: `Wall ${t} · Base ${tb} · Cover ${coverW} × ${tc} mm · ${bars.wallBars}${hasHole ? ` · Ø${holeDia} Sleeve` : ""}`, source: listed ? listed.source : "Custom size", approved: false },
      boxes, rods, viewNote: units > SHOWN ? `Showing ${SHOWN} of ${units} units` : undefined,
      concrete, bars: barList, checks,
      inserts, sections,
      lots: [
        ["Mould amortisation", 45000],
        ["Joint sealant + lifting hooks", order * 180],
        ...(hasHole ? [["Pipe sleeve fabrication & coring", order * 450] as [string, number]] : []),
      ],
      basis: { unit: "metre", qty: totalRun / 1000 },
      notes: [
        `Concrete ${i.grade || "M35"}; cover ${c} mm`,
        "Reinforcement Fe500D to IS 1786",
        `${loadName}; cover slab ${coverW} × ${tc} bearing on half walls`,
        `Laid to 1 in ${gradient}; units ${Lu} mm`,
        ...(hasHole ? [`Pipe core hole Ø${holeDia} mm at X=${holeX} mm, Z=${holeZ} mm with 4-T10 trimmers per face`] : []),
        ...(isMiter ? ["45° Miter angle cut at channel start unit"] : []),
        ...(isStep ? ["150mm step-down unit at channel interface"] : []),
      ],
    };
  },
};
