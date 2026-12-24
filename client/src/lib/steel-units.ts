/**
 * Element steel: one place that reads it, with NO guessing of units from the size of a number.
 *
 * Every field an element's steel can be stored in has a FIXED unit, set by the screens that write it:
 *
 *   steel_data.matValues.steel_06 … steel_32     tonnes  (field definition "(Tonnes)"; Configurator, Revit import,
 *   steel_data.matValues.strands_* / 3mm_3ply_wire tonnes  PDF bulk import and Element Drawings all write tonnes)
 *   steel_data.matValues.welded_mesh_tmt          kg      (field definition "(kgs)")
 *   steel_data.totalWeightKg / total_weight_kg    kg
 *   mould_data.steel_kg                           kg      (written by every loader from 2026-12)
 *   mould_data.steel_weight, row steel_weight,    kg      (Configurator, tank registry; Standard Products wrote
 *   row steel, steel_data.totalWeight / total_steel         tonnes here before 2026-12, but those rows always carry
 *                                                           steel_data.total_weight_kg, which is read first)
 *   mould_data.actuals.Reinforcement / Strands    tonnes  (Production Order consumption card)
 *   mould_data.actuals.steelByDia.steel_XX        tonnes
 *   mould_data.actuals.Weldmesh                   kg
 *
 * Read order for design steel: per-size schedule (most detailed, and what Element Drawings edits) → explicit kg
 * totals → kg-convention totals → "… kg" / "… MT" text in the steel summary. Nothing is converted because it is
 * "small" or "large". When nothing is recorded the result is 0 and the caller decides what to show.
 */
/** Unit of each steel weight key in steel_data.matValues, as defined by STEEL_MATERIAL_REQUIREMENTS
 *  (src/routes/element-drawings.tsx; "(Tonnes)" / "(kgs)"). Kept here so this module has no route imports. */
const STEEL_KEY_UNITS: Record<string, "t" | "kg"> = {
  steel_06: "t", steel_08: "t", steel_10: "t", steel_12: "t",
  steel_16: "t", steel_20: "t", steel_25: "t", steel_32: "t",
  strands_12_9: "t", strands_15_2: "t", strands_9_5: "t", "3mm_3ply_wire": "t",
  welded_mesh_tmt: "kg",
};

function parseJson(raw: unknown): any {
  if (!raw) return {};
  if (typeof raw === "string") {
    try {
      return JSON.parse(raw) || {};
    } catch {
      return {};
    }
  }
  return raw;
}

