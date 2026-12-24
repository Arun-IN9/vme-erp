import React, { useState, useMemo, useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { reportLoadError } from "@/lib/db-errors";
import { toast } from "sonner";
import {
  Layers3,
  HardHat,
  Database,
  Download,
  FileSpreadsheet,
  CheckCircle2,
  ExternalLink,
  Search,
  Filter,
  RefreshCw,
  Plus,
  Trash2,
  Sliders,
  Sparkles,
  ArrowRight,
  Printer,
  Table,
  Box,
  Check,
  Building,
  Ruler,
  Tag,
  QrCode,
  FileText,
  Warehouse,
  PackageCheck,
  Calculator,
  Eye,
  X,
  ArrowLeft,
  ChevronRight,
  ChevronLeft,
  ChevronDown,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { barWeight, unitWeight, type Bar, type Inputs, type ProductModule, type Run } from "@/lib/engine";
import { VERIFIED_PT_TANK_WEIGHTS, getTankCapacityKey, VERIFIED_MONOLITHIC_10_5KL_BOQ } from "@/lib/products/tank-reference";
import {
  fetchTankUnits,
  assignStockUnits,
  addOrderTanks,
  createStockPieces,
  linkTankElements,
  tankSizeLabel,
  tankNoLabel,
  pieceSlotLabel,
  type TankUnit,
  completeSets,
  tankSetPieces,
  tankItemForScheduleElement,
  PIECE_SHORT,
  type TankItem,
  isCastedStage,
} from "@/lib/tank-units";
import { STANDARD_TANK_CAPACITIES } from "@/lib/tanks-management";

/** Project in Project Master where free stock tanks are cast (no quotation). */
const FREE_STOCK_PROJECT_CODE = "FREE-STOCK";
import {
  useConfiguratorCostRates,
  getConfiguratorCostRates,
  computeConfiguratorGradeMixDetails,
  getConfiguratorSteelRatePerKg,
  type ConfiguratorCostRatesConfig,
  type ConfiguratorGradeMixDetails,
} from "@/lib/configurator-cost-rates";
import { download } from "@/components/model-view";
import { xlsx } from "@/lib/xlsx";
import { saveProject3DLayout } from "@/lib/project-3d-service";
import { cutLength } from "@/lib/shapes";
import {
  ensureTanksDivisionProject,
  generateTankElementMark,
  extractTankCapacity,
  extractTankComponentType,
} from "@/lib/tanks-management";
import {
  detectSalesOrderDivision,
  parseOrderRemarksMeta,
} from "@/lib/division-routing";

export interface ElementCostLine {
  id: string;
  component: string;
  category:
    | "Concrete"
    | "Steel"
    | "Steel Labour"
    | "Consumable"
    | "Plant Machinery"
    | "Over Heads"
    | "Mould"
    | "Painting"
    | "Customization";
  formula: string;
  source: string;
  qty: number;
  unit: string;
  rate: number;
  amount: number;
  mixDetails?: ConfiguratorGradeMixDetails;
}

export interface ElementCostBreakdown {
  concreteQty: number;
  concreteRate: number;
  concreteAmount: number;
  steelKg: number;
  steelRate: number;
  steelAmount: number;
  steelLabourAmount: number;
  consumableAmount: number;
  plantMachineryAmount: number;
  overheadsAmount: number;
  mouldOrFormQty: number;
  mouldOrFormUnit: string;
  mouldOrFormRate: number;
  mouldOrFormAmount: number;
  mouldOrFormLabel: string;
  mouldOrFormFormula: string;
  paintingAmount: number;
  customAllowanceAmount: number;
  rawUnitTotal: number;
  roundedUnitRate: number;
  lines: ElementCostLine[];
}

export interface SteelDiaBreakup {
  diaLabel: string;
  weightKg: number;
}

export interface ItemizedElement {
  id: string;
  mark: string;
  category: "Column" | "Slab" | "Retaining Wall" | "Footing" | "Column Coping" | "Drain Trough" | "Drain Cover" | "Tank Shell" | "Tank Base" | "Tank Roof" | "Manhole Cover" | "Modular Pod" | "Custom";
  name: string;
  subType: string;
  length: number; // mm
  width: number;  // mm
  height: number; // mm
  thickness: number; // mm
  qty: number;
  grade: string;
  volumeM3: number;
  steelWeightKg: number;
  formworkM2: number;
  rebarDetails: string;
  ratePerUnit: number;
  totalCost: number;
  customBBS?: any;
  costBreakdown?: ElementCostBreakdown;
  steelBarsSummary?: SteelDiaBreakup[];
}

/** Reinforcement description of a tank element from its own bars: schedule source (ES schedule, or the ES schedule
 *  re-dimensioned for a customized size), number of bar marks and weight per diameter. */
function describeTankBars(bars: Bar[], withCutouts: boolean, source?: string): string {
  if (!bars.length) return "No bars scheduled";
  const derived = bars.some(b => b.notes?.startsWith("Derived from "));
  const src = bars.map(b => b.notes?.match(/(ES .+?\(S\))/)?.[1]).find(Boolean);
  const head = src ? (derived ? `${src} re-dimensioned` : src) : source ?? "Generated schedule";
  const byDia = new Map<number, number>();
  bars.forEach(b => byDia.set(b.dia, (byDia.get(b.dia) || 0) + barWeight(b)));
  const dias = [...byDia.entries()].sort((a, b) => a[0] - b[0]).map(([d, w]) => `T${d} ${w.toFixed(1)} kg`).join(", ");
  return `${head} · ${new Set(bars.map(b => b.mark)).size} marks: ${dias}${withCutouts ? " + IS 456 cutout trimmers" : ""}`;
}

function summarizeBarsByDia(bars: Bar[]): SteelDiaBreakup[] {
  if (!Array.isArray(bars) || bars.length === 0) return [];
  const byDia = new Map<number, number>();
  bars.forEach((b) => {
    const w = barWeight(b);
    if (w > 0) {
      const d = Number(b.dia) || 0;
      byDia.set(d, (byDia.get(d) || 0) + w);
    }
  });
  return Array.from(byDia.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([dia, weight]) => ({
      diaLabel: dia === 12.9 ? "12.9 mm (PT / Lifting)" : `${dia} mm`,
      weightKg: Number(weight.toFixed(2)),
    }));
}

function buildCostBreakdown(opts: {
  grade: string;
  vol: number;
  steelKg: number;
  costRates: ConfiguratorCostRatesConfig;
  mouldQty?: number;
  mouldUnit?: string;
  mouldRate?: number;
  mouldExactAmount?: number;
  mouldLabel?: string;
  mouldFormula?: string;
  mouldSource?: string;
  paintingQty?: number;
  paintingExactAmount?: number;
  paintingFormula?: string;
  paintingSource?: string;
  customAllowance?: number;
}): { ratePerUnit: number; totalCost: number; costBreakdown: ElementCostBreakdown } {
  const mixDetails = computeConfiguratorGradeMixDetails(opts.costRates, opts.grade);
  const concreteRate = mixDetails.totalRatePerM3;
  const steelRate = getConfiguratorSteelRatePerKg(opts.costRates);
  const act = opts.costRates.activityRates;

  const volClean = Number(opts.vol.toFixed(3));
  const steelClean = Number(opts.steelKg.toFixed(2));

  const concreteAmount = Number((volClean * concreteRate).toFixed(2));
  const steelAmount = Number((steelClean * steelRate).toFixed(2));
  const steelLabourAmount = Number((steelClean * act.steelLabourPerKg).toFixed(2));
  const consumableAmount = Number((volClean * act.consumablePerM3).toFixed(2));
  const plantMachineryAmount = Number((volClean * act.plantMachineryPerM3).toFixed(2));
  const overheadsAmount = Number((volClean * act.overheadsPerM3).toFixed(2));

  const mouldQty = opts.mouldQty ?? 0;
  const mouldRate = opts.mouldRate ?? 0;
  const mouldUnit = opts.mouldUnit || "unit";
  const mouldLabel = opts.mouldLabel || "Mould";
  const mouldFormula =
    opts.mouldFormula ||
    (mouldUnit === "m²" ? "Contact Formwork Area × Rate/m²" : "Allocated Mould Amortisation");
  const mouldAmount =
    opts.mouldExactAmount !== undefined
      ? Number(opts.mouldExactAmount.toFixed(2))
      : Number((mouldQty * mouldRate).toFixed(2));

  const paintingQty = opts.paintingQty ?? 0;
  const paintingAmount =
    opts.paintingExactAmount !== undefined ? Number(opts.paintingExactAmount.toFixed(2)) : 0;

  const customAllowanceAmount =
    opts.customAllowance && opts.customAllowance > 0 ? Number(opts.customAllowance.toFixed(2)) : 0;

  const lines: ElementCostLine[] = [
    {
      id: "concrete",
      component: `Concrete (${mixDetails.grade})`,
      category: "Concrete",
      formula: "Net Volume (m³) × Grade Design Mix Rate",
      source: `Cost Rate Table · ${mixDetails.grade} Mix`,
      qty: volClean,
      unit: "m³",
      rate: concreteRate,
      amount: concreteAmount,
      mixDetails,
    },
    {
      id: "steel",
      component: "Steel",
      category: "Steel",
      formula: "BBS Steel Weight (kg) × Rebar Rate/kg",
      source: `Cost Rate Table · Steel (₹${(steelRate * 1000).toLocaleString("en-IN")}/Tn)`,
      qty: steelClean,
      unit: "kg",
      rate: steelRate,
      amount: steelAmount,
    },
    {
      id: "steel-labour",
      component: "Steel Labour",
      category: "Steel Labour",
      formula: "BBS Steel Weight (kg) × Fabrication Labour Rate/kg",
      source: "Cost Rate Table · Activity Rate",
      qty: steelClean,
      unit: "kg",
      rate: act.steelLabourPerKg,
      amount: steelLabourAmount,
    },
    {
      id: "consumable",
      component: "Consumable",
      category: "Consumable",
      formula: "Net Volume (m³) × Consumables Rate/m³",
      source: "Cost Rate Table · Activity Rate",
      qty: volClean,
      unit: "m³",
      rate: act.consumablePerM3,
      amount: consumableAmount,
    },
    {
      id: "plant-machinery",
      component: "Plant Machinery",
      category: "Plant Machinery",
      formula: "Net Volume (m³) × Batching & Crane Rate/m³",
      source: "Cost Rate Table · Activity Rate",
      qty: volClean,
      unit: "m³",
      rate: act.plantMachineryPerM3,
      amount: plantMachineryAmount,
    },
    {
      id: "overheads",
      component: "Over Heads",
      category: "Over Heads",
      formula: "Net Volume (m³) × Factory Overhead Rate/m³",
      source: "Cost Rate Table · Activity Rate",
      qty: volClean,
      unit: "m³",
      rate: act.overheadsPerM3,
      amount: overheadsAmount,
    },
  ];

  if (mouldAmount > 0) {
    lines.push({
      id: "mould",
      component: mouldLabel,
      category: "Mould",
      formula: mouldFormula,
      source: opts.mouldSource || "Cost Rate Table · Mould Rate",
      qty: Number(mouldQty.toFixed(4)),
      unit: mouldUnit,
      rate: mouldRate,
      amount: mouldAmount,
    });
  }

  if (paintingAmount > 0) {
    lines.push({
      id: "painting",
      component: "Painting",
      category: "Painting",
      formula: opts.paintingFormula || "Allocated Waterproofing & Exterior Painting",
      source: opts.paintingSource || "Cost Rate Table · Painting",
      qty: Number(paintingQty.toFixed(4)),
      unit: "share",
      rate: act.tankPaintingCost,
      amount: paintingAmount,
    });
  }

  if (customAllowanceAmount > 0) {
    lines.push({
      id: "custom-allowance",
      component: "Custom AutoCAD Fabrication Allowance",
      category: "Customization",
      formula: "Custom Blockout / DWG Tooling Surcharge",
      source: "Cost Rate Table · Custom Allowance",
      qty: 1,
      unit: "unit",
      rate: customAllowanceAmount,
      amount: customAllowanceAmount,
    });
  }

  const rawUnitTotal = Number(lines.reduce((s, l) => s + l.amount, 0).toFixed(2));
  const roundedUnitRate = Math.round(rawUnitTotal);

  return {
    ratePerUnit: roundedUnitRate,
    totalCost: roundedUnitRate,
    costBreakdown: {
      concreteQty: volClean,
      concreteRate,
      concreteAmount,
      steelKg: steelClean,
      steelRate,
      steelAmount,
      steelLabourAmount,
      consumableAmount,
      plantMachineryAmount,
      overheadsAmount,
      mouldOrFormQty: mouldQty > 0 ? Number(mouldQty.toFixed(4)) : 0,
      mouldOrFormUnit: mouldUnit,
      mouldOrFormRate: mouldRate,
      mouldOrFormAmount: mouldAmount,
      mouldOrFormLabel: mouldLabel,
      mouldOrFormFormula: mouldFormula,
      paintingAmount,
      customAllowanceAmount,
      rawUnitTotal,
      roundedUnitRate,
      lines,
    },
  };
}

const formatNumber = (value: number, digits = 0) =>
  new Intl.NumberFormat("en-IN", { maximumFractionDigits: digits }).format(value);
const money = (value: number, digits = 0) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: digits }).format(value);

/**
 * Extracts and itemizes every distinct physical precast element
 * from the active run/inputs for Compound Wall, Drain, Tank, Toilet, etc.
 * Supports embedding the Quotation Number into element marks and names for factory-floor uniqueness.
 */
