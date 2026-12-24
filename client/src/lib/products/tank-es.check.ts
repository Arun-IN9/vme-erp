// Run: npx tsx src/lib/products/tank-es.check.ts
// Checks that the configurator reproduces the ES production schedules for the ES tank sizes, and that openings,
// extra manholes and partition walls change the BBS and concrete as they should.
import { tank } from "./tank.ts";
import { barWeight, type Bar } from "../engine.ts";
import { ES_TANKS, esDerivedPieceBars, esPieceBars, unmatchedResizeRules, type EsPiece } from "./tank-es-schedules.ts";

let failed = 0;
const near = (name: string, got: number, want: number, tol = 0.1) => {
  const ok = Math.abs(got - want) <= tol;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}  got ${got.toFixed(2)}  want ${want.toFixed(2)}`);
  if (!ok) failed++;
};
const more = (name: string, got: number, than: number) => {
  const ok = got > than;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}  ${got.toFixed(3)} > ${than.toFixed(3)}`);
  if (!ok) failed++;
};
const less = (name: string, got: number, than: number) => more(name, than, got);
const run = (inputs: Record<string, unknown>) => tank.compute({ ...tank.defaults, ...inputs } as any) as any;
const kg = (bars: Bar[], el: string) => bars.filter(b => b.element === el).reduce((s, b) => s + barWeight(b), 0);
const preset = (prefix: string) => tank.presets!.find(p => p.name.startsWith(prefix))!.inputs;

// ES sheet totals (kg) — Revit summary schedules on PW-01(S), PW-02(S), SS-02(R/S), SS-01(R)
const ES: Record<string, Record<string, number>> = {
  "25KL": { "PW-01": 131.84, "PW-02": 125.87, "SS-02": 306.21 },
  "30KL": { "PW-01": 131.32, "PW-02": 154.21, "SS-02": 379.04, "Base slab": 326.46 },
  "45KL": { "PW-01": 266.70, "PW-02": 553.41, "SS-02": 409.56 },
  "50KL HD": { "PW-01": 227.95, "PW-02": 599.75, "SS-02": 535.73 },
};
for (const [key, pieces] of Object.entries(ES)) {
  const r = run(preset(key));
  for (const [el, want] of Object.entries(pieces)) near(`${key} ${el}`, kg(r.bars, el), want, 0.15);
  near(`${key} PW-03 = PW-01`, kg(r.bars, "PW-03"), pieces["PW-01"]!, 0.15);
  near(`${key} PW-04 = PW-02`, kg(r.bars, "PW-04"), pieces["PW-02"]!, 0.15);
}

// Options must change quantities (45 KL MD as the base case)
const base45 = run(preset("45KL"));
const mh2 = run({ ...preset("45KL"), manholesConfig: JSON.stringify([{ x: 4800, y: 200, sizeL: 600, sizeW: 600 }, { x: 200, y: 1600, sizeL: 600, sizeW: 600 }]) });
more("45KL 2nd manhole adds SS-02 steel", kg(mh2.bars, "SS-02"), kg(base45.bars, "SS-02"));
less("45KL 2nd manhole removes concrete", mh2.concrete, base45.concrete);
const hole = run({ ...preset("45KL"), tankHolesConfig: JSON.stringify({ "PW-02": { holes: [{ type: "rect", width: 300, height: 300, x: 2000, y: 1500, name: "Pipe" }] } }) });
more("45KL PW-02 opening adds trimmers", kg(hole.bars, "PW-02"), kg(base45.bars, "PW-02"));
less("45KL PW-02 opening removes concrete", hole.concrete, base45.concrete);
const part = run({ ...preset("45KL"), partitions: 1 });
more("45KL partition adds steel", part.boqSteelKg, base45.boqSteelKg);
more("45KL partition adds concrete", part.concrete, base45.concrete);

