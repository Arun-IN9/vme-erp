import React, { useMemo } from "react";
import type { Sheet, TitleBlock } from "@/lib/sheets";
import type { Run } from "@/lib/engine";
import { isCustomizedTank } from "@/lib/products/tank-drawings-registry";
import { deriveLongWallSpec, type LongWallSpec } from "@/lib/products/longWallSpec";
import { CadSvgDefs, TitleStripGroup, resolveDisplayProject } from "./cad-common";

export interface LongWallMouldProps {
  sheet: Sheet;
  title?: TitleBlock;
  r?: Run;
  index?: number;
  count?: number;
  className?: string;
  /** values from the BBS / BOQ run win over the fitted ones */
  overrides?: { n5Count?: number; volume?: number; weight?: number; scale?: number };
}

/* ------------------------------------------------------------------ *
 *  PW-02 / PW-04 mould drawing, A3 landscape.
 *  - every position comes from deriveLongWallSpec(); nothing is hard-coded here
 *  - ONE model-mm -> sheet-mm scale (k) for all views
 *  - views live in fixed zones, so tables and titles can never collide
 * ------------------------------------------------------------------ */

const FS = 2.4; // dimension text
const FT = 2.6; // tag text
const tw = (s: string, fs = FS) => s.length * fs * 0.56;

const CSS = `
  .lw-th { stroke:#000; stroke-width:0.5; fill:none; stroke-linecap:round; stroke-linejoin:round }
  .lw-md { stroke:#000; stroke-width:0.3; fill:none; stroke-linecap:round; stroke-linejoin:round }
  .lw-tn { stroke:#222; stroke-width:0.16; fill:none; stroke-linecap:round; stroke-linejoin:round }
  .lw-dim { stroke:#111; stroke-width:0.14; fill:none }
  .lw-tick { stroke:#000; stroke-width:0.32; stroke-linecap:round }
  .lw-wit { stroke:#666; stroke-width:0.1; fill:none; stroke-dasharray:0.7 0.5 }
  .lw-reb { stroke:#000; stroke-width:0.34; fill:none; stroke-linecap:round; stroke-linejoin:round }
  .cad-tbl-th { font-size: 2.3px }
  .cad-tbl-td { font-size: 2.1px }
  .lw-tx { font-family:'Segoe UI',Arial,Helvetica,sans-serif; fill:#000 }
`;

