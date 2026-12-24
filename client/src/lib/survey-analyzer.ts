import * as XLSX from "xlsx-js-style";
import type { BoundarySideSpec } from "./topography-survey-db";

export interface TopoSurveyPoint {
  id: string;
  pointNo: string;
  chainageM: number;
  easting: number;
  northing: number;
  groundLevelM: number;
  invertLevelM?: number;
  wallBearingDeg: number;
  segmentLengthM?: number;
  turnAngleDeg?: number;
  groundDeltaMm?: number;
  remarks?: string;
}

/**
 * Normalizes any header string for flexible survey column matching
 */
function normalizeHeader(h: string): string {
  return String(h || "")
    .trim()
    .toLowerCase()
    .replace(/[_\s\-\(\)\/\\]+/g, "");
}

/**
 * Robustly parses an Excel (.xlsx / .xls) or CSV file into TopoSurveyPoint items
 */
export async function parseSurveyFile(file: File): Promise<TopoSurveyPoint[]> {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: "array" });
  const sheetName = wb.SheetNames[0];
  if (!sheetName) {
    throw new Error("Uploaded file contains no sheets.");
  }

  const sheet = wb.Sheets[sheetName];
  const rawRows = XLSX.utils.sheet_to_json<Record<string, any>>(sheet, { defval: "" });

  if (!rawRows || rawRows.length === 0) {
    throw new Error("File contains no data rows.");
  }

  const points: TopoSurveyPoint[] = [];

  rawRows.forEach((row, idx) => {
    // Map column names flexibly
    let pointNo = "";
    let chainage = 0;
    let easting = 0;
    let northing = 0;
    let groundLevel = 100.0;
    let invertLevel: number | undefined = undefined;
    let wallBearing = 90.0;
    let remarks = "";

    let hasChainage = false;
    let hasEasting = false;
    let hasNorthing = false;
    let hasGL = false;
    let hasInvertLevel = false;
    let hasBearing = false;

    for (const [rawKey, rawVal] of Object.entries(row)) {
      const k = normalizeHeader(rawKey);
      const strVal = String(rawVal ?? "").trim();
      const numVal = parseFloat(strVal);

      // Point No
      if (
        k.includes("pointno") ||
        k.includes("pointid") ||
        k.includes("ptno") ||
        k === "point" ||
        k === "pt" ||
        k === "peg" ||
        k === "pegno" ||
        k === "id"
      ) {
        if (!pointNo && strVal) pointNo = strVal;
      }
      // Chainage
      else if (
        k.includes("chainage") ||
        k === "ch" ||
        k.includes("distance") ||
        k === "dist" ||
        k.includes("cumdist")
      ) {
        if (!isNaN(numVal)) {
          chainage = numVal;
          hasChainage = true;
        }
      }
      // Easting
      else if (
        k.includes("easting") ||
        k.includes("asting") ||
        k === "east" ||
        k === "e" ||
        k === "x" ||
        k === "xcoord" ||
        k.includes("xcoordinate")
      ) {
        if (!isNaN(numVal)) {
          easting = numVal;
          hasEasting = true;
        }
      }
      // Northing
      else if (
        k.includes("northing") ||
        k === "north" ||
        k === "n" ||
        k === "y" ||
        k === "ycoord" ||
        k.includes("ycoordinate")
      ) {
        if (!isNaN(numVal)) {
          northing = numVal;
          hasNorthing = true;
        }
      }
      // Invert Level / Inverted Level
      else if (
        k.includes("invertlevel") ||
        k.includes("invertedlevel") ||
        k.includes("invert") ||
        k === "il" ||
        k.includes("bedlevel") ||
        k === "bl"
      ) {
        if (!isNaN(numVal)) {
          invertLevel = numVal;
          hasInvertLevel = true;
        }
      }
      // Ground Level / FGL / RL
      else if (
        k.includes("groundlevel") ||
        k.includes("groundrl") ||
        k === "gl" ||
        k === "rl" ||
        k === "fgl" ||
        k.includes("finishedground") ||
        k.includes("reducedlevel") ||
        k.includes("elevation") ||
        k === "z" ||
        k === "zcoord"
      ) {
        if (!isNaN(numVal)) {
          groundLevel = numVal;
          hasGL = true;
        }
      }
      // Wall Bearing / Azimuth
      else if (
        k.includes("bearing") ||
        k.includes("azimuth") ||
        k.includes("orientation") ||
        k === "angle" ||
        k.includes("wallbearing")
      ) {
        if (!isNaN(numVal)) {
          wallBearing = numVal;
          hasBearing = true;
        }
      }
      // Remarks / Feature / Notes
      else if (
        k.includes("remark") ||
        k.includes("desc") ||
        k.includes("feature") ||
        k.includes("type") ||
        k.includes("note")
      ) {
        if (!remarks && strVal) remarks = strVal;
      }
    }

    // Default point number if missing
    if (!pointNo) {
      pointNo = `P-${String(idx + 1).padStart(2, "0")}`;
    }

    // If Easting/Northing missing, assign synthetic coordinates based on Chainage & Bearing
    if (!hasEasting && !hasNorthing) {
      const rad = (wallBearing * Math.PI) / 180;
      easting = Number((1000 + chainage * Math.sin(rad)).toFixed(3));
      northing = Number((2000 + chainage * Math.cos(rad)).toFixed(3));
    }

    // If Chainage is missing, we'll calculate it in analyzeSurveyPoints
    points.push({
      id: `pt-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
      pointNo,
      chainageM: Number(chainage.toFixed(3)),
      easting: Number(easting.toFixed(3)),
      northing: Number(northing.toFixed(3)),
      groundLevelM: Number(groundLevel.toFixed(3)),
      invertLevelM: hasInvertLevel && invertLevel !== undefined ? Number(invertLevel.toFixed(3)) : undefined,
      wallBearingDeg: Number(wallBearing.toFixed(1)),
      remarks,
    });
  });

  return analyzeSurveyPoints(points).points;
}

/**
 * Analyzes survey points to calculate:
 * - Segment distance between points
 * - Heading & corner deflection/turn angles
 * - Ground RL steps & gradients
 * - Automatically derives BoundarySideSpec[] and standard 7m bay splits
 */
export function analyzeSurveyPoints(rawPoints: TopoSurveyPoint[]): {
  points: TopoSurveyPoint[];
  sides: BoundarySideSpec[];
  totalLengthM: number;
} {
  if (rawPoints.length === 0) {
    return { points: [], sides: [], totalLengthM: 0 };
  }

  const points: TopoSurveyPoint[] = JSON.parse(JSON.stringify(rawPoints));

  // 1. Calculate segment lengths and bearings between points
  let cumChainage = 0;
  for (let i = 0; i < points.length; i++) {
    const pCurrent = points[i]!;

    if (i < points.length - 1) {
      const pNext = points[i + 1]!;

      // Chainage distance
      const chainageDist = pNext.chainageM - pCurrent.chainageM;

      // Coordinate distance
      const dE = pNext.easting - pCurrent.easting;
      const dN = pNext.northing - pCurrent.northing;
      const coordDist = Math.sqrt(dE * dE + dN * dN);

      let segLen = 7.0;
      if (chainageDist > 0.05) {
        // If chainage difference exists, prioritize it (user manual chainage edit or surveyor chainage)
        segLen = Number(chainageDist.toFixed(2));
      } else if (coordDist > 0.05) {
        segLen = Number(coordDist.toFixed(2));
      } else if (pCurrent.segmentLengthM && pCurrent.segmentLengthM > 0) {
        segLen = Number(pCurrent.segmentLengthM.toFixed(2));
      }

      pCurrent.segmentLengthM = segLen;

      // Ground delta (in mm)
      const dGL_m = pNext.groundLevelM - pCurrent.groundLevelM;
      pCurrent.groundDeltaMm = Math.round(dGL_m * 1000);

      // Heading / Bearing of this segment
      if (coordDist > 0.05) {
        const rad = Math.atan2(dE, dN);
        let deg = (rad * 180) / Math.PI;
        if (deg < 0) deg += 360;
        pCurrent.wallBearingDeg = Number(deg.toFixed(1));
      }

      // If Chainage wasn't provided or is zero, update cumulative
      if (pCurrent.chainageM === 0 && i > 0) {
        pCurrent.chainageM = Number(cumChainage.toFixed(2));
      }
      cumChainage += segLen;
    } else {
      // Last point
      pCurrent.segmentLengthM = 0;
      pCurrent.groundDeltaMm = 0;
      pCurrent.turnAngleDeg = 0;
      if (pCurrent.chainageM === 0 && i > 0) {
        pCurrent.chainageM = Number(cumChainage.toFixed(2));
      }
    }
  }

  // 2. Calculate turn angles between consecutive segments
  for (let i = 0; i < points.length - 1; i++) {
    if (i > 0) {
      const prevBearing = points[i - 1]!.wallBearingDeg;
      const currBearing = points[i]!.wallBearingDeg;
      let turn = currBearing - prevBearing;
      while (turn > 180) turn -= 360;
      while (turn < -180) turn += 360;
      points[i]!.turnAngleDeg = Math.abs(turn) >= 1 ? Number(turn.toFixed(1)) : 0;
    } else {
      points[0]!.turnAngleDeg = 0;
    }
  }

  // 3. Group survey segments into BoundarySideSpec[]
  // Each segment between pegs is represented, or grouped into sides at major corners
  const sides: BoundarySideSpec[] = [];
  let currentSideStartIdx = 0;

  for (let i = 0; i < points.length - 1; i++) {
    const isLastSegment = i === points.length - 2;
    const nextTurn = points[i + 1]?.turnAngleDeg || 0;
    const isMajorCorner = Math.abs(nextTurn) >= 15;

    // If corner or end of run, close current side
    if (isMajorCorner || isLastSegment) {
      const startPt = points[currentSideStartIdx]!;
      const endPt = points[i + 1]!;

      // Calculate total side length
      let sideLengthM = 0;
      for (let s = currentSideStartIdx; s <= i; s++) {
        sideLengthM += points[s]?.segmentLengthM || 0;
      }
      sideLengthM = Number(sideLengthM.toFixed(2));

      const groundDeltaMm = Math.round((endPt.groundLevelM - startPt.groundLevelM) * 1000);
      const sideNum = sides.length + 1;

      sides.push({
        id: `side-survey-${sideNum}`,
        name: `Side ${sideNum} (${startPt.pointNo} → ${endPt.pointNo})`,
        lengthM: sideLengthM,
        standardSlabM: 7.0, // Standard precast slab size
        customPlacement: "end",
        startRLM: startPt.groundLevelM,
        groundDeltaMm,
        turnAngleDeg: nextTurn,
        isCorner: Math.abs(nextTurn) >= 15,
        notes: `${startPt.pointNo} (RL ${startPt.groundLevelM.toFixed(2)}m) to ${endPt.pointNo} (RL ${endPt.groundLevelM.toFixed(2)}m) · ${sideLengthM}m run`,
      });

      currentSideStartIdx = i + 1;
    }
  }

  // If no sides created (e.g. single segment), fallback to 1 side
  if (sides.length === 0 && points.length >= 2) {
    const startPt = points[0]!;
    const endPt = points[points.length - 1]!;
    const len = Number((endPt.chainageM - startPt.chainageM || points[0]!.segmentLengthM || 7.0).toFixed(2));
    sides.push({
      id: `side-survey-1`,
      name: `Side 1 (${startPt.pointNo} → ${endPt.pointNo})`,
      lengthM: len,
      standardSlabM: 7.0,
      customPlacement: "end",
      startRLM: startPt.groundLevelM,
      groundDeltaMm: Math.round((endPt.groundLevelM - startPt.groundLevelM) * 1000),
      turnAngleDeg: 0,
      isCorner: false,
      notes: `${startPt.pointNo} to ${endPt.pointNo}`,
    });
  }

  const totalLengthM = sides.reduce((sum, s) => sum + s.lengthM, 0);

  return {
    points,
    sides,
    totalLengthM: Number(totalLengthM.toFixed(2)),
  };
}

/**
 * Default sample survey dataset (Industry standard 27m boundary run with stepped slope)
 */
export function generateDefaultSurveyPoints(): TopoSurveyPoint[] {
  return [
    {
      id: "pt-1",
      pointNo: "P-01",
      chainageM: 0.0,
      easting: 1000.0,
      northing: 2000.0,
      groundLevelM: 100.0,
      wallBearingDeg: 90.0,
      segmentLengthM: 7.0,
      turnAngleDeg: 0,
      groundDeltaMm: 0,
      remarks: "Start Post (North Boundary)",
    },
    {
      id: "pt-2",
      pointNo: "P-02",
      chainageM: 7.0,
      easting: 1007.0,
      northing: 2000.0,
      groundLevelM: 100.0,
      wallBearingDeg: 90.0,
      segmentLengthM: 7.0,
      turnAngleDeg: 0,
      groundDeltaMm: -100,
      remarks: "Post 2 (Std Bay 1)",
    },
    {
      id: "pt-3",
      pointNo: "P-03",
      chainageM: 14.0,
      easting: 1014.0,
      northing: 2000.0,
      groundLevelM: 99.9,
      wallBearingDeg: 90.0,
      segmentLengthM: 7.0,
      turnAngleDeg: 0,
      groundDeltaMm: -100,
      remarks: "Post 3 (Std Bay 2)",
    },
    {
      id: "pt-4",
      pointNo: "P-04",
      chainageM: 21.0,
      easting: 1021.0,
      northing: 2000.0,
      groundLevelM: 99.8,
      wallBearingDeg: 90.0,
      segmentLengthM: 6.0,
      turnAngleDeg: 0,
      groundDeltaMm: -100,
      remarks: "Post 4 (Std Bay 3)",
    },
    {
      id: "pt-5",
      pointNo: "P-05",
      chainageM: 27.0,
      easting: 1027.0,
      northing: 2000.0,
      groundLevelM: 99.7,
      wallBearingDeg: 90.0,
      segmentLengthM: 0.0,
      turnAngleDeg: 0,
      groundDeltaMm: 0,
      remarks: "End Post (Custom 6m Bay)",
    },
  ];
}

/**
 * Downloads a pre-formatted Excel template with survey columns
 */
export function downloadSurveyExcelTemplate() {
  const data = [
    ["PointNo", "Chainage", "Easting", "Northing", "GroundLevel", "WallBearing", "Remarks"],
    ["P-01", 0.0, 1000.0, 2000.0, 100.0, 90.0, "Start Post Peg"],
    ["P-02", 7.0, 1007.0, 2000.0, 100.0, 90.0, "Standard 7m Bay 1"],
    ["P-03", 14.0, 1014.0, 2000.0, 99.9, 90.0, "Standard 7m Bay 2"],
    ["P-04", 21.0, 1021.0, 2000.0, 99.8, 90.0, "Standard 7m Bay 3"],
    ["P-05", 27.0, 1027.0, 2000.0, 99.7, 0.0, "Corner Post (90° Turn)"],
    ["P-06", 34.0, 1027.0, 2007.0, 99.6, 0.0, "East Boundary Post 1"],
    ["P-07", 41.0, 1027.0, 2014.0, 99.5, 0.0, "End Post Peg"],
  ];

  const ws = XLSX.utils.aoa_to_sheet(data);
  ws["!cols"] = [
    { wch: 12 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
    { wch: 16 },
    { wch: 14 },
    { wch: 30 },
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Survey_Data");
  XLSX.writeFile(wb, "Topography_Survey_Template.xlsx");
}

/**
 * Downloads a pre-formatted CSV template with survey columns
 */
export function downloadSurveyCsvTemplate() {
  const csvContent =
    "PointNo,Chainage,Easting,Northing,GroundLevel,WallBearing,Remarks\n" +
    "P-01,0.0,1000.000,2000.000,100.000,90.0,Start Post Peg\n" +
    "P-02,7.0,1007.000,2000.000,100.000,90.0,Standard 7m Bay 1\n" +
    "P-03,14.0,1014.000,2000.000,99.900,90.0,Standard 7m Bay 2\n" +
    "P-04,21.0,1021.000,2000.000,99.800,90.0,Standard 7m Bay 3\n" +
    "P-05,27.0,1027.000,2000.000,99.700,0.0,Corner Post (90 Deg Turn)\n" +
    "P-06,34.0,1027.000,2007.000,99.600,0.0,East Boundary Post 1\n" +
    "P-07,41.0,1027.000,2014.000,99.500,0.0,End Post Peg\n";

  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.setAttribute("href", url);
  link.setAttribute("download", "Topography_Survey_Template.csv");
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
