import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { fetchVendorEmployees } from "@/lib/attendance-api";

export interface DatabaseEmployee {
  emp_id: string;
  name: string;
  contractor: string;
  subcontractor?: string;
  isStaff?: boolean;
  department: string;
  department_id?: string | null;
  designation?: string;
  designation_id?: string | null;
  location?: string;
  location_id?: string | null;
  working_location?: string;
  category?: string;
  status?: string;
  sourceTable: "vme_management" | "vme_staff" | "blue_collar_employees" | "subcontractor_labour" | "vendor_api";
  per_day_salary?: number;
  per_hour_salary?: number;
  labor_type?: string;
  created_at?: string | null;
  hire_date?: string | null;
  punch_date?: string | null;
}

/**
 * Normalizes an employee code for robust map indexing and lookup
 * (supports exact code, unpadded numeric string, and 5-digit zero-padded string).
 */
export function normalizeEmpCode(code: string | number | undefined | null): string {
  if (code === undefined || code === null) return "";
  return String(code).trim().toUpperCase();
}

/**
 * Normalizes an employee code from raw biometric transactions or UI inputs
 * so that unpadded numeric codes (e.g. "2" vs "00002") map to the canonical 5-digit zero-padded ID
 * or the matched database employee ID.
 */
export function getCanonicalEmpCode(
  txEmpCode: string | number | undefined | null,
  dbEmployeesMap?: Map<string, DatabaseEmployee> | null
): string {
  if (txEmpCode === undefined || txEmpCode === null) return "";
  const raw = String(txEmpCode).trim();
  if (!raw) return "";

  if (dbEmployeesMap) {
    const dbEmp = getDatabaseEmployee(dbEmployeesMap, raw);
    if (dbEmp?.emp_id && dbEmp.emp_id !== "—") {
      return dbEmp.emp_id.trim();
    }
  }

  return raw;
}

/**
 * Normalizes a working location name across database tables and biometric areas.
 */
export function normalizeWorkingLocation(rawLoc?: string | null): string {
  if (!rawLoc) return "Factory";
  const trimmed = String(rawLoc).trim();
  if (!trimmed || trimmed === "—") return "Factory";
  const lower = trimmed.toLowerCase();

  if (lower.includes("factory other") || lower.includes("factory_other")) return "Factory Others";
  if (lower === "kpr" || lower.includes("kpr") || lower.includes("coimbatore") || lower === "cbe") return "KPR";
  if (lower === "factory" || lower.includes("chennai") || lower.includes("eraiyur") || lower.includes("vallam")) return "Factory";
  if (lower === "gbl") return "GBL";
  if (lower === "apollo" || lower.includes("apollo")) return "Apollo";
  if (lower === "md house" || lower.includes("md house") || lower.includes("md_house")) return "MD House";
  if (lower === "snu" || lower.includes("snu")) return "SNU";
  if (lower === "mogappair" || lower.includes("mogappair")) return "Mogappair";
  if (lower.includes("special product")) return "Special Products";

  return trimmed
    .split(" ")
    .map((w) => (w.length > 0 ? w.charAt(0).toUpperCase() + w.slice(1).toLowerCase() : ""))
    .join(" ");
}

/**
 * Registers or merges an employee record under all standard variations of their code
 */
