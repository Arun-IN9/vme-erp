import React, { useMemo } from "react";
import { sheetPrimitives, TITLE_BLOCK, type Sheet, type TitleBlock, type Revision } from "@/lib/sheets";
import type { Run } from "@/lib/engine";
import { isCustomizedTank } from "@/lib/products/tank-drawings-registry";
import { wallSvg } from "@/lib/tank-wall-mould";

export interface PrecastPanelReinfDrawingProps {
  sheet: Sheet;
  title?: TitleBlock;
  r?: Run;
  revisions?: Revision[];
  index?: number;
  count?: number;
  className?: string;
}

/**
 * Parametric Precast Wall Panel Reinforcement Drawing Engine (PW-01(R), PW-02(R), etc.).
 * 100% CAD Parity with Official Client Shop Drawing Standard:
 * "C:\Users\Admin\Desktop\VME Drawings\Tank Drawing\PT Tank\45 KL Tank\PW-01(R).pdf"
 *
 * Implements full engineering CAD standards:
 * - View A: ELEVATION REINF (Scale 1:30) with multi-layer mesh (B, C, D), top links (A),
 *   PT duct openings, starter dowels (E2/G), and callout leaders
 * - View 1: SECTION REINF (Scale 1:30) with corbel closed links (A), longitudinal bars (J, K),
 *   shelf trimmers (I2), wall vertical/horizontal bars (C, D, B), and hooked starter dowels
 * - View 2: SECTION REINF (Scale 1:30) with horizontal wall mesh, corner returns (C1), and trimmers (E1)
 * - View 3: U-BAR DETAIL (Scale 1:15) with 30Ø PT Duct sleeve and confining U-bar (E1)
 * - Title Block Strip with Project, General Notes (40mm cover, M40, Fe500), Contractor (VME Precast),
 *   Consultant (ES Structural Consultant), Revision Schedule, Drawing Title, Job ESP22077, Sheet PW-01(R)
 */
