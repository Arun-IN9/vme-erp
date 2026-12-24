import React, { useState, useMemo, useEffect } from "react";
import { format, startOfDay, endOfDay, differenceInDays } from "date-fns";
import * as XLSX from "xlsx";
import { toast } from "sonner";
import {
  Search,
  CheckCircle2,
  XCircle,
  Clock,
  UserCheck,
  UserX,
  AlertTriangle,
  Download,
  Filter,
  Users,
  HardHat,
  Building2,
  ShieldCheck,
  Eye,
  RefreshCw,
  Camera,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  FileSpreadsheet,
  FileText,
} from "lucide-react";
import {
  useReactivationRequests,
  useApproveReactivation,
  useRejectReactivation,
  useMoveToPendingReactivation,
  ReactivationRequest,
} from "@/lib/reactivations";
import {
  useDatabaseEmployees,
  getCanonicalEmpCode,
  getDatabaseEmployee,
  resolveEmployeeCategory,
  isEmployeeInDbTables,
} from "@/lib/db-employees";
import { computeWorkforceInactivityMap, clearInactivityCache, parsePunchTime } from "@/lib/attendance-inactivity";
import { StatCard } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { DateRangePicker } from "@/components/ui/date-range-picker";
import { DateRange } from "react-day-picker";
import {
  ColumnFilterHeader,
  applyColumnFilters,
  emptyColumnFilterState,
  type ColumnFilterState,
} from "@/components/ui/column-filter";

function formatPunchTime(timeStr?: string | null) {
  if (!timeStr || timeStr === "—") return "—";
  try {
    const parsed = new Date(timeStr);
    if (!isNaN(parsed.getTime()) && timeStr.includes("T")) {
      return format(parsed, "yyyy-MM-dd hh:mm a");
    }
  } catch (e) {}
  return timeStr;
}

