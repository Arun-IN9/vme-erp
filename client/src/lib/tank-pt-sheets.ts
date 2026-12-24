// Generated production sheets for PT water tanks, drawn to the client's 25 KL production set
// (VME Precast / ES Structural Consultant, job ESP22077: ES-PL-01, PW-01(M/R), PW-02(M/R), SS-02(M/R), ES-PL-02).
//
// 15 KL, 21 KL and 25 KL are one "typical" family (same 2500 width, same detailing; only length and height change),
// so every dimension below is a rule of L, W, H, wall / base / roof thickness fitted on the 25 KL sheets
// (3500 × 2500 × 3000, walls 125 / 150, base 175, roof 150). At that size every chain reproduces the client's numbers.
//   long wall PW-02/04  = L long (sits between the short walls), wallT thick (125)
//   short wall PW-01/03 = W + 2·wallT long (2750), SHORT_T thick (150)
//   panel height        = H + baseT (3175): the wall foot is at the bottom of the CIS base edge band
//   cover slab SS-02    = (L + 2·SHORT_T) × (W + 2·wallT) = 3800 × 2750
//   CIS base slab       = cover outline + 2·baseProj (4100 × 3050): baseT (175) at the wall band, baseT − 50 (125) inside,
//                         the band steps down 50 under the walls (band = proj + wall + 150, then a 50 slope)
// Bar labels: the client labels per face / per zone (e.g. PW-02 "B -(9) -T8" on each face = 18 in the BBS). Every label is
// the client's 25 KL label scaled by (this tank's BBS count ÷ ES 25 KL count) — identical at 25 KL, proportional otherwise.
// Emits only line / text primitives (same as tank-wall-mould.ts), so the screen preview, PDF and DXF are identical.

import type { Run, Bar } from "./engine.ts";
import { ES_TANKS } from "./products/tank-es-schedules.ts";
import { SHAPES } from "./shapes.ts";
import { ESPL02_W, ESPL02_S, ESPL02_F, ESPL02_T } from "./tank-pt-espl02-data.ts";
import { isPt30Family } from "./products/tank.ts";
import { SS01M, SS01R } from "./tank-pt-ss01-data.ts";
import { ptBig, type PtBigSheet } from "./tank-pt-big.ts";
import { kit, type Kit, type LineFn, type TextFn, normaliseOpenings, drawOpeningsElevation, openingTable, openingOutline, trimmerBars, openingSize, openingArea } from "./tank-wall-mould.ts";

export const SHORT_T = 150;          // short wall thickness on the 25 KL sheets
const STEP = 50;                     // base band step under the walls
const PT30_RECESS = 50, PT30_RECESS_D = 5;   // v30 grout key: the last 50 of each joint face recessed 5 (client RECESS / NOTCH DETAIL)
const CORBEL_P = 125, CORBEL_FLAT = 150, CORBEL_CH = 50, CORBEL_H = CORBEL_FLAT + CORBEL_CH; // corbel 150 + 50 chamfer = 200 at the face
const SLEEVE_W = 200, SLEEVE_P = 250, SLEEVE_TOP = 150, SLEEVE_H = 250, SLEEVE_HOLE = 250;   // block 150 + 250 below the top; 40Ø hole 250 down
const DUCT_FIRST = 300, DUCT_PITCH = 400, DUCT_FOOT = 475;
const UBAR_PROJ = 500, UBAR_ZONE = 775;
const N4_TOP = 264, N4_BOT = 436, N4_H = 75;
const DENSITY = 2500;
const r5 = (v: number) => Math.round(v / 5) * 5;
const sum = (a: number[]) => a.reduce((s, v) => s + v, 0);

export type PtPiece = "LAYOUT" | "LONG" | "SHORT" | "COVER" | "BASE" | "BIG";   // BIG: above 30 KL, the client's 45 / 50 KL sheets

/** Geometry of the whole tank on the client's 25 KL rules. */
export function ptGeometry(r: Run) {
  const i = r.inputs as Record<string, any>;
  const L = Number(i.length) || 3500, W = Number(i.width) || 2500, H = Number(i.height) || 3000;
  // v30: the client's 30 KL set (rev 0): 125 short walls, cover L + 250, precast base SS-01, its own chain values
  const v30 = isPt30Family(i);
  const T = Number(i.wallT) || 125, ST = v30 ? T : Math.max(T, SHORT_T);
  const baseT = v30 ? 150 : Number(i.baseT) || 175, roofT = Number(i.roofT) || 150, proj = Number(i.baseProj) || 150;   // v30: precast SS-01 150
  // v30: the walls stand on the precast SS-01 (150 slab, 200 at its edge band) — client 30 KL panels are H + 175 (3175)
  const hp = v30 ? H + baseT + 25 : H + baseT;
  const shortLen = W + 2 * T, coverL = L + 2 * ST, coverW = W + 2 * T;
  const baseL = coverL + 2 * proj, baseW = coverW + 2 * proj;
  const bandS = proj + T + 150, bandL = proj + ST + 150;           // 425 across, 450 (+50 slope = 500) along
  const inner = v30 ? baseT : Math.max(100, baseT - STEP);             // 30 KL precast SS-01: 150 inside, 200 at the edge band
  // duct levels from the panel top: 300, then @400, last one ≥ 475 above the foot (25 KL: 7 rows)
  const ducts: number[] = [];
  for (let y = DUCT_FIRST; y <= hp - DUCT_FOOT + 0.5; y += DUCT_PITCH) ducts.push(y);
  // manholes: SS-01 lids from the run (PT lid = opening), in cover-slab coordinates (origin = outer corner, y from the front edge)
  const ox = -ST, oy = -T;
  const manholes = r.boxes.filter(b => b.group === "SS-01" && b.layer === "concrete").map(b => ({ x: b.x - ox, y: b.y - oy, w: b.w, d: b.d }));
  const coverHoles = normaliseOpenings(holesFor(r, "SS-02"), coverL, coverW);
  return { v30, L, W, H, T, ST, baseT, roofT, proj, hp, shortLen, coverL, coverW, baseL, baseW, bandS, bandL, inner, ducts, manholes, coverHoles };
}
export type PtGeo = ReturnType<typeof ptGeometry>;

/** True when the long wall needs no centre column (≤ 4 m panel) — the 15 / 21 / 25 KL family and custom sizes like them. */
export const isTypical25Family = (r: Run) => (Number((r.inputs as any).length) || 0) <= 4000;

function holesFor(r: Run, mark: string): any[] {
  const fromRun = (r as any)?.holesByGroup?.[mark];
  if (Array.isArray(fromRun) && fromRun.length) return fromRun;
  try {
    const raw = (r.inputs as any)?.tankHolesConfig;
    const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
    const v = parsed?.[mark];
    return Array.isArray(v) ? v : Array.isArray(v?.holes) ? v.holes : [];
  } catch { return []; }
}

/** Duct-level chain down the panel: 300, 400 … then the rest (long wall: 475) or split rest + band (short wall: 300, 175). */
function ductChain(g: PtGeo, splitBand: boolean) {
  const p = [0, ...g.ducts], gaps = p.slice(1).map((v, i) => Math.round(v - p[i]!));
  const rest = g.hp - g.ducts[g.ducts.length - 1]!;
  const band = g.hp - g.H;                                                  // wall foot band: baseT (25 KL) / 175 (30 KL)
  return splitBand ? [...gaps, rest - band, band] : [...gaps, rest];
}

/** Panel rules for one wall (long = PW-02/04, short = PW-01/03). */
export const PT30_RETURN = 170;       // v30: short-wall returns projecting past its inner face; the long wall sits between them
export const PT30_JOINT = 20;         // v30: the client labels the long wall 3700 = 3660 + 2 × 20 joint
export function ptWall(g: PtGeo, mark: string, r: Run) {
  const long = mark === "PW-02" || mark === "PW-04", v30 = g.v30;
  const len = long ? (v30 ? g.L - 2 * PT30_RETURN : g.L) : g.shortLen, t = long ? g.T : g.ST, h = g.hp;
  // N1 / N4 lifting points from the left / right end. v30 copies the client's 30 KL values: 645 / 1145 (off-centre, as drawn)
  const lift = long ? (v30 ? 645 : r5(g.L * 0.2271)) : 570;                 // 25 KL: 795 / 570 from the ends
  const liftR = long && v30 ? 1145 : lift;
  const sleeveAt = long ? (v30 ? 645 : lift) : 0;                         // erection sleeves (30 KL: ER.SLEEVE 645 / 2370 / 645)
  // corbel: v30 long wall drawn 330 in from the ends (client ticks) but labelled 350 / 3000 / 350 as on the client sheet
  const corbel = long ? (v30 ? [330, len - 660, 330] : [480, len - 960, 480]) : [(len - (g.W - 1000)) / 2, g.W - 1000, (len - (g.W - 1000)) / 2];
  const corbelLabels = long && v30 ? ["350", String(Math.round(len - 660)), "350"] : undefined;
  const ductEnd = long ? (v30 ? 0 : 15) : g.T / 2;                          // PW-02 duct runs 15 from the ends (30 KL: full length); PW-01 duct ends at 63
  const ubar = (() => {
    const m = 100, gp = 50, avail = len - 2 * m - 4 * gp;
    if (!long) { const a = Math.round(avail / 3); return [m, gp, a, gp, avail - 2 * a, gp, a, gp, m]; } // 25 KL: 783 / 784 / 783 (labelled 783)
    if (v30 && avail - 2 * 880 >= 300) return [m, gp, 880, gp, avail - 1760, gp, 880, gp, m];          // client 30 KL: 880 / 1500 / 880
    const gg = Math.floor(avail / 30) * 10; return [m, gp, gg, gp, avail - 2 * gg, gp, gg, gp, m];      // 25 KL: 1030 / 1040 / 1030
  })();
  const ubarLabels = ubar.map((v, i) => (!long && (i === 2 || i === 4 || i === 6) ? String(Math.round((len - 400) / 3)) : String(v)));
  const n5 = long ? 50 : 175;
  const legs = long ? [95, 60] : [105, 40];                                 // U-bar legs: lower leg above the foot, then spacing
  const legX = long || v30 ? [45, 35, 45] : [70, 35, 45];                  // client section 1: inner face → bar 1 → bar 2 → outer face
  const n4Mid = (h - N4_TOP - N4_BOT - 3 * N4_H) / 2;
  const n4 = [N4_TOP, N4_H, n4Mid, N4_H, n4Mid, N4_H, N4_BOT];             // 25 KL: 264 / 75 / 1125 / 75 / 1125 / 75 / 436
  const openings = normaliseOpenings(holesFor(r, mark), len, h);
  const sleeves = long ? [sleeveAt, len - sleeveAt] : [];
  const lifts = [lift, len - liftR];
  const cLen = sum(corbel) - corbel[0]! - corbel[2]!;
  const solid = len * t * h + cLen * CORBEL_P * (CORBEL_FLAT + CORBEL_CH / 2) + sleeves.length * SLEEVE_W * (SLEEVE_P - CORBEL_P) * (SLEEVE_TOP + SLEEVE_H)
    + (!long && v30 ? 2 * g.T * PT30_RETURN * h : 0);                      // v30 short wall: the two returns
  const volume = (solid - openings.reduce((a, o) => a + openingArea(o) * t, 0)) / 1e9;
  const nDuct = g.ducts.length;
  const inserts: [string, string, string][] = [["N1", "RR-SA-2.5-150", "2"], ["N2", "30 Dia Duct", String(long ? nDuct : 2 * nDuct)], ["N4", "RR-SA-1.4-160", "4"]];
  return { mark, long, v30, len, t, h, lift, liftR, lifts, corbel, corbelLabels, ductEnd, ubar, ubarLabels, n5, legs, legX, n4, openings, sleeves, volume, weight: volume * DENSITY, inserts, scale: 30 };
}
export type PtWall = ReturnType<typeof ptWall>;

// ---------------------------------------------------------------- shared drawing helpers
type Ctx = { line: LineFn; text: TextFn };
const K = (c: Ctx, scale: number) => kit({ scale }, c.line, c.text, scale);
const FS = 2.6;

/** ES 25 KL counts per element / mark — the base for scaling the client's per-face / per-zone labels. */
const ES25: Record<string, Record<string, number>> = Object.fromEntries(
  Object.entries(ES_TANKS["25KL"].rows).map(([el, rows]) => [el, Object.fromEntries((rows as any[]).map(rw => [rw[0], rw[4]]))]));
const barsOf = (r: Run, el: string) => (r.bars as Bar[]).filter(b => b.element === el);
const pick = (bars: Bar[], mark: string) => bars.find(b => b.mark === mark);
/** "-(n) -Td" for a client label: client 25 KL count × (BBS count ÷ ES 25 KL count).
 *  v30 (30 KL family): the client's 30 KL label × (BBS count ÷ ES 30 KL count), with the 30 KL mark names (V30_LABELS). */
function lab(r: Run, el: string, mark: string, clientN: number, esEl = el, n30Client?: number) {
  if (isPt30Family(r.inputs as any)) {
    const [m30, n30] = n30Client !== undefined ? [mark, n30Client] : v30Label(esEl, mark, clientN), bs = barsOf(r, el).filter(b => b.mark === m30), es = ES30[esEl]?.[m30];
    const cnt = sum(bs.map(b => b.count));
    const n = bs.length && es ? Math.max(1, Math.round((n30 * cnt) / es)) : bs.length ? cnt : n30;
    const dia = bs[0]?.dia ?? (ES_TANKS["30KL"].rows as any)[esEl]?.find((x: any) => x[0] === m30)?.[1] ?? 8;
    return `-(${n}) -T${dia}`;
  }
  const b = pick(barsOf(r, el), mark), es = ES25[esEl]?.[mark];
  const n = b && es ? Math.max(1, Math.round((clientN * b.count) / es)) : b ? b.count : clientN;
  const dia = b?.dia ?? (ES_TANKS["25KL"].rows as any)[esEl]?.find((x: any) => x[0] === mark)?.[1] ?? 8;
  return `-(${n}) -T${dia}`;
}
/** ES 30 KL counts per element / mark (marks listed twice in the schedule, e.g. E2 / F2 / B1 / D, are summed). */
const ES30: Record<string, Record<string, number>> = Object.fromEntries(
  Object.entries(ES_TANKS["30KL"].rows).map(([el, rows]) => [el, (rows as any[]).reduce((m: Record<string, number>, rw) => ((m[rw[0]] = (m[rw[0]] ?? 0) + rw[4]), m), {})]));
/** 30 KL client sheets: the 25 KL label (element | mark | 25 KL count) → 30 KL mark and the count the 30 KL sheet prints.
 *  PW-01: the 30 KL schedule adds D (3095, in the returns), so the 25 KL D … D4 are D1 … D5 there. Unlisted labels keep
 *  their mark and scale the 25 KL count by (ES 30 ÷ ES 25). */
const V30_LABELS: Record<string, [string, number]> = {
  "PW-01|D|14": ["D1", 14], "PW-01|D3|2": ["D4", 2], "PW-01|D4|2": ["D5", 2], "PW-01|D|3": ["D", 3],
};
function v30Label(esEl: string, mark: string, n25: number): [string, number] {
  const hit = V30_LABELS[`${esEl}|${mark}|${n25}`];
  if (hit) return hit;
  const e25 = ES25[esEl]?.[mark], e30 = ES30[esEl]?.[mark];
  return [mark, e25 && e30 ? Math.max(1, Math.round((n25 * e30) / e25)) : n25];
}
/** Bubble mark for a client label (30 KL mark names on the v30 sheets). */
const mk = (r: Run, esEl: string, mark: string, n25: number) => (isPt30Family(r.inputs as any) ? v30Label(esEl, mark, n25)[0] : mark);
/** Tick rail with a mark bubble: "B -(9) -T8" as on the client's (R) sheets. Bubble at the end (or start), spacing note over the rail. */
function rail(k: Kit, c: Ctx, x: number, y: number, len: number, ticks: number, mark: string, label: string, vertical = false, note?: string, o: { atStart?: boolean; noteRight?: boolean; both?: string } = {}) {
  const n = Math.max(2, Math.min(ticks, 30));
  if (!vertical) {
    c.line(x, y, x + len, y, "DIMS");
    for (let j = 0; j < n; j++) { const xx = x + (len * j) / (n - 1); c.line(xx - 0.7, y + 0.9, xx + 0.7, y - 0.9, "DIMS"); }
    if (o.atStart) { k.bubble(x - 3.4, y, mark, 2.2); k.tx(x - 6.4, y + 1, 2, label, "r"); } else { k.bubble(x + len + 3.4, y, mark, 2.2); k.tx(x + len + 6.4, y + 1, 2, label); }
    if (o.both) { k.bubble(x - 3.4, y, mark, 2.2); k.tx(x - 6.4, y + 1, 2, o.both, "r"); }
    if (note) k.tx(x + len / 2, y - 2.2, 2, note, "c");
  } else {
    c.line(x, y, x, y + len, "DIMS");
    for (let j = 0; j < n; j++) { const yy = y + (len * j) / (n - 1); c.line(x - 0.9, yy - 0.7, x + 0.9, yy + 0.7, "DIMS"); }
    const by = o.atStart ? y - 3.4 : y + len + 3.4;
    k.bubble(x, by, mark, 2.2); k.tx(x + 3, by + 1, 2, label);
    if (note) { if (o.noteRight) k.tx(x + 2.4, y + len / 2, 2, note); else k.tx(x - 2.4, y + len / 2, 2, note, "r"); }
  }
}
/** Mark bubble + label with a leader to (toX, toY); leader leaves the bubble on the target's side, label on the far side. */
function call(k: Kit, c: Ctx, x: number, y: number, mark: string, label: string, toX: number, toY: number) {
  const left = toX < x, r = 2.2;
  c.line(left ? x - r : x + r, y, toX, toY, "DIMS"); k.bubble(x, y, mark, r);
  if (left) k.tx(x + r + 0.8, y + 1, 2.2, label); else k.tx(x - r - 0.8, y + 1, 2.2, label, "r");
}
/** Leader note without a bubble (e.g. "30Ø Duct", "T8 @150 mm"). */
function note(k: Kit, c: Ctx, x: number, y: number, s: string, toX: number, toY: number, right = false) {
  c.line(right ? x - 0.6 : x + k.tw(s, 2.2) + 0.6, y - 0.8, toX, toY, "DIMS"); k.tx(x, y, 2.2, s);
}
function barTable(k: Kit, x: number, y: number, title: string, bars: Bar[], max = 18) {
  if (!bars.length) return;
  const rows = bars.slice(0, max).map(b => [b.mark, `T${b.dia}`, String(b.count), String(b.shape).replace(/^Rebar /, "").slice(0, 12), String(Math.round(b.length))]);
  k.table(x, y, title, ["Mark", "Dia", "No.", "Shape", "Cut L"], [11, 9, 11, 22, 13], rows);
}
function weightTable(k: Kit, x: number, y: number, mark: string, vol: number) {
  k.table(x, y, `Weigth Schdule For ${mark}`, ["Dwg,No", "Volume", "Weight"], [22, 22, 22], [[mark, `${vol.toFixed(2)} m³`, `${(vol * DENSITY).toFixed(0)} kg`]]);
}
function insertTable(k: Kit, x: number, y: number, mark: string, rows: [string, string, string][]) {
  k.table(x, y, `Insert Schedule For ${mark}`, ["Ref,No", "Type", "Count"], [16, 30, 16], rows);
}
function typicalTable(k: Kit, x: number, y: number, mark: string, marks: string[]) {
  k.table(x, y, `Typical Schedule For ${mark}`, ["Dwg,No", "Mark", "Count"], [20, 26, 16], [...marks.map(m => [mark, m, "1"]), ["", "", String(marks.length)]]);
}
/** Rebar shape legend (Rebar Shape / Shape Image) as on PW-02(R), sketches from shapes.ts. */
function shapeLegend(k: Kit, c: Ctx, x: number, y: number, codes: string[]) {
  const rowH = 16, w1 = 20, w2 = 36;
  k.rect(x, y, w1 + w2, 6 + rowH * codes.length, "SHEET"); c.line(x + w1, y, x + w1, y + 6 + rowH * codes.length, "SHEET");
  k.tx(x + w1 / 2, y + 4.4, 2, "Rebar Shape", "c"); k.tx(x + w1 + w2 / 2, y + 4.4, 2, "Shape Image", "c"); c.line(x, y + 6, x + w1 + w2, y + 6, "SHEET");
  codes.forEach((code, i) => {
    const y0 = y + 6 + rowH * i, sh = (SHAPES as any)[code];
    if (i) c.line(x, y0, x + w1 + w2, y0, "SHEET");
    k.tx(x + w1 / 2, y0 + rowH / 2 + 1, 2, code.replace("Shape 10", "Rebar shape_10"), "c");
    if (!sh) return;
    const sx = (p: number) => x + w1 + 4 + (p / 100) * (w2 - 8), sy = (p: number) => y0 + 2.5 + (p / 60) * (rowH - 5);
    const pts = sh.sketch.pts as [number, number][];
    pts.slice(1).forEach((p, j) => c.line(sx(pts[j]![0]), sy(pts[j]![1]), sx(p[0]), sy(p[1]), "CONCRETE-THIN"));
    (sh.sketch.labels as [string, number, number][]).forEach(([d, lx, ly]) => k.tx(sx(lx), sy(ly) + 0.8, 1.7, d, "c"));
  });
}

