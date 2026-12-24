import { createFileRoute } from "@tanstack/react-router";
import { useState, useMemo, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { reportLoadError, throwIfSaveFailed } from "@/lib/db-errors";
import { saveSalaryDetails } from "@/lib/employee-financials";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  ColumnFilterHeader,
  applyColumnFilters,
  emptyColumnFilterState,
  type ColumnFilterState,
} from "@/components/ui/column-filter";
import { toast } from "sonner";
import { fmtINR } from "@/lib/hr-utils";
import {
  BadgeIndianRupee,
  Search,
  History,
  TrendingUp,
  Edit,
  Plus,
  Loader2,
  RefreshCw,
  Users,
  Building2,
  Sparkles,
} from "lucide-react";
import bcrypt from "bcryptjs";

export const Route = createFileRoute("/hr/salary-master")({
  head: () => ({ meta: [{ title: "Salary Master · HR" }] }),
  component: SalaryMasterPage,
});

export interface EmployeeSalaryRow {
  emp_code: string;
  name: string;
  category: "staff" | "blue_collar" | "management";
  department: string;
  designation: string;
  location: string;
  fixed_salary: number;
  basic_salary: number;
  hra: number;
  medical_allowance: number;
  travel_allowance: number;
  special_allowance: number;
  epf_deduction: number;
  esi_deduction: number;
  professional_tax: number;
  advance_deduction: number;
  final_salary: number;
  effective_from: string;
  sourceTable: string;
  sourceId?: string | number;
  pan_number?: string;
  bank_name?: string;
  account_number?: string;
  ifsc_code?: string;
}

