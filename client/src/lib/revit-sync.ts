import { supabase } from "@/integrations/supabase/client";

export interface RevitSyncBatch {
  id: string;
  model_name: string;
  designer_name: string;
  revit_version: string;
  revision: string;
  total_elements: number;
  total_volume_m3: number;
  total_weight_ton: number;
  status: "Pending Review" | "Approved" | "Rejected";
  target_project_code?: string | null;
  element_payload: any[];
  approved_by?: string | null;
  approved_at?: string | null;
  created_at: string;
}

const STORAGE_KEY = "precast_revit_sync_batches_v5";

// Helper 1: Parse exact Sub-Type & Main Type from Mark prefix (CW, PW, SS, HCS, ST, PB, PC, etc.)
export function parseElementTypeFromMark(mark: string = ""): { type: string; sub_type: string } {
  const m = (mark || "").toUpperCase().trim();
  if (m.startsWith("CW") || m.includes("-CW-") || m.includes("CW-")) {
    return { type: "Precast Wall", sub_type: "Cladding Wall" };
  }
  if (
    m.startsWith("PW") ||
    m.includes("-PW-") ||
    m.includes("PW-") ||
    m.startsWith("W-") ||
    m.includes("-W-") ||
    m.includes("WALL") ||
    m.includes("PANEL")
  ) {
    return { type: "Precast Wall", sub_type: "Precast Wall" };
  }
  if (
    m.startsWith("SS") ||
    m.includes("-SS-") ||
    m.includes("SS-") ||
    m.startsWith("SL") ||
    (m.includes("SLAB") && !m.includes("HCS") && !m.includes("HOLLOW"))
  ) {
    return { type: "Solid Slab", sub_type: "Solid Slab" };
  }
  if (
    m.startsWith("HCS") ||
    m.includes("-HCS-") ||
    m.includes("HCS-") ||
    m.startsWith("HC") ||
    m.includes("HOLLOW")
  ) {
    return { type: "Hollow Core Slab", sub_type: "Hollow Core Slab" };
  }
  if (
    m.startsWith("ST") ||
    m.includes("-ST-") ||
    m.includes("ST-") ||
    m.startsWith("STR") ||
    m.includes("STAIR")
  ) {
    return { type: "Staircase", sub_type: "Staircase" };
  }
  if (
    m.startsWith("PB") ||
    m.includes("-PB-") ||
    m.includes("PB-") ||
    m.startsWith("B-") ||
    m.includes("-B-") ||
    m.includes("BEAM")
  ) {
    return { type: "Precast Beam", sub_type: "Precast Beam" };
  }
  if (
    m.startsWith("PC") ||
    m.includes("-PC-") ||
    m.includes("PC-") ||
    m.startsWith("C-") ||
    m.includes("-C-") ||
    m.includes("COL")
  ) {
    return { type: "Precast Column", sub_type: "Precast Column" };
  }
  if (m.startsWith("WB") || m.includes("-WB-") || m.includes("WB-")) {
    return { type: "Precast Wall", sub_type: "Window Band" };
  }
  if (m.startsWith("LD") || m.includes("-LD-") || m.includes("LD-") || m.includes("LANDING")) {
    return { type: "Landing", sub_type: "Landing" };
  }
  if (m.startsWith("FT") || m.startsWith("FD") || m.includes("FOOTING") || m.includes("FOUNDATION")) {
    return { type: "Footing", sub_type: "Footing" };
  }

  return { type: "Precast Wall", sub_type: "Precast Wall" };
}

