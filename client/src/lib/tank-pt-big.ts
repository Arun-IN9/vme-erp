// Generated production sheets for every PT tank above the 30 KL family (rule: ptBigTemplate in products/tank.ts), drawn
// from the client's 45 KL set (ESP22077): user 2026-12-22, 30–45 KL share the drawings and bar specification and only the
// bar counts change above 45 KL. Pages as the 25 KL set: ES-PL-01 wall layout, PW-02 (M / R), PW-01 (M / R) — one pair
// for PW-02 / PW-04 and one for PW-01 / PW-03 —, SS-02 (M / R) and ES-SE-02 section details (the cast-in-situ base slab).
//
// Each sheet replays the client's vectors (tank-pt-big-data.ts, loaded on demand) and recomputes its texts for the tank:
//  · bar labels "-(n) -Td" scale with this tank's BBS count against the ES schedule of the set;
//  · rebar / summary schedules, concrete weight and projecting-bar counts come from this tank's BBS and size;
//  · for another size, each view grows or shrinks in BANDS: a band is a run of whole bar pitches in a plain stretch of the
//    view (no ticks, no features), whose first pitch is repeated (or dropped) to take the change in length / width /
//    height, so bars keep the client's spacing. Every dimension whose span covers a band changes by the band's share of
//    the change; anything after the band moves with it. A sheet that then runs past the frame is fitted to it.
// At the template size (6000 × 2500 × 3000 with the ES 45 KL bars) every sheet is the client's own.

import type { Run, Bar, Box } from "./engine.ts";
import { ES_TANKS } from "./products/tank-es-schedules.ts";
import { PT_BIG_SIZES } from "./products/tank.ts";
import type { BigSheet, BigText } from "./tank-pt-big-data.ts";

type LineFn = (x1: number, y1: number, x2: number, y2: number, layer?: string) => void;
type TextFn = (x: number, y: number, h: number, str: string, layer?: string) => void;
type Ctx = { line: LineFn; text: TextFn };

// ---------------------------------------------------------------- data (large: a separate chunk, loaded on first use)
let BIG: Record<string, BigSheet> | null = null;
let loading: Promise<void> | null = null;
export const ptBigReady = () => !!BIG;
export function loadPtBigData(): Promise<void> {
  return (loading ??= import("./tank-pt-big-data.ts").then(m => { BIG = m.BIG; }));
}
if (typeof window !== "undefined") void loadPtBigData();

export const PT_BIG_SHEETS = ["ES-PL-01", "PW-02(M)", "PW-02(R)", "PW-01(M)", "PW-01(R)", "SS-02(M)", "SS-02(R)", "ES-SE-02"] as const;
export type PtBigSheet = (typeof PT_BIG_SHEETS)[number];

const strokeCache: Record<string, Float32Array> = {}, fillCache: Record<string, [number, number][][][]> = {};
function strokes(key: string, b64: string): Float32Array {
  const hit = strokeCache[key]; if (hit) return hit;
  const bin = atob(b64), n = bin.length / 9, out = new Float32Array(n * 5);
  for (let i = 0; i < n; i++) {
    const o = i * 9, u = (k: number) => (bin.charCodeAt(o + k) | (bin.charCodeAt(o + k + 1) << 8)) / 100;
    out[i * 5] = u(0); out[i * 5 + 1] = u(2); out[i * 5 + 2] = u(4); out[i * 5 + 3] = u(6); out[i * 5 + 4] = bin.charCodeAt(o + 8);
  }
  return (strokeCache[key] = out);
}
function fills(key: string, b64: string): [number, number][][][] {
  const hit = fillCache[key]; if (hit) return hit;
  const bin = atob(b64); let o = 0; const u16 = () => { const v = bin.charCodeAt(o) | (bin.charCodeAt(o + 1) << 8); o += 2; return v; };
  const out: [number, number][][][] = [];
  while (o < bin.length) {
    const np = u16(), polys: [number, number][][] = [];
    for (let k = 0; k < np; k++) { const n = u16(), pts: [number, number][] = []; for (let j = 0; j < n; j++) pts.push([u16() / 100, u16() / 100]); polys.push(pts); }
    out.push(polys);
  }
  return (fillCache[key] = out);
}

// ---------------------------------------------------------------- bands (per sheet, in the client's sheet mm)
type Driver = "L" | "W" | "H";
/** A band: along `ax`, starting at `at` (sheet mm), `m` pitches of `P` sheet mm (the bar pitch as drawn), view scale 1 : `sc`;
 *  driven by the change of the tank's L / W / H (× k). Only content inside the `lane` boxes moves (the views that grow and
 *  everything beside them that must make room); content of the `rep` boxes inside the band is rebuilt from its first pitch. */
