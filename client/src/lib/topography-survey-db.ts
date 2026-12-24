import { supabase } from "@/integrations/supabase/client";
import { reportLoadError, throwIfSaveFailed } from "@/lib/db-errors";

export interface BoundarySideSpec {
  id: string;
  name: string; // e.g. "Side 1 (North Boundary)"
  lengthM: number; // e.g. 27.0m
  standardSlabM: number; // e.g. 7.0m (Standard precast slab size)
  customPlacement: "end" | "start" | "middle" | "split" | "manual"; // placement of remainder
  manualBayIndex?: number; // 1-based bay index (e.g. 1, 2, 3...)
  customBayLengths?: number[]; // optional manual lengths per bay e.g. [7, 6, 7, 7]
  customBayDeltas?: number[]; // optional manual ground step deltas per bay e.g. [0, -150, -300]
  startRLM: number; // e.g. 100.000m
  groundDeltaMm: number; // e.g. -300mm or 0mm
  turnAngleDeg: number; // deflection angle at corner (e.g. 90° or 0°)
  isCorner: boolean;
  notes: string;
}

export interface GeneratedBay {
  bayNum: number;
  sideId: string;
  sideName: string;
  lengthM: number; // e.g. 7.0m or 6.0m
  lengthMm: number;
  isCustom: boolean;
  label: string;
  startChainageM: number;
  endChainageM: number;
  groundRLM: number;
  groundDeltaMm: number;
  turnAngleDeg: number;
  isCorner: boolean;
}

export interface MaterialWorkout {
  concrete_m3: number;
  steel_kg: number;
  weight_tonnes: number;
  posts_count: number;
  panels_count: number;
  footings_count: number;
  coping_m: number;
  retaining_count: number;
  estimated_cost_inr: number;
  grade_breakdown: {
    m45_posts_m3: number;
    m40_panels_m3: number;
    m35_footings_m3: number;
    m30_coping_m3: number;
  };
}

export interface EnquiryTopographySurvey {
  id: string;
  enquiry_id: string;
  enquiry_no?: string;
  customer_name?: string;
  project_name?: string;
  product_type?: string;
  sides: BoundarySideSpec[];
  generated_bays?: GeneratedBay[];
  total_length_m: number;
  standard_slab_m: number;
  total_bays: number;
  survey_date?: string;
  notes?: string;
  material_workout?: MaterialWorkout;
  survey_points?: any[];
  created_at?: string;
  updated_at?: string;
}

/**
 * Computes exact engineering raw material quantities, element counts, concrete volume and steel
 * based on topography survey boundary run and bay configurations.
 */
