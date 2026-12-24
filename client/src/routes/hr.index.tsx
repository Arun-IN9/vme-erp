import { createFileRoute, Link } from "@tanstack/react-router";
import { PageHeader } from "@/components/PageHeader";
import { useState, useMemo } from "react";
import { motion } from "framer-motion";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import {
  Users, Activity, BadgeIndianRupee, Briefcase, CheckCircle2,
  Building2, Clock, MapPin, Search,
  Eye, RefreshCw, ChevronRight, ShieldCheck, ArrowUpRight
} from "lucide-react";
import {
  LineChart, Line, BarChart, Bar, PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip, Legend, ResponsiveContainer
} from "recharts";
import { format, subMonths, differenceInMinutes } from "date-fns";
import { fetchVendorEmployees, fetchVendorTransactions, fetchVendorAreas } from "@/lib/attendance-api";
import { getCanonicalEmpCode, useDatabaseEmployees, normalizeWorkingLocation, getDatabaseEmployee } from "@/lib/db-employees";
import { fetchAllFaceRegistrations } from "@/lib/face-attendance-api";
import { isDesignatedPunchForEmployee } from "@/lib/attendance-shift-calc";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  ColumnFilterHeader,
  applyColumnFilters,
  emptyColumnFilterState,
  type ColumnFilterState,
} from "@/components/ui/column-filter";

export const Route = createFileRoute("/hr/")({
  head: () => ({ meta: [{ title: "HR Dashboard · Precast ERP" }] }),
  component: HrDashboard,
});

const COLORS = ['#10B981', '#3B82F6', '#F59E0B', '#8B5CF6', '#EC4899', '#06B6D4', '#6366F1', '#EF4444'];

function fmtINR(val: number) {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(val);
}