// ---------------------------------------------------------------- ES-PL-01 tank layout
export function ptLayout(r: Run, c: Ctx) {
  const g = ptGeometry(r), { L, W, T, ST, proj } = g;
  const k = K(c, 40), s = k.k;
  // ---- WALL LAYOUT (plan) — origin = outer corner of the walls
  const px = 70, py = 53;
  const X = (m: number) => px + m * s, Y = (m: number) => py + m * s;
  k.rect(X(-proj), Y(-proj), g.baseL * s, g.baseW * s, "CONCRETE");                       // CIS base outline
  const RT = g.v30 ? PT30_RETURN : 0, LL = L - 2 * RT;                                     // v30: long walls between the short-wall returns
  if (RT) [[0, 1], [ST + L, -1]].forEach(([x0, d]) => {                                    // short walls with their returns (C in plan)
    const xi = x0! + (d! > 0 ? ST : 0), xr = xi + d! * RT;
    k.poly([[X(x0!), Y(0)], [X(x0! + ST), Y(0)], [X(x0! + ST), Y(g.coverW)], [X(x0!), Y(g.coverW)], [X(x0!), Y(0)]]);
    [[0, T], [T + W, g.coverW]].forEach(([a, b]) => k.poly([[X(xi), Y(a!)], [X(xr), Y(a!)], [X(xr), Y(b!)], [X(xi), Y(b!)]]));
  });
  else { k.rect(X(0), Y(0), ST * s, g.coverW * s); k.rect(X(ST + L), Y(0), ST * s, g.coverW * s); }  // short walls PW-01 / PW-03
  k.rect(X(ST + RT), Y(0), LL * s, T * s); k.rect(X(ST + RT), Y(T + W), LL * s, T * s);    // long walls PW-02 / PW-04
  // ducts along the long walls, N1 lifting inserts on every wall
  [T / 2, T + W + T / 2].forEach(y => { k.dashed(X(ST - g.ST + 15), Y(y) - 0.25, X(ST + L + g.ST - 15), Y(y) - 0.25, "CONCRETE", 1); k.dashed(X(ST - g.ST + 15), Y(y) + 0.25, X(ST + L + g.ST - 15), Y(y) + 0.25, "CONCRETE", 1); });
  const lw = r5(L * 0.2271), lwx = g.v30 ? [ST + RT + 645, ST + RT + LL - 1145] : [ST + lw, ST + L - lw];
  lwx.forEach(x => [T / 2, T + W + T / 2].forEach(y => k.rect(X(x) - 0.4, Y(y) - 0.3, 0.8, 0.6)));
  [570, g.shortLen - 570].forEach(y => [ST / 2, ST + L + ST / 2].forEach(x => k.rect(X(x) - 0.3, Y(y) - 0.4, 0.6, 0.8)));
  k.tx(X(ST + L / 2) + 4, Y(T) + 7, FS, "PW-02"); c.line(X(ST + L / 2) + 3.6, Y(T) + 5, X(ST + L / 2) + 1, Y(T) + 0.4, "DIMS");
  k.tx(X(ST + L / 2) + 1, Y(T + W) - 3, FS, "PW-04"); c.line(X(ST + L / 2) + 1, Y(T + W) - 2.4, X(ST + L / 2) + 3, Y(T + W) + 0.4, "DIMS");
  k.tx(X(ST) + 2.5, Y(g.coverW / 2), FS, "PW-01"); k.tx(X(ST + L) - 2.5, Y(g.coverW / 2), FS, "PW-03", "r");
  k.tx(X(ST + L * 0.3), Y(T) + 9, FS, "3");                                                // detail reference (base slab CIS details)
  // clear dimensions inside the tank
  k.hchain(X(ST), Y(T + W * 0.62), [L]); k.vchain(X(ST + L * 0.4), Y(T), [W], { right: true });
  // grids A / D on the short-wall lines (A–D = L + T), 1 / 2 on the long-wall centrelines
  const gA = ST - T / 2, gD = ST + L + T / 2, g1 = T / 2, g2 = T + W + T / 2;
  [[gA, "A"], [gD, "D"]].forEach(([m, l]) => { c.line(X(m as number), Y(-proj) - 30, X(m as number), Y(g.baseW - proj) + 6, "GRID"); k.bubble(X(m as number), Y(-proj) - 33.5, l as string, 3.2); });
  [[g1, "1"], [g2, "2"]].forEach(([m, l]) => { c.line(X(-proj) - 36, Y(m as number), X(g.baseL - proj) + 6, Y(m as number), "GRID"); k.bubble(X(g.baseL - proj) + 9.5, Y(m as number), l as string, 3.2); });
  const edgeA = proj + gA, edgeD = g.baseL - proj - gD;                                   // 25 KL: 238 / 238
  k.hchain(X(gA), Y(-proj) - 24, [gD - gA]);
  k.hchain(X(-proj), Y(-proj) - 18, [edgeA, gD - gA, edgeD]);
  if (g.v30) {
    // client 30 KL: outer row moves up one, and a row from grid A: 63 / 170 / 3660 / 170 / 62 (to the returns and long walls)
    k.hchain(X(-proj), Y(-proj) - 12, [proj, ST, L, ST, proj]);
    k.hchain(X(gA), Y(-proj) - 6, [ST - gA, RT, LL, RT, gD - (ST + L)], { labels: [String(Math.ceil(ST - gA)), String(RT), String(LL), String(RT), String(Math.floor(gD - ST - L))] });
  } else {
    k.hchain(X(0), Y(-proj) - 12, [ST, L, ST]);
    k.hchain(X(-proj), Y(-proj) - 6, [proj, ST, L, ST, proj]);
  }
  const edge1 = proj + g1, edge2 = g.baseW - proj - g2;                                   // 25 KL: 213 / 213
  k.vchain(X(-proj) - 31, Y(g1), [g2 - g1]);
  k.vchain(X(-proj) - 23.5, Y(-proj), [edge1, g2 - g1, edge2]);
  k.vchain(X(-proj) - 16, Y(0), [T, W, T]);
  k.vchain(X(-proj) - 8.5, Y(-proj), [proj, T, W, T, proj]);
  // section markers (1: long section looking at PW-02, 2: short section)
  k.cut(X(-proj) - 3, Y(g.baseW - proj) + 6, "1", "down"); c.line(X(ST + L * 0.72), Y(-proj) - 2, X(ST + L * 0.72), Y(-proj) - 6, "SHEET");
  k.cut(X(g.baseL - proj) + 4, Y(g.baseW - proj) + 8, "2", "left"); c.line(X(g.baseL - proj) + 1, Y(g2), X(g.baseL - proj) + 5, Y(g2), "SHEET");
  k.title(X(0), Y(g.baseW - proj) + 16, "A", "WALL LAYOUT", "1 : 40");

  // ---- SECTION 2 (short, through the tank) at 1:40 — z measured down from the cover top
  const sx = 218, sy = 50, Z = (m: number) => sy + m * s, SX = (m: number) => sx + m * s;
  // v30 (client 30 KL): the walls stand in the precast SS-01 edge pockets, 25 above its underside; base 200 at the edge band,
  // 150 inside → clear height H, overall roofT + hp + 25, last duct → base underside split 300 / 200
  const wallTop = g.roofT, foot = g.roofT + g.hp, baseTop = g.v30 ? foot - 175 : foot - g.baseT, under = g.v30 ? 25 : 0;
  const dChain = g.v30 ? (() => { const d = ductChain(g, false), last = d.pop()! + under; return [...d, last - 200, 200]; })() : ductChain(g, true);
  sectionCut(k, c, SX, Z, g.coverW, T, T, g.W, g.bandS, wallTop, foot, baseTop, g, true, under);
  [[g1, "2"], [g2, "1"]].forEach(([m, l]) => { c.line(SX(m as number), Z(0) - 18, SX(m as number), Z(foot) + 12, "GRID"); k.bubble(SX(m as number), Z(0) - 21.5, l as string, 3.2); });
  k.hchain(SX(0), Z(0) - 12, [g1, g2 - g1, g.coverW - g2], { labels: [String(Math.round(g1)), String(g2 - g1), String(Math.round(g.coverW - g2))] });
  k.hchain(SX(0), Z(0) - 6, [T, W, T]);
  if (g.v30) k.hchain(SX(-proj), Z(foot + under) + 6, [g.bandS + STEP, g.baseW - 2 * (g.bandS + STEP), g.bandS + STEP]);   // 475 / 2100 / 475
  else k.hchain(SX(-proj), Z(foot) + 6, [g.bandS, STEP, g.coverW + 2 * proj - 2 * g.bandS - 2 * STEP, STEP, g.bandS]);
  k.vchain(SX(-proj) - 14, Z(0), [g.roofT + g.hp + under]); k.vchain(SX(T) + 10, Z(wallTop), [g.v30 ? baseTop - wallTop : g.hp]);
  k.vchain(SX(-proj) - 6, Z(baseTop), [g.inner, STEP]);
  k.vchain(SX(g.coverW / 2) + 2, Z(baseTop), [g.inner], { right: true });
  k.vchain(SX(g.coverW + proj) + 8, Z(0), [g.roofT, ...dChain], { right: true });
  if (g.v30) {
    // leaders as on the client: RECESS (the wall pocket in SS-01) and 30Ø Duct
    const rx0 = SX(T / 2), ry0 = Z(foot - 60); c.line(rx0, ry0, SX(-proj) - 4, Z(foot + under) + 15, "DIMS"); c.line(SX(-proj) - 4, Z(foot + under) + 15, SX(-proj) - 9, Z(foot + under) + 15, "DIMS");
    k.tx(SX(-proj) - 10, Z(foot + under) + 15.8, FS, "RECESS", "r");
    const dz = g.ducts[Math.min(4, g.ducts.length - 1)]!; c.line(SX(T / 2), Z(wallTop + dz), SX(-proj) - 4, Z(wallTop + dz) - 12, "DIMS"); c.line(SX(-proj) - 4, Z(wallTop + dz) - 12, SX(-proj) - 9, Z(wallTop + dz) - 12, "DIMS");
    k.tx(SX(-proj) - 10, Z(wallTop + dz) - 11.2, FS, "30Ø Duct", "r");
  }
  // corbel dims (150 / 50 / 125) at the right-hand corbel
  k.vchain(SX(T + W - CORBEL_P) - 4, Z(wallTop), [CORBEL_FLAT, CORBEL_CH]); k.hchain(SX(T + W - CORBEL_P), Z(wallTop + CORBEL_H) + 5, [CORBEL_P]);
  k.title(SX(0), Z(foot) + 20, "2", "SECTION", "1 : 40");

  // ---- SECTION 1 (long, looking at PW-02) at 1:40
  const ax = 52, ay = 175, AZ = (m: number) => ay + m * s, AX = (m: number) => ax + m * s;
  sectionCut(k, c, AX, AZ, g.coverL, ST, ST, L, g.bandL, wallTop, foot, baseTop, g, false, under);
  if (RT) [ST, ST + L - RT].forEach(x => k.rect(AX(x), AZ(wallTop), RT * s, g.hp * s, "CONCRETE-THIN"));    // returns seen beyond
  g.ducts.forEach(d => { k.dashed(AX(ST), AZ(wallTop + d), AX(ST + L), AZ(wallTop + d), "CONCRETE", 1.6); c.line(AX(0), AZ(wallTop + d), AX(ST), AZ(wallTop + d), "CONCRETE"); c.line(AX(ST + L), AZ(wallTop + d), AX(g.coverL), AZ(wallTop + d), "CONCRETE");
    k.rect(AX(0) - 0.7, AZ(wallTop + d) - 0.7, 0.7, 1.4); k.rect(AX(g.coverL), AZ(wallTop + d) - 0.7, 0.7, 1.4); });
  [[gA, "A"], [gD, "D"]].forEach(([m, l]) => { c.line(AX(m as number), AZ(0) - 18, AX(m as number), AZ(foot) + 12, "GRID"); k.bubble(AX(m as number), AZ(0) - 21.5, l as string, 3.2); });
  k.hchain(AX(gA), AZ(0) - 12, [gD - gA]);
  if (g.v30) {
    // client 30 KL: 125 / 170 / 0 / 3660 / 233 / 62 over the cover, 4549 under the base, clear 4000 × 3000 inside, PT duct note
    k.hchain(AX(0), AZ(0) - 6, [ST, RT, 0, LL, RT + Math.ceil(T / 2), ST - Math.ceil(T / 2)]);
    k.hchain(AX(-proj), AZ(foot + under) + 6, [g.baseL], { labels: [String(g.baseL - 1)] });
    k.hchain(AX(ST), AZ(wallTop) + 14, [L]); k.vchain(AX(ST + L * 0.17), AZ(wallTop), [baseTop - wallTop], { labels: [String(g.H)] });
    const dz = g.ducts[Math.min(1, g.ducts.length - 1)]!, lx = AX(ST + L) - 12, ly = AZ(wallTop + dz);
    c.line(lx, ly, AX(g.coverL + proj) + 22, AZ(wallTop + g.ducts[Math.min(3, g.ducts.length - 1)]!), "DIMS");
    k.tx(AX(g.coverL + proj) + 23, AZ(wallTop + g.ducts[Math.min(3, g.ducts.length - 1)]!) + 0.8, FS, "30mmØ Post Tensioning duct");
  } else {
    k.hchain(AX(0), AZ(0) - 6, [ST, ST, g.coverL - 4 * ST, ST, ST]);
    k.hchain(AX(-proj), AZ(foot) + 6, [g.bandL + STEP, g.baseL - 2 * (g.bandL + STEP), g.bandL + STEP]);
    k.vchain(AX(-proj) - 6, AZ(foot - STEP), [STEP]); k.vchain(AX(g.coverL + proj) + 3, AZ(foot - STEP), [STEP], { right: true });
  }
  k.vchain(AX(-proj) - 14, AZ(wallTop), [g.hp]);
  k.vchain(AX(g.coverL + proj) + 10, AZ(wallTop), dChain, { right: true });
  k.title(AX(0), AZ(foot) + 20, "1", "SECTION", "1 : 40");
}
const gapsFrom = (levels: number[], h: number) => { const p = [0, ...levels, h]; return p.slice(1).map((v, i) => Math.round(v - p[i]!)); };

/** Cut through the tank: cover, two walls (foot at the base band bottom), corbels on the inner faces, CIS base with the 50 step. */
function sectionCut(k: Kit, c: Ctx, SX: (m: number) => number, Z: (m: number) => number, outer: number, t1: number, t2: number, clear: number, band: number, wallTop: number, foot: number, baseTop: number, g: PtGeo, corbels: boolean, under = 0) {
  k.rect(SX(0), Z(0), outer * k.k, g.roofT * k.k);
  k.rect(SX(0), Z(wallTop), t1 * k.k, (foot - wallTop) * k.k); k.rect(SX(t1 + clear), Z(wallTop), t2 * k.k, (foot - wallTop) * k.k);
  if (corbels) {
    k.poly([[SX(t1), Z(wallTop)], [SX(t1 + CORBEL_P), Z(wallTop)], [SX(t1 + CORBEL_P), Z(wallTop + CORBEL_FLAT)], [SX(t1), Z(wallTop + CORBEL_H)]]);
    k.poly([[SX(t1 + clear), Z(wallTop)], [SX(t1 + clear - CORBEL_P), Z(wallTop)], [SX(t1 + clear - CORBEL_P), Z(wallTop + CORBEL_FLAT)], [SX(t1 + clear), Z(wallTop + CORBEL_H)]]);
    g.ducts.forEach(d => { k.circle(SX(t1 / 2), Z(wallTop + d), 0.45); k.circle(SX(t1 + clear + t2 / 2), Z(wallTop + d), 0.45); });
  }
  const p = g.proj, B = outer + 2 * p;
  // base: level top; band full depth (baseT), then a 50 slope up to the thinner inside (baseT − 50)
  k.poly([[SX(-p), Z(baseTop)], [SX(0), Z(baseTop)]]); k.poly([[SX(t1), Z(baseTop)], [SX(t1 + clear), Z(baseTop)]]); k.poly([[SX(outer), Z(baseTop)], [SX(outer + p), Z(baseTop)]]);
  const bb = foot + under;                                                  // base underside (v30: 25 below the wall foot)
  k.poly([[SX(-p), Z(baseTop)], [SX(-p), Z(bb)], [SX(-p + band), Z(bb)], [SX(-p + band + STEP), Z(bb - STEP)], [SX(B - p - band - STEP), Z(bb - STEP)], [SX(B - p - band), Z(bb)], [SX(outer + p), Z(bb)], [SX(outer + p), Z(baseTop)]]);
  if (under) [[0, t1], [outer - t2, outer]].forEach(([a, b2]) => c.line(SX(a!), Z(foot), SX(b2!), Z(foot), "CONCRETE"));   // wall feet in the pockets
  // 30Ø duct + recess at each wall foot
  k.circle(SX(t1 / 2), Z(foot - 40), 0.5); k.circle(SX(t1 + clear + t2 / 2), Z(foot - 40), 0.5);
}

