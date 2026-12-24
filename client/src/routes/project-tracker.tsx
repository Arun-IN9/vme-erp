import { createFileRoute } from "@tanstack/react-router";
import { getElementDesignSteel } from "@/lib/steel-units";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Tooltip as UiTooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { useState, useEffect, useMemo } from "react";
import { Info, Plus, Trash2, Edit2, Check, X, RefreshCw, Upload, Download, Copy, Eye, Lock, Unlock, ArrowRight, TrendingUp, TrendingDown, LayoutList, History, Layers, Calculator, Save, Sparkles, Settings, Sliders, Calendar, Truck, AlertCircle, Receipt, DollarSign, Activity, CheckCircle2, Clock, ArrowUpRight, Percent, PieChart, Package, Box, ShieldCheck, BarChart3, Building2, Wallet, Coins } from "lucide-react";
import { toast } from "sonner";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, LineChart, Line } from "recharts";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { reportLoadError } from "@/lib/db-errors";
import { sanitizeElementSteelMatValues } from "@/lib/inventory-service";
import { fetchDynamicRates, DEFAULT_RATES, calculateElementCost, getRatesAsOf } from "@/utils/costingCalculator";
import { parseElementTypeFromMark, getCanonicalElementCategory, isElementMatchToCategory, matchElementToBOQName } from "@/lib/revit-sync";
import { detectSalesOrderDivision, parseOrderRemarksMeta } from "@/lib/division-routing";
import { PostProductionExpense, PostProductionCategory, POST_PRODUCTION_CATEGORIES, fetchPostProductionExpenses, savePostProductionExpenses, validateExpense, createDefaultExpenses } from "@/lib/post-production-expenses";

const EMPTY_ARRAY: any[] = [];

export const Route = createFileRoute("/project-tracker")({
  head: () => ({ meta: [{ title: "Profit and Loss Summary · Precast ERP" }] }),
  component: ProjectTrackerPage,
});

// Interfaces for Tender BOQ Line
interface BOQLine {
  id: string;
  name: string;
  unit: string;
  qty: number;
  billingRate: number;
  netAmount: number;
  materialCost: number;
  steelCost?: number;
  strandsCost?: number;
  consumableCost: number;
  labourCost: number;
  machineryCost?: number;
  actualQtyOverride?: number; // for manual logistics / erection / misc overrides
  actualMaterialCostOverride?: number;
  actualConsumableCostOverride?: number;
  actualLabourCostOverride?: number;
}

interface RawMaterialMixRow {
  id: string;
  name: string;
  rate: number;
  grades: Record<string, number>;
}

export interface MixDesignRateOverride {
  concreteRate?: number;
  steelRate?: number;
  strandsRate?: number;
  labourRate?: number;
}

export interface MaterialRateRevision {
  id: string;
  effectiveDate: string; // YYYY-MM-DD
  revisionName: string;
  concreteRate: number; // ₹/m³ default
  concrete_revised?: number;
  steelRate: number; // ₹/Tn global PO rate
  steelRatePerTn?: number;
  steel_revised?: number;
  strandsRate: number; // ₹/Tn global PO rate
  strandsRatePerTn?: number;
  strands_revised?: number;
  labourRate: number; // ₹/m³ global PO rate
  labourRatePerCum?: number;
  mixDesignConcreteRates?: Record<string, number>; // Concrete rates per Mix Design Grade (e.g. M30, M40, M50)
  rawMaterialRates?: ProjectRawMaterialRate[];
  designMixProportions?: ProjectDesignMixProportion[];
}

export interface ProjectRawMaterialRate {
  id: string;
  item: string;
  unit: string;
  rate: number;
}

export interface ProjectDesignMixProportion {
  id: string;
  item: string;
  unit: string;
  grades: Record<string, number>;
}

const DEFAULT_MIX_GRADES = ["M30", "M40", "M50", "M50-HCS", "M60", "M80"];

const DEFAULT_MIX_DESIGN_ROWS: RawMaterialMixRow[] = [
  { id: "mix-1", name: "12.5mm Aggregate", rate: 1250, grades: { M30: 500, M40: 600, M50: 700, "M50-HCS": 1200, M60: 1400, M80: 0 } },
  { id: "mix-2", name: "20mm Aggregate", rate: 1250, grades: { M30: 700, M40: 700, M50: 700, "M50-HCS": 0, M60: 0, M80: 0 } },
  { id: "mix-3", name: "Admixture", rate: 130, grades: { M30: 300, M40: 200, M50: 400, "M50-HCS": 400, M60: 400, M80: 0 } },
  { id: "mix-4", name: "Cement", rate: 5350, grades: { M30: 1900, M40: 1900, M50: 1700, "M50-HCS": 2200, M60: 2500, M80: 0 } },
  { id: "mix-5", name: "Flyash", rate: 1000, grades: { M30: 0, M40: 300, M50: 300, "M50-HCS": 300, M60: 200, M80: 0 } },
  { id: "mix-6", name: "Metal Sand", rate: 1100, grades: { M30: 900, M40: 1000, M50: 1000, "M50-HCS": 1100, M60: 1000, M80: 0 } },
];

export const DEFAULT_PROJECT_RAW_MATERIAL_RATES: ProjectRawMaterialRate[] = [
  { id: "rm-1", item: "Cement", unit: "Tn", rate: 6800.00 },
  { id: "rm-2", item: "Steel", unit: "Tn", rate: 55000.00 },
  { id: "rm-3", item: "Strands", unit: "Tn", rate: 70000.00 },
  { id: "rm-4", item: "12.5mm Aggregate", unit: "Tn", rate: 950.00 },
  { id: "rm-5", item: "20mm Aggregate", unit: "Tn", rate: 950.00 },
  { id: "rm-6", item: "Admixture", unit: "Ltrs", rate: 30.00 },
  { id: "rm-7", item: "Flyash", unit: "Tn", rate: 2200.00 },
  { id: "rm-8", item: "Metal Sand", unit: "Tn", rate: 950.00 },
  { id: "rm-9", item: "RCC Labour", unit: "M3", rate: 2500.00 },
  { id: "rm-10", item: "HCS Labour", unit: "M3", rate: 1500.00 },
  { id: "rm-11", item: "Consumables", unit: "M3", rate: 500.00 },
  { id: "rm-12", item: "RCC Machinaries", unit: "M3", rate: 750.00 },
  { id: "rm-13", item: "HCS Machinaries", unit: "M3", rate: 1500.00 },
];

export const DEFAULT_PROJECT_DESIGN_MIX_PROPORTIONS: ProjectDesignMixProportion[] = [
  { id: "dm-1", item: "12.5mm Aggregate", unit: "Tn", grades: { M30: 0.45, M35: 0.45, M40: 0.45, M50: 0.48, "M50-HCS": 0.85, M60: 0.85, M80: 0.85 } },
  { id: "dm-2", item: "20mm Aggregate", unit: "Tn", grades: { M30: 0.55, M35: 0.55, M40: 0.55, M50: 0.52, "M50-HCS": 0, M60: 0, M80: 0 } },
  { id: "dm-3", item: "Admixture", unit: "Ltrs", grades: { M30: 2.00, M35: 2.25, M40: 2.50, M50: 3.00, "M50-HCS": 3.50, M60: 4.00, M80: 5.00 } },
  { id: "dm-4", item: "Cement", unit: "Tn", grades: { M30: 0.35, M35: 0.365, M40: 0.38, M50: 0.40, "M50-HCS": 0.42, M60: 0.45, M80: 0.50 } },
  { id: "dm-5", item: "Flyash", unit: "Tn", grades: { M30: 0.05, M35: 0.065, M40: 0.08, M50: 0.10, "M50-HCS": 0.10, M60: 0.10, M80: 0.10 } },
  { id: "dm-6", item: "Metal Sand", unit: "Tn", grades: { M30: 0.80, M35: 0.81, M40: 0.82, M50: 0.82, "M50-HCS": 0.85, M60: 0.85, M80: 0.85 } },
];

const DEFAULT_FINALIZED_ITEMS: any[] = [];

const DEFAULT_ANNALAKSHMI_BOQ: BOQLine[] = [
  { id: "boq-1", name: "Beam", unit: "CUM", qty: 402.82, billingRate: 27882.38, netAmount: 13253388.70, materialCost: 4494266.26, consumableCost: 604235.70, labourCost: 507346.20 },
  { id: "boq-2", name: "Column", unit: "CUM", qty: 96.26, billingRate: 32321.29, netAmount: 3671424.79, materialCost: 1267979.88, consumableCost: 144396.00, labourCost: 172283.92 },
  { id: "boq-3", name: "HCS", unit: "CUM", qty: 611.76, billingRate: 19734.02, netAmount: 14245535.17, materialCost: 5174294.89, consumableCost: 305880.08, labourCost: 0 },
  { id: "boq-4", name: "Retaining Wall", unit: "CUM", qty: 82.42, billingRate: 15949.27, netAmount: 1551216.38, materialCost: 523575.03, consumableCost: 123634.80, labourCost: 19060.37 },
  { id: "boq-5", name: "Shear wall", unit: "CUM", qty: 189.77, billingRate: 14142.86, netAmount: 3167006.42, materialCost: 1049865.14, consumableCost: 284656.32, labourCost: 307760.92 },
  { id: "boq-6", name: "Solid slab", unit: "CUM", qty: 5.79, billingRate: 27514.31, netAmount: 187831.95, materialCost: 63579.86, consumableCost: 8678.01, labourCost: 10579.94 },
  { id: "boq-7", name: "Staircase", unit: "CUM", qty: 28.51, billingRate: 26611.10, netAmount: 895308.18, materialCost: 301651.88, consumableCost: 42768.00, labourCost: 51819.39 },
  { id: "boq-8", name: "Tie beam", unit: "CUM", qty: 46.15, billingRate: 21368.50, netAmount: 1163538.42, materialCost: 378389.00, consumableCost: 69217.50, labourCost: 90601.85 },
  { id: "boq-logistics", name: "Logistics", unit: "Tonne", qty: 3658.71, billingRate: 2480, netAmount: 10710305.49, materialCost: 0, consumableCost: 0, labourCost: 2195226.56 },
  { id: "boq-erection", name: "Erection", unit: "Sqft", qty: 51000, billingRate: 211.23, netAmount: 12711744.18, materialCost: 0, consumableCost: 0, labourCost: 10200030.34 },
  { id: "boq-misc", name: "Miscellaneous", unit: "LumpS", qty: 1, billingRate: 0, netAmount: 0, materialCost: 0, consumableCost: 0, labourCost: 0 }
];

function formatINR(value: number): string {
  return "₹" + Math.round(value).toLocaleString("en-IN");
}

export function getElPlannedVolume(el: any): number {
  if (el.volume !== undefined && el.volume !== null && el.volume !== "" && Number(el.volume) > 0) {
    return Number(el.volume);
  }
  const md = typeof el.mould_data === 'string' ? JSON.parse(el.mould_data || '{}') : (el.mould_data || {});
  if (md?.paramValues?.volume && Number(md.paramValues.volume) > 0) {
    return Number(md.paramValues.volume);
  }
  if (md?.info?.volume && Number(md.info.volume) > 0) {
    return Number(md.info.volume);
  }
  if (md?.dims?.vol && Number(md.dims.vol) > 0) {
    return Number(md.dims.vol);
  }
  const pv = md?.paramValues || {};
  const l = Number(pv.length || el.length || 0);
  const w = Number(pv.width || el.width || 0);
  const t = Number(pv.thickness || el.thickness || 0);
  if (l > 0 && w > 0 && t > 0) {
    return Math.round(((l * w * t) / 1e9) * 100) / 100;
  }
  return 1.93;
}

export function getElCategoryName(el: any): string {
  const sub = (el.sub_type || "").trim();
  if (sub && !["precast element", "element", "standard product"].includes(sub.toLowerCase())) {
    return sub;
  }
  const t = (el.type || "").trim();
  if (t && !["precast element", "element", "standard product"].includes(t.toLowerCase())) {
    return t;
  }
  const n = (el.name || "").trim();
  if (n && !["precast element", "element", "standard product"].includes(n.toLowerCase())) {
    return n;
  }
  return getCanonicalElementCategory(el.mark || el.name || "Precast Element");
}

export function buildNonStandardCostsMap(allDprs: any[], elements: any[] = []): Record<string, number> {
  const nsMap: Record<string, number> = {};

  (allDprs || []).forEach((d: any) => {
    if (d.activity_type && (d.activity_type.startsWith("Non_Standard") || d.activity_type.toLowerCase().includes("non_standard") || d.activity_type.toLowerCase().includes("non-standard"))) {
      const qty = Number(d.quantity) || 0;
      if (qty === 0) return;

      const rawElId = String(d.element_id || "").trim();
      const rawElIdLower = rawElId.toLowerCase();

      // Direct assignment for raw element_id
      if (rawElId) {
        nsMap[rawElId] = (nsMap[rawElId] || 0) + qty;
        nsMap[rawElIdLower] = (nsMap[rawElIdLower] || 0) + qty;
      }

      // Match against elements list by id, mark, name
      const matchedEl = elements.find((e: any) => {
        if (!e) return false;
        if (e.id && String(e.id).trim().toLowerCase() === rawElIdLower) return true;
        if (e.mark && String(e.mark).trim().toLowerCase() === rawElIdLower) return true;
        if (e.name && String(e.name).trim().toLowerCase() === rawElIdLower) return true;
        return false;
      });

      if (matchedEl) {
        if (matchedEl.id) {
          nsMap[matchedEl.id] = (nsMap[matchedEl.id] || 0) + qty;
          nsMap[String(matchedEl.id).toLowerCase()] = (nsMap[String(matchedEl.id).toLowerCase()] || 0) + qty;
        }
        if (matchedEl.mark) {
          nsMap[matchedEl.mark] = (nsMap[matchedEl.mark] || 0) + qty;
          nsMap[String(matchedEl.mark).toLowerCase()] = (nsMap[String(matchedEl.mark).toLowerCase()] || 0) + qty;
        }
        if (matchedEl.name) {
          nsMap[matchedEl.name] = (nsMap[matchedEl.name] || 0) + qty;
          nsMap[String(matchedEl.name).toLowerCase()] = (nsMap[String(matchedEl.name).toLowerCase()] || 0) + qty;
        }
      }
    }
  });

  // Check if any element has mould_data non-standard cost directly
  (elements || []).forEach((e: any) => {
    try {
      const md = typeof e.mould_data === 'string' ? JSON.parse(e.mould_data || '{}') : (e.mould_data || {});
      const directNs = Number(md?.costing_rates?.nonStandardCost || md?.costing_rates?.nsCost || md?.nonStandardCost || 0);
      if (directNs > 0) {
        if (e.id) {
          nsMap[e.id] = (nsMap[e.id] || 0) + directNs;
          nsMap[String(e.id).toLowerCase()] = (nsMap[String(e.id).toLowerCase()] || 0) + directNs;
        }
        if (e.mark) {
          nsMap[e.mark] = (nsMap[e.mark] || 0) + directNs;
          nsMap[String(e.mark).toLowerCase()] = (nsMap[String(e.mark).toLowerCase()] || 0) + directNs;
        }
      }
    } catch {}
  });

  return nsMap;
}

export function lookupElementNonStandardCost(nsMap: Record<string, number>, el: any): number {
  if (!el || !nsMap) return 0;
  if (el.id && nsMap[el.id] !== undefined) return nsMap[el.id];
  if (el.mark && nsMap[el.mark] !== undefined) return nsMap[el.mark];
  if (el.id && nsMap[String(el.id).toLowerCase()] !== undefined) return nsMap[String(el.id).toLowerCase()];
  if (el.mark && nsMap[String(el.mark).toLowerCase()] !== undefined) return nsMap[String(el.mark).toLowerCase()];
  if (el.name && nsMap[el.name] !== undefined) return nsMap[el.name];
  if (el.name && nsMap[String(el.name).toLowerCase()] !== undefined) return nsMap[String(el.name).toLowerCase()];
  return 0;
}

function normalizeTankOrderToken(raw: unknown): string {
  const upper = String(raw || "").trim().toUpperCase();
  if (!upper) return "";
  return upper.replace(/^(SO|WO)[-\s]*/i, "").replace(/[^A-Z0-9]/g, "");
}

function tankOrderTokensMatch(a: unknown, b: unknown): boolean {
  const ra = String(a || "").trim().toUpperCase();
  const rb = String(b || "").trim().toUpperCase();
  if (!ra || !rb) return false;
  if (ra === rb) return true;
  const na = normalizeTankOrderToken(ra);
  const nb = normalizeTankOrderToken(rb);
  return Boolean(na && nb && na === nb);
}

function doesElementBelongToTankOrder(
  el: any,
  targetOrderNo: string,
  targetQuotationNo?: string
): boolean {
  if (!el || !targetOrderNo) return false;
  const targetUpper = String(targetOrderNo).trim().toUpperCase();
  const elWo = String(el.wo || "").trim();

  let md: any = {};
  try {
    md = typeof el.mould_data === "string" ? JSON.parse(el.mould_data || "{}") : (el.mould_data || {});
  } catch {
    md = {};
  }
  const mdOrder = String(md?.order_no || md?.wo || md?.sales_order || "").trim();

  if (targetUpper === "STOCK") {
    return (!elWo || elWo.toUpperCase() === "STOCK") && (!mdOrder || mdOrder.toUpperCase() === "STOCK");
  }

  if (elWo && elWo.toUpperCase() !== "STOCK") {
    return tankOrderTokensMatch(elWo, targetOrderNo);
  }
  if (mdOrder && mdOrder.toUpperCase() !== "STOCK") {
    return tankOrderTokensMatch(mdOrder, targetOrderNo);
  }

  const markParts = String(el.mark || "").trim().split("-");
  if (markParts.length >= 2 && markParts[0].toUpperCase() === "TNK") {
    const seg = markParts[1].trim().toUpperCase();
    if (seg && seg !== "STK" && tankOrderTokensMatch(seg, targetOrderNo)) {
      return true;
    }
  }

  if (targetQuotationNo) {
    const cleanTargetQ = String(targetQuotationNo).trim().toUpperCase();
    const mdQuote = String(md?.quotation_no || "").trim().toUpperCase();
    if (mdQuote && mdQuote === cleanTargetQ) return true;
    const compactQ = cleanTargetQ.replace(/[^A-Z0-9]/g, "");
    if (compactQ && String(el.mark || "").toUpperCase().replace(/[^A-Z0-9]/g, "").includes(compactQ)) {
      return true;
    }
  }

  return false;
}

const EXPENSE_SO_TAG_RE = /^\s*\[SO:([^\]]+)\]\s*/i;

function extractExpenseOrderNo(expense: Partial<PostProductionExpense>): string | null {
  const m = String(expense?.remarks || "").match(EXPENSE_SO_TAG_RE);
  return m ? m[1].trim() : null;
}

function stripExpenseOrderTag(remarks?: string | null): string {
  return String(remarks || "").replace(EXPENSE_SO_TAG_RE, "").trim();
}

function withExpenseOrderTag(remarks: string | null | undefined, orderNo: string): string {
  const clean = stripExpenseOrderTag(remarks);
  return clean ? `[SO:${orderNo}] ${clean}` : `[SO:${orderNo}]`;
}

/** Resolves baseline concrete & steel rates from a linked sales quote with project mix fallbacks. */
function resolveQuoteMaterialRates(
  quote: any,
  calculatedGradeMaterialCosts: Record<string, number>
) {
  const quoteGrade = (
    quote?.material_concrete_grade ||
    quote?.mix_grade ||
    quote?.meta?.material_concrete_grade ||
    "M40"
  ).trim().toUpperCase();
  const quoteConcRate = Number(
    quote?.concrete_rate_per_m3 ||
    quote?.meta?.table_rate_breakdown?.concreteRate ||
    (calculatedGradeMaterialCosts[quoteGrade] && calculatedGradeMaterialCosts[quoteGrade] > 0
      ? calculatedGradeMaterialCosts[quoteGrade]
      : 0)
  ) || 4538;
  const quoteSteelRateTn = Number(
    quote?.meta?.raw_rates?.steelRatePerTn ||
    (quote?.meta?.table_rate_breakdown?.steelRate
      ? quote.meta.table_rate_breakdown.steelRate * 1000
      : 0)
  ) || 55000;
  return {
    quoteConcRate,
    quoteSteelRateKg: quoteSteelRateTn / 1000,
  };
}

/** Computes actual material, consumable, labour, and machinery cost for a single precast element. */
function computeElementActualCosts(
  item: any,
  ctx: {
    fallbackVol?: number;
    fallbackConsumableRate?: number;
    quoteConcRate: number;
    quoteSteelRateKg: number;
    fallbackSteelRatePerKg: number;
    fallbackStrandsRatePerKg: number;
    latestRev: any;
    calculatedGradeMaterialCosts: Record<string, number>;
    nonStandardCostsMap: Record<string, number>;
    getRateAnalysisRow: (elTypeOrObj: any, mixDesign?: string) => any;
  }
) {
  const mouldData = typeof item.mould_data === "string" ? JSON.parse(item.mould_data) : (item.mould_data || {});
  const steelData = typeof item.steel_data === "string" ? JSON.parse(item.steel_data) : (item.steel_data || {});

  const volStr = mouldData?.paramValues?.volume;
  const estVol = volStr ? Number(volStr) : (item.volume ? Number(item.volume) : 0);

  let enteredVol = 0;
  if (
    mouldData?.actuals?.Concrete !== undefined &&
    mouldData.actuals.Concrete !== null &&
    mouldData.actuals.Concrete !== ""
  ) {
    const v = Number(mouldData.actuals.Concrete);
    if (!isNaN(v) && v > 0) enteredVol = v;
  }
  if (enteredVol === 0) enteredVol = estVol > 0 ? estVol : (ctx.fallbackVol || 0);

  // Steel: actual consumption (saved in MT) first, then the design schedule; units fixed per field (@/lib/steel-units)
  const designSteel = getElementDesignSteel(item);
  const actRein = Number(mouldData?.actuals?.Reinforcement);
  let enteredSteelKg = Number.isFinite(actRein) && actRein > 0 ? actRein * 1000 : designSteel.rebarKg + designSteel.meshKg;

  const actStrands = Number(mouldData?.actuals?.Strands);
  let enteredStrandsKg = Number.isFinite(actStrands) && actStrands > 0 ? actStrands * 1000 : designSteel.strandKg;

  const mixDesign = (mouldData?.info?.mixDesign || item.grade || "").trim();
  const elMatch = ctx.getRateAnalysisRow(item, mixDesign);

  if (enteredSteelKg === 0 && enteredVol > 0) {
    enteredSteelKg = enteredVol * (elMatch?.rebar_density || 160);
  }
  if (enteredStrandsKg === 0 && enteredVol > 0) {
    enteredStrandsKg = enteredVol * (elMatch?.strands_density || 0);
  }

  const cr = mouldData?.costing_rates;
  const projectConcreteRate =
    (ctx.calculatedGradeMaterialCosts[mixDesign] && ctx.calculatedGradeMaterialCosts[mixDesign] > 0)
      ? ctx.calculatedGradeMaterialCosts[mixDesign]
      : (ctx.calculatedGradeMaterialCosts["M40"] || ctx.quoteConcRate || 4538);
  const projectSteelRatePerKg = ctx.quoteSteelRateKg || ctx.fallbackSteelRatePerKg || 55;
  const projectStrandsRatePerKg = ctx.fallbackStrandsRatePerKg || 70;

  const concreteRate =
    (cr?.concreteRate !== undefined && Number(cr.concreteRate) > 0)
      ? Number(cr.concreteRate)
      : (ctx.latestRev?.mixDesignConcreteRates?.[mixDesign] && ctx.latestRev.mixDesignConcreteRates[mixDesign] > 0
          ? ctx.latestRev.mixDesignConcreteRates[mixDesign]
          : (ctx.latestRev?.concreteRate || (elMatch?.concrete_revised ? Number(elMatch.concrete_revised) : null) || (elMatch?.concrete && elMatch.concrete !== 4538 ? Number(elMatch.concrete) : null) || projectConcreteRate));

  const normSteelRate = (val: unknown) => {
    const n = Number(val);
    return n > 1000 ? n / 1000 : n;
  };
  const revSteelRaw = ctx.latestRev?.steel_revised || ctx.latestRev?.steelRatePerTn || ctx.latestRev?.steelRate;
  const steelRatePerKg =
    (cr?.steelRate !== undefined && Number(cr.steelRate) > 0)
      ? Number(cr.steelRate)
      : (revSteelRaw && Number(revSteelRaw) > 0
          ? normSteelRate(revSteelRaw)
          : (elMatch?.steel_revised
              ? normSteelRate(elMatch.steel_revised)
              : (elMatch?.steel && elMatch.steel !== 55 ? normSteelRate(elMatch.steel) : projectSteelRatePerKg)));

  const revStrandsRaw = ctx.latestRev?.strands_revised || ctx.latestRev?.strandsRatePerTn || ctx.latestRev?.strandsRate;
  const strandsRatePerKg =
    (cr?.strandsRate !== undefined && Number(cr.strandsRate) > 0)
      ? Number(cr.strandsRate)
      : (revStrandsRaw && Number(revStrandsRaw) > 0
          ? normSteelRate(revStrandsRaw)
          : (elMatch?.strands ? normSteelRate(elMatch.strands) : projectStrandsRatePerKg));

  const consumablesRate =
    cr?.trackerConsumableRate !== undefined
      ? cr.trackerConsumableRate
      : (elMatch ? (Number(elMatch.consumables) || 500) : (ctx.fallbackConsumableRate ?? 500));

  const machineryRate = elMatch
    ? ((Number(elMatch.plant_machinery) || 0) + (Number(elMatch.hcs_machinery) || 0) || 750)
    : 750;

  const elConcreteCost = enteredVol * concreteRate;
  const elSteelCost = enteredSteelKg * steelRatePerKg;
  const elStrandsCost = enteredStrandsKg * strandsRatePerKg;
  const elMaterialCost = elConcreteCost + elSteelCost + elStrandsCost;
  const elConsumableCost = enteredVol * consumablesRate;
  const nsCost = lookupElementNonStandardCost(ctx.nonStandardCostsMap, item);

  const mouldLabRate = cr?.mouldLab ?? 350;
  const steelLabRate = cr?.steelLab ?? 5;
  const concLabRate = cr?.concLab ?? 150;

  const elMouldLab = (enteredVol > 0 || enteredSteelKg > 0) ? mouldLabRate : 0;
  const elSteelLab = enteredSteelKg * steelLabRate;
  const elConcLab = enteredVol * concLabRate;
  const elLabourCost = elMouldLab + elSteelLab + elConcLab + nsCost;
  const elMachineryCost = enteredVol * machineryRate;
  const elTotalCost = elMaterialCost + elConsumableCost + elLabourCost + elMachineryCost;

  return {
    enteredVol,
    enteredSteelKg,
    enteredStrandsKg,
    elConcreteCost,
    elSteelCost,
    elStrandsCost,
    elMaterialCost,
    elConsumableCost,
    elMouldLab,
    elSteelLab,
    elConcLab,
    nsCost,
    elLabourCost,
    elMachineryCost,
    elTotalCost,
  };
}

function ProjectTrackerPage() {
  const queryClient = useQueryClient();
  const [selectedProjectCode, setSelectedProjectCode] = useState<string>("");
  const [selectedTankOrderNo, setSelectedTankOrderNo] = useState<string>("ALL");
  const [localRefresh, setLocalRefresh] = useState(0);

  useEffect(() => {
    const handleStorageChange = () => {
      setLocalRefresh(prev => prev + 1);
      queryClient.invalidateQueries({ queryKey: ["daily_progress_reports_for_tracker"] });
      queryClient.invalidateQueries({ queryKey: ["project_elements_for_tracker"] });
    };
    window.addEventListener("storage", handleStorageChange);
    window.addEventListener("mock_dprs_updated", handleStorageChange);
    return () => {
      window.removeEventListener("storage", handleStorageChange);
      window.removeEventListener("mock_dprs_updated", handleStorageChange);
    };
  }, [queryClient]);

  const [activeTab, setActiveTab] = useState(() => {
    if (typeof window !== "undefined") {
      const sp = new URLSearchParams(window.location.search);
      return sp.get("tab") || "dashboard";
    }
    return "dashboard";
  });

  useEffect(() => {
    if (typeof window !== "undefined") {
      const sp = new URLSearchParams(window.location.search);
      const t = sp.get("tab");
      if (t && t !== activeTab) {
        setActiveTab(t);
      }
    }
  }, []);
  const [selectedDetailedElement, setSelectedDetailedElement] = useState<string>("");
  const [selectedBreakdownElementTab, setSelectedBreakdownElementTab] = useState<string>("all");
  const [selectedBreakdown, setSelectedBreakdown] = useState<{
    title: string;
    vol: number;
    concreteCost: number;
    steelKg: number;
    steelCost: number;
    strandsKg: number;
    strandsCost: number;
    consumableCost: number;
  } | null>(null);

  const [selectedLabourBreakdown, setSelectedLabourBreakdown] = useState<{
    title: string;
    vol: number;
    stdLabourCost: number;
    nsLabourCost: number;
    labourCost: number;
    mouldLabCost: number;
    steelLabCost: number;
    concLabCost: number;
    steelKg: number;
  } | null>(null);

  const [isPostProdBreakdownOpen, setIsPostProdBreakdownOpen] = useState<boolean>(false);

  // Performance rollup duration filters
  const [perfFilterType, setPerfFilterType] = useState<"overall" | "date" | "range" | "monthly" | "yearly">("overall");
  const [perfFilterDate, setPerfFilterDate] = useState<string>(new Date().toISOString().split("T")[0]);
  const [perfFilterStart, setPerfFilterStart] = useState<string>(new Date().toISOString().split("T")[0]);
  const [perfFilterEnd, setPerfFilterEnd] = useState<string>(new Date().toISOString().split("T")[0]);
  const [perfFilterMonth, setPerfFilterMonth] = useState<string>(new Date().toISOString().split("T")[0].substring(0, 7));
  const [perfFilterYear, setPerfFilterYear] = useState<string>(new Date().getFullYear().toString());

  // Tender BOQs map by project code
  const [projectBOQs, setProjectBOQs] = useState<Record<string, BOQLine[]>>({});
  const [editingBOQ, setEditingBOQ] = useState<BOQLine[]>([]);

  // Local state for Tender Analysis Grid editing
  const [editingTenderRows, setEditingTenderRows] = useState<any[]>([]);
  const [editingRateAnalysisRows, setEditingRateAnalysisRows] = useState<any[]>([]);
  const [editingActualsRows, setEditingActualsRows] = useState<any[]>([]);
  const [editingPostProductionExpenses, setEditingPostProductionExpenses] = useState<PostProductionExpense[]>([]);

  // Rate Revisions State for Breakdown Tab
  const [projectRateRevisions, setProjectRateRevisions] = useState<MaterialRateRevision[]>([]);
  const [isRateRevisionDialogOpen, setIsRateRevisionDialogOpen] = useState<boolean>(false);
  const [revDateInput, setRevDateInput] = useState<string>(new Date().toISOString().split("T")[0]);
  const [revNameInput, setRevNameInput] = useState<string>("");
  const [revConcreteRateInput, setRevConcreteRateInput] = useState<string>("4850");
  const [revSteelRateInput, setRevSteelRateInput] = useState<string>("56000");
  const [revStrandsRateInput, setRevStrandsRateInput] = useState<string>("72000");
  const [revLabourRateInput, setRevLabourRateInput] = useState<string>("2650");

  const [revRawRates, setRevRawRates] = useState<ProjectRawMaterialRate[]>(DEFAULT_PROJECT_RAW_MATERIAL_RATES);
  const [revDesignMixProps, setRevDesignMixProps] = useState<ProjectDesignMixProportion[]>(DEFAULT_PROJECT_DESIGN_MIX_PROPORTIONS);

  const handleRevRawRateCellChange = (id: string, field: keyof ProjectRawMaterialRate, val: any) => {
    setRevRawRates(prev => prev.map(row => {
      if (row.id === id) {
        const numRate = parseFloat(val) || 0;
        const itemName = row.item.trim().toLowerCase();
        if (itemName === "steel") setRevSteelRateInput(String(numRate));
        if (itemName === "strands") setRevStrandsRateInput(String(numRate));
        if (itemName.includes("labour")) setRevLabourRateInput(String(numRate));
        return { ...row, [field]: field === "rate" ? numRate : val };
      }
      return row;
    }));
  };

  const handleRevDesignMixPropCellChange = (id: string, gradeOrField: string, val: any) => {
    setRevDesignMixProps(prev => prev.map(row => {
      if (row.id === id) {
        if (gradeOrField === "item" || gradeOrField === "unit") {
          return { ...row, [gradeOrField]: val };
        } else {
          return {
            ...row,
            grades: {
              ...row.grades,
              [gradeOrField]: parseFloat(val) || 0
            }
          };
        }
      }
      return row;
    }));
  };

  // Dynamically calculated concrete material cost per m³ for each mix grade in the revision dialog
  const revCalculatedGradeCosts = useMemo(() => {
    const totals: Record<string, number> = {};
    DEFAULT_MIX_GRADES.forEach(grade => {
      let sum = 0;
      revDesignMixProps.forEach(propRow => {
        const propQty = propRow.grades[grade] || 0;
        if (propQty > 0) {
          const propName = propRow.item.toLowerCase().replace(/[^a-z0-9]/g, "");
          const rateItem = revRawRates.find(r => {
            const rawName = r.item.toLowerCase().replace(/[^a-z0-9]/g, "");
            return rawName === propName || rawName.includes(propName) || propName.includes(rawName);
          });
          const unitRate = rateItem ? rateItem.rate : 0;
          sum += (propQty * unitRate);
        }
      });
      totals[grade] = sum;
    });
    return totals;
  }, [revRawRates, revDesignMixProps]);

  const handleOpenRateRevisionModal = () => {
    // Populate modal with exact current rates from Tender Estimate / Detailed Rate Analysis
    if (projectRawRates && projectRawRates.length > 0) {
      const clonedRates = JSON.parse(JSON.stringify(projectRawRates));
      setRevRawRates(clonedRates);

      const sItem = clonedRates.find((r: any) => r.item.trim().toLowerCase() === "steel");
      if (sItem && sItem.rate) setRevSteelRateInput(String(sItem.rate));

      const stItem = clonedRates.find((r: any) => r.item.trim().toLowerCase() === "strands");
      if (stItem && stItem.rate) setRevStrandsRateInput(String(stItem.rate));

      const lItem = clonedRates.find((r: any) => r.item.trim().toLowerCase().includes("labour"));
      if (lItem && lItem.rate) setRevLabourRateInput(String(lItem.rate));
    }
    if (projectDesignMixProportions && projectDesignMixProportions.length > 0) {
      setRevDesignMixProps(JSON.parse(JSON.stringify(projectDesignMixProportions)));
    }
    setIsRateRevisionDialogOpen(true);
  };

  useEffect(() => {
    if (!selectedProjectCode) return;
    try {
      localStorage.removeItem(`project_rate_revisions_${selectedProjectCode}`);
    } catch {}
    setProjectRateRevisions([]);
  }, [selectedProjectCode]);

  const handleAddRateRevision = (e: React.FormEvent) => {
    e.preventDefault();
    if (!revDateInput) {
      toast.error("Please select an effective date for the rate revision.");
      return;
    }

    const steelRateVal = parseFloat(revSteelRateInput) || 53000;
    const strandsRateVal = parseFloat(revStrandsRateInput) || 70000;
    const labourRateVal = parseFloat(revLabourRateInput) || 2500;

    const newRev: MaterialRateRevision = {
      id: `rev-${Date.now()}`,
      effectiveDate: revDateInput,
      revisionName: revNameInput.trim() || `Revised PO Rates (${revDateInput})`,
      concreteRate: revCalculatedGradeCosts["M50"] || 5100,
      steelRate: steelRateVal,
      steelRatePerTn: steelRateVal,
      strandsRate: strandsRateVal,
      strandsRatePerTn: strandsRateVal,
      labourRate: labourRateVal,
      labourRatePerCum: labourRateVal,
      mixDesignConcreteRates: { ...revCalculatedGradeCosts },
      rawMaterialRates: [...revRawRates],
      designMixProportions: [...revDesignMixProps]
    };

    setProjectRateRevisions(prev => [...prev, newRev].sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate)));
    setRevNameInput("");
    setIsRateRevisionDialogOpen(false);
    toast.success(`New PO Rate Revision effective ${revDateInput} added with exact raw materials & design mix rates!`);
  };

  const handleDeleteRateRevision = (id: string) => {
    if (confirm("Delete this rate revision? Execution tracking for this date period will revert to prior rate.")) {
      setProjectRateRevisions(prev => prev.filter(r => r.id !== id));
      toast.info("Rate revision removed.");
    }
  };

  // State for Project Raw Material & Design Mix Tab
  const [projectRawRates, setProjectRawRates] = useState<ProjectRawMaterialRate[]>(DEFAULT_PROJECT_RAW_MATERIAL_RATES);
  const [projectDesignMixProportions, setProjectDesignMixProportions] = useState<ProjectDesignMixProportion[]>(DEFAULT_PROJECT_DESIGN_MIX_PROPORTIONS);

  const calculatedGradeMaterialCosts = useMemo(() => {
    const totals: Record<string, number> = {};
    DEFAULT_MIX_GRADES.forEach(grade => {
      let sum = 0;
      projectDesignMixProportions.forEach(propRow => {
        const propQty = propRow.grades[grade] || 0;
        if (propQty > 0) {
          const propName = propRow.item.toLowerCase().replace(/[^a-z0-9]/g, "");
          const rateItem = projectRawRates.find(r => {
            const rawName = r.item.toLowerCase().replace(/[^a-z0-9]/g, "");
            return rawName === propName || rawName.includes(propName) || propName.includes(rawName);
          });
          const rateVal = rateItem ? rateItem.rate : 0;
          sum += propQty * rateVal;
        }
      });
      totals[grade] = sum;
    });
    return totals;
  }, [projectRawRates, projectDesignMixProportions]);

  // Mix Design State
  const [mixDesignRows, setMixDesignRows] = useState<RawMaterialMixRow[]>(DEFAULT_MIX_DESIGN_ROWS);

  // Compute Mix Design total amounts per grade
  const mixDesignAmounts = useMemo(() => {
    const totals: Record<string, number> = {};
    DEFAULT_MIX_GRADES.forEach(grade => {
      totals[grade] = mixDesignRows.reduce((sum, r) => sum + (Number(r.grades[grade]) || 0), 0);
    });
    return totals;
  }, [mixDesignRows]);

  // Auto-sync concrete rate in editingRateAnalysisRows based on element grade matching calculatedGradeMaterialCosts
  useEffect(() => {
    if (editingRateAnalysisRows.length === 0) return;

    let updated = false;
    const syncedRows = editingRateAnalysisRows.map(row => {
      const gradeKey = (row.grade || "M50").trim().toUpperCase();
      const normGrade = gradeKey === "M50_HCS" ? "M50-HCS" : gradeKey;

      if (normGrade && calculatedGradeMaterialCosts[normGrade] !== undefined && calculatedGradeMaterialCosts[normGrade] > 0) {
        if (row.concrete !== calculatedGradeMaterialCosts[normGrade]) {
          updated = true;
          return { ...row, concrete: calculatedGradeMaterialCosts[normGrade] };
        }
      }
      return row;
    });

    if (updated) {
      setEditingRateAnalysisRows(syncedRows);
    }
  }, [calculatedGradeMaterialCosts]);

  const handleMixCellChange = (rowId: string, field: string, val: any) => {
    setMixDesignRows(prev => prev.map(row => {
      if (row.id === rowId) {
        if (field === "name") {
          return { ...row, name: val };
        } else if (field === "rate") {
          return { ...row, rate: Number(val) || 0 };
        } else {
          return {
            ...row,
            grades: {
              ...row.grades,
              [field]: Number(val) || 0
            }
          };
        }
      }
      return row;
    }));
  };

  const handleAddMixRow = () => {
    const newRow: RawMaterialMixRow = {
      id: "mix-" + Date.now(),
      name: "New Raw Material",
      rate: 0,
      grades: { M30: 0, M40: 0, M50: 0, "M50-HCS": 0, M60: 0, M80: 0 }
    };
    setMixDesignRows([...mixDesignRows, newRow]);
    toast.success("New raw material row added.");
  };

  const handleDeleteMixRow = (id: string) => {
    if (confirm("Remove this raw material from Mix Design?")) {
      setMixDesignRows(mixDesignRows.filter(r => r.id !== id));
      toast.info("Raw material removed.");
    }
  };

  const handleResetMixDefaults = () => {
    setMixDesignRows(DEFAULT_MIX_DESIGN_ROWS);
    toast.success("Mix Design reset to reference rates.");
  };

  const handleRawRateCellChange = (id: string, field: "item" | "unit" | "rate", value: string) => {
    setProjectRawRates(prev => prev.map(row => {
      if (row.id === id) {
        if (field === "rate") {
          return { ...row, rate: Number(value) || 0 };
        }
        return { ...row, [field]: value };
      }
      return row;
    }));
  };

  const handleAddRawRateRow = () => {
    const newId = "rm-" + Date.now();
    setProjectRawRates(prev => [...prev, { id: newId, item: "New Item", unit: "Tn", rate: 0 }]);
    toast.success("New raw material rate item added.");
  };

  const handleDeleteRawRateRow = (id: string) => {
    setProjectRawRates(prev => prev.filter(r => r.id !== id));
    toast.info("Raw material rate item removed.");
  };

  const handleDesignMixPropCellChange = (id: string, field: string, value: string) => {
    setProjectDesignMixProportions(prev => prev.map(row => {
      if (row.id === id) {
        if (field === "item" || field === "unit") {
          return { ...row, [field]: value };
        }
        return {
          ...row,
          grades: {
            ...row.grades,
            [field]: Number(value) || 0
          }
        };
      }
      return row;
    }));
  };

  const handleAddDesignMixPropRow = () => {
    const newId = "dm-" + Date.now();
    setProjectDesignMixProportions(prev => [...prev, {
      id: newId,
      item: "New Material",
      unit: "Tn",
      grades: { M30: 0, M40: 0, M50: 0, "M50-HCS": 0, M60: 0, M80: 0 }
    }]);
    toast.success("New design mix proportion row added.");
  };

  const handleDeleteDesignMixPropRow = (id: string) => {
    setProjectDesignMixProportions(prev => prev.filter(r => r.id !== id));
    toast.info("Design mix proportion row removed.");
  };

  const handleResetRawMaterialDefaults = () => {
    setProjectRawRates(DEFAULT_PROJECT_RAW_MATERIAL_RATES);
    setProjectDesignMixProportions(DEFAULT_PROJECT_DESIGN_MIX_PROPORTIONS);
    toast.success("Reset raw material rates and design mix proportions to default values.");
  };

  // Finalized Tab State
  const [finalizedItems, setFinalizedItems] = useState<any[]>(DEFAULT_FINALIZED_ITEMS);
  const [finalizedOverrides, setFinalizedOverrides] = useState<Record<string, { qty?: number, rate?: number }>>({});
  const [finalizedArea, setFinalizedArea] = useState<number>(318118.73);
  const [contractRate, setContractRate] = useState<number>(1075.00);
  const [manualTotalBudgetCost, setManualTotalBudgetCost] = useState<string>("");

  // Synchronize finalized state when selected project code changes
  useEffect(() => {
    if (!selectedProjectCode) return;
    setFinalizedItems(DEFAULT_FINALIZED_ITEMS);
    setFinalizedOverrides({});
    setFinalizedArea(318118.73);
    setContractRate(1075.00);
    setManualTotalBudgetCost("");
    try {
      localStorage.removeItem(`project_finalized_items_v2_${selectedProjectCode}`);
      localStorage.removeItem(`project_finalized_overrides_${selectedProjectCode}`);
      localStorage.removeItem(`project_finalized_area_${selectedProjectCode}`);
      localStorage.removeItem(`project_finalized_contract_rate_${selectedProjectCode}`);
      localStorage.removeItem(`project_manual_total_budget_cost_${selectedProjectCode}`);
    } catch {}
  }, [selectedProjectCode]);

  // Form states for adding custom row in Finalized tab
  const [newFinName, setNewFinName] = useState("");
  const [newFinUnit, setNewFinUnit] = useState("Rs/m3");
  const [newFinQty, setNewFinQty] = useState("");
  const [newFinRate, setNewFinRate] = useState("");
  const [newFinCategory, setNewFinCategory] = useState<"Production" | "On Site">("Production");

  const handleFinalizedItemChange = (id: string, field: "qty" | "rate", value: string) => {
    const numVal = Number(value) || 0;
    if (id.startsWith("dynamic-fin-")) {
      setFinalizedOverrides(prev => ({
        ...prev,
        [id]: {
          ...(prev[id] || {}),
          [field]: numVal
        }
      }));
    } else {
      setFinalizedItems(prev => prev.map(item => {
        if (item.id === id) {
          return { ...item, [field]: numVal };
        }
        return item;
      }));
    }
  };

  const handleAddFinalizedItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFinName.trim()) {
      toast.error("Item Name is required.");
      return;
    }
    const newItem = {
      id: "fin-" + Math.random().toString(36).substr(2, 9),
      name: newFinName,
      unit: newFinUnit,
      qty: Number(newFinQty) || 0,
      rate: Number(newFinRate) || 0,
      category: newFinCategory
    };
    setFinalizedItems(prev => [...prev, newItem]);
    setNewFinName("");
    setNewFinQty("");
    setNewFinRate("");
    toast.success("Finalized budget line added.");
  };

  const handleDeleteFinalizedItem = (id: string) => {
    if (confirm("Are you sure you want to remove this item?")) {
      setFinalizedItems(prev => prev.filter(item => item.id !== id));
      toast.info("Item removed.");
    }
  };



  const getRateAnalysisRowForElement = (elTypeOrObj: any, mixDesign?: string) => {
    const cleanMix = (mixDesign || "").toLowerCase().trim();

    // 1. Try finding row matching category AND mixDesign grade
    const matchWithGrade = editingRateAnalysisRows.find((r: any) => {
      if (!isElementMatchToCategory(elTypeOrObj, r.element_name)) return false;
      if (cleanMix) {
        const cleanGrade = (r.grade || "").toLowerCase().trim();
        return cleanGrade && (cleanGrade.includes(cleanMix) || cleanMix.includes(cleanGrade));
      }
      return true;
    });

    if (matchWithGrade) return matchWithGrade;

    // 2. Fallback to any row matching category
    return editingRateAnalysisRows.find((r: any) => {
      return isElementMatchToCategory(elTypeOrObj, r.element_name);
    });
  };

  const getDerivedRateForBoq = (name: string) => {
    const derivedCosts = getDerivedCostsForBoq(name, 1);
    if (derivedCosts) {
      return derivedCosts.billingRate;
    }
    return null;
  };

  const getDerivedCostsForBoq = (name: string, qty: number) => {
    const match = editingRateAnalysisRows.find((r: any) => {
      return isElementMatchToCategory(name, r.element_name);
    });
    if (match) {
      // Calculate per-unit costs using estimate fields to match the Quoted Rate logic
      const perUnitConcrete = Number(match.concrete) || 0;
      const perUnitSteel = (Number(match.steel) || 0) * (match.rebar_density || 160);
      const perUnitStrands = (Number(match.strands) || 0) * (match.strands_density || 0);
      const perUnitConsumables = Number(match.consumables) || 0;
      const perUnitLabour = (Number(match.labour) || 0) + (Number(match.hcs_labour) || 0);
      const perUnitMachinery = (Number(match.plant_machinery) || 0) + (Number(match.hcs_machinery) || 0);

      const perUnitAdditionalCost = (match.additional_costs || []).reduce((acc: number, curr: any) => {
        const q = curr.qty || 1;
        const rate = curr.estimate_rate ?? 0;
        return acc + (rate * q);
      }, 0);

      const perUnitTotalCost = perUnitConcrete + perUnitSteel + perUnitStrands + perUnitConsumables + perUnitLabour + perUnitMachinery + perUnitAdditionalCost;

      // Multiply by BOQ row qty
      const concrete = perUnitConcrete * qty;
      const steel = perUnitSteel * qty;
      const strands = perUnitStrands * qty;
      const consumables = perUnitConsumables * qty;
      const labour = perUnitLabour * qty;
      const machinery = perUnitMachinery * qty;

      const totalCost = perUnitTotalCost * qty;
      const margin = Number(match.margin_revised ?? match.margin ?? 0);

      // Billing Rate is the Rate Analysis Quoted Amount (Total Cost per unit + margin)
      const billingRate = perUnitTotalCost + margin;

      const updated_at = match.updated_at || match.created_at;

      return {
        concrete,
        steel,
        strands,
        consumables,
        labour,
        machinery,
        totalCost,
        billingRate,
        margin,
        isDerived: true,
        updated_at
      };
    }
    return null;
  };

  const getBOQItemValues = (item: BOQLine) => {
    const derived = getDerivedCostsForBoq(item.name, item.qty);
    const isDerived = derived !== null;

    const billingRate = isDerived ? derived.billingRate : item.billingRate;
    const basicAmount = item.qty * billingRate;
    const gst = basicAmount * 0.18;
    const netAmount = basicAmount + gst;

    const concreteCost = isDerived ? derived.concrete : item.materialCost;
    const steelCost = isDerived ? derived.steel : (item.steelCost || 0);
    const strandsCost = isDerived ? derived.strands : (item.strandsCost || 0);
    const consumableCost = isDerived ? derived.consumables : item.consumableCost;
    const labourCost = isDerived ? derived.labour : item.labourCost;
    const machineryCost = isDerived ? derived.machinery : (item.machineryCost || 0);

    const totalCost = isDerived ? derived.totalCost : (concreteCost + steelCost + strandsCost + consumableCost + labourCost + machineryCost);
    const estProfit = isDerived ? (derived.margin * item.qty) : (basicAmount - totalCost);

    return {
      billingRate,
      basicAmount,
      gst,
      netAmount,
      concreteCost,
      steelCost,
      strandsCost,
      consumableCost,
      labourCost,
      machineryCost,
      totalCost,
      estProfit,
      isDerived
    };
  };

  const editingTotals = useMemo(() => {
    let qty = 0;
    let basicAmount = 0;
    let gst = 0;
    let netAmount = 0;
    let concreteCost = 0;
    let steelCost = 0;
    let strandsCost = 0;
    let consumableCost = 0;
    let labourCost = 0;
    let machineryCost = 0;
    let totalCost = 0;
    let estProfit = 0;

    editingBOQ.forEach(item => {
      if (["Logistics", "Erection", "Miscellaneous"].includes(item.name)) return;
      const derived = getDerivedCostsForBoq(item.name, item.qty);
      const isDerived = derived !== null;

      const billingRate = isDerived ? derived.billingRate : item.billingRate;
      const rowBasic = item.qty * billingRate;
      const rowGst = rowBasic * 0.18;
      const rowNet = rowBasic + rowGst;

      const rowConcrete = isDerived ? derived.concrete : item.materialCost;
      const rowSteel = isDerived ? derived.steel : (item.steelCost || 0);
      const rowStrands = isDerived ? derived.strands : (item.strandsCost || 0);
      const rowConsumable = isDerived ? derived.consumables : item.consumableCost;
      const rowLabour = isDerived ? derived.labour : item.labourCost;
      const rowMachinery = isDerived ? derived.machinery : (item.machineryCost || 0);

      const rowTotalCost = isDerived ? derived.totalCost : (rowConcrete + rowSteel + rowStrands + rowConsumable + rowLabour + rowMachinery);
      const rowProfit = rowBasic - rowTotalCost;

      qty += item.qty;
      basicAmount += rowBasic;
      gst += rowGst;
      netAmount += rowNet;
      concreteCost += rowConcrete;
      steelCost += rowSteel;
      strandsCost += rowStrands;
      consumableCost += rowConsumable;
      labourCost += rowLabour;
      machineryCost += rowMachinery;
      totalCost += rowTotalCost;
      estProfit += rowProfit;
    });

    return {
      qty,
      basicAmount,
      gst,
      netAmount,
      concreteCost,
      steelCost,
      strandsCost,
      consumableCost,
      labourCost,
      machineryCost,
      totalCost,
      estProfit
    };
  }, [editingBOQ, editingRateAnalysisRows]);

  const editingCumItems = useMemo(() => editingBOQ.filter(item => item.unit === "CUM"), [editingBOQ]);
  const editingLogisticsItem = useMemo(() => editingBOQ.find(item => item.name === "Logistics"), [editingBOQ]);
  const editingErectionItem = useMemo(() => editingBOQ.find(item => item.name === "Erection"), [editingBOQ]);
  const editingMiscItem = useMemo(() => editingBOQ.find(item => item.name === "Miscellaneous"), [editingBOQ]);
  const editingOtherItems = useMemo(() => editingBOQ.filter(item => item.unit !== "CUM" && item.name !== "Logistics" && item.name !== "Erection" && item.name !== "Miscellaneous"), [editingBOQ]);

  const productionTotals = useMemo(() => {
    let qty = 0;
    let basicAmount = 0;
    let gst = 0;
    let netAmount = 0;
    let concreteCost = 0;
    let steelCost = 0;
    let strandsCost = 0;
    let consumableCost = 0;
    let labourCost = 0;
    let machineryCost = 0;
    let totalCost = 0;
    let estProfit = 0;

    editingCumItems.forEach(item => {
      const derived = getDerivedCostsForBoq(item.name, item.qty);
      const isDerived = derived !== null;

      const billingRate = isDerived ? derived.billingRate : item.billingRate;
      const rowBasic = item.qty * billingRate;
      const rowGst = rowBasic * 0.18;
      const rowNet = rowBasic + rowGst;

      const rowConcrete = isDerived ? derived.concrete : item.materialCost;
      const rowSteel = isDerived ? derived.steel : (item.steelCost || 0);
      const rowStrands = isDerived ? derived.strands : (item.strandsCost || 0);
      const rowConsumable = isDerived ? derived.consumables : item.consumableCost;
      const rowLabour = isDerived ? derived.labour : item.labourCost;
      const rowMachinery = isDerived ? derived.machinery : (item.machineryCost || 0);

      const rowTotalCost = isDerived ? derived.totalCost : (rowConcrete + rowSteel + rowStrands + rowConsumable + rowLabour + rowMachinery);
      const rowProfit = rowBasic - rowTotalCost;

      qty += item.qty;
      basicAmount += rowBasic;
      gst += rowGst;
      netAmount += rowNet;
      concreteCost += rowConcrete;
      steelCost += rowSteel;
      strandsCost += rowStrands;
      consumableCost += rowConsumable;
      labourCost += rowLabour;
      machineryCost += rowMachinery;
      totalCost += rowTotalCost;
      estProfit += rowProfit;
    });

    return {
      qty, basicAmount, gst, netAmount, concreteCost, steelCost, strandsCost, consumableCost, labourCost, machineryCost, totalCost, estProfit
    };
  }, [editingCumItems, editingRateAnalysisRows]);

  // Add line form states
  const [newLineName, setNewLineName] = useState("");
  const [newLineUnit, setNewLineUnit] = useState("CUM");
  const [newLineQty, setNewLineQty] = useState("");
  const [newLineRate, setNewLineRate] = useState("");
  const [newLineNetAmt, setNewLineNetAmt] = useState("");
  const [newLineConcreteCost, setNewLineConcreteCost] = useState("");
  const [newLineSteelCost, setNewLineSteelCost] = useState("");
  const [newLineStrandsCost, setNewLineStrandsCost] = useState("");
  const [newLineCon, setNewLineCon] = useState("");
  const [newLineLab, setNewLineLab] = useState("");
  const [newLineMachineryCost, setNewLineMachineryCost] = useState("");

  // Initialize BOQs
  useEffect(() => {
    setProjectBOQs({ "PR-2401": DEFAULT_ANNALAKSHMI_BOQ });
    try {
      localStorage.removeItem("precast_project_tender_boqs");
    } catch {}
  }, []);

  // Fetch Projects list from database
  const projectsQuery = useQuery({
    queryKey: ["project_master_for_tracker"],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("project_master").select("*").order("created_at", { ascending: false });
      if (error) throw error;
      return data || [];
    }
  });
  const projects = projectsQuery.data || EMPTY_ARRAY;

  // Fetch Sales Quotes to link quotation estimates, pricing & commercial scopes
  const salesQuotesQuery = useQuery({
    queryKey: ["sales_quotes_for_tracker"],
    queryFn: async () => {
      try {
        const { data, error } = await (supabase as any)
          .from("sales_quotes")
          .select("*")
          .order("quote_date", { ascending: false });
        if (error || !data) return [];
        return (data as any[]).map((q) => {
          let meta: any = {};
          if (q.notes && typeof q.notes === "string" && q.notes.trim().startsWith("{")) {
            try {
              meta = JSON.parse(q.notes);
            } catch {}
          }
          return {
            ...q,
            customer_name: q.customer_name || meta.customer_name || "Client",
            product_name: meta.product_name || meta.project_title || q.product_name || "Precast Product",
            total_amount: Number(q.total_amount || q.quote_amount || 0),
            meta,
          };
        });
      } catch {
        return [];
      }
    },
  });
  const salesQuotes = salesQuotesQuery.data || EMPTY_ARRAY;

  // Fetch Elements from database for selected project code
  const dbElementsQuery = useQuery({
    queryKey: ["project_elements_for_tracker", selectedProjectCode],
    enabled: !!selectedProjectCode,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("project_elements" as any)
        .select("*")
        .eq("project_code", selectedProjectCode);
      if (error) throw error;
      return data || [];
    }
  });
  const rawDbElements = dbElementsQuery.data || EMPTY_ARRAY;
  const isElementsLoading = dbElementsQuery.isLoading;

  const selectedProject = useMemo(() => {
    return projects.find((p: any) => p.project_code === selectedProjectCode);
  }, [projects, selectedProjectCode]);

  const isTankProject = useMemo(() => {
    const code = String(selectedProjectCode || "").toUpperCase();
    const name = String(selectedProject?.project_name || "").toLowerCase();
    return code === "PR-TANKS" || code.includes("TANK") || name.includes("tank");
  }, [selectedProjectCode, selectedProject]);

  useEffect(() => {
    setSelectedTankOrderNo("ALL");
    setSelectedBreakdownElementTab("all");
  }, [selectedProjectCode]);

  useEffect(() => {
    setSelectedBreakdownElementTab("all");
  }, [selectedTankOrderNo]);

  // Fetch Sales Orders for Tank Division so user can view individual order Profit & Loss
  const tankSalesOrdersQuery = useQuery({
    queryKey: ["tank_sales_orders_for_tracker", selectedProject?.id, selectedProjectCode],
    enabled: Boolean(selectedProjectCode) && isTankProject,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("work_orders")
        .select("id, wo_number, wo_type, project_id, status, valid_from, created_at, remarks, ref_no, invoice_to, total_estimated_value, contractor:subcontractor_master(company_name, contractor_name), lines:work_order_lines(id, work_type_name, description, estimated_qty, estimated_value, rate, uom)")
        .or("wo_type.eq.Sales Order,wo_type.eq.sales_order,wo_type.ilike.%sales%")
        .order("created_at", { ascending: false });
      if (error) {
        console.warn("Tank sales orders fetch warning:", error);
        return [];
      }
      return Array.isArray(data) ? data : [];
    }
  });

  const tankOrderOptions = useMemo(() => {
    if (!isTankProject) return [];

    const ordersList: Array<{
      id: string;
      orderNo: string;
      clientName: string;
      productSummary: string;
      quotationNo: string;
      contractValue: number;
      expectedPieces: number;
      orderDate: string;
      status: string;
      isStock?: boolean;
      matchedQuote: any | null;
      rawOrder: any | null;
    }> = [];

    const dbRows = Array.isArray(tankSalesOrdersQuery.data) ? tankSalesOrdersQuery.data : [];

    dbRows.forEach((order: any) => {
      const woNo = String(order.wo_number || "").trim();
      if (!woNo) return;

      let parsedRemarks: any = {};
      try {
        if (typeof order.remarks === "string" && order.remarks.trim().startsWith("{")) {
          parsedRemarks = JSON.parse(order.remarks);
        }
      } catch {}

      const meta = parseOrderRemarksMeta(order.remarks);
      const detection = detectSalesOrderDivision({
        elements: meta.elements,
        items: meta.items,
        lines: order.lines,
        remarks: meta.userRemarks,
      });

      const hasMatchingEl = rawDbElements.some((el: any) =>
        doesElementBelongToTankOrder(el, woNo, parsedRemarks?.quotation_no)
      );

      const isTankOrder =
        (selectedProject?.id && order.project_id === selectedProject.id) ||
        detection.divisionCode === "PR-TANKS" ||
        ["93", "94", "96"].includes(woNo) ||
        hasMatchingEl;

      if (!isTankOrder) return;

      const quotationNo = String(parsedRemarks?.quotation_no || "").trim();
      const clientName = String(
        parsedRemarks?.client_name_override ||
        order.contractor?.company_name ||
        order.contractor?.contractor_name ||
        "Client"
      ).trim();

      const productNames: string[] = [];
      if (Array.isArray(meta.elements) && meta.elements.length > 0) {
        meta.elements.forEach((el: any) => {
          const pName = String(el?.product_name || el?.item || "").trim();
          if (pName && !productNames.includes(pName)) productNames.push(pName);
        });
      } else if (Array.isArray(order.lines) && order.lines.length > 0) {
        order.lines.forEach((ln: any) => {
          const pName = String(ln?.work_type_name || "").trim();
          if (pName && !productNames.includes(pName)) productNames.push(pName);
        });
      }
      const productSummary = productNames.length > 0 ? productNames.join(", ") : "Precast Water Tank";

      const matchedQuote = quotationNo
        ? salesQuotes.find((q: any) => String(q.quote_no || "").trim().toLowerCase() === quotationNo.toLowerCase()) || null
        : salesQuotes.find((q: any) => {
            const qCust = String(q.customer_name || "").trim().toLowerCase();
            const qProd = String(q.product_name || "").trim().toLowerCase();
            return qCust && clientName.toLowerCase().includes(qCust) && (!qProd || productSummary.toLowerCase().includes(qProd.split(/\s+/)[0]));
          }) || null;

      let contractVal = 0;
      if (Array.isArray(meta.elements) && meta.elements.length > 0) {
        contractVal = meta.elements.reduce((acc: number, el: any) => {
          const t = Number(el?.total || 0);
          if (t > 0) return acc + t;
          const q = Number(el?.capacity_qty || 1);
          const r = Number(el?.rate || el?.product_rate || 0);
          return acc + q * r;
        }, 0);
      }
      if (contractVal <= 0 && Number(order.total_estimated_value) > 0) {
        contractVal = Number(order.total_estimated_value);
      }
      if (contractVal <= 0 && Array.isArray(order.lines) && order.lines.length > 0) {
        contractVal = order.lines.reduce((acc: number, ln: any) => {
          const ev = Number(ln?.estimated_value || 0);
          if (ev > 0) return acc + ev;
          return acc + Number(ln?.estimated_qty || 1) * Number(ln?.rate || 0);
        }, 0);
      }
      if (contractVal <= 0 && matchedQuote) {
        contractVal = Number(
          matchedQuote.ex_factory_amount ||
          matchedQuote.meta?.ex_factory_amount ||
          matchedQuote.total_amount ||
          matchedQuote.quote_amount ||
          0
        );
      }

      const expectedPieces = Array.isArray(meta.elements) && meta.elements.length > 0
        ? meta.elements.reduce((s: number, e: any) => s + Math.max(1, Number(e?.capacity_qty || 1)), 0)
        : 0;

      if (!ordersList.some((o) => tankOrderTokensMatch(o.orderNo, woNo))) {
        ordersList.push({
          id: order.id || woNo,
          orderNo: woNo,
          clientName,
          productSummary,
          quotationNo,
          contractValue: Math.round(contractVal),
          expectedPieces,
          orderDate: order.valid_from || order.created_at?.slice(0, 10) || "",
          status: order.status || "Active",
          matchedQuote,
          rawOrder: order,
        });
      }
    });

    // Also include any distinct element WO numbers loaded in PR-TANKS without a work_orders record
    let stockCount = 0;
    rawDbElements.forEach((el: any) => {
      const elWo = String(el.wo || "").trim();
      let md: any = {};
      try {
        md = typeof el.mould_data === "string" ? JSON.parse(el.mould_data || "{}") : (el.mould_data || {});
      } catch {}
      const effectiveWo = elWo || String(md?.order_no || md?.wo || "").trim();

      if (!effectiveWo || effectiveWo.toUpperCase() === "STOCK") {
        stockCount++;
        return;
      }

      if (!ordersList.some((o) => tankOrderTokensMatch(o.orderNo, effectiveWo))) {
        const qNo = String(md?.quotation_no || "").trim();
        const mQuote = qNo
          ? salesQuotes.find((q: any) => String(q.quote_no || "").trim().toLowerCase() === qNo.toLowerCase()) || null
          : null;
        ordersList.push({
          id: `el-wo-${effectiveWo}`,
          orderNo: effectiveWo,
          clientName: String(md?.client_name || md?.info?.client || "Customer Order"),
          productSummary: String(md?.capacity || el.name || "Precast Water Tank"),
          quotationNo: qNo,
          contractValue: mQuote ? Number(mQuote.ex_factory_amount || mQuote.total_amount || mQuote.quote_amount || 0) : 0,
          expectedPieces: 0,
          orderDate: el.created_at?.slice(0, 10) || "",
          status: "Active",
          matchedQuote: mQuote,
          rawOrder: null,
        });
      }
    });

    ordersList.sort((a, b) => {
      const na = parseInt(normalizeTankOrderToken(a.orderNo), 10);
      const nb = parseInt(normalizeTankOrderToken(b.orderNo), 10);
      if (!isNaN(na) && !isNaN(nb) && nb !== na) return nb - na;
      return b.orderNo.localeCompare(a.orderNo);
    });

    if (stockCount > 0) {
      ordersList.push({
        id: "STOCK",
        orderNo: "STOCK",
        clientName: "Factory Buffer Stock (Yard)",
        productSummary: "Unallocated Tank Stock Units",
        quotationNo: "",
        contractValue: 0,
        expectedPieces: stockCount,
        orderDate: "",
        status: "Buffer Stock",
        isStock: true,
        matchedQuote: null,
        rawOrder: null,
      });
    }

    return ordersList;
  }, [isTankProject, tankSalesOrdersQuery.data, rawDbElements, selectedProject?.id, salesQuotes]);

  const selectedTankOrder = useMemo(() => {
    if (!isTankProject || selectedTankOrderNo === "ALL") return null;
    return tankOrderOptions.find((o) => o.orderNo === selectedTankOrderNo) || null;
  }, [isTankProject, selectedTankOrderNo, tankOrderOptions]);

  const dbElements = useMemo(() => {
    if (isTankProject && selectedTankOrder) {
      return rawDbElements.filter((el: any) =>
        doesElementBelongToTankOrder(el, selectedTankOrder.orderNo, selectedTankOrder.quotationNo)
      );
    }
    return rawDbElements;
  }, [isTankProject, selectedTankOrder, rawDbElements]);

  // Fetch Production Orders for this project to mirror PO rates and dates 1:1
  const projectProductionOrdersQuery = useQuery({
    queryKey: ["production_orders_for_tracker", selectedProject?.id, selectedProjectCode],
    enabled: !!(selectedProject?.id || selectedProjectCode),
    queryFn: async () => {
      let data: any[] | null = null;
      if (selectedProject?.id) {
        const res = await (supabase as any)
          .from("production_orders")
          .select("*, production_order_elements(element_id)")
          .eq("project_id", selectedProject.id);
        if (res.error) reportLoadError("production orders of this project", res.error);
        data = res.data;
      }
      return (data || []) as any[];
    }
  });
  const projectProductionOrders = projectProductionOrdersQuery.data || EMPTY_ARRAY;

  // Matching Sales Quote for current selected project (or active Tank Sales Order)
  const linkedSalesQuote = useMemo(() => {
    if (!selectedProject && !selectedProjectCode) return null;

    if (isTankProject) {
      if (selectedTankOrder) {
        return selectedTankOrder.matchedQuote || null;
      }
      // In consolidated "All Tank Orders" view, avoid binding the whole division to one random quote
      return null;
    }

    const pCode = (selectedProjectCode || "").toLowerCase().trim();
    const pName = (selectedProject?.project_name || "").toLowerCase().trim();

    // 1. Direct converted_ref_no or project_code match
    let match = salesQuotes.find(
      (q: any) =>
        (q.converted_ref_no && q.converted_ref_no.toLowerCase().trim() === pCode) ||
        (q.project_code && q.project_code.toLowerCase().trim() === pCode)
    );
    if (match) return match;

    // 2. Match by customer name & product name in project_name
    match = salesQuotes.find((q: any) => {
      const cust = (q.customer_name || "").toLowerCase().trim();
      const prod = (q.product_name || "").toLowerCase().trim();
      if (cust && pName.includes(cust)) {
        if (prod && pName.includes(prod.split(/\s+/)[0])) return true;
        return true;
      }
      return false;
    });
    if (match) return match;

    // 3. Match by quote number in project_name
    match = salesQuotes.find((q: any) => {
      const qNo = (q.quote_no || "").toLowerCase().trim();
      return qNo && pName.includes(qNo);
    });
    return match || null;
  }, [salesQuotes, selectedProject, selectedProjectCode, isTankProject, selectedTankOrder]);

  // Exact Contract / PO Value override for Tank projects (single Sales Order vs consolidated sum of all Tank Sales Orders)
  const tankOrderContractValue = useMemo(() => {
    if (!isTankProject) return { hasOverride: false, value: 0 };
    if (selectedTankOrder) {
      if (selectedTankOrder.isStock) return { hasOverride: true, value: 0 };
      const quoteVal = selectedTankOrder.matchedQuote
        ? Number(
            selectedTankOrder.matchedQuote.ex_factory_amount ||
            selectedTankOrder.matchedQuote.meta?.ex_factory_amount ||
            selectedTankOrder.matchedQuote.total_amount ||
            selectedTankOrder.matchedQuote.quote_amount ||
            0
          )
        : 0;
      return { hasOverride: true, value: selectedTankOrder.contractValue || quoteVal || 0 };
    }
    const nonStockSum = tankOrderOptions
      .filter((o) => !o.isStock)
      .reduce((sum, o) => sum + (Number(o.contractValue) || 0), 0);
    if (nonStockSum > 0) return { hasOverride: true, value: nonStockSum };
    return { hasOverride: false, value: 0 };
  }, [isTankProject, selectedTankOrder, tankOrderOptions]);

  // Reset local edit grids when switching projects to prevent data carry-over during loading
  useEffect(() => {
    setEditingRateAnalysisRows([]);
    setEditingTenderRows([]);
  }, [selectedProjectCode]);

  // When selected project changes, initialize editing BOQ sheet
  useEffect(() => {
    if (selectedProjectCode) {
      const currentBOQ = projectBOQs[selectedProjectCode] || [];
      if (currentBOQ.length === 0) {
        setEditingBOQ([]);
      } else {
        setEditingBOQ(JSON.parse(JSON.stringify(currentBOQ)));
      }
    }
  }, [selectedProjectCode, projectBOQs]);

  // Save current editing BOQ sheet to state
  const handleSaveBOQ = () => {
    if (!selectedProjectCode) return;

    // Auto-merge derived rates from Rate Analysis Sheet before saving
    const mergedBOQ = editingBOQ.map(item => {
      const derivedRate = getDerivedRateForBoq(item.name);
      if (derivedRate !== null) {
        return {
          ...item,
          billingRate: derivedRate,
          netAmount: Math.round(item.qty * derivedRate * 1.18)
        };
      }
      return item;
    });

    const updated = { ...projectBOQs, [selectedProjectCode]: mergedBOQ };
    setProjectBOQs(updated);
    setEditingBOQ(mergedBOQ);
    toast.success("Tender BOQ saved successfully for this project!");
  };

  const [tenderAmountInput, setTenderAmountInput] = useState("");

  useEffect(() => {
    if (selectedProject) {
      setTenderAmountInput(selectedProject.tender_amount?.toString() || "0");
    }
  }, [selectedProject]);

  const updateTenderAmountMutation = useMutation({
    mutationFn: async (amount: number) => {
      if (!selectedProject?.id) return;
      const { error } = await (supabase as any)
        .from("project_master")
        .update({ tender_amount: amount })
        .eq("id", selectedProject.id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["project_master_for_tracker"] });
      toast.success("Tender Contract Value updated successfully!");
    },
    onError: (err: any) => {
      toast.error("Error updating Tender Contract Value: " + err.message);
    }
  });

  const handleUpdateTenderAmount = () => {
    const val = parseFloat(tenderAmountInput) || 0;
    updateTenderAmountMutation.mutate(val);
  };

  // ── PROFIT CALCULATION ENGINE LOGIC ──
  const DEFAULT_TRACKER_RATE_ANALYSIS = [
    { element_name: "PRECAST WALL", grade: "M40", rebar_density: 160, strands_density: 0, concrete: 5000, steel: 70, strands: 0, labour: 2500, hcs_labour: 0, consumables: 500, plant_machinery: 750, hcs_machinery: 0, margin: 2500 },
    { element_name: "SOLID SLAB", grade: "M40", rebar_density: 120, strands_density: 0, concrete: 5000, steel: 70, strands: 0, labour: 2500, hcs_labour: 0, consumables: 500, plant_machinery: 750, hcs_machinery: 0, margin: 2500 },
    { element_name: "PRECAST BEAM", grade: "M40", rebar_density: 180, strands_density: 0, concrete: 5000, steel: 70, strands: 0, labour: 2500, hcs_labour: 0, consumables: 500, plant_machinery: 750, hcs_machinery: 0, margin: 2500 },
    { element_name: "PRECAST COLUMN", grade: "M40", rebar_density: 200, strands_density: 0, concrete: 5000, steel: 70, strands: 0, labour: 2500, hcs_labour: 0, consumables: 500, plant_machinery: 750, hcs_machinery: 0, margin: 2500 },
    { element_name: "PRECAST STAIRCASE", grade: "M40", rebar_density: 140, strands_density: 0, concrete: 5000, steel: 70, strands: 0, labour: 2500, hcs_labour: 0, consumables: 500, plant_machinery: 750, hcs_machinery: 0, margin: 2500 },
    { element_name: "HCS SLAB", grade: "M40", rebar_density: 0, strands_density: 25, concrete: 5000, steel: 0, strands: 70, labour: 0, hcs_labour: 2500, consumables: 500, plant_machinery: 0, hcs_machinery: 750, margin: 2500 }
  ];

  const rateAnalysisQuery = useQuery<any[]>({
    queryKey: ["project_rate_analysis", selectedProject?.id, selectedProjectCode],
    enabled: !!(selectedProject?.id || selectedProjectCode),
    queryFn: async () => {
      let data: any[] | null = null;
      if (selectedProject?.id) {
        const res = await (supabase as any)
          .from("project_rate_analysis")
          .select("*")
          .eq("project_id", selectedProject.id);
        data = res.data;
      }
      if ((!data || data.length === 0) && selectedProjectCode) {
        const res = await (supabase as any)
          .from("project_rate_analysis")
          .select("*")
          .eq("project_code", selectedProjectCode);
        data = res.data;
      }
      return (data || []) as any[];
    }
  });
  const rateAnalysis = rateAnalysisQuery.data;
  const refetchRateAnalysis = rateAnalysisQuery.refetch;

  useEffect(() => {
    if (rateAnalysisQuery.data && rateAnalysisQuery.data.length > 0) {
      const uniqueMap = new Map<string, any>();
      rateAnalysisQuery.data.forEach((r: any) => {
        const key = (r.element_name || "").trim().toUpperCase();
        if (key && !uniqueMap.has(key)) {
          uniqueMap.set(key, r);
        }
      });
      setEditingRateAnalysisRows(Array.from(uniqueMap.values()));
    } else if (selectedProjectCode) {
      try {
        localStorage.removeItem(`project_rate_analysis_${selectedProjectCode}`);
      } catch {}

      // If project has real elements, dynamically initialize rate analysis rows with real element categories & project PO rates
      if (dbElements && dbElements.length > 0) {
        const quoteGrade = (linkedSalesQuote?.material_concrete_grade || linkedSalesQuote?.meta?.material_concrete_grade || "M40").trim().toUpperCase();
        const poConcRate = (calculatedGradeMaterialCosts[quoteGrade] && calculatedGradeMaterialCosts[quoteGrade] > 0)
          ? calculatedGradeMaterialCosts[quoteGrade]
          : (Number(linkedSalesQuote?.concrete_rate_per_m3 || linkedSalesQuote?.meta?.table_rate_breakdown?.concreteRate) || 4538);
        const poSteelRateKg = Number(
          linkedSalesQuote?.meta?.raw_rates?.steelRatePerTn ? linkedSalesQuote.meta.raw_rates.steelRatePerTn / 1000 :
          (linkedSalesQuote?.meta?.table_rate_breakdown?.steelRate || 55)
        );
        const poLabourRatePerM3 = Number(linkedSalesQuote?.meta?.labour_rates?.mouldingLabourPerM3) || 2500;
        const poConsumablesRatePerM3 = Number(linkedSalesQuote?.meta?.labour_rates?.consumablesPerM3) || 500;
        const poMachineryRatePerM3 = Number(linkedSalesQuote?.meta?.labour_rates?.machineryCranePerM3) || 750;

        const catNames = Array.from(new Set(dbElements.map((el: any) => getElCategoryName(el)).filter(Boolean)));
        const dynamicRows = catNames.map(name => ({
          element_name: name.toUpperCase(),
          grade: quoteGrade,
          rebar_density: 160,
          strands_density: 0,
          concrete: poConcRate,
          steel: poSteelRateKg,
          strands: 0,
          labour: poLabourRatePerM3,
          hcs_labour: 0,
          consumables: poConsumablesRatePerM3,
          plant_machinery: poMachineryRatePerM3,
          hcs_machinery: 0,
          margin: 2500
        }));
        setEditingRateAnalysisRows(dynamicRows);
      } else {
        setEditingRateAnalysisRows(DEFAULT_TRACKER_RATE_ANALYSIS);
      }
    }
  }, [rateAnalysisQuery.data, selectedProjectCode, dbElements, linkedSalesQuote, calculatedGradeMaterialCosts]);

  const dprsQuery = useQuery({
    queryKey: ["daily_progress_reports_for_tracker", selectedProjectCode],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("daily_progress_reports" as any)
        .select("*");
      if (error) throw error;
      return data || [];
    }
  });
  const dprs = dprsQuery.data || EMPTY_ARRAY;

  // Start from the default mix design for each project
  useEffect(() => {
    if (!selectedProjectCode) return;
    setMixDesignRows(DEFAULT_MIX_DESIGN_ROWS);
  }, [selectedProjectCode]);

  // Fetch Raw Material Rates per project
  const projectRawRatesQuery = useQuery({
    queryKey: ["project_raw_material_rates", selectedProjectCode],
    queryFn: async () => {
      if (!selectedProjectCode) return [];
      const { data, error } = await (supabase as any)
        .from("project_raw_material_rates" as any)
        .select("*")
        .eq("project_code", selectedProjectCode);
      if (error) {
        console.warn("Error loading project_raw_material_rates, using fallback:", error);
        return [];
      }
      return data || [];
    },
    enabled: !!selectedProjectCode,
  });

  // Fetch Design Mix Proportions per project
  const projectDesignMixProportionsQuery = useQuery({
    queryKey: ["project_design_mix_proportions", selectedProjectCode],
    queryFn: async () => {
      if (!selectedProjectCode) return [];
      const { data, error } = await (supabase as any)
        .from("project_design_mix_proportions" as any)
        .select("*")
        .eq("project_code", selectedProjectCode);
      if (error) {
        console.warn("Error loading project_design_mix_proportions, using fallback:", error);
        return [];
      }
      return data || [];
    },
    enabled: !!selectedProjectCode,
  });

  // Sync projectRawRates
  useEffect(() => {
    if (!selectedProjectCode) return;

    if (projectRawRatesQuery.data && projectRawRatesQuery.data.length > 0) {
      const mapped = projectRawRatesQuery.data.map((r: any) => ({
        id: r.id || ("rm-" + r.item),
        item: r.item,
        unit: r.unit,
        rate: Number(r.rate) || 0
      }));
      setProjectRawRates(mapped);
    } else {
      setProjectRawRates(DEFAULT_PROJECT_RAW_MATERIAL_RATES);
    }
  }, [selectedProjectCode, projectRawRatesQuery.data]);

  // Sync projectDesignMixProportions
  useEffect(() => {
    if (!selectedProjectCode) return;

    if (projectDesignMixProportionsQuery.data && projectDesignMixProportionsQuery.data.length > 0) {
      const mapped = projectDesignMixProportionsQuery.data.map((r: any) => ({
        id: r.id || ("dm-" + r.item),
        item: r.item,
        unit: r.unit,
        grades: {
          M30: Number(r.m30) || 0,
          M40: Number(r.m40) || 0,
          M50: Number(r.m50) || 0,
          "M50-HCS": Number(r.m50_hcs) || 0,
          M60: Number(r.m60) || 0,
          M80: Number(r.m80) || 0,
        }
      }));
      setProjectDesignMixProportions(mapped);
    } else {
      setProjectDesignMixProportions(DEFAULT_PROJECT_DESIGN_MIX_PROPORTIONS);
    }
  }, [selectedProjectCode, projectDesignMixProportionsQuery.data]);

  // Post-Production Expenses Data Query
  const projectPostProductionExpensesQuery = useQuery({
    queryKey: ["project_post_production_expenses", selectedProject?.id || selectedProjectCode],
    enabled: !!(selectedProject?.id || selectedProjectCode),
    queryFn: async () => {
      const pId = selectedProject?.id || selectedProjectCode;
      try {
        return await fetchPostProductionExpenses(pId, selectedProjectCode);
      } catch (err: any) {
        toast.error(err?.message || "Could not load the expenses", { id: "load-expenses" });
        throw err;
      }
    }
  });

  const rawPostProductionExpenses = projectPostProductionExpensesQuery.data || EMPTY_ARRAY;

  // Sync dbPostProductionExpenses to editingPostProductionExpenses (scoped per Tank Sales Order when one is selected)
  useEffect(() => {
    if (!selectedProjectCode && !selectedProject?.id) {
      setEditingPostProductionExpenses([]);
      return;
    }

    const pId = selectedProject?.id || selectedProjectCode;
    const allRows = rawPostProductionExpenses;

    if (isTankProject && selectedTankOrder) {
      const orderRows = allRows.filter((exp: any) => {
        const tag = extractExpenseOrderNo(exp);
        return tag ? tankOrderTokensMatch(tag, selectedTankOrder.orderNo) : false;
      });
      setEditingPostProductionExpenses(orderRows);
      return;
    }

    if (allRows.length > 0) {
      setEditingPostProductionExpenses(allRows);
    } else {
      setEditingPostProductionExpenses(createDefaultExpenses(pId));
    }
  }, [selectedProjectCode, selectedProject?.id, rawPostProductionExpenses, isTankProject, selectedTankOrder]);

  // Save Post-Production Expenses Mutation
  const savePostProductionExpensesMutation = useMutation({
    mutationFn: async (rows: PostProductionExpense[]) => {
      const pId = selectedProject?.id || selectedProjectCode;
      if (!pId) throw new Error("Please select a project first.");
      // Saving replaces the whole list, so never save before the saved rows are loaded
      if (!projectPostProductionExpensesQuery.data) throw new Error("the saved expenses are not loaded. Please reload the page.");

      if (isTankProject && selectedTankOrder) {
        const taggedCurrent = rows.map((r) => ({
          ...r,
          project_id: pId,
          remarks: withExpenseOrderTag(r.remarks, selectedTankOrder.orderNo),
          updated_at: new Date().toISOString(),
        }));
        const preservedOthers = (rawPostProductionExpenses || []).filter((exp: any) => {
          const tag = extractExpenseOrderNo(exp);
          if (tag && tankOrderTokensMatch(tag, selectedTankOrder.orderNo)) return false;
          // Preserve non-zero untagged or other-order expenses
          return Boolean(tag) || Number(exp.amount) > 0;
        });
        return await savePostProductionExpenses(pId, [...preservedOthers, ...taggedCurrent], selectedProjectCode);
      }

      return await savePostProductionExpenses(pId, rows, selectedProjectCode);
    },
    onSuccess: () => {
      projectPostProductionExpensesQuery.refetch();
      toast.success("Post-production expenses saved successfully!");
    },
    onError: (err: any) => {
      toast.error("Failed to save post-production expenses: " + err.message);
    }
  });

  const saveRawMaterialAndMixMutation = useMutation({
    mutationFn: async () => {
      if (!selectedProjectCode) throw new Error("No project selected");

      const rawRecords = projectRawRates.map(r => ({
        project_code: selectedProjectCode,
        item: r.item,
        unit: r.unit,
        rate: Number(r.rate) || 0,
        updated_at: new Date().toISOString()
      }));

      const mixRecords = projectDesignMixProportions.map(r => ({
        project_code: selectedProjectCode,
        item: r.item,
        unit: r.unit,
        m30: Number(r.grades["M30"]) || 0,
        m40: Number(r.grades["M40"]) || 0,
        m50: Number(r.grades["M50"]) || 0,
        m50_hcs: Number(r.grades["M50-HCS"]) || 0,
        m60: Number(r.grades["M60"]) || 0,
        m80: Number(r.grades["M80"]) || 0,
        updated_at: new Date().toISOString()
      }));

      const { error: err1 } = await (supabase as any)
        .from("project_raw_material_rates" as any)
        .upsert(rawRecords, { onConflict: "project_code,item" });

      const { error: err2 } = await (supabase as any)
        .from("project_design_mix_proportions" as any)
        .upsert(mixRecords, { onConflict: "project_code,item" });

      if (err1 && err1.code !== "42P01") throw err1;
      if (err2 && err2.code !== "42P01") throw err2;

      return true;
    },
    onSuccess: () => {
      toast.success(`Raw Material & Design Mix saved successfully for ${selectedProjectCode}!`);
      queryClient.invalidateQueries({ queryKey: ["project_raw_material_rates", selectedProjectCode] });
      queryClient.invalidateQueries({ queryKey: ["project_design_mix_proportions", selectedProjectCode] });
    },
    onError: (err: any) => {
      toast.error("Failed to save: " + err.message);
    }
  });

  const saveRateAnalysisMutation = useMutation({
    mutationFn: async (rows: any[]) => {
      if (!selectedProject?.id && !selectedProjectCode) return;

      const uniqueRowsMap = new Map<string, any>();
      rows.forEach(r => {
        const cleanName = (r.element_name || "").trim().toUpperCase();
        if (cleanName) {
          const item: any = {
            project_code: selectedProjectCode,
            ...(selectedProject?.id ? { project_id: selectedProject.id } : {}),
            element_name: cleanName,
            grade: r.grade || "M50",
            rebar_density: Number(r.rebar_density) || 0,
            strands_density: Number(r.strands_density) || 0,
            concrete: Number(r.concrete) || 0,
            steel: Number(r.steel) || 0,
            strands: Number(r.strands) || 0,
            labour: Number(r.labour) || 0,
            hcs_labour: Number(r.hcs_labour) || 0,
            consumables: Number(r.consumables) || 0,
            plant_machinery: Number(r.plant_machinery) || 0,
            hcs_machinery: Number(r.hcs_machinery) || 0,
            margin: Number(r.margin) || 0,
            additional_costs: r.additional_costs || []
          };
          uniqueRowsMap.set(cleanName, item);
        }
      });

      const payload = Array.from(uniqueRowsMap.values());
      try {
        if (selectedProject?.id) {
          await (supabase as any).from("project_rate_analysis").delete().eq("project_id", selectedProject.id);
        } else if (selectedProjectCode) {
          await (supabase as any).from("project_rate_analysis").delete().eq("project_code", selectedProjectCode);
        }
        if (payload.length > 0) {
          await (supabase as any).from("project_rate_analysis").insert(payload);
        }
      } catch (e: any) {
        console.warn("Supabase project_rate_analysis save warning:", e?.message);
      }
    },
    onSuccess: () => {
      refetchRateAnalysis();
      toast.success("Rate Analysis saved successfully!");
    },
    onError: (err: any) => {
      toast.error("Failed to save: " + err.message);
    }
  });

  const handleRateAnalysisCellChange = (index: number, field: string, val: any) => {
    const next = [...editingRateAnalysisRows];
    const finalVal = field === "element_name" && typeof val === "string" ? val.toUpperCase() : val;
    next[index] = { ...next[index], [field]: finalVal };
    setEditingRateAnalysisRows(next);
  };

  const handleAddRateAnalysisRow = () => {
    setEditingRateAnalysisRows([
      ...editingRateAnalysisRows,
      {
        id: undefined,
        element_name: "",
        grade: "",
        rebar_density: 0,
        strands_density: 0,
        concrete: 0,
        steel: 0,
        strands: 0,
        labour: 0,
        hcs_labour: 0,
        consumables: 0,
        plant_machinery: 0,
        hcs_machinery: 0
      }
    ]);
  };

  const handleRemoveRateAnalysisRow = (index: number) => {
    const next = editingRateAnalysisRows.filter((_, idx) => idx !== index);
    setEditingRateAnalysisRows(next);
  };

  const handleTenderCellChange = (index: number, field: string, val: any) => {
    const next = [...editingTenderRows];
    next[index] = { ...next[index], [field]: val };
    setEditingTenderRows(next);
  };

  const handleActualsCellChange = (index: number, field: string, val: any) => {
    const next = [...editingActualsRows];
    next[index] = { ...next[index], [field]: val };
    setEditingActualsRows(next);
  };

  const handleAddTenderRow = () => {
    setEditingTenderRows([
      ...editingTenderRows,
      {
        id: undefined,
        element_type: "NEW ELEMENT TYPE",
        estimated_qty: 0,
        production_est_rate: 0,
        transport_est_rate: 0,
        erection_est_rate: 0,
        quoted_billing_amount: 0
      }
    ]);
  };

  // Auto-sync BOQ items with Detailed Rate Analysis elements for clean project setup
  useEffect(() => {
    if (editingRateAnalysisRows.length > 0) {
      setEditingBOQ(prev => {
        const existingNames = new Set(prev.map(i => i.name.toUpperCase().trim()));
        const newItems: BOQLine[] = [];

        editingRateAnalysisRows.forEach(r => {
          const rawName = (r.element_name || "").trim().toUpperCase();
          if (!rawName) return;

          const hasMatch = Array.from(existingNames).some(n => isElementMatchToCategory(n, rawName));
          if (!hasMatch) {
            existingNames.add(rawName);
            newItems.push({
              id: "boq-el-" + Math.random().toString(36).substr(2, 9),
              name: rawName,
              unit: "CUM",
              qty: 0, // Manual entry by user in Tender BOQ
              billingRate: 0,
              netAmount: 0,
              materialCost: 0,
              consumableCost: 0,
              labourCost: 0
            });
          }
        });

        if (newItems.length > 0) {
          return [...prev, ...newItems];
        }
        return prev;
      });
    }
  }, [editingRateAnalysisRows]);

  const handleAddNewElementRate = (elementName?: string) => {
    const name = elementName || prompt("Enter Element Name (e.g., SOLID SLAB, BEAM, COLUMN, HCS SLAB):") || "";
    if (!name.trim()) return;

    const formattedName = name.trim().toUpperCase();

    const existingIndex = editingRateAnalysisRows.findIndex(
      r => (r.element_name || "").trim().toUpperCase() === formattedName
    );

    if (existingIndex >= 0) {
      setSelectedDetailedElement(formattedName);
      toast.info(`Rate analysis for "${formattedName}" already exists.`);
      return;
    }

    const defaultConcRate = calculatedGradeMaterialCosts["M50"] || 5100;

    const newRow = {
      id: undefined,
      element_name: formattedName,
      grade: "M50",
      rebar_density: 160,
      strands_density: 0,
      concrete: defaultConcRate,
      steel: 53,
      strands: 0,
      labour: 2500,
      hcs_labour: 0,
      consumables: 500,
      plant_machinery: 750,
      hcs_machinery: 0,
      margin: 2500
    };

    setEditingRateAnalysisRows(prev => [...prev, newRow]);
    setSelectedDetailedElement(formattedName);
    toast.success(`Element rate for "${formattedName}" added! Auto-synced to Rate Analysis Sheet and Tender BOQ.`);
  };

  const handleRemoveTenderRow = (index: number) => {
    const next = editingTenderRows.filter((_, idx) => idx !== index);
    setEditingTenderRows(next);
  };

  const engineMetrics = useMemo(() => {
    let totalEstCost = 0;
    let totalQuotedPrice = 0;
    let totalActualCost = 0;
    let completedElementsCount = 0;

    editingTenderRows.forEach((row: any) => {
      const estCost = (Number(row.estimated_qty) || 0) * ((Number(row.production_est_rate) || 0) + (Number(row.transport_est_rate) || 0) + (Number(row.erection_est_rate) || 0));
      totalEstCost += estCost;
      totalQuotedPrice += (Number(row.quoted_billing_amount) || 0);
    });

    editingActualsRows.forEach((row: any) => {
      const actualCost = (Number(row.actual_production_cost) || 0) + (Number(row.actual_transport_cost) || 0) + (Number(row.actual_erection_cost) || 0);
      totalActualCost += actualCost;
      if (row.date_completed) {
        completedElementsCount++;
      }
    });

    const estProfit = totalQuotedPrice - totalEstCost;
    const actProfit = totalQuotedPrice - totalActualCost;
    const remainingBudget = totalEstCost - totalActualCost;

    return {
      totalEstCost,
      totalQuotedPrice,
      totalActualCost,
      estProfit,
      actProfit,
      remainingBudget,
      completedElementsCount
    };
  }, [editingTenderRows, editingActualsRows]);

  // Combine Tender BOQ setup with auto-detected missing element types from database elements
  const combinedBOQ = useMemo(() => {
    const extraBOQLines: BOQLine[] = [];
    const addedCategories = new Set<string>();

    // Aggregate total design volume & piece count for each category from all project elements
    const categoryDesignTotals: Record<string, { vol: number; count: number }> = {};
    dbElements.forEach((el: any) => {
      const catName = getElCategoryName(el);
      const elVol = getElPlannedVolume(el);
      if (!categoryDesignTotals[catName]) {
        categoryDesignTotals[catName] = { vol: 0, count: 0 };
      }
      categoryDesignTotals[catName].vol += elVol;
      categoryDesignTotals[catName].count += 1;
    });

    const totalAllVol = Object.values(categoryDesignTotals).reduce((sum, c) => sum + (c.vol || 0), 0) || 1;
    const qtb = linkedSalesQuote?.table_rate_breakdown || linkedSalesQuote?.meta?.table_rate_breakdown;
    const qtbRevenue = (qtb?.capacityOfTank && qtb?.quoteBasicRate) ? (Number(qtb.capacityOfTank) * Number(qtb.quoteBasicRate)) : 0;
    const quoteTotal = linkedSalesQuote ? Number(linkedSalesQuote.total_amount || linkedSalesQuote.quote_amount || 0) : 0;
    const quoteExFactory = tankOrderContractValue.hasOverride
      ? tankOrderContractValue.value
      : (qtbRevenue > 0
          ? qtbRevenue
          : (linkedSalesQuote ? Number(linkedSalesQuote.ex_factory_amount || linkedSalesQuote.meta?.ex_factory_amount || linkedSalesQuote.taxable_amount || linkedSalesQuote.meta?.taxable_amount || linkedSalesQuote.quote_amount || (quoteTotal ? Math.round(quoteTotal / 1.18) : 0)) : 157500));

    const quoteTransport = linkedSalesQuote ? Number(linkedSalesQuote.transport_cost || linkedSalesQuote.meta?.transport_cost || 0) : 0;
    const quoteErection = linkedSalesQuote ? Number(linkedSalesQuote.erection_cost || linkedSalesQuote.meta?.erection_cost || 0) : 0;

    // Rates from Quotation or active mix design
    const quoteGrade = (linkedSalesQuote?.material_concrete_grade || linkedSalesQuote?.meta?.material_concrete_grade || "M40").trim().toUpperCase();
    const quoteConcRate = Number(
      qtb?.concreteRate ||
      linkedSalesQuote?.concrete_rate_per_m3 ||
      linkedSalesQuote?.meta?.table_rate_breakdown?.concreteRate ||
      (calculatedGradeMaterialCosts[quoteGrade] && calculatedGradeMaterialCosts[quoteGrade] > 0 ? calculatedGradeMaterialCosts[quoteGrade] : 0)
    ) || 4538;
    const quoteSteelRateKg = Number(
      qtb?.steelRate ||
      (linkedSalesQuote?.meta?.raw_rates?.steelRatePerTn ? linkedSalesQuote.meta.raw_rates.steelRatePerTn / 1000 : undefined) ||
      (linkedSalesQuote?.meta?.table_rate_breakdown?.steelRate ? linkedSalesQuote.meta.table_rate_breakdown.steelRate : 55)
    ) || 55;
    const quoteLabourRatePerM3 = Number(linkedSalesQuote?.meta?.labour_rates?.mouldingLabourPerM3) || 2500;
    const quoteConsumablesRatePerM3 = Number(qtb?.consumableRate || linkedSalesQuote?.meta?.labour_rates?.consumablesPerM3) || 500;
    const quoteMachineryRatePerM3 = Number(qtb?.plantMachineryRate || linkedSalesQuote?.meta?.labour_rates?.machineryCranePerM3) || 750;

    // Quoted Billing Rate per CUM allocated from Sales Quote ex-factory value (e.g. ₹1,57,500 / 7.20 = ₹21,875/m³)
    const quotedBillingRatePerCum = (quoteExFactory > 0)
      ? Math.round(quoteExFactory / Math.max(0.01, totalAllVol))
      : 21875;

    // 1. If project has database elements, build BOQ lines strictly for the project's actual element categories
    if (dbElements.length > 0) {
      Object.entries(categoryDesignTotals).forEach(([catName, catTotals]) => {
        if (catTotals.vol <= 0 && catTotals.count <= 0) return;
        const normCat = catName.toUpperCase();
        if (addedCategories.has(normCat)) return;
        addedCategories.add(normCat);

        const qty = catTotals.vol > 0 ? Math.round(catTotals.vol * 100) / 100 : (catTotals.count * 1.93);
        const derived = getDerivedCostsForBoq(catName, 1);

        const billingRate = (quoteExFactory > 0)
          ? quotedBillingRatePerCum
          : (derived ? derived.billingRate : 21875);

        const concMat = (qtb?.concreteQty && qtb?.concreteRate && Math.abs(qty - Number(qtb.concreteQty)) < 0.05)
          ? Number(qtb.concreteQty) * Number(qtb.concreteRate)
          : qty * quoteConcRate;

        const steelMat = (qtb?.steelQty && qtb?.steelRate && qtb?.concreteQty && qtb.concreteQty > 0)
          ? ((Number(qtb.steelQty) * Number(qtb.steelRate)) / Number(qtb.concreteQty)) * qty
          : qty * (quoteSteelRateKg * 160);

        const strandsMat = 0;
        const conCost = (qtb?.consumableRate) ? qty * Number(qtb.consumableRate) : qty * quoteConsumablesRatePerM3;
        const labCost = (qtb?.steelLabourRate && qtb?.steelLabourQty && qtb?.concreteQty && qtb.concreteQty > 0)
          ? ((Number(qtb.steelLabourQty) * Number(qtb.steelLabourRate) + (Number(qtb.mouldRate) || 0) + (Number(qtb.paintingRate) || 0)) / Number(qtb.concreteQty)) * qty
          : qty * quoteLabourRatePerM3;
        const machCost = (qtb?.plantMachineryRate) ? qty * Number(qtb.plantMachineryRate) : qty * quoteMachineryRatePerM3;

        extraBOQLines.push({
          id: "db-cat-" + catName.toLowerCase().replace(/[^a-z0-9]/g, "-"),
          name: catName,
          unit: "CUM",
          qty,
          billingRate,
          netAmount: Math.round(qty * billingRate),
          materialCost: concMat + steelMat + strandsMat,
          consumableCost: conCost,
          labourCost: labCost,
          steelCost: steelMat,
          strandsCost: strandsMat,
          machineryCost: machCost
        });
      });
    } else {
      // If no dbElements, fallback to user editingBOQ excluding empty 0-qty items
      editingBOQ.forEach(b => {
        if (b.qty > 0) {
          extraBOQLines.push(b);
        }
      });
    }

    // 2. Append Logistics if present in quote or explicitly configured
    if (quoteTransport > 0 && !extraBOQLines.some(b => b.name === "Logistics")) {
      extraBOQLines.push({
        id: "quote-logistics",
        name: "Logistics",
        unit: "Trip",
        qty: 1,
        billingRate: quoteTransport,
        netAmount: Math.round(quoteTransport * 1.18),
        materialCost: 0,
        consumableCost: 0,
        labourCost: quoteTransport,
        machineryCost: 0
      });
    }

    // 3. Append Erection if present in quote or explicitly configured
    if (quoteErection > 0 && !extraBOQLines.some(b => b.name === "Erection")) {
      extraBOQLines.push({
        id: "quote-erection",
        name: "Erection",
        unit: "LumpS",
        qty: 1,
        billingRate: quoteErection,
        netAmount: Math.round(quoteErection * 1.18),
        materialCost: 0,
        consumableCost: 0,
        labourCost: quoteErection,
        machineryCost: 0
      });
    }

    return extraBOQLines;
  }, [editingBOQ, dbElements, editingRateAnalysisRows, linkedSalesQuote, calculatedGradeMaterialCosts, tankOrderContractValue]);

  // Aggregate casted items count & volumes from the database
  const liveProductionStats = useMemo(() => {
    const stats: Record<string, {
      castVol: number;
      castSteel: number;
      castStrands: number;
      castCount: number;
      castConcreteCost: number;
      castSteelCost: number;
      castStrandsCost: number;
      castConsumableCost: number;
      castLabourCost: number;
      castMachineryCost: number;
    }> = {};
    const boqPiecesCounts: Record<string, number> = {};

    // Helper matcher using canonical category mapping
    const isElementMatch = (item: any, boqName: string) => {
      return isElementMatchToCategory(item, boqName);
    };

    // Parse nonStandardCosts from DPRs
    const allDprs = dprs || [];
    const nonStandardCostsMap = buildNonStandardCostsMap(allDprs, dbElements);

    // Initialize stats and count elements of each type in the project
    combinedBOQ.forEach(boq => {
      stats[boq.id] = {
        castVol: 0, castSteel: 0, castStrands: 0, castCount: 0,
        castConcreteCost: 0, castSteelCost: 0, castStrandsCost: 0,
        castConsumableCost: 0, castLabourCost: 0, castMachineryCost: 0
      };
      boqPiecesCounts[boq.id] = dbElements.filter((item: any) => isElementMatch(item, boq.name)).length;
    });

    const { quoteConcRate, quoteSteelRateKg } = resolveQuoteMaterialRates(linkedSalesQuote, calculatedGradeMaterialCosts);

    const latestRev = projectRateRevisions.length > 0 ? projectRateRevisions[projectRateRevisions.length - 1] : null;
    const rawSteelItem = projectRawRates.find(r => (r.item || "").toLowerCase() === "steel");
    const fallbackSteelRatePerKg = rawSteelItem?.rate ? (rawSteelItem.rate > 1000 ? rawSteelItem.rate / 1000 : rawSteelItem.rate) : (quoteSteelRateKg || 70);

    const rawStrandsItem = projectRawRates.find(r => (r.item || "").toLowerCase().includes("strand"));
    const fallbackStrandsRatePerKg = rawStrandsItem?.rate ? (rawStrandsItem.rate > 1000 ? rawStrandsItem.rate / 1000 : rawStrandsItem.rate) : 70;

    dbElements.forEach((item: any) => {
      const mouldData = typeof item.mould_data === 'string' ? JSON.parse(item.mould_data) : (item.mould_data || {});
      const isCasted = item.status === "Casted" || item.status === "Verified" || item.status === "Erected" || item.status === "Dispatched" || !!item.casted_date;

      const volStr = mouldData?.paramValues?.volume;
      const estVol = volStr ? Number(volStr) : (item.volume ? Number(item.volume) : 0);

      // Match this database element against combinedBOQ lines using exact & canonical matcher
      combinedBOQ.forEach(boq => {
        if (isElementMatch(item, boq.name)) {
          const pieceCount = boqPiecesCounts[boq.id] || 1;
          const fallbackVol = boq.unit === "CUM" ? (boq.qty / pieceCount) : 0;
          const concreteQty = estVol > 0 ? estVol : fallbackVol;
          const conRate = boq.qty > 0 ? boq.consumableCost / boq.qty : 500;

          if (isCasted) {
            const c = computeElementActualCosts(item, {
              fallbackVol: concreteQty,
              fallbackConsumableRate: conRate > 0 ? conRate : 500,
              quoteConcRate,
              quoteSteelRateKg,
              fallbackSteelRatePerKg,
              fallbackStrandsRatePerKg,
              latestRev,
              calculatedGradeMaterialCosts,
              nonStandardCostsMap,
              getRateAnalysisRow: getRateAnalysisRowForElement,
            });

            stats[boq.id].castVol += c.enteredVol;
            stats[boq.id].castSteel += c.enteredSteelKg;
            stats[boq.id].castStrands += c.enteredStrandsKg;
            stats[boq.id].castCount += 1;
            stats[boq.id].castConcreteCost += c.elConcreteCost;
            stats[boq.id].castSteelCost += c.elSteelCost;
            stats[boq.id].castStrandsCost += c.elStrandsCost;
            stats[boq.id].castConsumableCost += c.elConsumableCost;
            stats[boq.id].castLabourCost += c.elLabourCost;
            stats[boq.id].castMachineryCost += c.elMachineryCost;
          }
        }
      });
    });

    return stats;
  }, [dbElements, combinedBOQ, dprs, projectRateRevisions, projectRawRates, calculatedGradeMaterialCosts, editingRateAnalysisRows, linkedSalesQuote, localRefresh]);

  // Combine Tender BOQ setup with live casted stats to construct final dashboard table rows
  const dashboardRows = useMemo(() => {
    let totalTenderValue = 0;
    let totalCastedCost = 0;
    let totalCastedRevenue = 0;
    let totalCastedProfit = 0;

    let totalCastedConcreteCost = 0;
    let totalCastedSteelCost = 0;
    let totalCastedStrandsCost = 0;
    let totalCastedConsumableCost = 0;
    let totalCastedLabourCost = 0;
    let totalCastedMachineryCost = 0;

    let perfMaterialCost = 0;
    let perfLabourCost = 0;
    let perfMachineryCost = 0;
    let perfProfit = 0;
    let perfVol = 0;
    const perfByElement: Record<string, any> = {};
    let totalPerfConcreteCost = 0;
    let totalPerfSteelCost = 0;
    let totalPerfStrandsCost = 0;
    let totalPerfConsumableCost = 0;
    let totalPerfStdLabourCost = 0;
    let totalPerfNSLabourCost = 0;
    let totalPerfSteelKg = 0;
    let totalPerfStrandsKg = 0;
    let totalPerfMouldLabCost = 0;
    let totalPerfSteelLabCost = 0;
    let totalPerfConcLabCost = 0;

    const todayStr = new Date().toISOString().split("T")[0];

    // Parse nonStandardCosts from DPRs
    const allDprs = dprs || [];
    const nonStandardCostsMap = buildNonStandardCostsMap(allDprs, dbElements);

    const { quoteConcRate, quoteSteelRateKg } = resolveQuoteMaterialRates(linkedSalesQuote, calculatedGradeMaterialCosts);

    const latestRev = projectRateRevisions.length > 0 ? projectRateRevisions[projectRateRevisions.length - 1] : null;
    const rawSteelItem = projectRawRates.find(r => (r.item || "").toLowerCase() === "steel");
    const fallbackSteelRatePerKg = rawSteelItem?.rate ? (rawSteelItem.rate > 1000 ? rawSteelItem.rate / 1000 : rawSteelItem.rate) : (quoteSteelRateKg || 70);

    const rawStrandsItem = projectRawRates.find(r => (r.item || "").toLowerCase().includes("strand"));
    const fallbackStrandsRatePerKg = rawStrandsItem?.rate ? (rawStrandsItem.rate > 1000 ? rawStrandsItem.rate / 1000 : rawStrandsItem.rate) : 70;

    const rows = combinedBOQ.filter(boq => !["Logistics", "Erection", "Miscellaneous"].includes(boq.name)).map(boq => {
      const liveStat = liveProductionStats[boq.id] || {
        castVol: 0, castSteel: 0, castStrands: 0, castCount: 0,
        castConcreteCost: 0, castSteelCost: 0, castStrandsCost: 0,
        castConsumableCost: 0, castLabourCost: 0, castMachineryCost: 0
      };
      const liveName = boq.name.trim().toLowerCase();

      // Calculate actual qty:
      // - Concrete elements take it from production orders
      // - Logistics, Erection, Miscellaneous use the actualQtyOverride if entered, otherwise fallback to design qty if status is casted
      let actQty = 0;
      if (boq.unit === "CUM") {
        actQty = liveStat.castVol;
      } else {
        actQty = boq.actualQtyOverride ?? 0;
      }

      // Rates
      const quoteTotal = linkedSalesQuote ? Number(linkedSalesQuote.total_amount || linkedSalesQuote.quote_amount || 0) : 0;
      const quoteExFactory = linkedSalesQuote ? Number(linkedSalesQuote.ex_factory_amount || linkedSalesQuote.taxable_amount || (quoteTotal ? Math.round(quoteTotal / 1.18) : 0)) : 0;
      const derivedRateInfo = (linkedSalesQuote && quoteExFactory > 0) ? null : getDerivedCostsForBoq(boq.name, boq.qty || 1);
      const billingRate = (linkedSalesQuote && quoteExFactory > 0 && boq.billingRate > 0)
        ? boq.billingRate
        : (derivedRateInfo !== null ? derivedRateInfo.billingRate : boq.billingRate);

      // Calculate costs per unit based on tender cost settings:
      const conRatePerUnit = boq.qty > 0 ? boq.consumableCost / boq.qty : 0;
      const labRatePerUnit = boq.qty > 0 ? boq.labourCost / boq.qty : 0;

      const steelRate = fallbackSteelRatePerKg;

      // Actual costs calculations from liveStat
      let actualConcreteCost = 0;
      let actualSteelCost = 0;
      let actualStrandsCost = 0;
      let actualConsumableCost = 0;
      let actualLabourCost = 0;
      let actualMachineryCost = 0;

      if (boq.unit === "CUM") {
        actualConcreteCost = liveStat.castConcreteCost;
        actualSteelCost = liveStat.castSteelCost;
        actualStrandsCost = liveStat.castStrandsCost;
        actualConsumableCost = boq.actualConsumableCostOverride ?? liveStat.castConsumableCost;
        actualLabourCost = boq.actualLabourCostOverride ?? liveStat.castLabourCost;
        actualMachineryCost = liveStat.castMachineryCost;
      } else {
        actualConcreteCost = boq.actualMaterialCostOverride ?? 0;
        actualSteelCost = 0;
        actualStrandsCost = 0;
        actualConsumableCost = boq.actualConsumableCostOverride ?? (actQty * conRatePerUnit);
        actualLabourCost = boq.actualLabourCostOverride ?? (actQty * labRatePerUnit);
        actualMachineryCost = 0;
      }

      // Material Cost includes Concrete, Steel, and Strands Cost as requested
      const actualMaterialCost = actualConcreteCost + actualSteelCost + actualStrandsCost;
      const totalActualCostForEl = actualMaterialCost + actualConsumableCost + actualLabourCost + actualMachineryCost;

      // Revenue & Profit
      const basicAmount = actQty * billingRate;
      const gst = basicAmount * 0.18;
      const netAmount = basicAmount;

      // Real Profit relates to the Tender BOQ estimated profit.
      // If the actual casted cost is higher than estimated, reduce the estimated profit by the excess cost.
      const estCostPerUnit = boq.qty > 0 ? ((boq.materialCost + boq.consumableCost + boq.labourCost) / boq.qty) : 0;
      const estProfitPerUnit = billingRate - estCostPerUnit;

      const estCostForVolume = actQty * estCostPerUnit;
      const estProfitForVolume = actQty * estProfitPerUnit;
      const excessCost = totalActualCostForEl - estCostForVolume;
      const actualProfit = estProfitForVolume - excessCost;

      // Sum totals
      totalTenderValue += boq.netAmount;
      totalCastedCost += totalActualCostForEl;
      totalCastedRevenue += basicAmount;
      totalCastedProfit += actualProfit;

      totalCastedConcreteCost += actualConcreteCost;
      totalCastedSteelCost += actualSteelCost;
      totalCastedStrandsCost += actualStrandsCost;
      totalCastedConsumableCost += actualConsumableCost;
      totalCastedLabourCost += actualLabourCost;
      totalCastedMachineryCost += actualMachineryCost;

      // Filtered spends aggregation:
      if (boq.unit === "CUM") {
        const matchingElements = dbElements.filter((item: any) => {
          if (!isElementMatchToCategory(item, boq.name)) return false;

          const isCasted = item.status === "Casted" || item.status === "Verified" || item.status === "Erected" || item.status === "Dispatched" || !!item.casted_date;
          if (!isCasted) return false;

          const castedDateStr = item.casted_date || (item.created_at ? item.created_at.split("T")[0] : null);
          if (!castedDateStr) return false;

          if (perfFilterType === "date") {
            return castedDateStr === perfFilterDate;
          } else if (perfFilterType === "range") {
            return (!perfFilterStart || castedDateStr >= perfFilterStart) && (!perfFilterEnd || castedDateStr <= perfFilterEnd);
          } else if (perfFilterType === "monthly") {
            return perfFilterMonth ? castedDateStr.startsWith(perfFilterMonth) : true;
          } else if (perfFilterType === "yearly") {
            return perfFilterYear ? castedDateStr.startsWith(perfFilterYear) : true;
          } else { // overall
            return true;
          }
        });

        matchingElements.forEach((item: any) => {
          const {
            enteredVol,
            enteredSteelKg,
            enteredStrandsKg,
            elConcreteCost,
            elSteelCost,
            elStrandsCost,
            elMaterialCost,
            elConsumableCost,
            elMouldLab,
            elSteelLab,
            elConcLab,
            nsCost,
            elLabourCost,
            elMachineryCost,
            elTotalCost,
          } = computeElementActualCosts(item, {
            fallbackConsumableRate: conRatePerUnit > 0 ? conRatePerUnit : 500,
            quoteConcRate,
            quoteSteelRateKg,
            fallbackSteelRatePerKg,
            fallbackStrandsRatePerKg,
            latestRev,
            calculatedGradeMaterialCosts,
            nonStandardCostsMap,
            getRateAnalysisRow: getRateAnalysisRowForElement,
          });

          const totalBoqCumQty = combinedBOQ.filter(b => b.unit === "CUM").reduce((s, b) => s + (b.qty || 0), 0) || 1;
          const quotedContractValue = linkedSalesQuote ? Number(linkedSalesQuote.total_amount || linkedSalesQuote.quote_amount || 0) : 0;
          const currentOverrideTender = tankOrderContractValue.hasOverride
            ? tankOrderContractValue.value
            : ((selectedProject?.tender_amount && Number(selectedProject.tender_amount) > 0)
                ? Number(selectedProject.tender_amount)
                : (quotedContractValue > 0 ? quotedContractValue : 0));

          const effectiveBillingRate = (currentOverrideTender > 0 && totalBoqCumQty > 0)
            ? (currentOverrideTender / totalBoqCumQty)
            : billingRate;

          const elRevenue = enteredVol * effectiveBillingRate;
          const realProfitForEl = elRevenue - elTotalCost;

          perfVol += enteredVol;
          perfMaterialCost += elMaterialCost;
          perfLabourCost += elLabourCost;
          perfMachineryCost += elMachineryCost;
          perfProfit += realProfitForEl;

          totalPerfConcreteCost += elConcreteCost;
          totalPerfSteelCost += elSteelCost;
          totalPerfStrandsCost += elStrandsCost;
          totalPerfConsumableCost += elConsumableCost;
          totalPerfStdLabourCost += (elMouldLab + elSteelLab + elConcLab);
          totalPerfNSLabourCost += nsCost;
          totalPerfSteelKg += enteredSteelKg;
          totalPerfStrandsKg += enteredStrandsKg;
          totalPerfMouldLabCost += elMouldLab;
          totalPerfSteelLabCost += elSteelLab;
          totalPerfConcLabCost += elConcLab;

          if (!perfByElement[liveName]) {
            perfByElement[liveName] = {
              name: boq.name,
              vol: 0,
              material: 0,
              consumableCost: 0,
              labour: 0,
              machinery: 0,
              totalCost: 0,
              profit: 0,
              concreteCost: 0,
              steelCost: 0,
              strandsCost: 0,
              stdLabourCost: 0,
              nsLabourCost: 0,
              steelKg: 0,
              strandsKg: 0,
              mouldLabCost: 0,
              steelLabCost: 0,
              concLabCost: 0
            };
          }
          perfByElement[liveName].vol += enteredVol;
          perfByElement[liveName].material += elMaterialCost;
          perfByElement[liveName].consumableCost += elConsumableCost;
          perfByElement[liveName].labour += elLabourCost;
          perfByElement[liveName].machinery += elMachineryCost;
          perfByElement[liveName].totalCost += elTotalCost;
          perfByElement[liveName].profit += realProfitForEl;

          perfByElement[liveName].concreteCost += elConcreteCost;
          perfByElement[liveName].steelCost += elSteelCost;
          perfByElement[liveName].strandsCost += elStrandsCost;
          perfByElement[liveName].stdLabourCost += (elMouldLab + elSteelLab + elConcLab);
          perfByElement[liveName].nsLabourCost += nsCost;
          perfByElement[liveName].steelKg += enteredSteelKg;
          perfByElement[liveName].strandsKg += enteredStrandsKg;
          perfByElement[liveName].mouldLabCost += elMouldLab;
          perfByElement[liveName].steelLabCost += elSteelLab;
          perfByElement[liveName].concLabCost += elConcLab;
        });
      }

      const estimatedCost = boq.materialCost + boq.consumableCost + boq.labourCost + (boq.steelCost || 0) + (boq.strandsCost || 0) + (boq.machineryCost || 0);
      const remainingCost = estimatedCost - totalActualCostForEl;

      return {
        ...boq,
        billingRate,
        actQty,
        basicAmount,
        gst,
        netAmount,
        actualConcreteCost,
        actualSteelCost,
        actualStrandsCost,
        actualConsumableCost,
        actualLabourCost,
        actualMachineryCost,
        totalActualCostForEl,
        remainingCost,
        actualProfit
      };
    });

    const quotedContractValue = linkedSalesQuote ? Number(linkedSalesQuote.total_amount || linkedSalesQuote.quote_amount || 0) : 0;
    const overrideTenderValue = tankOrderContractValue.hasOverride
      ? tankOrderContractValue.value
      : ((selectedProject?.tender_amount && Number(selectedProject.tender_amount) > 0)
          ? Number(selectedProject.tender_amount)
          : (quotedContractValue > 0 ? quotedContractValue : totalTenderValue));

    const perfTotalCost = perfMaterialCost + totalPerfConsumableCost + perfLabourCost + perfMachineryCost;
    const finalFactoryCost = perfTotalCost > 0 ? perfTotalCost : totalCastedCost;
    const remainingTenderBalance = Math.max(0, overrideTenderValue - finalFactoryCost);
    const finalGrossProfit = (overrideTenderValue > 0 || tankOrderContractValue.hasOverride)
      ? (overrideTenderValue - finalFactoryCost)
      : totalCastedProfit;

    const castCount = dbElements.filter((p: any) => ["Casted", "Verified", "Erected", "Dispatched"].includes(p.status)).length;
    const pendingCount = dbElements.filter((p: any) => !["Casted", "Verified", "Erected", "Dispatched"].includes(p.status)).length;

    return {
      rows,
      totals: {
        totalTenderValue: overrideTenderValue,
        totalCastedCost: finalFactoryCost,
        totalCastedRevenue: overrideTenderValue,
        totalCastedProfit: finalGrossProfit,
        totalCastedConcreteCost,
        totalCastedSteelCost,
        totalCastedStrandsCost,
        totalCastedConsumableCost: totalPerfConsumableCost,
        totalCastedLabourCost: perfLabourCost,
        totalCastedMachineryCost: perfMachineryCost,
        remainingTenderBalance,
        castCount,
        pendingCount,
        totalCount: dbElements.length
      },
      performance: {
        perfVol,
        perfMaterialCost,
        perfConsumableCost: totalPerfConsumableCost,
        perfLabourCost,
        perfMachineryCost,
        perfTotalCost: finalFactoryCost,
        perfProfit: finalGrossProfit,
        perfByElement: Object.values(perfByElement),
        totalPerfConcreteCost,
        totalPerfSteelCost,
        totalPerfStrandsCost,
        totalPerfConsumableCost,
        totalPerfSteelKg,
        totalPerfStrandsKg,
        totalPerfStdLabourCost,
        totalPerfNSLabourCost,
        totalPerfMouldLabCost,
        totalPerfSteelLabCost,
        totalPerfConcLabCost
      }
    };
  }, [editingBOQ, editingRateAnalysisRows, liveProductionStats, dbElements, perfFilterType, perfFilterDate, perfFilterStart, perfFilterEnd, perfFilterMonth, perfFilterYear, selectedProject, projectRateRevisions, projectRawRates, calculatedGradeMaterialCosts, linkedSalesQuote, tankOrderContractValue, localRefresh]);

  // Per-order Profit & Loss summary for Tank division overview table
  const tankOrderSummaries = useMemo(() => {
    if (!isTankProject || tankOrderOptions.length === 0) return [];

    const allDprs = dprs || [];
    const nonStandardCostsMap = buildNonStandardCostsMap(allDprs, rawDbElements);
    const latestRev = projectRateRevisions.length > 0 ? projectRateRevisions[projectRateRevisions.length - 1] : null;
    const rawSteelItem = projectRawRates.find(r => (r.item || "").toLowerCase() === "steel");
    const rawStrandsItem = projectRawRates.find(r => (r.item || "").toLowerCase().includes("strand"));
    const fallbackStrandsRatePerKg = rawStrandsItem?.rate
      ? (rawStrandsItem.rate > 1000 ? rawStrandsItem.rate / 1000 : rawStrandsItem.rate)
      : 70;

    return tankOrderOptions.map((opt) => {
      const { quoteConcRate, quoteSteelRateKg } = resolveQuoteMaterialRates(opt.matchedQuote, calculatedGradeMaterialCosts);
      const fallbackSteelRatePerKg = rawSteelItem?.rate
        ? (rawSteelItem.rate > 1000 ? rawSteelItem.rate / 1000 : rawSteelItem.rate)
        : (quoteSteelRateKg || 70);
      const qtb = opt.matchedQuote?.table_rate_breakdown || opt.matchedQuote?.meta?.table_rate_breakdown;
      const fallbackConsumableRate = Number(qtb?.consumableRate || opt.matchedQuote?.meta?.labour_rates?.consumablesPerM3) || 500;

      const orderElements = rawDbElements.filter((el: any) =>
        doesElementBelongToTankOrder(el, opt.orderNo, opt.quotationNo)
      );
      const castedElements = orderElements.filter((el: any) =>
        ["Casted", "Verified", "Erected", "Dispatched"].includes(el.status) || !!el.casted_date
      );

      let factoryCost = 0;
      let castVol = 0;
      castedElements.forEach((el: any) => {
        const c = computeElementActualCosts(el, {
          fallbackConsumableRate,
          quoteConcRate,
          quoteSteelRateKg,
          fallbackSteelRatePerKg,
          fallbackStrandsRatePerKg,
          latestRev,
          calculatedGradeMaterialCosts,
          nonStandardCostsMap,
          getRateAnalysisRow: getRateAnalysisRowForElement,
        });
        factoryCost += c.elTotalCost;
        castVol += c.enteredVol;
      });

      const postProdCost = (rawPostProductionExpenses || []).reduce((sum: number, exp: any) => {
        const tag = extractExpenseOrderNo(exp);
        return tag && tankOrderTokensMatch(tag, opt.orderNo)
          ? sum + (Number(exp.amount) || 0)
          : sum;
      }, 0);

      const quoteVal = opt.matchedQuote
        ? Number(
            opt.matchedQuote.ex_factory_amount ||
            opt.matchedQuote.meta?.ex_factory_amount ||
            opt.matchedQuote.total_amount ||
            opt.matchedQuote.quote_amount ||
            0
          )
        : 0;
      const contractValue = opt.isStock ? 0 : (opt.contractValue || quoteVal || 0);
      const netProfit = contractValue - factoryCost - postProdCost;
      const marginPct = contractValue > 0 ? (netProfit / contractValue) * 100 : 0;

      return {
        ...opt,
        contractValue,
        totalCount: orderElements.length,
        castCount: castedElements.length,
        castVol,
        factoryCost,
        postProdCost,
        netProfit,
        marginPct,
      };
    });
  }, [
    isTankProject,
    tankOrderOptions,
    rawDbElements,
    dprs,
    projectRateRevisions,
    projectRawRates,
    calculatedGradeMaterialCosts,
    editingRateAnalysisRows,
    rawPostProductionExpenses,
  ]);

  const breakdownRows = useMemo(() => {
    return dashboardRows.rows.map(item => {
      const tenderVol = item.qty || 0;
      const actQty = item.actQty || 0;
      const pendingVol = item.unit === "CUM" ? Math.max(0, tenderVol - actQty) : 0;
      const billingRate = item.billingRate || 0;

      const estCostPerUnit = tenderVol > 0
        ? ((item.materialCost + (item.steelCost || 0) + (item.strandsCost || 0) + item.consumableCost + item.labourCost + (item.machineryCost || 0)) / tenderVol)
        : 0;

      const unitCostRate = actQty > 0 ? (item.totalActualCostForEl / actQty) : estCostPerUnit;
      const profitMargin = billingRate - unitCostRate;

      const earnedProfit = actQty > 0 ? item.actualProfit : 0;
      const pendingProfit = pendingVol * profitMargin;
      const totalProjectedProfit = earnedProfit + pendingProfit;
      const completionPct = tenderVol > 0 ? Math.min(100, (actQty / tenderVol) * 100) : 0;

      return {
        ...item,
        tenderVol,
        pendingVol,
        unitCostRate,
        profitMargin,
        earnedProfit,
        pendingProfit,
        totalProjectedProfit,
        completionPct
      };
    });
  }, [dashboardRows]);

  const breakdownCumItems = useMemo(() => {
    const validDbCategories = new Set(dbElements.map((el: any) => getElCategoryName(el).toLowerCase().trim()));
    return breakdownRows.filter(r => {
      if (r.unit !== "CUM") return false;
      if (dbElements.length > 0) {
        const rName = r.name.toLowerCase().trim();
        const matchesDb = validDbCategories.has(rName) || Array.from(validDbCategories).some(dbCat => isElementMatchToCategory(dbCat, r.name) || isElementMatchToCategory(r.name, dbCat));
        if (!matchesDb) return false;
      }
      return (r.tenderVol > 0 || r.actQty > 0 || r.pendingVol > 0);
    });
  }, [breakdownRows, dbElements]);

  const breakdownElementTabNames = useMemo(() => {
    return Array.from(new Set(breakdownCumItems.map(i => i.name)));
  }, [breakdownCumItems]);

  const filteredBreakdownCumItems = useMemo(() => {
    if (selectedBreakdownElementTab === "all") return breakdownCumItems;
    return breakdownCumItems.filter(item => item.name === selectedBreakdownElementTab);
  }, [breakdownCumItems, selectedBreakdownElementTab]);

  const breakdownLogisticsItem = useMemo(() => {
    return breakdownRows.find(r => r.name === "Logistics");
  }, [breakdownRows]);

  const breakdownErectionItem = useMemo(() => {
    return breakdownRows.find(r => r.name === "Erection");
  }, [breakdownRows]);

  const breakdownMiscItem = useMemo(() => {
    return breakdownRows.find(r => r.name === "Miscellaneous");
  }, [breakdownRows]);

  const breakdownOtherItems = useMemo(() => {
    return breakdownRows.filter(r => r.unit !== "CUM" && r.name !== "Logistics" && r.name !== "Erection" && r.name !== "Miscellaneous");
  }, [breakdownRows]);

  const breakdownProductionTotals = useMemo(() => {
    let tenderQty = 0;
    let actQty = 0;
    let pendingVol = 0;
    let basicAmount = 0;
    let gst = 0;
    let netAmount = 0;
    let concreteCost = 0;
    let steelCost = 0;
    let strandsCost = 0;
    let consumableCost = 0;
    let labourCost = 0;
    let machineryCost = 0;
    let totalCost = 0;
    let remainingCost = 0;
    let actualProfit = 0;
    let earnedProfit = 0;
    let pendingProfit = 0;
    let totalProjectedProfit = 0;

    filteredBreakdownCumItems.forEach(item => {
      tenderQty += item.tenderVol;
      actQty += item.actQty;
      pendingVol += item.pendingVol;
      basicAmount += item.basicAmount;
      gst += item.gst;
      netAmount += item.netAmount;
      concreteCost += item.actualConcreteCost;
      steelCost += item.actualSteelCost;
      strandsCost += item.actualStrandsCost;
      consumableCost += item.actualConsumableCost;
      labourCost += item.actualLabourCost;
      machineryCost += item.actualMachineryCost;
      totalCost += item.totalActualCostForEl;
      remainingCost += item.remainingCost;
      actualProfit += item.actualProfit;
      earnedProfit += item.earnedProfit;
      pendingProfit += item.pendingProfit;
      totalProjectedProfit += item.totalProjectedProfit;
    });

    return {
      tenderQty, actQty, pendingVol, basicAmount, gst, netAmount, concreteCost, steelCost, strandsCost, consumableCost, labourCost, machineryCost, totalCost, remainingCost, actualProfit, earnedProfit, pendingProfit, totalProjectedProfit
    };
  }, [filteredBreakdownCumItems]);

  const breakdownFinalTotals = useMemo(() => {
    let basicAmount = 0;
    let gst = 0;
    let netAmount = 0;
    let concreteCost = 0;
    let steelCost = 0;
    let strandsCost = 0;
    let consumableCost = 0;
    let labourCost = 0;
    let machineryCost = 0;
    let totalCost = 0;
    let remainingCost = 0;
    let actualProfit = 0;
    let earnedProfit = 0;
    let pendingProfit = 0;
    let totalProjectedProfit = 0;

    breakdownRows.forEach(item => {
      basicAmount += item.basicAmount;
      gst += item.gst;
      netAmount += item.netAmount;
      concreteCost += item.actualConcreteCost;
      steelCost += item.actualSteelCost;
      strandsCost += item.actualStrandsCost;
      consumableCost += item.actualConsumableCost;
      labourCost += item.actualLabourCost;
      machineryCost += item.actualMachineryCost;
      totalCost += item.totalActualCostForEl;
      remainingCost += item.remainingCost;
      actualProfit += item.actualProfit;
      earnedProfit += item.earnedProfit;
      pendingProfit += item.pendingProfit;
      totalProjectedProfit += item.totalProjectedProfit;
    });

    return {
      basicAmount, gst, netAmount, concreteCost, steelCost, strandsCost, consumableCost, labourCost, machineryCost, totalCost, remainingCost, actualProfit, earnedProfit, pendingProfit, totalProjectedProfit
    };
  }, [breakdownRows]);

  const totalPostProductionExpenses = useMemo(() => {
    return editingPostProductionExpenses.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
  }, [editingPostProductionExpenses]);

  const finalNetProfitAfterExpenses = useMemo(() => {
    const totalContract = dashboardRows.totals.totalTenderValue || 0;
    const totalFactoryCost = dashboardRows.totals.totalCastedCost || 0;
    return totalContract - totalFactoryCost - totalPostProductionExpenses;
  }, [dashboardRows.totals.totalTenderValue, dashboardRows.totals.totalCastedCost, totalPostProductionExpenses]);

  const castedPct = useMemo(() => {
    if (breakdownProductionTotals.tenderQty > 0) {
      return (breakdownProductionTotals.actQty / breakdownProductionTotals.tenderQty) * 100;
    }
    if (dashboardRows?.totals?.totalCount > 0) {
      return (dashboardRows.totals.castCount / dashboardRows.totals.totalCount) * 100;
    }
    return 0;
  }, [breakdownProductionTotals.tenderQty, breakdownProductionTotals.actQty, dashboardRows?.totals?.totalCount, dashboardRows?.totals?.castCount]);

  const dynamicPrecastFinalizedItems = useMemo(() => {
    return breakdownRows.map(row => {
      const id = `dynamic-fin-${row.id}`;
      const defaultQty = row.actQty;
      const defaultRate = defaultQty > 0 ? (row.totalActualCostForEl / defaultQty) : 0;

      const qty = finalizedOverrides[id]?.qty ?? defaultQty;
      const rate = finalizedOverrides[id]?.rate ?? defaultRate;

      return {
        id,
        name: `Precast ${row.name}`,
        unit: `Rs/${row.unit.toLowerCase()}`,
        qty,
        rate,
        category: "Production",
        isDynamic: true
      };
    });
  }, [breakdownRows, finalizedOverrides]);

  const finalizedProductionItems = useMemo(() => {
    const staticProduction = finalizedItems.filter(item => item.category === "Production");
    return [...dynamicPrecastFinalizedItems, ...staticProduction];
  }, [dynamicPrecastFinalizedItems, finalizedItems]);

  const finalizedProductionTotals = useMemo(() => {
    let amount = 0;
    finalizedProductionItems.forEach(item => {
      amount += item.qty * item.rate;
    });
    const perSqft = finalizedArea > 0 ? (amount / finalizedArea) : 0;
    return { amount, perSqft };
  }, [finalizedProductionItems, finalizedArea]);

  const totalBudgetA = useMemo(() => {
    const amount = manualTotalBudgetCost !== "" ? Number(manualTotalBudgetCost) : finalizedProductionTotals.amount;
    const perSqft = finalizedArea > 0 ? (amount / finalizedArea) : 0;
    return { amount, perSqft, isManual: manualTotalBudgetCost !== "" };
  }, [manualTotalBudgetCost, finalizedProductionTotals, finalizedArea]);

  const totalContractValueVal = useMemo(() => {
    const amount = dashboardRows.totals.totalTenderValue || 0;
    const perSqft = finalizedArea > 0 ? (amount / finalizedArea) : 0;
    return { amount, perSqft };
  }, [dashboardRows.totals.totalTenderValue, finalizedArea]);

  const netSurplusVal = useMemo(() => {
    // Net Surplus = Total Contract Value - Total Cost obtained from all the rows (finalizedProductionTotals)
    const amount = totalContractValueVal.amount - finalizedProductionTotals.amount;
    const perSqft = finalizedArea > 0 ? (amount / finalizedArea) : 0;
    return { amount, perSqft };
  }, [totalContractValueVal, finalizedProductionTotals, finalizedArea]);


  // Add a new row to Tender BOQ form
  const handleAddBOQLine = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLineName) {
      toast.error("Element Name is required.");
      return;
    }
    const newLine: BOQLine = {
      id: "boq-" + Math.random().toString(36).substr(2, 9),
      name: newLineName,
      unit: newLineUnit,
      qty: Number(newLineQty) || 0,
      billingRate: Number(newLineRate) || 0,
      netAmount: Number(newLineNetAmt) || 0,
      materialCost: Number(newLineConcreteCost) || 0,
      steelCost: Number(newLineSteelCost) || 0,
      strandsCost: Number(newLineStrandsCost) || 0,
      consumableCost: Number(newLineCon) || 0,
      labourCost: Number(newLineLab) || 0,
      machineryCost: Number(newLineMachineryCost) || 0
    };
    setEditingBOQ([...editingBOQ, newLine]);
    setNewLineName("");
    setNewLineQty("");
    setNewLineRate("");
    setNewLineNetAmt("");
    setNewLineConcreteCost("");
    setNewLineSteelCost("");
    setNewLineStrandsCost("");
    setNewLineCon("");
    setNewLineLab("");
    setNewLineMachineryCost("");
    toast.success("Line added to spreadsheet draft. Remember to Save!");
  };

  const handleCellChange = (id: string, field: keyof BOQLine, val: any) => {
    const updated = editingBOQ.map(item => {
      if (item.id === id) {
        const numVal = Number(val) || 0;
        return { ...item, [field]: numVal };
      }
      return item;
    });
    setEditingBOQ(updated);
  };

  const handleDeleteBOQLine = (id: string) => {
    if (confirm("Are you sure you want to remove this line from the tender BOQ?")) {
      setEditingBOQ(editingBOQ.filter(item => item.id !== id));
      toast.info("Line removed from draft.");
    }
  };

  return (
    <div className="min-h-screen bg-background text-foreground relative font-sans">
      <div
        className="absolute inset-0 pointer-events-none opacity-[0.03]"
        style={{
          backgroundImage: `
            linear-gradient(to right, #000 1px, transparent 1px),
            linear-gradient(to bottom, #000 1px, transparent 1px)
          `,
          backgroundSize: '20px 20px'
        }}
      />
      <div className="border-b border-border bg-card/60 backdrop-blur-sm px-4 py-2">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 flex-wrap">
            <Select value={selectedProjectCode || undefined} onValueChange={setSelectedProjectCode}>
              <SelectTrigger className="bg-card border-border h-8 font-semibold text-xs shadow-2xs w-[240px] sm:w-[320px]">
                <SelectValue placeholder="Select a project" />
              </SelectTrigger>
              <SelectContent>
                {projects.map((p: any) => (
                  <SelectItem key={p.id} value={p.project_code}>{p.project_name} ({p.project_code})</SelectItem>
                ))}
              </SelectContent>
            </Select>
            {isTankProject && (
              <Select value={selectedTankOrderNo} onValueChange={setSelectedTankOrderNo}>
                <SelectTrigger className="bg-card border-primary/40 h-8 font-semibold text-xs shadow-2xs w-[240px] sm:w-[320px]">
                  <SelectValue placeholder="Select Tank Sales Order" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">
                    All Tank Orders ({tankOrderOptions.filter((o) => !o.isStock).length} orders{tankOrderOptions.some((o) => o.isStock) ? " + Stock" : ""})
                  </SelectItem>
                  {tankOrderOptions.map((o) => (
                    <SelectItem key={o.id} value={o.orderNo}>
                      {o.isStock
                        ? `Yard Buffer Stock (${o.expectedPieces} pcs)`
                        : `Order #${o.orderNo} — ${o.clientName} (${o.productSummary})`}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            {selectedTankOrder && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-primary/10 text-primary border border-primary/25 text-xs font-mono font-semibold">
                <Package className="h-3.5 w-3.5" />
                {selectedTankOrder.isStock ? "Yard Buffer Stock" : `Order #${selectedTankOrder.orderNo}`}
              </span>
            )}
            {linkedSalesQuote && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/25 text-xs font-mono font-semibold">
                <Check className="h-3.5 w-3.5 text-emerald-600" /> Linked Quote: <strong>{linkedSalesQuote.quote_no || "QT-REF"}</strong>
              </span>
            )}
          </div>

          {selectedProjectCode && (
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={handleOpenRateRevisionModal}
                className="h-8 px-3 font-mono text-xs font-semibold border-border hover:bg-muted/50 shadow-2xs"
              >
                <Settings className="w-3.5 h-3.5 mr-1.5 text-primary" /> Revised PO Rates ({projectRateRevisions.length})
              </Button>
            </div>
          )}
        </div>
      </div>

      <div className="p-4 w-full space-y-4 relative z-10">
        {!selectedProjectCode ? (
          <div className="text-center py-16 bg-card border border-border rounded-sm shadow-2xs space-y-3">
            <Layers className="h-10 w-10 text-muted-foreground/60 mx-auto" />
            <div>
              <h3 className="text-sm font-bold text-foreground uppercase tracking-wider font-mono text-primary">No Project Selected</h3>
              <p className="text-xs text-muted-foreground max-w-sm mx-auto mt-1">
                Please select a project reference from the top dropdown to query tender BOQs, concrete pours, and logistics spends.
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
              <TabsList className="bg-card/80 p-0.5 border border-border rounded-sm flex flex-nowrap overflow-x-auto scrollbar-none gap-1 w-full max-w-full shadow-2xs justify-start">
                <TabsTrigger value="dashboard" className="h-7.5 text-[11px] font-semibold uppercase tracking-wider flex items-center justify-center gap-1.5 px-2.5 shrink-0 whitespace-nowrap"><TrendingUp className="w-3.5 h-3.5" /> Financial Dashboard</TabsTrigger>
                <TabsTrigger value="breakdown" className="h-7.5 text-[11px] font-semibold uppercase tracking-wider flex items-center justify-center gap-1.5 px-2.5 shrink-0 whitespace-nowrap"><Layers className="w-3.5 h-3.5" /> Breakdown</TabsTrigger>
                <TabsTrigger value="post-production-expenses" className="h-7.5 text-[11px] font-semibold uppercase tracking-wider flex items-center justify-center gap-1.5 px-2.5 shrink-0 whitespace-nowrap"><Truck className="w-3.5 h-3.5" /> Post-Production Expenses</TabsTrigger>
              </TabsList>

              {/* DASHBOARD TAB */}
              <TabsContent value="dashboard" className="space-y-4">

                {/* Tank Sales Orders Overview / Active Order Banner */}
                {isTankProject && tankOrderSummaries.length > 0 && selectedTankOrderNo === "ALL" && (
                  <div className="bg-card border border-border rounded-sm shadow-2xs overflow-hidden">
                    <div className="px-3.5 py-2.5 bg-muted/30 border-b border-border flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Layers className="w-4 h-4 text-primary" />
                        <h4 className="font-bold text-xs uppercase text-foreground tracking-wider font-mono">
                          Tank Sales Orders — Profit & Loss Breakdown ({tankOrderSummaries.filter((o) => !o.isStock).length} Orders)
                        </h4>
                      </div>
                      <span className="text-[11px] text-muted-foreground font-sans">
                        Click any Sales Order to isolate its exact Tender, Cost, Post-Production Expenses & Net Profit
                      </span>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs text-left border-collapse font-mono">
                        <thead>
                          <tr className="bg-muted/40 border-b border-border text-[10px] uppercase tracking-wider text-muted-foreground">
                            <th className="px-3 py-2 font-bold">Order #</th>
                            <th className="px-3 py-2 font-bold font-sans">Client</th>
                            <th className="px-3 py-2 font-bold font-sans">Tank / Product</th>
                            <th className="px-3 py-2 font-bold text-center">Cast Progress</th>
                            <th className="px-3 py-2 font-bold text-right">Contract Value</th>
                            <th className="px-3 py-2 font-bold text-right">Factory Cost</th>
                            <th className="px-3 py-2 font-bold text-right">Post-Prod</th>
                            <th className="px-3 py-2 font-bold text-right">Net Profit</th>
                            <th className="px-3 py-2 font-bold text-center w-[110px]">Scope</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border/70">
                          {tankOrderSummaries.map((o) => {
                            const orderProfitable = o.netProfit >= 0;
                            const pcsLabel = o.totalCount > 0
                              ? `${o.castCount} / ${o.totalCount} pcs`
                              : (o.expectedPieces > 0 ? `0 / ${o.expectedPieces} ordered` : "0 pcs");
                            return (
                              <tr
                                key={o.id}
                                onClick={() => setSelectedTankOrderNo(o.orderNo)}
                                className="hover:bg-primary/5 transition-colors cursor-pointer group"
                              >
                                <td className="px-3 py-2 font-bold text-primary whitespace-nowrap">
                                  {o.isStock ? "STOCK (Yard)" : `Order #${o.orderNo}`}
                                  {o.quotationNo && (
                                    <div className="text-[10px] font-normal text-muted-foreground">{o.quotationNo}</div>
                                  )}
                                </td>
                                <td className="px-3 py-2 font-sans font-semibold text-foreground">{o.clientName}</td>
                                <td className="px-3 py-2 font-sans text-muted-foreground max-w-[240px] truncate" title={o.productSummary}>
                                  {o.productSummary}
                                </td>
                                <td className="px-3 py-2 text-center whitespace-nowrap">
                                  <span className="px-2 py-0.5 rounded bg-muted text-foreground text-[10px] font-bold">
                                    {pcsLabel}
                                  </span>
                                </td>
                                <td className="px-3 py-2 text-right font-semibold text-foreground whitespace-nowrap">
                                  {o.isStock ? "—" : formatINR(o.contractValue)}
                                </td>
                                <td className="px-3 py-2 text-right font-semibold text-rose-600 dark:text-rose-400 whitespace-nowrap">
                                  {formatINR(o.factoryCost)}
                                </td>
                                <td className="px-3 py-2 text-right font-semibold text-purple-600 dark:text-purple-400 whitespace-nowrap">
                                  {formatINR(o.postProdCost)}
                                </td>
                                <td className="px-3 py-2 text-right font-bold whitespace-nowrap">
                                  <span className={orderProfitable ? "text-emerald-600 dark:text-emerald-400" : "text-destructive"}>
                                    {formatINR(o.netProfit)}
                                  </span>
                                  {!o.isStock && o.contractValue > 0 && (
                                    <span className={`ml-1.5 text-[10px] px-1.5 py-0.5 rounded ${orderProfitable ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300" : "bg-destructive/10 text-destructive"}`}>
                                      {o.marginPct.toFixed(1)}%
                                    </span>
                                  )}
                                </td>
                                <td className="px-3 py-2 text-center">
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setSelectedTankOrderNo(o.orderNo);
                                    }}
                                    className="h-6 px-2 text-[10px] font-mono uppercase tracking-wider group-hover:bg-primary group-hover:text-primary-foreground"
                                  >
                                    View P&L
                                  </Button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {isTankProject && selectedTankOrder && (
                  <div className="bg-primary/5 border border-primary/25 rounded-sm p-2.5 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center flex-wrap gap-2 text-xs">
                      <span className="font-mono text-[10px] font-bold bg-primary text-primary-foreground px-2 py-0.5 rounded uppercase">
                        {selectedTankOrder.isStock ? "Buffer Stock" : `Sales Order #${selectedTankOrder.orderNo}`}
                      </span>
                      <span className="font-bold text-foreground">{selectedTankOrder.clientName}</span>
                      <span className="text-muted-foreground">—</span>
                      <span className="text-muted-foreground font-medium">{selectedTankOrder.productSummary}</span>
                      {selectedTankOrder.quotationNo && (
                        <span className="font-mono text-[10px] text-muted-foreground border border-border rounded px-1.5 py-0.5 bg-card">
                          Quote: {selectedTankOrder.quotationNo}
                        </span>
                      )}
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setSelectedTankOrderNo("ALL")}
                      className="h-7 px-2.5 text-[10px] font-mono uppercase tracking-wider font-bold self-start sm:self-auto"
                    >
                      All Tank Orders
                    </Button>
                  </div>
                )}

                {/* Linked Sales Quotation Commercial Baseline Strip */}
                {linkedSalesQuote && (
                  <div className="bg-card border border-emerald-500/30 rounded-sm p-2.5 shadow-2xs">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div className="flex items-center flex-wrap gap-2 text-xs">
                        <span className="font-mono text-[10px] font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 px-2 py-0.5 rounded border border-emerald-500/30">
                          {linkedSalesQuote.quote_no || "QT-REF"}
                        </span>
                        <span className="font-bold text-foreground">
                          {linkedSalesQuote.customer_name}
                        </span>
                        <span className="text-muted-foreground">—</span>
                        <span className="text-muted-foreground font-medium">{linkedSalesQuote.product_name}</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-[10px] font-semibold text-muted-foreground uppercase">Scope:</span>
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase bg-emerald-600 text-white dark:bg-emerald-500 dark:text-slate-950">
                          {linkedSalesQuote.quotation_type || "EX_FACTORY"}
                        </span>
                      </div>
                    </div>
                  </div>
                )}

                {/* ── HERO STAT CARDS (COMPACT & MATCHING THEME) ── */}
                {(() => {
                  const factoryCost = dashboardRows.totals.totalCastedCost;
                  const totalSpent = factoryCost + totalPostProductionExpenses;
                  const totalTender = dashboardRows.totals.totalTenderValue;
                  const spentPct = totalTender > 0 ? (totalSpent / totalTender) * 100 : 0;
                  const totalCount = dashboardRows.totals.totalCount;
                  const castCount = dashboardRows.totals.castCount;
                  const pendingCount = dashboardRows.totals.pendingCount;
                  const completedPct = totalCount > 0 ? (castCount / totalCount) * 100 : 0;
                  const profitMarginPct = totalTender > 0 ? (finalNetProfitAfterExpenses / totalTender) * 100 : 0;
                  const isProfitable = finalNetProfitAfterExpenses >= 0;
                  const postProdCount = editingPostProductionExpenses.length;

                  return (
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-2.5">
                      {/* CARD 1: Contract / PO Value */}
                      <div className="border border-border border-l-2 border-l-primary bg-card rounded-sm p-3 flex flex-col justify-between shadow-2xs">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-semibold uppercase tracking-[0.15em] text-muted-foreground mono leading-tight">
                            {selectedTankOrder
                              ? (selectedTankOrder.isStock ? "Buffer Stock Value" : "Order Contract Value")
                              : (linkedSalesQuote ? "Quoted PO Value" : (isTankProject ? "Total Orders Contract" : "Tender Contract"))}
                          </span>
                          <Wallet className="w-3.5 h-3.5 text-primary opacity-80" />
                        </div>
                        <div className="mt-1.5 text-base sm:text-lg font-bold text-foreground font-mono tracking-tight">
                          {formatINR(totalTender)}
                        </div>
                        <div className="mt-1 flex items-center justify-between text-[10px] text-muted-foreground mono pt-1 border-t border-border/40">
                          <span>Remaining:</span>
                          <span className="font-bold text-emerald-600 dark:text-emerald-400">{formatINR(dashboardRows.totals.remainingTenderBalance)}</span>
                        </div>
                      </div>

                      {/* CARD 2: Total Incurred Cost */}
                      <div className="border border-border border-l-2 border-l-rose-500 bg-card rounded-sm p-3 flex flex-col justify-between shadow-2xs">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-semibold uppercase tracking-[0.15em] text-muted-foreground mono leading-tight">
                            Factory Cast Cost
                          </span>
                          <TrendingDown className="w-3.5 h-3.5 text-rose-500 opacity-80" />
                        </div>
                        <div className="mt-1.5 text-base sm:text-lg font-bold text-rose-600 dark:text-rose-400 font-mono tracking-tight">
                          {formatINR(factoryCost)}
                        </div>
                        <div className="mt-1 flex items-center justify-between text-[10px] text-muted-foreground mono pt-1 border-t border-border/40">
                          <span>Budget Consumed:</span>
                          <span className="font-bold text-foreground">{spentPct.toFixed(1)}%</span>
                        </div>
                      </div>

                      {/* CARD 3: Post-Production Expenses (Single Card with Click to View Breakdown) */}
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() => setIsPostProdBreakdownOpen(true)}
                        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') setIsPostProdBreakdownOpen(true); }}
                        className="border border-border border-l-2 border-l-purple-500 hover:border-purple-400/80 bg-card rounded-sm p-3 flex flex-col justify-between shadow-2xs cursor-pointer transition-all duration-150 group hover:shadow-sm"
                        title="Click to view itemized Post-Production Expenses breakdown"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-semibold uppercase tracking-[0.15em] text-muted-foreground mono leading-tight group-hover:text-purple-600 dark:group-hover:text-purple-400 flex items-center gap-1">
                            Post-Production
                            <Eye className="w-3 h-3 opacity-0 group-hover:opacity-100 text-purple-600 dark:text-purple-400 transition-opacity" />
                          </span>
                          <Truck className="w-3.5 h-3.5 text-purple-500 opacity-80 group-hover:scale-110 transition-transform" />
                        </div>
                        <div className="mt-1.5 text-base sm:text-lg font-bold text-purple-600 dark:text-purple-400 font-mono tracking-tight flex items-baseline justify-between">
                          <span>{formatINR(totalPostProductionExpenses)}</span>
                          <span className="text-[10px] font-medium bg-purple-100 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 px-1.5 py-0.5 rounded border border-purple-300 dark:border-purple-800">
                            {postProdCount} line{postProdCount !== 1 ? "s" : ""}
                          </span>
                        </div>
                        <div className="mt-1 flex items-center justify-between text-[10px] text-muted-foreground mono pt-1 border-t border-border/40">
                          <span className="text-purple-600 dark:text-purple-400 font-semibold group-hover:underline flex items-center gap-0.5">
                            View Split-up <ArrowRight className="w-2.5 h-2.5" />
                          </span>
                          <span className="text-[9px] text-muted-foreground">Click for details</span>
                        </div>
                      </div>

                      {/* CARD 4: Final Projected Net Profit */}
                      <div className={`border border-border border-l-2 ${isProfitable ? 'border-l-emerald-500' : 'border-l-destructive'} bg-card rounded-sm p-3 flex flex-col justify-between shadow-2xs`}>
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-semibold uppercase tracking-[0.15em] text-muted-foreground mono leading-tight">
                            Final Net Profit
                          </span>
                          <TrendingUp className={`w-3.5 h-3.5 ${isProfitable ? 'text-emerald-600 dark:text-emerald-400' : 'text-destructive'} opacity-80`} />
                        </div>
                        <div className={`mt-1.5 text-base sm:text-lg font-bold font-mono tracking-tight ${isProfitable ? 'text-emerald-600 dark:text-emerald-400' : 'text-destructive'}`}>
                          {formatINR(finalNetProfitAfterExpenses)}
                        </div>
                        <div className="mt-1 flex items-center justify-between text-[10px] text-muted-foreground mono pt-1 border-t border-border/40">
                          <span>Profit Margin:</span>
                          <span className={`font-bold ${isProfitable ? 'text-emerald-600 dark:text-emerald-400' : 'text-destructive'}`}>{profitMarginPct.toFixed(1)}%</span>
                        </div>
                      </div>

                      {/* CARD 5: Physical Production Status */}
                      <div className="border border-border border-l-2 border-l-amber-500 bg-card rounded-sm p-3 flex flex-col justify-between shadow-2xs">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-semibold uppercase tracking-[0.15em] text-muted-foreground mono leading-tight">
                            Casting Completion
                          </span>
                          <Box className="w-3.5 h-3.5 text-amber-500 opacity-80" />
                        </div>
                        <div className="mt-1.5 text-base sm:text-lg font-bold text-foreground font-mono tracking-tight flex items-baseline justify-between">
                          <span>{castCount} <span className="text-xs font-normal text-muted-foreground">/ {totalCount} pcs</span></span>
                          <span className="text-xs text-amber-600 dark:text-amber-400 font-bold">{completedPct.toFixed(1)}%</span>
                        </div>
                        <div className="mt-1 flex items-center justify-between text-[10px] text-muted-foreground mono pt-1 border-t border-border/40">
                          <span>Casted: <strong className="text-emerald-600 dark:text-emerald-400">{castCount}</strong></span>
                          <span>Yet to Cast: <strong className="text-amber-600 dark:text-amber-400">{pendingCount}</strong></span>
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {/* ── PRODUCTION & COSTING PERFORMANCE SNAPSHOT ── */}
                <div className="bg-card border border-border rounded-sm shadow-2xs overflow-hidden p-3.5 space-y-3">
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-border pb-2.5 -mx-3.5 -mt-3.5 p-3 bg-muted/20">
                    <div className="flex items-center gap-2">
                      <TrendingUp className="w-4 h-4 text-primary" />
                      <h4 className="font-bold text-xs uppercase text-foreground tracking-wider font-mono">
                        Production & Costing Performance Snapshot
                      </h4>
                    </div>

                    {/* Filter Type & Controls */}
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="flex items-center gap-1.5">
                        <Label className="text-[9px] uppercase font-bold text-muted-foreground tracking-wider font-mono shrink-0">Timeframe:</Label>
                        <Select value={perfFilterType} onValueChange={(val: any) => setPerfFilterType(val)}>
                          <SelectTrigger className="h-7 text-xs bg-card min-w-[120px]">
                            <SelectValue placeholder="Select Filter" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="overall">Overall Project</SelectItem>
                            <SelectItem value="date">Specific Date</SelectItem>
                            <SelectItem value="range">Date Range</SelectItem>
                            <SelectItem value="monthly">Monthly</SelectItem>
                            <SelectItem value="yearly">Yearly</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>

                      {/* Contextual Inputs */}
                      {perfFilterType === "date" && (
                        <Input
                          type="date"
                          className="h-7 text-xs bg-card w-[130px]"
                          value={perfFilterDate}
                          onChange={(e) => setPerfFilterDate(e.target.value)}
                        />
                      )}

                      {perfFilterType === "range" && (
                        <div className="flex items-center gap-1">
                          <Input
                            type="date"
                            className="h-7 text-xs bg-card w-[120px]"
                            value={perfFilterStart}
                            onChange={(e) => setPerfFilterStart(e.target.value)}
                          />
                          <span className="text-muted-foreground text-[10px] font-bold">to</span>
                          <Input
                            type="date"
                            className="h-7 text-xs bg-card w-[120px]"
                            value={perfFilterEnd}
                            onChange={(e) => setPerfFilterEnd(e.target.value)}
                          />
                        </div>
                      )}

                      {perfFilterType === "monthly" && (
                        <Input
                          type="month"
                          className="h-7 text-xs bg-card w-[130px]"
                          value={perfFilterMonth}
                          onChange={(e) => setPerfFilterMonth(e.target.value)}
                        />
                      )}

                      {perfFilterType === "yearly" && (
                        <Select value={perfFilterYear} onValueChange={setPerfFilterYear}>
                          <SelectTrigger className="h-7 text-xs bg-card w-[100px]">
                            <SelectValue placeholder="Select Year" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="2024">2024</SelectItem>
                            <SelectItem value="2025">2025</SelectItem>
                            <SelectItem value="2026">2026</SelectItem>
                            <SelectItem value="2027">2027</SelectItem>
                          </SelectContent>
                        </Select>
                      )}
                    </div>
                  </div>

                  {/* Performance Table */}
                  <div className="overflow-x-auto border border-border rounded-lg shadow-xs mt-2">
                    <table className="w-full text-xs text-left whitespace-nowrap">
                      <thead className="bg-muted/60 border-b border-border uppercase tracking-wider mono text-[10px] text-muted-foreground font-semibold">
                        <tr>
                          <th className="px-4 py-3">Element Type</th>
                          <th className="px-4 py-3 text-right">Volume (CUM)</th>
                          <th className="px-4 py-3 text-right">Material Cost</th>
                          <th className="px-4 py-3 text-right">Consumable Cost</th>
                          <th className="px-4 py-3 text-right">Labour Cost</th>
                          <th className="px-4 py-3 text-right">Machinery Cost</th>
                          <th className="px-4 py-3 text-right text-foreground font-bold">Total Cost</th>
                          <th className="px-4 py-3 text-right">Net Profit</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/60">
                        {dashboardRows.performance.perfByElement.map((item: any, idx: number) => (
                          <tr key={idx} className="hover:bg-muted/30 transition-colors">
                            <td className="px-4 py-2.5 font-bold text-foreground uppercase tracking-wide flex items-center gap-1.5">
                              <span className="w-2 h-2 rounded-full bg-primary/70 shrink-0"></span>
                              <span className="text-primary">{item.name}</span>
                            </td>
                            <td className="px-4 py-2.5 font-mono text-right font-medium">{item.vol.toFixed(2)}</td>
                            <td className="px-4 py-2.5 font-mono text-right">
                              <button
                                type="button"
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-mono text-xs font-semibold text-foreground hover:bg-primary/10 hover:text-primary transition-all duration-150 border border-transparent hover:border-primary/20 cursor-pointer group"
                                onClick={() => setSelectedBreakdown({
                                  title: item.name,
                                  vol: item.vol,
                                  concreteCost: item.concreteCost,
                                  steelKg: item.steelKg,
                                  steelCost: item.steelCost,
                                  strandsKg: item.strandsKg,
                                  strandsCost: item.strandsCost,
                                  consumableCost: item.consumableCost
                                })}
                                title="Click to view material breakdown (Concrete, Steel, Strands)"
                              >
                                <span>{formatINR(item.material)}</span>
                                <Eye className="w-3 h-3 opacity-0 group-hover:opacity-100 transition-opacity text-primary" />
                              </button>
                            </td>
                            <td className="px-4 py-2.5 font-mono text-right font-medium text-slate-700 dark:text-slate-300">
                              {formatINR(item.consumableCost)}
                            </td>
                            <td className="px-4 py-2.5 font-mono text-right">
                              <button
                                type="button"
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-mono text-xs font-semibold text-foreground hover:bg-primary/10 hover:text-primary transition-all duration-150 border border-transparent hover:border-primary/20 cursor-pointer group"
                                onClick={() => setSelectedLabourBreakdown({
                                  title: item.name,
                                  vol: item.vol,
                                  stdLabourCost: item.stdLabourCost,
                                  nsLabourCost: item.nsLabourCost,
                                  labourCost: item.labour,
                                  mouldLabCost: item.mouldLabCost,
                                  steelLabCost: item.steelLabCost,
                                  concLabCost: item.concLabCost,
                                  steelKg: item.steelKg
                                })}
                                title="Click to view labour breakdown"
                              >
                                <span>{formatINR(item.labour)}</span>
                                <Eye className="w-3 h-3 opacity-0 group-hover:opacity-100 transition-opacity text-primary" />
                              </button>
                            </td>
                            <td className="px-4 py-2.5 font-mono text-right text-muted-foreground">{formatINR(item.machinery)}</td>
                            <td className="px-4 py-2.5 font-mono text-right font-bold text-rose-600 dark:text-rose-400">
                              {formatINR(item.totalCost)}
                            </td>
                            <td className="px-4 py-2.5 font-mono text-right">
                              <span className={`inline-block px-2 py-0.5 rounded-md font-bold text-xs ${item.profit >= 0 ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20' : 'bg-destructive/10 text-destructive border border-destructive/20'}`}>
                                {formatINR(item.profit)}
                              </span>
                            </td>
                          </tr>
                        ))}
                        {dashboardRows.performance.perfByElement.length === 0 && (
                          <tr>
                            <td colSpan={8} className="px-4 py-8 text-center text-muted-foreground text-xs">
                              No performance data recorded for this timeframe.
                            </td>
                          </tr>
                        )}
                        <tr className="bg-muted/40 border-t-2 border-border font-bold">
                          <td className="px-4 py-3 uppercase tracking-wider text-[11px] font-mono text-foreground flex items-center gap-1.5">
                            <Sparkles className="w-3.5 h-3.5 text-primary" />
                            <span>Total Snapshot</span>
                          </td>
                          <td className="px-4 py-3 font-mono text-right text-primary font-bold text-sm">{dashboardRows.performance.perfVol.toFixed(2)}</td>
                          <td className="px-4 py-3 font-mono text-right">
                            <button
                              type="button"
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-mono text-xs font-bold text-primary hover:bg-primary/20 transition-all duration-150 border border-primary/30 cursor-pointer group"
                              onClick={() => setSelectedBreakdown({
                                title: "Total Snapshot",
                                vol: dashboardRows.performance.perfVol,
                                concreteCost: dashboardRows.performance.totalPerfConcreteCost,
                                steelKg: dashboardRows.performance.totalPerfSteelKg,
                                steelCost: dashboardRows.performance.totalPerfSteelCost,
                                strandsKg: dashboardRows.performance.totalPerfStrandsKg,
                                strandsCost: dashboardRows.performance.totalPerfStrandsCost,
                                consumableCost: dashboardRows.performance.totalPerfConsumableCost
                              })}
                              title="Click to view total material breakdown"
                            >
                              <span>{formatINR(dashboardRows.performance.perfMaterialCost)}</span>
                              <Eye className="w-3.5 h-3.5 text-primary" />
                            </button>
                          </td>
                          <td className="px-4 py-3 font-mono text-right font-bold text-slate-700 dark:text-slate-300">
                            {formatINR(dashboardRows.performance.perfConsumableCost)}
                          </td>
                          <td className="px-4 py-3 font-mono text-right">
                            <button
                              type="button"
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md font-mono text-xs font-bold text-primary hover:bg-primary/20 transition-all duration-150 border border-primary/30 cursor-pointer group"
                              onClick={() => setSelectedLabourBreakdown({
                                title: "Total Snapshot",
                                vol: dashboardRows.performance.perfVol,
                                stdLabourCost: dashboardRows.performance.totalPerfStdLabourCost,
                                nsLabourCost: dashboardRows.performance.totalPerfNSLabourCost,
                                labourCost: dashboardRows.performance.perfLabourCost,
                                mouldLabCost: dashboardRows.performance.totalPerfMouldLabCost,
                                steelLabCost: dashboardRows.performance.totalPerfSteelLabCost,
                                concLabCost: dashboardRows.performance.totalPerfConcLabCost,
                                steelKg: dashboardRows.performance.totalPerfSteelKg
                              })}
                              title="Click to view total labour breakdown"
                            >
                              <span>{formatINR(dashboardRows.performance.perfLabourCost)}</span>
                              <Eye className="w-3.5 h-3.5 text-primary" />
                            </button>
                          </td>
                          <td className="px-4 py-3 font-mono text-right font-bold text-foreground">{formatINR(dashboardRows.performance.perfMachineryCost)}</td>
                          <td className="px-4 py-3 font-mono text-right font-bold text-rose-600 dark:text-rose-400 text-sm">
                            {formatINR(dashboardRows.performance.perfTotalCost)}
                          </td>
                          <td className="px-4 py-3 font-mono text-right">
                            <span className={`inline-block px-2.5 py-1 rounded-md font-bold text-xs ${dashboardRows.performance.perfProfit >= 0 ? 'bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30' : 'bg-destructive/20 text-destructive border border-destructive/30'}`}>
                              {formatINR(dashboardRows.performance.perfProfit)}
                            </span>
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>
              </TabsContent>

              {/* ── RAW MATERIAL AND DESIGN MIX TAB ── */}
              <TabsContent value="raw-material-design-mix" className="space-y-6">
                <div className="bg-card border border-border rounded-sm shadow-sm p-4 space-y-6">
                  <div className="flex justify-between items-center flex-wrap gap-4 border-b border-border pb-4">
                    <div>
                      <h3 className="font-bold text-sm uppercase text-foreground tracking-wider font-mono flex items-center gap-2">
                        <Layers className="w-4 h-4 text-primary" /> Raw Material & Design Mix Rates - <span className="text-primary">{selectedProject?.project_name || selectedProjectCode}</span>
                      </h3>
                      <p className="text-[11px] text-muted-foreground mt-0.5 font-sans">
                        Configure project-specific raw material unit rates and concrete mix consumption proportions. Rates vary between projects.
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <Button variant="outline" size="sm" onClick={handleResetRawMaterialDefaults} className="h-8 font-mono text-[10px] uppercase tracking-wider font-bold border-amber-400/40 text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/30">
                        <RefreshCw className="w-3.5 h-3.5 mr-1" /> Reset Defaults
                      </Button>
                      <Button size="sm" onClick={() => saveRawMaterialAndMixMutation.mutate()} disabled={saveRawMaterialAndMixMutation.isPending} className="h-8 font-mono text-[10px] uppercase tracking-wider font-bold bg-primary hover:bg-primary/90 text-white">
                        <Save className="w-3.5 h-3.5 mr-1" /> {saveRawMaterialAndMixMutation.isPending ? "Saving..." : "Save Rates & Design Mix"}
                      </Button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                    {/* Table 1: Raw Material Rates */}
                    <div className="lg:col-span-5 border border-border rounded-md overflow-hidden bg-background">
                      <div className="p-3 bg-muted/40 border-b border-border flex justify-between items-center">
                        <h4 className="font-bold text-xs uppercase text-foreground tracking-wider font-mono">
                          Raw Material & Activity Rates
                        </h4>
                        <Button variant="outline" size="sm" onClick={handleAddRawRateRow} className="h-7 text-[10px] px-2 font-mono uppercase font-bold">
                          <Plus className="w-3 h-3 mr-1" /> Add Item
                        </Button>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs text-left border-collapse font-mono">
                          <thead>
                            <tr className="bg-amber-100/60 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 border-b border-amber-200 dark:border-amber-900 uppercase tracking-wider text-[11px] font-bold">
                              <th className="px-3 py-2 border-r border-border font-sans">Item</th>
                              <th className="px-3 py-2 border-r border-border text-center w-[70px]">Unit</th>
                              <th className="px-3 py-2 border-r border-border text-right text-red-600 dark:text-red-400 w-[120px]">Rates (₹)</th>
                              <th className="px-3 py-2 text-center w-[50px]">Action</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border">
                            {projectRawRates.map((row) => (
                              <tr key={row.id} className="hover:bg-muted/30 transition-colors">
                                <td className="p-0 border-r border-border font-sans font-medium text-foreground">
                                  <Input
                                    value={row.item}
                                    onChange={(e) => handleRawRateCellChange(row.id, "item", e.target.value)}
                                    className="w-full h-8 px-2.5 text-xs border-0 rounded-none focus-visible:ring-1 focus-visible:ring-primary focus:outline-none bg-transparent font-sans font-medium"
                                  />
                                </td>
                                <td className="p-0 border-r border-border">
                                  <Input
                                    value={row.unit}
                                    onChange={(e) => handleRawRateCellChange(row.id, "unit", e.target.value)}
                                    className="w-full h-8 px-2 text-xs border-0 rounded-none focus-visible:ring-1 focus-visible:ring-primary focus:outline-none bg-transparent text-center font-mono text-muted-foreground"
                                  />
                                </td>
                                <td className="p-0 border-r border-border">
                                  <Input
                                    type="number"
                                    value={row.rate || ""}
                                    onChange={(e) => handleRawRateCellChange(row.id, "rate", e.target.value)}
                                    className="w-full h-8 px-2.5 text-xs border-0 rounded-none focus-visible:ring-1 focus-visible:ring-primary focus:outline-none bg-transparent text-right font-mono font-bold text-red-600 dark:text-red-400"
                                  />
                                </td>
                                <td className="p-0 text-center">
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    onClick={() => handleDeleteRawRateRow(row.id)}
                                    className="h-7 w-7 text-muted-foreground hover:text-red-600 dark:hover:text-red-400 rounded-none mx-auto"
                                  >
                                    <Trash2 className="w-3.5 h-3.5 text-red-600 dark:text-red-400" />
                                  </Button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    {/* Table 2: Design Mix Proportions Matrix */}
                    <div className="lg:col-span-7 border border-border rounded-md overflow-hidden bg-background">
                      <div className="p-3 bg-muted/40 border-b border-border flex justify-between items-center">
                        <h4 className="font-bold text-xs uppercase text-foreground tracking-wider font-mono">
                          Design Mix Proportions (per m³)
                        </h4>
                        <Button variant="outline" size="sm" onClick={handleAddDesignMixPropRow} className="h-7 text-[10px] px-2 font-mono uppercase font-bold">
                          <Plus className="w-3 h-3 mr-1" /> Add Material
                        </Button>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs text-left border-collapse font-mono">
                          <thead>
                            <tr className="bg-amber-100/60 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 border-b border-amber-200 dark:border-amber-900 uppercase tracking-wider text-[11px] font-bold">
                              <th className="px-3 py-2 border-r border-border font-sans">Raw materials</th>
                              <th className="px-3 py-2 border-r border-border text-center w-[60px]">Unit</th>
                              {DEFAULT_MIX_GRADES.map(grade => (
                                <th key={grade} className="px-3 py-2 border-r border-border text-center w-[85px]">{grade}</th>
                              ))}
                              <th className="px-3 py-2 text-center w-[45px]">Action</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border">
                            {projectDesignMixProportions.map((row) => (
                              <tr key={row.id} className="hover:bg-muted/30 transition-colors">
                                <td className="p-0 border-r border-border font-sans font-medium text-foreground">
                                  <Input
                                    value={row.item}
                                    onChange={(e) => handleDesignMixPropCellChange(row.id, "item", e.target.value)}
                                    className="w-full h-8 px-2.5 text-xs border-0 rounded-none focus-visible:ring-1 focus-visible:ring-primary focus:outline-none bg-transparent font-sans font-semibold"
                                  />
                                </td>
                                <td className="p-0 border-r border-border">
                                  <Input
                                    value={row.unit}
                                    onChange={(e) => handleDesignMixPropCellChange(row.id, "unit", e.target.value)}
                                    className="w-full h-8 px-1.5 text-xs border-0 rounded-none focus-visible:ring-1 focus-visible:ring-primary focus:outline-none bg-transparent text-center font-mono text-muted-foreground"
                                  />
                                </td>
                                {DEFAULT_MIX_GRADES.map(grade => (
                                  <td key={grade} className="p-0 border-r border-border">
                                    <Input
                                      type="number"
                                      step="any"
                                      value={row.grades[grade] !== undefined && row.grades[grade] !== 0 ? row.grades[grade] : ""}
                                      placeholder="-"
                                      onChange={(e) => handleDesignMixPropCellChange(row.id, grade, e.target.value)}
                                      className="w-full h-8 px-2 text-xs border-0 rounded-none focus-visible:ring-1 focus-visible:ring-primary focus:outline-none bg-transparent text-right font-mono font-medium"
                                    />
                                  </td>
                                ))}
                                <td className="p-0 text-center">
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    onClick={() => handleDeleteDesignMixPropRow(row.id)}
                                    className="h-7 w-7 text-muted-foreground hover:text-red-600 dark:hover:text-red-400 rounded-none mx-auto"
                                  >
                                    <Trash2 className="w-3.5 h-3.5 text-red-600 dark:text-red-400" />
                                  </Button>
                                </td>
                              </tr>
                            ))}

                            {/* Summary calculated row */}
                            <tr className="bg-slate-100 dark:bg-slate-800 font-bold border-t-2 border-border text-foreground">
                              <td className="px-3 py-2 border-r border-border font-sans uppercase tracking-wider text-xs">Calculated Mat Cost (₹/m³)</td>
                              <td className="px-3 py-2 border-r border-border text-center text-muted-foreground">-</td>
                              {DEFAULT_MIX_GRADES.map(grade => {
                                const amt = calculatedGradeMaterialCosts[grade] || 0;
                                return (
                                  <td key={grade} className="px-3 py-2 border-r border-border text-right text-primary font-bold text-xs bg-yellow-50 dark:bg-yellow-950/30">
                                    {amt > 0 ? amt.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "-"}
                                  </td>
                                );
                              })}
                              <td className="px-3 py-2"></td>
                            </tr>
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                </div>
              </TabsContent>

              {/* ── DESIGN MIX RATES TAB ── */}
              <TabsContent value="mix-design" className="space-y-6">
                <div className="bg-card border border-border rounded-sm shadow-sm overflow-hidden">
                  <div className="p-4 bg-muted/30 border-b border-border flex justify-between items-center flex-wrap gap-4">
                    <div>
                      <h4 className="font-bold text-xs uppercase text-foreground tracking-wider font-mono flex items-center gap-2">
                        <Calculator className="w-4 h-4 text-primary" /> Calculated Design Mix Rates per m³
                      </h4>
                      <p className="text-[11px] text-muted-foreground mt-0.5 font-sans">
                        Concrete rates per m³ are calculated automatically from Raw Material Rates × Design Mix Consumption Proportions. Updating raw material rates or mix proportions automatically recalculates these design mix rates across all element rate analysis.
                      </p>
                    </div>
                  </div>

                  {/* Summary KPI Cards per Concrete Grade */}
                  <div className="p-4 bg-muted/10 border-b border-border">
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                      {DEFAULT_MIX_GRADES.map(grade => {
                        const gradeRate = calculatedGradeMaterialCosts[grade] || 0;
                        return (
                          <div key={grade} className="bg-card border border-border p-3 rounded-sm shadow-sm font-mono">
                            <div className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider">{grade} Grade Rate</div>
                            <div className="text-base font-bold text-primary mt-1">₹{gradeRate.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
                            <div className="text-[10px] text-muted-foreground mt-0.5">per m³ concrete</div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Matrix Table: Breakdown of Ingredient Contributions per Grade */}
                  <div className="overflow-x-auto p-4 space-y-4">
                    <div className="flex justify-between items-center">
                      <h5 className="font-bold text-xs uppercase text-foreground tracking-wider font-mono">
                        Ingredient Rate Contribution Matrix (₹/m³)
                      </h5>
                    </div>
                    <table className="w-full text-xs text-left border-collapse border border-border font-mono">
                      <thead>
                        <tr className="bg-amber-100/60 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 border-b border-amber-200 dark:border-amber-900 uppercase tracking-wider text-[11px] font-bold">
                          <th className="px-3 py-2.5 border-r border-border font-sans">Raw Material Item</th>
                          <th className="px-3 py-2.5 border-r border-border text-center w-[70px]">Unit</th>
                          <th className="px-3 py-2.5 border-r border-border text-right text-red-600 dark:text-red-400 w-[110px]">Unit Rate (₹)</th>
                          {DEFAULT_MIX_GRADES.map(grade => (
                            <th key={grade} className="px-3 py-2.5 border-r border-border text-center w-[120px]">{grade} (₹/m³)</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {projectDesignMixProportions.map(propRow => {
                          const propName = propRow.item.toLowerCase().replace(/[^a-z0-9]/g, "");
                          const rateItem = projectRawRates.find(r => {
                            const rawName = r.item.toLowerCase().replace(/[^a-z0-9]/g, "");
                            return rawName === propName || rawName.includes(propName) || propName.includes(rawName);
                          });
                          const unitRate = rateItem ? rateItem.rate : 0;

                          return (
                            <tr key={propRow.id} className="hover:bg-muted/30 transition-colors">
                              <td className="px-3 py-2 border-r border-border font-sans font-medium text-foreground">{propRow.item}</td>
                              <td className="px-3 py-2 border-r border-border text-center text-muted-foreground">{propRow.unit}</td>
                              <td className="px-3 py-2 border-r border-border text-right font-bold text-red-600 dark:text-red-400">
                                ₹{unitRate.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                              </td>
                              {DEFAULT_MIX_GRADES.map(grade => {
                                const propQty = propRow.grades[grade] || 0;
                                const costVal = propQty * unitRate;
                                return (
                                  <td key={grade} className="px-3 py-2 border-r border-border text-right">
                                    {costVal > 0 ? (
                                      <div>
                                        <span className="font-bold text-foreground">₹{costVal.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                                        <span className="text-[10px] text-muted-foreground block">({propQty} {propRow.unit})</span>
                                      </div>
                                    ) : (
                                      <span className="text-muted-foreground">-</span>
                                    )}
                                  </td>
                                );
                              })}
                            </tr>
                          );
                        })}

                        {/* Calculated Concrete Rate Summary Row */}
                        <tr className="bg-slate-100 dark:bg-slate-800 font-bold border-t-2 border-border text-foreground">
                          <td className="px-3 py-3 border-r border-border font-sans uppercase tracking-wider text-xs" colSpan={3}>
                            Total Calculated Concrete Rate (₹/m³)
                          </td>
                          {DEFAULT_MIX_GRADES.map(grade => {
                            const totalGradeRate = calculatedGradeMaterialCosts[grade] || 0;
                            return (
                              <td key={grade} className="px-3 py-3 border-r border-border text-right text-primary font-bold text-sm bg-yellow-50 dark:bg-yellow-950/30">
                                ₹{totalGradeRate.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                              </td>
                            );
                          })}
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>
              </TabsContent>

              {/* TENDER BOQ SETUP TAB */}
              <TabsContent value="rates" className="space-y-6">
                {/* Project Tender Settings */}
                <div className="p-4 bg-card border border-border rounded-sm shadow-sm">
                  <h4 className="font-bold text-sm uppercase text-foreground tracking-wider mb-4 font-mono">Tender Project settings</h4>
                  <div className="flex items-end gap-3 flex-wrap">
                    <div className="space-y-2 w-full max-w-sm">
                      <Label className="text-xs font-semibold text-muted-foreground uppercase">Tender Contract Value (₹)</Label>
                      <Input
                        type="number"
                        placeholder="0.00"
                        className="h-9 font-mono"
                        value={tenderAmountInput}
                        onChange={e => setTenderAmountInput(e.target.value)}
                      />
                    </div>
                    <Button
                      onClick={handleUpdateTenderAmount}
                      className="bg-primary hover:bg-primary/90 text-white h-9 font-semibold"
                      disabled={updateTenderAmountMutation.isPending}
                    >
                      {updateTenderAmountMutation.isPending ? "Updating..." : "Update Contract Value"}
                    </Button>
                  </div>
                </div>

                {/* Simplified spreadsheet input ledger */}
                <div className="bg-card border border-border rounded-sm shadow-sm overflow-hidden">
                  <div className="p-4 bg-muted/10 border-b border-border flex justify-between items-center">
                    <div>
                      <h4 className="font-bold text-sm uppercase text-foreground tracking-wider font-mono">Tender BOQ Setup Ledger</h4>
                      <p className="text-xs text-muted-foreground">Type in net amounts and costs manually from the BOQ PDF (instant save to workspace draft).</p>
                    </div>
                    {selectedProjectCode && (
                      <Button size="sm" onClick={handleSaveBOQ} className="bg-primary hover:bg-primary/90 text-white h-8 font-semibold">
                        <Save className="w-4 h-4 mr-1.5" /> Save BOQ Setup
                      </Button>
                    )}
                  </div>
                  <div className="max-h-[500px] overflow-y-auto overflow-x-auto relative">
                    <table className="w-full text-xs text-left border-collapse whitespace-nowrap">
                      <thead className="bg-muted/30 border-b border-border uppercase tracking-wider mono text-[10px] text-muted-foreground">
                        <tr>
                          <th className="px-3 py-2 sticky left-0 top-0 z-30 bg-muted/30 border-r border-border shadow-[2px_0_5px_-2px_rgba(0,0,0,0.15)] font-bold">Element Type</th>
                          <th className="px-3 py-2 sticky top-0 z-20 bg-muted/30 border-b border-border shadow-[inset_0_-1px_0_rgba(0,0,0,0.1)]">Unit</th>
                          <th className="px-3 py-2 sticky top-0 z-20 bg-muted/30 border-b border-border shadow-[inset_0_-1px_0_rgba(0,0,0,0.1)] text-right">Concrete Qty</th>
                          <th className="px-3 py-2 sticky top-0 z-20 bg-muted/30 border-b border-border shadow-[inset_0_-1px_0_rgba(0,0,0,0.1)] text-right">Billing Rate/cum</th>
                          <th className="px-3 py-2 sticky top-0 z-20 bg-muted/30 border-b border-border shadow-[inset_0_-1px_0_rgba(0,0,0,0.1)] text-right">Basic Amount</th>
                          <th className="px-3 py-2 sticky top-0 z-20 bg-muted/30 border-b border-border shadow-[inset_0_-1px_0_rgba(0,0,0,0.1)] text-right">GST 18%</th>
                          <th className="px-3 py-2 sticky top-0 z-20 bg-muted/30 border-b border-border shadow-[inset_0_-1px_0_rgba(0,0,0,0.1)] text-right">Net Amount</th>
                          <th className="px-3 py-2 sticky top-0 z-20 bg-muted/30 border-b border-border shadow-[inset_0_-1px_0_rgba(0,0,0,0.1)] text-right">Material Cost</th>
                          <th className="px-3 py-2 sticky top-0 z-20 bg-muted/30 border-b border-border shadow-[inset_0_-1px_0_rgba(0,0,0,0.1)] text-right">Consumable Cost</th>
                          <th className="px-3 py-2 sticky top-0 z-20 bg-muted/30 border-b border-border shadow-[inset_0_-1px_0_rgba(0,0,0,0.1)] text-right">Labour Cost</th>
                          <th className="px-3 py-2 sticky top-0 z-20 bg-muted/30 border-b border-border shadow-[inset_0_-1px_0_rgba(0,0,0,0.1)] text-right">Total Cost</th>
                          <th className="px-3 py-2 sticky top-0 z-20 bg-muted/30 border-b border-border shadow-[inset_0_-1px_0_rgba(0,0,0,0.1)] text-right">Estimated Profit</th>
                          <th className="px-3 py-2 sticky top-0 z-20 bg-muted/30 border-b border-border shadow-[inset_0_-1px_0_rgba(0,0,0,0.1)] text-center">Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {editingCumItems.map(item => {
                          const val = getBOQItemValues(item);
                          const totalCost = val.concreteCost + val.steelCost + val.strandsCost + val.consumableCost + val.labourCost;
                          const estProfit = val.estProfit;

                          return (
                            <tr key={item.id} className="border-b border-border hover:bg-muted/30 font-mono text-[11px]">
                              <td className="px-3 py-2 font-semibold text-primary font-sans sticky left-0 z-10 bg-card border-r border-border shadow-[2px_0_5px_-2px_rgba(0,0,0,0.15)]">{item.name}</td>
                              <td className="px-3 py-2 text-muted-foreground">{item.unit}</td>
                              <td className="px-3 py-2 text-right">
                                <input
                                  type="number"
                                  className="w-20 text-right bg-transparent border-b border-transparent hover:border-border focus:border-[#24476B] outline-none py-0.5 px-1 focus:bg-card rounded-sm font-mono"
                                  value={item.qty}
                                  onChange={(e) => handleCellChange(item.id, "qty", e.target.value)}
                                />
                              </td>
                              <td className="px-3 py-2 text-right">
                                <input
                                  type="number"
                                  className={`w-20 text-right bg-transparent border-b border-transparent outline-none py-0.5 px-1 rounded-sm font-mono ${val.isDerived ? "text-slate-500 dark:text-slate-400 font-bold bg-slate-50 dark:bg-slate-900 cursor-not-allowed" : "hover:border-border focus:border-[#24476B] focus:bg-card"}`}
                                  value={val.billingRate}
                                  onChange={(e) => handleCellChange(item.id, "billingRate", e.target.value)}
                                  disabled={val.isDerived}
                                />
                              </td>
                              <td className="px-3 py-2 text-right text-slate-600 dark:text-slate-400 font-bold">{formatINR(val.basicAmount)}</td>
                              <td className="px-3 py-2 text-right text-slate-500 dark:text-slate-400">{formatINR(val.gst)}</td>
                              <td className="px-3 py-2 text-right text-primary font-bold">{formatINR(val.netAmount)}</td>
                              <td className="px-3 py-2 text-right">
                                <input
                                  type="number"
                                  className={`w-20 text-right bg-transparent border-b border-transparent outline-none py-0.5 px-1 rounded-sm font-mono ${val.isDerived ? "text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-900 cursor-not-allowed" : "hover:border-border focus:border-[#24476B] focus:bg-card"}`}
                                  value={val.concreteCost + val.steelCost + val.strandsCost}
                                  onChange={(e) => handleCellChange(item.id, "materialCost", e.target.value)}
                                  disabled={val.isDerived}
                                />
                              </td>
                              <td className="px-3 py-2 text-right">
                                <input
                                  type="number"
                                  className={`w-20 text-right bg-transparent border-b border-transparent outline-none py-0.5 px-1 rounded-sm font-mono ${val.isDerived ? "text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-900 cursor-not-allowed" : "hover:border-border focus:border-[#24476B] focus:bg-card"}`}
                                  value={val.consumableCost}
                                  onChange={(e) => handleCellChange(item.id, "consumableCost", e.target.value)}
                                  disabled={val.isDerived}
                                />
                              </td>
                              <td className="px-3 py-2 text-right">
                                <input
                                  type="number"
                                  className={`w-20 text-right bg-transparent border-b border-transparent outline-none py-0.5 px-1 rounded-sm font-mono ${val.isDerived ? "text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-900 cursor-not-allowed" : "hover:border-border focus:border-[#24476B] focus:bg-card"}`}
                                  value={val.labourCost}
                                  onChange={(e) => handleCellChange(item.id, "labourCost", e.target.value)}
                                  disabled={val.isDerived}
                                />
                              </td>
                              <td className="px-3 py-2 text-right font-bold text-slate-700 dark:text-slate-300">{formatINR(totalCost)}</td>
                              <td className="px-3 py-2 text-right font-bold text-emerald-600">{formatINR(estProfit)}</td>
                              <td className="px-3 py-2 text-center">
                                <Button size="sm" variant="ghost" onClick={() => handleDeleteBOQLine(item.id)} className="h-7 w-7 text-muted-foreground hover:text-red-600 dark:text-red-400 hover:bg-red-50 dark:bg-red-950/30 p-0 mx-auto">
                                  <Trash2 className="w-3.5 h-3.5 text-red-600 dark:text-red-400" />
                                </Button>
                              </td>
                            </tr>
                          );
                        })}

                        {/* Summary row for Production */}
                        <tr className="bg-muted/20 font-bold border-y-2 border-border font-mono text-[11px] text-foreground">
                          <td className="px-3 py-2 font-sans font-bold sticky left-0 z-10 bg-muted/20 border-r border-border shadow-[2px_0_5px_-2px_rgba(0,0,0,0.15)]">Production</td>
                          <td className="px-3 py-2">CUM</td>
                          <td className="px-3 py-2 text-right">{productionTotals.qty.toFixed(2)}</td>
                          <td className="px-3 py-2"></td>
                          <td className="px-3 py-2 text-right">{formatINR(productionTotals.basicAmount)}</td>
                          <td className="px-3 py-2 text-right">{formatINR(productionTotals.gst)}</td>
                          <td className="px-3 py-2 text-right text-primary">{formatINR(productionTotals.netAmount)}</td>
                          <td className="px-3 py-2 text-right">{formatINR(productionTotals.concreteCost + productionTotals.steelCost + productionTotals.strandsCost)}</td>
                          <td className="px-3 py-2 text-right">{formatINR(productionTotals.consumableCost)}</td>
                          <td className="px-3 py-2 text-right">{formatINR(productionTotals.labourCost)}</td>
                          <td className="px-3 py-2 text-right text-slate-700 dark:text-slate-300">{formatINR(productionTotals.concreteCost + productionTotals.steelCost + productionTotals.strandsCost + productionTotals.consumableCost + productionTotals.labourCost)}</td>
                          <td className="px-3 py-2 text-right text-emerald-600">{formatINR(productionTotals.estProfit)}</td>
                          <td className="px-3 py-2"></td>
                        </tr>

                        {editingOtherItems.map(item => {
                          const val = getBOQItemValues(item);
                          return (
                            <tr key={item!.id} className="border-b border-border hover:bg-muted/30 font-mono text-[11px]">
                              <td className="px-3 py-2 font-semibold text-primary font-sans sticky left-0 z-10 bg-card border-r border-border shadow-[2px_0_5px_-2px_rgba(0,0,0,0.15)]">{item!.name}</td>
                              <td className="px-3 py-2 text-muted-foreground">{item!.unit}</td>
                              <td className="px-3 py-2 text-right">
                                <input
                                  type="number"
                                  className="w-20 text-right bg-transparent border-b border-transparent hover:border-border focus:border-[#24476B] outline-none py-0.5 px-1 focus:bg-card rounded-sm font-mono"
                                  value={item!.qty}
                                  onChange={(e) => handleCellChange(item!.id, "qty", e.target.value)}
                                />
                              </td>
                              <td className="px-3 py-2 text-right">
                                <input
                                  type="number"
                                  className={`w-20 text-right bg-transparent border-b border-transparent outline-none py-0.5 px-1 rounded-sm font-mono ${val.isDerived ? "text-slate-500 dark:text-slate-400 font-bold bg-slate-50 dark:bg-slate-900 cursor-not-allowed" : "hover:border-border focus:border-[#24476B] focus:bg-card"}`}
                                  value={val.billingRate}
                                  onChange={(e) => handleCellChange(item!.id, "billingRate", e.target.value)}
                                  disabled={val.isDerived}
                                />
                              </td>
                              <td className="px-3 py-2 text-right text-slate-600 dark:text-slate-400 font-bold">{formatINR(val.basicAmount)}</td>
                              <td className="px-3 py-2 text-right text-slate-500 dark:text-slate-400">{formatINR(val.gst)}</td>
                              <td className="px-3 py-2 text-right text-primary font-bold">{formatINR(val.netAmount)}</td>
                              <td className="px-3 py-2 text-right bg-slate-50 dark:bg-slate-900 text-slate-400">Rs. 0</td>
                              <td className="px-3 py-2 text-right bg-slate-50 dark:bg-slate-900 text-slate-400">Rs. 0</td>
                              <td className="px-3 py-2 text-right">
                                <input
                                  type="number"
                                  className={`w-20 text-right bg-transparent border-b border-transparent outline-none py-0.5 px-1 rounded-sm font-mono ${val.isDerived ? "text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-900 cursor-not-allowed" : "hover:border-border focus:border-[#24476B] focus:bg-card"}`}
                                  value={val.labourCost}
                                  onChange={(e) => handleCellChange(item!.id, "labourCost", e.target.value)}
                                  disabled={val.isDerived}
                                />
                              </td>
                              <td className="px-3 py-2 text-right font-bold text-slate-700 dark:text-slate-300">{formatINR(val.totalCost)}</td>
                              <td className="px-3 py-2 text-right font-bold text-emerald-600">{formatINR(val.estProfit)}</td>
                              <td className="px-3 py-2 text-center">
                                <Button size="sm" variant="ghost" onClick={() => handleDeleteBOQLine(item!.id)} className="h-7 w-7 text-muted-foreground hover:text-red-600 dark:text-red-400 hover:bg-red-50 dark:bg-red-950/30 p-0 mx-auto">
                                  <Trash2 className="w-3.5 h-3.5 text-red-600 dark:text-red-400" />
                                </Button>
                              </td>
                            </tr>
                          );
                        })}

                        {/* Total Row */}
                        <tr className="bg-slate-100 dark:bg-slate-800 font-bold text-slate-900 dark:text-slate-50 border-t-2 border-border font-mono text-[11px]">
                          <td className="px-3 py-2 font-sans font-bold sticky left-0 z-10 bg-slate-100 dark:bg-slate-800 border-r border-border shadow-[2px_0_5px_-2px_rgba(0,0,0,0.15)]">Total Amount</td>
                          <td className="px-3 py-2"></td>
                          <td className="px-3 py-2 text-right"></td>
                          <td className="px-3 py-2"></td>
                          <td className="px-3 py-2 text-right">{formatINR(editingTotals.basicAmount)}</td>
                          <td className="px-3 py-2 text-right">{formatINR(editingTotals.gst)}</td>
                          <td className="px-3 py-2 text-right text-primary">{formatINR(editingTotals.netAmount)}</td>
                          <td className="px-3 py-2 text-right">{formatINR(editingTotals.concreteCost + editingTotals.steelCost + editingTotals.strandsCost)}</td>
                          <td className="px-3 py-2 text-right">{formatINR(editingTotals.consumableCost)}</td>
                          <td className="px-3 py-2 text-right">{formatINR(editingTotals.labourCost)}</td>
                          <td className="px-3 py-2 text-right text-slate-700 dark:text-slate-300">{formatINR(editingTotals.totalCost)}</td>
                          <td className="px-3 py-2 text-right text-emerald-600">{formatINR(editingTotals.estProfit)}</td>
                          <td className="px-3 py-2"></td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Add new BOQ row form - Premium Style */}
                <div className="relative overflow-hidden rounded-xl border border-primary/20 bg-gradient-to-b from-card to-muted/20 shadow-md">
                  <div className="absolute inset-0 bg-gradient-to-r from-primary/5 via-transparent to-transparent opacity-50" />
                  <div className="relative p-6">
                    <div className="flex items-center gap-2 mb-6">
                      <div className="p-2 rounded-lg bg-primary/10 text-primary">
                        <Plus className="w-4 h-4" />
                      </div>
                      <div>
                        <h4 className="font-bold text-sm text-foreground tracking-tight">Add Tender BOQ Line Item</h4>
                        <p className="text-xs text-muted-foreground">Insert a new manual line item to the BOQ</p>
                      </div>
                    </div>

                    <form onSubmit={handleAddBOQLine} className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-12 gap-4 items-end">
                      <div className="lg:col-span-3 space-y-1.5">
                        <Label className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Element/Line Name</Label>
                        <Input
                          placeholder="e.g. Beam"
                          className="h-10 bg-background/50 border-border/80 focus:bg-background transition-colors"
                          value={newLineName}
                          onChange={e => setNewLineName(e.target.value)}
                        />
                      </div>

                      <div className="lg:col-span-2 space-y-1.5">
                        <Label className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Unit</Label>
                        <Select value={newLineUnit} onValueChange={setNewLineUnit}>
                          <SelectTrigger className="h-10 bg-background/50 border-border/80 focus:bg-background transition-colors">
                            <SelectValue placeholder="Unit" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="CUM">CUM</SelectItem>
                            <SelectItem value="Tonne">Tonne</SelectItem>
                            <SelectItem value="Sqft">Sqft</SelectItem>
                            <SelectItem value="LumpS">LumpS</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="lg:col-span-2 space-y-1.5">
                        <Label className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Tender Qty</Label>
                        <Input
                          type="number"
                          step="any"
                          placeholder="0.00"
                          className="h-10 font-mono bg-background/50 border-border/80 focus:bg-background transition-colors"
                          value={newLineQty}
                          onChange={e => setNewLineQty(e.target.value)}
                        />
                      </div>

                      <div className="lg:col-span-2 space-y-1.5">
                        <Label className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Billing Rate (₹)</Label>
                        <Input
                          type="number"
                          step="any"
                          placeholder="0.00"
                          className="h-10 font-mono bg-background/50 border-border/80 focus:bg-background transition-colors"
                          value={newLineRate}
                          onChange={e => setNewLineRate(e.target.value)}
                        />
                      </div>

                      <div className="lg:col-span-3 space-y-1.5">
                        <Label className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Net Amount (₹)</Label>
                        <Input
                          type="number"
                          step="any"
                          placeholder="0.00"
                          className="h-10 font-mono bg-background/50 border-border/80 focus:bg-background transition-colors"
                          value={newLineNetAmt}
                          onChange={e => setNewLineNetAmt(e.target.value)}
                        />
                      </div>

                      <div className="lg:col-span-3 space-y-1.5">
                        <Label className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Material Cost</Label>
                        <Input
                          type="number"
                          step="any"
                          placeholder="0.00"
                          className="h-10 font-mono bg-background/50 border-border/80 focus:bg-background transition-colors"
                          value={newLineConcreteCost}
                          onChange={e => setNewLineConcreteCost(e.target.value)}
                        />
                      </div>

                      <div className="lg:col-span-3 space-y-1.5">
                        <Label className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Consumable Cost</Label>
                        <Input
                          type="number"
                          step="any"
                          placeholder="0.00"
                          className="h-10 font-mono bg-background/50 border-border/80 focus:bg-background transition-colors"
                          value={newLineCon}
                          onChange={e => setNewLineCon(e.target.value)}
                        />
                      </div>

                      <div className="lg:col-span-3 space-y-1.5">
                        <Label className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Labour Cost</Label>
                        <Input
                          type="number"
                          step="any"
                          placeholder="0.00"
                          className="h-10 font-mono bg-background/50 border-border/80 focus:bg-background transition-colors"
                          value={newLineLab}
                          onChange={e => setNewLineLab(e.target.value)}
                        />
                      </div>

                      <div className="lg:col-span-3 pt-2">
                        <Button type="submit" className="h-10 w-full px-6 font-semibold bg-primary hover:bg-primary/90 text-primary-foreground shadow-sm hover:shadow transition-all">
                          Add Row
                        </Button>
                      </div>
                    </form>
                  </div>
                </div>
              </TabsContent>


              {/* ── RATE ANALYSIS SHEET TAB ── */}
              <TabsContent value="rate-analysis" className="space-y-6">
                <div className="bg-card border border-border rounded-sm shadow-sm overflow-hidden">
                  <div className="p-4 bg-muted/30 border-b border-border flex justify-between items-center flex-wrap gap-4">
                    <div>
                      <h4 className="font-bold text-xs uppercase text-foreground tracking-wider font-mono">Project Rate Analysis Sheet</h4>
                      <p className="text-[11px] text-muted-foreground mt-0.5 font-sans">Configure component rates, densities, labor, and machinery costs per element type manually.</p>
                    </div>
                    <div className="flex gap-2">
                      <Button variant="outline" size="sm" onClick={handleAddRateAnalysisRow} className="h-8 font-mono text-[10px] uppercase tracking-wider font-bold">
                        <Plus className="w-3.5 h-3.5 mr-1" /> Add Row
                      </Button>
                      <Button size="sm" onClick={() => saveRateAnalysisMutation.mutate(editingRateAnalysisRows)} className="h-8 font-mono text-[10px] uppercase tracking-wider font-bold bg-primary hover:bg-primary/90">
                        <Save className="w-3.5 h-3.5 mr-1" /> Save Analysis
                      </Button>
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left border-collapse border border-border">
                      <thead className="bg-slate-100 dark:bg-slate-800 uppercase tracking-wider mono text-[10px] text-slate-700 dark:text-slate-300">
                        <tr>
                          <th className="px-2 py-1.5 border border-border w-[180px] font-bold">Element</th>
                          <th className="px-2 py-1.5 border border-border text-center w-[80px] font-bold">Grade</th>
                          <th className="px-2 py-1.5 border border-border text-right w-[90px] font-bold">Rebar Density</th>
                          <th className="px-2 py-1.5 border border-border text-right w-[90px] font-bold">Strands Density</th>
                          <th className="px-2 py-1.5 border border-border text-right w-[100px] font-bold">Concrete</th>
                          <th className="px-2 py-1.5 border border-border text-right w-[100px] font-bold">Steel</th>
                          <th className="px-2 py-1.5 border border-border text-right w-[100px] font-bold">Strands</th>
                          <th className="px-2 py-1.5 border border-border text-right w-[100px] font-bold">Labour</th>
                          <th className="px-2 py-1.5 border border-border text-right w-[100px] font-bold">HCS Labours</th>
                          <th className="px-2 py-1.5 border border-border text-right w-[100px] font-bold">Consumables</th>
                          <th className="px-2 py-1.5 border border-border text-right w-[100px] font-bold">Plant & Machineries</th>
                          <th className="px-2 py-1.5 border border-border text-right w-[100px] font-bold">HCS machineries</th>
                          <th className="px-2 py-1.5 border border-border text-right w-[100px] font-bold text-primary">Additional Cost</th>
                          <th className="px-2 py-1.5 border border-border text-right w-[130px] font-bold bg-muted/50">Quoted Rate</th>
                          <th className="px-2 py-1.5 border border-border text-center w-[50px] font-bold">Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {editingRateAnalysisRows.map((row, idx) => {
                          const additionalCostTotal = (row.additional_costs || []).reduce((acc: number, curr: any) => {
                            const qty = curr.qty || 1;
                            const rate = curr.estimate_rate ?? 0;
                            return acc + (rate * qty);
                          }, 0);

                          const estTotalAmt =
                            ((Number(row.concrete) || 0) * 1) +
                            ((Number(row.steel) || 0) * (row.rebar_density || 160)) +
                            ((Number(row.strands) || 0) * (row.strands_density || 0)) +
                            ((Number(row.labour) || 0) * 1) +
                            ((Number(row.hcs_labour) || 0) * 1) +
                            ((Number(row.consumables) || 0) * 1) +
                            ((Number(row.plant_machinery) || 0) * 1) +
                            ((Number(row.hcs_machinery) || 0) * 1) +
                            additionalCostTotal;

                          const margin = Number(row.margin) || 0;
                          const quotedRate = estTotalAmt + margin;

                          return (
                            <tr key={idx} className="hover:bg-slate-50 dark:bg-slate-900 transition-colors">
                              <td className="p-0 border border-border">
                                <Input
                                  value={row.element_name}
                                  onChange={(e) => handleRateAnalysisCellChange(idx, "element_name", e.target.value)}
                                  placeholder="New Element..."
                                  className="w-full h-8 px-2 text-xs border-0 rounded-none focus-visible:ring-0 focus-visible:ring-offset-0 focus:outline-none focus:bg-card bg-transparent text-left font-sans"
                                />
                              </td>
                              <td className="p-0 border border-border">
                                <select
                                  value={row.grade || "M50"}
                                  onChange={(e) => {
                                    const selectedGrade = e.target.value;
                                    const newConcRate = calculatedGradeMaterialCosts[selectedGrade] !== undefined ? calculatedGradeMaterialCosts[selectedGrade] : Number(row.concrete || 0);
                                    setEditingRateAnalysisRows(prev => prev.map((r, i) => {
                                      if (i === idx) {
                                        return { ...r, grade: selectedGrade, concrete: newConcRate };
                                      }
                                      return r;
                                    }));
                                  }}
                                  className="w-full h-8 text-xs font-mono font-bold bg-transparent text-center border-0 outline-none focus:ring-1 focus:ring-emerald-500 cursor-pointer text-emerald-800 dark:text-emerald-300"
                                >
                                  {DEFAULT_MIX_GRADES.map(g => (
                                    <option key={g} value={g}>{g}</option>
                                  ))}
                                </select>
                              </td>
                              <td className="p-0 border border-border">
                                <Input
                                  type="number"
                                  value={row.rebar_density || ""}
                                  onChange={(e) => handleRateAnalysisCellChange(idx, "rebar_density", parseFloat(e.target.value) || 0)}
                                  className="w-full h-8 px-2 text-xs border-0 rounded-none focus-visible:ring-0 focus-visible:ring-offset-0 focus:outline-none focus:bg-card bg-transparent text-right font-mono"
                                />
                              </td>
                              <td className="p-0 border border-border">
                                <Input
                                  type="number"
                                  value={row.strands_density || ""}
                                  onChange={(e) => handleRateAnalysisCellChange(idx, "strands_density", parseFloat(e.target.value) || 0)}
                                  className="w-full h-8 px-2 text-xs border-0 rounded-none focus-visible:ring-0 focus-visible:ring-offset-0 focus:outline-none focus:bg-card bg-transparent text-right font-mono"
                                />
                              </td>
                              <TooltipProvider>
                                <UiTooltip font-sans>
                                  <TooltipTrigger asChild>
                                    <td className="px-2 py-1.5 border border-border text-right font-mono bg-muted/10 text-muted-foreground cursor-help hover:bg-emerald-50 dark:hover:bg-emerald-950/30 transition-colors">
                                      {formatINR((Number(row.concrete) || 0) * 1)}
                                    </td>
                                  </TooltipTrigger>
                                  <TooltipContent side="top" className="bg-slate-900 text-slate-100 text-xs p-3 shadow-xl border border-slate-700 font-mono z-50 max-w-sm">
                                    <div className="font-bold text-emerald-400 mb-1 border-b border-slate-700 pb-1 flex justify-between gap-4">
                                      <span>Concrete Mix Breakdown ({row.element_name})</span>
                                      <span>Grade: {row.grade || "M50"}</span>
                                    </div>
                                    <div className="text-amber-300 font-bold mb-2">
                                      Concrete Rate = {formatINR(Number(row.concrete) || 0)} / m³
                                    </div>
                                    <div className="text-[10px] text-slate-400 font-bold uppercase tracking-wider mb-1">Raw Material Proportions ({row.grade || "M50"}):</div>
                                    <div className="space-y-0.5 border-t border-b border-slate-800 py-1 font-mono text-[11px]">
                                      {projectDesignMixProportions.map(r => {
                                        const propQty = r.grades[row.grade || "M50"] || 0;
                                        const pName = r.item.toLowerCase().replace(/[^a-z0-9]/g, "");
                                        const rateItem = projectRawRates.find(raw => {
                                          const rName = raw.item.toLowerCase().replace(/[^a-z0-9]/g, "");
                                          return rName === pName || rName.includes(pName) || pName.includes(rName);
                                        });
                                        const uRate = rateItem ? rateItem.rate : 0;
                                        const cAmt = propQty * uRate;
                                        return (
                                          <div key={r.id} className="flex justify-between gap-4">
                                            <span className="text-slate-300">{r.item} ({propQty} {r.unit}):</span>
                                            <span className="text-emerald-300 font-semibold">{cAmt > 0 ? formatINR(cAmt) : "-"}</span>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  </TooltipContent>
                                </UiTooltip>
                              </TooltipProvider>
                              <TooltipProvider>
                                <UiTooltip font-sans>
                                  <TooltipTrigger asChild>
                                    <td className="px-2 py-1.5 border border-border text-right font-mono bg-muted/10 text-muted-foreground cursor-help hover:bg-blue-50 dark:hover:bg-blue-900/30 transition-colors">
                                      {formatINR((Number(row.steel) || 0) * (row.rebar_density || 160))}
                                    </td>
                                  </TooltipTrigger>
                                  <TooltipContent side="top" className="bg-slate-900 text-slate-100 text-xs p-2.5 shadow-xl border border-slate-700 font-mono z-50">
                                    <div className="font-bold text-sky-400 mb-1 border-b border-slate-700 pb-1">Steel Rate Breakdown ({row.element_name})</div>
                                    <div className="flex justify-between gap-4 text-slate-300"><span>Rebar Density:</span> <span>{row.rebar_density || 160} kg/cum</span></div>
                                    <div className="flex justify-between gap-4 text-slate-300"><span>Steel Rate:</span> <span>₹{row.steel || 53}/kg</span></div>
                                    <div className="mt-1.5 pt-1.5 border-t border-slate-700 font-bold text-amber-300">
                                      steel {row.rebar_density || 160} * {row.steel || 53}₹ = {formatINR((row.rebar_density || 160) * (row.steel || 53))}
                                    </div>
                                  </TooltipContent>
                                </UiTooltip>
                              </TooltipProvider>
                              <td className="px-2 py-1.5 border border-border text-right font-mono bg-muted/10 text-muted-foreground">
                                {formatINR((Number(row.strands) || 0) * (row.strands_density || 0))}
                              </td>
                              <td className="px-2 py-1.5 border border-border text-right font-mono bg-muted/10 text-muted-foreground">
                                {formatINR((Number(row.labour) || 0) * 1)}
                              </td>
                              <td className="px-2 py-1.5 border border-border text-right font-mono bg-muted/10 text-muted-foreground">
                                {formatINR((Number(row.hcs_labour) || 0) * 1)}
                              </td>
                              <td className="px-2 py-1.5 border border-border text-right font-mono bg-muted/10 text-muted-foreground">
                                {formatINR((Number(row.consumables) || 0) * 1)}
                              </td>
                              <td className="px-2 py-1.5 border border-border text-right font-mono bg-muted/10 text-muted-foreground">
                                {formatINR((Number(row.plant_machinery) || 0) * 1)}
                              </td>
                              <td className="px-2 py-1.5 border border-border text-right font-mono bg-muted/10 text-muted-foreground">
                                {formatINR((Number(row.hcs_machinery) || 0) * 1)}
                              </td>
                              <td className="px-2 py-1.5 border border-border text-right font-mono text-primary font-bold bg-blue-50/30 dark:bg-blue-900/10">
                                {formatINR(additionalCostTotal)}
                              </td>
                              <td className="p-0 border border-border">
                                <div className="w-full h-8 flex items-center justify-end px-2 text-xs font-bold text-primary bg-muted/30">
                                  ₹{quotedRate.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                </div>
                              </td>
                              <td className="p-0 border border-border">
                                <div className="w-full h-8 flex items-center justify-center bg-muted/30">
                                  <Button variant="ghost" size="icon" onClick={() => handleRemoveRateAnalysisRow(idx)} className="h-6 w-6 text-red-500 dark:text-red-400 hover:text-red-700 dark:text-red-400 hover:bg-red-50 dark:bg-red-950/30 rounded-none">
                                    <Trash2 className="w-3.5 h-3.5 text-red-600 dark:text-red-400" />
                                  </Button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              </TabsContent>



              {/* BREAKDOWN TAB */}
              <TabsContent value="breakdown" className="space-y-6">
                {/* Executive Breakdown KPI Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-3">
                  <div className="bg-card border border-border p-3 rounded-sm shadow-sm">
                    <div className="text-[10px] font-mono uppercase font-bold text-muted-foreground">Tender Volume</div>
                    <div className="text-base font-mono font-bold text-foreground mt-1">{breakdownProductionTotals.tenderQty.toFixed(2)} CUM</div>
                    <div className="text-[10px] text-muted-foreground mt-0.5">Total tender scope</div>
                  </div>
                  <div className="bg-card border border-border p-3 rounded-sm shadow-sm">
                    <div className="text-[10px] font-mono uppercase font-bold text-muted-foreground">Casted / Produced</div>
                    <div className="text-base font-mono font-bold text-blue-600 dark:text-blue-400 mt-1">{breakdownProductionTotals.actQty.toFixed(2)} CUM</div>
                    <div className="text-[10px] text-emerald-600 font-semibold mt-0.5">
                      {breakdownProductionTotals.tenderQty > 0 ? ((breakdownProductionTotals.actQty / breakdownProductionTotals.tenderQty) * 100).toFixed(1) : 0}% Produced
                    </div>
                  </div>
                  <div className="bg-card border border-border p-3 rounded-sm shadow-sm">
                    <div className="text-[10px] font-mono uppercase font-bold text-muted-foreground">Pending Tender Vol</div>
                    <div className="text-base font-mono font-bold text-amber-600 dark:text-amber-400 mt-1">{breakdownProductionTotals.pendingVol.toFixed(2)} CUM</div>
                    <div className="text-[10px] text-amber-600 font-semibold mt-0.5">
                      {breakdownProductionTotals.tenderQty > 0 ? ((breakdownProductionTotals.pendingVol / breakdownProductionTotals.tenderQty) * 100).toFixed(1) : 0}% Pending
                    </div>
                  </div>
                  <div className="bg-card border border-border p-3 rounded-sm shadow-sm">
                    <div className="text-[10px] font-mono uppercase font-bold text-muted-foreground">Earned Profit (So Far)</div>
                    <div className="text-base font-mono font-bold text-emerald-600 dark:text-emerald-400 mt-1">{formatINR(breakdownFinalTotals.earnedProfit)}</div>
                    <div className="text-[10px] text-muted-foreground mt-0.5">From daily production</div>
                  </div>
                  <div className="bg-card border border-border p-3 rounded-sm shadow-sm">
                    <div className="text-[10px] font-mono uppercase font-bold text-muted-foreground">Pending Profit (To Obtain)</div>
                    <div className="text-base font-mono font-bold text-indigo-600 dark:text-indigo-400 mt-1">{formatINR(breakdownFinalTotals.pendingProfit)}</div>
                    <div className="text-[10px] text-muted-foreground mt-0.5">At current rate analysis</div>
                  </div>
                  <div className="bg-card border border-border p-3 rounded-sm shadow-sm">
                    <div className="text-[10px] font-mono uppercase font-bold text-muted-foreground">Total Projected Profit</div>
                    <div className="text-base font-mono font-bold text-primary mt-1">{formatINR(breakdownFinalTotals.totalProjectedProfit)}</div>
                    <div className="text-[10px] text-emerald-600 font-semibold mt-0.5">Earned + Pending</div>
                  </div>
                  <div className="bg-card border border-emerald-500/30 bg-emerald-500/5 p-3 rounded-sm shadow-sm">
                    <div className="text-[10px] font-mono uppercase font-bold text-emerald-700 dark:text-emerald-300">Final Net Profit</div>
                    <div className={`text-base font-mono font-bold mt-1 ${finalNetProfitAfterExpenses >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-destructive"}`}>
                      {formatINR(finalNetProfitAfterExpenses)}
                    </div>
                    <div className="text-[10px] text-muted-foreground mt-0.5">
                      {totalPostProductionExpenses > 0 ? `After ${formatINR(totalPostProductionExpenses)} post-prod` : "No post-prod expenses"}
                    </div>
                  </div>
                </div>

                {/* Element Filter Dropdown Selector inside Breakdown Tab */}
                <div className="flex items-center gap-3 p-3 bg-card border border-border rounded-sm shadow-sm flex-wrap">
                  <span className="text-xs font-mono font-bold uppercase text-muted-foreground flex items-center gap-1.5">
                    <Layers className="w-4 h-4 text-primary" /> Select Specific Element View:
                  </span>
                  <select
                    value={selectedBreakdownElementTab}
                    onChange={(e) => setSelectedBreakdownElementTab(e.target.value)}
                    className="h-9 px-3 py-1 text-xs font-mono font-bold bg-background text-foreground border border-input rounded-md shadow-sm outline-none focus:ring-2 focus:ring-primary focus:border-primary min-w-[260px] cursor-pointer"
                  >
                    <option value="all">
                      All Elements ({breakdownCumItems.length})
                    </option>
                    {breakdownElementTabNames.map(name => {
                      const elItem = breakdownCumItems.find(i => i.name === name);
                      return (
                        <option key={name} value={name}>
                          {name} {elItem ? `(${elItem.pendingVol.toFixed(0)} CUM pending)` : ""}
                        </option>
                      );
                    })}
                  </select>
                  {selectedBreakdownElementTab !== "all" && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setSelectedBreakdownElementTab("all")}
                      className="h-8 text-xs font-mono text-muted-foreground hover:text-foreground"
                    >
                      Clear Filter (Show All)
                    </Button>
                  )}
                </div>

                {/* Selected Element Grade Info & PO Rates Banner */}
                {(() => {
                  const qtb = linkedSalesQuote?.table_rate_breakdown || linkedSalesQuote?.meta?.table_rate_breakdown;
                  const qtbRevenue = (qtb?.capacityOfTank && qtb?.quoteBasicRate) ? (Number(qtb.capacityOfTank) * Number(qtb.quoteBasicRate)) : 0;
                  const quoteGrade = (linkedSalesQuote?.material_concrete_grade || linkedSalesQuote?.meta?.material_concrete_grade || "M40").trim().toUpperCase();
                  const quoteConcreteCost = Number(
                    qtb?.concreteRate ||
                    linkedSalesQuote?.concrete_rate_per_m3 ||
                    linkedSalesQuote?.meta?.table_rate_breakdown?.concreteRate ||
                    (calculatedGradeMaterialCosts[quoteGrade] && calculatedGradeMaterialCosts[quoteGrade] > 0 ? calculatedGradeMaterialCosts[quoteGrade] : 0)
                  ) || 4538;

                  const quoteSteelRateTn = Number(
                    linkedSalesQuote?.meta?.raw_rates?.steelRatePerTn ||
                    (qtb?.steelRate ? Number(qtb.steelRate) * 1000 : 0) ||
                    (linkedSalesQuote?.meta?.table_rate_breakdown?.steelRate ? Number(linkedSalesQuote.meta.table_rate_breakdown.steelRate) * 1000 : 0)
                  ) || 55000;
                  const quoteSteelRateKg = quoteSteelRateTn / 1000;

                  const quoteStrandsRateTn = Number(linkedSalesQuote?.meta?.raw_rates?.strandsRatePerTn) || 70000;
                  const quoteStrandsRateKg = quoteStrandsRateTn / 1000;

                  const latestRev = projectRateRevisions.length > 0 ? projectRateRevisions[projectRateRevisions.length - 1] : null;

                  // Look up stamped costing rates directly from the project's Production Order elements
                  const stampedElWithRates = (dbElements || []).find((e: any) => {
                    const md = typeof e.mould_data === 'string' ? JSON.parse(e.mould_data || '{}') : (e.mould_data || {});
                    return Number(md?.costing_rates?.concreteRate) > 0 || Number(md?.costing_rates?.steelRate) > 0;
                  });
                  const stampedCostingRates = stampedElWithRates 
                    ? (typeof stampedElWithRates.mould_data === 'string' ? JSON.parse(stampedElWithRates.mould_data || '{}') : (stampedElWithRates.mould_data || {}))?.costing_rates 
                    : null;

                  const activeConcreteRate = Number(stampedCostingRates?.concreteRate) > 0
                    ? Number(stampedCostingRates.concreteRate)
                    : (latestRev
                        ? (latestRev.mixDesignConcreteRates?.[quoteGrade] || latestRev.concreteRate || quoteConcreteCost || 4538)
                        : (quoteConcreteCost || 4538));

                  const activeSteelRateTn = Number(stampedCostingRates?.steelRate) > 0
                    ? Number(stampedCostingRates.steelRate) * (Number(stampedCostingRates.steelRate) < 1000 ? 1000 : 1)
                    : (latestRev
                        ? (latestRev.steelRatePerTn || latestRev.steelRate || quoteSteelRateTn || 55000)
                        : (quoteSteelRateTn || 55000));

                  const activeStrandsRateTn = Number(stampedCostingRates?.strandsRate) > 0
                    ? Number(stampedCostingRates.strandsRate) * (Number(stampedCostingRates.strandsRate) < 1000 ? 1000 : 1)
                    : (latestRev
                        ? (latestRev.strandsRatePerTn || latestRev.strandsRate || 70000)
                        : 70000);

                  const quoteTotal = linkedSalesQuote ? Number(linkedSalesQuote.total_amount || linkedSalesQuote.quote_amount || 0) : 0;
                  const quoteExFactory = tankOrderContractValue.hasOverride
                    ? tankOrderContractValue.value
                    : (qtbRevenue > 0
                        ? qtbRevenue
                        : (linkedSalesQuote ? Number(linkedSalesQuote.ex_factory_amount || linkedSalesQuote.meta?.ex_factory_amount || linkedSalesQuote.taxable_amount || linkedSalesQuote.meta?.taxable_amount || linkedSalesQuote.quote_amount || (quoteTotal ? Math.round(quoteTotal / 1.18) : 0)) : 157500));
                  const totalTenderVol = breakdownProductionTotals.tenderQty || 7.20;
                  const quotedBillingRatePerCum = (quoteExFactory > 0 && totalTenderVol > 0) ? Math.round(quoteExFactory / totalTenderVol) : 21875;

                  return (
                    <div className="p-4 bg-muted/20 border border-border rounded-sm shadow-sm space-y-3">
                      <div className="flex justify-between items-center flex-wrap gap-2">
                        <h4 className="font-bold text-xs uppercase text-foreground tracking-wider font-mono flex items-center gap-2">
                          <Sparkles className="w-4 h-4 text-primary" /> Actual Purchase Order (PO) Material Purchase Rates
                        </h4>
                        <div className="flex items-center gap-2">
                          {linkedSalesQuote && (
                            <span className="text-[10px] font-mono text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 px-2 py-0.5 rounded border border-emerald-300 dark:border-emerald-800 font-semibold flex items-center gap-1">
                              <Check className="w-3 h-3" /> Validated with Quote: {linkedSalesQuote.quote_no || "Active Quote"}
                            </span>
                          )}
                          <span className="text-[10px] font-mono text-muted-foreground bg-muted/40 px-2.5 py-1 rounded border border-border">
                            ℹ️ Consumables & Machinery inherit from Rate Analysis.
                          </span>
                        </div>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 font-mono text-xs">
                        <div className="bg-card p-2.5 rounded border border-border">
                          <span className="text-[10px] text-muted-foreground uppercase font-bold block">
                            Current Concrete PO Rate ({quoteGrade})
                          </span>
                          <span className="text-sm font-bold text-primary">
                            ₹{activeConcreteRate.toLocaleString('en-IN')} / m³
                          </span>
                          <span className="text-[9px] text-muted-foreground block truncate">
                            {latestRev ? `Revised effective ${latestRev.effectiveDate}` : `PO Mix Grade: ${quoteGrade}`}
                          </span>
                        </div>
                        <div className="bg-card p-2.5 rounded border border-border">
                          <span className="text-[10px] text-muted-foreground uppercase font-bold block">Current Steel PO Rate</span>
                          <span className="text-sm font-bold text-foreground">
                            ₹{activeSteelRateTn.toLocaleString('en-IN')} / Tn
                          </span>
                          <span className="text-[9px] text-muted-foreground block">
                            ₹{(activeSteelRateTn / 1000).toFixed(1)} / kg (PO Execution Rate)
                          </span>
                        </div>
                        <div className="bg-card p-2.5 rounded border border-border">
                          <span className="text-[10px] text-muted-foreground uppercase font-bold block">Current Strands PO Rate</span>
                          <span className="text-sm font-bold text-foreground">
                            ₹{activeStrandsRateTn.toLocaleString('en-IN')} / Tn
                          </span>
                          <span className="text-[9px] text-muted-foreground block">
                            ₹{(activeStrandsRateTn / 1000).toFixed(1)} / kg
                          </span>
                        </div>
                        <div className="bg-card p-2.5 rounded border border-emerald-500/30 bg-emerald-500/5">
                          <span className="text-[10px] text-emerald-800 dark:text-emerald-300 uppercase font-bold block">
                            Quoted Commercial Rate
                          </span>
                          <span className="text-sm font-bold text-emerald-700 dark:text-emerald-400">
                            ₹{quotedBillingRatePerCum.toLocaleString('en-IN')} / m³
                          </span>
                          <span className="text-[9px] text-muted-foreground block truncate">
                            {linkedSalesQuote ? `Ex-Factory: ${formatINR(quoteExFactory)} (${linkedSalesQuote.quotation_type || "Ex-Factory"})` : "Tender Quoted Rate"}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })()}

                <div className="bg-card border border-border rounded-sm shadow-sm overflow-hidden">
                  <div className="p-4 bg-muted/10 border-b border-border flex justify-between items-center">
                    <div>
                      <h4 className="font-bold text-sm uppercase text-foreground tracking-wider font-mono">Itemized Tender & Production Breakdown Ledger</h4>
                      <p className="text-xs text-muted-foreground">Fixed Quoted Tender Estimate vs. Date-Based Actual PO Execution Rows (when rates change, new row formed from effective date with updated margin and profit done).</p>
                    </div>
                  </div>
                  <div className="max-h-[600px] overflow-y-auto overflow-x-auto relative">
                    <table className="w-full text-xs text-left border-collapse whitespace-nowrap">
                      <thead className="bg-muted/30 border-b border-border uppercase tracking-wider mono text-[10px] text-muted-foreground">
                        <tr>
                          <th className="px-3 py-2.5 sticky left-0 top-0 z-30 bg-muted/30 border-r border-border shadow-[2px_0_5px_-2px_rgba(0,0,0,0.15)] font-bold min-w-[280px]">Element & Execution Scope</th>
                          <th className="px-3 py-2.5 sticky top-0 z-20 bg-muted/30 border-b border-border text-center">Unit</th>
                          <th className="px-3 py-2.5 sticky top-0 z-20 bg-muted/30 border-b border-border text-right bg-blue-50/50 dark:bg-blue-950/30 text-blue-800 dark:text-blue-300 font-bold">Volume</th>
                          <th className="px-3 py-2.5 sticky top-0 z-20 bg-muted/30 border-b border-border text-right">Quoted Rate</th>
                          <th className="px-3 py-2.5 sticky top-0 z-20 bg-muted/30 border-b border-border text-right">Net Amount</th>
                          <th className="px-3 py-2.5 sticky top-0 z-20 bg-muted/30 border-b border-border text-right">Concrete Cost</th>
                          <th className="px-3 py-2.5 sticky top-0 z-20 bg-muted/30 border-b border-border text-right">Steel Cost</th>
                          <th className="px-3 py-2.5 sticky top-0 z-20 bg-muted/30 border-b border-border text-right">Strands Cost</th>
                          <th className="px-3 py-2.5 sticky top-0 z-20 bg-muted/30 border-b border-border text-right text-amber-600 dark:text-amber-400">Consumables (Inherited)</th>
                          <th className="px-3 py-2.5 sticky top-0 z-20 bg-muted/30 border-b border-border text-right">Labour Cost (PO)</th>
                          <th className="px-3 py-2.5 sticky top-0 z-20 bg-muted/30 border-b border-border text-right text-amber-600 dark:text-amber-400">Machinery (Inherited)</th>
                          <th className="px-3 py-2.5 sticky top-0 z-20 bg-muted/30 border-b border-border text-right font-bold">Total Cost</th>
                          <th className="px-3 py-2.5 sticky top-0 z-20 bg-muted/30 border-b border-border text-right bg-emerald-50/50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300 font-bold">Profit Done (₹)</th>
                          <th className="px-3 py-2.5 sticky top-0 z-20 bg-muted/30 border-b border-border text-center font-bold">Profit Variance</th>
                        </tr>
                      </thead>
                      {(() => {
                        const allDprs = dprs || [];
                        const nonStandardCostsMap = buildNonStandardCostsMap(allDprs, dbElements);

                        return filteredBreakdownCumItems.map(item => {
                        const rateAnalysisRow = editingRateAnalysisRows.find((r: any) => {
                          return isElementMatchToCategory(r.element_name, item.name);
                        });

                        // Quotation rates validation & alignment when linkedSalesQuote is active
                        const qtb = linkedSalesQuote?.table_rate_breakdown || linkedSalesQuote?.meta?.table_rate_breakdown;
                        const quoteGrade = (linkedSalesQuote?.material_concrete_grade || linkedSalesQuote?.meta?.material_concrete_grade || "M40").trim().toUpperCase();
                        const quoteConcRate = Number(
                          qtb?.concreteRate ||
                          linkedSalesQuote?.concrete_rate_per_m3 ||
                          linkedSalesQuote?.meta?.table_rate_breakdown?.concreteRate ||
                          (calculatedGradeMaterialCosts[quoteGrade] && calculatedGradeMaterialCosts[quoteGrade] > 0 ? calculatedGradeMaterialCosts[quoteGrade] : 0)
                        ) || 4538;
                        const quoteSteelRateTn = Number(
                          linkedSalesQuote?.meta?.raw_rates?.steelRatePerTn ||
                          (qtb?.steelRate ? Number(qtb.steelRate) * 1000 : 0) ||
                          (linkedSalesQuote?.meta?.table_rate_breakdown?.steelRate ? Number(linkedSalesQuote.meta.table_rate_breakdown.steelRate) * 1000 : 0)
                        ) || 55000;
                        const quoteSteelRateKg = quoteSteelRateTn / 1000;
                        const quoteLabourRatePerM3 = Number(linkedSalesQuote?.meta?.labour_rates?.mouldingLabourPerM3) || 2500;
                        const quoteConsumablesRatePerM3 = Number(qtb?.consumableRate || linkedSalesQuote?.meta?.labour_rates?.consumablesPerM3) || 500;
                        const quoteMachineryRatePerM3 = Number(qtb?.plantMachineryRate || linkedSalesQuote?.meta?.labour_rates?.machineryCranePerM3) || 750;

                        const tenderVol = item.tenderVol || item.qty || 0;

                        const estConcrete = (qtb?.concreteQty && qtb?.concreteRate && Math.abs(tenderVol - Number(qtb.concreteQty)) < 0.05)
                          ? Math.round(Number(qtb.concreteQty) * Number(qtb.concreteRate))
                          : Math.round(tenderVol * quoteConcRate);

                        const estSteel = (qtb?.steelQty && qtb?.steelRate && qtb?.concreteQty && Number(qtb.concreteQty) > 0)
                          ? Math.round(((Number(qtb.steelQty) * Number(qtb.steelRate)) / Number(qtb.concreteQty)) * tenderVol)
                          : (qtb?.steelQty && qtb?.steelRate ? Math.round(Number(qtb.steelQty) * Number(qtb.steelRate)) : Math.round(tenderVol * quoteSteelRateKg * (rateAnalysisRow?.rebar_density || 160)));

                        const estStrands = 0;

                        const estConsumables = (qtb?.consumableRate)
                          ? Math.round(tenderVol * Number(qtb.consumableRate))
                          : Math.round(tenderVol * quoteConsumablesRatePerM3);

                        const estLabour = (qtb?.steelLabourQty && qtb?.steelLabourRate && qtb?.concreteQty && Number(qtb.concreteQty) > 0)
                          ? Math.round(((Number(qtb.steelLabourQty) * Number(qtb.steelLabourRate) + (Number(qtb.mouldRate) || 0) + (Number(qtb.paintingRate) || 0)) / Number(qtb.concreteQty)) * tenderVol)
                          : Math.round(tenderVol * quoteLabourRatePerM3);

                        const estMachinery = (qtb?.plantMachineryRate)
                          ? Math.round(tenderVol * Number(qtb.plantMachineryRate))
                          : Math.round(tenderVol * quoteMachineryRatePerM3);

                        const estAdditionalCosts = (rateAnalysisRow?.additional_costs || []).reduce((acc: number, curr: any) => {
                          const q = curr.qty || 1;
                          const r = curr.estimate_rate ?? 0;
                          return acc + (r * q);
                        }, 0) * tenderVol;

                        const estTotalCost = (qtb?.productionCost && Number(qtb.productionCost) > 0 && Math.abs(tenderVol - (Number(qtb.concreteQty) || 7.20)) < 0.05)
                          ? Math.round(Number(qtb.productionCost))
                          : (estConcrete + estSteel + estStrands + estConsumables + estLabour + estMachinery + estAdditionalCosts);

                        const estTotalUnitCost = tenderVol > 0 ? (estTotalCost / tenderVol) : (estTotalCost || 10803);

                        const fixedMargin = (rateAnalysisRow && (rateAnalysisRow.margin_revised !== undefined || rateAnalysisRow.margin !== undefined))
                          ? Number(rateAnalysisRow.margin_revised ?? rateAnalysisRow.margin ?? 2500)
                          : 2500;

                        const quotedBillingRate = (linkedSalesQuote && item.billingRate > 0)
                          ? item.billingRate
                          : ((qtb?.capacityOfTank && qtb?.quoteBasicRate && tenderVol > 0)
                              ? Math.round((Number(qtb.capacityOfTank) * Number(qtb.quoteBasicRate)) / tenderVol)
                              : (estTotalUnitCost + fixedMargin));

                        const estNetAmt = (qtb?.capacityOfTank && qtb?.quoteBasicRate && Math.abs(tenderVol - (Number(qtb.concreteQty) || 7.20)) < 0.05)
                          ? Math.round(Number(qtb.capacityOfTank) * Number(qtb.quoteBasicRate))
                          : Math.round(tenderVol * quotedBillingRate);

                        const estProfit = estNetAmt - estTotalCost;
                        const estMargin = tenderVol > 0 ? Math.round(estProfit / tenderVol) : Math.round(quotedBillingRate - estTotalUnitCost);

                        const estConcreteCostPerCum = tenderVol > 0 ? estConcrete / tenderVol : quoteConcRate;
                        const estSteelCostPerCum = tenderVol > 0 ? estSteel / tenderVol : (quoteSteelRateKg * (rateAnalysisRow?.rebar_density || 160));
                        const estStrandsCostPerCum = 0;
                        const estConsumablesCostPerCum = tenderVol > 0 ? estConsumables / tenderVol : quoteConsumablesRatePerM3;
                        const estLabourCostPerCum = tenderVol > 0 ? estLabour / tenderVol : quoteLabourRatePerM3;
                        const estMachineryCostPerCum = tenderVol > 0 ? estMachinery / tenderVol : quoteMachineryRatePerM3;
                        const estAdditionalCostsPerCum = tenderVol > 0 ? estAdditionalCosts / tenderVol : 0;
                        const rebarDensity = rateAnalysisRow?.rebar_density || 160;
                        const strandsDensity = rateAnalysisRow?.strands_density || 0;

                        // Build Chronological Execution Periods from Rate Revisions
                        const sortedRevisions = [...projectRateRevisions].sort((a, b) => a.effectiveDate.localeCompare(b.effectiveDate));
                        const latestRev = sortedRevisions.length > 0 ? sortedRevisions[sortedRevisions.length - 1] : null;
                        const elGrade = linkedSalesQuote ? quoteGrade : (rateAnalysisRow?.grade || "M40").trim();
                        
                        const rawSteelItem = projectRawRates.find(r => (r.item || "").toLowerCase() === "steel");
                        const rawStrandsItem = projectRawRates.find(r => (r.item || "").toLowerCase().includes("strand"));

                        const poConcreteRate = (latestRev?.mixDesignConcreteRates?.[elGrade] && latestRev.mixDesignConcreteRates[elGrade] > 0)
                          ? latestRev.mixDesignConcreteRates[elGrade]
                          : (latestRev?.concreteRate || (rateAnalysisRow?.concrete_revised ? Number(rateAnalysisRow.concrete_revised) : null) || (rateAnalysisRow?.concrete ? Number(rateAnalysisRow.concrete) : null) || (quoteConcRate > 0 ? quoteConcRate : null) || (calculatedGradeMaterialCosts[elGrade] && calculatedGradeMaterialCosts[elGrade] > 0 ? calculatedGradeMaterialCosts[elGrade] : null) || 5000);

                        const poSteelRatePerKg = ((latestRev?.steel_revised || latestRev?.steelRatePerTn || latestRev?.steelRate) && Number(latestRev.steel_revised || latestRev.steelRatePerTn || latestRev.steelRate) > 0)
                          ? (Number(latestRev.steel_revised || latestRev.steelRatePerTn || latestRev.steelRate) > 1000 ? Number(latestRev.steel_revised || latestRev.steelRatePerTn || latestRev.steelRate) / 1000 : Number(latestRev.steel_revised || latestRev.steelRatePerTn || latestRev.steelRate))
                          : (rateAnalysisRow?.steel_revised ? (Number(rateAnalysisRow.steel_revised) > 1000 ? Number(rateAnalysisRow.steel_revised) / 1000 : Number(rateAnalysisRow.steel_revised)) : (rateAnalysisRow?.steel ? (Number(rateAnalysisRow.steel) > 1000 ? Number(rateAnalysisRow.steel) / 1000 : Number(rateAnalysisRow.steel)) : (rawSteelItem?.rate ? (rawSteelItem.rate > 1000 ? rawSteelItem.rate / 1000 : rawSteelItem.rate) : (quoteSteelRateKg || 61))));

                        const poStrandsRatePerKg = ((latestRev?.strands_revised || latestRev?.strandsRatePerTn || latestRev?.strandsRate) && Number(latestRev.strands_revised || latestRev.strandsRatePerTn || latestRev.strandsRate) > 0)
                          ? (Number(latestRev.strands_revised || latestRev.strandsRatePerTn || latestRev.strandsRate) > 1000 ? Number(latestRev.strands_revised || latestRev.strandsRatePerTn || latestRev.strandsRate) / 1000 : Number(latestRev.strands_revised || latestRev.strandsRatePerTn || latestRev.strandsRate))
                          : (rateAnalysisRow?.strands ? (Number(rateAnalysisRow.strands) > 1000 ? Number(rateAnalysisRow.strands) / 1000 : Number(rateAnalysisRow.strands)) : (rawStrandsItem?.rate ? (rawStrandsItem.rate > 1000 ? rawStrandsItem.rate / 1000 : rawStrandsItem.rate) : 70));
                        
                        // Define period boundaries
                        const periodSpecs: Array<{
                          name: string;
                          startDate: string | null;
                          endDate: string | null;
                          concreteRate: number;
                          steelRatePerKg: number;
                          strandsRatePerKg: number;
                          labourRate: number;
                          margin?: number;
                          quotedBillingRate?: number;
                          isHistorical?: boolean;
                        }> = [];

                        if (sortedRevisions.length === 0) {
                          periodSpecs.push({
                            name: "Actual PO & Production",
                            startDate: null,
                            endDate: null,
                            concreteRate: poConcreteRate,
                            steelRatePerKg: poSteelRatePerKg,
                            strandsRatePerKg: poStrandsRatePerKg,
                            labourRate: 350 + (rebarDensity * 5) + 150,
                            margin: estMargin,
                            quotedBillingRate: quotedBillingRate
                          });
                        } else {
                          // Initial PO period (Start to first revision date)
                          periodSpecs.push({
                            name: `Actual PO Period 1 (Start to ${sortedRevisions[0].effectiveDate})`,
                            startDate: null,
                            endDate: sortedRevisions[0].effectiveDate,
                            concreteRate: poConcreteRate,
                            steelRatePerKg: poSteelRatePerKg,
                            strandsRatePerKg: poStrandsRatePerKg,
                            labourRate: 350 + (rebarDensity * 5) + 150,
                            margin: estMargin,
                            quotedBillingRate: quotedBillingRate
                          });

                          // Revised PO periods
                          sortedRevisions.forEach((rev: any, rIdx) => {
                            const nextRevDate = sortedRevisions[rIdx + 1] ? sortedRevisions[rIdx + 1].effectiveDate : null;
                            const pConcreteRate = (rev.mixDesignConcreteRates && rev.mixDesignConcreteRates[elGrade] !== undefined && rev.mixDesignConcreteRates[elGrade] > 0)
                              ? rev.mixDesignConcreteRates[elGrade]
                              : poConcreteRate;

                            const pSteelRatePerKg = (rev.steelRatePerTn || rev.steelRate) > 0
                              ? ((rev.steelRatePerTn || rev.steelRate) / 1000)
                              : poSteelRatePerKg;

                            const pStrandsRatePerKg = (rev.strandsRatePerTn || rev.strandsRate) > 0
                              ? ((rev.strandsRatePerTn || rev.strandsRate) / 1000)
                              : poStrandsRatePerKg;

                            const pLabourRate = (rev.labourRatePerCum || rev.labourRate) > 0
                              ? (rev.labourRatePerCum || rev.labourRate)
                              : (350 + (rebarDensity * 5) + 150);

                            const pDirectCost = pConcreteRate + (pSteelRatePerKg * rebarDensity) + (pStrandsRatePerKg * strandsDensity) + pLabourRate + estConsumablesCostPerCum + estMachineryCostPerCum + estAdditionalCostsPerCum;

                            const pMargin = (rev.margin !== undefined && Number(rev.margin) > 0)
                              ? Number(rev.margin)
                              : (rev.margin_revised !== undefined && Number(rev.margin_revised) > 0 ? Number(rev.margin_revised) : (quotedBillingRate - pDirectCost));

                            const pQuotedBillingRate = quotedBillingRate;

                            periodSpecs.push({
                              name: `Actual PO Period ${rIdx + 2} (${rev.revisionName || `Effective ${rev.effectiveDate}`})`,
                              startDate: rev.effectiveDate,
                              endDate: nextRevDate,
                              concreteRate: pConcreteRate,
                              steelRatePerKg: pSteelRatePerKg,
                              strandsRatePerKg: pStrandsRatePerKg,
                              labourRate: pLabourRate,
                              margin: pMargin,
                              quotedBillingRate: pQuotedBillingRate
                            });
                          });
                        }

                        // Filter database elements matching this element type
                        const matchingCastEls = (dbElements || []).filter((el: any) => {
                          const catName = getElCategoryName(el);
                          if (catName.toLowerCase() === item.name.toLowerCase()) return true;
                          if (breakdownCumItems.length === 1) return true;
                          return isElementMatchToCategory(el, item.name) ||
                            (el.sub_type && el.sub_type.trim().toLowerCase() === item.name.trim().toLowerCase()) ||
                            (el.type && el.type.trim().toLowerCase() === item.name.trim().toLowerCase()) ||
                            (el.name && el.name.trim().toLowerCase() === item.name.trim().toLowerCase()) ||
                            (el.mark && isElementMatchToCategory(el.mark, item.name));
                        });

                        // Inject Historical Periods for casted elements whose rates differ from active period specs
                        matchingCastEls.forEach((el: any) => {
                          const isCasted = el.status === "Casted" || el.status === "Verified" || el.status === "Erected" || el.status === "Dispatched" || !!el.casted_date;
                          if (!isCasted) return;

                          const md = typeof el.mould_data === 'string' ? JSON.parse(el.mould_data || '{}') : (el.mould_data || {});
                          const cr = md?.costing_rates;
                          if (cr && cr.margin !== undefined && cr.concreteRate !== undefined) {
                            const matchIdx = periodSpecs.findIndex(p => Math.abs((p.margin ?? estMargin) - cr.margin) < 5);
                            if (matchIdx === -1) {
                              periodSpecs.push({
                                name: `Historic Production (Margin ₹${cr.margin}/m³)`,
                                startDate: el.casted_date ? el.casted_date.split("T")[0] : null,
                                endDate: null,
                                concreteRate: cr.concreteRate,
                                steelRatePerKg: cr.steelRate || poSteelRatePerKg,
                                strandsRatePerKg: cr.strandsRate || poStrandsRatePerKg,
                                labourRate: cr.labourRate || (350 + (rebarDensity * 5) + 150),
                                margin: cr.margin,
                                quotedBillingRate: cr.quotedBillingRate || quotedBillingRate,
                                isHistorical: true
                              });
                            }
                          }
                        });

                        const latestLiveSpec = [...periodSpecs].reverse().find(p => !p.isHistorical) || periodSpecs[0];

                        const getElementPeriodIndex = (el: any) => {
                          const md = typeof el.mould_data === 'string' ? JSON.parse(el.mould_data || '{}') : (el.mould_data || {});
                          const cr = md?.costing_rates;

                          if (cr && cr.margin !== undefined) {
                            const pIdx = periodSpecs.findIndex(p => Math.abs((p.margin ?? estMargin) - cr.margin) < 5);
                            if (pIdx >= 0) return pIdx;
                          }

                          if (!sortedRevisions || sortedRevisions.length === 0) return 0;

                          const baselineKgRate = poSteelRatePerKg;
                          
                          if (cr && cr.steelRate) {
                            const isBaselineSteel = Math.abs(cr.steelRate - baselineKgRate) < 1;
                            if (isBaselineSteel) return 0;

                            // Match against specific rate revision steel rates
                            for (let i = sortedRevisions.length - 1; i >= 0; i--) {
                              const rev = sortedRevisions[i];
                              const revSteelKg = (rev.steelRatePerTn || rev.steelRate) > 0 ? ((rev.steelRatePerTn || rev.steelRate) / 1000) : baselineKgRate;
                              if (Math.abs(cr.steelRate - revSteelKg) < 1) {
                                return i + 1;
                              }
                            }
                          }

                          const castedDateStr = el.casted_date ? el.casted_date.split("T")[0] : (el.created_at ? el.created_at.split("T")[0] : "");
                          for (let i = sortedRevisions.length - 1; i >= 0; i--) {
                            const rev = sortedRevisions[i];
                            if (castedDateStr && castedDateStr >= rev.effectiveDate) {
                              return i + 1;
                            }
                          }
                          return 0;
                        };

                        // Calculate actual production values per period
                        const rawPeriodResults = periodSpecs.map((spec, sIdx) => {
                          let vol = 0;
                          let concreteCost = 0;
                          let steelCost = 0;
                          let strandsCost = 0;
                          let labourCost = 0;
                          let stdLabourCost = 0;
                          let nsLabourCost = 0;

                          matchingCastEls.forEach((el: any) => {
                            const isCasted = el.status === "Casted" || el.status === "Verified" || el.status === "Erected" || el.status === "Dispatched" || !!el.casted_date;
                            if (!isCasted) return;

                            const elPeriodIdx = getElementPeriodIndex(el);
                            if (elPeriodIdx === sIdx) {
                              const md = typeof el.mould_data === 'string' ? JSON.parse(el.mould_data || '{}') : (el.mould_data || {});
                              const sd = typeof el.steel_data === 'string' ? JSON.parse(el.steel_data || '{}') : (el.steel_data || {});
                              const cr = md?.costing_rates;

                              let elVol = 0;
                              if (md?.actuals?.Concrete !== undefined && md.actuals.Concrete !== null && md.actuals.Concrete !== "") {
                                const v = Number(md.actuals.Concrete);
                                if (!isNaN(v) && v > 0) elVol = v;
                              }
                              if (elVol === 0 && md?.paramValues?.volume) {
                                const v = Number(md.paramValues.volume);
                                if (!isNaN(v) && v > 0) elVol = v;
                              }
                              if (elVol === 0 && el.volume) {
                                const v = Number(el.volume);
                                if (!isNaN(v) && v > 0) elVol = v;
                              }
                              
                              // Steel: actual consumption (saved in MT) first, then the design schedule (@/lib/steel-units)
                              const elDesignSteel = getElementDesignSteel(el);
                              const elActRein = Number(md?.actuals?.Reinforcement);
                              let elSteelKg = Number.isFinite(elActRein) && elActRein > 0 ? elActRein * 1000 : elDesignSteel.rebarKg + elDesignSteel.meshKg;
                              if (elSteelKg === 0 && elVol > 0) {
                                elSteelKg = elVol * rebarDensity;
                              }

                              const elActStrands = Number(md?.actuals?.Strands);
                              let elStrandsKg = Number.isFinite(elActStrands) && elActStrands > 0 ? elActStrands * 1000 : elDesignSteel.strandKg;
                              if (elStrandsKg === 0 && elVol > 0) {
                                elStrandsKg = elVol * strandsDensity;
                              }

                              const dynamicConcrete = cr?.concreteRate !== undefined ? cr.concreteRate : spec.concreteRate;
                              const dynamicSteel = cr?.steelRate !== undefined ? cr.steelRate : spec.steelRatePerKg;
                              const dynamicStrands = cr?.strandsRate !== undefined ? cr.strandsRate : spec.strandsRatePerKg;
                              
                              const mLab = cr?.mouldLab !== undefined ? cr.mouldLab : 350;
                              const sLab = cr?.steelLab !== undefined ? cr.steelLab : 5;
                              const cLab = cr?.concLab !== undefined ? cr.concLab : 150;
                              const nsCost = lookupElementNonStandardCost(nonStandardCostsMap, el);
                              const stdLab = (elVol > 0 || elSteelKg > 0 ? mLab : 0) + (elSteelKg * sLab) + (elVol * cLab);
                              const elLabour = stdLab + nsCost;

                              vol += elVol;
                              concreteCost += elVol * dynamicConcrete;
                              steelCost += elSteelKg * dynamicSteel;
                              strandsCost += elStrandsKg * dynamicStrands;
                              stdLabourCost += stdLab;
                              nsLabourCost += nsCost;
                              labourCost += elLabour;
                            }
                          });

                          if (vol === 0 && item.actQty > 0 && periodSpecs.length === 1) {
                            vol = item.actQty;
                          }

                          if (vol > 0) {
                            if (concreteCost === 0) concreteCost = vol * spec.concreteRate;
                            if (steelCost === 0) steelCost = vol * (spec.steelRatePerKg * rebarDensity);
                            if (strandsCost === 0) strandsCost = vol * (spec.strandsRatePerKg * strandsDensity);
                            if (labourCost === 0) {
                              const mLab = 350;
                              const sLab = 5;
                              const cLab = 150;
                              const stdLab = mLab + (vol * rebarDensity * sLab) + (vol * cLab);
                              stdLabourCost = stdLab;
                              labourCost = stdLab;
                            }
                          }

                          const inheritedConsumablesCost = vol * estConsumablesCostPerCum;
                          const inheritedMachineryCost = vol * estMachineryCostPerCum;

                          const totalProductionCost = concreteCost + steelCost + strandsCost + labourCost + inheritedConsumablesCost + inheritedMachineryCost;
                          const pBillingRate = spec.quotedBillingRate || quotedBillingRate;
                          const earnedNetAmt = vol * pBillingRate;
                          
                          // Period unit cost & revised target margin (Quoted Rate is FIXED, so rate hike DECREASES margin)
                          const periodUnitCost = spec.concreteRate + (spec.steelRatePerKg * rebarDensity) + (spec.strandsRatePerKg * strandsDensity) + (vol > 0 ? (labourCost / vol) : (350 + (rebarDensity * 5) + 150)) + estConsumablesCostPerCum + estMachineryCostPerCum;
                          const periodMargin = spec.margin !== undefined ? spec.margin : (pBillingRate - periodUnitCost);
                          const periodMarginDiff = periodMargin - estMargin;
                          
                          const unitCost = vol > 0 ? (totalProductionCost / vol) : periodUnitCost;
                          const realizedMargin = pBillingRate - unitCost;
                          const marginDiff = realizedMargin - estMargin;
                          
                          const profitDone = vol > 0 ? (earnedNetAmt - totalProductionCost) : 0;
                          const profitVariance = vol > 0 ? (profitDone - (vol * estMargin)) : (realizedMargin - estMargin);

                          return {
                            ...spec,
                            vol,
                            earnedNetAmt,
                            concreteCost,
                            steelCost,
                            strandsCost,
                            inheritedConsumablesCost,
                            labourCost,
                            stdLabourCost,
                            nsLabourCost,
                            inheritedMachineryCost,
                            totalProductionCost,
                            unitCost,
                            periodUnitCost,
                            periodMargin,
                            periodMarginDiff,
                            realizedMargin,
                            marginDiff,
                            profitDone,
                            profitVariance
                          };
                        });

                        const activePeriods = rawPeriodResults.filter(p => p.vol > 0);
                        const periodResults = activePeriods.length > 0 ? activePeriods : (rawPeriodResults.length > 0 ? [rawPeriodResults[0]] : []);

                        const totalCastedVol = periodResults.reduce((acc, p) => acc + p.vol, 0);
                        const totalCastedEarnedNet = periodResults.reduce((acc, p) => acc + p.earnedNetAmt, 0);
                        const totalCastedCost = periodResults.reduce((acc, p) => acc + p.totalProductionCost, 0);
                        const totalCastedProfit = periodResults.reduce((acc, p) => acc + p.profitDone, 0);

                        const pendingVol = Math.max(0, tenderVol - totalCastedVol);
                        const pendingEarnedNet = pendingVol * item.billingRate;
                        
                        // Active rate for pending volume is the latest live rate (not historic)
                        const activePeriod = periodResults.find(r => r.name === latestLiveSpec.name) || rawPeriodResults.find(r => r.name === latestLiveSpec.name);
                        const pendingTotalCost = pendingVol * (activePeriod ? activePeriod.periodUnitCost : estTotalUnitCost);
                        const pendingProfit = pendingEarnedNet - pendingTotalCost;

                        return (
                          <tbody key={item.id} className="border-b-2 border-border/80">
                            {/* 1. Quoted Estimate Scope Row (FIXED BASELINE) */}
                            <tr className="border-b border-border/40 hover:bg-muted/20 font-mono text-[11px] bg-blue-50/10 dark:bg-blue-950/10">
                              <td className="px-3 py-2.5 font-semibold text-primary font-sans sticky left-0 z-10 bg-card border-r border-border shadow-[2px_0_5px_-2px_rgba(0,0,0,0.15)] leading-tight">
                                <div className="flex items-center justify-between gap-1 flex-wrap">
                                  <span className="font-bold text-foreground truncate max-w-[200px]">{item.name} (Quoted Estimate)</span>
                                  <span className="px-1.5 py-0.5 rounded text-[9px] font-mono bg-blue-100 dark:bg-blue-900/40 text-blue-800 dark:text-blue-300 border border-blue-200 dark:border-blue-800 font-bold shrink-0">
                                    Quoted Margin ₹{estMargin.toLocaleString('en-IN')}/m³
                                  </span>
                                </div>
                              </td>
                              <td className="px-3 py-2.5 text-center text-muted-foreground">{item.unit}</td>
                              <td className="px-3 py-2.5 text-right font-bold text-blue-700 dark:text-blue-300 bg-blue-50/30 dark:bg-blue-950/20">{tenderVol.toFixed(2)}</td>
                              <td className="px-3 py-2.5 text-right text-muted-foreground">{formatINR(quotedBillingRate)}</td>
                              <td className="px-3 py-2.5 text-right font-bold text-slate-700 dark:text-slate-300">{formatINR(estNetAmt)}</td>
                              <td className="px-3 py-2.5 text-right text-foreground">{formatINR(estConcrete)}</td>
                              <td className="px-3 py-2.5 text-right text-foreground">{formatINR(estSteel)}</td>
                              <td className="px-3 py-2.5 text-right text-foreground">{formatINR(estStrands)}</td>
                              <td className="px-3 py-2.5 text-right text-muted-foreground">{formatINR(estConsumables)}</td>
                              <td className="px-3 py-2.5 text-right text-foreground">{formatINR(estLabour)}</td>
                              <td className="px-3 py-2.5 text-right text-muted-foreground">{formatINR(estMachinery)}</td>
                              <td className="px-3 py-2.5 text-right font-bold text-slate-700 dark:text-slate-300">{formatINR(estTotalCost)}</td>
                              <td className={`px-3 py-2.5 text-right font-bold bg-emerald-50/40 dark:bg-emerald-950/30 ${estProfit >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-destructive"}`}>{formatINR(estProfit)}</td>
                              <td className="px-3 py-2.5 text-center font-bold text-muted-foreground">Baseline</td>
                            </tr>

                            {/* 2. Actual PO & Production Scope Rows (Chronological Periods) */}
                            {totalCastedVol > 0 ? (
                              periodResults.filter(p => p.vol > 0).map((pRes, pIdx) => (
                                <tr key={pIdx} className="border-b border-border/60 hover:bg-muted/20 font-mono text-[11px] bg-emerald-50/20 dark:bg-emerald-950/20">
                                  <td className="px-3 py-2.5 font-semibold text-emerald-900 dark:text-emerald-300 font-sans sticky left-0 z-10 bg-card border-r border-border shadow-[2px_0_5px_-2px_rgba(0,0,0,0.15)] pl-5 leading-tight">
                                    <div className="flex items-center justify-between gap-1 flex-wrap">
                                      <span className="font-semibold text-emerald-900 dark:text-emerald-200 truncate max-w-[190px]">↳ {pRes.name}</span>
                                      <span className={`px-1.5 py-0.5 rounded text-[9px] font-mono border font-bold shrink-0 ${pRes.periodMarginDiff < 0 ? "bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-950 dark:text-amber-200" : "bg-emerald-100 text-emerald-900 border-emerald-300 dark:bg-emerald-950 dark:text-emerald-200"}`}>
                                        {pRes.periodMarginDiff !== 0 ? `Revised Margin ₹${Math.round(pRes.periodMargin).toLocaleString('en-IN')}/m³` : `Quoted Margin ₹${Math.round(estMargin).toLocaleString('en-IN')}/m³`}
                                        {pRes.periodMarginDiff !== 0 && (
                                          <span className="ml-1 text-[8px] font-semibold">
                                            ({pRes.periodMarginDiff < 0 ? "" : "+"}{Math.round(pRes.periodMarginDiff).toLocaleString('en-IN')})
                                          </span>
                                        )}
                                      </span>
                                    </div>
                                  </td>
                                  <td className="px-3 py-2.5 text-center text-muted-foreground">{item.unit}</td>
                                  <td className="px-3 py-2.5 text-right font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-100/40 dark:bg-emerald-900/30">{pRes.vol.toFixed(2)}</td>
                                  <td className="px-3 py-2.5 text-right text-muted-foreground">{formatINR(quotedBillingRate)}</td>
                                  <td className="px-3 py-2.5 text-right font-bold text-emerald-800 dark:text-emerald-200">{formatINR(pRes.earnedNetAmt)}</td>
                                  <td className="px-3 py-2.5 text-right font-bold text-foreground">{formatINR(pRes.concreteCost)}</td>
                                  <td className="px-3 py-2.5 text-right font-bold text-foreground">{formatINR(pRes.steelCost)}</td>
                                  <td className="px-3 py-2.5 text-right font-bold text-foreground">{formatINR(pRes.strandsCost)}</td>
                                  <td className="px-3 py-2.5 text-right text-amber-700 dark:text-amber-300 bg-amber-50/30" title="Inherited from Rate Analysis (not in PO)">
                                    {formatINR(pRes.inheritedConsumablesCost)}
                                  </td>
                                  <td className="px-3 py-2.5 text-right font-bold text-foreground">
                                    <div>{formatINR(pRes.labourCost)}</div>
                                    {pRes.nsLabourCost > 0 && (
                                      <div className="text-[9px] font-mono text-amber-700 dark:text-amber-300 font-normal">
                                        (Std: {formatINR(pRes.stdLabourCost)} + NS: {formatINR(pRes.nsLabourCost)})
                                      </div>
                                    )}
                                  </td>
                                  <td className="px-3 py-2.5 text-right text-amber-700 dark:text-amber-300 bg-amber-50/30" title="Inherited from Rate Analysis (not in PO)">
                                    {formatINR(pRes.inheritedMachineryCost)}
                                  </td>
                                  <td className="px-3 py-2.5 text-right font-bold text-slate-800 dark:text-slate-200">{formatINR(pRes.totalProductionCost)}</td>
                                  <td className={`px-3 py-2.5 text-right font-bold bg-emerald-100/60 dark:bg-emerald-900/50 ${pRes.profitDone >= 0 ? "text-emerald-700 dark:text-emerald-300" : "text-destructive"}`}>
                                    {formatINR(pRes.profitDone)}
                                  </td>
                                  <td className="px-3 py-2.5 text-center font-bold">
                                    <span className={`px-1.5 py-0.5 rounded text-[10px] ${pRes.profitVariance >= 0 ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300" : "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300"}`}>
                                      {pRes.profitVariance >= 0 ? "+" : ""}{formatINR(pRes.profitVariance)}
                                    </span>
                                  </td>
                                </tr>
                              ))
                            ) : (
                              <tr className="border-b border-border/40 font-mono text-[11px] bg-muted/5 text-muted-foreground">
                                <td className="px-3 py-2.5 font-semibold font-sans sticky left-0 z-10 bg-card border-r border-border pl-5 text-muted-foreground">
                                  <span className="truncate max-w-[200px]">↳ Awaiting Casting in PO (0.00 CUM)</span>
                                </td>
                                <td className="px-3 py-2.5 text-center text-muted-foreground">{item.unit}</td>
                                <td className="px-3 py-2.5 text-right text-muted-foreground">0.00</td>
                                <td className="px-3 py-2.5 text-right text-muted-foreground">{formatINR(quotedBillingRate)}</td>
                                <td className="px-3 py-2.5 text-right text-muted-foreground">₹0</td>
                                <td className="px-3 py-2.5 text-right text-muted-foreground">₹0</td>
                                <td className="px-3 py-2.5 text-right text-muted-foreground">₹0</td>
                                <td className="px-3 py-2.5 text-right text-muted-foreground">₹0</td>
                                <td className="px-3 py-2.5 text-right text-muted-foreground">₹0</td>
                                <td className="px-3 py-2.5 text-right text-muted-foreground">₹0</td>
                                <td className="px-3 py-2.5 text-right text-muted-foreground">₹0</td>
                                <td className="px-3 py-2.5 text-right text-muted-foreground">₹0</td>
                                <td className="px-3 py-2.5 text-right text-muted-foreground font-semibold">₹0</td>
                                <td className="px-3 py-2.5 text-center text-muted-foreground">Pending</td>
                              </tr>
                            )}

                            {/* 3. Pending Scope Row */}
                            {pendingVol > 0 && (
                              <tr className="border-b border-border/60 hover:bg-muted/20 font-mono text-[11px] bg-amber-50/20 dark:bg-amber-950/20">
                                <td className="px-3 py-2.5 font-semibold text-amber-900 dark:text-amber-300 font-sans sticky left-0 z-10 bg-card border-r border-border shadow-[2px_0_5px_-2px_rgba(0,0,0,0.15)] pl-5 leading-tight">
                                  <div className="flex items-center justify-between gap-1 flex-wrap">
                                    <span className="font-semibold text-amber-900 dark:text-amber-200">↳ Pending Tender Scope</span>
                                    <span className="px-1.5 py-0.5 rounded text-[9px] font-mono bg-amber-100 dark:bg-amber-900/50 text-amber-900 dark:text-amber-200 border border-amber-300 dark:border-amber-700 font-bold shrink-0">
                                      {activePeriod && activePeriod.periodMarginDiff !== 0 ? `Revised Margin ₹${Math.round(activePeriod.periodMargin).toLocaleString('en-IN')}/m³` : `Quoted Margin ₹${Math.round(estMargin).toLocaleString('en-IN')}/m³`}
                                    </span>
                                  </div>
                                </td>
                                <td className="px-3 py-2.5 text-center text-muted-foreground">{item.unit}</td>
                                <td className="px-3 py-2.5 text-right font-bold text-amber-700 dark:text-amber-300 bg-amber-100/40 dark:bg-amber-900/30">{pendingVol.toFixed(2)}</td>
                                <td className="px-3 py-2.5 text-right text-muted-foreground">{formatINR(item.billingRate)}</td>
                                <td className="px-3 py-2.5 text-right font-bold text-amber-800 dark:text-amber-200">{formatINR(pendingEarnedNet)}</td>
                                <td className="px-3 py-2.5 text-right text-muted-foreground">{formatINR(pendingVol * (activePeriod ? activePeriod.concreteRate : estConcreteCostPerCum))}</td>
                                <td className="px-3 py-2.5 text-right text-muted-foreground">{formatINR(pendingVol * (activePeriod ? (activePeriod.steelRatePerKg * rebarDensity) : estSteelCostPerCum))}</td>
                                <td className="px-3 py-2.5 text-right text-muted-foreground">{formatINR(pendingVol * (activePeriod ? (activePeriod.strandsRatePerKg * strandsDensity) : estStrandsCostPerCum))}</td>
                                <td className="px-3 py-2.5 text-right text-muted-foreground">{formatINR(pendingVol * estConsumablesCostPerCum)}</td>
                                <td className="px-3 py-2.5 text-right text-muted-foreground">{formatINR(pendingVol * (activePeriod ? activePeriod.labourRate : estLabourCostPerCum))}</td>
                                <td className="px-3 py-2.5 text-right text-muted-foreground">{formatINR(pendingVol * estMachineryCostPerCum)}</td>
                                <td className="px-3 py-2.5 text-right font-bold text-slate-700 dark:text-slate-300">{formatINR(pendingTotalCost)}</td>
                                <td className="px-3 py-2.5 text-right text-muted-foreground bg-muted/5 font-semibold">-</td>
                                <td className="px-3 py-2.5 text-center font-bold">
                                  <span className={`px-1.5 py-0.5 rounded text-[10px] ${pendingProfit >= 0 ? "bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-300" : "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300"} font-bold`}>
                                    {formatINR(pendingProfit)} ({tenderVol > 0 ? ((pendingVol / tenderVol) * 100).toFixed(1) : 0}%)
                                  </span>
                                </td>
                              </tr>
                            )}
                          </tbody>
                        );
                      });
                      })()}

                      {/* Summary row for Production */}
                      <tbody className="bg-muted/20 font-bold font-mono text-[11px] text-foreground border-t-2 border-border">
                        <tr>
                          <td className="px-3 py-2 font-sans font-bold sticky left-0 z-10 bg-muted/20 border-r border-border shadow-[2px_0_5px_-2px_rgba(0,0,0,0.15)]">Production Total (CUM)</td>
                          <td className="px-3 py-2 text-center">CUM</td>
                          <td className="px-3 py-2 text-right text-blue-700 dark:text-blue-300">{breakdownProductionTotals.tenderQty.toFixed(2)}</td>
                          <td className="px-3 py-2"></td>
                          <td className="px-3 py-2 text-right text-primary">{formatINR(breakdownProductionTotals.netAmount)}</td>
                          <td className="px-3 py-2 text-right">{formatINR(breakdownProductionTotals.concreteCost)}</td>
                          <td className="px-3 py-2 text-right">{formatINR(breakdownProductionTotals.steelCost)}</td>
                          <td className="px-3 py-2 text-right">{formatINR(breakdownProductionTotals.strandsCost)}</td>
                          <td className="px-3 py-2 text-right">{formatINR(breakdownProductionTotals.consumableCost)}</td>
                          <td className="px-3 py-2 text-right">
                            <div>{formatINR(breakdownProductionTotals.labourCost)}</div>
                            {dashboardRows.performance.totalPerfNSLabourCost > 0 && (
                              <div className="text-[9px] font-mono text-amber-700 dark:text-amber-300 font-normal">
                                (Std: {formatINR(breakdownProductionTotals.labourCost - dashboardRows.performance.totalPerfNSLabourCost)} + NS: {formatINR(dashboardRows.performance.totalPerfNSLabourCost)})
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2 text-right">{formatINR(breakdownProductionTotals.machineryCost)}</td>
                          <td className="px-3 py-2 text-right text-slate-700 dark:text-slate-300">{formatINR(breakdownProductionTotals.totalCost)}</td>
                          <td className={`px-3 py-2 text-right ${breakdownProductionTotals.totalProjectedProfit >= 0 ? "text-emerald-700 dark:text-emerald-300" : "text-destructive"}`}>{formatINR(breakdownProductionTotals.totalProjectedProfit)}</td>
                          <td className="px-3 py-2 text-center">{breakdownProductionTotals.tenderQty > 0 ? ((breakdownProductionTotals.actQty / breakdownProductionTotals.tenderQty) * 100).toFixed(1) : 0}%</td>
                        </tr>
                      </tbody>

                      {breakdownOtherItems.length > 0 && (
                        <tbody>
                          {breakdownOtherItems.map(item => {
                            return (
                              <tr key={item!.id} className="border-b border-border hover:bg-muted/30 font-mono text-[11px]">
                                <td className="px-3 py-2 font-semibold text-primary font-sans sticky left-0 z-10 bg-card border-r border-border shadow-[2px_0_5px_-2px_rgba(0,0,0,0.15)]">
                                  <span>{item!.name}</span>
                                </td>
                                <td className="px-3 py-2 text-center text-muted-foreground">{item!.unit}</td>
                                <td className="px-3 py-2 text-right text-muted-foreground">{item!.qty.toFixed(2)}</td>
                                <td className="px-3 py-2 text-right text-muted-foreground">{formatINR(item!.billingRate)}</td>
                                <td className="px-3 py-2 text-right text-primary font-bold">{formatINR(item!.netAmount)}</td>
                                <td className="px-3 py-2 text-right bg-slate-50 dark:bg-slate-900 text-slate-400">Rs. 0</td>
                                <td className="px-3 py-2 text-right bg-slate-50 dark:bg-slate-900 text-slate-400">Rs. 0</td>
                                <td className="px-3 py-2 text-right bg-slate-50 dark:bg-slate-900 text-slate-400">Rs. 0</td>
                                <td className="px-3 py-2 text-right bg-slate-50 dark:bg-slate-900 text-slate-400">Rs. 0</td>
                                <td className="px-3 py-2 text-right text-foreground">{formatINR(item!.actualLabourCost)}</td>
                                <td className="px-3 py-2 text-right bg-slate-50 dark:bg-slate-900 text-slate-400">Rs. 0</td>
                                <td className="px-3 py-2 text-right font-bold text-slate-700 dark:text-slate-300">{formatINR(item!.totalActualCostForEl)}</td>
                                <td className={`px-3 py-2 text-right font-bold ${item!.totalProjectedProfit >= 0 ? "text-emerald-700 dark:text-emerald-300" : "text-destructive"}`}>{formatINR(item!.totalProjectedProfit)}</td>
                                <td className="px-3 py-2 text-center font-bold text-slate-600 dark:text-slate-400">{item!.completionPct.toFixed(1)}%</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      )}
                    </table>
                  </div>
                </div>
              </TabsContent>

              {/* ── POST-PRODUCTION EXPENSES TAB ── */}
              <TabsContent value="post-production-expenses" className="space-y-6">
                {/* Soft Lifecycle Alert if < 100% */}
                {castedPct < 100 && (
                  <div className="bg-amber-500/10 border border-amber-500/30 text-amber-900 dark:text-amber-200 rounded-sm p-3.5 flex items-start gap-3">
                    <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                    <div className="text-xs space-y-0.5 font-sans">
                      <div className="font-bold text-amber-800 dark:text-amber-300">
                        Provisional Entry ({castedPct.toFixed(1)}% Casted / Produced)
                      </div>
                      <p className="text-muted-foreground leading-relaxed">
                        Most post-production costs (transportation, erection, machinery deployment) are usually finalized after casting is 100% complete. You can enter provisional or advance figures now, and update them as invoices arrive.
                      </p>
                    </div>
                  </div>
                )}

                {/* 1. Summary Cards Row */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  {/* Baseline Card */}
                  <div className="bg-card border border-border p-4 rounded-sm shadow-sm space-y-1">
                    <div className="text-[10px] font-mono uppercase font-bold text-muted-foreground tracking-wider flex items-center justify-between">
                      <span>Total Projected Profit</span>
                      <span className="text-[10px] text-muted-foreground font-normal lowercase">(before post-prod)</span>
                    </div>
                    <div className="text-xl font-mono font-bold text-foreground">
                      {formatINR(breakdownFinalTotals.totalProjectedProfit)}
                    </div>
                    <div className="text-[11px] text-muted-foreground flex items-center gap-1.5 pt-0.5">
                      <span>Production stage:</span>
                      <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                        {formatINR(breakdownFinalTotals.earnedProfit)} earned + {formatINR(breakdownFinalTotals.pendingProfit)} pending
                      </span>
                    </div>
                  </div>

                  {/* Cost Card */}
                  <div className="bg-card border border-rose-500/30 bg-rose-500/5 p-4 rounded-sm shadow-sm space-y-1">
                    <div className="text-[10px] font-mono uppercase font-bold text-rose-600 dark:text-rose-400 tracking-wider flex items-center justify-between">
                      <span className="flex items-center gap-1.5"><Truck className="w-3.5 h-3.5" /> Post-Production Expenses</span>
                      <span className="text-[10px] font-mono font-semibold">{editingPostProductionExpenses.length} lines</span>
                    </div>
                    <div className="text-xl font-mono font-bold text-rose-600 dark:text-rose-400">
                      - {formatINR(totalPostProductionExpenses)}
                    </div>
                    <div className="text-[11px] text-muted-foreground pt-0.5">
                      Lump-sum actuals (Transportation, Erection, Machinery, Other)
                    </div>
                  </div>

                  {/* Final Net Profit Card */}
                  <div className="bg-card border border-emerald-500/40 bg-emerald-500/5 p-4 rounded-sm shadow-sm space-y-1">
                    <div className="text-[10px] font-mono uppercase font-bold text-emerald-700 dark:text-emerald-300 tracking-wider flex items-center justify-between">
                      <span>Net Profit After Expenses</span>
                      <span className="text-[10px] font-mono font-bold text-emerald-600">Final Balance</span>
                    </div>
                    <div className={`text-xl font-mono font-bold ${finalNetProfitAfterExpenses >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-destructive"}`}>
                      {formatINR(finalNetProfitAfterExpenses)}
                    </div>
                    <div className="text-[11px] text-muted-foreground pt-0.5">
                      {breakdownFinalTotals.netAmount > 0 
                        ? `Final profit margin: ${((finalNetProfitAfterExpenses / breakdownFinalTotals.netAmount) * 100).toFixed(1)}% of total revenue`
                        : "True bottom-line project return"}
                    </div>
                  </div>
                </div>

                {/* 2. Expense Entry Table */}
                <div className="bg-card border border-border rounded-sm shadow-sm overflow-hidden">
                  <div className="p-4 bg-muted/30 border-b border-border flex justify-between items-center flex-wrap gap-4">
                    <div>
                      <h4 className="font-bold text-xs uppercase text-foreground tracking-wider font-mono flex items-center gap-2 flex-wrap">
                        <Truck className="w-4 h-4 text-primary" /> Post-Production Spend Log - {selectedProject?.project_name || selectedProjectCode}
                        {isTankProject && (
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-primary/10 text-primary border border-primary/25">
                            {selectedTankOrder
                              ? (selectedTankOrder.isStock ? "Buffer Stock" : `Order #${selectedTankOrder.orderNo}`)
                              : "All Tank Orders"}
                          </span>
                        )}
                      </h4>
                      <p className="text-[11px] text-muted-foreground mt-0.5 font-sans">
                        Record actual lump-sum project expenses that occur post-casting. Multiple invoices can be recorded under the same category.
                      </p>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          const pId = selectedProject?.id || selectedProjectCode || "temp-proj";
                          setEditingPostProductionExpenses(prev => [
                            ...prev,
                            {
                              id: `exp-${Date.now()}-${prev.length + 1}`,
                              project_id: pId,
                              category: "Other",
                              label: "",
                              amount: 0,
                              remarks: (isTankProject && selectedTankOrder)
                                ? withExpenseOrderTag("", selectedTankOrder.orderNo)
                                : "",
                              entered_at: new Date().toISOString(),
                              updated_at: new Date().toISOString(),
                            }
                          ]);
                        }}
                        className="h-8 font-mono text-[10px] uppercase tracking-wider font-bold"
                      >
                        <Plus className="w-3.5 h-3.5 mr-1" /> Add Expense Line
                      </Button>

                      <Button
                        size="sm"
                        onClick={() => savePostProductionExpensesMutation.mutate(editingPostProductionExpenses)}
                        disabled={savePostProductionExpensesMutation.isPending}
                        className="h-8 font-mono text-[10px] uppercase tracking-wider font-bold bg-primary hover:bg-primary/90 text-primary-foreground shadow-sm"
                      >
                        <Save className="w-3.5 h-3.5 mr-1" />
                        {savePostProductionExpensesMutation.isPending ? "Saving..." : "Save Expenses"}
                      </Button>
                    </div>
                  </div>

                  <div className="overflow-x-auto p-4">
                    <table className="w-full text-xs text-left border-collapse border border-border font-mono">
                      <thead>
                        <tr className="bg-muted/50 uppercase tracking-wider mono text-[10px] text-muted-foreground">
                          <th className="px-3 py-2.5 border border-border w-[50px] text-center font-bold">#</th>
                          <th className="px-3 py-2.5 border border-border w-[200px] font-bold">Category</th>
                          <th className="px-3 py-2.5 border border-border w-[240px] font-bold">Label / Subtitle</th>
                          <th className="px-3 py-2.5 border border-border text-right w-[160px] font-bold text-rose-600 dark:text-rose-400">Actual Amount (₹)</th>
                          <th className="px-3 py-2.5 border border-border font-bold">Remarks / Reference Invoice</th>
                          <th className="px-3 py-2.5 border border-border w-[60px] text-center font-bold">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {editingPostProductionExpenses.map((expense, idx) => {
                          const isOther = expense.category === "Other";
                          const isLabelMissing = isOther && (!expense.label || !expense.label.trim());
                          const isAmountInvalid = expense.amount < 0 || isNaN(expense.amount);
                          const expOrderTag = extractExpenseOrderNo(expense);
                          const activeOrderScope = selectedTankOrder?.orderNo || expOrderTag;

                          return (
                            <tr key={expense.id || idx} className="hover:bg-muted/30 transition-colors">
                              <td className="px-3 py-2 text-center text-muted-foreground border-r border-border font-mono">{idx + 1}</td>
                              
                              {/* Category Dropdown */}
                              <td className="p-0 border-r border-border">
                                <select
                                  value={expense.category}
                                  onChange={(e) => {
                                    const newCat = e.target.value as PostProductionCategory;
                                    setEditingPostProductionExpenses(prev => prev.map((item, i) => i === idx ? { ...item, category: newCat } : item));
                                  }}
                                  className="w-full h-9 px-3 text-xs border-0 rounded-none focus:outline-none focus:ring-1 focus:ring-primary bg-transparent font-sans font-semibold text-foreground cursor-pointer"
                                >
                                  {POST_PRODUCTION_CATEGORIES.map(cat => (
                                    <option key={cat} value={cat}>{cat}</option>
                                  ))}
                                </select>
                              </td>

                              {/* Label (shown/required for Other, optional for others) */}
                              <td className="p-0 border-r border-border relative">
                                <Input
                                  value={expense.label || ""}
                                  onChange={(e) => {
                                    const newLabel = e.target.value;
                                    setEditingPostProductionExpenses(prev => prev.map((item, i) => i === idx ? { ...item, label: newLabel } : item));
                                  }}
                                  placeholder={isOther ? "Required for 'Other' (e.g. Site Security)" : "Optional line description"}
                                  className={`w-full h-9 px-3 text-xs border-0 rounded-none focus-visible:ring-1 focus-visible:ring-primary focus:outline-none bg-transparent font-sans ${isLabelMissing ? "placeholder:text-rose-500 bg-rose-50/20" : ""}`}
                                />
                                {isLabelMissing && (
                                  <span className="absolute right-2 top-2.5 text-[9px] text-rose-500 font-sans font-bold uppercase">Required</span>
                                )}
                              </td>

                              {/* Amount (₹) */}
                              <td className="p-0 border-r border-border relative">
                                <Input
                                  type="number"
                                  min="0"
                                  step="any"
                                  value={expense.amount === 0 ? "0" : expense.amount || ""}
                                  onChange={(e) => {
                                    const rawVal = e.target.value;
                                    const numVal = rawVal === "" ? 0 : parseFloat(rawVal);
                                    setEditingPostProductionExpenses(prev => prev.map((item, i) => i === idx ? { ...item, amount: isNaN(numVal) ? 0 : numVal } : item));
                                  }}
                                  className={`w-full h-9 px-3 text-xs border-0 rounded-none focus-visible:ring-1 focus-visible:ring-primary focus:outline-none bg-transparent text-right font-mono font-bold text-rose-600 dark:text-rose-400 ${isAmountInvalid ? "bg-rose-50 text-rose-600" : ""}`}
                                />
                              </td>

                              {/* Remarks */}
                              <td className="p-0 border-r border-border">
                                <div className="flex items-center">
                                  {isTankProject && !selectedTankOrder && expOrderTag && (
                                    <span className="ml-2 shrink-0 px-1.5 py-0.5 rounded bg-primary/10 text-primary border border-primary/25 text-[9px] font-bold font-mono">
                                      Order #{expOrderTag}
                                    </span>
                                  )}
                                  <Input
                                    value={stripExpenseOrderTag(expense.remarks)}
                                    onChange={(e) => {
                                      const rawText = e.target.value;
                                      const nextRem = (isTankProject && activeOrderScope)
                                        ? withExpenseOrderTag(rawText, activeOrderScope)
                                        : rawText;
                                      setEditingPostProductionExpenses(prev => prev.map((item, i) => i === idx ? { ...item, remarks: nextRem } : item));
                                    }}
                                    placeholder="Invoice #, vendor name, notes..."
                                    className="w-full h-9 px-3 text-xs border-0 rounded-none focus-visible:ring-1 focus-visible:ring-primary focus:outline-none bg-transparent font-sans"
                                  />
                                </div>
                              </td>

                              {/* Delete Button */}
                              <td className="p-0 text-center">
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  onClick={() => {
                                    setEditingPostProductionExpenses(prev => prev.filter((_, i) => i !== idx));
                                  }}
                                  className="h-7 w-7 text-muted-foreground hover:text-destructive rounded-none mx-auto"
                                  title="Remove expense line"
                                >
                                  <Trash2 className="w-3.5 h-3.5 text-red-600 dark:text-red-400" />
                                </Button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                      <tfoot>
                        <tr className="bg-slate-100 dark:bg-slate-800/80 font-mono text-xs font-bold border-t-2 border-border">
                          <td colSpan={3} className="px-4 py-3 text-right uppercase tracking-wider font-sans border-r border-border text-foreground">
                            Total Post-Production Expenses
                          </td>
                          <td className="px-3 py-3 text-right font-bold text-rose-600 dark:text-rose-400 border-r border-border text-sm">
                            {formatINR(totalPostProductionExpenses)}
                          </td>
                          <td colSpan={2} className="px-3 py-3 text-muted-foreground text-[11px] font-sans">
                            Deducted directly from project profit
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>

                  {/* Breakdown Summary by Category */}
                  <div className="p-4 bg-muted/10 border-t border-border">
                    <h5 className="font-mono text-[11px] font-bold uppercase tracking-wider text-muted-foreground mb-3">
                      Expense Summary by Category
                    </h5>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      {POST_PRODUCTION_CATEGORIES.map(cat => {
                        const catTotal = editingPostProductionExpenses
                          .filter(e => e.category === cat)
                          .reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
                        const count = editingPostProductionExpenses.filter(e => e.category === cat).length;

                        return (
                          <div key={cat} className="bg-background border border-border p-2.5 rounded-sm shadow-2xs font-mono">
                            <div className="text-[10px] text-muted-foreground font-semibold flex justify-between">
                              <span>{cat}</span>
                              <span>{count} line{count !== 1 ? "s" : ""}</span>
                            </div>
                            <div className="text-sm font-bold text-foreground mt-0.5">
                              {formatINR(catTotal)}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </TabsContent>

              {/* LEDGERS TAB */}
              <TabsContent value="ledgers" className="space-y-6">
                {/* Actuals Input Ledger Table */}
                <div className="bg-card border border-border rounded-sm shadow-sm overflow-hidden">
                  <div className="p-3 bg-muted/30 border-b border-border flex justify-between items-center">
                    <h4 className="font-bold text-xs uppercase text-foreground tracking-wider font-mono">Actuals Input Ledger (Logistics, Erection & Misc)</h4>
                    <span className="text-[10px] text-muted-foreground">Manual inputs for non-production items</span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left whitespace-nowrap">
                      <thead className="bg-muted/50 border-b border-border uppercase tracking-wider mono text-[10px] text-muted-foreground">
                        <tr>
                          <th className="px-4 py-2 w-1/4">Item Name</th>
                          <th className="px-4 py-2 w-1/4">Tender Qty</th>
                          <th className="px-4 py-2 w-1/4">Actual Qty Done</th>
                          <th className="px-4 py-2 w-1/4">Labour Cost (Act)</th>
                        </tr>
                      </thead>
                      <tbody>
                        {editingBOQ.filter(item => item.unit !== "CUM").map((item) => (
                          <tr key={item.id} className="border-b border-border hover:bg-muted/30">
                            <td className="px-4 py-2 font-bold text-primary">{item.name}</td>
                            <td className="px-4 py-2 font-mono text-muted-foreground">{item.qty} {item.unit}</td>
                            <td className="px-4 py-2 font-mono">
                              <Input type="number" className="h-8 w-32 text-xs font-mono bg-card" placeholder="0.00" value={item.actualQtyOverride ?? ""} onChange={(e) => handleCellChange(item.id, "actualQtyOverride", e.target.value)} />
                            </td>
                            <td className="px-4 py-2 font-mono">
                              <Input type="number" className="h-8 w-32 text-xs font-mono bg-card" placeholder="0.00" value={item.actualLabourCostOverride ?? ""} onChange={(e) => handleCellChange(item.id, "actualLabourCostOverride", e.target.value)} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>


                {/* Rollup Profit Build-Up Sheet */}
                <div className="bg-card border border-border rounded-sm shadow-sm overflow-hidden">
                  <div className="p-4 bg-muted/10 border-b border-border">
                    <div className="flex justify-between items-center">
                      <div>
                        <h4 className="font-bold text-sm uppercase text-foreground tracking-wider font-mono">Precast Production Profit Build-up Sheet</h4>
                        <p className="text-xs text-muted-foreground">Detailed financial statement by element type</p>
                      </div>
                      <div className="text-right">
                        <span className="text-[10px] uppercase font-bold text-muted-foreground tracking-widest block mono">Project Name</span>
                        <span className="text-sm font-bold tracking-tight text-primary font-mono">{selectedProject?.project_name || "Annalakshmi"}</span>
                      </div>
                    </div>
                  </div>
                  <div className="max-h-[500px] overflow-y-auto overflow-x-auto relative">
                    {isElementsLoading ? (
                      <div className="text-center py-12 text-sm text-muted-foreground">Loading elements...</div>
                    ) : (
                      <table className="w-full text-xs text-left border-collapse whitespace-nowrap">
                        <thead className="bg-muted/30 border-b border-border uppercase tracking-wider mono text-[10px] text-muted-foreground">
                          <tr>
                            <th className="px-3 py-2 sticky left-0 top-0 z-30 bg-muted/30 border-r border-border shadow-[2px_0_5px_-2px_rgba(0,0,0,0.15)] font-bold">Element type</th>
                            <th className="px-3 py-2 sticky top-0 z-20 bg-muted/30 border-b border-border shadow-[inset_0_-1px_0_rgba(0,0,0,0.1)]">Unit</th>
                            <th className="px-3 py-2 sticky top-0 z-20 bg-muted/30 border-b border-border shadow-[inset_0_-1px_0_rgba(0,0,0,0.1)] text-right">Concrete Qty</th>
                            <th className="px-3 py-2 sticky top-0 z-20 bg-muted/30 border-b border-border shadow-[inset_0_-1px_0_rgba(0,0,0,0.1)] text-right">Billing Rate/unit</th>
                            <th className="px-3 py-2 sticky top-0 z-20 bg-muted/30 border-b border-border shadow-[inset_0_-1px_0_rgba(0,0,0,0.1)] text-right">Basic Amount</th>
                            <th className="px-3 py-2 sticky top-0 z-20 bg-muted/30 border-b border-border shadow-[inset_0_-1px_0_rgba(0,0,0,0.1)] text-right">GST 18%</th>
                            <th className="px-3 py-2 sticky top-0 z-20 bg-muted/30 border-b border-border shadow-[inset_0_-1px_0_rgba(0,0,0,0.1)] text-right">Net Amount</th>
                            <th className="px-3 py-2 sticky top-0 z-20 bg-muted/30 border-b border-border shadow-[inset_0_-1px_0_rgba(0,0,0,0.1)] text-right">Concrete Cost</th>
                            <th className="px-3 py-2 sticky top-0 z-20 bg-muted/30 border-b border-border shadow-[inset_0_-1px_0_rgba(0,0,0,0.1)] text-right">Steel Cost</th>
                            <th className="px-3 py-2 sticky top-0 z-20 bg-muted/30 border-b border-border shadow-[inset_0_-1px_0_rgba(0,0,0,0.1)] text-right">Strands Cost</th>
                            <th className="px-3 py-2 sticky top-0 z-20 bg-muted/30 border-b border-border shadow-[inset_0_-1px_0_rgba(0,0,0,0.1)] text-right">Consumable Cost</th>
                            <th className="px-3 py-2 sticky top-0 z-20 bg-muted/30 border-b border-border shadow-[inset_0_-1px_0_rgba(0,0,0,0.1)] text-right">Labour Cost</th>
                            <th className="px-3 py-2 sticky top-0 z-20 bg-muted/30 border-b border-border shadow-[inset_0_-1px_0_rgba(0,0,0,0.1)] text-right">Machinery Cost</th>
                            <th className="px-3 py-2 sticky top-0 z-20 bg-muted/30 border-b border-border shadow-[inset_0_-1px_0_rgba(0,0,0,0.1)] text-right">Total Cost</th>
                            <th className="px-3 py-2 sticky top-0 z-20 bg-muted/30 border-b border-border shadow-[inset_0_-1px_0_rgba(0,0,0,0.1)] text-right">Actual Profit</th>
                          </tr>
                        </thead>
                        <tbody>
                          {dashboardRows.rows.map((row, idx) => {
                            return (
                              <tr key={row.id} className="border-b border-border hover:bg-muted/30 font-mono text-[11px]">
                                <td className="px-3 py-2 font-semibold text-primary font-sans sticky left-0 z-10 bg-card border-r border-border shadow-[2px_0_5px_-2px_rgba(0,0,0,0.15)]">{row.name}</td>
                                <td className="px-3 py-2 text-muted-foreground font-sans">{row.unit}</td>
                                <td className="px-3 py-2 text-right font-bold text-slate-700 dark:text-slate-300">{row.actQty.toFixed(2)}</td>
                                <td className="px-3 py-2 text-right text-muted-foreground">{formatINR(row.billingRate)}</td>
                                <td className="px-3 py-2 text-right font-bold text-slate-600 dark:text-slate-400">{formatINR(row.basicAmount)}</td>
                                <td className="px-3 py-2 text-right text-slate-500 dark:text-slate-400">{formatINR(row.gst)}</td>
                                <td className="px-3 py-2 text-right text-primary font-bold">{formatINR(row.netAmount)}</td>
                                <td className="px-3 py-2 text-right text-slate-500 dark:text-slate-400">{formatINR(row.actualConcreteCost)}</td>
                                <td className="px-3 py-2 text-right text-slate-500 dark:text-slate-400">{formatINR(row.actualSteelCost)}</td>
                                <td className="px-3 py-2 text-right text-slate-500 dark:text-slate-400">{formatINR(row.actualStrandsCost)}</td>
                                <td className="px-3 py-2 text-right text-slate-500 dark:text-slate-400">{formatINR(row.actualConsumableCost)}</td>
                                <td className="px-3 py-2 text-right text-slate-500 dark:text-slate-400">{formatINR(row.actualLabourCost)}</td>
                                <td className="px-3 py-2 text-right text-slate-500 dark:text-slate-400">{formatINR(row.actualMachineryCost)}</td>
                                <td className="px-3 py-2 text-right font-bold text-slate-700 dark:text-slate-300">{formatINR(row.totalActualCostForEl)}</td>
                                <td className={`px-3 py-2 text-right font-bold ${row.actualProfit >= 0 ? 'text-emerald-600' : 'text-red-600 dark:text-red-400'}`}>{formatINR(row.actualProfit)}</td>
                              </tr>
                            );
                          })}

                          {/* Total row */}
                          <tr className="bg-slate-100 dark:bg-slate-800 font-bold text-slate-900 dark:text-slate-50 border-t-2 border-border font-mono text-[11px]">
                            <td className="px-3 py-2 font-sans font-bold sticky left-0 z-10 bg-slate-100 dark:bg-slate-800 border-r border-border shadow-[2px_0_5px_-2px_rgba(0,0,0,0.15)]">Total Amount</td>
                            <td className="px-3 py-2"></td>
                            <td className="px-3 py-2 text-right"></td>
                            <td className="px-3 py-2"></td>
                            <td className="px-3 py-2 text-right">{formatINR(dashboardRows.totals.totalCastedRevenue)}</td>
                            <td className="px-3 py-2 text-right">{formatINR(dashboardRows.totals.totalCastedRevenue * 0.18)}</td>
                            <td className="px-3 py-2 text-right text-primary">{formatINR(dashboardRows.totals.totalCastedRevenue * 1.18)}</td>
                            <td className="px-3 py-2 text-right">{formatINR(dashboardRows.totals.totalCastedConcreteCost)}</td>
                            <td className="px-3 py-2 text-right">{formatINR(dashboardRows.totals.totalCastedSteelCost)}</td>
                            <td className="px-3 py-2 text-right">{formatINR(dashboardRows.totals.totalCastedStrandsCost)}</td>
                            <td className="px-3 py-2 text-right">{formatINR(dashboardRows.totals.totalCastedConsumableCost)}</td>
                            <td className="px-3 py-2 text-right">{formatINR(dashboardRows.totals.totalCastedLabourCost)}</td>
                            <td className="px-3 py-2 text-right">{formatINR(dashboardRows.totals.totalCastedMachineryCost)}</td>
                            <td className="px-3 py-2 text-right text-slate-700 dark:text-slate-300">{formatINR(dashboardRows.totals.totalCastedCost)}</td>
                            <td className="px-3 py-2 text-right text-emerald-600">{formatINR(dashboardRows.totals.totalCastedProfit)}</td>
                          </tr>
                        </tbody>
                      </table>
                    )}
                  </div>
                </div>

              </TabsContent>
            </Tabs>
          </div>
        )}

      </div>

      <Dialog open={selectedBreakdown !== null} onOpenChange={(open) => { if (!open) setSelectedBreakdown(null); }}>
        <DialogContent className="max-w-md p-6 bg-card border border-border/80 shadow-2xl rounded-xl">
          <DialogHeader>
            <div className="flex items-center gap-2 mb-1">
              <div className="p-1.5 rounded-md bg-primary/10 text-primary">
                <Layers className="w-4 h-4" />
              </div>
              <DialogTitle className="text-sm font-bold uppercase tracking-wider font-mono text-primary">
                {selectedBreakdown?.title}
              </DialogTitle>
            </div>
            <DialogDescription className="text-xs text-muted-foreground">
              Itemized Material Quantity & Rate Breakdown
            </DialogDescription>
          </DialogHeader>

          {selectedBreakdown && (() => {
            const concreteAvgRate = selectedBreakdown.vol > 0 ? (selectedBreakdown.concreteCost / selectedBreakdown.vol) : 0;
            const steelAvgRate = selectedBreakdown.steelKg > 0 ? (selectedBreakdown.steelCost / selectedBreakdown.steelKg) : 0;
            const strandsAvgRate = selectedBreakdown.strandsKg > 0 ? (selectedBreakdown.strandsCost / selectedBreakdown.strandsKg) : 0;
            const consumableAvgRate = selectedBreakdown.vol > 0 ? (selectedBreakdown.consumableCost / selectedBreakdown.vol) : 0;
            const totalMaterialCost = selectedBreakdown.concreteCost + selectedBreakdown.steelCost + selectedBreakdown.strandsCost;

            return (
              <div className="space-y-4 my-2">
                <div className="bg-muted/30 p-4 rounded-xl border border-border/70 space-y-3.5 text-xs">
                  {/* Concrete */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 border-b border-border/50 pb-2.5">
                    <div>
                      <span className="font-bold text-foreground uppercase text-[11px] tracking-wider font-mono block">Concrete Volume</span>
                      <span className="text-[10px] text-muted-foreground font-mono">{selectedBreakdown.vol.toFixed(2)} m³ @ ₹{Math.round(concreteAvgRate).toLocaleString('en-IN')}/m³</span>
                    </div>
                    <span className="font-mono text-primary font-bold text-sm text-right">
                      ₹{Math.round(selectedBreakdown.concreteCost).toLocaleString('en-IN')}
                    </span>
                  </div>

                  {/* Steel */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 border-b border-border/50 pb-2.5">
                    <div>
                      <span className="font-bold text-foreground uppercase text-[11px] tracking-wider font-mono block">Reinforcement Steel</span>
                      <span className="text-[10px] text-muted-foreground font-mono">{selectedBreakdown.steelKg.toFixed(1)} kg @ ₹{Math.round(steelAvgRate).toLocaleString('en-IN')}/kg</span>
                    </div>
                    <span className="font-mono text-primary font-bold text-sm text-right">
                      ₹{Math.round(selectedBreakdown.steelCost).toLocaleString('en-IN')}
                    </span>
                  </div>

                  {/* Strands */}
                  {selectedBreakdown.strandsCost > 0 && (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 border-b border-border/50 pb-2.5">
                      <div>
                        <span className="font-bold text-foreground uppercase text-[11px] tracking-wider font-mono block">Prestress Strands</span>
                        <span className="text-[10px] text-muted-foreground font-mono">{selectedBreakdown.strandsKg.toFixed(1)} kg @ ₹{Math.round(strandsAvgRate).toLocaleString('en-IN')}/kg</span>
                      </div>
                      <span className="font-mono text-primary font-bold text-sm text-right">
                        ₹{Math.round(selectedBreakdown.strandsCost).toLocaleString('en-IN')}
                      </span>
                    </div>
                  )}

                  {/* Consumables (Shown separately for transparency) */}
                  {selectedBreakdown.consumableCost > 0 && (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 border-t border-dashed border-border/60 pt-2 text-muted-foreground">
                      <div>
                        <span className="font-semibold uppercase text-[10px] tracking-wider font-mono block">Consumables / Chemical (Separate Column)</span>
                        <span className="text-[10px] font-mono">{selectedBreakdown.vol.toFixed(2)} m³ @ ₹{Math.round(consumableAvgRate).toLocaleString('en-IN')}/m³</span>
                      </div>
                      <span className="font-mono font-bold text-xs text-right">
                        ₹{Math.round(selectedBreakdown.consumableCost).toLocaleString('en-IN')}
                      </span>
                    </div>
                  )}
                </div>

                <div className="flex justify-between items-center bg-gradient-to-r from-primary/10 via-card to-primary/5 p-4 rounded-xl border border-primary/30 shadow-xs">
                  <div className="flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-primary" />
                    <span className="uppercase text-xs text-foreground font-bold tracking-wider font-mono">Total Material Cost:</span>
                  </div>
                  <span className="font-mono text-lg font-black text-primary">₹{Math.round(totalMaterialCost).toLocaleString('en-IN')}</span>
                </div>
              </div>
            );
          })()}
        </DialogContent>
      </Dialog>

      <Dialog open={selectedLabourBreakdown !== null} onOpenChange={(open) => { if (!open) setSelectedLabourBreakdown(null); }}>
        <DialogContent className="max-w-md p-6 bg-card border border-border/80 shadow-2xl rounded-xl">
          <DialogHeader>
            <div className="flex items-center gap-2 mb-1">
              <div className="p-1.5 rounded-md bg-primary/10 text-primary">
                <Layers className="w-4 h-4" />
              </div>
              <DialogTitle className="text-sm font-bold uppercase tracking-wider font-mono text-primary">
                {selectedLabourBreakdown?.title}
              </DialogTitle>
            </div>
            <DialogDescription className="text-xs text-muted-foreground">
              Itemized Labour Cost & Process Breakdown
            </DialogDescription>
          </DialogHeader>

          {selectedLabourBreakdown && (() => {
            const steelLabRate = selectedLabourBreakdown.steelKg > 0 ? (selectedLabourBreakdown.steelLabCost / selectedLabourBreakdown.steelKg) : 5;
            const concLabRate = selectedLabourBreakdown.vol > 0 ? (selectedLabourBreakdown.concLabCost / selectedLabourBreakdown.vol) : 150;
            const totalLabourCost = selectedLabourBreakdown.mouldLabCost + selectedLabourBreakdown.steelLabCost + selectedLabourBreakdown.concLabCost + selectedLabourBreakdown.nsLabourCost;

            return (
              <div className="space-y-4 my-2">
                <div className="bg-muted/30 p-4 rounded-xl border border-border/70 space-y-3.5 text-xs">
                  {/* Mould Setup */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 border-b border-border/50 pb-2.5">
                    <div>
                      <span className="font-bold text-foreground uppercase text-[11px] tracking-wider font-mono block">Mould Setup</span>
                      <span className="text-[10px] text-muted-foreground font-mono">Fixed Setup & Cleaning</span>
                    </div>
                    <span className="font-mono text-primary font-bold text-sm text-right">
                      ₹{Math.round(selectedLabourBreakdown.mouldLabCost).toLocaleString('en-IN')}
                    </span>
                  </div>

                  {/* Steel Tying */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 border-b border-border/50 pb-2.5">
                    <div>
                      <span className="font-bold text-foreground uppercase text-[11px] tracking-wider font-mono block">Steel Tying / Cage Prep</span>
                      <span className="text-[10px] text-muted-foreground font-mono">{selectedLabourBreakdown.steelKg.toFixed(1)} kg @ ₹{Math.round(steelLabRate).toLocaleString('en-IN')}/kg</span>
                    </div>
                    <span className="font-mono text-primary font-bold text-sm text-right">
                      ₹{Math.round(selectedLabourBreakdown.steelLabCost).toLocaleString('en-IN')}
                    </span>
                  </div>

                  {/* Concrete Casting */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 border-b border-border/50 pb-2.5">
                    <div>
                      <span className="font-bold text-foreground uppercase text-[11px] tracking-wider font-mono block">Concrete Pouring & Vibration</span>
                      <span className="text-[10px] text-muted-foreground font-mono">{selectedBreakdown ? "" : selectedLabourBreakdown.vol.toFixed(2)} m³ @ ₹{Math.round(concLabRate).toLocaleString('en-IN')}/m³</span>
                    </div>
                    <span className="font-mono text-primary font-bold text-sm text-right">
                      ₹{Math.round(selectedLabourBreakdown.concLabCost).toLocaleString('en-IN')}
                    </span>
                  </div>

                  {/* Non-Standard / Activity Labour */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                    <div>
                      <span className="font-bold text-foreground uppercase text-[11px] tracking-wider font-mono block">Activity / Non-Std Tasks</span>
                      <span className="text-[10px] text-muted-foreground font-mono">Additional Logged Operations</span>
                    </div>
                    <span className="font-mono text-primary font-bold text-sm text-right">
                      ₹{Math.round(selectedLabourBreakdown.nsLabourCost).toLocaleString('en-IN')}
                    </span>
                  </div>
                </div>

                <div className="flex justify-between items-center bg-gradient-to-r from-primary/10 via-card to-primary/5 p-4 rounded-xl border border-primary/30 shadow-xs">
                  <div className="flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-primary" />
                    <span className="uppercase text-xs text-foreground font-bold tracking-wider font-mono">Total Labour Cost:</span>
                  </div>
                  <span className="font-mono text-lg font-black text-primary">₹{Math.round(totalLabourCost).toLocaleString('en-IN')}</span>
                </div>
              </div>
            );
          })()}
        </DialogContent>
      </Dialog>

      {/* Post-Production Expense Breakdown Dialog (Popup Split-Up) */}
      <Dialog open={isPostProdBreakdownOpen} onOpenChange={setIsPostProdBreakdownOpen}>
        <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto p-6 bg-card border border-border/80 shadow-2xl rounded-xl">
          <DialogHeader>
            <div className="flex items-center gap-2 mb-1">
              <div className="p-1.5 rounded-md bg-purple-500/10 text-purple-600 dark:text-purple-400">
                <Truck className="w-4 h-4" />
              </div>
              <div>
                <DialogTitle className="text-sm font-bold uppercase tracking-wider font-mono text-purple-600 dark:text-purple-400">
                  Post-Production Expenses Breakdown
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                  {selectedProject?.project_name || selectedProjectCode} — Itemized split-up of actual site logistics, erection & post-casting expenditures
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <div className="space-y-4 my-2">
            {/* Category summary pills */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono">
              {POST_PRODUCTION_CATEGORIES.map(cat => {
                const catTotal = editingPostProductionExpenses
                  .filter(e => e.category === cat)
                  .reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
                const count = editingPostProductionExpenses.filter(e => e.category === cat).length;
                return (
                  <div key={cat} className="bg-muted/40 border border-border p-2.5 rounded-md">
                    <div className="text-[10px] text-muted-foreground font-semibold flex justify-between">
                      <span>{cat}</span>
                      <span className="text-[9px] opacity-70">({count} line{count !== 1 ? "s" : ""})</span>
                    </div>
                    <div className="text-xs font-bold text-foreground mt-0.5">
                      {formatINR(catTotal)}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Itemized Table */}
            <div className="border border-border rounded-lg overflow-hidden bg-background shadow-2xs">
              <table className="w-full text-xs text-left">
                <thead className="bg-muted/60 border-b border-border uppercase font-mono text-[10px] text-muted-foreground font-semibold tracking-wider">
                  <tr>
                    <th className="px-3 py-2 w-10 text-center">#</th>
                    <th className="px-3 py-2 w-32">Category</th>
                    <th className="px-3 py-2">Label / Subtitle</th>
                    <th className="px-3 py-2">Remarks / Reference Invoice</th>
                    <th className="px-3 py-2 text-right w-36">Amount (₹)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {editingPostProductionExpenses.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-xs text-muted-foreground">
                        No post-production expenses recorded yet.
                      </td>
                    </tr>
                  ) : (
                    editingPostProductionExpenses.map((expense, idx) => {
                      const expOrderTag = extractExpenseOrderNo(expense);
                      const cleanRemarks = stripExpenseOrderTag(expense.remarks);
                      return (
                        <tr key={expense.id || idx} className="hover:bg-muted/20 transition-colors">
                          <td className="px-3 py-2.5 text-center text-muted-foreground font-mono text-[11px]">{idx + 1}</td>
                          <td className="px-3 py-2.5">
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase font-mono bg-purple-100 text-purple-800 dark:bg-purple-950 dark:text-purple-300 border border-purple-200 dark:border-purple-800">
                              {expense.category}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 font-medium text-foreground">
                            {expense.label || <span className="text-muted-foreground italic text-[11px]">Standard {expense.category}</span>}
                          </td>
                          <td className="px-3 py-2.5 text-muted-foreground text-[11px]">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {expOrderTag && (
                                <span className="px-1.5 py-0.5 rounded bg-primary/10 text-primary border border-primary/25 text-[9px] font-bold font-mono">
                                  Order #{expOrderTag}
                                </span>
                              )}
                              <span>{cleanRemarks || "—"}</span>
                            </div>
                          </td>
                          <td className="px-3 py-2.5 font-mono font-bold text-right text-rose-600 dark:text-rose-400">
                            {formatINR(Number(expense.amount) || 0)}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-100 dark:bg-slate-800 font-mono text-xs font-bold border-t-2 border-border">
                    <td colSpan={4} className="px-3 py-2.5 text-right uppercase tracking-wider font-sans text-foreground">
                      Total Post-Production Expenses:
                    </td>
                    <td className="px-3 py-2.5 text-right font-black text-rose-600 dark:text-rose-400 text-sm">
                      {formatINR(totalPostProductionExpenses)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>

            {/* Actions */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-border">
              <span className="text-[11px] text-muted-foreground font-sans">
                Post-production costs are directly deducted from gross casted revenue to compute the project Net Profit.
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setIsPostProdBreakdownOpen(false)}
                  className="h-8 text-xs font-mono"
                >
                  Close
                </Button>
                <Button
                  size="sm"
                  onClick={() => {
                    setIsPostProdBreakdownOpen(false);
                    setActiveTab("post-production-expenses");
                  }}
                  className="h-8 text-xs font-mono font-bold bg-primary hover:bg-primary/90 text-white gap-1.5"
                >
                  <Truck className="w-3.5 h-3.5" /> Manage / Edit Expenses
                </Button>
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Rate Revisions & Actual PO Effective Dates Settings Dialog */}
      <Dialog open={isRateRevisionDialogOpen} onOpenChange={setIsRateRevisionDialogOpen}>
        <DialogContent className="max-w-5xl max-h-[90vh] overflow-y-auto p-6 bg-card border border-border shadow-xl rounded-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold uppercase tracking-wider font-mono text-primary flex items-center gap-2">
              <Settings className="w-4 h-4" /> Configure PO Rate Revisions & Raw Material Mix Design Matrix
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Add date-based PO rate changes. Update raw material rates & mix proportions to automatically compute concrete rates per grade (M30 to M80). Baseline Tender estimates remain fixed.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleAddRateRevision} className="space-y-5 my-2">
            <div className="p-4 bg-muted/30 border border-border rounded space-y-4">
              <span className="text-xs font-bold font-mono uppercase text-foreground block flex items-center gap-1.5 border-b border-border pb-2">
                <Plus className="w-3.5 h-3.5 text-primary" /> Create New PO Rate Revision Entry
              </span>

              {/* Revision Header Info */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 font-mono text-xs">
                <div>
                  <Label className="text-[10px] uppercase font-bold text-muted-foreground">Effective Date *</Label>
                  <Input type="date" required value={revDateInput} onChange={e => setRevDateInput(e.target.value)} className="h-8 mt-1 text-xs" />
                </div>
                <div>
                  <Label className="text-[10px] uppercase font-bold text-muted-foreground">Revision Name / Title</Label>
                  <Input type="text" placeholder="e.g. Q3 Steel & Concrete Price Revision" value={revNameInput} onChange={e => setRevNameInput(e.target.value)} className="h-8 mt-1 text-xs" />
                </div>
              </div>

              {/* Calculated Concrete Mix Design Rates KPI Cards */}
              <div className="bg-card p-3 rounded border border-border space-y-2">
                <span className="text-xs font-bold font-mono uppercase text-primary block">
                  Calculated Concrete Rates per Grade (₹/m³):
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 font-mono">
                  {DEFAULT_MIX_GRADES.map(grade => {
                    const gradeCost = revCalculatedGradeCosts[grade] || 0;
                    return (
                      <div key={grade} className="bg-muted/40 border border-border p-2 rounded text-center">
                        <span className="text-[10px] uppercase font-bold text-muted-foreground block">{grade} Grade</span>
                        <span className="text-xs font-bold text-primary block mt-0.5">₹{gradeCost.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Matrix Layout: Table 1 (Raw Material Rates) + Table 2 (Design Mix Proportions) */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                {/* Table 1: Raw Material & Activity Rates */}
                <div className="lg:col-span-5 border border-border rounded overflow-hidden bg-background">
                  <div className="p-2 bg-muted/40 border-b border-border">
                    <h5 className="font-bold text-[11px] uppercase text-foreground font-mono">1. Raw Material & PO Rates</h5>
                  </div>
                  <div className="max-h-64 overflow-y-auto">
                    <table className="w-full text-xs text-left font-mono">
                      <thead className="bg-amber-100/60 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 border-b uppercase text-[10px] font-bold">
                        <tr>
                          <th className="px-2 py-1.5 border-r">Item</th>
                          <th className="px-2 py-1.5 border-r text-center w-12">Unit</th>
                          <th className="px-2 py-1.5 text-right w-24">Rate (₹)</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border text-[11px]">
                        {revRawRates.map(row => (
                          <tr key={row.id} className="hover:bg-muted/30">
                            <td className="px-2 py-1 border-r font-sans font-medium">{row.item}</td>
                            <td className="px-2 py-1 border-r text-center text-muted-foreground">{row.unit}</td>
                            <td className="p-0 text-right">
                              <Input
                                type="number"
                                value={row.rate || ""}
                                onChange={e => handleRevRawRateCellChange(row.id, "rate", e.target.value)}
                                className="w-full h-7 px-2 text-right border-0 rounded-none font-mono font-bold text-red-600 dark:text-red-400 bg-transparent text-xs"
                              />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Table 2: Design Mix Proportions Matrix */}
                <div className="lg:col-span-7 border border-border rounded overflow-hidden bg-background">
                  <div className="p-2 bg-muted/40 border-b border-border">
                    <h5 className="font-bold text-[11px] uppercase text-foreground font-mono">2. Design Mix Proportions (per m³)</h5>
                  </div>
                  <div className="max-h-64 overflow-y-auto">
                    <table className="w-full text-xs text-left font-mono">
                      <thead className="bg-amber-100/60 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 border-b uppercase text-[10px] font-bold">
                        <tr>
                          <th className="px-2 py-1.5 border-r font-sans">Material</th>
                          <th className="px-2 py-1.5 border-r text-center w-10">Unit</th>
                          {DEFAULT_MIX_GRADES.map(grade => (
                            <th key={grade} className="px-2 py-1.5 border-r text-center w-14">{grade}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border text-[11px]">
                        {revDesignMixProps.map(row => (
                          <tr key={row.id} className="hover:bg-muted/30">
                            <td className="px-2 py-1 border-r font-sans font-medium">{row.item}</td>
                            <td className="px-2 py-1 border-r text-center text-muted-foreground">{row.unit}</td>
                            {DEFAULT_MIX_GRADES.map(grade => (
                              <td key={grade} className="p-0 border-r">
                                <Input
                                  type="number"
                                  step="any"
                                  value={row.grades[grade] !== undefined && row.grades[grade] !== 0 ? row.grades[grade] : ""}
                                  placeholder="-"
                                  onChange={e => handleRevDesignMixPropCellChange(row.id, grade, e.target.value)}
                                  className="w-full h-7 px-1 text-right border-0 rounded-none font-mono bg-transparent text-xs"
                                />
                              </td>
                            ))}
                          </tr>
                        ))}
                        {/* Summary calculated row */}
                        <tr className="bg-slate-100 dark:bg-slate-800 font-bold border-t border-border">
                          <td className="px-2 py-1.5 border-r font-sans text-[10px] uppercase">Concrete Cost (₹/m³)</td>
                          <td className="px-2 py-1.5 border-r text-center text-muted-foreground">-</td>
                          {DEFAULT_MIX_GRADES.map(grade => {
                            const amt = revCalculatedGradeCosts[grade] || 0;
                            return (
                              <td key={grade} className="px-1 py-1.5 border-r text-right text-primary font-bold text-[10px] bg-yellow-50 dark:bg-yellow-950/30">
                                {amt > 0 ? Math.round(amt).toLocaleString("en-IN") : "-"}
                              </td>
                            );
                          })}
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>

              <div className="flex justify-end pt-2 border-t border-border/50">
                <Button type="submit" size="sm" className="h-8 font-mono text-xs font-bold bg-primary text-primary-foreground">
                  <Plus className="w-3.5 h-3.5 mr-1" /> Save Rate Revision Entry
                </Button>
              </div>
            </div>
          </form>

          {/* Revisions History Table */}
          <div className="space-y-2">
            <span className="text-xs font-bold font-mono uppercase text-muted-foreground block">Historical Rate Revisions ({projectRateRevisions.length})</span>
            {projectRateRevisions.length === 0 ? (
              <div className="text-center py-4 border border-dashed border-border rounded text-xs text-muted-foreground">
                No rate revisions added yet. Execution rows default to initial PO baseline rates.
              </div>
            ) : (
              <div className="max-h-48 overflow-y-auto border border-border rounded">
                <table className="w-full text-xs font-mono text-left">
                  <thead className="bg-muted/40 uppercase text-[9px] text-muted-foreground border-b border-border">
                    <tr>
                      <th className="p-2">Effective Date</th>
                      <th className="p-2">Name</th>
                      <th className="p-2 text-right">Steel (₹/Tn)</th>
                      <th className="p-2 text-right">Strands (₹/Tn)</th>
                      <th className="p-2 text-right">Labour (₹/m³)</th>
                      <th className="p-2 text-center">Mix Grades</th>
                      <th className="p-2 text-center">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {projectRateRevisions.map(r => (
                      <tr key={r.id} className="border-b border-border/50 hover:bg-muted/20">
                        <td className="p-2 font-bold text-primary">{r.effectiveDate}</td>
                        <td className="p-2">{r.revisionName}</td>
                        <td className="p-2 text-right">₹{r.steelRate.toLocaleString('en-IN')}</td>
                        <td className="p-2 text-right">₹{r.strandsRate.toLocaleString('en-IN')}</td>
                        <td className="p-2 text-right">₹{r.labourRate.toLocaleString('en-IN')}</td>
                        <td className="p-2 text-center">
                          <span className="px-1.5 py-0.5 rounded text-[9px] bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300 font-bold">
                            {r.mixDesignConcreteRates ? Object.keys(r.mixDesignConcreteRates).length : 0} Configured
                          </span>
                        </td>
                        <td className="p-2 text-center">
                          <Button variant="ghost" size="icon" className="h-6 w-6 text-destructive hover:bg-destructive/10" onClick={() => handleDeleteRateRevision(r.id)}>
                            <Trash2 className="w-3 h-3 text-red-600 dark:text-red-400" />
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