export function computeCompoundWallWorkout(
  sides: BoundarySideSpec[],
  generatedBays: GeneratedBay[],
  wallHeightMm: number = 2400
): MaterialWorkout {
  if (!generatedBays || generatedBays.length === 0) {
    return {
      concrete_m3: 0,
      steel_kg: 0,
      weight_tonnes: 0,
      posts_count: 0,
      panels_count: 0,
      footings_count: 0,
      coping_m: 0,
      retaining_count: 0,
      estimated_cost_inr: 0,
      grade_breakdown: {
        m45_posts_m3: 0,
        m40_panels_m3: 0,
        m35_footings_m3: 0,
        m30_coping_m3: 0,
      },
    };
  }

  const totalLengthM = sides.reduce((sum, s) => sum + s.lengthM, 0);
  const totalBays = generatedBays.length;
  const cornerTurns = sides.filter(s => s.isCorner || Math.abs(s.turnAngleDeg) > 10).length;

  // 1. Precast Posts (H-Columns and Corner Columns)
  // End post + bay posts + extra corner posts
  const postsCount = totalBays + 1 + cornerTurns;
  const postHeightM = (wallHeightMm + 1000) / 1000; // 1.0m embedment in pocket footing
  const postVolPerUnit = 0.25 * 0.35 * postHeightM; // 250x350mm H-column
  const m45PostsM3 = Number((postsCount * postVolPerUnit).toFixed(2));
  const postsSteelKg = Math.round(postsCount * 33.74); // 8-T12 vertical cage + confining links

  // 2. Precast Pocket Footings (PF-2500) with Socket Pedestal
  const footingsCount = postsCount;
  const footingVolPerUnit = (2.5 * 1.25 * 0.2) + (0.5 * 0.4 * 0.5); // 2500x1250x200mm base slab + 500x400x500mm pedestal socket = 0.725 m³
  const m35FootingsM3 = Number((footingsCount * footingVolPerUnit).toFixed(2));
  const footingsSteelKg = Math.round(footingsCount * 41.08); // IS 456 bottom mat + socket perimeter dowels & ties

  // 3. Precast Wall Panels & Retaining Panels
  let panelsCount = 0;
  let retainingCount = 0;
  let panelsConcreteM3 = 0;
  let panelsSteelKg = 0;

  generatedBays.forEach(bay => {
    const bayLen = bay.lengthM || 7.0;
    const hasRet = Boolean(bay.groundDeltaMm && Math.abs(bay.groundDeltaMm) >= 200);

    if (hasRet) {
      retainingCount += 1;
      const retVol = bayLen * 1.2 * 0.15; // 150mm heavy duty retaining panel
      panelsConcreteM3 += retVol;
      panelsSteelKg += 44.07;
    }

    // Standard wall panel (1 plank per bay when retaining plank exists, else wall tiers)
    panelsCount += 1;
    const stdVol = bayLen * 1.2 * 0.12; // 120mm solid prestressed wall panel
    panelsConcreteM3 += stdVol;
    panelsSteelKg += 33.74;
  });

  const m40PanelsM3 = Number(panelsConcreteM3.toFixed(2));

  // 4. Precast Coping Cap Beams (300x150mm)
  const copingLengthM = Number(totalLengthM.toFixed(1));
  const m30CopingM3 = Number((copingLengthM * 0.3 * 0.15).toFixed(2));
  const copingSteelKg = Math.round(totalBays * 23.56); // 4-T10 longitudinal + T8@250 ties per bay

  // Totals
  const totalConcreteM3 = Number(
    (m45PostsM3 + m40PanelsM3 + m35FootingsM3 + m30CopingM3).toFixed(2)
  );
  const totalSteelKg = Math.round(
    postsSteelKg + footingsSteelKg + panelsSteelKg + copingSteelKg
  );
  // Concrete density ~2.45 t/m3 plus reinforcement
  const totalWeightTonnes = Number(
    ((totalConcreteM3 * 2.45) + (totalSteelKg / 1000)).toFixed(1)
  );

  // Estimated material & precast fabrication cost
  const estimatedCost = Math.round(
    m45PostsM3 * 8500 +
    m40PanelsM3 * 8200 +
    m35FootingsM3 * 7500 +
    m30CopingM3 * 7000 +
    totalSteelKg * 75 +
    postsCount * 850 + // hardware, socket inserts, elastomeric pads
    footingsCount * 650
  );

  return {
    concrete_m3: totalConcreteM3,
    steel_kg: totalSteelKg,
    weight_tonnes: totalWeightTonnes,
    posts_count: postsCount,
    panels_count: panelsCount,
    footings_count: footingsCount,
    coping_m: copingLengthM,
    retaining_count: retainingCount,
    estimated_cost_inr: estimatedCost,
    grade_breakdown: {
      m45_posts_m3: m45PostsM3,
      m40_panels_m3: m40PanelsM3,
      m35_footings_m3: m35FootingsM3,
      m30_coping_m3: m30CopingM3,
    },
  };
}

export interface EnquiryOption {
  id: string;
  enquiry_no: string;
  customer_name: string;
  project_name?: string;
  product_type?: string;
  contact_person?: string;
  phone?: string;
  mobile?: string;
  email?: string;
  location?: string;
  address_line1?: string;
  address_line2?: string;
  city?: string;
  state?: string;
  gst_no?: string;
}

const inMemorySurveys: Record<string, EnquiryTopographySurvey> = {};
const inMemoryEnquiries: Map<string, EnquiryOption> = new Map();

function getLocalSurveys(): Record<string, EnquiryTopographySurvey> {
  return inMemorySurveys;
}

