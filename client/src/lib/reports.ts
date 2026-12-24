// Export builders: BBS / rate analysis workbooks (XLSX) and the design report (PDF).
import { barWeight, mixLines, RATE_SET, ruleSetLabel, type ProductModule, type Run } from "./engine.ts";
import { Pdf } from "./vector-pdf.ts";
import { scheduleRows, summaryRows } from "./sheets.ts";
import { xlsx, type XlsxSheet } from "./xlsx.ts";

const r2 = (v: number) => Math.round(v * 100) / 100;

/** One Summary sheet plus one schedule sheet per element, in the consultant BBS column layout. */
export function bbsWorkbook(r: Run, name: string) {
  const elements = [...new Set(r.bars.map(b => b.element))];
  const head = ["Schedule Mark", "Bar Diameter (mm)", "Shape", "A", "B", "C", "D", "E", "Bar Length (mm)", "Total Bar Length (mm)", "Quantity", "Weight (kg)"];
  const summary: XlsxSheet = {
    name: "Summary", bold: [0, 2], widths: [18, 18, 20, 16, 14],
    rows: [[`${name} — bar bending schedule${r.stamp ? ` — ${r.stamp}` : ""}`], [], ["Element", "Elements", "Bars / element", "Weight / element (kg)", "Total (kg)"],
      ...elements.map(el => { const bs = r.bars.filter(b => b.element === el), n = bs[0]?.n ?? 1, w = bs.reduce((s, b) => s + barWeight({ ...b, n: 1 }), 0); return [el, n, bs.reduce((s, b) => s + b.count, 0), r2(w), r2(w * n)]; }),
      [], ["By diameter", "Total length (m)", "Weight (kg)"],
      ...[...new Set(r.bars.map(b => b.dia))].sort((a, b) => a - b).map(d => { const bs = r.bars.filter(b => b.dia === d); return [`T${d}`, r2(bs.reduce((s, b) => s + (b.length * b.count * b.n) / 1000, 0)), r2(bs.reduce((s, b) => s + barWeight(b), 0))]; }),
      ["TOTAL", "", r2(r.steel)]],
  };
  const perElement: XlsxSheet[] = elements.map(el => {
    const bars = r.bars.filter(b => b.element === el), rows = scheduleRows(bars), sum = summaryRows(bars);
    return { name: el, bold: [0, 2, rows.length + 5], widths: [14, 16, 14, 8, 8, 8, 8, 8, 14, 18, 10, 12], rows: [
      [`Rebar schedule for ${el}`], [], head,
      ...rows.map(x => [x.mark, x.dia, x.shape, ...x.dims, x.length, Math.round(x.total), x.qty, r2(x.weight)]),
      ["", "", "", "", "", "", "", "", "", Math.round(rows.reduce((s, x) => s + x.total, 0)), rows.reduce((s, x) => s + x.qty, 0), r2(rows.reduce((s, x) => s + x.weight, 0))],
      [], ["Bar Diameter (mm)", "Total Bar Length (mm)", "Weight (kg)"], ...sum.map(s => [s.dia, Math.round(s.total), r2(s.weight)]),
    ] };
  });
  return xlsx([summary, ...perElement]);
}

export function ratesWorkbook(r: Run, name: string, grade: string, quote: number | null) {
  const unit = r.basis.unit;
  return xlsx([
    { name: "Rate analysis", bold: [0, 2], widths: [44, 12, 8, 14, 16], rows: [
      [`${name} — production rate analysis — ${RATE_SET.id}${r.stamp ? ` — ${r.stamp}` : ""}`], [], ["Item", "Qty", "Unit", "Unit rate (INR)", "Amount (INR)"],
      ...r.lines.map(l => [l.item, r2(l.qty), l.unit, r2(l.rate), Math.round(l.qty * l.rate)]),
      [], ["TOTAL PRODUCTION COST", "", "", "", Math.round(r.total)], [`${unit === "litre" ? "Effective capacity" : unit === "metre" ? "Run length" : "Units"} (${unit})`, r2(r.basis.qty)],
      [`PRODUCTION RATE / ${unit}`, "", "", "", r2(r.rate)], ...(quote ? [[`QUOTE BASIC RATE / ${unit}`, "", "", "", quote], ["MARGIN RATE", "", "", "", r2(quote - r.rate)]] : []),
    ] },
    { name: `Mix ${grade}`, bold: [0], widths: [30, 12, 8, 14, 14], rows: [["Item", "Qty", "Unit", "Rate", "Amount"], ...mixLines(grade).map(l => [l.item, r2(l.qty), l.unit, l.rate, r2(l.qty * l.rate)]), ["Wastage %", RATE_SET.mix.wastagePct]] },
  ]);
}

