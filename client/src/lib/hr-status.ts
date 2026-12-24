import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";

const STORAGE_KEY_EMP = "precast_employee_status_map_v2";
const STORAGE_KEY_EMP_ACTIVATIONS = "precast_employee_activation_dates_v2";
const STORAGE_KEY_CONTRACTOR = "precast_contractor_status_map_v2";
const EVENT_NAME = "hr_status_updated_event";

// Global In-Memory Cache (pure Supabase source of truth, no localStorage persistence)
let empStatusMap: Record<string, "active" | "inactive"> = {};
let empActivationDatesMap: Record<string, string> = {};
let contractorStatusMap: Record<string, "active" | "inactive"> = {};

function saveToStorage<T>(_key: string, _value: T): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(EVENT_NAME));
  }
}

function loadFromStorage<T>(_key: string, fallback: T): T {
  return fallback;
}

/**
 * Sync from Supabase on start and on demand with complete active/inactive reconciliation
 */
export async function syncFromSupabase() {
  try {
    const { data: subData } = await supabase.from("hr_sub_contractors" as any).select("code, status");
    if (subData && Array.isArray(subData)) {
      subData.forEach((item: any) => {
        if (item.code && item.status) {
          contractorStatusMap[item.code] = item.status === "inactive" ? "inactive" : "active";
        }
      });
      saveToStorage(STORAGE_KEY_CONTRACTOR, contractorStatusMap);
    }

    const eMap = { ...getEmployeeStatusMap() };
    const actMap = { ...getEmployeeActivationDatesMap() };

    // 1. Sync vme_staff
    try {
      const { data: staffData } = await supabase.from("vme_staff" as any).select("emp_id, status");
      if (staffData && Array.isArray(staffData)) {
        staffData.forEach((item: any) => {
          const id = item.emp_id;
          if (id && item.status) {
            const raw = String(id).trim().toUpperCase();
            const unpadded = !isNaN(Number(raw)) ? String(parseInt(raw, 10)) : raw;
            const padded = !isNaN(Number(raw)) ? String(parseInt(raw, 10)).padStart(5, "0") : raw;
            const isAct = String(item.status).toLowerCase() === "active" ? "active" : "inactive";
            eMap[raw] = isAct;
            eMap[unpadded] = isAct;
            eMap[padded] = isAct;
          }
        });
      }
    } catch (_) {}

    // 2. Sync vme_management
    try {
      const { data: mgmtData } = await supabase.from("vme_management" as any).select("emp_id, status");
      if (mgmtData && Array.isArray(mgmtData)) {
        mgmtData.forEach((item: any) => {
          const id = item.emp_id;
          if (id && item.status) {
            const raw = String(id).trim().toUpperCase();
            const unpadded = !isNaN(Number(raw)) ? String(parseInt(raw, 10)) : raw;
            const padded = !isNaN(Number(raw)) ? String(parseInt(raw, 10)).padStart(5, "0") : raw;
            const isAct = String(item.status).toLowerCase() === "active" ? "active" : "inactive";
            eMap[raw] = isAct;
            eMap[unpadded] = isAct;
            eMap[padded] = isAct;
          }
        });
      }
    } catch (_) {}

    // 3. Sync blue_collar_employees
    try {
      const { data: bcData } = await supabase.from("blue_collar_employees" as any).select("emp_id, status");
      if (bcData && Array.isArray(bcData)) {
        bcData.forEach((item: any) => {
          const id = item.emp_id;
          if (id && item.status) {
            const raw = String(id).trim().toUpperCase();
            const unpadded = !isNaN(Number(raw)) ? String(parseInt(raw, 10)) : raw;
            const padded = !isNaN(Number(raw)) ? String(parseInt(raw, 10)).padStart(5, "0") : raw;
            const isAct = String(item.status).toLowerCase() === "active" ? "active" : "inactive";
            eMap[raw] = isAct;
            eMap[unpadded] = isAct;
            eMap[padded] = isAct;
          }
        });
      }
    } catch (_) {}

    // 4. Sync subcontractor_labour
    try {
      const { data: labourData } = await supabase.from("subcontractor_labour" as any).select("employee_code, status");
      if (labourData && Array.isArray(labourData)) {
        labourData.forEach((item: any) => {
          const id = item.employee_code || item.emp_id;
          if (id && item.status) {
            const raw = String(id).trim().toUpperCase();
            const unpadded = !isNaN(Number(raw)) ? String(parseInt(raw, 10)) : raw;
            const padded = !isNaN(Number(raw)) ? String(parseInt(raw, 10)).padStart(5, "0") : raw;
            const isAct = String(item.status).toLowerCase() === "active" ? "active" : "inactive";
            eMap[raw] = isAct;
            eMap[unpadded] = isAct;
            eMap[padded] = isAct;
          }
        });
      }
    } catch (_) {}

    // 5. Sync hr_reactivation_requests (approved -> active, rejected/pending -> inactive)
    try {
      const { data: reactData } = await (supabase as any)
        .from("hr_reactivation_requests")
        .select("emp_code, status, approved_at, updated_at, created_at, notes, days_inactive")
        .order("created_at", { ascending: true });

      if (reactData && Array.isArray(reactData)) {
        const latestByEmp = new Map<string, any>();
        reactData.forEach((item: any) => {
          if (item?.emp_code) {
            const raw = String(item.emp_code).trim().toUpperCase();
            const existing = latestByEmp.get(raw);
            if (!existing || item.status === "approved" || new Date(item.updated_at || item.created_at || 0) >= new Date(existing.updated_at || existing.created_at || 0)) {
              latestByEmp.set(raw, item);
            }
          }
        });

        latestByEmp.forEach((item) => {
          const raw = String(item.emp_code).trim().toUpperCase();
          const unpadded = !isNaN(Number(raw)) ? String(parseInt(raw, 10)) : raw;
          const padded = !isNaN(Number(raw)) ? String(parseInt(raw, 10)).padStart(5, "0") : raw;

          if (item.status === "approved") {
            eMap[raw] = "active";
            eMap[unpadded] = "active";
            eMap[padded] = "active";
            const actDate = item.approved_at || item.updated_at || item.created_at || new Date().toISOString();
            actMap[raw] = actDate;
            actMap[unpadded] = actDate;
            actMap[padded] = actDate;
          } else if (item.status === "rejected") {
            eMap[raw] = "inactive";
            eMap[unpadded] = "inactive";
            eMap[padded] = "inactive";
          } else if (item.status === "pending") {
            const isManual = item.notes && item.notes.toLowerCase().includes("manually");
            const daysInact = typeof item.days_inactive === "number" ? item.days_inactive : 10;
            // Only set inactive if absent >= 10 days or explicitly deactivated by HR manually
            if (isManual || daysInact >= 10) {
              eMap[raw] = "inactive";
              eMap[unpadded] = "inactive";
              eMap[padded] = "inactive";
            }
          }
        });
      }
    } catch (_) {}

    empStatusMap = eMap;
    saveToStorage(STORAGE_KEY_EMP, eMap);

    empActivationDatesMap = actMap;
    saveToStorage(STORAGE_KEY_EMP_ACTIVATIONS, actMap);
  } catch (e) {
    // Silent fallback
  }
}

