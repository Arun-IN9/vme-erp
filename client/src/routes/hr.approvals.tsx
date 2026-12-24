import { createFileRoute, useRouterState } from "@tanstack/react-router";
import { useState, useMemo, useEffect, useRef } from "react";
import * as XLSX from "xlsx";
import { toast } from "sonner";
import {
  format,
  startOfMonth,
  endOfMonth,
  startOfWeek,
  endOfWeek,
  eachDayOfInterval,
  isSameMonth,
  isSameDay,
  addMonths,
  subMonths,
  isToday,
  parseISO,
} from "date-fns";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { reportLoadError } from "@/lib/db-errors";
import { PageHeader, StatCard } from "@/components/PageHeader";
import { AttendanceCalendarTab } from "@/components/hr/AttendanceCalendarTab";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { StatusBadge } from "@/components/StatusBadge";
import { MasterExcelActions } from "@/components/MasterExcelActions";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import { DateRangePicker } from "@/components/ui/date-range-picker";
import { DateRange } from "react-day-picker";
import {
  LayoutDashboard,
  CalendarDays,
  Clock,
  MapPin,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Calendar as CalendarIcon,
  Users,
  User,
  ArrowRight,
  Upload,
  Edit,
  Trash2,
  Download,
  Printer,
  FileSpreadsheet,
  PartyPopper,
  ChevronLeft,
  ChevronRight,
  Plus,
  Sparkles,
  Info,
  CalendarCheck,
  UserCheck,
  GripVertical,
  ArrowRightLeft,
  Inbox,
  Search,
  Check,
  X,
} from "lucide-react";
import {
  ColumnFilterHeader,
  applyColumnFilters,
  emptyColumnFilterState,
  type ColumnFilterState,
} from "@/components/ui/column-filter";
import { fetchVendorEmployeeByCode, fetchVendorEmployees, fetchVendorDepartments, fetchVendorTransactions } from "@/lib/attendance-api";
import { useDatabaseEmployees, getDatabaseEmployee } from "@/lib/db-employees";
import {
  useCompanyHolidays,
  saveStoredCompanyHolidays,
  getIndianHolidaysForDate,
  getIndianHolidaysForMonth,
  getIndianHolidaysForYear,
  getTamilNaduHolidaysForYear,
  getNationalHolidaysForYear,
  createHolidayMap,
  CompanyHoliday,
  IndianCatalogHoliday,
  INDIAN_HOLIDAYS_CATALOG,
} from "@/lib/holidays";
import { ReactivationsTab } from "@/components/hr/ReactivationsTab";
import { usePendingReactivationsCount } from "@/lib/reactivations";

export const Route = createFileRoute("/hr/approvals")({
  head: () => ({ meta: [{ title: "Leave & Permissions · HR" }] }),
  component: LeaveManagementPage,
});

function formatCompOffReasonText(reason: string | null | undefined): string {
  if (!reason) return "—";
  return reason.replace(/\[(?:Earned|Comp Off Date):\s*(\d{4}-\d{2}-\d{2})\s*\|\s*(\d+(?:\.\d+)?)\s*hrs\]/gi, (match, date, hrsStr) => {
    const hrsNum = parseFloat(hrsStr);
    if (!isNaN(hrsNum)) {
      const h = Math.floor(hrsNum);
      const m = Math.round((hrsNum - h) * 60);
      const formattedTime = m > 0 ? `${h}h ${m}m` : `${h}h`;
      return `[Earned: ${date} | ${formattedTime}]`;
    }
    return match;
  });
}

const TABS = [
  { id: "approvals", label: "Permission Approval", icon: AlertCircle },
  { id: "reactivations", label: "Reactivation Approvals", icon: UserCheck },
  { id: "calendar", label: "Team Calendar", icon: CalendarIcon },
  { id: "holidays", label: "Holidays Calendar", icon: CalendarDays },
];

function LeaveManagementPage() {
  const pendingReactivations = usePendingReactivationsCount();
  const { searchStr } = useRouterState({
    select: (s) => ({ searchStr: s.location.searchStr || "" }),
  });
  const tabFromQuery = useMemo(() => {
    const sp = new URLSearchParams(searchStr);
    const t = sp.get("tab");
    if (t === "calendar" || t === "holidays" || t === "reactivations") return t;
    return "approvals";
  }, [searchStr]);

  const [activeTab, setActiveTab] = useState(tabFromQuery);

  useEffect(() => {
    if (tabFromQuery) {
      setActiveTab(tabFromQuery);
    }
  }, [tabFromQuery]);

  const pageTitle = useMemo(() => {
    if (activeTab === "reactivations") return "Reactivation Approvals";
    if (activeTab === "calendar") return "Team Calendar";
    if (activeTab === "holidays") return "Holidays Calendar";
    return "Leave & Permissions";
  }, [activeTab]);

  return (
    <div className="flex h-[calc(100vh-56px)] flex-col bg-background overflow-hidden">
      <div className={`flex-1 bg-background ${
        activeTab === "reactivations"
          ? "p-2 sm:p-2.5 overflow-hidden flex flex-col min-h-0"
          : "p-2 sm:p-2.5 overflow-y-auto flex flex-col min-h-0"
      }`}>
        {activeTab === "approvals" && <ApprovalsTab />}
        {activeTab === "reactivations" && <ReactivationsTab />}
        {activeTab === "calendar" && <CalendarTab />}
        {activeTab === "holidays" && <HolidaysCalendarTab />}
      </div>
    </div>
  );
}

