import { createFileRoute, Link, useSearch } from "@tanstack/react-router";
import React, { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { PageHeader } from "@/components/PageHeader";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DateRangePicker } from "@/components/ui/date-range-picker";
import { DateRange } from "react-day-picker";
import { format, subDays, addDays } from "date-fns";
import {
  Clock,
  RotateCcw,
  Play,
  AlertTriangle,
  Search,
  Download,
  FileSpreadsheet,
  Building2,
  MapPin,
  Filter,
  ArrowLeft,
  Users,
  XCircle,
  CalendarDays,
  Repeat
} from "lucide-react";
import {
  fetchVendorTransactions,
  fetchVendorEmployees,
  fetchVendorAreas,
  fetchVendorDepartments
} from "@/lib/attendance-api";
import { useDatabaseEmployees, getDatabaseEmployee, getCanonicalEmpCode } from "@/lib/db-employees";
import { exportRowsToExcel } from "@/lib/excel";
import {
  ColumnFilterHeader,
  emptyColumnFilterState,
  applyColumnFilters,
  type ColumnFilterState,
} from "@/components/ui/column-filter";

export const Route = createFileRoute("/hr/attendance/error/punches")({
  head: () => ({ meta: [{ title: "Error Punches · HR" }] }),
  validateSearch: (search: Record<string, unknown>) => {
    return {
      from: search.from as string | undefined,
      to: search.to as string | undefined,
      type: search.type as "area" | "department" | undefined,
      selectedArea: search.selectedArea as string | undefined,
      selectedDept: search.selectedDept as string | undefined,
    };
  },
  component: ErrorPunchesPage,
});