type Box4 = [number, number, number, number];
type Band = { ax: "x" | "y"; at: number; m: number; P: number; sc: number; drv: Driver; k?: number; lane: Box4[]; ex: Box4[]; rep: Box4[]; rig?: Rig[] };
/** A label group (bubble, text, leader) that moves as one piece with the point its leader points at (`at`, along the axis). */
type Rig = [number, number, number, number, number];
const FULL: Box4[] = [[0, 0, 341, 297]];
/** Two bands sharing the length change (k each), full-height lane less `ex`; `rep` holds the views' periodic bars. */
const lenBands = (P: number, sc: number, rep: Box4[], ex: Box4[], ...b: [number, number, number][]): Band[] =>
  b.map(([at, m, k]) => ({ ax: "x" as const, at, m, P, sc, drv: "L" as const, k, lane: FULL, ex, rep }));
/** One band driven by the tank's width (the short wall's length is W + 2 × wall, so it follows W one for one). */
const wBand = (ax: "x" | "y", P: number, sc: number, at: number, m: number, lane: Box4[], ex: Box4[], rep: Box4[], rig: Rig[] = []): Band =>
  ({ ax, at, m, P, sc, drv: "W", k: 1, lane, ex, rep, rig });
// ---- width bands. Short wall: one band in the middle run of U-bars / mesh (elevation and plan section share it); the
// reinforcement band is two mesh pitches wide so each pitch holds one top link. Cover: the plan grows in y between the
// lifting rows (clear of the manhole), section 3 in x between its lifting inserts. Section details: section 3's slab,
// in the run of bottom bars right of the sleeves.
const SS02M_W: Band[] = [wBand("y", 2.8, 50, 87, 6, [[0, 50, 235, 297]], [], []), wBand("x", 2.8, 50, 262, 8, [[235, 40, 341, 100]], [], [])];
const ss02rW = (bubble: Box4, right: number, d1: Rig[]): Band[] => [
  wBand("y", 2.8, 50, 74.7, 3, FULL, [[205, 0, 341, 96], bubble], [[36, 40, right, 99]], d1),
  wBand("x", 2.8, 50, 272.5, 4, [[235, 100, 341, 160]], [], [[250, 124, 310, 132]]),
];
const TOP: Box4[] = [[0, 0, 341, 135]], SEC3: Box4[] = [[190, 135, 341, 297]];
// wall layout: the plan (with its grid bubbles, section marks and title) grows in x in each half, clear of the middle
// column and the 50Ø sleeve label; in y between the top wall and the sleeves; section 2 in x in the run of base bars between
// the T8 @100 leader and the lapping tick
/** Cover plans for extra manholes: plan origin (slab corner, 1:50), a box round MH1's seat and opening outlines (client
 *  sheet mm), and whether the plan is the reinforcement one. */
const STAMP: Partial<Record<PtBigSheet, { org: [number, number]; copy: Box4; reinf: boolean }>> = {
  "SS-02(M)": { org: [63.72, 63.70], copy: [168.4, 69.5, 182.9, 84.0], reinf: false },
  "SS-02(R)": { org: [43.2, 42.2], copy: [147.9, 47.9, 162.4, 62.4], reinf: true },
};
const PL_PLAN: Box4[] = [[0, 0, 341, 144.8], [0, 144.8, 203, 180]];
const BANDS: Record<string, Band[]> = {
  "45/PW-01(M)": [wBand("x", 3.27, 30, 105.4, 4, FULL, [], [[60, 150, 165, 178]])],
  "45/PW-01(R)": [wBand("x", 6.54, 30, 105.5, 2, FULL, [], [[60, 35, 165, 180], [60, 246, 165, 251]])],
  "45/ES-PL-01": [...lenBands(2.5, 40, [], [], [93, 10, 0.5], [180, 16, 0.5]).map(b => ({ ...b, lane: PL_PLAN, rig: [[166, 64, 200, 100, 167] as Rig] })),
    wBand("y", 2.5, 40, 80, 6, FULL, [], [], [[236, 66, 262, 97, 77]]),
    wBand("x", 3.2, 40, 241.4, 1, [[200, 144.8, 330, 285]], [], [[236, 249, 252, 254]], [[238, 237, 263, 242.5, 238.63]])],
  // ---- 45 KL set. Long wall: one band in each half of the wall, in the open run of U-bars / mesh clear of every chain tick
  // and feature (sleeve blocks, column, lifting points); the plan below follows the same bands.
  "45/PW-02(M)": lenBands(2.455, 40, [[60, 60, 205, 150], [60, 215, 205, 229]], [[84, 258, 162, 292]], [86.06, 8, 0.5], [158.84, 7, 0.5]),
  "45/PW-02(R)": lenBands(3.295, 30, [[40, 48, 232, 162], [40, 8, 232, 22], [40, 196, 232, 206], [40, 250.5, 232, 257.5]], [], [70.55, 10, 0.5], [157.3, 10, 0.5]),
  // cover: between the N1 hook columns, left of the manhole
  "45/SS-02(M)": [...lenBands(2.2, 50, [], [], [89.5, 10, 0.5], [139.5, 10, 0.5]), ...SS02M_W],
  "45/SS-02(R)": [...lenBands(2.972, 50, [[43, 38, 170, 98], [43, 12, 170, 22], [43, 126, 170, 135], [43, 163, 170, 173]], [[10, 205, 341, 292], [240, 165, 341, 206]], [69.4, 7, 0.5], [96.16, 6, 0.5]),
    ...ss02rW([29, 68, 42, 80], 171, [[146, 79.3, 171, 81.3, 80.22], [169.9, 77.5, 190, 83, 80.22]])],
  // section details: the long section, either side of the column
  "45/ES-SE-02": [...lenBands(2.5, 40, [[55, 50, 210, 125]], [], [66, 18, 0.5], [136, 18, 0.5]).map(b => ({ ...b, lane: TOP })),
    wBand("x", 3.4, 40, 266.5, 2, SEC3, [], [[255, 236, 282, 247]])],
};

