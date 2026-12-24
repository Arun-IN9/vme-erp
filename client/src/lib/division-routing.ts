import { supabase } from "@/integrations/supabase/client";

export type StandardDivisionCode =
  | "PR-TANKS"
  | "PR-CW"
  | "PR-DRAIN"
  | "PR-TOILET"
  | "PR-MANHOLE";

export interface DivisionDetectionResult {
  divisionCode: StandardDivisionCode | null;
  divisionName: string | null;
  matchedReason: string | null;
}

const DIVISION_META: Record<StandardDivisionCode, { name: string; factoryCostCentre: string; siteCostCentre: string }> = {
  "PR-TANKS": {
    name: "Precast Tanks Division",
    factoryCostCentre: "Water Tank-Factory",
    siteCostCentre: "Water Tank-Site",
  },
  "PR-CW": {
    name: "Precast Compound Wall Division",
    factoryCostCentre: "Compound Wall-Factory",
    siteCostCentre: "Compound Wall-Site",
  },
  "PR-DRAIN": {
    name: "Precast Stormwater Drains Division",
    factoryCostCentre: "Drain-Factory",
    siteCostCentre: "Drain-Site",
  },
  "PR-TOILET": {
    name: "Modular Precast Toilets Division",
    factoryCostCentre: "Modular-Factory",
    siteCostCentre: "Modular-Site",
  },
  "PR-MANHOLE": {
    name: "Precast Manholes & Chambers Division",
    factoryCostCentre: "Manhole-Factory",
    siteCostCentre: "Manhole-Site",
  },
};

function mapExplicitCategory(rawCategory: string): StandardDivisionCode | null {
  const c = rawCategory.trim().toLowerCase();
  if (!c) return null;
  if (c === "tanks" || c === "water tanks" || c === "water tank" || c === "septic tanks" || c === "tank") return "PR-TANKS";
  if (c === "compound wall" || c === "compound walls" || c === "precast compound wall") return "PR-CW";
  if (c === "drain" || c === "drains" || c === "u-drains" || c === "ducts" || c === "stormwater drains") return "PR-DRAIN";
  if (c === "toilet" || c === "toilets" || c === "modular toilets" || c === "modular units" || c === "modular rooms" || c === "modular pods") return "PR-TOILET";
  if (c === "manholes" || c === "chambers") return "PR-MANHOLE";
  return null;
}

/**
 * Inspects a Sales Order's product line items, free-text items, DB lines, and remarks
 * to determine which Standard Product Division (Tanks, Compound Wall, Drains, Toilets, Manholes) it belongs to.
 */
