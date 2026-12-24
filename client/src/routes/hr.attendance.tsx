import { createFileRoute, Link, Outlet, useMatches, useRouterState } from "@tanstack/react-router";
import React, { useState, useMemo, useRef, useCallback, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { PageHeader } from "@/components/PageHeader";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DateRangePicker } from "@/components/ui/date-range-picker";
import { DateRange } from "react-day-picker";
import { format, subDays, addDays, startOfMonth, endOfMonth } from "date-fns";
import {
  Clock,
  RotateCcw,
  Play,
  AlertTriangle,
  CalendarDays,
  ListFilter,
  Search,
  Download,
  FileSpreadsheet,
  FileText,
  Building2,
  MapPin,
  Filter,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  LogIn,
  LogOut,
  Info,
  Users,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Cpu
} from "lucide-react";
import {
  fetchVendorTransactions,
  fetchVendorEmployees,
  fetchVendorAreas,
  fetchVendorDepartments,
  fetchVendorTerminals
} from "@/lib/attendance-api";
import { useDatabaseEmployees, getDatabaseEmployee, getCanonicalEmpCode } from "@/lib/db-employees";
import { exportRowsToExcel, exportDetailedAttendanceToExcelJS, exportAttendanceToExcel } from "@/lib/excel";
import { exportAttendanceToPdf, exportDetailedAttendanceToPdf } from "@/lib/pdf";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { AttendanceCalendarTab } from "@/components/hr/AttendanceCalendarTab";
import { isDesignatedPunchForEmployee } from "@/lib/attendance-shift-calc";
import {
  ColumnFilterHeader,
  applyColumnFilters,
  emptyColumnFilterState,
  type ColumnFilterState,
} from "@/components/ui/column-filter";

export const Route = createFileRoute("/hr/attendance")({
  head: () => ({ meta: [{ title: "Attendance · HR" }] }),
  component: AttendanceRouteLayout,
});

function AttendanceRouteLayout() {
  const matches = useMatches();
  const currentRouteId = matches[matches.length - 1]?.routeId;
  const isSubRoute = Boolean(currentRouteId && String(currentRouteId) !== "/hr/attendance");

  if (isSubRoute) {
    return <Outlet />;
  }

  return <AttendancePage />;
}

interface AppliedFilterState {
  dateRange: DateRange | undefined;
  startTime: string;
  endTime: string;
  selectedArea: string;
  selectedDept: string;
  selectedRealDept: string;
  selectedTerminal: string;
  startDateTime: string;
  endDateTime: string;
  queryStartDateTime: string;
  queryEndDateTime: string;
  safeStartDate: string;
  safeEndDate: string;
}

