// Run: npx tsx src/lib/tank-pt-sheets.check.ts
// Generated PT tank sheets against the client's 25 KL production set (ESP22077, 2026 sample).
import { tank } from "./products/tank.ts";
import { sheetSet, sheetPrimitives, TITLE_BLOCK } from "./sheets.ts";
import { ptGeometry, ptWall } from "./tank-pt-sheets.ts";

let failed = 0;
const eq = (name: string, got: unknown, want: unknown) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}  got ${JSON.stringify(got)}  want ${JSON.stringify(want)}`);
};
const runFor = (L: number, W: number, H: number, extra: Record<string, unknown> = {}) => {
  const inputs: any = { ...tank.defaults, length: L, width: W, height: H, wallT: 125, baseT: 175, baseProj: 150, roofT: 150, ...extra };
  const r: any = tank.compute(inputs); r.inputs = inputs; return r;
};

const r = runFor(3500, 2500, 3000), g = ptGeometry(r);
eq("25KL panel height (H + 175)", g.hp, 3175);
eq("25KL cover slab", [g.coverL, g.coverW], [3800, 2750]);
eq("25KL CIS base", [g.baseL, g.baseW], [4100, 3050]);
eq("25KL duct levels", g.ducts, [300, 700, 1100, 1500, 1900, 2300, 2700]);
const lw = ptWall(g, "PW-02", r), sw = ptWall(g, "PW-01", r);
eq("PW-02 length / thickness", [lw.len, lw.t], [3500, 125]);
eq("PW-02 corbel", lw.corbel, [480, 2540, 480]);
eq("PW-02 lifting / sleeves", lw.lift, 795);
eq("PW-02 U-bar groups", lw.ubar, [100, 50, 1030, 50, 1040, 50, 1030, 50, 100]);
eq("PW-01 length / thickness", [sw.len, sw.t], [2750, 150]);
eq("PW-01 corbel", sw.corbel, [625, 1500, 625]);
eq("PW-01 N1/N4 from ends", sw.lift, 570);
eq("PW-01 ducts (2 per level)", sw.inserts.find(x => x[0] === "N2")?.[2], "14");

const t: any = { ...TITLE_BLOCK, title: "25 KL TANK" };
const set = sheetSet(r, t);
eq("sheet set (layout + M/R for long wall, short wall, cover; ES-PL-02 connection details)", set.map(s => s.number), ["ES-PL-01", "PW-02(M)", "PW-02(R)", "PW-01(M)", "PW-01(R)", "SS-02(M)", "SS-02(R)", "ES-PL-02"]);
eq("typical long wall", set.find(s => s.number === "PW-02(M)")?.typical, ["PW-02", "PW-04"]);
set.forEach((s, i) => { const geo: any = sheetPrimitives(s, t, r, i, set.length, []); eq(`${s.number} draws`, geo.L.length > 50, true); });
const ga: any = sheetPrimitives(set[0]!, t, r, 0, set.length, []);
eq("layout grid A–D 3625", ga.T.some((x: any) => x[3] === "3625"), true);

const rh = runFor(3500, 2500, 3000, { tankHolesConfig: JSON.stringify({ "PW-04": { holes: [{ type: "circle", dia: 160, x: 1200, y: 2300 }] } }) });
eq("wall with an opening gets its own sheets", sheetSet(rh, t).map(s => s.number).filter(n => n.startsWith("PW-0")), ["PW-02(M)", "PW-02(R)", "PW-04(M)", "PW-04(R)", "PW-01(M)", "PW-01(R)"]);

const r15 = runFor(3000, 2500, 2000), g15 = ptGeometry(r15);
eq("15KL same family: panel 3000 × 2175", [ptWall(g15, "PW-02", r15).len, g15.hp], [3000, 2175]);
eq("15KL cover", [g15.coverL, g15.coverW], [3300, 2750]);

console.log(failed ? `\n${failed} check(s) failed` : "\nall checks passed");
if (failed) process.exitCode = 1;