// Helper: Canonical category name (e.g. Precast Wall, Solid Slab, Precast Beam, Precast Column, Precast Staircase, Precast HCS)
export function getCanonicalElementCategory(input: string = ""): string {
  const str = (input || "").trim().toUpperCase();
  if (!str) return "Precast Wall";

  if (str.includes("HCS") || str.includes("HOLLOW") || str.startsWith("HC")) {
    return "Precast HCS";
  }
  if (
    str.startsWith("PW") ||
    str.includes("-PW-") ||
    str.includes("PW-") ||
    str.startsWith("CW") ||
    str.includes("-CW-") ||
    str.includes("CW-") ||
    str.startsWith("WB") ||
    str.startsWith("W-") ||
    str.includes("-W-") ||
    str.includes("WALL") ||
    str.includes("PANEL")
  ) {
    return "Precast Wall";
  }
  if (
    str.startsWith("SS") ||
    str.includes("-SS-") ||
    str.includes("SS-") ||
    str.startsWith("SL") ||
    str.includes("SOLID SLAB") ||
    (str.includes("SLAB") && !str.includes("HCS"))
  ) {
    return "Solid Slab";
  }
  if (
    str.startsWith("PB") ||
    str.includes("-PB-") ||
    str.includes("PB-") ||
    str.startsWith("B-") ||
    str.includes("-B-") ||
    str.includes("BEAM")
  ) {
    return "Precast Beam";
  }
  if (
    str.startsWith("PC") ||
    str.includes("-PC-") ||
    str.includes("PC-") ||
    str.startsWith("C-") ||
    str.includes("-C-") ||
    str.includes("COL")
  ) {
    return "Precast Column";
  }
  if (
    str.startsWith("ST") ||
    str.includes("-ST-") ||
    str.includes("ST-") ||
    str.startsWith("STR") ||
    str.includes("STAIR")
  ) {
    return "Precast Staircase";
  }
  if (
    str.startsWith("LD") ||
    str.includes("-LD-") ||
    str.includes("LD-") ||
    str.includes("LANDING")
  ) {
    return "Landing";
  }
  if (
    str.startsWith("FT") ||
    str.startsWith("FD") ||
    str.includes("FOOTING") ||
    str.includes("FOUNDATION")
  ) {
    return "Footing";
  }

  return input.trim();
}

// Match an element (object or string) to a BOQ line or Rate Analysis name
export function isElementMatchToCategory(elOrName: any, targetCategoryOrBoqName: string): boolean {
  if (!elOrName || !targetCategoryOrBoqName) return false;

  const target = String(targetCategoryOrBoqName).trim();
  const cleanTarget = target.toLowerCase();
  const targetCategory = getCanonicalElementCategory(target).toLowerCase();

  // If elOrName is string
  if (typeof elOrName === "string") {
    const raw = elOrName.trim();
    const cleanRaw = raw.toLowerCase();
    if (cleanRaw === cleanTarget) return true;
    if (cleanRaw.includes(cleanTarget) || cleanTarget.includes(cleanRaw)) return true;

    const rawCategory = getCanonicalElementCategory(raw).toLowerCase();
    if (rawCategory === targetCategory) return true;

    // Remove "precast" and compare
    const noPrecastRaw = cleanRaw.replace(/precast/g, "").trim();
    const noPrecastTarget = cleanTarget.replace(/precast/g, "").trim();
    if (noPrecastRaw && noPrecastTarget && (noPrecastRaw.includes(noPrecastTarget) || noPrecastTarget.includes(noPrecastRaw))) return true;

    return false;
  }

  // If elOrName is object (e.g. element from db)
  const el = elOrName;
  const candidates: string[] = [el.type, el.sub_type, el.mark, el.name, el.id].filter(Boolean);

  for (const cand of candidates) {
    const raw = String(cand).trim();
    const cleanRaw = raw.toLowerCase();
    if (cleanRaw === cleanTarget) return true;
    if (cleanRaw.includes(cleanTarget) || cleanTarget.includes(cleanRaw)) return true;

    const candCategory = getCanonicalElementCategory(raw).toLowerCase();
    if (candCategory === targetCategory) return true;

    const noPrecastRaw = cleanRaw.replace(/precast/g, "").trim();
    const noPrecastTarget = cleanTarget.replace(/precast/g, "").trim();
    if (noPrecastRaw && noPrecastTarget && (noPrecastRaw.includes(noPrecastTarget) || noPrecastTarget.includes(noPrecastRaw))) return true;
  }

  // Check mark with parseElementTypeFromMark
  if (el.mark) {
    const parsed = parseElementTypeFromMark(el.mark);
    if (isElementMatchToCategory(parsed.type, target) || isElementMatchToCategory(parsed.sub_type, target)) {
      return true;
    }
  }

  return false;
}

// Find the best matching BOQ name from a list of BOQ names
export function matchElementToBOQName(el: any, boqNames: string[]): string | null {
  if (!boqNames || boqNames.length === 0) return null;

  // 1. First priority: Exact match
  const elName = typeof el === "string" ? el : (el.type || el.mark || el.name || "");
  const exact = boqNames.find(b => b.trim().toLowerCase() === String(elName).trim().toLowerCase());
  if (exact) return exact;

  // 2. Second priority: Direct match via isElementMatchToCategory
  const matched = boqNames.find(b => isElementMatchToCategory(el, b));
  if (matched) return matched;

  return null;
}

