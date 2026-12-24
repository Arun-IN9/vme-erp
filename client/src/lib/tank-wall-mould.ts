// PW-01 / PW-02 mould sheets for CUSTOMIZED PT tanks, laid out like the client's 45KL sheets
// (ESP22077 PW-01(M) Rev 3 and PW-02(M) Rev 3). Every chain is a rule of L, W, H; at 6000 x 2500 x 3000
// the output reproduces the 45KL numbers. Emits only line/text primitives, so sheets.ts's PDF and DXF
// writers draw it unchanged and wallSvg() gives the identical screen preview.

export type LineFn = (x1: number, y1: number, x2: number, y2: number, layer?: string) => void;
export type TextFn = (x: number, y: number, h: number, s: string, layer?: string) => void;

// ---------- rules fitted on the 45KL sheets (mm) ----------
const T = 125, CORBEL_P = 175, CORBEL_H = 200;
const Z_TOP = 630, Z_TOE = 750;              // PW-02 vertical zones (630 | mid | 750)
const S_TOP = 660, S_TOE = 730;              // PW-01 vertical zones (660 | mid | 730)
const COLUMN_W = 750, COLUMN_FROM = 4000;    // client rule: column when the PW-02 panel is longer than 4 m
const CORBEL_MID = [1435, 790, 1435];        // PW-02 corbel run either side of the column
const POCKET_W = 200, DOWEL_PROJ = 495, DUCT_SQ = 75, DUCT_PITCH = 400, DUCT_FIRST = 264;
const DENSITY = 2500;
const r5 = (v: number) => Math.round(v / 5) * 5;
const sum = (a: number[]) => a.reduce((s, v) => s + v, 0);
const gaps = (stops: number[], len: number) => { const p = [0, ...stops, len]; return p.slice(1).map((v, i) => Math.round(v - p[i]!)); };

export type WallSpec = ReturnType<typeof wallSpec>;

/** L, W, H are the tank's clear dimensions. PW-02 = L - 300, PW-01 = W + 250, panel height = H + 150 (45KL convention). */
/** An opening drawn in the configurator's opening editor, in panel mm with the origin at the panel's
 *  bottom-left corner (x / y = lower-left corner of the opening's bounding box). */
export type WallOpening = {
  ref: string; name: string; type: "circle" | "rect" | "cut" | "polygon";
  x0: number; y0: number; w: number; h: number; dia?: number;
  corner?: string; pts?: [number, number][];
  trDia: number; top: number; bot: number; side: number; diag: number; anch: number;
};

export function normaliseOpenings(raw: any[] | undefined, len: number, h: number): WallOpening[] {
  if (!Array.isArray(raw)) return [];
  return raw.map((o: any, i: number): WallOpening | null => {
    const type = (o?.type === "circle" || o?.type === "cut" || o?.type === "polygon") ? o.type : "rect";
    const dia = Number(o?.dia) || undefined;
    let w = Number(o?.width) || dia || 160, hh = Number(o?.height) || dia || 160;
    if (type === "circle") { w = dia || w; hh = w; }
    if (type === "cut" && !Number(o?.height)) hh = Math.round(w * Math.tan(((Number(o?.angle) || 65) * Math.PI) / 180));
    let x0 = Number(o?.x) || 0, y0 = Number(o?.y) || 0;
    let pts: [number, number][] | undefined;
    if (type === "polygon" && Array.isArray(o?.points) && o.points.length > 2) {
      const pp: [number, number][] = o.points.map((p: any) => [Number(p[0]) || 0, Number(p[1]) || 0] as [number, number]);
      pts = pp;
      const xs = pp.map(p => p[0]), ys = pp.map(p => p[1]);
      x0 = Math.min(...xs); y0 = Math.min(...ys); w = Math.max(...xs) - x0; hh = Math.max(...ys) - y0;
    }
    if (!(w > 0 && hh > 0)) return null;
    x0 = Math.max(0, Math.min(len - w, x0)); y0 = Math.max(0, Math.min(h - hh, y0));
    const t = o?.trimmers ?? {};
    return {
      ref: `OP${i + 1}`, name: String(o?.name || (type === "circle" ? "Pipe sleeve" : type === "cut" ? "Corner cut" : "Opening")),
      type, x0, y0, w, h: hh, dia: type === "circle" ? w : undefined, corner: o?.corner || "br", pts,
      // same defaults as the tank BBS (tank.ts cutout trimmers) so drawing marks = BBS marks
      trDia: Number(t.barDia) || 12, top: Number(t.topCount) || 2, bot: Number(t.botCount) || 2, side: Number(t.sideCount) || 2,
      diag: Number(t.diagonalCount) || (type === "cut" ? 2 : type === "rect" ? 4 : 0), anch: Number(t.anchorageLen) || 450,
    };
  }).filter((o): o is WallOpening => !!o);
}

export const openingArea = (o: WallOpening) => (o.type === "circle" ? Math.PI * (o.w / 2) ** 2 : o.type === "cut" ? 0.5 * o.w * o.h : o.w * o.h);
export const openingSize = (o: WallOpening) => (o.type === "circle" ? `Ø${Math.round(o.w)}` : `${Math.round(o.w)}×${Math.round(o.h)}`);

export function wallSpec(mark: string, L: number, W: number, H: number, rawOpenings: any[] = []) {
  const long = mark === "PW-02" || mark === "PW-04";
  const len = long ? L - 300 : W + 2 * T, h = H + 150;
  const openings = normaliseOpenings(rawOpenings, len, h);
  const column = long && len > COLUMN_FROM;
  const half = (len - COLUMN_W) / 2;
  // sleeves / N1 (45KL: 610 | 1650 | 1180 | 1650 | 610)
  const sleeves = long
    ? column
      ? (() => { const e = r5(610 + 0.1 * (len - 5700)); const inner = r5(len / 2 - 590); return [e, inner, len - inner, len - e]; })()
      : [r5(len * 0.2), len - r5(len * 0.2)]
    : [570, len - 570];
  const corbel = long
    ? column ? [(len - sum(CORBEL_MID)) / 2, ...CORBEL_MID, (len - sum(CORBEL_MID)) / 2] : [r5(len * 0.179), len - 2 * r5(len * 0.179), r5(len * 0.179)]
    : [T, len - 2 * T, T];
  // duct rows (PW-01 edge squares; PW-02 corrugated ducts along the panel)
  const ducts: number[] = [];
  for (let y = DUCT_FIRST + DUCT_SQ / 2; y + DUCT_SQ / 2 <= h - 411 + 0.5; y += DUCT_PITCH) ducts.push(y); // 45KL: 7 rows, last square 411 above the foot
  // dowels: T10@100 both faces; none across the column
  const dowels: number[] = [];
  if (long) {
    for (let x = 50; x <= len - 50 + 0.5; x += 100) if (!column || x < half - 50 || x > len - half + 50) dowels.push(x);
  } else { const n = 28; for (let i = 0; i < n; i++) dowels.push(T + ((len - 2 * T) * i) / (n - 1)); }
  // T10 U-bar ties: PW-02 at 1000 centred, PW-01 four 50-wide ties
  const kk = Math.max(1, Math.floor((len / 2 - 800) / 1000));
  const ties = long ? Array.from({ length: 2 * kk + 1 }, (_, j) => len / 2 + (j - kk) * 1000) : [];
  const zones = long ? [Z_TOP, h - Z_TOP - Z_TOE, Z_TOE] : [S_TOP, h - S_TOP - S_TOE, S_TOE];
  const volumeSolid = (len * T * h + (sum(corbel) - corbel[0]! - corbel[corbel.length - 1]! + (column ? -790 : 0)) * CORBEL_P * CORBEL_H + (column ? COLUMN_W * CORBEL_P * h : 0)) / 1e9 + (long ? 0 : 0.11);
  const volume = volumeSolid - openings.reduce((a, o) => a + (openingArea(o) * T) / 1e9, 0);
  const weight = volume * DENSITY, n = sleeves.length;
  const inserts: [string, string, string][] = long
    ? [["N1", weight > 4500 ? "RR-SA-3.0-160" : "RR-SA-2.5-150", String(n)], ["N4", "RR-SA-1.4-160", String(2 * n)], ...(column ? [["N10", "40 Dia Duct", String(n)] as [string, string, string]] : [])]
    : [["N1", "RR-SA-2.5-150", "2"], ["N2", "30 Dia Duct", String(2 * ducts.length)], ["N4", "RR-SA-1.4-110", "4"], ["N10", "40 Dia Duct", "2"]];
  return {
    mark, long, len, h, column, half, sleeves, corbel, ducts, dowels, ties, zones, volume, weight, inserts,
    openings,
    // a panel with openings no longer shares its mould with the opposite wall
    typical: (openings.length ? [mark] : long ? ["PW-02", "PW-04"] : ["PW-01", "PW-03"]) as string[],
    n5: 2 * dowels.length,
    scale: long ? (len > 6000 ? 50 : 40) : 30,
  };
}