// Monolithic partition walls — client "Single Partition wall Details": 6 KL 19 kg / 0.3 m³, 10.5 KL 23 kg / 0.4 m³, 12.5 KL 26 kg / 0.5 m³
for (const [name, wantKg, wantM3] of [["6KL", 19, 0.294], ["10.5KL", 23, 0.354], ["12.5KL", 26, 0.425]] as const) {
  const p = preset(name), r0 = run(p), r1 = run({ ...p, partitions: 1 });
  near(`${name} partition steel`, kg(r1.bars, "PW-PART-01"), wantKg, 1.2);
  near(`${name} partition concrete`, r1.concrete - r0.concrete, wantM3, 0.005);
}

// Extra manholes — client two-manhole cover drawing (ESP23078 ES-PL-02, 12.5 KL): each opening repeats the tank's own
// manhole detail; a second opening on the same line shares the length trimmers, a diagonal one takes the full set.
const markKg = (bars: Bar[], element: string, marks: string[]) => kg(bars.filter((b: Bar) => marks.includes(b.mark)), element);
for (const [name, el, lenM, widM, ownM, pos] of [
  ["6KL", "Cover Slab", ["CS3"], ["CS4"], [], [[1000, -50], [100, -50], [100, 900]]],
  ["12.5KL", "Cover Slab", ["D1"], ["D"], ["C", "C1", "C2", "C3", "A"], [[1000, -50], [100, -50], [100, 900]]],
  ["30KL", "SS-02", ["F"], ["F1"], ["D"], [[3185, 175], [215, 175], [215, 1725]]],
  ["45KL", "SS-02", ["D2"], ["D1"], ["B"], [[5175, 225], [200, 225], [200, 1675]]],
] as const) {
  const p = preset(name), r0 = run(p), at = ([x, y]: readonly number[]) => ({ x, y, sizeL: 600, sizeW: 600 });
  const rs = run({ ...p, manholesConfig: JSON.stringify([at(pos[0]), at(pos[1])]) }), rd = run({ ...p, manholesConfig: JSON.stringify([at(pos[0]), at(pos[2])]) });
  const same = markKg(r0.bars, el, [...widM, ...ownM]), diag = same + markKg(r0.bars, el, [...lenM]);
  near(`${name} 2nd manhole same line: + width trimmers and bars round the opening`, kg(rs.bars, el) - kg(r0.bars, el), same, 0.05);
  near(`${name} 2nd manhole diagonal: + length trimmers too`, kg(rd.bars, el) - kg(r0.bars, el), diag, 0.05);
  more(`${name} diagonal adds more than same line`, kg(rd.bars, el), kg(rs.bars, el));
}