export function SalaryMasterPage() {
  const queryClient = useQueryClient();
  const [searchTerm, setSearchTerm] = useState("");
  const [colState, setColState] = useState<ColumnFilterState>(emptyColumnFilterState);

  const getColOptions = (colKey: keyof EmployeeSalaryRow) => {
    const vals = new Set<string>();
    employees.forEach((e) => {
      const v = String(e[colKey] ?? "");
      if (v) vals.add(v);
    });
    return Array.from(vals).sort();
  };

  // Pagination state
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [rowsPerPage, setRowsPerPage] = useState<number>(1000000);

  // Modal states
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [historyModalOpen, setHistoryModalOpen] = useState(false);
  const [isIncrementMode, setIsIncrementMode] = useState(false);
  const [activeEmp, setActiveEmp] = useState<EmployeeSalaryRow | null>(null);
  const [historyLogs, setHistoryLogs] = useState<any[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  // Form State for Edit / Increment
  const [formData, setFormData] = useState({
    fixed_salary: 0,
    basic_salary: 0,
    hra: 0,
    medical_allowance: 0,
    travel_allowance: 0,
    special_allowance: 0,
    epf_deduction: 0,
    esi_deduction: 0,
    professional_tax: 0,
    advance_deduction: 0,
    final_salary: 0,
    effective_from: new Date().toISOString().split("T")[0],
  });

  // Calculate live formula fields
  const handleSalaryFieldChange = (field: string, val: number | string) => {
    setFormData((prev) => {
      const next = { ...prev, [field]: val };
      
      const fixed = Number(field === "fixed_salary" ? val : next.fixed_salary) || 0;
      const medical = Number(field === "medical_allowance" ? val : next.medical_allowance) || 0;
      const travel = Number(field === "travel_allowance" ? val : next.travel_allowance) || 0;
      const epf = Number(field === "epf_deduction" ? val : next.epf_deduction) || 0;
      const esi = Number(field === "esi_deduction" ? val : next.esi_deduction) || 0;
      const pt = Number(field === "professional_tax" ? val : next.professional_tax) || 0;
      const advance = Number(field === "advance_deduction" ? val : next.advance_deduction) || 0;

      // Automatic Calculations (100% same business logic)
      const basic = parseFloat((fixed * 0.60).toFixed(2));
      const hra = parseFloat((basic * 0.40).toFixed(2));
      let special = parseFloat((fixed - (basic + hra + medical + travel)).toFixed(2));
      if (special < 0) special = 0;

      const final = parseFloat((fixed - (epf + esi + pt + advance)).toFixed(2));

      return {
        ...next,
        basic_salary: basic,
        hra,
        special_allowance: special,
        final_salary: final,
      };
    });
  };

  // Fetch all employees and their active salaries from vme_staff, blue_collar_employees, vme_management, and employee_loans
  const { data: employees = [], isLoading, refetch } = useQuery({
    queryKey: ["salary_master_all_employees"],
    queryFn: async () => {
      // 1. Fetch Staff
      const { data: staffData, error: staffErr } = await supabase
        .from("vme_staff" as any)
        .select("*")
        .order("emp_id", { ascending: true });

      // 2. Fetch Blue Collar
      const { data: bcData, error: bcErr } = await supabase
        .from("blue_collar_employees" as any)
        .select("*")
        .order("emp_id", { ascending: true });

      // 3. Fetch Management
      const { data: mgmtData, error: mgmtErr } = await supabase
        .from("vme_management" as any)
        .select("*")
        .order("emp_id", { ascending: true });

      // 4. Fetch Active Loans for advance deduction
      const { data: loansData, error: loansErr } = await supabase
        .from("employee_loans" as any)
        .select("emp_code, deduction_amount, is_freeze")
        .eq("status", "active");

      const activeLoanMap = new Map<string, number>();
      (loansData || []).forEach((l: any) => {
        const code = String(l.emp_code || "").trim().toUpperCase();
        if (!l.is_freeze) {
          activeLoanMap.set(code, (activeLoanMap.get(code) || 0) + (Number(l.deduction_amount) || 0));
        }
      });

      // 5. Fetch legacy employee_salary_details
      const { data: legacySalaries, error: salaryErr } = await supabase
        .from("employee_salary_details" as any)
        .select("*")
        .eq("is_active", true);

      // Without all five lists the pay shown would be incomplete, so do not show a partial table
      const loadErr = staffErr || bcErr || mgmtErr || loansErr || salaryErr;
      if (loadErr) {
        reportLoadError("salaries", loadErr);
        throw loadErr;
      }

      const legacySalaryMap = new Map<string, any>();
      (legacySalaries || []).forEach((s: any) => {
        const code = String(s.emp_code || "").trim().toUpperCase();
        legacySalaryMap.set(code, s);
      });

      const combined: EmployeeSalaryRow[] = [];

      // Process Staff
      (staffData || []).forEach((s: any) => {
        const rawCode = String(s.emp_id || "").trim();
        if (!rawCode) return;
        const codeUpper = rawCode.toUpperCase();
        const unpadded = !isNaN(Number(rawCode)) ? String(parseInt(rawCode, 10)) : rawCode;
        const padded = !isNaN(Number(rawCode)) ? String(parseInt(rawCode, 10)).padStart(5, "0") : rawCode;
        const legacy = legacySalaryMap.get(codeUpper) || legacySalaryMap.get(padded) || legacySalaryMap.get(unpadded);

        const advance = activeLoanMap.get(codeUpper) || activeLoanMap.get(padded) || activeLoanMap.get(unpadded) || 0;

        const fixed = Number(s.fixed_salary ?? legacy?.fixed_salary) || 0;
        const basic = Number(s.basic_salary ?? legacy?.basic_salary) || parseFloat((fixed * 0.6).toFixed(2));
        const hra = Number(s.hra ?? legacy?.hra) || parseFloat((basic * 0.4).toFixed(2));
        const medical = Number(s.medical_allowance ?? legacy?.medical_allowance) || 0;
        const travel = Number(s.travelling_allowance ?? s.travel_allowance ?? legacy?.travel_allowance) || 0;
        let special = Number(s.special_allowance ?? legacy?.special_allowance);
        if (isNaN(special) || special === null) {
          special = Math.max(0, parseFloat((fixed - (basic + hra + medical + travel)).toFixed(2)));
        }
        const epf = Number(s.epf_deduction ?? legacy?.epf_deduction) || 0;
        const esi = Number(s.esi_deduction ?? legacy?.esi_deduction) || 0;
        const pt = Number(s.professional_tax ?? legacy?.professional_tax) || 0;
        const final = Number(s.final_salary ?? legacy?.final_salary) || Math.max(0, parseFloat((fixed - (epf + esi + pt + advance)).toFixed(2)));

        combined.push({
          emp_code: padded,
          name: s.name || s.emp_name || `Employee ${padded}`,
          category: "staff",
          department: s.department || "General",
          designation: s.designation || "Staff",
          location: s.location || s.working_location || "Factory",
          fixed_salary: fixed,
          basic_salary: basic,
          hra: hra,
          medical_allowance: medical,
          travel_allowance: travel,
          special_allowance: special,
          epf_deduction: epf,
          esi_deduction: esi,
          professional_tax: pt,
          advance_deduction: advance,
          final_salary: final,
          effective_from: s.effective_from || legacy?.effective_from || "",
          sourceTable: "vme_staff",
          sourceId: s.id,
          pan_number: s.pan_number,
          bank_name: s.bank_name,
          account_number: s.account_number,
          ifsc_code: s.ifsc_code,
        });
      });

      // Process Blue Collar
      (bcData || []).forEach((b: any) => {
        const rawCode = String(b.emp_id || "").trim();
        if (!rawCode) return;
        const codeUpper = rawCode.toUpperCase();
        const legacy = legacySalaryMap.get(codeUpper);
        const advance = activeLoanMap.get(codeUpper) || 0;

        const fixed = Number(b.fixed_salary ?? b.salary ?? legacy?.fixed_salary) || 0;
        const basic = Number(b.basic_salary ?? legacy?.basic_salary) || parseFloat((fixed * 0.6).toFixed(2));
        const hra = Number(b.hra ?? legacy?.hra) || parseFloat((basic * 0.4).toFixed(2));
        const medical = Number(b.medical_allowance ?? legacy?.medical_allowance) || 0;
        const travel = Number(legacy?.travel_allowance ?? b.travelling_allowance) || 0;
        const special = Number(b.special_allowance ?? legacy?.special_allowance) || Math.max(0, parseFloat((fixed - (basic + hra + medical + travel)).toFixed(2)));
        const epf = Number(b.epf_deduction ?? legacy?.epf_deduction) || 0;
        const esi = Number(b.esi_deduction ?? legacy?.esi_deduction) || 0;
        const pt = Number(b.professional_tax ?? legacy?.professional_tax) || 0;
        const final = Number(b.final_salary ?? legacy?.final_salary) || Math.max(0, parseFloat((fixed - (epf + esi + pt + advance)).toFixed(2)));

        combined.push({
          emp_code: rawCode,
          name: b.name || b.first_name || `Worker ${rawCode}`,
          category: "blue_collar",
          department: b.department || "Production",
          designation: b.designation || "Operator",
          location: b.working_location || b.location || "Factory",
          fixed_salary: fixed,
          basic_salary: basic,
          hra: hra,
          medical_allowance: medical,
          travel_allowance: travel,
          special_allowance: special,
          epf_deduction: epf,
          esi_deduction: esi,
          professional_tax: pt,
          advance_deduction: advance,
          final_salary: final,
          effective_from: b.effective_from || legacy?.effective_from || "",
          sourceTable: "blue_collar_employees",
          sourceId: b.id,
        });
      });

      // Process Management
      (mgmtData || []).forEach((m: any) => {
        const rawCode = String(m.emp_id || "").trim();
        if (!rawCode) return;
        const codeUpper = rawCode.toUpperCase();
        const legacy = legacySalaryMap.get(codeUpper);
        const advance = activeLoanMap.get(codeUpper) || 0;

        const fixed = Number(m.fixed_salary ?? legacy?.fixed_salary) || 0;
        const basic = Number(m.basic_salary ?? legacy?.basic_salary) || parseFloat((fixed * 0.6).toFixed(2));
        const hra = Number(m.hra ?? legacy?.hra) || parseFloat((basic * 0.4).toFixed(2));
        const medical = Number(m.medical_allowance ?? legacy?.medical_allowance) || 0;
        const travel = Number(m.travel_allowance ?? legacy?.travel_allowance) || 0;
        const special = Number(m.special_allowance ?? legacy?.special_allowance) || Math.max(0, parseFloat((fixed - (basic + hra + medical + travel)).toFixed(2)));
        const epf = Number(m.epf_deduction ?? legacy?.epf_deduction) || 0;
        const esi = Number(m.esi_deduction ?? legacy?.esi_deduction) || 0;
        const pt = Number(m.professional_tax ?? legacy?.professional_tax) || 0;
        const final = Number(m.final_salary ?? legacy?.final_salary) || Math.max(0, parseFloat((fixed - (epf + esi + pt + advance)).toFixed(2)));

        combined.push({
          emp_code: rawCode,
          name: m.name || `Management ${rawCode}`,
          category: "management",
          department: m.department || "Management",
          designation: m.designation || "Executive",
          location: m.working_location || m.location || "Factory",
          fixed_salary: fixed,
          basic_salary: basic,
          hra: hra,
          medical_allowance: medical,
          travel_allowance: travel,
          special_allowance: special,
          epf_deduction: epf,
          esi_deduction: esi,
          professional_tax: pt,
          advance_deduction: advance,
          final_salary: final,
          effective_from: m.effective_from || legacy?.effective_from || "",
          sourceTable: "vme_management",
          sourceId: m.id,
        });
      });

      return combined;
    },
    staleTime: 60 * 1000,
  });

  // Extract filter dropdown options
  const departments = useMemo(() => {
    const set = new Set<string>();
    employees.forEach((e) => {
      if (e.department) set.add(e.department);
    });
    return Array.from(set).sort();
  }, [employees]);

  const locations = useMemo(() => {
    const set = new Set<string>();
    employees.forEach((e) => {
      if (e.location) set.add(e.location);
    });
    return Array.from(set).sort();
  }, [employees]);

  // Filtered dataset
  const filteredEmployees = useMemo(() => {
    const base = employees.filter((e) => {
      if (!searchTerm) return true;
      const term = searchTerm.toLowerCase();
      return (
        e.emp_code.toLowerCase().includes(term) ||
        e.name.toLowerCase().includes(term) ||
        e.department.toLowerCase().includes(term) ||
        e.designation.toLowerCase().includes(term) ||
        e.location.toLowerCase().includes(term)
      );
    });

    return applyColumnFilters(base, colState, (e, key) => String((e as any)[key] ?? ""));
  }, [employees, searchTerm, colState]);

  // Reset page when filter or search changes
  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, colState, rowsPerPage]);

  // Pagination calculation
  const totalPages = Math.max(1, Math.ceil(filteredEmployees.length / (rowsPerPage || 25)));
  const paginatedEmployees = useMemo(() => {
    if (rowsPerPage >= 1000000) return filteredEmployees;
    const start = (currentPage - 1) * rowsPerPage;
    return filteredEmployees.slice(start, start + rowsPerPage);
  }, [filteredEmployees, currentPage, rowsPerPage]);

  // KPI Calculations
  const stats = useMemo(() => {
    const totalEmployees = employees.length;
    const withSalary = employees.filter((e) => e.fixed_salary > 0);
    const totalGross = withSalary.reduce((sum, e) => sum + e.fixed_salary, 0);
    const totalNet = withSalary.reduce((sum, e) => sum + e.final_salary, 0);
    const totalBasic = withSalary.reduce((sum, e) => sum + e.basic_salary, 0);
    const avgFixed = withSalary.length > 0 ? Math.round(totalGross / withSalary.length) : 0;

    return {
      totalEmployees,
      configuredCount: withSalary.length,
      totalGross,
      totalNet,
      totalBasic,
      avgFixed,
    };
  }, [employees]);

  // Handle opening Edit Modal
  const handleOpenEdit = (emp: EmployeeSalaryRow, increment = false) => {
    setActiveEmp(emp);
    setIsIncrementMode(increment);
    setFormData({
      fixed_salary: emp.fixed_salary || 0,
      basic_salary: emp.basic_salary || 0,
      hra: emp.hra || 0,
      medical_allowance: emp.medical_allowance || 0,
      travel_allowance: emp.travel_allowance || 0,
      special_allowance: emp.special_allowance || 0,
      epf_deduction: emp.epf_deduction || 0,
      esi_deduction: emp.esi_deduction || 0,
      professional_tax: emp.professional_tax || 0,
      advance_deduction: emp.advance_deduction || 0,
      final_salary: emp.final_salary || 0,
      effective_from: emp.effective_from || new Date().toISOString().split("T")[0],
    });
    setEditModalOpen(true);
  };

  // Handle opening Revision History Modal
  const handleOpenHistory = async (emp: EmployeeSalaryRow) => {
    setActiveEmp(emp);
    setHistoryModalOpen(true);
    setLoadingHistory(true);
    try {
      const { data, error } = await supabase
        .from("employee_salary_details" as any)
        .select("*")
        .eq("emp_code", emp.emp_code)
        .order("created_at", { ascending: false });
      if (error) throw error;

      setHistoryLogs(data || []);
    } catch (e) {
      console.error(e);
      toast.error("Failed to load history");
    } finally {
      setLoadingHistory(false);
    }
  };

  // Save Mutation
  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!activeEmp) return;
      const empCode = activeEmp.emp_code;
      const unpadded = !isNaN(Number(empCode)) ? String(parseInt(empCode, 10)) : empCode;
      const padded = !isNaN(Number(empCode)) ? String(parseInt(empCode, 10)).padStart(5, "0") : empCode;

      // 1. Ensure employee_code exists
      const { data: existingCode, error: codeErr } = await supabase
        .from("employee_code" as any)
        .select("emp_code")
        .eq("emp_code", empCode)
        .maybeSingle();

      throwIfSaveFailed({ error: codeErr }, "the employee code");

      if (!existingCode) {
        const salt = bcrypt.genSaltSync(10);
        const hashedPassword = bcrypt.hashSync(empCode, salt);
        throwIfSaveFailed(
          await supabase
            .from("employee_code" as any)
            .insert({ emp_code: empCode, password: hashedPassword }),
          "the employee code"
        );
      }

      // 2. Prepare Payload for Primary Table
      const vmeStaffPayload: any = {
        fixed_salary: Number(formData.fixed_salary) || 0,
        basic_salary: Number(formData.basic_salary) || 0,
        hra: Number(formData.hra) || 0,
        medical_allowance: Number(formData.medical_allowance) || 0,
        travelling_allowance: Number(formData.travel_allowance) || 0,
        special_allowance: Number(formData.special_allowance) || 0,
        epf_deduction: Number(formData.epf_deduction) || 0,
        esi_deduction: Number(formData.esi_deduction) || 0,
        professional_tax: Number(formData.professional_tax) || 0,
        final_salary: Number(formData.final_salary) || 0,
        gross_salary: Number(formData.fixed_salary) || 0,
        effective_from: formData.effective_from || new Date().toISOString().split("T")[0],
      };

      if (activeEmp.sourceTable === "vme_staff" || activeEmp.category === "staff") {
        const { data: staffRow, error: staffRowErr } = (await supabase
          .from("vme_staff" as any)
          .select("id")
          .or(`emp_id.eq.${empCode},emp_id.eq.${unpadded},emp_id.eq.${padded}`)
          .maybeSingle()) as { data: any; error: any };
        throwIfSaveFailed({ error: staffRowErr }, "the staff salary");

        const saved = staffRow?.id
          ? await supabase.from("vme_staff" as any).update(vmeStaffPayload).eq("id", staffRow.id)
          : await supabase.from("vme_staff" as any).insert({
              emp_id: padded,
              name: activeEmp.name,
              status: "Active",
              ...vmeStaffPayload,
            });
        throwIfSaveFailed(saved, "the staff salary");
      } else if (activeEmp.sourceTable === "blue_collar_employees") {
        const saved = await supabase
          .from("blue_collar_employees" as any)
          .update({
            fixed_salary: Number(formData.fixed_salary) || 0,
            basic_salary: Number(formData.basic_salary) || 0,
            hra: Number(formData.hra) || 0,
            medical_allowance: Number(formData.medical_allowance) || 0,
            travelling_allowance: Number(formData.travel_allowance) || 0,
            special_allowance: Number(formData.special_allowance) || 0,
            epf_deduction: Number(formData.epf_deduction) || 0,
            esi_deduction: Number(formData.esi_deduction) || 0,
            professional_tax: Number(formData.professional_tax) || 0,
            final_salary: Number(formData.final_salary) || 0,
            effective_from: formData.effective_from || new Date().toISOString().split("T")[0],
          })
          .eq("emp_id", activeEmp.emp_code)
          .select("id");
        throwIfSaveFailed(saved, "the blue-collar salary");
        if (!saved.data?.length) throw new Error(`Could not save the salary: employee ${activeEmp.emp_code} was not found.`);
      }
      // Management pay is not written to vme_management: every signed-in user can read that table.

      // 3. Salary record and history (employee_salary_details)
      await saveSalaryDetails(empCode, formData, isIncrementMode);
    },
    onSuccess: () => {
      toast.success(
        isIncrementMode
          ? `Increment recorded for ${activeEmp?.name} (${activeEmp?.emp_code})`
          : `Salary details updated for ${activeEmp?.name}`
      );
      setEditModalOpen(false);
      queryClient.invalidateQueries({ queryKey: ["salary_master_all_employees"] });
    },
    onError: (err: any) => {
      console.error(err);
      toast.error(err?.message || "Failed to save salary details");
    },
  });

  return (
    <div className="flex flex-col h-[calc(100vh-56px)] bg-background text-foreground overflow-hidden">
      <div className="p-2.5 sm:p-3 flex flex-col flex-1 min-h-0 gap-2 overflow-hidden">
        {/* Filter & Search Bar */}
        <div className="bg-card border border-border rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2 shadow-2xs shrink-0">
          <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[280px]">
            {/* Search Input */}
            <div data-tour="salary-search" className="relative flex-1 min-w-[220px] max-w-sm">
              <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                placeholder="Search by Emp Code, Name, Role..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-8 h-8 text-xs bg-background"
              />
            </div>

            {/* Compact Refresh Button */}
            <Button
              variant="outline"
              size="sm"
              className="gap-1.5 text-xs h-8 px-3 cursor-pointer"
              onClick={() => refetch()}
              disabled={isLoading}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? "animate-spin" : ""}`} />
              Refresh
            </Button>
          </div>
        </div>

        {/* Master Salary Table Container with Integrated Pagination */}
        <div data-tour="salary-table" className="border border-border rounded-lg bg-card shadow-2xs overflow-hidden flex-1 min-h-0 flex flex-col">
          <div className="overflow-auto flex-1 min-h-0 relative">
            <Table className="text-xs">
              <TableHeader className="bg-muted sticky top-0 z-20 border-b shadow-2xs [&_th]:h-8 [&_th]:py-1 [&_th]:px-2.5">
              <TableRow className="text-black dark:text-white uppercase font-bold text-[11px] tracking-wider">
                <TableHead className="w-[50px] min-w-[50px] text-center font-bold sticky left-0 z-30 bg-muted text-black dark:text-white">S.No</TableHead>
                <TableHead className="w-[100px] min-w-[100px] font-bold sticky left-[50px] z-30 bg-muted text-black dark:text-white">
                  <ColumnFilterHeader label="EMP CODE" columnKey="emp_code" options={getColOptions("emp_code")} state={colState} onChange={setColState} />
                </TableHead>
                <TableHead className="min-w-[180px] font-bold sticky left-[150px] z-30 bg-muted text-black dark:text-white">
                  <ColumnFilterHeader label="EMPLOYEE NAME" columnKey="name" options={getColOptions("name")} state={colState} onChange={setColState} />
                </TableHead>
                <TableHead className="min-w-[120px] font-bold text-black dark:text-white">
                  <ColumnFilterHeader label="CATEGORY" columnKey="category" options={getColOptions("category")} state={colState} onChange={setColState} />
                </TableHead>
                <TableHead className="min-w-[140px] font-bold text-black dark:text-white">
                  <ColumnFilterHeader label="DEPARTMENT" columnKey="department" options={getColOptions("department")} state={colState} onChange={setColState} />
                </TableHead>
                <TableHead className="min-w-[150px] font-bold text-black dark:text-white">
                  <ColumnFilterHeader label="DESIGNATION" columnKey="designation" options={getColOptions("designation")} state={colState} onChange={setColState} />
                </TableHead>
                <TableHead className="min-w-[120px] font-bold text-black dark:text-white">
                  <ColumnFilterHeader label="LOCATION" columnKey="location" options={getColOptions("location")} state={colState} onChange={setColState} />
                </TableHead>
                <TableHead className="text-right font-bold min-w-[110px] bg-primary/5 text-black dark:text-white">FIXED GROSS</TableHead>
                <TableHead className="text-right font-bold min-w-[100px] text-black dark:text-white">BASIC (60%)</TableHead>
                <TableHead className="text-right font-bold min-w-[100px] text-black dark:text-white">HRA (40%)</TableHead>
                <TableHead className="text-right font-bold min-w-[110px] text-black dark:text-white">MED. ALLOWANCE</TableHead>
                <TableHead className="text-right font-bold min-w-[110px] text-black dark:text-white">TRAVEL ALLOWANCE</TableHead>
                <TableHead className="text-right font-bold min-w-[120px] text-black dark:text-white">SPECIAL ALLOWANCE</TableHead>
                <TableHead className="text-right font-bold min-w-[100px] text-black dark:text-white">EPF DEDUCTION</TableHead>
                <TableHead className="text-right font-bold min-w-[100px] text-black dark:text-white">ESI DEDUCTION</TableHead>
                <TableHead className="text-right font-bold min-w-[95px] text-black dark:text-white">PROF. TAX</TableHead>
                <TableHead className="text-right font-bold min-w-[110px] text-black dark:text-white">ADVANCE / LOAN</TableHead>
                <TableHead className="text-right font-bold min-w-[110px] bg-emerald-500/10 text-black dark:text-white">NET SALARY</TableHead>
                <TableHead className="min-w-[110px] font-bold text-center text-black dark:text-white">EFFECTIVE FROM</TableHead>
                <TableHead className="text-center font-bold min-w-[140px] text-black dark:text-white">ACTIONS</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={20} className="h-40 text-center text-muted-foreground">
                    <div className="flex flex-col items-center justify-center gap-2">
                      <Loader2 className="w-6 h-6 animate-spin text-primary" />
                      <span>Loading Salary Master data...</span>
                    </div>
                  </TableCell>
                </TableRow>
              ) : filteredEmployees.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={20} className="h-32 text-center text-muted-foreground">
                    No matching employee records found.
                  </TableCell>
                </TableRow>
              ) : (
                paginatedEmployees.map((emp, idx) => {
                  const serialNo =
                    (currentPage - 1) * (rowsPerPage >= 1000000 ? 0 : rowsPerPage) + idx + 1;

                  return (
                    <TableRow key={emp.emp_code} className="hover:bg-muted/30 transition-colors group [&_td]:py-1 [&_td]:px-2.5">
                      <TableCell className="sticky left-0 z-10 bg-card group-hover:bg-muted text-center text-muted-foreground font-mono w-[50px] min-w-[50px]">
                        {serialNo}
                      </TableCell>
                      <TableCell className="sticky left-[50px] z-10 bg-card group-hover:bg-muted font-mono font-bold text-primary w-[90px] min-w-[90px]">
                        {emp.emp_code}
                      </TableCell>
                      <TableCell className="sticky left-[140px] z-10 bg-card group-hover:bg-muted min-w-[180px]">
                        <div className="font-medium text-foreground">{emp.name}</div>
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant="outline"
                          className={
                            emp.category === "staff"
                              ? "bg-blue-500/10 text-blue-600 border-blue-200"
                              : emp.category === "blue_collar"
                              ? "bg-amber-500/10 text-amber-600 border-amber-200"
                              : "bg-purple-500/10 text-purple-600 border-purple-200"
                          }
                        >
                          {emp.category === "staff"
                            ? "Staff"
                            : emp.category === "blue_collar"
                            ? "Blue Collar"
                            : "Management"}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-muted-foreground">{emp.department}</TableCell>
                      <TableCell className="text-muted-foreground">{emp.designation || "—"}</TableCell>
                      <TableCell className="text-muted-foreground">{emp.location}</TableCell>
                      
                      {/* Fixed Salary */}
                      <TableCell className="text-right font-mono font-bold bg-primary/5 text-foreground">
                        {fmtINR(emp.fixed_salary)}
                      </TableCell>
                      
                      {/* Basic (60%) */}
                      <TableCell className="text-right font-mono text-muted-foreground">
                        {fmtINR(emp.basic_salary)}
                      </TableCell>

                      {/* HRA (40%) */}
                      <TableCell className="text-right font-mono text-muted-foreground">
                        {fmtINR(emp.hra)}
                      </TableCell>

                      {/* Medical Allowance */}
                      <TableCell className="text-right font-mono text-muted-foreground">
                        {fmtINR(emp.medical_allowance)}
                      </TableCell>

                      {/* Travel Allowance */}
                      <TableCell className="text-right font-mono text-muted-foreground">
                        {fmtINR(emp.travel_allowance)}
                      </TableCell>

                      {/* Special Allowance */}
                      <TableCell className="text-right font-mono text-muted-foreground">
                        {fmtINR(emp.special_allowance)}
                      </TableCell>

                      {/* EPF Deduction */}
                      <TableCell className="text-right font-mono text-red-600">
                        {fmtINR(emp.epf_deduction)}
                      </TableCell>

                      {/* ESI Deduction */}
                      <TableCell className="text-right font-mono text-red-600">
                        {fmtINR(emp.esi_deduction)}
                      </TableCell>

                      {/* Professional Tax */}
                      <TableCell className="text-right font-mono text-red-600">
                        {fmtINR(emp.professional_tax)}
                      </TableCell>

                      {/* Loan / Advance Deduction */}
                      <TableCell className="text-right font-mono text-red-600">
                        {fmtINR(emp.advance_deduction)}
                      </TableCell>

                      {/* Net Salary */}
                      <TableCell className="text-right font-mono font-bold bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                        {fmtINR(emp.final_salary)}
                      </TableCell>

                      {/* Effective Date */}
                      <TableCell className="text-center font-mono text-muted-foreground">
                        {emp.effective_from || "—"}
                      </TableCell>

                      {/* Row Actions */}
                      <TableCell className="text-center">
                        <div className="flex items-center justify-center gap-1">
                          <TooltipProvider>
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  className="h-6 px-2 text-[11px] gap-1 cursor-pointer"
                                  onClick={() => handleOpenEdit(emp, false)}
                                >
                                  <Edit className="w-3 h-3 text-primary" />
                                  Edit
                                </Button>
                              </TooltipTrigger>
                              <TooltipContent>Edit active salary components</TooltipContent>
                            </Tooltip>
                          </TooltipProvider>

                          <TooltipProvider>
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  className="h-6 px-2 text-[11px] gap-1 text-emerald-600 hover:text-emerald-700 cursor-pointer"
                                  onClick={() => handleOpenEdit(emp, true)}
                                >
                                  <Plus className="w-3 h-3 text-emerald-600" />
                                  Increment
                                </Button>
                              </TooltipTrigger>
                              <TooltipContent>Apply salary increment with effective date</TooltipContent>
                            </Tooltip>
                          </TooltipProvider>

                          <TooltipProvider>
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="h-6 w-6 p-0 text-muted-foreground hover:text-foreground cursor-pointer"
                                  onClick={() => handleOpenHistory(emp)}
                                >
                                  <History className="w-3.5 h-3.5" />
                                </Button>
                              </TooltipTrigger>
                              <TooltipContent>View revision logs</TooltipContent>
                            </Tooltip>
                          </TooltipProvider>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
            </Table>
          </div>

          {/* Pagination Controls - Integrated within Table Card */}
          {filteredEmployees.length > 0 && (
            <div style={{ display: "none" }} className="flex flex-wrap items-center justify-between gap-3 px-3 py-1.5 border-t border-border bg-card text-xs shrink-0">
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-1.5">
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
                      <SelectItem value="25">25</SelectItem>
                      <SelectItem value="50">50</SelectItem>
                      <SelectItem value="100">100</SelectItem>
                      <SelectItem value="500">500</SelectItem>
                      <SelectItem value="1000000">All</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <span className="text-xs text-muted-foreground font-medium border-l border-border/60 pl-3">
                  Showing <strong className="text-foreground font-semibold">{filteredEmployees.length === 0 ? 0 : (currentPage - 1) * (rowsPerPage >= 1000000 ? 0 : rowsPerPage) + 1}</strong> to{" "}
                  <strong className="text-foreground font-semibold">{rowsPerPage >= 1000000 ? filteredEmployees.length : Math.min(currentPage * rowsPerPage, filteredEmployees.length)}</strong> of{" "}
                  <strong className="text-foreground font-semibold">{filteredEmployees.length}</strong> entries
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
                    className="h-7 px-2.5 text-xs cursor-pointer"
                    disabled={currentPage <= 1}
                    onClick={() => setCurrentPage((p) => p - 1)}
                  >
                    Prev
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-7 px-2.5 text-xs cursor-pointer"
                    disabled={currentPage >= totalPages}
                    onClick={() => setCurrentPage((p) => p + 1)}
                  >
                    Next
                  </Button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Edit / Increment Salary Modal */}
      <Dialog open={editModalOpen} onOpenChange={setEditModalOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] flex flex-col">
          <DialogHeader>
            <div className="flex items-center justify-between pr-6">
              <DialogTitle className="text-base font-bold flex items-center gap-2">
                {isIncrementMode ? (
                  <>
                    <Sparkles className="w-4 h-4 text-emerald-600" />
                    Salary Increment — {activeEmp?.name} ({activeEmp?.emp_code})
                  </>
                ) : (
                  <>
                    <Edit className="w-4 h-4 text-primary" />
                    Edit Salary Structure — {activeEmp?.name} ({activeEmp?.emp_code})
                  </>
                )}
              </DialogTitle>
              <Badge variant="outline" className="text-[10px] uppercase">
                {activeEmp?.department} · {activeEmp?.designation}
              </Badge>
            </div>
            <DialogDescription className="text-xs">
              {isIncrementMode
                ? "Record a salary increment. The previous salary structure will be preserved in the revision history."
                : "Modify the active salary components. Automated formulas will recompute Basic, HRA, and Net Salary."}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2 text-xs overflow-y-auto pr-1 flex-1">
            {/* Effective Date & Gross Salary */}
            <div className="grid grid-cols-2 gap-4 p-3 bg-muted/20 border rounded-lg">
              <div>
                <Label className="text-xs font-bold block mb-1">EFFECTIVE FROM DATE</Label>
                <Input
                  type="date"
                  value={formData.effective_from}
                  onChange={(e) => handleSalaryFieldChange("effective_from", e.target.value)}
                  className="h-8 text-xs bg-background"
                />
              </div>
              <div>
                <Label className="text-xs font-bold text-primary block mb-1">
                  {isIncrementMode ? "NEW FIXED SALARY (GROSS)" : "FIXED SALARY (GROSS)"}
                </Label>
                <Input
                  type="number"
                  value={formData.fixed_salary || ""}
                  onChange={(e) => handleSalaryFieldChange("fixed_salary", e.target.value)}
                  placeholder="e.g. 45000"
                  className="h-8 text-xs font-mono font-bold bg-background text-primary"
                />
              </div>
            </div>

            {/* Earnings Breakdown */}
            <div className="p-3 border rounded-lg space-y-3 bg-card">
              <div className="font-bold text-[11px] text-muted-foreground uppercase tracking-wider flex items-center gap-1.5">
                <BadgeIndianRupee className="w-3.5 h-3.5" />
                Earnings Components (Auto-Calculated)
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <Label className="text-[11px] font-medium text-muted-foreground">Basic Salary (60%)</Label>
                  <Input
                    type="number"
                    value={formData.basic_salary}
                    disabled
                    className="h-8 text-xs font-mono bg-muted/50 cursor-not-allowed"
                  />
                </div>
                <div>
                  <Label className="text-[11px] font-medium text-muted-foreground">HRA (40% of Basic)</Label>
                  <Input
                    type="number"
                    value={formData.hra}
                    disabled
                    className="h-8 text-xs font-mono bg-muted/50 cursor-not-allowed"
                  />
                </div>
                <div>
                  <Label className="text-[11px] font-medium text-muted-foreground">Special Allowance (Bal)</Label>
                  <Input
                    type="number"
                    value={formData.special_allowance}
                    disabled
                    className="h-8 text-xs font-mono bg-muted/50 cursor-not-allowed"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-1">
                <div>
                  <Label className="text-[11px] font-medium">Medical Allowance</Label>
                  <Input
                    type="number"
                    value={formData.medical_allowance || ""}
                    onChange={(e) => handleSalaryFieldChange("medical_allowance", e.target.value)}
                    placeholder="1250"
                    className="h-8 text-xs font-mono"
                  />
                </div>
                <div>
                  <Label className="text-[11px] font-medium">Travel Allowance</Label>
                  <Input
                    type="number"
                    value={formData.travel_allowance || ""}
                    onChange={(e) => handleSalaryFieldChange("travel_allowance", e.target.value)}
                    placeholder="800"
                    className="h-8 text-xs font-mono"
                  />
                </div>
              </div>
            </div>

            {/* Deductions Breakdown */}
            <div className="p-3 border rounded-lg space-y-3 bg-red-500/[0.02] border-red-200/40">
              <div className="font-bold text-[11px] text-red-600 uppercase tracking-wider">
                Monthly Deductions
              </div>

              <div className="grid grid-cols-4 gap-3">
                <div>
                  <Label className="text-[11px] font-medium">EPF Deduction</Label>
                  <Input
                    type="number"
                    value={formData.epf_deduction || ""}
                    onChange={(e) => handleSalaryFieldChange("epf_deduction", e.target.value)}
                    placeholder="0"
                    className="h-8 text-xs font-mono"
                  />
                </div>
                <div>
                  <Label className="text-[11px] font-medium">ESI Deduction</Label>
                  <Input
                    type="number"
                    value={formData.esi_deduction || ""}
                    onChange={(e) => handleSalaryFieldChange("esi_deduction", e.target.value)}
                    placeholder="0"
                    className="h-8 text-xs font-mono"
                  />
                </div>
                <div>
                  <Label className="text-[11px] font-medium">Prof. Tax (PT)</Label>
                  <Input
                    type="number"
                    value={formData.professional_tax || ""}
                    onChange={(e) => handleSalaryFieldChange("professional_tax", e.target.value)}
                    placeholder="0"
                    className="h-8 text-xs font-mono"
                  />
                </div>
                <div>
                  <Label className="text-[11px] font-medium text-muted-foreground">Loan / Advance</Label>
                  <Input
                    type="number"
                    value={formData.advance_deduction}
                    disabled
                    className="h-8 text-xs font-mono bg-muted/50 cursor-not-allowed"
                  />
                </div>
              </div>
            </div>

            {/* Net Salary Summary Banner */}
            <div className="p-3.5 bg-emerald-500/10 border border-emerald-500/30 rounded-lg flex items-center justify-between">
              <div>
                <div className="text-[11px] font-bold text-emerald-800 dark:text-emerald-300">ESTIMATED NET SALARY</div>
                <div className="text-[10px] text-muted-foreground">Fixed Gross - Total Deductions</div>
              </div>
              <div className="text-lg font-mono font-bold text-emerald-600 dark:text-emerald-400">
                {fmtINR(formData.final_salary)}
              </div>
            </div>
          </div>

          <DialogFooter className="border-t pt-3 flex items-center justify-between">
            <Button variant="ghost" size="sm" onClick={() => setEditModalOpen(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              className="gap-1.5"
              onClick={() => saveMutation.mutate()}
              disabled={saveMutation.isPending}
            >
              {saveMutation.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              {isIncrementMode ? "Save Increment" : "Update Salary"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Salary Revision History Dialog */}
      <Dialog open={historyModalOpen} onOpenChange={setHistoryModalOpen}>
        <DialogContent className="max-w-xl max-h-[85vh] flex flex-col">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <History className="w-4 h-4 text-primary" />
              Salary Revision History — {activeEmp?.name} ({activeEmp?.emp_code})
            </DialogTitle>
            <DialogDescription className="text-xs">
              Audit trail of all previous salary structures and increments recorded for this employee.
            </DialogDescription>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto py-2 text-xs">
            {loadingHistory ? (
              <div className="flex items-center justify-center p-8 text-muted-foreground">
                <Loader2 className="w-5 h-5 animate-spin mr-2" /> Loading history logs...
              </div>
            ) : historyLogs.length === 0 ? (
              <div className="p-6 text-center text-muted-foreground bg-muted/20 rounded-lg border border-dashed">
                No past revision history recorded yet for this employee.
              </div>
            ) : (
              <div className="space-y-3">
                {historyLogs.map((log, index) => (
                  <div
                    key={log.id || index}
                    className={`p-3 border rounded-lg space-y-1.5 ${
                      log.is_active ? "bg-emerald-500/[0.04] border-emerald-500/30" : "bg-card"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-foreground">
                          {fmtINR(log.fixed_salary)}
                        </span>
                        {log.is_active && (
                          <Badge className="bg-emerald-500 text-white text-[9px] h-4">Active</Badge>
                        )}
                      </div>
                      <span className="text-[11px] font-mono text-muted-foreground">
                        Effective: {log.effective_from || "—"}
                      </span>
                    </div>

                    <div className="grid grid-cols-4 gap-2 text-[11px] text-muted-foreground pt-1 border-t">
                      <div>Basic: <span className="font-mono text-foreground">{fmtINR(log.basic_salary)}</span></div>
                      <div>HRA: <span className="font-mono text-foreground">{fmtINR(log.hra)}</span></div>
                      <div>Net: <span className="font-mono font-bold text-emerald-600">{fmtINR(log.final_salary)}</span></div>
                      <div>PT/EPF: <span className="font-mono text-red-600">{fmtINR((log.epf_deduction || 0) + (log.professional_tax || 0))}</span></div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <DialogFooter className="border-t pt-2">
            <Button variant="outline" size="sm" onClick={() => setHistoryModalOpen(false)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