// ---------------------------------------------------------------- wall mould (PW-01 / PW-02 family)
export function ptWallMould(r: Run, mark: string, typical: string[], c: Ctx) {
  const g = ptGeometry(r), w = ptWall(g, mark, r), k = K(c, w.scale), s = k.k, { len, h, t } = w;
  const ex = w.long ? 49 : 52, ey = 66, X = (m: number) => ex + m * s, Y = (m: number) => ey + m * s;
  k.rect(X(0), Y(0), len * s, h * s);
  const cs = w.corbel[0]!, ce = len - w.corbel[2]!;
  // corbel seen on the face (client PW-02(M)): ends at cs / ce from the top down to 200, the 150 flat line and the 200 chamfer
  // line between them; both lines stop at the erection-sleeve blocks
  const blk = w.sleeves.map(x0 => [x0 - SLEEVE_W / 2, x0 + SLEEVE_W / 2] as [number, number]);
  const runH = (z: number, a: number, b: number) => { let u = a; for (const [p, q] of blk.filter(([p, q]) => q > a && p < b).sort((m, n) => m[0] - n[0])) { if (p > u) c.line(X(u), Y(z), X(p), Y(z), "CONCRETE"); u = Math.max(u, q); } if (b > u) c.line(X(u), Y(z), X(b), Y(z), "CONCRETE"); };
  c.line(X(cs), Y(0), X(cs), Y(CORBEL_H), "CONCRETE"); c.line(X(ce), Y(0), X(ce), Y(CORBEL_H), "CONCRETE");
  runH(CORBEL_FLAT, cs, ce); runH(CORBEL_H, cs, ce);
  // erection-sleeve blocks (long wall): 200 wide, 150 → 400 below the top, concrete stipple, 40Ø hole 250 down
  w.sleeves.forEach(x0 => {
    k.rect(X(x0 - SLEEVE_W / 2), Y(SLEEVE_TOP), SLEEVE_W * s, SLEEVE_H * s);
    k.circle(X(x0), Y(SLEEVE_HOLE), 20 * s);
    const dots: [number, number][] = [[0.12, 0.1], [0.62, 0.06], [0.85, 0.3], [0.3, 0.38], [0.72, 0.55], [0.1, 0.62], [0.45, 0.72], [0.88, 0.8], [0.22, 0.9], [0.6, 0.93], [0.36, 0.18], [0.92, 0.12]];
    dots.forEach(([u, v], j) => { const px = X(x0 - SLEEVE_W / 2 + u * SLEEVE_W), py = Y(SLEEVE_TOP + v * SLEEVE_H); if (j % 3 === 2) k.poly([[px, py], [px + 0.35, py + 0.15], [px + 0.1, py + 0.35], [px, py]], "DIMS"); else c.line(px, py, px + 0.12, py + 0.06, "DIMS"); });
  });
  // lifting anchors (N1) — stems above the top; small top marks near the ends (as drawn on the client sheets)
  w.lifts.forEach(x => { k.rect(X(x) - 0.3, Y(0) - 1.1, 0.6, 1.1); });
  const topMarks = w.long ? [15, 160] : [100, 220, 340, 460].filter(x => x < cs - 40);
  [...topMarks, ...topMarks.map(x => len - x)].forEach(x => { c.line(X(x), Y(45), X(x), Y(145), "CONCRETE"); c.line(X(x) + 0.3, Y(45), X(x) + 0.3, Y(145), "CONCRETE"); });
  // N4 face inserts at the lifting positions: long wall at the 630 / 775 zone lines, short wall at its three N4 rows
  { let z = 0; const rows: number[] = []; w.n4.forEach((v, i) => { if (i % 2 === 1) rows.push(z + v / 2); z += v; });
    const n4z = w.long ? [630, h - 775] : rows.slice(0, 2);
    w.lifts.forEach(x => n4z.forEach(zz => k.rect(X(x) - 0.4, Y(zz) - 0.15, 0.8, 0.3))); }
  // ducts: PW-02 = duct along the panel (dashed pair); PW-01 = duct squares at both ends
  g.ducts.forEach(z => {
    if (w.long) { k.dashed(X(w.ductEnd), Y(z) - 0.25, X(len - w.ductEnd), Y(z) - 0.25, "CONCRETE", 1.4); k.dashed(X(w.ductEnd), Y(z) + 0.25, X(len - w.ductEnd), Y(z) + 0.25, "CONCRETE", 1.4); }
    else [w.ductEnd, len - w.ductEnd].forEach(x => { k.rect(X(x) - 0.8, Y(z) - 0.8, 1.6, 1.6); k.circle(X(x), Y(z), 0.35); });
  });
  // bottom U-bars as on the client elevation (T10, drawn 10 wide in thin outline):
  //  · U-bars from 675 above the foot down to the lower leg (95 long wall / 105 short wall), dark end where the bar turns
  //    into the base, a mark at the upper leg; one 40 in from each end (long wall), then in each group 40 in from its edge @100
  //  · taller edge bars at both sides of every 50 gap, from 740 down to 40 above the foot
  {
    const bw = 10 * s, legLo = w.legs[0]!, legHi = w.legs[0]! + w.legs[1]!;
    const ubar = (x: number) => {
      const xa = X(x) - bw / 2, xb = X(x) + bw / 2, y0 = Y(h - (UBAR_ZONE - 100)), y1 = Y(h - legLo);
      c.line(xa, y0, xa, y1, "CONCRETE-THIN"); c.line(xb, y0, xb, y1, "CONCRETE-THIN"); c.line(xa, y0, xb, y0, "CONCRETE-THIN");
      for (let d = 0; d <= 0.9; d += 0.15) c.line(xa, y1 - d, xb, y1 - d, "CONCRETE-THIN");              // bend into the base (seen end-on)
      for (let d = 0; d <= 0.3; d += 0.15) c.line(xa, Y(h - legHi) + d, xb, Y(h - legHi) + d, "CONCRETE-THIN"); // upper leg
    };
    const edge = (x: number) => { const xa = X(x) - bw / 2, xb = X(x) + bw / 2, y0 = Y(h - 740), y1 = Y(h - 40); c.line(xa, y0, xa, y1, "CONCRETE-THIN"); c.line(xb, y0, xb, y1, "CONCRETE-THIN"); c.line(xa, y0, xb, y0, "CONCRETE-THIN"); c.line(xa, y1, xb, y1, "CONCRETE-THIN"); };
    if (w.long) { ubar(40); ubar(len - 40); }                                                   // end bars: long wall only (client PW-01 has none)
    let x = 0;
    w.ubar.forEach((seg, i) => {
      if (i % 2 === 1) { edge(x); edge(x + seg); }                                                // 50 gaps
      else if (i > 0 && i < w.ubar.length - 1) for (let b = x + 40; b <= x + seg - 40 + 0.5; b += 100) ubar(b);
      x += seg;
    });
  }
  // long wall: duct ends 15 in from each end — dashed line full height, each duct capped there
  // (v30: ducts run to the ends; the 5 deep grout recess on the end 50 shows as a line 50 in from each end)
  if (w.long && w.v30) [PT30_RECESS, len - PT30_RECESS].forEach(xe => c.line(X(xe), Y(0), X(xe), Y(h), "CONCRETE-THIN"));
  else if (w.long) [w.ductEnd, len - w.ductEnd].forEach((xe, j) => {
    k.dashed(X(xe), Y(0), X(xe), Y(h), "CONCRETE", 1.4);
    const d = j ? 0.35 : -0.35;
    g.ducts.forEach(z => { c.line(X(xe), Y(z) - 0.4, X(xe) + d, Y(z), "CONCRETE"); c.line(X(xe) + d, Y(z), X(xe), Y(z) + 0.4, "CONCRETE"); });
  });
  drawOpeningsElevation(k, { openings: w.openings, h }, c.line, X, Y);
  // ---- chains (top) — tags as on the client sheet
  const tag = (row: number, vals: number[], name: string, labels?: string[]) => k.hchain(X(0), Y(0) - 8 - 6.4 * row, vals, { tag: name, labels });
  if (w.long) {
    const lenLab = w.v30 ? [String(len + 2 * PT30_JOINT)] : undefined;       // client 30 KL: LENGTH / N2 3700 over the 3660 panel
    tag(5, [len], "LENGTH", lenLab); tag(4, w.corbel, "CORBEL", w.corbelLabels); tag(3, [w.lift, len - w.lift - w.liftR, w.liftR], "N1/N4");
    if (w.v30) tag(2, [len], "N2", lenLab); else tag(2, [w.ductEnd, len - 2 * w.ductEnd, w.ductEnd], "N2");
    const sl = w.sleeves[0]!;
    tag(1, [sl - SLEEVE_W / 2, SLEEVE_W, len - 2 * sl - SLEEVE_W, SLEEVE_W, sl - SLEEVE_W / 2], "CORBEL");
    tag(0, [sl, len - 2 * sl, sl], "ER.SLEEVE");
    // sleeve block dims as on the client PW-02(M): left 250 (hole) / 150, right 150 / 250 (block), 100 / 100 at the N4 line
    const b0 = w.sleeves[0]!, bot = SLEEVE_TOP + SLEEVE_H, xl = X(b0 - 100) - 4, xr = X(b0 + 100) + 7;
    k.vchain(xl, Y(0), [SLEEVE_HOLE, bot - SLEEVE_HOLE]);
    [SLEEVE_HOLE, bot].forEach(z => c.line(xl - 1, Y(z), X(b0 - 100) - 0.6, Y(z), "DIMS"));                 // witness lines to the hole / block bottom
    k.vchain(xr, Y(0), [SLEEVE_TOP, SLEEVE_H]);
    [SLEEVE_TOP, bot].forEach(z => c.line(X(b0 + 100) + 0.6, Y(z), xr + 1, Y(z), "DIMS"));
    k.hchain(X(b0 - 100), Y(630), [100, 100]);
    [b0 - 100, b0 + 100].forEach(x => c.line(X(x), Y(bot) + 0.6, X(x), Y(630) + 1, "DIMS"));
    // "40Ø hole" leader: text, horizontal run, then a diagonal to the hole of the second block
    const hx = X(w.sleeves[1]!), hy = Y(SLEEVE_HOLE), tyy = Y(SLEEVE_TOP + SLEEVE_H + 135), txx = X(len * 0.43);     // client: text ~530 down, between block and N4 line
    k.tx(txx, tyy + 1.5, FS * 1.15, "40Ø hole");
    const lx0 = txx + k.tw("40Ø hole", FS * 1.15) + 1.5, lx1 = hx - 8;
    c.line(lx0, tyy, lx1, tyy, "DIMS"); c.line(lx1, tyy, hx - 20 * s * 0.7, hy + 20 * s * 0.7, "DIMS");
  } else {
    tag(4, [len], "LENGTH"); tag(3, w.v30 ? [g.T, g.W, g.T] : [len], "GEOMETRY"); tag(2, [w.lift, len - w.lift - w.liftR, w.liftR], "N1/N4");
    tag(1, [w.ductEnd, len - 2 * w.ductEnd, w.ductEnd], "N2", [String(Math.round(w.ductEnd)), String(Math.round(len - 2 * w.ductEnd)), String(Math.round(w.ductEnd))]);
    tag(0, w.v30 ? [g.T, w.corbel[0]! - g.T, w.corbel[1]!, w.corbel[2]! - g.T, g.T] : w.corbel, "CORBEL");   // 30 KL: 125 / 500 / 1500 / 500 / 125
  }
  // ---- chains (left): height, N4 rows (short wall), zones, duct levels, corbel 150 / 50
  k.vchain(X(0) - (w.long ? 34 : 38), Y(0), [h]);                       // short wall: room for the stepped N4 "75" labels
  if (!w.long) k.vchain(X(0) - 27, Y(0), w.n4);
  k.vchain(X(0) - 20, Y(0), [630, h - 1405, 775]);
  k.vchain(X(0) - 13, Y(0), ductChain(g, !w.long));
  k.vchain(X(0) - 6, Y(0), [CORBEL_FLAT, CORBEL_CH]);
  // ---- chains (bottom): U-bar groups and N5, foot dims 40 / 105 (short) or 60 / 95 (long)
  // U-bar chain: the small end values (100 / 50) sit one row up, pushed outward, as on the client sheet
  { const lb = w.ubarLabels.map((v, i) => (i < 2 || i > w.ubarLabels.length - 3 ? "" : v)), n = w.ubar.length, yr = Y(h) + 8 - FS - 2.6;
    k.hchain(X(0), Y(h) + 8, w.ubar, { tag: "T10 U BAR", labels: lb });
    k.tx(X(w.ubar[0]!) - 0.6, yr, FS, w.ubarLabels[0]!, "r"); k.tx(X(w.ubar[0]! + w.ubar[1]!) + 3, yr, FS, w.ubarLabels[1]!);
    k.tx(X(len - w.ubar[n - 1]! - w.ubar[n - 2]!) - 3, yr, FS, w.ubarLabels[n - 2]!, "r"); k.tx(X(len - w.ubar[n - 1]!) + 0.6, yr, FS, w.ubarLabels[n - 1]!); }
  k.tx(X(len / 2), Y(h) + 12.5, 2.2, "T10@100mm c/c", "c");
  k.hchain(X(0), Y(h) + 16, [w.n5, len - 2 * w.n5, w.n5], { tag: "N5", labels: [String(w.n5), "", String(w.n5)] });   // client: 50 / 50 only
  k.vchain(X(0) - 3, Y(h - w.legs[0]! - w.legs[1]!), [w.legs[1]!, w.legs[0]!]);
  k.cut(X(len * 0.82) + 6.5, Y(0) - 4.5, "1", "left"); k.cut(X(len) + 8, Y(h * 0.08) - 6.5, "2", "down");   // client: 1 at the top pointing left, 2 at the right pointing down
  k.title(X(len * 0.3), Y(h) + 26, "A", "ELEVATION", "1 : 30");

  // ---- SECTION 1 (through the wall, corbel on the inner face, U-bars into the base)
  const qx = ex + len * s + (w.long ? 74 : 72), Q = (m: number) => qx + m * s;
  k.rect(Q(0), Y(0), t * s, h * s);
  if (w.long) {
    // cut through the erection sleeve (client PW-02(M) section 1): block fills the 125 in front of the inner face from the top
    // down to 400; the corbel chamfer shows inside it; the 40Ø hole (250 down) runs through block (hidden) and wall (cut)
    const bot = SLEEVE_TOP + SLEEVE_H, hz0 = SLEEVE_HOLE - 20, hz1 = SLEEVE_HOLE + 20;
    k.rect(Q(-CORBEL_P), Y(0), CORBEL_P * s, bot * s);
    c.line(Q(-CORBEL_P), Y(CORBEL_FLAT), Q(0), Y(CORBEL_H), "CONCRETE-THIN");
    [hz0, hz1].forEach(z => { k.dashed(Q(-CORBEL_P), Y(z), Q(0), Y(z), "CONCRETE-THIN", 0.8); c.line(Q(0), Y(z), Q(t), Y(z), "CONCRETE"); });
    ([[0.15, 0.55], [0.6, 0.62], [0.3, 0.8], [0.75, 0.88], [0.2, 0.95], [0.55, 0.72]] as [number, number][]).forEach(([u, v], j) => {
      const px = Q(-CORBEL_P + u * CORBEL_P), py = Y(v * bot);
      if (j % 2) k.poly([[px, py], [px + 0.3, py + 0.12], [px + 0.08, py + 0.3], [px, py]], "DIMS"); else c.line(px, py, px + 0.1, py + 0.05, "DIMS");
    });
  } else k.poly([[Q(0), Y(0)], [Q(-CORBEL_P), Y(0)], [Q(-CORBEL_P), Y(CORBEL_FLAT)], [Q(0), Y(CORBEL_H)]]);
  // N1 lifting anchor head above the top (box with the eye), as on the client section
  k.rect(Q(t / 2) - 0.8, Y(0) - 1.8, 1.6, 1.8); k.circle(Q(t / 2), Y(0) - 0.9, 0.3);
  if (w.long) g.ducts.forEach(z => k.circle(Q(t / 2), Y(z), 0.45));   // PW-01 ducts are only at the panel ends, not in this cut
  [630, h - 775].forEach(z => c.line(Q(0), Y(z), Q(0) - 1.2, Y(z), "CONCRETE"));          // N4 on the inner face
  // U-bars as on the client section 1, drawn as real T10 bars (two outlines, rounded bends, closed ends):
  //  bar 1 (lx1) turns into the upper 500 leg, bar 2 (lx2) into the lower leg; the separate square bend projects ~115 past
  //  the outer face into the base band — long wall: closed loop 165 → 40 back to bar 1; short wall: hook 119 down to 20,
  //  with bar 1 carried down to 20 and turned 55 towards the outer face
  const lx1 = w.legX[0]!, lx2 = w.legX[0]! + w.legX[1]!, legLo = w.legs[0]!, legHi = w.legs[0]! + w.legs[1]!;
  const ub0 = UBAR_ZONE - 100;                                             // 675 above the foot (same as the elevation)
  const bar = (pts: [number, number][], dia = 10, R = 20) => {
    // centreline (x from the inner face, z above the foot) → filleted polyline in sheet mm → two offset outlines + end caps
    const P2 = pts.map(([x, z]) => [Q(x), Y(h - z)] as [number, number]), r = R * s, line: [number, number][] = [P2[0]!];
    for (let i = 1; i < P2.length - 1; i++) {
      const [ax, ay] = P2[i - 1]!, [bx, by] = P2[i]!, [cx, cy] = P2[i + 1]!;
      const l1 = Math.hypot(bx - ax, by - ay), l2 = Math.hypot(cx - bx, cy - by), rr = Math.min(r, l1 / 2, l2 / 2);
      const u1: [number, number] = [(bx - ax) / l1, (by - ay) / l1], u2: [number, number] = [(cx - bx) / l2, (cy - by) / l2];
      const s0: [number, number] = [bx - u1[0] * rr, by - u1[1] * rr], s1: [number, number] = [bx + u2[0] * rr, by + u2[1] * rr];
      for (let j = 0; j <= 6; j++) { const t2 = j / 6, q0 = [s0[0] + (bx - s0[0]) * t2, s0[1] + (by - s0[1]) * t2], q1 = [bx + (s1[0] - bx) * t2, by + (s1[1] - by) * t2];
        line.push([q0[0]! + (q1[0]! - q0[0]!) * t2, q0[1]! + (q1[1]! - q0[1]!) * t2]); }
    }
    line.push(P2[P2.length - 1]!);
    const o = (dia / 2) * s, side = (sg: number) => line.map((p, i) => {
      const a = line[Math.max(0, i - 1)]!, b = line[Math.min(line.length - 1, i + 1)]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return [p[0] - ((b[1] - a[1]) / l) * o * sg, p[1] + ((b[0] - a[0]) / l) * o * sg] as [number, number];
    });
    const L1 = side(1), L2 = side(-1);
    k.poly(L1, "CONCRETE-THIN"); k.poly(L2, "CONCRETE-THIN");
    k.poly([L1[0]!, L2[0]!], "CONCRETE-THIN"); k.poly([L1[L1.length - 1]!, L2[L2.length - 1]!], "CONCRETE-THIN");
  };
  bar([[lx1, ub0], [lx1, legHi], [-UBAR_PROJ, legHi]]);
  bar([[lx2, ub0], [lx2, legLo], [-UBAR_PROJ, legLo]]);
  if (w.long || w.v30) bar([[lx2 + 12, legHi + 10], [t + 115, legHi + 10], [t + 115, 40], [lx1, 40], [lx1, legLo - 5]]);
  else { bar([[lx2 + 12, legLo + 14], [t + 112, legLo + 14], [t + 112, 20]]); bar([[lx1, legHi - 12], [lx1, 20], [lx1 + 55, 20]]); }
  if (w.v30) k.vchain(Q(t + 115) + 4, Y(h - legHi - 10), [legHi + 10 - 45, 45], { right: true });
  const stag = (row: number, vals: number[], name: string, from = 0, labels?: string[]) => k.hchain(Q(from), Y(0) - 8 - 6.4 * row, vals, { tag: name, labels });
  const half = [String(Math.round(t / 2)), String(Math.round(t / 2))];
  if (w.long) { stag(4, [t], "LENGTH"); stag(3, [t / 2, t / 2], "N1/N4", 0, half); stag(2, [t / 2, t / 2], "N2", 0, half); stag(1, [CORBEL_P, t], "CORBEL", -CORBEL_P); if (!w.v30) stag(0, [SLEEVE_P], "ER.SLEEVE", -SLEEVE_P + t); }
  else { stag(2, [t], "LENGTH"); stag(1, [t / 2, t / 2], "N1/N4", 0, half); stag(0, [CORBEL_P, t], "CORBEL", -CORBEL_P); }
  // vertical chains, each fed by its tag row as on the client sheet: the row line runs on to the left and turns down into
  // its chain (LENGTH → height, N1/N4 → 630 / 1770 / 775, N2 → duct levels, CORBEL → 150 / 50 (+ 200 to the sleeve block
  // bottom)); ER.SLEEVE turns down on the right into 250 / 150
  const rowY = (row: number) => Y(0) - 8 - 6.4 * row;
  const feed = (row: number, from: number, cx: number) => { c.line(cx, rowY(row), from, rowY(row), "DIMS"); c.line(cx, rowY(row), cx, Y(0), "DIMS"); };
  const xH = Q(0) - 41.5, xZ = Q(0) - 34.5, xD = Q(0) - 27.5, xC = Q(0) - 20.5;
  k.vchain(xH, Y(0), [h]); k.vchain(xZ, Y(0), [630, h - 1405, 775]);
  if (w.long) {
    k.vchain(xD, Y(0), ductChain(g, false));
    k.vchain(xC, Y(0), w.v30 ? [CORBEL_FLAT, CORBEL_CH] : [CORBEL_FLAT, CORBEL_CH, SLEEVE_TOP + SLEEVE_H - CORBEL_H]);
    feed(4, Q(0), xH); feed(3, Q(0), xZ); feed(2, Q(0), xD); feed(1, Q(-CORBEL_P), xC);
    if (!w.v30) {
      const xr = Q(t) + 5;
      k.vchain(xr, Y(0), [SLEEVE_HOLE, SLEEVE_TOP + SLEEVE_H - SLEEVE_HOLE], { right: true });   // 250 / 150 (hole level, block bottom)
      c.line(xr, rowY(0), xr, Y(0), "DIMS");
    }
  } else {
    k.vchain(xC, Y(0), [CORBEL_FLAT, CORBEL_CH]);
    feed(2, Q(0), xH); feed(1, Q(0), xZ); feed(0, Q(-CORBEL_P), xC);
  }
  k.vchain(Q(-UBAR_PROJ) - 3, Y(h - legHi), [w.legs[1]!, w.legs[0]!]);
  // N5 chain as on the client: 500 | inner face → bar 1 | bar 1 → bar 2 (label below) | bar 2 → outer face
  k.hchain(Q(-UBAR_PROJ), Y(h) + 8, [UBAR_PROJ, ...w.legX], { tag: "N5", labels: [String(UBAR_PROJ), String(w.legX[0]), "", String(w.legX[2])] });
  k.tx(Q(lx1 + w.legX[1]! / 2), Y(h) + 8 + FS + 1.2, FS, String(w.legX[1]), "c");
  if (!w.long && !w.v30) k.vchain(Q(t + 112) + 4, Y(h - 20 - 99), [99, 20], { right: true });
  k.title(Q(-UBAR_PROJ), Y(h) + 20, "1", "SECTION", "1 : 30");

  // ---- SECTION 2 (plan cut through the panel)
  const py = Y(h) + 70, P = (m: number) => py + m * s;
  if (w.v30) {
    // client 30 KL: long wall = plain 3660 panel, inner face recessed 5 over the last 50 at each end (grout key), ducts to the
    // ends; short wall = 125 panel with 125 × 170 returns at both ends (the long walls sit between them), their tips keyed 5 × 50
    const R = PT30_RECESS, D = PT30_RECESS_D, T2 = g.T, RT = PT30_RETURN;
    const outline: [number, number][] = w.long
      ? [[0, 0], [len, 0], [len, t - D], [len - R, t - D], [len - R, t], [R, t], [R, t - D], [0, t - D]]
      : [[0, 0], [len, 0], [len, t + RT], [len - T2, t + RT], [len - T2 + D, t + RT - R], [len - T2 + D, t + RT - R], [len - T2, t + RT - R], [len - T2, t], [T2, t], [T2, t + RT - R], [T2 - D, t + RT - R], [T2 - D, t + RT], [0, t + RT]];
    k.poly([...outline, outline[0]!].map(([x, y]) => [X(x), P(y)] as [number, number]));
    if (w.long) [t / 2 - 15, t / 2 + 15].forEach(y => k.dashed(X(0), P(y), X(len), P(y), "CONCRETE-THIN", 1.2));
    else {
      // duct through each return (30Ø along the wall line, 63 from the end) and the anchor recess on the outer face
      [w.ductEnd, len - w.ductEnd].forEach(x => { k.rect(X(x - 37.5), P(0), 75 * s, 22 * s); c.line(X(x - 15), P(22), X(x - 15), P(t + RT), "CONCRETE-THIN"); c.line(X(x + 15), P(22), X(x + 15), P(t + RT), "CONCRETE-THIN"); });
    }
    w.lifts.forEach(x => k.rect(X(x) - 0.25, P(t / 2 - 15), 0.5, 30 * s));
    // U-bar ends seen below the inner face (client: three each end)
    if (w.long) [30, 175, 290, len - 290, len - 175, len - 30].forEach(x => c.line(X(x), P(t), X(x), P(t) + 1.2, "CONCRETE"));
    k.rect(X(cs), P(t), (ce - cs) * s, CORBEL_P * s);                                     // corbel below the cut
    const ptag = (row: number, vals: number[], name: string, labels?: string[], from = 0) => k.hchain(X(from), P(0) - 6 - 5.6 * row, vals, { tag: name, labels });
    const feeds: [number, number[]][] = w.long
      ? [[0, [t / 2, t / 2]], [1, [t / 2, t / 2]], [2, [t, CORBEL_P]], [3, [t]]]
      : [[0, [t, CORBEL_P]], [1, [t + RT]], [2, [t, RT]], [3, [t]]];
    if (w.long) {
      const lenLab = [String(len + 2 * PT30_JOINT)];
      ptag(3, [len], "LENGTH", lenLab); ptag(2, w.corbel, "CORBEL", w.corbelLabels); ptag(1, [len], "N2", lenLab); ptag(0, [w.lift, len - w.lift - w.liftR, w.liftR], "N1/N4");
    } else {
      ptag(3, [len], "LENGTH"); ptag(2, [T2, g.W, T2], "GEOMETRY");
      ptag(1, [w.ductEnd, len - 2 * w.ductEnd, w.ductEnd], "N2", [String(Math.round(w.ductEnd)), String(Math.round(len - 2 * w.ductEnd)), String(Math.round(w.ductEnd))]);
      ptag(0, [T2, 500, g.W - 1000, 500, T2], "CORBEL");
    }
    feeds.forEach(([row, v], i) => { const cx = X(0) - 6 - 8.5 * i, ry = P(0) - 6 - 5.6 * row; k.vchain(cx, P(0), v); c.line(cx, ry, X(0), ry, "DIMS"); c.line(cx, ry, cx, P(0), "DIMS"); });
    // RECESS row under the panel, with the 5 recess depth (long) / the 50 key length at both tips (short) turned down into it
    const bot = w.long ? t + CORBEL_P : t + RT, rr = P(bot) + 9;
    k.poly([[X(len * 0.38), P(bot) + 2], [X(len * 0.38) - 2.5, P(bot) + 5], [X(len * 0.38) + 2.5, P(bot) + 5], [X(len * 0.38), P(bot) + 2]], "CONCRETE-THIN");
    if (w.long) {
      k.hchain(X(0), rr, [R, len - 2 * R, R], { tag: "RECESS" });
      const xr = X(len) + 5; k.vchain(xr, P(t - D), [D], { right: true }); c.line(xr, P(t), xr, rr, "DIMS");
    } else {
      k.hchain(X(T2 - D), rr, [D, g.W, D], { tag: "RECESS" });
      const xl = X(0) - 4, xr = X(len) + 6;
      k.vchain(xl, P(t + RT - R), [R]); k.vchain(xr, P(t + RT - R), [R], { right: true });
      c.line(xl, P(t + RT), xl, rr, "DIMS"); c.line(xl, rr, X(T2 - D), rr, "DIMS"); c.line(xr, P(t + RT), xr, rr, "DIMS");
    }
  } else {
  if (w.long) {
    // grout notch in both ends of the long wall (client PW-02(M) section 2): recessed by the duct-end distance (15), flat 45
    // centred on the wall with 45° slopes, straight (t − 75) / 2 each side; duct = two dashed lines 30 apart, notch to notch
    const nd = w.ductEnd, fl = 45, ed = Math.max(5, (t - fl - 2 * nd) / 2);
    const end = (x0: number, d: number): [number, number][] => [[x0, 0], [x0, ed], [x0 + d * nd, ed + nd], [x0 + d * nd, ed + nd + fl], [x0, t - ed], [x0, t]];
    k.poly([...end(0, 1).reverse(), ...end(len, -1)].map(([x, y]) => [X(x), P(y)] as [number, number]));
    c.line(X(0), P(0), X(len), P(0), "CONCRETE"); c.line(X(0), P(t), X(len), P(t), "CONCRETE");
    [t / 2 - 15, t / 2 + 15].forEach(y => k.dashed(X(nd), P(y), X(len - nd), P(y), "CONCRETE-THIN", 1.2));
    w.lifts.forEach(x => k.rect(X(x) - 0.25, P(t / 2 - 15), 0.5, 30 * s));
    // witness lines from the end face and the notch back up to the 15 / 3470 / 15 chain
    [0, nd, len - nd, len].forEach(x => c.line(X(x), P(0) - 0.6, X(x), P(0) - 6, "DIMS"));
  } else k.rect(X(0), P(0), len * s, t * s);
  k.rect(X(cs), P(t), (ce - cs) * s, CORBEL_P * s);                                       // corbel below the cut
  if (w.long) {
    for (let x = 100; x <= len - 100; x += 100) if (x < cs - 40 || x > ce + 40) c.line(X(x), P(t), X(x), P(t) + 2, "CONCRETE"); }
  else {
    // duct pockets at both ends (client PW-01(M) section 2): 30Ø duct through the full thickness with a 75 × 22 anchor recess
    // on the outer face, centred on the duct line (63 from the end)
    [w.ductEnd, len - w.ductEnd].forEach(x => {
      k.rect(X(x - 37.5), P(0), 75 * s, 22 * s);
      c.line(X(x - 15), P(22), X(x - 15), P(t), "CONCRETE"); c.line(X(x + 15), P(22), X(x + 15), P(t), "CONCRETE");
    });
    w.lifts.forEach(x => k.rect(X(x) - 0.2, P(t / 2) - 0.4, 0.4, 0.8));
  }
  // view arrow: outline triangle (client)
  k.poly([[X(len / 2), P(t + CORBEL_P) + 3], [X(len / 2) - 2.5, P(t + CORBEL_P) + 6], [X(len / 2) + 2.5, P(t + CORBEL_P) + 6], [X(len / 2), P(t + CORBEL_P) + 3]], "CONCRETE-THIN");
  const ptag = (row: number, vals: number[], name: string, labels?: string[]) => k.hchain(X(0), P(0) - 6 - 5.6 * row, vals, { tag: name, labels });
  if (w.long) {
    ptag(5, [len], "LENGTH"); ptag(4, w.corbel, "CORBEL"); ptag(3, [len], "N2"); ptag(2, [len], "N5"); ptag(1, [w.lift, len - w.lift - w.liftR, w.liftR], "N1/N4");
    ptag(0, [w.ductEnd, len - 2 * w.ductEnd, w.ductEnd], "");
    // vertical chains fed by their tag rows (client): N5 → 63 / 63 nearest, N2 → 125, CORBEL → 63 / 63, LENGTH → 125 outermost
    ([[2, [t / 2, t / 2]], [3, [t]], [4, [t / 2, t / 2]], [5, [t]]] as [number, number[]][]).forEach(([row, v], i) => {
      const cx = X(0) - 6 - 8.5 * i, ry = P(0) - 6 - 5.6 * row;
      k.vchain(cx, P(0), v);
      c.line(cx, ry, X(0), ry, "DIMS"); c.line(cx, ry, cx, P(0), "DIMS");
    });
  } else {
    ptag(3, [len], "LENGTH"); ptag(2, [g.T, g.W, g.T], "GEOMETRY"); ptag(1, [w.ductEnd, len - 2 * w.ductEnd, w.ductEnd], "N2", [String(Math.round(w.ductEnd)), String(Math.round(len - 2 * w.ductEnd)), String(Math.round(w.ductEnd))]);
    ptag(0, [g.T, 500, g.W - 1000, 500, g.T], "CORBEL");
    // each tag row runs on to the left and turns down into a thickness chain (client): CORBEL nearest … LENGTH outermost
    [0, 1, 2, 3].forEach(row => { const cx = X(0) - 6 - 8 * row, ry = P(0) - 6 - 5.6 * row; k.vchain(cx, P(0), [t]); c.line(cx, ry, X(0), ry, "DIMS"); c.line(cx, ry, cx, P(0), "DIMS"); });
  }
  }
  k.title(X(len * 0.3), w.v30 ? P(w.long ? t + CORBEL_P : t + PT30_RETURN) + 17 : P(t + CORBEL_P) + 14, "2", "SECTION", "1 : 30");

  // ---- tables (right column) + 3D view for the long wall
  const tx0 = w.long ? 260 : 252;
  if (w.long) weightTable(k, tx0, 14, mark, w.volume); else typicalTable(k, tx0, 14, mark, typical);
  insertTable(k, tx0, w.long ? 108 : 46, mark, w.inserts);
  if (w.long) typicalTable(k, tx0, 192, mark, typical); else weightTable(k, tx0, 84, mark, w.volume);
  if (w.openings.length) openingTable(k, { openings: w.openings, mark }, tx0, w.long ? 140 : 108, true);
  if (w.long) {
    // client layout: 3D under Section 1, typical schedule to its right, "4 3D VIEW" at its lower left
    const x3 = Q(-UBAR_PROJ) - 26;
    wall3d(k, c, w, g, x3, 197, tx0 - 2 - x3, 86);
    k.title(x3 - 2, 276, "4", "3D VIEW", "");
  } else if (w.v30) {
    // client 30 KL PW-01(M): notch detail 3 (1:10) under the tables, 3D view 4 at the lower right
    notchDetail(c, 268, 132);
    wall3d(k, c, w, g, 196, 196, 130, 78);
    k.title(196, 278, "4", "3D VIEW", "");
  }
}

/** Client 30 KL "NOTCH DETAIL" (1:10): the joint between a short-wall return tip and the long-wall end, each face keyed
 *  5 deep over its last 50. (jx, jy) = the joint on the inner face. */
function notchDetail(c: Ctx, jx: number, jy: number) {
  const k = K(c, 10), q = k.k, P = (x: number, y: number): [number, number] => [jx + x * q, jy + y * q];
  const L = (pts: [number, number][], layer = "CONCRETE-THIN") => k.poly(pts.map(([x, y]) => P(x, y)), layer);
  L([[-150, 0], [-50, 0], [-50, 5], [50, 5], [50, 0], [150, 0]], "CONCRETE");
  L([[0, 5], [0, 125]], "CONCRETE"); L([[-150, 125], [150, 125]], "CONCRETE");
  L([[-150, -90], [-150, 25], [-175, 90], [-150, 110], [-150, 215]]);
  L([[150, -100], [150, 10], [175, 65], [150, 85], [150, 195]]);
  k.hchain(...P(-50, -45), [50, 50]);
  [[-50, -40], [-50, 5], [0, -40], [0, 5], [50, -40], [50, 5]].forEach(([x, y], i) => i % 2 === 0 && L([[x!, y!], [x!, -40]], "DIMS"));
  k.vchain(...P(-95, 0), [5]); k.vchain(...P(105, 0), [5], { right: true });
  k.title(jx - 16, jy + 26, "3", "NOTCH DETAIL", "1 : 10");
}

// ---------------------------------------------------------------- 3D hidden-line view
type V3 = [number, number, number];
/** Small hidden-line renderer for the isometric 3D views: solids are added as planar convex faces (occluders) plus their
 *  edges; every edge is sampled along its length and only the parts not behind a nearer face are drawn (Revit-style
 *  "hidden line" look). Edges flagged `dash` draw their hidden parts dashed (ducts inside the wall). */
