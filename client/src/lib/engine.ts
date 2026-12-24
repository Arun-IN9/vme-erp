// Product module contract (scope §4.1) and the shared engines every module feeds:
// BBS weights, flexure / crack-width checks, rate set + estimator, and the run pipeline.

export type Inputs = Record<string, number | string>;
export type Field = { key: string; label: string; unit?: string; min?: number; max?: number; step?: number; options?: string[] };
export type Layer = "concrete" | "water";
export type Vec3 = [number, number, number];
/** Element in mm; z is up, origin at reference corner, with optional oriented 3D corners for angled walls. */
export type Box = { group: string; layer: Layer; x: number; y: number; z: number; w: number; d: number; h: number; item?: number; cut?: boolean; isCustom?: boolean; cadFileName?: string; netVolM3?: number; corners?: [Vec3, Vec3, Vec3, Vec3, Vec3, Vec3, Vec3, Vec3]; holes?: any[] };
/** A placed bar (polyline, mm) for the 3D view and reinforcement drawings. */
export const REBAR_SETS = ["Horizontal", "Vertical", "Links", "Joint bars", "Edge bars", "Bent bars", "U-bars", "L-bars / Dowels", "Lifting bars", "PT ducts"] as const;
export type RebarSet = (typeof REBAR_SETS)[number];
export type Rod = { group: string; item?: number | undefined; dia: number; pts: Vec3[]; set?: RebarSet; shape?: string; mark?: string; desc?: string };
/** Rebar group of a placed bar: explicit, else from its direction (vertical if it runs mostly in z). */
export function rodSet(r: Rod): RebarSet {
  if (r.set) return r.set;
  const a = r.pts[0]!, b = r.pts[r.pts.length - 1]!;
  return Math.abs(b[2] - a[2]) > Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])) ? "Vertical" : "Horizontal";
}
export function rodShape(r: Rod): string {
  if (r.shape) return r.shape;
  if (r.set === "PT ducts") return "PT Duct";
  if (r.set === "Lifting bars") return "Lifting Loop";
  if (r.set === "U-bars") return "M_17";
  if (r.set === "L-bars / Dowels") return "M_17A";
  if (r.set === "Bent bars") return "Shape 10";
  return "M_00";
}
/** One bar mark. `count` is per element, `n` is how many identical elements carry it. */
export type Bar = { element: string; mark: string; dia: number; shape: string; count: number; length: number; n: number; dims?: Partial<Record<"A" | "B" | "C" | "D" | "E" | "G", number>>; notes?: string };
export type Verdict = "PASS" | "FAIL" | "REVIEW";
export type Check = { name: string; result: Verdict; basis: string };
export type RateLine = { item: string; qty: number; unit: string; rate: number };
export type RuleSet = { id: string; version: number; status: "Draft" | "Approved"; approvedBy?: string; approvedAt?: string; table: Record<string, string | number>[] };

export type Computed = {
  summary: [string, string][];
  band: { id: string; detail: string; source: string; approved: boolean };
  boxes: Box[];
  rods: Rod[];
  inserts?: Record<string, [ref: string, type: string, count: number][]>; // insert schedule per element (mould sheets)
  grids?: { x: [string, number][]; y: [string, number][] }; // gridlines for the GA sheet (e.g. A/D, 1/2 on wall centrelines)
  planCut?: number; // z of the plan section on the GA sheet
  sections?: Record<string, number>; // element -> y of the section cut shown on its sheets (e.g. through an opening)
  viewNote?: string | undefined;
  concrete: number; // m³, all elements
  bars: Bar[];
  checks: Check[];
  lots: [string, number][]; // lump-sum lines: mould, painting, fittings
  basis: { unit: string; qty: number }; // production rate per litre / metre / block
  notes: string[]; // general notes block on drawings
  holesByGroup?: Record<string, any[]>;
  boqSteelKg?: number;
};