export function AttendancePage() {
  // 1. Date Range Picker (Default: Yesterday to Today)
  const today = new Date();
  const yesterday = subDays(today, 1);
  const [dateRange, setDateRange] = useState<DateRange | undefined>({
    from: yesterday,
    to: today,
  });

  // Start Time defaults to 00:00 AM
  const [startTime, setStartTime] = useState<string>("00:00");
  // End Time defaults to 23:59 PM
  const [endTime, setEndTime] = useState<string>("23:59");

  const { searchStr } = useRouterState({
    select: (s) => ({ searchStr: s.location.searchStr || "" }),
  });
  const tabFromQuery = useMemo(() => {
    const sp = new URLSearchParams(searchStr);
    const t = sp.get("tab");
    if (t === "attendance_calendar" || t === "working_calendar" || t === "all_transactions" || t === "worked_more_than_12hrs") return t;
    return "daily_summary";
  }, [searchStr]);

  // Filters: Area/Location, Contractors (Vendor Department), Department (Real/Supabase), Terminal Machine
  const [selectedArea, setSelectedArea] = useState<string>("all");
  const [selectedDept, setSelectedDept] = useState<string>("all");
  const [selectedRealDept, setSelectedRealDept] = useState<string>("all");
  const [selectedTerminal, setSelectedTerminal] = useState<string>("all");

  // Applied parameters (populated only when "Generate" is clicked)
  const [appliedFilters, setAppliedFilters] = useState<AppliedFilterState | null>(null);
  const [hasGenerated, setHasGenerated] = useState<boolean>(tabFromQuery === "attendance_calendar" || tabFromQuery === "working_calendar");

  // Tab State: Default is tabFromQuery or "daily_summary"
  const [activeTab, setActiveTab] = useState<"daily_summary" | "all_transactions" | "worked_more_than_12hrs" | "attendance_calendar" | "working_calendar">(tabFromQuery);

  useEffect(() => {
    if (tabFromQuery) {
      setActiveTab(tabFromQuery);
      if (tabFromQuery === "attendance_calendar" || tabFromQuery === "working_calendar") {
        setHasGenerated(true);
        const t = new Date();
        const curMonthRange = { from: startOfMonth(t), to: endOfMonth(t) };
        setDateRange(curMonthRange);
        const safeStart = format(curMonthRange.from, "yyyy-MM-dd");
        const safeEnd = format(curMonthRange.to, "yyyy-MM-dd");
        setAppliedFilters({
          dateRange: curMonthRange,
          startTime: "00:00",
          endTime: "23:59",
          selectedArea: "all",
          selectedDept: "all",
          selectedRealDept: "all",
          selectedTerminal: "all",
          startDateTime: `${safeStart} 00:00:00`,
          endDateTime: `${safeEnd} 23:59:59`,
          queryStartDateTime: `${format(subDays(curMonthRange.from, 1), "yyyy-MM-dd")} 00:00:00`,
          queryEndDateTime: `${format(addDays(curMonthRange.to, 1), "yyyy-MM-dd")} 23:59:59`,
          safeStartDate: safeStart,
          safeEndDate: safeEnd,
        });
      }
    }
  }, [tabFromQuery]);

  // Local Search & Pagination & Column Sorting & Column Filter State
  const [searchTerm, setSearchTerm] = useState<string>("");
  const [searchTermSecondary, setSearchTermSecondary] = useState<string>("");
  const [colState, setColState] = useState<ColumnFilterState>(emptyColumnFilterState);
  const [sortKey, setSortKey] = useState<string>("department");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("asc");
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [rowsPerPage, setRowsPerPage] = useState<number>(1000000);
  const [calendarCount, setCalendarCount] = useState<number>(0);
  const [expandedAllTxRowIds, setExpandedAllTxRowIds] = useState<Set<string>>(new Set());
  const calendarRowsRef = useRef<any[]>([]);

  const toggleAllTxRowExpand = useCallback((id: string) => {
    setExpandedAllTxRowIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }, []);

  const handleSort = useCallback((key: string) => {
    setSortKey((prevKey) => {
      if (prevKey === key) {
        setSortOrder((prevOrder) => (prevOrder === "asc" ? "desc" : "asc"));
      } else {
        if (key === "check_in" || key === "punch_time" || key === "work_hrs" || key === "total_hrs" || key === "comp_off_hrs") {
          setSortOrder("desc");
        } else {
          setSortOrder("asc");
        }
      }
      return key;
    });
    setCurrentPage(1);
  }, []);

  const renderSortIcon = useCallback((key: string) => {
    if (sortKey !== key) {
      return <ArrowUpDown className="w-3 h-3 opacity-30 group-hover:opacity-70 transition-opacity shrink-0" />;
    }
    return sortOrder === "asc" ? (
      <ArrowUp className="w-3 h-3 text-primary shrink-0" />
    ) : (
      <ArrowDown className="w-3 h-3 text-primary shrink-0" />
    );
  }, [sortKey, sortOrder]);

  const handleCountChange = useCallback((count: number) => {
    setCalendarCount((prev) => (prev !== count ? count : prev));
  }, []);

  // Fetch real departments (formerly designations)
  const { data: realDepts } = useQuery({
    queryKey: ["departments"],
    staleTime: 10 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
    queryFn: async () => {
      const { data } = await supabase.from("departments" as any).select("*");
      return (data || []) as any[];
    },
  });

  const { data: employeeCodes } = useQuery({
    queryKey: ["employee_codes_departments"],
    staleTime: 10 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
    queryFn: async () => {
      const { data } = await supabase.from("employee_code" as any).select("emp_code, department_id");
      return (data || []) as any[];
    },
  });

  // Fetch Areas, Terminals, and Departments for dropdowns
  const { data: areasResp } = useQuery({
    queryKey: ["vendor_areas_api"],
    staleTime: 10 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
    queryFn: async () => fetchVendorAreas(),
  });

  const { data: terminalsResp } = useQuery({
    queryKey: ["vendor_terminals_api"],
    staleTime: 10 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
    queryFn: async () => fetchVendorTerminals(),
  });

  const { data: deptsResp } = useQuery({
    queryKey: ["vendor_departments_api"],
    staleTime: 10 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
    queryFn: async () => fetchVendorDepartments(),
  });

  // Fetch Vendor Employees (for joining names & departments)
  const { data: employeesResp, isLoading: isLoadingEmp } = useQuery({
    queryKey: ["vendor_employees_api"],
    staleTime: 10 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
    queryFn: async () => fetchVendorEmployees(),
  });

  // Fetch unified database employees from the 3 database tables:
  // 1. vme_staff (or hr_employees)
  // 2. blue_collar_employees
  // 3. subcontractor_labour
  const { data: dbEmployeesMap, isLoading: isLoadingDbEmp } = useDatabaseEmployees();

  // Extract unique areas for selection dropdown (from all DB tables, vendor API, and plant zones)
  const availableAreas = useMemo(() => {
    const areasMap = new Map<string, string>();
    if (areasResp?.data) {
      areasResp.data.forEach((a: any) => {
        const val = a.area_name || a.area_alias || a.name || String(a.id || "");
        if (val) areasMap.set(val.toLowerCase(), val);
      });
    }
    if (employeesResp?.data) {
      employeesResp.data.forEach((e: any) => {
        if (e.area) {
          const val = typeof e.area === "object" ? e.area.area_name || e.area.name : String(e.area);
          if (val) areasMap.set(val.toLowerCase(), val);
        }
      });
    }
    if (dbEmployeesMap) {
      dbEmployeesMap.forEach((emp) => {
        if (emp.location && emp.location !== "—") {
          areasMap.set(emp.location.toLowerCase(), emp.location);
        }
      });
    }
    ["Factory", "KPR"].forEach((a) => {
      if (!areasMap.has(a.toLowerCase())) areasMap.set(a.toLowerCase(), a);
    });
    return Array.from(areasMap.values()).sort((a, b) => a.localeCompare(b));
  }, [areasResp?.data, employeesResp?.data, dbEmployeesMap]);

  // Extract unique contractors & departments for selection dropdown (including all 4 database tables)
  const availableDepartments = useMemo(() => {
    const deptsMap = new Map<string, string>();
    if (dbEmployeesMap) {
      dbEmployeesMap.forEach((emp: any) => {
        if (emp.contractor && emp.contractor !== "—") {
          deptsMap.set(emp.contractor.toLowerCase(), emp.contractor);
        }
        if (emp.department && emp.department !== "—") {
          deptsMap.set(emp.department.toLowerCase(), emp.department);
        }
      });
    }
    if (deptsResp?.data) {
      deptsResp.data.forEach((d: any) => {
        const val = d.dept_name || d.name || String(d.id || "");
        if (val) deptsMap.set(val.toLowerCase(), val);
      });
    }
    if (employeesResp?.data) {
      employeesResp.data.forEach((e: any) => {
        let val = "";
        if (e.department && typeof e.department === "object") {
          val = e.department.dept_name || e.department.name || "";
        } else if (e.dept_name) {
          val = e.dept_name;
        } else if (typeof e.department === "string") {
          val = e.department;
        }
        if (val) deptsMap.set(val.toLowerCase(), val);
        if (e.category) {
          const cat = e.category === "staff" ? "Staff" : e.category === "rathinam" ? "Rathinam" : e.category;
          deptsMap.set(cat.toLowerCase(), cat);
        }
      });
    }
    return Array.from(deptsMap.values()).sort((a, b) => a.localeCompare(b));
  }, [dbEmployeesMap, deptsResp?.data, employeesResp?.data]);

  // Fetch Attendance Transactions ONLY when Generate button has been clicked
  const {
    data: transactionsResp,
    isLoading: isLoadingTx,
    error: errorTx,
  } = useQuery({
    queryKey: [
      "vendor_transactions_api",
      appliedFilters?.queryStartDateTime,
      appliedFilters?.queryEndDateTime,
    ],
    staleTime: 5 * 60 * 1000,
    gcTime: 15 * 60 * 1000,
    enabled: hasGenerated && !!appliedFilters,
    queryFn: async () => {
      if (!appliedFilters) return { data: [], count: 0, msg: "", code: 0, next: null, previous: null };
      return fetchVendorTransactions({
        startTime: appliedFilters.queryStartDateTime || appliedFilters.startDateTime,
        endTime: appliedFilters.queryEndDateTime,
        pageSize: 10000,
      });
    },
  });

  // Extract unique terminal aliases / machines for selection dropdown
  const availableTerminals = useMemo(() => {
    const termMap = new Map<string, string>();
    if (terminalsResp?.data) {
      terminalsResp.data.forEach((t: any) => {
        const val = (t.alias || t.terminal_name || t.sn || "").trim();
        if (val) termMap.set(val.toLowerCase(), val);
      });
    }
    if (transactionsResp?.data) {
      transactionsResp.data.forEach((tx: any) => {
        const val = (tx.terminal_alias || tx.terminal_sn || "").trim();
        if (val && val !== "—") termMap.set(val.toLowerCase(), val);
      });
    }
    ["Face Attendance", "Regularization Approved"].forEach((t) => {
      termMap.set(t.toLowerCase(), t);
    });
    return Array.from(termMap.values()).sort((a, b) => a.localeCompare(b));
  }, [terminalsResp?.data, transactionsResp?.data]);

  // Fetch active Comp Off leave requests to check used dates across all employees
  const { data: allCompOffRequests = [] } = useQuery({
    queryKey: ["hr_comp_off_requests_all"],
    staleTime: 5 * 60 * 1000,
    gcTime: 15 * 60 * 1000,
    queryFn: async () => {
      const { data } = await (supabase as any)
        .from("hr_leave_requests")
        .select("employee_id, days, reason, start_date, end_date, hr_leave_types!inner(code)")
        .eq("hr_leave_types.code", "CO")
        .neq("status", "rejected");
      return data || [];
    }
  });

  // Handle clicking "Generate"
  const handleGenerate = () => {
    const safeStart = dateRange?.from ? format(dateRange.from, "yyyy-MM-dd") : format(new Date(), "yyyy-MM-dd");
    const safeEnd = dateRange?.to ? format(dateRange.to, "yyyy-MM-dd") : safeStart;

    const startDT = `${safeStart} ${startTime}:00`;
    const endDT = `${safeEnd} ${endTime}:59`;

    let prevDayStr = safeStart;
    let nextDayStr = safeEnd;
    try {
      prevDayStr = format(subDays(new Date(safeStart), 1), "yyyy-MM-dd");
    } catch (e) {
      prevDayStr = safeStart;
    }
    try {
      nextDayStr = format(addDays(new Date(safeEnd), 1), "yyyy-MM-dd");
    } catch (e) {
      nextDayStr = safeEnd;
    }
    const qStartDT = `${prevDayStr} 00:00:00`;
    const qEndDT = `${nextDayStr} 23:59:59`;

    const newApplied: AppliedFilterState = {
      dateRange,
      startTime,
      endTime,
      selectedArea,
      selectedDept,
      selectedRealDept,
      selectedTerminal,
      startDateTime: startDT,
      endDateTime: endDT,
      queryStartDateTime: qStartDT,
      queryEndDateTime: qEndDT,
      safeStartDate: safeStart,
      safeEndDate: safeEnd,
    };

    setAppliedFilters(newApplied);
    setHasGenerated(true);
    setCurrentPage(1);
  };

  const [isExportingDetailed, setIsExportingDetailed] = useState(false);

  // Helper to compile full attendance records for all Rathinam and Staff employees across the selected date range
  const prepareDetailedAttendanceData = async () => {
    const detailedEmps = new Map<string, any>();
    const term = (searchTerm || "").trim().toLowerCase();

    // 1. Collect all employees from the database tables & vendor API
    const allCodes = new Set<string>();
    if (dbEmployeesMap) {
      dbEmployeesMap.forEach((_emp: any, code: string) => {
        const canonical = getCanonicalEmpCode(code, dbEmployeesMap);
        if (canonical) allCodes.add(canonical);
      });
    }
    empMap.forEach((_emp: any, code: string) => {
      const canonical = getCanonicalEmpCode(code, dbEmployeesMap);
      if (canonical) allCodes.add(canonical);
    });

    const targetArea = String(appliedFilters?.selectedArea || selectedArea || "all").toLowerCase();
    const targetContractor = String(appliedFilters?.selectedDept || selectedDept || "all").toLowerCase();
    const targetRealDept = appliedFilters?.selectedRealDept || selectedRealDept || "all";

    allCodes.forEach((empCode) => {
      const dbEmp = getDatabaseEmployee(dbEmployeesMap, empCode);
      const e = empMap.get(empCode.toUpperCase()) || {};

      const empNameStr = dbEmp?.name || `${e.first_name || ""} ${e.last_name || ""}`.trim() || e.name || empCode;
      const contractorStr = dbEmp?.contractor || (e.category === "staff" ? "Staff" : e.category || "—");
      const deptStr = dbEmp?.department || (typeof e.department === "object" ? e.department?.dept_name || e.department?.name : e.department || e.dept_name || "—");

      // Staff vs Rathinam categorization
      const isStaff = Boolean(
        dbEmp?.isStaff ||
        dbEmp?.contractor === "Staff" ||
        dbEmp?.sourceTable === "vme_staff" ||
        dbEmp?.sourceTable === "vme_management" ||
        e.category === "staff" ||
        deptStr.toLowerCase().includes("staff") ||
        contractorStr.toLowerCase().includes("staff") ||
        (empCode.startsWith("00") && empCode.length >= 4) ||
        (empCode.startsWith("10") && empCode.length >= 4)
      );

      const isRathinam = Boolean(
        e.category === "rathinam" ||
        contractorStr.toLowerCase().includes("rathinam") ||
        deptStr.toLowerCase().includes("rathinam") ||
        dbEmp?.sourceTable === "blue_collar_employees" ||
        (empCode.startsWith("20") && empCode.length >= 4)
      );

      // Return all Rathinam and Staff employees (or match contractor if specific contractor filter applied)
      const matchesCategory = targetContractor !== "all" ? true : (isStaff || isRathinam);
      if (!matchesCategory) return;

      let empArea = "";
      if (e.area) {
        empArea = typeof e.area === "object" ? String(e.area.area_name || e.area.name || "") : String(e.area || "");
      }
      empArea = empArea.toLowerCase();

      let matchesArea = true;
      if (targetArea !== "all") {
        matchesArea = empArea.includes(targetArea) || (targetArea.includes("factory") && empArea.includes("security"));
      }

      let matchesContractor = true;
      if (targetContractor !== "all") {
        matchesContractor = deptStr.toLowerCase().includes(targetContractor) || contractorStr.toLowerCase().includes(targetContractor);
      }

      let matchesRealDept = true;
      if (targetRealDept !== "all") {
        const empCodeMapping = employeeCodes?.find((c: any) => String(c.emp_code).toLowerCase() === empCode.toLowerCase());
        const empDeptId = empCodeMapping?.department_id;
        matchesRealDept = String(empDeptId) === targetRealDept;
      }

      const matchSearchText = (t: string) => {
        return (
          empNameStr.toLowerCase().includes(t) ||
          empCode.toLowerCase().includes(t) ||
          contractorStr.toLowerCase().includes(t) ||
          deptStr.toLowerCase().includes(t) ||
          empArea.includes(t)
        );
      };

      let matchesSearch = true;
      if (term && !matchSearchText(term)) matchesSearch = false;

      if (matchesArea && matchesContractor && matchesRealDept && matchesSearch) {
        detailedEmps.set(empCode, {
          empCode: empCode,
          name: empNameStr,
          contractor: contractorStr,
          department: deptStr,
          isStaff,
          isRathinam,
          attendance: {},
        });
      }
    });

    const start = appliedFilters?.dateRange?.from || dateRange?.from || new Date();
    const end = appliedFilters?.dateRange?.to || dateRange?.to || start;
    const safeStart = format(start, "yyyy-MM-dd");
    const safeEnd = format(end, "yyyy-MM-dd");

    // Fetch transactions for the selected date range
    let rawTxs: any[] = [];
    try {
      const resp = await fetchVendorTransactions({
        startTime: `${safeStart} 00:00:00`,
        endTime: `${safeEnd} 23:59:59`,
        pageSize: 10000,
      });
      rawTxs = resp?.data || [];
    } catch (e) {
      rawTxs = transactionsResp?.data || [];
    }

    if (rawTxs && rawTxs.length > 0) {
      rawTxs.forEach((tx: any) => {
        const empCode = getCanonicalEmpCode(tx.emp_code, dbEmployeesMap);
        if (tx.punch_time) {
          if (detailedEmps.has(empCode)) {
            const punchDate = tx.punch_time.split(" ")[0]; // "yyyy-MM-dd"
            const pState = String(tx.punch_state ?? "");
            const empAtt = detailedEmps.get(empCode).attendance;

            if (!empAtt[punchDate]) {
              empAtt[punchDate] = { hasCheckIn: false, hasCheckOut: false };
            }

            if (pState === "0") {
              empAtt[punchDate].hasCheckIn = true;
            } else if (pState === "1") {
              empAtt[punchDate].hasCheckOut = true;
            } else {
              if (!empAtt[punchDate].hasCheckIn) {
                empAtt[punchDate].hasCheckIn = true;
              } else {
                empAtt[punchDate].hasCheckOut = true;
              }
            }
          }
        }
      });
    }

    const processed = Array.from(detailedEmps.values()).map((emp) => {
      const newAtt: any = {};
      for (const date in emp.attendance) {
        const att = emp.attendance[date];
        if (att.hasCheckIn && att.hasCheckOut) {
          newAtt[date] = "present";
        } else if (att.hasCheckIn || att.hasCheckOut) {
          newAtt[date] = "partial";
        } else {
          newAtt[date] = "missing";
        }
      }
      return { ...emp, attendance: newAtt };
    });

    return { processed, start, end };
  };

  const handleExportDetailedPdf = async () => {
    setIsExportingDetailed(true);
    try {
      let dataToExport = calendarRowsRef.current;
      let start = appliedFilters?.dateRange?.from || dateRange?.from || new Date();
      let end = appliedFilters?.dateRange?.to || dateRange?.to || start;

      if ((activeTab !== "attendance_calendar" && activeTab !== "working_calendar") || !dataToExport || dataToExport.length === 0) {
        const prep = await prepareDetailedAttendanceData();
        dataToExport = prep.processed;
        start = prep.start;
        end = prep.end;
      }

      if (!dataToExport || dataToExport.length === 0) {
        toast.warning("No attendance records found matching the filters.");
        setIsExportingDetailed(false);
        return;
      }

      const prefix = activeTab === "working_calendar" ? "Working_Calendar" : "Attendance_Calendar";
      await exportDetailedAttendanceToPdf(
        dataToExport,
        { from: start, to: end },
        `${prefix}_${format(start, "yyyy-MM-dd")}_to_${format(end, "yyyy-MM-dd")}.pdf`,
        {
          viewMode: activeTab === "working_calendar" ? "working_hours" : "attendance"
        }
      );
      toast.success(`${activeTab === "working_calendar" ? "Working" : "Attendance"} calendar PDF export completed!`);
    } catch (err: any) {
      toast.error("Export failed: " + err.message);
    } finally {
      setIsExportingDetailed(false);
    }
  };

  const handleExportDetailed = async () => {
    setIsExportingDetailed(true);
    try {
      let dataToExport = calendarRowsRef.current;
      let start = appliedFilters?.dateRange?.from || dateRange?.from || new Date();
      let end = appliedFilters?.dateRange?.to || dateRange?.to || start;

      if ((activeTab !== "attendance_calendar" && activeTab !== "working_calendar") || !dataToExport || dataToExport.length === 0) {
        const prep = await prepareDetailedAttendanceData();
        dataToExport = prep.processed;
        start = prep.start;
        end = prep.end;
      }

      if (!dataToExport || dataToExport.length === 0) {
        toast.warning("No attendance records found matching the filters.");
        setIsExportingDetailed(false);
        return;
      }

      const prefix = activeTab === "working_calendar" ? "Working_Calendar" : "Attendance_Calendar";
      await exportDetailedAttendanceToExcelJS(
        dataToExport,
        { from: start, to: end },
        `${prefix}_${format(start, "yyyy-MM-dd")}_to_${format(end, "yyyy-MM-dd")}.xlsx`,
        {
          viewMode: activeTab === "working_calendar" ? "working_hours" : "attendance"
        }
      );
      toast.success(`${activeTab === "working_calendar" ? "Working" : "Attendance"} calendar Excel export completed!`);
    } catch (err: any) {
      toast.error("Export failed: " + err.message);
    } finally {
      setIsExportingDetailed(false);
    }
  };

  // Reset filter inputs to defaults
  const handleResetDefaults = () => {
    setDateRange({ from: subDays(new Date(), 1), to: new Date() });
    setStartTime("00:00");
    setEndTime("23:59");
    setSelectedArea("all");
    setSelectedDept("all");
    setSelectedRealDept("all");
    setSelectedTerminal("all");
    setColState(emptyColumnFilterState);
  };

  // Employee Map for joining employee details
  const empMap = useMemo(() => {
    const map = new Map<string, any>();
    if (employeesResp?.data) {
      employeesResp.data.forEach((emp: any) => {
        if (emp.emp_code) {
          const raw = String(emp.emp_code).trim().toUpperCase();
          const canonical = getCanonicalEmpCode(raw, dbEmployeesMap);
          map.set(raw, emp);
          map.set(canonical, emp);
          if (!isNaN(Number(raw))) {
            map.set(String(parseInt(raw, 10)), emp);
            map.set(String(parseInt(raw, 10)).padStart(5, "0"), emp);
          }
        }
      });
    }
    return map;
  }, [employeesResp?.data, dbEmployeesMap]);

  // Filter raw transactions by time boundaries and Area/Department selections
  const filteredRawTransactions = useMemo(() => {
    if (!transactionsResp?.data || !appliedFilters) return [];

    return transactionsResp.data.filter((tx: any) => {
      if (!tx.punch_time) return false;

      // 1. Time boundary check
      const punchTimeStr = String(tx.punch_time || "").replace("T", " ");
      const qStart = appliedFilters.queryStartDateTime || appliedFilters.startDateTime;
      if (punchTimeStr < qStart || punchTimeStr > appliedFilters.queryEndDateTime) {
        return false;
      }

      const empCode = getCanonicalEmpCode(tx.emp_code, dbEmployeesMap);
      const dbEmp = getDatabaseEmployee(dbEmployeesMap, empCode);
      const emp = empMap.get(empCode) || {};

      // 2. Area Filter (with Security / Factory Terminal Alias bridging)
      const targetArea = String(appliedFilters.selectedArea || "all").toLowerCase();
      if (targetArea !== "all") {
        const txArea = String(tx.area_alias || tx.area_name || tx.terminal_alias || "").toLowerCase();
        let empArea = "";
        if (emp.area) {
          empArea = typeof emp.area === "object" ? String(emp.area.area_name || emp.area.name || "") : String(emp.area || "");
        }
        empArea = empArea.toLowerCase();
        const dbArea = String(dbEmp?.location || "").toLowerCase();

        let matchesArea = txArea.includes(targetArea) || empArea.includes(targetArea) || dbArea.includes(targetArea);
        if (!matchesArea) {
          if (targetArea.includes("security") || targetArea.includes("factory")) {
            if (targetArea.includes("security")) {
              matchesArea = txArea.includes("factory") || empArea.includes("factory") || dbArea.includes("factory");
            } else if (targetArea.includes("factory")) {
              matchesArea = txArea.includes("security") || empArea.includes("security") || dbArea.includes("security");
            }
          }
        }
        if (!matchesArea) return false;
      }

      // 3. Real Department Filter (from departments table)
      const targetRealDept = appliedFilters.selectedRealDept || "all";
      if (targetRealDept !== "all") {
        const empCodeMapping = employeeCodes?.find((c: any) => String(c.emp_code).toLowerCase() === empCode.toLowerCase());
        const empDeptId = empCodeMapping?.department_id;
        if (String(empDeptId) !== targetRealDept) {
          return false;
        }
      }

      // 4. Contractors Filter (from availableDepartments / contractor master)
      const targetDept = String(appliedFilters.selectedDept || "all").toLowerCase();
      if (targetDept !== "all") {
        let deptName = dbEmp?.department;
        if (!deptName || deptName === "—") {
          if (emp.department) {
            deptName = typeof emp.department === "object" ? String(emp.department.dept_name || emp.department.name || "") : String(emp.department || "");
          } else if (emp.dept_name) {
            deptName = String(emp.dept_name);
          } else if (tx.dept_name) {
            deptName = String(tx.dept_name);
          }
        }
        deptName = deptName || "—";
        const contractorName = dbEmp?.contractor || (emp.category === "staff" ? "Staff" : emp.category || "");

        const matchesDept = deptName.toLowerCase().includes(targetDept) ||
          contractorName.toLowerCase().includes(targetDept) ||
          (targetDept.includes("staff") && (contractorName.toLowerCase().includes("staff") || dbEmp?.sourceTable === "vme_staff")) ||
          (targetDept.includes("rathinam") && (contractorName.toLowerCase().includes("rathinam") || dbEmp?.sourceTable === "blue_collar_employees"));
        if (!matchesDept) return false;
      }

      return true;
    });
  }, [transactionsResp?.data, appliedFilters, dbEmployeesMap, empMap, employeeCodes]);

  // =========================================================================
  // Process Daily Summary Tab Data (Shift-based calculation)
  // Takes check-in and check-out from biometric transactions API
  // and matches Emp ID, Name, Contractor, and Department from the 3 database tables:
  // 1. vme_staff / hr_employees
  // 2. blue_collar_employees
  // 3. subcontractor_labour
  // =========================================================================
  const dailySummaryRows = useMemo(() => {
    if (!filteredRawTransactions.length || !appliedFilters) return [];

    const usedCompOffMap = new Map<string, number>();
    const appliedCompOffMap = new Map<string, number>();

    allCompOffRequests.forEach((req: any) => {
      const rawEmpId = String(req.employee_id || "").trim();
      const canonical = getCanonicalEmpCode(rawEmpId, dbEmployeesMap);
      const numCode = !isNaN(Number(rawEmpId)) ? String(parseInt(rawEmpId, 10)) : rawEmpId;
      const paddedCode = rawEmpId.length < 5 && !isNaN(Number(rawEmpId)) ? rawEmpId.padStart(5, "0") : rawEmpId;
      const codes = [rawEmpId, canonical, numCode, paddedCode].filter(Boolean);

      const match = req.reason?.match(/\[(?:Earned|Comp Off Date):\s*(\d{4}\s*[-/]\s*\d{1,2}\s*[-/]\s*\d{1,2})/i);
      if (match && match[1]) {
        const parts = match[1].split(/[-/]/).map((s: string) => s.trim());
        const earnedDateStr = parts.length === 3 ? `${parts[0]}-${parts[1].padStart(2, "0")}-${parts[2].padStart(2, "0")}` : match[1].replace(/\s+/g, "");
        codes.forEach((c) => {
          usedCompOffMap.set(`${c}-${earnedDateStr}`, req.days || 1.0);
        });
      }

      if (req.start_date && req.end_date) {
        const s = req.start_date.split("T")[0];
        const e = req.end_date.split("T")[0];
        const startD = new Date(s);
        const endD = new Date(e);
        for (let d = new Date(startD); d <= endD; d.setDate(d.getDate() + 1)) {
          const curStr = format(d, "yyyy-MM-dd");
          codes.forEach((c) => {
            appliedCompOffMap.set(`${c}-${curStr}`, req.days || 1.0);
          });
        }
      }
    });

    // Group transactions by emp_code
    const groupedByEmp = new Map<string, any[]>();

    filteredRawTransactions.forEach((tx: any) => {
      const empCode = getCanonicalEmpCode(tx.emp_code, dbEmployeesMap);
      if (!empCode || !tx.punch_time) return;

      const dateObj = new Date(tx.punch_time);
      if (isNaN(dateObj.getTime())) return;

      if (!groupedByEmp.has(empCode)) {
        groupedByEmp.set(empCode, []);
      }

      const dbEmp = getDatabaseEmployee(dbEmployeesMap, empCode);
      const designated = isDesignatedPunchForEmployee(tx, dbEmp);
      if (!designated.isEligible) {
        return; // Exclude non-designated device punch from Daily Summary shift and comp-off calculation
      }

      groupedByEmp.get(empCode)!.push({
        time: dateObj,
        state: designated.state,
        rawState: String(tx.punch_state ?? ""),
        terminal: tx.terminal_alias || tx.terminal_sn || "",
        area: tx.area_alias || tx.area_name || "",
      });
    });

    const rows: any[] = [];
    const SHIFT_GAP_MS = 0; // instantly start new shift after checkout
    const SHIFT_MAX_DURATION_MS = 20 * 60 * 60 * 1000; // 20 hours cutoff

    Array.from(groupedByEmp.entries()).forEach(([empCode, punches]) => {
      // Sort punches chronologically
      punches.sort((a: any, b: any) => a.time.getTime() - b.time.getTime());

      type ShiftPunch = { time: Date; terminal: string; area: string };
      type ShiftType = { checkIns: ShiftPunch[]; checkOuts: ShiftPunch[]; terminals: Set<string>; areas: Set<string> };
      let currentShift: ShiftType | null = null;
      const shifts: ShiftType[] = [];

      for (const p of punches) {
        if (!currentShift) {
          currentShift = { checkIns: [], checkOuts: [], terminals: new Set(), areas: new Set() };
        }

        // 20-Hour Cutoff Logic:
        // If this punch happens more than 20 hours after the FIRST check-in of the current shift,
        // it belongs to a new shift. We sever the tie here to prevent shifts bleeding across days.
        if (currentShift.checkIns.length > 0) {
          const firstIn = currentShift.checkIns[0].time;
          if (p.time.getTime() - firstIn.getTime() > SHIFT_MAX_DURATION_MS) {
            shifts.push(currentShift);
            currentShift = { checkIns: [], checkOuts: [], terminals: new Set(), areas: new Set() };
          }
        }

        const isCheckOut = p.state === "1";
        const isCheckIn = p.state === "0" || !isCheckOut;
        const punchItem: ShiftPunch = { time: p.time, terminal: p.terminal || "", area: p.area || "" };
        if (p.terminal) currentShift.terminals.add(p.terminal);
        if (p.area) currentShift.areas.add(p.area);

        if (isCheckIn) {
          // If we already have checkOuts in the current shift, this new In punch begins a new shift
          if (currentShift.checkOuts.length > 0) {
            const lastOut = currentShift.checkOuts[currentShift.checkOuts.length - 1].time;
            if (p.time.getTime() - lastOut.getTime() > SHIFT_GAP_MS) {
              shifts.push(currentShift);
              currentShift = { checkIns: [], checkOuts: [], terminals: new Set(), areas: new Set() };
              if (p.terminal) currentShift.terminals.add(p.terminal);
              if (p.area) currentShift.areas.add(p.area);
            }
          }
          currentShift.checkIns.push(punchItem);
        } else {
          currentShift.checkOuts.push(punchItem);
        }
      }
      if (currentShift && (currentShift.checkIns.length > 0 || currentShift.checkOuts.length > 0)) {
        shifts.push(currentShift);
      }

      // Resolve employee metadata from the 3 database tables
      const cleanCode = String(empCode).trim();
      const dbEmp = getDatabaseEmployee(dbEmployeesMap, empCode);
      const emp = empMap.get(empCode.toUpperCase()) || {};
      const firstName = emp.first_name || "";
      const lastName = emp.last_name || "";
      const vendorName = `${firstName} ${lastName}`.trim() || emp.first_name || emp.name || emp.full_name || emp.nickname || "";
      const empName = (dbEmp?.name && dbEmp.name !== cleanCode && isNaN(Number(dbEmp.name)))
        ? dbEmp.name
        : (vendorName && vendorName !== cleanCode && isNaN(Number(vendorName)))
          ? vendorName
          : (dbEmp?.name || vendorName || empCode || "—");

      let deptName = dbEmp?.department;
      if (!deptName || deptName === "—") {
        if (typeof emp.department === "object" && emp.department !== null) {
          deptName = emp.department.dept_name || emp.department.name || "";
        } else if (emp.department) {
          deptName = String(emp.department);
        } else if (emp.dept_name) {
          deptName = emp.dept_name;
        }
      }
      deptName = deptName || "—";

      let designation = dbEmp?.designation;
      if (!designation || designation === "—") {
        if (typeof emp.position === "object" && emp.position !== null) {
          designation = emp.position?.position_name || emp.position?.name || "";
        } else if (emp.position) {
          designation = String(emp.position);
        } else if (emp.designation) {
          designation = String(emp.designation);
        } else if (emp.position_name) {
          designation = String(emp.position_name);
        }
      }
      designation = designation || "—";

      const contractorName = dbEmp?.contractor || (emp.category === "staff" ? "Staff" : emp.category || "—");

      const dailyShifts = new Map<string, {
        firstCheckIn: Date | null;
        lastCheckOut: Date | null;
        firstCheckInTerminal: string;
        lastCheckOutTerminal: string;
        terminals: Set<string>;
        areas: Set<string>;
        totalMs: number;
      }>();

      shifts.forEach((shift) => {
        const checkInsByDate = new Map<string, ShiftPunch[]>();
        shift.checkIns.forEach(ci => {
          const dStr = format(ci.time, "yyyy-MM-dd");
          if (!checkInsByDate.has(dStr)) checkInsByDate.set(dStr, []);
          checkInsByDate.get(dStr)!.push(ci);
        });

        const checkOutsByDate = new Map<string, ShiftPunch[]>();
        shift.checkOuts.forEach(co => {
          const dStr = format(co.time, "yyyy-MM-dd");
          if (!checkOutsByDate.has(dStr)) checkOutsByDate.set(dStr, []);
          checkOutsByDate.get(dStr)!.push(co);
        });

        const inDateKeys = Array.from(checkInsByDate.keys()).sort();
        const outDateKeys = Array.from(checkOutsByDate.keys()).sort();

        const updateDailyShift = (
          dStr: string,
          firstCheckInPunch: ShiftPunch | null,
          lastCheckOutPunch: ShiftPunch | null
        ) => {
          if (dStr < appliedFilters.safeStartDate || dStr > appliedFilters.safeEndDate) return;

          const firstCheckIn = firstCheckInPunch?.time || null;
          const lastCheckOut = lastCheckOutPunch?.time || null;

          let shiftMs = 0;
          if (firstCheckIn && lastCheckOut && lastCheckOut > firstCheckIn) {
            shiftMs = lastCheckOut.getTime() - firstCheckIn.getTime();
          }

          if (!dailyShifts.has(dStr)) {
            dailyShifts.set(dStr, {
              firstCheckIn,
              lastCheckOut,
              firstCheckInTerminal: firstCheckInPunch?.terminal || "",
              lastCheckOutTerminal: lastCheckOutPunch?.terminal || "",
              terminals: new Set(shift.terminals),
              areas: new Set(shift.areas),
              totalMs: shiftMs,
            });
          } else {
            const existing = dailyShifts.get(dStr)!;
            if (firstCheckIn && (!existing.firstCheckIn || firstCheckIn < existing.firstCheckIn)) {
              existing.firstCheckIn = firstCheckIn;
              existing.firstCheckInTerminal = firstCheckInPunch?.terminal || "";
            }
            if (lastCheckOut && (!existing.lastCheckOut || lastCheckOut > existing.lastCheckOut)) {
              existing.lastCheckOut = lastCheckOut;
              existing.lastCheckOutTerminal = lastCheckOutPunch?.terminal || "";
            }
            shift.terminals.forEach(t => existing.terminals.add(t));
            shift.areas.forEach(a => existing.areas.add(a));
            existing.totalMs += shiftMs;
          }
        };

        // 1. Process all Check-In date groups
        inDateKeys.forEach((dStr, idx) => {
          const isLastInGroup = idx === inDateKeys.length - 1;
          const checkInsForDate = checkInsByDate.get(dStr)!;
          const firstCheckIn = checkInsForDate[0];

          let lastCheckOut: ShiftPunch | null = null;
          if (isLastInGroup && outDateKeys.length > 0) {
            // Pair with Check-Out ONLY IF within 20-hour window
            const firstOutDateStr = outDateKeys[0];
            const checkOutsForFirstOutDate = checkOutsByDate.get(firstOutDateStr)!;
            const candidateOut = checkOutsForFirstOutDate[checkOutsForFirstOutDate.length - 1];

            if (candidateOut && candidateOut.time > firstCheckIn.time && (candidateOut.time.getTime() - firstCheckIn.time.getTime() <= SHIFT_MAX_DURATION_MS)) {
              lastCheckOut = candidateOut;
            }
          }

          updateDailyShift(dStr, firstCheckIn, lastCheckOut);
        });

        // 2. Process all Check-Out date groups
        outDateKeys.forEach((dStr, idx) => {
          const checkOutsForDate = checkOutsByDate.get(dStr)!;
          const lastCheckOut = checkOutsForDate[checkOutsForDate.length - 1];

          // Check if this outDate was paired with a Check-In within 20 hours
          let isPairedWithIn = false;
          if (inDateKeys.length > 0) {
            const lastInDateStr = inDateKeys[inDateKeys.length - 1];
            const checkInsForLastInDate = checkInsByDate.get(lastInDateStr)!;
            const firstCheckIn = checkInsForLastInDate[0];
            if (idx === 0 && lastCheckOut && firstCheckIn && lastCheckOut.time > firstCheckIn.time && (lastCheckOut.time.getTime() - firstCheckIn.time.getTime() <= SHIFT_MAX_DURATION_MS)) {
              isPairedWithIn = true;
            }
          }

          if (!isPairedWithIn) {
            updateDailyShift(dStr, null, lastCheckOut);
          }
        });
      });

      Array.from(dailyShifts.entries()).forEach(([checkInDateStr, summary]) => {
        // Filter by Terminal Alias Machine if selected
        if (appliedFilters.selectedTerminal && appliedFilters.selectedTerminal !== "all") {
          const targetTerm = appliedFilters.selectedTerminal.toLowerCase();
          const matchesTerm = Array.from(summary.terminals).some(
            (t) => t.toLowerCase() === targetTerm || t.toLowerCase().includes(targetTerm)
          );
          if (!matchesTerm) return;
        }

        const { firstCheckIn, lastCheckOut, totalMs } = summary;

        const effectiveWorkMs = (totalMs > 0 && totalMs <= SHIFT_MAX_DURATION_MS)
          ? totalMs
          : (firstCheckIn && lastCheckOut && lastCheckOut > firstCheckIn && (lastCheckOut.getTime() - firstCheckIn.getTime() <= SHIFT_MAX_DURATION_MS))
          ? (lastCheckOut.getTime() - firstCheckIn.getTime())
          : 0;

        let workTime = "—";
        if (effectiveWorkMs > 0 && effectiveWorkMs <= SHIFT_MAX_DURATION_MS) {
          const hrs = Math.floor(effectiveWorkMs / (1000 * 60 * 60));
          const mins = Math.floor((effectiveWorkMs % (1000 * 60 * 60)) / (1000 * 60));
          workTime = `${hrs.toString().padStart(2, "0")}:${mins.toString().padStart(2, "0")}`;
        }

        let totalTime = "—";
        let compOffTime = "—";
        let compOffMs = 0;
        const NINE_HOURS_MS = 9 * 60 * 60 * 1000;
        const FOUR_HOURS_MS = 4 * 60 * 60 * 1000;
        const dateObj = new Date(checkInDateStr + "T12:00:00");
        const isSunday = dateObj.getDay() === 0;

        if (firstCheckIn && lastCheckOut && lastCheckOut > firstCheckIn) {
          const grossMs = lastCheckOut.getTime() - firstCheckIn.getTime();
          if (grossMs <= SHIFT_MAX_DURATION_MS) {
            const gHrs = Math.floor(grossMs / (1000 * 60 * 60));
            const gMins = Math.floor((grossMs % (1000 * 60 * 60)) / (1000 * 60));
            totalTime = `${gHrs.toString().padStart(2, "0")}:${gMins.toString().padStart(2, "0")}`;

            // Sunday rule: all Sunday hours count as Comp Off. Normal days: gross > 9h
            if (isSunday) {
              compOffMs = grossMs;
            } else if (grossMs > NINE_HOURS_MS) {
              compOffMs = grossMs - NINE_HOURS_MS;
            }

            if (compOffMs >= FOUR_HOURS_MS) {
              const cHrs = Math.floor(compOffMs / (1000 * 60 * 60));
              const cMins = Math.floor((compOffMs % (1000 * 60 * 60)) / (1000 * 60));
              compOffTime = `${cHrs.toString().padStart(2, "0")}:${cMins.toString().padStart(2, "0")}`;
            }
          }
        }

        const isUsed = usedCompOffMap.has(`${cleanCode}-${checkInDateStr}`) || usedCompOffMap.has(`${empCode}-${checkInDateStr}`);
        const usedDays = usedCompOffMap.get(`${cleanCode}-${checkInDateStr}`) || usedCompOffMap.get(`${empCode}-${checkInDateStr}`);
        const isApplied = appliedCompOffMap.has(`${cleanCode}-${checkInDateStr}`) || appliedCompOffMap.has(`${empCode}-${checkInDateStr}`);
        const appliedDays = appliedCompOffMap.get(`${cleanCode}-${checkInDateStr}`) || appliedCompOffMap.get(`${empCode}-${checkInDateStr}`);

        const formatFull = (d: Date | null) => (d ? format(d, "dd/MM/yyyy hh:mm a") : "—");

        rows.push({
          id: `${empCode}-${checkInDateStr}`,
          employee_id: empCode,
          employee_name: empName,
          contractor: contractorName,
          department: deptName,
          designation: designation,
          check_in: formatFull(firstCheckIn),
          check_out: formatFull(lastCheckOut),
          check_in_terminal: summary.firstCheckInTerminal || "—",
          check_out_terminal: summary.lastCheckOutTerminal || "—",
          work_hrs: workTime,
          total_hrs: totalTime,
          comp_off_hrs: compOffTime,
          is_comp_off_used: isUsed,
          used_days: usedDays,
          is_comp_off_applied: isApplied,
          applied_days: appliedDays,
          isSunday,
          _check_in_full: formatFull(firstCheckIn),
          _check_out_full: formatFull(lastCheckOut),
          _sort_time: firstCheckIn ? firstCheckIn.getTime() : (lastCheckOut ? lastCheckOut.getTime() : 0),
          _total_hrs_ms: firstCheckIn && lastCheckOut && lastCheckOut > firstCheckIn ? lastCheckOut.getTime() - firstCheckIn.getTime() : 0,
          _work_hrs_ms: effectiveWorkMs || 0,
          _comp_off_ms: compOffMs,
          _areas: Array.from(summary.areas),
          _terminals: Array.from(summary.terminals),
        });
      });
    });

    // Sort rows based on sortKey and sortOrder
    rows.sort((a, b) => {
      let comparison = 0;
      if (sortKey === "department") {
        const deptA = String(a.department || "").trim();
        const deptB = String(b.department || "").trim();
        comparison = deptA.localeCompare(deptB, undefined, { sensitivity: "base" });
        if (comparison === 0) {
          comparison = (b._sort_time || 0) - (a._sort_time || 0);
        }
      } else if (sortKey === "designation") {
        const desA = String(a.designation || "").trim();
        const desB = String(b.designation || "").trim();
        comparison = desA.localeCompare(desB, undefined, { sensitivity: "base" });
        if (comparison === 0) {
          comparison = (b._sort_time || 0) - (a._sort_time || 0);
        }
      } else if (sortKey === "check_in" || sortKey === "recent") {
        comparison = (a._sort_time || 0) - (b._sort_time || 0);
      } else if (sortKey === "check_out") {
        const timeA = a.check_out && a.check_out !== "—" ? (a._total_hrs_ms ? a._sort_time + a._total_hrs_ms : 0) : 0;
        const timeB = b.check_out && b.check_out !== "—" ? (b._total_hrs_ms ? b._sort_time + b._total_hrs_ms : 0) : 0;
        comparison = timeA - timeB;
      } else if (sortKey === "work_hrs") {
        comparison = (a._work_hrs_ms || 0) - (b._work_hrs_ms || 0);
      } else if (sortKey === "total_hrs") {
        comparison = (a._total_hrs_ms || 0) - (b._total_hrs_ms || 0);
      } else if (sortKey === "comp_off_hrs") {
        comparison = (a._comp_off_ms || 0) - (b._comp_off_ms || 0);
      } else if (sortKey === "employee_name") {
        comparison = String(a.employee_name || "").localeCompare(String(b.employee_name || ""), undefined, { sensitivity: "base" });
      } else if (sortKey === "contractor") {
        comparison = String(a.contractor || "").localeCompare(String(b.contractor || ""), undefined, { sensitivity: "base" });
      } else {
        comparison = String(a.employee_id || "").localeCompare(String(b.employee_id || ""));
      }

      if (comparison !== 0) {
        return sortOrder === "asc" ? comparison : -comparison;
      }
      return a.employee_id.localeCompare(b.employee_id);
    });

    return rows;
  }, [filteredRawTransactions, appliedFilters, dbEmployeesMap, empMap, sortKey, sortOrder]);

  // =========================================================================
  // Process All Transactions Tab Data (Grouped per employee per date)
  // =========================================================================
  const allTransactionsRows = useMemo(() => {
    if (!appliedFilters) return [];

    const groupsMap = new Map<string, any>();

    const sortedRaw = [...filteredRawTransactions].sort((a: any, b: any) => {
      const tA = new Date(a.punch_time || 0).getTime();
      const tB = new Date(b.punch_time || 0).getTime();
      return tA - tB;
    });

    for (const tx of sortedRaw) {
      const pt = String(tx.punch_time || "").replace("T", " ");
      if (pt < appliedFilters.startDateTime || pt > appliedFilters.endDateTime) {
        continue;
      }

      const empCode = getCanonicalEmpCode(tx.emp_code, dbEmployeesMap);
      const cleanCode = empCode.trim();
      const dbEmp = getDatabaseEmployee(dbEmployeesMap, empCode);
      const emp = empMap.get(empCode.toUpperCase()) || {};
      const firstName = emp.first_name || "";
      const lastName = emp.last_name || "";
      const vendorName = `${firstName} ${lastName}`.trim() || emp.first_name || emp.name || emp.full_name || emp.nickname || "";
      const empName = (dbEmp?.name && dbEmp.name !== cleanCode && isNaN(Number(dbEmp.name)))
        ? dbEmp.name
        : (vendorName && vendorName !== cleanCode && isNaN(Number(vendorName)))
          ? vendorName
          : (dbEmp?.name || vendorName || empCode || "—");

      const area = tx.area_alias || tx.area_name || tx.terminal_alias || emp.area_name || "—";
      const terminal = tx.terminal_alias || tx.terminal_sn || "—";
      if (appliedFilters.selectedTerminal && appliedFilters.selectedTerminal !== "all") {
        const targetTerm = appliedFilters.selectedTerminal.toLowerCase();
        if (!terminal.toLowerCase().includes(targetTerm)) {
          continue;
        }
      }
      const pState = String(tx.punch_state ?? "");
      const isCheckIn = pState === "0" || tx.punch_type === "CHECK_IN";
      const isCheckOut = pState === "1" || tx.punch_type === "CHECK_OUT";
      const punchStateLabel = isCheckIn ? "Check In" : isCheckOut ? "Check Out" : "Biometric Punch";

      let pDate: Date | null = null;
      let formattedPunchTime = tx.punch_time;
      let timeDisplay = "";
      let sortTime = 0;
      try {
        const d = new Date(tx.punch_time);
        if (!isNaN(d.getTime())) {
          pDate = d;
          formattedPunchTime = format(d, "dd/MM/yyyy hh:mm:ss a");
          timeDisplay = format(d, "hh:mm:ss a");
          sortTime = d.getTime();
        }
      } catch (e) {
        formattedPunchTime = tx.punch_time;
        timeDisplay = tx.punch_time;
      }

      const dateStr = pDate ? format(pDate, "yyyy-MM-dd") : (pt.split(" ")[0] || "—");
      const dateDisplay = pDate ? format(pDate, "dd/MM/yyyy") : dateStr;

      let deptName = dbEmp?.department;
      if (!deptName || deptName === "—") {
        if (typeof emp.department === "object" && emp.department !== null) {
          deptName = emp.department?.dept_name || emp.department?.name || "";
        } else if (emp.department) {
          deptName = String(emp.department);
        } else if (emp.dept_name) {
          deptName = emp.dept_name;
        } else if (tx.dept_name) {
          deptName = String(tx.dept_name);
        }
      }
      deptName = deptName || "—";

      let designation = dbEmp?.designation;
      if (!designation || designation === "—") {
        if (typeof emp.position === "object" && emp.position !== null) {
          designation = emp.position?.position_name || emp.position?.name || "";
        } else if (emp.position) {
          designation = String(emp.position);
        } else if (emp.designation) {
          designation = String(emp.designation);
        } else if (emp.position_name) {
          designation = String(emp.position_name);
        }
      }
      designation = designation || "—";

      const contractorName = dbEmp?.contractor || (emp.category === "staff" ? "Staff" : emp.category || "—");

      const groupKey = `${empCode}_${dateStr}`;
      let group = groupsMap.get(groupKey);
      if (!group) {
        group = {
          id: groupKey,
          emp_code: empCode,
          emp_name: empName,
          date: dateDisplay,
          raw_date: dateStr,
          contractor: contractorName,
          department: deptName,
          designation: designation,
          area: area,
          terminal: terminal,
          check_in_count: 0,
          check_out_count: 0,
          total_punches: 0,
          _sort_time: sortTime,
          punches: [],
          punch_summary: "",
        };
        groupsMap.set(groupKey, group);
      }

      if (isCheckIn) group.check_in_count += 1;
      if (isCheckOut) group.check_out_count += 1;
      group.total_punches += 1;

      const parts = [];
      if (group.check_in_count > 0) parts.push(`${group.check_in_count} In`);
      if (group.check_out_count > 0) parts.push(`${group.check_out_count} Out`);
      group.punch_summary = parts.join(", ") || `${group.total_punches} Punches`;

      const dbEmpForTx = getDatabaseEmployee(dbEmployeesMap, empCode);
      const isDesignated = isDesignatedPunchForEmployee(tx, dbEmpForTx).isEligible;

      group.punches.push({
        id: tx.id || `${groupKey}_${group.punches.length}`,
        punch_time: formattedPunchTime,
        time_display: timeDisplay || formattedPunchTime,
        raw_punch_time: tx.punch_time,
        punch_state: pState,
        punch_state_label: punchStateLabel,
        isCheckIn,
        isCheckOut,
        area: area,
        terminal: terminal,
        is_designated: isDesignated,
        _sort_time: sortTime,
        raw: tx,
      });
    }

    const list = Array.from(groupsMap.values());

    list.sort((a, b) => {
      let comparison = 0;
      if (sortKey === "department") {
        const deptA = String(a.department || "").trim();
        const deptB = String(b.department || "").trim();
        comparison = deptA.localeCompare(deptB, undefined, { sensitivity: "base" });
        if (comparison === 0) {
          comparison = (b._sort_time || 0) - (a._sort_time || 0);
        }
      } else if (sortKey === "designation") {
        const desA = String(a.designation || "").trim();
        const desB = String(b.designation || "").trim();
        comparison = desA.localeCompare(desB, undefined, { sensitivity: "base" });
        if (comparison === 0) {
          comparison = (b._sort_time || 0) - (a._sort_time || 0);
        }
      } else if (sortKey === "date") {
        comparison = String(a.raw_date || "").localeCompare(String(b.raw_date || ""));
      } else if (sortKey === "punch_time" || sortKey === "check_in" || sortKey === "recent") {
        comparison = (a._sort_time || 0) - (b._sort_time || 0);
      } else if (sortKey === "emp_name" || sortKey === "employee_name") {
        comparison = String(a.emp_name || "").localeCompare(String(b.emp_name || ""), undefined, { sensitivity: "base" });
      } else if (sortKey === "emp_code" || sortKey === "employee_id") {
        comparison = String(a.emp_code || "").localeCompare(String(b.emp_code || ""));
      } else if (sortKey === "contractor") {
        comparison = String(a.contractor || "").localeCompare(String(b.contractor || ""), undefined, { sensitivity: "base" });
      } else if (sortKey === "area") {
        comparison = String(a.area || "").localeCompare(String(b.area || ""), undefined, { sensitivity: "base" });
      } else if (sortKey === "terminal") {
        comparison = String(a.terminal || "").localeCompare(String(b.terminal || ""), undefined, { sensitivity: "base" });
      } else {
        comparison = (a._sort_time || 0) - (b._sort_time || 0);
      }

      if (comparison !== 0) {
        return sortOrder === "asc" ? comparison : -comparison;
      }
      return 0;
    });
    return list;
  }, [filteredRawTransactions, dbEmployeesMap, empMap, appliedFilters, sortKey, sortOrder]);

  // =========================================================================
  // Error Punches Logic: Continuous Check Ins / Check Outs & Mismatches
  // =========================================================================
  const errorPunchesCount = useMemo(() => {
    if (!filteredRawTransactions.length || !appliedFilters) return 0;

    const empPunchesMap = new Map<string, any[]>();

    filteredRawTransactions
      .filter((tx: any) => {
        const pt = String(tx.punch_time || "").replace("T", " ");
        if (pt < appliedFilters.startDateTime || pt > appliedFilters.endDateTime) return false;
        if (appliedFilters.selectedTerminal && appliedFilters.selectedTerminal !== "all") {
          const targetTerm = appliedFilters.selectedTerminal.toLowerCase();
          const term = String(tx.terminal_alias || tx.terminal_sn || "").toLowerCase();
          if (!term.includes(targetTerm)) return false;
        }
        return true;
      })
      .forEach((tx: any) => {
        const empCode = getCanonicalEmpCode(tx.emp_code, dbEmployeesMap);
        if (!empCode || !tx.punch_time) return;

        const dateObj = new Date(tx.punch_time);
        if (isNaN(dateObj.getTime())) return;

        if (!empPunchesMap.has(empCode)) {
          empPunchesMap.set(empCode, []);
        }
        empPunchesMap.get(empCode)!.push({
          time: dateObj,
          timeStr: tx.punch_time,
          punchStateStr: String(tx.punch_state ?? ""),
        });
      });

    let count = 0;

    Array.from(empPunchesMap.entries()).forEach(([, rawPunches]) => {
      rawPunches.sort((a, b) => a.time.getTime() - b.time.getTime());

      const punchesByDate = new Map<string, any[]>();
      rawPunches.forEach((p) => {
        const dateStr = format(p.time, "yyyy-MM-dd");
        if (!punchesByDate.has(dateStr)) {
          punchesByDate.set(dateStr, []);
        }
        punchesByDate.get(dateStr)!.push(p);
      });

      punchesByDate.forEach((dayPunches, dateStr) => {
        if (dateStr < appliedFilters.safeStartDate || dateStr > appliedFilters.safeEndDate) return;

        let hasContinuousCheckIn = false;
        let hasContinuousCheckOut = false;
        let inCount = 0;
        let outCount = 0;

        for (let i = 0; i < dayPunches.length; i++) {
          const currentState = dayPunches[i].punchStateStr;

          if (currentState === "0") inCount++;
          else if (currentState === "1") outCount++;
          else inCount++;

          if (i < dayPunches.length - 1) {
            const nextState = dayPunches[i + 1].punchStateStr;
            if (currentState === "0" && nextState === "0") {
              hasContinuousCheckIn = true;
            } else if (currentState === "1" && nextState === "1") {
              hasContinuousCheckOut = true;
            }
          }
        }

        const isCountMismatch = inCount !== outCount;
        if (hasContinuousCheckIn || hasContinuousCheckOut || isCountMismatch) {
          count++;
        }
      });
    });

    return count;
  }, [filteredRawTransactions, appliedFilters]);

  // Dynamically compute search-filtered datasets and counts for each tab
  const searchFilteredDailySummary = useMemo(() => {
    const term1 = searchTerm.trim().toLowerCase();
    const term2 = searchTermSecondary.trim().toLowerCase();
    let rows = dailySummaryRows;

    if (term1 || term2) {
      const matchesTerm = (r: any, t: string) => {
        const directMatch =
          (r.employee_id && r.employee_id.toLowerCase().includes(t)) ||
          (r.employee_name && r.employee_name.toLowerCase().includes(t)) ||
          (r.contractor && r.contractor.toLowerCase().includes(t)) ||
          (r.department && r.department.toLowerCase().includes(t)) ||
          (r.designation && r.designation.toLowerCase().includes(t)) ||
          (r.check_in && r.check_in.toLowerCase().includes(t)) ||
          (r.check_out && r.check_out.toLowerCase().includes(t)) ||
          (r.check_in_terminal && r.check_in_terminal.toLowerCase().includes(t)) ||
          (r.check_out_terminal && r.check_out_terminal.toLowerCase().includes(t)) ||
          (r.work_hrs && r.work_hrs.toLowerCase().includes(t)) ||
          (r.total_hrs && r.total_hrs.toLowerCase().includes(t)) ||
          (r.comp_off_hrs && r.comp_off_hrs.toLowerCase().includes(t)) ||
          (Array.isArray(r._areas) && r._areas.some((a: string) => a.toLowerCase().includes(t))) ||
          (Array.isArray(r._terminals) && r._terminals.some((term: string) => term.toLowerCase().includes(t)));
        if (directMatch) return true;

        // Terminal Alias & Area bridging (Security In/Out <-> Factory In/Out)
        if (t.includes("security") || t.includes("factory")) {
          const areasStr = Array.isArray(r._areas) ? r._areas.join(" ").toLowerCase() : "";
          if (t.includes("security")) return areasStr.includes("factory");
          if (t.includes("factory")) return areasStr.includes("security");
        }
        return false;
      };

      rows = rows.filter((r) => (!term1 || matchesTerm(r, term1)) && (!term2 || matchesTerm(r, term2)));
    }

    return applyColumnFilters(rows, colState);
  }, [dailySummaryRows, searchTerm, searchTermSecondary, colState]);

  const searchFilteredAllTransactions = useMemo(() => {
    const term1 = searchTerm.trim().toLowerCase();
    const term2 = searchTermSecondary.trim().toLowerCase();
    let rows = allTransactionsRows;

    if (term1 || term2) {
      const matchesTxTerm = (r: any, t: string) => {
        const directMatch =
          (r.date && r.date.toLowerCase().includes(t)) ||
          (r.emp_code && r.emp_code.toLowerCase().includes(t)) ||
          (r.emp_name && r.emp_name.toLowerCase().includes(t)) ||
          (r.contractor && r.contractor.toLowerCase().includes(t)) ||
          (r.department && r.department.toLowerCase().includes(t)) ||
          (r.designation && r.designation.toLowerCase().includes(t)) ||
          (r.area && r.area.toLowerCase().includes(t)) ||
          (r.terminal && r.terminal.toLowerCase().includes(t)) ||
          (r.punch_summary && r.punch_summary.toLowerCase().includes(t)) ||
          (Array.isArray(r.punches) &&
            r.punches.some(
              (p: any) =>
                (p.punch_time && p.punch_time.toLowerCase().includes(t)) ||
                (p.time_display && p.time_display.toLowerCase().includes(t)) ||
                (p.punch_state_label && p.punch_state_label.toLowerCase().includes(t)) ||
                (p.area && p.area.toLowerCase().includes(t)) ||
                (p.terminal && p.terminal.toLowerCase().includes(t))
            ));
        if (directMatch) return true;

        // Terminal Alias & Area bridging (Security In/Out <-> Factory In/Out)
        if (t.includes("security") || t.includes("factory")) {
          const areaLow = String(r.area || "").toLowerCase();
          const termLow = String(r.terminal || "").toLowerCase();
          if (t.includes("security")) {
            return areaLow.includes("factory") || termLow.includes("factory");
          }
          if (t.includes("factory")) {
            return areaLow.includes("security") || termLow.includes("security");
          }
        }
        return false;
      };

      rows = rows.filter((r) => (!term1 || matchesTxTerm(r, term1)) && (!term2 || matchesTxTerm(r, term2)));
    }

    return applyColumnFilters(rows, colState);
  }, [allTransactionsRows, searchTerm, searchTermSecondary, colState]);

  const searchFiltered12Hrs = useMemo(() => {
    let rows12 = dailySummaryRows.filter((r: any) => r._work_hrs_ms > 12 * 60 * 60 * 1000);
    const term1 = searchTerm.trim().toLowerCase();
    const term2 = searchTermSecondary.trim().toLowerCase();

    if (term1 || term2) {
      const matchesTerm = (r: any, t: string) => {
        const directMatch =
          (r.employee_id && r.employee_id.toLowerCase().includes(t)) ||
          (r.employee_name && r.employee_name.toLowerCase().includes(t)) ||
          (r.contractor && r.contractor.toLowerCase().includes(t)) ||
          (r.department && r.department.toLowerCase().includes(t)) ||
          (r.designation && r.designation.toLowerCase().includes(t)) ||
          (r.check_in && r.check_in.toLowerCase().includes(t)) ||
          (r.check_out && r.check_out.toLowerCase().includes(t)) ||
          (r.check_in_terminal && r.check_in_terminal.toLowerCase().includes(t)) ||
          (r.check_out_terminal && r.check_out_terminal.toLowerCase().includes(t)) ||
          (r.work_hrs && r.work_hrs.toLowerCase().includes(t)) ||
          (r.total_hrs && r.total_hrs.toLowerCase().includes(t)) ||
          (r.comp_off_hrs && r.comp_off_hrs.toLowerCase().includes(t)) ||
          (Array.isArray(r._areas) && r._areas.some((a: string) => a.toLowerCase().includes(t))) ||
          (Array.isArray(r._terminals) && r._terminals.some((term: string) => term.toLowerCase().includes(t)));
        if (directMatch) return true;

        if (t.includes("security") || t.includes("factory")) {
          const areasStr = Array.isArray(r._areas) ? r._areas.join(" ").toLowerCase() : "";
          if (t.includes("security")) return areasStr.includes("factory");
          if (t.includes("factory")) return areasStr.includes("security");
        }
        return false;
      };

      rows12 = rows12.filter((r) => (!term1 || matchesTerm(r, term1)) && (!term2 || matchesTerm(r, term2)));
    }

    return applyColumnFilters(rows12, colState);
  }, [dailySummaryRows, searchTerm, searchTermSecondary, colState]);

  // Filtered dataset for active tab after applying local search term
  const activeTabFilteredData = useMemo(() => {
    if (!hasGenerated) return [];
    if (activeTab === "daily_summary") return searchFilteredDailySummary;
    if (activeTab === "worked_more_than_12hrs") return searchFiltered12Hrs;
    if (activeTab === "all_transactions") return searchFilteredAllTransactions;
    return [];
  }, [
    hasGenerated,
    activeTab,
    searchFilteredDailySummary,
    searchFiltered12Hrs,
    searchFilteredAllTransactions,
  ]);

  // Pagination calculation
  const totalItems = activeTabFilteredData.length;
  const totalPages = Math.ceil(totalItems / rowsPerPage) || 1;
  const paginatedRows = useMemo(() => {
    const start = (currentPage - 1) * rowsPerPage;
    return activeTabFilteredData.slice(start, start + rowsPerPage);
  }, [activeTabFilteredData, currentPage, rowsPerPage]);

  // Excel / PDF Export Handlers
  const handleExportPdf = () => {
    if (!activeTabFilteredData.length || !appliedFilters) return;

    if (activeTab === "daily_summary" || activeTab === "worked_more_than_12hrs") {
      const keys = ["employee_id", "employee_name", "contractor", "department", "designation", "check_in", "check_out", "work_hrs", "total_hrs", "comp_off_hrs"];
      const headers = ["Employee ID", "Employee Name", "Contractor", "Department", "Designation", "Check In", "Check Out", "Work Hrs", "Total Hrs", "Comp Off (Hrs)"];
      let filterName = "";
      if (searchTerm) {
        const firstRowName = activeTabFilteredData[0]?.employee_name;
        const allSame = firstRowName && activeTabFilteredData.every(r => r.employee_name === firstRowName);
        filterName = allSame ? firstRowName : searchTerm;
      }
      exportAttendanceToPdf(
        activeTabFilteredData,
        keys,
        headers,
        appliedFilters.dateRange || { from: new Date(), to: new Date() },
        `Daily_Summary_${appliedFilters.safeStartDate}_to_${appliedFilters.safeEndDate}.pdf`,
        filterName
      );
    } else {
      // For all transactions
      const keys = ["emp_code", "emp_name", "date", "contractor", "department", "designation", "area", "terminal", "punch_summary"];
      const headers = ["Employee Code", "Employee Name", "Date", "Contractor", "Department", "Designation", "Area", "Terminal Alias / SN", "Punch Summary"];
      import("@/lib/pdf").then(({ exportTableToPdf }) => {
        const tableData = activeTabFilteredData.map(r => keys.map(k => String(r[k] || "")));
        exportTableToPdf(headers, tableData, "All Transactions", `All_Transactions_${appliedFilters.safeStartDate}_to_${appliedFilters.safeEndDate}.pdf`);
      });
    }
  };

  const handleExport = () => {
    if (!activeTabFilteredData.length || !appliedFilters) return;

    if (activeTab === "daily_summary" || activeTab === "worked_more_than_12hrs") {
      const keys = ["employee_id", "employee_name", "contractor", "department", "designation", "check_in", "check_out", "work_hrs", "total_hrs", "comp_off_hrs"];
      const headers = ["Employee ID", "Employee Name", "Contractor", "Department", "Designation", "Check In", "Check Out", "Work Hrs", "Total Hrs", "Comp Off (Hrs)"];
      let filterName = "";
      if (searchTerm) {
        const firstRowName = activeTabFilteredData[0]?.employee_name;
        const allSame = firstRowName && activeTabFilteredData.every(r => r.employee_name === firstRowName);
        filterName = allSame ? firstRowName : searchTerm;
      }
      exportAttendanceToExcel(
        activeTabFilteredData,
        keys,
        headers,
        appliedFilters.dateRange || { from: new Date(), to: new Date() },
        `Daily_Summary_${appliedFilters.safeStartDate}_to_${appliedFilters.safeEndDate}.xlsx`,
        filterName
      );
    } else {
      const exportCols = [
        { header: "Employee Code", key: "emp_code" },
        { header: "Employee Name", key: "emp_name" },
        { header: "Date", key: "date" },
        { header: "Contractor", key: "contractor" },
        { header: "Department", key: "department" },
        { header: "Designation", key: "designation" },
        { header: "Area", key: "area" },
        { header: "Terminal Alias / SN", key: "terminal" },
        { header: "Punch Summary", key: "punch_summary" },
      ];
      exportRowsToExcel(
        activeTabFilteredData,
        exportCols,
        `All_Transactions_${appliedFilters.safeStartDate}_to_${appliedFilters.safeEndDate}.xlsx`
      );
    }
  };

  const isLoading = isLoadingTx || isLoadingEmp || isLoadingDbEmp;
  const error = errorTx;

  // Compute search params for Error Punches page link
  const safeStartForLink = dateRange?.from ? format(dateRange.from, "yyyy-MM-dd") : format(new Date(), "yyyy-MM-dd");
  const safeEndForLink = dateRange?.to ? format(dateRange.to, "yyyy-MM-dd") : safeStartForLink;

  const errorPunchesLinkSearch = {
    from: safeStartForLink,
    to: safeEndForLink,
    startTime,
    endTime,
    type: (selectedDept !== "all" ? "department" : "area") as "area" | "department",
    selectedArea,
    selectedDept,
  };

  return (
    <div className="flex flex-col bg-background h-[calc(100vh-56px)] overflow-hidden">
      <div className="flex-1 min-h-0 overflow-hidden flex flex-col bg-background p-2.5 sm:p-3 gap-2">
        {/* ========================================================================= */}
        {/* Filter Control Bar & Controls Card (Unified Single Card) */}
        {/* ========================================================================= */}
        <div className="bg-card p-2.5 rounded-lg border border-border shadow-2xs space-y-2 text-xs shrink-0">
          {/* Row 1: Date Range, Location, Terminal Alias, Search 1, Search 2 & Error Punches */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2 flex-1">
              {/* Date Range Picker */}
              <div className="flex items-center gap-1.5 shrink-0" data-tour="attendance-date-picker">
                <span className="font-semibold text-foreground text-xs whitespace-nowrap">Date Range:</span>
                <DateRangePicker date={dateRange} setDate={setDateRange} className="w-56 [&>button]:h-8 [&>button]:text-xs" />
              </div>

              {/* Location Dropdown Filter */}
              <div className="w-36 sm:w-40">
                <Select
                  value={selectedArea}
                  onValueChange={(val) => {
                    setSelectedArea(val);
                    if (hasGenerated && appliedFilters) {
                      setAppliedFilters((prev) => (prev ? { ...prev, selectedArea: val } : null));
                      setCurrentPage(1);
                    }
                  }}
                >
                  <SelectTrigger className="h-8 text-xs bg-background">
                    <div className="flex items-center gap-1.5 truncate">
                      <MapPin className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                      <SelectValue placeholder="All Locations" />
                    </div>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Locations</SelectItem>
                    {availableAreas.map((loc) => (
                      <SelectItem key={loc} value={loc}>
                        {loc}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Terminal Alias / Machine Dropdown Filter */}
              <div className="w-44 sm:w-48">
                <Select
                  value={selectedTerminal}
                  onValueChange={(val) => {
                    setSelectedTerminal(val);
                    if (hasGenerated && appliedFilters) {
                      setAppliedFilters((prev) => (prev ? { ...prev, selectedTerminal: val } : null));
                      setCurrentPage(1);
                    }
                  }}
                >
                  <SelectTrigger className="h-8 text-xs bg-background">
                    <div className="flex items-center gap-1.5 truncate">
                      <Cpu className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                      <SelectValue placeholder="All Machines / Terminals" />
                    </div>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Machines / Terminals</SelectItem>
                    {availableTerminals.map((term) => (
                      <SelectItem key={term} value={term}>
                        {term}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Search 1 */}
              <div className="relative w-40 sm:w-48">
                <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  placeholder="Search 1: id, name, dept, contractor..."
                  value={searchTerm}
                  onChange={(e) => {
                    setSearchTerm(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="pl-8 h-8 text-xs"
                />
              </div>

              {/* Search 2 */}
              <div className="relative w-40 sm:w-48">
                <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  placeholder="Search 2: id, name, dept, contractor..."
                  value={searchTermSecondary}
                  onChange={(e) => {
                    setSearchTermSecondary(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="pl-8 h-8 text-xs"
                />
              </div>
            </div>
          </div>

          {/* Row 2: Tabs (in place of helper text) + Actions (Reset Defaults, Generate, Export Excel, Download PDF) */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-border/60">
            {/* Tabs Switcher */}
            <div className="flex items-center bg-muted p-0.5 rounded-md border border-border">
              <button
                onClick={() => {
                  setActiveTab("daily_summary");
                  setCurrentPage(1);
                }}
                className={`flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-sm transition-all ${activeTab === "daily_summary"
                  ? "bg-background text-foreground shadow-2xs"
                  : "text-muted-foreground hover:text-foreground"
                  }`}
              >
                <CalendarDays className="w-3.5 h-3.5" />
                Daily Summary ({searchFilteredDailySummary.length})
              </button>
              <button
                onClick={() => {
                  setActiveTab("all_transactions");
                  setCurrentPage(1);
                }}
                className={`flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-sm transition-all ${activeTab === "all_transactions"
                  ? "bg-background text-foreground shadow-2xs"
                  : "text-muted-foreground hover:text-foreground"
                  }`}
              >
                <ListFilter className="w-3.5 h-3.5" />
                All Transactions ({searchFilteredAllTransactions.length})
              </button>
              <button
                onClick={() => {
                  setActiveTab("worked_more_than_12hrs");
                  setCurrentPage(1);
                }}
                className={`flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-sm transition-all ${activeTab === "worked_more_than_12hrs"
                  ? "bg-background text-foreground shadow-2xs"
                  : "text-muted-foreground hover:text-foreground"
                  }`}
              >
                <Clock className="w-3.5 h-3.5 text-amber-500" />
                Worked &gt; 12hrs ({searchFiltered12Hrs.length})
              </button>
            </div>

            {/* Action buttons */}
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={handleResetDefaults}
                className="gap-1.5 h-8 text-xs font-semibold px-2.5"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Reset Defaults
              </Button>
              <Button
                data-tour="attendance-sync-btn"
                variant="default"
                size="sm"
                onClick={handleGenerate}
                disabled={isLoading}
                className="gap-1.5 h-8 text-xs font-semibold px-3.5 bg-primary text-primary-foreground hover:bg-primary/90 shadow-2xs"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                {isLoading ? "Loading..." : "Generate"}
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={activeTab === "attendance_calendar" || activeTab === "working_calendar" ? handleExportDetailed : handleExport}
                disabled={
                  activeTab === "attendance_calendar" || activeTab === "working_calendar"
                    ? (!hasGenerated || isExportingDetailed || (calendarCount === 0 && (!calendarRowsRef.current || calendarRowsRef.current.length === 0)))
                    : (activeTabFilteredData.length === 0 || isExportingDetailed)
                }
                className="gap-1.5 h-8 text-xs font-semibold px-2.5"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                Export Excel
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={activeTab === "attendance_calendar" || activeTab === "working_calendar" ? handleExportDetailedPdf : handleExportPdf}
                disabled={
                  activeTab === "attendance_calendar" || activeTab === "working_calendar"
                    ? (!hasGenerated || isExportingDetailed || (calendarCount === 0 && (!calendarRowsRef.current || calendarRowsRef.current.length === 0)))
                    : (activeTabFilteredData.length === 0 || isExportingDetailed)
                }
                className="gap-1.5 h-8 text-xs font-semibold px-2.5"
              >
                <FileText className="w-3.5 h-3.5 text-red-600 dark:text-red-400" />
                Download PDF
              </Button>
            </div>
          </div>
        </div>

        {/* ========================================================================= */}
        {/* Main Content Area (Tabs & Table View) */}
        {/* ========================================================================= */}

        {/* Initial Prompt State (Before clicking Generate) */}
        {!hasGenerated ? (
          <div className="bg-card border border-border rounded-lg p-8 text-center flex flex-col items-center justify-center space-y-3 shadow-2xs my-4">
            <div className="p-3 bg-primary/10 rounded-full text-primary">
              <ListFilter className="w-8 h-8" />
            </div>
            <div className="max-w-md space-y-1">
              <h3 className="text-base font-bold text-foreground">Generate Attendance Report</h3>
              <p className="text-xs text-muted-foreground">
                Select your preferred Date Range, then click the{" "}
                <span className="font-semibold text-foreground">Generate</span> button to view employee transaction data and error punches.
              </p>
            </div>
            <Button onClick={handleGenerate} className="gap-2 font-semibold text-xs h-8">
              <Play className="w-3.5 h-3.5 fill-current" /> Generate Attendance Data Now
            </Button>
          </div>
        ) : (
          <div className="flex-1 min-h-0 flex flex-col">
            {/* Error banner if query failed */}
            {error && (
              <div className="bg-destructive/10 border border-destructive/30 rounded-md p-3 mb-2 flex items-center gap-3 text-destructive text-xs shrink-0">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <div>
                  <div className="font-bold">Error loading attendance transactions</div>
                  <div className="text-[11px] opacity-90">{error.message}</div>
                </div>
              </div>
            )}

            {activeTab === "attendance_calendar" && (
              <AttendanceCalendarTab
                dateRange={{
                  from: appliedFilters?.dateRange?.from || startOfMonth(new Date()),
                  to: appliedFilters?.dateRange?.to || endOfMonth(new Date())
                }}
                empMap={empMap}
                filteredRawTransactions={filteredRawTransactions}
                searchTerm={searchTerm}
                searchTermSecondary={searchTermSecondary}
                viewMode="attendance"
                onCountChange={handleCountChange}
                dataRef={calendarRowsRef}
              />
            )}

            {activeTab === "working_calendar" && (
              <AttendanceCalendarTab
                dateRange={{
                  from: appliedFilters?.dateRange?.from || startOfMonth(new Date()),
                  to: appliedFilters?.dateRange?.to || endOfMonth(new Date())
                }}
                empMap={empMap}
                filteredRawTransactions={filteredRawTransactions}
                searchTerm={searchTerm}
                searchTermSecondary={searchTermSecondary}
                viewMode="working_hours"
                onCountChange={handleCountChange}
                dataRef={calendarRowsRef}
              />
            )}

            {/* Main Table Container with Docked Pagination */}
            {activeTab !== "attendance_calendar" && activeTab !== "working_calendar" && (
              <div className="bg-card border border-border rounded-lg overflow-hidden shadow-2xs flex-1 min-h-0 flex flex-col">
                <div className="overflow-auto flex-1 min-h-0">
                  {/* Tab 1: Daily Summary Table (Shift Grouping) */}
                  {(activeTab === "daily_summary" || activeTab === "worked_more_than_12hrs") && (
                    <table className="w-full text-xs border-collapse min-w-[1000px]">
                      <thead className="bg-muted/40 border-b border-border sticky top-0 z-10 backdrop-blur-sm">
                        <tr className="text-left font-bold text-[11px] uppercase tracking-wider text-black dark:text-white">
                          <th className="px-3 py-1.5 border-r border-border/40 w-12 text-center">S.no</th>
                          <th className="px-3 py-1.5 border-r border-border/40 whitespace-nowrap">
                            <ColumnFilterHeader
                              columnKey="employee_id"
                              label="Employee ID"
                              state={colState}
                              onStateChange={setColState}
                              data={activeTab === "worked_more_than_12hrs" ? searchFiltered12Hrs : searchFilteredDailySummary}
                            />
                          </th>
                          <th className="px-3 py-1.5 border-r border-border/40 whitespace-nowrap">
                            <ColumnFilterHeader
                              columnKey="employee_name"
                              label="Employee Name"
                              state={colState}
                              onStateChange={setColState}
                              data={activeTab === "worked_more_than_12hrs" ? searchFiltered12Hrs : searchFilteredDailySummary}
                            />
                          </th>
                          <th className="px-3 py-1.5 border-r border-border/40 whitespace-nowrap">
                            <ColumnFilterHeader
                              columnKey="contractor"
                              label="Contractor"
                              state={colState}
                              onStateChange={setColState}
                              data={activeTab === "worked_more_than_12hrs" ? searchFiltered12Hrs : searchFilteredDailySummary}
                            />
                          </th>
                          <th className="px-3 py-1.5 border-r border-border/40 whitespace-nowrap">
                            <ColumnFilterHeader
                              columnKey="department"
                              label="Department"
                              state={colState}
                              onStateChange={setColState}
                              data={activeTab === "worked_more_than_12hrs" ? searchFiltered12Hrs : searchFilteredDailySummary}
                            />
                          </th>
                          <th className="px-3 py-1.5 border-r border-border/40 whitespace-nowrap">
                            <ColumnFilterHeader
                              columnKey="designation"
                              label="Designation"
                              state={colState}
                              onStateChange={setColState}
                              data={activeTab === "worked_more_than_12hrs" ? searchFiltered12Hrs : searchFilteredDailySummary}
                            />
                          </th>
                          <th className="px-3 py-1.5 border-r border-border/40 text-right whitespace-nowrap">
                            <ColumnFilterHeader
                              columnKey="check_in"
                              label="Check In"
                              state={colState}
                              onStateChange={setColState}
                              data={activeTab === "worked_more_than_12hrs" ? searchFiltered12Hrs : searchFilteredDailySummary}
                              className="justify-end"
                            />
                          </th>
                          <th className="px-3 py-1.5 border-r border-border/40 text-right whitespace-nowrap">
                            <ColumnFilterHeader
                              columnKey="check_out"
                              label="Check Out"
                              state={colState}
                              onStateChange={setColState}
                              data={activeTab === "worked_more_than_12hrs" ? searchFiltered12Hrs : searchFilteredDailySummary}
                              className="justify-end"
                            />
                          </th>
                          <th className="px-3 py-1.5 border-r border-border/40 text-right whitespace-nowrap">
                            <ColumnFilterHeader
                              columnKey="work_hrs"
                              label="Work Hours"
                              state={colState}
                              onStateChange={setColState}
                              data={activeTab === "worked_more_than_12hrs" ? searchFiltered12Hrs : searchFilteredDailySummary}
                              className="justify-end"
                            />
                          </th>
                          <th className="px-3 py-1.5 border-r border-border/40 text-right whitespace-nowrap">
                            <ColumnFilterHeader
                              columnKey="total_hrs"
                              label="Total Hours"
                              state={colState}
                              onStateChange={setColState}
                              data={activeTab === "worked_more_than_12hrs" ? searchFiltered12Hrs : searchFilteredDailySummary}
                              className="justify-end"
                            />
                          </th>
                          <th className="px-3 py-1.5 text-right whitespace-nowrap">
                            <ColumnFilterHeader
                              columnKey="comp_off_hrs"
                              label="Comp Off (Hrs)"
                              state={colState}
                              onStateChange={setColState}
                              data={activeTab === "worked_more_than_12hrs" ? searchFiltered12Hrs : searchFilteredDailySummary}
                              className="justify-end"
                            />
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {isLoading ? (
                          <tr>
                            <td colSpan={11} className="text-center py-8 text-muted-foreground">
                              Calculating summaries...
                            </td>
                          </tr>
                        ) : paginatedRows.length === 0 ? (
                          <tr>
                            <td colSpan={11} className="text-center py-8 text-muted-foreground">
                              No summary records found matching your filters.
                            </td>
                          </tr>
                        ) : (
                          paginatedRows.map((row: any, idx: number) => (
                            <tr key={row.id || idx} className="border-b border-border/60 hover:bg-accent/10 transition-colors">
                              <td className="px-3 py-1 text-[11px] mono text-muted-foreground text-center border-r border-border/30 bg-muted/5">
                                {(currentPage - 1) * rowsPerPage + idx + 1}
                              </td>
                              <td className="px-3 py-1 mono font-bold text-primary border-r border-border/30 whitespace-nowrap">{row.employee_id}</td>
                              <td className="px-3 py-1 font-medium border-r border-border/30 whitespace-nowrap">{row.employee_name}</td>
                              <td className="px-3 py-1 text-muted-foreground border-r border-border/30 whitespace-nowrap">{row.contractor}</td>
                              <td className="px-3 py-1 text-muted-foreground border-r border-border/30 whitespace-nowrap">{row.department}</td>
                              <td className="px-3 py-1 text-muted-foreground border-r border-border/30 whitespace-nowrap">{row.designation}</td>
                              <td className="px-3 py-1 mono text-right font-medium text-emerald-600 dark:text-emerald-400 border-r border-border/30 whitespace-nowrap">
                                {row.check_in}
                              </td>
                              <td className="px-3 py-1 mono text-right font-medium text-rose-500 dark:text-rose-400 border-r border-border/30 whitespace-nowrap">
                                {row.check_out}
                              </td>
                              <td className="px-3 py-1 mono text-right font-bold text-emerald-600 dark:text-emerald-400 border-r border-border/30 whitespace-nowrap">
                                {row.work_hrs}
                              </td>
                              <td className="px-3 py-1 mono text-right font-bold text-primary border-r border-border/30 whitespace-nowrap">
                                {row.total_hrs}
                              </td>
                              <td className="px-3 py-1 mono text-right font-bold whitespace-nowrap">
                                {row.is_comp_off_applied ? (
                                  <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                                    Comp Off Applied ({row.applied_days === 0.5 ? "0.5 Day" : "1.0 Day"})
                                  </span>
                                ) : row.is_comp_off_used ? (
                                  <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                                    Used ({row.used_days === 0.5 ? "0.5 Day" : "1.0 Day"})
                                  </span>
                                ) : row.comp_off_hrs !== "—" ? (
                                  <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                                    {row.comp_off_hrs} (Available)
                                  </span>
                                ) : (
                                  <span className="text-muted-foreground">{row.comp_off_hrs}</span>
                                )}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  )}

                  {/* Tab 2: All Transactions Table */}
                  {activeTab === "all_transactions" && (
                    <table className="w-full text-xs border-collapse min-w-[1100px]">
                      <thead className="bg-muted/40 border-b border-border sticky top-0 z-10 backdrop-blur-sm">
                        <tr className="text-left font-bold text-[11px] uppercase tracking-wider text-black dark:text-white">
                          <th className="px-3 py-1.5 border-r border-border/40 w-12 text-center">S.no</th>
                          <th className="px-3 py-1.5 border-r border-border/40 whitespace-nowrap">
                            <ColumnFilterHeader
                              columnKey="emp_code"
                              label="Employee Code"
                              state={colState}
                              onStateChange={setColState}
                              data={allTransactionsRows}
                            />
                          </th>
                          <th className="px-3 py-1.5 border-r border-border/40 whitespace-nowrap">
                            <ColumnFilterHeader
                              columnKey="emp_name"
                              label="Employee Name"
                              state={colState}
                              onStateChange={setColState}
                              data={allTransactionsRows}
                            />
                          </th>
                          <th className="px-3 py-1.5 border-r border-border/40 whitespace-nowrap">
                            <ColumnFilterHeader
                              columnKey="date"
                              label="Date"
                              state={colState}
                              onStateChange={setColState}
                              data={allTransactionsRows}
                            />
                          </th>
                          <th className="px-3 py-1.5 border-r border-border/40 whitespace-nowrap">
                            <ColumnFilterHeader
                              columnKey="contractor"
                              label="Contractor"
                              state={colState}
                              onStateChange={setColState}
                              data={allTransactionsRows}
                            />
                          </th>
                          <th className="px-3 py-1.5 border-r border-border/40 whitespace-nowrap">
                            <ColumnFilterHeader
                              columnKey="department"
                              label="Department"
                              state={colState}
                              onStateChange={setColState}
                              data={allTransactionsRows}
                            />
                          </th>
                          <th className="px-3 py-1.5 border-r border-border/40 whitespace-nowrap">
                            <ColumnFilterHeader
                              columnKey="designation"
                              label="Designation"
                              state={colState}
                              onStateChange={setColState}
                              data={allTransactionsRows}
                            />
                          </th>
                          <th className="px-3 py-1.5 border-r border-border/40 whitespace-nowrap">
                            <ColumnFilterHeader
                              columnKey="area"
                              label="Area"
                              state={colState}
                              onStateChange={setColState}
                              data={allTransactionsRows}
                            />
                          </th>
                          <th className="px-3 py-1.5 border-r border-border/40 whitespace-nowrap">
                            <ColumnFilterHeader
                              columnKey="terminal"
                              label="Terminal Alias / SN"
                              state={colState}
                              onStateChange={setColState}
                              data={allTransactionsRows}
                            />
                          </th>
                          <th className="px-3 py-1.5 text-right whitespace-nowrap">
                            <ColumnFilterHeader
                              columnKey="punch_summary"
                              label="Punch Summary"
                              state={colState}
                              onStateChange={setColState}
                              data={allTransactionsRows}
                              className="justify-end"
                            />
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {isLoading ? (
                          <tr>
                            <td colSpan={10} className="text-center py-8 text-muted-foreground">
                              Loading biometric transactions...
                            </td>
                          </tr>
                        ) : paginatedRows.length === 0 ? (
                          <tr>
                            <td colSpan={10} className="text-center py-8 text-muted-foreground">
                              No attendance transaction records match your filters.
                            </td>
                          </tr>
                        ) : (
                          paginatedRows.map((row: any, idx: number) => {
                            const isExpanded = expandedAllTxRowIds.has(row.id);

                            return (
                              <React.Fragment key={row.id || idx}>
                                <tr
                                  className={`border-b border-border/60 transition-colors align-middle ${
                                    isExpanded ? "bg-muted/30" : "hover:bg-accent/10"
                                  }`}
                                >
                                  <td className="px-3 py-1 text-[11px] mono text-muted-foreground text-center border-r border-border/30 bg-muted/5 align-middle">
                                    {(currentPage - 1) * rowsPerPage + idx + 1}
                                  </td>
                                  <td className="px-3 py-1 mono font-bold text-primary border-r border-border/30 whitespace-nowrap align-middle">
                                    {row.emp_code}
                                  </td>
                                  <td className="px-3 py-1 font-medium border-r border-border/30 whitespace-nowrap align-middle">
                                    {row.emp_name}
                                  </td>
                                  <td className="px-3 py-1 mono font-semibold text-foreground border-r border-border/30 whitespace-nowrap align-middle">
                                    {row.date}
                                  </td>
                                  <td className="px-3 py-1 text-muted-foreground border-r border-border/30 whitespace-nowrap align-middle">
                                    {row.contractor}
                                  </td>
                                  <td className="px-3 py-1 text-muted-foreground border-r border-border/30 whitespace-nowrap align-middle">
                                    {row.department}
                                  </td>
                                  <td className="px-3 py-1 text-muted-foreground border-r border-border/30 whitespace-nowrap align-middle">
                                    {row.designation}
                                  </td>
                                  <td className="px-3 py-1 text-muted-foreground border-r border-border/30 whitespace-nowrap align-middle">
                                    {row.area}
                                  </td>
                                  <td className="px-3 py-1 text-muted-foreground border-r border-border/30 whitespace-nowrap align-middle">
                                    {row.terminal}
                                  </td>
                                  <td className="px-3 py-1 text-right whitespace-nowrap align-middle">
                                    <div className="flex items-center justify-end gap-1.5 flex-wrap">
                                      {row.check_in_count > 0 && (
                                        <Badge
                                          variant="outline"
                                          className="gap-1 font-semibold text-[10px] bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-700/50"
                                        >
                                          <LogIn className="h-2.5 w-2.5" /> {row.check_in_count} In
                                        </Badge>
                                      )}
                                      {row.check_out_count > 0 && (
                                        <Badge
                                          variant="outline"
                                          className="gap-1 font-semibold text-[10px] bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-700/50"
                                        >
                                          <LogOut className="h-2.5 w-2.5" /> {row.check_out_count} Out
                                        </Badge>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => toggleAllTxRowExpand(row.id)}
                                        className="inline-flex items-center gap-1 text-[10px] font-medium text-primary hover:text-primary/80 bg-primary/10 hover:bg-primary/15 px-1.5 py-0.5 rounded-md border border-primary/20 transition-all cursor-pointer shadow-2xs"
                                        title={isExpanded ? "Collapse details" : "Click to view all individual punches"}
                                      >
                                        <span>
                                          {isExpanded
                                            ? "Collapse"
                                            : `${row.total_punches} ${row.total_punches === 1 ? "Punch" : "Punches"}`}
                                        </span>
                                        {isExpanded ? (
                                          <ChevronUp className="h-3 w-3" />
                                        ) : (
                                          <ChevronDown className="h-3 w-3" />
                                        )}
                                      </button>
                                    </div>
                                  </td>
                                </tr>

                                {/* Collapsible Drawer row */}
                                {isExpanded && (
                                  <tr className="bg-muted/15 border-b border-border/60 animate-in fade-in-50 duration-150">
                                    <td colSpan={10} className="py-2 px-3">
                                      <div className="bg-card border border-border/80 rounded-md p-2 shadow-2xs w-full">
                                        <div className="flex items-center justify-between border-b border-border/50 pb-1 text-xs text-muted-foreground font-medium mb-1 px-0.5">
                                          <span className="flex items-center gap-1.5 text-foreground font-semibold text-xs">
                                            <Clock className="w-3 h-3 text-primary" />
                                            Individual Punches for {row.emp_name} ({row.emp_code}) on {row.date}
                                          </span>
                                          <span className="text-[10px] text-muted-foreground font-semibold">Total: {row.total_punches} events</span>
                                        </div>
                                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5">
                                          {row.punches.map((p: any, pIdx: number) => (
                                            <div
                                              key={p.id || pIdx}
                                              className="flex items-center justify-between gap-2 text-xs py-0.5 px-2 rounded bg-muted/30 border border-border/40 hover:bg-muted/60 transition-colors"
                                            >
                                              <div className="flex items-center gap-1.5 min-w-0">
                                                <span className="font-mono text-[10px] font-bold text-muted-foreground shrink-0">
                                                  {pIdx + 1}.
                                                </span>
                                                <Badge
                                                  variant="outline"
                                                  className={`gap-1 font-semibold text-[10px] shrink-0 ${
                                                    p.isCheckIn
                                                      ? "bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-700/50"
                                                      : p.isCheckOut
                                                        ? "bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-700/50"
                                                        : "bg-blue-100 text-blue-800 border-blue-300 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-700/50"
                                                  }`}
                                                >
                                                  {p.isCheckIn ? (
                                                    <>
                                                      <LogIn className="h-2.5 w-2.5" /> Check In
                                                    </>
                                                  ) : p.isCheckOut ? (
                                                    <>
                                                      <LogOut className="h-2.5 w-2.5" /> Check Out
                                                    </>
                                                  ) : (
                                                    p.punch_state_label
                                                  )}
                                                </Badge>
                                                <span className="font-mono text-xs font-semibold text-foreground shrink-0">
                                                  {p.time_display}
                                                </span>
                                              </div>
                                              <div className="text-[10px] text-muted-foreground truncate text-right">
                                                {p.terminal && p.terminal !== "—"
                                                  ? p.terminal
                                                  : p.area && p.area !== "—"
                                                    ? p.area
                                                    : ""}
                                              </div>
                                            </div>
                                          ))}
                                        </div>
                                      </div>
                                    </td>
                                  </tr>
                                )}
                              </React.Fragment>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  )}
                </div>

                {/* Pagination Controls docked within the table container */}
                {totalItems > 0 && (
                  <div style={{ display: "none" }} className="border-t border-border bg-card px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 shrink-0 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="text-muted-foreground font-medium">Rows per page:</span>
                      <Select
                        value={String(rowsPerPage)}
                        onValueChange={(v) => {
                          setRowsPerPage(Number(v));
                          setCurrentPage(1);
                        }}
                      >
                        <SelectTrigger className="h-7 w-[72px] text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="20">20</SelectItem>
                          <SelectItem value="25">25</SelectItem>
                          <SelectItem value="50">50</SelectItem>
                          <SelectItem value="100">100</SelectItem>
                          <SelectItem value="500">500</SelectItem>
                          <SelectItem value="1000">1000</SelectItem>
                          <SelectItem value="99999">All</SelectItem>
                        </SelectContent>
                      </Select>
                      <span className="text-muted-foreground font-medium ml-2">
                        Showing {totalItems === 0 ? 0 : (currentPage - 1) * rowsPerPage + 1} to{" "}
                        {Math.min(currentPage * rowsPerPage, totalItems)} of {totalItems}
                      </span>
                    </div>

                    <div className="flex items-center gap-3">
                      <span className="text-muted-foreground font-medium">
                        Page {currentPage} of {totalPages}
                      </span>
                      <div className="flex items-center gap-1">
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-7 px-2.5 text-xs"
                          disabled={currentPage <= 1}
                          onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                        >
                          Prev
                        </Button>
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-7 px-2.5 text-xs"
                          disabled={currentPage >= totalPages}
                          onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                        >
                          Next
                        </Button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}