export function extractItemizedElements(
  m: ProductModule,
  r: Run,
  inputs: Inputs,
  quotationNo?: string,
  costRatesInput?: ConfiguratorCostRatesConfig,
): ItemizedElement[] {
  const elements: ItemizedElement[] = [];
  const pKey = m.key;
  const grade = String(inputs["grade"] ?? "M40");
  const costRates = costRatesInput ?? getConfiguratorCostRates();
  const act = costRates.activityRates;

  if (pKey === "wall") {
    const rawBays = inputs["baysConfig"];
    let bays: any[] = [];
    try {
      if (rawBays) bays = JSON.parse(String(rawBays));
    } catch {}
    if (!Array.isArray(bays) || bays.length === 0) {
      const bayCount = Math.max(1, Math.ceil((Number(inputs["length"]) || 50000) / (Number(inputs["spacing"]) || 6820)));
      bays = Array.from({ length: bayCount }, (_, i) => ({
        id: `bay-${i + 1}`,
        length: Number(inputs["spacing"]) || 6820,
        groundDelta: 0,
        angle: 0,
        pieces: [
          { id: `p-${i}-1`, type: "hcs_retaining", name: "HCS Retaining Panel (HCRW)", width: Number(inputs["spacing"]) || 6820, height: 1200, thickness: 150, grade: "M40", isRetaining: true },
          { id: `p-${i}-2`, type: "hcs_wall", name: "HCS Wall Panel", width: Number(inputs["spacing"]) || 6820, height: 1200, thickness: 120, grade: "M40", isRetaining: false },
          { id: `p-${i}-3`, type: "coping_beam", name: "Coping Cap Beam", width: Number(inputs["spacing"]) || 6820, height: 150, thickness: 300, grade: "M30", isRetaining: false },
        ]
      }));
    }

    const colCount = bays.length + 1;
    const footingCount = bays.length + 1;
    const wallH = Number(inputs["height"]) || 2400;

    // Canonical steel quantities directly from r.bars (Single Source of Truth)
    const colBars = (r.bars || []).filter(b => b.element.toLowerCase().includes("col") || b.mark.startsWith("HC") || b.mark.startsWith("GC") || b.mark.startsWith("AC") || b.element === "Post");
    const colTotalSteel = colBars.reduce((s, b) => s + barWeight(b), 0);
    const unitColSteel = colCount > 0 && colTotalSteel > 0 ? Number((colTotalSteel / colCount).toFixed(2)) : 33.74;

    const ftgBars = (r.bars || []).filter(b => b.element.toLowerCase().includes("footing") || b.mark.startsWith("PF") || b.mark.startsWith("F"));
    const ftgTotalSteel = ftgBars.reduce((s, b) => s + barWeight(b), 0);
    const unitFtgSteel = footingCount > 0 && ftgTotalSteel > 0 ? Number((ftgTotalSteel / footingCount).toFixed(2)) : 41.08;

    // Count piece types across bays to compute exact canonical unit weights
    let totalRetCount = 0;
    let totalCopCount = 0;
    let totalStdPanelCount = 0;
    bays.forEach(bay => {
      const bayPieces = bay.pieces && bay.pieces.length > 0 ? bay.pieces : [
        { type: "hcs_retaining", isRetaining: true },
        { type: "hcs_wall", isRetaining: false },
        { type: "coping_beam", isRetaining: false },
      ];
      bayPieces.forEach((p: any) => {
        if (p.isRetaining || p.type === "hcs_retaining") totalRetCount++;
        else if (p.type === "coping_beam" || p.name?.toLowerCase().includes("coping")) totalCopCount++;
        else if (!p.isCustom && p.type !== "custom") totalStdPanelCount++;
      });
    });

    const retBars = (r.bars || []).filter(b => b.element.toLowerCase().includes("retaining") || b.mark.startsWith("RW"));
    const retTotalSteel = retBars.reduce((s, b) => s + barWeight(b), 0);
    const unitRetSteel = totalRetCount > 0 && retTotalSteel > 0 ? Number((retTotalSteel / totalRetCount).toFixed(2)) : 44.07;

    const copBars = (r.bars || []).filter(b => b.element.toLowerCase().includes("coping") || b.mark.startsWith("CW"));
    const copTotalSteel = copBars.reduce((s, b) => s + barWeight(b), 0);
    const unitCopSteel = totalCopCount > 0 && copTotalSteel > 0 ? Number((copTotalSteel / totalCopCount).toFixed(2)) : 23.56;

    const panelBars = (r.bars || []).filter(b => (b.element.toLowerCase().includes("panel") || b.element.toLowerCase().includes("wall")) && !b.element.toLowerCase().includes("retaining") && (b.mark.startsWith("HW") || b.mark.startsWith("WP") || b.mark.startsWith("CP")));
    const panelTotalSteel = panelBars.reduce((s, b) => s + barWeight(b), 0);
    const unitPanelSteel = totalStdPanelCount > 0 && panelTotalSteel > 0 ? Number((panelTotalSteel / totalStdPanelCount).toFixed(2)) : 33.74;

    // 1. Columns / Posts
    for (let c = 1; c <= colCount; c++) {
      const bayPost = bays[c - 1]?.post || bays[c - 2]?.post || bays[0]?.post;
      const cW = Number(bayPost?.width) || 250;
      const cD = Number(bayPost?.depth) || 350;
      const configuredPostH = (bayPost?.height && bayPost.height > 0)
        ? bayPost.height
        : Number(inputs["postHeight"]);
      const cH = configuredPostH > 0 ? configuredPostH : wallH + 1000; // includes foundation socket embedment
      const vol = (cW * cD * cH) / 1e9;
      const steel = unitColSteel;
      const formwork = (2 * (cW + cD) * cH) / 1e6;
      const colCost = buildCostBreakdown({
        grade: "M45",
        vol,
        steelKg: steel,
        costRates,
        mouldQty: formwork,
        mouldUnit: "m²",
        mouldRate: act.wallColumnFormworkPerM2,
        mouldLabel: "Mould & Column Formwork",
        mouldFormula: "Column Formwork Area × Formwork Rate/m²",
        mouldSource: "Cost Rate Table · Column Formwork",
      });
      elements.push({
        id: `cw-col-${c}`,
        mark: `CW-COL-${String(c).padStart(2, "0")}`,
        category: "Column",
        name: `Precast Column (H-Post ${cW}×${cD})`,
        subType: "Precast Column",
        length: cW,
        width: cD,
        height: cH,
        thickness: Math.min(cW, cD),
        qty: 1,
        grade: "M45",
        volumeM3: Number(vol.toFixed(3)),
        steelWeightKg: steel,
        formworkM2: Number(formwork.toFixed(2)),
        rebarDetails: "8T12 vertical bars + T8@150 c/c confining links",
        ...colCost,
        steelBarsSummary: summarizeBarsByDia(colBars),
        customBBS: bays[c - 1]?.post?.customBBS || bays[0]?.post?.customBBS,
      });
    }

    // 2. Footings
    for (let f = 1; f <= footingCount; f++) {
      const bayFtg = bays[f - 1]?.footing || bays[f - 2]?.footing || bays[0]?.footing;
      const fL = Number(bayFtg?.length) || 2500;
      const fW = Number(bayFtg?.width) || 1250;
      const fThk = Number(bayFtg?.thickness) || 200;
      const sH = Number(bayFtg?.socketDepth) || 500;
      const ftgType = bayFtg?.type || "centric";
      const vol = (fL * fW * fThk + 500 * 400 * sH) / 1e9;
      const steel = unitFtgSteel;
      const formwork = (2 * (fL + fW) * fThk + fL * fW + 2 * (500 + 400) * sH) / 1e6;
      const ftgCost = buildCostBreakdown({
        grade: "M35",
        vol,
        steelKg: steel,
        costRates,
        mouldQty: formwork,
        mouldUnit: "m²",
        mouldRate: act.wallFootingFormworkPerM2,
        mouldLabel: "Mould & Footing Socket Shuttering",
        mouldFormula: "Footing Formwork Area × Formwork Rate/m²",
        mouldSource: "Cost Rate Table · Footing Formwork",
      });
      elements.push({
        id: `cw-ftg-${f}`,
        mark: `CW-FTG-${String(f).padStart(2, "0")}`,
        category: "Footing",
        name: `Precast Isolated Footing Socket (${fL}×${fW}${ftgType === "eccentric" ? " Eccentric" : ""})`,
        subType: "Footing",
        length: fL,
        width: fW,
        height: fThk + sH,
        thickness: fThk,
        qty: 1,
        grade: "M35",
        volumeM3: Number(vol.toFixed(3)),
        steelWeightKg: steel,
        formworkM2: Number(formwork.toFixed(2)),
        rebarDetails: "T12@150 c/c bottom mat + socket pocket dowels & ties",
        ...ftgCost,
        steelBarsSummary: summarizeBarsByDia(ftgBars),
        customBBS: bays[f - 1]?.footing?.customBBS || bays[0]?.footing?.customBBS,
      });
    }

    // 3. Slabs, Retaining Panels, and Coping per Bay
    bays.forEach((bay, bIdx) => {
      const bayNum = bIdx + 1;
      const bayPieces = bay.pieces && bay.pieces.length > 0 ? bay.pieces : [
        { id: `p-${bIdx}-1`, type: "hcs_retaining", name: "HCS Retaining Panel (HCRW)", width: bay.length || 6820, height: 1200, thickness: 150, grade: "M40", isRetaining: true },
        { id: `p-${bIdx}-2`, type: "hcs_wall", name: "HCS Wall Panel", width: bay.length || 6820, height: 1200, thickness: 120, grade: "M40", isRetaining: false },
        { id: `p-${bIdx}-3`, type: "coping_beam", name: "Coping Cap Beam", width: bay.length || 6820, height: 150, thickness: 300, grade: "M30", isRetaining: false },
      ];

      bayPieces.forEach((piece: any, pIdx: number) => {
        const isRet = piece.isRetaining || piece.type === "hcs_retaining";
        const isCoping = piece.type === "coping_beam" || piece.name?.toLowerCase().includes("coping");
        const pW = Number(piece.width) || Number(bay.length) || 6820;
        const pH = Number(piece.height) || 1200;
        const pT = Number(piece.thickness) || (isRet ? 150 : isCoping ? 300 : 120);

        const isCustom = (piece as any).isCustom || piece.type === "custom" || piece.name?.toLowerCase().includes("custom") || (piece as any).isCut;
        let cat: ItemizedElement["category"] = isCustom ? "Custom" : "Slab";
        let subType = isCustom ? "Custom Precast Panel" : "Solid Slab";
        let defaultName = isCustom ? `Custom Precast Wall Panel (${(pW / 1000).toFixed(1)}m)` : "Precast Solid Wall Slab";
        let rebar = isCustom ? `Custom Rebar Cage (${(pW / 1000).toFixed(1)}m length)` : "T10@150 horizontal + T8@200 vertical";
        
        // Exact steel calculation matching canonical r.bars
        let steel = 0;
        if (piece.customBBS) {
          try {
            const parsed = typeof piece.customBBS === "string" ? JSON.parse(piece.customBBS) : piece.customBBS;
            if (Array.isArray(parsed) && parsed.length > 0) {
              steel = parsed.reduce((s: number, b: any) => {
                const count = Number(b.count ?? b.qty) || 2;
                const len = Number(b.length) || (b.dims?.B ? Number(b.dims.B) : pW - 50);
                const dia = Number(b.dia) || 10;
                return s + count * (len / 1000) * ((dia * dia) / 162);
              }, 0);
            }
          } catch {}
        }
        
        if (steel === 0) {
          if (isRet) {
            cat = "Retaining Wall";
            subType = "Precast Wall";
            defaultName = "HCS Retaining Panel (HCRW)";
            rebar = "8-T10 Strands + T8@200 Skin Mesh";
            steel = unitRetSteel;
          } else if (isCoping) {
            cat = "Column Coping";
            subType = "Column Coping";
            defaultName = isCustom ? `Custom Coping Cap Beam (${(pW / 1000).toFixed(1)}m)` : "Precast Coping Cap Beam";
            rebar = "4-T10 main bars + T8@250 ties";
            steel = unitCopSteel;
          } else if (isCustom) {
            const mainWeight = 6 * ((pW - 50) / 1000) * ((12 * 12) / 162);
            const linkCount = Math.max(4, Math.floor((pW - 50) / 200));
            const tieCutLenM = cutLength("M_T1", { A: 80, B: Math.max(100, pH - 50), C: Math.max(100, pT - 50), D: Math.max(100, pH - 50), E: Math.max(100, pT - 50) }, 8) / 1000;
            const tieWeight = linkCount * tieCutLenM * ((8 * 8) / 162);
            steel = Number((mainWeight + tieWeight).toFixed(2));
          } else {
            cat = "Slab";
            subType = "Wall Panel";
            defaultName = "Prestressed HCS Wall Panel";
            rebar = "6-T10 PC Strands + T8@250 Vertical Mesh";
            steel = unitPanelSteel;
          }
        }

        const vol = (pW * pH * pT) / 1e9;
        const formwork = (2 * (pW * pH) + 2 * (pW * pT) + 2 * (pH * pT)) / 1e6;

        const markCode = isCustom
          ? isCoping
            ? `CW-CUST-COP-B${bayNum}`
            : `CW-CUSTOM-B${bayNum}-P${pIdx + 1}`
          : isRet
          ? `CW-RET-B${bayNum}-P${pIdx + 1}`
          : isCoping
          ? `CW-COP-B${bayNum}`
          : `CW-PANEL-B${bayNum}-P${pIdx + 1}`;

        const panelGrade = piece.grade || (isRet ? "M40" : "M35");
        const panelCost = buildCostBreakdown({
          grade: panelGrade,
          vol,
          steelKg: steel,
          costRates,
          mouldQty: formwork,
          mouldUnit: "m²",
          mouldRate: act.wallPanelFormworkPerM2,
          mouldLabel: isRet
            ? "Mould & Retaining Prestress Bed"
            : isCoping
            ? "Mould & Coping Cap Shuttering"
            : "Mould & Wall Casting Bed",
          mouldFormula: "Panel Formwork Area × Formwork Rate/m²",
          mouldSource: "Cost Rate Table · Panel Formwork",
        });

        elements.push({
          id: `cw-piece-b${bayNum}-p${pIdx + 1}`,
          mark: markCode,
          category: cat,
          name: piece.name || defaultName,
          subType: subType,
          length: pW,
          width: pH,
          height: pT,
          thickness: pT,
          qty: 1,
          grade: panelGrade,
          volumeM3: Number(vol.toFixed(3)),
          steelWeightKg: steel,
          formworkM2: Number(formwork.toFixed(2)),
          rebarDetails: piece.customBBS ? "Custom Reinforcement Schedule" : rebar,
          ...panelCost,
          steelBarsSummary: summarizeBarsByDia(isRet ? retBars : isCoping ? copBars : panelBars),
          customBBS: piece.customBBS,
        });
      });
    });

    // Project-wide exact reconciliation with canonical r.steel and r.concrete
    const targetSteel = Math.round(r.steel);
    const sumSteel = elements.reduce((s, e) => s + e.steelWeightKg * e.qty, 0);
    if (targetSteel > 0 && sumSteel > 0 && Math.abs(sumSteel - targetSteel) > 0.01) {
      const ratio = targetSteel / sumSteel;
      let accSteel = 0;
      elements.forEach((el, idx) => {
        if (idx === elements.length - 1) {
          el.steelWeightKg = Math.max(0, Number((targetSteel - accSteel).toFixed(2)));
        } else {
          el.steelWeightKg = Number((el.steelWeightKg * ratio).toFixed(2));
          accSteel += el.steelWeightKg * el.qty;
        }
      });
    }

    const targetVol = Number(r.concrete.toFixed(2));
    const sumVol = elements.reduce((s, e) => s + e.volumeM3 * e.qty, 0);
    if (targetVol > 0 && sumVol > 0 && Math.abs(sumVol - targetVol) > 0.001) {
      const ratio = targetVol / sumVol;
      let accVol = 0;
      elements.forEach((el, idx) => {
        if (idx === elements.length - 1) {
          el.volumeM3 = Math.max(0, Number((targetVol - accVol).toFixed(3)));
        } else {
          el.volumeM3 = Number((el.volumeM3 * ratio).toFixed(3));
          accVol += el.volumeM3 * el.qty;
        }
      });
    }

    return elements;
  }

  if (pKey === "drain") {
    const rawPieces = inputs["piecesConfig"];
    let pieces: any[] = [];
    try {
      if (rawPieces) pieces = JSON.parse(String(rawPieces));
    } catch {}
    if (!Array.isArray(pieces) || pieces.length === 0) {
      const runM = Number(inputs["run"]) || Number(inputs["length"]) || 30000;
      const unitL = Number(inputs["unitLength"]) || 1500;
      const count = Math.max(1, Math.ceil(runM / unitL));
      pieces = Array.from({ length: count }, (_, i) => ({
        id: `dp-${i + 1}`,
        mark: `UD-${String(i + 1).padStart(2, "0")}`,
        type: "standard",
        length: unitL,
        width: Number(inputs["width"]) || 600,
        depth: Number(inputs["depth"]) || 600,
        wallT: Number(inputs["wallT"]) || 100,
        baseT: Number(inputs["baseT"]) || 100,
        coverT: Number(inputs["coverT"]) || 100,
      }));
    }

    const hasCover = String(inputs["cover"]).toLowerCase() === "yes" || String(inputs["cover"]) === "true";

    pieces.forEach((piece, idx) => {
      const pL = Number(piece.length) || Number(inputs["unitLength"]) || 1500;
      const pW = Number(piece.width) || Number(inputs["width"]) || 600;
      const pD = Number(piece.depth) || Number(inputs["depth"]) || 600;
      const pWallT = Number(piece.wallT) || Number(inputs["wallT"]) || 100;
      const pBaseT = Number(piece.baseT) || Number(inputs["baseT"]) || 100;
      const pCoverT = Number(piece.coverT) || Number(inputs["coverT"]) || 100;

      const outerW = pW + 2 * pWallT;
      const troughVol = ((outerW * pBaseT + 2 * pWallT * pD) * pL) / 1e9;
      const troughSteel = troughVol * 95;
      const troughForm = ((outerW + 2 * (pD + pBaseT)) * pL + 2 * (outerW * (pD + pBaseT) - pW * pD)) / 1e6;

      const isCustom = piece.type === "custom" || (piece.pipeHole && piece.pipeHole !== "None") || (piece.siteCut && piece.siteCut !== "None");

      const troughCost = buildCostBreakdown({
        grade,
        vol: troughVol,
        steelKg: troughSteel,
        costRates,
        mouldQty: troughForm,
        mouldUnit: "m²",
        mouldRate: act.drainTroughFormworkPerM2,
        mouldLabel: "Mould & U-Drain Steel Formwork",
        mouldFormula: "Inner & Outer Formwork Area × Formwork Rate/m²",
        mouldSource: "Cost Rate Table · Drain Trough Formwork",
      });

      // Trough Unit
      elements.push({
        id: `drain-trough-${idx + 1}`,
        mark: piece.mark || `UD-TR-${String(idx + 1).padStart(2, "0")}`,
        category: "Drain Trough",
        name: isCustom ? `Customized U-Drain Unit (${piece.pipeHole || "Special"})` : `Standard U-Drain Modular Trough`,
        subType: "Drain/Trench",
        length: pL,
        width: outerW,
        height: pD + pBaseT,
        thickness: pWallT,
        qty: 1,
        grade,
        volumeM3: Number(troughVol.toFixed(3)),
        steelWeightKg: Number(troughSteel.toFixed(2)),
        formworkM2: Number(troughForm.toFixed(2)),
        rebarDetails: "T10 U-bars @ 150 c/c + 6T10 longitudinal distributors",
        ...troughCost,
        customBBS: piece.customBBS,
      });

      // Cover Slab if applicable
      if (hasCover || piece.hasCover) {
        const coverVol = (outerW * pL * pCoverT) / 1e9;
        const coverSteel = coverVol * 115; // heavy duty traffic mesh
        const coverForm = (2 * (outerW * pL) + 2 * (outerW * pCoverT) + 2 * (pL * pCoverT)) / 1e6;

        const coverCost = buildCostBreakdown({
          grade: "M40",
          vol: coverVol,
          steelKg: coverSteel,
          costRates,
          mouldQty: coverForm,
          mouldUnit: "m²",
          mouldRate: act.drainCoverFormworkPerM2,
          mouldLabel: "Mould & Drain Cover Slab Formwork",
          mouldFormula: "Cover Formwork Area × Formwork Rate/m²",
          mouldSource: "Cost Rate Table · Drain Cover Formwork",
        });

        elements.push({
          id: `drain-cover-${idx + 1}`,
          mark: `UD-COV-${String(idx + 1).padStart(2, "0")}`,
          category: "Drain Cover",
          name: `Precast Heavy Duty Drain Cover Slab (${outerW}×${pL})`,
          subType: "Drain/Trench Cover",
          length: pL,
          width: outerW,
          height: pCoverT,
          thickness: pCoverT,
          qty: 1,
          grade: "M40",
          volumeM3: Number(coverVol.toFixed(3)),
          steelWeightKg: Number(coverSteel.toFixed(2)),
          formworkM2: Number(coverForm.toFixed(2)),
          rebarDetails: "T10@125 c/c top & bot mesh with lifting sockets",
          ...coverCost,
        });
      }
    });

    return elements;
  }

  if (pKey === "tank") {
    const tL = Number(inputs["length"]) || 3500;
    const tW = Number(inputs["width"]) || 2500;
    const tH = Number(inputs["height"]) || 3000;
    const grade = String(inputs["grade"] ?? "M35");
    const construction = String(inputs["construction"] || "Post-tensioned");
    const isMono = construction === "Monolithic";

    // Clean quotation prefix for unique marks and display names
    const cleanQuote = (quotationNo || "").trim();
    const qPrefix = cleanQuote ? cleanQuote.replace(/[\/\\]/g, "-") : "";

    const makeMark = (baseMark: string) => qPrefix ? `${qPrefix}-${baseMark}` : baseMark;
    // Plain names: sizes are in the length/width/height columns and the quote in the mark
    const makeName = (baseName: string) => baseName;

    // Design thicknesses
    const wallT = Number(inputs["wallT"]) || (isMono ? 100 : (tH >= 3000 ? 175 : 150));
    const baseT = Number(inputs["baseT"]) || (isMono ? 150 : 200);
    const roofT = Number(inputs["roofT"]) || (isMono ? 120 : 150);
    const ms = Number(inputs["manhole"]) || 600;

    // Parse tank cutout / holes config & custom AutoCAD replacements
    const holesConfigStr = inputs["tankHolesConfig"] as string | undefined;
    let tankHolesConfig: Record<string, any[]> = {};
    let customMetaByGroup: Record<string, any> = {};
    if (holesConfigStr) {
      try {
        const parsed = typeof holesConfigStr === "string" ? JSON.parse(holesConfigStr) : holesConfigStr;
        for (const [k, v] of Object.entries(parsed)) {
          if (Array.isArray(v)) {
            tankHolesConfig[k] = v;
          } else if (v && typeof v === "object") {
            if (Array.isArray((v as any).holes)) {
              tankHolesConfig[k] = (v as any).holes;
            }
            if ((v as any).isCustom || (v as any).customBBS || (v as any).cadFileName) {
              customMetaByGroup[k] = v;
            }
          }
        }
      } catch {}
    }

    const getElemCustomMeta = (markKeys: string[]) => {
      for (const k of markKeys) {
        if (customMetaByGroup[k]) return customMetaByGroup[k];
      }
      return null;
    };

    const getHolesVol = (markKeys: string[], elemThicknessMm: number): number => {
      let volM3 = 0;
      for (const k of markKeys) {
        const holes = (r as any).holesByGroup?.[k] || tankHolesConfig[k] || [];
        for (const h of holes) {
          // Hole editor schema (same as tank.ts): { type: "circle" | "rect" | "cut", dia, width, height }
          const tMm = Number(h.thickness) || elemThicknessMm;
          const dia = Number(h.dia) || Number(h.diameter) || 160;
          if (h.type === "circle" || h.shape === "circle") {
            volM3 += (Math.PI * Math.pow(dia / 2, 2) * tMm) / 1e9;
          } else {
            const w = Number(h.width) || dia;
            const ht = Number(h.height) || dia;
            volM3 += ((h.type === "cut" ? 0.5 : 1) * w * ht * tMm) / 1e9;
          }
        }
      }
      return volM3;
    };

    const hasCutouts = (markKeys: string[]): boolean => {
      return markKeys.some(k => ((r as any).holesByGroup?.[k]?.length > 0) || (tankHolesConfig[k]?.length > 0));
    };

    // Base slab projection (matching tank.ts PROJECTION)
    const baseProj =
      inputs["baseProj"] !== undefined && !isNaN(Number(inputs["baseProj"]))
        ? Number(inputs["baseProj"])
        : 150;

    // Parse all manhole openings so cover slab deduction & separate SS-01 Manhole Cover elements stay 1:1
    type ParsedMh = { sizeL: number; sizeW: number; coverType: string };
    let parsedManholesList: ParsedMh[] = [];
    if (inputs["manholesConfig"]) {
      try {
        const parsedMh =
          typeof inputs["manholesConfig"] === "string"
            ? JSON.parse(String(inputs["manholesConfig"]))
            : inputs["manholesConfig"];
        if (Array.isArray(parsedMh) && parsedMh.length > 0) {
          parsedManholesList = parsedMh.map((mh: any) => ({
            sizeL: Math.max(200, Number(mh?.sizeL) || ms),
            sizeW: Math.max(200, Number(mh?.sizeW) || ms),
            coverType: String(mh?.coverType || "precast"),
          }));
        }
      } catch {}
    }
    if (parsedManholesList.length === 0) {
      const mhCount = Math.max(1, Number(inputs["manholesCount"]) || 1);
      parsedManholesList = Array.from({ length: mhCount }, () => ({
        sizeL: ms,
        sizeW: ms,
        coverType: "precast",
      }));
    }
    const coverOpeningsAreaMm2 = parsedManholesList.reduce(
      (s, mh) => s + mh.sizeL * mh.sizeW,
      0,
    );

    if (isMono) {
      const isMono6Preset =
        (inputs["capacityKL"] !== undefined && Math.abs(Number(inputs["capacityKL"]) - 6) <= 0.5) ||
        (Math.abs(tL - 2000) <= 150 && Math.abs(tW - 1500) <= 150 && Math.abs(tH - 2000) <= 150);
      const isMono10Preset =
        (inputs["capacityKL"] !== undefined && Math.abs(Number(inputs["capacityKL"]) - 10.5) <= 0.5) ||
        (Math.abs(tL - 3000) <= 150 && Math.abs(tW - 1800) <= 150 && Math.abs(tH - 2000) <= 150);
      const isMono12Preset =
        !isMono6Preset &&
        !isMono10Preset &&
        ((inputs["capacityKL"] !== undefined && Math.abs(Number(inputs["capacityKL"]) - 12.5) <= 0.5) ||
          (Math.abs(tL - 3000) <= 150 && Math.abs(tW - 1800) <= 150 && Math.abs(tH - 2400) <= 150));

      // 1. Monolithic Tank Base (Walls + projected Base slab cast monolithically in one mould)
      const cMetaBody = getElemCustomMeta(["Tank", "body", "TK-BODY-01"]);
      const bodyCustom = Boolean(cMetaBody);
      const bodyHolesVol = getHolesVol(["Tank", "body", "TK-BODY-01"], wallT);
      const monoBaseL = tL + 2 * (wallT + baseProj);
      const monoBaseW = tW + 2 * (wallT + baseProj);
      const bodyVol = Math.max(
        0.01,
        (monoBaseL * monoBaseW * baseT + 2 * (tL + 2 * wallT) * wallT * tH + 2 * tW * wallT * tH) / 1e9 -
          bodyHolesVol,
      );
      const bodyVolM3 = bodyCustom && cMetaBody.volumeM3
        ? cMetaBody.volumeM3
        : Number(bodyVol.toFixed(3)); // geometry for every size, so openings always reduce it
      const bodySteelBars = r.bars.filter(b => b.element === "Tank" || b.element === "body");
      // Steel = the element's bars on the BBS (so the schedule, BBS and Total Reinforcement agree).
      const bodySteel = bodySteelBars.length > 0
        ? Number(bodySteelBars.reduce((s, b) => s + barWeight(b), 0).toFixed(2))
        : bodyCustom && cMetaBody.steelWeightKg
        ? cMetaBody.steelWeightKg
        : Number((bodyVol * 105).toFixed(2));

      // 2. Cover Slab with Manhole Opening (Cast separately)
      const cMetaCover = getElemCustomMeta(["Cover Slab", "SS-02", "TK-ROOF-01"]);
      const coverCustom = Boolean(cMetaCover);
      const coverHolesVol = getHolesVol(["Cover Slab", "SS-02", "TK-ROOF-01"], roofT);
      // cover slab overhangs the wall face by roofProjL / roofProjW (ES-PL-02: 50 mm all round)
      const monoCoverL = tL + 2 * (wallT + (Number(inputs["roofProjL"]) || 0));
      const monoCoverW = tW + 2 * (wallT + (Number(inputs["roofProjW"]) || 0));
      const coverVol = Math.max(
        0.01,
        (monoCoverL * monoCoverW * roofT - coverOpeningsAreaMm2 * roofT) / 1e9 - coverHolesVol,
      );
      const coverVolM3 = coverCustom && cMetaCover.volumeM3
        ? cMetaCover.volumeM3
        : Number(coverVol.toFixed(3));
      const coverSteelBars = r.bars.filter(b => b.element === "Cover Slab" || b.element === "SS-02");
      const coverSteel = coverSteelBars.length > 0
        ? Number(coverSteelBars.reduce((s, b) => s + barWeight(b), 0).toFixed(2))
        : coverCustom && cMetaCover.steelWeightKg
        ? cMetaCover.steelWeightKg
        : Number((coverVol * 115).toFixed(2));

      // Volume-proportional split of Tank Mould & Painting so sum equals Cost Rate Table exact total
      const totalMonoVol = Math.max(0.001, bodyVolM3 + coverVolM3);
      const bodyShare = bodyVolM3 / totalMonoVol;
      const coverShare = 1 - bodyShare;
      const bodyMouldAmt = Number((bodyShare * act.tankMouldCost).toFixed(2));
      const coverMouldAmt = Number((act.tankMouldCost - bodyMouldAmt).toFixed(2));
      const bodyPaintAmt = Number((bodyShare * act.tankPaintingCost).toFixed(2));
      const coverPaintAmt = Number((act.tankPaintingCost - bodyPaintAmt).toFixed(2));

      const monoBodyCost = buildCostBreakdown({
        grade,
        vol: bodyVolM3,
        steelKg: bodySteel,
        costRates,
        mouldQty: bodyShare,
        mouldUnit: "share",
        mouldRate: act.tankMouldCost,
        mouldExactAmount: bodyMouldAmt,
        mouldLabel: "Mould",
        mouldFormula: `${(bodyShare * 100).toFixed(1)}% vol share × ₹${act.tankMouldCost.toLocaleString("en-IN")} Tank Mould`,
        mouldSource: `Cost Rate Table · Tank Mould (${(bodyShare * 100).toFixed(1)}% vol share)`,
        paintingQty: bodyShare,
        paintingExactAmount: bodyPaintAmt,
        paintingFormula: `${(bodyShare * 100).toFixed(1)}% vol share × ₹${act.tankPaintingCost.toLocaleString("en-IN")} Painting`,
        paintingSource: `Cost Rate Table · Painting (${(bodyShare * 100).toFixed(1)}% vol share)`,
        customAllowance: bodyCustom ? act.customAutoCadAllowance : 0,
      });
      const monoBodyDiaSummary: SteelDiaBreakup[] = summarizeBarsByDia(bodySteelBars);

      elements.push({
        id: "tk-body-mono",
        mark: makeMark(bodyCustom ? "TK-BODY-CUSTOM" : "TK-BODY-01"),
        category: bodyCustom ? "Custom" : "Tank Shell",
        name: makeName(bodyCustom ? `Custom AutoCAD Tank Base (${cMetaBody.cadFileName || "DWG"})` : "Monolithic Precast Water Tank Base"),
        subType: bodyCustom ? "AutoCAD Custom Piece" : "Monolithic Tank",
        length: tL + 2 * wallT,
        width: tW + 2 * wallT,
        height: tH + baseT,
        thickness: wallT,
        qty: 1,
        grade,
        volumeM3: bodyVolM3,
        steelWeightKg: bodySteel,
        formworkM2: Number(((2 * (tL + 2 * wallT) + 2 * (tW + 2 * wallT)) * (tH + baseT) / 1e6 + (tL * tW) / 1e6).toFixed(2)),
        rebarDetails: bodyCustom
          ? `AutoCAD Custom BBS: ${bodySteelBars.length} Bar Types, ${bodySteel} kg Fe500D (${cMetaBody.cadFileName || "AutoCAD Spec"})`
          : describeTankBars(bodySteelBars, hasCutouts(["Tank", "body"]), "Client production BBS"),
        ...monoBodyCost,
        steelBarsSummary: monoBodyDiaSummary,
      });

      const monoCoverCost = buildCostBreakdown({
        grade,
        vol: coverVolM3,
        steelKg: coverSteel,
        costRates,
        mouldQty: coverShare,
        mouldUnit: "share",
        mouldRate: act.tankMouldCost,
        mouldExactAmount: coverMouldAmt,
        mouldLabel: "Mould",
        mouldFormula: `${(coverShare * 100).toFixed(1)}% vol share × ₹${act.tankMouldCost.toLocaleString("en-IN")} Tank Mould`,
        mouldSource: `Cost Rate Table · Tank Mould (${(coverShare * 100).toFixed(1)}% vol share)`,
        paintingQty: coverShare,
        paintingExactAmount: coverPaintAmt,
        paintingFormula: `${(coverShare * 100).toFixed(1)}% vol share × ₹${act.tankPaintingCost.toLocaleString("en-IN")} Painting`,
        paintingSource: `Cost Rate Table · Painting (${(coverShare * 100).toFixed(1)}% vol share)`,
        customAllowance: coverCustom ? act.customAutoCadAllowance : 0,
      });
      const monoCoverDiaSummary: SteelDiaBreakup[] = summarizeBarsByDia(coverSteelBars);

      elements.push({
        id: "tk-cover-mono",
        mark: makeMark(coverCustom ? "TK-ROOF-CUSTOM" : "TK-ROOF-01"),
        category: coverCustom ? "Custom" : "Tank Roof",
        name: makeName(coverCustom ? `Custom AutoCAD Cover Slab (${cMetaCover.cadFileName || "DWG"})` : "Precast Water Tank Top Cover Slab (with Manhole Opening)"),
        subType: coverCustom ? "AutoCAD Custom Piece" : "Solid Slab",
        length: monoCoverL,
        width: monoCoverW,
        height: roofT,
        thickness: roofT,
        qty: 1,
        grade,
        volumeM3: coverVolM3,
        steelWeightKg: coverSteel,
        formworkM2: Number((((tL + 2 * wallT) * (tW + 2 * wallT)) / 1e6).toFixed(2)),
        rebarDetails: coverCustom
          ? `AutoCAD Custom BBS: ${coverSteelBars.length} Bar Types, ${coverSteel} kg Fe500D (${cMetaCover.cadFileName || "AutoCAD Spec"})`
          : describeTankBars(coverSteelBars, hasCutouts(["Cover Slab", "SS-02"]), "Client production BBS"),
        ...monoCoverCost,
        steelBarsSummary: monoCoverDiaSummary,
      });
    } else {
      // Post-Tensioned / Modular Pinwheel Tank (PW-01, PW-02, PW-03, PW-04, Base, Cover Slab SS-02 = 6 Elements)
      const capKey = getTankCapacityKey(inputs);
      const verified = capKey ? VERIFIED_PT_TANK_WEIGHTS[capKey] : undefined;
      const Lb = tL + 2 * (wallT + baseProj), Wb = tW + 2 * (wallT + baseProj);
      const pwShortLen = tW + 2 * wallT;
      const pwLongLen = tL + wallT;
      const pwH = tH + baseT;
      const wallFootprintVol = ((2 * pwShortLen * wallT + 2 * pwLongLen * wallT) * baseT) / 1e9;

      const cMetaBase = getElemCustomMeta(["Base", "base", "TK-BASE-01", "Base slab"]);
      const baseCustom = Boolean(cMetaBase);
      const baseHolesVol = getHolesVol(["Base", "base", "TK-BASE-01"], baseT);
      const baseVol = Math.max(0.01, (Lb * Wb * baseT) / 1e9 - wallFootprintVol - baseHolesVol);
      const baseVolM3 = baseCustom && cMetaBase.volumeM3 ? cMetaBase.volumeM3 : Number(baseVol.toFixed(3));
      const baseSteelBars = r.bars.filter(b => b.element.toLowerCase().includes("base"));
      const baseSteel = baseCustom && cMetaBase.steelWeightKg && baseSteelBars.length === 0 ? cMetaBase.steelWeightKg : (baseSteelBars.length > 0
        ? Number(baseSteelBars.reduce((s, b) => s + barWeight(b), 0).toFixed(2))
        : Number((baseVol * 110).toFixed(2)));

      const cMeta01 = getElemCustomMeta(["PW-01", "TK-PW01"]);
      const pw01Custom = Boolean(cMeta01);
      const pw01HolesVol = getHolesVol(["PW-01", "TK-PW01"], wallT);
      const pw01Vol = Math.max(0.01, (pwShortLen * pwH * wallT) / 1e9 - pw01HolesVol);
      const pw01VolM3 = pw01Custom && cMeta01.volumeM3 ? cMeta01.volumeM3 : Number(pw01Vol.toFixed(3));
      const pw01Bars = r.bars.filter(b => b.element === "PW-01");
      const pw01Steel = pw01Custom && cMeta01.steelWeightKg && pw01Bars.length === 0 ? cMeta01.steelWeightKg : (
        (pw01Bars.length > 0
            ? Number(pw01Bars.reduce((s, b) => s + barWeight(b), 0).toFixed(2))
            : Number((pw01Vol * 125).toFixed(2)))
      );

      const cMeta03 = getElemCustomMeta(["PW-03", "TK-PW03"]);
      const pw03Custom = Boolean(cMeta03);
      const pw03HolesVol = getHolesVol(["PW-03", "TK-PW03"], wallT);
      const pw03Vol = Math.max(0.01, (pwShortLen * pwH * wallT) / 1e9 - pw03HolesVol);
      const pw03VolM3 = pw03Custom && cMeta03.volumeM3 ? cMeta03.volumeM3 : Number(pw03Vol.toFixed(3));
      const pw03Bars = r.bars.filter(b => b.element === "PW-03");
      const pw03Steel = pw03Custom && cMeta03.steelWeightKg && pw03Bars.length === 0 ? cMeta03.steelWeightKg : (
        (pw03Bars.length > 0
            ? Number(pw03Bars.reduce((s, b) => s + barWeight(b), 0).toFixed(2))
            : (pw01Bars.length > 0 ? pw01Steel : Number((pw03Vol * 125).toFixed(2))))
      );

      const cMeta02 = getElemCustomMeta(["PW-02", "TK-PW02"]);
      const pw02Custom = Boolean(cMeta02);
      const pw02HolesVol = getHolesVol(["PW-02", "TK-PW02"], wallT);
      const pw02Vol = Math.max(0.01, (pwLongLen * pwH * wallT) / 1e9 - pw02HolesVol);
      const pw02VolM3 = pw02Custom && cMeta02.volumeM3 ? cMeta02.volumeM3 : Number(pw02Vol.toFixed(3));
      const pw02Bars = r.bars.filter(b => b.element === "PW-02");
      const pw02Steel = pw02Custom && cMeta02.steelWeightKg && pw02Bars.length === 0 ? cMeta02.steelWeightKg : (
        (pw02Bars.length > 0
            ? Number(pw02Bars.reduce((s, b) => s + barWeight(b), 0).toFixed(2))
            : Number((pw02Vol * 125).toFixed(2)))
      );

      const cMeta04 = getElemCustomMeta(["PW-04", "TK-PW04"]);
      const pw04Custom = Boolean(cMeta04);
      const pw04HolesVol = getHolesVol(["PW-04", "TK-PW04"], wallT);
      const pw04Vol = Math.max(0.01, (pwLongLen * pwH * wallT) / 1e9 - pw04HolesVol);
      const pw04VolM3 = pw04Custom && cMeta04.volumeM3 ? cMeta04.volumeM3 : Number(pw04Vol.toFixed(3));
      const pw04Bars = r.bars.filter(b => b.element === "PW-04");
      const pw04Steel = pw04Custom && cMeta04.steelWeightKg && pw04Bars.length === 0 ? cMeta04.steelWeightKg : (
        (pw04Bars.length > 0
            ? Number(pw04Bars.reduce((s, b) => s + barWeight(b), 0).toFixed(2))
            : (pw02Bars.length > 0 ? pw02Steel : Number((pw04Vol * 125).toFixed(2))))
      );

      const Lr = tL + 2 * wallT, Wr = tW + 2 * wallT;
      const cMetaRoof = getElemCustomMeta(["SS-02", "TK-SS02", "Cover Slab", "roof"]);
      const roofCustom = Boolean(cMetaRoof);
      const roofHolesVol = getHolesVol(["SS-02", "TK-SS02", "Cover Slab", "roof"], roofT);
      const roofVol = Math.max(
        0.01,
        (Lr * Wr * roofT - coverOpeningsAreaMm2 * roofT) / 1e9 - roofHolesVol,
      );
      const roofVolM3 = roofCustom && cMetaRoof.volumeM3 ? cMetaRoof.volumeM3 : Number(roofVol.toFixed(3));
      const ss02Bars = r.bars.filter(b => b.element === "SS-02" || b.element === "Cover Slab");
      // Steel comes from the SS-02 bars (ES schedule for ES sizes, plus trimmers for openings and extra manholes).
      const ss02Steel = roofCustom && cMetaRoof.steelWeightKg && ss02Bars.length === 0 ? cMetaRoof.steelWeightKg : (
        ss02Bars.length > 0
          ? Number(ss02Bars.reduce((s, b) => s + barWeight(b), 0).toFixed(2))
          : Number((roofVol * 115).toFixed(2))
      );

      // Proportional Mould & Painting shares across all 6 PT elements (summing to exact Cost Rate Table totals)
      const ptVols = [baseVolM3, pw01VolM3, pw03VolM3, pw02VolM3, pw04VolM3, roofVolM3];
      const totalPtVol = Math.max(0.001, ptVols.reduce((s, v) => s + v, 0));
      const allocFixed = (totalFixed: number) => {
        let acc = 0;
        return ptVols.map((v, idx) => {
          if (idx === ptVols.length - 1) return Number((totalFixed - acc).toFixed(2));
          const part = Number(((v / totalPtVol) * totalFixed).toFixed(2));
          acc += part;
          return part;
        });
      };
      const mouldAllocs = allocFixed(act.tankMouldCost);
      const paintAllocs = allocFixed(act.tankPaintingCost);
      const buildPtFixedOpts = (idx: number, isCust: boolean) => {
        const share = ptVols[idx] / totalPtVol;
        return {
          mouldQty: share,
          mouldUnit: "share",
          mouldRate: act.tankMouldCost,
          mouldExactAmount: mouldAllocs[idx],
          mouldLabel: "Mould",
          mouldFormula: `${(share * 100).toFixed(1)}% vol share × ₹${act.tankMouldCost.toLocaleString("en-IN")} Tank Mould`,
          mouldSource: `Cost Rate Table · Tank Mould (${(share * 100).toFixed(1)}% vol share)`,
          paintingQty: share,
          paintingExactAmount: paintAllocs[idx],
          paintingFormula: `${(share * 100).toFixed(1)}% vol share × ₹${act.tankPaintingCost.toLocaleString("en-IN")} Painting`,
          paintingSource: `Cost Rate Table · Painting (${(share * 100).toFixed(1)}% vol share)`,
          customAllowance: isCust ? act.customAutoCadAllowance : 0,
        };
      };

      // 1. Raft Foundation Base Slab
      elements.push({
        id: "tk-base-01",
        mark: makeMark(baseCustom ? "TK-BASE-CUSTOM" : "TK-BASE-01"),
        category: baseCustom ? "Custom" : "Tank Base",
        name: makeName(baseCustom ? `Custom AutoCAD Raft Base Slab (${cMetaBase.cadFileName || "DWG"})` : "Precast Water Tank Raft Base Slab"),
        subType: baseCustom ? "AutoCAD Custom Piece" : "Solid Slab",
        length: Lb,
        width: Wb,
        height: baseT,
        thickness: baseT,
        qty: 1,
        grade,
        volumeM3: baseVolM3,
        steelWeightKg: baseSteel,
        formworkM2: Number(((2 * Lb + 2 * Wb) * baseT / 1e6 + (Lb * Wb) / 1e6).toFixed(2)),
        rebarDetails: baseCustom
          ? `AutoCAD Custom BBS: ${baseSteelBars.length} Bar Types, ${baseSteel} kg Fe500D (${cMetaBase.cadFileName || "AutoCAD Spec"})`
          : describeTankBars(baseSteelBars, hasCutouts(["Base", "base"])),
        ...buildCostBreakdown({ grade, vol: baseVolM3, steelKg: baseSteel, costRates, ...buildPtFixedOpts(0, baseCustom) }),
        steelBarsSummary: summarizeBarsByDia(baseSteelBars),
      });

      // 2. Short Wall Panels PW-01 & PW-03
      elements.push({
        id: "tk-pw-01",
        mark: makeMark(pw01Custom ? "TK-PW01-CUSTOM" : "TK-PW01"),
        category: pw01Custom ? "Custom" : "Tank Shell",
        name: makeName(pw01Custom ? `Custom AutoCAD Short Wall Panel PW-01 (${cMeta01.cadFileName || "DWG"})` : "Precast Water Tank Short Wall Panel PW-01"),
        subType: pw01Custom ? "AutoCAD Custom Piece" : "Precast Wall",
        length: pwShortLen,
        width: wallT,
        height: pwH,
        thickness: wallT,
        qty: 1,
        grade,
        volumeM3: pw01VolM3,
        steelWeightKg: pw01Steel,
        formworkM2: Number((2 * (pwShortLen * pwH) / 1e6).toFixed(2)),
        rebarDetails: pw01Custom
          ? `AutoCAD Custom BBS: ${pw01Bars.length} Bar Types, ${pw01Steel} kg Fe500D (${cMeta01.cadFileName || "AutoCAD Spec"})`
          : describeTankBars(pw01Bars, hasCutouts(["PW-01", "TK-PW01"])),
        ...buildCostBreakdown({ grade, vol: pw01VolM3, steelKg: pw01Steel, costRates, ...buildPtFixedOpts(1, pw01Custom) }),
        steelBarsSummary: summarizeBarsByDia(pw01Bars),
      });

      elements.push({
        id: "tk-pw-03",
        mark: makeMark(pw03Custom ? "TK-PW03-CUSTOM" : "TK-PW03"),
        category: pw03Custom ? "Custom" : "Tank Shell",
        name: makeName(pw03Custom ? `Custom AutoCAD Short Wall Panel PW-03 (${cMeta03.cadFileName || "DWG"})` : "Precast Water Tank Short Wall Panel PW-03"),
        subType: pw03Custom ? "AutoCAD Custom Piece" : "Precast Wall",
        length: pwShortLen,
        width: wallT,
        height: pwH,
        thickness: wallT,
        qty: 1,
        grade,
        volumeM3: pw03VolM3,
        steelWeightKg: pw03Steel,
        formworkM2: Number((2 * (pwShortLen * pwH) / 1e6).toFixed(2)),
        rebarDetails: pw03Custom
          ? `AutoCAD Custom BBS: ${pw03Bars.length} Bar Types, ${pw03Steel} kg Fe500D (${cMeta03.cadFileName || "AutoCAD Spec"})`
          : describeTankBars(pw03Bars, hasCutouts(["PW-03", "TK-PW03"])),
        ...buildCostBreakdown({ grade, vol: pw03VolM3, steelKg: pw03Steel, costRates, ...buildPtFixedOpts(2, pw03Custom) }),
        steelBarsSummary: summarizeBarsByDia(pw03Bars.length > 0 ? pw03Bars : pw01Bars),
      });

      // 3. Long Wall Panels PW-02 & PW-04
      elements.push({
        id: "tk-pw-02",
        mark: makeMark(pw02Custom ? "TK-PW02-CUSTOM" : "TK-PW02"),
        category: pw02Custom ? "Custom" : "Tank Shell",
        name: makeName(pw02Custom ? `Custom AutoCAD Long Wall Panel PW-02 (${cMeta02.cadFileName || "DWG"})` : "Precast Water Tank Long Wall Panel PW-02"),
        subType: pw02Custom ? "AutoCAD Custom Piece" : "Precast Wall",
        length: pwLongLen,
        width: wallT,
        height: pwH,
        thickness: wallT,
        qty: 1,
        grade,
        volumeM3: pw02VolM3,
        steelWeightKg: pw02Steel,
        formworkM2: Number((2 * (pwLongLen * pwH) / 1e6).toFixed(2)),
        rebarDetails: pw02Custom
          ? `AutoCAD Custom BBS: ${pw02Bars.length} Bar Types, ${pw02Steel} kg Fe500D (${cMeta02.cadFileName || "AutoCAD Spec"})`
          : describeTankBars(pw02Bars, hasCutouts(["PW-02", "TK-PW02"])),
        ...buildCostBreakdown({ grade, vol: pw02VolM3, steelKg: pw02Steel, costRates, ...buildPtFixedOpts(3, pw02Custom) }),
        steelBarsSummary: summarizeBarsByDia(pw02Bars),
      });

      elements.push({
        id: "tk-pw-04",
        mark: makeMark(pw04Custom ? "TK-PW04-CUSTOM" : "TK-PW04"),
        category: pw04Custom ? "Custom" : "Tank Shell",
        name: makeName(pw04Custom ? `Custom AutoCAD Long Wall Panel PW-04 (${cMeta04.cadFileName || "DWG"})` : "Precast Water Tank Long Wall Panel PW-04"),
        subType: pw04Custom ? "AutoCAD Custom Piece" : "Precast Wall",
        length: pwLongLen,
        width: wallT,
        height: pwH,
        thickness: wallT,
        qty: 1,
        grade,
        volumeM3: pw04VolM3,
        steelWeightKg: pw04Steel,
        formworkM2: Number((2 * (pwLongLen * pwH) / 1e6).toFixed(2)),
        rebarDetails: pw04Custom
          ? `AutoCAD Custom BBS: ${pw04Bars.length} Bar Types, ${pw04Steel} kg Fe500D (${cMeta04.cadFileName || "AutoCAD Spec"})`
          : describeTankBars(pw04Bars, hasCutouts(["PW-04", "TK-PW04"])),
        ...buildCostBreakdown({ grade, vol: pw04VolM3, steelKg: pw04Steel, costRates, ...buildPtFixedOpts(4, pw04Custom) }),
        steelBarsSummary: summarizeBarsByDia(pw04Bars.length > 0 ? pw04Bars : pw02Bars),
      });

      // 4. Roof / Cover Slab SS-02 with Manhole Opening
      elements.push({
        id: "tk-roof-ss02",
        mark: makeMark(roofCustom ? "TK-SS02-CUSTOM" : "TK-SS02"),
        category: roofCustom ? "Custom" : "Tank Roof",
        name: makeName(roofCustom ? `Custom AutoCAD Roof Slab SS-02 (${cMetaRoof.cadFileName || "DWG"})` : "Precast Tank Roof Slab SS-02 with Manhole"),
        subType: roofCustom ? "AutoCAD Custom Piece" : "Solid Slab",
        length: Lr,
        width: Wr,
        height: roofT,
        thickness: roofT,
        qty: 1,
        grade,
        volumeM3: roofVolM3,
        steelWeightKg: ss02Steel,
        formworkM2: Number(((Lr * Wr) / 1e6).toFixed(2)),
        rebarDetails: roofCustom
          ? `AutoCAD Custom BBS: ${ss02Bars.length} Bar Types, ${ss02Steel} kg Fe500D (${cMetaRoof.cadFileName || "AutoCAD Spec"})`
          : describeTankBars(ss02Bars, hasCutouts(["SS-02", "TK-SS02", "Cover Slab"])),
        ...buildCostBreakdown({ grade, vol: roofVolM3, steelKg: ss02Steel, costRates, ...buildPtFixedOpts(5, roofCustom) }),
        steelBarsSummary: summarizeBarsByDia(ss02Bars),
      });
    }

    // Internal partition walls (one element per wall; quantities from the configurator bars and partition box)
    const partitionsCount = Math.max(0, Number(inputs["partitions"]) || 0);
    if (partitionsCount > 0) {
      const partBoxes = ((r as any).boxes || []).filter((b: any) => String(b.group).startsWith("PW-PART-"));
      partBoxes.forEach((pb: any, pIdx: number) => {
        const pBars = r.bars.filter(b => b.element === pb.group);
        const pHolesVol = getHolesVol([pb.group], pb.w);
        const pVol = Math.max(0.01, (pb.w * pb.d * pb.h) / 1e9 - pHolesVol);
        const pVolM3 = Number(pVol.toFixed(3));
        const pSteel = pBars.length > 0 ? Number(pBars.reduce((s, b) => s + barWeight(b), 0).toFixed(2)) : Number((pVol * 60).toFixed(2));
        const pCost = buildCostBreakdown({ grade, vol: pVolM3, steelKg: pSteel, costRates });
        elements.push({
          id: `tk-part-${pIdx + 1}`,
          mark: makeMark(`TK-PART-0${pIdx + 1}`),
          category: "Tank Shell",
          name: makeName(`Internal Partition Wall ${pIdx + 1}`),
          subType: isMono ? "Monolithic Partition" : "Partition Wall",
          length: Math.round(pb.d),
          width: Math.round(pb.w),
          height: Math.round(pb.h),
          thickness: Math.round(pb.w),
          qty: 1,
          grade,
          volumeM3: pVolM3,
          steelWeightKg: pSteel,
          formworkM2: Number(((2 * pb.d * pb.h) / 1e6).toFixed(2)),
          rebarDetails: isMono
            ? "T8 @150 central mesh both ways + T8 @150 L-starters into base (client partition detail)"
            : "T10 @150 both faces, L-bars into CIS base (placeholder rule — no ES detail)",
          ...pCost,
          steelBarsSummary: summarizeBarsByDia(pBars),
        });
      });
    }

    // Separate Castable Precast Manhole Cover Slab(s) (SS-01) — grouped by dimensions so Qty = manhole count.
    // Monolithic lids are 750 × 750 over the 600 opening (client "Manhole Cover slab 0.75 × 0.75"): 75 mm bearing each side.
    const MC_T = 75;
    const MC_COVER = 25;
    const LID_LAP = isMono ? 75 : 0;
    const mhGroupMap = new Map<string, { sizeL: number; sizeW: number; qty: number }>();
    parsedManholesList.forEach((mh) => {
      const lidL = mh.sizeL + 2 * LID_LAP, lidW = mh.sizeW + 2 * LID_LAP;
      const k = `${lidL}x${lidW}`;
      const existing = mhGroupMap.get(k);
      if (existing) {
        existing.qty += 1;
      } else {
        mhGroupMap.set(k, { sizeL: lidL, sizeW: lidW, qty: 1 });
      }
    });
    const mhGroups = Array.from(mhGroupMap.values());
    const mhFormulaKg = (mg: { sizeL: number; sizeW: number }) =>
      ((Math.floor(mg.sizeW / 150) + 1) * Math.max(100, mg.sizeL - 2 * MC_COVER) + (Math.floor(mg.sizeL / 150) + 1) * Math.max(100, mg.sizeW - 2 * MC_COVER)) / 1000 * ((10 * 10) / 162);
    const mhBars = r.bars.filter(b => b.element === "SS-01");
    const mhBarsKg = mhBars.reduce((s, b) => s + barWeight(b), 0);
    const mhFormulaTotal = mhGroups.reduce((s, mg) => s + mhFormulaKg(mg) * mg.qty, 0);
    const mhScale = mhBars.length > 0 && mhFormulaTotal > 0 ? mhBarsKg / mhFormulaTotal : 1;
    mhGroups.forEach((mg, gIdx) => {
      const mhVol = Number(((mg.sizeL * mg.sizeW * MC_T) / 1e9).toFixed(3));
      const nX = Math.floor(mg.sizeW / 150) + 1;
      const nY = Math.floor(mg.sizeL / 150) + 1;
      const lenXMm = Math.max(100, mg.sizeL - 2 * MC_COVER);
      const lenYMm = Math.max(100, mg.sizeW - 2 * MC_COVER);
      const totalBarLenM = (nX * lenXMm + nY * lenYMm) / 1000;
      // Per cover, from the SS-01 bars on the BBS (the per-size split follows the lid mesh formula).
      const mhSteel = Number((totalBarLenM * ((10 * 10) / 162) * mhScale).toFixed(2));
      const mhFormwork = Number(
        ((mg.sizeL * mg.sizeW + 2 * (mg.sizeL + mg.sizeW) * MC_T) / 1e6).toFixed(2),
      );
      const mhCost = buildCostBreakdown({
        grade,
        vol: mhVol,
        steelKg: mhSteel,
        costRates,
        mouldQty: 1,
        mouldUnit: "unit",
        mouldRate: act.manholeCoverMouldCost,
        mouldLabel: "Manhole Cover Mould",
        mouldFormula: "1 Set × Manhole Cover Mould Rate",
        mouldSource: "Cost Rate Table · Manhole Cover Mould",
      });
      elements.push({
        id: `tk-mh-${gIdx + 1}`,
        mark: makeMark(mhGroups.length === 1 ? "TK-MH-01" : `TK-MH-0${gIdx + 1}`),
        category: "Manhole Cover",
        name: makeName("Precast Manhole Cover Slab SS-01"),
        subType: "Solid Slab",
        length: mg.sizeL,
        width: mg.sizeW,
        height: MC_T,
        thickness: MC_T,
        qty: mg.qty,
        grade,
        volumeM3: mhVol,
        steelWeightKg: mhSteel,
        formworkM2: mhFormwork,
        rebarDetails: `T10@150 both-ways mesh (${nX + nY} bars, ${mhSteel.toFixed(2)} kg/cover) + N1 lifting loop`,
        ratePerUnit: mhCost.ratePerUnit,
        totalCost: mhCost.ratePerUnit * mg.qty,
        costBreakdown: mhCost.costBreakdown,
        steelBarsSummary: [{ diaLabel: "10 mm", weightKg: mhSteel }],
      });
    });

    return elements;
  }

  // Generic fallback: extract from run boxes
  const boxGroups = [...new Set(r.boxes.filter(b => b.layer === "concrete").map(b => b.group))];
  boxGroups.forEach((g, idx) => {
    const related = r.boxes.filter(b => b.group === g);
    const vol = related.reduce((s, b) => s + (b.w * b.d * b.h) / 1e9, 0);
    const steel = Number((vol * 95).toFixed(2));
    const form = related.reduce((s, b) => s + (2 * (b.w * b.h + b.w * b.d + b.d * b.h)) / 1e6, 0);
    const firstB = related[0]!;

    elements.push({
      id: `el-gen-${idx + 1}`,
      mark: `${m.code}-${String(idx + 1).padStart(2, "0")}`,
      category: "Custom",
      name: g.replace(/_/g, " "),
      subType: "Precast Element",
      length: Math.round(firstB.w),
      width: Math.round(firstB.d),
      height: Math.round(firstB.h),
      thickness: Math.min(Math.round(firstB.w), Math.round(firstB.d), Math.round(firstB.h)),
      qty: related.length,
      grade,
      volumeM3: Number(vol.toFixed(3)),
      steelWeightKg: steel,
      formworkM2: Number(form.toFixed(2)),
      rebarDetails: "Standard IS 456 Structural Reinforcement",
      ...buildCostBreakdown({
        grade,
        vol,
        steelKg: steel,
        costRates,
      }),
    });
  });

  // Universal fallback reconciliation with canonical r.steel and r.concrete
  const targetSteel = Math.round(r.steel);
  const sumSteel = elements.reduce((s, e) => s + e.steelWeightKg * e.qty, 0);
  if (targetSteel > 0 && sumSteel > 0 && Math.abs(sumSteel - targetSteel) > 0.01) {
    const ratio = targetSteel / sumSteel;
    let accSteel = 0;
    elements.forEach((el, idx) => {
      if (idx === elements.length - 1) {
        el.steelWeightKg = Math.max(0, Number((targetSteel - accSteel).toFixed(2)));
      } else {
        el.steelWeightKg = Number((el.steelWeightKg * ratio).toFixed(2));
        accSteel += el.steelWeightKg * el.qty;
      }
    });
  }

  const targetVol = Number(r.concrete.toFixed(2));
  const sumVol = elements.reduce((s, e) => s + e.volumeM3 * e.qty, 0);
  if (targetVol > 0 && sumVol > 0 && Math.abs(sumVol - targetVol) > 0.001) {
    const ratio = targetVol / sumVol;
    let accVol = 0;
    elements.forEach((el, idx) => {
      if (idx === elements.length - 1) {
        el.volumeM3 = Math.max(0, Number((targetVol - accVol).toFixed(3)));
      } else {
        el.volumeM3 = Number((el.volumeM3 * ratio).toFixed(3));
        accVol += el.volumeM3 * el.qty;
      }
    });
  }

  return elements;
}