class Hlr {
  faces: { s: [number, number][]; A: number; B: number; C: number; bb: [number, number, number, number] }[] = [];
  edges: { a: V3; b: V3; layer: string; dash: boolean }[] = [];
  constructor(public P: (x: number, y: number, z: number) => [number, number]) {}
  depth = (p: V3) => p[0] - p[1] + p[2];                          // toward the viewer (view direction 1, −1, 1)
  face(pts: V3[]) {
    const s = pts.map(p => this.P(...p)), d = pts.map(this.depth);
    // fit depth = A·sx + B·sy + C from three well-spread vertices
    let best: [number, number, number] | null = null, area = 0;
    for (let i = 0; i < s.length; i++) for (let j = i + 1; j < s.length; j++) for (let k = j + 1; k < s.length; k++) {
      const ar = Math.abs((s[j]![0] - s[i]![0]) * (s[k]![1] - s[i]![1]) - (s[k]![0] - s[i]![0]) * (s[j]![1] - s[i]![1]));
      if (ar > area) { area = ar; best = [i, j, k]; }
    }
    if (!best || area < 1e-4) return;                               // seen edge-on: hides nothing
    const [i, j, k] = best, [x1, y1] = s[i]!, [x2, y2] = s[j]!, [x3, y3] = s[k]!, det = (x2 - x1) * (y3 - y1) - (x3 - x1) * (y2 - y1);
    const A = ((d[j]! - d[i]!) * (y3 - y1) - (d[k]! - d[i]!) * (y2 - y1)) / det, B = ((x2 - x1) * (d[k]! - d[i]!) - (x3 - x1) * (d[j]! - d[i]!)) / det;
    const C = d[i]! - A * x1 - B * y1;
    const xs = s.map(q => q[0]), ys = s.map(q => q[1]);
    this.faces.push({ s, A, B, C, bb: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] });
  }
  edge(a: V3, b: V3, layer = "CONCRETE", dash = false) { this.edges.push({ a, b, layer, dash }); }
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, layer = "CONCRETE") {
    const v = (i: number): V3 => [i & 1 ? x1 : x0, i & 2 ? y1 : y0, i & 4 ? z1 : z0];
    [[0, 1, 3, 2], [4, 5, 7, 6], [0, 1, 5, 4], [2, 3, 7, 6], [0, 2, 6, 4], [1, 3, 7, 5]].forEach(f => this.face(f.map(v)));
    [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]].forEach(([a, b]) => this.edge(v(a!), v(b!), layer));
  }
  /** profile (y, z) extruded along x from x0 to x1 (convex profile) */
  prism(prof: [number, number][], x0: number, x1: number, layer = "CONCRETE") {
    const A = prof.map(([y, z]): V3 => [x0, y, z]), B = prof.map(([y, z]): V3 => [x1, y, z]);
    this.face(A); this.face(B);
    prof.forEach((_, i) => { const j = (i + 1) % prof.length; this.face([A[i]!, A[j]!, B[j]!, B[i]!]); this.edge(A[i]!, A[j]!, layer); this.edge(B[i]!, B[j]!, layer); this.edge(A[i]!, B[i]!, layer); });
  }
  /** round bar / duct: occluding octagonal prism + silhouette lines + end rings */
  cyl(p0: V3, p1: V3, r: number, layer: string, o: { cap0?: boolean; cap1?: boolean; dash?: boolean; solid?: boolean } = {}) {
    const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], len = (a: V3) => Math.hypot(...a), nrm = (a: V3): V3 => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
    const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const u = nrm(sub(p1, p0)), view: V3 = nrm([1, -1, 1]), e1 = nrm(cross(u, view)), e2 = nrm(cross(u, e1));
    const at = (p: V3, a: number, rr: number): V3 => [p[0] + rr * (Math.cos(a) * e1[0] + Math.sin(a) * e2[0]), p[1] + rr * (Math.cos(a) * e1[1] + Math.sin(a) * e2[1]), p[2] + rr * (Math.cos(a) * e1[2] + Math.sin(a) * e2[2])];
    if (o.solid !== false) {
      const n = 8, A = Array.from({ length: n }, (_, i) => at(p0, (2 * Math.PI * i) / n, r * 0.9)), B = Array.from({ length: n }, (_, i) => at(p1, (2 * Math.PI * i) / n, r * 0.9));
      A.forEach((_, i) => { const j = (i + 1) % n; this.face([A[i]!, A[j]!, B[j]!, B[i]!]); });
      this.face(A); this.face(B);
    }
    [0, Math.PI].forEach(a => this.edge(at(p0, a, r), at(p1, a, r), layer, o.dash));
    const ring = (p: V3) => { const m = 16; for (let i = 0; i < m; i++) this.edge(at(p, (2 * Math.PI * i) / m, r), at(p, (2 * Math.PI * (i + 1)) / m, r), layer, o.dash); };
    if (o.cap0) ring(p0); if (o.cap1) ring(p1);
  }
  /** circle of radius r in the plane normal to axis 'x' | 'y' | 'z' (edges only) */
  circle(cn: V3, r: number, axis: "x" | "y" | "z", layer = "CONCRETE-THIN") {
    const m = 16, pt = (a: number): V3 => axis === "x" ? [cn[0], cn[1] + r * Math.cos(a), cn[2] + r * Math.sin(a)] : axis === "y" ? [cn[0] + r * Math.cos(a), cn[1], cn[2] + r * Math.sin(a)] : [cn[0] + r * Math.cos(a), cn[1] + r * Math.sin(a), cn[2]];
    for (let i = 0; i < m; i++) this.edge(pt((2 * Math.PI * i) / m), pt((2 * Math.PI * (i + 1)) / m), layer);
  }
  render(k: Kit, c: Ctx, step = 0.12) {
    const G = 3, grid = new Map<string, number[]>();
    this.faces.forEach((f, i) => { for (let gx = Math.floor(f.bb[0] / G); gx <= Math.floor(f.bb[2] / G); gx++) for (let gy = Math.floor(f.bb[1] / G); gy <= Math.floor(f.bb[3] / G); gy++) { const key = gx + "," + gy; (grid.get(key) ?? grid.set(key, []).get(key)!).push(i); } });
    const inside = (s: [number, number][], x: number, y: number) => {
      let sign = 0;
      for (let i = 0; i < s.length; i++) { const [ax, ay] = s[i]!, [bx, by] = s[(i + 1) % s.length]!, cr = (bx - ax) * (y - ay) - (by - ay) * (x - ax), l = Math.hypot(bx - ax, by - ay) || 1;
        if (Math.abs(cr / l) < 0.03) return false;                   // on the outline: not hidden by this face
        const sg = Math.sign(cr); if (!sign) sign = sg; else if (sg !== sign) return false; }
      return true;
    };
    const hidden = (x: number, y: number, d: number) => {
      for (const i of grid.get(Math.floor(x / G) + "," + Math.floor(y / G)) ?? []) {
        const f = this.faces[i]!; if (x < f.bb[0] || x > f.bb[2] || y < f.bb[1] || y > f.bb[3]) continue;
        if (f.A * x + f.B * y + f.C > d + 3 && inside(f.s, x, y)) return true;
      }
      return false;
    };
    for (const e of this.edges) {
      const p = this.P(...e.a), q = this.P(...e.b), da = this.depth(e.a), db = this.depth(e.b), L = Math.hypot(q[0] - p[0], q[1] - p[1]);
      const n = Math.max(1, Math.ceil(L / step)); let runStart = 0, runHid = hidden(p[0], p[1], da);
      const flush = (t1: number, hid: boolean) => {
        const a: [number, number] = [p[0] + (q[0] - p[0]) * runStart, p[1] + (q[1] - p[1]) * runStart], b: [number, number] = [p[0] + (q[0] - p[0]) * t1, p[1] + (q[1] - p[1]) * t1];
        if (!hid) c.line(a[0], a[1], b[0], b[1], e.layer); else if (e.dash && Math.hypot(b[0] - a[0], b[1] - a[1]) > 0.3) k.dashed(a[0], a[1], b[0], b[1], e.layer, 1);
      };
      for (let i = 1; i <= n; i++) {
        const t = i / n, h = hidden(p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, da + (db - da) * t);
        if (h !== runHid) { const tm = (i - 0.5) / n; flush(tm, runHid); runStart = tm; runHid = h; }
      }
      flush(1, runHid);
    }
  }
}

/** 3D view of the long wall as on the client PW-02(M): an isometric hidden-line view of the real solids, seen from the inner
 *  (corbel) face with the length running down to the right — wall, corbel with chamfer, erection-sleeve blocks with their
 *  40Ø holes, N1 anchors, N4 inserts, ducts (hidden, dashed) ending in holes on the end face, end loops, T10 U-bar legs. */
function wall3d(k: Kit, c: Ctx, w: PtWall, g: PtGeo, x0: number, y0: number, bw: number, bh: number) {
  const { len, h, t } = w, cs = w.corbel[0]!, ce = len - w.corbel[2]!, cos = Math.cos(Math.PI / 6);
  const raw = (x: number, y: number, z: number): [number, number] => [(x + y) * cos, -z + (x - y) * 0.5];
  const ext: [number, number][] = [raw(0, -UBAR_PROJ, 0), raw(len, -UBAR_PROJ, 0), raw(0, t, h + 80), raw(len, t, h), raw(0, -UBAR_PROJ, h), raw(len, t, 0)];
  const minX = Math.min(...ext.map(p => p[0])), maxX = Math.max(...ext.map(p => p[0])), minY = Math.min(...ext.map(p => p[1])), maxY = Math.max(...ext.map(p => p[1]));
  const sz = Math.min(bw / (maxX - minX), bh / (maxY - minY));
  const ox = x0 + (bw - (maxX - minX) * sz) / 2, oy = y0 + (bh - (maxY - minY) * sz) / 2;
  const S = new Hlr((x, y, z) => { const [a, b] = raw(x, y, z); return [ox + (a - minX) * sz, oy + (b - minY) * sz]; });
  const zc = h - CORBEL_H, zf = h - CORBEL_FLAT, zb = h - SLEEVE_TOP - SLEEVE_H, TH = "CONCRETE-THIN", MED = "CONCRETE-MED";
  // solids
  S.box(0, 0, 0, len, t, h);
  const ret = !w.long && w.v30 ? PT30_RETURN : 0;                           // v30 short wall: returns at both ends
  if (ret) { S.box(0, -ret, 0, g.T, 0, h); S.box(len - g.T, -ret, 0, len, 0, h); }
  S.prism([[0, h], [-CORBEL_P, h], [-CORBEL_P, zf], [0, zc]], cs, ce);
  w.sleeves.forEach(xb => S.box(xb - SLEEVE_W / 2, -CORBEL_P, zb, xb + SLEEVE_W / 2, 0, zf));
  // details on the solids
  w.sleeves.forEach(xb => S.circle([xb, -CORBEL_P, h - SLEEVE_HOLE], 20, "y", MED));
  w.lifts.forEach(x => { S.cyl([x - 22, t / 2, h], [x - 22, t / 2, h + 45], 5, MED, { solid: false }); S.cyl([x + 22, t / 2, h], [x + 22, t / 2, h + 45], 5, MED, { solid: false }); S.circle([x, t / 2, h + 45], 22, "y", MED); });
  w.lifts.forEach(x => [630, h - 775].forEach(zz => { const z = h - zz; S.edge([x - 30, 0, z - 15], [x + 30, 0, z - 15], MED); S.edge([x + 30, 0, z - 15], [x + 30, 0, z + 15], MED); S.edge([x + 30, 0, z + 15], [x - 30, 0, z + 15], MED); S.edge([x - 30, 0, z + 15], [x - 30, 0, z - 15], MED); }));
  // ducts: 30Ø tubes inside the wall (hidden → dashed), open on the end face
  if (w.long) g.ducts.forEach(zz => { S.cyl([w.ductEnd, t / 2, h - zz], [len - w.ductEnd, t / 2, h - zz], 15, TH, { dash: true, solid: false }); S.circle([len, t / 2, h - zz], 15, "x", MED); });
  else g.ducts.forEach(zz => [w.ductEnd, len - w.ductEnd].forEach(x => S.circle([x, -ret, h - zz], 15, "y", MED)));   // ducts open on the return tips
  // end loops at the top corners beside the corbel (bars projecting from the inner face)
  if (w.long) [[20, 160], [len - 160, len - 20]].forEach(([a, b]) => [h - 45, h - 95, h - 145].forEach(z => {
    S.cyl([a!, 0, z], [a!, -70, z], 5, TH); S.cyl([a!, -70, z], [b!, -70, z], 5, TH); S.cyl([b!, -70, z], [b!, 0, z], 5, TH);
  }));
  // T10 U-bar legs projecting 500 from the inner face at both leg levels, evenly along the foot (as in the client's 3D)
  const x0b = ret ? g.T + 40 : 40, legLo = w.legs[0]!, legHi = w.legs[0]! + w.legs[1]!, nB = Math.max(1, Math.round((len - 2 * x0b) / 100));
  for (let i = 0; i <= nB; i++) { const x = x0b + ((len - 2 * x0b) * i) / nB; [legLo, legHi].forEach(z => S.cyl([x, 0, z], [x, -UBAR_PROJ, z], 6, TH, { cap1: true })); }
  S.render(k, c);
}

// ---------------------------------------------------------------- reinforcement drawing helpers (client style)
/** A bar drawn as on the client sheets: centreline (sheet mm) with rounded bends, two outlines dia apart, closed ends. */
function tubePath(k: Kit, pts: [number, number][], dia: number, R: number | number[], layer = "CONCRETE-THIN") {
  if (pts.length < 2) return;
  const line: [number, number][] = [pts[0]!];
  for (let i = 1; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i - 1]!, [bx, by] = pts[i]!, [cx, cy] = pts[i + 1]!;
    const l1 = Math.hypot(bx - ax, by - ay), l2 = Math.hypot(cx - bx, cy - by); if (l1 < 1e-6 || l2 < 1e-6) continue;
    const rr = Math.min(Array.isArray(R) ? (R[i - 1] ?? 0) : R, l1 / 2, l2 / 2), u1 = [(bx - ax) / l1, (by - ay) / l1], u2 = [(cx - bx) / l2, (cy - by) / l2];
    const s0 = [bx - u1[0]! * rr, by - u1[1]! * rr], s1 = [bx + u2[0]! * rr, by + u2[1]! * rr];
    for (let j = 0; j <= 6; j++) { const t = j / 6, q0 = [s0[0]! + (bx - s0[0]!) * t, s0[1]! + (by - s0[1]!) * t], q1 = [bx + (s1[0]! - bx) * t, by + (s1[1]! - by) * t];
      line.push([q0[0]! + (q1[0]! - q0[0]!) * t, q0[1]! + (q1[1]! - q0[1]!) * t]); }
  }
  line.push(pts[pts.length - 1]!);
  const o = dia / 2, side = (sg: number) => line.map((p, i) => {
    const a = line[Math.max(0, i - 1)]!, b = line[Math.min(line.length - 1, i + 1)]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [p[0] - ((b[1] - a[1]) / l) * o * sg, p[1] + ((b[0] - a[0]) / l) * o * sg] as [number, number];
  });
  const L1 = side(1), L2 = side(-1);
  k.poly(L1, layer); k.poly(L2, layer); k.poly([L1[0]!, L2[0]!], layer); k.poly([L1[L1.length - 1]!, L2[L2.length - 1]!], layer);
}
/** Client-style bar mark: bubble with the count text to its right; leader (polyline through `via`) ends in an open arrow. */
function markTag(k: Kit, c: Ctx, bx: number, by: number, mark: string, label: string, via: [number, number][], from: "bubble" | "text" = "bubble") {
  const r = 2.6; k.circle(bx, by, r, "SHEET"); k.tx(bx, by + 0.95, 2.4, mark, "c"); k.tx(bx + r + 1.2, by + 1, 2.4, label);
  if (!via.length) return;
  const first = via[0]!, start: [number, number] = from === "text" ? [bx + r + 1.6 + k.tw(label, 2.4), by] : [first[0] < bx ? bx - r : bx + r, by];
  const path = [start, ...via];
  path.slice(1).forEach((p, i) => c.line(path[i]![0], path[i]![1], p[0], p[1], "DIMS"));
  const [ax, ay] = path[path.length - 2]!, [tx2, ty2] = path[path.length - 1]!, l = Math.hypot(tx2 - ax, ty2 - ay) || 1, ux = (tx2 - ax) / l, uy = (ty2 - ay) / l;
  [0.28, -0.28].forEach(a => { const ca = Math.cos(a), sa = Math.sin(a); c.line(tx2, ty2, tx2 - 1.8 * (ux * ca - uy * sa), ty2 - 1.8 * (ux * sa + uy * ca), "DIMS"); });
}
/** Client-style bar rail: line with a crossed tick at every bar position. */
function barRail(c: Ctx, x0: number, y0: number, x1: number, y1: number, at: number[]) {
  c.line(x0, y0, x1, y1, "DIMS");
  const vert = Math.abs(x1 - x0) < Math.abs(y1 - y0);
  at.forEach(p => {
    const x = vert ? x0 : p, y = vert ? p : y0;
    if (vert) c.line(x - 1.1, y, x + 1.1, y, "DIMS"); else c.line(x, y - 1.1, x, y + 1.1, "DIMS");
    c.line(x - 0.8, y + 0.8, x + 0.8, y - 0.8, "DIMS");
  });
}

