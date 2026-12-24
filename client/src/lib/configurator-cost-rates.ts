import { useEffect, useState } from "react";

export const CONFIGURATOR_MIX_GRADES = [
  "M30",
  "M35",
  "M40",
  "M45",
  "M50",
  "M50-HCS",
  "M60",
  "M80",
] as const;

export type ConfiguratorMixGrade = (typeof CONFIGURATOR_MIX_GRADES)[number];

export interface ConfiguratorRawMaterialRate {
  id: string;
  item: string;
  unit: string;
  rate: number;
}

export interface ConfiguratorMixProportionRow {
  id: string;
  item: string;
  unit: string;
  grades: Record<string, number>;
}

export interface ConfiguratorActivityRates {
  steelLabourPerKg: number;
  consumablePerM3: number;
  plantMachineryPerM3: number;
  overheadsPerM3: number;
  tankMouldCost: number;
  tankPaintingCost: number;
  manholeCoverMouldCost: number;
  customAutoCadAllowance: number;
  wallColumnFormworkPerM2: number;
  wallFootingFormworkPerM2: number;
  wallPanelFormworkPerM2: number;
  drainTroughFormworkPerM2: number;
  drainCoverFormworkPerM2: number;
}

export interface ConfiguratorCostRatesConfig {
  rawMaterials: ConfiguratorRawMaterialRate[];
  mixProportions: ConfiguratorMixProportionRow[];
  activityRates: ConfiguratorActivityRates;
  updatedAt?: string;
}

export interface ConcreteMixIngredientLine {
  rawItem: string;
  unit: string;
  qtyPerM3: number;
  purchaseRate: number;
  costPerM3: number;
}

export interface ConfiguratorGradeMixDetails {
  grade: string;
  items: ConcreteMixIngredientLine[];
  rawTotalRatePerM3: number;
  totalRatePerM3: number;
}

export const CONFIGURATOR_COST_RATES_STORAGE_KEY = "precast:configurator_cost_rates:v1";
export const CONFIGURATOR_COST_RATES_UPDATED_EVENT = "precast:configurator_cost_rates_updated";

export const DEFAULT_CONFIGURATOR_RAW_MATERIALS: ConfiguratorRawMaterialRate[] = [
  { id: "cfg-rm-cement", item: "Cement", unit: "Tn", rate: 5650 },
  { id: "cfg-rm-steel", item: "Steel", unit: "Tn", rate: 55000 },
  { id: "cfg-rm-agg12", item: "12.5mm Aggregate", unit: "Tn", rate: 1250 },
  { id: "cfg-rm-agg20", item: "20mm Aggregate", unit: "Tn", rate: 1250 },
  { id: "cfg-rm-admix", item: "Admixture", unit: "Ltrs", rate: 130 },
  { id: "cfg-rm-flyash", item: "Flyash", unit: "Tn", rate: 1000 },
  { id: "cfg-rm-sand", item: "Metal Sand", unit: "Tn", rate: 1250 },
];

export const DEFAULT_CONFIGURATOR_MIX_PROPORTIONS: ConfiguratorMixProportionRow[] = [
  {
    id: "cfg-dm-agg12",
    item: "12.5mm Aggregate",
    unit: "Tn",
    grades: { M30: 0.45, M35: 0.45, M40: 0.45, M45: 0.46, M50: 0.48, "M50-HCS": 0.85, M60: 0.85, M80: 0.85 },
  },
  {
    id: "cfg-dm-agg20",
    item: "20mm Aggregate",
    unit: "Tn",
    grades: { M30: 0.55, M35: 0.55, M40: 0.55, M45: 0.54, M50: 0.52, "M50-HCS": 0, M60: 0, M80: 0 },
  },
  {
    id: "cfg-dm-admix",
    item: "Admixture",
    unit: "Ltrs",
    grades: { M30: 2.0, M35: 2.0, M40: 2.0, M45: 2.8, M50: 3.0, "M50-HCS": 3.5, M60: 4.0, M80: 5.0 },
  },
  {
    id: "cfg-dm-cement",
    item: "Cement",
    unit: "Tn",
    grades: { M30: 0.35, M35: 0.35, M40: 0.35, M45: 0.39, M50: 0.4, "M50-HCS": 0.42, M60: 0.45, M80: 0.5 },
  },
  {
    id: "cfg-dm-flyash",
    item: "Flyash",
    unit: "Tn",
    grades: { M30: 0.05, M35: 0.05, M40: 0.05, M45: 0.09, M50: 0.1, "M50-HCS": 0.1, M60: 0.1, M80: 0.1 },
  },
  {
    id: "cfg-dm-sand",
    item: "Metal Sand",
    unit: "Tn",
    grades: { M30: 0.8, M35: 0.8, M40: 0.8, M45: 0.82, M50: 0.82, "M50-HCS": 0.85, M60: 0.85, M80: 0.85 },
  },
];