if (typeof window !== "undefined") {
  syncFromSupabase();
}

/**
 * Get current employee status map
 */
export function getEmployeeStatusMap(): Record<string, "active" | "inactive"> {
  return loadFromStorage(STORAGE_KEY_EMP, empStatusMap);
}

/**
 * Get current employee activation dates map
 */
export function getEmployeeActivationDatesMap(): Record<string, string> {
  return loadFromStorage(STORAGE_KEY_EMP_ACTIVATIONS, empActivationDatesMap);
}

/**
 * Get current contractor status map
 */
export function getContractorStatusMap(): Record<string, "active" | "inactive"> {
  return loadFromStorage(STORAGE_KEY_CONTRACTOR, contractorStatusMap);
}

/**
 * Get individual employee status considering contractor master status and all code formats (unpadded / padded)
 */
export function getEmployeeEffectiveStatus(empCode: string, _deptCode?: string): "active" | "inactive" {
  if (!empCode) return "active";
  const raw = String(empCode).trim().toUpperCase();
  const unpadded = !isNaN(Number(raw)) ? String(parseInt(raw, 10)) : raw;
  const padded = !isNaN(Number(raw)) ? String(parseInt(raw, 10)).padStart(5, "0") : raw;

  const emps = getEmployeeStatusMap();
  if (emps[raw] === "active" || emps[unpadded] === "active" || emps[padded] === "active") {
    return "active";
  }
  if (emps[raw] === "inactive" || emps[unpadded] === "inactive" || emps[padded] === "inactive") {
    return "inactive";
  }
  return "active";
}

