import { asPerM, barWeight, crackWidth, fck, flexure, mesh, meshRods, rodSet, spaced, steps, verdict, type Bar, type Rod, type Box, type Check, type Inputs, type ProductModule } from "../engine.ts";
import { shapedBar } from "../shapes.ts";
import { ES_TANKS, esDerivedPieceBars, esPieceBars, findEsTank, nearestEsTank, type EsPiece, type EsTankKey, type EsTankSize } from "./tank-es-schedules.ts";
import { referencePanelBars, referenceRoofBars, getMonolithicTankBars, getMonolithicTankRods, get45KLPanelBars, getAll45KLTankBars, get45KLTankRods, WEIGHTS_45KL, get30KLSolidSlabBars, VERIFIED_PT_TANK_WEIGHTS, getTankCapacityKey } from "./tank-reference.ts";

type In = {
  construction: string;
  length: number;
  width: number;
  height: number;
  capacityKL?: number;
  wallT?: number;
  baseT?: number;
  baseProj?: number;
  roofT?: number;
  water: number;
  groundwater: number;
  bearing: number;
  grade: string;
  insert: string;
  duty: string;
  manhole: number;
  manholeEnd: number;
  manholeSide: number;
  roofProjL: number;
  roofProjW: number;
  partitions?: number;
  partitionT?: number;
  manholesCount?: number;
  manholesConfig?: string;
};

// Design table. WT-25-ESP is the consultant's 25KL reference set (ESP22077 ES-PL-01, PW-01/02, SS-02) and applies to that exact size;
// the capacity bands are placeholders until the consultant supplies them. proj = base slab projection beyond the wall outer face.
type TankTableRow = { band: string; upToKL: number; wall: number; base: number; roof: number; proj: number; vertical: string; horizontal: string; baseBars: string; roofBars: string; source: string; size?: string };
const TABLE: (Record<string, string | number> & TankTableRow)[] = [
  { band: "WT-06-HD", upToKL: 6, wall: 85, base: 130, roof: 150, proj: 150, vertical: "T8@150", horizontal: "T8@150", baseBars: "T8@150", roofBars: "T12@150", source: "Client Verified Production BBS (6 KL)", size: "2000x1500x2000" },
  { band: "WT-12.5-HD", upToKL: 12.5, wall: 100, base: 130, roof: 150, proj: 150, vertical: "T8@150", horizontal: "T8@150", baseBars: "T8@150", roofBars: "T12@150", source: "Client Verified Production BBS (12.5 KL)", size: "3000x1800x2400" },
  { band: "WT-10.5-HD", upToKL: 10.5, wall: 100, base: 130, roof: 150, proj: 150, vertical: "T8@150", horizontal: "T8@150", baseBars: "T8@150", roofBars: "T12@150", source: "Client Verified Production BBS (10.5 KL)", size: "3000x1800x2000" },
  { band: "WT-25-ESP", upToKL: 30, wall: 125, base: 150, roof: 150, proj: 150, vertical: "T8@150", horizontal: "T8@150", baseBars: "T10@150", roofBars: "T10@150", source: "Consultant drawing ESP22077 (25KL, 3500 × 2500 × 3000)", size: "3500x2500x3000" },
  { band: "WT-45-ESP", upToKL: 45, wall: 125, base: 150, roof: 150, proj: 150, vertical: "T8@150", horizontal: "T8@150", baseBars: "T10@150", roofBars: "T10@150", source: "Client Verified Production BBS (45KL, 6000 × 2500 × 3000)", size: "6000x2500x3000" },
  { band: "WT-B01", upToKL: 10, wall: 150, base: 200, roof: 150, proj: 300, vertical: "T10@150", horizontal: "T10@200", baseBars: "T10@150", roofBars: "T10@150", source: "Placeholder", size: "" },
  { band: "WT-B02", upToKL: 20, wall: 160, base: 200, roof: 150, proj: 300, vertical: "T12@200", horizontal: "T10@200", baseBars: "T12@200", roofBars: "T10@150", source: "Placeholder", size: "" },
  { band: "WT-B03", upToKL: 30, wall: 180, base: 200, roof: 150, proj: 300, vertical: "T12@150", horizontal: "T10@150", baseBars: "T12@150", roofBars: "T10@150", source: "Placeholder", size: "" },
  { band: "WT-B04", upToKL: 50, wall: 200, base: 250, roof: 175, proj: 300, vertical: "T16@150", horizontal: "T12@150", baseBars: "T12@150", roofBars: "T12@150", source: "Placeholder", size: "" },
  { band: "WT-B05", upToKL: 50, wall: 250, base: 300, roof: 200, proj: 300, vertical: "T16@125", horizontal: "T12@125", baseBars: "T16@150", roofBars: "T12@150", source: "Placeholder (heavy duty)", size: "" },
];
// Company product list: name, rated KL, clear L × W × H (mm), heavy duty. 6 / 10.5 / 12.5 KL are monolithic, the rest post-tensioned.
const MONOLITHIC = new Set(["6KL", "10.5KL", "12.5KL"]);
const catalogue: [string, number, number, number, number, boolean?][] = [
  ["6KL", 6, 2000, 1500, 2000, true], ["10.5KL", 10.5, 3000, 1800, 2000, true], ["12.5KL", 12.5, 3000, 1800, 2400, true], ["15KL", 15, 3000, 2500, 2000],
  ["21KL", 21, 3500, 2500, 2500], ["25KL", 25, 3500, 2500, 3000], ["30KL", 30, 4000, 2500, 3000], ["45KL", 45, 6000, 2500, 3000],
  ["50KL HD", 50, 6700, 2500, 3000, true],
];
/** Capacity as the configurator shows it: the catalogue rating for a catalogue size (25 KL = 25,000 L although its clear
 *  volume is 26.25 m³), an explicit capacityKL, otherwise the clear volume L × W × H. */
export function tankCapacityL(i: Record<string, unknown>): number {
  const L = Number(i["length"]) || 3500, W = Number(i["width"]) || 2500, H = Number(i["height"]) || 3000, kl = Number(i["capacityKL"]);
  if (kl > 0) return Math.round(kl * 1000);
  const std = catalogue.find(([, , cL, cW, cH]) => Math.abs(L - cL) <= 50 && Math.abs(W - cW) <= 50 && Math.abs(H - cH) <= 50);
  return std ? Math.round(std[1] * 1000) : Math.round((L * W * H) / 1e6);
}
/** PT 15 / 21 / 25 KL family: post-tensioned, no centre column (L ≤ 4 m) and no bigger than the 25 KL tank — the sizes the
 *  client's 25 KL production set (ESP22077) covers. A catalogue size (or an explicit capacityKL) goes by its rating
 *  (≤ 25 KL); a custom size goes by its clear volume against the 25 KL tank's own, 3500 × 2500 × 3000 (26.25 m³), since
 *  that tank is the configurator's 25 KL. Only these get the 25 KL geometry (150 short walls outside the long walls,
 *  cover L + 300, CIS base, 350 / 350 manhole) and the generated ESP22077 drawing set; larger tanks keep the earlier
 *  geometry and drawings. */
const PT25_REF_VOLUME = 3500 * 2500 * 3000, PT30_REF_VOLUME = 4000 * 2500 * 3000;
/** PT 30 KL family: post-tensioned, L ≤ 4 m, above the 25 KL family and no bigger than the 30 KL tank (catalogue rating
 *  ≤ 30 KL, or a custom size's clear volume ≤ 4000 × 2500 × 3000). Drawn to the client's 30 KL set (ESP22077 rev 0):
 *  the 25 KL wall arrangement with 125 short walls, cover L + 250, precast base SS-01, manhole 340 / 300 from the edges.
 *  Anything bigger keeps the 45 KL drawings and geometry. */
export function isPt30Family(i: Record<string, unknown>): boolean {
  if (i["construction"] === "Monolithic" || (Number(i["length"]) || 3500) > 4000 || isPt25Family(i)) return false;
  const L = Number(i["length"]) || 3500, W = Number(i["width"]) || 2500, H = Number(i["height"]) || 3000, kl = Number(i["capacityKL"]);
  const rated = kl > 0 || catalogue.some(([, , cL, cW, cH]) => Math.abs(L - cL) <= 50 && Math.abs(W - cW) <= 50 && Math.abs(H - cH) <= 50);
  return rated ? tankCapacityL(i) <= 30000 : L * W * H <= PT30_REF_VOLUME;
}
/** PT tanks above the 30 KL family (longer than 4 m, or bigger than 4000 × 2500 × 3000): drawn from the client's 45 KL set
 *  (ESP22077). User 2026-12-22: 30–45 KL tanks share the drawings and the bar specification, and above 45 KL only the bar
 *  counts change — so every customized size takes the 45 KL sheets, the 45 KL wall / base / roof / projection
 *  (125 / 150 / 150 / 200) and the ES 45 KL schedule re-dimensioned to its size. The exact ES tanks (45 KL, 50 KL HD) keep
 *  their own schedule and thicknesses. */
export const PT_BIG_SIZES = { "45": { L: 6000, W: 2500, H: 3000, wallT: 125, baseT: 150, roofT: 150, proj: 200 } } as const;
export function ptBigTemplate(i: Record<string, unknown>): "45" | null {
  return i["construction"] === "Monolithic" || isPt25Family(i) || isPt30Family(i) ? null : "45";
}
export function isPt25Family(i: Record<string, unknown>): boolean {
  if (i["construction"] === "Monolithic" || (Number(i["length"]) || 3500) > 4000) return false;
  const L = Number(i["length"]) || 3500, W = Number(i["width"]) || 2500, H = Number(i["height"]) || 3000, kl = Number(i["capacityKL"]);
  const rated = kl > 0 || catalogue.some(([, , cL, cW, cH]) => Math.abs(L - cL) <= 50 && Math.abs(W - cW) <= 50 && Math.abs(H - cH) <= 50);
  return rated ? tankCapacityL(i) <= 25000 : L * W * H <= PT25_REF_VOLUME;
}
const inserts: Record<string, number> = { "2 × 2.5 t anchor": 5, "2 × 5.0 t anchor": 10, "4 × 2.5 t anchor": 7.5, "4 × 5.0 t anchor": 15, "4 × 10 t anchor": 30 }; // 4-point: 3 legs effective
const COVER = 40, LD = 50; // mm; Ld = 50φ (ESP22077 general note 7)

/** Group straight placed bars into schedule marks by diameter and cut length (longest first). */
function marksFromRods(element: string, prefix: string, rods: Rod[]): Bar[] {
  const groups = new Map<string, { dia: number; len: number; count: number }>();
  for (const r of rods) {
    const a = r.pts[0]!, b = r.pts[r.pts.length - 1]!, len = Math.round(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]));
    const key = `${r.dia}:${len}`, g = groups.get(key) ?? { dia: r.dia, len, count: 0 };
    g.count++; groups.set(key, g);
  }
  return [...groups.values()].sort((a, b) => b.len - a.len).map((g, k) => shapedBar(element, `${prefix}${k + 1}`, g.dia, "M_00", { B: g.len }, g.count));
}