export type ProductModule = {
  key: string; name: string; code: string; status: string; description: string; specs: string[];
  defaultName: string;
  fields: Field[];
  defaults: Inputs;
  presets: { name: string; inputs: Inputs }[];
  ruleSet: RuleSet;
  label: (i: Inputs) => string;
  compute: (i: Inputs, table?: Record<string, string | number>[]) => Computed; // table: an approved rule-set version; defaults to the built-in one
};

export const unitWeight = (dia: number) => (dia * dia) / 162; // kg/m
export const barWeight = (b: Bar) => (unitWeight(b.dia) * b.length * b.count * b.n) / 1000;
export const spaced = (len: number, spacing: number, cover: number) => Math.max(2, Math.floor((len - 2 * cover) / spacing) + 1);
export const asPerM = (dia: number, spacing: number) => ((1000 / spacing) * Math.PI * dia * dia) / 4; // mm²/m
export const fck = (grade: string | number) => Number(String(grade).slice(1)) || 30;
export const verdict = (ok: boolean): Verdict => (ok ? "PASS" : "FAIL");
type Axis = "x" | "y" | "z";
const AX: Record<Axis, 0 | 1 | 2> = { x: 0, y: 1, z: 2 };
const corners = (b: Box) => [[b.x, b.y, b.z], [b.x + b.w, b.y + b.d, b.z + b.h]] as const;
export const steps = (a: number, b: number, s: number) => { const n = Math.max(2, Math.floor((b - a) / s + 1e-9) + 1), gap = (b - a) / (n - 1); return Array.from({ length: n }, (_, k) => a + k * gap); };
const point = (axes: [number, number][]) => { const p: Vec3 = [0, 0, 0]; for (const [k, v] of axes) p[k] = v; return p; };

/** Bar mesh in a panel or slab: each set runs along its axis, spaced across the other in-plane axis. 2 layers = both faces, 1 = mid-depth. */
export function meshRods(b: Box, cover: number, sets: { along: Axis; dia: number; s: number }[], layers: 1 | 2): Rod[] {
  const [lo, hi] = corners(b), used = sets.map(s => AX[s.along]);
  const thin = ([0, 1, 2] as const).find(k => !used.includes(k)) ?? 2;
  const faces = layers === 2 ? [lo[thin] + cover, hi[thin] - cover] : [(lo[thin] + hi[thin]) / 2];
  return sets.flatMap((set, k) => {
    const a = AX[set.along], other = (3 - a - thin) as 0 | 1 | 2;
    return faces.flatMap((f, fi) => {
      const depth = layers === 2 ? f + (fi === 0 ? 1 : -1) * k * set.dia : f + k * set.dia; // second set sits behind the first
      return steps(lo[other] + cover, hi[other] - cover, set.s).map(v => ({ group: b.group, item: b.item, dia: set.dia, pts: [point([[thin, depth], [other, v], [a, lo[a] + cover]]), point([[thin, depth], [other, v], [a, hi[a] - cover]])] }));
    });
  });
}

/** Column / beam cage: main bars on two opposite faces plus closed links. */
export function cageRods(b: Box, cover: number, main: { count: number; dia: number }, link: { dia: number; s: number }, along: Axis): Rod[] {
  const [lo, hi] = corners(b), a = AX[along], [u, v] = ([0, 1, 2] as const).filter(k => k !== a) as [0 | 1 | 2, 0 | 1 | 2];
  const u0 = lo[u] + cover, u1 = hi[u] - cover, v0 = lo[v] + cover, v1 = hi[v] - cover, perFace = Math.max(2, Math.ceil(main.count / 2));
  const at = (pa: number, pu: number, pv: number) => point([[a, pa], [u, pu], [v, pv]]);
  const mains = [v0, v1].flatMap(pv => steps(u0, u1, (u1 - u0) / (perFace - 1)).map(pu => [pu, pv] as const)).slice(0, main.count);
  const ring = [[u0, v0], [u1, v0], [u1, v1], [u0, v1], [u0, v0]] as const;
  return [
    ...mains.map(([pu, pv]) => ({ group: b.group, item: b.item, dia: main.dia, pts: [at(lo[a] + cover, pu, pv), at(hi[a] - cover, pu, pv)] })),
    ...steps(lo[a] + cover, hi[a] - cover, link.s).map(pa => ({ group: b.group, item: b.item, dia: link.dia, set: "Links" as const, pts: ring.map(([pu, pv]) => at(pa, pu, pv)) })),
  ];
}