/** Design report (scope §6.2): inputs, rules used, results, rule set version and approver. A4 portrait. */
export function designReport(m: ProductModule, r: Run, o: { name: string; version: string; status: string; project: string; job: string }) {
  const pdf = new Pdf(); let p = pdf.page(210, 297), y = 15;
  const need = (h: number) => { if (y + h > 280) { p = pdf.page(210, 297); y = 15; } };
  const line = (s: string, h = 3, bold = false, x = 15) => { need(h + 2); Pdf.text(p, x, y, h, s, { bold }); y += h + 2; };
  const rule = () => { need(4); Pdf.line(p, 15, y, 195, y, { w: 0.2, rgb: [0.6, 0.6, 0.6] }); y += 3; };
  const row = (cells: string[], widths: number[], bold = false) => { need(6); let x = 15; cells.forEach((c, i) => { Pdf.text(p, x, y, 2.6, c.slice(0, Math.floor(widths[i]! / 1.5)), { bold }); x += widths[i]!; }); y += 4.6; };
  line("DESIGN REPORT", 6, true); line(`${m.name} · ${o.name} · ${o.version} · ${o.status}`, 3.2); line(`Project: ${o.project} · Job ${o.job} · ${new Date().toLocaleDateString("en-IN")}`, 3);
  if (r.stamp) line(`STAMP: ${r.stamp}`, 4, true);
  rule(); line("1. Inputs", 3.6, true);
  m.fields.forEach(f => row([f.label, `${r.inputs[f.key]}${f.unit ? ` ${f.unit}` : ""}`], [90, 90]));
  rule(); line("2. Rules used", 3.6, true);
  row(["Rule set", `${ruleSetLabel(m.ruleSet)} (${m.ruleSet.status})${m.ruleSet.approvedBy ? ` — approved by ${m.ruleSet.approvedBy}, ${m.ruleSet.approvedAt}` : ""}`], [40, 140]);
  row(["Design band", `${r.band.id} — ${r.band.detail}`], [40, 140]); row(["Source", r.band.source], [40, 140]); row(["Rate set", `${RATE_SET.id}, effective ${RATE_SET.effective}`], [40, 140]);
  rule(); line("3. Design checks", 3.6, true); row(["Check", "Result", "Basis"], [45, 20, 115], true);
  r.checks.forEach(c => row([c.name, c.result === "REVIEW" ? "NEEDS REVIEW" : c.result, c.basis], [45, 20, 115]));
  rule(); line("4. Quantities", 3.6, true);
  [...r.summary, ["Concrete", `${r.concrete.toFixed(2)} m3`], ["Reinforcement", `${r.steel.toFixed(1)} kg`], ["Total weight", `${r.weight.toFixed(2)} t`]].forEach(([a, b]) => row([a!, b!], [60, 120]));
  row(["Bar diameter", "Total length (m)", "Weight (kg)"], [40, 40, 40], true);
  [...new Set(r.bars.map(b => b.dia))].sort((a, b) => a - b).forEach(d => { const bs = r.bars.filter(b => b.dia === d); row([`T${d}`, (bs.reduce((s, b) => s + (b.length * b.count * b.n) / 1000, 0)).toFixed(1), bs.reduce((s, b) => s + barWeight(b), 0).toFixed(1)], [40, 40, 40]); });
  rule(); line("5. Estimate", 3.6, true); row(["Item", "Qty", "Unit", "Rate", "Amount"], [70, 25, 15, 30, 40], true);
  r.lines.forEach(l => row([l.item, l.qty.toFixed(2), l.unit, l.rate.toFixed(0), Math.round(l.qty * l.rate).toLocaleString("en-IN")], [70, 25, 15, 30, 40]));
  row(["TOTAL PRODUCTION COST", "", "", "", Math.round(r.total).toLocaleString("en-IN")], [70, 25, 15, 30, 40], true);
  row([`PRODUCTION RATE / ${r.basis.unit}`, "", "", "", r.rate.toFixed(2)], [70, 25, 15, 30, 40], true);
  rule(); line("6. Notes", 3.6, true); r.notes.forEach((n, k) => line(`${k + 1}. ${n}`, 2.8));
  line("Formula-mode checks are indicative. Output must be signed off by the design engineer before use.", 2.6);
  pdf.pages.forEach((pg, k) => Pdf.text(pg, 170, 287, 2.4, `Page ${k + 1} of ${pdf.pages.length}`));
  return pdf.bytes();
}
