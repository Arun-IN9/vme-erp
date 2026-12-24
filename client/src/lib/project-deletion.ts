import { supabase } from "@/integrations/supabase/client";

export function matchProjectCode(codeA?: string, codeB?: string): boolean {
  if (!codeA || !codeB) return false;
  const a = codeA.trim().toUpperCase();
  const b = codeB.trim().toUpperCase();
  if (a === b) return true;
  const normA = a.replace(/^PR-?/i, "");
  const normB = b.replace(/^PR-?/i, "");
  return normA.length > 0 && normA === normB;
}

/**
 * Robust cascade deletion for projects across Supabase cloud database tables.
 * Deletes associated elements, 3D layouts, production rates, material mixes,
 * unlinks/cleans dependent records, and removes the project_master record.
 */
export async function deleteProjectCascade({ id, code }: { id?: string; code?: string }): Promise<{ success: boolean }> {
  const cleanCode = (code || "").trim();
  const normalized = cleanCode.replace(/^PR-?/i, "");
  const codeVariants = Array.from(new Set([
    cleanCode,
    cleanCode.toUpperCase(),
    cleanCode.toLowerCase(),
    normalized,
    `PR-${normalized}`,
    `PR-${normalized}`.toUpperCase(),
  ])).filter(Boolean);

  const isUuid = Boolean(id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id));

  // Billing records are never deleted with a project. Check first: the steps below cannot be undone.
  const { data: hasRaBills, error: raErr } = await (supabase as any).rpc("project_has_ra_bills", {
    p_project_id: isUuid ? id : null,
    p_project_codes: codeVariants,
  });
  if (raErr) throw new Error(`Could not check the project for RA bills, so nothing was deleted: ${raErr.message}`);
  if (hasRaBills) throw new Error("This project has RA bills, so it cannot be deleted.");

  // 0. Protect real Sales Orders & Tank Elements:
  // If the project being deleted is associated with real Sales Orders (Orders 96, 94, 93),
  // reassign them and their elements to the unified Precast Tanks Division (PR-TANKS) rather than deleting them.
  try {
    const { data: prTanksData } = await (supabase as any)
      .from("project_master")
      .select("id, project_code")
      .eq("project_code", "PR-TANKS")
      .maybeSingle();

    const prTanksId = prTanksData?.id || null;

    // Migrate tank sales order elements to PR-TANKS
    if (codeVariants.includes("WT-2601") || codeVariants.includes("PR-2603") || codeVariants.some(c => c.toLowerCase().includes("vme") || c.toLowerCase().includes("prestige"))) {
      let assignedWo: string | null = null;
      if (codeVariants.includes("WT-2601") || cleanCode.includes("2601")) assignedWo = "96";
      else if (codeVariants.includes("PR-2603") || cleanCode.includes("2603")) assignedWo = "94";

      await (supabase as any)
        .from("project_elements")
        .update({
          project_code: "PR-TANKS",
          wo: assignedWo,
        })
        .in("project_code", codeVariants);
    }

    // Reassign customer sales orders to PR-TANKS instead of deleting them!
    if (id && isUuid) {
      await (supabase as any)
        .from("work_orders")
        .update({ project_id: prTanksId })
        .eq("project_id", id)
        .or("wo_type.eq.Sales Order,wo_type.eq.sales_order,wo_type.ilike.%sales%,wo_number.eq.93,wo_number.eq.94,wo_number.eq.96");
    }
  } catch (protectErr) {
    console.warn("Notice protecting tank sales orders during project deletion:", protectErr);
  }

  // 1. Delete associated non-migrated elements from project_elements
  if (codeVariants.length > 0) {
    try {
      await (supabase as any)
        .from("project_elements")
        .delete()
        .in("project_code", codeVariants)
        .neq("project_code", "PR-TANKS");
    } catch (e) {
      console.warn("Notice deleting project_elements:", e);
    }
  }

  // 2. Delete associated 3D layouts
  if (codeVariants.length > 0) {
    try {
      await (supabase as any).from("project_3d_layouts").delete().in("project_code", codeVariants);
    } catch (e) {
      console.warn("Notice deleting project_3d_layouts:", e);
    }
  }

  // 3. Delete production rates
  if (codeVariants.length > 0) {
    try {
      await (supabase as any).from("project_production_rates").delete().in("project_code", codeVariants);
    } catch (e) {
      console.warn("Notice deleting project_production_rates:", e);
    }
  }

  // 4. Delete raw material rates & mix proportions
  if (codeVariants.length > 0) {
    try {
      await (supabase as any).from("project_raw_material_rates").delete().in("project_code", codeVariants);
      await (supabase as any).from("project_design_mix_proportions").delete().in("project_code", codeVariants);
    } catch (e) {
      console.warn("Notice deleting mix/material rates:", e);
    }
  }

  // 5. Clean up any restrictive foreign keys if UUID id is present:
  if (isUuid) {
    try {
      await (supabase as any).from("project_rate_analysis").delete().eq("project_id", id);
      await (supabase as any).from("project_rate_revisions").delete().eq("project_id", id);
      await (supabase as any).from("tender_rate_cards").delete().eq("project_id", id);
      // Only delete non-sales internal contractor work orders, never client sales orders!
      await (supabase as any).from("work_orders")
        .delete()
        .eq("project_id", id)
        .not("wo_type", "ilike", "%sales%")
        .not("wo_number", "in", '("93","94","96")');
      await (supabase as any).from("customer_sub_ledger").delete().eq("project_id", id);
    } catch (e) {
      console.warn("Notice cleaning dependent ledgers/bills:", e);
    }
  }

  // 6. Delete from project_master by UUID id first (if valid)
  let lastError: any = null;
  let deleted = false;

  if (id && isUuid) {
    const { error: idErr } = await supabase.from("project_master").delete().eq("id", id);
    if (!idErr) {
      deleted = true;
    } else {
      console.warn("project_master delete by id error:", idErr);
      lastError = idErr;
    }
  }

  // 7. Delete from project_master by code (and code variants)
  if (codeVariants.length > 0) {
    for (const cv of codeVariants) {
      const { error: codeErr } = await supabase.from("project_master").delete().eq("project_code", cv);
      if (!codeErr) {
        deleted = true;
      } else {
        console.warn(`project_master delete by code (${cv}) error:`, codeErr);
        if (!lastError) lastError = codeErr;
      }
    }
  }

  // 8. If nothing was deleted and an error occurred, check if project still exists and throw error
  if (!deleted && lastError) {
    throw new Error(lastError.message || "Failed to delete project from database");
  }

  // 9. Clean any legacy localStorage keys
  try {
    localStorage.removeItem("precast:project_master");
    if (cleanCode) {
      localStorage.removeItem(`precast:project_elements_${cleanCode}`);
    }
    codeVariants.forEach((cv) => {
      localStorage.removeItem(`precast:project_elements_${cv}`);
    });
  } catch {}

  return { success: true };
}