/** PW-02(R) as on the client sheet: elevation reinforcement, section reinf 1 and 2, rebar shape legend. */
function ptLongReinf(r: Run, mark: string, c: Ctx, g: PtGeo, w: PtWall) {
  const k = K(c, w.scale), s = k.k, { len, h, t } = w, cov = 40, TH = "CONCRETE-THIN", BO = "BAR-OUTLINE";
  const L = (m: string, n: number) => lab(r, mark, m, n, "PW-02");
  const bars = barsOf(r, mark), cnt = (m: string, d: number) => pick(bars, m)?.count ?? d;
  const ex = 52, ey = 44, X = (m: number) => ex + m * s, Y = (m: number) => ey + m * s;
  const cs = w.corbel[0]!, ce = len - w.corbel[2]!, zb = SLEEVE_TOP + SLEEVE_H;
  // customer openings: bars stop 40 short of them
  const blocks = w.openings.map(o => ({ x0: o.x0 - cov, x1: o.x0 + o.w + cov, z0: h - (o.y0 + o.h) - cov, z1: h - o.y0 + cov }));
  const clip = (a: number, b: number, cuts: [number, number][]) => { let segs: [number, number][] = [[a, b]]; for (const [p, q] of cuts) segs = segs.flatMap(([u, v]) => (q <= u || p >= v ? [[u, v]] : [...(p > u ? [[u, p]] : []), ...(q < v ? [[q, v]] : [])]) as [number, number][]); return segs.filter(([u, v]) => v - u > 1); };
  const tH = (z: number, a: number, b: number, d = 8) => clip(a, b, blocks.filter(o => z > o.z0 && z < o.z1).map(o => [o.x0, o.x1])).forEach(([u, v]) => tubePath(k, [[X(u), Y(z)], [X(v), Y(z)]], d * s, 0, BO));
  const tV = (x: number, a: number, b: number, d = 8) => clip(a, b, blocks.filter(o => x > o.x0 && x < o.x1).map(o => [o.z0, o.z1])).forEach(([u, v]) => tubePath(k, [[X(x), Y(u)], [X(x), Y(v)]], d * s, 0, BO));

  // ---- ELEVATION REINF
  k.rect(X(0), Y(0), len * s, h * s, TH);
  k.rect(X(cs), Y(0), (ce - cs) * s, CORBEL_H * s, TH);                                   // corbel outline
  w.sleeves.forEach(xb => { k.rect(X(xb - SLEEVE_W / 2), Y(SLEEVE_TOP), SLEEVE_W * s, SLEEVE_H * s, TH); k.circle(X(xb), Y(SLEEVE_HOLE), 20 * s, TH); });
  // mesh: B T8 @400 verticals (one face shown; the other face is behind), B1 T8 @200 horizontals down through the U-bar zone
  const nB = Math.max(2, Math.round(cnt("B", 18) / 2)), bx = Array.from({ length: nB }, (_, i) => cov + ((len - 2 * cov) * i) / (nB - 1));
  bx.forEach(x => tV(x, cov, h - cov));
  const b1z: number[] = []; for (let z = h - cov; z >= zb + 50; z -= w.v30 ? 150 : 200) b1z.push(z);   // 30 KL: B1 @150
  b1z.forEach(z => tH(z, cov, len - cov));
  // top band (client): four T10 bars (G / E1) at 58, 126, 135, 150 from the top running the full panel length to both ends,
  // a short end bar 25 in from each end through the top band
  const TOPZ = [58, 126, 135, 150];
  TOPZ.forEach(z => tH(z, 0, len, 10));
  [25, len - 25].forEach(x => tV(x, 44, 530, 10));
  // A T8 links in the top band: spread along the whole wall (client: ~180 from each end, ~150 apart), down to 530
  const nA = cnt("A", 22); for (let i = 0; i < nA; i++) { const x = 180 + ((len - 360) * i) / Math.max(1, nA - 1); tV(x, 44, 530); }
  // erection sleeves: I T12 bars either side of the hole, I1 T12 hairpin round it, side bars, short bar under the block
  w.sleeves.forEach(xb => {
    [240, 300].forEach(z => tH(z, xb - 415, xb + 415, 12));
    tubePath(k, [[X(xb - 42), Y(305)], [X(xb - 42), Y(238)], [X(xb + 42), Y(238)], [X(xb + 42), Y(305)]], 12 * s, 42 * s, BO);
    [xb - 62, xb + 62].forEach(x => tV(x, 205, 447, 12));
    tH(376, xb - 90, xb + 90, 12);
  });
  // lifting inserts: N1 anchors standing above the top at the lifting points, N4 inserts at 630 and 775 above the foot
  w.lifts.forEach(x => { k.rect(X(x) - 0.3, Y(0) - 1.4, 0.6, 1.4, TH); [630, h - 775].forEach(z => k.rect(X(x) - 0.55, Y(z) - 0.17, 1.1, 0.34, TH)); });
  // U-bar zone, drawn as on the mould elevation
  {
    const bw = 10 * s, legLo = w.legs[0]!, legHi = w.legs[0]! + w.legs[1]!;
    const ub = (x: number) => { const xa = X(x) - bw / 2, xb2 = X(x) + bw / 2, y0 = Y(h - (UBAR_ZONE - 100)), y1 = Y(h - legLo);
      c.line(xa, y0, xa, y1, BO); c.line(xb2, y0, xb2, y1, BO); c.line(xa, y0, xb2, y0, BO);
      for (let d = 0; d <= 0.9; d += 0.15) c.line(xa, y1 - d, xb2, y1 - d, TH);
      for (let d = 0; d <= 0.3; d += 0.15) c.line(xa, Y(h - legHi) + d, xb2, Y(h - legHi) + d, TH); };
    const edge = (x: number) => tubePath(k, [[X(x), Y(h - 740)], [X(x), Y(h - 40)]], bw, 0, BO);
    ub(40); ub(len - 40);
    let x = 0; w.ubar.forEach((seg, i) => { if (i % 2 === 1) { edge(x); edge(x + seg); } else if (i > 0 && i < w.ubar.length - 1) for (let b = x + 40; b <= x + seg - 40 + 0.5; b += 100) ub(b); x += seg; });
  }
  // customer opening trimmers
  const rows: string[][] = [];
  w.openings.forEach((o, i) => {
    if (o.type === "circle") k.circle(X(o.x0 + o.w / 2), Y(h - o.y0 - o.h / 2), (o.w / 2) * s); else k.poly((openingOutline(o) ?? []).map(([x, y]) => [X(x), Y(h - y)] as [number, number]));
    const yT = h - Math.min(h - cov, o.y0 + o.h + 50), yB = h - Math.max(cov, o.y0 - 50);
    const xa = Math.max(cov, o.x0 - o.anch), xb2 = Math.min(len - cov, o.x0 + o.w + o.anch);
    tH(yT, xa, xb2, 12); tH(yB, xa, xb2, 12);
    tubePath(k, [[X(Math.max(cov, o.x0 - 50)), Y(yT - o.anch)], [X(Math.max(cov, o.x0 - 50)), Y(yB + o.anch)]], 12 * s, 0);
    tubePath(k, [[X(Math.min(len - cov, o.x0 + o.w + 50)), Y(yT - o.anch)], [X(Math.min(len - cov, o.x0 + o.w + 50)), Y(yB + o.anch)]], 12 * s, 0);
    k.tx(X(xb2) + 1, Y(yT) - 0.5, 1.9, `TR-T${i + 1}/B${i + 1}/S${i + 1}`);
    trimmerBars(o, i).forEach(([m, d, n, Lg]) => rows.push([m, `T${d}`, String(n), String(Lg), `${o.ref.replace("OP", "O")} ${openingSize(o)}`]));
  });
  // rails as on the client: top B -(9) -T8 at both ends, T8 @400 mm; left B1 -(17) -T8 (rotated), T8 @200 mm
  const ry = Y(0) - 16, rx = X(0) - 18;
  barRail(c, X(0), ry, X(len), ry, bx.map(X));
  k.tx(X(len / 2), ry - 2, 2.2, w.v30 ? "T8 @300 mm" : "T8 @400 mm", "c");
  const lb = L("B", 9);
  markTag(k, c, X(0) - 4 - k.tw(lb, 2.4) - 6.4, ry, "B", lb, []); markTag(k, c, X(len) + 4.5, ry, "B", lb, []);
  const zr = [...b1z, ...TOPZ].sort((a2, b2) => a2 - b2);
  barRail(c, rx, Y(0), rx, Y(h), zr.map(Y));
  { const lab1 = L("B1", 17), yb = Y(h) + 6 + k.tw(lab1, 2.4) + 4.5;
    k.circle(rx, yb, 2.6, "SHEET"); k.tx(rx, yb + 0.95, 2.4, "B1", "c");
    c.text(rx + 1.2, yb - 3.6, 2.4, lab1, "TEXT@90");
    const sp = w.v30 ? "T8 @150 mm" : "T8 @200 mm"; c.text(rx - 1.4, Y(h / 2) + k.tw(sp, 2.2) / 2, 2.2, sp, "TEXT@90"); }
  // C at the foot: bubble + text, leader from the text to the last bar
  { const lc = L("C", 9), cx2 = X(len * 0.42), cy2 = Y(h) + 7; markTag(k, c, cx2, cy2, "C", lc, [[X(len * 0.93) - 4, cy2], [X(len * 0.93), Y(h - 45)]], "text"); }
  // section marks: cut 1 (top, with the thick end mark at the foot), cut 2 (right, thick end mark at the left)
  const c1 = X(len * 0.78), c2 = Y(h * 0.3);
  k.cut(c1 + 6.5, Y(0) - 6, "1", "left");                       // arrow tip on the cut line k.fill(c1 - 0.7, Y(h) + 1.2, 1.4, 6);
  k.cut(X(len) + 10, c2 - 6.5, "2", "down"); k.fill(X(0) - 13, c2 - 0.7, 8, 1.4);
  k.title(X(len * 0.2), Y(h) + 20, "A", "ELEVATION REINF", "1 : 30");

  // ---- SECTION REINF 1 (cut through the sleeve block)
  const qx = ex + len * s + 38, Q = (m: number) => qx + m * s;
  k.rect(Q(0), Y(0), t * s, h * s, TH);
  k.rect(Q(-CORBEL_P), Y(0), CORBEL_P * s, zb * s, TH);
  c.line(Q(-CORBEL_P), Y(CORBEL_FLAT), Q(0), Y(CORBEL_H), TH);
  k.rect(Q(t / 2) - 0.8, Y(0) - 1.8, 1.6, 1.8, TH); k.circle(Q(t / 2), Y(0) - 0.9, 0.3, TH);
  // bars as on the client section (x from the inner face, z from the top):
  //  B T8 at 42 and 88 from the inner face, full height; B1 as dots between them; ducts (30Ø) on the duct line
  const Pq = (pts: [number, number][], d: number, rr = 15) => tubePath(k, pts.map(([x, z]) => [Q(x), Y(z)] as [number, number]), d * s, rr * s, BO);
  const dot = (x: number, z: number, d = 10) => { k.circle(Q(x), Y(z), (d / 2) * s, TH); k.fill(Q(x) - (d / 3) * s, Y(z) - (d / 3) * s, (2 * d / 3) * s, (2 * d / 3) * s); };
  [42, 88].forEach(x => Pq([[x, cov], [x, h - cov]], 8, 0));
  b1z.forEach(z => dot(65, z, 8));
  g.ducts.forEach(z => k.circle(Q(t / 2), Y(z), 15 * s, TH));
  // A T8 (Shape 10): outer leg up, over the corbel top, down its outer side, diagonal back into the wall, down to 640
  Pq([[70, 550], [70, 45], [-80, 45], [-80, 115], [40, 165], [40, 640]], 8);
  // G T10 longitudinal bars inside the A link (dots)
  ([[-65, 55], [-11, 55], [52, 55], [-65, 117], [-11, 137]] as [number, number][]).forEach(([x, z]) => dot(x, z));
  // E1 T10 stirrup round the lower corbel, tail turned down into the wall; cross bars with end dots
  Pq([[62, 380], [62, 195], [-93, 195], [-93, 376], [28, 376], [28, 640]], 10);
  [215, 279, 345].forEach(z => { Pq([[-93, z], [45, z]], 8, 0); dot(-97, z); dot(45, z); });
  // I1 T12 near the outer face, I T12 inside the cage
  Pq([[80, 37], [80, 390]], 12, 0);
  Pq([[12, 215], [12, 380]], 12, 0);
  // N4 inserts: short stubs out of the inner face
  [630, h - 775].forEach(z => Pq([[-50, z], [0, z]], 8, 0));
  // U-bars and the square bend, as on the mould section
  { const lx1 = w.legX[0]!, lx2 = lx1 + w.legX[1]!, legLo = w.legs[0]!, legHi = legLo + w.legs[1]!, ub0 = UBAR_ZONE - 100;
    const P = (pts: [number, number][]) => tubePath(k, pts.map(([x, z]) => [Q(x), Y(h - z)] as [number, number]), 10 * s, 20 * s, BO);
    P([[lx1, ub0], [lx1, legHi], [-UBAR_PROJ, legHi]]); P([[lx2, ub0], [lx2, legLo], [-UBAR_PROJ, legLo]]);
    P([[lx2 + 12, legHi + 10], [t + 115, legHi + 10], [t + 115, 40], [lx1, 40], [lx1, legLo - 5]]); }
  // labels where the client puts them
  const R = Q(t) + 26, Lx = Q(-CORBEL_P) - 30, zB1 = b1z.reduce((a2, z) => (Math.abs(z - h * 0.27) < Math.abs(a2 - h * 0.27) ? z : a2), b1z[0]!);
  markTag(k, c, R, Y(0) - 8, "A", L("A", 22), [[Q(-40), Y(0) - 8], [Q(-40), Y(45)]]);
  markTag(k, c, Lx, Y(117), "G", L("G", 2), [[Q(-65) - 0.4, Y(117)]], "text");
  markTag(k, c, Lx, Y(300), "E1", L("E1", 2), [[Q(-93) - 0.3, Y(315)]], "text");
  markTag(k, c, R, Y(222), "I1", L("I1", 2), [[Q(80) + 0.4, Y(222)]]);
  markTag(k, c, R, Y(430), "I", L("I", 2), [[R - 6, Y(323)], [Q(12) + 0.4, Y(323)]]);
  markTag(k, c, R, Y(zB1), "B1", L("B1", 17), [[Q(65) + 0.3, Y(zB1)]]);
  markTag(k, c, Lx, Y(h * 0.45), "B", L("B", 9), [[Q(42) - 0.3, Y(h * 0.45)]], "text");
  markTag(k, c, Q(t) + 14, Y(h) + 9, "C", L("C", 9), [[Q(t / 2) - 2, Y(h) + 9], [Q(t / 2) - 2, Y(h - 40)]]);
  k.title(Q(-UBAR_PROJ) + 4, Y(h) + 20, "1", "SECTION REINF", "1 : 30");

  // ---- SECTION REINF 2 (plan cut): grout-notch ends, B1 along the middle, B rows at both faces
  const py = Y(h) + 44, P2 = (m: number) => py + m * s;
  { const nd = w.ductEnd, fl = 45, ed = Math.max(5, (t - fl - 2 * nd) / 2);
    const end = (x0: number, d: number): [number, number][] => [[x0, 0], [x0, ed], [x0 + d * nd, ed + nd], [x0 + d * nd, ed + nd + fl], [x0, t - ed], [x0, t]];
    k.poly([...end(0, 1).reverse(), ...end(len, -1)].map(([x, y]) => [X(x), P2(y)] as [number, number]), TH);
    c.line(X(0), P2(0), X(len), P2(0), TH); c.line(X(0), P2(t), X(len), P2(t), TH); }
  tubePath(k, [[X(nd2(w)), P2(t / 2)], [X(len - nd2(w)), P2(t / 2)]], 8 * s, 0);
  bx.forEach(x => [cov, t - cov].forEach(y => k.rect(X(x) - 0.25, P2(y) - 0.25, 0.5, 0.5, TH)));
  const bA = bx[Math.min(2, bx.length - 1)]!, bB = bx[Math.min(3, bx.length - 1)]!, bC = bx[Math.min(4, bx.length - 1)]!;
  k.circle(X(bA), P2(cov), 0.6, TH); k.circle(X(bB), P2(t - cov), 0.6, TH);
  markTag(k, c, X(bA) + 9, py - 9, "B", L("B", 9), [[X(bA), py - 9], [X(bA), P2(cov) - 0.6]]);
  markTag(k, c, X(bC) + 9, py - 9, "B1", L("B1", 17), [[X(bC), py - 9], [X(bC), P2(t / 2)]]);
  markTag(k, c, X(bB) - 26, P2(t) + 8, "B", L("B", 9), [[X(bB), P2(t) + 8], [X(bB), P2(t - cov) + 0.6]], "text");
  k.title(X(len * 0.25), P2(t) + 20, "2", "SECTION REINF", "1 : 30");

  // rebar shape legend (client), trimmer table when there are openings
  shapeLegend(k, c, 262, 14, ["M_00", "M_17A", "Shape 10"]);
  if (rows.length) k.table(262, 84, `Trimmer Bars For ${mark}`, ["Mark", "Dia", "No.", "Length", "Opening"], [14, 9, 8, 12, 22], rows);
}
/** PW-01(R) as on the client sheet: elevation reinforcement, section reinf 1 and 2, U-bar detail 3. */
function ptShortReinf(r: Run, mark: string, c: Ctx, g: PtGeo, w: PtWall) {
  const k = K(c, w.scale), s = k.k, { len, h, t } = w, cov = 40, TH = "CONCRETE-THIN", BO = "BAR-OUTLINE";
  const L = (m: string, n: number) => lab(r, mark, m, n, "PW-01"), M = (m: string, n: number) => mk(r, "PW-01", m, n), v30 = w.v30;
  const bars = barsOf(r, mark), cnt = (m: string, d: number) => pick(bars, m)?.count ?? d;
  const ex = 52, ey = 50, X = (m: number) => ex + m * s, Y = (m: number) => ey + m * s;
  const cs = w.corbel[0]!, ce = len - w.corbel[2]!;
  const blocks = w.openings.map(o => ({ x0: o.x0 - cov, x1: o.x0 + o.w + cov, z0: h - (o.y0 + o.h) - cov, z1: h - o.y0 + cov }));
  const clip = (a: number, b: number, cuts: [number, number][]) => { let segs: [number, number][] = [[a, b]]; for (const [p, q] of cuts) segs = segs.flatMap(([u, v]) => (q <= u || p >= v ? [[u, v]] : [...(p > u ? [[u, p]] : []), ...(q < v ? [[q, v]] : [])]) as [number, number][]); return segs.filter(([u, v]) => v - u > 1); };
  const tH = (z: number, a: number, b: number, d = 8) => clip(a, b, blocks.filter(o => z > o.z0 && z < o.z1).map(o => [o.x0, o.x1])).forEach(([u, v]) => tubePath(k, [[X(u), Y(z)], [X(v), Y(z)]], d * s, 0, BO));
  const tV = (x: number, a: number, b: number, d = 8) => clip(a, b, blocks.filter(o => x > o.x0 && x < o.x1).map(o => [o.z0, o.z1])).forEach(([u, v]) => tubePath(k, [[X(x), Y(u)], [X(x), Y(v)]], d * s, 0, BO));

  // ---- ELEVATION REINF
  k.rect(X(0), Y(0), len * s, h * s, TH);
  k.rect(X(cs), Y(0), (ce - cs) * s, CORBEL_H * s, TH);
  // D T8 @200 verticals (75 in from the ends), C T8 @150 horizontals over the full height
  const nD = v30 ? Math.max(2, cnt("D1", 14)) : Math.max(2, Math.round(cnt("D", 20) * 14 / 20)), dx = Array.from({ length: nD }, (_, i) => 75 + ((len - 150) * i) / (nD - 1));
  dx.forEach(x => tV(x, cov, h - cov));
  const nC = Math.max(2, cnt("C", 22)), cz = Array.from({ length: nC }, (_, i) => 47 + ((h - 94) * i) / (nC - 1));
  cz.forEach(z => tH(z, 25, len - 25));
  // end bars (client, as in U-bar detail 3): two T10 verticals at each end, 43 and 107 in, from the foot to the top
  [43, 107, len - 107, len - 43].forEach(x => tV(x, cov, h - cov, 10));
  // top band: G T10 pair, B T8 links from ~300 in at each end down to 480
  [117, 142].forEach(z => tH(z, 96, len - 96, 10));
  const nBl = cnt("B", 17); for (let i = 0; i < nBl; i++) tV(300 + ((len - 600) * i) / Math.max(1, nBl - 1), 47, 480);
  // duct-end bars at every duct level, both ends (client): two straight T10 bars 23 either side of the duct from 20 to 380 in,
  // each with a small round hook at the panel end, and a vertical ∩ hairpin (legs 43 / 107 in) over them, ~150 deep
  g.ducts.forEach(z => [0, 1].forEach(e => {
    const sg = e ? -1 : 1, xa = e ? len : 0, at = (d: number) => xa + sg * d;
    [z - 23, z + 23].forEach(zz => { tubePath(k, [[X(at(20)), Y(zz)], [X(at(380)), Y(zz)]], 10 * s, 0, BO); k.circle(X(at(14)), Y(zz), 6 * s, TH); });
    tubePath(k, [[X(at(43)), Y(z + 130)], [X(at(43)), Y(z - 32)], [X(at(107)), Y(z - 32)], [X(at(107)), Y(z + 130)]], 10 * s, 32 * s, BO);
  }));
  // lifting inserts: N1 on top, N4 at 630 and 775 above the foot
  w.lifts.forEach(x => { k.rect(X(x) - 0.3, Y(0) - 1.4, 0.6, 1.4, TH); [630, h - 775].forEach(z => k.rect(X(x) - 0.55, Y(z) - 0.17, 1.1, 0.34, TH)); });
  // U-bar zone as on the mould elevation (no end bars on the short wall)
  {
    const bw = 10 * s, legLo = w.legs[0]!, legHi = w.legs[0]! + w.legs[1]!;
    const ub = (x: number) => { const xa = X(x) - bw / 2, xb2 = X(x) + bw / 2, y0 = Y(h - (UBAR_ZONE - 100)), y1 = Y(h - legLo);
      c.line(xa, y0, xa, y1, BO); c.line(xb2, y0, xb2, y1, BO); c.line(xa, y0, xb2, y0, BO);
      for (let d = 0; d <= 0.9; d += 0.15) c.line(xa, y1 - d, xb2, y1 - d, TH);
      for (let d = 0; d <= 0.3; d += 0.15) c.line(xa, Y(h - legHi) + d, xb2, Y(h - legHi) + d, TH); };
    const edge = (x: number) => tubePath(k, [[X(x), Y(h - 740)], [X(x), Y(h - 40)]], bw, 0, BO);
    let x = 0; w.ubar.forEach((seg, i) => { if (i % 2 === 1) { edge(x); edge(x + seg); } else if (i > 0 && i < w.ubar.length - 1) for (let b = x + 40; b <= x + seg - 40 + 0.5; b += 100) ub(b); x += seg; });
  }
  // customer opening trimmers
  const rows: string[][] = [];
  w.openings.forEach((o, i) => {
    if (o.type === "circle") k.circle(X(o.x0 + o.w / 2), Y(h - o.y0 - o.h / 2), (o.w / 2) * s); else k.poly((openingOutline(o) ?? []).map(([x, y]) => [X(x), Y(h - y)] as [number, number]));
    const yT = h - Math.min(h - cov, o.y0 + o.h + 50), yB = h - Math.max(cov, o.y0 - 50);
    const xa = Math.max(cov, o.x0 - o.anch), xb2 = Math.min(len - cov, o.x0 + o.w + o.anch);
    tH(yT, xa, xb2, 12); tH(yB, xa, xb2, 12);
    tubePath(k, [[X(Math.max(cov, o.x0 - 50)), Y(yT - o.anch)], [X(Math.max(cov, o.x0 - 50)), Y(yB + o.anch)]], 12 * s, 0, BO);
    tubePath(k, [[X(Math.min(len - cov, o.x0 + o.w + 50)), Y(yT - o.anch)], [X(Math.min(len - cov, o.x0 + o.w + 50)), Y(yB + o.anch)]], 12 * s, 0, BO);
    k.tx(X(xb2) + 1, Y(yT) - 0.5, 1.9, `TR-T${i + 1}/B${i + 1}/S${i + 1}`);
    trimmerBars(o, i).forEach(([m, d, n, Lg]) => rows.push([m, `T${d}`, String(n), String(Lg), `${o.ref.replace("OP", "O")} ${openingSize(o)}`]));
  });
  // rails: two D rails over the top (both faces), two C rails on the left (both faces)
  const lD = L("D", 14), lCc = L("C", 22);
  // (30 KL: one D1 rail over the top, one C rail on the left)
  (v30 ? [Y(0) - 16] : [Y(0) - 24, Y(0) - 16]).forEach(ry => { barRail(c, X(0), ry, X(len), ry, dx.map(X)); markTag(k, c, X(len) + 4.5, ry, M("D", 14), lD, []); });
  k.tx(X(len * 0.45), Y(0) - (v30 ? 19 : 27), 2.2, "T8 @200 mm", "c");
  (v30 ? [X(0) - 24] : [X(0) - 32, X(0) - 24]).forEach(rx => {
    barRail(c, rx, Y(0), rx, Y(h), cz.map(Y));
    const yb = Y(h) + 6 + k.tw(lCc, 2.4) + 4.5;
    k.circle(rx, yb, 2.6, "SHEET"); k.tx(rx, yb + 0.95, 2.4, "C", "c"); c.text(rx + 1.2, yb - 3.6, 2.4, lCc, "TEXT@90");
  });
  c.text(X(0) - (v30 ? 26 : 34), Y(h / 2) + k.tw("T8 @150 mm", 2.2) / 2, 2.2, "T8 @150 mm", "TEXT@90");
  if (v30) {
    // client 30 KL: G -(2) -T10 at the top left with its leader into the top band; "T8 @150 mm" at the right to the C bars
    markTag(k, c, X(0) - 16, Y(0) - 9, "G", L("G", 2), [[X(96), Y(0) - 9], [X(96), Y(117) - 0.4]], "text");
    const zn = cz[Math.min(2, cz.length - 1)]!; c.line(X(len) + 0.6, Y(zn), X(len) + 6, Y(zn), "DIMS"); k.tx(X(len) + 7, Y(zn) + 0.8, 2.2, "T8 @150 mm");
  }
  // detail 3 marker: rounded box round a duct-end hairpin on the left, bubble 3 / PW-01(R)
  { const dz = g.ducts[Math.min(3, g.ducts.length - 1)]!, bx0 = X(-70), by0 = Y(dz - 160), bwid = 410 * s, bht = 360 * s, rr = 2;
    k.poly([[bx0 + rr, by0], [bx0 + bwid - rr, by0], [bx0 + bwid, by0 + rr], [bx0 + bwid, by0 + bht - rr], [bx0 + bwid - rr, by0 + bht], [bx0 + rr, by0 + bht], [bx0, by0 + bht - rr], [bx0, by0 + rr], [bx0 + rr, by0]], "DIMS");
    const bx = X(0) - 13, by = by0 + bht + 9;
    k.circle(bx, by, 3.6, "SHEET"); k.tx(bx, by - 0.4, 2.6, "3", "c"); c.line(bx - 3.6, by + 0.4, bx + 3.6, by + 0.4, "SHEET"); k.tx(bx, by + 3.4, 1.7, "PW-01(R)", "c");
    c.line(bx + 2.6, by - 2.6, bx0 + 1, by0 + bht - 1, "DIMS"); }
  // section marks (client): 1 at the top pointing left, 2 at the right pointing down; thick end marks
  const c1 = X(len * 0.79), c2 = Y(h * 0.39);
  k.cut(c1 + 6.5, Y(0) - 7, "1", "left"); k.fill(c1 - 0.7, Y(h) + 1.2, 1.4, 6);
  k.cut(X(len) + 10, c2 - 6.5, "2", "down"); k.fill(X(0) - 15, c2 - 0.7, 7, 1.4);
  k.title(X(len * 0.15), Y(h) + 24, "A", "ELEVATION REINF", "1 : 30");

  // ---- SECTION REINF 1
  const qx = 236, Q = (m: number) => qx + m * s;
  k.rect(Q(0), Y(0), t * s, h * s, TH);
  k.rect(Q(-CORBEL_P), Y(0), CORBEL_P * s, CORBEL_FLAT * s, TH);                           // corbel as a 125 × 150 box (client reinf section)
  k.rect(Q(t / 2) - 0.8, Y(0) - 1.8, 1.6, 1.8, TH); k.circle(Q(t / 2), Y(0) - 0.9, 0.3, TH);
  const Pq = (pts: [number, number][], d: number, rr = 15) => tubePath(k, pts.map(([x, z]) => [Q(x), Y(z)] as [number, number]), d * s, rr * s, BO);
  const dot = (x: number, z: number, d = 10) => { k.circle(Q(x), Y(z), (d / 2) * s, TH); k.fill(Q(x) - (d / 3) * s, Y(z) - (d / 3) * s, (2 * d / 3) * s, (2 * d / 3) * s); };
  const fx = v30 ? [37, 97] : [62, 122], cx2 = v30 ? [52, 83] : [77, 108];                    // 30 KL: 125 wall, bars 25 further in
  fx.forEach(x => Pq([[x, cov], [x, h - cov]], 8, 0));                                      // D both faces
  cz.forEach(z => cx2.forEach(x => dot(x, z, 8)));                                          // C as dots
  Pq([[134, 620], [134, 45], [-32, 45], [-32, 115], [112, 185], [112, 620]], 8);            // B link over the corbel
  ([[-16, 57], [41, 57], [-16, 115], [41, 140], [108, 57]] as [number, number][]).forEach(([x, z]) => dot(x, z));   // G dots
  [[-16, 57], [41, 57]].forEach(([x, z]) => k.circle(Q(x!), Y(z!), 13 * s, TH));          // the two labelled G bars, ringed
  [222, 273, 357].forEach(z => Pq([[55, z], [85, z]], 10, 0));                              // short cross bars near the top
  Pq([[130, 230], [130, 625]], 12, 0);                                                     // H1 T12 near the outer face
  [630, h - 775].forEach(z => Pq([[-15, z], [75, z]], 8, 0));                               // N4 inserts: from just outside the inner face ~75 into the wall
  { const lx1 = w.legX[0]!, lx2 = lx1 + w.legX[1]!, legLo = w.legs[0]!, legHi = legLo + w.legs[1]!, ub0 = UBAR_ZONE - 100;
    const P = (pts: [number, number][]) => tubePath(k, pts.map(([x, z]) => [Q(x), Y(h - z)] as [number, number]), 10 * s, 20 * s, BO);
    P([[lx1, ub0], [lx1, legHi], [-UBAR_PROJ, legHi]]); P([[lx2, ub0], [lx2, legLo], [-UBAR_PROJ, legLo]]);
    P([[lx1, legHi - 12], [lx1, 20], [lx1 + 55, 20]]); }                                  // client reinf section: no hook outside the wall
  const R = Q(t) + 22, Lx = Q(-CORBEL_P) - 26, zC = cz[Math.round(cz.length * 0.45)]!;
  markTag(k, c, Lx, Y(0) - 9, "G", L("G", 2), [[Q(-16), Y(0) - 9], [Q(-16), Y(57) - 0.4]], "text");
  markTag(k, c, R, Y(0) - 9, "G", L("G", 2), [[Q(41), Y(0) - 9], [Q(41), Y(57) - 0.4]]);
  markTag(k, c, Lx, Y(330), "B", L("B", 17), [[Q(10), Y(330)], [Q(10), Y(150)]], "text");
  markTag(k, c, R, Y(h * 0.33), M("D", 14), L("D", 14), [[Q(fx[1]!) + 0.3, Y(h * 0.33)]]);
  markTag(k, c, Lx, Y(zC), "C", L("C", 22), [[Q(cx2[0]!) - 0.3, Y(zC)]], "text");
  k.title(Q(-UBAR_PROJ) + 4, Y(h) + 24, "1", "SECTION REINF", "1 : 30");

  // ---- SECTION REINF 2 (plan cut): two C lines, D dots in two rows
  const py = Y(h) + 46, P2 = (m: number) => py + m * s;
  const cyL = v30 ? [37, 85] : [40, 82], dyL = v30 ? [25, 97] : [28, 72];
  if (v30) {
    // 30 KL: 125 wall with the 125 × 170 returns; C bars run round into the returns, D (3095) bars stand in the returns
    const T2 = g.T, RT = PT30_RETURN;
    k.poly(([[0, 0], [len, 0], [len, t + RT], [len - T2, t + RT], [len - T2, t], [T2, t], [T2, t + RT], [0, t + RT], [0, 0]] as [number, number][]).map(([x, y]) => [X(x), P2(y)] as [number, number]), TH);
    cyL.forEach((y, i) => { const e = i ? T2 - 40 : 40; tubePath(k, [[X(e), P2(t + RT - 25)], [X(e), P2(y)], [X(len - e), P2(y)], [X(len - e), P2(t + RT - 25)]], 8 * s, 30 * s, BO); });
    const dRet = [[40, t + 40], [85, t + 40], [62, t + RT - 30]] as [number, number][];
    [0, 1].forEach(e => dRet.forEach(([x, y]) => k.fill(X(e ? len - x : x) - 0.25, P2(y) - 0.25, 0.5, 0.5)));
    markTag(k, c, X(0) - 18, P2(t + RT) + 5, "D", L("D", 3), [[X(40) - 4, P2(t + RT) + 5], [X(40), P2(t + 40) + 0.4]], "text");
    markTag(k, c, X(len) + 6, P2(t + RT) + 5, "D", L("D", 3), [[X(len - 40) + 4, P2(t + RT) + 5], [X(len - 40), P2(t + 40) + 0.4]]);
  } else {
    k.rect(X(0), P2(0), len * s, t * s, TH);
    cyL.forEach(y => tubePath(k, [[X(25), P2(y)], [X(len - 25), P2(y)]], 8 * s, 0, BO));
  }
  dx.forEach(x => dyL.forEach(y => k.fill(X(x) - 0.2, P2(y) - 0.2, 0.4, 0.4)));
  const d3 = dx[Math.min(2, dx.length - 1)]!, cM = len * 0.57;
  k.circle(X(d3), P2(dyL[0]!), 0.6, TH);
  markTag(k, c, X(d3) - 26, py - 9, M("D", 14), L("D", 14), [[X(d3), py - 9], [X(d3), P2(dyL[0]!) - 0.6]], "text");
  markTag(k, c, X(cM) - 6, py - 9, "C", L("C", 22), [[X(cM), py - 7], [X(cM), P2(cyL[0]!) - 0.2]]);
  k.title(X(len * 0.2), P2(t) + (v30 ? 22 + PT30_RETURN * s : 22), "2", "SECTION REINF", "1 : 30");

  // ---- DETAIL 3: U-bar detail at the duct ends (1:15)
  { const q = 1 / 15, dx0 = 236, dy0 = 214, D = (x: number, z: number): [number, number] => [dx0 + x * q, dy0 + z * q];
    const zz = (y: number, x0: number, x1: number) => { const m = (x0 + x1) / 2; k.poly([D(x0, y), D(m - 30, y), D(m - 10, y - 30), D(m + 10, y + 30), D(m + 30, y), D(x1, y)], "DIMS"); };
    zz(-60, -50, 430); zz(410, -50, 430);
    c.line(...D(0, -60), ...D(0, 410), "CONCRETE-THIN");
    k.poly([D(430, -60), D(430, 150), D(400, 170), D(430, 190), D(430, 410)], "DIMS");
    k.rect(...D(25, -10), 75 * q, 70 * q, TH); k.circle(...D(63, 20), 15 * q, TH);
    [43, 107].forEach(x => tubePath(k, [D(x, -10), D(x, 330)], 10 * q, 0, BO));
    [0, 245].forEach(z => tubePath(k, [D(25, z), D(375, z)], 10 * q, 0, BO));
    k.tx(D(200, 0)[0] - 4, D(0, -90)[1], 2.6, "30Ø Duct");
    c.line(D(190, 0)[0] - 6, D(0, -95)[1], D(63, 0)[0], D(0, -95)[1], "DIMS"); c.line(D(63, 0)[0], D(0, -95)[1], ...D(63, 15), "DIMS");
    markTag(k, c, D(560, 0)[0], D(0, 110)[1], M("D4", 2), L("D4", 2), [[D(330, 110)[0], D(0, 110)[1]], [D(107, 160)[0] + 0.3, D(0, 160)[1]]]);
    markTag(k, c, D(560, 0)[0], D(0, 320)[1], M("D3", 2), L("D3", 2), [[D(250, 320)[0], D(0, 320)[1]], [D(250, 250)[0], D(0, 250)[1] + 0.3]]);
    k.title(dx0, dy0 + 430 * q + 10, "3", "U-BAR DETAIL", "1 : 15"); }
  if (rows.length) k.table(262, 14, `Trimmer Bars For ${mark}`, ["Mark", "Dia", "No.", "Length", "Opening"], [14, 9, 8, 12, 22], rows);
}