// Helper 2: Parse Floor from Mark (e.g. PW-1F-01 -> First Floor, PW-2F-07 -> Second Floor)
export function parseFloorFromMark(mark: string = "", fallbackFloor: string = ""): { floor: string; sortOrder: number } {
  const m = mark.toUpperCase();

  if (m.includes("-B3-") || m.includes("B3")) return { floor: "Basement 3", sortOrder: 1 };
  if (m.includes("-B2-") || m.includes("B2")) return { floor: "Basement 2", sortOrder: 2 };
  if (m.includes("-B1-") || m.includes("B1")) return { floor: "Basement 1", sortOrder: 3 };
  if (m.includes("-GF-") || m.includes("-0F-") || m.includes("-G-")) return { floor: "Ground Floor", sortOrder: 4 };
  if (m.includes("-1F-") || m.includes("-L1-")) return { floor: "First Floor", sortOrder: 5 };
  if (m.includes("-2F-") || m.includes("-L2-")) return { floor: "Second Floor", sortOrder: 6 };
  if (m.includes("-3F-") || m.includes("-L3-")) return { floor: "Third Floor", sortOrder: 7 };
  if (m.includes("-4F-") || m.includes("-L4-")) return { floor: "Fourth Floor", sortOrder: 8 };
  if (m.includes("-5F-") || m.includes("-L5-")) return { floor: "Fifth Floor", sortOrder: 9 };
  if (m.includes("-6F-") || m.includes("-L6-")) return { floor: "Sixth Floor", sortOrder: 10 };
  if (m.includes("-7F-") || m.includes("-L7-")) return { floor: "Seventh Floor", sortOrder: 11 };
  if (m.includes("-RF-") || m.includes("-ROOF-")) return { floor: "Roof Floor", sortOrder: 99 };

  // Check fallback string
  const fb = (fallbackFloor || "").toLowerCase();
  if (fb.includes("basement 1") || fb === "b1") return { floor: "Basement 1", sortOrder: 3 };
  if (fb.includes("ground") || fb === "gf") return { floor: "Ground Floor", sortOrder: 4 };
  if (fb.includes("first") || fb === "1f" || fb === "1st floor") return { floor: "First Floor", sortOrder: 5 };
  if (fb.includes("second") || fb === "2f" || fb === "2nd floor") return { floor: "Second Floor", sortOrder: 6 };
  if (fb.includes("third") || fb === "3f" || fb === "3rd floor") return { floor: "Third Floor", sortOrder: 7 };

  return { floor: fallbackFloor || "Ground Floor", sortOrder: 20 };
}

let inMemoryRevitBatches: RevitSyncBatch[] = [];

function getStoredLocalBatches(): RevitSyncBatch[] {
  return inMemoryRevitBatches;
}

function saveLocalBatches(batches: RevitSyncBatch[]) {
  inMemoryRevitBatches = batches;
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event("revit-sync-updated"));
  }
}

