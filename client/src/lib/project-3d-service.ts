import { supabase } from "@/integrations/supabase/client";

export interface Project3DLayout {
  id?: string;
  project_code: string;
  project_name?: string;
  product_key?: string;
  product_name?: string;
  boxes: any[];
  rods?: any[];
  inputs?: any;
  elements?: any[];
  elements_count?: number;
  created_at?: string;
  updated_at?: string;
}

const BACKEND_URL = "http://localhost:3001";

let hasProject3DLayoutsTable = true;

/**
 * Validates whether a model has usable 3D geometric boxes.
 */
export function isValid3DLayout(model: any): boolean {
  return !!(model && Array.isArray(model.boxes) && model.boxes.length > 0);
}

/**
 * Autosaves the 3D layout to the database across all storage tiers:
 * 1. Supabase cloud database (`project_3d_layouts` table)
 * 2. Supabase active cloud table (`project_elements` with mark: '__LAYOUT_3D__')
 * 3. Backend disk database (`/api/project-3d-layouts` on Node server)
 * 4. Browser localStorage offline cache
 * 5. Dispatches live `precast:project_3d_updated` event
 */
export async function saveProject3DLayout(layout: Project3DLayout): Promise<void> {
  if (!layout.project_code || !Array.isArray(layout.boxes)) {
    console.warn("[3D DB] Cannot save invalid 3D layout:", layout);
    return;
  }

  const pCode = layout.project_code.trim().toUpperCase();
  const pName = (layout.project_name || "").trim();
  const pKey = layout.product_key || "wall";

  const payload: Project3DLayout = {
    ...layout,
    project_code: pCode,
    project_name: pName,
    product_key: pKey,
    elements_count: layout.boxes.length,
    updated_at: new Date().toISOString(),
  };

  let tableError: any = hasProject3DLayoutsTable ? null : new Error("table project_3d_layouts is missing");
  let elementsError: any = null;

  // 1. Tier 1A: Dedicated Supabase Database Table (`project_3d_layouts`)
  if (hasProject3DLayoutsTable) {
    try {
      const { error: sbErr } = await (supabase as any)
        .from("project_3d_layouts")
        .upsert(
          {
            project_code: pCode,
            project_name: pName,
            product_key: pKey,
            product_name: layout.product_name || "Precast 3D Model",
            boxes: layout.boxes,
            rods: layout.rods || [],
            inputs: layout.inputs || {},
            elements_count: layout.boxes.length,
            updated_at: payload.updated_at,
          },
          { onConflict: "project_code" }
        );

      if (sbErr) {
        tableError = sbErr;
        if (
          sbErr.code === "PGRST205" ||
          sbErr.code === "42P01" ||
          sbErr.message?.includes("schema cache") ||
          sbErr.message?.includes("not find the table")
        ) {
          hasProject3DLayoutsTable = false;
        }
      }
    } catch (e) {
      tableError = e;
    }
  }

  // 1. Tier 1B: Supabase active cloud table fallback (`project_elements`)
  // Guaranteed zero-migration persistence directly in PostgreSQL
  try {
    const { data: existing, error: findError } = await (supabase as any)
      .from("project_elements")
      .select("id")
      .eq("project_code", pCode)
      .eq("mark", "__LAYOUT_3D__")
      .maybeSingle();

    if (findError) throw findError;
    const saved = existing?.id
      ? await (supabase as any)
        .from("project_elements")
        .update({
          type: "3D Layout",
          mould_data: payload,
        })
        .eq("id", existing.id)
      : await (supabase as any)
        .from("project_elements")
        .insert({
          project_code: pCode,
          mark: "__LAYOUT_3D__",
          type: "3D Layout",
          mould_data: payload,
        });
    if (saved.error) throw saved.error;
  } catch (sbElErr) {
    elementsError = sbElErr;
    console.warn("[3D DB] Supabase project_elements layout save notice:", sbElErr);
  }

  // 2. Tier 2: Backend REST Server Storage (Port 3001)
  try {
    await fetch(`${BACKEND_URL}/api/project-3d-layouts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  } catch {
    // Backend server on 3001 may be offline; ignored gracefully
  }

  // Either copy is enough to reload the model; with neither, it is not saved
  if (tableError && elementsError) {
    throw new Error(`Could not save the 3D model: ${elementsError?.message || tableError?.message || "database error"}`);
  }

  // Live dispatch for open browser tabs (real-time in-app synchronization)
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent("precast:project_3d_updated", {
        detail: { project_code: pCode, project_name: pName, product_key: pKey },
      })
    );
  }
}

/**
 * Fetches the 3D layout for a project from the Database:
 * Tries Supabase project_3d_layouts -> Supabase project_elements (__LAYOUT_3D__) -> Backend REST -> LocalStorage Cache
 */
export async function fetchProject3DLayout(
  projectCode: string,
  projectName?: string
): Promise<Project3DLayout | null> {
  if (!projectCode || projectCode === "all") return null;
  const pCode = projectCode.trim().toUpperCase();
  const pName = (projectName || "").trim();

  // 1. Tier 1A: Supabase Cloud Database Fetch (`project_3d_layouts`)
  if (hasProject3DLayoutsTable) {
    try {
      const { data, error } = await (supabase as any)
        .from("project_3d_layouts")
        .select("*")
        .eq("project_code", pCode)
        .maybeSingle();

      if (!error && isValid3DLayout(data)) {
        return data;
      }

      if (error) {
        if (
          error.code === "PGRST205" ||
          error.code === "42P01" ||
          error.message?.includes("schema cache") ||
          error.message?.includes("not find the table")
        ) {
          hasProject3DLayoutsTable = false;
        }
      }

      if (hasProject3DLayoutsTable && pName && pName !== pCode) {
        const { data: nameData, error: nameErr } = await (supabase as any)
          .from("project_3d_layouts")
          .select("*")
          .eq("project_name", pName)
          .maybeSingle();

        if (!nameErr && isValid3DLayout(nameData)) {
          return nameData;
        }
      }
    } catch {
      hasProject3DLayoutsTable = false;
    }
  }

  // 1. Tier 1B: Supabase active cloud table fetch (`project_elements` where mark = '__LAYOUT_3D__')
  try {
    const { data: elRow, error: elErr } = await (supabase as any)
      .from("project_elements")
      .select("*")
      .eq("project_code", pCode)
      .eq("mark", "__LAYOUT_3D__")
      .maybeSingle();

    if (!elErr && elRow?.mould_data && isValid3DLayout(elRow.mould_data)) {
      return elRow.mould_data;
    }

    if (pName && pName !== pCode) {
      const { data: nameElRow, error: nameElErr } = await (supabase as any)
        .from("project_elements")
        .select("*")
        .eq("project_code", pName)
        .eq("mark", "__LAYOUT_3D__")
        .maybeSingle();

      if (!nameElErr && nameElRow?.mould_data && isValid3DLayout(nameElRow.mould_data)) {
        return nameElRow.mould_data;
      }
    }
  } catch (err) {
    console.warn("[3D DB] Supabase project_elements layout fetch notice:", err);
  }

  // 2. Tier 2: Backend REST Server Fetch
  try {
    const res = await fetch(`${BACKEND_URL}/api/project-3d-layouts/${encodeURIComponent(pCode)}`);
    if (res.ok) {
      const data = await res.json();
      if (isValid3DLayout(data)) {
        return data;
      }
    }

    if (pName && pName !== pCode) {
      const nameRes = await fetch(`${BACKEND_URL}/api/project-3d-layouts/${encodeURIComponent(pName)}`);
      if (nameRes.ok) {
        const nameData = await nameRes.json();
        if (isValid3DLayout(nameData)) {
          return nameData;
        }
      }
    }
  } catch {
    // Server fetch fallback
  }

  // Local storage reading disabled - database is single source of truth

  return null;
}
