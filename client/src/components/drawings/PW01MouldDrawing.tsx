import React, { useMemo } from "react";
import { sheetPrimitives, TITLE_BLOCK, type Sheet, type TitleBlock, type Revision } from "@/lib/sheets";
import type { Run } from "@/lib/engine";
import { isCustomizedTank } from "@/lib/products/tank-drawings-registry";
import { wallSvg } from "@/lib/tank-wall-mould";
import { CadSvgDefs, TitleStripGroup, resolveDisplayProject } from "./cad-common";
import { LongWallMould } from "./LongWallMould";

export interface PrecastPanelMouldDrawingProps {
  sheet: Sheet;
  title?: TitleBlock;
  r?: Run;
  revisions?: Revision[];
  index?: number;
  count?: number;
  className?: string;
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
  const displayProject = resolveDisplayProject(
    title,
    isCustom
      ? `CUSTOMIZED ${tankCapacity} TANK (${inL} × ${inW} × ${inH})`
      : `${tankCapacity} TANK FOR VME PRECAST`
  );

  const ew = 88;
  const eh = 100.8;
  const yCorbelDrop = 44 + eh * (corbelDrop / H);
  const yMidDrop = 44 + eh * ((corbelDrop + midH) / H);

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

          {/* Panel Cutouts & Openings on View A Elevation */}
          {panelHoles.map((h: any, idx: number) => {
            const isCircle = h.shape === "circle" || !!h.diameter;
            const wMm = Number(h.width) || Number(h.diameter) || 200;
            const hMm = Number(h.height) || Number(h.diameter) || 200;
            const cxMm = h.cx !== undefined ? Number(h.cx) : (Number(h.x) + wMm / 2);
            const cyMm = h.cy !== undefined ? Number(h.cy) : (Number(h.y) + hMm / 2);

            const sx = (v: number) => (v / Math.max(1, L)) * ew;
            const sy = (v: number) => (v / Math.max(1, H)) * eh;

            if (isCircle) {
              const dia = Number(h.diameter) || wMm;
              const cxSvg = sx(cxMm);
              const cySvg = 44 + eh - sy(cyMm);
              const rSvg = Math.max(1.2, (dia / 2 / Math.max(1, L)) * ew);

              return (
                <g key={`hole-c-${idx}`}>
                  <circle cx={cxSvg} cy={cySvg} r={rSvg} fill="#ffffff" stroke="#000000" strokeWidth="0.5" />
                  <circle cx={cxSvg} cy={cySvg} r={Math.max(0.6, rSvg - 0.45)} className="cad-thin" strokeDasharray="0.8 0.4" />
                  <line x1={cxSvg - rSvg - 2.5} y1={cySvg} x2={cxSvg + rSvg + 2.5} y2={cySvg} className="cad-thin" strokeDasharray="1 0.5" />
                  <line x1={cxSvg} y1={cySvg - rSvg - 2.5} x2={cxSvg} y2={cySvg + rSvg + 2.5} className="cad-thin" strokeDasharray="1 0.5" />
                  <text x={cxSvg} y={cySvg - rSvg - 1.2} className="cad-txt" fontSize="1.8" fontWeight="bold" textAnchor="middle">
                    Ø{dia} {h.name || "OPENING"}
                  </text>
                  <line x1="0" y1={cySvg} x2={cxSvg - rSvg} y2={cySvg} className="cad-dim" strokeDasharray="0.8 0.4" />
                  <text x={(cxSvg - rSvg) / 2} y={cySvg - 0.8} className="cad-txt-dim" fontSize="1.5">{Math.round(cxMm)}</text>
                  <line x1={cxSvg} y1={44 + eh} x2={cxSvg} y2={cySvg + rSvg} className="cad-dim" strokeDasharray="0.8 0.4" />
                  <text x={cxSvg + 1.2} y={44 + eh - sy(cyMm) / 2} className="cad-txt-dim" fontSize="1.5" transform={`rotate(-90 ${cxSvg + 1.2} ${44 + eh - sy(cyMm) / 2})`}>{Math.round(cyMm)}</text>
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
              <g key={`hole-r-${idx}`}>
                <rect x={xSvg} y={ySvg} width={wSvg} height={hSvg} fill="#ffffff" stroke="#000000" strokeWidth="0.5" />
                <line x1={xSvg} y1={ySvg} x2={xSvg + wSvg} y2={ySvg + hSvg} className="cad-thin" strokeDasharray="0.8 0.4" />
                <line x1={xSvg + wSvg} y1={ySvg} x2={xSvg} y2={ySvg + hSvg} className="cad-thin" strokeDasharray="0.8 0.4" />
                <text x={xSvg + wSvg / 2} y={ySvg - 1.2} className="cad-txt" fontSize="1.8" fontWeight="bold" textAnchor="middle">
                  {wMm}×{hMm} {h.name || "CUTOUT"}
                </text>
                <line x1="0" y1={ySvg + hSvg / 2} x2={xSvg} y2={ySvg + hSvg / 2} className="cad-dim" strokeDasharray="0.8 0.4" />
                <text x={xSvg / 2} y={ySvg + hSvg / 2 - 0.8} className="cad-txt-dim" fontSize="1.5">{Math.round(x0Mm)}</text>
                <line x1={xSvg + wSvg / 2} y1={44 + eh} x2={xSvg + wSvg / 2} y2={ySvg + hSvg} className="cad-dim" strokeDasharray="0.8 0.4" />
                <text x={xSvg + wSvg / 2 + 1.2} y={44 + eh - sy(y0Mm) / 2} className="cad-txt-dim" fontSize="1.5" transform={`rotate(-90 ${xSvg + wSvg / 2 + 1.2} ${44 + eh - sy(y0Mm) / 2})`}>{Math.round(y0Mm)}</text>
              </g>
            );
          })}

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
    // Check if we can derive overrides from r
    const dowelBars = props.r?.bars?.filter(b =>
      b.element === panelMark &&
      (b.shape === "M_17A" || b.shape.includes("L-bar") || b.mark === "N5" || b.notes?.toLowerCase().includes("starter"))
    ) || [];
    const n5Count = dowelBars.length > 0 ? dowelBars.reduce((sum, b) => sum + b.count, 0) : undefined;

    const concreteBoxes = props.sheet.boxes?.filter(b => b.layer === "concrete") || [];
    const volFromBoxes = concreteBoxes.length > 0 ? concreteBoxes.reduce((s, b) => s + (b.w * b.d * b.h) / 1e9, 0) : undefined;
    const volume = volFromBoxes && volFromBoxes > 0 ? Number(volFromBoxes.toFixed(4)) : undefined;
    const weight = volume ? Math.round(volume * 2500 * 100) / 100 : undefined;

    const overrides = (n5Count !== undefined || volume !== undefined || weight !== undefined)
      ? {
          ...(n5Count !== undefined ? { n5Count } : {}),
          ...(volume !== undefined ? { volume } : {}),
          ...(weight !== undefined ? { weight } : {}),
        }
      : undefined;

    return <LongWallMould sheet={props.sheet} title={props.title} r={props.r} index={props.index} count={props.count} className={props.className} overrides={overrides} />;
  }
  return <PrecastShortWallMouldSvg {...props} />;
}

// Export under both names for 100% backward compatibility
export const PW01MouldDrawing = PrecastPanelMouldDrawing;
