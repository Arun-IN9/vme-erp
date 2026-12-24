import { supabase } from "@/integrations/supabase/client";

export const fmtINR = (n: number | null | undefined) =>
  n == null ? "—" : `₹${Number(n).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;

export const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export async function listDepartments() {
  const { data, error } = await supabase
    .from("hr_departments" as any)
    .select("id, code, name")
    .order("name");
  if (error) throw error;
  return (data || []) as unknown as Array<{ id: string; code: string; name: string }>;
}

import { fetchDatabaseEmployeesMap } from "@/lib/db-employees";

export async function listEmployees(filters?: { category?: string; status?: string }) {
  const map = await fetchDatabaseEmployeesMap();
  let list = Array.from(map.values()).map(e => ({
    ...e,
    id: e.emp_id,
    employee_id: e.emp_id,
    full_name: e.name,
  }));
  if (filters?.category) list = list.filter(e => e.category === filters.category);
  if (filters?.status) list = list.filter(e => e.status === filters.status);
  return list;
}