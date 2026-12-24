// Self-check for the engines. Run: node src/lib/engine.check.ts
import assert from "node:assert/strict";
import { barWeight, crackWidth, flexure, run, sanitize, unitWeight } from "./engine.ts";
import { modules } from "./products/index.ts";
import { tank } from "./products/tank.ts";
import { wall } from "./products/wall.ts";

const near = (a: number, b: number, tol: number, msg: string) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);

// Unit weights (IS 1786): T10 0.617, T12 0.888, T16 1.58 kg/m.
near(unitWeight(12), 0.888, 0.001, "T12 unit weight");
near(barWeight({ element: "", mark: "", dia: 16, shape: "", count: 10, length: 2000, n: 2 }), 63.2, 0.1, "bar weight");
// IS 456 G-1.1(b): T12@150, d 134, M35 → ~40.4 kN·m/m.
near(flexure(754, 1000, 134, 35), 40.4, 0.2, "flexure");
// Reference 25 KL wall at full 2.25 m head → ~0.17 mm (matches the prototype's figure).
near(crackWidth({ M: 10 * 2.25 ** 3 / 6, h: 180, d: 134, As: 754, cover: 40, dia: 12, s: 150, fck: 35 }), 0.172, 0.005, "crack width");

// Reference tank (ESP22077 25KL): consultant row, no FAIL, no stamp, estimate total == rate lines, GA extents as ES-PL-01.
const ga = (k: "x" | "y" | "z", w: "w" | "d" | "h") => { const c = run(tank, tank.defaults).boxes.filter(b => b.layer === "concrete"); return Math.max(...c.map(b => b[k] + b[w])) - Math.min(...c.map(b => b[k])); };
assert.deepEqual([ga("x", "w"), ga("y", "d"), ga("z", "h")], [4100, 3050, 3400], "ES-PL-01 overall 4100 x 3050 (150 short walls, client sheets); height 175 + 3000 + 150 = 3325 (as ES-PL-01) + SS-01 manhole cover on top");
const t = run(tank, tank.defaults);
assert.equal(t.band.id, "WT-25KL-ESP"); // exact ES 25 KL size (base 175) → ES production band
assert.deepEqual(t.checks.filter(c => c.result === "FAIL").map(c => c.name), []);
assert.equal(t.stamp, null);
near(t.basis.qty, 25000, 2, "effective litres");
near(t.total, t.lines.reduce((s, l) => s + l.qty * l.rate, 0), 0.01, "cost == rate analysis");

// Outside the table → FAIL and CHECK FAILED stamp.
assert.equal(run(tank, { ...tank.defaults, length: 10000, width: 6000 }).stamp, "CHECK FAILED");
// Blank / out-of-range typing is clamped, never NaN.
assert.equal(sanitize(tank, { ...tank.defaults, length: NaN })["length"], 3500);
assert.equal(sanitize(tank, { ...tank.defaults, length: 99999 })["length"], 10000);

// Compound wall layout: 30 m, 1 × 3.6 m gate, 3 m bays → 26.4 m run, 9 bays, 2.4 m closure, 11 posts.
const w = run(wall, wall.defaults);
assert.equal(w.summary[1]![1], "11 / 36");
assert.ok(w.checks.find(c => c.name === "Closure bay")!.basis.includes("2400"));

// Every module, every preset: finite numbers, draft modules stamped.
for (const m of modules) for (const p of [{ name: "defaults", inputs: {} }, ...m.presets]) {
  const r = run(m, { ...m.defaults, ...p.inputs });
  for (const v of [r.concrete, r.steel, r.total, r.rate]) assert.ok(Number.isFinite(v) && v > 0, `${m.key}/${p.name}: ${v}`);
  if (m.ruleSet.status === "Draft") assert.notEqual(r.stamp, null, `${m.key} draft must be stamped`);
  console.log(`${m.key.padEnd(6)} ${p.name.padEnd(28)} ${r.concrete.toFixed(2).padStart(7)} m³ ${Math.round(r.steel).toString().padStart(6)} kg ₹${Math.round(r.total).toLocaleString("en-IN").padStart(11)}  ${r.checks.filter(c => c.result !== "PASS").map(c => `${c.name}:${c.result}`).join(", ") || "all pass"}`);
}
console.log("engine checks OK");

