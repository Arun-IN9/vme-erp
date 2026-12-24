import { cn } from "@/lib/utils";
import { createFileRoute, useRouterState } from "@tanstack/react-router";
import React, { useState, useMemo, useEffect, useRef, useCallback } from "react";
import { toast } from "sonner";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader, StatCard } from "@/components/PageHeader";
import { exportPayrollToExcel, PayrollExportRow, exportStyledTableToExcel } from "@/lib/excel";
import { exportTableToPdf, exportPayrollToPdf } from "@/lib/pdf";
import { StatusBadge } from "@/components/StatusBadge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Users, CalendarCheck, Calendar, Clock, BadgeIndianRupee, HardHat, LayoutDashboard, Download, Printer, Mail, Filter, FileSpreadsheet, CheckCircle2, XCircle, AlertCircle, Loader2, ArrowLeft, ArrowUpRight, FileText, MapPin, Search } from "lucide-react";
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip, ResponsiveContainer, BarChart, Bar, PieChart, Pie, Cell } from "recharts";
import { fmtINR } from "@/lib/hr-utils";
import * as XLSX from "xlsx";
import { fetchVendorTransactions, fetchVendorEmployees, fetchVendorDepartments, fetchVendorAreas, fetchVendorEmployeeByCode } from "@/lib/attendance-api";
import { useDatabaseEmployees, fetchDatabaseEmployeesMap, getDatabaseEmployee, getCanonicalEmpCode, normalizeWorkingLocation } from "@/lib/db-employees";
import { fetchAllFaceRegistrations } from "@/lib/face-attendance-api";
import { VendorAttendanceTable } from "@/components/hr/VendorAttendanceTable";
import { AttendanceDetailModal } from "@/components/hr/AttendanceDetailModal";
import { computeEmployeeAttendanceShifts } from "@/lib/attendance-shift-calc";
import { format, subDays, addDays } from "date-fns";
import { DateRangePicker } from "@/components/ui/date-range-picker";
import { DateRange } from "react-day-picker";
import { DeductionReportModal } from "@/components/payroll/DeductionReportModal";
import {
  ColumnFilterHeader,
  applyColumnFilters,
  emptyColumnFilterState,
  type ColumnFilterState,
} from "@/components/ui/column-filter";

export const Route = createFileRoute("/hr/reports")({
  head: () => ({ meta: [{ title: "Reports & Analytics · HR" }] }),
  component: HrReportsPage,
});

const TABS = [
  { id: "attendance", label: "Attendance Reports", icon: CalendarCheck },
  { id: "leave", label: "Leave Reports", icon: Clock },
  { id: "payroll", label: "Payroll Reports", icon: BadgeIndianRupee },
];

type Filters = { dept?: string; dateFrom: string; dateTo: string; search?: string; searchSecondary?: string; leaveType?: string };

function getDefaultFilters(): Filters {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const lastDay = new Date(y, now.getMonth() + 1, 0).getDate();
  return { dept: "all", dateFrom: `${y}-${m}-01`, dateTo: `${y}-${m}-${lastDay}`, leaveType: "all" };
}

function HrReportsPage() {
  const { searchStr } = useRouterState({
    select: (s) => ({ searchStr: s.location.searchStr || "" }),
  });
  const tabFromQuery = useMemo(() => {
    const sp = new URLSearchParams(searchStr);
    const t = sp.get("tab");
    if (t === "leave" || t === "payroll") return t;
    return "attendance";
  }, [searchStr]);

  const [activeTab, setActiveTab] = useState(tabFromQuery);
  const [filters, setFilters] = useState<Filters>(getDefaultFilters);

  useEffect(() => {
    if (tabFromQuery) {
      setActiveTab(tabFromQuery);
    }
  }, [tabFromQuery]);

  return (
    <div className="flex h-[calc(100vh-56px)] flex-col bg-background">
      <div className="flex-1 overflow-y-auto p-2.5 sm:p-3 bg-muted/20">
        <div className="flex-1">
          {activeTab === "leave" && <LeaveODReportView filters={filters} />}
          {activeTab === "payroll" && <PayrollReportView filters={filters} />}
          {activeTab === "attendance" && <AttendanceReportView filters={filters} />}
          {activeTab !== "leave" && activeTab !== "payroll" && activeTab !== "attendance" && <GenericReportView tab={activeTab} />}
        </div>
      </div>
    </div>
  );
}

function FilterBar({ filters, onChange }: { filters: Filters; onChange: (f: Filters) => void }) {
  const [local, setLocal] = useState(filters);
  const { data: depts = [] } = useQuery({
    queryKey: ["hr_departments"],
    queryFn: async () => { const { data } = await (supabase as any).from("hr_departments").select("id, name").order("name"); return data || []; },
    staleTime: 5 * 60 * 1000,
  });

  return (
    <div className="flex flex-wrap items-center gap-3 p-3 bg-card border border-border rounded-md shadow-sm">
      <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground mr-2"><Filter className="w-4 h-4" /> Filters</div>
      <Select value={local.dept} onValueChange={(v) => setLocal({ ...local, dept: v })}>
        <SelectTrigger className="w-44 h-8 text-xs"><SelectValue placeholder="Department" /></SelectTrigger>
        <SelectContent>
          <SelectItem value="all">All Departments</SelectItem>
          {depts.map((d: any) => <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>)}
        </SelectContent>
      </Select>
      <div data-tour="report-date-range">
        <DateRangePicker
          date={{ from: new Date(local.dateFrom), to: new Date(local.dateTo) }}
          setDate={(r) => {
            if (r?.from && r?.to) {
              setLocal({ ...local, dateFrom: format(r.from, "yyyy-MM-dd"), dateTo: format(r.to, "yyyy-MM-dd") });
            }
          }}
        />
      </div>
      <Input
        placeholder="Search employee..."
        value={local.search || ""}
        onChange={(e) => setLocal({ ...local, search: e.target.value })}
        className="w-48 h-8 text-xs"
      />
      <Button size="sm" className="h-8 text-xs ml-auto" onClick={() => onChange(local)}>Apply Filters</Button>
    </div>
  );
}

function exportStyledReportToExcel(filename: string, headers: string[], rows: any[][], title?: string) {
  const data: any[][] = [];
  if (title) {
    data.push([title]);
    data.push([]);
  }
  data.push(headers);
  rows.forEach(r => data.push(r));

  const ws = XLSX.utils.aoa_to_sheet(data);

  const colWidths = headers.map((h, i) => {
    let max = h.length;
    rows.forEach(r => {
      const val = r[i] !== undefined && r[i] !== null ? String(r[i]) : "";
      if (val.length > max) max = val.length;
    });
    return { wch: Math.min(Math.max(max + 2, 10), 40) };
  });
  ws['!cols'] = colWidths;

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Report");
  XLSX.writeFile(wb, filename.endsWith('.xlsx') ? filename : filename + '.xlsx');
  toast.success(`Exported ${rows.length} rows`);
}

/* ── Excel Export helper ─────────────────────────────────────── */
function downloadExcel(rows: Record<string, any>[], filename: string) {
  if (!rows.length) { toast.error("No data to export"); return; }

  const cols = Object.keys(rows[0]);
  const colWidths = cols.map(col => {
    let max = col.length;
    rows.forEach(r => {
      const val = String(r[col] ?? "");
      if (val.length > max) max = val.length;
    });
    return { wch: Math.min(max + 2, 50) };
  });

  const ws = XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = colWidths;

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Report");
  XLSX.writeFile(wb, filename.endsWith('.xlsx') ? filename : filename + '.xlsx');
  toast.success(`Exported ${rows.length} rows`);
}