export function kit(s: { scale: number }, line: LineFn, text: TextFn, scale = s.scale) {
  const k = 1 / scale, FS = 2.6;
  const tw = (str: string, h: number) => str.length * h * 0.56;
  const tx = (x: number, y: number, h: number, str: string, a: "l" | "c" | "r" = "l") =>
    text(a === "l" ? x : a === "c" ? x - tw(str, h) / 2 : x - tw(str, h), y - h, h, str);
  const poly = (pts: [number, number][], layer = "CONCRETE") => pts.slice(1).forEach((p, i) => line(pts[i]![0], pts[i]![1], p[0], p[1], layer));
  const rect = (x: number, y: number, w: number, h: number, layer = "CONCRETE") => poly([[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]], layer);
  const fill = (x: number, y: number, w: number, h: number) => { for (let yy = y; yy <= y + h; yy += 0.18) line(x, yy, x + w, yy, "CONCRETE"); };
  const dashed = (x1: number, y1: number, x2: number, y2: number, layer = "DIMS", d = 1.2) => {
    const L = Math.hypot(x2 - x1, y2 - y1), n = Math.max(1, Math.floor(L / d));
    for (let i = 0; i < n; i += 2) line(x1 + ((x2 - x1) * i) / n, y1 + ((y2 - y1) * i) / n, x1 + ((x2 - x1) * (i + 1)) / n, y1 + ((y2 - y1) * (i + 1)) / n, layer);
  };
  const circle = (cx: number, cy: number, r: number, layer = "CONCRETE") => {
    for (let i = 0; i < 20; i++) { const a = (i / 20) * 2 * Math.PI, b = ((i + 1) / 20) * 2 * Math.PI; line(cx + r * Math.cos(a), cy + r * Math.sin(a), cx + r * Math.cos(b), cy + r * Math.sin(b), layer); }
  };
  const tri = (pts: [number, number][]) => { // solid triangle by fan lines
    const [a, b, c] = pts as [[number, number], [number, number], [number, number]];
    for (let t = 0; t <= 1.0001; t += 0.08) line(a[0], a[1], b[0] + (c[0] - b[0]) * t, b[1] + (c[1] - b[1]) * t, "CONCRETE");
  };
  const tick = (x: number, y: number) => line(x - 0.8, y + 0.8, x + 0.8, y - 0.8, "DIMS");
  const arrowTag = (x: number, y: number, tag: string) => {
    line(x, y, x + 7, y, "DIMS"); tri([[x + 0.6, y], [x + 2.8, y - 0.8], [x + 2.8, y + 0.8]]); tx(x + 8, y + 1, FS, tag);
  };
  /** horizontal chain (model mm) at sheet y from sheet x0; witness lines down to sheet y `wit` */
  const hchain = (x0: number, y: number, vals: number[], o: { tag?: string; wit?: number; join?: string; labels?: string[] } = {}) => {
    const xs = [x0]; vals.forEach(v => xs.push(xs[xs.length - 1]! + v * k));
    line(xs[0]!, y, xs[xs.length - 1]!, y, "DIMS");
    xs.forEach(x => { tick(x, y); if (o.wit !== undefined) dashed(x, y + 0.6, x, o.wit); });
    if (o.join) tx((xs[0]! + xs[xs.length - 1]!) / 2, y - 0.7, FS, o.join, "c");
    else vals.forEach((v, i) => {
      const lb = o.labels?.[i] ?? String(Math.round(v)), seg = xs[i + 1]! - xs[i]!;
      let x = (xs[i]! + xs[i + 1]!) / 2, a: "l" | "c" | "r" = "c";
      if (tw(lb, FS) > seg - 0.5) { if (i === 0) { x = xs[0]! - 0.5; a = "r"; } else if (i === vals.length - 1) { x = xs[i + 1]! + 0.5; a = "l"; } }
      tx(x, y - 0.7, FS, lb, a);
    });
    if (o.tag) arrowTag(xs[xs.length - 1]! + 1, y, o.tag);
  };
  /** vertical chain at sheet x from sheet y0, numbers left of the line */
  const vchain = (x: number, y0: number, vals: number[], o: { join?: string; right?: boolean; labels?: string[] } = {}) => {
    const ys = [y0]; vals.forEach(v => ys.push(ys[ys.length - 1]! + v * k));
    line(x, ys[0]!, x, ys[ys.length - 1]!, "DIMS"); ys.forEach(y => tick(x, y));
    // Revit style: vertical dimension text reads upward along the line, centred on its segment. A value that does not fit
    // its segment steps one text height further out (e.g. "150 50" at a corbel, "105 40" at the U-bar legs).
    const put = (yy: number, lb: string, out = 0) => {
      const w = tw(lb, FS), d = 1.0 + out * (FS + 0.5);
      text(o.right ? x + d + FS : x - d, yy + w / 2, FS, lb, "TEXT@90");
    };
    if (o.join) put((ys[0]! + ys[ys.length - 1]!) / 2, o.join);
    else { let prevOut = 0; vals.forEach((v, i) => { const lb = o.labels?.[i] ?? String(Math.round(v)), seg = ys[i + 1]! - ys[i]!; const fits = seg >= tw(lb, FS) + 0.4; const out = fits ? 0 : prevOut ? 0 : 1; prevOut = fits ? 0 : out; put((ys[i]! + ys[i + 1]!) / 2, lb, out); }); }
  };
  const bubble = (x: number, y: number, t: string, r = 2.4) => { circle(x, y, r, "SHEET"); tx(x, y + 0.9, FS, t, "c"); };
  const callout = (x: number, y: number, mark: string, label: string, toX: number, toY: number) => {
    line(x + 2.4, y, toX, toY, "DIMS"); bubble(x, y, mark); tx(x + 3, y + 0.9, FS, label);
  };
  const cut = (x: number, y: number, n: string, dir: "down" | "left") => {
    circle(x, y, 3, "SHEET"); tx(x, y + 1, 2.6, n, "c");
    if (dir === "down") tri([[x, y + 6.5], [x - 2.6, y + 3], [x + 2.6, y + 3]]); else tri([[x - 6.5, y], [x - 3, y - 2.6], [x - 3, y + 2.6]]);
  };
  const title = (x: number, y: number, n: string, name: string, scale: string) => {
    circle(x, y, 3.8, "SHEET"); tx(x, y + 1.4, 3.4, n, "c");
    tx(x + 7, y - 0.4, 4.6, name); tx(x + 7, y + 5.4, 3, scale);
  };
  const table = (x: number, y: number, head: string, cols: string[], widths: number[], rows: string[][]) => {
    const w = sum(widths), rh = 4.4;
    fill(x, y, w, 5); tx(x + w / 2, y + 3.6, 2, "", "c"); // client tables carry a solid black head band
    tx(x + w / 2, y - 0.8, 2, head, "c");
    const all = [cols, ...rows];
    rect(x, y + 5, w, all.length * rh, "SHEET");
    all.forEach((r, ri) => { let cx = x; r.forEach((c, ci) => { tx(cx + widths[ci]! / 2, y + 5 + rh * (ri + 1) - 1.2, 1.9, c, "c"); cx += widths[ci]!; }); if (ri) line(x, y + 5 + rh * ri, x + w, y + 5 + rh * ri, "SHEET"); });
    let cx = x; widths.slice(0, -1).forEach(cw => { cx += cw; line(cx, y + 5, cx, y + 5 + all.length * rh, "SHEET"); });
  };
  /** wireframe isometric fitted into a w x h box centred at (cx, cy) */
  const iso = (cx: number, cy: number, w: number, h: number, boxes: [number, number, number, number, number, number][], extra: (P: (x: number, y: number, z: number) => [number, number]) => void) => {
    const c = Math.cos(Math.PI / 6), raw = (x: number, y: number, z: number): [number, number] => [(x - y) * c, -(z + (x + y) * 0.5)];
    const pts = boxes.flatMap(([x0, y0, z0, x1, y1, z1]) => [raw(x0, y0, z0), raw(x1, y1, z1), raw(x1, y0, z0), raw(x0, y1, z1), raw(x0, y1, z0), raw(x1, y0, z1)]);
    const minX = Math.min(...pts.map(p => p[0])), maxX = Math.max(...pts.map(p => p[0])), minY = Math.min(...pts.map(p => p[1])), maxY = Math.max(...pts.map(p => p[1]));
    const sz = Math.min(w / (maxX - minX), h / (maxY - minY));
    const P = (x: number, y: number, z: number): [number, number] => { const [a, b] = raw(x, y, z); return [cx + (a - (minX + maxX) / 2) * sz, cy + (b - (minY + maxY) / 2) * sz]; };
    for (const [x0, y0, z0, x1, y1, z1] of boxes) {
      const v = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]] as const;
      [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]].forEach(([a, b]) => { const p = P(...v[a!]!), q = P(...v[b!]!); line(p[0], p[1], q[0], q[1]); });
    }
    extra(P);
  };
  return { k, FS, tw, tx, poly, rect, fill, dashed, circle, tri, tick, arrowTag, hchain, vchain, bubble, callout, cut, title, table, iso };
}


// ---------- customer openings (pipes, cutouts, corner cuts) ----------
export type Kit = ReturnType<typeof kit>;
/** opening outline in face mm (origin bottom-left) as a closed point list */
export function openingOutline(o: WallOpening): [number, number][] | null {
  const { x0, y0, w, h } = o;
  if (o.type === "polygon" && o.pts) return [...o.pts, o.pts[0]!];
  if (o.type === "cut") {
    const c = o.corner || "br";
    const P: Record<string, [number, number][]> = {
      bl: [[x0, y0], [x0 + w, y0], [x0, y0 + h]], br: [[x0 + w, y0], [x0, y0], [x0 + w, y0 + h]],
      tl: [[x0, y0 + h], [x0 + w, y0 + h], [x0, y0]], tr: [[x0 + w, y0 + h], [x0, y0 + h], [x0 + w, y0]],
    };
    const t = P[c] ?? P.br!; return [...t, t[0]!];
  }
  if (o.type === "rect") return [[x0, y0], [x0 + w, y0], [x0 + w, y0 + h], [x0, y0 + h], [x0, y0]];
  return null;
}

/** Elevation: outline + centre lines, position dimensions from the left edge and from the foot, ref bubble. */
export function drawOpeningsElevation(K: Kit, s: Pick<WallSpec, "openings" | "h">, line: LineFn, gx: (m: number) => number, gy: (m: number) => number) {
  const H = s.h, k = K.k, fy = (yb: number) => gy(H - yb); // face y (from bottom) -> sheet y
  s.openings.forEach(o => {
    const cx = o.x0 + o.w / 2, cy = o.y0 + o.h / 2;
    if (o.type === "circle") {
      const r = (o.w / 2) * k;
      K.circle(gx(cx), fy(cy), r, "CONCRETE"); K.circle(gx(cx), fy(cy), Math.max(0.2, r - 0.5), "CONCRETE");
      line(gx(cx) - r - 1.5, fy(cy), gx(cx) + r + 1.5, fy(cy), "DIMS"); line(gx(cx), fy(cy) - r - 1.5, gx(cx), fy(cy) + r + 1.5, "DIMS");
      K.hchain(gx(0), fy(o.y0) + 3, [cx], { labels: [String(Math.round(cx))] });
      K.vchain(gx(cx) + r + 3, fy(cy), [cy], { right: true });
    } else {
      const pts = openingOutline(o)!;
      K.poly(pts.map(([x, y]) => [gx(x), fy(y)] as [number, number]));
      if (o.type === "rect") { K.dashed(gx(o.x0), fy(o.y0), gx(o.x0 + o.w), fy(o.y0 + o.h), "DIMS", 0.8); K.dashed(gx(o.x0), fy(o.y0 + o.h), gx(o.x0 + o.w), fy(o.y0), "DIMS", 0.8); }
      if (o.x0 > 1) K.hchain(gx(0), fy(o.y0) + 3, [o.x0, o.w]); else K.hchain(gx(0), fy(o.y0) + 3, [o.w]);
      K.vchain(gx(o.x0 + o.w) + 3, fy(o.y0 + o.h), o.y0 > 1 ? [o.h, o.y0] : [o.h], { right: true });
    }
    const bx = gx(o.x0 + o.w) + 4, by = fy(o.y0 + o.h) - 3.5;
    K.bubble(bx, by, o.ref.replace("OP", "O"), 2.2); line(bx - 1.6, by + 1.6, gx(o.x0 + o.w * 0.8), fy(o.y0 + o.h * 0.8), "DIMS");
  });
}

