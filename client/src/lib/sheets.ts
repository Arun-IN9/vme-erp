// Drawing sheet set in the ESP22077 format: GA, then per element Mould (M), Reinforcement (R) and Schedule (S) sheets,
// each A3 landscape with the title strip down the right. The same sheet model feeds the screen and the DXF export.
import { barWeight, rodSet, type Bar, type Box, type Rod, type Run } from "./engine.ts";
// AutoCAD colour index per rebar layer, matching the 3D view colours.
const ACI: Record<string, string> = { "REBAR-HORIZONTAL": "30", "REBAR-VERTICAL": "5", "REBAR-LINKS": "4", "REBAR-JOINT": "3", "REBAR-EDGE": "6", "REBAR-LIFTING": "1", "REBAR-PT": "8", REBAR: "30" };
import { bounds, chainStops, clip, EXT, inRange, project, projectRods, rodRows, toScreen, visibleEdges, VIEWS } from "./projection.ts";
import { SHAPES, type Dim, type ShapeCode } from "./shapes.ts";
import { Pdf } from "./vector-pdf.ts";
import { isCustomizedTank } from "./products/tank-drawings-registry.ts";
import { isPt25Family, isPt30Family, ptBigTemplate } from "./products/tank.ts";
import { wallMould, wallReinf, wallSpec } from "./tank-wall-mould.ts";
import { drawPtSheet, isTypical25Family, type PtPiece } from "./tank-pt-sheets.ts";

export const TITLE_BLOCK = {
  project: "Aurora Manufacturing — North Plant", title: "PRECAST WATER TANK",
  contractor: "Aurora Precast Systems", contractorAddress: "Plant address line 1\nCity, State PIN",
  consultant: "A. Rao & Associates", consultantAddress: "Consultant address line 1\nCity, State PIN",
  job: "ESP22077", drawn: "AK", checked: "", approved: "", sheetSize: "A3", rev: "P01", level: "",
};
export type TitleBlock = typeof TITLE_BLOCK;
export type Revision = { rev: string; date: string; description: string; chkd: string; appd: string };

export type SheetKind = "GA" | "M" | "R" | "S";
export type Sheet = { kind: SheetKind; element: string | null; number: string; title: string; boxes: Box[]; rods: Rod[]; bars: Bar[]; copies: number; section?: number | undefined; inserts?: [string, string, number][]; typical?: string[]; volume?: number;
  /** generated PT tank sheet (tank-pt-sheets.ts): which piece and mark */ gen?: { piece: PtPiece; mark: string } };
export const VIEW_SET = [["TOP", "PLAN"], ["FRONT", "ELEVATION"], ["RIGHT", "SECTION"]] as const;
export type Grid = { axis: 0 | 1; at: number; label: string }; // screen axis the line is perpendicular to
export type Tag = { x: number; y: number; text: string };
export type ViewSpec = { view: "TOP" | "FRONT" | "RIGHT" | "ISO"; label: string; boxes: Box[]; rods: Rod[]; grids: Grid[]; tags: Tag[]; rows: number[] };

/** GA sheet as on ES-PL-01: wall layout (plan cut at planCut), SECTION 1 (long, through the centre, looking at the far wall), SECTION 2 (short). */
function gaViews(r: Run): ViewSpec[] {
  const con = r.boxes.filter(b => b.layer === "concrete");
  const lo = (k: "x" | "y" | "z") => Math.min(...con.map(b => b[k])), hi = (k: "x" | "y" | "z") => Math.max(...con.map(b => b[k] + b[EXT[k][1]]));
  const zc = r.planCut ?? (lo("z") + hi("z")) / 2, yc = (lo("y") + hi("y")) / 2, xc = (lo("x") + hi("x")) / 2;
  const cutBoxes = (axis: "x" | "y" | "z", a: number, b: number) => con.map(x => clip(x, axis, a, b)).filter((x): x is Box => !!x);
  const gx = r.grids?.x ?? [], gy = r.grids?.y ?? [];
  const plan = cutBoxes("z", -Infinity, zc), s1 = cutBoxes("y", yc, Infinity), s2 = cutBoxes("x", -Infinity, xc);
  // GA sections show bar levels only (horizontal bars), as on ES-PL-01; full cages are on the element (R) sheets.
  const level = (x: Rod) => rodSet(x) === "Horizontal";
  const rods1 = r.rods.filter(x => level(x) && inRange(x, 1, yc, Infinity)), rods2 = r.rods.filter(x => level(x) && inRange(x, 0, -Infinity, xc));
  const tags = [...new Set(plan.filter(b => b.cut).map(b => b.group))].map(g => {
    const bs = plan.filter(b => b.group === g && b.cut), cx = (Math.min(...bs.map(b => b.x)) + Math.max(...bs.map(b => b.x + b.w))) / 2, cy = (Math.min(...bs.map(b => b.y)) + Math.max(...bs.map(b => b.y + b.d))) / 2;
    const [x, y] = toScreen([cx, cy, zc], VIEWS.TOP); return { x, y, text: g };
  });
  return [
    { view: "TOP", label: r.grids ? "WALL LAYOUT" : "PLAN SECTION", boxes: plan, rods: [], tags, rows: [],
      grids: [...gx.map(([label, at]) => ({ axis: 0 as const, at: toScreen([at, 0, 0], VIEWS.TOP)[0], label })), ...gy.map(([label, at]) => ({ axis: 1 as const, at: toScreen([0, at, 0], VIEWS.TOP)[1], label }))] },
    { view: "FRONT", label: "SECTION 1", boxes: s1, rods: rods1, tags: [], rows: rodRows(rods1, VIEWS.FRONT), grids: gx.map(([label, at]) => ({ axis: 0 as const, at: toScreen([at, 0, 0], VIEWS.FRONT)[0], label })) },
    { view: "RIGHT", label: "SECTION 2", boxes: s2, rods: rods2, tags: [], rows: rodRows(rods2, VIEWS.RIGHT), grids: gy.map(([label, at]) => ({ axis: 0 as const, at: toScreen([0, at, 0], VIEWS.RIGHT)[0], label })) },
  ];
}

/** Views drawn on a sheet. GA: plan section + two sections. Element sheets: plan, elevation and a side section (or SECTION B-B through an opening); mould sheets add a 3D view. */
export function sheetViews(s: Sheet, r?: Run): ViewSpec[] {
  if (s.kind === "GA" && r) return gaViews(r);
  const iso: ViewSpec[] = s.kind === "M" ? [{ view: "ISO", label: "3D VIEW", boxes: s.boxes, rods: s.rods, grids: [], tags: [], rows: [] }] : [];
  // Elevation looks at the element's broad face: elements running along y are viewed from the side.
  const span = (k: "x" | "y", w: "w" | "d") => Math.max(...s.boxes.map(b => b[k] + b[w])) - Math.min(...s.boxes.map(b => b[k]));
  const set = s.boxes.length && span("y", "d") > span("x", "w") * 1.2 ? ([["TOP", "PLAN"], ["RIGHT", "ELEVATION"], ["FRONT", "SECTION"]] as const) : VIEW_SET;
  const isCoverSlab = s.element === "Cover Slab" || s.element === "SS-02";
  const mhSize = Number(r?.inputs?.["manhole"]) || 600;

  return [...set.map(([view, label], k): ViewSpec => {
    const base = { grids: [], tags: [], rows: [] };
    const tags: Tag[] = [];
    if (view === "TOP" && isCoverSlab && s.boxes.length > 0) {
      const maxX = Math.max(...s.boxes.map(b => b.x + b.w));
      const minY = Math.min(...s.boxes.map(b => b.y));
      const endSetback = Number(r?.inputs?.["manholeEnd"]) || 400;
      const sideSetback = Number(r?.inputs?.["manholeSide"]) || 400;
      const tagX = maxX - endSetback - mhSize / 2;
      const tagY = minY + sideSetback + mhSize / 2;
      tags.push({ x: tagX, y: tagY, text: `${mhSize}×${mhSize} MANHOLE OPENING` });
    }
    if (k < 2 || s.section === undefined) return { ...base, view, label, boxes: s.boxes, rods: s.rods, tags };
    const at = s.section, cut = s.boxes.filter(b => b.y < at && b.y + b.d > at);
    const rods = s.rods.filter(r => r.pts.every(p => Math.abs(p[1] - at) < 80));
    return { ...base, view: "FRONT" as const, label: "SECTION B-B", boxes: cut, rods, tags };
  }), ...iso];
}

/** A PT water tank run (pinwheel walls PW-01..04 + SS-02 cover), not monolithic. */
export const isPtTankRun = (r: Run) => {
  const g = new Set(r.boxes.map(b => b.group));
  return g.has("PW-01") && g.has("PW-02") && g.has("SS-02") && (r.inputs as any)?.construction !== "Monolithic";
};

/** PT tank sheet set as the client asked (25 KL sample, ESP22077): tank layout, then Mould + Reinforcement for the
 *  long wall, the short wall, the cover slab and the base slab. Both long walls (and both short walls) are the same
 *  panel, so one pair of sheets covers PW-02 + PW-04 (PW-01 + PW-03); a wall with customer openings gets its own pair. */
function ptSheetSet(r: Run, t: TitleBlock): Sheet[] {
  const con = r.boxes.filter(b => b.layer === "concrete");
  const holes = (m: string) => wallOpeningsFor(r, m).length > 0;
  const mk = (kind: "M" | "R", piece: PtPiece, mark: string, title: string, typical: string[], group: string): Sheet => {
    const items = con.filter(b => b.group === group), first = Math.min(...items.map(b => b.item ?? 0));
    const boxes = items.filter(b => (b.item ?? 0) === first);
    return { kind, element: mark, number: `${mark}(${kind})`, title: `${title} ${kind === "M" ? "MOULD" : "REINF"} DRAWING`, boxes, rods: [], bars: r.bars.filter(b => b.element === group), copies: typical.length || 1, typical, gen: { piece, mark } };
  };
  const pair = (piece: PtPiece, mark: string, title: string, typical: string[], group = mark) => [mk("M", piece, mark, title, typical, group), mk("R", piece, mark, title, typical, group)];
  const walls = (a: string, b: string, piece: PtPiece, name: string) => {
    const plain = [a, b].filter(m => !holes(m)), custom = [a, b].filter(m => holes(m));
    return [
      ...(plain.length ? pair(piece, plain[0]!, `${name} (${plain.join(" / ")})`, plain) : []),
      ...custom.flatMap(m => pair(piece, m, `${name} (${m}, WITH OPENINGS)`, [m])),
    ];
  };
  const baseGroup = con.some(b => b.group === "Base slab") ? "Base slab" : con.find(b => /base/i.test(b.group))?.group ?? "Base slab";
  const pt30 = isPt30Family((r.inputs ?? {}) as Record<string, unknown>);
  return [
    { kind: "GA", element: null, number: "ES-PL-01", title: `${t.title} DETAILS`, boxes: con, rods: [], bars: [], copies: 1, gen: { piece: "LAYOUT", mark: "" } },
    ...walls("PW-02", "PW-04", "LONG", "LONG WALL"),
    ...walls("PW-01", "PW-03", "SHORT", "SHORT WALL"),
    // 30 KL family: precast base SS-01 with its own mould / reinforcement sheets, as on the client's 30 KL set
    ...(pt30 ? pair("BASE", "SS-01", "BASE SLAB", ["SS-01"], baseGroup) : []),
    ...pair("COVER", "SS-02", "COVER SLAB", ["SS-02"]),
    // 25 KL family: the cast-in-situ base slab has no mould / reinforcement sheets of its own: as on the client's set it is
    // covered by ES-PL-02 CONNECTION DETAILS (base slab CIS details, joint detail, lifting detail, CIS corbel plan)
    ...(pt30 ? [] : [{ kind: "GA" as const, element: null, number: "ES-PL-02", title: "CONNECTION DETAILS", boxes: [], rods: [], bars: r.bars.filter(b => b.element === baseGroup), copies: 1, gen: { piece: "BASE" as PtPiece, mark: "" } }]),
  ];
}