function registerEmpInMap(
  map: Map<string, DatabaseEmployee>,
  code: string | number | undefined | null,
  emp: DatabaseEmployee
) {
  if (!code) return;
  const clean = normalizeEmpCode(code);
  if (!clean) return;

  const unpadded = !isNaN(Number(clean)) ? String(parseInt(clean, 10)) : clean;
  const padded = !isNaN(Number(clean)) ? String(parseInt(clean, 10)).padStart(5, "0") : clean;

  const existing = map.get(clean) || map.get(unpadded) || map.get(padded);
  let finalContractor = (emp.contractor && emp.contractor !== "—") ? emp.contractor : (existing?.contractor || emp.contractor || "—");
  if (emp.sourceTable === "vme_staff" || emp.isStaff) {
    finalContractor = "Staff";
  } else if (emp.sourceTable === "blue_collar_employees") {
    finalContractor = "Blue Collar Employee";
  } else if (emp.sourceTable === "vme_management") {
    finalContractor = "Management";
  }

  const isStaffBool = emp.isStaff !== undefined ? emp.isStaff : (finalContractor === "Staff" || emp.sourceTable === "vme_staff");
  const finalStatus = (emp.status && emp.status !== "—") ? emp.status : (existing?.status || emp.status || "Active");
  const finalPerDay = emp.per_day_salary !== undefined ? emp.per_day_salary : existing?.per_day_salary;
  const finalPerHour = emp.per_hour_salary !== undefined ? emp.per_hour_salary : existing?.per_hour_salary;
  const finalLaborType = emp.labor_type || existing?.labor_type || (finalPerDay && emp.designation ? `${emp.designation} - ${finalPerDay}` : existing?.labor_type);

  const isValidDept = (d?: string | null) => {
    const t = String(d || "").trim();
    return t !== "" && t !== "—" && t.toLowerCase() !== "department";
  };

  const pickNewerPunch = (a?: string | null, b?: string | null): string | null => {
    if (!a) return b || null;
    if (!b) return a;
    return new Date(b).getTime() > new Date(a).getTime() ? b : a;
  };

  const finalEmp: DatabaseEmployee = {
    emp_id: emp.emp_id || existing?.emp_id || clean,
    name: (emp.name && emp.name !== clean && emp.name !== unpadded && emp.name !== padded) ? emp.name : (existing?.name || emp.name || clean),
    contractor: finalContractor,
    subcontractor: emp.subcontractor || (finalContractor !== "Staff" && finalContractor !== "VME Group" && finalContractor !== "Management" && finalContractor !== "Blue Collar Employee" && finalContractor !== "—" ? finalContractor : undefined),
    isStaff: isStaffBool,
    department: isValidDept(emp.department) ? emp.department : (isValidDept(existing?.department) ? existing!.department : (emp.department || existing?.department || "—")),
    designation: (emp.designation && emp.designation !== "—") ? emp.designation : (existing?.designation || emp.designation || "—"),
    location: (emp.location && emp.location !== "—") ? emp.location : (existing?.location || emp.location || "—"),
    status: finalStatus,
    sourceTable: emp.sourceTable || existing?.sourceTable || "vme_staff",
    per_day_salary: finalPerDay,
    per_hour_salary: finalPerHour,
    labor_type: finalLaborType,
    created_at: emp.created_at ?? existing?.created_at ?? null,
    hire_date: emp.hire_date ?? existing?.hire_date ?? null,
    punch_date: pickNewerPunch(emp.punch_date, existing?.punch_date),
  };

  map.set(clean, finalEmp);
  map.set(unpadded, finalEmp);
  map.set(padded, finalEmp);
}

// Module-level in-memory cache for instant zero-latency access across components
let cachedDbEmployeesMap: Map<string, DatabaseEmployee> | null = null;

/**
 * Fetches employees from the 4 primary Supabase database tables:
 * 1. vme_management (Management / Directors / Executives / Others)
 * 2. vme_staff (VME Staff)
 * 3. blue_collar_employees (Blue Collar Employees)
 * 4. subcontractor_labour (Subcontractor labour agencies)
 * + Vendor Employees API (for real biometric staff names)
 */
// Fetch all rows from a Supabase table in 1,000-row chunks (avoids PostgREST's default 1,000-row cap)
async function fetchAllTableRows(tableName: string): Promise<{ data: any[]; error: any }> {
  const PAGE_SIZE = 1000;
  const MAX_PAGES = 50;
  const allRows: any[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const from = page * PAGE_SIZE;
    const to = from + PAGE_SIZE - 1;
    const { data, error } = await (supabase as any)
      .from(tableName)
      .select("*")
      .range(from, to);
    if (error) {
      return { data: allRows, error };
    }
    if (!Array.isArray(data) || data.length === 0) {
      break;
    }
    allRows.push(...data);
    if (data.length < PAGE_SIZE) {
      break;
    }
  }
  return { data: allRows, error: null };
}

