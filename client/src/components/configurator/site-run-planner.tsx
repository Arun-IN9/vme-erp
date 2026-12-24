import React, { useState, useEffect, useMemo, useRef, useCallback } from "react";
import {
  MapPin,
  Compass,
  Ruler,
  Mountain,
  Route,
  TrendingDown,
  Layers,
  Table2,
  Box,
  Sparkles,
  Plus,
  Trash2,
  Edit3,
  CheckCircle2,
  RefreshCw,
  Sliders,
  Download,
  ArrowRight,
  ArrowLeft,
  Eye,
  Undo2,
  Maximize2,
  Minimize2,
  Check,
  ChevronDown,
  ChevronUp,
  AlertTriangle,
  FileSpreadsheet,
  Layers3,
  Shield,
  Columns,
  Database,
  Save,
  X,
  AlertCircle,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Move,
  ChevronLeft,
  ChevronRight,
  ArrowUp,
  ArrowDown,
  Upload,
  FileText,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { run, type Inputs, type ProductModule } from "@/lib/engine";
import {
  STANDARD_WALL_PRODUCTS,
  getBayPieces,
  type BaySpec,
  type PanelPiece,
} from "@/lib/products/wall-catalog";
import { getDefaultDrainPieces, type DrainPiece } from "@/lib/products/drain";
import { toast } from "sonner";
import {
  type BoundarySideSpec,
  type GeneratedBay,
  type EnquiryTopographySurvey,
  type EnquiryOption,
  type MaterialWorkout,
  computeCompoundWallWorkout,
  fetchAvailableEnquiries,
  saveEnquiryTopographySurvey,
  getEnquiryTopographySurvey,
  listAllEnquirySurveys,
  getCachedEnquiriesSync,
  getCachedSurveysSync,
  ensureSalesEnquiryExists,
  ENQUIRIES_UPDATED_EVENT,
  syncSidesFromBays,
} from "@/lib/topography-survey-db";
import {
  type TopoSurveyPoint,
  parseSurveyFile,
  analyzeSurveyPoints,
  generateDefaultSurveyPoints,
} from "@/lib/survey-analyzer";
import { exportRowsToExcel } from "@/lib/excel";
import { DataParityConclusionModal } from "./data-parity-conclusion-modal";

export type { BoundarySideSpec, GeneratedBay, TopoSurveyPoint };

// Precast Standard Dimensions
const PW = 0.2; // Post width (200mm)
const CPW = 0.25; // Corner post width (250mm)
const PT = 0.075; // Plank thickness (75mm)
const PH = 0.3; // Plank height (300mm)

const fmt = (n: number, d = 1) =>
  n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
const deg = (a: number) => (a * 180) / Math.PI;



interface SiteRunPlannerProps {
  module: ProductModule;
  inputs: Inputs;
  onChange: (newInputs: Inputs) => void;
  activeStep?: "survey" | "plan" | "elevation";
  onNavigateStep?: (step: "survey" | "plan" | "elevation" | "visualizer" | "bbs" | "boq") => void;
  enquiryId?: string;
}

// Standalone Pure Helper Functions for Real-Time Synchronization Across All Tabs
export function computeGeneratedBaysFromSides(sidesList: BoundarySideSpec[]): GeneratedBay[] {
  const bays: GeneratedBay[] = [];
  let cumChainage = 0;

  sidesList.forEach(side => {
    const L = Math.max(1, side.lengthM);
    const S = Math.max(1, side.standardSlabM);
    const numStd = Math.floor(L / S);
    const remainder = Number((L - numStd * S).toFixed(2));

    const bayLengths: { len: number; isCustom: boolean }[] = [];

    if (side.customPlacement === "manual" && side.customBayLengths && side.customBayLengths.length > 0) {
      side.customBayLengths.forEach(len => {
        const isCust = Math.abs(len - S) > 0.05;
        bayLengths.push({ len, isCustom: isCust });
      });
    } else if (remainder < 0.05) {
      for (let i = 0; i < numStd; i++) {
        bayLengths.push({ len: S, isCustom: false });
      }
    } else {
      if (side.customPlacement === "end") {
        for (let i = 0; i < numStd; i++) bayLengths.push({ len: S, isCustom: false });
        bayLengths.push({ len: remainder, isCustom: true });
      } else if (side.customPlacement === "start") {
        bayLengths.push({ len: remainder, isCustom: true });
        for (let i = 0; i < numStd; i++) bayLengths.push({ len: S, isCustom: false });
      } else if (side.customPlacement === "middle") {
        const half = Math.floor(numStd / 2);
        for (let i = 0; i < half; i++) bayLengths.push({ len: S, isCustom: false });
        bayLengths.push({ len: remainder, isCustom: true });
        for (let i = half; i < numStd; i++) bayLengths.push({ len: S, isCustom: false });
      } else if (side.customPlacement === "split") {
        const halfRem = Number((remainder / 2).toFixed(2));
        bayLengths.push({ len: halfRem, isCustom: true });
        for (let i = 0; i < numStd; i++) bayLengths.push({ len: S, isCustom: false });
        bayLengths.push({ len: Number((remainder - halfRem).toFixed(2)), isCustom: true });
      } else if (side.customPlacement === "manual") {
        const totalBays = numStd + 1;
        const targetIdx = Math.min(Math.max(1, side.manualBayIndex ?? totalBays), totalBays) - 1;
        for (let i = 0; i < totalBays; i++) {
          if (i === targetIdx) {
            bayLengths.push({ len: remainder, isCustom: true });
          } else {
            bayLengths.push({ len: S, isCustom: false });
          }
        }
      }
    }

    let sideCum = 0;
    const totalBaysInSide = bayLengths.length;
    bayLengths.forEach((b, idx) => {
      const bayNum = bays.length + 1;
      const startCh = Number((cumChainage + sideCum).toFixed(2));
      sideCum += b.len;
      const endCh = Number((cumChainage + sideCum).toFixed(2));
      const isLastInSide = idx === bayLengths.length - 1;

      const bayStepRatio = totalBaysInSide > 1 ? idx / (totalBaysInSide - 1) : 1;
      const bayDeltaMm =
        side.customBayDeltas && side.customBayDeltas[idx] !== undefined
          ? side.customBayDeltas[idx]!
          : Math.round(side.groundDeltaMm * bayStepRatio);
      const bayRLM = Number((side.startRLM + bayDeltaMm / 1000).toFixed(2));

      bays.push({
        bayNum,
        sideId: side.id,
        sideName: side.name,
        lengthM: b.len,
        lengthMm: Math.round(b.len * 1000),
        isCustom: b.isCustom,
        label: b.isCustom ? `CUSTOM ${b.len.toFixed(1)}m` : `STD ${b.len.toFixed(1)}m`,
        startChainageM: startCh,
        endChainageM: endCh,
        groundRLM: bayRLM,
        groundDeltaMm: bayDeltaMm,
        turnAngleDeg: isLastInSide ? side.turnAngleDeg : 0,
        isCorner: isLastInSide && Math.abs(side.turnAngleDeg) > 25,
      });
    });

    cumChainage += L;
  });

  return bays;
}

export function compileBaySpecsFromGeneratedBays(baysList: GeneratedBay[], existingBays?: BaySpec[]): BaySpec[] {
  const compiled: BaySpec[] = baysList.map((b, idx): BaySpec => {
    const existing = existingBays?.[idx];

    let pieces: PanelPiece[] = [];
    if (existing?.pieces && existing.pieces.length > 0) {
      pieces = existing.pieces.map(p => ({
        ...p,
        width: b.lengthMm,
      }));
    } else {
      if (b.groundDeltaMm <= -250) {
        pieces.push({
          id: `p-${idx + 1}-ret`,
          type: "hcs_retaining",
          name: "HCS Retaining Panel (HCRW)",
          width: b.lengthMm,
          height: 1200,
          thickness: 150,
          grade: "M40",
          isRetaining: true,
        });
      }

      // Standard precast compound wall height is 2400mm = 2 courses of 1200mm panels
      const wallTiers = 2;
      for (let t = 0; t < wallTiers; t++) {
        if (b.isCustom) {
          pieces.push({
            id: `p-${idx + 1}-cust-${t + 1}`,
            type: "custom_slab",
            name: `Custom Precast Panel Tier ${t + 1} (${b.lengthM.toFixed(1)}m)`,
            width: b.lengthMm,
            height: 1200,
            thickness: 120,
            grade: "M40",
            isRetaining: false,
          });
        } else {
          pieces.push({
            id: `p-${idx + 1}-wall-${t + 1}`,
            type: "hcs_wall",
            name: `HCS Wall Panel Tier ${t + 1} (${b.lengthM.toFixed(1)}m)`,
            width: b.lengthMm,
            height: 1200,
            thickness: 120,
            grade: "M40",
            isRetaining: false,
          });
        }
      }

      pieces.push({
        id: `p-${idx + 1}-coping`,
        type: "coping_beam",
        name: b.isCustom
          ? `Custom Coping Cap Beam (${b.lengthM.toFixed(1)}m)`
          : `Precast Coping Cap Beam (${b.lengthM.toFixed(1)}m)`,
        width: b.lengthMm,
        height: 150,
        thickness: 300,
        grade: "M30",
        isRetaining: false,
      });
    }

    const post = existing?.post || {
      type: b.isCorner ? (Math.abs(b.turnAngleDeg) > 75 ? "corner-col" : "angle-col") : "h-col",
      width: b.isCorner ? 350 : 250,
      depth: 350,
      extraHeight: 0,
    };

    const footing = existing?.footing || {
      length: 2500,
      width: 1250,
      thickness: 200,
      socketDepth: 500,
      depthBelowGround: 1200,
    };

    return {
      id: existing?.id || `bay-${b.bayNum}`,
      length: b.lengthMm,
      angle: b.turnAngleDeg,
      groundDelta: b.groundDeltaMm,
      isGate: existing?.isGate || false,
      hasRetaining: pieces.some(p => p.isRetaining),
      wallTiers: pieces.length,
      panelType: existing?.panelType || "hcs",
      hasCoping: pieces.some(p => p.type === "coping_beam"),
      pieces,
      post,
      footing,
    };
  });

  // Preserve any extra custom bays that were created/added in 3D Model or custom editing
  const currentExisting = existingBays;
  if (currentExisting && currentExisting.length > baysList.length) {
    for (let i = baysList.length; i < currentExisting.length; i++) {
      const extra = currentExisting[i];
      if (extra) {
        compiled.push(extra);
      }
    }
  }

  return compiled;
}

// Preset Boundary Survey Scenarios (Real-world Precast Standards)
const INDUSTRY_PRESETS: { name: string; desc: string; sides: BoundarySideSpec[] }[] = [
  {
    name: "27m Single Side (3 × 7m Standard + 6m Custom)",
    desc: "Single 27m boundary with 7m standard slabs and a 6m user custom piece.",
    sides: [
      {
        id: "side-1",
        name: "Side 1 (North Boundary)",
        lengthM: 27.0,
        standardSlabM: 7.0,
        customPlacement: "end",
        startRLM: 100.0,
        groundDeltaMm: -300,
        turnAngleDeg: 0,
        isCorner: false,
        notes: "3 standard 7m slabs + 6m custom makeup piece",
      },
    ],
  },
  {
    name: "74m Industrial Compound Wall (L-Loop with Custom Makeup)",
    desc: "74m perimeter (23m + 8m + 9m + 6m + 14m + 14m) with 7m standard slabs & custom makeup.",
    sides: [
      { id: "s-1", name: "Side A (North Run)", lengthM: 23.0, standardSlabM: 7.0, customPlacement: "end", startRLM: 100.0, groundDeltaMm: 0, turnAngleDeg: 90, isCorner: true, notes: "3 × 7m std + 2m custom" },
      { id: "s-2", name: "Side B (East Front)", lengthM: 8.0, standardSlabM: 7.0, customPlacement: "end", startRLM: 100.0, groundDeltaMm: 0, turnAngleDeg: 90, isCorner: true, notes: "1 × 7m std + 1m custom" },
      { id: "s-3", name: "Side C (Inner Notch)", lengthM: 9.0, standardSlabM: 7.0, customPlacement: "end", startRLM: 99.8, groundDeltaMm: -200, turnAngleDeg: -90, isCorner: true, notes: "1 × 7m std + 2m custom" },
      { id: "s-4", name: "Side D (Step Return)", lengthM: 6.0, standardSlabM: 7.0, customPlacement: "end", startRLM: 99.8, groundDeltaMm: 0, turnAngleDeg: 90, isCorner: true, notes: "6m custom slab run" },
      { id: "s-5", name: "Side E (South Run)", lengthM: 14.0, standardSlabM: 7.0, customPlacement: "end", startRLM: 99.5, groundDeltaMm: -300, turnAngleDeg: 90, isCorner: true, notes: "2 × 7m standard slabs exact" },
      { id: "s-6", name: "Side F (West Run)", lengthM: 14.0, standardSlabM: 7.0, customPlacement: "end", startRLM: 99.5, groundDeltaMm: 0, turnAngleDeg: 90, isCorner: true, notes: "2 × 7m standard slabs exact" },
    ],
  },
  {
    name: "41m L-Shape Plot Boundary (27m + 14m)",
    desc: "Perimeter boundary with 27m primary side and 14m return side with 90° corner.",
    sides: [
      { id: "s-1", name: "Side A (North Drive)", lengthM: 27.0, standardSlabM: 7.0, customPlacement: "end", startRLM: 100.0, groundDeltaMm: 0, turnAngleDeg: 90, isCorner: true, notes: "3 × 7m std + 6m custom" },
      { id: "s-2", name: "Side B (East Boundary)", lengthM: 14.0, standardSlabM: 7.0, customPlacement: "end", startRLM: 99.7, groundDeltaMm: -300, turnAngleDeg: 0, isCorner: false, notes: "2 × 7m standard slabs exact" },
    ],
  },
];

export function SiteRunPlanner({
  module: m,
  inputs,
  onChange,
  activeStep = "survey",
  onNavigateStep,
  enquiryId: initialEnquiryId,
}: SiteRunPlannerProps) {
  const isWall = m.key === "wall";
  const isDrain = m.key === "drain";
  const defaultHeightMm = Number(inputs["height"]) || 2400;

  // Reference to current inputs for reliable onChange dispatch
  const inputsRef = useRef(inputs);
  inputsRef.current = inputs;

  // Internal step management if not controlled by parent tab
  const [step, setStep] = useState<"survey" | "plan" | "elevation">(activeStep);
  const [isParityAuditOpen, setIsParityAuditOpen] = useState(false);
  const activeRun = useMemo(() => run(m, inputs), [m, inputs]);

  useEffect(() => {
    if (activeStep) {
      if (isDrain && activeStep === "elevation") {
        setStep("plan");
      } else {
        setStep(activeStep);
      }
    }
  }, [activeStep, isDrain]);

  const handleStepChange = (target: "survey" | "plan" | "elevation" | "visualizer" | "bbs") => {
    let resolvedTarget = target;
    if (isDrain && target === "elevation") {
      resolvedTarget = "visualizer";
    }
    if (resolvedTarget === "survey" || resolvedTarget === "plan" || (resolvedTarget === "elevation" && !isDrain)) {
      setStep(resolvedTarget as any);
    }
    if (onNavigateStep) {
      onNavigateStep(resolvedTarget);
    }
  };

  // Topography Survey Points state (Restores from inputs or local storage)
  const [surveyPoints, setSurveyPoints] = useState<TopoSurveyPoint[]>(() => {
    if (inputs["surveyPointsConfig"]) {
      try {
        const p = JSON.parse(String(inputs["surveyPointsConfig"]));
        if (Array.isArray(p) && p.length > 0) return p;
      } catch {}
    }
    return [];
  });
  const [surveyViewMode, setSurveyViewMode] = useState<"points" | "sides">("points");
  const [isSurveyFileDragging, setIsSurveyFileDragging] = useState(false);
  const [isParsingSurveyFile, setIsParsingSurveyFile] = useState(false);
  const surveyFileInputRef = useRef<HTMLInputElement>(null);

  // Boundary Sides state (Restores from inputs or Cloud DB)
  const [sides, setSides] = useState<BoundarySideSpec[]>(() => {
    if (inputs["sidesConfig"]) {
      try {
        const s = JSON.parse(String(inputs["sidesConfig"]));
        if (Array.isArray(s) && s.length > 0) return s;
      } catch {}
    }
    return [];
  });

  // Selected bay for editing across all pages
  const [selectedBayIdx, setSelectedBayIdx] = useState<number>(0);

  // Customer Enquiry database states (Instant 0ms initial render from synchronous local cache)
  const [enquiries, setEnquiries] = useState<EnquiryOption[]>(() => getCachedEnquiriesSync());
  const [selectedEnquiryId, setSelectedEnquiryId] = useState<string>(() => {
    return initialEnquiryId || (inputs["enquiryId"] ? String(inputs["enquiryId"]) : "");
  });
  const [customEnquiryNo, setCustomEnquiryNo] = useState<string>("");
  const [isSavingSurvey, setIsSavingSurvey] = useState(false);
  const [savedSurveysList, setSavedSurveysList] = useState<EnquiryTopographySurvey[]>(() => getCachedSurveysSync());
  const [hasSavedSurveyForCurrent, setHasSavedSurveyForCurrent] = useState(false);
  const [lastSavedTimestamp, setLastSavedTimestamp] = useState<string | null>(null);

  const lastSyncedBaysConfig = useRef<string | null>(inputs.baysConfig ? String(inputs.baysConfig) : null);
  const lastSyncedPiecesConfig = useRef<string | null>(inputs.piecesConfig ? String(inputs.piecesConfig) : null);

  useEffect(() => {
    if (inputs.baysConfig) {
      lastSyncedBaysConfig.current = String(inputs.baysConfig);
    }
  }, [inputs.baysConfig]);

  useEffect(() => {
    if (inputs.piecesConfig) {
      lastSyncedPiecesConfig.current = String(inputs.piecesConfig);
    }
  }, [inputs.piecesConfig]);

  const syncSurveyAndSidesAtomic = useCallback(
    (newPoints: TopoSurveyPoint[], newSides: BoundarySideSpec[]) => {
      setSurveyPoints(newPoints);
      setSides(newSides);

      const genBays = computeGeneratedBaysFromSides(newSides);
      if (isWall) {
        let existingBays: BaySpec[] = [];
        try {
          if (inputsRef.current.baysConfig) {
            const parsed = JSON.parse(String(inputsRef.current.baysConfig));
            if (Array.isArray(parsed) && parsed.length > 0) existingBays = parsed;
          }
        } catch {}
        const compiled = compileBaySpecsFromGeneratedBays(genBays, existingBays);
        const totalLenMm = compiled.reduce((sum, b) => sum + b.length, 0);
        const baysJson = JSON.stringify(compiled);
        lastSyncedBaysConfig.current = baysJson;
        onChange({
          ...inputsRef.current,
          length: totalLenMm > 0 ? totalLenMm : (newSides[0]?.lengthM ? Math.round(newSides[0].lengthM * 1000) : 0),
          spacing: compiled[0]?.length || 7000,
          baysConfig: baysJson,
          sidesConfig: JSON.stringify(newSides),
          surveyPointsConfig: JSON.stringify(newPoints),
        });
      } else {
        const curW = Number(inputsRef.current.width) || 600;
        const curD = Number(inputsRef.current.depth || inputsRef.current.height) || 600;
        const curWallT = Number(inputsRef.current.wallT) || 75;
        const curBaseT = Number(inputsRef.current.baseT) || 100;
        const curCoverT = Number(inputsRef.current.coverT) || 75;
        const curHasCover = String(inputsRef.current.cover) !== "No" && String(inputsRef.current.finish) !== "None";

        const drainPieces: DrainPiece[] = genBays.map((b, idx) => ({
          id: `dp-${idx + 1}`,
          mark: `UD-${String(idx + 1).padStart(2, "0")}${b.isCustom ? " (Custom)" : ""}`,
          type: b.isCustom ? "custom" : "standard",
          length: b.lengthMm,
          width: curW,
          depth: curD,
          wallT: curWallT,
          baseT: curBaseT,
          hasCover: curHasCover,
          coverT: curCoverT,
          turnAngleDeg: b.turnAngleDeg || 0,
          angle: b.turnAngleDeg || 0,
          sideIdx: newSides.findIndex(s => s.id === b.sideId) >= 0 ? newSides.findIndex(s => s.id === b.sideId) : 0,
          sideName: b.sideName,
          startChainageM: b.startChainageM,
          endChainageM: b.endChainageM,
        }));
        const totalRunMm = drainPieces.reduce((sum, p) => sum + (p.length || 2000), 0);
        const newPiecesConfig = JSON.stringify(drainPieces);
        lastSyncedPiecesConfig.current = newPiecesConfig;
        onChange({
          ...inputsRef.current,
          run: totalRunMm,
          length: totalRunMm,
          spacing: drainPieces[0]?.length || 1500,
          unitLength: drainPieces[0]?.length || 1500,
          piecesConfig: newPiecesConfig,
          sidesConfig: JSON.stringify(newSides),
          surveyPointsConfig: JSON.stringify(newPoints),
        });
      }
    },
    [isWall, onChange]
  );

  const updateSidesAtomic = useCallback(
    (newSides: BoundarySideSpec[]) => {
      const generatedPoints: TopoSurveyPoint[] = [];
      let curCh = 0;
      let curE = 1000;
      let curN = 2000;
      let curBearing = 90;
      newSides.forEach((s: BoundarySideSpec, sIdx: number) => {
        const rad = (curBearing * Math.PI) / 180;
        generatedPoints.push({
          id: `pt-side-${sIdx + 1}`,
          pointNo: `P-${String(sIdx + 1).padStart(2, "0")}`,
          chainageM: Number(curCh.toFixed(2)),
          easting: Number(curE.toFixed(2)),
          northing: Number(curN.toFixed(2)),
          groundLevelM: s.startRLM || 100.0,
          wallBearingDeg: curBearing,
          remarks: sIdx === 0 ? "Start Point" : `Corner ${s.turnAngleDeg}°`,
          segmentLengthM: s.lengthM,
          turnAngleDeg: s.turnAngleDeg,
          groundDeltaMm: s.groundDeltaMm,
        });
        curCh += s.lengthM;
        curE += s.lengthM * Math.sin(rad);
        curN += s.lengthM * Math.cos(rad);
        curBearing = (curBearing + s.turnAngleDeg + 360) % 360;
      });
      generatedPoints.push({
        id: `pt-side-end`,
        pointNo: `P-${String(newSides.length + 1).padStart(2, "0")}`,
        chainageM: Number(curCh.toFixed(2)),
        easting: Number(curE.toFixed(2)),
        northing: Number(curN.toFixed(2)),
        groundLevelM: 100.0,
        wallBearingDeg: curBearing,
        remarks: "End Post",
      });

      const effectivePoints =
        surveyPoints.length > 0 && !surveyPoints[0]?.id?.startsWith("pt-side-")
          ? surveyPoints
          : generatedPoints;

      syncSurveyAndSidesAtomic(effectivePoints, newSides);
    },
    [syncSurveyAndSidesAtomic, surveyPoints]
  );

  const handleUpdateSurveyPoint = (index: number, field: keyof TopoSurveyPoint, value: any) => {
    const next = [...surveyPoints];
    if (!next[index]) return;
    next[index] = { ...next[index]!, [field]: value };
    const analyzed = analyzeSurveyPoints(next);
    syncSurveyAndSidesAtomic(analyzed.points, analyzed.sides);
  };

  const handleAddSurveyPoint = (afterIndex?: number) => {
    const next = [...surveyPoints];
    const insertAt = afterIndex !== undefined ? afterIndex + 1 : next.length;
    const prevPt = insertAt > 0 ? next[insertAt - 1] : null;
    const defaultUnitStepM = isDrain ? ((Number(inputs.spacing || inputs.unitLength) || 2000) / 1000) : 7.0;
    const newChainage = prevPt ? Number((prevPt.chainageM + defaultUnitStepM).toFixed(2)) : 0;
    const rad = prevPt ? (prevPt.wallBearingDeg * Math.PI) / 180 : Math.PI / 2;
    const newE = prevPt ? Number((prevPt.easting + defaultUnitStepM * Math.sin(rad)).toFixed(2)) : 1000;
    const newN = prevPt ? Number((prevPt.northing + defaultUnitStepM * Math.cos(rad)).toFixed(2)) : 2000;
    const defaultGL = Number(inputs.fgl) || 100.0;
    const newGL = prevPt ? prevPt.groundLevelM : defaultGL;
    const defaultDepthM = (Number(inputs.depth || inputs.height) || 1200) / 1000;
    const defaultIL = Number(inputs.invertLevel) || Number((defaultGL - defaultDepthM).toFixed(3));
    const newIL = prevPt ? (prevPt.invertLevelM ?? Number((newGL - defaultDepthM).toFixed(3))) : defaultIL;
    const newBearing = prevPt ? prevPt.wallBearingDeg : 90.0;

    const newPt: TopoSurveyPoint = {
      id: `pt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      pointNo: `P-${String(insertAt + 1).padStart(2, "0")}`,
      chainageM: newChainage,
      easting: newE,
      northing: newN,
      groundLevelM: newGL,
      invertLevelM: newIL,
      wallBearingDeg: newBearing,
      remarks: insertAt === 0 ? "Start Point" : "Survey Point",
    };

    next.splice(insertAt, 0, newPt);
    const analyzed = analyzeSurveyPoints(next);
    syncSurveyAndSidesAtomic(analyzed.points, analyzed.sides);
    toast.success(`Added new survey point ${newPt.pointNo}.`);
  };

  const handleDeleteSurveyPoint = (index: number) => {
    const next = surveyPoints.filter((_, i) => i !== index);
    if (next.length === 0) {
      handleClearAllSurveyPoints();
      return;
    }
    const analyzed = analyzeSurveyPoints(next);
    syncSurveyAndSidesAtomic(analyzed.points, analyzed.sides);
    toast.info("Survey point removed and alignment recalculated.");
  };

  const handleClearAllSurveyPoints = () => {
    setSurveyPoints([]);
    setSides([]);
    lastSyncedBaysConfig.current = "[]";
    onChange({
      ...inputsRef.current,
      sidesConfig: "[]",
      surveyPointsConfig: "[]",
      baysConfig: "[]",
      length: 0,
    });
    toast.info("Cleared all survey points. Workspace reset to 0.");
  };

  // Synchronize sides and survey points from inputs.sidesConfig whenever updated by the Rule Engine
  useEffect(() => {
    if (inputs["sidesConfig"]) {
      try {
        const parsedSides = JSON.parse(String(inputs["sidesConfig"]));
        if (Array.isArray(parsedSides) && parsedSides.length > 0) {
          // If inputs["surveyPointsConfig"] has real surveyor points, preserve those and auto-heal if needed!
          if (inputs["surveyPointsConfig"]) {
            try {
              const parsedPts = JSON.parse(String(inputs["surveyPointsConfig"]));
              if (Array.isArray(parsedPts) && parsedPts.length >= 2) {
                setSurveyPoints(parsedPts);
                const isCorruptedSync = parsedSides.some(
                  (s: any) => s.notes?.includes("Synchronized from 3D Model") || (s.customBayLengths && s.customBayLengths.length > 15)
                );
                if (isCorruptedSync) {
                  const healed = analyzeSurveyPoints(parsedPts);
                  setSides(healed.sides);
                  return;
                }
                setSides(parsedSides);
                return;
              }
            } catch {}
          }
          setSides(parsedSides);
          const generatedPoints: TopoSurveyPoint[] = [];
          let curCh = 0;
          let curE = 1000;
          let curN = 2000;
          let curBearing = 90;
          parsedSides.forEach((s: BoundarySideSpec, sIdx: number) => {
            const rad = (curBearing * Math.PI) / 180;
            generatedPoints.push({
              id: `pt-rule-${sIdx + 1}`,
              pointNo: `P-${String(sIdx + 1).padStart(2, "0")}`,
              chainageM: Number(curCh.toFixed(2)),
              easting: Number(curE.toFixed(2)),
              northing: Number(curN.toFixed(2)),
              groundLevelM: s.startRLM || 100.0,
              wallBearingDeg: curBearing,
              remarks: sIdx === 0 ? "Start Point" : `Corner ${s.turnAngleDeg}°`,
              segmentLengthM: s.lengthM,
              turnAngleDeg: s.turnAngleDeg,
              groundDeltaMm: s.groundDeltaMm,
            });
            curCh += s.lengthM;
            curE += s.lengthM * Math.sin(rad);
            curN += s.lengthM * Math.cos(rad);
            curBearing = (curBearing + s.turnAngleDeg + 360) % 360;
          });
          generatedPoints.push({
            id: `pt-rule-end`,
            pointNo: `P-${String(parsedSides.length + 1).padStart(2, "0")}`,
            chainageM: Number(curCh.toFixed(2)),
            easting: Number(curE.toFixed(2)),
            northing: Number(curN.toFixed(2)),
            groundLevelM: 100.0,
            wallBearingDeg: curBearing,
            remarks: "End Post",
          });
          setSurveyPoints(generatedPoints);
        }
      } catch {}
    } else if (inputs["baysConfig"] && isWall) {
      try {
        const parsedBays = JSON.parse(String(inputs["baysConfig"]));
        if (Array.isArray(parsedBays) && parsedBays.length > 0) {
          const { sides: derivedSides } = syncSidesFromBays(parsedBays, null);
          setSides(derivedSides);
        }
      } catch {}
    }
  }, [inputs["sidesConfig"], inputs["surveyPointsConfig"], inputs["baysConfig"], isWall]);

  const handleSurveyFileUpload = async (file: File) => {
    setIsParsingSurveyFile(true);
    try {
      const parsed = await parseSurveyFile(file);
      if (!parsed || parsed.length < 2) {
        toast.error("File must contain at least 2 survey points with Point No, Chainage, Easting, Northing, or Ground Level.");
        return;
      }
      const analyzed = analyzeSurveyPoints(parsed);
      syncSurveyAndSidesAtomic(analyzed.points, analyzed.sides);
      toast.success(`Analyzed ${analyzed.points.length} survey points from "${file.name}"!`);
      toast.info(`Total Run: ${analyzed.totalLengthM}m with ${analyzed.sides.length} sides. 2D layout, stepped elevation and 3D model updated.`);
    } catch (err: any) {
      toast.error(`Survey import error: ${err?.message || "Failed to parse survey file"}`);
    } finally {
      setIsParsingSurveyFile(false);
    }
  };

  const handleExportSurveyExcel = () => {
    const columns = isDrain
      ? [
          { header: "Point No", getValue: (r: TopoSurveyPoint) => r.pointNo },
          { header: "Chainage (m)", getValue: (r: TopoSurveyPoint) => r.chainageM },
          { header: "FGL (m)", getValue: (r: TopoSurveyPoint) => r.groundLevelM },
          {
            header: "Inverted Level (m)",
            getValue: (r: TopoSurveyPoint) =>
              r.invertLevelM !== undefined
                ? r.invertLevelM
                : Number(
                    (
                      r.groundLevelM -
                      (Number(inputs.depth || inputs.height || 1200) / 1000)
                    ).toFixed(3)
                  ),
          },
          { header: "Easting (m)", getValue: (r: TopoSurveyPoint) => r.easting },
          { header: "Northing (m)", getValue: (r: TopoSurveyPoint) => r.northing },
        ]
      : [
          { header: "PointNo", getValue: (r: TopoSurveyPoint) => r.pointNo },
          { header: "Chainage", getValue: (r: TopoSurveyPoint) => r.chainageM },
          { header: "Easting", getValue: (r: TopoSurveyPoint) => r.easting },
          { header: "Northing", getValue: (r: TopoSurveyPoint) => r.northing },
          { header: "GroundLevel", getValue: (r: TopoSurveyPoint) => r.groundLevelM },
          { header: "WallBearing", getValue: (r: TopoSurveyPoint) => r.wallBearingDeg },
          { header: "SpanToNext", getValue: (r: TopoSurveyPoint) => r.segmentLengthM || 0 },
          { header: "GroundDeltaMm", getValue: (r: TopoSurveyPoint) => r.groundDeltaMm || 0 },
          { header: "TurnAngleDeg", getValue: (r: TopoSurveyPoint) => r.turnAngleDeg || 0 },
          { header: "Remarks", getValue: (r: TopoSurveyPoint) => r.remarks || "" },
        ];
    exportRowsToExcel(
      surveyPoints as any,
      columns as any,
      isDrain ? "Drain_Survey_Levels.xlsx" : "Topography_Survey_Export.xlsx"
    );
    toast.success("Exported current survey points to Excel.");
  };

  // Manual Bay Position & Sequence Editor state
  const [manualModalSideId, setManualModalSideId] = useState<string | null>(null);
  const [manualDraftLengths, setManualDraftLengths] = useState<number[]>([]);
  const [manualDraftTargetBay, setManualDraftTargetBay] = useState<number>(1);
  const [manualEditorTab, setManualEditorTab] = useState<"position" | "lengths">("position");

  // 2D CAD Plan Viewport Pan & Zoom, View Modes, and Height Toggle
  const [planPan, setPlanPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [planZoom, setPlanZoom] = useState<number>(0.9);
  const [planViewMode, setPlanViewMode] = useState<"geometric" | "straight" | "bounds">("geometric");
  const [planExpanded, setPlanExpanded] = useState<boolean>(true);
  const [isPlanFullScreen, setIsPlanFullScreen] = useState<boolean>(false);
  const [isDraggingPlan, setIsDraggingPlan] = useState<boolean>(false);
  const planDragStartRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const planPanStartRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const planContainerRef = useRef<HTMLDivElement>(null);

  // Esc key listener to exit full screen 2D view
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isPlanFullScreen) {
        setIsPlanFullScreen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isPlanFullScreen]);

  // Stepped Elevation Profile Viewport Pan & Zoom, View Mode, and Active Side
  const [elevPan, setElevPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [elevZoom, setElevZoom] = useState<number>(1);
  const [elevViewMode, setElevViewMode] = useState<"by-side" | "single-bay" | "all-sides">("by-side");
  const [selectedSideIdx, setSelectedSideIdx] = useState<number>(0);
  const [isDraggingElev, setIsDraggingElev] = useState<boolean>(false);
  const elevDragStartRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const elevPanStartRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const elevContainerRef = useRef<HTMLDivElement>(null);
  const [isElevFullScreen, setIsElevFullScreen] = useState<boolean>(false);

  // Close full view on Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isElevFullScreen) {
        setIsElevFullScreen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isElevFullScreen]);

  // Dynamic Ground Slope / Step adjuster
  const handleAdjustGroundDelta = (sideId: string, deltaChange: number) => {
    const next = sides.map(s => {
      if (s.id !== sideId) return s;
      const newDelta = Math.min(2500, Math.max(-3000, s.groundDeltaMm + deltaChange));
      return { ...s, groundDeltaMm: newDelta };
    });
    updateSidesAtomic(next);
    toast.info(`Adjusted ground slope by ${deltaChange > 0 ? "+" : ""}${deltaChange}mm`);
  };

  // Stepped Elevation Bay Editor state & handlers
  const [isElevBayEditorOpen, setIsElevBayEditorOpen] = useState(false);

  const handleUpdateBayLength = (bayNum: number, newLengthM: number) => {
    const targetBay = generatedBays[bayNum - 1];
    if (!targetBay) return;
    const next = sides.map(s => {
      if (s.id !== targetBay.sideId) return s;
      const sideBays = generatedBays.filter(b => b.sideId === s.id);
      const newBayLengths = sideBays.map(b => (b.bayNum === bayNum ? newLengthM : b.lengthM));
      const totalLen = Number(newBayLengths.reduce((acc, l) => acc + l, 0).toFixed(2));
      return {
        ...s,
        lengthM: totalLen,
        customPlacement: "manual" as const,
        customBayLengths: newBayLengths,
      };
    });
    updateSidesAtomic(next);
    toast.success(`Bay #${bayNum} span updated to ${newLengthM}m!`);
  };

  const handleUpdateBayDelta = (bayNum: number, deltaMm: number) => {
    const targetBay = generatedBays[bayNum - 1];
    if (!targetBay) return;
    const next = sides.map(s => {
      if (s.id !== targetBay.sideId) return s;
      const sideBays = generatedBays.filter(b => b.sideId === s.id);
      const currentDeltas = sideBays.map(b => b.groundDeltaMm);
      const newDeltas = currentDeltas.map((d, i) =>
        sideBays[i]?.bayNum === bayNum ? deltaMm : d
      );
      return {
        ...s,
        customBayDeltas: newDeltas,
      };
    });
    updateSidesAtomic(next);
    toast.success(`Bay #${bayNum} step level set to ${deltaMm > 0 ? "+" : ""}${deltaMm}mm!`);
  };

  const handleCascadeBayDelta = (bayNum: number, stepDeltaPerBay: number) => {
    const targetBay = generatedBays[bayNum - 1];
    if (!targetBay) return;
    const next = sides.map(s => {
      if (s.id !== targetBay.sideId) return s;
      const sideBays = generatedBays.filter(b => b.sideId === s.id);
      let cur = targetBay.groundDeltaMm;
      const newDeltas = sideBays.map(b => {
        if (b.bayNum < bayNum) return b.groundDeltaMm;
        if (b.bayNum === bayNum) return cur;
        cur += stepDeltaPerBay;
        return cur;
      });
      return {
        ...s,
        customBayDeltas: newDeltas,
      };
    });
    updateSidesAtomic(next);
    toast.success(`Cascaded ${stepDeltaPerBay > 0 ? "+" : ""}${stepDeltaPerBay}mm step drop down subsequent bays!`);
  };

  const handleUpdateBayFooting = (
    bayNum: number,
    patch: { socketDepth?: number; type?: string; length?: number; width?: number }
  ) => {
    let existingBays: BaySpec[] = [];
    try {
      if (inputsRef.current.baysConfig) {
        const parsed = JSON.parse(String(inputsRef.current.baysConfig));
        if (Array.isArray(parsed) && parsed.length > 0) existingBays = parsed;
      }
    } catch {}

    const idx = bayNum - 1;
    const curBay = existingBays[idx];
    if (curBay) {
      curBay.footing = {
        ...(curBay.footing || { length: 2500, width: 1250, thickness: 200, socketDepth: 500, depthBelowGround: 1200 }),
        ...(patch.socketDepth !== undefined ? { socketDepth: patch.socketDepth } : {}),
        ...(patch.length !== undefined ? { length: patch.length } : {}),
        ...(patch.width !== undefined ? { width: patch.width } : {}),
        ...(patch.type !== undefined ? { type: patch.type } : {}),
      };
      const baysJson = JSON.stringify(existingBays);
      lastSyncedBaysConfig.current = baysJson;
      onChange({
        ...inputsRef.current,
        baysConfig: baysJson,
      });
      toast.success(`Bay #${bayNum} footing socket depth set to ${patch.socketDepth || curBay.footing?.socketDepth}mm!`);
    }
  };

  // Load available customer enquiries and saved surveys with live sync listeners
  useEffect(() => {
    let isMounted = true;
    fetchAvailableEnquiries().then(list => {
      if (isMounted) setEnquiries(list);
    });
    listAllEnquirySurveys().then(list => {
      if (isMounted) setSavedSurveysList(list);
    });

    const handleSync = () => {
      if (!isMounted) return;
      setEnquiries(getCachedEnquiriesSync());
      setSavedSurveysList(getCachedSurveysSync());
    };

    window.addEventListener("storage", handleSync);
    window.addEventListener(ENQUIRIES_UPDATED_EVENT, handleSync);
    return () => {
      isMounted = false;
      window.removeEventListener("storage", handleSync);
      window.removeEventListener(ENQUIRIES_UPDATED_EVENT, handleSync);
    };
  }, []);

  // Check if selected enquiry has an existing saved survey
  useEffect(() => {
    const activeEnqId = selectedEnquiryId === "__custom__" ? customEnquiryNo.trim() : selectedEnquiryId;
    if (!activeEnqId) {
      setHasSavedSurveyForCurrent(false);
      return;
    }
    const found = savedSurveysList.some(s => s.enquiry_id === activeEnqId || s.enquiry_no === activeEnqId);
    setHasSavedSurveyForCurrent(found);
  }, [selectedEnquiryId, customEnquiryNo, savedSurveysList]);

  // Split each boundary side into standard 7m slabs and custom remainder
  const generatedBays = useMemo<GeneratedBay[]>(() => {
    return computeGeneratedBaysFromSides(sides);
  }, [sides]);

  // Auto-fit 2D plan layout into viewport so full layout is 100% visible
  // Auto-fit 2D plan layout into viewport so full layout is centered and visible
  const handleFitPlanView = useCallback(() => {
    if (generatedBays.length === 0 && sides.length === 0) return;

    let minX = 70;
    let maxX = 70;
    let minY = 110;
    let maxY = 260;

    if (planViewMode === "bounds") {
      let bX = 140;
      let bY = 220;
      let angle = 0;
      minX = bX;
      maxX = bX;
      minY = bY;
      maxY = bY;

      sides.forEach(s => {
        const rad = (angle * Math.PI) / 180;
        const lenPx = Math.max(100, s.lengthM * 9);
        const endX = bX + Math.cos(rad) * lenPx;
        const endY = bY + Math.sin(rad) * lenPx;

        minX = Math.min(minX, bX, endX);
        maxX = Math.max(maxX, bX, endX);
        minY = Math.min(minY, bY, endY);
        maxY = Math.max(maxY, bY, endY);

        bX = endX;
        bY = endY;
        angle += s.turnAngleDeg;
      });
      minX = Math.min(minX, 40);
      minY = Math.min(minY, 40);
      maxX = Math.max(maxX, 220);
      maxY = Math.max(maxY, 220);
    } else {
      let curX = 70;
      let curY = 185;
      let headingDeg = 0;
      minX = curX;
      maxX = curX;
      minY = curY - 70;
      maxY = curY + 70;

      generatedBays.forEach(b => {
        const visualW = Math.max(95, b.lengthM * 18);
        const effectiveHeading = planViewMode === "straight" ? 0 : headingDeg;
        const rad = (effectiveHeading * Math.PI) / 180;
        const nextX = curX + Math.cos(rad) * visualW;
        const nextY = curY + Math.sin(rad) * visualW;

        minX = Math.min(minX, curX, nextX);
        maxX = Math.max(maxX, curX, nextX);
        minY = Math.min(minY, curY - 80, nextY - 80);
        maxY = Math.max(maxY, curY + 80, nextY + 80);

        curX = nextX;
        curY = nextY;
        if (planViewMode !== "straight") {
          headingDeg += b.turnAngleDeg;
        }
      });
    }

    const boxW = Math.max(120, maxX - minX + 120);
    const boxH = Math.max(120, maxY - minY + 120);

    const containerW = planContainerRef.current?.clientWidth || 960;
    const containerH = planContainerRef.current?.clientHeight || (isPlanFullScreen ? 750 : planExpanded ? 600 : 380);

    const scaleX = (containerW - 80) / boxW;
    const scaleY = (containerH - 80) / boxH;
    const fitScale = Math.min(2.5, Math.max(0.04, Math.min(scaleX, scaleY)));

    const centerX = (minX + maxX) / 2;
    const centerY = (minY + maxY) / 2;

    const targetPanX = containerW / 2 - centerX * fitScale;
    const targetPanY = containerH / 2 - centerY * fitScale;

    setPlanZoom(Number(fitScale.toFixed(2)));
    setPlanPan({ x: Math.round(targetPanX), y: Math.round(targetPanY) });
  }, [generatedBays, sides, planViewMode, planExpanded, isPlanFullScreen]);

  // Auto-fit Stepped Elevation Profile dynamically so entire sloped profile is 100% visible on both X & Y
  const handleFitElevView = useCallback(() => {
    const containerW = elevContainerRef.current?.clientWidth || 960;
    const containerH = elevContainerRef.current?.clientHeight || (isElevFullScreen ? 750 : 480);

    const displayedBays: GeneratedBay[] = (() => {
      if (elevViewMode === "single-bay") {
        const activeBay = generatedBays[selectedBayIdx] || generatedBays[0];
        return activeBay ? [activeBay] : [];
      }
      if (elevViewMode === "by-side") {
        const currentSide = sides[selectedSideIdx] || sides[0];
        if (!currentSide) return generatedBays;
        const sideBays = generatedBays.filter(b => b.sideId === currentSide.id);
        return sideBays.length > 0 ? sideBays : generatedBays;
      }
      return generatedBays;
    })();

    if (displayedBays.length === 0) return;

    // Calculate content bounds across all displayed bays including slope height variation
    let curX = 60;
    let minX = 60;
    let maxX = 60;
    let minY = Infinity;
    let maxY = -Infinity;

    displayedBays.forEach(b => {
      const bayW = elevViewMode === "single-bay" ? Math.max(260, b.lengthM * 34) : Math.max(160, b.lengthM * 24);
      const groundY = 195 - Math.round(b.groundDeltaMm / 10);
      const wallTopY = groundY - 175; // Top of wall panels, coping, and step tags
      const padBottomY = groundY + 120; // Bottom of socket pad and RL labels

      minX = Math.min(minX, curX);
      maxX = Math.max(maxX, curX + bayW);
      minY = Math.min(minY, wallTopY);
      maxY = Math.max(maxY, padBottomY);

      curX += bayW;
    });

    const contentW = Math.max(120, maxX - minX);
    const contentH = Math.max(120, maxY - minY);

    const padX = elevViewMode === "single-bay" ? 100 : 70;
    const padY = 60;

    const scaleX = (containerW - padX) / contentW;
    const scaleY = (containerH - padY) / contentH;

    const maxAllowedScale = elevViewMode === "single-bay" ? 1.35 : 1.2;
    const minAllowedScale = elevViewMode === "all-sides" ? 0.12 : 0.25;
    const fitScale = Math.min(maxAllowedScale, Math.max(minAllowedScale, Math.min(scaleX, scaleY)));

    const centerX = (minX + maxX) / 2;
    const centerY = (minY + maxY) / 2;

    const targetPanX = Math.round(containerW / 2 - centerX * fitScale);
    const targetPanY = Math.round(containerH / 2 - centerY * fitScale);

    setElevZoom(Number(fitScale.toFixed(2)));
    setElevPan({ x: targetPanX, y: targetPanY });
  }, [elevViewMode, selectedSideIdx, selectedBayIdx, sides, generatedBays, isElevFullScreen]);

  useEffect(() => {
    if (step === "plan") {
      const timer = setTimeout(() => {
        handleFitPlanView();
      }, 60);
      return () => clearTimeout(timer);
    }
  }, [step, planViewMode, planExpanded, isPlanFullScreen, handleFitPlanView]);

  useEffect(() => {
    if (step === "elevation") {
      const timer = setTimeout(() => {
        handleFitElevView();
      }, 50);
      return () => clearTimeout(timer);
    }
  }, [step, elevViewMode, selectedSideIdx, selectedBayIdx, isElevFullScreen, handleFitElevView]);

  // Synchronize compiled bays into inputs.baysConfig (or piecesConfig)
  const syncToConfigurator = useCallback(
    (baysList: GeneratedBay[]) => {
      if (baysList.length === 0) return;

      if (isWall) {
        let existingBays: BaySpec[] = [];
        try {
          if (inputsRef.current.baysConfig) {
            const parsed = JSON.parse(String(inputsRef.current.baysConfig));
            if (Array.isArray(parsed) && parsed.length > 0) existingBays = parsed;
          }
        } catch {}

        const compiledBays = compileBaySpecsFromGeneratedBays(baysList, existingBays);
        const totalLengthMm = compiledBays.reduce((sum, b) => sum + b.length, 0);
        const newBaysConfig = JSON.stringify(compiledBays);
        if (lastSyncedBaysConfig.current !== newBaysConfig) {
          lastSyncedBaysConfig.current = newBaysConfig;
          onChange({
            ...inputsRef.current,
            length: totalLengthMm > 0 ? totalLengthMm : (sides[0]?.lengthM ? Math.round(sides[0].lengthM * 1000) : 0),
            spacing: compiledBays[0]?.length || 7000,
            baysConfig: newBaysConfig,
            sidesConfig: JSON.stringify(sides),
            surveyPointsConfig: JSON.stringify(surveyPoints),
          });
        }
      } else {
        // Drain
        const curW = Number(inputsRef.current.width) || 600;
        const curD = Number(inputsRef.current.depth || inputsRef.current.height) || 600;
        const curWallT = Number(inputsRef.current.wallT) || 75;
        const curBaseT = Number(inputsRef.current.baseT) || 100;
        const curCoverT = Number(inputsRef.current.coverT) || 75;
        const curHasCover = String(inputsRef.current.cover) !== "No" && String(inputsRef.current.finish) !== "None";

        const compiledBays = compileBaySpecsFromGeneratedBays(baysList);
        const drainPieces: DrainPiece[] = baysList.map((b, idx) => ({
          id: `dp-${idx + 1}`,
          mark: `UD-${String(idx + 1).padStart(2, "0")}${b.isCustom ? " (Custom)" : ""}`,
          type: b.isCustom ? "custom" : "standard",
          length: b.lengthMm,
          width: curW,
          depth: curD,
          wallT: curWallT,
          baseT: curBaseT,
          hasCover: curHasCover,
          coverT: curCoverT,
          turnAngleDeg: b.turnAngleDeg || 0,
          angle: b.turnAngleDeg || 0,
          sideIdx: sides.findIndex(s => s.id === b.sideId) >= 0 ? sides.findIndex(s => s.id === b.sideId) : 0,
          sideName: b.sideName,
          startChainageM: b.startChainageM,
          endChainageM: b.endChainageM,
        }));

        const totalRunMm = drainPieces.reduce((sum, p) => sum + (p.length || 2000), 0);
        const newPiecesConfig = JSON.stringify(drainPieces);
        const newBaysConfig = JSON.stringify(compiledBays);

        if (lastSyncedPiecesConfig.current !== newPiecesConfig) {
          lastSyncedPiecesConfig.current = newPiecesConfig;
          onChange({
            ...inputsRef.current,
            length: totalRunMm,
            run: totalRunMm,
            spacing: drainPieces[0]?.length || 1500,
            unitLength: drainPieces[0]?.length || 1500,
            baysConfig: newBaysConfig,
            piecesConfig: newPiecesConfig,
            sidesConfig: JSON.stringify(sides),
            surveyPointsConfig: JSON.stringify(surveyPoints),
          });
        }
      }
    },
    [isWall, onChange, sides, surveyPoints]
  );

  useEffect(() => {
    syncToConfigurator(generatedBays);
  }, [generatedBays, syncToConfigurator]);

  // Statistics
  const totalBoundaryM = useMemo(
    () => sides.reduce((sum, s) => sum + s.lengthM, 0),
    [sides]
  );
  const totalStandardBays = useMemo(
    () => generatedBays.filter(b => !b.isCustom).length,
    [generatedBays]
  );
  const totalCustomBays = useMemo(
    () => generatedBays.filter(b => b.isCustom).length,
    [generatedBays]
  );

  // Initialize with initialEnquiryId or inputs.enquiryId if present
  useEffect(() => {
    const targetEnqId = initialEnquiryId || (inputs["enquiryId"] ? String(inputs["enquiryId"]) : "");
    if (targetEnqId && targetEnqId !== selectedEnquiryId) {
      setSelectedEnquiryId(targetEnqId);
      getEnquiryTopographySurvey(targetEnqId).then(existing => {
        if (existing) {
          if (existing.sides && existing.sides.length > 0 && sides.length === 0) {
            setSides(existing.sides);
          }
          if (existing.survey_points && existing.survey_points.length > 0 && surveyPoints.length === 0) {
            setSurveyPoints(existing.survey_points);
          }
          setHasSavedSurveyForCurrent(true);
          setLastSavedTimestamp(
            existing.updated_at
              ? new Date(existing.updated_at).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })
              : "Loaded"
          );
          toast.info(`Loaded existing topography survey for enquiry ${existing.enquiry_no || targetEnqId}`);
        }
      }).catch(() => {});
    }
  }, [initialEnquiryId, inputs["enquiryId"]]);

  const activeBay = generatedBays[selectedBayIdx] || generatedBays[0];

  const activeBaySpec = useMemo<BaySpec | null>(() => {
    try {
      if (inputs["baysConfig"]) {
        const parsed = JSON.parse(String(inputs["baysConfig"]));
        if (Array.isArray(parsed) && parsed[selectedBayIdx]) {
          return parsed[selectedBayIdx] as BaySpec;
        }
      }
    } catch {}
    return null;
  }, [inputs["baysConfig"], selectedBayIdx]);

  const allConfigBays = useMemo<BaySpec[]>(() => {
    try {
      if (inputs["baysConfig"]) {
        const parsed = JSON.parse(String(inputs["baysConfig"]));
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed as BaySpec[];
        }
      }
    } catch {}
    return [];
  }, [inputs["baysConfig"]]);

  const activeBayPieces = useMemo<PanelPiece[]>(() => {
    if (!activeBay) return [];
    const baySpec = allConfigBays[activeBay.bayNum - 1];
    if (baySpec?.pieces && baySpec.pieces.length > 0) {
      return baySpec.pieces;
    }
    if (baySpec) {
      return getBayPieces(baySpec, defaultHeightMm);
    }
    return [
      ...(activeBay.groundDeltaMm <= -250
        ? [
            {
              id: `p-${activeBay.bayNum}-ret`,
              type: "hcs_retaining" as const,
              name: "HCS Retaining Panel (HCRW)",
              width: activeBay.lengthMm,
              height: 1200,
              thickness: 150,
              grade: "M40",
              isRetaining: true,
            },
          ]
        : []),
      {
        id: `p-${activeBay.bayNum}-wall-1`,
        type: (activeBay.isCustom ? "custom_slab" : "hcs_wall") as any,
        name: activeBay.isCustom
          ? `Custom Precast Panel (${activeBay.lengthM.toFixed(1)}m)`
          : "HCS 7m Panel Course 1",
        width: activeBay.lengthMm,
        height: 1200,
        thickness: 120,
        grade: "M40",
        isRetaining: false,
      },
      {
        id: `p-${activeBay.bayNum}-wall-2`,
        type: (activeBay.isCustom ? "custom_slab" : "hcs_wall") as any,
        name: activeBay.isCustom
          ? `Custom Precast Panel (${activeBay.lengthM.toFixed(1)}m)`
          : "HCS 7m Panel Course 2",
        width: activeBay.lengthMm,
        height: 1200,
        thickness: 120,
        grade: "M40",
        isRetaining: false,
      },
      {
        id: `p-${activeBay.bayNum}-coping`,
        type: "coping_beam" as const,
        name: "Precast Coping Cap Beam",
        width: activeBay.lengthMm,
        height: 150,
        thickness: 300,
        grade: "M30",
        isRetaining: false,
      },
    ];
  }, [activeBay, allConfigBays, defaultHeightMm]);

  const handleAddCoursePiece = (bayNum: number, type: "hcs_retaining" | "hcs_wall") => {
    if (!onChange || !inputs) return;
    try {
      const bayIndex = bayNum - 1;
      let existingBays: BaySpec[] = [];
      if (inputs["baysConfig"]) {
        const parsed = JSON.parse(String(inputs["baysConfig"]));
        if (Array.isArray(parsed) && parsed.length > 0) existingBays = [...parsed];
      }
      if (existingBays.length === 0) {
        existingBays = compileBaySpecsFromGeneratedBays(generatedBays);
      }

      const curBay = existingBays[bayIndex] || {
        id: `bay-${bayNum}`,
        length: generatedBays[bayIndex]?.lengthMm || 6820,
        angle: 0,
        groundDelta: generatedBays[bayIndex]?.groundDeltaMm || 0,
        isGate: false,
        hasRetaining: false,
        wallTiers: 2,
        panelType: "hcs" as const,
        hasCoping: true,
        pieces: [],
      };

      const existingPieces: PanelPiece[] =
        curBay.pieces && curBay.pieces.length > 0
          ? [...curBay.pieces]
          : getBayPieces(curBay, defaultHeightMm);

      const bayW = curBay.length || generatedBays[bayIndex]?.lengthMm || 6820;
      const nextPieceId = `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

      let newPiece: PanelPiece;
      if (type === "hcs_retaining") {
        newPiece = {
          id: nextPieceId,
          type: "hcs_retaining",
          name: "HCS Retaining Panel (HCRW)",
          width: bayW,
          height: 1200,
          thickness: 150,
          grade: "M40",
          isRetaining: true,
        };
        // Place retaining wall at the bottom of the stack (before regular wall panels)
        const firstNonRetainingIdx = existingPieces.findIndex(p => !p.isRetaining);
        if (firstNonRetainingIdx >= 0) {
          existingPieces.splice(firstNonRetainingIdx, 0, newPiece);
        } else {
          existingPieces.unshift(newPiece);
        }
      } else {
        const wallTiersCount = existingPieces.filter(p => !p.isRetaining && p.type !== "coping_beam").length;
        newPiece = {
          id: nextPieceId,
          type: "hcs_wall",
          name: `HCS Wall Panel Tier ${wallTiersCount + 1}`,
          width: bayW,
          height: 1200,
          thickness: 120,
          grade: "M40",
          isRetaining: false,
        };
        // If coping beam exists at the end, insert right before coping beam
        const copingIdx = existingPieces.findIndex(
          p => p.type === "coping_beam" || p.name.toLowerCase().includes("coping")
        );
        if (copingIdx >= 0) {
          existingPieces.splice(copingIdx, 0, newPiece);
        } else {
          existingPieces.push(newPiece);
        }
      }

      const updatedBay: BaySpec = {
        ...curBay,
        hasRetaining: existingPieces.some(p => p.isRetaining),
        wallTiers: existingPieces.filter(p => !p.isRetaining && p.type !== "coping_beam").length,
        hasCoping: existingPieces.some(p => p.type === "coping_beam"),
        pieces: existingPieces,
      };

      const updatedBays = [...existingBays];
      updatedBays[bayIndex] = updatedBay;

      const totalLengthMm = updatedBays.reduce((sum: number, b: any) => sum + (Number(b.length) || 6820), 0);
      const nextBaysJson = JSON.stringify(updatedBays);
      lastSyncedBaysConfig.current = nextBaysJson;

      const nextInputs: Inputs = {
        ...inputs,
        baysConfig: nextBaysJson,
        length: totalLengthMm > 0 ? totalLengthMm : Number(inputs.length) || 0,
      };

      onChange(nextInputs);
      toast.success(`Added ${newPiece.name} to Bay #${bayNum}! Auto-synchronized with 3D Model, Stepped Elevation, BBS & BOQ.`);
    } catch (e: any) {
      toast.error(`Failed to add course piece: ${e?.message || "Error"}`);
    }
  };

  const handleDeleteCoursePiece = (bayNum: number, targetIdx: number) => {
    if (!onChange || !inputs) return;
    try {
      const bayIndex = bayNum - 1;
      let existingBays: BaySpec[] = [];
      if (inputs["baysConfig"]) {
        const parsed = JSON.parse(String(inputs["baysConfig"]));
        if (Array.isArray(parsed) && parsed.length > 0) existingBays = [...parsed];
      }
      if (existingBays.length === 0) {
        existingBays = compileBaySpecsFromGeneratedBays(generatedBays);
      }

      const curBay = existingBays[bayIndex];
      if (!curBay) return;

      const existingPieces: PanelPiece[] =
        curBay.pieces && curBay.pieces.length > 0
          ? [...curBay.pieces]
          : getBayPieces(curBay, defaultHeightMm);

      if (targetIdx < 0 || targetIdx >= existingPieces.length) return;
      const removed = existingPieces.splice(targetIdx, 1)[0];

      const updatedBay: BaySpec = {
        ...curBay,
        hasRetaining: existingPieces.some(p => p.isRetaining),
        wallTiers: existingPieces.filter(p => !p.isRetaining && p.type !== "coping_beam").length,
        hasCoping: existingPieces.some(p => p.type === "coping_beam"),
        pieces: existingPieces,
      };

      const updatedBays = [...existingBays];
      updatedBays[bayIndex] = updatedBay;

      const totalLengthMm = updatedBays.reduce((sum: number, b: any) => sum + (Number(b.length) || 6820), 0);
      const nextBaysJson = JSON.stringify(updatedBays);
      lastSyncedBaysConfig.current = nextBaysJson;

      const nextInputs: Inputs = {
        ...inputs,
        baysConfig: nextBaysJson,
        length: totalLengthMm > 0 ? totalLengthMm : Number(inputs.length) || 0,
      };

      onChange(nextInputs);
      toast.success(`Removed ${removed?.name || "piece"} from Bay #${bayNum}! Auto-synchronized.`);
    } catch (e: any) {
      toast.error(`Failed to remove piece: ${e?.message || "Error"}`);
    }
  };

  // Engineering Material Workout (Exact Concrete m³, Rebar Steel kg, Tonnage, Element counts)
  const materialWorkout = useMemo<MaterialWorkout>(() => {
    return computeCompoundWallWorkout(sides, generatedBays, Number(inputs["height"]) || 2400);
  }, [sides, generatedBays, inputs]);

  // Selected Enquiry metadata
  const selectedEnquiry = useMemo(() => {
    return enquiries.find(e => e.id === selectedEnquiryId);
  }, [enquiries, selectedEnquiryId]);

  const handleSaveEnquirySurvey = async () => {
    let activeEnqId = selectedEnquiryId === "__custom__" ? customEnquiryNo.trim() : selectedEnquiryId;
    if (!activeEnqId) {
      activeEnqId = enquiries[0]?.id || `ENQ-AUTO-${Date.now().toString().slice(-4)}`;
      setSelectedEnquiryId(activeEnqId);
    }

    const matchedEnq = enquiries.find(e => e.id === activeEnqId);
    const enqNo = matchedEnq ? matchedEnq.enquiry_no : customEnquiryNo.trim() || activeEnqId;
    const clientName = matchedEnq ? matchedEnq.customer_name : "Direct Client";

    setIsSavingSurvey(true);
    try {
      const res = await saveEnquiryTopographySurvey({
        enquiry_id: activeEnqId,
        enquiry_no: enqNo,
        customer_name: clientName,
        project_name: matchedEnq?.project_name || "Compound Wall Run",
        product_type: "Compound Wall",
        sides,
        generated_bays: generatedBays,
        total_length_m: totalBoundaryM,
        standard_slab_m: sides[0]?.standardSlabM || 7.0,
        total_bays: generatedBays.length,
        notes: `${sides.length} sides, ${totalStandardBays} standard bays, ${totalCustomBays} custom bays`,
        material_workout: materialWorkout,
        survey_points: surveyPoints,
      });

      if (res.success) {
        toast.success(res.message);
        setLastSavedTimestamp(new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }));
        setHasSavedSurveyForCurrent(true);
        onChange({
          ...inputsRef.current,
          enquiryId: activeEnqId,
          sidesConfig: JSON.stringify(sides),
          surveyPointsConfig: JSON.stringify(surveyPoints),
          baysConfig: JSON.stringify(generatedBays),
        });
        const updated = await listAllEnquirySurveys();
        setSavedSurveysList(updated);
      } else {
        toast.error("Failed to save survey.");
      }
    } catch (err: any) {
      toast.error(`Error saving survey: ${err?.message || "Unknown error"}`);
    } finally {
      setIsSavingSurvey(false);
    }
  };

  const handleGenerateQuotation = async () => {
    let activeEnqId = selectedEnquiryId === "__custom__" ? customEnquiryNo.trim() : selectedEnquiryId;
    if (!activeEnqId) {
      if (enquiries.length > 0) {
        activeEnqId = enquiries[0].id;
        setSelectedEnquiryId(activeEnqId);
      } else {
        activeEnqId = `ENQ-AUTO-${Date.now().toString().slice(-4)}`;
        setSelectedEnquiryId(activeEnqId);
      }
    }

    const matchedEnq = enquiries.find(e => e.id === activeEnqId);
    const enqNo = matchedEnq ? matchedEnq.enquiry_no : customEnquiryNo.trim() || activeEnqId;
    const clientName = matchedEnq ? matchedEnq.customer_name : "Direct Client";

    setIsSavingSurvey(true);
    try {
      await saveEnquiryTopographySurvey({
        enquiry_id: activeEnqId,
        enquiry_no: enqNo,
        customer_name: clientName,
        project_name: matchedEnq?.project_name || "Compound Wall Run",
        product_type: "Compound Wall",
        sides,
        generated_bays: generatedBays,
        total_length_m: totalBoundaryM,
        standard_slab_m: sides[0]?.standardSlabM || 7.0,
        total_bays: generatedBays.length,
        notes: `${sides.length} sides, ${totalStandardBays} standard bays, ${totalCustomBays} custom bays`,
        material_workout: materialWorkout,
        survey_points: surveyPoints,
      });

      // Ensure Enquiry exists in CRM Database & Local Storage
      await ensureSalesEnquiryExists({
        id: activeEnqId,
        enquiry_no: enqNo,
        customer_name: clientName,
        project_name: matchedEnq?.project_name || "Compound Wall Run",
        product_type: "Compound Wall",
        notes: `Configured Topography Run: ${totalBoundaryM}m, ${generatedBays.length} bays`,
      });

      toast.success("Topography survey & engineering workout saved! Redirecting to Sales Quotation generator...");
      setTimeout(() => {
        window.location.href = `/sales/quotes?enquiry_id=${encodeURIComponent(activeEnqId)}&from_configurator=true`;
      }, 350);
    } catch (err: any) {
      toast.error(`Error saving survey: ${err?.message || "Unknown error"}`);
    } finally {
      setIsSavingSurvey(false);
    }
  };

  const handleSelectEnquiry = async (enqId: string) => {
    setSelectedEnquiryId(enqId);
    if (enqId && enqId !== "__custom__") {
      try {
        const existing = await getEnquiryTopographySurvey(enqId);
        if (existing) {
          if (existing.sides && existing.sides.length > 0) setSides(existing.sides);
          if (existing.survey_points && existing.survey_points.length > 0) setSurveyPoints(existing.survey_points);
          setHasSavedSurveyForCurrent(true);
          setLastSavedTimestamp(
            existing.updated_at
              ? new Date(existing.updated_at).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })
              : "Loaded"
          );
          onChange({
            ...inputsRef.current,
            enquiryId: enqId,
            sidesConfig: JSON.stringify(existing.sides || []),
            surveyPointsConfig: JSON.stringify(existing.survey_points || []),
          });
          toast.info(`Loaded saved topography survey for ${existing.enquiry_no || enqId}`);
        } else {
          onChange({ ...inputsRef.current, enquiryId: enqId });
          setHasSavedSurveyForCurrent(false);
          setLastSavedTimestamp(null);
        }
      } catch (err) {
        onChange({ ...inputsRef.current, enquiryId: enqId });
        console.debug("Failed loading existing survey for enquiry:", err);
      }
    }
  };

  const openManualEditorForSide = (side: BoundarySideSpec) => {
    const numStd = Math.floor(side.lengthM / side.standardSlabM);
    const remainder = Number((side.lengthM - numStd * side.standardSlabM).toFixed(2));
    const totalBays = numStd + (remainder > 0.05 ? 1 : 0);

    setManualModalSideId(side.id);
    setManualDraftTargetBay(side.manualBayIndex || totalBays);

    if (side.customBayLengths && side.customBayLengths.length > 0) {
      setManualDraftLengths([...side.customBayLengths]);
      setManualEditorTab("lengths");
    } else {
      const initial: number[] = [];
      const target = side.manualBayIndex || totalBays;
      for (let i = 1; i <= totalBays; i++) {
        if (i === target && remainder > 0.05) {
          initial.push(remainder);
        } else {
          initial.push(side.standardSlabM);
        }
      }
      setManualDraftLengths(initial);
      setManualEditorTab("position");
    }
  };

  const handleApplyManualEditor = () => {
    if (!manualModalSideId) return;

    const next = sides.map(s => {
      if (s.id !== manualModalSideId) return s;

        if (manualEditorTab === "position") {
          return {
            ...s,
            customPlacement: "manual" as const,
            manualBayIndex: manualDraftTargetBay,
            customBayLengths: undefined,
          };
        } else {
          const totalDraft = manualDraftLengths.reduce((a, b) => a + b, 0);
          return {
            ...s,
            lengthM: Number(totalDraft.toFixed(2)),
            customPlacement: "manual" as const,
            customBayLengths: [...manualDraftLengths],
          };
        }
    });
    updateSidesAtomic(next);

    toast.success("Manual bay positions updated!");
    setManualModalSideId(null);
  };

  const manualModalSide = useMemo(() => {
    return sides.find(s => s.id === manualModalSideId) || null;
  }, [sides, manualModalSideId]);

  return (
    <div className="space-y-2.5 font-sans text-foreground">
      {/* ========================================================================= */}
      {/* STEP 1: SURVEY & TOPOGRAPHY INPUT (INDUSTRY PRECAST STANDARD) */}
      {/* ========================================================================= */}
      {step === "survey" && (
        <div className="rounded-xl border border-border bg-card p-3 shadow-xs space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-border pb-2">
            <div>
              <h3 className="text-sm font-bold text-foreground flex items-center gap-1.5">
                <MapPin className="size-4 text-primary" /> 1. Topography, Chainage & Boundary Survey Levels
              </h3>
            </div>
            
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                <Database className="size-3.5 text-primary" />
                <span>Customer Enquiry:</span>
              </div>
              <select
                aria-label="Select Enquiry"
                value={selectedEnquiryId}
                onChange={e => handleSelectEnquiry(e.target.value)}
                className="h-7 rounded-md border border-input bg-background px-2 font-mono text-xs font-semibold cursor-pointer max-w-[280px]"
              >
                <option value="">🔗 (Optional) Link Customer Enquiry…</option>
                {enquiries.length > 0 ? (
                  enquiries.map(enq => (
                    <option key={enq.id} value={enq.id}>
                      {enq.enquiry_no} — {enq.customer_name}
                    </option>
                  ))
                ) : (
                  <option value="" disabled>
                    No customer enquiries in CRM
                  </option>
                )}
                <option value="__custom__">➕ Enter Custom Enquiry No…</option>
              </select>

              {selectedEnquiryId === "__custom__" && (
                <Input
                  placeholder="e.g. ENQ-2026-999"
                  value={customEnquiryNo}
                  onChange={e => setCustomEnquiryNo(e.target.value)}
                  className="h-7 w-32 font-mono text-xs"
                />
              )}

              {hasSavedSurveyForCurrent && (
                <span className="rounded bg-emerald-500/10 border border-emerald-500/30 text-emerald-600 px-1.5 py-0.5 font-mono text-[10px] font-semibold flex items-center gap-1">
                  <CheckCircle2 className="size-3" /> Saved in DB
                </span>
              )}
              {lastSavedTimestamp && (
                <span className="text-[10px] text-muted-foreground font-mono">
                  {lastSavedTimestamp}
                </span>
              )}
              
              <Button
                size="sm"
                variant="outline"
                onClick={handleSaveEnquirySurvey}
                disabled={isSavingSurvey || (!selectedEnquiryId && !customEnquiryNo.trim())}
                className="h-7 gap-1 px-2.5 text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {isSavingSurvey ? (
                  <RefreshCw className="size-3 animate-spin" />
                ) : (
                  <Save className="size-3 text-primary" />
                )}
                Save to DB
              </Button>
            </div>
          </div>

          {/* Survey File Import Drop Zone */}
          <div className="rounded-xl border border-border bg-card p-2 px-3 shadow-2xs">
            <div
              onDragOver={e => {
                e.preventDefault();
                setIsSurveyFileDragging(true);
              }}
              onDragLeave={() => setIsSurveyFileDragging(false)}
              onDrop={e => {
                e.preventDefault();
                setIsSurveyFileDragging(false);
                const file = e.dataTransfer.files[0];
                if (file) handleSurveyFileUpload(file);
              }}
              onClick={() => surveyFileInputRef.current?.click()}
              className={cn(
                "w-full flex items-center justify-between gap-3 rounded-lg border-2 border-dashed p-1.5 px-3 transition-all cursor-pointer",
                isSurveyFileDragging
                  ? "border-primary bg-primary/10 scale-[1.002]"
                  : "border-primary/30 bg-primary/[0.02] hover:border-primary/60 hover:bg-primary/[0.04]"
              )}
            >
              <input
                ref={surveyFileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                className="hidden"
                onChange={e => {
                  const file = e.target.files?.[0];
                  if (file) handleSurveyFileUpload(file);
                  e.target.value = "";
                }}
              />

              <div className="flex items-center gap-2.5 min-w-0">
                <div className="grid size-7 place-items-center rounded-md bg-primary/10 text-primary shrink-0">
                  {isParsingSurveyFile ? (
                    <RefreshCw className="size-3.5 animate-spin" />
                  ) : (
                    <Upload className="size-3.5" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-xs text-foreground truncate">
                      {isDrain ? "Drop Drain Surveyor Level File (.xlsx / .csv)" : "Drop Surveyor Topography File (.xlsx / .csv)"}
                    </span>
                    <span className="rounded bg-primary/15 px-1.5 py-0.2 text-[9.5px] font-mono font-bold text-primary shrink-0">
                      Auto 2D/3D
                    </span>
                  </div>
                  <p className="text-[10px] text-muted-foreground truncate">
                    {isDrain
                      ? "Columns: Point No, Chainage, FGL, Inverted Level, Easting, Northing"
                      : "Columns: PointNo, Chainage, Easting, Northing, RL, Wall Bearing"}
                  </p>
                </div>
              </div>

              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={e => {
                  e.stopPropagation();
                  surveyFileInputRef.current?.click();
                }}
                className="h-6.5 text-[11px] font-semibold gap-1 shrink-0 bg-background hover:bg-accent cursor-pointer"
              >
                <FileSpreadsheet className="size-3 text-primary" /> Browse File
              </Button>
            </div>
          </div>



          {surveyPoints.length === 0 ? (
            <div className="p-8 text-center bg-card rounded-lg border border-border mt-2">
              <div className="flex flex-col items-center justify-center gap-2">
                <div className="grid size-10 place-items-center rounded-full bg-primary/10 text-primary">
                  <MapPin className="size-5" />
                </div>
                <p className="font-bold text-sm text-foreground">Workspace is Clean (0 Points / 0.0m Run)</p>
                <p className="text-xs text-muted-foreground max-w-md">
                  {isDrain
                    ? "Drop a surveyor Drain Levels Excel (.xlsx / .xls) or CSV file in the upload zone above, or add your first station point manually."
                    : "Drop a surveyor Excel (.xlsx / .xls) or CSV file in the upload zone above, or add your first station peg manually."}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2 mt-2">
                  <Button
                    size="sm"
                    onClick={() => handleAddSurveyPoint()}
                    className="h-7.5 gap-1.5 text-xs font-bold cursor-pointer bg-primary text-primary-foreground shadow-xs"
                  >
                    <Plus className="size-3.5" /> {isDrain ? "+ Add First Survey Point (P-01)" : "+ Add First Survey Peg (P-01)"}
                  </Button>
                  {!isDrain &&
                    INDUSTRY_PRESETS.map((preset, pIdx) => (
                      <Button
                        key={pIdx}
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          updateSidesAtomic(preset.sides);
                          toast.success(`Loaded "${preset.name}" preset!`);
                        }}
                        className="h-7.5 text-xs font-semibold gap-1 cursor-pointer hover:bg-primary/10 hover:border-primary/40"
                      >
                        <span>📍</span> {preset.name.split("(")[0]}
                      </Button>
                    ))}
                </div>
              </div>
            </div>
          ) : (
            <>
          {/* View Mode Switcher and Quick Stats */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-1">
            <div className="flex items-center gap-1 rounded-lg bg-muted/80 p-0.5 border border-border">
              <button
                type="button"
                onClick={() => setSurveyViewMode("points")}
                className={cn(
                  "flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-bold transition-all cursor-pointer",
                  surveyViewMode === "points"
                    ? "bg-background text-foreground shadow-2xs font-bold text-primary"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <MapPin className="size-3.5 text-primary" /> {isDrain ? `1. Drain Survey Levels Grid (${surveyPoints.length} Points · Editable)` : `1. Surveyor Points Grid (${surveyPoints.length} Pegs · Editable)`}
              </button>
              {!isDrain && (
                <button
                  type="button"
                  onClick={() => setSurveyViewMode("sides")}
                  className={cn(
                    "flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-bold transition-all cursor-pointer",
                    surveyViewMode === "sides"
                      ? "bg-background text-foreground shadow-2xs font-bold text-primary"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  <Layers className="size-3.5 text-primary" /> 2. Boundary Sides & 7m Bay Split ({sides.length} Runs)
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {surveyPoints.length > 0 && (
                <>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      if (surveyPoints.length >= 2) {
                        const analyzed = analyzeSurveyPoints(surveyPoints);
                        syncSurveyAndSidesAtomic(analyzed.points, analyzed.sides);
                        toast.success(`Boundary geometry healed and re-aligned from ${surveyPoints.length} survey coordinates!`);
                      }
                    }}
                    title="Recalculate boundary sides, lengths, and corner turn angles directly from surveyor coordinates"
                    className="h-7 text-xs font-semibold gap-1 text-primary hover:bg-primary/10 border-primary/40 cursor-pointer"
                  >
                    <Compass className="size-3.5 text-primary" /> Re-align from Survey
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={handleClearAllSurveyPoints}
                    className="h-7 text-xs font-semibold gap-1 text-danger hover:bg-danger/10 border-danger/30 cursor-pointer"
                  >
                    <Trash2 className="size-3" /> Clear All (0m)
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={handleExportSurveyExcel}
                    className="h-7 text-xs font-semibold gap-1 cursor-pointer"
                  >
                    <FileSpreadsheet className="size-3.5 text-emerald-600" /> Export Excel
                  </Button>
                </>
              )}
            </div>
          </div>

          {/* Conditional View: Editable Survey Points Grid vs Boundary Sides Table */}
          {surveyViewMode === "points" ? (
            <div className="space-y-2">
              <div className="overflow-x-auto rounded-lg border border-border bg-background">
                <table className="w-full border-collapse font-mono text-xs">
                  <thead>
                    {isDrain ? (
                      <tr className="border-b border-border bg-muted/50 text-[9.5px] font-sans font-bold uppercase tracking-wider text-muted-foreground text-left">
                        <th className="p-1.5 px-2 w-8">#</th>
                        <th className="p-1.5 px-2">Point No</th>
                        <th className="p-1.5 px-2">Chainage (m)</th>
                        <th className="p-1.5 px-2">FGL (m)</th>
                        <th className="p-1.5 px-2">Inverted Level (m)</th>
                        <th className="p-1.5 px-2">Easting (m)</th>
                        <th className="p-1.5 px-2">Northing (m)</th>
                        <th className="p-1.5 px-2 text-right">Actions</th>
                      </tr>
                    ) : (
                      <tr className="border-b border-border bg-muted/50 text-[9.5px] font-sans font-bold uppercase tracking-wider text-muted-foreground text-left">
                        <th className="p-1.5 px-2 w-8">#</th>
                        <th className="p-1.5 px-2">Point No</th>
                        <th className="p-1.5 px-2">Chainage (m)</th>
                        <th className="p-1.5 px-2">Easting (m)</th>
                        <th className="p-1.5 px-2">Northing (m)</th>
                        <th className="p-1.5 px-2">Ground Level RL (m)</th>
                        <th className="p-1.5 px-2">Wall Bearing (°)</th>
                        <th className="p-1.5 px-2">Span to Next (m)</th>
                        <th className="p-1.5 px-2">Corner Turn (°)</th>
                        <th className="p-1.5 px-2">Ground Step (mm)</th>
                        <th className="p-1.5 px-2">Remarks / Feature</th>
                        <th className="p-1.5 px-2 text-right">Actions</th>
                      </tr>
                    )}
                  </thead>
                  <tbody className="divide-y divide-border">
                    {surveyPoints.map((pt, idx) => {
                      if (isDrain) {
                        const defaultDepthM = (Number(inputs.depth || inputs.height) || 1200) / 1000;
                        const currentIL =
                          pt.invertLevelM !== undefined
                            ? pt.invertLevelM
                            : Number((pt.groundLevelM - defaultDepthM).toFixed(3));
                        return (
                          <tr key={pt.id || idx} className="hover:bg-muted/20 transition-colors">
                            <td className="p-1.5 px-2 text-[10px] text-muted-foreground font-mono">{idx + 1}</td>
                            <td className="p-1.5 px-2">
                              <input
                                type="text"
                                value={pt.pointNo}
                                onChange={e => handleUpdateSurveyPoint(idx, "pointNo", e.target.value)}
                                className="h-6.5 w-20 rounded border border-input bg-background px-1.5 font-mono text-xs font-bold text-foreground"
                              />
                            </td>
                            <td className="p-1.5 px-2">
                              <input
                                type="number"
                                step="0.5"
                                value={pt.chainageM}
                                onChange={e => handleUpdateSurveyPoint(idx, "chainageM", Number(e.target.value) || 0)}
                                className="h-6.5 w-24 rounded border border-input bg-background px-1.5 font-mono text-xs font-bold text-primary"
                              />
                            </td>
                            <td className="p-1.5 px-2">
                              <input
                                type="number"
                                step="0.05"
                                value={pt.groundLevelM}
                                onChange={e => handleUpdateSurveyPoint(idx, "groundLevelM", Number(e.target.value) || 0)}
                                className="h-6.5 w-24 rounded border border-input bg-background px-1.5 font-mono text-xs font-bold text-emerald-600 dark:text-emerald-400"
                              />
                            </td>
                            <td className="p-1.5 px-2">
                              <input
                                type="number"
                                step="0.05"
                                value={currentIL}
                                onChange={e => handleUpdateSurveyPoint(idx, "invertLevelM", Number(e.target.value) || 0)}
                                className="h-6.5 w-28 rounded border border-input bg-background px-1.5 font-mono text-xs font-bold text-sky-600 dark:text-sky-400"
                              />
                            </td>
                            <td className="p-1.5 px-2">
                              <input
                                type="number"
                                step="0.1"
                                value={pt.easting}
                                onChange={e => handleUpdateSurveyPoint(idx, "easting", Number(e.target.value) || 0)}
                                className="h-6.5 w-24 rounded border border-input bg-background px-1.5 font-mono text-xs font-semibold"
                              />
                            </td>
                            <td className="p-1.5 px-2">
                              <input
                                type="number"
                                step="0.1"
                                value={pt.northing}
                                onChange={e => handleUpdateSurveyPoint(idx, "northing", Number(e.target.value) || 0)}
                                className="h-6.5 w-24 rounded border border-input bg-background px-1.5 font-mono text-xs font-semibold"
                              />
                            </td>
                            <td className="p-1.5 px-2 text-right">
                              <div className="flex items-center justify-end gap-1">
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  title="Insert survey point below"
                                  onClick={() => handleAddSurveyPoint(idx)}
                                  className="h-6 w-6 p-0 text-primary hover:bg-primary/10 cursor-pointer"
                                >
                                  <Plus className="size-3" />
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  title="Delete survey point"
                                  onClick={() => handleDeleteSurveyPoint(idx)}
                                  className="h-6 w-6 p-0 text-danger hover:bg-danger/10 cursor-pointer"
                                >
                                  <Trash2 className="size-3" />
                                </Button>
                              </div>
                            </td>
                          </tr>
                        );
                      }
                      const isLast = idx === surveyPoints.length - 1;
                      return (
                        <tr key={pt.id || idx} className="hover:bg-muted/20 transition-colors">
                          <td className="p-1.5 px-2 text-[10px] text-muted-foreground font-mono">{idx + 1}</td>
                          <td className="p-1.5 px-2">
                            <input
                              type="text"
                              value={pt.pointNo}
                              onChange={e => handleUpdateSurveyPoint(idx, "pointNo", e.target.value)}
                              className="h-6.5 w-18 rounded border border-input bg-background px-1.5 font-mono text-xs font-bold text-foreground"
                            />
                          </td>
                          <td className="p-1.5 px-2">
                            <input
                              type="number"
                              step="0.5"
                              value={pt.chainageM}
                              onChange={e => handleUpdateSurveyPoint(idx, "chainageM", Number(e.target.value) || 0)}
                              className="h-6.5 w-20 rounded border border-input bg-background px-1.5 font-mono text-xs font-bold text-primary"
                            />
                          </td>
                          <td className="p-1.5 px-2">
                            <input
                              type="number"
                              step="0.1"
                              value={pt.easting}
                              onChange={e => handleUpdateSurveyPoint(idx, "easting", Number(e.target.value) || 0)}
                              className="h-6.5 w-22 rounded border border-input bg-background px-1.5 font-mono text-xs font-semibold"
                            />
                          </td>
                          <td className="p-1.5 px-2">
                            <input
                              type="number"
                              step="0.1"
                              value={pt.northing}
                              onChange={e => handleUpdateSurveyPoint(idx, "northing", Number(e.target.value) || 0)}
                              className="h-6.5 w-22 rounded border border-input bg-background px-1.5 font-mono text-xs font-semibold"
                            />
                          </td>
                          <td className="p-1.5 px-2">
                            <input
                              type="number"
                              step="0.05"
                              value={pt.groundLevelM}
                              onChange={e => handleUpdateSurveyPoint(idx, "groundLevelM", Number(e.target.value) || 0)}
                              className="h-6.5 w-20 rounded border border-input bg-background px-1.5 font-mono text-xs font-bold text-emerald-600"
                            />
                          </td>
                          <td className="p-1.5 px-2">
                            <input
                              type="number"
                              step="1"
                              value={pt.wallBearingDeg}
                              onChange={e => handleUpdateSurveyPoint(idx, "wallBearingDeg", Number(e.target.value) || 0)}
                              className="h-6.5 w-16 rounded border border-input bg-background px-1.5 font-mono text-xs font-semibold"
                            />
                          </td>
                          <td className="p-1.5 px-2 font-bold">
                            {!isLast && pt.segmentLengthM !== undefined ? (
                              <span className="rounded bg-primary/10 border border-primary/25 px-1.5 py-0.5 text-primary text-xs">
                                {pt.segmentLengthM.toFixed(1)} m
                              </span>
                            ) : (
                              <span className="text-muted-foreground text-[10px]">End Station</span>
                            )}
                          </td>
                          <td className="p-1.5 px-2">
                            {pt.turnAngleDeg && Math.abs(pt.turnAngleDeg) > 5 ? (
                              <span className="rounded bg-purple-500/15 border border-purple-500/30 text-purple-700 px-1.5 py-0.5 text-xs font-bold">
                                {pt.turnAngleDeg > 0 ? "+" : ""}{pt.turnAngleDeg.toFixed(0)}° Turn
                              </span>
                            ) : (
                              <span className="text-muted-foreground text-[10.5px]">Straight (0°)</span>
                            )}
                          </td>
                          <td className="p-1.5 px-2">
                            {pt.groundDeltaMm !== undefined && pt.groundDeltaMm !== 0 ? (
                              <span
                                className={cn(
                                  "rounded px-1.5 py-0.5 text-xs font-bold font-mono border",
                                  pt.groundDeltaMm < 0
                                    ? "bg-rose-500/10 border-rose-500/30 text-rose-600"
                                    : "bg-emerald-500/10 border-emerald-500/30 text-emerald-600"
                                )}
                              >
                                {pt.groundDeltaMm > 0 ? "+" : ""}{pt.groundDeltaMm} mm
                              </span>
                            ) : (
                              <span className="text-muted-foreground text-[10.5px]">Level (0mm)</span>
                            )}
                          </td>
                          <td className="p-1.5 px-2">
                            <input
                              type="text"
                              value={pt.remarks || ""}
                              onChange={e => handleUpdateSurveyPoint(idx, "remarks", e.target.value)}
                              placeholder="e.g. Corner Peg"
                              className="h-6.5 w-32 rounded border border-input bg-transparent px-1.5 font-sans text-xs"
                            />
                          </td>
                          <td className="p-1.5 px-2 text-right">
                            <div className="flex items-center justify-end gap-1">
                              <Button
                                size="sm"
                                variant="ghost"
                                title="Insert survey point below"
                                onClick={() => handleAddSurveyPoint(idx)}
                                className="h-6 w-6 p-0 text-primary hover:bg-primary/10 cursor-pointer"
                              >
                                <Plus className="size-3" />
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                title="Delete survey point"
                                onClick={() => handleDeleteSurveyPoint(idx)}
                                className="h-6 w-6 p-0 text-danger hover:bg-danger/10 cursor-pointer"
                              >
                                <Trash2 className="size-3" />
                              </Button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div className="flex items-center justify-between text-xs text-muted-foreground px-1">
                <span className="flex items-center gap-1.5">
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => handleAddSurveyPoint()}
                  className="h-6 text-[11px] gap-1 cursor-pointer"
                >
                  <Plus className="size-3" /> Add Row
                </Button>
              </div>
            </div>
          ) : (
            /* Table of Boundary Sides with 7m Standard + Custom Remainder Logic */
            <div className="overflow-x-auto rounded-lg border border-border bg-background">
            <table className="w-full border-collapse font-mono text-xs">
              <thead>
                <tr className="border-b border-border bg-muted/50 text-[9.5px] font-sans font-bold uppercase tracking-wider text-muted-foreground text-left">
                  <th className="p-1.5 px-2">Side / Boundary Run</th>
                  <th className="p-1.5 px-2">Total Length (m)</th>
                  <th className="p-1.5 px-2">Std Slab Size (m)</th>
                  <th className="p-1.5 px-2">Std Bays (Count)</th>
                  <th className="p-1.5 px-2">Custom Remainder (m)</th>
                  <th className="p-1.5 px-2">Custom Piece Position</th>
                  <th className="p-1.5 px-2">Ground RL (m)</th>
                  <th className="p-1.5 px-2">Ground Step (mm)</th>
                  <th className="p-1.5 px-2">Corner Turn (°)</th>
                  <th className="p-1.5 px-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {sides.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="p-8 text-center bg-card">
                      <div className="flex flex-col items-center justify-center gap-2">
                        <div className="grid size-10 place-items-center rounded-full bg-primary/10 text-primary">
                          <Layers className="size-5" />
                        </div>
                        <p className="font-bold text-sm text-foreground">No Boundary Sides (0 Runs / 0.0m)</p>
                        <p className="text-xs text-muted-foreground max-w-md">
                          Import a surveyor Excel/CSV file or add a boundary side to configure precast runs.
                        </p>
                        <Button
                                 onClick={() => {
                            const newSide: BoundarySideSpec = {
                              id: `side-${Date.now()}`,
                              name: "Side 1",
                              lengthM: 28.0,
                              standardSlabM: 7.0,
                              customPlacement: "end",
                              startRLM: 100.0,
                              groundDeltaMm: 0,
                              turnAngleDeg: 0,
                              isCorner: false,
                              notes: "Standard 7m run",
                            };
                            updateSidesAtomic([newSide]);
                          }}
                          className="mt-2 h-7.5 gap-1.5 text-xs font-bold cursor-pointer"
                        >
                          <Plus className="size-3.5" /> + Add Boundary Side
                        </Button>
                      </div>
                    </td>
                  </tr>
                ) : (
                  sides.map((side, idx) => {
                    const numStd = Math.floor(side.lengthM / side.standardSlabM);
                    const rem = Number((side.lengthM - numStd * side.standardSlabM).toFixed(2));

                  return (
                    <tr key={side.id} className="hover:bg-muted/20 transition-colors">
                      <td className="p-1.5 px-2 font-bold text-foreground">
                        <input
                          type="text"
                          value={side.name}
                          onChange={e => {
                            const val = e.target.value;
                            updateSidesAtomic(sides.map((s, i) => (i === idx ? { ...s, name: val } : s)));
                          }}
                          className="h-6.5 w-32 rounded border border-input bg-transparent px-1.5 font-mono text-xs font-bold"
                        />
                      </td>

                      {/* Total Length (e.g. 27m) */}
                      <td className="p-1.5 px-2">
                        <input
                          type="number"
                          step="0.5"
                          value={side.lengthM}
                          onChange={e => {
                            const val = Math.max(1, Number(e.target.value) || 1);
                            updateSidesAtomic(sides.map((s, i) => (i === idx ? { ...s, lengthM: val } : s)));
                          }}
                          className="h-6.5 w-18 rounded border border-input bg-background px-1.5 font-mono text-xs font-bold text-primary"
                        />
                      </td>

                      {/* Standard Slab Size (Default 7.0m) */}
                      <td className="p-1.5 px-2">
                        <select
                          value={side.standardSlabM}
                          onChange={e => {
                            const val = Number(e.target.value) || 7.0;
                            updateSidesAtomic(sides.map((s, i) => (i === idx ? { ...s, standardSlabM: val } : s)));
                          }}
                          className="h-6.5 rounded border border-input bg-background px-1.5 font-mono text-xs font-semibold cursor-pointer"
                        >
                          <option value={7.0}>7.0 m (Standard Slab)</option>
                          <option value={6.82}>6.82 m (VME Standard)</option>
                          <option value={5.0}>5.0 m (5m Panel)</option>
                          <option value={3.0}>3.0 m (3m Panel)</option>
                        </select>
                      </td>

                      {/* Standard Bays count */}
                      <td className="p-1.5 px-2 font-bold text-foreground">
                        {numStd} × {side.standardSlabM}m = {(numStd * side.standardSlabM).toFixed(1)}m
                      </td>

                      {/* Custom Remainder Length */}
                      <td className="p-1.5 px-2">
                        {rem > 0 ? (
                          <span className="rounded bg-amber-500/15 border border-amber-500/30 px-1.5 py-0.5 font-bold text-amber-600 text-xs">
                            {rem.toFixed(2)} m (Custom)
                          </span>
                        ) : (
                          <span className="text-muted-foreground font-semibold">Exact 0.0m</span>
                        )}
                      </td>

                      {/* Custom Piece Position Selector with Manual Edit Option */}
                      <td className="p-1.5 px-2">
                        {rem <= 0 ? (
                          <span className="text-muted-foreground font-semibold text-[10.5px]">
                            Exact Std ({numStd}×{side.standardSlabM}m)
                          </span>
                        ) : (
                          <div className="space-y-1 min-w-[220px]">
                            <div className="flex items-center gap-1">
                              <select
                                value={side.customPlacement}
                                onChange={e => {
                                  const val = e.target.value as any;
                                  if (val === "manual") {
                                    updateSidesAtomic(
                                      sides.map((s, i) =>
                                        i === idx
                                          ? {
                                              ...s,
                                              customPlacement: "manual",
                                              manualBayIndex: s.manualBayIndex || numStd + 1,
                                            }
                                          : s
                                      )
                                    );
                                  } else {
                                    updateSidesAtomic(
                                      sides.map((s, i) =>
                                        i === idx
                                          ? { ...s, customPlacement: val, customBayLengths: undefined }
                                          : s
                                      )
                                    );
                                  }
                                }}
                                className="h-6.5 flex-1 rounded border border-input bg-background px-1.5 font-mono text-xs font-semibold cursor-pointer"
                              >
                                <option value="end">
                                  At End ({numStd > 0 ? `${numStd}×${side.standardSlabM}m + ` : ""}{rem.toFixed(1)}m)
                                </option>
                                <option value="start">
                                  At Start ({rem.toFixed(1)}m{numStd > 0 ? ` + ${numStd}×${side.standardSlabM}m` : ""})
                                </option>
                                <option value="middle">
                                  In Middle ({Math.floor(numStd / 2)}×{side.standardSlabM}m + {rem.toFixed(1)}m + …)
                                </option>
                                <option value="split">
                                  Split Evenly ({(rem / 2).toFixed(1)}m + … + {(rem / 2).toFixed(1)}m)
                                </option>
                                <option value="manual">
                                  ✏️ Manual Edit (Bay # / Sequence)…
                                </option>
                              </select>

                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => openManualEditorForSide(side)}
                                title="Open Manual Bay Position & Sequence Editor"
                                className="h-6.5 px-1.5 text-[10px] font-semibold gap-1 border-primary/40 text-primary hover:bg-primary/10 cursor-pointer shrink-0"
                              >
                                <Edit3 className="size-3" /> Edit
                              </Button>
                            </div>

                            {/* Inline Manual Quick Selector */}
                            {side.customPlacement === "manual" && (
                              <div className="flex items-center justify-between gap-1 rounded bg-primary/10 border border-primary/25 px-1.5 py-0.5 text-[10.5px]">
                                {side.customBayLengths && side.customBayLengths.length > 0 ? (
                                  <>
                                    <span className="truncate text-primary font-bold font-mono">
                                      Custom: {side.customBayLengths.map(l => `${l}m`).join("+")}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => openManualEditorForSide(side)}
                                      className="text-[9.5px] text-primary underline hover:opacity-80 cursor-pointer font-sans"
                                    >
                                      Edit
                                    </button>
                                  </>
                                ) : (
                                  <>
                                    <span className="text-muted-foreground font-sans text-[10px]">Position at:</span>
                                    <select
                                      value={side.manualBayIndex || numStd + 1}
                                      onChange={e => {
                                        const bIdx = Number(e.target.value) || 1;
                                        updateSidesAtomic(
                                          sides.map((s, i) =>
                                            i === idx
                                              ? { ...s, manualBayIndex: bIdx, customBayLengths: undefined }
                                              : s
                                          )
                                        );
                                      }}
                                      className="h-5 rounded border border-primary/40 bg-background px-1 text-[10.5px] font-bold text-primary font-mono cursor-pointer"
                                    >
                                      {Array.from({ length: numStd + 1 }).map((_, bI) => (
                                        <option key={bI + 1} value={bI + 1}>
                                          Bay #{bI + 1} ({bI === 0 ? "Start" : bI === numStd ? "End" : `Mid`})
                                        </option>
                                      ))}
                                    </select>
                                    <button
                                      type="button"
                                      onClick={() => openManualEditorForSide(side)}
                                      className="text-[9.5px] text-primary underline hover:opacity-80 cursor-pointer font-sans"
                                    >
                                      Lengths
                                    </button>
                                  </>
                                )}
                              </div>
                            )}
                          </div>
                        )}
                      </td>

                      {/* Start Ground RL */}
                      <td className="p-1.5 px-2">
                        <input
                          type="number"
                          step="0.05"
                          value={side.startRLM}
                          onChange={e => {
                            const val = Number(e.target.value) || 100.0;
                            updateSidesAtomic(sides.map((s, i) => (i === idx ? { ...s, startRLM: val } : s)));
                          }}
                          className="h-6.5 w-18 rounded border border-input bg-background px-1.5 font-mono text-xs font-bold"
                        />
                      </td>

                      {/* Ground Step Delta (mm) */}
                      <td className="p-1.5 px-2">
                        <input
                          type="number"
                          step="50"
                          value={side.groundDeltaMm}
                          onChange={e => {
                            const val = Number(e.target.value) || 0;
                            updateSidesAtomic(sides.map((s, i) => (i === idx ? { ...s, groundDeltaMm: val } : s)));
                          }}
                          className={cn(
                            "h-6.5 w-16 rounded border border-input bg-background px-1.5 font-mono text-xs font-bold",
                            side.groundDeltaMm < 0 ? "text-danger" : side.groundDeltaMm > 0 ? "text-success" : ""
                          )}
                        />
                      </td>

                      {/* Corner Turn Angle */}
                      <td className="p-1.5 px-2">
                        <input
                          type="number"
                          step="1"
                          value={side.turnAngleDeg}
                          onChange={e => {
                            const val = Number(e.target.value) || 0;
                            updateSidesAtomic(
                              sides.map((s, i) =>
                                i === idx ? { ...s, turnAngleDeg: val, isCorner: Math.abs(val) > 25 } : s
                              )
                            );
                          }}
                          className="h-6.5 w-14 rounded border border-input bg-background px-1.5 font-mono text-xs font-bold"
                        />
                      </td>

                      <td className="p-1.5 px-2 text-right">
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            const next = sides.filter((_, i) => i !== idx);
                            if (next.length === 0) {
                              handleClearAllSurveyPoints();
                            } else {
                              updateSidesAtomic(next);
                            }
                          }}
                          className="h-5.5 w-5.5 p-0 text-danger hover:bg-danger/10 cursor-pointer"
                        >
                          <Trash2 className="size-3" />
                        </Button>
                      </td>
                    </tr>
                  );
                }))}
              </tbody>
            </table>
          </div>
        )}

          {/* Generated Station Chainage Pegs Preview */}
          <div className="rounded-lg border border-border bg-muted/20 p-2 space-y-1">
            <span className="text-[11px] font-bold text-foreground flex items-center gap-1.5">
              <Ruler className="size-3 text-primary" /> Auto-Generated Chainage Pegs & Bay Breakdown ({generatedBays.length} Bays):
            </span>
            <div className="flex flex-wrap gap-1 font-mono text-xs">
              {generatedBays.length === 0 ? (
                <span className="text-[11px] text-muted-foreground italic">
                  0 Bays · Drop Excel/CSV file or add survey pegs above to generate chainage stations
                </span>
              ) : (
                generatedBays.map(b => (
                <div
                  key={b.bayNum}
                  onClick={() => setSelectedBayIdx(b.bayNum - 1)}
                  className={cn(
                    "flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] transition-colors cursor-pointer",
                    b.isCustom
                      ? "border-amber-500 bg-amber-500/10 text-amber-700 font-bold"
                      : "border-border bg-card text-foreground"
                  )}
                >
                  <span className="text-[9.5px] text-muted-foreground">Bay {b.bayNum}:</span>
                  <span>{b.lengthM.toFixed(1)}m</span>
                  {b.isCustom && <span className="rounded bg-amber-500 text-white px-1 text-[8.5px]">CUSTOM</span>}
                </div>
              )))}
            </div>
          </div>
          </>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* STEP 2: 2D AUTO-SKETCH PLAN LAYOUT (MATCHING EXACT SCREENSHOT) */}
      {/* ========================================================================= */}
      {step === "plan" && (
        <div className={cn(
          isPlanFullScreen
            ? "fixed inset-0 z-50 bg-[#FBFBF9] p-4 flex flex-col h-screen w-screen overflow-hidden shadow-2xl"
            : "rounded-xl border border-border bg-card p-3 shadow-xs space-y-2"
        )}>
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-bold text-foreground flex items-center gap-1.5">
                <Compass className="size-4 text-primary" /> 2. 2D Auto-Sketched CAD Plan
              </h3>
              {/* View Mode Presets (Turned CAD vs Straight Unrolled vs Top-Down Bounds) */}
              <div className="flex items-center gap-1 rounded-md bg-muted/80 p-0.5 border border-border">
                <button
                  type="button"
                  onClick={() => setPlanViewMode("geometric")}
                  className={cn(
                    "px-2 py-0.5 rounded text-[10px] font-semibold transition-all cursor-pointer",
                    planViewMode === "geometric"
                      ? "bg-background text-foreground shadow-2xs font-bold"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                  title="Angled CAD Plan with geometric corner turns"
                >
                  📐 CAD Plan (Turned)
                </button>
                <button
                  type="button"
                  onClick={() => setPlanViewMode("straight")}
                  className={cn(
                    "px-2 py-0.5 rounded text-[10px] font-semibold transition-all cursor-pointer",
                    planViewMode === "straight"
                      ? "bg-background text-foreground shadow-2xs font-bold"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                  title="Unrolled straight longitudinal plan strip (no vertical dropping)"
                >
                  📏 Straight Strip (Unrolled)
                </button>
                <button
                  type="button"
                  onClick={() => setPlanViewMode("bounds")}
                  className={cn(
                    "px-2 py-0.5 rounded text-[10px] font-semibold transition-all cursor-pointer",
                    planViewMode === "bounds"
                      ? "bg-background text-foreground shadow-2xs font-bold"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                  title="Top-down site perimeter overview with compass"
                >
                  🧭 Top-Down Site Bounds
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <div className="hidden lg:flex items-center gap-2 text-[10.5px] font-mono">
                {isDrain ? (
                  <>
                    <span className="flex items-center gap-1">
                      <span className="size-2.5 bg-[#0284C7] border border-[#0284C7] inline-block" /> Drain Unit ({Number(inputs.width) || 600}×{Number(inputs.depth || inputs.height) || 600})
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="size-2.5 bg-[#334155] border border-[#334155] inline-block" /> Channel Wall ({Number(inputs.wallT) || 75}mm)
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="size-2.5 bg-[#38BDF8]/40 border border-[#0284C7] inline-block" /> Invert Waterway
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="size-2.5 bg-[#94A3B8] border border-[#64748B] inline-block" /> Cover Slab
                    </span>
                  </>
                ) : (
                  <>
                    <span className="flex items-center gap-1">
                      <span className="size-2.5 bg-[#2E3A43] border border-[#2E3A43] inline-block" /> Post (200×200)
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="size-2.5 bg-[#D99A00] border border-[#2E3A43] inline-block" /> Corner (250×250)
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="size-2.5 bg-[#8E979D] border border-[#8E979D] inline-block" /> Std 7m Slab
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="size-2.5 bg-[#D99A00] border border-[#D99A00] inline-block" /> Custom Slab
                    </span>
                  </>
                )}
              </div>
              <div className="flex items-center gap-1 bg-muted/60 rounded-md p-0.5 border border-border">
                {/* Full Screen Toggle Button */}
                <Button
                  size="sm"
                  variant={isPlanFullScreen ? "default" : "outline"}
                  onClick={() => setIsPlanFullScreen(f => !f)}
                  title={isPlanFullScreen ? "Exit Full Screen (Esc)" : "Expand 2D CAD Plan to Full Screen"}
                  className="h-6.5 px-2 text-[10px] font-bold gap-1 cursor-pointer"
                >
                  {isPlanFullScreen ? <Minimize2 className="size-3" /> : <Maximize2 className="size-3" />}
                  {isPlanFullScreen ? "Exit Full Screen" : "Full Screen"}
                </Button>

                {/* Auto-Fit / Zoom Extents Button */}
                <Button
                  size="sm"
                  variant="outline"
                  onClick={handleFitPlanView}
                  title="Fit entire layout to screen (Zoom to Extents)"
                  className="h-6.5 px-2 text-[10px] font-bold gap-1 cursor-pointer bg-primary/10 border-primary/30 text-primary hover:bg-primary/20"
                >
                  <Maximize2 className="size-3" /> Fit Full View
                </Button>

                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setPlanZoom(z => Number(Math.max(0.04, z * 0.8).toFixed(2)))}
                  title="Zoom Out"
                  className="h-6.5 w-6.5 p-0 cursor-pointer"
                >
                  <ZoomOut className="size-3" />
                </Button>
                <span className="font-mono text-[10.5px] font-bold px-1 select-none min-w-[38px] text-center">
                  {Math.round(planZoom * 100)}%
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setPlanZoom(z => Number(Math.min(8.0, z * 1.25).toFixed(2)))}
                  title="Zoom In (Max 800%)"
                  className="h-6.5 w-6.5 p-0 cursor-pointer"
                >
                  <ZoomIn className="size-3" />
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    handleFitPlanView();
                  }}
                  title="Reset View to Center"
                  className="h-6.5 px-1.5 text-[10px] gap-1 cursor-pointer"
                >
                  <RotateCcw className="size-2.5" /> Center
                </Button>

                {/* Expand / Collapse Canvas Height */}
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setPlanExpanded(p => !p)}
                  title={planExpanded ? "Collapse Viewport Height" : "Expand Viewport Height"}
                  className="h-6.5 px-1.5 text-[10px] gap-0.5 cursor-pointer font-medium"
                >
                  {planExpanded ? <ChevronUp className="size-3" /> : <ChevronDown className="size-3" />}
                  {planExpanded ? "Compact" : "Expand"}
                </Button>
              </div>
            </div>
          </div>

          {/* SVG Vector CAD Plan (High Detail, Non-Collapsing, Pan & Zoom) */}
          <div
            ref={planContainerRef}
            className={cn(
              "overflow-hidden border border-[#CBD0C8] rounded-md bg-[#FBFBF9] p-1.5 relative select-none cursor-grab active:cursor-grabbing transition-all duration-200",
              isPlanFullScreen
                ? "flex-1 min-h-0 w-full"
                : planExpanded
                ? "min-h-[580px] h-[calc(100vh-270px)]"
                : "min-h-[380px] h-[400px]"
            )}
            onMouseDown={e => {
              setIsDraggingPlan(true);
              planDragStartRef.current = { x: e.clientX, y: e.clientY };
              planPanStartRef.current = { ...planPan };
            }}
            onMouseMove={e => {
              if (!isDraggingPlan) return;
              const dx = e.clientX - planDragStartRef.current.x;
              const dy = e.clientY - planDragStartRef.current.y;
              setPlanPan({
                x: planPanStartRef.current.x + dx,
                y: planPanStartRef.current.y + dy,
              });
            }}
            onMouseUp={() => setIsDraggingPlan(false)}
            onMouseLeave={() => setIsDraggingPlan(false)}
            onWheel={e => {
              e.preventDefault();
              const factor = e.deltaY < 0 ? 1.15 : 0.87;
              setPlanZoom(z => Number(Math.min(8.0, Math.max(0.04, z * factor)).toFixed(3)));
            }}
          >
            {/* Viewport status overlay */}
            <div className="absolute top-2 left-2 z-10 flex items-center gap-1.5 pointer-events-none">
              <span className="rounded bg-background/90 backdrop-blur-xs border border-border px-2 py-0.5 font-mono text-[9.5px] font-bold text-muted-foreground shadow-2xs flex items-center gap-1">
                <Move className="size-2.5 text-primary" /> Drag to Pan · Scroll to Zoom (Max 800%) · Click Bay to Inspect
              </span>
              {planViewMode === "straight" && (
                <span className="rounded bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 font-mono text-[9.5px] font-bold text-emerald-700">
                  Straight Strip Active (0m → {totalBoundaryM}m)
                </span>
              )}
              {planViewMode === "bounds" && (
                <span className="rounded bg-sky-500/10 border border-sky-500/20 px-2 py-0.5 font-mono text-[9.5px] font-bold text-sky-700">
                  Top-Down Site Bounds ({sides.length} Sides)
                </span>
              )}
            </div>

            {generatedBays.length === 0 && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 p-4 text-center z-20 bg-[#FBFBF9]/95 backdrop-blur-2xs">
                <div className="grid size-12 place-items-center rounded-full bg-primary/10 text-primary">
                  <Compass className="size-6" />
                </div>
                <p className="font-bold text-sm text-foreground">No 2D CAD Plan Alignment</p>
                <p className="text-xs text-muted-foreground max-w-sm">
                  Workspace is fresh at 0.0m. Switch to <strong>1. Survey & Topo</strong> and drop your surveyor Excel/CSV file or add pegs to generate the 2D CAD plan.
                </p>
                <Button size="sm" onClick={() => handleStepChange("survey")} className="h-7.5 text-xs font-semibold gap-1.5 cursor-pointer">
                  <ArrowLeft className="size-3.5" /> Go to Survey & Topo
                </Button>
              </div>
            )}

            {(() => {
              return (
                <svg
                  className="w-full h-full block"
                  xmlns="http://www.w3.org/2000/svg"
                >
                  <defs>
                    <pattern id="planGrid2" width="30" height="30" patternUnits="userSpaceOnUse">
                      <path d="M 30 0 L 0 0 0 30" fill="none" stroke="#E2E8F0" strokeWidth="0.5" />
                    </pattern>
                  </defs>
                  <rect width="100%" height="100%" fill="url(#planGrid2)" />

                  <g transform={`translate(${planPan.x}, ${planPan.y}) scale(${planZoom})`}>
                    {/* Render Bays */}
                    {(() => {
                      let curX = 70;
                      let curY = 185;
                      let headingDeg = 0;

                      const bayElements = generatedBays.map((b, i) => {
                        // High visual clarity: guarantee minimum 95px width so short makeup pieces never collapse
                        const visualW = Math.max(95, b.lengthM * 18);
                        const effectiveHeading = planViewMode === "straight" ? 0 : headingDeg;
                        const rad = (effectiveHeading * Math.PI) / 180;
                        const nextX = curX + Math.cos(rad) * visualW;
                        const nextY = curY + Math.sin(rad) * visualW;
                        const midX = (curX + nextX) / 2;
                        const midY = (curY + nextY) / 2;

                        const isSelected = selectedBayIdx === i;
                        const bayColor = b.isCustom ? "#D97706" : "#64748B";
                        const postSize = b.isCorner ? 18 : 14;

                        // Stagger dimensions into 2 alternating rows
                        const dimLevel = i % 2;
                        const pillWidth = b.isCustom ? 124 : 76;

                        // Perpendicular direction and normal vectors for uniform width at ANY angle
                        const dx = nextX - curX;
                        const dy = nextY - curY;
                        const segLen = Math.hypot(dx, dy) || 1;
                        const ux = dx / segLen;
                        const uy = dy / segLen;
                        const nx = -uy;
                        const ny = ux;

                        const halfW = 11;
                        const bedW = 9;
                        const coverW = 7;

                        // Dimension line offset perpendicular to segment
                        const dimOffset = dimLevel === 0 ? 34 : 58;
                        const dim1X = curX - nx * dimOffset;
                        const dim1Y = curY - ny * dimOffset;
                        const dim2X = nextX - nx * dimOffset;
                        const dim2Y = nextY - ny * dimOffset;
                        const dimMidX = (dim1X + dim2X) / 2;
                        const dimMidY = (dim1Y + dim2Y) / 2;

                        // Chainage stationing offset on opposite side
                        const chOffset = i % 2 === 0 ? 28 : 48;
                        const chX = curX + nx * chOffset;
                        const chY = curY + ny * chOffset;

                        const seg = (
                          <g
                            key={`plan-bay-${i}`}
                            onClick={e => {
                              e.stopPropagation();
                              setSelectedBayIdx(i);
                            }}
                            className="cursor-pointer group"
                          >
                            {/* Selection highlight glow */}
                            {isSelected && (
                              <polygon
                                points={`
                                  ${curX - ux * 6 + nx * (halfW + 6)},${curY - uy * 6 + ny * (halfW + 6)}
                                  ${nextX + ux * 6 + nx * (halfW + 6)},${nextY + uy * 6 + ny * (halfW + 6)}
                                  ${nextX + ux * 6 - nx * (halfW + 6)},${nextY + uy * 6 - ny * (halfW + 6)}
                                  ${curX - ux * 6 - nx * (halfW + 6)},${curY - uy * 6 - ny * (halfW + 6)}
                                `}
                                fill="#0284C7"
                                fillOpacity="0.12"
                                stroke="#0284C7"
                                strokeWidth="1.5"
                                strokeDasharray="4 2"
                              />
                            )}

                            {/* Dimension Extension / Witness Lines */}
                            <line
                              x1={curX - nx * (halfW + 2)}
                              y1={curY - ny * (halfW + 2)}
                              x2={dim1X - nx * 4}
                              y2={dim1Y - ny * 4}
                              stroke="#94A3B8"
                              strokeWidth="1"
                              strokeDasharray="2 2"
                            />
                            <line
                              x1={nextX - nx * (halfW + 2)}
                              y1={nextY - ny * (halfW + 2)}
                              x2={dim2X - nx * 4}
                              y2={dim2Y - ny * 4}
                              stroke="#94A3B8"
                              strokeWidth="1"
                              strokeDasharray="2 2"
                            />

                            {/* Dimension Line along segment angle */}
                            <line
                              x1={dim1X}
                              y1={dim1Y}
                              x2={dim2X}
                              y2={dim2Y}
                              stroke="#475569"
                              strokeWidth="1.2"
                            />

                            {/* Architectural 45-degree end ticks */}
                            <line
                              x1={dim1X - (ux - nx) * 3.5}
                              y1={dim1Y - (uy - ny) * 3.5}
                              x2={dim1X + (ux - nx) * 3.5}
                              y2={dim1Y + (uy - ny) * 3.5}
                              stroke="#0F172A"
                              strokeWidth="2"
                            />
                            <line
                              x1={dim2X - (ux - nx) * 3.5}
                              y1={dim2Y - (uy - ny) * 3.5}
                              x2={dim2X + (ux - nx) * 3.5}
                              y2={dim2Y + (uy - ny) * 3.5}
                              stroke="#0F172A"
                              strokeWidth="2"
                            />

                            {/* Dimension Text Pill */}
                            <rect
                              x={dimMidX - pillWidth / 2}
                              y={dimMidY - 10}
                              width={pillWidth}
                              height="20"
                              rx="4"
                              fill={b.isCustom ? "#FEF3C7" : "#FFFFFF"}
                              stroke={b.isCustom ? "#D97706" : "#CBD5E1"}
                              strokeWidth={b.isCustom ? "1.5" : "1"}
                              filter="drop-shadow(0 1px 1px rgba(0,0,0,0.05))"
                            />
                            <text
                              x={dimMidX}
                              y={dimMidY + 3.5}
                              textAnchor="middle"
                              fill={b.isCustom ? "#92400E" : "#0F172A"}
                              className="font-mono text-[10px] font-bold"
                            >
                              {b.lengthM.toFixed(2)} m {b.isCustom ? "★ CUST" : ""}
                            </text>

                            {isDrain ? (
                              <>
                                {/* Drain Outer Trench Concrete Walls */}
                                <line
                                  x1={curX + nx * halfW}
                                  y1={curY + ny * halfW}
                                  x2={nextX + nx * halfW}
                                  y2={nextY + ny * halfW}
                                  stroke="#334155"
                                  strokeWidth="3.5"
                                />
                                <line
                                  x1={curX - nx * halfW}
                                  y1={curY - ny * halfW}
                                  x2={nextX - nx * halfW}
                                  y2={nextY - ny * halfW}
                                  stroke="#334155"
                                  strokeWidth="3.5"
                                />

                                {/* Drain Waterway Bed (Blue channel with flow tint) */}
                                <polygon
                                  points={`
                                    ${curX + nx * bedW},${curY + ny * bedW}
                                    ${nextX + nx * bedW},${nextY + ny * bedW}
                                    ${nextX - nx * bedW},${nextY - ny * bedW}
                                    ${curX - nx * bedW},${curY - ny * bedW}
                                  `}
                                  fill="#0284C7"
                                  fillOpacity="0.22"
                                  stroke="#38BDF8"
                                  strokeWidth="0.8"
                                />

                                {/* Precast Unit Cover Slab Outline */}
                                <polygon
                                  points={`
                                    ${curX + ux * 2 + nx * coverW},${curY + uy * 2 + ny * coverW}
                                    ${nextX - ux * 2 + nx * coverW},${nextY - uy * 2 + ny * coverW}
                                    ${nextX - ux * 2 - nx * coverW},${nextY - uy * 2 - ny * coverW}
                                    ${curX + ux * 2 - nx * coverW},${curY + uy * 2 - ny * coverW}
                                  `}
                                  fill="#94A3B8"
                                  fillOpacity="0.25"
                                  stroke="#64748B"
                                  strokeWidth="0.8"
                                  strokeDasharray="4 2"
                                />

                                {/* Invert Water Flow Direction Arrow */}
                                <line
                                  x1={midX - ux * 10}
                                  y1={midY - uy * 10}
                                  x2={midX + ux * 10}
                                  y2={midY + uy * 10}
                                  stroke="#0284C7"
                                  strokeWidth="1.8"
                                />
                                <polygon
                                  points={`
                                    ${midX + ux * 10},${midY + uy * 10}
                                    ${midX + ux * 4 + nx * 4},${midY + uy * 4 + ny * 4}
                                    ${midX + ux * 4 - nx * 4},${midY + uy * 4 - ny * 4}
                                  `}
                                  fill="#0284C7"
                                />

                                {/* Precast Unit Transverse Joint Seam at Unit Start */}
                                <line
                                  x1={curX + nx * 14}
                                  y1={curY + ny * 14}
                                  x2={curX - nx * 14}
                                  y2={curY - ny * 14}
                                  stroke="#0F172A"
                                  strokeWidth="2.5"
                                />

                                {/* Drain Unit Badge Tag */}
                                <text
                                  x={midX - nx * 16}
                                  y={midY - ny * 16 + 3}
                                  textAnchor="middle"
                                  fill="#0369A1"
                                  className="font-mono text-[9px] font-bold"
                                >
                                  UD-{String(i + 1).padStart(2, "0")} · {Number(inputs.width) || 600}×{Number(inputs.depth || inputs.height) || 600}
                                </text>
                              </>
                            ) : (
                              <>
                                {/* Coping Cap Beam Overhang Lines */}
                                <line
                                  x1={curX + nx * 7}
                                  y1={curY + ny * 7}
                                  x2={nextX + nx * 7}
                                  y2={nextY + ny * 7}
                                  stroke="#94A3B8"
                                  strokeWidth="1"
                                  strokeDasharray="3 2"
                                />
                                <line
                                  x1={curX - nx * 7}
                                  y1={curY - ny * 7}
                                  x2={nextX - nx * 7}
                                  y2={nextY - ny * 7}
                                  stroke="#94A3B8"
                                  strokeWidth="1"
                                  strokeDasharray="3 2"
                                />

                                {/* Slab Thick Body */}
                                <line
                                  x1={curX}
                                  y1={curY}
                                  x2={nextX}
                                  y2={nextY}
                                  stroke={bayColor}
                                  strokeWidth="12"
                                  strokeLinecap="butt"
                                  className="transition-opacity group-hover:opacity-85"
                                />

                                {/* Centerline */}
                                <line
                                  x1={curX}
                                  y1={curY}
                                  x2={nextX}
                                  y2={nextY}
                                  stroke="#0F172A"
                                  strokeWidth="1.2"
                                  strokeDasharray="5 3"
                                />
                              </>
                            )}

                            {/* Chainage Peg Annotation with Leader Line */}
                            <line
                              x1={curX + nx * (halfW + 1)}
                              y1={curY + ny * (halfW + 1)}
                              x2={chX}
                              y2={chY}
                              stroke="#94A3B8"
                              strokeWidth="1"
                              strokeDasharray="2 2"
                            />
                            <circle
                              cx={chX}
                              cy={chY}
                              r="3"
                              fill="#0284C7"
                              stroke="#FFFFFF"
                              strokeWidth="1"
                            />
                            <text
                              x={chX}
                              y={chY + 12}
                              textAnchor="middle"
                              fill="#475569"
                              className="font-mono text-[9px] font-medium"
                            >
                              Ch {b.startChainageM.toFixed(1)}m
                            </text>

                            {!isDrain && (
                              <>
                                {/* Column Post at Start */}
                                <rect
                                  x={curX - postSize / 2}
                                  y={curY - postSize / 2}
                                  width={postSize}
                                  height={postSize}
                                  rx="1.5"
                                  fill={b.isCorner ? "#D97706" : "#1E293B"}
                                  stroke="#FFFFFF"
                                  strokeWidth="1.5"
                                  className={cn(
                                    "transition-transform group-hover:scale-110",
                                    isSelected && "ring-2 ring-primary"
                                  )}
                                />
                                <text
                                  x={curX}
                                  y={curY + 3}
                                  textAnchor="middle"
                                  fill="#FFFFFF"
                                  className="font-mono text-[7.5px] font-bold pointer-events-none"
                                >
                                  C{i + 1}
                                </text>
                              </>
                            )}
                          </g>
                        );

                        curX = nextX;
                        curY = nextY;
                        if (planViewMode !== "straight") {
                          headingDeg += b.turnAngleDeg;
                        }

                        return seg;
                      });

                      // Render closing post at end of wall / outfall terminal for drain
                      const lastBay = generatedBays[generatedBays.length - 1];
                      const lastEffectiveHeading = planViewMode === "straight" ? 0 : headingDeg - (lastBay?.turnAngleDeg || 0);
                      const lastRad = (lastEffectiveHeading * Math.PI) / 180;
                      const lastUx = Math.cos(lastRad);
                      const lastUy = Math.sin(lastRad);
                      const lastNx = -lastUy;
                      const lastNy = lastUx;

                      const finalChOffset = generatedBays.length % 2 === 0 ? 28 : 50;
                      const finalChX = curX + lastNx * finalChOffset;
                      const finalChY = curY + lastNy * finalChOffset;

                      const closingPost = lastBay && (
                        <g key="plan-closing-post">
                          <line
                            x1={curX + lastNx * 12}
                            y1={curY + lastNy * 12}
                            x2={finalChX}
                            y2={finalChY}
                            stroke="#94A3B8"
                            strokeWidth="1"
                            strokeDasharray="2 2"
                          />
                          <circle
                            cx={finalChX}
                            cy={finalChY}
                            r="3"
                            fill="#0284C7"
                            stroke="#FFFFFF"
                            strokeWidth="1"
                          />
                          <text
                            x={finalChX}
                            y={finalChY + 12}
                            textAnchor="middle"
                            fill="#475569"
                            className="font-mono text-[9px] font-medium"
                          >
                            Ch {lastBay.endChainageM.toFixed(1)}m
                          </text>

                          {isDrain ? (
                            <>
                              <line
                                x1={curX + lastNx * 14}
                                y1={curY + lastNy * 14}
                                x2={curX - lastNx * 14}
                                y2={curY - lastNy * 14}
                                stroke="#0284C7"
                                strokeWidth="3"
                              />
                              <text
                                x={curX + lastUx * 8}
                                y={curY + lastUy * 8 + 3.5}
                                fill="#0369A1"
                                className="font-mono text-[8px] font-bold"
                              >
                                OUTFALL
                              </text>
                            </>
                          ) : (
                            <>
                              <rect
                                x={curX - 7}
                                y={curY - 7}
                                width="14"
                                height="14"
                                rx="1.5"
                                fill="#1E293B"
                                stroke="#FFFFFF"
                                strokeWidth="1.5"
                              />
                              <text
                                x={curX}
                                y={curY + 3}
                                textAnchor="middle"
                                fill="#FFFFFF"
                                className="font-mono text-[7.5px] font-bold pointer-events-none"
                              >
                                C{generatedBays.length + 1}
                              </text>
                            </>
                          )}
                        </g>
                      );

                      return (
                        <>
                          {planViewMode !== "bounds" && bayElements}
                          {planViewMode !== "bounds" && closingPost}

                          {/* Top-Down Site Bounds Overview with Compass */}
                          {planViewMode === "bounds" && (() => {
                            let bX = 140;
                            let bY = 220;
                            let angle = 0;

                            const sideSegments = sides.map((s, idx) => {
                              const rad = (angle * Math.PI) / 180;
                              const lenPx = Math.max(100, s.lengthM * 9);
                              const endX = bX + Math.cos(rad) * lenPx;
                              const endY = bY + Math.sin(rad) * lenPx;
                              const midX = (bX + endX) / 2;
                              const midY = (bY + endY) / 2;

                              const isSideActive = generatedBays[selectedBayIdx]?.sideId === s.id;
                              const seg = (
                                <g key={`side-bound-${s.id}`}>
                                  <line
                                    x1={bX}
                                    y1={bY}
                                    x2={endX}
                                    y2={endY}
                                    stroke={isSideActive ? "#0284C7" : "#1E293B"}
                                    strokeWidth={isSideActive ? 6 : 4}
                                    strokeLinecap="round"
                                  />
                                  <rect
                                    x={midX - 50}
                                    y={midY - 12}
                                    width="100"
                                    height="22"
                                    rx="4"
                                    fill="#FFFFFF"
                                    stroke={isSideActive ? "#0284C7" : "#CBD5E1"}
                                    strokeWidth="1"
                                  />
                                  <text
                                    x={midX}
                                    y={midY + 3}
                                    textAnchor="middle"
                                    className="font-mono text-[9.5px] font-bold fill-slate-800"
                                  >
                                    {s.name} ({s.lengthM}m)
                                  </text>
                                  <circle cx={bX} cy={bY} r="7" fill="#D97706" stroke="#FFFFFF" strokeWidth="2" />
                                  <text
                                    x={bX}
                                    y={bY + 3.5}
                                    textAnchor="middle"
                                    fill="#FFFFFF"
                                    className="font-mono text-[8px] font-bold pointer-events-none"
                                  >
                                    {idx + 1}
                                  </text>
                                </g>
                              );

                              bX = endX;
                              bY = endY;
                              angle += s.turnAngleDeg;
                              return seg;
                            });

                            return (
                              <g>
                                {/* Compass Rose */}
                                <g transform="translate(60, 60)">
                                  <circle cx="0" cy="0" r="22" fill="#F8FAFC" stroke="#CBD5E1" strokeWidth="1.5" />
                                  <line x1="0" y1="-18" x2="0" y2="18" stroke="#94A3B8" strokeWidth="1" />
                                  <line x1="-18" y1="0" x2="18" y2="0" stroke="#94A3B8" strokeWidth="1" />
                                  <polygon points="0,-20 -4,-7 0,-10 4,-7" fill="#DC2626" />
                                  <polygon points="0,20 -4,7 0,10 4,7" fill="#64748B" />
                                  <text x="0" y="-23" textAnchor="middle" fill="#DC2626" className="font-mono text-[10px] font-bold">N</text>
                                </g>
                                {sideSegments}
                                <circle cx={bX} cy={bY} r="7" fill="#10B981" stroke="#FFFFFF" strokeWidth="2" />
                                <text x={bX} y={bY + 3.5} textAnchor="middle" fill="#FFFFFF" className="font-mono text-[7px] font-bold">
                                  END
                                </text>
                              </g>
                            );
                          })()}
                        </>
                      );
                    })()}
                  </g>
                </svg>
              );
            })()}
          </div>

          {/* Quick Chainage Jump Bar */}
          <div className="flex items-center gap-1.5 overflow-x-auto py-1 px-1.5 bg-muted/30 rounded border border-border">
            <span className="text-[10px] font-bold text-muted-foreground whitespace-nowrap">
              Quick Jump ({generatedBays.length} Bays):
            </span>
            <div className="flex items-center gap-1">
              {generatedBays.map((b, idx) => (
                <button
                  key={`quick-jump-bay-${idx}`}
                  type="button"
                  onClick={() => setSelectedBayIdx(idx)}
                  className={cn(
                    "px-1.5 py-0.5 rounded text-[9.5px] font-mono whitespace-nowrap border transition-all cursor-pointer",
                    selectedBayIdx === idx
                      ? "border-primary bg-primary text-primary-foreground font-bold shadow-2xs"
                      : b.isCustom
                      ? "border-amber-400 bg-amber-500/10 text-amber-700 font-semibold hover:bg-amber-500/20"
                      : "border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground"
                  )}
                >
                  Bay {b.bayNum} ({b.lengthM}m)
                </button>
              ))}
            </div>
          </div>

          {/* Interactive Bay & Custom Element Editor */}
          {activeBay && (
            <div className="rounded-xl border border-primary/30 bg-primary/[0.03] p-2.5 font-mono text-xs space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-primary/20 pb-1.5">
                <div className="flex items-center gap-1.5">
                  <Edit3 className="size-3.5 text-primary" />
                  <span className="font-bold text-foreground text-xs">
                    Bay #{activeBay.bayNum} Inspector: {activeBay.label} ({activeBay.sideName})
                  </span>
                  {activeBay.isCustom && (
                    <span className="rounded bg-amber-500 text-white px-1.5 py-0.2 text-[9px] font-bold">
                      USER CUSTOM DESIGN
                    </span>
                  )}
                </div>
                <span className="text-muted-foreground text-[10.5px]">
                  Chainage: Ch {activeBay.startChainageM}m → {activeBay.endChainageM}m
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 pt-0.5">
                <div>
                  <span className="block text-[9.5px] text-muted-foreground font-sans">
                    Bay Span Length (m)
                  </span>
                  <input
                    type="number"
                    step="0.1"
                    value={activeBay.lengthM}
                    onChange={e => {
                      const newL = Number(e.target.value) || 7.0;
                      // Update side length accordingly
                      setSides(prev =>
                        prev.map(s => (s.id === activeBay.sideId ? { ...s, lengthM: newL } : s))
                      );
                    }}
                    className="h-7 w-full rounded border border-input bg-background px-2 font-bold text-xs"
                  />
                </div>
                <div>
                  <span className="block text-[9.5px] text-muted-foreground font-sans">
                    Slab Classification
                  </span>
                  <select
                    value={activeBay.isCustom ? "custom" : "standard"}
                    onChange={e => {
                      const isCust = e.target.value === "custom";
                      // Toggle custom placement on side
                      setSides(prev =>
                        prev.map(s =>
                          s.id === activeBay.sideId
                            ? { ...s, customPlacement: isCust ? "start" : "end" }
                            : s
                        )
                      );
                    }}
                    className="h-7 w-full rounded border border-input bg-background px-1.5 text-xs font-semibold cursor-pointer"
                  >
                    <option value="standard">Standard Precast Slab (7.0m)</option>
                    <option value="custom">Custom Precast Design Slab</option>
                  </select>
                </div>
                <div>
                  <span className="block text-[9.5px] text-muted-foreground font-sans">
                    Ground Step Delta (mm)
                  </span>
                  <input
                    type="number"
                    step="50"
                    value={activeBay.groundDeltaMm}
                    onChange={e => {
                      const d = Number(e.target.value) || 0;
                      setSides(prev =>
                        prev.map(s => (s.id === activeBay.sideId ? { ...s, groundDeltaMm: d } : s))
                      );
                    }}
                    className="h-7 w-full rounded border border-input bg-background px-2 font-bold text-xs"
                  />
                </div>
                <div>
                  <span className="block text-[9.5px] text-muted-foreground font-sans">
                    Post Specification
                  </span>
                  <select
                    value={activeBay.isCorner ? "corner" : "h-col"}
                    onChange={e => {
                      const isC = e.target.value === "corner";
                      setSides(prev =>
                        prev.map(s =>
                          s.id === activeBay.sideId
                            ? { ...s, turnAngleDeg: isC ? 90 : 0, isCorner: isC }
                            : s
                        )
                      );
                    }}
                    className="h-7 w-full rounded border border-input bg-background px-1.5 text-xs font-semibold cursor-pointer"
                  >
                    <option value="h-col">H-COL-350 (250×350mm Intermediate)</option>
                    <option value="corner">C-COL-350 (350×350mm Corner Post)</option>
                  </select>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* ========================================================================= */}
      {/* STEP 3: STEPPED ELEVATION PROFILE & COURSE EDITOR (WALL ONLY) */}
      {/* ========================================================================= */}
      {!isDrain && step === "elevation" && (
        <div
          className={cn(
            "rounded-xl border border-border bg-card shadow-xs transition-all",
            isElevFullScreen
              ? "fixed inset-0 z-50 rounded-none border-none p-3.5 flex flex-col bg-background"
              : "p-3 space-y-2"
          )}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2 shrink-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-bold text-foreground flex items-center gap-1.5">
                <Mountain className="size-4 text-primary" /> 3. Longitudinal Stepped Elevation Profile
              </h3>
              {/* Elevation View Mode Presets */}
              <div className="flex items-center gap-1 rounded-md bg-muted/80 p-0.5 border border-border">
                <button
                  type="button"
                  onClick={() => setElevViewMode("by-side")}
                  className={cn(
                    "px-2.5 py-0.5 rounded text-[10.5px] font-semibold transition-all cursor-pointer flex items-center gap-1",
                    elevViewMode === "by-side"
                      ? "bg-background text-primary shadow-2xs font-bold"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                  title="View stepped elevation side by side (one boundary side at a time)"
                >
                  📑 One by One (By Side)
                </button>
                <button
                  type="button"
                  onClick={() => setElevViewMode("single-bay")}
                  className={cn(
                    "px-2.5 py-0.5 rounded text-[10.5px] font-semibold transition-all cursor-pointer flex items-center gap-1",
                    elevViewMode === "single-bay"
                      ? "bg-background text-amber-600 shadow-2xs font-bold"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                  title="Inspect elevation single bay by bay in maximum detail"
                >
                  🔍 One by One (Bay)
                </button>
                <button
                  type="button"
                  onClick={() => setElevViewMode("all-sides")}
                  className={cn(
                    "px-2.5 py-0.5 rounded text-[10.5px] font-semibold transition-all cursor-pointer flex items-center gap-1",
                    elevViewMode === "all-sides"
                      ? "bg-background text-foreground shadow-2xs font-bold"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                  title="Continuous unrolled strip across all sides"
                >
                  📏 All Sides Strip
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <div className="hidden sm:flex items-center gap-2 text-[10.5px] font-mono">
                {isDrain ? (
                  <>
                    <span className="flex items-center gap-1">
                      <span className="size-2.5 rounded bg-[#0284C7]/20 border border-[#0284C7]" /> Precast U-Drain
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="size-2.5 rounded bg-sky-500/30 border border-sky-500" /> Invert Bed (IL)
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="size-2.5 rounded bg-amber-500/30 border border-amber-600" /> Ground Level (FGL)
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="size-2.5 rounded bg-slate-400 border border-slate-600" /> Cover Slab
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="size-2.5 rounded bg-stone-300 border border-stone-400" /> PCC Bedding
                    </span>
                  </>
                ) : (
                  <>
                    <span className="flex items-center gap-1">
                      <span className="size-2.5 rounded bg-primary/20 border border-primary" /> Std 7m Panel
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="size-2.5 rounded bg-amber-500/20 border border-amber-500" /> Custom Panel
                    </span>
                    <span className="flex items-center gap-1">
                      <span className="size-2.5 rounded bg-muted border border-border" /> Coping Cap
                    </span>
                  </>
                )}
              </div>
              <div className="flex items-center gap-1 bg-muted/60 rounded-md p-0.5 border border-border">
                {/* Prev Side / Next Side (replaces generic Left / Right) */}
                {elevViewMode === "by-side" && (
                  <>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={selectedSideIdx <= 0}
                      onClick={() => {
                        const nextIdx = Math.max(0, selectedSideIdx - 1);
                        setSelectedSideIdx(nextIdx);
                        const firstBay = generatedBays.findIndex(b => b.sideId === sides[nextIdx]?.id);
                        if (firstBay >= 0) setSelectedBayIdx(firstBay);
                      }}
                      title="Previous Boundary Side"
                      className="h-6.5 px-2 text-[10.5px] font-semibold gap-0.5 cursor-pointer bg-background"
                    >
                      <ChevronLeft className="size-3" /> Prev Side
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={selectedSideIdx >= sides.length - 1}
                      onClick={() => {
                        const nextIdx = Math.min(sides.length - 1, selectedSideIdx + 1);
                        setSelectedSideIdx(nextIdx);
                        const firstBay = generatedBays.findIndex(b => b.sideId === sides[nextIdx]?.id);
                        if (firstBay >= 0) setSelectedBayIdx(firstBay);
                      }}
                      title="Next Boundary Side"
                      className="h-6.5 px-2 text-[10.5px] font-semibold gap-0.5 cursor-pointer bg-background"
                    >
                      Next Side <ChevronRight className="size-3" />
                    </Button>
                  </>
                )}

                {elevViewMode === "single-bay" && (
                  <>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={selectedBayIdx <= 0}
                      onClick={() => setSelectedBayIdx(prev => Math.max(0, prev - 1))}
                      title="Previous Bay"
                      className="h-6.5 px-2 text-[10.5px] font-semibold gap-0.5 cursor-pointer bg-background"
                    >
                      <ChevronLeft className="size-3" /> Prev Bay
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={selectedBayIdx >= generatedBays.length - 1}
                      onClick={() => setSelectedBayIdx(prev => Math.min(generatedBays.length - 1, prev + 1))}
                      title="Next Bay"
                      className="h-6.5 px-2 text-[10.5px] font-semibold gap-0.5 cursor-pointer bg-background"
                    >
                      Next Bay <ChevronRight className="size-3" />
                    </Button>
                  </>
                )}

                {elevViewMode === "all-sides" && (
                  <>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setElevPan(p => ({ ...p, x: p.x + 140 }))}
                      title="Pan View Left"
                      className="h-6.5 px-1.5 text-[10.5px] gap-0.5 cursor-pointer bg-background"
                    >
                      <ChevronLeft className="size-3" /> Left
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setElevPan(p => ({ ...p, x: p.x - 140 }))}
                      title="Pan View Right"
                      className="h-6.5 px-1.5 text-[10.5px] gap-0.5 cursor-pointer bg-background"
                    >
                      Right <ChevronRight className="size-3" />
                    </Button>
                  </>
                )}

                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setElevZoom(z => Number(Math.max(0.15, z * 0.8).toFixed(2)))}
                  title="Zoom Out"
                  className="h-6.5 w-6.5 p-0 cursor-pointer"
                >
                  <ZoomOut className="size-3" />
                </Button>
                <span className="font-mono text-[10.5px] font-bold px-1 select-none min-w-[38px] text-center">
                  {Math.round(elevZoom * 100)}%
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setElevZoom(z => Number(Math.min(4.0, z * 1.25).toFixed(2)))}
                  title="Zoom In"
                  className="h-6.5 w-6.5 p-0 cursor-pointer"
                >
                  <ZoomIn className="size-3" />
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    handleFitElevView();
                  }}
                  title="Reset & Center View"
                  className="h-6.5 px-1.5 text-[10px] gap-1 cursor-pointer"
                >
                  <RotateCcw className="size-2.5" /> Center
                </Button>

                {/* Interactive Edit Bay Option */}
                <Button
                  size="sm"
                  variant="default"
                  onClick={() => setIsElevBayEditorOpen(true)}
                  title="Edit Stepped Elevation for Selected Bay (Span, Step Level, Course Stacking)"
                  className="h-6.5 px-2.5 text-[10.5px] font-bold gap-1 cursor-pointer bg-amber-500 hover:bg-amber-600 text-white shadow-xs"
                >
                  <Edit3 className="size-3" />
                  <span>✏️ Edit Stepped Bay #{selectedBayIdx + 1}</span>
                </Button>

                {/* Full View Toggle */}
                <Button
                  size="sm"
                  variant={isElevFullScreen ? "default" : "outline"}
                  onClick={() => setIsElevFullScreen(v => !v)}
                  title={isElevFullScreen ? "Exit Full View (Esc)" : "Expand Full View for Stepped Elevation"}
                  className={cn(
                    "h-6.5 px-2 text-[10.5px] font-bold gap-1 cursor-pointer transition-all",
                    isElevFullScreen ? "bg-primary text-primary-foreground shadow-xs" : "bg-background text-foreground"
                  )}
                >
                  {isElevFullScreen ? <Minimize2 className="size-3" /> : <Maximize2 className="size-3" />}
                  <span>{isElevFullScreen ? "Exit Full View" : "Full View"}</span>
                </Button>
              </div>
            </div>
          </div>

          {/* Side Quick Selector Pills (Clean strip, no duplicate Prev/Next line) */}
          {elevViewMode === "by-side" && sides.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto max-w-full py-1 shrink-0">
              {sides.map((s, idx) => {
                const bCount = generatedBays.filter(b => b.sideId === s.id).length;
                return (
                  <button
                    key={`side-elev-pill-${s.id}`}
                    type="button"
                    onClick={() => {
                      setSelectedSideIdx(idx);
                      const firstBay = generatedBays.findIndex(b => b.sideId === s.id);
                      if (firstBay >= 0) setSelectedBayIdx(firstBay);
                    }}
                    className={cn(
                      "px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all cursor-pointer border shrink-0",
                      selectedSideIdx === idx
                        ? "bg-primary text-primary-foreground border-primary shadow-xs font-bold"
                        : "bg-background text-muted-foreground border-border hover:text-foreground hover:bg-muted/50"
                    )}
                  >
                    {s.name} ({s.lengthM}m · {bCount}b)
                  </button>
                );
              })}
            </div>
          )}

          {/* Single Bay Quick Jump (In One by One Bay mode) */}
          {elevViewMode === "single-bay" && generatedBays.length > 0 && (
            <div className="flex items-center justify-between gap-2 rounded-lg border border-amber-500/25 bg-amber-500/[0.04] p-1.5 shrink-0">
              <div className="flex items-center gap-1.5 px-1">
                <span className="inline-flex size-5 items-center justify-center rounded-full bg-amber-600 text-[10.5px] font-bold text-white">
                  #{selectedBayIdx + 1}
                </span>
                {activeBay && (
                  <span className="text-xs font-bold text-foreground">
                    Bay #{activeBay.bayNum} ({activeBay.sideName}){" "}
                    <span className="font-mono text-[11px] text-muted-foreground font-normal">
                      — {activeBay.lengthM.toFixed(1)}m · RL {activeBay.groundRLM.toFixed(2)}m {activeBay.isCustom ? "★ CUSTOM" : "STD"}
                    </span>
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <span className="text-[10.5px] text-muted-foreground font-sans">Jump to Bay:</span>
                <select
                  value={selectedBayIdx}
                  onChange={e => setSelectedBayIdx(Number(e.target.value))}
                  className="h-7 rounded border border-border bg-background px-2 text-xs font-mono font-bold cursor-pointer"
                >
                  {generatedBays.map((b, i) => (
                    <option key={`opt-bay-${i}`} value={i}>
                      Bay #{b.bayNum} ({b.lengthM.toFixed(1)}m - {b.sideName})
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {/* Quick Bay Jump Strip (In All Sides mode) */}
          {elevViewMode === "all-sides" && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 pt-0.5 border-b border-border/60 shrink-0">
              <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider shrink-0 flex items-center gap-1">
                <Move className="size-3 text-primary" /> Jump to Bay:
              </span>
              <div className="flex items-center gap-1">
                {generatedBays.map((b, i) => (
                  <button
                    key={`jump-bay-${i}`}
                    type="button"
                    onClick={() => {
                      setSelectedBayIdx(i);
                      const bayWidthPx = Math.max(160, b.lengthM * 24);
                      setElevPan({ x: 180 - i * bayWidthPx, y: elevPan.y });
                    }}
                    className={cn(
                      "px-2 py-0.5 rounded text-[11px] font-mono font-bold shrink-0 transition-all cursor-pointer border",
                      selectedBayIdx === i
                        ? "bg-primary text-primary-foreground border-primary shadow-xs"
                        : b.isCustom
                        ? "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30 hover:bg-amber-500/20"
                        : "bg-muted/70 text-foreground border-border hover:bg-muted"
                    )}
                  >
                    Bay #{b.bayNum} ({b.lengthM.toFixed(1)}m{b.isCustom ? " ★" : ""})
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Stepped Elevation SVG (Interactive Pan & Zoom, Dynamic Ground Step Controls) */}
          <div
            ref={elevContainerRef}
            className={cn(
              "overflow-hidden border border-[#CBD0C8] rounded-md bg-[#FBFBF9] p-1.5 relative select-none cursor-grab active:cursor-grabbing",
              isElevFullScreen
                ? "flex-1 min-h-[500px] h-full"
                : "min-h-[460px] h-[480px] lg:h-[520px]"
            )}
            onMouseDown={e => {
              if (generatedBays.length === 0) return;
              setIsDraggingElev(true);
              elevDragStartRef.current = { x: e.clientX, y: e.clientY };
              elevPanStartRef.current = { ...elevPan };
            }}
            onMouseMove={e => {
              if (!isDraggingElev) return;
              const dx = e.clientX - elevDragStartRef.current.x;
              const dy = e.clientY - elevDragStartRef.current.y;
              setElevPan({
                x: elevPanStartRef.current.x + dx,
                y: elevPanStartRef.current.y + dy,
              });
            }}
            onMouseUp={() => setIsDraggingElev(false)}
            onMouseLeave={() => setIsDraggingElev(false)}
            onWheel={e => {
              e.preventDefault();
              const factor = e.deltaY < 0 ? 1.15 : 0.87;
              setElevZoom(z => Number(Math.min(4.0, Math.max(0.2, z * factor)).toFixed(3)));
            }}
          >
            {/* Viewport status overlay */}
            <div className="absolute top-2 left-2 z-10 flex items-center gap-1.5 pointer-events-none">
              <span className="rounded bg-background/90 backdrop-blur-xs border border-border px-2 py-0.5 font-mono text-[9.5px] font-bold text-muted-foreground shadow-2xs flex items-center gap-1">
                <Move className="size-2.5 text-primary" /> Drag to Pan · Scroll to Zoom · Click ▲/▼ to Step Ground
              </span>
              {elevViewMode === "by-side" && sides[selectedSideIdx] && (
                <span className="rounded bg-primary/10 border border-primary/20 px-2 py-0.5 font-mono text-[9.5px] font-bold text-primary">
                  {sides[selectedSideIdx].name} ({sides[selectedSideIdx].lengthM}m) Active
                </span>
              )}
              {elevViewMode === "single-bay" && activeBay && (
                <span className="rounded bg-amber-500/10 border border-amber-500/20 px-2 py-0.5 font-mono text-[9.5px] font-bold text-amber-700">
                  Bay #{activeBay.bayNum} ({activeBay.lengthM.toFixed(1)}m) Active
                </span>
              )}
            </div>

            {generatedBays.length === 0 && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 p-4 text-center z-20 bg-[#FBFBF9]/95 backdrop-blur-2xs">
                <div className="grid size-12 place-items-center rounded-full bg-primary/10 text-primary">
                  <Mountain className="size-6" />
                </div>
                <p className="font-bold text-sm text-foreground">No Stepped Elevation Profile</p>
                <p className="text-xs text-muted-foreground max-w-sm">
                  Workspace is fresh at 0.0m. Switch to <strong>1. Survey & Topo</strong> and drop your surveyor Excel/CSV file or add pegs to generate the longitudinal stepped elevation profile.
                </p>
                <Button size="sm" onClick={() => handleStepChange("survey")} className="h-7.5 text-xs font-semibold gap-1.5 cursor-pointer">
                  <ArrowLeft className="size-3.5" /> Go to Survey & Topo
                </Button>
              </div>
            )}

            {(() => {
              const activeElevSide = sides[selectedSideIdx] || sides[0];
              const displayedBays = (() => {
                if (elevViewMode === "single-bay") {
                  const s = generatedBays[selectedBayIdx] || generatedBays[0];
                  return s ? [s] : [];
                }
                if (elevViewMode === "by-side") {
                  if (!activeElevSide) return generatedBays;
                  const sb = generatedBays.filter(b => b.sideId === activeElevSide.id);
                  return sb.length > 0 ? sb : generatedBays;
                }
                return generatedBays;
              })();

              return (
                <svg
                  className="w-full h-full block"
                  xmlns="http://www.w3.org/2000/svg"
                >
                  <defs>
                    <pattern
                      id="groundHatch3"
                      width="8"
                      height="8"
                      patternTransform="rotate(45 0 0)"
                      patternUnits="userSpaceOnUse"
                    >
                      <line x1="0" y1="0" x2="0" y2="8" stroke="#CBD0C8" strokeWidth="1" />
                    </pattern>
                  </defs>

                  <g
                    transform={`translate(${elevPan.x}, ${elevPan.y}) scale(${elevZoom})`}
                    style={{ transformOrigin: "0 0" }}
                  >
                    {(() => {
                      let curStartX = 60;

                      const elements = displayedBays.map((b, i) => {
                        const bayWidthPx = elevViewMode === "single-bay" ? Math.max(260, b.lengthM * 34) : Math.max(160, b.lengthM * 24);
                        const x = curStartX;
                        const nextX = x + bayWidthPx;
                        curStartX = nextX;

                        const groundY = 195 - Math.round(b.groundDeltaMm / 10);
                        const isSelected = selectedBayIdx === (b.bayNum - 1);

                        // Next bay ground level for stepped vertical connection line
                        const nextBay = displayedBays[i + 1];
                        const nextGroundY = nextBay ? 195 - Math.round(nextBay.groundDeltaMm / 10) : groundY;
                        const hasStep = nextBay && Math.abs(b.groundDeltaMm - nextBay.groundDeltaMm) > 10;
                        const stepDiffMm = nextBay ? Math.abs(b.groundDeltaMm - nextBay.groundDeltaMm) : 0;

                        return (
                          <g
                            key={`elev-bay-${b.bayNum}`}
                            onClick={e => {
                              e.stopPropagation();
                              setSelectedBayIdx(b.bayNum - 1);
                            }}
                            onDoubleClick={e => {
                              e.stopPropagation();
                              setSelectedBayIdx(b.bayNum - 1);
                              setIsElevBayEditorOpen(true);
                            }}
                            className="cursor-pointer group"
                          >
                            {/* Selection highlight halo */}
                            {isSelected && (
                              <rect
                                x={x - 4}
                                y={groundY - 140}
                                width={bayWidthPx + 8}
                                height={260}
                                rx="4"
                                fill="#0284C7"
                                fillOpacity="0.08"
                                stroke="#0284C7"
                                strokeWidth="1.5"
                                strokeDasharray="4 2"
                              />
                            )}

                            {/* Soil hatch below ground */}
                            <rect
                              x={x}
                              y={groundY}
                              width={bayWidthPx}
                              height={150}
                              fill="url(#groundHatch3)"
                              className="opacity-50"
                            />

                            {/* Finished Ground Line (FGL) */}
                            <line
                              x1={x}
                              y1={groundY}
                              x2={nextX}
                              y2={groundY}
                              stroke="#1E293B"
                              strokeWidth="3"
                            />

                            {/* Vertical Step Line between bays if step exists */}
                            {hasStep && (
                              <g>
                                <line
                                  x1={nextX}
                                  y1={groundY}
                                  x2={nextX}
                                  y2={nextGroundY}
                                  stroke="#DC2626"
                                  strokeWidth="3"
                                  strokeDasharray="4 2"
                                />
                                <rect
                                  x={nextX - 26}
                                  y={(groundY + nextGroundY) / 2 - 8}
                                  width="52"
                                  height="16"
                                  rx="3"
                                  fill="#FEE2E2"
                                  stroke="#EF4444"
                                  strokeWidth="1"
                                />
                                <text
                                  x={nextX}
                                  y={(groundY + nextGroundY) / 2 + 3.5}
                                  textAnchor="middle"
                                  fill="#B91C1C"
                                  className="font-mono text-[8px] font-bold"
                                >
                                  Δ {stepDiffMm}mm
                                </text>
                              </g>
                            )}

                            {isDrain ? (
                              <g key={`drain-elev-${b.bayNum}`}>
                                {/* PCC Bedding below base */}
                                <rect
                                  x={x + 2}
                                  y={groundY + 68}
                                  width={bayWidthPx - 4}
                                  height="14"
                                  fill="#94A3B8"
                                  fillOpacity="0.8"
                                  stroke="#475569"
                                  strokeWidth="1"
                                />
                                <text
                                  x={x + bayWidthPx / 2}
                                  y={groundY + 78}
                                  textAnchor="middle"
                                  fill="#1E293B"
                                  className="font-mono text-[7px] font-semibold pointer-events-none"
                                >
                                  PCC BEDDING 100mm
                                </text>

                                {/* Precast Concrete Base Slab */}
                                <rect
                                  x={x + 2}
                                  y={groundY + 52}
                                  width={bayWidthPx - 4}
                                  height="16"
                                  fill="#475569"
                                  stroke="#1E293B"
                                  strokeWidth="1.2"
                                />
                                <text
                                  x={x + bayWidthPx / 2}
                                  y={groundY + 63}
                                  textAnchor="middle"
                                  fill="#F8FAFC"
                                  className="font-mono text-[7px] font-bold pointer-events-none"
                                >
                                  PRECAST BASE SLAB (IL: {(b.groundRLM - 1.2).toFixed(2)}m)
                                </text>

                                {/* Channel Cavity / Water flow */}
                                <rect
                                  x={x + 2}
                                  y={groundY + 8}
                                  width={bayWidthPx - 4}
                                  height="44"
                                  fill="#E0F2FE"
                                  fillOpacity="0.4"
                                  stroke="#38BDF8"
                                  strokeWidth="1"
                                  strokeDasharray="4 2"
                                />

                                {/* Flowing Water fill */}
                                <rect
                                  x={x + 2}
                                  y={groundY + 28}
                                  width={bayWidthPx - 4}
                                  height="24"
                                  fill="#38BDF8"
                                  fillOpacity="0.5"
                                />
                                <line
                                  x1={x + 2}
                                  y1={groundY + 28}
                                  x2={nextX - 2}
                                  y2={groundY + 28}
                                  stroke="#0284C7"
                                  strokeWidth="1.5"
                                  strokeDasharray="6 3"
                                />
                                <text
                                  x={x + bayWidthPx / 2}
                                  y={groundY + 42}
                                  textAnchor="middle"
                                  fill="#0369A1"
                                  className="font-mono text-[8px] font-bold pointer-events-none"
                                >
                                  FLOW ➔ | WATERWAY
                                </text>

                                {/* Flush Precast Cover Slab at FGL */}
                                <rect
                                  x={x + 2}
                                  y={groundY - 4}
                                  width={bayWidthPx - 4}
                                  height="12"
                                  rx="1"
                                  fill="#CBD5E1"
                                  stroke="#0F172A"
                                  strokeWidth="1.2"
                                  className={cn(isSelected && "ring-2 ring-primary")}
                                />
                                <text
                                  x={x + bayWidthPx / 2}
                                  y={groundY + 5}
                                  textAnchor="middle"
                                  fill="#0F172A"
                                  className="font-mono text-[7.5px] font-bold pointer-events-none"
                                >
                                  PRECAST COVER SLAB (FGL: {b.groundRLM.toFixed(2)}m)
                                </text>

                                {/* Transverse Joint Interlock at bay start */}
                                <rect
                                  x={x - 3}
                                  y={groundY - 4}
                                  width="6"
                                  height="86"
                                  rx="1"
                                  fill="#0284C7"
                                  stroke="#0369A1"
                                  strokeWidth="1"
                                />
                                <circle cx={x} cy={groundY + 40} r="2.5" fill="#38BDF8" />
                              </g>
                            ) : (
                              <>
                                {(() => {
                                  const baySpec = allConfigBays[b.bayNum - 1];
                                  const bayPieces: PanelPiece[] = (baySpec?.pieces && baySpec.pieces.length > 0)
                                    ? baySpec.pieces
                                    : (baySpec
                                        ? getBayPieces(baySpec, defaultHeightMm)
                                        : [
                                            ...(b.groundDeltaMm <= -250 ? [{
                                              id: `p-${b.bayNum}-ret`,
                                              type: "hcs_retaining" as const,
                                              name: "HCS Retaining Panel (HCRW)",
                                              width: b.lengthMm,
                                              height: 1200,
                                              thickness: 150,
                                              grade: "M40",
                                              isRetaining: true,
                                            }] : []),
                                            {
                                              id: `p-${b.bayNum}-wall-1`,
                                              type: (b.isCustom ? "custom_slab" : "hcs_wall") as any,
                                              name: b.isCustom ? `Custom Precast Panel (${b.lengthM.toFixed(1)}m)` : "HCS 7m Panel Course 1",
                                              width: b.lengthMm,
                                              height: 1200,
                                              thickness: 120,
                                              grade: "M40",
                                              isRetaining: false,
                                            },
                                            {
                                              id: `p-${b.bayNum}-wall-2`,
                                              type: (b.isCustom ? "custom_slab" : "hcs_wall") as any,
                                              name: b.isCustom ? `Custom Precast Panel (${b.lengthM.toFixed(1)}m)` : "HCS 7m Panel Course 2",
                                              width: b.lengthMm,
                                              height: 1200,
                                              thickness: 120,
                                              grade: "M40",
                                              isRetaining: false,
                                            },
                                            {
                                              id: `p-${b.bayNum}-coping`,
                                              type: "coping_beam" as const,
                                              name: "Precast Coping Cap Beam",
                                              width: b.lengthMm,
                                              height: 150,
                                              thickness: 300,
                                              grade: "M30",
                                              isRetaining: false,
                                            }
                                          ]);

                                  const retainingPieces = bayPieces.filter(p => p.isRetaining || p.type === "hcs_retaining");
                                  const aboveGroundPieces = bayPieces.filter(p => !p.isRetaining && p.type !== "hcs_retaining");

                                  const getPieceSvgHeight = (p: PanelPiece) => {
                                    if (p.type === "coping_beam" || p.name.toLowerCase().includes("coping")) return 9;
                                    return Math.max(16, Math.round(((p.height || 1200) / 1200) * 44));
                                  };

                                  const totalRetainSvgH = retainingPieces.reduce((sum, p) => sum + getPieceSvgHeight(p), 0);
                                  const totalAboveSvgH = aboveGroundPieces.reduce((sum, p) => sum + getPieceSvgHeight(p), 0);

                                  const footingPadY = groundY + Math.max(38, totalRetainSvgH + 6);
                                  const postTopY = groundY - totalAboveSvgH - 2;
                                  const postHeight = (footingPadY + 10) - postTopY;

                                  // Calculate retaining pieces positions (stacked downwards below groundY)
                                  let curRetainY = groundY;
                                  const renderedRetaining = retainingPieces.map((p, rIdx) => {
                                    const pH = getPieceSvgHeight(p);
                                    const pY = curRetainY;
                                    curRetainY += pH;
                                    return (
                                      <g key={p.id || `ret-${b.bayNum}-${rIdx}`}>
                                        <rect
                                          x={x + 7}
                                          y={pY}
                                          width={bayWidthPx - 14}
                                          height={pH}
                                          rx="1"
                                          fill="#C2410C"
                                          fillOpacity="0.88"
                                          stroke="#9A3412"
                                          strokeWidth="1.2"
                                          className="transition-colors hover:opacity-95"
                                        />
                                        <text
                                          x={x + bayWidthPx / 2}
                                          y={pY + pH / 2 + 3}
                                          textAnchor="middle"
                                          fill="#FFFFFF"
                                          className="font-mono text-[7.5px] font-bold select-none pointer-events-none drop-shadow-xs"
                                        >
                                          {p.name.includes("HCRW") || p.name.toLowerCase().includes("retaining")
                                            ? `RETAINING (HCRW) ${p.height || 1200}mm`
                                            : `RETAINING · ${p.name}`}
                                        </text>
                                      </g>
                                    );
                                  });

                                  // Calculate above-ground pieces positions (stacked upwards above groundY)
                                  let curAboveY = groundY;
                                  const renderedAboveGround = aboveGroundPieces.map((p, aIdx) => {
                                    const pH = getPieceSvgHeight(p);
                                    curAboveY -= pH;
                                    const pY = curAboveY;
                                    const isCoping = p.type === "coping_beam" || p.name.toLowerCase().includes("coping");
                                    const isCustomPiece = !!p.isCustom || p.type === "custom_slab" || b.isCustom;

                                    if (isCoping) {
                                      return (
                                        <g key={p.id || `coping-${b.bayNum}-${aIdx}`}>
                                          <rect
                                            x={x + 5}
                                            y={pY}
                                            width={bayWidthPx - 10}
                                            height={pH}
                                            rx="1"
                                            fill="#E2E8F0"
                                            stroke="#1E293B"
                                            strokeWidth="1"
                                          />
                                        </g>
                                      );
                                    }

                                    return (
                                      <g key={p.id || `wall-${b.bayNum}-${aIdx}`}>
                                        <rect
                                          x={x + 7}
                                          y={pY}
                                          width={bayWidthPx - 14}
                                          height={pH}
                                          rx="1"
                                          fill={isCustomPiece ? "#D97706" : "#64748B"}
                                          fillOpacity={isCustomPiece ? 0.35 : 0.25}
                                          stroke={isCustomPiece ? "#D97706" : "#334155"}
                                          strokeWidth="1.2"
                                          className="transition-colors hover:opacity-90"
                                        />
                                        <text
                                          x={x + bayWidthPx / 2}
                                          y={pY + pH / 2 + 3}
                                          textAnchor="middle"
                                          fill={isCustomPiece ? "#92400E" : "#334155"}
                                          className="font-mono text-[8px] font-semibold select-none pointer-events-none opacity-85"
                                        >
                                          {p.name || (isCustomPiece ? `CUSTOM PANEL (${b.lengthM.toFixed(1)}m)` : `HCS 7m PANEL`)}
                                        </text>
                                      </g>
                                    );
                                  });

                                  return (
                                    <>
                                      {/* Column Post */}
                                      <rect
                                        x={x - 7}
                                        y={postTopY}
                                        width="14"
                                        height={postHeight}
                                        rx="1.5"
                                        fill={b.isCorner ? "#D97706" : "#1E293B"}
                                        stroke="#FBFBF9"
                                        strokeWidth="1"
                                        className={cn(isSelected && "ring-2 ring-primary")}
                                      />

                                      {/* Socket Footing Pad */}
                                      <rect
                                        x={x - 17}
                                        y={footingPadY}
                                        width="34"
                                        height="18"
                                        rx="2"
                                        fill="#64748B"
                                        stroke="#0F172A"
                                        strokeWidth="1.2"
                                      />
                                      <text
                                        x={x}
                                        y={footingPadY + 12}
                                        textAnchor="middle"
                                        fill="#F8FAFC"
                                        className="font-mono text-[7px] font-bold pointer-events-none"
                                      >
                                        PAD
                                      </text>

                                      {/* Precast Retaining Panels (Earth Retaining / Subgrade) */}
                                      {renderedRetaining}

                                      {/* Above Ground Precast Panels & Coping Beam */}
                                      {renderedAboveGround}
                                    </>
                                  );
                                })()}
                              </>
                            )}

                            {/* Interactive In-Drawing Step Adjustment Buttons (Dynamic Ground Stepping) */}
                            <g
                              className="transition-transform group-hover:scale-105"
                              onClick={e => e.stopPropagation()}
                            >
                              {/* Step UP Button */}
                              <g
                                onClick={() => handleAdjustGroundDelta(b.sideId, 150)}
                                className="cursor-pointer"
                              >
                                <title>Step Ground Level UP (+150mm)</title>
                                <rect
                                  x={x + 10}
                                  y={groundY - 14}
                                  width="34"
                                  height="16"
                                  rx="3"
                                  fill="#FFFFFF"
                                  stroke="#0284C7"
                                  strokeWidth="1"
                                  filter="drop-shadow(0 1px 2px rgba(0,0,0,0.1))"
                                />
                                <text
                                  x={x + 27}
                                  y={groundY - 3}
                                  textAnchor="middle"
                                  fill="#0284C7"
                                  className="font-mono text-[8px] font-bold"
                                >
                                  ▲ +150
                                </text>
                              </g>

                              {/* Step DOWN Button */}
                              <g
                                onClick={() => handleAdjustGroundDelta(b.sideId, -150)}
                                className="cursor-pointer"
                              >
                                <title>Step Ground Level DOWN (-150mm)</title>
                                <rect
                                  x={x + 48}
                                  y={groundY - 14}
                                  width="34"
                                  height="16"
                                  rx="3"
                                  fill="#FFFFFF"
                                  stroke="#D97706"
                                  strokeWidth="1"
                                  filter="drop-shadow(0 1px 2px rgba(0,0,0,0.1))"
                                />
                                <text
                                  x={x + 65}
                                  y={groundY - 3}
                                  textAnchor="middle"
                                  fill="#D97706"
                                  className="font-mono text-[8px] font-bold"
                                >
                                  ▼ -150
                                </text>
                              </g>
                            </g>

                            {/* Bay Dimension Pill on Top */}
                            <rect
                              x={x + bayWidthPx / 2 - (b.isCustom ? 45 : 32)}
                              y={isDrain ? groundY - 24 : groundY - 142}
                              width={b.isCustom ? 90 : 64}
                              height="17"
                              rx="3"
                              fill={b.isCustom ? "#FEF3C7" : "#FFFFFF"}
                              stroke={b.isCustom ? "#D97706" : "#CBD5E1"}
                              strokeWidth={b.isCustom ? "1.5" : "1"}
                            />
                            <text
                              x={x + bayWidthPx / 2}
                              y={isDrain ? groundY - 12 : groundY - 130}
                              textAnchor="middle"
                              fill={b.isCustom ? "#92400E" : "#0F172A"}
                              className="font-mono text-[9px] font-bold"
                            >
                              {b.lengthM.toFixed(1)}m {isDrain ? `UD-${(i + 1).toString().padStart(2, "0")}` : (b.isCustom ? "★ CUST" : "")}
                            </text>

                            {/* Ground RL Text */}
                            <text
                              x={x + bayWidthPx / 2}
                              y={isDrain ? groundY + 98 : groundY + 18}
                              textAnchor="middle"
                              fill="#475569"
                              className="font-mono text-[9px] font-semibold"
                            >
                              {isDrain ? `FGL ${b.groundRLM.toFixed(2)}m · IL ${(b.groundRLM - 1.2).toFixed(2)}m` : `RL ${b.groundRLM.toFixed(2)}m`}
                            </text>

                            {/* Step Delta Text below Ground */}
                            {b.groundDeltaMm !== 0 && (
                              <text
                                x={x + bayWidthPx / 2}
                                y={isDrain ? groundY + 110 : groundY + 31}
                                textAnchor="middle"
                                fill={b.groundDeltaMm < 0 ? "#DC2626" : "#059669"}
                                className="font-mono text-[8px] font-bold"
                              >
                                Step: {b.groundDeltaMm > 0 ? "+" : ""}{b.groundDeltaMm}mm
                              </text>
                            )}
                          </g>
                        );
                      });

                      // Render closing post or outfall terminal at end of visible run
                      const lastBay = displayedBays[displayedBays.length - 1];
                      const closingPost = lastBay && (
                        isDrain ? (
                          <g key="elev-closing-outfall">
                            {/* Precast Catchpit / Outfall Chamber */}
                            <rect
                              x={curStartX - 10}
                              y={(195 - Math.round(lastBay.groundDeltaMm / 10)) - 4}
                              width="26"
                              height="86"
                              rx="2"
                              fill="#334155"
                              stroke="#0F172A"
                              strokeWidth="1.5"
                            />
                            {/* Water discharge aperture */}
                            <rect
                              x={curStartX - 6}
                              y={(195 - Math.round(lastBay.groundDeltaMm / 10)) + 30}
                              width="18"
                              height="28"
                              rx="2"
                              fill="#38BDF8"
                              stroke="#0284C7"
                              strokeWidth="1"
                            />
                            <text
                              x={curStartX + 3}
                              y={(195 - Math.round(lastBay.groundDeltaMm / 10)) + 48}
                              textAnchor="middle"
                              fill="#0F172A"
                              className="font-mono text-[6.5px] font-bold"
                            >
                              OUTFALL
                            </text>
                            <text
                              x={curStartX + 3}
                              y={(195 - Math.round(lastBay.groundDeltaMm / 10)) + 74}
                              textAnchor="middle"
                              fill="#E2E8F0"
                              className="font-mono text-[6.5px] font-bold"
                            >
                              DISCHARGE
                            </text>
                          </g>
                        ) : (
                          <g key="elev-closing-post">
                            <rect
                              x={curStartX - 7}
                              y={(195 - Math.round(lastBay.groundDeltaMm / 10)) - 122}
                              width="14"
                              height="165"
                              rx="1.5"
                              fill={lastBay.isCorner ? "#D97706" : "#1E293B"}
                              stroke="#FBFBF9"
                              strokeWidth="1"
                            />
                            <rect
                              x={curStartX - 17}
                              y={(195 - Math.round(lastBay.groundDeltaMm / 10)) + 38}
                              width="34"
                              height="18"
                              rx="2"
                              fill="#64748B"
                              stroke="#0F172A"
                              strokeWidth="1.2"
                            />
                            <text
                              x={curStartX}
                              y={(195 - Math.round(lastBay.groundDeltaMm / 10)) + 50}
                              textAnchor="middle"
                              fill="#F8FAFC"
                              className="font-mono text-[7px] font-bold pointer-events-none"
                            >
                              PAD
                            </text>
                          </g>
                        )
                      );

                      return (
                        <>
                          {elements}
                          {closingPost}
                        </>
                      );
                    })()}
                  </g>
                </svg>
              );
            })()}
          </div>

          {/* Stepped Elevation Course Inspector with Dynamic Controls */}
          {activeBay && (
            <div className="rounded-xl border border-primary/30 bg-primary/[0.03] p-2.5 font-mono text-xs space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-primary/20 pb-1.5">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-foreground text-xs flex items-center gap-1.5">
                    <Edit3 className="size-3.5 text-primary" /> Elevation Course & Ground Profile for Bay #{activeBay.bayNum} ({activeBay.label}):
                  </span>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setIsElevBayEditorOpen(true)}
                    className="h-6 px-2 text-[10px] font-bold gap-1 bg-background text-primary border-primary/40 hover:bg-primary/10 cursor-pointer shadow-2xs"
                  >
                    <Edit3 className="size-2.5 text-primary" />
                    <span>Open Bay Editor</span>
                  </Button>
                </div>
                {/* Dynamic Quick Step Level Buttons */}
                <div className="flex items-center gap-1">
                  <span className="text-[9.5px] text-muted-foreground font-sans">Quick Step:</span>
                  <button
                    type="button"
                    onClick={() => handleUpdateBayDelta(activeBay.bayNum, activeBay.groundDeltaMm + 150)}
                    className="px-1.5 py-0.5 rounded bg-sky-500/10 text-sky-700 dark:text-sky-300 border border-sky-500/30 text-[9.5px] font-bold hover:bg-sky-500/20 cursor-pointer"
                  >
                    ▲ +150
                  </button>
                  <button
                    type="button"
                    onClick={() => handleUpdateBayDelta(activeBay.bayNum, activeBay.groundDeltaMm - 150)}
                    className="px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/30 text-[9.5px] font-bold hover:bg-amber-500/20 cursor-pointer"
                  >
                    ▼ -150
                  </button>
                  <button
                    type="button"
                    onClick={() => handleUpdateBayDelta(activeBay.bayNum, activeBay.groundDeltaMm + 300)}
                    className="px-1.5 py-0.5 rounded bg-sky-500/10 text-sky-700 dark:text-sky-300 border border-sky-500/30 text-[9.5px] font-bold hover:bg-sky-500/20 cursor-pointer"
                  >
                    ▲ +300
                  </button>
                  <button
                    type="button"
                    onClick={() => handleUpdateBayDelta(activeBay.bayNum, activeBay.groundDeltaMm - 300)}
                    className="px-1.5 py-0.5 rounded bg-rose-500/10 text-rose-700 dark:text-rose-300 border border-rose-500/30 text-[9.5px] font-bold hover:bg-rose-500/20 cursor-pointer"
                  >
                    ▼ -300
                  </button>
                  <button
                    type="button"
                    onClick={() => handleUpdateBayDelta(activeBay.bayNum, 0)}
                    className="px-1.5 py-0.5 rounded bg-muted text-muted-foreground border border-border text-[9.5px] font-bold hover:bg-muted/80 cursor-pointer"
                  >
                    Flat (0)
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-6 gap-2 pt-0.5">
                <div>
                  <span className="block text-[9.5px] text-muted-foreground font-sans">Bay Span (m)</span>
                  <input
                    type="number"
                    step="0.1"
                    min="1"
                    max="15"
                    value={activeBay.lengthM}
                    onChange={e => {
                      const len = Number(e.target.value) || 7.0;
                      handleUpdateBayLength(activeBay.bayNum, len);
                    }}
                    className="h-7 w-full rounded border border-input bg-background px-2 font-bold text-xs"
                  />
                </div>
                <div>
                  <span className="block text-[9.5px] text-muted-foreground font-sans">Step Drop (mm)</span>
                  <input
                    type="number"
                    step="50"
                    value={activeBay.groundDeltaMm}
                    onChange={e => {
                      const d = Number(e.target.value) || 0;
                      handleUpdateBayDelta(activeBay.bayNum, d);
                    }}
                    className="h-7 w-full rounded border border-input bg-background px-2 font-bold text-xs"
                  />
                </div>
                <div>
                  <span className="block text-[9.5px] text-muted-foreground font-sans">Wall Height (mm)</span>
                  <input
                    type="number"
                    step="100"
                    value={defaultHeightMm}
                    onChange={e => onChange({ ...inputs, height: Number(e.target.value) || 2400 })}
                    className="h-7 w-full rounded border border-input bg-background px-2 font-bold text-xs"
                  />
                </div>
                <div>
                  <span className="block text-[9.5px] text-muted-foreground font-sans">Ground RL (m)</span>
                  <input
                    type="number"
                    step="0.1"
                    value={activeBay.groundRLM}
                    onChange={e => {
                      const rl = Number(e.target.value) || 100.0;
                      setSides(prev =>
                        prev.map(s => (s.id === activeBay.sideId ? { ...s, startRLM: rl } : s))
                      );
                    }}
                    className="h-7 w-full rounded border border-input bg-background px-2 font-bold text-xs"
                  />
                </div>
                <div>
                  <span className="block text-[9.5px] text-muted-foreground font-sans">Socket Depth (mm)</span>
                  <input
                    type="number"
                    defaultValue={500}
                    className="h-7 w-full rounded border border-input bg-background px-2 font-bold text-xs"
                  />
                </div>
                <div>
                  <span className="block text-[9.5px] text-muted-foreground font-sans">Coping Cap</span>
                  <select className="h-7 w-full rounded border border-input bg-background px-1.5 text-xs font-semibold cursor-pointer">
                    <option>Precast Coping 150×300mm</option>
                    <option>Chamfered Parapet Cap</option>
                  </select>
                </div>
              </div>

              {/* Stacked Precast Panels & Earth Retaining Tiers Strip with Mirror Sync */}
              <div className="pt-2 border-t border-primary/20 space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] font-bold text-foreground flex items-center gap-1 font-sans">
                      <Layers3 className="size-3 text-primary" /> Stacked Elements for Bay #{activeBay.bayNum} ({activeBayPieces.length} Tiers):
                    </span>
                    <span className="text-[9px] text-muted-foreground font-mono">
                      (Auto-synced with 3D Model, BBS & BOQ)
                    </span>
                  </div>
                  <div className="flex items-center gap-1">
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => handleAddCoursePiece(activeBay.bayNum, "hcs_retaining")}
                      className="h-6 px-2 text-[10px] font-bold gap-1 bg-amber-600 hover:bg-amber-700 text-white shadow-2xs cursor-pointer"
                    >
                      <Plus className="size-2.5" />
                      <span>+ Retaining Wall (HCRW 1.2m)</span>
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => handleAddCoursePiece(activeBay.bayNum, "hcs_wall")}
                      className="h-6 px-2 text-[10px] font-bold gap-1 bg-slate-700 hover:bg-slate-800 text-white shadow-2xs cursor-pointer"
                    >
                      <Plus className="size-2.5" />
                      <span>+ Wall Panel (HCS 1.2m)</span>
                    </Button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {activeBayPieces.map((p, pIdx) => {
                    const isRet = p.isRetaining || p.type === "hcs_retaining";
                    const isCoping = p.type === "coping_beam" || p.name.toLowerCase().includes("coping");
                    return (
                      <div
                        key={p.id || `piece-chip-${pIdx}`}
                        className={cn(
                          "flex items-center gap-1 px-2 py-1 rounded border text-[10px] font-mono font-medium shadow-2xs",
                          isRet
                            ? "bg-amber-500/10 border-amber-500/30 text-amber-800 dark:text-amber-200"
                            : isCoping
                            ? "bg-slate-200 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200"
                            : "bg-primary/5 border-primary/20 text-foreground"
                        )}
                      >
                        <span className="font-bold">
                          {isRet ? "🛡️ Retaining" : isCoping ? "🏛️ Coping" : `🧱 Tier ${pIdx + 1}`}
                        </span>
                        <span className="text-muted-foreground">·</span>
                        <span className="truncate max-w-[140px]">{p.name}</span>
                        <span className="text-[9px] opacity-75">({p.height || 1200}mm)</span>
                        <button
                          type="button"
                          onClick={() => handleDeleteCoursePiece(activeBay.bayNum, pIdx)}
                          className="ml-1 text-muted-foreground hover:text-rose-600 transition-colors cursor-pointer"
                          title="Remove tier"
                        >
                          <Trash2 className="size-3" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: STEPPED ELEVATION BAY & COURSE EDITOR */}
      {/* ========================================================================= */}
      {isElevBayEditorOpen && activeBay && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-3 animate-in fade-in duration-200">
          <div className="w-full max-w-xl rounded-xl border border-border bg-card p-4 shadow-2xl space-y-3 max-h-[90vh] overflow-y-auto">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-border pb-2.5">
              <div className="flex items-center gap-2">
                <div className="grid size-8 place-items-center rounded-lg bg-primary/10 text-primary">
                  <Mountain className="size-4" />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-foreground flex items-center gap-1.5">
                    Edit Stepped Elevation — Bay #{activeBay.bayNum} ({activeBay.sideName})
                  </h3>
                  <p className="text-[11px] text-muted-foreground font-mono">
                    Span: {activeBay.lengthM.toFixed(1)}m · Ground Level: {activeBay.groundRLM}m · Step: {activeBay.groundDeltaMm}mm
                  </p>
                </div>
              </div>
              <Button
                size="icon"
                variant="ghost"
                onClick={() => setIsElevBayEditorOpen(false)}
                className="size-7 rounded-md cursor-pointer"
              >
                <X className="size-4" />
              </Button>
            </div>

            {/* Quick Bay Navigation */}
            <div className="flex items-center justify-between bg-muted/40 p-1.5 rounded-lg border border-border text-xs">
              <Button
                size="sm"
                variant="outline"
                disabled={selectedBayIdx <= 0}
                onClick={() => setSelectedBayIdx(prev => Math.max(0, prev - 1))}
                className="h-6.5 px-2 text-[10.5px] gap-1 cursor-pointer"
              >
                <ChevronLeft className="size-3" /> Prev Bay
              </Button>
              <span className="font-mono text-xs font-bold text-foreground">
                Bay #{activeBay.bayNum} of {generatedBays.length}
              </span>
              <Button
                size="sm"
                variant="outline"
                disabled={selectedBayIdx >= generatedBays.length - 1}
                onClick={() => setSelectedBayIdx(prev => Math.min(generatedBays.length - 1, prev + 1))}
                className="h-6.5 px-2 text-[10.5px] gap-1 cursor-pointer"
              >
                Next Bay <ChevronRight className="size-3" />
              </Button>
            </div>

            {/* Section 1: Modular Bay Span / Length */}
            <div className="rounded-lg border border-border bg-muted/20 p-3 space-y-2">
              <span className="text-xs font-bold text-foreground flex items-center gap-1.5">
                <Ruler className="size-3.5 text-primary" /> 1. Modular Bay Span & Length
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {[3.0, 5.0, 6.0, 6.82, 7.0].map(span => (
                  <button
                    key={span}
                    type="button"
                    onClick={() => handleUpdateBayLength(activeBay.bayNum, span)}
                    className={cn(
                      "px-2.5 py-1 rounded text-xs font-mono font-bold border transition-colors cursor-pointer",
                      Math.abs(activeBay.lengthM - span) < 0.05
                        ? "bg-primary text-primary-foreground border-primary shadow-xs"
                        : "bg-background text-foreground border-border hover:bg-muted"
                    )}
                  >
                    {span}m {span === 3 ? "(Compact)" : span === 5 ? "(Standard)" : span >= 6.82 ? "(Standard HCS)" : "(Custom)"}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2 pt-1">
                <span className="text-[11px] text-muted-foreground whitespace-nowrap">Custom Length (m):</span>
                <input
                  type="number"
                  step="0.05"
                  min="1"
                  max="15"
                  value={activeBay.lengthM}
                  onChange={e => {
                    const val = Number(e.target.value) || 7.0;
                    handleUpdateBayLength(activeBay.bayNum, val);
                  }}
                  className="h-7 w-28 rounded border border-input bg-background px-2 font-mono text-xs font-bold"
                />
                <span className="text-[11px] font-mono text-muted-foreground">
                  ({Math.round(activeBay.lengthM * 1000)} mm)
                </span>
              </div>
            </div>

            {/* Section 2: Ground Step Level & Slope */}
            <div className="rounded-lg border border-border bg-muted/20 p-3 space-y-2">
              <span className="text-xs font-bold text-foreground flex items-center gap-1.5">
                <Mountain className="size-3.5 text-primary" /> 2. Ground Step Level & Delta
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { label: "Flat (0mm)", val: 0 },
                  { label: "▼ -150mm Step", val: -150 },
                  { label: "▼ -300mm Step", val: -300 },
                  { label: "▼ -450mm Step", val: -450 },
                  { label: "▲ +150mm Step", val: 150 },
                  { label: "▲ +300mm Step", val: 300 },
                ].map(item => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => handleUpdateBayDelta(activeBay.bayNum, item.val)}
                    className={cn(
                      "px-2.5 py-1 rounded text-xs font-mono font-bold border transition-colors cursor-pointer",
                      activeBay.groundDeltaMm === item.val
                        ? "bg-primary text-primary-foreground border-primary shadow-xs"
                        : "bg-background text-foreground border-border hover:bg-muted"
                    )}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-2 pt-1">
                <div>
                  <span className="block text-[10.5px] text-muted-foreground">Exact Step Delta (mm):</span>
                  <input
                    type="number"
                    step="25"
                    value={activeBay.groundDeltaMm}
                    onChange={e => {
                      const d = Number(e.target.value) || 0;
                      handleUpdateBayDelta(activeBay.bayNum, d);
                    }}
                    className="h-7 w-full rounded border border-input bg-background px-2 font-mono text-xs font-bold"
                  />
                </div>
                <div>
                  <span className="block text-[10.5px] text-muted-foreground">Ground Level RL (m):</span>
                  <input
                    type="number"
                    step="0.05"
                    value={activeBay.groundRLM}
                    onChange={e => {
                      const rl = Number(e.target.value) || 100.0;
                      const next = sides.map(s => (s.id === activeBay.sideId ? { ...s, startRLM: rl } : s));
                      updateSidesAtomic(next);
                    }}
                    className="h-7 w-full rounded border border-input bg-background px-2 font-mono text-xs font-bold"
                  />
                </div>
              </div>
              <div className="pt-1 flex flex-wrap items-center justify-between gap-1 border-t border-border/80">
                <span className="text-[10px] text-muted-foreground">Cascade step to remainder of side:</span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => handleCascadeBayDelta(activeBay.bayNum, -150)}
                    className="px-2 py-0.5 rounded bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/30 text-[10px] font-bold hover:bg-amber-500/20 cursor-pointer"
                  >
                    Cascade -150mm/bay
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCascadeBayDelta(activeBay.bayNum, -300)}
                    className="px-2 py-0.5 rounded bg-rose-500/10 text-rose-700 dark:text-rose-300 border border-rose-500/30 text-[10px] font-bold hover:bg-rose-500/20 cursor-pointer"
                  >
                    Cascade -300mm/bay
                  </button>
                </div>
              </div>
            </div>

            {/* Section 3: Foundation & Footing for Stepped Terrain */}
            <div className="rounded-lg border border-border bg-muted/20 p-3 space-y-2">
              <span className="text-xs font-bold text-foreground flex items-center gap-1.5">
                <Layers className="size-3.5 text-primary" /> 3. Foundation Socket & Footing Spec
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                <div>
                  <span className="block text-[10.5px] text-muted-foreground">Footing Type:</span>
                  <select
                    className="h-7 w-full rounded border border-input bg-background px-2 text-xs font-semibold cursor-pointer"
                    value={(activeBaySpec?.footing as any)?.type || "centric"}
                    onChange={e => handleUpdateBayFooting(activeBay.bayNum, { type: e.target.value })}
                  >
                    <option value="centric">Centric Pocket Footing (PF-2500x1250x200mm)</option>
                    <option value="eccentric">Eccentric L-Profile Boundary Footing</option>
                    <option value="stepped">Precast Stepped Pocket Footing Pad</option>
                  </select>
                </div>
                <div>
                  <span className="block text-[10.5px] text-muted-foreground">Pocket Socket Depth:</span>
                  <input
                    type="number"
                    value={activeBaySpec?.footing?.socketDepth ?? 500}
                    step="50"
                    min="300"
                    max="1500"
                    onChange={e => handleUpdateBayFooting(activeBay.bayNum, { socketDepth: Number(e.target.value) || 500 })}
                    className="h-7 w-full rounded border border-input bg-background px-2 font-mono text-xs font-bold"
                  />
                </div>
              </div>
            </div>

            {/* Section 4: Precast Course Tiers & Retaining Wall Stack */}
            <div className="rounded-lg border border-border bg-muted/20 p-3 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <span className="text-xs font-bold text-foreground flex items-center gap-1.5">
                  <Layers3 className="size-3.5 text-primary" /> 4. Precast Course Tiers & Earth Retaining Stack
                </span>
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => handleAddCoursePiece(activeBay.bayNum, "hcs_retaining")}
                    className="h-6.5 px-2.5 text-[10.5px] font-bold gap-1 bg-amber-600 hover:bg-amber-700 text-white shadow-2xs cursor-pointer"
                  >
                    <Plus className="size-3" />
                    <span>+ Retaining Wall (HCRW 1.2m)</span>
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => handleAddCoursePiece(activeBay.bayNum, "hcs_wall")}
                    className="h-6.5 px-2.5 text-[10.5px] font-bold gap-1 bg-slate-700 hover:bg-slate-800 text-white shadow-2xs cursor-pointer"
                  >
                    <Plus className="size-3" />
                    <span>+ Wall Panel (HCS 1.2m)</span>
                  </Button>
                </div>
              </div>

              <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                {activeBayPieces.map((p, pIdx) => {
                  const isRet = p.isRetaining || p.type === "hcs_retaining";
                  const isCoping = p.type === "coping_beam" || p.name.toLowerCase().includes("coping");
                  return (
                    <div
                      key={p.id || `modal-tier-${pIdx}`}
                      className={cn(
                        "flex items-center justify-between p-2 rounded-lg border text-xs font-mono shadow-2xs transition-all",
                        isRet
                          ? "bg-amber-500/10 border-amber-500/30 text-amber-900 dark:text-amber-100"
                          : isCoping
                          ? "bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100"
                          : "bg-background border-border text-foreground"
                      )}
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className={cn(
                            "px-1.5 py-0.5 rounded text-[9.5px] font-bold uppercase tracking-wider",
                            isRet
                              ? "bg-amber-600 text-white"
                              : isCoping
                              ? "bg-slate-600 text-white"
                              : "bg-primary/20 text-primary"
                          )}
                        >
                          {isRet ? "Subgrade Retaining" : isCoping ? "Top Coping" : `Course Tier ${pIdx + 1}`}
                        </span>
                        <div>
                          <p className="font-bold text-[11px] leading-tight">{p.name}</p>
                          <p className="text-[10px] text-muted-foreground font-sans">
                            {p.width || Math.round(activeBay.lengthM * 1000)}mm span × {p.height || 1200}mm height × {p.thickness || 120}mm thick · {p.grade || "M40"}
                          </p>
                        </div>
                      </div>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        onClick={() => handleDeleteCoursePiece(activeBay.bayNum, pIdx)}
                        className="size-7 rounded text-muted-foreground hover:text-rose-600 hover:bg-rose-500/10 cursor-pointer"
                        title="Delete tier from bay"
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Footer */}
            <div className="flex items-center justify-between border-t border-border pt-2.5">
              <span className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400 font-semibold flex items-center gap-1">
                <span className="size-1.5 rounded-full bg-emerald-500 animate-pulse inline-block" />
                3D Model & Stepped Elevation auto-synced
              </span>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setIsElevBayEditorOpen(false)}
                  className="h-7 px-3 text-xs cursor-pointer"
                >
                  Close
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    toast.success(`Autosaved & synchronized Bay #${activeBay.bayNum} with 3D Model, Stepped Elevation, BBS & BOQ!`);
                  }}
                  className="h-7 px-2.5 text-xs font-semibold gap-1 cursor-pointer"
                >
                  <Save className="size-3 text-primary" /> Save Changes
                </Button>
                <Button
                  size="sm"
                  variant="default"
                  onClick={() => {
                    setIsElevBayEditorOpen(false);
                    toast.success(`Autosaved & synchronized Bay #${activeBay.bayNum} with 3D Model, Stepped Elevation, BBS & BOQ!`);
                  }}
                  className="h-7 px-3 text-xs font-bold gap-1 bg-primary text-primary-foreground shadow-xs cursor-pointer hover:bg-primary/90"
                >
                  <Check className="size-3.5" />
                  <span>Done</span>
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: MANUAL BAY POSITION & LENGTHS EDITOR */}
      {/* ========================================================================= */}
      {manualModalSide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-3 animate-in fade-in duration-200">
          <div className="w-full max-w-xl rounded-lg border border-border bg-card p-3.5 shadow-2xl space-y-2.5 max-h-[88vh] overflow-y-auto">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-border pb-2">
              <div className="flex items-center gap-2">
                <div className="grid size-7 place-items-center rounded-md bg-primary/10 text-primary">
                  <Sliders className="size-3.5" />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-foreground">
                    Manual Bay Position & Sequence Editor
                  </h3>
                  <p className="text-[11px] text-muted-foreground font-mono">
                    {manualModalSide.name} · Total: {manualModalSide.lengthM}m · Std Slab: {manualModalSide.standardSlabM}m
                  </p>
                </div>
              </div>
              <Button
                size="icon"
                variant="ghost"
                onClick={() => setManualModalSideId(null)}
                className="size-7 rounded-md cursor-pointer"
              >
                <X className="size-3.5" />
              </Button>
            </div>

            {/* Mode selection tabs */}
            <div className="flex items-center gap-1.5 rounded-md bg-muted/50 p-0.5 font-mono text-xs">
              <button
                type="button"
                onClick={() => setManualEditorTab("position")}
                className={cn(
                  "flex-1 rounded py-1 font-bold text-xs transition-colors cursor-pointer",
                  manualEditorTab === "position"
                    ? "bg-background text-primary shadow-2xs"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                📍 Remainder Placement (Pick Bay #)
              </button>
              <button
                type="button"
                onClick={() => setManualEditorTab("lengths")}
                className={cn(
                  "flex-1 rounded py-1 font-bold text-xs transition-colors cursor-pointer",
                  manualEditorTab === "lengths"
                    ? "bg-background text-primary shadow-2xs"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                📏 Custom Bay Lengths (Manual Meters)
              </button>
            </div>

            {/* Tab 1: Position Placement */}
            {manualEditorTab === "position" && (() => {
              const numStd = Math.floor(manualModalSide.lengthM / manualModalSide.standardSlabM);
              const rem = Number((manualModalSide.lengthM - numStd * manualModalSide.standardSlabM).toFixed(2));
              const totalBays = numStd + (rem > 0.05 ? 1 : 0);

              return (
                <div className="space-y-2.5">
                  <p className="text-[11px] text-muted-foreground">
                    Choose which bay index will house the custom makeup piece ({rem.toFixed(2)}m) along the run:
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                    {Array.from({ length: totalBays }).map((_, bI) => {
                      const bayNum = bI + 1;
                      const isSelected = manualDraftTargetBay === bayNum;
                      return (
                        <div
                          key={bayNum}
                          onClick={() => setManualDraftTargetBay(bayNum)}
                          className={cn(
                            "rounded-md border p-2 font-mono text-xs cursor-pointer transition-all",
                            isSelected
                              ? "border-primary bg-primary/10 shadow-2xs ring-1 ring-primary/30"
                              : "border-border bg-card hover:bg-muted/40"
                          )}
                        >
                          <div className="flex items-center justify-between mb-1">
                            <span className="font-bold text-foreground text-xs">Bay #{bayNum}</span>
                            {isSelected && (
                              <span className="rounded bg-primary text-primary-foreground px-1 py-0.2 text-[8.5px] font-bold">
                                SEL
                              </span>
                            )}
                          </div>
                          <div className="text-[10.5px]">
                            {isSelected ? (
                              <span className="font-bold text-amber-600">
                                {rem.toFixed(2)}m (Custom)
                              </span>
                            ) : (
                              <span className="text-muted-foreground">
                                {manualModalSide.standardSlabM}m (Std)
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Sequence Visual Preview */}
                  <div className="rounded-md border border-border bg-muted/20 p-2 space-y-1 font-mono text-xs">
                    <span className="text-[10.5px] font-bold text-foreground block">
                      Resulting Bay Breakdown:
                    </span>
                    <div className="flex flex-wrap items-center gap-1 text-[11px]">
                      {Array.from({ length: totalBays }).map((_, bI) => {
                        const bayNum = bI + 1;
                        const isCust = manualDraftTargetBay === bayNum;
                        return (
                          <React.Fragment key={bayNum}>
                            <span
                              className={cn(
                                "rounded px-1.5 py-0.5 font-bold",
                                isCust
                                  ? "bg-amber-500 text-white"
                                  : "bg-muted text-foreground border border-border"
                              )}
                            >
                              Bay {bayNum}: {isCust ? `${rem.toFixed(1)}m (Cust)` : `${manualModalSide.standardSlabM}m`}
                            </span>
                            {bayNum < totalBays && <span className="text-muted-foreground">+</span>}
                          </React.Fragment>
                        );
                      })}
                      <span className="font-bold text-primary ml-1">= {manualModalSide.lengthM}m</span>
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* Tab 2: Manual Bay Lengths */}
            {manualEditorTab === "lengths" && (() => {
              const sum = manualDraftLengths.reduce((a, b) => a + b, 0);
              const diff = Number((sum - manualModalSide.lengthM).toFixed(2));
              const isMatch = Math.abs(diff) < 0.05;

              return (
                <div className="space-y-2.5 font-mono text-xs">
                  <div className="flex items-center justify-between">
                    <p className="text-[11px] text-muted-foreground font-sans">
                      Specify the exact length in meters for each individual bay:
                    </p>
                    <div className="flex items-center gap-1">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          const n = manualDraftLengths.length || 4;
                          const avg = Number((manualModalSide.lengthM / n).toFixed(2));
                          const newL = Array(n).fill(avg);
                          newL[n - 1] = Number((manualModalSide.lengthM - avg * (n - 1)).toFixed(2));
                          setManualDraftLengths(newL);
                        }}
                        className="h-6 text-[10px] px-1.5 cursor-pointer"
                      >
                        Divide Evenly
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setManualDraftLengths(prev => [...prev, manualModalSide.standardSlabM]);
                        }}
                        className="h-6 text-[10px] px-1.5 gap-1 cursor-pointer"
                      >
                        <Plus className="size-3" /> Add Bay
                      </Button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                    {manualDraftLengths.map((len, bI) => {
                      const isCust = Math.abs(len - manualModalSide.standardSlabM) > 0.05;
                      return (
                        <div
                          key={bI}
                          className="rounded-md border border-border bg-card p-2 space-y-1"
                        >
                          <div className="flex items-center justify-between text-[10.5px]">
                            <span className="font-bold text-foreground">Bay #{bI + 1}</span>
                            {isCust ? (
                              <span className="rounded bg-amber-500/20 text-amber-700 text-[8.5px] px-1 font-bold">
                                CUSTOM
                              </span>
                            ) : (
                              <span className="text-[8.5px] text-muted-foreground font-sans">STD</span>
                            )}
                          </div>
                          <div className="flex items-center gap-1">
                            <input
                              type="number"
                              step="0.1"
                              min="1"
                              value={len}
                              onChange={e => {
                                const val = Math.max(0.5, Number(e.target.value) || 0.5);
                                setManualDraftLengths(prev =>
                                  prev.map((l, idx) => (idx === bI ? val : l))
                                );
                              }}
                              className="h-6.5 w-full rounded border border-input bg-background px-1.5 font-bold text-xs"
                            />
                            <span className="text-[10.5px] text-muted-foreground">m</span>
                            {manualDraftLengths.length > 1 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setManualDraftLengths(prev => prev.filter((_, idx) => idx !== bI))
                                }
                                className="text-danger hover:opacity-80 p-0.5 cursor-pointer"
                              >
                                <Trash2 className="size-3" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Length Validator Banner */}
                  <div
                    className={cn(
                      "flex items-center justify-between rounded-md border p-2 text-xs font-mono",
                      isMatch
                        ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700"
                        : "border-warning/40 bg-warning/10 text-warning"
                    )}
                  >
                    <div className="flex items-center gap-1.5 text-xs">
                      {isMatch ? (
                        <CheckCircle2 className="size-3.5 text-emerald-600 shrink-0" />
                      ) : (
                        <AlertTriangle className="size-3.5 text-warning shrink-0" />
                      )}
                      <span>
                        Total: <strong>{sum.toFixed(2)}m</strong> / Target:{" "}
                        <strong>{manualModalSide.lengthM.toFixed(2)}m</strong>
                      </span>
                    </div>
                    <span className="text-[11px]">
                      {isMatch ? (
                        "Exact match! (Boundary satisfied)"
                      ) : (
                        <span>
                          Diff: {diff > 0 ? `+${diff.toFixed(2)}m` : `${diff.toFixed(2)}m`}
                        </span>
                      )}
                    </span>
                  </div>
                </div>
              );
            })()}

            {/* Footer */}
            <div className="flex items-center justify-end gap-1.5 border-t border-border pt-2.5">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setManualModalSideId(null)}
                className="h-7 px-2.5 text-xs cursor-pointer"
              >
                Cancel
              </Button>
              <Button
                size="sm"
                onClick={handleApplyManualEditor}
                className="h-7 px-2.5 text-xs gap-1.5 bg-primary text-primary-foreground font-bold shadow-2xs cursor-pointer"
              >
                <Check className="size-3.5" /> Apply Settings
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* End-to-End Conclusion & Zero-Variance Data Parity Audit Modal */}
      <DataParityConclusionModal
        isOpen={isParityAuditOpen}
        onClose={() => setIsParityAuditOpen(false)}
        module={m}
        inputs={inputs}
        run={activeRun}
        enquiryId={initialEnquiryId}
        onNavigateTab={onNavigateStep ? (tab => onNavigateStep(tab as any)) : undefined}
      />
    </div>
  );
}