/* ── Leave & OD Report View (LIVE DATA) ─────────────────── */
function LeaveODReportView({ filters }: { filters: Filters }) {
  const { searchStr } = useRouterState({
    select: (s) => ({ searchStr: s.location.searchStr || "" }),
  });
  const subFromQuery = useMemo(() => {
    const sp = new URLSearchParams(searchStr);
    const s = sp.get("sub");
    if (s === "permission" || s === "od") return s;
    return "leave";
  }, [searchStr]);

  const [subTab, setSubTab] = useState<"leave" | "permission" | "od">(subFromQuery);
  const [dateRange, setDateRange] = useState<DateRange | undefined>(() => ({
    from: new Date(filters.dateFrom),
    to: new Date(filters.dateTo),
  }));
  const [searchQuery, setSearchQuery] = useState(filters.search || "");
  const [searchQuerySecondary, setSearchQuerySecondary] = useState(filters.searchSecondary || "");
  const [selectedLeaveType, setSelectedLeaveType] = useState(filters.leaveType || "all");

  const exportRef = useRef<{ exportExcel: () => void; exportPdf: () => void }>({
    exportExcel: () => {},
    exportPdf: () => {},
  });

  const registerExport = useCallback((handlers: { exportExcel: () => void; exportPdf: () => void }) => {
    exportRef.current = handlers;
  }, []);

  const { data: leaveTypes = [] } = useQuery({
    queryKey: ["hr_leave_types_filter"],
    queryFn: async () => {
      const { data } = await (supabase as any).from("hr_leave_types").select("id, name, code").order("name");
      return data || [];
    },
    staleTime: 5 * 60 * 1000,
  });

  useEffect(() => {
    if (subFromQuery) {
      setSubTab(subFromQuery);
    }
  }, [subFromQuery]);

  const dateFromStr = useMemo(() => {
    return dateRange?.from ? format(dateRange.from, "yyyy-MM-dd") : filters.dateFrom;
  }, [dateRange?.from, filters.dateFrom]);

  const dateToStr = useMemo(() => {
    return dateRange?.to
      ? format(dateRange.to, "yyyy-MM-dd")
      : (dateRange?.from ? format(dateRange.from, "yyyy-MM-dd") : filters.dateTo);
  }, [dateRange?.to, dateRange?.from, filters.dateTo]);

  const extendedFilters = useMemo<Filters>(() => ({
    ...filters,
    leaveType: selectedLeaveType,
    dateFrom: dateFromStr,
    dateTo: dateToStr,
    search: searchQuery,
    searchSecondary: searchQuerySecondary,
  }), [filters.dept, selectedLeaveType, dateFromStr, dateToStr, searchQuery, searchQuerySecondary]);

  const SUB_TABS: { id: "leave" | "permission" | "od"; label: string }[] = [
    { id: "leave", label: "Leave Summary" },
    { id: "permission", label: "Permission Summary" },
    { id: "od", label: "OD Register" },
  ];

  const handleSubTab = (id: "leave" | "permission" | "od") => {
    setSubTab(id);
    if (typeof window !== "undefined") {
      const sp = new URLSearchParams(window.location.search);
      sp.set("tab", "leave");
      sp.set("sub", id);
      window.history.replaceState(null, "", `${window.location.pathname}?${sp.toString()}`);
    }
  };

  return (
    <div className="h-full flex flex-col gap-2.5 animate-in fade-in">
      {/* Row 1: Sub-tabs */}
      <div className="flex items-center justify-between gap-2 border-b border-border pb-1.5 shrink-0">
        <div className="flex items-center gap-1.5">
          {SUB_TABS.map((t) => (
            <Button
              key={t.id}
              size="sm"
              variant={subTab === t.id ? "default" : "outline"}
              className={cn(
                "rounded-full px-3.5 h-8 text-xs font-semibold transition-all",
                subTab === t.id
                  ? "bg-primary text-primary-foreground shadow-xs hover:bg-primary/90"
                  : "bg-card text-muted-foreground hover:text-foreground"
              )}
              onClick={() => handleSubTab(t.id)}
            >
              {t.label}
            </Button>
          ))}
        </div>
      </div>

      {/* Row 2: Search field, dropdown filter, date range filter below the tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-border">
        <div className="flex flex-wrap items-center gap-2">
          {/* Search 1 */}
          <div className="relative w-40 sm:w-48">
            <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              placeholder="Search 1: code, name..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-8 h-8 text-xs bg-card"
            />
          </div>

          {/* Search 2 */}
          <div className="relative w-40 sm:w-48">
            <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              placeholder="Search 2: dept, reason..."
              value={searchQuerySecondary}
              onChange={(e) => setSearchQuerySecondary(e.target.value)}
              className="pl-8 h-8 text-xs bg-card"
            />
          </div>

          {/* Drop Down Filter (Leave Types) */}
          {subTab === "leave" && (
            <Select value={selectedLeaveType} onValueChange={setSelectedLeaveType}>
              <SelectTrigger className="w-36 h-8 text-xs bg-card">
                <SelectValue placeholder="All Leave Types" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Leave Types</SelectItem>
                {leaveTypes.map((t: any) => (
                  <SelectItem key={t.id} value={t.name || t.code}>
                    {t.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          {/* Date Range Picker */}
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="text-xs font-semibold text-muted-foreground whitespace-nowrap">Date:</span>
            <DateRangePicker
              date={dateRange}
              setDate={setDateRange}
              className="w-[230px] sm:w-[240px] [&>button]:h-8 [&>button]:text-xs [&>button]:shadow-2xs"
            />
          </div>
        </div>

        {/* Right: Export Excel & Download PDF buttons */}
        <div className="flex items-center gap-1.5 shrink-0 ml-auto">
          <Button
            variant="outline"
            size="sm"
            onClick={() => exportRef.current.exportExcel()}
            className="gap-1.5 h-8 text-xs bg-card shadow-2xs"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            Export Excel
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => exportRef.current.exportPdf()}
            className="gap-1.5 h-8 text-xs bg-card shadow-2xs"
          >
            <FileText className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
            Download PDF
          </Button>
        </div>
      </div>

      {subTab === "leave" && <LeaveSummaryReport filters={extendedFilters} registerExport={registerExport} />}
      {subTab === "permission" && <PermissionSummaryReport filters={extendedFilters} registerExport={registerExport} />}
      {subTab === "od" && <ODRegisterReport filters={extendedFilters} registerExport={registerExport} />}
    </div>
  );
}

/* ── Shared Report Pagination Component ─────────────────── */
interface ReportPaginationProps {
  totalItems: number;
  currentPage: number;
  rowsPerPage: number | "all";
  onPageChange: (page: number) => void;
  onRowsPerPageChange: (rows: number | "all") => void;
}

function ReportPagination({
  totalItems,
  currentPage,
  rowsPerPage,
  onPageChange,
  onRowsPerPageChange,
}: ReportPaginationProps) {
  const totalPages = rowsPerPage === "all" ? 1 : Math.max(1, Math.ceil(totalItems / rowsPerPage));
  if (totalItems === 0) return null;

  const startRecord = rowsPerPage === "all" ? 1 : (currentPage - 1) * rowsPerPage + 1;
  const endRecord = rowsPerPage === "all" ? totalItems : Math.min(currentPage * rowsPerPage, totalItems);

  return (
    <div style={{ display: "none" }} className="flex flex-wrap items-center justify-between gap-4 py-2 px-1 border-t border-border/40 mt-1">
      <div className="flex items-center gap-2">
        <span className="text-xs text-muted-foreground font-medium">Rows per page:</span>
        <Select
          value={String(rowsPerPage)}
          onValueChange={(v) => {
            onRowsPerPageChange(v === "all" ? "all" : Number(v));
          }}
        >
          <SelectTrigger className="h-8 w-[85px] text-xs bg-background">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="15">15</SelectItem>
            <SelectItem value="25">25</SelectItem>
            <SelectItem value="50">50</SelectItem>
            <SelectItem value="100">100</SelectItem>
            <SelectItem value="all">All</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <div className="flex items-center gap-4">
        <span className="text-xs text-muted-foreground font-medium">
          Showing {startRecord} to {endRecord} of {totalItems} records
        </span>
        <div className="flex items-center gap-1.5">
          <Button
            variant="outline"
            size="sm"
            className="h-8 px-3 text-xs"
            disabled={currentPage <= 1 || rowsPerPage === "all"}
            onClick={() => onPageChange(Math.max(1, currentPage - 1))}
          >
            Prev
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="h-8 px-3 text-xs"
            disabled={currentPage >= totalPages || rowsPerPage === "all"}
            onClick={() => onPageChange(Math.min(totalPages, currentPage + 1))}
          >
            Next
          </Button>
        </div>
      </div>
    </div>
  );
}

/* ── Leave Summary ──────────────────────────────────────── */
function LeaveSummaryReport({
  filters,
  registerExport,
}: {
  filters: Filters;
  registerExport?: (handlers: { exportExcel: () => void; exportPdf: () => void; disabled: boolean }) => void;
}) {
  const { data: dbEmployeesMap } = useDatabaseEmployees();

  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["rpt_leave_summary", filters, dbEmployeesMap ? dbEmployeesMap.size : 0],
    queryFn: async () => {
      let q = (supabase as any).from("hr_leave_requests")
        .select("*, type:hr_leave_types(name, code)")
        .lte("start_date", filters.dateTo)
        .gte("end_date", filters.dateFrom)
        .order("start_date", { ascending: false });
      const { data } = await q;
      let result = (data || []) as any[];

      // Filter: Show Approved and Rejected records ONLY (remove Pending records)
      result = result.filter((r) => {
        const st = String(r.status || "").toLowerCase().trim();
        return st === "approved" || st === "rejected";
      });

      try {
        const uniqueEmpCodes = new Set<string>();
        result.forEach(r => uniqueEmpCodes.add(r.employee_id));
        const empMap = new Map();

        const deptsResp = await fetchVendorDepartments();
        const deptsMap = new Map();
        if (deptsResp?.data) {
          deptsResp.data.forEach((d: any) => {
            deptsMap.set(String(d.id), d.dept_name);
            if (d.dept_code) deptsMap.set(String(d.dept_code), d.dept_name);
          });
        }

        await Promise.all(Array.from(uniqueEmpCodes).map(async (empCode) => {
          if (!empCode) return;
          try {
            const data = await fetchVendorEmployeeByCode(empCode);
            if (data && (data.first_name || data.name)) empMap.set(empCode, data);
          } catch (e) {}
        }));

        result.forEach(r => {
          const empCode = String(r.employee_id || "").trim();
          const dbEmp = getDatabaseEmployee(dbEmployeesMap, empCode);
          const e = empMap.get(empCode);

          let deptId = e ? (e.department?.id || e.department || e.department_id) : "";
          let deptName = dbEmp?.department && dbEmp.department !== "—" ? dbEmp.department : (deptsMap.get(String(deptId)) || deptId || "—");

          const vendorFullName = `${e?.first_name || ""} ${e?.last_name || ""}`.trim() || e?.first_name || e?.name;
          const resolvedName = (dbEmp?.name && dbEmp.name !== empCode && isNaN(Number(dbEmp.name)))
            ? dbEmp.name
            : (vendorFullName && vendorFullName !== empCode && isNaN(Number(vendorFullName)))
              ? vendorFullName
              : (dbEmp?.name || vendorFullName || empCode);

          r.employee = {
            employee_id: empCode,
            full_name: resolvedName,
            department_id: deptId,
            department_name: deptName
          };
        });
      } catch (e) {
        console.error("Failed to map employee names for leave report", e);
        result.forEach(r => {
          const empCode = String(r.employee_id || "").trim();
          const dbEmp = getDatabaseEmployee(dbEmployeesMap, empCode);
          r.employee = {
            employee_id: empCode,
            full_name: dbEmp?.name || empCode,
            department_name: dbEmp?.department || "—"
          };
        });
      }

      if (filters.dept && filters.dept !== "all") {
        const fDept = filters.dept.toLowerCase().trim();
        result = result.filter((r: any) => {
          const empDept = String(r.employee?.department_name || "").toLowerCase().trim();
          const empDeptId = String(r.employee?.department_id || "").toLowerCase().trim();
          return empDept.includes(fDept) || empDeptId === fDept || empDept === fDept;
        });
      }

      if (filters.leaveType && filters.leaveType !== "all") {
        const fType = filters.leaveType.toLowerCase().trim();
        result = result.filter((r: any) => {
          const typeName = String(r.type?.name || r.leave_type || "").toLowerCase().trim();
          const typeCode = String(r.type?.code || "").toLowerCase().trim();
          return typeName.includes(fType) || typeCode.includes(fType) || typeName === fType;
        });
      }

      if (filters.search) {
        const q = filters.search.toLowerCase().trim();
        result = result.filter((r: any) =>
          (r.employee?.full_name || "").toLowerCase().includes(q) ||
          (r.employee?.employee_id || "").toLowerCase().includes(q) ||
          (r.employee?.department_name || "").toLowerCase().includes(q) ||
          (r.reason || "").toLowerCase().includes(q)
        );
      }

      if (filters.searchSecondary) {
        const q2 = filters.searchSecondary.toLowerCase().trim();
        result = result.filter((r: any) =>
          (r.employee?.full_name || "").toLowerCase().includes(q2) ||
          (r.employee?.employee_id || "").toLowerCase().includes(q2) ||
          (r.employee?.department_name || "").toLowerCase().includes(q2) ||
          (r.reason || "").toLowerCase().includes(q2)
        );
      }
      return result;
    },
  });

  const [colState, setColState] = useState<ColumnFilterState>(emptyColumnFilterState);

  const enrichedRows = useMemo(() => {
    return rows.map((r: any) => ({
      ...r,
      emp_code: r.employee?.employee_id || r.employee_id,
      emp_name: r.employee?.full_name || "—",
      department_name: r.employee?.department_name || "—",
      leave_type: r.type?.name || r.leave_type || "—",
      period: `${r.start_date} → ${r.end_date}`,
      status_val: r.status || "—"
    }));
  }, [rows]);

  const filteredRows = useMemo(() => applyColumnFilters(enrichedRows, colState), [enrichedRows, colState]);

  const [currentPage, setCurrentPage] = useState(1);
  const [rowsPerPage, setRowsPerPage] = useState<number | "all">("all");

  useEffect(() => {
    setCurrentPage(1);
  }, [filters.dateFrom, filters.dateTo, filters.search, filters.searchSecondary, filters.leaveType, filters.dept, colState, rowsPerPage]);

  const paginatedRows = useMemo(() => {
    if (rowsPerPage === "all") return filteredRows;
    const start = (currentPage - 1) * rowsPerPage;
    return filteredRows.slice(start, start + rowsPerPage);
  }, [filteredRows, currentPage, rowsPerPage]);

  const stats = useMemo(() => {
    const total = filteredRows.length;
    const approved = filteredRows.filter((r: any) => String(r.status || "").toLowerCase() === "approved").length;
    const rejected = filteredRows.filter((r: any) => String(r.status || "").toLowerCase() === "rejected").length;
    const totalDays = filteredRows.reduce((s: number, r: any) => s + (r.days || 0), 0);
    return { total, approved, rejected, totalDays };
  }, [filteredRows]);

  const handleExport = () => {
    const exportData = [
      ["S.No", "Emp Code", "Emp Name", "Department", "Leave Type", "Start Date", "End Date", "Days", "Reason", "Status", "Applied On"],
      ...filteredRows.map((r: any, idx: number) => [
        idx + 1,
        r.emp_code || "—",
        r.emp_name || "—",
        r.department_name || "—",
        r.leave_type || "—",
        r.start_date || "—",
        r.end_date || "—",
        r.days ?? "—",
        r.reason || "—",
        r.status || "—",
        r.created_at ? format(new Date(r.created_at), "yyyy-MM-dd") : "—"
      ])
    ];
    exportStyledTableToExcel(exportData, `Leave_Summary_Report_${filters.dateFrom}_to_${filters.dateTo}.xlsx`, "Leave Summary");
  };

  const handleExportPdf = () => {
    const headers = ["S.No", "Emp Code", "Emp Name", "Department", "Leave Type", "From", "To", "Days", "Status"];
    const exportData = filteredRows.map((r: any, idx: number) => [
      idx + 1,
      r.emp_code || "—",
      r.emp_name || "—",
      r.department_name || "—",
      r.leave_type || "—",
      r.start_date || "—",
      r.end_date || "—",
      r.days ?? "—",
      r.status || "—"
    ]);
    exportTableToPdf(headers, exportData, "Leave Summary Report", `Leave_Summary_${filters.dateFrom}_to_${filters.dateTo}.pdf`);
  };

  useEffect(() => {
    registerExport?.({
      exportExcel: handleExport,
      exportPdf: handleExportPdf,
      disabled: filteredRows.length === 0,
    });
  }, [filteredRows, registerExport]);

  return (
    <div className="space-y-2.5">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="bg-card border border-border border-l-4 border-l-primary rounded-lg p-2.5 sm:p-3 shadow-2xs">
          <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Total Requests</p>
          <p className="text-2xl font-black text-foreground mt-0.5 tracking-tight tabular-nums leading-tight">{stats.total}</p>
        </div>
        <div className="bg-card border border-border border-l-4 border-l-amber-500 rounded-lg p-2.5 sm:p-3 shadow-2xs">
          <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Total Days</p>
          <p className="text-2xl font-black text-foreground mt-0.5 tracking-tight tabular-nums leading-tight">{stats.totalDays}</p>
        </div>
        <div className="bg-card border border-border border-l-4 border-l-emerald-500 rounded-lg p-2.5 sm:p-3 shadow-2xs">
          <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Approved</p>
          <p className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-0.5 tracking-tight tabular-nums leading-tight">{stats.approved}</p>
        </div>
        <div className="bg-card border border-border border-l-4 border-l-rose-500 rounded-lg p-2.5 sm:p-3 shadow-2xs">
          <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Rejected</p>
          <p className="text-2xl font-black text-rose-600 dark:text-rose-400 mt-0.5 tracking-tight tabular-nums leading-tight">{stats.rejected}</p>
        </div>
      </div>

      <div className="border border-border rounded-xl overflow-x-auto overflow-y-auto max-h-[560px] bg-card shadow-xs">
        <table className="w-full text-xs">
          <thead className="sticky top-0 z-10 bg-slate-100 dark:bg-slate-800 border-b border-border text-black dark:text-white font-bold uppercase text-[11px] tracking-wider shadow-xs">
            <tr className="text-left font-bold">
              <th className="px-3 py-2.5 text-center w-12 border-r border-border/40 font-bold text-black dark:text-white bg-slate-100 dark:bg-slate-800">S.No</th>
              <th className="px-3 py-2.5 border-r border-border/40 font-bold text-black dark:text-white bg-slate-100 dark:bg-slate-800"><ColumnFilterHeader columnKey="emp_code" label="Emp Code" state={colState} onStateChange={setColState} data={enrichedRows} /></th>
              <th className="px-3 py-2.5 border-r border-border/40 font-bold text-black dark:text-white bg-slate-100 dark:bg-slate-800"><ColumnFilterHeader columnKey="emp_name" label="Emp Name" state={colState} onStateChange={setColState} data={enrichedRows} /></th>
              <th className="px-3 py-2.5 border-r border-border/40 font-bold text-black dark:text-white bg-slate-100 dark:bg-slate-800"><ColumnFilterHeader columnKey="department_name" label="Department" state={colState} onStateChange={setColState} data={enrichedRows} /></th>
              <th className="px-3 py-2.5 border-r border-border/40 font-bold text-black dark:text-white bg-slate-100 dark:bg-slate-800"><ColumnFilterHeader columnKey="leave_type" label="Leave Type" state={colState} onStateChange={setColState} data={enrichedRows} /></th>
              <th className="px-3 py-2.5 border-r border-border/40 font-bold text-black dark:text-white bg-slate-100 dark:bg-slate-800"><ColumnFilterHeader columnKey="period" label="Period" state={colState} onStateChange={setColState} data={enrichedRows} /></th>
              <th className="px-3 py-2.5 border-r border-border/40 text-center font-bold text-black dark:text-white bg-slate-100 dark:bg-slate-800"><ColumnFilterHeader columnKey="days" label="Days" state={colState} onStateChange={setColState} data={enrichedRows} className="text-center" /></th>
              <th className="px-3 py-2.5 border-r border-border/40 font-bold text-black dark:text-white bg-slate-100 dark:bg-slate-800"><ColumnFilterHeader columnKey="reason" label="Reason" state={colState} onStateChange={setColState} data={enrichedRows} /></th>
              <th className="px-3 py-2.5 text-center font-bold text-black dark:text-white bg-slate-100 dark:bg-slate-800"><ColumnFilterHeader columnKey="status_val" label="Status" state={colState} onStateChange={setColState} data={enrichedRows} className="text-center" /></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {isLoading ? (
              <tr><td colSpan={9} className="text-center py-8 text-muted-foreground"><Loader2 className="w-5 h-5 animate-spin mx-auto mb-1" />Loading...</td></tr>
            ) : filteredRows.length === 0 ? (
              <tr><td colSpan={9} className="text-center py-8 text-muted-foreground">No approved or rejected leave records found for this period</td></tr>
            ) : (
              paginatedRows.map((r: any, idx: number) => {
                const sNo = rowsPerPage === "all" ? idx + 1 : (currentPage - 1) * rowsPerPage + idx + 1;
                return (
                  <tr key={r.id} className="hover:bg-muted/30 transition-colors">
                    <td className="px-3 py-2 text-center text-muted-foreground font-mono">{sNo}</td>
                    <td className="px-3 py-2 font-mono font-semibold text-primary">{r.emp_code}</td>
                    <td className="px-3 py-2 font-medium">{r.emp_name}</td>
                    <td className="px-3 py-2 text-muted-foreground">{r.department_name}</td>
                    <td className="px-3 py-2"><Badge variant="outline" className="text-[10px]">{r.leave_type}</Badge></td>
                    <td className="px-3 py-2 font-mono text-[11px]">{r.period}</td>
                    <td className="px-3 py-2 text-center font-bold">{r.days}</td>
                    <td className="px-3 py-2 max-w-[200px] truncate text-muted-foreground" title={r.reason}>{r.reason || "—"}</td>
                    <td className="px-3 py-2 text-center">
                      {String(r.status).toLowerCase() === "approved" ? (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded text-xs font-semibold bg-emerald-600 text-white shadow-xs">
                          Approved
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded text-xs font-semibold bg-rose-600 text-white shadow-xs">
                          Rejected
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      <ReportPagination
        totalItems={filteredRows.length}
        currentPage={currentPage}
        rowsPerPage={rowsPerPage}
        onPageChange={setCurrentPage}
        onRowsPerPageChange={(val) => {
          setRowsPerPage(val);
          setCurrentPage(1);
        }}
      />
    </div>
  );
}

/* ── Permission Summary ─────────────────────────────────── */
function PermissionSummaryReport({
  filters,
  registerExport,
}: {
  filters: Filters;
  registerExport?: (handlers: { exportExcel: () => void; exportPdf: () => void; disabled: boolean }) => void;
}) {
  const { data: dbEmployeesMap } = useDatabaseEmployees();

  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["rpt_permission_summary", filters, dbEmployeesMap ? dbEmployeesMap.size : 0],
    queryFn: async () => {
      let q = (supabase as any).from("hr_permission_requests")
        .select("*")
        .gte("perm_date", filters.dateFrom)
        .lte("perm_date", filters.dateTo)
        .order("perm_date", { ascending: false });
      const { data } = await q;
      let result = (data || []) as any[];

      // Filter: Show Approved and Rejected records ONLY (remove Pending records)
      result = result.filter((r) => {
        const st = String(r.status || "").toLowerCase().trim();
        return st === "approved" || st === "rejected";
      });

      try {
        const uniqueEmpCodes = new Set<string>();
        result.forEach(r => uniqueEmpCodes.add(r.employee_id));
        const empMap = new Map();

        const deptsResp = await fetchVendorDepartments();
        const deptsMap = new Map();
        if (deptsResp?.data) {
          deptsResp.data.forEach((d: any) => {
            deptsMap.set(String(d.id), d.dept_name);
            if (d.dept_code) deptsMap.set(String(d.dept_code), d.dept_name);
          });
        }

        await Promise.all(Array.from(uniqueEmpCodes).map(async (empCode) => {
          if (!empCode) return;
          try {
            const data = await fetchVendorEmployeeByCode(empCode);
            if (data && (data.first_name || data.name)) empMap.set(empCode, data);
          } catch (e) {}
        }));

        result.forEach(r => {
          const empCode = String(r.employee_id || "").trim();
          const dbEmp = getDatabaseEmployee(dbEmployeesMap, empCode);
          const e = empMap.get(empCode);

          let deptId = e ? (e.department?.id || e.department || e.department_id) : "";
          let deptName = dbEmp?.department && dbEmp.department !== "—" ? dbEmp.department : (deptsMap.get(String(deptId)) || deptId || "—");

          const vendorFullName = `${e?.first_name || ""} ${e?.last_name || ""}`.trim() || e?.first_name || e?.name;
          const resolvedName = (dbEmp?.name && dbEmp.name !== empCode && isNaN(Number(dbEmp.name)))
            ? dbEmp.name
            : (vendorFullName && vendorFullName !== empCode && isNaN(Number(vendorFullName)))
              ? vendorFullName
              : (dbEmp?.name || vendorFullName || empCode);

          r.employee = {
            employee_id: empCode,
            full_name: resolvedName,
            department_id: deptId,
            department_name: deptName
          };
        });
      } catch (e) {
        console.error("Failed to map employee names for permission report", e);
        result.forEach(r => {
          const empCode = String(r.employee_id || "").trim();
          const dbEmp = getDatabaseEmployee(dbEmployeesMap, empCode);
          r.employee = {
            employee_id: empCode,
            full_name: dbEmp?.name || empCode,
            department_name: dbEmp?.department || "—"
          };
        });
      }

      if (filters.dept && filters.dept !== "all") {
        const fDept = filters.dept.toLowerCase().trim();
        result = result.filter((r: any) => {
          const empDept = String(r.employee?.department_name || "").toLowerCase().trim();
          const empDeptId = String(r.employee?.department_id || "").toLowerCase().trim();
          return empDept.includes(fDept) || empDeptId === fDept || empDept === fDept;
        });
      }

      if (filters.search) {
        const q = filters.search.toLowerCase().trim();
        result = result.filter((r: any) =>
          (r.employee?.full_name || "").toLowerCase().includes(q) ||
          (r.employee?.employee_id || "").toLowerCase().includes(q) ||
          (r.employee?.department_name || "").toLowerCase().includes(q) ||
          (r.reason || "").toLowerCase().includes(q)
        );
      }

      if (filters.searchSecondary) {
        const q2 = filters.searchSecondary.toLowerCase().trim();
        result = result.filter((r: any) =>
          (r.employee?.full_name || "").toLowerCase().includes(q2) ||
          (r.employee?.employee_id || "").toLowerCase().includes(q2) ||
          (r.employee?.department_name || "").toLowerCase().includes(q2) ||
          (r.reason || "").toLowerCase().includes(q2)
        );
      }
      return result;
    },
  });

  const [colState, setColState] = useState<ColumnFilterState>(emptyColumnFilterState);
  const fmtTime = (t: string) => t?.slice(0, 5) || "—";

  const enrichedRows = useMemo(() => {
    return rows.map((r: any) => ({
      ...r,
      emp_code: r.employee?.employee_id || r.employee_id,
      emp_name: r.employee?.full_name || "—",
      department_name: r.employee?.department_name || "—",
      from_time_fmt: fmtTime(r.start_time || r.from_time),
      to_time_fmt: fmtTime(r.end_time || r.to_time),
      status_val: r.status || "—"
    }));
  }, [rows]);

  const filteredRows = useMemo(() => applyColumnFilters(enrichedRows, colState), [enrichedRows, colState]);

  const [currentPage, setCurrentPage] = useState(1);
  const [rowsPerPage, setRowsPerPage] = useState<number | "all">("all");

  useEffect(() => {
    setCurrentPage(1);
  }, [filters.dateFrom, filters.dateTo, filters.search, filters.searchSecondary, filters.dept, colState, rowsPerPage]);

  const paginatedRows = useMemo(() => {
    if (rowsPerPage === "all") return filteredRows;
    const start = (currentPage - 1) * rowsPerPage;
    return filteredRows.slice(start, start + rowsPerPage);
  }, [filteredRows, currentPage, rowsPerPage]);

  const stats = useMemo(() => {
    const total = filteredRows.length;
    const approved = filteredRows.filter((r: any) => String(r.status || "").toLowerCase() === "approved").length;
    const rejected = filteredRows.filter((r: any) => String(r.status || "").toLowerCase() === "rejected").length;
    return { total, approved, rejected };
  }, [filteredRows]);

  const handleExportExcel = () => {
    if (filteredRows.length === 0) return;
    const headers = ["S.No", "Emp Code", "Employee Name", "Department", "Date", "From", "To", "Reason", "Status"];
    const data = [headers];
    filteredRows.forEach((r: any, i: number) => {
      data.push([
        i + 1,
        r.emp_code || "—",
        r.emp_name || "—",
        r.department_name || "—",
        r.perm_date || "—",
        r.from_time_fmt || "—",
        r.to_time_fmt || "—",
        r.reason || "—",
        r.status || "—"
      ]);
    });
    exportStyledTableToExcel(data, "permission_summary.xlsx", "PermissionSummary");
  };

  const handleExportPdf = () => {
    if (filteredRows.length === 0) return;
    const headers = ["S.No", "Emp Code", "Employee Name", "Department", "Date", "From", "To", "Reason", "Status"];
    const tableData = filteredRows.map((r: any, i: number) => [
      i + 1,
      r.emp_code || "—",
      r.emp_name || "—",
      r.department_name || "—",
      r.perm_date || "—",
      r.from_time_fmt || "—",
      r.to_time_fmt || "—",
      r.reason || "—",
      r.status || "—"
    ]);
    exportTableToPdf(headers, tableData, "PermissionSummary", "permission_summary.pdf");
  };

  useEffect(() => {
    registerExport?.({
      exportExcel: handleExportExcel,
      exportPdf: handleExportPdf,
      disabled: filteredRows.length === 0,
    });
  }, [filteredRows, registerExport]);

  return (
    <div className="flex-1 flex flex-col gap-2.5 animate-in fade-in">
      <div className="grid grid-cols-2 md:grid-cols-3 gap-2.5">
        {[
          { label: "Total Permissions", value: stats.total, accent: "border-l-primary", num: "text-foreground" },
          { label: "Approved", value: stats.approved, accent: "border-l-emerald-500", num: "text-emerald-600 dark:text-emerald-400" },
          { label: "Rejected", value: stats.rejected, accent: "border-l-rose-500", num: "text-rose-600 dark:text-rose-400" },
        ].map(k => (
          <div key={k.label} className={`bg-card border border-border border-l-4 ${k.accent} rounded-lg p-2.5 sm:p-3 shadow-2xs`}>
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">{k.label}</p>
            <p className={`text-2xl font-black mt-0.5 tracking-tight tabular-nums leading-tight ${k.num}`}>{k.value}</p>
          </div>
        ))}
      </div>
      <div className="flex-1 bg-card border border-border rounded-xl overflow-x-auto overflow-y-auto max-h-[560px] shadow-xs">
        <table className="w-full text-[13px]">
          <thead className="sticky top-0 z-10 bg-slate-100 dark:bg-slate-800 border-b border-border text-black dark:text-white font-bold uppercase text-[11px] tracking-wider shadow-xs">
            <tr className="text-left font-bold">
              <th className="px-4 py-3 w-10 border-r border-border/40 font-bold text-black dark:text-white bg-slate-100 dark:bg-slate-800">S.No</th>
              <th className="px-4 py-3 border-r border-border/40 font-bold text-black dark:text-white bg-slate-100 dark:bg-slate-800"><ColumnFilterHeader columnKey="emp_code" label="Emp Code" state={colState} onStateChange={setColState} data={enrichedRows} /></th>
              <th className="px-4 py-3 border-r border-border/40 font-bold text-black dark:text-white bg-slate-100 dark:bg-slate-800"><ColumnFilterHeader columnKey="emp_name" label="Employee Name" state={colState} onStateChange={setColState} data={enrichedRows} /></th>
              <th className="px-4 py-3 border-r border-border/40 font-bold text-black dark:text-white bg-slate-100 dark:bg-slate-800"><ColumnFilterHeader columnKey="department_name" label="Department" state={colState} onStateChange={setColState} data={enrichedRows} /></th>
              <th className="px-4 py-3 border-r border-border/40 font-bold text-black dark:text-white bg-slate-100 dark:bg-slate-800"><ColumnFilterHeader columnKey="perm_date" label="Date" state={colState} onStateChange={setColState} data={enrichedRows} /></th>
              <th className="px-4 py-3 border-r border-border/40 font-bold text-black dark:text-white bg-slate-100 dark:bg-slate-800"><ColumnFilterHeader columnKey="from_time_fmt" label="From" state={colState} onStateChange={setColState} data={enrichedRows} /></th>
              <th className="px-4 py-3 border-r border-border/40 font-bold text-black dark:text-white bg-slate-100 dark:bg-slate-800"><ColumnFilterHeader columnKey="to_time_fmt" label="To" state={colState} onStateChange={setColState} data={enrichedRows} /></th>
              <th className="px-4 py-3 border-r border-border/40 font-bold text-black dark:text-white bg-slate-100 dark:bg-slate-800"><ColumnFilterHeader columnKey="reason" label="Reason" state={colState} onStateChange={setColState} data={enrichedRows} /></th>
              <th className="px-4 py-3 font-bold text-black dark:text-white bg-slate-100 dark:bg-slate-800"><ColumnFilterHeader columnKey="status_val" label="Status" state={colState} onStateChange={setColState} data={enrichedRows} /></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/50">
            {isLoading
              ? <tr><td colSpan={9} className="text-center py-16 text-muted-foreground"><Loader2 className="w-5 h-5 animate-spin inline mr-2" />Loading...</td></tr>
              : filteredRows.length === 0
                ? <tr><td colSpan={9} className="text-center py-16 text-muted-foreground">No approved or rejected permission requests found for selected period.</td></tr>
                : paginatedRows.map((r: any, i: number) => {
                  const sNo = rowsPerPage === "all" ? i + 1 : (currentPage - 1) * rowsPerPage + i + 1;
                  return (
                    <tr key={r.id} className="hover:bg-muted/30 transition-colors">
                      <td className="px-4 py-3 text-muted-foreground text-xs">{sNo}</td>
                      <td className="px-4 py-3 font-mono font-semibold text-primary text-xs">{r.emp_code}</td>
                      <td className="px-4 py-3 font-medium">{r.emp_name}</td>
                      <td className="px-4 py-3 text-muted-foreground text-xs">{r.department_name}</td>
                      <td className="px-4 py-3 font-mono text-xs">{r.perm_date}</td>
                      <td className="px-4 py-3 font-mono text-xs">{r.from_time_fmt}</td>
                      <td className="px-4 py-3 font-mono text-xs">{r.to_time_fmt}</td>
                      <td className="px-4 py-3 text-muted-foreground text-xs truncate max-w-[200px]">{r.reason || "—"}</td>
                      <td className="px-4 py-3">
                        {String(r.status).toLowerCase() === "approved" ? (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded text-xs font-semibold bg-emerald-600 text-white shadow-xs">
                            Approved
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded text-xs font-semibold bg-rose-600 text-white shadow-xs">
                            Rejected
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
            }
          </tbody>
        </table>
      </div>

      <ReportPagination
        totalItems={filteredRows.length}
        currentPage={currentPage}
        rowsPerPage={rowsPerPage}
        onPageChange={setCurrentPage}
        onRowsPerPageChange={(val) => {
          setRowsPerPage(val);
          setCurrentPage(1);
        }}
      />
    </div>
  );
}

/* ── OD Register ────────────────────────────────────────── */
function ODRegisterReport({
  filters,
  registerExport,
}: {
  filters: Filters;
  registerExport?: (handlers: { exportExcel: () => void; exportPdf: () => void; disabled: boolean }) => void;
}) {
  const { data: dbEmployeesMap } = useDatabaseEmployees();

  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["rpt_od_register", filters, dbEmployeesMap ? dbEmployeesMap.size : 0],
    queryFn: async () => {
      let q = (supabase as any).from("hr_od_requests")
        .select("*")
        .gte("od_date", filters.dateFrom)
        .lte("od_date", filters.dateTo)
        .order("od_date", { ascending: false });
      const { data } = await q;
      let result = (data || []) as any[];

      // Filter: Show Approved and Rejected records ONLY (remove Pending records)
      result = result.filter((r) => {
        const st = String(r.status || "").toLowerCase().trim();
        return st === "approved" || st === "rejected";
      });

      try {
        const uniqueEmpCodes = new Set<string>();
        result.forEach(r => uniqueEmpCodes.add(r.employee_id));
        const empMap = new Map();

        const deptsResp = await fetchVendorDepartments();
        const deptsMap = new Map();
        if (deptsResp?.data) {
          deptsResp.data.forEach((d: any) => {
            deptsMap.set(String(d.id), d.dept_name);
            if (d.dept_code) deptsMap.set(String(d.dept_code), d.dept_name);
          });
        }

        await Promise.all(Array.from(uniqueEmpCodes).map(async (empCode) => {
          if (!empCode) return;
          try {
            const data = await fetchVendorEmployeeByCode(empCode);
            if (data && (data.first_name || data.name)) empMap.set(empCode, data);
          } catch (e) {}
        }));

        result.forEach(r => {
          const empCode = String(r.employee_id || "").trim();
          const dbEmp = getDatabaseEmployee(dbEmployeesMap, empCode);
          const e = empMap.get(empCode);

          let deptId = e ? (e.department?.id || e.department || e.department_id) : "";
          let deptName = dbEmp?.department && dbEmp.department !== "—" ? dbEmp.department : (deptsMap.get(String(deptId)) || deptId || "—");

          const vendorFullName = `${e?.first_name || ""} ${e?.last_name || ""}`.trim() || e?.first_name || e?.name;
          const resolvedName = (dbEmp?.name && dbEmp.name !== empCode && isNaN(Number(dbEmp.name)))
            ? dbEmp.name
            : (vendorFullName && vendorFullName !== empCode && isNaN(Number(vendorFullName)))
              ? vendorFullName
              : (dbEmp?.name || vendorFullName || empCode);

          r.employee = {
            employee_id: empCode,
            full_name: resolvedName,
            department_id: deptId,
            department_name: deptName
          };
        });
      } catch (e) {
        console.error("Failed to map employee names for OD report", e);
        result.forEach(r => {
          const empCode = String(r.employee_id || "").trim();
          const dbEmp = getDatabaseEmployee(dbEmployeesMap, empCode);
          r.employee = {
            employee_id: empCode,
            full_name: dbEmp?.name || empCode,
            department_name: dbEmp?.department || "—"
          };
        });
      }

      if (filters.dept && filters.dept !== "all") {
        const fDept = filters.dept.toLowerCase().trim();
        result = result.filter((r: any) => {
          const empDept = String(r.employee?.department_name || "").toLowerCase().trim();
          const empDeptId = String(r.employee?.department_id || "").toLowerCase().trim();
          return empDept.includes(fDept) || empDeptId === fDept || empDept === fDept;
        });
      }

      if (filters.search) {
        const q = filters.search.toLowerCase().trim();
        result = result.filter((r: any) =>
          (r.employee?.full_name || "").toLowerCase().includes(q) ||
          (r.employee?.employee_id || "").toLowerCase().includes(q) ||
          (r.employee?.department_name || "").toLowerCase().includes(q) ||
          (r.purpose || r.location || "").toLowerCase().includes(q)
        );
      }

      if (filters.searchSecondary) {
        const q2 = filters.searchSecondary.toLowerCase().trim();
        result = result.filter((r: any) =>
          (r.employee?.full_name || "").toLowerCase().includes(q2) ||
          (r.employee?.employee_id || "").toLowerCase().includes(q2) ||
          (r.employee?.department_name || "").toLowerCase().includes(q2) ||
          (r.purpose || r.location || "").toLowerCase().includes(q2)
        );
      }
      return result;
    },
  });

  const [colState, setColState] = useState<ColumnFilterState>(emptyColumnFilterState);

  const enrichedRows = useMemo(() => {
    return rows.map((r: any) => ({
      ...r,
      emp_code: r.employee?.employee_id || r.employee_id,
      emp_name: r.employee?.full_name || "—",
      department_name: r.employee?.department_name || "—",
      status_val: r.status || "—"
    }));
  }, [rows]);

  const filteredRows = useMemo(() => applyColumnFilters(enrichedRows, colState), [enrichedRows, colState]);

  const [currentPage, setCurrentPage] = useState(1);
  const [rowsPerPage, setRowsPerPage] = useState<number | "all">("all");

  useEffect(() => {
    setCurrentPage(1);
  }, [filters.dateFrom, filters.dateTo, filters.search, filters.searchSecondary, filters.dept, colState, rowsPerPage]);

  const paginatedRows = useMemo(() => {
    if (rowsPerPage === "all") return filteredRows;
    const start = (currentPage - 1) * rowsPerPage;
    return filteredRows.slice(start, start + rowsPerPage);
  }, [filteredRows, currentPage, rowsPerPage]);

  const stats = useMemo(() => {
    const total = filteredRows.length;
    const approved = filteredRows.filter((r: any) => String(r.status || "").toLowerCase() === "approved").length;
    const rejected = filteredRows.filter((r: any) => String(r.status || "").toLowerCase() === "rejected").length;
    return { total, approved, rejected };
  }, [filteredRows]);

  const handleExportExcel = () => {
    if (filteredRows.length === 0) return;
    const headers = ["S.No", "Emp Code", "Employee Name", "Department", "OD Date", "Location", "Purpose", "Status"];
    const data = [headers];
    filteredRows.forEach((r: any, i: number) => {
      data.push([
        i + 1,
        r.emp_code || "—",
        r.emp_name || "—",
        r.department_name || "—",
        r.od_date || "—",
        r.location || "—",
        r.purpose || "—",
        r.status || "—"
      ]);
    });
    exportStyledTableToExcel(data, "od_register.xlsx", "ODRegister");
  };

  const handleExportPdf = () => {
    if (filteredRows.length === 0) return;
    const headers = ["S.No", "Emp Code", "Employee Name", "Department", "OD Date", "Location", "Purpose", "Status"];
    const tableData = filteredRows.map((r: any, i: number) => [
      i + 1,
      r.emp_code || "—",
      r.emp_name || "—",
      r.department_name || "—",
      r.od_date || "—",
      r.location || "—",
      r.purpose || "—",
      r.status || "—"
    ]);
    exportTableToPdf(headers, tableData, "ODRegister", "od_register.pdf");
  };

  useEffect(() => {
    registerExport?.({
      exportExcel: handleExportExcel,
      exportPdf: handleExportPdf,
      disabled: filteredRows.length === 0,
    });
  }, [filteredRows, registerExport]);

  return (
    <div className="flex-1 flex flex-col gap-2.5 animate-in fade-in">
      <div className="grid grid-cols-2 md:grid-cols-3 gap-2.5">
        {[
          { label: "Total OD Requests", value: stats.total, accent: "border-l-primary", num: "text-foreground" },
          { label: "Approved", value: stats.approved, accent: "border-l-emerald-500", num: "text-emerald-600 dark:text-emerald-400" },
          { label: "Rejected", value: stats.rejected, accent: "border-l-rose-500", num: "text-rose-600 dark:text-rose-400" },
        ].map(k => (
          <div key={k.label} className={`bg-card border border-border border-l-4 ${k.accent} rounded-lg p-2.5 sm:p-3 shadow-2xs`}>
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">{k.label}</p>
            <p className={`text-2xl font-black mt-0.5 tracking-tight tabular-nums leading-tight ${k.num}`}>{k.value}</p>
          </div>
        ))}
      </div>
      <div className="flex-1 bg-card border border-border rounded-xl overflow-x-auto overflow-y-auto max-h-[560px] shadow-xs">
        <table className="w-full text-[13px]">
          <thead className="sticky top-0 z-10 bg-slate-100 dark:bg-slate-800 border-b border-border text-black dark:text-white font-bold uppercase text-[11px] tracking-wider shadow-xs">
            <tr className="text-left font-bold">
              <th className="px-4 py-3 w-10 border-r border-border/40 font-bold text-black dark:text-white bg-slate-100 dark:bg-slate-800">S.No</th>
              <th className="px-4 py-3 border-r border-border/40 font-bold text-black dark:text-white bg-slate-100 dark:bg-slate-800"><ColumnFilterHeader columnKey="emp_code" label="Emp Code" state={colState} onStateChange={setColState} data={enrichedRows} /></th>
              <th className="px-4 py-3 border-r border-border/40 font-bold text-black dark:text-white bg-slate-100 dark:bg-slate-800"><ColumnFilterHeader columnKey="emp_name" label="Employee Name" state={colState} onStateChange={setColState} data={enrichedRows} /></th>
              <th className="px-4 py-3 border-r border-border/40 font-bold text-black dark:text-white bg-slate-100 dark:bg-slate-800"><ColumnFilterHeader columnKey="department_name" label="Department" state={colState} onStateChange={setColState} data={enrichedRows} /></th>
              <th className="px-4 py-3 border-r border-border/40 font-bold text-black dark:text-white bg-slate-100 dark:bg-slate-800"><ColumnFilterHeader columnKey="od_date" label="OD Date" state={colState} onStateChange={setColState} data={enrichedRows} /></th>
              <th className="px-4 py-3 border-r border-border/40 font-bold text-black dark:text-white bg-slate-100 dark:bg-slate-800"><ColumnFilterHeader columnKey="location" label="Location" state={colState} onStateChange={setColState} data={enrichedRows} /></th>
              <th className="px-4 py-3 border-r border-border/40 font-bold text-black dark:text-white bg-slate-100 dark:bg-slate-800"><ColumnFilterHeader columnKey="purpose" label="Purpose" state={colState} onStateChange={setColState} data={enrichedRows} /></th>
              <th className="px-4 py-3 font-bold text-black dark:text-white bg-slate-100 dark:bg-slate-800"><ColumnFilterHeader columnKey="status_val" label="Status" state={colState} onStateChange={setColState} data={enrichedRows} /></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/50">
            {isLoading
              ? <tr><td colSpan={8} className="text-center py-16 text-muted-foreground"><Loader2 className="w-5 h-5 animate-spin inline mr-2" />Loading...</td></tr>
              : filteredRows.length === 0
                ? <tr><td colSpan={8} className="text-center py-16 text-muted-foreground">No approved or rejected OD requests found for selected period.</td></tr>
                : paginatedRows.map((r: any, i: number) => {
                  const sNo = rowsPerPage === "all" ? i + 1 : (currentPage - 1) * rowsPerPage + i + 1;
                  return (
                    <tr key={r.id} className="hover:bg-muted/30 transition-colors">
                      <td className="px-4 py-3 text-muted-foreground text-xs">{sNo}</td>
                      <td className="px-4 py-3 font-mono font-semibold text-primary text-xs">{r.emp_code}</td>
                      <td className="px-4 py-3 font-medium">{r.emp_name}</td>
                      <td className="px-4 py-3 text-muted-foreground text-xs">{r.department_name}</td>
                      <td className="px-4 py-3 font-mono text-xs">{r.od_date}</td>
                      <td className="px-4 py-3 text-xs">{r.location || "—"}</td>
                      <td className="px-4 py-3 text-muted-foreground text-xs truncate max-w-[200px]">{r.purpose || "—"}</td>
                      <td className="px-4 py-3">
                        {String(r.status).toLowerCase() === "approved" ? (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded text-xs font-semibold bg-emerald-600 text-white shadow-xs">
                            Approved
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded text-xs font-semibold bg-rose-600 text-white shadow-xs">
                            Rejected
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
            }
          </tbody>
        </table>
      </div>

      <ReportPagination
        totalItems={filteredRows.length}
        currentPage={currentPage}
        rowsPerPage={rowsPerPage}
        onPageChange={setCurrentPage}
        onRowsPerPageChange={(val) => {
          setRowsPerPage(val);
          setCurrentPage(1);
        }}
      />
    </div>
  );
}

/* ── Employee Master Report (LIVE DATA) ────────────────── */
function EmployeeReportView({ filters }: { filters: Filters }) {
  const [search, setSearch] = useState("");

  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["rpt_employee_master", filters],
    queryFn: async () => {
      const empMap = await fetchDatabaseEmployeesMap();
      let result = Array.from(empMap.values()).map((e: any) => ({
        ...e,
        employee_id: e.emp_id,
        full_name: e.name,
        department: { name: e.department || "—" },
      }));
      if (filters.dept && filters.dept !== "all") {
        result = result.filter((r: any) => (r.department?.name || "").toLowerCase() === filters.dept?.toLowerCase() || (r as any).department_id === filters.dept);
      }
      return result;
    },
  });

  const filtered = useMemo(() => {
    if (!search) return rows;
    const s = search.toLowerCase();
    return rows.filter((r: any) => r.full_name?.toLowerCase().includes(s) || r.employee_id?.toLowerCase().includes(s));
  }, [rows, search]);

  const stats = useMemo(() => {
    const total = rows.length;
    const active = rows.filter((r: any) => r.status === "active").length;
    const staff = rows.filter((r: any) => r.category === "staff").length;
    const rathinam = rows.filter((r: any) => r.category === "rathinam").length;
    const subcon = rows.filter((r: any) => r.category === "sub_contractor").length;
    return { total, active, staff, rathinam, subcon };
  }, [rows]);

  const handleExport = () => {
    downloadExcel(filtered.map((r: any, i: number) => ({
      "S.No": i + 1, "Emp ID": r.employee_id, "Name": r.full_name, "Category": r.category,
      "Department": r.department?.name || "—", "Designation": r.designation || "—",
      "DOJ": r.date_of_joining || "—", "Mobile": r.mobile || "—", "Email": r.email || "—",
      "Status": r.status,
    })), "employee_master.xlsx");
  };

  return (
    <div className="flex-1 flex flex-col space-y-4 animate-in fade-in">
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        <StatCard label="Total Employees" value={stats.total} accent="primary" />
        <StatCard label="Active" value={stats.active} accent="green" />
        <StatCard label="VME Staff" value={stats.staff} accent="accent" />
        <StatCard label="Rathinam Eng" value={stats.rathinam} accent="primary" />
        <StatCard label="Sub-Contractors" value={stats.subcon} accent="destructive" />
      </div>
      <div className="flex justify-between items-center">
        <Input placeholder="Search by name or ID..." className="max-w-xs h-8 text-xs" value={search} onChange={(e) => setSearch(e.target.value)} />
        <Button variant="outline" size="sm" className="h-7 text-xs" onClick={handleExport}><FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 mr-1.5" /> Export Excel</Button>
      </div>
      <div className="flex-1 bg-card border border-border rounded-sm overflow-auto">
        <table className="w-full text-[13px]">
          <thead className="bg-muted/30 border-b border-border sticky top-0">
            <tr className="text-[10px] uppercase tracking-wider mono text-muted-foreground text-left">
              <th className="px-3 py-2.5">S.No</th><th className="px-3 py-2.5">Emp ID</th><th className="px-3 py-2.5">Name</th>
              <th className="px-3 py-2.5">Category</th><th className="px-3 py-2.5">Department</th><th className="px-3 py-2.5">Designation</th>
              <th className="px-3 py-2.5">DOJ</th><th className="px-3 py-2.5">Mobile</th><th className="px-3 py-2.5">Status</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? <tr><td colSpan={9} className="text-center py-10 text-muted-foreground"><Loader2 className="w-5 h-5 animate-spin inline mr-2" />Loading employee data…</td></tr> :
              filtered.length === 0 ? <tr><td colSpan={9} className="text-center py-10 text-muted-foreground">No employees found.</td></tr> :
                filtered.map((r: any, i: number) => (
                  <tr key={r.id} className="border-b border-border/60 hover:bg-accent/5">
                    <td className="px-3 py-2.5 mono text-muted-foreground">{i + 1}</td>
                    <td className="px-3 py-2.5 mono font-medium">{r.employee_id}</td>
                    <td className="px-3 py-2.5 font-medium">{r.full_name}</td>
                    <td className="px-3 py-2.5"><span className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${r.category === "staff" ? "bg-blue-500/10 text-blue-600" : r.category === "rathinam" ? "bg-orange-500/10 text-orange-600" : "bg-green-500/10 text-green-600"}`}>{r.category === "staff" ? "VME" : r.category === "rathinam" ? "Rathinam" : "Subcon"}</span></td>
                    <td className="px-3 py-2.5 text-muted-foreground">{r.department?.name || "—"}</td>
                    <td className="px-3 py-2.5 text-muted-foreground">{r.designation || "—"}</td>
                    <td className="px-3 py-2.5 mono">{r.date_of_joining || "—"}</td>
                    <td className="px-3 py-2.5 mono">{r.mobile || "—"}</td>
                    <td className="px-3 py-2.5"><StatusBadge status={r.status} /></td>
                  </tr>
                ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ── Payroll / Salary Register Report (LIVE DATA) ──────── */
function PayrollReportView({ filters }: { filters: Filters }) {
  const { data: dbEmployeesMap } = useDatabaseEmployees();
  const now = new Date();
  const [selectedMonth, setSelectedMonth] = useState(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`);
  const [search, setSearch] = useState("");
  const [deductionReportOpen, setDeductionReportOpen] = useState(false);

  const parsedYear = parseInt(selectedMonth.split("-")[0]);
  const parsedMonth = parseInt(selectedMonth.split("-")[1]);

  const MONTHS_LIST = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["rpt_salary_register", parsedMonth, parsedYear, dbEmployeesMap ? dbEmployeesMap.size : 0],
    queryFn: async () => {
      const [{ data: records }, empsResp] = await Promise.all([
        (supabase as any).from("salary_records").select("*").eq("month", parsedMonth).eq("year", parsedYear).order("created_at", { ascending: false }),
        fetchVendorEmployees()
      ]);

      const emps = empsResp?.data || [];
      const empMap = new Map();

      emps.forEach((emp: any) => {
        const deptObj = emp.department;
        const deptName = String(deptObj?.dept_name ?? emp.dept_name ?? deptObj ?? "—");

        const empIdStr = String(emp.emp_code || emp.id);
        empMap.set(empIdStr, {
          ...emp,
          full_name: `${emp.first_name || ""} ${emp.last_name || ""}`.trim() || empIdStr,
          employee_id: empIdStr,
          department: { name: deptName }
        });
      });

      return (records || []).map((r: any) => {
        const empCode = String(r.employee_id || "").trim();
        const dbEmp = getDatabaseEmployee(dbEmployeesMap, empCode);
        const vendorEmp = empMap.get(empCode);

        const resolvedName = (dbEmp?.name && dbEmp.name !== empCode && isNaN(Number(dbEmp.name)))
          ? dbEmp.name
          : (vendorEmp?.full_name && vendorEmp.full_name !== empCode && isNaN(Number(vendorEmp.full_name)))
            ? vendorEmp.full_name
            : (dbEmp?.name || vendorEmp?.full_name || empCode);

        const resolvedDept = dbEmp?.department && dbEmp.department !== "—" ? dbEmp.department : (vendorEmp?.department?.name || "—");

        let resolvedDesig = dbEmp?.designation && dbEmp.designation !== "-" ? dbEmp.designation : "";
        if (!resolvedDesig) {
          if (vendorEmp?.position && typeof vendorEmp.position === "object") {
            resolvedDesig = vendorEmp.position?.position_name || vendorEmp.position?.name || "";
          } else if (typeof vendorEmp?.position === "string") {
            resolvedDesig = String(vendorEmp.position);
          } else if (vendorEmp?.designation) {
            resolvedDesig = typeof vendorEmp.designation === "object"
              ? (vendorEmp.designation.name || vendorEmp.designation.designation_name || "")
              : String(vendorEmp.designation);
          }
        }
        if (!resolvedDesig || resolvedDesig === "-") {
          resolvedDesig = "—";
        }

        return {
          ...r,
          designation: resolvedDesig,
          employee: {
            employee_id: empCode,
            full_name: resolvedName,
            designation: resolvedDesig,
            department: { name: resolvedDept }
          }
        };
      });
    },
  });

  const [colState, setColState] = useState<ColumnFilterState>(emptyColumnFilterState);

  const enrichedRows = useMemo(() => {
    return rows.map((r: any) => {
      const earn = r.earnings_snapshot || {};
      const ded = r.deductions_snapshot || {};
      return {
        ...r,
        emp_code: r.employee?.employee_id || r.employee_id || "—",
        emp_name: r.employee?.full_name || "—",
        designation: r.employee?.designation || r.designation || "—",
        department_name: r.employee?.department?.name || "—",
        basic_amt: Number(earn["Basic Salary"] || r.basic || 0),
        hra_amt: Number(earn["HRA"] || r.hra || 0),
        med_amt: Number(earn["Medical Allowance"] || 0),
        travel_amt: Number(earn["Travelling Allowance"] || 0),
        special_amt: Number(earn["Special Allowance"] || 0),
        ot_amt: Number(earn["OT Allowance"] || 0),
        epf_amt: Number(ded["EPF"] || r.pf_amount || 0),
        esi_amt: Number(ded["ESI"] || 0),
        ptax_amt: Number(ded["Professional Tax"] || r.tax_amount || 0),
        advance_amt: Number(ded["Advance"] || 0),
        gross_salary_num: Number(r.gross_salary || 0),
        net_salary_num: Number(r.net_salary || 0),
        status_val: (r.status === "PAID" || r.status === "RECORDED" || r.status === "VALIDATED") ? "VALIDATED" : (r.status || "PENDING")
      };
    });
  }, [rows]);

  const filtered = useMemo(() => {
    let result = enrichedRows;
    if (search) {
      const s = search.toLowerCase();
      result = result.filter((r: any) => r.emp_name?.toLowerCase().includes(s) || r.emp_code?.toLowerCase().includes(s));
    }
    return applyColumnFilters(result, colState);
  }, [enrichedRows, search, colState]);

  const stats = useMemo(() => {
    const total = filtered.length;
    const validated = filtered.filter((r: any) => r.status === "PAID" || r.status === "RECORDED" || r.status === "VALIDATED").length;
    const pending = filtered.filter((r: any) => r.status === "PENDING" || !r.status).length;
    const totalNet = filtered.filter((r: any) => r.status === "PAID" || r.status === "RECORDED" || r.status === "VALIDATED").reduce((s: number, r: any) => s + Number(r.net_salary || 0), 0);
    return { total, validated, pending, totalNet };
  }, [filtered]);

  const handleExport = () => {
    const exportRows: PayrollExportRow[] = filtered.map((r: any, i: number) => {
      const earnSnap = r.earnings_snapshot || {};
      const dedSnap = r.deductions_snapshot || {};

      const deductions = r
        ? Number(r.pf_amount || 0) + Number(r.tax_amount || 0) + Number(r.leave_deduction || 0) + Number(r.other_deductions || 0)
        : 0;

      return {
        sno: i + 1,
        employee_id: r.emp_code || "-",
        employee_name: r.emp_name || "-",
        designation: r.employee?.designation || "-",
        department: r.department_name || "-",
        paid_days: r.paid_days || 0,
        lop_days: r.lop_days || 0,
        basic: Number(earnSnap["Basic Salary"] || r.basic || 0),
        hra: Number(earnSnap["HRA"] || r.hra || 0),
        medical: Number(earnSnap["Medical Allowance"] || 0),
        travel: Number(earnSnap["Travelling Allowance"] || 0),
        special: Number(earnSnap["Special Allowance"] || 0),
        ot: Number(earnSnap["OT Allowance"] || 0),
        gross_salary: Number(r.gross_salary || 0),
        pf: Number(dedSnap["EPF"] || r.pf_amount || 0),
        esi: Number(dedSnap["ESI"] || 0),
        professional_tax: Number(dedSnap["Professional Tax"] || r.tax_amount || 0),
        advance: Number(dedSnap["Advance"] || 0),
        others: Number(dedSnap["Others"] || 0),
        it: Number(dedSnap["IT"] || 0),
        pli: Number(earnSnap["PLI"] || 0),
        total_deductions: deductions,
        net_salary: Number(r.net_salary || 0),
        status: (r.status === "PAID" || r.status === "RECORDED" || r.status === "VALIDATED") ? "VALIDATED" : (r.status || "PENDING"),
      };
    });

    const monthStr = MONTHS_LIST[parsedMonth - 1];
    exportPayrollToExcel(
      exportRows,
      `Salary Register ${monthStr} ${parsedYear}`,
      `salary_register_${monthStr}_${parsedYear}`
    );
  };

  const handleExportPdf = () => {
    const exportRows: PayrollExportRow[] = filtered.map((r: any, i: number) => {
      const earnSnap = r.earnings_snapshot || {};
      const dedSnap = r.deductions_snapshot || {};
      const deductions = r ? Number(r.pf_amount || 0) + Number(r.tax_amount || 0) + Number(r.leave_deduction || 0) + Number(r.other_deductions || 0) : 0;
      return {
        sno: i + 1,
        employee_id: r.emp_code || "-",
        employee_name: r.emp_name || "-",
        designation: r.employee?.designation || "-",
        department: r.department_name || "-",
        paid_days: r.paid_days || 0,
        lop_days: r.lop_days || 0,
        basic: Number(earnSnap["Basic Salary"] || r.basic || 0),
        hra: Number(earnSnap["HRA"] || r.hra || 0),
        medical: Number(earnSnap["Medical Allowance"] || 0),
        travel: Number(earnSnap["Travelling Allowance"] || 0),
        special: Number(earnSnap["Special Allowance"] || 0),
        ot: Number(earnSnap["OT Allowance"] || 0),
        pli: Number(earnSnap["PLI"] || 0),
        gross_salary: Number(r.gross_salary || 0),
        pf: Number(dedSnap["EPF"] || r.pf_amount || 0),
        esi: Number(dedSnap["ESI"] || 0),
        professional_tax: Number(dedSnap["Professional Tax"] || r.tax_amount || 0),
        advance: Number(dedSnap["Advance"] || 0),
        others: Number(dedSnap["Others"] || 0),
        it: Number(dedSnap["IT"] || 0),
        total_deductions: deductions,
        net_salary: Number(r.net_salary || 0),
        status: (r.status === "PAID" || r.status === "RECORDED" || r.status === "VALIDATED") ? "VALIDATED" : (r.status || "PENDING"),
      };
    });

    const monthStr = MONTHS_LIST[parsedMonth - 1];
    exportPayrollToPdf(
      exportRows,
      `Salary Register ${monthStr} ${parsedYear}`,
      `salary_register_${monthStr}_${parsedYear}`
    );
  };

  return (
    <div className="flex-1 flex flex-col gap-4 animate-in fade-in">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { label: "Total Records", value: stats.total, accent: "border-l-blue-500", num: "text-blue-500" },
          { label: "Validated", value: stats.validated, accent: "border-l-emerald-500", num: "text-emerald-500" },
          { label: "Pending", value: stats.pending, accent: "border-l-amber-500", num: "text-amber-500" },
          { label: "Net Disbursed", value: fmtINR(stats.totalNet), accent: "border-l-purple-500", num: "text-purple-500" },
        ].map(k => (
          <div key={k.label} className={`bg-card border border-border border-l-4 ${k.accent} rounded-xl p-4 shadow-sm`}>
            <p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground mb-2">{k.label}</p>
            <p className={`text-2xl font-bold tabular-nums ${k.num}`}>{k.value}</p>
          </div>
        ))}
      </div>
      {/* Controls */}
      <div className="flex justify-between items-center gap-3 flex-wrap">
        <div className="flex gap-2 items-center">
          <Input type="month" value={selectedMonth} onChange={(e) => setSelectedMonth(e.target.value)} className="w-44 h-8 text-xs" />
          <Input placeholder="Search by name or ID..." className="max-w-xs h-8 text-xs" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            className="h-8 text-xs gap-1.5 border-amber-500/30 text-amber-700 dark:text-amber-400 hover:bg-amber-500/10 font-medium"
            onClick={() => setDeductionReportOpen(true)}
            disabled={filtered.length === 0}
          >
            <BadgeIndianRupee className="w-3.5 h-3.5 text-amber-600" />
            Deduction Report
          </Button>
          <Button variant="outline" size="sm" className="h-8 text-xs gap-1.5" onClick={handleExport} disabled={filtered.length === 0}><FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> Excel</Button>
          <Button variant="outline" size="sm" className="h-8 text-xs gap-1.5" onClick={handleExportPdf} disabled={filtered.length === 0}><FileText className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" /> PDF</Button>
        </div>
      </div>
      {/* Table */}
      <div className="flex-1 bg-card border border-border rounded-xl overflow-auto">
        <table className="w-full text-[13px] whitespace-nowrap">
          <thead className="sticky top-0 z-10">
            <tr className="bg-muted/60 border-b border-border text-[10px] uppercase tracking-widest font-semibold text-muted-foreground text-left">
              <th className="px-3 py-3 border-r border-border/40">S.No</th>
              <th className="px-3 py-3 border-r border-border/40"><ColumnFilterHeader columnKey="emp_code" label="Emp Code" state={colState} onStateChange={setColState} data={enrichedRows} /></th>
              <th className="px-3 py-3 border-r border-border/40"><ColumnFilterHeader columnKey="emp_name" label="Name" state={colState} onStateChange={setColState} data={enrichedRows} /></th>
              <th className="px-3 py-3 border-r border-border/40"><ColumnFilterHeader columnKey="department_name" label="Dept" state={colState} onStateChange={setColState} data={enrichedRows} /></th>
              <th className="px-3 py-3 border-r border-border/40 text-center"><ColumnFilterHeader columnKey="paid_days" label="Paid" state={colState} onStateChange={setColState} data={enrichedRows} className="text-center" /></th>
              <th className="px-3 py-3 border-r border-border/40 text-center"><ColumnFilterHeader columnKey="lop_days" label="LOP" state={colState} onStateChange={setColState} data={enrichedRows} className="text-center text-red-400" /></th>
              <th className="px-3 py-3 border-r border-border/40 text-right"><ColumnFilterHeader columnKey="basic_amt" label="Basic" state={colState} onStateChange={setColState} data={enrichedRows} className="text-right" /></th>
              <th className="px-3 py-3 border-r border-border/40 text-right"><ColumnFilterHeader columnKey="hra_amt" label="HRA" state={colState} onStateChange={setColState} data={enrichedRows} className="text-right" /></th>
              <th className="px-3 py-3 border-r border-border/40 text-right"><ColumnFilterHeader columnKey="med_amt" label="Med" state={colState} onStateChange={setColState} data={enrichedRows} className="text-right" /></th>
              <th className="px-3 py-3 border-r border-border/40 text-right"><ColumnFilterHeader columnKey="travel_amt" label="Travel" state={colState} onStateChange={setColState} data={enrichedRows} className="text-right" /></th>
              <th className="px-3 py-3 border-r border-border/40 text-right"><ColumnFilterHeader columnKey="special_amt" label="Special" state={colState} onStateChange={setColState} data={enrichedRows} className="text-right" /></th>
              <th className="px-3 py-3 border-r border-border/40 text-right"><ColumnFilterHeader columnKey="ot_amt" label="OT" state={colState} onStateChange={setColState} data={enrichedRows} className="text-right" /></th>
              <th className="px-3 py-3 border-r border-border/40 text-right"><ColumnFilterHeader columnKey="gross_salary_num" label="Gross" state={colState} onStateChange={setColState} data={enrichedRows} className="text-right text-emerald-500 font-bold" /></th>
              <th className="px-3 py-3 border-r border-border/40 text-right"><ColumnFilterHeader columnKey="epf_amt" label="EPF" state={colState} onStateChange={setColState} data={enrichedRows} className="text-right text-red-400" /></th>
              <th className="px-3 py-3 border-r border-border/40 text-right"><ColumnFilterHeader columnKey="esi_amt" label="ESI" state={colState} onStateChange={setColState} data={enrichedRows} className="text-right text-red-400" /></th>
              <th className="px-3 py-3 border-r border-border/40 text-right"><ColumnFilterHeader columnKey="ptax_amt" label="P.Tax" state={colState} onStateChange={setColState} data={enrichedRows} className="text-right text-red-400" /></th>
              <th className="px-3 py-3 border-r border-border/40 text-right"><ColumnFilterHeader columnKey="advance_amt" label="Adv" state={colState} onStateChange={setColState} data={enrichedRows} className="text-right text-red-400" /></th>
              <th className="px-3 py-3 border-r border-border/40 text-right"><ColumnFilterHeader columnKey="net_salary_num" label="Net" state={colState} onStateChange={setColState} data={enrichedRows} className="text-right text-primary font-bold" /></th>
              <th className="px-3 py-3"><ColumnFilterHeader columnKey="status_val" label="Status" state={colState} onStateChange={setColState} data={enrichedRows} options={["VALIDATED", "PENDING"]} /></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/50">
            {isLoading
              ? <tr><td colSpan={19} className="text-center py-16 text-muted-foreground"><Loader2 className="w-5 h-5 animate-spin inline mr-2" />Loading salary data…</td></tr>
              : filtered.length === 0
                ? <tr><td colSpan={19} className="text-center py-16 text-muted-foreground">No salary records found for {MONTHS_LIST[parsedMonth - 1]} {parsedYear}.</td></tr>
                : filtered.map((r: any, i: number) => {
                  const isValidated = String(r.status).toUpperCase() === "PAID" || String(r.status).toUpperCase() === "RECORDED" || String(r.status).toUpperCase() === "VALIDATED";
                  return (
                    <tr key={r.id} className="hover:bg-muted/30 transition-colors font-mono text-xs">
                      <td className="px-3 py-2.5 text-muted-foreground">{i + 1}</td>
                      <td className="px-3 py-2.5 font-semibold text-primary">{r.emp_code}</td>
                      <td className="px-3 py-2.5 font-sans font-medium text-[13px]">{r.emp_name}</td>
                      <td className="px-3 py-2.5 font-sans text-muted-foreground">{r.department_name}</td>
                      <td className="px-3 py-2.5 text-center">{r.paid_days ?? "—"}</td>
                      <td className="px-3 py-2.5 text-center text-red-400">{r.lop_days > 0 ? r.lop_days : "—"}</td>
                      <td className="px-3 py-2.5 text-right">{fmtINR(r.basic_amt)}</td>
                      <td className="px-3 py-2.5 text-right">{fmtINR(r.hra_amt)}</td>
                      <td className="px-3 py-2.5 text-right">{fmtINR(r.med_amt)}</td>
                      <td className="px-3 py-2.5 text-right">{fmtINR(r.travel_amt)}</td>
                      <td className="px-3 py-2.5 text-right">{fmtINR(r.special_amt)}</td>
                      <td className="px-3 py-2.5 text-right">{fmtINR(r.ot_amt)}</td>
                      <td className="px-3 py-2.5 text-right font-bold text-emerald-500">{fmtINR(r.gross_salary_num)}</td>
                      <td className="px-3 py-2.5 text-right text-red-400">{fmtINR(r.epf_amt)}</td>
                      <td className="px-3 py-2.5 text-right text-red-400">{fmtINR(r.esi_amt)}</td>
                      <td className="px-3 py-2.5 text-right text-red-400">{fmtINR(r.ptax_amt)}</td>
                      <td className="px-3 py-2.5 text-right text-red-400">{fmtINR(r.advance_amt)}</td>
                      <td className="px-3 py-2.5 text-right font-bold text-primary">{fmtINR(r.net_salary_num)}</td>
                      <td className="px-3 py-2.5 font-sans">
                        {isValidated ? (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded text-xs font-semibold bg-emerald-600 text-white shadow-xs">
                            VALIDATED
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded text-xs font-semibold bg-amber-500 text-white shadow-xs">
                            PENDING
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
            }
          </tbody>
        </table>
      </div>

      {deductionReportOpen && (
        <DeductionReportModal
          isOpen={deductionReportOpen}
          onClose={() => setDeductionReportOpen(false)}
          rows={filtered}
          monthName={MONTHS_LIST[parsedMonth - 1]}
          year={parsedYear}
        />
      )}
    </div>
  );
}

function GenericReportView({ tab }: { tab: string }) {
  const [report, setReport] = useState("master");
  const [dateRange, setDateRange] = useState<DateRange | undefined>({
    from: new Date(),
    to: new Date(),
  });

  const reports: Record<string, { id: string, label: string }[]> = {
    attendance: [{ id: "master", label: "Daily IN/OUT Punches" }, { id: "monthly", label: "Monthly Register" }, { id: "ot", label: "Overtime Report" }],
    leave: [{ id: "master", label: "Leave Summary" }, { id: "permission", label: "Permission Summary" }, { id: "od", label: "OD Register" }],
    payroll: [{ id: "master", label: "Salary Register" }, { id: "pf", label: "PF/ESI Statutory" }, { id: "bank", label: "Bank Transfer Statement" }],
  };

  const currentOpts = reports[tab] || [];

  return (
    <div className="h-full flex flex-col space-y-4 animate-in fade-in">
      <div className="flex items-center justify-between gap-3 flex-wrap border-b border-border pb-2">
        <div className="flex gap-2">
          {currentOpts.map(r => (
            <Button key={r.id} variant={report === r.id ? "default" : "ghost"} size="sm" onClick={() => setReport(r.id)} className="rounded-full px-4 h-8 text-xs">{r.label}</Button>
          ))}
        </div>
        <div className="flex items-center gap-3 bg-card px-3 py-1.5 rounded-md border border-border shadow-sm">
          <span className="text-xs font-medium text-muted-foreground">Select Date Range:</span>
          <DateRangePicker date={dateRange} setDate={setDateRange} />
        </div>
      </div>
      <div className="flex-1 bg-card border border-border rounded-sm overflow-auto flex items-center justify-center text-muted-foreground flex-col">
        <FileSpreadsheet className="w-12 h-12 mb-4 opacity-20" />
        <p>Report data for <strong>{currentOpts.find(x => x.id === report)?.label}</strong> will render here.</p>
        <p className="text-xs mt-2 opacity-50">Filter applied: {dateRange?.from ? format(dateRange.from, "dd-MMM-yyyy") : "—"} to {dateRange?.to ? format(dateRange.to, "dd-MMM-yyyy") : "—"}</p>
      </div>
    </div>
  );
}

function AttendanceReportView({ filters }: { filters: Filters }) {
  const { searchStr } = useRouterState({
    select: (s) => ({ searchStr: s.location.searchStr || "" }),
  });
  const areaFromQuery = useMemo(() => {
    const sp = new URLSearchParams(searchStr);
    return sp.get("area");
  }, [searchStr]);

  const [activeView, setActiveView] = useState<"overview" | "total_present" | "staff" | "rathinam" | "subcon_list" | "subcon_detail" | "area_detail" | "area_subcon_list" | "area_staff" | "area_rathinam" | "area_status_detail" | "area_subcon_detail">(areaFromQuery ? "area_detail" : "overview");
  const [selectedDept, setSelectedDept] = useState<{ code: string, name: string } | null>(null);
  const [selectedArea, setSelectedArea] = useState<{ name: string } | null>(areaFromQuery ? { name: areaFromQuery } : null);
  const [selectedEmployeeForDetail, setSelectedEmployeeForDetail] = useState<Record<string, any> | null>(null);

  useEffect(() => {
    if (areaFromQuery) {
      setSelectedArea({ name: areaFromQuery });
      setActiveView("area_detail");
    } else {
      setSelectedArea(null);
      setActiveView("overview");
    }
  }, [areaFromQuery]);

  const today = new Date();
  const yesterday = subDays(today, 1);
  const [dateRange, setDateRange] = useState<DateRange | undefined>({
    from: today,
    to: today,
  });

  // Fetch Attendance Transactions for Date Range with 1-day lookback for overnight shift pairing
  const safeStart = dateRange?.from ? format(dateRange.from, "yyyy-MM-dd") : format(today, "yyyy-MM-dd");
  const safeEnd = dateRange?.to ? format(dateRange.to, "yyyy-MM-dd") : safeStart;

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

  const queryStartDateTime = `${safeStart} 00:00:00`;
  const queryEndDateTime = `${safeEnd} 23:59:59`;

  const { data: transactionsResp, isLoading: isLoadingTx, refetch: refetchTx } = useQuery({
    queryKey: ["vendor_transactions_api", queryStartDateTime, queryEndDateTime],
    queryFn: async () => fetchVendorTransactions({ startTime: queryStartDateTime, endTime: queryEndDateTime, pageSize: 10000 }),
    staleTime: 5 * 60 * 1000,
  });

  const { data: employeesResp, isLoading: isLoadingEmp } = useQuery({
    queryKey: ["vendor_employees_api"],
    queryFn: async () => fetchVendorEmployees(),
    staleTime: 10 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
  });

  const { data: dbEmployeesMap } = useDatabaseEmployees();

  const { data: areasResp, isLoading: isLoadingAreas } = useQuery({
    queryKey: ["vendor_areas_api"],
    queryFn: async () => fetchVendorAreas(),
    staleTime: 10 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
  });

  const { data: dbSubcontractors = [], isLoading: isLoadingDepts } = useQuery({
    queryKey: ["subcontractor_master_active"],
    queryFn: async () => {
      const { data } = await (supabase as any).from("subcontractor_master").select("id, company_name").eq("status", "Active").order("company_name");
      return data || [];
    }
  });

  const { data: deptsResp, isLoading: isLoadingVendorDepts } = useQuery({
    queryKey: ["vendor_departments_api"],
    queryFn: async () => fetchVendorDepartments()
  });

  const { data: rangeLeaves = [] } = useQuery({
    queryKey: ["hr_reports_range_leaves", safeStart, safeEnd],
    queryFn: async () => {
      const { data } = await (supabase as any)
        .from("hr_leave_requests")
        .select("employee_id, status, start_date, end_date, reason, days")
        .eq("status", "approved")
        .lte("start_date", safeEnd)
        .gte("end_date", safeStart);
      return data || [];
    },
    staleTime: 60000,
  });

  const { data: rangeODs = [] } = useQuery({
    queryKey: ["hr_reports_range_ods", safeStart, safeEnd],
    queryFn: async () => {
      const { data } = await (supabase as any)
        .from("hr_od_requests")
        .select("employee_id, status, od_date, purpose, location")
        .eq("status", "approved")
        .gte("od_date", safeStart)
        .lte("od_date", safeEnd);
      return data || [];
    },
    staleTime: 60000,
  });

  // Fetch Master Locations from Supabase locations database table
  const { data: dbLocations = [] } = useQuery({
    queryKey: ["db_locations_table_reports"],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("locations")
        .select("*")
        .order("id", { ascending: true });
      if (error) {
        console.warn("Could not query locations table for reports:", error);
        return [];
      }
      return data || [];
    },
  });

  // Fetch Registered Face Profiles for Dynamic Active Location mapping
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

  const leaveSet = useMemo(() => {
    const set = new Set<string>();
    rangeLeaves.forEach((l: any) => {
      const raw = String(l.employee_id || "").trim();
      if (!raw) return;
      const canon = getCanonicalEmpCode(raw, dbEmployeesMap);
      if (canon) set.add(canon);
      set.add(raw);
      set.add(raw.toUpperCase());
      const unpadded = !isNaN(Number(raw)) ? String(parseInt(raw, 10)) : raw;
      const padded = !isNaN(Number(raw)) ? String(parseInt(raw, 10)).padStart(5, "0") : raw;
      set.add(unpadded);
      set.add(padded);
    });
    return set;
  }, [rangeLeaves, dbEmployeesMap]);

  const odSet = useMemo(() => {
    const set = new Set<string>();
    rangeODs.forEach((o: any) => {
      const raw = String(o.employee_id || "").trim();
      if (!raw) return;
      const canon = getCanonicalEmpCode(raw, dbEmployeesMap);
      if (canon) set.add(canon);
      set.add(raw);
      set.add(raw.toUpperCase());
      const unpadded = !isNaN(Number(raw)) ? String(parseInt(raw, 10)) : raw;
      const padded = !isNaN(Number(raw)) ? String(parseInt(raw, 10)).padStart(5, "0") : raw;
      set.add(unpadded);
      set.add(padded);
    });
    return set;
  }, [rangeODs, dbEmployeesMap]);

  const employeeLeavesMap = useMemo(() => {
    const map = new Map<string, any[]>();
    rangeLeaves.forEach((l: any) => {
      const raw = String(l.employee_id || "").trim();
      if (!raw) return;
      const canon = getCanonicalEmpCode(raw, dbEmployeesMap);
      const keys = [raw, raw.toUpperCase(), canon];
      if (!isNaN(Number(raw))) {
        keys.push(String(parseInt(raw, 10)));
        keys.push(String(parseInt(raw, 10)).padStart(5, "0"));
      }
      keys.forEach((k) => {
        if (!k) return;
        if (!map.has(k)) map.set(k, []);
        map.get(k)!.push(l);
      });
    });
    return map;
  }, [rangeLeaves, dbEmployeesMap]);

  const employeeODsMap = useMemo(() => {
    const map = new Map<string, any[]>();
    rangeODs.forEach((o: any) => {
      const raw = String(o.employee_id || "").trim();
      if (!raw) return;
      const canon = getCanonicalEmpCode(raw, dbEmployeesMap);
      const keys = [raw, raw.toUpperCase(), canon];
      if (!isNaN(Number(raw))) {
        keys.push(String(parseInt(raw, 10)));
        keys.push(String(parseInt(raw, 10)).padStart(5, "0"));
      }
      keys.forEach((k) => {
        if (!k) return;
        if (!map.has(k)) map.set(k, []);
        map.get(k)!.push(o);
      });
    });
    return map;
  }, [rangeODs, dbEmployeesMap]);

  const allDepts = useMemo(() => {
    const deptsMap = new Map<string, { id: string, name: string }>();

    if (deptsResp?.data) {
      deptsResp.data.forEach((d: any) => {
        const deptCode = String(d.dept_code || d.id || "");
        const deptName = d.dept_name || d.name || "—";
        const dNameLow = deptName.toLowerCase();

        const isStaff = dNameLow.includes("staff");
        const isRathinam = deptCode === "3" || dNameLow.includes("rathinam");

        if (!isStaff && !isRathinam && deptName !== "—") {
          const key = `${deptCode}___${deptName}`;
          if (!deptsMap.has(key)) {
            deptsMap.set(key, { id: deptCode, name: deptName });
          }
        }
      });
    }

    return Array.from(deptsMap.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [deptsResp?.data]);

  const isLoading = isLoadingTx || isLoadingEmp || isLoadingDepts || isLoadingVendorDepts || isLoadingAreas;

  const [areaStatusFilter, setAreaStatusFilter] = useState<"all" | "present" | "checkout" | "absent" | "inactive" | "leave" | "od">("all");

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

    // 3. Dynamic distinct locations strictly from the 3 database tables: vme_staff, blue_collar_employees, subcontractor_labour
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
    if (!rawArea && emp?.working_location && emp.working_location !== "—") rawArea = String(emp.working_location);
    if (!rawArea && emp?.location && emp.location !== "—") rawArea = String(emp.location);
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

  const dashboardMetrics = useMemo(() => {
    const empTxMap = new Map<string, any[]>();
    if (transactionsResp?.data) {
      transactionsResp.data.forEach((tx: any) => {
        if (!tx.punch_time) return;
        const pDate = String(tx.punch_time).split(" ")[0];
        if (pDate < safeStart || pDate > safeEnd) return;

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

    const areaMap = new Map<string, any>();
    candidateAreas.forEach((a) => {
      areaMap.set(a.areaName.toLowerCase(), {
        areaCode: a.areaCode,
        areaName: a.areaName,
        name: a.areaName,
        totalMembers: 0,
        totalAssigned: 0,
        currentlyPresent: 0,
        checkedOutToday: 0,
        present: 0,
        checkedOut: 0,
        absent: 0,
        inactive: 0,
        onLeave: 0,
        onOD: 0,
        occupancyRate: 0,
        attendanceRate: 0,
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
    const allProcessedRows: any[] = [];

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

    const computeEmployeeShiftHours = (rawPunches: any[], isCheckedOut: boolean = false, emp?: any): {
      firstCheckIn: Date | null;
      lastCheckOut: Date | null;
      checkInStr: string;
      checkOutStr: string;
      workTime: string;
      totalTime: string;
      latestTerminal: string;
      dailyBreakdown: Record<string, any>;
      totalDaysWorked: number;
      totalWorkMinutes: number;
      totalWorkTimeStr: string;
      totalGrossMinutes: number;
      totalGrossTimeStr: string;
    } => {
      const summary = computeEmployeeAttendanceShifts(rawPunches, safeStart, safeEnd, isCheckedOut, emp);

      const dailyBreakdown: Record<string, any> = {};
      summary.dailyMap.forEach((val, key) => {
        dailyBreakdown[key] = {
          dateStr: key,
          punches: val.punches,
          firstIn: val.firstCheckIn ? { punch_time: val.firstCheckIn } : null,
          lastOut: val.lastCheckOut ? { punch_time: val.lastCheckOut } : null,
          workMinutes: val.workMinutes,
          workTimeStr: val.workHoursStr,
          grossMinutes: val.grossMinutes,
          totalHoursStr: val.totalHoursStr,
        };
      });

      return {
        firstCheckIn: summary.firstCheckIn,
        lastCheckOut: summary.lastCheckOut,
        checkInStr: summary.checkInStr,
        checkOutStr: summary.checkOutStr,
        workTime: summary.workTime,
        totalTime: summary.totalTime,
        latestTerminal: summary.latestTerminal,
        dailyBreakdown,
        totalDaysWorked: summary.totalDaysWorked,
        totalWorkMinutes: summary.totalWorkMinutes,
        totalWorkTimeStr: summary.totalWorkTimeStr,
        totalGrossMinutes: summary.totalGrossMinutes,
        totalGrossTimeStr: summary.totalGrossTimeStr,
      };
    };

    // 1. Strictly process database employees from the 3 specified tables: vme_staff, blue_collar_employees, and subcontractor_labour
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
            name: matchedArea.areaName,
            totalMembers: 0,
            totalAssigned: 0,
            currentlyPresent: 0,
            checkedOutToday: 0,
            present: 0,
            checkedOut: 0,
            absent: 0,
            inactive: 0,
            onLeave: 0,
            onOD: 0,
            occupancyRate: 0,
            attendanceRate: 0,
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

        const isSingleDay = safeStart === safeEnd;

        // Track Leave and OD counts for the area and category within the filtered date range
        if (onLeave) {
          areaRecord.onLeave++;
          areaRecord.categories[categoryKey].leave++;
          catStats[categoryKey].leave++;
        }
        if (onOD) {
          areaRecord.onOD++;
          areaRecord.categories[categoryKey].od++;
          catStats[categoryKey].od++;
        }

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
        let isCheckedOut = false;

        if (isInactive) {
          status = "Inactive";
          catStats[categoryKey].inactive++;
          areaRecord.inactive++;
          areaRecord.categories[categoryKey].inactive++;
        } else if (isSingleDay && onLeave) {
          status = "On Leave";
        } else if (isSingleDay && onOD) {
          status = "On OD";
        } else if (punches.length > 0) {
          const sortedPunches = [...punches].sort((a: any, b: any) => new Date(a.punch_time).getTime() - new Date(b.punch_time).getTime());
          const lastPunch = sortedPunches[sortedPunches.length - 1];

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
            areaRecord.checkedOutToday++;
            areaRecord.checkedOut++;
            areaRecord.categories[categoryKey].checkedOut++;
            catStats[categoryKey].checkedOut++;
          } else {
            status = "Present";
            areaRecord.currentlyPresent++;
            areaRecord.present++;
            areaRecord.categories[categoryKey].present++;
            catStats[categoryKey].present++;
          }
        } else if (onLeave) {
          status = "On Leave";
        } else if (onOD) {
          status = "On OD";
        } else {
          status = "Absent";
          areaRecord.absent++;
          areaRecord.categories[categoryKey].absent++;
          catStats[categoryKey].absent++;
        }

        const punchStats = computeEmployeeShiftHours(punches, isCheckedOut, dbEmp);

        const formattedCategory = categoryKey === "staff" ? "Staff" : categoryKey === "rathinam" ? "Blue Collar Employee" : "Sub Contractor";

        const empLeaves = employeeLeavesMap.get(canonicalCode) || employeeLeavesMap.get(key) || [];
        const empODs = employeeODsMap.get(canonicalCode) || employeeODsMap.get(key) || [];

        const empDetail: Record<string, any> = {
          _id: `${canonicalCode}-${safeStart}`,
          employee_id: canonicalCode,
          employee_name: empName,
          contractor: contractor,
          department: deptName,
          designation: designation,
          category: formattedCategory,
          areaName: matchedArea.areaName,
          primaryLocation: primaryLoc,
          activeLocation: activeLoc,
          _isRelocated: !isSameLocation,
          terminalAlias: punchStats.latestTerminal || "—",
          check_in: punchStats.checkInStr,
          check_out: punchStats.checkOutStr,
          work_hrs: punchStats.workTime,
          total_hrs: punchStats.totalTime,
          status,
          _category: categoryKey,
          _isStaff: categoryKey === "staff",
          _isRathinam: categoryKey === "rathinam",
          _isSubcon: categoryKey === "contractors",
          _dept_code: String((dbEmp as any).dept_code || ""),
          _matchedAreaName: matchedArea.areaName,
          _areas: [matchedArea.areaName],
          _contractor: contractor,
          _status: status,
          _hasLeave: onLeave,
          _hasOD: onOD,
          _leaves: empLeaves,
          _ods: empODs,
          _rawPunches: punches,
          _dailyBreakdown: punchStats.dailyBreakdown,
          _totalDaysWorked: punchStats.totalDaysWorked,
          _totalWorkMinutes: punchStats.totalWorkMinutes,
          _totalWorkTimeStr: punchStats.totalWorkTimeStr,
          _totalGrossMinutes: punchStats.totalGrossMinutes,
          _totalGrossTimeStr: punchStats.totalGrossTimeStr,
          _dates: safeStart,
          _safeEnd: safeEnd,
          _weekdays: format(new Date(safeStart), "EEEE"),
          _check_in_full: punchStats.checkInStr,
          _check_out_full: punchStats.checkOutStr,
          _sort_time: punchStats.firstCheckIn ? (punchStats.firstCheckIn as Date).getTime() : (punchStats.lastCheckOut ? (punchStats.lastCheckOut as Date).getTime() : 0),
        };

        areaRecord.employees.push(empDetail);
        allProcessedRows.push(empDetail);
      });
    }

    // 2. Process VME Management employees strictly into "Others" area card (not added to total plant workforce)
    let othersAreaRecord = areaMap.get("others");
    if (!othersAreaRecord) {
      othersAreaRecord = {
        areaCode: "OTH",
        areaName: "Others",
        name: "Others",
        totalMembers: 0,
        totalAssigned: 0,
        currentlyPresent: 0,
        checkedOutToday: 0,
        present: 0,
        checkedOut: 0,
        absent: 0,
        inactive: 0,
        onLeave: 0,
        onOD: 0,
        occupancyRate: 0,
        attendanceRate: 0,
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

        if (onLeave) {
          othersAreaRecord!.onLeave = (othersAreaRecord!.onLeave || 0) + 1;
        }
        if (onOD) {
          othersAreaRecord!.onOD = (othersAreaRecord!.onOD || 0) + 1;
        }

        const isSingleDay = safeStart === safeEnd;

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
        let isCheckedOut = false;

        if (isInactive) {
          status = "Inactive";
          othersAreaRecord!.inactive = (othersAreaRecord!.inactive || 0) + 1;
        } else if (isSingleDay && onLeave) {
          status = "On Leave";
        } else if (isSingleDay && onOD) {
          status = "On OD";
        } else if (punches.length > 0) {
          const sortedPunches = [...punches].sort((a: any, b: any) => new Date(a.punch_time).getTime() - new Date(b.punch_time).getTime());
          const lastPunch = sortedPunches[sortedPunches.length - 1];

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
            othersAreaRecord!.checkedOutToday++;
            othersAreaRecord!.checkedOut++;
          } else {
            status = "Present";
            othersAreaRecord!.currentlyPresent++;
            othersAreaRecord!.present++;
          }
        } else if (onLeave) {
          status = "On Leave";
        } else if (onOD) {
          status = "On OD";
        } else {
          status = "Absent";
          othersAreaRecord!.absent++;
        }

        const punchStats = computeEmployeeShiftHours(punches, isCheckedOut, dbEmp);

        const empLeaves = employeeLeavesMap.get(canonicalCode) || employeeLeavesMap.get(key) || [];
        const empODs = employeeODsMap.get(canonicalCode) || employeeODsMap.get(key) || [];

        const empDetail: Record<string, any> = {
          _id: `${canonicalCode}-${safeStart}`,
          employee_id: canonicalCode,
          employee_name: empName,
          contractor: contractor,
          department: deptName,
          designation: designation,
          category: "Management",
          areaName: "Others",
          terminalAlias: punchStats.latestTerminal || "—",
          check_in: punchStats.checkInStr,
          check_out: punchStats.checkOutStr,
          work_hrs: punchStats.workTime,
          total_hrs: punchStats.totalTime,
          status,
          _category: "others",
          _isStaff: false,
          _isRathinam: false,
          _isSubcon: false,
          _dept_code: "",
          _matchedAreaName: "Others",
          _areas: ["Others"],
          _contractor: contractor,
          _status: status,
          _hasLeave: onLeave,
          _hasOD: onOD,
          _leaves: empLeaves,
          _ods: empODs,
          _rawPunches: punches,
          _dailyBreakdown: punchStats.dailyBreakdown,
          _totalDaysWorked: punchStats.totalDaysWorked,
          _totalWorkMinutes: punchStats.totalWorkMinutes,
          _totalWorkTimeStr: punchStats.totalWorkTimeStr,
          _totalGrossMinutes: punchStats.totalGrossMinutes,
          _totalGrossTimeStr: punchStats.totalGrossTimeStr,
          _dates: safeStart,
          _safeEnd: safeEnd,
          _weekdays: format(new Date(safeStart), "EEEE"),
          _check_in_full: punchStats.checkInStr,
          _check_out_full: punchStats.checkOutStr,
          _sort_time: punchStats.firstCheckIn ? (punchStats.firstCheckIn as Date).getTime() : (punchStats.lastCheckOut ? (punchStats.lastCheckOut as Date).getTime() : 0),
        };

        othersAreaRecord!.employees.push(empDetail);
        allProcessedRows.push(empDetail);
      });
    }

    // 3. Process unlinked / other biometric transactions into "Mismatch" area card
    let mismatchRecord = areaMap.get("mismatch");
    if (!mismatchRecord) {
      mismatchRecord = {
        areaCode: "MIS",
        areaName: "Mismatch",
        name: "Mismatch",
        totalMembers: 0,
        totalAssigned: 0,
        currentlyPresent: 0,
        checkedOutToday: 0,
        present: 0,
        checkedOut: 0,
        absent: 0,
        inactive: 0,
        onLeave: 0,
        onOD: 0,
        occupancyRate: 0,
        attendanceRate: 0,
        categories: {
          staff: { total: 0, inactive: 0, present: 0, checkedOut: 0, absent: 0, leave: 0, od: 0 },
          rathinam: { total: 0, inactive: 0, present: 0, checkedOut: 0, absent: 0, leave: 0, od: 0 },
          contractors: { total: 0, inactive: 0, present: 0, checkedOut: 0, absent: 0, leave: 0, od: 0 },
        },
        employees: []
      };
      areaMap.set("mismatch", mismatchRecord);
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

      // Replicate exact Attendance Page designation logic
      let designation = dbEmp?.designation;
      if (!designation || designation === "—") {
        if (typeof vEmp?.position === "object" && vEmp.position !== null) {
          designation = vEmp.position?.position_name || vEmp.position?.name || "";
        } else if (vEmp?.position) {
          designation = String(vEmp.position);
        } else if (vEmp?.designation) {
          designation = String(vEmp.designation);
        } else if (vEmp?.position_name) {
          designation = String(vEmp.position_name);
        }
      }
      designation = designation || "—";

      // Replicate exact Attendance Page contractor logic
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

      mismatchRecord!.totalAssigned++;

      let status: "Present" | "Checked Out" | "Absent" = "Present";
      let isCheckedOut = false;

      if (rawPunches.length > 0) {
        const sortedPunches = [...rawPunches].sort((a: any, b: any) => new Date(a.punch_time).getTime() - new Date(b.punch_time).getTime());
        const lastPunch = sortedPunches[sortedPunches.length - 1];

        const lastState = String(lastPunch.punch_state || "0");
        const terminal = String(lastPunch.terminal_alias || lastPunch.area_alias || "").toLowerCase();
        const isExplicitOut = lastState === "1" || terminal.includes("out") || terminal.includes("exit");
        const isExplicitIn = lastState === "0" || terminal.includes("in") || terminal.includes("entry");

        if (isExplicitOut) {
          isCheckedOut = true;
        } else if (isExplicitIn) {
          isCheckedOut = false;
        } else {
          isCheckedOut = lastState === "1" || (sortedPunches.length >= 2 && sortedPunches.length % 2 === 0 && lastState !== "0");
        }

        if (isCheckedOut) {
          status = "Checked Out";
          mismatchRecord!.checkedOutToday++;
          mismatchRecord!.checkedOut++;
        } else {
          status = "Present";
          mismatchRecord!.currentlyPresent++;
          mismatchRecord!.present++;
        }
      }

      const punchStats = computeEmployeeShiftHours(rawPunches, isCheckedOut, dbEmp);

      // Resolve area name from terminal alias / punch location or vEmp.area
      let detectedArea = "";
      const latestPunch = rawPunches.length > 0 ? rawPunches[rawPunches.length - 1] : null;
      const term = String(latestPunch?.terminal_alias || latestPunch?.area_alias || "").toLowerCase();
      if (term.includes("kpr")) detectedArea = "KPR";
      else if (term.includes("yard")) detectedArea = "Yard";
      else if (term.includes("factory") || term.includes("plant")) detectedArea = "Factory";
      else if (term.includes("hcs")) detectedArea = "HCS";
      else if (vEmp?.area) {
        detectedArea = typeof vEmp.area === "object" ? String(vEmp.area.area_name || vEmp.area.name || "") : String(vEmp.area);
      }
      const areaDisplayName = detectedArea || "—";

      const categoryDisplayName = "Mismatch";

      const empDetail: Record<string, any> = {
        _id: `${cleanCode}-${safeStart}`,
        id: cleanCode,
        emp_code: cleanCode,
        employee_id: cleanCode,
        employee_name: empName,
        contractor: contractor,
        department: deptName,
        designation: designation,
        category: categoryDisplayName,
        areaName: areaDisplayName,
        terminalAlias: punchStats.latestTerminal || "—",
        check_in: punchStats.checkInStr,
        check_out: punchStats.checkOutStr,
        work_hrs: punchStats.workTime,
        total_hrs: punchStats.totalTime,
        status,
        _category: "mismatch",
        _isStaff: false,
        _isRathinam: false,
        _isSubcon: false,
        _dept_code: "",
        _matchedAreaName: "Mismatch",
        _areas: ["Mismatch"],
        _contractor: contractor,
        _status: status,
        _rawPunches: rawPunches,
        _dailyBreakdown: punchStats.dailyBreakdown,
        _totalDaysWorked: punchStats.totalDaysWorked,
        _totalWorkMinutes: punchStats.totalWorkMinutes,
        _totalWorkTimeStr: punchStats.totalWorkTimeStr,
        _totalGrossMinutes: punchStats.totalGrossMinutes,
        _totalGrossTimeStr: punchStats.totalGrossTimeStr,
        _dates: safeStart,
        _safeEnd: safeEnd,
        _weekdays: format(new Date(safeStart), "EEEE"),
        _check_in_full: punchStats.checkInStr,
        _check_out_full: punchStats.checkOutStr,
        _sort_time: punchStats.firstCheckIn ? (punchStats.firstCheckIn as Date).getTime() : (punchStats.lastCheckOut ? (punchStats.lastCheckOut as Date).getTime() : 0),
      };

      mismatchRecord!.employees.push(empDetail);
      allProcessedRows.push(empDetail);
    });

    const isSingleDay = safeStart === safeEnd;
    const areaList = Array.from(areaMap.values())
      .map((a) => {
        const totalMembers = a.totalAssigned;
        const inactive = a.inactive || 0;
        const totalActive = Math.max(0, totalMembers - inactive);
        const absent = isSingleDay
          ? Math.max(0, totalActive - (a.currentlyPresent + a.checkedOutToday + (a.onLeave || 0) + (a.onOD || 0)))
          : a.absent;

        const occupancyRate = totalActive > 0
          ? Math.round((a.currentlyPresent / totalActive) * 100)
          : (totalMembers > 0 ? Math.round((a.currentlyPresent / totalMembers) * 100) : 0);
        const attendanceRate = totalActive > 0
          ? Math.round(((a.currentlyPresent + a.checkedOutToday + (a.onOD || 0)) / totalActive) * 100)
          : (totalMembers > 0 ? Math.round(((a.currentlyPresent + a.checkedOutToday + (a.onOD || 0)) / totalMembers) * 100) : 0);

        return {
          ...a,
          count: a.currentlyPresent + a.checkedOutToday,
          present: a.currentlyPresent,
          checkedOut: a.checkedOutToday,
          totalMembers,
          totalAssigned: totalMembers,
          inactive,
          absent,
          onLeave: a.onLeave || 0,
          onOD: a.onOD || 0,
          occupancyRate,
          attendanceRate,
        };
      })
      .filter((a) => a.totalMembers > 0 || a.present > 0 || a.checkedOut > 0)
      .sort((a, b) => b.totalMembers - a.totalMembers || b.present - a.present);

    return {
      catStats,
      staffTotal: catStats.staff.total,
      rathinamTotal: catStats.rathinam.total,
      subconTotal: catStats.contractors.total,
      areaList,
      allProcessedRows,
    };
  }, [employeesResp?.data, dbEmployeesMap, transactionsResp?.data, candidateAreas, leaveSet, odSet, safeStart, safeEnd, faceRegistrationMap]);

  const counts = useMemo(() => {
    return {
      staff: dashboardMetrics.catStats.staff.present,
      rathinam: dashboardMetrics.catStats.rathinam.present,
      subcon: dashboardMetrics.catStats.contractors.present,
      staffOut: dashboardMetrics.catStats.staff.checkedOut,
      rathinamOut: dashboardMetrics.catStats.rathinam.checkedOut,
      subconOut: dashboardMetrics.catStats.contractors.checkedOut,
      staffAbsent: dashboardMetrics.catStats.staff.absent,
      rathinamAbsent: dashboardMetrics.catStats.rathinam.absent,
      subconAbsent: dashboardMetrics.catStats.contractors.absent,
      staffTotal: dashboardMetrics.staffTotal,
      rathinamTotal: dashboardMetrics.rathinamTotal,
      subconTotal: dashboardMetrics.subconTotal,
      subconDepts: allDepts.map(d => {
        const count = dashboardMetrics.allProcessedRows.filter(r => (r._isSubcon && r._status === "Present" && (r.department === d.name || r._contractor === d.name))).length;
        return { name: d.name, code: String(d.id), count };
      }).filter(d => d.count > 0).sort((a, b) => a.name.localeCompare(b.name))
    };
  }, [dashboardMetrics, allDepts]);

  const areaCounts = dashboardMetrics.areaList;

  const areaCategoryCounts = useMemo(() => {
    if (!selectedArea || !selectedArea.name) return {
      staff: { present: 0, checkedOut: 0, onLeave: 0, onOD: 0, absent: 0, inactive: 0, total: 0 },
      rathinam: { present: 0, checkedOut: 0, onLeave: 0, onOD: 0, absent: 0, inactive: 0, total: 0 },
      subcon: { present: 0, checkedOut: 0, onLeave: 0, onOD: 0, absent: 0, inactive: 0, total: 0 },
      subconDepts: [] as any[]
    };

    const targetArea = areaCounts.find((a: any) => a.name.toLowerCase() === selectedArea.name.toLowerCase());
    const areaEmployees = targetArea?.employees || [];

    const stats = {
      staff: { present: 0, checkedOut: 0, onLeave: 0, onOD: 0, absent: 0, inactive: 0, total: 0 },
      rathinam: { present: 0, checkedOut: 0, onLeave: 0, onOD: 0, absent: 0, inactive: 0, total: 0 },
      subcon: { present: 0, checkedOut: 0, onLeave: 0, onOD: 0, absent: 0, inactive: 0, total: 0 },
    };

    areaEmployees.forEach((emp: any) => {
      const catKey: 'staff' | 'rathinam' | 'subcon' = emp._isStaff ? "staff" : emp._isRathinam ? "rathinam" : "subcon";
      stats[catKey].total++;

      if (emp._status === "Checked Out") {
        stats[catKey].checkedOut++;
      } else if (emp._status === "Present") {
        stats[catKey].present++;
      } else if (emp._status === "On Leave") {
        stats[catKey].onLeave++;
      } else if (emp._status === "On OD") {
        stats[catKey].onOD++;
      } else if (emp._status === "Inactive") {
        stats[catKey].inactive++;
      } else {
        stats[catKey].absent++;
      }

      if (emp._hasLeave && emp._status !== "On Leave") {
        stats[catKey].onLeave++;
      }
      if (emp._hasOD && emp._status !== "On OD") {
        stats[catKey].onOD++;
      }
    });

    return {
      staff: stats.staff,
      rathinam: stats.rathinam,
      subcon: stats.subcon,
      subconDepts: allDepts.map(d => {
        const count = areaEmployees.filter((e: any) => (e._isSubcon && e._status === "Present" && (e.department === d.name || e._contractor === d.name))).length;
        return { name: d.name, code: String(d.id), count };
      }).filter(d => d.count > 0).sort((a, b) => a.name.localeCompare(b.name))
    };
  }, [selectedArea, areaCounts, allDepts]);

  const viewData = useMemo(() => {
    if (selectedArea && selectedArea.name && (activeView === "area_status_detail" || activeView === "area_staff" || activeView === "area_rathinam" || activeView === "area_subcon_detail" || activeView === "area_detail")) {
      const targetArea = areaCounts.find((a: any) => a.name.toLowerCase() === selectedArea.name.toLowerCase());
      let areaEmployees = targetArea?.employees || [];

      if (activeView === "area_staff") areaEmployees = areaEmployees.filter((e: any) => e._isStaff);
      else if (activeView === "area_rathinam") areaEmployees = areaEmployees.filter((e: any) => e._isRathinam);
      else if (activeView === "area_subcon_detail") {
        areaEmployees = areaEmployees.filter((e: any) => {
          if (!e._isSubcon) return false;
          if (!selectedDept || selectedDept.code === "ALL") return true;
          return (e._dept_code === selectedDept.code && (e.department === selectedDept.name || e._contractor === selectedDept.name)) || e._contractor === selectedDept.name || e.department === selectedDept.name;
        });
      }

      if (areaStatusFilter === "present") {
        areaEmployees = areaEmployees.filter((e: any) => e._status === "Present");
      } else if (areaStatusFilter === "checkout") {
        areaEmployees = areaEmployees.filter((e: any) => e._status === "Checked Out");
      } else if (areaStatusFilter === "absent") {
        areaEmployees = areaEmployees.filter((e: any) => e._status === "Absent");
      } else if (areaStatusFilter === "inactive") {
        areaEmployees = areaEmployees.filter((e: any) => e._status === "Inactive");
      } else if (areaStatusFilter === "leave") {
        areaEmployees = areaEmployees
          .filter((e: any) => e._status === "On Leave" || e._hasLeave)
          .map((e: any) => ({ ...e, status: "On Leave", _status: "On Leave" }));
      } else if (areaStatusFilter === "od") {
        areaEmployees = areaEmployees
          .filter((e: any) => e._status === "On OD" || e._hasOD)
          .map((e: any) => ({ ...e, status: "On OD", _status: "On OD" }));
      } else if (activeView === "area_staff" || activeView === "area_rathinam" || activeView === "area_subcon_detail") {
        areaEmployees = areaEmployees.filter((e: any) => e._status === "Present");
      }

      const rows = [...areaEmployees];
      rows.sort((a: any, b: any) => {
        const deptA = String(a.department || "").trim();
        const deptB = String(b.department || "").trim();
        if (deptA !== deptB) {
          return deptA.localeCompare(deptB, undefined, { sensitivity: "base" });
        }
        return a.employee_id.localeCompare(b.employee_id);
      });

      return rows;
    }

    let rows = dashboardMetrics.allProcessedRows.filter(row => {
      const isStaff = row._isStaff;
      const isRathinam = row._isRathinam;
      const isSubcon = row._isSubcon;
      const isPresent = row._status === "Present";

      let categoryMatches = false;
      if (activeView === "total_present") categoryMatches = isPresent;
      else if (activeView === "staff") categoryMatches = isStaff && isPresent;
      else if (activeView === "rathinam") categoryMatches = isRathinam && isPresent;
      else if (activeView === "subcon_detail" && selectedDept) {
        if (selectedDept.code === "ALL") categoryMatches = isSubcon && isPresent;
        else categoryMatches = isSubcon && isPresent && ((row._dept_code === selectedDept.code && (row.department === selectedDept.name || row._contractor === selectedDept.name)) || row._contractor === selectedDept.name || row.department === selectedDept.name);
      } else {
        categoryMatches = isPresent;
      }

      return categoryMatches;
    });

    return rows;
  }, [dashboardMetrics, activeView, selectedDept, selectedArea, areaStatusFilter, areaCounts]);

  const displayData = useMemo(() => {
    if (!viewData || !Array.isArray(viewData)) return [];

    if (activeView === "staff" || activeView === "rathinam" || activeView === "area_staff" || activeView === "area_rathinam") {
      return viewData.map((row: any) => {
        if (!row || typeof row !== "object") return row;
        const { contractor, ...rest } = row;
        return rest;
      });
    }
    return viewData;
  }, [viewData, activeView]);

  if (activeView === "overview") {
    const totalPresent = counts.staff + counts.rathinam + counts.subcon;
    const categoryBreakdown = [
      { name: "Staff", count: counts.staff, color: "#3b82f6", bg: "bg-blue-500/10", border: "border-l-blue-500", text: "text-blue-500" },
      { name: "Blue Collar Employees", count: counts.rathinam, color: "#f97316", bg: "bg-amber-500/10", border: "border-l-amber-500", text: "text-amber-500" },
      { name: "Sub-Contractors", count: counts.subcon, color: "#10b981", bg: "bg-emerald-500/10", border: "border-l-emerald-500", text: "text-emerald-500" },
    ];

    return (
      <div className="space-y-2.5 animate-in fade-in">
        <div className="flex items-center justify-between flex-wrap gap-2 pb-2 border-b border-border">
          <h2 className="text-sm sm:text-base font-extrabold uppercase tracking-wider text-foreground">
            Attendance Executive Summary
          </h2>
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="text-xs font-semibold text-muted-foreground whitespace-nowrap">Period:</span>
            <DateRangePicker
              date={dateRange}
              setDate={setDateRange}
              className="w-[235px] [&>button]:h-8 [&>button]:text-xs [&>button]:shadow-2xs"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div
            className="bg-card border border-border border-l-4 border-l-primary hover:border-primary/80 hover:shadow-md transition-all rounded-lg p-3 cursor-pointer group shadow-2xs relative overflow-hidden flex flex-col justify-between"
            onClick={() => setActiveView("total_present")}
          >
            <div className="flex justify-between items-start">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground group-hover:text-primary transition-colors">Total Workforce Present</p>
                <h3 className="text-2xl font-black text-foreground mt-0.5 tracking-tight tabular-nums leading-tight">{totalPresent}</h3>
              </div>
              <div className="p-1.5 rounded-lg bg-primary/10 text-primary group-hover:scale-110 transition-transform">
                <Users className="w-4 h-4" />
              </div>
            </div>
            <div className="mt-2 flex items-center gap-2">
              <div className="w-full bg-muted rounded-full h-1.5 overflow-hidden flex">
                <div style={{ width: totalPresent ? `${(counts.staff / totalPresent) * 100}%` : "0%" }} className="bg-blue-500 h-full" />
                <div style={{ width: totalPresent ? `${(counts.rathinam / totalPresent) * 100}%` : "0%" }} className="bg-amber-500 h-full" />
                <div style={{ width: totalPresent ? `${(counts.subcon / totalPresent) * 100}%` : "0%" }} className="bg-emerald-500 h-full" />
              </div>
            </div>
          </div>

          <div
            className="bg-card border border-border border-l-4 border-l-blue-500 hover:border-blue-500/80 hover:shadow-md transition-all rounded-lg p-3 cursor-pointer group shadow-2xs flex flex-col justify-between"
            onClick={() => setActiveView("staff")}
          >
            <div className="flex justify-between items-start">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground group-hover:text-blue-500 transition-colors">Staff Members</p>
                <h3 className="text-2xl font-black text-blue-500 mt-0.5 tracking-tight tabular-nums leading-tight">{counts.staff}</h3>
              </div>
              <div className="p-1.5 rounded-lg bg-blue-500/10 text-blue-500 group-hover:scale-110 transition-transform">
                <Users className="w-4 h-4" />
              </div>
            </div>
            <p className="text-[11px] text-muted-foreground mt-2 flex items-center justify-between">
              <span>Direct Payroll Staff</span>
              <span className="font-semibold text-foreground">{totalPresent ? `${Math.round((counts.staff / totalPresent) * 100)}%` : "0%"}</span>
            </p>
          </div>

          <div
            className="bg-card border border-border border-l-4 border-l-amber-500 hover:border-amber-500/80 hover:shadow-md transition-all rounded-lg p-3 cursor-pointer group shadow-2xs flex flex-col justify-between"
            onClick={() => setActiveView("rathinam")}
          >
            <div className="flex justify-between items-start">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground group-hover:text-amber-500 transition-colors">Blue Collar Employees</p>
                <h3 className="text-2xl font-black text-amber-500 mt-0.5 tracking-tight tabular-nums leading-tight">{counts.rathinam}</h3>
              </div>
              <div className="p-1.5 rounded-lg bg-amber-500/10 text-amber-500 group-hover:scale-110 transition-transform">
                <Users className="w-4 h-4" />
              </div>
            </div>
            <p className="text-[11px] text-muted-foreground mt-2 flex items-center justify-between">
              <span>Plant &amp; Site Crew</span>
              <span className="font-semibold text-foreground">{totalPresent ? `${Math.round((counts.rathinam / totalPresent) * 100)}%` : "0%"}</span>
            </p>
          </div>

          <div
            className="bg-card border border-border border-l-4 border-l-emerald-500 hover:border-emerald-500/80 hover:shadow-md transition-all rounded-lg p-3 cursor-pointer group shadow-2xs flex flex-col justify-between"
            onClick={() => setActiveView("subcon_list")}
          >
            <div className="flex justify-between items-start">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground group-hover:text-emerald-500 transition-colors">Sub-Contractors</p>
                <h3 className="text-2xl font-black text-emerald-500 mt-0.5 tracking-tight tabular-nums leading-tight">{counts.subcon}</h3>
              </div>
              <div className="p-1.5 rounded-lg bg-emerald-500/10 text-emerald-500 group-hover:scale-110 transition-transform">
                <Users className="w-4 h-4" />
              </div>
            </div>
            <p className="text-[11px] text-muted-foreground mt-2 flex items-center justify-between">
              <span>Vendor Sub-Agencies</span>
              <span className="font-semibold text-foreground">{totalPresent ? `${Math.round((counts.subcon / totalPresent) * 100)}%` : "0%"}</span>
            </p>
          </div>
        </div>

        <div className="space-y-2 pt-1">
          <div className="flex items-center justify-between">
            <h3 className="text-xs sm:text-sm font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-primary inline-block"></span>
              Distribution by Area / Terminal
            </h3>
            <span className="text-xs text-muted-foreground font-medium">{areaCounts.length} Work Locations</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-2 xl:grid-cols-3 gap-2.5">
            {areaCounts.map((area: any) => (
              <div
                key={area.area_code || area.id || area.name}
                className="bg-card border border-border hover:border-primary/60 hover:shadow-md transition-all rounded-lg p-3 flex flex-col justify-between cursor-pointer group shadow-2xs"
                onClick={() => {
                  setSelectedArea({ name: area.name });
                  const isSpecial = area.name.toLowerCase() === "others" || area.name.toLowerCase() === "mismatch";
                  setAreaStatusFilter("all");
                  setActiveView(isSpecial ? "area_status_detail" : "area_detail");
                }}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <div className="w-6 h-6 rounded-md bg-primary/10 text-primary flex items-center justify-center shrink-0">
                        <MapPin className="w-3.5 h-3.5" />
                      </div>
                      <h4 className="text-sm font-bold text-foreground tracking-tight truncate group-hover:text-primary transition-colors" title={area.name}>
                        {area.name}
                      </h4>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="font-mono text-[10px] font-bold bg-muted px-1.5 py-0.5 rounded text-muted-foreground">
                        {area.areaCode || "—"}
                      </span>
                      {area.present > 0 && (
                        <span className="flex items-center gap-1 text-[10px] font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 px-1.5 py-0.5 rounded-full">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                          Live
                        </span>
                      )}
                      <div className="w-6 h-6 rounded-md bg-primary/10 text-primary flex items-center justify-center shrink-0">
                        <ArrowUpRight className="w-3.5 h-3.5 group-hover:scale-110 transition-transform" />
                      </div>
                    </div>
                  </div>

                  {/* Main Present Metric & Occupancy */}
                  <div className="bg-muted/40 px-2.5 py-1.5 rounded-md border border-border/60 my-1.5 flex items-baseline justify-between">
                    <div>
                      <span className="text-xl sm:text-2xl font-black font-mono text-emerald-600 dark:text-emerald-400">
                        {area.present}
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

                  {/* 7 Status Badges */}
                  <div className="grid grid-cols-12 sm:grid-cols-7 gap-1 py-1 mt-auto text-center text-xs border-t border-border/60">
                    <button
                      type="button"
                      className="col-span-4 sm:col-span-1 bg-primary/5 hover:bg-primary/20 p-0.5 sm:p-1 rounded border border-primary/20 transition-all text-center group/btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedArea({ name: area.name });
                        setAreaStatusFilter("all");
                        setActiveView("area_status_detail");
                      }}
                    >
                      <p className="text-[8.5px] sm:text-[9px] text-primary font-bold uppercase tracking-wider truncate">Total</p>
                      <p className="font-mono font-black text-primary text-xs sm:text-sm mt-0.5">{area.totalAssigned}</p>
                    </button>

                    <button
                      type="button"
                      className="col-span-4 sm:col-span-1 bg-emerald-500/10 hover:bg-emerald-500/20 p-0.5 sm:p-1 rounded border border-emerald-500/20 transition-all text-center group/btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedArea({ name: area.name });
                        setAreaStatusFilter("present");
                        setActiveView("area_status_detail");
                      }}
                    >
                      <p className="text-[8.5px] sm:text-[9px] text-emerald-600 dark:text-emerald-400 font-bold uppercase tracking-wider truncate">Present</p>
                      <p className="font-mono font-bold text-emerald-600 dark:text-emerald-400 text-xs sm:text-sm mt-0.5">{area.present}</p>
                    </button>

                    <button
                      type="button"
                      className="col-span-4 sm:col-span-1 bg-sky-500/10 hover:bg-sky-500/20 p-0.5 sm:p-1 rounded border border-sky-500/20 transition-all text-center group/btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedArea({ name: area.name });
                        setAreaStatusFilter("checkout");
                        setActiveView("area_status_detail");
                      }}
                    >
                      <p className="text-[8.5px] sm:text-[9px] text-sky-600 dark:text-sky-400 font-bold uppercase tracking-wider truncate">Out</p>
                      <p className="font-mono font-bold text-sky-600 dark:text-sky-400 text-xs sm:text-sm mt-0.5">{area.checkedOut}</p>
                    </button>

                    <button
                      type="button"
                      className="col-span-3 sm:col-span-1 bg-purple-500/10 hover:bg-purple-500/20 p-0.5 sm:p-1 rounded border border-purple-500/20 transition-all text-center group/btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedArea({ name: area.name });
                        setAreaStatusFilter("leave");
                        setActiveView("area_status_detail");
                      }}
                    >
                      <p className="text-[8.5px] sm:text-[9px] text-purple-600 dark:text-purple-400 font-bold uppercase tracking-wider truncate">Leave</p>
                      <p className="font-mono font-bold text-purple-600 dark:text-purple-400 text-xs sm:text-sm mt-0.5">{area.onLeave || 0}</p>
                    </button>

                    <button
                      type="button"
                      className="col-span-3 sm:col-span-1 bg-amber-500/10 hover:bg-amber-500/20 p-0.5 sm:p-1 rounded border border-amber-500/20 transition-all text-center group/btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedArea({ name: area.name });
                        setAreaStatusFilter("od");
                        setActiveView("area_status_detail");
                      }}
                    >
                      <p className="text-[8.5px] sm:text-[9px] text-amber-600 dark:text-amber-400 font-bold uppercase tracking-wider truncate">OD</p>
                      <p className="font-mono font-bold text-amber-600 dark:text-amber-400 text-xs sm:text-sm mt-0.5">{area.onOD || 0}</p>
                    </button>

                    <button
                      type="button"
                      className="col-span-3 sm:col-span-1 bg-rose-500/10 hover:bg-rose-500/20 p-0.5 sm:p-1 rounded border border-rose-500/20 transition-all text-center group/btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedArea({ name: area.name });
                        setAreaStatusFilter("absent");
                        setActiveView("area_status_detail");
                      }}
                    >
                      <p className="text-[8.5px] sm:text-[9px] text-rose-600 dark:text-rose-400 font-bold uppercase tracking-wider truncate">Absent</p>
                      <p className="font-mono font-bold text-rose-600 dark:text-rose-400 text-xs sm:text-sm mt-0.5">{area.absent}</p>
                    </button>

                    <button
                      type="button"
                      className="col-span-3 sm:col-span-1 bg-slate-500/10 dark:bg-slate-800/50 hover:bg-slate-500/20 p-0.5 sm:p-1 rounded border border-slate-500/20 transition-all text-center group/btn"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedArea({ name: area.name });
                        setAreaStatusFilter("inactive");
                        setActiveView("area_status_detail");
                      }}
                    >
                      <p className="text-[8.5px] sm:text-[9px] text-slate-600 dark:text-slate-400 font-bold uppercase tracking-wider truncate">Inactive</p>
                      <p className="font-mono font-bold text-slate-600 dark:text-slate-400 text-xs sm:text-sm mt-0.5">{area.inactive || 0}</p>
                    </button>
                  </div>
                </div>
              </div>
            ))}
            {areaCounts.length === 0 && (
              <div className="col-span-full text-center py-10 text-muted-foreground bg-card border border-border rounded-xl">
                No Area data available.
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (activeView === "area_detail" && selectedArea) {
    const areaTotal = (areaCategoryCounts.staff.present + areaCategoryCounts.staff.checkedOut) +
      (areaCategoryCounts.rathinam.present + areaCategoryCounts.rathinam.checkedOut) +
      (areaCategoryCounts.subcon.present + areaCategoryCounts.subcon.checkedOut);

    return (
      <div className="space-y-6 animate-in slide-in-from-right-4">
        <div className="flex items-center justify-between gap-4 flex-wrap pb-2 border-b border-border">
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="icon" className="h-8 w-8 rounded-lg" onClick={() => { setActiveView("overview"); setSelectedArea(null); }}>
              <ArrowLeft className="w-4 h-4" />
            </Button>
            <div>
              <h2 className="text-xl font-bold tracking-tight">{selectedArea.name}</h2>
              <p className="text-xs text-muted-foreground">Area Attendance Distribution by Category</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="text-xs font-semibold text-muted-foreground whitespace-nowrap">Period:</span>
            <DateRangePicker
              date={dateRange}
              setDate={setDateRange}
              className="w-[235px] [&>button]:h-8 [&>button]:text-xs [&>button]:shadow-2xs"
            />
          </div>
        </div>

        {/* 3 Category Cards for that Area: Staff, Blue Collar Employees, Sub-Contractors */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {/* Staff Card */}
          <div
            className="bg-card border border-border border-l-4 border-l-blue-500 hover:border-blue-500/80 hover:shadow-md transition-all rounded-xl p-5 cursor-pointer shadow-sm group flex flex-col justify-between h-full min-h-[235px]"
            onClick={() => { setAreaStatusFilter("all"); setActiveView("area_staff"); }}
          >
            <div>
              <div className="flex justify-between items-start">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground group-hover:text-blue-500 transition-colors">Staff Members</p>
                  <h3 className="text-4xl font-extrabold text-blue-500 mt-1.5 tracking-tight tabular-nums">
                    {areaCategoryCounts.staff.present}
                  </h3>
                </div>
                <div className="p-2.5 rounded-lg bg-blue-500/10 text-blue-500 group-hover:scale-110 transition-transform">
                  <Users className="w-5 h-5" />
                </div>
              </div>
              <p className="text-xs text-muted-foreground mt-2 min-h-[32px]">Direct Payroll Staff in {selectedArea.name}</p>
            </div>

            {/* 7 Status Mini Counters for Staff */}
            <div className="grid grid-cols-12 sm:grid-cols-7 gap-1 pt-3 mt-auto text-center text-xs border-t border-border/60">
              <button
                type="button"
                className="col-span-4 sm:col-span-1 bg-primary/5 hover:bg-primary/20 p-1 sm:p-1.5 rounded border border-primary/20 transition-all text-center flex flex-col justify-center items-center"
                onClick={(e) => {
                  e.stopPropagation();
                  setAreaStatusFilter("all");
                  setActiveView("area_staff");
                }}
              >
                <p className="text-[8.5px] sm:text-[9px] text-primary font-bold uppercase tracking-wider truncate">Total</p>
                <p className="font-mono font-extrabold text-primary text-xs sm:text-sm mt-0.5">{areaCategoryCounts.staff.total}</p>
              </button>

              <button
                type="button"
                className="col-span-4 sm:col-span-1 bg-emerald-500/10 hover:bg-emerald-500/25 p-1 sm:p-1.5 rounded border border-emerald-500/30 transition-all text-center flex flex-col justify-center items-center"
                onClick={(e) => {
                  e.stopPropagation();
                  setAreaStatusFilter("present");
                  setActiveView("area_staff");
                }}
              >
                <p className="text-[8.5px] sm:text-[9px] text-emerald-600 dark:text-emerald-400 font-bold uppercase tracking-wider truncate">Present</p>
                <p className="font-mono font-extrabold text-emerald-600 dark:text-emerald-400 text-xs sm:text-sm mt-0.5">{areaCategoryCounts.staff.present}</p>
              </button>

              <button
                type="button"
                className="col-span-4 sm:col-span-1 bg-sky-500/10 hover:bg-sky-500/25 p-1 sm:p-1.5 rounded border border-sky-500/30 transition-all text-center flex flex-col justify-center items-center"
                onClick={(e) => {
                  e.stopPropagation();
                  setAreaStatusFilter("checkout");
                  setActiveView("area_staff");
                }}
              >
                <p className="text-[8.5px] sm:text-[9px] text-sky-600 dark:text-sky-400 font-bold uppercase tracking-wider truncate">Out</p>
                <p className="font-mono font-extrabold text-sky-600 dark:text-sky-400 text-xs sm:text-sm mt-0.5">{areaCategoryCounts.staff.checkedOut}</p>
              </button>

              <button
                type="button"
                className="col-span-3 sm:col-span-1 bg-purple-500/10 hover:bg-purple-500/25 p-1 sm:p-1.5 rounded border border-purple-500/30 transition-all text-center flex flex-col justify-center items-center"
                onClick={(e) => {
                  e.stopPropagation();
                  setAreaStatusFilter("leave");
                  setActiveView("area_staff");
                }}
              >
                <p className="text-[8.5px] sm:text-[9px] text-purple-600 dark:text-purple-400 font-bold uppercase tracking-wider truncate">Leave</p>
                <p className="font-mono font-extrabold text-purple-600 dark:text-purple-400 text-xs sm:text-sm mt-0.5">{areaCategoryCounts.staff.onLeave}</p>
              </button>

              <button
                type="button"
                className="col-span-3 sm:col-span-1 bg-amber-500/10 hover:bg-amber-500/25 p-1 sm:p-1.5 rounded border border-amber-500/30 transition-all text-center flex flex-col justify-center items-center"
                onClick={(e) => {
                  e.stopPropagation();
                  setAreaStatusFilter("od");
                  setActiveView("area_staff");
                }}
              >
                <p className="text-[8.5px] sm:text-[9px] text-amber-600 dark:text-amber-400 font-bold uppercase tracking-wider truncate">OD</p>
                <p className="font-mono font-extrabold text-amber-600 dark:text-amber-400 text-xs sm:text-sm mt-0.5">{areaCategoryCounts.staff.onOD}</p>
              </button>

              <button
                type="button"
                className="col-span-3 sm:col-span-1 bg-rose-500/10 hover:bg-rose-500/25 p-1 sm:p-1.5 rounded border border-rose-500/30 transition-all text-center flex flex-col justify-center items-center"
                onClick={(e) => {
                  e.stopPropagation();
                  setAreaStatusFilter("absent");
                  setActiveView("area_staff");
                }}
              >
                <p className="text-[8.5px] sm:text-[9px] text-rose-600 dark:text-rose-400 font-bold uppercase tracking-wider truncate">Absent</p>
                <p className="font-mono font-extrabold text-rose-600 dark:text-rose-400 text-xs sm:text-sm mt-0.5">{areaCategoryCounts.staff.absent}</p>
              </button>

              <button
                type="button"
                className="col-span-3 sm:col-span-1 bg-slate-500/10 hover:bg-slate-500/25 p-1 sm:p-1.5 rounded border border-slate-500/30 transition-all text-center flex flex-col justify-center items-center"
                onClick={(e) => {
                  e.stopPropagation();
                  setAreaStatusFilter("inactive");
                  setActiveView("area_staff");
                }}
              >
                <p className="text-[8.5px] sm:text-[9px] text-slate-600 dark:text-slate-400 font-bold uppercase tracking-wider truncate">Inactive</p>
                <p className="font-mono font-extrabold text-slate-600 dark:text-slate-400 text-xs sm:text-sm mt-0.5">{areaCategoryCounts.staff.inactive}</p>
              </button>
            </div>
          </div>

          {/* Blue Collar Card */}
          <div
            className="bg-card border border-border border-l-4 border-l-amber-500 hover:border-amber-500/80 hover:shadow-md transition-all rounded-xl p-5 cursor-pointer shadow-sm group flex flex-col justify-between h-full min-h-[235px]"
            onClick={() => { setAreaStatusFilter("all"); setActiveView("area_rathinam"); }}
          >
            <div>
              <div className="flex justify-between items-start">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground group-hover:text-amber-500 transition-colors">Blue Collar Employees</p>
                  <h3 className="text-4xl font-extrabold text-amber-500 mt-1.5 tracking-tight tabular-nums">
                    {areaCategoryCounts.rathinam.present}
                  </h3>
                </div>
                <div className="p-2.5 rounded-lg bg-amber-500/10 text-amber-500 group-hover:scale-110 transition-transform">
                  <Users className="w-5 h-5" />
                </div>
              </div>
              <p className="text-xs text-muted-foreground mt-2 min-h-[32px]">Plant &amp; Site Crew in {selectedArea.name}</p>
            </div>

            {/* 7 Status Mini Counters for Blue Collar */}
            <div className="grid grid-cols-12 sm:grid-cols-7 gap-1 pt-3 mt-auto text-center text-xs border-t border-border/60">
              <button
                type="button"
                className="col-span-4 sm:col-span-1 bg-primary/5 hover:bg-primary/20 p-1 sm:p-1.5 rounded border border-primary/20 transition-all text-center flex flex-col justify-center items-center"
                onClick={(e) => {
                  e.stopPropagation();
                  setAreaStatusFilter("all");
                  setActiveView("area_rathinam");
                }}
              >
                <p className="text-[8.5px] sm:text-[9px] text-primary font-bold uppercase tracking-wider truncate">Total</p>
                <p className="font-mono font-extrabold text-primary text-xs sm:text-sm mt-0.5">{areaCategoryCounts.rathinam.total}</p>
              </button>

              <button
                type="button"
                className="col-span-4 sm:col-span-1 bg-emerald-500/10 hover:bg-emerald-500/25 p-1 sm:p-1.5 rounded border border-emerald-500/30 transition-all text-center flex flex-col justify-center items-center"
                onClick={(e) => {
                  e.stopPropagation();
                  setAreaStatusFilter("present");
                  setActiveView("area_rathinam");
                }}
              >
                <p className="text-[8.5px] sm:text-[9px] text-emerald-600 dark:text-emerald-400 font-bold uppercase tracking-wider truncate">Present</p>
                <p className="font-mono font-extrabold text-emerald-600 dark:text-emerald-400 text-xs sm:text-sm mt-0.5">{areaCategoryCounts.rathinam.present}</p>
              </button>

              <button
                type="button"
                className="col-span-4 sm:col-span-1 bg-sky-500/10 hover:bg-sky-500/25 p-1 sm:p-1.5 rounded border border-sky-500/30 transition-all text-center flex flex-col justify-center items-center"
                onClick={(e) => {
                  e.stopPropagation();
                  setAreaStatusFilter("checkout");
                  setActiveView("area_rathinam");
                }}
              >
                <p className="text-[8.5px] sm:text-[9px] text-sky-600 dark:text-sky-400 font-bold uppercase tracking-wider truncate">Out</p>
                <p className="font-mono font-extrabold text-sky-600 dark:text-sky-400 text-xs sm:text-sm mt-0.5">{areaCategoryCounts.rathinam.checkedOut}</p>
              </button>

              <button
                type="button"
                className="col-span-3 sm:col-span-1 bg-purple-500/10 hover:bg-purple-500/25 p-1 sm:p-1.5 rounded border border-purple-500/30 transition-all text-center flex flex-col justify-center items-center"
                onClick={(e) => {
                  e.stopPropagation();
                  setAreaStatusFilter("leave");
                  setActiveView("area_rathinam");
                }}
              >
                <p className="text-[8.5px] sm:text-[9px] text-purple-600 dark:text-purple-400 font-bold uppercase tracking-wider truncate">Leave</p>
                <p className="font-mono font-extrabold text-purple-600 dark:text-purple-400 text-xs sm:text-sm mt-0.5">{areaCategoryCounts.rathinam.onLeave}</p>
              </button>

              <button
                type="button"
                className="col-span-3 sm:col-span-1 bg-amber-500/10 hover:bg-amber-500/25 p-1 sm:p-1.5 rounded border border-amber-500/30 transition-all text-center flex flex-col justify-center items-center"
                onClick={(e) => {
                  e.stopPropagation();
                  setAreaStatusFilter("od");
                  setActiveView("area_rathinam");
                }}
              >
                <p className="text-[8.5px] sm:text-[9px] text-amber-600 dark:text-amber-400 font-bold uppercase tracking-wider truncate">OD</p>
                <p className="font-mono font-extrabold text-amber-600 dark:text-amber-400 text-xs sm:text-sm mt-0.5">{areaCategoryCounts.rathinam.onOD}</p>
              </button>

              <button
                type="button"
                className="col-span-3 sm:col-span-1 bg-rose-500/10 hover:bg-rose-500/25 p-1 sm:p-1.5 rounded border border-rose-500/30 transition-all text-center flex flex-col justify-center items-center"
                onClick={(e) => {
                  e.stopPropagation();
                  setAreaStatusFilter("absent");
                  setActiveView("area_rathinam");
                }}
              >
                <p className="text-[8.5px] sm:text-[9px] text-rose-600 dark:text-rose-400 font-bold uppercase tracking-wider truncate">Absent</p>
                <p className="font-mono font-extrabold text-rose-600 dark:text-rose-400 text-xs sm:text-sm mt-0.5">{areaCategoryCounts.rathinam.absent}</p>
              </button>

              <button
                type="button"
                className="col-span-3 sm:col-span-1 bg-slate-500/10 hover:bg-slate-500/25 p-1 sm:p-1.5 rounded border border-slate-500/30 transition-all text-center flex flex-col justify-center items-center"
                onClick={(e) => {
                  e.stopPropagation();
                  setAreaStatusFilter("inactive");
                  setActiveView("area_rathinam");
                }}
              >
                <p className="text-[8.5px] sm:text-[9px] text-slate-600 dark:text-slate-400 font-bold uppercase tracking-wider truncate">Inactive</p>
                <p className="font-mono font-extrabold text-slate-600 dark:text-slate-400 text-xs sm:text-sm mt-0.5">{areaCategoryCounts.rathinam.inactive}</p>
              </button>
            </div>
          </div>

          {/* Sub-Contractors Card */}
          <div
            className="bg-card border border-border border-l-4 border-l-emerald-500 hover:border-emerald-500/80 hover:shadow-md transition-all rounded-xl p-5 cursor-pointer shadow-sm group flex flex-col justify-between h-full min-h-[235px]"
            onClick={() => {
              setAreaStatusFilter(selectedArea.name === "Mismatch" ? "all" : "present");
              setActiveView(selectedArea.name === "Mismatch" ? "area_status_detail" : "area_subcon_list");
            }}
          >
            <div>
              <div className="flex justify-between items-start">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground group-hover:text-emerald-500 transition-colors">Sub-Contractors</p>
                  <h3 className="text-4xl font-extrabold text-emerald-500 mt-1.5 tracking-tight tabular-nums">
                    {areaCategoryCounts.subcon.present}
                  </h3>
                </div>
                <div className="p-2.5 rounded-lg bg-emerald-500/10 text-emerald-500 group-hover:scale-110 transition-transform">
                  <Users className="w-5 h-5" />
                </div>
              </div>
              <p className="text-xs text-muted-foreground mt-2 min-h-[32px]">Vendor Sub-Agencies in {selectedArea.name}</p>
            </div>

            {/* 7 Status Mini Counters for Sub-Contractors */}
            <div className="grid grid-cols-12 sm:grid-cols-7 gap-1 pt-3 mt-auto text-center text-xs border-t border-border/60">
              <button
                type="button"
                className="col-span-4 sm:col-span-1 bg-primary/5 hover:bg-primary/20 p-1 sm:p-1.5 rounded border border-primary/20 transition-all text-center flex flex-col justify-center items-center"
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedDept(null);
                  setAreaStatusFilter("all");
                  setActiveView(selectedArea.name === "Mismatch" ? "area_status_detail" : "area_subcon_detail");
                }}
              >
                <p className="text-[8.5px] sm:text-[9px] text-primary font-bold uppercase tracking-wider truncate">Total</p>
                <p className="font-mono font-extrabold text-primary text-xs sm:text-sm mt-0.5">{areaCategoryCounts.subcon.total}</p>
              </button>

              <button
                type="button"
                className="col-span-4 sm:col-span-1 bg-emerald-500/10 hover:bg-emerald-500/25 p-1 sm:p-1.5 rounded border border-emerald-500/30 transition-all text-center flex flex-col justify-center items-center"
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedDept(null);
                  setAreaStatusFilter("present");
                  setActiveView(selectedArea.name === "Mismatch" ? "area_status_detail" : "area_subcon_detail");
                }}
              >
                <p className="text-[8.5px] sm:text-[9px] text-emerald-600 dark:text-emerald-400 font-bold uppercase tracking-wider truncate">Present</p>
                <p className="font-mono font-extrabold text-emerald-600 dark:text-emerald-400 text-xs sm:text-sm mt-0.5">{areaCategoryCounts.subcon.present}</p>
              </button>

              <button
                type="button"
                className="col-span-4 sm:col-span-1 bg-sky-500/10 hover:bg-sky-500/25 p-1 sm:p-1.5 rounded border border-sky-500/30 transition-all text-center flex flex-col justify-center items-center"
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedDept(null);
                  setAreaStatusFilter("checkout");
                  setActiveView(selectedArea.name === "Mismatch" ? "area_status_detail" : "area_subcon_detail");
                }}
              >
                <p className="text-[8.5px] sm:text-[9px] text-sky-600 dark:text-sky-400 font-bold uppercase tracking-wider truncate">Out</p>
                <p className="font-mono font-extrabold text-sky-600 dark:text-sky-400 text-xs sm:text-sm mt-0.5">{areaCategoryCounts.subcon.checkedOut}</p>
              </button>

              <button
                type="button"
                className="col-span-3 sm:col-span-1 bg-purple-500/10 hover:bg-purple-500/25 p-1 sm:p-1.5 rounded border border-purple-500/30 transition-all text-center flex flex-col justify-center items-center"
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedDept(null);
                  setAreaStatusFilter("leave");
                  setActiveView(selectedArea.name === "Mismatch" ? "area_status_detail" : "area_subcon_detail");
                }}
              >
                <p className="text-[8.5px] sm:text-[9px] text-purple-600 dark:text-purple-400 font-bold uppercase tracking-wider truncate">Leave</p>
                <p className="font-mono font-extrabold text-purple-600 dark:text-purple-400 text-xs sm:text-sm mt-0.5">{areaCategoryCounts.subcon.onLeave}</p>
              </button>

              <button
                type="button"
                className="col-span-3 sm:col-span-1 bg-amber-500/10 hover:bg-amber-500/25 p-1 sm:p-1.5 rounded border border-amber-500/30 transition-all text-center flex flex-col justify-center items-center"
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedDept(null);
                  setAreaStatusFilter("od");
                  setActiveView(selectedArea.name === "Mismatch" ? "area_status_detail" : "area_subcon_detail");
                }}
              >
                <p className="text-[8.5px] sm:text-[9px] text-amber-600 dark:text-amber-400 font-bold uppercase tracking-wider truncate">OD</p>
                <p className="font-mono font-extrabold text-amber-600 dark:text-amber-400 text-xs sm:text-sm mt-0.5">{areaCategoryCounts.subcon.onOD}</p>
              </button>

              <button
                type="button"
                className="col-span-3 sm:col-span-1 bg-rose-500/10 hover:bg-rose-500/25 p-1 sm:p-1.5 rounded border border-rose-500/30 transition-all text-center flex flex-col justify-center items-center"
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedDept(null);
                  setAreaStatusFilter("absent");
                  setActiveView(selectedArea.name === "Mismatch" ? "area_status_detail" : "area_subcon_detail");
                }}
              >
                <p className="text-[8.5px] sm:text-[9px] text-rose-600 dark:text-rose-400 font-bold uppercase tracking-wider truncate">Absent</p>
                <p className="font-mono font-extrabold text-rose-600 dark:text-rose-400 text-xs sm:text-sm mt-0.5">{areaCategoryCounts.subcon.absent}</p>
              </button>

              <button
                type="button"
                className="col-span-3 sm:col-span-1 bg-slate-500/10 hover:bg-slate-500/25 p-1 sm:p-1.5 rounded border border-slate-500/30 transition-all text-center flex flex-col justify-center items-center"
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedDept(null);
                  setAreaStatusFilter("inactive");
                  setActiveView(selectedArea.name === "Mismatch" ? "area_status_detail" : "area_subcon_detail");
                }}
              >
                <p className="text-[8.5px] sm:text-[9px] text-slate-600 dark:text-slate-400 font-bold uppercase tracking-wider truncate">Inactive</p>
                <p className="font-mono font-extrabold text-slate-600 dark:text-slate-400 text-xs sm:text-sm mt-0.5">{areaCategoryCounts.subcon.inactive}</p>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (activeView === "area_status_detail" && selectedArea) {
    const currentAreaStats = areaCounts.find((a: any) => a.name.toLowerCase() === selectedArea.name.toLowerCase()) || {
      totalAssigned: areaCategoryCounts.staff.total + areaCategoryCounts.rathinam.total + areaCategoryCounts.subcon.total,
      present: areaCategoryCounts.staff.present + areaCategoryCounts.rathinam.present + areaCategoryCounts.subcon.present,
      checkedOut: areaCategoryCounts.staff.checkedOut + areaCategoryCounts.rathinam.checkedOut + areaCategoryCounts.subcon.checkedOut,
      onLeave: areaCategoryCounts.staff.onLeave + areaCategoryCounts.rathinam.onLeave + areaCategoryCounts.subcon.onLeave,
      onOD: areaCategoryCounts.staff.onOD + areaCategoryCounts.rathinam.onOD + areaCategoryCounts.subcon.onOD,
      absent: areaCategoryCounts.staff.absent + areaCategoryCounts.rathinam.absent + areaCategoryCounts.subcon.absent,
      inactive: areaCategoryCounts.staff.inactive + areaCategoryCounts.rathinam.inactive + areaCategoryCounts.subcon.inactive,
    };

    const statusLabel = areaStatusFilter === "present"
      ? "Present (Checked In)"
      : areaStatusFilter === "checkout"
      ? "Checked Out"
      : areaStatusFilter === "leave"
      ? "On Leave"
      : areaStatusFilter === "od"
      ? "On OD"
      : areaStatusFilter === "absent"
      ? "Absent"
      : areaStatusFilter === "inactive"
      ? "Inactive"
      : "All Attendance";

    const isSpecial = selectedArea?.name?.toLowerCase() === "others" || selectedArea?.name?.toLowerCase() === "mismatch";

    return (
      <div className="space-y-6 animate-in slide-in-from-right-4 h-full flex flex-col">
        <div className="flex items-center justify-between gap-4 flex-wrap pb-2 border-b border-border">
          <div className="flex items-center gap-3">
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 rounded-lg"
              onClick={() => {
                if (isSpecial) {
                  setActiveView("overview");
                  setSelectedArea(null);
                } else {
                  setActiveView("area_detail");
                }
              }}
            >
              <ArrowLeft className="w-4 h-4" />
            </Button>
            <div>
              <h2 className="text-xl font-bold tracking-tight">{selectedArea.name} — {statusLabel}</h2>
              <p className="text-xs text-muted-foreground">Area Attendance Logs ({displayData.length} records)</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="text-xs font-semibold text-muted-foreground whitespace-nowrap">Period:</span>
            <DateRangePicker
              date={dateRange}
              setDate={setDateRange}
              className="w-[235px] [&>button]:h-8 [&>button]:text-xs [&>button]:shadow-2xs"
            />
          </div>
        </div>

        {/* Filter Cards: All, Present, Checkout, Leave, OD, Absent, Inactive */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3 shrink-0">
          <div
            className={`bg-card border ${areaStatusFilter === "all" ? "border-primary ring-2 ring-primary/20" : "border-border"} hover:border-primary/80 transition-all rounded-xl p-3.5 cursor-pointer shadow-sm group`}
            onClick={() => setAreaStatusFilter("all")}
          >
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">All Logs</p>
            <h3 className="text-2xl font-extrabold text-foreground mt-1 tracking-tight tabular-nums">{currentAreaStats.totalAssigned || (currentAreaStats.present + currentAreaStats.checkedOut)}</h3>
            <p className="text-[10px] text-muted-foreground mt-0.5">Total Members</p>
          </div>

          <div
            className={`bg-card border ${areaStatusFilter === "present" ? "border-emerald-500 ring-2 ring-emerald-500/20" : "border-border"} border-l-4 border-l-emerald-500 hover:border-emerald-500/80 transition-all rounded-xl p-3.5 cursor-pointer shadow-sm group`}
            onClick={() => setAreaStatusFilter("present")}
          >
            <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">Present</p>
            <h3 className="text-2xl font-extrabold text-emerald-600 dark:text-emerald-400 mt-1 tracking-tight tabular-nums">{currentAreaStats.present}</h3>
            <p className="text-[10px] text-muted-foreground mt-0.5">Checked In</p>
          </div>

          <div
            className={`bg-card border ${areaStatusFilter === "checkout" ? "border-sky-500 ring-2 ring-sky-500/20" : "border-border"} border-l-4 border-l-sky-500 hover:border-sky-500/80 transition-all rounded-xl p-3.5 cursor-pointer shadow-sm group`}
            onClick={() => setAreaStatusFilter("checkout")}
          >
            <p className="text-[10px] font-bold uppercase tracking-wider text-sky-600 dark:text-sky-400">Checked Out</p>
            <h3 className="text-2xl font-extrabold text-sky-600 dark:text-sky-400 mt-1 tracking-tight tabular-nums">{currentAreaStats.checkedOut}</h3>
            <p className="text-[10px] text-muted-foreground mt-0.5">Exit Recorded</p>
          </div>

          <div
            className={`bg-card border ${areaStatusFilter === "leave" ? "border-purple-500 ring-2 ring-purple-500/20" : "border-border"} border-l-4 border-l-purple-500 hover:border-purple-500/80 transition-all rounded-xl p-3.5 cursor-pointer shadow-sm group`}
            onClick={() => setAreaStatusFilter("leave")}
          >
            <p className="text-[10px] font-bold uppercase tracking-wider text-purple-600 dark:text-purple-400">On Leave</p>
            <h3 className="text-2xl font-extrabold text-purple-600 dark:text-purple-400 mt-1 tracking-tight tabular-nums">{currentAreaStats.onLeave || 0}</h3>
            <p className="text-[10px] text-muted-foreground mt-0.5">Approved Leave</p>
          </div>

          <div
            className={`bg-card border ${areaStatusFilter === "od" ? "border-amber-500 ring-2 ring-amber-500/20" : "border-border"} border-l-4 border-l-amber-500 hover:border-amber-500/80 transition-all rounded-xl p-3.5 cursor-pointer shadow-sm group`}
            onClick={() => setAreaStatusFilter("od")}
          >
            <p className="text-[10px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">On OD</p>
            <h3 className="text-2xl font-extrabold text-amber-600 dark:text-amber-400 mt-1 tracking-tight tabular-nums">{currentAreaStats.onOD || 0}</h3>
            <p className="text-[10px] text-muted-foreground mt-0.5">Official Duty</p>
          </div>

          <div
            className={`bg-card border ${areaStatusFilter === "absent" ? "border-rose-500 ring-2 ring-rose-500/20" : "border-border"} border-l-4 border-l-rose-500 hover:border-rose-500/80 transition-all rounded-xl p-3.5 cursor-pointer shadow-sm group`}
            onClick={() => setAreaStatusFilter("absent")}
          >
            <p className="text-[10px] font-bold uppercase tracking-wider text-rose-600 dark:text-rose-400">Absent</p>
            <h3 className="text-2xl font-extrabold text-rose-600 dark:text-rose-400 mt-1 tracking-tight tabular-nums">{currentAreaStats.absent}</h3>
            <p className="text-[10px] text-muted-foreground mt-0.5">No Punch</p>
          </div>

          <div
            className={`bg-card border ${areaStatusFilter === "inactive" ? "border-slate-500 ring-2 ring-slate-500/20" : "border-border"} border-l-4 border-l-slate-500 hover:border-slate-500/80 transition-all rounded-xl p-3.5 cursor-pointer shadow-sm group`}
            onClick={() => setAreaStatusFilter("inactive")}
          >
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">Inactive</p>
            <h3 className="text-2xl font-extrabold text-slate-600 dark:text-slate-400 mt-1 tracking-tight tabular-nums">{currentAreaStats.inactive || 0}</h3>
            <p className="text-[10px] text-muted-foreground mt-0.5">Relieved/Inactive</p>
          </div>
        </div>

        {/* Attendance Table */}
        <div className="flex-1 bg-card rounded-xl border border-border overflow-hidden min-h-[350px]">
          <VendorAttendanceTable
            title={`${selectedArea.name} — ${statusLabel}`}
            data={displayData}
            totalCount={displayData.length}
            isLoading={isLoading}
            error={null}
            isEmployeePage={false}
            dateRange={dateRange}
            onRowClick={(row) => setSelectedEmployeeForDetail(row)}
            onEmpCodeClick={(row) => setSelectedEmployeeForDetail(row)}
          />
        </div>

        <AttendanceDetailModal
          employee={selectedEmployeeForDetail}
          isOpen={!!selectedEmployeeForDetail}
          onClose={() => setSelectedEmployeeForDetail(null)}
          dateRange={dateRange}
        />
      </div>
    );
  }

  if (activeView === "subcon_list" || activeView === "area_subcon_list") {
    const isArea = activeView === "area_subcon_list";
    const currentCounts = isArea ? areaCategoryCounts : counts;
    const subconCount = isArea ? areaCategoryCounts.subcon.present : counts.subcon;
    const backView = isArea ? "area_detail" : "overview";
    const titlePrefix = isArea ? `${selectedArea?.name} — ` : "";

    return (
      <div className="space-y-4 animate-in slide-in-from-right-4">
        <div className="flex items-center justify-between gap-4 flex-wrap pb-2 border-b border-border">
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="icon" className="h-8 w-8 rounded-lg" onClick={() => {
              if (!isArea) setSelectedArea(null);
              setActiveView(backView);
            }}>
              <ArrowLeft className="w-4 h-4" />
            </Button>
            <div>
              <h2 className="text-xl font-bold tracking-tight">{titlePrefix}Sub-Contractor Breakdown</h2>
              <p className="text-xs text-muted-foreground">Select a subcontractor agency to view detailed roll call</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="text-xs font-semibold text-muted-foreground whitespace-nowrap">Period:</span>
            <DateRangePicker
              date={dateRange}
              setDate={setDateRange}
              className="w-[235px] [&>button]:h-8 [&>button]:text-xs [&>button]:shadow-2xs"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3.5 mt-4">
          <div
            className="bg-card border border-border border-l-4 border-l-primary hover:border-primary/80 hover:shadow-sm transition-all rounded-xl p-4 flex flex-col justify-between h-28 cursor-pointer group"
            onClick={() => {
              setSelectedDept({ code: "ALL", name: "All Sub-Contractors" });
              if (isArea) setAreaStatusFilter("present");
              setActiveView(isArea ? "area_subcon_detail" : "subcon_detail");
            }}
          >
            <h4 className="font-bold text-xs text-foreground group-hover:text-primary transition-colors">All Sub-Contractors</h4>
            <div className="flex items-baseline justify-between mt-2">
              <span className="text-[10px] text-muted-foreground">Total Present</span>
              <span className="text-2xl font-bold text-primary tabular-nums">{subconCount}</span>
            </div>
          </div>

          {currentCounts.subconDepts.map((dept: any) => (
            <div
              key={`${dept.code}_${dept.name}`}
              className="bg-card border border-border hover:border-emerald-500/60 hover:shadow-sm transition-all rounded-xl p-4 flex flex-col justify-between h-28 cursor-pointer group"
              onClick={() => {
                setSelectedDept(dept);
                if (isArea) setAreaStatusFilter("present");
                setActiveView(isArea ? "area_subcon_detail" : "subcon_detail");
              }}
            >
              <h4 className="font-semibold text-xs text-foreground group-hover:text-emerald-500 transition-colors line-clamp-2">{dept.name}</h4>
              <div className="flex items-baseline justify-between mt-2">
                <span className="text-[10px] text-muted-foreground">Present</span>
                <span className="text-2xl font-bold text-foreground group-hover:text-emerald-500 transition-colors tabular-nums">{dept.count}</span>
              </div>
            </div>
          ))}

          {currentCounts.subconDepts.length === 0 && (
            <div className="col-span-full text-center py-12 text-muted-foreground bg-card border border-border rounded-xl">
              No Sub-Contractor members are present for the selected date range.
            </div>
          )}
        </div>
      </div>
    );
  }

  const getStatusSuffix = (filter: string) => {
    if (filter === "checkout") return "Checked Out";
    if (filter === "absent") return "Absent";
    if (filter === "inactive") return "Inactive";
    if (filter === "leave") return "On Leave";
    if (filter === "od") return "On OD";
    if (filter === "all") return "Attendance";
    return "Present";
  };

  let title = "";
  if (activeView === "total_present") {
    title = "Total Workforce Present";
  } else if (activeView === "staff") {
    title = "Staff Members Present";
  } else if (activeView === "rathinam") {
    title = "Blue Collar Employees Present";
  } else if (activeView === "subcon_detail") {
    title = `${selectedDept?.name || "Sub-Contractors"} Present`;
  } else if (activeView === "area_staff") {
    title = `Staff Members ${getStatusSuffix(areaStatusFilter)}`;
  } else if (activeView === "area_rathinam") {
    title = `Blue Collar Employees ${getStatusSuffix(areaStatusFilter)}`;
  } else if (activeView === "area_subcon_detail") {
    const subconName = selectedDept?.name && selectedDept.code !== "ALL" ? selectedDept.name : "Sub-Contractors";
    title = `${subconName} ${getStatusSuffix(areaStatusFilter)}`;
  } else if (activeView === "area_status_detail") {
    const statusText = areaStatusFilter === "present"
      ? "Present (Checked In)"
      : areaStatusFilter === "checkout"
      ? "Checked Out"
      : areaStatusFilter === "leave"
      ? "On Leave"
      : areaStatusFilter === "od"
      ? "On OD"
      : areaStatusFilter === "absent"
      ? "Absent"
      : areaStatusFilter === "inactive"
      ? "Inactive"
      : "All Attendance";
    title = statusText;
  }

  if (selectedArea && selectedArea.name && activeView !== "area_status_detail") {
    title = `${selectedArea.name} — ${title}`;
  }

  const handleTableBack = () => {
    if (activeView === "subcon_detail" || activeView === "area_subcon_detail") {
      if (selectedDept && selectedDept.code !== "ALL") {
        setActiveView(selectedArea ? "area_subcon_list" : "subcon_list");
      } else {
        setActiveView(selectedArea ? "area_detail" : "overview");
      }
    } else {
      setActiveView(selectedArea ? "area_detail" : "overview");
    }
  };

  return (
    <div className="space-y-4 animate-in slide-in-from-right-4 h-full flex flex-col">
      <div className="flex items-center justify-between gap-4 flex-wrap pb-2 border-b border-border">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="icon" className="h-8 w-8 rounded-lg" onClick={handleTableBack}>
            <ArrowLeft className="w-4 h-4" />
          </Button>
          <div>
            <h2 className="text-xl font-bold tracking-tight">{title}</h2>
            <p className="text-xs text-muted-foreground">{displayData.length} records in this view</p>
          </div>
        </div>
        <div className="flex items-center gap-3 bg-card px-3.5 py-1.5 rounded-lg border border-border shadow-sm">
          <span className="text-xs font-semibold text-muted-foreground">Period:</span>
          <DateRangePicker date={dateRange} setDate={setDateRange} />
        </div>
      </div>
      <div className="flex-1 bg-card rounded-xl border border-border overflow-hidden">
        <VendorAttendanceTable
          title={title}
          data={displayData}
          totalCount={displayData.length}
          isLoading={isLoading}
          error={null}
          isEmployeePage={false}
          dateRange={dateRange}
          onRowClick={(row) => setSelectedEmployeeForDetail(row)}
          onEmpCodeClick={(row) => setSelectedEmployeeForDetail(row)}
        />
      </div>

      <AttendanceDetailModal
        employee={selectedEmployeeForDetail}
        isOpen={!!selectedEmployeeForDetail}
        onClose={() => setSelectedEmployeeForDetail(null)}
        dateRange={dateRange}
      />
    </div>
  );
}

