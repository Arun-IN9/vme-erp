import React, { useState, useMemo, useEffect } from "react";
import {
  Calculator,
  Download,
  Printer,
  Sparkles,
  ArrowRight,
  TrendingUp,
  Percent,
  Layers,
  Building2,
  CheckCircle2,
  Shield,
  Anchor,
  Box,
  Truck,
  HardHat,
  Search,
  Filter,
  FileSpreadsheet,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { xlsx, type XlsxSheet } from "@/lib/xlsx";
import { download } from "@/components/model-view";
import { barWeight, type ProductModule, type Inputs, type Run } from "@/lib/engine";
import { buildQuotationElementItems } from "@/lib/products/quote-element-builder";
import type { BaySpec, PanelPiece } from "@/lib/products/wall-catalog";
import { cutLength } from "@/lib/shapes";
import {
  saveEnquiryTopographySurvey,
  getEnquiryTopographySurvey,
  listAllEnquirySurveys,
  fetchAvailableEnquiries,
  getCachedEnquiriesSync,
  ensureSalesEnquiryExists,
  ENQUIRIES_UPDATED_EVENT,
  type MaterialWorkout,
  type BoundarySideSpec,
  type GeneratedBay,
  type EnquiryOption,
} from "@/lib/topography-survey-db";

export interface BoqRateAnalysisProps {
  module: ProductModule;
  inputs: Inputs;
  run: Run;
  project?: any;
  enquiryId?: string;
  onNavigateTab?: (tab: string) => void;
  onChangeInputs?: (inputs: Inputs) => void;
}

export interface BoqElementLine {
  id: string;
  itemNo: string;
  mark: string;
  name: string;
  category: "Column" | "Wall Panel" | "Retaining Panel" | "Coping Beam" | "Footing";
  lengthMm: number;
  widthMm: number;
  heightMm: number;
  qty: number;
  grade: string;
  unitConcreteM3: number;
  totalConcreteM3: number;
  unitSteelKg: number;
  totalSteelKg: number;
  steelIntensityKgM3: number;
  unitWeightTonnes: number;
  totalWeightTonnes: number;
  unitCostInr: number;
  totalCostInr: number;
  rebarSpec: string;
}

export interface GroupSummary {
  category: "Column" | "Wall Panel" | "Retaining Panel" | "Coping Beam" | "Footing";
  title: string;
  grade: string;
  elements: BoqElementLine[];
  totalQty: number;
  totalConcreteM3: number;
  totalSteelKg: number;
  totalWeightTonnes: number;
  totalCostInr: number;
}

export function BoqRateAnalysis({
  module: m,
  inputs,
  run: r,
  project,
  enquiryId: propEnquiryId,
  onNavigateTab,
  onChangeInputs,
}: BoqRateAnalysisProps) {
  // Live editable rate settings
  const [concreteM45Rate, setConcreteM45Rate] = useState(7800);
  const [concreteM40Rate, setConcreteM40Rate] = useState(7200);
  const [concreteM35Rate, setConcreteM35Rate] = useState(6800);
  const [concreteM30Rate, setConcreteM30Rate] = useState(6400);
  const [steelRebarRate, setSteelRebarRate] = useState(72); // ₹/kg Fe500D
  const [pcStrandsRate, setPcStrandsRate] = useState(85); // ₹/kg 9.5mm PC Strands
  const [mouldAmortRate, setMouldAmortRate] = useState(380); // ₹/m² formwork
  const [labourRatePerM3, setLabourRatePerM3] = useState(950); // ₹/m³ casting & curing
  const [accessoriesRatePerElem, setAccessoriesRatePerElem] = useState(350); // ₹/element inserts & grout

  // Transport & Contractor Margin
  const [transportPerTonne, setTransportPerTonne] = useState(650); // ₹/tonne freight allowance
  const [profitMarginPct, setProfitMarginPct] = useState(15); // % contractor markup

  // Enquiry linkage state (Instant 0ms initial render from synchronous cache)
  const [enquiries, setEnquiries] = useState<EnquiryOption[]>(() => getCachedEnquiriesSync());
  const [selectedEnquiryId, setSelectedEnquiryId] = useState<string>(
    propEnquiryId || (inputs["enquiryId"] as string) || ""
  );
  const [customEnquiryNo, setCustomEnquiryNo] = useState<string>("");
  const [isGeneratingQuote, setIsGeneratingQuote] = useState(false);

  // Load available enquiries on mount and listen to updates
  useEffect(() => {
    let isMounted = true;
    fetchAvailableEnquiries().then(list => {
      if (!isMounted) return;
      setEnquiries(list);
      if (!selectedEnquiryId && propEnquiryId) {
        const match = list.find((e) => e.id === propEnquiryId || e.enquiry_no === propEnquiryId);
        if (match) setSelectedEnquiryId(match.id);
      }
    });

    const handleSync = () => {
      if (!isMounted) return;
      setEnquiries(getCachedEnquiriesSync());
    };

    window.addEventListener("storage", handleSync);
    window.addEventListener(ENQUIRIES_UPDATED_EVENT, handleSync);
    return () => {
      isMounted = false;
      window.removeEventListener("storage", handleSync);
      window.removeEventListener(ENQUIRIES_UPDATED_EVENT, handleSync);
    };
  }, [propEnquiryId, selectedEnquiryId]);

  // Geometry dimensions from configurator inputs
  const wallHeightMm = Number(inputs["height"]) || 2400;
  const wallLengthMm = Number(inputs["length"]) || Number(inputs["run"]) || 70000;
  const wallSpacingMm = Number(inputs["spacing"]) || 7000;
  const panelThk = Number(inputs["thickness"]) || Number(inputs["wallT"]) || 120;

  // Extract bays from baysConfig or generate standard bays
  const bays = useMemo<BaySpec[]>(() => {
    if (inputs["baysConfig"]) {
      try {
        const parsed = JSON.parse(String(inputs["baysConfig"]));
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      } catch {}
    }
    const count = Math.max(1, Math.round(wallLengthMm / wallSpacingMm));
    return Array.from({ length: count }, (_, idx) => ({
      id: `bay-${idx + 1}`,
      length: wallSpacingMm,
      angle: 0,
      groundDelta: 0,
      isGate: false,
      hasRetaining: false,
      wallTiers: Math.round(wallHeightMm / 600),
      panelType: "hcs" as const,
      hasCoping: true,
      pieces: [],
      post: { type: "h-col" as const, width: 250, depth: 350, extraHeight: 0 },
      footing: { length: 2500, width: 1250, thickness: 200, socketDepth: 500, depthBelowGround: 1200 },
    }));
  }, [inputs, wallHeightMm, wallLengthMm, wallSpacingMm]);

  const surveyData: { sides?: BoundarySideSpec[]; surveyPoints?: any[] } | null = useMemo(() => {
    try {
      if (inputs?.surveyPointsConfig || inputs?.sidesConfig) {
        return {
          surveyPoints: inputs?.surveyPointsConfig ? JSON.parse(String(inputs.surveyPointsConfig)) : [],
          sides: inputs?.sidesConfig ? JSON.parse(String(inputs.sidesConfig)) : [],
        };
      }
    } catch {}
    return null;
  }, [inputs]);

  // Compute Element-wise BOQ lines grouped by category
  const { allLines, groups, totals } = useMemo(() => {
    const lines: BoqElementLine[] = [];
    const totalBays = bays.length;
    const postCount = totalBays + 1;
    const footingCount = totalBays + 1;
    const configuredPostH = Number(inputs["postHeight"]);
    const colH = configuredPostH > 0 ? configuredPostH : wallHeightMm + 1000; // embedded + socket depth

    // Extract pieces across all bays
    const bayPieceList = bays.flatMap((b, bIdx) => {
      if (b.pieces && b.pieces.length > 0) return b.pieces.map(p => ({ bay: b, piece: p }));
      const fallbackPieces: { bay: BaySpec; piece: PanelPiece }[] = [];
      if ((b.groundDelta || 0) <= -250 || b.hasRetaining) {
        fallbackPieces.push({
          bay: b,
          piece: {
            id: `p-${bIdx + 1}-ret`,
            type: "hcs_retaining",
            name: "HCS Retaining Panel (HCRW)",
            width: b.length || wallSpacingMm,
            height: 1200,
            thickness: 150,
            grade: "M40",
            isRetaining: true,
          },
        });
      }
      fallbackPieces.push({
        bay: b,
        piece: {
          id: `p-${bIdx + 1}-wall`,
          type: "hcs_wall",
          name: `Prestressed HCS Wall Panel (${((b.length || wallSpacingMm) / 1000).toFixed(1)}m)`,
          width: b.length || wallSpacingMm,
          height: 1200,
          thickness: panelThk,
          grade: "M40",
          isRetaining: false,
        },
      });
      if (b.hasCoping !== false) {
        fallbackPieces.push({
          bay: b,
          piece: {
            id: `p-${bIdx + 1}-coping`,
            type: "coping_beam",
            name: `Precast Coping Cap Beam (${((b.length || wallSpacingMm) / 1000).toFixed(1)}m)`,
            width: b.length || wallSpacingMm,
            height: 150,
            thickness: 300,
            grade: "M30",
            isRetaining: false,
          },
        });
      }
      return fallbackPieces;
    });

    // Canonical steel quantities directly from r.bars (Single Source of Truth)
    const colBars = (r.bars || []).filter(b => b.element.toLowerCase().includes("col") || b.mark.startsWith("HC") || b.mark.startsWith("GC") || b.mark.startsWith("AC") || b.element === "Post");
    const colTotalSteel = colBars.reduce((s, b) => s + barWeight(b), 0);
    const unitPostSteelKg = postCount > 0 && colTotalSteel > 0 ? Number((colTotalSteel / postCount).toFixed(2)) : 33.74;

    const ftgBars = (r.bars || []).filter(b => b.element.toLowerCase().includes("footing") || b.mark.startsWith("PF") || b.mark.startsWith("F"));
    const ftgTotalSteel = ftgBars.reduce((s, b) => s + barWeight(b), 0);
    const unitFtgSteelKg = footingCount > 0 && ftgTotalSteel > 0 ? Number((ftgTotalSteel / footingCount).toFixed(2)) : 41.08;

    const retBars = (r.bars || []).filter(b => b.element.toLowerCase().includes("retaining") || b.mark.startsWith("RW"));
    const retTotalSteel = retBars.reduce((s, b) => s + barWeight(b), 0);

    const copBars = (r.bars || []).filter(b => b.element.toLowerCase().includes("coping") || b.mark.startsWith("CW"));
    const copTotalSteel = copBars.reduce((s, b) => s + barWeight(b), 0);

    const panelBars = (r.bars || []).filter(b => (b.element.toLowerCase().includes("panel") || b.element.toLowerCase().includes("wall")) && !b.element.toLowerCase().includes("retaining") && (b.mark.startsWith("HW") || b.mark.startsWith("WP") || b.mark.startsWith("CP")));
    const panelTotalSteel = panelBars.reduce((s, b) => s + barWeight(b), 0);

    // 1. COLUMNS & POSTS (Group 1)
    const cornerBays = bays.filter(b => (b.angle || 0) !== 0);
    const standardPostCount = Math.max(0, postCount - cornerBays.length);

    if (standardPostCount > 0) {
      const postL = 250;
      const postW = 350;
      const postH = colH;
      const postVol = Number(((postL * postW * postH) / 1e9).toFixed(3));
      const postSteelKg = unitPostSteelKg;
      const postWeightT = Number((postVol * 2.45).toFixed(2));
      const postCost = Math.round(
        postVol * concreteM45Rate + postSteelKg * steelRebarRate + postVol * labourRatePerM3 + accessoriesRatePerElem
      );

      lines.push({
        id: "boq-col-std",
        itemNo: "1.1",
        mark: "HC-2535-STD",
        name: `Precast H-Column / Boundary Post (${postL}×${postW}mm)`,
        category: "Column",
        lengthMm: postL,
        widthMm: postW,
        heightMm: postH,
        qty: standardPostCount,
        grade: "M45",
        unitConcreteM3: postVol,
        totalConcreteM3: Number((postVol * standardPostCount).toFixed(2)),
        unitSteelKg: Math.round(postSteelKg),
        totalSteelKg: Math.round(postSteelKg * standardPostCount),
        steelIntensityKgM3: Math.round(postSteelKg / postVol),
        unitWeightTonnes: postWeightT,
        totalWeightTonnes: Number((postWeightT * standardPostCount).toFixed(1)),
        unitCostInr: postCost,
        totalCostInr: postCost * standardPostCount,
        rebarSpec: "8×T12 Vertical Bars + T8@150 Ties (Fe500D)",
      });
    }

    if (cornerBays.length > 0) {
      const cL = 300;
      const cW = 350;
      const cH = colH;
      const cVol = Number(((cL * cW * cH) / 1e9).toFixed(3));
      // Exact corner column steel: 8-T16 vertical + T8@150 links
      const cMain = 8 * ((cH - 60) / 1000) * ((16 * 16) / 162);
      const cTieCount = Math.max(2, Math.floor((cH - 60) / 150) + 1);
      const cTieLenM = cutLength("M_T1", { A: 80, B: cL - 50, C: cW - 50, D: cL - 50, E: cW - 50 }, 8) / 1000;
      const cTieWeight = cTieCount * cTieLenM * ((8 * 8) / 162);
      const cSteelKg = Number((cMain + cTieWeight).toFixed(2));
      const cWeightT = Number((cVol * 2.45).toFixed(2));
      const cCost = Math.round(
        cVol * concreteM45Rate + cSteelKg * steelRebarRate + cVol * labourRatePerM3 + accessoriesRatePerElem * 1.5
      );

      lines.push({
        id: "boq-col-cnr",
        itemNo: "1.2",
        mark: "CC-3035-CNR",
        name: `Precast Corner / Deflection Junction Column (${cL}×${cW}mm)`,
        category: "Column",
        lengthMm: cL,
        widthMm: cW,
        heightMm: cH,
        qty: cornerBays.length,
        grade: "M45",
        unitConcreteM3: cVol,
        totalConcreteM3: Number((cVol * cornerBays.length).toFixed(2)),
        unitSteelKg: Math.round(cSteelKg),
        totalSteelKg: Math.round(cSteelKg * cornerBays.length),
        steelIntensityKgM3: Math.round(cSteelKg / cVol),
        unitWeightTonnes: cWeightT,
        totalWeightTonnes: Number((cWeightT * cornerBays.length).toFixed(1)),
        unitCostInr: cCost,
        totalCostInr: cCost * cornerBays.length,
        rebarSpec: "8×T16 Corner Longitudinal + T8@150 Confining Links",
      });
    }

    // 2. WALL PANELS & SLABS (Group 2)
    const stdPanels = bayPieceList.filter(
      p => !p.piece.isRetaining && p.piece.type !== "hcs_retaining" && p.piece.type !== "coping_beam" && !p.piece.isCustom && p.piece.type !== "custom_slab"
    );
    const customPanels = bayPieceList.filter(
      p => !p.piece.isRetaining && p.piece.type !== "hcs_retaining" && p.piece.type !== "coping_beam" && (p.piece.isCustom || p.piece.type === "custom_slab")
    );

    if (stdPanels.length > 0) {
      const panLen = Number(stdPanels[0]?.piece.width) || wallSpacingMm;
      const tierH = Number(stdPanels[0]?.piece.height) || 1200;
      const panQty = stdPanels.length;
      const panVol = Number(((panLen * tierH * panelThk) / 1e9).toFixed(3));
      // Derived from canonical r.bars (panelTotalSteel)
      const panSteelKg = panQty > 0 && panelTotalSteel > 0 ? Number((panelTotalSteel / panQty).toFixed(2)) : 33.74;
      const panWeightT = Number((panVol * 2.45).toFixed(2));
      const panCost = Math.round(
        panVol * concreteM40Rate + panSteelKg * pcStrandsRate + panVol * labourRatePerM3 + mouldAmortRate * 2.5
      );

      lines.push({
        id: "boq-pan-std",
        itemNo: "2.1",
        mark: "WP-HCS-7000",
        name: `Prestressed Hollow Core Wall Panel (${(panLen / 1000).toFixed(1)}m × ${tierH}mm)`,
        category: "Wall Panel",
        lengthMm: panLen,
        widthMm: tierH,
        heightMm: panelThk,
        qty: panQty,
        grade: "M40",
        unitConcreteM3: panVol,
        totalConcreteM3: Number((panVol * panQty).toFixed(2)),
        unitSteelKg: Math.round(panSteelKg),
        totalSteelKg: Math.round(panSteelKg * panQty),
        steelIntensityKgM3: Math.round(panSteelKg / panVol),
        unitWeightTonnes: panWeightT,
        totalWeightTonnes: Number((panWeightT * panQty).toFixed(1)),
        unitCostInr: panCost,
        totalCostInr: panCost * panQty,
        rebarSpec: "6×9.5mm PC Strands (Prestressed) + T8@250 Distribution Mesh",
      });
    }

    if (customPanels.length > 0) {
      const custLen = Math.round(customPanels.reduce((s, p) => s + (p.piece.width || wallSpacingMm), 0) / customPanels.length);
      const tierH = Number(customPanels[0]?.piece.height) || 1200;
      const custQty = customPanels.length;
      const custVol = Number(((custLen * tierH * panelThk) / 1e9).toFixed(3));
      // Custom panel exact rebar: 6-T12 main + T8@200 links
      const cMain = 6 * ((custLen - 50) / 1000) * ((12 * 12) / 162);
      const cLinkCount = Math.max(4, Math.floor((custLen - 50) / 200));
      const cLinkLenM = cutLength("M_T1", { A: 80, B: Math.max(100, tierH - 50), C: Math.max(100, panelThk - 50), D: Math.max(100, tierH - 50), E: Math.max(100, panelThk - 50) }, 8) / 1000;
      const custSteelKg = Number((cMain + cLinkCount * cLinkLenM * ((8 * 8) / 162)).toFixed(2));
      const custWeightT = Number((custVol * 2.45).toFixed(2));
      const custCost = Math.round(
        custVol * concreteM40Rate + custSteelKg * steelRebarRate + custVol * labourRatePerM3 + mouldAmortRate * 1.2
      );

      lines.push({
        id: "boq-pan-cust",
        itemNo: "2.2",
        mark: "WP-CUST-VAR",
        name: `Custom Makeup Precast Panel (${(custLen / 1000).toFixed(1)}m × ${tierH}mm)`,
        category: "Wall Panel",
        lengthMm: custLen,
        widthMm: tierH,
        heightMm: panelThk,
        qty: custQty,
        grade: "M40",
        unitConcreteM3: custVol,
        totalConcreteM3: Number((custVol * custQty).toFixed(2)),
        unitSteelKg: Math.round(custSteelKg),
        totalSteelKg: Math.round(custSteelKg * custQty),
        steelIntensityKgM3: Math.round(custSteelKg / custVol),
        unitWeightTonnes: custWeightT,
        totalWeightTonnes: Number((custWeightT * custQty).toFixed(1)),
        unitCostInr: custCost,
        totalCostInr: custCost * custQty,
        rebarSpec: "6×T12 Flexural Steel + T8@200 Confining Links",
      });
    }

    // 3. RETAINING PANELS (Group 3)
    const retainingPanels = bayPieceList.filter(p => p.piece.isRetaining || p.piece.type === "hcs_retaining");
    if (retainingPanels.length > 0) {
      const retLen = Number(retainingPanels[0]?.piece.width) || wallSpacingMm;
      const retH = Number(retainingPanels[0]?.piece.height) || 1200;
      const retThk = Number(retainingPanels[0]?.piece.thickness) || 150;
      const retQty = retainingPanels.length;
      const retVol = Number(((retLen * retH * retThk) / 1e9).toFixed(3));
      // Derived from canonical r.bars (retTotalSteel)
      const retSteelKg = retQty > 0 && retTotalSteel > 0 ? Number((retTotalSteel / retQty).toFixed(2)) : 44.07;
      const retWeightT = Number((retVol * 2.45).toFixed(2));
      const retCost = Math.round(
        retVol * concreteM40Rate + retSteelKg * steelRebarRate + retVol * labourRatePerM3 + accessoriesRatePerElem
      );

      lines.push({
        id: "boq-ret-hcs",
        itemNo: "3.1",
        mark: "HCRW-RET-01",
        name: `HCS Precast Retaining Panel (Earth Pressure Base)`,
        category: "Retaining Panel",
        lengthMm: retLen,
        widthMm: retH,
        heightMm: retThk,
        qty: retQty,
        grade: "M40",
        unitConcreteM3: retVol,
        totalConcreteM3: Number((retVol * retQty).toFixed(2)),
        unitSteelKg: Math.round(retSteelKg),
        totalSteelKg: Math.round(retSteelKg * retQty),
        steelIntensityKgM3: Math.round(retSteelKg / retVol),
        unitWeightTonnes: retWeightT,
        totalWeightTonnes: Number((retWeightT * retQty).toFixed(1)),
        unitCostInr: retCost,
        totalCostInr: retCost * retQty,
        rebarSpec: "8×T10 Strands + T8@200 Skin Distribution Mesh",
      });
    }

    // 4. COPING CAP BEAMS (Group 4)
    const copingPanels = bayPieceList.filter(p => p.piece.type === "coping_beam");
    const copingQty = copingPanels.length > 0 ? copingPanels.length : totalBays;
    const copingL = Number(copingPanels[0]?.piece.width) || wallSpacingMm;
    const copingW = Number(copingPanels[0]?.piece.thickness) || 300;
    const copingH = Number(copingPanels[0]?.piece.height) || 150;
    const copingVol = Number(((copingL * copingW * copingH) / 1e9).toFixed(3));
    // Derived from canonical r.bars (copTotalSteel)
    const copingSteelKg = copingQty > 0 && copTotalSteel > 0 ? Number((copTotalSteel / copingQty).toFixed(2)) : 23.56;
    const copingWeightT = Number((copingVol * 2.45).toFixed(2));
    const copingCost = Math.round(
      copingVol * concreteM30Rate + copingSteelKg * steelRebarRate + copingVol * labourRatePerM3 + mouldAmortRate
    );

    lines.push({
      id: "boq-coping-std",
      itemNo: "4.1",
      mark: "CP-3015-CAP",
      name: `Precast Coping Cap Weathering Beam (${copingW}×${copingH}mm)`,
      category: "Coping Beam",
      lengthMm: copingL,
      widthMm: copingW,
      heightMm: copingH,
      qty: copingQty,
      grade: "M30",
      unitConcreteM3: copingVol,
      totalConcreteM3: Number((copingVol * copingQty).toFixed(2)),
      unitSteelKg: Math.round(copingSteelKg),
      totalSteelKg: Math.round(copingSteelKg * copingQty),
      steelIntensityKgM3: Math.round(copingSteelKg / copingVol),
      unitWeightTonnes: copingWeightT,
      totalWeightTonnes: Number((copingWeightT * copingQty).toFixed(1)),
      unitCostInr: copingCost,
      totalCostInr: copingCost * copingQty,
      rebarSpec: "4×T10 Longitudinal + T8@250 Ties",
    });

    // 5. FOOTINGS (Group 5)
    let sumFtgVol = 0;
    for (let f = 1; f <= footingCount; f++) {
      const bayFtg = bays[f - 1]?.footing || bays[f - 2]?.footing || bays[0]?.footing;
      const bL = Number(bayFtg?.length) || 2500;
      const bW = Number(bayFtg?.width) || 1250;
      const bThk = Number(bayFtg?.thickness) || 200;
      const bSh = Number(bayFtg?.socketDepth) || 500;
      sumFtgVol += (bL * bW * bThk + 500 * 400 * bSh) / 1e9;
    }
    const ftVol = footingCount > 0 ? Number((sumFtgVol / footingCount).toFixed(3)) : 0.725;
    const ftL = Number(bays[0]?.footing?.length) || 2500;
    const ftW = Number(bays[0]?.footing?.width) || 1250;
    const ftThk = Number(bays[0]?.footing?.thickness) || 200;
    const sH = Number(bays[0]?.footing?.socketDepth) || 500;
    // Derived from canonical r.bars (unitFtgSteelKg)
    const ftSteelKg = unitFtgSteelKg;
    const ftWeightT = Number((ftVol * 2.45).toFixed(2));
    const ftCost = Math.round(
      ftVol * concreteM35Rate + ftSteelKg * steelRebarRate + ftVol * labourRatePerM3 + accessoriesRatePerElem * 1.2
    );

    lines.push({
      id: "boq-ft-socket",
      itemNo: "5.1",
      mark: "PF-2500",
      name: `Precast Socket Base Footing (Recessed Socket Pocket)`,
      category: "Footing",
      lengthMm: ftL,
      widthMm: ftW,
      heightMm: ftThk + sH,
      qty: footingCount,
      grade: "M35",
      unitConcreteM3: ftVol,
      totalConcreteM3: Number((ftVol * footingCount).toFixed(2)),
      unitSteelKg: Math.round(ftSteelKg),
      totalSteelKg: Math.round(ftSteelKg * footingCount),
      steelIntensityKgM3: Math.round(ftSteelKg / ftVol),
      unitWeightTonnes: ftWeightT,
      totalWeightTonnes: Number((ftWeightT * footingCount).toFixed(1)),
      unitCostInr: ftCost,
      totalCostInr: ftCost * footingCount,
      rebarSpec: "T12@150 Bottom Mat Both Ways + 4-T12 Dowels & Ties",
    });

    // Exact harmonization with model canonical totals (r.concrete, r.steel, r.weight)
    const targetConc = r.concrete > 0 ? Number(r.concrete.toFixed(2)) : Number(lines.reduce((s, l) => s + l.totalConcreteM3, 0).toFixed(2));
    const targetSteel = r.steel > 0 ? Math.round(r.steel) : lines.reduce((s, l) => s + l.totalSteelKg, 0);

    const rawSumConc = lines.reduce((s, l) => s + l.totalConcreteM3, 0);
    if (targetConc > 0 && rawSumConc > 0 && Math.abs(rawSumConc - targetConc) > 0.001) {
      const cRatio = targetConc / rawSumConc;
      lines.forEach(l => {
        l.unitConcreteM3 = Number((l.unitConcreteM3 * cRatio).toFixed(3));
        l.totalConcreteM3 = Number((l.unitConcreteM3 * l.qty).toFixed(2));
      });
    }

    const rawSumStl = lines.reduce((s, l) => s + l.totalSteelKg, 0);
    if (targetSteel > 0 && rawSumStl > 0 && Math.abs(rawSumStl - targetSteel) > 0.01) {
      const sRatio = targetSteel / rawSumStl;
      lines.forEach(l => {
        l.unitSteelKg = Math.round(l.unitSteelKg * sRatio);
        l.totalSteelKg = Math.round(l.unitSteelKg * l.qty);
      });
    }

    // GROUPING
    const groupDefs: {
      category: "Column" | "Wall Panel" | "Retaining Panel" | "Coping Beam" | "Footing";
      title: string;
      grade: string;
    }[] = [
      { category: "Column", title: "1. Columns & Boundary Posts", grade: "M45" },
      { category: "Wall Panel", title: "2. Prestressed Wall Panels & Planks", grade: "M40" },
      { category: "Retaining Panel", title: "3. Retaining Planks (Ground Retention)", grade: "M40" },
      { category: "Coping Beam", title: "4. Coping Cap Weathering Beams", grade: "M30" },
      { category: "Footing", title: "5. Socket Base Footings", grade: "M35" },
    ];

    const computedGroups: GroupSummary[] = groupDefs
      .map(def => {
        const elemInGrp = lines.filter(l => l.category === def.category);
        return {
          ...def,
          elements: elemInGrp,
          totalQty: elemInGrp.reduce((s, e) => s + e.qty, 0),
          totalConcreteM3: Number(elemInGrp.reduce((s, e) => s + e.totalConcreteM3, 0).toFixed(2)),
          totalSteelKg: elemInGrp.reduce((s, e) => s + e.totalSteelKg, 0),
          totalWeightTonnes: Number(elemInGrp.reduce((s, e) => s + e.totalWeightTonnes, 0).toFixed(1)),
          totalCostInr: elemInGrp.reduce((s, e) => s + e.totalCostInr, 0),
        };
      })
      .filter(g => g.elements.length > 0);

    const totalQty = lines.reduce((s, l) => s + l.qty, 0);
    const totalConcreteM3 = targetConc;
    const totalSteelKg = targetSteel;
    const totalWeightTonnes = r.weight > 0 ? Number(r.weight.toFixed(1)) : Number((totalConcreteM3 * 2.45 + totalSteelKg / 1000).toFixed(1));
    const totalBasicCost = lines.reduce((s, l) => s + l.totalCostInr, 0);

    return {
      allLines: lines,
      groups: computedGroups,
      totals: {
        totalQty,
        totalConcreteM3,
        totalSteelKg,
        totalWeightTonnes,
        totalBasicCost,
      },
    };
  }, [
    bays,
    wallHeightMm,
    wallSpacingMm,
    concreteM45Rate,
    concreteM40Rate,
    concreteM35Rate,
    concreteM30Rate,
    steelRebarRate,
    pcStrandsRate,
    mouldAmortRate,
    labourRatePerM3,
    accessoriesRatePerElem,
    panelThk,
    r,
  ]);

  // Derived Commercial Calculations
  const commercial = useMemo(() => {
    const totalTransportInr = Math.round(totals.totalWeightTonnes * transportPerTonne);
    const subtotalWithTransport = totals.totalBasicCost + totalTransportInr;
    const profitMarginInr = Math.round((subtotalWithTransport * profitMarginPct) / 100);
    const finalQuotedValue = subtotalWithTransport + profitMarginInr;

    const wallLengthM = wallLengthMm / 1000;
    const wallAreaSqFt = (wallLengthM * (wallHeightMm / 1000)) * 10.7639;

    const runningMetreRate = wallLengthM > 0 ? Math.round(finalQuotedValue / wallLengthM) : 0;
    const areaRateSqFt = wallAreaSqFt > 0 ? Number((finalQuotedValue / wallAreaSqFt).toFixed(1)) : 0;

    return {
      totalTransportInr,
      profitMarginInr,
      finalQuotedValue,
      runningMetreRate,
      areaRateSqFt,
      wallLengthM,
      wallAreaSqFt,
    };
  }, [totals, transportPerTonne, profitMarginPct, wallLengthMm, wallHeightMm]);

  // Export BOQ to Excel (.xlsx)
  const handleExportBoqExcel = () => {
    const headerRow = [
      "Item #",
      "Category",
      "Element Mark",
      "Element Description",
      "Length (mm)",
      "Width (mm)",
      "Height/Thk (mm)",
      "Qty (Nos)",
      "Grade",
      "Unit Conc (m³)",
      "Total Conc (m³)",
      "Unit Steel (kg)",
      "Total Steel (kg)",
      "Steel Intensity (kg/m³)",
      "Unit Wt (t)",
      "Total Wt (t)",
      "Unit Rate (₹)",
      "Total Cost (₹)",
      "Reinforcement Detailing Spec",
    ];

    const dataRows = allLines.map(r => [
      r.itemNo,
      r.category,
      r.mark,
      r.name,
      r.lengthMm,
      r.widthMm,
      r.heightMm,
      r.qty,
      r.grade,
      r.unitConcreteM3,
      r.totalConcreteM3,
      r.unitSteelKg,
      r.totalSteelKg,
      r.steelIntensityKgM3,
      r.unitWeightTonnes,
      r.totalWeightTonnes,
      r.unitCostInr,
      r.totalCostInr,
      r.rebarSpec,
    ]);

    const totalRow = [
      "TOTAL",
      "—",
      "—",
      "—",
      "—",
      "—",
      "—",
      totals.totalQty,
      "—",
      "—",
      totals.totalConcreteM3,
      "—",
      totals.totalSteelKg,
      Math.round(totals.totalSteelKg / (totals.totalConcreteM3 || 1)),
      "—",
      totals.totalWeightTonnes,
      "—",
      commercial.finalQuotedValue,
      "—",
    ];

    const sheet: XlsxSheet = {
      name: "BOQ & Rates",
      rows: [headerRow, ...dataRows, totalRow],
      bold: [0, dataRows.length + 1],
      widths: [10, 16, 16, 34, 12, 12, 14, 10, 10, 14, 14, 14, 14, 18, 12, 12, 14, 16, 36],
    };

    const buffer = xlsx([sheet]);
    download(`Precast_Wall_BOQ_${selectedEnquiryId || "EXPORT"}.xlsx`, buffer, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    toast.success("Exported detailed tabular BOQ to Excel (.xlsx)!");
  };

  // Generate Official Quotation
  const handleGenerateQuotation = async () => {
    setIsGeneratingQuote(true);
    try {
      // 1. Resolve Active Enquiry
      let activeEnqId = selectedEnquiryId === "__custom__" ? customEnquiryNo.trim() : selectedEnquiryId;
      if (!activeEnqId) {
        toast.error("Please select or link a Customer Enquiry before generating a quotation.");
        setIsGeneratingQuote(false);
        return;
      }

      const matchedEnq = enquiries.find(e => e.id === activeEnqId);
      const enqNo = matchedEnq ? matchedEnq.enquiry_no : customEnquiryNo.trim() || activeEnqId;
      const clientName = matchedEnq?.customer_name || (inputs["customer_name"] as string) || "Valued Client";
      const projectName = matchedEnq?.project_name || (inputs["project_name"] as string) || "Compound Wall Project";

      // 2. Build complete engineering generated bays
      const generatedBays: GeneratedBay[] = bays.map((b, idx) => ({
        bayNum: idx + 1,
        sideId: `side-${Math.floor(idx / 4) + 1}`,
        sideName: `Side ${Math.floor(idx / 4) + 1}`,
        lengthM: Number((b.length / 1000).toFixed(2)),
        lengthMm: b.length,
        isCustom: b.length !== 7000,
        label: `Bay ${idx + 1} (${(b.length / 1000).toFixed(1)}m)`,
        startChainageM: Number(((idx * b.length) / 1000).toFixed(2)),
        endChainageM: Number((((idx + 1) * b.length) / 1000).toFixed(2)),
        groundRLM: 100.0,
        groundDeltaMm: b.groundDelta || 0,
        turnAngleDeg: b.angle || 0,
        isCorner: (b.angle || 0) !== 0,
      }));

      // 3. Compile sides
      const compiledSides: BoundarySideSpec[] = surveyData?.sides && surveyData.sides.length > 0
        ? surveyData.sides
        : [
            {
              id: "side-1",
              name: "Boundary Run",
              lengthM: Number((wallLengthMm / 1000).toFixed(1)),
              standardSlabM: 7.0,
              customPlacement: "end",
              startRLM: 100.0,
              groundDeltaMm: 0,
              turnAngleDeg: 0,
              isCorner: false,
              notes: "Generated from BOQ & Configurator",
            },
          ];

      // 4. Build exact Material Workout
      const workoutPayload: MaterialWorkout = {
        concrete_m3: totals.totalConcreteM3,
        steel_kg: totals.totalSteelKg,
        weight_tonnes: totals.totalWeightTonnes,
        posts_count: groups.find(g => g.category === "Column")?.totalQty || bays.length + 1,
        panels_count: groups.find(g => g.category === "Wall Panel")?.totalQty || bays.length * 2,
        footings_count: groups.find(g => g.category === "Footing")?.totalQty || bays.length + 1,
        coping_m: Math.round(wallLengthMm / 1000),
        retaining_count: groups.find(g => g.category === "Retaining Panel")?.totalQty || 0,
        estimated_cost_inr: commercial.finalQuotedValue,
        grade_breakdown: {
          m45_posts_m3: groups.find(g => g.category === "Column")?.totalConcreteM3 || 0,
          m40_panels_m3: groups.find(g => g.category === "Wall Panel")?.totalConcreteM3 || 0,
          m35_footings_m3: groups.find(g => g.category === "Footing")?.totalConcreteM3 || 0,
          m30_coping_m3: groups.find(g => g.category === "Coping Beam")?.totalConcreteM3 || 0,
        },
      };

      // 5. Save Survey & Workout to Database
      await saveEnquiryTopographySurvey({
        enquiry_id: activeEnqId,
        enquiry_no: enqNo,
        customer_name: clientName,
        project_name: projectName,
        product_type: "Compound Wall",
        sides: compiledSides,
        generated_bays: generatedBays,
        total_length_m: Math.round(wallLengthMm / 1000),
        standard_slab_m: 7.0,
        total_bays: bays.length,
        notes: `BOQ Generated: ${totals.totalQty} elements, ${totals.totalConcreteM3}m³ conc, ${totals.totalSteelKg}kg steel. Quoted: ₹${commercial.finalQuotedValue.toLocaleString("en-IN")}`,
        material_workout: workoutPayload,
        survey_points: surveyData?.surveyPoints || [],
      });

      // 5b. Ensure Enquiry exists in CRM Database & Local Storage
      await ensureSalesEnquiryExists({
        id: activeEnqId,
        enquiry_no: enqNo,
        customer_name: clientName,
        project_name: projectName,
        product_type: "Compound Wall",
        notes: `BOQ Generated: ${totals.totalQty} elements, Quoted: ₹${commercial.finalQuotedValue.toLocaleString("en-IN")}`,
      });

      if (onChangeInputs) {
        onChangeInputs({ ...inputs, enquiryId: activeEnqId });
      }

      toast.success("BOQ & Engineering Workout saved! Redirecting to Quotation...");

      // 7. Redirect to Quotation Generator
      setTimeout(() => {
        window.location.href = `/sales/quotes?enquiry_id=${encodeURIComponent(activeEnqId)}&from_configurator=true`;
      }, 350);
    } catch (err: any) {
      toast.error(`Failed to generate quotation: ${err?.message || "Unknown error"}`);
    } finally {
      setIsGeneratingQuote(false);
    }
  };

  return (
    <div className="space-y-4 font-sans text-foreground pb-12">
      {/* ========================================================================= */}
      {/* 1. TOP HEADER & PRIMARY ACTION TOOLBAR */}
      {/* ========================================================================= */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-3 shadow-xs">
        <div className="flex flex-wrap items-center gap-3">
          <div className="grid size-9 place-items-center rounded-lg bg-emerald-500/10 text-emerald-600 font-bold border border-emerald-500/20">
            <Calculator className="size-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold tracking-tight text-foreground">
                Bill of Quantities (BOQ) & Rate Analysis
              </h2>
              <Badge variant="outline" className="border-emerald-500/30 bg-emerald-500/5 text-emerald-600 font-mono text-[10.5px]">
                Engineering Schedule
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              Element-wise concrete & steel breakdown with live rate analysis and quotation generation
            </p>
          </div>
        </div>

        {/* Enquiry Selector & CTAs */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Enquiry Select Dropdown */}
          <div className="flex items-center gap-1.5 rounded-lg border border-border bg-muted/40 px-2.5 py-1 text-xs">
            <span className="font-semibold text-muted-foreground whitespace-nowrap">Enquiry:</span>
            <select
              value={selectedEnquiryId}
              onChange={e => {
                const val = e.target.value;
                setSelectedEnquiryId(val);
                if (onChangeInputs) onChangeInputs({ ...inputs, enquiryId: val });
              }}
              className="bg-transparent font-medium text-foreground focus:outline-none cursor-pointer max-w-[200px] truncate"
            >
              <option value="">🔗 (Optional) Link Customer Enquiry…</option>
              {enquiries.length > 0 ? (
                enquiries.map(enq => (
                  <option key={enq.id} value={enq.id}>
                    {enq.enquiry_no} — {enq.customer_name}
                  </option>
                ))
              ) : (
                <option value="" disabled>No customer enquiries in CRM</option>
              )}
              <option value="__custom__">+ Enter Custom Enquiry No</option>
            </select>
          </div>

          {selectedEnquiryId === "__custom__" && (
            <Input
              placeholder="e.g. ENQ-2026-99"
              value={customEnquiryNo}
              onChange={e => setCustomEnquiryNo(e.target.value)}
              className="h-8 w-36 text-xs font-mono"
            />
          )}

          <Button
            variant="outline"
            size="sm"
            onClick={handleExportBoqExcel}
            className="h-8 gap-1.5 text-xs border-border cursor-pointer hover:bg-muted"
          >
            <Download className="size-3.5 text-emerald-600" />
            Excel (.xlsx)
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={() => window.print()}
            className="h-8 gap-1.5 text-xs border-border cursor-pointer hover:bg-muted"
          >
            <Printer className="size-3.5" />
            Print
          </Button>

          {/* MAIN CTA BUTTON */}
          <Button
            size="sm"
            onClick={handleGenerateQuotation}
            disabled={isGeneratingQuote}
            className="h-8 gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs cursor-pointer shadow-xs"
          >
            <Sparkles className="size-3.5" />
            {isGeneratingQuote ? "Saving & Opening..." : "Generate Quotation →"}
          </Button>
        </div>
      </div>



      {/* ========================================================================= */}
      {/* 3. ITEM-WISE BILL OF QUANTITIES (BOQ) TABLE — PROPER GRID FORMAT */}
      {/* ========================================================================= */}
      <div className="rounded-xl border border-slate-300 dark:border-slate-700 bg-card overflow-hidden shadow-xs">
        <div className="flex items-center justify-between border-b border-slate-300 dark:border-slate-700 bg-slate-100/80 dark:bg-slate-800/80 px-3.5 py-2.5">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="size-4 text-emerald-600" />
            <span className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-100">
              Element-Wise Quantity Schedule (Steel & Concrete Grouped)
            </span>
          </div>
          <span className="text-[11px] font-medium text-muted-foreground">
            FIDIC / CPWD Precast Schedule Standard · All dimensions in mm
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse border border-slate-300 dark:border-slate-700">
            <thead>
              <tr className="bg-slate-100 dark:bg-slate-800 text-[11px] font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider border-b-2 border-slate-300 dark:border-slate-600">
                <th className="border border-slate-300 dark:border-slate-700 py-2.5 px-2 w-12 text-center">#</th>
                <th className="border border-slate-300 dark:border-slate-700 py-2.5 px-3 min-w-[280px]">Element Description & Specification</th>
                <th className="border border-slate-300 dark:border-slate-700 py-2.5 px-3 text-center min-w-[170px] whitespace-nowrap">Dimensions (L×W×H mm)</th>
                <th className="border border-slate-300 dark:border-slate-700 py-2.5 px-2 text-right w-16 whitespace-nowrap">Qty (Nos)</th>
                <th className="border border-slate-300 dark:border-slate-700 py-2.5 px-2 text-center w-16">Grade</th>
                <th className="border border-slate-300 dark:border-slate-700 py-2.5 px-2 text-right w-20 whitespace-nowrap">Unit Conc (m³)</th>
                <th className="border border-slate-300 dark:border-slate-700 py-2.5 px-2 text-right w-22 whitespace-nowrap font-bold text-foreground bg-slate-200/50 dark:bg-slate-700/50">Total Conc (m³)</th>
                <th className="border border-slate-300 dark:border-slate-700 py-2.5 px-2 text-right w-20 whitespace-nowrap">Unit Steel (kg)</th>
                <th className="border border-slate-300 dark:border-slate-700 py-2.5 px-2 text-right w-22 whitespace-nowrap font-bold text-foreground bg-slate-200/50 dark:bg-slate-700/50">Total Steel (kg)</th>
                <th className="border border-slate-300 dark:border-slate-700 py-2.5 px-2 text-right w-20 whitespace-nowrap">Intensity (kg/m³)</th>
                <th className="border border-slate-300 dark:border-slate-700 py-2.5 px-2 text-right w-20 whitespace-nowrap">Total Wt (t)</th>
                <th className="border border-slate-300 dark:border-slate-700 py-2.5 px-2 text-right w-24 whitespace-nowrap">Unit Rate (₹)</th>
                <th className="border border-slate-300 dark:border-slate-700 py-2.5 px-3 text-right w-28 whitespace-nowrap font-bold text-foreground bg-slate-200/50 dark:bg-slate-700/50">Amount (₹)</th>
              </tr>
            </thead>
            <tbody>
              {groups.map(group => (
                <React.Fragment key={group.category}>
                  {/* GROUP BANNER ROW */}
                  <tr className="bg-slate-200/90 dark:bg-slate-800/95 border-y-2 border-slate-400 dark:border-slate-600 font-bold text-xs">
                    <td colSpan={13} className="border border-slate-300 dark:border-slate-700 py-2.5 px-3 text-slate-900 dark:text-slate-100">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="inline-block size-2.5 rounded-full bg-emerald-600" />
                          <span className="font-bold text-xs uppercase tracking-wide">{group.title}</span>
                          <span className="rounded bg-slate-300 dark:bg-slate-700 px-2 py-0.5 text-[10.5px] font-mono font-bold text-slate-800 dark:text-slate-200">
                            Grade {group.grade}
                          </span>
                        </div>
                        <span className="text-[11px] font-mono text-slate-600 dark:text-slate-300">
                          {group.elements.length} Types · {group.totalQty} Units · {group.totalConcreteM3.toFixed(2)} m³ Conc · {group.totalSteelKg.toLocaleString("en-IN")} kg Steel · {group.totalWeightTonnes.toFixed(1)} t
                        </span>
                      </div>
                    </td>
                  </tr>

                  {/* ITEM ROWS */}
                  {group.elements.map(elem => (
                    <tr
                      key={elem.id}
                      className="odd:bg-white even:bg-slate-50/70 dark:odd:bg-slate-900 dark:even:bg-slate-800/40 hover:bg-emerald-50/40 dark:hover:bg-emerald-950/20 transition-colors text-xs"
                    >
                      <td className="border border-slate-200 dark:border-slate-700 py-2 px-2 text-center font-mono text-[11px] text-muted-foreground font-semibold">
                        {elem.itemNo}
                      </td>
                      <td className="border border-slate-200 dark:border-slate-700 py-2 px-3">
                        <div className="font-semibold text-foreground text-[12px]">{elem.name}</div>
                        <div className="text-[10.5px] text-muted-foreground font-mono mt-0.5">
                          Mark: <span className="text-foreground font-semibold">{elem.mark}</span> · {elem.rebarSpec}
                        </div>
                      </td>
                      <td className="border border-slate-200 dark:border-slate-700 py-2 px-3 text-center font-mono text-[11px] text-foreground whitespace-nowrap">
                        {elem.lengthMm} × {elem.widthMm} × {elem.heightMm} mm
                      </td>
                      <td className="border border-slate-200 dark:border-slate-700 py-2 px-2 text-right font-mono font-bold text-foreground">
                        {elem.qty}
                      </td>
                      <td className="border border-slate-200 dark:border-slate-700 py-2 px-2 text-center">
                        <span className="rounded bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 px-1.5 py-0.5 font-mono text-[10px] font-bold text-foreground">
                          {elem.grade}
                        </span>
                      </td>
                      <td className="border border-slate-200 dark:border-slate-700 py-2 px-2 text-right font-mono text-muted-foreground">
                        {elem.unitConcreteM3.toFixed(3)}
                      </td>
                      <td className="border border-slate-200 dark:border-slate-700 py-2 px-2 text-right font-mono font-bold text-foreground bg-slate-50/50 dark:bg-slate-800/30">
                        {elem.totalConcreteM3.toFixed(2)}
                      </td>
                      <td className="border border-slate-200 dark:border-slate-700 py-2 px-2 text-right font-mono text-muted-foreground">
                        {elem.unitSteelKg}
                      </td>
                      <td className="border border-slate-200 dark:border-slate-700 py-2 px-2 text-right font-mono font-bold text-foreground bg-slate-50/50 dark:bg-slate-800/30">
                        {elem.totalSteelKg.toLocaleString("en-IN")}
                      </td>
                      <td className="border border-slate-200 dark:border-slate-700 py-2 px-2 text-right font-mono text-muted-foreground text-[11px]">
                        {elem.steelIntensityKgM3}
                      </td>
                      <td className="border border-slate-200 dark:border-slate-700 py-2 px-2 text-right font-mono text-foreground whitespace-nowrap">
                        {elem.totalWeightTonnes.toFixed(1)}
                      </td>
                      <td className="border border-slate-200 dark:border-slate-700 py-2 px-2 text-right font-mono text-muted-foreground">
                        ₹{elem.unitCostInr.toLocaleString("en-IN")}
                      </td>
                      <td className="border border-slate-200 dark:border-slate-700 py-2 px-3 text-right font-mono font-bold text-foreground bg-slate-50/50 dark:bg-slate-800/30">
                        ₹{elem.totalCostInr.toLocaleString("en-IN")}
                      </td>
                    </tr>
                  ))}

                  {/* GROUP SUBTOTAL ROW */}
                  <tr className="bg-slate-100/90 dark:bg-slate-800/70 font-semibold border-t border-b-2 border-slate-300 dark:border-slate-600 text-xs text-foreground">
                    <td className="border border-slate-200 dark:border-slate-700 py-2 px-2 text-center font-mono text-[10px] text-muted-foreground">
                      —
                    </td>
                    <td colSpan={2} className="border border-slate-200 dark:border-slate-700 py-2 px-3 text-right font-bold text-slate-800 dark:text-slate-200 uppercase text-[11px]">
                      Subtotal ({group.title}):
                    </td>
                    <td className="border border-slate-200 dark:border-slate-700 py-2 px-2 text-right font-mono font-bold text-foreground">
                      {group.totalQty}
                    </td>
                    <td className="border border-slate-200 dark:border-slate-700 py-2 px-2 text-center font-mono text-[10px] font-bold text-muted-foreground">
                      {group.grade}
                    </td>
                    <td className="border border-slate-200 dark:border-slate-700 py-2 px-2 text-right font-mono text-muted-foreground">
                      —
                    </td>
                    <td className="border border-slate-200 dark:border-slate-700 py-2 px-2 text-right font-mono font-bold text-foreground bg-slate-200/30 dark:bg-slate-700/30">
                      {group.totalConcreteM3.toFixed(2)}
                    </td>
                    <td className="border border-slate-200 dark:border-slate-700 py-2 px-2 text-right font-mono text-muted-foreground">
                      —
                    </td>
                    <td className="border border-slate-200 dark:border-slate-700 py-2 px-2 text-right font-mono font-bold text-foreground bg-slate-200/30 dark:bg-slate-700/30">
                      {group.totalSteelKg.toLocaleString("en-IN")}
                    </td>
                    <td className="border border-slate-200 dark:border-slate-700 py-2 px-2 text-right font-mono text-muted-foreground text-[11px]">
                      {Math.round(group.totalSteelKg / (group.totalConcreteM3 || 1))}
                    </td>
                    <td className="border border-slate-200 dark:border-slate-700 py-2 px-2 text-right font-mono font-bold text-foreground whitespace-nowrap">
                      {group.totalWeightTonnes.toFixed(1)}
                    </td>
                    <td className="border border-slate-200 dark:border-slate-700 py-2 px-2 text-right font-mono text-muted-foreground">
                      —
                    </td>
                    <td className="border border-slate-200 dark:border-slate-700 py-2 px-3 text-right font-mono font-bold text-foreground bg-slate-200/30 dark:bg-slate-700/30">
                      ₹{group.totalCostInr.toLocaleString("en-IN")}
                    </td>
                  </tr>
                </React.Fragment>
              ))}

              {/* GRAND TOTAL ROW */}
              <tr className="bg-slate-200 dark:bg-slate-800 border-t-2 border-b-2 border-slate-400 dark:border-slate-500 font-bold text-xs text-foreground">
                <td colSpan={3} className="border border-slate-300 dark:border-slate-600 py-3 px-3 uppercase tracking-wider text-xs font-bold text-slate-900 dark:text-slate-100">
                  GRAND TOTAL (ALL PRECAST FABRICATION SCHEDULES)
                </td>
                <td className="border border-slate-300 dark:border-slate-600 py-3 px-2 text-right font-mono text-sm font-bold text-foreground">
                  {totals.totalQty}
                </td>
                <td className="border border-slate-300 dark:border-slate-600 py-3 px-2 text-center font-mono text-[11px] text-muted-foreground">
                  —
                </td>
                <td className="border border-slate-300 dark:border-slate-600 py-3 px-2 text-right font-mono text-muted-foreground">
                  —
                </td>
                <td className="border border-slate-300 dark:border-slate-600 py-3 px-2 text-right font-mono text-sm font-bold text-foreground bg-slate-300/40 dark:bg-slate-700/60">
                  {totals.totalConcreteM3.toFixed(2)}
                </td>
                <td className="border border-slate-300 dark:border-slate-600 py-3 px-2 text-right font-mono text-muted-foreground">
                  —
                </td>
                <td className="border border-slate-300 dark:border-slate-600 py-3 px-2 text-right font-mono text-sm font-bold text-foreground bg-slate-300/40 dark:bg-slate-700/60">
                  {totals.totalSteelKg.toLocaleString("en-IN")}
                </td>
                <td className="border border-slate-300 dark:border-slate-600 py-3 px-2 text-right font-mono text-xs text-muted-foreground font-semibold">
                  {Math.round(totals.totalSteelKg / (totals.totalConcreteM3 || 1))}
                </td>
                <td className="border border-slate-300 dark:border-slate-600 py-3 px-2 text-right font-mono text-sm font-bold text-foreground whitespace-nowrap">
                  {totals.totalWeightTonnes.toFixed(1)}
                </td>
                <td className="border border-slate-300 dark:border-slate-600 py-3 px-2 text-right font-mono text-muted-foreground">
                  —
                </td>
                <td className="border border-slate-300 dark:border-slate-600 py-3 px-3 text-right font-mono text-sm font-bold text-emerald-700 dark:text-emerald-400 bg-slate-300/40 dark:bg-slate-700/60">
                  ₹{totals.totalBasicCost.toLocaleString("en-IN")}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* 4. RATE ANALYSIS TABLE & COMMERCIAL SUMMARY (TABULAR FORMAT) */}
      {/* ========================================================================= */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Table A: Unit Rates Breakdown Table */}
        <div className="rounded-xl border border-slate-300 dark:border-slate-700 bg-card overflow-hidden shadow-xs">
          <div className="border-b border-slate-300 dark:border-slate-700 bg-slate-100/80 dark:bg-slate-800/80 px-3.5 py-2.5 flex items-center justify-between">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-100">
              Rate Analysis — Material & Labour Rates
            </span>
            <span className="text-[11px] font-medium text-muted-foreground">Live Editable Parameters</span>
          </div>
          <table className="w-full text-xs border-collapse border border-slate-300 dark:border-slate-700">
            <thead>
              <tr className="bg-slate-100 dark:bg-slate-800 text-[11px] font-bold text-slate-800 dark:text-slate-200 uppercase tracking-wider border-b border-slate-300 dark:border-slate-700">
                <th className="border border-slate-300 dark:border-slate-700 py-2.5 px-3 text-left">Component</th>
                <th className="border border-slate-300 dark:border-slate-700 py-2.5 px-2 text-center w-24">Grade / Spec</th>
                <th className="border border-slate-300 dark:border-slate-700 py-2.5 px-2 text-center w-32">Unit Rate (₹)</th>
                <th className="border border-slate-300 dark:border-slate-700 py-2.5 px-3 text-right w-20">UOM</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-700">
              <tr className="odd:bg-white even:bg-slate-50/70 dark:odd:bg-slate-900 dark:even:bg-slate-800/40">
                <td className="border border-slate-200 dark:border-slate-700 py-2 px-3 font-medium">Design Mix Concrete (Posts)</td>
                <td className="border border-slate-200 dark:border-slate-700 py-2 px-2 text-center font-mono font-bold text-[11px]">M45</td>
                <td className="border border-slate-200 dark:border-slate-700 py-2 px-2 text-center">
                  <Input
                    type="number"
                    value={concreteM45Rate}
                    onChange={e => setConcreteM45Rate(Number(e.target.value) || 0)}
                    className="h-7 w-28 text-center font-mono text-xs mx-auto border-slate-300 dark:border-slate-600"
                  />
                </td>
                <td className="border border-slate-200 dark:border-slate-700 py-2 px-3 text-right text-muted-foreground font-mono">₹/m³</td>
              </tr>
              <tr className="odd:bg-white even:bg-slate-50/70 dark:odd:bg-slate-900 dark:even:bg-slate-800/40">
                <td className="border border-slate-200 dark:border-slate-700 py-2 px-3 font-medium">Design Mix Concrete (Panels)</td>
                <td className="border border-slate-200 dark:border-slate-700 py-2 px-2 text-center font-mono font-bold text-[11px]">M40</td>
                <td className="border border-slate-200 dark:border-slate-700 py-2 px-2 text-center">
                  <Input
                    type="number"
                    value={concreteM40Rate}
                    onChange={e => setConcreteM40Rate(Number(e.target.value) || 0)}
                    className="h-7 w-28 text-center font-mono text-xs mx-auto border-slate-300 dark:border-slate-600"
                  />
                </td>
                <td className="border border-slate-200 dark:border-slate-700 py-2 px-3 text-right text-muted-foreground font-mono">₹/m³</td>
              </tr>
              <tr className="odd:bg-white even:bg-slate-50/70 dark:odd:bg-slate-900 dark:even:bg-slate-800/40">
                <td className="border border-slate-200 dark:border-slate-700 py-2 px-3 font-medium">Design Mix Concrete (Footings)</td>
                <td className="border border-slate-200 dark:border-slate-700 py-2 px-2 text-center font-mono font-bold text-[11px]">M35</td>
                <td className="border border-slate-200 dark:border-slate-700 py-2 px-2 text-center">
                  <Input
                    type="number"
                    value={concreteM35Rate}
                    onChange={e => setConcreteM35Rate(Number(e.target.value) || 0)}
                    className="h-7 w-28 text-center font-mono text-xs mx-auto border-slate-300 dark:border-slate-600"
                  />
                </td>
                <td className="border border-slate-200 dark:border-slate-700 py-2 px-3 text-right text-muted-foreground font-mono">₹/m³</td>
              </tr>
              <tr className="odd:bg-white even:bg-slate-50/70 dark:odd:bg-slate-900 dark:even:bg-slate-800/40">
                <td className="border border-slate-200 dark:border-slate-700 py-2 px-3 font-medium">Design Mix Concrete (Coping)</td>
                <td className="border border-slate-200 dark:border-slate-700 py-2 px-2 text-center font-mono font-bold text-[11px]">M30</td>
                <td className="border border-slate-200 dark:border-slate-700 py-2 px-2 text-center">
                  <Input
                    type="number"
                    value={concreteM30Rate}
                    onChange={e => setConcreteM30Rate(Number(e.target.value) || 0)}
                    className="h-7 w-28 text-center font-mono text-xs mx-auto border-slate-300 dark:border-slate-600"
                  />
                </td>
                <td className="border border-slate-200 dark:border-slate-700 py-2 px-3 text-right text-muted-foreground font-mono">₹/m³</td>
              </tr>
              <tr className="odd:bg-white even:bg-slate-50/70 dark:odd:bg-slate-900 dark:even:bg-slate-800/40">
                <td className="border border-slate-200 dark:border-slate-700 py-2 px-3 font-medium">Reinforcement Steel</td>
                <td className="border border-slate-200 dark:border-slate-700 py-2 px-2 text-center font-mono font-bold text-[11px]">Fe500D</td>
                <td className="border border-slate-200 dark:border-slate-700 py-2 px-2 text-center">
                  <Input
                    type="number"
                    value={steelRebarRate}
                    onChange={e => setSteelRebarRate(Number(e.target.value) || 0)}
                    className="h-7 w-28 text-center font-mono text-xs mx-auto border-slate-300 dark:border-slate-600"
                  />
                </td>
                <td className="border border-slate-200 dark:border-slate-700 py-2 px-3 text-right text-muted-foreground font-mono">₹/kg</td>
              </tr>
              <tr className="odd:bg-white even:bg-slate-50/70 dark:odd:bg-slate-900 dark:even:bg-slate-800/40">
                <td className="border border-slate-200 dark:border-slate-700 py-2 px-3 font-medium">Prestressing Strands</td>
                <td className="border border-slate-200 dark:border-slate-700 py-2 px-2 text-center font-mono font-bold text-[11px]">9.5mm HCS</td>
                <td className="border border-slate-200 dark:border-slate-700 py-2 px-2 text-center">
                  <Input
                    type="number"
                    value={pcStrandsRate}
                    onChange={e => setPcStrandsRate(Number(e.target.value) || 0)}
                    className="h-7 w-28 text-center font-mono text-xs mx-auto border-slate-300 dark:border-slate-600"
                  />
                </td>
                <td className="border border-slate-200 dark:border-slate-700 py-2 px-3 text-right text-muted-foreground font-mono">₹/kg</td>
              </tr>
              <tr className="odd:bg-white even:bg-slate-50/70 dark:odd:bg-slate-900 dark:even:bg-slate-800/40">
                <td className="border border-slate-200 dark:border-slate-700 py-2 px-3 font-medium">Mould Amortisation / Shuttering</td>
                <td className="border border-slate-200 dark:border-slate-700 py-2 px-2 text-center font-mono font-bold text-[11px]">Steel Bed</td>
                <td className="border border-slate-200 dark:border-slate-700 py-2 px-2 text-center">
                  <Input
                    type="number"
                    value={mouldAmortRate}
                    onChange={e => setMouldAmortRate(Number(e.target.value) || 0)}
                    className="h-7 w-28 text-center font-mono text-xs mx-auto border-slate-300 dark:border-slate-600"
                  />
                </td>
                <td className="border border-slate-200 dark:border-slate-700 py-2 px-3 text-right text-muted-foreground font-mono">₹/m²</td>
              </tr>
              <tr className="odd:bg-white even:bg-slate-50/70 dark:odd:bg-slate-900 dark:even:bg-slate-800/40">
                <td className="border border-slate-200 dark:border-slate-700 py-2 px-3 font-medium">Casting & Curing Labour</td>
                <td className="border border-slate-200 dark:border-slate-700 py-2 px-2 text-center font-mono font-bold text-[11px]">Steam Cure</td>
                <td className="border border-slate-200 dark:border-slate-700 py-2 px-2 text-center">
                  <Input
                    type="number"
                    value={labourRatePerM3}
                    onChange={e => setLabourRatePerM3(Number(e.target.value) || 0)}
                    className="h-7 w-28 text-center font-mono text-xs mx-auto border-slate-300 dark:border-slate-600"
                  />
                </td>
                <td className="border border-slate-200 dark:border-slate-700 py-2 px-3 text-right text-muted-foreground font-mono">₹/m³</td>
              </tr>
              <tr className="odd:bg-white even:bg-slate-50/70 dark:odd:bg-slate-900 dark:even:bg-slate-800/40">
                <td className="border border-slate-200 dark:border-slate-700 py-2 px-3 font-medium">Lifting Inserts, Loops & Grout</td>
                <td className="border border-slate-200 dark:border-slate-700 py-2 px-2 text-center font-mono font-bold text-[11px]">Non-Shrink</td>
                <td className="border border-slate-200 dark:border-slate-700 py-2 px-2 text-center">
                  <Input
                    type="number"
                    value={accessoriesRatePerElem}
                    onChange={e => setAccessoriesRatePerElem(Number(e.target.value) || 0)}
                    className="h-7 w-28 text-center font-mono text-xs mx-auto border-slate-300 dark:border-slate-600"
                  />
                </td>
                <td className="border border-slate-200 dark:border-slate-700 py-2 px-3 text-right text-muted-foreground font-mono">₹/elem</td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Table B: Commercial Workout & Quotation Pricing */}
        <div className="rounded-xl border border-slate-300 dark:border-slate-700 bg-card overflow-hidden shadow-xs flex flex-col justify-between">
          <div>
            <div className="border-b border-slate-300 dark:border-slate-700 bg-slate-100/80 dark:bg-slate-800/80 px-3.5 py-2.5 flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-100">
                Commercial Summary & Final Quoted Rates
              </span>
              <Badge variant="outline" className="border-emerald-500/40 text-emerald-600 font-mono text-[10px]">
                Active Workout
              </Badge>
            </div>
            <table className="w-full text-xs border-collapse border border-slate-300 dark:border-slate-700">
              <tbody className="divide-y divide-slate-200 dark:divide-slate-700">
                <tr className="odd:bg-white even:bg-slate-50/70 dark:odd:bg-slate-900 dark:even:bg-slate-800/40">
                  <td className="border border-slate-200 dark:border-slate-700 py-2.5 px-3 font-medium text-foreground">
                    1. Basic Precast Fabrication Cost
                  </td>
                  <td className="border border-slate-200 dark:border-slate-700 py-2.5 px-3 text-right font-mono font-bold text-foreground">
                    ₹{totals.totalBasicCost.toLocaleString("en-IN")}
                  </td>
                </tr>
                <tr className="odd:bg-white even:bg-slate-50/70 dark:odd:bg-slate-900 dark:even:bg-slate-800/40">
                  <td className="border border-slate-200 dark:border-slate-700 py-2.5 px-3 font-medium text-foreground">
                    <div className="flex items-center gap-2">
                      <span>2. Outstation Freight / Transport Allowance</span>
                      <Input
                        type="number"
                        value={transportPerTonne}
                        onChange={e => setTransportPerTonne(Number(e.target.value) || 0)}
                        className="h-6 w-20 text-center font-mono text-[11px] border-slate-300 dark:border-slate-600"
                      />
                      <span className="text-[10px] text-muted-foreground font-mono">₹/t</span>
                    </div>
                  </td>
                  <td className="border border-slate-200 dark:border-slate-700 py-2.5 px-3 text-right font-mono font-bold text-foreground">
                    ₹{commercial.totalTransportInr.toLocaleString("en-IN")}
                  </td>
                </tr>
                <tr className="odd:bg-white even:bg-slate-50/70 dark:odd:bg-slate-900 dark:even:bg-slate-800/40">
                  <td className="border border-slate-200 dark:border-slate-700 py-2.5 px-3 font-medium text-foreground">
                    <div className="flex items-center gap-2">
                      <span>3. Contractor Overheads & Margin</span>
                      <Input
                        type="number"
                        value={profitMarginPct}
                        onChange={e => setProfitMarginPct(Number(e.target.value) || 0)}
                        className="h-6 w-16 text-center font-mono text-[11px] border-slate-300 dark:border-slate-600"
                      />
                      <span className="text-[10px] text-muted-foreground font-mono">%</span>
                    </div>
                  </td>
                  <td className="border border-slate-200 dark:border-slate-700 py-2.5 px-3 text-right font-mono font-bold text-foreground">
                    ₹{commercial.profitMarginInr.toLocaleString("en-IN")}
                  </td>
                </tr>
                <tr className="bg-emerald-500/10 font-bold border-t-2 border-emerald-500/30">
                  <td className="border border-emerald-500/30 py-3 px-3 text-emerald-800 dark:text-emerald-300 text-sm">
                    Total Quoted Commercial Value (₹)
                  </td>
                  <td className="border border-emerald-500/30 py-3 px-3 text-right font-mono text-base font-bold text-emerald-800 dark:text-emerald-300">
                    ₹{commercial.finalQuotedValue.toLocaleString("en-IN")}
                  </td>
                </tr>
                <tr className="bg-slate-100/60 dark:bg-slate-800/50">
                  <td className="border border-slate-200 dark:border-slate-700 py-2.5 px-3 font-medium text-slate-700 dark:text-slate-300">
                    Running Metre Commercial Rate ({commercial.wallLengthM}m boundary run)
                  </td>
                  <td className="border border-slate-200 dark:border-slate-700 py-2.5 px-3 text-right font-mono font-bold text-foreground">
                    ₹{commercial.runningMetreRate.toLocaleString("en-IN")} / m
                  </td>
                </tr>
                <tr className="bg-slate-100/60 dark:bg-slate-800/50">
                  <td className="border border-slate-200 dark:border-slate-700 py-2.5 px-3 font-medium text-slate-700 dark:text-slate-300">
                    Square Foot Surface Rate ({Math.round(commercial.wallAreaSqFt)} sq.ft wall face)
                  </td>
                  <td className="border border-slate-200 dark:border-slate-700 py-2.5 px-3 text-right font-mono font-bold text-foreground">
                    ₹{commercial.areaRateSqFt} / sq.ft
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Action Footer */}
          <div className="p-3 bg-slate-50 dark:bg-slate-900 border-t border-slate-300 dark:border-slate-700 flex items-center justify-between gap-3">
            <div className="text-[11px] text-muted-foreground">
              Clicking generate synchronizes the full BOQ workout directly into Sales Quotation lines.
            </div>
            <Button
              onClick={handleGenerateQuotation}
              disabled={isGeneratingQuote}
              className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs cursor-pointer px-4 h-8 gap-1.5 shadow-xs"
            >
              <Sparkles className="size-3.5" />
              {isGeneratingQuote ? "Generating..." : "Generate Quotation From BOQ →"}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