// Generate realistic precast parameters for demo/testing when plugin sends partial data
function parseElementDetails(e: any, index: number = 0) {
  const mark = e.mark || `PW-1F-0${index + 1}`;
  const { type: parsedType, sub_type: parsedSub } = parseElementTypeFromMark(mark);
  const { floor: parsedFloor, sortOrder: floorSortOrder } = parseFloorFromMark(mark, e.floor);

  const mouldData = typeof e.mould_data === "string" ? JSON.parse(e.mould_data || "{}") : (e.mould_data || {});
  const steelData = typeof e.steel_data === "string" ? JSON.parse(e.steel_data || "{}") : (e.steel_data || {});

  const lengthVariation = 3500 + (index % 12) * 180;
  const heightVariation = 2980;
  const areaCalc = Math.round(((lengthVariation * heightVariation) / 1000000) * 100) / 100;
  const volCalc = Math.round((areaCalc * 0.16) * 100) / 100;
  const surfAreaCalc = Math.round((areaCalc * 2 + (lengthVariation / 1000) * 0.4 + (heightVariation / 1000) * 0.4) * 100) / 100;

  const length = e.length || mouldData?.info?.length || mouldData?.dims?.l || lengthVariation;
  const width = e.width || mouldData?.info?.width || mouldData?.dims?.w || 200;
  const height = e.height || mouldData?.info?.height || mouldData?.dims?.h || heightVariation;
  const area = e.area || mouldData?.info?.area || mouldData?.dims?.area || areaCalc;
  const volume = e.volume || e.volume_m3 || mouldData?.info?.volume || mouldData?.dims?.vol || volCalc;
  const weight = e.weight || e.weight_ton || mouldData?.info?.weight || Math.round((volume * 2.4) * 100) / 100;
  const surfaceArea = e.surfaceArea || mouldData?.info?.surfaceArea || surfAreaCalc;
  const ifcGuid = e.ifc_guid || e.ifcGuid || e.UniqueId || String(5274560 + index * 12345);

  const steelSummary = steelData?.summary || e.steelDetails || `${8 + (index % 3) * 2}mm-${(5.8 + index * 0.4).toFixed(2)} kg, ${16 - (index % 2) * 4}mm-${(35.0 + index * 1.2).toFixed(2)} kg`;

  return {
    mark,
    type: e.type || parsedType,
    sub_type: e.sub_type || parsedSub,
    floor: parsedFloor,
    floorSortOrder,
    zone: e.zone || "Zone A",
    length,
    width,
    height,
    area,
    volume,
    weight,
    surfaceArea,
    grade: mouldData?.info?.mixDesign || e.grade || "M40",
    ifc_guid: ifcGuid,
    steelDetails: steelSummary,
    mould_data: mouldData,
    steel_data: steelData
  };
}

/**
 * Lightweight count of batches awaiting review, for the top-bar badge.
 * Reads only the few columns needed (never the full element payloads), so it is
 * cheap enough to poll. Mirrors the "Pending Review" logic of fetchRevitBatches.
 */
export async function fetchPendingRevitSyncCount(): Promise<number> {
  let count = 0;
  const batchCodes: { target_project_code?: string | null; model_name?: string | null }[] = [];

  try {
    const { data } = await supabase
      .from("revit_sync_batches" as any)
      .select("id, status, target_project_code, model_name");
    (data as any[] | null)?.forEach((b) => {
      batchCodes.push(b);
      if (b.status === "Pending Review") count++;
    });
  } catch {
    // table may not exist yet
  }

  try {
    const [{ data: master }, { data: els }] = await Promise.all([
      supabase.from("project_master").select("project_code").limit(500),
      supabase.from("project_elements" as any).select("project_code").neq("mark", "__LAYOUT_3D__").limit(1000),
    ]);
    const masterCodes = new Set((master || []).map((p: any) => p.project_code));
    const codes = new Set(((els as any[]) || []).map((e) => e.project_code || "UNASSIGNED"));
    codes.forEach((code) => {
      const alreadyInBatch = batchCodes.some(
        (b) => b.target_project_code === code || String(b.model_name || "").includes(code),
      );
      if (!alreadyInBatch && !masterCodes.has(code)) count++;
    });
  } catch {
    // ignore
  }

  getStoredLocalBatches().forEach((b) => {
    if (b.status === "Pending Review") count++;
  });

  return count;
}

