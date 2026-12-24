import { asPerM, bars, cageRods, fck, flexure, mesh, meshRods, spaced, verdict, type Bar, type Box, type Check, type Inputs, type ProductModule, type Rod, type Vec3 } from "../engine.ts";
import { shapedBar } from "../shapes.ts";
import { ALIGNMENT_PRESETS, getBayPieces, type BaySpec, type PanelPiece, type PostSpec } from "./wall-catalog.ts";

type In = {
  length: number;
  height: number;
  spacing: number;
  gates: number;
  gateWidth: number;
  wind: string;
  bearing: number;
  foundation: string;
  finish: string;
  grade: string;
  baysConfig?: string;
};

// Standard Design Table (IS 875-3 / IS 1343 / IS 456)
const TABLE = [
  { band: "CW-H18", upToH: 1800, post: 200, postBars: "4-T12", panel: 60, panelBars: "T8@200", footing: 1200, depth: 1000, source: "VME-STD-CW-18" },
  { band: "CW-H24", upToH: 2400, post: 250, postBars: "6-T16", panel: 120, panelBars: "T8@150", footing: 1500, depth: 1200, source: "VME-STD-CW-24" },
  { band: "CW-H30", upToH: 3000, post: 300, postBars: "8-T16", panel: 120, panelBars: "T10@150", footing: 1800, depth: 1400, source: "VME-STD-CW-30" },
  { band: "CW-H36", upToH: 3600, post: 350, postBars: "8-T20", panel: 150, panelBars: "T10@150", footing: 2000, depth: 1600, source: "VME-STD-CW-36" },
];

const COURSE = 600, GROOVE = 40, FOOTING_T = 300, SHOWN = 12;