export type BreakupViewTab = "nine-head" | "matrix" | "mix" | "bbs";

export function getElementCostBreakdown(
  el: ItemizedElement,
  costRates: ConfiguratorCostRatesConfig,
): ElementCostBreakdown {
  if (el.costBreakdown) return el.costBreakdown;
  return buildCostBreakdown({
    vol: el.volumeM3,
    steelKg: el.steelWeightKg,
    grade: el.grade,
    costRates,
    mouldQty: el.formworkM2 && el.formworkM2 > 0 ? el.formworkM2 : 1,
    mouldRate:
      el.formworkM2 && el.formworkM2 > 0
        ? costRates.activityRates.wallPanelFormworkPerM2
        : 0,
    mouldUnit: el.formworkM2 && el.formworkM2 > 0 ? "m²" : "share",
    mouldLabel: "Mould",
    mouldFormula: "Default Mould / Formwork Basis",
  }).costBreakdown;
}

export function useElementBreakupSummary(
  breakupSummaryElements: ItemizedElement[],
  costRates: ConfiguratorCostRatesConfig,
) {
  const consolidatedNineHeadRows = useMemo(() => {
    const categoryOrder: ElementCostLine["category"][] = [
      "Concrete",
      "Steel",
      "Steel Labour",
      "Consumable",
      "Plant Machinery",
      "Over Heads",
      "Mould",
      "Painting",
      "Customization",
    ];
    type AggRow = {
      category: ElementCostLine["category"];
      component: string;
      qty: number;
      unit: string;
      rate: number;
      isMixedRate: boolean;
      amount: number;
      sources: string[];
      formulas: string[];
      mixDetailsList: ConfiguratorGradeMixDetails[];
    };
    const byCat = new Map<
      ElementCostLine["category"],
      {
        qty: number;
        amount: number;
        units: Set<string>;
        rates: Set<number>;
        sources: Set<string>;
        formulas: Set<string>;
        components: Set<string>;
        mixByGrade: Map<string, ConfiguratorGradeMixDetails & { appliedVol: number; appliedAmount: number }>;
      }
    >();

    breakupSummaryElements.forEach((el) => {
      const cb = getElementCostBreakdown(el, costRates);
      const q = Math.max(1, el.qty);
      cb.lines.forEach((ln) => {
        if (!byCat.has(ln.category)) {
          byCat.set(ln.category, {
            qty: 0,
            amount: 0,
            units: new Set(),
            rates: new Set(),
            sources: new Set(),
            formulas: new Set(),
            components: new Set(),
            mixByGrade: new Map(),
          });
        }
        const entry = byCat.get(ln.category)!;
        entry.qty += ln.qty * q;
        entry.amount += ln.amount * q;
        entry.units.add(ln.unit);
        entry.rates.add(Number(ln.rate.toFixed(2)));
        entry.sources.add(ln.source);
        entry.formulas.add(ln.formula);
        entry.components.add(ln.component);
        if (ln.mixDetails) {
          const prev = entry.mixByGrade.get(ln.mixDetails.grade);
          if (prev) {
            prev.appliedVol += ln.qty * q;
            prev.appliedAmount += ln.amount * q;
          } else {
            entry.mixByGrade.set(ln.mixDetails.grade, {
              ...ln.mixDetails,
              appliedVol: ln.qty * q,
              appliedAmount: ln.amount * q,
            });
          }
        }
      });
    });

    const rows: Array<
      AggRow & {
        mixWithAppliedVols: Array<ConfiguratorGradeMixDetails & { appliedVol: number; appliedAmount: number }>;
      }
    > = [];
    categoryOrder.forEach((cat) => {
      const entry = byCat.get(cat);
      if (!entry) return;
      const units = Array.from(entry.units);
      const rates = Array.from(entry.rates);
      const isMixedRate = rates.length > 1 || units.length > 1;
      const singleUnit = units.length === 1 ? units[0] : "set";
      const displayRate =
        !isMixedRate && rates.length === 1
          ? rates[0]
          : entry.qty > 0
          ? Number((entry.amount / entry.qty).toFixed(2))
          : 0;
      const displayName =
        cat === "Concrete"
          ? `Concrete${entry.mixByGrade.size === 1 ? ` (${Array.from(entry.mixByGrade.keys())[0]})` : ""}`
          : cat === "Mould"
          ? Array.from(entry.components).length === 1
            ? Array.from(entry.components)[0]
            : "Mould"
          : cat;
      rows.push({
        category: cat,
        component: displayName,
        qty: Number(entry.qty.toFixed(4)),
        unit: singleUnit,
        rate: displayRate,
        isMixedRate,
        amount: Number(entry.amount.toFixed(2)),
        sources: Array.from(entry.sources),
        formulas: Array.from(entry.formulas),
        mixDetailsList: Array.from(entry.mixByGrade.values()),
        mixWithAppliedVols: Array.from(entry.mixByGrade.values()),
      });
    });
    return rows;
  }, [breakupSummaryElements, costRates]);

  const consolidatedSteelDiaRows = useMemo(() => {
    const map = new Map<string, number>();
    breakupSummaryElements.forEach((el) => {
      const q = Math.max(1, el.qty);
      (el.steelBarsSummary || []).forEach((b) => {
        map.set(b.diaLabel, (map.get(b.diaLabel) || 0) + b.weightKg * q);
      });
    });
    return Array.from(map.entries())
      .map(([diaLabel, weightKg]) => ({ diaLabel, weightKg: Number(weightKg.toFixed(2)) }))
      .sort((a, b) => (parseFloat(a.diaLabel) || 999) - (parseFloat(b.diaLabel) || 999));
  }, [breakupSummaryElements]);

  const breakupSummaryTotals = useMemo(() => {
    let totalQty = 0;
    let totalConcVol = 0;
    let totalConcCost = 0;
    let totalSteelKg = 0;
    let totalSteelCost = 0;
    let totalSteelLabourCost = 0;
    let totalConsumableCost = 0;
    let totalPlantMachineryCost = 0;
    let totalOverheadsCost = 0;
    let totalMouldCost = 0;
    let totalPaintingCost = 0;
    let totalCustomCost = 0;
    let rawGrandTotal = 0;
    let grandTotal = 0;

    breakupSummaryElements.forEach((el) => {
      const cb = getElementCostBreakdown(el, costRates);
      const q = Math.max(1, el.qty);
      totalQty += el.qty;
      totalConcVol += el.volumeM3 * el.qty;
      totalConcCost += cb.concreteAmount * q;
      totalSteelKg += el.steelWeightKg * el.qty;
      totalSteelCost += cb.steelAmount * q;
      totalSteelLabourCost += cb.steelLabourAmount * q;
      totalConsumableCost += cb.consumableAmount * q;
      totalPlantMachineryCost += cb.plantMachineryAmount * q;
      totalOverheadsCost += cb.overheadsAmount * q;
      totalMouldCost += cb.mouldOrFormAmount * q;
      totalPaintingCost += cb.paintingAmount * q;
      totalCustomCost += cb.customAllowanceAmount * q;
      rawGrandTotal += cb.rawUnitTotal * q;
      grandTotal += el.totalCost;
    });

    return {
      totalQty,
      totalConcVol: Number(totalConcVol.toFixed(3)),
      totalConcCost: Number(totalConcCost.toFixed(2)),
      totalSteelKg: Number(totalSteelKg.toFixed(2)),
      totalSteelCost: Number(totalSteelCost.toFixed(2)),
      totalSteelLabourCost: Number(totalSteelLabourCost.toFixed(2)),
      totalConsumableCost: Number(totalConsumableCost.toFixed(2)),
      totalPlantMachineryCost: Number(totalPlantMachineryCost.toFixed(2)),
      totalOverheadsCost: Number(totalOverheadsCost.toFixed(2)),
      totalMouldCost: Number(totalMouldCost.toFixed(2)),
      totalPaintingCost: Number(totalPaintingCost.toFixed(2)),
      totalCustomCost: Number(totalCustomCost.toFixed(2)),
      rawGrandTotal: Number(rawGrandTotal.toFixed(2)),
      grandTotal,
    };
  }, [breakupSummaryElements, costRates]);

  return {
    consolidatedNineHeadRows,
    consolidatedSteelDiaRows,
    breakupSummaryTotals,
  };
}

export function exportElementsCostBreakupExcel({
  moduleName,
  moduleCode,
  breakupSummaryElements,
  consolidatedNineHeadRows,
  breakupSummaryTotals,
  costRates,
}: {
  moduleName: string;
  moduleCode: string;
  breakupSummaryElements: ItemizedElement[];
  consolidatedNineHeadRows: ReturnType<typeof useElementBreakupSummary>["consolidatedNineHeadRows"];
  breakupSummaryTotals: ReturnType<typeof useElementBreakupSummary>["breakupSummaryTotals"];
  costRates: ConfiguratorCostRatesConfig;
}) {
  const matrixHeaders = [
    "Mark / ID",
    "Element Name",
    "Grade",
    "Qty",
    "Concrete Vol (m³)",
    "Concrete (₹)",
    "BBS Steel (kg)",
    "Steel (₹)",
    "Steel Labour (₹)",
    "Consumable (₹)",
    "Plant Machinery (₹)",
    "Over Heads (₹)",
    "Mould (₹)",
    "Painting (₹)",
    "Rate / Unit (₹)",
    "Total Cost (₹)",
    "Share (%)",
  ];
  const matrixRows = breakupSummaryElements.map((el) => {
    const cb = getElementCostBreakdown(el, costRates);
    const q = Math.max(1, el.qty);
    const sharePct =
      breakupSummaryTotals.grandTotal > 0
        ? Number(((el.totalCost / breakupSummaryTotals.grandTotal) * 100).toFixed(1))
        : 0;
    return [
      el.mark,
      el.name,
      el.grade,
      el.qty,
      Number((el.volumeM3 * q).toFixed(3)),
      Number((cb.concreteAmount * q).toFixed(2)),
      Number((el.steelWeightKg * q).toFixed(2)),
      Number((cb.steelAmount * q).toFixed(2)),
      Number((cb.steelLabourAmount * q).toFixed(2)),
      Number((cb.consumableAmount * q).toFixed(2)),
      Number((cb.plantMachineryAmount * q).toFixed(2)),
      Number((cb.overheadsAmount * q).toFixed(2)),
      Number((cb.mouldOrFormAmount * q).toFixed(2)),
      Number((cb.paintingAmount * q).toFixed(2)),
      el.ratePerUnit,
      el.totalCost,
      `${sharePct}%`,
    ];
  });
  matrixRows.push([
    "TOTAL",
    `${breakupSummaryElements.length} Items`,
    "",
    breakupSummaryTotals.totalQty,
    breakupSummaryTotals.totalConcVol,
    breakupSummaryTotals.totalConcCost,
    breakupSummaryTotals.totalSteelKg,
    breakupSummaryTotals.totalSteelCost,
    breakupSummaryTotals.totalSteelLabourCost,
    breakupSummaryTotals.totalConsumableCost,
    breakupSummaryTotals.totalPlantMachineryCost,
    breakupSummaryTotals.totalOverheadsCost,
    breakupSummaryTotals.totalMouldCost,
    breakupSummaryTotals.totalPaintingCost,
    "",
    breakupSummaryTotals.grandTotal,
    "100%",
  ]);

  const summaryHeaders = ["Cost Head", "Quantity / Vol", "Unit", "Unit Rate (₹)", "Total Cost (₹)", "Share (%)"];
  const summaryRows = consolidatedNineHeadRows.map((row) => [
    row.component,
    row.qty,
    row.unit,
    row.isMixedRate ? `${row.rate} (avg)` : row.rate,
    row.amount,
    `${breakupSummaryTotals.grandTotal > 0 ? ((row.amount / breakupSummaryTotals.grandTotal) * 100).toFixed(1) : "0.0"}%`,
  ]);
  const summaryRoundAdj = Number((breakupSummaryTotals.grandTotal - breakupSummaryTotals.rawGrandTotal).toFixed(2));
  if (Math.abs(summaryRoundAdj) >= 0.01) {
    summaryRows.push(["Rounding", "", "", "", summaryRoundAdj, "—"]);
  }
  summaryRows.push(["GRAND TOTAL", breakupSummaryTotals.totalQty, "pcs", "", breakupSummaryTotals.grandTotal, "100%"]);

  const detailHeaders = ["Mark / ID", "Qty", "Cost Head", "Line Qty", "Unit", "Unit Rate (₹)", "Line Amount (₹)"];
  const detailRows: any[][] = [];
  breakupSummaryElements.forEach((el) => {
    const cb = getElementCostBreakdown(el, costRates);
    const q = Math.max(1, el.qty);
    cb.lines.forEach((ln) => {
      detailRows.push([
        el.mark,
        el.qty,
        ln.component,
        Number((ln.qty * q).toFixed(4)),
        ln.unit,
        ln.rate,
        Number((ln.amount * q).toFixed(2)),
      ]);
    });
    detailRows.push([el.mark, el.qty, "ELEMENT TOTAL", el.qty, "unit", el.ratePerUnit, el.totalCost]);
  });

  const mixHeaders = ["Concrete Grade", "Raw Ingredient", "Unit", "Mix Qty / m³", "Cost Table Rate (₹)", "Cost / m³ (₹)", "Schedule Vol (m³)", "Total Contribution (₹)"];
  const mixRows: any[][] = [];
  const concreteAgg = consolidatedNineHeadRows.find((r) => r.category === "Concrete");
  (concreteAgg?.mixWithAppliedVols || []).forEach((mx) => {
    mx.items.forEach((it) => {
      mixRows.push([
        mx.grade,
        it.rawItem,
        it.unit,
        it.qtyPerM3,
        it.purchaseRate,
        it.costPerM3,
        Number(mx.appliedVol.toFixed(3)),
        Number((it.costPerM3 * mx.appliedVol).toFixed(2)),
      ]);
    });
    mixRows.push([
      mx.grade,
      `${mx.grade} MIX TOTAL`,
      "m³",
      1,
      mx.totalRatePerM3,
      mx.rawTotalRatePerM3,
      Number(mx.appliedVol.toFixed(3)),
      Number((mx.totalRatePerM3 * mx.appliedVol).toFixed(2)),
    ]);
  });

  const buffer = xlsx([
    {
      name: "Cost Breakup Summary",
      rows: [
        [`${moduleName.toUpperCase()} — COST BREAKUP (${money(breakupSummaryTotals.grandTotal)})`],
        [`Generated: ${new Date().toLocaleString("en-IN")}`],
        [],
        summaryHeaders,
        ...summaryRows,
      ],
      bold: [0, 3, 4 + summaryRows.length - 1],
      widths: [28, 16, 10, 16, 18, 12],
    },
    {
      name: "Element Cost Matrix",
      rows: [
        [`${moduleName.toUpperCase()} — ELEMENT COST MATRIX (${money(breakupSummaryTotals.grandTotal)})`],
        [],
        matrixHeaders,
        ...matrixRows,
      ],
      bold: [0, 2, 3 + matrixRows.length - 1],
      widths: [22, 32, 8, 6, 14, 14, 14, 14, 14, 14, 16, 14, 14, 14, 14, 16, 10],
    },
    {
      name: "Element Rate Lines",
      rows: [detailHeaders, ...detailRows],
      bold: [0],
      widths: [22, 6, 26, 12, 10, 14, 16],
    },
    {
      name: "Concrete Mix",
      rows: [mixHeaders, ...mixRows],
      bold: [0],
      widths: [14, 28, 10, 14, 18, 16, 16, 20],
    },
  ]);

  download(
    `${moduleCode}_Cost_Breakup_Grid.xlsx`,
    buffer,
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  );
  toast.success("Downloaded Cost Breakup Excel sheet!");
}