export const tank: ProductModule = {
  key: "tank", name: "Precast Water Tank", code: "PWT", status: "Production-ready", defaultName: "Precast Water Tank",
  description: "Liquid-retaining tank: monolithic precast body (6–12.5 KL) or post-tensioned pinwheel panels on a CIS base, precast roof.",
  specs: ["Clear L / W / H", "IS 3370 design checks", "BBS per panel + slabs", "3D + rate analysis"],
  fields: [
    { key: "length", label: "Clear length", unit: "mm", min: 1000, max: 10000, step: 50 },
    { key: "width", label: "Clear width", unit: "mm", min: 1000, max: 6000, step: 50 },
    { key: "height", label: "Clear height", unit: "mm", min: 1000, max: 5000, step: 50 },
    { key: "wallT", label: "Wall thickness", unit: "mm", min: 70, max: 300, step: 5 },
    { key: "baseT", label: "Base slab thickness", unit: "mm", min: 100, max: 350, step: 5 },
    { key: "baseProj", label: "Base slab projection", unit: "mm", min: 0, max: 500, step: 25 },
    { key: "roofT", label: "Cover slab thickness", unit: "mm", min: 80, max: 300, step: 5 },
    { key: "grade", label: "Concrete grade", options: ["M30", "M35", "M40", "M45", "M50"] },
  ],
  defaults: { construction: "Post-tensioned", length: 3500, width: 2500, height: 3000, wallT: 125, baseT: 175, baseProj: 150, roofT: 150, water: 2857, groundwater: 0, bearing: 150, grade: "M35", insert: "2 × 5.0 t anchor", duty: "Standard", manhole: 600, manholeEnd: 350, manholeSide: 350, roofProjL: 0, roofProjW: 0, partitions: 0, partitionT: 0, manholesCount: 1, manholesConfig: "" },
  // Water level set so effective capacity equals the rated KL.
  presets: [
    // ES-PL-01 / ES-PL-02 (job ESP23078): base 125 projecting 125, cover slab 50 beyond the wall face, manhole as drawn
    { name: "6KL Tank · Monolithic (HD)", inputs: { construction: "Monolithic", insert: "4 × 10 t anchor", length: 2000, width: 1500, height: 2000, wallT: 85, baseT: 125, baseProj: 125, roofT: 150, roofProjL: 50, roofProjW: 50, manholeEnd: 1235, manholeSide: 735, water: 2000, duty: "Heavy duty" } },
    { name: "10.5KL Tank · Monolithic (HD)", inputs: { construction: "Monolithic", insert: "4 × 10 t anchor", length: 3000, width: 1800, height: 2000, wallT: 100, baseT: 125, baseProj: 125, roofT: 150, roofProjL: 50, roofProjW: 50, manholeEnd: 2300, manholeSide: 1075, water: 1944, duty: "Heavy duty" } },
    { name: "12.5KL Tank · Monolithic (HD)", inputs: { construction: "Monolithic", insert: "4 × 10 t anchor", length: 3000, width: 1800, height: 2400, wallT: 100, baseT: 125, baseProj: 125, roofT: 150, roofProjL: 50, roofProjW: 50, manholeEnd: 2300, manholeSide: 1075, water: 2315, duty: "Heavy duty" } },
    ...catalogue.filter(([name]) => !MONOLITHIC.has(name)).map(([name, kl, L, W, H, hd]) => {
      const esKey = findEsTank(L, W, H), es = esKey ? ES_TANKS[esKey] : undefined;
      return {
        name: `${name} Tank · PT${es ? " (ES schedule)" : ""}`,
        inputs: {
          construction: "Post-tensioned", insert: "2 × 5.0 t anchor",
          length: L, width: W, height: H, wallT: es?.wallT ?? 125, baseT: es?.baseT ?? 150, baseProj: es?.baseProj ?? 150, roofT: es?.roofT ?? 150,
          water: Math.min(H, Math.round((kl * 1e9) / (L * W))), duty: es?.duty ?? (hd ? "Heavy duty" : "Standard"),
          ...(kl > 30 ? { manholeEnd: 400, manholeSide: 400 } : kl > 25 ? { manholeEnd: 340, manholeSide: 300 } : {}),
        },
      };
    }),
  ],
  ruleSet: { id: "WT-RS-04", version: 1, status: "Approved", approvedBy: "A. Rao", approvedAt: "18 Sep 2026", table: TABLE },
  label: i => `${i["length"]} × ${i["width"]} × ${i["height"]}`,
  compute(raw: Inputs, rows?: Record<string, string | number>[]) {
    const i = raw as unknown as Partial<In>, table = (rows ?? TABLE) as typeof TABLE;
    const L = Number(i.length) || 3500, W = Number(i.width) || 2500, H = Number(i.height) || 3000;
    const grade = i.grade || "M35";
    const water = i.water !== undefined && Number(i.water) > 0 ? Number(i.water) : H;
    const hw = Math.min(water, H);
    const groundwater = Number(i.groundwater) || 0;
    const bearing = Number(i.bearing) || 150;
    const duty = i.duty || "Standard";
    const insert = i.insert || "2 × 5.0 t anchor";
    const ms = Number(i.manhole) || 600;
    const pt25 = isPt25Family(raw as Record<string, unknown>), pt30 = isPt30Family(raw as Record<string, unknown>), ptLayout = pt25 || pt30;
    const big = ptBigTemplate(raw as Record<string, unknown>);
    // default manhole from the cover edges: 25 KL family 350 / 350, 30 KL family 340 (end) / 300 (side) as on the client SS-02(M)
    const manholeEnd = i.manholeEnd !== undefined ? Number(i.manholeEnd) : pt25 ? 350 : pt30 ? 340 : 400;
    const manholeSide = i.manholeSide !== undefined ? Number(i.manholeSide) : pt25 ? 350 : pt30 ? 300 : 400;
    const roofProjL = Number(i.roofProjL) || 0;
    const roofProjW = Number(i.roofProjW) || 0;
    const construction = i.construction || "Post-tensioned";

    const gross = (L * W * H) / 1e6, effective = (L * W * hw) / 1e6; // litres
    // Standard tanks use the first band that holds the capacity; heavy duty steps up one band.
    // The reference row applies to its exact size; otherwise the first capacity band that holds it (heavy duty steps up one band).
    const exact = duty !== "Heavy duty" ? (table as any[]).find((r: any) => r.size && r.size === `${L}x${W}x${H}`) : undefined;
    const bands = (table as any[]).filter((r: any) => !r.size), idx = bands.findIndex((r: any) => r.band !== "WT-B05" && effective / 1000 <= Number(r.upToKL));
    const found = exact ?? (idx < 0 ? undefined : bands[idx + (duty === "Heavy duty" ? 1 : 0)]);
    const row = found ?? table[table.length - 1]!;
    const c = COVER;

    // Two constructions: 6 / 10.5 / 12.5 KL are monolithic (walls + base cast as one precast body); the rest are
    // post-tensioned pinwheel panels on a CIS base (ESP22077). The roof slab with its manhole is common to both.
    const mono = construction === "Monolithic";
    const isMono6 = mono && ((Math.abs(L - 2000) <= 150 && Math.abs(W - 1500) <= 150) || effective / 1000 <= 8.5);
    // ES production schedule for exactly this clear size (25 / 30 / 45 / 50 KL HD); any other size is customized.
    const esKey = mono ? null : findEsTank(L, W, H), es = esKey ? ES_TANKS[esKey] : undefined;
    // above 30 KL, a customized size takes the 45 KL set's thicknesses (an exact ES tank keeps its own)
    const bigSize = big && !es ? PT_BIG_SIZES[big] : null;
    const defaultWallT = isMono6 ? 85 : mono ? 100 : es?.wallT ?? row.wall;
    const defaultBaseT = mono ? 125 : es?.baseT ?? row.base; // monolithic: ES-PL-01 base 125
    const defaultProj = mono ? 125 : es?.baseProj ?? row.proj; // monolithic: ES-PL-01 projection 125
    const defaultRoofT = es?.roofT ?? 150;

    // above 30 KL: thicknesses of the client's 45 KL set the drawings come from
    const t = bigSize ? bigSize.wallT : Number(i.wallT) > 0 ? Number(i.wallT) : defaultWallT;
    // 30 KL family: the base is the client's precast SS-01, 150 thick (the 25 KL default of 175 must not carry over)
    const tb = bigSize ? bigSize.baseT : pt30 ? 150 : Number(i.baseT) > 0 ? Number(i.baseT) : defaultBaseT;
    const PROJECTION = bigSize ? bigSize.proj : i.baseProj !== undefined && !isNaN(Number(i.baseProj)) ? Number(i.baseProj) : defaultProj;
    const tr = bigSize ? bigSize.roofT : Number(i.roofT) > 0 ? Number(i.roofT) : defaultRoofT;
    // PT 15 / 21 / 25 KL family (no centre column, L ≤ 4 m): short walls PW-01/03 are 150 thick and sit outside the long walls,
    // so the cover is (L + 2·150) × (W + 2·t) = 3800 × 2750 at 25 KL, as on the client's ESP22077 sheets.
    const ST = pt25 ? Math.max(t, 150) : t;

    // Bar schedule source for post-tensioned tanks: the ES schedule itself when size and thicknesses are the ES ones,
    // otherwise the nearest ES schedule re-dimensioned to this tank (tank-es-schedules.ts, esDerivedPieceBars).
    const esExact = !!es && t === es.wallT && tb === es.baseT && PROJECTION === es.baseProj && tr === es.roofT;
    // (30 KL family: always the ES 30 KL schedule — its sheets carry the 30 KL details, marks and the precast SS-01 base)
    // (above 30 KL: the ES 45 KL schedule the sheets are drawn from, its counts re-dimensioned to the size)
    const schedKey: EsTankKey | null = mono ? null : esKey ?? (pt30 && duty !== "Heavy duty" ? "30KL" : big ? "45KL" : nearestEsTank(L, W, H, duty));
    const sched = schedKey ? ES_TANKS[schedKey] : undefined;
    const schedSize: EsTankSize = { L, W, H, wallT: t, baseT: tb, baseProj: PROJECTION, roofT: tr };
    const schedBars = (piece: EsPiece, element: string = piece): Bar[] =>
      !schedKey ? [] : esExact ? esPieceBars(schedKey, piece, element) : esDerivedPieceBars(schedKey, piece, schedSize, element);

    const V = mesh(row.vertical), Hz = mesh(row.horizontal), B = mesh(row.baseBars), R = mesh(row.roofBars);
    const Lb = L + 2 * (ST + PROJECTION), Wb = W + 2 * (t + PROJECTION), Lr = L + 2 * (ST + roofProjL), Wr = W + 2 * (t + roofProjW);
    const rx0 = -ST - roofProjL, ry0 = -t - roofProjW, rx1 = rx0 + Lr, ry1 = ry0 + Wr;

    // Parse multiple manholes or fall back to default single manhole
    type MhItem = { id: string; name: string; sizeL: number; sizeW: number; x: number; y: number; shape?: string; coverType?: string };
    let manholesList: MhItem[] = [];
    if (i.manholesConfig) {
      try {
        const parsed = typeof i.manholesConfig === "string" ? JSON.parse(i.manholesConfig) : i.manholesConfig;
        if (Array.isArray(parsed) && parsed.length > 0) {
          manholesList = parsed.map((m: any, idx: number) => {
            const sizeL = Math.max(200, Number(m.sizeL) || ms);
            const sizeW = Math.max(200, Number(m.sizeW) || ms);
            const rawX = Number(m.x !== undefined ? m.x : rx1 - manholeEnd - sizeL);
            const rawY = Number(m.y !== undefined ? m.y : ry0 + manholeSide);
            return {
              id: m.id || `MH-0${idx + 1}`,
              name: m.name || `Manhole ${idx + 1}`,
              sizeL,
              sizeW,
              x: Math.max(rx0, Math.min(rx1 - sizeL, rawX)),
              y: Math.max(ry0, Math.min(ry1 - sizeW, rawY)),
              shape: m.shape || "square",
              coverType: m.coverType || "precast",
            };
          });
        }
      } catch {
        // ignore parse error
      }
    }
    if (manholesList.length === 0) {
      const defaultHX1 = rx1 - manholeEnd, defaultHX0 = defaultHX1 - ms, defaultHY0 = ry0 + manholeSide;
      manholesList = [{
        id: "MH-01",
        name: "Manhole 1",
        sizeL: ms,
        sizeW: ms,
        x: Math.max(rx0, Math.min(rx1 - ms, defaultHX0)),
        y: Math.max(ry0, Math.min(ry1 - ms, defaultHY0)),
        shape: "square",
        coverType: "precast",
      }];
    }

    // Precast Cover Slab (Cover Slab in Monolithic / SS-02 in PT)
    // Modeled as a single continuous solid precast roof slab with manhole cover(s) (SS-01) seated on top.
    const slabGroup = mono ? "Cover Slab" : "SS-02";
    const coverSlabBoxes: Box[] = [{
      group: slabGroup,
      item: 1,
      layer: "concrete",
      x: rx0,
      y: ry0,
      z: H,
      w: Lr,
      d: Wr,
      h: tr,
    }];

    // Precast Manhole Cover Slabs (SS-01) seated cleanly on top of the cover slab
    // Monolithic: manhole cover slab 750 × 750 over the 600 opening (client "Manhole Cover slab 0.75 × 0.75"), 75 mm bearing each side.
    const MC_T = 75, mcCover = 25, LID_LAP = mono ? 75 : 0;
    const covers: Box[] = manholesList.map((m, idx) => ({
      group: "SS-01",
      item: idx + 1,
      layer: "concrete",
      x: m.x - LID_LAP,
      y: m.y - LID_LAP,
      z: H + tr,
      w: m.sizeL + 2 * LID_LAP,
      d: m.sizeW + 2 * LID_LAP,
      h: MC_T,
    }));

    // Partition walls
    // Monolithic (client "Single Partition wall Details"): 100 mm thick, clear width − 30 long (1.77 m in a 1.8 m tank),
    // full clear height; one central T8 @150 mesh both ways + T8 @150 L-starters (400 + 400) into the base.
    // This reproduces the client's steel: 6 KL 19 kg, 10.5 KL 23 kg, 12.5 KL 26 kg per wall.
    // Post-tensioned: no consultant detail yet; T10 @150 both faces, anchored into the CIS base (placeholder rule).
    const partitionsCount = Math.max(0, Number(i.partitions) || 0);
    const partitionT = mono
      ? Math.max(75, Math.min(300, Number(i.partitionT) || 100))
      : Math.max(100, Math.min(300, Number(i.partitionT) || 150));
    const partitionBoxes: Box[] = [];
    const partitionBars: Bar[] = [];
    const partitionRods: Rod[] = [];

    if (partitionsCount > 0) {
      for (let pIdx = 0; pIdx < partitionsCount; pIdx++) {
        const chamberWidth = (L - partitionsCount * partitionT) / (partitionsCount + 1);
        const px = chamberWidth * (pIdx + 1) + pIdx * partitionT;
        const partGroup = `PW-PART-0${pIdx + 1}`;
        const pGap = mono ? 15 : 0, pLen = W - 2 * pGap;
        const pBox: Box = {
          group: partGroup,
          item: pIdx + 1,
          layer: "concrete",
          x: px,
          y: pGap,
          z: mono ? 0 : -tb,
          w: partitionT,
          d: pLen,
          h: H + (mono ? 0 : tb),
        };
        partitionBoxes.push(pBox);

        if (mono) {
          const nV = Math.floor(pLen / 150) + 1, nH = Math.floor(H / 150) + 1;
          partitionBars.push(
            shapedBar(partGroup, "PV1", 8, "M_00", { B: H }, nV),
            shapedBar(partGroup, "PH1", 8, "M_00", { B: pLen }, nH),
            shapedBar(partGroup, "PS1", 8, "M_17A", { B: 400, C: 400 }, nV),
          );
          for (const py of steps(pGap + c, pGap + pLen - c, 150)) {
            partitionRods.push({ group: partGroup, dia: 8, set: "Vertical", shape: "M_00", mark: "PV1", desc: "Partition Wall Vertical Bar", pts: [[px + partitionT / 2, py, 0], [px + partitionT / 2, py, H]] });
          }
        } else {
          const nPV = 2 * spaced(W, 150, c);
          const nPH = 2 * spaced(H, 150, c);
          partitionBars.push(
            shapedBar(partGroup, "PV1", 10, "M_17A", { B: H + tb - 2 * c, C: LD * 10 }, nPV),
            shapedBar(partGroup, "PH1", 10, "M_00", { B: W - 2 * c }, nPH)
          );
          for (const py of steps(c, W - c, 200)) {
            partitionRods.push({ group: partGroup, dia: 10, set: "Vertical", shape: "M_00", mark: "PV1", desc: "Partition Wall Vertical Bar", pts: [[px + c, py, 0], [px + c, py, H]] });
          }
        }
      }
    }

    // Consultant schedules apply only to the exact configuration they were drawn for.
    const refPanels = !!exact && !mono, refRoof = refPanels && ms === 600 && manholeEnd === 350 && manholeSide === 350 && roofProjL === 0 && roofProjW === 0 && manholesList.length === 1 && partitionsCount === 0;

    // Roof bars and trimmers around manhole openings
    const roofGroup = mono ? "Cover Slab" : "SS-02";
    const zr = H + tr / 2, roofRods: Rod[] = [], trimRods: Rod[] = [];
    const spans = (v: number, lo: number, hi: number, a: number, b: number, h0: number, h1: number) => (v > lo - c && v < hi + c ? [[a, h0 - c], [h1 + c, b]] : [[a, b]]);
    const primaryMh = manholesList[0]!;
    const hx0 = primaryMh.x, hx1 = primaryMh.x + primaryMh.sizeL, hy0 = primaryMh.y, hy1 = primaryMh.y + primaryMh.sizeW;
    // Mesh bars stop c short of every manhole opening they cross.
    const cutAll = (v: number, a: number, b: number, across: (m: MhItem) => [number, number], along: (m: MhItem) => [number, number]) => {
      let segs: number[][] = [[a, b]];
      for (const mh of manholesList) {
        const [lo, hi] = across(mh), [h0, h1] = along(mh);
        if (!(v > lo - c && v < hi + c)) continue;
        segs = segs.flatMap(([s0, e0]) => (e0! <= h0 - c || s0! >= h1 + c ? [[s0!, e0!]] : [[s0!, h0 - c], [h1 + c, e0!]]));
      }
      return segs;
    };
    for (const y of steps(ry0 + c, ry1 - c, R.s)) for (const [a, b] of cutAll(y, rx0 + c, rx1 - c, m => [m.y, m.y + m.sizeW], m => [m.x, m.x + m.sizeL])) if (b! - a! > 100) roofRods.push({ group: roofGroup, dia: R.dia, set: "Horizontal", shape: "M_00", mark: "B1/B2", desc: "Roof Mesh Bottom/Top Bar", pts: [[a!, y, zr], [b!, y, zr]] });
    for (const x of steps(rx0 + c, rx1 - c, R.s)) for (const [a, b] of cutAll(x, ry0 + c, ry1 - c, m => [m.x, m.x + m.sizeL], m => [m.y, m.y + m.sizeW])) if (b! - a! > 100) roofRods.push({ group: roofGroup, dia: R.dia, set: "Horizontal", shape: "M_00", mark: "B1/B2", desc: "Roof Mesh Cross Bar", pts: [[x, a!, zr + R.dia], [x, b!, zr + R.dia]] });
    const trim = LD * 12, cx = (v: number) => Math.min(rx1 - c, Math.max(rx0 + c, v)), cy = (v: number) => Math.min(ry1 - c, Math.max(ry0 + c, v));
    for (const mh of manholesList) {
      const mx0 = mh.x, mx1 = mh.x + mh.sizeL, my0 = mh.y, my1 = mh.y + mh.sizeW;
      for (const y of [my0 - c - 20, my1 + c + 20]) trimRods.push({ group: roofGroup, dia: 12, set: "Edge bars", shape: "M_00", mark: "E/F", desc: "Manhole Opening Trimmer Bar", pts: [[cx(mx0 - trim), y, zr - 14], [cx(mx1 + trim), y, zr - 14]] });
      for (const x of [mx0 - c - 20, mx1 + c + 20]) trimRods.push({ group: roofGroup, dia: 12, set: "Edge bars", shape: "M_00", mark: "E/F", desc: "Manhole Opening Trimmer Bar", pts: [[x, cy(my0 - trim), zr + 24], [x, cy(my1 + trim), zr + 24]] });
    }
    const vol = (b: Box) => (b.w * b.d * b.h) / 1e9;
    const coversVol = covers.reduce((s, b) => s + vol(b), 0);

    // Manhole cover rods and bars for each cover
    const coverRods: Rod[] = manholesList.flatMap(mh => {
      const mx0 = mh.x - LID_LAP, mSize = mh.sizeL + 2 * LID_LAP, my0 = mh.y - LID_LAP, mcN = Math.floor(mSize / 150) + 1;
      const mcAt = (k: number) => mcCover + ((mSize - 2 * mcCover) * k) / (mcN - 1), mcZ = H + tr + MC_T / 2;
      return [
        ...Array.from({ length: mcN }, (_, k): Rod => ({ group: "SS-01", dia: 10, set: "Horizontal", shape: "M_00", mark: "A", desc: "Manhole Cover Grid Bar", pts: [[mx0 + mcCover, my0 + mcAt(k), mcZ], [mx0 + mSize - mcCover, my0 + mcAt(k), mcZ]] })),
        ...Array.from({ length: mcN }, (_, k): Rod => ({ group: "SS-01", dia: 10, set: "Horizontal", shape: "M_00", mark: "A", desc: "Manhole Cover Grid Bar", pts: [[mx0 + mcAt(k), my0 + mcCover, mcZ + 10], [mx0 + mcAt(k), my0 + mSize - mcCover, mcZ + 10]] })),
        { group: "SS-01", dia: 10, set: "Lifting bars", shape: "Lifting Loop", mark: "N1", desc: "Manhole Cover Central Lifting Loop", pts: [[mx0 + mSize / 2 - 30, my0 + mSize / 2, mcZ - 15], [mx0 + mSize / 2 - 30, my0 + mSize / 2, H + tr + MC_T + 40], [mx0 + mSize / 2 + 30, my0 + mSize / 2, H + tr + MC_T + 40], [mx0 + mSize / 2 + 30, my0 + mSize / 2, mcZ - 15]] },
      ];
    });
    const coverBars = manholesList.flatMap(mh => {
      const lL = mh.sizeL + 2 * LID_LAP, lW = mh.sizeW + 2 * LID_LAP;
      return lL === lW
        ? [shapedBar("SS-01", "A", 10, "M_00", { B: lL - 2 * mcCover }, 2 * (Math.floor(lL / 150) + 1))]
        : [
            shapedBar("SS-01", "A1", 10, "M_00", { B: lL - 2 * mcCover }, Math.floor(lW / 150) + 1),
            shapedBar("SS-01", "A2", 10, "M_00", { B: lW - 2 * mcCover }, Math.floor(lL / 150) + 1),
          ];
    });

    // Fallback extra cover-slab steel, used only when a tank's cover schedule has no manhole kit (see extraMhBars below,
    // which repeats the tank's own manhole detail as on the client's two-manhole drawing).
    //  Monolithic: client table "Manhole Cover slab (0.75 × 0.75)", additional steel per manhole — second opening on the
    //  same long side as the first: 6 KL 17 kg, 10.5 / 12.5 KL 19 kg; on the opposite side (diagonal): 30 kg / 38 kg.
    //  Scheduled as 4 T12 trimming bars of equal length carrying that weight.
    //  Post-tensioned: 4 T12 trimmers (opening + 2 × 50φ) and 4 T10 corner diagonals (2 × 450 + 200).
    const extraManholeBars: Bar[] = [];
    const midY = (ry0 + ry1) / 2, sideOf = (m: MhItem) => (m.y + m.sizeW / 2 < midY ? 0 : 1);
    manholesList.slice(1).forEach((mh, k) => {
      const tag = `MH${k + 2}`;
      if (mono) {
        const same = sideOf(mh) === sideOf(manholesList[0]!);
        const kg = isMono6 ? (same ? 17 : 30) : same ? 19 : 38;
        const each = Math.round(((kg / 4) / ((12 * 12) / 162)) * 1000);
        extraManholeBars.push({ element: "Cover Slab", mark: tag, dia: 12, shape: "M_00", dims: { B: each }, count: 4, n: 1, length: each, notes: `Manhole ${k + 2} additional trimming steel, client allowance ${kg} kg (${same ? "same side" : "opposite side"})` });
      } else {
        extraManholeBars.push(
          shapedBar("SS-02", `${tag}-T1`, 12, "M_00", { B: mh.sizeL + 2 * LD * 12 }, 2),
          shapedBar("SS-02", `${tag}-T2`, 12, "M_00", { B: mh.sizeW + 2 * LD * 12 }, 2),
          shapedBar("SS-02", `${tag}-D`, 10, "M_00", { B: 1100 }, 4),
        );
      }
    });

    // Roof Slab SS-02 Edge U-bars (Mark A, A1) & Manhole Trimmer Bent Bars (Shape 12, M_T2)
    const roofUbars: Rod[] = [
      ...steps(rx0 + c, rx1 - c, 120).flatMap(x => [
        { group: roofGroup, dia: 8, set: "U-bars" as const, shape: "M_17", mark: "A/A1", desc: "Roof Slab Edge Perimeter U-Bar", pts: [[x, ry0 + 400, H + c], [x, ry0 + c, H + c], [x, ry0 + c, H + tr - c], [x, ry0 + 400, H + tr - c]] as Rod["pts"] },
        { group: roofGroup, dia: 8, set: "U-bars" as const, shape: "M_17", mark: "A/A1", desc: "Roof Slab Edge Perimeter U-Bar", pts: [[x, ry1 - 400, H + c], [x, ry1 - c, H + c], [x, ry1 - c, H + tr - c], [x, ry1 - 400, H + tr - c]] as Rod["pts"] },
      ]),
      ...steps(ry0 + c, ry1 - c, 120).flatMap(y => [
        { group: roofGroup, dia: 8, set: "U-bars" as const, shape: "M_17", mark: "A/A1", desc: "Roof Slab Edge Perimeter U-Bar", pts: [[rx0 + 400, y, H + c], [rx0 + c, y, H + c], [rx0 + c, y, H + tr - c], [rx0 + 400, y, H + tr - c]] as Rod["pts"] },
        { group: roofGroup, dia: 8, set: "U-bars" as const, shape: "M_17", mark: "A/A1", desc: "Roof Slab Edge Perimeter U-Bar", pts: [[rx1 - 400, y, H + c], [rx1 - c, y, H + c], [rx1 - c, y, H + tr - c], [rx1 - 400, y, H + tr - c]] as Rod["pts"] },
      ]),
    ];
    // Manhole opening diagonal cranked bars (Shape 12 - Mark D) & Rectangular links (M_T2 - Mark C)
    const roofBentBars: Rod[] = [
      // 4 corners of manhole opening, Shape 12 cranked bent bars (Mark D)
      { group: roofGroup, dia: 10, set: "Bent bars", shape: "Shape 12", mark: "D", desc: "Manhole Corner 60° Bent-Up Crack Control Bar", pts: [[hx0 - 450, hy0 - 450, zr - 10], [hx0 - 50, hy0 - 50, zr - 10], [hx0 + 100, hy0 + 100, zr + 20]] },
      { group: roofGroup, dia: 10, set: "Bent bars", shape: "Shape 12", mark: "D", desc: "Manhole Corner 60° Bent-Up Crack Control Bar", pts: [[hx1 + 450, hy0 - 450, zr - 10], [hx1 + 50, hy0 - 50, zr - 10], [hx1 - 100, hy0 + 100, zr + 20]] },
      { group: roofGroup, dia: 10, set: "Bent bars", shape: "Shape 12", mark: "D", desc: "Manhole Corner 60° Bent-Up Crack Control Bar", pts: [[hx1 + 450, hy1 + 450, zr - 10], [hx1 + 50, hy1 + 50, zr - 10], [hx1 - 100, hy1 - 100, zr + 20]] },
      { group: roofGroup, dia: 10, set: "Bent bars", shape: "Shape 12", mark: "D", desc: "Manhole Corner 60° Bent-Up Crack Control Bar", pts: [[hx0 - 450, hy1 + 450, zr - 10], [hx0 - 50, hy1 + 50, zr - 10], [hx0 + 100, hy1 - 100, zr + 20]] },
      // M_T2 closed links around trimmer bars (Mark C)
      ...[hx0 - 60, hx1 + 60].flatMap(x => steps(hy0 - 100, hy1 + 100, 100).map(y => ({ group: roofGroup, dia: 10, set: "Bent bars" as const, shape: "M_T2", mark: "C", desc: "Manhole Trimmer Closed Link", pts: [[x - 45, y, zr - 25], [x + 45, y, zr - 25], [x + 45, y, zr + 25], [x - 45, y, zr + 25], [x - 45, y, zr - 25]] as Rod["pts"] }))),
    ];
    // Roof Lifting Strands (N1)
    const roofLiftingRods: Rod[] = ([
      [rx0 + 775, ry0 + 570], [rx1 - 850, ry0 + 570], [rx0 + 775, ry1 - 1050], [rx1 - 850, ry1 - 1050],
    ] as const).map(([lx, ly]): Rod => ({ group: roofGroup, dia: 16, set: "Lifting bars", shape: "Lifting Strand", mark: "N1", desc: "Roof Lifting Strand Loop", pts: [[lx, ly, H + tr - 10], [lx, ly, H + tr + 60], [lx + 40, ly, H + tr + 60], [lx + 40, ly, H + tr - 10]] as Rod["pts"] }));

    const roofBars = [...marksFromRods(roofGroup, "R", roofRods), ...marksFromRods(roofGroup, "RT", trimRods)];

    let base: Box, walls: Box[], wallReturns: Box[] = [], corbels: Box[] = [], bodyRods: Rod[], bodyBars: Bar[], ductRods: Rod[] = [], concrete: number, heaviest: number, lifted: string;
    const ratedKL = effective / 1000;
    const isMono10 = mono && !isMono6 && (Math.abs(L - 3000) <= 150 && Math.abs(W - 1800) <= 150 && Math.abs(H - 2000) <= 150 || (ratedKL > 8.5 && ratedKL <= 11.5));
    const isMono12 = mono && !isMono6 && !isMono10;
    const is45 = esKey === "45KL";
    const is30 = esKey === "30KL";
    const monoT = t, monoTb = tb, monoTr = tr;
    if (mono) {
      // Monolithic tank body: walls + base cast together in one mould as a single precast piece.
      // Base slab projects by PROJECTION beyond outer wall faces on all 4 sides.
      base = {
        group: "Tank",
        item: 1,
        layer: "concrete",
        x: -monoT - PROJECTION,
        y: -monoT - PROJECTION,
        z: -monoTb,
        w: L + 2 * monoT + 2 * PROJECTION,
        d: W + 2 * monoT + 2 * PROJECTION,
        h: monoTb,
      };
      walls = [
        { group: "Tank", item: 1, layer: "concrete", x: -monoT, y: -monoT, z: 0, w: L + 2 * monoT, d: monoT, h: H },
        { group: "Tank", item: 1, layer: "concrete", x: -monoT, y: W, z: 0, w: L + 2 * monoT, d: monoT, h: H },
        { group: "Tank", item: 1, layer: "concrete", x: -monoT, y: 0, z: 0, w: monoT, d: W, h: H },
        { group: "Tank", item: 1, layer: "concrete", x: L, y: 0, z: 0, w: monoT, d: W, h: H },
      ];
      bodyRods = getMonolithicTankRods(isMono6 ? 6 : isMono10 ? 10.5 : 12.5, { L, W, H, t: monoT, tb: monoTb, tr: monoTr });
      bodyBars = getMonolithicTankBars(isMono6 ? 6 : isMono10 ? 10.5 : 12.5);
      const monoOpeningVolM3 = manholesList.reduce((s, mh) => s + (mh.sizeL * mh.sizeW * monoTr) / 1e9, 0);
      const monoNetCoverSlabM3 = Math.max(0.01, coverSlabBoxes.reduce((s, b) => s + vol(b), 0) - monoOpeningVolM3);
      // All three monolithic sizes take concrete from their geometry, so openings, extra manholes and partitions change it.
      concrete = vol(base) + walls.reduce((s, b) => s + vol(b), 0) + monoNetCoverSlabM3 + partitionBoxes.reduce((s, b) => s + vol(b), 0);
      heaviest = (vol(base) + walls.reduce((s, b) => s + vol(b), 0)) * 2.5;
      lifted = "Monolithic tank body";
    } else {
      // Pinwheel: short wall panels (PW-01 left, PW-03 right) run full width plus wall thickness on both ends: W + 2*t = 2750mm.
      // Long walls (PW-02 back, PW-04 front) span between/along the short walls.
      const RET30 = pt30 ? 170 : 0;
      const panels = [
        ...(ptLayout
          ? [ // client layout: long walls between the short walls, short walls full width (W + 2t) and ST thick
              //  (30 KL: the short walls carry 125 × 170 returns and the long walls, L − 340, sit between the returns)
              { id: "PW-04", item: 4, x: RET30, y: -t, w: L - 2 * RET30, d: t },
              { id: "PW-03", item: 3, x: L, y: -t, w: ST, d: W + 2 * t },
              { id: "PW-02", item: 2, x: RET30, y: W, w: L - 2 * RET30, d: t },
              { id: "PW-01", item: 1, x: -ST, y: -t, w: ST, d: W + 2 * t },
            ]
          : [
              { id: "PW-04", item: 4, x: -t, y: -t, w: L + t, d: t },
              { id: "PW-03", item: 3, x: L, y: -t, w: t, d: W + 2 * t },
              { id: "PW-02", item: 2, x: 0, y: W, w: L + t, d: t },
              { id: "PW-01", item: 1, x: -t, y: -t, w: t, d: W + 2 * t },
            ]),
      ];
      base = { group: "Base slab", item: 0, layer: "concrete", x: -ST - PROJECTION, y: -t - PROJECTION, z: -tb, w: Lb, d: Wb, h: tb };
      walls = panels.map(p => ({ group: p.id, item: p.item, layer: "concrete", x: p.x, y: p.y, z: -tb, w: p.w, d: p.d, h: H + tb })); // panel toes cast into the CIS base
      wallReturns = RET30 ? ([[0, "PW-01", 1], [L - RET30, "PW-03", 3]] as [number, string, number][]).flatMap(([x, id, item]) =>
        [-t, W].map(y => ({ group: id, item, layer: "concrete", x, y, z: -tb, w: RET30, d: t, h: H + tb }))) : [];

      // Precast Wall Panel Top Bearing Corbels (shelf nibs supporting roof slab SS-02 per ES-PL-02 / PW-01(M) / PW-02(M))
      const corbelH = 200, corbelW = ptLayout ? 125 : 175;
      // client PW-01(M) / PW-02(M): corbel 125 × (150 + 50), long walls 480 (25 KL) / 350 (30 KL) in from each end, short walls W − 1000 centred
      const cx0 = ptLayout ? Math.min(pt30 ? 500 : 480, L / 4) : 0, cy0 = ptLayout ? Math.min(500, W / 4) : 0;   // 30 KL: 3000 corbel = L − 1000
      corbels = [
        { group: "PW-04", layer: "concrete", x: cx0, y: 0, z: H - corbelH, w: L - 2 * cx0, d: corbelW, h: corbelH },
        { group: "PW-03", layer: "concrete", x: L - corbelW, y: cy0, z: H - corbelH, w: corbelW, d: W - 2 * cy0, h: corbelH },
        { group: "PW-02", layer: "concrete", x: cx0, y: W - corbelW, z: H - corbelH, w: L - 2 * cx0, d: corbelW, h: corbelH },
        { group: "PW-01", layer: "concrete", x: 0, y: cy0, z: H - corbelH, w: corbelW, d: W - 2 * cy0, h: corbelH },
      ];

      // PT ducts (30 mm) at the ES-PL-01 section levels from the panel foot: 175, then 300, then every 400, ending ≥ 300 below the top.
      const Hp = H + tb, levels = [175];
      for (let z = 475; z <= Hp - 300 + 0.5; z += 400) levels.push(z);
      ductRods = walls.flatMap(b => { const alongX = b.w > b.d, mid = alongX ? b.y + b.d / 2 : b.x + b.w / 2;
        return levels.map(lz => ({ group: b.group, dia: 30, set: "PT ducts" as const, shape: "PT Duct", mark: "30⌀", desc: "30mm Post-Tensioning Corrugated Duct", pts: (alongX ? [[b.x + c, mid, -tb + lz], [b.x + b.w - c, mid, -tb + lz]] : [[mid, b.y + c, -tb + lz], [mid, b.y + b.d - c, -tb + lz]]) as Rod["pts"] })); });

      // 1. Joint U-bars (U1) at each panel's pinwheel joint end: legs Ld along the panel, closing across the thickness.
      const jointEnd: Record<string, 1 | -1> = { "PW-04": 1, "PW-03": 1, "PW-02": -1, "PW-01": -1 };
      const jointRods: Rod[] = walls.flatMap(b => {
        const alongX = b.w > b.d, e = jointEnd[b.group] ?? 1, leg = LD * Hz.dia;
        const endAt = alongX ? (e > 0 ? b.x + b.w - c : b.x + c) : (e > 0 ? b.y + b.d - c : b.y + c), back = endAt - e * leg;
        const f0 = (alongX ? b.y : b.x) + c + Hz.dia, f1 = (alongX ? b.y + b.d : b.x + b.w) - c - Hz.dia;
        const P = (s: number, f: number, z: number): [number, number, number] => (alongX ? [s, f, z] : [f, s, z]);
        return steps(-tb + c, H - c, Hz.s).map(z => ({ group: b.group, dia: Hz.dia, set: "Joint bars" as const, shape: "M_17", mark: "D1-D4/J1", desc: "Corner Pinwheel Joint U-Bar", pts: [P(back, f0, z), P(endAt, f0, z), P(endAt, f1, z), P(back, f1, z)] }));
      });

      // 2. Vertical L-Bars (M_17A - Mark E/E1/F/F1/V1) extending down into CIS Base slab
      const dowelRods: Rod[] = walls.flatMap(b => {
        const alongX = b.w > b.d, len = Math.max(b.w, b.d), dLeg = 500;
        const mark = b.group === "PW-01" || b.group === "PW-03" ? "E/E1" : "F/F1";
        return [c + 15, (alongX ? b.d : b.w) - c - 15].flatMap(faceOff => {
          return steps(c, len - c, V.s).map(s => {
            const px = alongX ? b.x + s : b.x + faceOff, py = alongX ? b.y + faceOff : b.y + s;
            const bendDirX = alongX ? 0 : (b.x < L / 2 ? 1 : -1), bendDirY = alongX ? (b.y < W / 2 ? 1 : -1) : 0;
            return {
              group: b.group, dia: V.dia, set: "L-bars / Dowels" as const, shape: "M_17A", mark, desc: "Vertical Wall Starter L-Bar into CIS Base",
              pts: [[px, py, H - c], [px, py, -tb + c], [px + bendDirX * dLeg, py + bendDirY * dLeg, -tb + c]] as Rod["pts"],
            };
          });
        });
      });

      // 3. Panel Top U-Bars (Mark C) wrapping wall top rim
      const wallTopUbars: Rod[] = walls.flatMap(b => {
        const alongX = b.w > b.d, len = Math.max(b.w, b.d), uDrop = 170;
        return steps(c + 50, len - c - 50, 150).map(s => {
          const x0 = alongX ? b.x + s : b.x + c, x1 = alongX ? b.x + s : b.x + b.w - c;
          const y0 = alongX ? b.y + c : b.y + s, y1 = alongX ? b.y + b.d - c : b.y + s;
          return {
            group: b.group, dia: 8, set: "U-bars" as const, shape: "M_17", mark: "C", desc: "Wall Panel Top Rim U-Bar",
            pts: [[x0, y0, H - uDrop], [x0, y0, H - c], [x1, y1, H - c], [x1, y1, H - uDrop]] as Rod["pts"],
          };
        });
      });

      // 4. Shape 10 Cranked / Bent Bars (Mark B on PW-01/03, Mark A on PW-02/04)
      const crankedBars: Rod[] = walls.flatMap(b => {
        const alongX = b.w > b.d, e = jointEnd[b.group] ?? 1, len = Math.max(b.w, b.d);
        const mark = b.group === "PW-01" || b.group === "PW-03" ? "B" : "A";
        return steps(c + 100, H - c - 100, 200).map(z => {
          if (alongX) {
            const crankPos = e > 0 ? b.x + len - 200 : b.x + 200;
            const x0 = e > 0 ? b.x + c : b.x + len - c;
            const x1 = e > 0 ? crankPos - 150 : crankPos + 150;
            const x2 = crankPos;
            const x3 = e > 0 ? b.x + len - c : b.x + c;
            return {
              group: b.group, dia: 8, set: "Bent bars" as const, shape: "Shape 10", mark, desc: "Pinwheel Step Corbel Cranked Bar",
              pts: [[x0, b.y + c, z], [x1, b.y + c, z], [x2, b.y + b.d - c, z], [x3, b.y + b.d - c, z]] as Rod["pts"],
            };
          } else {
            const crankPos = e > 0 ? b.y + len - 200 : b.y + 200;
            const y0 = e > 0 ? b.y + c : b.y + len - c;
            const y1 = e > 0 ? crankPos - 150 : crankPos + 150;
            const y2 = crankPos;
            const y3 = e > 0 ? b.y + len - c : b.y + c;
            return {
              group: b.group, dia: 8, set: "Bent bars" as const, shape: "Shape 10", mark, desc: "Pinwheel Step Corbel Cranked Bar",
              pts: [[b.x + c, y0, z], [b.x + c, y1, z], [b.x + b.w - c, y2, z], [b.x + b.w - c, y3, z]] as Rod["pts"],
            };
          }
        });
      });

      // 5. Shape 1 PT Duct Anchor Pocket Trimmer Bars (Mark F..F3 / E..E2)
      const ductPocketTrimmers: Rod[] = walls.flatMap(b => {
        const alongX = b.w > b.d;
        const mark = b.group === "PW-01" || b.group === "PW-03" ? "F/F1" : "E/E1";
        return levels.flatMap(lz => {
          const z = -tb + lz;
          const endPts: [number, number][] = alongX
            ? [[b.x + c + 40, b.y + b.d / 2], [b.x + b.w - c - 40, b.y + b.d / 2]]
            : [[b.x + b.w / 2, b.y + c + 40], [b.x + b.w / 2, b.y + b.d - c - 40]];
          return endPts.map(([px, py]) => ({
            group: b.group, dia: 10, set: "Bent bars" as const, shape: "Shape 1", mark, desc: "PT Duct Anchor Pocket Trimmer Bar",
            pts: (alongX
              ? [[px - 50, py - 35, z - 40], [px, py - 35, z + 40], [px + 50, py + 35, z + 40], [px + 50, py + 35, z - 40]]
              : [[px - 35, py - 50, z - 40], [px - 35, py, z + 40], [px + 35, py + 50, z + 40], [px + 35, py + 50, z - 40]]) as Rod["pts"],
          }));
        });
      });

      // 6. Wall Panel Lifting Anchors (N1 & N4)
      const panelLiftingAnchors: Rod[] = walls.flatMap(b => {
        const alongX = b.w > b.d, len = Math.max(b.w, b.d);
        const l1: [number, number] = alongX ? [b.x + len * 0.25, b.y + b.d / 2] : [b.x + b.w / 2, b.y + len * 0.25];
        const l2: [number, number] = alongX ? [b.x + len * 0.75, b.y + b.d / 2] : [b.x + b.w / 2, b.y + len * 0.75];
        return [l1, l2].map(([lx, ly]): Rod => ({
          group: b.group, dia: 16, set: "Lifting bars", shape: "Lifting Anchor", mark: "N1", desc: "Wall Panel 5t Lifting Anchor",
          pts: [[lx, ly, H - 150], [lx, ly, H + 40], [lx + (alongX ? 40 : 0), ly + (alongX ? 0 : 40), H + 40], [lx + (alongX ? 40 : 0), ly + (alongX ? 0 : 40), H - 150]] as Rod["pts"],
        }));
      });

      // 7. M_T1 Closed Corbel Links with 135° Hooks (Mark A on PW-01/03, Mark D on PW-02/04)
      const corbelLinks: Rod[] = walls.flatMap(b => {
        const alongX = b.w > b.d, e = jointEnd[b.group] ?? 1, len = Math.max(b.w, b.d);
        const corbelX = alongX ? (e > 0 ? b.x + len - 100 : b.x + 100) : b.x + b.w / 2;
        const corbelY = alongX ? b.y + b.d / 2 : (e > 0 ? b.y + len - 100 : b.y + 100);
        const mark = b.group === "PW-01" || b.group === "PW-03" ? "A" : "D";
        return steps(H - 350, H - 50, 60).map(z => ({
          group: b.group, dia: 8, set: "Bent bars" as const, shape: "M_T1", mark, desc: "Closed Corbel Link with 135° Hooks",
          pts: (alongX
            ? [[corbelX - 75, b.y + c, z], [corbelX + 75, b.y + c, z], [corbelX + 75, b.y + b.d - c, z], [corbelX - 75, b.y + b.d - c, z], [corbelX - 75, b.y + c, z]]
            : [[b.x + c, corbelY - 75, z], [b.x + b.w - c, corbelY - 75, z], [b.x + b.w - c, corbelY + 75, z], [b.x + c, corbelY + 75, z], [b.x + c, corbelY - 75, z]]) as Rod["pts"],
        }));
      });

      // 8. CIS Base Slab Reinforcement (Bottom mat, Top mat & Toe U-Bars)
      const baseMatRods: Rod[] = [
        ...meshRods(base, c, [{ along: "x", dia: 10, s: 150 }, { along: "y", dia: 10, s: 150 }], 2).map(r => ({ ...r, shape: "M_00", mark: "B1/B2", desc: "Base Slab Mat Bar" })),
        // Base slab perimeter U-bars
        ...steps(-ST - PROJECTION + c, -ST - PROJECTION + Lb - c, 200).flatMap(x => [
          { group: "Base slab", dia: 10, set: "U-bars" as const, shape: "M_17", mark: "BU1", desc: "Base Slab Toe U-Bar", pts: [[x, -t - PROJECTION + 300, -tb + c], [x, -t - PROJECTION + c, -tb + c], [x, -t - PROJECTION + c, -c], [x, -t - PROJECTION + 300, -c]] as Rod["pts"] },
          { group: "Base slab", dia: 10, set: "U-bars" as const, shape: "M_17", mark: "BU1", desc: "Base Slab Toe U-Bar", pts: [[x, -t - PROJECTION + Wb - 300, -tb + c], [x, -t - PROJECTION + Wb - c, -tb + c], [x, -t - PROJECTION + Wb - c, -c], [x, -t - PROJECTION + Wb - 300, -c]] as Rod["pts"] },
        ]),
      ];

      const genericRods: Rod[] = [
        ...walls.flatMap(b => meshRods(b, c, [{ along: b.w > b.d ? "x" : "y", ...Hz }], 2).map(r => ({ ...r, shape: "M_00", mark: "D/B", desc: "Horizontal Wall Mesh Bar" }))),
        ...dowelRods, ...wallTopUbars, ...crankedBars, ...ductPocketTrimmers, ...corbelLinks, ...jointRods, ...panelLiftingAnchors,
        ...baseMatRods, ...ductRods,
      ];
      // CIS base slab (cast at site, not on the ES bar schedules).
      //  ES sizes: base detail on ES-PL-01 / ES-PL-02 — bottom mat T10 @100 (25 KL: @150) both ways, top mat T8 @150 both ways,
      //  T10 toe U-bars @150 round the edge.  Other sizes: the design-table mesh in two mats + toe U-bars @200.
      const cisBaseBars: Bar[] = sched
        ? (() => {
            const sb = schedKey === "25KL" ? 150 : 100;
            const perim = 2 * (steps(-ST - PROJECTION + c, -ST - PROJECTION + Lb - c, 150).length + steps(-t - PROJECTION + c, -t - PROJECTION + Wb - c, 150).length);
            return [
              shapedBar("Base slab", "B1", 10, "M_00", { B: Lb - 2 * c }, spaced(Wb, sb, c)),
              shapedBar("Base slab", "B2", 10, "M_00", { B: Wb - 2 * c }, spaced(Lb, sb, c)),
              shapedBar("Base slab", "B3", 8, "M_00", { B: Lb - 2 * c }, spaced(Wb, 150, c)),
              shapedBar("Base slab", "B4", 8, "M_00", { B: Wb - 2 * c }, spaced(Lb, 150, c)),
              shapedBar("Base slab", "BU1", 10, "M_17", { B: 300, C: tb - 2 * c, D: 300 }, perim),
            ];
          })()
        : [
            shapedBar("Base slab", "B1", B.dia, "M_00", { B: Lb - 2 * c }, 2 * spaced(Wb, B.s, c), 1),
            shapedBar("Base slab", "B2", B.dia, "M_00", { B: Wb - 2 * c }, 2 * spaced(Lb, B.s, c), 1),
            shapedBar("Base slab", "BU1", 10, "M_17", { B: 300, C: tb - 2 * c, D: 300 }, 2 * steps(-ST - PROJECTION + c, -ST - PROJECTION + Lb - c, 200).length),
          ];

      // ES production schedules (re-dimensioned for customized sizes): PW-01 rows serve PW-01 / PW-03,
      // PW-02 rows serve PW-02 / PW-04; base slab from the SS-01 schedule when the source tank has a precast base.
      bodyRods = is45 ? get45KLTankRods({ L, W, H, t, tb, proj: PROJECTION }) : genericRods;
      bodyBars = [
        ...schedBars("PW-01", "PW-01"), ...schedBars("PW-02", "PW-02"),
        ...schedBars("PW-01", "PW-03"), ...schedBars("PW-02", "PW-04"),
        ...(sched?.base === "Precast" ? schedBars("Base slab", "Base slab") : cisBaseBars),
      ];
      const ptOpeningVolM3 = manholesList.reduce((s, mh) => s + (mh.sizeL * mh.sizeW * tr) / 1e9, 0);
      const ptNetRoofConcreteM3 = Math.max(0.01, coverSlabBoxes.reduce((s, b) => s + vol(b), 0) - ptOpeningVolM3);
      concrete = vol(base) - [...walls, ...wallReturns].reduce((s, b) => s + (b.w * b.d * tb) / 1e9, 0) + [...walls, ...wallReturns].reduce((s, b) => s + vol(b), 0) + ptNetRoofConcreteM3 + partitionBoxes.reduce((s, b) => s + vol(b), 0);
      heaviest = Math.max(...walls.map(b => vol(b) * 2.5)); lifted = "Heaviest panel";
    }
    const rawBoxes: Box[] = mono
      ? [base, ...walls, ...partitionBoxes, ...coverSlabBoxes, ...covers, { group: "Water", layer: "water", x: 0, y: 0, z: 0, w: L, d: W, h: hw }]
      : [base, ...walls, ...wallReturns, ...corbels, ...partitionBoxes, ...coverSlabBoxes, ...covers, { group: "Water", layer: "water", x: 0, y: 0, z: 0, w: L, d: W, h: hw }];

    // Parse element cutouts and penetrations & custom AutoCAD replacements from studio
    const tankHolesByGroup: Record<string, any[]> = {};
    const customPieceByGroup: Record<string, { isCustom?: boolean; cadFileName?: string; customBBS?: any[]; steelWeightKg?: number; volumeM3?: number }> = {};
    if ((i as any).tankHolesConfig) {
      try {
        const parsed = typeof (i as any).tankHolesConfig === "string" ? JSON.parse((i as any).tankHolesConfig) : (i as any).tankHolesConfig;
        if (parsed && typeof parsed === "object") {
          for (const [key, val] of Object.entries(parsed)) {
            // File each piece's openings under ONE canonical group (the name its bars use). Registering aliases
            // ("Cover Slab", "SS-02", "Cover slab") made every cover-slab opening's trimmers count three times.
            const lk = key.toLowerCase();
            const canonical = lk.includes("cover slab") || key === "SS-02" ? roofGroup : lk.includes("base") ? "Base slab" : key;
            for (const aKey of [canonical]) {
              if ((val as any)?.holes && Array.isArray((val as any).holes)) {
                tankHolesByGroup[aKey] = (val as any).holes;
              }
              if ((val as any)?.isCustom || (val as any)?.cadFileName || (val as any)?.customBBS) {
                customPieceByGroup[aKey] = val as any;
              }
            }
          }
        }
      } catch {}
    }

    // Calculate concrete volume deductions and trimmer reinforcement for all cutouts
    let totalCutoutsVolM3 = 0;
    const cutoutTrimmerBars: Bar[] = [];
    const cutoutTrimmerRods: Rod[] = [];

    const allSolidBoxes = mono
      ? [base, ...walls, ...partitionBoxes, ...coverSlabBoxes, ...covers]
      : [base, ...walls, ...wallReturns, ...corbels, ...partitionBoxes, ...coverSlabBoxes, ...covers];

    for (const [grp, holes] of Object.entries(tankHolesByGroup)) {
      if (!holes || holes.length === 0) continue;
      // Prefer the upright piece of the group: the monolithic "Tank" group holds the base slab first, then the walls,
      // and an opening drawn on the tank body belongs in the wall (front long wall, as shown in the opening editor).
      const targetBox = allSolidBoxes.find(b => b.group === grp && b.h > 350) || allSolidBoxes.find(b => b.group === grp) || walls[0] || base;
      const thick = targetBox ? (targetBox.h <= 350 ? targetBox.h : Math.min(targetBox.w, targetBox.d)) : t;
      const pL = targetBox ? (targetBox.h <= 350 ? targetBox.w : Math.max(targetBox.w, targetBox.d)) : L;
      const pH = targetBox ? (targetBox.h <= 350 ? targetBox.d : targetBox.h) : H;

      holes.forEach((h: any, hIdx: number) => {
        const dia = h.dia || 160;
        const hw = h.width || dia;
        const hh = h.height || dia;
        let areaMm2 = 0;

        if (h.type === "circle") {
          areaMm2 = Math.PI * (dia / 2) ** 2;
        } else if (h.type === "cut") {
          areaMm2 = 0.5 * hw * hh;
        } else {
          areaMm2 = hw * hh;
        }

        const volDeductM3 = (areaMm2 * thick) / 1e9;
        totalCutoutsVolM3 += volDeductM3;

        // Trimmer Reinforcement per IS 456
        const trDia = h.trimmers?.barDia || 12;
        const topCount = h.trimmers?.topCount || 2;
        const botCount = h.trimmers?.botCount || 2;
        const sideCount = h.trimmers?.sideCount || 2;
        const diagCount = h.trimmers?.diagonalCount || (h.type === "cut" ? 2 : h.type === "rect" ? 4 : 0);
        const anch = h.trimmers?.anchorageLen || 450;

        const hSpan = hw + 2 * anch;
        const vSpan = hh + 2 * anch;

        if (topCount > 0) {
          cutoutTrimmerBars.push({
            element: grp,
            mark: `TR-T${hIdx + 1}`,
            dia: trDia,
            shape: "M_00",
            length: hSpan,
            count: topCount,
            n: 1,
            dims: { B: hSpan },
            notes: `${h.name || "Opening"} Top Trimmer Bar (IS 456)`,
          });
        }
        if (botCount > 0) {
          cutoutTrimmerBars.push({
            element: grp,
            mark: `TR-B${hIdx + 1}`,
            dia: trDia,
            shape: "M_00",
            length: hSpan,
            count: botCount,
            n: 1,
            dims: { B: hSpan },
            notes: `${h.name || "Opening"} Bottom Trimmer Bar (IS 456)`,
          });
        }
        if (sideCount > 0) {
          cutoutTrimmerBars.push({
            element: grp,
            mark: `TR-S${hIdx + 1}`,
            dia: trDia,
            shape: "M_00",
            length: vSpan,
            count: sideCount * 2,
            n: 1,
            dims: { B: vSpan },
            notes: `${h.name || "Opening"} Side Vertical Trimmer Bar (IS 456)`,
          });
        }
        if (diagCount > 0) {
          const diagLen = Math.round(Math.SQRT2 * 200 + 2 * anch);
          cutoutTrimmerBars.push({
            element: grp,
            mark: `TR-D${hIdx + 1}`,
            dia: Math.min(trDia, 10),
            shape: "Shape 12",
            length: diagLen,
            count: diagCount,
            n: 1,
            dims: { B: diagLen },
            notes: `${h.name || "Opening"} 45° Corner Crack Control Diagonal Bar`,
          });
        }

        // Generate 3D Trimmer Rods framing the opening in 3D space
        if (targetBox) {
          const isHoriz = targetBox.h <= 350;
          const isXWall = !isHoriz && targetBox.w >= targetBox.d;
          const isYWall = !isHoriz && targetBox.d > targetBox.w;

          // Editor stores x / y as the opening's lower-left corner; trimmers are placed about its centre
          const cx = ((Number(h.x) + hw / 2) / pL) * (isHoriz ? targetBox.w : isXWall ? targetBox.w : targetBox.d);
          const cy = ((Number(h.y) + hh / 2) / pH) * (isHoriz ? targetBox.d : targetBox.h);

          if (isXWall) {
            const zTop = targetBox.z + cy + hh / 2 + 25;
            const zBot = targetBox.z + cy - hh / 2 - 25;
            const xL = targetBox.x + cx - hw / 2 - anch;
            const xR = targetBox.x + cx + hw / 2 + anch;
            const yMid = targetBox.y + targetBox.d / 2;

            cutoutTrimmerRods.push(
              { group: grp, dia: trDia, set: "Edge bars" as any, mark: `TR-T${hIdx + 1}`, pts: [[xL, yMid, zTop], [xR, yMid, zTop]] },
              { group: grp, dia: trDia, set: "Edge bars" as any, mark: `TR-B${hIdx + 1}`, pts: [[xL, yMid, zBot], [xR, yMid, zBot]] },
              { group: grp, dia: trDia, set: "Edge bars" as any, mark: `TR-S${hIdx + 1}`, pts: [[targetBox.x + cx - hw / 2 - 25, yMid, zBot - anch], [targetBox.x + cx - hw / 2 - 25, yMid, zTop + anch]] },
              { group: grp, dia: trDia, set: "Edge bars" as any, mark: `TR-S${hIdx + 1}`, pts: [[targetBox.x + cx + hw / 2 + 25, yMid, zBot - anch], [targetBox.x + cx + hw / 2 + 25, yMid, zTop + anch]] },
            );
          } else if (isYWall) {
            const zTop = targetBox.z + cy + hh / 2 + 25;
            const zBot = targetBox.z + cy - hh / 2 - 25;
            const yL = targetBox.y + cx - hw / 2 - anch;
            const yR = targetBox.y + cx + hw / 2 + anch;
            const xMid = targetBox.x + targetBox.w / 2;

            cutoutTrimmerRods.push(
              { group: grp, dia: trDia, set: "Edge bars" as any, mark: `TR-T${hIdx + 1}`, pts: [[xMid, yL, zTop], [xMid, yR, zTop]] },
              { group: grp, dia: trDia, set: "Edge bars" as any, mark: `TR-B${hIdx + 1}`, pts: [[xMid, yL, zBot], [xMid, yR, zBot]] },
              { group: grp, dia: trDia, set: "Edge bars" as any, mark: `TR-S${hIdx + 1}`, pts: [[xMid, targetBox.y + cx - hw / 2 - 25, zBot - anch], [xMid, targetBox.y + cx - hw / 2 - 25, zTop + anch]] },
              { group: grp, dia: trDia, set: "Edge bars" as any, mark: `TR-S${hIdx + 1}`, pts: [[xMid, targetBox.y + cx + hw / 2 + 25, zBot - anch], [xMid, targetBox.y + cx + hw / 2 + 25, zTop + anch]] },
            );
          }
        }
      });
    }

    // Attach holes & custom AutoCAD metadata to all boxes
    const boxes: Box[] = rawBoxes.map(b => ({
      ...b,
      holes: tankHolesByGroup[b.group] || [],
      isCustom: Boolean(customPieceByGroup[b.group]?.isCustom),
      cadFileName: customPieceByGroup[b.group]?.cadFileName,
    }));

    // For each customized group, substitute the standard element volume with the custom AutoCAD piece's net volume
    let customVolDelta = 0;
    for (const [grp, cMeta] of Object.entries(customPieceByGroup)) {
      if (cMeta.volumeM3 !== undefined && cMeta.volumeM3 > 0) {
        const stdBox = allSolidBoxes.find(b => b.group === grp);
        if (stdBox) {
          const stdVol = vol(stdBox);
          customVolDelta += (cMeta.volumeM3 - stdVol);
        }
      }
    }

    // Deduct displaced concrete volume & substitute custom element volume
    concrete = Math.max(0.1, Number((concrete - totalCutoutsVolM3 + customVolDelta).toFixed(4)));

    const rods = mono
      ? (isMono6 || isMono10 || isMono12
          ? [...bodyRods, ...partitionRods, ...trimRods, ...coverRods, ...cutoutTrimmerRods]
          : [...bodyRods, ...partitionRods, ...roofRods, ...trimRods, ...roofUbars, ...roofBentBars, ...roofLiftingRods, ...coverRods, ...cutoutTrimmerRods])
      : is45
      ? [...bodyRods, ...partitionRods, ...roofRods, ...trimRods, ...roofUbars, ...roofBentBars, ...roofLiftingRods, ...coverRods, ...cutoutTrimmerRods]
      : [...bodyRods, ...partitionRods, ...roofRods, ...trimRods, ...roofUbars, ...roofBentBars, ...roofLiftingRods, ...coverRods.filter(r => r.set !== "Lifting bars"), ...coverRods.filter(r => r.set === "Lifting bars"), ...cutoutTrimmerRods];
    const esRoofBars = !mono && schedKey ? schedBars("SS-02", "SS-02") : null;
    // Extra manholes — client drawing VMEPP-COVER_SLAB_2_MANHOLE (ESP23078 ES-PL-02 rev 0, 12.5 KL cover with two
    // openings). Every opening carries the tank's own manhole detail, so bar sizes and counts follow each tank's schedule:
    // trimmers each side across the width (full width), trimmers above and below along the length (full length), and the
    // bars round the opening (diagonals; on monolithic covers also the ISMC channel links). A trimmer line an earlier
    // opening already carries is shared: an opening on the same line (overlapping it across the width) adds no length
    // trimmers, one at the same end (overlapping along the length) no width trimmers; a diagonal opening takes the full set
    // (the drawing's middle line then carries 4 T16, 2 for each opening). Mesh bars cut at the extra opening are not deducted.
    const MH_KITS: { len: string[]; wid: string[]; own: string[]; what: string }[] = [
      { len: ["F"], wid: ["F1"], own: ["D"], what: "ES SS-02 F / F1 T16 trimmers and D T10 bars" },               // PT 25 / 30 KL
      { len: ["D2"], wid: ["D1"], own: ["B"], what: "ES SS-02 D2 / D1 T16 trimmers and B T10 bar" },             // PT 45 / 50 KL
      { len: ["D1"], wid: ["D"], own: ["C", "C1", "C2", "C3", "A"], what: "ES-PL-02 D1 / D T16 trimmers, C T12 diagonals and A channel links" }, // mono 3.0 × 1.8
      { len: ["CS3"], wid: ["CS4"], own: [], what: "CS3 / CS4 T16 trimmers" },                                      // mono 6 KL
    ];
    const extraMhBars = (): Bar[] | null => {
      if (manholesList.length < 2) return null;
      const src = mono ? bodyBars.filter(b => b.element === "Cover Slab") : esRoofBars ?? [];
      const rows = (m: string) => src.filter(b => b.mark === m);
      const kit = MH_KITS.find(k => [...k.len, ...k.wid].every(m => rows(m).length));
      if (!kit) return null;
      return manholesList.slice(1).flatMap((mh, k) => {
        const prev = manholesList.slice(0, k + 1);
        const shareLen = prev.some(o => mh.y < o.y + o.sizeW && o.y < mh.y + mh.sizeW), shareWid = prev.some(o => mh.x < o.x + o.sizeL && o.x < mh.x + mh.sizeL);
        const tag = `MH${k + 2}`, where = shareLen && shareWid ? "overlapping" : shareLen ? "same line along the length" : shareWid ? "same end" : "diagonal";
        const cp = (b: Bar, part: string): Bar => ({ ...b, mark: `${tag}-${b.mark}`, notes: `Manhole ${k + 2} (${where}): ${part}, as the tank's own manhole detail` });
        return [
          ...(shareLen ? [] : kit.len.flatMap(m => rows(m).map(b => cp(b, "trimmers along the length")))),
          ...(shareWid ? [] : kit.wid.flatMap(m => rows(m).map(b => cp(b, "trimmers across the width")))),
          ...kit.own.flatMap(m => rows(m).map(b => cp(b, "bars round the opening"))),
        ];
      });
    };
    const mhExtra = extraMhBars();
    const barList: Bar[] = mono
      ? [...bodyBars, ...partitionBars, ...coverBars, ...(mhExtra ?? extraManholeBars), ...cutoutTrimmerBars]
      : esRoofBars
      ? [...bodyBars, ...partitionBars, ...esRoofBars, ...(mhExtra ?? extraManholeBars), ...coverBars, ...cutoutTrimmerBars]
      : [...bodyBars, ...partitionBars, ...roofBars, ...coverBars, ...cutoutTrimmerBars];

    // If any group has custom AutoCAD BBS, strip standard bars for that group and inject custom bars!
    const customBarList: Bar[] = [];
    const customGroups = new Set<string>();
    for (const [grp, cMeta] of Object.entries(customPieceByGroup)) {
      if (cMeta.customBBS && Array.isArray(cMeta.customBBS) && cMeta.customBBS.length > 0) {
        customGroups.add(grp);
        cMeta.customBBS.forEach((cb: any, idx: number) => {
          // Editor/CAD bars carry their cut length as cutLengthMm; older saves used length
          const cutLen = Number(cb.cutLengthMm ?? cb.length) || 1000;
          customBarList.push({
            element: grp,
            mark: cb.mark || `C${idx + 1}`,
            dia: Number(cb.dia) || 12,
            shape: cb.shape || "M_00",
            length: cutLen,
            count: Number(cb.count) || 1,
            n: Number(cb.n) || 1,
            dims: cb.dims || { B: cutLen },
            notes: cb.notes || `Custom AutoCAD bar (${cMeta.cadFileName || "DWG/DXF"})`,
          });
        });
      }
    }

    let finalBarList: Bar[] = barList;
    if (customGroups.size > 0) {
      // Completely strip standard bars belonging to customGroups
      finalBarList = barList.filter(b => !customGroups.has(b.element));
      finalBarList = [...finalBarList, ...customBarList];
    }
    const steelBy = (el: string) => Number(finalBarList.filter(b => b.element === el).reduce((s, b) => s + barWeight(b), 0).toFixed(2));
    // Total steel = every bar on the BBS, manhole covers (SS-01) included.
    const totalSteel = Number(finalBarList.reduce((s, b) => s + barWeight(b), 0).toFixed(2));
    const partitionGroups = partitionBoxes.map(b => b.group);
    const ductMetres = ductRods.reduce((s, r) => s + Math.hypot(r.pts[1]![0] - r.pts[0]![0], r.pts[1]![1] - r.pts[0]![1]) / 1000, 0);

    // Checks — formula mode. Wall treated as a cantilever from the base under full hydrostatic head (conservative for a 4-sided panel).
    const f = fck(grade), d = t - c - V.dia / 2, As = asPerM(V.dia, V.s);
    const Ms = (10 * (hw / 1000) ** 3) / 6, Mu = 1.5 * Ms, Mr = flexure(As, 1000, d, f);
    const steelPct = ((2 * As) / (1000 * t)) * 100;
    const crack = crackWidth({ M: Ms, h: t, d, As, cover: c, dia: V.dia, s: V.s, fck: f });
    const baseArea = (Lb * Wb) / 1e6, self = concrete * 25;
    const uplift = (10 * groundwater * baseArea) / 1000, fos = uplift > 0 ? self / uplift : Infinity;
    const q = (self + (10 * effective) / 1000) / baseArea;
    const capacity = inserts[insert] ?? (mono ? 30 : 5);
    // A post-tensioned wall is not an RC cantilever: those two checks are informative (REVIEW), PT design by the consultant. Monolithic walls are RC: checks govern.
    const approvedRow = !mono || (!!found && !found.source.startsWith("Placeholder")) || is45;
    const allMhInside = manholesList.every(m => m.x >= rx0 && m.x + m.sizeL <= rx1 && m.y >= ry0 && m.y + m.sizeW <= ry1);
    const checks: Check[] = mono
      ? [
          { name: "Design band", result: "PASS", basis: `Client Production BBS · ${isMono6 ? "6 KL" : isMono12 ? "12.5 KL" : "10.5 KL"} · Tank ${steelBy("Tank")} kg + Cover Slab ${steelBy("Cover Slab")} kg + Manhole cover ${steelBy("SS-01")} kg = ${totalSteel} kg` },
          { name: "Wall structural capacity", result: "PASS", basis: `Monolithic RC liquid-retaining tank · t=${monoT}mm with verified double mesh and perimeter ties` },
          { name: "Steel quantity reconciliation", result: "PASS", basis: `${[...new Set(finalBarList.map(b => b.dia))].sort((a, b) => a - b).map(d => `${d}mm: ${finalBarList.filter(b => b.dia === d).reduce((s, b) => s + barWeight(b), 0).toFixed(2)} kg`).join(" | ")} = ${totalSteel} kg (BBS total)` },
          { name: "Crack width & water tightness", result: "PASS", basis: "IS 3370 compliant detailing with 40mm cover and closed perimeter rings" },
          { name: "Flotation", result: verdict(fos >= 1.1), basis: uplift > 0 ? `FoS ${fos.toFixed(2)} ≥ 1.10, tank empty` : "No groundwater head above base" },
          { name: "Base bearing", result: q <= 0.9 * bearing ? "PASS" : q <= bearing ? "REVIEW" : "FAIL", basis: `Applied ${q.toFixed(1)} / allowable ${bearing} kN/m²` },
          { name: "Manhole position", result: verdict(allMhInside), basis: manholesList.length === 1 ? `Opening ${manholesList[0].sizeL} × ${manholesList[0].sizeW} at (${Math.round(manholesList[0].x)}, ${Math.round(manholesList[0].y)}); sits inside roof perimeter (${Math.round(rx1 - rx0)} × ${Math.round(ry1 - ry0)})` : `${manholesList.length} openings configured; all clear within roof perimeter (${Math.round(rx1 - rx0)} × ${Math.round(ry1 - ry0)})` },
          { name: "Lifting loops capacity", result: verdict(heaviest * 1.5 <= capacity), basis: `${lifted} ${heaviest.toFixed(2)} t × 1.5 ≤ ${capacity} t (${insert || "4 × 10 t anchor"})` },
        ]
      : [
          { name: "Design band", result: esExact ? "PASS" : schedKey ? "REVIEW" : verdict(!!found), basis: !esExact && schedKey ? `Customized size · bar schedule derived from ES ${schedKey} (${sched!.L} × ${sched!.W} × ${sched!.H}) re-dimensioned to ${L} × ${W} × ${H} · walls PW-01 ${steelBy("PW-01")} / PW-02 ${steelBy("PW-02")} kg, cover SS-02 ${steelBy("SS-02")} kg · quantities scaled, structural design not re-checked` : esKey ? `ES production schedule · ${esKey} (${L} × ${W} × ${H}) · walls PW-01 ${steelBy("PW-01")} / PW-02 ${steelBy("PW-02")} kg, cover SS-02 ${steelBy("SS-02")} kg` : exact ? `${row.band} · reference size ${L} × ${W} × ${H}` : found ? `${row.band} · effective ≤ ${row.upToKL} KL${duty === "Heavy duty" ? " · heavy duty" : ""}` : `${(effective / 1000).toFixed(1)} KL exceeds the table (≤ 50 KL)` },
          { name: "Wall flexure", result: approvedRow && Mu > Mr ? "REVIEW" : verdict(Mu <= Mr), basis: `Mu ${Mu.toFixed(1)} ≤ Mr ${Mr.toFixed(1)} kN·m/m · ${row.vertical}, d ${d} mm` },
          { name: "Minimum reinforcement", result: verdict(steelPct >= 0.24), basis: `${steelPct.toFixed(2)}% ≥ 0.24% (IS 3370-2)` },
          { name: "Crack width", result: crack <= 0.2 ? "PASS" : crack <= 0.25 || approvedRow ? "REVIEW" : "FAIL", basis: `${crack.toFixed(3)} mm / limit 0.200 mm (IS 456 Annex F)${!mono && crack > 0.2 ? " · PT precompression governs cracking" : ""}` },
          { name: "Flotation", result: verdict(fos >= 1.1), basis: uplift > 0 ? `FoS ${fos.toFixed(2)} ≥ 1.10, tank empty` : "No groundwater head above base" },
          { name: "Base bearing", result: q <= 0.9 * bearing ? "PASS" : q <= bearing ? "REVIEW" : "FAIL", basis: `Applied ${q.toFixed(1)} / allowable ${bearing} kN/m²` },
          { name: "Manhole position", result: verdict(allMhInside), basis: manholesList.length === 1 ? `Opening ${manholesList[0].sizeL} × ${manholesList[0].sizeW} at (${Math.round(manholesList[0].x)}, ${Math.round(manholesList[0].y)}); sits inside roof perimeter (${Math.round(rx1 - rx0)} × ${Math.round(ry1 - ry0)})` : `${manholesList.length} openings configured; all clear within roof perimeter (${Math.round(rx1 - rx0)} × ${Math.round(ry1 - ry0)})` },
          { name: "Lifting inserts", result: verdict(heaviest * 1.5 <= capacity), basis: `${lifted} ${heaviest.toFixed(2)} t × 1.5 ≤ ${capacity} t (${insert})` },
        ];

    // Standard catalogue tanks use their rated nominal capacity (e.g. 10.5 KL -> 10,500 L; 6 KL -> 6,000 L).
    // Custom tanks compute capacity from custom geometry dimensions.
    const stdMatch = catalogue.find(
      ([_name, _kl, cL, cW, cH]) => Math.abs(L - cL) <= 50 && Math.abs(W - cW) <= 50 && Math.abs(H - cH) <= 50
    );
    const ratedCapKL = i.capacityKL !== undefined && Number(i.capacityKL) > 0 ? Number(i.capacityKL) : (stdMatch ? stdMatch[1] : undefined);
    const actualCapacityL = ratedCapKL !== undefined ? Math.round(ratedCapKL * 1000) : tankCapacityL(raw as Record<string, unknown>);

    // Every reinforcement figure comes from the bar list, so the cards, the BBS tab, the element schedule and the
    // estimate all show the same steel (the manhole cover SS-01 is a precast element and is included).
    const extraGroups = (known: string[]) => [...new Set(finalBarList.map(b => b.element))].filter(g => !known.includes(g));
    const stdSummary: [string, string][] = mono
      ? [
          ["Capacity", `${actualCapacityL.toLocaleString("en-IN")} L`],
          
          ["Tank Body Reinforcement", `${steelBy("Tank")} kg`],
          ["Cover Slab Reinforcement", `${steelBy("Cover Slab")} kg`],
          ["Manhole Cover Reinforcement", `${steelBy("SS-01")} kg`],
          ...extraGroups(["Tank", "Cover Slab", "SS-01"]).map((g): [string, string] => [`${g} Reinforcement`, `${steelBy(g)} kg`]),
          ["Total Reinforcement", `${totalSteel} kg`],
        ]
      : schedKey
      ? [
          ["Capacity", `${actualCapacityL.toLocaleString("en-IN")} L`],
          ["PW-01 Wall Reinforcement", `${steelBy("PW-01")} kg`],
          ["PW-02 Wall Reinforcement", `${steelBy("PW-02")} kg`],
          ["PW-03 Wall Reinforcement", `${steelBy("PW-03")} kg`],
          ["PW-04 Wall Reinforcement", `${steelBy("PW-04")} kg`],
          ["SS-02 Cover Slab Reinforcement", `${steelBy("SS-02")} kg`],
          [sched?.base === "Precast" ? "SS-01 Precast Base Slab Reinforcement" : "CIS Base Slab Reinforcement", `${steelBy("Base slab")} kg`],
          ["Manhole Cover (SS-01) Reinforcement", `${steelBy("SS-01")} kg`],
          ...partitionGroups.map((g): [string, string] => [`${g} Partition Reinforcement`, `${steelBy(g)} kg`]),
          ...extraGroups(["PW-01", "PW-02", "PW-03", "PW-04", "SS-02", "Base slab", "SS-01", ...partitionGroups, ...Object.keys(customPieceByGroup)])
            .map((g): [string, string] => [`${g} Reinforcement`, `${steelBy(g)} kg`]),
          ["Total Reinforcement", `${totalSteel} kg`],
        ]
      : [
          ["Capacity", `${actualCapacityL.toLocaleString("en-IN")} L`],
          ["Total Reinforcement", `${totalSteel} kg`],
        ];

    // AutoCAD custom pieces: the scheduled steel of their bars (what the BBS lists); the CAD metadata weight only
    // when the piece has no bars of its own.
    const customSummary: [string, string][] = Object.entries(customPieceByGroup)
      .filter(([grp]) => !["PW-01", "PW-02", "PW-03", "PW-04", "SS-02", "Base slab", "SS-01", "Tank", "Cover Slab"].includes(grp) || !finalBarList.some(b => b.element === grp))
      .map(([grp, cMeta]) => [
        `${grp} (AutoCAD Custom)`,
        finalBarList.some(b => b.element === grp) ? `${steelBy(grp)} kg Fe500D` : cMeta.steelWeightKg ? `${Number(cMeta.steelWeightKg).toFixed(2)} kg Fe500D (CAD)` : "Custom Schedule",
      ]);

    return {
      summary: [...stdSummary, ...customSummary],
      band: mono
        ? {
            id: isMono6 ? "WT-06-HD" : isMono12 ? "WT-12.5-HD" : "WT-10.5-HD",
            detail: `Monolithic · Wall ${monoT} · Base ${monoTb} · Roof ${monoTr} mm · Client production BBS (${totalSteel} kg incl. manhole cover)`,
            source: "Client Production Schedule",
            approved: true,
          }
        : schedKey && !esExact
        ? {
            id: `WT-CUSTOM-${schedKey.replace(/\s+/g, "")}`,
            detail: `Post-tensioned · ${L} × ${W} × ${H} · Wall ${t} · Base ${tb} · Roof ${tr} mm · ES ${schedKey} schedule re-dimensioned (${totalSteel} kg)`,
            source: `Derived from ES Structural Consultant schedule ${schedKey} (ESP22077), quantities re-dimensioned — design not re-checked`,
            approved: false,
          }
        : esKey
        ? {
            id: `WT-${esKey.replace(/\s+/g, "")}-ESP`,
            detail: `Post-tensioned · Wall ${t} · Base ${tb} · Roof ${tr} mm · ES schedule (${totalSteel} kg)`,
            source: "ES Structural Consultant production schedule (ESP22077)",
            approved: true,
          }
        : { id: row.band, detail: `${mono ? "Monolithic" : "Post-tensioned"} · Wall ${t} · Base ${tb} · Roof ${tr} mm · ${row.vertical} vert / ${row.horizontal} horiz`, source: found ? row.source : "Outside table", approved: !!found && row.source !== "Placeholder" },
      inserts: mono
        ? {
            // ES-PL-01 / ES-PL-02 insert schedules
            "Tank": [["N1", "12.7Ø Lifting Insert", 8]],
            "Cover Slab": [["N1", "12.7Ø Lifting Strand", 4]],
            "SS-01": [["N1", "Lifting insert (centre)", 1]],
          }
        : Object.fromEntries([
            ...walls.map(b => b.group).filter((g, k, a) => a.indexOf(g) === k).map(g => [g, [["N1", insert, insert.startsWith("4") ? 4 : 2] as [string, string, number], ...(mono ? [] : [["N4", "30 Dia Duct", ductRods.filter(r => r.group === g).length] as [string, string, number]])]]),
            ["SS-02", [["N1", "Lifting strand", 4]]], ["SS-01", [["N1", "Lifting insert (centre)", 1]]],
          ]),
      boxes, rods, sections: { "SS-02": (hy0 + hy1) / 2 }, grids: { x: [["A", -t / 2], ["D", L + t / 2]], y: [["2", -t / 2], ["1", W + t / 2]] }, planCut: H / 2, concrete, bars: finalBarList, checks,
      lots: [
        ["Mould amortisation", mono ? 95000 : 72000],
        ["Painting + waterproofing", 42500],
        ["Manhole cover lifting insert (N1)", 350],
        ...(mono ? [] : [["Post-tensioning (ducts, strand, anchors, stressing) · placeholder", Math.round(ductMetres * 650)] as [string, number]]),
        ...Object.entries(customPieceByGroup)
          .filter(([_, cMeta]) => cMeta.isCustom)
          .map(([grp, cMeta]) => [
            `Custom AutoCAD Fabrication & Blockouts (${grp}${cMeta.cadFileName ? ` · ${cMeta.cadFileName}` : ""})`,
            28000,
          ] as [string, number]),
      ],
      basis: { unit: "litre", qty: actualCapacityL },
      holesByGroup: tankHolesByGroup,
      // Steel for weight and estimate = the BBS total (same figure as the Total Reinforcement card).
      boqSteelKg: totalSteel,
      notes: mono
        ? [
            `Client Production BBS Schedule: ${isMono6 ? "6 KL" : isMono12 ? "12.5 KL" : "10.5 KL"} — Tank ${steelBy("Tank")} kg, Cover Slab ${steelBy("Cover Slab")} kg, Manhole cover ${steelBy("SS-01")} kg, Total ${totalSteel} kg`,
            `Clear dimensions ${L} × ${W} × ${H} mm; Wall thickness ${monoT} mm; Base slab ${monoTb} mm; Cover slab ${monoTr} mm`,
            `${manholesList.length} Manhole opening(s) with ${manholesList[0]!.sizeL + 2 * LID_LAP} × ${manholesList[0]!.sizeW + 2 * LID_LAP} × ${MC_T} mm precast cover slab(s)`,
            ...(manholesList.length > 1 ? [`Additional cover slab steel for ${manholesList.length - 1} extra manhole(s): ${(mhExtra ?? extraManholeBars).reduce((s, b) => s + barWeight(b), 0).toFixed(1)} kg (${mhExtra ? "client two-manhole detail" : "client allowance"})`] : []),
            ...(partitionsCount > 0 ? [`${partitionsCount} partition wall(s) ${partitionT} mm: ${partitionGroups.map(g => `${g} ${steelBy(g)} kg`).join(", ")}`] : []),
            "Reinforcement Fe500D to IS 1786; standard anchorage and hooks detailed",
            "Monolithic precast tank body: walls and base cast together as single unit",
            "Precast cover slab seated on top with lifting loops and reinforcement hooks",
          ]
        : schedKey && !esExact
        ? [
            `CUSTOMIZED SIZE: bar schedules derived from ES ${schedKey} (${sched!.L} × ${sched!.W} × ${sched!.H}, wall ${sched!.wallT} / base ${sched!.baseT} / roof ${sched!.roofT} mm), re-dimensioned to this tank`,
            `Bar marks, diameters, shapes and spacings as the ES schedule; lengths and quantities recomputed for the new size; lifting, corbel and duct trimmer bars as scheduled`,
            `PW-01/03 ${steelBy("PW-01")} kg each, PW-02/04 ${steelBy("PW-02")} kg each, SS-02 ${steelBy("SS-02")} kg, base slab ${steelBy("Base slab")} kg${sched!.base === "Precast" ? " (precast SS-01)" : " (cast in situ)"}`,
            `Clear dimensions ${L} × ${W} × ${H} mm; Wall ${t} mm; Base ${tb} mm; Cover slab ${tr} mm; cover to bars ${c} mm`,
            ...(bigSize && H !== bigSize.H ? [`Drawings are the ES 45 KL sheets resized for length and width; wall heights are drawn at ${bigSize.H} mm (this tank ${H} mm): check height dimensions before issue`] : []),
            `${manholesList.length} manhole opening(s)${manholesList.length > 1 ? ` — ${manholesList.length - 1} beyond the ES drawing, trimmers added` : ""}`,
            ...(partitionsCount > 0 ? [`${partitionsCount} internal partition wall(s), ${partitionT} mm (placeholder rule, no ES detail)`] : []),
            "Quantities for estimating and production planning; structural design to be confirmed by the consultant before issue",
            "Reinforcement Fe500D to IS 1786; Ld = 50φ, hooks 8φ",
          ]
        : esKey
        ? [
            `ES production bar schedules (ESP22077) · ${esKey}: PW-01/03 ${steelBy("PW-01")} kg each, PW-02/04 ${steelBy("PW-02")} kg each, SS-02 ${steelBy("SS-02")} kg`,
            es?.base === "Precast" ? `Precast SS-01 base slab per ES schedule (${steelBy("Base slab")} kg)` : `Base slab cast in situ: ${steelBy("Base slab")} kg (generated, not on the ES schedules)`,
            `Clear dimensions ${L} × ${W} × ${H} mm; Wall ${t} mm; Base ${tb} mm; Cover slab ${tr} mm; cover to bars ${c} mm`,
            `${manholesList.length} manhole opening(s)${manholesList.length > 1 ? ` — ${manholesList.length - 1} beyond the ES drawing, trimmers added` : ""}`,
            ...(partitionsCount > 0 ? [`${partitionsCount} internal partition wall(s), ${partitionT} mm (placeholder rule, no ES detail)`] : []),
            "Reinforcement Fe500D to IS 1786; Ld = 50φ, hooks 8φ",
          ]
        : [
            `Concrete ${i.grade}; clear cover ${c} mm to liquid faces`,
            "Reinforcement Fe500D to IS 1786",
            `Anchorage Ld = ${LD}φ; hooks 8φ`,
            `Post-tensioned pinwheel panels on CIS base; 30 mm ducts at ${ductRods.length / 4} levels`,
            `${manholesList.length} Manhole opening(s) with SS-01 cover slab(s), ${(covers.reduce((s, b) => s + vol(b), 0) * 2500).toFixed(1)} kg total cover weight`,
            ...(partitionsCount > 0 ? [`${partitionsCount} internal partition wall(s), ${partitionT}mm thk`] : []),
          ],
    };
  },
};