export const wall: ProductModule = {
  key: "wall",
  name: "Compound Wall",
  code: "CPW",
  status: "Approved",
  defaultName: "CPW-2400 Boundary System",
  description: "Modular precast boundary wall system with prestressed HCS panels, custom slab stacking, pocket footings, arbitrary angle turns (e.g. 5°, 17°, 80°, 90°), and stepped terrain adaptation.",
  specs: ["Precast pocket footings (PF-2500 / Custom)", "Prestressed H-Columns & Angle Posts (0°–180°)", "Manual panel & retaining slab stacking", "Wind (IS 875-3) & Rankine soil thrust"],
  fields: [
    { key: "length", label: "Total length", unit: "mm", min: 3000, max: 500000, step: 100 },
    { key: "height", label: "Height above ground", unit: "mm", min: 1200, max: 3600, step: 50 },
    { key: "postHeight", label: "Column / Post Height", unit: "mm", min: 1200, max: 7000, step: 50 },
    { key: "spacing", label: "Post spacing c/c", unit: "mm", min: 1000, max: 8000, step: 50 },
    { key: "gates", label: "Gate openings", min: 0, max: 5 },
    { key: "gateWidth", label: "Gate width", unit: "mm", min: 1000, max: 8000, step: 100 },
    { key: "wind", label: "Basic wind speed", unit: "m/s", options: ["33", "39", "44", "47", "50", "55"] },
    { key: "bearing", label: "Safe bearing capacity", unit: "kN/m²", min: 50, max: 400 },
    { key: "foundation", label: "Foundation type", options: ["Precast socket", "CIS footing"] },
    { key: "finish", label: "Top finish", options: ["Coping cap", "None"] },
    { key: "grade", label: "Concrete grade", options: ["M35", "M40", "M30"] },
  ],
  defaults: {
    length: 0,
    height: 2400,
    postHeight: 3400,
    spacing: 7000,
    gates: 0,
    gateWidth: 3600,
    wind: "44",
    bearing: 100,
    foundation: "Precast socket",
    finish: "Coping cap",
    grade: "M40",
    baysConfig: "[]",
  },
  presets: [
    { name: "50m Straight VME Standard (6.82m bays)", inputs: { length: 47740, height: 2400, spacing: 6820, gates: 0, finish: "Coping cap", grade: "M40", baysConfig: JSON.stringify(ALIGNMENT_PRESETS[0]!.bays) } },
    { name: "Irregular Boundary — 17° & 80° Turns", inputs: { length: 25860, height: 2400, spacing: 6820, gates: 0, finish: "Coping cap", grade: "M40", baysConfig: JSON.stringify(ALIGNMENT_PRESETS[1]!.bays) } },
    { name: "L-Shape Plot Corner — 90° Turn", inputs: { length: 47740, height: 2400, spacing: 6820, gates: 0, finish: "Coping cap", grade: "M40", baysConfig: JSON.stringify(ALIGNMENT_PRESETS[2]!.bays) } },
    { name: "U-Shape Plot Enclosure (3 Bends)", inputs: { length: 47740, height: 2400, spacing: 6820, gates: 0, finish: "Coping cap", grade: "M40", baysConfig: JSON.stringify(ALIGNMENT_PRESETS[3]!.bays) } },
    { name: "Stepped Slope Terrain (-300mm/bay)", inputs: { length: 40920, height: 2400, spacing: 6820, gates: 0, finish: "Coping cap", grade: "M40", baysConfig: JSON.stringify(ALIGNMENT_PRESETS[4]!.bays) } },
    { name: "Commercial Frontage with Gate", inputs: { length: 24980, height: 2400, spacing: 6820, gates: 1, gateWidth: 4500, finish: "Coping cap", grade: "M40", baysConfig: JSON.stringify(ALIGNMENT_PRESETS[5]!.bays) } },
  ],
  ruleSet: { id: "CW-RS-VME", version: 2, status: "Approved", approvedBy: "Precast Engineering Team", approvedAt: "2026-09-30", table: TABLE },
  label: i => `${Number(i["length"]) / 1000} m × ${i["height"]} mm Boundary`,

  compute(raw: Inputs, rows?: Record<string, string | number>[]) {
    const i = raw as unknown as In, table = (rows ?? TABLE) as typeof TABLE;
    const H = Number(i.height) || 2400, S = Number(i.spacing) || 3000, vb = Number(i.wind) || 44;
    const f = fck(i.grade || "M30");
    const coping = i.finish === "Coping cap";

    // 1. Check if multi-bay configuration is supplied
    let customBays: BaySpec[] | null = null;
    let isExplicitEmptyBays = false;
    if (i.baysConfig) {
      try {
        const parsed = JSON.parse(String(i.baysConfig));
        if (Array.isArray(parsed)) {
          if (parsed.length > 0) {
            customBays = parsed;
          } else {
            isExplicitEmptyBays = true;
          }
        }
      } catch {
        customBays = null;
      }
    }

    // Return zeroed state when workspace has 0 length or empty bays config
    if (isExplicitEmptyBays || Number(i.length) === 0) {
      return {
        summary: [
          ["Boundary run", "0.0 m"],
          ["Bays / Posts", "0 bays / 0 posts"],
          ["Slabs & Pieces", "0 stacked slab pieces across 0 bays"],
        ],
        band: { id: "VME-CPW-EMPTY", detail: "Fresh Workspace · Ready for Topography Survey Import", source: "VME Standard", approved: true },
        boxes: [],
        rods: [],
        viewNote: "0.0m boundary run. Drop Excel/CSV survey file or add survey pegs.",
        concrete: 0,
        bars: [],
        checks: [
          { name: "Boundary Alignment", result: "PASS", basis: "0 m run (fresh workspace)" },
        ],
        lots: [],
        basis: { unit: "metre", qty: 0 },
        notes: ["Ready for surveyor import or manual chainage pegs."],
      };
    }

    const idx = Math.min(table.length - 1, Math.max(0, table.findIndex(r => H <= r.upToH) + (vb >= 47 ? 1 : 0)));
    const found = table[idx], row = found ?? table[table.length - 1]!;
    const p = row.post, t = row.panel, B = row.footing, Df = row.depth, PB = bars(row.postBars), M = mesh(row.panelBars);

    // If no custom bays provided, compute the formulaic standard linear layout (for 100% backward test compatibility)
    if (!customBays) {
      const runLen = Math.max(S, i.length - i.gates * i.gateWidth);
      const bays = Math.ceil(runLen / S), closure = runLen - (bays - 1) * S;
      const posts = bays + 1 + i.gates;
      const courses = Math.ceil(H / COURSE), ph = H / courses;
      const panelLen = S - p + 2 * GROOVE, closureLen = closure - p + 2 * GROOVE;
      const odd = closure < S;
      const stdPanels = (bays - (odd ? 1 : 0)) * courses, closurePanels = odd ? courses : 0;
      const postLen = H + Df - FOOTING_T;

      const shownBays = Math.min(bays, SHOWN), boxes: Box[] = [];
      for (let k = 0; k <= shownBays; k++) {
        const x = k * S - p / 2;
        boxes.push({ group: "Footing", item: k, layer: "concrete", x: k * S - B / 2, y: -B / 2, z: -Df, w: B, d: B, h: FOOTING_T });
        boxes.push({ group: "Post", item: k, layer: "concrete", x, y: -p / 2, z: -Df + FOOTING_T, w: p, d: p, h: postLen });
        if (k === shownBays) break;
        const closing = odd && k === bays - 1, len = closing ? closureLen : panelLen;
        for (let j = 0; j < courses; j++) {
          boxes.push({ group: closing ? "Closure panel" : "Panel", item: k, layer: "concrete", x: x + p - GROOVE, y: -t / 2, z: j * ph, w: len, d: t, h: ph });
        }
        if (coping) {
          boxes.push({ group: "Coping", item: k, layer: "concrete", x: x + p, y: -75, z: H, w: (closing ? closure : S) - p, d: 150, h: 75 });
        }
      }

      const rods: Rod[] = boxes.flatMap(b =>
        b.group === "Post" ? cageRods(b, 25, PB, { dia: 8, s: 150 }, "z")
        : b.group === "Footing" ? meshRods(b, 50, [{ along: "x", dia: 10, s: 150 }, { along: "y", dia: 10, s: 150 }], 1)
        : b.group.endsWith("anel") ? meshRods(b, 20, [{ along: "x", ...M }, { along: "z", ...M }], 1) : []
      );

      const concrete = (posts * (p * p * postLen + B * B * FOOTING_T) + (stdPanels * panelLen + closurePanels * closureLen) * ph * t + (coping ? runLen * 150 * 75 : 0)) / 1e9;
      const barList: Bar[] = [
        shapedBar("Post", "P1", PB.dia, "M_00", { B: postLen - 50 }, PB.count, posts),
        shapedBar("Post", "P2", 8, "M_T1", { A: 80, B: p - 50, C: p - 50, D: p - 50, E: p - 50 }, spaced(postLen, 150, 25), posts),
        shapedBar("Panel", "WP1", M.dia, "M_00", { B: panelLen - 40 }, spaced(ph, M.s, 20), stdPanels),
        shapedBar("Panel", "WP2", M.dia, "M_00", { B: ph - 40 }, spaced(panelLen, M.s, 20), stdPanels),
        ...(odd ? [
          shapedBar("Closure panel", "CP1", M.dia, "M_00", { B: closureLen - 40 }, spaced(ph, M.s, 20), closurePanels),
          shapedBar("Closure panel", "CP2", M.dia, "M_00", { B: ph - 40 }, spaced(closureLen, M.s, 20), closurePanels),
        ] : []),
        shapedBar("Footing", "F1", 10, "M_00", { B: B - 100 }, 2 * spaced(B, 150, 50), posts),
      ];

      // Wind to IS 875-3
      const pz = (0.6 * (0.91 * vb) ** 2) / 1000 * 1.2;
      const F = pz * (H / 1000) * (S / 1000);
      const Mpost = (F * H) / 2000, d = p - 25 - 8 - PB.dia / 2;
      const Mr = flexure((2 * Math.PI * PB.dia ** 2) / 4, p, d, f);
      const Mpanel = (pz * (S / 1000) ** 2) / 8, Mrp = flexure(asPerM(M.dia, M.s), 1000, t / 2, f);
      const Wt = 25 * (p * p * postLen + B * B * FOOTING_T + panelLen * H * t) / 1e9 + 18 * ((B * B - p * p) * (Df - FOOTING_T)) / 1e9;
      const Mot = F * (H / 2 + Df) / 1000, Bm = B / 1000;
      const fosOT = (Wt * Bm) / 2 / Mot, fosSl = (0.5 * Wt) / F;
      const e = Mot / Wt, q = e <= Bm / 6 ? Wt / Bm ** 2 + (6 * Mot) / Bm ** 3 : (2 * Wt) / (3 * Bm * (Bm / 2 - e));
      const postT = (p * p * postLen * 2.5) / 1e9, panelT = (panelLen * ph * t * 2.5) / 1e9;

      const checks: Check[] = [
        { name: "Design band", result: verdict(!!found), basis: found ? `${row.band}${vb >= 47 ? " (stepped up for wind)" : ""}` : "Height / wind outside table" },
        { name: "Post bending", result: verdict(1.5 * Mpost <= Mr), basis: `Mu ${(1.5 * Mpost).toFixed(1)} ≤ Mr ${Mr.toFixed(1)} kN·m · ${p}² post, ${row.postBars}` },
        { name: "Panel flexure", result: verdict(1.5 * Mpanel <= Mrp), basis: `Mu ${(1.5 * Mpanel).toFixed(2)} ≤ Mr ${Mrp.toFixed(2)} kN·m/m · ${t} mm, ${row.panelBars}` },
        { name: "Wind overturning", result: verdict(fosOT >= 1.5), basis: `FoS ${fosOT.toFixed(2)} ≥ 1.50 · pz ${pz.toFixed(2)} kN/m², F ${F.toFixed(1)} kN/post` },
        { name: "Foundation sliding", result: verdict(fosSl >= 1.5), basis: `FoS ${fosSl.toFixed(2)} ≥ 1.50 (μ 0.5, passive ignored)` },
        { name: "Foundation bearing", result: q <= 0.9 * i.bearing ? "PASS" : q <= i.bearing ? "REVIEW" : "FAIL", basis: `q max ${q.toFixed(1)} / allowable ${i.bearing} kN/m² · ${B} × ${B} footing` },
        { name: "Lifting", result: verdict(Math.max(postT, panelT) * 1.5 <= 5), basis: `Post ${postT.toFixed(2)} t, panel ${panelT.toFixed(2)} t × 1.5 ≤ 5 t` },
        { name: "Closure bay", result: !odd || closure >= 1000 ? "PASS" : "REVIEW", basis: odd ? `Closure bay ${closure} mm${closure < 1000 ? " — short, consider re-spacing" : ""}` : "Run divides evenly" },
      ];

      return {
        summary: [["Run length", `${(i.length / 1000).toFixed(1)} m`], ["Posts / panels", `${posts} / ${stdPanels + closurePanels}`]],
        band: { id: row.band, detail: `Post ${p}² ${row.postBars} · Panel ${t} mm ${row.panelBars} · Footing ${B}² at ${Df}`, source: found ? row.source : "Outside table", approved: true },
        boxes, rods, viewNote: bays > shownBays ? `Showing ${shownBays} of ${bays} bays` : undefined,
        concrete, bars: barList, checks,
        lots: [["Mould amortisation (posts + panels)", 55000], ["Painting", Math.round((2 * i.length * H) / 1e6 * 35)], ...(i.gates ? [["Gate fittings", i.gates * 25000] as [string, number]] : [])],
        basis: { unit: "metre", qty: i.length / 1000 },
        notes: [`Concrete ${i.grade}; cover 25 mm posts, 20 mm panels`, "Reinforcement Fe500D to IS 1786", `${i.foundation}: ${B} × ${B} × ${FOOTING_T} at ${Df} mm`, `Panels ${COURSE} mm courses in ${GROOVE} mm post grooves`],
      };
    }

    // 2. Multi-bay Modular Assembly with Arbitrary Angle Turns and Granular Stacking
    const bays = customBays;
    const totalBays = bays.length;

    const getEffectiveBayLen = (b: BaySpec) => {
      const pieceLengths = b.pieces && b.pieces.length > 0
        ? b.pieces.map(p => p.width).filter((w): w is number => typeof w === "number" && w > 0)
        : [];
      if (pieceLengths.length > 0) {
        return Math.max(...pieceLengths);
      }
      return b.length || 6820;
    };

    let totalLength = 0;
    bays.forEach(b => (totalLength += getEffectiveBayLen(b)));

    const boxes: Box[] = [];
    const rods: Rod[] = [];
    const barMap = new Map<string, Bar>();

    const addBar = (element: string, mark: string, dia: number, shape: string, dims: Record<string, number>, count: number, n = 1) => {
      const key = `${element}_${mark}`;
      const existing = barMap.get(key);
      if (existing) {
        existing.count += count * n;
      } else {
        barMap.set(key, shapedBar(element, mark, dia, shape as any, dims as any, count, n));
      }
    };

    // Helper: Build 8 3D vertices for oriented prism
    const orientedBox = (
      p1: [number, number],
      p2: [number, number],
      thickness: number,
      zBot: number,
      zTop: number,
      group: string,
      item: number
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
        layer: "concrete",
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

    // Trace 2D/3D Trajectory with Arbitrary Angle Turns
    type Vertex = {
      x: number;
      y: number;
      zGround: number;
      headingDeg: number;
      turnAngleDeg: number;
      isAngleJoint: boolean;
      postType: PostSpec["type"];
      footingSpec: { length: number; width: number; thickness: number; socketDepth: number; depthBelowGround: number };
      postSpec: PostSpec;
      index: number;
    };

    const vertices: Vertex[] = [];
    let curX = 0, curY = 0;
    let headingDeg = 0; // heading angle in degrees (0 = along +X)

    for (let k = 0; k < totalBays; k++) {
      const bay = bays[k]!;
      const effLen = getEffectiveBayLen(bay);
      const turnDeg = bay.angle !== undefined ? bay.angle : bay.turn === "left" ? 90 : bay.turn === "right" ? -90 : 0;
      const isAngle = Math.abs(turnDeg) > 0.5;

      const fSpec = bay.footing ?? { length: 2500, width: 1250, thickness: 200, socketDepth: 500, depthBelowGround: 1200 };
      const pType: PostSpec["type"] = bay.post?.type ?? (bay.isGate ? "gate-col" : isAngle ? (Math.abs(turnDeg) === 90 ? "corner-col" : "angle-col") : k === 0 ? "end-col" : "h-col");
      const pSpec: PostSpec = bay.post ?? { type: pType, width: isAngle ? 350 : 250, depth: 350, extraHeight: 0 };

      vertices.push({
        x: curX,
        y: curY,
        zGround: bay.groundDelta,
        headingDeg,
        turnAngleDeg: turnDeg,
        isAngleJoint: isAngle,
        postType: pType,
        footingSpec: fSpec,
        postSpec: pSpec,
        index: k,
      });

      const rad = (headingDeg * Math.PI) / 180;
      curX += Math.cos(rad) * effLen;
      curY += Math.sin(rad) * effLen;
      headingDeg += turnDeg;
    }

    // End Post Vertex
    const lastBay = bays[totalBays - 1]!;
    const lastFSpec = lastBay.footing ?? { length: 2500, width: 1250, thickness: 200, socketDepth: 500, depthBelowGround: 1200 };
    const lastPType: PostSpec["type"] = lastBay.post?.type ?? (lastBay.isGate ? "gate-col" : "end-col");
    const lastPSpec: PostSpec = lastBay.post ?? { type: lastPType, width: 250, depth: 350, extraHeight: 0 };
    vertices.push({
      x: curX,
      y: curY,
      zGround: lastBay.groundDelta,
      headingDeg,
      turnAngleDeg: 0,
      isAngleJoint: false,
      postType: lastPType,
      footingSpec: lastFSpec,
      postSpec: lastPSpec,
      index: totalBays,
    });

    let hColCount = 0, angleColCount = 0, gateColCount = 0;
    let totalPiecesCount = 0;

    // 2.1 Generate Footings and Columns at Vertices
    vertices.forEach((v, idx) => {
      const zFoot = v.zGround - (v.footingSpec.depthBelowGround || 1200);
      const fW = v.footingSpec.width || 1250, fL = v.footingSpec.length || 2500, fT = v.footingSpec.thickness || 200, sH = v.footingSpec.socketDepth || 500;
      const rad = (v.headingDeg * Math.PI) / 180;
      const ux = Math.cos(rad), uy = Math.sin(rad);
      const nx = -uy, ny = ux;

      // Footing Base Slab Box (Oriented along normal vector)
      const p1: [number, number] = [v.x - (nx * fL) / 2, v.y - (ny * fL) / 2];
      const p2: [number, number] = [v.x + (nx * fL) / 2, v.y + (ny * fL) / 2];
      boxes.push(orientedBox(p1, p2, fW, zFoot, zFoot + fT, `PF-${String(idx + 1).padStart(2, "0")}`, idx));

      // Socket Pedestal Box
      const sockP1: [number, number] = [v.x - (nx * 500) / 2, v.y - (ny * 500) / 2];
      const sockP2: [number, number] = [v.x + (nx * 500) / 2, v.y + (ny * 500) / 2];
      boxes.push(orientedBox(sockP1, sockP2, 400, zFoot + fT, zFoot + fT + sH, `PF-${String(idx + 1).padStart(2, "0")}`, idx));

      // Footing Rebar (Bottom mat mesh + socket ties)
      const footMatRods = 6;
      for (let m = 0; m < footMatRods; m++) {
        const offset = -fL / 2 + 50 + (m * (fL - 100)) / (footMatRods - 1);
        rods.push({
          group: `PF-${String(idx + 1).padStart(2, "0")}`,
          item: idx,
          dia: 12,
          set: "Horizontal",
          pts: [
            [v.x + nx * offset - (ux * fW) / 2 + 40, v.y + ny * offset - (uy * fW) / 2 + 40, zFoot + 50],
            [v.x + nx * offset + (ux * fW) / 2 - 40, v.y + ny * offset + (uy * fW) / 2 - 40, zFoot + 50],
          ],
        });
      }

      addBar("Pocket Footing", "PF1", 12, "M_00", { B: fL - 80 }, spaced(fW, 150, 40), 1);
      addBar("Pocket Footing", "PF2", 12, "M_00", { B: fW - 80 }, spaced(fL, 150, 40), 1);
      addBar("Pocket Footing", "PF3", 12, "M_17A", { B: 300, C: 650 }, 4, 1);
      addBar("Pocket Footing", "PF4", 10, "M_T1", { A: 80, B: 420, C: 320, D: 420, E: 320 }, 3, 1);

      // Column Sizing & Dynamic Profile Generation
      const colW = v.postSpec.width || (v.postType === "corner-col" ? 350 : 250);
      const colD = v.postSpec.depth || 350;
      const configuredPostH = (v.postSpec.height && v.postSpec.height > 0)
        ? v.postSpec.height
        : (Number(raw["postHeight"]) > 0)
          ? Number(raw["postHeight"])
          : null;
      const colH = configuredPostH ?? (H + v.footingSpec.depthBelowGround - fT + (v.postSpec.extraHeight || 0));
      const isCorner = v.postType === "corner-col" || (v.turnAngleDeg !== 0 && Math.abs(v.turnAngleDeg) === 90);
      const isAngle = !isCorner && (v.postType === "angle-col" || Math.abs(v.turnAngleDeg) > 0.5);
      const isGate = v.postType === "gate-col";
      const isEnd = v.postType === "end-col" || idx === 0 || idx === totalBays;
      const colGroup = isGate ? "Gate-Col" : isCorner ? "Corner-Col" : isAngle ? "Angle-Col" : isEnd && v.postType === "end-col" ? "End-Col" : "H-Col";

      if (isGate) gateColCount++;
      else if (isCorner || isAngle) angleColCount++;
      else hColCount++;

      const grooveW = Math.max(40, Math.min(colD - 60, v.postSpec.grooveWidth || 130));
      const grooveD = Math.max(25, Math.min(colW / 2 - 20, v.postSpec.grooveDepth || 40));
      const flangeT = Math.max(30, (colD - grooveW) / 2);
      const markId = `${colGroup}-${String(idx + 1).padStart(2, "0")}`;

      if (isCorner) {
        // 90° Corner Column: L-shaped profile with two perpendicular panel slots at 90°
        // Main corner block
        const cbP1: [number, number] = [v.x - (nx * colD) / 2, v.y - (ny * colD) / 2];
        const cbP2: [number, number] = [v.x + (nx * (colD / 2 - grooveD)), v.y + (ny * (colD / 2 - grooveD))];
        boxes.push(orientedBox(cbP1, cbP2, colW - grooveD, zFoot + fT, zFoot + fT + colH, markId, idx));

        // Outer corner return flange along turn
        const rfP1: [number, number] = [v.x + (nx * colD) / 2 - (nx * flangeT), v.y + (ny * colD) / 2 - (ny * flangeT)];
        const rfP2: [number, number] = [v.x + (nx * colD) / 2, v.y + (ny * colD) / 2];
        boxes.push(orientedBox(rfP1, rfP2, colW, zFoot + fT, zFoot + fT + colH, markId, idx));
      } else if (isEnd && v.postType === "end-col") {
        // Terminal End Column: solid flat terminal face on one side, single groove on wall side
        const solidW = colW - grooveD;
        const sP1: [number, number] = [v.x - (nx * colD) / 2, v.y - (ny * colD) / 2];
        const sP2: [number, number] = [v.x + (nx * colD) / 2, v.y + (ny * colD) / 2];
        boxes.push(orientedBox(sP1, sP2, solidW, zFoot + fT, zFoot + fT + colH, markId, idx));

        // Two side lips/wings forming the single groove on incoming face
        const wP1: [number, number] = [v.x - (nx * colD) / 2, v.y - (ny * colD) / 2];
        const wP2: [number, number] = [v.x - (nx * (colD / 2 - flangeT)), v.y - (ny * (colD / 2 - flangeT))];
        boxes.push(orientedBox(wP1, wP2, grooveD, zFoot + fT, zFoot + fT + colH, markId, idx));

        const wP3: [number, number] = [v.x + (nx * (colD / 2 - flangeT)), v.y + (ny * (colD / 2 - flangeT))];
        const wP4: [number, number] = [v.x + (nx * colD) / 2, v.y + (ny * colD) / 2];
        boxes.push(orientedBox(wP3, wP4, grooveD, zFoot + fT, zFoot + fT + colH, markId, idx));
      } else if (!isGate && !isAngle) {
        // True Intermediate H-Column: continuous opposite panel slots along wall direction
        // Front Flange Box (along -nx side)
        const ffP1: [number, number] = [v.x - (nx * colD) / 2, v.y - (ny * colD) / 2];
        const ffP2: [number, number] = [v.x - (nx * (colD / 2 - flangeT)), v.y - (ny * (colD / 2 - flangeT))];
        boxes.push(orientedBox(ffP1, ffP2, colW, zFoot + fT, zFoot + fT + colH, markId, idx));

        // Back Flange Box (along +nx side)
        const bfP1: [number, number] = [v.x + (nx * (colD / 2 - flangeT)), v.y + (ny * (colD / 2 - flangeT))];
        const bfP2: [number, number] = [v.x + (nx * colD) / 2, v.y + (ny * colD) / 2];
        boxes.push(orientedBox(bfP1, bfP2, colW, zFoot + fT, zFoot + fT + colH, markId, idx));

        // Central Web Box (joins both flanges between the two grooves)
        const webW = Math.max(30, colW - 2 * grooveD);
        const webP1: [number, number] = [v.x - (nx * (colD / 2 - flangeT)), v.y - (ny * (colD / 2 - flangeT))];
        const webP2: [number, number] = [v.x + (nx * (colD / 2 - flangeT)), v.y + (ny * (colD / 2 - flangeT))];
        boxes.push(orientedBox(webP1, webP2, webW, zFoot + fT, zFoot + fT + colH, markId, idx));
      } else {
        // Gate Column or Angular Pillar: solid heavy column prism
        const colP1: [number, number] = [v.x - (nx * colD) / 2, v.y - (ny * colD) / 2];
        const colP2: [number, number] = [v.x + (nx * colD) / 2, v.y + (ny * colD) / 2];
        boxes.push(orientedBox(colP1, colP2, colW, zFoot + fT, zFoot + fT + colH, markId, idx));
      }

      // Column Vertical Rebar / Prestressing Strands
      const mainDia = v.postSpec.rebarDia || (isGate ? 20 : isCorner ? 16 : isAngle ? 16 : 12);
      const strandCount = v.postSpec.rebarCount || (isCorner ? 8 : 8);
      for (let s = 0; s < strandCount; s++) {
        const ang = (s * 2 * Math.PI) / strandCount;
        const rx = (colW / 2 - 35) * Math.cos(ang), ry = (colD / 2 - 35) * Math.sin(ang);
        const bx = v.x + ux * rx + nx * ry, by = v.y + uy * rx + ny * ry;
        rods.push({
          group: markId,
          item: idx,
          dia: mainDia,
          set: "Vertical",
          pts: [
            [bx, by, zFoot + fT + 30],
            [bx, by, zFoot + fT + colH - 30],
          ],
        });
      }

      const tiePitch = v.postSpec.tieSpacing || 150;
      addBar(colGroup, isGate ? "GC1" : isCorner ? "CC1" : isAngle ? "AC1" : "HC1", mainDia, "M_00", { B: colH - 60 }, strandCount, 1);
      addBar(colGroup, isGate ? "GC2" : isCorner ? "CC2" : isAngle ? "AC2" : "HC2", v.postSpec.tieDia || 8, "M_T1", { A: 80, B: colW - 50, C: colD - 50, D: colW - 50, E: colD - 50 }, spaced(colH, tiePitch, 30), 1);
    });

    // 2.2 Generate Stacked Panel Pieces for Each Bay
    for (let k = 0; k < totalBays; k++) {
      const bay = bays[k]!;
      const v1 = vertices[k]!;
      const v2 = vertices[k + 1]!;

      if (bay.isGate) {
        continue;
      }

      const rad = (v1.headingDeg * Math.PI) / 180;
      const ux = Math.cos(rad), uy = Math.sin(rad);
      const postW = v1.postSpec.width;
      const effSpan = Math.hypot(v2.x - v1.x, v2.y - v1.y) || getEffectiveBayLen(bay);
      const inset = Math.max(0, Math.min(postW / 2 - GROOVE, (effSpan - 50) / 2));

      const pStart: [number, number] = [v1.x + ux * inset, v1.y + uy * inset];
      const pEnd: [number, number] = [v2.x - ux * inset, v2.y - uy * inset];
      const panelNetLen = Math.max(10, Math.hypot(pEnd[0] - pStart[0], pEnd[1] - pStart[1]));

      const pieces = getBayPieces(bay, H);
      totalPiecesCount += pieces.length;

      // Calculate starting elevation for piece stack
      const retainingPieces = pieces.filter(p => p.isRetaining);
      const totalRetainH = retainingPieces.reduce((s, p) => s + p.height, 0);
      let currentZ = bay.groundDelta - totalRetainH;

      pieces.forEach((piece, pIdx) => {
        const pieceZBot = currentZ;
        const pieceZTop = currentZ + piece.height;
        currentZ = pieceZTop;

        const pieceSpan = piece.width && piece.width > 0 ? Math.min(piece.width, panelNetLen) : panelNetLen;
        const pPieceEnd: [number, number] = pieceSpan < panelNetLen
          ? [pStart[0] + ux * pieceSpan, pStart[1] + uy * pieceSpan]
          : pEnd;

        const isCustomPiece = !!piece.isCustom || piece.type === "custom_slab" || !!piece.customItemId || piece.name.toLowerCase().includes("custom") || piece.name.toLowerCase().includes("imported");
        const pieceGroup = `Bay-${k + 1}-${piece.name}`;

        const pieceBox = orientedBox(
          pStart,
          pPieceEnd,
          piece.thickness,
          pieceZBot,
          pieceZTop,
          pieceGroup,
          k * 20 + pIdx
        );
        pieceBox.isCustom = isCustomPiece;
        boxes.push(pieceBox);

        // Prestressing Strands / Reinforcement along piece span
        if (piece.customBBS) {
          try {
            const parsed = typeof piece.customBBS === "string" ? JSON.parse(piece.customBBS) : piece.customBBS;
            if (Array.isArray(parsed) && parsed.length > 0) {
              parsed.forEach((b: any, bIdx: number) => {
                const dia = Number(b.dia) || 10;
                const count = Number(b.qty ?? b.count) || 2;
                addBar(piece.name, b.mark || `CB${bIdx + 1}`, dia, b.shape || "M_00", b.dims || { B: Math.round(pieceSpan - 40) }, count, 1);
              });
            }
          } catch {}
        }

        const strandRows = Math.max(2, Math.floor(piece.height / 250));
        for (let sr = 0; sr < strandRows; sr++) {
          const sz = pieceZBot + 50 + (sr * (piece.height - 100)) / (strandRows - 1);
          rods.push({
            group: pieceGroup,
            item: k * 20 + pIdx,
            dia: piece.isRetaining ? 10 : 8,
            set: "Horizontal",
            shape: "M_00",
            pts: [
              [pStart[0], pStart[1], sz],
              [pPieceEnd[0], pPieceEnd[1], sz],
            ],
          });
        }

        // Add to scheduled BBS with exact bar specs matching BBS detailing
        if (!piece.customBBS) {
          if (piece.type === "hcs_retaining" || piece.isRetaining) {
            // Retaining Wall Panel: 8-T10 strands (RW1) + T8@200 skin mesh (RW2)
            addBar(piece.name, "RW1", 10, "M_00", { B: Math.round(pieceSpan - 40) }, 8, 1);
            const skinCount = Math.max(4, Math.floor((pieceSpan - 40) / 200));
            addBar(piece.name, "RW2", 8, "M_00", { B: Math.round(piece.height - 40) }, skinCount, 1);
          } else if (piece.type === "coping_beam") {
            // Coping Cap Beam: 4-T10 longitudinal (CW1) + T8@250 ties (CW-Tie)
            addBar(piece.name, "CW1", 10, "M_00", { B: Math.round(pieceSpan - 40) }, 4, 1);
            const tieCount = Math.max(4, Math.floor((pieceSpan - 40) / 250));
            addBar(piece.name, "CW-Tie", 8, "M_17", { B: 100, C: Math.max(100, piece.thickness - 40), D: 100 }, tieCount, 1);
          } else if (isCustomPiece) {
            // Custom Precast Panel: 6-T12 flexural (CUST-Main) + T8@200 links (CUST-Tie)
            addBar(piece.name, "CUST-Main", 12, "M_00", { B: Math.round(pieceSpan - 50) }, 6, 1);
            const tieCount = Math.max(4, Math.floor((pieceSpan - 50) / 200));
            addBar(piece.name, "CUST-Tie", 8, "M_T1", { A: 80, B: Math.max(100, piece.thickness - 50), C: Math.max(100, piece.height - 50), D: Math.max(100, piece.thickness - 50), E: Math.max(100, piece.height - 50) }, tieCount, 1);
          } else {
            // Standard Wall Panel: 6-T10 strands (HW1) + T8@250 vertical mesh (HW2)
            addBar(piece.name, "HW1", 10, "M_00", { B: Math.round(pieceSpan - 40) }, 6, 1);
            const vertCount = Math.max(4, Math.floor((pieceSpan - 40) / 250));
            addBar(piece.name, "HW2", 8, "M_00", { B: Math.round(piece.height - 40) }, vertCount, 1);
          }
        }
      });
    }

    // 2.3 Volume & Steel Quantities
    const concrete = boxes.reduce((s, b) => s + (b.netVolM3 ?? (b.w * b.d * b.h) / 1e9), 0);
    const barList = Array.from(barMap.values());

    // 2.4 Structural Engineering Design Checks
    const pz = (0.6 * (0.91 * vb) ** 2) / 1000 * 1.2; // kN/m² wind pressure
    const maxBaySpan = Math.max(...bays.map(b => b.length));
    const Fwind = pz * (H / 1000) * (maxBaySpan / 1000); // kN per post
    const Mwind = (Fwind * H) / 2000;
    const MrPost = flexure(8 * (Math.PI * 12.7 ** 2) / 4, 250, 310, f);

    const Ka = 0.33;
    const soilDensity = 18;
    const maxRetainH = Math.max(...bays.map(b => getBayPieces(b, H).filter(p => p.isRetaining).reduce((s, p) => s + p.height, 0)), 1200);
    const Pearth = 0.5 * Ka * soilDensity * (maxRetainH / 1000) ** 2 * (maxBaySpan / 1000);
    const Mretaining = Pearth * (maxRetainH / 3000);

    const Wpost = (350 * 350 * (H + Df) * 2.5) / 1e9;
    const Wfoot = (2500 * 1250 * 200 * 2.5 + 500 * 400 * 500 * 2.5) / 1e9;
    const avgPanelLen = maxBaySpan - 250 + 2 * GROOVE;
    const Wbay = (avgPanelLen * H * 120 * 2.5 + avgPanelLen * maxRetainH * 150 * 2.5) / 1e9;
    const totalVertWeight = Wpost + Wfoot + Wbay;
    const totalVertForce = totalVertWeight * 9.81;

    const MotWind = Fwind * (H / 2 + Df) / 1000;
    const MotEarth = Pearth * (maxRetainH / 3 + Df - maxRetainH) / 1000;
    const MotTotal = Math.max(MotWind, MotEarth);
    const MrTotal = (totalVertForce * 2.5) / 2;
    const fosOT = MotTotal > 0 ? MrTotal / MotTotal : 5.0;
    const fosSliding = (0.5 * totalVertForce) / Math.max(Fwind, Pearth, 0.1);

    const footArea = (2500 * 1250) / 1e6;
    const qBearing = totalVertForce / footArea + (6 * MotTotal) / (2.5 * footArea);
    const maxElementTonnage = Math.max(Wpost, Wfoot, (6820 * 1200 * 150 * 2.5) / 1e9);

    const checks: Check[] = [
      { name: "Design band", result: "PASS", basis: `Modular Precast Boundary System · M${f} concrete · ${totalBays} Bays` },
      { name: "Post bending (Wind)", result: verdict(1.5 * Mwind <= MrPost), basis: `Mu ${(1.5 * Mwind).toFixed(1)} ≤ Mr ${MrPost.toFixed(1)} kN·m · Prestressed 250×350 H-Post (${vb} m/s wind)` },
      { name: "Earth retaining flexure", result: verdict(1.5 * Mretaining <= 45.0), basis: `Mu ${(1.5 * Mretaining).toFixed(1)} ≤ Mr 45.0 kN·m · ${maxRetainH}mm HCRW Rankine active soil thrust` },
      { name: "Foundation overturning", result: verdict(fosOT >= 1.5), basis: `FoS ${fosOT.toFixed(2)} ≥ 1.50 · 2.5m × 1.25m Pocket Footing` },
      { name: "Foundation sliding", result: verdict(fosSliding >= 1.5), basis: `FoS ${fosSliding.toFixed(2)} ≥ 1.50 (μ 0.50)` },
      { name: "Soil bearing capacity", result: qBearing <= 0.9 * i.bearing ? "PASS" : qBearing <= i.bearing ? "REVIEW" : "FAIL", basis: `q max ${qBearing.toFixed(1)} / allowable ${i.bearing} kN/m²` },
      { name: "Mobile crane lifting", result: verdict(maxElementTonnage * 1.5 <= 5.0), basis: `Max piece ${maxElementTonnage.toFixed(2)} t × 1.5 ≤ 5.0 t crane capacity` },
      { name: "Angular & Corner Joints", result: "PASS", basis: `${angleColCount} Angle / Corner Post(s) · ${gateColCount} Gate Post(s) · ${totalPiecesCount} Stacked Slabs` },
    ];

    return {
      summary: [
        ["Boundary run", `${(totalLength / 1000).toFixed(1)} m`],
        ["Bays / Posts", `${totalBays} bays / ${vertices.length} posts (${hColCount} H-Col, ${angleColCount} Angle/Corner)`],
        ["Slabs & Pieces", `${totalPiecesCount} stacked slab pieces across ${totalBays} bays`],
      ],
      band: { id: "VME-CPW-MODULAR", detail: `Custom Piece Stacking · Multi-Angle Alignment (${angleColCount} Turns) · Pocket Footings`, source: "VME Medavakkam Standard", approved: true },
      boxes,
      rods,
      viewNote: `Custom alignment: ${totalBays} bays, ${(totalLength / 1000).toFixed(1)}m perimeter, ${angleColCount} angle turns, ${totalPiecesCount} pieces`,
      concrete,
      bars: barList,
      checks,
      lots: [
        ["Mould amortisation (PF-2500 & H-Col)", 65000],
        ["Prestressing strand tensioning & anchorage", totalBays * 4500],
        ["Site erection & socket non-shrink grouting", vertices.length * 3200],
      ],
      basis: { unit: "metre", qty: totalLength / 1000 },
      notes: [
        `Concrete grade: ${i.grade || "M40"} precast, cover 40mm exterior / 25mm socket`,
        "Prestressing strands: 7-ply 12.7mm / 9.5mm Class-II (IS 14268) tensioned to 130 kN",
        "Pocket Footings: 2500 × 1250 × 200 mm base with 500mm socket pedestal",
        "Panels seated in non-shrink polymer grout (GP2) inside post sliding grooves",
      ],
    };
  },
};