// ---------------------------------------------------------------- renderer
const HELV: Record<string, number> = { " ": 278, "@": 1015, "-": 333, ".": 278, ":": 278, "/": 278, "(": 333, ")": 333, Ø: 778, m: 833, M: 833, W: 944, w: 722,
  i: 222, l: 222, j: 222, f: 278, t: 278, r: 333, I: 278, J: 500, c: 500, k: 500, s: 500, v: 500, x: 500, y: 500, z: 500, F: 611, T: 611, Z: 611, L: 556,
  A: 667, B: 667, E: 667, K: 667, P: 667, S: 667, V: 667, X: 667, Y: 667, C: 722, D: 722, H: 722, N: 722, R: 722, U: 722, G: 778, O: 778, Q: 778 };
const helvEm = (str: string) => [...str].reduce((a, ch) => a + (HELV[ch] ?? 556), 0) / 1000;
const sum = (a: number[]) => a.reduce((s, v) => s + v, 0);
function fillPolys(c: Ctx, polys: [number, number][][], layer: string, pitch = 0.08) {
  const ys = polys.flatMap(p => p.map(q => q[1])), y0 = Math.min(...ys), y1 = Math.max(...ys);
  for (let y = y0 + pitch / 2; y < y1; y += pitch) {
    const xs: number[] = [];
    polys.forEach(p => p.forEach(([xa, ya], i) => { const [xb, yb] = p[(i + 1) % p.length]!; if ((ya > y) !== (yb > y)) xs.push(xa + ((y - ya) * (xb - xa)) / (yb - ya)); }));
    xs.sort((u, v) => u - v); for (let k = 0; k + 1 < xs.length; k += 2) c.line(xs[k]!, y, xs[k + 1]!, y, layer);
  }
}

/** Element whose bars a sheet schedules. */
const elementOf = (sheet: PtBigSheet) => (sheet.startsWith("PW-01") ? "PW-01" : sheet.startsWith("PW-02") ? "PW-02" : sheet.startsWith("SS-02") ? "SS-02" : sheet === "ES-SE-02" ? "Base slab" : "");

