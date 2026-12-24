import React from "react";
import type { Sheet, TitleBlock, Revision } from "@/lib/sheets";
import type { Run } from "@/lib/engine";
import { isCustomizedTank } from "@/lib/products/tank-drawings-registry";

export interface PrecastPanelMouldDrawingProps {
  sheet: Sheet;
  title?: TitleBlock;
  r?: Run;
  revisions?: Revision[];
  index?: number;
  count?: number;
  className?: string;
}

/**
 * Common CAD SVG styles & defs for A3 landscape sheets
 */
function CadSvgDefs() {
  return (
    <defs>
      <style>{`
        .cad-thick { stroke: #000; stroke-width: 0.45; stroke-linecap: round; stroke-linejoin: round; fill: none; }
        .cad-medium { stroke: #000; stroke-width: 0.3; stroke-linecap: round; stroke-linejoin: round; fill: none; }
        .cad-thin { stroke: #111; stroke-width: 0.16; stroke-linecap: round; stroke-linejoin: round; fill: none; }
        .cad-dim { stroke: #222; stroke-width: 0.14; stroke-linecap: round; stroke-linejoin: round; fill: none; }
        .cad-rebar { stroke: #000; stroke-width: 0.35; stroke-linecap: round; stroke-linejoin: round; fill: none; }
        .cad-txt { font-family: 'Segoe UI', Arial, sans-serif; fill: #000; }
        .cad-txt-dim { font-family: 'Segoe UI', Arial, sans-serif; font-size: 2.1px; fill: #000; text-anchor: middle; }
        .cad-txt-tag { font-family: 'Segoe UI', Arial, sans-serif; font-size: 2px; font-weight: bold; fill: #000; }
        .cad-hdr { font-family: 'Segoe UI', Arial, sans-serif; font-size: 2.5px; font-weight: bold; fill: #000; }
        .cad-tbl-th { font-family: 'Segoe UI', Arial, sans-serif; font-size: 1.8px; font-weight: bold; fill: #000; text-anchor: middle; }
        .cad-tbl-td { font-family: 'Segoe UI', Arial, sans-serif; font-size: 1.7px; fill: #000; text-anchor: middle; }
      `}</style>
      <marker
        id="dim-slash"
        viewBox="-2 -2 4 4"
        refX="0"
        refY="0"
        markerWidth="3"
        markerHeight="3"
      >
        <line x1="-1.4" y1="1.4" x2="1.4" y2="-1.4" stroke="#000" strokeWidth="0.32" strokeLinecap="round" />
      </marker>
    </defs>
  );
}

/**
 * Renders the Right Title Block strip (X=338 to 413) matching client standard
 */
function TitleStripGroup({
  displayProject,
  title,
  panelMark,
  sheetNo,
  index,
  count,
  scaleText,
}: {
  displayProject: string;
  title?: TitleBlock;
  panelMark: string;
  sheetNo: string;
  index: number;
  count: number;
  scaleText: string;
}) {
  return (
    <g transform="translate(338, 7)">
      {/* PROJECT */}
      <line x1="0" y1="18" x2="75" y2="18" className="cad-thin" />
      <text x="3" y="5" className="cad-txt" fontSize="2.5" fontWeight="bold">PROJECT -:</text>
      <text x="3" y="10" className="cad-txt" fontSize="2.2" fontWeight="bold">{displayProject}</text>
      {title?.project && (
        <text x="3" y="14" className="cad-txt" fontSize="1.8" fill="#555">{title.project}</text>
      )}

      {/* GENERAL NOTES */}
      <line x1="0" y1="52" x2="75" y2="52" className="cad-thin" />
      <text x="3" y="23" className="cad-txt" fontSize="2.4" fontWeight="bold" textDecoration="underline">GENERAL NOTES:</text>
      <text x="3" y="28.5" className="cad-txt" fontSize="1.9">1.   COVER = 40mm</text>
      <text x="3" y="34" className="cad-txt" fontSize="1.9">2.   CONCRETE GRADE = M40</text>
      <text x="3" y="39.5" className="cad-txt" fontSize="1.9">3.   STEEL GRADE = Fe500</text>
      <text x="3" y="45" className="cad-txt" fontSize="1.9">4.   ALL DIMENSIONS ARE IN mm.</text>

      {/* CONTRACTOR */}
      <line x1="0" y1="84" x2="75" y2="84" className="cad-thin" />
      <text x="3" y="57" className="cad-txt" fontSize="2.3" fontWeight="bold">CONTRACTOR -:</text>
      <text x="12" y="62" className="cad-txt" fontSize="2.2" fontWeight="bold">
        {title?.contractor && title.contractor !== "Aurora Precast Systems" ? title.contractor : "VME PRECAST PRODUCTS"}
      </text>
      <text x="12" y="66.5" className="cad-txt" fontSize="1.7">124, Eraiyur Road, Vallam (A) Village,</text>
      <text x="12" y="70.5" className="cad-txt" fontSize="1.7">Sriperumbudur, Kanchipuram-602105,</text>
      <text x="12" y="74.5" className="cad-txt" fontSize="1.7">Tamil Nadu, India Chennai-600 037, India</text>

      {/* STRUCTURAL CONSULTANT */}
      <line x1="0" y1="120" x2="75" y2="120" className="cad-thin" />
      <text x="3" y="89" className="cad-txt" fontSize="2.3" fontWeight="bold">STRUCTURAL CONSULTANT -:</text>
      <text x="12" y="94.5" className="cad-txt" fontSize="2.2" fontWeight="bold">
        {title?.consultant && title.consultant !== "A. Rao & Associates" ? title.consultant : "ES STRUCTURAL CONSULTANT"}
      </text>
      <text x="12" y="99" className="cad-txt" fontSize="1.7">B167, 12th cross street, Jawahar Nagar,</text>
      <text x="12" y="103" className="cad-txt" fontSize="1.7">Palayamkottai, Tirunelveli-627007</text>
      <text x="12" y="107" className="cad-txt" fontSize="1.7">Tel.No: 0462 2553764 / 4950764</text>

      {/* REVISION SCHEDULE TABLE */}
      <line x1="0" y1="178" x2="75" y2="178" className="cad-thin" />
      <line x1="0" y1="184" x2="75" y2="184" className="cad-thin" />
      <line x1="0" y1="190" x2="75" y2="190" className="cad-thin" />
      <text x="37.5" y="182" className="cad-txt" fontSize="2.3" fontWeight="bold" textAnchor="middle">REVISION SCHEDULE</text>

      <text x="4" y="188" className="cad-tbl-th">Rev</text>
      <text x="16" y="188" className="cad-tbl-th">Date</text>
      <text x="44" y="188" className="cad-tbl-th">Description</text>
      <text x="63" y="188" className="cad-tbl-th">Chkd</text>
      <text x="70.5" y="188" className="cad-tbl-th">Appd.</text>
      <line x1="8" y1="184" x2="8" y2="216" className="cad-thin" />
      <line x1="25" y1="184" x2="25" y2="216" className="cad-thin" />
      <line x1="59" y1="184" x2="59" y2="216" className="cad-thin" />
      <line x1="67" y1="184" x2="67" y2="216" className="cad-thin" />

      {[
        { rev: "4", date: "07-10-24", desc: "FOR APPROVAL", chkd: "", appd: "" },
        { rev: "3", date: "07-03-24", desc: "REVISED AS PER CLOUDED", chkd: "MS", appd: "PRC" },
        { rev: "2", date: "27-01-24", desc: "REVISED AS PER CLOUDED", chkd: "CB", appd: "PRC" },
        { rev: "1", date: "12-09-23", desc: "REVISED AS PER CLOUDED", chkd: "CB", appd: "PRC" },
        { rev: "0", date: "11-09-23", desc: "FOR APPROVAL", chkd: "CB", appd: "PRC" },
      ].map((rv, k) => {
        const ry = 190 + k * 5.2;
        return (
          <g key={rv.rev}>
            <line x1="0" y1={ry + 5.2} x2="75" y2={ry + 5.2} className="cad-thin" />
            <text x="4" y={ry + 3.6} className="cad-tbl-td">{rv.rev}</text>
            <text x="16" y={ry + 3.6} className="cad-tbl-td">{rv.date}</text>
            <text x="42" y={ry + 3.6} className="cad-tbl-td" fontSize="1.5">{rv.desc}</text>
            <text x="63" y={ry + 3.6} className="cad-tbl-td">{rv.chkd}</text>
            <text x="71" y={ry + 3.6} className="cad-tbl-td">{rv.appd}</text>
          </g>
        );
      })}

      {/* DRAWING TITLE BOX */}
      <line x1="0" y1="225" x2="75" y2="225" className="cad-thick" />
      <text x="3" y="221" className="cad-txt" fontSize="2.4" fontWeight="bold">DRAWING TITLE -:</text>
      <text x="6" y="231" className="cad-txt" fontSize="3.2" fontWeight="bold">{panelMark} MOULD DRAWING</text>
      <line x1="0" y1="236" x2="75" y2="236" className="cad-thick" />

      {/* METADATA GRID */}
      <line x1="38" y1="236" x2="38" y2="270" className="cad-thin" />
      {[
        [`JOB NO : ${title?.job || "ESP22077"}`, "DRAWN BY:- MN"],
        [`ELEMENT NO : ${panelMark}`, `SHEET SIZE:- ${title?.sheetSize || "A3"}`],
        [`SHEET NO : ${sheetNo}`, `REV.NO:- ${title?.rev || "3"}`],
        [`SCALE : ${scaleText}`, `LEVEL : ${title?.level || ""}`],
      ].map(([col1, col2], i) => {
        const gy = 236 + i * 8.5;
        return (
          <g key={col1}>
            <line x1="0" y1={gy + 8.5} x2="75" y2={gy + 8.5} className="cad-thin" />
            <text x="3" y={gy + 5.5} className="cad-txt" fontSize="2" fontWeight="bold">{col1}</text>
            <text x="41" y={gy + 5.5} className="cad-txt" fontSize="2" fontWeight="bold">{col2}</text>
          </g>
        );
      })}
      <text x="72" y="281" className="cad-txt" fontSize="1.8" textAnchor="end" fill="#555">
        Sheet {index + 1} of {count}
      </text>
    </g>
  );
}

/**
 * LONG WALL MOULD DRAWING ENGINE (PW-02 & PW-04)
 * Faithfully reproduces the 45KL client reference drawing PW-02(M).pdf
 * with 5700mm panel length, 1020/1435/790/1435/1020 corbel profile,
 * 107 starter dowels, 2.74 m3 volume, 6860.25 kg weight, and 1:40 scale.
 */
/**
 * LONG WALL MOULD DRAWING ENGINE (PW-02 & PW-04)
 * Faithfully reproduces the 45KL client reference drawing PW-02(M).pdf
 * with 5700mm panel length, 1020/1435/790/1435/1020 corbel profile,
 * 107 starter dowels, 2.74 m3 volume, 6860.25 kg weight, and 1:40 scale.
 */