/** PT tanks above 30 KL: the client's 45 KL sheets (tank-pt-big.ts), paged as the 25 KL set — wall layout, then Mould +
 *  Reinforcement for the long wall (one pair for PW-02 / PW-04), the short wall (PW-01 / PW-03) and the cover slab, and the
 *  ES-SE-02 section details for the cast-in-situ base slab. No bar-bending sheets: the BBS is its own tab. */
function ptBigSheetSet(r: Run, t: TitleBlock): Sheet[] {
  const con = r.boxes.filter(b => b.layer === "concrete");
  const baseGroup = con.some(b => b.group === "Base slab") ? "Base slab" : con.find(b => /base/i.test(b.group))?.group ?? "Base slab";
  const wall = (mark: "PW-01" | "PW-02", typical: string[], name: string): Sheet[] => (["M", "R"] as const).map(kind => ({
    kind, element: mark, number: `${mark}(${kind})`, title: `${name} (${typical.join(" / ")}) ${kind === "M" ? "MOULD" : "REINF"} DRAWING`,
    boxes: con.filter(b => b.group === mark), rods: [], bars: r.bars.filter(b => b.element === mark), copies: typical.length, typical,
    gen: { piece: "BIG" as PtPiece, mark: `${mark}(${kind})` } }));
  return [
    { kind: "GA", element: null, number: "ES-PL-01", title: `${t.title} DETAILS`, boxes: con, rods: [], bars: [], copies: 1, gen: { piece: "BIG", mark: "ES-PL-01" } },
    ...wall("PW-02", ["PW-02", "PW-04"], "LONG WALL"),
    ...wall("PW-01", ["PW-01", "PW-03"], "SHORT WALL"),
    ...(["M", "R"] as const).map((kind): Sheet => ({ kind, element: "SS-02", number: `SS-02(${kind})`, title: `COVER SLAB (SS-02) ${kind === "M" ? "MOULD" : "REINF"} DRAWING`,
      boxes: con.filter(b => b.group === "SS-02"), rods: [], bars: r.bars.filter(b => b.element === "SS-02"), copies: 1, typical: ["SS-02"], gen: { piece: "BIG", mark: `SS-02(${kind})` } })),
    { kind: "GA", element: null, number: "ES-SE-02", title: "BASE SLAB SECTION DETAILS", boxes: [], rods: [], bars: r.bars.filter(b => b.element === baseGroup), copies: 1, gen: { piece: "BIG", mark: "ES-SE-02" } },
  ];
}

export function sheetSet(r: Run, t: TitleBlock): Sheet[] {
  // ESP22077 generated sets: 25 KL family (rev 11, frozen), 30 KL family (client 30 KL rev 0) and, above 30 KL, the
  // client's 45 KL sheets
  const ptIn = (r.inputs ?? {}) as Record<string, unknown>;
  if (isPtTankRun(r) && (isPt25Family(ptIn) || isPt30Family(ptIn))) return ptSheetSet(r, t);
  if (isPtTankRun(r) && ptBigTemplate(ptIn)) return ptBigSheetSet(r, t);
  const groups = [...new Set(r.boxes.filter(b => b.layer === "concrete").map(b => b.group))];
  return [
    { kind: "GA", element: null, number: "ES-PL-01", title: `${t.title} DETAILS`, boxes: r.boxes.filter(b => b.layer === "concrete"), rods: [], bars: [], copies: 1 },
    ...groups.flatMap(g => {
      const items = r.boxes.filter(b => b.group === g), first = Math.min(...items.map(b => b.item ?? 0));
      const boxes = items.filter(b => (b.item ?? 0) === first), rods = r.rods.filter(x => x.group === g && (x.item === undefined || (x.item ?? 0) === first));
      const bars = r.bars.filter(b => b.element === g), copies = bars[0]?.n ?? new Set(items.map(b => b.item ?? 0)).size;
      const code = g.toUpperCase(), volume = boxes.reduce((s, b) => s + (b.w * b.d * b.h) / 1e9, 0);
      // Typical schedule: elements with identical outline dimensions share one mould (e.g. PW-01 / PW-03).
      const dims = (name: string) => r.boxes.filter(b => b.group === name && b.layer === "concrete" && (b.item ?? 0) === 0).map(b => [b.w, b.d, b.h].sort((a, c) => a - c).join("x")).sort().join("|");
      const typical = groups.filter(o => dims(o) === dims(g));
      const ducts = r.rods.filter(x => x.group === g && x.set === "PT ducts" && (x.item === undefined || (x.item ?? 0) === first));
      return [
        { kind: "M" as const, element: g, number: `${code}(M)`, title: `${code} MOULD DRAWING`, boxes, rods: ducts, bars, copies, section: r.sections?.[g], inserts: r.inserts?.[g] ?? [], typical, volume },
        { kind: "R" as const, element: g, number: `${code}(R)`, title: `${code} REINF DRAWING`, boxes, rods, bars, copies, section: r.sections?.[g] },
        ...(bars.length ? [{ kind: "S" as const, element: g, number: `${code}(S)`, title: `${code}-BBS`, boxes, rods, bars, copies }] : []),
      ];
    }),
  ];
}

const SCALES = [5, 10, 15, 20, 25, 30, 40, 50, 75, 100, 125, 150, 200, 250, 500, 1000];
/** Smallest standard scale 1:N that fits `extent` mm of model into `paper` mm. */
export const pickScale = (extent: number, paper: number) => SCALES.find(n => extent / n <= paper) ?? Math.ceil(extent / paper);

/** Schedule rows as printed on the (S) sheet: A–E per the shape, per-element quantity. */
export function scheduleRows(bars: Bar[]) {
  return bars.map(b => {
    const qty = b.count, total = b.length * qty;
    return { mark: b.mark, dia: b.dia, shape: b.shape, dims: (["A", "B", "C", "D", "E"] as const).map(k => (b.dims as any)?.[k] ?? (k === "B" && !b.dims ? b.length : 0)), length: b.length, total, qty, weight: barWeight({ ...b, n: 1 }) };
  });
}
export function summaryRows(bars: Bar[]) {
  const dias = [...new Set(bars.map(b => b.dia))].sort((a, b) => a - b);
  return dias.map(dia => { const bs = bars.filter(b => b.dia === dia); return { dia, total: bs.reduce((s, b) => s + b.length * b.count, 0), weight: bs.reduce((s, b) => s + barWeight({ ...b, n: 1 }), 0) }; });
}
export const shapesUsed = (bars: Bar[]) => [...new Set(bars.map(b => b.shape))].filter((s): s is ShapeCode => s in SHAPES);

export const generalNotes = (r: Run) => [...r.notes, "ALL DIMENSIONS ARE IN mm."];

/** Caption for a BBS whose bars were re-dimensioned from an ES schedule (customized tank size), else null. */
export function derivedScheduleNote(bars: Bar[]): string | null {
  const src = bars.map(b => b.notes?.match(/^Derived from (ES .+?) · re-dimensioned/)?.[1]).find(Boolean);
  return src ? `Customized size: schedule derived from ${src}, lengths and quantities re-dimensioned to this tank. For estimating / planning — confirm with the structural consultant before issue.` : null;
}

