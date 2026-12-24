import { asPerM, cageRods, fck, flexure, mesh, meshRods, spaced, verdict, type Bar, type Box, type Check, type Inputs, type ProductModule } from "../engine.ts";
import { shapedBar } from "../shapes.ts";

type In = { cubicles: number; width: number; depth: number; height: number; wallT: number; door: number; window: number; roof: string; plumbing: number; grade: string };

// Component list still to be confirmed by the product owner (scope §4.5, §13 #7) — all rows are placeholders.
const TABLE = [
  { band: "TC-S", upToWidth: 1200, wall: 75, roof: 100, wallBars: "T8@200", roofBars: "T8@150", source: "Placeholder" },
  { band: "TC-M", upToWidth: 1500, wall: 75, roof: 110, wallBars: "T8@150", roofBars: "T10@150", source: "Placeholder" },
  { band: "TC-L", upToWidth: 2000, wall: 100, roof: 125, wallBars: "T8@150", roofBars: "T10@125", source: "Placeholder" },
];
const DOOR_H = 2100, LINTEL = 150, BASE = 150, OVERHANG = 150, WINDOW_H = 450, TRUCK_W = 2500, LD = 50;

export const toilet: ProductModule = {
  key: "toilet", name: "Toilet Components", code: "PTC", status: "To define", defaultName: "PTC-4 Cubicle Block",
  description: "Modular cubicle components including panels, lintels and roof/base slabs.",
  specs: ["Cubicle grid", "Door + vent openings", "Lintels + trimmers", "Per block + fittings"],
  fields: [
    { key: "cubicles", label: "Number of cubicles", min: 1, max: 12 },
    { key: "width", label: "Cubicle width", unit: "mm", min: 900, max: 2000, step: 50 },
    { key: "depth", label: "Cubicle depth", unit: "mm", min: 1200, max: 2500, step: 50 },
    { key: "height", label: "Clear height", unit: "mm", min: 2100, max: 3000, step: 50 },
    { key: "wallT", label: "Wall thickness", unit: "mm", min: 60, max: 125, step: 5 },
    { key: "door", label: "Door width", unit: "mm", min: 600, max: 1000, step: 25 },
    { key: "window", label: "Ventilator width (0 = none)", unit: "mm", min: 0, max: 900, step: 25 },
    { key: "roof", label: "Roof type", options: ["Flat slab", "Sloped slab"] },
    { key: "plumbing", label: "Plumbing openings / cubicle", min: 0, max: 4 },
    { key: "grade", label: "Concrete grade", options: ["M25", "M30"] },
  ],
  defaults: { cubicles: 4, width: 1200, depth: 1500, height: 2400, wallT: 75, door: 750, window: 600, roof: "Flat slab", plumbing: 2, grade: "M30" },
  presets: [
    { name: "2-cubicle site block", inputs: { cubicles: 2 } },
    { name: "4-cubicle community block", inputs: { cubicles: 4 } },
    { name: "Accessible cubicle", inputs: { cubicles: 1, width: 1800, depth: 2000, door: 1000 } },
  ],
  ruleSet: { id: "TC-RS-00", version: 1, status: "Draft", table: TABLE },
  label: i => `${i["cubicles"]} × ${i["width"]} × ${i["depth"]}`,
  compute(raw: Inputs, rows?: Record<string, string | number>[]) {
    const i = raw as unknown as In, table = (rows ?? TABLE) as typeof TABLE;
    const n = i.cubicles, Wc = i.width, Dc = i.depth, H = i.height, t = i.wallT;
    const found = table.find(r => Wc <= r.upToWidth), row = found ?? table[table.length - 1]!;
    const tr = row.roof, WB = mesh(row.wallBars), RB = mesh(row.roofBars);
    const Lb = n * Wc + (n + 1) * t, Db = Dc + 2 * t, bay = Wc + t;
    const slope = i.roof === "Sloped slab" ? 1.1 : 1; // sloped slab: 10% more area, drawn flat

    const boxes: Box[] = [{ group: "Base slab", layer: "concrete", x: 0, y: 0, z: -BASE, w: Lb, d: Db, h: BASE }];
    for (let k = 0; k <= n; k++) boxes.push({ group: k === 0 || k === n ? "End wall" : "Partition panel", item: k, layer: "concrete", x: k * bay, y: t, z: 0, w: t, d: Dc, h: H });
    for (let k = 0; k < n; k++) {
      const x = k * bay, w = bay + (k === n - 1 ? t : 0), d0 = x + t + (Wc - i.door) / 2, d1 = d0 + i.door;
      boxes.push(
        { group: "Back panel", item: k, layer: "concrete", x, y: t + Dc, z: 0, w, d: t, h: H },
        { group: "Front panel", item: k, layer: "concrete", x, y: 0, z: 0, w: d0 - x, d: t, h: H },
        { group: "Front panel", item: k, layer: "concrete", x: d1, y: 0, z: 0, w: x + w - d1, d: t, h: H },
        { group: "Front panel", item: k, layer: "concrete", x: d0, y: 0, z: DOOR_H + LINTEL, w: i.door, d: t, h: H - DOOR_H - LINTEL },
        { group: "Lintel", item: k, layer: "concrete", x: d0, y: 0, z: DOOR_H, w: i.door, d: t, h: LINTEL },
        { group: "Roof slab", item: k, layer: "concrete", x, y: -OVERHANG, z: H, w, d: Db + 2 * OVERHANG, h: tr },
      );
    }
    const rods = boxes.flatMap(b =>
      b.group === "Lintel" ? cageRods(b, 20, { count: 4, dia: 10 }, { dia: 8, s: 150 }, "x")
      : b.group === "Roof slab" ? meshRods(b, 20, [{ along: "y", ...RB }, { along: "x", ...RB }], 1)
      : b.group === "Base slab" ? meshRods(b, 40, [{ along: "x", dia: 8, s: 150 }, { along: "y", dia: 8, s: 150 }], 1)
      : meshRods(b, 20, [{ along: "z", ...WB }, { along: b.w > b.d ? "x" : "y", ...WB }], 1));
    const concrete = boxes.filter(b => b.layer === "concrete").reduce((s, b) => s + (b.w * b.d * b.h * (b.group === "Roof slab" ? slope : 1)) / 1e9, 0) - (n * i.window * WINDOW_H * t) / 1e9;

    const pier = (Wc - i.door) / 2, header = H - DOOR_H - LINTEL, roofD = Db + 2 * OVERHANG;
    const mark = (element: string, m: string, dia: number, count: number, length: number, qty: number): Bar => shapedBar(element, m, dia, "M_00", { B: length }, count, qty);
    const barList: Bar[] = [
      mark("Back panel", "BP1", WB.dia, spaced(H, WB.s, 20), bay - 40, n), mark("Back panel", "BP2", WB.dia, spaced(bay, WB.s, 20), H - 40, n),
      mark("Front panel", "FP1", WB.dia, spaced(bay - i.door, WB.s, 20), H - 40, n), mark("Front panel", "FP2", WB.dia, spaced(header, WB.s, 20), bay - 40, n),
      mark("Front panel", "FP3", WB.dia, 2 * spaced(DOOR_H + LINTEL, WB.s, 20), (bay - i.door) / 2 - 40, n),
      mark("Front panel", "FT1", 10, 4, DOOR_H + LD * 10, n), // opening trimmers, 2 each jamb
      mark("End wall", "EW1", WB.dia, spaced(H, WB.s, 20), Dc - 40, 2), mark("End wall", "EW2", WB.dia, spaced(Dc, WB.s, 20), H - 40, 2),
      ...(n > 1 ? [mark("Partition panel", "PP1", WB.dia, spaced(H, WB.s, 20), Dc - 40, n - 1), mark("Partition panel", "PP2", WB.dia, spaced(Dc, WB.s, 20), H - 40, n - 1)] : []),
      mark("Lintel", "L1", 10, 4, i.door + 2 * 150 - 50, n), shapedBar("Lintel", "L2", 8, "M_T1", { A: 80, B: t - 40, C: LINTEL - 40, D: t - 40, E: LINTEL - 40 }, spaced(i.door, 150, 25), n),
      mark("Roof slab", "RS1", RB.dia, spaced(bay, RB.s, 20), Math.round(roofD * slope) - 40, n), mark("Roof slab", "RS2", RB.dia, spaced(roofD * slope, RB.s, 20), bay - 40, n),
      mark("Base slab", "BS1", 8, spaced(Db, 150, 40), Lb - 80, 1), mark("Base slab", "BS2", 8, spaced(Lb, 150, 40), Db - 80, 1),
    ];

    const f = fck(i.grade), span = (Dc + t) / 1000;
    const w = 25 * (tr / 1000) + 1.5 + 0.75; // self + finishes/waterproofing + roof live load (IS 875-2, no access)
    const Mu = (1.5 * w * span ** 2) / 8, Mr = flexure(asPerM(RB.dia, RB.s), 1000, tr - 20 - RB.dia / 2, f);
    const weights = { "Back panel": bay * t * H, "Front panel": bay * t * H - i.door * t * (DOOR_H + LINTEL), "Cross wall": Dc * t * H, "Roof slab": bay * roofD * tr * slope };
    const [heavyName, heavyVol] = Object.entries(weights).reduce((a, b) => (b[1] > a[1] ? b : a));
    const heavy = (heavyVol * 2.5) / 1e9;
    const checks: Check[] = [
      { name: "Design band", result: verdict(!!found), basis: found ? `${row.band} · cubicle width ≤ ${row.upToWidth}` : "Cubicle width outside table" },
      { name: "Wall thickness vs table", result: t >= row.wall ? "PASS" : "REVIEW", basis: `${t} ≥ ${row.wall} mm` },
      { name: "Roof slab flexure", result: verdict(Mu <= Mr), basis: `Mu ${Mu.toFixed(2)} ≤ Mr ${Mr.toFixed(2)} kN·m/m · span ${span.toFixed(2)} m, ${tr} mm, ${row.roofBars}` },
      { name: "Opening trimmers", result: pier >= 150 ? "PASS" : "FAIL", basis: `Jamb pier ${pier} ≥ 150 mm each side; 2-T10 trimmers per jamb` },
      { name: "Panel handling and lifting", result: verdict(heavy * 1.5 <= 5), basis: `${heavyName} ${heavy.toFixed(2)} t × 1.5 ≤ 5 t` },
      { name: "Transport limits", result: verdict(roofD <= TRUCK_W && Math.max(bay, Dc, H) <= 6000), basis: `Roof slab ${Math.round(roofD)} mm ≤ ${TRUCK_W} mm truck width` },
    ];
    const components = n * 4 + (n + 1) + 1; // back + front + lintel + roof per cubicle, cross walls, base

    return {
      summary: [["Cubicles", `${n}`], ["Block footprint", `${Lb} × ${Db}`]],
      band: { id: row.band, detail: `Wall ${row.wall} · Roof ${tr} mm · ${row.wallBars} / ${row.roofBars}`, source: found ? row.source : "Outside table", approved: false },
      boxes, rods, concrete, bars: barList, checks,
      lots: [["Mould amortisation", 60000], ["Painting", Math.round(((2 * (Lb + Db) * H) / 1e6) * 45)], ["Door shutters", n * 6500], ["WC pan + cistern", n * 7500], ["Plumbing fittings", n * i.plumbing * 1200]],
      basis: { unit: "block", qty: 1 },
      notes: [`Concrete ${i.grade}; cover 20 mm`, "Reinforcement Fe500D to IS 1786", `${components} precast components; base slab cast in situ`, `Doors ${i.door} × ${DOOR_H}; ventilator ${i.window ? `${i.window} × ${WINDOW_H}` : "none"}`, `${i.roof}${slope > 1 ? " (area +10%)" : ""}`],
    };
  },
};