export async function fetchDatabaseEmployeesMap(): Promise<Map<string, DatabaseEmployee>> {
  const map = new Map<string, DatabaseEmployee>();

  // Fetch all 4 Supabase database tables in ultra-fast parallel query + vendor API with 800ms timeout
  const vendorPromise = Promise.race([
    fetchVendorEmployees(2000),
    new Promise((_, reject) => setTimeout(() => reject(new Error("Vendor API timeout")), 800)),
  ]).catch(() => ({ data: [] }));

  const [
    vendorSettled,
    mgmtSettled,
    bcSettled,
    slSettled,
    vsSettled,
  ] = await Promise.allSettled([
    vendorPromise,
    fetchAllTableRows("vme_management"),
    fetchAllTableRows("blue_collar_employees"),
    fetchAllTableRows("subcontractor_labour"),
    fetchAllTableRows("vme_staff"),
  ]);

  // 1. Process Vendor Employees
  if (vendorSettled.status === "fulfilled" && vendorSettled.value) {
    const vResp = vendorSettled.value as any;
    const vList = vResp?.data || (Array.isArray(vResp) ? vResp : []);
    if (Array.isArray(vList)) {
      vList.forEach((v: any) => {
        const code = v.emp_code || v.id || v.code;
        if (code) {
          const vName = (v.first_name || v.last_name)
            ? `${v.first_name || ""} ${v.last_name || ""}`.trim()
            : (v.name || v.full_name || v.nickname || String(code).trim());

          let vDept = v.department;
          if (typeof vDept === "object" && vDept !== null) {
            vDept = vDept.dept_name || vDept.name || "";
          } else if (v.dept_name) {
            vDept = v.dept_name;
          }

          registerEmpInMap(map, code, {
            emp_id: String(code).trim(),
            name: vName,
            contractor: v.category === "staff" ? "Staff" : (v.category || "—"),
            department: vDept || "—",
            designation: v.designation || "—",
            location: typeof v.area === "object" ? v.area?.area_name || v.area?.name : v.area || "—",
            sourceTable: "vendor_api",
          });
        }
      });
    }
  }

  // 2. Process VME Management (Others)
  if (mgmtSettled.status === "fulfilled" && mgmtSettled.value?.data) {
    mgmtSettled.value.data.forEach((m: any) => {
      const code = m.emp_id || m.employee_code || m.code;
      if (code) {
        registerEmpInMap(map, code, {
          emp_id: String(code).trim(),
          name: m.name || m.full_name || String(code).trim(),
          contractor: m.contractor || "VME Group",
          department: m.department || "Management",
          department_id: m.department_id || null,
          designation: m.designation || "—",
          designation_id: m.designation_id || null,
          location: m.working_location || m.location || m.site || "Factory",
          working_location: m.working_location || m.location || m.site || "Factory",
          location_id: m.location_id || null,
          status: m.status || "Active",
          sourceTable: "vme_management",
          isStaff: false,
          created_at: m.created_at || m.created_date || null,
          hire_date: m.doj || m.hire_date || m.joining_date || null,
          punch_date: m.punch_date || null,
        });
      }
    });
  }

  // 3. Process Blue Collar Employees
  if (bcSettled.status === "fulfilled" && bcSettled.value?.data) {
    bcSettled.value.data.forEach((b: any) => {
      const code = b.emp_id || b.employee_code || b.code;
      if (code) {
        registerEmpInMap(map, code, {
          emp_id: String(code).trim(),
          name: b.name || b.employee_name || b.full_name || String(code).trim(),
          contractor: "Blue Collar Employee",
          department: b.department || "—",
          department_id: b.department_id || null,
          designation: b.designation || "—",
          designation_id: b.designation_id || null,
          location: b.working_location || b.location || b.site || b.area || "—",
          working_location: b.working_location || b.location || b.site || b.area || "—",
          location_id: b.location_id || null,
          status: b.status || "Active",
          sourceTable: "blue_collar_employees",
          isStaff: false,
          created_at: b.created_at || b.created_date || null,
          hire_date: b.doj || b.hire_date || b.joining_date || null,
          punch_date: b.punch_date || null,
        });
      }
    });
  }

  // 4. Process Subcontractor Labour
  if (slSettled.status === "fulfilled" && slSettled.value?.data) {
    slSettled.value.data.forEach((s: any) => {
      const code = s.employee_code || s.emp_id || s.code;
      if (code) {
        const perDay = s.per_day_salary !== null && s.per_day_salary !== undefined ? Number(s.per_day_salary) : undefined;
        const perHour = s.per_hour_salary !== null && s.per_hour_salary !== undefined
          ? Number(s.per_hour_salary)
          : (perDay ? Math.round(perDay / 8) : undefined);
        const designation = s.designation || "—";
        const laborType = perDay && perDay > 0 ? `${designation} - ${perDay}` : designation;

        registerEmpInMap(map, code, {
          emp_id: String(code).trim(),
          name: s.employee_name || s.name || s.full_name || String(code).trim(),
          contractor: s.subcontractor_name || s.contractor || "Subcontractor",
          department: s.department || "—",
          department_id: s.department_id || null,
          designation,
          designation_id: s.designation_id || null,
          location: s.working_location || s.location || s.site || s.area || "—",
          working_location: s.working_location || s.location || s.site || s.area || "—",
          location_id: s.location_id || null,
          status: s.status || "Active",
          sourceTable: "subcontractor_labour",
          isStaff: false,
          per_day_salary: perDay,
          per_hour_salary: perHour,
          labor_type: laborType,
          created_at: s.created_at || s.created_date || null,
          hire_date: s.doj || s.hire_date || s.joining_date || null,
          punch_date: s.punch_date || null,
        });
      }
    });
  }

  // 5. Process VME Staff
  if (vsSettled.status === "fulfilled" && vsSettled.value?.data) {
    vsSettled.value.data.forEach((v: any) => {
      const code = v.emp_id || v.employee_id || v.employee_code || v.emp_code;
      if (code) {
        registerEmpInMap(map, code, {
          emp_id: String(code).trim(),
          name: v.name || v.full_name || v.employee_name || String(code).trim(),
          contractor: "Staff",
          department: v.department || "—",
          department_id: v.department_id || null,
          designation: v.designation || "—",
          designation_id: v.designation_id || null,
          location: v.location || v.working_location || v.site || v.area || "—",
          working_location: v.working_location || v.location || v.site || v.area || "—",
          location_id: v.location_id || null,
          status: v.status || "Active",
          sourceTable: "vme_staff",
          isStaff: true,
          created_at: v.created_at || v.created_date || null,
          hire_date: v.hire_date || v.doj || v.joining_date || null,
          punch_date: v.punch_date || null,
        });
      }
    });
  }

  cachedDbEmployeesMap = map;
  return map;
}