/** Opening schedule table (mould sheet). */
export function openingTable(K: Kit, s: Pick<WallSpec, "openings" | "mark">, x: number, y: number, compact = false) {
  if (!s.openings.length) return;
  const pos = (o: WallOpening) => [String(Math.round(o.type === "circle" ? o.x0 + o.w / 2 : o.x0)), String(Math.round(o.type === "circle" ? o.y0 + o.h / 2 : o.y0))];
  if (compact) K.table(x, y, `Openings ${s.mark}`, ["Ref", "Size", "Left", "Foot"], [8, 18, 11, 11], s.openings.map(o => [o.ref.replace("OP", "O"), openingSize(o), ...pos(o)]));
  else K.table(x, y, `Opening Schedule For ${s.mark}`, ["Ref", "Type", "Size", "From left", "From foot"], [10, 24, 16, 16, 16],
    s.openings.map(o => [o.ref.replace("OP", "O"), o.name.slice(0, 14), openingSize(o), ...pos(o)]));
  K.tx(x, y + 5 + (s.openings.length + 1) * 4.4 + 3, 1.5, compact ? "Ø: to centre; others: lower-left corner" : "Circular openings dimensioned to centre; others to the lower-left corner.");
}

/** Trimmer bars around each opening, matching the tank BBS marks TR-T / TR-B / TR-S / TR-D. */
export function trimmerBars(o: WallOpening, i: number) {
  const n = i + 1, hs = Math.round(o.w + 2 * o.anch), vs = Math.round(o.h + 2 * o.anch);
  return [
    ...(o.top ? [[`TR-T${n}`, o.trDia, o.top, hs]] : []), ...(o.bot ? [[`TR-B${n}`, o.trDia, o.bot, hs]] : []),
    ...(o.side ? [[`TR-S${n}`, o.trDia, o.side * 2, vs]] : []),
    ...(o.diag ? [[`TR-D${n}`, Math.min(o.trDia, 10), o.diag, Math.round(Math.SQRT2 * 200 + 2 * o.anch)]] : []),
  ] as [string, number, number, number][];
}