function saveLocalSurvey(survey: EnquiryTopographySurvey): void {
  inMemorySurveys[survey.enquiry_id] = survey;
}

export const SALES_ENQUIRIES_CACHE_KEY = "precast:sales_enquiries";
export const ENQUIRIES_UPDATED_EVENT = "precast:sales_enquiries_updated";

/**
 * Synchronously retrieves cached enquiries from in-memory cache (zero delay)
 * Merges real CRM enquiries and saved surveys.
 * NEVER returns fake mock enquiries.
 */
export function getCachedEnquiriesSync(): EnquiryOption[] {
  return Array.from(inMemoryEnquiries.values());
}

/**
 * Synchronously retrieves cached topography surveys from localStorage (0ms latency)
 */
export function getCachedSurveysSync(): EnquiryTopographySurvey[] {
  const localMap = getLocalSurveys();
  return Object.values(localMap).map(s => ({
    ...s,
    material_workout: s.material_workout || computeCompoundWallWorkout(s.sides || [], s.generated_bays || []),
  }));
}

/**
 * Fetch available enquiries with instant local cache return and background Supabase sync.
 * Protected with a 1500ms timeout to prevent hanging.
 * NEVER returns mock demo data.
 */
export async function fetchAvailableEnquiries(): Promise<EnquiryOption[]> {
  const localList = getCachedEnquiriesSync();

  try {
    const fetchPromise = (async () => {
      const { data, error } = await (supabase as any)
        .from("sales_enquiries")
        .select("*")
        .order("enquiry_date", { ascending: false })
        .limit(200);

      if (!error && Array.isArray(data) && data.length > 0) {
        return data.map((d: any) => ({
          id: String(d.id),
          enquiry_no: String(d.enquiry_no || "ENQ"),
          customer_name: String(d.customer_name || "Valued Client"),
          product_type: d.product_type || "Compound Wall",
          project_name: d.project_name || "",
          contact_person: d.contact_person || "",
          phone: d.phone || d.mobile || "",
          mobile: d.mobile || d.phone || "",
          email: d.email || "",
          location: d.location || d.city || "",
          address_line1: d.address_line1 || "",
          address_line2: d.address_line2 || "",
          city: d.city || "",
          state: d.state || "",
          gst_no: d.gst_no || "",
        }));
      }
      return null;
    })();

    const timeoutPromise = new Promise<null>(resolve =>
      setTimeout(() => resolve(null), 6000)
    );

    const remoteData = await Promise.race([fetchPromise, timeoutPromise]);
    if (remoteData && remoteData.length > 0) {
      remoteData.forEach(item => inMemoryEnquiries.set(item.id, item));

      const combinedMap = new Map<string, EnquiryOption>();
      remoteData.forEach(item => combinedMap.set(item.id, item));
      localList.forEach(item => {
        const existing = combinedMap.get(item.id);
        if (!existing) {
          combinedMap.set(item.id, item);
        } else {
          combinedMap.set(item.id, {
            ...item,
            ...existing,
            contact_person: existing.contact_person || item.contact_person || "",
            phone: existing.phone || item.phone || "",
            mobile: existing.mobile || item.mobile || "",
            email: existing.email || item.email || "",
            location: existing.location || item.location || "",
          });
        }
      });
      return Array.from(combinedMap.values());
    }
  } catch (err) {
    console.debug("Remote sales_enquiries fetch error/timeout:", err);
  }

  // Return real local cached data (or empty array if no enquiries created yet - NO MOCK DATA)
  return localList;
}

/**
 * Save / Upsert Topography Survey for a Particular Enquiry
 */