const nd2 = (w: PtWall) => w.ductEnd;

// ---------------------------------------------------------------- wall reinforcement
export function ptWallReinf(r: Run, mark: string, c: Ctx) {
  const g = ptGeometry(r), w = ptWall(g, mark, r), k = K(c, w.scale), s = k.k, { len, h, t } = w;
  if (w.long) return ptLongReinf(r, mark, c, g, w);
  return ptShortReinf(r, mark, c, g, w);
  const el = mark, esEl = w.long ? "PW-02" : "PW-01", cov = 40;
  const L = (m: string, n: number) => lab(r, el, m, n, esEl);
  const ex = 52, ey = 44, X = (m: number) => ex + m * s, Y = (m: number) => ey + m * s;
  k.rect(X(0), Y(0), len * s, h * s, "DIMS");
  const blocks = w.openings.map(o => ({ x0: o.x0 - cov, x1: o.x0 + o.w + cov, z0: h - (o.y0 + o.h) - cov, z1: h - o.y0 + cov }));
  const clip = (a: number, b: number, cuts: [number, number][]) => { let segs: [number, number][] = [[a, b]]; for (const [p, q] of cuts) segs = segs.flatMap(([u, v]) => (q <= u || p >= v ? [[u, v]] : [...(p > u ? [[u, p]] : []), ...(q < v ? [[q, v]] : [])]) as [number, number][]); return segs.filter(([u, v]) => v - u > 1); };
  const hBar = (z: number, a: number, b: number, dy = 0) => clip(a, b, blocks.filter(o => z > o.z0 && z < o.z1).map(o => [o.x0, o.x1])).forEach(([u, v]) => c.line(X(u), Y(z) + dy, X(v), Y(z) + dy, "REBAR-HORIZONTAL"));
  const vBar = (x: number, a: number, b: number, dx = 0) => clip(a, b, blocks.filter(o => x > o.x0 && x < o.x1).map(o => [o.z0, o.z1])).forEach(([u, v]) => c.line(X(x) + dx, Y(u), X(x) + dx, Y(v), "REBAR-VERTICAL"));
  // mesh: PW-01 C T8 @150 vertical (U-bars round the panel) + D T8 @200 horizontal; PW-02 B T8 @400 vertical per face + B1 T8 @200 horizontal
  const vSp = w.long ? 400 : 150, hSp = 200;
  for (let x = cov; x <= len - cov + 0.5; x += (len - 2 * cov) / Math.max(1, Math.round((len - 2 * cov) / vSp))) { vBar(x, cov, h - cov); vBar(x, cov, h - cov, 0.35); }
  for (let z = cov + 160; z <= h - cov + 0.5; z += hSp) hBar(z, cov, len - cov);
  [30, 70, 110].forEach(z => hBar(z, w.corbel[0]!, len - w.corbel[2]!));                   // corbel cage (G / A)
  for (let x = 100; x <= len - 100 + 0.5; x += 100) vBar(x, h - UBAR_ZONE, h - cov);       // bottom U-bars T10 @100
  w.sleeves.forEach(x0 => { k.rect(X(x0 - 70), Y(SLEEVE_TOP + 20), 140 * s, (SLEEVE_H - 40) * s, "REBAR-TRIMMER"); hBar(SLEEVE_TOP + 60, x0 - 250, x0 + 250); hBar(SLEEVE_TOP + 90, x0 - 250, x0 + 250); });
  if (!w.long) g.ducts.forEach(z => [0, 1].forEach(e => { const xa = e ? len - cov : cov, xb = e ? len - 320 : 320; c.line(X(xa), Y(z) - 0.4, X(xb), Y(z) - 0.4, "REBAR-TRIMMER"); c.line(X(xa), Y(z) + 0.4, X(xb), Y(z) + 0.4, "REBAR-TRIMMER"); }));
  // customer opening trimmers
  const rows: string[][] = [];
  w.openings.forEach((o, i) => {
    if (o.type === "circle") k.circle(X(o.x0 + o.w / 2), Y(h - o.y0 - o.h / 2), (o.w / 2) * s); else k.poly((openingOutline(o) ?? []).map(([x, y]) => [X(x), Y(h - y)] as [number, number]));
    const yT = h - Math.min(h - cov, o.y0 + o.h + 50), yB = h - Math.max(cov, o.y0 - 50);
    const xa = Math.max(cov, o.x0 - o.anch), xb = Math.min(len - cov, o.x0 + o.w + o.anch);
    c.line(X(xa), Y(yT), X(xb), Y(yT), "REBAR-TRIMMER"); c.line(X(xa), Y(yB), X(xb), Y(yB), "REBAR-TRIMMER");
    c.line(X(Math.max(cov, o.x0 - 50)), Y(yT - o.anch), X(Math.max(cov, o.x0 - 50)), Y(yB + o.anch), "REBAR-TRIMMER");
    c.line(X(Math.min(len - cov, o.x0 + o.w + 50)), Y(yT - o.anch), X(Math.min(len - cov, o.x0 + o.w + 50)), Y(yB + o.anch), "REBAR-TRIMMER");
    k.tx(X(xb) + 1, Y(yT) - 0.5, 1.9, `TR-T${i + 1}/B${i + 1}/S${i + 1}`);
    trimmerBars(o, i).forEach(([m, d, n, Lg]) => rows.push([m, `T${d}`, String(n), String(Lg), `${o.ref.replace("OP", "O")} ${openingSize(o)}`]));
  });
  if (w.long) {
    // client PW-02(R): B -(9) -T8 at both ends of the top rail (one per face), B1 -(17) -T8 @200 on the left, C -(9) -T8 at the foot
    rail(k, c, X(0), Y(0) - 10, len * s, Math.round((len - 2 * cov) / vSp) + 1, "B", L("B", 9), false, "T8 @400 mm", { both: L("B", 9) });
    rail(k, c, X(0) - 14, Y(0), h * s, Math.round(h / hSp), "B1", L("B1", 17), true, "T8 @200 mm");
    call(k, c, X(len * 0.72) - 12, Y(h) + 6, "C", L("C", 9), X(len * 0.72), Y(h - 60));
  } else {
    // client PW-01(R): D -(14) -T8 @200 on two rails (both faces), C -(22) -T8 @150 on two rails, detail 3 bubble at the duct-end hairpins
    rail(k, c, X(0), Y(0) - 16, len * s, 14, "D", L("D", 14), false, "T8 @200 mm");
    rail(k, c, X(0), Y(0) - 9, len * s, 14, "D", L("D", 14), false);
    rail(k, c, X(0) - 26, Y(0), h * s, 22, "C", L("C", 22), true, "T8 @150 mm", { atStart: true });
    rail(k, c, X(0) - 19, Y(0), h * s, 22, "C", L("C", 22), true);
    const dz = g.ducts[Math.floor(g.ducts.length / 2)]!;
    k.rect(X(-60), Y(dz - 150), 260 * s, 300 * s, "DIMS");
    const bx = X(-60) - 6, by = Y(dz + 150) + 9;
    k.circle(bx, by, 3.6, "SHEET"); k.tx(bx, by - 0.4, 2.6, "3", "c"); c.line(bx - 3.6, by + 0.4, bx + 3.6, by + 0.4, "SHEET"); k.tx(bx, by + 3.4, 1.7, "PW-01(R)", "c");
    c.line(bx + 2.6, by - 2.6, X(-60), Y(dz + 150), "DIMS");
  }
  k.cut(X(len * 0.8) + 6.5, Y(0) - 6, "1", "left"); k.cut(X(len) + 10, Y(h * 0.3) - 6.5, "2", "down");
  k.title(X(len * 0.2), Y(h) + 16, "A", "ELEVATION REINF", "1 : 30");

  // ---- SECTION REINF 1 (vertical) with corbel / U-bar labels
  const qx = ex + len * s + (w.long ? 46 : 66), Q = (m: number) => qx + m * s;
  k.rect(Q(0), Y(0), t * s, h * s, "DIMS");
  k.poly([[Q(0), Y(0)], [Q(-CORBEL_P), Y(0)], [Q(-CORBEL_P), Y(CORBEL_FLAT)], [Q(0), Y(CORBEL_H)]], "DIMS");
  c.line(Q(t / 2), Y(cov), Q(t / 2), Y(h - cov), "REBAR-VERTICAL");
  for (let z = cov + 160; z <= h - cov; z += hSp) k.circle(Q(t / 2) + 0.5, Y(z), 0.3, "REBAR-HORIZONTAL");
  const z1 = h - w.legs[0]!, z2 = z1 - w.legs[1]!;
  [[w.legX[0]!, z2], [w.legX[0]! + w.legX[1]!, z1]].forEach(([bx, bz]) => { c.line(Q(bx!), Y(h - UBAR_ZONE), Q(bx!), Y(bz!), "REBAR-VERTICAL"); c.line(Q(bx!), Y(bz!), Q(-UBAR_PROJ), Y(bz!), "REBAR-HORIZONTAL"); });
  k.rect(Q(-CORBEL_P + 30), Y(30), (CORBEL_P + t - 60) * s, 100 * s, "REBAR-TRIMMER");
  const right = Q(t) + 16, leftX = Q(-CORBEL_P) - 16;
  if (w.long) {
    call(k, c, right, Y(0) - 2, "A", L("A", 22), Q(t / 2), Y(20));
    call(k, c, leftX, Y(40), "G", L("G", 2), Q(-CORBEL_P + 40), Y(40));
    call(k, c, leftX, Y(120), "E1", L("E1", 2), Q(-CORBEL_P + 40), Y(110));
    call(k, c, right, Y(110), "I1", L("I1", 2), Q(t / 2), Y(100));
    call(k, c, right, Y(330), "I", L("I", 2), Q(t / 2), Y(260));
    call(k, c, right, Y(h * 0.33), "B1", L("B1", 17), Q(t / 2), Y(h * 0.33));
    call(k, c, leftX, Y(h * 0.45), "B", L("B", 9), Q(t / 2), Y(h * 0.45));
    call(k, c, right, Y(h) + 1, "C", L("C", 9), Q(t / 2), Y(h - 40));
  } else {
    call(k, c, leftX, Y(0) - 2, "G", L("G", 2), Q(-CORBEL_P + 30), Y(30));
    call(k, c, right, Y(0) - 2, "G", L("G", 2), Q(t - 30), Y(30));
    call(k, c, leftX, Y(150), "B", L("B", 17), Q(-CORBEL_P + 50), Y(120));
    call(k, c, right, Y(h * 0.42), "D", L("D", 14), Q(t / 2), Y(h * 0.42));
    call(k, c, leftX, Y(h * 0.55), "C", L("C", 22), Q(t / 2), Y(h * 0.55));
  }
  k.title(Q(-CORBEL_P), Y(h) + 16, "1", "SECTION REINF", "1 : 30");

  // ---- SECTION REINF 2 (plan)
  const py = Y(h) + 40;
  k.rect(X(0), py, len * s, t * s, "DIMS");
  c.line(X(cov), py + (t / 2) * s, X(len - cov), py + (t / 2) * s, "REBAR-HORIZONTAL");
  for (let x = cov; x <= len - cov + 0.5; x += vSp) k.circle(X(x), py + (t / 2) * s, 0.3, "REBAR-VERTICAL");
  if (w.long) {
    call(k, c, X(len * 0.3), py - 6, "B", L("B", 9), X(len * 0.3), py + (t / 2) * s);
    call(k, c, X(len * 0.55), py - 6, "B1", L("B1", 17), X(len * 0.5), py + (t / 2) * s);
    call(k, c, X(len * 0.2), py + t * s + 6, "B", L("B", 9), X(len * 0.22), py + (t / 2) * s);
  } else {
    call(k, c, X(len * 0.1), py - 6, "D", L("D", 14), X(len * 0.18), py + (t / 2) * s);
    call(k, c, X(len * 0.5), py - 6, "C", L("C", 22), X(len * 0.55), py + (t / 2) * s);
  }
  k.title(X(len * 0.2), py + 14, "2", "SECTION REINF", "1 : 30");

  if (w.long) shapeLegend(k, c, 262, 14, ["M_00", "M_17A", "Shape 10"]);
  else {
    // ---- DETAIL 3: U-bar (duct-end hairpins) at 1:15
    const dx = 232, dy = 196, q = 1 / 15;
    k.rect(dx, dy, 150 * q, 300 * q); c.line(dx + 150 * q, dy, dx + 150 * q + 26, dy, "DIMS"); c.line(dx + 150 * q, dy + 300 * q, dx + 150 * q + 26, dy + 300 * q, "DIMS");
    k.rect(dx + 15 * q, dy + 20 * q, 20 * q * 2, 20 * q * 2); k.circle(dx + 35 * q, dy + 40 * q, 15 * q);
    [60, 240].forEach(z => { c.line(dx + 40 * q, dy + z * q, dx + 150 * q + 20, dy + z * q, "REBAR-TRIMMER"); c.line(dx + 40 * q, dy + z * q + 0.4, dx + 150 * q + 20, dy + z * q + 0.4, "REBAR-TRIMMER"); });
    c.line(dx + 80 * q, dy + 10 * q, dx + 80 * q, dy + 290 * q, "REBAR-VERTICAL");
    note(k, c, dx + 6, dy - 6, "30Ø Duct", dx + 35 * q, dy + 40 * q);
    call(k, c, dx + 150 * q + 34, dy + 60 * q - 4, "D4", L("D4", 2), dx + 150 * q + 10, dy + 60 * q);
    call(k, c, dx + 150 * q + 34, dy + 240 * q + 4, "D3", L("D3", 2), dx + 150 * q + 10, dy + 240 * q);
    k.title(dx, dy + 300 * q + 12, "3", "U-BAR DETAIL", "1 : 15");
  }
  barTable(k, 262, w.long ? 82 : 14, `Bar Marks For ${mark}`, barsOf(r, el), 17);
  if (rows.length) k.table(262, w.long ? 172 : 112, `Trimmer Bars For ${mark}`, ["Mark", "Dia", "No.", "Length", "Opening"], [14, 9, 8, 12, 22], rows);
}

// ---------------------------------------------------------------- SS-02 cover slab
const r5d = (v: number) => Math.floor(v / 5) * 5, r5u = (v: number) => Math.ceil(v / 5) * 5;
/** Dimension chain over a run of openings: [solid, opening, solid, opening, …, solid] from 0 to total; overlapping
 *  openings merge (two manholes on the same end show as one band on the cross chain). */
function openingChain(iv: [number, number][], total: number): number[] {
  const m: [number, number][] = [];
  [...iv].sort((a, b) => a[0] - b[0]).forEach(([a, b]) => { const last = m[m.length - 1]; if (last && a <= last[1]) last[1] = Math.max(last[1], b); else m.push([a, b]); });
  const out: number[] = []; let p = 0; m.forEach(([a, b]) => { out.push(a - p, b - a); p = b; }); out.push(total - p);
  return out.filter((v, i) => v > 0 || i % 2 === 1);
}
function coverFrame(g: PtGeo) {
  const Lc = g.coverL, Wc = g.coverW, m0 = g.manholes[0];
  // 25 KL: 775 / 2125 / 900 and 570 / 1130 / 1050; 30 KL (client, copied as drawn): 880 / 2449 / 920 and 570 / 1222 / 958
  const nx = g.v30 ? [880, Lc - 920] : [r5(Lc * 0.204), Lc - r5(Lc * 0.237)], ny = g.v30 ? [570, Wc - 958] : [570, r5(Wc * 0.618)];
  // N1 lifting loops stay clear of the manhole seating: loop centre at least 100 from the opening edge (the client's 25 KL
  // spacing). ny is measured from the back edge, the manhole from the front, so a clash first moves the hook row back,
  // and only when that would crowd the other row does the hook column move off the opening instead.
  // v30 copies the client's 30 KL hooks (58 from the manhole), so there a hook only moves when it falls inside its opening;
  // from a second manhole on (client two-manhole drawing) the hooks keep that 58 clear of the extra openings too
  const CLR = 100;
  const obstacles = [...g.manholes.map((m, i) => ({ ...m, clr: g.v30 ? (i ? 58 : 0) : CLR })), ...g.coverHoles.map(o => ({ x: o.x0, y: o.y0, w: o.w, d: o.h, clr: CLR }))];
  for (let pass = 0; pass < 2; pass++) obstacles.forEach(m => nx.forEach((x, i) => ny.forEach((y, j) => {
    const py = Wc - y, CLR = m.clr; if (x <= m.x - CLR || x >= m.x + m.w + CLR || py <= m.y - CLR || py >= m.y + m.d + CLR) return;
    const back = Wc - (m.y + m.d + CLR), fwd = Wc - (m.y - CLR), other = ny[1 - j]!;
    const ok = (v: number) => v >= 300 && v <= Wc - 300 && Math.abs(v - other) >= 400;
    if (ok(r5d(back))) ny[j] = r5d(back); else if (ok(r5u(fwd))) ny[j] = r5u(fwd);
    else nx[i] = i === 0 ? r5u(m.x + m.w + CLR) : r5d(m.x - CLR);
  })));
  // the client's 30 KL N1 chain reads 880 / 2449 / 920 (sums to 4249): kept as printed at the client's own size
  const nxLabels = g.v30 && Lc === 4250 && nx[0] === 880 && nx[1] === Lc - 920 ? ["880", "2449", "920"] : undefined;
  return { Lc, Wc, m0, nx, ny, nxLabels };
}
export function ptCoverMould(r: Run, c: Ctx) {
  const g = ptGeometry(r), k = K(c, 50), s = k.k, { Lc, Wc, m0, nx, ny, nxLabels } = coverFrame(g);
  // plan as on the client's SS-02(M): the edge the manhole is measured from (front edge in the model) is drawn at the top
  const ex = 85, ey = 50, X = (m: number) => ex + m * s, Y = (m: number) => ey + m * s;
  k.rect(X(0), Y(0), Lc * s, Wc * s);
  g.manholes.forEach(m => k.rect(X(m.x), Y(m.y), m.w * s, m.d * s));
  g.coverHoles.forEach(o => { if (o.type === "circle") k.circle(X(o.x0 + o.w / 2), Y(o.y0 + o.h / 2), (o.w / 2) * s); else k.poly((openingOutline(o) ?? []).map(([x, y]) => [X(x), Y(y)] as [number, number])); });
  g.coverHoles.forEach((o, n) => k.bubble(X(o.x0 + o.w) + 3.4, Y(o.y0) - 2.8, `O${n + 1}`, 2.9));
  // N1 lifting loops seen from above: one short bar (12 dia loop, 100 across) along the loop plane
  nx.forEach(x => ny.forEach(y => { const yy = Wc - y; [-0.12, 0.12].forEach(d => c.line(X(x) + d, Y(yy - 50), X(x) + d, Y(yy + 50), "CONCRETE-THIN")); }));
  // client dimension style: dotted lines and dotted slash ticks, the top chains turn the corner (solid) into the side chains
  const ch = cdims(k, c);
  const chains: [number[], number[], string, string[]?][] = [[[Lc], [Wc], "LENGTH"], [[nx[0]!, nx[1]! - nx[0]!, Lc - nx[1]!], [Wc - ny[1]!, ny[1]! - ny[0]!, ny[0]!], "N1", nxLabels]];
  if (m0) chains.push([openingChain(g.manholes.map(m => [m.x, m.x + m.w]), Lc), openingChain(g.manholes.map(m => [m.y, m.y + m.d]), Wc), "MAN HOLE"]);
  chains.forEach(([hv, vv, tag, lbs], i) => { const yh = Y(0) - 31 + i * 10, xv = X(0) - 42 + i * 10;
    ch.h(X(0), yh, hv, tag, lbs); ch.v(xv, Y(0), vv); ch.corner(X(0), yh, xv, Y(0)); });
  // section marks: 2 through the manhole, 1 near the front edge, both looking up; 3 under the plan looking left
  const z2 = m0 ? m0.y + m0.d / 3 : Wc * 0.2, z1 = Math.abs(z2 - (Wc - 285)) >= 650 ? Wc - 285 : Math.max(250, z2 - 700), x3 = Lc * 0.663;
  secMark(k, c, X(0) - 8.3, Y(z2), "2", "up"); secMark(k, c, X(0) - 8.3, Y(z1), "1", "up"); secMark(k, c, X(x3), Y(Wc) + 11.4, "3", "left");
  [z2, z1].forEach(z => { k.fill(X(Lc) + 2.4, Y(z) - 0.95, 9.2, 1.9); c.line(X(Lc), Y(z) + 0.95, X(Lc) + 2.4, Y(z) + 0.95, "CONCRETE-THIN"); });
  k.fill(X(x3) - 0.8, Y(0) - 10.2, 1.6, 8.9);
  regTitle(k, c, X(0) + 12.5, Y(Wc) + 28, "A", "TOP PLAN", "1 : 50");
  // sections 1 / 2 as on the client: dotted LENGTH + N1 / MAN HOLE chains over the strip, joined by a solid corner line to the
  // dotted thickness dimension; N1 loops show edge-on (12 dia, ~110 high, bevelled top); the manhole as two break chevrons
  const secM = (y0: number, n: string, o: { up: [number, number]; lx: number; tx: number; ty: number; chain: number[]; tag: string; gaps?: [number, number][]; marks?: number[]; labels?: string[] }) => {
    const T = g.roofT * s, x0 = X(0), xv = x0 - o.lx, gaps = [...(o.gaps ?? [])].sort((u, v) => u[0] - v[0]);
    const segs: [number, number][] = []; let a0 = 0; for (const [p, q] of gaps) { segs.push([a0, p]); a0 = q; } segs.push([a0, Lc]);
    segs.forEach(([u, v]) => k.rect(X(u), y0, (v - u) * s, T));
    gaps.forEach(([p, q]) => { const e = 0.4 * (q - p) * s, d = 0.405 * T;
      [[X(p), 1], [X(q), -1]].forEach(([P, sg]) => { const Q = P! + sg! * e;
        c.line(P!, y0, Q, y0, "CONCRETE"); c.line(P!, y0 + T, Q, y0 + T, "CONCRETE");
        c.line(P!, y0, Q, y0 + d, "CONCRETE-THIN"); c.line(P!, y0 + T, Q, y0 + T - d, "CONCRETE-THIN"); }); });
    (o.marks ?? []).forEach(x => { const m = X(x);
      c.line(m - 0.125, y0, m - 0.125, y0 - 2.2, "CONCRETE-THIN"); c.line(m + 0.125, y0, m + 0.125, y0 - 2.05, "CONCRETE-THIN");
      c.line(m - 0.125, y0 - 2.2, m + 0.02, y0 - 2.2, "CONCRETE-THIN"); c.line(m + 0.02, y0 - 2.2, m + 0.125, y0 - 2.05, "CONCRETE-THIN"); });
    ch.h(x0, y0 - o.up[0], [Lc], "LENGTH"); ch.h(x0, y0 - o.up[1], o.chain, o.tag, o.labels);
    o.up.forEach(u => c.line(x0, y0 - u, xv, y0 - u, "DIMS")); c.line(xv, y0 - o.up[0], xv, y0, "DIMS"); ch.v(xv, y0, [g.roofT], false);
    regTitle(k, c, x0 + o.tx, y0 + T + o.ty, n, "SECTION", "1 : 50");
  };
  const y1s = Y(Wc) + 73.4, y2s = Math.min(Y(Wc) + 155.8, 287 - 3 - 14.3 - 9.5);
  const cut1 = g.manholes.filter(m => z1 > m.y && z1 < m.y + m.d).map(m => [m.x, m.x + m.w] as [number, number]);
  secM(y1s, "1", { up: [19.46, 9.46], lx: 15.48, tx: 19.2, ty: 17.94, chain: [nx[0]!, nx[1]! - nx[0]!, Lc - nx[1]!], tag: "N1", marks: nx, gaps: cut1, labels: nxLabels });
  const cut2 = g.manholes.filter(m => z2 > m.y && z2 < m.y + m.d).map(m => [m.x, m.x + m.w] as [number, number]);
  if (m0) secM(y2s, "2", { up: [17.91, 7.91], lx: 12.43, tx: 17.9, ty: 14.3, chain: openingChain(cut2, Lc), tag: "MAN HOLE", gaps: cut2 });
  // section 3 as on the client: across the width, LENGTH / N1 chains 21.6 / 11.6 over the strip joined by a solid corner
  // line to the dotted thickness dimension; the N1 lifting loops stand on the top face (12 dia, legs 100 apart, 100 high)
  { const y0 = 85.3, x0 = 234.6, XX = (m: number) => x0 + m * s, xv = XX(0) - 9.9;
    k.rect(XX(0), y0, Wc * s, g.roofT * s);
    ny.forEach(y => tubePath(k, [[XX(y - 50), y0], [XX(y - 50), y0 - 100 * s], [XX(y + 50), y0 - 100 * s], [XX(y + 50), y0]], 12 * s, [50 * s, 50 * s], "CONCRETE-THIN"));
    ([[[Wc], "LENGTH", 21.6], [[ny[0]!, ny[1]! - ny[0]!, Wc - ny[1]!], "N1", 11.6]] as [number[], string, number][]).forEach(([v, tag, up]) => {
      ch.h(XX(0), y0 - up, v, tag); c.line(XX(0), y0 - up, xv, y0 - up, "DIMS"); });
    c.line(xv, y0 - 21.6, xv, y0, "DIMS"); ch.v(xv, y0, [g.roofT], false);
    regTitle(k, c, XX(0) + 6.7, y0 + g.roofT * s + 16.8, "3", "SECTION", "1 : 50"); }
  const vol = (Lc * Wc * g.roofT - g.manholes.reduce((a, m) => a + m.w * m.d * g.roofT, 0) - g.coverHoles.reduce((a, o) => a + openingArea(o) * g.roofT, 0)) / 1e9;
  insertTable(k, 210, 140, "SS-02", [["N1", "Lifting strand", String(nx.length * ny.length)]]);
  weightTable(k, 210, 166, "SS-02", vol);
  if (g.coverHoles.length) openingTable(k, { openings: g.coverHoles, mark: "SS-02" }, 210, 190, true);
  k.iso(275, 245, 70, 42, [[0, 0, 0, Lc, Wc, g.roofT]], P => {
    g.manholes.forEach(m => { const a = P(m.x, Wc - m.y - m.d, g.roofT), b = P(m.x + m.w, Wc - m.y - m.d, g.roofT), cc = P(m.x + m.w, Wc - m.y, g.roofT), d = P(m.x, Wc - m.y, g.roofT); k.poly([a, b, cc, d, a]); });
    g.coverHoles.forEach(o => { const pts: [number, number][] = o.type === "circle"
        ? Array.from({ length: 25 }, (_, i) => [o.x0 + o.w / 2 + (o.w / 2) * Math.cos((i / 24) * 2 * Math.PI), o.y0 + o.h / 2 + (o.h / 2) * Math.sin((i / 24) * 2 * Math.PI)])
        : [...(openingOutline(o) ?? [[o.x0, o.y0], [o.x0 + o.w, o.y0], [o.x0 + o.w, o.y0 + o.h], [o.x0, o.y0 + o.h]]) as [number, number][], ...((openingOutline(o) ?? [[o.x0, o.y0]]).slice(0, 1) as [number, number][])];
      k.poly(pts.map(([x, y]) => P(x, Wc - y, g.roofT))); });
    nx.forEach(x => ny.forEach(y => { const pts = Array.from({ length: 11 }, (_, i) => { const t = Math.PI * i / 10; return P(x, y - 50 * Math.cos(t), g.roofT + 60 + 50 * Math.sin(t)); });
      k.poly([P(x, y - 50, g.roofT), ...pts, P(x, y + 50, g.roofT)], "CONCRETE-THIN"); }));
  });
  k.title(250, 270, "4", "3D VIEW", "");
}