/**
 * Directly queries Supabase for authoritative employee status in real-time
 */
export async function fetchAuthoritativeEmployeeStatus(
  empCode: string,
  deptCode?: string
): Promise<{ status: "active" | "inactive"; source: "reactivation" | "db_tables" | "contractor" | "default"; approvedAt?: string | null }> {
  if (!empCode) return { status: "active", source: "default" };
  const raw = String(empCode).trim().toUpperCase();
  const unpadded = !isNaN(Number(raw)) ? String(parseInt(raw, 10)) : raw;
  const padded = !isNaN(Number(raw)) ? String(parseInt(raw, 10)).padStart(5, "0") : raw;
  const targets = Array.from(new Set([raw, unpadded, padded])).filter(Boolean);

  // 1. Check contractor master first if department provided
  if (deptCode) {
    const contractors = getContractorStatusMap();
    const dStr = String(deptCode).trim().toLowerCase();
    if (contractors[deptCode] === "inactive" || contractors[dStr] === "inactive") {
      return { status: "inactive", source: "contractor" };
    }
  }

  // 2. Check Supabase hr_reactivation_requests table directly
  try {
    const { data: reactList } = await (supabase as any)
      .from("hr_reactivation_requests")
      .select("status, approved_at, updated_at, notes, days_inactive")
      .in("emp_code", targets)
      .order("updated_at", { ascending: false })
      .limit(1);

    if (reactList && reactList.length > 0) {
      const r = reactList[0];
      if (r.status === "approved") {
        setEmployeeStatus(raw, "active");
        return { status: "active", source: "reactivation", approvedAt: r.approved_at || r.updated_at };
      } else if (r.status === "rejected") {
        setEmployeeStatus(raw, "inactive");
        return { status: "inactive", source: "reactivation" };
      } else if (r.status === "pending") {
        const isManual = r.notes && r.notes.toLowerCase().includes("manually");
        const daysInact = typeof r.days_inactive === "number" ? r.days_inactive : 10;
        if (isManual || daysInact >= 10) {
          setEmployeeStatus(raw, "inactive");
          return { status: "inactive", source: "reactivation" };
        }
      }
    }
  } catch (e) {
    console.warn("Error querying hr_reactivation_requests for authoritative status:", e);
  }

  // 3. Check Database Employee tables
  try {
    const [vs, bc, sl, vm] = await Promise.all([
      (supabase as any).from("vme_staff").select("status").in("emp_id", targets).maybeSingle(),
      (supabase as any).from("blue_collar_employees").select("status").in("emp_id", targets).maybeSingle(),
      (supabase as any).from("subcontractor_labour").select("status").in("employee_code", targets).maybeSingle(),
      (supabase as any).from("vme_management").select("status").in("emp_id", targets).maybeSingle(),
    ]);

    const statuses = [vs.data?.status, bc.data?.status, sl.data?.status, vm.data?.status]
      .filter(Boolean)
      .map((s) => String(s).toLowerCase());

    if (statuses.includes("active")) {
      setEmployeeStatus(raw, "active");
      return { status: "active", source: "db_tables" };
    }
    if (statuses.includes("inactive")) {
      setEmployeeStatus(raw, "inactive");
      return { status: "inactive", source: "db_tables" };
    }
  } catch (e) {
    console.warn("Error querying employee tables for authoritative status:", e);
  }

  // 4. Fallback to local store
  const local = getEmployeeEffectiveStatus(raw, deptCode);
  return { status: local, source: "default" };
}

/**
 * Get the date/time when an employee was activated by HR
 */
export function getEmployeeActivationDate(empCode: string): Date | null {
  if (!empCode) return null;
  const raw = String(empCode).trim().toUpperCase();
  const unpadded = !isNaN(Number(raw)) ? String(parseInt(raw, 10)) : raw;
  const padded = !isNaN(Number(raw)) ? String(parseInt(raw, 10)).padStart(5, "0") : raw;

  const dates = loadFromStorage(STORAGE_KEY_EMP_ACTIVATIONS, empActivationDatesMap);
  const isoStr = dates[raw] || dates[unpadded] || dates[padded];
  if (!isoStr) return null;
  try {
    const d = new Date(isoStr);
    return isNaN(d.getTime()) ? null : d;
  } catch (e) {
    return null;
  }
}