export function wallMould(s: WallSpec, line: LineFn, text: TextFn) {
  const K = kit(s, line, text);
  const { k, FS, tx, poly, rect, fill, dashed, circle, tri, tick, hchain, vchain, callout, cut, title, table, iso } = K;
  const scaleTxt = `1 : ${s.scale}`;
  if (s.long) longWall(); else shortWall();

  // =====================================================================================
  function longWall() {
    const L = s.len, H = s.h, X0 = 74, Y0 = 66, gx = (m: number) => X0 + m * k, gy = (m: number) => Y0 + m * k, XR = gx(L);
    const sl = s.sleeves, colC = s.column ? [s.half, COLUMN_W, s.half] : null;
    // ---- elevation outline, corbel steps, pockets
    rect(gx(0), gy(0), L * k, H * k);
    drawOpeningsElevation(K, s, line, gx, gy);
    s.sleeves.forEach(c => {
      poly([[gx(c - POCKET_W / 2), gy(0)], [gx(c - POCKET_W / 2), gy(250)], [gx(c + POCKET_W / 2), gy(250)], [gx(c + POCKET_W / 2), gy(0)]]);
      rect(gx(c - 30), gy(150), 60 * k, 60 * k); circle(gx(c), gy(180), 0.35);
      line(gx(c) - 0.6, gy(Z_TOP), gx(c) + 0.6, gy(Z_TOP)); line(gx(c) - 0.6, gy(H - Z_TOE), gx(c) + 0.6, gy(H - Z_TOE)); // N4
    });
    const corbelX = [0, ...s.corbel.map((_, i) => sum(s.corbel.slice(0, i + 1)))];
    for (let i = 1; i < corbelX.length - 1; i += 2) { const a = corbelX[i]!, b = corbelX[i + 1]!; dashed(gx(a), gy(CORBEL_H), gx(b), gy(CORBEL_H), "CONCRETE", 1.6); }
    fill(gx(-60) - 6, gy(0) - 1.1, 6, 1.1); // casting-face marker
    if (s.column) {
      const a = gx(s.half), b = gx(L - s.half);
      line(a, gy(0), a, gy(H)); line(b, gy(0), b, gy(H));
      // column recess at the foot (hatched) and 50 sleeve marks
      const y1 = gy(H - 115), y2 = gy(H);
      dashed(a, y1, b, y1, "CONCRETE", 0.8);
      for (let x = a; x < b - 0.1; x += 2.5) { line(x, y1, Math.min(x + 2.5, b), y2, "CONCRETE"); line(Math.min(x + 2.5, b), y1, x, y2, "CONCRETE"); }
      circle(gx(sl[2]! + 250), gy(150), 0.7); line(gx(sl[2]! + 250) + 0.6, gy(150) - 0.6, gx(sl[2]! + 250) + 7, gy(150) - 7, "DIMS"); tx(gx(sl[2]! + 250) - 6, gy(150) + 9, 2.4, "40Ø hole");
    }
    // corrugated PT ducts (dashed) at 400 c/c
    s.ducts.forEach(d => (colC ? [[60, s.half], [L - s.half, L - 60]] : [[60, L - 60]]).forEach(([a, b]) => dashed(gx(a!), gy(d), gx(b!), gy(d), "REBAR-PT", 2)));
    // dowels N5 and U-bar ties
    s.dowels.forEach(d => { line(gx(d), gy(H - Z_TOE + 40), gx(d), gy(H)); line(gx(d), gy(H), gx(d), gy(H + DOWEL_PROJ), "REBAR-VERTICAL"); });
    line(gx(0), gy(H - 115), gx(L), gy(H - 115), "CONCRETE");
    s.ties.forEach(t => { if (!s.column || Math.abs(t - L / 2) > COLUMN_W / 2) fill(gx(t) - 0.9, gy(H) + 0.3, 1.8, 5); });
    // ---- tiers above (45KL order)
    const tiers: [number[], string][] = [
      [[L], "LENGTH"], [s.corbel, "CORBEL"], [gaps(sl, L), "N1/N4/ERECTION SLEEVE"],
      ...(colC ? [[colC, "RECESS"] as [number[], string]] : []), [gaps(sl, L), "N2"],
      ...(colC ? [[colC, "COLUMN"] as [number[], string]] : []), [gaps(sl, L), "E.SLEEVE"],
      [gaps(sl.flatMap(c => [c - POCKET_W / 2, c + POCKET_W / 2]), L), "CORBEL"],
    ];
    const tierY = (i: number) => Y0 - 6 - (tiers.length - 1 - i) * 5.4;
    tiers.forEach(([v, tag], i) => hchain(X0, tierY(i), v, { tag, wit: Y0 }));
    cut(gx(s.half - 200), Y0 - 3.8, "2", "down"); cut(gx(L - 300), Y0 - 3.8, "1", "down");
    // ---- left verticals (45KL: 3150 | 50 150 | 630 1770 750 | 3035 | 630 1770 750 | 3150 | 115 495 | 35 495)
    vchain(X0 - 56, Y0, [H]);
    vchain(X0 - 49, Y0, [50, 150], { join: "50 150" });
    vchain(X0 - 42, Y0, s.zones);
    vchain(X0 - 35, Y0, [H - 115]);
    vchain(X0 - 28, Y0, s.zones);
    vchain(X0 - 21, Y0, [H]);
    vchain(X0 - 13, gy(H - 115), [115, DOWEL_PROJ]);
    vchain(X0 - 5, gy(H - 35), [35, DOWEL_PROJ]);
    // ---- under elevation: U-bar row and N5 row
    const yU = gy(H + DOWEL_PROJ) + 6, yN = yU + 5.6;
    hchain(X0, yU, gaps(s.ties, L), { tag: "T10-U BAR", wit: gy(H) });
    const n5 = colC ? [50, s.half - 100, 50, COLUMN_W, 50, s.half - 100, 50] : [50, L - 100, 50];
    hchain(X0, yN, n5, { tag: "N5", labels: n5.map(v => (v > 1000 ? "T10@100C/C" : String(v))) });
    title(X0 + (L * k) / 2 - 18, yN + 10, "A", "ELEVATION", scaleTxt);

    // ---- SECTION 1 (through a sleeve): corbel on the inner face
    const S1 = XR + 47, sx = (m: number) => S1 + m * k; // m from the corbel tip
    poly([[sx(0), gy(0)], [sx(CORBEL_P + T), gy(0)], [sx(CORBEL_P + T), gy(H)], [sx(CORBEL_P), gy(H)], [sx(CORBEL_P), gy(CORBEL_H)], [sx(0), gy(CORBEL_H)], [sx(0), gy(0)]]);
    rect(sx(CORBEL_P + 20), gy(50), 85 * k, 150 * k); // pocket + sleeve
    line(sx(CORBEL_P + T / 2), gy(40), sx(CORBEL_P + T / 2), gy(300), "CONCRETE");
    tri([[sx(CORBEL_P + T) + 0.7, gy(H * 0.45)], [sx(CORBEL_P + T) + 3.2, gy(H * 0.45) - 1.6], [sx(CORBEL_P + T) + 3.2, gy(H * 0.45) + 1.6]]);
    const dx = sx(CORBEL_P + T / 2);
    poly([[dx, gy(H - 300)], [dx, gy(H + DOWEL_PROJ - 4)], [dx + 55 * k, gy(H + DOWEL_PROJ - 4)]], "REBAR-VERTICAL");
    tx(dx + 55 * k + 7, gy(H + DOWEL_PROJ) + 1, FS, "N5"); line(dx + 55 * k + 0.5, gy(H + DOWEL_PROJ - 4), dx + 55 * k + 6, gy(H + DOWEL_PROJ - 4), "DIMS");
    hchain(sx(CORBEL_P), Y0 - 30, [T], { tag: "RECESS" });
    hchain(sx(0), Y0 - 24, [CORBEL_P, T], { tag: "CORBEL", join: `${CORBEL_P} ${T}` });
    hchain(sx(CORBEL_P), Y0 - 18, [63, 62], { tag: "N1", join: "63 63" });
    hchain(sx(0), Y0 - 12, [CORBEL_P + T], { tag: "SLEEVE", wit: Y0 });
    vchain(sx(0) - 4, gy(0), [50, 150], { join: "50 150" });
    vchain(sx(0) - 9, gy(0), [200]);
    vchain(sx(0) - 14, gy(0), [100, 300], { join: "100 300" });
    vchain(sx(0) - 19, gy(0), [H - 115]);
    vchain(dx - 3, gy(H - 115), [115, DOWEL_PROJ]);
    vchain(dx + 8, gy(H - 35), [35, DOWEL_PROJ - 4], { right: true });
    hchain(dx - 35 * k, gy(H + DOWEL_PROJ) + 4, [35, 35], { join: "35 35" });
    hchain(dx, gy(H + DOWEL_PROJ) + 8, [55]);
    title(S1, gy(H + DOWEL_PROJ) + 18, "1", "SECTION", scaleTxt);

    // ---- SECTION 2 (through the column) with the four T16 bar sets
    if (s.column) {
      const S2 = S1 + 46, st = S2 + 175 * k;
      poly([[S2, gy(0)], [st + T * k, gy(0)], [st + T * k, gy(H)], [S2, gy(H)], [S2, gy(0)]]);
      line(st, gy(0), st, gy(H), "CONCRETE");
      tri([[st - 0.6, gy(H * 0.33)], [st - 3, gy(H * 0.33) - 1.6], [st - 3, gy(H * 0.33) + 1.6]]);
      const bars: [number, string][] = [[H - 546, "L1"], [H - 380, "J"], [H - 214, "L"], [H - 48, "K"]];
      const labelY = [gy(380), gy(760), gy(H - 214) + 4, gy(H - 48) + 4];
      bars.forEach(([z, m], i) => {
        line(st - 930 * k, gy(z), st + T * k - 1, gy(z), "REBAR-VERTICAL");
        callout(i < 2 ? S2 - 12 : st - 930 * k - 20, labelY[i]!, m, "-T16 @150 mm", i < 2 ? S2 + 6 : st - 930 * k, i < 2 ? labelY[i]! : gy(z));
      });
      hchain(st - 930 * k, gy(H - 214) - 6, [930]);
      hchain(S2, Y0 - 18, [CORBEL_P + T], { tag: "LENGTH" });
      hchain(S2, Y0 - 12, [CORBEL_P, T], { tag: "WALL COLUMN", join: `${CORBEL_P} ${T}` });
      hchain(S2, Y0 - 6, [CORBEL_P + T], { tag: "N2", wit: Y0 });
      vchain(st + T * k + 4, gy(0), [H], { right: true });
      tx(st + T * k + 1, gy(H - 214) + 1, 1.8, "214"); tx(st + T * k + 1, gy(H - 24) + 1, 1.8, "48");
      title(S2 + 6, gy(H + DOWEL_PROJ) + 18, "2", "SECTION", scaleTxt);
    }

    // ---- SECTION 3 (plan) with tiers, pockets, sleeves and the column bar bundle
    const PT0 = yN + 24, pt = (i: number) => PT0 + i * 5.4;
    const planTiers: [number[], string, string?][] = [
      [[L], "LENGTH"], [s.corbel, "CORBEL"], [[L], "N2"], [gaps(sl, L), "N1"], [[L], "NOTCH"],
      [[50, ...gaps(s.ties, L).map((v, i, a) => (i === 0 || i === a.length - 1 ? v - 50 : v)), 50], "T10-U BAR"],
    ];
    const PY = pt(planTiers.length) + 1, py = (m: number) => PY + m * k;
    planTiers.forEach(([v, tag], i) => hchain(X0, pt(i), v, { tag, wit: i === planTiers.length - 1 ? PY : undefined }));
    const cz = s.corbel;
    const c1 = cz[0]!, cEnd = L - cz[cz.length - 1]!;
    poly([[gx(0), py(0)], [gx(L), py(0)], [gx(L), py(T)], [gx(cEnd), py(T)], [gx(cEnd), py(T + CORBEL_P)], [gx(c1), py(T + CORBEL_P)], [gx(c1), py(T)], [gx(0), py(T)], [gx(0), py(0)]]);
    fill(gx(0), py(0), 50 * k, T * k); fill(gx(L - 50), py(0), 50 * k, T * k);
    dashed(gx(60), py(T / 2), gx(L - 60), py(T / 2), "REBAR-PT", 2);
    sl.forEach(c => { rect(gx(c - POCKET_W / 2), py(0), POCKET_W * k, T * k); line(gx(c), py(10), gx(c), py(T - 10)); });
    if (s.column) {
      rect(gx(s.half), py(T), COLUMN_W * k, CORBEL_P * k);
      for (let i = 0; i < 6; i++) { const x = s.half + 100 + i * 110; line(gx(x), py(T + CORBEL_P), gx(x), py(T + CORBEL_P + 930), "REBAR-VERTICAL"); }
      vchain(gx(L - s.half) + 6, py(T + CORBEL_P), [930], { right: true });
      ["L1", "L", "K", "J"].forEach((m, i) => callout(gx(s.half) - 30, py(T + CORBEL_P + 120) + i * 5.2, m, "-T16 @150 mm", gx(s.half + 100 + i * 110), py(T + CORBEL_P + 120) + i * 5.2));
    }
    tri([[gx(L / 2 + 900), py(T) + 0.6], [gx(L / 2 + 900) - 2.4, py(T) + 3.6], [gx(L / 2 + 900) + 2.4, py(T) + 3.6]]);
    vchain(X0 - 5, py(0), [T, CORBEL_P]);
    vchain(X0 - 11, py(0), [CORBEL_P, T], { join: "175 125" });
    vchain(X0 - 17, py(0), [63, 62], { join: "63 63" });
    title(gx(L / 2) + 26, py(T + CORBEL_P + (s.column ? 600 : 200)), "3", "SECTION", scaleTxt);

    schedulesLong(S1, gy(H + DOWEL_PROJ) + 30);
  }

  function schedulesLong(px: number, py: number) {
    table(px - 8, py, "Projecting Bar Schedule", ["Ref.No", "Bar Diameter", "Count"], [14, 22, 14], [["N5", "10 mm", String(s.n5)]]);
    table(14, 238, `Weigth Schdule For ${s.mark}`, ["Dwg,No", "Volume", "Weight"], [22, 22, 24], [[s.mark, `${s.volume.toFixed(2)} m³`, `${s.weight.toFixed(2)} kg`]]);
    openingTable(K, s, 12, 14, true);
    table(14, 259, `Insert Schedule For ${s.mark}`, ["Ref,No", "Type", "Count"], [14, 36, 18], s.inserts);
    table(88, 259, `Typical Schedule For ${s.mark}`, ["Dwg,No", "Mark", "Count"], [26, 30, 26], [...s.typical.map(m => [s.mark, m, "1"]), ["", "", String(s.typical.length)]]);
    notch(205, 262);
    const cx0 = [0, ...s.corbel.map((_, i) => sum(s.corbel.slice(0, i + 1)))];
    const corbelBoxes = s.corbel.map((_, i) => i).filter(i => i % 2 === 1).map(i => [cx0[i]!, T, s.h - CORBEL_H, cx0[i + 1]!, T + CORBEL_P, s.h] as [number, number, number, number, number, number]);
    iso(285, 242, 70, 50, [[0, 0, 0, s.len, T, s.h], ...corbelBoxes, ...(s.column ? [[s.half, T, 0, s.len - s.half, T + CORBEL_P, s.h] as [number, number, number, number, number, number]] : [])], P => {
      s.sleeves.forEach(c => { const a = P(c - 100, 0, s.h), b = P(c + 100, 0, s.h), d = P(c + 100, 0, s.h - 250), e = P(c - 100, 0, s.h - 250); poly([a, e, d, b]); });
      s.dowels.filter((_, i) => i % 2 === 0).forEach(d => { const a = P(d, T / 2, 0), b = P(d, T / 2 + 500, 0); line(a[0], a[1], b[0], b[1], "REBAR-VERTICAL"); });
    });
    title(272, 276, "4", "3D VIEW", "");
  }

  function notch(x: number, y: number) {
    poly([[x - 12, y - 4], [x + 1, y - 4], [x + 1, y - 9], [x + 14, y - 9], [x + 14, y + 8]]);
    line(x - 12, y - 4, x - 12, y + 8);
    line(x + 1, y - 12.5, x + 14, y - 12.5, "DIMS"); [x + 1, x + 7.5, x + 14].forEach(xx => tick(xx, y - 12.5)); tx(x + 4.2, y - 13.2, FS, "50", "c"); tx(x + 10.8, y - 13.2, FS, "50", "c"); // 1:10
    tx(x + 16, y - 5, FS, "5"); tx(x - 1, y - 5, FS, "5");
    title(x - 12, y + 16, "3", "NOTCH DETAIL", "1 : 10");
  }

  // =====================================================================================
  function shortWall() {
    const L = s.len, H = s.h, X0 = 62, Y0 = 56, gx = (m: number) => X0 + m * k, gy = (m: number) => Y0 + m * k, XR = gx(L);
    // ---- elevation
    rect(gx(0), gy(0), L * k, H * k);
    drawOpeningsElevation(K, s, line, gx, gy);
    line(gx(T), gy(CORBEL_H), gx(L - T), gy(CORBEL_H)); line(gx(T), gy(0), gx(T), gy(CORBEL_H), "DIMS"); line(gx(L - T), gy(0), gx(L - T), gy(CORBEL_H), "DIMS");
    s.ducts.forEach(d => { // duct squares at both ends + corrugated duct between them
      [0, L - DUCT_SQ].forEach(x => { rect(gx(x + 5), gy(d - DUCT_SQ / 2), (DUCT_SQ - 10) * k, DUCT_SQ * k); circle(gx(x + DUCT_SQ / 2), gy(d), 0.5); });
      dashed(gx(DUCT_SQ + 10), gy(d), gx(L - DUCT_SQ - 10), gy(d), "REBAR-PT", 2);
    });
    s.sleeves.forEach(c => { line(gx(c), gy(0) - 1.4, gx(c), gy(0) + 0.8); line(gx(c) - 0.5, gy(S_TOP), gx(c) + 0.5, gy(S_TOP)); line(gx(c) - 0.5, gy(H - S_TOE - 330), gx(c) + 0.5, gy(H - S_TOE - 330)); });
    fill(gx(-60) - 7, gy(0) + 6, 7, 1.2);
    s.dowels.forEach(d => { line(gx(d), gy(H - S_TOE + 100), gx(d), gy(H)); line(gx(d), gy(H), gx(d), gy(H + DOWEL_PROJ), "REBAR-VERTICAL"); });
    line(gx(0), gy(H - 105), gx(L), gy(H - 105));
    line(gx(T), gy(H + DOWEL_PROJ - 15), gx(L - T), gy(H + DOWEL_PROJ - 15), "REBAR-VERTICAL");
    // ---- tiers (45KL: LENGTH | GEOMETRY | RECESS | N1/N4 | N2 | CORBEL)
    const tiers: [number[], string, string[]?][] = [
      [[L], "LENGTH"], [[T, L - 2 * T, T], "GEOMETRY"], [[75, 25, 25, L - 250, 25, 25, 75], "RECESS"],
      [gaps(s.sleeves, L), "N1/N4"], [[63, L - 126, 63], "N2", ["63", String(L - 125), "63"]], [[T, L - 2 * T, T], "CORBEL"],
    ];
    const tierY = (i: number) => Y0 - 6 - (tiers.length - 1 - i) * 6;
    tiers.forEach(([v, tag, labels], i) => hchain(X0, tierY(i), v, { tag, wit: Y0, labels }));
    cut(gx(L - 300), Y0 - 6, "1", "down"); cut(XR - 1, Y0 + 2, "2", "left");
    // ---- left verticals (45KL: 3150 | 264 75 325 ... | 660 1760 730 | 300 400.. | 50 150 / 495 105 25)
    const sq: number[] = [DUCT_FIRST];
    s.ducts.forEach((_, i) => sq.push(DUCT_SQ, i < s.ducts.length - 1 ? DUCT_PITCH - DUCT_SQ : H - 115 - (DUCT_FIRST + s.ducts.length * DUCT_PITCH - (DUCT_PITCH - DUCT_SQ))));
    sq.push(115);
    vchain(X0 - 50, Y0, [H]);
    vchain(X0 - 40, Y0, sq);
    vchain(X0 - 30, Y0, s.zones);
    vchain(X0 - 20, Y0, [300, ...s.ducts.slice(1).map(() => 400), H - 300 - (s.ducts.length - 1) * 400]);
    vchain(X0 - 10, Y0, [50, 150], { join: "50 150" });
    vchain(X0 - 10, gy(H - 25), [25, DOWEL_PROJ]);
    vchain(X0 - 3, gy(H - 105), [105, DOWEL_PROJ - 10]);
    // ---- under elevation
    const tieW = 50, tg = (L - 2 * T - 4 * tieW) / 3;
    const yU = gy(H + DOWEL_PROJ) + 6, yN = yU + 6;
    hchain(X0, yU, [T, tieW, tg, tieW, tg, tieW, tg, tieW, T].map(v => Math.round(v)), { tag: "T10-U BAR", wit: gy(H) });
    hchain(X0, yN, [50, L - 100, 50], { tag: "N5", labels: ["50", "T10@100C/C", "50"] });
    [T, T + tieW + tg, T + 2 * (tieW + tg), T + 3 * (tieW + tg)].forEach(x => fill(gx(x), gy(H) + 0.3, tieW * k, 4));
    title(X0 + (L * k) / 2 - 18, yN + 11, "A", "ELEVATION", scaleTxt);

    // ---- SECTION 1
    const S1 = XR + 62, sx = (m: number) => S1 + m * k;
    poly([[sx(0), gy(0)], [sx(CORBEL_P + T), gy(0)], [sx(CORBEL_P + T), gy(H)], [sx(CORBEL_P), gy(H)], [sx(CORBEL_P), gy(CORBEL_H)], [sx(0), gy(CORBEL_H)], [sx(0), gy(0)]]);
    rect(sx(20), gy(40), 120 * k, 120 * k);
    tri([[sx(CORBEL_P) + 0.6, gy(H * 0.42)], [sx(CORBEL_P) + 3.2, gy(H * 0.42) - 1.6], [sx(CORBEL_P) + 3.2, gy(H * 0.42) + 1.6]]);
    const dx = sx(CORBEL_P + T / 2);
    poly([[dx, gy(H - 300)], [dx, gy(H + DOWEL_PROJ - 10)], [dx + 55 * k, gy(H + DOWEL_PROJ - 10)]], "REBAR-VERTICAL");
    rect(sx(CORBEL_P) - 2, gy(H - 50), T * k + 4, 50 * k, "REBAR-VERTICAL");
    line(dx + 55 * k + 0.5, gy(H + DOWEL_PROJ - 10), dx + 55 * k + 6, gy(H + DOWEL_PROJ - 10), "DIMS"); tx(dx + 55 * k + 7, gy(H + DOWEL_PROJ - 10) + 1, FS, "N5");
    hchain(sx(CORBEL_P), Y0 - 36, [T], { tag: "LENGTH" });
    hchain(sx(CORBEL_P), Y0 - 30, [T], { tag: "RECESS" });
    hchain(sx(CORBEL_P), Y0 - 24, [63, 62], { tag: "N1/N4", join: "63 63" });
    hchain(sx(0), Y0 - 18, [CORBEL_P, T], { tag: "CORBEL", join: `${CORBEL_P} ${T}`, wit: Y0 });
    vchain(sx(0) - 6, Y0, [H]);
    vchain(sx(0) - 12, Y0, [H - 115]);
    vchain(sx(0) - 18, Y0, s.zones);
    vchain(sx(0) - 24, Y0, [50, 150], { join: "50 150" });
    vchain(sx(0) - 24, gy(CORBEL_H), [400]);
    vchain(dx + 7, gy(H - 25), [25, DOWEL_PROJ - 10], { right: true });
    vchain(dx - 4, gy(H - 105), [105, DOWEL_PROJ - 10]);
    hchain(dx - 35 * k, gy(H + DOWEL_PROJ) + 4, [35, 35], { join: "35 35" });
    hchain(dx, gy(H + DOWEL_PROJ) + 8, [55]);
    title(S1 - 6, gy(H + DOWEL_PROJ) + 20, "1", "SECTION", scaleTxt);

    // ---- SECTION 2 (plan)
    const PT0 = yN + 23, pt = (i: number) => PT0 + i * 5.4;
    const planTiers: [number[], string, string[]?][] = [[[L], "LENGTH"], [[T, L - 2 * T, T], "GEOMETRY"], [[63, L - 126, 63], "N2", ["63", String(L - 125), "63"]], [[T, L - 2 * T, T], "CORBEL"]];
    planTiers.forEach(([v, tag, labels], i) => hchain(X0, pt(i), v, { tag, labels, wit: i === planTiers.length - 1 ? pt(planTiers.length) + 2 : undefined }));
    const PY = pt(planTiers.length) + 2, py = (m: number) => PY + m * k;
    poly([[gx(0), py(0)], [gx(L), py(0)], [gx(L), py(T + CORBEL_P)], [gx(L - T), py(T + CORBEL_P)], [gx(L - T), py(T)], [gx(T), py(T)], [gx(T), py(T + CORBEL_P)], [gx(0), py(T + CORBEL_P)], [gx(0), py(0)]]);
    s.sleeves.forEach(c => line(gx(c), py(15), gx(c), py(T - 15)));
    [0, L - DUCT_SQ].forEach(x => rect(gx(x + 10), py(T + 20), (DUCT_SQ - 20) * k, 110 * k));
    tri([[gx(L / 2), py(T) + 0.6], [gx(L / 2) - 2.4, py(T) + 3.4], [gx(L / 2) + 2.4, py(T) + 3.4]]);
    [220, L - 220].forEach(x => line(gx(x), py(T + CORBEL_P), gx(x), py(T + CORBEL_P + 995), "REBAR-VERTICAL"));
    hchain(gx(0), py(T + CORBEL_P + 80), [220]); hchain(gx(L - 220), py(T + CORBEL_P + 80), [220]);
    vchain(gx(220) + 2, py(T + CORBEL_P), [995], { right: true }); vchain(gx(L - 220) - 2, py(T + CORBEL_P), [995]);
    callout(X0 - 15, py(T + CORBEL_P + 600), "K", "-(2) -T20", gx(220), py(T + CORBEL_P + 600));
    vchain(X0 - 4, PY, [T, 150]); vchain(X0 - 10, PY, [275]); vchain(X0 - 16, PY, [T, CORBEL_P]); vchain(X0 - 22, PY, [T]);
    title(X0 + (L * k) / 2 - 12, py(T + CORBEL_P) + 16, "2", "SECTION", scaleTxt);

    // ---- schedules (top right, as on the client sheet) + notch + 3D
    const TX = 250;
    table(TX, 16, `Typical Schedule For ${s.mark}`, ["Dwg,No", "Mark", "Count"], [24, 24, 24], [...s.typical.map(m => [s.mark, m, "1"]), ["", "", String(s.typical.length)]]);
    table(TX, 56, `Insert Schedule For ${s.mark}`, ["Ref,No", "Type", "Count"], [16, 36, 20], s.inserts);
    table(TX, 94, `Weigth Schdule For ${s.mark}`, ["Dwg,No", "Volume", "Weight"], [22, 24, 26], [[s.mark, `${s.volume.toFixed(2)} m³`, `${s.weight.toFixed(2)} kg`]]);
    table(TX, 118, "Projecting Bar Schedule", ["Ref.No", "Bar Diameter", "Count"], [20, 30, 22], [["N5", "10 mm", String(s.n5)]]);
    openingTable(K, s, TX - 10, 140);
    notch(214, 252);
    iso(290, 225, 50, 60, [[0, 0, 0, T, s.len, s.h], [T, T, s.h - CORBEL_H, T + CORBEL_P, s.len - T, s.h]], P => {
      s.ducts.forEach(d => [0, s.len - DUCT_SQ].forEach(y => { const a = P(0, y + 10, s.h - d), b = P(0, y + DUCT_SQ - 10, s.h - d); line(a[0], a[1], b[0], b[1]); }));
      s.dowels.filter((_, i) => i % 2 === 0).forEach(d => { const a = P(T / 2, d, 0), b = P(T / 2 + 500, d, 0); line(a[0], a[1], b[0], b[1], "REBAR-VERTICAL"); });
      const a = P(0, 570, s.h + 200), b = P(-600, 570, s.h + 200); line(a[0], a[1], b[0], b[1], "REBAR-VERTICAL");
    });
    title(280, 268, "4", "3D VIEW", "");
  }
}

