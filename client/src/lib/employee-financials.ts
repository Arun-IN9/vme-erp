import { supabase } from "@/integrations/supabase/client";
import { throwIfSaveFailed } from "@/lib/db-errors";

const SALARY_COLUMNS = [
  "fixed_salary", "basic_salary", "hra", "medical_allowance", "travel_allowance", "special_allowance",
  "epf_deduction", "esi_deduction", "professional_tax", "advance_deduction", "final_salary",
  "ot", "loan_amount", "loan_freeze",
] as const;

/**
 * Saves the salary record in employee_salary_details. Only HR Admin, Admin and the employee can read
 * that table, so it is the only place where management pay is stored.
 * An increment keeps the old record as history; if the new record cannot be saved the old one stays active.
 */
export async function saveSalaryDetails(empCode: string, values: Record<string, any>, isIncrement: boolean): Promise<void> {
  const table = () => (supabase as any).from("employee_salary_details");
  const row: Record<string, any> = {
    effective_from: values.effective_from || new Date().toISOString().split("T")[0],
  };
  SALARY_COLUMNS.forEach((c) => {
    if (values[c] !== undefined && values[c] !== null) row[c] = values[c];
  });

  const active = await table().select("id").eq("emp_code", empCode).eq("is_active", true).order("id", { ascending: false });
  throwIfSaveFailed(active, "the salary record");
  const activeIds: number[] = (active.data || []).map((r: any) => r.id);

  if (!isIncrement && activeIds.length > 0) {
    const updated = await table().update(row).eq("id", activeIds[0]).select("id");
    throwIfSaveFailed(updated, "the salary record");
    if (!updated.data?.length) throw new Error("Could not save the salary record: you do not have permission.");
    return;
  }

  if (activeIds.length > 0) {
    throwIfSaveFailed(await table().update({ is_active: false }).in("id", activeIds), "the salary history");
  }
  const inserted = await table().insert({ ...row, emp_code: empCode, is_active: true });
  if (inserted.error && activeIds.length > 0) {
    await table().update({ is_active: true }).in("id", activeIds);
  }
  throwIfSaveFailed(inserted, "the salary record");
}