export const DEFAULT_CONFIGURATOR_ACTIVITY_RATES: ConfiguratorActivityRates = {
  steelLabourPerKg: 15,
  consumablePerM3: 750,
  plantMachineryPerM3: 250,
  overheadsPerM3: 2000,
  tankMouldCost: 3100,
  tankPaintingCost: 1000,
  manholeCoverMouldCost: 250,
  customAutoCadAllowance: 12000,
  wallColumnFormworkPerM2: 450,
  wallFootingFormworkPerM2: 400,
  wallPanelFormworkPerM2: 380,
  drainTroughFormworkPerM2: 350,
  drainCoverFormworkPerM2: 380,
};

export function createDefaultConfiguratorCostRates(): ConfiguratorCostRatesConfig {
  return {
    rawMaterials: DEFAULT_CONFIGURATOR_RAW_MATERIALS.map((r) => ({ ...r })),
    mixProportions: DEFAULT_CONFIGURATOR_MIX_PROPORTIONS.map((m) => ({
      ...m,
      grades: { ...m.grades },
    })),
    activityRates: { ...DEFAULT_CONFIGURATOR_ACTIVITY_RATES },
  };
}

export function getConfiguratorCostRates(): ConfiguratorCostRatesConfig {
  const defaults = createDefaultConfiguratorCostRates();
  if (typeof window === "undefined") return defaults;
  try {
    const raw = window.localStorage.getItem(CONFIGURATOR_COST_RATES_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    return {
      rawMaterials:
        Array.isArray(parsed?.rawMaterials) && parsed.rawMaterials.length > 0
          ? parsed.rawMaterials
          : defaults.rawMaterials,
      mixProportions:
        Array.isArray(parsed?.mixProportions) && parsed.mixProportions.length > 0
          ? parsed.mixProportions
          : defaults.mixProportions,
      activityRates: {
        ...defaults.activityRates,
        ...(parsed?.activityRates || {}),
      },
      updatedAt: parsed?.updatedAt,
    };
  } catch {
    return defaults;
  }
}

export function saveConfiguratorCostRates(next: ConfiguratorCostRatesConfig): ConfiguratorCostRatesConfig {
  const stamped: ConfiguratorCostRatesConfig = {
    rawMaterials: next.rawMaterials.map((r) => ({
      ...r,
      rate: Number(r.rate) || 0,
    })),
    mixProportions: next.mixProportions.map((m) => ({
      ...m,
      grades: Object.fromEntries(
        Object.entries(m.grades || {}).map(([g, v]) => [g, Number(v) || 0]),
      ),
    })),
    activityRates: {
      ...DEFAULT_CONFIGURATOR_ACTIVITY_RATES,
      ...Object.fromEntries(
        Object.entries(next.activityRates || {}).map(([k, v]) => [k, Number(v) || 0]),
      ),
    } as ConfiguratorActivityRates,
    updatedAt: new Date().toISOString(),
  };

  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(CONFIGURATOR_COST_RATES_STORAGE_KEY, JSON.stringify(stamped));
      window.dispatchEvent(new CustomEvent(CONFIGURATOR_COST_RATES_UPDATED_EVENT, { detail: stamped }));
    } catch {}
  }
  return stamped;
}