// Customized sizes: nearest ES schedule, re-dimensioned (esDerivedPieceBars)
const badRules = unmatchedResizeRules();
console.log(`${badRules.length ? "FAIL" : "PASS"}  resize rules match schedule rows${badRules.length ? `: ${badRules.join(", ")}` : ""}`);
if (badRules.length) failed++;
for (const t of Object.values(ES_TANKS)) {
  const size = { L: t.L, W: t.W, H: t.H, wallT: t.wallT, baseT: t.baseT, baseProj: t.baseProj, roofT: t.roofT };
  for (const piece of Object.keys(t.rows) as EsPiece[]) {
    near(`${t.key} ${piece} derived at ES size = schedule`, kg(esDerivedPieceBars(t.key, piece, size), piece), kg(esPieceBars(t.key, piece), piece), 0.001);
  }
}
// (25 KL − 100 W stays in the 25 KL family; + 100 W is above 3500 × 2500 × 3000 and so takes the 30 KL schedule)
const c25 = run({ ...preset("25KL"), width: 2400 });
const p25 = run(preset("25KL"));
for (const el of ["PW-01", "PW-02", "PW-03", "PW-04", "SS-02", "Base slab"]) {
  more(`25KL −100 W: ${el} has a detailed schedule (rows)`, c25.bars.filter((b: Bar) => b.element === el).length, 4);
}
more("25KL −100 W: PW-01 steel shrinks", kg(p25.bars, "PW-01"), kg(c25.bars, "PW-01"));
more("25KL −100 W: SS-02 steel shrinks", kg(p25.bars, "SS-02"), kg(c25.bars, "SS-02"));
near("25KL −100 W: PW-02 runs along L, unchanged", kg(c25.bars, "PW-02"), kg(p25.bars, "PW-02"), 0.001);
const w30 = run({ ...preset("25KL"), width: 2600 });
near("25KL +100 W (30 KL family): schedule from ES 30KL (PW-01 D1, 14 × 2600 / 2500)", w30.bars.filter((b: Bar) => b.element === "PW-01" && b.mark === "D1").reduce((a: number, b: Bar) => a + b.count, 0), 15, 1.01);
const k25 = run({ ...preset("25KL"), wallT: 150 });
more("25KL wall 150: thicker wall re-dimensions U-bars", kg(k25.bars, "PW-01"), kg(p25.bars, "PW-01"));
const c30 = run({ ...preset("30KL"), length: 3800 });
more("30KL −200 L: precast base slab steel shrinks", kg(run(preset("30KL")).bars, "Base slab"), kg(c30.bars, "Base slab"));
// above 30 KL (user 2026-12-22): every customized size takes the ES 45 KL schedule and thicknesses; only the bar counts
// change with the size (above 45 KL too)
const fromEs = (r: any, key: string) => (r.notes as string[]).some(n => n.includes(`derived from ES ${key} (`)) ? 1 : 0;
near("30KL +200 L (31.5 KL): schedule from ES 45KL", fromEs(run({ ...preset("30KL"), length: 4200 }), "45KL"), 1, 0);
near("4000 × 3000 × 3000 (36 KL): schedule from ES 45KL", fromEs(run({ ...preset("30KL"), width: 3000 }), "45KL"), 1, 0);
near("6000 × 2600 × 3000 (46.8 KL): schedule from ES 45KL", fromEs(run({ ...preset("45KL"), width: 2600 }), "45KL"), 1, 0);
const b73 = run({ ...preset("45KL"), length: 7300 });
near("7300 × 2500 × 3000: 45 KL wall / base / roof", Number(/Wall (\d+) mm; Base (\d+) mm; Cover slab (\d+)/.exec((b73.notes as string[]).join(" "))?.slice(1).join("")), 125150150, 0);
more("7300 × 2500 × 3000: more long-wall C bars than the 45 KL", b73.bars.filter((x: Bar) => x.element === "PW-02" && x.mark === "C").reduce((s: number, x: Bar) => s + x.count * (x.n || 1), 0), 100);
const hd = run({ ...preset("50KL HD"), length: 6500 });
less("50KL HD -200 L: PW-02 steel drops", kg(hd.bars, "PW-02"), kg(run(preset("50KL HD")).bars, "PW-02"));

// Total Reinforcement card = BBS total (every bar, manhole covers included) = steel used for weight and estimate.
for (const [name, inp] of [
  ...tank.presets!.map(p => [p.name, p.inputs] as [string, Record<string, unknown>]),
  ["custom 3500x2600x3000", { length: 3500, width: 2600, height: 3000, baseT: 130 }],
  ["custom + 2 manholes", { length: 3500, width: 2600, height: 3000, manholesConfig: JSON.stringify([{ x: 2500, y: 200, sizeL: 600, sizeW: 600 }, { x: 200, y: 1600, sizeL: 800, sizeW: 800 }]) }],
  ["custom + partition", { length: 3500, width: 2600, height: 3000, partitions: 1 }],
] as [string, Record<string, unknown>][]) {
  const r = run(inp);
  const bbs = (r.bars as Bar[]).reduce((s, b) => s + barWeight(b), 0);
  const card = Number(String(r.summary.find((s: [string, string]) => s[0] === "Total Reinforcement")?.[1] ?? "NaN").replace(/[^0-9.]/g, ""));
  near(`${name}: Total Reinforcement card = BBS`, card, bbs, 0.006);
  near(`${name}: estimate steel = BBS`, r.boqSteelKg, bbs, 0.006);
}

