// Types and helpers for Dispatch Management module
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

export interface DispatchItem {
  id: string;
  type: string;
  element: string; // mark number
  unitRate: number;
  qty: number;
  weight: number;
  source: "YARD" | "MANUAL";
  location?: string;
}

export type DispatchStatus = "Loaded" | "Dispatched" | "In-Transit" | "Delivered" | "Cancelled" | "Draft" | "Approved" | "Submitted";

export interface DispatchRecord {
  id: string;
  dn: string; // e.g. "DN-1105" or "DC-801"
  dc_no?: string;
  date: string; // "YYYY-MM-DD"
  dc_date?: string;
  vehicle: string; // Vehicle / Trailer No
  vehicle_reg?: string;
  driver?: string;
  driver_name?: string;
  project: string; // Project Code or Name
  project_id?: string;
  project_code?: string;
  project_name?: string;
  elements: number; // Total count of elements
  elements_count?: number;
  status: DispatchStatus;

  billing_entity?: string;
  work_order_ref?: string;
  transporter?: string;
  trip_type?: string;
  min_weight?: number;
  weighment_weight?: number;
  net_weight?: number;
  rate_per_mt?: number;
  trip_total?: number;
  distance?: number;
  eway_bill_no?: string;
  eway_bill_date?: string;
  eway_valid_upto?: string;
  ack_no?: string;
  ack_date?: string;
  irn_no?: string;
  items?: DispatchItem[];
  attachment_url?: string;
  remarks?: string;
  created_by?: string;
  created_at?: string;
  updated_at?: string;
}

// Deprecated local storage key - used ONLY once to migrate legacy browser data to Supabase, then deleted
const LEGACY_LOCAL_DISPATCHES_KEY = "vme_dispatches_storage_v1";

function purgeLegacyLocalDispatchCache(): void {
  if (typeof window !== "undefined" && window.localStorage) {
    window.localStorage.removeItem(LEGACY_LOCAL_DISPATCHES_KEY);
    window.localStorage.removeItem("vme_dispatches_storage");
  }
}

export function generateNextDNNumber(existing: DispatchRecord[]): string {
  let maxSeq = 1100;
  existing.forEach((d) => {
    const raw = d.dn || d.dc_no || "";
    const parsed = parseInt(raw.replace(/\D/g, ""), 10);
    if (!isNaN(parsed) && parsed > maxSeq) {
      maxSeq = parsed;
    }
  });
  return `DN-${maxSeq + 1}`;
}

function encodeDispatchMetadata(d: Partial<DispatchRecord>): string {
  return JSON.stringify({
    __dispatch_meta: true,
    billing_entity: d.billing_entity || "Client",
    work_order_ref: d.work_order_ref || "",
    trip_type: d.trip_type || "One Way",
    min_weight: Number(d.min_weight) || 0,
    weighment_weight: Number(d.weighment_weight) || 0,
    rate_per_mt: Number(d.rate_per_mt) || 0,
    trip_total: Number(d.trip_total) || 0,
    distance: Number(d.distance) || 0,
    ack_no: d.ack_no || "",
    ack_date: d.ack_date || "",
    irn_no: d.irn_no || "",
    attachment_url: d.attachment_url || "",
    remarks: d.remarks || "",
  });
}

function decodeDispatchMetadata(rawRemarks: unknown): Record<string, any> | null {
  if (typeof rawRemarks !== "string" || !rawRemarks.startsWith("{")) return null;
  try {
    const parsed = JSON.parse(rawRemarks);
    if (parsed && parsed.__dispatch_meta === true) {
      return parsed;
    }
  } catch {
    // Plain text remarks from Sales Delivery Challan
  }
  return null;
}