/** Client SS-02(M) dimension style: dotted dimension lines, dotted slash ticks with a short dotted witness, values above
 * the line (side chains read upward), an open arrow to the chain's name, and the solid corner line that joins a top chain
 * to its side chain. */
function cdims(k: Kit, c: Ctx) {
  const s = k.k, FSd = 2.5;
  const dot = (x1: number, y1: number, x2: number, y2: number) => {
    const L = Math.hypot(x2 - x1, y2 - y1) || 1, n = Math.max(1, Math.round(L / 0.6)), ux = (x2 - x1) / L, uy = (y2 - y1) / L;
    for (let i = 0; i <= n; i++) { const px = x1 + ((x2 - x1) * i) / n, py = y1 + ((y2 - y1) * i) / n; c.line(px - ux * 0.08, py - uy * 0.08, px + ux * 0.08, py + uy * 0.08, "DIMS"); }
  };
  const tick = (x: number, y: number, vert: boolean) => { dot(x - 1.3, y + 1.3, x + 1.3, y - 1.3); if (vert) dot(x, y - 2, x, y + 2); else dot(x - 2, y, x + 2, y); };
  const h = (x0: number, y: number, vals: number[], tag?: string, labels?: string[]) => {
    const xs = [x0]; vals.forEach(v => xs.push(xs[xs.length - 1]! + v * s));
    dot(xs[0]!, y, xs[xs.length - 1]!, y); xs.forEach(x => tick(x, y, true));
    vals.forEach((v, i) => { const lb = labels?.[i] ?? String(Math.round(v)), seg = xs[i + 1]! - xs[i]!; let x = (xs[i]! + xs[i + 1]!) / 2, a: "l" | "c" | "r" = "c";
      if (k.tw(lb, FSd) > seg - 0.5 && i === vals.length - 1) { x = xs[i + 1]! + 0.6; a = "l"; } else if (k.tw(lb, FSd) > seg - 0.5 && i === 0) { x = xs[0]! - 0.6; a = "r"; }
      k.tx(x, y - 1.0, FSd, lb, a); });
    if (tag) { const t = xs[xs.length - 1]! + 0.4; c.line(t, y, t + 10.6, y, "DIMS"); c.line(t, y, t + 2.7, y - 0.65, "DIMS"); c.line(t, y, t + 2.7, y + 0.65, "DIMS"); k.tx(t + 12.2, y + 1.2, 2.6, tag); }
  };
  const v = (x: number, y0: number, vals: number[], stepOut = true) => {
    const ys = [y0]; vals.forEach(q => ys.push(ys[ys.length - 1]! + q * s));
    dot(x, ys[0]!, x, ys[ys.length - 1]!); ys.forEach(y => tick(x, y, false));
    vals.forEach((q, i) => { const lb = String(Math.round(q)), w = k.tw(lb, FSd), seg = ys[i + 1]! - ys[i]!, out = stepOut && seg < w + 0.4 ? FSd + 0.5 : 0;
      c.text(x - (stepOut ? 1.0 : 2.3) - out, (ys[i]! + ys[i + 1]!) / 2 + w / 2, FSd, lb, "TEXT@90"); });
  };
  const corner = (xh: number, yh: number, xv: number, yv: number) => { c.line(xh, yh, xv, yh, "DIMS"); c.line(xv, yh, xv, yv, "DIMS"); };
  return { h, v, corner, dot };
}
/** Client section marker: radius-5 circle over a filled arrowhead (apex 6.9 out, base 7 either side on the centre line);
 * the circle masks the middle so a tip and two wings show. */
function secMark(k: Kit, c: Ctx, x: number, y: number, n: string, dir: "up" | "down" | "left" | "right") {
  const R = 5, A = 6.9, B = 7, rot = (u: number, w: number): [number, number] => dir === "up" ? [x + u, y - w] : dir === "down" ? [x - u, y + w] : dir === "left" ? [x - w, y - u] : [x + w, y + u];
  // scan the triangle (local: base on w = 0 from u = -B..B, apex at w = A) and leave out the disc
  for (let w = 0.05; w < A; w += 0.14) {
    const half = B * (1 - w / A), dc = R * R - w * w, cut = dc > 0 ? Math.sqrt(dc) : 0;
    const spans: [number, number][] = cut > 0 ? [[-half, -cut], [cut, half]] : [[-half, half]];
    spans.forEach(([u0, u1]) => { if (u1 - u0 > 0.02) { const p = rot(u0, w), q = rot(u1, w); k.poly([p, q], "CONCRETE-THIN"); } });
  }
  k.circle(x, y, R, "SHEET"); c.text(x - k.tw(n, 4.2) / 2, y + 1.6 - 4.2, 4.2, n, "REG");
}
/** Client view title in regular weight: numbered circle, name, scale below. */
function regTitle(k: Kit, c: Ctx, x: number, y: number, n: string, name: string, scale: string) {
  k.circle(x, y, 4.2, "SHEET"); c.text(x - k.tw(n, 4) / 2, y + 1.8 - 4, 4, n, "REG");
  c.text(x + 8, y - 1.2 - 5, 5, name, "REG"); if (scale) c.text(x + 9.5, y + 5.6 - 3.2, 3.2, scale, "REG");
}
/** Section marker with the arrow on any side (client sheets use up / down / left / right). */
function cutMark(k: Kit, x: number, y: number, n: string, dir: "up" | "down" | "left" | "right") {
  k.circle(x, y, 3, "SHEET"); k.tx(x, y + 1, 2.6, n, "c");
  const t: [number, number][] = dir === "up" ? [[x, y - 6.5], [x - 2.6, y - 3], [x + 2.6, y - 3]] : dir === "down" ? [[x, y + 6.5], [x - 2.6, y + 3], [x + 2.6, y + 3]]
    : dir === "left" ? [[x - 6.5, y], [x - 3, y - 2.6], [x - 3, y + 2.6]] : [[x + 6.5, y], [x + 3, y - 2.6], [x + 3, y + 2.6]];
  k.tri(t);
}
export function ptCoverReinf(r: Run, c: Ctx) {
  const g = ptGeometry(r), k = K(c, 50), s = k.k, { Lc, Wc, ny: nyH } = coverFrame(g), cov = 40, TH = "CONCRETE-THIN", BO = "BAR-OUTLINE";
  // v30: the client's 30 KL SS-02(R) — mesh @125 (A / B1 and the lower B2 band), its counts (third argument) and notes
  const v30 = g.v30, PA = v30 ? 125 : 150, PB = v30 ? 125 : 200, nt = (t25: string, t30?: string) => (v30 ? t30 ?? t25 : t25);
  const L = (m: string, n: number, n30?: number) => lab(r, "SS-02", m, n, "SS-02", v30 ? n30 ?? n : undefined);
  const ex = 70, ey = 62, X = (m: number) => ex + m * s, Y = (m: number) => ey + m * s;
  k.rect(X(0), Y(0), Lc * s, Wc * s, TH);
  const holes: [number, number, number, number][] = [...g.manholes.map(m => [m.x, m.y, m.w, m.d] as [number, number, number, number]), ...g.coverHoles.map(o => [o.x0, o.y0, o.w, o.h] as [number, number, number, number])];
  const inHole = (x: number, y: number) => holes.some(([hx, hy, hw, hd]) => x > hx - cov && x < hx + hw + cov && y > hy - cov && y < hy + hd + cov);
  // a bar along a straight line, split where it crosses an opening, drawn as a tube
  const bar = (x0: number, y0: number, x1: number, y1: number, d: number) => {
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 10)); let a: number | null = null;
    for (let i = 0; i <= n; i++) { const t = i / n, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t, ok = !inHole(x, y);
      if (ok && a === null) a = t;
      if ((!ok || i === n) && a !== null) { const b = ok ? t : (i - 1) / n; if (b > a) tubePath(k, [[X(x0 + (x1 - x0) * a), Y(y0 + (y1 - y0) * a)], [X(x0 + (x1 - x0) * b), Y(y0 + (y1 - y0) * b)]], d * s, 0, BO); a = null; } }
  };
  // ---- layout read from the client's SS-02(R) vectors: A bars @150 across, B rows @<=200 along, a T16 F frame round the
  // manhole (pairs at 120 / 160 off the opening, full length and height), closer bars inside the frame, short edge bars @150
  const e0 = 25, P1 = 48;
  const even = (a: number, b: number, p: number) => { if (b < a) return [] as number[]; const n = Math.max(1, Math.ceil((b - a) / p - 1e-6)); return Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n); };
  const m0 = g.manholes[0], okX = (x: number) => x > P1 + 15 && x < Lc - P1 - 15, okY = (y: number) => y > P1 + 15 && y < Wc - P1 - 15;
  let mx: number[], my: number[];
  if (m0) {
    const hx = m0.x, hy = m0.y, hw = m0.w, hd = m0.d;
    const FV = [hx - 160, hx - 120, hx + hw + 120, hx + hw + 160].filter(okX), FH = [hy - 160, hy - 120, hy + hd + 120, hy + hd + 160].filter(okY);
    const FLo = Math.max(P1 + 60, hx - 160), FRo = Math.min(Lc - P1 - 60, hx + hw + 160), FTo = Math.max(P1 + 60, hy - 160), FBi = hy + hd + 120, FBo = Math.min(Wc - P1 - 60, hy + hd + 160);
    const leftGrid = even(160, FLo - 115, PA), rightGrid = FRo + 35 <= Lc - 115 ? even(FRo + 35, Lc - 115, PA) : [], frameX = even(hx, hx + hw, 125);
    [...leftGrid, ...rightGrid].forEach(x => bar(x, e0, x, Wc - e0, 10));
    FV.forEach(x => bar(x, e0, x, Wc - e0, 16)); FH.forEach(y => bar(e0, y, Lc - e0, y, 16));
    frameX.forEach(x => { if (hy - 95 > e0 + 60) bar(x, e0, x, hy - 95, 10); if (hy + hd + 110 < Wc - e0 - 60) bar(x, hy + hd + 110, x, Wc - e0, 10); });
    // rows above the frame: the client's two when the frame sits at the front edge (its manhole is 350 / 300 in); an opening
    // further back gets rows at the mesh pitch from the front edge down to those two, so the plan has no bare band
    const topRows = FTo - 94 > 96 + PB ? [...even(96, FTo - 94, PB), FTo - 33] : [FTo - 94, FTo - 33].filter(y => y > P1 + 40);
    const bandRows = even(Math.max(180, FTo - 10), FBi - 200, 200), botRows = even(FBo + 75, Wc - 215, PB);
    [...topRows, ...botRows].forEach(y => bar(e0, y, Lc - e0, y, 10));
    bandRows.forEach(y => bar(e0, y, FLo - 55, y, 10));
    const bandR = even(hy - 120 + 40, FBi - 40, 152); bandR.forEach(y => bar(Math.min(Lc - 250, hx + hw + 90), y, Lc - e0, y, 10));
    mx = [...leftGrid, ...FV, ...frameX, ...rightGrid].sort((u, v) => u - v); my = [...topRows, ...bandRows, ...FH, ...botRows].sort((u, v) => u - v);
    // short edge bars: left all the way, right below the frame, top up to the frame, bottom all the way
    const ey150 = even(125, Wc - 113, 152);
    ey150.forEach(y => { bar(e0 + 12, y, 431, y, 8); if (y > FBo + 20 || y < FTo - 120) bar(Lc - 431, y, Lc - e0 - 12, y, 8); });
    if (FTo > 560) even(92, Lc - 83, 152).forEach(x => bar(x, e0 + 4, x, 433, 8));   // frame clear of the front edge: all the way
    else {
      const tops = [P1, ...leftGrid, FLo, ...(hx - 120 > FLo ? [hx - 120] : []), frameX[0]!].sort((u, v) => u - v);
      for (let i = 1; i < tops.length; i++) if (tops[i]! - tops[i - 1]! > 60) { const x = (tops[i]! + tops[i - 1]!) / 2; bar(x, e0 + 4, x, 433, 8); }
    }
    even(92, Lc - 83, 152).forEach(x => bar(x, Wc - 433, x, Wc - e0 - 4, 8));
  } else {
    mx = even(160, Lc - 160, PA); my = even(180, Wc - 215, PB);
    mx.forEach(x => bar(x, e0, x, Wc - e0, 10)); my.forEach(y => bar(e0, y, Lc - e0, y, 10));
    even(125, Wc - 113, 152).forEach(y => { bar(e0 + 12, y, 431, y, 8); bar(Lc - 431, y, Lc - e0 - 12, y, 8); });
    [P1, ...mx, Lc - P1].forEach((x, i, A) => { if (i) { const m = (x + A[i - 1]!) / 2; bar(m, e0 + 4, m, 433, 8); bar(m, Wc - 433, m, Wc - e0 - 4, 8); } });
  }
  // perimeter E / E1 T12, two bars each side
  [28, 48].forEach(d => { bar(d, d, Lc - d, d, 12); bar(d, Wc - d, Lc - d, Wc - d, 12); bar(d, d, d, Wc - d, 12); bar(Lc - d, d, Lc - d, Wc - d, 12); });
  // openings: two D hexagons (outer / inner, R40 bends) and two crossing bars each way either side; extra cover holes get trimmers too
  holes.forEach(([hx, hy, hw, hd], hi) => {
    k.rect(X(hx), Y(hy), hw * s, hd * s, "CONCRETE");
    if (hi >= 1 && hi < g.manholes.length) {
      const prev = g.manholes.slice(0, hi), shareF = prev.some(o => hy < o.y + o.d && o.y < hy + hd), shareF1 = prev.some(o => hx < o.x + o.w && o.x < hx + hw);
      if (!shareF1) [hx - 120, hx - 160, hx + hw + 120, hx + hw + 160].forEach(x => { if (okX(x)) bar(x, e0, x, Wc - e0, 16); });
      if (!shareF) [hy - 120, hy - 160, hy + hd + 120, hy + hd + 160].forEach(y => { if (okY(y)) bar(e0, y, Lc - e0, y, 16); });
    }
    if (hi >= g.manholes.length) {
      [hx - 120, hx - 160, hx + hw + 120, hx + hw + 160].forEach(x => { if (okX(x)) bar(x, e0, x, Wc - e0, 16); });
      [hy - 120, hy - 160, hy + hd + 120, hy + hd + 160].forEach(y => { if (okY(y)) bar(e0, y, Lc - e0, y, 16); });
    }
    const cx = hx + hw / 2, cy = hy + hd / 2, clampX = (v: number) => Math.max(P1, Math.min(Lc - P1, v)), clampY = (v: number) => Math.max(P1, Math.min(Wc - P1, v));
    const hexOf = (H: number, F: number, V: number): [number, number][] => [[cx - F, cy - H], [cx + F, cy - H], [cx + V, cy], [cx + F, cy + H], [cx - F, cy + H], [cx - V, cy], [cx - F, cy - H]];
    [hexOf(hd / 2 + 267, Math.max(40, hw / 2 - 98), hw / 2 + 242), hexOf(hd / 2 + 228, Math.max(30, hw / 2 - 133), hw / 2 + 181)].forEach(hex =>
      tubePath(k, hex.map(([x, y]) => [X(clampX(x)), Y(clampY(y))] as [number, number]), 10 * s, 40 * s, BO));
    [[-1, hx], [1, hx + hw]].forEach(([sd, edge]) => [175, 235].forEach(d => { const xc = edge! + sd! * d;
      [1, -1].forEach(sg => { // trimmed at the slab edge when the opening sits close to it, slope kept
        const lo = P1 + 15, hi2 = Lc - P1 - 15, t0 = Math.max(-1, (lo - xc) / 146), t1 = Math.min(1, (hi2 - xc) / 146);
        if (t1 > t0) tubePath(k, [[X(xc + 146 * t0), Y(clampY(cy + sg * 228 * t0))], [X(xc + 146 * t1), Y(clampY(cy + sg * 228 * t1))]], 12 * s, 0, BO); }); }));
  });
  // rails as on the client: two over the top (B1 / B and A1 / C), two on the left (B1 / B2), two on the right (C / A), one under (A1)
  const split = m0 ? m0.x - 75 : Lc * 0.75, ry1 = Y(0) - 22, ry2 = Y(0) - 15.5, rB = Y(Wc) + 15;
  const ax = (a: number, b: number) => mx.filter(x => x >= a && x <= b).map(X);
  const ey2 = 0;
  barRail(c, X(0), ry1, X(split), ry1, ax(0, split)); barRail(c, X(split + 60), ry1, X(Lc), ry1, ax(split + 60, Lc));
  barRail(c, X(0), ry2, X(split), ry2, ax(0, split)); barRail(c, X(split + 60), ry2, X(Lc), ry2, ax(split + 60, Lc));
  const lB1 = L("B1", 18, 26), lA1 = L("A1", 20, 28);
  markTag(k, c, X(0) - 7 - k.tw(lB1, 2.4) - 4, ry1, "B1", lB1, []); markTag(k, c, X(Lc) + 4.5, ry1, "B", L("B", 5), []);
  markTag(k, c, X(0) - 7 - k.tw(lA1, 2.4) - 4, ry2, "A1", lA1, []); markTag(k, c, X(Lc) + 4.5, ry2, "C", L("C", 5), []);
  k.tx(X(split * 0.55), ry1 - 2, 2, nt("T10 @150 mm", "T10 @125 mm"), "c"); k.tx(X((split + Lc) / 2 + 30), ry1 - 2, 2, nt("T10 @150 mm", "T10 @125 mm"), "c");
  k.tx(X(split * 0.55), ry2 + 4, 2, nt("T8 @150 mm", "T8 @125 mm"), "c"); k.tx(X((split + Lc) / 2 + 30), ry2 + 4, 2, nt("T10 @150 mm", "T10 @125 mm"), "c");
  barRail(c, X(0), rB, X(Lc), rB, mx.map(X)); markTag(k, c, X(Lc) + 4.5, rB, "A1", L("A1", 25, 29), []); k.tx(X(Lc / 2), rB + 4.5, 2, "T8 @150 mm", "c");
  const sy = m0 ? m0.y + m0.d + 75 : Wc * 0.4, ay = (a: number, b: number) => my.filter(y => y >= a && y <= b).map(Y);
  const vlab = (x: number, yb: number, mk: string, lb: string, up: boolean) => {
    // rotated label beside a vertical rail: bubble at the end, text reading upward toward the rail
    k.circle(x, yb, 2.6, "SHEET"); k.tx(x, yb + 0.95, 2.4, mk, "c");
    if (up) c.text(x + 1.2, yb - 3.6, 2.4, lb, "TEXT@90"); else c.text(x + 1.2, yb - 3.6 + 7.2 + k.tw(lb, 2.4), 2.4, lb, "TEXT@90");
  };
  const lx = X(0) - 30, rx = X(Lc) + 36;
  barRail(c, lx, Y(0), lx, Y(sy), ay(0, sy)); barRail(c, lx, Y(sy + 60), lx, Y(Wc), ay(sy + 60, Wc));
  barRail(c, rx, Y(0), rx, Y(sy), ay(0, sy)); barRail(c, rx, Y(sy + 60), rx, Y(Wc), ay(sy + 60, Wc));
  const lB14 = L("B1", 4), lB29 = L("B2", 9, 13), lC5 = L("C", 5, 6), lA12 = L("A", 12, 15);
  vlab(lx, Y(0) - 4, "B1", lB14, true); vlab(lx, Y(Wc) + 6 + k.tw(lB29, 2.4) + 4.5, "B2", lB29, true);
  vlab(rx, Y(0) - 4, "C", lC5, true); vlab(rx, Y(Wc) + 6 + k.tw(lA12, 2.4) + 4.5, "A", lA12, true);
  { const vt = (x: number, y: number, t: string) => c.text(x, y + k.tw(t, 2) / 2, 2, t, "TEXT@90");
    vt(lx - 1.4, Y(sy / 2), "T10 @200 mm"); vt(lx - 1.4, Y((sy + Wc) / 2), nt("T10 @200 mm", "T10 @125 mm"));
    vt(rx - 1.4, Y(sy / 2), nt("T10 @150 mm", "T10 @125 mm")); vt(rx - 1.4, Y((sy + Wc) / 2), nt("T8 @150 mm", "T8 @125 mm")); }
  // bar marks (client positions): left B2 / E1 at the top corner, F / E / E1 lower left; right F / D / D at the manhole, E / E1 lower right
  const LX = X(0) - 21, RX = X(Lc) + 2;
  // section marks on the left (2 through the manhole, 1 clear of it); the left F / E labels keep the client's heights unless
  // a mark sits there (manhole away from the front edge)
  const z2 = m0 ? m0.y + m0.d / 2 : Wc * 0.3, z1 = Math.abs(z2 - Wc * 0.45) >= 300 ? Wc * 0.45 : z2 + (z2 > Wc / 2 ? -450 : 450), x3 = Lc * 0.42;
  // a mark takes the band from its arrow (above) to its bubble (drawn 3.5 below the line)
  const freeL = (want: number, taken: number[]) => [want, 0.86, 0.5, 0.36, 0.95].map((f, i) => (i ? Wc * f : want))
    .find(y => [z2, z1].every(z => y < z - 250 || y > z + 450) && taken.every(t => Math.abs(y - t) >= 220)) ?? want;
  const fYL = freeL(Wc * 0.62, []), eYL = freeL(Wc * 0.72, [fYL]);
  markTag(k, c, LX, Y(0) - 7, "B2", L("B2", 2), [[X(60), Y(0) - 7], [X(60), Y(28)]], "text");
  markTag(k, c, LX, Y(0) - 1, "E1", L("E1", 2), [[X(28) - 1.5, Y(0) - 1], [X(28), Y(28)]], "text");
  markTag(k, c, LX, Y(fYL), "F", L("F", 2), [[X(400), Y(fYL)]], "text");
  markTag(k, c, LX, Y(eYL), "E", L("E", 2), [[X(28) - 0.2, Y(eYL)]], "text");
  markTag(k, c, LX, Y(Wc) + 8, "E1", L("E1", 2), [[X(120), Y(Wc) + 8], [X(120), Y(Wc - 48)]], "text");
  // right-hand E label: the client's height unless the manhole's D labels sit there (opening away from the front edge)
  const dYs = m0 ? [m0.y + 60, m0.y + m0.d + 40] : [], eY = [0.72, 0.86, 0.58, 0.3].map(f => Wc * f).find(y => dYs.every(d => Math.abs(y - d) >= 250)) ?? Wc * 0.72;
  markTag(k, c, RX + 6, Y(eY), "E", L("E", 2), [[X(Lc - 28) + 0.2, Y(eY)]]);
  markTag(k, c, RX + 6, Y(Wc) + 6, "E1", L("E1", 2), [[X(Lc - 160), Y(Wc) + 6], [X(Lc - 160), Y(Wc - 48)]]);
  { let slot = 0;
    g.manholes.slice(1).forEach((m, j) => {
      const prev = g.manholes.slice(0, j + 1), shareF = prev.some(o => m.y < o.y + o.d && o.y < m.y + m.d), shareF1 = prev.some(o => m.x < o.x + o.w && o.x < m.x + m.w);
      const tagN = `MH${j + 2}`, cx = m.x + m.w / 2, cy = m.y + m.d / 2, okYb = (v: number) => v > 63 && v < Wc - 63, okXb = (v: number) => v > 63 && v < Lc - 63;
      const fy = okYb(m.y + m.d + 160) ? m.y + m.d + 160 : m.y - 160, f1x = okXb(m.x - 160) ? m.x - 160 : m.x + m.w + 160;
      const tags: [string, number, [number, number]][] = [
        ...(shareF ? [] : [["F", 2, [X(Math.min(Lc - 80, m.x + m.w + 60)), Y(fy)]] as [string, number, [number, number]]]),
        ...(shareF1 ? [] : [["F1", 2, [X(f1x), Y(Math.min(Wc - 80, m.y + m.d + 60))]] as [string, number, [number, number]]]),
        ["D", 2, [X(cx - (Math.max(40, m.w / 2 - 98) + m.w / 2 + 242) / 2), Y(cy + (m.d / 2 + 267) / 2)]]];
      tags.forEach(([mk, n, to]) => { const bx = X(0) + 12 + (slot % 2) * 33, by = Y(Wc) + 5.6 + Math.floor(slot / 2) * 4.6; slot++;
        markTag(k, c, bx, by, mk, `${L(mk, n)} ${tagN}`, [to]); });
    }); }
  if (m0) {
    markTag(k, c, RX + 6, Y(0) - 4, "F", L("F", 2), [[X(Math.min(Lc - 60, m0.x + m0.w + 160)), Y(0) - 4], [X(Math.min(Lc - 60, m0.x + m0.w + 160)), Y(Math.max(60, m0.y - 260))]]);
    const hcx = m0.x + m0.w / 2, hcy = m0.y + m0.d / 2;
    markTag(k, c, RX + 6, Y(m0.y + 60), "D", L("D", 2), [[X(hcx + (Math.max(40, m0.w / 2 - 98) + m0.w / 2 + 242) / 2), Y(hcy - (m0.d / 2 + 267) / 2)]]);
    markTag(k, c, RX + 6, Y(m0.y + m0.d + 40), "D", L("D", 2), [[X(hcx + (Math.max(30, m0.w / 2 - 133) + m0.w / 2 + 181) / 2), Y(hcy + (m0.d / 2 + 228) / 2)]]);
  }
  // section markers as on the client: 2 and 1 on the left pointing up, 3 under the plan pointing left; thick marks opposite
  cutMark(k, X(0) - 10, Y(z2) + 3.5, "2", "up"); cutMark(k, X(0) - 10, Y(z1) + 3.5, "1", "up");
  k.fill(X(Lc) + 2, Y(z2) - 0.7, 7, 1.4); k.fill(X(Lc) + 2, Y(z1) - 0.7, 7, 1.4);
  cutMark(k, X(x3) + 3.5, Y(Wc) + 23, "3", "left"); k.fill(X(x3) - 0.7, Y(0) - 12, 1.4, 7);
  k.title(X(Lc * 0.2), Y(Wc) + 36, "A", "TOP PLAN REINF", "1 : 50");
  // ---- sections in the client's style: slab strip (gaps at openings shown crossed), top / bottom bars as tubes, bars across
  // the cut as dots, ringed edge bars; stacked bar marks at both ends with bent leaders; rails with marks above and below
  const T = g.roofT;
  type Tag = [string, number, number?];
  type Rail = [string, number, number, number, string, number?, string?];    // mark, 25 KL count, from, to, note, 30 KL count, 30 KL note
  type Mid = [string, number, number, number?, number?, boolean?, number?];
  const secC = (x0: number, y0: number, total: number, gaps: [number, number][], o: { left: Tag[]; right: Tag[]; midTop?: Mid[]; midBot?: Mid[];
    hooks?: number[]; rings?: number[];
    railTop: Rail[]; railBot: Rail[]; n: string }) => {
    const SX = (m: number) => x0 + m * s, SY = (m: number) => y0 + m * s;
    const pieces: [number, number][] = []; let a = 0; for (const [p, q] of [...gaps].sort((u, v) => u[0] - v[0])) { pieces.push([a, p]); a = q; } pieces.push([a, total]);
    pieces.forEach(([u, v]) => {
      k.rect(SX(u), SY(0), (v - u) * s, T * s, TH);
      [cov, T - cov].forEach(y => tubePath(k, [[SX(u + cov), SY(y)], [SX(v - cov), SY(y)]], 10 * s, 0, BO));
      for (let x = u + cov + 75; x <= v - cov - 40; x += PA) [cov + 12, T - cov - 12].forEach(y => k.fill(SX(x) - 0.15, SY(y) - 0.15, 0.3, 0.3));
      [u + cov, v - cov].forEach(x => [cov, T - cov].forEach(y => k.circle(SX(x), SY(y), 8 * s + 0.08, TH)));
    });
    gaps.forEach(([p, q]) => { c.line(SX(p), SY(0), SX(q), SY(T), "DIMS"); c.line(SX(p), SY(T), SX(q), SY(0), "DIMS"); });
    // T12 lifting hooks as on the client: legs 102 apart, R51 loop 108 over the top, feet bent out 125 just above the bottom bars
    (o.hooks ?? []).forEach(hx => { const fy = T - cov - 13, h = 51;
      tubePath(k, [[SX(hx - h - 125), SY(fy)], [SX(hx - h), SY(fy)], [SX(hx - h), SY(-108)], [SX(hx + h), SY(-108)], [SX(hx + h), SY(fy)], [SX(hx + h + 125), SY(fy)]], 12 * s, [20 * s, 51 * s, 51 * s, 20 * s], BO); });
    // bars across the cut drawn ringed (F trimmers), top and bottom layer
    (o.rings ?? []).forEach(x => [cov + 12, T - cov - 12].forEach(y => k.circle(SX(x), SY(y), 25 * s, TH)));
    // end tags: stacked, leader elbows to the strip end
    const tagCol = (tags: Tag[], side: -1 | 1) => tags.forEach(([m, n2, n3], j) => {
      const by = SY(T / 2) + (j - (tags.length - 1) / 2) * 5.2, end = side < 0 ? SX(cov) : SX(total - cov);
      const ty = SY(j < tags.length / 2 - 0.5 ? cov : j > tags.length / 2 - 0.5 ? T - cov : T / 2);
      if (side < 0) markTag(k, c, x0 - 26, by, m, L(m, n2, n3), [[end - 3, by], [end, ty]], "text");
      else markTag(k, c, SX(total) + 8, by, m, L(m, n2, n3), [[end + 3, by], [end, ty]]);
    });
    tagCol(o.left, -1); tagCol(o.right, 1);   // (v30 counts: Tag[2])
    (o.midTop ?? []).forEach(([m, n2, x, row, dx, rt, n3], j) => { const ty = SY(0) - 9 - (row ?? j) * 5.2; markTag(k, c, rt ? SX(x) + 5 : SX(x) - 24 + (dx ?? 0), ty, m, L(m, n2, n3), [[SX(x), ty], [SX(x), SY(cov)]], rt ? "bubble" : "text"); });
    (o.midBot ?? []).forEach(([m, n2, x, row, dx, rt, n3], j) => { const ty = SY(T) + 9 + (row ?? j) * 5.2; markTag(k, c, rt ? SX(x) + 5 : SX(x) - 24 + (dx ?? 0), ty, m, L(m, n2, n3), [[SX(x), ty], [SX(x), SY(T - cov)]], rt ? "bubble" : "text"); });
    const railRow = (rails: Rail[], ry: number, noteDy: number) => rails.forEach(([m, n2, u, v, note, n3, note30], j) => {
      const at: number[] = []; const pitch = /@125/.test(nt(note, note30)) ? 125 : /@200/.test(nt(note, note30)) && v30 ? 200 : 150;
      for (let x = u + 75; x <= v - 40; x += v30 ? pitch : 150) at.push(SX(x));
      barRail(c, SX(u), ry, SX(v), ry, at); k.circle(SX(u) + 1, ry, 0.45, TH);
      const lb = L(m, n2, n3); if (j === 0) markTag(k, c, SX(u) - 6 - k.tw(lb, 2.4) - 4, ry, m, lb, []); else markTag(k, c, SX(v) + 4.5, ry, m, lb, []);
      k.tx((SX(u) + SX(v)) / 2, ry + noteDy, 2, nt(note, note30), "c");
    });
    railRow(o.railTop, SY(0) - 22, -2); railRow(o.railBot, SY(T) + 22, 4.2);
    k.title(SX(total * 0.3), SY(T) + 32, o.n, "SECTION REINF", "1 : 50");
  };
  const m0s = g.manholes[0], zc = m0s ? m0s.y + m0s.d / 2 : 0, gx: [number, number][] = g.manholes.filter(m => zc > m.y && zc < m.y + m.d).map(m => [m.x, m.x + m.w]);
  const sp = m0s ? m0s.x - 75 : Lc * 0.75;
  const T125 = "T10 @125 mm";
  secC(222, 64, Lc, gx, { n: "2", left: [["B1", 4, 4], ["E", 2, 2], ["A", 18, 18], ["B1", 4, 4]], right: [["F1", 2, 2], ["B1", 2, 2], ["E", 2, 2], ["C", 5, 5], ["E", 2, 2], ["B1", 2, 2], ["F1", 2, 2]],
    midTop: m0s ? [["D", 2, m0s.x - 95], ["F1", 2, m0s.x - 60]] : [], midBot: m0s ? [["D", 2, m0s.x - 95], ["F1", 2, m0s.x - 60]] : [],
    railTop: [["B1", 18, 0, sp, "T10 @150 mm", 26, T125]], railBot: [["B1", 18, 0, sp, "T10 @150 mm", 26, T125]] });
  const zr1 = Wc * 0.45, gx1: [number, number][] = g.manholes.filter(m => zr1 > m.y && zr1 < m.y + m.d).map(m => [m.x, m.x + m.w]);
  secC(48, 206, Lc, gx1, { n: "1", left: [["E", 2, 2], ["A", 18, 18], ["E", 2, 2]], right: [["B1", 2, 2], ["E", 2, 2], ["A", 12, 15], ["E", 2, 2], ["B1", 2, 2]],
    midTop: [["B2", 9, Lc * 0.3, undefined, undefined, undefined, 13], ["F1", 2, Lc * 0.72]], midBot: [["B2", 9, Lc * 0.3, undefined, undefined, undefined, 13], ["F1", 2, Lc * 0.72]],
    railTop: [["B1", 18, 0, sp, "T10 @150 mm", 26, T125], ["B1", 18, sp + 60, Lc, "T10 @150 mm", 26, T125]], railBot: [["B1", 18, 0, sp, "T10 @150 mm", 26, T125], ["B", 5, sp + 60, Lc, "T10 @150 mm", 5, T125]] });
  // section 3 is viewed mirrored (left end = front edge): hooks at ~0.21 W and over the F trimmers below the manhole
  const h1 = nyH[0]!, h2 = nyH[1]!, fB = m0s ? Wc - (m0s.y + m0s.d + 120) : h2 + 25, fR = m0s ? Wc - (m0s.y - 140) : 0, fRok = !!m0s && m0s.y - 140 > 60;
  secC(240, 206, Wc, [], { n: "3", left: [["E1", 2, 2], ["A1", 25, 29], ["E1", 2, 2]], right: [["E1", 2, 2], ["A1", 20, 28], ["E1", 2, 2]], hooks: [h1, h2], rings: [fB, ...(fRok ? [fR] : [])],
    midTop: [["B1", 18, h1 + 110, 1, undefined, undefined, 26], ["F", 2, fB, 1, 0, true], ...(fRok ? [["F", 2, fR, 0, 0, true] as Mid] : [])],
    midBot: [["B1", 18, h1 + 110, 1, undefined, undefined, 26], ["F", 2, fB, 1, 0, true], ...(fRok ? [["F", 2, fR, 0, 0, true] as Mid] : [])],
    railTop: [["B2", 9, 0, Wc * 0.55, "T10 @200 mm", 13, T125], ["B2", 9, Wc * 0.55 + 60, Wc, "T10 @200 mm", 13]], railBot: [["B2", 9, 0, Wc * 0.55, "T10 @200 mm", 13, T125], ["B1", 4, Wc * 0.55 + 60, Wc, "T10 @200 mm", 4]] });
}