export function ErrorPunchesPage() {
  const searchParams = useSearch({ from: "/hr/attendance/error/punches" });

  // 1. Initial State from Search Params or Defaults (Yesterday to Today)
  const today = new Date();
  const yesterday = subDays(today, 1);

  const initialFrom = searchParams.from ? new Date(searchParams.from) : yesterday;
  const initialTo = searchParams.to ? new Date(searchParams.to) : today;

  const [dateRange, setDateRange] = useState<DateRange | undefined>({
    from: initialFrom,
    to: initialTo,
  });

  const [filterType, setFilterType] = useState<"area" | "department">(searchParams.type || "area");
  const [selectedArea, setSelectedArea] = useState<string>(searchParams.selectedArea || "all");
  const [selectedDept, setSelectedDept] = useState<string>(searchParams.selectedDept || "all");

  const [searchTerm, setSearchTerm] = useState<string>("");
  const [colState, setColState] = useState<ColumnFilterState>(emptyColumnFilterState);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [rowsPerPage, setRowsPerPage] = useState<number>(1000000);

  // Fetch Areas and Departments for filter dropdowns
  const { data: areasResp } = useQuery({
    queryKey: ["vendor_areas_api"],
    queryFn: async () => fetchVendorAreas(),
  });

  const { data: deptsResp } = useQuery({
    queryKey: ["vendor_departments_api"],
    queryFn: async () => fetchVendorDepartments(),
  });

  // Fetch Vendor Employees (supplementary fallback)
  const { data: employeesResp, isLoading: isLoadingEmp } = useQuery({
    queryKey: ["vendor_employees_api"],
    queryFn: async () => fetchVendorEmployees(),
  });

  // Fetch unified database employees from the database tables:
  // 1. vme_staff (or hr_employees)
  // 2. blue_collar_employees
  // 3. subcontractor_labour
  const { data: dbEmployeesMap, isLoading: isLoadingDbEmp } = useDatabaseEmployees();

  // Extract unique areas for dropdown from all available database sources & API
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
    // Guarantee core operational areas
    ["Factory", "KPR"].forEach(a => {
      if (!areasMap.has(a.toLowerCase())) areasMap.set(a.toLowerCase(), a);
    });
    return Array.from(areasMap.values()).sort((a, b) => a.localeCompare(b));
  }, [areasResp?.data, employeesResp?.data, dbEmployeesMap]);

  // Extract unique departments and contractors for dropdown from Database tables & API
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

  // Datetime query range strings (full 24-hour day range)
  const safeStart = dateRange?.from ? format(dateRange.from, "yyyy-MM-dd") : format(new Date(), "yyyy-MM-dd");
  const safeEnd = dateRange?.to ? format(dateRange.to, "yyyy-MM-dd") : safeStart;
  const startDateTime = `${safeStart} 00:00:00`;
  const endDateTime = `${safeEnd} 23:59:59`;

  let nextDayStr = safeEnd;
  try {
    nextDayStr = format(addDays(new Date(safeEnd), 1), "yyyy-MM-dd");
  } catch (e) {
    nextDayStr = safeEnd;
  }
  const queryEndDateTime = `${nextDayStr} 23:59:59`;

  // Fetch Attendance Transactions from GET /iclock/api/transactions/
  const {
    data: transactionsResp,
    isLoading: isLoadingTx,
    error: errorTx,
    refetch,
  } = useQuery({
    queryKey: ["vendor_transactions_api_error_punches", startDateTime, queryEndDateTime],
    queryFn: async () =>
      fetchVendorTransactions({
        startTime: startDateTime,
        endTime: queryEndDateTime,
        pageSize: 10000,
      }),
  });

  // Supplementary vendor Employee Map
  const empMap = useMemo(() => {
    const map = new Map<string, any>();
    if (employeesResp?.data) {
      employeesResp.data.forEach((emp: any) => {
        if (emp.emp_code) {
          map.set(String(emp.emp_code).toUpperCase(), emp);
        }
      });
    }
    return map;
  }, [employeesResp?.data]);

  // =========================================================================
  // Error Punches Detection Logic (Continuous Check Ins / Check Outs)
  // Takes check-in & checkout timestamps from GET /iclock/api/transactions/
  // and matches Emp ID, Name, Contractor, and Department from the 3 database tables:
  // 1. vme_staff / hr_employees
  // 2. blue_collar_employees
  // 3. subcontractor_labour
  // =========================================================================
  const errorPunchRecords = useMemo(() => {
    if (!transactionsResp?.data) return [];

    // Group punches by employee code
    const empPunchesMap = new Map<string, any[]>();

    transactionsResp.data.forEach((tx: any) => {
      if (!tx.punch_time) return;
      const punchTimeStr = tx.punch_time;
      if (punchTimeStr < startDateTime || punchTimeStr > queryEndDateTime) return;

      const empCode = getCanonicalEmpCode(tx.emp_code, dbEmployeesMap);
      if (!empCode) return;

      const dateObj = new Date(punchTimeStr);
      if (isNaN(dateObj.getTime())) return;

      if (!empPunchesMap.has(empCode)) {
        empPunchesMap.set(empCode, []);
      }

      empPunchesMap.get(empCode)!.push({
        ...tx,
        dateObj,
        punchStateStr: String(tx.punch_state ?? ""),
      });
    });

    const errorList: Array<{
      id: string;
      empCode: string;
      empName: string;
      contractor: string;
      department: string;
      area: string;
      rawDate: string;
      formattedDate: string; // dd/MM/yyyy format
      checkIns: number;
      checkOuts: number;
      diff: number;
      hasContinuousCheckIn: boolean;
      hasContinuousCheckOut: boolean;
      errorType: string;
      firstPunchTimeMs: number;
      sortedPunches: Array<{
        time: string;
        formattedTime: string; // 12-hour hh:mm:ss a
        state: string;
        stateLabel: string;
        terminal: string;
        isContinuous: boolean;
      }>;
    }> = [];

    Array.from(empPunchesMap.entries()).forEach(([empCode, rawPunches]) => {
      // Sort punches chronologically (ascending)
      rawPunches.sort((a, b) => a.dateObj.getTime() - b.dateObj.getTime());

      // Group punches by Date (yyyy-MM-dd)
      const punchesByDate = new Map<string, any[]>();

      rawPunches.forEach((p) => {
        const dateStr = format(p.dateObj, "yyyy-MM-dd");
        if (!punchesByDate.has(dateStr)) {
          punchesByDate.set(dateStr, []);
        }
        punchesByDate.get(dateStr)!.push(p);
      });

      punchesByDate.forEach((dayPunches, dateStr) => {
        // Date range filter check
        if (dateStr < safeStart || dateStr > safeEnd) return;

        let hasContinuousCheckIn = false;
        let hasContinuousCheckOut = false;
        let inCount = 0;
        let outCount = 0;

        for (let i = 0; i < dayPunches.length; i++) {
          const current = dayPunches[i];
          const currentState = current.punchStateStr;

          if (currentState === "0") inCount++;
          else if (currentState === "1") outCount++;
          else inCount++;

          // Check adjacent punch for continuous/duplicate state
          if (i < dayPunches.length - 1) {
            const next = dayPunches[i + 1];
            const nextState = next.punchStateStr;

            if (currentState === "0" && nextState === "0") {
              hasContinuousCheckIn = true;
            } else if (currentState === "1" && nextState === "1") {
              hasContinuousCheckOut = true;
            }
          }
        }

        const isCountMismatch = inCount !== outCount;
        const isError = hasContinuousCheckIn || hasContinuousCheckOut || isCountMismatch;

        if (isError) {
          const dbEmp = getDatabaseEmployee(dbEmployeesMap, empCode);
          const emp = empMap.get(empCode.toUpperCase()) || {};
          const cleanCode = String(empCode).trim();
          const vendorName = `${emp.first_name || ""} ${emp.last_name || ""}`.trim() || emp.name || emp.full_name || emp.nickname || "";
          const resolvedEmpName = (dbEmp?.name && dbEmp.name !== cleanCode && isNaN(Number(dbEmp.name)))
            ? dbEmp.name
            : (vendorName && vendorName !== cleanCode && isNaN(Number(vendorName)))
              ? vendorName
              : (dbEmp?.name || vendorName || empCode);
          const resolvedContractor = dbEmp?.contractor || (emp.category === "staff" ? "Staff" : emp.category || "—");
          
          let resolvedDept = dbEmp?.department;
          if (!resolvedDept || resolvedDept === "—") {
            if (emp.department) {
              resolvedDept = typeof emp.department === "object" ? emp.department.dept_name || emp.department.name || "" : String(emp.department);
            } else if (emp.dept_name) {
              resolvedDept = String(emp.dept_name);
            } else if (dayPunches[0]?.dept_name) {
              resolvedDept = String(dayPunches[0].dept_name);
            }
          }
          resolvedDept = resolvedDept || "—";

          // Area Filter
          const targetArea = String(selectedArea || "all").toLowerCase();
          if (filterType === "area" && targetArea !== "all") {
            const txArea = String(dayPunches[0]?.area_alias || dayPunches[0]?.area_name || dayPunches[0]?.terminal_alias || "").toLowerCase();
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
            if (!matchesArea) return;
          }

          // Department / Contractor Filter
          const targetDept = String(selectedDept || "all").toLowerCase();
          if (filterType === "department" && targetDept !== "all") {
            const matchesDept = resolvedDept.toLowerCase().includes(targetDept) ||
              resolvedContractor.toLowerCase().includes(targetDept) ||
              (targetDept.includes("staff") && (resolvedContractor.toLowerCase().includes("staff") || dbEmp?.sourceTable === "vme_staff")) ||
              (targetDept.includes("rathinam") && (resolvedContractor.toLowerCase().includes("rathinam") || dbEmp?.sourceTable === "blue_collar_employees"));
            if (!matchesDept) return;
          }

          const area = dayPunches[0]?.area_alias || dayPunches[0]?.area_name || dayPunches[0]?.terminal_alias || emp.area_name || "—";
          const formattedDateStr = format(dayPunches[0].dateObj, "dd/MM/yyyy");

          // Build error status description
          const issues: string[] = [];
          if (hasContinuousCheckIn) issues.push("Continuous Check In");
          if (hasContinuousCheckOut) issues.push("Continuous Check Out");
          if (isCountMismatch) {
            if (inCount > outCount) issues.push(`Missing Check Out (${inCount} IN, ${outCount} OUT)`);
            else issues.push(`Missing Check In (${inCount} IN, ${outCount} OUT)`);
          }

          const errorType = issues.join(" | ");

          const sortedPunches = dayPunches.map((tx, idx) => {
            const pState = String(tx.punch_state ?? "");
            const stateLabel = pState === "0" ? "Check In" : pState === "1" ? "Check Out" : "Punch";
            const formattedTime = format(tx.dateObj, "hh:mm:ss a");

            const isContinuous =
              (idx < dayPunches.length - 1 && pState === String(dayPunches[idx + 1].punch_state ?? "")) ||
              (idx > 0 && pState === String(dayPunches[idx - 1].punch_state ?? ""));

            return {
              time: tx.punch_time,
              formattedTime,
              state: pState,
              stateLabel,
              terminal: tx.terminal_alias || tx.terminal_sn || "—",
              isContinuous,
            };
          });

          errorList.push({
            id: `${empCode}-${dateStr}`,
            empCode,
            empName: resolvedEmpName,
            contractor: resolvedContractor,
            department: resolvedDept,
            area,
            rawDate: dateStr,
            formattedDate: formattedDateStr,
            checkIns: inCount,
            checkOuts: outCount,
            diff: Math.abs(inCount - outCount),
            hasContinuousCheckIn,
            hasContinuousCheckOut,
            errorType,
            firstPunchTimeMs: dayPunches[0].dateObj.getTime(),
            sortedPunches,
          });
        }
      });
    });

    // Sort error records by department (A-Z) alphabetically, then chronologically by Date (descending) & Time (descending)
    errorList.sort((a, b) => {
      const deptA = String(a.department || "").trim();
      const deptB = String(b.department || "").trim();
      if (deptA !== deptB) {
        return deptA.localeCompare(deptB, undefined, { sensitivity: "base" });
      }
      if (a.rawDate !== b.rawDate) {
        return b.rawDate.localeCompare(a.rawDate);
      }
      return b.firstPunchTimeMs - a.firstPunchTimeMs;
    });

    return errorList;
  }, [transactionsResp?.data, startDateTime, queryEndDateTime, safeStart, safeEnd, dbEmployeesMap, empMap, filterType, selectedArea, selectedDept]);

  // Statistics calculation
  const stats = useMemo(() => {
    let continuousIns = 0;
    let continuousOuts = 0;
    let missingPunches = 0;
    const empSet = new Set<string>();

    errorPunchRecords.forEach((r) => {
      empSet.add(r.empCode);
      if (r.hasContinuousCheckIn) continuousIns++;
      if (r.hasContinuousCheckOut) continuousOuts++;
      if (r.checkIns !== r.checkOuts) missingPunches++;
    });

    return {
      totalErrorDays: errorPunchRecords.length,
      affectedEmployees: empSet.size,
      continuousIns,
      continuousOuts,
      missingPunches,
    };
  }, [errorPunchRecords]);

  // Local Search & Column Filter
  const filteredRecords = useMemo(() => {
    let list = errorPunchRecords;
    const term = searchTerm.trim().toLowerCase();
    if (term) {
      list = list.filter(
        (r) =>
          r.formattedDate.toLowerCase().includes(term) ||
          r.empCode.toLowerCase().includes(term) ||
          r.empName.toLowerCase().includes(term) ||
          r.contractor.toLowerCase().includes(term) ||
          r.department.toLowerCase().includes(term) ||
          r.area.toLowerCase().includes(term) ||
          r.errorType.toLowerCase().includes(term)
      );
    }
    return applyColumnFilters(list, colState, (r, key) => {
      if (key === "checkIns") return String(r.checkIns);
      if (key === "checkOuts") return String(r.checkOuts);
      return String((r as any)[key] ?? "");
    });
  }, [errorPunchRecords, searchTerm, colState]);

  // Pagination
  const totalItems = filteredRecords.length;
  const totalPages = Math.ceil(totalItems / rowsPerPage) || 1;
  const paginatedRows = useMemo(() => {
    const start = (currentPage - 1) * rowsPerPage;
    return filteredRecords.slice(start, start + rowsPerPage);
  }, [filteredRecords, currentPage, rowsPerPage]);

  // Export Error Punches to Excel
  const handleExport = () => {
    if (!filteredRecords.length) return;

    const exportData = filteredRecords.map((r) => ({
      date: r.formattedDate, // dd/MM/yyyy
      emp_code: r.empCode,
      emp_name: r.empName,
      contractor: r.contractor,
      department: r.department,
      area: r.area,
      check_ins: r.checkIns,
      check_outs: r.checkOuts,
      issue: r.errorType,
      punch_timeline: r.sortedPunches.map((p) => `${p.formattedTime} (${p.stateLabel})`).join(" | "),
    }));

    const exportCols = [
      { header: "Date (dd/mm/yyyy)", key: "date" as const },
      { header: "Employee Code", key: "emp_code" as const },
      { header: "Employee Name", key: "emp_name" as const },
      { header: "Contractor", key: "contractor" as const },
      { header: "Department", key: "department" as const },
      { header: "Area", key: "area" as const },
      { header: "Check Ins Count", key: "check_ins" as const },
      { header: "Check Outs Count", key: "check_outs" as const },
      { header: "Error Type / Issue", key: "issue" as const },
      { header: "Punch Timeline (12-Hr A.M./P.M.)", key: "punch_timeline" as const },
    ];

    exportRowsToExcel(exportData, exportCols, `Error_Punches_Report_${safeStart}_to_${safeEnd}.xlsx`);
  };

  const handleResetDefaults = () => {
    setDateRange({ from: subDays(new Date(), 1), to: new Date() });
    setFilterType("area");
    setSelectedArea("all");
    setSelectedDept("all");
    setSearchTerm("");
    setColState(emptyColumnFilterState);
  };

  const isLoading = isLoadingTx || isLoadingEmp || isLoadingDbEmp;

  return (
    <div className="flex flex-col bg-background h-[calc(100vh-56px)] overflow-hidden">
      <div className="flex items-center justify-between px-3 sm:px-4 py-2 border-b border-border bg-card shrink-0">
        <div className="flex items-center gap-2.5">
          <Link
            to="/hr/attendance"
            className="flex items-center gap-1 text-xs font-semibold text-muted-foreground hover:text-foreground transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Attendance
          </Link>
          <span className="text-muted-foreground font-bold">|</span>
          <div className="flex items-center gap-1.5 text-amber-600 dark:text-amber-400 font-bold text-base">
            <AlertTriangle className="w-4 h-4" /> Error Punches Report
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="outline" className="mono text-xs bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30 font-bold px-2.5 py-0.5">
            Total Error Days: {stats.totalErrorDays}
          </Badge>
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-hidden flex flex-col bg-background p-2.5 sm:p-3 gap-2">
        {/* Summary Stat Cards */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2 shrink-0">
          <Card className="border-amber-500/30 bg-amber-500/5 shadow-2xs">
            <CardContent className="p-2 sm:p-2.5 flex items-center gap-2.5">
              <div className="p-2 rounded-lg bg-amber-500/20 text-amber-600 dark:text-amber-400 shrink-0">
                <AlertTriangle className="w-4 h-4" />
              </div>
              <div>
                <div className="text-[11px] text-muted-foreground font-semibold leading-none">Total Error Days</div>
                <div className="text-lg font-bold mono text-amber-700 dark:text-amber-300 leading-tight mt-1">{stats.totalErrorDays}</div>
              </div>
            </CardContent>
          </Card>

          <Card className="border-rose-500/30 bg-rose-500/5 shadow-2xs">
            <CardContent className="p-2 sm:p-2.5 flex items-center gap-2.5">
              <div className="p-2 rounded-lg bg-rose-500/20 text-rose-600 dark:text-rose-400 shrink-0">
                <Repeat className="w-4 h-4" />
              </div>
              <div>
                <div className="text-[11px] text-muted-foreground font-semibold leading-none">Continuous Check Ins</div>
                <div className="text-lg font-bold mono text-rose-700 dark:text-rose-300 leading-tight mt-1">{stats.continuousIns}</div>
              </div>
            </CardContent>
          </Card>

          <Card className="border-blue-500/30 bg-blue-500/5 shadow-2xs">
            <CardContent className="p-2 sm:p-2.5 flex items-center gap-2.5">
              <div className="p-2 rounded-lg bg-blue-500/20 text-blue-600 dark:text-blue-400 shrink-0">
                <XCircle className="w-4 h-4" />
              </div>
              <div>
                <div className="text-[11px] text-muted-foreground font-semibold leading-none">Continuous Check Outs</div>
                <div className="text-lg font-bold mono text-blue-700 dark:text-blue-300 leading-tight mt-1">{stats.continuousOuts}</div>
              </div>
            </CardContent>
          </Card>

          <Card className="shadow-2xs">
            <CardContent className="p-2 sm:p-2.5 flex items-center gap-2.5">
              <div className="p-2 rounded-lg bg-primary/10 text-primary shrink-0">
                <Users className="w-4 h-4" />
              </div>
              <div>
                <div className="text-[11px] text-muted-foreground font-semibold leading-none">Affected Employees</div>
                <div className="text-lg font-bold mono leading-tight mt-1">{stats.affectedEmployees}</div>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Compact Single-Row Filter Toolbar */}
        <div className="bg-card p-2 rounded-lg border border-border shadow-2xs shrink-0 flex flex-wrap items-center justify-between gap-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2.5 flex-1">
            <div className="flex items-center gap-1.5 shrink-0">
              <span className="font-semibold text-foreground text-xs whitespace-nowrap">Date Range:</span>
              <DateRangePicker date={dateRange} setDate={setDateRange} className="w-56 [&>button]:h-8 [&>button]:text-xs" />
            </div>

            <div className="relative w-56 sm:w-64">
              <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                placeholder="Search date (dd/mm/yyyy), emp code, name..."
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setCurrentPage(1);
                }}
                className="pl-8 h-8 text-xs bg-background"
              />
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={handleResetDefaults}
              className="gap-1.5 h-8 text-xs cursor-pointer px-2.5"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset
            </Button>
            <Button
              variant="default"
              size="sm"
              onClick={() => refetch()}
              disabled={isLoading}
              className="gap-1.5 h-8 text-xs font-semibold px-3 bg-primary text-primary-foreground shadow-2xs cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 fill-current" /> {isLoading ? "Updating..." : "Generate Report"}
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={handleExport}
              disabled={filteredRecords.length === 0}
              className="gap-1.5 h-8 text-xs font-semibold px-2.5"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" /> Export Excel
            </Button>
          </div>
        </div>

        {/* Main Error Punches Data Table */}
        <div className="flex-1 min-h-0 bg-card border border-border rounded-lg overflow-hidden shadow-2xs flex flex-col">
          <div className="flex-1 min-h-0 overflow-auto">
            <table className="w-full text-xs border-collapse min-w-[1000px]">
              <thead className="bg-muted/40 border-b border-border sticky top-0 z-10 backdrop-blur-sm">
                <tr className="text-left font-bold text-[11px] uppercase tracking-wider text-black dark:text-white">
                  <th className="px-3 py-2.5 border-r border-border/40 w-12 text-center">S.no</th>
                  <th className="px-3 py-2.5 border-r border-border/40 whitespace-nowrap">
                    <ColumnFilterHeader columnKey="formattedDate" label="Date (dd/mm/yyyy)" state={colState} onStateChange={setColState} data={errorPunchRecords} />
                  </th>
                  <th className="px-3 py-2.5 border-r border-border/40 whitespace-nowrap">
                    <ColumnFilterHeader columnKey="empCode" label="Emp Code" state={colState} onStateChange={setColState} data={errorPunchRecords} />
                  </th>
                  <th className="px-3 py-2.5 border-r border-border/40 whitespace-nowrap">
                    <ColumnFilterHeader columnKey="empName" label="Employee Name" state={colState} onStateChange={setColState} data={errorPunchRecords} />
                  </th>
                  <th className="px-3 py-2.5 border-r border-border/40 whitespace-nowrap">
                    <ColumnFilterHeader columnKey="contractor" label="Contractor" state={colState} onStateChange={setColState} data={errorPunchRecords} />
                  </th>
                  <th className="px-3 py-2.5 border-r border-border/40 whitespace-nowrap">
                    <ColumnFilterHeader columnKey="department" label="Department" state={colState} onStateChange={setColState} data={errorPunchRecords} />
                  </th>
                  <th className="px-3 py-2.5 border-r border-border/40 whitespace-nowrap">
                    <ColumnFilterHeader columnKey="area" label="Area" state={colState} onStateChange={setColState} data={errorPunchRecords} />
                  </th>
                  <th className="px-2.5 py-2.5 border-r border-border/40 text-center whitespace-nowrap">
                    <ColumnFilterHeader columnKey="checkIns" label="INs" state={colState} onStateChange={setColState} data={errorPunchRecords} />
                  </th>
                  <th className="px-2.5 py-2.5 border-r border-border/40 text-center whitespace-nowrap">
                    <ColumnFilterHeader columnKey="checkOuts" label="OUTs" state={colState} onStateChange={setColState} data={errorPunchRecords} />
                  </th>
                  <th className="px-3 py-2.5 border-r border-border/40 whitespace-nowrap">
                    <ColumnFilterHeader columnKey="errorType" label="Error Status" state={colState} onStateChange={setColState} data={errorPunchRecords} />
                  </th>
                  <th className="px-3 py-2.5 whitespace-nowrap">Punch Timeline (Continuous Highlighted)</th>
                </tr>
              </thead>
              <tbody>
                {isLoading ? (
                  <tr>
                    <td colSpan={11} className="text-center py-12 text-muted-foreground">
                      Scanning attendance logs for continuous Check In / Check Out errors...
                    </td>
                  </tr>
                ) : paginatedRows.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="text-center py-12 text-muted-foreground">
                      No continuous Check In or Check Out error punches found matching your filters!
                    </td>
                  </tr>
                ) : (
                  paginatedRows.map((row, idx) => (
                    <tr key={row.id || idx} className="border-b border-border/60 hover:bg-accent/10 transition-colors">
                      <td className="px-3 py-2 text-[11px] mono text-muted-foreground text-center border-r border-border/30 bg-muted/5">
                        {(currentPage - 1) * rowsPerPage + idx + 1}
                      </td>
                      <td className="px-3 py-2 mono font-bold text-foreground border-r border-border/30 whitespace-nowrap">
                        {row.formattedDate}
                      </td>
                      <td className="px-3 py-2 mono font-bold text-primary border-r border-border/30 whitespace-nowrap">
                        {row.empCode}
                      </td>
                      <td className="px-3 py-2 font-medium border-r border-border/30 whitespace-nowrap">
                        {row.empName}
                      </td>
                      <td className="px-3 py-2 text-muted-foreground border-r border-border/30 whitespace-nowrap font-medium text-amber-700 dark:text-amber-400">
                        {row.contractor}
                      </td>
                      <td className="px-3 py-2 text-muted-foreground border-r border-border/30 whitespace-nowrap">
                        {row.department}
                      </td>
                      <td className="px-3 py-2 text-muted-foreground border-r border-border/30 whitespace-nowrap">
                        {row.area}
                      </td>
                      <td className="px-2.5 py-2 text-center mono font-bold text-emerald-600 dark:text-emerald-400 border-r border-border/30 whitespace-nowrap">
                        {row.checkIns}
                      </td>
                      <td className="px-2.5 py-2 text-center mono font-bold text-rose-500 dark:text-rose-400 border-r border-border/30 whitespace-nowrap">
                        {row.checkOuts}
                      </td>
                      <td className="px-3 py-2 border-r border-border/30 whitespace-nowrap">
                        <Badge variant="outline" className="text-[11px] bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30 font-semibold">
                          {row.errorType}
                        </Badge>
                      </td>
                      <td className="px-3 py-1.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {row.sortedPunches.map((p, pIdx) => {
                            const isCheckIn = p.state === "0";
                            const isCheckOut = p.state === "1";

                            let pClass = isCheckIn
                              ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800"
                              : isCheckOut
                              ? "bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-300 dark:border-rose-800"
                              : "bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 border-blue-300 dark:border-blue-800";

                            if (p.isContinuous) {
                              pClass += " ring-2 ring-amber-500/70 dark:ring-amber-400/80 font-bold";
                            }

                            return (
                              <span
                                key={pIdx}
                                className={`inline-flex items-center gap-1 px-1.5 py-0.5 text-[10.5px] font-mono rounded border ${pClass}`}
                                title={`Terminal: ${p.terminal}${p.isContinuous ? " (Continuous Duplicate Punch)" : ""}`}
                              >
                                <span>{p.formattedTime}</span>
                                <span className="text-[9.5px] uppercase opacity-90">({p.stateLabel})</span>
                              </span>
                            );
                          })}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination Controls */}
          {totalItems > 0 && (
            <div style={{ display: "none" }} className="shrink-0 flex flex-wrap items-center justify-between gap-3 py-2 px-3 border-t border-border bg-card text-xs">
              <div className="flex items-center gap-2">
                <span className="text-muted-foreground font-medium">Rows per page:</span>
                <Select
                  value={String(rowsPerPage)}
                  onValueChange={(v) => {
                    setRowsPerPage(Number(v));
                    setCurrentPage(1);
                  }}
                >
                  <SelectTrigger className="h-7 w-[70px] text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="10">10</SelectItem>
                    <SelectItem value="25">25</SelectItem>
                    <SelectItem value="50">50</SelectItem>
                    <SelectItem value="100">100</SelectItem>
                    <SelectItem value="500">500</SelectItem>
                    <SelectItem value="1000">1000</SelectItem>
                    <SelectItem value="99999">All</SelectItem>
                  </SelectContent>
                </Select>
                <span className="text-muted-foreground font-medium ml-2">
                  Showing {totalItems} error records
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
      </div>
    </div>
  );
}