export function ptBig(r: Run, c: Ctx, sheet: PtBigSheet) {
  const key = `45/${sheet}`;
  if (!BIG) { c.text(40, 120, 5, "Loading the client's 45 KL drawing…", "REG"); return; }
  const D = BIG[key]; if (!D) return;
  const i = r.inputs as Record<string, unknown>, ref = PT_BIG_SIZES["45"];
  const L = Number(i["length"]) || ref.L, W = Number(i["width"]) || ref.W, H = Number(i["height"]) || ref.H;
  const delta: Record<Driver, number> = { L: L - ref.L, W: W - ref.W, H: H - ref.H };
  // right-most / lowest band first, so a band's own coordinates are still the client's when it is applied
  const bands = (BANDS[key] ?? []).filter(b => Math.abs(delta[b.drv] * (b.k ?? 1)) > 0.5).sort((a, b) => (a.ax === b.ax ? b.at - a.at : a.ax === "x" ? -1 : 1));

  // ---- geometry: strokes as [x1, y1, x2, y2, w, ox, oy] (o = the client's midpoint); fills as polygons with the client's
  // centroid; both run through the bands in turn. Lanes, exclusions and rebuilt boxes are judged on the client's position,
  // so a view a band on the other axis has already moved still finds its own lane.
  const st = strokes(key, D.s);
  let S: number[][] = [];
  for (let k = 0; k < st.length; k += 5) {
    const x1 = st[k]!, y1 = st[k + 1]!, x2 = st[k + 2]!, y2 = st[k + 3]!;
    if (Math.min(x1, x2) > 329 && Math.abs(x1 - x2) < 0.05 && Math.abs(y1 - y2) > 100) continue;   // the client's title-block rule
    S.push([x1, y1, x2, y2, st[k + 4]!, (x1 + x2) / 2, (y1 + y2) / 2]);
  }
  const centroid = (p: [number, number][][]) => { const pts = p.flat(); return [sum(pts.map(q => q[0])) / pts.length, sum(pts.map(q => q[1])) / pts.length] as const; };
  let F: { g: number; p: [number, number][][]; o: readonly [number, number] }[] = fills(key, D.f).map((p, k) => ({ g: D.g[k]!, p, o: centroid(p) }));
  // a text's centre: along its run for the axis it runs on, its line for the other
  const centre = (t: BigText, x: number, y: number) => (t[3] === 0 ? [x + t[4] / 2, y] : [x, y - t[4] / 2]) as [number, number];
  let T = D.t.map(t => ({ x: t[0], y: t[1], t, o: centre(t, t[0], t[1]) }));
  const vals = new Map<BigText, number>();                                  // recomputed dimension values
  for (const b of bands) {
    const A = b.ax === "x" ? 0 : 1, P = b.P, R0 = b.at, R1 = b.at + b.m * P;
    const Dl = (delta[b.drv] * (b.k ?? 1)) / b.sc, Wf = Math.max(0.2 * P, b.m * P + Dl), n = Math.max(1, Math.round(Wf / P)), q = Wf / (n * P), grow = Wf - b.m * P;
    const within = (bx: Box4[], x: number, y: number) => bx.some(q => x >= q[0] && x <= q[2] && y >= q[1] && y <= q[3]);
    const inLane = (x: number, y: number) => within(b.lane, x, y) && !within(b.ex, x, y), inBox = (x: number, y: number) => within(b.rep, x, y);
    const rigid = (x: number, y: number) => (b.rig ?? []).find(g => x >= g[0] && x <= g[2] && y >= g[1] && y <= g[3]);
    const cont = (v: number) => (v < R0 ? v : v >= R1 ? v + grow : R0 + ((v - R0) * Wf) / (b.m * P));
    const S2: number[][] = [];
    const copies = (s: number[], a: number, e: number) => { for (let j = 0; j < n; j++) { const off = R0 + j * q * P; const t2 = s.slice(); t2[A] = off + (a - R0) * q; t2[A + 2] = off + (e - R0) * q; S2.push(t2); } };
    for (const s of S) {
      const a = s[A]!, e = s[A + 2]!, mid = [s[5]!, s[6]!] as const;
      if (!inLane(mid[0], mid[1])) { S2.push(s); continue; }
      const g = rigid(mid[0], mid[1]);
      if (g) { const d = cont(g[4]) - g[4], t2 = s.slice(); t2[A] = a + d; t2[A + 2] = e + d; S2.push(t2); continue; }
      const lo = Math.min(a, e), hi = Math.max(a, e), parallel = Math.abs(s[1 - A]! - s[3 - A]!) < 0.02;
      if (parallel && inBox(mid[0], mid[1]) && hi > R0 && lo < R1) {
        // a line along the band (duct, outline, dashes): the parts outside move, the part over the band is rebuilt
        // from its first pitch (so a dashed line stays dashed)
        if (lo < R0) { const t2 = s.slice(); t2[A] = lo; t2[A + 2] = R0; S2.push(t2); }
        if (hi >= R1) { const t2 = s.slice(); t2[A] = R1 + grow; t2[A + 2] = hi + grow; S2.push(t2); }
        const c0 = Math.max(lo, R0), c1 = Math.min(hi, R0 + P);
        if (lo <= R0 && hi >= R0 + P) { const t2 = s.slice(); t2[A] = R0; t2[A + 2] = R0 + Wf; S2.push(t2); }
        else if (c1 > c0) copies(s, c0, c1);
        continue;
      }
      if (lo >= R0 && hi < R1 && inBox(mid[0], mid[1])) {
        if (hi >= R0 + P) continue;                                         // a later pitch: rebuilt from the first
        copies(s, a, e); continue;
      }
      const t2 = s.slice(); t2[A] = cont(a); t2[A + 2] = cont(e); S2.push(t2);
    }
    S = S2;
    const F2: typeof F = [];
    for (const f of F) {
      const pts = f.p.flat(), lo = Math.min(...pts.map(p => p[A]!)), hi = Math.max(...pts.map(p => p[A]!)), mid = f.o;
      if (!inLane(mid[0], mid[1])) { F2.push(f); continue; }
      const g = rigid(mid[0], mid[1]);
      if (g) { const d = cont(g[4]) - g[4]; F2.push({ g: f.g, o: f.o, p: f.p.map(pp => pp.map(p => { const t2: [number, number] = [p[0], p[1]]; t2[A] = p[A]! + d; return t2; })) }); continue; }
      if (lo >= R0 && hi < R1 && inBox(mid[0], mid[1])) {
        if (hi >= R0 + P) continue;
        for (let j = 0; j < n; j++) { const off = R0 + j * q * P; F2.push({ g: f.g, o: f.o, p: f.p.map(pp => pp.map(p => { const t2: [number, number] = [p[0], p[1]]; t2[A] = off + (p[A]! - R0) * q; return t2; })) }); }
        continue;
      }
      F2.push({ g: f.g, o: f.o, p: f.p.map(pp => pp.map(p => { const t2: [number, number] = [p[0], p[1]]; t2[A] = cont(p[A]!); return t2; })) });
    }
    F = F2;
    // texts move with the band; a dimension whose span covers the band changes by its share of the change
    for (const tt of T) {
      const t = tt.t, along = A === 0 ? t[3] === 0 : t[3] !== 0;
      const c0 = centre(t, tt.x, tt.y)[A]!;                                   // text centre along the axis
      if (!inLane(tt.o[0], tt.o[1])) continue;
      if (along && !t[6] && /^\d+$/.test(t[5])) {
        // bands sit clear of every tick, so a dimension either spans a band or misses it; its span is judged from its text
        // (centred on the dimension, give or take a few mm)
        const v = vals.get(t) ?? Number(t[5]), half = v / b.sc / 2, ov = Math.max(0, Math.min(c0 + half, R1) - Math.max(c0 - half, R0)) / (R1 - R0);
        if (ov >= 0.5) vals.set(t, v + delta[b.drv] * (b.k ?? 1));
      }
      const g = rigid(tt.o[0], tt.o[1]), nc = g ? c0 + cont(g[4]) - g[4] : cont(c0), sh = nc - c0;
      if (A === 0) tt.x += sh; else tt.y += sh;
    }
  }
  // ---- extra manholes on the cover plans. Client two-manhole drawing (ESP23078 ES-PL-02): each opening carries the tank's
  // own detail, so the 45 KL one is repeated: mesh cut at the seat, seat and opening outlines as MH1, the B T10 bars round
  // it and, unless an earlier opening already carries them, the T16 trimmers each way (D1 across the width, two each side;
  // D2 along the length, one each side). The bars it adds are listed under the plan.
  const extraTexts: { x: number; y: number; h: number; s: string }[] = [];
  const ST = STAMP[sheet];
  const slab = (r.boxes as Box[]).find(b => b.group === "SS-02" && b.layer === "concrete");
  const lids = (r.boxes as Box[]).filter(b => b.group === "SS-01").sort((a, b) => (a.item ?? 0) - (b.item ?? 0));
  if (ST && slab && lids.length > 1) {
    const PS = 50, [ox, oy] = ST.org, Lp = slab.w / PS, Wp = slab.d / PS, seat = 1;
    const at = (b: Box) => ({ x: ox + (b.x - slab.x) / PS, y: oy + (b.y - slab.y) / PS, w: b.w / PS, d: b.d / PS });
    const inPlan = (s2: number[]) => { const mx = (s2[0]! + s2[2]!) / 2, my = (s2[1]! + s2[3]!) / 2; return mx > ox - 0.5 && mx < ox + Lp + 0.5 && my > oy - 0.5 && my < oy + Wp + 0.5; };
    // the part of a segment outside a rectangle (Liang–Barsky for the inside interval)
    const clipOut = (s2: number[], [x0, y0, x1, y1]: number[]): number[][] => {
      const ax = s2[0]!, ay = s2[1]!, dx = s2[2]! - ax, dy = s2[3]! - ay; let t0 = 0, t1 = 1;
      for (const [p, q] of [[-dx, ax - x0!], [dx, x1! - ax], [-dy, ay - y0!], [dy, y1! - ay]] as [number, number][]) {
        if (p === 0) { if (q < 0) return [s2]; continue; }
        const t = q / p; if (p < 0) { if (t > t1) return [s2]; if (t > t0) t0 = t; } else { if (t < t0) return [s2]; if (t < t1) t1 = t; }
      }
      const pt = (t: number) => [ax + dx * t, ay + dy * t], out: number[][] = [];
      if (t0 > 1e-6) out.push([...pt(0), ...pt(t0), ...s2.slice(4)]);
      if (t1 < 1 - 1e-6) out.push([...pt(t1), ...pt(1), ...s2.slice(4)]);
      return out;
    };
    const wThin = D.w.indexOf(Math.min(...D.w)), m1 = at(lids[0]!);
    const tube = (x0: number, y0: number, x1: number, y1: number, dia: number) => {
      const L2 = Math.hypot(x1 - x0, y1 - y0) || 1, nx = -(y1 - y0) / L2 * dia / PS / 2, ny = (x1 - x0) / L2 * dia / PS / 2;
      [1, -1].forEach(sg => S.push([x0 + sg * nx, y0 + sg * ny, x1 + sg * nx, y1 + sg * ny, wThin, -2, -2]));
    };
    let noteRow = 0;
    const mark1 = S.filter(s2 => { const [a, b2, c2, d2] = ST.copy; return s2[5]! >= a && s2[5]! <= c2 && s2[6]! >= b2 && s2[6]! <= d2 && Math.hypot(s2[2]! - s2[0]!, s2[3]! - s2[1]!) < 16; });
    lids.slice(1).forEach((lid, j) => {
      const m = at(lid), prev = lids.slice(0, j + 1).map(at), n = j + 2;
      const shareLen = prev.some(o => m.y < o.y + o.d && o.y < m.y + m.d), shareWid = prev.some(o => m.x < o.x + o.w && o.x < m.x + m.w);
      const cutBox = [m.x - seat - 0.4, m.y - seat - 0.4, m.x + m.w + seat + 0.4, m.y + m.d + seat + 0.4];
      S = S.flatMap(s2 => (inPlan(s2) ? clipOut(s2, cutBox) : [s2]));
      F = F.filter(f => { const [fx, fy] = f.o; return !(fx > cutBox[0]! && fx < cutBox[2]! && fy > cutBox[1]! && fy < cutBox[3]!); });
      // seat and opening outlines, moved over from MH1 (scaled if the opening differs in size)
      const kx = m.w / m1.w, ky = m.d / m1.d;
      mark1.forEach(s2 => S.push([m.x + (s2[0]! - m1.x) * kx, m.y + (s2[1]! - m1.y) * ky, m.x + (s2[2]! - m1.x) * kx, m.y + (s2[3]! - m1.y) * ky, s2[4]!, -1, -1]));
      const e = 50 / PS, clx = (v: number) => Math.max(ox + e, Math.min(ox + Lp - e, v)), cly = (v: number) => Math.max(oy + e, Math.min(oy + Wp - e, v));
      if (ST.reinf) {
        // B T10: two chamfered rings round the seat, kept inside the cover
        [5, 5.8].forEach(off => { const c3 = 4, x0 = clx(m.x - off), x1 = clx(m.x + m.w + off), y0 = cly(m.y - off), y1 = cly(m.y + m.d + off);
          const ring: [number, number][] = [[x0 + c3, y0], [x1 - c3, y0], [x1, y0 + c3], [x1, y1 - c3], [x1 - c3, y1], [x0 + c3, y1], [x0, y1 - c3], [x0, y0 + c3], [x0 + c3, y0]];
          ring.forEach((p2, i) => { const q2 = ring[i + 1]; if (q2) tube(p2[0], p2[1], q2[0], q2[1], 10); }); });
        // T16 trimmers: across the width two each side, along the length one each side
        if (!shareWid) [-2.0, -1.2].forEach(d2 => [clx(m.x - seat + d2), clx(m.x + m.w + seat - d2)].forEach(x => tube(x, oy + e, x, oy + Wp - e, 16)));
        if (!shareLen) [cly(m.y - seat - 1.6), cly(m.y + m.d + seat + 1.6)].forEach(y => tube(ox + e, y, ox + Lp - e, y, 16));
        const added = (r.bars as Bar[]).filter(b => b.element === "SS-02" && b.mark.startsWith(`MH${n}-`));
        const items = added.map(b => `${b.mark.slice(String(n).length + 3)} -(${b.count * (b.n || 1)})-T${b.dia}`);
        const lines = [`MH${n} (${shareLen && shareWid ? "overlapping" : shareLen ? "same line" : shareWid ? "same end" : "diagonal"}) adds:`];
        for (let i = 0; i < items.length; i += 2) lines.push(items.slice(i, i + 2).join(", "));
        if (!items.length) lines.push("no bars");
        // right-aligned under the plan, clear of the section mark and the view title
        lines.forEach(t2 => { extraTexts.push({ x: ox + Lp - helvEm(t2) * 1.9 * 1.35, y: oy + Wp + 3.8 + noteRow * 2.8, h: 1.9, s: t2 }); noteRow++; });
      } else {
        // locate the opening from the nearer edge each way: thin dimension line, slash ticks, value over it
        const toL = m.x - ox < ox + Lp - (m.x + m.w), toT = m.y - oy < oy + Wp - (m.y + m.d);
        const hx0 = toL ? ox : m.x + m.w, hx1 = toL ? m.x : ox + Lp, hy = m.y + m.d / 2 + 1.5, vy0 = toT ? oy : m.y + m.d, vy1 = toT ? m.y : oy + Wp, vx = m.x + m.w / 2 + 2;
        const thin = (x0: number, y0: number, x1: number, y1: number) => S.push([x0, y0, x1, y1, wThin, -1, -1]);
        thin(hx0, hy, hx1, hy); [hx0, hx1].forEach(x => thin(x - 0.5, hy + 0.5, x + 0.5, hy - 0.5));
        thin(vx, vy0, vx, vy1); [vy0, vy1].forEach(y => thin(vx - 0.5, y + 0.5, vx + 0.5, y - 0.5));
        const hv = String(Math.round((hx1 - hx0) * PS)), vv = String(Math.round((vy1 - vy0) * PS));
        extraTexts.push({ x: (hx0 + hx1) / 2 - helvEm(hv) * 0.9, y: hy - 0.6, h: 1.8, s: hv });
        extraTexts.push({ x: vx + 0.8, y: (vy0 + vy1) / 2 + 0.7, h: 1.8, s: vv });
      }
      extraTexts.push({ x: m.x + m.w / 2 - 2.4, y: m.y + m.d / 2 + 0.9, h: 2.4, s: `MH${n}` });
    });
    // every opening stays clear of the added bars
    lids.map(at).forEach(o => { const bx = [o.x - seat - 0.2, o.y - seat - 0.2, o.x + o.w + seat + 0.2, o.y + o.d + seat + 0.2]; S = S.flatMap(s2 => (s2[5] === -2 ? clipOut(s2, bx) : [s2])); });
  }
  // ---- fit to the frame (only when the sheet outgrew it)
  let xmax = 0, ymax = 0; for (const s of S) { xmax = Math.max(xmax, s[0]!, s[2]!); ymax = Math.max(ymax, s[1]!, s[3]!); }
  for (const tt of T) if (tt.t[5].trim()) { xmax = Math.max(xmax, tt.x + (tt.t[3] === 0 ? tt.t[4] : 0)); ymax = Math.max(ymax, tt.y); }
  for (const e2 of extraTexts) { xmax = Math.max(xmax, e2.x + helvEm(e2.s) * e2.h * 1.35); ymax = Math.max(ymax, e2.y); }
  // our title strip starts at x = 328 (the client's at 341): fit the drawing to the space left of it
  const fit = Math.min(1, (326 - 10) / Math.max(1, xmax - 10), (287 - 10) / Math.max(1, ymax - 10));
  const X = (v: number) => 10 + (v - 10) * fit, Y = X;
  for (const s of S) c.line(X(s[0]!), Y(s[1]!), X(s[2]!), Y(s[3]!), `LW-${(D.w[s[4]!]! * fit).toFixed(2)}`);
  // table header bars: the client's black header rows hide their own title text in the PDF; drawn light grey so it reads
  const isHeaderBar = (p: [number, number][][]) => { const pts = p.flat(), xs = pts.map(q => q[0]), ys = pts.map(q => q[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    return x1 - x0 > 20 && y1 - y0 > 3 && y1 - y0 < 12 && D.t.some(t => t[0] > x0 && t[0] < x1 && t[1] > y0 && t[1] < y1 + 0.5); };
  for (const f of F) fillPolys(c, f.p.map(pp => pp.map(([x, y]) => [X(x), Y(y)] as [number, number])), f.g > 0.85 || (f.g === 0 && isHeaderBar(f.p)) ? "FILL-LIGHT" : f.g ? "FILL-GREY" : "LW-0.10");

  // ---- recomputed texts
  const el = elementOf(sheet), bars = (r.bars as Bar[]).filter(b => b.element === el);
  const esRows = ((ES_TANKS["45KL"].rows as any)[el] ?? []) as any[];
  const esCount = (m: string) => sum(esRows.filter(rw => rw[0] === m).map(rw => rw[4]));
  const qty = (b: Bar) => b.count * (b.n || 1), kg = (b: Bar) => (b.dia * b.dia / 162) * (b.length / 1000) * qty(b);
  const nth = (m: string, k: number) => bars.filter(b => b.mark === m)[k];
  const esNth = (m: string, k: number) => esRows.filter(rw => rw[0] === m)[k];
  const asClient = (b: Bar | undefined, e: any) => !!b && !!e && e[5] === b.length && e[4] === qty(b) && e[1] === b.dia;
  const allClient = bars.length === esRows.length && esRows.every((e, k) => asClient(bars[k], e));
  const sizeRatio = el === "PW-02" ? ((L - ref.L) + ref.L) / ref.L * (H / ref.H) : el === "PW-01" ? ((W + 250) / (ref.W + 250)) * (H / ref.H) : el === "SS-02" ? ((L + 250) * (W + 250)) / ((ref.L + 250) * (ref.W + 250)) : 1;
  const sameSize = delta.L === 0 && delta.W === 0 && delta.H === 0;
  const val = (t: BigText): string => {
    const orig = t[5], k = t[6];
    if (!k) { const v = vals.get(t); return v === undefined ? orig : String(Math.round(v)); }
    const [kind, a, b2, d2] = k.split(":");
    if (kind === "lab") { const bs = bars.filter(b => b.mark === a), e = esCount(a!); if (!bs.length || !e) return orig; const nn = Math.max(1, Math.round((Number(b2) * sum(bs.map(qty))) / e)); return orig.replace(/^-\(\d+\)/, `-(${nn})`).replace(/-T\d+/, `-T${bs[0]!.dia || d2}`); }
    if (kind === "tab") {
      const [m, kk] = a!.split("#"), b = nth(m!, Number(kk)), e = esNth(m!, Number(kk)); if (!b) return orig; if (asClient(b, e)) return orig;
      const dims = (b.dims ?? {}) as Record<string, number>;
      switch (b2) {
        case "dia": return `${b.dia} mm`; case "shape": return b.shape.replace(/^Shape /, "Rebar Shape "); case "len": return `${b.length} mm`;
        case "tot": return `${b.length * qty(b)} mm`; case "qty": return String(qty(b)); case "wt": return `${kg(b).toFixed(2)} kg`;
        default: return `${Math.round(dims[b2!] ?? 0)} mm`;
      }
    }
    if (kind === "tot") { if (allClient) return orig; return a === "tot" ? `${sum(bars.map(b => b.length * qty(b)))} mm` : a === "qty" ? String(sum(bars.map(qty))) : `${sum(bars.map(kg)).toFixed(2)} kg`; }
    if (kind === "sum") { if (allClient) return orig; const sel = a === "all" ? bars : bars.filter(b => String(b.dia) === a); return b2 === "tot" ? `${sum(sel.map(b => b.length * qty(b)))} mm` : `${sum(sel.map(kg)).toFixed(2)} kg`; }
    if (sameSize) return orig;
    if (kind === "vol" || kind === "wt") {
      const vt = D.t.find(u => u[6] === "wt"), w0 = vt ? Number(vt[5].replace(/[^\d.]/g, "")) : 0, w1 = w0 * sizeRatio;
      return kind === "vol" ? `${(w1 / 2500).toFixed(2)} m³` : `${w1.toFixed(2)} kg`;
    }
    if (kind === "proj") return String(Math.round(Number(orig) * (L / ref.L)));
    return orig;
  };
  for (const tt of T) {
    const t = tt.t, out = val(t), Fs = t[2], w = t[4], rot = t[3];
    const f = Math.min(Fs, (1.15 * w) / Math.max(0.1, helvEm(t[5]))) * fit, nw = helvEm(out) * f, h = f / 1.35;
    const changed = out !== t[5];
    if (rot === 0) { const cx = tt.x + w / 2; c.text(X(changed ? cx - nw / 2 / fit : tt.x), Y(tt.y) - h, h, out, "REG"); }
    else { const cy = tt.y - w / 2; c.text(X(tt.x), Y(changed ? cy + nw / 2 / fit : tt.y), h, out, "REG@90"); }
  }
  for (const e2 of extraTexts) c.text(X(e2.x), Y(e2.y) - e2.h * fit, e2.h * fit, e2.s, "REG");
}