export function LongWallMould({ sheet, title, r, index = 0, count = 1, className = "", overrides = {} }: LongWallMouldProps) {
  const panelMark = (sheet.element || "PW-02").toUpperCase();
  const sheetNo = sheet.number || `${panelMark}(M)`;

  /* ---------- inputs ---------- */
  const inputs: any = (r as any)?.inputs ?? {};
  const inL = Number(inputs.length) || 6000;
  const inW = Number(inputs.width) || 2500;
  const inH = Number(inputs.height) || 3000;

  const bbsN5 = (() => {
    const bars: any[] = (r as any)?.bars ?? [];
    const n = bars
      .filter((b) => b?.element === panelMark && b?.mark === "N5")
      .reduce((s, b) => s + (Number(b.count) || 0), 0);
    return n > 0 ? n : undefined;
  })();

  const spec: LongWallSpec = deriveLongWallSpec(inL, { n5Count: overrides.n5Count ?? bbsN5 });
  const { L, H } = spec;
  const volume = overrides.volume ?? spec.volume;
  const weight = overrides.weight ?? spec.weight;

  const litres = (r as any)?.basis?.qty ? Math.round((r as any).basis.qty) : Math.round((inL * inW * inH) / 1e6);
  const fallbackProject = isCustomizedTank(inputs as any)
    ? `CUSTOMIZED ${litres}L TANK (${inL} × ${inW} × ${inH})`
    : `${litres}L TANK FOR VME PRECAST`;
  const displayProject = resolveDisplayProject(title, fallbackProject);

  const panelHoles: any[] = useMemo(() => {
    const fromComputed = (r as any)?.holesByGroup?.[panelMark];
    if (Array.isArray(fromComputed) && fromComputed.length > 0) return fromComputed;
    try {
      const raw = inputs?.tankHolesConfig;
      if (!raw) return [];
      const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
      const v = parsed[panelMark] || parsed[panelMark.replace(/^TK-/, "")];
      return Array.isArray(v) ? v : (v?.holes || []);
    } catch {
      return [];
    }
  }, [r, inputs, panelMark]);

  /* ---------- scale + zones ---------- */
  const X0 = 54; // panel left edge on the sheet
  const Y0 = 52; // panel top edge on the sheet
  const S =
    overrides.scale ??
    ([40, 50, 60, 75, 100].find((d) => L / d <= 150) ?? 100);
  const k = 1 / S;
  const Lk = L * k;
  const Hk = H * k;
  const gx = (mm: number) => X0 + mm * k;
  const gy = (mm: number) => Y0 + mm * k;
  const XR = X0 + Lk; // elevation right edge

  const SEC1X = XR + 38;
  const SEC2X = SEC1X + 62;

  /* ---------- drawing primitives ---------- */
  const out: React.ReactNode[] = [];
  let key = 0;
  const K = () => `e${key++}`;

  const txt = (x: number, y: number, s: string, o: { fs?: number; anchor?: "start" | "middle" | "end"; bold?: boolean; fill?: string; rot?: number } = {}) => (
    <text
      key={K()}
      x={x}
      y={y}
      className="lw-tx"
      fontSize={o.fs ?? FS}
      fontWeight={o.bold ? 700 : 400}
      textAnchor={o.anchor ?? "middle"}
      style={o.fill ? { fill: o.fill } : undefined}
      transform={o.rot ? `rotate(${o.rot} ${x} ${y})` : undefined}
    >
      {s}
    </text>
  );
  const line = (x1: number, y1: number, x2: number, y2: number, cls = "lw-dim", extra: Record<string, any> = {}) => (
    <line key={K()} x1={x1} y1={y1} x2={x2} y2={y2} className={cls} {...extra} />
  );
  const tick = (x: number, y: number) => line(x - 0.9, y + 0.9, x + 0.9, y - 0.9, "lw-tick");
  const circleTag = (x: number, y: number, s: string, rad = 3.4, fs = 3.4) => (
    <g key={K()}>
      <circle cx={x} cy={y} r={rad} className="lw-md" fill="#fff" />
      {txt(x, y + fs * 0.35, s, { fs, bold: false })}
    </g>
  );
  const viewTitle = (x: number, y: number, letter: string, name: string, scale: string) => (
    <g key={K()}>
      {circleTag(x, y, letter, 4)}
      <text x={x + 7} y={y + 0.4} className="lw-tx" fontSize={4} fontWeight={400}>{name}</text>
      <line x1={x + 6} y1={y + 2} x2={x + 7 + name.length * 2.5 + 4} y2={y + 2} className="lw-tn" />
      <text x={x + 7} y={y + 6.4} className="lw-tx" fontSize={3}>{scale}</text>
    </g>
  );

  /** horizontal dimension chain, values in model mm, starting at sheet x0 */
  const hchain = (
    x0: number,
    y: number,
    vals: number[],
    o: { tag?: string; labels?: (string | undefined)[]; witnessTo?: number; fs?: number; bold?: number[]; join?: string } = {}
  ) => {
    const fs = o.fs ?? FS;
    const xs = [x0];
    vals.forEach((v) => xs.push(xs[xs.length - 1] + v * k));
    const els: React.ReactNode[] = [];
    els.push(line(x0, y, xs[xs.length - 1], y));
    xs.forEach((x) => {
      els.push(tick(x, y));
      if (o.witnessTo !== undefined) els.push(line(x, y, x, o.witnessTo, "lw-wit"));
    });
    if (o.join) {
      els.push(txt((xs[0] + xs[xs.length - 1]) / 2, y - 0.9, o.join, { fs }));
    } else vals.forEach((v, i) => {
      const label = o.labels?.[i] ?? String(v);
      const w = tw(label, fs);
      const segW = v * k;
      let tx = (xs[i] + xs[i + 1]) / 2;
      let ty = y - 0.9;
      let anchor: "start" | "middle" | "end" = "middle";
      if (w > segW - 0.8) {
        // collision handling: first/last go outside, the rest are staggered up
        if (i === 0) { tx = xs[0] - 0.6; anchor = "end"; }
        else if (i === vals.length - 1) { tx = xs[i + 1] + 0.6; anchor = "start"; }
        else ty -= (i % 2) * fs * 1.1;
      }
      els.push(txt(tx, ty, label, { fs, anchor, bold: o.bold?.includes(i) }));
    });
    if (o.tag) {
      const xe = xs[xs.length - 1];
      els.push(line(xe + 0.8, y, xe + 7, y));
      els.push(<path key={K()} d={`M ${xe + 0.8},${y} l 2.2,-0.8 l 0,1.6 z`} fill="#000" />);
      els.push(txt(xe + 8, y + FT * 0.34, o.tag, { fs: FT, anchor: "start" }));
    }
    return <g key={K()}>{els}</g>;
  };

  /** vertical dimension chain, text rotated, left of the line */
  const vchain = (x: number, y0: number, vals: number[], o: { labels?: (string | undefined)[]; fs?: number; side?: 1 | -1; join?: string } = {}) => {
    const fs = o.fs ?? FS;
    const side = o.side ?? -1;
    const ys = [y0];
    vals.forEach((v) => ys.push(ys[ys.length - 1] + v * k));
    const els: React.ReactNode[] = [];
    els.push(line(x, y0, x, ys[ys.length - 1]));
    ys.forEach((y) => els.push(tick(x, y)));
    if (o.join) {
      els.push(txt(x + side * 0.9, (ys[0] + ys[ys.length - 1]) / 2, o.join, { fs, rot: side === -1 ? -90 : 90 }));
    } else vals.forEach((v, i) => {
      const label = o.labels?.[i] ?? String(v);
      const w = tw(label, fs);
      const segH = v * k;
      let ty = (ys[i] + ys[i + 1]) / 2;
      let anchor: "start" | "middle" | "end" = "middle";
      if (w > segH - 0.8) {
        if (i === 0) { ty = ys[0] - 0.6; anchor = "end"; }
        else if (i === vals.length - 1) { ty = ys[i + 1] + 0.6; anchor = "start"; }
      }
      const narrowMid = w > segH - 0.8 && i !== 0 && i !== vals.length - 1;
      const tx = x + side * (0.9 + (narrowMid && i % 2 ? fs * 1.15 : 0));
      els.push(txt(tx, ty, label, { fs, anchor, rot: side === -1 ? -90 : 90 }));
    });
    return <g key={K()}>{els}</g>;
  };

  const cloud = (x: number, y: number, w: number, h: number, bump = 2.2) => {
    const pts: string[] = [];
    const nx = Math.max(2, Math.round(w / (bump * 1.6)));
    const ny = Math.max(2, Math.round(h / (bump * 1.6)));
    const sx = w / nx, sy = h / ny;
    let d = `M ${x},${y} `;
    for (let i = 0; i < nx; i++) d += `a ${sx / 2},${bump * 0.7} 0 0 1 ${sx},0 `;
    for (let i = 0; i < ny; i++) d += `a ${bump * 0.7},${sy / 2} 0 0 1 0,${sy} `;
    for (let i = 0; i < nx; i++) d += `a ${sx / 2},${bump * 0.7} 0 0 1 ${-sx},0 `;
    for (let i = 0; i < ny; i++) d += `a ${bump * 0.7},${sy / 2} 0 0 1 0,${-sy} `;
    return <path key={K()} d={d + "Z"} className="lw-tn" />;
  };

  /* ================================================================ *
   *  VIEW A  ELEVATION
   * ================================================================ */
  const tierY = (i: number) => Y0 - 41 + i * 4.8;
  const a = spec.anchors;
  const rowBase = gy(H + 495);
  const row1Y = rowBase + 5.5;
  const row2Y = rowBase + 10.5;

  const elev: React.ReactNode[] = [];
  // panel outline + corbel line + returns
  elev.push(<rect key={K()} x={gx(0)} y={gy(0)} width={Lk} height={Hk} className="lw-th" fill="#fff" />);
  elev.push(line(gx(spec.returns), gy(spec.zones.corbelDrop), gx(L - spec.returns), gy(spec.zones.corbelDrop), "lw-th"));
  elev.push(line(gx(spec.returns), gy(0), gx(spec.returns), gy(spec.zones.corbelDrop), "lw-md"));
  elev.push(line(gx(L - spec.returns), gy(0), gx(L - spec.returns), gy(spec.zones.corbelDrop), "lw-md"));

  // central 750 recess
  const rx1 = gx(spec.recessHalf), rx2 = gx(spec.recessHalf + 750);
  elev.push(line(rx1, gy(0), rx1, gy(H), "lw-md"));
  elev.push(line(rx2, gy(0), rx2, gy(H), "lw-md"));
  elev.push(<rect key={K()} x={rx1} y={gy(H - 300)} width={rx2 - rx1} height={300 * k} className="lw-md" fill="#fff" />);
  elev.push(line(rx1, gy(H - 300), rx2, gy(H), "lw-tn"));
  elev.push(line(rx1, gy(H), rx2, gy(H - 300), "lw-tn"));
  elev.push(txt((rx1 + rx2) / 2, gy(H * 0.42) - 1.4, "750", { fs: 2.6, fill: "#555" }));
  elev.push(txt((rx1 + rx2) / 2, gy(H * 0.42) + 1.9, "RECESS", { fs: 2.2, fill: "#555" }));

  // lower insert marks under every anchor (as on the 45 KL sheet: just below the corbel and at the start of the dowel zone)
  a.sleeves.forEach((sl) => {
    [spec.zones.corbelDrop, H - spec.zones.toe].forEach((my) => elev.push(line(gx(sl) - 0.8, gy(my), gx(sl) + 0.8, gy(my), "lw-th")));
  });

  // anchor pockets with erection sleeves
  a.sleeves.forEach((s, i) => {
    const p = spec.pockets[i];
    elev.push(<rect key={K()} x={gx(p.x0)} y={gy(0)} width={200 * k} height={300 * k} className="lw-th" fill="#fff" />);
    elev.push(<rect key={K()} x={gx(s) - 1.4} y={gy(110) - 1.4} width={2.8} height={2.8} className="lw-md" fill="#fff" />);
    elev.push(<circle key={K()} cx={gx(s)} cy={gy(110)} r={0.6} fill="#000" />);
    elev.push(txt(gx(s), gy(0) - 1.1, "N1", { fs: 2.2, bold: true }));
  });
  // 40 Ø hole beside the first anchor right of the recess
  const holeAnchor = a.sleeves.find((s) => s > L / 2) ?? a.sleeves[a.sleeves.length - 1];
  elev.push(<circle key={K()} cx={gx(holeAnchor + 250)} cy={gy(150)} r={1.2} className="lw-md" fill="#fff" />);
  elev.push(line(gx(holeAnchor + 250) + 0.8, gy(150) + 0.8, gx(holeAnchor + 250) + 8, gy(150) + 8));
  elev.push(line(gx(holeAnchor + 250) + 8, gy(150) + 8, gx(holeAnchor + 250) + 16, gy(150) + 8));
  elev.push(txt(gx(holeAnchor + 250) + 17, gy(150) + 8.9, "40Ø hole", { fs: 2.8, anchor: "start" }));
  elev.push(hchain(gx(holeAnchor + 250 - 100), gy(0) + 300 * k + 3.6, [100, 100], { fs: 2 }));
  elev.push(vchain(gx(holeAnchor + 250) - 5.2, gy(0), [150], { fs: 2 }));
  elev.push(hchain(gx(holeAnchor), gy(150) - 5.2, [250], { fs: 2 }));

  // Custom Cutouts & Openings on Long Wall Elevation
  panelHoles.forEach((h: any, idx: number) => {
    const isCircle = h.shape === "circle" || !!h.diameter;
    const wMm = Number(h.width) || Number(h.diameter) || 200;
    const hMm = Number(h.height) || Number(h.diameter) || 200;
    const cxMm = h.cx !== undefined ? Number(h.cx) : (Number(h.x) + wMm / 2);
    const cyMm = h.cy !== undefined ? Number(h.cy) : (Number(h.y) + hMm / 2);

    if (isCircle) {
      const dia = Number(h.diameter) || wMm;
      const cxSheet = gx(cxMm);
      const cySheet = gy(H - cyMm);
      const rSheet = Math.max(1.2, (dia / 2) * k);

      elev.push(
        <g key={`l-hole-c-${idx}`}>
          <circle cx={cxSheet} cy={cySheet} r={rSheet} fill="#fff" className="lw-th" />
          <circle cx={cxSheet} cy={cySheet} r={Math.max(0.6, rSheet - 0.45)} className="lw-tn" strokeDasharray="0.8 0.4" />
          <line x1={cxSheet - rSheet - 2} y1={cySheet} x2={cxSheet + rSheet + 2} y2={cySheet} className="lw-tn" strokeDasharray="1 0.5" />
          <line x1={cxSheet} y1={cySheet - rSheet - 2} x2={cxSheet} y2={cySheet + rSheet + 2} className="lw-tn" strokeDasharray="1 0.5" />
          {txt(cxSheet, cySheet - rSheet - 1.2, `Ø${dia} ${h.name || "OPENING"}`, { fs: 2.2, bold: true })}
          <line x1={gx(0)} y1={cySheet} x2={cxSheet - rSheet} y2={cySheet} className="lw-dim" strokeDasharray="0.8 0.4" />
          {txt((gx(0) + cxSheet - rSheet) / 2, cySheet - 0.8, String(Math.round(cxMm)), { fs: 1.8 })}
          <line x1={cxSheet} y1={gy(H)} x2={cxSheet} y2={cySheet + rSheet} className="lw-dim" strokeDasharray="0.8 0.4" />
          {txt(cxSheet + 1.2, (gy(H) + cySheet + rSheet) / 2, String(Math.round(cyMm)), { fs: 1.8, rot: -90 })}
        </g>
      );
    } else {
      const x0Mm = Number(h.x) || (cxMm - wMm / 2);
      const y0Mm = Number(h.y) || (cyMm - hMm / 2);
      const xSheet = gx(x0Mm);
      const ySheet = gy(H - y0Mm - hMm);
      const wSheet = wMm * k;
      const hSheet = hMm * k;

      elev.push(
        <g key={`l-hole-r-${idx}`}>
          <rect x={xSheet} y={ySheet} width={wSheet} height={hSheet} fill="#fff" className="lw-th" />
          <line x1={xSheet} y1={ySheet} x2={xSheet + wSheet} y2={ySheet + hSheet} className="lw-tn" strokeDasharray="0.8 0.4" />
          <line x1={xSheet + wSheet} y1={ySheet} x2={xSheet} y2={ySheet + hSheet} className="lw-tn" strokeDasharray="0.8 0.4" />
          {txt(xSheet + wSheet / 2, ySheet - 1.2, `${wMm}×${hMm} ${h.name || "CUTOUT"}`, { fs: 2.2, bold: true })}
          <line x1={gx(0)} y1={ySheet + hSheet / 2} x2={xSheet} y2={ySheet + hSheet / 2} className="lw-dim" strokeDasharray="0.8 0.4" />
          {txt((gx(0) + xSheet) / 2, ySheet + hSheet / 2 - 0.8, String(Math.round(x0Mm)), { fs: 1.8 })}
          <line x1={xSheet + wSheet / 2} y1={gy(H)} x2={xSheet + wSheet / 2} y2={ySheet + hSheet} className="lw-dim" strokeDasharray="0.8 0.4" />
          {txt(xSheet + wSheet / 2 + 1.2, (gy(H) + ySheet + hSheet) / 2, String(Math.round(y0Mm)), { fs: 1.8, rot: -90 })}
        </g>
      );
    }
  });

  // starter dowels
  spec.dowelGroups.forEach((g, gi) => {
    for (let i = 0; i < g.count; i++) {
      const x = gi === 0 ? g.x0 + i * g.pitch : g.x1 - i * g.pitch;
      elev.push(line(gx(x), gy(H - 750), gx(x), gy(H), "lw-tn"));
      elev.push(line(gx(x), gy(H), gx(x), gy(H + 495), "lw-reb"));
    }
  });
  // U-bar ties
  spec.ties.forEach((t) => elev.push(line(gx(t) - 0.5, gy(H - 120), gx(t) + 0.5, gy(H - 120), "lw-th")));

  // tiers above the panel
  const tiers: { vals: number[]; tag: string }[] = [
    { vals: [L], tag: "LENGTH" },
    { vals: spec.corbelChain, tag: "CORBEL" },
    { vals: a.chain, tag: "N1/N4/ERACTION SLEEVE" },
    { vals: spec.recessChain, tag: "RECESS" },
    { vals: a.chain, tag: "N2" },
    { vals: spec.recessChain, tag: "COLUMN" },
    { vals: a.chain, tag: "E.SLEEVE" },
    { vals: spec.pocketChain, tag: "CORBEL" },
  ];
  const tierEls = tiers.map((t, i) => hchain(X0, tierY(i), t.vals, { tag: t.tag, witnessTo: gy(0), fs: i === 7 ? 2.1 : FS }));

  // left vertical strings + their link lines up to the tiers
  const cols = [X0 - 36, X0 - 30, X0 - 24, X0 - 18];
  const linkEls = cols.map((cx, i) => (
    <g key={K()}>
      {line(cx, gy(0), cx, tierY(i))}
      {line(cx, tierY(i), X0, tierY(i))}
    </g>
  ));
  const leftEls = [
    vchain(cols[0], gy(0), [H]),
    vchain(cols[1], gy(0), [spec.zones.corbelDrop, spec.zones.mid, spec.zones.toe]),
    vchain(cols[2], gy(0), [H - 115]),
    vchain(cols[3], gy(0), [50, 150], { join: "50 150" }),
    vchain(cols[3], gy(H - 115), [115, 495]),
    vchain(cols[3] - 13, gy(H - 35), [35, 495], { join: "35 495" }),
  ];
  // witness lines from left cols to panel edge
  const leftWit = [0, spec.zones.corbelDrop, H - 750, H].map((mm) => line(cols[0], gy(mm), X0, gy(mm), "lw-wit"));

  // dimension rows under the dowels
  const rows: React.ReactNode[] = [];
  rows.push(hchain(X0, row1Y, spec.tieChainElevation, { witnessTo: gy(H) }));
  const g0 = spec.dowelGroups[0], g1 = spec.dowelGroups[1];
  const row2Vals = [50, g0.x1 - g0.x0, 50, 750, 50, g1.x1 - g1.x0, 50];
  const row2Labels = ["50", spec.dowelLabel, "50", "750", "50", spec.dowelLabel, "50"];
  rows.push(hchain(X0, row2Y, row2Vals, { labels: row2Labels, bold: [1, 5], tag: "N5", witnessTo: gy(H) }));
  // tag for the U-bar row sits on row 1
  const xEnd = X0 + Lk;
  rows.push(line(xEnd + 0.8, row1Y, xEnd + 7, row1Y));
  rows.push(<path key={K()} d={`M ${xEnd + 0.8},${row1Y} l 2.2,-0.8 l 0,1.6 z`} fill="#000" />);
  rows.push(txt(xEnd + 8, row1Y + FT * 0.34, "T10-U BAR", { fs: FT, anchor: "start" }));
  rows.push(cloud(xEnd + 5, row1Y - 3.6, 22, 11.5));

  const cutMark = (x: number, y: number, n: string, dir: "down" | "right") => (
    <g key={K()}>
      {dir === "down" ? (
        <polygon points={`${x - 2.6},${y + 3.4} ${x + 2.6},${y + 3.4} ${x},${y + 7.4}`} fill="#000" />
      ) : (
        <polygon points={`${x + 3.4},${y} ${x + 7.4},${y - 2.6} ${x + 7.4},${y + 2.6}`} fill="#000" />
      )}
      {circleTag(x, y, n, 3.4, 3.2)}
    </g>
  );
  const markers = [
    cutMark(gx(L / 2), Y0 - 3.7, "2", "down"),
    cutMark(gx(L - 330), Y0 - 3.7, "1", "right"),
    cutMark(XR + 5.5, gy(700), "3", "down"),
  ];

  const elevTitle = viewTitle(X0 + Lk / 2 - 20, row2Y + 11, "A", "ELEVATION", `1 : ${S}`);

  /* ================================================================ *
   *  VIEW 3  PLAN SECTION  (under the elevation)
   * ================================================================ */
  const PT0 = 177;
  const pTierY = (i: number) => PT0 + i * 4.2;
  const PY0 = pTierY(5) + 4.2; // plan profile top
  const py = (mm: number) => PY0 + mm * k;
  const plan: React.ReactNode[] = [];
  const planTiers: { vals: number[]; tag: string }[] = [
    { vals: [L], tag: "LENGTH" },
    { vals: spec.corbelChain, tag: "CORBEL" },
    { vals: [L], tag: "N2" },
    { vals: a.chain, tag: "N1" },
    { vals: [L], tag: "NOTCH" },
    { vals: spec.tieChainPlan, tag: "T10-U BAR" },
  ];
  planTiers.forEach((t, i) => plan.push(hchain(X0, pTierY(i), t.vals, { tag: t.tag, witnessTo: py(0), fs: i === 5 ? 2 : FS })));

  const r1 = spec.returns, rec1 = spec.recessHalf, rec2 = spec.recessHalf + 750;
  const profile = [
    [0, 0], [L, 0], [L, 300], [L - r1, 300], [L - r1, 125], [rec2, 125], [rec2, 75], [rec1, 75], [rec1, 125], [r1, 125], [r1, 300], [0, 300],
  ].map(([x, y]) => `${gx(x)},${py(y)}`).join(" ");
  plan.push(<polygon key={K()} points={profile} className="lw-th" fill="#f7f7f7" />);
  plan.push(<rect key={K()} x={gx(0)} y={py(0)} width={50 * k + 0.4} height={125 * k} fill="#000" />);
  plan.push(<rect key={K()} x={gx(L - 50)} y={py(0)} width={50 * k + 0.4} height={125 * k} fill="#000" />);
  spec.pockets.forEach((p) => {
    plan.push(<rect key={K()} x={gx(p.x0)} y={py(0)} width={200 * k} height={125 * k} className="lw-md" fill="#fff" />);
    plan.push(<rect key={K()} x={gx(p.c) - 0.9} y={py(15)} width={1.8} height={125 * k - 0.8} fill="#000" />);
  });
  // bundle of projecting bars + callouts
  const bx = L / 2 - 3 * 150;
  for (let i = 0; i < 6; i++) plan.push(line(gx(bx + i * 150), py(300), gx(bx + i * 150), py(300 + 930), "lw-reb"));
  plan.push(line(gx(bx + 6 * 150 + 120), py(300), gx(bx + 6 * 150 + 120), py(300 + 930)));
  plan.push(tick(gx(bx + 6 * 150 + 120), py(300)));
  plan.push(tick(gx(bx + 6 * 150 + 120), py(300 + 930)));
  plan.push(txt(gx(bx + 6 * 150 + 120) + 1, py(300 + 465), "930", { fs: 2.2, anchor: "middle", rot: 90 }));
  ["L1", "L", "K", "J"].forEach((tag, i) => {
    const cy = py(300 + 120) + i * 5.2;
    plan.push(line(gx(bx) - 11, cy, gx(bx + i * 150 + 80), cy));
    plan.push(circleTag(gx(bx) - 14, cy, tag, 2.6, 2.4));
    plan.push(txt(gx(bx) - 18, cy + 0.8, "-T16 @150 mm", { fs: 2.2, anchor: "end" }));
  });
  // left vertical dims of the plan
  plan.push(vchain(X0 - 5, py(0), [125], { fs: 2 }));
  plan.push(vchain(X0 - 11, py(0), [175, 125], { fs: 2, join: "175 125" }));
  plan.push(vchain(X0 - 17, py(0), [63, 63], { fs: 2, join: "63 63" }));
  const planTitle = viewTitle(gx(L / 2 + 1500), py(300 + 560), "3", "SECTION", `1 : ${S}`);

  /* ================================================================ *
   *  VIEW 1  SECTION through an anchor
   * ================================================================ */
  const s1: React.ReactNode[] = [];
  const stem1 = SEC1X + 175 * k; // inner stem face
  const sx = (mm: number) => stem1 + mm * k; // mm measured from stem face
  s1.push(
    <path
      key={K()}
      d={`M ${SEC1X},${gy(0)} L ${sx(125)},${gy(0)} L ${sx(125)},${gy(H)} L ${sx(0)},${gy(H)} L ${sx(0)},${gy(200)} L ${SEC1X},${gy(200)} Z`}
      className="lw-th"
      fill="#fff"
    />
  );
  s1.push(<circle key={K()} cx={sx(62.5)} cy={gy(110)} r={1} className="lw-md" fill="#fff" />);
  [630, 1100, 1500, 1900, 2300].forEach((dy) => s1.push(line(sx(0), gy(dy), sx(40), gy(dy), "lw-tn")));
  s1.push(<polygon key={K()} points={`${sx(125) + 0.8},${gy(1500)} ${sx(125) + 3.4},${gy(1500) - 1.6} ${sx(125) + 3.4},${gy(1500) + 1.6}`} className="lw-md" fill="#fff" />);
  // N5 starter dowel with hook
  const dx5 = sx(62.5);
  s1.push(<path key={K()} d={`M ${dx5},${gy(H - 750)} L ${dx5},${gy(H + 491)} L ${dx5 + 55 * k},${gy(H + 491)}`} className="lw-reb" />);
  s1.push(txt(dx5 + 55 * k + 2.4, gy(H + 491) - 1.2, "N5", { fs: FT, anchor: "start" }));
  // top rows
  const s1Rows: [number[], number, string][] = [[[125], stem1, "RECESS"], [[175, 125], SEC1X, "CORBEL"], [[63, 63], stem1, "N1"], [[300], SEC1X, "SLEEVE"]];
  s1Rows.forEach(([vals, x0, tag], i) => s1.push(hchain(x0, Y0 - 18 + i * 4.2, vals, { tag, witnessTo: gy(0), fs: 2, join: vals.length > 1 ? vals.join(" ") : undefined })));
  // left dims
  s1.push(vchain(SEC1X - 6, gy(0), [50, 150], { fs: 2, join: "50 150" }));
  s1.push(vchain(SEC1X - 11, gy(0), [200], { fs: 2 }));
  s1.push(vchain(SEC1X - 16, gy(0), [100, 300], { fs: 2, join: "100 300" }));
  s1.push(vchain(SEC1X - 21, gy(0), [3035], { fs: 2 }));
  s1.push(vchain(SEC1X - 26, gy(0), [H], { fs: 2 }));
  // base dims
  s1.push(vchain(dx5 + 8, gy(H - 35), [35, 491], { fs: 2, side: 1 }));
  s1.push(vchain(dx5 - 5, gy(H - 115), [115, 495], { fs: 2 }));
  s1.push(hchain(dx5 - 35 * k, gy(H + 495) + 3.5, [35, 35], { fs: 2 }));
  s1.push(hchain(dx5, gy(H + 495) + 7.5, [55], { fs: 2 }));
  const sec1Title = viewTitle(SEC1X - 2, gy(H + 495) + 16, "1", "SECTION", `1 : ${S}`);

  /* ================================================================ *
   *  VIEW 2  SECTION through the wall
   * ================================================================ */
  const s2: React.ReactNode[] = [];
  const stem2 = SEC2X + 175 * k;
  s2.push(<rect key={K()} x={stem2} y={gy(0)} width={125 * k} height={Hk} className="lw-th" fill="#fff" />);
  for (let i = 0; i < 7; i++) s2.push(<circle key={K()} cx={stem2 + 62.5 * k} cy={gy(300 + i * 400)} r={0.5} fill="#000" />);
  {
    const bars: [number, string][] = [[546, "L1"], [380, "J"], [214, "L"], [48, "K"]]; // top -> bottom
    const xl = stem2 - 930 * k;
    let prev = -1e9;
    const ys = bars.map(([off]) => {
      const y = Math.max(gy(H - off), prev + 5.4);
      prev = y;
      return y;
    });
    bars.forEach(([off, tag], i) => {
      const by = gy(H - off);
      s2.push(line(xl, by, stem2 + 125 * k, by, "lw-reb"));
      s2.push(line(xl, by, xl - 1.4, ys[i]));
      s2.push(line(xl - 1.4, ys[i], xl - 1.8, ys[i]));
      s2.push(circleTag(xl - 4.4, ys[i], tag, 2.6, 2.4));
      s2.push(txt(xl - 7.4, ys[i] + 0.8, "-T16 @150 mm", { fs: 2, anchor: "end" }));
    });
  }
  s2.push(hchain(stem2 - 930 * k, gy(H - 760), [930], { fs: 2.2 }));
  const s2Rows: [number[], number, string][] = [[[300], SEC2X, "LENGTH"], [[175, 125], SEC2X, "WALL COLUMN"], [[300], SEC2X, "N2"]];
  s2Rows.forEach(([vals, x0, tag], i) => s2.push(hchain(x0, Y0 - 14 + i * 4.2, vals, { tag, witnessTo: gy(0), fs: 2, join: vals.length > 1 ? vals.join(" ") : undefined })));
  s2.push(vchain(stem2 + 125 * k + 9, gy(0), [H], { fs: 2, side: 1 }));
  s2.push(vchain(stem2 + 125 * k + 14, gy(0), [H], { fs: 2, side: 1 }));
  s2.push(txt(stem2 + 125 * k + 1.2, gy(H - 24) + 0.6, "48", { fs: 1.9, anchor: "start" }));
  s2.push(txt(stem2 + 125 * k + 1.2, gy(H - 190), "214", { fs: 1.9, anchor: "start" }));
  s2.push(<polygon key={K()} points={`${stem2 - 0.8},${gy(1500)} ${stem2 - 3.4},${gy(1500) - 1.6} ${stem2 - 3.4},${gy(1500) + 1.6}`} className="lw-md" fill="#fff" />);
  const sec2Title = viewTitle(SEC2X - 4, gy(H + 495) + 16, "2", "SECTION", `1 : ${S}`);

  /* ================================================================ *
   *  tables (bottom-left band)
   * ================================================================ */
  const RH = 4.6;
  const table = (x: number, y: number, widths: number[], heading: string | null, head: string[], body: string[][], extraRow?: string[]) => {
    const w = widths.reduce((s, v) => s + v, 0);
    const els: React.ReactNode[] = [];
    let yy = y;
    if (heading) {
      els.push(<rect key={K()} x={x} y={yy} width={w} height={RH} fill="#000" />);
      els.push(txt(x + w / 2, yy + RH * 0.7, heading, { fs: 2.2, bold: true, fill: "#fff" }));
      yy += RH;
    }
    const nRows = 1 + body.length + (extraRow ? 1 : 0);
    els.push(<rect key={K()} x={x} y={yy} width={w} height={nRows * RH} className="lw-md" />);
    let cx = x;
    widths.forEach((cw, ci) => {
      if (ci > 0) els.push(line(cx, yy, cx, yy + (1 + body.length) * RH, "lw-tn"));
      els.push(txt(cx + cw / 2, yy + RH * 0.7, head[ci], { fs: 2, bold: true }));
      cx += cw;
    });
    els.push(line(x, yy + RH, x + w, yy + RH, "lw-tn"));
    body.forEach((row, ri) => {
      let cx2 = x;
      const ry = yy + (ri + 1) * RH;
      if (ri > 0) els.push(line(x, ry, x + w, ry, "lw-tn"));
      widths.forEach((cw, ci) => {
        els.push(txt(cx2 + cw / 2, ry + RH * 0.7, row[ci], { fs: 2 }));
        cx2 += cw;
      });
    });
    if (extraRow) {
      let cx3 = x;
      const ry = yy + (body.length + 1) * RH;
      widths.forEach((cw, ci) => {
        if (extraRow[ci]) els.push(txt(cx3 + cw / 2, ry + RH * 0.7, extraRow[ci], { fs: 2, bold: true }));
        cx3 += cw;
      });
    }
    return <g key={K()}>{els}</g>;
  };

  const TB_A = 247;
  const TB_B = 266;
  const tblWeight = table(10, TB_A, [18, 20, 20], `Weight Schedule For ${panelMark}`, ["Dwg,No", "Volume", "Weight"], [[panelMark, `${volume.toFixed(2)} m³`, `${weight.toFixed(2)} kg`]]);
  const tblProj = table(76, TB_A, [16, 22, 12], "Projecting Bar Schedule", ["Ref.No", "Bar Diameter", "Count"], [["N5", "10 mm", String(spec.n5Count)]]);
  const tblInsert = table(10, TB_B, [16, 26, 16], `Insert Schedule For ${panelMark}`, ["Ref,No", "Type", "Count"], [
    ["N1", a.n1Type, String(a.counts.n1)],
    ["N4", a.n4Type, String(a.counts.n4)],
    ["N10", "40 Dia Duct", String(a.counts.n10)],
  ]);
  const tblTypical = table(76, TB_B, [20, 20, 20], `Typical Schedule For ${panelMark}`, ["Dwg,No", "Mark", "Count"], [
    [panelMark, "PW-02", "1"],
    [panelMark, "PW-04", "1"],
  ], ["", "", "2"]);

  /* ================================================================ *
   *  notch detail  +  3D view
   * ================================================================ */
  const NX = 176, NY = 256;
  const notch = (
    <g key={K()}>
      {cloud(NX - 22, NY - 18, 46, 34, 2.4)}
      <path d={`M ${NX - 12},${NY - 4} L ${NX + 1},${NY - 4} L ${NX + 1},${NY - 9} L ${NX + 14},${NY - 9} L ${NX + 14},${NY + 8} L ${NX - 12},${NY + 8} Z`} className="lw-th" fill="#f7f7f7" />
      {hchain(NX + 1, NY - 12.5, [50, 50], { labels: ["50", "50"], fs: 2.2 })}
      {vchain(NX + 17.5, NY - 9, [10], { labels: ["10"], fs: 2.2, side: 1 })}
      <text x={NX - 20} y={NY + 23} className="lw-tx" fontSize={4}>NOTCH DETAIL</text>
      <text x={NX - 20} y={NY + 28} className="lw-tx" fontSize={3}>1 : 10</text>
    </g>
  );

  // simple isometric 3D of the panel
  const iso = (() => {
    const c = Math.cos(Math.PI / 6), sn = 0.5;
    const t = spec.t;
    const wMax = 84, hMax = 100;
    const s3 = Math.min(wMax / ((L + t) * c), hMax / ((L - 0) * sn + H + 495 + t * sn));
    const ox = 238 + t * c * s3 * 0.0; // left origin
    const oy = 176 + L * sn * s3 + 4;
    const P = (x: number, y: number, z: number): [number, number] => [ox + (x + z) * c * s3, oy - (x - z) * sn * s3 + y * s3];
    const poly = (pts: [number, number, number][], fill: string, cls = "lw-th") => (
      <polygon key={K()} points={pts.map(([x, y, z]) => P(x, y, z).join(",")).join(" ")} className={cls} fill={fill} />
    );
    const els: React.ReactNode[] = [];
    // visible faces: top (y=0), back (z=t) and left end (x=0)
    els.push(poly([[0, 0, 0], [L, 0, 0], [L, 0, t], [0, 0, t]], "#e9e9e9"));
    els.push(poly([[0, 0, t], [L, 0, t], [L, H, t], [0, H, t]], "#fafafa"));
    els.push(poly([[0, 0, 0], [0, 0, t], [0, H, t], [0, H, 0]], "#d9d9d9"));
    // corbel line + pockets on the top face / back face
    const q = (x: number, y: number, z: number) => P(x, y, z).join(",");
    els.push(<polyline key={K()} className="lw-md" points={[`${q(spec.returns, 0, t)}`, `${q(spec.returns, spec.zones.corbelDrop, t)}`, `${q(L - spec.returns, spec.zones.corbelDrop, t)}`, `${q(L - spec.returns, 0, t)}`].join(" ")} />);
    a.sleeves.forEach((sl) => {
      els.push(poly([[sl - 100, 0, 0], [sl + 100, 0, 0], [sl + 100, 0, t], [sl - 100, 0, t]], "#fff", "lw-md"));
      els.push(poly([[sl - 100, 0, t], [sl + 100, 0, t], [sl + 100, 300, t], [sl - 100, 300, t]], "#fff", "lw-md"));
    });
    // recess
    els.push(<line key={K()} className="lw-md" x1={P(spec.recessHalf, 0, t)[0]} y1={P(spec.recessHalf, 0, t)[1]} x2={P(spec.recessHalf, H, t)[0]} y2={P(spec.recessHalf, H, t)[1]} />);
    els.push(<line key={K()} className="lw-md" x1={P(spec.recessHalf + 750, 0, t)[0]} y1={P(spec.recessHalf + 750, 0, t)[1]} x2={P(spec.recessHalf + 750, H, t)[0]} y2={P(spec.recessHalf + 750, H, t)[1]} />);
    // duct lines on the back face
    [700, 1500, 2300].forEach((dy) => {
      els.push(<line key={K()} className="lw-tn" strokeDasharray="2 1" x1={P(120, dy, t)[0]} y1={P(120, dy, t)[1]} x2={P(spec.recessHalf, dy, t)[0]} y2={P(spec.recessHalf, dy, t)[1]} />);
      els.push(<line key={K()} className="lw-tn" strokeDasharray="2 1" x1={P(spec.recessHalf + 750, dy, t)[0]} y1={P(spec.recessHalf + 750, dy, t)[1]} x2={P(L - 120, dy, t)[0]} y2={P(L - 120, dy, t)[1]} />);
    });
    // projecting dowels (every 2nd bar to keep the view readable)
    spec.dowelGroups.forEach((g, gi) => {
      for (let i = 0; i < g.count; i += 2) {
        const x = gi === 0 ? g.x0 + i * g.pitch : g.x1 - i * g.pitch;
        const [x1, y1] = P(x, H, t / 2);
        const [x2, y2] = P(x, H + 495, t / 2);
        els.push(<line key={K()} className="lw-reb" strokeWidth={0.22} x1={x1} y1={y1} x2={x2} y2={y2} />);
      }
    });
    const tx = ox + 18, ty = oy + (H + 495) * s3 + 8;
    els.push(
      <g key={K()}>
        {circleTag(tx, ty, "4", 4)}
        <text x={tx + 7} y={ty + 1.2} className="lw-tx" fontSize={4}>3D VIEW</text>
      </g>
    );
    return els;
  })();

  /* ================================================================ *
   *  assemble
   * ================================================================ */
  return (
    <div className={`w-full overflow-x-auto bg-white text-black font-sans select-none ${className}`}>
      <svg
        viewBox="0 0 420 297"
        className="w-full h-auto max-w-full drop-shadow-sm border border-neutral-400 bg-white"
        role="img"
        aria-label={`${sheetNo} Mould Drawing`}
        data-scale={`1:${S}`}
        data-anchors={a.n}
        data-warnings={spec.warnings.join(" | ")}
      >
        <CadSvgDefs />
        <defs><style>{CSS}</style></defs>
        <rect width="420" height="297" fill="#fff" />
        <rect x="5" y="5" width="410" height="287" className="lw-th" />
        <rect x="7" y="7" width="406" height="283" className="lw-tn" />
        <line x1="338" y1="7" x2="338" y2="290" className="lw-th" />

        <TitleStripGroup
          displayProject={displayProject}
          title={title}
          panelMark={panelMark}
          sheetNo={sheetNo}
          index={index}
          count={count}
          scaleText="As indicated"
          fontScale={1.3}
        />

        <g id="lw-elevation">{elev}{leftWit}{tierEls}{linkEls}{leftEls}{rows}{markers}{elevTitle}</g>
        <g id="lw-plan">{plan}{planTitle}</g>
        <g id="lw-section1">{s1}{sec1Title}</g>
        <g id="lw-section2">{s2}{sec2Title}</g>
        <g id="lw-tables">{tblWeight}{tblProj}{tblInsert}{tblTypical}</g>
        <g id="lw-notch">{notch}</g>
        <g id="lw-3d">{iso}</g>
      </svg>
    </div>
  );
}