// ---------- DXF (R12, paper space in mm; one A3 per sheet, laid out left to right) ----------
type Line = [number, number, number, number, string];
type Text = [number, number, number, string, string]; // x, y (top-left, y down), height, text, layer
const A3 = { w: 420, h: 297 }, M = 10, STRIP = 82, GAP = 30;function pw01MouldGeometry(s: Sheet, t: TitleBlock, r: Run, index: number, count: number, revisions: Revision[]) {
  const el = (s.element || "PW-01").toUpperCase();
  const isShortWall = el === "PW-01" || el === "PW-03";
  const isLongWall = el === "PW-02" || el === "PW-04";

  const concreteBoxes = s.boxes?.filter(b => b.layer === "concrete") || [];
  const mainBox = concreteBoxes.find(b => Math.max(b.w, b.d) > 1000) || concreteBoxes[0];
  const corbelBox = concreteBoxes.find(b => b !== mainBox && (b.h < (mainBox?.h || 3000)));

  const inL = Number(r?.inputs?.length) || 6000;
  const inW = Number(r?.inputs?.width) || 2500;
  const inH = Number(r?.inputs?.height) || 3000;
  const capacityKL = (inL * inW * inH) / 1e6;
  const isAbove40KL = capacityKL >= 38 || inL >= 5000;

  const L = isLongWall
    ? (isAbove40KL || Math.abs(inL - 6000) <= 200 ? 5700 : (mainBox ? Math.max(mainBox.w, mainBox.d) : inL - 300))
    : (Math.abs(inW - 2500) <= 100 ? 2750 : (mainBox ? Math.max(mainBox.w, mainBox.d) : 2750));
  const H = 3150;
  const th = 125;

  const corbelW = 175;
  const corbelH = 200;
  const corbelLength = isLongWall ? 3660 : 2500;
  const endReturn = isLongWall ? 1020 : 125;

  const corbelDrop = isLongWall ? 630 : 660;
  const toeH = isLongWall ? 750 : 730;
  const midH = H - corbelDrop - toeH;

  const volume = isLongWall ? 2.74 : 1.2842;
  const weight = isLongWall ? 6860.25 : 3210.49;

  const typicalPanels = isLongWall ? ["PW-02", "PW-04"] : ["PW-01", "PW-03"];
  const typicalCount = 2;

  const panelDucts = r?.rods?.filter(x => x.group === el && (x.set === "PT ducts" || x.dia === 30 || x.dia === 40)) || [];
  const ductCount = isLongWall ? 4 : (panelDucts.length > 0 ? panelDucts.length : 14);

  const dowelBars = r?.bars?.filter(b =>
    b.element === el &&
    (b.shape === "M_17A" || b.shape.includes("L-bar") || b.mark === "N5" || b.mark === "G" || b.mark === "V1" || b.notes?.toLowerCase().includes("starter"))
  ) || [];
  const dowelDia = 10;
  const dowelCount = isLongWall ? 107 : (dowelBars.length > 0 ? dowelBars.reduce((sum, b) => sum + b.count, 0) : 56);
  const dowelSpacing = 100;
  const dowelProj = 495;

  const clearBay = L - 2 * endReturn;
  const insertOffset = isLongWall ? 610 : Math.round(L * 0.207);
  const insertSpan = isLongWall ? 1180 : (L - 2 * insertOffset);
  const ductSpan = L - 126;

  const tankCapacity = r?.boxes ? (
    L > 5000 ? "45000L" : L > 3500 ? "30000L" : L > 3000 ? "25000L" : "15000L"
  ) : "45000L";
  const displayProject = t?.project && t.project !== "Aurora Manufacturing - North Plant"
    ? t.project
    : `${tankCapacity} TANK FOR VME PRECAST`;

  const L_lines: Line[] = [], T: Text[] = [];
  const line = (x1: number, y1: number, x2: number, y2: number, layer = "SHEET") => L_lines.push([x1, y1, x2, y2, layer]);
  const rect = (x: number, y: number, w: number, h: number, layer = "SHEET") => { line(x, y, x + w, y, layer); line(x + w, y, x + w, y + h, layer); line(x + w, y + h, x, y + h, layer); line(x, y + h, x, y, layer); };
  const text = (x: number, y: number, h: number, str: string, layer = "TEXT") => T.push([x, y, h, str, layer]);
  const dimH = (x1: number, x2: number, y: number, str: string, tag?: string) => {
    line(x1, y, x2, y, "DIMS");
    line(x1 - 0.7, y + 0.7, x1 + 0.7, y - 0.7, "DIMS");
    line(x2 - 0.7, y + 0.7, x2 + 0.7, y - 0.7, "DIMS");
    text((x1 + x2) / 2 - 2, y - 2.5, 1.8, str, "TEXT");
    if (tag) text(x2 + 3, y + 1.2, 1.8, tag, "TEXT");
  };
  const dimV = (x: number, y1: number, y2: number, str: string) => {
    line(x, y1, x, y2, "DIMS");
    line(x - 0.7, y1 + 0.7, x + 0.7, y1 - 0.7, "DIMS");
    line(x - 0.7, y2 + 0.7, x + 0.7, y2 - 0.7, "DIMS");
    text(x - 6, (y1 + y2) / 2 - 1, 1.8, str, "TEXT");
  };

  const x0 = M, y0 = M, W = A3.w - 2 * M, H_paper = A3.h - 2 * M, sx = x0 + W - STRIP;
  rect(0, 0, A3.w, A3.h); rect(x0, y0, W, H_paper); line(sx, y0, sx, y0 + H_paper);

  // Title Strip
  let y = y0 + 4;
  const head = (label: string) => { text(sx + 2, y, 2.2, label); y += 4.5; };
  const wrapAt = (str: string, h: number) => { const max = Math.floor((STRIP - 7) / (h * 0.5)); const out: string[] = []; for (const para of str.split("\n")) { let cur = ""; for (const w of para.split(" ")) { if ((cur + " " + w).trim().length > max && cur) { out.push(cur); cur = "   " + w; } else cur = (cur ? cur + " " : "") + w; } out.push(cur); } return out; };
  const body = (str: string, h = 2) => { for (const l of wrapAt(str, h)) { text(sx + 4, y, h, l); y += h + 1.4; } };
  const rule = () => { y += 1.5; line(sx, y, sx + STRIP, y); y += 3; };

  head("PROJECT -:");
  body(displayProject, 2.2);
  rule();

  head("GENERAL NOTES:");
  ["COVER = 40mm", "CONCRETE GRADE = M40", "STEEL GRADE = Fe500", "ALL DIMENSIONS ARE IN mm."].forEach((n, k) => body(`${k + 1}. ${n}`, 1.8));
  rule();
  y = Math.max(y, y0 + 118);

  head("CONTRACTOR -:");
  body(t.contractor && t.contractor !== "Aurora Precast Systems" ? t.contractor : "VME PRECAST PRODUCTS", 2.2);
  body("124, Eraiyur Road, Vallam (A) Village,\nSriperumbudur, Kanchipuram-602105,\nTamil Nadu, India Chennai-600 037, India", 1.8);
  rule();

  head("STRUCTURAL CONSULTANT -:");
  body(t.consultant && t.consultant !== "A. Rao & Associates" ? t.consultant : "ES STRUCTURAL CONSULTANT", 2.2);
  body("B167, 12th cross street, Jawahar Nagar,\nPalayamkottai, Tirunelveli-627007\nTel.No: 0462 2553764 / 4950764", 1.8);
  rule();

  const revTop = y0 + H_paper - 62;
  const cols = [0, 8, 24, 58, 70, STRIP];
  const revList = [
    { rev: "4", date: "07-10-24", description: "FOR APPROVAL", chkd: "", appd: "" },
    { rev: "3", date: "07-03-24", description: "REVISED AS PER CLOUDED", chkd: "MS", appd: "PRC" },
    { rev: "2", date: "27-01-24", description: "REVISED AS PER CLOUDED", chkd: "CB", appd: "PRC" },
    { rev: "1", date: "12-09-23", description: "REVISED AS PER CLOUDED", chkd: "CB", appd: "PRC" },
    { rev: "0", date: "11-09-23", description: "FOR APPROVAL", chkd: "CB", appd: "PRC" },
  ];
  revList.forEach((v, k) => { const ry = revTop - 5 * (k + 1); [v.rev, v.date, v.description, v.chkd, v.appd].forEach((c, i) => text(sx + cols[i]! + 1, ry + 1.2, 1.8, c)); line(sx, ry, sx + STRIP, ry); });
  line(sx, revTop, sx + STRIP, revTop); ["Rev", "Date", "Description", "Chkd", "Appd."].forEach((c, i) => text(sx + cols[i]! + 1, revTop + 1.4, 1.8, c));
  line(sx, revTop + 5, sx + STRIP, revTop + 5); text(sx + 22, revTop + 7, 2.2, "REVISION SCHEDULE"); line(sx, revTop + 12, sx + STRIP, revTop + 12);
  text(sx + 2, revTop + 15, 2.2, "DRAWING TITLE -:"); text(sx + 4, revTop + 20, 2.6, `${el} MOULD DRAWING`); line(sx, revTop + 26, sx + STRIP, revTop + 26);
  const grid: [string, string][] = [
    [`JOB NO : ${t.job || "ESP22077"}`, "DRAWN BY:- MN"],
    [`ELEMENT NO : ${el}`, `SHEET SIZE:- ${t.sheetSize || "A3"}`],
    [`SHEET NO : ${s.number}`, `REV.NO:- ${t.rev || "3"}`],
    ["SCALE : As indicated", `LEVEL : ${t.level || ""}`]
  ];
  grid.forEach(([a, b], k) => { const gy = revTop + 26 + k * 6.5; text(sx + 1.5, gy + 2, 1.8, a); text(sx + 46, gy + 2, 1.8, b); line(sx, gy + 6.5, sx + STRIP, gy + 6.5); });
  line(sx + 44, revTop + 26, sx + 44, revTop + 52);
  text(sx + 2, y0 + H_paper - 4, 1.6, `Sheet ${index + 1} of ${count}`);

  // Tables
  const tbl = (tx: number, ty: number, titleStr: string, heads: string[], widths: number[], rows: string[][]) => {
    const tw = widths.reduce((a, b) => a + b, 0);
    rect(tx, ty, tw, 5, "SHEET");
    text(tx + tw / 2 - 15, ty + 1.2, 1.8, titleStr, "TEXT");
    let cy = ty + 5;
    rect(tx, cy, tw, rows.length * 5 + 5, "SHEET");
    heads.forEach((hd, i) => { const cx = tx + widths.slice(0, i).reduce((a, b) => a + b, 0); text(cx + widths[i]! / 2 - 4, cy + 1.2, 1.7, hd, "TEXT"); });
    cy += 5; line(tx, cy, tx + tw, cy);
    rows.forEach(rw => {
      rw.forEach((c, i) => { const cx = tx + widths.slice(0, i).reduce((a, b) => a + b, 0); text(cx + widths[i]! / 2 - 3, cy + 1.2, 1.7, c, "TEXT"); });
      cy += 5; line(tx, cy, tx + tw, cy);
    });
    let vx = tx;
    for (const w of widths) { vx += w; line(vx, ty + 5, vx, cy); }
  };

  const typicalTableRows = typicalPanels.map(p => [el, p, "1"]);
  typicalTableRows.push(["", "", String(typicalCount)]);
  tbl(250, 12, `Typical Schedule For ${el}`, ["Dwg,No", "Mark", "Count"], [24, 26, 26], typicalTableRows);
  const insertRows = isLongWall
    ? [["N1", "RR-SA-3.0-160", "4"], ["N4", "RR-SA-1.4-160", "8"], ["N10", "40 Dia Duct", "4"]]
    : [["N1", "RR-SA-2.5-150", "2"], ["N2", "30 Dia Duct", String(ductCount)], ["N4", "RR-SA-1.4-110", "4"], ["N10", "40 Dia Duct", "2"]];
  tbl(250, 48, `Insert Schedule For ${el}`, ["Ref,No", "Type", "Count"], [18, 38, 20], insertRows);
  tbl(250, 90, `Weight Schedule For ${el}`, ["Dwg,No", "Volume", "Weight"], [24, 24, 28], [[el, `${volume.toFixed(2)} m3`, `${weight.toFixed(2)} kg`]]);
  tbl(250, 114, "Projecting Bar Schedule", ["Ref.No", "Bar Diameter", "Count"], [22, 32, 22], [["N5", `${dowelDia} mm`, String(dowelCount)]]);

  // View A: ELEVATION
  const ex = 62, ey = 66, ew = isLongWall ? 135 : 88, eh = isLongWall ? 74.8 : 100.8;
  rect(ex, ey, ew, eh, "CONCRETE");
  line(ex + 4, ey + 6.7, ex + ew - 4, ey + 6.7, "CONCRETE");
  [8.4, 18.8, 29.2, 39.6, 50, 60.4, 70.8].forEach(dy => {
    rect(ex, ey + dy - 1.5, 2.8, 3, "CONCRETE");
    rect(ex + ew - 2.8, ey + dy - 1.5, 2.8, 3, "CONCRETE");
  });
  rect(ex + 17.5, ey - 2.5, 3.5, 3, "CONCRETE");
  rect(ex + (isLongWall ? 115 : 67), ey - 2.5, 3.5, 3, "CONCRETE");
  for (let b = 0; b < (isLongWall ? 65 : 45); b++) {
    const bx = ex + 4 + (b * (ew - 8)) / (isLongWall ? 64 : 44);
    line(bx, ey + eh, bx, ey + eh + 16.5, "REBAR-VERTICAL");
  }

  // Top Dimensions
  dimH(ex, ex + ew, ey - 32, String(L), "LENGTH");
  dimH(ex, ex + ew, ey - 27, String(corbelLength), "CORBEL");
  text(ex + 2, ey - 29.5, 1.8, String(endReturn)); text(ex + ew - 2, ey - 29.5, 1.8, String(endReturn));
  dimH(ex, ex + ew, ey - 22, String(clearBay), "RECESS");
  text(ex + 1.2, ey - 24.5, 1.5, "25 25"); text(ex + ew - 1.2, ey - 24.5, 1.5, "25 25");
  text(ex + 7.5, ey - 24.5, 1.5, "75"); text(ex + ew - 7.5, ey - 24.5, 1.5, "75");
  dimH(ex + 19, ex + ew - 19, ey - 17, String(insertSpan), "N1/N4");
  text(ex + 9.5, ey - 19.5, 1.8, String(insertOffset)); text(ex + ew - 9.5, ey - 19.5, 1.8, String(insertOffset));
  dimH(ex, ex + ew, ey - 12, String(ductSpan), "N2");
  text(ex + 1.5, ey - 14.5, 1.5, "63"); text(ex + ew - 1.5, ey - 14.5, 1.5, "63");
  dimH(ex + 4, ex + ew - 4, ey - 7, String(corbelLength), "CORBEL");
  text(ex + 2, ey - 9.5, 1.8, String(endReturn)); text(ex + ew - 2, ey - 9.5, 1.8, String(endReturn));

  // Left Dimensions
  dimV(ex - 28, ey, ey + eh, String(H));
  dimV(ex - 21, ey, ey + 21, String(corbelDrop));
  dimV(ex - 21, ey + 21, ey + 77, String(midH));
  dimV(ex - 21, ey + 77, ey + eh, String(toeH));
  [8.4, 18.8, 29.2, 39.6, 50, 60.4, 70.8, 80.3, 91.5, 96.5].forEach(st => line(ex - 15, ey + st, ex - 13, ey + st, "DIMS"));
  text(ex - 16, ey + 4.5, 1.6, "264");
  text(ex - 16, ey + 14, 1.6, "325"); text(ex - 16, ey + 24, 1.6, "325"); text(ex - 16, ey + 34.5, 1.6, "325");
  text(ex - 16, ey + 45, 1.6, "325"); text(ex - 16, ey + 55, 1.6, "325"); text(ex - 16, ey + 65.5, 1.6, "325");
  text(ex - 16, ey + 75, 1.6, "296"); text(ex - 16, ey + 86, 1.6, "60"); text(ex - 16, ey + 94, 1.6, "35");
  [18.8, 29.2, 39.6, 50, 60.4, 70.8, 80.3].forEach(py => text(ex - 9, ey + py, 1.4, "75"));

  // Bottom Dowels
  dimH(ex, ex + ew, ey + eh + 18, `T${dowelDia}@100C/C`, "N5");
  text(ex + 2, ey + eh + 20.5, 1.5, String(endReturn)); text(ex + 5, ey + eh + 20.5, 1.4, "50");
  text(ex + 17, ey + eh + 20.5, 1.5, isLongWall ? "1000" : "733"); text(ex + 29, ey + eh + 20.5, 1.4, "50");
  text(ex + 44, ey + eh + 20.5, 1.5, isLongWall ? "1000" : "733"); text(ex + 59, ey + eh + 20.5, 1.4, "50");
  text(ex + 71, ey + eh + 20.5, 1.5, isLongWall ? "1000" : "733"); text(ex + 83, ey + eh + 20.5, 1.4, "50"); text(ex + 86, ey + eh + 20.5, 1.5, String(endReturn));
  dimV(ex - 6, ey + eh, ey + eh + 16.5, String(dowelProj));
  text(ex - 11, ey + eh + 10, 1.5, "105"); text(ex - 16, ey + eh + 10, 1.5, "485");
  text(ex + 65, ey + eh + 24, 2.2, `T${dowelDia}-U BAR`); text(ex + 65, ey + eh + 27, 2.2, `N5 (${dowelCount})`);
  text(ex + 32, ey + eh + 24, 2.8, `A   ELEVATION   1 : ${isLongWall ? "40" : "30"}`);

  // View 1: SECTION
  const sx1 = 200, sy1 = 66;
  rect(sx1 + 5.8, sy1, 4.2, eh, "CONCRETE");
  rect(sx1, sy1, 5.8, 6.7, "CONCRETE");
  line(sx1 + 7.2, sy1 + eh, sx1 + 7.2, sy1 + eh + 16.5, "REBAR-VERTICAL");
  line(sx1 + 7.2, sy1 + eh + 16.5, sx1 + 14, sy1 + eh + 16.5, "REBAR-VERTICAL");
  text(sx1 + 15, sy1 + eh + 17, 1.8, "N5");
  dimH(sx1, sx1 + 10, sy1 - 22, "125", "LENGTH");
  dimH(sx1, sx1 + 10, sy1 - 17, "125", "RECESS");
  dimH(sx1, sx1 + 10, sy1 - 12, "63 63", "N1/N4");
  dimH(sx1, sx1 + 10, sy1 - 7, "175 125", "CORBEL");
  dimV(sx1 - 10, sy1, sy1 + eh, "3150");
  dimV(sx1 - 4, sy1, sy1 + 21, String(corbelDrop)); dimV(sx1 - 4, sy1 + 21, sy1 + 77, String(midH)); dimV(sx1 - 4, sy1 + 77, sy1 + eh, String(toeH));
  text(sx1 + 18, sy1 + 48, 1.8, "3035"); text(sx1 + 18, sy1 + 106, 1.8, "495");
  text(sx1 - 2, sy1 + 3.5, 1.4, "50"); text(sx1 - 2, sy1 + 6, 1.4, "150"); text(sx1 - 4, sy1 + 5, 1.4, "200");
  text(sx1 + 10.6, sy1 + eh + 19, 1.4, "55"); text(sx1 + 8, sy1 + eh + 22, 1.4, "35 35");
  text(sx1, sy1 + eh + 28, 2.8, `1   SECTION   1 : ${isLongWall ? "40" : "30"}`);

  // View 2: SECTION / PLAN
  const px = 62, py = 244;
  rect(px, py, ew, 4.2, "CONCRETE");
  rect(px, py + 4.2, 4.2, 7, "CONCRETE");
  rect(px + ew - 4.2, py + 4.2, 4.2, 7, "CONCRETE");
  dimH(px, px + ew, py - 18, String(L), "LENGTH");
  dimH(px, px + ew, py - 13, String(corbelLength), "CORBEL");
  text(px + 2, py - 15.5, 1.8, String(endReturn)); text(px + ew - 2, py - 15.5, 1.8, String(endReturn));
  dimH(px, px + ew, py - 8, String(ductSpan), "N2");
  text(px + 1.5, py - 10.5, 1.5, "63"); text(px + ew - 1.5, py - 10.5, 1.5, "63");
  dimH(px + 4, px + ew - 4, py - 3, String(corbelLength), "CORBEL");
  text(px + 2, py - 5.5, 1.8, String(endReturn)); text(px + ew - 2, py - 5.5, 1.8, String(endReturn));
  text(px - 16, py + 20, 1.8, "K -(2)-T20");
  text(px + 6, py + 12, 1.5, "220"); text(px + ew - 7, py + 12, 1.5, "220");
  text(px + 12, py + 16, 1.5, "995"); text(px + ew - 13, py + 16, 1.5, "995");
  text(px - 8, py + 1, 1.4, "125"); text(px - 8, py + 3, 1.4, "125"); text(px - 8, py + 6, 1.4, "275"); text(px - 8, py + 9, 1.4, "150"); text(px - 8, py + 12, 1.4, "175");
  text(px + 26, py + 26, 2.8, `${isLongWall ? "3" : "2"}   SECTION   1 : ${isLongWall ? "40" : "30"}`);

  // Notch Detail
  const nx = 195, ny = 240;
  rect(nx - 8, ny - 8, 16, 16, "CONCRETE");
  line(nx - 4, ny - 4, nx + 4, ny - 4, "DIMS"); text(nx, ny - 6, 1.8, "50 50");
  line(nx + 10, ny - 5, nx + 10, ny + 2, "DIMS"); text(nx + 13, ny - 1, 1.8, "10");
  text(nx - 12, ny + 20, 2.4, "3   NOTCH DETAIL   1 : 10");

  // 3D View
  const ix = 258, iy = 190;
  line(ix, iy + 15, ix + 36, iy - 6, "CONCRETE");
  line(ix + 36, iy - 6, ix + 42, iy - 3, "CONCRETE");
  line(ix + 42, iy - 3, ix + 6, iy + 18, "CONCRETE");
  line(ix + 6, iy + 18, ix, iy + 15, "CONCRETE");
  line(ix, iy + 15, ix, iy + 65, "CONCRETE");
  line(ix + 36, iy - 6, ix + 36, iy + 44, "CONCRETE");
  line(ix, iy + 65, ix + 36, iy + 44, "CONCRETE");
  line(ix + 42, iy - 3, ix + 42, iy + 47, "CONCRETE");
  line(ix + 36, iy + 44, ix + 42, iy + 47, "CONCRETE");
  line(ix, iy + 18, ix + 36, iy - 3, "CONCRETE");
  [26, 32, 38, 44, 50, 56, 62].forEach(dy => rect(ix, iy + dy, 2, 2.5, "CONCRETE"));
  for (let d = 0; d < 18; d++) {
    const sx_ = ix + d * 2, sy_ = iy + 65 - (d * 21) / 18;
    line(sx_, sy_, sx_ + 8, sy_ + 7, "REBAR-VERTICAL");
  }
  text(ix + 18, iy + 74, 2.6, "4   3D VIEW");

  // High-fidelity Custom Vector PDF Renderer
  const customRender = (p: any) => {
    // 1. Borders
    Pdf.rect(p, 5, 5, 410, 287, { stroke: true, w: 0.45 });
    Pdf.rect(p, 7, 7, 406, 283, { stroke: true, w: 0.2 });
    Pdf.line(p, 338, 7, 338, 290, { w: 0.45 });

    // 2. Title Strip (X=338 to 413)
    Pdf.line(p, 338, 25, 413, 25, { w: 0.2 });
    Pdf.text(p, 341, 10, 2.5, "PROJECT -:", { bold: true });
    Pdf.text(p, 341, 15, 2.2, "45000L TANK FOR VME PRECAST", { bold: true });
    if (t.project && t.project !== "45000L TANK FOR VME PRECAST" && t.project !== "Aurora Manufacturing - North Plant") {
      Pdf.text(p, 341, 20, 1.8, t.project);
    }

    Pdf.line(p, 338, 59, 413, 59, { w: 0.2 });
    Pdf.text(p, 341, 30, 2.4, "GENERAL NOTES:", { bold: true });
    Pdf.text(p, 341, 35.5, 1.9, "1.   COVER =40mm");
    Pdf.text(p, 341, 41, 1.9, "2.   CONCRETE GRADE = M40");
    Pdf.text(p, 341, 46.5, 1.9, "3.   STEEL GRADE = Fe500");
    Pdf.text(p, 341, 52, 1.9, "4.   ALL DIMENSIONS ARE IN mm.");

    Pdf.line(p, 338, 91, 413, 91, { w: 0.2 });
    Pdf.text(p, 341, 64, 2.3, "CONTRACTOR -:", { bold: true });
    Pdf.text(p, 350, 69, 2.2, "VME PRECAST PRODUCTS", { bold: true });
    Pdf.text(p, 350, 73.5, 1.7, "124, Eraiyur Road, Vallam (A) Village,");
    Pdf.text(p, 350, 77.5, 1.7, "Sriperumbudur, Kanchipuram-602105,");
    Pdf.text(p, 350, 81.5, 1.7, "Tamil Nadu, India Chennai-600 037, India");

    Pdf.line(p, 338, 127, 413, 127, { w: 0.2 });
    Pdf.text(p, 341, 96, 2.3, "STRUCTURAL CONSULTANT -:", { bold: true });
    Pdf.text(p, 350, 101.5, 2.2, "ES STRUCTURAL CONSULTANT", { bold: true });
    Pdf.text(p, 350, 106, 1.7, "B167, 12th cross street, Jawahar Nagar,");
    Pdf.text(p, 350, 110, 1.7, "Palayamkottai, Tirunelveli-627007");
    Pdf.text(p, 350, 114, 1.7, "Tel.No: 0462 2553764 / 4950764");

    // Revision Schedule
    Pdf.line(p, 338, 185, 413, 185, { w: 0.2 });
    Pdf.line(p, 338, 191, 413, 191, { w: 0.2 });
    Pdf.line(p, 338, 197, 413, 197, { w: 0.2 });
    Pdf.text(p, 360, 189, 2.3, "REVISION SCHEDULE", { bold: true });
    Pdf.text(p, 341, 195, 1.8, "Rev", { bold: true });
    Pdf.text(p, 350, 195, 1.8, "Date", { bold: true });
    Pdf.text(p, 375, 195, 1.8, "Description", { bold: true });
    Pdf.text(p, 399, 195, 1.8, "Chkd", { bold: true });
    Pdf.text(p, 407, 195, 1.8, "Appd.", { bold: true });
    Pdf.line(p, 346, 191, 346, 225, { w: 0.15 });
    Pdf.line(p, 363, 191, 363, 225, { w: 0.15 });
    Pdf.line(p, 397, 191, 397, 225, { w: 0.15 });
    Pdf.line(p, 405, 191, 405, 225, { w: 0.15 });
    revList.forEach((rv, k) => {
      const ry = 197 + k * 5.4;
      Pdf.line(p, 338, ry + 5.4, 413, ry + 5.4, { w: 0.15 });
      Pdf.text(p, 342, ry + 3.8, 1.7, rv.rev);
      Pdf.text(p, 349, ry + 3.8, 1.7, rv.date);
      Pdf.text(p, 366, ry + 3.8, 1.5, rv.description);
      Pdf.text(p, 399, ry + 3.8, 1.7, rv.chkd);
      Pdf.text(p, 407, ry + 3.8, 1.7, rv.appd);
    });

    // Drawing Title Box
    Pdf.line(p, 338, 232, 413, 232, { w: 0.45 });
    Pdf.text(p, 341, 228, 2.4, "DRAWING TITLE -:", { bold: true });
    Pdf.text(p, 344, 237, 3.2, `${el} MOULD DRAWING`, { bold: true });
    Pdf.line(p, 338, 242, 413, 242, { w: 0.45 });

    // Grid
    Pdf.line(p, 376, 242, 376, 276, { w: 0.2 });
    grid.forEach(([c1, c2], i) => {
      const gy = 242 + i * 8.5;
      Pdf.line(p, 338, gy + 8.5, 413, gy + 8.5, { w: 0.15 });
      Pdf.text(p, 341, gy + 5.5, 2, c1, { bold: true });
      Pdf.text(p, 379, gy + 5.5, 2, c2, { bold: true });
    });
    Pdf.text(p, 408, 287, 1.6, `Sheet ${index + 1} of ${count}`);

    // 3. Schedule Tables (X=250, Y=12) with SOLID BLACK HEADERS & WHITE TEXT
    const drawPdfTable = (tx: number, ty: number, titleStr: string, heads: string[], widths: number[], rows: string[][]) => {
      const tw = widths.reduce((a, b) => a + b, 0);
      Pdf.rect(p, tx, ty, tw, 5.5, { fill: true, rgb: [0, 0, 0] });
      Pdf.text(p, tx + tw / 2 - 16, ty + 1.2, 2.2, titleStr, { bold: true, rgb: [1, 1, 1] });
      let cy = ty + 5.5;
      Pdf.rect(p, tx, cy, tw, rows.length * 5 + 5, { stroke: true, w: 0.3 });
      heads.forEach((hd, i) => {
        const cx_ = tx + widths.slice(0, i).reduce((a, b) => a + b, 0);
        Pdf.text(p, cx_ + widths[i]! / 2 - 4, cy + 1.2, 1.8, hd, { bold: true });
      });
      cy += 5; Pdf.line(p, tx, cy, tx + tw, cy, { w: 0.15 });
      rows.forEach(rw => {
        rw.forEach((c, i) => {
          const cx_ = tx + widths.slice(0, i).reduce((a, b) => a + b, 0);
          Pdf.text(p, cx_ + widths[i]! / 2 - 3, cy + 1.2, 1.7, c);
        });
        cy += 5; Pdf.line(p, tx, cy, tx + tw, cy, { w: 0.15 });
      });
      let vx = tx;
      for (const w_ of widths) { vx += w_; Pdf.line(p, vx, ty + 5.5, vx, cy, { w: 0.15 }); }
    };
    const typicalPdfRows = typicalPanels.map(p => [el, p, "1"]);
    typicalPdfRows.push(["", "", String(typicalCount)]);
    drawPdfTable(250, 12, `Typical Schedule For ${el}`, ["Dwg,No", "Mark", "Count"], [26, 26, 24], typicalPdfRows);
    drawPdfTable(250, 48, `Insert Schedule For ${el}`, ["Ref,No", "Type", "Count"], [18, 38, 20], [
      ["N1", "RR-SA-2.5-150", "2"],
      ["N2", "30 Dia Duct", String(ductCount)],
      ["N4", "RR-SA-1.4-110", "4"],
      ["N10", "40 Dia Duct", "2"]
    ]);
    drawPdfTable(250, 90, `Weight Schedule For ${el}`, ["Dwg,No", "Volume", "Weight"], [24, 24, 28], [[el, `${volume.toFixed(2)} m3`, `${weight.toFixed(2)} kg`]]);
    drawPdfTable(250, 114, "Projecting Bar Schedule", ["Ref.No", "Bar Diameter", "Count"], [22, 32, 22], [["N5", `${dowelDia} mm`, String(dowelCount)]]);

    // 4. View A: ELEVATION (1:30)
    Pdf.rect(p, ex, ey, ew, eh, { stroke: true, w: 0.45 });
    Pdf.line(p, ex + 4, ey + 6.7, ex + ew - 4, ey + 6.7, { w: 0.35 });
    [8.4, 18.8, 29.2, 39.6, 50, 60.4, 70.8].forEach(dy => {
      Pdf.rect(p, ex, ey + dy - 1.5, 2.8, 3, { stroke: true, w: 0.25 });
      Pdf.circle(p, ex + 1.4, ey + dy, 0.8, { stroke: true, w: 0.15 });
      Pdf.rect(p, ex + ew - 2.8, ey + dy - 1.5, 2.8, 3, { stroke: true, w: 0.25 });
      Pdf.circle(p, ex + ew - 1.4, ey + dy, 0.8, { stroke: true, w: 0.15 });
    });
    // Top anchors
    Pdf.rect(p, ex + 17.5, ey - 2.5, 3.5, 3, { stroke: true, w: 0.25 });
    Pdf.circle(p, ex + 19.2, ey - 1, 1, { stroke: true, w: 0.2 });
    Pdf.rect(p, ex + 67, ey - 2.5, 3.5, 3, { stroke: true, w: 0.25 });
    Pdf.circle(p, ex + 68.7, ey - 1, 1, { stroke: true, w: 0.2 });
    // Dowels
    for (let b = 0; b < 56; b++) {
      const bx = ex + 4 + (b * (ew - 8)) / 55;
      Pdf.line(p, bx, ey + eh, bx, ey + eh + 16.5, { w: 0.35 });
    }
    Pdf.line(p, ex + 4, ey + eh + 16.5, ex + ew - 4, ey + eh + 16.5, { w: 0.15, dash: true });

    // Top Dimensions
    const dH = (x1: number, x2: number, y_: number, str: string, tg?: string) => {
      Pdf.line(p, x1, y_, x2, y_, { w: 0.15 });
      Pdf.line(p, x1 - 0.7, y_ + 0.7, x1 + 0.7, y_ - 0.7, { w: 0.2 });
      Pdf.line(p, x2 - 0.7, y_ + 0.7, x2 + 0.7, y_ - 0.7, { w: 0.2 });
      Pdf.text(p, (x1 + x2) / 2 - 3, y_ - 2.2, 2.1, str);
      if (tg) {
        Pdf.line(p, x2, y_, x2 + 6, y_, { w: 0.15 });
        Pdf.polygon(p, [[x2 + 6, y_], [x2 + 4.5, y_ - 0.7], [x2 + 4.5, y_ + 0.7]], { fill: true });
        Pdf.text(p, x2 + 8, y_ - 0.8, 2, tg, { bold: true });
      }
    };
    const dV = (x_: number, y1: number, y2: number, str: string) => {
      Pdf.line(p, x_, y1, x_, y2, { w: 0.15 });
      Pdf.line(p, x_ - 0.7, y1 + 0.7, x_ + 0.7, y1 - 0.7, { w: 0.2 });
      Pdf.line(p, x_ - 0.7, y2 + 0.7, x_ + 0.7, y2 - 0.7, { w: 0.2 });
      Pdf.text(p, x_ - 6, (y1 + y2) / 2 - 1, 2.1, str);
    };

    // Top witness lines
    Pdf.line(p, ex, ey - 34, ex, ey, { w: 0.1, dash: true });
    Pdf.line(p, ex + ew, ey - 34, ex, ey, { w: 0.1, dash: true });
    Pdf.line(p, ex + 4, ey - 29, ex + 4, ey, { w: 0.1, dash: true });
    Pdf.line(p, ex + ew - 4, ey - 29, ex + ew - 4, ey, { w: 0.1, dash: true });
    Pdf.line(p, ex + 19, ey - 19, ex + 19, ey, { w: 0.1, dash: true });
    Pdf.line(p, ex + ew - 19, ey - 19, ex + ew - 19, ey, { w: 0.1, dash: true });
    Pdf.line(p, ex + 2, ey - 14, ex + 2, ey, { w: 0.1, dash: true });
    Pdf.line(p, ex + ew - 2, ey - 14, ex + ew - 2, ey, { w: 0.1, dash: true });

    dH(ex, ex + ew, ey - 32, String(L), "LENGTH");
    dH(ex, ex + ew, ey - 27, String(clearBay), "GEOMETRY");
    dH(ex, ex + ew, ey - 22, String(clearBay), "RECESS");
    dH(ex + 19, ex + ew - 19, ey - 17, String(insertSpan), "N1/N4");
    dH(ex, ex + ew, ey - 12, String(ductSpan), "N2");
    dH(ex + 4, ex + ew - 4, ey - 7, String(corbelLength), "CORBEL");

    // Left witness lines & dimensions
    Pdf.line(p, ex - 30, ey, ex, ey, { w: 0.1, dash: true });
    Pdf.line(p, ex - 23, ey + 21, ex, ey + 21, { w: 0.1, dash: true });
    Pdf.line(p, ex - 23, ey + 77, ex, ey + 77, { w: 0.1, dash: true });
    Pdf.line(p, ex - 30, ey + eh, ex, ey + eh, { w: 0.1, dash: true });
    [8.4, 18.8, 29.2, 39.6, 50, 60.4, 70.8, 80.3, 91.5, 96.5].forEach(st => Pdf.line(p, ex - 16, ey + st, ex, ey + st, { w: 0.1, dash: true }));

    // Tier 1: Overall height
    dV(ex - 28, ey, ey + eh, String(H));
    // Tier 2: Segments
    dV(ex - 21, ey, ey + 21, String(corbelDrop)); dV(ex - 21, ey + 21, ey + 77, String(midH)); dV(ex - 21, ey + 77, ey + eh, String(toeH));
    // Tier 3: Parallel spacing chain (300, 400x5)
    Pdf.line(p, ex - 16, ey + 8.4, ex - 16, ey + 91.5, { w: 0.15 });
    [8.4, 18.8, 31.8, 44.8, 57.8, 70.8, 83.8, 91.5].forEach(st => {
      Pdf.line(p, ex - 16.7, ey + st + 0.7, ex - 15.3, ey + st - 0.7, { w: 0.2 });
    });
    Pdf.text(p, ex - 15, ey + 14, 1.4, "300");
    [25, 38, 51, 64, 77].forEach(py => Pdf.text(p, ex - 15, ey + py, 1.4, "400"));
    // Tier 4: PT Duct spacing
    [8.4, 18.8, 29.2, 39.6, 50, 60.4, 70.8, 80.3, 91.5, 96.5].forEach(st => Pdf.line(p, ex - 11, ey + st, ex - 9, ey + st, { w: 0.15 }));
    Pdf.text(p, ex - 10, ey + 4.5, 1.6, "264");
    Pdf.text(p, ex - 10, ey + 14, 1.6, "325"); Pdf.text(p, ex - 10, ey + 24, 1.6, "325"); Pdf.text(p, ex - 10, ey + 34.5, 1.6, "325");
    Pdf.text(p, ex - 10, ey + 45, 1.6, "325"); Pdf.text(p, ex - 10, ey + 55, 1.6, "325"); Pdf.text(p, ex - 10, ey + 65.5, 1.6, "325");
    Pdf.text(p, ex - 10, ey + 75, 1.6, "296"); Pdf.text(p, ex - 10, ey + 86, 1.6, "60"); Pdf.text(p, ex - 10, ey + 94, 1.6, "35");
    [18.8, 29.2, 39.6, 50, 60.4, 70.8, 80.3].forEach(py => Pdf.text(p, ex - 6, ey + py, 1.4, "75"));

    // Bottom Dowels witness lines & dimensions
    [0, 4, 5.6, 29.1, 30.7, 54.2, 55.8, 79.3, 80.9, 84, ew].forEach(wx => Pdf.line(p, ex + wx, ey + eh, ex + wx, ey + eh + 20, { w: 0.1, dash: true }));
    dH(ex, ex + ew, ey + eh + 18, `T${dowelDia}@${dowelSpacing} C/C`, "N5");
    Pdf.text(p, ex + 2, ey + eh + 20.5, 1.6, "125"); Pdf.text(p, ex + 5, ey + eh + 20.5, 1.4, "50");
    Pdf.text(p, ex + 17, ey + eh + 20.5, 1.6, "733"); Pdf.text(p, ex + 29, ey + eh + 20.5, 1.4, "50");
    Pdf.text(p, ex + 44, ey + eh + 20.5, 1.6, "733"); Pdf.text(p, ex + 59, ey + eh + 20.5, 1.4, "50");
    Pdf.text(p, ex + 71, ey + eh + 20.5, 1.6, "733"); Pdf.text(p, ex + 83, ey + eh + 20.5, 1.4, "50"); Pdf.text(p, ex + 86, ey + eh + 20.5, 1.6, "125");
    dV(ex - 6, ey + eh, ey + eh + 16.5, String(dowelProj));
    Pdf.text(p, ex - 11, ey + eh + 10, 1.6, "105"); Pdf.text(p, ex - 16, ey + eh + 10, 1.6, "485");
    Pdf.text(p, ex + 65, ey + eh + 24, 2.2, `T${dowelDia}-U BAR`, { bold: true }); Pdf.text(p, ex + 65, ey + eh + 27, 2.2, "N5", { bold: true });

    // Section cut symbols & Detail callout on Elevation
    // Cut 1: Arrow pointing right
    Pdf.circle(p, ex + ew - 8, ey - 4, 3, { stroke: true, w: 0.3 });
    Pdf.text(p, ex + ew - 9, ey - 5.2, 2.8, "1", { bold: true });
    Pdf.polygon(p, [[ex + ew - 1, ey - 4], [ex + ew - 4, ey - 6], [ex + ew - 4, ey - 2]], { fill: true });
    // Cut 2: Arrow pointing down
    Pdf.circle(p, ex + 15, ey + eh + 8, 3, { stroke: true, w: 0.3 });
    Pdf.text(p, ex + 14, ey + eh + 6.8, 2.8, "2", { bold: true });
    Pdf.polygon(p, [[ex + 15, ey + eh + 14], [ex + 13, ey + eh + 11], [ex + 17, ey + eh + 11]], { fill: true });
    // Detail 3
    Pdf.circle(p, ex + 8, ey + 2, 2.8, { stroke: true, w: 0.15, dash: true });
    Pdf.text(p, ex + 16, ey - 1, 1.8, "3", { bold: true });
    Pdf.text(p, ex + 14, ey + 2, 1.4, `${s.number}`);

    // View A Title
    Pdf.circle(p, ex + 34, ey + eh + 28, 3.2, { stroke: true, w: 0.3 });
    Pdf.text(p, ex + 33, ey + eh + 26.8, 3, "A", { bold: true });
    Pdf.text(p, ex + 41, ey + eh + 26, 2.6, "ELEVATION", { bold: true });
    Pdf.line(p, ex + 40, ey + eh + 28, ex + 66, ey + eh + 28, { w: 0.2 });
    Pdf.text(p, ex + 41, ey + eh + 30.5, 2, "1 : 30");

    // 5. View 1: SECTION (1:30)
    Pdf.rect(p, sx1 + 5.8, sy1, 4.2, eh, { stroke: true, w: 0.45 });
    // Stepped corbel notch (50 x 150)
    Pdf.rect(p, sx1 + 3.8, sy1, 2, 5, { stroke: true, w: 0.35 });
    Pdf.rect(p, sx1, sy1 + 5, 5.8, 1.7, { stroke: true, w: 0.45 });
    // Orientation triangle pointing right
    Pdf.polygon(p, [[sx1 + 4, sy1 + eh / 2], [sx1 + 1, sy1 + eh / 2 - 2], [sx1 + 1, sy1 + eh / 2 + 2]], { fill: true });
    // Starter dowel with 90 deg foot hook
    Pdf.line(p, sx1 + 7.2, sy1 + eh, sx1 + 7.2, sy1 + eh + 16.5, { w: 0.35 });
    Pdf.line(p, sx1 + 7.2, sy1 + eh + 16.5, sx1 + 13.5, sy1 + eh + 16.5, { w: 0.35 });
    Pdf.text(p, sx1 + 15, sy1 + eh + 17, 1.8, "N5", { bold: true });
    dH(sx1, sx1 + 10, sy1 - 22, String(th), "LENGTH");
    dH(sx1, sx1 + 10, sy1 - 17, String(th), "RECESS");
    dH(sx1, sx1 + 10, sy1 - 12, "63 63", "N1/N4");
    dH(sx1, sx1 + 10, sy1 - 7, `${corbelW} ${th}`, "CORBEL");
    dV(sx1 - 10, sy1, sy1 + eh, String(H));
    dV(sx1 - 4, sy1, sy1 + 21, String(corbelDrop)); dV(sx1 - 4, sy1 + 21, sy1 + 77, String(midH)); dV(sx1 - 4, sy1 + 77, sy1 + eh, String(toeH));
    Pdf.text(p, sx1 + 16, sy1 + 48, 1.8, String(H - 115)); Pdf.text(p, sx1 + 16, sy1 + 106, 1.8, String(dowelProj));
    Pdf.text(p, sx1 - 2, sy1 + 3.5, 1.4, "50"); Pdf.text(p, sx1 - 2, sy1 + 6, 1.4, "150"); Pdf.text(p, sx1 - 4, sy1 + 5, 1.4, String(corbelH));
    Pdf.text(p, sx1 + 10.6, sy1 + eh + 19, 1.4, "55"); Pdf.text(p, sx1 + 8, sy1 + eh + 22, 1.4, "35 35");
    Pdf.circle(p, sx1 + 4, sy1 + eh + 28, 3.2, { stroke: true, w: 0.3 });
    Pdf.text(p, sx1 + 3, sy1 + eh + 26.8, 3, "1", { bold: true });
    Pdf.text(p, sx1 + 11, sy1 + eh + 26, 2.6, "SECTION", { bold: true });
    Pdf.line(p, sx1 + 10, sy1 + eh + 28, sx1 + 32, sy1 + eh + 28, { w: 0.2 });
    Pdf.text(p, sx1 + 11, sy1 + eh + 30.5, 2, "1 : 30");

    // 6. View 2: SECTION (1:30)
    Pdf.rect(p, px, py, ew, 4.2, { stroke: true, w: 0.45 });
    Pdf.rect(p, px, py + 4.2, 4.2, 7, { stroke: true, w: 0.45 });
    Pdf.rect(p, px + ew - 4.2, py + 4.2, 4.2, 7, { stroke: true, w: 0.45 });
    Pdf.circle(p, px + 2.1, py + 8.5, 0.7, { fill: true });
    Pdf.circle(p, px + ew - 2.1, py + 8.5, 0.7, { fill: true });
    // Orientation triangle pointing up
    Pdf.polygon(p, [[px + ew / 2, py + 1], [px + ew / 2 - 2, py + 3.5], [px + ew / 2 + 2, py + 3.5]], { fill: true });
    dH(px, px + ew, py - 18, String(L), "LENGTH");
    dH(px, px + ew, py - 13, String(clearBay), "GEOMETRY");
    Pdf.text(p, px + 2, py - 15.5, 1.8, String(endReturn)); Pdf.text(p, px + ew - 3, py - 15.5, 1.8, String(endReturn));
    dH(px, px + ew, py - 8, String(ductSpan), "N2");
    Pdf.text(p, px + 1.5, py - 10.5, 1.5, "63"); Pdf.text(p, px + ew - 3.5, py - 10.5, 1.5, "63");
    dH(px + 4, px + ew - 4, py - 3, String(corbelLength), "CORBEL");
    Pdf.text(p, px + 2, py - 5.5, 1.8, String(endReturn)); Pdf.text(p, px + ew - 3, py - 5.5, 1.8, String(endReturn));
    Pdf.text(p, px - 16, py + 18, 1.8, "K -(2)-T20", { bold: true });
    Pdf.text(p, px + 6, py + 12, 1.5, "220"); Pdf.text(p, px + ew - 8, py + 12, 1.5, "220");
    Pdf.text(p, px + 12, py + 16, 1.5, String(Math.round((L - 760) / 2))); Pdf.text(p, px + ew - 14, py + 16, 1.5, String(Math.round((L - 760) / 2)));
    Pdf.text(p, px - 8, py + 1, 1.4, String(th)); Pdf.text(p, px - 8, py + 3, 1.4, String(th)); Pdf.text(p, px - 8, py + 6, 1.4, "275"); Pdf.text(p, px - 8, py + 9, 1.4, "150"); Pdf.text(p, px - 8, py + 12, 1.4, String(corbelW));
    // Detail Callout 3 on Section 2 Notch
    Pdf.circle(p, px + ew - 2, py + 5, 2.5, { stroke: true, w: 0.15, dash: true });
    Pdf.text(p, px + ew + 5, py + 4, 1.8, "3", { bold: true });
    Pdf.text(p, px + ew + 3, py + 7, 1.4, `${s.number}`);
    Pdf.circle(p, px + 26, py + 26, 3.2, { stroke: true, w: 0.3 });
    Pdf.text(p, px + 25, py + 24.8, 3, "2", { bold: true });
    Pdf.text(p, px + 33, py + 24, 2.6, "SECTION", { bold: true });
    Pdf.line(p, px + 32, py + 26, px + 54, py + 26, { w: 0.2 });
    Pdf.text(p, px + 33, py + 28.5, 2, "1 : 30");

    // 7. View 3: NOTCH DETAIL (1:10)
    Pdf.polygon(p, [
      [nx - 8, ny - 8],
      [nx + 6, ny - 8],
      [nx + 6, ny - 1],
      [nx + 10, ny - 1],
      [nx + 10, ny + 10],
      [nx - 8, ny + 10]
    ], { stroke: true, w: 0.45 });
    dH(nx - 4, nx + 4, ny - 10, "50 50");
    Pdf.line(p, nx + 13, ny - 1, nx + 13, ny + 10, { w: 0.15 }); Pdf.text(p, nx + 15, ny + 5, 1.8, "10");
    Pdf.circle(p, nx - 14, ny + 18, 3.2, { stroke: true, w: 0.3 });
    Pdf.text(p, nx - 15, ny + 16.8, 3, "3", { bold: true });
    Pdf.text(p, nx - 8, ny + 16, 2.4, "NOTCH DETAIL", { bold: true });
    Pdf.line(p, nx - 8, ny + 18, nx + 20, ny + 18, { w: 0.2 });
    Pdf.text(p, nx - 8, ny + 20.5, 2, "1 : 10");

    // 8. View 4: 3D VIEW
    Pdf.line(p, ix, iy + 15, ix + 36, iy - 6, { w: 0.45 });
    Pdf.line(p, ix + 36, iy - 6, ix + 42, iy - 3, { w: 0.45 });
    Pdf.line(p, ix + 42, iy - 3, ix + 6, iy + 18, { w: 0.45 });
    Pdf.line(p, ix + 6, iy + 18, ix, iy + 15, { w: 0.45 });
    Pdf.line(p, ix, iy + 15, ix, iy + 65, { w: 0.45 });
    Pdf.line(p, ix + 36, iy - 6, ix + 36, iy + 44, { w: 0.45 });
    Pdf.line(p, ix, iy + 65, ix + 36, iy + 44, { w: 0.45 });
    Pdf.line(p, ix + 42, iy - 3, ix + 42, iy + 47, { w: 0.45 });
    Pdf.line(p, ix + 36, iy + 44, ix + 42, iy + 47, { w: 0.45 });
    Pdf.line(p, ix, iy + 18, ix + 36, iy - 3, { w: 0.35 });
    [26, 32, 38, 44, 50, 56, 62].forEach(dy => Pdf.rect(p, ix, iy + dy, 2, 2.5, { fill: true, rgb: [0.2, 0.2, 0.2] }));
    for (let d = 0; d < 18; d++) {
      const sx_ = ix + d * 2, sy_ = iy + 65 - (d * 21) / 18;
      Pdf.line(p, sx_, sy_, sx_ + 8, sy_ + 7, { w: 0.35 });
    }
    Pdf.circle(p, ix + 12, iy + 74, 3.2, { stroke: true, w: 0.3 });
    Pdf.text(p, ix + 11, iy + 72.8, 3, "4", { bold: true });
    Pdf.text(p, ix + 18, iy + 72.8, 2.6, "3D VIEW", { bold: true });
  };

  return { L: L_lines, T, customRender };
}