export function PrecastPanelReinfDrawing({
  sheet,
  title,
  r,
  revisions = [],
  index = 0,
  count = 1,
  className = "",
}: PrecastPanelReinfDrawingProps) {
  // 1. Identify Panel & Role
  const panelMark = (sheet.element || "PW-01").toUpperCase();
  const sheetNo = sheet.number || `${panelMark}(R)`;
  const isShortWall = panelMark === "PW-01" || panelMark === "PW-03";
  const isLongWall = panelMark === "PW-02" || panelMark === "PW-04";

  // 2. Extract Concrete Geometry
  const concreteBoxes = sheet.boxes?.filter(b => b.layer === "concrete") || [];
  const mainBox = concreteBoxes.find(b => Math.max(b.w, b.d) > 1000) || concreteBoxes[0];
  const corbelBox = concreteBoxes.find(b => b !== mainBox && (b.h < (mainBox?.h || 3000)));

  // Dynamic dimensions based on inputs, active tank run or standard reference
  const inL = Number(r?.inputs?.length) || 6000;
  const inW = Number(r?.inputs?.width) || 2500;
  const inH = Number(r?.inputs?.height) || 3000;
  const inT = Number(r?.inputs?.wall) || 125;
  const inTb = Number(r?.inputs?.base) || 150;

  const L = mainBox ? Math.max(mainBox.w, mainBox.d) : (isLongWall ? inL + inT : inW + 2 * inT);
  const H = mainBox ? mainBox.h : (inH + inTb);
  const t = mainBox ? Math.min(mainBox.w, mainBox.d) : inT;

  const corbelW = corbelBox ? (corbelBox.w > corbelBox.d ? corbelBox.d : corbelBox.w) : 175;
  const corbelH = corbelBox ? corbelBox.h : 200;
  const corbelLength = corbelBox ? Math.max(corbelBox.w, corbelBox.d) : (L - 2 * t);
  const endReturn = Math.max(t, Math.round((L - corbelLength) / 2));
  const clearBay = L - 2 * endReturn;

  // Dynamic Rebar Counts based on actual panel size
  const isStd45 = Math.abs(L - 2750) < 50 && Math.abs(H - 3150) < 50;
  const vertOuterCount = isStd45 ? 28 : Math.max(12, Math.round(clearBay / 100) + 1);
  const vertInnerCount = isStd45 ? 27 : Math.max(12, vertOuterCount - 1);
  const horizCount = isStd45 ? 22 : Math.max(8, Math.round(H / 140));
  const dowelCount = isStd45 ? 28 : vertOuterCount;

  // Project Info & Dynamic Capacity
  const calculatedLitres = r?.basis?.qty
    ? Math.round(r.basis.qty)
    : inL && inW && inH
    ? Math.round((inL * inW * inH) / 1e6)
    : Math.round((L * 2500 * H) / 1e6);
  const isCustom = isCustomizedTank(r?.inputs as any);
  const tankCapacity = `${calculatedLitres}L`;
  const displayProject = title?.project && title.project !== "Aurora Manufacturing - North Plant"
    ? title.project
    : isCustom
    ? `CUSTOMIZED ${tankCapacity} TANK (${inL} × ${inW} × ${inH})`
    : `${tankCapacity} TANK FOR VME PRECAST`;

  // Visual View Scaling for A3: Elevation box width (ew) and height (eh)
  const ew = 88;
  const eh = 100.8;

  // Cutouts / Openings configured on this panel
  const panelHoles: any[] = useMemo(() => {
    const fromComputed = (r as any)?.holesByGroup?.[panelMark];
    if (Array.isArray(fromComputed) && fromComputed.length > 0) return fromComputed;
    try {
      const raw = r?.inputs?.tankHolesConfig;
      if (!raw) return [];
      const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
      const v = parsed[panelMark] || parsed[panelMark.replace(/^TK-/, "")];
      return Array.isArray(v) ? v : (v?.holes || []);
    } catch {
      return [];
    }
  }, [r, panelMark]);

  return (
    <div className={`w-full overflow-x-auto bg-white text-black font-sans select-none ${className}`}>
      <svg
        viewBox="0 0 420 297"
        className="w-full h-auto max-w-full drop-shadow-sm border border-neutral-400 bg-white"
        style={{ fontFamily: "'Inter', 'Segoe UI', Arial, sans-serif" }}
        role="img"
        aria-label={`${sheetNo} Reinforcement Drawing`}
      >
        <defs>
          <style>{`
            .cad-thick { stroke: #000; stroke-width: 0.45; stroke-linecap: round; stroke-linejoin: round; fill: none; }
            .cad-medium { stroke: #000; stroke-width: 0.3; stroke-linecap: round; stroke-linejoin: round; fill: none; }
            .cad-thin { stroke: #111; stroke-width: 0.16; stroke-linecap: round; stroke-linejoin: round; fill: none; }
            .cad-dim { stroke: #222; stroke-width: 0.14; stroke-linecap: round; stroke-linejoin: round; fill: none; }
            .cad-rebar { stroke: #000; stroke-width: 0.38; stroke-linecap: round; stroke-linejoin: round; fill: none; }
            .cad-rebar-sec { stroke: #000; stroke-width: 0.45; stroke-linecap: round; stroke-linejoin: round; fill: none; }
            .cad-txt { font-family: 'Segoe UI', Arial, sans-serif; fill: #000; }
            .cad-txt-dim { font-family: 'Segoe UI', Arial, sans-serif; font-size: 2.1px; fill: #000; text-anchor: middle; }
            .cad-txt-tag { font-family: 'Segoe UI', Arial, sans-serif; font-size: 2px; font-weight: bold; fill: #000; }
            .cad-hdr { font-family: 'Segoe UI', Arial, sans-serif; font-size: 2.6px; font-weight: bold; fill: #000; }
            .cad-tbl-th { font-family: 'Segoe UI', Arial, sans-serif; font-size: 1.8px; font-weight: bold; fill: #000; text-anchor: middle; }
            .cad-tbl-td { font-family: 'Segoe UI', Arial, sans-serif; font-size: 1.7px; fill: #000; text-anchor: middle; }
          `}</style>

          {/* 45° Architectural Slash Tick Marker */}
          <marker
            id="dim-slash-r"
            viewBox="-2 -2 4 4"
            refX="0"
            refY="0"
            markerWidth="3"
            markerHeight="3"
          >
            <line x1="-1.4" y1="1.4" x2="1.4" y2="-1.4" stroke="#000" strokeWidth="0.32" strokeLinecap="round" />
          </marker>
        </defs>

        {/* Opaque Background */}
        <rect width="420" height="297" fill="#ffffff" />

        {/* 1. DOUBLE SHEET BORDER & DIVIDER (A3: 420 x 297 mm) */}
        <rect x="5" y="5" width="410" height="287" className="cad-thick" />
        <rect x="7" y="7" width="406" height="283" className="cad-thin" />
        <line x1="338" y1="7" x2="338" y2="290" className="cad-thick" />

        {/* ======================================================== */}
        {/* TITLE BLOCK & CONSULTANT INFO (RIGHT STRIP: X=338 to 413) */}
        {/* Exact Match to Client Standard from PW-01(R).pdf         */}
        {/* ======================================================== */}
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

          {/* Revision Rows from Official Standard */}
          {[
            { rev: "2", date: "07-03-24", desc: "REVISED AS PER CLOUDED", chkd: "MS", appd: "PRC" },
            { rev: "1", date: "12-09-23", desc: "REVISED AS PER CLOUDED", chkd: "CB", appd: "PRC" },
            { rev: "0", date: "11-09-23", desc: "FOR APPROVAL", chkd: "CB", appd: "PRC" },
          ].map((rv, k) => {
            const ry = 190 + k * 6.5;
            return (
              <g key={rv.rev}>
                <line x1="0" y1={ry + 6.5} x2="75" y2={ry + 6.5} className="cad-thin" />
                <text x="4" y={ry + 4.2} className="cad-tbl-td">{rv.rev}</text>
                <text x="16" y={ry + 4.2} className="cad-tbl-td">{rv.date}</text>
                <text x="42" y={ry + 4.2} className="cad-tbl-td" fontSize="1.5">{rv.desc}</text>
                <text x="63" y={ry + 4.2} className="cad-tbl-td">{rv.chkd}</text>
                <text x="71" y={ry + 4.2} className="cad-tbl-td">{rv.appd}</text>
              </g>
            );
          })}

          {/* DRAWING TITLE BOX */}
          <line x1="0" y1="225" x2="75" y2="225" className="cad-thick" />
          <text x="3" y="221" className="cad-txt" fontSize="2.4" fontWeight="bold">DRAWING TITLE -:</text>
          <text x="6" y="231" className="cad-txt" fontSize="3.2" fontWeight="bold">{panelMark} REINF DRAWING</text>
          <line x1="0" y1="236" x2="75" y2="236" className="cad-thick" />

          {/* METADATA GRID */}
          <line x1="38" y1="236" x2="38" y2="270" className="cad-thin" />
          {[
            [`JOB NO : ${title?.job || "ESP22077"}`, "DRAWN BY:- MN"],
            [`ELEMENT NO : ${panelMark}`, `SHEET SIZE:- ${title?.sheetSize || "A3"}`],
            [`SHEET NO : ${sheetNo}`, `REV.NO:- ${title?.rev || "2"}`],
            ["SCALE : As indicated", `LEVEL : ${title?.level || ""}`],
          ].map(([col1, col2], i) => {
            const gy = 236 + i * 8.5;
            return (
              <g key={i}>
                <line x1="0" y1={gy + 8.5} x2="75" y2={gy + 8.5} className="cad-thin" />
                <text x="3" y={gy + 5.5} className="cad-txt" fontSize="1.8">{col1}</text>
                <text x="40" y={gy + 5.5} className="cad-txt" fontSize="1.8">{col2}</text>
              </g>
            );
          })}
        </g>

        {/* ======================================================== */}
        {/* VIEW A: MAIN ELEVATION REINF (SCALE 1:30)                */}
        {/* Placement: X=60 to 180, Y=22 to 180                      */}
        {/* ======================================================== */}
        <g id="view-elevation-reinf" transform="translate(60, 22)">
          {/* Concrete Outline (Light Ghosting) */}
          <rect x="0" y="44" width={ew} height={eh} className="cad-thin" strokeDasharray="1 0.5" fill="#fafafa" />
          {/* Top Corbel Shelf Contour */}
          <path
            d={`M 0,44 L 4,44 L 4,50.6 L ${ew - 4},50.6 L ${ew - 4},44 L ${ew},44`}
            className="cad-thin"
            strokeDasharray="1 0.5"
          />

          {/* 1. Vertical Reinforcement Mesh (Bars Mark C: T8) */}
          {/* 28 Outer Verticals (C) + 27 Inner Verticals (C) spaced evenly */}
          {Array.from({ length: 28 }).map((_, i) => {
            const vx = 3 + (i * (ew - 6)) / 27;
            return (
              <line
                key={`vc-${i}`}
                x1={vx}
                y1={46}
                x2={vx}
                y2={44 + eh - 2}
                className="cad-rebar"
                strokeWidth="0.32"
              />
            );
          })}

          {/* 2. Horizontal Reinforcement Mesh (Bars Mark D & B: T8) */}
          {/* 22 Horizontal Bars spaced vertically up the wall */}
          {Array.from({ length: 22 }).map((_, j) => {
            const hy = 48 + (j * (eh - 8)) / 21;
            return (
              <line
                key={`hb-${j}`}
                x1={2}
                y1={hy}
                x2={ew - 2}
                y2={hy}
                className="cad-rebar"
                strokeWidth="0.32"
              />
            );
          })}

          {/* 3. Top Corbel Shelf Confinement Links (Mark A: T8 @100 mm) */}
          {Array.from({ length: 14 }).map((_, k) => {
            const cx = 5 + (k * (ew - 10)) / 13;
            return (
              <rect
                key={`ca-${k}`}
                x={cx - 1.5}
                y="45"
                width="3"
                height="5"
                className="cad-rebar"
                strokeWidth="0.28"
                fill="none"
              />
            );
          })}
          {/* Top Mesh Spacing Note */}
          <text x="35" y="42" className="cad-txt" fontSize="2.0" fontWeight="bold">T8 @100 mm</text>
          <line x1="45" y1="42.5" x2="52" y2="45" className="cad-thin" />

          {/* 4. Top Corner Reinforcement & Trimmers (Mark E: -(2)-T10) */}
          <path d="M 2,46 L 2,50 L 8,50" className="cad-rebar" strokeWidth="0.45" />
          <path d={`M ${ew - 2},46 L ${ew - 2},50 L ${ew - 8},50`} className="cad-rebar" strokeWidth="0.45" />

          {/* 5. Projecting Starter Dowel Bars (Mark E2: -(28)-T10 / G: -(56)-T10) */}
          {Array.from({ length: 28 }).map((_, b) => {
            const bx = 3.5 + (b * (ew - 7)) / 27;
            return (
              <g key={`dowel-${b}`}>
                <line
                  x1={bx}
                  y1={44 + eh - 12}
                  x2={bx}
                  y2={44 + eh + 16.5}
                  className="cad-rebar"
                  strokeWidth="0.45"
                />
              </g>
            );
          })}
          {/* Dowel projection baseline */}
          <line x1="3.5" y1={44 + eh + 16.5} x2={ew - 3.5} y2={44 + eh + 16.5} className="cad-thin" strokeDasharray="1 0.5" />

          {/* 6. PT Duct Pockets & Sleeves (N2) along Vertical Edges */}
          {[13.7, 24.5, 35.3, 46.1, 56.9, 67.7, 78.5, 88, 90].map((dy, idx) => {
            const py = 44 + dy;
            return (
              <g key={`pocket-${idx}`}>
                <rect x="0.5" y={py - 1.2} width="2.2" height="2.4" className="cad-thin" fill="#fff" />
                <circle cx="1.6" cy={py} r="0.7" className="cad-thin" />
                <rect x={ew - 2.7} y={py - 1.2} width="2.2" height="2.4" className="cad-thin" fill="#fff" />
                <circle cx={ew - 1.6} cy={py} r="0.7" className="cad-thin" />
              </g>
            );
          })}

          {/* ======================================================== */}
          {/* CUTOUT OPENINGS & IS 456 TRIMMER REINFORCEMENT           */}
          {/* ======================================================== */}
          {panelHoles.map((h: any, idx: number) => {
            const isCircle = h.shape === "circle" || !!h.diameter;
            const wMm = Number(h.width) || Number(h.diameter) || 200;
            const hMm = Number(h.height) || Number(h.diameter) || 200;
            const cxMm = h.cx !== undefined ? Number(h.cx) : (Number(h.x) + wMm / 2);
            const cyMm = h.cy !== undefined ? Number(h.cy) : (Number(h.y) + hMm / 2);

            const sx = (v: number) => (v / Math.max(1, L)) * ew;
            const sy = (v: number) => (v / Math.max(1, H)) * eh;

            // Anchorage extension Ld = 450mm
            const ldMm = 450;
            const ldX = sx(ldMm);
            const ldY = sy(ldMm);

            if (isCircle) {
              const dia = Number(h.diameter) || wMm;
              const cxSvg = sx(cxMm);
              const cySvg = 44 + eh - sy(cyMm);
              const rSvg = Math.max(1.2, (dia / 2 / Math.max(1, L)) * ew);

              return (
                <g key={`reinf-hole-c-${idx}`}>
                  {/* Clean cutout mask over rebar mesh */}
                  <circle cx={cxSvg} cy={cySvg} r={rSvg} fill="#ffffff" stroke="#000000" strokeWidth="0.4" />
                  <circle cx={cxSvg} cy={cySvg} r={Math.max(0.6, rSvg - 0.45)} className="cad-thin" strokeDasharray="0.8 0.4" />

                  {/* IS 456 Top & Bottom Horizontal Trimmers */}
                  <line x1={cxSvg - rSvg - ldX} y1={cySvg - rSvg - 1.2} x2={cxSvg + rSvg + ldX} y2={cySvg - rSvg - 1.2} stroke="#0284c7" strokeWidth="0.55" strokeLinecap="round" />
                  <line x1={cxSvg - rSvg - ldX} y1={cySvg + rSvg + 1.2} x2={cxSvg + rSvg + ldX} y2={cySvg + rSvg + 1.2} stroke="#0284c7" strokeWidth="0.55" strokeLinecap="round" />

                  {/* IS 456 Left & Right Vertical Trimmers */}
                  <line x1={cxSvg - rSvg - 1.2} y1={cySvg - rSvg - ldY} x2={cxSvg - rSvg - 1.2} y2={cySvg + rSvg + ldY} stroke="#0284c7" strokeWidth="0.55" strokeLinecap="round" />
                  <line x1={cxSvg + rSvg + 1.2} y1={cySvg - rSvg - ldY} x2={cxSvg + rSvg + 1.2} y2={cySvg + rSvg + ldY} stroke="#0284c7" strokeWidth="0.55" strokeLinecap="round" />

                  {/* 45° Corner Crack Control Diagonals */}
                  <line x1={cxSvg - rSvg - 2} y1={cySvg - rSvg + 2} x2={cxSvg - rSvg + 2} y2={cySvg - rSvg - 2} stroke="#d97706" strokeWidth="0.45" />
                  <line x1={cxSvg + rSvg - 2} y1={cySvg - rSvg - 2} x2={cxSvg + rSvg + 2} y2={cySvg - rSvg + 2} stroke="#d97706" strokeWidth="0.45" />
                  <line x1={cxSvg - rSvg - 2} y1={cySvg + rSvg - 2} x2={cxSvg - rSvg + 2} y2={cySvg + rSvg + 2} stroke="#d97706" strokeWidth="0.45" />
                  <line x1={cxSvg + rSvg - 2} y1={cySvg + rSvg + 2} x2={cxSvg + rSvg + 2} y2={cySvg + rSvg - 2} stroke="#d97706" strokeWidth="0.45" />

                  {/* Leader callout */}
                  <line x1={cxSvg + rSvg + 1.2} y1={cySvg - rSvg - 1.2} x2={cxSvg + rSvg + 8} y2={cySvg - rSvg - 6} className="cad-thin" />
                  <text x={cxSvg + rSvg + 9} y={cySvg - rSvg - 7} className="cad-txt" fontSize="1.8" fontWeight="bold" fill="#0284c7">
                    2-T12 TRIMMERS (IS 456)
                  </text>
                  <text x={cxSvg + rSvg + 9} y={cySvg - rSvg - 4.5} className="cad-txt" fontSize="1.5" fill="#555">
                    Ø{dia} {h.name || "Sleeve"} + 45° Corner Diagonals
                  </text>
                </g>
              );
            }

            const x0Mm = Number(h.x) || (cxMm - wMm / 2);
            const y0Mm = Number(h.y) || (cyMm - hMm / 2);
            const xSvg = sx(x0Mm);
            const ySvg = 44 + eh - sy(y0Mm + hMm);
            const wSvg = sx(wMm);
            const hSvg = sy(hMm);

            return (
              <g key={`reinf-hole-r-${idx}`}>
                <rect x={xSvg} y={ySvg} width={wSvg} height={hSvg} fill="#ffffff" stroke="#000000" strokeWidth="0.4" />

                {/* IS 456 Top & Bottom Horizontal Trimmers */}
                <line x1={xSvg - ldX} y1={ySvg - 1.2} x2={xSvg + wSvg + ldX} y2={ySvg - 1.2} stroke="#0284c7" strokeWidth="0.55" strokeLinecap="round" />
                <line x1={xSvg - ldX} y1={ySvg + hSvg + 1.2} x2={xSvg + wSvg + ldX} y2={ySvg + hSvg + 1.2} stroke="#0284c7" strokeWidth="0.55" strokeLinecap="round" />

                {/* IS 456 Left & Right Vertical Trimmers */}
                <line x1={xSvg - 1.2} y1={ySvg - ldY} x2={xSvg - 1.2} y2={ySvg + hSvg + ldY} stroke="#0284c7" strokeWidth="0.55" strokeLinecap="round" />
                <line x1={xSvg + wSvg + 1.2} y1={ySvg - ldY} x2={xSvg + wSvg + 1.2} y2={ySvg + hSvg + ldY} stroke="#0284c7" strokeWidth="0.55" strokeLinecap="round" />

                {/* 45° Corner Crack Control Diagonals */}
                <line x1={xSvg - 2.5} y1={ySvg + 2.5} x2={xSvg + 2.5} y2={ySvg - 2.5} stroke="#d97706" strokeWidth="0.45" />
                <line x1={xSvg + wSvg - 2.5} y1={ySvg - 2.5} x2={xSvg + wSvg + 2.5} y2={ySvg + 2.5} stroke="#d97706" strokeWidth="0.45" />
                <line x1={xSvg - 2.5} y1={ySvg + hSvg - 2.5} x2={xSvg + 2.5} y2={ySvg + hSvg + 2.5} stroke="#d97706" strokeWidth="0.45" />
                <line x1={xSvg + wSvg - 2.5} y1={ySvg + hSvg + 2.5} x2={xSvg + wSvg + 2.5} y2={ySvg + hSvg - 2.5} stroke="#d97706" strokeWidth="0.45" />

                {/* Leader callout */}
                <line x1={xSvg + wSvg + 1.2} y1={ySvg - 1.2} x2={xSvg + wSvg + 8} y2={ySvg - 6} className="cad-thin" />
                <text x={xSvg + wSvg + 9} y={ySvg - 7} className="cad-txt" fontSize="1.8" fontWeight="bold" fill="#0284c7">
                  2-T12 TRIMMERS (IS 456)
                </text>
                <text x={xSvg + wSvg + 9} y={ySvg - 4.5} className="cad-txt" fontSize="1.5" fill="#555">
                  {wMm}×{hMm} {h.name || "Cutout"} + 4-T10 Diagonals
                </text>
              </g>
            );
          })}

          {/* ======================================================== */}
          {/* REBAR CALLOUTS & LEADERS ON ELEVATION                     */}
          {/* ======================================================== */}
          {/* Top Left Callout: D -(horizCount)-T8 and B -(horizCount)-T8 */}
          <g transform="translate(-15, 52)">
            <line x1="17" y1="4" x2="3" y2="0" className="cad-thin" />
            <path d="M 17,4 L 15,3.3 L 15.5,4.7 Z" fill="#000" />
            <circle cx="0" cy="0" r="2.2" className="cad-thin" fill="#fff" />
            <text x="0" y="0.8" className="cad-txt" fontSize="1.9" fontWeight="bold" textAnchor="middle">D</text>
            <text x="3.5" y="0.8" className="cad-txt" fontSize="1.8" fontWeight="bold">-({horizCount}) -T8</text>

            <line x1="17" y1="12" x2="3" y2="8" className="cad-thin" />
            <path d="M 17,12 L 15,11.3 L 15.5,12.7 Z" fill="#000" />
            <circle cx="0" cy="8" r="2.2" className="cad-thin" fill="#fff" />
            <text x="0" y="8.8" className="cad-txt" fontSize="1.9" fontWeight="bold" textAnchor="middle">B</text>
            <text x="3.5" y="8.8" className="cad-txt" fontSize="1.8" fontWeight="bold">-({horizCount}) -T8</text>
          </g>

          {/* Top Right Callout: C -(vertOuterCount)-T8 and C -(vertInnerCount)-T8 */}
          <g transform={`translate(${ew + 4}, 50)`}>
            <line x1="-6" y1="2" x2="4" y2="0" className="cad-thin" />
            <path d="M -6,2 L -4,1.3 L -4.5,2.7 Z" fill="#000" />
            <circle cx="7" cy="0" r="2.2" className="cad-thin" fill="#fff" />
            <text x="7" y="0.8" className="cad-txt" fontSize="1.9" fontWeight="bold" textAnchor="middle">C</text>
            <text x="10.5" y="0.8" className="cad-txt" fontSize="1.8" fontWeight="bold">-({vertOuterCount}) -T8</text>

            <line x1="-6" y1="10" x2="4" y2="8" className="cad-thin" />
            <path d="M -6,10 L -4,9.3 L -4.5,10.7 Z" fill="#000" />
            <circle cx="7" cy="8" r="2.2" className="cad-thin" fill="#fff" />
            <text x="7" y="8.8" className="cad-txt" fontSize="1.9" fontWeight="bold" textAnchor="middle">C</text>
            <text x="10.5" y="8.8" className="cad-txt" fontSize="1.8" fontWeight="bold">-({vertInnerCount}) -T8</text>
          </g>

          {/* Top Corbel Corner Leader: E -(2)-T10 */}
          <g transform="translate(-12, 44)">
            <line x1="14" y1="4" x2="2" y2="4" className="cad-thin" />
            <path d="M 14,4 L 12,3.3 L 12,4.7 Z" fill="#000" />
            <circle cx="0" cy="4" r="2.2" className="cad-thin" fill="#fff" />
            <text x="0" y="4.8" className="cad-txt" fontSize="1.9" fontWeight="bold" textAnchor="middle">E</text>
            <text x="3.5" y="4.8" className="cad-txt" fontSize="1.8" fontWeight="bold">-(2) -T10</text>
          </g>

          {/* Mid Trimmer Bar: F -(1)-T10 */}
          <g transform={`translate(${ew + 4}, 90)`}>
            <line x1="-12" y1="0" x2="4" y2="0" className="cad-thin" />
            <path d="M -12,0 L -10,-0.7 L -10,0.7 Z" fill="#000" />
            <circle cx="7" cy="0" r="2.2" className="cad-thin" fill="#fff" />
            <text x="7" y="0.8" className="cad-txt" fontSize="1.9" fontWeight="bold" textAnchor="middle">F</text>
            <text x="10.5" y="0.8" className="cad-txt" fontSize="1.8" fontWeight="bold">-(1) -T10</text>
          </g>

          {/* Detail Callout 3 on Top Corbel Corner */}
          <g transform="translate(6, 48)">
            <circle cx="0" cy="0" r="2.8" className="cad-thin" strokeDasharray="1 0.5" fill="none" />
            <line x1="-2" y1="2" x2="-8" y2="7" className="cad-thin" />
            <line x1="-8" y1="7" x2="-22" y2="7" className="cad-thin" />
            <circle cx="-14" cy="11" r="2.4" className="cad-thin" fill="#fff" />
            <text x="-14" y="11.8" className="cad-txt" fontSize="1.8" fontWeight="bold" textAnchor="middle">3</text>
            <text x="-14" y="15" className="cad-txt" fontSize="1.3" textAnchor="middle">{sheetNo}</text>
            <text x="-22" y="9.5" className="cad-txt" fontSize="1.6" fontWeight="bold">T8 @150 mm</text>
          </g>

          {/* Bottom Starter Dowels Callout: E2 -(28)-T-10 and T-10 @100 mm */}
          <g transform={`translate(${ew / 2 - 10}, ${44 + eh + 14})`}>
            <line x1="8" y1="-5" x2="8" y2="2" className="cad-thin" />
            <line x1="8" y1="2" x2="22" y2="2" className="cad-thin" />
            <circle cx="25" cy="2" r="2.2" className="cad-thin" fill="#fff" />
            <text x="25" y="2.8" className="cad-txt" fontSize="1.9" fontWeight="bold" textAnchor="middle">E2</text>
            <text x="28.5" y="2.8" className="cad-txt" fontSize="1.8" fontWeight="bold">-(28) -T-10</text>
            <text x="-8" y="2.8" className="cad-txt" fontSize="2.0" fontWeight="bold">T-10 @100 mm</text>
          </g>

          {/* Section Cut 1: Arrow Pointing RIGHT */}
          <g transform={`translate(${ew - 10}, 40)`}>
            <line x1="-14" y1="0" x2="0" y2="0" className="cad-thick" />
            <circle cx="0" cy="0" r="3" className="cad-medium" fill="#fff" />
            <text x="0" y="1" className="cad-txt" fontSize="2.8" fontWeight="bold" textAnchor="middle">1</text>
            <path d="M 3,0 L 7,-2.5 L 7,2.5 Z" fill="#000" />
          </g>

          {/* Section Cut 2: Arrow Pointing DOWN */}
          <g transform={`translate(${ew - 2}, 42)`}>
            <circle cx="0" cy="0" r="3" className="cad-medium" fill="#fff" />
            <text x="0" y="1" className="cad-txt" fontSize="2.8" fontWeight="bold" textAnchor="middle">2</text>
            <path d="M 0,3 L -2.5,7 L 2.5,7 Z" fill="#000" />
          </g>

          {/* View Title: A ELEVATION REINF */}
          <g transform={`translate(${ew / 2 - 14}, ${44 + eh + 28})`}>
            <circle cx="0" cy="0" r="3.2" className="cad-medium" fill="#fff" />
            <text x="0" y="1.2" className="cad-txt" fontSize="3" fontWeight="bold" textAnchor="middle">A</text>
            <text x="7" y="-0.5" className="cad-hdr">ELEVATION REINF</text>
            <line x1="6" y1="1.5" x2="38" y2="1.5" className="cad-thin" />
            <text x="7" y="4.5" className="cad-txt" fontSize="2">1 : 30</text>
          </g>
        </g>

        {/* ======================================================== */}
        {/* VIEW 1: VERTICAL SECTION REINF (SCALE 1:30)              */}
        {/* Placement: X=220, Y=22                                   */}
        {/* ======================================================== */}
        <g id="view-section1-reinf" transform="translate(220, 22)">
          {/* Concrete Outline (Ghosting) */}
          <path
            d="M 5.8,44 L 0,44 L 0,46.5 L 2,46.5 L 2,50.7 L 5.8,50.7 L 5.8,144.8 L 10,144.8 L 10,44 Z"
            className="cad-thin"
            strokeDasharray="1 0.5"
            fill="#fafafa"
          />

          {/* 1. Main Wall Vertical Bars (Lines along front and back faces) */}
          {/* Outer Face Vertical (Mark C) */}
          <line x1="6.6" y1="51" x2="6.6" y2="143.5" className="cad-rebar-sec" />
          {/* Inner Face Vertical (Mark C) */}
          <line x1="9.2" y1="45" x2="9.2" y2="143.5" className="cad-rebar-sec" />

          {/* 2. Main Wall Horizontal Bars (Shown as black dots along both faces) */}
          {Array.from({ length: 18 }).map((_, d) => {
            const dy = 53 + (d * (143 - 53)) / 17;
            return (
              <g key={`dot-${d}`}>
                <circle cx="7.2" cy={dy} r="0.45" fill="#000" />
                <circle cx="8.6" cy={dy} r="0.45" fill="#000" />
              </g>
            );
          })}

          {/* 3. Corbel Shelf Reinforcement (Top) */}
          {/* Closed Confinement Link (Mark A: Shape 21) */}
          <path
            d="M 1.2,45 L 8.8,45 L 8.8,49.8 L 3.0,49.8 L 3.0,46.2 L 1.2,46.2 Z"
            className="cad-rebar-sec"
            fill="none"
          />
          {/* Longitudinal Top Outer Bar: Mark K (2-T20) */}
          <circle cx="2.2" cy="45.8" r="0.8" fill="#000" />
          {/* Longitudinal Shelf Corner Bar: Mark J (2-T20) */}
          <circle cx="7.8" cy="45.8" r="0.8" fill="#000" />
          {/* Shelf Corner Bar: Mark I2 (2-T12) */}
          <circle cx="7.8" cy="49.0" r="0.65" fill="#000" />
          {/* Horizontal Tie: Mark H (2-T10) */}
          <line x1="2.2" y1="47.5" x2="7.8" y2="47.5" className="cad-rebar" />
          <circle cx="2.2" cy="47.5" r="0.55" fill="#000" />

          {/* 4. Bottom Starter Dowel (Mark E2: -(28)-T-10) with 90° Hook */}
          <path
            d="M 7.2,130 L 7.2,161.3 L 17.5,161.3"
            className="cad-rebar-sec"
          />

          {/* Orientation Triangle ▷ (Casting face pointing left) */}
          <polygon
            points="5.8,94 3.8,91.5 3.8,96.5"
            fill="none"
            stroke="#000"
            strokeWidth="0.35"
          />

          {/* ======================================================== */}
          {/* SECTION 1 REBAR CALLOUT LEADERS                          */}
          {/* ======================================================== */}
          {/* Top Corbel Callouts (Right & Left) */}
          {/* K -(2)-T20 */}
          <g transform="translate(18, 44)">
            <line x1="-15.8" y1="1.8" x2="0" y2="0" className="cad-thin" />
            <circle cx="3" cy="0" r="2.2" className="cad-thin" fill="#fff" />
            <text x="3" y="0.8" className="cad-txt" fontSize="1.9" fontWeight="bold" textAnchor="middle">K</text>
            <text x="6.5" y="0.8" className="cad-txt" fontSize="1.8" fontWeight="bold">-(2) -T20</text>
          </g>

          {/* J -(2)-T20 */}
          <g transform="translate(18, 49)">
            <line x1="-10.2" y1="-3.2" x2="0" y2="0" className="cad-thin" />
            <circle cx="3" cy="0" r="2.2" className="cad-thin" fill="#fff" />
            <text x="3" y="0.8" className="cad-txt" fontSize="1.9" fontWeight="bold" textAnchor="middle">J</text>
            <text x="6.5" y="0.8" className="cad-txt" fontSize="1.8" fontWeight="bold">-(2) -T20</text>
          </g>

          {/* A -T8 @200 mm */}
          <g transform="translate(-16, 45)">
            <line x1="17.2" y1="1" x2="0" y2="0" className="cad-thin" />
            <circle cx="-3" cy="0" r="2.2" className="cad-thin" fill="#fff" />
            <text x="-3" y="0.8" className="cad-txt" fontSize="1.9" fontWeight="bold" textAnchor="middle">A</text>
            <text x="0.5" y="0.8" className="cad-txt" fontSize="1.8" fontWeight="bold">-T8 @200 mm</text>
          </g>

          {/* I2 -(2)-T12 */}
          <g transform="translate(18, 54)">
            <line x1="-10.2" y1="-5.0" x2="0" y2="0" className="cad-thin" />
            <circle cx="3" cy="0" r="2.2" className="cad-thin" fill="#fff" />
            <text x="3" y="0.8" className="cad-txt" fontSize="1.9" fontWeight="bold" textAnchor="middle">I2</text>
            <text x="6.5" y="0.8" className="cad-txt" fontSize="1.8" fontWeight="bold">-(2) -T12</text>
          </g>

          {/* H -(2)-T10 */}
          <g transform="translate(-16, 50)">
            <line x1="18.2" y1="-2.5" x2="0" y2="0" className="cad-thin" />
            <circle cx="-3" cy="0" r="2.2" className="cad-thin" fill="#fff" />
            <text x="-3" y="0.8" className="cad-txt" fontSize="1.9" fontWeight="bold" textAnchor="middle">H</text>
            <text x="0.5" y="0.8" className="cad-txt" fontSize="1.8" fontWeight="bold">-(2) -T10</text>
          </g>

          {/* C -(3)-T10 */}
          <g transform="translate(-16, 55)">
            <line x1="22.6" y1="-4.0" x2="0" y2="0" className="cad-thin" />
            <circle cx="-3" cy="0" r="2.2" className="cad-thin" fill="#fff" />
            <text x="-3" y="0.8" className="cad-txt" fontSize="1.9" fontWeight="bold" textAnchor="middle">C</text>
            <text x="0.5" y="0.8" className="cad-txt" fontSize="1.8" fontWeight="bold">-(3) -T10</text>
          </g>

          {/* C -(vertOuterCount)-T8 (Outer Vertical) */}
          <g transform="translate(18, 62)">
            <line x1="-11.4" y1="4.0" x2="0" y2="0" className="cad-thin" />
            <circle cx="3" cy="0" r="2.2" className="cad-thin" fill="#fff" />
            <text x="3" y="0.8" className="cad-txt" fontSize="1.9" fontWeight="bold" textAnchor="middle">C</text>
            <text x="6.5" y="0.8" className="cad-txt" fontSize="1.8" fontWeight="bold">-({vertOuterCount}) -T8</text>
          </g>

          {/* D -(horizCount)-T8 (Outer Horizontal Dots) */}
          <g transform="translate(18, 70)">
            <line x1="-10.8" y1="3.0" x2="0" y2="0" className="cad-thin" />
            <circle cx="3" cy="0" r="2.2" className="cad-thin" fill="#fff" />
            <text x="3" y="0.8" className="cad-txt" fontSize="1.9" fontWeight="bold" textAnchor="middle">D</text>
            <text x="6.5" y="0.8" className="cad-txt" fontSize="1.8" fontWeight="bold">-({horizCount}) -T8</text>
          </g>

          {/* B -(horizCount)-T8 (Inner Horizontal Dots) */}
          <g transform="translate(18, 78)">
            <line x1="-9.4" y1="2.0" x2="0" y2="0" className="cad-thin" />
            <circle cx="3" cy="0" r="2.2" className="cad-thin" fill="#fff" />
            <text x="3" y="0.8" className="cad-txt" fontSize="1.9" fontWeight="bold" textAnchor="middle">B</text>
            <text x="6.5" y="0.8" className="cad-txt" fontSize="1.8" fontWeight="bold">-({horizCount}) -T8</text>
          </g>

          {/* C -(vertInnerCount)-T8 (Inner Vertical) */}
          <g transform="translate(18, 86)">
            <line x1="-8.8" y1="1.0" x2="0" y2="0" className="cad-thin" />
            <circle cx="3" cy="0" r="2.2" className="cad-thin" fill="#fff" />
            <text x="3" y="0.8" className="cad-txt" fontSize="1.9" fontWeight="bold" textAnchor="middle">C</text>
            <text x="6.5" y="0.8" className="cad-txt" fontSize="1.8" fontWeight="bold">-({vertInnerCount}) -T8</text>
          </g>

          {/* Bottom Starter Dowel Leader: E2 -(dowelCount)-T-10 */}
          <g transform="translate(18, 161.3)">
            <line x1="-0.5" y1="0" x2="6" y2="0" className="cad-thin" />
            <circle cx="9" cy="0" r="2.2" className="cad-thin" fill="#fff" />
            <text x="9" y="0.8" className="cad-txt" fontSize="1.9" fontWeight="bold" textAnchor="middle">E2</text>
            <text x="12.5" y="0.8" className="cad-txt" fontSize="1.8" fontWeight="bold">-({dowelCount}) -T-10</text>
          </g>

          {/* View Title: 1 SECTION REINF */}
          <g transform="translate(4, 182)">
            <circle cx="0" cy="0" r="3.2" className="cad-medium" fill="#fff" />
            <text x="0" y="1.2" className="cad-txt" fontSize="3" fontWeight="bold" textAnchor="middle">1</text>
            <text x="7" y="-0.5" className="cad-hdr">SECTION REINF</text>
            <line x1="6" y1="1.5" x2="36" y2="1.5" className="cad-thin" />
            <text x="7" y="4.5" className="cad-txt" fontSize="2">1 : 30</text>
          </g>
        </g>

        {/* ======================================================== */}
        {/* VIEW 2: HORIZONTAL SECTION REINF (SCALE 1:30)            */}
        {/* Placement: X=60, Y=220                                   */}
        {/* ======================================================== */}
        <g id="view-section2-reinf" transform="translate(60, 220)">
          {/* Concrete Outline (Ghosting) */}
          <rect x="0" y="18" width={ew} height="4.2" className="cad-thin" strokeDasharray="1 0.5" fill="#fafafa" />
          <path
            d={`M 0,18 L 0,26.8 L 4.0,26.8 L 4.0,22.2 L ${ew - 4.0},22.2 L ${ew - 4.0},26.8 L ${ew},26.8 L ${ew},18 Z`}
            className="cad-thin"
            strokeDasharray="1 0.5"
            fill="#fafafa"
          />

          {/* 1. Longitudinal Horizontal Bars (Lines along both faces) */}
          {/* Back Face Horizontal (Mark B: T8) */}
          <line x1="2" y1="18.8" x2={ew - 2} y2="18.8" className="cad-rebar-sec" />
          {/* Front Face Horizontal (Mark D: T8) */}
          <line x1="2" y1="21.4" x2={ew - 2} y2="21.4" className="cad-rebar-sec" />

          {/* 2. Vertical Bars in Wall (Shown as black dots in section) */}
          {Array.from({ length: 28 }).map((_, vi) => {
            const vx = 3 + (vi * (ew - 6)) / 27;
            return (
              <g key={`sec2-dot-${vi}`}>
                <circle cx={vx} cy="19.4" r="0.45" fill="#000" />
                <circle cx={vx} cy="20.8" r="0.45" fill="#000" />
              </g>
            );
          })}

          {/* 3. Corner Return Links & Trimmers (Mark C1 & E1) */}
          {/* Left Corner Return U-bars */}
          <rect x="1.0" y="19.0" width="2.2" height="6.8" className="cad-rebar" fill="none" />
          <line x1="2.1" y1="20.0" x2="2.1" y2="25.0" className="cad-rebar" />
          {/* Right Corner Return U-bars */}
          <rect x={ew - 3.2} y="19.0" width="2.2" height="6.8" className="cad-rebar" fill="none" />
          <line x1={ew - 2.1} y1="20.0" x2={ew - 2.1} y2="25.0" className="cad-rebar" />

          {/* Center Orientation Triangle △ (Pointing UP) */}
          <polygon
            points={`${ew / 2},22.2 ${ew / 2 - 2.2},24.5 ${ew / 2 + 2.2},24.5`}
            fill="none"
            stroke="#000"
            strokeWidth="0.35"
          />

          {/* ======================================================== */}
          {/* SECTION 2 REBAR CALLOUT LEADERS                          */}
          {/* ======================================================== */}
          {/* Left Corner: C1 -(2)-T8 and E1 -(2)-T10 */}
          <g transform="translate(-14, 16)">
            <line x1="16" y1="4" x2="3" y2="0" className="cad-thin" />
            <circle cx="0" cy="0" r="2.2" className="cad-thin" fill="#fff" />
            <text x="0" y="0.8" className="cad-txt" fontSize="1.9" fontWeight="bold" textAnchor="middle">C1</text>
            <text x="3.5" y="0.8" className="cad-txt" fontSize="1.8" fontWeight="bold">-(2) -T8</text>

            <line x1="16" y1="9" x2="3" y2="7" className="cad-thin" />
            <circle cx="0" cy="7" r="2.2" className="cad-thin" fill="#fff" />
            <text x="0" y="7.8" className="cad-txt" fontSize="1.9" fontWeight="bold" textAnchor="middle">C1</text>
            <text x="3.5" y="7.8" className="cad-txt" fontSize="1.8" fontWeight="bold">-(2) -T8</text>

            <line x1="18" y1="14" x2="18" y2="10" className="cad-thin" />
            <line x1="18" y1="10" x2="24" y2="10" className="cad-thin" />
            <circle cx="27" cy="10" r="2.2" className="cad-thin" fill="#fff" />
            <text x="27" y="10.8" className="cad-txt" fontSize="1.9" fontWeight="bold" textAnchor="middle">E1</text>
            <text x="30.5" y="10.8" className="cad-txt" fontSize="1.8" fontWeight="bold">-(2) -T10</text>
          </g>

          {/* Mid Section Callouts: B -(22)-T8, C -(28)-T8, D -(22)-T8, C -(27)-T8 */}
          <g transform={`translate(${ew / 2 - 12}, 8)`}>
            <line x1="6" y1="10" x2="6" y2="2" className="cad-thin" />
            <line x1="6" y1="2" x2="16" y2="2" className="cad-thin" />
            <circle cx="19" cy="2" r="2.2" className="cad-thin" fill="#fff" />
            <text x="19" y="2.8" className="cad-txt" fontSize="1.9" fontWeight="bold" textAnchor="middle">B</text>
            <text x="22.5" y="2.8" className="cad-txt" fontSize="1.8" fontWeight="bold">-({horizCount}) -T8</text>

            <line x1="2" y1="11" x2="-4" y2="11" className="cad-thin" />
            <circle cx="-7" cy="11" r="2.2" className="cad-thin" fill="#fff" />
            <text x="-7" y="11.8" className="cad-txt" fontSize="1.9" fontWeight="bold" textAnchor="middle">C</text>
            <text x="-3.5" y="11.8" className="cad-txt" fontSize="1.8" fontWeight="bold">-({vertOuterCount}) -T8</text>

            <line x1="10" y1="13" x2="18" y2="13" className="cad-thin" />
            <circle cx="21" cy="13" r="2.2" className="cad-thin" fill="#fff" />
            <text x="21" y="13.8" className="cad-txt" fontSize="1.9" fontWeight="bold" textAnchor="middle">D</text>
            <text x="24.5" y="13.8" className="cad-txt" fontSize="1.8" fontWeight="bold">-({horizCount}) -T8</text>

            <line x1="2" y1="15" x2="-4" y2="15" className="cad-thin" />
            <circle cx="-7" cy="15" r="2.2" className="cad-thin" fill="#fff" />
            <text x="-7" y="15.8" className="cad-txt" fontSize="1.9" fontWeight="bold" textAnchor="middle">C</text>
            <text x="-3.5" y="15.8" className="cad-txt" fontSize="1.8" fontWeight="bold">-({vertInnerCount}) -T8</text>
          </g>

          {/* Right Corner Callouts: C1 -(2)-T8, E1 -(2)-T10 */}
          <g transform={`translate(${ew + 4}, 18)`}>
            <line x1="-6" y1="3" x2="4" y2="0" className="cad-thin" />
            <circle cx="7" cy="0" r="2.2" className="cad-thin" fill="#fff" />
            <text x="7" y="0.8" className="cad-txt" fontSize="1.9" fontWeight="bold" textAnchor="middle">C1</text>
            <text x="10.5" y="0.8" className="cad-txt" fontSize="1.8" fontWeight="bold">-(2) -T8</text>

            <line x1="-6" y1="6" x2="4" y2="6" className="cad-thin" />
            <circle cx="7" cy="6" r="2.2" className="cad-thin" fill="#fff" />
            <text x="7" y="6.8" className="cad-txt" fontSize="1.9" fontWeight="bold" textAnchor="middle">C1</text>
            <text x="10.5" y="6.8" className="cad-txt" fontSize="1.8" fontWeight="bold">-(2) -T8</text>
          </g>

          {/* View Title: 2 SECTION REINF */}
          <g transform={`translate(${ew / 2 - 14}, 38)`}>
            <circle cx="0" cy="0" r="3.2" className="cad-medium" fill="#fff" />
            <text x="0" y="1.2" className="cad-txt" fontSize="3" fontWeight="bold" textAnchor="middle">2</text>
            <text x="7" y="-0.5" className="cad-hdr">SECTION REINF</text>
            <line x1="6" y1="1.5" x2="36" y2="1.5" className="cad-thin" />
            <text x="7" y="4.5" className="cad-txt" fontSize="2">1 : 30</text>
          </g>
        </g>

        {/* ======================================================== */}
        {/* VIEW 3: U-BAR DETAIL (SCALE 1:15)                        */}
        {/* Placement: X=230, Y=225                                  */}
        {/* ======================================================== */}
        <g id="view-ubar-detail" transform="translate(230, 225)">
          {/* Concrete Pocket Edge & Break Lines */}
          <rect x="-8" y="-6" width="28" height="20" className="cad-thin" strokeDasharray="1 0.5" fill="#fafafa" />

          {/* 30Ø PT Duct Sleeve (Circle with center crosshairs) */}
          <circle cx="6" cy="4" r="3.2" className="cad-thick" fill="#fff" />
          <circle cx="6" cy="4" r="3.0" className="cad-thin" fill="none" />
          <line x1="2" y1="4" x2="10" y2="4" className="cad-thin" strokeDasharray="1 0.5" />
          <line x1="6" y1="0" x2="6" y2="8" className="cad-thin" strokeDasharray="1 0.5" />
          <text x="6" y="-1.5" className="cad-txt" fontSize="2.0" fontWeight="bold" textAnchor="middle">30Ø Duct</text>
          <line x1="6" y1="-0.5" x2="6" y2="1" className="cad-thin" />

          {/* Confining U-Bar (Mark E1: -(2)-T10) wrapping around Duct */}
          <path
            d="M -4,1 L 11,1 L 11,7 L -4,7"
            className="cad-rebar-sec"
            fill="none"
          />
          {/* Trimmer Callout Leader */}
          <line x1="11" y1="4" x2="18" y2="4" className="cad-thin" />
          <path d="M 11,4 L 13,3.3 L 13,4.7 Z" fill="#000" />
          <circle cx="21" cy="4" r="2.2" className="cad-thin" fill="#fff" />
          <text x="21" y="4.8" className="cad-txt" fontSize="1.9" fontWeight="bold" textAnchor="middle">E1</text>
          <text x="24.5" y="4.8" className="cad-txt" fontSize="1.8" fontWeight="bold">-(2) -T10</text>

          {/* Additional Corner U-Bar Bar */}
          <circle cx="-1" cy="2.5" r="0.6" fill="#000" />
          <circle cx="-1" cy="5.5" r="0.6" fill="#000" />

          {/* View Title: 3 U-BAR DETAIL */}
          <g transform="translate(6, 26)">
            <circle cx="0" cy="0" r="3.2" className="cad-medium" fill="#fff" />
            <text x="0" y="1.2" className="cad-txt" fontSize="3" fontWeight="bold" textAnchor="middle">3</text>
            <text x="7" y="-0.5" className="cad-hdr">U-BAR DETAIL</text>
            <line x1="6" y1="1.5" x2="30" y2="1.5" className="cad-thin" />
            <text x="7" y="4.5" className="cad-txt" fontSize="2">1 : 15</text>
          </g>
        </g>
      </svg>
    </div>
  );
}

// Export under both names for 100% backward compatibility
export const PW01ReinfDrawing = PrecastPanelReinfDrawing;