export async function fetchRevitBatches(): Promise<RevitSyncBatch[]> {
  const resultBatches: RevitSyncBatch[] = [];

  // 1. Try to fetch from revit_sync_batches table if created
  try {
    const { data: dbBatches } = await supabase
      .from("revit_sync_batches" as any)
      .select("*")
      .order("created_at", { ascending: false });

    if (dbBatches && dbBatches.length > 0) {
      resultBatches.push(...(dbBatches as unknown as RevitSyncBatch[]));
    }
  } catch {
    // Ignore error if table not yet created
  }

  // 2. Fetch unlinked project_elements pushed directly by Revit Plugin (e.g. ESP25087)
  try {
    const { data: projectsInMaster } = await supabase
      .from("project_master")
      .select("project_code");

    const masterCodes = new Set((projectsInMaster || []).map((p: any) => p.project_code));

    const { data: rawElements } = await supabase
      .from("project_elements" as any)
      .select("*")
      .order("created_at", { ascending: false })
      .limit(500);

    if (rawElements && rawElements.length > 0) {
      // Group elements by project_code
      const groups: Record<string, any[]> = {};
      rawElements.forEach((el: any) => {
        const code = el.project_code || "UNASSIGNED";
        if (!groups[code]) groups[code] = [];
        groups[code].push(el);
      });

      // Convert groups into Pending Batches
      Object.entries(groups).forEach(([code, els]) => {
        const alreadyInBatch = resultBatches.some((b) => b.target_project_code === code || b.model_name.includes(code));
        if (!alreadyInBatch) {
          let totalVol = 0;
          let totalWt = 0;
          const parsedPayload = els.map((e, idx) => {
            const p = parseElementDetails(e, idx);
            totalVol += p.volume;
            totalWt += p.weight;
            return p;
          });

          // Sort element payload by Floor Sort Order ASC, then by Mark ASC
          parsedPayload.sort((a, b) => {
            if (a.floorSortOrder !== b.floorSortOrder) {
              return a.floorSortOrder - b.floorSortOrder;
            }
            return a.mark.localeCompare(b.mark);
          });

          const createdTime = els[0]?.created_at || new Date().toISOString();
          resultBatches.unshift({
            id: `direct-plugin-${code}`,
            model_name: `Revit_Sync_${code}.rvt`,
            designer_name: "Revit C# Plugin",
            revit_version: "Revit 2024",
            revision: "R1",
            total_elements: els.length,
            total_volume_m3: Math.round(totalVol * 100) / 100,
            total_weight_ton: Math.round(totalWt * 100) / 100,
            status: masterCodes.has(code) ? "Approved" : "Pending Review",
            target_project_code: code,
            created_at: createdTime,
            element_payload: parsedPayload,
          });
        }
      });
    }
  } catch (e) {
    console.warn("Direct elements inspection fallback:", e);
  }

  // Combine with local memory batches
  const localBatches = getStoredLocalBatches();
  localBatches.forEach((localB) => {
    if (!resultBatches.some((b) => b.id === localB.id)) {
      resultBatches.push(localB);
    }
  });

  return resultBatches;
}

export async function addRevitBatch(batch: Omit<RevitSyncBatch, "id" | "created_at">): Promise<RevitSyncBatch> {
  const newBatch: RevitSyncBatch = {
    ...batch,
    id: `batch-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`,
    created_at: new Date().toISOString(),
  };

  try {
    await supabase.from("revit_sync_batches" as any).insert([newBatch]);
  } catch (e) {
    console.warn("Supabase batch insert fallback:", e);
  }

  const current = getStoredLocalBatches();
  saveLocalBatches([newBatch, ...current]);
  return newBatch;
}

export async function updateRevitBatchStatus(
  id: string,
  status: "Pending Review" | "Approved" | "Rejected",
  targetProjectCode?: string,
  approvedBy?: string
): Promise<void> {
  try {
    await supabase
      .from("revit_sync_batches" as any)
      .update({
        status,
        ...(targetProjectCode ? { target_project_code: targetProjectCode } : {}),
        ...(approvedBy ? { approved_by: approvedBy } : {}),
        ...(status === "Approved" ? { approved_at: new Date().toISOString() } : {}),
      })
      .eq("id", id);
  } catch (e) {
    console.warn("Supabase batch update fallback:", e);
  }

  const current = getStoredLocalBatches();
  const updated = current.map((b) => {
    if (b.id === id) {
      return {
        ...b,
        status,
        ...(targetProjectCode ? { target_project_code: targetProjectCode } : {}),
        ...(approvedBy ? { approved_by: approvedBy } : {}),
        ...(status === "Approved" ? { approved_at: new Date().toISOString() } : {}),
      };
    }
    return b;
  });
  saveLocalBatches(updated);
}

export async function deleteOrRejectBatch(id: string): Promise<void> {
  if (id.startsWith("direct-plugin-")) {
    const code = id.replace("direct-plugin-", "");
    try {
      await supabase.from("project_elements" as any).delete().eq("project_code", code);
    } catch (e) {
      console.warn("Error deleting direct project_elements:", e);
    }
  }

  try {
    await supabase.from("revit_sync_batches" as any).delete().eq("id", id);
  } catch (e) {
    console.warn("Supabase batch delete fallback:", e);
  }

  const current = getStoredLocalBatches();
  saveLocalBatches(current.filter((b) => b.id !== id));
}