function sheetGeometry(s: Sheet, t: TitleBlock, r: Run, index: number, count: number, revisions: Revision[]) {
  const isPrecastWallMould = !s.gen && s.kind === "M" && (s.element?.toUpperCase().startsWith("PW-") || s.number?.toUpperCase().startsWith("PW-") || s.number.endsWith("(M)"));
  // Long tanks (> 4 m panel, centre column: 45 / 50 KL family) keep the 45 KL-fitted wall generator; everything else is generated by tank-pt-sheets.ts
  const columnWall = !!s.gen && (s.gen.piece === "LONG" || s.gen.piece === "SHORT") && !isTypical25Family(r);
  const customWall = columnWall || (!s.gen && (s.kind === "M" || s.kind === "R") && /^PW-0[1-4]$/.test((s.element ?? "").toUpperCase()) && isCustomizedTank(r.inputs as any));
  if (isPrecastWallMould && !customWall) {
    return pw01MouldGeometry(s, t, r, index, count, revisions);
  }

  const L: Line[] = [], T: Text[] = [];
  const line = (x1: number, y1: number, x2: number, y2: number, layer = "SHEET") => L.push([x1, y1, x2, y2, layer]);
  const rect = (x: number, y: number, w: number, h: number, layer = "SHEET") => { line(x, y, x + w, y, layer); line(x + w, y, x + w, y + h, layer); line(x + w, y + h, x, y + h, layer); line(x, y + h, x, y, layer); };
  const text = (x: number, y: number, h: number, str: string, layer = "TEXT") => T.push([x, y, h, str, layer]);
  const x0 = M, y0 = M, W = A3.w - 2 * M, H = A3.h - 2 * M, sx = x0 + W - STRIP;
  rect(0, 0, A3.w, A3.h); rect(x0, y0, W, H); line(sx, y0, sx, y0 + H);

  // Title strip
  let y = y0 + 4;
  const head = (label: string) => { text(sx + 2, y, 2.2, label); y += 4.5; };
  const wrapAt = (str: string, h: number) => { const max = Math.floor((STRIP - 7) / (h * 0.5)); const out: string[] = []; for (const para of str.split("\n")) { let cur = ""; for (const w of para.split(" ")) { if ((cur + " " + w).trim().length > max && cur) { out.push(cur); cur = "   " + w; } else cur = (cur ? cur + " " : "") + w; } out.push(cur); } return out; };
  const body = (str: string, h = 2) => { for (const l of wrapAt(str, h)) { text(sx + 4, y, h, l); y += h + 1.4; } };
  const rule = () => { y += 1.5; line(sx, y, sx + STRIP, y); y += 3; };
  head("PROJECT -:"); body(t.project); rule();
  head("GENERAL NOTES:"); generalNotes(r).forEach((n, k) => body(`${k + 1}. ${n}`, 1.8)); rule();
  y = Math.max(y, y0 + 118);
  head("CONTRACTOR -:"); body(t.contractor, 2.2); body(t.contractorAddress, 1.8); rule();
  head("STRUCTURAL CONSULTANT -:"); body(t.consultant, 2.2); body(t.consultantAddress, 1.8); rule();
  const revTop = y0 + H - 62;
  const cols = [0, 8, 24, 58, 70, STRIP];
  [...revisions].reverse().slice(0, 6).forEach((v, k) => { const ry = revTop - 5 * (k + 1); [v.rev, v.date, v.description, v.chkd, v.appd].forEach((c, i) => text(sx + cols[i]! + 1, ry + 1.2, 1.8, c)); line(sx, ry, sx + STRIP, ry); });
  line(sx, revTop, sx + STRIP, revTop); ["Rev", "Date", "Description", "Chkd", "Appd."].forEach((c, i) => text(sx + cols[i]! + 1, revTop + 1.4, 1.8, c));
  line(sx, revTop + 5, sx + STRIP, revTop + 5); text(sx + 22, revTop + 7, 2.2, "REVISION SCHEDULE"); line(sx, revTop + 12, sx + STRIP, revTop + 12);
  text(sx + 2, revTop + 15, 2.2, "DRAWING TITLE -:"); text(sx + 4, revTop + 20, 2.6, s.title); line(sx, revTop + 26, sx + STRIP, revTop + 26);
  const scale = s.kind === "S" ? "" : customWall || s.gen ? "As indicated" : `1 : ${viewScale(s, r)}`;
  const grid: [string, string][] = [[`JOB NO : ${t.job}`, `DRAWN BY:- ${t.drawn}`], [`ELEMENT NO : ${s.element ?? ""}`, `SHEET SIZE:- ${t.sheetSize}`], [`SHEET NO : ${s.number}`, `REV.NO:- ${t.rev}`], [`SCALE : ${scale || "—"}`, `LEVEL : ${t.level}`]];
  grid.forEach(([a, b], k) => { const gy = revTop + 26 + k * 6.5; text(sx + 1.5, gy + 2, 1.8, a); text(sx + 46, gy + 2, 1.8, b); line(sx, gy + 6.5, sx + STRIP, gy + 6.5); });
  line(sx + 44, revTop + 26, sx + 44, revTop + 52);
  text(sx + 2, y0 + H - 4, 1.6, `Sheet ${index + 1} of ${count}${r.stamp ? ` · ${r.stamp}` : ""}`);
  if (r.stamp) { rect(sx - 70, y0 + 4, 64, 9, "STAMP"); text(sx - 67, y0 + 6.5, 4, r.stamp, "STAMP"); }

  const cx = x0 + 5, cw = sx - x0 - 10;
  if (s.gen?.piece === "BIG") drawPtSheet("BIG", s.gen.mark, s.typical ?? [], r, line, text, "M");
  else if (s.kind === "S") schedule(s, cx, y0 + 6, cw, line, text);
  else if (s.gen && !columnWall) drawPtSheet(s.gen.piece, s.gen.mark, s.typical ?? [], r, line, text, s.kind === "GA" ? "GA" : s.kind === "R" ? "R" : "M");
  else if (customWall) {
    const mark = s.element!.toUpperCase();
    const sp = wallSpec(mark, Number(r.inputs["length"]), Number(r.inputs["width"]), Number(r.inputs["height"]), wallOpeningsFor(r, mark));
    (s.kind === "M" ? wallMould : wallReinf)(sp, line, text);
  }
  else views(s, r, cx, y0 + 18, cw, s.kind === "R" ? 150 : s.kind === "M" ? 140 : 185, line, text);
  if (s.kind === "M" && !customWall && !s.gen) mouldTables(s, cx, y0 + 172, line, text);
  if (s.kind === "R" && !customWall && !s.gen) reinfTable(s, cx, y0 + 170, cw, line, text);
  return { L, T };
}