function PrecastLongWallMouldSvg({
  sheet,
  title,
  r,
  index = 0,
  count = 1,
  className = "",
}: PrecastPanelMouldDrawingProps) {
  const panelMark = (sheet.element || "PW-02").toUpperCase();
  const sheetNo = sheet.number || `${panelMark}(M)`;

  const inL = Number(r?.inputs?.length) || 6000;
  const inW = Number(r?.inputs?.width) || 2500;
  const inH = Number(r?.inputs?.height) || 3000;
  const inT = Number(r?.inputs?.wall) || 125;

  // L is strictly 5700 for the standard PW-02 / PW-04 long wall mould drawing
  const L = 5700;
  const H = 3150;
  const t = 125;
  const corbelW = 175;
  const corbelH = 200;

  // Corbel length is 3660 mm (1435 + 790 + 1435) with 1020 mm returns on both ends (sum = 5700)
  const corbelLength = 3660;
  const endReturn = 1020;

  // Vertical Zones: 630 corbel drop + 1770 mid + 750 toe = 3150
  const corbelDrop = 630;
  const midH = 1770;
  const toeH = 750;

  // 1:1 verified schedules for PW-02 / PW-04
  const volume = 2.74;
  const weight = 6860.25;
  const dowelDia = 10;
  const dowelCount = 107;
  const typicalPanels = ["PW-02", "PW-04"];

  const calculatedLitres = r?.basis?.qty
    ? Math.round(r.basis.qty)
    : Math.round((inL * inW * inH) / 1e6);
  const isCustom = isCustomizedTank(r?.inputs as any);
  const tankCapacity = `${calculatedLitres}L`;
  const displayProject = title?.project && title.project !== "Aurora Manufacturing - North Plant"
    ? title.project
    : isCustom
    ? `CUSTOMIZED ${tankCapacity} TANK (${inL} × ${inW} × ${inH})`
    : `${tankCapacity} TANK FOR VME PRECAST`;

  // Scale 1:40 display on A3 Landscape: Box width ew = 172 mm, height eh = 62 mm
  const ew = 172;
  const eh = 62;
  const retSvg = (endReturn / 5700) * ew; // ~30.8 mm
  const corbelDropSvg = (corbelDrop / H) * eh; // ~12.4 mm

  // Exact physical coordinate markers on wall face (matching PW-02 reference)
  const pocketW = (200 / 5700) * ew; // ~6.035 mm
  const pockets = [
    { id: "p1", x: (511 / 5700) * ew, sleeveX: (610 / 5700) * ew },     // ~15.42 mm, sleeve 18.41
    { id: "p2", x: (2160 / 5700) * ew, sleeveX: (2260 / 5700) * ew },   // ~65.18 mm, sleeve 68.20
    { id: "p3", x: (3339 / 5700) * ew, sleeveX: (3440 / 5700) * ew },   // ~100.75 mm, sleeve 103.80
    { id: "p4", x: (4989 / 5700) * ew, sleeveX: (5090 / 5700) * ew },   // ~150.55 mm, sleeve 153.59
  ];
  const recessX1 = (2475 / 5700) * ew; // ~74.68 mm
  const recessX2 = (3225 / 5700) * ew; // ~97.31 mm
  const recessW = recessX2 - recessX1;  // ~22.63 mm

  // Dowel split zones
  const dOffLeft = (50 / 5700) * ew;     // ~1.51 mm
  const dEndLeft = (2425 / 5700) * ew;   // ~73.17 mm
  const dStartRight = (3275 / 5700) * ew;// ~98.82 mm
  const dOffRight = ew - dOffLeft;       // ~170.49 mm

  return (
    <div className={`w-full overflow-x-auto bg-white text-black font-sans select-none ${className}`}>
      <svg
        viewBox="0 0 420 297"
        className="w-full h-auto max-w-full drop-shadow-sm border border-neutral-400 bg-white"
        style={{ fontFamily: "'Inter', 'Segoe UI', Arial, sans-serif" }}
        role="img"
        aria-label={`${sheetNo} Mould Drawing`}
      >
        <CadSvgDefs />
        <rect width="420" height="297" fill="#ffffff" />

        {/* Outer and Inner Borders */}
        <rect x="5" y="5" width="410" height="287" className="cad-thick" />
        <rect x="7" y="7" width="406" height="283" className="cad-thin" />
        <line x1="338" y1="7" x2="338" y2="290" className="cad-thick" />

        {/* Title Block Strip (Right Edge) */}
        <TitleStripGroup
          displayProject={displayProject}
          title={title}
          panelMark={panelMark}
          sheetNo={sheetNo}
          index={index}
          count={count}
          scaleText="As indicated"
        />

        {/* ======================================================== */}
        {/* VIEW A: MAIN ELEVATION (SCALE 1:40)                       */}
        {/* Placement: X=38, Y=44                                    */}
        {/* ======================================================== */}
        <g id="view-elevation-pw02" transform="translate(38, 44)">
          {/* Concrete Wall Panel Body */}
          <rect x="0" y="0" width={ew} height={eh} className="cad-thick" fill="#fafafa" />

          {/* Centerline down the middle */}
          <line x1={ew / 2} y1="-2" x2={ew / 2} y2={eh + 14} className="cad-thin" strokeDasharray="3 1.5" />

          {/* 750mm Central Column Recess Vertical Rebate Lines & Base Notch Block */}
          <line x1={recessX1} y1="0" x2={recessX1} y2={eh} className="cad-medium" strokeDasharray="3 1.5" />
          <line x1={recessX2} y1="0" x2={recessX2} y2={eh} className="cad-medium" strokeDasharray="3 1.5" />
          {/* Central 750mm Recess Base Box with CAD Diagonal X-Hatch */}
          <rect x={recessX1} y={eh - 3.5} width={recessW} height="3.5" className="cad-thick" fill="#ffffff" />
          <line x1={recessX1} y1={eh - 3.5} x2={recessX2} y2={eh} className="cad-thin" stroke="#000" />
          <line x1={recessX1} y1={eh} x2={recessX2} y2={eh - 3.5} className="cad-thin" stroke="#000" />
          <text x={ew / 2} y={eh * 0.45} className="cad-txt-dim" fontSize="2.2" fontWeight="bold" textAnchor="middle" fill="#666">
            750 RECESS
          </text>

          {/* Internal Starter Dowel Embedment inside Wall Concrete */}
          {Array.from({ length: 25 }).map((_, d) => {
            const dx = dOffLeft + (d / 24) * (dEndLeft - dOffLeft);
            return (
              <line
                key={`embed-l-${d}`}
                x1={dx}
                y1={eh - 6.5}
                x2={dx}
                y2={eh}
                className="cad-thin"
                stroke="#444"
                strokeWidth="0.3"
              />
            );
          })}
          {Array.from({ length: 25 }).map((_, d) => {
            const dx = dStartRight + (d / 24) * (dOffRight - dStartRight);
            return (
              <line
                key={`embed-r-${d}`}
                x1={dx}
                y1={eh - 6.5}
                x2={dx}
                y2={eh}
                className="cad-thin"
                stroke="#444"
                strokeWidth="0.3"
              />
            );
          })}

          {/* Top Notch Rebates (50mm drop) at Left and Right corners */}
          <rect x="0" y="0" width={dOffLeft} height="4.2" className="cad-thick" fill="#000" />
          <rect x={dOffRight} y="0" width={dOffLeft} height="4.2" className="cad-thick" fill="#000" />
          <text x={dOffLeft / 2} y="-1.5" className="cad-txt-dim" fontSize="1.6" textAnchor="middle">50</text>
          <text x={dOffRight + dOffLeft / 2} y="-1.5" className="cad-txt-dim" fontSize="1.6" textAnchor="middle">50</text>

          {/* Continuous Corbel Line at 630mm drop with 1020mm returns */}
          <path
            d={`M ${retSvg},0 L ${retSvg},${corbelDropSvg} L ${ew - retSvg},${corbelDropSvg} L ${ew - retSvg},0`}
            className="cad-medium"
          />
          <line x1={retSvg} y1={corbelDropSvg} x2={ew - retSvg} y2={corbelDropSvg} className="cad-thick" />

          {/* 4 Corbel Column Pockets (200mm wide each) with Erection Sleeves */}
          {pockets.map((pkt) => (
            <g key={pkt.id} id={`pocket-${pkt.id}`}>
              {/* Pocket Cutout outline on the corbel / wall */}
              <rect
                x={pkt.x}
                y="0"
                width={pocketW}
                height={corbelDropSvg}
                className="cad-thick"
                fill="#ffffff"
              />
              <line x1={pkt.x} y1="0" x2={pkt.x + pocketW} y2={corbelDropSvg} className="cad-thin" stroke="#bbb" />
              <line x1={pkt.x + pocketW} y1="0" x2={pkt.x} y2={corbelDropSvg} className="cad-thin" stroke="#bbb" />
              {/* Pocket width indicator text 200 */}
              <text x={pkt.x + pocketW / 2} y={corbelDropSvg - 1.2} className="cad-txt-dim" fontSize="1.3" textAnchor="middle">
                200
              </text>
              {/* Erection Sleeve / Lifting Anchor Insert Box in pocket center */}
              <rect
                x={pkt.sleeveX - 1.6}
                y="-1.8"
                width="3.2"
                height="3.6"
                className="cad-thick"
                fill="#ffffff"
              />
              <circle cx={pkt.sleeveX} cy="0" r="0.9" fill="#000" />
              <text x={pkt.sleeveX} y="-3.2" className="cad-txt" fontSize="1.6" fontWeight="bold" textAnchor="middle">
                N1
              </text>
            </g>
          ))}

          {/* Internal Corbel Markings & Hole Dimensions */}
          {/* Left Corbel Hole & Dimensions: 100, 150, 150 */}
          <g transform={`translate(${retSvg + 8}, ${corbelDropSvg - 5})`}>
            <rect x="0" y="0" width="9" height="3" className="cad-medium" fill="#fff" />
            <line x1="0" y1="-3" x2="9" y2="-3" className="cad-dim" markerStart="url(#dim-slash)" markerEnd="url(#dim-slash)" />
            <line x1="0" y1="-4" x2="0" y2="-2" className="cad-dim" />
            <line x1="3" y1="-4" x2="3" y2="-2" className="cad-dim" />
            <line x1="6" y1="-4" x2="6" y2="-2" className="cad-dim" />
            <line x1="9" y1="-4" x2="9" y2="-2" className="cad-dim" />
            <text x="1.5" y="-3.8" className="cad-txt-dim" fontSize="1.3">100</text>
            <text x="4.5" y="-3.8" className="cad-txt-dim" fontSize="1.3">150</text>
            <text x="7.5" y="-3.8" className="cad-txt-dim" fontSize="1.3">150</text>
            <text x="3" y="1.5" className="cad-txt-dim" fontSize="1.3">100 100</text>
          </g>

          {/* Right Corbel Hole (40 Dia) with 250 150 dimensions & leader arrow */}
          <g transform={`translate(${ew - retSvg - 18}, ${corbelDropSvg - 5})`}>
            <line x1="0" y1="-3" x2="8" y2="-3" className="cad-dim" markerStart="url(#dim-slash)" markerEnd="url(#dim-slash)" />
            <text x="2" y="-3.8" className="cad-txt-dim" fontSize="1.3">250</text>
            <text x="6" y="-3.8" className="cad-txt-dim" fontSize="1.3">150</text>
            <circle cx="5" cy="1" r="1.1" className="cad-thick" fill="#fff" />
            {/* Leader line pointing to 40 Dia Hole */}
            <line x1="5" y1="1" x2="11" y2="4.5" className="cad-dim" />
            <line x1="11" y1="4.5" x2="19" y2="4.5" className="cad-dim" />
            <text x="20" y="5.2" className="cad-txt" fontSize="1.8" fontWeight="bold">40Ø hole</text>
          </g>

          {/* PT Duct Pockets on Left & Right Edges (75mm spacing drops) */}
          {[10, 20, 30, 40, 50].map((dy, idx) => (
            <g key={idx}>
              <rect x="0" y={dy - 1.2} width="2.2" height="2.4" className="cad-medium" fill="#fff" />
              <circle cx="1.1" cy={dy} r="0.6" className="cad-thin" />
              <rect x={ew - 2.2} y={dy - 1.2} width="2.2" height="2.4" className="cad-medium" fill="#fff" />
              <circle cx={ew - 1.1} cy={dy} r="0.6" className="cad-thin" />
            </g>
          ))}

          {/* Section Cut Arrows on Main Elevation */}
          {/* Section 2 (Cut through left corbel, arrow pointing down) */}
          <g transform={`translate(${ew * 0.35}, -2)`}>
            <line x1="0" y1="-8" x2="0" y2="10" className="cad-thick" strokeDasharray="4 2" />
            <circle cx="0" cy="-6" r="3" className="cad-medium" fill="#fff" />
            <text x="0" y="-4.9" className="cad-txt" fontSize="2.8" fontWeight="bold" textAnchor="middle">2</text>
            <path d="M -2.5,-3 L 2.5,-3 L 0,0 Z" fill="#000" />
          </g>

          {/* Section 1 (Cut through right corbel, arrow pointing right) */}
          <g transform={`translate(${ew * 0.82}, -2)`}>
            <line x1="0" y1="-8" x2="0" y2="10" className="cad-thick" strokeDasharray="4 2" />
            <circle cx="0" cy="-6" r="3" className="cad-medium" fill="#fff" />
            <text x="0" y="-4.9" className="cad-txt" fontSize="2.8" fontWeight="bold" textAnchor="middle">1</text>
            <path d="M 0,-8.5 L 2.5,-6 L 0,-3.5 Z" fill="#000" />
          </g>

          {/* Detail 3 Indicator on Elevation (Near corbel notch return) */}
          <g transform={`translate(${ew - retSvg + 3}, 4)`}>
            <circle cx="0" cy="0" r="3.2" className="cad-medium" strokeDasharray="1.2 0.8" fill="#fff" />
            <text x="0" y="1" className="cad-txt" fontSize="2.8" fontWeight="bold" textAnchor="middle">3</text>
            <path d="M -4.5,-2.5 L 4.5,-2.5 L 0,4.5 Z" className="cad-thin" fill="none" />
          </g>

          {/* ======================================================== */}
          {/* EXTENSION WITNESS LINES LINKING DIMS TO PHYSICAL MARKS   */}
          {/* ======================================================== */}
          <g id="witness-lines-top">
            {/* Tier 1: 5700 LENGTH to outer wall edges */}
            <line x1="0" y1="-35" x2="0" y2="0" className="cad-thin" stroke="#666" />
            <line x1={ew} y1="-35" x2={ew} y2="0" className="cad-thin" stroke="#666" />

            {/* Tier 2: CORBEL returns (1020, 1435, 790, 1435, 1020) */}
            <line x1={retSvg} y1="-31" x2={retSvg} y2={corbelDropSvg} className="cad-thin" stroke="#888" strokeDasharray="2 1" />
            <line x1={ew - retSvg} y1="-31" x2={ew - retSvg} y2={corbelDropSvg} className="cad-thin" stroke="#888" strokeDasharray="2 1" />

            {/* Tier 3, 5, 7: E.SLEEVE to sleeve centers */}
            {pockets.map((pkt, idx) => (
              <line key={`sleeve-wit-${idx}`} x1={pkt.sleeveX} y1="-27" x2={pkt.sleeveX} y2="-1.8" className="cad-thin" stroke="#888" />
            ))}

            {/* Tier 4 & 6: 2475 | 750 | 2475 RECESS & COLUMN to recess rebate edges */}
            <line x1={recessX1} y1="-23" x2={recessX1} y2="0" className="cad-thin" stroke="#888" />
            <line x1={recessX2} y1="-23" x2={recessX2} y2="0" className="cad-thin" stroke="#888" />

            {/* Tier 8: 511 | 200 | 1449 | 200 | 979 | 200 | 1450 | 200 | 511 to all 8 pocket edges */}
            {pockets.map((pkt, idx) => (
              <g key={`pkt-wit-${idx}`}>
                <line x1={pkt.x} y1="-7" x2={pkt.x} y2="0" className="cad-thin" stroke="#555" />
                <line x1={pkt.x + pocketW} y1="-7" x2={pkt.x + pocketW} y2="0" className="cad-thin" stroke="#555" />
              </g>
            ))}

            {/* 50mm Corner Notches */}
            <line x1={dOffLeft} y1="-5" x2={dOffLeft} y2="0" className="cad-thin" stroke="#888" />
            <line x1={dOffRight} y1="-5" x2={dOffRight} y2="0" className="cad-thin" stroke="#888" />
          </g>

          {/* Left Vertical Dimension Witness Lines */}
          <g id="witness-lines-left">
            <line x1="-26" y1="0" x2="0" y2="0" className="cad-thin" stroke="#888" />
            <line x1="-14" y1="4.2" x2={dOffLeft} y2="4.2" className="cad-thin" stroke="#888" />
            <line x1="-26" y1={corbelDropSvg} x2={retSvg} y2={corbelDropSvg} className="cad-thin" stroke="#888" />
            <line x1="-26" y1={eh - (toeH / H) * eh} x2="0" y2={eh - (toeH / H) * eh} className="cad-thin" stroke="#888" />
            <line x1="-26" y1={eh} x2="0" y2={eh} className="cad-thin" stroke="#888" />
          </g>

          {/* ======================================================== */}
          {/* 8 TOP DIMENSION TIERS (STACKED Y = -35 to -4)            */}
          {/* Matching Image 2 exactly with right-side leader arrows   */}
          {/* ======================================================== */}
          {/* Tier 1: 5700 -> LENGTH */}
          <g id="dim-tier-1" transform="translate(0, -35)">
            <line x1="0" y1="0" x2={ew} y2="0" className="cad-dim" markerStart="url(#dim-slash)" markerEnd="url(#dim-slash)" />
            <text x={ew / 2} y="-1" className="cad-txt-dim">{L}</text>
            <line x1={ew} y1="0" x2={ew + 8} y2="0" className="cad-dim" />
            <path d={`M ${ew + 8},0 L ${ew + 6},-1 L ${ew + 6},1 Z`} fill="#000" />
            <text x={ew + 10} y="0.8" className="cad-txt-tag">LENGTH</text>
          </g>

          {/* Tier 2: 1020 | 1435 | 790 | 1435 | 1020 -> CORBEL */}
          <g id="dim-tier-2" transform="translate(0, -31)">
            <line x1="0" y1="0" x2={ew} y2="0" className="cad-dim" markerStart="url(#dim-slash)" markerEnd="url(#dim-slash)" />
            {[30.8, 74.0, 97.9, 141.2].map((tx, idx) => (
              <line key={idx} x1={tx} y1="-1" x2={tx} y2="1" className="cad-dim" markerStart="url(#dim-slash)" markerEnd="url(#dim-slash)" />
            ))}
            <text x="15.4" y="-1" className="cad-txt-dim">1020</text>
            <text x="52.4" y="-1" className="cad-txt-dim">1435</text>
            <text x="85.9" y="-1" className="cad-txt-dim">790</text>
            <text x="119.5" y="-1" className="cad-txt-dim">1435</text>
            <text x="156.6" y="-1" className="cad-txt-dim">1020</text>
            <line x1={ew} y1="0" x2={ew + 8} y2="0" className="cad-dim" />
            <path d={`M ${ew + 8},0 L ${ew + 6},-1 L ${ew + 6},1 Z`} fill="#000" />
            <text x={ew + 10} y="0.8" className="cad-txt-tag">CORBEL</text>
          </g>

          {/* Tier 3: 610 | 1650 | 1180 | 1650 | 610 -> N1/N4/ERACTION SLEEVE */}
          <g id="dim-tier-3" transform="translate(0, -27)">
            <line x1="0" y1="0" x2={ew} y2="0" className="cad-dim" markerStart="url(#dim-slash)" markerEnd="url(#dim-slash)" />
            {[18.4, 68.2, 103.8, 153.6].map((tx, idx) => (
              <line key={idx} x1={tx} y1="-1" x2={tx} y2="1" className="cad-dim" markerStart="url(#dim-slash)" markerEnd="url(#dim-slash)" />
            ))}
            <text x="9.2" y="-1" className="cad-txt-dim">610</text>
            <text x="43.3" y="-1" className="cad-txt-dim">1650</text>
            <text x="86.0" y="-1" className="cad-txt-dim">1180</text>
            <text x="128.7" y="-1" className="cad-txt-dim">1650</text>
            <text x="162.8" y="-1" className="cad-txt-dim">610</text>
            <line x1={ew} y1="0" x2={ew + 8} y2="0" className="cad-dim" />
            <path d={`M ${ew + 8},0 L ${ew + 6},-1 L ${ew + 6},1 Z`} fill="#000" />
            <text x={ew + 10} y="0.8" className="cad-txt-tag">N1/N4/ERACTION SLEEVE</text>
          </g>

          {/* Tier 4: 2475 | 750 | 2475 -> RECESS */}
          <g id="dim-tier-4" transform="translate(0, -23)">
            <line x1="0" y1="0" x2={ew} y2="0" className="cad-dim" markerStart="url(#dim-slash)" markerEnd="url(#dim-slash)" />
            {[74.6, 97.4].map((tx, idx) => (
              <line key={idx} x1={tx} y1="-1" x2={tx} y2="1" className="cad-dim" markerStart="url(#dim-slash)" markerEnd="url(#dim-slash)" />
            ))}
            <text x="37.3" y="-1" className="cad-txt-dim">2475</text>
            <text x="86.0" y="-1" className="cad-txt-dim">750</text>
            <text x="134.7" y="-1" className="cad-txt-dim">2475</text>
            <line x1={ew} y1="0" x2={ew + 8} y2="0" className="cad-dim" />
            <path d={`M ${ew + 8},0 L ${ew + 6},-1 L ${ew + 6},1 Z`} fill="#000" />
            <text x={ew + 10} y="0.8" className="cad-txt-tag">RECESS</text>
          </g>

          {/* Tier 5: 610 | 1650 | 1180 | 1650 | 610 -> N2 */}
          <g id="dim-tier-5" transform="translate(0, -19)">
            <line x1="0" y1="0" x2={ew} y2="0" className="cad-dim" markerStart="url(#dim-slash)" markerEnd="url(#dim-slash)" />
            {[18.4, 68.2, 103.8, 153.6].map((tx, idx) => (
              <line key={idx} x1={tx} y1="-1" x2={tx} y2="1" className="cad-dim" markerStart="url(#dim-slash)" markerEnd="url(#dim-slash)" />
            ))}
            <text x="9.2" y="-1" className="cad-txt-dim">610</text>
            <text x="43.3" y="-1" className="cad-txt-dim">1650</text>
            <text x="86.0" y="-1" className="cad-txt-dim">1180</text>
            <text x="128.7" y="-1" className="cad-txt-dim">1650</text>
            <text x="162.8" y="-1" className="cad-txt-dim">610</text>
            <line x1={ew} y1="0" x2={ew + 8} y2="0" className="cad-dim" />
            <path d={`M ${ew + 8},0 L ${ew + 6},-1 L ${ew + 6},1 Z`} fill="#000" />
            <text x={ew + 10} y="0.8" className="cad-txt-tag">N2</text>
          </g>

          {/* Tier 6: 2475 | 750 | 2475 -> COLUMN */}
          <g id="dim-tier-6" transform="translate(0, -15)">
            <line x1="0" y1="0" x2={ew} y2="0" className="cad-dim" markerStart="url(#dim-slash)" markerEnd="url(#dim-slash)" />
            {[74.6, 97.4].map((tx, idx) => (
              <line key={idx} x1={tx} y1="-1" x2={tx} y2="1" className="cad-dim" markerStart="url(#dim-slash)" markerEnd="url(#dim-slash)" />
            ))}
            <text x="37.3" y="-1" className="cad-txt-dim">2475</text>
            <text x="86.0" y="-1" className="cad-txt-dim">750</text>
            <text x="134.7" y="-1" className="cad-txt-dim">2475</text>
            <line x1={ew} y1="0" x2={ew + 8} y2="0" className="cad-dim" />
            <path d={`M ${ew + 8},0 L ${ew + 6},-1 L ${ew + 6},1 Z`} fill="#000" />
            <text x={ew + 10} y="0.8" className="cad-txt-tag">COLUMN</text>
          </g>

          {/* Tier 7: 610 | 1650 | 1180 | 1650 | 610 -> E.SLEEVE */}
          <g id="dim-tier-7" transform="translate(0, -11)">
            <line x1="0" y1="0" x2={ew} y2="0" className="cad-dim" markerStart="url(#dim-slash)" markerEnd="url(#dim-slash)" />
            {[18.4, 68.2, 103.8, 153.6].map((tx, idx) => (
              <line key={idx} x1={tx} y1="-1" x2={tx} y2="1" className="cad-dim" markerStart="url(#dim-slash)" markerEnd="url(#dim-slash)" />
            ))}
            <text x="9.2" y="-1" className="cad-txt-dim">610</text>
            <text x="43.3" y="-1" className="cad-txt-dim">1650</text>
            <text x="86.0" y="-1" className="cad-txt-dim">1180</text>
            <text x="128.7" y="-1" className="cad-txt-dim">1650</text>
            <text x="162.8" y="-1" className="cad-txt-dim">610</text>
            <line x1={ew} y1="0" x2={ew + 8} y2="0" className="cad-dim" />
            <path d={`M ${ew + 8},0 L ${ew + 6},-1 L ${ew + 6},1 Z`} fill="#000" />
            <text x={ew + 10} y="0.8" className="cad-txt-tag">E.SLEEVE</text>
          </g>

          {/* Tier 8: 511 | 200 | 1449 | 200 | 979 | 200 | 1450 | 200 | 511 -> CORBEL */}
          <g id="dim-tier-8" transform="translate(0, -7)">
            <line x1="0" y1="0" x2={ew} y2="0" className="cad-dim" markerStart="url(#dim-slash)" markerEnd="url(#dim-slash)" />
            {[15.4, 21.4, 65.1, 71.1, 100.6, 106.6, 150.3, 156.3].map((tx, idx) => (
              <line key={idx} x1={tx} y1="-1" x2={tx} y2="1" className="cad-dim" markerStart="url(#dim-slash)" markerEnd="url(#dim-slash)" />
            ))}
            <text x="7.7" y="-1" className="cad-txt-dim" fontSize="1.4">511</text>
            <text x="18.4" y="-1" className="cad-txt-dim" fontSize="1.3">200</text>
            <text x="43.2" y="-1" className="cad-txt-dim" fontSize="1.4">1449</text>
            <text x="68.1" y="-1" className="cad-txt-dim" fontSize="1.3">200</text>
            <text x="85.8" y="-1" className="cad-txt-dim" fontSize="1.4">979</text>
            <text x="103.6" y="-1" className="cad-txt-dim" fontSize="1.3">200</text>
            <text x="128.4" y="-1" className="cad-txt-dim" fontSize="1.4">1450</text>
            <text x="153.3" y="-1" className="cad-txt-dim" fontSize="1.3">200</text>
            <text x="164.1" y="-1" className="cad-txt-dim" fontSize="1.4">511</text>
            <line x1={ew} y1="0" x2={ew + 8} y2="0" className="cad-dim" />
            <path d={`M ${ew + 8},0 L ${ew + 6},-1 L ${ew + 6},1 Z`} fill="#000" />
            <text x={ew + 10} y="0.8" className="cad-txt-tag">CORBEL</text>
          </g>

          {/* ======================================================== */}
          {/* LEFT VERTICAL DIMENSION STRINGS                           */}
          {/* ======================================================== */}
          {/* Overall 3150 */}
          <g transform="translate(-25, 0)">
            <line x1="0" y1="0" x2="0" y2={eh} className="cad-dim" markerStart="url(#dim-slash)" markerEnd="url(#dim-slash)" />
            <text x="-1.5" y={eh / 2} className="cad-txt-dim" transform={`rotate(-90 -1.5 ${eh / 2})`}>{H}</text>
          </g>

          {/* Zones: 630 corbel drop | 1770 mid | 750 toe */}
          <g transform="translate(-19, 0)">
            <line x1="0" y1="0" x2="0" y2={eh} className="cad-dim" markerStart="url(#dim-slash)" markerEnd="url(#dim-slash)" />
            <line x1="-1" y1={corbelDropSvg} x2="1" y2={corbelDropSvg} className="cad-dim" markerStart="url(#dim-slash)" markerEnd="url(#dim-slash)" />
            <line x1="-1" y1={eh - (toeH / H) * eh} x2="1" y2={eh - (toeH / H) * eh} className="cad-dim" markerStart="url(#dim-slash)" markerEnd="url(#dim-slash)" />
            <text x="-1.5" y={corbelDropSvg / 2} className="cad-txt-dim" transform={`rotate(-90 -1.5 ${corbelDropSvg / 2})`}>630</text>
            <text x="-1.5" y={corbelDropSvg + (eh - corbelDropSvg - (toeH / H) * eh) / 2} className="cad-txt-dim" transform={`rotate(-90 -1.5 ${corbelDropSvg + (eh - corbelDropSvg - (toeH / H) * eh) / 2})`}>1770</text>
            <text x="-1.5" y={eh - ((toeH / H) * eh) / 2} className="cad-txt-dim" transform={`rotate(-90 -1.5 ${eh - ((toeH / H) * eh) / 2})`}>750</text>
          </g>

          {/* Upper Drops: 50, 150 & Levels 3035 */}
          <g transform="translate(-13, 0)">
            <line x1="0" y1="0" x2="0" y2={corbelDropSvg} className="cad-dim" markerStart="url(#dim-slash)" markerEnd="url(#dim-slash)" />
            <line x1="-1" y1="3" x2="1" y2="3" className="cad-dim" markerStart="url(#dim-slash)" markerEnd="url(#dim-slash)" />
            <text x="-1.5" y="1.5" className="cad-txt-dim" fontSize="1.3" transform="rotate(-90 -1.5 1.5)">50</text>
            <text x="-1.5" y="7.5" className="cad-txt-dim" fontSize="1.3" transform="rotate(-90 -1.5 7.5)">150</text>
            <line x1="0" y1={corbelDropSvg} x2="0" y2={eh} className="cad-dim" markerStart="url(#dim-slash)" markerEnd="url(#dim-slash)" />
            <text x="-1.5" y={corbelDropSvg + (eh - corbelDropSvg) / 2} className="cad-txt-dim" transform={`rotate(-90 -1.5 ${corbelDropSvg + (eh - corbelDropSvg) / 2})`}>3035</text>
          </g>

          {/* Dowel Drop annotations: 115, 495, 35, 60 */}
          <g transform="translate(-7, eh)">
            <line x1="0" y1="0" x2="0" y2="10" className="cad-dim" markerStart="url(#dim-slash)" markerEnd="url(#dim-slash)" />
            <text x="-1.5" y="5" className="cad-txt-dim" fontSize="1.4" transform="rotate(-90 -1.5 5)">495</text>
            <text x="-1.5" y="14" className="cad-txt-dim" fontSize="1.3" transform="rotate(-90 -1.5 14)">115</text>
            <text x="-1.5" y="20" className="cad-txt-dim" fontSize="1.3" transform="rotate(-90 -1.5 20)">35 60</text>
          </g>

          {/* ======================================================== */}
          {/* BOTTOM STARTER DOWELS (TWO GROUPS + 750 RECESS GAP)      */}
          {/* ======================================================== */}
          <g id="bottom-dowels-pw02" transform={`translate(0, ${eh})`}>
            {/* Left Dowel Group (25 bars @ 100mm c/c) */}
            {Array.from({ length: 25 }).map((_, d) => {
              const dx = dOffLeft + (d / 24) * (dEndLeft - dOffLeft);
              return (
                <line key={`dow-l-${d}`} x1={dx} y1="0" x2={dx} y2="10" className="cad-rebar" strokeWidth="0.25" />
              );
            })}

            {/* Right Dowel Group (25 bars @ 100mm c/c) */}
            {Array.from({ length: 25 }).map((_, d) => {
              const dx = dStartRight + (d / 24) * (dOffRight - dStartRight);
              return (
                <line key={`dow-r-${d}`} x1={dx} y1="0" x2={dx} y2="10" className="cad-rebar" strokeWidth="0.25" />
              );
            })}

            {/* Vertical Witness Lines from Wall Base to Dowel Dimensions */}
            <g id="witness-lines-dowels">
              <line x1="0" y1="0" x2="0" y2="21" className="cad-thin" stroke="#888" />
              <line x1={dOffLeft} y1="0" x2={dOffLeft} y2="21" className="cad-thin" stroke="#888" />
              <line x1={dEndLeft} y1="0" x2={dEndLeft} y2="21" className="cad-thin" stroke="#888" />
              <line x1={recessX1} y1="0" x2={recessX1} y2="21" className="cad-thin" stroke="#888" />
              <line x1={recessX2} y1="0" x2={recessX2} y2="21" className="cad-thin" stroke="#888" />
              <line x1={dStartRight} y1="0" x2={dStartRight} y2="21" className="cad-thin" stroke="#888" />
              <line x1={dOffRight} y1="0" x2={dOffRight} y2="21" className="cad-thin" stroke="#888" />
              <line x1={ew} y1="0" x2={ew} y2="21" className="cad-thin" stroke="#888" />
            </g>

            {/* Dowel Dimension Row 1: 850 | 1000 | 1000 | 1000 | 1000 | 850 */}
            <g transform="translate(0, 13)">
              <line x1="0" y1="0" x2={ew} y2="0" className="cad-dim" markerStart="url(#dim-slash)" markerEnd="url(#dim-slash)" />
              {[25.6, 55.8, 86.0, 116.2, 146.4].map((tx, idx) => (
                <line key={idx} x1={tx} y1="-1" x2={tx} y2="1" className="cad-dim" markerStart="url(#dim-slash)" markerEnd="url(#dim-slash)" />
              ))}
              <text x="12.8" y="2.5" className="cad-txt-dim" fontSize="1.5">850</text>
              <text x="40.7" y="2.5" className="cad-txt-dim" fontSize="1.5">1000</text>
              <text x="70.9" y="2.5" className="cad-txt-dim" fontSize="1.5">1000</text>
              <text x="101.1" y="2.5" className="cad-txt-dim" fontSize="1.5">1000</text>
              <text x="131.3" y="2.5" className="cad-txt-dim" fontSize="1.5">1000</text>
              <text x="159.2" y="2.5" className="cad-txt-dim" fontSize="1.5">850</text>
            </g>

            {/* Dowel Dimension Row 2: 50 | T10@100C/C | 50 | 750 | 50 | T10@100C/C | 50 */}
            <g transform="translate(0, 19)">
              <line x1="0" y1="0" x2={ew} y2="0" className="cad-dim" markerStart="url(#dim-slash)" markerEnd="url(#dim-slash)" />
              {[dOffLeft, dEndLeft, recessX1, recessX2, dStartRight, dOffRight].map((tx, idx) => (
                <line key={idx} x1={tx} y1="-1" x2={tx} y2="1" className="cad-dim" markerStart="url(#dim-slash)" markerEnd="url(#dim-slash)" />
              ))}
              <text x={dOffLeft / 2} y="-1" className="cad-txt-dim" fontSize="1.2" textAnchor="middle">50</text>
              <text x={(dOffLeft + dEndLeft) / 2} y="-1" className="cad-txt" fontSize="1.8" fontWeight="bold" textAnchor="middle">T10@100C/C</text>
              <text x={(dEndLeft + recessX1) / 2} y="-1" className="cad-txt-dim" fontSize="1.2" textAnchor="middle">50</text>
              <text x={(recessX1 + recessX2) / 2} y="-1" className="cad-txt-dim" fontSize="1.5" fontWeight="bold" textAnchor="middle">750</text>
              <text x={(recessX2 + dStartRight) / 2} y="-1" className="cad-txt-dim" fontSize="1.2" textAnchor="middle">50</text>
              <text x={(dStartRight + dOffRight) / 2} y="-1" className="cad-txt" fontSize="1.8" fontWeight="bold" textAnchor="middle">T10@100C/C</text>
              <text x={(dOffRight + ew) / 2} y="-1" className="cad-txt-dim" fontSize="1.2" textAnchor="middle">50</text>
            </g>

            {/* Revision Cloud & Leader pointing to T10-U BAR N5 */}
            <g transform="translate(148, 5)">
              <path
                d="M 0,0 Q 3,-3 6,-1 Q 10,-3 14,0 Q 17,3 15,6 Q 16,10 12,11 Q 8,13 5,10 Q 1,12 -1,9 Q -3,5 0,0 Z"
                className="cad-thin"
                fill="none"
              />
              <line x1="14" y1="3" x2="22" y2="3" className="cad-dim" />
              <text x="24" y="4" className="cad-txt" fontSize="1.9" fontWeight="bold">T10-U BAR</text>
              <text x="24" y="8" className="cad-txt" fontSize="1.9" fontWeight="bold">N5</text>
            </g>
          </g>

          {/* Elevation View Title Circle A */}
          <g transform={`translate(${ew / 2}, ${eh + 25})`}>
            <circle cx="-18" cy="-0.8" r="3" className="cad-medium" fill="#fff" />
            <text x="-18" y="0.2" className="cad-txt" fontSize="2.8" fontWeight="bold" textAnchor="middle">A</text>
            <text x="-12" y="0.2" className="cad-hdr" textAnchor="start">
              ELEVATION
            </text>
            <text x="-12" y="4.5" className="cad-txt" fontSize="2" fontWeight="bold">
              1 : 40
            </text>
          </g>
        </g>

        {/* ======================================================== */}
        {/* VIEW 1: SECTION 1 (SCALE 1:40)                            */}
        {/* Placement: X=236, Y=26                                   */}
        {/* ======================================================== */}
        <g id="sec1-pw02" transform="translate(236, 26)">
          {/* L-Shaped Corbel Profile (125mm stem, 175mm corbel = 300mm top) */}
          <path
            d={`M 0,22 L 8.4,22 L 8.4,${22 + corbelDropSvg} L 3.5,${22 + corbelDropSvg} L 3.5,${22 + eh} L 0,${22 + eh} Z`}
            className="cad-thick"
            fill="#fafafa"
          />

          {/* Starter dowel at base projecting down 495mm with 90° hook right */}
          <path d={`M 1.8,${22 + eh - 8} L 1.8,${22 + eh + 10} L 4.8,${22 + eh + 10}`} className="cad-rebar" />
          <text x="6" y={22 + eh + 11} className="cad-txt" fontSize="1.8" fontWeight="bold">N5</text>

          {/* Dimensions around hook: 55, 35 35 */}
          <text x="2.5" y={22 + eh + 14} className="cad-txt-dim" fontSize="1.2">55</text>
          <text x="0" y={22 + eh + 17} className="cad-txt-dim" fontSize="1.2">35 35</text>

          {/* Casting Face Triangle */}
          <polygon points="-2,45 -5,43 -5,47" fill="#000" />

          {/* Detail Level Triangle 3 */}
          <polygon points="12,38 9,36 9,40" fill="#000" />
          <text x="14" y="39" className="cad-txt" fontSize="1.8" fontWeight="bold">3</text>

          {/* Top Dimensions: 125 RECESS, 175 125 CORBEL, 63 63 N1, 300 SLEEVE */}
          <g transform="translate(0, 22)">
            <line x1="0" y1="-4" x2="3.5" y2="-4" className="cad-dim" markerStart="url(#dim-slash)" markerEnd="url(#dim-slash)" />
            <text x="1.75" y="-5" className="cad-txt-dim" fontSize="1.4">125</text>
            <text x="5" y="-5" className="cad-txt-tag">RECESS</text>

            <line x1="0" y1="-8" x2="8.4" y2="-8" className="cad-dim" markerStart="url(#dim-slash)" markerEnd="url(#dim-slash)" />
            <text x="4.2" y="-9" className="cad-txt-dim" fontSize="1.4">175 125</text>
            <text x="10" y="-9" className="cad-txt-tag">CORBEL</text>

            <line x1="0" y1="-12" x2="8.4" y2="-12" className="cad-dim" markerStart="url(#dim-slash)" markerEnd="url(#dim-slash)" />
            <text x="4.2" y="-13" className="cad-txt-dim" fontSize="1.4">63 63</text>
            <text x="10" y="-13" className="cad-txt-tag">N1</text>

            <line x1="0" y1="-16" x2="8.4" y2="-16" className="cad-dim" markerStart="url(#dim-slash)" markerEnd="url(#dim-slash)" />
            <text x="4.2" y="-17" className="cad-txt-dim" fontSize="1.4">300</text>
            <text x="10" y="-17" className="cad-txt-tag">SLEEVE</text>
          </g>

          {/* Left Vertical Dimensions: 200 50 150, 100 300, 3035, 3150 */}
          <g transform="translate(-6, 22)">
            <line x1="0" y1="0" x2="0" y2={eh} className="cad-dim" markerStart="url(#dim-slash)" markerEnd="url(#dim-slash)" />
            <text x="-1.5" y={eh / 2} className="cad-txt-dim" fontSize="1.5" transform={`rotate(-90 -1.5 ${eh / 2})`}>{H}</text>
          </g>

          {/* Title Circle 1 */}
          <g transform={`translate(4.2, ${22 + eh + 28})`}>
            <circle cx="-16" cy="-0.8" r="3" className="cad-medium" fill="#fff" />
            <text x="-16" y="0.2" className="cad-txt" fontSize="2.8" fontWeight="bold" textAnchor="middle">1</text>
            <text x="-10" y="0.2" className="cad-hdr" textAnchor="start">
              SECTION
            </text>
            <text x="-10" y="4.5" className="cad-txt" fontSize="2" fontWeight="bold">
              1 : 40
            </text>
          </g>
        </g>

        {/* ======================================================== */}
        {/* VIEW 2: SECTION 2 (SCALE 1:40)                            */}
        {/* Placement: X=288, Y=26                                   */}
        {/* ======================================================== */}
        <g id="sec2-pw02" transform="translate(288, 26)">
          {/* Wall Profile through Sleeve */}
          <rect x="0" y="22" width="3.5" height={eh} className="cad-thick" fill="#fafafa" />
          <rect x="0" y="22" width="8.4" height="6" className="cad-thick" fill="#fff" />
          <line x1="3.5" y1="28" x2="3.5" y2={22 + eh} className="cad-thin" strokeDasharray="1 0.5" />

          {/* Rebar Circles & Leaders: L1, J, L, K */}
          {[
            { tag: "L1", cy: 26 },
            { tag: "J", cy: 38 },
            { tag: "L", cy: 56 },
            { tag: "K", cy: 72 },
          ].map((rb, idx) => (
            <g key={idx}>
              <circle cx="1.75" cy={rb.cy} r="0.8" className="cad-thick" fill="#000" />
              <line x1="1.75" y1={rb.cy} x2="-7" y2={rb.cy} className="cad-dim" />
              <circle cx="-10" cy={rb.cy} r="2.2" className="cad-thin" fill="#fff" />
              <text x="-10" y={rb.cy + 0.8} className="cad-txt" fontSize="1.8" fontWeight="bold" textAnchor="middle">{rb.tag}</text>
              <text x="-13" y={rb.cy + 0.8} className="cad-txt" fontSize="1.6" textAnchor="end">-T16 @150 mm</text>
            </g>
          ))}

          {/* Rebar position dimension line: 930 */}
          <line x1="-5" y1="22" x2="-5" y2="72" className="cad-dim" markerStart="url(#dim-slash)" markerEnd="url(#dim-slash)" />
          <text x="-6" y="47" className="cad-txt-dim" fontSize="1.5" transform="rotate(-90 -6 47)">930</text>

          {/* Base thickness dimensions: 48, 214 */}
          <text x="5" y={22 + eh - 2} className="cad-txt-dim" fontSize="1.3">48</text>
          <text x="5" y={22 + eh + 3} className="cad-txt-dim" fontSize="1.3">214</text>

          {/* Casting Face Triangle */}
          <polygon points="-2,52 -5,50 -5,54" fill="#000" />

          {/* Top Dimensions: 300 LENGTH, 175 125 WALL COLUMN, 300 N2 */}
          <g transform="translate(0, 22)">
            <line x1="0" y1="-4" x2="8.4" y2="-4" className="cad-dim" markerStart="url(#dim-slash)" markerEnd="url(#dim-slash)" />
            <text x="4.2" y="-5" className="cad-txt-dim" fontSize="1.4">300</text>
            <text x="10" y="-5" className="cad-txt-tag">LENGTH</text>

            <line x1="0" y1="-8" x2="8.4" y2="-8" className="cad-dim" markerStart="url(#dim-slash)" markerEnd="url(#dim-slash)" />
            <text x="4.2" y="-9" className="cad-txt-dim" fontSize="1.4">175 125</text>
            <text x="10" y="-9" className="cad-txt-tag">WALL COLUMN</text>

            <line x1="0" y1="-12" x2="8.4" y2="-12" className="cad-dim" markerStart="url(#dim-slash)" markerEnd="url(#dim-slash)" />
            <text x="4.2" y="-13" className="cad-txt-dim" fontSize="1.4">300</text>
            <text x="10" y="-13" className="cad-txt-tag">N2</text>
          </g>

          {/* Vertical Heights: 3150, 3150 */}
          <g transform="translate(10, 22)">
            <line x1="0" y1="0" x2="0" y2={eh} className="cad-dim" markerStart="url(#dim-slash)" markerEnd="url(#dim-slash)" />
            <text x="1.5" y={eh / 2} className="cad-txt-dim" fontSize="1.5" transform={`rotate(90 1.5 ${eh / 2})`}>{H}</text>
          </g>

          {/* Title Circle 2 */}
          <g transform={`translate(1.75, ${22 + eh + 28})`}>
            <circle cx="-16" cy="-0.8" r="3" className="cad-medium" fill="#fff" />
            <text x="-16" y="0.2" className="cad-txt" fontSize="2.8" fontWeight="bold" textAnchor="middle">2</text>
            <text x="-10" y="0.2" className="cad-hdr" textAnchor="start">
              SECTION
            </text>
            <text x="-10" y="4.5" className="cad-txt" fontSize="2" fontWeight="bold">
              1 : 40
            </text>
          </g>
        </g>

        {/* ======================================================== */}
        {/* VIEW 3: SECTION 3 (PLAN SECTION, SCALE 1:40)              */}
        {/* Placement: X=38, Y=168                                   */}
        {/* ======================================================== */}
        <g id="sec3-pw02" transform="translate(38, 168)">
          {/* Top Dimension Strings above plan */}
          {/* Row 1: 5700 -> LENGTH */}
          <g transform="translate(0, -22)">
            <line x1="0" y1="0" x2={ew} y2="0" className="cad-dim" markerStart="url(#dim-slash)" markerEnd="url(#dim-slash)" />
            <text x={ew / 2} y="-1" className="cad-txt-dim">{L}</text>
            <line x1={ew} y1="0" x2={ew + 8} y2="0" className="cad-dim" />
            <path d={`M ${ew + 8},0 L ${ew + 6},-1 L ${ew + 6},1 Z`} fill="#000" />
            <text x={ew + 10} y="0.8" className="cad-txt-tag">LENGTH</text>
          </g>

          {/* Row 2: 1020 | 1435 | 790 | 1435 | 1020 -> CORBEL */}
          <g transform="translate(0, -18)">
            <line x1="0" y1="0" x2={ew} y2="0" className="cad-dim" markerStart="url(#dim-slash)" markerEnd="url(#dim-slash)" />
            {[retSvg, recessX1, recessX2, ew - retSvg].map((tx, idx) => (
              <line key={idx} x1={tx} y1="-1" x2={tx} y2="1" className="cad-dim" markerStart="url(#dim-slash)" markerEnd="url(#dim-slash)" />
            ))}
            <text x={retSvg / 2} y="-1" className="cad-txt-dim">1020</text>
            <text x={(retSvg + recessX1) / 2} y="-1" className="cad-txt-dim">1435</text>
            <text x={ew / 2} y="-1" className="cad-txt-dim">790</text>
            <text x={(recessX2 + ew - retSvg) / 2} y="-1" className="cad-txt-dim">1435</text>
            <text x={ew - retSvg / 2} y="-1" className="cad-txt-dim">1020</text>
            <line x1={ew} y1="0" x2={ew + 8} y2="0" className="cad-dim" />
            <path d={`M ${ew + 8},0 L ${ew + 6},-1 L ${ew + 6},1 Z`} fill="#000" />
            <text x={ew + 10} y="0.8" className="cad-txt-tag">CORBEL</text>
          </g>

          {/* Row 3: 5700 -> N2 */}
          <g transform="translate(0, -14)">
            <line x1="0" y1="0" x2={ew} y2="0" className="cad-dim" markerStart="url(#dim-slash)" markerEnd="url(#dim-slash)" />
            <text x={ew / 2} y="-1" className="cad-txt-dim">5700</text>
            <line x1={ew} y1="0" x2={ew + 8} y2="0" className="cad-dim" />
            <path d={`M ${ew + 8},0 L ${ew + 6},-1 L ${ew + 6},1 Z`} fill="#000" />
            <text x={ew + 10} y="0.8" className="cad-txt-tag">N2</text>
          </g>

          {/* Row 4: 610 | 1650 | 1180 | 1650 | 610 -> N1 */}
          <g transform="translate(0, -10)">
            <line x1="0" y1="0" x2={ew} y2="0" className="cad-dim" markerStart="url(#dim-slash)" markerEnd="url(#dim-slash)" />
            {pockets.map((pkt, idx) => (
              <line key={idx} x1={pkt.sleeveX} y1="-1" x2={pkt.sleeveX} y2="1" className="cad-dim" markerStart="url(#dim-slash)" markerEnd="url(#dim-slash)" />
            ))}
            <text x="9.2" y="-1" className="cad-txt-dim">610</text>
            <text x="43.3" y="-1" className="cad-txt-dim">1650</text>
            <text x="86.0" y="-1" className="cad-txt-dim">1180</text>
            <text x="128.7" y="-1" className="cad-txt-dim">1650</text>
            <text x="162.8" y="-1" className="cad-txt-dim">610</text>
            <line x1={ew} y1="0" x2={ew + 8} y2="0" className="cad-dim" />
            <path d={`M ${ew + 8},0 L ${ew + 6},-1 L ${ew + 6},1 Z`} fill="#000" />
            <text x={ew + 10} y="0.8" className="cad-txt-tag">N1</text>
          </g>

          {/* Row 5: 5700 -> NOTCH */}
          <g transform="translate(0, -6)">
            <line x1="0" y1="0" x2={ew} y2="0" className="cad-dim" markerStart="url(#dim-slash)" markerEnd="url(#dim-slash)" />
            <text x={ew / 2} y="-1" className="cad-txt-dim">5700</text>
            <line x1={ew} y1="0" x2={ew + 8} y2="0" className="cad-dim" />
            <path d={`M ${ew + 8},0 L ${ew + 6},-1 L ${ew + 6},1 Z`} fill="#000" />
            <text x={ew + 10} y="0.8" className="cad-txt-tag">NOTCH</text>
          </g>

          {/* Row 6: 50 | 800 | 1000 | 1000 | 1000 | 1000 | 800 | 50 -> T10-U BAR */}
          <g transform="translate(0, -2)">
            <line x1="0" y1="0" x2={ew} y2="0" className="cad-dim" markerStart="url(#dim-slash)" markerEnd="url(#dim-slash)" />
            {[dOffLeft, 25.6, 55.8, 86.0, 116.2, 146.4, dOffRight].map((tx, idx) => (
              <line key={idx} x1={tx} y1="-1" x2={tx} y2="1" className="cad-dim" markerStart="url(#dim-slash)" markerEnd="url(#dim-slash)" />
            ))}
            <text x="0.8" y="-1" className="cad-txt-dim" fontSize="1.2">50</text>
            <text x="13.5" y="-1" className="cad-txt-dim" fontSize="1.3">800</text>
            <text x="40.7" y="-1" className="cad-txt-dim" fontSize="1.3">1000</text>
            <text x="70.9" y="-1" className="cad-txt-dim" fontSize="1.3">1000</text>
            <text x="101.1" y="-1" className="cad-txt-dim" fontSize="1.3">1000</text>
            <text x="131.3" y="-1" className="cad-txt-dim" fontSize="1.3">1000</text>
            <text x="158.4" y="-1" className="cad-txt-dim" fontSize="1.3">800</text>
            <text x="171.2" y="-1" className="cad-txt-dim" fontSize="1.2">50</text>
            <line x1={ew} y1="0" x2={ew + 8} y2="0" className="cad-dim" />
            <path d={`M ${ew + 8},0 L ${ew + 6},-1 L ${ew + 6},1 Z`} fill="#000" />
            <text x={ew + 10} y="0.8" className="cad-txt-tag">T10-U BAR</text>
          </g>

          {/* Vertical Extension Witness Lines down to Plan Profile */}
          <g id="witness-lines-plan">
            <line x1="0" y1="-22" x2="0" y2="0" className="cad-thin" stroke="#888" />
            <line x1={ew} y1="-22" x2={ew} y2="0" className="cad-thin" stroke="#888" />
            <line x1={dOffLeft} y1="-2" x2={dOffLeft} y2="0" className="cad-thin" stroke="#888" />
            <line x1={dOffRight} y1="-2" x2={dOffRight} y2="0" className="cad-thin" stroke="#888" />
            <line x1={retSvg} y1="-18" x2={retSvg} y2="4.5" className="cad-thin" stroke="#888" />
            <line x1={ew - retSvg} y1="-18" x2={ew - retSvg} y2="4.5" className="cad-thin" stroke="#888" />
            <line x1={recessX1} y1="-18" x2={recessX1} y2="0" className="cad-thin" stroke="#888" />
            <line x1={recessX2} y1="-18" x2={recessX2} y2="0" className="cad-thin" stroke="#888" />
            {pockets.map((pkt, idx) => (
              <line key={`plan-sleeve-${idx}`} x1={pkt.sleeveX} y1="-10" x2={pkt.sleeveX} y2="0" className="cad-thin" stroke="#888" />
            ))}
          </g>

          {/* Left Dimensions: 125, 175 125, 63 63 */}
          <g transform="translate(-6, 0)">
            <line x1="0" y1="0" x2="0" y2="4.5" className="cad-dim" markerStart="url(#dim-slash)" markerEnd="url(#dim-slash)" />
            <text x="-1.5" y="2.5" className="cad-txt-dim" fontSize="1.3" transform="rotate(-90 -1.5 2.5)">125</text>
            <line x1="-4" y1="0" x2="-4" y2="8.4" className="cad-dim" markerStart="url(#dim-slash)" markerEnd="url(#dim-slash)" />
            <text x="-5.5" y="4.2" className="cad-txt-dim" fontSize="1.3" transform="rotate(-90 -5.5 4.2)">175 125</text>
            <line x1="-8" y1="0" x2="-8" y2="8.4" className="cad-dim" markerStart="url(#dim-slash)" markerEnd="url(#dim-slash)" />
            <text x="-9.5" y="4.2" className="cad-txt-dim" fontSize="1.3" transform="rotate(-90 -9.5 4.2)">63 63</text>
          </g>

          {/* Plan Wall Profile with 1020mm Corbel Returns & 750mm Central Recess */}
          <path
            d={`M 0,0 L ${ew},0 L ${ew},8.4 L ${ew - retSvg},8.4 L ${ew - retSvg},4.5 L ${recessX2},4.5 L ${recessX2},2.5 L ${recessX1},2.5 L ${recessX1},4.5 L ${retSvg},4.5 L ${retSvg},8.4 L 0,8.4 Z`}
            className="cad-thick"
            fill="#fafafa"
          />

          {/* Corner notch solid cuts in plan */}
          <rect x="0" y="0" width={dOffLeft} height="4.5" fill="#000" />
          <rect x={dOffRight} y="0" width={dOffLeft} height="4.5" fill="#000" />

          {/* 4 Column Pocket Cutouts in Plan (200mm each) */}
          {pockets.map((pkt) => (
            <g key={`plan-pkt-${pkt.id}`}>
              <rect
                x={pkt.x}
                y="0"
                width={pocketW}
                height="4.5"
                className="cad-thick"
                fill="#ffffff"
              />
              <rect
                x={pkt.sleeveX - 1.2}
                y="1.0"
                width="2.4"
                height="2.5"
                className="cad-medium"
                fill="#000"
              />
            </g>
          ))}

          {/* Central 750 Recess label in plan */}
          <text x={ew / 2} y="1.8" className="cad-txt-dim" fontSize="1.4" textAnchor="middle" fill="#666">
            750 RECESS
          </text>

          {/* PT Duct Holes (40 Dia) */}
          <circle cx="20" cy="2.2" r="1.1" className="cad-thin" fill="#fff" />
          <circle cx={ew / 2} cy="2.2" r="1.1" className="cad-thin" fill="#fff" />
          <circle cx={ew - 20} cy="2.2" r="1.1" className="cad-thin" fill="#fff" />

          {/* Central Dowel Loop Array in Section 3 matching Image 2 */}
          <g id="sec3-rebar-bundle" transform={`translate(${ew * 0.46}, 8.4)`}>
            {Array.from({ length: 6 }).map((_, idx) => (
              <line
                key={idx}
                x1={idx * 1.6}
                y1="0"
                x2={idx * 1.6}
                y2="14"
                className="cad-rebar"
                strokeWidth="0.35"
              />
            ))}
            {/* Rebar extension dimension: 930 */}
            <line x1="12" y1="0" x2="12" y2="14" className="cad-dim" markerStart="url(#dim-slash)" markerEnd="url(#dim-slash)" />
            <text x="13.5" y="7.5" className="cad-txt-dim" fontSize="1.4">930</text>

            {/* Stacked Rebar Callouts to the Left: L1, L, K, J */}
            {[
              { tag: "L1", cy: 2 },
              { tag: "L", cy: 5.5 },
              { tag: "K", cy: 9 },
              { tag: "J", cy: 12.5 },
            ].map((rb, idx) => (
              <g key={idx}>
                <line x1="0" y1={rb.cy} x2="-8" y2={rb.cy} className="cad-dim" />
                <circle cx="-10.5" cy={rb.cy} r="2" className="cad-thin" fill="#fff" />
                <text x="-10.5" y={rb.cy + 0.7} className="cad-txt" fontSize="1.8" fontWeight="bold" textAnchor="middle">{rb.tag}</text>
                <text x="-13.5" y={rb.cy + 0.7} className="cad-txt" fontSize="1.5" textAnchor="end">-T16 @150 mm</text>
              </g>
            ))}
          </g>

          {/* Detail Indicator 3 on Section 3 */}
          <g transform={`translate(${ew * 0.58}, 22)`}>
            <circle cx="0" cy="0" r="3" className="cad-medium" fill="#fff" />
            <text x="0" y="1" className="cad-txt" fontSize="2.8" fontWeight="bold" textAnchor="middle">3</text>
            <path d="M -3.5,0 L 3.5,0 L 0,-4 Z" className="cad-thin" fill="none" />
          </g>

          {/* Title Circle 3 */}
          <g transform={`translate(${ew / 2}, 34)`}>
            <circle cx="-16" cy="-0.8" r="3" className="cad-medium" fill="#fff" />
            <text x="-16" y="0.2" className="cad-txt" fontSize="2.8" fontWeight="bold" textAnchor="middle">3</text>
            <text x="-10" y="0.2" className="cad-hdr" textAnchor="start">
              SECTION
            </text>
            <text x="-10" y="4.5" className="cad-txt" fontSize="2" fontWeight="bold">
              1 : 40
            </text>
          </g>
        </g>

        {/* ======================================================== */}
        {/* PROJECTING BAR SCHEDULE TABLE (MIDDLE-RIGHT)              */}
        {/* Placement: X=236, Y=134, Width=48                        */}
        {/* ======================================================== */}
        <g id="tbl-projecting-pw02" transform="translate(236, 134)">
          <rect x="0" y="0" width="48" height="5" fill="#000" />
          <text x="24" y="3.5" fill="#fff" fontSize="2" fontWeight="bold" textAnchor="middle">
            Projecting Bar Schedule
          </text>
          <rect x="0" y="5" width="48" height="12" className="cad-medium" />
          <line x1="14" y1="5" x2="14" y2="17" className="cad-thin" />
          <line x1="36" y1="5" x2="36" y2="17" className="cad-thin" />
          <line x1="0" y1="10" x2="48" y2="10" className="cad-thin" />

          <text x="7" y="8.8" className="cad-tbl-th">Ref.No</text>
          <text x="25" y="8.8" className="cad-tbl-th">Bar Diameter</text>
          <text x="42" y="8.8" className="cad-tbl-th">Count</text>

          <text x="7" y="14.5" className="cad-tbl-td">N5</text>
          <text x="25" y="14.5" className="cad-tbl-td">{dowelDia} mm</text>
          <text x="42" y="14.5" className="cad-tbl-td">{dowelCount}</text>
        </g>

        {/* ======================================================== */}
        {/* NOTCH DETAIL (SCALE 1:10) WITH REVISION CLOUD BORDER     */}
        {/* Placement: X=196, Y=230                                  */}
        {/* ======================================================== */}
        <g id="notch-detail-pw02" transform="translate(196, 230)">
          {/* Revision Cloud Surrounding Notch Detail */}
          <path
            d="M -16,-12 Q -12,-16 -6,-14 Q 0,-18 8,-15 Q 16,-17 22,-12 Q 28,-7 26,0 Q 30,8 24,16 Q 18,22 10,20 Q 2,24 -6,21 Q -14,23 -18,17 Q -22,10 -20,2 Q -22,-6 -16,-12 Z"
            className="cad-thin"
            fill="none"
          />

          {/* Stepped Rebate Geometry */}
          <path
            d="M -10,-4 L 2,-4 L 2,-9 L 14,-9 L 14,8 L -10,8 Z"
            className="cad-thick"
            fill="#fafafa"
          />
          <line x1="2" y1="-4" x2="14" y2="-4" className="cad-medium" />
          <line x1="2" y1="-9" x2="2" y2="-4" className="cad-thick" />

          {/* Notch Dimensions: 50 50 at top, 10 at side */}
          <line x1="2" y1="-12" x2="14" y2="-12" className="cad-dim" markerStart="url(#dim-slash)" markerEnd="url(#dim-slash)" />
          <text x="8" y="-13" className="cad-txt-dim" fontSize="1.8">50 50</text>

          <line x1="16" y1="-9" x2="16" y2="-4" className="cad-dim" markerStart="url(#dim-slash)" markerEnd="url(#dim-slash)" />
          <text x="19" y="-6" className="cad-txt-dim" fontSize="1.8">10</text>

          {/* Notch Detail Title */}
          <text x="2" y="15" className="cad-hdr" textAnchor="middle">
            NOTCH DETAIL
          </text>
          <text x="2" y="19" className="cad-txt" fontSize="2" fontWeight="bold" textAnchor="middle">
            1 : 10
          </text>
        </g>

        {/* ======================================================== */}
        {/* 3D VIEW (VIEW 4)                                         */}
        {/* Placement: X=248, Y=172                                  */}
        {/* ======================================================== */}
        <g id="view-3d-pw02" transform="translate(248, 172)">
          {/* Main 3D Panel Faces */}
          <polygon points="0,15 48,-10 48,52 0,77" className="cad-thick" fill="#f8f8f8" />
          <polygon points="0,15 48,-10 54,-7 6,18" className="cad-thick" fill="#ebebeb" />
          <polygon points="48,-10 54,-7 54,55 48,52" className="cad-thick" fill="#d8d8d8" />

          {/* 3D Corbel Step Shelf */}
          <polygon points="0,22 48,-3 48,2 0,27" className="cad-medium" fill="#e2e2e2" />
          <line x1="0" y1="22" x2="48" y2="-3" className="cad-thick" />

          {/* 3D Column Pockets on Corbel Shelf */}
          {[6, 18, 28, 42].map((px, idx) => (
            <rect
              key={idx}
              x={px}
              y={21 - px * 0.52}
              width="2.6"
              height="4"
              className="cad-medium"
              fill="#ffffff"
            />
          ))}

          {/* Top Erection Sleeves in 3D */}
          {[6, 18, 28, 42].map((lx, idx) => (
            <g key={idx}>
              <rect
                x={lx + 0.5}
                y={15 - lx * 0.52}
                width="2"
                height="1.8"
                className="cad-medium"
                fill="#ffffff"
              />
              <circle cx={lx + 1.5} cy={15.9 - lx * 0.52} r="0.5" fill="#000" />
            </g>
          ))}

          {/* Split starter dowels at base in 3D (Left group & Right group with 750 recess gap) */}
          {Array.from({ length: 14 }).map((_, d) => {
            const sx = (d / 13) * 20;
            const sy = 77 - (sx * 25) / 48;
            return (
              <line key={`3d-l-${d}`} x1={sx} y1={sy} x2={sx + 8} y2={sy + 7} className="cad-rebar" strokeWidth="0.3" />
            );
          })}
          {Array.from({ length: 14 }).map((_, d) => {
            const sx = 28 + (d / 13) * 20;
            const sy = 77 - (sx * 25) / 48;
            return (
              <line key={`3d-r-${d}`} x1={sx} y1={sy} x2={sx + 8} y2={sy + 7} className="cad-rebar" strokeWidth="0.3" />
            );
          })}

          {/* Title Circle 4 */}
          <g transform="translate(18, 91)">
            <circle cx="-16" cy="-0.8" r="3" className="cad-medium" fill="#fff" />
            <text x="-16" y="0.2" className="cad-txt" fontSize="2.8" fontWeight="bold" textAnchor="middle">4</text>
            <text x="-10" y="0.5" className="cad-hdr" textAnchor="start">
              3D VIEW
            </text>
          </g>
        </g>

        {/* ======================================================== */}
        {/* PRODUCTION SCHEDULE TABLES (BOTTOM-LEFT & CENTER)         */}
        {/* Exact placement and format from Image 2                  */}
        {/* ======================================================== */}
        {/* 1. Weight Schedule */}
        <g id="tbl-weight-bottom" transform="translate(10, 222)">
          <rect x="0" y="0" width="58" height="5" fill="#000" />
          <text x="29" y="3.5" fill="#fff" fontSize="2" fontWeight="bold" textAnchor="middle">
            Weight Schedule For {panelMark}
          </text>
          <rect x="0" y="5" width="58" height="12" className="cad-medium" />
          <line x1="18" y1="5" x2="18" y2="17" className="cad-thin" />
          <line x1="38" y1="5" x2="38" y2="17" className="cad-thin" />
          <line x1="0" y1="10" x2="58" y2="10" className="cad-thin" />

          <text x="9" y="8.8" className="cad-tbl-th">Dwg,No</text>
          <text x="28" y="8.8" className="cad-tbl-th">Volume</text>
          <text x="48" y="8.8" className="cad-tbl-th">Weight</text>

          <text x="9" y="14.8" className="cad-tbl-td">{panelMark}</text>
          <text x="28" y="14.8" className="cad-tbl-td">{volume.toFixed(2)} m³</text>
          <text x="48" y="14.8" className="cad-tbl-td">{weight.toFixed(2)} kg</text>
        </g>

        {/* 2. Insert Schedule */}
        <g id="tbl-insert-bottom" transform="translate(10, 244)">
          <rect x="0" y="0" width="58" height="5" fill="#000" />
          <text x="29" y="3.5" fill="#fff" fontSize="2" fontWeight="bold" textAnchor="middle">
            Insert Schedule For {panelMark}
          </text>
          <rect x="0" y="5" width="58" height="21" className="cad-medium" />
          <line x1="16" y1="5" x2="16" y2="26" className="cad-thin" />
          <line x1="42" y1="5" x2="42" y2="26" className="cad-thin" />
          <line x1="0" y1="10" x2="58" y2="10" className="cad-thin" />

          <text x="8" y="8.8" className="cad-tbl-th">Ref,No</text>
          <text x="29" y="8.8" className="cad-tbl-th">Type</text>
          <text x="50" y="8.8" className="cad-tbl-th">Count</text>

          <text x="8" y="14.2" className="cad-tbl-td">N1</text>
          <text x="29" y="14.2" className="cad-tbl-td" fontSize="1.5">RR-SA-3.0-160</text>
          <text x="50" y="14.2" className="cad-tbl-td">4</text>
          <line x1="0" y1="15.5" x2="58" y2="15.5" className="cad-thin" />

          <text x="8" y="19.5" className="cad-tbl-td">N4</text>
          <text x="29" y="19.5" className="cad-tbl-td" fontSize="1.5">RR-SA-1.4-160</text>
          <text x="50" y="19.5" className="cad-tbl-td">8</text>
          <line x1="0" y1="20.8" x2="58" y2="20.8" className="cad-thin" />

          <text x="8" y="24.8" className="cad-tbl-td">N10</text>
          <text x="29" y="24.8" className="cad-tbl-td" fontSize="1.5">40 Dia Duct</text>
          <text x="50" y="24.8" className="cad-tbl-td">4</text>
        </g>

        {/* 3. Typical Schedule */}
        <g id="tbl-typical-bottom" transform="translate(74, 244)">
          <rect x="0" y="0" width="60" height="5" fill="#000" />
          <text x="30" y="3.5" fill="#fff" fontSize="2" fontWeight="bold" textAnchor="middle">
            Typical Schedule For {panelMark}
          </text>
          <rect x="0" y="5" width="60" height="21" className="cad-medium" />
          <line x1="20" y1="5" x2="20" y2="26" className="cad-thin" />
          <line x1="42" y1="5" x2="42" y2="26" className="cad-thin" />
          <line x1="0" y1="10" x2="60" y2="10" className="cad-thin" />

          <text x="10" y="8.8" className="cad-tbl-th">Dwg,No</text>
          <text x="31" y="8.8" className="cad-tbl-th">Mark</text>
          <text x="51" y="8.8" className="cad-tbl-th">Count</text>

          <text x="10" y="14.2" className="cad-tbl-td">{panelMark}</text>
          <text x="31" y="14.2" className="cad-tbl-td">PW-02</text>
          <text x="51" y="14.2" className="cad-tbl-td">1</text>
          <line x1="0" y1="15.5" x2="60" y2="15.5" className="cad-thin" />

          <text x="10" y="19.5" className="cad-tbl-td">{panelMark}</text>
          <text x="31" y="19.5" className="cad-tbl-td">PW-04</text>
          <text x="51" y="19.5" className="cad-tbl-td">1</text>
          <line x1="0" y1="20.8" x2="60" y2="20.8" className="cad-thin" />

          {/* Summary Count Row */}
          <text x="51" y="24.8" className="cad-tbl-td" fontWeight="bold">2</text>
        </g>
      </svg>
    </div>
  );
}