export function detectSalesOrderDivision({
  elements = [],
  items = [],
  lines = [],
  remarks = "",
}: {
  elements?: any[];
  items?: any[];
  lines?: any[];
  remarks?: string;
}): DivisionDetectionResult {
  // 1. Priority: Check explicit product_type / category selected in the Sales Order line items
  for (const el of Array.isArray(elements) ? elements : []) {
    const rawType = String(el?.product_type || el?.category || "").trim();
    const mapped = mapExplicitCategory(rawType);
    if (mapped) {
      return {
        divisionCode: mapped,
        divisionName: DIVISION_META[mapped].name,
        matchedReason: `Product Type "${rawType}"`,
      };
    }
  }

  // 2. Fallback: Check keywords across product names, item titles, descriptions, and remarks
  const textParts: string[] = [];
  if (Array.isArray(elements)) {
    elements.forEach((el) => {
      if (el?.product_name) textParts.push(String(el.product_name));
      if (el?.product_type) textParts.push(String(el.product_type));
      if (el?.dimensions) textParts.push(String(el.dimensions));
    });
  }
  if (Array.isArray(items)) {
    items.forEach((it) => {
      if (it?.standardCategory) textParts.push(String(it.standardCategory));
      if (it?.item) textParts.push(String(it.item));
      if (it?.desc) textParts.push(String(it.desc));
    });
  }
  if (Array.isArray(lines)) {
    lines.forEach((ln) => {
      if (ln?.work_type_name) textParts.push(String(ln.work_type_name));
      if (ln?.description) textParts.push(String(ln.description));
    });
  }
  if (remarks) {
    textParts.push(String(remarks));
  }

  const combined = textParts.join(" ").toLowerCase();

  if (/\b(tank|septic|sump|overhead\s*tank|underground\s*tank|water\s*tank|kld)\b/i.test(combined)) {
    return {
      divisionCode: "PR-TANKS",
      divisionName: DIVISION_META["PR-TANKS"].name,
      matchedReason: "Tank product keyword match",
    };
  }
  if (/\b(compound\s*wall|boundary\s*wall|fencing\s*wall|precast\s*wall\s*plank|wall\s*post)\b/i.test(combined)) {
    return {
      divisionCode: "PR-CW",
      divisionName: DIVISION_META["PR-CW"].name,
      matchedReason: "Compound Wall keyword match",
    };
  }
  if (/\b(u-drain|u\s*drain|stormwater\s*drain|cable\s*trench|box\s*culvert|precast\s*drain|drain)\b/i.test(combined)) {
    return {
      divisionCode: "PR-DRAIN",
      divisionName: DIVISION_META["PR-DRAIN"].name,
      matchedReason: "Drain / Culvert keyword match",
    };
  }
  if (/\b(toilet|modular\s*room|modular\s*cabin|restroom\s*pod)\b/i.test(combined)) {
    return {
      divisionCode: "PR-TOILET",
      divisionName: DIVISION_META["PR-TOILET"].name,
      matchedReason: "Modular Toilet / Room keyword match",
    };
  }
  if (/\b(manhole|inspection\s*chamber|catch\s*basin)\b/i.test(combined)) {
    return {
      divisionCode: "PR-MANHOLE",
      divisionName: DIVISION_META["PR-MANHOLE"].name,
      matchedReason: "Manhole / Chamber keyword match",
    };
  }

  return { divisionCode: null, divisionName: null, matchedReason: null };
}

/**
 * Parses serialized work_orders.remarks safely and extracts elements, items, and user_remarks.
 */
export function parseOrderRemarksMeta(rawRemarks: unknown): {
  userRemarks: string;
  elements: any[];
  items: any[];
  /** The customer typed / chosen on the sales order (invoice_to is our own company). */
  clientName?: string;
  delivery_date?: string;
  expected_delivery_date?: string;
} {
  if (typeof rawRemarks !== "string" || !rawRemarks.trim().startsWith("{")) {
    return { userRemarks: String(rawRemarks || ""), elements: [], items: [] };
  }
  try {
    const parsed = JSON.parse(rawRemarks);
    return {
      userRemarks: String(parsed?.user_remarks || parsed?.remarks || ""),
      elements: Array.isArray(parsed?.elements) ? parsed.elements : [],
      items: Array.isArray(parsed?.items) ? parsed.items : [],
      clientName: String(parsed?.client_name_override || "").trim() || undefined,
      delivery_date: parsed?.delivery_date || undefined,
      expected_delivery_date: parsed?.expected_delivery_date || undefined,
    };
  } catch {
    return { userRemarks: String(rawRemarks || ""), elements: [], items: [] };
  }
}

/**
 * Resolves the `project_master` row for a detected standard division.
 * For PR-TANKS, auto-creates the row if missing; for other divisions, returns existing row if present.
 */
export async function resolveDivisionProject(
  divisionCode: StandardDivisionCode
): Promise<{ id?: string; project_code: string; project_name: string } | null> {
  try {
    const { data: existing } = await supabase
      .from("project_master")
      .select("id, project_code, project_name")
      .eq("project_code", divisionCode)
      .maybeSingle();

    if (existing) return existing;

    if (divisionCode === "PR-TANKS") {
      const meta = DIVISION_META[divisionCode];
      const { data: inserted } = await supabase
        .from("project_master")
        .insert([
          {
            project_code: divisionCode,
            project_name: meta.name,
            factory_costcentre: meta.factoryCostCentre,
            site_costcentre: meta.siteCostCentre,
            status: "Active",
          },
        ])
        .select("id, project_code, project_name")
        .maybeSingle();
      return inserted || null;
    }

    return null;
  } catch (err) {
    console.warn("resolveDivisionProject error:", err);
    return null;
  }
}
