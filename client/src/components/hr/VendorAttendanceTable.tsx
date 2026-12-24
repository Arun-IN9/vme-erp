import { useState, useMemo, useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Search, Download, Building2, AlertCircle, Pencil, Trash2, Users, Plus, FileSpreadsheet, FileText } from "lucide-react";
import { useDatabaseEmployees, getDatabaseEmployee, getCanonicalEmpCode, type DatabaseEmployee } from "@/lib/db-employees";
import { formatJsonValue } from "@/lib/attendance-api";
import { exportAttendanceToExcel, exportTableToExcel, exportMultiSheetExcel } from "@/lib/excel";
import { exportTableToPdf } from "@/lib/pdf";
import { useRole } from "@/lib/roles";
import { StatusBadge } from "@/components/StatusBadge";
import { getEmployeeEffectiveStatus, setEmployeeStatus, getEmployeeStatusMap, useHRStatuses, getEmployeeActivationDate } from "@/lib/hr-status";
import { registerAndApproveReactivation, deactivateWorkerDirectly } from "@/lib/reactivations";
import { computeWorkforceInactivityMap, updateInactivityRecord, syncWorkforceStatusToDatabase } from "@/lib/attendance-inactivity";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { differenceInDays, startOfDay } from "date-fns";
import {
  ColumnFilterHeader,
  applyColumnFilters,
  emptyColumnFilterState,
  type ColumnFilterState,
} from "@/components/ui/column-filter";

interface VendorAttendanceTableProps {
  title: string;
  data: Record<string, any>[];
  totalCount: number;
  isLoading: boolean;
  error: Error | null;
  isEmployeePage?: boolean;
  onAddEmployee?: () => void;
  onEdit?: (item: Record<string, any>) => void;
  onDelete?: (item: Record<string, any>) => void;
  onEmpCodeClick?: (item: Record<string, any>) => void;
  onRowClick?: (item: Record<string, any>) => void;
  explicitDepartments?: { code: string; name: string }[];
  dateRange?: { from?: Date; to?: Date };
  searchTerm?: string;
  onSearchChange?: (val: string) => void;
  searchTerm2?: string;
  onSearch2Change?: (val: string) => void;
}

/**
 * Format raw JSON keys into UPPERCASE column headers with spaces
 * e.g. dept_code -> DEPT CODE, first_name -> FIRST NAME
 */
function formatColumnHeader(key: string): string {
  if (!key) return "";
  if (key === "employee_id") return "EMPLOYEE ID";
  if (key === "employee_name") return "EMPLOYEE NAME";
  if (key === "location_code") return "LOCATION CODE";
  if (key === "location_name") return "LOCATION NAME";
  if (key === "coordinates") return "CO-ORDINATES";
  if (key === "position_code") return "DESIGNATION CODE";
  if (key === "position_name") return "DESIGNATION NAME";
  if (key === "area_code") return "AREA CODE";
  if (key === "area_name") return "AREA NAME";
  if (key === "department_id" || key === "dept_id") return "DEPARTMENT ID";
  if (key === "department_name" || key === "dept_name") return "DEPARTMENT NAME";
  if (key === "position" || key === "designation") return "DESIGNATION";
  if (key === "category") return "CATEGORY";
  if (key === "areaName" || key === "area_name" || key === "area") return "AREA NAME";
  if (key === "terminalAlias" || key === "terminal_alias") return "TERMINAL ALIAS";
  if (key === "contractor" || key === "sub_contractor") return "CONTRACTOR";
  if (key === "department" || key === "dept_name") return "DEPARTMENT";
  if (key === "check_in") return "CHECK IN";
  if (key === "check_out") return "CHECK OUT";
  if (key === "work_hrs" || key === "work_hours") return "WORK HOURS";
  if (key === "total_hrs" || key === "total_hours") return "TOTAL HOURS";
  if (key === "status") return "STATUS";
  return key.replace(/_/g, " ").toUpperCase();
}