export async function saveEnquiryTopographySurvey(
  surveyData: Omit<EnquiryTopographySurvey, "id" | "created_at" | "updated_at"> & { id?: string }
): Promise<{ success: boolean; data: EnquiryTopographySurvey; message: string }> {
  const now = new Date().toISOString();
  const id = surveyData.id || `survey-${surveyData.enquiry_id}`;

  const workout = surveyData.material_workout || computeCompoundWallWorkout(surveyData.sides, surveyData.generated_bays || []);

  const payload: EnquiryTopographySurvey = {
    ...surveyData,
    id,
    material_workout: workout,
    survey_date: surveyData.survey_date || now.split("T")[0],
    created_at: now,
    updated_at: now,
  };

  const dbPayload = {
    enquiry_id: payload.enquiry_id,
    enquiry_no: payload.enquiry_no,
    customer_name: payload.customer_name,
    project_name: payload.project_name,
    product_type: payload.product_type || "Compound Wall",
    sides: payload.sides,
    generated_bays: payload.generated_bays,
    survey_points: payload.survey_points || [],
    material_workout: workout,
    total_length_m: payload.total_length_m,
    standard_slab_m: payload.standard_slab_m,
    total_bays: payload.total_bays,
    survey_date: payload.survey_date,
    notes: payload.notes || JSON.stringify(workout),
    updated_at: now,
  };

  const { data, error } = await (supabase as any)
    .from("enquiry_topography_surveys")
    .upsert([dbPayload], { onConflict: "enquiry_id" })
    .select("id")
    .abortSignal(AbortSignal.timeout(15000));
  throwIfSaveFailed({ error }, "the topography survey");
  if (!data?.length) throw new Error("Could not save the topography survey: you do not have permission.");

  // Keep it in memory only after the database has it
  const saved = { ...payload, id: data[0].id };
  saveLocalSurvey(saved);
  try {
    window.dispatchEvent(new CustomEvent(ENQUIRIES_UPDATED_EVENT));
  } catch {}

  return {
    success: true,
    data: saved,
    message: `Topography survey & material workout saved for enquiry ${payload.enquiry_no || payload.enquiry_id}!`,
  };
}

/**
 * Load Topography Survey for a Particular Enquiry
 * Prioritizes instant local lookup and uses a 10 s timeout for remote lookup.
 */
export async function getEnquiryTopographySurvey(
  enquiryId: string
): Promise<EnquiryTopographySurvey | null> {
  if (!enquiryId) return null;

  // 1. Fast check local storage (instant 0ms)
  const localSurveys = getLocalSurveys();
  const localItem = localSurveys[enquiryId] || null;
  if (localItem) {
    if (!localItem.material_workout) {
      localItem.material_workout = computeCompoundWallWorkout(localItem.sides || [], localItem.generated_bays || []);
    }
    return localItem;
  }

  // 2. Database
  {
    try {
      const fetchPromise = (supabase as any)
        .from("enquiry_topography_surveys")
        .select("*")
        .eq("enquiry_id", enquiryId)
        .order("updated_at", { ascending: false })
        .limit(1);

      const timeoutPromise = new Promise<{ data: null; error: any }>(resolve =>
        setTimeout(() => resolve({ data: null, error: { message: "the server did not answer in time" } }), 10000)
      );

      const { data, error } = await Promise.race([fetchPromise, timeoutPromise]);

      if (error) reportLoadError("topography surveys", error);

      if (!error && Array.isArray(data) && data.length > 0) {
        const item = data[0];
        const parsedSides = typeof item.sides === "string" ? JSON.parse(item.sides) : item.sides || [];
        const parsedBays = typeof item.generated_bays === "string" ? JSON.parse(item.generated_bays) : item.generated_bays || [];
        let parsedWorkout = item.material_workout;
        if (typeof parsedWorkout === "string") {
          try { parsedWorkout = JSON.parse(parsedWorkout); } catch {}
        }
        if (!parsedWorkout) {
          parsedWorkout = computeCompoundWallWorkout(parsedSides, parsedBays);
        }

        const parsed: EnquiryTopographySurvey = {
          id: item.id,
          enquiry_id: item.enquiry_id,
          enquiry_no: item.enquiry_no,
          customer_name: item.customer_name,
          project_name: item.project_name,
          product_type: item.product_type,
          sides: parsedSides,
          generated_bays: parsedBays,
          survey_points: typeof item.survey_points === "string" ? JSON.parse(item.survey_points) : item.survey_points || [],
          total_length_m: Number(item.total_length_m) || 0,
          standard_slab_m: Number(item.standard_slab_m) || 7.0,
          total_bays: Number(item.total_bays) || 0,
          survey_date: item.survey_date,
          notes: item.notes,
          material_workout: parsedWorkout,
          created_at: item.created_at,
          updated_at: item.updated_at,
        };
        saveLocalSurvey(parsed);
        return parsed;
      }
    } catch (err) {
      console.debug("Remote survey fetch fallback to local:", err);
    }
  }

  return null;
}