// Monolithic tanks — client production BBS sheets (tank body; kinked 12.9 mm bars weighed as 12 mm until confirmed)
// and openings: trimmers counted once, BOQ steel = BBS, concrete reduced.
for (const [name, inp, sheetBody, tol] of [
  ["6 KL mono", { construction: "Monolithic", length: 2000, width: 1500, height: 2000, wallT: 85, roofT: 150 }, 213.46, 1.2],
  ["10.5 KL mono", { construction: "Monolithic", length: 3000, width: 1800, height: 2000, wallT: 100, roofT: 150 }, 334.98, 0.1],
  ["12.5 KL mono", { construction: "Monolithic", length: 3000, width: 1800, height: 2400, wallT: 100, roofT: 150 }, 342.34, 0.2],
] as [string, Record<string, unknown>, number, number][]) {
  const a = run(inp);
  near(`${name}: tank body = client sheet`, kg(a.bars, "Tank"), sheetBody, tol);
  const b = run({ ...inp, tankHolesConfig: JSON.stringify({ Tank: { holes: [{ type: "circle", dia: 160, x: 800, y: 1500 }] }, "Cover Slab": { holes: [{ type: "rect", width: 300, height: 300, x: 200, y: 200 }] } }) });
  const bbsB = (b.bars as Bar[]).reduce((s, x) => s + barWeight(x), 0);
  more(`${name}: wall opening adds trimmers`, kg(b.bars, "Tank"), kg(a.bars, "Tank"));
  more(`${name}: cover opening adds trimmers`, kg(b.bars, "Cover Slab"), kg(a.bars, "Cover Slab"));
  near(`${name} + openings: estimate steel = BBS (no double count)`, b.boqSteelKg, bbsB, 0.006);
  near(`${name} + openings: concrete reduced by the openings`, a.concrete - b.concrete, (Math.PI * 80 ** 2 * Number(inp.wallT) + 300 * 300 * 150) / 1e9, 0.0005);
}
{ // PT cover slab opening: trimmers counted once
  const inp = preset("25KL");
  const a = run(inp), b = run({ ...inp, tankHolesConfig: JSON.stringify({ "SS-02": { holes: [{ type: "rect", width: 300, height: 300, x: 500, y: 500 }] } }) });
  near("25KL SS-02 opening: steel added once", b.boqSteelKg - a.boqSteelKg, kg(b.bars, "SS-02") - kg(a.bars, "SS-02"), 0.006);
  less("25KL SS-02 opening: added steel is one set of trimmers", b.boqSteelKg - a.boqSteelKg, 15);
}

// Monolithic standard tanks follow ES-PL-01 / ES-PL-02 (job ESP23078): base 125 projecting 125, cover +50 all round,
// manhole as drawn, ES cover slab BBS for 10.5 / 12.5 KL.
for (const [pre, baseLW, coverLW, mhFromLeft, mhFromFront, coverKg] of [
  ["6KL Tank · Monolithic", [2420, 1920], [2270, 1770], 435, 735, 88.35],
  ["10.5KL Tank · Monolithic", [3450, 2250], [3300, 2100], 400, 1075, 151.77],
  ["12.5KL Tank · Monolithic", [3450, 2250], [3300, 2100], 400, 1075, 151.77],
] as [string, number[], number[], number, number, number][]) {
  const r = run(preset(pre));
  const base = r.boxes.find((b: any) => b.group === "Tank" && b.h <= 350), cov = r.boxes.find((b: any) => b.group === "Cover Slab"), lid = r.boxes.find((b: any) => b.group === "SS-01");
  near(`${pre}: base length (ES-PL-01)`, base.w, baseLW[0]!, 0.5); near(`${pre}: base width`, base.d, baseLW[1]!, 0.5); near(`${pre}: base thickness`, base.h, 125, 0.5);
  near(`${pre}: cover slab length (ES-PL-02)`, cov.w, coverLW[0]!, 0.5); near(`${pre}: cover slab width`, cov.d, coverLW[1]!, 0.5);
  near(`${pre}: manhole from cover left edge`, lid.x + 75 - cov.x, mhFromLeft, 0.5); near(`${pre}: manhole from cover front edge`, lid.y + 75 - cov.y, mhFromFront, 0.5);
  near(`${pre}: cover slab steel`, kg(r.bars, "Cover Slab"), coverKg, 0.02);
}

console.log(failed ? `\n${failed} check(s) failed` : "\nall checks passed");
if (failed) process.exitCode = 1;