function HrDashboard() {
  const [selectedAreaFilter, setSelectedAreaFilter] = useState<string>("all");
  const [selectedAreaForModal, setSelectedAreaForModal] = useState<any | null>(null);
  const [areaSearchTerm, setAreaSearchTerm] = useState("");
  const [personnelSearchTerm, setPersonnelSearchTerm] = useState("");
  const [personnelStatusFilter, setPersonnelStatusFilter] = useState<"All" | "Present" | "Checked Out" | "On Leave" | "On OD" | "Absent" | "Inactive">("All");
  const [modalColState, setModalColState] = useState<ColumnFilterState>(emptyColumnFilterState);

  const todayObj = new Date();
  const today = format(todayObj, "yyyy-MM-dd");
  const startDateTime = `${today} 00:00:00`;
  const endDateTime = `${today} 23:59:59`;

  // 1. Fetch Registered Areas from Biometric API
  const { data: areasResp, refetch: refetchAreas } = useQuery({
    queryKey: ["vendor_areas_api"],
    queryFn: async () => fetchVendorAreas(),
    staleTime: 10 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
  });

  // 2. Fetch Live Employees (Biometric & Vendor API)
  const { data: employeesResp, refetch: refetchEmps } = useQuery({
    queryKey: ["vendor_employees_api"],
    queryFn: async () => fetchVendorEmployees(),
    staleTime: 10 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
  });

  // 3. Fetch Live Attendance Transactions (Today's Punches)
  const { data: transactionsResp, isFetching: isFetchingTx, refetch: refetchTx } = useQuery({
    queryKey: ["hr_dash_vendor_transactions", today],
    queryFn: async () => fetchVendorTransactions({ startTime: startDateTime, endTime: endDateTime, pageSize: 10000 }),
    staleTime: 3 * 60 * 1000,
  });

  // 4. Fetch Database Unified Employees
  const { data: dbEmployeesMap } = useDatabaseEmployees();

  // 5. Fetch Recent Activities (Leaves)
  const { data: recentLeaves = [] } = useQuery({
    queryKey: ["hr_dash_recent_leaves"],
    queryFn: async () => {
      const { data } = await (supabase as any).from("hr_leave_requests")
        .select("id, created_at, status, employee_id, type:hr_leave_types(name)")
        .order("created_at", { ascending: false }).limit(5);
      return data || [];
    },
    staleTime: 3 * 60 * 1000,
  });

  // 6. Fetch Payroll Records (Last 6 Months)
  const sixMonthsAgo = format(subMonths(todayObj, 6), "yyyy-MM-dd");
  const { data: salaryRecords = [] } = useQuery({
    queryKey: ["hr_dash_salary_records", sixMonthsAgo],
    queryFn: async () => {
      const { data } = await (supabase as any).from("salary_records")
        .select("id, status, net_salary, year, month")
        .gte("created_at", sixMonthsAgo);
      return data || [];
    },
    staleTime: 5 * 60 * 1000,
  });

  // 7. Fetch Today's Approved Leaves
  const { data: todayLeaves = [] } = useQuery({
    queryKey: ["hr_dash_today_leaves", today],
    queryFn: async () => {
      const { data } = await (supabase as any)
        .from("hr_leave_requests")
        .select("employee_id, status, start_date, end_date, reason, days")
        .eq("status", "approved")
        .lte("start_date", today)
        .gte("end_date", today);
      return data || [];
    },
    staleTime: 3 * 60 * 1000,
  });

  // 8. Fetch Today's Approved ODs
  const { data: todayODs = [] } = useQuery({
    queryKey: ["hr_dash_today_ods", today],
    queryFn: async () => {
      const { data } = await (supabase as any)
        .from("hr_od_requests")
        .select("employee_id, status, od_date, purpose, location")
        .eq("status", "approved")
        .eq("od_date", today);
      return data || [];
    },
    staleTime: 3 * 60 * 1000,
  });

  // 9. Fetch Master Locations from Supabase locations database table
  const { data: dbLocations = [] } = useQuery({
    queryKey: ["db_locations_table_dashboard"],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("locations")
        .select("*")
        .order("id", { ascending: true });
      if (error) {
        console.warn("Could not query locations table for dashboard:", error);
        return [];
      }
      return data || [];
    },
  });

  // 10. Fetch Registered Face Profiles for Dynamic Active Location mapping
  const { data: registeredFaces = [] } = useQuery({
    queryKey: ["face_registrations_list"],
    queryFn: fetchAllFaceRegistrations,
    staleTime: 60000,
  });

  const faceRegistrationMap = useMemo(() => {
    const map = new Map<string, any>();
    if (registeredFaces && Array.isArray(registeredFaces)) {
      registeredFaces.forEach((f: any) => {
        const raw = String(f.employee_code || "").trim();
        const clean = raw.toUpperCase();
        const unpadded = !isNaN(Number(clean)) ? String(parseInt(clean, 10)) : clean;
        const padded = !isNaN(Number(clean)) ? String(parseInt(clean, 10)).padStart(5, "0") : clean;
        map.set(raw, f);
        map.set(clean, f);
        map.set(unpadded, f);
        map.set(padded, f);
      });
    }
    return map;
  }, [registeredFaces]);

  // Collect candidate areas / working locations from DB Table locations, database employees, and active face registration locations
  const candidateAreas = useMemo(() => {
    const map = new Map<string, { areaCode: string; areaName: string }>();

    // 1. Master locations from DB table "locations"
    if (dbLocations && dbLocations.length > 0) {
      dbLocations.forEach((loc: any, idx: number) => {
        const name = String(loc.location_name || loc.name || "").trim();
        const rawCode = String(loc.location_code || loc.code || loc.id || "").trim();
        const code = rawCode || `LOC${String(idx + 1).padStart(2, "0")}`;
        if (name) {
          map.set(name.toLowerCase(), { areaCode: code, areaName: name });
        }
      });
    }

    // 2. Standard anchors (Factory, KPR) if not already in DB
    if (!map.has("factory")) {
      map.set("factory", { areaCode: "2", areaName: "Factory" });
    }
    if (!map.has("kpr")) {
      map.set("kpr", { areaCode: "4", areaName: "KPR" });
    }

    // 3. Dynamic distinct locations from the 3 database tables: vme_staff, blue_collar_employees, subcontractor_labour
    if (dbEmployeesMap) {
      dbEmployeesMap.forEach((emp) => {
        const source = emp.sourceTable;
        if (source !== "vme_staff" && source !== "blue_collar_employees" && source !== "subcontractor_labour") {
          return;
        }

        const loc = normalizeWorkingLocation(emp.location);
        const lower = loc.toLowerCase();
        if (!map.has(lower)) {
          const code = loc.replace(/[^A-Z0-9]/gi, "").substring(0, 4).toUpperCase() || loc;
          map.set(lower, { areaCode: code, areaName: loc });
        }
      });
    }

    // 4. Dynamic active locations from Face Attendance registrations
    if (registeredFaces && registeredFaces.length > 0) {
      registeredFaces.forEach((face) => {
        if (face.location && face.location !== "—") {
          const loc = normalizeWorkingLocation(face.location);
          const lower = loc.toLowerCase();
          if (!map.has(lower)) {
            const code = loc.replace(/[^A-Z0-9]/gi, "").substring(0, 4).toUpperCase() || loc;
            map.set(lower, { areaCode: code, areaName: loc });
          }
        }
      });
    }

    // 5. Anchor Others (vme_management) and Mismatch zones
    if (!map.has("others")) {
      map.set("others", { areaCode: "OTH", areaName: "Others" });
    }
    if (!map.has("mismatch")) {
      map.set("mismatch", { areaCode: "MIS", areaName: "Mismatch" });
    }

    return Array.from(map.values());
  }, [dbLocations, dbEmployeesMap, registeredFaces]);

  // Match employee to candidate area / working location
  const matchEmployeeToArea = (emp: any, defaultArea: { areaCode: string; areaName: string }): { areaCode: string; areaName: string } => {
    let rawArea = "";
    let rawCode = "";

    if (emp?.area) {
      if (typeof emp.area === "object") {
        rawArea = String(emp.area.area_name || emp.area.name || emp.area.area_alias || "");
        rawCode = String(emp.area.area_code || emp.area.id || "");
      } else {
        rawArea = String(emp.area);
      }
    }
    if (!rawArea && emp?.area_name) rawArea = String(emp.area_name);
    if (!rawCode && emp?.area_code) rawCode = String(emp.area_code);
    if (!rawArea && emp?.effective_location && emp.effective_location !== "—") rawArea = String(emp.effective_location);
    if (!rawArea && emp?.location && emp.location !== "—") rawArea = String(emp.location);
    if (!rawArea && emp?.working_location && emp.working_location !== "—") rawArea = String(emp.working_location);
    if (!rawCode && emp?.location_id) rawCode = String(emp.location_id);
    if (!rawCode && emp?.location_code) rawCode = String(emp.location_code);

    const normLoc = normalizeWorkingLocation(rawArea);
    const matched = candidateAreas.find(a => a.areaName.toLowerCase() === normLoc.toLowerCase() || (rawCode && a.areaCode.toLowerCase() === rawCode.toLowerCase()));
    if (matched) return matched;

    for (const cand of candidateAreas) {
      const candName = cand.areaName.toLowerCase();
      if (rawCode && cand.areaCode && rawCode.trim().toLowerCase() === cand.areaCode.toLowerCase()) return cand;
      if (normLoc.toLowerCase() === candName || candName.includes(normLoc.toLowerCase()) || normLoc.toLowerCase().includes(candName)) return cand;
    }

    const factory = candidateAreas.find(a => a.areaName.toLowerCase() === "factory") || defaultArea;
    return factory;
  };

  // Compute Live Metrics across Total Workforce & Filtered Areas
  const metrics = useMemo(() => {
    // Group transactions by employee code
    const empTxMap = new Map<string, any[]>();
    if (transactionsResp?.data) {
      transactionsResp.data.forEach((tx: any) => {
        if (!tx.punch_time) return;
        const pDate = String(tx.punch_time).split(" ")[0];
        if (pDate !== today) return;

        const canonicalCode = getCanonicalEmpCode(tx.emp_code, dbEmployeesMap);
        if (!canonicalCode) return;
        if (!empTxMap.has(canonicalCode)) {
          empTxMap.set(canonicalCode, []);
        }
        empTxMap.get(canonicalCode)!.push(tx);
      });
    }

    empTxMap.forEach((txList) => {
      txList.sort((a, b) => new Date(a.punch_time).getTime() - new Date(b.punch_time).getTime());
    });

    const leaveSet = new Set<string>();
    todayLeaves.forEach((l: any) => {
      const raw = String(l.employee_id || "").trim();
      if (!raw) return;
      const canonicalCode = getCanonicalEmpCode(raw, dbEmployeesMap);
      if (canonicalCode) leaveSet.add(canonicalCode);
      leaveSet.add(raw);
      leaveSet.add(raw.toUpperCase());
      const unpadded = !isNaN(Number(raw)) ? String(parseInt(raw, 10)) : raw;
      const padded = !isNaN(Number(raw)) ? String(parseInt(raw, 10)).padStart(5, "0") : raw;
      leaveSet.add(unpadded);
      leaveSet.add(padded);
    });

    const odSet = new Set<string>();
    todayODs.forEach((o: any) => {
      const raw = String(o.employee_id || "").trim();
      if (!raw) return;
      const canonicalCode = getCanonicalEmpCode(raw, dbEmployeesMap);
      if (canonicalCode) odSet.add(canonicalCode);
      odSet.add(raw);
      odSet.add(raw.toUpperCase());
      const unpadded = !isNaN(Number(raw)) ? String(parseInt(raw, 10)) : raw;
      const padded = !isNaN(Number(raw)) ? String(parseInt(raw, 10)).padStart(5, "0") : raw;
      odSet.add(unpadded);
      odSet.add(padded);
    });

    // Area Map Initialization
    const areaMap = new Map<string, {
      areaCode: string;
      areaName: string;
      totalMembers: number;
      totalAssigned: number;
      currentlyPresent: number;
      checkedOutToday: number;
      absent: number;
      inactive: number;
      onLeave: number;
      onOD: number;
      categories: {
        staff: { total: number; inactive: number; present: number; checkedOut: number; absent: number; leave: number; od: number };
        rathinam: { total: number; inactive: number; present: number; checkedOut: number; absent: number; leave: number; od: number };
        contractors: { total: number; inactive: number; present: number; checkedOut: number; absent: number; leave: number; od: number };
      };
      employees: any[];
    }>();

    candidateAreas.forEach((a) => {
      areaMap.set(a.areaName.toLowerCase(), {
        areaCode: a.areaCode,
        areaName: a.areaName,
        totalMembers: 0,
        totalAssigned: 0,
        currentlyPresent: 0,
        checkedOutToday: 0,
        absent: 0,
        inactive: 0,
        onLeave: 0,
        onOD: 0,
        categories: {
          staff: { total: 0, inactive: 0, present: 0, checkedOut: 0, absent: 0, leave: 0, od: 0 },
          rathinam: { total: 0, inactive: 0, present: 0, checkedOut: 0, absent: 0, leave: 0, od: 0 },
          contractors: { total: 0, inactive: 0, present: 0, checkedOut: 0, absent: 0, leave: 0, od: 0 },
        },
        employees: []
      });
    });

    const defaultArea = candidateAreas.find(a => a.areaName.toLowerCase().includes("factory")) || candidateAreas[0] || { areaCode: "2", areaName: "Factory" };

    const catStats = {
      staff: { total: 0, inactive: 0, present: 0, checkedOut: 0, absent: 0, leave: 0, od: 0 },
      rathinam: { total: 0, inactive: 0, present: 0, checkedOut: 0, absent: 0, leave: 0, od: 0 },
      contractors: { total: 0, inactive: 0, present: 0, checkedOut: 0, absent: 0, leave: 0, od: 0 },
    };

    const processedEmpCodes = new Set<string>();

    const isCheckInPunch = (p: any): boolean => {
      if (!p) return false;
      const state = String(p.punch_state ?? "");
      if (state === "0") return true;
      if (state === "1") return false;
      const terminal = String(p.terminal_alias || p.area_alias || "").toLowerCase();
      if (terminal.includes("out") || terminal.includes("exit")) return false;
      if (terminal.includes("in") || terminal.includes("entry")) return true;
      return false;
    };

    const isCheckOutPunch = (p: any): boolean => {
      if (!p) return false;
      const state = String(p.punch_state ?? "");
      if (state === "1") return true;
      if (state === "0") return false;
      const terminal = String(p.terminal_alias || p.area_alias || "").toLowerCase();
      return terminal.includes("out") || terminal.includes("exit");
    };

    // Strictly process database employees from the 3 specified tables: vme_staff, blue_collar_employees, and subcontractor_labour
    if (dbEmployeesMap) {
      dbEmployeesMap.forEach((dbEmp, key) => {
        const source = dbEmp.sourceTable;
        if (source !== "vme_staff" && source !== "blue_collar_employees" && source !== "subcontractor_labour") {
          return;
        }

        const canonicalCode = getCanonicalEmpCode(key, dbEmployeesMap);
        if (processedEmpCodes.has(canonicalCode)) return;
        processedEmpCodes.add(canonicalCode);

        let categoryKey: 'staff' | 'rathinam' | 'contractors' = 'contractors';
        if (source === "vme_staff") {
          categoryKey = 'staff';
        } else if (source === "blue_collar_employees") {
          categoryKey = 'rathinam';
        } else if (source === "subcontractor_labour") {
          categoryKey = 'contractors';
        }

        catStats[categoryKey].total++;

        const empName = dbEmp.name || canonicalCode;
        const deptName = dbEmp.department || "—";
        const designation = dbEmp.designation || "—";
        const contractor = categoryKey === "staff"
          ? "Staff"
          : categoryKey === "rathinam"
          ? "Blue Collar Employee"
          : (dbEmp.contractor && dbEmp.contractor !== "—" ? dbEmp.contractor : "Subcontractor");

        const punches = empTxMap.get(canonicalCode) || [];
        const onLeave = leaveSet.has(canonicalCode) || leaveSet.has(key);
        const onOD = odSet.has(canonicalCode) || odSet.has(key);

        // Resolve Primary vs Active location:
        const faceProfile = faceRegistrationMap.get(canonicalCode) || faceRegistrationMap.get(key) || null;
        const primaryLoc = (dbEmp.location && dbEmp.location !== "—" ? dbEmp.location : null) ||
                           (dbEmp.working_location && dbEmp.working_location !== "—" ? dbEmp.working_location : null) ||
                           "Factory";
        const activeLoc = (faceProfile?.location && faceProfile.location !== "—" ? faceProfile.location : null) || primaryLoc;
        const isSameLocation = primaryLoc.trim().toLowerCase() === activeLoc.trim().toLowerCase();
        // If same -> shows at Primary Location card; If not same -> shows at Active Location card
        const effectiveLocation = isSameLocation ? primaryLoc : activeLoc;

        const empWithEffectiveLoc = {
          ...dbEmp,
          effective_location: effectiveLocation,
          location: effectiveLocation,
          working_location: effectiveLocation,
        };

        const matchedArea = matchEmployeeToArea(empWithEffectiveLoc, defaultArea);
        const areaKey = matchedArea.areaName.toLowerCase();
        let areaRecord = areaMap.get(areaKey);
        if (!areaRecord) {
          areaRecord = {
            areaCode: matchedArea.areaCode,
            areaName: matchedArea.areaName,
            totalMembers: 0,
            totalAssigned: 0,
            currentlyPresent: 0,
            checkedOutToday: 0,
            absent: 0,
            inactive: 0,
            onLeave: 0,
            onOD: 0,
            categories: {
              staff: { total: 0, inactive: 0, present: 0, checkedOut: 0, absent: 0, leave: 0, od: 0 },
              rathinam: { total: 0, inactive: 0, present: 0, checkedOut: 0, absent: 0, leave: 0, od: 0 },
              contractors: { total: 0, inactive: 0, present: 0, checkedOut: 0, absent: 0, leave: 0, od: 0 },
            },
            employees: []
          };
          areaMap.set(areaKey, areaRecord);
        }

        areaRecord.totalAssigned++;
        areaRecord.categories[categoryKey].total++;

        const statusLower = (dbEmp.status || "").toLowerCase().trim();
        const isInactive = Boolean(
          statusLower === "inactive" || 
          statusLower === "in active" || 
          statusLower === "in-active" ||
          statusLower === "resigned" ||
          statusLower === "terminated" ||
          statusLower === "relieved"
        );

        let status: "Present" | "Checked Out" | "Absent" | "On Leave" | "On OD" | "Inactive" = "Absent";
        let checkInTime: string | undefined;
        let checkOutTime: string | undefined;

        const eligiblePunches = punches.filter((p: any) => isDesignatedPunchForEmployee(p, dbEmp).isEligible);

        if (isInactive) {
          status = "Inactive";
          areaRecord.inactive = (areaRecord.inactive || 0) + 1;
          areaRecord.categories[categoryKey].inactive = (areaRecord.categories[categoryKey].inactive || 0) + 1;
          catStats[categoryKey].inactive++;
        } else if (eligiblePunches.length > 0) {
          const sortedPunches = [...eligiblePunches].sort((a: any, b: any) => new Date(a.punch_time).getTime() - new Date(b.punch_time).getTime());
          const inPunches = sortedPunches.filter(p => isDesignatedPunchForEmployee(p, dbEmp).state === "0");
          const outPunches = sortedPunches.filter(p => isDesignatedPunchForEmployee(p, dbEmp).state === "1");

          let firstInPunch: any = null;
          let lastOutPunch: any = null;

          if (inPunches.length > 0) {
            firstInPunch = inPunches[0];
          } else if (outPunches.length === 0) {
            firstInPunch = sortedPunches[0];
          }

          const lastPunch = sortedPunches[sortedPunches.length - 1];
          const lastPunchDesignated = isDesignatedPunchForEmployee(lastPunch, dbEmp);
          const isCheckedOut = lastPunchDesignated.state === "1";

          if (isCheckedOut) {
            if (outPunches.length > 0) {
              lastOutPunch = outPunches[outPunches.length - 1];
            } else {
              lastOutPunch = lastPunch;
            }
          }

          checkInTime = firstInPunch?.punch_time;
          checkOutTime = isCheckedOut && lastOutPunch ? lastOutPunch.punch_time : undefined;

          if (isCheckedOut) {
            status = "Checked Out";
            areaRecord.checkedOutToday++;
            areaRecord.categories[categoryKey].checkedOut++;
            catStats[categoryKey].checkedOut++;
          } else {
            status = "Present";
            areaRecord.currentlyPresent++;
            areaRecord.categories[categoryKey].present++;
            catStats[categoryKey].present++;
          }
        } else if (onLeave) {
          status = "On Leave";
          areaRecord.onLeave++;
          areaRecord.categories[categoryKey].leave++;
          catStats[categoryKey].leave++;
        } else if (onOD) {
          status = "On OD";
          areaRecord.onOD++;
          areaRecord.categories[categoryKey].od++;
          catStats[categoryKey].od++;
        } else {
          status = "Absent";
          areaRecord.absent++;
          areaRecord.categories[categoryKey].absent++;
          catStats[categoryKey].absent++;
        }

        areaRecord.employees.push({
          empCode: canonicalCode,
          name: empName,
          category: categoryKey === "staff" ? "Staff" : categoryKey === "rathinam" ? "Blue Collar Employee" : "Sub Contractor",
          department: deptName,
          designation,
          contractor,
          status,
          checkInTime,
          checkOutTime,
          totalPunches: punches.length,
          areaName: matchedArea.areaName,
          primaryLocation: primaryLoc,
          activeLocation: activeLoc,
          isRelocated: !isSameLocation,
          terminalAlias: punches.length > 0 ? punches[punches.length - 1].terminal_alias : undefined,
        });
      });
    }

    // Process VME Management employees strictly into "Others" area card (not added to total plant workforce)
    let othersAreaRecord = areaMap.get("others");
    if (!othersAreaRecord) {
      othersAreaRecord = {
        areaCode: "OTH",
        areaName: "Others",
        totalMembers: 0,
        totalAssigned: 0,
        currentlyPresent: 0,
        checkedOutToday: 0,
        absent: 0,
        inactive: 0,
        onLeave: 0,
        onOD: 0,
        categories: {
          staff: { total: 0, inactive: 0, present: 0, checkedOut: 0, absent: 0, leave: 0, od: 0 },
          rathinam: { total: 0, inactive: 0, present: 0, checkedOut: 0, absent: 0, leave: 0, od: 0 },
          contractors: { total: 0, inactive: 0, present: 0, checkedOut: 0, absent: 0, leave: 0, od: 0 },
        },
        employees: []
      };
      areaMap.set("others", othersAreaRecord);
    }

    if (dbEmployeesMap) {
      dbEmployeesMap.forEach((dbEmp, key) => {
        if (dbEmp.sourceTable !== "vme_management") return;

        const canonicalCode = getCanonicalEmpCode(key, dbEmployeesMap);
        if (processedEmpCodes.has(canonicalCode)) return;
        processedEmpCodes.add(canonicalCode);

        const empName = dbEmp.name || canonicalCode;
        const deptName = dbEmp.department || "Management";
        const designation = dbEmp.designation || "—";
        const contractor = dbEmp.contractor || "VME Group";

        const punches = empTxMap.get(canonicalCode) || [];
        const onLeave = leaveSet.has(canonicalCode) || leaveSet.has(key);
        const onOD = odSet.has(canonicalCode) || odSet.has(key);

        othersAreaRecord!.totalAssigned++;

        const statusLower = (dbEmp.status || "").toLowerCase().trim();
        const isInactive = Boolean(
          statusLower === "inactive" || 
          statusLower === "in active" || 
          statusLower === "in-active" ||
          statusLower === "resigned" ||
          statusLower === "terminated" ||
          statusLower === "relieved"
        );

        let status: "Present" | "Checked Out" | "Absent" | "On Leave" | "On OD" | "Inactive" = "Absent";
        let checkInTime: string | undefined;
        let checkOutTime: string | undefined;

        if (isInactive) {
          status = "Inactive";
          othersAreaRecord!.inactive = (othersAreaRecord!.inactive || 0) + 1;
        } else if (punches.length > 0) {
          const sortedPunches = [...punches].sort((a: any, b: any) => new Date(a.punch_time).getTime() - new Date(b.punch_time).getTime());
          const inPunches = sortedPunches.filter(p => isCheckInPunch(p));
          const outPunches = sortedPunches.filter(p => isCheckOutPunch(p));

          let firstInPunch: any = null;
          let lastOutPunch: any = null;

          if (inPunches.length > 0) {
            firstInPunch = inPunches[0];
          } else if (outPunches.length === 0) {
            firstInPunch = sortedPunches[0];
          }

          const lastPunch = sortedPunches[sortedPunches.length - 1];
          const lastState = String(lastPunch.punch_state || "0");
          const terminal = String(lastPunch.terminal_alias || lastPunch.area_alias || "").toLowerCase();
          const isExplicitOut = lastState === "1" || terminal.includes("out") || terminal.includes("exit");
          const isExplicitIn = lastState === "0" || terminal.includes("in") || terminal.includes("entry");

          let isCheckedOut = false;
          if (isExplicitOut) {
            isCheckedOut = true;
          } else if (isExplicitIn) {
            isCheckedOut = false;
          } else {
            isCheckedOut = lastState === "1" || (punches.length >= 2 && punches.length % 2 === 0 && lastState !== "0");
          }

          if (isCheckedOut) {
            if (outPunches.length > 0) {
              lastOutPunch = outPunches[outPunches.length - 1];
            } else if (sortedPunches.length > 1) {
              lastOutPunch = sortedPunches[sortedPunches.length - 1];
            } else if (sortedPunches.length === 1 && isCheckOutPunch(sortedPunches[0])) {
              lastOutPunch = sortedPunches[0];
            }
          }

          checkInTime = firstInPunch?.punch_time;
          checkOutTime = isCheckedOut && lastOutPunch ? lastOutPunch.punch_time : undefined;

          if (isCheckedOut) {
            status = "Checked Out";
            othersAreaRecord!.checkedOutToday++;
          } else {
            status = "Present";
            othersAreaRecord!.currentlyPresent++;
          }
        } else if (onLeave) {
          status = "On Leave";
          othersAreaRecord!.onLeave++;
        } else if (onOD) {
          status = "On OD";
          othersAreaRecord!.onOD++;
        } else {
          status = "Absent";
          othersAreaRecord!.absent++;
        }

        othersAreaRecord!.employees.push({
          empCode: canonicalCode,
          name: empName,
          category: "Others",
          department: deptName,
          designation,
          contractor,
          status,
          checkInTime,
          checkOutTime,
          totalPunches: punches.length,
          areaName: "Others",
          terminalAlias: punches.length > 0 ? punches[punches.length - 1].terminal_alias : undefined,
        });
      });
    }

    // Process unlinked / other biometric transactions into "Mismatch" area card
    let othersRecord = areaMap.get("mismatch");
    if (!othersRecord) {
      othersRecord = {
        areaCode: "MIS",
        areaName: "Mismatch",
        totalMembers: 0,
        totalAssigned: 0,
        currentlyPresent: 0,
        checkedOutToday: 0,
        absent: 0,
        inactive: 0,
        onLeave: 0,
        onOD: 0,
        categories: {
          staff: { total: 0, inactive: 0, present: 0, checkedOut: 0, absent: 0, leave: 0, od: 0 },
          rathinam: { total: 0, inactive: 0, present: 0, checkedOut: 0, absent: 0, leave: 0, od: 0 },
          contractors: { total: 0, inactive: 0, present: 0, checkedOut: 0, absent: 0, leave: 0, od: 0 },
        },
        employees: []
      };
      areaMap.set("mismatch", othersRecord);
    }

    const unlinkedCodes = new Set<string>();
    if (transactionsResp?.data) {
      transactionsResp.data.forEach((tx: any) => {
        const rawCode = String(tx.emp_code || "").trim();
        const canon = getCanonicalEmpCode(rawCode, dbEmployeesMap);
        if (!processedEmpCodes.has(canon) && !processedEmpCodes.has(rawCode)) {
          unlinkedCodes.add(rawCode);
        }
      });
    }

    const vendorEmpMap = new Map<string, any>();
    if (employeesResp?.data && Array.isArray(employeesResp.data)) {
      employeesResp.data.forEach((ve: any) => {
        if (ve.emp_code) {
          const raw = String(ve.emp_code).trim().toUpperCase();
          const canonical = getCanonicalEmpCode(raw, dbEmployeesMap);
          vendorEmpMap.set(raw, ve);
          vendorEmpMap.set(canonical, ve);
          if (!isNaN(Number(raw))) {
            vendorEmpMap.set(String(parseInt(raw, 10)), ve);
            vendorEmpMap.set(String(parseInt(raw, 10)).padStart(5, "0"), ve);
          }
        }
      });
    }

    unlinkedCodes.forEach((code) => {
      const cleanCode = String(code).trim();
      const unpadded = !isNaN(Number(cleanCode)) ? String(parseInt(cleanCode, 10)) : cleanCode;
      const padded = !isNaN(Number(cleanCode)) ? String(parseInt(cleanCode, 10)).padStart(5, "0") : cleanCode;
      const dbEmp = getDatabaseEmployee(dbEmployeesMap, cleanCode) || getDatabaseEmployee(dbEmployeesMap, unpadded) || getDatabaseEmployee(dbEmployeesMap, padded);

      const vEmp = vendorEmpMap.get(cleanCode.toUpperCase()) || vendorEmpMap.get(unpadded.toUpperCase()) || vendorEmpMap.get(padded.toUpperCase());

      const rawPunches = (transactionsResp?.data || []).filter((t: any) => {
        const tCode = String(t.emp_code || "").trim();
        return tCode === cleanCode || tCode === unpadded || tCode === padded;
      });
      const punches = [...rawPunches].sort((a: any, b: any) => new Date(a.punch_time).getTime() - new Date(b.punch_time).getTime());

      const firstName = vEmp?.first_name || "";
      const lastName = vEmp?.last_name || "";
      const vendorFullName = `${firstName} ${lastName}`.trim() || vEmp?.name || vEmp?.full_name || vEmp?.nickname || "";

      // Replicate exact Attendance Page employee name logic
      const empName = (dbEmp?.name && dbEmp.name !== cleanCode && isNaN(Number(dbEmp.name)))
        ? dbEmp.name
        : (vendorFullName && vendorFullName !== cleanCode && isNaN(Number(vendorFullName)))
          ? vendorFullName
          : (dbEmp?.name || vendorFullName || cleanCode || "—");

      // Replicate exact Attendance Page department logic
      let deptName = dbEmp?.department;
      if (!deptName || deptName === "—") {
        if (typeof vEmp?.department === "object" && vEmp.department !== null) {
          deptName = vEmp.department.dept_name || vEmp.department.name || "";
        } else if (vEmp?.department) {
          deptName = String(vEmp.department);
        } else if (vEmp?.dept_name) {
          deptName = vEmp.dept_name;
        }
      }
      deptName = deptName || "—";

      let designation = dbEmp?.designation;
      if (!designation || designation === "—") {
        if (typeof vEmp?.position === "object" && vEmp.position !== null) {
          designation = vEmp.position.position_name || vEmp.position.name || "";
        } else if (vEmp?.position) {
          designation = String(vEmp.position);
        } else if (vEmp?.designation) {
          designation = String(vEmp.designation);
        } else if (vEmp?.position_name) {
          designation = String(vEmp.position_name);
        }
      }
      designation = designation || "—";

      let contractor = "—";
      if (dbEmp?.contractor && dbEmp.contractor !== "—" && dbEmp.contractor.toLowerCase() !== "external / unmapped") {
        contractor = dbEmp.contractor;
      } else if (vEmp?.category === "staff") {
        contractor = "Staff";
      } else if (vEmp?.category === "blue_collar" || vEmp?.category === "rathinam") {
        contractor = "Blue Collar Employee";
      } else if (vEmp?.contractor && vEmp.contractor !== "—" && vEmp.contractor.toLowerCase() !== "external / unmapped") {
        contractor = vEmp.contractor;
      } else if (vEmp?.category && vEmp.category !== "—" && vEmp.category.toLowerCase() !== "mismatch" && vEmp.category.toLowerCase() !== "external / unmapped") {
        contractor = vEmp.category;
      }

      othersRecord!.totalAssigned++;

      let status: "Present" | "Checked Out" | "Absent" = "Present";
      let isCheckedOut = false;

      if (rawPunches.length > 0) {
        const lastPunch = punches[punches.length - 1];
        const lastState = String(lastPunch.punch_state || "0");
        const terminal = String(lastPunch.terminal_alias || lastPunch.area_alias || "").toLowerCase();
        const isExplicitOut = lastState === "1" || terminal.includes("out") || terminal.includes("exit");
        const isExplicitIn = lastState === "0" || terminal.includes("in") || terminal.includes("entry");

        if (isExplicitOut) {
          isCheckedOut = true;
        } else if (isExplicitIn) {
          isCheckedOut = false;
        } else {
          isCheckedOut = lastState === "1" || (punches.length >= 2 && punches.length % 2 === 0 && lastState !== "0");
        }

        if (isCheckedOut) {
          status = "Checked Out";
          othersRecord!.checkedOutToday++;
        } else {
          status = "Present";
          othersRecord!.currentlyPresent++;
        }
      }

      const inPunches = punches.filter(p => isCheckInPunch(p));
      const outPunches = punches.filter(p => isCheckOutPunch(p));
      let firstInPunch = inPunches.length > 0 ? inPunches[0] : (outPunches.length === 0 ? punches[0] : null);
      let lastOutPunch = isCheckedOut ? (outPunches.length > 0 ? outPunches[outPunches.length - 1] : punches[punches.length - 1]) : null;

      const checkInTime = firstInPunch?.punch_time;
      const checkOutTime = isCheckedOut && lastOutPunch ? lastOutPunch.punch_time : undefined;

      othersRecord!.employees.push({
        empCode: cleanCode,
        name: empName,
        category: "Mismatch",
        department: deptName,
        designation,
        contractor,
        status,
        checkInTime,
        checkOutTime,
        totalPunches: punches.length,
        areaName: "Mismatch",
        terminalAlias: punches.length > 0 ? punches[punches.length - 1].terminal_alias : undefined,
      });
    });

    // Build areaList for all active working locations
    const areaList = Array.from(areaMap.values())
      .map((a) => {
        const totalMembers = a.totalAssigned;
        const inactive = a.inactive || 0;
        const totalActive = Math.max(0, totalMembers - inactive);
        const absent = Math.max(0, totalActive - (a.currentlyPresent + a.checkedOutToday + a.onLeave + a.onOD));

        const occupancyRate = totalActive > 0
          ? Math.round((a.currentlyPresent / totalActive) * 100)
          : (totalMembers > 0 ? Math.round((a.currentlyPresent / totalMembers) * 100) : 0);
        const attendanceRate = totalActive > 0
          ? Math.round(((a.currentlyPresent + a.checkedOutToday) / totalActive) * 100)
          : (totalMembers > 0 ? Math.round(((a.currentlyPresent + a.checkedOutToday) / totalMembers) * 100) : 0);
        return {
          ...a,
          totalMembers,
          inactive,
          absent,
          occupancyRate,
          attendanceRate,
        };
      })
      .filter((a) => a.totalMembers > 0 || a.currentlyPresent > 0 || a.checkedOutToday > 0)
      .sort((a, b) => b.totalMembers - a.totalMembers || b.currentlyPresent - a.currentlyPresent);

    const totalHeadcount = catStats.staff.total + catStats.rathinam.total + catStats.contractors.total;
    const totalInactive = catStats.staff.inactive + catStats.rathinam.inactive + catStats.contractors.inactive;
    const totalActive = Math.max(0, totalHeadcount - totalInactive);
    const totalLivePresent = catStats.staff.present + catStats.rathinam.present + catStats.contractors.present;
    const totalCheckedOut = catStats.staff.checkedOut + catStats.rathinam.checkedOut + catStats.contractors.checkedOut;
    const totalAbsent = catStats.staff.absent + catStats.rathinam.absent + catStats.contractors.absent;
    const totalLeave = catStats.staff.leave + catStats.rathinam.leave + catStats.contractors.leave;
    const totalOD = catStats.staff.od + catStats.rathinam.od + catStats.contractors.od;

    const overallAttendanceRate = totalActive > 0
      ? Math.round(((totalLivePresent + totalCheckedOut) / totalActive) * 100)
      : (totalHeadcount > 0 ? Math.round(((totalLivePresent + totalCheckedOut) / totalHeadcount) * 100) : 0);

    const getCatStats = (s: typeof catStats.staff) => {
      const activeCount = Math.max(0, s.total - s.inactive);
      return {
        total: s.total,
        active: activeCount,
        inactive: s.inactive,
        present: s.present,
        checkedOutToday: s.checkedOut,
        absent: s.absent,
        leave: s.leave,
        od: s.od,
        attendanceRate: activeCount > 0 ? Math.round(((s.present + s.checkedOut) / activeCount) * 100) : (s.total > 0 ? Math.round(((s.present + s.checkedOut) / s.total) * 100) : 0),
        presenceRate: activeCount > 0 ? Math.round((s.present / activeCount) * 100) : (s.total > 0 ? Math.round((s.present / s.total) * 100) : 0),
      };
    };

    return {
      staff: getCatStats(catStats.staff),
      rathinam: getCatStats(catStats.rathinam),
      contractors: getCatStats(catStats.contractors),
      totalWorkforce: {
        total: totalHeadcount,
        active: totalActive,
        inactive: totalInactive,
        present: totalLivePresent,
        checkedOutToday: totalCheckedOut,
        absent: totalAbsent,
        leave: totalLeave,
        od: totalOD,
        attendanceRate: overallAttendanceRate,
      },
      area: {
        list: areaList,
        total: totalHeadcount,
        present: totalLivePresent,
        checkedOutToday: totalCheckedOut,
        absent: totalAbsent,
      }
    };
  }, [transactionsResp, todayLeaves, todayODs, dbEmployeesMap, candidateAreas, faceRegistrationMap]);

  // Selected Area Category Data for Focused Graph
  const selectedCategoryData = useMemo(() => {
    if (selectedAreaFilter === "all") {
      return {
        staff: metrics.staff,
        rathinam: metrics.rathinam,
        contractors: metrics.contractors,
      };
    }
    const matched = metrics.area.list.find((a: any) => a.areaName.toLowerCase() === selectedAreaFilter.toLowerCase());
    if (matched && (matched as any).categories) {
      return (matched as any).categories;
    }
    return {
      staff: { total: 0, present: 0, checkedOut: 0, absent: 0 },
      rathinam: { total: 0, present: 0, checkedOut: 0, absent: 0 },
      contractors: { total: 0, present: 0, checkedOut: 0, absent: 0 },
    };
  }, [selectedAreaFilter, metrics]);

  // Category Breakdown Bar Chart Data for Focused Area
  const selectedAreaCategoryChartData = useMemo(() => {
    const data = selectedCategoryData;
    return [
      {
        category: "Staff",
        total: data.staff.total || 0,
        present: data.staff.present || 0,
        checkedOut: data.staff.checkedOutToday ?? data.staff.checkedOut ?? 0,
        absent: data.staff.absent || 0,
      },
      {
        category: "Blue Collar",
        total: data.rathinam.total || 0,
        present: data.rathinam.present || 0,
        checkedOut: data.rathinam.checkedOutToday ?? data.rathinam.checkedOut ?? 0,
        absent: data.rathinam.absent || 0,
      },
      {
        category: "Sub-Contract Labour",
        total: data.contractors.total || 0,
        present: data.contractors.present || 0,
        checkedOut: data.contractors.checkedOutToday ?? data.contractors.checkedOut ?? 0,
        absent: data.contractors.absent || 0,
      },
    ];
  }, [selectedCategoryData]);

  // Donut Chart Data for Areas / Categories
  const selectedAreaDonutData = useMemo(() => {
    if (selectedAreaFilter === "all") {
      return metrics.area.list.map((a: any) => ({ name: a.areaName, value: a.currentlyPresent || a.totalAssigned }));
    }
    const data = selectedCategoryData;
    return [
      { name: "Staff", value: data.staff.present || data.staff.total || 0 },
      { name: "Blue Collar", value: data.rathinam.present || data.rathinam.total || 0 },
      { name: "Sub-Contract Labour", value: data.contractors.present || data.contractors.total || 0 },
    ];
  }, [selectedAreaFilter, metrics.area.list, selectedCategoryData]);

  // Filtered Area Cards based on search input
  const filteredAreaList = useMemo(() => {
    if (!areaSearchTerm.trim()) return metrics.area.list;
    const term = areaSearchTerm.toLowerCase().trim();
    return metrics.area.list.filter(
      (a) =>
        a.areaName.toLowerCase().includes(term) ||
        a.areaCode.toLowerCase().includes(term)
    );
  }, [metrics.area.list, areaSearchTerm]);

  // Filtered Personnel inside Area Modal with Column Filtering & Sorting
  const modalRawPersonnel = useMemo(() => {
    if (!selectedAreaForModal) return [];
    let emps = selectedAreaForModal.employees || [];

    if (personnelStatusFilter !== "All") {
      emps = emps.filter((e: any) => e.status === personnelStatusFilter);
    }

    if (personnelSearchTerm.trim()) {
      const term = personnelSearchTerm.toLowerCase().trim();
      emps = emps.filter(
        (e: any) =>
          (e.name || "").toLowerCase().includes(term) ||
          (e.empCode || "").toLowerCase().includes(term) ||
          (e.department || "").toLowerCase().includes(term) ||
          (e.designation || "").toLowerCase().includes(term) ||
          (e.category || "").toLowerCase().includes(term) ||
          (e.contractor || "").toLowerCase().includes(term)
      );
    }

    return emps;
  }, [selectedAreaForModal, personnelStatusFilter, personnelSearchTerm]);

  const modalAccessor = (row: any, key: string): string => {
    if (key === "checkInTime") {
      return row.checkInTime ? row.checkInTime.slice(11, 19) : "—";
    }
    if (key === "checkOutTime") {
      return row.checkOutTime ? row.checkOutTime.slice(11, 19) : "—";
    }
    if (key === "terminalAlias") {
      return row.terminalAlias || "—";
    }
    return String(row[key] ?? "—");
  };

  const modalFilteredPersonnel = useMemo(() => {
    return applyColumnFilters(modalRawPersonnel, modalColState, modalAccessor);
  }, [modalRawPersonnel, modalColState]);

  // Dept Distribution (Live from DB & Biometrics)
  const deptDist = useMemo(() => {
    const counts: Record<string, number> = {};
    if (dbEmployeesMap) {
      dbEmployeesMap.forEach((emp) => {
        const deptName = emp.department && emp.department !== "—" ? emp.department : "General";
        counts[deptName] = (counts[deptName] || 0) + 1;
      });
    } else if (employeesResp?.data) {
      employeesResp.data.forEach((emp: any) => {
        let deptName = emp.department;
        if (typeof deptName === "object" && deptName !== null) {
          deptName = deptName.dept_name || deptName.name || "";
        } else {
          deptName = emp.dept_name || "—";
        }
        if (!deptName || deptName === "—") deptName = "General";
        counts[deptName] = (counts[deptName] || 0) + 1;
      });
    }
    return Object.entries(counts).map(([name, employees]) => ({ name, employees })).sort((a, b) => b.employees - a.employees).slice(0, 10);
  }, [dbEmployeesMap, employeesResp]);

  const catDist = [
    { name: 'Staff', value: metrics.staff.total },
    { name: 'Blue Collar (Rathinam)', value: metrics.rathinam.total },
    { name: 'Sub-Contract Labour', value: metrics.contractors.total },
  ];

  // Live Payroll Expenses (Last 6 Months)
  const PAYROLL_EXPENSES = useMemo(() => {
    const expensesMap = new Map<string, number>();

    salaryRecords.forEach((r: any) => {
      if (r.status === "PAID") {
        const monthKey = `${r.year}-${String(r.month).padStart(2, '0')}`;
        expensesMap.set(monthKey, (expensesMap.get(monthKey) || 0) + Number(r.net_salary || 0));
      }
    });

    const result = [];
    for (let i = 5; i >= 0; i--) {
      const d = subMonths(todayObj, i);
      const mName = format(d, "MMM");
      const mKey = format(d, "yyyy-MM");
      result.push({ month: mName, expense: expensesMap.get(mKey) || 0 });
    }
    return result;
  }, [salaryRecords, todayObj]);

  // Live Contractor Hours
  const CONTRACTOR_HOURS = useMemo(() => {
    const hoursMap = new Map<string, number>();

    if (transactionsResp?.data && employeesResp?.data) {
      const empMap = new Map();
      employeesResp.data.forEach((e: any) => {
        if (e.emp_code) {
          const raw = String(e.emp_code).trim();
          const canonical = getCanonicalEmpCode(raw, dbEmployeesMap);
          empMap.set(raw, e);
          empMap.set(canonical, e);
        }
      });

      const groupedTx = new Map<string, { in: Date[], out: Date[] }>();

      transactionsResp.data.forEach((tx: any) => {
        const canonicalCode = getCanonicalEmpCode(tx.emp_code, dbEmployeesMap);
        if (!canonicalCode || !tx.punch_time) return;

        const emp = empMap.get(canonicalCode) || empMap.get(String(tx.emp_code).trim());
        let category = (emp?.category || "").toLowerCase();
        let deptName = (emp?.department && typeof emp.department === "object" ? emp.department.dept_name || emp.department.name : emp?.department || emp?.dept_name || "").toLowerCase();
        let deptCode = String(emp?.dept_code || "");
        let contractor = (emp?.contractor || "").toLowerCase();

        const isStaff = category === "staff" || deptName.includes("staff") || contractor.includes("staff") || (canonicalCode.startsWith("00") && canonicalCode.length >= 4);
        const isRathinam = category === "rathinam" || deptCode === "3" || deptName.includes("rathinam") || contractor.includes("rathinam") || canonicalCode.startsWith("20");

        if (!isStaff && !isRathinam && deptName !== "—") {
          if (!groupedTx.has(canonicalCode)) groupedTx.set(canonicalCode, { in: [], out: [] });

          if (String(tx.punch_state) === "0") {
            groupedTx.get(canonicalCode)!.in.push(new Date(tx.punch_time));
          } else if (String(tx.punch_state) === "1") {
            groupedTx.get(canonicalCode)!.out.push(new Date(tx.punch_time));
          }
        }
      });

      groupedTx.forEach((punches, empCode) => {
        const emp = empMap.get(empCode);
        let deptName = emp?.department && typeof emp.department === "object" ? emp.department.dept_name || emp.department.name : emp?.department || emp?.dept_name || "Sub Contractors";

        if (punches.in.length > 0 && punches.out.length > 0) {
          const firstIn = new Date(Math.min(...punches.in.map(d => d.getTime())));
          const lastOut = new Date(Math.max(...punches.out.map(d => d.getTime())));
          const hours = differenceInMinutes(lastOut, firstIn) / 60;

          if (hours > 0 && hours < 24) {
            hoursMap.set(deptName, (hoursMap.get(deptName) || 0) + hours);
          }
        }
      });
    }

    return Array.from(hoursMap.entries())
      .map(([name, hours]) => ({ name, hours: Math.round(hours) }))
      .sort((a, b) => b.hours - a.hours)
      .slice(0, 5);
  }, [transactionsResp, employeesResp, dbEmployeesMap]);

  return (
    <div className="min-h-screen bg-background pb-8">
      <div className="p-2.5 sm:p-3 space-y-2.5 w-full">

        {/* 1. TOTAL WORKFORCE SECTION */}
        <section className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2.5 pb-1.5 border-b border-border/80">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-primary inline-block"></span>
                <h2 className="text-sm sm:text-base font-extrabold uppercase tracking-wider text-foreground whitespace-nowrap">
                  Total Workforce Overview
                </h2>
              </div>

              <span className="text-[11px] font-semibold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 px-2.5 py-1 rounded-full border border-emerald-500/20 flex items-center gap-1.5 shadow-2xs whitespace-nowrap">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-ping"></span>
                <span>Live Biometric Sync (10s)</span>
              </span>

              <div className="relative w-48 sm:w-56">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  placeholder="Search Active Area..."
                  value={areaSearchTerm}
                  onChange={(e) => setAreaSearchTerm(e.target.value)}
                  className="pl-8 h-7 text-xs bg-card"
                />
              </div>

              {selectedAreaFilter !== "all" && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setSelectedAreaFilter("all")}
                  className="h-7 text-xs text-primary border-primary/30 gap-1.5 px-2"
                >
                  <RefreshCw className="w-3 h-3" /> Show All
                </Button>
              )}

              <Button
                data-tour="hr-refresh-btn"
                variant="outline"
                size="sm"
                onClick={() => {
                  refetchTx();
                  refetchEmps();
                  refetchAreas();
                }}
                className="h-7 text-xs gap-1.5 border-border px-2.5"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isFetchingTx ? 'animate-spin text-primary' : ''}`} />
                Refresh
              </Button>
            </div>

            <div className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5 shrink-0">
              <span className="hidden sm:inline">Plant Attendance Rate:</span>
              <span className="text-foreground font-mono font-bold px-2 py-0.5 rounded bg-card border border-border">
                {metrics.totalWorkforce.attendanceRate}%
              </span>
            </div>
          </div>

          <div data-tour="hr-stats-cards" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {/* Card 1: Total Staff */}
            <div className="bg-card border border-border border-l-4 border-l-blue-500 hover:shadow-md transition-all rounded-lg p-3 shadow-2xs flex flex-col justify-between">
              <div>
                <div className="flex justify-between items-start">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Total Staff</p>
                    <h3 className="text-2xl font-black text-foreground mt-0.5 font-mono tracking-tight leading-tight">
                      {metrics.staff.total}
                    </h3>
                  </div>
                  <div className="p-1.5 rounded-lg bg-blue-500/10 text-blue-500">
                    <Users className="w-4 h-4" />
                  </div>
                </div>
                <p className="text-[11px] text-muted-foreground mt-0.5">Direct Payroll Staff</p>
              </div>

              <div className="grid grid-cols-4 gap-1 pt-2 mt-2 text-center text-xs border-t border-border/60">
                <div className="bg-emerald-500/10 p-1 rounded-md border border-emerald-500/20">
                  <p className="text-[9px] text-emerald-600 dark:text-emerald-400 font-bold uppercase tracking-wider">Present</p>
                  <p className="font-mono font-black text-emerald-600 dark:text-emerald-400 text-xs sm:text-sm mt-0.5">{metrics.staff.present}</p>
                </div>
                <div className="bg-rose-500/10 p-1 rounded-md border border-rose-500/20">
                  <p className="text-[9px] text-rose-600 dark:text-rose-400 font-bold uppercase tracking-wider">Absent</p>
                  <p className="font-mono font-black text-rose-600 dark:text-rose-400 text-xs sm:text-sm mt-0.5">{metrics.staff.absent}</p>
                </div>
                <div className="bg-sky-500/10 p-1 rounded-md border border-sky-500/20">
                  <p className="text-[9px] text-sky-600 dark:text-sky-400 font-bold uppercase tracking-wider">Out</p>
                  <p className="font-mono font-black text-sky-600 dark:text-sky-400 text-xs sm:text-sm mt-0.5">{metrics.staff.checkedOutToday}</p>
                </div>
                <div className="bg-slate-500/10 dark:bg-slate-800/50 p-1 rounded-md border border-slate-500/20">
                  <p className="text-[9px] text-slate-600 dark:text-slate-400 font-bold uppercase tracking-wider">Inactive</p>
                  <p className="font-mono font-black text-slate-600 dark:text-slate-400 text-xs sm:text-sm mt-0.5">{metrics.staff.inactive}</p>
                </div>
              </div>
            </div>

            {/* Card 2: Total Blue Collar Employees (Rathinam Engineering) */}
            <div className="bg-card border border-border border-l-4 border-l-amber-500 hover:shadow-md transition-all rounded-lg p-3 shadow-2xs flex flex-col justify-between">
              <div>
                <div className="flex justify-between items-start">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Blue Collar Employees</p>
                    <h3 className="text-2xl font-black text-foreground mt-0.5 font-mono tracking-tight leading-tight">
                      {metrics.rathinam.total}
                    </h3>
                  </div>
                  <div className="p-1.5 rounded-lg bg-amber-500/10 text-amber-500">
                    <Building2 className="w-4 h-4" />
                  </div>
                </div>
                <p className="text-[11px] text-muted-foreground mt-0.5">Rathinam Engineering &amp; Plant Crew</p>
              </div>

              <div className="grid grid-cols-4 gap-1 pt-2 mt-2 text-center text-xs border-t border-border/60">
                <div className="bg-emerald-500/10 p-1 rounded-md border border-emerald-500/20">
                  <p className="text-[9px] text-emerald-600 dark:text-emerald-400 font-bold uppercase tracking-wider">Present</p>
                  <p className="font-mono font-black text-emerald-600 dark:text-emerald-400 text-xs sm:text-sm mt-0.5">{metrics.rathinam.present}</p>
                </div>
                <div className="bg-rose-500/10 p-1 rounded-md border border-rose-500/20">
                  <p className="text-[9px] text-rose-600 dark:text-rose-400 font-bold uppercase tracking-wider">Absent</p>
                  <p className="font-mono font-black text-rose-600 dark:text-rose-400 text-xs sm:text-sm mt-0.5">{metrics.rathinam.absent}</p>
                </div>
                <div className="bg-sky-500/10 p-1 rounded-md border border-sky-500/20">
                  <p className="text-[9px] text-sky-600 dark:text-sky-400 font-bold uppercase tracking-wider">Out</p>
                  <p className="font-mono font-black text-sky-600 dark:text-sky-400 text-xs sm:text-sm mt-0.5">{metrics.rathinam.checkedOutToday}</p>
                </div>
                <div className="bg-slate-500/10 dark:bg-slate-800/50 p-1 rounded-md border border-slate-500/20">
                  <p className="text-[9px] text-slate-600 dark:text-slate-400 font-bold uppercase tracking-wider">Inactive</p>
                  <p className="font-mono font-black text-slate-600 dark:text-slate-400 text-xs sm:text-sm mt-0.5">{metrics.rathinam.inactive}</p>
                </div>
              </div>
            </div>

            {/* Card 3: Total Sub-Contract Labour */}
            <div className="bg-card border border-border border-l-4 border-l-emerald-500 hover:shadow-md transition-all rounded-lg p-3 shadow-2xs flex flex-col justify-between">
              <div>
                <div className="flex justify-between items-start">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Sub-Contract Labour</p>
                    <h3 className="text-2xl font-black text-foreground mt-0.5 font-mono tracking-tight leading-tight">
                      {metrics.contractors.total}
                    </h3>
                  </div>
                  <div className="p-1.5 rounded-lg bg-emerald-500/10 text-emerald-500">
                    <Briefcase className="w-4 h-4" />
                  </div>
                </div>
                <p className="text-[11px] text-muted-foreground mt-0.5">Vendor Sub-Contract Agencies</p>
              </div>

              <div className="grid grid-cols-4 gap-1 pt-2 mt-2 text-center text-xs border-t border-border/60">
                <div className="bg-emerald-500/10 p-1 rounded-md border border-emerald-500/20">
                  <p className="text-[9px] text-emerald-600 dark:text-emerald-400 font-bold uppercase tracking-wider">Present</p>
                  <p className="font-mono font-black text-emerald-600 dark:text-emerald-400 text-xs sm:text-sm mt-0.5">{metrics.contractors.present}</p>
                </div>
                <div className="bg-rose-500/10 p-1 rounded-md border border-rose-500/20">
                  <p className="text-[9px] text-rose-600 dark:text-rose-400 font-bold uppercase tracking-wider">Absent</p>
                  <p className="font-mono font-black text-rose-600 dark:text-rose-400 text-xs sm:text-sm mt-0.5">{metrics.contractors.absent}</p>
                </div>
                <div className="bg-sky-500/10 p-1 rounded-md border border-sky-500/20">
                  <p className="text-[9px] text-sky-600 dark:text-sky-400 font-bold uppercase tracking-wider">Out</p>
                  <p className="font-mono font-black text-sky-600 dark:text-sky-400 text-xs sm:text-sm mt-0.5">{metrics.contractors.checkedOutToday}</p>
                </div>
                <div className="bg-slate-500/10 dark:bg-slate-800/50 p-1 rounded-md border border-slate-500/20">
                  <p className="text-[9px] text-slate-600 dark:text-slate-400 font-bold uppercase tracking-wider">Inactive</p>
                  <p className="font-mono font-black text-slate-600 dark:text-slate-400 text-xs sm:text-sm mt-0.5">{metrics.contractors.inactive}</p>
                </div>
              </div>
            </div>

            {/* Card 4: Overall Total Workforce Headcount */}
            <div className="bg-card border border-border border-l-4 border-l-primary hover:shadow-md transition-all rounded-lg p-3 shadow-2xs flex flex-col justify-between">
              <div>
                <div className="flex justify-between items-start">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Total Plant Workforce</p>
                    <h3 className="text-2xl font-black text-primary mt-0.5 font-mono tracking-tight leading-tight">
                      {metrics.totalWorkforce.total}
                    </h3>
                  </div>
                  <div className="p-1.5 rounded-lg bg-primary/10 text-primary">
                    <Activity className="w-4 h-4" />
                  </div>
                </div>
                <p className="text-[11px] text-muted-foreground mt-0.5">Consolidated Active Manpower</p>
              </div>

              <div className="grid grid-cols-4 gap-1 pt-2 mt-2 text-center text-xs border-t border-border/60">
                <div className="bg-emerald-500/10 p-1 rounded-md border border-emerald-500/20">
                  <p className="text-[9px] text-emerald-600 dark:text-emerald-400 font-bold uppercase tracking-wider">Present</p>
                  <p className="font-mono font-black text-emerald-600 dark:text-emerald-400 text-xs sm:text-sm mt-0.5">{metrics.totalWorkforce.present}</p>
                </div>
                <div className="bg-rose-500/10 p-1 rounded-md border border-rose-500/20">
                  <p className="text-[9px] text-rose-600 dark:text-rose-400 font-bold uppercase tracking-wider">Absent</p>
                  <p className="font-mono font-black text-rose-600 dark:text-rose-400 text-xs sm:text-sm mt-0.5">{metrics.totalWorkforce.absent}</p>
                </div>
                <div className="bg-sky-500/10 p-1 rounded-md border border-sky-500/20">
                  <p className="text-[9px] text-sky-600 dark:text-sky-400 font-bold uppercase tracking-wider">Out</p>
                  <p className="font-mono font-black text-sky-600 dark:text-sky-400 text-xs sm:text-sm mt-0.5">{metrics.totalWorkforce.checkedOutToday}</p>
                </div>
                <div className="bg-slate-500/10 dark:bg-slate-800/50 p-1 rounded-md border border-slate-500/20">
                  <p className="text-[9px] text-slate-600 dark:text-slate-400 font-bold uppercase tracking-wider">Inactive</p>
                  <p className="font-mono font-black text-slate-600 dark:text-slate-400 text-xs sm:text-sm mt-0.5">{metrics.totalWorkforce.inactive}</p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 2. AREA-WISE / LOCATION-WISE WORKFORCE SECTION */}
        <section className="space-y-2 pt-0.5">
          {/* Area Cards Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {filteredAreaList.map((area, idx) => {
              const isWorking = area.currentlyPresent > 0;
              const isSelected = selectedAreaFilter.toLowerCase() === area.areaName.toLowerCase();

              return (
                <motion.div
                  key={area.areaName}
                  initial={{ opacity: 0, y: 15 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.3, delay: idx * 0.03 }}
                  whileHover={{ scale: 1.015, y: -2 }}
                  onClick={() => {
                    setSelectedAreaFilter(isSelected ? "all" : area.areaName);
                  }}
                  className={`bg-card border rounded-lg p-3 shadow-2xs hover:shadow-md transition-all relative overflow-hidden flex flex-col justify-between cursor-pointer ${
                    isSelected
                      ? "border-primary ring-2 ring-primary/40 bg-primary/5 shadow-md"
                      : "border-border hover:border-primary/40"
                  }`}
                >
                  {isSelected && (
                    <div className="absolute top-0 right-0 bg-primary text-primary-foreground text-[9px] font-bold px-2 py-0.5 rounded-bl-md flex items-center gap-1 shadow-xs z-10">
                      <CheckCircle2 className="w-2.5 h-2.5" /> Selected
                    </div>
                  )}

                  <div>
                    <div className={`flex items-center justify-between gap-2 mb-2 ${isSelected ? "pt-2" : ""}`}>
                      <div className="flex items-center gap-1.5 min-w-0">
                        <div className="w-6 h-6 rounded-md bg-primary/10 text-primary flex items-center justify-center shrink-0">
                          <MapPin className="w-3.5 h-3.5" />
                        </div>
                        <h4 className="text-sm font-bold text-foreground tracking-tight truncate" title={area.areaName}>
                          {area.areaName}
                        </h4>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="font-mono text-[10px] font-bold bg-muted px-1.5 py-0.5 rounded text-muted-foreground">
                          {area.areaCode}
                        </span>
                        {isWorking && (
                          <span className="flex items-center gap-1 text-[10px] font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-1.5 py-0.5 rounded-full">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                            Live
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Main Present Metric */}
                    <div className="bg-muted/40 px-2.5 py-1.5 rounded-md border border-border/60 my-1.5 flex items-baseline justify-between">
                      <div>
                        <span className="text-xl sm:text-2xl font-black font-mono text-emerald-600 dark:text-emerald-400">
                          {area.currentlyPresent}
                        </span>
                        <span className="text-xs font-semibold text-muted-foreground ml-1.5">Present</span>
                      </div>
                      <div className="text-right">
                        <span className="text-xs font-mono font-bold text-foreground">
                          {area.occupancyRate}%
                        </span>
                        <p className="text-[10px] text-muted-foreground">Occupancy</p>
                      </div>
                    </div>

                    <div className="w-full bg-muted rounded-full h-1.5 overflow-hidden mb-2">
                      <div
                        style={{ width: `${Math.min(100, area.occupancyRate)}%` }}
                        className="bg-emerald-500 h-full rounded-full transition-all duration-500"
                      />
                    </div>

                    {/* 7 Status Badges Matching Reports */}
                    <div className="grid grid-cols-12 sm:grid-cols-7 gap-1 py-1 text-center text-xs border-t border-border/60">
                      <div className="col-span-4 sm:col-span-1 bg-primary/5 p-1 sm:p-1.5 rounded border border-primary/20 flex flex-col justify-center items-center">
                        <p className="text-[8.5px] sm:text-[9px] text-primary font-bold uppercase tracking-wider truncate">Total</p>
                        <p className="font-mono font-black text-primary text-xs sm:text-sm mt-0.5">{area.totalMembers}</p>
                      </div>
                      <div className="col-span-4 sm:col-span-1 bg-emerald-500/10 p-1 sm:p-1.5 rounded border border-emerald-500/20 flex flex-col justify-center items-center">
                        <p className="text-[8.5px] sm:text-[9px] text-emerald-600 dark:text-emerald-400 font-bold uppercase tracking-wider truncate">Present</p>
                        <p className="font-mono font-bold text-emerald-600 dark:text-emerald-400 text-xs sm:text-sm mt-0.5">{area.currentlyPresent}</p>
                      </div>
                      <div className="col-span-4 sm:col-span-1 bg-sky-500/10 p-1 sm:p-1.5 rounded border border-sky-500/20 flex flex-col justify-center items-center">
                        <p className="text-[8.5px] sm:text-[9px] text-sky-600 dark:text-sky-400 font-bold uppercase tracking-wider truncate">Out</p>
                        <p className="font-mono font-bold text-sky-600 dark:text-sky-400 text-xs sm:text-sm mt-0.5">{area.checkedOutToday}</p>
                      </div>
                      <div className="col-span-3 sm:col-span-1 bg-purple-500/10 p-1 sm:p-1.5 rounded border border-purple-500/20 flex flex-col justify-center items-center">
                        <p className="text-[8.5px] sm:text-[9px] text-purple-600 dark:text-purple-400 font-bold uppercase tracking-wider truncate">Leave</p>
                        <p className="font-mono font-bold text-purple-600 dark:text-purple-400 text-xs sm:text-sm mt-0.5">{area.onLeave || 0}</p>
                      </div>
                      <div className="col-span-3 sm:col-span-1 bg-amber-500/10 p-1 sm:p-1.5 rounded border border-amber-500/20 flex flex-col justify-center items-center">
                        <p className="text-[8.5px] sm:text-[9px] text-amber-600 dark:text-amber-400 font-bold uppercase tracking-wider truncate">OD</p>
                        <p className="font-mono font-bold text-amber-600 dark:text-amber-400 text-xs sm:text-sm mt-0.5">{area.onOD || 0}</p>
                      </div>
                      <div className="col-span-3 sm:col-span-1 bg-rose-500/10 p-1 sm:p-1.5 rounded border border-rose-500/20 flex flex-col justify-center items-center">
                        <p className="text-[8.5px] sm:text-[9px] text-rose-600 dark:text-rose-400 font-bold uppercase tracking-wider truncate">Absent</p>
                        <p className="font-mono font-bold text-rose-600 dark:text-rose-400 text-xs sm:text-sm mt-0.5">{area.absent}</p>
                      </div>
                      <div className="col-span-3 sm:col-span-1 bg-slate-500/10 dark:bg-slate-800/50 p-1 sm:p-1.5 rounded border border-slate-500/20 flex flex-col justify-center items-center">
                        <p className="text-[8.5px] sm:text-[9px] text-slate-600 dark:text-slate-400 font-bold uppercase tracking-wider truncate">Inactive</p>
                        <p className="font-mono font-bold text-slate-600 dark:text-slate-400 text-xs sm:text-sm mt-0.5">{area.inactive || 0}</p>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 mt-auto pt-2">
                    <Button
                      variant={isSelected ? "default" : "outline"}
                      size="sm"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedAreaFilter(isSelected ? "all" : area.areaName);
                      }}
                      className="flex-1 h-7 text-xs font-semibold gap-1"
                    >
                      <Activity className="w-3.5 h-3.5" /> {isSelected ? "Active Analytics" : "View Analytics"}
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedAreaForModal(area);
                        setPersonnelStatusFilter("All");
                        setPersonnelSearchTerm("");
                      }}
                      className="h-7 px-2 text-xs font-semibold gap-1"
                      title="Inspect Area Personnel"
                    >
                      <Eye className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </motion.div>
              );
            })}
            {filteredAreaList.length === 0 && (
              <div className="col-span-full py-10 text-center bg-card border border-border rounded-xl text-muted-foreground text-xs">
                No active area records match your filter.
              </div>
            )}
          </div>

          {/* Area Analytics Charts Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 pt-1">
            <div className="lg:col-span-2 bg-card rounded-lg border border-border p-3.5 sm:p-4 shadow-2xs">
              <h3 className="text-sm font-bold text-foreground mb-3 flex items-center justify-between">
                <span className="flex items-center gap-2">
                  <Activity className="w-4 h-4 text-primary" />
                  {selectedAreaFilter === "all"
                    ? "Area-wise Presence & Manpower Allocation"
                    : `Category Breakdown for ${selectedAreaFilter} (Assigned vs Live)`}
                </span>
                {selectedAreaFilter !== "all" && (
                  <Badge variant="outline" className="text-xs font-mono bg-primary/10 text-primary border-primary/20">
                    Focused: {selectedAreaFilter}
                  </Badge>
                )}
              </h3>
              <div className="h-[280px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  {selectedAreaFilter === "all" ? (
                    <BarChart
                      data={metrics.area.list.map((a: any) => ({
                        area: a.areaName,
                        assigned: a.totalAssigned,
                        present: a.currentlyPresent,
                        checkedOut: a.checkedOutToday,
                        absent: a.absent
                      }))}
                      margin={{ top: 10, right: 10, left: -15, bottom: 0 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
                      <XAxis dataKey="area" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }} />
                      <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }} />
                      <RechartsTooltip contentStyle={{ borderRadius: '8px', border: '1px solid hsl(var(--border))', backgroundColor: 'hsl(var(--card))' }} />
                      <Legend wrapperStyle={{ fontSize: '12px' }} />
                      <Bar dataKey="assigned" name="Assigned" fill="#64748B" radius={[4, 4, 0, 0]} opacity={0.4} />
                      <Bar dataKey="present" name="Present (Live)" fill="#10B981" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="checkedOut" name="Checked Out" fill="#0EA5E9" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="absent" name="Absent" fill="#EF4444" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  ) : (
                    <BarChart data={selectedAreaCategoryChartData} margin={{ top: 10, right: 10, left: -15, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
                      <XAxis dataKey="category" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }} />
                      <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }} />
                      <RechartsTooltip contentStyle={{ borderRadius: '8px', border: '1px solid hsl(var(--border))', backgroundColor: 'hsl(var(--card))' }} />
                      <Legend wrapperStyle={{ fontSize: '12px' }} />
                      <Bar dataKey="total" name="Allocated" fill="#64748B" radius={[4, 4, 0, 0]} opacity={0.4} />
                      <Bar dataKey="present" name="Present (Live)" fill="#10B981" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="checkedOut" name="Checked Out" fill="#0EA5E9" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="absent" name="Absent" fill="#EF4444" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  )}
                </ResponsiveContainer>
              </div>
            </div>

            <div className="bg-card rounded-lg border border-border p-3.5 sm:p-4 shadow-2xs">
              <h3 className="text-sm font-bold text-foreground mb-3 flex items-center gap-2">
                <MapPin className="w-4 h-4 text-primary" />
                {selectedAreaFilter === "all" ? "Area Live Presence Share" : `${selectedAreaFilter} Workforce Share`}
              </h3>
              <div className="h-[280px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={selectedAreaDonutData}
                      cx="50%"
                      cy="50%"
                      innerRadius={55}
                      outerRadius={80}
                      paddingAngle={4}
                      dataKey="value"
                    >
                      {selectedAreaDonutData.map((_, index) => (
                        <Cell key={`cell-sel-area-${index}`} fill={COLORS[index % COLORS.length]} />
                      ))}
                    </Pie>
                    <RechartsTooltip contentStyle={{ borderRadius: '8px', border: '1px solid hsl(var(--border))', backgroundColor: 'hsl(var(--card))' }} />
                    <Legend verticalAlign="bottom" height={36} wrapperStyle={{ fontSize: '11px' }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </section>

        {/* 3. DATABASE-DRIVEN DEPARTMENT, PAYROLL & ATTENDANCE TRENDS */}
        <section className="space-y-3 pt-1">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
            {/* Department-wise Manpower Bar Chart */}
            <div className="lg:col-span-2 bg-card rounded-lg border border-border p-3.5 sm:p-4 shadow-2xs">
              <h3 className="text-sm font-bold text-foreground mb-3 flex items-center gap-2">
                <Users className="w-4 h-4 text-primary" /> Department-wise Manpower Distribution
              </h3>
              <div className="h-[220px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={deptDist.length > 0 ? deptDist : [{ name: 'No Data', employees: 0 }]} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
                    <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }} />
                    <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }} />
                    <RechartsTooltip cursor={{ fill: 'hsl(var(--muted))' }} contentStyle={{ borderRadius: '8px', border: '1px solid hsl(var(--border))', backgroundColor: 'hsl(var(--card))', color: 'hsl(var(--foreground))' }} />
                    <Bar dataKey="employees" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Total Workforce Category Split */}
            <div className="bg-card rounded-lg border border-border p-3.5 sm:p-4 shadow-2xs">
              <h3 className="text-sm font-bold text-foreground mb-3 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-primary" /> Total Category Split
              </h3>
              <div className="h-[220px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={catDist} cx="50%" cy="50%" innerRadius={50} outerRadius={75} paddingAngle={4} dataKey="value">
                      {catDist.map((_, index) => (
                        <Cell key={`cell-cat-${index}`} fill={COLORS[index % COLORS.length]} />
                      ))}
                    </Pie>
                    <RechartsTooltip contentStyle={{ borderRadius: '8px', border: '1px solid hsl(var(--border))', backgroundColor: 'hsl(var(--card))' }} />
                    <Legend verticalAlign="bottom" height={36} wrapperStyle={{ fontSize: '11px' }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
            {/* 6-Month Payroll Expense Line Chart */}
            <div className="lg:col-span-2 bg-card rounded-lg border border-border p-3.5 sm:p-4 shadow-2xs">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                  <BadgeIndianRupee className="w-4 h-4 text-primary" /> Payroll &amp; Direct Labor Costs (Last 6 Months)
                </h3>
                <Link to="/hr/reports" className="text-xs text-primary font-semibold hover:underline flex items-center gap-1">
                  View Reports <ArrowUpRight className="w-3.5 h-3.5" />
                </Link>
              </div>
              <div className="h-[220px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={PAYROLL_EXPENSES} margin={{ top: 10, right: 10, left: 10, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
                    <XAxis dataKey="month" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }} />
                    <YAxis axisLine={false} tickLine={false} tickFormatter={(v) => `₹${(v / 100000).toFixed(1)}L`} tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }} />
                    <RechartsTooltip formatter={(val: number) => fmtINR(val)} contentStyle={{ borderRadius: '8px', border: '1px solid hsl(var(--border))', backgroundColor: 'hsl(var(--card))' }} />
                    <Line type="monotone" dataKey="expense" stroke="#8884d8" strokeWidth={2.5} dot={{ r: 4 }} activeDot={{ r: 6 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Contractor Working Hours */}
            <div className="bg-card rounded-lg border border-border p-3.5 sm:p-4 shadow-2xs flex flex-col justify-between">
              <div>
                <h3 className="text-sm font-bold text-foreground mb-3 flex items-center gap-2">
                  <Clock className="w-4 h-4 text-primary" /> Contractor Working Hours
                </h3>
                <div className="h-[170px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={CONTRACTOR_HOURS} layout="vertical" margin={{ top: 0, right: 15, left: 20, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="hsl(var(--border))" />
                      <XAxis type="number" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }} />
                      <YAxis dataKey="name" type="category" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: 'hsl(var(--foreground))' }} />
                      <RechartsTooltip cursor={{ fill: 'hsl(var(--muted))' }} contentStyle={{ borderRadius: '8px', border: '1px solid hsl(var(--border))', backgroundColor: 'hsl(var(--card))' }} />
                      <Bar dataKey="hours" fill="#10B981" radius={[0, 4, 4, 0]} barSize={18} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
              <div className="pt-2 border-t border-border flex justify-between items-center text-xs">
                <Link to="/hr/sub-contractors" className="text-primary font-semibold hover:underline flex items-center gap-1">
                  Manage Sub-Contractors <ChevronRight className="w-3.5 h-3.5" />
                </Link>
                <Link to="/hr/attendance" className="text-muted-foreground hover:text-foreground">
                  Attendance Logs
                </Link>
              </div>
            </div>
          </div>
        </section>

      </div>

      {/* Detail Modal for Area Personnel */}
      <Dialog
        open={Boolean(selectedAreaForModal)}
        onOpenChange={(open) => {
          if (!open) {
            setSelectedAreaForModal(null);
            setModalColState(emptyColumnFilterState);
          }
        }}
      >
        <DialogContent className="max-w-5xl max-h-[88vh] flex flex-col p-0 overflow-hidden">
          <DialogHeader className="p-3.5 pb-2.5 border-b border-border bg-muted/20">
            <div className="flex items-center justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <Badge variant="outline" className="font-mono text-xs">
                    {selectedAreaForModal?.areaCode}
                  </Badge>
                  <DialogTitle className="text-lg font-bold text-foreground">
                    {selectedAreaForModal?.areaName}
                  </DialogTitle>
                </div>
                <DialogDescription className="text-xs mt-1">
                  Live Personnel Headcount · {selectedAreaForModal?.currentlyPresent} Currently Present · {selectedAreaForModal?.checkedOutToday} Checked Out · {selectedAreaForModal?.totalAssigned} Total
                </DialogDescription>
              </div>
            </div>

            {/* Filter bar */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-3">
              <div className="flex flex-wrap items-center gap-1 bg-muted p-1 rounded-lg">
                {(["All", "Present", "Checked Out", "On Leave", "On OD", "Absent", "Inactive"] as const).map((st) => (
                  <button
                    key={st}
                    onClick={() => setPersonnelStatusFilter(st)}
                    className={`px-3 py-1 rounded-md text-xs font-semibold transition-all cursor-pointer ${
                      personnelStatusFilter === st
                        ? "bg-card text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <div className="relative w-64">
                  <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                  <Input
                    placeholder="Search personnel or ID..."
                    value={personnelSearchTerm}
                    onChange={(e) => setPersonnelSearchTerm(e.target.value)}
                    className="pl-8 h-8 text-xs bg-card"
                  />
                </div>
                {(Object.keys(modalColState.selected).length > 0 || modalColState.sortKey) && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setModalColState(emptyColumnFilterState)}
                    className="h-8 text-xs px-2 text-muted-foreground hover:text-foreground"
                  >
                    Reset Filters
                  </Button>
                )}
              </div>
            </div>
          </DialogHeader>

          {/* Personnel Table with Sticky Header */}
          <div className="flex-1 overflow-auto p-0 min-h-0">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="sticky top-0 z-20 bg-muted text-muted-foreground font-semibold uppercase tracking-wider border-b border-border shadow-xs">
                <tr>
                  <th className="px-3 py-2.5 whitespace-nowrap bg-muted">
                    <ColumnFilterHeader
                      label="Emp ID"
                      columnKey="empCode"
                      data={modalRawPersonnel}
                      accessor={modalAccessor}
                      state={modalColState}
                      onStateChange={setModalColState}
                    />
                  </th>
                  <th className="px-3 py-2.5 whitespace-nowrap bg-muted">
                    <ColumnFilterHeader
                      label="Name"
                      columnKey="name"
                      data={modalRawPersonnel}
                      accessor={modalAccessor}
                      state={modalColState}
                      onStateChange={setModalColState}
                    />
                  </th>
                  <th className="px-3 py-2.5 whitespace-nowrap bg-muted">
                    <ColumnFilterHeader
                      label="Category"
                      columnKey="category"
                      data={modalRawPersonnel}
                      accessor={modalAccessor}
                      state={modalColState}
                      onStateChange={setModalColState}
                    />
                  </th>
                  <th className="px-3 py-2.5 whitespace-nowrap bg-muted">
                    <ColumnFilterHeader
                      label="Department"
                      columnKey="department"
                      data={modalRawPersonnel}
                      accessor={modalAccessor}
                      state={modalColState}
                      onStateChange={setModalColState}
                    />
                  </th>
                  <th className="px-3 py-2.5 whitespace-nowrap bg-muted">
                    <ColumnFilterHeader
                      label="Check In Time"
                      columnKey="checkInTime"
                      data={modalRawPersonnel}
                      accessor={modalAccessor}
                      state={modalColState}
                      onStateChange={setModalColState}
                    />
                  </th>
                  <th className="px-3 py-2.5 whitespace-nowrap bg-muted">
                    <ColumnFilterHeader
                      label="Check Out Time"
                      columnKey="checkOutTime"
                      data={modalRawPersonnel}
                      accessor={modalAccessor}
                      state={modalColState}
                      onStateChange={setModalColState}
                    />
                  </th>
                  <th className="px-3 py-2.5 whitespace-nowrap bg-muted">
                    <ColumnFilterHeader
                      label="Punch Device"
                      columnKey="terminalAlias"
                      data={modalRawPersonnel}
                      accessor={modalAccessor}
                      state={modalColState}
                      onStateChange={setModalColState}
                    />
                  </th>
                  <th className="px-3 py-2.5 whitespace-nowrap text-center bg-muted">
                    <ColumnFilterHeader
                      label="Status"
                      columnKey="status"
                      data={modalRawPersonnel}
                      accessor={modalAccessor}
                      state={modalColState}
                      onStateChange={setModalColState}
                      className="justify-center"
                    />
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {modalFilteredPersonnel.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="text-center py-10 text-muted-foreground text-xs">
                      No personnel match the filter criteria in {selectedAreaForModal?.areaName}.
                    </td>
                  </tr>
                ) : (
                  modalFilteredPersonnel.map((emp: any) => (
                    <tr key={emp.empCode} className="hover:bg-muted/30 transition-colors">
                      <td className="px-3 py-2.5 font-mono font-bold text-primary whitespace-nowrap">
                        {emp.empCode}
                      </td>
                      <td className="px-3 py-2.5 font-semibold text-foreground whitespace-nowrap">
                        {emp.name}
                      </td>
                      <td className="px-3 py-2.5 text-muted-foreground whitespace-nowrap">
                        <Badge variant="outline" className="text-[10px]">
                          {emp.category}
                        </Badge>
                      </td>
                      <td className="px-3 py-2.5 text-muted-foreground whitespace-nowrap">
                        {emp.department}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                        {emp.checkInTime ? emp.checkInTime.slice(11, 19) : "—"}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-sky-600 dark:text-sky-400 whitespace-nowrap">
                        {emp.checkOutTime ? emp.checkOutTime.slice(11, 19) : "—"}
                      </td>
                      <td className="px-3 py-2.5 text-muted-foreground font-mono text-[11px] whitespace-nowrap">
                        {emp.terminalAlias ? (
                          <Badge variant="secondary" className="text-[10px] font-normal">
                            {emp.terminalAlias}
                          </Badge>
                        ) : "—"}
                      </td>
                      <td className="px-3 py-2.5 text-center whitespace-nowrap">
                        <Badge
                          variant="outline"
                          className={`text-[10px] font-semibold ${
                            emp.status === "Present"
                              ? "bg-emerald-500/10 text-emerald-600 border-emerald-500/30"
                              : emp.status === "Checked Out"
                              ? "bg-sky-500/10 text-sky-600 border-sky-500/30"
                              : emp.status === "On Leave"
                              ? "bg-purple-500/10 text-purple-600 border-purple-500/30"
                              : emp.status === "On OD"
                              ? "bg-amber-500/10 text-amber-600 border-amber-500/30"
                              : emp.status === "Inactive"
                              ? "bg-slate-500/10 text-slate-600 border-slate-500/30"
                              : "bg-rose-500/10 text-rose-600 border-rose-500/30"
                          }`}
                        >
                          {emp.status === "Present" && (
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 mr-1 inline-block animate-pulse"></span>
                          )}
                          {emp.status}
                        </Badge>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="p-3 border-t border-border bg-muted/20 flex justify-between items-center text-xs text-muted-foreground px-5">
            <span>Showing {modalFilteredPersonnel.length} personnel</span>
            <Button size="sm" variant="outline" onClick={() => setSelectedAreaForModal(null)} className="h-7 text-xs">
              Close
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