export const sheetPrimitives = sheetGeometry;

/** Openings the customer drew on a tank wall (configurator opening editor), as stored in the run. */
export function wallOpeningsFor(r: Run, mark: string): any[] {
  const fromRun = (r as any)?.holesByGroup?.[mark];
  if (Array.isArray(fromRun) && fromRun.length) return fromRun;
  try {
    const raw = (r.inputs as any)?.tankHolesConfig;
    const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
    const v = parsed?.[mark];
    return Array.isArray(v) ? v : Array.isArray(v?.holes) ? v.holes : [];
  } catch { return []; }
}


export const viewScale = (s: Sheet, r?: Run) => { const ext = Math.max(...sheetViews(s, r).map(v => { const f = bounds(project(v.boxes, VIEWS[v.view])); return Math.max(f.w * 1.3, f.h * 1.55); })); return pickScale(ext, s.kind === "R" ? 75 : 85); };

function views(s: Sheet, r: Run, x: number, y: number, w: number, h: number, line: (a: number, b: number, c: number, d: number, l?: string) => void, text: (x: number, y: number, h: number, s: string) => void) {
  const specs = sheetViews(s, r), n = viewScale(s, r), slot = w / specs.length;
  specs.forEach(({ view, label, boxes, rods, grids, tags, rows }, k) => {
    const chain = view !== "ISO";
    const polys = project(boxes, VIEWS[view]), f = bounds(polys);
    const ox = x + k * slot + (slot - f.w / n) / 2 - f.x / n, oy = y + (h - 34 - f.h / n) / 2 - f.y / n;
    const X = (v: number) => ox + v / n, Y = (v: number) => oy + v / n;
    for (const segs of visibleEdges(polys)) for (const [a, e] of segs) line(X(a[0]), Y(a[1]), X(e[0]), Y(e[1]), "CONCRETE");
    for (const { rod, pts } of projectRods(rods, VIEWS[view])) for (let i = 1; i < pts.length; i++) line(X(pts[i - 1]![0]), Y(pts[i - 1]![1]), X(pts[i]![0]), Y(pts[i]![1]), `REBAR-${rodSet(rod).split(" ")[0]!.toUpperCase()}`);
    // Dimensions: chain row (element sheets) and overall row, below and left of the view.
    const bottom = Y(f.y + f.h), left = X(f.x);
    const row = (stops: number[], yy: number) => { line(X(stops[0]!), yy, X(stops[stops.length - 1]!), yy, "DIMS"); stops.forEach(v => line(X(v) - 0.8, yy + 0.8, X(v) + 0.8, yy - 0.8, "DIMS")); stops.slice(1).forEach((v, i) => text((X(v) + X(stops[i]!)) / 2 - 2.5, yy - 3.2, 1.8, String(Math.round(v - stops[i]!)))); };
    const col = (stops: number[], xx: number) => { line(xx, Y(stops[0]!), xx, Y(stops[stops.length - 1]!), "DIMS"); stops.forEach(v => line(xx - 0.8, Y(v) + 0.8, xx + 0.8, Y(v) - 0.8, "DIMS")); stops.slice(1).forEach((v, i) => text(xx - 7, (Y(v) + Y(stops[i]!)) / 2 - 1, 1.8, String(Math.round(v - stops[i]!)))); };
    const cx = chain ? chainStops(polys, 0) : [], cy = chain ? chainStops(polys, 1, rows) : [];
    for (const g of grids) {
      const [a0, a1] = g.axis === 0 ? [f.y - 400 * 0 - f.h * 0.12, f.y + f.h * 1.05] : [f.x - f.w * 0.05, f.x + f.w * 1.12];
      for (let v = a0; v < a1; v += 260) { const e = Math.min(v + 180, a1); if (g.axis === 0) line(X(g.at), Y(v), X(g.at), Y(e), "GRID"); else line(X(v), Y(g.at), X(e), Y(g.at), "GRID"); }
      const [bx, by] = g.axis === 0 ? [X(g.at), Y(a0) - 3] : [X(a1) + 3, Y(g.at)];
      for (let i = 0; i < 16; i++) { const t0 = (i / 16) * 2 * Math.PI, t1 = ((i + 1) / 16) * 2 * Math.PI; line(bx + 2.8 * Math.cos(t0), by + 2.8 * Math.sin(t0), bx + 2.8 * Math.cos(t1), by + 2.8 * Math.sin(t1), "GRID"); }
      text(bx - 0.9, by - 1.1, 2.2, g.label);
    }
    for (const t of tags) text(X(t.x) - 3, Y(t.y) - 1, 1.8, t.text);
    if (cx.length > 2) row(cx, bottom + 5);
    row([f.x, f.x + f.w], bottom + (cx.length > 2 ? 11 : 5));
    if (cy.length > 2) col(cy, left - 4);
    col([f.y, f.y + f.h], left - (cy.length > 2 ? 11 : 4));
    const bx = x + k * slot + slot / 2 - 12, by = y + h - 14;
    text(bx - 6, by, 3, String(k + 1)); line(bx - 8, by + 4, bx + 30, by + 4); text(bx, by, 2.6, label); text(bx, by + 5.5, 2, `1 : ${n}`);
  });
}