export function sanitizeChallanRowForDb(d: Partial<DispatchRecord>): Record<string, any> {
  const items = Array.isArray(d.items) ? d.items : [];
  const elCount = Number(d.elements ?? d.elements_count ?? items.length ?? 0);
  const dnNo = String(d.dn || d.dc_no || `DN-${Date.now().toString().slice(-4)}`);
  const projectName = String(d.project_name || d.project || "General Project");
  const dcDate = (d.date || d.dc_date || new Date().toISOString().split("T")[0]).slice(0, 10);
  const status = d.status || "Dispatched";
  const nowIso = new Date().toISOString();

  return {
    id: String(d.id || `disp-${Date.now()}`),
    dc_number: dnNo,
    dc_date: dcDate,
    vehicle_number: String(d.vehicle || d.vehicle_reg || "N/A").toUpperCase(),
    vehicle_type: d.trip_type || "Trailer / Flatbed",
    driver_name: d.driver || d.driver_name || d.transporter || "Driver",
    transporter_name: d.transporter || null,
    project_id: d.project_id || null,
    project_code: d.project_code || (d.project?.startsWith("PR-") ? d.project : null),
    project_name: projectName,
    total_elements: elCount,
    total_weight_tonnes: Number(d.net_weight ?? d.weighment_weight ?? 0),
    total_declared_value: Number(d.trip_total ?? 0),
    total_volume_m3: 0,
    status,
    items,
    lr_number: d.work_order_ref || null,
    lr_date: d.ack_date || null,
    eway_bill_no: d.eway_bill_no || null,
    eway_bill_date: d.eway_bill_date || null,
    eway_bill_valid_until: d.eway_valid_upto || null,
    client_name: d.billing_entity || projectName,
    site_address: `${projectName} Site`,
    remarks: encodeDispatchMetadata(d),
    created_by: d.created_by || "Dispatch Officer",
    created_at: d.created_at || nowIso,
    updated_at: nowIso,
    dispatched_at: status === "Dispatched" || status === "In-Transit" ? nowIso : null,
    delivered_at: status === "Delivered" ? nowIso : null,
  };
}

export function deliveryChallanToDispatch(dc: any): DispatchRecord {
  const items = Array.isArray(dc.items) ? dc.items : [];
  const dn = dc.dc_number || dc.id;
  const meta = decodeDispatchMetadata(dc.remarks);

  return {
    id: dc.id,
    dn,
    dc_no: dn,
    date: dc.dc_date || dc.created_at?.slice(0, 10) || new Date().toISOString().slice(0, 10),
    dc_date: dc.dc_date || dc.created_at?.slice(0, 10),
    vehicle: dc.vehicle_number || "",
    vehicle_reg: dc.vehicle_number || "",
    driver: dc.driver_name || "",
    driver_name: dc.driver_name || "",
    project: dc.project_name || dc.project_code || "General",
    project_id: dc.project_id || undefined,
    project_code: dc.project_code || "",
    project_name: dc.project_name || "",
    elements: Number(dc.total_elements) || items.length || 0,
    elements_count: Number(dc.total_elements) || items.length || 0,
    status: (dc.status || "Dispatched") as DispatchStatus,
    billing_entity: meta?.billing_entity || dc.client_name || "Client",
    work_order_ref: meta?.work_order_ref || dc.lr_number || "",
    transporter: dc.transporter_name || "",
    trip_type: meta?.trip_type || dc.vehicle_type || "One Way",
    min_weight: Number(meta?.min_weight) || 0,
    weighment_weight: Number(meta?.weighment_weight) || Number(dc.total_weight_tonnes) || 0,
    net_weight: Number(dc.total_weight_tonnes) || 0,
    rate_per_mt: Number(meta?.rate_per_mt) || 0,
    trip_total: Number(meta?.trip_total) || Number(dc.total_declared_value) || 0,
    distance: Number(meta?.distance) || 0,
    eway_bill_no: dc.eway_bill_no || "",
    eway_bill_date: dc.eway_bill_date || "",
    eway_valid_upto: dc.eway_bill_valid_until || "",
    ack_no: meta?.ack_no || "",
    ack_date: meta?.ack_date || dc.lr_date || "",
    irn_no: meta?.irn_no || "",
    attachment_url: meta?.attachment_url || undefined,
    remarks: meta ? meta.remarks : dc.remarks || "",
    items,
    created_by: dc.created_by || undefined,
    created_at: dc.created_at || new Date().toISOString(),
    updated_at: dc.updated_at || new Date().toISOString(),
  };
}

/**
 * Fetch all dispatches directly from PostgreSQL `delivery_challans` in Supabase.
 * Automatically migrates any trapped legacy browser localStorage items into Supabase
 * first, then permanently deletes the localStorage keys.
 */