/** "T12@150" → { dia: 12, s: 150 } */
export const mesh = (spec: string | number) => { const [, d, s] = String(spec).match(/T(\d+)@(\d+)/) ?? []; return { dia: Number(d), s: Number(s) }; };
/** "4-T16" → { count: 4, dia: 16 } */
export const bars = (spec: string | number) => { const [, c, d] = String(spec).match(/(\d+)-T(\d+)/) ?? []; return { count: Number(c), dia: Number(d) }; };

/** Moment of resistance, kN·m — IS 456 G-1.1(b), capped at the Fe500 limiting moment 0.133·fck·b·d². */
export function flexure(As: number, b: number, d: number, fckMpa: number, fy = 500) {
  const mu = 0.87 * fy * As * d * (1 - (As * fy) / (b * d * fckMpa));
  return Math.min(mu, 0.133 * fckMpa * b * d * d) / 1e6;
}

/** Surface crack width, mm — IS 456 Annex F, cracked elastic section, long-term modular ratio. Per metre width. */
export function crackWidth(o: { M: number; h: number; d: number; As: number; cover: number; dia: number; s: number; fck: number }) {
  const Es = 200000, m = Es / ((5000 * Math.sqrt(o.fck)) / 2), b = 1000;
  const mAs = m * o.As, x = (-mAs + Math.sqrt(mAs * mAs + 2 * b * mAs * o.d)) / b;
  const fs = (o.M * 1e6) / (o.As * (o.d - x / 3));
  const e1 = (fs / Es) * ((o.h - x) / (o.d - x));
  const em = Math.max(0, e1 - (b * (o.h - x) * (o.h - x)) / (3 * Es * o.As * (o.d - x)));
  const acr = Math.hypot(o.s / 2, o.cover + o.dia / 2) - o.dia / 2;
  return (3 * acr * em) / (1 + (2 * (acr - o.cover)) / (o.h - x));
}

/** Organisation rate set (scope §6.6). Placeholder values until estimating supplies the mix design (scope §13 #5). */
export const RATE_SET = {
  id: "RS-INR-2026.09", effective: "01 Sep 2026",
  steel: 78, steelLabour: 14, consumable: 750, plant: 1100, overheads: 950,
  cementKg: { M25: 340, M30: 360, M35: 380, M40: 400, M45: 420, M50: 440 } as Record<string, number>,
  mix: { cement: 7.2, fineM3: 0.45, fine: 1800, coarseM3: 0.85, coarse: 1600, admixPct: 0.8, admix: 120, waterM3: 0.18, water: 60, batching: 2600, wastagePct: 2.5 },
};

export type RateSet = typeof RATE_SET;
export function mixLines(grade: string, rs: RateSet = RATE_SET): RateLine[] {
  const x = rs.mix, cement = rs.cementKg[grade] ?? 380;
  return [
    { item: "Cement", qty: cement, unit: "kg", rate: x.cement },
    { item: "Fine aggregate", qty: x.fineM3, unit: "m³", rate: x.fine },
    { item: "Coarse aggregate", qty: x.coarseM3, unit: "m³", rate: x.coarse },
    { item: "Admixture", qty: (cement * x.admixPct) / 100, unit: "kg", rate: x.admix },
    { item: "Water", qty: x.waterM3, unit: "m³", rate: x.water },
    { item: "Batching, placing, curing", qty: 1, unit: "m³", rate: x.batching },
  ];
}
export const lineTotal = (lines: RateLine[]) => lines.reduce((s, l) => s + l.qty * l.rate, 0);
export const concreteRate = (grade: string, rs: RateSet = RATE_SET) => lineTotal(mixLines(grade, rs)) * (1 + rs.mix.wastagePct / 100);

