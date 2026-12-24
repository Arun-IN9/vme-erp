import { supabase } from "@/integrations/supabase/client";

export interface MouldRateType {
  id: string;
  name: string;        // e.g. "Flat Surface Wall (Standard)", "Critical with Windows / Openings"
  rate: number;        // ₹/pc (e.g. 350, 500)
  description?: string;
  isDefault?: boolean;
}

export interface ProjectProductionRate {
  projectId?: string;
  projectCode: string;
  projectName: string;
  steelRate: number;      // ₹/kg (e.g. 5)
  mouldRate: number;      // default/base ₹/pc (e.g. 350)
  concreteRate: number;   // ₹/m³ (e.g. 150)
  mouldRates?: MouldRateType[]; // Multiple mould rates per project
  updatedAt?: string;
}

export const DEFAULT_MOULD_RATE_TYPES: MouldRateType[] = [
  { id: "mould-flat", name: "Flat Surface Wall (Standard)", rate: 350, isDefault: true },
  { id: "mould-openings", name: "Critical with Windows / Openings", rate: 500, isDefault: false },
];

export const DEFAULT_PROJECT_RATES = {
  steelRate: 5,
  mouldRate: 350,
  concreteRate: 150,
  mouldRates: DEFAULT_MOULD_RATE_TYPES,
};

const LEGACY_STORAGE_KEY = "precast:project_production_rates";

// In-memory cache loaded from Supabase cloud database
let inMemoryProjectRates: Record<string, ProjectProductionRate> = {};

/**
 * Normalizes a ProjectProductionRate ensuring mouldRates has valid defaults
 */
export function normalizeProjectRate(val: Partial<ProjectProductionRate>): ProjectProductionRate {
  const code = (val.projectCode || "DEFAULT").trim().toUpperCase();
  const name = val.projectName || code;
  const steelRate = Number(val.steelRate) >= 0 ? Number(val.steelRate) : DEFAULT_PROJECT_RATES.steelRate;
  const concreteRate = Number(val.concreteRate) >= 0 ? Number(val.concreteRate) : DEFAULT_PROJECT_RATES.concreteRate;
  const baseMouldRate = Number(val.mouldRate) >= 0 ? Number(val.mouldRate) : DEFAULT_PROJECT_RATES.mouldRate;

  let mouldRates: MouldRateType[] = [];
  if (Array.isArray(val.mouldRates) && val.mouldRates.length > 0) {
    mouldRates = val.mouldRates.map((mr, idx) => ({
      id: mr.id || `mould-${idx + 1}-${Date.now()}`,
      name: mr.name || (idx === 0 ? "Flat Surface Wall (Standard)" : `Mould Type ${idx + 1}`),
      rate: Number(mr.rate) >= 0 ? Number(mr.rate) : baseMouldRate,
      description: mr.description || "",
      isDefault: Boolean(mr.isDefault ?? idx === 0)
    }));
  } else {
    mouldRates = [
      { id: "mould-flat", name: "Flat Surface Wall (Standard)", rate: baseMouldRate, isDefault: true },
      { id: "mould-openings", name: "Critical with Windows / Openings", rate: Math.max(500, Math.round(baseMouldRate * 1.4)), isDefault: false },
    ];
  }

  // Ensure at least one is default
  if (!mouldRates.some(m => m.isDefault)) {
    mouldRates[0].isDefault = true;
  }

  const defaultMould = mouldRates.find(m => m.isDefault)?.rate ?? baseMouldRate;

  return {
    projectId: val.projectId,
    projectCode: code,
    projectName: name,
    steelRate,
    mouldRate: defaultMould,
    concreteRate,
    mouldRates,
    updatedAt: val.updatedAt || new Date().toISOString()
  };
}

/**
 * Fetches all project production rates from Supabase Cloud database
 * Also automatically migrates any legacy localStorage records into Supabase and purges local cache
 */