export function VendorAttendanceTable({
  title,
  data,
  totalCount,
  isLoading,
  error,
  isEmployeePage = false,
  onAddEmployee,
  onEdit,
  onDelete,
  onEmpCodeClick,
  onRowClick,
  explicitDepartments,
  dateRange,
  searchTerm: externalSearchTerm,
  onSearchChange,
  searchTerm2: externalSearchTerm2,
  onSearch2Change,
}: VendorAttendanceTableProps) {
  const role = useRole();
  const qc = useQueryClient();
  const isAdminOrHR = role === "Admin" || role === "HR Admin";
  const { empMap } = useHRStatuses(); // Re-render instantly when status changes
  const { data: dbEmployeesMap } = useDatabaseEmployees();

  // Fetch department overrides from the 4 HR tables & departments master
  const { data: dbEmpDepts } = useQuery({
    queryKey: ["vendor_table_db_emp_depts"],
    queryFn: async () => {
      const [staffRes, mgmtRes, bcRes, subRes, deptsRes] = await Promise.all([
        (supabase as any).from("vme_staff").select("emp_id, department_id"),
        (supabase as any).from("vme_management").select("emp_id, department_id"),
        (supabase as any).from("blue_collar_employees").select("emp_id, department_id"),
        (supabase as any).from("subcontractor_labour").select("employee_code, department_id"),
        (supabase as any).from("departments").select("*")
      ]);
      const deptsMap = new Map<string, string>();
      (deptsRes.data || []).forEach((d: any) => {
        const id = String(d.department_id || d.id || d.dept_code || "");
        const name = d.department_name || d.name || d.dept_name || "";
        if (id && name) deptsMap.set(id, name);
      });

      const empDeptMap = new Map<string, string>();
      const registerDept = (rawCode: unknown, rawDeptId: unknown) => {
        const code = String(rawCode ?? "").trim();
        if (!code) return;
        const unpadded = !isNaN(Number(code)) ? String(parseInt(code, 10)) : code;
        const padded = !isNaN(Number(code)) ? String(parseInt(code, 10)).padStart(5, "0") : code;
        const dId = String(rawDeptId || "");
        const dName = deptsMap.get(dId);
        if (dName) {
          empDeptMap.set(code, dName);
          empDeptMap.set(unpadded, dName);
          empDeptMap.set(padded, dName);
        }
      };

      (staffRes.data || []).forEach((c: any) => registerDept(c.emp_id, c.department_id));
      (mgmtRes.data || []).forEach((c: any) => registerDept(c.emp_id, c.department_id));
      (bcRes.data || []).forEach((c: any) => registerDept(c.emp_id, c.department_id));
      (subRes.data || []).forEach((c: any) => registerDept(c.employee_code, c.department_id));
      return empDeptMap;
    },
    staleTime: 10 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
  });

  const { data: inactivityMap } = useQuery({
    queryKey: ["workforce_inactivity_subcontractors", dbEmployeesMap ? dbEmployeesMap.size : 0],
    queryFn: async () => computeWorkforceInactivityMap(dbEmployeesMap, 10),
    staleTime: 5 * 60 * 1000,
    enabled: !!dbEmployeesMap && dbEmployeesMap.size > 0,
  });

  // Automatically synchronize Active/Inactive status to Supabase tables
  useEffect(() => {
    if (inactivityMap && inactivityMap.size > 0) {
      void syncWorkforceStatusToDatabase(inactivityMap, dbEmployeesMap, true);
    }
  }, [inactivityMap, dbEmployeesMap]);

  const [localSearchTerm, setLocalSearchTerm] = useState("");
  const searchTerm = externalSearchTerm !== undefined ? externalSearchTerm : localSearchTerm;
  const handleSearchTermChange = (val: string) => {
    if (onSearchChange) onSearchChange(val);
    setLocalSearchTerm(val);
  };

  const [localSearchTerm2, setLocalSearchTerm2] = useState("");
  const searchTerm2 = externalSearchTerm2 !== undefined ? externalSearchTerm2 : localSearchTerm2;
  const handleSearch2TermChange = (val: string) => {
    if (onSearch2Change) onSearch2Change(val);
    setLocalSearchTerm2(val);
  };
  const [selectedDept, setSelectedDept] = useState<string>("all");
  const [blueCollarFilterActive, setBlueCollarFilterActive] = useState(false);
  const [staffFilterActive, setStaffFilterActive] = useState(false);
  const [othersFilterActive, setOthersFilterActive] = useState(false);
  const [colState, setColState] = useState<ColumnFilterState>(emptyColumnFilterState);

  // Pagination states
  const [currentPage, setCurrentPage] = useState(1);
  const [rowsPerPage, setRowsPerPage] = useState(20);

  const PREFERRED_COLUMN_ORDER = [
    "employee_id",
    "emp_code",
    "employee_name",
    "first_name",
    "contractor",
    "sub_contractor",
    "department",
    "designation",
    "position",
    "category",
    "areaName",
    "area_name",
    "area",
    "primaryLocation",
    "activeLocation",
    "terminalAlias",
    "terminal_alias",
    "check_in",
    "check_out",
    "work_hrs",
    "work_hours",
    "total_hrs",
    "total_hours",
    "status",
    "location_code",
    "location_name",
    "coordinates",
    "position_code",
    "position_name",
    "area_code",
    "department_id",
    "department_name",
  ];

  // Extract dynamic unique JSON keys across all data items
  const jsonKeys = useMemo(() => {
    if (!data || data.length === 0) return [];
    const keysSet = new Set<string>();
    data.forEach((item) => {
      Object.keys(item).forEach((key) => keysSet.add(key));
    });
    const filtered = Array.from(keysSet).filter(
      (k) =>
        !k.startsWith("_") &&
        (isEmployeePage || k !== "emp_code") &&
        k !== "id" &&
        k !== "dept_code" &&
        k !== "dept_name" &&
        k !== "raw" &&
        k !== "name" &&
        k !== "empCode" &&
        k !== "checkInTime" &&
        k !== "checkOutTime" &&
        k !== "isRelocated" &&
        k !== "is_relocated" &&
        k.toLowerCase() !== "isrelocated"
    );

    return filtered.sort((a, b) => {
      const idxA = PREFERRED_COLUMN_ORDER.indexOf(a);
      const idxB = PREFERRED_COLUMN_ORDER.indexOf(b);
      if (idxA !== -1 && idxB !== -1) return idxA - idxB;
      if (idxA !== -1) return -1;
      if (idxB !== -1) return 1;
      return a.localeCompare(b);
    });
  }, [data, isEmployeePage]);

  // Helper to identify employee categories cleanly
  const isOthersEmployee = (item: any, mappedEmp: DatabaseEmployee | null): boolean => {
    const category = String(item.category ?? "").toLowerCase();
    const sourceTable = item.sourceTable || mappedEmp?.sourceTable;
    const contractor = String(mappedEmp?.contractor || item.contractor || item.sub_contractor || "").toLowerCase();
    return (
      sourceTable === "vme_management" ||
      item._isMgmt === true ||
      category === "management" ||
      category === "others" ||
      contractor === "vme group" ||
      contractor === "others" ||
      contractor === "management"
    );
  };

  const isBlueCollarEmployee = (item: any, mappedEmp: DatabaseEmployee | null): boolean => {
    const deptObj = item.department;
    const deptCode = String(deptObj?.dept_code ?? item.dept_code ?? item._dept_code ?? "");
    const deptName = String(deptObj?.dept_name ?? item.dept_name ?? "").toLowerCase();
    const category = String(item.category ?? "").toLowerCase();
    const sourceTable = item.sourceTable || mappedEmp?.sourceTable;
    const contractor = String(mappedEmp?.contractor || item.contractor || item.sub_contractor || "").toLowerCase();
    return (
      sourceTable === "blue_collar_employees" ||
      item._isRathinam === true ||
      category === "blue_collar" ||
      category === "rathinam" ||
      category === "blue collar employee" ||
      contractor === "blue collar employee" ||
      contractor === "rathinam" ||
      contractor === "rathinam engineering" ||
      deptCode === "3" ||
      deptName.includes("rathinam") ||
      deptName.includes("blue collar")
    );
  };

  const isStaffEmployee = (item: any, mappedEmp: DatabaseEmployee | null): boolean => {
    if (isOthersEmployee(item, mappedEmp) || isBlueCollarEmployee(item, mappedEmp)) return false;
    const empCode = String(item.emp_code || item.id || item.employee_id || "").trim();
    const category = String(item.category ?? "").toLowerCase();
    const sourceTable = item.sourceTable || mappedEmp?.sourceTable;
    const deptObj = item.department;
    const deptName = String(deptObj?.dept_name ?? item.dept_name ?? "").toLowerCase();
    const contractor = String(item.contractor ?? item.sub_contractor ?? mappedEmp?.contractor ?? "").toLowerCase();
    return (
      sourceTable === "vme_staff" ||
      mappedEmp?.contractor === "Staff" ||
      mappedEmp?.isStaff === true ||
      item.isStaff === true ||
      item._isStaff === true ||
      category === "staff" ||
      deptName.includes("staff") ||
      contractor === "staff" ||
      (empCode.startsWith("00") && empCode.length >= 4 && !sourceTable)
    );
  };

  // Extract unique departments / subcontractors with exact member counts for dropdown without duplicate names
  const availableDepartments = useMemo(() => {
    if (!isEmployeePage) return [];
    const deptsMap = new Map<string, { code: string; name: string; count: number }>();

    // Add any explicit departments passed as props (only valid sub-contractors)
    if (explicitDepartments && explicitDepartments.length > 0) {
      explicitDepartments.forEach((d) => {
        const cleanName = String(d.name || "").trim();
        const nameLow = cleanName.toLowerCase();
        if (cleanName && cleanName !== "—" && cleanName !== "Department" && !deptsMap.has(nameLow)) {
          deptsMap.set(nameLow, { code: d.code || "", name: cleanName, count: 0 });
        }
      });
    }

    if (data) {
      data.forEach((item) => {
        const empCode = String(item.emp_code || item.id || "").trim();
        const mappedEmp = empCode ? getDatabaseEmployee(dbEmployeesMap, empCode) : null;

        if (isStaffEmployee(item, mappedEmp) || isBlueCollarEmployee(item, mappedEmp) || isOthersEmployee(item, mappedEmp)) {
          return;
        }

        const deptObj = item.department;
        let code = "";
        let deptName = "";
        if (deptObj && typeof deptObj === "object") {
          code = String(deptObj.dept_code || deptObj.id || "");
          deptName = String(deptObj.dept_name || "");
        } else if (item.dept_name || item.dept_code) {
          code = String(item.dept_code || "");
          deptName = String(item.dept_name || "");
        }

        const subContractorName = (mappedEmp?.contractor && mappedEmp.contractor !== "—")
          ? mappedEmp.contractor
          : (deptName || item.contractor || item.sub_contractor || "—");

        const cleanName = String(subContractorName || "").trim();
        const nameLow = cleanName.toLowerCase();

        if (cleanName && cleanName !== "—" && cleanName !== "Department" && !nameLow.includes("staff")) {
          if (!deptsMap.has(nameLow)) {
            deptsMap.set(nameLow, { code, name: cleanName, count: 0 });
          }
          deptsMap.get(nameLow)!.count += 1;
        }
      });
    }

    return Array.from(deptsMap.values()).sort((a, b) => String(a?.name || "").localeCompare(String(b?.name || "")));
  }, [data, isEmployeePage, dbEmployeesMap, explicitDepartments]);

  // Count Blue Collar Employees
  const blueCollarCount = useMemo(() => {
    if (!data) return 0;
    return data.filter((item) => {
      const empCode = String(item.emp_code || item.id || "").trim();
      const mappedEmp = empCode ? getDatabaseEmployee(dbEmployeesMap, empCode) : null;
      return isBlueCollarEmployee(item, mappedEmp);
    }).length;
  }, [data, dbEmployeesMap]);

  // Count Staff employees
  const staffCount = useMemo(() => {
    if (!data) return 0;
    return data.filter((item) => {
      const empCode = String(item.emp_code || item.id || "").trim();
      const mappedEmp = empCode ? getDatabaseEmployee(dbEmployeesMap, empCode) : null;
      return isStaffEmployee(item, mappedEmp);
    }).length;
  }, [data, dbEmployeesMap]);

  // Count Others (vme_management) employees
  const othersCount = useMemo(() => {
    if (!data) return 0;
    return data.filter((item) => {
      const empCode = String(item.emp_code || item.id || "").trim();
      const mappedEmp = empCode ? getDatabaseEmployee(dbEmployeesMap, empCode) : null;
      return isOthersEmployee(item, mappedEmp);
    }).length;
  }, [data, dbEmployeesMap]);

  const getRowValue = (row: any, key: string): string => {
    if (key === "status") {
      const rawRowCode = String(row.emp_code || row.id || row.employee_id || "");
      const canonicalRowCode = getCanonicalEmpCode(rawRowCode, dbEmployeesMap);
      const unpaddedRowCode = !isNaN(Number(rawRowCode)) ? String(parseInt(rawRowCode, 10)) : rawRowCode;
      const paddedRowCode = !isNaN(Number(rawRowCode)) ? String(parseInt(rawRowCode, 10)).padStart(5, "0") : rawRowCode;
      const deptCode = String(row.department?.dept_code || row.dept_code || "");
      const effStatus = getEmployeeEffectiveStatus(canonicalRowCode || rawRowCode, deptCode);
      const inact = inactivityMap?.get(canonicalRowCode) || inactivityMap?.get(rawRowCode) || inactivityMap?.get(unpaddedRowCode) || inactivityMap?.get(paddedRowCode);
      const rawStatus = empMap[canonicalRowCode] || empMap[rawRowCode] || empMap[unpaddedRowCode] || empMap[paddedRowCode];

      const rawRowStatus = String(row.status || "").toLowerCase();

      // Explicit manual deactivation
      if (rawStatus === "inactive" || effStatus === "inactive" || rawRowStatus === "inactive") {
        return "Inactive";
      }

      // Authoritative biometric workforce inactivity rule (including 10-day reactivation grace)
      if (inact) {
        return (inact.isInactive || inact.rejoinedPending) ? "Inactive" : "Active";
      }

      // While inactivityMap is still loading from EasyTimePro (or unavailable), show DB status immediately
      if (!inactivityMap) {
        return (rawRowStatus === "inactive" || rawRowStatus === "false") ? "Inactive" : "Active";
      }

      // Fallback check for newly registered or reactivated employees within 10-day grace period
      const mappedEmp = getDatabaseEmployee(dbEmployeesMap, canonicalRowCode || rawRowCode);
      let creationDate: Date | null = null;
      if (mappedEmp?.created_at) {
        const d = new Date(mappedEmp.created_at);
        if (!isNaN(d.getTime())) creationDate = d;
      }
      const actDate = getEmployeeActivationDate(canonicalRowCode) || getEmployeeActivationDate(rawRowCode);
      const refDate = actDate || creationDate;
      if (refDate) {
        const daysDiff = differenceInDays(startOfDay(new Date()), startOfDay(refDate));
        if (daysDiff < 10) {
          return "Active";
        }
      }

      // If no biometric punch records exist and outside grace period -> Inactive
      return "Inactive";
    }

    const cleanCode = String(row.emp_code || row.id || "").trim();
    const mappedEmp = cleanCode ? getDatabaseEmployee(dbEmployeesMap, cleanCode) : null;
    const unpadded = !isNaN(Number(cleanCode)) ? String(parseInt(cleanCode, 10)) : cleanCode;
    const padded = !isNaN(Number(cleanCode)) ? String(parseInt(cleanCode, 10)).padStart(5, "0") : cleanCode;

    if (key === "employee_name" || key === "first_name" || key === "name") {
      if (mappedEmp?.name && mappedEmp.name !== cleanCode && isNaN(Number(mappedEmp.name))) return mappedEmp.name;
      const rawName = row.first_name || row.name || row.employee_name;
      if (rawName && rawName !== cleanCode && isNaN(Number(rawName))) return rawName;
      return "—";
    }
    if (key === "sub_contractor" || key === "contractor") {
      const isStaff = isStaffEmployee(row, mappedEmp);
      if (isStaff) return "Staff";
      const isBC = isBlueCollarEmployee(row, mappedEmp);
      if (isBC) return "Blue Collar Employee";
      const isMgmt = isOthersEmployee(row, mappedEmp);
      if (isMgmt) return (mappedEmp?.contractor && mappedEmp.contractor !== "—") ? mappedEmp.contractor : "VME Group";

      const subName = (mappedEmp?.contractor && mappedEmp.contractor !== "—" && mappedEmp.contractor !== "Staff" && mappedEmp.contractor !== "Blue Collar Employee" && mappedEmp.contractor.toLowerCase() !== "external / unmapped") ? mappedEmp.contractor : null;
      const rawSub = row.contractor || row.sub_contractor || row.subcontractor || row.vendor;
      const isValidRaw = rawSub && rawSub !== "Department" && rawSub !== "Staff" && rawSub !== "Blue Collar Employee" && rawSub !== "Rathinam Engineering" && rawSub.toLowerCase() !== "external / unmapped";
      let finalVal = subName || (isValidRaw ? rawSub : null) || "—";
      if (finalVal.toLowerCase().includes("rathinam")) {
        return "Blue Collar Employee";
      }
      if (finalVal.toLowerCase() === "external / unmapped" || finalVal.toLowerCase() === "department") {
        return "—";
      }
      return finalVal;
    }
    if (key === "department") {
      const dbDeptName = dbEmpDepts?.get(cleanCode) || dbEmpDepts?.get(unpadded) || dbEmpDepts?.get(padded);
      if (dbDeptName && dbDeptName.toLowerCase() !== "department") return dbDeptName;
      if (mappedEmp?.department && mappedEmp.department !== "—" && mappedEmp.department.toLowerCase() !== "department") return mappedEmp.department;
      const rawDeptName = typeof row.department === "object" ? row.department?.dept_name || row.department?.name : (typeof row.department === "string" ? row.department : row.dept_name);
      if (rawDeptName && rawDeptName !== "—" && rawDeptName.toLowerCase() !== "department") {
        return rawDeptName;
      }
      return isEmployeePage ? "Production" : "—";
    }
    if (key === "position" || key === "designation") {
      if (mappedEmp?.designation && mappedEmp.designation !== "—" && mappedEmp.designation.toLowerCase() !== "position") return mappedEmp.designation;
      const pos = typeof row.position === "object" ? row.position?.position_name || row.position?.name : row.position || row.designation || row.position_name;
      if (pos && pos !== "—" && String(pos).toLowerCase() !== "position") {
        return pos;
      }
      return "—";
    }
    if (key === "location") {
      if (mappedEmp?.location && mappedEmp.location !== "—") return mappedEmp.location;
      return row.location || row.city || row.location_name || "—";
    }
    if (key === "birthday" && !row.birthday && row.dob) return String(row.dob);

    const val = row[key];
    if (val === null || val === undefined || val === "") return "—";
    return String(formatJsonValue(val));
  };

  const getColumnOptions = (key: string): string[] => {
    if (key === "status") return ["Active", "Inactive"];
    const vals = new Set<string>();
    (data || []).forEach((row) => {
      const v = getRowValue(row, key);
      if (v !== null && v !== undefined && v !== "" && v !== "—") {
        if (typeof v === "object") {
          const str = String((v as any).name || (v as any).dept_name || (v as any).position_name || (v as any).value || "").trim();
          if (str && str !== "—") vals.add(str);
        } else {
          const str = String(v).trim();
          if (str && str !== "—") vals.add(str);
        }
      }
    });
    return Array.from(vals)
      .map((val) => String(val))
      .sort((a, b) => String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: "base" }));
  };

  // Filtered dataset calculation
  const filteredData = useMemo(() => {
    if (!data) return [];
    const result = data.filter((item) => {
      const deptObj = item.department;
      const deptCode = String(deptObj?.dept_code ?? item.dept_code ?? "");
      const deptName = String(deptObj?.dept_name ?? item.dept_name ?? "");

      // If on Employee page, apply employee filters
      if (isEmployeePage) {
        const empCode = String(item.emp_code || item.id || "").trim();
        const mappedEmp = empCode ? getDatabaseEmployee(dbEmployeesMap, empCode) : null;
        const isStaffEmp = isStaffEmployee(item, mappedEmp);
        const isBCEmp = isBlueCollarEmployee(item, mappedEmp);
        const isOthersEmp = isOthersEmployee(item, mappedEmp);

        // 1. Staff filter toggle
        if (staffFilterActive) {
          if (!isStaffEmp) return false;
        }

        // 1b. Blue Collar Employee filter toggle
        if (blueCollarFilterActive) {
          if (!isBCEmp) return false;
        }

        // 1c. Others filter toggle
        if (othersFilterActive) {
          if (!isOthersEmp) return false;
        }

        // 2. Selected Department filter dropdown
        if (!blueCollarFilterActive && !staffFilterActive && !othersFilterActive) {
          if (selectedDept === "all") {
            // 'all' shows all employees by default
          } else if (selectedDept === "all_subcontractors") {
            // 'all_subcontractors' shows only subcontractors
            if (isStaffEmp || isBCEmp || isOthersEmp) return false;
          } else {
            // Specific subcontractor department selected
            const subContractorName = (mappedEmp?.contractor && mappedEmp.contractor !== "—")
              ? mappedEmp.contractor
              : (typeof deptObj === "object" && deptObj?.dept_name !== "Department" ? deptObj.dept_name : null) || item.dept_name || item.contractor || item.sub_contractor || "";

            const targetLow = selectedDept.toLowerCase().trim();
            const currentLow = String(subContractorName || "").toLowerCase().trim();

            if (currentLow !== targetLow) return false;
          }
        }
      }

      // 3. Search Input 1: Name / EMP Code Filter
      if (searchTerm && searchTerm.trim()) {
        const term = searchTerm.toLowerCase().trim();
        const cleanCode = String(item.emp_code || item.id || "").trim();
        const unpadded = !isNaN(Number(cleanCode)) ? String(parseInt(cleanCode, 10)) : cleanCode;
        const padded = !isNaN(Number(cleanCode)) ? String(parseInt(cleanCode, 10)).padStart(5, "0") : cleanCode;
        const firstName = String(item.first_name || item.full_name || "").toLowerCase();
        const lastName = String(item.last_name || "").toLowerCase();
        const fullName = `${firstName} ${lastName}`.trim().toLowerCase();

        const matchesNameOrCode =
          cleanCode.toLowerCase().includes(term) ||
          unpadded.toLowerCase().includes(term) ||
          padded.toLowerCase().includes(term) ||
          firstName.includes(term) ||
          lastName.includes(term) ||
          fullName.includes(term);

        const matchesJson = jsonKeys.some((key) => {
          const rawVal = item[key];
          if (rawVal === null || rawVal === undefined) return false;
          const formattedVal = formatJsonValue(rawVal);
          return String(rawVal).toLowerCase().includes(term) || String(formattedVal).toLowerCase().includes(term);
        });

        if (!matchesNameOrCode && !matchesJson) return false;
      }

      // 4. Search Input 2: Department / Designation Filter
      if (searchTerm2 && searchTerm2.trim()) {
        const term2 = searchTerm2.toLowerCase().trim();

        const cleanCode = String(item.emp_code || item.id || "").trim();
        const mappedEmp = getDatabaseEmployee(dbEmployeesMap, cleanCode);

        // Resolve Department (matching cell rendering logic)
        const unpadded = !isNaN(Number(cleanCode)) ? String(parseInt(cleanCode, 10)) : cleanCode;
        const padded = !isNaN(Number(cleanCode)) ? String(parseInt(cleanCode, 10)).padStart(5, "0") : cleanCode;
        const dbDeptName = dbEmpDepts?.get(cleanCode) || dbEmpDepts?.get(unpadded) || dbEmpDepts?.get(padded);
        const rawDeptName = typeof item.department === "object"
          ? item.department?.dept_name || item.department?.name
          : (typeof item.department === "string" ? item.department : item.dept_name);
        const CONTRACTOR_NAMES = new Set([
          "mks building", "prime enterprises", "prime enterprises",
          "bappaditya saha", "rathinam engineering", "department",
        ]);
        const isContractor = typeof rawDeptName === "string" && CONTRACTOR_NAMES.has(rawDeptName.toLowerCase().trim());

        let deptVal = "";
        if (dbDeptName) {
          deptVal = dbDeptName;
        } else if (mappedEmp?.department && mappedEmp.department !== "—") {
          deptVal = mappedEmp.department;
        } else if (rawDeptName && !isContractor && rawDeptName !== "Department") {
          deptVal = rawDeptName;
        } else {
          deptVal = isEmployeePage ? "Production" : (item.dept_name || item.department || "");
        }

        // Resolve Designation / Position (matching cell rendering logic)
        let designationVal = mappedEmp?.designation;
        if (!designationVal) {
          if (typeof item.position === "object" && item.position !== null) {
            designationVal = item.position.position_name || item.position.name || "";
          } else {
            designationVal = item.position || item.designation || item.title || item.role || item.job_title || "";
          }
        }

        // Resolve Contractor
        let contractorVal = "";
        if (isStaffEmployee(item, mappedEmp)) {
          contractorVal = "Staff";
        } else if (isBlueCollarEmployee(item, mappedEmp)) {
          contractorVal = "Blue Collar Employee";
        } else if (isOthersEmployee(item, mappedEmp)) {
          contractorVal = (mappedEmp?.contractor && mappedEmp.contractor !== "—") ? mappedEmp.contractor : "VME Group";
        } else {
          const subName = mappedEmp?.subcontractor;
          const rawSub = item.contractor || item.sub_contractor || item.subcontractor || item.vendor;
          const isValidRaw = rawSub && rawSub !== "Department" && rawSub !== "Staff" && rawSub !== "Blue Collar Employee" && rawSub !== "Rathinam Engineering";
          const codePrefixFallback = cleanCode.startsWith("40") ? "Prime EnterPrises" : cleanCode.startsWith("30") ? "Bappaditya Saha" : cleanCode.startsWith("50") ? "MKS Building" : null;
          contractorVal = subName || (isValidRaw ? rawSub : null) || (isContractor ? rawDeptName : null) || codePrefixFallback || "";
        }

        const matchesDeptOrDesig =
          String(deptVal).toLowerCase().includes(term2) ||
          String(designationVal).toLowerCase().includes(term2) ||
          String(contractorVal).toLowerCase().includes(term2);

        const matchesJson2 = jsonKeys.some((key) => {
          const rawVal = item[key];
          if (rawVal === null || rawVal === undefined) return false;
          const formattedVal = formatJsonValue(rawVal);
          return String(rawVal).toLowerCase().includes(term2) || String(formattedVal).toLowerCase().includes(term2);
        });

        if (!matchesDeptOrDesig && !matchesJson2) return false;
      }

      return true;
    });

    const sorted = result.sort((a: any, b: any) => {
      const getRowDept = (row: any) => {
        const cleanCode = String(row.emp_code || row.id || "").trim();
        const unpadded = !isNaN(Number(cleanCode)) ? String(parseInt(cleanCode, 10)) : cleanCode;
        const padded = !isNaN(Number(cleanCode)) ? String(parseInt(cleanCode, 10)).padStart(5, "0") : cleanCode;
        const dbDept = dbEmpDepts?.get(cleanCode) || dbEmpDepts?.get(unpadded) || dbEmpDepts?.get(padded);
        if (dbDept) return dbDept;
        if (row.department) {
          return typeof row.department === "object" ? row.department?.dept_name || row.department?.name || "" : String(row.department);
        }
        if (row.dept_name) return String(row.dept_name);
        return "";
      };

      const deptA = getRowDept(a).trim();
      const deptB = getRowDept(b).trim();
      if (deptA && deptB && deptA !== deptB) {
        return deptA.localeCompare(deptB, undefined, { sensitivity: "base" });
      }
      if (deptA && !deptB) return -1;
      if (!deptA && deptB) return 1;

      const codeA = String(a.emp_code || a.id || "").trim();
      const codeB = String(b.emp_code || b.id || "").trim();
      const numA = Number(codeA);
      const numB = Number(codeB);
      if (!isNaN(numA) && !isNaN(numB)) {
        return numA - numB;
      }
      return codeA.localeCompare(codeB, undefined, { numeric: true, sensitivity: "base" });
    });

    return applyColumnFilters(sorted, colState, getRowValue);
  }, [data, jsonKeys, blueCollarFilterActive, staffFilterActive, othersFilterActive, selectedDept, searchTerm, searchTerm2, dbEmpDepts, colState, dbEmployeesMap, inactivityMap]);

  // Reset to first page when filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, searchTerm2, selectedDept, blueCollarFilterActive, staffFilterActive, othersFilterActive, rowsPerPage, colState]);

  const totalPages = Math.ceil(filteredData.length / rowsPerPage);
  const paginatedData = useMemo(() => {
    const start = (currentPage - 1) * rowsPerPage;
    return filteredData.slice(start, start + rowsPerPage);
  }, [filteredData, currentPage, rowsPerPage]);

  // Export table data to Excel
  // Category profile field specifications for Approach A export
  const STAFF_EXPORT_SPEC = [
    { key: "emp_code", header: "EMP Code" },
    { key: "name", header: "Full Name" },
    { key: "department", header: "Department" },
    { key: "designation", header: "Designation" },
    { key: "location", header: "Location" },
    { key: "status", header: "Status" },
    { key: "dob", header: "DOB (YYYY-MM-DD)" },
    { key: "age", header: "Age" },
    { key: "doj", header: "DOJ (YYYY-MM-DD)" },
    { key: "mobile", header: "Mobile" },
    { key: "aadhar_number", header: "Aadhar Number" },
    { key: "pan_number", header: "PAN Number" },
    { key: "uan_number", header: "UAN Number" },
    { key: "epf_number", header: "EPF Number" },
    { key: "esi_number", header: "ESI Number" },
    { key: "blood_group", header: "Blood Group" },
    { key: "father_name", header: "Father Name" },
    { key: "marital_status", header: "Marital Status" },
    { key: "marriage_date", header: "Marriage Date" },
    { key: "gender", header: "Gender" },
    { key: "shirt_size", header: "Shirt Size" },
    { key: "pant_size", header: "Pant Size" },
    { key: "shoe_size", header: "Shoe Size" },
    { key: "emergency_contact_name", header: "Emergency Contact Name" },
    { key: "emergency_contact_phone", header: "Emergency Contact Phone" },
    { key: "emergency_contact_relation", header: "Emergency Contact Relation" },
    { key: "present_address", header: "Present Address" },
    { key: "permanent_address", header: "Permanent Address" },
    { key: "email", header: "Email" },
    { key: "languages_known", header: "Languages Known" },
    { key: "education", header: "Education" },
    { key: "education_year", header: "Education Year" },
    { key: "previous_company", header: "Previous Company" },
    { key: "previous_exp_years", header: "Previous Exp Years" },
    { key: "total_exp_years", header: "Total Exp Years" },
    { key: "bank_name", header: "Bank Name" },
    { key: "account_number", header: "Account Number" },
    { key: "branch", header: "Branch" },
    { key: "ifsc_code", header: "IFSC Code" },
    { key: "fixed_salary", header: "Fixed Salary" },
    { key: "basic_salary", header: "Basic Salary" },
    { key: "hra", header: "HRA" },
    { key: "medical_allowance", header: "Medical Allowance" },
    { key: "travelling_allowance", header: "Travelling Allowance" },
    { key: "special_allowance", header: "Special Allowance" },
    { key: "overtime_rate_per_hour", header: "Overtime Rate Per Hour" },
    { key: "professional_tax", header: "Professional Tax" },
    { key: "gross_salary", header: "Gross Salary" },
  ];

  const BLUE_COLLAR_EXPORT_SPEC = [
    { key: "emp_code", header: "EMP Code" },
    { key: "name", header: "Full Name" },
    { key: "department", header: "Department" },
    { key: "designation", header: "Designation" },
    { key: "location", header: "Location" },
    { key: "status", header: "Status" },
    { key: "dob", header: "DOB (YYYY-MM-DD)" },
    { key: "age", header: "Age" },
    { key: "doj", header: "DOJ (YYYY-MM-DD)" },
    { key: "mobile", header: "Mobile" },
    { key: "aadhar_number", header: "Aadhar Number" },
    { key: "pan_number", header: "PAN Number" },
    { key: "blood_group", header: "Blood Group" },
    { key: "father_name", header: "Father Name" },
    { key: "marital_status", header: "Marital Status" },
    { key: "gender", header: "Gender" },
    { key: "emergency_contact_name", header: "Emergency Contact Name" },
    { key: "emergency_contact_phone", header: "Emergency Contact Phone" },
    { key: "emergency_contact_relation", header: "Emergency Contact Relation" },
    { key: "present_address", header: "Present Address" },
    { key: "permanent_address", header: "Permanent Address" },
    { key: "languages_known", header: "Languages Known" },
    { key: "bank_name", header: "Bank Name" },
    { key: "account_number", header: "Account Number" },
    { key: "branch", header: "Branch" },
    { key: "ifsc_code", header: "IFSC Code" },
    { key: "fixed_salary", header: "Fixed Salary" },
    { key: "basic_salary", header: "Basic Salary" },
    { key: "hra", header: "HRA" },
    { key: "medical_allowance", header: "Medical Allowance" },
    { key: "travelling_allowance", header: "Travelling Allowance" },
    { key: "special_allowance", header: "Special Allowance" },
    { key: "overtime_rate_per_hour", header: "Overtime Rate Per Hour" },
    { key: "professional_tax", header: "Professional Tax" },
    { key: "gross_salary", header: "Gross Salary" },
  ];

  const SUBCONTRACTOR_EXPORT_SPEC = [
    { key: "emp_code", header: "Employee Code" },
    { key: "name", header: "Employee Name" },
    { key: "subcontractor_name", header: "Subcontractor Name" },
    { key: "subcontractor_code", header: "Subcontractor Code" },
    { key: "department", header: "Department" },
    { key: "designation", header: "Designation" },
    { key: "location", header: "Working Location" },
    { key: "bill_type", header: "Bill Type" },
    { key: "per_month_salary", header: "Per Month Salary" },
    { key: "per_day_salary", header: "Per Day Salary" },
    { key: "per_hour_salary", header: "Per Hour Salary" },
    { key: "status", header: "Status" },
    { key: "mobile", header: "Mobile" },
    { key: "gender", header: "Gender" },
    { key: "doj", header: "DOJ (YYYY-MM-DD)" },
    { key: "dob", header: "DOB (YYYY-MM-DD)" },
  ];

  const MANAGEMENT_EXPORT_SPEC = [
    { key: "emp_code", header: "EMP Code" },
    { key: "name", header: "Full Name" },
    { key: "contractor", header: "Contractor / Group" },
    { key: "department", header: "Department" },
    { key: "designation", header: "Designation" },
    { key: "location", header: "Working Location" },
    { key: "status", header: "Status" },
    { key: "mobile", header: "Mobile" },
    { key: "email", header: "Email" },
    { key: "gender", header: "Gender" },
    { key: "doj", header: "DOJ (YYYY-MM-DD)" },
    { key: "dob", header: "DOB (YYYY-MM-DD)" },
  ];

  const ALL_MASTER_EXPORT_SPEC = [
    { key: "emp_code", header: "Emp Code" },
    { key: "name", header: "Name" },
    { key: "contractor", header: "Contractor / Category" },
    { key: "department", header: "Department" },
    { key: "designation", header: "Designation" },
    { key: "status", header: "Status" },
    { key: "location", header: "Location" },
    { key: "hire_date", header: "Hire Date (DOJ)" },
    { key: "gender", header: "Gender" },
    { key: "dob", header: "DOB" },
    { key: "mobile", header: "Mobile" },
    { key: "email", header: "Email" },
  ];

  const getRowExportVal = (row: any, k: string, mappedEmp?: any) => {
    if (k === "contractor" || k === "sub_contractor") {
      const isStaff = isStaffEmployee(row, mappedEmp);
      const isBC = isBlueCollarEmployee(row, mappedEmp);
      const isMgmt = isOthersEmployee(row, mappedEmp);
      if (isStaff) return "Staff";
      if (isBC) return "Blue Collar Employee";
      if (isMgmt) return mappedEmp?.contractor || row.contractor || "VME Group";
      const subName = mappedEmp?.contractor && mappedEmp.contractor !== "—" && mappedEmp.contractor !== "Staff" && mappedEmp.contractor !== "Blue Collar Employee" ? mappedEmp.contractor : null;
      const rawSub = row.subcontractor_name || row.contractor || row.sub_contractor || row.subcontractor || row.vendor;
      let finalVal = subName || rawSub || "—";
      if (String(finalVal).toLowerCase().includes("rathinam")) finalVal = "Blue Collar Employee";
      return finalVal;
    }
    if (k === "department") {
      return (mappedEmp?.department && mappedEmp.department !== "—")
        ? mappedEmp.department
        : (typeof row.department === "object" ? row.department?.dept_name || row.department?.name : row.department || row.dept_name || "—");
    }
    if (k === "designation" || k === "position") {
      return (mappedEmp?.designation && mappedEmp.designation !== "—")
        ? mappedEmp.designation
        : (typeof row.position === "object" ? row.position?.position_name || row.position?.name : row.position || row.designation || "—");
    }
    if (k === "location" || k === "working_location") {
      return (mappedEmp?.location && mappedEmp.location !== "—")
        ? mappedEmp.location
        : (row.location || row.working_location || row.city || row.location_name || "Factory");
    }
    if (k === "name" || k === "first_name") {
      return row.name || row.first_name || row.employee_name || row.emp_code || "—";
    }
    if (k === "dob" || k === "birthday") {
      return row.dob || row.birthday || "";
    }
    if (k === "doj" || k === "hire_date") {
      return row.doj || row.hire_date || "";
    }
    if (k === "status") {
      return row.status || mappedEmp?.status || "Active";
    }
    const val = row[k];
    if (val === null || val === undefined) return "";
    if (typeof val === "boolean") return val ? "Yes" : "No";
    return val;
  };

  const getCategoryOfRow = (row: any, mappedEmp?: any): "staff" | "blue_collar" | "management" | "subcontractor" => {
    if (isStaffEmployee(row, mappedEmp)) return "staff";
    if (isBlueCollarEmployee(row, mappedEmp)) return "blue_collar";
    if (isOthersEmployee(row, mappedEmp)) return "management";
    return "subcontractor";
  };

  const buildTableDataForSpec = (rows: any[], spec: { key: string; header: string }[]) => {
    const table: any[][] = [["S.no", ...spec.map((c) => c.header)]];
    rows.forEach((row, index) => {
      const empCode = row.emp_code || row.id;
      const mappedEmp = empCode ? getDatabaseEmployee(dbEmployeesMap, empCode) : null;
      const rowVals = spec.map((c) => {
        const v = getRowExportVal(row, c.key, mappedEmp);
        return v === null || v === undefined ? "—" : v;
      });
      table.push([index + 1, ...rowVals]);
    });
    return table;
  };

  // Export table data to Excel
  const handleExportExcel = () => {
    if (filteredData.length === 0) return;
    const safeDateRange = dateRange || { from: new Date(), to: new Date() };

    let filterName = "";
    if (searchTerm) {
      filterName = filteredData[0]?.employee_name || filteredData[0]?.first_name || searchTerm;
    } else if (staffFilterActive) filterName = "Staff";
    else if (blueCollarFilterActive) filterName = "Blue Collar Employees";
    else if (othersFilterActive) filterName = "Management";
    else if (selectedDept !== "all") {
      filterName = `${selectedDept}`;
    } else if (title) {
      filterName = title;
    }

    if (isEmployeePage) {
      if (staffFilterActive) {
        const tableData = buildTableDataForSpec(filteredData, STAFF_EXPORT_SPEC);
        exportTableToExcel(tableData, "Staff_Employees_export.xlsx", "Staff Employees");
        toast.success("Staff employee records exported to Excel with all fields");
        return;
      }

      if (blueCollarFilterActive) {
        const tableData = buildTableDataForSpec(filteredData, BLUE_COLLAR_EXPORT_SPEC);
        exportTableToExcel(tableData, "Blue_Collar_Employees_export.xlsx", "Blue Collar Employees");
        toast.success("Blue Collar employee records exported to Excel with all fields");
        return;
      }

      if (othersFilterActive) {
        const tableData = buildTableDataForSpec(filteredData, MANAGEMENT_EXPORT_SPEC);
        exportTableToExcel(tableData, "Management_Employees_export.xlsx", "Management");
        toast.success("Management employee records exported to Excel with all fields");
        return;
      }

      const allSub = selectedDept === "all_subcontractors" || filteredData.every((r) => getCategoryOfRow(r) === "subcontractor");
      if (allSub) {
        const tableData = buildTableDataForSpec(filteredData, SUBCONTRACTOR_EXPORT_SPEC);
        exportTableToExcel(tableData, "Subcontractor_Labour_export.xlsx", "Subcontractor Labour");
        toast.success("Subcontractor labour records exported to Excel with all fields");
        return;
      }

      // Approach A: "All Employees" export generates a multi-sheet workbook covering all 4 categories with full fields
      const staffRows = filteredData.filter((r) => getCategoryOfRow(r) === "staff");
      const bcRows = filteredData.filter((r) => getCategoryOfRow(r) === "blue_collar");
      const slRows = filteredData.filter((r) => getCategoryOfRow(r) === "subcontractor");
      const mgmtRows = filteredData.filter((r) => getCategoryOfRow(r) === "management");

      const sheets = [
        { sheetName: "All Employees", data: buildTableDataForSpec(filteredData, ALL_MASTER_EXPORT_SPEC) },
        { sheetName: "Staff", data: buildTableDataForSpec(staffRows, STAFF_EXPORT_SPEC) },
        { sheetName: "Blue Collar", data: buildTableDataForSpec(bcRows, BLUE_COLLAR_EXPORT_SPEC) },
        { sheetName: "Subcontractor Labour", data: buildTableDataForSpec(slRows, SUBCONTRACTOR_EXPORT_SPEC) },
        { sheetName: "Management", data: buildTableDataForSpec(mgmtRows, MANAGEMENT_EXPORT_SPEC) },
      ].filter((s) => s.data.length > 1);

      exportMultiSheetExcel(sheets, "All_Employees_Complete_Export.xlsx");
      toast.success("All employee categories exported to Excel with full fields across sheets");
      return;
    }

    // Default attendance export for non-employee pages
    const isAttendanceData = filteredData.some((r: any) => '_check_in_full' in r || 'check_in' in r);
    const headers = jsonKeys.map(formatColumnHeader);
    const cleanFileName = (filterName || title || "attendance")
      .replace(/[—–]/g, "-")
      .replace(/[^\w\s-]/g, "")
      .trim()
      .replace(/\s+/g, "_");
    const fileName = `${cleanFileName}_export.xlsx`;

    if (isAttendanceData) {
      exportAttendanceToExcel(
        filteredData,
        jsonKeys,
        headers,
        safeDateRange,
        fileName,
        filterName || title
      );
    } else {
      const tableData: any[][] = [["S.no", ...headers]];
      filteredData.forEach((row, index) => {
        const rowData = jsonKeys.map(k => {
          let val = row[k];
          if (typeof val === "boolean") return val ? "Yes" : "No";
          if (val === null || val === undefined) return "—";
          return formatJsonValue(val);
        });
        tableData.push([index + 1, ...rowData]);
      });
      exportTableToExcel(
        tableData,
        fileName,
        (filterName || title || "Export Data").substring(0, 31)
      );
    }
  };

  const handleExportPdf = () => {
    if (filteredData.length === 0) return;

    if (isEmployeePage) {
      let activeSpec = ALL_MASTER_EXPORT_SPEC;
      let reportTitle = "All Employees";
      let reportLabel = "Employee Directory";

      if (staffFilterActive) {
        activeSpec = [
          { key: "emp_code", header: "EMP Code" },
          { key: "name", header: "Full Name" },
          { key: "department", header: "Department" },
          { key: "designation", header: "Designation" },
          { key: "location", header: "Location" },
          { key: "status", header: "Status" },
          { key: "doj", header: "DOJ" },
          { key: "mobile", header: "Mobile" },
          { key: "aadhar_number", header: "Aadhar No" },
          { key: "pan_number", header: "PAN No" },
          { key: "blood_group", header: "Blood" },
          { key: "bank_name", header: "Bank" },
          { key: "gross_salary", header: "Gross Salary" },
        ];
        reportTitle = "Staff Employee Directory";
        reportLabel = "Staff";
      } else if (blueCollarFilterActive) {
        activeSpec = [
          { key: "emp_code", header: "EMP Code" },
          { key: "name", header: "Full Name" },
          { key: "department", header: "Department" },
          { key: "designation", header: "Designation" },
          { key: "location", header: "Location" },
          { key: "status", header: "Status" },
          { key: "doj", header: "DOJ" },
          { key: "mobile", header: "Mobile" },
          { key: "aadhar_number", header: "Aadhar No" },
          { key: "blood_group", header: "Blood" },
          { key: "father_name", header: "Father Name" },
          { key: "bank_name", header: "Bank" },
          { key: "gross_salary", header: "Gross Salary" },
        ];
        reportTitle = "Blue Collar Employee Directory";
        reportLabel = "Blue Collar Employees";
      } else if (othersFilterActive) {
        activeSpec = [
          { key: "emp_code", header: "EMP Code" },
          { key: "name", header: "Full Name" },
          { key: "contractor", header: "Group" },
          { key: "department", header: "Department" },
          { key: "designation", header: "Designation" },
          { key: "location", header: "Working Location" },
          { key: "status", header: "Status" },
          { key: "mobile", header: "Mobile" },
          { key: "email", header: "Email" },
          { key: "doj", header: "DOJ" },
        ];
        reportTitle = "Management Directory";
        reportLabel = "Management";
      } else if (selectedDept === "all_subcontractors" || filteredData.every((r) => getCategoryOfRow(r) === "subcontractor")) {
        activeSpec = [
          { key: "emp_code", header: "Emp Code" },
          { key: "name", header: "Name" },
          { key: "subcontractor_name", header: "Subcontractor / Agency" },
          { key: "bill_type", header: "Bill Type" },
          { key: "department", header: "Department" },
          { key: "designation", header: "Designation" },
          { key: "location", header: "Location" },
          { key: "per_day_salary", header: "Per Day (₹)" },
          { key: "per_month_salary", header: "Per Month (₹)" },
          { key: "status", header: "Status" },
        ];
        reportTitle = "Subcontractor Labour Directory";
        reportLabel = "Subcontractor Labour";
      }

      const headers = ["S.no", ...activeSpec.map((c) => c.header)];
      const tableData: any[][] = [];

      filteredData.forEach((row, index) => {
        const empCode = row.emp_code || row.id;
        const mappedEmp = empCode ? getDatabaseEmployee(dbEmployeesMap, empCode) : null;
        const rowVals = activeSpec.map((c) => {
          const v = getRowExportVal(row, c.key, mappedEmp);
          return v === null || v === undefined || v === "" ? "—" : v;
        });
        tableData.push([index + 1, ...rowVals]);
      });

      const cleanFileName = reportTitle.toLowerCase().replace(/\s+/g, "_");
      const fileName = `${cleanFileName}_export.pdf`;

      const colWidthByKey: Record<string, { cellWidth: number; halign?: "left" | "center" | "right" }> = {
        emp_code: { cellWidth: 15, halign: "center" },
        name: { cellWidth: 31 },
        contractor: { cellWidth: 27 },
        subcontractor_name: { cellWidth: 34 },
        bill_type: { cellWidth: 18, halign: "center" },
        department: { cellWidth: 22 },
        designation: { cellWidth: 25 },
        status: { cellWidth: 14, halign: "center" },
        location: { cellWidth: 16, halign: "center" },
        hire_date: { cellWidth: 19, halign: "center" },
        doj: { cellWidth: 19, halign: "center" },
        gender: { cellWidth: 13, halign: "center" },
        dob: { cellWidth: 19, halign: "center" },
        mobile: { cellWidth: 21, halign: "center" },
        email: { cellWidth: 39 },
        aadhar_number: { cellWidth: 25, halign: "center" },
        pan_number: { cellWidth: 21, halign: "center" },
        blood_group: { cellWidth: 12, halign: "center" },
        father_name: { cellWidth: 25 },
        bank_name: { cellWidth: 25 },
        gross_salary: { cellWidth: 20, halign: "right" },
        per_day_salary: { cellWidth: 20, halign: "right" },
        per_month_salary: { cellWidth: 22, halign: "right" },
      };

      const totalFixedWidth = 10 + activeSpec.reduce((sum, c) => sum + (colWidthByKey[c.key]?.cellWidth || 20), 0);
      const useA3 = totalFixedWidth > 281;
      const columnStyles: Record<number, any> = {
        0: { cellWidth: 10, halign: "center" },
      };
      activeSpec.forEach((c, idx) => {
        const cfg = colWidthByKey[c.key];
        columnStyles[idx + 1] = cfg ? { ...cfg } : { cellWidth: "auto" };
      });

      exportTableToPdf(
        headers,
        tableData,
        reportTitle,
        fileName,
        {
          reportLabel,
          totalCount: filteredData.length,
          format: useA3 ? "a3" : "a4",
          margin: { left: 8, right: 8 },
          fontSize: 6.5,
          headFontSize: 6.5,
          cellPadding: { top: 1.8, right: 1.2, bottom: 1.8, left: 1.2 },
          headCellPadding: { top: 2.2, right: 1.2, bottom: 2.2, left: 1.2 },
          columnStyles,
        }
      );
      toast.success(`${reportTitle} exported to PDF`);
      return;
    }

    // Default PDF export for non-employee pages
    const headers = jsonKeys.map(formatColumnHeader);
    let filterName = "";
    if (searchTerm) {
      filterName = filteredData[0]?.employee_name || filteredData[0]?.first_name || searchTerm;
    } else if (title) {
      filterName = title;
    }

    const tableData: any[][] = [];
    filteredData.forEach((row, index) => {
      const rowData = jsonKeys.map(k => {
        let val = row[k];
        if (typeof val === "boolean") return val ? "Yes" : "No";
        if (val === null || val === undefined) return "—";
        return formatJsonValue(val);
      });
      tableData.push([index + 1, ...rowData]);
    });

    const exportHeaders = ["S.no", ...headers];
    const cleanFileName = (filterName || title || "attendance")
      .replace(/[—–]/g, "-")
      .replace(/[^\w\s-]/g, "")
      .trim()
      .replace(/\s+/g, "_");
    const fileName = `${cleanFileName}_export.pdf`;

    exportTableToPdf(
      exportHeaders,
      tableData,
      title || `${title} ${filterName ? `(${filterName})` : ""}`,
      fileName
    );
  };

  const hasActions = Boolean(onEdit || onDelete || isEmployeePage);

  return (
      <div className="flex flex-col h-full min-h-0 gap-2 flex-1 overflow-hidden">
        {/* Filter and Action Bar */}
            <div className="bg-card px-3 py-2 rounded-lg border border-border shadow-2xs flex flex-col gap-1.5 shrink-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                {/* Left search and filter controls */}
                <div className="flex items-center gap-2 flex-wrap flex-1">
                  {/* Search Input 1: Name / EMP Code */}
                  <div data-tour="employee-search" className="relative w-44 lg:w-48">
                    <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                    <Input
                      placeholder="Name or Code..."
                      value={searchTerm}
                      onChange={(e) => handleSearchTermChange(e.target.value)}
                      className="pl-8 h-8 text-xs bg-background"
                    />
                  </div>

                  {/* Search Input 2: Department / Designation */}
                  <div className="relative w-48 lg:w-52">
                    <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                    <Input
                      placeholder="Dept or Designation..."
                      value={searchTerm2}
                      onChange={(e) => handleSearch2TermChange(e.target.value)}
                      className="pl-8 h-8 text-xs bg-background"
                    />
                  </div>

                  {/* Department Search & Select Dropdown (for Employee page) */}
                  {isEmployeePage && (
                    <Select
                      value={selectedDept}
                      onValueChange={(val) => {
                        setSelectedDept(val);
                        if (val !== "all") {
                          setBlueCollarFilterActive(false);
                          setStaffFilterActive(false);
                          setOthersFilterActive(false);
                        }
                      }}
                    >
                      <SelectTrigger className="w-44 lg:w-48 h-8 text-xs bg-background">
                        <SelectValue placeholder="All Employees" />
                      </SelectTrigger>
                      <SelectContent className="max-h-64">
                        <SelectItem value="all">All Employees ({data?.length || 0})</SelectItem>
                        <SelectItem value="all_subcontractors">
                          All Sub Contractors ({Math.max(0, (data?.length || 0) - staffCount - blueCollarCount - othersCount)})
                        </SelectItem>
                        {availableDepartments.map((dept) => (
                          <SelectItem key={dept.name} value={dept.name}>
                            {dept.name} ({dept.count})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                </div>

                {/* Right actions and counters */}
                <div className="flex items-center gap-2 shrink-0">
                  <Badge variant="secondary" className="px-2.5 py-1 text-xs font-semibold">
                    Total: {filteredData.length} / {totalCount}
                  </Badge>

                  {onAddEmployee && (
                    <Button data-tour="add-employee-btn" size="sm" className="gap-1.5 h-8 text-xs font-semibold bg-primary hover:bg-primary/90 text-primary-foreground" onClick={onAddEmployee}>
                      <Plus className="h-3.5 w-3.5" /> Add Employee
                    </Button>
                  )}
                  <Button
                    data-tour="employee-export-btn"
                    variant="outline"
                    size="sm"
                    onClick={handleExportExcel}
                    disabled={filteredData.length === 0}
                    className="gap-1.5 h-8 text-xs"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> Excel
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleExportPdf}
                    disabled={filteredData.length === 0}
                    className="gap-1.5 h-8 text-xs"
                  >
                    <FileText className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" /> PDF
                  </Button>
                </div>
              </div>

              {/* Row 2: Category Quick Filters - Staff, Blue Collar, Others */}
              {isEmployeePage && (
                <div className="flex items-center gap-2 flex-wrap pt-1 border-t border-border/40">
                  {/* Quick Filter Button: Staff */}
                  <Button
                    variant={staffFilterActive ? "default" : "outline"}
                    size="sm"
                    onClick={() => {
                      const nextState = !staffFilterActive;
                      setStaffFilterActive(nextState);
                      if (nextState) {
                        setBlueCollarFilterActive(false);
                        setOthersFilterActive(false);
                        setSelectedDept("all");
                      }
                    }}
                    className="gap-1.5 h-7 text-xs font-semibold px-2.5 cursor-pointer"
                  >
                    <Users className="w-3.5 h-3.5" />
                    Staff
                    <Badge variant={staffFilterActive ? "secondary" : "default"} className="ml-1 px-1.5 py-0 text-[10px]">
                      {staffCount}
                    </Badge>
                  </Button>

                  {/* Quick Filter Button: Blue Collar Employee */}
                  <Button
                    variant={blueCollarFilterActive ? "default" : "outline"}
                    size="sm"
                    onClick={() => {
                      const nextState = !blueCollarFilterActive;
                      setBlueCollarFilterActive(nextState);
                      if (nextState) {
                        setStaffFilterActive(false);
                        setOthersFilterActive(false);
                        setSelectedDept("all");
                      }
                    }}
                    className="gap-1.5 h-7 text-xs font-semibold px-2.5 cursor-pointer"
                  >
                    <Building2 className="w-3.5 h-3.5" />
                    Blue Collar Employee
                    <Badge variant={blueCollarFilterActive ? "secondary" : "default"} className="ml-1 px-1.5 py-0 text-[10px]">
                      {blueCollarCount}
                    </Badge>
                  </Button>

                  {/* Quick Filter Button: Others (vme_management) */}
                  <Button
                    variant={othersFilterActive ? "default" : "outline"}
                    size="sm"
                    onClick={() => {
                      const nextState = !othersFilterActive;
                      setOthersFilterActive(nextState);
                      if (nextState) {
                        setStaffFilterActive(false);
                        setBlueCollarFilterActive(false);
                        setSelectedDept("all");
                      }
                    }}
                    className="gap-1.5 h-7 text-xs font-semibold px-2.5 cursor-pointer"
                  >
                    <Users className="w-3.5 h-3.5" />
                    Others
                    <Badge variant={othersFilterActive ? "secondary" : "default"} className="ml-1 px-1.5 py-0 text-[10px]">
                      {othersCount}
                    </Badge>
                  </Button>

                  {/* Active Filter Clear */}
                  {(searchTerm || searchTerm2 || selectedDept !== "all" || blueCollarFilterActive || staffFilterActive || othersFilterActive) && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        handleSearchTermChange("");
                        handleSearch2TermChange("");
                        setSelectedDept("all");
                        setBlueCollarFilterActive(false);
                        setStaffFilterActive(false);
                        setOthersFilterActive(false);
                      }}
                      className="h-7 text-xs text-muted-foreground hover:text-foreground px-2 cursor-pointer"
                    >
                      Reset
                    </Button>
                  )}
                </div>
              )}
            </div>

            {/* Error state */}
            {error && (
              <div className="bg-destructive/10 border border-destructive/30 rounded-md p-4 flex items-center gap-3 text-destructive text-sm">
                <AlertCircle className="w-5 h-5 shrink-0" />
                <div>
                  <div className="font-bold">Error loading data</div>
                  <div className="text-xs opacity-90">{error.message}</div>
                </div>
              </div>
            )}

            {/* Data Table */}
                <div data-tour="employee-table" className="bg-card border border-border rounded-md shadow-2xs flex flex-col flex-1 min-h-0 overflow-hidden">
                  <div className="overflow-x-auto overflow-y-auto flex-1 min-h-0">
                    <table className="w-full text-xs border-collapse min-w-[800px]">
                      <thead className="bg-muted border-b border-border sticky top-0 z-30">
                        <tr className="text-left border-b border-border">
                          <th className={cn(
                            "px-2 py-1.5 font-bold text-[11px] uppercase tracking-wider text-muted-foreground bg-muted border-r border-b border-border/40 w-12 text-center sticky top-0",
                            isEmployeePage ? "z-30" : "left-0 z-40 min-w-[48px] max-w-[48px]"
                          )}>
                            S.no
                          </th>
                          {isEmployeePage ? (
                <>
                                <th className="px-3 py-1.5 font-bold text-[11px] text-foreground border-r border-b border-border/40 whitespace-nowrap bg-muted uppercase tracking-wider sticky top-0 z-30">
                                  <ColumnFilterHeader label="Emp code" columnKey="emp_code" options={getColumnOptions("emp_code")} state={colState} onChange={setColState} />
                                </th>
                                  <th className="px-3 py-1.5 font-bold text-[11px] text-foreground border-r border-b border-border/40 whitespace-nowrap bg-muted uppercase tracking-wider sticky top-0 z-30">
                                    <ColumnFilterHeader label="Name" columnKey="first_name" options={getColumnOptions("first_name")} state={colState} onChange={setColState} />
                                  </th>
                                  {!(staffFilterActive || blueCollarFilterActive || othersFilterActive) && (
                                      <th className="px-3 py-1.5 font-bold text-[11px] text-foreground border-r border-b border-border/40 whitespace-nowrap bg-muted uppercase tracking-wider sticky top-0 z-30">
                                        <ColumnFilterHeader label="Sub Contractors" columnKey="sub_contractor" options={getColumnOptions("sub_contractor")} state={colState} onChange={setColState} />
                                      </th>
                  )}
                                        <th className="px-3 py-1.5 font-bold text-[11px] text-foreground border-r border-b border-border/40 whitespace-nowrap bg-muted uppercase tracking-wider sticky top-0 z-30">
                                          <ColumnFilterHeader label="Department" columnKey="department" options={getColumnOptions("department")} state={colState} onChange={setColState} />
                                        </th>
                                          <th className="px-3 py-1.5 font-bold text-[11px] text-foreground border-r border-b border-border/40 whitespace-nowrap bg-muted uppercase tracking-wider sticky top-0 z-30">
                                            <ColumnFilterHeader label="Designation" columnKey="position" options={getColumnOptions("position")} state={colState} onChange={setColState} />
                                          </th>
                                            <th className="px-3 py-1.5 font-bold text-[11px] text-foreground border-r border-b border-border/40 whitespace-nowrap bg-muted uppercase tracking-wider sticky top-0 z-30">
                                              <ColumnFilterHeader label="Status" columnKey="status" options={getColumnOptions("status")} state={colState} onChange={setColState} />
                                            </th>
                                              <th className="px-3 py-1.5 font-bold text-[11px] text-foreground border-r border-b border-border/40 whitespace-nowrap bg-muted uppercase tracking-wider sticky top-0 z-30">
                                                <ColumnFilterHeader label="Location" columnKey="location" options={getColumnOptions("location")} state={colState} onChange={setColState} />
                                              </th>
                                                <th className="px-3 py-1.5 font-bold text-[11px] text-foreground border-r border-b border-border/40 whitespace-nowrap bg-muted uppercase tracking-wider sticky top-0 z-30">
                                                  <ColumnFilterHeader label="Hire Date" columnKey="hire_date" options={getColumnOptions("hire_date")} state={colState} onChange={setColState} />
                                                </th>
                                                  <th className="px-3 py-1.5 font-bold text-[11px] text-foreground border-r border-b border-border/40 whitespace-nowrap bg-muted uppercase tracking-wider sticky top-0 z-30">
                                                    <ColumnFilterHeader label="Gender" columnKey="gender" options={getColumnOptions("gender")} state={colState} onChange={setColState} />
                                                  </th>
                                                    <th className="px-3 py-1.5 font-bold text-[11px] text-foreground border-r border-b border-border/40 whitespace-nowrap bg-muted uppercase tracking-wider sticky top-0 z-30">
                                                      <ColumnFilterHeader label="DOB" columnKey="birthday" options={getColumnOptions("birthday")} state={colState} onChange={setColState} />
                                                    </th>
                                                      <th className="px-3 py-1.5 font-bold text-[11px] text-foreground border-r border-b border-border/40 whitespace-nowrap bg-muted uppercase tracking-wider sticky top-0 z-30">
                                                        <ColumnFilterHeader label="MOBILE" columnKey="mobile" options={getColumnOptions("mobile")} state={colState} onChange={setColState} />
                                                      </th>
                                                        <th className="px-3 py-1.5 font-bold text-[11px] text-foreground border-r border-b border-border/40 whitespace-nowrap bg-muted uppercase tracking-wider sticky top-0 z-30">
                                                          <ColumnFilterHeader label="EMAIL" columnKey="email" options={getColumnOptions("email")} state={colState} onChange={setColState} />
                                                        </th>
                                                      </>
                                                      ) : (
                jsonKeys.map((key) => {
                  const isId = key === "employee_id" || key === "emp_code";
                                                      const isName = key === "employee_name" || key === "first_name" || key === "name";
                                                      const isContractor = key === "contractor" || key === "sub_contractor";

                                                      let stickyHeaderClass = "sticky top-0 z-30 bg-muted";
                                                      if (isId) {
                                                        stickyHeaderClass = "sticky left-12 top-0 z-40 bg-muted w-[120px] min-w-[120px] max-w-[120px]";
                  } else if (isName) {
                                                        stickyHeaderClass = "sticky left-[168px] top-0 z-40 bg-muted w-[140px] min-w-[140px] max-w-[140px]";
                  } else if (isContractor) {
                                                        stickyHeaderClass = "sticky left-[308px] top-0 z-40 bg-muted w-[150px] min-w-[150px] max-w-[150px]";
                  }

                                                      return (
                                                      <th
                                                        key={key}
                                                        className={cn(
                                                          "px-3 py-1.5 font-bold text-[11px] text-foreground border-r border-b border-border/40 whitespace-nowrap bg-muted uppercase tracking-wider",
                                                          stickyHeaderClass
                                                        )}
                                                      >
                                                        <ColumnFilterHeader label={formatColumnHeader(key)} columnKey={key} options={getColumnOptions(key)} state={colState} onChange={setColState} />
                                                      </th>
                                                      );
                })
              )}
                                                      {hasActions && (
                                                          <th className="px-3 py-1.5 font-bold text-[11px] text-foreground bg-muted uppercase tracking-wider text-center w-24 border-l border-b border-border/40 sticky top-0 z-30">
                                                            ACTIONS
                                                          </th>
              )}
                                                        </tr>
          </thead>
                                                    <tbody>
                                                      {isLoading ? (
                                                        <tr>
                                                          <td colSpan={jsonKeys.length + (hasActions ? 2 : 1)} className="px-4 py-12 text-center text-muted-foreground">
                                                            Loading available records...
                                                          </td>
                                                        </tr>
                                                      ) : filteredData.length === 0 ? (
                                                        <tr>
                                                          <td colSpan={jsonKeys.length + (hasActions ? 2 : 1)} className="px-4 py-12 text-center text-muted-foreground">
                                                            No records found matching your filters.
                                                          </td>
                                                        </tr>
                                                      ) : (
                                                        paginatedData.map((row, rowIndex) => {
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

                                                          const rawStatus = empMap[canonicalRowCode] || empMap[rawRowCode] || empMap[unpaddedRowCode] || empMap[paddedRowCode];
                                                          const rawRowStatus = String(row.status || "").toLowerCase();

                                                          // Consistent inactivity evaluation: explicit manual inactive takes precedence, followed by inact rule
                                                          let isEmployeeInactive = false;
                                                          if (rawStatus === "inactive" || effStatus === "inactive" || rawRowStatus === "inactive") {
                                                            isEmployeeInactive = true;
                                                          } else if (inact) {
                                                            isEmployeeInactive = Boolean(inact.isInactive || inact.rejoinedPending);
                                                          } else if (!inactivityMap) {
                                                            // While inactivityMap is loading from EasyTimePro, show DB status immediately
                                                            isEmployeeInactive = rawRowStatus === "inactive" || rawRowStatus === "false";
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
                                                          const isMasterRowActive = rawRowStatus !== "inactive" && rawRowStatus !== "false";
                                                          const isRowActive = isEmployeePage ? !isEmployeeInactive : isMasterRowActive;
                                                          const isRowInactive = !isRowActive;
                                                          const is10PlusDaysInactive = isEmployeeInactive;
                                                          const daysInactive = inact?.daysInactive ?? 45;

                                                          const isClickableRow = Boolean(onRowClick);

                                                          return (
                                                            <tr
                                                              key={row.id || row.emp_code || row.dept_code || rowIndex}
                                                              onClick={() => {
                                                                if (onRowClick) {
                                                                  onRowClick(row);
                                                                }
                                                              }}
                                                              className={cn(
                                                                "border-b border-border/60 transition-colors",
                                                                isClickableRow ? "cursor-pointer hover:bg-primary/5 dark:hover:bg-primary/10" : "hover:bg-accent/10",
                                                                isRowInactive && "grayscale-[30%] text-muted-foreground"
                                                              )}
                                                            >
                                                              <td className={cn(
                                                                "px-2 py-1 text-[11px] font-mono text-muted-foreground border-r border-border/30 text-center bg-card",
                                                                isEmployeePage ? "w-12" : "sticky left-0 z-10 w-12 min-w-[48px] max-w-[48px] shadow-xs"
                                                              )}>
                                                                {(currentPage - 1) * rowsPerPage + rowIndex + 1}
                                                              </td>
                                                              {(isEmployeePage ? ["emp_code", "first_name", "sub_contractor", "department", "position", "status", "location", "hire_date", "gender", "birthday", "mobile", "email"].filter(k => !(k === "sub_contractor" && (staffFilterActive || blueCollarFilterActive || othersFilterActive))) : jsonKeys).map((key) => {
                                                                let rawVal = row[key];
                                                                const empCode = row.emp_code || row.id;
                                                                const cleanCode = empCode ? String(empCode).trim() : "";
                                                                const unpaddedCode = !isNaN(Number(cleanCode)) ? String(parseInt(cleanCode, 10)) : cleanCode;
                                                                const mappedEmp = empCode ? getDatabaseEmployee(dbEmployeesMap, cleanCode) : null;

                                                                if (key === "status") {
                                                                  if (!isEmployeePage && row.status) {
                                                                    const s = String(row.status);
                                                                    const isPresent = s === "Present";
                                                                    const isCheckedOut = s === "Checked Out";
                                                                    const isLeave = s === "On Leave";
                                                                    const isOD = s === "On OD";
                                                                    const isAbsent = s === "Absent";
                                                                    const isInactive = s === "Inactive";

                                                                    let badgeClass = "bg-muted text-foreground";
                                                                    if (isPresent) badgeClass = "bg-emerald-600 text-white";
                                                                    else if (isCheckedOut) badgeClass = "bg-sky-600 text-white";
                                                                    else if (isLeave) badgeClass = "bg-purple-600 text-white";
                                                                    else if (isOD) badgeClass = "bg-amber-600 text-white";
                                                                    else if (isAbsent) badgeClass = "bg-rose-600 text-white";
                                                                    else if (isInactive) badgeClass = "bg-slate-600 text-white";

                                                                    return (
                                                                          <td key={key} className="px-3 py-1 border-r border-border/30 whitespace-nowrap">
                                                                            <span className={cn("inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold uppercase leading-tight shadow-2xs", badgeClass)}>
                                                                              {s}
                                                                            </span>
                                                                          </td>
                                                                          );
                      }

                                                                          return (
                                                                            <td key={key} className="px-3 py-1 border-r border-border/30 whitespace-nowrap">
                                                                              {isRowActive ? (
                                                                                  <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold uppercase leading-tight bg-emerald-600 text-white shadow-2xs">
                                                                                    Active
                                                                                  </span>
                                                                                  ) : (
                                                                                  <span
                                                                                    className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold uppercase leading-tight bg-rose-600 text-white shadow-2xs"
                                                                                    title={is10PlusDaysInactive ? `${daysInactive || 10}+ days without biometric punch` : undefined}
                                                                                  >
                                                                                    Inactive
                                                                                  </span>
                          )}
                                                                                </td>
                                                                              );
                    }

                                                                              // Fallbacks for specific keys
                                                                              const rawDeptName = typeof row.department === "object" ? row.department?.dept_name || row.department?.name : (typeof row.department === "string" ? row.department : row.dept_name);

                                                                              const isRawDeptSubcontractor = rawDeptName && rawDeptName !== "Department" && rawDeptName !== "Staff" && rawDeptName !== "Rathinam Engineering" && rawDeptName !== "Production" && rawDeptName !== "Store" && rawDeptName !== "QC Lab" && rawDeptName !== "Wall Panel" && rawDeptName !== "Steel & Bar Bending" && rawDeptName !== "Column Beam" && rawDeptName !== "Hollow Core Slab" && rawDeptName !== "3rd Phase" && rawDeptName !== "4th Phase" && rawDeptName !== "Logistics" && rawDeptName !== "Maintenance" && rawDeptName !== "House Keeping" && rawDeptName !== "Accounts" && rawDeptName !== "Admin" && rawDeptName !== "HR & Admin" && rawDeptName !== "Planning" && rawDeptName !== "Erection" && rawDeptName !== "Grouting" && rawDeptName !== "Steel" && rawDeptName !== "Mould" && rawDeptName !== "QC" && rawDeptName !== "Concrete" && rawDeptName !== "Surveyor" && rawDeptName !== "Security" && rawDeptName !== "Plant" && rawDeptName !== "Transport" && rawDeptName !== "Hydra" && rawDeptName !== "Water Proof";

                                                                              const activeSelectedSubName = selectedDept && selectedDept !== "all" ? selectedDept.split("___")[1] || selectedDept : null;

                                                                              if (key === "employee_name" || key === "first_name" || key === "name") {
                      if (mappedEmp?.name && mappedEmp.name !== cleanCode && isNaN(Number(mappedEmp.name))) {
                                                                                rawVal = mappedEmp.name;
                      } else if (rawVal && rawVal !== cleanCode && isNaN(Number(rawVal))) {
                                                                                rawVal = rawVal;
                      } else {
                                                                                rawVal = "—";
                      }
                    } else if (key === "contractor" || key === "sub_contractor") {
                      const isStaff = isStaffEmployee(row, mappedEmp);
                                                                              const isBC = isBlueCollarEmployee(row, mappedEmp);
                                                                              const isMgmt = isOthersEmployee(row, mappedEmp);

                                                                              if (isStaff) {
                                                                                rawVal = "Staff";
                      } else if (isBC) {
                                                                                rawVal = "Blue Collar Employee";
                      } else if (isMgmt) {
                                                                                rawVal = (mappedEmp?.contractor && mappedEmp.contractor !== "—") ? mappedEmp.contractor : "VME Group";
                      } else {
                        const subName = (mappedEmp?.contractor && mappedEmp.contractor !== "—" && mappedEmp.contractor !== "Staff" && mappedEmp.contractor !== "Blue Collar Employee" && mappedEmp.contractor.toLowerCase() !== "external / unmapped") ? mappedEmp.contractor : null;
                                                                              const rawSub = row.contractor || row.sub_contractor || row.subcontractor || row.vendor;
                                                                              const isValidRaw = rawSub && rawSub !== "Department" && rawSub !== "Staff" && rawSub !== "Blue Collar Employee" && rawSub !== "Rathinam Engineering" && String(rawSub).toLowerCase() !== "external / unmapped";
                                                                              let finalVal = subName || (isValidRaw ? rawSub : null) || (isRawDeptSubcontractor ? rawDeptName : null) || activeSelectedSubName || "—";
                                                                              if (finalVal.toLowerCase().includes("rathinam")) {
                                                                                finalVal = "Blue Collar Employee";
                        }
                                                                              if (finalVal.toLowerCase() === "external / unmapped" || finalVal.toLowerCase() === "department") {
                                                                                finalVal = "—";
                        }
                                                                              rawVal = finalVal;
                      }
                    } else if (key === "department") {
                      const dbDeptName = dbEmpDepts?.get(cleanCode) || dbEmpDepts?.get(unpaddedCode);
                                                                              const mappedDept = (mappedEmp?.department && mappedEmp.department !== "—") ? mappedEmp.department : null;
                                                                              if (dbDeptName) {
                                                                                rawVal = dbDeptName;
                      } else if (mappedDept) {
                                                                                rawVal = mappedDept;
                      } else if (rawDeptName && !isRawDeptSubcontractor) {
                                                                                rawVal = rawDeptName;
                      } else {
                        const directDept = row.dept_name || row.department;
                                                                              rawVal = isEmployeePage ? "Production" : (directDept || "—");
                      }
                    } else if (key === "position" || key === "designation") {
                      const mappedDesig = (mappedEmp?.designation && mappedEmp.designation !== "—") ? mappedEmp.designation : null;
                                                                              const rawPos = typeof row.position === "object" ? row.position?.position_name || row.position?.name : row.position || row.designation || row.position_name;
                                                                              rawVal = mappedDesig || rawPos || "—";
                    } else if (key === "location") {
                                                                                rawVal = (mappedEmp?.location && mappedEmp.location !== "—") ? mappedEmp.location : (row.location || row.city || row.location_name);
                    } else if (key === "birthday" && !rawVal && row.dob) {
                                                                                rawVal = row.dob;
                    }

                                                                              const formatted = formatJsonValue(rawVal);
                                                                              const isBool = typeof rawVal === "boolean";
                                                                              const isNull = rawVal === null || rawVal === undefined || rawVal === "" || rawVal === "—";

                                                                              let cellTitle = String(formatted);
                                                                              if (key === "check_in" && row._check_in_full) {
                                                                                cellTitle = `First Check In\n${row._check_in_full}`;
                    } else if (key === "check_out" && row._check_out_full) {
                                                                                cellTitle = `Last Check Out\n${row._check_out_full}`;
                    }

                                                                              const isDirectEmployee =
                                                                              row.sourceTable === "vme_staff" ||
                                                                              row.sourceTable === "blue_collar_employees" ||
                                                                              row.sourceTable === "vme_management" ||
                                                                              row._sourceTable === "vme_staff" ||
                                                                              row._sourceTable === "blue_collar_employees" ||
                                                                              row._sourceTable === "vme_management" ||
                                                                              mappedEmp?.sourceTable === "vme_staff" ||
                                                                              mappedEmp?.sourceTable === "blue_collar_employees" ||
                                                                              mappedEmp?.sourceTable === "vme_management" ||
                                                                              row.category === "staff" ||
                                                                              row.category === "blue_collar" ||
                                                                              row.category === "management" ||
                                                                              row.category === "others" ||
                                                                              isStaffEmployee(row, mappedEmp) ||
                                                                              isBlueCollarEmployee(row, mappedEmp) ||
                                                                              isOthersEmployee(row, mappedEmp);

                                                                              const isSubcontractorRow =
                                                                              !isDirectEmployee &&
                                                                              (row.category === "subcontractor" ||
                                                                              String(row.category || "").toLowerCase().includes("sub") ||
                                                                              row.sourceTable === "subcontractor_labour" ||
                                                                              row._sourceTable === "subcontractor_labour" ||
                                                                              mappedEmp?.sourceTable === "subcontractor_labour" ||
                                                                              (row.contractor &&
                                                                              row.contractor !== "Staff" &&
                                                                              row.contractor !== "Blue Collar Employee" &&
                                                                              row.contractor !== "VME Group" &&
                                                                              row.contractor !== "Management" &&
                                                                              row.contractor !== "Others"));

                                                                              const isId = key === "employee_id" || key === "emp_code";
                                                                              const isName = key === "employee_name" || key === "first_name" || key === "name";
                                                                              const isContractor = key === "contractor" || key === "sub_contractor";

                                                                              const isStickyCol = !isEmployeePage && (isId || isName || isContractor);

                                                                              let stickyClass = "max-w-[320px] truncate";
                                                                              if (isStickyCol) {
                      if (isId) {
                                                                                stickyClass = "sticky left-12 z-10 bg-card w-[120px] min-w-[120px] max-w-[120px] truncate";
                      } else if (isName) {
                                                                                stickyClass = "sticky left-[168px] z-10 bg-card w-[140px] min-w-[140px] max-w-[140px] truncate";
                      } else if (isContractor) {
                                                                                stickyClass = "sticky left-[308px] z-10 bg-card w-[150px] min-w-[150px] max-w-[150px] truncate";
                      }
                    }

                                                                              return (
                                                                              <td
                                                                                key={key}
                                                                                className={cn(
                                                                                  "px-3 py-1 border-r border-border/30 text-foreground whitespace-nowrap text-xs",
                                                                                  stickyClass
                                                                                )}
                                                                                title={cellTitle}
                                                                              >
                                                                                {(key === "emp_code" || key === "employee_id") && onEmpCodeClick && !isSubcontractorRow ? (
                                                                                  <button
                                                                                    type="button"
                                                                                    onClick={(e) => {
                                                                                      e.stopPropagation();
                                                                                      onEmpCodeClick(row);
                                                                                    }}
                                                                                    className="text-primary font-mono font-semibold hover:underline cursor-pointer"
                                                                                  >
                                                                                    {formatted}
                                                                                  </button>
                                                                                ) : key === "employee_id" || key === "emp_code" ? (
                                                                                  <span
                                                                                    className={cn(
                                                                                      "font-mono font-bold",
                                                                                      isSubcontractorRow ? "text-foreground/80 cursor-default" : "text-primary",
                                                                                      isClickableRow && "hover:underline cursor-pointer"
                                                                                    )}
                                                                                  >
                                                                                    {formatted}
                                                                                  </span>
                                                                                ) : key === "category" ? (() => {
                                                                                  const rawValStr = String(rawVal || "").toLowerCase();
                                                                                  const isMismatch = rawValStr.includes("mismatch") || row._category === "mismatch" || row.category === "Mismatch";
                                                                                  if (isMismatch) {
                                                                                    return (
                                                                                      <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20">
                                                                                        Mismatch
                                                                                      </span>
                                                                                    );
                                                                                  }
                                                                                  if (!rawVal || rawVal === "—" || rawValStr === "—" || rawValStr === "" || rawValStr === "external / unmapped") {
                                                                                    return <span className="text-muted-foreground/60 italic">—</span>;
                                                                                  }
                                                                                  const isStaffCat = rawValStr.includes("staff");
                                                                                  const isBlueCollarCat = rawValStr.includes("blue") || rawValStr.includes("rathinam");
                                                                                  const isMgmtCat = rawValStr.includes("management") || rawValStr.includes("others") || rawValStr.includes("vme group");
                                                                                  const isSubconCat = rawValStr.includes("sub") || rawValStr.includes("contractor");

                                                                                  const badgeLabel = isStaffCat
                                                                                    ? "Staff"
                                                                                    : isBlueCollarCat
                                                                                      ? "Blue Collar Employee"
                                                                                      : isMgmtCat
                                                                                        ? "Others"
                                                                                        : isSubconCat
                                                                                          ? "Sub Contractor"
                                                                                          : formatted;

                                                                                  return (
                                                                                    <span
                                                                                      className={cn(
                                                                                        "inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold",
                                                                                        isStaffCat
                                                                                          ? "bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20"
                                                                                          : isBlueCollarCat
                                                                                            ? "bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20"
                                                                                            : isMgmtCat
                                                                                              ? "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border border-indigo-500/20"
                                                                                              : isSubconCat
                                                                                                ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20"
                                                                                                : "bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20"
                                                                                      )}
                                                                                    >
                                                                                      {badgeLabel}
                                                                                    </span>
                                                                                  );
                                                                                })() : key === "areaName" || key === "area_name" || key === "area" ? (
                                                                                  <span className="font-medium text-foreground">{formatted}</span>
                                                                                ) : key === "terminalAlias" || key === "terminal_alias" ? (
                                                                                  <span className="font-mono text-xs text-muted-foreground">{formatted}</span>
                                                                                ) : key === "check_in" ? (
                                                                                  <span className="font-medium text-emerald-600 dark:text-emerald-400">{formatted}</span>
                                                                                ) : key === "check_out" ? (
                                                                                  <span className="font-medium text-rose-600 dark:text-rose-400">{formatted}</span>
                                                                                ) : key === "work_hrs" || key === "work_hours" ? (
                                                                                  <span className="font-mono font-semibold text-blue-600 dark:text-blue-400">{formatted}</span>
                                                                                ) : key === "total_hrs" || key === "total_hours" ? (
                                                                                  <span className="font-mono font-semibold text-purple-600 dark:text-purple-400">{formatted}</span>
                                                                                ) : isBool ? (
                                                                                  <span
                                                                                    className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium ${rawVal
                                                                                      ? "bg-green-100 dark:bg-green-950/50 text-green-700 dark:text-green-300"
                                                                                      : "bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400"
                                                                                      }`}
                                                                                  >
                                                                                    {formatted}
                                                                                  </span>
                                                                                ) : isNull ? (
                                                                                  <span className="text-muted-foreground/60 italic">—</span>
                                                                                ) : (
                                                                                  formatted
                                                                                )}
                                                                              </td>
                                                                              );
                  })}
                                                                              {hasActions && (
                                                                                  <td className="px-2 py-0.5 border-l border-border/30 text-center whitespace-nowrap">
                                                                                    <div className="flex items-center justify-center gap-2">
                                                                                      {Boolean(row.emp_code || row.id || row.employee_id || isEmployeePage) && (() => {
                                                                                        const targetCode = canonicalRowCode || rawRowCode;
                                                                                        return (
                                                                                          <div
                                                                                            className="flex items-center gap-1.5 px-1.5 py-0.5 rounded bg-muted/40 border border-border/50 shadow-2xs"
                                                                                            title={isAdminOrHR ? "Toggle Active / Inactive status" : "Only Admin or HR users can toggle status"}
                                                                                          >
                                                                                            <Switch
                                                                                              className="scale-75 origin-center"
                                                                                              checked={isRowActive}
                                                                                              disabled={!isAdminOrHR}
                                                                                              onCheckedChange={async (checked) => {
                                                                                                if (!isAdminOrHR) {
                                                                                                  toast.error("Only Admin or HR users can change status.");
                                                                                                  return;
                                                                                                }
                                                                                                const newStatus = checked ? "Active" : "Inactive";

                                                                                                if (!isEmployeePage) {
                                                                                                  const itemId = row.id;
                                                                                                  const itemName =
                                                                                                    row.position_name ||
                                                                                                    row.area_name ||
                                                                                                    row.location_name ||
                                                                                                    row.dept_name ||
                                                                                                    row.name ||
                                                                                                    row.title ||
                                                                                                    `Record #${itemId}`;

                                                                                                  const lowTitle = (title || "").toLowerCase();
                                                                                                  const targetTable =
                                                                                                    lowTitle.includes("area") ? "areas" :
                                                                                                      lowTitle.includes("designation") || lowTitle.includes("position") ? "designations" :
                                                                                                        lowTitle.includes("location") ? "locations" :
                                                                                                          lowTitle.includes("department") ? "departments" : null;

                                                                                                  if (targetTable && itemId) {
                                                                                                    try {
                                                                                                      const { error } = await (supabase as any)
                                                                                                        .from(targetTable)
                                                                                                        .update({ status: newStatus })
                                                                                                        .eq("id", itemId);
                                                                                                      if (error) throw error;

                                                                                                      qc.invalidateQueries({ queryKey: [`db_${targetTable}_table`] });
                                                                                                      qc.invalidateQueries({ queryKey: ["db_designations_table"] });
                                                                                                      qc.invalidateQueries({ queryKey: ["db_areas_table"] });
                                                                                                      qc.invalidateQueries({ queryKey: ["db_locations_table"] });
                                                                                                      qc.invalidateQueries({ queryKey: ["vendor_areas_api"] });
                                                                                                      qc.invalidateQueries({ queryKey: ["vendor_departments_api"] });
                                                                                                      toast.success(`${title || "Record"} "${itemName}" marked as ${newStatus}.`);
                                                                                                    } catch (err: any) {
                                                                                                      toast.error(`Failed to update ${title}: ${err.message || "Database error"}`);
                                                                                                    }
                                                                                                  } else {
                                                                                                    toast.success(`${title || "Record"} "${itemName}" marked as ${newStatus}.`);
                                                                                                  }
                                                                                                  return;
                                                                                                }

                                                                                                const empName = `${row.first_name || ""} ${row.last_name || ""}`.trim() || targetCode;
                                                                                                const newEmpStatus = checked ? "active" : "inactive";

                                                                                                const unpaddedTarget = !isNaN(Number(targetCode)) ? String(parseInt(targetCode, 10)) : targetCode;
                                                                                                const paddedTarget = !isNaN(Number(targetCode)) ? String(parseInt(targetCode, 10)).padStart(5, "0") : targetCode;
                                                                                                const unpaddedRaw = !isNaN(Number(rawRowCode)) ? String(parseInt(rawRowCode, 10)) : rawRowCode;
                                                                                                const paddedRaw = !isNaN(Number(rawRowCode)) ? String(parseInt(rawRowCode, 10)).padStart(5, "0") : rawRowCode;
                                                                                                const allTargetCodes = Array.from(new Set([targetCode, rawRowCode, canonicalRowCode, unpaddedTarget, paddedTarget, unpaddedRaw, paddedRaw])).filter(Boolean);

                                                                                                // 1. Instant local updates across all code formats
                                                                                                allTargetCodes.forEach((c) => {
                                                                                                  setEmployeeStatus(c, newEmpStatus);
                                                                                                  updateInactivityRecord(c, !checked, checked ? 0 : 10);
                                                                                                });

                                                                                                // Synchronously update in-memory query cache for instant reactivity
                                                                                                qc.setQueriesData(
                                                                                                  { queryKey: ["workforce_inactivity_subcontractors"] },
                                                                                                  (old: Map<string, any> | undefined) => {
                                                                                                    if (!old) return old;
                                                                                                    const next = new Map(old);
                                                                                                    const item = {
                                                                                                      empCode: targetCode,
                                                                                                      isInactive: !checked,
                                                                                                      daysInactive: checked ? 0 : 10,
                                                                                                      name: empName,
                                                                                                    };
                                                                                                    allTargetCodes.forEach((c) => next.set(c, item));
                                                                                                    return next;
                                                                                                  }
                                                                                                );

                                                                                                // Determine category
                                                                                                const mappedEmp = getDatabaseEmployee(dbEmployeesMap, targetCode);
                                                                                                const isStaffEmp = mappedEmp?.contractor === "Staff" || mappedEmp?.sourceTable === "vme_staff" || row.category === "staff";
                                                                                                const isRathinamEmp = mappedEmp?.contractor === "Blue Collar Employee" || mappedEmp?.contractor === "Rathinam" || mappedEmp?.sourceTable === "blue_collar_employees" || row.category === "blue_collar" || row.category === "rathinam";
                                                                                                const isOthersEmp = mappedEmp?.contractor === "VME Group" || mappedEmp?.sourceTable === "vme_management" || row.category === "management";
                                                                                                const category = isStaffEmp ? "Staff" : isRathinamEmp ? "Blue Collar" : isOthersEmp ? "Others" : "Subcontractor";

                                                                                                // 2. Background sync & notifications
                                                                                                if (newEmpStatus === "active") {
                                                                                                  void registerAndApproveReactivation({
                                                                                                    empCode: targetCode,
                                                                                                    empName,
                                                                                                    category,
                                                                                                    contractorName: mappedEmp?.contractor || row.contractor || row.sub_contractor,
                                                                                                    department: mappedEmp?.department || (typeof row.department === "object" ? row.department?.dept_name : row.department),
                                                                                                    designation: mappedEmp?.designation || (typeof row.position === "object" ? row.position?.position_name : row.position),
                                                                                                  });
                                                                                                  qc.invalidateQueries({ queryKey: ["db_direct_employees_all"] });
                                                                                                  qc.invalidateQueries({ queryKey: ["db_employees"] });
                                                                                                  qc.invalidateQueries({ queryKey: ["workforce_inactivity_subcontractors"] });
                                                                                                  toast.success(`Employee "${empName}" marked as Active and updated in DB.`);
                                                                                                } else {
                                                                                                  void deactivateWorkerDirectly(targetCode);
                                                                                                  if (rawRowCode && rawRowCode !== targetCode) {
                                                                                                    void deactivateWorkerDirectly(rawRowCode);
                                                                                                  }
                                                                                                  qc.invalidateQueries({ queryKey: ["db_direct_employees_all"] });
                                                                                                  qc.invalidateQueries({ queryKey: ["db_employees"] });
                                                                                                  qc.invalidateQueries({ queryKey: ["workforce_inactivity_subcontractors"] });
                                                                                                  toast.warning(`Employee "${empName}" marked as Inactive and updated in DB.`);
                                                                                                }
                                                                                              }}
                                                                                            />
                                                                                            <span className={`text-[11px] font-semibold min-w-[44px] text-left ${isRowActive ? "text-green-600 dark:text-green-400" : "text-red-500 dark:text-red-400"}`}>
                                                                                              {isRowActive ? "Active" : "Inactive"}
                                                                                            </span>
                                                                                          </div>
                                                                                        );
                                                                                      })()}
                                                                                      {onEdit && (
                                                                                        <Button
                                                                                          variant="ghost"
                                                                                          size="icon"
                                                                                          className="h-6 w-6 text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 cursor-pointer"
                                                                                          onClick={() => onEdit(row)}
                                                                                          title="Edit"
                                                                                        >
                                                                                          <Pencil className="h-3 w-3" />
                                                                                        </Button>
                                                                                      )}
                                                                                      {onDelete && !isEmployeePage && (
                                                                                        <Button
                                                                                          variant="ghost"
                                                                                          size="icon"
                                                                                          className="h-6 w-6 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                                                                                          onClick={() => onDelete(row)}
                                                                                          title="Delete"
                                                                                        >
                                                                                          <Trash2 className="h-3 w-3" />
                                                                                        </Button>
                                                                                      )}
                                                                                    </div>
                                                                                  </td>
                  )}
                                                                                </tr>
                                                                              );
              })
            )}
                                                                            </tbody>
                                                                          </table>
                                                                      </div>

                                                                          {/* Pagination Controls - Within the table card */}
                                                                          {filteredData.length > 0 && (
                                                                            <div className="flex flex-wrap items-center justify-between gap-3 px-3 py-1.5 border-t border-border bg-card shrink-0">
                                                                              <div className="flex items-center gap-2">
                                                                                <span className="text-xs text-muted-foreground font-medium">Rows per page:</span>
                                                                                <Select value={String(rowsPerPage)} onValueChange={(v) => { setRowsPerPage(Number(v)); setCurrentPage(1); }}>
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
                                                                                    <SelectItem value="1000000">All</SelectItem>
                                                                                  </SelectContent>
                                                                                </Select>
                                                                              </div>

                                                                                  <div className="flex items-center gap-3">
                                                                                    <span className="text-xs text-muted-foreground font-medium">
                                                                                      Page {currentPage} of {totalPages || 1}
                                                                                    </span>
                                                                                    <div className="flex items-center gap-1">
                                                                                      <Button
                                                                                        variant="outline"
                                                                                        size="sm"
                                                                                        className="h-7 px-2.5 text-xs cursor-pointer"
                                                                                        disabled={currentPage <= 1}
                                                                                        onClick={() => setCurrentPage(p => p - 1)}
                                                                                      >
                                                                                        Prev
                                                                                      </Button>
                                                                                      <Button
                                                                                        variant="outline"
                                                                                        size="sm"
                                                                                        className="h-7 px-2.5 text-xs cursor-pointer"
                                                                                        disabled={currentPage >= totalPages}
                                                                                        onClick={() => setCurrentPage(p => p + 1)}
                                                                                      >
                                                                                        Next
                                                                                      </Button>
                                                                                    </div>
                                                                                  </div>
                                                                                </div>
        )}
      </div>
    </div>
  );
}