/** Insert, weight and typical schedules under the mould views (as on PW-01(M)). */
function mouldTables(s: Sheet, x: number, y: number, line: (a: number, b: number, c: number, d: number, l?: string) => void, text: (x: number, y: number, h: number, s: string) => void) {
  const table = (x0: number, title: string, heads: string[], widths: number[], rows: string[][]) => {
    const tw = widths.reduce((a, b) => a + b, 0); text(x0 + 2, y, 2.2, title);
    let yy = y + 5; line(x0, yy, x0 + tw, yy);
    [heads, ...rows].forEach(r => { let cx = x0; r.forEach((c, i) => { text(cx + 1.2, yy + 1.2, 1.8, c); cx += widths[i]!; }); yy += 5; line(x0, yy, x0 + tw, yy); });
    let cx = x0; for (const wd of [0, ...widths]) { cx += wd; line(cx, y + 5, cx, yy); }
  };
  const el = s.element ?? "";
  table(x, `Insert Schedule For ${el}`, ["Ref,No", "Type", "Count"], [14, 40, 14], (s.inserts ?? []).map(([a, b, c]) => [a, b, String(c)]));
  table(x + 78, `Weight Schedule For ${el}`, ["Dwg,No", "Volume", "Weight"], [18, 20, 22], [[el, `${(s.volume ?? 0).toFixed(2)} m3`, `${((s.volume ?? 0) * 2500).toFixed(2)} kg`]]);
  table(x + 148, `Typical Schedule For ${el}`, ["Dwg,No", "Mark", "Count"], [18, 18, 14], [...(s.typical ?? [el]).map(m => [el, m, "1"]), ["", "", String((s.typical ?? [el]).length)]]);
}

