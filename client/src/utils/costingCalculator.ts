export interface CostingInput {
  mixGrade: "M30" | "M40" | "M50" | "M50-HCS" | "M60" | string;
  volume: number;         // CUM
  steelDensity: number;   // kg per CUM
  strandDensity?: number; // kg per CUM, default 0
  isHCS?: boolean;        // default false — affects labour & machinery rates
}

export interface CostingResult {
  // Per CUM breakdown
  concreteCostPerCum: number;
  steelCostPerCum: number;
  steelGSTPerCum: number;
  strandCostPerCum: number;
  strandGSTPerCum: number;
  labourPerCum: number;
  machineriesPerCum: number;
  consumablesPerCum: number;

  // Totals
  basicCostPerCum: number;    // all above, before GST
  gstPerCum: number;          // GST on steel + strands only
  totalPerCum: number;        // basicCostPerCum + gstPerCum

  totalBasicCost: number;     // basicCostPerCum × volume
  totalGST: number;           // gstPerCum × volume
  totalCostInclGST: number;   // totalPerCum × volume
}

import { supabase } from "@/integrations/supabase/client";

export interface CostingRates {
  mixRates: Record<string, number>;
  steelBasicPerTonne: number;
  steelGstPerTonne: number;
  strandBasicPerTonne: number;
  strandGstPerTonne: number;
  labourStandard: number;
  labourHcs: number;
  machineryStandard: number;
  machineryHcs: number;
  consumables: number;
}

export async function fetchDynamicRates(): Promise<CostingRates> {
  const { data, error } = await supabase.from("rate_masters").select("*");
  if (error || !data || data.length === 0) {
    console.warn("Using default rates because rate_masters fetch failed or is empty.", error);
    return DEFAULT_RATES;
  }

  const rates = { ...DEFAULT_RATES, mixRates: { ...DEFAULT_RATES.mixRates } };

  let cementRate = 5650;
  let agg12 = 1250;
  let agg20 = 1250;
  let admixture = 130;
  let flyash = 1000;
  let metalSand = 1250;

  const dbOverrides: Record<string, number> = {};

  data.forEach((row: any) => {
    const val = Number(row.rate);
    const n = row.name.toUpperCase().trim();
    const n_lower = row.name.toLowerCase();
    
    // Check for direct mix overrides
    if (row.category === "Mix Design" || n === "M30" || n === "M40" || n === "M50" || n === "M50-HCS" || n === "M50_HCS" || n === "M60") {
      const key = n === "M50_HCS" ? "M50-HCS" : n;
      dbOverrides[key] = val;
    }

    // Track raw material rates for mix design calculation
    if (row.category === "Raw Material") {
      if (n_lower.includes("cement")) cementRate = val;
      else if (n_lower.includes("12.5")) agg12 = val;
      else if (n_lower.includes("20")) agg20 = val;
      else if (n_lower.includes("admixture")) admixture = val;
      else if (n_lower.includes("flyash")) flyash = val;
      else if (n_lower.includes("metal sand")) metalSand = val;
    } 
    else if (row.category === "Steel") {
      if (n_lower.includes("gst")) rates.steelGstPerTonne = val;
      else if (n_lower.includes("strand") && n_lower.includes("gst")) rates.strandGstPerTonne = val;
      else if (n_lower.includes("strand")) rates.strandBasicPerTonne = val;
      else rates.steelBasicPerTonne = val;
    } else if (row.category === "Machinery") {
      if (n_lower.includes("hcs")) rates.machineryHcs = val;
      else rates.machineryStandard = val;
    } else if (row.category === "Module") {
      if (n_lower.includes("consumables")) rates.consumables = val;
      else if (n_lower.includes("labour") && n_lower.includes("hcs")) rates.labourHcs = val;
      else if (n_lower.includes("labour")) rates.labourStandard = val;
    }
  });

  // Dynamically calculate Mix Design rates based on Raw Material formulas from Excel sheet, or use direct DB overrides if present
  rates.mixRates["M30"] = dbOverrides["M30"] ?? ((0.40 * agg12) + (0.50 * agg20) + (2.00 * admixture) + (0.35 * cementRate) + (0 * flyash) + (0.80 * metalSand));
  rates.mixRates["M40"] = dbOverrides["M40"] ?? ((0.45 * agg12) + (0.50 * agg20) + (1.50 * admixture) + (0.35 * cementRate) + (0.23 * flyash) + (0.85 * metalSand));
  rates.mixRates["M50"] = dbOverrides["M50"] ?? ((0.50 * agg12) + (0.53 * agg20) + (3.00 * admixture) + (0.30 * cementRate) + (0.23 * flyash) + (0.82 * metalSand));
  rates.mixRates["M50-HCS"] = dbOverrides["M50-HCS"] ?? ((0.92 * agg12) + (0 * agg20) + (3.00 * admixture) + (0.40 * cementRate) + (0.23 * flyash) + (0.98 * metalSand));
  rates.mixRates["M60"] = dbOverrides["M60"] ?? ((1.10 * agg12) + (0 * agg20) + (3.00 * admixture) + (0.45 * cementRate) + (0.20 * flyash) + (0.90 * metalSand));

  // Round all mix rates to nearest 2 decimals
  for (const grade in rates.mixRates) {
    rates.mixRates[grade] = Math.round(rates.mixRates[grade] * 100) / 100;
  }

  return rates;
}