/**
 * List all saved topography surveys across all enquiries
 * Protected with a 10 s timeout.
 */
export async function listAllEnquirySurveys(): Promise<EnquiryTopographySurvey[]> {
  const list = getCachedSurveysSync();

  {
    try {
      const fetchPromise = (supabase as any)
        .from("enquiry_topography_surveys")
        .select("*")
        .order("updated_at", { ascending: false });

      const timeoutPromise = new Promise<{ data: null; error: any }>(resolve =>
        setTimeout(() => resolve({ data: null, error: { message: "the server did not answer in time" } }), 10000)
      );

      const { data, error } = await Promise.race([fetchPromise, timeoutPromise]);

      if (error) reportLoadError("topography surveys", error);

      if (!error && Array.isArray(data)) {
      const dbList = data.map((item: any) => {
        const sides = typeof item.sides === "string" ? JSON.parse(item.sides) : item.sides || [];
        const bays = typeof item.generated_bays === "string" ? JSON.parse(item.generated_bays) : item.generated_bays || [];
        let workout = item.material_workout;
        if (typeof workout === "string") {
          try { workout = JSON.parse(workout); } catch {}
        }
        if (!workout) {
          workout = computeCompoundWallWorkout(sides, bays);
        }

        return {
          id: item.id,
          enquiry_id: item.enquiry_id,
          enquiry_no: item.enquiry_no,
          customer_name: item.customer_name,
          project_name: item.project_name,
          product_type: item.product_type,
          sides,
          generated_bays: bays,
          survey_points: item.survey_points || [],
          total_length_m: Number(item.total_length_m) || 0,
          standard_slab_m: Number(item.standard_slab_m) || 7.0,
          total_bays: Number(item.total_bays) || 0,
          survey_date: item.survey_date,
          notes: item.notes,
          material_workout: workout,
          created_at: item.created_at,
          updated_at: item.updated_at,
        };
      });

      // Merge DB list with local storage
      const combined = new Map<string, EnquiryTopographySurvey>();
      list.forEach(s => combined.set(s.enquiry_id, s));
      dbList.forEach(s => combined.set(s.enquiry_id, s));
      return Array.from(combined.values());
    }
  } catch {
    // Return local list
  }
}

return list;
}

/**
 * Ensures an enquiry exists in local CRM storage and remote Supabase
 * so it is immediately selectable in Sales Quotations, Delivery Challan, etc.
 */