/**
 * Lookup an employee in the database employee map
 */
export function getDatabaseEmployee(
  map: Map<string, DatabaseEmployee> | undefined | null,
  empCode: string | number | undefined | null
): DatabaseEmployee | null {
  const activeMap = map || cachedDbEmployeesMap;
  if (!activeMap || !empCode) return null;
  const clean = normalizeEmpCode(empCode);
  if (!clean) return null;

  const unpadded = !isNaN(Number(clean)) ? String(parseInt(clean, 10)) : clean;
  const padded = !isNaN(Number(clean)) ? String(parseInt(clean, 10)).padStart(5, "0") : clean;

  return activeMap.get(clean) || activeMap.get(unpadded) || activeMap.get(padded) || null;
}

/**
 * Get current in-memory cached employees map if available
 */
export function getCachedDbEmployeesMap(): Map<string, DatabaseEmployee> | null {
  return cachedDbEmployeesMap;
}

/**
 * Authoritatively resolves an employee's category based on the 4 primary DB tables:
 * 1. vme_staff -> "Staff"
 * 2. blue_collar_employees -> "Blue Collar"
 * 3. vme_management -> "Others"
 * 4. subcontractor_labour -> "Subcontractor"
 */
export function resolveEmployeeCategory(
  empCode?: string | number | null,
  dbEmp?: DatabaseEmployee | null,
  fallbackCategory?: string | null,
  fallbackContractor?: string | null
): "Staff" | "Blue Collar" | "Others" | "Subcontractor" {
  if (dbEmp) {
    if (dbEmp.sourceTable === "vme_staff" || dbEmp.contractor === "Staff" || dbEmp.isStaff) {
      return "Staff";
    }
    if (
      dbEmp.sourceTable === "blue_collar_employees" ||
      dbEmp.contractor === "Blue Collar Employee" ||
      dbEmp.contractor === "Rathinam"
    ) {
      return "Blue Collar";
    }
    if (
      dbEmp.sourceTable === "vme_management" ||
      dbEmp.contractor === "VME Group" ||
      dbEmp.contractor === "Management"
    ) {
      return "Others";
    }
    if (
      dbEmp.sourceTable === "subcontractor_labour" ||
      (dbEmp.contractor &&
        dbEmp.contractor !== "Staff" &&
        dbEmp.contractor !== "Management" &&
        dbEmp.contractor !== "—")
    ) {
      return "Subcontractor";
    }
  }

  // Fallback checks from contractor name
  const cont = (fallbackContractor || "").trim().toLowerCase();
  if (cont === "staff" || cont.includes("staff")) return "Staff";
  if (cont.includes("blue collar") || cont === "rathinam") return "Blue Collar";
  if (cont.includes("management") || cont.includes("vme group") || cont === "others") return "Others";

  // Fallback checks from category string
  const cat = (fallbackCategory || "").trim().toLowerCase();
  if (cat === "staff") return "Staff";
  if (cat === "blue collar" || cat === "bluecollar") return "Blue Collar";
  if (cat === "others" || cat === "management") return "Others";
  if (cat === "subcontractor" || cat === "subcontractors") return "Subcontractor";

  // Check code numeric format heuristics if contractor was "Staff"
  const clean = normalizeEmpCode(empCode);
  if (clean && !isNaN(Number(clean))) {
    const num = parseInt(clean, 10);
    // Staff codes typically <= 2000 (e.g. 00001 Gandhi.D, 00622 Thennarasu.S)
    if (num < 1000 && fallbackCategory === "Staff") return "Staff";
  }

  return "Subcontractor";
}