export async function fetchDispatchesFromDatabase(): Promise<DispatchRecord[]> {
  const { data: challanData, error: challanErr } = await supabase
    .from("delivery_challans")
    .select("*")
    .order("created_at", { ascending: false });

  if (challanErr) {
    throw new Error(`Failed to load dispatches from database: ${challanErr.message}`);
  }

  const mergedMap = new Map<string, DispatchRecord>();
  if (Array.isArray(challanData)) {
    challanData.forEach((row: any) => {
      const key = String(row.dc_number || row.id).trim().toUpperCase();
      mergedMap.set(key, deliveryChallanToDispatch(row));
    });
  }

  // One-time migration: rescue any records trapped in legacy localStorage and purge it
  if (typeof window !== "undefined" && window.localStorage) {
    const rawLocal = window.localStorage.getItem(LEGACY_LOCAL_DISPATCHES_KEY);
    if (rawLocal) {
      let migratedAll = true;
      try {
        const localItems = JSON.parse(rawLocal);
        if (Array.isArray(localItems) && localItems.length > 0) {
          for (const item of localItems) {
            if (!item || (!item.dn && !item.dc_no && !item.id)) continue;
            const key = String(item.dn || item.dc_no || item.id).trim().toUpperCase();
            if (!mergedMap.has(key)) {
              try {
                const saved = await saveDispatchToDatabase(item);
                mergedMap.set(key, saved);
              } catch (syncErr) {
                migratedAll = false;
                console.warn("Could not migrate legacy local dispatch to database:", syncErr);
              }
            }
          }
        }
      } catch {
        // Invalid JSON in legacy key; safe to purge
      }
      if (migratedAll) {
        purgeLegacyLocalDispatchCache();
      }
    } else {
      purgeLegacyLocalDispatchCache();
    }
  }

  return Array.from(mergedMap.values()).sort((a, b) => {
    const ta = new Date(a.date || a.dc_date || a.created_at || "").getTime();
    const tb = new Date(b.date || b.dc_date || b.created_at || "").getTime();
    return (tb || 0) - (ta || 0);
  });
}

/**
 * Save a dispatch record strictly to Supabase (`delivery_challans`).
 * Throws an explicit error if the database write fails. Never falls back to localStorage.
 */
export async function saveDispatchToDatabase(payload: Partial<DispatchRecord>): Promise<DispatchRecord> {
  const cleanChallan = sanitizeChallanRowForDb(payload);

  const { data, error } = await supabase
    .from("delivery_challans")
    .upsert(cleanChallan as any, { onConflict: "dc_number" })
    .select()
    .single();

  if (error) {
    throw new Error(`Failed to save dispatch to database: ${error.message}`);
  }

  purgeLegacyLocalDispatchCache();
  return deliveryChallanToDispatch(data || cleanChallan);
}

/**
 * Delete a dispatch record strictly from Supabase (`delivery_challans`).
 */
export async function deleteDispatchFromDatabase(id: string, dn?: string): Promise<void> {
  const { error: errById } = await supabase
    .from("delivery_challans")
    .delete()
    .eq("id", id);

  if (errById) {
    throw new Error(`Failed to delete dispatch: ${errById.message}`);
  }

  if (dn) {
    const { error: errByDn } = await supabase
      .from("delivery_challans")
      .delete()
      .eq("dc_number", dn);
    if (errByDn) {
      throw new Error(`Failed to delete dispatch by DN: ${errByDn.message}`);
    }
  }

  purgeLegacyLocalDispatchCache();
}

/**
 * Update the status of a dispatch strictly in Supabase (`delivery_challans`).
 */
export async function updateDispatchStatusInDatabase(
  id: string,
  dn: string | undefined,
  newStatus: DispatchStatus
): Promise<void> {
  const now = new Date().toISOString();
  const updatePayload: Database["public"]["Tables"]["delivery_challans"]["Update"] = {
    status: newStatus,
    updated_at: now,
  };
  if (newStatus === "Dispatched" || newStatus === "In-Transit") {
    updatePayload.dispatched_at = now;
  } else if (newStatus === "Delivered") {
    updatePayload.delivered_at = now;
  }

  const { data: updatedById, error: errById } = await supabase
    .from("delivery_challans")
    .update(updatePayload)
    .eq("id", id)
    .select("id");

  if (errById) {
    throw new Error(`Failed to update dispatch status: ${errById.message}`);
  }

  if ((!updatedById || updatedById.length === 0) && dn) {
    const { error: errByDn } = await supabase
      .from("delivery_challans")
      .update(updatePayload)
      .eq("dc_number", dn);
    if (errByDn) {
      throw new Error(`Failed to update dispatch status: ${errByDn.message}`);
    }
  }
}