/** Reinforcement placement schedule under the rebar views (as on PW-01(R)). */
function reinfTable(s: Sheet, x: number, y: number, w: number, line: (a: number, b: number, c: number, d: number, l?: string) => void, text: (x: number, y: number, h: number, s: string) => void) {
  const el = s.element ?? "";
  text(x + 2, y, 2.2, `Reinforcement Schedule For ${el} (Cover: 40mm Outer / 25mm Inner · Fe500D)`);
  const cols = [18, 14, 24, 22, 16, 95];
  const tw = cols.reduce((a, b) => a + b, 0);
  let yy = y + 5;
  line(x, yy, x + tw, yy);
  const heads = ["Mark", "Dia", "Shape", "Length", "Count", "Placement Zone"];
  let cx = x;
  heads.forEach((hd, i) => { text(cx + 1.2, yy + 1.4, 1.8, hd); cx += cols[i]!; });
  yy += 4.5;
  line(x, yy, x + tw, yy);

  s.bars.forEach(b => {
    const zone = b.shape === "Shape 10" ? "Step Corbel Cranked Bar" :
      b.shape === "Shape 1" ? "PT Anchor Pocket Trimmer" :
      b.shape === "Shape 12" ? "Manhole Corner 60 deg Bent-Up" :
      b.shape === "M_T1" ? "Top Corbel Closed Link (135 deg)" :
      b.shape === "M_T2" ? "Manhole Trimmer Closed Link" :
      b.shape === "M_17A" ? "Vertical Starter Dowel into Base" :
      b.shape === "M_17" ? "Top Rim / Panel Edge U-Bar" :
      "Main Wall / Slab Reinforcement";
    const row = [b.mark, `T${b.dia}`, b.shape, `${b.length} mm`, String(b.count), zone];
    cx = x;
    row.forEach((c, i) => { text(cx + 1.2, yy + 1.2, 1.7, c); cx += cols[i]!; });
    yy += 4.2;
    line(x, yy, x + tw, yy);
  });

  cx = x;
  for (const wd of [0, ...cols]) { cx += wd; line(cx, y + 5, cx, yy); }
}