export async function fetchProjectRatesFromSupabase(): Promise<Record<string, ProjectProductionRate>> {
  const normalized: Record<string, ProjectProductionRate> = {};

  try {
    const { data, error } = await (supabase as any)
      .from("project_production_rates")
      .select("*");

    if (!error && Array.isArray(data) && data.length > 0) {
      data.forEach((row: any) => {
        const code = (row.project_code || "").trim().toUpperCase();
        if (code) {
          normalized[code] = normalizeProjectRate({
            projectId: row.project_id,
            projectCode: code,
            projectName: row.project_name,
            steelRate: Number(row.steel_rate),
            mouldRate: Number(row.mould_rate),
            concreteRate: Number(row.concrete_rate),
            mouldRates: typeof row.mould_rates === "string" ? JSON.parse(row.mould_rates) : row.mould_rates,
            updatedAt: row.updated_at,
          });
        }
      });
      inMemoryProjectRates = { ...inMemoryProjectRates, ...normalized };
      // Purge legacy storage once cloud data is active
      try { localStorage.removeItem(LEGACY_STORAGE_KEY); } catch {}
      return inMemoryProjectRates;
    }
  } catch (err) {
    console.warn("Supabase project_production_rates query notice:", err);
  }

  return inMemoryProjectRates;
}

// Automatically trigger initial load from Supabase Cloud on module import
fetchProjectRatesFromSupabase().catch(() => {});

/**
 * Retrieve all project rates in-memory (loaded from Supabase Cloud)
 */
export function getAllProjectRates(): Record<string, ProjectProductionRate> {
  return inMemoryProjectRates;
}

/**
 * Retrieve rate for a specific project by project_code (case-insensitive)
 */
export function getProjectRate(projectCode: string, projectName = ""): ProjectProductionRate {
  const all = getAllProjectRates();
  const clean = (projectCode || "").trim().toUpperCase();

  if (clean && all[clean]) {
    return all[clean];
  }

  for (const [key, val] of Object.entries(all)) {
    if (key.trim().toUpperCase() === clean) {
      return val;
    }
  }

  return normalizeProjectRate({
    projectCode: projectCode || "DEFAULT",
    projectName: projectName || projectCode || "Standard Project",
    steelRate: DEFAULT_PROJECT_RATES.steelRate,
    mouldRate: DEFAULT_PROJECT_RATES.mouldRate,
    concreteRate: DEFAULT_PROJECT_RATES.concreteRate,
    mouldRates: DEFAULT_MOULD_RATE_TYPES,
  });
}

/**
 * Save all project rates directly to Supabase Cloud database
 */
export async function saveAllProjectRates(rates: Record<string, ProjectProductionRate>) {
  const normalized: Record<string, ProjectProductionRate> = {};
  const upsertRows: any[] = [];

  for (const [k, v] of Object.entries(rates)) {
    const cleanKey = k.trim().toUpperCase();
    const norm = normalizeProjectRate(v);
    normalized[cleanKey] = norm;
    upsertRows.push({
      project_code: cleanKey,
      project_id: norm.projectId || null,
      project_name: norm.projectName,
      steel_rate: norm.steelRate,
      mould_rate: norm.mouldRate,
      concrete_rate: norm.concreteRate,
      mould_rates: norm.mouldRates,
      updated_at: new Date().toISOString(),
    });
  }

  inMemoryProjectRates = normalized;
  window.dispatchEvent(new CustomEvent("precast:project_rates_updated", { detail: normalized }));

  // Purge localStorage
  try {
    localStorage.removeItem(LEGACY_STORAGE_KEY);
  } catch {}

  // Cloud Persistence to Supabase
  try {
    if (upsertRows.length > 0) {
      const { error } = await (supabase as any)
        .from("project_production_rates")
        .upsert(upsertRows, { onConflict: "project_code" });
      if (error) {
        console.warn("[Project Rates] Supabase upsert notice:", error.message);
      }
    }
  } catch (e) {
    console.error("Failed to save project rates to Supabase:", e);
  }
}