function MISDashboard() {
  const trend = [{ m: "Jan", v: 42 }, { m: "Feb", v: 42.5 }, { m: "Mar", v: 43 }, { m: "Apr", v: 44 }, { m: "May", v: 43.5 }, { m: "Jun", v: 45.8 }];
  const pie = [{ name: "Staff", value: 45, color: "#3b82f6" }, { name: "Blue Collar", value: 30, color: "#f97316" }, { name: "Contractors", value: 25, color: "#10b981" }];

  return (
    <div className="space-y-6 animate-in fade-in">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-card border border-border border-l-4 border-l-blue-500 rounded-xl p-5 shadow-sm">
          <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Total Headcount</p>
          <p className="text-3xl font-extrabold text-blue-500 mt-2 tabular-nums">452</p>
        </div>
        <div className="bg-card border border-border border-l-4 border-l-emerald-500 rounded-xl p-5 shadow-sm">
          <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Avg Attendance %</p>
          <p className="text-3xl font-extrabold text-emerald-500 mt-2 tabular-nums">94.2%</p>
        </div>
        <div className="bg-card border border-border border-l-4 border-l-red-500 rounded-xl p-5 shadow-sm">
          <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">YTD Labor Cost</p>
          <p className="text-3xl font-extrabold text-red-500 mt-2 tabular-nums">₹ 2.6 Cr</p>
        </div>
        <div className="bg-card border border-border border-l-4 border-l-purple-500 rounded-xl p-5 shadow-sm">
          <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">New Joinees (MTD)</p>
          <p className="text-3xl font-extrabold text-purple-500 mt-2 tabular-nums">14</p>
        </div>
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        <div className="bg-card border border-border rounded-xl p-5 shadow-sm">
          <div className="flex justify-between items-center mb-4">
            <h3 className="font-bold text-sm tracking-tight">Headcount Distribution</h3>
            <Button variant="ghost" size="sm" className="h-7 text-xs gap-1"><FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> Export</Button>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={pie} cx="50%" cy="50%" innerRadius={60} outerRadius={85} paddingAngle={5} dataKey="value">
                  {pie.map((e, i) => <Cell key={i} fill={e.color} />)}
                </Pie>
                <RechartsTooltip contentStyle={{ backgroundColor: "#1f2937", borderColor: "#374151", borderRadius: "8px" }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-card border border-border rounded-xl p-5 shadow-sm">
          <div className="flex justify-between items-center mb-4">
            <h3 className="font-bold text-sm tracking-tight">Labor Cost Trend (₹ Lakhs)</h3>
            <Button variant="ghost" size="sm" className="h-7 text-xs gap-1"><FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> Export</Button>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={trend} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#333" opacity={0.2} />
                <XAxis dataKey="m" tick={{ fontSize: 12, fill: "#888" }} />
                <YAxis tick={{ fontSize: 12, fill: "#888" }} />
                <RechartsTooltip contentStyle={{ backgroundColor: "#1f2937", borderColor: "#374151", borderRadius: "8px" }} />
                <Area type="monotone" dataKey="v" stroke="#ef4444" fill="#ef4444" fillOpacity={0.2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}