function schedule(s: Sheet, x: number, y: number, w: number, line: (a: number, b: number, c: number, d: number, l?: string) => void, text: (x: number, y: number, h: number, s: string) => void) {
  const el = s.element ?? "";
  // Summary schedule (top) and shape legend (right), rebar schedule (bottom) — as on PW-01(S)
  const sum = summaryRows(s.bars), sw = 90, sxL = x + w - 70 - sw - 8;
  text(sxL + 20, y + 2, 2.6, `Summary schedule for ${el}`);
  const sCols = [0, 25, 60, sw];
  const shead = ["Bar Diameter", "Total Bar Length", "Weight"];
  let yy = y + 8; line(sxL, yy, sxL + sw, yy); shead.forEach((c, i) => text(sxL + sCols[i]! + 1.5, yy + 1.4, 1.8, c)); yy += 5; line(sxL, yy, sxL + sw, yy);
  sum.forEach(rw => { [`${rw.dia} mm`, `${Math.round(rw.total)} mm`, `${rw.weight.toFixed(2)} kg`].forEach((c, i) => text(sxL + sCols[i]! + 1.5, yy + 1.2, 1.8, c)); yy += 5; line(sxL, yy, sxL + sw, yy); });
  text(sxL + sCols[1]! + 1.5, yy + 1.2, 1.8, `${Math.round(sum.reduce((a, b) => a + b.total, 0))} mm`); text(sxL + sCols[2]! + 1.5, yy + 1.2, 1.8, `${sum.reduce((a, b) => a + b.weight, 0).toFixed(2)} kg`);
  for (const cx of sCols) line(sxL + cx, y + 8, sxL + cx, yy);

  const lx = x + w - 70, used = shapesUsed(s.bars);
  line(lx, y, lx + 70, y); text(lx + 2, y + 1.5, 2, "Rebar Shape"); text(lx + 36, y + 1.5, 2, "Shape Image"); line(lx, y + 6, lx + 70, y + 6);
  used.forEach((code, k) => {
    const cy = y + 6 + k * 26, sk = SHAPES[code].sketch, sc = 0.32, ox = lx + 32, oy = cy + 4;
    text(lx + 2, cy + 11, 2, code);
    for (let i = 1; i < sk.pts.length; i++) line(ox + sk.pts[i - 1]![0] * sc, oy + sk.pts[i - 1]![1] * sc, ox + sk.pts[i]![0] * sc, oy + sk.pts[i]![1] * sc, "REBAR");
    if (sk.hook) for (let i = 0; i + 1 < sk.hook.length; i += 2) line(ox + sk.hook[i]![0] * sc, oy + sk.hook[i]![1] * sc, ox + sk.hook[i + 1]![0] * sc, oy + sk.hook[i + 1]![1] * sc, "REBAR");
    for (const [d, px, py] of sk.labels) if (SHAPES[code].dims.includes(d)) text(ox + px * sc - 0.8, oy + py * sc - 1, 1.6, d);
    line(lx, cy + 26, lx + 70, cy + 26);
  });
  line(lx, y, lx, y + 6 + used.length * 26); line(lx + 30, y, lx + 30, y + 6 + used.length * 26); line(lx + 70, y, lx + 70, y + 6 + used.length * 26);

  const rows = scheduleRows(s.bars), widths = [16, 14, 22, 14, 14, 14, 14, 14, 18, 22, 15, 16], tw = widths.reduce((a, b) => a + b, 0);
  const heads = ["Mark", "Bar Dia", "Shape", "A", "B", "C", "D", "E", "Bar Length", "Total Length", "Quantity", "weight"];
  const top = Math.max(yy + 14, y + 90), ry0 = top + 8;
  text(x + tw / 2 - 20, top + 2, 2.6, `Rebar schedule for ${el}`); line(x, ry0, x + tw, ry0);
  let cx = x; heads.forEach((hd, i) => { text(cx + 1.2, ry0 + 1.4, 1.8, hd); cx += widths[i]!; });
  let ry = ry0 + 5; line(x, ry, x + tw, ry);
  rows.forEach(rw => {
    const cells = [rw.mark, `${rw.dia} mm`, rw.shape, ...rw.dims.map(d => `${d} mm`), `${rw.length} mm`, `${Math.round(rw.total)} mm`, String(rw.qty), `${rw.weight.toFixed(2)} kg`];
    cx = x; cells.forEach((c, i) => { text(cx + 1.2, ry + 1.2, 1.7, c); cx += widths[i]!; }); ry += 4.6; line(x, ry, x + tw, ry);
  });
  const totalW = rows.reduce((a, b) => a + b.weight, 0), totalL = rows.reduce((a, b) => a + b.total, 0), totalQ = rows.reduce((a, b) => a + b.qty, 0);
  cx = x + widths.slice(0, 9).reduce((a, b) => a + b, 0); [`${Math.round(totalL)} mm`, String(totalQ), `${totalW.toFixed(2)} kg`].forEach((c, i) => { text(cx + 1.2, ry + 1.2, 1.8, c); cx += widths[9 + i]!; });
  cx = x; for (const wd of [0, ...widths]) { cx += wd; line(cx, ry0, cx, ry); }
  if (s.copies > 1) text(x, ry + 8, 1.8, `Typical schedule: ${s.copies} no. ${el} per configuration — quantities above are per element.`);
  const derived = derivedScheduleNote(s.bars);
  if (derived) text(x, ry + (s.copies > 1 ? 11 : 8), 1.8, derived);
}

const LAYER_RGB: Record<string, [number, number, number]> = {
  CONCRETE: [0, 0, 0], "FILL-GREY": [0.75, 0.75, 0.75], "FILL-LIGHT": [0.91, 0.91, 0.91], DIMS: [0.35, 0.35, 0.35], GRID: [0.5, 0.5, 0.5], SHEET: [0, 0, 0], TEXT: [0, 0, 0], STAMP: [0.8, 0.45, 0],
  "REBAR-HORIZONTAL": [0.9, 0.45, 0.1], "REBAR-VERTICAL": [0.15, 0.35, 0.85], "REBAR-LINKS": [0.1, 0.6, 0.7], "REBAR-JOINT": [0.2, 0.6, 0.25], "REBAR-EDGE": [0.6, 0.2, 0.7], "REBAR-LIFTING": [0.85, 0.15, 0.1], "REBAR-PT": [0.4, 0.4, 0.45],
};
/** Vector PDF of the sheet set: one A3 landscape page per sheet, same geometry as the DXF. */
export function sheetsPdf(sheets: Sheet[], t: TitleBlock, r: Run, revisions: Revision[]) {
  const pdf = new Pdf();
  sheets.forEach((s, k) => {
    const page = pdf.page(A3.w, A3.h);
    const geom = sheetGeometry(s, t, r, k, sheets.length, revisions) as any;
    if (geom.customRender) {
      geom.customRender(page);
    } else {
      const { L, T } = geom;
      for (const [x1, y1, x2, y2, layer] of L) Pdf.line(page, x1, y1, x2, y2, { w: layer === "CONCRETE" ? 0.35 : layer === "SHEET" ? 0.3 : layer === "CONCRETE-MED" ? 0.22 : layer === "CONCRETE-THIN" ? 0.15 : layer.startsWith("REBAR") ? 0.2 : layer.startsWith("LW-") ? Number(layer.slice(3)) : 0.13, rgb: LAYER_RGB[layer] ?? [0, 0, 0], dash: layer === "GRID" });
      for (const [x, y, h, str, layer] of T) { const [ly, rot] = String(layer).split("@"); Pdf.text(page, x, y, h, str, { rgb: LAYER_RGB[ly!] ?? [0, 0, 0], bold: h >= (s.gen ? 3 : 2.6) && !rot && ly !== "REG", rot: rot ? Number(rot) : undefined }); }
    }
  });
  return pdf.bytes();
}

/** DXF R12 (ENTITIES only) of the given sheets, each an A3 frame laid out left to right. Opens in AutoCAD; Save As DWG there. */
export function sheetsDxf(sheets: Sheet[], t: TitleBlock, r: Run, revisions: Revision[], all: number = sheets.length, startIndex = 0) {
  const out: string[] = [];
  sheets.forEach((s, k) => {
    const { L, T } = sheetGeometry(s, t, r, startIndex + k, all, revisions), dx = k * (A3.w + GAP);
    const X = (x: number) => (x + dx).toFixed(2), Y = (y: number) => (A3.h - y).toFixed(2);
    for (const [x1, y1, x2, y2, layer] of L) out.push("0", "LINE", "8", layer, ...(ACI[layer] ? ["62", ACI[layer]!] : []), "10", X(x1), "20", Y(y1), "30", "0", "11", X(x2), "21", Y(y2), "31", "0");
    for (const [x, y, h, str, layer0] of T) {
      const [layer, rot] = String(layer0).split("@"); // "TEXT@90": rotated text, (x, y) = baseline start
      const clean = str.replace(/[\r\n]+/g, " ").replace(/[Ø∅⌀φ]/g, "%%c").replace(/°/g, "%%d").replace(/±/g, "%%p").replace(/[^\x20-\x7e]/g, c => (c === "×" ? "x" : c === "²" ? "2" : c === "³" ? "3" : c === "—" || c === "–" ? "-" : c === "→" ? "->" : "?"));
      out.push("0", "TEXT", "8", layer!, "10", X(x), "20", Y(rot ? y : y + h), "30", "0", "40", h.toFixed(2), "1", clean, ...(rot ? ["50", rot] : []));
    }
  });
  return ["0", "SECTION", "2", "ENTITIES", ...out, "0", "ENDSEC", "0", "EOF"].join("\n");
}
