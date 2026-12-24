// Minimal vector PDF writer: lines, text (Helvetica / Helvetica-Bold), stroke colour, width and dash. Coordinates in mm, y down.
export type PdfPage = { w: number; h: number; ops: string[] };
const K = 72 / 25.4; // mm → pt

export class Pdf {
  pages: PdfPage[] = [];
  page(w = 297, h = 210) { const p = { w, h, ops: [] as string[] }; this.pages.push(p); return p; }
  static line(p: PdfPage, x1: number, y1: number, x2: number, y2: number, o: { w?: number; rgb?: [number, number, number]; dash?: boolean } = {}) {
    const [r, g, b] = o.rgb ?? [0, 0, 0];
    p.ops.push(`${r} ${g} ${b} RG ${((o.w ?? 0.25) * K).toFixed(2)} w ${o.dash ? "[4 2 1 2] 0 d" : "[] 0 d"} ${(x1 * K).toFixed(2)} ${((p.h - y1) * K).toFixed(2)} m ${(x2 * K).toFixed(2)} ${((p.h - y2) * K).toFixed(2)} l S`);
  }
  static rect(p: PdfPage, x: number, y: number, w: number, h: number, o: { fill?: boolean; stroke?: boolean; rgb?: [number, number, number]; strokeRgb?: [number, number, number]; w?: number } = {}) {
    const [r, g, b] = o.rgb ?? [0, 0, 0];
    const [sr, sg, sb] = o.strokeRgb ?? [0, 0, 0];
    const sw = ((o.w ?? 0.25) * K).toFixed(2);
    const rx = (x * K).toFixed(2);
    const ry = ((p.h - y - h) * K).toFixed(2);
    const rw = (w * K).toFixed(2);
    const rh = (h * K).toFixed(2);
    if (o.fill && o.stroke) {
      p.ops.push(`${r} ${g} ${b} rg ${sr} ${sg} ${sb} RG ${sw} w ${rx} ${ry} ${rw} ${rh} re B`);
    } else if (o.fill) {
      p.ops.push(`${r} ${g} ${b} rg ${rx} ${ry} ${rw} ${rh} re f`);
    } else {
      p.ops.push(`${sr} ${sg} ${sb} RG ${sw} w ${rx} ${ry} ${rw} ${rh} re S`);
    }
  }
  static circle(p: PdfPage, cx: number, cy: number, radius: number, o: { fill?: boolean; stroke?: boolean; rgb?: [number, number, number]; strokeRgb?: [number, number, number]; w?: number; dash?: boolean } = {}) {
    const k = 0.5522847498 * radius;
    const [r, g, b] = o.rgb ?? [0, 0, 0];
    const [sr, sg, sb] = o.strokeRgb ?? [0, 0, 0];
    const sw = ((o.w ?? 0.25) * K).toFixed(2);
    const px = cx * K, py = (p.h - cy) * K, pr = radius * K, pk = k * K;
    const path = `${(px + pr).toFixed(2)} ${py.toFixed(2)} m ` +
      `${(px + pr).toFixed(2)} ${(py + pk).toFixed(2)} ${(px + pk).toFixed(2)} ${(py + pr).toFixed(2)} ${px.toFixed(2)} ${(py + pr).toFixed(2)} c ` +
      `${(px - pk).toFixed(2)} ${(py + pr).toFixed(2)} ${(px - pr).toFixed(2)} ${(py + pk).toFixed(2)} ${(px - pr).toFixed(2)} ${py.toFixed(2)} c ` +
      `${(px - pk).toFixed(2)} ${(py - pk).toFixed(2)} ${(px - pk).toFixed(2)} ${(py - pr).toFixed(2)} ${px.toFixed(2)} ${(py - pr).toFixed(2)} c ` +
      `${(px + pk).toFixed(2)} ${(py - pr).toFixed(2)} ${(px + pr).toFixed(2)} ${(py - pk).toFixed(2)} ${(px + pr).toFixed(2)} ${py.toFixed(2)} c h`;
    const dashStr = o.dash ? "[3 1.5] 0 d " : "[] 0 d ";
    if (o.fill && o.stroke) {
      p.ops.push(`${r} ${g} ${b} rg ${sr} ${sg} ${sb} RG ${sw} w ${dashStr}${path} B`);
    } else if (o.fill) {
      p.ops.push(`${r} ${g} ${b} rg ${path} f`);
    } else {
      p.ops.push(`${sr} ${sg} ${sb} RG ${sw} w ${dashStr}${path} S`);
    }
  }
  static polygon(p: PdfPage, pts: [number, number][], o: { fill?: boolean; rgb?: [number, number, number]; stroke?: boolean; strokeRgb?: [number, number, number]; w?: number } = {}) {
    if (pts.length < 2) return;
    const [r, g, b] = o.rgb ?? [0, 0, 0];
    const [sr, sg, sb] = o.strokeRgb ?? [0, 0, 0];
    const sw = ((o.w ?? 0.25) * K).toFixed(2);
    const ops = pts.map(([x, y], i) => `${(x * K).toFixed(2)} ${((p.h - y) * K).toFixed(2)} ${i === 0 ? "m" : "l"}`).join(" ");
    if (o.fill && o.stroke) {
      p.ops.push(`${r} ${g} ${b} rg ${sr} ${sg} ${sb} RG ${sw} w ${ops} h B`);
    } else if (o.fill) {
      p.ops.push(`${r} ${g} ${b} rg ${ops} h f`);
    } else {
      p.ops.push(`${sr} ${sg} ${sb} RG ${sw} w ${ops} h S`);
    }
  }
  /** Text with its top-left at (x, y), height h mm. */
  static text(p: PdfPage, x: number, y: number, h: number, s: string, o: { bold?: boolean; rgb?: [number, number, number]; rot?: number } = {}) {
    const [r, g, b] = o.rgb ?? [0, 0, 0];
    // Helvetica / WinAnsiEncoding: Latin-1 glyphs (Ø ° ± ² ³ × µ …) are written as octal escapes so they print; anything else falls back.
    const safe = s.replace(/[—–]/g, "-").replace(/→/g, "->").replace(/∅|⌀/g, "Ø").replace(/φ/g, "Ø").replace(/≤/g, "<=").replace(/≥/g, ">=").replace(/₹/g, "Rs ")
      .replace(/([\\()])/g, "\\$1")
      .replace(/[\u00a0-\u00ff]/g, c => "\\" + c.charCodeAt(0).toString(8).padStart(3, "0"))
      .replace(/[^\x20-\x7e]/g, "?");
    const size = (h * K * 1.35).toFixed(2);
    if (o.rot === 90) {
      // reading upward: (x, y) is the start of the baseline (y down), glyphs lie to the left of it
      p.ops.push(`BT ${r} ${g} ${b} rg /${o.bold ? "F2" : "F1"} ${size} Tf 0 1 -1 0 ${(x * K).toFixed(2)} ${((p.h - y) * K).toFixed(2)} Tm (${safe}) Tj ET`);
      return;
    }
    p.ops.push(`BT ${r} ${g} ${b} rg /${o.bold ? "F2" : "F1"} ${size} Tf ${(x * K).toFixed(2)} ${((p.h - y - h) * K).toFixed(2)} Td (${safe}) Tj ET`);
  }
  bytes() {
    const objs: string[] = [];
    const add = (s: string) => objs.push(s) - 1 + 1; // 1-based object numbers
    add("<< /Type /Catalog /Pages 2 0 R >>");
    add(""); // pages, filled below
    const f1 = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
    const f2 = add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
    const kids = this.pages.map(p => {
      const body = p.ops.join("\n"), content = add(`<< /Length ${body.length} >>\nstream\n${body}\nendstream`);
      return add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${(p.w * K).toFixed(2)} ${(p.h * K).toFixed(2)}] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> >> /Contents ${content} 0 R >>`);
    });
    objs[1] = `<< /Type /Pages /Kids [${kids.map(k => `${k} 0 R`).join(" ")}] /Count ${kids.length} >>`;
    let out = "%PDF-1.4\n"; const offsets: number[] = [];
    objs.forEach((o, i) => { offsets.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
    const xref = out.length;
    out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map(o => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
    return new TextEncoder().encode(out); // ASCII-only content, so byte offsets == string offsets
  }
}