/** Priced list of elements (one row per element); a row opens that element's detailed rate analysis. */
function ElementPriceList({
  elements,
  grandTotal,
  totalQty,
  onOpen,
}: {
  elements: ItemizedElement[];
  grandTotal: number;
  totalQty: number;
  onOpen: (id: string) => void;
}) {
  return (
    <div className="rounded-lg border border-border overflow-hidden bg-card">
      <div className="bg-muted/40 px-3 py-2 border-b border-border flex flex-wrap items-center justify-between gap-2">
        <span className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-foreground">
          Element-wise Rate Analysis · {elements.length} elements · {totalQty} pcs
        </span>
        <span className="text-[11px] text-muted-foreground">Click an element to see its detailed rate analysis</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs border-collapse">
          <thead>
            <tr className="bg-muted/30 border-b border-border text-[10px] uppercase tracking-wider text-muted-foreground">
              <th className="px-2.5 py-2 text-center w-10">#</th>
              <th className="px-3 py-2 text-left">Element</th>
              <th className="px-3 py-2 text-left">Description</th>
              <th className="px-3 py-2 text-right">Concrete (m³)</th>
              <th className="px-3 py-2 text-right">Steel (kg)</th>
              <th className="px-3 py-2 text-right">Qty</th>
              <th className="px-3 py-2 text-right">Rate / unit</th>
              <th className="px-3 py-2 text-right">Amount</th>
              <th className="w-8" />
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {elements.map((el, idx) => (
              <tr
                key={el.id}
                onClick={() => onOpen(el.id)}
                className="cursor-pointer hover:bg-primary/5 transition-colors group"
                title={`Open the detailed rate analysis of ${el.mark}`}
              >
                <td className="px-2.5 py-2 text-center text-muted-foreground font-mono font-bold">{idx + 1}</td>
                <td className="px-3 py-2 font-mono font-bold text-primary whitespace-nowrap">{el.mark}</td>
                <td className="px-3 py-2 text-foreground">
                  <div className="font-medium truncate max-w-[420px]">{el.name}</div>
                  <div className="text-[10px] text-muted-foreground">{el.category} · {el.grade}</div>
                </td>
                <td className="px-3 py-2 text-right font-mono tabular">{el.volumeM3.toFixed(3)}</td>
                <td className="px-3 py-2 text-right font-mono tabular">{el.steelWeightKg.toFixed(2)}</td>
                <td className="px-3 py-2 text-right font-mono tabular">{el.qty}</td>
                <td className="px-3 py-2 text-right font-mono tabular">{money(el.ratePerUnit)}</td>
                <td className="px-3 py-2 text-right font-mono tabular font-bold text-foreground">{money(el.totalCost)}</td>
                <td className="px-2 py-2 text-muted-foreground group-hover:text-primary">
                  <ChevronRight className="size-4" />
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot className="bg-primary/5 border-t-2 border-border">
            <tr>
              <td colSpan={7} className="px-3 py-2 text-right text-xs font-bold text-foreground">
                Total production cost ({totalQty} pcs):
              </td>
              <td className="px-3 py-2 text-right text-sm font-black text-primary font-mono">{money(grandTotal)}</td>
              <td />
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}

export function ElementCostBreakupContent({
  elements,
  breakupSummaryElements,
  consolidatedNineHeadRows,
  consolidatedSteelDiaRows,
  breakupSummaryTotals,
  activeBreakupElement,
  target,
  onSelectTarget,
  viewTab,
  onChangeViewTab,
  costRates,
  hideMatrix = false,
  hideShare = false,
  elementList = false,
}: {
  elements: ItemizedElement[];
  breakupSummaryElements: ItemizedElement[];
  consolidatedNineHeadRows: ReturnType<typeof useElementBreakupSummary>["consolidatedNineHeadRows"];
  consolidatedSteelDiaRows: ReturnType<typeof useElementBreakupSummary>["consolidatedSteelDiaRows"];
  breakupSummaryTotals: ReturnType<typeof useElementBreakupSummary>["breakupSummaryTotals"];
  activeBreakupElement: ItemizedElement | null;
  target: string;
  onSelectTarget: (target: string) => void;
  viewTab: BreakupViewTab;
  onChangeViewTab: (tab: BreakupViewTab) => void;
  costRates: ConfiguratorCostRatesConfig;
  hideMatrix?: boolean;
  hideShare?: boolean;
  /** Show a priced list of the elements (one row each); clicking a row opens its detailed rate analysis. */
  elementList?: boolean;
}) {
  const showList = elementList && !activeBreakupElement;
  const activeCb = activeBreakupElement ? getElementCostBreakdown(activeBreakupElement, costRates) : null;
  const activeSteelLabRate = activeCb
    ? activeCb.lines.find((l) => l.category === "Steel Labour")?.rate ?? costRates.activityRates.steelLabourPerKg
    : costRates.activityRates.steelLabourPerKg;
  const activeSteelRate = activeCb ? activeCb.steelRate : getConfiguratorSteelRatePerKg(costRates);
  const concreteLineMix = activeCb?.lines.find((l) => l.category === "Concrete")?.mixDetails;
  const activeMixBlocks: Array<ConfiguratorGradeMixDetails & { appliedVol: number; appliedAmount: number }> = activeBreakupElement
    ? concreteLineMix && activeCb
      ? [{ ...concreteLineMix, appliedVol: activeCb.concreteQty, appliedAmount: activeCb.concreteAmount }]
      : []
    : consolidatedNineHeadRows.find((r) => r.category === "Concrete")?.mixWithAppliedVols || [];
  const activeDiaRows = activeBreakupElement
    ? (activeBreakupElement.steelBarsSummary || []).map((b) => ({
        diaLabel: b.diaLabel,
        weightKg: Number((b.weightKg * Math.max(1, activeBreakupElement.qty)).toFixed(2)),
      }))
    : consolidatedSteelDiaRows;
  const hasMixTab = activeMixBlocks.length > 0;
  const hasBbsTab = activeDiaRows.length > 0;
  const effectiveTab: BreakupViewTab =
    viewTab === "matrix" && (activeBreakupElement || hideMatrix)
      ? "nine-head"
      : viewTab === "mix" && !hasMixTab
      ? "nine-head"
      : viewTab === "bbs" && !hasBbsTab
      ? "nine-head"
      : viewTab;

  const listIdx = activeBreakupElement ? elements.findIndex((e) => e.id === activeBreakupElement.id) : -1;

  if (showList) {
    return (
      <ElementPriceList
        elements={elements}
        grandTotal={breakupSummaryTotals.grandTotal}
        totalQty={breakupSummaryTotals.totalQty}
        onOpen={(id) => {
          onChangeViewTab("nine-head");
          onSelectTarget(id);
        }}
      />
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {elementList && activeBreakupElement ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-y border-border/80 py-2 bg-muted/20 px-2 rounded-md">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => onSelectTarget("SUMMARY")}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-border bg-card text-[11px] font-semibold hover:bg-muted cursor-pointer"
            >
              <ArrowLeft className="size-3.5" /> All elements ({money(breakupSummaryTotals.grandTotal)})
            </button>
            <span className="font-mono text-xs font-bold text-foreground truncate">
              {activeBreakupElement.mark} · {money(activeBreakupElement.totalCost)}
            </span>
          </div>
          <div className="flex items-center gap-1">
            <span className="text-[11px] text-muted-foreground mr-1">{listIdx + 1} of {elements.length}</span>
            <button
              type="button"
              disabled={listIdx <= 0}
              onClick={() => onSelectTarget(elements[listIdx - 1].id)}
              className="h-7 w-7 grid place-items-center rounded border border-border bg-card hover:bg-muted disabled:opacity-40 cursor-pointer"
              title="Previous element"
            >
              <ChevronLeft className="size-3.5" />
            </button>
            <button
              type="button"
              disabled={listIdx < 0 || listIdx >= elements.length - 1}
              onClick={() => onSelectTarget(elements[listIdx + 1].id)}
              className="h-7 w-7 grid place-items-center rounded border border-border bg-card hover:bg-muted disabled:opacity-40 cursor-pointer"
              title="Next element"
            >
              <ChevronRight className="size-3.5" />
            </button>
          </div>
        </div>
      ) : (
      <div className="flex flex-wrap items-center gap-1.5 border-y border-border/80 py-2 bg-muted/20 px-2 rounded-md">
        <button
          type="button"
          onClick={() => onSelectTarget("SUMMARY")}
          className={cn(
            "px-2.5 py-1 rounded text-[11px] font-mono font-bold transition-colors cursor-pointer border",
            !activeBreakupElement && target === "SUMMARY"
              ? "bg-primary text-primary-foreground border-primary shadow-2xs"
              : "bg-card text-foreground border-border hover:bg-muted"
          )}
        >
          Full Total ({money(breakupSummaryTotals.grandTotal)})
        </button>
        {elements.map((el) => {
          const isActive = activeBreakupElement?.id === el.id;
          return (
            <button
              key={el.id}
              type="button"
              onClick={() => onSelectTarget(el.id)}
              className={cn(
                "px-2.5 py-1 rounded text-[11px] font-mono font-semibold transition-colors cursor-pointer border",
                isActive
                  ? "bg-primary text-primary-foreground border-primary shadow-2xs"
                  : "bg-card text-muted-foreground border-border hover:text-foreground hover:bg-muted"
              )}
            >
              {el.mark} ({money(el.totalCost)})
            </button>
          );
        })}
      </div>
      )}

      {/* Dedicated View Tabs Bar (Separate Clean Grid Views) */}
      <div className="flex flex-wrap items-center gap-2 border-b border-border pb-2.5">
        <button
          type="button"
          onClick={() => onChangeViewTab("nine-head")}
          className={cn(
            "px-3 py-1.5 rounded-md text-xs font-semibold border transition-colors cursor-pointer",
            effectiveTab === "nine-head"
              ? "bg-primary text-primary-foreground border-primary shadow-2xs"
              : "bg-muted/30 text-foreground border-border hover:bg-muted"
          )}
        >
          1. Cost Breakup Grid
        </button>
        {!activeBreakupElement && !hideMatrix && (
          <button
            type="button"
            onClick={() => onChangeViewTab("matrix")}
            className={cn(
              "px-3 py-1.5 rounded-md text-xs font-semibold border transition-colors cursor-pointer",
              effectiveTab === "matrix"
                ? "bg-primary text-primary-foreground border-primary shadow-2xs"
                : "bg-muted/30 text-foreground border-border hover:bg-muted"
            )}
          >
            2. Element Comparison Matrix ({breakupSummaryElements.length})
          </button>
        )}
        {hasMixTab && (
          <button
            type="button"
            onClick={() => onChangeViewTab("mix")}
            className={cn(
              "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold border transition-colors cursor-pointer",
              effectiveTab === "mix"
                ? "bg-indigo-600 text-white border-indigo-600 shadow-2xs"
                : "bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border-indigo-500/30 hover:bg-indigo-500/20"
            )}
          >
            <Eye className="size-3.5" />
            {activeBreakupElement || hideMatrix ? "2. Mix Details Proof" : "3. Mix Details Proof"}
          </button>
        )}
        {hasBbsTab && (
          <button
            type="button"
            onClick={() => onChangeViewTab("bbs")}
            className={cn(
              "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold border transition-colors cursor-pointer",
              effectiveTab === "bbs"
                ? "bg-amber-600 text-white border-amber-600 shadow-2xs"
                : "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30 hover:bg-amber-500/20"
            )}
          >
            <Eye className="size-3.5" />
            {activeBreakupElement || hideMatrix ? "3. BBS Steel Split" : "4. BBS Steel Split"}
          </button>
        )}
      </div>

      {/* TAB VIEW 1: COST BREAKUP GRID (Single Element OR Consolidated Summary) */}
      {effectiveTab === "nine-head" && (
        activeBreakupElement && activeCb ? (() => {
          const el = activeBreakupElement;
          const cb = activeCb;
          const totalBase = Math.max(0.01, cb.rawUnitTotal);
          const roundingDiff = Number((cb.roundedUnitRate - cb.rawUnitTotal).toFixed(2));
          return (
            <div className="space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 font-mono text-[11px]">
                <div className="rounded border border-border bg-muted/30 px-2.5 py-1.5">
                  <span className="text-[9px] uppercase text-muted-foreground block">Category</span>
                  <span className="font-bold text-foreground font-sans text-xs">{el.category}</span>
                </div>
                <div className="rounded border border-border bg-muted/30 px-2.5 py-1.5">
                  <span className="text-[9px] uppercase text-muted-foreground block">Grade / Qty</span>
                  <span className="font-bold text-foreground">{el.grade} · {el.qty} unit{el.qty > 1 ? "s" : ""}</span>
                </div>
                <div className="rounded border border-border bg-muted/30 px-2.5 py-1.5 col-span-2 sm:col-span-1 lg:col-span-2">
                  <span className="text-[9px] uppercase text-muted-foreground block">Dimensions (L×W×H×t)</span>
                  <span className="font-bold text-foreground">{el.length} × {el.width} × {el.height} (t={el.thickness}) mm</span>
                </div>
                <div className="rounded border border-emerald-500/25 bg-emerald-500/5 px-2.5 py-1.5">
                  <span className="text-[9px] uppercase text-muted-foreground block">Concrete Vol</span>
                  <span className="font-bold text-emerald-600 dark:text-emerald-400">{cb.concreteQty.toFixed(3)} m³</span>
                </div>
                <div className="rounded border border-amber-500/25 bg-amber-500/5 px-2.5 py-1.5">
                  <span className="text-[9px] uppercase text-muted-foreground block">BBS Steel Wt</span>
                  <span className="font-bold text-amber-600 dark:text-amber-400">{cb.steelKg.toFixed(2)} kg</span>
                </div>
              </div>

              <div className="rounded-lg border border-border overflow-hidden bg-card">
                <div className="bg-muted/40 px-3 py-2 border-b border-border flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-foreground">
                    {el.mark} · {el.name}
                  </span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs border-collapse font-mono">
                    <thead>
                      <tr className="bg-muted/30 border-b border-border text-[10px] uppercase tracking-wider text-muted-foreground">
                        <th className="px-2.5 py-2 border-r border-border text-center w-10">#</th>
                        <th className="px-3 py-2 border-r border-border text-left font-bold font-sans">Item Description</th>
                        <th className="px-3 py-2 border-r border-border text-right font-bold">Quantity / Vol</th>
                        <th className="px-2.5 py-2 border-r border-border text-center font-bold">Unit</th>
                        <th className="px-3 py-2 border-r border-border text-right font-bold">Unit Rate (₹)</th>
                        <th className={cn("px-3 py-2 text-right font-bold", !hideShare && "border-r border-border")}>Total Cost (₹)</th>
                        {!hideShare && <th className="px-2.5 py-2 text-right font-bold">Share</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {cb.lines.map((line, idx) => {
                        const sharePct = (line.amount / totalBase) * 100;
                        const isConcrete = line.category === "Concrete" && hasMixTab;
                        const isSteel = line.category === "Steel" && hasBbsTab;
                        const qtyFormatted =
                          line.unit === "m³"
                            ? line.qty.toFixed(3)
                            : line.unit === "kg" || line.unit === "m²"
                            ? line.qty.toFixed(2)
                            : line.unit === "share"
                            ? Number(line.qty.toFixed(4)).toString()
                            : String(line.qty);
                        return (
                          <tr key={line.id} className="hover:bg-muted/20">
                            <td className="px-2.5 py-2 border-r border-border text-center text-muted-foreground font-bold">
                              {idx + 1}
                            </td>
                            <td className="px-3 py-2 border-r border-border font-sans font-semibold text-foreground">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span>{line.component}</span>
                                {isConcrete && (
                                  <button
                                    type="button"
                                    onClick={() => onChangeViewTab("mix")}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10.5px] font-medium cursor-pointer bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border-indigo-500/30 hover:bg-indigo-500/20"
                                  >
                                    <Eye className="size-3" /> Mix Details →
                                  </button>
                                )}
                                {isSteel && (
                                  <button
                                    type="button"
                                    onClick={() => onChangeViewTab("bbs")}
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10.5px] font-medium cursor-pointer bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30 hover:bg-amber-500/20"
                                  >
                                    <Eye className="size-3" /> BBS Split →
                                  </button>
                                )}
                              </div>
                            </td>
                            <td className="px-3 py-2 border-r border-border text-right font-bold text-foreground">
                              {qtyFormatted}
                            </td>
                            <td className="px-2.5 py-2 border-r border-border text-center text-muted-foreground">{line.unit}</td>
                            <td className="px-3 py-2 border-r border-border text-right font-bold text-foreground">
                              {line.rate.toLocaleString("en-IN", { maximumFractionDigits: 2 })}
                            </td>
                            <td className={cn("px-3 py-2 text-right font-bold text-foreground whitespace-nowrap", !hideShare && "border-r border-border")}>
                              ₹{line.amount.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </td>
                            {!hideShare && <td className="px-2.5 py-2 text-right text-muted-foreground">{sharePct.toFixed(1)}%</td>}
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot className="bg-muted/30 border-t-2 border-border font-mono">
                      <tr>
                        <td colSpan={5} className="px-3 py-1.5 border-r border-border text-right text-[11px] text-muted-foreground font-sans">
                          Subtotal:
                        </td>
                        <td className={cn("px-3 py-1.5 text-right text-xs font-semibold text-foreground", !hideShare && "border-r border-border")}>
                          ₹{cb.rawUnitTotal.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                        {!hideShare && <td className="px-2.5 py-1.5 text-right text-[11px] text-muted-foreground">100%</td>}
                      </tr>
                      {Math.abs(roundingDiff) >= 0.01 && (
                        <tr>
                          <td colSpan={5} className="px-3 py-1 border-r border-border text-right text-[10.5px] text-muted-foreground font-sans">
                            Rounding:
                          </td>
                          <td className={cn("px-3 py-1 text-right text-[11px] text-muted-foreground", !hideShare && "border-r border-border")}>
                            {roundingDiff > 0 ? "+" : ""}₹{roundingDiff.toFixed(2)}
                          </td>
                          {!hideShare && <td />}
                        </tr>
                      )}
                      <tr className="bg-primary/5 border-t border-border">
                        <td colSpan={5} className="px-3 py-2 border-r border-border text-right text-xs font-bold text-foreground font-sans">
                          Rate / Unit {el.qty > 1 ? `(× ${el.qty} = ${money(el.totalCost)})` : ""}:
                        </td>
                        <td className={cn("px-3 py-2 text-right text-sm font-black text-primary", !hideShare && "border-r border-border")}>
                          {money(cb.roundedUnitRate)}
                        </td>
                        {!hideShare && (
                          <td className="px-2.5 py-2 text-right text-[11px] font-bold text-primary">
                            {el.qty > 1 ? money(el.totalCost) : "100%"}
                          </td>
                        )}
                      </tr>
                    </tfoot>
                  </table>
                </div>
              </div>
            </div>
          );
        })() : (
          <div className="space-y-3">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 font-mono">
              <div className="rounded-md border border-border bg-card p-2.5">
                <span className="text-[9.5px] uppercase text-muted-foreground block">Included Items</span>
                <span className="text-base font-black text-foreground">
                  {breakupSummaryElements.length} items · {breakupSummaryTotals.totalQty} pcs
                </span>
              </div>
              <div className="rounded-md border border-emerald-500/30 bg-emerald-500/5 p-2.5">
                <span className="text-[9.5px] uppercase text-muted-foreground block">
                  Concrete ({breakupSummaryTotals.totalConcVol.toFixed(3)} m³)
                </span>
                <span className="text-base font-black text-emerald-700 dark:text-emerald-400">
                  ₹{breakupSummaryTotals.totalConcCost.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
              </div>
              <div className="rounded-md border border-amber-500/30 bg-amber-500/5 p-2.5">
                <span className="text-[9.5px] uppercase text-muted-foreground block">
                  Steel + Labour ({breakupSummaryTotals.totalSteelKg.toFixed(2)} kg)
                </span>
                <span className="text-base font-black text-amber-700 dark:text-amber-400">
                  ₹{(breakupSummaryTotals.totalSteelCost + breakupSummaryTotals.totalSteelLabourCost).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
              </div>
              <div className="rounded-md border border-primary/35 bg-primary/5 p-2.5">
                <span className="text-[9.5px] uppercase text-muted-foreground block">
                  Grand Total
                </span>
                <span className="text-base font-black text-primary">
                  {money(breakupSummaryTotals.grandTotal)}
                </span>
              </div>
            </div>

            <div className="rounded-lg border border-border overflow-hidden bg-card">
              <div className="bg-muted/40 px-3 py-2 border-b border-border flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-foreground">
                  Cost Breakup Grid
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse font-mono">
                  <thead>
                    <tr className="bg-muted/30 border-b border-border text-[10px] uppercase tracking-wider text-muted-foreground">
                      <th className="px-2.5 py-2 border-r border-border text-center w-10">#</th>
                      <th className="px-3 py-2 border-r border-border text-left font-bold font-sans">Item Description</th>
                      <th className="px-3 py-2 border-r border-border text-right font-bold">Quantity / Vol</th>
                      <th className="px-2.5 py-2 border-r border-border text-center font-bold">Unit</th>
                      <th className="px-3 py-2 border-r border-border text-right font-bold">Unit Rate (₹)</th>
                      <th className={cn("px-3 py-2 text-right font-bold", !hideShare && "border-r border-border")}>Total Cost (₹)</th>
                      {!hideShare && <th className="px-2.5 py-2 text-right font-bold">Share</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {consolidatedNineHeadRows.map((row, idx) => {
                      const sharePct =
                        breakupSummaryTotals.rawGrandTotal > 0
                          ? (row.amount / breakupSummaryTotals.rawGrandTotal) * 100
                          : 0;
                      const isConcrete = row.category === "Concrete" && hasMixTab;
                      const isSteel = row.category === "Steel" && hasBbsTab;
                      const qtyFormatted =
                        row.unit === "m³"
                          ? row.qty.toFixed(3)
                          : row.unit === "kg" || row.unit === "m²"
                          ? row.qty.toFixed(2)
                          : row.unit === "share"
                          ? Number(row.qty.toFixed(4)).toString()
                          : String(row.qty);
                      return (
                        <tr key={row.category} className="hover:bg-muted/20">
                          <td className="px-2.5 py-2 border-r border-border text-center text-muted-foreground font-bold">
                            {idx + 1}
                          </td>
                          <td className="px-3 py-2 border-r border-border font-sans font-semibold text-foreground">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span>{row.component}</span>
                              {isConcrete && (
                                <button
                                  type="button"
                                  onClick={() => onChangeViewTab("mix")}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10.5px] font-medium cursor-pointer bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border-indigo-500/30 hover:bg-indigo-500/20"
                                >
                                  <Eye className="size-3" /> Mix Details →
                                </button>
                              )}
                              {isSteel && (
                                <button
                                  type="button"
                                  onClick={() => onChangeViewTab("bbs")}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10.5px] font-medium cursor-pointer bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30 hover:bg-amber-500/20"
                                >
                                  <Eye className="size-3" /> BBS Split →
                                </button>
                              )}
                            </div>
                          </td>
                          <td className="px-3 py-2 border-r border-border text-right font-bold text-foreground">
                            {qtyFormatted}
                          </td>
                          <td className="px-2.5 py-2 border-r border-border text-center text-muted-foreground">{row.unit}</td>
                          <td className="px-3 py-2 border-r border-border text-right font-bold text-foreground">
                            {row.rate.toLocaleString("en-IN", { maximumFractionDigits: 2 })}
                            {row.isMixedRate ? " avg" : ""}
                          </td>
                          <td className={cn("px-3 py-2 text-right font-bold text-foreground whitespace-nowrap", !hideShare && "border-r border-border")}>
                            ₹{row.amount.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </td>
                          {!hideShare && <td className="px-2.5 py-2 text-right text-muted-foreground">{sharePct.toFixed(1)}%</td>}
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot className="bg-muted/30 border-t-2 border-border font-mono">
                    <tr>
                      <td colSpan={5} className="px-3 py-1.5 border-r border-border text-right text-[11px] text-muted-foreground font-sans">
                        Subtotal:
                      </td>
                      <td className={cn("px-3 py-1.5 text-right text-xs font-semibold text-foreground", !hideShare && "border-r border-border")}>
                        ₹{breakupSummaryTotals.rawGrandTotal.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                      {!hideShare && <td className="px-2.5 py-1.5 text-right text-[11px] text-muted-foreground">100%</td>}
                    </tr>
                    {(() => {
                      const roundAdj = Number((breakupSummaryTotals.grandTotal - breakupSummaryTotals.rawGrandTotal).toFixed(2));
                      if (Math.abs(roundAdj) < 0.01) return null;
                      return (
                        <tr>
                          <td colSpan={5} className="px-3 py-1 border-r border-border text-right text-[10.5px] text-muted-foreground font-sans">
                            Rounding:
                          </td>
                          <td className={cn("px-3 py-1 text-right text-[11px] text-muted-foreground", !hideShare && "border-r border-border")}>
                            {roundAdj > 0 ? "+" : ""}₹{roundAdj.toFixed(2)}
                          </td>
                          {!hideShare && <td />}
                        </tr>
                      );
                    })()}
                    <tr className="bg-primary/5 border-t border-border">
                      <td colSpan={5} className="px-3 py-2 border-r border-border text-right text-xs font-bold text-foreground font-sans">
                        Grand Total ({breakupSummaryTotals.totalQty} pcs):
                      </td>
                      <td className={cn("px-3 py-2 text-right text-sm font-black text-primary", !hideShare && "border-r border-border")}>
                        {money(breakupSummaryTotals.grandTotal)}
                      </td>
                      {!hideShare && <td className="px-2.5 py-2 text-right text-primary font-bold">100%</td>}
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          </div>
        )
      )}

      {/* TAB VIEW 2: ELEMENT COMPARISON MATRIX */}
      {effectiveTab === "matrix" && !activeBreakupElement && (
        <div className="rounded-lg border border-border overflow-hidden bg-card">
          <div className="bg-muted/40 px-3 py-2 border-b border-border flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-foreground">
              Element-by-Element Cost Matrix
            </span>
          </div>
          {breakupSummaryElements.length <= 8 ? (() => {
            const fmtAmt = (v: number) =>
              v > 0 ? `₹${v.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : "—";
            const headRows: Array<{
              label: string;
              getVal: (el: ItemizedElement, cb: ElementCostBreakdown, q: number) => number;
              totalVal: number;
            }> = [
              { label: "1. Concrete Material", getVal: (_el, cb, q) => cb.concreteAmount * q, totalVal: breakupSummaryTotals.totalConcCost },
              { label: "2. Reinforcement Steel", getVal: (_el, cb, q) => cb.steelAmount * q, totalVal: breakupSummaryTotals.totalSteelCost },
              { label: "3. Steel Labour", getVal: (_el, cb, q) => cb.steelLabourAmount * q, totalVal: breakupSummaryTotals.totalSteelLabourCost },
              { label: "4. Consumable", getVal: (_el, cb, q) => cb.consumableAmount * q, totalVal: breakupSummaryTotals.totalConsumableCost },
              { label: "5. Plant Machinery", getVal: (_el, cb, q) => cb.plantMachineryAmount * q, totalVal: breakupSummaryTotals.totalPlantMachineryCost },
              { label: "6. Over Heads", getVal: (_el, cb, q) => cb.overheadsAmount * q, totalVal: breakupSummaryTotals.totalOverheadsCost },
              { label: "7. Mould / Formwork", getVal: (_el, cb, q) => cb.mouldOrFormAmount * q, totalVal: breakupSummaryTotals.totalMouldCost },
              { label: "8. Painting", getVal: (_el, cb, q) => cb.paintingAmount * q, totalVal: breakupSummaryTotals.totalPaintingCost },
              ...(breakupSummaryTotals.totalCustomCost > 0
                ? [{ label: "9. Custom Tooling Allowance", getVal: (_el: ItemizedElement, cb: ElementCostBreakdown, q: number) => cb.customAllowanceAmount * q, totalVal: breakupSummaryTotals.totalCustomCost }]
                : []),
            ];
            const totalRaw = Math.max(0.01, breakupSummaryTotals.rawGrandTotal);
            return (
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse font-mono">
                  <thead>
                    <tr className="bg-muted/30 border-b border-border text-[10px] uppercase tracking-wider text-muted-foreground">
                      <th className="px-3 py-2 border-r border-border text-left font-bold font-sans min-w-[200px]">
                        Cost Head / Metric
                      </th>
                      {breakupSummaryElements.map((el) => (
                        <th
                          key={el.id}
                          onClick={() => {
                            onChangeViewTab("nine-head");
                            onSelectTarget(el.id);
                          }}
                          className="px-3 py-2 border-r border-border text-right font-bold cursor-pointer hover:bg-primary/10 text-primary min-w-[140px]"
                        >
                          <div>{el.mark}</div>
                          <div className="text-[9.5px] font-normal text-muted-foreground font-sans">
                            Qty {el.qty} · {(el.volumeM3 * el.qty).toFixed(3)} m³ · {(el.steelWeightKg * el.qty).toFixed(2)} kg
                          </div>
                        </th>
                      ))}
                      <th className="px-3 py-2 border-r border-border text-right font-bold text-foreground min-w-[140px]">
                        Full Total (₹)
                      </th>
                      <th className="px-2.5 py-2 text-right font-bold w-24">Share</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {headRows.map((hr) => (
                      <tr key={hr.label} className="hover:bg-muted/20">
                        <td className="px-3 py-2 border-r border-border font-sans font-semibold text-foreground">
                          {hr.label}
                        </td>
                        {breakupSummaryElements.map((el) => {
                          const cb = getElementCostBreakdown(el, costRates);
                          const val = hr.getVal(el, cb, Math.max(1, el.qty));
                          return (
                            <td key={el.id} className="px-3 py-2 border-r border-border text-right text-foreground">
                              {fmtAmt(val)}
                            </td>
                          );
                        })}
                        <td className="px-3 py-2 border-r border-border text-right font-bold text-foreground">
                          {fmtAmt(hr.totalVal)}
                        </td>
                        <td className="px-2.5 py-2 text-right text-muted-foreground">
                          {((hr.totalVal / totalRaw) * 100).toFixed(1)}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="bg-muted/30 border-t-2 border-border font-mono font-bold">
                    <tr>
                      <td className="px-3 py-1.5 border-r border-border font-sans text-[11px] text-muted-foreground">
                        Subtotal
                      </td>
                      {breakupSummaryElements.map((el) => {
                        const cb = getElementCostBreakdown(el, costRates);
                        return (
                          <td key={el.id} className="px-3 py-1.5 border-r border-border text-right text-xs">
                            {fmtAmt(cb.rawUnitTotal * Math.max(1, el.qty))}
                          </td>
                        );
                      })}
                      <td className="px-3 py-1.5 border-r border-border text-right text-xs">
                        {fmtAmt(breakupSummaryTotals.rawGrandTotal)}
                      </td>
                      <td className="px-2.5 py-1.5 text-right text-muted-foreground">100%</td>
                    </tr>
                    <tr className="bg-primary/5 border-t border-border">
                      <td className="px-3 py-2 border-r border-border font-sans text-xs font-bold text-foreground">
                        Grand Total
                      </td>
                      {breakupSummaryElements.map((el) => (
                        <td key={el.id} className="px-3 py-2 border-r border-border text-right text-sm font-black text-primary">
                          {money(el.totalCost)}
                        </td>
                      ))}
                      <td className="px-3 py-2 border-r border-border text-right text-sm font-black text-primary">
                        {money(breakupSummaryTotals.grandTotal)}
                      </td>
                      <td className="px-2.5 py-2 text-right font-bold text-primary">100%</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            );
          })() : (
            <div className="overflow-x-auto">
              <table className="w-full text-[10.5px] border-collapse font-mono">
                <thead>
                  <tr className="bg-muted/20 border-b border-border text-[9px] uppercase tracking-wider text-muted-foreground">
                    <th className="px-2 py-2 border-r border-border text-left font-bold">Mark</th>
                    <th className="px-1.5 py-2 border-r border-border text-center font-bold">Qty</th>
                    <th className="px-1.5 py-2 border-r border-border text-right font-bold">Vol (m³)</th>
                    <th className="px-1.5 py-2 border-r border-border text-right font-bold">Concrete</th>
                    <th className="px-1.5 py-2 border-r border-border text-right font-bold">Steel (kg)</th>
                    <th className="px-1.5 py-2 border-r border-border text-right font-bold">Steel (₹)</th>
                    <th className="px-1.5 py-2 border-r border-border text-right font-bold">Labour</th>
                    <th className="px-1.5 py-2 border-r border-border text-right font-bold">Consum.</th>
                    <th className="px-1.5 py-2 border-r border-border text-right font-bold">Machin.</th>
                    <th className="px-1.5 py-2 border-r border-border text-right font-bold">Overhd.</th>
                    <th className="px-1.5 py-2 border-r border-border text-right font-bold">Mould</th>
                    <th className="px-1.5 py-2 border-r border-border text-right font-bold">Paint</th>
                    <th className="px-2 py-2 border-r border-border text-right font-bold">Total (₹)</th>
                    <th className="px-1.5 py-2 text-right font-bold">Share</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {breakupSummaryElements.map((el) => {
                    const cb = getElementCostBreakdown(el, costRates);
                    const q = Math.max(1, el.qty);
                    const share =
                      breakupSummaryTotals.grandTotal > 0
                        ? (el.totalCost / breakupSummaryTotals.grandTotal) * 100
                        : 0;
                    const fmtAmt = (val: number) =>
                      val * q > 0 ? `₹${(val * q).toLocaleString("en-IN", { maximumFractionDigits: 0 })}` : "—";
                    return (
                      <tr key={el.id} className="hover:bg-muted/20">
                        <td
                          onClick={() => {
                            onChangeViewTab("nine-head");
                            onSelectTarget(el.id);
                          }}
                          className="px-2 py-2 border-r border-border font-bold text-primary hover:underline cursor-pointer whitespace-nowrap"
                        >
                          {el.mark}
                        </td>
                        <td className="px-1.5 py-2 border-r border-border text-center">{el.qty}</td>
                        <td className="px-1.5 py-2 border-r border-border text-right text-emerald-600 dark:text-emerald-400">
                          {(el.volumeM3 * q).toFixed(3)}
                        </td>
                        <td className="px-1.5 py-2 border-r border-border text-right font-semibold">{fmtAmt(cb.concreteAmount)}</td>
                        <td className="px-1.5 py-2 border-r border-border text-right text-amber-600 dark:text-amber-400">
                          {(el.steelWeightKg * q).toFixed(2)}
                        </td>
                        <td className="px-1.5 py-2 border-r border-border text-right font-semibold">{fmtAmt(cb.steelAmount)}</td>
                        <td className="px-1.5 py-2 border-r border-border text-right">{fmtAmt(cb.steelLabourAmount)}</td>
                        <td className="px-1.5 py-2 border-r border-border text-right">{fmtAmt(cb.consumableAmount)}</td>
                        <td className="px-1.5 py-2 border-r border-border text-right">{fmtAmt(cb.plantMachineryAmount)}</td>
                        <td className="px-1.5 py-2 border-r border-border text-right">{fmtAmt(cb.overheadsAmount)}</td>
                        <td className="px-1.5 py-2 border-r border-border text-right">{fmtAmt(cb.mouldOrFormAmount)}</td>
                        <td className="px-1.5 py-2 border-r border-border text-right">{fmtAmt(cb.paintingAmount)}</td>
                        <td className="px-2 py-2 border-r border-border text-right font-bold text-primary whitespace-nowrap">
                          {money(el.totalCost)}
                        </td>
                        <td className="px-1.5 py-2 text-right text-muted-foreground">{share.toFixed(1)}%</td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot className="bg-muted/40 border-t-2 border-border font-bold">
                  <tr>
                    <td className="px-2 py-2 border-r border-border font-sans uppercase text-[9.5px] tracking-wider">Total:</td>
                    <td className="px-1.5 py-2 border-r border-border text-center">{breakupSummaryTotals.totalQty}</td>
                    <td className="px-1.5 py-2 border-r border-border text-right text-emerald-600 dark:text-emerald-400">
                      {breakupSummaryTotals.totalConcVol.toFixed(3)}
                    </td>
                    <td className="px-1.5 py-2 border-r border-border text-right">₹{breakupSummaryTotals.totalConcCost.toLocaleString("en-IN", { maximumFractionDigits: 2 })}</td>
                    <td className="px-1.5 py-2 border-r border-border text-right text-amber-600 dark:text-amber-400">
                      {breakupSummaryTotals.totalSteelKg.toFixed(2)}
                    </td>
                    <td className="px-1.5 py-2 border-r border-border text-right">₹{breakupSummaryTotals.totalSteelCost.toLocaleString("en-IN", { maximumFractionDigits: 2 })}</td>
                    <td className="px-1.5 py-2 border-r border-border text-right">₹{breakupSummaryTotals.totalSteelLabourCost.toLocaleString("en-IN", { maximumFractionDigits: 2 })}</td>
                    <td className="px-1.5 py-2 border-r border-border text-right">₹{breakupSummaryTotals.totalConsumableCost.toLocaleString("en-IN", { maximumFractionDigits: 2 })}</td>
                    <td className="px-1.5 py-2 border-r border-border text-right">₹{breakupSummaryTotals.totalPlantMachineryCost.toLocaleString("en-IN", { maximumFractionDigits: 2 })}</td>
                    <td className="px-1.5 py-2 border-r border-border text-right">₹{breakupSummaryTotals.totalOverheadsCost.toLocaleString("en-IN", { maximumFractionDigits: 2 })}</td>
                    <td className="px-1.5 py-2 border-r border-border text-right">₹{breakupSummaryTotals.totalMouldCost.toLocaleString("en-IN", { maximumFractionDigits: 2 })}</td>
                    <td className="px-1.5 py-2 border-r border-border text-right">₹{breakupSummaryTotals.totalPaintingCost.toLocaleString("en-IN", { maximumFractionDigits: 2 })}</td>
                    <td className="px-2 py-2 border-r border-border text-right text-xs font-black text-primary">
                      {money(breakupSummaryTotals.grandTotal)}
                    </td>
                    <td className="px-1.5 py-2 text-right">100%</td>
                  </tr>
                </tfoot>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB VIEW 3: MIX DETAILS PROOF */}
      {effectiveTab === "mix" && hasMixTab && (
        <div className="space-y-3">
          {activeMixBlocks.map((mx) => (
            <div key={mx.grade} className="rounded-lg border border-indigo-500/30 bg-card overflow-hidden">
              <div className="bg-indigo-500/10 px-3.5 py-2.5 border-b border-indigo-500/20 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-sans text-xs font-bold text-indigo-800 dark:text-indigo-200">
                    Mix {mx.grade} · {mx.appliedVol.toFixed(3)} m³ · ₹{mx.totalRatePerM3}/m³
                  </span>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => onChangeViewTab("nine-head")}
                  className="h-7 px-2.5 text-[11px] font-semibold"
                >
                  ← Back to Cost Breakup Grid
                </Button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs font-mono border-collapse">
                  <thead>
                    <tr className="bg-muted/30 border-b border-border text-[10px] uppercase text-muted-foreground">
                      <th className="px-2.5 py-2 border-r border-border text-center w-10">#</th>
                      <th className="px-3 py-2 border-r border-border text-left font-sans">Raw Ingredient</th>
                      <th className="px-2.5 py-2 border-r border-border text-center w-20">Unit</th>
                      <th className="px-3 py-2 border-r border-border text-right">Mix Qty / m³</th>
                      <th className="px-3 py-2 border-r border-border text-right">Cost Table Price (₹)</th>
                      <th className="px-3 py-2 border-r border-border text-right">Cost / m³ (₹)</th>
                      <th className="px-3 py-2 text-right">For {mx.appliedVol.toFixed(3)} m³ (₹)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {mx.items.map((it, idx) => (
                      <tr key={it.rawItem} className="hover:bg-muted/20">
                        <td className="px-2.5 py-2 border-r border-border text-center text-muted-foreground font-bold">
                          {idx + 1}
                        </td>
                        <td className="px-3 py-2 border-r border-border font-sans font-semibold text-foreground">{it.rawItem}</td>
                        <td className="px-2.5 py-2 border-r border-border text-center text-muted-foreground">{it.unit}</td>
                        <td className="px-3 py-2 border-r border-border text-right font-semibold">{it.qtyPerM3}</td>
                        <td className="px-3 py-2 border-r border-border text-right text-muted-foreground">
                          ₹{it.purchaseRate.toLocaleString("en-IN")}
                        </td>
                        <td className="px-3 py-2 border-r border-border text-right font-bold">
                          ₹{it.costPerM3.toFixed(2)}
                        </td>
                        <td className="px-3 py-2 text-right font-bold text-emerald-700 dark:text-emerald-400">
                          ₹{(it.costPerM3 * mx.appliedVol).toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="bg-muted/30 border-t-2 border-border font-bold text-xs">
                    <tr>
                      <td colSpan={5} className="px-3 py-2 border-r border-border text-right font-sans">
                        Total ({mx.appliedVol.toFixed(3)} m³ × ₹{mx.totalRatePerM3}/m³):
                      </td>
                      <td className="px-3 py-2 border-r border-border text-right text-indigo-700 dark:text-indigo-300">
                        ₹{mx.rawTotalRatePerM3.toFixed(2)}
                      </td>
                      <td className="px-3 py-2 text-right text-sm font-black text-primary">
                        ₹{mx.appliedAmount.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* TAB VIEW 4: BBS STEEL SPLIT */}
      {effectiveTab === "bbs" && hasBbsTab && (() => {
        const totalDiaWt = activeDiaRows.reduce((s, r) => s + r.weightKg, 0);
        const totalMatCost = totalDiaWt * activeSteelRate;
        const totalLabCost = totalDiaWt * activeSteelLabRate;
        return (
          <div className="rounded-lg border border-amber-500/30 bg-card overflow-hidden">
            <div className="bg-amber-500/10 px-3.5 py-2.5 border-b border-amber-500/20 flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="font-sans text-xs font-bold text-amber-800 dark:text-amber-200">
                  {activeBreakupElement
                    ? `BBS Breakup — ${activeBreakupElement.mark} (${totalDiaWt.toFixed(2)} kg)`
                    : `BBS Breakup (${totalDiaWt.toFixed(2)} kg)`}
                </span>
              </div>
              <Button
                size="sm"
                variant="outline"
                onClick={() => onChangeViewTab("nine-head")}
                className="h-7 px-2.5 text-[11px] font-semibold"
              >
                ← Back to Cost Breakup Grid
              </Button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs font-mono border-collapse">
                <thead>
                  <tr className="bg-muted/30 border-b border-border text-[10px] uppercase text-muted-foreground">
                    <th className="px-2.5 py-2 border-r border-border text-center w-10">#</th>
                    <th className="px-3 py-2 border-r border-border text-left">Bar Diameter</th>
                    <th className="px-3 py-2 border-r border-border text-right">BBS Weight (kg)</th>
                    <th className="px-3 py-2 border-r border-border text-right">Weight Share</th>
                    <th className="px-3 py-2 border-r border-border text-right">Steel @ ₹{activeSteelRate}/kg</th>
                    <th className="px-3 py-2 border-r border-border text-right">Labour @ ₹{activeSteelLabRate}/kg</th>
                    <th className="px-3 py-2 text-right">Combined Cost (₹)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {activeDiaRows.map((dRow, idx) => {
                    const wtShare = totalDiaWt > 0 ? (dRow.weightKg / totalDiaWt) * 100 : 0;
                    const mat = dRow.weightKg * activeSteelRate;
                    const lab = dRow.weightKg * activeSteelLabRate;
                    return (
                      <tr key={dRow.diaLabel} className="hover:bg-muted/20">
                        <td className="px-2.5 py-2 border-r border-border text-center text-muted-foreground font-bold">
                          {idx + 1}
                        </td>
                        <td className="px-3 py-2 border-r border-border font-semibold text-foreground">{dRow.diaLabel}</td>
                        <td className="px-3 py-2 border-r border-border text-right font-bold text-amber-600 dark:text-amber-400">
                          {dRow.weightKg.toFixed(2)} kg
                        </td>
                        <td className="px-3 py-2 border-r border-border text-right text-muted-foreground">{wtShare.toFixed(1)}%</td>
                        <td className="px-3 py-2 border-r border-border text-right font-semibold">
                          ₹{mat.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                        <td className="px-3 py-2 border-r border-border text-right font-semibold text-muted-foreground">
                          ₹{lab.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                        <td className="px-3 py-2 text-right font-bold text-foreground">
                          ₹{(mat + lab).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot className="bg-muted/30 border-t-2 border-border font-bold text-xs">
                  <tr>
                    <td colSpan={2} className="px-3 py-2 border-r border-border text-right font-sans">
                      Total Reinforcement Breakdown:
                    </td>
                    <td className="px-3 py-2 border-r border-border text-right text-amber-600 dark:text-amber-400">
                      {totalDiaWt.toFixed(2)} kg
                    </td>
                    <td className="px-3 py-2 border-r border-border text-right">100%</td>
                    <td className="px-3 py-2 border-r border-border text-right">
                      ₹{totalMatCost.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </td>
                    <td className="px-3 py-2 border-r border-border text-right text-muted-foreground">
                      ₹{totalLabCost.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </td>
                    <td className="px-3 py-2 text-right text-sm font-black text-primary">
                      ₹{(totalMatCost + totalLabCost).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        );
      })()}
    </div>
  );
}

export function ElementsScheduleTab({
  module: m,
  run: r,
  inputs,
  project,
  enquiryId,
  initialQuotationNo,
  onOpenCostRateTable,
}: {
  module: ProductModule;
  run: Run;
  inputs: Inputs;
  project: any;
  enquiryId?: string;
  initialQuotationNo?: string;
  onOpenCostRateTable?: () => void;
}) {
  const queryClient = useQueryClient();
  const [quotationNo, setQuotationNo] = useState<string>(() => {
    return String(inputs["quote_no"] || inputs["quotation_no"] || initialQuotationNo || "");
  });

  // Fetch sales quotes for quote number lookup and quick selection
  const { data: salesQuotes = [] } = useQuery({
    queryKey: ["sales_quotes_for_elements_schedule"],
    queryFn: async () => {
      try {
        const { data, error } = await (supabase as any)
          .from("sales_quotes")
          .select("id, quote_no, customer_name, enquiry_id, quote_date, notes")
          .order("quote_date", { ascending: false });
        if (!error && Array.isArray(data)) {
          return data.map((q: any) => {
            let clientDisplay = q.customer_name || "";
            if (!clientDisplay && q.notes) {
              try {
                if (typeof q.notes === "string" && q.notes.trim().startsWith("{")) {
                  const parsed = JSON.parse(q.notes);
                  clientDisplay = parsed.client_name || parsed.customer_name || parsed.company || "";
                }
              } catch {}
            }
            return {
              ...q,
              clientDisplay: clientDisplay ? String(clientDisplay).trim() : "",
            };
          });
        }
      } catch {}
      return [];
    },
  });

  // Auto-link quotation if enquiryId matches an existing quotation and quotationNo is not yet set
  useEffect(() => {
    if (!quotationNo && enquiryId && salesQuotes.length > 0) {
      const match = salesQuotes.find(q => q.enquiry_id === enquiryId || q.id === enquiryId);
      if (match?.quote_no) {
        setQuotationNo(match.quote_no);
      }
    }
  }, [enquiryId, salesQuotes, quotationNo]);

  const costRates = useConfiguratorCostRates();
  const elements = useMemo(
    () => extractItemizedElements(m, r, inputs, quotationNo, costRates),
    [m, r, inputs, quotationNo, costRates],
  );
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set(elements.map(e => e.id)));

  // Keep all configured elements selected whenever the run / inputs / quotation change
  useEffect(() => {
    setSelectedIds(new Set(elements.map(e => e.id)));
  }, [elements]);
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [erpModalOpen, setErpModalOpen] = useState(false);
  const [tagPrintModalOpen, setTagPrintModalOpen] = useState(false);
  const [tagPrintSelectedId, setTagPrintSelectedId] = useState<string | null>(null);

  const [targetProjectCode, setTargetProjectCode] = useState<string>(project?.project_code || project?.code || "");
  const [isCreatingNewProject, setIsCreatingNewProject] = useState(false);
  const [newProjectCode, setNewProjectCode] = useState("");
  const [newProjectName, setNewProjectName] = useState("");
  const [isSyncing, setIsSyncing] = useState(false);
  const [tankDestinationMode, setTankDestinationMode] = useState<"ORDER" | "STOCK">("ORDER");
  // With a customer quotation selected, elements go to that customer's sales order, never to free stock.
  useEffect(() => {
    if (quotationNo && tankDestinationMode === "STOCK") setTankDestinationMode("ORDER");
  }, [quotationNo, tankDestinationMode]);
  const [tankOrderNo, setTankOrderNo] = useState("");
  const [tankClientName, setTankClientName] = useState("");
  const [selectedSalesOrderKey, setSelectedSalesOrderKey] = useState<string>("");
  /** Element list in the add dialog (collapsed: the tank section already lists every piece ID). */
  const [showErpMarks, setShowErpMarks] = useState(false);
  /** Take free Ready stock first when loading a tank order (only the rest goes to production). */
  const [useFreeStock, setUseFreeStock] = useState(true);
  /** Free stock pieces the user unticked (produce these instead of taking them from stock). */
  const [stockSkip, setStockSkip] = useState<Set<TankItem>>(() => new Set());
  /** Factory Buffer Stock: how many complete tanks to hold in stock. */
  const [bufferTanks, setBufferTanks] = useState("1");
  /** Free stock: on = top up to this many tanks (count stock already there); off = cast this many new tanks. */
  const [countExistingStock, setCountExistingStock] = useState(false);

  /**
   * The standard stock size this design matches, or why it cannot use stock.
   * Stock pieces are physical, so the design must be a catalogue tank: same clear
   * size (±50 mm) and the same wall / base / cover thicknesses as a standard preset,
   * a standard rated capacity, one manhole, no partitions and no AutoCAD custom pieces.
   */
  const tankStockMatch = useMemo((): { litres: number; label: string } | { reason: string } => {
    if (m.key !== "tank") return { reason: "" };
    const num = (v: unknown) => Number(v || 0);
    const preset = (m.presets || []).find((p) => {
      const pi = p.inputs;
      const near = (k: string) => Math.abs(num(inputs[k]) - num(pi[k])) <= 50;
      const same = (k: string) => pi[k] === undefined || num(inputs[k]) === num(pi[k]);
      return (
        String(pi.construction || "") === String(inputs.construction || "") &&
        near("length") && near("width") && near("height") &&
        same("wallT") && same("baseT") && same("roofT")
      );
    });
    if (!preset) return { reason: "Custom tank size — not a standard catalogue tank, so yard stock does not fit." };
    if (num(inputs.manholesCount || 1) > 1) return { reason: "More than one manhole — standard stock cover slabs have one opening." };
    if (num(inputs.partitions) > 0) return { reason: "Partition walls — standard stock tanks have none." };
    if (elements.some((e) => String(e.category).toUpperCase() === "CUSTOM" || /CUSTOM/i.test(e.mark)))
      return { reason: "AutoCAD custom pieces in this design — yard stock does not fit." };
    const litres = Math.round(Number(r?.basis?.qty || 0));
    const cap = STANDARD_TANK_CAPACITIES.find((c) => c.litres === litres);
    if (!cap) return { reason: "Rated capacity is not a standard stock size." };
    return { litres: cap.litres, label: cap.label };
  }, [m.key, m.presets, inputs, elements, r]);
  const stockLitres = "litres" in tankStockMatch ? tankStockMatch.litres : 0;
  const stockSizeLabel = "label" in tankStockMatch ? tankStockMatch.label : "";

  // Narrow read: free stock pieces of this size not yet dispatched (re-read each time the dialog opens)
  const { data: freeStockUnits = [], isLoading: isLoadingFreeStock, refetch: refetchFreeStock } = useQuery({
    queryKey: ["tank-units-free-ready", stockSizeLabel],
    queryFn: () => fetchTankUnits({ stockOnly: true, sizeLabel: stockSizeLabel, stages: ["Planned", "Cast", "Ready"] }),
    enabled: m.key === "tank" && erpModalOpen && !!stockSizeLabel,
    staleTime: 0,
  });

  /** Per piece: needed by the selected elements, free Ready in the yard, and taken from stock. */
  /** Size of the configured tank for piece IDs (standard size, or the custom rated capacity). */
  const configLitres = m.key === "tank" ? stockLitres || Math.round(Number(r?.basis?.qty || 0)) : 0;
  const configSizeLabel = configLitres > 0 ? tankSizeLabel(configLitres) : "";
  const configManholes = Math.max(1, Math.round(Number(inputs.manholesCount) || 1));
  /** Sales order number as the Tanks Division stores it (upper case). */
  const orderNoForTanks = tankOrderNo.trim().toUpperCase();
  /** Tanks of this order to load now ("" = all tanks still to load, or 1). */
  const [tanksToLoad, setTanksToLoad] = useState("");

  // This order's pieces of this size, with their IDs (narrow read)
  const { data: orderSizeUnits = [], isLoading: isLoadingOrderUnits, refetch: refetchOrderUnits } = useQuery({
    queryKey: ["tank-units-order-size", orderNoForTanks, configSizeLabel],
    queryFn: () => fetchTankUnits({ orderNo: orderNoForTanks, sizeLabel: configSizeLabel }),
    enabled: m.key === "tank" && erpModalOpen && tankDestinationMode === "ORDER" && !!orderNoForTanks && !!configSizeLabel,
    staleTime: 0,
  });

  /** The order's tanks of this size; "open" = still has pieces to make that are not in production. */
  const orderTanks = useMemo(() => {
    const byTank = new Map<number, TankUnit[]>();
    for (const u of orderSizeUnits) {
      if (!u.tank_no) continue;
      byTank.set(u.tank_no, [...(byTank.get(u.tank_no) || []), u]);
    }
    const tanks = [...byTank.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([no, units]) => ({ no, units, open: units.some((u) => u.stage === "Planned" && !u.element_id) }));
    return { tanks, open: tanks.filter((t) => t.open).map((t) => t.no) };
  }, [orderSizeUnits]);
  const tanksToLoadCount = Math.max(1, Math.floor(Number(tanksToLoad) || orderTanks.open.length || 1));
  const tanksToAdd = Math.max(0, tanksToLoadCount - orderTanks.open.length);

  const stockWillBeUsed = (plan: { fromStock: number }) =>
    m.key === "tank" && tankDestinationMode === "ORDER" && useFreeStock && !!stockSizeLabel && plan.fromStock > 0 &&
    (!!tankOrderNo.trim() || (!!selectedSalesOrderKey && selectedSalesOrderKey !== "__MANUAL__"));

  /**
   * Order load, per piece: still to make in the tanks being loaded (existing open
   * tanks first, then new ones), free Ready in the yard, and taken from stock.
   */
  const tankStockPlan = useMemo(() => {
    const need: Partial<Record<TankItem, number>> = {};
    const free: Partial<Record<TankItem, number>> = {};
    const take: Partial<Record<TankItem, number>> = {};
    if (!stockLitres) return { need, free, take, pieces: [] as TankItem[], fromStock: 0, toProduce: 0, freeSets: 0 };
    const perTank: Partial<Record<TankItem, number>> = {};
    let toProduce = 0;
    for (const el of elements) {
      if (!selectedIds.has(el.id)) continue;
      const item = tankItemForScheduleElement(el, stockLitres);
      if (item) perTank[item] = (perTank[item] || 0) + (el.qty || 1);
      else toProduce += (el.qty || 1) * tanksToLoadCount;
    }
    const loadNow = orderTanks.open.slice(0, tanksToLoadCount);
    for (const item of Object.keys(perTank) as TankItem[]) {
      const inOpen = orderSizeUnits.filter(
        (u) => u.item === item && u.tank_no && loadNow.includes(u.tank_no) && u.stage === "Planned" && !u.element_id
      ).length;
      need[item] = inOpen + (perTank[item] || 0) * tanksToAdd;
    }
    // A casted piece is ready (no curing step)
    for (const u of freeStockUnits) if (isCastedStage(u.stage)) free[u.item] = (free[u.item] || 0) + 1;
    let fromStock = 0;
    const pieces = tankSetPieces(stockLitres).filter((p) => (need[p] || 0) > 0);
    for (const p of pieces) {
      take[p] = useFreeStock && !stockSkip.has(p) ? Math.min(need[p] || 0, free[p] || 0) : 0;
      fromStock += take[p]!;
      toProduce += (need[p] || 0) - take[p]!;
    }
    return { need, free, take, pieces, fromStock, toProduce, freeSets: completeSets(stockLitres, (p) => free[p] || 0) };
  }, [elements, selectedIds, freeStockUnits, stockLitres, orderSizeUnits, orderTanks, tanksToLoadCount, tanksToAdd, useFreeStock, stockSkip]);

  const bufferTankCount = Math.max(1, Math.floor(Number(bufferTanks) || 1));
  /**
   * Factory Buffer Stock, per piece: required for the buffer target, already in
   * free stock (casted + planned), and the shortfall to load for production.
   */
  const bufferPlan = useMemo(() => {
    type Row = { item: TankItem; perTank: number; required: number; ready: number; planned: number; inStock: number; toProduce: number };
    const rows: Row[] = [];
    const toProduce: Partial<Record<TankItem, number>> = {};
    let otherPieces = 0; // selected pieces stock cannot stand for (always produced)
    const perTank: Partial<Record<TankItem, number>> = {};
    for (const el of elements) {
      if (!selectedIds.has(el.id)) continue;
      const item = stockLitres ? tankItemForScheduleElement(el, stockLitres) : null;
      if (item) perTank[item] = (perTank[item] || 0) + (el.qty || 1);
      else otherPieces += (el.qty || 1) * bufferTankCount;
    }
    // Casted pieces are ready (no curing step)
    const casted = (item: TankItem) => freeStockUnits.filter((u) => u.item === item && isCastedStage(u.stage)).length;
    const plannedOf = (item: TankItem) => freeStockUnits.filter((u) => u.item === item && u.stage === "Planned").length;
    for (const item of stockLitres ? tankSetPieces(stockLitres) : []) {
      const pt = perTank[item] || 0;
      if (!pt) continue;
      const required = pt * bufferTankCount;
      const ready = casted(item);
      const planned = plannedOf(item);
      const inStock = ready + planned;
      const produce = countExistingStock ? Math.max(0, required - inStock) : required;
      toProduce[item] = produce;
      rows.push({ item, perTank: pt, required, ready, planned, inStock, toProduce: produce });
    }
    const sum = (k: "required" | "ready" | "inStock" | "toProduce") => rows.reduce((a, r) => a + r[k], 0);
    const has = (pred: (u: TankUnit) => boolean) => (p: TankItem) => freeStockUnits.filter((u) => u.item === p && pred(u)).length;
    return {
      rows,
      toProduce,
      otherPieces,
      totalRequired: sum("required"),
      totalInStock: sum("inStock"),
      totalToProduce: sum("toProduce") + otherPieces,
      tanksReadyNow: stockLitres ? completeSets(stockLitres, has((u) => isCastedStage(u.stage))) : 0,
      tanksInStock: stockLitres ? completeSets(stockLitres, has((u) => isCastedStage(u.stage) || u.stage === "Planned")) : 0,
    };
  }, [elements, selectedIds, freeStockUnits, stockLitres, bufferTankCount, countExistingStock]);

  // Fetch ERP Projects directly from project_master (Supabase)
  const { data: erpProjects = [], isLoading: isLoadingProjects, refetch: refetchProjects } = useQuery({
    queryKey: ["erp-projects-for-configurator"],
    queryFn: async () => {
      const projectsList: Array<{
        id: string;
        project_name: string;
        project_code: string;
        client?: string;
        status?: string;
      }> = [];

      // 1. Fetch strictly from project_master in Supabase Cloud
      try {
        const { data: pmData, error: pmErr } = await (supabase as any)
          .from("project_master")
          .select("*")
          .order("created_at", { ascending: false });
        if (!pmErr && pmData && Array.isArray(pmData)) {
          pmData.forEach((p: any) => {
            const code = (p.project_code || p.id || "").trim();
            if (code && !projectsList.some(x => x.project_code.toUpperCase() === code.toUpperCase())) {
              projectsList.push({
                id: p.id || code,
                project_name: p.project_name || p.name || code,
                project_code: code,
                status: p.status || "Active",
              });
            }
          });
        }
      } catch (e) {
        console.warn("project_master fetch notice:", e);
      }

      return projectsList.filter(p => (p.project_code || "").toUpperCase() !== "PR-2601");
    },
  });

  // Fetch Existing Sales Orders already in Project Master (work_orders + project_elements)
  const { data: erpSalesOrders = [], isLoading: isLoadingSalesOrders, refetch: refetchSalesOrders } = useQuery({
    queryKey: ["erp-sales-orders-for-configurator"],
    queryFn: async () => {
      type ErpSalesOrderOption = {
        key: string;
        workOrderId?: string;
        woNumber: string;
        clientName: string;
        projectCode: string;
        projectName: string;
        quotationNo: string;
        status: string;
      };

      const projectById = new Map<string, { code: string; name: string }>();
      const projectByCode = new Map<string, { code: string; name: string }>();
      try {
        const { data: pmRows } = await (supabase as any)
          .from("project_master")
          .select("id, project_code, project_name");
        if (Array.isArray(pmRows)) {
          pmRows.forEach((p: any) => {
            const code = String(p.project_code || "").trim();
            const name = String(p.project_name || code).trim();
            if (p.id && code) projectById.set(String(p.id), { code, name });
            if (code) projectByCode.set(code.toUpperCase(), { code, name });
          });
        }
      } catch {}

      const ordersMap = new Map<string, ErpSalesOrderOption>();
      const woProjectHint = new Map<string, { code: string; client?: string; quotationNo?: string }>();

      // Narrow select of project_elements wo values to map Project Master sales orders
      try {
        const { data: peRows, error: peError } = await (supabase as any)
          .from("project_elements")
          .select("project_code, wo, mould_data")
          .neq("mark", "__LAYOUT_3D__")
          .not("wo", "is", null);

        if (peError) reportLoadError("orders from project elements", peError);
        if (Array.isArray(peRows)) {
          peRows.forEach((el: any) => {
            const wo = String(el.wo || "").trim();
            const upperWo = wo.toUpperCase();
            if (!wo || upperWo === "STOCK" || upperWo === "ALL_WO") return;
            const code = String(el.project_code || "").trim();
            if (!code || code.toUpperCase() === "PR-2601") return;
            let md = el.mould_data;
            if (typeof md === "string") {
              try {
                md = JSON.parse(md);
              } catch {
                md = {};
              }
            }
            const client = String(md?.client_name || md?.info?.client || "").trim();
            const quoteNo = String(md?.quotation_no || "").trim();
            if (!woProjectHint.has(upperWo)) {
              woProjectHint.set(upperWo, { code, client, quotationNo: quoteNo });
            }
            const key = `${code.toUpperCase()}::${upperWo}`;
            if (!ordersMap.has(key)) {
              const pm = projectByCode.get(code.toUpperCase());
              ordersMap.set(key, {
                key,
                woNumber: wo,
                clientName: client,
                projectCode: pm?.code || code,
                projectName: pm?.name || code,
                quotationNo: quoteNo,
                status: "Active",
              });
            }
          });
        }
      } catch {}

      // Fetch Sales Orders stored in work_orders
      try {
        const { data: woRows, error: woError } = await (supabase as any)
          .from("work_orders")
          .select("id, wo_number, wo_type, project_id, status, remarks, invoice_to, client:contractor_id(company_name), lines:work_order_lines(work_type_name, description, estimated_qty)")
          .or("wo_type.eq.Sales Order,wo_type.eq.sales_order,wo_type.ilike.%sales%")
          .order("created_at", { ascending: false });

        if (woError) reportLoadError("sales orders", woError);
        if (Array.isArray(woRows)) {
          woRows.forEach((wo: any) => {
            const woNumber = String(wo.wo_number || "").trim();
            if (!woNumber) return;
            const upperWo = woNumber.toUpperCase();
            const meta = parseOrderRemarksMeta(wo.remarks);
            let parsedRemarks: any = {};
            if (typeof wo.remarks === "string" && wo.remarks.trim().startsWith("{")) {
              try {
                parsedRemarks = JSON.parse(wo.remarks);
              } catch {}
            }

            const linkedPm = wo.project_id ? projectById.get(String(wo.project_id)) : undefined;
            const detection = detectSalesOrderDivision({
              elements: meta.elements,
              items: meta.items,
              lines: wo.lines,
              remarks: meta.userRemarks,
            });
            const hint = woProjectHint.get(upperWo);
            const fallbackCode = hint?.code || detection.divisionCode || "PR-TANKS";
            const resolvedCode = linkedPm?.code || fallbackCode;
            const pmEntry = projectByCode.get(resolvedCode.toUpperCase());
            const projectName = linkedPm?.name || pmEntry?.name || detection.divisionName || resolvedCode;
            // The customer is saved on the order (client_name_override); invoice_to is our own company.
            const clientName = String(
              parsedRemarks?.client_name_override || wo.client?.company_name || hint?.client || ""
            ).trim();
            const quotationNo = String(
              parsedRemarks?.quotation_no || parsedRemarks?.quote_no || hint?.quotationNo || ""
            ).trim();

            const key = `${resolvedCode.toUpperCase()}::${upperWo}`;
            ordersMap.set(key, {
              key,
              workOrderId: wo.id,
              woNumber,
              clientName,
              projectCode: resolvedCode,
              projectName,
              quotationNo,
              status: String(wo.status || "Active"),
            });
          });
        }
      } catch (err) {
        console.warn("erpSalesOrders query notice:", err);
      }

      return Array.from(ordersMap.values());
    },
  });

  const pickedSalesOrder =
    selectedSalesOrderKey && selectedSalesOrderKey !== "__MANUAL__"
      ? erpSalesOrders.find((o) => o.key === selectedSalesOrderKey)
      : undefined;
  /** Project a tank order's elements go into (never the Free Stock project). */
  const orderProjectCode =
    pickedSalesOrder?.projectCode ||
    (targetProjectCode && targetProjectCode.toUpperCase() !== FREE_STOCK_PROJECT_CODE && targetProjectCode !== "__NEW__" ? targetProjectCode : "PR-TANKS");

  const applySalesOrder = (key: string) => {
    setSelectedSalesOrderKey(key);
    if (key === "__MANUAL__") {
      setTankOrderNo("");
      setTankClientName("");
      return;
    }
    const picked = erpSalesOrders.find((o) => o.key === key);
    if (picked) {
      setTankOrderNo(picked.woNumber);
      setTankClientName(picked.clientName || "");
      if (picked.projectCode) setTargetProjectCode(picked.projectCode);
      if (picked.quotationNo) setQuotationNo(picked.quotationNo);
    }
  };

  // The quotation picked in the schedule selects its sales order in the dialog
  useEffect(() => {
    if (!erpModalOpen || m.key !== "tank" || tankDestinationMode !== "ORDER" || selectedSalesOrderKey) return;
    const q = quotationNo.trim().toUpperCase();
    if (!q) return;
    const match = erpSalesOrders.find((o) => o.quotationNo.trim().toUpperCase() === q);
    if (match) applySalesOrder(match.key);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [erpModalOpen, erpSalesOrders, quotationNo, tankDestinationMode, selectedSalesOrderKey, m.key]);

  // Automatically select the first project if none is selected
  useEffect(() => {
    if (erpProjects.length > 0 && !targetProjectCode && !isCreatingNewProject) {
      const preferred =
        (m.key === "tank" ? erpProjects.find((p: any) => String(p.project_code).toUpperCase() === "PR-TANKS") : undefined) ||
        erpProjects.find((p: any) => String(p.project_code).toUpperCase() !== FREE_STOCK_PROJECT_CODE) ||
        erpProjects[0];
      setTargetProjectCode(preferred.project_code);
    }
  }, [erpProjects, targetProjectCode, isCreatingNewProject]);

  // Re-fetch projects & existing sales orders whenever the ERP modal opens
  useEffect(() => {
    if (erpModalOpen) {
      refetchProjects();
      refetchSalesOrders();
    }
  }, [erpModalOpen, refetchProjects, refetchSalesOrders]);

  // Real-time synchronization when Project Master is updated in another tab/window
  useEffect(() => {
    const handleSync = () => {
      refetchProjects();
      refetchSalesOrders();
    };
    window.addEventListener("precast:project_master_updated", handleSync);
    window.addEventListener("storage", handleSync);
    return () => {
      window.removeEventListener("precast:project_master_updated", handleSync);
      window.removeEventListener("storage", handleSync);
    };
  }, [refetchProjects, refetchSalesOrders]);

  const categories = useMemo(() => {
    return ["all", ...new Set(elements.map(e => e.category))];
  }, [elements]);

  const filteredElements = useMemo(() => {
    return elements.filter(e => {
      const matchesSearch =
        !searchQuery ||
        e.mark.toLowerCase().includes(searchQuery.toLowerCase()) ||
        e.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        e.category.toLowerCase().includes(searchQuery.toLowerCase());
      const matchesCat = categoryFilter === "all" || e.category === categoryFilter;
      return matchesSearch && matchesCat;
    });
  }, [elements, searchQuery, categoryFilter]);

  const totalSelectedVolume = useMemo(() => {
    return elements.filter(e => selectedIds.has(e.id)).reduce((s, e) => s + e.volumeM3 * e.qty, 0);
  }, [elements, selectedIds]);

  const totalSelectedSteel = useMemo(() => {
    return elements.filter(e => selectedIds.has(e.id)).reduce((s, e) => s + e.steelWeightKg * e.qty, 0);
  }, [elements, selectedIds]);

  const totalSelectedCost = useMemo(() => {
    return elements.filter(e => selectedIds.has(e.id)).reduce((s, e) => s + e.totalCost, 0);
  }, [elements, selectedIds]);

  const totalSelectedCount = useMemo(() => {
    return elements.filter(e => selectedIds.has(e.id)).reduce((s, e) => s + e.qty, 0);
  }, [elements, selectedIds]);

  const totalSelectedFormwork = useMemo(() => {
    return elements.filter(e => selectedIds.has(e.id)).reduce((s, e) => s + (e.formworkM2 || 0) * e.qty, 0);
  }, [elements, selectedIds]);

  const [costBreakupTarget, setCostBreakupTarget] = useState<string | null>(null);
  const [breakupViewTab, setBreakupViewTab] = useState<BreakupViewTab>("nine-head");

  const openCostBreakup = (target: string) => {
    setBreakupViewTab("nine-head");
    setCostBreakupTarget(target);
  };

  const breakupSummaryElements = useMemo(() => {
    const selected = elements.filter((e) => selectedIds.has(e.id));
    return selected.length > 0 ? selected : elements;
  }, [elements, selectedIds]);

  const activeBreakupElement = useMemo(() => {
    if (!costBreakupTarget || costBreakupTarget === "SUMMARY") return null;
    return elements.find((e) => e.id === costBreakupTarget) || null;
  }, [costBreakupTarget, elements]);

  const {
    consolidatedNineHeadRows,
    consolidatedSteelDiaRows,
    breakupSummaryTotals,
  } = useElementBreakupSummary(breakupSummaryElements, costRates);

  const exportCostBreakupToExcel = () => {
    exportElementsCostBreakupExcel({
      moduleName: m.name,
      moduleCode: m.code,
      breakupSummaryElements,
      consolidatedNineHeadRows,
      breakupSummaryTotals,
      costRates,
    });
  };

  const printElements = useMemo(() => {
    if (tagPrintSelectedId) {
      const match = elements.filter(e => e.id === tagPrintSelectedId);
      if (match.length > 0) return match;
    }
    const selected = elements.filter(e => selectedIds.has(e.id));
    return selected.length > 0 ? selected : elements;
  }, [elements, tagPrintSelectedId, selectedIds]);

  const toggleSelectAll = () => {
    if (selectedIds.size === filteredElements.length) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredElements.map(e => e.id)));
    }
  };

  const toggleSelectItem = (id: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // Export to Excel XLSX with exact element name, mould and steel drawings
  const exportToExcel = () => {
    const rows: any[][] = [
      [`${m.name.toUpperCase()} — ITEMIZED PRECAST ELEMENTS SCHEDULE`],
      [`Generated: ${new Date().toLocaleString("en-IN")} · Total Elements: ${elements.length}`],
      [],
      [
        "Element Mark / ID",
        "Exact Element Name",
        "Category",
        "Sub-Type",
        "Length (mm)",
        "Width (mm)",
        "Height (mm)",
        "Thickness (mm)",
        "Qty",
        "Grade",
        "Volume (m³)",
        "Steel Weight (kg)",
        "Formwork Area (m²)",
        "Mould Dwg No",
        "Steel Dwg No",
        "Reinforcement BBS Spec",
        "Unit Cost (₹)",
        "Total Cost (₹)",
      ],
    ];

    elements.forEach(el => {
      rows.push([
        el.mark,
        el.name,
        el.category,
        el.subType,
        el.length,
        el.width,
        el.height,
        el.thickness,
        el.qty,
        el.grade,
        el.volumeM3,
        el.steelWeightKg,
        el.formworkM2,
        `${el.mark}_M`,
        `${el.mark}_S`,
        el.rebarDetails,
        el.ratePerUnit,
        el.totalCost,
      ]);
    });

    const buffer = xlsx([
      {
        name: "Elements Schedule",
        rows,
        bold: [0, 3],
        widths: [18, 32, 16, 18, 12, 12, 12, 14, 8, 10, 14, 16, 16, 18, 18, 38, 14, 16],
      },
    ]);

    download(`${m.code}_Elements_Schedule_ERP.xlsx`, buffer, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    toast.success("Excel elements schedule downloaded with exact names & drawing refs!");
  };

  // Export to CSV with exact element name, mould and steel drawings
  const exportToCsv = () => {
    const headers = [
      "Mark",
      "Exact_Element_Name",
      "Category",
      "SubType",
      "Length_mm",
      "Width_mm",
      "Height_mm",
      "Thickness_mm",
      "Qty",
      "Grade",
      "Volume_m3",
      "Steel_kg",
      "Formwork_m2",
      "Mould_Dwg",
      "Steel_Dwg",
      "RebarDetails",
      "Rate_INR",
      "TotalCost_INR",
    ];

    const rows = elements.map(el => [
      `"${el.mark}"`,
      `"${el.name.replace(/"/g, '""')}"`,
      `"${el.category}"`,
      `"${el.subType}"`,
      el.length,
      el.width,
      el.height,
      el.thickness,
      el.qty,
      `"${el.grade}"`,
      el.volumeM3,
      el.steelWeightKg,
      el.formworkM2,
      `"${el.mark}_M"`,
      `"${el.mark}_S"`,
      `"${el.rebarDetails.replace(/"/g, '""')}"`,
      el.ratePerUnit,
      el.totalCost,
    ]);

    const csvContent = [headers.join(","), ...rows.map(r => r.join(","))].join("\n");
    download(`${m.code}_Elements_List.csv`, csvContent, "text/csv");
    toast.success("CSV elements list downloaded!");
  };

  // Sync / Load into ERP Project Elements & Production Order
  const handleLoadIntoErpProject = async () => {
    const selectedList = elements.filter(e => selectedIds.has(e.id));
    if (selectedList.length === 0) {
      toast.error("Please select at least one element to load into the project.");
      return;
    }

    let finalProjectCode = targetProjectCode;
    let finalProjectName = "";
    let elementWo: string | null = null;
    const matchedSalesOrder =
      selectedSalesOrderKey && selectedSalesOrderKey !== "__MANUAL__"
        ? erpSalesOrders.find((o) => o.key === selectedSalesOrderKey)
        : undefined;

    if (m.key === "tank") {
      if (tankDestinationMode === "STOCK") {
        // Free stock is cast in its own project, without a quotation; pieces are assigned to sales orders later
        finalProjectCode = FREE_STOCK_PROJECT_CODE;
        finalProjectName = "Free Stock";
        elementWo = "STOCK";
      } else {
        const orderCode = tankOrderNo.trim() || matchedSalesOrder?.woNumber || quotationNo.trim();
        if (!orderCode) {
          toast.error("Please select an existing Sales Order or enter a Sales Order / WO #.");
          return;
        }
        const preferredCode =
          matchedSalesOrder?.projectCode ||
          (targetProjectCode && targetProjectCode.toUpperCase() !== FREE_STOCK_PROJECT_CODE ? targetProjectCode : "") ||
          "PR-TANKS";
        const selectedProj = erpProjects.find(
          (p) => p.project_code.toUpperCase() === preferredCode.toUpperCase() || p.id === preferredCode
        );
        if (selectedProj) {
          finalProjectCode = selectedProj.project_code;
          finalProjectName = selectedProj.project_name;
        } else {
          finalProjectCode = "PR-TANKS";
          finalProjectName = "Precast Tanks Division";
          await ensureTanksDivisionProject();
        }
        elementWo = orderCode.toUpperCase();
      }
    } else if (isCreatingNewProject || targetProjectCode === "__NEW__") {
      if (!newProjectCode.trim() || !newProjectName.trim()) {
        toast.error("Please provide both Project Code and Project Name for the new project.");
        return;
      }
      finalProjectCode = newProjectCode.trim().toUpperCase();
      finalProjectName = newProjectName.trim();
      elementWo = matchedSalesOrder?.woNumber ? matchedSalesOrder.woNumber.toUpperCase() : null;
    } else {
      const selectedProj = erpProjects.find(p => p.project_code === targetProjectCode || p.id === targetProjectCode);
      if (!selectedProj) {
        toast.error("Please choose a valid Project from the dropdown.");
        return;
      }
      finalProjectCode = selectedProj.project_code;
      finalProjectName = selectedProj.project_name;
      elementWo = matchedSalesOrder?.woNumber ? matchedSalesOrder.woNumber.toUpperCase() : null;
    }

    const isBufferLoad = m.key === "tank" && tankDestinationMode === "STOCK";
    const isOrderTankLoad = m.key === "tank" && tankDestinationMode === "ORDER" && !!elementWo && !!configSizeLabel;
    if (isBufferLoad && bufferPlan.totalToProduce === 0) {
      toast.info(`Stock already holds ${bufferTankCount} ${stockSizeLabel} tank${bufferTankCount === 1 ? "" : "s"} — nothing to produce.`);
      return;
    }

    setIsSyncing(true);
    try {
      // 0. Tank pieces: every production row takes its piece ID from the Tanks Division
      //    (order: 99-25KL-T01-LW1, buffer stock: STK-25KL-LW-0001), free stock first.
      type TankCopy = { mark: string; elementId: string; unitId: string | null };
      const tankPlan = new Map<string, TankCopy[]>();
      const addCopy = (elId: string, c: TankCopy) => tankPlan.set(elId, [...(tankPlan.get(elId) || []), c]);
      let piecesFromStock = 0;
      const sizeCode = `${configLitres / 1000}KL`;
      const usesTankPlan = isOrderTankLoad || (isBufferLoad && configLitres > 0);

      if (isOrderTankLoad) {
        const soNo = elementWo!;
        const customer = tankClientName.trim() || matchedSalesOrder?.clientName || null;
        const readUnits = () => fetchTankUnits({ orderNo: soNo, sizeLabel: configSizeLabel });
        const openTanks = (list: TankUnit[]) =>
          [...new Set(list.filter((u) => u.tank_no && u.stage === "Planned" && !u.element_id).map((u) => u.tank_no!))].sort((a, b) => a - b);
        let units = await readUnits();
        let open = openTanks(units);
        if (open.length < tanksToLoadCount) {
          await addOrderTanks({
            orderNo: soNo,
            customer,
            sizeLabel: configSizeLabel,
            litres: configLitres,
            count: tanksToLoadCount - open.length,
            manholes: configManholes,
          });
          units = await readUnits();
          open = openTanks(units);
        }
        const loadNow = open.slice(0, tanksToLoadCount);

        // Free Ready stock takes the IDs of the pieces it replaces (all or nothing)
        if (useFreeStock && stockLitres && stockSizeLabel === configSizeLabel) {
          const freeNow = await fetchTankUnits({ stockOnly: true, sizeLabel: configSizeLabel, stages: ["Ready", "Cast"] });
          const unitIds: string[] = [];
          for (const item of tankSetPieces(stockLitres)) {
            if (stockSkip.has(item)) continue; // unticked: produce instead
            const toMake = units.filter(
              (u) => u.item === item && u.tank_no && loadNow.includes(u.tank_no) && u.stage === "Planned" && !u.element_id
            ).length;
            const pool = freeNow
              .filter((u) => u.item === item)
              .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
            unitIds.push(...pool.slice(0, toMake).map((u) => u.id));
          }
          piecesFromStock = unitIds.length;
          if (piecesFromStock > 0) {
            // Casted free pieces take the IDs of the order's pieces still to make
            await assignStockUnits({ orderNo: soNo, customer, unitIds });
            units = await readUnits();
          }
        }

        // The rest goes to production under the order's piece IDs
        let partNo = 0;
        for (const t of loadNow) {
          const counters: Partial<Record<TankItem, number>> = {};
          for (const el of selectedList) {
            const item = tankItemForScheduleElement(el, configLitres, { forStock: false });
            for (let q = 0; q < (el.qty || 1); q++) {
              if (!item) {
                partNo += 1; // partition walls etc.: produced, not a tracked tank piece
                addCopy(el.id, { mark: `${soNo}-${sizeCode}-${tankNoLabel(t)}-PT${partNo}`, elementId: crypto.randomUUID(), unitId: null });
                continue;
              }
              const k = (counters[item] = (counters[item] || 0) + 1);
              const u = units.find((x) => x.tank_no === t && x.item === item && (x.piece_no || 1) === k);
              if (u) {
                if (u.stage === "Planned" && !u.element_id) addCopy(el.id, { mark: u.serial_no, elementId: crypto.randomUUID(), unitId: u.id });
              } else {
                addCopy(el.id, {
                  mark: `${soNo}-${sizeCode}-${tankNoLabel(t)}-${pieceSlotLabel(item, k)}`,
                  elementId: crypto.randomUUID(),
                  unitId: null,
                });
              }
            }
          }
        }
      } else if (isBufferLoad && stockLitres) {
        // Buffer stock: create the shortfall as STK pieces and produce exactly those
        const want = Object.values(bufferPlan.toProduce).reduce((a, b) => a + (b || 0), 0);
        const created = want > 0
          ? await createStockPieces({
              sizeLabel: stockSizeLabel,
              litres: stockLitres,
              pieces: bufferPlan.toProduce,
              remarks: "Buffer stock loaded for production from Configurator",
            })
          : [];
        const pool = new Map<TankItem, { id: string; serial_no: string }[]>();
        for (const c of created) pool.set(c.item, [...(pool.get(c.item) || []), c]);
        for (let t = 0; t < bufferTankCount; t++) {
          for (const el of selectedList) {
            const item = tankItemForScheduleElement(el, stockLitres);
            for (let q = 0; q < (el.qty || 1); q++) {
              const u = item ? pool.get(item)?.shift() : undefined;
              if (u) addCopy(el.id, { mark: u.serial_no, elementId: crypto.randomUUID(), unitId: u.id });
            }
          }
        }
      } else if (isBufferLoad && configLitres > 0) {
        // Custom design: cast exactly the selected pieces x tanks as stock of this custom size
        const pieces: Partial<Record<TankItem, number>> = {};
        for (const el of selectedList) {
          const item = tankItemForScheduleElement(el, configLitres, { forStock: false });
          if (item) pieces[item] = (pieces[item] || 0) + (el.qty || 1) * bufferTankCount;
        }
        const created = Object.keys(pieces).length
          ? await createStockPieces({
              sizeLabel: configSizeLabel,
              litres: configLitres,
              pieces,
              remarks: "Free stock (custom design) loaded for production from Configurator",
            })
          : [];
        const pool = new Map<TankItem, { id: string; serial_no: string }[]>();
        for (const c of created) pool.set(c.item, [...(pool.get(c.item) || []), c]);
        const stamp = Date.now().toString(36).toUpperCase();
        let partNo = 0;
        for (let t = 0; t < bufferTankCount; t++) {
          for (const el of selectedList) {
            const item = tankItemForScheduleElement(el, configLitres, { forStock: false });
            for (let q = 0; q < (el.qty || 1); q++) {
              const u = item ? pool.get(item)?.shift() : undefined;
              if (u) addCopy(el.id, { mark: u.serial_no, elementId: crypto.randomUUID(), unitId: u.id });
              else if (!item) {
                partNo += 1; // partition walls etc.: produced, not a tracked tank piece
                addCopy(el.id, { mark: `STK-${sizeCode}-PT-${stamp}-${partNo}`, elementId: crypto.randomUUID(), unitId: null });
              }
            }
          }
        }
      }
      if (usesTankPlan) {
        queryClient.invalidateQueries({ queryKey: ["tank-units"] });
        queryClient.invalidateQueries({ queryKey: ["tank-units-free-ready"] });
        queryClient.invalidateQueries({ queryKey: ["tank-units-order-size"] });
      }

      // 1. Create project in project_master only if it does not already exist
      const alreadyExistsInPm = erpProjects.some(
        (p) => p.project_code.toUpperCase() === finalProjectCode.toUpperCase()
      );
      const projectPayload = {
        project_code: finalProjectCode,
        project_name: finalProjectName,
        status: "Active",
        site_costcentre: m.key === "tank" ? "Water Tank-Site" : m.key === "drain" ? "Drainage-Site" : "Compound Wall-Site",
        factory_costcentre: m.key === "tank" ? "Water Tank-Factory" : m.key === "drain" ? "Drainage-Factory" : "Compound Wall-Factory",
        created_at: new Date().toISOString(),
      };

      if (!alreadyExistsInPm) {
        try {
          await (supabase as any).from("project_master").upsert(projectPayload, { onConflict: "project_code" });
        } catch (pmErr) {
          console.warn("[ERP Sync] project_master upsert notice:", pmErr);
        }
      }

      // Fetch existing marks in project_elements for this project to keep every generated mark unique
      const existingMarksSet = new Set<string>();
      try {
        const { data: existingProjEls } = await (supabase as any)
          .from("project_elements")
          .select("mark")
          .eq("project_code", finalProjectCode);
        if (Array.isArray(existingProjEls)) {
          existingProjEls.forEach((x: any) => {
            if (x.mark) existingMarksSet.add(String(x.mark).toUpperCase());
          });
        }
      } catch {}

      // 2. Build rows for project_elements with EXACT ELEMENT NAME, UNIQUE ELEMENT IDs, and MOULD/STEEL DRAWINGS DATA
      const rowsToInsert: any[] = [];
      const partCounters: Record<string, number> = {};

      selectedList.forEach(el => {
        const tankCopies = usesTankPlan ? tankPlan.get(el.id) || [] : null;
        const count = tankCopies ? tankCopies.length : (el.qty || 1) * (isBufferLoad ? bufferTankCount : 1);
        for (let q = 1; q <= count; q++) {
          let uniqueId = "";
          const presetCopy = tankCopies ? tankCopies[q - 1] : undefined;
          if (presetCopy) {
            uniqueId = presetCopy.mark;
            existingMarksSet.add(uniqueId.toUpperCase());
          } else if (m.key === "tank") {
            const comp = extractTankComponentType(el);
            const partType: "BASE" | "ROOF" | "WALL" | "MHCOVER" =
              comp === "Manhole Cover"
                ? "MHCOVER"
                : comp === "Cover Slab"
                ? "ROOF"
                : comp === "Wall"
                ? "WALL"
                : "BASE";
            const cap = extractTankCapacity(el);
            let seq = (partCounters[partType] || 0) + 1;
            let candidate = generateTankElementMark({
              orderNo: tankDestinationMode === "STOCK" ? "STOCK" : (elementWo || "ORD"),
              capacity: cap,
              component: partType,
              index: seq,
            });
            while (existingMarksSet.has(candidate.toUpperCase())) {
              seq += 1;
              candidate = generateTankElementMark({
                orderNo: tankDestinationMode === "STOCK" ? "STOCK" : (elementWo || "ORD"),
                capacity: cap,
                component: partType,
                index: seq,
              });
            }
            partCounters[partType] = seq;
            uniqueId = candidate;
            existingMarksSet.add(uniqueId.toUpperCase());
          } else {
            const basePrefix = el.mark.startsWith(finalProjectCode) ? el.mark : `${finalProjectCode}-${el.mark}`;
            if (count === 1 && !existingMarksSet.has(basePrefix.toUpperCase())) {
              uniqueId = basePrefix;
            } else {
              let seq = q;
              let candidate = `${basePrefix}-${String(seq).padStart(2, "0")}`;
              while (existingMarksSet.has(candidate.toUpperCase())) {
                seq += 1;
                candidate = `${basePrefix}-${String(seq).padStart(2, "0")}`;
              }
              uniqueId = candidate;
            }
            existingMarksSet.add(uniqueId.toUpperCase());
          }
          const unitVol = Number(el.volumeM3.toFixed(3));
          const unitSteel = Number(el.steelWeightKg.toFixed(2));
          const unitFormwork = Number(el.formworkM2.toFixed(2));
          const unitCost = el.ratePerUnit;
          const totalCost = el.ratePerUnit;
          const mouldDwgNo = `${uniqueId}_M`;
          const steelDwgNo = `${uniqueId}_S`;
          const grade = el.grade || "M40";

          // Canonical drawing sheet references for tank elements
          let canonicalMouldDwg = `${uniqueId}_M`;
          let canonicalSteelDwg = `${uniqueId}_S`;
          const upperMark = el.mark.toUpperCase();
          if (upperMark.includes("TK-MH") || el.category === "Manhole Cover") {
            canonicalMouldDwg = "SS-01(M)";
            canonicalSteelDwg = "SS-01(R)";
          } else if (upperMark.includes("PW01") || upperMark.includes("PW-01")) {
            canonicalMouldDwg = "PW-01(M)";
            canonicalSteelDwg = "PW-01(R)";
          } else if (upperMark.includes("PW03") || upperMark.includes("PW-03")) {
            canonicalMouldDwg = "PW-01(M)";
            canonicalSteelDwg = "PW-01(R)";
          } else if (upperMark.includes("PW02") || upperMark.includes("PW-02")) {
            canonicalMouldDwg = "PW-02(M)";
            canonicalSteelDwg = "PW-02(R)";
          } else if (upperMark.includes("PW04") || upperMark.includes("PW-04")) {
            canonicalMouldDwg = "PW-02(M)";
            canonicalSteelDwg = "PW-02(R)";
          } else if (upperMark.includes("BASE") || upperMark.includes("TK-BASE")) {
            canonicalMouldDwg = "SS-02(M)";
            canonicalSteelDwg = "SS-02(R)";
          } else if (upperMark.includes("SS02") || upperMark.includes("TK-SS02") || upperMark.includes("ROOF")) {
            canonicalMouldDwg = "SS-02(M)";
            canonicalSteelDwg = "SS-02(R)";
          } else if (upperMark.includes("BODY")) {
            canonicalMouldDwg = "Tank-Body(M)";
            canonicalSteelDwg = "Tank-Body(R)";
          }

          // Physical metrics
          const faceArea = Number(((el.length * el.height) / 1e6).toFixed(2));
          const weightTon = Number((unitVol * 2.4).toFixed(2));

          const lengthM = Number((el.length / 1000).toFixed(3));
          const widthM = Number((el.width / 1000).toFixed(3));
          const heightM = Number((el.height / 1000).toFixed(3));
          const thickM = Number((el.thickness / 1000).toFixed(3));

          // Structured Mould Drawings Data
          const mouldData = {
            info: {
              drawingNo: canonicalMouldDwg,
              sheetNo: canonicalMouldDwg,
              drawingDate: new Date().toISOString().split("T")[0],
              approvalStatus: "Approved",
              mixDesign: grade,
              revisionNo: "0",
              drawingStatus: "Final",
              name: el.name,
              length: el.length,
              width: el.width,
              height: el.height,
              thickness: el.thickness,
              dimensions: `${el.length}×${el.width}×${el.height}mm`,
              area: faceArea,
              surfaceArea: unitFormwork,
              volume: unitVol,
              weight: weightTon,
            },
            dims: {
              l: el.length,
              w: el.width,
              h: el.height,
              t: el.thickness,
              vol: unitVol,
              area: faceArea,
            },
            paramValues: {
              length: String(lengthM),
              width: String(widthM),
              thickness: String(thickM),
              inner_depth: String(heightM),
              inner_width: String(widthM),
              mould_area: String(unitFormwork),
              surface_area: String(unitFormwork),
              trowel_area: String(faceArea),
              waterproof_area: String(unitFormwork),
              paint_area: "0",
              void_volume: "0",
              area: String(faceArea),
              count: "1",
              volume: String(unitVol),
              weight: String(weightTon),
              overall_length: String(el.length),
              overall_height: String(el.height),
              overall_width: String(el.width),
            },
            matValues: {
              tank_mould: "1",
              lifting_loop_16_1_2: "4",
              fab_charge: String(Math.round(weightTon * 1000 * 0.05)),
              mould_area: String(unitFormwork),
              concrete_volume: String(unitVol),
            },
            // Estimated production cost from the Configurator rate analysis (per piece), kept with the element so the
            // Production Order financial view can compare it with the actual cost.
            configurator_estimate: (() => {
              const cb = getElementCostBreakdown(el, costRates);
              return {
                source: "Configurator rate analysis",
                date: new Date().toISOString().split("T")[0],
                grade,
                total: cb.rawUnitTotal,
                concreteRate: cb.concreteRate,
                steelRate: cb.steelRate,
                steelLabourPerKg: cb.steelKg > 0 ? Number((cb.steelLabourAmount / cb.steelKg).toFixed(2)) : 0,
                lines: cb.lines.map((l) => ({
                  id: l.id, component: l.component, category: l.category,
                  qty: l.qty, unit: l.unit, rate: l.rate, amount: l.amount,
                })),
              };
            })(),
            ...(m.key === "tank" ? {
              capacity: extractTankCapacity(el),
              order_no: elementWo,
              client_name: tankDestinationMode === "STOCK" ? "Free Stock" : tankClientName || "Customer Order",
              destination_mode: tankDestinationMode,
            } : elementWo ? {
              order_no: elementWo,
              client_name: matchedSalesOrder?.clientName || "Customer Order",
            } : {}),
          };

          // Structured Steel Drawings Data (derived from actual Configurator BBS / verified BOQ, strictly in MT)
          const tL = Number(inputs["length"]) || 0;
          const tW = Number(inputs["width"]) || 0;
          const tH = Number(inputs["height"]) || 0;
          const isMono10Boq =
            m.key === "tank" &&
            inputs["construction"] === "Monolithic" &&
            !el.customBBS &&
            ((inputs["capacityKL"] !== undefined && Math.abs(Number(inputs["capacityKL"]) - 10.5) <= 0.5) ||
              (Math.abs(tL - 3000) <= 150 && Math.abs(tW - 1800) <= 150 && Math.abs(tH - 2000) <= 150));

          const diaKgMap: Record<number, number> = {};
          if (isMono10Boq && el.id === "tk-body-mono" && unitSteel === VERIFIED_MONOLITHIC_10_5KL_BOQ.tankBody.totalSteelKg) {
            diaKgMap[8] = VERIFIED_MONOLITHIC_10_5KL_BOQ.tankBody.steelKgByDia[8];
            diaKgMap[10] = VERIFIED_MONOLITHIC_10_5KL_BOQ.tankBody.steelKgByDia[10];
            diaKgMap[12] = VERIFIED_MONOLITHIC_10_5KL_BOQ.tankBody.steelKgByDia[12];
          } else if (isMono10Boq && el.id === "tk-cover-mono" && unitSteel === VERIFIED_MONOLITHIC_10_5KL_BOQ.coverSlab.totalSteelKg) {
            diaKgMap[12] = VERIFIED_MONOLITHIC_10_5KL_BOQ.coverSlab.steelKgByDia[12];
            diaKgMap[16] = VERIFIED_MONOLITHIC_10_5KL_BOQ.coverSlab.steelKgByDia[16];
          } else {
            const sourceBars: Bar[] = Array.isArray(el.customBBS) && el.customBBS.length > 0
              ? el.customBBS
              : (r.bars || []).filter((b) => {
                  const bEl = String(b.element || "").toLowerCase();
                  if (el.id === "tk-body-mono") return bEl === "tank" || bEl === "body";
                  if (el.id === "tk-cover-mono") return bEl.includes("cover") || bEl === "ss-02";
                  if (el.id === "tk-base-01") return bEl.includes("base");
                  if (el.id === "tk-roof-01" || el.id === "tk-roof-ss02") return bEl === "ss-02" || bEl === "cover slab";
                  if (el.id.startsWith("tk-mh") || el.category === "Manhole Cover") return bEl === "ss-01";
                  const pwMatch = el.mark.toUpperCase().match(/PW-0[1-4]/);
                  if (pwMatch) return b.element.toUpperCase() === pwMatch[0];
                  return bEl.includes(String(el.category || "").toLowerCase()) || bEl.includes(String(el.subType || "").toLowerCase());
                });

            if (sourceBars.length > 0) {
              const rawByDia: Record<number, number> = {};
              let rawTotal = 0;
              sourceBars.forEach((b) => {
                const w = barWeight(b);
                if (w <= 0) return;
                const dKey = Math.abs(Number(b.dia) - 12.9) < 0.05 ? 12 : Math.round(Number(b.dia) || 12);
                rawByDia[dKey] = (rawByDia[dKey] || 0) + w;
                rawTotal += w;
              });
              const scale = rawTotal > 0 && unitSteel > 0 ? unitSteel / rawTotal : 1;
              Object.entries(rawByDia).forEach(([dStr, kg]) => {
                const scaledKg = Number((kg * scale).toFixed(2));
                if (scaledKg > 0) diaKgMap[Number(dStr)] = scaledKg;
              });
            }
          }

          const matValues: Record<string, string> = {};
          const diaKeys: Array<[number, string]> = [
            [6, "steel_06"], [8, "steel_08"], [10, "steel_10"], [12, "steel_12"],
            [16, "steel_16"], [20, "steel_20"], [25, "steel_25"], [32, "steel_32"],
          ];
          diaKeys.forEach(([d, key]) => {
            const kg = diaKgMap[d] || 0;
            if (kg > 0) {
              matValues[key] = String(Number((kg / 1000).toFixed(6))); // tonnes, to the gram
            }
          });
          if (Object.keys(matValues).length === 0 && unitSteel > 0) {
            matValues.steel_08 = String(Number(((unitSteel * 0.4) / 1000).toFixed(6)));
            matValues.steel_12 = String(Number(((unitSteel * 0.6) / 1000).toFixed(6)));
          }

          const breakdown: Record<string, number> = {
            d8: Number((diaKgMap[8] || 0).toFixed(2)),
            d10: Number((diaKgMap[10] || 0).toFixed(2)),
            d12: Number((diaKgMap[12] || 0).toFixed(2)),
            d16: Number((diaKgMap[16] || 0).toFixed(2)),
          };
          Object.entries(diaKgMap).forEach(([d, kg]) => {
            if (!["8", "10", "12", "16"].includes(d)) breakdown[`d${d}`] = Number(kg.toFixed(2));
          });

          const steelData = {
            info: {
              drawingNo: canonicalSteelDwg,
              sheetNo: canonicalSteelDwg,
              drawingDate: new Date().toISOString().split("T")[0],
              approvalStatus: "Approved",
              mixDesign: grade,
              revisionNo: "0",
              drawingStatus: "Final",
            },
            summary: el.rebarDetails ? `${el.rebarDetails} (${unitSteel} kg)` : `${unitSteel} kg Reinforcement`,
            rebar_spec: el.rebarDetails,
            totalWeightKg: unitSteel,
            totalWeight: unitSteel,
            total_steel: unitSteel,
            breakdown,
            matValues,
            custom_bbs: el.customBBS || null,
          };

          const elementRow = {
            id: presetCopy?.elementId || (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function" ? crypto.randomUUID() : `el-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`),
            project_code: finalProjectCode,
            wo: elementWo,
            mark: uniqueId,
            name: el.name,
            type: el.category,
            sub_type: el.subType,
            floor: "Ground Level",
            zone: m.key === "tank" ? "Water Tank Battery" : "Boundary Run",
            status: "Planned",
            concrete_grade: grade,
            grade: grade,
            length: el.length,
            width: el.width,
            height: el.height,
            thickness: el.thickness,
            volume: unitVol,
            steel: unitSteel,
            steel_weight: unitSteel,
            formwork_area: unitFormwork,
            unit_cost: unitCost,
            total_cost: totalCost,
            mould_dwg: canonicalMouldDwg,
            steel_dwg: canonicalSteelDwg,
            mould_data: mouldData,
            steel_data: steelData,
            quotation_no: m.key === "tank" && tankDestinationMode === "STOCK" ? null : quotationNo || null,
            tag_id: `TAG-${uniqueId}`,
            created_at: new Date().toISOString(),
          };
          rowsToInsert.push(elementRow);
        }
      });

      // 3. Insert into project_elements (Supabase with schema cache safety + LocalStorage)
      let elementsSaved = false;
      if (rowsToInsert.length > 0) try {
        const supabaseElementsPayload = rowsToInsert.map(r => ({
          id: r.id,
          project_code: r.project_code,
          wo: r.wo || null,
          mark: r.mark,
          type: r.type,
          sub_type: r.sub_type || r.name,
          element_group: r.element_group || r.group || r.type,
          floor: r.floor || "Ground Level",
          zone: r.zone || "Boundary Run",
          status: r.status || "Planned",
          mould_dwg: r.mould_dwg,
          steel_dwg: r.steel_dwg,
          mould_data: {
            ...(r.mould_data || {}),
            name: r.name,
            volume: r.volume,
            steel_weight: r.steel_weight,
            steel_kg: r.steel_weight, // kg
            concrete_grade: r.concrete_grade,
            length: r.length,
            width: r.width,
            height: r.height,
            thickness: r.thickness,
          },
          steel_data: r.steel_data || {},
          created_at: r.created_at || new Date().toISOString(),
        }));
        const { error: insError } = await (supabase as any).from("project_elements").insert(supabaseElementsPayload);
        if (insError) {
          console.warn("[ERP Sync] Supabase project_elements insert notice:", insError.message);
        } else {
          elementsSaved = true;
        }
      } catch (insErr: any) {
        console.warn("[ERP Sync] Supabase insert warning caught gracefully:", insErr);
      }

      // Link each tank piece to its production element (same ID), so production status updates it
      if (usesTankPlan) {
        const links = [...tankPlan.values()].flat().filter((c) => c.unitId).map((c) => ({ unit_id: c.unitId!, element_id: c.elementId }));
        if (links.length > 0) {
          if (!elementsSaved) {
            toast.warning("Production elements were not saved, so the tank pieces are not linked to production.");
          } else {
            try {
              await linkTankElements(links);
              queryClient.invalidateQueries({ queryKey: ["tank-units"] });
            } catch (e: any) {
              toast.warning(`Elements loaded, but tank pieces were not linked: ${e?.message || e}`);
            }
          }
        }
      }

      if (rowsToInsert.length > 0 && typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("precast:project_elements_updated", { detail: rowsToInsert }));
      }

      // 3.5. Save 3D Model Geometry for Status Tracker & 3D Interactive View
      if (rowsToInsert.length > 0) try {
        const taggedBoxes = (r.boxes || []).map((box, bIdx) => {
          const gLower = (box.group || "").toLowerCase();
          let matched = rowsToInsert.find(el => {
            const eName = (el.name || "").toLowerCase();
            const eType = (el.type || "").toLowerCase();
            const isPost = (gLower.includes("post") || gLower.includes("column")) && (eType.includes("column") || eName.includes("post") || eName.includes("column"));
            const isPanel = gLower.includes("panel") && (eType.includes("slab") || eName.includes("panel"));
            const isFooting = gLower.includes("footing") && (eType.includes("footing") || eName.includes("footing"));
            const isPlinth = gLower.includes("plinth") && (eType.includes("retaining") || eName.includes("plinth"));
            const isCoping = gLower.includes("coping") && (eType.includes("coping") || eName.includes("coping"));
            const isDrainTrough = (gLower.includes("u channel") || gLower.includes("trough") || gLower.includes("drain")) && (eType.includes("drain") || eName.includes("trough") || eName.includes("drain"));
            const isManholeCover = (gLower === "ss-01" || gLower.includes("manhole")) && (eType.includes("manhole") || eName.includes("manhole cover"));
            const isCover = !isManholeCover && gLower.includes("cover") && (eType.includes("cover") || eName.includes("cover"));
            const isTankShell = gLower.includes("shell") && eType.includes("shell");
            const isTankBase = gLower.includes("base") && eType.includes("base");
            const isTankRoof = gLower.includes("roof") && eType.includes("roof");

            const matchKind = isManholeCover || isPost || isPanel || isFooting || isPlinth || isCoping || isDrainTrough || isCover || isTankShell || isTankBase || isTankRoof || (gLower === eType || gLower === eName);
            if (!matchKind) return false;

            if (box.item !== undefined) {
              const itemNum = box.item + 1;
              const padded = String(itemNum).padStart(2, "0");
              return el.mark.endsWith(`-${padded}`) || el.mark.endsWith(`-${itemNum}`);
            }
            return true;
          });

          if (!matched && rowsToInsert.length > 0) {
            matched = rowsToInsert.find(el => {
              const eType = (el.type || "").toLowerCase();
              const eName = (el.name || "").toLowerCase();
              return eType.includes(gLower) || gLower.includes(eType) || eName.includes(gLower);
            }) || rowsToInsert[bIdx % rowsToInsert.length];
          }

          return {
            ...box,
            element_mark: matched?.mark || `${finalProjectCode}-${box.group}-${(box.item ?? bIdx) + 1}`,
            element_id: matched?.id,
            element_name: matched?.name || `${box.group} Unit ${(box.item ?? bIdx) + 1}`,
            element_type: matched?.type || box.group,
            dimensions: `${box.w}×${box.d}×${box.h}mm`,
          };
        });

        const model3dPayload = {
          project_code: finalProjectCode,
          project_name: finalProjectName,
          product_key: m.key,
          product_name: m.name,
          boxes: taggedBoxes,
          rods: r.rods || [],
          inputs: inputs,
          elements: rowsToInsert,
          created_at: new Date().toISOString(),
        };

        await saveProject3DLayout(model3dPayload);
      } catch (mErr) {
        console.warn("[ERP Sync] 3D Model database autosave notice:", mErr);
        toast.error((mErr as any)?.message || "Could not save the 3D model", { id: "save-3d-layout" });
      }

      // Invalidate queries across the entire ERP workspace
      try {
        refetchProjects();
        refetchSalesOrders();
        queryClient.invalidateQueries({ queryKey: ["project_master"] });
        queryClient.invalidateQueries({ queryKey: ["project_master_list_all"] });
        queryClient.invalidateQueries({ queryKey: ["erp-projects-for-configurator"] });
        queryClient.invalidateQueries({ queryKey: ["erp-sales-orders-for-configurator"] });
        queryClient.invalidateQueries({ queryKey: ["project_elements_tracker"] });
        queryClient.invalidateQueries({ queryKey: ["project_elements_planning_counts"] });
        queryClient.invalidateQueries({ queryKey: ["project_elements_list"] });
        queryClient.invalidateQueries({ queryKey: ["all_work_orders_project_master"] });
        queryClient.invalidateQueries({ queryKey: ["tanks-division-overview"] });
        if (typeof window !== "undefined") {
          window.dispatchEvent(new Event("storage"));
          window.dispatchEvent(new CustomEvent("precast:project_master_updated", { detail: projectPayload }));
        }
      } catch {}

      const soText = elementWo && elementWo !== "STOCK" ? ` (SO #${elementWo})` : "";
      toast.success(
        piecesFromStock > 0 && rowsToInsert.length === 0
          ? `All ${piecesFromStock} pieces given from yard stock${soText} — nothing to produce`
          : piecesFromStock > 0
            ? `${piecesFromStock} pieces given from yard stock; ${rowsToInsert.length} loaded for production into ${finalProjectCode}${soText}`
            : rowsToInsert.length === 0
              ? `Nothing to load${soText}: these tanks are already in production or supplied.`
              : `Loaded ${rowsToInsert.length} elements into ${finalProjectCode}${soText}`
      );

      setErpModalOpen(false);
    } catch (err: any) {
      console.error("[ERP Sync error]:", err);
      toast.error("Could not add elements to the project: " + (err?.message || "Check connection"));
    } finally {
      setIsSyncing(false);
    }
  };

  return (
    <div className="flex flex-col gap-2.5">
      {/* Action Bar with Search, Quotation Ref, Category Filter, Print Tags, and Load into ERP Button */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card p-2 shadow-2xs">
        <div className="flex flex-wrap items-center gap-1.5 min-w-0 flex-1">
          {/* Search Input */}
          <div className="relative min-w-[160px] flex-1 max-w-xs">
            <Search className="absolute left-2 top-2 size-3.5 text-muted-foreground" />
            <Input
              type="text"
              placeholder="Search by Mark, Element Name..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="h-7 pl-7.5 font-mono text-xs bg-background"
            />
          </div>

          {/* Quotation Number Control (MIX WITH ELEMENT NUMBERS) */}
          <div className="flex items-center gap-1.5 rounded-md border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 shadow-2xs shrink-0">
            <FileText className="size-3.5 text-amber-600 shrink-0" />
            <span className="text-[10px] font-bold text-amber-800 dark:text-amber-300 uppercase shrink-0">
              Quote Ref:
            </span>
            <Input
              type="text"
              placeholder="e.g. QUO/26-27/001"
              value={quotationNo}
              onChange={e => setQuotationNo(e.target.value)}
              className="h-6 w-32 font-mono text-[11px] font-extrabold uppercase bg-background border-amber-300 dark:border-amber-700/60 px-1.5 text-foreground"
              title="Quotation Number embedded into Element Marks and Physical Tags to prevent mix-ups among identical capacity tanks"
            />
            {salesQuotes.length > 0 && (
              <select
                value={quotationNo}
                onChange={e => setQuotationNo(e.target.value)}
                className="h-6 rounded border border-amber-300 dark:border-amber-700/60 bg-background px-1.5 font-mono text-[10.5px] font-semibold text-foreground cursor-pointer max-w-[220px]"
                title="Select existing Quote No & Client Name from CRM Sales Quotes"
              >
                <option value="">Select Quote Ref ▾</option>
                {salesQuotes.map((q: any) => {
                  const label = q.clientDisplay ? `${q.quote_no} — ${q.clientDisplay}` : q.quote_no;
                  return (
                    <option key={q.id} value={q.quote_no} title={label}>
                      {label}
                    </option>
                  );
                })}
              </select>
            )}
          </div>

          {/* Category Filter Pills */}
          <div className="flex items-center gap-1 overflow-x-auto pb-0.5 max-w-full text-xs">
            {categories.map(cat => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={cn(
                  "rounded px-2 py-0.5 text-[10.5px] font-semibold transition-colors cursor-pointer shrink-0",
                  categoryFilter === cat
                    ? "bg-primary text-primary-foreground shadow-2xs"
                    : "bg-muted text-muted-foreground hover:bg-muted/80 hover:text-foreground"
                )}
              >
                {cat === "all" ? "All Categories" : cat} (
                {cat === "all" ? elements.length : elements.filter(e => e.category === cat).length})
              </button>
            ))}
          </div>
        </div>

        {/* Right Actions: Export & Load to ERP */}
        <div className="flex items-center gap-1.5 shrink-0">
          <Button
            size="sm"
            variant="outline"
            onClick={exportToExcel}
            className="h-7 px-2 text-xs font-semibold gap-1.5 cursor-pointer"
          >
            <FileSpreadsheet className="size-3.5 text-emerald-600" /> Excel
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={exportToCsv}
            className="h-7 px-2 text-xs font-semibold gap-1.5 cursor-pointer"
          >
            <Download className="size-3.5" /> CSV
          </Button>
          {/* Free stock is only for production without a customer quotation */}
          {m.key === "tank" && !quotationNo && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setTankDestinationMode("STOCK");
                setSelectedSalesOrderKey("");
                setErpModalOpen(true);
              }}
              className="h-7 px-2.5 gap-1.5 font-bold text-xs border-emerald-600/50 text-emerald-700 hover:bg-emerald-500/10 cursor-pointer"
            >
              <PackageCheck className="size-3.5" /> Cast for Free Stock
            </Button>
          )}
          {quotationNo ? (
            <Button
              size="sm"
              variant="default"
              onClick={() => {
                if (m.key === "tank") setTankDestinationMode("ORDER");
                setErpModalOpen(true);
              }}
              className="h-7 px-2.5 gap-1.5 bg-primary font-bold text-xs text-primary-foreground hover:bg-primary/90 shadow-2xs cursor-pointer animate-in fade-in duration-200"
            >
              <Database className="size-3.5" /> Add Element to Project
            </Button>
          ) : m.key === "tank" ? null : (
            <div className="flex items-center gap-1 px-2 py-1 rounded bg-amber-500/10 border border-amber-500/30 text-[10.5px] font-bold text-amber-800 dark:text-amber-300">
              <span>Select Quote Ref to add elements to project</span>
            </div>
          )}
        </div>
      </div>

      {/* Quotation Uniqueness Banner */}
      {quotationNo ? (
        <div className="flex items-center justify-between gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <span className="flex size-2 rounded-full bg-amber-500 animate-pulse shrink-0" />
            <span className="font-semibold text-amber-950 dark:text-amber-100 text-[11px] truncate">
              Unique Element Numbers Mixed with Quotation: <strong className="font-mono underline">{quotationNo}</strong>
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="text-[10.5px] text-amber-800 dark:text-amber-300 font-mono hidden sm:inline">
              Prevents yard mix-ups across duplicate tank orders
            </span>
          </div>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-2 rounded-md border border-blue-500/30 bg-blue-500/5 px-3 py-1 text-xs">
          <span className="text-[11px] text-muted-foreground">
            💡 <strong>Factory Yard Tip:</strong> Enter or pick a <strong>Quotation Number</strong> above to mix it into each element mark for identical capacities.
          </span>
        </div>
      )}

      {/* Detailed Elements Table */}
      <div className="overflow-hidden rounded-lg border border-border bg-card shadow-2xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-muted/40 font-mono text-[9px] uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="px-2 py-1.5 w-8 text-center">
                  <input
                    type="checkbox"
                    checked={selectedIds.size === filteredElements.length && filteredElements.length > 0}
                    onChange={toggleSelectAll}
                    className="size-3 rounded accent-primary cursor-pointer"
                  />
                </th>
                <th className="px-2 py-1.5">Mark / ID</th>
                <th className="px-2 py-1.5">Category & Description</th>
                <th className="px-2 py-1.5">Dimensions (L × W × H × t)</th>
                <th className="px-2 py-1.5 text-center">Qty</th>
                <th className="px-2 py-1.5 text-center">Grade</th>
                <th className="px-2 py-1.5 text-right">Volume (m³)</th>
                <th className="px-2 py-1.5 text-right">BBS Steel (kg)</th>
                <th className="px-2 py-1.5">Reinforcement Summary</th>
                <th className="px-2 py-1.5 text-right">Rate / Unit</th>
                <th className="px-2 py-1.5 text-right pr-3">Total Cost</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60 font-mono text-[11px]">
              {filteredElements.length === 0 ? (
                <tr>
                  <td colSpan={11} className="py-6 text-center text-muted-foreground text-xs font-sans">
                    No precast elements match the active filter.
                  </td>
                </tr>
              ) : (
                filteredElements.map(el => {
                  const isSelected = selectedIds.has(el.id);
                  return (
                    <tr
                      key={el.id}
                      className={cn(
                        "transition-colors hover:bg-muted/30 cursor-pointer",
                        isSelected && "bg-primary/5"
                      )}
                      onClick={() => toggleSelectItem(el.id)}
                    >
                      <td className="px-2 py-1 text-center" onClick={e => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleSelectItem(el.id)}
                          className="size-3 rounded accent-primary cursor-pointer"
                        />
                      </td>
                      <td className="px-2 py-1 font-bold text-primary whitespace-nowrap">
                        {el.mark}
                      </td>
                      <td className="px-2 py-1">
                        <div className="font-semibold text-foreground font-sans text-xs">
                          {el.name}
                        </div>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          <span
                            className={cn(
                              "rounded px-1.5 py-0.2 font-mono text-[8.5px] font-bold",
                              el.category === "Tank Shell"
                                ? "bg-cyan-500/15 text-cyan-700 dark:text-cyan-300"
                                : el.category === "Tank Base"
                                ? "bg-indigo-500/15 text-indigo-700 dark:text-indigo-300"
                                : el.category === "Tank Roof"
                                ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                : el.category === "Manhole Cover"
                                ? "bg-violet-500/15 text-violet-700 dark:text-violet-300"
                                : el.category === "Drain Trough"
                                ? "bg-sky-500/15 text-sky-700 dark:text-sky-300"
                                : el.category === "Drain Cover"
                                ? "bg-slate-500/15 text-slate-700 dark:text-slate-300"
                                : el.category === "Column"
                                ? "bg-blue-500/15 text-blue-700 dark:text-blue-300"
                                : el.category === "Retaining Wall"
                                ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                                : el.category === "Footing"
                                ? "bg-purple-500/15 text-purple-700 dark:text-purple-300"
                                : el.category === "Column Coping"
                                ? "bg-teal-500/15 text-teal-700 dark:text-teal-300"
                                : "bg-muted text-muted-foreground"
                            )}
                          >
                            {el.category}
                          </span>
                          <span className="text-[10px] text-muted-foreground">· {el.subType}</span>
                        </div>
                      </td>
                      <td className="px-2 py-1 text-foreground whitespace-nowrap">
                        {el.length} × {el.width} × {el.height}
                        {el.thickness !== el.height && (
                          <span className="text-muted-foreground"> (t={el.thickness})</span>
                        )}{" "}
                        <span className="text-muted-foreground text-[10px]">mm</span>
                      </td>
                      <td className="px-2 py-1 text-center font-bold text-foreground">
                        {el.qty}
                      </td>
                      <td className="px-2 py-1 text-center">
                        <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-bold">
                          {el.grade}
                        </span>
                      </td>
                      <td className="px-2 py-1 text-right font-bold text-emerald-600 dark:text-emerald-400">
                        <div>{(el.volumeM3 * el.qty).toFixed(3)}</div>
                        {el.qty > 1 && (
                          <div className="text-[9px] font-normal text-muted-foreground">
                            {el.volumeM3.toFixed(3)} × {el.qty}
                          </div>
                        )}
                      </td>
                      <td className="px-2 py-1 text-right font-bold text-amber-600 dark:text-amber-400">
                        <div>{(el.steelWeightKg * el.qty).toFixed(2)}</div>
                        {el.qty > 1 && (
                          <div className="text-[9px] font-normal text-muted-foreground">
                            {el.steelWeightKg.toFixed(2)} × {el.qty}
                          </div>
                        )}
                      </td>
                      <td className="px-2 py-1 text-[10px] text-muted-foreground max-w-xs truncate font-sans" title={el.rebarDetails}>
                        {el.rebarDetails}
                      </td>
                      <td className="px-2 py-1 text-right" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => openCostBreakup(el.id)}
                          title="Click to see how this unit rate arrived (Grid View)"
                          className="inline-flex items-center justify-end gap-1 font-mono text-muted-foreground hover:text-primary underline decoration-dotted underline-offset-4 cursor-pointer transition-colors"
                        >
                          {money(el.ratePerUnit)}
                        </button>
                      </td>
                      <td className="px-2 py-1 text-right font-bold pr-3" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => openCostBreakup(el.id)}
                          title="Click to view detailed rate & amount breakup Grid"
                          className="inline-flex items-center justify-end gap-1 font-mono font-bold text-primary hover:bg-primary/10 px-1.5 py-0.5 rounded underline decoration-dotted underline-offset-4 cursor-pointer transition-colors"
                        >
                          <Calculator className="size-3 opacity-70" />
                          {money(el.totalCost)}
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            <tfoot className="border-t-2 border-border bg-muted/40 font-mono text-[11px] font-bold">
              <tr>
                <td colSpan={4} className="px-2 py-1.5 text-right font-sans">
                  Selected ({selectedIds.size} of {elements.length} items):
                </td>
                <td className="px-2 py-1.5 text-center text-foreground">{totalSelectedCount}</td>
                <td className="px-2 py-1.5"></td>
                <td className="px-2 py-1.5 text-right text-emerald-600 dark:text-emerald-400">
                  {totalSelectedVolume.toFixed(3)} m³
                </td>
                <td className="px-2 py-1.5 text-right text-amber-600 dark:text-amber-400">
                  {totalSelectedSteel.toFixed(2)} kg
                </td>
                <td className="px-2 py-1.5"></td>
                <td className="px-2 py-1.5 text-right text-muted-foreground">Total:</td>
                <td className="px-2 py-1.5 text-right pr-3">
                  <button
                    type="button"
                    onClick={() => openCostBreakup("SUMMARY")}
                    title="Click to view full amount breakup in Grid format"
                    className="inline-flex items-center justify-end gap-1 px-2 py-0.5 rounded bg-primary/10 hover:bg-primary/20 text-primary border border-primary/25 font-mono font-bold cursor-pointer transition-colors"
                  >
                    <Calculator className="size-3" />
                    {money(totalSelectedCost)}
                  </button>
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* Modal: Load into ERP Project Master */}
      {erpModalOpen && (
        <Dialog open={erpModalOpen} onOpenChange={setErpModalOpen}>
          <DialogContent className="w-[95vw] max-w-2xl sm:max-w-2xl p-4 flex flex-col gap-2.5 max-h-[95vh] overflow-y-auto overflow-x-hidden">
            <DialogHeader className="min-w-0">
              <DialogTitle className="flex items-center gap-2 text-sm font-bold">
                <Database className="size-4 text-primary shrink-0" />
                {m.key === "tank" && tankDestinationMode === "STOCK" ? "Cast for Free Stock" : "Add Elements to Project"}
              </DialogTitle>
            </DialogHeader>

            <div className="space-y-2.5 text-xs min-w-0 w-full">
              {/* Tank Division Destination Selection */}
              {m.key === "tank" ? (
                <div className="rounded-lg border-2 border-primary/30 bg-primary/5 p-3 space-y-2.5 min-w-0">
                  <div className="flex items-center justify-between gap-2 min-w-0">
                    <label className="text-xs font-bold text-foreground flex items-center gap-1.5 min-w-0">
                      <Warehouse className="size-4 text-primary shrink-0" />
                      Tank Production Destination
                    </label>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-primary/20 text-primary font-bold shrink-0">
                      {tankDestinationMode === "STOCK" ? FREE_STOCK_PROJECT_CODE : orderProjectCode}
                    </span>
                  </div>

                  {!quotationNo && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setTankDestinationMode("ORDER")}
                      className={`p-2.5 rounded-md border text-left cursor-pointer transition-all min-w-0 ${
                        tankDestinationMode === "ORDER"
                          ? "border-primary bg-primary/15 ring-1 ring-primary shadow-xs"
                          : "border-border/70 bg-card hover:bg-muted/40"
                      }`}
                    >
                      <div className="flex items-center gap-1.5 font-bold text-xs text-foreground">
                        <FileText className="size-3.5 text-primary shrink-0" />
                        <span>Customer Sales Order</span>
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setTankDestinationMode("STOCK");
                        setSelectedSalesOrderKey("");
                      }}
                      className={`p-2.5 rounded-md border text-left cursor-pointer transition-all min-w-0 ${
                        tankDestinationMode === "STOCK"
                          ? "border-emerald-500 bg-emerald-500/15 ring-1 ring-emerald-500 shadow-xs"
                          : "border-border/70 bg-card hover:bg-muted/40"
                      }`}
                    >
                      <div className="flex items-center gap-1.5 font-bold text-xs text-emerald-700 dark:text-emerald-400">
                        <PackageCheck className="size-3.5 text-emerald-600 shrink-0" />
                        <span>Free Stock</span>
                      </div>
                    </button>
                  </div>
                  )}

                  {tankDestinationMode === "ORDER" && (
                    <div className="space-y-2 pt-1.5 border-t border-primary/10 min-w-0">
                      <div className="min-w-0">
                        <span className="text-[10.5px] font-bold text-muted-foreground uppercase block mb-0.5">
                          Sales order
                        </span>
                        <select
                          value={selectedSalesOrderKey}
                          onChange={(e) => applySalesOrder(e.target.value)}
                          className="h-8 w-full min-w-0 rounded-md border border-input bg-background px-2.5 text-xs font-semibold text-foreground focus:ring-1 focus:ring-primary cursor-pointer"
                        >
                          <option value="">
                            {isLoadingSalesOrders ? "Loading Sales Orders..." : "Select the Sales Order…"}
                          </option>
                          {erpSalesOrders.map((o) => (
                            <option key={o.key} value={o.key}>
                              {o.woNumber} — {o.clientName || "Customer not set"}
                              {o.quotationNo ? ` · ${o.quotationNo}` : ""}
                            </option>
                          ))}
                          <option value="__MANUAL__">+ New / Manual Sales Order #</option>
                        </select>
                        {pickedSalesOrder && (
                          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md bg-background/70 border border-border px-2.5 py-1.5 text-[11px]">
                            <span>Customer: <strong className="text-foreground">{pickedSalesOrder.clientName || "—"}</strong></span>
                            <span>Project: <strong className="font-mono text-foreground">{pickedSalesOrder.projectCode}</strong> <span className="text-muted-foreground">{pickedSalesOrder.projectName !== pickedSalesOrder.projectCode ? pickedSalesOrder.projectName : ""}</span></span>
                            {(pickedSalesOrder.quotationNo || quotationNo) && (
                              <span>Quotation: <strong className="font-mono text-foreground">{pickedSalesOrder.quotationNo || quotationNo}</strong></span>
                            )}
                          </div>
                        )}
                      </div>

                      {/* The order's tanks of this size (hover a piece for its ID and state) */}
                      {configSizeLabel && (
                        <div className="rounded-md border border-border overflow-hidden">
                          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 bg-muted/40 border-b border-border">
                            <span className="font-bold text-[11px]">
                              Tanks on this order · <span className="font-mono">{configSizeLabel}</span>
                            </span>
                            <span className="flex items-center gap-1.5 text-[11px]">
                              Tanks to load now
                              <Input
                                type="number"
                                min={1}
                                value={tanksToLoad}
                                placeholder={String(orderTanks.open.length || 1)}
                                onChange={(e) => setTanksToLoad(e.target.value)}
                                className="h-6 w-16 text-xs font-mono font-bold"
                              />
                            </span>
                          </div>
                          {!orderNoForTanks ? (
                            <div className="px-3 py-2 text-[11px] text-muted-foreground">Select the sales order to see its tanks.</div>
                          ) : isLoadingOrderUnits ? (
                            <div className="px-3 py-2 text-[11px] text-muted-foreground">Reading the order's tanks…</div>
                          ) : (
                            <div className="px-3 py-2 space-y-1">
                              {orderTanks.tanks.map((t) => (
                                <div key={t.no} className="flex flex-wrap items-center gap-1">
                                  <span className="w-9 font-mono font-bold text-[11px]">{tankNoLabel(t.no)}</span>
                                  {t.units
                                    .slice()
                                    .sort((a, b) => tankSetPieces(configLitres).indexOf(a.item) - tankSetPieces(configLitres).indexOf(b.item) || (a.piece_no || 0) - (b.piece_no || 0))
                                    .map((u) => {
                                      const state =
                                        u.stage === "Dispatched" || u.stage === "Delivered"
                                          ? { label: u.stage, cls: "bg-slate-700 text-white border-slate-700" }
                                          : isCastedStage(u.stage)
                                            ? { label: u.previous_serial?.startsWith("STK-") ? `Casted (from stock ${u.previous_serial})` : "Casted", cls: "bg-emerald-600 text-white border-emerald-600" }
                                            : u.element_id
                                              ? { label: "In production", cls: "bg-sky-100 text-sky-800 border-sky-300" }
                                              : { label: "To load", cls: "bg-background text-muted-foreground border-border" };
                                      return (
                                        <span
                                          key={u.id}
                                          title={`${u.serial_no} · ${state.label}`}
                                          className={`px-1.5 py-0.5 rounded border font-mono text-[10px] ${state.cls}`}
                                        >
                                          {pieceSlotLabel(u.item, u.piece_no)}
                                        </span>
                                      );
                                    })}
                                </div>
                              ))}
                              {tanksToAdd > 0 && (
                                <div className="text-[11px] text-muted-foreground">
                                  New: {Array.from({ length: tanksToAdd }, (_, k) => tankNoLabel((orderTanks.tanks.at(-1)?.no || 0) + k + 1)).join(", ")} will be added to this order.
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      )}

                      {/* Free stock: tick the pieces to take from free stock; the rest is produced */}
                      {"reason" in tankStockMatch ? (
                        tankStockMatch.reason && (
                          <div className="rounded-md border border-border bg-muted/40 px-3 py-2 text-[11px] text-muted-foreground">
                            Free stock not usable: {tankStockMatch.reason}
                          </div>
                        )
                      ) : (
                        <div className="rounded-md border border-border overflow-hidden">
                          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 bg-muted/40 border-b border-border">
                            <span className="font-bold text-[11px]">Assign from free stock · <span className="font-mono">{stockSizeLabel}</span></span>
                            {!isLoadingFreeStock && (
                              <span className="text-[11px] text-muted-foreground">
                                {tankStockPlan.freeSets} complete tank{tankStockPlan.freeSets === 1 ? "" : "s"} in stock
                              </span>
                            )}
                          </div>
                          {isLoadingFreeStock ? (
                            <div className="px-3 py-2 text-[11px] text-muted-foreground">Checking free stock…</div>
                          ) : tankStockPlan.pieces.length === 0 ? (
                            <div className="px-3 py-2 text-[11px] text-muted-foreground">No tank pieces selected.</div>
                          ) : (() => {
                            const usable = tankStockPlan.pieces.filter((p) => (tankStockPlan.free[p] || 0) > 0);
                            const allOn = useFreeStock && usable.length > 0 && usable.every((p) => !stockSkip.has(p));
                            const someOn = useFreeStock && usable.some((p) => !stockSkip.has(p));
                            return (
                              <>
                                <table className="w-full text-[11px] border-collapse">
                                  <thead className="text-[10px] uppercase tracking-wider text-muted-foreground">
                                    <tr className="border-b border-border">
                                      <th className="pl-3 pr-1 py-1 w-7">
                                        <input
                                          type="checkbox"
                                          className="size-3.5 accent-emerald-600 cursor-pointer align-middle"
                                          checked={allOn}
                                          ref={(el) => {
                                            if (el) el.indeterminate = someOn && !allOn;
                                          }}
                                          disabled={usable.length === 0}
                                          onChange={() => {
                                            setUseFreeStock(true);
                                            setStockSkip(allOn ? new Set(usable) : new Set());
                                          }}
                                          title="Take every available piece from free stock"
                                        />
                                      </th>
                                      <th className="px-2 py-1 text-left font-semibold">Piece</th>
                                      <th className="px-2 py-1 text-right font-semibold">Needed</th>
                                      <th className="px-2 py-1 text-right font-semibold">In free stock</th>
                                      <th className="px-2 py-1 text-right font-semibold">From stock</th>
                                      <th className="px-3 py-1 text-right font-semibold">To produce</th>
                                    </tr>
                                  </thead>
                                  <tbody className="font-mono">
                                    {tankStockPlan.pieces.map((p) => {
                                      const need = tankStockPlan.need[p] || 0;
                                      const inStock = tankStockPlan.free[p] || 0;
                                      const take = tankStockPlan.take[p] || 0;
                                      const on = useFreeStock && !stockSkip.has(p) && inStock > 0;
                                      return (
                                        <tr key={p} className={`border-b border-border/60 last:border-0 ${on ? "bg-emerald-500/5" : ""}`}>
                                          <td className="pl-3 pr-1 py-1">
                                            <input
                                              type="checkbox"
                                              className="size-3.5 accent-emerald-600 cursor-pointer align-middle"
                                              checked={on}
                                              disabled={inStock === 0}
                                              onChange={(e) => {
                                                setUseFreeStock(true);
                                                setStockSkip((prev) => {
                                                  const next = new Set(prev);
                                                  if (e.target.checked) next.delete(p);
                                                  else next.add(p);
                                                  return next;
                                                });
                                              }}
                                              title={inStock === 0 ? "None in free stock" : "Take from free stock"}
                                            />
                                          </td>
                                          <td className="px-2 py-1 font-sans">{PIECE_SHORT[p]}</td>
                                          <td className="px-2 py-1 text-right">{need}</td>
                                          <td className={`px-2 py-1 text-right ${inStock ? "" : "text-muted-foreground"}`}>{inStock}</td>
                                          <td className={`px-2 py-1 text-right ${take > 0 ? "font-bold text-emerald-600" : "text-muted-foreground"}`}>{take}</td>
                                          <td className="px-3 py-1 text-right font-bold">{need - take}</td>
                                        </tr>
                                      );
                                    })}
                                  </tbody>
                                </table>
                                <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 border-t border-border bg-muted/30 text-[11px]">
                                  <span>
                                    <strong className="font-mono text-emerald-600">{tankStockPlan.fromStock}</strong> from free stock ·{" "}
                                    <strong className="font-mono">{tankStockPlan.toProduce}</strong> to produce
                                  </span>
                                  {tankStockPlan.fromStock > 0 && !tankOrderNo.trim() && (
                                    <span className="text-amber-600">Select the sales order to use stock</span>
                                  )}
                                </div>
                              </>
                            );
                          })()}
                        </div>
                      )}

                      {(selectedSalesOrderKey === "__MANUAL__" || (!isLoadingSalesOrders && erpSalesOrders.length === 0)) && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 min-w-0">
                        <div className="min-w-0">
                          <span className="text-[10.5px] font-bold text-muted-foreground uppercase block">
                            Sales Order / WO # *
                          </span>
                          <Input
                            value={tankOrderNo}
                            onChange={(e) => {
                              const nextVal = e.target.value;
                              setTankOrderNo(nextVal);
                              const matched = erpSalesOrders.find(
                                (o) => o.woNumber.toUpperCase() === nextVal.trim().toUpperCase()
                              );
                              setSelectedSalesOrderKey(matched ? matched.key : "__MANUAL__");
                            }}
                            placeholder="e.g. SO/26-27/00001"
                            className="h-8 text-xs font-mono font-bold mt-0.5 uppercase w-full"
                          />
                        </div>
                        <div className="min-w-0">
                          <span className="text-[10.5px] font-bold text-muted-foreground uppercase block">
                            Customer / Client Name
                          </span>
                          <Input
                            value={tankClientName}
                            onChange={(e) => setTankClientName(e.target.value)}
                            placeholder="e.g. Global Builders"
                            className="h-8 text-xs font-medium mt-0.5 w-full"
                          />
                        </div>
                      </div>
                      )}
                    </div>
                  )}

                  {tankDestinationMode === "STOCK" && (
                    <div className="space-y-2 pt-1.5 border-t border-primary/10 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[10.5px] font-bold text-muted-foreground uppercase">
                          {countExistingStock ? "Tanks wanted in free stock (total)" : "Tanks to cast for free stock"}
                        </span>
                        <Input
                          type="number"
                          min={1}
                          value={bufferTanks}
                          onChange={(e) => setBufferTanks(e.target.value)}
                          className="h-7 w-20 text-xs font-mono font-bold"
                        />
                        {(stockSizeLabel || configSizeLabel) && (
                          <span className="text-[11px] text-muted-foreground">
                            × <span className="font-mono font-bold text-foreground">{stockSizeLabel || configSizeLabel}</span>
                          </span>
                        )}
                        {stockSizeLabel && (
                          <label className="flex items-center gap-1.5 text-[11px] cursor-pointer ml-auto">
                            <input
                              type="checkbox"
                              checked={countExistingStock}
                              onChange={(e) => setCountExistingStock(e.target.checked)}
                              className="size-3.5"
                            />
                            Count stock already in the yard (cast only the shortfall)
                          </label>
                        )}
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        Loads into project <strong className="font-mono text-foreground">{FREE_STOCK_PROJECT_CODE}</strong> (Free Stock), no
                        quotation needed. Each piece gets a stock ID (e.g. STK-25KL-LW-0001); assign it to a sales order later from the
                        Tanks Division (Production &amp; Yard → select → Assign to sales order).
                      </div>

                      {"reason" in tankStockMatch ? (
                        <div className="rounded-md border border-border bg-muted/40 px-3 py-2 text-[11px] text-muted-foreground">
                          Stock not compared: {tankStockMatch.reason} All{" "}
                          <strong className="font-mono text-foreground">{bufferPlan.totalToProduce}</strong> pieces will be loaded for production.
                        </div>
                      ) : (
                        <div className="rounded-md border border-border overflow-hidden">
                          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 bg-muted/40 border-b border-border">
                            <span className="font-bold text-[11px]">
                              Buffer stock · <span className="font-mono">{stockSizeLabel}</span>
                              {!isLoadingFreeStock && (
                                <span className="font-normal text-muted-foreground">
                                  {" "}· {bufferPlan.tanksReadyNow} complete tank{bufferPlan.tanksReadyNow === 1 ? "" : "s"} casted,{" "}
                                  {bufferPlan.tanksInStock} incl. planned
                                </span>
                              )}
                            </span>
                            <button type="button" onClick={() => refetchFreeStock()} className="text-[10.5px] text-primary hover:underline">
                              Re-check
                            </button>
                          </div>
                          {isLoadingFreeStock ? (
                            <div className="px-3 py-2 text-[11px] text-muted-foreground">Checking stock…</div>
                          ) : bufferPlan.rows.length === 0 ? (
                            <div className="px-3 py-2 text-[11px] text-muted-foreground">No tank pieces selected.</div>
                          ) : (
                            <div className="overflow-x-auto">
                              <table className="w-full text-[11px] border-collapse">
                                <thead className="text-[10px] uppercase tracking-wider text-muted-foreground">
                                  <tr className="border-b border-border">
                                    <th className="px-3 py-1 text-left font-semibold">Piece</th>
                                    <th className="px-2 py-1 text-right font-semibold">Per tank</th>
                                    <th className="px-2 py-1 text-right font-semibold">Required</th>
                                    <th className="px-2 py-1 text-right font-semibold">Casted</th>
                                    <th className="px-2 py-1 text-right font-semibold">Planned</th>
                                    <th className="px-2 py-1 text-right font-semibold">In stock</th>
                                    <th className="px-3 py-1 text-right font-semibold">To production</th>
                                  </tr>
                                </thead>
                                <tbody className="font-mono">
                                  {bufferPlan.rows.map((row) => (
                                    <tr key={row.item} className="border-b border-border/60">
                                      <td className="px-3 py-1 font-sans">{PIECE_SHORT[row.item]}</td>
                                      <td className="px-2 py-1 text-right text-muted-foreground">{row.perTank}</td>
                                      <td className="px-2 py-1 text-right">{row.required}</td>
                                      <td className={`px-2 py-1 text-right ${row.ready ? "text-emerald-600 font-bold" : "text-muted-foreground"}`}>{row.ready}</td>
                                      <td className={`px-2 py-1 text-right ${row.planned ? "" : "text-muted-foreground"}`}>{row.planned}</td>
                                      <td className="px-2 py-1 text-right font-bold">{row.inStock}</td>
                                      <td className={`px-3 py-1 text-right font-bold ${row.toProduce ? "text-primary" : "text-muted-foreground"}`}>{row.toProduce}</td>
                                    </tr>
                                  ))}
                                </tbody>
                                <tfoot className="font-mono font-bold bg-muted/30">
                                  <tr>
                                    <td className="px-3 py-1 font-sans" colSpan={2}>Total pieces</td>
                                    <td className="px-2 py-1 text-right">{bufferPlan.totalRequired}</td>
                                    <td className="px-2 py-1" colSpan={2}></td>
                                    <td className="px-2 py-1 text-right">{bufferPlan.totalInStock}</td>
                                    <td className="px-3 py-1 text-right text-primary">{bufferPlan.totalToProduce}</td>
                                  </tr>
                                </tfoot>
                              </table>
                            </div>
                          )}
                          {!isLoadingFreeStock && bufferPlan.rows.length > 0 && (
                            <div className="px-3 py-1.5 border-t border-border text-[11px] text-muted-foreground">
                              {bufferPlan.totalToProduce === 0
                                ? `Stock already holds ${bufferTankCount} tank${bufferTankCount === 1 ? "" : "s"} — nothing to produce.`
                                : `Only the "To production" pieces are loaded; they are added to Tanks Division stock as Planned.`}
                              {bufferPlan.otherPieces > 0 && ` Includes ${bufferPlan.otherPieces} other piece(s) not held in stock.`}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                /* Target Project & Sales Order Selection */
                <div className="rounded-lg border border-primary/20 bg-primary/5 p-3 space-y-2.5 min-w-0">
                  <div className="min-w-0">
                    <label className="text-xs font-bold text-foreground block mb-1">
                      Target ERP Project
                    </label>
                    {isLoadingProjects ? (
                      <div className="text-xs text-muted-foreground py-1 font-mono">Loading projects…</div>
                    ) : (
                      <select
                        value={isCreatingNewProject ? "__NEW__" : targetProjectCode}
                        onChange={e => {
                          if (e.target.value === "__NEW__") {
                            setIsCreatingNewProject(true);
                            setTargetProjectCode("__NEW__");
                            const pfx = m.key === "tank" ? "WT" : m.key === "drain" ? "DR" : "PR";
                            setNewProjectCode(`${pfx}-${new Date().getFullYear().toString().slice(-2)}01`);
                            setNewProjectName(m.key === "tank" ? "Precast Water Tank Project" : m.key === "drain" ? "Precast Drainage Project" : "Precast Compound Wall Project");
                          } else {
                            setIsCreatingNewProject(false);
                            setTargetProjectCode(e.target.value);
                          }
                        }}
                        className="h-8.5 w-full min-w-0 rounded-md border border-input bg-background px-2.5 text-xs font-semibold text-foreground focus:ring-1 focus:ring-primary cursor-pointer"
                      >
                        <option value="">Select Project…</option>
                        {erpProjects.map((p: any) => (
                          <option key={p.id} value={p.project_code}>
                            {p.project_code} — {p.project_name} ({p.status})
                          </option>
                        ))}
                        <option value="__NEW__">＋ Create New Project</option>
                      </select>
                    )}
                  </div>

                  <div className="min-w-0">
                    <label className="text-[10.5px] font-bold text-muted-foreground uppercase block mb-0.5">
                      Sales Order (Project Master)
                    </label>
                    <select
                      value={selectedSalesOrderKey}
                      onChange={(e) => {
                        const val = e.target.value;
                        setSelectedSalesOrderKey(val);
                        const picked = erpSalesOrders.find((o) => o.key === val);
                        if (picked) {
                          if (picked.projectCode && erpProjects.some((p: any) => p.project_code.toUpperCase() === picked.projectCode.toUpperCase())) {
                            setIsCreatingNewProject(false);
                            setTargetProjectCode(picked.projectCode);
                          }
                          if (picked.quotationNo) {
                            setQuotationNo(picked.quotationNo);
                          }
                        }
                      }}
                      className="h-8 w-full min-w-0 rounded-md border border-input bg-background px-2.5 text-xs font-semibold text-foreground focus:ring-1 focus:ring-primary cursor-pointer"
                    >
                      <option value="">None (Project Level)</option>
                      {erpSalesOrders.map((o) => (
                        <option key={o.key} value={o.key}>
                          SO #{o.woNumber}{o.clientName ? ` — ${o.clientName}` : ""} ({o.projectCode})
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* New Project Inline Form */}
                  {isCreatingNewProject && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 border-t border-primary/10 min-w-0">
                      <div className="min-w-0">
                        <span className="text-[10.5px] font-bold text-muted-foreground uppercase block">New Project Code</span>
                        <Input
                          value={newProjectCode}
                          onChange={e => setNewProjectCode(e.target.value)}
                          placeholder="e.g. WT-2601"
                          className="h-8 text-xs font-mono font-bold mt-0.5 w-full"
                        />
                      </div>
                      <div className="min-w-0">
                        <span className="text-[10.5px] font-bold text-muted-foreground uppercase block">New Project Name</span>
                        <Input
                          value={newProjectName}
                          onChange={e => setNewProjectName(e.target.value)}
                          placeholder="e.g. 45KL Water Tank Project"
                          className="h-8 text-xs font-medium mt-0.5 w-full"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Quotation Number (tanks: already chosen in the schedule, or not needed for free stock) */}
              {!(m.key === "tank" && (tankDestinationMode === "STOCK" || !!quotationNo.trim())) && (
              <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-2.5 space-y-1.5 min-w-0">
                <label className="text-xs font-bold text-foreground flex items-center gap-1.5">
                  <FileText className="size-3.5 text-amber-600 shrink-0" />
                  Quotation Number
                </label>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 min-w-0">
                  <Input
                    value={quotationNo}
                    onChange={e => setQuotationNo(e.target.value)}
                    placeholder="e.g. QUO/26-27/001"
                    className="h-8 font-mono text-xs font-bold uppercase bg-background flex-1 min-w-0 text-foreground"
                  />
                  {salesQuotes.length > 0 && (
                    <select
                      value={quotationNo}
                      onChange={e => setQuotationNo(e.target.value)}
                      className="h-8 rounded border border-input bg-background px-2 font-mono text-xs font-semibold cursor-pointer sm:w-44 shrink-0"
                    >
                      <option value="">Select quote…</option>
                      {salesQuotes.map((q: any) => (
                        <option key={q.id} value={q.quote_no}>
                          {q.quote_no}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              </div>

              )}

              {/* Selected elements: one summary line, list on demand */}
              <div className="rounded-lg border border-border bg-muted/20 min-w-0">
                <button
                  type="button"
                  onClick={() => setShowErpMarks((v) => !v)}
                  className="w-full flex flex-wrap items-center justify-between gap-2 px-2.5 py-2 text-left cursor-pointer hover:bg-muted/40"
                >
                  <span className="text-xs font-bold text-foreground flex items-center gap-1.5">
                    {showErpMarks ? <ChevronDown className="size-3.5" /> : <ChevronRight className="size-3.5" />}
                    {selectedIds.size} element{selectedIds.size === 1 ? "" : "s"} · {totalSelectedCount} units
                  </span>
                  <span className="font-mono text-[11px] text-muted-foreground">
                    <span className="text-emerald-600 font-bold">{totalSelectedVolume.toFixed(2)} m³</span> ·{" "}
                    <span className="text-amber-600 font-bold">{totalSelectedSteel} kg</span> steel
                  </span>
                </button>
                {showErpMarks && (
                <div className="space-y-1 font-mono text-[10.5px] min-w-0 px-2.5 pb-2 border-t border-border/60">
                  {(() => {
                    return elements
                      .filter(e => selectedIds.has(e.id))
                      .map((el, i) => {
                        // Tanks: the real piece IDs are listed under "Tanks on this order"; here just the element
                        const prefix = isCreatingNewProject ? (newProjectCode.trim() || "PR") : (targetProjectCode || "PR");
                        const sampleId = m.key === "tank" ? el.mark : `${prefix}-${el.mark}-01`;
                        return (
                          <div key={i} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 py-1 border-b border-border/40 last:border-b-0 min-w-0">
                            <span className="font-bold text-primary whitespace-nowrap">{sampleId}</span>
                            <span className="text-muted-foreground min-w-0 break-words">{el.name}</span>
                            <span className="font-bold text-foreground whitespace-nowrap text-right">{(el.volumeM3 / (el.qty || 1)).toFixed(2)} m³</span>
                          </div>
                        );
                      });
                  })()}
                </div>
                )}
              </div>
            </div>

            <DialogFooter className="gap-2 pt-1 sm:justify-end">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setErpModalOpen(false)}
                disabled={isSyncing}
                className="h-8 text-xs px-3 cursor-pointer"
              >
                Cancel
              </Button>
              <Button
                variant="default"
                size="sm"
                onClick={handleLoadIntoErpProject}
                disabled={
                  isSyncing ||
                  (m.key === "tank"
                    ? tankDestinationMode === "ORDER" && !tankOrderNo.trim() && !quotationNo.trim()
                    : (!isCreatingNewProject ? !targetProjectCode : (!newProjectCode.trim() || !newProjectName.trim())))
                }
                className="h-8 text-xs px-3.5 gap-1.5 font-bold cursor-pointer bg-primary text-primary-foreground hover:bg-primary/90"
              >
                {isSyncing ? (
                  <>
                    <RefreshCw className="size-3.5 animate-spin" /> Loading…
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="size-3.5" />{" "}
                    {m.key === "tank" && tankDestinationMode === "STOCK"
                      ? bufferPlan.totalToProduce > 0
                        ? `Load ${bufferPlan.totalToProduce} pieces for production`
                        : "Stock already full — nothing to produce"
                      : stockWillBeUsed(tankStockPlan)
                      ? tankStockPlan.toProduce > 0
                        ? `Give ${tankStockPlan.fromStock} from stock & load ${tankStockPlan.toProduce} for production`
                        : `Give all ${tankStockPlan.fromStock} pieces from stock`
                      : "Confirm & Add to Project"}
                  </>
                )}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* Physical Precast Element Tags Print Modal */}
      {tagPrintModalOpen && (
        <Dialog open={tagPrintModalOpen} onOpenChange={setTagPrintModalOpen}>
          <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto p-4">
            <style>{`
              @media print {
                body * {
                  visibility: hidden !important;
                }
                #printable-tags-container, #printable-tags-container * {
                  visibility: visible !important;
                }
                #printable-tags-container {
                  position: absolute !important;
                  left: 0 !important;
                  top: 0 !important;
                  width: 100% !important;
                  margin: 0 !important;
                  padding: 8mm !important;
                  background: white !important;
                  color: black !important;
                  display: grid !important;
                  grid-template-columns: repeat(2, 1fr) !important;
                  gap: 12mm !important;
                }
                .no-print {
                  display: none !important;
                }
              }
            `}</style>
            <DialogHeader className="no-print">
              <div className="flex items-center justify-between">
                <DialogTitle className="flex items-center gap-2 text-base font-bold text-foreground">
                  <Printer className="size-4 text-amber-600" />
                  Precast Physical Tie-On Element Tags
                </DialogTitle>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="default"
                    onClick={() => window.print()}
                    className="h-7.5 px-3 gap-1.5 bg-amber-600 text-white hover:bg-amber-700 font-bold text-xs cursor-pointer shadow-sm"
                  >
                    <Printer className="size-3.5" /> Print All {printElements.length} Tags Now
                  </Button>
                </div>
              </div>
              <DialogDescription className="text-xs">
                Physical tags for factory casting yard. Each tag incorporates the unique Quotation Reference{" "}
                <strong className="text-foreground">({quotationNo || "QUO-NOT-SET"})</strong> to eliminate confusion when casting multiple identical tanks in the factory.
              </DialogDescription>
            </DialogHeader>

            {/* Print Selection Toolbar */}
            <div className="flex items-center justify-between border-b border-border pb-2 text-xs no-print">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-muted-foreground text-xs">
                  {tagPrintSelectedId ? "Single Element Tag" : `Showing ${printElements.length} of ${elements.length} Tags`}
                </span>
                {tagPrintSelectedId && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setTagPrintSelectedId(null)}
                    className="h-6 px-2 text-[11px] text-primary underline"
                  >
                    ← Show All Elements
                  </Button>
                )}
              </div>
              <div className="flex items-center gap-1.5 text-[11px] font-mono text-muted-foreground">
                <span>Quotation Prefix:</span>
                <span className="font-bold text-amber-600 bg-amber-500/10 px-1.5 py-0.5 rounded">
                  {quotationNo || "No Quote Set"}
                </span>
              </div>
            </div>

            {/* Printable Tags Container */}
            <div id="printable-tags-container" className="grid grid-cols-1 md:grid-cols-2 gap-4 py-2">
              {printElements.flatMap(el =>
                Array.from({ length: Math.max(1, el.qty) }, (_, unitIdx) => ({ el, unitIdx })),
              ).map(({ el, unitIdx }) => {
                const currentCode = isCreatingNewProject ? (newProjectCode.trim() || "PR") : (targetProjectCode || "PR-GENERAL");
                const currentName = isCreatingNewProject ? (newProjectName.trim() || "Precast Project") : (erpProjects.find(p => p.project_code === targetProjectCode)?.project_name || project?.project_name || "Precast Project");
                const baseTagMark = el.mark.startsWith(currentCode) ? el.mark : `${currentCode}-${el.mark}`;
                const fullElementId = el.qty > 1 ? `${baseTagMark}-${String(unitIdx + 1).padStart(2, "0")}` : baseTagMark;

                return (
                  <div
                    key={`${el.id}-${unitIdx}`}
                    className="relative rounded-lg border-2 border-dashed border-border bg-card p-4 shadow-2xs break-inside-avoid print:border-black print:text-black print:bg-white text-xs space-y-2.5"
                  >
                    {/* Wire Tie Punch Hole Indicator */}
                    <div className="flex flex-col items-center">
                      <div className="size-4 rounded-full border-2 border-dashed border-amber-600 dark:border-amber-400 flex items-center justify-center">
                        <span className="size-1.5 rounded-full bg-amber-600 dark:bg-amber-400" />
                      </div>
                      <span className="text-[8px] font-mono text-muted-foreground uppercase mt-0.5 font-bold">
                        ⊙ Tie Wire Hole (Punch Here)
                      </span>
                    </div>

                    {/* Yard Header */}
                    <div className="flex items-start justify-between border-b border-border pb-1.5 print:border-black">
                      <div>
                        <div className="text-[9px] font-mono tracking-widest font-black uppercase text-primary print:text-black">
                          PRECAST FLOWFORGE · YARD ID TAG
                        </div>
                        <div className="text-xs font-bold text-foreground">
                          {currentCode} — {currentName}
                        </div>
                      </div>
                      <span className="rounded bg-amber-500/15 border border-amber-500/30 px-2 py-0.5 text-[9.5px] font-mono font-bold uppercase text-amber-700 dark:text-amber-300 print:border-black print:text-black">
                        {el.category}
                      </span>
                    </div>

                    {/* Quotation Number Banner - Highly Prominent */}
                    <div className="rounded bg-amber-100 dark:bg-amber-950/60 border border-amber-400 dark:border-amber-700 p-2 text-center print:bg-amber-100 print:border-black">
                      <div className="text-[9px] font-mono font-extrabold uppercase text-amber-900 dark:text-amber-200 tracking-wider">
                        ★ CLIENT QUOTATION REFERENCE ★
                      </div>
                      <div className="text-sm font-mono font-black text-amber-950 dark:text-amber-100 tracking-wider mt-0.5">
                        {quotationNo || "QUO-NOT-ASSIGNED"}
                      </div>
                    </div>

                    {/* Unique Element Identifier */}
                    <div className="rounded bg-muted/40 p-2 border border-border/80 print:bg-gray-100 print:border-black">
                      <div className="text-[8.5px] font-mono text-muted-foreground uppercase font-bold">
                        Unique Element Mark / Tag ID
                      </div>
                      <div className="text-sm font-mono font-black text-primary print:text-black">
                        {fullElementId}
                      </div>
                      <div className="text-xs font-bold text-foreground mt-1">
                        {el.name}
                      </div>
                      <div className="text-[10px] text-muted-foreground font-mono mt-0.5">
                        SubType: {el.subType} · Piece {unitIdx + 1} of {el.qty}
                      </div>
                    </div>

                    {/* Technical Specifications */}
                    <div className="grid grid-cols-2 gap-2 text-[10.5px] font-mono">
                      <div className="rounded border border-border/60 p-1.5 bg-background print:border-black">
                        <span className="text-[8.5px] text-muted-foreground uppercase block font-bold">Dimensions</span>
                        <span className="font-bold text-foreground">{el.length} × {el.width} × {el.height} mm</span>
                        {el.thickness !== el.height && (
                          <span className="text-muted-foreground block text-[9.5px]">Thick: {el.thickness} mm</span>
                        )}
                      </div>
                      <div className="rounded border border-border/60 p-1.5 bg-background print:border-black">
                        <span className="text-[8.5px] text-muted-foreground uppercase block font-bold">Concrete Grade</span>
                        <span className="font-bold text-foreground">{el.grade}</span>
                        <span className="text-muted-foreground block text-[9.5px]">
                          {el.volumeM3.toFixed(3)} m³ · {(el.volumeM3 * 2.4).toFixed(2)} t
                        </span>
                      </div>
                    </div>

                    {/* Reinforcement Spec */}
                    <div className="rounded border border-border/60 p-1.5 bg-background text-[10px] font-mono print:border-black">
                      <div className="flex items-center justify-between">
                        <span className="text-[8.5px] text-muted-foreground uppercase font-bold">Reinforcement Weight</span>
                        <span className="font-bold text-primary print:text-black">
                          {el.steelWeightKg.toFixed(2)} kg Steel
                        </span>
                      </div>
                      <div className="text-[9.5px] text-muted-foreground truncate mt-0.5" title={el.rebarDetails}>
                        {el.rebarDetails}
                      </div>
                    </div>

                    {/* Casting & Quality Control Log Fields */}
                    <div className="border-t border-border pt-2 grid grid-cols-3 gap-2 text-[9px] font-mono print:border-black">
                      <div>
                        <span className="text-muted-foreground block font-bold">Casting Date:</span>
                        <span className="text-foreground underline decoration-dotted">____/____/2026</span>
                      </div>
                      <div>
                        <span className="text-muted-foreground block font-bold">Casting Line:</span>
                        <span className="text-foreground underline decoration-dotted">
                          {m.key === "tank" ? "Bay 2 (Tank)" : "Bay 1 (Wall)"}
                        </span>
                      </div>
                      <div>
                        <span className="text-muted-foreground block font-bold">QC Status:</span>
                        <span className="text-foreground font-bold">[ ] PASS  [ ] HOLD</span>
                      </div>
                    </div>

                    {/* Barcode & Drawings Footer */}
                    <div className="border-t border-dashed border-border pt-1.5 flex items-center justify-between text-[9px] font-mono print:border-black">
                      <span className="text-muted-foreground">
                        Dwg: {el.mark}_M / {el.mark}_S
                      </span>
                      <span className="rounded bg-muted px-2 py-0.5 font-bold tracking-widest print:bg-gray-200">
                        *{el.mark}*
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>

            <DialogFooter className="no-print pt-2">
              <Button variant="outline" size="sm" onClick={() => setTagPrintModalOpen(false)}>
                Close
              </Button>
              <Button
                size="sm"
                onClick={() => window.print()}
                className="gap-1.5 bg-amber-600 text-white hover:bg-amber-700 font-bold"
              >
                <Printer className="size-3.5" /> Print All {printElements.length} Tags
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* Modal: Deep Rate & Amount Breakup Grid (Shared with Rate Analysis tab) */}
      {costBreakupTarget && (
        <Dialog open={!!costBreakupTarget} onOpenChange={(open) => { if (!open) setCostBreakupTarget(null); }}>
          <DialogContent className="w-[96vw] max-w-7xl sm:max-w-7xl max-h-[92vh] overflow-y-auto overflow-x-hidden p-4 sm:p-5 flex flex-col gap-3">
            <DialogHeader className="min-w-0 pr-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <DialogTitle className="flex items-center gap-2 text-sm sm:text-base font-bold">
                  <Calculator className="size-4 text-primary shrink-0" />
                  {activeBreakupElement
                    ? `Rate & Cost Derivation Grid — ${activeBreakupElement.mark}`
                    : `Total Cost Breakup Grid — ${breakupSummaryElements.length} Selected Element${breakupSummaryElements.length === 1 ? "" : "s"}`}
                </DialogTitle>
                {onOpenCostRateTable && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setCostBreakupTarget(null);
                      onOpenCostRateTable();
                    }}
                    className="h-7 px-2.5 text-[11px] font-semibold gap-1.5 border-primary/35 text-primary hover:bg-primary/10"
                  >
                    <Sliders className="size-3.5" /> Open Cost Rate Table
                  </Button>
                )}
              </div>
              <DialogDescription className="sr-only">
                {activeBreakupElement ? activeBreakupElement.name : "Total Cost Breakup Grid"}
              </DialogDescription>
            </DialogHeader>

            <ElementCostBreakupContent
              elements={elements}
              breakupSummaryElements={breakupSummaryElements}
              consolidatedNineHeadRows={consolidatedNineHeadRows}
              consolidatedSteelDiaRows={consolidatedSteelDiaRows}
              breakupSummaryTotals={breakupSummaryTotals}
              activeBreakupElement={activeBreakupElement}
              target={costBreakupTarget}
              onSelectTarget={openCostBreakup}
              viewTab={breakupViewTab}
              onChangeViewTab={setBreakupViewTab}
              costRates={costRates}
            />

            <DialogFooter className="pt-1 flex flex-wrap items-center justify-end gap-2 sm:justify-end">
              <div className="flex flex-wrap items-center gap-2">
                {onOpenCostRateTable && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setCostBreakupTarget(null);
                      onOpenCostRateTable();
                    }}
                    className="h-8 gap-1.5 text-xs font-semibold border-primary/35 text-primary hover:bg-primary/10"
                  >
                    <Sliders className="size-3.5" /> Edit Rates in Cost Rate Table
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="outline"
                  onClick={exportCostBreakupToExcel}
                  className="h-8 gap-1.5 text-xs font-semibold"
                >
                  <FileSpreadsheet className="size-3.5 text-emerald-600" /> Export Breakup Excel
                </Button>
                <Button size="sm" onClick={() => setCostBreakupTarget(null)} className="h-8 text-xs font-semibold">
                  Close
                </Button>
              </div>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