// Placed bars: every module draws finite rods, and the tank wall mesh matches its BBS counts.
for (const m of modules) { const r = run(m, m.defaults); assert.ok(r.rods.length > 0 && r.rods.every(x => x.pts.flat().every(Number.isFinite)), `${m.key} rods`); }
const gen = run(tank, { ...tank.defaults, length: 4000 }); // generated layout (not the reference schedule)
const pw1 = gen.rods.filter(x => x.group === "PW-01" && x.set !== "PT ducts"), bbs1 = gen.bars.filter(b => b.element === "PW-01").reduce((s, b) => s + b.count, 0);
assert.equal(pw1.length, bbs1, "PW-01 placed bars == V1 + H1 + U1 scheduled");
// Monolithic body: every scheduled bar is placed, and there are no PT ducts or pinwheel panels.
const mono = run(tank, { ...tank.defaults, ...tank.presets[0]!.inputs });
assert.equal(mono.rods.filter(x => x.group === "Tank body").length, mono.bars.filter(b => b.element === "Tank body").reduce((s, b) => s + b.count, 0), "Tank body placed bars == scheduled");
assert.ok(!mono.rods.some(x => x.set === "PT ducts") && !mono.boxes.some(b => b.group.startsWith("PW-")), "monolithic has no ducts or panels");
assert.ok(t.rods.some(x => x.set === "PT ducts"), "PT tank has ducts");
// Manhole cover slab SS-01 per its shop drawing: 600 x 600 x 75, 67.5 kg, 5-T10 each way.
const ss01 = t.boxes.find(b => b.group === "SS-01")!;
assert.deepEqual([ss01.w, ss01.d, ss01.h, ss01.w * ss01.d * ss01.h * 2500 / 1e9], [600, 600, 75, 67.5], "SS-01 600 x 600 x 75, 67.5 kg");
assert.equal(t.bars.find(b => b.element === "SS-01")!.count, 10, "SS-01 5-T10 each way");
// Reference tank reproduces the consultant schedules (acceptance: BBS weight within 2% of the reference sheet).
import { REFERENCE_WEIGHTS } from "./products/tank-reference.ts";
for (const [el, kg] of Object.entries(REFERENCE_WEIGHTS)) { const w = t.bars.filter(b => b.element === el).reduce((s, b) => s + barWeight(b), 0); assert.ok(Math.abs(w - kg) / kg < 0.02, `${el} ${w.toFixed(2)} kg vs ${kg} kg`); console.log(`  ${el}: ${w.toFixed(2)} kg vs consultant ${kg} kg (${(((w - kg) / kg) * 100).toFixed(2)}%)`); }
// Customized Drain: check pipe hole, trimmer bars, and insert schedule
import { drain } from "./products/drain.ts";
const dHole = run(drain, { ...drain.defaults, pipeHole: "Ø160 mm", holeFace: "Left wall", holeX: 600, holeZ: 250 });
assert.ok(dHole.bars.some(b => b.mark === "TH1" && b.shape === "M_00"), "Drain has horizontal trimmer bars");
assert.ok(dHole.bars.some(b => b.mark === "TV1" && b.shape === "M_00"), "Drain has vertical trimmer bars");
assert.ok(dHole.inserts?.["U channel"]?.some(([ref]) => ref === "SL-01"), "Drain has PVC sleeve insert in schedule");
console.log("rod checks OK", modules.map(m => `${m.key}:${run(m, m.defaults).rods.length}`).join(" "));

// Shape library vs the consultant's schedules (ESP22077 PW-01(S), PW-02(R), SS-02(S)): [mark, dia, shape, dims, scheduled cut length]
import { cutLength, type Dims, type ShapeCode } from "./shapes.ts";
const reference: [string, number, ShapeCode, Dims, number][] = [
  ["PW-01 A", 8, "M_T1", { A: 83, B: 150, C: 189, D: 149, E: 189 }, 782], ["PW-01 B", 8, "Shape 10", { A: 350, B: 170, C: 83, D: 160, E: 296 }, 1008],
  ["PW-01 C", 8, "M_17", { B: 170, C: 2670, D: 170 }, 2977], ["PW-01 D", 8, "M_00", { B: 3120 }, 3120],
  ["PW-01 D1", 10, "M_17", { B: 150, C: 75, D: 150 }, 334], ["PW-01 D2", 10, "M_17", { B: 300, C: 75, D: 300 }, 634],
  ["PW-01 D4", 10, "M_17", { B: 350, C: 75, D: 350 }, 734], ["PW-01 E", 10, "M_17A", { B: 500, C: 550 }, 1029], ["PW-01 E1", 10, "M_17A", { B: 500, C: 585 }, 1064],
  ["PW-01 F", 10, "Shape 1", { A: 460, B: 173, C: 173, D: 159, E: 195 }, 1077], ["PW-01 F2", 10, "Shape 1", { A: 427, B: 207, C: 109, D: 172, E: 450 }, 1283],
  ["PW-01 F3", 10, "Shape 1", { A: 449, B: 207, C: 131, D: 172, E: 450 }, 1327], ["PW-01 H", 12, "M_17", { B: 324, C: 122, D: 324 }, 723], ["PW-01 H1", 12, "M_17", { B: 402, C: 66, D: 402 }, 823],
  ["PW-02 A", 8, "Shape 10", { A: 350, B: 170, C: 83, D: 140, E: 303 }, 995], ["PW-02 C", 8, "M_17", { B: 425, C: 49, D: 425 }, 866],
  ["PW-02 D", 8, "M_T1", { A: 83, B: 161, C: 189, D: 163, E: 190 }, 808], ["PW-02 E", 10, "Shape 1", { A: 365, B: 168, C: 190, D: 132, E: 275 }, 1047],
  ["PW-02 E2", 10, "Shape 1", { A: 617, B: 207, C: 132, D: 170, E: 605 }, 1647], ["PW-02 F1", 10, "M_17A", { B: 559, C: 585 }, 1123],
  ["PW-02 I", 12, "M_17", { B: 170, C: 66, D: 170 }, 359], ["PW-02 I1", 12, "M_17", { B: 404, C: 65, D: 404 }, 827],
  ["SS-02 A", 8, "M_17", { B: 400, C: 69, D: 400 }, 836], ["SS-02 C", 10, "M_T2", { A: 95, B: 253, C: 90, E: 90 }, 761], ["SS-02 D", 10, "Shape 12", { A: 800, B: 200, D: 253 }, 992],
];
const off = reference.map(([mark, d, s, dims, L]) => [mark, cutLength(s, dims, d) - L] as const).filter(([, diff]) => Math.abs(diff) > 1);
assert.deepEqual(off, [], "cut lengths within 1 mm of the ESP22077 schedules");
console.log(`shape checks OK — ${reference.length} scheduled marks within 1 mm`);