export function estimate(grade: string, concrete: number, steel: number, lots: [string, number][], r: RateSet = RATE_SET): RateLine[] {
  return [
    { item: `Concrete ${grade}`, qty: concrete, unit: "m³", rate: concreteRate(grade, r) },
    { item: "Steel", qty: steel, unit: "kg", rate: r.steel },
    { item: "Steel labour", qty: steel, unit: "kg", rate: r.steelLabour },
    { item: "Consumable", qty: concrete, unit: "m³", rate: r.consumable },
    { item: "Plant machinery", qty: concrete, unit: "m³", rate: r.plant },
    { item: "Over heads", qty: concrete, unit: "m³", rate: r.overheads },
    ...lots.map(([item, amount]) => ({ item, qty: 1, unit: "lot", rate: amount })),
  ];
}

/** Clamp numbers to field limits and fall back to defaults, so blank or out-of-range typing never reaches the engines. */
export function sanitize(m: ProductModule, i: Inputs): Inputs {
  const sanitizedFields = Object.fromEntries(m.fields.map(f => {
    const v = i[f.key], fallback = m.defaults[f.key] ?? 0;
    if (f.options) return [f.key, f.options.includes(String(v)) ? String(v) : fallback];
    const n = typeof v === "number" ? v : v == null || v === "" ? NaN : Number(v);
    return [f.key, Number.isFinite(n) ? Math.min(f.max ?? Infinity, Math.max(f.min ?? -Infinity, n)) : fallback];
  }));
  const extraKeys = Object.fromEntries(Object.entries(i).filter(([k]) => !m.fields.some(f => f.key === k)));
  return { ...extraKeys, ...sanitizedFields };
}

/** Library versions to compute with (from the database); omitted parts fall back to the built-in rule set / rate set. */
export type Library = { ruleSet?: RuleSet; rates?: RateSet };
export function run(m: ProductModule, raw: Inputs, lib: Library = {}) {
  const inputs = sanitize(m, raw), rs = lib.ruleSet ?? m.ruleSet, rates = lib.rates ?? RATE_SET;
  const r = m.compute(inputs, rs.table);
  const steel = r.boqSteelKg !== undefined ? r.boqSteelKg : r.bars.reduce((s, b) => s + barWeight(b), 0);
  const lines = estimate(String(inputs["grade"]), r.concrete, steel, r.lots, rates);
  const total = lineTotal(lines);
  const verified = !r.checks.some(c => c.result === "FAIL");
  const stamp = r.checks.some(c => c.result === "FAIL") ? "CHECK FAILED" : null;
  return { ...r, inputs, steel, weight: r.concrete * 2.5 + steel / 1000, lines, total, rate: total / r.basis.qty, verified, stamp, ruleSet: rs, rates };
}
export type Run = ReturnType<typeof run>;

export const ruleSetLabel = (rs: RuleSet) => `${rs.id} v${rs.version}`;

/** What a version pins (scope §5.1, C4): results and the rule / rate set they came from, so reopening never silently changes them. */
export function snapshot(m: ProductModule, r: Run, extra: { titleBlock: Record<string, string>; quote: number | null; ruleSetId?: string | null; rateSetId?: string | null }) {
  return {
    product: m.key, summary: r.summary, band: r.band.id,
    concrete: r.concrete, steel: r.steel, weight: r.weight, cost: r.total, rate: r.rate, basis: r.basis.unit,
    checks: r.checks.map(c => [c.name, c.result]), stamp: r.stamp,
    ruleSet: ruleSetLabel(r.ruleSet), ruleSetStatus: r.ruleSet.status, rateSet: r.rates.id, ...extra,
  };
}