export function getRatesAsOf(history: any[], asOfDate?: string, currentFallback: CostingRates = DEFAULT_RATES): CostingRates {
  if (!history || history.length === 0) return currentFallback;
  const targetDate = asOfDate ? new Date(asOfDate).getTime() : Date.now();

  const queryData: any[] = [];
  const seen = new Set<string>();

  history.forEach((row: any) => {
    const rowTime = new Date(row.effective_date).getTime();
    if (rowTime <= targetDate) {
      const key = `${row.category}-${row.name}`;
      if (!seen.has(key)) {
        seen.add(key);
        queryData.push(row);
      }
    }
  });

  if (queryData.length === 0) return currentFallback;

  const rates = { ...currentFallback, mixRates: { ...currentFallback.mixRates } };
  let cementRate = 5650;
  let agg12 = 1250;
  let agg20 = 1250;
  let admixture = 130;
  let flyash = 1000;
  let metalSand = 1250;
  const dbOverrides: Record<string, number> = {};

  queryData.forEach((row: any) => {
    const val = Number(row.rate);
    const n = row.name.toUpperCase().trim();
    const n_lower = row.name.toLowerCase();
    
    if (row.category === "Mix Design" || n === "M30" || n === "M40" || n === "M50" || n === "M50-HCS" || n === "M50_HCS" || n === "M60") {
      const key = n === "M50_HCS" ? "M50-HCS" : n;
      dbOverrides[key] = val;
    }
    if (row.category === "Raw Material") {
      if (n_lower.includes("cement")) cementRate = val;
      else if (n_lower.includes("12.5")) agg12 = val;
      else if (n_lower.includes("20")) agg20 = val;
      else if (n_lower.includes("admixture")) admixture = val;
      else if (n_lower.includes("flyash")) flyash = val;
      else if (n_lower.includes("metal sand")) metalSand = val;
    } 
    else if (row.category === "Steel") {
      if (n_lower.includes("gst")) rates.steelGstPerTonne = val;
      else if (n_lower.includes("strand") && n_lower.includes("gst")) rates.strandGstPerTonne = val;
      else if (n_lower.includes("strand")) rates.strandBasicPerTonne = val;
      else rates.steelBasicPerTonne = val;
    } else if (row.category === "Machinery") {
      if (n_lower.includes("hcs")) rates.machineryHcs = val;
      else rates.machineryStandard = val;
    } else if (row.category === "Module") {
      if (n_lower.includes("consumables")) rates.consumables = val;
      else if (n_lower.includes("labour") && n_lower.includes("hcs")) rates.labourHcs = val;
      else if (n_lower.includes("labour")) rates.labourStandard = val;
    }
  });

  rates.mixRates["M30"] = dbOverrides["M30"] ?? ((0.40 * agg12) + (0.50 * agg20) + (2.00 * admixture) + (0.35 * cementRate) + (0 * flyash) + (0.80 * metalSand));
  rates.mixRates["M40"] = dbOverrides["M40"] ?? ((0.45 * agg12) + (0.50 * agg20) + (1.50 * admixture) + (0.35 * cementRate) + (0.23 * flyash) + (0.85 * metalSand));
  rates.mixRates["M50"] = dbOverrides["M50"] ?? ((0.50 * agg12) + (0.53 * agg20) + (3.00 * admixture) + (0.30 * cementRate) + (0.23 * flyash) + (0.82 * metalSand));
  rates.mixRates["M50-HCS"] = dbOverrides["M50-HCS"] ?? ((0.92 * agg12) + (0 * agg20) + (3.00 * admixture) + (0.40 * cementRate) + (0.23 * flyash) + (0.98 * metalSand));
  rates.mixRates["M60"] = dbOverrides["M60"] ?? ((1.10 * agg12) + (0 * agg20) + (3.00 * admixture) + (0.45 * cementRate) + (0.20 * flyash) + (0.90 * metalSand));

  for (const grade in rates.mixRates) {
    rates.mixRates[grade] = Math.round(rates.mixRates[grade] * 100) / 100;
  }

  return rates;
}

