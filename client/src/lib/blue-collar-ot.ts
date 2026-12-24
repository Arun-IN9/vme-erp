import { supabase } from "@/integrations/supabase/client";

export interface BlueCollarOtRecord {
  id?: string;
  emp_code: string;
  emp_name: string;
  contractor: string;
  department: string;
  attendance_date: string;
  check_in?: string | null;
  check_out?: string | null;
  dept_in_time?: string | null;
  dept_out_time?: string | null;
  work_hours?: number | string | null;
  total_hours?: number | string | null;
  ot_hours: number;
  reason?: string | null;
  created_at?: string;
  updated_at?: string;
}

/**
 * Fetch OT records for Blue Collar employees within a date range and department
 */
export async function fetchBlueCollarOtRecords(
  department: string,
  startDate: string,
  endDate: string
): Promise<BlueCollarOtRecord[]> {
  try {
    const { data, error } = await (supabase as any)
      .from("blue_collar_employees_ot")
      .select("*")
      .gte("attendance_date", startDate)
      .lte("attendance_date", endDate);

    if (error) {
      console.warn("Could not query blue_collar_employees_ot table:", error.message);
      return [];
    }

    return (data || []).map((r: any) => ({
      id: r.id,
      emp_code: r.emp_code,
      emp_name: r.emp_name,
      contractor: r.contractor || "Rathinam",
      department: r.department,
      attendance_date: r.attendance_date,
      check_in: r.check_in,
      check_out: r.check_out,
      dept_in_time: r.dept_in_time,
      dept_out_time: r.dept_out_time,
      work_hours: r.work_hours,
      total_hours: r.total_hours,
      ot_hours: Number(r.ot_hours || 0),
      reason: r.reason || null,
      created_at: r.created_at,
      updated_at: r.updated_at,
    }));
  } catch (err) {
    console.error("Error fetching blue collar OT records:", err);
    return [];
  }
}

/**
 * Save or update a single Blue Collar OT record in DB
 */
export async function saveBlueCollarOtRecord(record: BlueCollarOtRecord): Promise<{ success: boolean; data?: any; error?: string }> {
  try {
    const payload = {
      emp_code: record.emp_code,
      emp_name: record.emp_name,
      contractor: record.contractor || "Rathinam",
      department: record.department,
      attendance_date: record.attendance_date,
      check_in: record.check_in || null,
      check_out: record.check_out || null,
      dept_in_time: record.dept_in_time || null,
      dept_out_time: record.dept_out_time || null,
      work_hours: record.work_hours !== undefined ? String(record.work_hours) : null,
      total_hours: record.total_hours !== undefined ? String(record.total_hours) : null,
      ot_hours: Number(record.ot_hours || 0),
      reason: record.reason || null,
      updated_at: new Date().toISOString(),
    };

    let resultData = null;

    if (record.id && !record.id.startsWith("local_")) {
      const { data, error } = await (supabase as any)
        .from("blue_collar_employees_ot")
        .update(payload)
        .eq("id", record.id)
        .select()
        .maybeSingle();

      if (error) throw error;
      resultData = data;
    } else {
      // Check if an entry already exists for this employee + date + department
      const { data: existing } = await (supabase as any)
        .from("blue_collar_employees_ot")
        .select("id")
        .eq("emp_code", record.emp_code)
        .eq("attendance_date", record.attendance_date)
        .maybeSingle();

      if (existing?.id) {
        const { data, error } = await (supabase as any)
          .from("blue_collar_employees_ot")
          .update(payload)
          .eq("id", existing.id)
          .select()
          .maybeSingle();

        if (error) throw error;
        resultData = data;
      } else {
        const { data, error } = await (supabase as any)
          .from("blue_collar_employees_ot")
          .insert(payload)
          .select()
          .maybeSingle();

        if (error) throw error;
        resultData = data;
      }
    }

    return { success: true, data: resultData };
  } catch (err: any) {
    console.error("Error saving blue collar OT record:", err.message);
    return { success: false, error: err.message };
  }
}