export function ReactivationsTab() {
  const { data: dbEmployeesMap, isLoading: isDbLoading } = useDatabaseEmployees();
  const { data: requests = [], isLoading, refetch } = useReactivationRequests();
  const approveMutation = useApproveReactivation();
  const rejectMutation = useRejectReactivation();
  const moveToPendingMutation = useMoveToPendingReactivation();

  const [isScanning, setIsScanning] = useState(false);

  // Real-time synchronization for hr_reactivation_requests table
  useEffect(() => {
    const channel = supabase
      .channel("hr-reactivations-live-sync")
      .on("postgres_changes", { event: "*", schema: "public", table: "hr_reactivation_requests" }, () => {
        refetch();
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [refetch]);



  const handleManualScan = async () => {
    setIsScanning(true);
    try {
      clearInactivityCache(true);
      if (dbEmployeesMap) {
        await computeWorkforceInactivityMap(dbEmployeesMap, 10, true);
      }
      await refetch();
      toast.success("Biometric attendance logs scanned! Reactivations list updated.");
    } catch (e) {
      toast.error("Failed to scan biometric records.");
    } finally {
      setIsScanning(false);
    }
  };

  const [searchTerm, setSearchTerm] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<string>("ALL");
  const [statusFilter, setStatusFilter] = useState<string>("pending"); // 'pending' | 'approved' | 'rejected' | 'ALL'
  const [dateRange, setDateRange] = useState<DateRange | undefined>(undefined);
  const [colState, setColState] = useState<ColumnFilterState>(emptyColumnFilterState);

  // Modal states
  const [approvingReq, setApprovingReq] = useState<ReactivationRequest | null>(null);
  const [rejectingReq, setRejectingReq] = useState<ReactivationRequest | null>(null);
  const [viewingReq, setViewingReq] = useState<ReactivationRequest | null>(null);
  const [approvalNotes, setApprovalNotes] = useState("");
  const [rejectionReason, setRejectionReason] = useState("");

  // Base enriched requests
  const baseEnrichedRequests = useMemo(() => {
    const deduplicatedMap = new Map<string, ReactivationRequest>();

    requests.forEach((r) => {
      const canonicalCode = getCanonicalEmpCode(r.emp_code, dbEmployeesMap);
      const dbEmp = getDatabaseEmployee(dbEmployeesMap, canonicalCode);
      const inDb = isEmployeeInDbTables(dbEmp);
      const rawCat = resolveEmployeeCategory(canonicalCode, dbEmp, r.category, r.contractor_name);
      const finalCategory: ReactivationRequest["category"] = inDb ? rawCat : "Missing";
      const resolvedName = (dbEmp?.name && dbEmp.name !== canonicalCode) ? dbEmp.name : r.emp_name;
      const resolvedContractor = (dbEmp?.contractor && dbEmp.contractor !== "—") ? dbEmp.contractor : (r.contractor_name || "—");
      const resolvedDept = (dbEmp?.department && dbEmp.department !== "—") ? dbEmp.department : (r.department || "—");
      const resolvedDesig = (dbEmp?.designation && dbEmp.designation !== "—") ? dbEmp.designation : (r.designation || "—");

      const enriched: ReactivationRequest = {
        ...r,
        emp_code: canonicalCode,
        emp_name: resolvedName,
        category: finalCategory,
        contractor_name: resolvedContractor,
        department: resolvedDept,
        designation: resolvedDesig,
      };

      // Auto-filter false positives from pending review:
      const isManual = Boolean(r.notes && r.notes.toLowerCase().includes("manually"));
      if (r.status === "pending" && !isManual) {
        // Exclude registered active staff members who are working normally
        const isStaff = dbEmp?.status === "Active" && (
          finalCategory === "Staff" || 
          dbEmp?.sourceTable === "vme_staff" || 
          dbEmp?.sourceTable === "vme_management" || 
          Boolean(dbEmp?.isStaff)
        );
        if (isStaff) return;

        // Exclude the historical Oct 14 false positive artifact for active employees
        if (r.last_punch_date === "2026-10-14" && r.days_inactive === 14 && dbEmp?.status === "Active") {
          return;
        }

        // Exclude any record where days_inactive is less than 10
        if (typeof r.days_inactive === "number" && r.days_inactive < 10) {
          return;
        }

        // Option B: Exclude stale abandoned requests older than 21 days (e.g. September punches with no recent gate activity)
        if (r.rejoined_punch_time) {
          const pDate = parsePunchTime(r.rejoined_punch_time) || new Date(r.rejoined_punch_time);
          if (pDate && !isNaN(pDate.getTime())) {
            const ageDays = differenceInDays(startOfDay(new Date()), startOfDay(pDate));
            if (ageDays > 21) {
              return;
            }
          }
        }
      }

      const existing = deduplicatedMap.get(canonicalCode);
      if (!existing || enriched.status === "approved" || new Date(enriched.updated_at || 0) > new Date(existing.updated_at || 0)) {
        deduplicatedMap.set(canonicalCode, enriched);
      }
    });

    return Array.from(deduplicatedMap.values());
  }, [requests, dbEmployeesMap]);

  // Filter accessor for ColumnFilterHeader
  const columnAccessor = (row: ReactivationRequest, key: string): string => {
    if (key === "emp_code") return row.emp_code;
    if (key === "emp_name") return row.emp_name;
    if (key === "category") return row.category;
    if (key === "contractor_name") return row.contractor_name || "—";
    if (key === "department") return row.department || "—";
    if (key === "days_inactive") return `${row.days_inactive} Days`;
    if (key === "last_punch_date") return row.last_punch_date || "No recent punch";
    if (key === "rejoined_punch_time") return formatPunchTime(row.rejoined_punch_time);
    if (key === "status") {
      return row.status === "approved" ? "Approved" : row.status === "rejected" ? "Rejected" : "Pending Review";
    }
    return String((row as any)[key] ?? "");
  };

  // Filtered requests with table-driven canonical code, category, search, date range, and column filters
  const filteredRequests = useMemo(() => {
    let list = baseEnrichedRequests.filter((r) => {
      const matchSearch =
        !searchTerm ||
        r.emp_code.toLowerCase().includes(searchTerm.toLowerCase()) ||
        r.emp_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (r.contractor_name && r.contractor_name.toLowerCase().includes(searchTerm.toLowerCase())) ||
        (r.department && r.department.toLowerCase().includes(searchTerm.toLowerCase()));

      const matchCategory =
        categoryFilter === "ALL" ||
        ((categoryFilter === "Missing" || categoryFilter === "MISSING") && r.category === "Missing") ||
        r.category === categoryFilter ||
        r.category.startsWith(categoryFilter);

      const matchStatus = statusFilter === "ALL" || r.status === statusFilter;

      // Date Range Filter
      let matchDateRange = true;
      if (dateRange?.from) {
        const fromDate = startOfDay(dateRange.from);
        const toDate = dateRange.to ? endOfDay(dateRange.to) : endOfDay(dateRange.from);

        const rejoinedDate = r.rejoined_punch_time ? new Date(r.rejoined_punch_time) : null;
        const lastWorkedDate = r.last_punch_date ? new Date(r.last_punch_date) : null;
        const createdDate = r.created_at ? new Date(r.created_at) : null;

        const isRejoinedInRange = rejoinedDate && !isNaN(rejoinedDate.getTime()) && rejoinedDate >= fromDate && rejoinedDate <= toDate;
        const isLastWorkedInRange = lastWorkedDate && !isNaN(lastWorkedDate.getTime()) && lastWorkedDate >= fromDate && lastWorkedDate <= toDate;
        const isCreatedInRange = createdDate && !isNaN(createdDate.getTime()) && createdDate >= fromDate && createdDate <= toDate;

        matchDateRange = Boolean(isRejoinedInRange || isLastWorkedInRange || isCreatedInRange);
      }

      return matchSearch && matchCategory && matchStatus && matchDateRange;
    });

    return applyColumnFilters(list, colState, columnAccessor);
  }, [baseEnrichedRequests, searchTerm, categoryFilter, statusFilter, dateRange, colState]);

  // Pagination State: 15 per page by default, with 'All' option
  const [pageSize, setPageSize] = useState<number | "all">(15);
  const [currentPage, setCurrentPage] = useState(1);

  // Reset to page 1 on search or filter updates
  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, categoryFilter, statusFilter, dateRange, colState]);

  const totalPages = pageSize === "all" ? 1 : Math.ceil(filteredRequests.length / pageSize) || 1;

  const paginatedRequests = useMemo(() => {
    if (pageSize === "all") return filteredRequests;
    const start = (currentPage - 1) * pageSize;
    return filteredRequests.slice(start, start + pageSize);
  }, [filteredRequests, currentPage, pageSize]);

  // Statistics
  const stats = useMemo(() => {
    const list = requests.map((r) => {
      const canonicalCode = getCanonicalEmpCode(r.emp_code, dbEmployeesMap);
      return { ...r, emp_code: canonicalCode };
    });
    const uniqueMap = new Map<string, ReactivationRequest>();
    list.forEach((item) => {
      if (!uniqueMap.has(item.emp_code) || item.status === "approved") {
        uniqueMap.set(item.emp_code, item);
      }
    });
    const uniqueList = Array.from(uniqueMap.values());
    const total = uniqueList.length;
    const pending = uniqueList.filter((r) => r.status === "pending").length;
    const approved = uniqueList.filter((r) => r.status === "approved").length;
    const rejected = uniqueList.filter((r) => r.status === "rejected").length;
    return { total, pending, approved, rejected };
  }, [requests, dbEmployeesMap]);

  const handleConfirmApprove = async () => {
    if (!approvingReq) return;
    try {
      await approveMutation.mutateAsync({
        id: approvingReq.id,
        empCode: approvingReq.emp_code,
        notes: approvalNotes,
      });
      setApprovingReq(null);
      setApprovalNotes("");
    } catch (e) {}
  };

  const handleConfirmReject = async () => {
    if (!rejectingReq) return;
    if (!rejectionReason.trim()) {
      toast.error("Please provide a reason for rejecting the reactivation request.");
      return;
    }
    try {
      await rejectMutation.mutateAsync({
        id: rejectingReq.id,
        empCode: rejectingReq.emp_code,
        reason: rejectionReason,
      });
      setRejectingReq(null);
      setRejectionReason("");
    } catch (e) {}
  };

  const handleExportExcel = () => {
    const headers = [
      "Employee Code",
      "Employee Name",
      "Category",
      "Subcontractor / Contractor",
      "Department",
      "Designation",
      "Days Absent",
      "Last Worked Date",
      "Rejoined Punch Time",
      "Status",
      "Approved By",
      "Approved At",
      "Rejection Reason",
      "Notes",
    ];

    const rows = filteredRequests.map((r) => [
      r.emp_code,
      r.emp_name,
      r.category,
      r.contractor_name || "—",
      r.department || "—",
      r.designation || "—",
      `${r.days_inactive} days`,
      r.last_punch_date || "—",
      r.rejoined_punch_time,
      r.status.toUpperCase(),
      r.approved_by || "—",
      r.approved_at ? format(new Date(r.approved_at), "yyyy-MM-dd hh:mm a") : "—",
      r.rejection_reason || "—",
      r.notes || "—",
    ]);

    const ws = XLSX.utils.aoa_to_sheet([headers, ...rows]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Reactivations");
    XLSX.writeFile(wb, `HR_Workforce_Reactivations_${format(new Date(), "yyyy-MM-dd")}.xlsx`);
    toast.success("Reactivations exported to Excel successfully");
  };

  return (
    <div className="flex flex-col flex-1 min-h-0 gap-2 animate-in fade-in duration-300">
      {/* Unified Card: Stat Cards, and Filters */}
      <div className="bg-card border border-border rounded-lg p-2 shadow-2xs space-y-2 shrink-0">
        {/* 4 Stat Cards (Compact Tiles) */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
          {/* Card 1: Total Requests */}
          <div className="bg-muted/40 hover:bg-muted/60 transition-colors border border-border/70 border-l-4 border-l-primary px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider truncate">Total Requests</p>
              <h3 className="text-lg font-black text-foreground leading-tight mt-0.5">{stats.total}</h3>
              <p className="text-[9px] text-muted-foreground truncate">All returning workers</p>
            </div>
            <div className="h-7 w-7 rounded-md bg-primary/10 border border-primary/20 flex items-center justify-center shrink-0">
              <Users className="h-3.5 w-3.5 text-primary" />
            </div>
          </div>

          {/* Card 2: Pending HR Review */}
          <div className="bg-muted/40 hover:bg-muted/60 transition-colors border border-border/70 border-l-4 border-l-amber-500 px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider truncate">Pending HR Review</p>
              <h3 className="text-lg font-black text-amber-600 dark:text-amber-400 leading-tight mt-0.5">{stats.pending}</h3>
              <p className="text-[9px] text-muted-foreground truncate">Awaiting approval</p>
            </div>
            <div className="h-7 w-7 rounded-md bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-900/60 flex items-center justify-center shrink-0">
              <Clock className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
            </div>
          </div>

          {/* Card 3: Approved & Active */}
          <div className="bg-muted/40 hover:bg-muted/60 transition-colors border border-border/70 border-l-4 border-l-emerald-500 px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider truncate">Approved & Active</p>
              <h3 className="text-lg font-black text-emerald-600 dark:text-emerald-400 leading-tight mt-0.5">{stats.approved}</h3>
              <p className="text-[9px] text-muted-foreground truncate">Re-enabled in system</p>
            </div>
            <div className="h-7 w-7 rounded-md bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900/60 flex items-center justify-center shrink-0">
              <UserCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            </div>
          </div>

          {/* Card 4: Rejected / Blocked */}
          <div className="bg-muted/40 hover:bg-muted/60 transition-colors border border-border/70 border-l-4 border-l-rose-500 px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider truncate">Rejected / Blocked</p>
              <h3 className="text-lg font-black text-rose-600 dark:text-rose-400 leading-tight mt-0.5">{stats.rejected}</h3>
              <p className="text-[9px] text-muted-foreground truncate">Denied site re-entry</p>
            </div>
            <div className="h-7 w-7 rounded-md bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900/60 flex items-center justify-center shrink-0">
              <UserX className="h-3.5 w-3.5 text-rose-600 dark:text-rose-400" />
            </div>
          </div>
        </div>

        {/* Integrated Filter Controls & Actions */}
        <div className="pt-2 border-t border-border/60">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
              {/* Search Input */}
              <div className="relative flex-1 min-w-[180px] max-w-sm">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <Input
                  placeholder="Search by code, name, contractor..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-8 h-8 text-xs bg-background"
                />
              </div>

              {/* Status Filter */}
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="w-36 h-8 text-xs bg-background">
                  <SelectValue placeholder="Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="pending">Pending Review</SelectItem>
                  <SelectItem value="approved">Approved</SelectItem>
                  <SelectItem value="rejected">Rejected</SelectItem>
                  <SelectItem value="ALL">All Statuses</SelectItem>
                </SelectContent>
              </Select>

              {/* DateRangePicker Filter */}
              <div className="w-full sm:w-auto">
                <DateRangePicker
                  date={dateRange}
                  setDate={setDateRange}
                  placeholder="Rejoined / Punch Date Range"
                  className="h-8 text-xs"
                />
              </div>

              {/* Reset Button */}
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setSearchTerm("");
                  setCategoryFilter("ALL");
                  setStatusFilter("ALL");
                  setDateRange(undefined);
                  setColState(emptyColumnFilterState);
                }}
                className="h-8 text-xs gap-1.5 px-2.5 text-muted-foreground hover:text-foreground"
                title="Reset all filters"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Reset
              </Button>
            </div>

            {/* Action Buttons */}
            <div className="flex items-center gap-1.5">
              <Button
                variant="outline"
                size="sm"
                onClick={handleManualScan}
                disabled={isScanning}
                className="h-8 text-xs gap-1.5 px-2.5 border-primary/30 text-primary hover:bg-primary/5"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isScanning ? "animate-spin" : ""}`} />
                {isScanning ? "Scanning..." : "Scan & Refresh"}
              </Button>

              <Button variant="outline" size="sm" onClick={handleExportExcel} className="h-8 text-xs gap-1.5 px-2.5">
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> Export Excel
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* Table of Reactivation Requests */}
      {/* Table Container with Scroll & Sticky Header */}
      <div className="flex-1 min-h-0 bg-card border border-border rounded-lg shadow-2xs overflow-hidden flex flex-col">
        <div className="flex-1 min-h-0 overflow-auto border-b border-border relative">
          <table className="w-full text-xs text-left border-separate border-spacing-0 bg-card">
            <thead className="sticky top-0 bg-muted z-20 border-b border-border shadow-xs">
              <tr className="text-black dark:text-white uppercase font-bold text-[11px] tracking-wider text-left">
                <th className="sticky top-0 left-0 z-30 bg-muted px-3 py-2.5 text-center w-[56px] min-w-[56px] max-w-[56px] border-b border-r border-border font-bold text-black dark:text-white whitespace-nowrap">
                  S.No
                </th>
                <th className="sticky top-0 left-[56px] z-30 bg-muted px-3 py-2.5 w-[130px] min-w-[130px] max-w-[130px] border-b border-r border-border font-bold text-black dark:text-white whitespace-nowrap">
                  <ColumnFilterHeader
                    label="Employee Code"
                    columnKey="emp_code"
                    data={baseEnrichedRequests}
                    state={colState}
                    onStateChange={setColState}
                    accessor={columnAccessor}
                    className="font-bold text-black dark:text-white whitespace-nowrap"
                  />
                </th>
                <th className="sticky top-0 left-[186px] z-30 bg-muted px-3 py-2.5 w-[170px] min-w-[170px] max-w-[170px] border-b border-r border-border font-bold text-black dark:text-white whitespace-nowrap">
                  <ColumnFilterHeader
                    label="Worker Name"
                    columnKey="emp_name"
                    data={baseEnrichedRequests}
                    state={colState}
                    onStateChange={setColState}
                    accessor={columnAccessor}
                    className="font-bold text-black dark:text-white whitespace-nowrap"
                  />
                </th>
                <th className="sticky top-0 left-[356px] z-30 bg-muted px-3 py-2.5 w-[130px] min-w-[130px] max-w-[130px] border-b border-r border-border font-bold text-black dark:text-white whitespace-nowrap">
                  <ColumnFilterHeader
                    label="Category"
                    columnKey="category"
                    options={["Staff", "Blue Collar", "Subcontractor", "Others", "Missing"]}
                    data={baseEnrichedRequests}
                    state={colState}
                    onStateChange={setColState}
                    accessor={columnAccessor}
                    className="font-bold text-black dark:text-white whitespace-nowrap"
                  />
                </th>
                <th className="sticky top-0 left-[486px] z-30 bg-muted px-3 py-2.5 w-[160px] min-w-[160px] max-w-[160px] border-b border-border font-bold text-black dark:text-white whitespace-nowrap">
                  <ColumnFilterHeader
                    label="Subcontractor"
                    columnKey="contractor_name"
                    data={baseEnrichedRequests}
                    state={colState}
                    onStateChange={setColState}
                    accessor={columnAccessor}
                    className="font-bold text-black dark:text-white whitespace-nowrap"
                  />
                </th>
                <th className="sticky top-0 z-20 px-3 py-2.5 bg-muted border-b border-r border-border font-bold text-black dark:text-white whitespace-nowrap">
                  <ColumnFilterHeader
                    label="Department"
                    columnKey="department"
                    data={baseEnrichedRequests}
                    state={colState}
                    onStateChange={setColState}
                    accessor={columnAccessor}
                    className="font-bold text-black dark:text-white whitespace-nowrap"
                  />
                </th>
                <th className="sticky top-0 z-20 px-3 py-2.5 bg-muted border-b border-r border-border font-bold text-black dark:text-white whitespace-nowrap">
                  <ColumnFilterHeader
                    label="Days Absent"
                    columnKey="days_inactive"
                    data={baseEnrichedRequests}
                    state={colState}
                    onStateChange={setColState}
                    accessor={columnAccessor}
                    className="font-bold text-black dark:text-white whitespace-nowrap"
                  />
                </th>
                <th className="sticky top-0 z-20 px-3 py-2.5 bg-muted border-b border-r border-border font-bold text-black dark:text-white whitespace-nowrap">
                  <ColumnFilterHeader
                    label="Last Worked Date"
                    columnKey="last_punch_date"
                    data={baseEnrichedRequests}
                    state={colState}
                    onStateChange={setColState}
                    accessor={columnAccessor}
                    className="font-bold text-black dark:text-white whitespace-nowrap"
                  />
                </th>
                <th className="sticky top-0 z-20 px-3 py-2.5 bg-muted border-b border-r border-border font-bold text-black dark:text-white whitespace-nowrap">
                  <ColumnFilterHeader
                    label="Rejoined Punch"
                    columnKey="rejoined_punch_time"
                    data={baseEnrichedRequests}
                    state={colState}
                    onStateChange={setColState}
                    accessor={columnAccessor}
                    className="font-bold text-black dark:text-white whitespace-nowrap"
                  />
                </th>
                <th className="sticky top-0 z-20 px-3 py-2.5 bg-muted border-b border-r border-border font-bold text-black dark:text-white whitespace-nowrap">
                  <ColumnFilterHeader
                    label="Status"
                    columnKey="status"
                    options={["Pending Review", "Approved", "Rejected"]}
                    data={baseEnrichedRequests}
                    state={colState}
                    onStateChange={setColState}
                    accessor={columnAccessor}
                    className="font-bold text-black dark:text-white whitespace-nowrap"
                  />
                </th>
                <th className="sticky top-0 z-20 px-3 py-2.5 text-right bg-muted border-b border-border font-bold text-black dark:text-white whitespace-nowrap">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="bg-card">
              {isLoading ? (
                <tr>
                  <td colSpan={11} className="text-center py-12 text-muted-foreground border-b border-border/40">
                    Loading reactivation requests...
                  </td>
                </tr>
              ) : filteredRequests.length === 0 ? (
                <tr>
                  <td colSpan={11} className="text-center py-12 text-muted-foreground border-b border-border/40 bg-muted/5">
                    No reactivation requests found matching your filter criteria.
                  </td>
                </tr>
              ) : (
                paginatedRequests.map((req, idx) => {
                  const itemIndex = pageSize === "all" ? idx + 1 : (currentPage - 1) * pageSize + idx + 1;
                  const isMissing = req.category === "Missing";
                  const isStaff = req.category.startsWith("Staff");
                  const isBC = req.category.startsWith("Blue Collar");
                  const isOthers = req.category.startsWith("Others");

                  return (
                    <tr key={req.id} className="group border-b border-border/60 hover:bg-muted/40 transition-colors">
                      <td className="sticky left-0 z-10 bg-white dark:bg-zinc-950 group-hover:bg-slate-50 dark:group-hover:bg-zinc-900 transition-colors px-3 py-1.5 text-center font-mono text-muted-foreground w-[56px] min-w-[56px] max-w-[56px] border-b border-r border-border/40 whitespace-nowrap">
                        {itemIndex}
                      </td>
                      <td className="sticky left-[56px] z-10 bg-white dark:bg-zinc-950 group-hover:bg-slate-50 dark:group-hover:bg-zinc-900 transition-colors px-3 py-1.5 font-mono font-bold text-primary w-[130px] min-w-[130px] max-w-[130px] border-b border-r border-border/40 whitespace-nowrap">
                        {req.emp_code}
                      </td>
                      <td className="sticky left-[186px] z-10 bg-white dark:bg-zinc-950 group-hover:bg-slate-50 dark:group-hover:bg-zinc-900 transition-colors px-3 py-1.5 font-semibold text-foreground w-[170px] min-w-[170px] max-w-[170px] border-b border-r border-border/40 whitespace-nowrap truncate" title={req.emp_name}>
                        {req.emp_name}
                      </td>
                      <td className="sticky left-[356px] z-10 bg-white dark:bg-zinc-950 group-hover:bg-slate-50 dark:group-hover:bg-zinc-900 transition-colors px-3 py-1.5 w-[130px] min-w-[130px] max-w-[130px] border-b border-r border-border/40 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            isMissing
                              ? "bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-300 dark:border-rose-800"
                              : isStaff
                              ? "bg-blue-100 dark:bg-blue-950 text-blue-800 dark:text-blue-300 border border-blue-300 dark:border-blue-800"
                              : isBC
                              ? "bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-800"
                              : isOthers
                              ? "bg-slate-100 dark:bg-slate-900 text-slate-800 dark:text-slate-200 border border-slate-300 dark:border-slate-700"
                              : "bg-purple-100 dark:bg-purple-950 text-purple-800 dark:text-purple-300 border border-purple-300 dark:border-purple-800"
                          }`}
                        >
                          {isMissing ? "Missing" : req.category}
                        </span>
                      </td>
                      <td className="sticky left-[486px] z-10 bg-white dark:bg-zinc-950 group-hover:bg-slate-50 dark:group-hover:bg-zinc-900 transition-colors px-3 py-1.5 w-[160px] min-w-[160px] max-w-[160px] text-foreground font-medium whitespace-nowrap border-b border-border/40 truncate" title={req.contractor_name || "—"}>
                        {req.contractor_name || "—"}
                      </td>
                      <td className="px-3 py-1.5 text-muted-foreground whitespace-nowrap border-b border-r border-border/40">
                        {req.department || "—"}
                      </td>
                      <td className="px-3 py-1.5 border-b border-r border-border/40 whitespace-nowrap">
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 text-[11px] font-bold border border-rose-200 dark:border-rose-800 whitespace-nowrap">
                          {req.days_inactive} Days Absent
                        </span>
                      </td>
                      <td className="px-3 py-1.5 text-xs text-muted-foreground whitespace-nowrap border-b border-r border-border/40">
                        {req.last_punch_date || "No recent punch"}
                      </td>
                      <td className="px-3 py-1.5 border-b border-r border-border/40 whitespace-nowrap">
                        <div className="font-semibold text-foreground text-xs whitespace-nowrap">{formatPunchTime(req.rejoined_punch_time)}</div>
                        <div className="text-[11px] text-muted-foreground flex items-center gap-1.5 mt-0.5 whitespace-nowrap">
                          {req.snapshot_url || req.punch_source === "face_kiosk" ? (
                            <span className="inline-flex items-center gap-1 text-purple-600 dark:text-purple-400 font-semibold bg-purple-50 dark:bg-purple-950/40 px-1.5 py-0.5 rounded border border-purple-200 dark:border-purple-800 text-[10px]">
                              <Camera className="w-3 h-3" /> Face Attendance
                            </span>
                          ) : (
                            <span className="text-[10px]">{req.rejoined_punch_device || "Biometric"}</span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-1.5 border-b border-r border-border/40 whitespace-nowrap">
                        {req.status === "pending" && (
                          <Badge variant="outline" className="bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border-amber-300 dark:border-amber-800 font-bold">
                            <Clock className="w-3 h-3 mr-1" /> Pending Review
                          </Badge>
                        )}
                        {req.status === "approved" && (
                          <Badge variant="outline" className="bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800 font-bold">
                            <CheckCircle2 className="w-3 h-3 mr-1" /> Approved (Active)
                          </Badge>
                        )}
                        {req.status === "rejected" && (
                          <Badge variant="outline" className="bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-300 dark:border-rose-800 font-bold">
                            <XCircle className="w-3 h-3 mr-1" /> Rejected (Blocked)
                          </Badge>
                        )}
                      </td>
                      <td className="px-3 py-1.5 text-right border-b border-border/40 whitespace-nowrap">
                        {req.status === "pending" ? (
                          <div className="flex items-center justify-end gap-1.5">
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-7 text-xs gap-1 text-primary hover:text-primary hover:bg-primary/10"
                              onClick={() => setViewingReq(req)}
                              title="View Live Face Capture Proof & Details"
                            >
                              <Eye className="w-3.5 h-3.5" /> View
                            </Button>
                            <Button
                              size="sm"
                              className="h-7 text-xs bg-emerald-600 hover:bg-emerald-700 text-white gap-1"
                              onClick={() => setApprovingReq(req)}
                            >
                              <CheckCircle2 className="w-3 h-3" /> Approve
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-7 text-xs text-rose-600 hover:text-rose-700 hover:bg-rose-50 border-rose-300 gap-1"
                              onClick={() => setRejectingReq(req)}
                            >
                              <XCircle className="w-3 h-3" /> Reject
                            </Button>
                          </div>
                        ) : req.status === "rejected" ? (
                          <div className="flex items-center justify-end gap-1.5">
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-7 text-xs text-amber-700 dark:text-amber-400 bg-amber-50/60 hover:bg-amber-100 dark:bg-amber-950/30 dark:hover:bg-amber-950/60 border-amber-300 dark:border-amber-800 gap-1 font-medium shadow-2xs"
                              onClick={async () => {
                                await moveToPendingMutation.mutateAsync({
                                  id: req.id,
                                  empCode: req.emp_code,
                                });
                              }}
                              disabled={moveToPendingMutation.isPending}
                              title="Revoke rejection and move back to Pending Review"
                            >
                              <RotateCcw className="w-3 h-3" /> Revoke
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-7 text-xs gap-1"
                              onClick={() => setViewingReq(req)}
                            >
                              <Eye className="w-3.5 h-3.5" /> Details
                            </Button>
                          </div>
                        ) : (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-7 text-xs gap-1"
                            onClick={() => setViewingReq(req)}
                          >
                            <Eye className="w-3.5 h-3.5" /> Details
                          </Button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Toolbar */}
        {filteredRequests.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2.5 px-3 py-1.5 bg-card border-t border-border text-xs shrink-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-muted-foreground font-medium text-[11px]">Rows per page:</span>
              <Select
                value={String(pageSize)}
                onValueChange={(val) => {
                  setPageSize(val === "all" ? "all" : Number(val));
                  setCurrentPage(1);
                }}
              >
                <SelectTrigger className="h-7 w-20 text-xs bg-background">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="15">15</SelectItem>
                  <SelectItem value="30">30</SelectItem>
                  <SelectItem value="50">50</SelectItem>
                  <SelectItem value="100">100</SelectItem>
                  <SelectItem value="all">All ({filteredRequests.length})</SelectItem>
                </SelectContent>
              </Select>
              <span className="text-[11px] text-muted-foreground font-medium ml-1">
                Showing <strong className="text-foreground">{filteredRequests.length}</strong> of {baseEnrichedRequests.length} returning workforce requests
              </span>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-[11px] text-muted-foreground font-medium">
                Page {currentPage} of {totalPages}
              </span>
              <div className="flex items-center gap-1">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  disabled={currentPage === 1}
                  className="h-7 px-2 text-xs gap-1"
                >
                  <ChevronLeft className="w-3.5 h-3.5" /> Prev
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  disabled={currentPage >= totalPages || pageSize === "all"}
                  className="h-7 px-2 text-xs gap-1"
                >
                  Next <ChevronRight className="w-3.5 h-3.5" />
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Approval Confirmation Dialog */}
      <Dialog open={!!approvingReq} onOpenChange={(open) => !open && setApprovingReq(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400">
              <UserCheck className="w-5 h-5" /> Approve Reactivation
            </DialogTitle>
            <DialogDescription>
              Confirming this reactivation will restore <strong>{approvingReq?.emp_name}</strong> ({approvingReq?.emp_code}) to <strong>Active</strong> status.
            </DialogDescription>
          </DialogHeader>

          {approvingReq && (
            <div className="space-y-3 py-2 text-xs">
              {approvingReq.snapshot_url && (
                <div className="p-3 bg-purple-50/50 dark:bg-purple-950/20 rounded-lg border border-purple-200 dark:border-purple-800 flex items-center gap-3">
                  <img
                    src={approvingReq.snapshot_url}
                    alt="Face Punch Snapshot"
                    className="w-16 h-16 object-cover rounded-md border border-purple-300 dark:border-purple-700 shadow-sm"
                  />
                  <div>
                    <span className="text-[11px] font-bold text-purple-700 dark:text-purple-300 flex items-center gap-1">
                      <Camera className="w-3.5 h-3.5" /> Live Face Capture Proof
                    </span>
                    <p className="text-[11px] text-muted-foreground mt-0.5">
                      Captured at Face Attendance on {formatPunchTime(approvingReq.rejoined_punch_time)}
                    </p>
                  </div>
                </div>
              )}

              <div className="bg-muted/40 p-3 rounded-lg border border-border grid grid-cols-2 gap-2">
                <div>
                  <span className="text-muted-foreground block">Category</span>
                  <span className="font-semibold text-foreground">{approvingReq.category}</span>
                </div>
                <div>
                  <span className="text-muted-foreground block">Contractor / Dept</span>
                  <span className="font-semibold text-foreground">{approvingReq.contractor_name || approvingReq.department || "—"}</span>
                </div>
                <div>
                  <span className="text-muted-foreground block">Inactivity Period</span>
                  <span className="font-semibold text-rose-600">{approvingReq.days_inactive} Days Absent</span>
                </div>
                <div>
                  <span className="text-muted-foreground block">Today's Punch Time</span>
                  <span className="font-mono font-semibold text-emerald-600">{formatPunchTime(approvingReq.rejoined_punch_time)}</span>
                </div>
              </div>

              <div className="p-2.5 rounded bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200">
                <p className="font-semibold">Access Granted on Approval:</p>
                <ul className="list-disc pl-4 space-y-0.5 mt-1">
                  {approvingReq.category === "Subcontractor" ? (
                    <li>Full access enabled in all Subcontractor & HR Management modules.</li>
                  ) : (
                    <li>Employee Self-Service (ESS) login will be immediately re-enabled.</li>
                  )}
                  <li>Today's attendance will be officially recorded as Present.</li>
                </ul>
              </div>

              <div className="space-y-1">
                <label className="font-medium text-foreground">HR Approval Remark / Notes (Optional)</label>
                <Textarea
                  placeholder="e.g. Returned with medical fitness / verified subcontractor gate pass..."
                  value={approvalNotes}
                  onChange={(e) => setApprovalNotes(e.target.value)}
                  className="text-xs h-16"
                />
              </div>
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setApprovingReq(null)}>
              Cancel
            </Button>
            <Button
              size="sm"
              className="bg-emerald-600 hover:bg-emerald-700 text-white"
              onClick={handleConfirmApprove}
              disabled={approveMutation.isPending}
            >
              {approveMutation.isPending ? "Approving..." : "Confirm & Activate"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Rejection Dialog */}
      <Dialog open={!!rejectingReq} onOpenChange={(open) => !open && setRejectingReq(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-rose-600 dark:text-rose-400">
              <UserX className="w-5 h-5" /> Reject Reactivation
            </DialogTitle>
            <DialogDescription>
              Keep <strong>{rejectingReq?.emp_name}</strong> ({rejectingReq?.emp_code}) as <strong>Inactive</strong> and deny site re-entry.
            </DialogDescription>
          </DialogHeader>

          {rejectingReq && (
            <div className="space-y-3 py-2 text-xs">
              <div className="p-2.5 rounded bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200">
                This worker will remain Inactive. Their ESS login will remain disabled and they will not be added to active subcontractor billing.
              </div>

              <div className="space-y-1">
                <label className="font-medium text-foreground">Rejection Reason (Required)</label>
                <Textarea
                  placeholder="e.g. Absconded / Terminated / Expired contract / Unauthorized entry..."
                  value={rejectionReason}
                  onChange={(e) => setRejectionReason(e.target.value)}
                  className="text-xs h-20"
                />
              </div>
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setRejectingReq(null)}>
              Cancel
            </Button>
            <Button
              size="sm"
              variant="destructive"
              onClick={handleConfirmReject}
              disabled={rejectMutation.isPending}
            >
              {rejectMutation.isPending ? "Rejecting..." : "Reject & Keep Inactive"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* View Details Dialog */}
      <Dialog open={!!viewingReq} onOpenChange={(open) => !open && setViewingReq(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Reactivation Audit Details</DialogTitle>
            <DialogDescription>
              Audit trail for {viewingReq?.emp_name} ({viewingReq?.emp_code})
            </DialogDescription>
          </DialogHeader>

          {viewingReq && (
            <div className="space-y-3 py-2 text-xs">
              {viewingReq.snapshot_url && (
                <div className="p-3 bg-purple-50/50 dark:bg-purple-950/20 rounded-lg border border-purple-200 dark:border-purple-800 flex items-center gap-3">
                  <img
                    src={viewingReq.snapshot_url}
                    alt="Face Punch Snapshot"
                    className="w-16 h-16 object-cover rounded-md border border-purple-300 dark:border-purple-700 shadow-sm"
                  />
                  <div>
                    <span className="text-[11px] font-bold text-purple-700 dark:text-purple-300 flex items-center gap-1">
                      <Camera className="w-3.5 h-3.5" /> Live Face Capture Proof
                    </span>
                    <p className="text-[11px] text-muted-foreground mt-0.5">
                      Captured at Face Attendance on {formatPunchTime(viewingReq.rejoined_punch_time)}
                    </p>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2 bg-muted/40 p-3 rounded-lg border border-border">
                <div><span className="text-muted-foreground block">Employee Code:</span><span className="font-mono font-bold text-primary">{viewingReq.emp_code}</span></div>
                <div><span className="text-muted-foreground block">Worker Name:</span><span className="font-semibold text-foreground">{viewingReq.emp_name}</span></div>
                <div><span className="text-muted-foreground block">Category:</span><span className="font-semibold">{viewingReq.category}</span></div>
                <div><span className="text-muted-foreground block">Contractor / Dept:</span><span className="font-semibold">{viewingReq.contractor_name || viewingReq.department || "—"}</span></div>
                <div><span className="text-muted-foreground block">Days Absent:</span><span className="font-semibold text-rose-600">{viewingReq.days_inactive} Days</span></div>
                <div><span className="text-muted-foreground block">Rejoined Punch:</span><span className="font-mono">{formatPunchTime(viewingReq.rejoined_punch_time)}</span></div>
              </div>

              {viewingReq.status === "approved" && (
                <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-lg space-y-1">
                  <div className="flex items-center gap-1.5 font-bold text-emerald-800 dark:text-emerald-200">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" /> Approved by {viewingReq.approved_by || "HR Admin"}
                  </div>
                  {viewingReq.approved_at && (
                    <div className="text-muted-foreground text-[11px]">
                      At: {format(new Date(viewingReq.approved_at), "yyyy-MM-dd hh:mm a")}
                    </div>
                  )}
                  {viewingReq.notes && (
                    <div className="text-emerald-900 dark:text-emerald-200 text-xs italic mt-1">
                      "{viewingReq.notes}"
                    </div>
                  )}
                </div>
              )}

              {viewingReq.status === "rejected" && (
                <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-lg space-y-1">
                  <div className="flex items-center gap-1.5 font-bold text-rose-800 dark:text-rose-200">
                    <XCircle className="w-4 h-4 text-rose-600" /> Rejected by {viewingReq.rejected_by || "HR Admin"}
                  </div>
                  {viewingReq.rejected_at && (
                    <div className="text-muted-foreground text-[11px]">
                      At: {format(new Date(viewingReq.rejected_at), "yyyy-MM-dd hh:mm a")}
                    </div>
                  )}
                  {viewingReq.rejection_reason && (
                    <div className="text-rose-900 dark:text-rose-200 text-xs italic mt-1">
                      Reason: "{viewingReq.rejection_reason}"
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          <DialogFooter className="flex items-center justify-between sm:justify-between w-full">
            {viewingReq?.status === "rejected" ? (
              <Button
                variant="outline"
                size="sm"
                className="text-amber-600 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/40 border-amber-300 dark:border-amber-800 gap-1.5"
                onClick={async () => {
                  if (viewingReq) {
                    await moveToPendingMutation.mutateAsync({
                      id: viewingReq.id,
                      empCode: viewingReq.emp_code,
                    });
                    setViewingReq(null);
                  }
                }}
                disabled={moveToPendingMutation.isPending}
              >
                <Clock className="w-3.5 h-3.5" /> Move to Pending Review
              </Button>
            ) : <div />}
            <Button variant="outline" size="sm" onClick={() => setViewingReq(null)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