/** Screen preview from the same primitives (y down, A3 mm). */
export function wallSvg(lines: [number, number, number, number, string][], texts: [number, number, number, string, string][]) {
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const w = (l: string) => (l === "CONCRETE" ? 0.3 : l === "SHEET" ? 0.3 : l === "CONCRETE-MED" ? 0.22 : l === "CONCRETE-THIN" ? 0.16 : l === "REBAR-TRIMMER" ? 0.45 : l.startsWith("REBAR") ? 0.25 : l.startsWith("LW-") ? Number(l.slice(3)) : 0.12);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 420 297" style="background:#fff">` +
    lines.map(([a, b, c, d, l]) => `<line x1="${a.toFixed(2)}" y1="${b.toFixed(2)}" x2="${c.toFixed(2)}" y2="${d.toFixed(2)}" stroke="${l === "FILL-GREY" ? "#bfbfbf" : l === "FILL-LIGHT" ? "#e8e8e8" : "#000"}" stroke-width="${w(l)}" stroke-linecap="round"/>`).join("") +
    texts.map(([x, y, h, s, l]) => String(l ?? "").endsWith("@90")
      ? `<text x="${x.toFixed(2)}" y="${y.toFixed(2)}" font-size="${h}" font-family="Arial" transform="rotate(-90 ${x.toFixed(2)} ${y.toFixed(2)})">${esc(s)}</text>`
      : `<text x="${x.toFixed(2)}" y="${(y + h).toFixed(2)}" font-size="${h}" font-family="Arial">${esc(s)}</text>`).join("") + `</svg>`;
}

