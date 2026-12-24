import { Link } from "@tanstack/react-router";
import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { usePendingReactivationsCount } from "@/lib/reactivations";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Search,
  Users,
  Building2,
  AlertTriangle,
  FileSpreadsheet,
  FileText,
  RefreshCw,
  Eye,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  UserX,
  ShieldAlert,
  HardHat,
  Camera,
} from "lucide-react";
import { DateRangePicker } from "@/components/ui/date-range-picker";
import { DateRange } from "react-day-picker";
import { useDatabaseEmployees, getCanonicalEmpCode, getDatabaseEmployee } from "@/lib/db-employees";
import { computeWorkforceInactivityMap, InactivityResult } from "@/lib/attendance-inactivity";
import { useHRStatuses, getEmployeeEffectiveStatus, getEmployeeActivationDate } from "@/lib/hr-status";
import { supabase } from "@/integrations/supabase/client";
import { exportTableToExcel } from "@/lib/excel";
import { exportTableToPdf } from "@/lib/pdf";
import { format, parseISO, startOfDay, endOfDay, differenceInDays } from "date-fns";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { toast } from "sonner";
import {
  ColumnFilterHeader,
  applyColumnFilters,
  emptyColumnFilterState,
  type ColumnFilterState,
} from "@/components/ui/column-filter";

export interface InactiveEmployeeRecord {
  id: string;
  emp_id: string;
  emp_code: string;
  name: string;
  first_name: string;
  category: "staff" | "blue_collar" | "management" | "subcontractor";
  categoryFormatted: "Staff" | "Blue Collar" | "Management" | "Subcontractor";
  contractor: string;
  sub_contractor?: string;
  subcontractor_name?: string;
  department?: any;
  dept_name?: string;
  designation?: string;
  position?: any;
  location?: string;
  area?: string;
  sourceTable: "vme_staff" | "blue_collar_employees" | "vme_management" | "subcontractor_labour";
  inactivity?: InactivityResult;
  lastPunchDate?: string | null;
  lastPunchTime?: string | null;
  lastPunchDevice?: string | null;
  snapshotUrl?: string | null;
  punchSource?: string | null;
  daysInactive: number;
}