/**
 * Returns true if an employee exists in one of the 4 primary Supabase DB tables:
 * vme_staff, blue_collar_employees, vme_management, or subcontractor_labour.
 */
export function isEmployeeInDbTables(dbEmp?: DatabaseEmployee | null): boolean {
  if (!dbEmp) return false;
  return (
    dbEmp.sourceTable === "vme_staff" ||
    dbEmp.sourceTable === "blue_collar_employees" ||
    dbEmp.sourceTable === "vme_management" ||
    dbEmp.sourceTable === "subcontractor_labour"
  );
}

/**
 * Invalidate the in-memory and React Query employee cache
 */
export function invalidateDatabaseEmployeesCache(queryClient?: any) {
  cachedDbEmployeesMap = null;
  if (queryClient) {
    queryClient.invalidateQueries({ queryKey: ["database_employees_unified_map"] });
  }
}

let realtimeSubscribers = 0;
let activeRealtimeChannel: ReturnType<typeof supabase.channel> | null = null;
let activeQueryClient: any = null;

/**
 * React Query hook to fetch and cache all database employees across the database tables
 * with real-time postgres updates when active/inactive status changes.
 */
export function useDatabaseEmployees() {
  const queryClient = useQueryClient();

  useEffect(() => {
    activeQueryClient = queryClient;
    realtimeSubscribers += 1;

    if (!activeRealtimeChannel) {
      const handleRealtimeChange = () => {
        cachedDbEmployeesMap = null;
        activeQueryClient?.invalidateQueries({ queryKey: ["database_employees_unified_map"] });
      };

      const channelName = `db_employees_realtime_sync_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      activeRealtimeChannel = supabase
        .channel(channelName)
        .on("postgres_changes", { event: "*", schema: "public", table: "vme_staff" }, handleRealtimeChange)
        .on("postgres_changes", { event: "*", schema: "public", table: "blue_collar_employees" }, handleRealtimeChange)
        .on("postgres_changes", { event: "*", schema: "public", table: "subcontractor_labour" }, handleRealtimeChange)
        .on("postgres_changes", { event: "*", schema: "public", table: "vme_management" }, handleRealtimeChange)
        .subscribe();
    }

    return () => {
      realtimeSubscribers = Math.max(0, realtimeSubscribers - 1);
      if (realtimeSubscribers === 0 && activeRealtimeChannel) {
        const ch = activeRealtimeChannel;
        activeRealtimeChannel = null;
        supabase.removeChannel(ch);
      }
    };
  }, [queryClient]);

  return useQuery({
    queryKey: ["database_employees_unified_map"],
    queryFn: async () => fetchDatabaseEmployeesMap(),
    initialData: cachedDbEmployeesMap ? () => cachedDbEmployeesMap! : undefined,
    staleTime: 5 * 60 * 1000,    // 5 minutes stale time
    refetchOnMount: false,       // Reuse cached data on mount
    refetchOnWindowFocus: false, // Prevent window focus refetches
    gcTime: 30 * 60 * 1000,      // 30 minutes garbage collection time
  });
}
