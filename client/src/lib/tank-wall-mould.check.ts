// Run: npx tsx lib/tank-wall-mould.check.ts   (or: node --experimental-strip-types lib/tank-wall-mould.check.ts)
// Verifies the generator reproduces the client's 45KL numbers and writes SVG previews to ./tank-wall-previews/.
import { wallSpec, wallMould, wallReinf, wallSvg, reinfSpec } from "./tank-wall-mould.ts";
import { mkdirSync, writeFileSync } from "node:fs";

const eq = (name: string, a: unknown, b: unknown) => {
  const ok = JSON.stringify(a) === JSON.stringify(b);
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}  got ${JSON.stringify(a)}  want ${JSON.stringify(b)}`);
  if (!ok) process.exitCode = 1;
};

// 45KL = clear 6000 x 2500 x 3000
const p2 = wallSpec("PW-02", 6000, 2500, 3000), p1 = wallSpec("PW-01", 6000, 2500, 3000);
eq("PW-02 length", p2.len, 5700);
eq("PW-02 height", p2.h, 3150);
eq("PW-02 column", p2.column, true);
eq("PW-02 corbel chain", p2.corbel, [1020, 1435, 790, 1435, 1020]);
eq("PW-02 sleeves", p2.sleeves, [610, 2260, 3440, 5090]);
eq("PW-01 length", p1.len, 2750);
eq("PW-01 N2 ducts", p1.inserts.find(r => r[0] === "N2")?.[2], "14");
eq("PW-01 volume", p1.volume.toFixed(2), "1.28");
eq("PW-01 N5", p1.n5, 56);
const r1 = reinfSpec(p1), r2 = reinfSpec(p2);
eq("PW-01(R) C / D", [r1.nV, r1.nH], [28, 22]);
eq("PW-02(R) C / C1 / H", [r2.nV, r2.nHin, r2.nH, r2.nU], [25, 21, 22, 25]);
eq("30KL PW-02 has no column", wallSpec("PW-02", 4000, 2500, 3000).column, false);

mkdirSync("tank-wall-previews", { recursive: true });
for (const [L, W, H] of [[6000, 2500, 3000], [6600, 2400, 2800], [4000, 2500, 3000]]) for (const mark of ["PW-01", "PW-02"]) for (const kind of ["M", "R"] as const) {
  const Ls: [number, number, number, number, string][] = [], Ts: [number, number, number, string, string][] = [];
  const line = (a: number, b: number, c: number, d: number, l = "SHEET") => { Ls.push([a, b, c, d, l]); };
  const text = (x: number, y: number, h: number, s: string, l = "TEXT") => { Ts.push([x, y, h, s, l]); };
  (kind === "M" ? wallMould : wallReinf)(wallSpec(mark, L!, W!, H!), line, text);
  writeFileSync(`tank-wall-previews/${mark}(${kind})_${L}x${W}x${H}.svg`, wallSvg(Ls, Ts));
}
console.log("Previews written to ./tank-wall-previews/");
