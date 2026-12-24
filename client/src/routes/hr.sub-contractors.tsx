import { createFileRoute, Link, useRouterState } from "@tanstack/react-router";
import { useState, useMemo, useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { PageHeader, StatCard } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { StatusBadge } from "@/components/StatusBadge";
import { Badge } from "@/components/ui/badge";
import { exportDetailedAttendanceToExcelJS, exportTableToExcel, exportRowsToExcel, exportStyledTableToExcel, exportAttendanceToExcel } from "@/lib/excel";
import { exportDetailedAttendanceToPdf, exportTableToPdf, exportAttendanceToPdf } from "@/lib/pdf";
import { useRole } from "@/lib/roles";
import { getEmployeeEffectiveStatus, setEmployeeStatus, setContractorMasterStatus, getEmployeeStatusMap, useHRStatuses } from "@/lib/hr-status";
import { useDatabaseEmployees, getDatabaseEmployee, getCanonicalEmpCode } from "@/lib/db-employees";
import { computeWorkforceInactivityMap, clearInactivityCache, updateInactivityRecord } from "@/lib/attendance-inactivity";
import { registerAndApproveReactivation, deactivateWorkerDirectly } from "@/lib/reactivations";
import { AttendanceCalendarTab } from "@/components/hr/AttendanceCalendarTab";
import { isDesignatedPunchForEmployee } from "@/lib/attendance-shift-calc";

import { LayoutDashboard, Users, FileSpreadsheet, FileText, Plus, RefreshCcw, Handshake, BarChart2, Download, Loader2, ChevronLeft, ChevronRight, Search, X, Clock, RotateCcw, Play, ListFilter, Info, Building2, AlertTriangle, CalendarDays, Filter, MapPin, AlertCircle, ArrowUpDown, ArrowUp, ArrowDown } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { VendorAttendanceTable } from "@/components/hr/VendorAttendanceTable";
import { fetchVendorTransactions, fetchVendorEmployees, fetchVendorDepartments, fetchVendorAreas, createVendorDepartment } from "@/lib/attendance-api";
import { format, parseISO, startOfDay, endOfDay, addDays, subDays, startOfMonth, endOfMonth } from "date-fns";
import { DateRangePicker } from "@/components/ui/date-range-picker";
import { DateRange } from "react-day-picker";
import * as XLSXStyle from "xlsx";
import { cn } from "@/lib/utils";
import {
  ColumnFilterHeader,
  applyColumnFilters,
  emptyColumnFilterState,
  type ColumnFilterState,
} from "@/components/ui/column-filter";

export const Route = createFileRoute("/hr/sub-contractors")({
  head: () => ({ meta: [{ title: "Sub-Contractor Hub · HR" }] }),
  component: ContractorManagementPage,
});

const TABS = [
  { id: "agencies", label: "Contractor Master", icon: Handshake },
  { id: "workers", label: "Workforce", icon: Users },
  { id: "attendance", label: "Attendance & Sync", icon: RefreshCcw },
  { id: "reports", label: "Reports", icon: BarChart2 },
];

function ContractorManagementPage() {
  const { searchStr } = useRouterState({
    select: (s) => ({ searchStr: s.location.searchStr || "" }),
  });
  const tabFromQuery = useMemo(() => {
    const sp = new URLSearchParams(searchStr);
    return sp.get("tab") || "agencies";
  }, [searchStr]);

  const [activeTab, setActiveTab] = useState(tabFromQuery);

  useEffect(() => {
    if (tabFromQuery) {
      setActiveTab(tabFromQuery);
    }
  }, [tabFromQuery]);

  const handleTabChange = (tabId: string) => {
    setActiveTab(tabId);
    if (typeof window !== "undefined") {
      const sp = new URLSearchParams(window.location.search);
      sp.set("tab", tabId);
      window.history.replaceState(null, "", `${window.location.pathname}?${sp.toString()}`);
    }
  };

  const subFromQuery = useMemo(() => {
    const sp = new URLSearchParams(searchStr);
    return sp.get("sub");
  }, [searchStr]);

  return (
    <div className="flex flex-col bg-background min-h-[calc(100vh-56px)]">
      <div className="flex-1 p-2.5 sm:p-3 flex flex-col">
        {activeTab === "agencies" && <AgenciesTab />}
        {activeTab === "workers" && <WorkersTab />}
        {activeTab === "attendance" && <AttendanceTab />}
        {activeTab === "reports" && <ReportsTab />}
      </div>
    </div>
  );
}

function DashboardTab() {
  const { data: dashboardData, isLoading } = useQuery({
    queryKey: ["hr_sub_contractor_dashboard"],
    queryFn: async () => {
      const { data: contractors } = await (supabase as any).from("hr_sub_contractors").select("*");
      const { data: workers } = await (supabase as any).from("hr_sub_contractor_workers").select("id, sub_contractor_id, status");

      const activeWorkers = (workers || []).filter((w: any) => w.status === 'active').length;

      // Expiring contracts (mock logic for demo, in reality use valid_until)
      const expiring = (contractors || []).filter((c: any) => {
        if (!c.valid_until) return false;
        const diff = new Date(c.valid_until).getTime() - new Date().getTime();
        return diff > 0 && diff < 30 * 24 * 3600 * 1000;
      }).length;

      return {
        activeAgencies: (contractors || []).filter((c: any) => c.status === 'active').length,
        activeWorkers,
        expiring
      };
    }
  });

  return (
    <div className="space-y-6 animate-in fade-in">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatCard label="Active Contracts" value={isLoading ? "-" : dashboardData?.activeAgencies || 0} accent="primary" />
        <StatCard label="Total Active Workers" value={isLoading ? "-" : dashboardData?.activeWorkers || 0} accent="accent" />
        <StatCard label="Today's Attendance" value="96.1%" accent="green" />
        <StatCard label="Contract Expiry Alerts" value={isLoading ? "-" : dashboardData?.expiring || 0} hint="Expiring within 30 days" accent="destructive" />
      </div>
    </div>
  );
}

function AgenciesTab() {
  const role = useRole();
  const isAdminOrHR = role === "Admin" || role === "HR Admin";
  const { contractorMap } = useHRStatuses();
  const qc = useQueryClient();

  const { data: dbSubcontractors = [], isLoading } = useQuery({
    queryKey: ["subcontractor_master_agencies_tab"],
    queryFn: async () => {
      const [dbRes, apiRes] = await Promise.all([
        (supabase as any).from("subcontractor_master").select("*"),
        fetchVendorDepartments().catch(() => ({ data: [] })),
      ]);
      if (dbRes.error) throw dbRes.error;

      let rows: any[] = dbRes.data || [];
      const apiDepts: any[] = Array.isArray((apiRes as any)?.data)
        ? (apiRes as any).data
        : Array.isArray(apiRes)
          ? apiRes
          : [];

      if (apiDepts.length > 0) {
        const byCode = new Map<string, any>();
        const byNameNoCode = new Map<string, any>();
        rows.forEach((r: any) => {
          const c = String(r.code || "").trim().toUpperCase();
          if (c) {
            byCode.set(c, r);
          } else {
            const n = String(r.company_name || r.contractor_name || "").trim().toLowerCase();
            if (n && !byNameNoCode.has(n)) byNameNoCode.set(n, r);
          }
        });

        const toInsert: any[] = [];
        const toUpdate: { id: string; code: string }[] = [];

        apiDepts.forEach((d: any) => {
          const deptCode = String(d.dept_code || "").trim();
          const deptName = String(d.dept_name || "").trim();
          if (!deptCode || !deptName) return;

          const codeKey = deptCode.toUpperCase();
          if (codeKey.startsWith("SC-") || codeKey.startsWith("SC00")) return;
          if (byCode.has(codeKey)) return;

          const nameKey = deptName.toLowerCase();
          const existingNoCode = byNameNoCode.get(nameKey);
          if (existingNoCode) {
            toUpdate.push({ id: existingNoCode.id, code: deptCode });
            byCode.set(codeKey, { ...existingNoCode, code: deptCode });
            byNameNoCode.delete(nameKey);
          } else {
            toInsert.push({
              code: deptCode,
              company_name: deptName,
              contractor_name: deptName,
              status: "Active",
            });
            byCode.set(codeKey, { code: deptCode, company_name: deptName });
          }
        });

        let didSync = false;
        if (toUpdate.length > 0) {
          await Promise.all(
            toUpdate.map((u) =>
              (supabase as any).from("subcontractor_master").update({ code: u.code }).eq("id", u.id)
            )
          );
          didSync = true;
        }
        if (toInsert.length > 0) {
          const { error: insErr } = await (supabase as any).from("subcontractor_master").insert(toInsert);
          if (!insErr) didSync = true;
          else console.warn("API subcontractor auto-save warning:", insErr);
        }
        if (didSync) {
          const { data: refreshed } = await (supabase as any).from("subcontractor_master").select("*");
          if (refreshed) rows = refreshed;
        }
      }

      const filtered = rows.filter((item: any) => {
        const code = String(item.code || item.id || "").trim().toUpperCase();
        if (code.startsWith("SC-") || code.startsWith("SC00") || code.startsWith("CLI-")) return false;
        if (item.remarks && typeof item.remarks === "string" && item.remarks.trim().startsWith("{")) {
          try {
            const parsed = JSON.parse(item.remarks);
            const pt = String(parsed?.party_type || "").toLowerCase();
            const src = String(parsed?.source || "").toLowerCase();
            if (pt.includes("client") || src === "sales_order" || src === "enquiry") return false;
          } catch { }
        }
        return true;
      });
      return filtered.sort((a: any, b: any) => {
        const numA = parseInt(String(a.code || "0"), 10);
        const numB = parseInt(String(b.code || "0"), 10);
        if (!isNaN(numA) && !isNaN(numB) && numA > 0 && numB > 0) {
          return numA - numB;
        }
        return String(a.code || "").localeCompare(String(b.code || ""), undefined, { numeric: true });
      });
    }
  });

  const { data: employeesRaw } = useQuery({
    queryKey: ["vendor_employees_api"],
    queryFn: async () => fetchVendorEmployees().then(res => {
      const arr = res?.data || res;
      return Array.isArray(arr) ? arr : [];
    })
  });
  const employees = Array.isArray(employeesRaw) ? employeesRaw : (employeesRaw as any)?.data || [];

  const { data: dbEmployeesMap } = useDatabaseEmployees();
  const { data: dbSubcontractorLabour = [] } = useQuery({
    queryKey: ["subcontractor_labour_agencies_tab"],
    queryFn: async () => {
      const { data } = await (supabase as any).from("subcontractor_labour").select("*");
      return data || [];
    }
  });

  const { data: dbBlueCollar = [] } = useQuery({
    queryKey: ["blue_collar_agencies_tab"],
    queryFn: async () => {
      const { data } = await (supabase as any).from("blue_collar_employees").select("*");
      return data || [];
    }
  });

  const { data: inactivityMap } = useQuery({
    queryKey: ["workforce_inactivity_subcontractors", dbEmployeesMap ? dbEmployeesMap.size : 0],
    queryFn: async () => computeWorkforceInactivityMap(dbEmployeesMap, 10),
    staleTime: 5 * 60 * 1000,
    enabled: !!dbEmployeesMap && dbEmployeesMap.size > 0,
  });

  // Calculate labour counts (total & active) for each contractor
  const contractorLabourActivityMap = useMemo(() => {
    const counts = new Map<string, { total: number; active: number }>();
    const seenWorkerKeys = new Set<string>();
    const statusMap = getEmployeeStatusMap();

    const checkWorker = (code: string, contractorName: string) => {
      if (!code || !contractorName || contractorName === "—") return;
      const cleanCode = String(code).trim().toUpperCase();
      const unpaddedCode = !isNaN(Number(cleanCode)) ? String(parseInt(cleanCode, 10)) : cleanCode;
      const paddedCode = !isNaN(Number(cleanCode)) ? String(parseInt(cleanCode, 10)).padStart(5, "0") : cleanCode;
      const cKey = contractorName.trim().toLowerCase();
      const uniqueKey = `${cKey}___${cleanCode}`;
      if (seenWorkerKeys.has(uniqueKey)) return;
      seenWorkerKeys.add(uniqueKey);

      const canonicalCode = getCanonicalEmpCode(cleanCode, dbEmployeesMap);
      const inact = inactivityMap?.get(canonicalCode) || inactivityMap?.get(cleanCode) || inactivityMap?.get(unpaddedCode) || inactivityMap?.get(paddedCode);
      const rawStatus = statusMap[canonicalCode] || statusMap[cleanCode] || statusMap[unpaddedCode] || statusMap[paddedCode];

      const isManuallyInactive = rawStatus === "inactive";
      const isManuallyActive = rawStatus === "active";
      const isWorkerInactive = isManuallyInactive || (!isManuallyActive && (inact ? Boolean(inact.isInactive) : true));

      const cur = counts.get(cKey) || { total: 0, active: 0 };
      cur.total += 1;
      if (!isWorkerInactive) {
        cur.active += 1;
      }
      counts.set(cKey, cur);
    };

    // 1. DB Subcontractor Labour
    dbSubcontractorLabour.forEach((s: any) => {
      const subName = (s.subcontractor_name || s.contractor || "").trim();
      const code = s.employee_code || s.emp_id;
      if (subName && code) {
        checkWorker(code, subName);
      }
    });

    // 2. DB Blue Collar Employees (Rathinam Engineering)
    dbBlueCollar.forEach((b: any) => {
      const subName = (b.contractor || b.department || "Rathinam Engineering").trim();
      const code = b.emp_id || b.employee_code || b.id;
      if (subName && code) {
        checkWorker(code, subName);
        if (subName.toLowerCase().includes("rathinam")) {
          checkWorker(code, "Rathinam Engineering");
          checkWorker(code, "3");
        }
      }
    });

    // 3. Vendor Employees
    employees.forEach((emp: any) => {
      const empCode = String(emp.emp_code || emp.id || emp.employee_id || "").trim();
      const mappedEmp = getDatabaseEmployee(dbEmployeesMap, empCode);
      let vendorDeptName = "";
      if (emp.department && typeof emp.department === "object") {
        vendorDeptName = String(emp.department.dept_name || emp.department.name || "");
      } else if (emp.dept_name) {
        vendorDeptName = String(emp.dept_name);
      }
      const cName = (mappedEmp?.contractor && mappedEmp.contractor !== "—" ? mappedEmp.contractor : "") || vendorDeptName;
      if (cName && empCode) {
        checkWorker(empCode, cName);
      }
    });

    // 4. Database Employees Map
    if (dbEmployeesMap) {
      dbEmployeesMap.forEach((emp) => {
        if (emp.contractor && emp.contractor !== "—" && !emp.contractor.toLowerCase().includes("staff")) {
          checkWorker(emp.emp_id, emp.contractor);
          if (emp.contractor.toLowerCase().includes("rathinam")) {
            checkWorker(emp.emp_id, "Rathinam Engineering");
            checkWorker(emp.emp_id, "3");
          }
        }
      });
    }

    return counts;
  }, [dbSubcontractorLabour, dbBlueCollar, employees, dbEmployeesMap, inactivityMap]);

  const getContractorStatus = (dept: { id: string; name: string }) => {
    const dNameKey = dept.name.trim().toLowerCase();
    const dIdKey = dept.id.trim().toLowerCase();
    const labourInfo = contractorLabourActivityMap.get(dNameKey) ||
      contractorLabourActivityMap.get(dIdKey) ||
      Array.from(contractorLabourActivityMap.entries()).find(([k]) => k === dNameKey || k === dIdKey || k.includes(dNameKey) || dNameKey.includes(k))?.[1];

    const allLaboursInactive = Boolean(labourInfo && labourInfo.total > 0 && labourInfo.active === 0);
    const manualStatus = contractorMap[dept.id] || contractorMap[dept.name] || "active";
    if (allLaboursInactive) return "inactive";
    if (manualStatus === "inactive") return "inactive";
    return "active";
  };

  const [searchTerm, setSearchTerm] = useState("");
  const [pageSize, setPageSize] = useState(1000000);
  const [currentPage, setCurrentPage] = useState(1);
  const [colState, setColState] = useState<ColumnFilterState>(emptyColumnFilterState);

  const subconDepts = useMemo(() => {
    const list = dbSubcontractors.map((item: any) => {
      const deptObj = {
        id: String(item.code || item.id || "").trim(),
        name: String(item.company_name || item.contractor_name || item.name || "").trim(),
        status: item.status || "Active",
        raw: item,
      };
      const curStatus = getContractorStatus(deptObj);
      return {
        ...deptObj,
        effectiveStatus: curStatus === "active" ? "Active" : "Inactive",
      };
    });

    let filtered = list;
    if (searchTerm.trim()) {
      const term = searchTerm.toLowerCase();
      filtered = filtered.filter((d: any) => d.name.toLowerCase().includes(term) || d.id.toLowerCase().includes(term));
    }

    return applyColumnFilters(filtered, colState, (row: any, colKey: string) => {
      if (colKey === "id") return row.id;
      if (colKey === "name") return row.name;
      if (colKey === "status") return row.effectiveStatus;
      return String(row[colKey] ?? "");
    });
  }, [dbSubcontractors, searchTerm, colState, contractorLabourActivityMap, contractorMap]);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, colState]);

  const totalPages = Math.max(1, Math.ceil(subconDepts.length / pageSize));
  const paginatedDepts = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return subconDepts.slice(start, start + pageSize);
  }, [subconDepts, currentPage, pageSize]);

  const getSubconOptions = (key: string): string[] => {
    if (key === "status") return ["Active", "Inactive"];
    const vals = new Set<string>();
    subconDepts.forEach((d: any) => {
      const v = key === "id" ? d.id : key === "name" ? d.name : "";
      if (v) vals.add(v);
    });
    return Array.from(vals).sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }));
  };

  const handleExport = () => {
    if (subconDepts.length === 0) return;
    const headers = ["Department ID", "Contractor Name (Dept)", "Status"];
    const data = [headers];
    subconDepts.forEach((dept: any) => {
      const currentStatus = getContractorStatus(dept);
      data.push([dept.id, dept.name, currentStatus]);
    });
    exportStyledTableToExcel(data, "contractor_master_export.xlsx", "Contractors");
  };

  const handleExportPdf = () => {
    if (subconDepts.length === 0) return;
    const headers = ["Department ID", "Contractor Name (Dept)", "Status"];
    const data: any[][] = [];
    subconDepts.forEach((dept: any) => {
      const currentStatus = getContractorStatus(dept);
      data.push([dept.id, dept.name, currentStatus]);
    });
    exportTableToPdf(headers, data, "Contractor Master", "contractor_master_export.pdf");
  };

  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editingDept, setEditingDept] = useState<any>(null);
  const [deptForm, setDeptForm] = useState({ dept_code: "", dept_name: "" });

  const [addModalOpen, setAddModalOpen] = useState(false);
  const [newDeptForm, setNewDeptForm] = useState({ dept_code: "", dept_name: "" });
  const [isAddingDept, setIsAddingDept] = useState(false);

  const handleOpenAddModal = () => {
    let maxCode = 0;
    subconDepts.forEach((d: any) => {
      const num = parseInt(String(d.id), 10);
      if (!isNaN(num) && num > maxCode) maxCode = num;
    });
    const nextCode = maxCode > 0 ? String(maxCode + 1) : "1";
    setNewDeptForm({ dept_code: nextCode, dept_name: "" });
    setAddModalOpen(true);
  };

  const handleSaveNew = async () => {
    if (!newDeptForm.dept_code.trim() || !newDeptForm.dept_name.trim()) {
      toast.error("Contractor ID and Contractor Name are required.");
      return;
    }
    setIsAddingDept(true);
    try {
      await createVendorDepartment({
        dept_code: newDeptForm.dept_code.trim(),
        dept_name: newDeptForm.dept_name.trim()
      });
      toast.success(`Sub-Contractor "${newDeptForm.dept_name}" added successfully!`);
      qc.invalidateQueries({ queryKey: ["vendor_departments_api"] });
      setAddModalOpen(false);
      setNewDeptForm({ dept_code: "", dept_name: "" });
    } catch (e: any) {
      toast.error("Failed to add contractor: " + (e?.message || "Unknown error"));
    } finally {
      setIsAddingDept(false);
    }
  };

  const handleEdit = (dept: any) => {
    setEditingDept(dept);
    setDeptForm({ dept_code: dept.id, dept_name: dept.name });
    setEditModalOpen(true);
  };

  const handleSaveEdit = async () => {
    try {
      const { updateVendorDepartment } = await import('@/lib/attendance-api');
      await updateVendorDepartment(deptForm.dept_code, { dept_code: deptForm.dept_code, dept_name: deptForm.dept_name });
      toast.success("Contractor updated successfully");
      qc.invalidateQueries({ queryKey: ["vendor_departments_api"] });
      setEditModalOpen(false);
    } catch (e: any) {
      toast.error("Failed to update contractor: " + e.message);
    }
  };

  return (
    <div className="space-y-3 animate-in fade-in flex flex-col">
      <div className="flex gap-3 items-center shrink-0">
        <Input
          data-tour="contractor-search"
          placeholder="Search Company, GST, Contact..."
          className="w-64 h-9 text-xs"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
        />
        <Button variant="outline" size="sm" onClick={handleExport} disabled={subconDepts.length === 0} className="gap-1.5 h-9 text-xs">
          <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" /> Export Excel
        </Button>
        <Button variant="outline" size="sm" onClick={handleExportPdf} disabled={subconDepts.length === 0} className="gap-1.5 h-9 text-xs">
          <FileText className="w-3.5 h-3.5 text-rose-600" /> Download PDF
        </Button>
      </div>
      <div data-tour="contractor-table" className="bg-card border border-border rounded-sm overflow-x-auto shadow-sm">
        <table className="w-full text-[13px] text-left border-collapse min-w-[650px]">
          <thead className="bg-muted border-b border-border sticky top-0 z-10">
            <tr className="text-[11px] uppercase tracking-wider text-black dark:text-white font-bold">
              <th className="p-3 w-16 text-center border-r border-border/40 bg-muted text-black dark:text-white font-bold">S.no</th>
              <th className="p-3 border-r border-border/40 bg-muted text-black dark:text-white font-bold">
                <ColumnFilterHeader label="Contractor ID" columnKey="id" options={getSubconOptions("id")} state={colState} onChange={setColState} />
              </th>
              <th className="p-3 border-r border-border/40 bg-muted text-black dark:text-white font-bold">
                <ColumnFilterHeader label="Contractor Name" columnKey="name" options={getSubconOptions("name")} state={colState} onChange={setColState} />
              </th>
              <th className="p-3 border-r border-border/40 bg-muted text-black dark:text-white font-bold">
                <ColumnFilterHeader label="Status" columnKey="status" options={["Active", "Inactive"]} state={colState} onChange={setColState} />
              </th>
              <th className="p-3 text-center bg-muted text-black dark:text-white font-bold">Actions</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr><td colSpan={5} className="p-8 text-center text-muted-foreground">Loading...</td></tr>
            ) : subconDepts.length === 0 ? (
              <tr><td colSpan={5} className="p-8 text-center text-muted-foreground">No agencies found.</td></tr>
            ) : (
              paginatedDepts.map((dept: any, idx: number) => {
                const currentStatus = getContractorStatus(dept);
                const isActive = currentStatus === "active";
                const globalIndex = (currentPage - 1) * pageSize + idx + 1;
                return (
                  <tr key={`${dept.id}___${dept.name}`} className="border-b border-border/60 hover:bg-accent/10 transition-colors">
                    <td className="p-3 text-center text-[11px] font-mono text-muted-foreground border-r border-border/30 bg-muted/5">{globalIndex}</td>
                    <td className="p-3 font-medium border-r border-border/30">{dept.id}</td>
                    <td className="p-3 font-medium border-r border-border/30">{dept.name}</td>
                    <td className="p-3 border-r border-border/30">
                      {isActive ? (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded text-xs font-semibold uppercase bg-emerald-600 text-white shadow-xs">
                          Active
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded text-xs font-semibold uppercase bg-rose-600 text-white shadow-xs">
                          Inactive
                        </span>
                      )}
                    </td>
                    <td className="p-3 text-center">
                      <div className="flex items-center justify-center gap-2">
                        <div
                          className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-muted/40 border border-border/50 shadow-2xs"
                          title={isAdminOrHR ? "Toggle Contractor Active / Inactive status" : "Only Admin or HR users can toggle contractor status"}
                        >
                          <Switch
                            className="scale-90"
                            checked={isActive}
                            disabled={!isAdminOrHR}
                            onCheckedChange={(checked) => {
                              if (!isAdminOrHR) {
                                toast.error("Only Admin or HR users can change contractor status.");
                                return;
                              }
                              const newStatus = checked ? "active" : "inactive";
                              const deptEmps = employees.filter((emp: any) => {
                                let empDeptCode = emp.dept_code || "";
                                let empDeptName = emp.dept_name || "";
                                if (emp.department && typeof emp.department === "object") {
                                  empDeptCode = emp.department.dept_code || emp.department.id || "";
                                  empDeptName = emp.department.dept_name || "";
                                }
                                return String(empDeptCode) === String(dept.id) || String(empDeptName) === String(dept.name);
                              });

                              setContractorMasterStatus(dept.id, newStatus, deptEmps);
                              deptEmps.forEach((emp: any) => {
                                const code = String(emp.emp_code || emp.id || emp.employee_id || "");
                                if (code) {
                                  updateInactivityRecord(code, !checked, checked ? 0 : 10);
                                }
                              });

                              if (newStatus === "inactive") {
                                toast.warning(`Contractor "${dept.name}" and all ${deptEmps.length} employee(s) set to Inactive`);
                              } else {
                                toast.success(`Contractor "${dept.name}" set to Active`);
                              }
                            }}
                          />
                          <span className={`text-[11px] font-semibold min-w-[48px] text-left ${isActive ? "text-green-600 dark:text-green-400" : "text-red-500 dark:text-red-400"}`}>
                            {isActive ? "Active" : "Inactive"}
                          </span>
                        </div>
                        <div className="flex items-center justify-center ml-2">
                          <Button variant="ghost" size="icon" className="h-7 w-7 text-blue-600" onClick={() => handleEdit(dept)} title="Edit">
                            <span className="sr-only">Edit</span>
                            <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="lucide lucide-pencil"><path d="M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z" /><path d="m15 5 4 4" /></svg>
                          </Button>
                        </div>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination Controls */}
      {subconDepts.length > 0 && (
        <div style={{ display: "none" }} className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2 text-xs text-muted-foreground shrink-0">
          <div className="flex items-center gap-2">
            <span>Rows per page:</span>
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setCurrentPage(1);
              }}
              className="bg-background border border-border rounded px-2 py-1 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
            >
              <option value={20}>20</option>
              <option value={50}>50</option>
              <option value={100}>100</option>
              <option value={99999}>All</option>
            </select>
            <span className="ml-2">
              Showing {subconDepts.length === 0 ? 0 : (currentPage - 1) * pageSize + 1} to{" "}
              {Math.min(currentPage * pageSize, subconDepts.length)} of {subconDepts.length}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              disabled={currentPage <= 1}
              className="h-7 px-2.5 text-xs"
            >
              <ChevronLeft className="w-3.5 h-3.5 mr-0.5" /> Previous
            </Button>
            <span className="px-2 font-medium text-foreground">
              Page {currentPage} of {totalPages}
            </span>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              disabled={currentPage >= totalPages}
              className="h-7 px-2.5 text-xs"
            >
              Next <ChevronRight className="w-3.5 h-3.5 ml-0.5" />
            </Button>
          </div>
        </div>
      )}

      {/* Add New Contractor Dialog */}
      <Dialog open={addModalOpen} onOpenChange={setAddModalOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Add New Contractor</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-4 text-sm">
            <div>
              <label className="font-semibold block mb-1">Contractor ID (Dept Code) *</label>
              <Input
                value={newDeptForm.dept_code}
                onChange={(e) => setNewDeptForm({ ...newDeptForm, dept_code: e.target.value })}
                placeholder="e.g. 55"
              />
            </div>
            <div>
              <label className="font-semibold block mb-1">Contractor / Agency Name *</label>
              <Input
                value={newDeptForm.dept_name}
                onChange={(e) => setNewDeptForm({ ...newDeptForm, dept_name: e.target.value })}
                placeholder="e.g. Acme Infra Services"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setAddModalOpen(false)}>Cancel</Button>
            <Button onClick={handleSaveNew} disabled={isAddingDept}>
              {isAddingDept ? "Adding..." : "Add Contractor"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Edit Contractor Dialog */}
      <Dialog open={editModalOpen} onOpenChange={setEditModalOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Edit Contractor</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-4 text-sm">
            <div>
              <label className="font-semibold block mb-1">Contractor ID</label>
              <Input value={deptForm.dept_code} disabled />
            </div>
            <div>
              <label className="font-semibold block mb-1">Contractor Name</label>
              <Input
                value={deptForm.dept_name}
                onChange={(e) => setDeptForm({ ...deptForm, dept_name: e.target.value })}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setEditModalOpen(false)}>Cancel</Button>
            <Button onClick={handleSaveEdit}>Save Changes</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function WorkersTab() {
  const qc = useQueryClient();
  const role = useRole();
  const isAdminOrHR = role === "Admin" || role === "HR Admin";
  useHRStatuses();

  const [selectedSubcon, setSelectedSubcon] = useState("all");
  const [searchTerm, setSearchTerm] = useState("");
  const [pageSize, setPageSize] = useState(1000000);
  const [currentPage, setCurrentPage] = useState(1);

  useEffect(() => {
    setCurrentPage(1);
  }, [selectedSubcon, searchTerm]);

  const { data: deptsRaw } = useQuery({
    queryKey: ["vendor_departments_api"],
    queryFn: async () => fetchVendorDepartments().then(res => {
      const arr = res?.data || res;
      return Array.isArray(arr) ? arr : [];
    })
  });
  const departmentsData = Array.isArray(deptsRaw) ? deptsRaw : (deptsRaw as any)?.data || [];

  const { data: employeesRaw, isLoading } = useQuery({
    queryKey: ["vendor_employees_api"],
    queryFn: async () => fetchVendorEmployees().then(res => {
      const arr = res?.data || res;
      return Array.isArray(arr) ? arr : [];
    })
  });
  const employees = Array.isArray(employeesRaw) ? employeesRaw : (employeesRaw as any)?.data || [];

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
    }
  });

  // Fetch DB tables: subcontractor_labour, vme_staff, and blue_collar_employees
  const { data: dbSubcontractorLabour = [] } = useQuery({
    queryKey: ["subcontractor_labour_workers_tab"],
    queryFn: async () => {
      const { data } = await (supabase as any).from("subcontractor_labour").select("*");
      return data || [];
    }
  });

  const { data: dbVmeStaff = [] } = useQuery({
    queryKey: ["vme_staff_workers_tab"],
    queryFn: async () => {
      const { data } = await (supabase as any).from("vme_staff").select("*");
      return data || [];
    }
  });

  const { data: dbBlueCollar = [] } = useQuery({
    queryKey: ["blue_collar_workers_tab"],
    queryFn: async () => {
      const { data } = await (supabase as any).from("blue_collar_employees").select("*");
      return data || [];
    }
  });

  const { data: dbEmployeesMap, isLoading: isDbLoading } = useDatabaseEmployees();

  const { data: dbSubcontractors = [] } = useQuery({
    queryKey: ["subcontractor_master_agencies_tab"],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("subcontractor_master")
        .select("*");
      if (error) throw error;
      const filtered = (data || []).filter((item: any) => {
        const code = String(item.code || item.id || "").trim().toUpperCase();
        return !code.startsWith("SC-") && !code.startsWith("SC00");
      });
      return filtered.sort((a: any, b: any) => {
        const numA = parseInt(String(a.code || "0"), 10);
        const numB = parseInt(String(b.code || "0"), 10);
        if (!isNaN(numA) && !isNaN(numB) && numA > 0 && numB > 0) {
          return numA - numB;
        }
        return String(a.code || "").localeCompare(String(b.code || ""), undefined, { numeric: true });
      });
    }
  });

  const processedData = useMemo(() => {
    const deptsMap = new Map<string, { id: string, name: string, key: string }>();
    const seenCodes = new Set<string>();
    const workers: any[] = [];

    const addWorker = (w: {
      emp_code: string;
      name: string;
      contractor: string;
      department?: string;
      designation?: string;
      status?: string;
      source: string;
    }) => {
      const code = String(w.emp_code || "").trim();
      if (!code || seenCodes.has(code.toUpperCase())) return;

      const contractorName = (w.contractor || "—").trim();
      if (!isSubContractorName(contractorName)) return;

      seenCodes.add(code.toUpperCase());
      const key = contractorName.toLowerCase();

      if (contractorName && contractorName !== "—" && !deptsMap.has(key)) {
        deptsMap.set(key, { id: key, name: contractorName, key });
      }

      workers.push({
        emp_code: code,
        employee_id: code,
        first_name: w.name,
        full_name: w.name,
        computed_dept_name: contractorName,
        department: w.department || "—",
        designation: w.designation || "—",
        status: w.status || "Active",
        dept_key: key,
        source: w.source
      });
    };

    // 1. Add from subcontractor_labour table (Database)
    dbSubcontractorLabour.forEach((s: any) => {
      const subName = (s.subcontractor_name || s.contractor || "Subcontractor").trim();
      if (isSubContractorName(subName)) {
        addWorker({
          emp_code: s.employee_code || s.emp_id,
          name: s.employee_name || s.name || s.full_name || s.employee_code,
          contractor: subName,
          department: s.department,
          designation: s.designation,
          status: s.status,
          source: "subcontractor_labour"
        });
      }
    });

    // 2. Add from vendor employees & dbEmployeesMap
    employees.forEach((emp: any) => {
      const empCode = String(emp.emp_code || emp.id || emp.employee_id || "").trim();
      const unpaddedCode = !isNaN(Number(empCode)) ? String(parseInt(empCode, 10)) : empCode;
      const paddedCode = !isNaN(Number(empCode)) ? String(parseInt(empCode, 10)).padStart(5, "0") : empCode;
      const mappedEmp = getDatabaseEmployee(dbEmployeesMap, empCode);

      if (!isSubContractorPerson(empCode, emp, mappedEmp)) return;

      const dbDeptName = dbEmpDepts?.get(empCode) || dbEmpDepts?.get(unpaddedCode) || dbEmpDepts?.get(paddedCode);

      let vendorDeptName = "";
      if (emp.department && typeof emp.department === "object") {
        vendorDeptName = String(emp.department.dept_name || emp.department.name || "");
      } else if (emp.dept_name) {
        vendorDeptName = String(emp.dept_name);
      }

      const computedDeptName = (mappedEmp?.contractor && mappedEmp.contractor !== "—" ? mappedEmp.contractor : "") ||
        (mappedEmp?.subcontractor && mappedEmp.subcontractor !== "—" ? mappedEmp.subcontractor : "") ||
        vendorDeptName || dbDeptName || "—";
      if (!isSubContractorName(computedDeptName)) return;

      addWorker({
        emp_code: empCode,
        name: `${emp.first_name || ""} ${emp.last_name || ""}`.trim() || emp.name || empCode,
        contractor: computedDeptName,
        department: typeof emp.department === "object" ? emp.department?.dept_name : (mappedEmp?.department && mappedEmp.department !== "—" ? mappedEmp.department : emp.department || emp.dept_name),
        designation: (mappedEmp?.designation && mappedEmp.designation !== "—" ? mappedEmp.designation : undefined) || emp.designation || (typeof emp.position === "object" ? emp.position?.position_name || emp.position?.name : emp.position),
        status: "Active",
        source: "vendor_api"
      });
    });

    // 3. Add any remaining subcontractor workers from dbEmployeesMap
    if (dbEmployeesMap) {
      dbEmployeesMap.forEach((emp) => {
        const empCode = String(emp.emp_id || "").trim();
        if (!empCode || seenCodes.has(empCode.toUpperCase())) return;
        if (!isSubContractorPerson(empCode, null, emp)) return;

        const cName = (emp.contractor && emp.contractor !== "—" ? emp.contractor : "") || (emp.subcontractor && emp.subcontractor !== "—" ? emp.subcontractor : "");
        if (cName && isSubContractorName(cName)) {
          addWorker({
            emp_code: empCode,
            name: emp.name || empCode,
            contractor: cName,
            department: emp.department || "—",
            designation: emp.designation || "—",
            status: "Active",
            source: "db_employees_map"
          });
        }
      });
    }

    return {
      subconDepts: Array.from(deptsMap.values()).sort((a, b) => a.name.localeCompare(b.name)),
      workers
    };
  }, [employees, departmentsData, dbEmpDepts, dbSubcontractorLabour, dbEmployeesMap]);

  const contractorDropdownOptions = useMemo(() => {
    const optionsMap = new Map<string, { id: string; name: string; key: string }>();

    // 1. From dbSubcontractors
    dbSubcontractors.forEach((item: any) => {
      const name = String(item.company_name || item.contractor_name || item.name || "").trim();
      const code = String(item.code || item.id || "").trim();
      const low = name.toLowerCase();
      if (low && low !== "—" && low !== "department" && isSubContractorName(name)) {
        optionsMap.set(low, { id: code || low, name, key: low });
      }
    });

    // 2. From actual workforce contractor departments
    processedData.subconDepts.forEach((dept) => {
      const low = dept.name.toLowerCase().trim();
      if (low && low !== "—" && !optionsMap.has(low) && isSubContractorName(dept.name)) {
        optionsMap.set(low, { id: dept.id || low, name: dept.name, key: low });
      }
    });

    return Array.from(optionsMap.values()).sort((a, b) =>
      a.name.localeCompare(b.name, undefined, { sensitivity: "base" })
    );
  }, [dbSubcontractors, processedData.subconDepts]);

  const { data: inactivityMap } = useQuery({
    queryKey: ["workforce_inactivity_subcontractors", dbEmployeesMap ? dbEmployeesMap.size : 0],
    queryFn: async () => computeWorkforceInactivityMap(dbEmployeesMap, 10),
    staleTime: 5 * 60 * 1000,
    enabled: !!dbEmployeesMap && dbEmployeesMap.size > 0,
  });

  const [colState, setColState] = useState<ColumnFilterState>(emptyColumnFilterState);

  const enrichedWorkers = useMemo(() => {
    return (processedData.workers || []).map((w: any) => {
      const empCode = String(w.emp_code || w.id || w.employee_id || "");
      const unpaddedCode = !isNaN(Number(empCode)) ? String(parseInt(empCode, 10)) : empCode;
      const paddedCode = !isNaN(Number(empCode)) ? String(parseInt(empCode, 10)).padStart(5, "0") : empCode;
      const deptCode = String(w.computed_dept_code || w.dept_code || "");
      const canonicalCode = getCanonicalEmpCode(empCode, dbEmployeesMap);
      const effStatus = getEmployeeEffectiveStatus(empCode, deptCode);
      const inact = inactivityMap?.get(canonicalCode) || inactivityMap?.get(empCode) || inactivityMap?.get(unpaddedCode) || inactivityMap?.get(paddedCode);

      const statusMap = getEmployeeStatusMap();
      const rawStatus = statusMap[canonicalCode] || statusMap[empCode] || statusMap[unpaddedCode] || statusMap[paddedCode] || (w.employee_id ? statusMap[String(w.employee_id)] : undefined);
      const isManuallyInactive = rawStatus === "inactive" || effStatus === "inactive";
      const isManuallyActive = rawStatus === "active";
      const isInactive = isManuallyInactive || (!isManuallyActive && (inact ? Boolean(inact.isInactive) : true));
      const effLabel = isInactive ? "Inactive" : "Active";

      return {
        ...w,
        worker_id: String(w.employee_id || w.emp_code || ""),
        worker_name: String(w.first_name || w.full_name || "—"),
        contractor_name: String(w.computed_dept_name || "—"),
        dept_name: String(w.department || "—"),
        designation_name: String(w.designation || "—"),
        status_label: effLabel,
        isActive: !isInactive,
        canonicalCode,
        empCode
      };
    });
  }, [processedData.workers, dbEmployeesMap, inactivityMap]);

  const filteredWorkers = useMemo(() => {
    let result = [...enrichedWorkers];
    if (selectedSubcon !== "all") {
      const target = selectedSubcon.toLowerCase().trim();
      result = result.filter(w => {
        const cName = String(w.contractor_name || "").toLowerCase().trim();
        const dKey = String(w.dept_key || "").toLowerCase().trim();
        return cName === target || dKey === target;
      });
    }
    if (searchTerm.trim()) {
      const term = searchTerm.toLowerCase();
      result = result.filter(w =>
        w.worker_name.toLowerCase().includes(term) ||
        w.worker_id.toLowerCase().includes(term) ||
        w.contractor_name.toLowerCase().includes(term) ||
        w.dept_name.toLowerCase().includes(term) ||
        w.designation_name.toLowerCase().includes(term)
      );
    }
    // Sort complete workforce list by Contractor name in ascending alphabetical order (A–Z)
    result.sort((a, b) => {
      const cA = String(a.contractor_name || "").trim();
      const cB = String(b.contractor_name || "").trim();
      const cmp = cA.localeCompare(cB, undefined, { sensitivity: "base" });
      if (cmp !== 0) return cmp;
      return String(a.worker_name || "").localeCompare(String(b.worker_name || ""));
    });
    return applyColumnFilters(result, colState);
  }, [enrichedWorkers, selectedSubcon, searchTerm, colState]);

  const totalPages = Math.max(1, Math.ceil(filteredWorkers.length / pageSize));
  const paginatedWorkers = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredWorkers.slice(start, start + pageSize);
  }, [filteredWorkers, currentPage, pageSize]);

  const handleExport = () => {
    if (filteredWorkers.length === 0) return;
    const headers = ["Worker ID", "Name", "Contractor", "Departments", "Designation", "Status"];
    const data = [headers];
    filteredWorkers.forEach((w: any) => {
      data.push([
        w.worker_id,
        w.worker_name,
        w.contractor_name,
        w.dept_name,
        w.designation_name,
        w.status_label
      ]);
    });
    exportStyledTableToExcel(data, "workforce_export.xlsx", "Workforce");
  };

  const handleExportPdf = () => {
    if (filteredWorkers.length === 0) return;
    const headers = ["Worker ID", "Name", "Contractor", "Departments", "Designation", "Status"];
    const data: any[][] = [];
    filteredWorkers.forEach((w: any) => {
      data.push([
        w.worker_id,
        w.worker_name,
        w.contractor_name,
        w.dept_name,
        w.designation_name,
        w.status_label
      ]);
    });
    exportTableToPdf(headers, data, "Workforce", "workforce_export.pdf");
  };

  return (
    <div className="space-y-4 animate-in fade-in h-full flex flex-col min-h-0">
      <div className="flex gap-3 items-center shrink-0">
        <Input
          placeholder="Search Worker Name, ID, Dept, Contractor..."
          className="w-72"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
        />
        <Button variant="outline" size="sm" onClick={handleExport} disabled={filteredWorkers.length === 0} className="gap-1.5 h-9 text-xs">
          <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" /> Export Excel
        </Button>
        <Button variant="outline" size="sm" onClick={handleExportPdf} disabled={filteredWorkers.length === 0} className="gap-1.5 h-9 text-xs">
          <FileText className="w-3.5 h-3.5 text-rose-600" /> Download PDF
        </Button>
      </div>
      <div className="flex-1 min-h-0 bg-card border border-border rounded-sm overflow-x-auto overflow-y-auto shadow-sm">
        <table className="w-full text-[13px] text-left border-collapse min-w-[750px]">
          <thead className="bg-muted border-b border-border sticky top-0 z-10">
            <tr className="text-[11px] uppercase tracking-wider text-black dark:text-white font-bold">
              <th className="p-3 w-16 text-center border-r border-border/40 bg-muted text-black dark:text-white font-bold">S.no</th>
              <th className="p-3 bg-muted border-r border-border/40 text-black dark:text-white font-bold"><ColumnFilterHeader columnKey="worker_id" label="Worker ID" state={colState} onStateChange={setColState} data={enrichedWorkers} /></th>
              <th className="p-3 bg-muted border-r border-border/40 text-black dark:text-white font-bold"><ColumnFilterHeader columnKey="worker_name" label="Name" state={colState} onStateChange={setColState} data={enrichedWorkers} /></th>
              <th className="p-3 bg-muted border-r border-border/40 text-black dark:text-white font-bold"><ColumnFilterHeader columnKey="contractor_name" label="Contractor" state={colState} onStateChange={setColState} data={enrichedWorkers} /></th>
              <th className="p-3 bg-muted border-r border-border/40 text-black dark:text-white font-bold"><ColumnFilterHeader columnKey="dept_name" label="Departments" state={colState} onStateChange={setColState} data={enrichedWorkers} /></th>
              <th className="p-3 bg-muted border-r border-border/40 text-black dark:text-white font-bold"><ColumnFilterHeader columnKey="designation_name" label="Designation" state={colState} onStateChange={setColState} data={enrichedWorkers} /></th>
              <th className="p-3 bg-muted border-r border-border/40 text-black dark:text-white font-bold"><ColumnFilterHeader columnKey="status_label" label="Status" state={colState} onStateChange={setColState} data={enrichedWorkers} /></th>
              <th className="p-3 bg-muted text-center text-black dark:text-white font-bold">Actions</th>
            </tr>
          </thead>
          <tbody>
            {isDbLoading ? <tr><td colSpan={8} className="p-8 text-center text-muted-foreground">Loading workforce...</td></tr> :
              filteredWorkers.length === 0 ? <tr><td colSpan={8} className="p-8 text-center text-muted-foreground">No workers found.</td></tr> :
                paginatedWorkers.map((w: any, idx: number) => {
                  const isActive = w.isActive;
                  const isInactive = !isActive;
                  const globalIndex = (currentPage - 1) * pageSize + idx + 1;
                  return (
                    <tr
                      key={`${w.emp_code}_${(currentPage - 1) * pageSize + idx}`}
                      className={cn(
                        "border-b border-border/60 transition-colors",
                        isInactive && "opacity-55 bg-muted/30 grayscale-[35%]"
                      )}
                    >
                      <td className="p-3 text-center text-[11px] font-mono text-muted-foreground border-r border-border/30 bg-muted/5">{globalIndex}</td>
                      <td className="p-3 mono text-xs font-semibold text-primary">{w.worker_id}</td>
                      <td className="p-3 font-medium">{w.worker_name}</td>
                      <td className="p-3 font-medium text-foreground">{w.contractor_name}</td>
                      <td className="p-3 text-muted-foreground">{w.dept_name}</td>
                      <td className="p-3 text-muted-foreground">{w.designation_name}</td>
                      <td className="p-3">
                        <span className={`inline-flex items-center px-2.5 py-0.5 rounded text-xs font-semibold ${isActive ? "bg-emerald-600 text-white" : "bg-rose-600 text-white"} shadow-xs`}>
                          {w.status_label}
                        </span>
                      </td>
                      <td className="p-3 text-center">
                        <div className="flex items-center justify-center gap-2">
                          <div
                            className="flex items-center gap-1.5 px-2 py-1 rounded bg-muted/40 border border-border/50 shadow-2xs"
                            title={isAdminOrHR ? "Toggle Active / Inactive status" : "Only Admin or HR users can toggle status"}
                          >
                            <Switch
                              className="scale-90"
                              checked={isActive}
                              disabled={!isAdminOrHR}
                              onCheckedChange={(checked) => {
                                if (!isAdminOrHR) {
                                  toast.error("Only Admin or HR users can change worker status.");
                                  return;
                                }
                                const newStatus = checked ? "active" : "inactive";
                                const targetCode = w.canonicalCode || w.empCode;

                                // 1. Instant local state updates
                                setEmployeeStatus(targetCode, newStatus);
                                if (w.empCode && w.empCode !== targetCode) {
                                  setEmployeeStatus(w.empCode, newStatus);
                                }
                                if (w.employee_id && String(w.employee_id) !== w.empCode) {
                                  setEmployeeStatus(String(w.employee_id), newStatus);
                                }

                                updateInactivityRecord(targetCode, !checked, checked ? 0 : 10);
                                if (w.empCode && w.empCode !== targetCode) {
                                  updateInactivityRecord(w.empCode, !checked, checked ? 0 : 10);
                                }

                                // 2. Background sync & notifications
                                if (newStatus === "active") {
                                  void registerAndApproveReactivation({
                                    empCode: targetCode,
                                    empName: w.first_name || w.full_name || w.empCode,
                                    category: "Subcontractor",
                                    contractorName: w.computed_dept_name || w.department,
                                  });
                                  toast.success(`Worker "${w.first_name || w.empCode}" set to Active and HR access restored.`);
                                } else {
                                  void deactivateWorkerDirectly(targetCode);
                                  if (w.empCode && w.empCode !== targetCode) {
                                    void deactivateWorkerDirectly(w.empCode);
                                  }
                                  if (w.employee_id && String(w.employee_id) !== w.empCode) {
                                    void deactivateWorkerDirectly(String(w.employee_id));
                                  }
                                  toast.warning(`Worker "${w.first_name || w.empCode}" set to Inactive and HR access restricted.`);
                                }
                              }}
                            />
                            <span className={`text-[11px] font-semibold min-w-[44px] text-left ${isActive ? "text-green-600 dark:text-green-400" : "text-red-500 dark:text-red-400"}`}>
                              {isActive ? "Active" : "Inactive"}
                            </span>
                          </div>
                        </div>
                      </td>
                    </tr>
                  );
                })
            }
          </tbody>
        </table>
      </div>

      {/* Pagination Controls */}
      {filteredWorkers.length > 0 && (
        <div style={{ display: "none" }} className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2 text-xs text-muted-foreground shrink-0">
          <div className="flex items-center gap-2">
            <span>Rows per page:</span>
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setCurrentPage(1);
              }}
              className="bg-background border border-border rounded px-2 py-1 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
            >
              <option value={20}>20</option>
              <option value={50}>50</option>
              <option value={100}>100</option>
              <option value={99999}>All</option>
            </select>
            <span className="ml-2">
              Showing {filteredWorkers.length === 0 ? 0 : (currentPage - 1) * pageSize + 1} to{" "}
              {Math.min(currentPage * pageSize, filteredWorkers.length)} of {filteredWorkers.length}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              disabled={currentPage <= 1}
              className="h-7 px-2.5 text-xs"
            >
              <ChevronLeft className="w-3.5 h-3.5 mr-0.5" /> Previous
            </Button>
            <span className="px-2 font-medium text-foreground">
              Page {currentPage} of {totalPages}
            </span>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              disabled={currentPage >= totalPages}
              className="h-7 px-2.5 text-xs"
            >
              Next <ChevronRight className="w-3.5 h-3.5 ml-0.5" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

interface SubconAppliedFilterState {
  dateRange: DateRange | undefined;
  startTime: string;
  endTime: string;
  filterType: "area" | "department";
  selectedArea: string;
  selectedDept: string;
  startDateTime: string;
  endDateTime: string;
  queryStartDateTime: string;
  queryEndDateTime: string;
  safeStartDate: string;
  safeEndDate: string;
}

/**
 * Helper to check if a contractor / department name belongs to the excluded non-subcontractor categories:
 * Staff, Rathinam, VME Group, Muthu Security Service
 */
export function isSubContractorName(name: string): boolean {
  if (!name || name === "—" || name.toLowerCase().trim() === "department") return false;
  const nLow = name.toLowerCase().trim();
  if (
    nLow === "staff" ||
    nLow.includes("staff") ||
    nLow.includes("rathinam")
  ) {
    return false;
  }
  return true;
}

/**
 * Helper to check if an employee belongs to the sub-contractor category
 * EXCLUDING: Staff and Rathinam Blue Collar
 */
export function isSubContractorPerson(empCode: string, emp?: any, dbEmp?: any, tx?: any): boolean {
  const code = String(empCode || "").trim().toUpperCase();

  // 1. Staff check by code format (00xxx with length >= 4)
  if (code.startsWith("00") && code.length >= 4) return false;

  // 2. Database employee record checks
  if (dbEmp) {
    const dbContractor = String(dbEmp.contractor || "").toLowerCase().trim();
    const sourceTable = String(dbEmp.sourceTable || "");

    if (sourceTable === "vme_staff" || sourceTable === "vme_management" || dbContractor === "staff" || dbContractor.includes("staff")) return false;
    if (sourceTable === "blue_collar_employees" || dbContractor === "rathinam" || dbContractor.includes("rathinam")) return false;
  }

  // 3. Vendor API employee checks
  if (emp) {
    const category = String(emp.category || "").toLowerCase().trim();
    const deptCode = String(emp.dept_code || (typeof emp.department === "object" ? emp.department?.dept_code || emp.department?.id : "") || "").trim();
    let vendorDeptName = "";
    if (emp.department && typeof emp.department === "object") {
      vendorDeptName = String(emp.department.dept_name || emp.department.name || "").toLowerCase().trim();
    } else if (emp.department) {
      vendorDeptName = String(emp.department).toLowerCase().trim();
    } else if (emp.dept_name) {
      vendorDeptName = String(emp.dept_name).toLowerCase().trim();
    }

    if (category === "staff" || vendorDeptName.includes("staff")) return false;
    if (category === "rathinam" || deptCode === "3" || vendorDeptName.includes("rathinam")) return false;
  }

  return true;
}

function AttendanceTab() {
  const queryClient = useQueryClient();
  const { data: dbEmployeesMap, isLoading: isLoadingDbEmp } = useDatabaseEmployees();
  const { searchStr } = useRouterState({
    select: (s) => ({ searchStr: s.location.searchStr || "" }),
  });
  const subFromQuery = useMemo(() => {
    const sp = new URLSearchParams(searchStr);
    return sp.get("sub");
  }, [searchStr]);

  // Date Range state: default Yesterday to Today
  const [dateRange, setDateRange] = useState<DateRange | undefined>({
    from: subDays(new Date(), 1),
    to: new Date(),
  });

  const [startTime, setStartTime] = useState<string>("00:00");
  const [endTime, setEndTime] = useState<string>("23:59");
  const [filterType, setFilterType] = useState<"area" | "department">("department");
  const [selectedArea, setSelectedArea] = useState<string>("all");
  const [selectedDept, setSelectedDept] = useState<string>("all");

  const [appliedFilters, setAppliedFilters] = useState<SubconAppliedFilterState | null>(null);
  const [hasGenerated, setHasGenerated] = useState<boolean>(false);

  const [activeTab, setActiveTab] = useState<"daily_summary" | "all_transactions" | "twelve_plus_hours" | "calendar">(
    subFromQuery === "all_transactions" || subFromQuery === "twelve_plus_hours" || subFromQuery === "calendar"
      ? (subFromQuery as any)
      : "daily_summary"
  );

  useEffect(() => {
    if (subFromQuery && (subFromQuery === "daily_summary" || subFromQuery === "all_transactions" || subFromQuery === "twelve_plus_hours" || subFromQuery === "calendar")) {
      setActiveTab(subFromQuery as any);
    }
  }, [subFromQuery]);

  const handleTabChange = (tab: "daily_summary" | "all_transactions" | "twelve_plus_hours" | "calendar") => {
    setActiveTab(tab);
    setCurrentPage(1);
    if (typeof window !== "undefined") {
      const sp = new URLSearchParams(window.location.search);
      sp.set("sub", tab);
      window.history.replaceState(null, "", `${window.location.pathname}?${sp.toString()}`);
    }
  };
  const [searchTerm, setSearchTerm] = useState<string>("");
  const [searchTermSecondary, setSearchTermSecondary] = useState<string>("");
  const [colState, setColState] = useState<ColumnFilterState>(emptyColumnFilterState);
  const [sortKey, setSortKey] = useState<string>("department");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("asc");
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [rowsPerPage, setRowsPerPage] = useState<number>(1000000);

  const handleSort = (key: string) => {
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
  };

  const renderSortIcon = (key: string) => {
    if (sortKey !== key) {
      return <ArrowUpDown className="w-3 h-3 opacity-30 group-hover:opacity-70 transition-opacity shrink-0" />;
    }
    return sortOrder === "asc" ? (
      <ArrowUp className="w-3 h-3 text-primary shrink-0" />
    ) : (
      <ArrowDown className="w-3 h-3 text-primary shrink-0" />
    );
  };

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

    setAppliedFilters({
      dateRange,
      startTime,
      endTime,
      filterType,
      selectedArea,
      selectedDept,
      startDateTime: startDT,
      endDateTime: endDT,
      queryStartDateTime: qStartDT,
      queryEndDateTime: qEndDT,
      safeStartDate: safeStart,
      safeEndDate: safeEnd,
    });
    setHasGenerated(true);
    setCurrentPage(1);
  };

  const handleResetDefaults = () => {
    setDateRange({
      from: subDays(new Date(), 1),
      to: new Date(),
    });
    setStartTime("00:00");
    setEndTime("23:59");
    setFilterType("department");
    setSelectedArea("all");
    setSelectedDept("all");
    setHasGenerated(false);
    setAppliedFilters(null);
    setSearchTerm("");
    setSearchTermSecondary("");
    setColState(emptyColumnFilterState);
  };

  const { data: transactionsResp, isLoading: isLoadingTx, error: txError } = useQuery({
    queryKey: ["vendor_transactions_api", appliedFilters?.queryStartDateTime, appliedFilters?.queryEndDateTime],
    enabled: hasGenerated && !!appliedFilters,
    queryFn: async () => {
      if (!appliedFilters) return { data: [], count: 0, msg: "", code: 0, next: null, previous: null };
      return fetchVendorTransactions({
        startTime: appliedFilters.queryStartDateTime || appliedFilters.startDateTime,
        endTime: appliedFilters.queryEndDateTime,
        pageSize: 10000
      });
    },
  });

  const { data: employeesResp, isLoading: isLoadingEmp, error: empError } = useQuery({
    queryKey: ["vendor_employees_api"],
    queryFn: async () => fetchVendorEmployees().then((res) => res.data || []),
  });

  const { data: areasResp } = useQuery({
    queryKey: ["vendor_areas_api"],
    queryFn: async () => fetchVendorAreas(),
  });

  const { data: deptsResp } = useQuery({
    queryKey: ["vendor_departments_api"],
    queryFn: async () => fetchVendorDepartments(),
  });

  const { data: allCompOffRequests = [] } = useQuery({
    queryKey: ["hr_comp_off_requests_all_subcon"],
    queryFn: async () => {
      const { data } = await (supabase as any)
        .from("hr_leave_requests")
        .select("employee_id, days, reason, start_date, end_date, hr_leave_types!inner(code)")
        .eq("hr_leave_types.code", "CO")
        .neq("status", "rejected");
      return data || [];
    }
  });

  const isLoading = isLoadingTx || isLoadingEmp || isLoadingDbEmp;
  const error = txError || empError;

  const empMap = useMemo(() => {
    const map = new Map<string, any>();
    if (employeesResp) {
      const empArray = Array.isArray(employeesResp) ? employeesResp : (employeesResp as any).data || [];
      empArray.forEach((emp: any) => {
        if (emp.emp_code) {
          map.set(String(emp.emp_code).toUpperCase(), emp);
        }
      });
    }
    return map;
  }, [employeesResp]);

  const availableAreas = useMemo(() => {
    const areas = new Set<string>();
    if (areasResp?.data) {
      areasResp.data.forEach((a: any) => {
        if (a.area_name) areas.add(a.area_name);
        else if (a.name) areas.add(a.name);
      });
    }
    return Array.from(areas).sort();
  }, [areasResp]);

  const availableDepartments = useMemo(() => {
    const depts = new Set<string>();
    if (deptsResp?.data) {
      deptsResp.data.forEach((d: any) => {
        const name = (d.dept_name || d.name || "").trim();
        if (name && isSubContractorName(name)) depts.add(name);
      });
    }
    if (dbEmployeesMap) {
      dbEmployeesMap.forEach((emp) => {
        if (emp.contractor && isSubContractorName(emp.contractor)) depts.add(emp.contractor);
      });
    }
    return Array.from(depts).filter(Boolean).sort();
  }, [deptsResp, dbEmployeesMap]);

  // Error Punches Count (Sub-contractors only)
  const errorPunchesCount = useMemo(() => {
    if (!transactionsResp?.data || !appliedFilters) return 0;
    const grouped = new Map<string, any[]>();
    transactionsResp.data.forEach((tx: any) => {
      const empCode = String(tx.emp_code || "");
      if (!empCode || !tx.punch_time) return;
      const emp = empMap.get(empCode.toUpperCase()) || {};
      const dbEmp = getDatabaseEmployee(dbEmployeesMap, empCode);
      if (!isSubContractorPerson(empCode, emp, dbEmp, tx)) return;

      const dStr = format(new Date(tx.punch_time), "yyyy-MM-dd");
      const key = `${empCode}|${dStr}`;
      if (!grouped.has(key)) grouped.set(key, []);
      grouped.get(key)!.push(tx);
    });

    let count = 0;
    grouped.forEach((punches) => {
      let ins = 0;
      let outs = 0;
      punches.forEach((p: any) => {
        if (String(p.punch_state) === "0") ins++;
        else if (String(p.punch_state) === "1") outs++;
      });
      if (ins !== outs || ins === 0 || outs === 0) count++;
    });
    return count;
  }, [transactionsResp, appliedFilters, empMap, dbEmployeesMap]);

  // Filtered raw transactions (Only Sub-contractors: excludes Staff, Rathinam, VME Group, Muthu Security Service)
  const filteredRawTransactions = useMemo(() => {
    if (!transactionsResp?.data || !appliedFilters) return [];

    return transactionsResp.data.filter((tx: any) => {
      if (!tx.punch_time) return false;
      const punchTimeStr = tx.punch_time;
      const qStart = appliedFilters.queryStartDateTime || appliedFilters.startDateTime;
      if (punchTimeStr < qStart || punchTimeStr > appliedFilters.queryEndDateTime) return false;

      const empCode = String(tx.emp_code || "").toUpperCase();
      const emp = empMap.get(empCode) || {};
      const dbEmp = getDatabaseEmployee(dbEmployeesMap, empCode);

      // Exclude staff, rathinam, VME Group, and Muthu Security Service
      if (!isSubContractorPerson(empCode, emp, dbEmp, tx)) {
        return false;
      }

      if (appliedFilters.filterType === "area" && appliedFilters.selectedArea !== "all") {
        const area = String(tx.area_alias || tx.area_name || tx.terminal_alias || emp.area_name || "").toLowerCase();
        const selArea = String(appliedFilters.selectedArea).toLowerCase();
        let matchesArea = area.includes(selArea);
        if (!matchesArea && selArea.includes("factory")) {
          matchesArea = area.includes("security");
        }
        if (!matchesArea) return false;
      }

      if (appliedFilters.filterType === "department" && appliedFilters.selectedDept !== "all") {
        const targetLow = appliedFilters.selectedDept.toLowerCase();
        let vendorDeptName = "";
        if (emp.department && typeof emp.department === "object") {
          vendorDeptName = emp.department.dept_name || emp.department.name || "";
        } else if (emp.dept_name) {
          vendorDeptName = emp.dept_name;
        }
        const dbDept = dbEmp?.department || "";
        const dbContractor = dbEmp?.contractor || "";

        const matches =
          (dbDept && dbDept.toLowerCase() === targetLow) ||
          (dbContractor && dbContractor.toLowerCase() === targetLow) ||
          (vendorDeptName && vendorDeptName.toLowerCase() === targetLow);

        if (!matches) return false;
      }

      return true;
    });
  }, [transactionsResp?.data, appliedFilters, empMap, dbEmployeesMap]);

  // Daily Summary Rows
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

    const groupedByEmp = new Map<string, any[]>();
    filteredRawTransactions.forEach((tx: any) => {
      const empCode = String(tx.emp_code || "");
      if (!empCode || !tx.punch_time) return;

      const dateObj = new Date(tx.punch_time);
      if (isNaN(dateObj.getTime())) return;

      const dbEmp = getDatabaseEmployee(dbEmployeesMap, empCode);
      const designated = isDesignatedPunchForEmployee(tx, dbEmp);
      if (!designated.isEligible) return;

      if (!groupedByEmp.has(empCode)) {
        groupedByEmp.set(empCode, []);
      }

      groupedByEmp.get(empCode)!.push({
        time: dateObj,
        state: designated.state,
        rawState: String(tx.punch_state ?? ""),
        terminal: tx.terminal_alias,
      });
    });

    const rows: any[] = [];
    const SHIFT_GAP_MS = 0; // instantly start new shift after checkout
    const SHIFT_MAX_DURATION_MS = 20 * 60 * 60 * 1000; // 20 hours cutoff

    Array.from(groupedByEmp.entries()).forEach(([empCode, punches]) => {
      // Sort punches chronologically
      punches.sort((a: any, b: any) => a.time.getTime() - b.time.getTime());

      type ShiftType = { checkIns: Date[]; checkOuts: Date[] };
      let currentShift: ShiftType | null = null;
      const shifts: ShiftType[] = [];

      for (const p of punches) {
        if (!currentShift) {
          currentShift = { checkIns: [], checkOuts: [] };
        }

        // 20-Hour Cutoff Logic:
        // If this punch happens more than 20 hours after the FIRST check-in of the current shift,
        // it belongs to a new shift. We sever the tie here to prevent shifts bleeding across days.
        if (currentShift.checkIns.length > 0) {
          const firstIn = currentShift.checkIns[0];
          if (p.time.getTime() - firstIn.getTime() > SHIFT_MAX_DURATION_MS) {
            shifts.push(currentShift);
            currentShift = { checkIns: [], checkOuts: [] };
          }
        }

        const isCheckOut = p.state === "1";
        const isCheckIn = p.state === "0" || !isCheckOut;

        if (isCheckIn) {
          // If we already have checkOuts in the current shift, this new In punch begins a new shift
          if (currentShift.checkOuts.length > 0) {
            const lastOut = currentShift.checkOuts[currentShift.checkOuts.length - 1];
            if (p.time.getTime() - lastOut.getTime() > SHIFT_GAP_MS) {
              shifts.push(currentShift);
              currentShift = { checkIns: [], checkOuts: [] };
            }
          }
          currentShift.checkIns.push(p.time);
        } else {
          currentShift.checkOuts.push(p.time);
        }
      }
      if (currentShift && (currentShift.checkIns.length > 0 || currentShift.checkOuts.length > 0)) {
        shifts.push(currentShift);
      }

      const dbEmp = getDatabaseEmployee(dbEmployeesMap, empCode);
      const emp = empMap.get(empCode.toUpperCase()) || {};
      const cleanCode = String(empCode).trim();
      const vendorName = `${emp.first_name || ""} ${emp.last_name || ""}`.trim() || emp.name || emp.full_name || emp.nickname || "";
      const resolvedEmpName =
        dbEmp?.name && dbEmp.name !== cleanCode && isNaN(Number(dbEmp.name))
          ? dbEmp.name
          : vendorName && vendorName !== cleanCode && isNaN(Number(vendorName))
            ? vendorName
            : dbEmp?.name || vendorName || empCode;

      const resolvedContractor = dbEmp?.contractor || (emp.category === "staff" ? "Staff" : emp.category || "—");

      let resolvedDept = dbEmp?.department;
      if (!resolvedDept || resolvedDept === "—") {
        if (emp.department) {
          resolvedDept = typeof emp.department === "object" ? emp.department.dept_name || emp.department.name || "" : String(emp.department);
        } else if (emp.dept_name) {
          resolvedDept = String(emp.dept_name);
        }
      }
      resolvedDept = resolvedDept || "—";

      let resolvedDesignation = dbEmp?.designation;
      if (!resolvedDesignation || resolvedDesignation === "—") {
        if (typeof emp.position === "object" && emp.position !== null) {
          resolvedDesignation = emp.position?.position_name || emp.position?.name || "";
        } else if (emp.position) {
          resolvedDesignation = String(emp.position);
        } else if (emp.designation) {
          resolvedDesignation = String(emp.designation);
        } else if (emp.position_name) {
          resolvedDesignation = String(emp.position_name);
        }
      }
      resolvedDesignation = resolvedDesignation || "—";

      const dailyShifts = new Map<string, { firstCheckIn: Date | null; lastCheckOut: Date | null; totalMs: number }>();

      shifts.forEach((shift) => {
        const checkInsByDate = new Map<string, Date[]>();
        shift.checkIns.forEach((ci) => {
          const dStr = format(ci, "yyyy-MM-dd");
          if (!checkInsByDate.has(dStr)) checkInsByDate.set(dStr, []);
          checkInsByDate.get(dStr)!.push(ci);
        });

        const checkOutsByDate = new Map<string, Date[]>();
        shift.checkOuts.forEach((co) => {
          const dStr = format(co, "yyyy-MM-dd");
          if (!checkOutsByDate.has(dStr)) checkOutsByDate.set(dStr, []);
          checkOutsByDate.get(dStr)!.push(co);
        });

        const inDateKeys = Array.from(checkInsByDate.keys()).sort();
        const outDateKeys = Array.from(checkOutsByDate.keys()).sort();

        const updateDailyShift = (dStr: string, firstCheckIn: Date | null, lastCheckOut: Date | null) => {
          if (dStr < appliedFilters.safeStartDate || dStr > appliedFilters.safeEndDate) return;

          let shiftMs = 0;
          if (firstCheckIn && lastCheckOut && lastCheckOut > firstCheckIn) {
            shiftMs = lastCheckOut.getTime() - firstCheckIn.getTime();
          }

          if (!dailyShifts.has(dStr)) {
            dailyShifts.set(dStr, { firstCheckIn, lastCheckOut, totalMs: shiftMs });
          } else {
            const existing = dailyShifts.get(dStr)!;
            if (firstCheckIn && (!existing.firstCheckIn || firstCheckIn < existing.firstCheckIn)) {
              existing.firstCheckIn = firstCheckIn;
            }
            if (lastCheckOut && (!existing.lastCheckOut || lastCheckOut > existing.lastCheckOut)) {
              existing.lastCheckOut = lastCheckOut;
            }
            existing.totalMs += shiftMs;
          }
        };

        inDateKeys.forEach((dStr, idx) => {
          const isLastInGroup = idx === inDateKeys.length - 1;
          const checkInsForDate = checkInsByDate.get(dStr)!;
          const firstCheckIn = checkInsForDate[0];

          let lastCheckOut: Date | null = null;
          if (isLastInGroup && outDateKeys.length > 0) {
            const firstOutDateStr = outDateKeys[0];
            const checkOutsForFirstOutDate = checkOutsByDate.get(firstOutDateStr)!;
            const candidateOut = checkOutsForFirstOutDate[checkOutsForFirstOutDate.length - 1];
            if (candidateOut && candidateOut > firstCheckIn && candidateOut.getTime() - firstCheckIn.getTime() <= SHIFT_MAX_DURATION_MS) {
              lastCheckOut = candidateOut;
            }
          }

          updateDailyShift(dStr, firstCheckIn, lastCheckOut);
        });

        outDateKeys.forEach((dStr, idx) => {
          const checkOutsForDate = checkOutsByDate.get(dStr)!;
          const lastCheckOut = checkOutsForDate[checkOutsForDate.length - 1];
          let isPairedWithIn = false;
          if (inDateKeys.length > 0) {
            const lastInDateStr = inDateKeys[inDateKeys.length - 1];
            const checkInsForLastInDate = checkInsByDate.get(lastInDateStr)!;
            const firstCheckIn = checkInsForLastInDate[0];
            if (idx === 0 && lastCheckOut && firstCheckIn && lastCheckOut > firstCheckIn && lastCheckOut.getTime() - firstCheckIn.getTime() <= SHIFT_MAX_DURATION_MS) {
              isPairedWithIn = true;
            }
          }
          if (!isPairedWithIn) {
            updateDailyShift(dStr, null, lastCheckOut);
          }
        });
      });

      Array.from(dailyShifts.entries()).forEach(([checkInDateStr, summary]) => {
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
          employee_name: resolvedEmpName,
          contractor: resolvedContractor,
          department: resolvedDept,
          designation: resolvedDesignation,
          check_in: formatFull(firstCheckIn),
          check_out: formatFull(lastCheckOut),
          work_hrs: workTime,
          total_hrs: totalTime,
          comp_off_hrs: compOffTime,
          is_comp_off_used: isUsed,
          used_days: usedDays,
          is_comp_off_applied: isApplied,
          applied_days: appliedDays,
          isSunday,
          _work_hrs_ms: effectiveWorkMs || 0,
          _total_hrs_ms: firstCheckIn && lastCheckOut && lastCheckOut > firstCheckIn ? lastCheckOut.getTime() - firstCheckIn.getTime() : 0,
          _comp_off_ms: compOffMs,
          _sort_time: firstCheckIn ? firstCheckIn.getTime() : lastCheckOut ? lastCheckOut.getTime() : 0,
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
  }, [filteredRawTransactions, appliedFilters, empMap, dbEmployeesMap, sortKey, sortOrder]);

  // All Transactions Rows
  const allTransactionsRows = useMemo(() => {
    if (!appliedFilters) return [];

    const list = filteredRawTransactions
      .filter((tx: any) => tx.punch_time >= appliedFilters.startDateTime && tx.punch_time <= appliedFilters.endDateTime)
      .map((tx: any) => {
        const empCode = String(tx.emp_code || "");
        const dbEmp = getDatabaseEmployee(dbEmployeesMap, empCode);
        const emp = empMap.get(empCode.toUpperCase()) || {};
        const cleanCode = String(empCode).trim();
        const vendorName = `${emp.first_name || ""} ${emp.last_name || ""}`.trim() || emp.name || emp.full_name || emp.nickname || "";
        const resolvedEmpName =
          dbEmp?.name && dbEmp.name !== cleanCode && isNaN(Number(dbEmp.name))
            ? dbEmp.name
            : vendorName && vendorName !== cleanCode && isNaN(Number(vendorName))
              ? vendorName
              : dbEmp?.name || vendorName || empCode;

        const resolvedContractor = dbEmp?.contractor || (emp.category === "staff" ? "Staff" : emp.category || "—");

        let resolvedDept = dbEmp?.department;
        if (!resolvedDept || resolvedDept === "—") {
          if (emp.department) {
            resolvedDept = typeof emp.department === "object" ? emp.department.dept_name || emp.department.name || "" : String(emp.department);
          } else if (emp.dept_name) {
            resolvedDept = String(emp.dept_name);
          } else if (tx.dept_name) {
            resolvedDept = String(tx.dept_name);
          }
        }
        resolvedDept = resolvedDept || "—";

        let resolvedDesignation = dbEmp?.designation;
        if (!resolvedDesignation || resolvedDesignation === "—") {
          if (typeof emp.position === "object" && emp.position !== null) {
            resolvedDesignation = emp.position?.position_name || emp.position?.name || "";
          } else if (emp.position) {
            resolvedDesignation = String(emp.position);
          } else if (emp.designation) {
            resolvedDesignation = String(emp.designation);
          } else if (emp.position_name) {
            resolvedDesignation = String(emp.position_name);
          }
        }
        resolvedDesignation = resolvedDesignation || "—";

        const area = tx.area_alias || tx.area_name || tx.terminal_alias || emp.area_name || "—";
        const terminal = tx.terminal_alias || tx.terminal_sn || "—";
        const pState = String(tx.punch_state ?? "");
        const punchStateLabel = pState === "0" ? "Check In" : pState === "1" ? "Check Out" : "Biometric Punch";

        let formattedPunchTime = tx.punch_time;
        let sortTime = 0;
        try {
          const d = new Date(tx.punch_time);
          if (!isNaN(d.getTime())) {
            formattedPunchTime = format(d, "dd/MM/yyyy hh:mm:ss a");
            sortTime = d.getTime();
          }
        } catch (e) {
          formattedPunchTime = tx.punch_time;
        }

        return {
          id: tx.id || `${tx.emp_code}-${tx.punch_time}`,
          punch_time: formattedPunchTime,
          emp_code: empCode,
          emp_name: resolvedEmpName,
          contractor: resolvedContractor,
          department: resolvedDept,
          designation: resolvedDesignation,
          area,
          terminal,
          punch_state: pState,
          punch_state_label: punchStateLabel,
          _sort_time: sortTime,
        };
      });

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
  }, [filteredRawTransactions, empMap, appliedFilters, dbEmployeesMap, sortKey, sortOrder]);

  // Worked > 12 Hours
  const twelvePlusHoursRows = useMemo(() => {
    return dailySummaryRows.filter((r) => r._work_hrs_ms > 12 * 60 * 60 * 1000);
  }, [dailySummaryRows]);

  const activeTabFilteredData = useMemo(() => {
    if (!hasGenerated) return [];
    const term = searchTerm.trim().toLowerCase();
    const term2 = searchTermSecondary.trim().toLowerCase();

    let rows: any[] = [];
    if (activeTab === "daily_summary") {
      rows = dailySummaryRows;
      if (term) {
        rows = rows.filter(
          (r) =>
            (r.employee_id && r.employee_id.toLowerCase().includes(term)) ||
            (r.employee_name && r.employee_name.toLowerCase().includes(term)) ||
            (r.contractor && r.contractor.toLowerCase().includes(term)) ||
            (r.department && r.department.toLowerCase().includes(term)) ||
            (r.designation && r.designation.toLowerCase().includes(term)) ||
            (r.check_in && r.check_in.toLowerCase().includes(term)) ||
            (r.check_out && r.check_out.toLowerCase().includes(term)) ||
            (r.work_hrs && r.work_hrs.toLowerCase().includes(term)) ||
            (r.total_hrs && r.total_hrs.toLowerCase().includes(term)) ||
            (r.comp_off_hrs && r.comp_off_hrs.toLowerCase().includes(term))
        );
      }
      if (term2) {
        rows = rows.filter(
          (r) =>
            (r.employee_id && r.employee_id.toLowerCase().includes(term2)) ||
            (r.employee_name && r.employee_name.toLowerCase().includes(term2)) ||
            (r.contractor && r.contractor.toLowerCase().includes(term2)) ||
            (r.department && r.department.toLowerCase().includes(term2)) ||
            (r.designation && r.designation.toLowerCase().includes(term2)) ||
            (r.check_in && r.check_in.toLowerCase().includes(term2)) ||
            (r.check_out && r.check_out.toLowerCase().includes(term2)) ||
            (r.work_hrs && r.work_hrs.toLowerCase().includes(term2)) ||
            (r.total_hrs && r.total_hrs.toLowerCase().includes(term2)) ||
            (r.comp_off_hrs && r.comp_off_hrs.toLowerCase().includes(term2))
        );
      }
    } else if (activeTab === "twelve_plus_hours") {
      rows = twelvePlusHoursRows;
      if (term) {
        rows = rows.filter(
          (r) =>
            (r.employee_id && r.employee_id.toLowerCase().includes(term)) ||
            (r.employee_name && r.employee_name.toLowerCase().includes(term)) ||
            (r.contractor && r.contractor.toLowerCase().includes(term)) ||
            (r.department && r.department.toLowerCase().includes(term)) ||
            (r.designation && r.designation.toLowerCase().includes(term)) ||
            (r.check_in && r.check_in.toLowerCase().includes(term)) ||
            (r.check_out && r.check_out.toLowerCase().includes(term)) ||
            (r.work_hrs && r.work_hrs.toLowerCase().includes(term)) ||
            (r.total_hrs && r.total_hrs.toLowerCase().includes(term)) ||
            (r.comp_off_hrs && r.comp_off_hrs.toLowerCase().includes(term))
        );
      }
      if (term2) {
        rows = rows.filter(
          (r) =>
            (r.employee_id && r.employee_id.toLowerCase().includes(term2)) ||
            (r.employee_name && r.employee_name.toLowerCase().includes(term2)) ||
            (r.contractor && r.contractor.toLowerCase().includes(term2)) ||
            (r.department && r.department.toLowerCase().includes(term2)) ||
            (r.designation && r.designation.toLowerCase().includes(term2)) ||
            (r.check_in && r.check_in.toLowerCase().includes(term2)) ||
            (r.check_out && r.check_out.toLowerCase().includes(term2)) ||
            (r.work_hrs && r.work_hrs.toLowerCase().includes(term2)) ||
            (r.total_hrs && r.total_hrs.toLowerCase().includes(term2)) ||
            (r.comp_off_hrs && r.comp_off_hrs.toLowerCase().includes(term2))
        );
      }
    } else {
      rows = allTransactionsRows;
      if (term) {
        rows = rows.filter(
          (r) =>
            (r.punch_time && r.punch_time.toLowerCase().includes(term)) ||
            (r.emp_code && r.emp_code.toLowerCase().includes(term)) ||
            (r.emp_name && r.emp_name.toLowerCase().includes(term)) ||
            (r.contractor && r.contractor.toLowerCase().includes(term)) ||
            (r.department && r.department.toLowerCase().includes(term)) ||
            (r.designation && r.designation.toLowerCase().includes(term)) ||
            (r.area && r.area.toLowerCase().includes(term)) ||
            (r.terminal && r.terminal.toLowerCase().includes(term)) ||
            (r.punch_state_label && r.punch_state_label.toLowerCase().includes(term))
        );
      }
      if (term2) {
        rows = rows.filter(
          (r) =>
            (r.punch_time && r.punch_time.toLowerCase().includes(term2)) ||
            (r.emp_code && r.emp_code.toLowerCase().includes(term2)) ||
            (r.emp_name && r.emp_name.toLowerCase().includes(term2)) ||
            (r.contractor && r.contractor.toLowerCase().includes(term2)) ||
            (r.department && r.department.toLowerCase().includes(term2)) ||
            (r.designation && r.designation.toLowerCase().includes(term2)) ||
            (r.area && r.area.toLowerCase().includes(term2)) ||
            (r.terminal && r.terminal.toLowerCase().includes(term2)) ||
            (r.punch_state_label && r.punch_state_label.toLowerCase().includes(term2))
        );
      }
    }
    return applyColumnFilters(rows, colState);
  }, [hasGenerated, activeTab, searchTerm, searchTermSecondary, allTransactionsRows, dailySummaryRows, twelvePlusHoursRows, colState]);

  const totalItems = activeTabFilteredData.length;
  const totalPages = Math.ceil(totalItems / rowsPerPage) || 1;
  const paginatedRows = useMemo(() => {
    const start = (currentPage - 1) * rowsPerPage;
    return activeTabFilteredData.slice(start, start + rowsPerPage);
  }, [activeTabFilteredData, currentPage, rowsPerPage]);

  const handleExport = () => {
    if (!activeTabFilteredData.length || !appliedFilters) return;

    if (activeTab === "daily_summary" || activeTab === "twelve_plus_hours") {
      const keys = ["employee_id", "employee_name", "contractor", "department", "designation", "check_in", "check_out", "work_hrs", "total_hrs"];
      const headers = ["Employee ID", "Employee Name", "Contractor", "Department", "Designation", "Check In", "Check Out", "Work Hrs", "Total Hrs"];
      let filterName = "";
      if (searchTerm) {
        const firstRowName = activeTabFilteredData[0]?.employee_name || activeTabFilteredData[0]?.emp_name;
        const allSame = firstRowName && activeTabFilteredData.every((r) => (r.employee_name || r.emp_name) === firstRowName);
        filterName = allSame ? firstRowName : searchTerm;
      }
      exportAttendanceToExcel(
        activeTabFilteredData,
        keys,
        headers,
        { from: new Date(appliedFilters.safeStartDate), to: new Date(appliedFilters.safeEndDate) },
        `Subcon_${activeTab === "twelve_plus_hours" ? "Worked_12Hrs" : "Daily_Summary"}_${appliedFilters.safeStartDate}_to_${appliedFilters.safeEndDate}.xlsx`,
        filterName
      );
    } else {
      const exportCols = [
        { header: "Punch Time", key: "punch_time" },
        { header: "Employee Code", key: "emp_code" },
        { header: "Employee Name", key: "emp_name" },
        { header: "Contractor", key: "contractor" },
        { header: "Department", key: "department" },
        { header: "Designation", key: "designation" },
        { header: "Area", key: "area" },
        { header: "Terminal Alias / SN", key: "terminal" },
        { header: "Punch State", key: "punch_state_label" },
      ];
      exportRowsToExcel(
        activeTabFilteredData,
        exportCols,
        `Subcon_Transactions_${appliedFilters.safeStartDate}_to_${appliedFilters.safeEndDate}.xlsx`
      );
    }
  };

  const handleExportPdf = () => {
    if (!activeTabFilteredData.length || !appliedFilters) return;

    if (activeTab === "daily_summary" || activeTab === "twelve_plus_hours") {
      const keys = ["employee_id", "employee_name", "contractor", "department", "designation", "check_in", "check_out", "work_hrs", "total_hrs"];
      const headers = ["Employee ID", "Employee Name", "Contractor", "Department", "Designation", "Check In", "Check Out", "Work Hrs", "Total Hrs"];
      let filterName = "";
      if (searchTerm) {
        const firstRowName = activeTabFilteredData[0]?.employee_name || activeTabFilteredData[0]?.emp_name;
        const allSame = firstRowName && activeTabFilteredData.every((r) => (r.employee_name || r.emp_name) === firstRowName);
        filterName = allSame ? firstRowName : searchTerm;
      }
      exportAttendanceToPdf(
        activeTabFilteredData,
        keys,
        headers,
        { from: new Date(appliedFilters.safeStartDate), to: new Date(appliedFilters.safeEndDate) },
        `Subcon_${activeTab === "twelve_plus_hours" ? "Worked_12Hrs" : "Daily_Summary"}_${appliedFilters.safeStartDate}_to_${appliedFilters.safeEndDate}.pdf`,
        filterName
      );
    } else {
      const keys = ["punch_time", "emp_code", "emp_name", "contractor", "department", "designation", "area", "terminal", "punch_state_label"];
      const headers = ["Punch Time", "Employee Code", "Employee Name", "Contractor", "Department", "Designation", "Area", "Terminal Alias / SN", "Punch State"];
      const tableData = activeTabFilteredData.map((r: any) => keys.map((k) => String(r[k] || "")));
      exportTableToPdf(
        headers,
        tableData,
        "All Transactions",
        `Subcon_Transactions_${appliedFilters.safeStartDate}_to_${appliedFilters.safeEndDate}.pdf`
      );
    }
  };

  const [isExportingDetailed, setIsExportingDetailed] = useState(false);
  const handleExportDetailedPdf = async () => {
    setIsExportingDetailed(true);
    try {
      const detailedEmps = new Map<string, any>();
      const term = searchTerm.trim().toLowerCase();

      // Collect all employees from the 3 database tables and fallback map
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

      allCodes.forEach((empCode) => {
        const dbEmp = getDatabaseEmployee(dbEmployeesMap, empCode);
        const e = empMap.get(empCode.toUpperCase()) || {};

        // Exclude staff, rathinam, VME Group, Muthu Security Service
        if (!isSubContractorPerson(empCode, e, dbEmp)) return;

        const empNameStr = dbEmp?.name || `${e.first_name || ""} ${e.last_name || ""}`.trim() || e.name || empCode;
        const contractorStr = dbEmp?.contractor || (e.category === "staff" ? "Staff" : e.category || "—");
        const deptStr = dbEmp?.department || (typeof e.department === "object" ? e.department?.dept_name || e.department?.name : e.department || e.dept_name || "—");

        let empArea = "";
        if (e.area) {
          empArea = typeof e.area === "object" ? String(e.area.area_name || e.area.name || "") : String(e.area || "");
        }
        empArea = empArea.toLowerCase();

        let matchesArea = true;
        const targetArea = String(appliedFilters?.selectedArea || selectedArea || "all").toLowerCase();
        if ((appliedFilters?.filterType === "area" || filterType === "area") && targetArea !== "all") {
          matchesArea = empArea.includes(targetArea) || (targetArea.includes("factory") && empArea.includes("security"));
        }

        let matchesDept = true;
        const targetDept = String(appliedFilters?.selectedDept || selectedDept || "all").toLowerCase();
        if ((appliedFilters?.filterType === "department" || filterType === "department") && targetDept !== "all") {
          matchesDept = deptStr.toLowerCase().includes(targetDept) || contractorStr.toLowerCase().includes(targetDept);
        }

        let matchesSearch = true;
        if (term) {
          matchesSearch =
            empNameStr.toLowerCase().includes(term) ||
            empCode.toLowerCase().includes(term) ||
            contractorStr.toLowerCase().includes(term) ||
            deptStr.toLowerCase().includes(term) ||
            empArea.includes(term);
        }

        if (matchesArea && matchesDept && matchesSearch) {
          detailedEmps.set(empCode, {
            empCode: empCode,
            name: empNameStr,
            contractor: contractorStr,
            department: deptStr,
            attendance: {},
          });
        }
      });

      if (filteredRawTransactions?.length > 0) {
        filteredRawTransactions.forEach((tx: any) => {
          const empCode = String(tx.emp_code).toUpperCase();
          if (tx.punch_time) {
            if (!detailedEmps.has(empCode)) {
              const dbEmp = getDatabaseEmployee(dbEmployeesMap, empCode);
              const e = empMap.get(empCode);
              if (!isSubContractorPerson(empCode, e, dbEmp, tx)) return;

              const empNameStr = dbEmp?.name || (e ? `${e.first_name || ""} ${e.last_name || ""}`.trim() : empCode);
              const contractorStr = dbEmp?.contractor || (e?.category === "staff" ? "Staff" : e?.category || "—");
              const deptStr = dbEmp?.department || (typeof e?.department === "object" ? e?.department?.dept_name || e?.department?.name : e?.department || e?.dept_name || "—");

              let matchesSearch = true;
              if (term) {
                matchesSearch =
                  empNameStr.toLowerCase().includes(term) ||
                  empCode.toLowerCase().includes(term) ||
                  contractorStr.toLowerCase().includes(term) ||
                  deptStr.toLowerCase().includes(term);
              }

              if (matchesSearch) {
                detailedEmps.set(empCode, {
                  empCode: empCode,
                  name: empNameStr,
                  contractor: contractorStr,
                  department: deptStr,
                  attendance: {},
                });
              }
            }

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

      if (detailedEmps.size === 0) {
        toast.warning("No attendance records found matching the filters.");
        setIsExportingDetailed(false);
        return;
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

      const start = appliedFilters?.dateRange?.from || dateRange?.from || new Date();
      const end = appliedFilters?.dateRange?.to || dateRange?.to || start;

      await exportDetailedAttendanceToPdf(
        processed,
        { from: start, to: end },
        `Subcon_Attendance_Report_${format(start, "yyyy-MM-dd")}_to_${format(end, "yyyy-MM-dd")}.pdf`
      );
      toast.success("Attendance export PDF completed!");
    } catch (err: any) {
      toast.error("Export failed: " + err.message);
    } finally {
      setIsExportingDetailed(false);
    }
  };

  const handleExportDetailed = async () => {
    setIsExportingDetailed(true);
    try {
      const detailedEmps = new Map<string, any>();
      const term = searchTerm.trim().toLowerCase();

      // Collect all employees from the 3 database tables and fallback map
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

      allCodes.forEach((empCode) => {
        const dbEmp = getDatabaseEmployee(dbEmployeesMap, empCode);
        const e = empMap.get(empCode.toUpperCase()) || {};

        // Exclude staff, rathinam, VME Group, Muthu Security Service
        if (!isSubContractorPerson(empCode, e, dbEmp)) return;

        const empNameStr = dbEmp?.name || `${e.first_name || ""} ${e.last_name || ""}`.trim() || e.name || empCode;
        const contractorStr = dbEmp?.contractor || (e.category === "staff" ? "Staff" : e.category || "—");
        const deptStr = dbEmp?.department || (typeof e.department === "object" ? e.department?.dept_name || e.department?.name : e.department || e.dept_name || "—");

        let empArea = "";
        if (e.area) {
          empArea = typeof e.area === "object" ? String(e.area.area_name || e.area.name || "") : String(e.area || "");
        }
        empArea = empArea.toLowerCase();

        let matchesArea = true;
        const targetArea = String(appliedFilters?.selectedArea || selectedArea || "all").toLowerCase();
        if ((appliedFilters?.filterType === "area" || filterType === "area") && targetArea !== "all") {
          matchesArea = empArea.includes(targetArea) || (targetArea.includes("factory") && empArea.includes("security"));
        }

        let matchesDept = true;
        const targetDept = String(appliedFilters?.selectedDept || selectedDept || "all").toLowerCase();
        if ((appliedFilters?.filterType === "department" || filterType === "department") && targetDept !== "all") {
          matchesDept = deptStr.toLowerCase().includes(targetDept) || contractorStr.toLowerCase().includes(targetDept);
        }

        let matchesSearch = true;
        if (term) {
          matchesSearch =
            empNameStr.toLowerCase().includes(term) ||
            empCode.toLowerCase().includes(term) ||
            contractorStr.toLowerCase().includes(term) ||
            deptStr.toLowerCase().includes(term) ||
            empArea.includes(term);
        }

        if (matchesArea && matchesDept && matchesSearch) {
          detailedEmps.set(empCode, {
            empCode: empCode,
            name: empNameStr,
            contractor: contractorStr,
            department: deptStr,
            attendance: {},
          });
        }
      });

      if (filteredRawTransactions?.length > 0) {
        filteredRawTransactions.forEach((tx: any) => {
          const empCode = String(tx.emp_code).toUpperCase();
          if (tx.punch_time) {
            if (!detailedEmps.has(empCode)) {
              const dbEmp = getDatabaseEmployee(dbEmployeesMap, empCode);
              const e = empMap.get(empCode);
              if (!isSubContractorPerson(empCode, e, dbEmp, tx)) return;

              const empNameStr = dbEmp?.name || (e ? `${e.first_name || ""} ${e.last_name || ""}`.trim() : empCode);
              const contractorStr = dbEmp?.contractor || (e?.category === "staff" ? "Staff" : e?.category || "—");
              const deptStr = dbEmp?.department || (typeof e?.department === "object" ? e?.department?.dept_name || e?.department?.name : e?.department || e?.dept_name || "—");

              let matchesSearch = true;
              if (term) {
                matchesSearch =
                  empNameStr.toLowerCase().includes(term) ||
                  empCode.toLowerCase().includes(term) ||
                  contractorStr.toLowerCase().includes(term) ||
                  deptStr.toLowerCase().includes(term);
              }

              if (matchesSearch) {
                detailedEmps.set(empCode, {
                  empCode: empCode,
                  name: empNameStr,
                  contractor: contractorStr,
                  department: deptStr,
                  attendance: {},
                });
              }
            }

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

      if (detailedEmps.size === 0) {
        toast.warning("No attendance records found matching the filters.");
        setIsExportingDetailed(false);
        return;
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

      const start = appliedFilters?.dateRange?.from || dateRange?.from || new Date();
      const end = appliedFilters?.dateRange?.to || dateRange?.to || start;

      await exportDetailedAttendanceToExcelJS(
        processed,
        { from: start, to: end },
        `Subcon_Attendance_Report_${format(start, "yyyy-MM-dd")}_to_${format(end, "yyyy-MM-dd")}.xlsx`
      );
      toast.success("Attendance export completed!");
    } catch (err: any) {
      toast.error("Export failed: " + err.message);
    } finally {
      setIsExportingDetailed(false);
    }
  };

  const safeStartForLink = dateRange?.from ? format(dateRange.from, "yyyy-MM-dd") : format(new Date(), "yyyy-MM-dd");
  const safeEndForLink = dateRange?.to ? format(dateRange.to, "yyyy-MM-dd") : safeStartForLink;

  const errorPunchesLinkSearch = {
    from: safeStartForLink,
    to: safeEndForLink,
    startTime,
    endTime,
    type: filterType,
    selectedArea,
    selectedDept,
  };

  return (
    <div className="gap-2 animate-in fade-in flex-1 min-h-0 flex flex-col h-full">
      {/* Unified Filter & Controls Card */}
      <div className="bg-card p-2.5 rounded-lg border border-border shadow-2xs space-y-2 text-xs shrink-0">
        {/* Row 1: Date Range, Search 1, Search 2 & Error Punches */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="font-semibold text-foreground text-xs whitespace-nowrap">Date Range:</span>
              <DateRangePicker date={dateRange} setDate={setDateRange} className="w-56 [&>button]:h-8 [&>button]:text-xs" />
            </div>

            <div className="relative w-44 sm:w-52">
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

            <div className="relative w-44 sm:w-52">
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

          {/* Error Punches Small Card - Navigates to /hr/attendance/error/punches */}
          <Link
            to="/hr/attendance/error/punches"
            search={errorPunchesLinkSearch}
            className={`flex items-center gap-2 px-2.5 py-1 rounded-md border transition-all shrink-0 ${!hasGenerated
                ? "bg-amber-500/10 border-amber-500/30 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20 shadow-2xs"
                : errorPunchesCount > 0
                  ? "bg-amber-500/15 border-amber-500/40 text-amber-700 dark:text-amber-300 hover:bg-amber-500/25 shadow-2xs"
                  : "bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/15"
              }`}
            title="Open Error Punches Report page"
          >
            <div
              className={`p-1 rounded-sm ${errorPunchesCount > 0 || !hasGenerated ? "bg-amber-500/20" : "bg-emerald-500/20"
                }`}
            >
              <AlertTriangle
                className={`w-3.5 h-3.5 ${errorPunchesCount > 0 || !hasGenerated
                    ? "text-amber-600 dark:text-amber-400"
                    : "text-emerald-600 dark:text-emerald-400"
                  }`}
              />
            </div>
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] uppercase font-bold tracking-wider opacity-80">
                Error Punches
              </span>
              <span className="text-sm font-bold mono">
                {!hasGenerated ? "—" : errorPunchesCount}
              </span>
            </div>
            <div className="flex items-center text-[10px] font-bold text-primary gap-0.5 ml-0.5">
              <span>Page</span>
              <ChevronRight className="w-3 h-3" />
            </div>
          </Link>
        </div>

        {/* Row 2: Tabs (in place of helper text) + Actions (Reset Defaults, Generate, Export Excel, Download PDF) */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-border/60">
          {/* Tabs Switcher */}
          <div className="flex items-center bg-muted p-0.5 rounded-md border border-border">
            <button
              onClick={() => handleTabChange("daily_summary")}
              className={`flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-sm transition-all ${activeTab === "daily_summary"
                  ? "bg-background text-foreground shadow-2xs"
                  : "text-muted-foreground hover:text-foreground"
                }`}
            >
              <CalendarDays className="w-3.5 h-3.5" />
              Daily Summary ({dailySummaryRows.length})
            </button>
            <button
              onClick={() => handleTabChange("all_transactions")}
              className={`flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-sm transition-all ${activeTab === "all_transactions"
                  ? "bg-background text-foreground shadow-2xs"
                  : "text-muted-foreground hover:text-foreground"
                }`}
            >
              <ListFilter className="w-3.5 h-3.5" />
              All Transactions ({allTransactionsRows.length})
            </button>
            <button
              onClick={() => handleTabChange("twelve_plus_hours")}
              className={`flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold rounded-sm transition-all ${activeTab === "twelve_plus_hours"
                  ? "bg-background text-foreground shadow-2xs"
                  : "text-muted-foreground hover:text-foreground"
                }`}
            >
              <Clock className="w-3.5 h-3.5 text-amber-500" />
              Worked &gt; 12hrs ({twelvePlusHoursRows.length})
            </button>
          </div>

          {/* Actions: Reset Defaults, Generate, Export Excel, Download PDF */}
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
              onClick={handleExport}
              disabled={activeTabFilteredData.length === 0}
              className="gap-1.5 h-8 text-xs font-semibold px-2.5"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              Export Excel
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={handleExportPdf}
              disabled={activeTabFilteredData.length === 0}
              className="gap-1.5 h-8 text-xs font-semibold px-2.5"
            >
              <FileText className="w-3.5 h-3.5 text-red-600 dark:text-red-400" />
              Download PDF
            </Button>
          </div>
        </div>
      </div>

      {/* Error banner if query failed */}
      {error && (
        <div className="bg-destructive/10 border border-destructive/30 rounded-md p-4 flex items-center gap-3 text-destructive text-sm shrink-0">
          <AlertTriangle className="w-5 h-5 shrink-0" />
          <div>
            <div className="font-bold">Error loading attendance transactions</div>
            <div className="text-xs opacity-90">{error.message}</div>
          </div>
        </div>
      )}

      {/* Main Table Container with Docked Pagination */}
      {activeTab !== "calendar" && (
        <div className="bg-card border border-border rounded-lg overflow-hidden shadow-2xs flex-1 min-h-0 flex flex-col">
          <div className="overflow-auto flex-1 min-h-0">
            {(activeTab === "daily_summary" || activeTab === "twelve_plus_hours") && (
              <table className="w-full text-xs border-collapse">
                <thead className="bg-muted/40 border-b border-border sticky top-0 z-10 backdrop-blur-sm">
                  <tr className="text-left font-bold text-[11px] uppercase tracking-wider text-black dark:text-white">
                    <th className="px-3 py-1.5 border-r border-border/40 w-12 text-center">S.no</th>
                    <th className="px-3 py-1.5 border-r border-border/40 whitespace-nowrap">
                      <ColumnFilterHeader
                        columnKey="employee_id"
                        label="Employee ID"
                        state={colState}
                        onStateChange={setColState}
                        data={activeTab === "twelve_plus_hours" ? twelvePlusHoursRows : dailySummaryRows}
                      />
                    </th>
                    <th className="px-3 py-1.5 border-r border-border/40 whitespace-nowrap">
                      <ColumnFilterHeader
                        columnKey="employee_name"
                        label="Employee Name"
                        state={colState}
                        onStateChange={setColState}
                        data={activeTab === "twelve_plus_hours" ? twelvePlusHoursRows : dailySummaryRows}
                      />
                    </th>
                    <th className="px-3 py-1.5 border-r border-border/40 whitespace-nowrap">
                      <ColumnFilterHeader
                        columnKey="contractor"
                        label="Contractor"
                        state={colState}
                        onStateChange={setColState}
                        data={activeTab === "twelve_plus_hours" ? twelvePlusHoursRows : dailySummaryRows}
                      />
                    </th>
                    <th className="px-3 py-1.5 border-r border-border/40 whitespace-nowrap">
                      <ColumnFilterHeader
                        columnKey="department"
                        label="Department"
                        state={colState}
                        onStateChange={setColState}
                        data={activeTab === "twelve_plus_hours" ? twelvePlusHoursRows : dailySummaryRows}
                      />
                    </th>
                    <th className="px-3 py-1.5 border-r border-border/40 whitespace-nowrap">
                      <ColumnFilterHeader
                        columnKey="designation"
                        label="Designation"
                        state={colState}
                        onStateChange={setColState}
                        data={activeTab === "twelve_plus_hours" ? twelvePlusHoursRows : dailySummaryRows}
                      />
                    </th>
                    <th className="px-3 py-1.5 border-r border-border/40 text-right whitespace-nowrap">
                      <ColumnFilterHeader
                        columnKey="check_in"
                        label="Check In"
                        state={colState}
                        onStateChange={setColState}
                        data={activeTab === "twelve_plus_hours" ? twelvePlusHoursRows : dailySummaryRows}
                        className="justify-end"
                      />
                    </th>
                    <th className="px-3 py-1.5 border-r border-border/40 text-right whitespace-nowrap">
                      <ColumnFilterHeader
                        columnKey="check_out"
                        label="Check Out"
                        state={colState}
                        onStateChange={setColState}
                        data={activeTab === "twelve_plus_hours" ? twelvePlusHoursRows : dailySummaryRows}
                        className="justify-end"
                      />
                    </th>
                    <th className="px-3 py-1.5 border-r border-border/40 text-right whitespace-nowrap">
                      <ColumnFilterHeader
                        columnKey="work_hrs"
                        label="Work Hours"
                        state={colState}
                        onStateChange={setColState}
                        data={activeTab === "twelve_plus_hours" ? twelvePlusHoursRows : dailySummaryRows}
                        className="justify-end"
                      />
                    </th>
                    <th className="px-3 py-1.5 border-r border-border/40 text-right whitespace-nowrap">
                      <ColumnFilterHeader
                        columnKey="total_hrs"
                        label="Total Hours"
                        state={colState}
                        onStateChange={setColState}
                        data={activeTab === "twelve_plus_hours" ? twelvePlusHoursRows : dailySummaryRows}
                        className="justify-end"
                      />
                    </th>
                    <th className="px-3 py-1.5 text-right whitespace-nowrap">
                      <ColumnFilterHeader
                        columnKey="comp_off_hrs"
                        label="Comp Off (Hrs)"
                        state={colState}
                        onStateChange={setColState}
                        data={activeTab === "twelve_plus_hours" ? twelvePlusHoursRows : dailySummaryRows}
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
                  ) : !hasGenerated ? (
                    <tr>
                      <td colSpan={11} className="text-center py-8 text-muted-foreground">
                        Click Generate to fetch attendance logs.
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

            {activeTab === "all_transactions" && (
              <table className="w-full text-xs border-collapse">
                <thead className="bg-muted/40 border-b border-border sticky top-0 z-10 backdrop-blur-sm">
                  <tr className="text-left font-bold text-[11px] uppercase tracking-wider text-black dark:text-white">
                    <th className="px-3 py-1.5 border-r border-border/40 w-12 text-center">S.no</th>
                    <th className="px-3 py-1.5 border-r border-border/40 whitespace-nowrap">
                      <ColumnFilterHeader
                        columnKey="punch_time"
                        label="Punch Time"
                        state={colState}
                        onStateChange={setColState}
                        data={allTransactionsRows}
                      />
                    </th>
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
                        columnKey="punch_state_label"
                        label="Punch State"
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
                  ) : !hasGenerated ? (
                    <tr>
                      <td colSpan={10} className="text-center py-8 text-muted-foreground">
                        Click Generate to fetch attendance logs.
                      </td>
                    </tr>
                  ) : paginatedRows.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="text-center py-8 text-muted-foreground">
                        No attendance transaction records match your filters.
                      </td>
                    </tr>
                  ) : (
                    paginatedRows.map((tx: any, idx: number) => {
                      const isCheckIn = tx.punch_state === "0";
                      const isCheckOut = tx.punch_state === "1";
                      const stateBadgeClass = isCheckIn
                        ? "text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-800"
                        : isCheckOut
                          ? "text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border-rose-300 dark:border-rose-800"
                          : "text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/40 border-blue-300 dark:border-blue-800";

                      return (
                        <tr key={tx.id || idx} className="border-b border-border/60 hover:bg-accent/10 transition-colors">
                          <td className="px-3 py-1 text-[11px] mono text-muted-foreground text-center border-r border-border/30 bg-muted/5">
                            {(currentPage - 1) * rowsPerPage + idx + 1}
                          </td>
                          <td className="px-3 py-1 mono font-semibold text-foreground border-r border-border/30 whitespace-nowrap">{tx.punch_time}</td>
                          <td className="px-3 py-1 mono font-bold text-primary border-r border-border/30 whitespace-nowrap">{tx.emp_code}</td>
                          <td className="px-3 py-1 font-medium border-r border-border/30 whitespace-nowrap">{tx.emp_name}</td>
                          <td className="px-3 py-1 text-muted-foreground border-r border-border/30 whitespace-nowrap">{tx.contractor}</td>
                          <td className="px-3 py-1 text-muted-foreground border-r border-border/30 whitespace-nowrap">{tx.department}</td>
                          <td className="px-3 py-1 text-muted-foreground border-r border-border/30 whitespace-nowrap">{tx.designation}</td>
                          <td className="px-3 py-1 text-muted-foreground border-r border-border/30 whitespace-nowrap">{tx.area}</td>
                          <td className="px-3 py-1 text-muted-foreground border-r border-border/30 whitespace-nowrap">{tx.terminal}</td>
                          <td className="px-3 py-1 text-right whitespace-nowrap">
                            <span className={`inline-block px-2 py-0.5 text-[10px] font-semibold rounded border ${stateBadgeClass}`}>
                              {tx.punch_state_label}
                            </span>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            )}
          </div>

          {/* Pagination filter docked within the table container */}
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

      {activeTab === "calendar" && (
        <AttendanceCalendarTab
          dateRange={{
            from: appliedFilters?.dateRange?.from || dateRange?.from || new Date(),
            to: appliedFilters?.dateRange?.to || dateRange?.to || new Date(),
          }}
          empMap={empMap}
          filteredRawTransactions={filteredRawTransactions}
          searchTerm={searchTerm}
          searchTermDept={appliedFilters?.filterType === "department" ? (appliedFilters.selectedDept === "all" ? "" : appliedFilters.selectedDept) : ""}
        />
      )}
    </div>
  );
}



/* ───────────────────────────────────────────────────────────────
   Reports Tab – Sub-Contractor Working Hours
   ─────────────────────────────────────────────────────────────── */
/* ───────────────────────────────────────────────────────────────
   Reports Tab – Sub-Contractor Working Hours
   ─────────────────────────────────────────────────────────────── */

/** One day's attendance breakdown stored on each ReportRow for the detail popup */
interface DailyDetail {
  date: string;       // "dd-MM-yyyy"
  check_in: string;   // e.g. "08:58 AM" or "—"
  check_out: string;  // e.g. "06:30 PM" or "—"
  area: string;       // Area name
  department: string; // Department name
  work_hours_ms: number;  // Net work time ms
  total_hours_ms: number; // Total span time ms
}

interface ReportRow {
  emp_code: string;
  emp_name: string;
  contractor: string;
  department: string;
  area: string;
  work_hours_ms: number;  // Net work time ms across period
  total_hours_ms: number; // Total span time ms across period
  daily_details: DailyDetail[];
}

function formatHoursMs(ms: number): string {
  if (!ms || ms <= 0) return "00:00";
  const totalMins = Math.floor(ms / (1000 * 60));
  const hrs = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  return `${hrs.toString().padStart(2, "0")}:${mins.toString().padStart(2, "0")}`;
}

/** Export table data to styled Excel with bold+centred headers and centred cells */
function exportReportToExcel(
  rows: ReportRow[],
  fromDate: string,
  toDate: string
) {
  if (rows.length === 0) {
    toast.error("No data to export");
    return;
  }

  const headers = [
    "S.No",
    "Employee Code",
    "Employee Name",
    "Contractor",
    "Department",
    "Area",
    "Total Working Hours",
    "Total Hours"
  ];

  const dataRows = rows.map((r, i) => [
    i + 1,
    r.emp_code,
    r.emp_name,
    r.contractor || "—",
    r.department || "—",
    r.area || "—",
    formatHoursMs(r.work_hours_ms),
    formatHoursMs(r.total_hours_ms)
  ]);

  const sheetData = [headers, ...dataRows];
  const ws = XLSXStyle.utils.aoa_to_sheet(sheetData);

  headers.forEach((h, colIdx) => {
    const cellRef = XLSXStyle.utils.encode_cell({ r: 0, c: colIdx });
    if (!ws[cellRef]) ws[cellRef] = { v: h, t: "s" };
    ws[cellRef].s = {
      font: { bold: true, sz: 11 },
      alignment: { horizontal: "center", vertical: "center", wrapText: true },
      fill: { fgColor: { rgb: "1E293B" }, patternType: "solid" },
      border: { bottom: { style: "thin", color: { rgb: "334155" } } },
    };
  });

  dataRows.forEach((_, rowIdx) => {
    headers.forEach((__, colIdx) => {
      const cellRef = XLSXStyle.utils.encode_cell({ r: rowIdx + 1, c: colIdx });
      if (ws[cellRef]) {
        ws[cellRef].s = { alignment: { horizontal: "center", vertical: "center" } };
      }
    });
  });

  ws["!cols"] = headers.map((h, colIdx) => {
    const maxLen = Math.max(h.length, ...dataRows.map((r) => String(r[colIdx] ?? "").length));
    return { wch: Math.min(maxLen + 4, 40) };
  });

  const wb = XLSXStyle.utils.book_new();
  XLSXStyle.utils.book_append_sheet(wb, ws, "Working Hours");
  XLSXStyle.writeFile(wb, `subcontractor_working_hours_${fromDate}_to_${toDate}.xlsx`);
  toast.success(`Exported ${rows.length} records`);
}

function ReportsTab() {
  const { data: dbEmployeesMap } = useDatabaseEmployees();
  const [selectedDeptId, setSelectedDeptId] = useState<string>("all");
  const [selectedAreaId, setSelectedAreaId] = useState<string>("all");
  const [dateRange, setDateRange] = useState<DateRange | undefined>({
    from: startOfDay(new Date()),
    to: endOfDay(new Date()),
  });
  const [generatedRows, setGeneratedRows] = useState<ReportRow[] | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);

  // Search / filter state (applied to generated results)
  const [searchCode, setSearchCode] = useState("");
  const [searchName, setSearchName] = useState("");
  const [searchContractor, setSearchContractor] = useState("all");
  const [searchArea, setSearchArea] = useState("all");
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [rowsPerPage, setRowsPerPage] = useState<number>(1000000);

  // Popup: selected row for detail dialog
  const [detailRow, setDetailRow] = useState<ReportRow | null>(null);

  // Fetch vendor departments for dropdown
  const { data: deptResp } = useQuery({
    queryKey: ["vendor_departments_api"],
    queryFn: () => fetchVendorDepartments(),
    staleTime: 5 * 60 * 1000,
  });

  // Fetch vendor employees for dropdown
  const { data: employeesResp } = useQuery({
    queryKey: ["vendor_employees_api"],
    queryFn: () => fetchVendorEmployees().then(res => res.data || []),
  });

  // Fetch vendor areas for dropdown (/personnel/api/areas/)
  const { data: areaResp } = useQuery({
    queryKey: ["vendor_areas_api"],
    queryFn: () => fetchVendorAreas(),
    staleTime: 5 * 60 * 1000,
  });

  const departments = useMemo(() => {
    const deptsMap = new Map<string, { id: string; name: string }>();

    const depts = Array.isArray(deptResp) ? deptResp : (deptResp?.data || []);
    depts.forEach((d: any) => {
      const deptCode = String(d.dept_code || d.id || "").trim();
      const deptName = (d.dept_name || d.name || "—").trim();
      const dNameLow = deptName.toLowerCase();

      if (isSubContractorName(deptName) && deptCode !== "3") {
        deptsMap.set(dNameLow, { id: deptName, name: deptName });
      }
    });

    if (dbEmployeesMap) {
      dbEmployeesMap.forEach((emp) => {
        if (emp.contractor && isSubContractorName(emp.contractor)) {
          const subLow = emp.contractor.toLowerCase().trim();
          if (!deptsMap.has(subLow)) {
            deptsMap.set(subLow, { id: emp.contractor, name: emp.contractor });
          }
        }
      });
    }

    if (employeesResp && employeesResp.length > 0) {
      employeesResp.forEach((item: any) => {
        const empCode = String(item.emp_code || item.id || "").trim();
        const mappedEmp = getDatabaseEmployee(dbEmployeesMap, empCode);

        let deptName = item.department;
        if (typeof deptName === "object" && deptName !== null) {
          deptName = deptName.dept_name || deptName.name || "";
        } else {
          deptName = item.dept_name || "—";
        }

        const subContractorName = ((mappedEmp?.contractor && mappedEmp.contractor !== "—") ? mappedEmp.contractor : (deptName || item.contractor || item.sub_contractor || "")).trim();
        const dNameLow = subContractorName.toLowerCase();

        if (isSubContractorName(subContractorName) && isSubContractorPerson(empCode, item, mappedEmp)) {
          if (!deptsMap.has(dNameLow)) {
            deptsMap.set(dNameLow, { id: subContractorName, name: subContractorName });
          }
        }
      });
    }

    return Array.from(deptsMap.values()).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" }));
  }, [deptResp, employeesResp, dbEmployeesMap]);

  const areas = useMemo(
    () => (areaResp?.data || []).map((a: any) => ({
      id: String(a.id || a.area_code || a.area_name || a.area_alias || ""),
      name: a.area_name || a.area_alias || a.name || "—",
    })),
    [areaResp]
  );

  const fromDateStr = dateRange?.from ? format(dateRange.from, "yyyy-MM-dd") : format(new Date(), "yyyy-MM-dd");
  const toDateStr = dateRange?.to ? format(dateRange.to, "yyyy-MM-dd") : fromDateStr;

  const resetResults = () => {
    setGeneratedRows(null);
    setSearchCode("");
    setSearchName("");
    setSearchContractor("all");
    setSearchArea("all");
    setDetailRow(null);
    setCurrentPage(1);
  };

  const [colState, setColState] = useState<ColumnFilterState>(emptyColumnFilterState);

  const filteredRows = useMemo(() => {
    if (!generatedRows) return [];
    const base = generatedRows.filter((row) => {
      const codeOk = !searchCode || row.emp_code.toLowerCase().includes(searchCode.toLowerCase());
      const nameOk = !searchName || row.emp_name.toLowerCase().includes(searchName.toLowerCase());
      const contOk = searchContractor === "all" || row.contractor.toLowerCase().includes(searchContractor.toLowerCase());
      const areaOk = searchArea === "all" || row.area.toLowerCase().includes(searchArea.toLowerCase());
      return codeOk && nameOk && contOk && areaOk;
    });
    return applyColumnFilters(base, colState, (r, key) => {
      if (key === "work_hours_ms") return formatHoursMs(r.work_hours_ms);
      if (key === "total_hours_ms") return formatHoursMs(r.total_hours_ms);
      return String((r as any)[key] ?? "");
    });
  }, [generatedRows, searchCode, searchName, searchContractor, searchArea, colState]);

  const totalPages = Math.ceil(filteredRows.length / rowsPerPage) || 1;

  const paginatedRows = useMemo(() => {
    const start = (currentPage - 1) * rowsPerPage;
    return filteredRows.slice(start, start + rowsPerPage);
  }, [filteredRows, currentPage, rowsPerPage]);

  const handleGenerate = async () => {
    if (!dateRange?.from || !dateRange?.to) {
      toast.error("Please select a valid date range");
      return;
    }

    setIsGenerating(true);
    setGeneratedRows(null);
    setCurrentPage(1);

    try {
      const startDateTime = `${fromDateStr} 00:00:00`;
      const endDateTime = `${toDateStr} 23:59:59`;

      const [txResp, empResp] = await Promise.all([
        fetchVendorTransactions({ startTime: startDateTime, endTime: endDateTime, pageSize: 10000 }),
        fetchVendorEmployees(1000),
      ]);

      const transactions: any[] = txResp?.data || [];
      const employees: any[] = empResp?.data || [];

      const empMap = new Map<string, any>();
      employees.forEach((emp: any) => {
        if (emp.emp_code) {
          const raw = String(emp.emp_code).trim();
          const canonical = getCanonicalEmpCode(raw, dbEmployeesMap);
          empMap.set(raw, emp);
          empMap.set(raw.toUpperCase(), emp);
          empMap.set(canonical, emp);
          empMap.set(canonical.toUpperCase(), emp);
          if (!isNaN(Number(raw))) {
            empMap.set(String(parseInt(raw, 10)), emp);
            empMap.set(String(parseInt(raw, 10)).padStart(5, "0"), emp);
          }
        }
      });

      if (dbEmployeesMap) {
        dbEmployeesMap.forEach((dbEmp, empId) => {
          const canonical = getCanonicalEmpCode(empId, dbEmployeesMap);
          const existing = empMap.get(canonical) || {};
          const merged = {
            first_name: dbEmp.name || existing.first_name,
            category: dbEmp.category || existing.category,
            contractor: dbEmp.contractor || existing.contractor,
            department: dbEmp.department || existing.department,
            ...existing,
          };
          empMap.set(canonical, merged);
          empMap.set(canonical.toUpperCase(), merged);
          if (!isNaN(Number(empId))) {
            empMap.set(String(parseInt(empId, 10)), merged);
            empMap.set(String(parseInt(empId, 10)).padStart(5, "0"), merged);
          }
        });
      }

      type GroupKey = string; // `${canonicalCode}|${dateStr}`
      type GroupData = {
        canonicalCode: string;
        dateStr: string;
        punches: { time: Date; state: string; area: string }[];
      };
      const groupMap = new Map<GroupKey, GroupData>();

      transactions.forEach((tx: any) => {
        const rawCode = String(tx.emp_code || "").trim();
        const canonicalCode = getCanonicalEmpCode(rawCode, dbEmployeesMap);
        if (!canonicalCode || !tx.punch_time) return;
        const dateObj = new Date(tx.punch_time);
        if (isNaN(dateObj.getTime())) return;
        const dateStr = format(dateObj, "yyyy-MM-dd");

        const emp = empMap.get(canonicalCode) || empMap.get(rawCode) || empMap.get(rawCode.toUpperCase()) || {};
        const dbEmp = getDatabaseEmployee(dbEmployeesMap, canonicalCode) || getDatabaseEmployee(dbEmployeesMap, rawCode);

        if (!isSubContractorPerson(rawCode || canonicalCode, emp, dbEmp, tx)) return;

        const contractorName = (dbEmp?.contractor && dbEmp.contractor !== "—") ? dbEmp.contractor : (emp?.contractor || (typeof emp?.department === "string" ? emp?.department : emp?.department?.dept_name) || "Subcontractor");
        const deptName = (dbEmp?.department && dbEmp.department !== "—") ? dbEmp.department : (typeof emp?.department === "object" ? emp?.department?.dept_name || emp?.department?.name : emp?.department || emp?.dept_name || "—");

        // Subcontractor filter
        if (selectedDeptId !== "all") {
          const targetLow = selectedDeptId.toLowerCase().trim();
          const matchCont = contractorName.toLowerCase().includes(targetLow) || targetLow.includes(contractorName.toLowerCase());
          const matchDept = deptName.toLowerCase().includes(targetLow) || targetLow.includes(deptName.toLowerCase());
          const matchCode = String(emp?.dept_code || "").toLowerCase() === targetLow;
          if (!matchCont && !matchDept && !matchCode) return;
        }

        // Area filter
        const punchArea = String(tx.area_alias || tx.area_name || tx.terminal_alias || emp?.area || "").trim();
        if (selectedAreaId !== "all") {
          const areaObj = areas.find((a) => a.id === selectedAreaId || a.name === selectedAreaId);
          const targetAreaName = (areaObj?.name || selectedAreaId).toLowerCase().trim();
          const punchAreaLow = punchArea.toLowerCase();

          const isTargetFactory = targetAreaName.includes("factory");
          let matchArea = punchAreaLow.includes(targetAreaName) || targetAreaName.includes(punchAreaLow);
          if (!matchArea && isTargetFactory) {
            matchArea = punchAreaLow.includes("security");
          }
          if (punchAreaLow && punchAreaLow !== "—" && !matchArea) return;
        }

        const key: GroupKey = `${canonicalCode}|${dateStr}`;
        if (!groupMap.has(key)) {
          groupMap.set(key, { canonicalCode, dateStr, punches: [] });
        }
        groupMap.get(key)!.punches.push({
          time: dateObj,
          state: String(tx.punch_state ?? ""),
          area: punchArea || "—",
        });
      });

      type EmpAcc = {
        emp_code: string;
        emp_name: string;
        contractor: string;
        department: string;
        areas: Set<string>;
        work_hours_ms: number;
        total_hours_ms: number;
        daily_details: DailyDetail[];
      };
      const empAccMap = new Map<string, EmpAcc>();

      groupMap.forEach((g) => {
        g.punches.sort((a, b) => a.time.getTime() - b.time.getTime());

        const emp = empMap.get(g.canonicalCode) || {};
        const dbEmp = getDatabaseEmployee(dbEmployeesMap, g.canonicalCode);
        const cleanCode = g.canonicalCode;
        const vendorName = `${emp.first_name || ""} ${emp.last_name || ""}`.trim() || emp.name || emp.full_name || "";
        const empName = (dbEmp?.name && dbEmp.name !== cleanCode && isNaN(Number(dbEmp.name)))
          ? dbEmp.name
          : (vendorName && vendorName !== cleanCode && isNaN(Number(vendorName)))
            ? vendorName
            : (dbEmp?.name || vendorName || g.canonicalCode);

        const contractorName = (dbEmp?.contractor && dbEmp.contractor !== "—") ? dbEmp.contractor : (emp.contractor || (typeof emp.department === "string" ? emp.department : emp.department?.dept_name) || "Subcontractor");
        const deptName = (dbEmp?.department && dbEmp.department !== "—") ? dbEmp.department : (typeof emp.department === "object" ? emp.department?.dept_name || emp.department?.name : emp.department || emp.dept_name || "—");

        const firstIn: Date | null = g.punches[0]?.time ?? null;
        const lastOut: Date | null = g.punches.length > 1 ? g.punches[g.punches.length - 1].time : firstIn;
        const totalMs = firstIn && lastOut && lastOut.getTime() >= firstIn.getTime() ? lastOut.getTime() - firstIn.getTime() : 0;

        let workMs = 0;
        let activeInTime: Date | null = null;

        for (const p of g.punches) {
          if (p.state === "0") {
            if (!activeInTime) activeInTime = p.time;
          } else if (p.state === "1") {
            if (activeInTime) {
              workMs += Math.max(0, p.time.getTime() - activeInTime.getTime());
              activeInTime = null;
            }
          }
        }

        const remainingIn: Date | null = activeInTime;
        if (remainingIn && lastOut && lastOut.getTime() > remainingIn.getTime()) {
          workMs += Math.max(0, lastOut.getTime() - remainingIn.getTime());
        }

        if (workMs === 0 && totalMs > 0) {
          workMs = totalMs;
        }

        const areaName = g.punches.map(p => p.area).find(a => a && a !== "—") || "—";
        const formattedDate = format(parseISO(g.dateStr), "dd-MM-yyyy");

        if (!empAccMap.has(g.canonicalCode)) {
          empAccMap.set(g.canonicalCode, {
            emp_code: g.canonicalCode,
            emp_name: empName,
            contractor: contractorName,
            department: deptName,
            areas: new Set(),
            work_hours_ms: 0,
            total_hours_ms: 0,
            daily_details: [],
          });
        }

        const acc = empAccMap.get(g.canonicalCode)!;
        acc.work_hours_ms += workMs;
        acc.total_hours_ms += totalMs;
        if (areaName && areaName !== "—") acc.areas.add(areaName);

        acc.daily_details.push({
          date: formattedDate,
          check_in: firstIn ? format(firstIn, "dd-MM-yyyy hh:mm a") : "—",
          check_out: lastOut && lastOut.getTime() > firstIn.getTime() ? format(lastOut, "dd-MM-yyyy hh:mm a") : "—",
          area: areaName,
          department: deptName,
          work_hours_ms: workMs,
          total_hours_ms: totalMs,
        });
      });

      const reportRows: ReportRow[] = Array.from(empAccMap.values()).map((acc) => ({
        emp_code: acc.emp_code,
        emp_name: acc.emp_name,
        contractor: acc.contractor,
        department: acc.department,
        area: Array.from(acc.areas).join(", ") || "Factory",
        work_hours_ms: acc.work_hours_ms,
        total_hours_ms: acc.total_hours_ms,
        daily_details: acc.daily_details.sort((a, b) => a.date.localeCompare(b.date)),
      })).sort((a, b) => a.emp_name.localeCompare(b.emp_name));

      setGeneratedRows(reportRows);
      if (reportRows.length === 0) toast.info("No data found for the selected filters.");
      else toast.success(`Report generated: ${reportRows.length} sub-contractor record${reportRows.length !== 1 ? "s" : ""}`);
    } catch (err: any) {
      toast.error(`Error: ${err.message || "Unknown error"}`);
    } finally {
      setIsGenerating(false);
    }
  };

  useEffect(() => {
    handleGenerate();
  }, []);

  return (
    <div className="gap-2 animate-in fade-in h-full flex flex-col flex-1 min-h-0">
      {/* Filter Panel */}
      <div className="bg-card border border-border rounded-lg p-2.5 shadow-2xs space-y-2 shrink-0">
        <div className="flex items-center gap-2">
          <BarChart2 className="w-3.5 h-3.5 text-primary" />
          <span className="text-xs font-semibold text-foreground">Generate Sub-Contractor Working Hours Report</span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1 border-t border-border/60">
          <div className="flex flex-wrap items-center gap-2 flex-1">
            {/* Date Range */}
            <div className="flex items-center gap-1.5 shrink-0">
              <span className="text-xs font-semibold text-foreground whitespace-nowrap">Date Range:</span>
              <DateRangePicker
                date={dateRange}
                setDate={(d) => { setDateRange(d); resetResults(); }}
                placeholder="Select date range"
                className="w-56 [&>button]:h-8 [&>button]:text-xs"
              />
            </div>

            {/* Emp Code search */}
            <div className="relative w-36 sm:w-40">
              <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                value={searchCode}
                onChange={(e) => {
                  setSearchCode(e.target.value);
                  setCurrentPage(1);
                }}
                placeholder="Search Emp Code..."
                className="h-8 pl-8 pr-7 text-xs"
              />
              {searchCode && (
                <button
                  onClick={() => {
                    setSearchCode("");
                    setCurrentPage(1);
                  }}
                  className="absolute right-2 top-2 text-muted-foreground hover:text-foreground"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Name search */}
            <div className="relative w-44 sm:w-52">
              <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                value={searchName}
                onChange={(e) => {
                  setSearchName(e.target.value);
                  setCurrentPage(1);
                }}
                placeholder="Search Name..."
                className="h-8 pl-8 pr-7 text-xs"
              />
              {searchName && (
                <button
                  onClick={() => {
                    setSearchName("");
                    setCurrentPage(1);
                  }}
                  className="absolute right-2 top-2 text-muted-foreground hover:text-foreground"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Clear search */}
            {(searchCode || searchName) && (
              <Button
                variant="ghost"
                size="sm"
                className="h-8 text-xs px-2 gap-1 text-muted-foreground"
                onClick={() => {
                  setSearchCode("");
                  setSearchName("");
                  setCurrentPage(1);
                }}
              >
                <X className="w-3.5 h-3.5" /> Clear
              </Button>
            )}
          </div>

          {/* Action buttons: Generate & Export to Excel */}
          <div className="flex items-center gap-2">
            <Button
              onClick={handleGenerate}
              disabled={isGenerating}
              className="h-8 px-4 gap-1.5 text-xs font-semibold bg-primary text-primary-foreground hover:bg-primary/90 shadow-2xs"
            >
              {isGenerating ? (
                <><Loader2 className="w-3.5 h-3.5 animate-spin" /> Generating…</>
              ) : (
                <><ChevronRight className="w-3.5 h-3.5" /> Generate</>
              )}
            </Button>

            <Button
              variant="outline"
              size="sm"
              className="h-8 px-3 text-xs font-semibold gap-1.5"
              disabled={!generatedRows || generatedRows.length === 0}
              onClick={() => exportReportToExcel(generatedRows || [], fromDateStr, toDateStr)}
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> Export to Excel
            </Button>
          </div>
        </div>
      </div>

      {/* Results Table with Docked Pagination */}
      {generatedRows !== null && (
        <div className="bg-card border border-border rounded-lg overflow-hidden shadow-2xs flex-1 min-h-0 flex flex-col">
          <div className="overflow-auto flex-1 min-h-0">
            <table className="w-full text-xs text-left min-w-[900px] whitespace-nowrap border-collapse">
              <thead className="bg-muted/40 border-b border-border sticky top-0 z-10 backdrop-blur-sm">
                <tr className="text-left font-bold text-[11px] uppercase tracking-wider text-black dark:text-white">
                  <th className="px-3 py-1.5 border-r border-border/40 w-12 text-center">S.no</th>
                  <th className="px-3 py-1.5 border-r border-border/40 whitespace-nowrap">
                    <ColumnFilterHeader columnKey="emp_code" label="Employee Code" state={colState} onStateChange={setColState} data={generatedRows || []} />
                  </th>
                  <th className="px-3 py-1.5 border-r border-border/40 whitespace-nowrap">
                    <ColumnFilterHeader columnKey="emp_name" label="Employee Name" state={colState} onStateChange={setColState} data={generatedRows || []} />
                  </th>
                  <th className="px-3 py-1.5 border-r border-border/40 whitespace-nowrap">
                    <ColumnFilterHeader columnKey="contractor" label="Contractor" state={colState} onStateChange={setColState} data={generatedRows || []} />
                  </th>
                  <th className="px-3 py-1.5 border-r border-border/40 whitespace-nowrap">
                    <ColumnFilterHeader columnKey="department" label="Department" state={colState} onStateChange={setColState} data={generatedRows || []} />
                  </th>
                  <th className="px-3 py-1.5 border-r border-border/40 whitespace-nowrap">
                    <ColumnFilterHeader columnKey="area" label="Area" state={colState} onStateChange={setColState} data={generatedRows || []} />
                  </th>
                  <th className="px-3 py-1.5 border-r border-border/40 text-right whitespace-nowrap">
                    <ColumnFilterHeader columnKey="work_hours_ms" label="Total Working Hour" state={colState} onStateChange={setColState} data={generatedRows || []} accessor={(r, key) => formatHoursMs(r[key])} />
                  </th>
                  <th className="px-3 py-1.5 text-right whitespace-nowrap">
                    <ColumnFilterHeader columnKey="total_hours_ms" label="Total Hours" state={colState} onStateChange={setColState} data={generatedRows || []} accessor={(r, key) => formatHoursMs(r[key])} />
                  </th>
                </tr>
              </thead>
              <tbody>
                {filteredRows.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="p-8 text-center text-muted-foreground">
                      <FileSpreadsheet className="w-8 h-8 mx-auto mb-2 opacity-20" />
                      <p className="text-xs">{generatedRows.length === 0 ? "No data found for the selected filters and date range." : "No results match your search."}</p>
                    </td>
                  </tr>
                ) : (
                  paginatedRows.map((row, idx) => (
                    <tr
                      key={`${row.emp_code}_${idx}`}
                      className="border-b border-border/60 hover:bg-accent/10 transition-colors cursor-pointer"
                      onClick={() => setDetailRow(row)}
                    >
                      <td className="px-3 py-1 text-[11px] font-mono text-muted-foreground text-center border-r border-border/30 bg-muted/5">
                        {(currentPage - 1) * rowsPerPage + idx + 1}
                      </td>
                      <td className="px-3 py-1 font-mono font-bold text-primary border-r border-border/30 whitespace-nowrap">{row.emp_code}</td>
                      <td className="px-3 py-1 font-medium border-r border-border/30 whitespace-nowrap">{row.emp_name}</td>
                      <td className="px-3 py-1 text-muted-foreground border-r border-border/30 whitespace-nowrap">{row.contractor}</td>
                      <td className="px-3 py-1 text-muted-foreground border-r border-border/30 whitespace-nowrap">{row.department}</td>
                      <td className="px-3 py-1 text-muted-foreground border-r border-border/30 whitespace-nowrap">{row.area}</td>
                      <td className="px-3 py-1 text-right font-mono font-semibold text-blue-600 dark:text-blue-400 border-r border-border/30 whitespace-nowrap">
                        {formatHoursMs(row.work_hours_ms)}
                      </td>
                      <td className="px-3 py-1 text-right font-mono font-semibold text-purple-600 dark:text-purple-400 whitespace-nowrap">
                        {formatHoursMs(row.total_hours_ms)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {/* Pagination Footer Docked within the Table Card */}
          {filteredRows.length > 0 && (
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
                    <SelectItem value="10">10</SelectItem>
                    <SelectItem value="20">20</SelectItem>
                    <SelectItem value="50">50</SelectItem>
                    <SelectItem value="100">100</SelectItem>
                    <SelectItem value="99999">All</SelectItem>
                  </SelectContent>
                </Select>
                <span className="text-muted-foreground font-medium ml-2">
                  Showing {filteredRows.length === 0 ? 0 : (currentPage - 1) * rowsPerPage + 1} to{" "}
                  {Math.min(currentPage * rowsPerPage, filteredRows.length)} of{" "}
                  <span className="font-semibold text-foreground">{filteredRows.length}</span> records · {fromDateStr} to {toDateStr}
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

      {/* Employee Detail Popup Dialog */}
      <Dialog open={!!detailRow} onOpenChange={() => setDetailRow(null)}>
        <DialogContent className="max-w-4xl max-h-[85vh] flex flex-col">
          <DialogHeader className="shrink-0">
            <DialogTitle className="flex items-baseline gap-3">
              <span className="font-mono text-base font-bold text-primary">{detailRow?.emp_code}</span>
              <span className="text-lg font-semibold">{detailRow?.emp_name}</span>
              <span className="text-xs px-2 py-0.5 rounded bg-muted text-muted-foreground">{detailRow?.contractor}</span>
            </DialogTitle>
            <div className="flex gap-4 pt-1 text-xs text-muted-foreground">
              <span><strong className="text-foreground">Department:</strong> {detailRow?.department}</span>
              <span><strong className="text-foreground">Area:</strong> {detailRow?.area}</span>
              <span><strong className="text-foreground">Total Work Hours:</strong> <span className="font-mono font-semibold text-blue-600 dark:text-blue-400">{detailRow ? formatHoursMs(detailRow.work_hours_ms) : "00:00"}</span></span>
              <span><strong className="text-foreground">Total Span Hours:</strong> <span className="font-mono font-semibold text-purple-600 dark:text-purple-400">{detailRow ? formatHoursMs(detailRow.total_hours_ms) : "00:00"}</span></span>
            </div>
          </DialogHeader>

          <div className="flex-1 overflow-auto mt-2 border border-border rounded-sm">
            <table className="w-full text-[13px] text-left border-collapse min-w-[850px]">
              <thead className="bg-muted/40 border-b border-border sticky top-0 backdrop-blur-sm z-10">
                <tr className="text-[11px] uppercase font-bold tracking-wider text-black dark:text-white">
                  <th className="px-3 py-2.5 text-center border-r border-border/40 w-12">#</th>
                  <th className="px-3 py-2.5 border-r border-border/40 whitespace-nowrap">Employee Code</th>
                  <th className="px-3 py-2.5 border-r border-border/40 whitespace-nowrap">Employee Name</th>
                  <th className="px-3 py-2.5 border-r border-border/40 whitespace-nowrap">Department</th>
                  <th className="px-3 py-2.5 border-r border-border/40 whitespace-nowrap">Area</th>
                  <th className="px-3 py-2.5 border-r border-border/40 text-center whitespace-nowrap">Check In</th>
                  <th className="px-3 py-2.5 border-r border-border/40 text-center whitespace-nowrap">Check Out</th>
                  <th className="px-3 py-2.5 border-r border-border/40 text-right whitespace-nowrap">Work Hours</th>
                  <th className="px-3 py-2.5 text-right whitespace-nowrap">Total Hours</th>
                </tr>
              </thead>
              <tbody>
                {(detailRow?.daily_details ?? []).length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-8 text-center text-muted-foreground text-sm">No daily records found.</td>
                  </tr>
                ) : (
                  (detailRow?.daily_details ?? []).map((d, i) => (
                    <tr key={`${d.date}_${i}`} className="border-b border-border/50 hover:bg-accent/10 transition-colors">
                      <td className="px-3 py-2 text-center text-muted-foreground text-xs border-r border-border/30 bg-muted/5">{i + 1}</td>
                      <td className="px-3 py-2 font-mono font-bold text-primary border-r border-border/30 whitespace-nowrap">{detailRow?.emp_code}</td>
                      <td className="px-3 py-2 font-medium border-r border-border/30 whitespace-nowrap">{detailRow?.emp_name}</td>
                      <td className="px-3 py-2 text-muted-foreground border-r border-border/30 whitespace-nowrap">{detailRow?.department}</td>
                      <td className="px-3 py-2 text-muted-foreground text-xs border-r border-border/30 whitespace-nowrap">{d.area}</td>
                      <td className="px-3 py-2 text-center font-mono text-xs text-emerald-600 dark:text-emerald-400 border-r border-border/30 whitespace-nowrap">{d.check_in}</td>
                      <td className="px-3 py-2 text-center font-mono text-xs text-rose-600 dark:text-rose-400 border-r border-border/30 whitespace-nowrap">{d.check_out}</td>
                      <td className="px-3 py-2 text-right font-mono font-semibold text-blue-600 dark:text-blue-400 border-r border-border/30 whitespace-nowrap">
                        {formatHoursMs(d.work_hours_ms)}
                      </td>
                      <td className="px-3 py-2 text-right font-mono font-semibold text-purple-600 dark:text-purple-400 whitespace-nowrap">
                        {formatHoursMs(d.total_hours_ms)}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </DialogContent>
      </Dialog>

      {/* Idle placeholder */}
      {generatedRows === null && !isGenerating && (
        <div className="flex-1 flex flex-col items-center justify-center text-muted-foreground gap-3 bg-card border border-dashed border-border rounded-lg">
          <BarChart2 className="w-12 h-12 opacity-20" />
          <p className="text-sm">Set your filters above and click <strong>Generate</strong> to view the working hours report.</p>
        </div>
      )}
    </div>
  );
}