function positive(v: unknown): number {
  if (v === undefined || v === null || v === "") return 0;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export const REBAR_MAT_KEYS = new Set([
  "steel_06", "steel_08", "steel_10", "steel_12",
  "steel_16", "steel_20", "steel_25", "steel_32",
]);

/** Unit of a steel_data.matValues key, from its field definition; null when the key is not a steel weight. */
export function steelMatKeyUnit(key: string): "t" | "kg" | null {
  return STEEL_KEY_UNITS[key] ?? null;
}

/** kg of one steel_data.matValues entry (0 for keys that are not steel weights). */
export function steelMatValueKg(key: string, raw: unknown): number {
  const n = positive(raw);
  const unit = steelMatKeyUnit(key);
  if (!n || !unit) return 0;
  return unit === "t" ? n * 1000 : n;
}

/** Total steel declared on the element as a single number (kg), from fields with a known unit. */
export function getDeclaredSteelKg(el: any, steelDataIn?: any): number {
  if (!el && !steelDataIn) return 0;
  const sd = steelDataIn ?? parseJson(el?.steel_data);
  const md = parseJson(el?.mould_data);
  return (
    positive(sd?.totalWeightKg) ||
    positive(sd?.total_weight_kg) ||
    positive(md?.steel_kg) ||
    positive(el?.steel_kg) ||
    positive(el?.steel_weight_kg) ||
    // kg by convention of every current writer (see header)
    positive(md?.steel_weight) ||
    positive(el?.steel_weight) ||
    positive(el?.steel) ||
    positive(sd?.totalWeight) ||
    positive(sd?.total_steel) ||
    0
  );
}

/**
 * Strips the legacy bogus `welded_mesh_tmt = 0.5 × steel kg` written next to a full steel_06..32 breakdown,
 * and welded mesh on tank elements (tanks have none).
 */
export function sanitizeElementSteelMatValues(
  rawMatValues: Record<string, any> | null | undefined,
  steelData?: any,
  el?: any,
): Record<string, any> {
  const mv: Record<string, any> = { ...(rawMatValues || {}) };
  const wmVal = positive(mv["welded_mesh_tmt"]);
  if (!wmVal) return mv;

  let rebarKg = 0;
  for (const k of REBAR_MAT_KEYS) rebarKg += steelMatValueKg(k, mv[k]);

  const plannedKg = getDeclaredSteelKg(el, steelData ?? undefined);
  const markUp = String(el?.mark || "").toUpperCase();
  const typeLower = `${el?.type || ""} ${el?.sub_type || ""} ${el?.name || ""}`.toLowerCase();
  const isTankEl = markUp.startsWith("TNK-") || typeLower.includes("tank");

  const rebarMatchesPlanned = plannedKg > 0 && rebarKg > 0 && Math.abs(rebarKg - plannedKg) <= Math.max(5, plannedKg * 0.05);
  const wmMatchesHalfBug = plannedKg > 0 && Math.abs(wmVal - plannedKg * 0.5) <= Math.max(2, plannedKg * 0.03);

  if (isTankEl || rebarMatchesPlanned || wmMatchesHalfBug) delete mv["welded_mesh_tmt"];
  return mv;
}

export interface ElementSteelBreakdown {
  /** kg per steel_data.matValues key, e.g. { steel_08: 120.5, strands_12_9: 40 } */
  byKey: Record<string, number>;
  rebarKg: number;
  strandKg: number;
  meshKg: number;
  totalKg: number;
  source: "schedule" | "declared" | "summary" | "none";
}

/** Design steel of an element in kg, with the per-size split when the steel schedule has one. */
export function getElementDesignSteel(el: any): ElementSteelBreakdown {
  const sd = parseJson(el?.steel_data);
  const md = parseJson(el?.mould_data);
  const mv = sanitizeElementSteelMatValues({ ...(md?.matValues || {}), ...(sd?.matValues || {}) }, sd, el);

  const byKey: Record<string, number> = {};
  let rebarKg = 0, strandKg = 0, meshKg = 0;
  Object.entries(mv).forEach(([k, v]) => {
    const kg = steelMatValueKg(k, v);
    if (kg <= 0) return;
    byKey[k] = kg;
    if (REBAR_MAT_KEYS.has(k)) rebarKg += kg;
    else if (steelMatKeyUnit(k) === "kg") meshKg += kg;
    else strandKg += kg;
  });
  const scheduleKg = rebarKg + strandKg + meshKg;
  if (scheduleKg > 0) return { byKey, rebarKg, strandKg, meshKg, totalKg: scheduleKg, source: "schedule" };

  const declared = getDeclaredSteelKg(el, sd);
  if (declared > 0) return { byKey: {}, rebarKg: declared, strandKg: 0, meshKg: 0, totalKg: declared, source: "declared" };

  // Text such as "8mm-61.00 kg, 16mm-200.60 kg" or "0.26 MT": the unit is written next to each number
  const summary = String(sd?.summary || sd?.steelDetails || sd?.rebar_spec || el?.steelDetails || el?.steel_details || el?.rebarDetails || "");
  let textKg = 0;
  summary.split(",").forEach((part) => {
    const kg = part.match(/([\d.]+)\s*kgs?\b/i);
    if (kg) {
      textKg += positive(kg[1]);
      return;
    }
    const t = part.match(/([\d.]+)\s*(?:mt|tonnes?|tons?)\b/i);
    if (t) textKg += positive(t[1]) * 1000;
  });
  if (textKg > 0) return { byKey: {}, rebarKg: textKg, strandKg: 0, meshKg: 0, totalKg: textKg, source: "summary" };

  return { byKey: {}, rebarKg: 0, strandKg: 0, meshKg: 0, totalKg: 0, source: "none" };
}

/** Design steel in kg (0 when the element has no steel recorded). */
export function getElementDesignSteelKg(el: any): number {
  return getElementDesignSteel(el).totalKg;
}

/**
 * Steel of a product-library / quotation product, in kg.
 * Product fields: `steel_weight` and `specs.steelWeight` are TONNES (the library form is "Rebar Steel Weight (MT)");
 * `steel_weight_kg`, `specs.steelWeightKg` and `steel_data.totalWeightKg` are kg and are read first.
 */
export function getProductSteelKg(p: any): number {
  if (!p) return 0;
  const sd = parseJson(p.steel_data);
  const specs = parseJson(p.specs);
  return (
    positive(p.steel_weight_kg) ||
    positive(specs?.steelWeightKg) ||
    positive(sd?.totalWeightKg) ||
    positive(p.steel_weight) * 1000 ||
    positive(specs?.steelWeight) * 1000 ||
    0
  );
}

/** Actual steel consumed in kg, from the Production Order consumption card (0 when not logged). */
export function getElementActualSteelKg(el: any): number {
  const a = parseJson(el?.mould_data)?.actuals || {};
  const byDia = a.steelByDia && typeof a.steelByDia === "object" ? a.steelByDia : null;
  const reinKg = byDia
    ? Object.values(byDia).reduce((s: number, v) => s + positive(v) * 1000, 0)
    : positive(a.Reinforcement) * 1000;
  return reinKg + positive(a.Strands) * 1000 + positive(a.Weldmesh);
}