export const DEFAULT_RATES: CostingRates = {
  mixRates: {
    M30: 4600,
    M40: 5000,
    M50: 5100,
    "M50-HCS": 5500,
    M60: 5800,
  },
  steelBasicPerTonne: 53000,
  steelGstPerTonne: 9540, // Assuming 18% GST (61000 * 0.18), or user can edit
  strandBasicPerTonne: 70000,
  strandGstPerTonne: 12600, // Assuming 18% GST
  labourStandard: 2500,
  labourHcs: 1500,
  machineryStandard: 750,
  machineryHcs: 1500,
  consumables: 500,
};

function round(num: number): number {
  return Math.round(num * 100) / 100;
}

export function normalizeMixGrade(mixGrade: string): string {
  if (!mixGrade) return "M40";
  const upper = mixGrade.toUpperCase();
  if (upper.includes("M60")) return "M60";
  if (upper.includes("M50HCS") || upper.includes("M50-HCS") || upper.includes("M55HCS")) return "M50-HCS";
  if (upper.includes("M50")) return "M50";
  if (upper.includes("M30")) return "M30";
  // Default to M40 for M40, M45, TC-M40, etc.
  return "M40";
}

export function calculateElementCost(input: CostingInput, rates: CostingRates): CostingResult | null {
  const { mixGrade, volume, steelDensity, strandDensity = 0, isHCS = false } = input;

  const baseGrade = normalizeMixGrade(mixGrade);

  if (!(baseGrade in rates.mixRates)) {
    return null; // Return null to indicate unconfigured mix grade
  }

  const steelTonnes = steelDensity / 1000;
  const strandTonnes = strandDensity / 1000;

  const concreteCostPerCum = rates.mixRates[baseGrade];
  const steelCostPerCum = steelTonnes * rates.steelBasicPerTonne;
  const steelGSTPerCum = steelTonnes * rates.steelGstPerTonne;
  const strandCostPerCum = strandTonnes * rates.strandBasicPerTonne;
  const strandGSTPerCum = strandTonnes * rates.strandGstPerTonne;

  const labourPerCum = isHCS ? rates.labourHcs : rates.labourStandard;
  const machineriesPerCum = isHCS ? rates.machineryHcs : rates.machineryStandard;
  const consumablesPerCum = rates.consumables;

  const basicCostPerCum = concreteCostPerCum + steelCostPerCum + strandCostPerCum + labourPerCum + machineriesPerCum + consumablesPerCum;
  const gstPerCum = steelGSTPerCum + strandGSTPerCum;
  const totalPerCum = basicCostPerCum + gstPerCum;

  const totalBasicCost = basicCostPerCum * volume;
  const totalGST = gstPerCum * volume;
  const totalCostInclGST = totalPerCum * volume;

  return {
    concreteCostPerCum: round(concreteCostPerCum),
    steelCostPerCum: round(steelCostPerCum),
    steelGSTPerCum: round(steelGSTPerCum),
    strandCostPerCum: round(strandCostPerCum),
    strandGSTPerCum: round(strandGSTPerCum),
    labourPerCum: round(labourPerCum),
    machineriesPerCum: round(machineriesPerCum),
    consumablesPerCum: round(consumablesPerCum),

    basicCostPerCum: round(basicCostPerCum),
    gstPerCum: round(gstPerCum),
    totalPerCum: round(totalPerCum),

    totalBasicCost: round(totalBasicCost),
    totalGST: round(totalGST),
    totalCostInclGST: round(totalCostInclGST),
  };
}