export function resetConfiguratorCostRates(): ConfiguratorCostRatesConfig {
  const defaults = createDefaultConfiguratorCostRates();
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(CONFIGURATOR_COST_RATES_STORAGE_KEY);
      window.dispatchEvent(new CustomEvent(CONFIGURATOR_COST_RATES_UPDATED_EVENT, { detail: defaults }));
    } catch {}
  }
  return defaults;
}

export function useConfiguratorCostRates(): ConfiguratorCostRatesConfig {
  const [rates, setRates] = useState<ConfiguratorCostRatesConfig>(() => getConfiguratorCostRates());

  useEffect(() => {
    const sync = () => setRates(getConfiguratorCostRates());
    window.addEventListener("storage", sync);
    window.addEventListener(CONFIGURATOR_COST_RATES_UPDATED_EVENT, sync);
    return () => {
      window.removeEventListener("storage", sync);
      window.removeEventListener(CONFIGURATOR_COST_RATES_UPDATED_EVENT, sync);
    };
  }, []);

  return rates;
}

function normalizeMaterialToken(name: string): string {
  return String(name || "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

/** Finds a raw material unit rate from Configurator Cost Rate Table by item name. */
export function lookupConfiguratorRawRate(
  config: ConfiguratorCostRatesConfig,
  itemName: string,
): number {
  const target = normalizeMaterialToken(itemName);
  if (!target) return 0;
  const exact = config.rawMaterials.find((r) => normalizeMaterialToken(r.item) === target);
  if (exact) return Number(exact.rate) || 0;
  const partial = config.rawMaterials.find((r) => {
    const tok = normalizeMaterialToken(r.item);
    return tok && (tok.includes(target) || target.includes(tok));
  });
  return partial ? Number(partial.rate) || 0 : 0;
}

/** Returns Steel rate in ₹/kg derived from Configurator Cost Rate Table (converts Tn -> kg when rate > 500). */
export function getConfiguratorSteelRatePerKg(config: ConfiguratorCostRatesConfig): number {
  const row = config.rawMaterials.find((r) =>
    normalizeMaterialToken(r.item).includes("steel"),
  );
  if (!row) return 55;
  const r = Number(row.rate) || 0;
  const unitLower = String(row.unit || "").toLowerCase();
  if (unitLower.includes("tn") || unitLower.includes("ton") || unitLower.includes("mt") || r > 500) {
    return r / 1000;
  }
  return r;
}

/** Computes grade-specific Concrete rate (₹/m³) & ingredient breakdown strictly from Configurator Cost Rate Table. */
export function computeConfiguratorGradeMixDetails(
  config: ConfiguratorCostRatesConfig,
  grade: string = "M35",
): ConfiguratorGradeMixDetails {
  const cleanGrade = String(grade || "M35").trim().toUpperCase();
  const resolvedGrade =
    CONFIGURATOR_MIX_GRADES.find((g) => g.toUpperCase() === cleanGrade) ||
    (cleanGrade.includes("50") && cleanGrade.includes("HCS") ? "M50-HCS" : "M35");

  const items: ConcreteMixIngredientLine[] = config.mixProportions.map((row) => {
    const qtyPerM3 =
      row.grades[resolvedGrade] ??
      row.grades[cleanGrade] ??
      row.grades["M40"] ??
      row.grades["M35"] ??
      0;
    const purchaseRate = lookupConfiguratorRawRate(config, row.item);
    const costPerM3 = qtyPerM3 * purchaseRate;
    return {
      rawItem: row.item,
      unit: row.unit,
      qtyPerM3,
      purchaseRate,
      costPerM3,
    };
  });

  const rawTotalRatePerM3 = items.reduce((s, it) => s + it.costPerM3, 0);
  return {
    grade: resolvedGrade,
    items,
    rawTotalRatePerM3,
    totalRatePerM3: Math.round(rawTotalRatePerM3),
  };
}