// =====================================================================================
// PW-01(R) / PW-02(R): reinforcement sheets in the client 45KL layout. Marks, counts and spacings follow the
// client's 45KL schedule; counts are recomputed from the panel size (T8 @100 verticals, T8 @150 horizontals).
// NOTE: for customized tanks the engine's BBS uses its own marks, so these callouts are the client's marks.
export function reinfSpec(s: WallSpec) {
  const half = s.column ? s.half : s.len, cov = 40;
  const nV = (span: number) => Math.round(span / 100);              // 2750 -> 28, 2475 -> 25
  const nH = Math.floor(s.h / 150) + 1;                              // 3150 -> 22
  return s.long
    ? { cov, nV: nV(half), nH, nHin: nH - 1, nU: nV(half), col: s.column ? { L1: 6, J: 6, L: 5, K: 5, M: 2, B: nH } : null }
    : { cov, nV: nV(s.len), nH, nHin: nH, nU: nV(s.len), col: null };
}

export function wallReinf(s: WallSpec, line: LineFn, text: TextFn) {
  const scale = s.long ? (s.len > 6000 ? 50 : 40) : 30;
  const K = kit(s, line, text, scale);
  const { k, FS, tw, tx, poly, rect, fill, circle, cut, title } = K;
  const r = reinfSpec(s), L = s.len, H = s.h, c = r.cov;
  const steps = (a: number, b: number, n: number) => Array.from({ length: n }, (_, i) => (n === 1 ? (a + b) / 2 : a + ((b - a) * i) / (n - 1)));
  const xs = (a: number, b: number, n: number) => steps(a + c, b - c, n);
  const zs = steps(c, H - c, r.nH);
  const scaleTxt = `1 : ${scale}`;
  /** distribution line with an x tick per bar (client style) */
  const dist = (pts: number[], fixed: number, horiz: boolean, toS: (m: number) => number) => {
    const a = toS(pts[0]!), b = toS(pts[pts.length - 1]!);
    if (horiz) { line(a - 2, fixed, b + 2, fixed, "DIMS"); pts.forEach(p => { const x = toS(p); line(x - 0.8, fixed - 0.8, x + 0.8, fixed + 0.8, "DIMS"); line(x - 0.8, fixed + 0.8, x + 0.8, fixed - 0.8, "DIMS"); }); }
    else { line(fixed, a - 2, fixed, b + 2, "DIMS"); pts.forEach(p => { const y = toS(p); line(fixed - 0.8, y - 0.8, fixed + 0.8, y + 0.8, "DIMS"); line(fixed - 0.8, y + 0.8, fixed + 0.8, y - 0.8, "DIMS"); }); }
  };
  const tag = (x: number, y: number, m: string, lbl: string, toX?: number, toY?: number) => {
    if (toX !== undefined) { const end = x + 3.5 + tw(lbl, FS); const sx0 = toX > end ? end : x - 2.4; line(sx0, y, toX, toY ?? y, "DIMS"); }
    circle(x, y, 2.3, "SHEET"); tx(x, y + 0.9, 2.2, m, "c"); tx(x + 3, y + 0.9, FS, lbl);
  };
  const dots = (x: number, ys: number[], rr = 0.35) => ys.forEach(y => { for (let a = 0.08; a <= rr; a += 0.09) circle(x, y, a, "REBAR-HORIZONTAL"); });


  // ---------------------------------------------------------------------------------
  // Openings in sheet-model coords (z measured down from the top, like zs): bars stop `c` short of each opening.
  const blocks = s.openings.map(o => ({ x0: o.x0 - c, x1: o.x0 + o.w + c, z0: H - (o.y0 + o.h) - c, z1: H - o.y0 + c }));
  const clip = (a: number, b: number, cuts: [number, number][]) => {
    let segs: [number, number][] = [[a, b]];
    for (const [p, q] of cuts) segs = segs.flatMap(([u, v]) => (q <= u || p >= v ? [[u, v]] : [...(p > u ? [[u, p]] : []), ...(q < v ? [[q, v]] : [])]) as [number, number][]);
    return segs.filter(([u, v]) => v - u > 1);
  };
  /** horizontal bar at depth z from x a..b, interrupted by openings */
  const hBar = (gx: (m: number) => number, gy: (m: number) => number, z: number, a: number, b: number, dy = 0) =>
    clip(a, b, blocks.filter(o => z > o.z0 && z < o.z1).map(o => [o.x0, o.x1])).forEach(([u, v]) => line(gx(u), gy(z) + dy, gx(v), gy(z) + dy, "REBAR-HORIZONTAL"));
  /** vertical bar at x from depth a..b, interrupted by openings */
  const vBar = (gx: (m: number) => number, gy: (m: number) => number, x: number, a: number, b: number, dx = 0) =>
    clip(a, b, blocks.filter(o => x > o.x0 && x < o.x1).map(o => [o.z0, o.z1])).forEach(([u, v]) => line(gx(x) + dx, gy(u), gx(x) + dx, gy(v), "REBAR-VERTICAL"));

  if (s.long) longR(); else shortR();

  function elevationMesh(gx: (m: number) => number, gy: (m: number) => number, spans: [number, number, number][]) {
    rect(gx(0), gy(0), L * k, H * k, "DIMS");
    for (const [a, b, n] of spans) xs(a, b, n).forEach(x => { vBar(gx, gy, x, c, H - c); vBar(gx, gy, x, c, H - c, 0.35); });
    zs.forEach(z => { hBar(gx, gy, z, c, L - c); hBar(gx, gy, z, c, L - c, 0.35); });
    [30, 60, 100, 160].forEach(z => hBar(gx, gy, z, c, L - c)); // corbel cage bars
    for (const [a, b, n] of spans) xs(a, b, n).forEach(x => vBar(gx, gy, x, H - 990, H - c, -0.25)); // U-bar legs
    openingTrimmers(gx, gy);
  }

  /** opening outline + trimmer bars (TR-T / TR-B / TR-S / TR-D as in the BBS) + a trimmer table */
  function openingTrimmers(gx: (m: number) => number, gy: (m: number) => number, tableAt: [number, number] = s.long ? [240, 222] : [256, 98]) {
    if (!s.openings.length) return;
    const fy = (yb: number) => gy(H - yb), cl = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
    const rows: string[][] = [];
    s.openings.forEach((o, i) => {
      // outline
      if (o.type === "circle") circle(gx(o.x0 + o.w / 2), fy(o.y0 + o.h / 2), (o.w / 2) * k, "CONCRETE");
      else poly((openingOutline(o) ?? []).map(([x, y]) => [gx(x), fy(y)] as [number, number]), "CONCRETE");
      const xa = cl(o.x0 - o.anch, c, L - c), xb = cl(o.x0 + o.w + o.anch, c, L - c);
      const ya = cl(o.y0 - o.anch, c, H - c), yb = cl(o.y0 + o.h + o.anch, c, H - c);
      const yTop = Math.min(H - c, o.y0 + o.h + 50), yBot = Math.max(c, o.y0 - 50);
      const xL = Math.max(c, o.x0 - 50), xR = Math.min(L - c, o.x0 + o.w + 50);
      const thick = (x1: number, y1: number, x2: number, y2: number) => { line(x1, y1, x2, y2, "REBAR-TRIMMER"); line(x1 + 0.2, y1 + 0.2, x2 + 0.2, y2 + 0.2, "REBAR-TRIMMER"); };
      if (o.top) thick(gx(xa), fy(yTop), gx(xb), fy(yTop));
      if (o.bot && o.y0 > c + 50) thick(gx(xa), fy(yBot), gx(xb), fy(yBot));
      if (o.side) { thick(gx(xL), fy(ya), gx(xL), fy(yb)); thick(gx(xR), fy(ya), gx(xR), fy(yb)); }
      if (o.diag) {
        const d = 300; // 45° bars across the corners
        const corners: [number, number, number, number][] = [[o.x0, o.y0, -1, -1], [o.x0 + o.w, o.y0, 1, -1], [o.x0, o.y0 + o.h, -1, 1], [o.x0 + o.w, o.y0 + o.h, 1, 1]];
        corners.slice(0, o.diag >= 4 ? 4 : 2).forEach(([x, y, sx, sy]) => {
          // bar at 45°, across the corner, 100 mm out from it (perpendicular to the corner's diagonal)
          const mx = x + sx * 100, my = y + sy * 100, e = d / Math.SQRT2;
          thick(gx(cl(mx - sx * e, c, L - c)), fy(cl(my + sy * e, c, H - c)), gx(cl(mx + sx * e, c, L - c)), fy(cl(my - sy * e, c, H - c)));
        });
      }
      tx(gx(xb) + 1, fy(yTop) - 0.4, 1.9, `TR-T${i + 1}/B${i + 1}/S${i + 1}${o.diag ? `/D${i + 1}` : ""}`);
      trimmerBars(o, i).forEach(([m, d, nB, len]) => rows.push([m, `T${d}`, String(nB), String(len), `${o.ref.replace("OP", "O")} ${openingSize(o)}`]));
    });
    K.table(tableAt[0], tableAt[1], `Trimmer Bars For ${s.mark}`, ["Mark", "Dia", "No.", "Length", "Opening"], [14, 9, 8, 12, 22], rows);
  }

  // ---------------------------------------------------------------------------------
  function shortR() {
    const X0 = 75, Y0 = 52, gx = (m: number) => X0 + m * k, gy = (m: number) => Y0 + m * k;
    elevationMesh(gx, gy, [[0, L, r.nV]]);
    s.ducts.forEach(d => [0, L - DUCT_SQ].forEach(x => rect(gx(x + 5), gy(d - DUCT_SQ / 2), (DUCT_SQ - 10) * k, DUCT_SQ * k)));
    s.sleeves.forEach(x => { rect(gx(x - 60), gy(30), 120 * k, 120 * k); line(gx(x), gy(0) - 1.5, gx(x), gy(250)); });
    fill(gx(-60) - 7, gy(H * 0.38), 7, 1.4);
    fill(gx(L / 2 + 300), gy(H) + 0.3, 1.8, 7);
    // distribution lines + callouts (45KL: C (28) / C (27) T8 @100, D (22) / B (22) T8 @150, E2 (28) T-10 @100)
    const vx = xs(0, L, r.nV);
    dist(vx, Y0 - 12, true, gx); tx(gx(L / 2), Y0 - 13.5, FS, "T8 @100 mm", "c");
    line(gx(L - c) + 2, Y0 - 12, gx(L) + 8, Y0 - 12, "DIMS");
    tag(gx(L) + 11, Y0 - 16, "C", `-(${r.nV}) -T8`, gx(L) + 8, Y0 - 12); tag(gx(L) + 11, Y0 - 10, "C", `-(${r.nV - 1}) -T8`, gx(L) + 8, Y0 - 12);
    dist(zs, X0 - 18, false, gy); tx(X0 - 30, gy(H * 0.45), FS, "T8 @150 mm");
    tag(X0 - 25, Y0 - 8, "D", `-(${r.nH}) -T8`, X0 - 18, Y0); tag(X0 - 25, Y0 - 2, "B", `-(${r.nHin}) -T8`, X0 - 18, Y0);
    dist(vx, gy(H) + 9, true, gx); tx(gx(L / 2), gy(H) + 14, FS, "T-10 @100 mm", "c");
    tag(gx(L) + 6, gy(H) + 9, "E2", `-(${r.nU}) -T-10`, gx(L - c) + 2, gy(H) + 9);
    tag(X0 - 24, gy(H - 120), "E", "-(2) -T10", gx(c), gy(H - 120));
    tag(gx(L) + 8, gy(H - 40), "F", "-(1) -T10", gx(L - c), gy(H - 40));
    cut(gx(L - 400), Y0 - 4, "1", "down"); cut(gx(L) + 8, gy(H * 0.38), "2", "left");
    circle(gx(0) + 1.5, gy(H * 0.5), 5, "DIMS"); tag(X0 - 12, gy(H * 0.5), "3", "", gx(0) - 3.5, gy(H * 0.5)); tx(X0 - 16, gy(H * 0.5) + 5, 1.8, `${s.mark}(R)`);
    title(X0 + (L * k) / 2 - 30, gy(H) + 24, "A", "ELEVATION REINF", scaleTxt);

    // SECTION 1 REINF (vertical, corbel cage at top)
    const S1 = 238, sx = (m: number) => S1 + m * k, w = T, cp = CORBEL_P;
    poly([[sx(0), gy(0)], [sx(cp + w), gy(0)], [sx(cp + w), gy(H)], [sx(cp), gy(H)], [sx(cp), gy(CORBEL_H)], [sx(0), gy(CORBEL_H)], [sx(0), gy(0)]], "DIMS");
    const fo = sx(cp + c - 10), fi = sx(cp + w - c + 10);
    line(fo, gy(CORBEL_H + 20), fo, gy(H - c), "REBAR-VERTICAL"); line(fi, gy(c), fi, gy(H - c), "REBAR-VERTICAL");
    poly([[fo, gy(H - c)], [fi, gy(H - c)]], "REBAR-VERTICAL");
    dots(fo + 0.6, zs.filter(z => z > CORBEL_H + 30)); dots(fi - 0.6, zs);
    rect(sx(20), gy(25), (cp + w - 40) * k, (CORBEL_H - 50) * k, "REBAR-VERTICAL"); // corbel link A
    dots(sx(35), [gy(45)], 0.6); dots(sx(cp + w - 35), [gy(45)], 0.6); dots(sx(cp + w - 35), gy(140) > 0 ? [gy(140)] : [], 0.5); dots(sx(35), [gy(140)], 0.45);
    const lx = S1 - 30, rx = sx(cp + w) + 12;
    [["A", "-T8 @200 mm", 30], ["H", "-(2) -T10", 90], ["C", "-(3) -T10", 150]].forEach(([m, l, z], i) => tag(lx, Y0 + 2 + i * 6, m as string, l as string, sx(20), gy(z as number)));
    const right: [string, string, number][] = [["K", "-(2) -T20", 45], ["J", "-(2) -T20", 45], ["I2", "-(2) -T12", 140], ["C", `-(${r.nV}) -T8`, 400], ["D", `-(${r.nH}) -T8`, 600], ["B", `-(${r.nHin}) -T8`, 900], ["C", `-(${r.nV - 1}) -T8`, 1300]];
    right.forEach(([m, l, z], i) => tag(rx, Y0 - 6 + i * 6.5, m, l, i === 3 || i === 6 ? fo : fi, gy(z)));
    tag(rx, gy(H - 60), "E2", `-(${r.nU}) -T-10`, fi, gy(H - 60));
    title(S1 - 4, gy(H) + 24, "1", "SECTION REINF", scaleTxt);

    // SECTION 2 REINF (horizontal section)
    const PY = gy(H) + 50, py = (m: number) => PY + m * k;
    poly([[gx(0), py(0)], [gx(L), py(0)], [gx(L), py(w + cp)], [gx(L - w), py(w + cp)], [gx(L - w), py(w)], [gx(w), py(w)], [gx(w), py(w + cp)], [gx(0), py(w + cp)], [gx(0), py(0)]], "DIMS");
    line(gx(c), py(c), gx(L - c), py(c), "REBAR-HORIZONTAL"); line(gx(c), py(w - c), gx(L - c), py(w - c), "REBAR-HORIZONTAL");
    vx.forEach(x => dots(gx(x), [py(c) + 0.6, py(w - c) - 0.6]));
    [[0, 1], [L, -1]].forEach(([e, d]) => { const x0 = gx(e! + d! * c / 2), x1 = gx(e! + d! * (w - c)); poly([[x1, py(c)], [x0, py(c)], [x0, py(w + cp - c)], [x1, py(w + cp - c)]], "REBAR-VERTICAL"); });
    tag(X0 - 26, PY - 2, "C1", "-(2) -T8", gx(c / 2), py(c)); tag(X0 - 26, PY + 4, "C1", "-(2) -T8", gx(c / 2), py(w + cp - c));
    tag(gx(240), PY + 14, "E1", "-(2) -T10", gx(120), py(w));
    tag(gx(L / 2) - 22, PY - 9, "C", `-(${r.nV}) -T8`, gx(L / 2), py(c)); tag(gx(L / 2) - 22, PY + 18, "C", `-(${r.nV - 1}) -T8`, gx(L / 2), py(w - c));
    tag(gx(L / 2) - 12, PY + 24, "E1", "-(2) -T10", gx(L - 120), py(w));
    tag(gx(L) + 8, PY - 8, "B", `-(${r.nHin}) -T8`, gx(L - 300), py(w - c)); tag(gx(L) + 8, PY - 2, "D", `-(${r.nH}) -T8`, gx(L - 300), py(c));
    tag(gx(L) + 8, PY + 4, "C1", "-(2) -T8", gx(L - c / 2), py(c)); tag(gx(L) + 8, PY + 10, "C1", "-(2) -T8", gx(L - c / 2), py(w + cp - c));
    title(X0 + 10, PY + 32, "2", "SECTION REINF", scaleTxt);

    // 3: U-BAR DETAIL (1:15)
    const UX = 255, UY = 238;
    circle(UX, UY, 3); circle(UX, UY, 2.6); poly([[UX - 8, UY - 4.5], [UX + 4.5, UY - 4.5], [UX + 4.5, UY + 4.5], [UX - 8, UY + 4.5]], "REBAR-VERTICAL");
    poly([[UX - 4, UY - 9], [UX + 1, UY - 9], [UX + 3, UY - 11], [UX + 5, UY - 7], [UX + 7, UY - 9], [UX + 12, UY - 9]], "DIMS");
    line(UX, UY - 3, UX + 4, UY - 14, "DIMS"); tx(UX + 5, UY - 14, FS, "30Ø Duct");
    tag(UX + 18, UY, "E1", "-(2) -T10", UX + 4.5, UY);
    title(UX - 10, UY + 20, "3", "U-BAR DETAIL", "1 : 15");
  }

  // ---------------------------------------------------------------------------------
  function longR() {
    const X0 = 48, Y0 = 58, gx = (m: number) => X0 + m * k, gy = (m: number) => Y0 + m * k;
    const halves: [number, number, number][] = s.column ? [[0, s.half, r.nV], [L - s.half, L, r.nV]] : [[0, L, r.nV]];
    elevationMesh(gx, gy, halves);
    if (s.column) { // column cage: links B @150 and the T16 sets
      const a = gx(s.half), b = gx(L - s.half);
      rect(a, gy(0), b - a, H * k, "DIMS");
      zs.forEach(z => line(a + 0.8, gy(z), b - 0.8, gy(z), "REBAR-VERTICAL"));
      steps(s.half + 80, L - s.half - 80, 6).forEach(x => line(gx(x), gy(c), gx(x), gy(H - c), "REBAR-VERTICAL"));
      fill(gx(s.half - 30), gy(H) + 0.3, 1.8, 7); fill(gx(L - s.half + 30), gy(H) + 0.3, 1.8, 7);
    }
    s.sleeves.forEach(x => { rect(gx(x - 100), gy(0), 200 * k, 250 * k, "DIMS"); circle(gx(x), gy(120), 0.6); });
    fill(gx(-60) - 7, gy(H * 0.33), 7, 1.4); fill(gx(-60) - 7, gy(H * 0.66), 7, 1.4);
    // top: C (25) both faces at each end; left: C1 (21)/(22); bottom: H (25) T-10
    halves.forEach(([a, b, n], i) => {
      const v = xs(a, b, n); dist(v, Y0 - 12, true, gx);
      const xe = i === 0 ? gx(a) - 6 : gx(b) + 6;
      i === 0 ? (tag(xe - 22, Y0 - 15, "C", `-(${n}) -T8`, gx(v[0]!), Y0 - 12), tag(xe - 22, Y0 - 9, "C", `-(${n}) -T8`, gx(v[0]!), Y0 - 12))
             : (tag(xe + 3, Y0 - 15, "C", `-(${n}) -T8`, gx(v[v.length - 1]!), Y0 - 12), tag(xe + 3, Y0 - 9, "C", `-(${n}) -T8`, gx(v[v.length - 1]!), Y0 - 12));
    });
    tx(gx(L / 2), Y0 - 16, FS, "T8 @100 mm", "c");
    dist(zs, X0 - 14, false, gy); tx(X0 - 40, gy(H * 0.55), FS, "T8 @150 mm");
    tag(X0 - 34, Y0 + 6, "C1", `-(${r.nHin}) -T8`, X0 - 14, Y0 + 6); tag(X0 - 34, Y0 + 12, "C1", `-(${r.nH}) -T8`, X0 - 14, Y0 + 12);
    const yH = gy(H) + (s.column ? 34 : 10);
    halves.forEach(([a, b, n]) => dist(xs(a, b, n), yH, true, gx));
    tx(gx(L / 2), yH + 5, FS, "T-10 @100 mm", "c");
    tag(X0 - 34, yH - 5, "H", `-(${r.nU}) -T-10`, gx(c), yH); tag(X0 - 34, yH + 1, "H", `-(${r.nU}) -T-10`, gx(c), yH);
    if (r.col) { // T16 sets under the column
      const cx0 = gx(s.half), y1 = gy(H) + 12, y2 = gy(H) + 24, z6 = steps(0, 750, 6).map(v => s.half + v), z5 = steps(0, 600, 5).map(v => s.half + 75 + v);
      dist(z6, y1, true, gx); dist(z5, y2, true, gx);
      tx(cx0 - 28, y1 - 2, FS, "T16 @150 mm"); tx(cx0 - 28, y2 - 2, FS, "T16 @150 mm");
      tag(gx(L - s.half) + 6, y1 - 3, "L1", `-(${r.col.L1}) -T16`, gx(L - s.half), y1); tag(gx(L - s.half) + 6, y1 + 3, "J", `-(${r.col.J}) -T16`, gx(L - s.half), y1);
      tag(gx(L - s.half) + 6, y2 - 3, "L", `-(${r.col.L}) -T16`, gx(L - s.half), y2); tag(gx(L - s.half) + 6, y2 + 3, "K", `-(${r.col.K}) -T16`, gx(L - s.half), y2);
    }
    cut(gx(s.column ? s.half - 400 : L * 0.3), Y0 - 4, "1", "down"); if (s.column) cut(gx(s.half + 300), Y0 - 4, "2", "down");
    cut(gx(L) + 8, gy(H * 0.33), "3", "left"); cut(gx(L) + 8, gy(H * 0.66), "4", "left");
    title(X0 + (L * k) / 2 - 30, yH + 16, "A", "ELEVATION REINF", scaleTxt);

    // SECTION 1 REINF (through a panel, corbel cage at the top)
    const S1 = 262, sx = (m: number) => S1 + m * k, w = T, cp = CORBEL_P, Y1 = 40, gy1 = (m: number) => Y1 + m * k;
    poly([[sx(0), gy1(0)], [sx(cp + w), gy1(0)], [sx(cp + w), gy1(H)], [sx(cp), gy1(H)], [sx(cp), gy1(CORBEL_H)], [sx(0), gy1(CORBEL_H)], [sx(0), gy1(0)]], "DIMS");
    const fo = sx(cp + c - 10), fi = sx(cp + w - c + 10);
    line(fo, gy1(CORBEL_H + 20), fo, gy1(H - c), "REBAR-VERTICAL"); line(fi, gy1(c), fi, gy1(H - c), "REBAR-VERTICAL");
    poly([[fo, gy1(H - c)], [fi, gy1(H - c)], [fi + 400 * k, gy1(H - c)]], "REBAR-VERTICAL");
    dots(fo + 0.6, zs.filter(z => z > CORBEL_H + 30)); dots(fi - 0.6, zs);
    rect(sx(20), gy1(25), (cp + w - 40) * k, (CORBEL_H - 50) * k, "REBAR-VERTICAL");
    dots(sx(35), [gy1(45)], 0.6); dots(sx(cp + w - 35), [gy1(45), gy1(140)], 0.55);
    const lx = S1 - 26, rx = sx(cp + w) + 12;
    ([["A", "-T8 @200 mm", 30], ["N1", "-(2) -T20", 45], ["E", "-(2) -T10", 90], ["F", "-(3) -T10", 150], ["C", `-(${r.nV}) -T8`, 500], ["C1", `-(${r.nH}) -T8`, 800]] as [string, string, number][])
      .forEach(([m, l, z], i) => tag(lx, Y1 + 1 + i * 6, m, l, i > 3 ? fo : sx(20), gy1(z)));
    ([["N", "-(2) -T20", 45], ["I", "-(2) -T12", 140], ["C1", `-(${r.nHin}) -T8`, 1400], ["C", `-(${r.nV}) -T8`, 1900], ["H", `-(${r.nU}) -T-10`, H - 600]] as [string, string, number][])
      .forEach(([m, l, z], i) => tag(rx, gy1(z) + (i < 2 ? i * 4 - 2 : 0), m, l, fi, gy1(z)));
    title(S1 - 4, gy1(H) + 12, "1", "SECTION REINF", scaleTxt);

    // SECTION 2 REINF (through the column)
    if (r.col) {
      const Y2 = gy1(H) + 26, gy2 = (m: number) => Y2 + m * k * 0.62, S2 = S1 + 10; // compressed to fit under section 1
      rect(S2, gy2(0), 300 * k, H * k * 0.62, "DIMS");
      zs.forEach(z => line(S2 + 0.6, gy2(z), S2 + 300 * k - 0.6, gy2(z), "REBAR-VERTICAL"));
      line(S2 + 0.8, gy2(c), S2 + 0.8, gy2(H - c), "REBAR-VERTICAL"); line(S2 + 300 * k - 0.8, gy2(c), S2 + 300 * k - 0.8, gy2(H - c), "REBAR-VERTICAL");
      [[546, "L1"], [380, "J"], [214, "L"], [48, "K"]].forEach(([z]) => line(S2 - 930 * k * 0.5, gy2(H - (z as number)), S2 + 300 * k - 1, gy2(H - (z as number)), "REBAR-VERTICAL"));
      tag(S2 - 26, gy2(150), "B", "-T8 @150 mm", S2, gy2(150));
      tag(S2 - 26, gy2(800), "L1", `-(${r.col.L1}) -T16`, S2 + 1, gy2(800)); tag(S2 - 26, gy2(1300), "J", `-(${r.col.J}) -T16`, S2 + 1, gy2(1300));
      tag(S2 - 26, gy2(H - 546) - 4, "M", `-(${r.col.M}) -T16`, S2 + 2, gy2(H - 546)); tag(S2 - 26, gy2(H - 214) - 1, "L", `-(${r.col.L}) -T16`, S2 - 930 * k * 0.5, gy2(H - 214));
      tag(S2 - 26, gy2(H) + 4, "K", `-(${r.col.K}) -T16`, S2 - 930 * k * 0.5, gy2(H - 48));
      title(S2 - 4, gy2(H) + 11, "2", "SECTION REINF", scaleTxt);
    }

    // SECTION 3 REINF (plan)
    const PY = yH + 46, py = (m: number) => PY + m * k;
    const ce = s.corbel[0]!, cEnd = L - s.corbel[s.corbel.length - 1]!;
    poly([[gx(0), py(0)], [gx(L), py(0)], [gx(L), py(w)], [gx(cEnd), py(w)], [gx(cEnd), py(w + cp)], [gx(ce), py(w + cp)], [gx(ce), py(w)], [gx(0), py(w)], [gx(0), py(0)]], "DIMS");
    line(gx(c), py(c), gx(L - c), py(c), "REBAR-HORIZONTAL"); line(gx(c), py(w - c), gx(L - c), py(w - c), "REBAR-HORIZONTAL");
    halves.forEach(([a, b, n]) => xs(a, b, n).forEach(x => dots(gx(x), [py(c) + 0.5, py(w - c) - 0.5])));
    if (s.column && r.col) {
      const a = gx(s.half), b = gx(L - s.half);
      rect(a, py(w), b - a, cp * k, "DIMS"); rect(a + 1, py(c), b - a - 2, (w + cp - 2 * c) * k, "REBAR-VERTICAL");
      steps(s.half + 80, L - s.half - 80, 6).forEach(x => dots(gx(x), [py(c) + 0.8, py(w + cp - c) - 0.8], 0.6));
      tag(b + 4, py(0) - 12, "J", `-(${r.col.J}) -T16`, gx(L - s.half - 200), py(c)); tag(b + 5, py(w + cp) + 6, "B", `-(${r.col.B}) -T8`, b - 2, py(w + cp - c));
      tag(a - 26, py(w + cp) + 12, "L1", `-(${r.col.L1}) -T16`, a + 2, py(w + cp - c));
    }
    tag(X0 - 12, py(0) - 12, "C1", `-(${r.nH}) -T8`, gx(1500), py(c)); tag(X0 - 12, py(0) - 6, "C", `-(${r.nV}) -T8`, gx(1700), py(c));
    tag(X0 - 12, py(w + cp) + 6, "C", `-(${r.nV}) -T8`, gx(900), py(w - c)); tag(X0 - 12, py(w + cp) + 12, "C1", `-(${r.nHin}) -T8`, gx(1100), py(w - c));
    tag(gx(L) - 10, py(0) - 8, "C", `-(${r.nV}) -T8`, gx(L - 600), py(c)); tag(gx(L) - 10, py(w + cp) + 6, "C", `-(${r.nV}) -T8`, gx(L - 600), py(w - c));
    title(X0 + 62, py(w + cp) + 22, "3", "SECTION REINF", scaleTxt);
  }
}