export function InactiveEmployeesView() {
  const { empMap } = useHRStatuses();
  const pendingReactivations = usePendingReactivationsCount();
  const { data: dbEmployeesMap, isLoading: isDbMapLoading, refetch: refetchDbMap } = useDatabaseEmployees();
  const [searchTerm1, setSearchTerm1] = useState("");
  const [searchTerm2, setSearchTerm2] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("ALL");
  const [selectedContractor, setSelectedContractor] = useState<string>("ALL");
  const [daysFilter, setDaysFilter] = useState<string>("all"); // 'all' | '10-20' | '20+' | '30+'
  const [dateRange, setDateRange] = useState<DateRange | undefined>(undefined);
  const [selectedEmployee, setSelectedEmployee] = useState<InactiveEmployeeRecord | null>(null);
  const [colState, setColState] = useState<ColumnFilterState>(emptyColumnFilterState);

  // Pagination state
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  // 1. Fetch exact same direct table dataset as the Employee Page (hr.employees.tsx)
  const {
    data: dbDirectEmployees = [],
    isLoading: isDbDirectLoading,
    refetch: refetchDbDirect,
  } = useQuery({
    queryKey: ["db_employees_direct_tables"],
    queryFn: async () => {
      const fetchAll = async (table: string, orderCol: string) => {
        const PAGE_SIZE = 1000;
        const rows: any[] = [];
        for (let page = 0; page < 50; page++) {
          const from = page * PAGE_SIZE;
          const { data, error } = await (supabase as any)
            .from(table)
            .select("*")
            .order(orderCol, { ascending: true })
            .range(from, from + PAGE_SIZE - 1);
          if (error) return { data: rows, error };
          if (!Array.isArray(data) || data.length === 0) break;
          rows.push(...data);
          if (data.length < PAGE_SIZE) break;
        }
        return { data: rows, error: null };
      };

      const [vsRes, bcRes, mgmtRes, slRes] = await Promise.all([
        fetchAll("vme_staff", "emp_id"),
        fetchAll("blue_collar_employees", "emp_id"),
        fetchAll("vme_management", "emp_id"),
        fetchAll("subcontractor_labour", "employee_code"),
      ]);

      const staffRows = (vsRes.data || []).map((s: any) => ({
        id: String(s.emp_id || "").trim(),
        emp_code: String(s.emp_id || "").trim(),
        first_name: s.name || s.emp_id,
        name: s.name || s.emp_id,
        department: { dept_name: s.department || "Staff" },
        dept_name: s.department || "Staff",
        department_id: s.department_id || null,
        position: { position_name: s.designation || "Staff" },
        designation: s.designation || "Staff",
        designation_id: s.designation_id || null,
        contractor: "Staff",
        sub_contractor: "Staff",
        location: s.location || s.working_location || "Factory",
        area: s.location || s.working_location || "Factory",
        location_id: s.location_id || null,
        category: "staff",
        status: s.status || "Active",
        sourceTable: "vme_staff",
      }));

      const bcRows = (bcRes.data || []).map((b: any) => ({
        id: String(b.emp_id || "").trim(),
        emp_code: String(b.emp_id || "").trim(),
        first_name: b.name || b.emp_id,
        name: b.name || b.emp_id,
        department: { dept_name: b.department || "Production" },
        dept_name: b.department || "Production",
        department_id: b.department_id || null,
        position: { position_name: b.designation || "Operator" },
        designation: b.designation || "Operator",
        designation_id: b.designation_id || null,
        contractor: "Blue Collar Employee",
        sub_contractor: "Blue Collar Employee",
        location: b.working_location || b.location || "Factory",
        area: b.working_location || b.location || "Factory",
        location_id: b.location_id || null,
        category: "blue_collar",
        status: b.status || "Active",
        sourceTable: "blue_collar_employees",
      }));

      const mgmtRows = (mgmtRes.data || []).map((m: any) => ({
        id: String(m.emp_id || "").trim(),
        emp_code: String(m.emp_id || "").trim(),
        first_name: m.name || m.emp_id,
        name: m.name || m.emp_id,
        department: { dept_name: m.department || "Management" },
        dept_name: m.department || "Management",
        department_id: m.department_id || null,
        position: { position_name: m.designation || "Executive" },
        designation: m.designation || "Executive",
        designation_id: m.designation_id || null,
        contractor: m.contractor || "VME Group",
        sub_contractor: m.contractor || "VME Group",
        location: m.working_location || m.location || "Factory",
        area: m.working_location || m.location || "Factory",
        location_id: m.location_id || null,
        category: "management",
        status: m.status || "Active",
        sourceTable: "vme_management",
      }));

      const slRows = (slRes.data || []).map((l: any) => {
        const code = String(l.employee_code || l.emp_id || "").trim();
        const agencyName = l.subcontractor_name || l.contractor || "Subcontractor";
        return {
          id: code,
          emp_code: code,
          first_name: l.employee_name || l.name || code,
          name: l.employee_name || l.name || code,
          department: { dept_name: l.department || "Production" },
          dept_name: l.department || "Production",
          department_id: l.department_id || null,
          position: { position_name: l.designation || "Labour" },
          designation: l.designation || "Labour",
          designation_id: l.designation_id || null,
          contractor: agencyName,
          sub_contractor: agencyName,
          location: l.working_location || l.location || "Factory",
          area: l.working_location || l.location || "Factory",
          location_id: l.location_id || null,
          category: "subcontractor",
          status: l.status || "Active",
          sourceTable: "subcontractor_labour",
          subcontractor_name: agencyName,
          subcontractor_code: l.subcontractor_code || "",
          bill_type: l.bill_type || "NMR",
        };
      });

      return [...staffRows, ...bcRows, ...mgmtRows, ...slRows];
    },
    staleTime: 5 * 60 * 1000,
  });

  // 2. Compute exact same Inactivity Map as the Employee Page
  const {
    data: inactivityMap,
    isLoading: isInactivityLoading,
    isRefetching,
    refetch: refetchInactivity,
  } = useQuery({
    queryKey: ["workforce_inactivity_subcontractors", dbEmployeesMap ? dbEmployeesMap.size : 0],
    queryFn: async () => computeWorkforceInactivityMap(dbEmployeesMap, 10),
    staleTime: 5 * 60 * 1000,
    enabled: !!dbEmployeesMap && dbEmployeesMap.size > 0,
  });

  const isLoading = isDbDirectLoading || isDbMapLoading || isInactivityLoading;

  // 3. Evaluate exact same Inactivity Rule as the Employee Page (VendorAttendanceTable.tsx)
  const inactiveEmployees = useMemo(() => {
    const list: InactiveEmployeeRecord[] = [];

    (dbDirectEmployees || []).forEach((row: any) => {
      const rawRowCode = String(row.emp_code || row.id || row.employee_id || "");
      const canonicalRowCode = getCanonicalEmpCode(rawRowCode, dbEmployeesMap);
      const unpaddedRowCode = !isNaN(Number(rawRowCode)) ? String(parseInt(rawRowCode, 10)) : rawRowCode;
      const paddedRowCode = !isNaN(Number(rawRowCode)) ? String(parseInt(rawRowCode, 10)).padStart(5, "0") : rawRowCode;
      const deptCode = String(row.department?.dept_code || row.dept_code || "");
      const effStatus = getEmployeeEffectiveStatus(canonicalRowCode || rawRowCode, deptCode);

      const inact = inactivityMap?.get(canonicalRowCode) ||
        inactivityMap?.get(rawRowCode) ||
        inactivityMap?.get(unpaddedRowCode) ||
        inactivityMap?.get(paddedRowCode);

      const explicitStatus = empMap[canonicalRowCode] || empMap[rawRowCode] || empMap[unpaddedRowCode] || empMap[paddedRowCode];
      const rawRowStatus = String(row.status || "").toLowerCase();

      // Inactivity Rule:
      // 1. If HR explicitly marked employee "inactive" in Employee Page switch -> they are INACTIVE
      // 2. If HR explicitly marked employee "active" or approved reactivation -> they are ACTIVE
      // 3. Otherwise: use biometric workforce inactivity (>10 days absence / approval gate)
      let isEmployeeInactive = false;
      if (explicitStatus === "inactive" || effStatus === "inactive" || rawRowStatus === "inactive") {
        isEmployeeInactive = true;
      } else if (inact) {
        isEmployeeInactive = Boolean(inact.isInactive || inact.rejoinedPending);
      } else {
        // Fallback for workers with 0 biometric punches: check 10-day grace period
        const mappedEmp = getDatabaseEmployee(dbEmployeesMap, canonicalRowCode || rawRowCode);
        let creationDate: Date | null = null;
        if (mappedEmp?.created_at) {
          const d = new Date(mappedEmp.created_at);
          if (!isNaN(d.getTime())) creationDate = d;
        }
        const actDate = getEmployeeActivationDate(canonicalRowCode) || getEmployeeActivationDate(rawRowCode);
        const refDate = actDate || creationDate;
        if (refDate && differenceInDays(startOfDay(new Date()), startOfDay(refDate)) < 10) {
          isEmployeeInactive = false;
        } else {
          isEmployeeInactive = true;
        }
      }

      if (isEmployeeInactive) {
        const lastPunchDate = inact?.lastPunchDate || null;
        const lastPunchTime = inact?.lastPunchTime || null;
        const lastPunchDevice = inact?.lastPunchDevice || (inact?.punchSource === "face_kiosk" ? "Face Attendance" : "Biometric");
        const snapshotUrl = inact?.snapshotUrl || null;
        const punchSource = inact?.punchSource || (lastPunchDevice?.toLowerCase().includes("face") ? "face_kiosk" : "biometric");

        // Accurately compute days since last recorded punch:
        let days = 45;
        if (lastPunchDate) {
          try {
            const punchD = parseISO(lastPunchDate);
            if (!isNaN(punchD.getTime())) {
              days = Math.max(0, differenceInDays(startOfDay(new Date()), startOfDay(punchD)));
            } else if (typeof inact?.daysInactive === "number") {
              days = inact.daysInactive;
            }
          } catch (_) {
            days = typeof inact?.daysInactive === "number" ? inact.daysInactive : 45;
          }
        } else if (typeof inact?.daysInactive === "number") {
          days = inact.daysInactive;
        } else {
          days = 45;
        }

        const rawCat = String(row.category || "").toLowerCase();
        const categoryFormatted: "Staff" | "Blue Collar" | "Management" | "Subcontractor" =
          rawCat === "staff" || row.sourceTable === "vme_staff"
            ? "Staff"
            : rawCat === "blue_collar" || row.sourceTable === "blue_collar_employees"
              ? "Blue Collar"
              : rawCat === "management" || row.sourceTable === "vme_management"
                ? "Management"
                : "Subcontractor";

        const rawContractor = row.contractor || row.sub_contractor || row.subcontractor_name;
        const contractorFormatted =
          categoryFormatted === "Staff"
            ? "Staff"
            : categoryFormatted === "Blue Collar"
              ? "Blue Collar Employee"
              : categoryFormatted === "Management"
                ? (rawContractor && rawContractor !== "—" ? rawContractor : "VME Group")
                : (rawContractor || "Subcontractor");

        const deptName = typeof row.department === "object" ? row.department?.dept_name || row.department?.name : row.dept_name || row.department || "—";
        const desigName = typeof row.position === "object" ? row.position?.position_name || row.position?.name : row.designation || row.position || "—";

        list.push({
          id: row.id || rawRowCode || canonicalRowCode,
          emp_id: rawRowCode || canonicalRowCode,
          emp_code: rawRowCode || canonicalRowCode,
          name: row.name || row.first_name || rawRowCode || canonicalRowCode,
          first_name: row.first_name || row.name || rawRowCode || canonicalRowCode,
          category: row.category,
          categoryFormatted,
          contractor: contractorFormatted,
          sub_contractor: row.sub_contractor,
          subcontractor_name: row.subcontractor_name,
          department: row.department,
          dept_name: deptName,
          designation: desigName,
          position: row.position,
          location: row.location || row.working_location || "Factory",
          area: row.area || row.working_location || "Factory",
          sourceTable: row.sourceTable,
          inactivity: inact,
          lastPunchDate,
          lastPunchTime,
          lastPunchDevice,
          snapshotUrl,
          punchSource,
          daysInactive: days,
        });
      }
    });

    return list;
  }, [dbDirectEmployees, dbEmployeesMap, inactivityMap, empMap]);

  // Distinct Contractors list (supports filtering by selected Category if chosen)
  const distinctContractors = useMemo(() => {
    const set = new Set<string>();
    inactiveEmployees.forEach((l) => {
      const matchCat =
        selectedCategory === "ALL" ||
        l.category === selectedCategory ||
        l.categoryFormatted.toLowerCase() === selectedCategory.toLowerCase();

      if (matchCat && l.contractor && l.contractor !== "—") {
        set.add(l.contractor);
      }
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [inactiveEmployees, selectedCategory]);

  // Search filter helper
  const testSearch = (item: InactiveEmployeeRecord, term: string) => {
    if (!term.trim()) return true;
    const q = term.toLowerCase().trim();
    const codeMatch = (item.emp_code || item.emp_id || "").toLowerCase().includes(q);
    const nameMatch = (item.name || "").toLowerCase().includes(q);
    const deptMatch = (item.dept_name || "").toLowerCase().includes(q);
    const desigMatch = (item.designation || "").toLowerCase().includes(q);
    const contractorMatch = (item.contractor || "").toLowerCase().includes(q);
    const catMatch = (item.categoryFormatted || "").toLowerCase().includes(q);
    return codeMatch || nameMatch || deptMatch || desigMatch || contractorMatch || catMatch;
  };

  // Filtered dataset based on search, category, contractor, days range, and date range
  const filteredEmployees = useMemo(() => {
    const base = inactiveEmployees.filter((item) => {
      const days = item.daysInactive;

      // 1. Days inactive filter
      if (daysFilter === "10-20" && (days < 10 || days > 20)) return false;
      if (daysFilter === "20+" && days < 20) return false;
      if (daysFilter === "30+" && days < 30) return false;

      // 2. Category filter
      if (selectedCategory !== "ALL") {
        const itemCat = item.categoryFormatted.toLowerCase();
        const targetCat = selectedCategory.toLowerCase();
        if (itemCat !== targetCat && item.category !== targetCat) {
          return false;
        }
      }

      // 3. Contractor filter
      if (selectedContractor !== "ALL") {
        if (item.contractor.toLowerCase().trim() !== selectedContractor.toLowerCase().trim()) {
          return false;
        }
      }

      // 4. Search 1 filter
      if (!testSearch(item, searchTerm1)) return false;

      // 5. Search 2 filter
      if (!testSearch(item, searchTerm2)) return false;

      // 6. DateRangePicker filter (Last recorded punch date)
      if (dateRange?.from) {
        const punchDateStr = item.lastPunchDate;
        if (!punchDateStr) return false;
        try {
          const pDate = parseISO(punchDateStr);
          const fromDate = startOfDay(dateRange.from);
          const toDate = dateRange.to ? endOfDay(dateRange.to) : endOfDay(dateRange.from);
          if (pDate < fromDate || pDate > toDate) return false;
        } catch (e) {
          return false;
        }
      }

      return true;
    });

    return applyColumnFilters<InactiveEmployeeRecord>(base, colState, (l, colKey) => {
      if (colKey === "emp_id") return l.emp_code;
      if (colKey === "name") return l.name || "—";
      if (colKey === "category") return l.categoryFormatted;
      if (colKey === "contractor") return l.contractor;
      if (colKey === "designation") return l.designation || "—";
      if (colKey === "department") return l.dept_name || "—";
      if (colKey === "lastPunchDate") return l.lastPunchDate || "No punch";
      if (colKey === "daysInactive") return `${l.daysInactive} Days`;
      if (colKey === "status") return l.inactivity?.rejoinedPending ? "Pending Reactivation" : "Inactive";
      return String((l as any)[colKey] ?? "");
    });
  }, [inactiveEmployees, daysFilter, selectedCategory, selectedContractor, searchTerm1, searchTerm2, dateRange, colState]);

  const getInactiveOptions = (key: string): string[] => {
    if (key === "status") return ["Inactive", "Pending Reactivation"];
    const vals = new Set<string>();
    inactiveEmployees.forEach((l) => {
      let v = "";
      if (key === "emp_id") v = l.emp_code;
      else if (key === "name") v = l.name || "";
      else if (key === "category") v = l.categoryFormatted;
      else if (key === "contractor") v = l.contractor;
      else if (key === "designation") v = l.designation || "—";
      else if (key === "department") v = l.dept_name || "—";
      else if (key === "lastPunchDate") v = l.lastPunchDate || "No punch";
      else if (key === "daysInactive") v = `${l.daysInactive} Days`;
      if (v) vals.add(v);
    });
    return Array.from(vals).sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }));
  };

  // Paginated records
  const totalPages = Math.max(1, Math.ceil(filteredEmployees.length / pageSize));
  const paginatedEmployees = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredEmployees.slice(start, start + pageSize);
  }, [filteredEmployees, currentPage, pageSize]);

  // KPI Statistics (Separate counts for Staff, Blue Collar, Subcontractors, Others)
  const stats = useMemo(() => {
    const totalInactive = inactiveEmployees.length;
    const inactiveStaff = inactiveEmployees.filter((l) => l.categoryFormatted === "Staff").length;
    const inactiveBlueCollar = inactiveEmployees.filter((l) => l.categoryFormatted === "Blue Collar").length;
    const inactiveSubcontractor = inactiveEmployees.filter((l) => l.categoryFormatted === "Subcontractor").length;
    const inactiveMgmt = inactiveEmployees.filter((l) => l.categoryFormatted === "Management").length;

    const inactive10to20 = inactiveEmployees.filter((l) => l.daysInactive >= 10 && l.daysInactive <= 20).length;
    const inactive20Plus = inactiveEmployees.filter((l) => l.daysInactive > 20).length;
    const pendingReactivationsCount = inactiveEmployees.filter((l) => Boolean(l.inactivity?.rejoinedPending)).length;

    return {
      totalInactive,
      inactiveStaff,
      inactiveBlueCollar,
      inactiveSubcontractor,
      inactiveMgmt,
      inactive10to20,
      inactive20Plus,
      pendingReactivationsCount,
    };
  }, [inactiveEmployees]);

  // Export handlers
  const handleExportExcel = () => {
    const headers = [
      "Emp Code",
      "Employee Name",
      "Category",
      "Contractor / Agency",
      "Designation",
      "Department",
      "Last Recorded Punch",
      "Days Inactive",
      "Status",
    ];
    const rows = filteredEmployees.map((l) => [
      l.emp_code,
      l.name,
      l.categoryFormatted,
      l.contractor,
      l.designation || "—",
      l.dept_name || "—",
      l.lastPunchTime || l.lastPunchDate || "No Punch in 45 Days",
      l.daysInactive,
      "Inactive (10+ Days)",
    ]);
    exportTableToExcel([headers, ...rows], `Inactive_Employees_${new Date().toISOString().split("T")[0]}`);
    toast.success("Exported Inactive Employees to Excel");
  };

  const handleExportPdf = async () => {
    const headers = [
      "S.No",
      "Emp Code",
      "Employee Name",
      "Category",
      "Contractor / Agency",
      "Designation",
      "Department",
      "Last Recorded Punch",
      "Days Inactive",
      "Status",
    ];
    const rows = filteredEmployees.map((l, idx) => [
      idx + 1,
      l.emp_code,
      l.name,
      l.categoryFormatted,
      l.contractor,
      l.designation || "—",
      l.dept_name || "—",
      l.lastPunchDate || "No Punch in 45 Days",
      `${l.daysInactive} Days`,
      "Inactive (10+ Days)",
    ]);

    await exportTableToPdf(
      headers,
      rows,
      "Inactive Employees Report",
      `Inactive_Employees_${new Date().toISOString().split("T")[0]}.pdf`,
      {
        reportLabel: "Workforce Inactivity (Staff, Blue Collar, Subcontractors & Others)",
        dateLabel: format(new Date(), "dd MMMM yyyy"),
        totalCount: filteredEmployees.length,
      }
    );
    toast.success("Exported Inactive Employees to PDF");
  };

  return (
    <div className="flex flex-col h-[calc(100vh-56px)] bg-background overflow-hidden animate-in fade-in duration-300">
      <div className="p-2.5 sm:p-3 flex flex-col flex-1 min-h-0 gap-2 overflow-hidden">
        {/* Unified Card: Stat Cards, and Filters */}
        <div className="bg-card border border-border rounded-lg p-2.5 shadow-2xs space-y-2 shrink-0">
          {/* 5 Distinct KPI Stat Cards (Compact Tiles) */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
            {/* Card 1: Total Inactive */}
            <div className="bg-muted/40 hover:bg-muted/60 transition-colors border border-border/70 px-2.5 py-1.5 rounded-md flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider truncate">Total Inactive</p>
                <h3 className="text-lg font-black text-rose-600 dark:text-rose-400 leading-tight mt-0.5">{stats.totalInactive}</h3>
                <p className="text-[9px] text-muted-foreground truncate">Absent for &ge; 10 days</p>
              </div>
              <div className="h-7 w-7 rounded-md bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900/60 flex items-center justify-center shrink-0">
                <UserX className="h-3.5 w-3.5 text-rose-600 dark:text-rose-400" />
              </div>
            </div>

            {/* Card 2: Staff */}
            <div className="bg-muted/40 hover:bg-muted/60 transition-colors border border-border/70 px-2.5 py-1.5 rounded-md flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider truncate">Staff Inactive</p>
                <h3 className="text-lg font-black text-blue-600 dark:text-blue-400 leading-tight mt-0.5">{stats.inactiveStaff}</h3>
                <p className="text-[9px] text-muted-foreground truncate">vme_staff</p>
              </div>
              <div className="h-7 w-7 rounded-md bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-900/60 flex items-center justify-center shrink-0">
                <Users className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
              </div>
            </div>

            {/* Card 3: Blue Collar */}
            <div className="bg-muted/40 hover:bg-muted/60 transition-colors border border-border/70 px-2.5 py-1.5 rounded-md flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider truncate">Blue Collar</p>
                <h3 className="text-lg font-black text-amber-600 dark:text-amber-400 leading-tight mt-0.5">{stats.inactiveBlueCollar}</h3>
                <p className="text-[9px] text-muted-foreground truncate">blue_collar</p>
              </div>
              <div className="h-7 w-7 rounded-md bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-900/60 flex items-center justify-center shrink-0">
                <HardHat className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
              </div>
            </div>

            {/* Card 4: Subcontractors */}
            <div className="bg-muted/40 hover:bg-muted/60 transition-colors border border-border/70 px-2.5 py-1.5 rounded-md flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider truncate">Subcontractors</p>
                <h3 className="text-lg font-black text-emerald-600 dark:text-emerald-400 leading-tight mt-0.5">{stats.inactiveSubcontractor}</h3>
                <p className="text-[9px] text-muted-foreground truncate">subcontractor_labour</p>
              </div>
              <div className="h-7 w-7 rounded-md bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900/60 flex items-center justify-center shrink-0">
                <Building2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              </div>
            </div>

            {/* Card 5: Others (Management) */}
            <div className="bg-muted/40 hover:bg-muted/60 transition-colors border border-border/70 px-2.5 py-1.5 rounded-md flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider truncate">Others (Mgmt)</p>
                <h3 className="text-lg font-black text-indigo-600 dark:text-indigo-400 leading-tight mt-0.5">{stats.inactiveMgmt}</h3>
                <p className="text-[9px] text-muted-foreground truncate">vme_management</p>
              </div>
              <div className="h-7 w-7 rounded-md bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-900/60 flex items-center justify-center shrink-0">
                <ShieldAlert className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
              </div>
            </div>
          </div>

          {/* Integrated Filter Controls & Actions on the same row */}
          <div className="pt-1.5 border-t border-border/60 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {/* Search 1 Input */}
              <div className="relative w-44 sm:w-52">
                <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
                <Input
                  placeholder="Search 1 (code, name, dept)..."
                  value={searchTerm1}
                  onChange={(e) => {
                    setSearchTerm1(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="pl-8 text-xs h-7.5 bg-background"
                />
              </div>

              {/* Search 2 Input */}
              <div className="relative w-44 sm:w-52">
                <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
                <Input
                  placeholder="Search 2 (desig, contractor)..."
                  value={searchTerm2}
                  onChange={(e) => {
                    setSearchTerm2(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="pl-8 text-xs h-7.5 bg-background"
                />
              </div>

              {/* Punch Date Range Picker */}
              <DateRangePicker
                date={dateRange}
                setDate={(val) => {
                  setDateRange(val);
                  setCurrentPage(1);
                }}
                placeholder="Punch Date Range"
                className="h-7.5 text-xs w-52"
              />

              {(searchTerm1 || searchTerm2 || selectedCategory !== "ALL" || selectedContractor !== "ALL" || daysFilter !== "all" || dateRange) && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setSearchTerm1("");
                    setSearchTerm2("");
                    setSelectedCategory("ALL");
                    setSelectedContractor("ALL");
                    setDaysFilter("all");
                    setDateRange(undefined);
                    setCurrentPage(1);
                  }}
                  className="text-xs h-7 text-primary px-2 hover:bg-primary/10 cursor-pointer"
                >
                  Reset
                </Button>
              )}
            </div>

            {/* Refresh, Excel, PDF buttons on the same side */}
            <div className="flex items-center gap-1.5 shrink-0">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  refetchDbDirect();
                  refetchDbMap();
                  refetchInactivity();
                  toast.success("Refreshed inactivity data");
                }}
                disabled={isLoading || isRefetching}
                className="text-xs flex items-center gap-1.5 h-7.5 px-2.5 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isRefetching ? "animate-spin" : ""}`} />
                Refresh
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={handleExportExcel}
                disabled={filteredEmployees.length === 0}
                className="text-xs flex items-center gap-1.5 h-7.5 px-2.5 cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                Excel
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={handleExportPdf}
                disabled={filteredEmployees.length === 0}
                className="text-xs flex items-center gap-1.5 h-7.5 px-2.5 cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                PDF
              </Button>
            </div>
          </div>
        </div>

        {/* Inactive Employees Table */}
        <div className="bg-card border border-border rounded-lg shadow-2xs overflow-hidden flex flex-col flex-1 min-h-0">
          {isLoading ? (
            <div className="py-20 text-center text-muted-foreground flex flex-col items-center gap-2">
              <RefreshCw className="w-6 h-6 animate-spin text-primary" />
              <p className="text-sm font-medium">Loading inactive employees...</p>
            </div>
          ) : filteredEmployees.length === 0 ? (
            <div className="py-16 text-center text-muted-foreground space-y-2">
              <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto" />
              <p className="text-sm font-medium text-foreground">No Inactive Employees Found</p>
              <p className="text-xs text-muted-foreground">No records match the active search and filter criteria.</p>
            </div>
          ) : (
            <div className="overflow-auto flex-1 min-h-0 relative">
              <table className="w-full text-xs text-left border-collapse">
                <thead className="sticky top-0 bg-muted z-20 border-b border-border shadow-2xs">
                  <tr className="text-black dark:text-white uppercase font-bold text-[11px] tracking-wider">
                    <th className="py-1.5 px-3 bg-muted sticky left-0 z-30 w-12 text-center border-r border-border/40 text-black dark:text-white font-bold">
                      S.no
                    </th>
                    <th className="py-1.5 px-3 bg-muted sticky left-12 z-30 border-r border-border/40 min-w-[110px] text-black dark:text-white font-bold">
                      <ColumnFilterHeader label="Emp Code" columnKey="emp_id" options={getInactiveOptions("emp_id")} state={colState} onChange={setColState} />
                    </th>
                    <th className="py-1.5 px-3 bg-muted sticky left-[158px] z-30 border-r border-border/40 min-w-[140px] text-black dark:text-white font-bold">
                      <ColumnFilterHeader label="Employee Name" columnKey="name" options={getInactiveOptions("name")} state={colState} onChange={setColState} />
                    </th>
                    <th className="py-1.5 px-3 bg-muted border-r border-border/40 min-w-[120px] text-black dark:text-white font-bold">
                      <ColumnFilterHeader label="Category" columnKey="category" options={getInactiveOptions("category")} state={colState} onChange={setColState} />
                    </th>
                    <th className="py-1.5 px-3 bg-muted border-r border-border/40 min-w-[150px] text-black dark:text-white font-bold">
                      <ColumnFilterHeader label="Contractor / Agency" columnKey="contractor" options={getInactiveOptions("contractor")} state={colState} onChange={setColState} />
                    </th>
                    <th className="py-1.5 px-3 bg-muted text-black dark:text-white font-bold">
                      <ColumnFilterHeader label="Designation" columnKey="designation" options={getInactiveOptions("designation")} state={colState} onChange={setColState} />
                    </th>
                    <th className="py-1.5 px-3 bg-muted text-black dark:text-white font-bold">
                      <ColumnFilterHeader label="Department" columnKey="department" options={getInactiveOptions("department")} state={colState} onChange={setColState} />
                    </th>
                    <th className="py-1.5 px-3 bg-muted text-black dark:text-white font-bold">
                      <ColumnFilterHeader label="Last Recorded Punch" columnKey="lastPunchDate" options={getInactiveOptions("lastPunchDate")} state={colState} onChange={setColState} />
                    </th>
                    <th className="py-1.5 px-3 text-center bg-muted text-black dark:text-white font-bold">
                      <ColumnFilterHeader label="Days Inactive" columnKey="daysInactive" options={getInactiveOptions("daysInactive")} state={colState} onChange={setColState} />
                    </th>
                    <th className="py-1.5 px-3 text-center bg-muted text-black dark:text-white font-bold">
                      <ColumnFilterHeader label="Status" columnKey="status" options={["Inactive"]} state={colState} onChange={setColState} />
                    </th>
                    <th className="py-1.5 px-3 text-center bg-muted text-black dark:text-white font-bold">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {paginatedEmployees.map((emp, idx) => {
                    const days = emp.daysInactive;
                    const isVeryLong = days >= 20;

                    const catBadge =
                      emp.categoryFormatted === "Staff"
                        ? "bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20"
                        : emp.categoryFormatted === "Blue Collar"
                          ? "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20"
                          : emp.categoryFormatted === "Management"
                            ? "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border-indigo-500/20"
                            : "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20";

                    return (
                      <tr
                        key={emp.emp_code}
                        className="hover:bg-muted/30 transition-colors group"
                      >
                        <td className="py-1 px-3 font-mono text-[11px] text-muted-foreground text-center bg-card sticky left-0 z-10 w-12 border-r border-border/30">
                          {(currentPage - 1) * pageSize + idx + 1}
                        </td>
                        <td className="py-1 px-3 font-mono font-bold text-primary whitespace-nowrap bg-card sticky left-12 z-10 border-r border-border/30 min-w-[110px]">
                          {emp.emp_code}
                        </td>
                        <td className="py-1 px-3 font-semibold text-foreground whitespace-nowrap bg-card sticky left-[158px] z-10 border-r border-border/30 min-w-[140px]">
                          {emp.name || "—"}
                        </td>
                        <td className="py-1 px-3 whitespace-nowrap border-r border-border/30 min-w-[120px]">
                          <span className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold border ${catBadge}`}>
                            {emp.categoryFormatted}
                          </span>
                        </td>
                        <td className="py-1 px-3 text-foreground font-medium whitespace-nowrap border-r border-border/30 min-w-[150px]">
                          {emp.contractor}
                        </td>
                        <td className="py-1 px-3 text-muted-foreground whitespace-nowrap">
                          {emp.designation || "—"}
                        </td>
                        <td className="py-1 px-3 text-muted-foreground whitespace-nowrap">
                          {emp.dept_name || "—"}
                        </td>
                        <td className="py-1 px-3 whitespace-nowrap">
                          {emp.lastPunchDate ? (
                            <div>
                              <div className="font-mono font-medium text-foreground text-xs">
                                {emp.lastPunchDate}
                                {emp.lastPunchTime && (
                                  <span className="text-[10px] text-muted-foreground ml-1 font-normal">
                                    ({emp.lastPunchTime.split(" ")[1]} {emp.lastPunchTime.split(" ")[2]})
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-muted-foreground flex items-center gap-1 mt-0.5 whitespace-nowrap">
                                {emp.snapshotUrl || emp.punchSource === "face_kiosk" || (emp.lastPunchDevice && emp.lastPunchDevice.toLowerCase().includes("face")) ? (
                                  <span className="inline-flex items-center gap-1 text-purple-600 dark:text-purple-400 font-semibold bg-purple-50 dark:bg-purple-950/40 px-1.5 py-0.5 rounded border border-purple-200 dark:border-purple-800 text-[10px]">
                                    <Camera className="w-3 h-3" /> Face Attendance
                                  </span>
                                ) : (
                                  <span className="text-[10px]">{emp.lastPunchDevice || "Biometric"}</span>
                                )}
                              </div>
                            </div>
                          ) : (
                            <span className="text-rose-500/80 italic text-[11px]">No punch in 45 days</span>
                          )}
                        </td>
                        <td className="py-1 px-3 text-center whitespace-nowrap">
                          <span className={`inline-flex items-center font-mono font-bold text-[11px] px-2 py-0.5 rounded-full ${isVeryLong
                              ? "bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 border border-rose-300 dark:border-rose-800"
                              : "bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-300 dark:border-amber-800"
                            }`}>
                            {days} Days
                          </span>
                        </td>
                        <td className="py-1 px-3 text-center whitespace-nowrap">
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold uppercase bg-rose-600 text-white shadow-2xs leading-tight">
                            Inactive
                          </span>
                        </td>
                        <td className="py-1 px-3 text-center whitespace-nowrap">
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-6 px-2 text-xs text-primary hover:text-primary hover:bg-primary/10 inline-flex items-center gap-1 cursor-pointer"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedEmployee(emp);
                            }}
                          >
                            <Eye className="w-3 h-3" />
                            <span>View</span>
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Pagination Controls - With Showing X of Y Inactive Employees */}
          {filteredEmployees.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 px-3 py-1.5 bg-card border-t border-border text-xs shrink-0">
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-1.5">
                  <span className="text-muted-foreground font-medium">Rows per page:</span>
                  <Select value={String(pageSize)} onValueChange={(v) => { setPageSize(Number(v)); setCurrentPage(1); }}>
                    <SelectTrigger className="h-7 w-[72px] text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="10">10</SelectItem>
                      <SelectItem value="20">20</SelectItem>
                      <SelectItem value="50">50</SelectItem>
                      <SelectItem value="100">100</SelectItem>
                      <SelectItem value="99999">All</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <span className="text-xs text-muted-foreground font-medium border-l border-border/60 pl-3">
                  Showing <strong className="text-foreground font-semibold">{paginatedEmployees.length}</strong> of <strong className="text-foreground font-semibold">{filteredEmployees.length}</strong> inactive employees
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
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    disabled={currentPage === 1}
                    className="h-7 px-2.5 text-xs cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5 mr-0.5" /> Prev
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                    disabled={currentPage === totalPages}
                    className="h-7 px-2.5 text-xs cursor-pointer"
                  >
                    Next <ChevronRight className="w-3.5 h-3.5 ml-0.5" />
                  </Button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Employee Inactivity Details Dialog */}
      <Dialog open={!!selectedEmployee} onOpenChange={(open) => !open && setSelectedEmployee(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-bold">
              <AlertTriangle className="w-5 h-5 text-rose-600 dark:text-rose-400" />
              Inactive Employee Details
            </DialogTitle>
            <DialogDescription className="text-xs">
              Biometric inactivity record and details
            </DialogDescription>
          </DialogHeader>

          {selectedEmployee && (
            <div className="space-y-4 py-2 text-xs">
              {/* Live Face Capture Proof for Face Attendance punches */}
              {(selectedEmployee.snapshotUrl || selectedEmployee.punchSource === "face_kiosk" || (selectedEmployee.lastPunchDevice && selectedEmployee.lastPunchDevice.toLowerCase().includes("face"))) && (
                <div className="p-3 bg-purple-50/50 dark:bg-purple-950/20 rounded-lg border border-purple-200 dark:border-purple-800 flex items-center gap-3">
                  {selectedEmployee.snapshotUrl ? (
                    <img
                      src={selectedEmployee.snapshotUrl}
                      alt="Live Face Capture"
                      className="w-16 h-16 object-cover rounded-md border border-purple-300 dark:border-purple-700 shadow-sm"
                    />
                  ) : (
                    <div className="w-16 h-16 rounded-md bg-purple-100 dark:bg-purple-900/50 border border-purple-300 dark:border-purple-700 flex items-center justify-center text-purple-600">
                      <Camera className="w-6 h-6" />
                    </div>
                  )}
                  <div>
                    <span className="text-[11px] font-bold text-purple-700 dark:text-purple-300 flex items-center gap-1">
                      <Camera className="w-3.5 h-3.5" /> Live Face Capture Proof
                    </span>
                    <p className="text-[11px] text-muted-foreground mt-0.5">
                      Captured at {selectedEmployee.lastPunchDevice || "Face Attendance"} on {selectedEmployee.inactivity?.rejoinedPunchTime || selectedEmployee.lastPunchDate || "Recent Punch"}
                    </p>
                  </div>
                </div>
              )}

              {selectedEmployee.inactivity?.rejoinedPending ? (
                <div className="p-3 bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-800 rounded-md text-amber-900 dark:text-amber-200 leading-relaxed">
                  <div className="font-bold flex items-center gap-1.5 text-amber-800 dark:text-amber-300">
                    <AlertTriangle className="w-4 h-4 text-amber-600" />
                    Punched Attendance Today &mdash; Pending HR Reactivation
                  </div>
                  <p className="mt-1 text-[11px]">
                    Employee <strong>{selectedEmployee.name}</strong> was absent for <strong>{selectedEmployee.daysInactive} days</strong> and punched attendance today at <strong>{selectedEmployee.inactivity.rejoinedPunchTime}</strong>. They remain inactive until reviewed and approved by HR.
                  </p>
                  <div className="mt-2.5">
                    <Link
                      to="/hr/approvals"
                      search={{ tab: "reactivations" }}
                      className="inline-flex items-center gap-1 px-3 py-1 rounded bg-amber-600 hover:bg-amber-700 text-white font-semibold text-[11px] shadow-xs"
                    >
                      Go to Reactivations Approval Page <ChevronRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                </div>
              ) : (
                <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 rounded-md text-rose-900 dark:text-rose-200 leading-relaxed font-medium">
                  Employee <strong>{selectedEmployee.name}</strong> <span className="font-mono">({selectedEmployee.emp_code})</span> has not recorded any biometric punch for <strong>{selectedEmployee.daysInactive} days</strong>.
                </div>
              )}

              <div className="grid grid-cols-2 gap-2.5 bg-muted/40 p-3.5 rounded-md border border-border">
                <div>
                  <span className="text-muted-foreground block text-[11px]">Emp Code</span>
                  <span className="font-mono font-bold text-foreground text-sm">{selectedEmployee.emp_code}</span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px]">Employee Name</span>
                  <span className="font-bold text-foreground text-sm">{selectedEmployee.name || "—"}</span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px]">Category</span>
                  <span className="font-semibold text-foreground">{selectedEmployee.categoryFormatted}</span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px]">Contractor / Agency</span>
                  <span className="font-semibold text-indigo-700 dark:text-indigo-300">{selectedEmployee.contractor}</span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px]">Designation</span>
                  <span className="font-semibold text-foreground">{selectedEmployee.designation || "—"}</span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px]">Department</span>
                  <span className="font-medium text-foreground">{selectedEmployee.dept_name || "—"}</span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px]">Days Inactive</span>
                  <span className="font-mono font-bold text-rose-600 dark:text-rose-400">{selectedEmployee.daysInactive} Days</span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px]">Status</span>
                  {selectedEmployee.inactivity?.rejoinedPending ? (
                    <span className="font-bold text-amber-600 dark:text-amber-400">Pending Reactivation</span>
                  ) : (
                    <span className="font-semibold text-rose-600 dark:text-rose-400">Inactive (&ge; 10 Days)</span>
                  )}
                </div>
                <div className="col-span-2">
                  <span className="text-muted-foreground block text-[11px]">Last Recorded Punch</span>
                  <div className="flex flex-wrap items-center gap-2 mt-0.5">
                    <span className="font-mono font-semibold text-foreground">
                      {selectedEmployee.lastPunchDate
                        ? `${selectedEmployee.lastPunchDate} ${selectedEmployee.lastPunchTime ? selectedEmployee.lastPunchTime.split(" ")[1] + " " + selectedEmployee.lastPunchTime.split(" ")[2] : ""}`
                        : "No Punch in 45 Days"}
                    </span>
                    {selectedEmployee.lastPunchDate && (
                      <span className="text-[11px] font-medium text-purple-700 dark:text-purple-300 bg-purple-50 dark:bg-purple-950/40 px-2 py-0.5 rounded border border-purple-200 dark:border-purple-800 flex items-center gap-1">
                        {selectedEmployee.snapshotUrl || selectedEmployee.punchSource === "face_kiosk" || (selectedEmployee.lastPunchDevice && selectedEmployee.lastPunchDevice.toLowerCase().includes("face")) ? (
                          <>
                            <Camera className="w-3 h-3 text-purple-600" /> Face Attendance
                          </>
                        ) : (
                          selectedEmployee.lastPunchDevice || "Biometric Device"
                        )}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <DialogFooter className="pt-2">
                <Button variant="outline" size="sm" onClick={() => setSelectedEmployee(null)}>
                  Close
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