function MyDashboardTab() {
  const [viewDocUrl, setViewDocUrl] = useState<string | null>(null);
  const [editingReq, setEditingReq] = useState<any>(null);
  const [deletingId, setDeletingId] = useState<{ id: string, table: string } | null>(null);

  const { data: recent = [], isLoading: isLoadingRecent } = useQuery({
    queryKey: ["recent_requests"],
    queryFn: async () => {
      const [leaves, perms, ods] = await Promise.all([
        (supabase as any).from("hr_leave_requests").select("*, type:hr_leave_types(name)").order("created_at", { ascending: false }).limit(10),
        (supabase as any).from("hr_permission_requests").select("*").order("created_at", { ascending: false }).limit(10),
        (supabase as any).from("hr_od_requests").select("*").order("created_at", { ascending: false }).limit(10)
      ]);
      const mappedL = (leaves.data || []).map((l: any) => {
        const isHalfDay = l.days === 0.5 || String(l.reason || '').includes('[Half Day]');
        const baseName = l.type?.name || 'Leave';
        return {
          id: l.id,
          table: 'hr_leave_requests',
          displayType: isHalfDay ? `Half Day - ${baseName}` : `Leave (${baseName})`,
          date: `${l.start_date} to ${l.end_date}`,
          reason: l.reason,
          status: l.status,
          attachment_url: l.attachment_url,
          created_at: l.created_at
        };
      });
      const mappedP = (perms.data || []).map((p: any) => ({ id: p.id, table: 'hr_permission_requests', displayType: 'Permission', date: `${p.perm_date} | ${p.from_time.slice(0, 5)}-${p.to_time.slice(0, 5)}`, reason: p.reason, status: p.status, created_at: p.created_at }));
      const mappedO = (ods.data || []).map((o: any) => {
        const isHalfDay = String(o.purpose || '').includes('[Half Day]');
        return {
          id: o.id,
          table: 'hr_od_requests',
          displayType: isHalfDay ? 'Half Day - On Duty' : 'On Duty',
          date: `${o.od_date} @ ${o.location}`,
          reason: o.purpose,
          status: o.status,
          created_at: o.created_at
        };
      });

      return [...mappedL, ...mappedP, ...mappedO].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()).slice(0, 10);
    }
  });

  const { data: counts } = useQuery({
    queryKey: ["hr_approvals_dashboard_counts"],
    queryFn: async () => {
      const [l_p, l_a, p_p, p_a, o_p, o_a, m_p, m_a] = await Promise.all([
        (supabase as any).from("hr_leave_requests").select("id", { count: "exact", head: true }).eq("status", "pending"),
        (supabase as any).from("hr_leave_requests").select("id", { count: "exact", head: true }).eq("status", "approved"),
        (supabase as any).from("hr_permission_requests").select("id", { count: "exact", head: true }).eq("status", "pending"),
        (supabase as any).from("hr_permission_requests").select("id", { count: "exact", head: true }).eq("status", "approved"),
        (supabase as any).from("hr_od_requests").select("id", { count: "exact", head: true }).eq("status", "pending"),
        (supabase as any).from("hr_od_requests").select("id", { count: "exact", head: true }).eq("status", "approved"),
        (supabase as any).from("hr_missing_punch_requests").select("id", { count: "exact", head: true }).eq("status", "pending"),
        (supabase as any).from("hr_missing_punch_requests").select("id", { count: "exact", head: true }).eq("status", "approved"),
      ]);

      return {
        pending: {
          leave: l_p.count || 0,
          permission: p_p.count || 0,
          od: o_p.count || 0,
          missingPunch: m_p.count || 0,
          total: (l_p.count || 0) + (p_p.count || 0) + (o_p.count || 0) + (m_p.count || 0)
        },
        approved: {
          leave: l_a.count || 0,
          permission: p_a.count || 0,
          od: o_a.count || 0,
          missingPunch: m_a.count || 0,
          total: (l_a.count || 0) + (p_a.count || 0) + (o_a.count || 0) + (m_a.count || 0)
        }
      };
    },
    staleTime: 5 * 60 * 1000,
  });

  if (!counts) return <div className="text-center py-10 text-muted-foreground">Loading dashboard...</div>;

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-2 duration-300">
      <div className="space-y-4">
        <h3 className="text-lg font-semibold border-b border-border pb-2 text-amber-600 flex items-center gap-2"><Clock className="w-5 h-5" /> Pending Requests</h3>
        <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
          <StatCard label="Pending Leaves" value={counts.pending.leave} accent="accent" />
          <StatCard label="Pending Permissions" value={counts.pending.permission} accent="accent" />
          <StatCard label="Pending OD" value={counts.pending.od} accent="accent" />
          <StatCard label="Pending Punches" value={counts.pending.missingPunch} accent="accent" />
          <StatCard label="Total Pending" value={counts.pending.total} accent="destructive" />
        </div>
      </div>
      <div className="space-y-4">
        <h3 className="text-lg font-semibold border-b border-border pb-2 text-green-600 flex items-center gap-2"><CheckCircle2 className="w-5 h-5" /> Approved Requests</h3>
        <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
          <StatCard label="Approved Leaves" value={counts.approved.leave} accent="green" />
          <StatCard label="Approved Permissions" value={counts.approved.permission} accent="green" />
          <StatCard label="Approved OD" value={counts.approved.od} accent="green" />
          <StatCard label="Approved Punches" value={counts.approved.missingPunch} accent="green" />
          <StatCard label="Total Approved" value={counts.approved.total} accent="primary" />
        </div>
      </div>



      <Dialog open={!!viewDocUrl} onOpenChange={(open) => !open && setViewDocUrl(null)}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>View Document</DialogTitle>
          </DialogHeader>
          <div className="h-[70vh] bg-muted/30 rounded-md overflow-hidden flex items-center justify-center">
            {viewDocUrl ? (
              viewDocUrl.toLowerCase().match(/\.(jpeg|jpg|gif|png|webp)(\?.*)?$/) != null ? (
                <img src={viewDocUrl} alt="Document Viewer" className="max-w-full max-h-full object-contain" />
              ) : (
                <iframe src={viewDocUrl} className="w-full h-full border-0" title="Document Viewer" />
              )
            ) : (
              <span className="text-muted-foreground">Loading document...</span>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
function ApprovalsTab() {
  const qc = useQueryClient();
  const { searchStr } = useRouterState({
    select: (s) => ({ searchStr: s.location.searchStr || "" }),
  });
  const typeFromQuery = useMemo(() => {
    const sp = new URLSearchParams(searchStr);
    const typ = sp.get("type");
    if (typ === "Leave" || typ === "On Duty" || typ === "Punches") return typ as any;
    return "Permission";
  }, [searchStr]);

  const [filter, setFilter] = useState<'Leave' | 'Permission' | 'On Duty' | 'Punches'>(typeFromQuery);

  useEffect(() => {
    if (typeFromQuery) {
      setFilter(typeFromQuery);
    }
  }, [typeFromQuery]);

  const [viewDocUrl, setViewDocUrl] = useState<string | null>(null);
  const [viewReason, setViewReason] = useState<{ title: string; reason: string } | null>(null);

  // Filters state (empty by default so all pending and history are easily accessible)
  const [dateRange, setDateRange] = useState<DateRange | undefined>(undefined);
  const [searchEmp, setSearchEmp] = useState("");
  const [searchDept, setSearchDept] = useState("");

  // Real-time synchronization for all leave and approval requests
  useEffect(() => {
    const channel = supabase
      .channel("hr-approvals-live-sync")
      .on("postgres_changes", { event: "*", schema: "public", table: "hr_leave_requests" }, () => {
        qc.invalidateQueries({ queryKey: ["hr_all_approvals_data"] });
        qc.invalidateQueries({ queryKey: ["pending_approvals_count"] });
        qc.invalidateQueries({ queryKey: ["hr_approvals_dashboard_counts"] });
        qc.invalidateQueries({ queryKey: ["hr_approvals_calendar"] });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "hr_permission_requests" }, () => {
        qc.invalidateQueries({ queryKey: ["hr_all_approvals_data"] });
        qc.invalidateQueries({ queryKey: ["pending_approvals_count"] });
        qc.invalidateQueries({ queryKey: ["hr_approvals_dashboard_counts"] });
        qc.invalidateQueries({ queryKey: ["hr_approvals_calendar"] });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "hr_od_requests" }, () => {
        qc.invalidateQueries({ queryKey: ["hr_all_approvals_data"] });
        qc.invalidateQueries({ queryKey: ["pending_approvals_count"] });
        qc.invalidateQueries({ queryKey: ["hr_approvals_dashboard_counts"] });
        qc.invalidateQueries({ queryKey: ["hr_approvals_calendar"] });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "hr_missing_punch_requests" }, () => {
        qc.invalidateQueries({ queryKey: ["hr_all_approvals_data"] });
        qc.invalidateQueries({ queryKey: ["pending_approvals_count"] });
        qc.invalidateQueries({ queryKey: ["hr_approvals_dashboard_counts"] });
        qc.invalidateQueries({ queryKey: ["hr_approvals_calendar"] });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "hr_reactivation_requests" }, () => {
        qc.invalidateQueries({ queryKey: ["hr_reactivation_requests"] });
        qc.invalidateQueries({ queryKey: ["workforce_inactivity_subcontractors"] });
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [qc]);

  // Database unified employee map query (cached with 10min staleTime)
  const { data: dbEmployeesMap } = useDatabaseEmployees();

  // Vendor employees query (cached with 10min staleTime)
  const { data: vEmpsResp } = useQuery({
    queryKey: ["vendor_employees_api"],
    queryFn: () => fetchVendorEmployees(),
    staleTime: 10 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
  });

  // Master departments query
  const { data: dbDepts } = useQuery({
    queryKey: ["departments"],
    queryFn: async () => {
      const { data, error } = await supabase.from("departments" as any).select("department_id, department_name");
      if (error) reportLoadError("departments", error);
      return (data || []) as any[];
    },
    staleTime: 10 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
  });

  // Employee codes department mapping query
  const { data: dbEmpCodes } = useQuery({
    queryKey: ["employee_codes_departments"],
    queryFn: async () => {
      const { data } = await supabase.from("employee_code" as any).select("emp_code, department_id");
      return (data || []) as any[];
    },
    staleTime: 10 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
  });



  // Fast lightweight query for the 4 approval request tables only (executed in parallel)
  const { data: rawApprovalRequests = { leaves: [], perms: [], ods: [], missingPunches: [] }, isLoading } = useQuery({
    queryKey: ["hr_all_approvals_data"],
    queryFn: async () => {
      const [leaves, perms, ods, missingPunches] = await Promise.all([
        (supabase as any).from("hr_leave_requests").select("*, type:hr_leave_types(name)").order("created_at", { ascending: false }),
        (supabase as any).from("hr_permission_requests").select("*").order("created_at", { ascending: false }),
        (supabase as any).from("hr_od_requests").select("*").order("created_at", { ascending: false }),
        (supabase as any).from("hr_missing_punch_requests").select("*").order("created_at", { ascending: false }),
      ]);
      return {
        leaves: leaves.data || [],
        perms: perms.data || [],
        ods: ods.data || [],
        missingPunches: missingPunches.data || [],
      };
    },
    staleTime: 5 * 60 * 1000,
    gcTime: 15 * 60 * 1000,
  });

  // Instant in-memory composition of all requests with employee names and departments
  const allRequests = useMemo(() => {
    const masterDbMap = dbEmployeesMap || new Map<string, any>();
    const empMap = new Map<string, any>();
    const empCodeToDeptNameMap = new Map<string, string>();
    const vendorEmpMap = new Map<string, any>();

    const deptIdToNameMap = new Map<string, string>();
    if (dbDepts) {
      dbDepts.forEach((d: any) => {
        if (d.department_id) deptIdToNameMap.set(String(d.department_id), d.department_name);
      });
    }

    if (dbEmpCodes) {
      dbEmpCodes.forEach((ec: any) => {
        if (ec.emp_code && ec.department_id) {
          const dName = deptIdToNameMap.get(String(ec.department_id));
          if (dName) empCodeToDeptNameMap.set(String(ec.emp_code).toUpperCase(), dName);
        }
      });
    }

    const vList = vEmpsResp?.data || vEmpsResp || [];
    if (Array.isArray(vList)) {
      vList.forEach((ve: any) => {
        const code = String(ve.emp_code || ve.id || "").toUpperCase();
        if (code) {
          const vName = ve.first_name ? `${ve.first_name} ${ve.last_name || ''}`.trim() : (ve.full_name || ve.nickname);
          const vDept = ve.department?.dept_name || ve.dept_name || ve.department_name || (typeof ve.department === 'string' ? ve.department : undefined);
          const vDesig = ve.position_name || ve.position?.position_name || ve.designation || ve.job_title;

          vendorEmpMap.set(code, {
            vendor_name: vName,
            dept_name: vDept,
            position_name: vDesig,
            ...ve
          });
        }
      });
    }



    const getEmpName = (code: string, fallbackName?: string) => {
      const cleanCode = String(code || "").toUpperCase();
      const dbEmp = getDatabaseEmployee(masterDbMap, cleanCode);
      if (dbEmp?.name && dbEmp.name.trim() !== "" && dbEmp.name !== "—") return dbEmp.name;

      const emp = empMap.get(cleanCode) || vendorEmpMap.get(cleanCode);
      if (emp?.vendor_name && emp.vendor_name !== code) return emp.vendor_name;
      if (emp?.first_name) return `${emp.first_name} ${emp.last_name || ''}`.trim();
      if (emp?.full_name && emp.full_name !== code) return emp.full_name;
      if (fallbackName && fallbackName !== code && fallbackName.trim() !== "") return fallbackName;
      return code || "Employee";
    };

    const getDept = (code: string, fallback?: string) => {
      const cleanCode = String(code || "").trim();
      const upperCode = cleanCode.toUpperCase();

      const dbEmp = getDatabaseEmployee(masterDbMap, cleanCode);
      if (dbEmp?.department && dbEmp.department.trim() !== "" && dbEmp.department !== "—") {
        return dbEmp.department;
      }

      const fromEmpCode = empCodeToDeptNameMap.get(upperCode);
      if (fromEmpCode && fromEmpCode.trim() !== "" && fromEmpCode !== "—") return fromEmpCode;

      const vEmp = vendorEmpMap.get(upperCode);
      const vDept = vEmp?.dept_name || vEmp?.department?.dept_name || vEmp?.department?.name || (typeof vEmp?.department === 'string' ? vEmp.department : undefined);
      if (vDept && vDept.trim() !== "" && vDept !== "—") return vDept;

      const emp = empMap.get(upperCode);
      const val = emp?.dept_name || emp?.department?.dept_name || emp?.department?.name || (typeof emp?.department === 'string' ? emp.department : undefined);
      if (val && val.trim() !== "" && val !== "—") return val;

      if (fallback && fallback.trim() !== "" && fallback !== "—") return fallback;
      return "Staff";
    };

    const getDesig = (code: string, fallback?: string) => {
      const cleanCode = String(code || "").trim();
      const upperCode = cleanCode.toUpperCase();

      const dbEmp = getDatabaseEmployee(masterDbMap, cleanCode);
      if (dbEmp?.designation && dbEmp.designation.trim() !== "" && dbEmp.designation !== "—") {
        return dbEmp.designation;
      }

      const vEmp = vendorEmpMap.get(upperCode);
      const vDesig = vEmp?.position_name || vEmp?.designation || vEmp?.job_title || vEmp?.position?.position_name;
      if (vDesig && vDesig.trim() !== "" && vDesig !== "—") return vDesig;

      const emp = empMap.get(upperCode);
      const val = emp?.position_name || emp?.designation || emp?.job_title || emp?.position?.position_name;
      if (val && val.trim() !== "" && val !== "—") return val;
      if (fallback && fallback.trim() !== "" && fallback !== "—") return fallback;
      return "—";
    };

    const formatTimeOnly = (val: string | null | undefined) => {
      if (!val || val === "—") return "—";
      const str = String(val).trim();
      if (str.includes("AM") || str.includes("PM") || str.includes("am") || str.includes("pm")) {
        const match = str.match(/(?:T|\s|^)?(\d{1,2})[:.](\d{2})(?:[:.]\d{2})?\s*(am|pm)/i);
        if (match) {
          let h = parseInt(match[1], 10);
          const m = match[2];
          const period = match[3].toUpperCase();
          if (h > 12) h = h % 12 || 12;
          return `${String(h).padStart(2, "0")}:${m} ${period}`;
        }
        return str.toUpperCase();
      }
      const match = str.match(/(?:T|\s|^)(\d{1,2})[:.](\d{2})/);
      if (match) {
        let h = parseInt(match[1], 10);
        const m = match[2];
        const period = h >= 12 ? "PM" : "AM";
        h = h % 12 || 12;
        return `${String(h).padStart(2, "0")}:${m} ${period}`;
      }
      return str;
    };

    const formatDateTime = (val: string | null | undefined, defaultDate?: string | null) => {
      if (!val || val === "—" || val.trim() === "") return "—";
      const str = String(val).trim();

      // Extract date part (YYYY-MM-DD or DD-MM-YYYY or DD/MM/YYYY) literally
      let dateFormatted: string | null = null;
      const dateMatch = str.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
      if (dateMatch) {
        const y = dateMatch[1];
        const m = dateMatch[2].padStart(2, "0");
        const d = dateMatch[3].padStart(2, "0");
        dateFormatted = `${d}/${m}/${y}`;
      } else if (/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/.test(str)) {
        const dmyMatch = str.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
        if (dmyMatch) {
          const d = dmyMatch[1].padStart(2, "0");
          const m = dmyMatch[2].padStart(2, "0");
          const y = dmyMatch[3];
          dateFormatted = `${d}/${m}/${y}`;
        }
      }

      // If no date found in string, use defaultDate if available
      if (!dateFormatted && defaultDate && defaultDate !== "—") {
        const defMatch = String(defaultDate).trim().match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
        if (defMatch) {
          const y = defMatch[1];
          const m = defMatch[2].padStart(2, "0");
          const d = defMatch[3].padStart(2, "0");
          dateFormatted = `${d}/${m}/${y}`;
        } else {
          dateFormatted = String(defaultDate).split("T")[0];
        }
      }

      // Extract time part literally (without UTC shifting)
      const timeFormatted = formatTimeOnly(str);

      if (timeFormatted && timeFormatted !== "—") {
        if (dateFormatted) {
          return `${dateFormatted} ${timeFormatted}`;
        }
        return timeFormatted;
      }

      if (dateFormatted) {
        return dateFormatted;
      }

      return str;
    };

    const mappedL = (rawApprovalRequests.leaves || []).map((l: any) => {
      const isHalfDay = l.days === 0.5 || String(l.reason || '').includes('[Half Day]');
      const baseType = l.type?.name || 'Leave';
      return {
        id: l.id,
        table: 'hr_leave_requests',
        name: getEmpName(l.employee_id),
        emp: l.employee_id,
        dept: getDept(l.employee_id, l.department || l.dept_name),
        desig: getDesig(l.employee_id, l.designation || l.desig),
        type: 'Leave',
        subType: isHalfDay ? `Half Day - ${baseType}` : baseType,
        details: `${l.start_date.split('T')[0]} to ${l.end_date.split('T')[0]} (${l.days} days)`,
        startDate: l.start_date,
        endDate: l.end_date,
        days: l.days,
        reason: l.reason,
        status: l.status,
        attachment_url: l.attachment_url,
        created: l.created_at,
        approved_at: l.approved_at
      };
    });

    const mappedP = (rawApprovalRequests.perms || []).map((p: any) => ({
      id: p.id,
      table: 'hr_permission_requests',
      name: getEmpName(p.employee_id),
      emp: p.employee_id,
      dept: getDept(p.employee_id, p.department || p.dept_name),
      desig: getDesig(p.employee_id, p.designation || p.desig),
      type: 'Permission',
      subType: 'Permission',
      details: `${p.perm_date} | ${p.from_time ? p.from_time.slice(0, 5) : ''}-${p.to_time ? p.to_time.slice(0, 5) : ''}`,
      perm_date: p.perm_date,
      from_time: p.from_time,
      to_time: p.to_time,
      reason: p.reason,
      status: p.status,
      created: p.created_at,
      approved_at: p.approved_at
    }));

    const mappedO = (rawApprovalRequests.ods || []).map((o: any) => {
      const isHalfDay = String(o.purpose || '').includes('[Half Day]');
      return {
        id: o.id,
        table: 'hr_od_requests',
        name: getEmpName(o.employee_id),
        emp: o.employee_id,
        dept: getDept(o.employee_id, o.department || o.dept_name),
        desig: getDesig(o.employee_id, o.designation || o.desig),
        type: 'On Duty',
        subType: isHalfDay ? 'Half Day - On Duty' : 'On Duty',
        details: `${o.od_date} @ ${o.location}`,
        od_date: o.od_date,
        location: o.location,
        reason: o.purpose,
        status: o.status,
        created: o.created_at,
        approved_at: o.approved_at
      };
    });

    const mappedM = (rawApprovalRequests.missingPunches || []).map((m: any) => {
      const actualIn = formatDateTime(m.actual_check_in, m.request_date);
      const actualOut = formatDateTime(m.actual_check_out, m.request_date);
      const missingIn = formatDateTime(m.missing_check_in, m.request_date);
      const missingOut = formatDateTime(m.missing_check_out, m.request_date);
      const actualStr = (actualIn && actualIn !== "—" && actualOut && actualOut !== "—")
        ? `${actualIn} - ${actualOut}`
        : (actualIn && actualIn !== "—") ? `${actualIn} - —` : (actualOut && actualOut !== "—") ? `— - ${actualOut}` : "—";
      const missingStr = (missingIn && missingIn !== "—" && missingOut && missingOut !== "—")
        ? `${missingIn} - ${missingOut}`
        : (missingIn && missingIn !== "—") ? `${missingIn} - —` : (missingOut && missingOut !== "—") ? `— - ${missingOut}` : "—";

      return {
        id: m.id,
        table: 'hr_missing_punch_requests',
        name: getEmpName(m.employee_id, m.employee_name),
        emp: m.employee_id,
        dept: getDept(m.employee_id, m.department || m.dept_name),
        desig: getDesig(m.employee_id, m.designation || m.desig),
        request_date: m.request_date,
        actual_in: actualIn,
        actual_out: actualOut,
        missing_in: missingIn,
        missing_out: missingOut,
        actual_punches: actualStr,
        missing_punches: missingStr,
        type: 'Punches',
        subType: 'Punch Request',
        details: m.request_date,
        reason: m.reason,
        status: m.status,
        created: m.created_at,
        approved_at: m.approved_at
      };
    });

    return [...mappedL, ...mappedP, ...mappedO, ...mappedM].sort((a, b) => new Date(b.created).getTime() - new Date(a.created).getTime());
  }, [rawApprovalRequests, dbEmployeesMap, vEmpsResp, dbDepts, dbEmpCodes]);

  const updateStatus = useMutation({
    mutationFn: async ({ id, table, status }: { id: string, table: string, status: string }) => {
      const { error } = await supabase.from(table as any).update({
        status,
        approved_at: new Date().toISOString()
      }).eq("id", id);
      if (error) throw error;
    },
    onMutate: async ({ id, status }) => {
      await qc.cancelQueries({ queryKey: ["hr_all_approvals_data"] });
      const previousData = qc.getQueryData(["hr_all_approvals_data"]);
      qc.setQueryData(["hr_all_approvals_data"], (old: any) => {
        if (!Array.isArray(old)) return old;
        return old.map((r: any) => (r.id === id ? { ...r, status, approved_at: new Date().toISOString() } : r));
      });
      return { previousData };
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["hr_all_approvals_data"] });
      qc.invalidateQueries({ queryKey: ["pending_approvals_count"] });
      qc.invalidateQueries({ queryKey: ["hr_approvals_dashboard_counts"] });
      qc.invalidateQueries({ queryKey: ["hr_approvals_calendar"] });
      toast.success("Request status updated successfully.");
    },
    onError: (err: any, _vars, context) => {
      if (context?.previousData) {
        qc.setQueryData(["hr_all_approvals_data"], context.previousData);
      }
      toast.error(err.message || "Failed to update status");
    }
  });

  const [approvalTab, setApprovalTab] = useState<'pending' | 'history'>('pending');
  const [colState, setColState] = useState<ColumnFilterState>(emptyColumnFilterState);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(1000000);

  useEffect(() => {
    setPage(1);
  }, [filter, approvalTab, searchEmp, searchDept, dateRange, colState]);

  // Filter application
  const filteredAll = useMemo(() => {
    return allRequests.filter((r: any) => {
      if (r.type !== filter) return false;

      // Search Emp Code / Name
      if (searchEmp.trim()) {
        const term = searchEmp.toLowerCase();
        const empMatch = r.emp?.toLowerCase().includes(term) || r.name?.toLowerCase().includes(term);
        if (!empMatch) return false;
      }

      // Search Department
      if (searchDept.trim()) {
        const term = searchDept.toLowerCase();
        const deptMatch = r.dept?.toLowerCase().includes(term);
        if (!deptMatch) return false;
      }

      // Date Range Filter (applies if dateRange is selected)
      if (dateRange?.from || dateRange?.to) {
        const fromStr = dateRange?.from ? format(dateRange.from, "yyyy-MM-dd") : null;
        const toStr = dateRange?.to ? format(dateRange.to, "yyyy-MM-dd") : null;

        const rawDate = r.request_date || r.perm_date || r.od_date || r.startDate || r.created;
        const sDate = rawDate ? String(rawDate).split("T")[0] : null;
        const eDate = r.endDate ? String(r.endDate).split("T")[0] : sDate;
        const createdDate = r.created ? String(r.created).split("T")[0] : null;

        if (fromStr && toStr) {
          const createdInRange = createdDate && createdDate >= fromStr && createdDate <= toStr;
          const dateOverlaps = sDate && eDate && sDate <= toStr && eDate >= fromStr;
          if (!createdInRange && !dateOverlaps) return false;
        } else if (fromStr) {
          if (eDate && eDate < fromStr) return false;
        } else if (toStr) {
          if (sDate && sDate > toStr) return false;
        }
      }

      return true;
    });
  }, [allRequests, filter, dateRange, searchEmp, searchDept]);

  const pendingList = useMemo(() => filteredAll.filter((r: any) => r.status === "pending"), [filteredAll]);
  const historyList = useMemo(() => filteredAll.filter((r: any) => r.status !== "pending"), [filteredAll]);

  const activeList = approvalTab === "pending" ? pendingList : historyList;
  const filteredActiveList = useMemo(() => applyColumnFilters(activeList, colState), [activeList, colState]);
  const totalPages = Math.max(1, Math.ceil(filteredActiveList.length / pageSize));
  const paginatedList = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filteredActiveList.slice(start, start + pageSize);
  }, [filteredActiveList, page, pageSize]);

  return (
    <div className="space-y-4 animate-in fade-in slide-in-from-bottom-2 duration-300">
      {/* Filter Toolbar with Pending/History Switcher */}
      <div className="bg-card border border-border rounded-lg p-2.5 sm:p-3 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 flex-wrap flex-1">
          {/* Switch Tab Options: Pending Approvals vs Approval History */}
          <div data-tour="approvals-tabs" className="flex items-center bg-muted/80 p-0.5 rounded-md border border-border/70 shrink-0">
            <button
              type="button"
              onClick={() => setApprovalTab("pending")}
              className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-all cursor-pointer ${
                approvalTab === "pending"
                  ? "bg-background text-amber-600 dark:text-amber-400 shadow-xs border border-border/40 font-bold"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              <span>Pending Approvals</span>
              <span className="ml-1 rounded-full bg-amber-500/20 text-amber-700 dark:text-amber-300 px-1.5 py-0.2 text-[10px] font-bold">
                {pendingList.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setApprovalTab("history")}
              className={`flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-all cursor-pointer ${
                approvalTab === "history"
                  ? "bg-background text-emerald-600 dark:text-emerald-400 shadow-xs border border-border/40 font-bold"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Approval History</span>
              <span className="ml-1 rounded-full bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 px-1.5 py-0.2 text-[10px] font-bold">
                {historyList.length}
              </span>
            </button>
          </div>

          {/* Date Picker */}
          <div className="flex items-center gap-1">
            <DateRangePicker date={dateRange} setDate={setDateRange} className="w-48 sm:w-56" />
            {dateRange && (
              <Button variant="ghost" size="sm" onClick={() => setDateRange(undefined)} className="h-8 text-xs text-muted-foreground hover:text-foreground shrink-0 px-2 cursor-pointer">
                Clear Date
              </Button>
            )}
          </div>

          {/* Search Emp */}
          <Input
            placeholder="Search by Emp Code / Name..."
            value={searchEmp}
            onChange={(e) => setSearchEmp(e.target.value)}
            className="w-full sm:w-52 text-xs h-8"
          />

          {/* Search Dept */}
          <Input
            placeholder="Search by Department..."
            value={searchDept}
            onChange={(e) => setSearchDept(e.target.value)}
            className="w-full sm:w-44 text-xs h-8"
          />
        </div>

        {/* Right Counter */}
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-xs font-semibold text-muted-foreground">
            Total {approvalTab === "pending" ? "Pending" : "History"}: <span className="font-bold text-foreground">{activeList.length}</span>
          </span>
        </div>
      </div>

      {/* Active Table */}
      <div className="bg-card border border-border rounded-lg p-4 shadow-xs space-y-3">
        <div className="flex items-center justify-between">
          <h3 className={`font-semibold text-sm flex items-center gap-2 ${approvalTab === "pending" ? "text-amber-600 dark:text-amber-400" : "text-emerald-600 dark:text-emerald-400"}`}>
            {approvalTab === "pending" ? <Clock className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4" />}
            <span>{filter === 'On Duty' ? 'OD' : filter} - {approvalTab === "pending" ? "Pending Approvals" : "Approval History"} ({activeList.length})</span>
          </h3>
        </div>

        {renderTable({
          filter,
          list: paginatedList,
          fullList: activeList,
          colState,
          setColState,
          startIndex: (page - 1) * pageSize,
          isLoading,
          isPendingTable: approvalTab === "pending",
          onApprove: (id, table) => updateStatus.mutate({ id, table, status: 'approved' }),
          onReject: (id, table) => updateStatus.mutate({ id, table, status: 'rejected' }),
          onViewProof: (url) => setViewDocUrl(url),
          onViewReason: (title, reason) => setViewReason({ title, reason })
        })}

        {/* Pagination Controls */}
        {activeList.length > 0 && (
          <div style={{ display: "none" }} className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-3 border-t border-border text-xs text-muted-foreground">
            <div className="flex items-center gap-2">
              <span>Rows per page:</span>
              <select
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setPage(1);
                }}
                className="bg-background border border-border rounded px-2 py-1 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
              >
                <option value={10}>10</option>
                <option value={25}>25</option>
                <option value={50}>50</option>
                <option value={100}>100</option>
                <option value={99999}>All</option>
              </select>
              <span className="ml-2">
                Showing {activeList.length === 0 ? 0 : (page - 1) * pageSize + 1} to{" "}
                {Math.min(page * pageSize, activeList.length)} of {activeList.length}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page <= 1}
                className="h-7 px-2.5 text-xs"
              >
                <ChevronLeft className="w-3.5 h-3.5 mr-0.5" /> Previous
              </Button>
              <span className="px-2 font-medium text-foreground">
                Page {page} of {totalPages}
              </span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page >= totalPages}
                className="h-7 px-2.5 text-xs"
              >
                Next <ChevronRight className="w-3.5 h-3.5 ml-0.5" />
              </Button>
            </div>
          </div>
        )}
      </div>

      <Dialog open={!!viewReason} onOpenChange={(open) => !open && setViewReason(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-sm font-semibold">{viewReason?.title || "Request Reason"}</DialogTitle>
          </DialogHeader>
          <div className="p-3 bg-muted/40 rounded-md border border-border text-sm leading-relaxed whitespace-pre-wrap max-h-[300px] overflow-y-auto">
            {viewReason?.reason || "No reason provided."}
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setViewReason(null)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!viewDocUrl} onOpenChange={(open) => !open && setViewDocUrl(null)}>
        <DialogContent className="max-w-3xl flex flex-col p-4 bg-card">
          <DialogHeader className="shrink-0 mb-2">
            <DialogTitle>Proof Document</DialogTitle>
          </DialogHeader>
          <div className="bg-muted/10 rounded-md overflow-hidden flex items-center justify-center border border-border min-h-[300px] max-h-[75vh]">
            {viewDocUrl ? (
              <img src={viewDocUrl} alt="Proof" className="max-w-full max-h-[70vh] object-contain rounded-sm" />
            ) : null}
          </div>
          <DialogFooter className="mt-2">
            <Button variant="outline" size="sm" onClick={() => setViewDocUrl(null)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function renderTable({
  filter,
  list,
  fullList = [],
  colState,
  setColState,
  startIndex = 0,
  isLoading,
  isPendingTable,
  onApprove,
  onReject,
  onViewProof,
  onViewReason
}: {
  filter: string;
  list: any[];
  fullList?: any[];
  colState: ColumnFilterState;
  setColState: React.Dispatch<React.SetStateAction<ColumnFilterState>>;
  startIndex?: number;
  isLoading: boolean;
  isPendingTable: boolean;
  onApprove: (id: string, table: string) => void;
  onReject: (id: string, table: string) => void;
  onViewProof: (url: string) => void;
  onViewReason: (title: string, reason: string) => void;
}) {
  const formatApprovalDate = (val: string | null | undefined) => {
    if (!val || val === "—") return "—";
    try {
      const d = new Date(val);
      if (isNaN(d.getTime())) return String(val).split("T")[0];
      return format(d, "dd MMM yyyy, hh:mm a");
    } catch (e) {
      return String(val);
    }
  };

  const renderStatusBadge = (status: string) => {
    const s = String(status || "").toLowerCase();
    if (s === "approved") {
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded text-xs font-semibold bg-emerald-600 text-white shadow-xs">
          Approved
        </span>
      );
    }
    if (s === "rejected") {
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded text-xs font-semibold bg-rose-600 text-white shadow-xs">
          Rejected
        </span>
      );
    }
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded text-xs font-semibold bg-amber-500 text-white shadow-xs">
        {status}
      </span>
    );
  };

  const renderActionButtons = (r: any) => (
    <div className="flex items-center gap-1.5 justify-end whitespace-nowrap">
      <Button
        size="sm"
        variant="outline"
        onClick={() => onApprove(r.id, r.table)}
        className="h-7 px-2.5 text-xs bg-white hover:bg-emerald-50 dark:bg-zinc-900 dark:hover:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 border border-emerald-500/50 hover:border-emerald-600 font-semibold gap-1 cursor-pointer shadow-xs"
        title="Approve"
      >
        <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
        Approve
      </Button>
      <Button
        size="sm"
        variant="outline"
        onClick={() => onReject(r.id, r.table)}
        className="h-7 px-2.5 text-xs bg-white hover:bg-rose-50 dark:bg-zinc-900 dark:hover:bg-rose-950/40 text-rose-600 dark:text-rose-400 border border-rose-500/50 hover:border-rose-600 font-semibold gap-1 cursor-pointer shadow-xs"
        title="Reject"
      >
        <X className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
        Reject
      </Button>
    </div>
  );

  if (filter === 'Leave') {
    return (
      <div className="overflow-x-auto max-h-[500px] overflow-y-auto border border-border rounded-md relative shadow-xs">
        <table className="w-full text-[13px] border-separate border-spacing-0 bg-card">
          <thead className="bg-muted sticky top-0 z-20">
            <tr className="text-[11px] uppercase tracking-wider font-bold text-black dark:text-white text-left">
              <th className="sticky top-0 left-0 z-30 bg-muted px-3 py-2.5 text-center w-[56px] min-w-[56px] max-w-[56px] border-b border-r border-border font-bold text-black dark:text-white whitespace-nowrap">
                S.No
              </th>
              <th className="sticky top-0 left-[56px] z-30 bg-muted px-3 py-2.5 w-[110px] min-w-[110px] max-w-[110px] border-b border-r border-border font-bold text-black dark:text-white whitespace-nowrap">
                <ColumnFilterHeader columnKey="emp" label="Emp Code" state={colState} onStateChange={setColState} data={fullList} className="font-bold text-black dark:text-white whitespace-nowrap" />
              </th>
              <th className="sticky top-0 left-[166px] z-30 bg-muted px-3 py-2.5 w-[170px] min-w-[170px] max-w-[170px] border-b border-r border-border font-bold text-black dark:text-white whitespace-nowrap">
                <ColumnFilterHeader columnKey="name" label="Emp Name" state={colState} onStateChange={setColState} data={fullList} className="font-bold text-black dark:text-white whitespace-nowrap" />
              </th>
              <th className="sticky top-0 left-[336px] z-30 bg-muted px-3 py-2.5 w-[150px] min-w-[150px] max-w-[150px] border-b border-border font-bold text-black dark:text-white whitespace-nowrap">
                <ColumnFilterHeader columnKey="dept" label="Department" state={colState} onStateChange={setColState} data={fullList} className="font-bold text-black dark:text-white whitespace-nowrap" />
              </th>
              <th className="px-3 py-2.5 bg-muted border-b border-r border-border font-bold text-black dark:text-white whitespace-nowrap">
                <ColumnFilterHeader columnKey="desig" label="Designation" state={colState} onStateChange={setColState} data={fullList} className="font-bold text-black dark:text-white whitespace-nowrap" />
              </th>
              <th className="px-3 py-2.5 bg-muted border-b border-r border-border font-bold text-black dark:text-white whitespace-nowrap">
                <ColumnFilterHeader columnKey="subType" label="Type" state={colState} onStateChange={setColState} data={fullList} className="font-bold text-black dark:text-white whitespace-nowrap" />
              </th>
              <th className="px-3 py-2.5 bg-muted border-b border-r border-border font-bold text-black dark:text-white whitespace-nowrap">
                <ColumnFilterHeader columnKey="details" label={isPendingTable ? "Duration" : "Date / Duration"} state={colState} onStateChange={setColState} data={fullList} className="font-bold text-black dark:text-white whitespace-nowrap" />
              </th>
              <th className="px-3 py-2.5 bg-muted border-b border-r border-border font-bold text-black dark:text-white whitespace-nowrap">
                <ColumnFilterHeader columnKey="created" label="Applied Date" state={colState} onStateChange={setColState} data={fullList} className="font-bold text-black dark:text-white whitespace-nowrap" />
              </th>
              <th className="px-3 py-2.5 bg-muted border-b border-r border-border font-bold text-black dark:text-white whitespace-nowrap">
                <ColumnFilterHeader columnKey="approved_at" label="Approved Date" state={colState} onStateChange={setColState} data={fullList} className="font-bold text-black dark:text-white whitespace-nowrap" />
              </th>
              <th className="px-3 py-2.5 bg-muted border-b border-r border-border font-bold text-black dark:text-white whitespace-nowrap">
                <ColumnFilterHeader columnKey="reason" label="Reason" state={colState} onStateChange={setColState} data={fullList} className="font-bold text-black dark:text-white whitespace-nowrap" />
              </th>
              <th className="px-3 py-2.5 bg-muted border-b border-r border-border font-bold text-black dark:text-white whitespace-nowrap">Proof</th>
              <th className="px-3 py-2.5 text-right bg-muted border-b border-border font-bold text-black dark:text-white whitespace-nowrap">{isPendingTable ? "Action" : "Status"}</th>
            </tr>
          </thead>
          <tbody className="bg-card">
            {isLoading ? (
              <tr><td colSpan={12} className="text-center py-6 text-muted-foreground">Loading...</td></tr>
            ) : list.length === 0 ? (
              <tr><td colSpan={12} className="text-center py-6 text-muted-foreground bg-muted/5">No {isPendingTable ? "pending" : "history"} leave requests found.</td></tr>
            ) : (
              list.map((r: any, idx: number) => (
                <tr key={r.id} className="group border-b border-border/60 hover:bg-muted/40 transition-colors">
                  <td className="sticky left-0 z-10 bg-white dark:bg-zinc-950 group-hover:bg-slate-50 dark:group-hover:bg-zinc-900 transition-colors px-3 py-2.5 text-center mono text-muted-foreground w-[56px] min-w-[56px] max-w-[56px] border-b border-r border-border/40 whitespace-nowrap">{startIndex + idx + 1}</td>
                  <td className="sticky left-[56px] z-10 bg-white dark:bg-zinc-950 group-hover:bg-slate-50 dark:group-hover:bg-zinc-900 transition-colors px-3 py-2.5 mono text-primary font-semibold w-[110px] min-w-[110px] max-w-[110px] border-b border-r border-border/40 whitespace-nowrap">{r.emp}</td>
                  <td className="sticky left-[166px] z-10 bg-white dark:bg-zinc-950 group-hover:bg-slate-50 dark:group-hover:bg-zinc-900 transition-colors px-3 py-2.5 font-medium w-[170px] min-w-[170px] max-w-[170px] border-b border-r border-border/40 whitespace-nowrap">{r.name}</td>
                  <td className="sticky left-[336px] z-10 bg-white dark:bg-zinc-950 group-hover:bg-slate-50 dark:group-hover:bg-zinc-900 transition-colors px-3 py-2.5 text-muted-foreground w-[150px] min-w-[150px] max-w-[150px] border-b border-border/40 whitespace-nowrap">{r.dept}</td>
                  <td className="px-3 py-2.5 text-muted-foreground whitespace-nowrap border-b border-r border-border/40">{r.desig}</td>
                  <td className="px-3 py-2.5 text-muted-foreground whitespace-nowrap border-b border-r border-border/40">{r.subType}</td>
                  <td className="px-3 py-2.5 mono whitespace-nowrap border-b border-r border-border/40">{r.details}</td>
                  <td className="px-3 py-2.5 mono text-xs text-muted-foreground whitespace-nowrap border-b border-r border-border/40">{formatApprovalDate(r.created)}</td>
                  <td className="px-3 py-2.5 mono text-xs text-muted-foreground whitespace-nowrap border-b border-r border-border/40">{formatApprovalDate(r.approved_at)}</td>
                  <td
                    className="px-3 py-2.5 text-muted-foreground max-w-[180px] truncate cursor-pointer hover:text-primary hover:underline transition-colors border-b border-r border-border/40"
                    title="Click to view full reason"
                    onClick={() => onViewReason(`${r.name} (${r.emp}) - ${r.subType || r.type} Reason`, formatCompOffReasonText(r.reason) || "No reason provided.")}
                  >
                    {formatCompOffReasonText(r.reason)}
                  </td>
                  <td className="px-3 py-2.5 border-b border-r border-border/40 whitespace-nowrap">
                    {r.attachment_url ? (
                      <button type="button" onClick={() => onViewProof(r.attachment_url)} className="text-blue-500 hover:underline text-xs flex items-center gap-1 cursor-pointer"><Upload className="w-3 h-3" /> View</button>
                    ) : <span className="text-muted-foreground text-xs">—</span>}
                  </td>
                  <td className="px-3 py-2.5 text-right border-b border-border/40 whitespace-nowrap">
                    {isPendingTable ? renderActionButtons(r) : renderStatusBadge(r.status)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    );
  }

  if (filter === 'Permission') {
    return (
      <div className="overflow-x-auto max-h-[500px] overflow-y-auto border border-border rounded-md relative shadow-xs">
        <table className="w-full text-[13px] border-separate border-spacing-0 bg-card">
          <thead className="bg-muted sticky top-0 z-20">
            <tr className="text-[11px] uppercase tracking-wider font-bold text-black dark:text-white text-left">
              <th className="sticky top-0 left-0 z-30 bg-muted px-3 py-2.5 text-center w-[56px] min-w-[56px] max-w-[56px] border-b border-r border-border font-bold text-black dark:text-white whitespace-nowrap">
                S.No
              </th>
              <th className="sticky top-0 left-[56px] z-30 bg-muted px-3 py-2.5 w-[110px] min-w-[110px] max-w-[110px] border-b border-r border-border font-bold text-black dark:text-white whitespace-nowrap">
                <ColumnFilterHeader columnKey="emp" label="Emp Code" state={colState} onStateChange={setColState} data={fullList} className="font-bold text-black dark:text-white whitespace-nowrap" />
              </th>
              <th className="sticky top-0 left-[166px] z-30 bg-muted px-3 py-2.5 w-[170px] min-w-[170px] max-w-[170px] border-b border-r border-border font-bold text-black dark:text-white whitespace-nowrap">
                <ColumnFilterHeader columnKey="name" label="Emp Name" state={colState} onStateChange={setColState} data={fullList} className="font-bold text-black dark:text-white whitespace-nowrap" />
              </th>
              <th className="sticky top-0 left-[336px] z-30 bg-muted px-3 py-2.5 w-[150px] min-w-[150px] max-w-[150px] border-b border-border font-bold text-black dark:text-white whitespace-nowrap">
                <ColumnFilterHeader columnKey="dept" label="Department" state={colState} onStateChange={setColState} data={fullList} className="font-bold text-black dark:text-white whitespace-nowrap" />
              </th>
              <th className="px-3 py-2.5 bg-muted border-b border-r border-border font-bold text-black dark:text-white whitespace-nowrap">
                <ColumnFilterHeader columnKey="desig" label="Designation" state={colState} onStateChange={setColState} data={fullList} className="font-bold text-black dark:text-white whitespace-nowrap" />
              </th>
              <th className="px-3 py-2.5 bg-muted border-b border-r border-border font-bold text-black dark:text-white whitespace-nowrap">
                <ColumnFilterHeader columnKey="subType" label="Type" state={colState} onStateChange={setColState} data={fullList} className="font-bold text-black dark:text-white whitespace-nowrap" />
              </th>
              <th className="px-3 py-2.5 bg-muted border-b border-r border-border font-bold text-black dark:text-white whitespace-nowrap">
                <ColumnFilterHeader columnKey="details" label={isPendingTable ? "Date & Time" : "Date / Duration"} state={colState} onStateChange={setColState} data={fullList} className="font-bold text-black dark:text-white whitespace-nowrap" />
              </th>
              <th className="px-3 py-2.5 bg-muted border-b border-r border-border font-bold text-black dark:text-white whitespace-nowrap">
                <ColumnFilterHeader columnKey="created" label="Applied Date" state={colState} onStateChange={setColState} data={fullList} className="font-bold text-black dark:text-white whitespace-nowrap" />
              </th>
              <th className="px-3 py-2.5 bg-muted border-b border-r border-border font-bold text-black dark:text-white whitespace-nowrap">
                <ColumnFilterHeader columnKey="approved_at" label="Approved Date" state={colState} onStateChange={setColState} data={fullList} className="font-bold text-black dark:text-white whitespace-nowrap" />
              </th>
              <th className="px-3 py-2.5 bg-muted border-b border-r border-border font-bold text-black dark:text-white whitespace-nowrap">
                <ColumnFilterHeader columnKey="reason" label="Reason" state={colState} onStateChange={setColState} data={fullList} className="font-bold text-black dark:text-white whitespace-nowrap" />
              </th>
              <th className="px-3 py-2.5 text-right bg-muted border-b border-border font-bold text-black dark:text-white whitespace-nowrap">{isPendingTable ? "Action" : "Status"}</th>
            </tr>
          </thead>
          <tbody className="bg-card">
            {isLoading ? (
              <tr><td colSpan={11} className="text-center py-6 text-muted-foreground">Loading...</td></tr>
            ) : list.length === 0 ? (
              <tr><td colSpan={11} className="text-center py-6 text-muted-foreground bg-muted/5">No {isPendingTable ? "pending" : "history"} permission requests found.</td></tr>
            ) : (
              list.map((r: any, idx: number) => (
                <tr key={r.id} className="group border-b border-border/60 hover:bg-muted/40 transition-colors">
                  <td className="sticky left-0 z-10 bg-white dark:bg-zinc-950 group-hover:bg-slate-50 dark:group-hover:bg-zinc-900 transition-colors px-3 py-2.5 text-center mono text-muted-foreground w-[56px] min-w-[56px] max-w-[56px] border-b border-r border-border/40 whitespace-nowrap">{startIndex + idx + 1}</td>
                  <td className="sticky left-[56px] z-10 bg-white dark:bg-zinc-950 group-hover:bg-slate-50 dark:group-hover:bg-zinc-900 transition-colors px-3 py-2.5 mono text-primary font-semibold w-[110px] min-w-[110px] max-w-[110px] border-b border-r border-border/40 whitespace-nowrap">{r.emp}</td>
                  <td className="sticky left-[166px] z-10 bg-white dark:bg-zinc-950 group-hover:bg-slate-50 dark:group-hover:bg-zinc-900 transition-colors px-3 py-2.5 font-medium w-[170px] min-w-[170px] max-w-[170px] border-b border-r border-border/40 whitespace-nowrap">{r.name}</td>
                  <td className="sticky left-[336px] z-10 bg-white dark:bg-zinc-950 group-hover:bg-slate-50 dark:group-hover:bg-zinc-900 transition-colors px-3 py-2.5 text-muted-foreground w-[150px] min-w-[150px] max-w-[150px] border-b border-border/40 whitespace-nowrap">{r.dept}</td>
                  <td className="px-3 py-2.5 text-muted-foreground whitespace-nowrap border-b border-r border-border/40">{r.desig}</td>
                  <td className="px-3 py-2.5 text-muted-foreground whitespace-nowrap border-b border-r border-border/40">{r.subType}</td>
                  <td className="px-3 py-2.5 mono whitespace-nowrap border-b border-r border-border/40">{r.details}</td>
                  <td className="px-3 py-2.5 mono text-xs text-muted-foreground whitespace-nowrap border-b border-r border-border/40">{formatApprovalDate(r.created)}</td>
                  <td className="px-3 py-2.5 mono text-xs text-muted-foreground whitespace-nowrap border-b border-r border-border/40">{formatApprovalDate(r.approved_at)}</td>
                  <td
                    className="px-3 py-2.5 text-muted-foreground max-w-[180px] truncate cursor-pointer hover:text-primary hover:underline transition-colors border-b border-r border-border/40"
                    title="Click to view full reason"
                    onClick={() => onViewReason(`${r.name} (${r.emp}) - Permission Reason`, r.reason || "No reason provided.")}
                  >
                    {r.reason || "—"}
                  </td>
                  <td className="px-3 py-2.5 text-right border-b border-border/40 whitespace-nowrap">
                    {isPendingTable ? renderActionButtons(r) : renderStatusBadge(r.status)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    );
  }

  if (filter === 'On Duty') {
    return (
      <div className="overflow-x-auto max-h-[500px] overflow-y-auto border border-border rounded-md relative shadow-xs">
        <table className="w-full text-[13px] border-separate border-spacing-0 bg-card">
          <thead className="bg-muted sticky top-0 z-20">
            <tr className="text-[11px] uppercase tracking-wider font-bold text-black dark:text-white text-left">
              <th className="sticky top-0 left-0 z-30 bg-muted px-3 py-2.5 text-center w-[56px] min-w-[56px] max-w-[56px] border-b border-r border-border font-bold text-black dark:text-white whitespace-nowrap">
                S.No
              </th>
              <th className="sticky top-0 left-[56px] z-30 bg-muted px-3 py-2.5 w-[110px] min-w-[110px] max-w-[110px] border-b border-r border-border font-bold text-black dark:text-white whitespace-nowrap">
                <ColumnFilterHeader columnKey="emp" label="Emp Code" state={colState} onStateChange={setColState} data={fullList} className="font-bold text-black dark:text-white whitespace-nowrap" />
              </th>
              <th className="sticky top-0 left-[166px] z-30 bg-muted px-3 py-2.5 w-[170px] min-w-[170px] max-w-[170px] border-b border-r border-border font-bold text-black dark:text-white whitespace-nowrap">
                <ColumnFilterHeader columnKey="name" label="Emp Name" state={colState} onStateChange={setColState} data={fullList} className="font-bold text-black dark:text-white whitespace-nowrap" />
              </th>
              <th className="sticky top-0 left-[336px] z-30 bg-muted px-3 py-2.5 w-[150px] min-w-[150px] max-w-[150px] border-b border-border font-bold text-black dark:text-white whitespace-nowrap">
                <ColumnFilterHeader columnKey="dept" label="Department" state={colState} onStateChange={setColState} data={fullList} className="font-bold text-black dark:text-white whitespace-nowrap" />
              </th>
              <th className="px-3 py-2.5 bg-muted border-b border-r border-border font-bold text-black dark:text-white whitespace-nowrap">
                <ColumnFilterHeader columnKey="desig" label="Designation" state={colState} onStateChange={setColState} data={fullList} className="font-bold text-black dark:text-white whitespace-nowrap" />
              </th>
              <th className="px-3 py-2.5 bg-muted border-b border-r border-border font-bold text-black dark:text-white whitespace-nowrap">
                <ColumnFilterHeader columnKey="subType" label="Type" state={colState} onStateChange={setColState} data={fullList} className="font-bold text-black dark:text-white whitespace-nowrap" />
              </th>
              <th className="px-3 py-2.5 bg-muted border-b border-r border-border font-bold text-black dark:text-white whitespace-nowrap">
                <ColumnFilterHeader columnKey="details" label="Date & Location" state={colState} onStateChange={setColState} data={fullList} className="font-bold text-black dark:text-white whitespace-nowrap" />
              </th>
              <th className="px-3 py-2.5 bg-muted border-b border-r border-border font-bold text-black dark:text-white whitespace-nowrap">
                <ColumnFilterHeader columnKey="created" label="Applied Date" state={colState} onStateChange={setColState} data={fullList} className="font-bold text-black dark:text-white whitespace-nowrap" />
              </th>
              <th className="px-3 py-2.5 bg-muted border-b border-r border-border font-bold text-black dark:text-white whitespace-nowrap">
                <ColumnFilterHeader columnKey="approved_at" label="Approved Date" state={colState} onStateChange={setColState} data={fullList} className="font-bold text-black dark:text-white whitespace-nowrap" />
              </th>
              <th className="px-3 py-2.5 bg-muted border-b border-r border-border font-bold text-black dark:text-white whitespace-nowrap">
                <ColumnFilterHeader columnKey="reason" label="Reason" state={colState} onStateChange={setColState} data={fullList} className="font-bold text-black dark:text-white whitespace-nowrap" />
              </th>
              <th className="px-3 py-2.5 text-right bg-muted border-b border-border font-bold text-black dark:text-white whitespace-nowrap">{isPendingTable ? "Action" : "Status"}</th>
            </tr>
          </thead>
          <tbody className="bg-card">
            {isLoading ? (
              <tr><td colSpan={11} className="text-center py-6 text-muted-foreground">Loading...</td></tr>
            ) : list.length === 0 ? (
              <tr><td colSpan={11} className="text-center py-6 text-muted-foreground bg-muted/5">No {isPendingTable ? "pending" : "history"} On Duty requests found.</td></tr>
            ) : (
              list.map((r: any, idx: number) => (
                <tr key={r.id} className="group border-b border-border/60 hover:bg-muted/40 transition-colors">
                  <td className="sticky left-0 z-10 bg-white dark:bg-zinc-950 group-hover:bg-slate-50 dark:group-hover:bg-zinc-900 transition-colors px-3 py-2.5 text-center mono text-muted-foreground w-[56px] min-w-[56px] max-w-[56px] border-b border-r border-border/40 whitespace-nowrap">{startIndex + idx + 1}</td>
                  <td className="sticky left-[56px] z-10 bg-white dark:bg-zinc-950 group-hover:bg-slate-50 dark:group-hover:bg-zinc-900 transition-colors px-3 py-2.5 mono text-primary font-semibold w-[110px] min-w-[110px] max-w-[110px] border-b border-r border-border/40 whitespace-nowrap">{r.emp}</td>
                  <td className="sticky left-[166px] z-10 bg-white dark:bg-zinc-950 group-hover:bg-slate-50 dark:group-hover:bg-zinc-900 transition-colors px-3 py-2.5 font-medium w-[170px] min-w-[170px] max-w-[170px] border-b border-r border-border/40 whitespace-nowrap">{r.name}</td>
                  <td className="sticky left-[336px] z-10 bg-white dark:bg-zinc-950 group-hover:bg-slate-50 dark:group-hover:bg-zinc-900 transition-colors px-3 py-2.5 text-muted-foreground w-[150px] min-w-[150px] max-w-[150px] border-b border-border/40 whitespace-nowrap">{r.dept}</td>
                  <td className="px-3 py-2.5 text-muted-foreground whitespace-nowrap border-b border-r border-border/40">{r.desig}</td>
                  <td className="px-3 py-2.5 text-muted-foreground whitespace-nowrap border-b border-r border-border/40">{r.subType}</td>
                  <td className="px-3 py-2.5 mono whitespace-nowrap border-b border-r border-border/40">{r.details}</td>
                  <td className="px-3 py-2.5 mono text-xs text-muted-foreground whitespace-nowrap border-b border-r border-border/40">{formatApprovalDate(r.created)}</td>
                  <td className="px-3 py-2.5 mono text-xs text-muted-foreground whitespace-nowrap border-b border-r border-border/40">{formatApprovalDate(r.approved_at)}</td>
                  <td
                    className="px-3 py-2.5 text-muted-foreground max-w-[180px] truncate cursor-pointer hover:text-primary hover:underline transition-colors border-b border-r border-border/40"
                    title="Click to view full reason"
                    onClick={() => onViewReason(`${r.name} (${r.emp}) - On Duty Reason`, r.reason || "No reason provided.")}
                  >
                    {r.reason || "—"}
                  </td>
                  <td className="px-3 py-2.5 text-right border-b border-border/40 whitespace-nowrap">
                    {isPendingTable ? renderActionButtons(r) : renderStatusBadge(r.status)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    );
  }

  // Punches
  return (
    <div className="overflow-x-auto max-h-[500px] overflow-y-auto border border-border rounded-md relative shadow-xs">
      <table className="w-full text-[13px] border-separate border-spacing-0 bg-card">
        <thead className="bg-muted sticky top-0 z-20">
          <tr className="text-[11px] uppercase tracking-wider font-bold text-black dark:text-white text-left">
            <th className="sticky top-0 left-0 z-30 bg-muted px-3 py-2.5 text-center w-[56px] min-w-[56px] max-w-[56px] border-b border-r border-border font-bold text-black dark:text-white whitespace-nowrap">
              S.No
            </th>
            <th className="sticky top-0 left-[56px] z-30 bg-muted px-3 py-2.5 w-[110px] min-w-[110px] max-w-[110px] border-b border-r border-border font-bold text-black dark:text-white whitespace-nowrap">
              <ColumnFilterHeader columnKey="emp" label="Emp Code" state={colState} onStateChange={setColState} data={fullList} className="font-bold text-black dark:text-white whitespace-nowrap" />
            </th>
            <th className="sticky top-0 left-[166px] z-30 bg-muted px-3 py-2.5 w-[170px] min-w-[170px] max-w-[170px] border-b border-r border-border font-bold text-black dark:text-white whitespace-nowrap">
              <ColumnFilterHeader columnKey="name" label="Emp Name" state={colState} onStateChange={setColState} data={fullList} className="font-bold text-black dark:text-white whitespace-nowrap" />
            </th>
            <th className="sticky top-0 left-[336px] z-30 bg-muted px-3 py-2.5 w-[150px] min-w-[150px] max-w-[150px] border-b border-border font-bold text-black dark:text-white whitespace-nowrap">
              <ColumnFilterHeader columnKey="dept" label="Department" state={colState} onStateChange={setColState} data={fullList} className="font-bold text-black dark:text-white whitespace-nowrap" />
            </th>
            <th className="px-3 py-2.5 bg-muted border-b border-r border-border font-bold text-black dark:text-white whitespace-nowrap">
              <ColumnFilterHeader columnKey="request_date" label="Date" state={colState} onStateChange={setColState} data={fullList} className="font-bold text-black dark:text-white whitespace-nowrap" />
            </th>
            <th className="px-3 py-2.5 bg-muted border-b border-r border-border font-bold text-black dark:text-white whitespace-nowrap">
              <ColumnFilterHeader columnKey="desig" label="Designation" state={colState} onStateChange={setColState} data={fullList} className="font-bold text-black dark:text-white whitespace-nowrap" />
            </th>
            <th className="px-3 py-2.5 bg-muted border-b border-r border-border text-center font-bold text-black dark:text-white whitespace-nowrap">
              <ColumnFilterHeader columnKey="actual_punches" label="Actual In / Out" state={colState} onStateChange={setColState} data={fullList} className="text-center font-bold text-black dark:text-white whitespace-nowrap" />
            </th>
            <th className="px-3 py-2.5 bg-muted border-b border-r border-border text-center font-bold text-black dark:text-white whitespace-nowrap">
              <ColumnFilterHeader columnKey="missing_punches" label="Check In / Out" state={colState} onStateChange={setColState} data={fullList} className="text-center font-bold text-black dark:text-white whitespace-nowrap" />
            </th>
            <th className="px-3 py-2.5 bg-muted border-b border-r border-border font-bold text-black dark:text-white whitespace-nowrap">
              <ColumnFilterHeader columnKey="created" label="Applied Date" state={colState} onStateChange={setColState} data={fullList} className="font-bold text-black dark:text-white whitespace-nowrap" />
            </th>
            <th className="px-3 py-2.5 bg-muted border-b border-r border-border font-bold text-black dark:text-white whitespace-nowrap">
              <ColumnFilterHeader columnKey="approved_at" label="Approved Date" state={colState} onStateChange={setColState} data={fullList} className="font-bold text-black dark:text-white whitespace-nowrap" />
            </th>
            <th className="px-3 py-2.5 bg-muted border-b border-r border-border font-bold text-black dark:text-white whitespace-nowrap">
              <ColumnFilterHeader columnKey="reason" label="Reason" state={colState} onStateChange={setColState} data={fullList} className="font-bold text-black dark:text-white whitespace-nowrap" />
            </th>
            <th className="px-3 py-2.5 text-right bg-muted border-b border-border font-bold text-black dark:text-white whitespace-nowrap">{isPendingTable ? "Action" : "Status"}</th>
          </tr>
        </thead>
        <tbody className="bg-card">
          {isLoading ? (
            <tr><td colSpan={12} className="text-center py-6 text-muted-foreground">Loading...</td></tr>
          ) : list.length === 0 ? (
            <tr><td colSpan={12} className="text-center py-6 text-muted-foreground bg-muted/5">No {isPendingTable ? "pending" : "history"} punch requests found.</td></tr>
          ) : (
            list.map((r: any, idx: number) => (
              <tr key={r.id} className="group border-b border-border/60 hover:bg-muted/40 transition-colors">
                <td className="sticky left-0 z-10 bg-white dark:bg-zinc-950 group-hover:bg-slate-50 dark:group-hover:bg-zinc-900 transition-colors px-3 py-2.5 text-center mono text-muted-foreground w-[56px] min-w-[56px] max-w-[56px] border-b border-r border-border/40 whitespace-nowrap">{startIndex + idx + 1}</td>
                <td className="sticky left-[56px] z-10 bg-white dark:bg-zinc-950 group-hover:bg-slate-50 dark:group-hover:bg-zinc-900 transition-colors px-3 py-2.5 mono text-primary font-semibold w-[110px] min-w-[110px] max-w-[110px] border-b border-r border-border/40 whitespace-nowrap">{r.emp}</td>
                <td className="sticky left-[166px] z-10 bg-white dark:bg-zinc-950 group-hover:bg-slate-50 dark:group-hover:bg-zinc-900 transition-colors px-3 py-2.5 font-medium w-[170px] min-w-[170px] max-w-[170px] border-b border-r border-border/40 whitespace-nowrap">{r.name}</td>
                <td className="sticky left-[336px] z-10 bg-white dark:bg-zinc-950 group-hover:bg-slate-50 dark:group-hover:bg-zinc-900 transition-colors px-3 py-2.5 text-muted-foreground w-[150px] min-w-[150px] max-w-[150px] border-b border-border/40 whitespace-nowrap">{r.dept}</td>
                <td className="px-3 py-2.5 mono font-medium border-b border-r border-border/40 whitespace-nowrap">{r.request_date}</td>
                <td className="px-3 py-2.5 text-muted-foreground whitespace-nowrap border-b border-r border-border/40">{r.desig}</td>
                <td className="px-3 py-2.5 text-center mono text-xs text-muted-foreground whitespace-nowrap border-b border-r border-border/40">
                  {r.actual_punches}
                </td>
                <td className="px-3 py-2.5 text-center mono text-xs font-semibold text-emerald-600 dark:text-emerald-400 whitespace-nowrap border-b border-r border-border/40">
                  {r.missing_punches}
                </td>
                <td className="px-3 py-2.5 mono text-xs text-muted-foreground whitespace-nowrap border-b border-r border-border/40">{formatApprovalDate(r.created)}</td>
                <td className="px-3 py-2.5 mono text-xs text-muted-foreground whitespace-nowrap border-b border-r border-border/40">{formatApprovalDate(r.approved_at)}</td>
                <td
                  className="px-3 py-2.5 text-muted-foreground max-w-[180px] truncate cursor-pointer hover:text-primary hover:underline transition-colors border-b border-r border-border/40"
                  title="Click to view full reason"
                  onClick={() => onViewReason(`${r.name} (${r.emp}) - Punch Request Reason`, r.reason || "No reason provided.")}
                >
                  {r.reason || "—"}
                </td>
                <td className="px-3 py-2.5 text-right border-b border-border/40 whitespace-nowrap">
                  {isPendingTable ? renderActionButtons(r) : renderStatusBadge(r.status)}
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

function CalendarTab() {
  const [dateRange, setDateRange] = useState<DateRange | undefined>(() => ({
    from: startOfMonth(new Date()),
    to: endOfMonth(new Date()),
  }));
  const [searchTerm1, setSearchTerm1] = useState("");
  const [searchTerm2, setSearchTerm2] = useState("");
  const calendarRowsRef = useRef<any[]>([]);

  const startStr = useMemo(() => {
    return format(dateRange?.from || startOfMonth(new Date()), "yyyy-MM-dd");
  }, [dateRange?.from]);

  const endStr = useMemo(() => {
    return format(dateRange?.to || dateRange?.from || endOfMonth(new Date()), "yyyy-MM-dd");
  }, [dateRange?.to, dateRange?.from]);

  const { data: vEmpsResp } = useQuery({
    queryKey: ["vendor_employees_api"],
    queryFn: () => fetchVendorEmployees(),
    staleTime: 10 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
  });

  const empMap = useMemo(() => {
    const map = new Map<string, any>();
    const vList = vEmpsResp?.data || vEmpsResp || [];
    if (Array.isArray(vList)) {
      vList.forEach((ve: any) => {
        const code = String(ve.emp_code || ve.id || "").toUpperCase();
        if (code) {
          map.set(code, {
            emp_code: code,
            first_name: ve.first_name,
            last_name: ve.last_name,
            name: ve.first_name ? `${ve.first_name} ${ve.last_name || ""}`.trim() : (ve.full_name || code),
            department:
              ve.department?.dept_name ||
              ve.dept_name ||
              ve.department_name ||
              (typeof ve.department === "string" ? ve.department : undefined),
            ...ve,
          });
        }
      });
    }
    return map;
  }, [vEmpsResp]);

  return (
    <div className="space-y-4 animate-in fade-in duration-200">
      {/* Team Calendar Header Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-card p-3 sm:p-4 rounded-lg border border-border shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-1 flex-wrap">
          <div className="flex items-center gap-2">
            <CalendarIcon className="w-5 h-5 text-primary" />
            <span className="text-sm font-bold text-foreground">Team Attendance Calendar</span>
          </div>

          <DateRangePicker
            date={dateRange}
            setDate={setDateRange}
            className="w-full sm:w-64"
          />

          <div className="relative w-full sm:w-56">
            <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              placeholder="Search 1: code, name, dept, contractor..."
              value={searchTerm1}
              onChange={(e) => setSearchTerm1(e.target.value)}
              className="pl-8 text-xs h-8 sm:h-9"
            />
          </div>

          <div className="relative w-full sm:w-56">
            <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              placeholder="Search 2: code, name, dept, contractor..."
              value={searchTerm2}
              onChange={(e) => setSearchTerm2(e.target.value)}
              className="pl-8 text-xs h-8 sm:h-9"
            />
          </div>
        </div>
      </div>

      {/* Attendance Matrix Calendar Component with all symbols & read-only click-to-view details modal */}
      <AttendanceCalendarTab
        dateRange={{
          from: dateRange?.from || startOfMonth(new Date()),
          to: dateRange?.to || dateRange?.from || endOfMonth(new Date()),
        }}
        empMap={empMap}
        filteredRawTransactions={[]}
        searchTerm={searchTerm1}
        searchTermSecondary={searchTerm2}
        readOnly={true}
        dataRef={calendarRowsRef}
      />
    </div>
  );
}

const DEFAULT_2026_HOLIDAYS = [
  { id: "h1", date: "2026-01-01", day: "Thursday", name: "New Year's Day", type: "National Holiday", plantClosed: true },
  { id: "h2", date: "2026-01-14", day: "Wednesday", name: "Bhogi / Pongal Eve", type: "Festival Holiday", plantClosed: true },
  { id: "h3", date: "2026-01-15", day: "Thursday", name: "Thai Pongal", type: "Mandatory Holiday", plantClosed: true },
  { id: "h4", date: "2026-01-16", day: "Friday", name: "Thiruvalluvar Day", type: "State Holiday", plantClosed: true },
  { id: "h5", date: "2026-01-17", day: "Saturday", name: "Uzhavar Thirunal", type: "Festival Holiday", plantClosed: false },
  { id: "h6", date: "2026-01-26", day: "Monday", name: "Republic Day", type: "National Holiday", plantClosed: true },
  { id: "h7", date: "2026-03-20", day: "Friday", name: "Ramzan (Id-ul-Fitr)", type: "Festival Holiday", plantClosed: true },
  { id: "h8", date: "2026-04-03", day: "Friday", name: "Good Friday", type: "Public Holiday", plantClosed: true },
  { id: "h9", date: "2026-04-14", day: "Tuesday", name: "Tamil New Year / Dr. Ambedkar Jayanti", type: "Mandatory Holiday", plantClosed: true },
  { id: "h10", date: "2026-05-01", day: "Friday", name: "May Day / Labour Day", type: "Mandatory Holiday", plantClosed: true },
  { id: "h11", date: "2026-05-27", day: "Wednesday", name: "Bakrid (Eid-al-Adha)", type: "Festival Holiday", plantClosed: true },
  { id: "h12", date: "2026-08-15", day: "Saturday", name: "Independence Day", type: "National Holiday", plantClosed: true },
  { id: "h13", date: "2026-09-04", day: "Friday", name: "Krishna Jayanthi (Janmashtami)", type: "Festival Holiday", plantClosed: true },
  { id: "h14", date: "2026-09-14", day: "Monday", name: "Vinayagar Chaturthi", type: "Mandatory Holiday", plantClosed: true },
  { id: "h15", date: "2026-10-02", day: "Friday", name: "Gandhi Jayanti", type: "National Holiday", plantClosed: true },
  { id: "h16", date: "2026-10-19", day: "Monday", name: "Ayudha Pooja", type: "Mandatory Holiday", plantClosed: true },
  { id: "h17", date: "2026-10-20", day: "Tuesday", name: "Vijaya Dasami", type: "Festival Holiday", plantClosed: true },
  { id: "h18", date: "2026-11-08", day: "Sunday", name: "Deepavali", type: "Mandatory Holiday", plantClosed: true },
  { id: "h19", date: "2026-12-25", day: "Friday", name: "Christmas", type: "National Holiday", plantClosed: true },
];

function HolidaysCalendarTab() {
  const qc = useQueryClient();
  const [currentMonth, setCurrentMonth] = useState<Date>(() => new Date());
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [filterType, setFilterType] = useState<string>("all");
  const [filterJurisdiction, setFilterJurisdiction] = useState<"all" | "applied" | "tamil_nadu" | "national">("all");
  const [search, setSearch] = useState<string>("");

  // Drag and Drop state for shifting holidays between cells
  const [draggedHoliday, setDraggedHoliday] = useState<{
    sourceDate: string;
    holiday: CompanyHoliday | IndianCatalogHoliday;
    isSuggestion: boolean;
  } | null>(null);
  const [dragOverDate, setDragOverDate] = useState<string | null>(null);
  const [shiftSourceDate, setShiftSourceDate] = useState<string | null>(null);
  const [isShiftFromSuggestion, setIsShiftFromSuggestion] = useState<boolean>(false);

  // Holidays data
  const { data: holidays = [], isLoading } = useCompanyHolidays();
  const holidayMap = useMemo(() => createHolidayMap(holidays), [holidays]);

  // Form state for dialog
  const [formName, setFormName] = useState("");
  const [formType, setFormType] = useState<CompanyHoliday["type"]>("Mandatory Holiday");
  const [formPlantClosed, setFormPlantClosed] = useState(true);
  const [formDesc, setFormDesc] = useState("");
  const [existingHoliday, setExistingHoliday] = useState<CompanyHoliday | null>(null);

  const [dateRange, setDateRange] = useState<DateRange | undefined>(() => ({
    from: startOfMonth(currentMonth),
    to: endOfMonth(currentMonth),
  }));

  useEffect(() => {
    setDateRange({
      from: startOfMonth(currentMonth),
      to: endOfMonth(currentMonth),
    });
  }, [currentMonth]);

  // Month navigation calculations
  const monthStart = startOfMonth(currentMonth);
  const monthEnd = endOfMonth(monthStart);
  const startDate = startOfWeek(monthStart, { weekStartsOn: 0 });
  const endDate = endOfWeek(monthEnd, { weekStartsOn: 0 });
  const calendarDays = useMemo(() => eachDayOfInterval({ start: startDate, end: endDate }), [startDate, endDate]);

  const currentYearNum = currentMonth.getFullYear();
  const currentYearStr = format(currentMonth, "yyyy");
  const currentMonthStr = format(currentMonth, "yyyy-MM");

  // Filtered list for stats
  const monthHolidays = useMemo(() => {
    return holidays.filter((h) => h.date.startsWith(currentMonthStr));
  }, [holidays, currentMonthStr]);

  const yearHolidays = useMemo(() => {
    return holidays.filter((h) => h.date.startsWith(currentYearStr));
  }, [holidays, currentYearStr]);

  const stats = useMemo(() => {
    const todayStr = format(new Date(), "yyyy-MM-dd");
    const totalYear = yearHolidays.length;
    const thisMonth = monthHolidays.length;
    const upcoming = yearHolidays.filter((h) => h.date >= todayStr).length;
    const mandatory = yearHolidays.filter((h) => h.type.includes("Mandatory") || h.type.includes("National")).length;
    return { totalYear, thisMonth, upcoming, mandatory };
  }, [yearHolidays, monthHolidays]);

  // Bulk Apply Gazetted Holidays for selected year
  const handleBulkApplyGazettedHolidays = async (targetYear: number, filter: "all" | "tamil_nadu" | "national" = "all") => {
    let toApply: IndianCatalogHoliday[] = [];
    if (filter === "tamil_nadu") {
      toApply = getTamilNaduHolidaysForYear(targetYear);
    } else if (filter === "national") {
      toApply = getNationalHolidaysForYear(targetYear);
    } else {
      toApply = getIndianHolidaysForYear(targetYear);
    }

    if (toApply.length === 0) {
      toast.error(`No gazetted holidays found for ${targetYear}`);
      return;
    }

    const newHols: CompanyHoliday[] = toApply.map((ind) => ({
      id: `hol_${ind.date.replace(/-/g, "")}_${Date.now().toString(36)}`,
      date: ind.date,
      name: ind.name,
      type: ind.type,
      plantClosed: ind.plantClosed,
      description: `${ind.description} (${ind.gazetteRef || ind.jurisdiction})`,
      created_at: new Date().toISOString(),
      source: "indian_catalog",
    }));

    const map = new Map<string, CompanyHoliday>();
    holidays.forEach((h) => map.set(h.date, h));
    newHols.forEach((h) => map.set(h.date, h));
    const merged = Array.from(map.values());

    saveStoredCompanyHolidays(merged);

    try {
      const rows = newHols.map((h) => ({
        date: h.date,
        name: h.name,
        type: h.type,
        plant_closed: h.plantClosed,
        description: h.description,
        source: "indian_catalog",
        updated_at: new Date().toISOString(),
      }));

      await (supabase as any).from("holiday_calender").upsert(rows, { onConflict: "date" });
    } catch (e) {
      console.error("Failed to bulk upsert holidays to holiday_calender:", e);
    }

    qc.invalidateQueries({ queryKey: ["company_holidays"] });
    toast.success(`Successfully alloted ${toApply.length} official Gazetted holidays for ${targetYear}! Reflected in HR & ESS Calendars.`);
  };

  // Open dialog to view/add/edit holiday for a date
  const handleOpenDate = (date: Date) => {
    setSelectedDate(date);
    setShiftSourceDate(null);
    setIsShiftFromSuggestion(false);
    const dateStr = format(date, "yyyy-MM-dd");
    const existing = holidayMap.get(dateStr) || null;
    setExistingHoliday(existing);

    if (existing) {
      setFormName(existing.name);
      setFormType(existing.type);
      setFormPlantClosed(existing.plantClosed);
      setFormDesc(existing.description || "");
    } else {
      // Check if Indian Catalog has suggestions
      const indianHols = getIndianHolidaysForDate(dateStr);
      if (indianHols.length > 0) {
        setFormName(indianHols[0].name);
        setFormType(indianHols[0].type);
        setFormPlantClosed(indianHols[0].plantClosed);
        setFormDesc(indianHols[0].description);
      } else {
        setFormName("");
        setFormType("Mandatory Holiday");
        setFormPlantClosed(true);
        setFormDesc("");
      }
    }
    setIsDialogOpen(true);
  };

  // Quick apply an Indian Catalog holiday
  const handleApplyIndianHoliday = async (indHol: IndianCatalogHoliday, targetDateStr: string) => {
    let updated = [...holidays];

    if (shiftSourceDate && shiftSourceDate !== targetDateStr) {
      updated = updated.filter((h) => h.date !== shiftSourceDate);
      try {
        await (supabase as any).from("holiday_calender").delete().eq("date", shiftSourceDate);
      } catch (e) {
        console.error("Failed to delete source holiday from holiday_calender:", e);
      }
    }

    const newHol: CompanyHoliday = {
      id: `hol_${targetDateStr.replace(/-/g, "")}_${Date.now().toString(36)}`,
      date: targetDateStr,
      name: indHol.name,
      type: indHol.type,
      plantClosed: indHol.plantClosed,
      description: `${indHol.description} (${indHol.gazetteRef || indHol.jurisdiction})${
        shiftSourceDate && shiftSourceDate !== targetDateStr ? ` (Shifted from ${shiftSourceDate})` : ""
      }`,
      created_at: new Date().toISOString(),
      source: "indian_catalog",
    };

    updated = updated.filter((h) => h.date !== targetDateStr).concat(newHol);
    saveStoredCompanyHolidays(updated);
    qc.setQueryData(["company_holidays"], updated);

    try {
      await (supabase as any).from("holiday_calender").upsert(
        [
          {
            date: targetDateStr,
            name: indHol.name,
            type: indHol.type,
            plant_closed: indHol.plantClosed,
            description: newHol.description,
            source: "indian_catalog",
            updated_at: new Date().toISOString(),
          },
        ],
        { onConflict: "date" }
      );
    } catch (e) {
      console.error("Failed to upsert holiday to holiday_calender:", e);
    }

    qc.invalidateQueries({ queryKey: ["company_holidays"] });
    toast.success(`Applied "${indHol.name}" for ${targetDateStr}. Synced with HR & ESS Calendars!`);
    setShiftSourceDate(null);
    setIsShiftFromSuggestion(false);
    setIsDialogOpen(false);
  };

  // Save custom or edited holiday
  const handleSaveHoliday = async () => {
    if (!selectedDate) return;
    if (!formName.trim()) {
      toast.error("Please enter a holiday name");
      return;
    }

    const dateStr = format(selectedDate, "yyyy-MM-dd");
    let updated = [...holidays];

    // If shifting from another date, ALWAYS delete from the old source date
    if (shiftSourceDate && shiftSourceDate !== dateStr) {
      updated = updated.filter((h) => h.date !== shiftSourceDate);
      try {
        await (supabase as any).from("holiday_calender").delete().eq("date", shiftSourceDate);
      } catch (e) {
        console.error("Failed to delete source holiday from holiday_calender:", e);
      }
    }

    const newHol: CompanyHoliday = {
      id: existingHoliday ? existingHoliday.id : `hol_${dateStr.replace(/-/g, "")}_${Date.now().toString(36)}`,
      date: dateStr,
      name: formName.trim(),
      type: formType,
      plantClosed: formPlantClosed,
      description: formDesc.trim(),
      created_at: existingHoliday ? existingHoliday.created_at : new Date().toISOString(),
      source: "custom",
    };

    updated = updated.filter((h) => h.date !== dateStr).concat(newHol);
    saveStoredCompanyHolidays(updated);
    qc.setQueryData(["company_holidays"], updated);

    // Upsert to Supabase holiday_calender table
    try {
      await (supabase as any).from("holiday_calender").upsert(
        [
          {
            date: dateStr,
            name: formName.trim(),
            type: formType,
            plant_closed: formPlantClosed,
            description: formDesc.trim(),
            source: "custom",
            updated_at: new Date().toISOString(),
          },
        ],
        { onConflict: "date" }
      );
    } catch (e) {
      console.error("Failed to upsert holiday to holiday_calender:", e);
    }

    qc.invalidateQueries({ queryKey: ["company_holidays"] });
    if (shiftSourceDate && shiftSourceDate !== dateStr) {
      toast.success(`Shifted "${formName}" from ${shiftSourceDate} to ${dateStr}! Reflected in HR Attendance & ESS.`);
    } else {
      toast.success(`Holiday "${formName}" saved for ${dateStr}! Reflected in HR Attendance & ESS.`);
    }
    setShiftSourceDate(null);
    setIsShiftFromSuggestion(false);
    setIsDialogOpen(false);
  };

  // Delete holiday
  const handleDeleteHoliday = async () => {
    if (!selectedDate || !existingHoliday) return;
    const dateStr = format(selectedDate, "yyyy-MM-dd");
    const updated = holidays.filter((h) => h.date !== dateStr);
    saveStoredCompanyHolidays(updated);
    qc.setQueryData(["company_holidays"], updated);

    try {
      await (supabase as any).from("holiday_calender").delete().eq("date", dateStr);
    } catch (e) {
      console.error("Failed to delete holiday from holiday_calender:", e);
    }

    qc.invalidateQueries({ queryKey: ["company_holidays"] });
    toast.success(`Holiday removed for ${dateStr}. Calendars updated.`);
    setIsDialogOpen(false);
  };

  const selectedDateStr = selectedDate ? format(selectedDate, "yyyy-MM-dd") : "";
  const matchedIndianHolidays = selectedDate
    ? getIndianHolidaysForDate(selectedDateStr).filter((s) => {
        // If this gazetted holiday has already been shifted to another date in this year, don't show it as available on this date
        const isAlreadyShifted = holidays.some((h) => {
          if (h.date === selectedDateStr) return false;
          const sameYear = h.date.startsWith(selectedDateStr.substring(0, 4));
          if (!sameYear) return false;
          if (h.description && (h.description.includes(`Shifted from ${selectedDateStr}`) || h.description.includes(selectedDateStr))) {
            return true;
          }
          const hNameClean = h.name.toLowerCase().replace(/[^a-z0-9]/g, "");
          const sNameClean = s.name.toLowerCase().replace(/[^a-z0-9]/g, "");
          return hNameClean.includes(sNameClean) || sNameClean.includes(hNameClean);
        });
        return !isAlreadyShifted;
      })
    : [];

  return (
    <div className="flex flex-col flex-1 min-h-0 gap-2 animate-in fade-in duration-200">
      {/* Stat Cards (Compact Tiles) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 shrink-0">
        <div className="bg-muted/40 hover:bg-muted/60 transition-colors border border-border/70 border-l-4 border-l-primary px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-2 shadow-2xs">
          <div className="min-w-0">
            <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider truncate">Holidays in {format(currentMonth, "MMM yyyy")}</p>
            <h3 className="text-lg font-black text-foreground leading-tight mt-0.5">{stats.thisMonth}</h3>
            <p className="text-[9px] text-muted-foreground truncate">Scheduled this month</p>
          </div>
          <div className="h-7 w-7 rounded-md bg-primary/10 border border-primary/20 flex items-center justify-center shrink-0">
            <CalendarIcon className="h-3.5 w-3.5 text-primary" />
          </div>
        </div>

        <div className="bg-muted/40 hover:bg-muted/60 transition-colors border border-border/70 border-l-4 border-l-amber-500 px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-2 shadow-2xs">
          <div className="min-w-0">
            <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider truncate">Total Alloted ({currentYearStr})</p>
            <h3 className="text-lg font-black text-amber-600 dark:text-amber-400 leading-tight mt-0.5">{stats.totalYear}</h3>
            <p className="text-[9px] text-muted-foreground truncate">Official plant holidays</p>
          </div>
          <div className="h-7 w-7 rounded-md bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-900/60 flex items-center justify-center shrink-0">
            <CalendarDays className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
          </div>
        </div>

        <div className="bg-muted/40 hover:bg-muted/60 transition-colors border border-border/70 border-l-4 border-l-emerald-500 px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-2 shadow-2xs">
          <div className="min-w-0">
            <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider truncate">Mandatory / National</p>
            <h3 className="text-lg font-black text-emerald-600 dark:text-emerald-400 leading-tight mt-0.5">{stats.mandatory}</h3>
            <p className="text-[9px] text-muted-foreground truncate">Full plant paid holidays</p>
          </div>
          <div className="h-7 w-7 rounded-md bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900/60 flex items-center justify-center shrink-0">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
          </div>
        </div>

        <div className="bg-muted/40 hover:bg-muted/60 transition-colors border border-border/70 border-l-4 border-l-rose-500 px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-2 shadow-2xs">
          <div className="min-w-0">
            <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider truncate">Upcoming in Year</p>
            <h3 className="text-lg font-black text-rose-600 dark:text-rose-400 leading-tight mt-0.5">{stats.upcoming}</h3>
            <p className="text-[9px] text-muted-foreground truncate">Remaining this year</p>
          </div>
          <div className="h-7 w-7 rounded-md bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900/60 flex items-center justify-center shrink-0">
            <Clock className="h-3.5 w-3.5 text-rose-600 dark:text-rose-400" />
          </div>
        </div>
      </div>

      {/* Monthly Navigation & Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-card px-2.5 py-1.5 rounded-lg border border-border shadow-2xs shrink-0">
        <div className="flex items-center gap-1.5">
          <Button variant="outline" size="icon" className="h-7 w-7" onClick={() => setCurrentMonth(subMonths(currentMonth, 1))}>
            <ChevronLeft className="w-3.5 h-3.5" />
          </Button>
          <Button variant="outline" size="sm" className="h-7 px-2.5 text-xs font-semibold" onClick={() => setCurrentMonth(new Date())}>
            Today
          </Button>
          <Button variant="outline" size="icon" className="h-7 w-7" onClick={() => setCurrentMonth(addMonths(currentMonth, 1))}>
            <ChevronRight className="w-3.5 h-3.5" />
          </Button>

          <div className="text-sm font-bold text-foreground px-1.5">
            {format(currentMonth, "MMMM yyyy")}
          </div>
        </div>

        {/* View & Jurisdiction Filters */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <div className="flex items-center gap-0.5 bg-muted/60 p-0.5 rounded-md border border-border text-xs">
            <button
              onClick={() => setFilterJurisdiction("all")}
              className={`px-2 py-0.5 rounded font-medium text-xs transition-colors ${filterJurisdiction === "all" ? "bg-card text-foreground font-bold shadow-2xs" : "text-muted-foreground hover:text-foreground"}`}
            >
              All View
            </button>
            <button
              onClick={() => setFilterJurisdiction("applied")}
              className={`px-2 py-0.5 rounded font-medium text-xs transition-colors ${filterJurisdiction === "applied" ? "bg-purple-600 text-white font-bold shadow-2xs" : "text-muted-foreground hover:text-foreground"}`}
            >
              Alloted Only
            </button>
            <button
              onClick={() => setFilterJurisdiction("tamil_nadu")}
              className={`px-2 py-0.5 rounded font-medium text-xs transition-colors ${filterJurisdiction === "tamil_nadu" ? "bg-emerald-600 text-white font-bold shadow-2xs" : "text-muted-foreground hover:text-foreground"}`}
            >
              🏛️ Tamil Nadu Gazette
            </button>
            <button
              onClick={() => setFilterJurisdiction("national")}
              className={`px-2 py-0.5 rounded font-medium text-xs transition-colors ${filterJurisdiction === "national" ? "bg-amber-600 text-white font-bold shadow-2xs" : "text-muted-foreground hover:text-foreground"}`}
            >
              🇮🇳 National Gazette
            </button>
          </div>

          {/* Quick Year Allotment Action */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="sm" className="h-7 text-xs gap-1.5 px-2.5 bg-primary text-primary-foreground">
                <Sparkles className="w-3.5 h-3.5" /> Allot {currentYearStr} Gazetted Holidays
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-64">
              <DropdownMenuItem onClick={() => handleBulkApplyGazettedHolidays(currentYearNum, "all")}>
                <Sparkles className="w-4 h-4 mr-2 text-primary" />
                <span>Allot All (TN + National) for {currentYearStr}</span>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => handleBulkApplyGazettedHolidays(currentYearNum, "tamil_nadu")}>
                <span className="mr-2">🏛️</span>
                <span>Allot Tamil Nadu Gazette Only ({currentYearStr})</span>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => handleBulkApplyGazettedHolidays(currentYearNum, "national")}>
                <span className="mr-2">🇮🇳</span>
                <span>Allot National Gazette Only ({currentYearStr})</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* Drag & Drop Hint Banner */}
      <div className="flex items-center justify-between gap-2 px-2.5 py-1 bg-primary/5 border border-primary/20 rounded-md text-[11px] text-muted-foreground shrink-0">
        <div className="flex items-center gap-1.5 text-primary font-medium">
          <ArrowRightLeft className="w-3 h-3 shrink-0" />
          <span>Tip: <strong>Drag and drop</strong> any holiday onto another date to open the shift modal. Changes apply only when you click <strong>Save Holiday</strong>!</span>
        </div>
      </div>

      {/* Monthly Calendar Grid */}
      <div className="bg-card border border-border rounded-lg shadow-2xs overflow-hidden flex flex-col shrink-0">
        {/* Days of Week Header */}
        <div className="grid grid-cols-7 border-b border-border bg-muted/40 text-center text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
          <div className="py-1.5 text-rose-600 dark:text-rose-400">Sun</div>
          <div className="py-1.5">Mon</div>
          <div className="py-1.5">Tue</div>
          <div className="py-1.5">Wed</div>
          <div className="py-1.5">Thu</div>
          <div className="py-1.5">Fri</div>
          <div className="py-1.5">Sat</div>
        </div>

        {/* Calendar Grid Cells */}
        <div className="grid grid-cols-7 divide-x divide-y divide-border/60">
          {calendarDays.map((day) => {
            const dateStr = format(day, "yyyy-MM-dd");
            const isCurrentMonthDay = isSameMonth(day, currentMonth);
            const isSunday = day.getDay() === 0;
            const isCurrentToday = isToday(day);
            const isDropTarget = dragOverDate === dateStr;
            const holiday = holidayMap.get(dateStr);
            const rawSuggestions = !holiday ? getIndianHolidaysForDate(dateStr) : [];
            const indianSuggestions = rawSuggestions.filter((s) => {
              if (filterJurisdiction === "applied") return false;
              if (filterJurisdiction === "tamil_nadu" && s.jurisdiction !== "Tamil Nadu") return false;
              if (filterJurisdiction === "national" && s.jurisdiction !== "All India") return false;

              // If this holiday suggestion has already been alloted to this year or shifted to another date, do NOT show on this old date
              const isAlreadyHandledInYear = holidays.some((h) => {
                const sameYear = h.date.startsWith(dateStr.substring(0, 4));
                if (!sameYear) return false;
                // Explicit mention of shifted from dateStr
                if (h.description && (h.description.includes(`Shifted from ${dateStr}`) || h.description.includes(dateStr))) {
                  return true;
                }
                // Name matching
                const hNameClean = h.name.toLowerCase().replace(/[^a-z0-9]/g, "");
                const sNameClean = s.name.toLowerCase().replace(/[^a-z0-9]/g, "");
                if (hNameClean.includes(sNameClean) || sNameClean.includes(hNameClean)) {
                  return true;
                }
                return false;
              });

              if (isAlreadyHandledInYear) return false;

              return true;
            });
            const hasIndianSuggestion = indianSuggestions.length > 0;

            return (
              <div
                key={dateStr}
                onClick={() => handleOpenDate(day)}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = "move";
                  if (dragOverDate !== dateStr) setDragOverDate(dateStr);
                }}
                onDragLeave={() => {
                  if (dragOverDate === dateStr) setDragOverDate(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setDragOverDate(null);

                  let payload = draggedHoliday;
                  if (!payload) {
                    try {
                      const raw = e.dataTransfer.getData("application/json");
                      if (raw) payload = JSON.parse(raw);
                    } catch (err) {}
                  }

                  if (!payload || !payload.sourceDate || !payload.holiday) return;
                  if (payload.sourceDate === dateStr) return;

                  // Staging the shift into the dialog - only applied when user clicks Save/Apply
                  setSelectedDate(day);
                  const targetExisting = holidayMap.get(dateStr) || null;
                  setExistingHoliday(targetExisting);

                  setFormName(payload.holiday.name);
                  setFormType((payload.holiday.type as any) || "Mandatory Holiday");
                  setFormPlantClosed(payload.holiday.plantClosed ?? true);
                  setFormDesc(
                    payload.holiday.description
                      ? `${payload.holiday.description} (Shifted from ${payload.sourceDate})`
                      : `Shifted from ${payload.sourceDate}`
                  );
                  setShiftSourceDate(payload.sourceDate);
                  setIsShiftFromSuggestion(Boolean(payload.isSuggestion));
                  setIsDialogOpen(true);
                  setDraggedHoliday(null);
                }}
                className={`min-h-[72px] sm:min-h-[76px] p-1.5 flex flex-col justify-between transition-all cursor-pointer group hover:bg-primary/5 relative ${
                  !isCurrentMonthDay ? "bg-muted/15 text-muted-foreground/50" : "bg-card text-foreground"
                } ${isCurrentToday ? "ring-2 ring-primary/80 ring-inset bg-primary/5" : ""} ${
                  isSunday ? "bg-rose-50/30 dark:bg-rose-950/10" : ""
                } ${
                  isDropTarget ? "ring-2 ring-primary bg-primary/10 border-primary scale-[1.01] shadow-md z-10" : ""
                }`}
              >
                {/* Date number header */}
                <div className="flex items-center justify-between">
                  <span
                    className={`text-xs font-bold w-6 h-6 flex items-center justify-center rounded-full transition-transform group-hover:scale-110 ${
                      isCurrentToday
                        ? "bg-primary text-primary-foreground font-black shadow-xs"
                        : holiday
                        ? "bg-purple-600 text-white font-bold"
                        : isSunday
                        ? "text-rose-600 dark:text-rose-400 font-semibold"
                        : "text-foreground"
                    }`}
                  >
                    {format(day, "d")}
                  </span>

                  {isSunday && (
                    <span className="text-[10px] font-medium text-rose-500/80 uppercase tracking-tight">
                      Week Off
                    </span>
                  )}
                </div>

                {/* Day content: Active Holiday OR Indian suggestion OR empty */}
                <div className="my-0.5 flex-1 flex flex-col gap-0.5">
                  {holiday ? (
                    <div
                      draggable
                      onDragStart={(e) => {
                        e.stopPropagation();
                        setDraggedHoliday({ sourceDate: dateStr, holiday, isSuggestion: false });
                        e.dataTransfer.setData(
                          "application/json",
                          JSON.stringify({ sourceDate: dateStr, holiday, isSuggestion: false })
                        );
                        e.dataTransfer.effectAllowed = "move";
                      }}
                      onDragEnd={() => {
                        setDraggedHoliday(null);
                        setDragOverDate(null);
                      }}
                      className="p-1.5 rounded-md bg-purple-100 dark:bg-purple-950/80 border border-purple-300 dark:border-purple-800/80 shadow-2xs text-left cursor-grab active:cursor-grabbing hover:shadow-xs transition-all animate-in zoom-in-95 group/card"
                      title="Drag and drop onto another date to shift this holiday"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <div className="flex items-center gap-1 text-[11px] font-bold text-purple-900 dark:text-purple-200 line-clamp-1">
                          <PartyPopper className="w-3 h-3 text-purple-600 dark:text-purple-400 shrink-0" />
                          <span>{holiday.name}</span>
                        </div>
                        <GripVertical className="w-3 h-3 text-purple-400 opacity-50 group-hover/card:opacity-100 shrink-0" />
                      </div>
                      <div className="flex items-center gap-1 mt-0.5 flex-wrap">
                        <span className="text-[9px] px-1 py-0.2 rounded bg-purple-200 dark:bg-purple-900 text-purple-800 dark:text-purple-300 font-medium">
                          {holiday.type.replace(" Holiday", "")}
                        </span>
                        {holiday.plantClosed && (
                          <span className="text-[9px] px-1 py-0.2 rounded bg-rose-200 dark:bg-rose-950 text-rose-800 dark:text-rose-300 font-semibold">
                            Closed
                          </span>
                        )}
                      </div>
                    </div>
                  ) : hasIndianSuggestion ? (
                    <div
                      draggable
                      onDragStart={(e) => {
                        e.stopPropagation();
                        setDraggedHoliday({ sourceDate: dateStr, holiday: indianSuggestions[0], isSuggestion: true });
                        e.dataTransfer.setData(
                          "application/json",
                          JSON.stringify({ sourceDate: dateStr, holiday: indianSuggestions[0], isSuggestion: true })
                        );
                        e.dataTransfer.effectAllowed = "move";
                      }}
                      onDragEnd={() => {
                        setDraggedHoliday(null);
                        setDragOverDate(null);
                      }}
                      className={`p-1 rounded border border-dashed text-[10px] line-clamp-2 cursor-grab active:cursor-grabbing hover:shadow-xs transition-all group/sugg ${
                        indianSuggestions[0].jurisdiction === "Tamil Nadu"
                          ? "border-emerald-500/80 bg-emerald-50/60 dark:bg-emerald-950/20 text-emerald-800 dark:text-emerald-300"
                          : "border-amber-400/80 bg-amber-50/60 dark:bg-amber-950/20 text-amber-800 dark:text-amber-300"
                      }`}
                      title="Drag and drop onto another date to allot and shift this holiday"
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-semibold truncate">
                          {indianSuggestions[0].jurisdiction === "Tamil Nadu" ? "🏛️ " : "🇮🇳 "}
                          {indianSuggestions[0].name}
                        </span>
                        <GripVertical className="w-2.5 h-2.5 opacity-40 group-hover/sugg:opacity-100 shrink-0" />
                      </div>
                      <div className="text-[9px] opacity-75 text-muted-foreground flex items-center justify-between mt-0.5">
                        <span>{indianSuggestions[0].jurisdiction === "Tamil Nadu" ? "TN Gazette" : "National"}</span>
                        <span className="underline">Apply</span>
                      </div>
                    </div>
                  ) : null}
                </div>

                {/* Hover affordance */}
                <div className="opacity-0 group-hover:opacity-100 transition-opacity text-[9px] font-medium text-primary text-right flex items-center justify-end gap-0.5">
                  <Plus className="w-2.5 h-2.5" /> Manage
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Interactive Holiday Management Modal */}
      <Dialog
        open={isDialogOpen}
        onOpenChange={(open) => {
          setIsDialogOpen(open);
          if (!open) {
            setShiftSourceDate(null);
            setIsShiftFromSuggestion(false);
          }
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <CalendarCheck className="w-5 h-5 text-primary" />
              {shiftSourceDate
                ? `Shift Holiday to ${selectedDate ? format(selectedDate, "dd MMMM yyyy") : ""}`
                : `Manage Holiday — ${selectedDate ? format(selectedDate, "EEEE, dd MMMM yyyy") : ""}`}
            </DialogTitle>
            <DialogDescription className="text-xs">
              {shiftSourceDate
                ? `Review the shifted holiday details below and click "Save Holiday" to confirm moving it from ${shiftSourceDate} to ${selectedDateStr}.`
                : "Configure company holiday for this date. Saved holidays automatically sync to the HR Attendance Calendar and Employee ESS Portals."}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            {/* Shift Confirmation Banner Notice */}
            {shiftSourceDate && shiftSourceDate !== selectedDateStr && (
              <div className="p-3 bg-primary/10 border border-primary/30 rounded-lg flex items-start gap-2.5 text-xs text-primary animate-in fade-in duration-200">
                <ArrowRightLeft className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <div className="font-bold text-foreground">
                    Shifting from {shiftSourceDate} ➔ {selectedDateStr}
                  </div>
                  <div className="text-[11px] text-muted-foreground mt-0.5">
                    Click <strong>"Save Holiday"</strong> below to apply this shift. Click <strong>"Cancel"</strong> to discard without making changes.
                  </div>
                </div>
              </div>
            )}

            {/* Suggested Indian Holidays Section */}
            {matchedIndianHolidays.length > 0 ? (
              <div className="p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 rounded-lg space-y-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-amber-900 dark:text-amber-200">
                  <Sparkles className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                  Official Gazetted Holiday for this Date:
                </div>
                {matchedIndianHolidays.map((ind) => (
                  <div key={ind.name} className="flex items-center justify-between gap-2 p-2 bg-background/80 rounded border border-border">
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-bold text-foreground">{ind.name}</span>
                        <span className={`text-[9px] px-1 rounded font-semibold ${
                          ind.jurisdiction === "Tamil Nadu" ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300" : "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
                        }`}>
                          {ind.jurisdiction === "Tamil Nadu" ? "🏛️ TN Gazette" : "🇮🇳 National"}
                        </span>
                      </div>
                      <div className="text-[11px] text-muted-foreground">{ind.description}</div>
                      <div className="text-[10px] text-muted-foreground/80 mt-0.5">Ref: {ind.gazetteRef || ind.jurisdiction}</div>
                    </div>
                    <Button
                      size="sm"
                      variant="default"
                      className="h-7 text-xs bg-primary text-primary-foreground shrink-0"
                      onClick={() => handleApplyIndianHoliday(ind, selectedDateStr)}
                    >
                      Apply Holiday
                    </Button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="p-2.5 bg-muted/40 border border-border rounded-lg flex items-center gap-2 text-xs text-muted-foreground">
                <Info className="w-4 h-4 text-muted-foreground shrink-0" />
                <span>No official Indian public holiday found on this date. You can add any custom company holiday below.</span>
              </div>
            )}

            {/* Custom / Edit Holiday Form */}
            <div className="space-y-3 pt-2 border-t border-border">
              <div className="text-xs font-bold text-foreground">
                {shiftSourceDate
                  ? "Shifted Holiday Parameters"
                  : existingHoliday
                  ? "Edit Company Holiday Details"
                  : "Add / Customize Company Holiday"}
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-muted-foreground">Holiday Name *</label>
                <Input
                  placeholder="e.g. Annual Plant Pooja / Special Holiday"
                  value={formName}
                  onChange={(e) => setFormName(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-muted-foreground">Category</label>
                  <Select value={formType} onValueChange={(v: any) => setFormType(v)}>
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="National Holiday">National Holiday</SelectItem>
                      <SelectItem value="Mandatory Holiday">Mandatory Holiday</SelectItem>
                      <SelectItem value="Festival Holiday">Festival Holiday</SelectItem>
                      <SelectItem value="State Holiday">State Holiday</SelectItem>
                      <SelectItem value="Restricted Holiday">Restricted Holiday</SelectItem>
                      <SelectItem value="Company Special">Company Special</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-muted-foreground">Plant Status</label>
                  <Select
                    value={formPlantClosed ? "closed" : "open"}
                    onValueChange={(v) => setFormPlantClosed(v === "closed")}
                  >
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="closed">Plant Closed (Full Holiday)</SelectItem>
                      <SelectItem value="open">Optional / Restricted</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-muted-foreground">Notes / Description (Optional)</label>
                <Textarea
                  placeholder="Additional context or notes..."
                  value={formDesc}
                  onChange={(e) => setFormDesc(e.target.value)}
                  rows={2}
                  className="text-xs resize-none"
                />
              </div>

              {existingHoliday && !shiftSourceDate && (
                <div className="p-2.5 rounded-lg bg-primary/5 border border-primary/20 space-y-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-primary">
                    <ArrowRightLeft className="w-3.5 h-3.5" /> Shift This Holiday to Another Date
                  </div>
                  <div className="flex items-center gap-2">
                    <Input
                      type="date"
                      className="h-8 text-xs bg-background"
                      defaultValue={existingHoliday.date}
                      onChange={(e) => {
                        const newD = e.target.value;
                        if (newD && newD !== existingHoliday.date) {
                          const parsed = parseISO(newD);
                          if (!isNaN(parsed.getTime())) {
                            setShiftSourceDate(existingHoliday.date);
                            setSelectedDate(parsed);
                          }
                        }
                      }}
                    />
                    <span className="text-[11px] text-muted-foreground">Pick target date</span>
                  </div>
                </div>
              )}
            </div>
          </div>

          <DialogFooter className="flex items-center justify-between sm:justify-between gap-2 pt-2 border-t border-border">
            {existingHoliday && !shiftSourceDate ? (
              <Button
                variant="destructive"
                size="sm"
                className="h-8 text-xs gap-1"
                onClick={handleDeleteHoliday}
              >
                <Trash2 className="w-3.5 h-3.5" /> Remove Holiday
              </Button>
            ) : (
              <div></div>
            )}
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                className="h-8 text-xs"
                onClick={() => {
                  setShiftSourceDate(null);
                  setIsShiftFromSuggestion(false);
                  setIsDialogOpen(false);
                }}
              >
                Cancel
              </Button>
              <Button size="sm" className="h-8 text-xs gap-1.5" onClick={handleSaveHoliday}>
                <CheckCircle2 className="w-3.5 h-3.5" /> Save Holiday
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
