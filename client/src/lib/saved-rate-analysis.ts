import { supabase } from "@/integrations/supabase/client";

/**
 * Finds the rate analysis saved for a quotation (or, without one, for its enquiry) so the
 * Configurator reopens exactly that design, never a different one left over in the browser.
 *
 * Quote first: one enquiry can have several quotes, and the enquiry only keeps the latest analysis.
 */
export interface SavedRateAnalysis {
  ra: any;
  source: "quote" | "enquiry";
  label: string;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const parseJson = (v: unknown): any => {
  if (!v) return null;
  if (typeof v === "object") return v;
  try {
    const s = String(v).trim();
    return s.startsWith("{") ? JSON.parse(s) : null;
  } catch {
    return null;
  }
};

const raOf = (meta: any) => meta?.rate_analysis_data || meta?.items?.[0]?.rate_analysis_data || null;

export async function loadSavedRateAnalysis(opts: {
  quoteId?: string | null;
  enquiryId?: string | null;
}): Promise<SavedRateAnalysis | null> {
  const db = supabase as any;
  let enquiryId = opts.enquiryId || "";

  if (opts.quoteId) {
    const col = UUID_RE.test(opts.quoteId) ? "id" : "quote_no";
    const { data } = await db
      .from("sales_quotes")
      .select("quote_no, enquiry_id, notes")
      .eq(col, opts.quoteId)
      .maybeSingle();
    if (data) {
      const ra = raOf(parseJson(data.notes));
      if (ra) return { ra, source: "quote", label: data.quote_no || "quotation" };
      enquiryId = enquiryId || data.enquiry_id || "";
    }
  }

  if (enquiryId && enquiryId !== "__custom__") {
    const col = UUID_RE.test(enquiryId) ? "id" : "enquiry_no";
    const { data } = await db
      .from("sales_enquiries")
      .select("enquiry_no, requirement_details")
      .eq(col, enquiryId)
      .maybeSingle();
    const ra = raOf(parseJson(data?.requirement_details));
    if (ra) return { ra, source: "enquiry", label: data?.enquiry_no || "enquiry" };
  }
  return null;
}

/**
 * The Configurator inputs behind a saved rate analysis. Newer analyses store them in full
 * (configuratorInputs); older ones only kept the dimensions, grade and capacity, so the design is
 * rebuilt from those (using the matching preset, when there is one, for wall/slab thicknesses).
 */
export function inputsFromRateAnalysis(
  ra: any,
  module: { key: string; defaults: Record<string, any>; presets?: Array<{ inputs: Record<string, any> }> },
): Record<string, any> | null {
  if (!ra) return null;
  if (ra.configuratorInputs && typeof ra.configuratorInputs === "object") {
    if (ra.productKey && ra.productKey !== module.key) return null;
    return { ...module.defaults, ...ra.configuratorInputs };
  }
  if (module.key !== "tank") return null;
  const dims = String(ra.dimensions || "").match(/(\d+(?:\.\d+)?)\D+(\d+(?:\.\d+)?)\D+(\d+(?:\.\d+)?)/);
  if (!dims) return null;
  const [L, W, H] = [Number(dims[1]), Number(dims[2]), Number(dims[3])];
  if (!(L > 0 && W > 0 && H > 0)) return null;
  const preset = (module.presets || []).find(
    (p) => Number(p.inputs.length) === L && Number(p.inputs.width) === W && Number(p.inputs.height) === H,
  );
  const litres = Number(ra.capacityOfTank) || 0;
  const water = litres > 0 ? Math.min(H, Math.round((litres * 1e6) / (L * W))) : undefined;
  return {
    ...module.defaults,
    ...(preset?.inputs || {}),
    length: L,
    width: W,
    height: H,
    ...(ra.concreteGrade ? { grade: String(ra.concreteGrade) } : {}),
    ...(water ? { water } : {}),
  };
}