export async function ensureSalesEnquiryExists(enquiry: {
  id: string;
  enquiry_no: string;
  customer_name: string;
  project_name?: string;
  product_type?: string;
  location?: string;
  notes?: string;
  contact_person?: string;
  phone?: string;
  mobile?: string;
  email?: string;
  address_line1?: string;
  address_line2?: string;
  city?: string;
  state?: string;
  gst_no?: string;
  requirement_details?: string;
}): Promise<void> {
  const now = new Date().toISOString();
  const dateStr = now.slice(0, 10);

  const record: any = {
    id: enquiry.id,
    enquiry_no: enquiry.enquiry_no || enquiry.id,
    customer_name: enquiry.customer_name || "Valued Client",
    contact_person: enquiry.contact_person || null,
    phone: enquiry.phone || enquiry.mobile || null,
    mobile: enquiry.mobile || enquiry.phone || null,
    email: enquiry.email || null,
    location: enquiry.location || enquiry.city || null,
    address_line1: enquiry.address_line1 || null,
    address_line2: enquiry.address_line2 || null,
    city: enquiry.city || null,
    state: enquiry.state || null,
    gst_no: enquiry.gst_no || null,
    product_type: enquiry.product_type || "Compound Wall",
    enquiry_date: dateStr,
    status: "New",
    source: "Configurator",
    requirement_details:
      enquiry.requirement_details ||
      JSON.stringify({
        project_name: enquiry.project_name || "",
        notes: enquiry.notes || "",
        source: "Configurator",
      }),
    created_at: now,
    updated_at: now,
  };

  // 1. Store in in-memory cache immediately
  inMemoryEnquiries.set(record.id, {
    id: String(record.id),
    enquiry_no: String(record.enquiry_no || "ENQ"),
    customer_name: String(record.customer_name || "Valued Client"),
    product_type: record.product_type || "Compound Wall",
    project_name: record.project_name || "",
    contact_person: record.contact_person || "",
    phone: record.phone || record.mobile || "",
    mobile: record.mobile || record.phone || "",
    email: record.email || "",
    location: record.location || "",
    address_line1: record.address_line1 || "",
    address_line2: record.address_line2 || "",
    city: record.city || "",
    state: record.state || "",
    gst_no: record.gst_no || "",
    ...(record.requirement_details ? { requirement_details: record.requirement_details } : {}),
  });
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(ENQUIRIES_UPDATED_EVENT));
  }

  // 2. Persist to Supabase BEFORE returning so the next page (/sales/quotes) always reads the latest Rate Analysis.
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(record.id));
  if (isUuid && record.requirement_details) {
    const { data: updated, error: updErr } = await (supabase as any)
      .from("sales_enquiries")
      .update({
        requirement_details: record.requirement_details,
        product_type: record.product_type,
        updated_at: now,
      })
      .eq("id", record.id)
      .select("id");
    if (updErr) {
      console.error("Failed to update sales_enquiries requirement_details:", updErr);
      throw updErr;
    }
    if (Array.isArray(updated) && updated.length > 0) {
      return;
    }
  }

  const { error: upsertErr } = await (supabase as any)
    .from("sales_enquiries")
    .upsert([record], { onConflict: "id" });
  if (upsertErr) {
    console.error("Failed to upsert sales_enquiries:", upsertErr);
    throw upsertErr;
  }
}

/**
 * Synchronizes boundary sides and survey specifications directly from active bay configurations (e.g. from 3D Model edits).
 * Preserves corner angles, RLs, and distributes bay lengths and step deltas accurately.
 */
export function syncSidesFromBays(
  bays: any[],
  existingSidesConfig?: string | null
): { sides: BoundarySideSpec[]; sidesConfig: string; totalLengthMm: number } {
  let existingSides: BoundarySideSpec[] = [];
  try {
    if (existingSidesConfig) {
      const parsed = JSON.parse(String(existingSidesConfig));
      if (Array.isArray(parsed) && parsed.length > 0) {
        existingSides = parsed;
      }
    }
  } catch {}

  const totalLengthMm = bays.reduce(
    (sum, b) => sum + (Number(b.length) || 6820),
    0
  );

  // If existing sides are already defined with valid geometry, NEVER corrupt their lengths or turn angles!
  if (existingSides.length > 0) {
    return {
      sides: existingSides,
      sidesConfig: JSON.stringify(existingSides),
      totalLengthMm,
    };
  }

  const bayLengths = bays.map(b => Number(((Number(b.length) || 6820) / 1000).toFixed(2)));
  const bayDeltas = bays.map(b => Number(b.groundDelta ?? b.groundDeltaMm ?? 0));
  const updatedSides: BoundarySideSpec[] = [
    {
      id: "side-1",
      name: "Side 1 (Boundary Run)",
      lengthM: Number((totalLengthMm / 1000).toFixed(2)),
      standardSlabM: 7.0,
      customPlacement: "manual",
      customBayLengths: bayLengths,
      customBayDeltas: bayDeltas,
      startRLM: 100.0,
      groundDeltaMm: bayDeltas[bayDeltas.length - 1] || 0,
      turnAngleDeg: 0,
      isCorner: false,
      notes: "Standard boundary run",
    },
  ];

  const sidesConfig = JSON.stringify(updatedSides);
  return { sides: updatedSides, sidesConfig, totalLengthMm };
}