/**
 * Set individual employee status across all code variations (raw, unpadded, and 5-digit padded)
 */
export function setEmployeeStatus(empCode: string, status: "active" | "inactive") {
  if (!empCode) return;
  const raw = String(empCode).trim().toUpperCase();
  const unpadded = !isNaN(Number(raw)) ? String(parseInt(raw, 10)) : raw;
  const padded = !isNaN(Number(raw)) ? String(parseInt(raw, 10)).padStart(5, "0") : raw;
  const nowIso = new Date().toISOString();

  const map = {
    ...getEmployeeStatusMap(),
    [raw]: status,
    [unpadded]: status,
    [padded]: status,
  };
  empStatusMap = map;
  saveToStorage(STORAGE_KEY_EMP, map);

  // Update activation dates map
  const actMap = { ...loadFromStorage(STORAGE_KEY_EMP_ACTIVATIONS, empActivationDatesMap) };
  if (status === "active") {
    actMap[raw] = nowIso;
    actMap[unpadded] = nowIso;
    actMap[padded] = nowIso;
  } else {
    delete actMap[raw];
    delete actMap[unpadded];
    delete actMap[padded];
  }
  empActivationDatesMap = actMap;
  saveToStorage(STORAGE_KEY_EMP_ACTIVATIONS, actMap);

  // Background sync update to Supabase tables: vme_staff, blue_collar_employees, vme_management, subcontractor_labour
  (async () => {
    try {
      const targets = Array.from(new Set([padded, unpadded, raw])).filter(Boolean);
      const dbStatus = status === "active" ? "Active" : "Inactive";

      // Update vme_staff
      await supabase.from("vme_staff" as any).update({ status: dbStatus }).in("emp_id", targets);

      // Update vme_management
      await supabase.from("vme_management" as any).update({ status: dbStatus }).in("emp_id", targets);

      // Update blue_collar_employees
      await supabase.from("blue_collar_employees" as any).update({ status: dbStatus }).in("emp_id", targets);

      // Update subcontractor_labour
      await supabase.from("subcontractor_labour" as any).update({ status: dbStatus }).in("employee_code", targets);
    } catch (e) {
      // Ignore background sync errors
    }
  })();
}

/**
 * Set Contractor Master status, cascading to all employees under that contractor master
 */
export function setContractorMasterStatus(
  deptCode: string,
  status: "active" | "inactive",
  departmentEmployees: any[] = []
) {
  // 1. Update Contractor Master status
  const cMap = { ...getContractorStatusMap(), [deptCode]: status };
  contractorStatusMap = cMap;
  saveToStorage(STORAGE_KEY_CONTRACTOR, cMap);

  // 2. Cascade to all employees belonging to this contractor master
  const eMap = { ...getEmployeeStatusMap() };
  
  departmentEmployees.forEach((emp) => {
    let empDeptCode = emp.dept_code || "";
    if (!empDeptCode && emp.department && typeof emp.department === "object") {
      empDeptCode = emp.department.dept_code || emp.department.id || "";
    }
    if (!empDeptCode && emp.computed_dept_code) {
      empDeptCode = emp.computed_dept_code;
    }
    const empCode = String(emp.emp_code || emp.id || emp.employee_id || "");

    if (empCode && (String(empDeptCode) === String(deptCode) || !deptCode)) {
      eMap[empCode] = status;
    }
  });

  empStatusMap = eMap;
  saveToStorage(STORAGE_KEY_EMP, eMap);

  // Background sync attempt to Supabase
  (async () => {
    try {
      await supabase.from("hr_sub_contractors" as any).upsert([
        { code: deptCode, status: status }
      ], { onConflict: "code" });
    } catch (e) {
      // Ignore background sync errors
    }
  })();
}

/**
 * React hook to listen for status changes
 */
export function useHRStatuses() {
  const [empMap, setEmpMap] = useState<Record<string, "active" | "inactive">>(() => getEmployeeStatusMap());
  const [contractorMap, setContractorMap] = useState<Record<string, "active" | "inactive">>(() => getContractorStatusMap());

  useEffect(() => {
    const handleUpdate = () => {
      setEmpMap(getEmployeeStatusMap());
      setContractorMap(getContractorStatusMap());
    };

    window.addEventListener(EVENT_NAME, handleUpdate);
    return () => {
      window.removeEventListener(EVENT_NAME, handleUpdate);
    };
  }, []);

  return { empMap, contractorMap };
}