// ---------------------------------------------------------------- ES-PL-02 connection details
// The client's ES-PL-02 sheet (base slab CIS details 1:40, detail 4 1:10, lifting detail, CIS corbel plan 1:20) drawn from its
// own vectors at the client's line weights. The base slab section spans the tank width, so it stretches about the slab centre
// with the width (2500 on the client's job and on every 15 / 21 / 25 / 28 KL typical tank).
const HELV: Record<string, number> = { " ": 278, "@": 1015, "-": 333, ".": 278, ":": 278, "/": 278, "(": 333, ")": 333, Ø: 778, m: 833, M: 833, W: 944, w: 722,
  i: 222, l: 222, j: 222, f: 278, t: 278, r: 333, I: 278, J: 500, c: 500, k: 500, s: 500, v: 500, x: 500, y: 500, z: 500, F: 611, T: 611, Z: 611, L: 556,
  A: 667, B: 667, E: 667, K: 667, P: 667, S: 667, V: 667, X: 667, Y: 667, C: 722, D: 722, H: 722, N: 722, R: 722, U: 722, G: 778, O: 778, Q: 778 };
const helvEm = (str: string) => [...str].reduce((a, ch) => a + (HELV[ch] ?? 556), 0) / 1000;
function fillPolys(c: Ctx, polys: [number, number][][], layer: string, pitch = 0.08) {
  const ys = polys.flatMap(p => p.map(q => q[1])), y0 = Math.min(...ys), y1 = Math.max(...ys);
  for (let y = y0 + pitch / 2; y < y1; y += pitch) {
    const xs: number[] = [];
    polys.forEach(p => p.forEach(([xa, ya], i) => { const [xb, yb] = p[(i + 1) % p.length]!; if ((ya > y) !== (yb > y)) xs.push(xa + ((y - ya) * (xb - xa)) / (yb - ya)); }));
    xs.sort((u, v) => u - v); for (let k = 0; k + 1 < xs.length; k += 2) c.line(xs[k]!, y, xs[k + 1]!, y, layer);
  }
}
export function ptConnection(r: Run, c: Ctx) {
  const W = Number((r.inputs as Record<string, unknown> | undefined)?.["width"]) || 2500, dx = (W - 2500) / 40, SPLIT = 98.7;
  const sx = (x: number, y: number) => (y > 45 && y < 112 && x < 172 && x > SPLIT ? x + dx : x);
  for (let i = 0; i < ESPL02_S.length; i += 5) {
    const x1 = ESPL02_S[i]!, y1 = ESPL02_S[i + 1]!, x2 = ESPL02_S[i + 2]!, y2 = ESPL02_S[i + 3]!;
    c.line(sx(x1, y1), y1, sx(x2, y2), y2, `LW-${ESPL02_W[ESPL02_S[i + 4]!]!.toFixed(2)}`);
  }
  ESPL02_F.forEach(([grey, polys]) => fillPolys(c, polys.map(p => { const q: [number, number][] = []; for (let i = 0; i + 1 < p.length; i += 2) q.push([sx(p[i]!, p[i + 1]!), p[i + 1]!]); return q; }), grey ? "FILL-GREY" : "LW-0.10"));
  // text in regular weight at the client's size, narrowed only where Helvetica would run past the client's text width
  ESPL02_T.forEach(([x, y, F, rot, w, str]) => {
    const f = Math.min(F, w / Math.max(0.1, helvEm(str))), h = f / 1.35;
    if (rot === 90) c.text(x, y, h, str, "REG@90"); else c.text(sx(x, y), y - h, h, str, "REG");
  });
}

// ---------------------------------------------------------------- SS-01 precast base (30 KL family)
// The client's 30 KL SS-01(M) / SS-01(R) sheets from their own vectors. Each view scales with the base: plan, section 1
// along the length and the reinforcement views by baseL / 4550, the plan and section 2 across the width by baseW / 3050 —
// piecewise, so the dimension chains and labels outside a view keep their offsets. Keyed texts are recomputed: at the
// client's size (4550 × 3050 × 150, ES 30 KL bars) every one keeps the client's own text, rounding included.
const ss01Cache: Record<string, Float32Array> = {};
function ss01Strokes(b64: string): Float32Array {
  const hit = ss01Cache[b64.slice(0, 64)];
  if (hit) return hit;
  const bin = atob(b64);                                                    // browser and Node ≥ 16
  const n = bin.length / 9, out = new Float32Array(n * 5);
  for (let i = 0; i < n; i++) {
    const o = i * 9, u = (k: number) => (bin.charCodeAt(o + k) | (bin.charCodeAt(o + k + 1) << 8)) / 100;
    out[i * 5] = u(0); out[i * 5 + 1] = u(2); out[i * 5 + 2] = u(4); out[i * 5 + 3] = u(6); out[i * 5 + 4] = bin.charCodeAt(o + 8);
  }
  return (ss01Cache[b64.slice(0, 64)] = out);
}
/** piecewise axis stretch: unchanged before a0, scaled by k across [a0, a1], shifted by the growth after a1 */
const pw = (v: number, a0: number, a1: number, k: number) => (v < a0 ? v : v > a1 ? v + (k - 1) * (a1 - a0) : a0 + (v - a0) * k);
export function ptSs01(r: Run, c: Ctx, kind: "M" | "R") {
  const g = ptGeometry(r), kx = g.baseL / 4550, ky = g.baseW / 3050, D = kind === "M" ? SS01M : SS01R;
  const clientSize = g.baseL === 4550 && g.baseW === 3050 && g.baseT === 150;
  // view transforms in the client's sheet mm, then (R only) a 0.963 fit so the shape column clears our title strip
  const view = (x: number, y: number): [number, number] => {
    if (kind === "M") {
      if (x > 20 && x < 200 && y > 10 && y < 160) return [pw(x, 77.64, 168.63, kx), pw(y, 63.44, 124.42, ky)];
      if (x > 20 && x < 200 && y >= 160 && y < 222) return [pw(x, 77.64, 168.63, kx), y];
      if (x > 20 && x < 200 && y >= 222 && y < 296) return [pw(x, 88.24, 149.25, ky), y];
      return [x, y];
    }
    if (x < 200 && y < 140) return [pw(x, 37.51, 151.26, kx), pw(y, 29.57, 105.81, ky)];
    if (x < 200 && y >= 140 && y < 205) return [pw(x, 37.51, 151.26, kx), y];
    return [x, y];
  };
  const fit = kind === "R" ? 0.963 : 1, F = (x: number, y: number): [number, number] => { const [a, b] = view(x, y); return [10 + (a - 10) * fit, 10 + (b - 10) * fit]; };
  const st = ss01Strokes(D.s);
  for (let i = 0; i < st.length; i += 5) {
    const mx = (st[i]! + st[i + 2]!) / 2, my = (st[i + 1]! + st[i + 3]!) / 2, [vx, vy] = view(mx, my), dx = vx - mx, dy = vy - my;
    // both ends follow the transform of the segment's own view (a chain line crossing the plan edge stretches with it)
    const a = view(st[i]!, st[i + 1]!), b = view(st[i + 2]!, st[i + 3]!);
    const p = Math.abs(a[0] - st[i]! - dx) > 50 ? [st[i]! + dx, st[i + 1]! + dy] : a, q = Math.abs(b[0] - st[i + 2]! - dx) > 50 ? [st[i + 2]! + dx, st[i + 3]! + dy] : b;
    const P = [10 + (p[0]! - 10) * fit, 10 + (p[1]! - 10) * fit], Q = [10 + (q[0]! - 10) * fit, 10 + (q[1]! - 10) * fit];
    c.line(P[0]!, P[1]!, Q[0]!, Q[1]!, `LW-${(D.w[st[i + 4]!]! * fit).toFixed(2)}`);
  }
  D.f.forEach(([grey, polys]) => fillPolys(c, polys.map(pp => { const q: [number, number][] = []; for (let i = 0; i + 1 < pp.length; i += 2) q.push(F(pp[i]!, pp[i + 1]!)); return q; }), grey > 0.85 ? "FILL-LIGHT" : grey ? "FILL-GREY" : "LW-0.10"));
  // ---- recomputed values
  const bars = barsOf(r, "Base slab"), es30 = Object.fromEntries((ES_TANKS["30KL"].rows["Base slab"] as any[]).map(rw => [rw[0], rw]));
  const kg = (b: Bar) => (b.dia * b.dia / 162) * (b.length / 1000) * b.count * (b.n || 1);
  const qty = (b: Bar) => b.count * (b.n || 1);
  const asClient = (b: Bar | undefined) => !!b && !!es30[b.mark] && es30[b.mark][5] === b.length && es30[b.mark][4] === qty(b);
  const allClient = clientSize && bars.length === 7 && bars.every(asClient);
  const n1 = [840, g.baseL - 2180, 1340], vol = (g.baseL * g.baseW * g.baseT) / 1e9;
  const val = (key: string, orig: string): string => {
    const [kindK, a, b2, d2] = key.split(":");
    if (kindK === "c") {
      if (clientSize) return orig;
      switch (a) {
        case "baseL": return String(g.baseL); case "baseL-1": return String(g.baseL - 1); case "geoMid": return String(g.baseL - 950);
        case "s1mid": return String(g.baseL - 951); case "n1a": return String(n1[0]); case "n1b": return String(n1[1]); case "n1c": return String(n1[2]);
        case "baseW": return String(g.baseW); case "geoMidW": return String(g.baseW - 850); case "n1mW": return String(g.baseW - 1260);
        case "vol": return `${vol.toFixed(2)} m³`; case "wt": return `${(vol * DENSITY).toFixed(2)} kg`;
      }
      return orig;
    }
    if (kindK === "lab") { const bb = pick(bars, a!), e = es30[a!]; if (!bb || !e || asClient(bb)) return orig; return `-(${Math.max(1, Math.round(Number(b2) * qty(bb) / e[4]))}) -T${d2}`; }
    if (kindK === "tab") {
      const bb = pick(bars, a!); if (!bb) return orig; if (asClient(bb)) return orig;
      const dims = (bb.dims ?? {}) as Record<string, number>;
      switch (b2) {
        case "dia": return `${bb.dia} mm`; case "shape": return bb.shape; case "len": return `${bb.length} mm`;
        case "tot": return `${bb.length * qty(bb)} mm`; case "qty": return String(qty(bb)); case "wt": return `${kg(bb).toFixed(2)} kg`;
        case "F": return orig; default: return `${Math.round(dims[b2!] ?? 0)} mm`;
      }
    }
    if (allClient) return orig;
    if (kindK === "tot") return a === "tot" ? `${sum(bars.map(bb => bb.length * qty(bb)))} mm` : a === "qty" ? String(sum(bars.map(qty))) : `${sum(bars.map(kg)).toFixed(2)} kg`;
    if (kindK === "sum") {
      const sel = a === "all" ? bars : bars.filter(bb => String(bb.dia) === a);
      return b2 === "dia" ? orig : b2 === "tot" ? `${sum(sel.map(bb => bb.length * qty(bb)))} mm` : `${sum(sel.map(kg)).toFixed(2)} kg`;
    }
    return orig;
  };
  D.t.forEach(([x, y, Fs, rot, w, str, key]) => {
    const out = key ? val(key, str) : str;
    // the client's font has narrower figures ("1") than Helvetica: allow 15 % before shrinking to the client's text width
    const f = Math.min(Fs, (1.15 * w) / Math.max(0.1, helvEm(str))) * fit;
    const nw = helvEm(out) * f;
    if (rot === 90) {
      const [cx, cy] = view(x, y - w / 2), [X, Y] = [10 + (cx - 10) * fit, 10 + (cy - 10) * fit];
      c.text(X, key ? Y + nw / 2 : 10 + (view(x, y)[1] - 10) * fit, f / 1.35, out, "REG@90");
    } else {
      const [cx, cy] = view(x + w / 2, y), X = 10 + (cx - 10) * fit, Y = 10 + (cy - 10) * fit, h = f / 1.35;
      const x0 = key ? X - nw / 2 : 10 + (view(x, y)[0] - 10) * fit;
      c.text(x0, Y - h, h, out, "REG");
    }
  });
}

/** Draw one generated PT sheet. */
export function drawPtSheet(piece: PtPiece, mark: string, typical: string[], r: Run, line: LineFn, text: TextFn, kind: "M" | "R" | "GA") {
  if (piece === "BIG") return ptBig(r, { line, text }, mark as PtBigSheet);
  const c: Ctx = { line, text };
  if (piece === "LAYOUT") return ptLayout(r, c);
  if (piece === "LONG" || piece === "SHORT") return kind === "M" ? ptWallMould(r, mark, typical, c) : ptWallReinf(r, mark, c);
  if (piece === "COVER") return kind === "M" ? ptCoverMould(r, c) : ptCoverReinf(r, c);
  if (piece === "BASE") return kind === "GA" ? ptConnection(r, c) : ptSs01(r, c, kind);
}