function PrecastShortWallMouldSvg({
  sheet,
  title,
  r,
  index = 0,
  count = 1,
  className = "",
}: PrecastPanelMouldDrawingProps) {
  const panelMark = (sheet.element || "PW-01").toUpperCase();
  const sheetNo = sheet.number || `${panelMark}(M)`;
  const isShortWall = true;

  const concreteBoxes = sheet.boxes?.filter(b => b.layer === "concrete") || [];
  const mainBox = concreteBoxes.find(b => Math.max(b.w, b.d) > 1000) || concreteBoxes[0];
  const corbelBox = concreteBoxes.find(b => b !== mainBox && (b.h < (mainBox?.h || 3000)));

  const inL = Number(r?.inputs?.length) || 6000;
  const inW = Number(r?.inputs?.width) || 2500;
  const inH = Number(r?.inputs?.height) || 3000;
  const inT = Number(r?.inputs?.wall) || 125;
  const inTb = Number(r?.inputs?.base) || 150;

  const L = mainBox ? Math.max(mainBox.w, mainBox.d) : inW + 2 * inT;
  const H = mainBox ? mainBox.h : inH + inTb;
  const t = mainBox ? Math.min(mainBox.w, mainBox.d) : inT;

  const corbelW = corbelBox ? (corbelBox.w > corbelBox.d ? corbelBox.d : corbelBox.w) : 175;
  const corbelH = corbelBox ? corbelBox.h : 200;
  const corbelLength = corbelBox ? Math.max(corbelBox.w, corbelBox.d) : L - 2 * t;
  const endReturn = Math.max(t, Math.round((L - corbelLength) / 2));

  const corbelDrop = Math.round(H * (660 / 3150));
  const toeH = Math.round(H * (730 / 3150));
  const midH = H - corbelDrop - toeH;

  const dowelBars = r?.bars?.filter(b =>
    b.element === panelMark &&
    (b.shape === "M_17A" || b.shape.includes("L-bar") || b.mark === "N5" || b.mark === "G" || b.mark === "V1" || b.notes?.toLowerCase().includes("starter"))
  ) || [];
  const dowelDia = dowelBars[0]?.dia || 10;
  const dowelCount = dowelBars.length > 0 ? dowelBars.reduce((sum, b) => sum + b.count, 0) : 56;
  const dowelSpacing = 100;
  const dowelProj = 495;

  const isStdShortWall = Math.abs(L - 2750) < 50 && Math.abs(H - 3150) < 50 && Math.abs(t - 125) < 10;
  const volume = isStdShortWall ? 1.2842 : Math.max((L * t * H) / 1e9, (L * (t + corbelW * 0.22) * H) / 1e9);
  const weight = isStdShortWall ? 3210.49 : Math.round(volume * 2500 * 100) / 100;

  const typicalPanels = sheet.typical && sheet.typical.length > 0 ? sheet.typical : ["PW-01", "PW-03"];
  const clearBay = L - 2 * endReturn;
  const insertOffset = Math.round(L * 0.207);
  const insertSpan = L - 2 * insertOffset;
  const ductSpan = L - 126;
  const dowelBay = Math.round((clearBay - 4 * 50) / 3);

  const calculatedLitres = r?.basis?.qty
    ? Math.round(r.basis.qty)
    : Math.round((inL * inW * inH) / 1e6);
  const isCustom = isCustomizedTank(r?.inputs as any);
  const tankCapacity = `${calculatedLitres}L`;
  const displayProject = title?.project && title.project !== "Aurora Manufacturing - North Plant"
    ? title.project
    : isCustom
    ? `CUSTOMIZED ${tankCapacity} TANK (${inL} × ${inW} × ${inH})`
    : `${tankCapacity} TANK FOR VME PRECAST`;

  const ew = 88;
  const eh = 100.8;
  const yCorbelDrop = 44 + eh * (corbelDrop / H);
  const yMidDrop = 44 + eh * ((corbelDrop + midH) / H);

  return (
    <div className={`w-full overflow-x-auto bg-white text-black font-sans select-none ${className}`}>
      <svg
        viewBox="0 0 420 297"
        className="w-full h-auto max-w-full drop-shadow-sm border border-neutral-400 bg-white"
        style={{ fontFamily: "'Inter', 'Segoe UI', Arial, sans-serif" }}
        role="img"
        aria-label={`${sheetNo} Mould Drawing`}
      >
        <CadSvgDefs />
        <rect width="420" height="297" fill="#ffffff" />
        <rect x="5" y="5" width="410" height="287" className="cad-thick" />
        <rect x="7" y="7" width="406" height="283" className="cad-thin" />
        <line x1="338" y1="7" x2="338" y2="290" className="cad-thick" />

        <TitleStripGroup
          displayProject={displayProject}
          title={title}
          panelMark={panelMark}
          sheetNo={sheetNo}
          index={index}
          count={count}
          scaleText="As indicated"
        />

        {/* Schedules */}
        <g id="schedules-pw01" transform="translate(250, 12)">
          <g id="tbl-typical">
            <rect x="0" y="0" width="76" height="5.5" fill="#000" />
            <text x="38" y="3.8" fill="#fff" fontSize="2.2" fontWeight="bold" textAnchor="middle">
              Typical Schedule For {panelMark}
            </text>
            <rect x="0" y="5.5" width="76" height={typicalPanels.length * 5 + 5} className="cad-medium" />
            <line x1="0" y1="10.5" x2="76" y2="10.5" className="cad-thin" />
            <line x1="26" y1="5.5" x2="26" y2={typicalPanels.length * 5 + 10.5} className="cad-thin" />
            <line x1="52" y1="5.5" x2="52" y2={typicalPanels.length * 5 + 10.5} className="cad-thin" />

            <text x="13" y="9.2" className="cad-tbl-th">Dwg,No</text>
            <text x="39" y="9.2" className="cad-tbl-th">Mark</text>
            <text x="64" y="9.2" className="cad-tbl-th">Count</text>

            {typicalPanels.map((pMark, idx) => {
              const ty = 10.5 + idx * 5;
              return (
                <g key={pMark}>
                  <text x="13" y={ty + 3.7} className="cad-tbl-td">{panelMark}</text>
                  <text x="39" y={ty + 3.7} className="cad-tbl-td">{pMark}</text>
                  <text x="64" y={ty + 3.7} className="cad-tbl-td">1</text>
                  <line x1="0" y1={ty + 5} x2="76" y2={ty + 5} className="cad-thin" />
                </g>
              );
            })}
          </g>

          <g id="tbl-inserts" transform="translate(0, 24)">
            <rect x="0" y="0" width="76" height="5.5" fill="#000" />
            <text x="38" y="3.8" fill="#fff" fontSize="2.2" fontWeight="bold" textAnchor="middle">
              Insert Schedule For {panelMark}
            </text>
            <rect x="0" y="5.5" width="76" height="25" className="cad-medium" />
            <line x1="0" y1="10.5" x2="76" y2="10.5" className="cad-thin" />
            <line x1="20" y1="5.5" x2="20" y2="30.5" className="cad-thin" />
            <line x1="54" y1="5.5" x2="54" y2="30.5" className="cad-thin" />

            <text x="10" y="9.2" className="cad-tbl-th">Ref,No</text>
            <text x="37" y="9.2" className="cad-tbl-th">Type</text>
            <text x="65" y="9.2" className="cad-tbl-th">Count</text>

            {[
              { ref: "N1", type: "RR-SA-3.0-160", count: "2" },
              { ref: "N2", type: "30 Dia Duct", count: "14" },
              { ref: "N4", type: "RR-SA-1.4-160", count: "2" },
              { ref: "N10", type: "40 Dia Duct", count: "4" },
            ].map((ins, idx) => {
              const iy = 10.5 + idx * 5;
              return (
                <g key={ins.ref}>
                  <text x="10" y={iy + 3.7} className="cad-tbl-td">{ins.ref}</text>
                  <text x="37" y={iy + 3.7} className="cad-tbl-td" fontSize="1.6">{ins.type}</text>
                  <text x="65" y={iy + 3.7} className="cad-tbl-td">{ins.count}</text>
                  <line x1="0" y1={iy + 5} x2="76" y2={iy + 5} className="cad-thin" />
                </g>
              );
            })}
          </g>

          <g id="tbl-weight" transform="translate(0, 58)">
            <rect x="0" y="0" width="76" height="5.5" fill="#000" />
            <text x="38" y="3.8" fill="#fff" fontSize="2.2" fontWeight="bold" textAnchor="middle">
              Weight Schedule For {panelMark}
            </text>
            <rect x="0" y="5.5" width="76" height="11" className="cad-medium" />
            <line x1="24" y1="5.5" x2="24" y2="16.5" className="cad-thin" />
            <line x1="49" y1="5.5" x2="49" y2="16.5" className="cad-thin" />
            <line x1="0" y1="10.5" x2="76" y2="10.5" className="cad-thin" />

            <text x="12" y="9.2" className="cad-tbl-th">Dwg,No</text>
            <text x="36.5" y="9.2" className="cad-tbl-th">Volume</text>
            <text x="62.5" y="9.2" className="cad-tbl-th">Weight</text>

            <text x="12" y="14.8" className="cad-tbl-td">{panelMark}</text>
            <text x="36.5" y="14.8" className="cad-tbl-td">{volume.toFixed(2)} m³</text>
            <text x="62.5" y="14.8" className="cad-tbl-td">{weight.toFixed(2)} kg</text>
          </g>

          <g id="tbl-projecting" transform="translate(0, 78)">
            <rect x="0" y="0" width="76" height="5.5" fill="#000" />
            <text x="38" y="3.8" fill="#fff" fontSize="2.2" fontWeight="bold" textAnchor="middle">
              Projecting Bar Schedule
            </text>
            <rect x="0" y="5.5" width="76" height="11" className="cad-medium" />
            <line x1="22" y1="5.5" x2="22" y2="16.5" className="cad-thin" />
            <line x1="54" y1="5.5" x2="54" y2="16.5" className="cad-thin" />
            <line x1="0" y1="10.5" x2="76" y2="10.5" className="cad-thin" />

            <text x="11" y="9.2" className="cad-tbl-th">Ref.No</text>
            <text x="38" y="9.2" className="cad-tbl-th">Bar Diameter</text>
            <text x="65" y="9.2" className="cad-tbl-th">Count</text>

            <text x="11" y="14.8" className="cad-tbl-td">N5</text>
            <text x="38" y="14.8" className="cad-tbl-td">{dowelDia} mm</text>
            <text x="65" y="14.8" className="cad-tbl-td">{dowelCount}</text>
          </g>
        </g>

        {/* View A: ELEVATION (Scale 1:30) */}
        <g id="view-elevation" transform="translate(62, 22)">
          <rect x="0" y="44" width={ew} height={eh} className="cad-thick" fill="#fafafa" />
          <path
            d={`M 0,44 L 4,44 L 4,50.6 L ${ew - 4},50.6 L ${ew - 4},44 L ${ew},44`}
            className="cad-medium"
          />
          <line x1="4" y1="50.6" x2={ew - 4} y2="50.6" className="cad-thick" />

          {[90, 88, 78.5, 67.7, 56.9, 46.1, 35.3, 24.5, 13.7].map((dy, idx) => {
            const py = 44 + dy;
            return (
              <g key={idx}>
                <rect x="0" y={py - 1.5} width="2.8" height="3" className="cad-medium" fill="#fff" />
                <circle cx="1.4" cy={py} r="0.8" className="cad-thin" />
                <rect x={ew - 2.8} y={py - 1.5} width="2.8" height="3" className="cad-medium" fill="#fff" />
                <circle cx={ew - 1.4} cy={py} r="0.8" className="cad-thin" />
              </g>
            );
          })}

          <rect x="17.5" y="41.5" width="3.5" height="3" className="cad-medium" fill="#fff" />
          <circle cx="19.2" cy="43" r="1" className="cad-thin" />
          <rect x={ew - 21} y="41.5" width="3.5" height="3" className="cad-medium" fill="#fff" />
          <circle cx={ew - 19.3} cy="43" r="1" className="cad-thin" />

          {Array.from({ length: 45 }).map((_, b) => {
            const bx = 4 + (b * (ew - 8)) / 44;
            return (
              <line
                key={b}
                x1={bx}
                y1={44 + eh}
                x2={bx}
                y2={44 + eh + 16.5}
                className="cad-rebar"
              />
            );
          })}
          <line x1="4" y1={44 + eh + 16.5} x2={ew - 4} y2={44 + eh + 16.5} className="cad-thin" strokeDasharray="0.8 0.4" />

          {/* Top Extension Witness Lines */}
          <line x1="0" y1="10" x2="0" y2="44" className="cad-dim" strokeDasharray="1 0.5" />
          <line x1={ew} y1="10" x2={ew} y2="44" className="cad-dim" strokeDasharray="1 0.5" />
          <line x1="4.0" y1="16" x2="4.0" y2="44" className="cad-dim" strokeDasharray="1 0.5" />
          <line x1={ew - 4.0} y1="16" x2={ew - 4.0} y2="44" className="cad-dim" strokeDasharray="1 0.5" />

          <line x1="-28" y1="44" x2="0" y2="44" className="cad-dim" strokeDasharray="1 0.5" />
          <line x1="-21" y1={yCorbelDrop} x2="0" y2={yCorbelDrop} className="cad-dim" strokeDasharray="1 0.5" />
          <line x1="-21" y1={yMidDrop} x2="0" y2={yMidDrop} className="cad-dim" strokeDasharray="1 0.5" />
          <line x1="-28" y1={44 + eh} x2="0" y2={44 + eh} className="cad-dim" strokeDasharray="1 0.5" />

          {/* Tier 1: LENGTH */}
          <g id="elev-tier1">
            <line x1="-28" y1="10" x2={ew} y2="10" className="cad-dim" />
            <line x1="0" y1="9" x2="0" y2="11" className="cad-dim" markerStart="url(#dim-slash)" markerEnd="url(#dim-slash)" />
            <line x1={ew} y1="9" x2={ew} y2="11" className="cad-dim" markerStart="url(#dim-slash)" markerEnd="url(#dim-slash)" />
            <text x={ew / 2} y="8.8" className="cad-txt-dim">{L}</text>
            <line x1={ew} y1="10" x2={ew + 8} y2="10" className="cad-dim" />
            <path d={`M ${ew + 8},10 L ${ew + 6},9 L ${ew + 6},11 Z`} fill="#000" />
            <text x={ew + 10} y="10.8" className="cad-txt-tag">LENGTH</text>
            <line x1="-28" y1="10" x2="-28" y2={44 + eh} className="cad-dim" />
            <line x1="-29" y1="44" x2="-27" y2="44" className="cad-dim" markerStart="url(#dim-slash)" markerEnd="url(#dim-slash)" />
            <line x1="-29" y1={44 + eh} x2="-27" y2={44 + eh} className="cad-dim" markerStart="url(#dim-slash)" markerEnd="url(#dim-slash)" />
            <text x="-30" y={44 + eh / 2} className="cad-txt-dim" transform={`rotate(-90 -30 ${44 + eh / 2})`}>{H}</text>
          </g>

          {/* Tier 2: GEOMETRY */}
          <g id="elev-tier2">
            <line x1="-21" y1="16" x2={ew} y2="16" className="cad-dim" />
            <line x1="0" y1="15" x2="0" y2="17" className="cad-dim" markerStart="url(#dim-slash)" markerEnd="url(#dim-slash)" />
            <line x1="4.0" y1="15" x2="4.0" y2="17" className="cad-dim" markerStart="url(#dim-slash)" markerEnd="url(#dim-slash)" />
            <line x1={ew - 4.0} y1="15" x2={ew - 4.0} y2="17" className="cad-dim" markerStart="url(#dim-slash)" markerEnd="url(#dim-slash)" />
            <line x1={ew} y1="15" x2={ew} y2="17" className="cad-dim" markerStart="url(#dim-slash)" markerEnd="url(#dim-slash)" />
            <text x="2.0" y="14.8" className="cad-txt-dim">{endReturn}</text>
            <text x={ew / 2} y="14.8" className="cad-txt-dim">{clearBay}</text>
            <text x={ew - 2.0} y="14.8" className="cad-txt-dim">{endReturn}</text>
            <line x1={ew} y1="16" x2={ew + 8} y2="16" className="cad-dim" />
            <path d={`M ${ew + 8},16 L ${ew + 6},15 L ${ew + 6},17 Z`} fill="#000" />
            <text x={ew + 10} y="16.8" className="cad-txt-tag">GEOMETRY</text>
            <line x1="-21" y1="16" x2="-21" y2={44 + eh} className="cad-dim" />
            <line x1="-22" y1="44" x2="-20" y2="44" className="cad-dim" markerStart="url(#dim-slash)" markerEnd="url(#dim-slash)" />
            <line x1="-22" y1={yCorbelDrop} x2="-20" y2={yCorbelDrop} className="cad-dim" markerStart="url(#dim-slash)" markerEnd="url(#dim-slash)" />
            <line x1="-22" y1={yMidDrop} x2="-20" y2={yMidDrop} className="cad-dim" markerStart="url(#dim-slash)" markerEnd="url(#dim-slash)" />
            <line x1="-22" y1={44 + eh} x2="-20" y2={44 + eh} className="cad-dim" markerStart="url(#dim-slash)" markerEnd="url(#dim-slash)" />
            <text x="-23" y={44 + (yCorbelDrop - 44) / 2} className="cad-txt-dim" transform={`rotate(-90 -23 ${44 + (yCorbelDrop - 44) / 2})`}>{corbelDrop}</text>
            <text x="-23" y={yCorbelDrop + (yMidDrop - yCorbelDrop) / 2} className="cad-txt-dim" transform={`rotate(-90 -23 ${yCorbelDrop + (yMidDrop - yCorbelDrop) / 2})`}>{midH}</text>
            <text x="-23" y={yMidDrop + (44 + eh - yMidDrop) / 2} className="cad-txt-dim" transform={`rotate(-90 -23 ${yMidDrop + (44 + eh - yMidDrop) / 2})`}>{toeH}</text>
          </g>

          {/* Tier 3: RECESS */}
          <g id="elev-tier3">
            <line x1="-16" y1="22" x2={ew} y2="22" className="cad-dim" />
            <text x="0.8" y="20.8" className="cad-txt-dim" fontSize="1.4">25 25</text>
            <text x="3.0" y="20.8" className="cad-txt-dim" fontSize="1.4">75</text>
            <text x={ew / 2} y="20.8" className="cad-txt-dim">{clearBay}</text>
            <text x={ew - 3.0} y="20.8" className="cad-txt-dim" fontSize="1.4">75</text>
            <text x={ew - 0.8} y="20.8" className="cad-txt-dim" fontSize="1.4">25 25</text>
            <text x={ew + 10} y="22.8" className="cad-txt-tag">RECESS</text>
          </g>

          {/* Tier 4: N1/N4 */}
          <g id="elev-tier4">
            <line x1="-11" y1="28" x2={ew} y2="28" className="cad-dim" />
            <text x="9.1" y="26.8" className="cad-txt-dim">{insertOffset}</text>
            <text x={ew / 2} y="26.8" className="cad-txt-dim">{insertSpan}</text>
            <text x={ew - 9.1} y="26.8" className="cad-txt-dim">{insertOffset}</text>
            <text x={ew + 14} y="30.5" className="cad-txt-tag" fontSize="1.8">N1/N4</text>
          </g>

          {/* Tier 5: N2 */}
          <g id="elev-tier5">
            <line x1="-7" y1="34" x2={ew} y2="34" className="cad-dim" />
            <text x="1.0" y="32.8" className="cad-txt-dim" fontSize="1.5">63</text>
            <text x={ew / 2} y="32.8" className="cad-txt-dim">2625</text>
            <text x={ew - 1.0} y="32.8" className="cad-txt-dim" fontSize="1.5">63</text>
            <text x={ew + 10} y="34.8" className="cad-txt-tag">N2</text>
          </g>

          {/* Tier 6: CORBEL */}
          <g id="elev-tier6">
            <line x1="-3" y1="40" x2={ew} y2="40" className="cad-dim" />
            <text x="2.0" y="38.8" className="cad-txt-dim">{endReturn}</text>
            <text x={ew / 2} y="38.8" className="cad-txt-dim">{corbelLength}</text>
            <text x={ew - 2.0} y="38.8" className="cad-txt-dim">{endReturn}</text>
            <text x={ew + 10} y="40.8" className="cad-txt-tag">CORBEL</text>
          </g>

          {/* Bottom Dowels Chain */}
          <g transform={`translate(0, ${44 + eh + 18})`}>
            <line x1="0" y1="0" x2={ew} y2="0" className="cad-dim" markerStart="url(#dim-slash)" markerEnd="url(#dim-slash)" />
            <text x="2" y="2.5" className="cad-txt-dim" fontSize="1.6">{endReturn}</text>
            <text x="5" y="2.5" className="cad-txt-dim" fontSize="1.4">50</text>
            <text x="17" y="2.5" className="cad-txt-dim" fontSize="1.6">{dowelBay}</text>
            <text x="29" y="2.5" className="cad-txt-dim" fontSize="1.4">50</text>
            <text x="44" y="2.5" className="cad-txt-dim" fontSize="1.6">{dowelBay}</text>
            <text x="59" y="2.5" className="cad-txt-dim" fontSize="1.4">50</text>
            <text x="71" y="2.5" className="cad-txt-dim" fontSize="1.6">{dowelBay}</text>
            <text x="83" y="2.5" className="cad-txt-dim" fontSize="1.4">50</text>
            <text x="86" y="2.5" className="cad-txt-dim" fontSize="1.6">{endReturn}</text>

            <text x="35" y="10" className="cad-txt" fontSize="1.8" fontWeight="bold">T10@{dowelSpacing}C/C</text>
            <text x="75" y="10" className="cad-txt" fontSize="1.8" fontWeight="bold">T10-U BAR N5</text>
          </g>

          {/* Section Cut Callouts */}
          <g transform={`translate(${ew - 8}, 40)`}>
            <line x1="-14" y1="0" x2="0" y2="0" className="cad-thick" />
            <circle cx="0" cy="0" r="3" className="cad-medium" fill="#fff" />
            <text x="0" y="1" className="cad-txt" fontSize="2.8" fontWeight="bold" textAnchor="middle">1</text>
            <path d="M 3,0 L 7,-2.5 L 7,2.5 Z" fill="#000" />
          </g>
        </g>

        {/* View 1: SECTION (1:30) */}
        <g id="view-section-1" transform="translate(200, 22)">
          <path
            d={`M 0,44 L 2,44 L 2,50.7 L 5.8,50.7 L 5.8,144.8 L 10,144.8 L 10,44 Z`}
            className="cad-thick"
            fill="#fafafa"
          />
          <path d="M 7.2,130 L 7.2,161.3 L 17.5,161.3" className="cad-rebar" />
          <text x="24" y="162" className="cad-txt" fontSize="1.8" fontWeight="bold">N5</text>

          <line x1="-16" y1="12" x2="10" y2="12" className="cad-dim" />
          <text x="7.9" y="10.8" className="cad-txt-dim" fontSize="1.6">{t}</text>
          <text x="18.5" y="12.8" className="cad-txt-tag" fontSize="1.6">LENGTH</text>
          <line x1="-16" y1="12" x2="-16" y2="144.8" className="cad-dim" />
          <text x="-18" y="94.4" className="cad-txt-dim" transform="rotate(-90 -18 94.4)">{H}</text>

          <g transform="translate(6, 182)">
            <circle cx="0" cy="0" r="3.2" className="cad-medium" fill="#fff" />
            <text x="0" y="1.2" className="cad-txt" fontSize="3" fontWeight="bold" textAnchor="middle">1</text>
            <text x="7" y="-0.5" className="cad-hdr">SECTION</text>
            <line x1="6" y1="1.5" x2="28" y2="1.5" className="cad-thin" />
            <text x="7" y="4.5" className="cad-txt" fontSize="2">1 : 30</text>
          </g>
        </g>

        {/* View 2: SECTION 2 / PLAN (1:30) */}
        <g id="view-section-2" transform="translate(62, 218)">
          <rect x="0" y="18" width={ew} height="4.2" className="cad-thick" fill="#fafafa" />
          <path
            d={`M 0,18 L 0,26.8 L 4.0,26.8 L 4.0,22.2 L ${ew - 4.0},22.2 L ${ew - 4.0},26.8 L ${ew},26.8 L ${ew},18 Z`}
            className="cad-thick"
            fill="#fafafa"
          />
          <line x1="4.0" y1="22.2" x2={ew - 4.0} y2="22.2" className="cad-medium" />

          <line x1="11.0" y1="22.2" x2="11.0" y2="54.0" className="cad-rebar" />
          <line x1={ew - 11.0} y1="22.2" x2={ew - 11.0} y2="54.0" className="cad-rebar" />
          <text x="-7.0" y="41.7" className="cad-txt" fontSize="1.8" fontWeight="bold">K -(2)-T20</text>

          <line x1="-22" y1="2" x2={ew} y2="2" className="cad-dim" />
          <text x={ew / 2} y="0.8" className="cad-txt-dim">{L}</text>
          <text x={ew + 10} y="2.8" className="cad-txt-tag">LENGTH</text>

          <g transform={`translate(${ew / 2}, 38)`}>
            <circle cx="-13" cy="0" r="3.2" className="cad-medium" fill="#fff" />
            <text x="-13" y="1.1" className="cad-txt" fontSize="3" fontWeight="bold" textAnchor="middle">2</text>
            <text x="-6" y="-1.2" className="cad-hdr" fontSize="3.2">SECTION</text>
            <line x1="-6" y1="1.0" x2="22" y2="1.0" className="cad-thin" />
            <text x="-6" y="5.0" className="cad-txt" fontSize="2.0">1 : 30</text>
          </g>
        </g>

        {/* View 3: NOTCH DETAIL (1:10) */}
        <g id="view-notch" transform="translate(195, 235)">
          <path
            d="M -12,-6 L 2,-6 L 2,-11 L 14,-11 L 14,8 L -12,8 Z"
            className="cad-thick"
            fill="#fafafa"
          />
          <line x1="2" y1="-15" x2="14" y2="-15" className="cad-dim" markerStart="url(#dim-slash)" markerEnd="url(#dim-slash)" />
          <text x="8" y="-16.2" className="cad-txt-dim" fontSize="1.8">50 50</text>
          <line x1="16.5" y1="-11" x2="16.5" y2="-6" className="cad-dim" markerStart="url(#dim-slash)" markerEnd="url(#dim-slash)" />
          <text x="19.5" y="-8" className="cad-txt-dim" fontSize="1.8">10</text>

          <g transform="translate(0, 22)">
            <circle cx="-16" cy="-2.5" r="3.2" className="cad-medium" fill="#fff" />
            <text x="-16" y="-1.3" className="cad-txt" fontSize="3" fontWeight="bold" textAnchor="middle">3</text>
            <text x="-10" y="-3.5" className="cad-hdr">NOTCH DETAIL</text>
            <line x1="-10" y1="-1.5" x2="26" y2="-1.5" className="cad-thin" />
            <text x="-10" y="2" className="cad-txt" fontSize="2">1 : 10</text>
          </g>
        </g>

        {/* View 4: 3D VIEW */}
        <g id="view-3d" transform="translate(258, 190)">
          <polygon points="0,15 36,-6 36,52 0,73" className="cad-thick" fill="#f5f5f5" />
          <polygon points="0,15 36,-6 42,-3 6,18" className="cad-thick" fill="#e5e5e5" />
          <polygon points="36,-6 42,-3 42,55 36,52" className="cad-thick" fill="#d4d4d4" />
          <polygon points="0,18 36,-3 36,2 0,23" className="cad-medium" fill="#eaeaea" />

          <g transform="translate(18, 86)">
            <circle cx="0" cy="0" r="3.2" className="cad-medium" fill="#fff" />
            <text x="0" y="1.2" className="cad-txt" fontSize="3" fontWeight="bold" textAnchor="middle">4</text>
            <text x="7" y="1.2" className="cad-hdr">3D VIEW</text>
          </g>
        </g>
      </svg>
    </div>
  );
}

/**
 * Parametric Precast Wall Panel Mould Drawing Engine.
 * Dynamically switches between:
 * - PW-02 & PW-04 Long Wall Engine (5700mm, 107 dowels, 2.74m3 volume, 6860kg, 1:40 scale)
 * - PW-01 & PW-03 Short Wall Engine (2750mm, 56 dowels, 1.28m3 volume, 3210kg, 1:30 scale)
 */
export function PrecastPanelMouldDrawing(props: PrecastPanelMouldDrawingProps) {
  const panelMark = (props.sheet.element || "PW-01").toUpperCase();
  const isLongWall = panelMark === "PW-02" || panelMark === "PW-04";

  if (isLongWall) {
    return <PrecastLongWallMouldSvg {...props} />;
  }
  return <PrecastShortWallMouldSvg {...props} />;
}

// Export under both names for 100% backward compatibility
export const PW01MouldDrawing = PrecastPanelMouldDrawing;
