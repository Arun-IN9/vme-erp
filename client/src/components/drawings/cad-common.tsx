import React from "react";
import type { TitleBlock } from "@/lib/sheets";

/** Placeholder project names that must never reach a customer drawing (the old check compared against a hyphen, the data uses an em dash). */
const PLACEHOLDER_PROJECT = /aurora\s+manufacturing/i;

/** Split a long project name over two lines at a space. */
export function splitProject(name: string, max: number): [string, string] {
  if (name.length <= max) return [name, ""];
  const cut = name.lastIndexOf(" ", max);
  return cut > 0 ? [name.slice(0, cut), name.slice(cut + 1)] : [name, ""];
}

/** Use the project's own name when it is real, otherwise the generated fallback. */
export function resolveDisplayProject(title: TitleBlock | undefined, fallback: string): string {
  const p = title?.project?.trim();
  return p && !PLACEHOLDER_PROJECT.test(p) ? p : fallback;
}

/**
 * Common CAD SVG styles & defs for A3 landscape sheets
 */
export function CadSvgDefs() {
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
export function TitleStripGroup({
  displayProject,
  title,
  panelMark,
  sheetNo,
  index,
  count,
  scaleText,
  fontScale = 1,
}: {
  displayProject: string;
  title?: TitleBlock;
  panelMark: string;
  sheetNo: string;
  index: number;
  count: number;
  scaleText: string;
  /** 1 = the old sizes; 1.3 matches the client's A3 sheets */
  fontScale?: number;
}) {
  const [proj1, proj2] = splitProject(displayProject, Math.round(36 / fontScale));
  return (
    <g transform="translate(338, 7)">
      {/* PROJECT */}
      <line x1="0" y1="18" x2="75" y2="18" className="cad-thin" />
      <text x="3" y="5" className="cad-txt" fontSize={2.5 * fontScale} fontWeight="bold">PROJECT -:</text>
      <text x="3" y="10.5" className="cad-txt" fontSize={2.2 * fontScale} fontWeight="bold">{proj1}</text>
      {proj2 && <text x="3" y="14.5" className="cad-txt" fontSize={2.2 * fontScale} fontWeight="bold">{proj2}</text>}

      {/* GENERAL NOTES */}
      <line x1="0" y1="52" x2="75" y2="52" className="cad-thin" />
      <text x="3" y="23" className="cad-txt" fontSize={2.4 * fontScale} fontWeight="bold" textDecoration="underline">GENERAL NOTES:</text>
      <text x="3" y="28.5" className="cad-txt" fontSize={1.9 * fontScale}>1.   COVER = 40mm</text>
      <text x="3" y="34" className="cad-txt" fontSize={1.9 * fontScale}>2.   CONCRETE GRADE = M40</text>
      <text x="3" y="39.5" className="cad-txt" fontSize={1.9 * fontScale}>3.   STEEL GRADE = Fe500</text>
      <text x="3" y="45" className="cad-txt" fontSize={1.9 * fontScale}>4.   ALL DIMENSIONS ARE IN mm.</text>

      {/* CONTRACTOR */}
      <line x1="0" y1="84" x2="75" y2="84" className="cad-thin" />
      <text x="3" y="57" className="cad-txt" fontSize={2.3 * fontScale} fontWeight="bold">CONTRACTOR -:</text>
      <text x="12" y="62" className="cad-txt" fontSize={2.2 * fontScale} fontWeight="bold">
        {title?.contractor && title.contractor !== "Aurora Precast Systems" ? title.contractor : "VME PRECAST PRODUCTS"}
      </text>
      <text x="12" y="66.5" className="cad-txt" fontSize={1.7 * fontScale}>124, Eraiyur Road, Vallam (A) Village,</text>
      <text x="12" y="70.5" className="cad-txt" fontSize={1.7 * fontScale}>Sriperumbudur, Kanchipuram-602105,</text>
      <text x="12" y="74.5" className="cad-txt" fontSize={1.7 * fontScale}>Tamil Nadu, India Chennai-600 037, India</text>

      {/* STRUCTURAL CONSULTANT */}
      <line x1="0" y1="120" x2="75" y2="120" className="cad-thin" />
      <text x="3" y="89" className="cad-txt" fontSize={2.3 * fontScale} fontWeight="bold">STRUCTURAL CONSULTANT -:</text>
      <text x="12" y="94.5" className="cad-txt" fontSize={2.2 * fontScale} fontWeight="bold">
        {title?.consultant && title.consultant !== "A. Rao & Associates" ? title.consultant : "ES STRUCTURAL CONSULTANT"}
      </text>
      <text x="12" y="99" className="cad-txt" fontSize={1.7 * fontScale}>B167, 12th cross street, Jawahar Nagar,</text>
      <text x="12" y="103" className="cad-txt" fontSize={1.7 * fontScale}>Palayamkottai, Tirunelveli-627007</text>
      <text x="12" y="107" className="cad-txt" fontSize={1.7 * fontScale}>Tel.No: 0462 2553764 / 4950764</text>

      {/* REVISION SCHEDULE TABLE */}
      <line x1="0" y1="178" x2="75" y2="178" className="cad-thin" />
      <line x1="0" y1="184" x2="75" y2="184" className="cad-thin" />
      <line x1="0" y1="190" x2="75" y2="190" className="cad-thin" />
      <text x="37.5" y="182" className="cad-txt" fontSize={2.3 * fontScale} fontWeight="bold" textAnchor="middle">REVISION SCHEDULE</text>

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
            <text x="42" y={ry + 3.6} className="cad-tbl-td" fontSize={1.5 * fontScale}>{rv.desc}</text>
            <text x="63" y={ry + 3.6} className="cad-tbl-td">{rv.chkd}</text>
            <text x="71" y={ry + 3.6} className="cad-tbl-td">{rv.appd}</text>
          </g>
        );
      })}

      {/* DRAWING TITLE BOX */}
      <line x1="0" y1="225" x2="75" y2="225" className="cad-thick" />
      <text x="3" y="221" className="cad-txt" fontSize={2.4 * fontScale} fontWeight="bold">DRAWING TITLE -:</text>
      <text x="6" y="231" className="cad-txt" fontSize={3.2 * fontScale} fontWeight="bold">{panelMark} MOULD DRAWING</text>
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
            <text x="3" y={gy + 5.5} className="cad-txt" fontSize={2 * fontScale} fontWeight="bold">{col1}</text>
            <text x="41" y={gy + 5.5} className="cad-txt" fontSize={2 * fontScale} fontWeight="bold">{col2}</text>
          </g>
        );
      })}
      <text x="72" y="281" className="cad-txt" fontSize={1.8 * fontScale} textAnchor="end" fill="#555">
        Sheet {index + 1} of {count}
      </text>
    </g>
  );
}
