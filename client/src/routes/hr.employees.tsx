import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import React, { useState, useMemo } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import {
  User,
  Building2,
  Briefcase,
  Calendar,
  Phone,
  Mail,
  MapPin,
  CreditCard,
  DollarSign,
  GraduationCap,
  Award,
  ShieldAlert,
  Clock,
  Sparkles,
  Plus,
  Pencil,
  Layers,
  HeartPulse,
  UserCheck,
  CheckCircle2,
  Copy,
  FolderOpen,
  KeyRound,
  Eye,
  EyeOff,
  X,
  Info,
  RefreshCw,
  Check,
  Search,
  AlertCircle,
  ArrowLeft,
  FileSpreadsheet,
} from "lucide-react";
import bcrypt from "bcryptjs";
import { BulkEmployeeImportModal, type EmployeeCategory } from "@/components/hr/BulkEmployeeImportModal";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import {
  fetchVendorEmployees,
  fetchVendorDepartments,
  fetchVendorLocations,
  fetchVendorAreas,
  createVendorEmployee,
  updateVendorEmployee,
  clearAttendanceApiCache,
} from "@/lib/attendance-api";
import { MASTER_UNIQUE_DESIGNATIONS } from "@/components/hr/PositionView";
import { MASTER_UNIQUE_DEPARTMENTS } from "@/lib/nmr-auth";
import { VendorAttendanceTable } from "@/components/hr/VendorAttendanceTable";
import { EmployeeFinancialsModal } from "@/components/hr/EmployeeFinancialsModal";
import { supabase } from "@/integrations/supabase/client";
import { useDatabaseEmployees, getDatabaseEmployee, type DatabaseEmployee } from "@/lib/db-employees";
import { setEmployeeStatus } from "@/lib/hr-status";
import { clearInactivityCache } from "@/lib/attendance-inactivity";

export const Route = createFileRoute("/hr/employees")({
  head: () => ({ meta: [{ title: "Employee · HR" }] }),
  component: EmployeesPage,
});

interface FormEmployee {
  emp_code: string;
  first_name: string;
  category: "staff" | "blue_collar" | "management" | "subcontractor" | "";
  department?: string;
  department_id?: string;
  designation?: string;
  designation_id?: string;
  location?: string;
  location_id?: string;
  status?: string;
  sourceTable?: "vme_staff" | "blue_collar_employees" | "vme_management" | "subcontractor_labour";

  // Personal / Identity Details
  dob?: string;
  age?: string | number;
  doj?: string;
  mobile?: string;
  aadhar_number?: string;
  pan_number?: string;
  uan_number?: string;
  epf_number?: string;
  esi_number?: string;
  blood_group?: string;
  father_name?: string;
  marital_status?: string;
  marriage_date?: string;
  gender?: string;

  // Uniform sizes (Staff)
  shirt_size?: string;
  pant_size?: string;
  shoe_size?: string;

  // Emergency Details
  emergency_contact_phone?: string;
  emergency_contact_name?: string;
  emergency_contact_relation?: string;

  // Address & Contact
  present_address?: string;
  permanent_address?: string;
  email?: string;
  languages_known?: string;

  // Educational Qualification
  education?: string;
  education_year?: string;

  // Experience Details
  previous_exp_years?: number | string;
  previous_company?: string;
  last_exp_years?: number | string;
  vme_experience?: string;
  total_experience_years?: number | string;

  // Bank Details
  bank_name?: string;
  account_number?: string;
  branch?: string;
  ifsc_code?: string;
  bio_data_form?: string;

  // Relieving & Service (Staff)
  date_of_relieving?: string;

  // Fixed Salary Details (Staff & Blue collar)
  fixed_salary?: number | string;
  basic_salary?: number | string;
  hra?: number | string;
  medical_allowance?: number | string;
  travelling_allowance?: number | string;
  special_allowance?: number | string;
  overtime_rate_per_hour?: number | string;
  professional_tax?: number | string;
  gross_salary?: number | string;

  // Subcontractor specific
  contractor?: string;
  subcontractor_name?: string;
  subcontractor_code?: string;
  bill_type?: string;
  per_month_salary?: number | string;
  per_day_salary?: number | string;
  per_hour_salary?: number | string;

  // ESS Portal Credentials
  password?: string;
}

const defaultFormState: FormEmployee = {
  emp_code: "",
  first_name: "",
  category: "",
  department: "",
  department_id: "",
  designation: "",
  designation_id: "",
  location: "",
  location_id: "",
  status: "Active",
  dob: "",
  age: "",
  doj: new Date().toISOString().slice(0, 10),
  mobile: "",
  aadhar_number: "",
  pan_number: "",
  uan_number: "",
  epf_number: "",
  esi_number: "",
  blood_group: "",
  father_name: "",
  marital_status: "Single",
  marriage_date: "",
  gender: "Male",
  shirt_size: "",
  pant_size: "",
  shoe_size: "",
  emergency_contact_phone: "",
  emergency_contact_name: "",
  emergency_contact_relation: "",
  present_address: "",
  permanent_address: "",
  email: "",
  languages_known: "",
  education: "",
  education_year: "",
  previous_exp_years: "",
  previous_company: "",
  last_exp_years: "",
  vme_experience: "",
  total_experience_years: "",
  bank_name: "",
  account_number: "",
  branch: "",
  ifsc_code: "",
  bio_data_form: "",
  date_of_relieving: "",
  fixed_salary: "",
  basic_salary: "",
  hra: "",
  medical_allowance: "",
  travelling_allowance: "",
  special_allowance: "",
  overtime_rate_per_hour: "",
  professional_tax: "",
  gross_salary: "",
  contractor: "",
  subcontractor_name: "",
  subcontractor_code: "",
  bill_type: "",
  per_month_salary: "",
  per_day_salary: "",
  per_hour_salary: "",
  password: "",
};

interface ToggleSelectItemProps {
  value: string;
  currentValue?: string;
  onValueChange: (val: string) => void;
  children: React.ReactNode;
  className?: string;
}

function ToggleSelectItem({ value, currentValue, onValueChange, children, className }: ToggleSelectItemProps) {
  const handleToggle = () => {
    if (currentValue === value) {
      onValueChange("");
    }
  };

  return (
    <SelectItem
      value={value}
      className={className}
      onPointerUp={handleToggle}
      onKeyDown={(e) => {
        if ((e.key === "Enter" || e.key === " ") && currentValue === value) {
          handleToggle();
        }
      }}
    >
      {children}
    </SelectItem>
  );
}

// Fallback master locations
const FALLBACK_MASTER_LOCATIONS = [
  { code: "L001", name: "Factory" },
  { code: "L002", name: "KPR" },
  { code: "L003", name: "GBL" },
  { code: "L004", name: "Apollo" },
  { code: "L005", name: "MD House" },
  { code: "L006", name: "SNU" },
  { code: "L007", name: "Mogappair" },
  { code: "L008", name: "Special Products" },
  { code: "L009", name: "Head Office" },
];

// Age calculation helper
function calculateAge(dobString: string): string {
  if (!dobString) return "";
  const dob = new Date(dobString);
  if (isNaN(dob.getTime())) return "";
  const today = new Date();
  let age = today.getFullYear() - dob.getFullYear();
  const m = today.getMonth() - dob.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < dob.getDate())) {
    age--;
  }
  return age >= 0 ? String(age) : "";
}

// Total Exp calculation helper
function calculateTotalExp(prevExp?: number | string, lastExp?: number | string): string {
  const p = Number(prevExp) || 0;
  const l = Number(lastExp) || 0;
  const total = p + l;
  return total > 0 ? String(parseFloat(total.toFixed(2))) : "";
}

function EmployeesPage() {
  const qc = useQueryClient();

  // Unified employee map for fast lookups
  const { data: dbEmployeesMap } = useDatabaseEmployees();

  // 1. Fetch Master Departments from DB & Master List
  const { data: dbDepartments = [] } = useQuery({
    queryKey: ["db_departments_for_dropdown"],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("departments")
        .select("*")
        .order("id", { ascending: true });
      if (error) {
        console.warn("Could not query departments table, using fallbacks:", error);
        return [];
      }
      return data || [];
    },
  });

  const departmentOptions = useMemo(() => {
    const list: { code: string; name: string }[] = [];
    const seenNames = new Set<string>();

    (dbDepartments || []).forEach((d: any, idx: number) => {
      const name = String(d.department_name || d.dept_name || d.name || "").trim();
      const code = String(d.department_id || d.dept_code || `D${String(idx + 1).padStart(3, "0")}`).trim();
      if (name && !seenNames.has(name.toLowerCase())) {
        seenNames.add(name.toLowerCase());
        list.push({ code, name });
      }
    });

    (MASTER_UNIQUE_DEPARTMENTS || []).forEach((deptName: string, idx: number) => {
      const name = deptName.trim();
      if (name && !seenNames.has(name.toLowerCase())) {
        seenNames.add(name.toLowerCase());
        const code = `D${String(list.length + 1).padStart(3, "0")}`;
        list.push({ code, name });
      }
    });

    return list.sort((a, b) => a.name.localeCompare(b.name));
  }, [dbDepartments]);

  // 2. Fetch Master Designations from DB & Master List
  const { data: dbDesignations = [] } = useQuery({
    queryKey: ["db_designations_for_dropdown"],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("designations")
        .select("*")
        .order("id", { ascending: true });
      if (error) {
        console.warn("Could not query designations table, using fallbacks:", error);
        return [];
      }
      return data || [];
    },
  });

  const designationOptions = useMemo(() => {
    const list: { code: string; name: string }[] = [];
    const seenNames = new Set<string>();

    (dbDesignations || []).forEach((d: any, idx: number) => {
      const name = String(d.designation_name || d.position_name || d.name || "").trim();
      const code = String(d.designation_id || d.position_code || `P${String(idx + 1).padStart(3, "0")}`).trim();
      if (name && !seenNames.has(name.toLowerCase())) {
        seenNames.add(name.toLowerCase());
        list.push({ code, name });
      }
    });

    (MASTER_UNIQUE_DESIGNATIONS || []).forEach((p: any, idx: number) => {
      const name = String(p.position_name || p.name || "").trim();
      const code = String(p.position_code || `P${String(idx + 1).padStart(3, "0")}`).trim();
      if (name && !seenNames.has(name.toLowerCase())) {
        seenNames.add(name.toLowerCase());
        list.push({ code, name });
      }
    });

    return list.sort((a, b) => a.name.localeCompare(b.name));
  }, [dbDesignations]);

  // 3. Fetch Master Locations exclusively from Biometric Machine API (EasyTimePro)
  const { data: vendorLocations = [] } = useQuery({
    queryKey: ["vendor_locations_for_dropdown"],
    queryFn: async () => fetchVendorLocations(1000),
  });

  const locationOptions = useMemo(() => {
    const list: { code: string; name: string }[] = [];
    const seenNames = new Set<string>();

    const vLocs = Array.isArray(vendorLocations)
      ? vendorLocations
      : Array.isArray((vendorLocations as any)?.data)
        ? (vendorLocations as any).data
        : Array.isArray((vendorLocations as any)?.results)
          ? (vendorLocations as any).results
          : [];

    vLocs.forEach((l: any, idx: number) => {
      const name = String(l.location_name || l.name || "").trim();
      const rawCode = String(l.location_code || l.code || l.id || "").trim();
      const code = rawCode || `LOC${String(idx + 1).padStart(2, "0")}`;
      if (name && !seenNames.has(name.toLowerCase())) {
        seenNames.add(name.toLowerCase());
        list.push({ code, name });
      }
    });

    return list.sort((a, b) => a.name.localeCompare(b.name));
  }, [vendorLocations]);

  // 3b. Fetch Master Contractors from subcontractor_master (Contractor Master tab)
  const { data: dbSubcontractorMaster = [] } = useQuery({
    queryKey: ["db_subcontractor_master_for_dropdown"],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("subcontractor_master")
        .select("*")
        .order("id", { ascending: true });
      if (error) {
        console.warn("Could not query subcontractor_master table:", error);
        return [];
      }
      return data || [];
    },
  });

  const contractorOptions = useMemo(() => {
    const list: { code: string; name: string }[] = [];
    const seenNames = new Set<string>();

    (dbSubcontractorMaster || []).forEach((c: any, idx: number) => {
      const name = String(c.company_name || c.contractor_name || c.name || "").trim();
      const rawCode = String(c.code || c.id || "").trim();
      const code = rawCode || `CON-${String(idx + 1).padStart(2, "0")}`;
      if (name && !seenNames.has(name.toLowerCase())) {
        seenNames.add(name.toLowerCase());
        list.push({ code, name });
      }
    });

    // Fallback contractor if list is empty
    if (list.length === 0) {
      list.push({ code: "VME-01", name: "VME Group" });
    }

    return list.sort((a, b) => a.name.localeCompare(b.name));
  }, [dbSubcontractorMaster]);

  // Resolution helpers for Master IDs
  const resolveDepartmentId = (deptNameOrCode: string | undefined | null): string | null => {
    if (!deptNameOrCode) return null;
    const clean = String(deptNameOrCode).trim().toLowerCase();
    if (!clean) return null;
    const matchOpt = departmentOptions.find(d => d.name.toLowerCase() === clean || d.code.toLowerCase() === clean);
    if (matchOpt) return matchOpt.code;
    const matchDb = (dbDepartments || []).find((d: any) =>
      (d.department_name || d.dept_name || d.name || "").trim().toLowerCase() === clean ||
      String(d.department_id || d.dept_code || d.id || "").trim().toLowerCase() === clean
    );
    if (matchDb) return String(matchDb.department_id || matchDb.dept_code || `D${String(matchDb.id).padStart(3, "0")}`);
    return null;
  };

  const resolveDesignationId = (desigNameOrCode: string | undefined | null): string | null => {
    if (!desigNameOrCode) return null;
    const clean = String(desigNameOrCode).trim().toLowerCase();
    if (!clean) return null;
    const matchOpt = designationOptions.find(p => p.name.toLowerCase() === clean || p.code.toLowerCase() === clean);
    if (matchOpt) return matchOpt.code;
    const matchDb = (dbDesignations || []).find((d: any) =>
      (d.designation_name || d.position_name || d.name || "").trim().toLowerCase() === clean ||
      String(d.designation_id || d.position_code || d.id || "").trim().toLowerCase() === clean
    );
    if (matchDb) return String(matchDb.designation_id || matchDb.position_code || `P${String(matchDb.id).padStart(3, "0")}`);
    return null;
  };

  const resolveLocationId = (locNameOrCode: string | undefined | null): string | null => {
    if (!locNameOrCode) return null;
    const clean = String(locNameOrCode).trim().toLowerCase();
    if (!clean) return null;
    const matchOpt = locationOptions.find(l => l.name.toLowerCase() === clean || l.code.toLowerCase() === clean);
    if (matchOpt) return matchOpt.code;
    return null;
  };

  // 4. Fetch employees strictly from the 4 primary Supabase database tables:
  //    vme_staff, blue_collar_employees, vme_management, subcontractor_labour
  const {
    data: dbDirectEmployees = [],
    isLoading: isDbDirectLoading,
    error: dbDirectError,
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
        ...s,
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
        gender: s.gender || "Male",
        mobile: s.mobile || "",
        email: s.email || "",
        hire_date: s.hire_date || s.doj || "",
        doj: s.doj || s.hire_date || "",
        dob: s.dob || "",
        birthday: s.dob || "",
        aadhar_number: s.aadhar_number || "",
        pan_number: s.pan_number || "",
        bank_name: s.bank_name || "",
        account_number: s.account_number || "",
        ifsc_code: s.ifsc_code || "",
        branch: s.branch || "",
      }));

      const bcRows = (bcRes.data || []).map((b: any) => ({
        ...b,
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
        gender: b.gender || "Male",
        mobile: b.mobile || "",
        email: b.email || "",
        hire_date: b.doj || b.hire_date || "",
        doj: b.doj || b.hire_date || "",
        dob: b.dob || "",
        birthday: b.dob || "",
        aadhar_number: b.aadhar_number || "",
        pan_number: b.pan_number || "",
        bank_name: b.bank_name || "",
        account_number: b.account_number || "",
        branch: b.branch || "",
        ifsc_code: b.ifsc_code || "",
      }));

      const mgmtRows = (mgmtRes.data || []).map((m: any) => ({
        ...m,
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
        gender: m.gender || "Male",
        mobile: m.mobile || "",
        email: m.email || "",
        hire_date: m.doj || m.hire_date || "",
        doj: m.doj || m.hire_date || "",
        dob: m.dob || "",
        birthday: m.dob || "",
      }));

      const slRows = (slRes.data || []).map((l: any) => {
        const code = String(l.employee_code || l.emp_id || "").trim();
        const agencyName = l.subcontractor_name || l.contractor || "Subcontractor";
        const perDay = l.per_day_salary !== null && l.per_day_salary !== undefined && l.per_day_salary !== "" ? Number(l.per_day_salary) : "";
        const perMonth = (l.per_month_salary !== null && l.per_month_salary !== undefined && l.per_month_salary !== "" && Number(l.per_month_salary) > 0)
          ? Number(l.per_month_salary)
          : (perDay !== "" ? Math.round(Number(perDay) * 26) : "");
        const perHour = (l.per_hour_salary !== null && l.per_hour_salary !== undefined && l.per_hour_salary !== "" && Number(l.per_hour_salary) > 0)
          ? Number(l.per_hour_salary)
          : (perDay !== "" ? Math.round(Number(perDay) / 8) : "");

        return {
          ...l,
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
          per_month_salary: perMonth,
          per_day_salary: perDay,
          per_hour_salary: perHour,
          gender: l.gender || "Male",
          mobile: l.mobile || "",
          email: l.email || "",
          hire_date: l.doj || l.hire_date || "",
          doj: l.doj || l.hire_date || "",
          dob: l.dob || "",
          birthday: l.dob || "",
        };
      });

      return [...staffRows, ...bcRows, ...mgmtRows, ...slRows];
    },
    staleTime: 5 * 60 * 1000,
    gcTime: 15 * 60 * 1000,
  });

  // Explicit Subcontractor Agencies list for dropdown filter
  const explicitDepartments = useMemo(() => {
    const deptsMap = new Map<string, { code: string; name: string }>();

    dbDirectEmployees.forEach((emp) => {
      if (emp.category === "subcontractor" && emp.contractor && emp.contractor !== "—") {
        const cName = emp.contractor.trim();
        const cLow = cName.toLowerCase();
        if (cName && !deptsMap.has(cLow)) {
          deptsMap.set(cLow, { code: (emp as any).subcontractor_code || "", name: cName });
        }
      }
    });

    return Array.from(deptsMap.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [dbDirectEmployees]);

  const mappedEmployees = dbDirectEmployees;

  // 5. Fetch EasyTimePro Biometric server employees
  const {
    data: vendorEmployeesResponse,
    isLoading: isVendorEmployeesLoading,
    refetch: refetchVendorEmployees,
  } = useQuery({
    queryKey: ["vendor_employees_easytime_list"],
    queryFn: async () => fetchVendorEmployees(1000),
    staleTime: 2 * 60 * 1000,
  });

  // Set of all registered employee codes across the 4 Supabase database tables:
  // - vme_staff (emp_id)
  // - blue_collar_employees (emp_id)
  // - vme_management (emp_id)
  // - subcontractor_labour (employee_code)
  const existingDbEmpCodes = useMemo(() => {
    const set = new Set<string>();
    (dbDirectEmployees || []).forEach((emp) => {
      const code = String(emp.emp_code || emp.id || "").trim();
      if (code) {
        set.add(code.toLowerCase());
        if (!isNaN(Number(code))) {
          const num = parseInt(code, 10);
          set.add(String(num));
          set.add(String(num).padStart(5, "0"));
          set.add(String(num).padStart(4, "0"));
        }
      }
    });

    return set;
  }, [dbDirectEmployees]);

  // Compare all EasyTimePro API (/personnel/api/employees/) employees with DB tables by emp_code
  // Displays all biometric employees from EasyTimePro that do not exist in local DB
  const newBiometricEmployees = useMemo(() => {
    const rawList: any[] = Array.isArray(vendorEmployeesResponse?.data)
      ? vendorEmployeesResponse.data
      : Array.isArray(vendorEmployeesResponse)
        ? vendorEmployeesResponse
        : [];

    if (!rawList.length) return [];

    const seenCodes = new Set<string>();

    return rawList
      .filter((apiEmp: any) => {
        const rawCode = String(apiEmp.emp_code || apiEmp.id || "").trim().toLowerCase();
        if (!rawCode) return false;

        // Prevent duplicate suggestions from API
        if (seenCodes.has(rawCode)) return false;

        // Filter out employees that already exist in our DB tables
        if (existingDbEmpCodes.has(rawCode)) return false;

        // Check numeric variations (unpadded and zero-padded)
        if (!isNaN(Number(rawCode))) {
          const num = parseInt(rawCode, 10);
          const numStr = String(num);
          const pad4 = numStr.padStart(4, "0");
          const pad5 = numStr.padStart(5, "0");

          if (seenCodes.has(numStr) || seenCodes.has(pad4) || seenCodes.has(pad5)) return false;
          if (existingDbEmpCodes.has(numStr) || existingDbEmpCodes.has(pad4) || existingDbEmpCodes.has(pad5)) return false;

          seenCodes.add(numStr);
          seenCodes.add(pad4);
          seenCodes.add(pad5);
        }

        seenCodes.add(rawCode);
        return true;
      })
      .sort((a: any, b: any) => {
        const numA = Number(a.emp_code || a.id);
        const numB = Number(b.emp_code || b.id);
        if (!isNaN(numA) && !isNaN(numB)) {
          return numA - numB;
        }
        return String(a.emp_code || a.id || "").localeCompare(String(b.emp_code || b.id || ""));
      });
  }, [vendorEmployeesResponse, existingDbEmpCodes]);

  // Modal and Form States
  const [empModalOpen, setEmpModalOpen] = useState(false);
  const [editingEmp, setEditingEmp] = useState<any>(null);
  const [bulkImportOpen, setBulkImportOpen] = useState(false);
  const [empForm, setEmpForm] = useState<FormEmployee>(defaultFormState);
  const [showPassword, setShowPassword] = useState(false);
  const [isBiometricBannerDismissed, setIsBiometricBannerDismissed] = useState(false);
  const [selectedBiometricRef, setSelectedBiometricRef] = useState<any | null>(null);
  const [biometricSearchQuery, setBiometricSearchQuery] = useState("");
  const [isBiometricDropdownOpen, setIsBiometricDropdownOpen] = useState(false);

  // Filtered biometric employees based on code & name search
  const filteredBiometricEmployees = useMemo(() => {
    if (!biometricSearchQuery.trim()) return newBiometricEmployees;
    const q = biometricSearchQuery.trim().toLowerCase();
    return newBiometricEmployees.filter((apiEmp: any) => {
      const rawCode = String(apiEmp.emp_code || apiEmp.id || "").toLowerCase();
      const rawFirst = String(apiEmp.first_name || "").toLowerCase();
      const rawLast = String(apiEmp.last_name || "").toLowerCase();
      const full = `${rawFirst} ${rawLast}`.trim();
      const dept = typeof apiEmp.department === "object"
        ? String(apiEmp.department?.dept_name || "").toLowerCase()
        : String(apiEmp.department || "").toLowerCase();
      return rawCode.includes(q) || rawFirst.includes(q) || rawLast.includes(q) || full.includes(q) || dept.includes(q);
    });
  }, [newBiometricEmployees, biometricSearchQuery]);

  const [financialsModal, setFinancialsModal] = useState<{ open: boolean; empCode: string; empName: string }>({
    open: false,
    empCode: "",
    empName: "",
  });

  // Universal duplicate EMP. NO detection across all 4 database tables / categories
  const duplicateEmpWarning = useMemo(() => {
    if (editingEmp) return null;
    const rawInput = String(empForm.emp_code || "").trim();
    if (!rawInput) return null;

    const lower = rawInput.toLowerCase();
    const isNum = !isNaN(Number(rawInput));
    const num = isNum ? parseInt(rawInput, 10) : null;
    const numStr = num !== null ? String(num) : null;
    const pad5 = num !== null ? String(num).padStart(5, "0") : null;
    const pad4 = num !== null ? String(num).padStart(4, "0") : null;

    const found = dbDirectEmployees.find((emp) => {
      const code = String(emp.emp_code || emp.id || "").trim().toLowerCase();
      if (!code) return false;
      if (code === lower) return true;
      if (numStr !== null) {
        if (code === numStr || code === pad5 || code === pad4) return true;
        if (!isNaN(Number(code))) {
          const empNum = parseInt(code, 10);
          if (empNum === num) return true;
        }
      }
      return false;
    });

    if (found) {
      const catLabel =
        found.category === "staff" || found.sourceTable === "vme_staff"
          ? "Staff"
          : found.category === "blue_collar" || found.sourceTable === "blue_collar_employees"
            ? "Blue Collar"
            : found.category === "management" || found.sourceTable === "vme_management"
              ? "Management / Others"
              : found.category === "subcontractor" || found.sourceTable === "subcontractor_labour"
                ? `Subcontractor (${found.contractor || "Labour"})`
                : "Workforce";

      const matchedCode = found.emp_code || found.id;
      const matchedName = found.name || found.first_name || "Employee";

      return {
        code: matchedCode,
        name: matchedName,
        category: catLabel,
        message: `EMP. NO "${rawInput}" is already registered in ${catLabel} as "${matchedName}" (ID: ${matchedCode}). Duplicate EMP. NO is not allowed across any category.`,
      };
    }

    return null;
  }, [editingEmp, empForm.emp_code, dbDirectEmployees]);

  // Helper to handle DOB changes & auto calculate Age
  const handleDobChange = (dobVal: string) => {
    const autoAge = calculateAge(dobVal);
    setEmpForm((prev) => ({
      ...prev,
      dob: dobVal,
      age: autoAge || prev.age,
    }));
  };

  // Salary Structure Auto-Calculations (Earnings Components Logic)
  const handleFixedSalaryChange = (fixedVal: string | number) => {
    const fixed = Number(fixedVal) || 0;
    const basic = Math.round(fixed * 0.60);
    const hra = Math.round(basic * 0.40);
    const med = Number(empForm.medical_allowance) || 0;
    const travel = Number(empForm.travelling_allowance) || 0;
    let special = Math.max(0, Math.round(fixed - (basic + hra + med + travel)));
    const gross = Math.round(basic + hra + med + travel + special);

    setEmpForm((prev) => ({
      ...prev,
      fixed_salary: fixedVal === "" ? "" : fixedVal,
      basic_salary: fixed > 0 ? basic : "",
      hra: fixed > 0 ? hra : "",
      special_allowance: fixed > 0 ? special : "",
      overtime_rate_per_hour: prev.overtime_rate_per_hour,
      gross_salary: fixed > 0 ? (gross > 0 ? gross : fixed) : "",
    }));
  };

  const handleAllowanceChange = (key: "medical_allowance" | "travelling_allowance", val: string | number) => {
    const numVal = Number(val) || 0;
    const fixed = Number(empForm.fixed_salary) || 0;
    const basic = Number(empForm.basic_salary) || Math.round(fixed * 0.60);
    const hra = Number(empForm.hra) || Math.round(basic * 0.40);
    const med = key === "medical_allowance" ? numVal : Number(empForm.medical_allowance) || 0;
    const travel = key === "travelling_allowance" ? numVal : Number(empForm.travelling_allowance) || 0;
    const special = Math.max(0, Math.round(fixed - (basic + hra + med + travel)));
    const gross = Math.round(basic + hra + med + travel + special);

    setEmpForm((prev) => ({
      ...prev,
      [key]: val === "" ? "" : numVal,
      special_allowance: fixed > 0 ? special : "",
      gross_salary: fixed > 0 ? (gross > 0 ? gross : fixed) : "",
    }));
  };

  const handleBasicChange = (basicVal: string | number) => {
    setEmpForm((prev) => {
      const basic = Number(basicVal) || 0;
      const hra = Math.round(basic * 0.40);
      const fixed = Number(prev.fixed_salary) || 0;
      const med = Number(prev.medical_allowance) || 0;
      const travel = Number(prev.travelling_allowance) || 0;

      let special = Math.max(0, Math.round(fixed - (basic + hra + med + travel)));
      const gross = Math.round(basic + hra + med + travel + special);

      return {
        ...prev,
        basic_salary: basicVal === "" ? "" : basicVal,
        hra: basic > 0 ? hra : "",
        special_allowance: fixed > 0 ? special : prev.special_allowance,
        gross_salary: gross > 0 ? gross : fixed > 0 ? fixed : "",
      };
    });
  };

  // Auto calculate total experience
  const handleExpFieldChange = (field: "previous_exp_years" | "last_exp_years", val: string) => {
    const pExp = field === "previous_exp_years" ? (parseFloat(val) || 0) : (parseFloat(String(empForm.previous_exp_years || 0)) || 0);
    const lExp = field === "last_exp_years" ? (parseFloat(val) || 0) : (parseFloat(String(empForm.last_exp_years || 0)) || 0);
    const totalExp = (pExp + lExp).toFixed(1);

    setEmpForm((prev) => ({
      ...prev,
      [field]: val,
      total_experience_years: parseFloat(totalExp) > 0 ? parseFloat(totalExp) : "",
    }));
  };

  // Copy Present Address to Permanent Address
  const handleCopyAddress = () => {
    if (empForm.present_address) {
      setEmpForm((prev) => ({
        ...prev,
        permanent_address: prev.present_address,
      }));
      toast.success("Copied Present Address to Permanent Address");
    }
  };

  // Save / Update Employee Mutation
  const saveEmpMutation = useMutation({
    mutationFn: async () => {
      if (!editingEmp && !empForm.category) {
        throw new Error("Please select an Employee Category (Staff, Blue Collar, Subcontractor, or Others) first.");
      }

      if (!empForm.emp_code || !empForm.first_name) {
        throw new Error("Emp Code and Name are required.");
      }

      const cleanCode = String(empForm.emp_code).trim();
      const name = String(empForm.first_name).trim();

      // Universal duplicate EMP. NO verification across all 4 database categories
      if (!editingEmp) {
        if (duplicateEmpWarning) {
          throw new Error(duplicateEmpWarning.message);
        }

        const numVal = !isNaN(Number(cleanCode)) ? parseInt(cleanCode, 10) : null;
        const lookupCodes = Array.from(new Set([
          cleanCode,
          cleanCode.toLowerCase(),
          cleanCode.toUpperCase(),
          ...(numVal !== null ? [String(numVal), String(numVal).padStart(5, "0"), String(numVal).padStart(4, "0")] : []),
        ]));

        const [staffCheck, bcCheck, mgmtCheck, subCheck] = await Promise.all([
          (supabase as any).from("vme_staff").select("emp_id, name").in("emp_id", lookupCodes).limit(1),
          (supabase as any).from("blue_collar_employees").select("emp_id, name").in("emp_id", lookupCodes).limit(1),
          (supabase as any).from("vme_management").select("emp_id, name").in("emp_id", lookupCodes).limit(1),
          (supabase as any).from("subcontractor_labour").select("employee_code, employee_name, subcontractor_name").in("employee_code", lookupCodes).limit(1),
        ]);

        if (staffCheck.data && staffCheck.data.length > 0) {
          const ex = staffCheck.data[0];
          throw new Error(`EMP. NO "${cleanCode}" already exists in Staff (${ex.name || ex.emp_id}). Duplicate EMP. NO is not allowed across any category.`);
        }
        if (bcCheck.data && bcCheck.data.length > 0) {
          const ex = bcCheck.data[0];
          throw new Error(`EMP. NO "${cleanCode}" already exists in Blue Collar (${ex.name || ex.emp_id}). Duplicate EMP. NO is not allowed across any category.`);
        }
        if (mgmtCheck.data && mgmtCheck.data.length > 0) {
          const ex = mgmtCheck.data[0];
          throw new Error(`EMP. NO "${cleanCode}" already exists in Management (${ex.name || ex.emp_id}). Duplicate EMP. NO is not allowed across any category.`);
        }
        if (subCheck.data && subCheck.data.length > 0) {
          const ex = subCheck.data[0];
          throw new Error(`EMP. NO "${cleanCode}" already exists in Subcontractor Labour (${ex.employee_name || ex.employee_code} - ${ex.subcontractor_name || "Subcontractor"}). Duplicate EMP. NO is not allowed across any category.`);
        }
      }

      const sourceTable = editingEmp?.sourceTable || (
        empForm.category === "staff"
          ? "vme_staff"
          : empForm.category === "blue_collar"
            ? "blue_collar_employees"
            : empForm.category === "management"
              ? "vme_management"
              : "subcontractor_labour"
      );

      if (sourceTable === "vme_staff") {
        if (!empForm.status || !empForm.department || !empForm.designation || !empForm.location) {
          throw new Error("All fields in WORK & BASIC INFO are required.");
        }
        if (!empForm.dob || !empForm.age || !empForm.doj || !empForm.mobile || !empForm.father_name || !empForm.blood_group || !empForm.marital_status || !empForm.aadhar_number) {
          throw new Error("Please fill in all required Personal & Statutory details (DOB, Age, DOJ, Mobile, Father Name, Blood Group, Marital Status, Aadhar Number).");
        }
        if (!empForm.bank_name || !empForm.account_number || !empForm.branch || !empForm.ifsc_code) {
          throw new Error("All Bank Details (Bank Name, Account Number, Branch, IFSC Code) are required.");
        }
        if (empForm.fixed_salary === "" || empForm.fixed_salary === undefined) {
          throw new Error("Fixed Salary is required.");
        }

        let staffPassword = "";
        if (empForm.password && empForm.password.trim()) {
          staffPassword = bcrypt.hashSync(empForm.password.trim(), bcrypt.genSaltSync(10));
        } else if (!editingEmp) {
          staffPassword = bcrypt.hashSync(cleanCode, bcrypt.genSaltSync(10));
        }

        const resolvedDeptId = resolveDepartmentId(empForm.department);
        const resolvedDesigId = resolveDesignationId(empForm.designation);
        const resolvedLocId = resolveLocationId(empForm.location);

        const payload: Record<string, any> = {
          emp_id: cleanCode,
          name: name,
          department: empForm.department || null,
          department_id: resolvedDeptId,
          designation: empForm.designation || null,
          designation_id: resolvedDesigId,
          location: empForm.location || "Factory",
          location_id: resolvedLocId,
          status: empForm.status || "Active",
          ...(((empForm.status || "Active") === "Active" && (!editingEmp || String(editingEmp.status || "").toLowerCase() === "inactive"))
            ? { punch_date: new Date().toISOString() }
            : {}),
          dob: empForm.dob || null,
          age: empForm.age ? String(empForm.age) : null,
          doj: empForm.doj || null,
          hire_date: empForm.doj || null,
          date_of_relieving: empForm.date_of_relieving || null,
          mobile: empForm.mobile || null,
          aadhar_number: empForm.aadhar_number || null,
          pan_number: empForm.pan_number || null,
          uan_number: empForm.uan_number || null,
          epf_number: empForm.epf_number || null,
          esi_number: empForm.esi_number || null,
          blood_group: empForm.blood_group || null,
          father_name: empForm.father_name || null,
          marital_status: empForm.marital_status || null,
          marriage_date: empForm.marital_status === "Married" ? empForm.marriage_date || null : null,
          shirt_size: empForm.shirt_size || null,
          pant_size: empForm.pant_size || null,
          shoe_size: empForm.shoe_size || null,
          emergency_contact_phone: empForm.emergency_contact_phone || null,
          emergency_contact_name: empForm.emergency_contact_name || null,
          emergency_contact_relation: empForm.emergency_contact_relation || null,
          present_address: empForm.present_address || null,
          permanent_address: empForm.permanent_address || null,
          email: empForm.email || null,
          languages_known: empForm.languages_known || null,
          education: empForm.education || null,
          education_year: empForm.education_year || null,
          previous_exp_years: empForm.previous_exp_years !== "" && empForm.previous_exp_years !== undefined ? Number(empForm.previous_exp_years) : null,
          previous_company: empForm.previous_company || null,
          last_exp_years: empForm.last_exp_years !== "" && empForm.last_exp_years !== undefined ? Number(empForm.last_exp_years) : null,
          vme_experience: empForm.vme_experience || null,
          total_experience_years: empForm.total_experience_years !== "" && empForm.total_experience_years !== undefined ? Number(empForm.total_experience_years) : null,
          bank_name: empForm.bank_name || null,
          account_number: empForm.account_number || null,
          branch: empForm.branch || null,
          ifsc_code: empForm.ifsc_code || null,
          bio_data_form: empForm.bio_data_form || null,
          fixed_salary: empForm.fixed_salary !== "" && empForm.fixed_salary !== undefined ? Number(empForm.fixed_salary) : null,
          basic_salary: empForm.basic_salary !== "" && empForm.basic_salary !== undefined ? Number(empForm.basic_salary) : null,
          hra: empForm.hra !== "" && empForm.hra !== undefined ? Number(empForm.hra) : null,
          medical_allowance: empForm.medical_allowance !== "" && empForm.medical_allowance !== undefined ? Number(empForm.medical_allowance) : null,
          travelling_allowance: empForm.travelling_allowance !== "" && empForm.travelling_allowance !== undefined ? Number(empForm.travelling_allowance) : null,
          special_allowance: empForm.special_allowance !== "" && empForm.special_allowance !== undefined ? Number(empForm.special_allowance) : null,
          overtime_rate_per_hour: empForm.overtime_rate_per_hour !== "" && empForm.overtime_rate_per_hour !== undefined ? Number(empForm.overtime_rate_per_hour) : null,
          professional_tax: empForm.professional_tax !== "" && empForm.professional_tax !== undefined ? Number(empForm.professional_tax) : null,
          gross_salary: empForm.gross_salary !== "" && empForm.gross_salary !== undefined ? Number(empForm.gross_salary) : null,
        };

        if (staffPassword) {
          payload.password = staffPassword;
        }

        const { error } = await (supabase as any).from("vme_staff").upsert(payload, { onConflict: "emp_id" });
        if (error) throw error;
      } else if (sourceTable === "blue_collar_employees") {
        if (!empForm.status || !empForm.department || !empForm.designation || !empForm.location) {
          throw new Error("All fields in BASIC & PLACEMENT INFO are required.");
        }
        if (!empForm.dob || !empForm.age || !empForm.doj || !empForm.blood_group || !empForm.father_name || !empForm.marital_status) {
          throw new Error("Please fill in all required Personal & Statutory details (DOB, Age, DOJ, Blood Group, Father Name, Marital Status).");
        }
        if (!empForm.bank_name || !empForm.account_number || !empForm.branch || !empForm.ifsc_code) {
          throw new Error("All Bank Details (Bank Name, Account Number, Branch, IFSC Code) are required.");
        }
        if (empForm.fixed_salary === "" || empForm.fixed_salary === undefined) {
          throw new Error("Fixed Salary is required.");
        }

        let bcPassword = "";
        if (empForm.password && empForm.password.trim()) {
          bcPassword = bcrypt.hashSync(empForm.password.trim(), bcrypt.genSaltSync(10));
        } else if (!editingEmp) {
          bcPassword = bcrypt.hashSync(cleanCode, bcrypt.genSaltSync(10));
        }

        const resolvedDeptId = resolveDepartmentId(empForm.department);
        const resolvedDesigId = resolveDesignationId(empForm.designation);
        const resolvedLocId = resolveLocationId(empForm.location);

        const payload: Record<string, any> = {
          emp_id: cleanCode,
          name: name,
          department: empForm.department || null,
          department_id: resolvedDeptId,
          designation: empForm.designation || null,
          designation_id: resolvedDesigId,
          location: empForm.location || "Factory",
          location_id: resolvedLocId,
          status: empForm.status || "Active",
          ...(((empForm.status || "Active") === "Active" && (!editingEmp || String(editingEmp.status || "").toLowerCase() === "inactive"))
            ? { punch_date: new Date().toISOString() }
            : {}),
          dob: empForm.dob || null,
          age: empForm.age ? String(empForm.age) : null,
          doj: empForm.doj || null,
          mobile: empForm.mobile || null,
          aadhar_number: empForm.aadhar_number || null,
          pan_number: empForm.pan_number || null,
          blood_group: empForm.blood_group || null,
          father_name: empForm.father_name || null,
          marital_status: empForm.marital_status || null,
          emergency_contact_phone: empForm.emergency_contact_phone || null,
          emergency_contact_name: empForm.emergency_contact_name || null,
          emergency_contact_relation: empForm.emergency_contact_relation || null,
          present_address: empForm.present_address || null,
          permanent_address: empForm.permanent_address || null,
          languages_known: empForm.languages_known || null,
          bio_data_form: empForm.bio_data_form || null,
          bank_name: empForm.bank_name || null,
          account_number: empForm.account_number || null,
          branch: empForm.branch || null,
          ifsc_code: empForm.ifsc_code || null,
          fixed_salary: empForm.fixed_salary !== "" && empForm.fixed_salary !== undefined ? Number(empForm.fixed_salary) : null,
          basic_salary: empForm.basic_salary !== "" && empForm.basic_salary !== undefined ? Number(empForm.basic_salary) : null,
          hra: empForm.hra !== "" && empForm.hra !== undefined ? Number(empForm.hra) : null,
          medical_allowance: empForm.medical_allowance !== "" && empForm.medical_allowance !== undefined ? Number(empForm.medical_allowance) : null,
          travelling_allowance: empForm.travelling_allowance !== "" && empForm.travelling_allowance !== undefined ? Number(empForm.travelling_allowance) : null,
          special_allowance: empForm.special_allowance !== "" && empForm.special_allowance !== undefined ? Number(empForm.special_allowance) : null,
          overtime_rate_per_hour: empForm.overtime_rate_per_hour !== "" && empForm.overtime_rate_per_hour !== undefined ? Number(empForm.overtime_rate_per_hour) : null,
          professional_tax: empForm.professional_tax !== "" && empForm.professional_tax !== undefined ? Number(empForm.professional_tax) : null,
          gross_salary: empForm.gross_salary !== "" && empForm.gross_salary !== undefined ? Number(empForm.gross_salary) : null,
        };

        if (bcPassword) {
          payload.password = bcPassword;
        }

        const { error } = await (supabase as any).from("blue_collar_employees").upsert(payload, { onConflict: "emp_id" });
        if (error) throw error;
      } else if (sourceTable === "vme_management") {
        if (!empForm.contractor || !empForm.status || !empForm.department || !empForm.designation || !empForm.location) {
          throw new Error("All fields in MANAGEMENT & GROUP PROFILE are required.");
        }

        let mgmtPassword = "";
        if (empForm.password && empForm.password.trim()) {
          mgmtPassword = bcrypt.hashSync(empForm.password.trim(), bcrypt.genSaltSync(10));
        } else if (!editingEmp) {
          mgmtPassword = bcrypt.hashSync(cleanCode, bcrypt.genSaltSync(10));
        }

        const resolvedDeptId = resolveDepartmentId(empForm.department);
        const resolvedDesigId = resolveDesignationId(empForm.designation);
        const resolvedLocId = resolveLocationId(empForm.location);

        const payload: Record<string, any> = {
          emp_id: cleanCode,
          name: name,
          contractor: empForm.contractor || "VME Group",
          department: empForm.department || "Management",
          department_id: resolvedDeptId,
          designation: empForm.designation || null,
          designation_id: resolvedDesigId,
          working_location: empForm.location || "Factory",
          location_id: resolvedLocId,
          status: empForm.status || "Active",
          ...(((empForm.status || "Active") === "Active" && (!editingEmp || String(editingEmp.status || "").toLowerCase() === "inactive"))
            ? { punch_date: new Date().toISOString() }
            : {}),
          ...(mgmtPassword ? { password: mgmtPassword } : {}),
        };

        const { error } = await (supabase as any).from("vme_management").upsert(payload, { onConflict: "emp_id" });
        if (error) throw error;
      } else {
        const subName = empForm.subcontractor_name || empForm.contractor;
        if (!empForm.status || !subName || !empForm.department || !empForm.designation || !empForm.location) {
          throw new Error("All fields in LABOUR IDENTIFICATION & PLACEMENT are required.");
        }
        if (!empForm.bill_type) {
          throw new Error("BILL TYPE is required.");
        }

        const resolvedDeptId = resolveDepartmentId(empForm.department);
        const resolvedDesigId = resolveDesignationId(empForm.designation);
        const resolvedLocId = resolveLocationId(empForm.location);

        let subPassword = "";
        if (empForm.password && empForm.password.trim()) {
          subPassword = bcrypt.hashSync(empForm.password.trim(), bcrypt.genSaltSync(10));
        } else if (!editingEmp) {
          subPassword = bcrypt.hashSync(cleanCode, bcrypt.genSaltSync(10));
        }

        const payload: Record<string, any> = {
          employee_code: cleanCode,
          employee_name: name,
          subcontractor_name: subName,
          subcontractor_code: empForm.subcontractor_code || null,
          department: empForm.department || null,
          department_id: resolvedDeptId,
          designation: empForm.designation || null,
          designation_id: resolvedDesigId,
          working_location: empForm.location || "Factory",
          location_id: resolvedLocId,
          bill_type: empForm.bill_type || "NMR",
          per_month_salary: empForm.per_month_salary !== "" && empForm.per_month_salary !== undefined ? Number(empForm.per_month_salary) : null,
          per_day_salary: empForm.per_day_salary !== "" && empForm.per_day_salary !== undefined ? Number(empForm.per_day_salary) : null,
          per_hour_salary: empForm.per_hour_salary !== "" && empForm.per_hour_salary !== undefined ? Number(empForm.per_hour_salary) : null,
          status: empForm.status || "Active",
          ...(((empForm.status || "Active") === "Active" && (!editingEmp || String(editingEmp.status || "").toLowerCase() === "inactive"))
            ? { punch_date: new Date().toISOString() }
            : {}),
          ...(subPassword ? { password: subPassword } : {}),
        };

        const { error } = await (supabase as any).from("subcontractor_labour").upsert(payload, { onConflict: "employee_code" });
        if (error) throw error;
      }

      // Sync basic details to Biometric Machine API if updating
      try {
        await updateVendorEmployee(cleanCode, {
          emp_code: cleanCode,
          first_name: name,
          mobile: empForm.mobile || undefined,
          email: empForm.email || undefined,
          hire_date: empForm.doj || undefined,
        });
      } catch (apiErr) {
        console.warn("Biometric API update notice:", apiErr);
      }

      return true;
    },
    onSuccess: () => {
      const savedCode = String(empForm.emp_code || "").trim();
      if (savedCode && (empForm.status === "Active" || !empForm.status)) {
        setEmployeeStatus(savedCode, "active");
      }
      clearInactivityCache();
      // Auto-provision Supabase Auth login for the newly saved employee in the background
      void (supabase as any)
        .rpc("provision_missing_employee_auth_users")
        .then(() => {
          qc.invalidateQueries({ queryKey: ["admin_employee_codes"] });
          qc.invalidateQueries({ queryKey: ["admin_portal_users"] });
        })
        .catch((err: any) => console.warn("Auto-provision employee login notice:", err));
      qc.invalidateQueries({ queryKey: ["db_employees_direct_tables"] });
      qc.invalidateQueries({ queryKey: ["vendor_employees_api"] });
      qc.invalidateQueries({ queryKey: ["database_employees_unified_map"] });
      qc.invalidateQueries({ queryKey: ["workforce_inactivity_subcontractors"] });
      toast.success(editingEmp ? "Employee updated successfully in DB table!" : "Employee added successfully!");
      setEmpModalOpen(false);
      setEditingEmp(null);
      if (typeof window !== "undefined" && window.location.search.includes("action=add")) {
        window.history.replaceState(null, "", window.location.pathname);
      }
    },
    onError: (err: Error) => {
      toast.error(err.message || "Failed to save employee.");
    },
  });

  const handleBack = () => {
    setEmpModalOpen(false);
    setEditingEmp(null);
    if (typeof window !== "undefined" && window.location.search.includes("action=add")) {
      window.history.replaceState(null, "", window.location.pathname);
    }
  };

  React.useEffect(() => {
    const handlePopState = () => {
      const sp = new URLSearchParams(window.location.search);
      if (!sp.get("action")) {
        setEmpModalOpen(false);
        setEditingEmp(null);
      }
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  // Open full page for new employee
  const handleOpenAdd = () => {
    setEditingEmp(null);
    setEmpForm({
      ...defaultFormState,
      category: "", // initially nothing is selected
    });
    setShowPassword(false);
    setSelectedBiometricRef(null);
    setBiometricSearchQuery("");
    setIsBiometricDropdownOpen(false);
    setIsBiometricBannerDismissed(false);
    setEmpModalOpen(true);
    if (typeof window !== "undefined") {
      window.history.pushState({ empForm: true }, "", `${window.location.pathname}?action=add`);
    }
  };

  // Handler when user selects / switches employee category in modal
  const handleCategorySelect = (newCategory: "staff" | "blue_collar" | "subcontractor" | "management") => {
    if (empForm.category === newCategory) return;

    // When switching category, clear previously auto-filled biometric data so each category starts clean
    setSelectedBiometricRef(null);
    setBiometricSearchQuery("");
    setIsBiometricDropdownOpen(false);
    setEmpForm({
      ...defaultFormState,
      category: newCategory,
      emp_code: "",
      first_name: "",
    });
  };

  // Handler to auto-fill or unselect Code and Name from EasyTimePro suggestion
  const handleSelectBiometricEmp = (apiEmp: any) => {
    if (!empForm.category) {
      toast.error("Please select an Employee Category first (Staff, Blue Collar, Subcontractor, or Others) before choosing EasyTimePro biometric data.");
      return;
    }

    const code = String(apiEmp.emp_code || apiEmp.id || "").trim();
    const isCurrentlySelected = selectedBiometricRef?.emp_code === code || (empForm.emp_code === code && Boolean(selectedBiometricRef));

    // If already selected, clicking again toggles / unselects
    if (isCurrentlySelected) {
      setSelectedBiometricRef(null);
      setEmpForm((prev) => ({
        ...prev,
        emp_code: "",
        first_name: "",
      }));
      toast.info(`Unselected #${code}`);
      return;
    }

    const rawFirstName = String(apiEmp.first_name || "").trim();
    const rawLastName = String(apiEmp.last_name || "").trim();
    const combinedName = [rawFirstName, rawLastName].filter(Boolean).join(" ").trim() || rawFirstName || code;

    // Auto-fill ONLY Code and Name into editable form for the selected category
    setEmpForm((prev) => ({
      ...prev,
      emp_code: code,
      first_name: combinedName,
    }));

    // Save the EasyTimePro details for reference display only
    setSelectedBiometricRef(apiEmp);
    setIsBiometricDropdownOpen(false);
    setBiometricSearchQuery("");
    const catName = empForm.category === "staff"
      ? "Staff"
      : empForm.category === "blue_collar"
        ? "Blue Collar"
        : empForm.category === "subcontractor"
          ? "Subcontractor"
          : "Others (Mgmt)";
    toast.success(`Auto-filled Code (#${code}) and Name (${combinedName}) for ${catName}`);
  };

  // Open modal for editing employee
  const handleOpenEdit = async (item: Record<string, any>) => {
    setShowPassword(false);
    const rawCode = item.emp_code || item.id || "";
    const cleanCode = String(rawCode).trim();
    const unpadded = !isNaN(Number(cleanCode)) ? String(parseInt(cleanCode, 10)) : cleanCode;
    const padded = !isNaN(Number(cleanCode)) ? String(parseInt(cleanCode, 10)).padStart(5, "0") : cleanCode;

    const sourceTable = item.sourceTable || (
      item.category === "staff"
        ? "vme_staff"
        : item.category === "blue_collar"
          ? "blue_collar_employees"
          : item.category === "management"
            ? "vme_management"
            : "subcontractor_labour"
    );

    let fullDbRecord: any = null;
    try {
      if (sourceTable === "vme_staff") {
        const { data } = await (supabase as any)
          .from("vme_staff")
          .select("*")
          .or(`emp_id.eq."${cleanCode}",emp_id.eq."${unpadded}",emp_id.eq."${padded}"`)
          .maybeSingle();
        fullDbRecord = data;
      } else if (sourceTable === "blue_collar_employees") {
        const { data } = await (supabase as any)
          .from("blue_collar_employees")
          .select("*")
          .or(`emp_id.eq."${cleanCode}",emp_id.eq."${unpadded}",emp_id.eq."${padded}"`)
          .maybeSingle();
        fullDbRecord = data;
      } else if (sourceTable === "vme_management") {
        const { data } = await (supabase as any)
          .from("vme_management")
          .select("*")
          .or(`emp_id.eq."${cleanCode}",emp_id.eq."${unpadded}",emp_id.eq."${padded}"`)
          .maybeSingle();
        fullDbRecord = data;
      } else if (sourceTable === "subcontractor_labour") {
        const { data } = await (supabase as any)
          .from("subcontractor_labour")
          .select("*")
          .or(`employee_code.eq."${cleanCode}",employee_code.eq."${unpadded}",employee_code.eq."${padded}"`)
          .maybeSingle();
        fullDbRecord = data;
      }
    } catch (err) {
      console.warn("Could not load full DB record for edit:", err);
    }

    const resolvedCategory = item.category || (
      sourceTable === "vme_staff"
        ? "staff"
        : sourceTable === "blue_collar_employees"
          ? "blue_collar"
          : sourceTable === "vme_management"
            ? "management"
            : "subcontractor"
    );

    setEditingEmp(item);
    setEmpForm({
      emp_code: cleanCode,
      first_name: fullDbRecord?.name || fullDbRecord?.employee_name || item.first_name || item.name || "",
      category: resolvedCategory,
      sourceTable: sourceTable,
      department: (() => {
        const raw = fullDbRecord?.department || (typeof item.department === "object" ? item.department?.dept_name || item.department?.name || "" : item.department || "");
        if (raw) return raw;
        const deptId = fullDbRecord?.department_id || item.department_id;
        if (deptId) {
          const matchOpt = departmentOptions.find(d => d.code.toLowerCase() === String(deptId).toLowerCase());
          if (matchOpt) return matchOpt.name;
        }
        return "";
      })(),
      department_id: fullDbRecord?.department_id || item.department_id || "",
      designation: (() => {
        const raw = fullDbRecord?.designation || (typeof item.position === "object" ? item.position?.position_name || item.position?.name || "" : item.position || item.designation || "");
        if (raw) return raw;
        const desId = fullDbRecord?.designation_id || item.designation_id;
        if (desId) {
          const matchOpt = designationOptions.find(p => p.code.toLowerCase() === String(desId).toLowerCase());
          if (matchOpt) return matchOpt.name;
        }
        return "";
      })(),
      designation_id: fullDbRecord?.designation_id || item.designation_id || "",
      location: (() => {
        const raw = fullDbRecord?.location || fullDbRecord?.working_location || item.location;
        if (raw) return raw;
        const locId = fullDbRecord?.location_id || item.location_id;
        if (locId) {
          const matchOpt = locationOptions.find(l => l.code.toLowerCase() === String(locId).toLowerCase());
          if (matchOpt) return matchOpt.name;
        }
        return "Factory";
      })(),
      location_id: fullDbRecord?.location_id || item.location_id || "",
      status: fullDbRecord?.status || item.status || "Active",

      dob: fullDbRecord?.dob || "",
      age: fullDbRecord?.age || (fullDbRecord?.dob ? calculateAge(fullDbRecord.dob) : ""),
      doj: fullDbRecord?.doj || fullDbRecord?.hire_date || item.hire_date || "",
      mobile: fullDbRecord?.mobile || item.mobile || "",
      aadhar_number: fullDbRecord?.aadhar_number || "",
      pan_number: fullDbRecord?.pan_number || "",
      uan_number: fullDbRecord?.uan_number || "",
      epf_number: fullDbRecord?.epf_number || "",
      esi_number: fullDbRecord?.esi_number || "",
      blood_group: fullDbRecord?.blood_group || "",
      father_name: fullDbRecord?.father_name || "",
      marital_status: fullDbRecord?.marital_status || "Single",
      marriage_date: fullDbRecord?.marriage_date || "",
      gender: fullDbRecord?.gender || item.gender || "Male",
      shirt_size: fullDbRecord?.shirt_size || "",
      pant_size: fullDbRecord?.pant_size || "",
      shoe_size: fullDbRecord?.shoe_size || "",
      emergency_contact_phone: fullDbRecord?.emergency_contact_phone || fullDbRecord?.emergency_contact_number || "",
      emergency_contact_name: fullDbRecord?.emergency_contact_name || "",
      emergency_contact_relation: fullDbRecord?.emergency_contact_relation || "",
      present_address: fullDbRecord?.present_address || "",
      permanent_address: fullDbRecord?.permanent_address || "",
      email: fullDbRecord?.email || item.email || "",
      languages_known: fullDbRecord?.languages_known || "",
      education: fullDbRecord?.education || fullDbRecord?.education_qualification || "",
      education_year: fullDbRecord?.education_year || "",
      previous_exp_years: fullDbRecord?.previous_exp_years ?? fullDbRecord?.previous_experience_years ?? "",
      previous_company: fullDbRecord?.previous_company || "",
      last_exp_years: fullDbRecord?.last_exp_years ?? fullDbRecord?.last_experience_years ?? "",
      vme_experience: fullDbRecord?.vme_experience || "",
      total_experience_years: fullDbRecord?.total_experience_years ?? "",
      bank_name: fullDbRecord?.bank_name || "",
      account_number: fullDbRecord?.account_number || "",
      branch: fullDbRecord?.branch || "",
      ifsc_code: fullDbRecord?.ifsc_code || "",
      bio_data_form: fullDbRecord?.bio_data_form || fullDbRecord?.biodata_form || "",
      date_of_relieving: fullDbRecord?.date_of_relieving || "",

      fixed_salary: fullDbRecord?.fixed_salary ?? "",
      basic_salary: fullDbRecord?.basic_salary ?? "",
      hra: fullDbRecord?.hra ?? "",
      medical_allowance: fullDbRecord?.medical_allowance ?? "",
      travelling_allowance: fullDbRecord?.travelling_allowance ?? "",
      special_allowance: fullDbRecord?.special_allowance ?? "",
      overtime_rate_per_hour: fullDbRecord?.overtime_rate_per_hour ?? fullDbRecord?.ot_rate_per_hour ?? "",
      professional_tax: fullDbRecord?.professional_tax ?? "",
      gross_salary: fullDbRecord?.gross_salary ?? "",

      contractor: fullDbRecord?.contractor || item.contractor || (sourceTable === "vme_management" ? "VME Group" : ""),
      subcontractor_name: fullDbRecord?.subcontractor_name || (item.contractor !== "Staff" && item.contractor !== "Blue Collar Employee" && item.contractor !== "VME Group" ? item.contractor : ""),
      subcontractor_code: fullDbRecord?.subcontractor_code || "",
      bill_type: fullDbRecord?.bill_type || item.bill_type || "NMR",
      per_month_salary: (() => {
        const rawM = fullDbRecord?.per_month_salary ?? item.per_month_salary;
        if (rawM !== null && rawM !== undefined && rawM !== "" && Number(rawM) > 0) return Number(rawM);
        const rawD = fullDbRecord?.per_day_salary ?? item.per_day_salary;
        if (rawD !== null && rawD !== undefined && rawD !== "" && Number(rawD) > 0) return Math.round(Number(rawD) * 26);
        return "";
      })(),
      per_day_salary: fullDbRecord?.per_day_salary ?? item.per_day_salary ?? "",
      per_hour_salary: (() => {
        const rawH = fullDbRecord?.per_hour_salary ?? item.per_hour_salary;
        if (rawH !== null && rawH !== undefined && rawH !== "" && Number(rawH) > 0) return Number(rawH);
        const rawD = fullDbRecord?.per_day_salary ?? item.per_day_salary;
        if (rawD !== null && rawD !== undefined && rawD !== "" && Number(rawD) > 0) return Math.round(Number(rawD) / 8);
        return "";
      })(),
      password: "",
    });
    setEmpModalOpen(true);
  };

  const handleEmpCodeClick = (item: Record<string, any>) => {
    const isDirectEmployee =
      item.sourceTable === "vme_staff" ||
      item.sourceTable === "blue_collar_employees" ||
      item.sourceTable === "vme_management" ||
      item._sourceTable === "vme_staff" ||
      item._sourceTable === "blue_collar_employees" ||
      item._sourceTable === "vme_management" ||
      item.category === "staff" ||
      item.category === "blue_collar" ||
      item.category === "management" ||
      item.category === "others" ||
      String(item.category || "").toLowerCase().includes("staff") ||
      String(item.category || "").toLowerCase().includes("blue") ||
      String(item.category || "").toLowerCase().includes("management") ||
      String(item.category || "").toLowerCase().includes("others");

    const isSubcontractor =
      !isDirectEmployee &&
      (item.category === "subcontractor" ||
        String(item.category || "").toLowerCase().includes("sub") ||
        item.sourceTable === "subcontractor_labour" ||
        item._sourceTable === "subcontractor_labour" ||
        (item.contractor &&
          item.contractor !== "Staff" &&
          item.contractor !== "Blue Collar Employee" &&
          item.contractor !== "VME Group" &&
          item.contractor !== "Management" &&
          item.contractor !== "Others"));

    if (isSubcontractor) return;

    const code = item.emp_code || item.id || item.employee_id || "";
    if (!code) return;
    const name = item.first_name || item.name || item.employee_name || code;
    setFinancialsModal({ open: true, empCode: code, empName: name });
  };

  const activeCategory = editingEmp ? (
    editingEmp.sourceTable === "vme_staff"
      ? "staff"
      : editingEmp.sourceTable === "blue_collar_employees"
        ? "blue_collar"
        : editingEmp.sourceTable === "vme_management"
          ? "management"
          : editingEmp.sourceTable === "subcontractor_labour"
            ? "subcontractor"
            : empForm.category
  ) : empForm.category;

  const currentSourceTable = editingEmp?.sourceTable || (
    activeCategory === "staff"
      ? "vme_staff"
      : activeCategory === "blue_collar"
        ? "blue_collar_employees"
        : activeCategory === "management"
          ? "vme_management"
          : "subcontractor_labour"
  );

  // When adding or editing an employee, render as a full page view with Back navigation
  if (empModalOpen) {
    return (
      <div className="flex flex-col min-h-[calc(100vh-56px)] bg-background">
        {/* Sticky Top Header with Back option */}
        <div className="sticky top-0 z-30 bg-card/95 backdrop-blur-sm border-b border-border px-6 py-3.5 shadow-xs flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Button
              variant="outline"
              size="sm"
              onClick={handleBack}
              className="h-8 gap-1.5 text-xs font-semibold cursor-pointer hover:bg-muted"
            >
              <ArrowLeft className="w-4 h-4" />
              Back
            </Button>
            <div className="h-4 w-px bg-border hidden sm:block" />
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center text-primary font-bold">
                {editingEmp ? <Pencil className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
              </div>
              <div>
                <h1 className="text-sm sm:text-base font-bold text-foreground">
                  {editingEmp ? `Edit Employee (${empForm.emp_code})` : "Add New Employee"}
                </h1>
                <p className="text-[11px] text-muted-foreground hidden sm:block">
                  Fill in employee profile, identification, statutory, and salary details
                </p>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {!editingEmp && empForm.category && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setBulkImportOpen(true)}
                className="h-8 gap-1.5 text-xs font-semibold border-emerald-500/40 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Bulk Import ({empForm.category === "staff" ? "Staff" : empForm.category === "blue_collar" ? "Blue Collar" : empForm.category === "subcontractor" ? "Subcontractor" : "Management"})
              </Button>
            )}
            <Button variant="outline" size="sm" onClick={handleBack} className="h-8 text-xs cursor-pointer">
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={() => {
                if (!editingEmp && duplicateEmpWarning) {
                  toast.error(duplicateEmpWarning.message);
                  return;
                }
                saveEmpMutation.mutate();
              }}
              disabled={saveEmpMutation.isPending || (!editingEmp && Boolean(duplicateEmpWarning))}
              className="h-8 gap-1.5 text-xs font-semibold cursor-pointer"
            >
              {saveEmpMutation.isPending ? "Saving to DB..." : editingEmp ? "Update in DB" : "Add Employee"}
            </Button>
          </div>
        </div>

        {/* Scrollable Form Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-background">
          <div className="max-w-5xl mx-auto bg-card border border-border rounded-xl shadow-xs p-5 sm:p-7 space-y-6 text-xs">
            {/* 1. Category Selector (Placed at top for Add New) */}
            {!editingEmp && (
              <div className="p-3.5 bg-muted/40 rounded-xl border space-y-2">
                <div className="flex items-center justify-between">
                  <label className="font-semibold text-xs text-foreground tracking-wide flex items-center gap-1.5">
                    <Layers className="w-4 h-4 text-primary" /> SELECT EMPLOYEE CATEGORY *
                  </label>
                  {!empForm.category && (
                    <span className="text-[11px] text-amber-600 dark:text-amber-400 font-medium animate-pulse">
                      * Please select a category first
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <button
                    type="button"
                    onClick={() => handleCategorySelect("staff")}
                    className={`p-2.5 rounded-lg border text-center transition-all ${empForm.category === "staff"
                        ? "bg-primary text-primary-foreground border-primary font-semibold shadow-sm"
                        : "bg-background hover:bg-muted/60 text-muted-foreground hover:text-foreground"
                      }`}
                  >
                    <div className="font-medium text-xs">Staff</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleCategorySelect("blue_collar")}
                    className={`p-2.5 rounded-lg border text-center transition-all ${empForm.category === "blue_collar"
                        ? "bg-primary text-primary-foreground border-primary font-semibold shadow-sm"
                        : "bg-background hover:bg-muted/60 text-muted-foreground hover:text-foreground"
                      }`}
                  >
                    <div className="font-medium text-xs">Blue Collar</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleCategorySelect("subcontractor")}
                    className={`p-2.5 rounded-lg border text-center transition-all ${empForm.category === "subcontractor"
                        ? "bg-primary text-primary-foreground border-primary font-semibold shadow-sm"
                        : "bg-background hover:bg-muted/60 text-muted-foreground hover:text-foreground"
                      }`}
                  >
                    <div className="font-medium text-xs">Subcontractor</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleCategorySelect("management")}
                    className={`p-2.5 rounded-lg border text-center transition-all ${empForm.category === "management"
                        ? "bg-primary text-primary-foreground border-primary font-semibold shadow-sm"
                        : "bg-background hover:bg-muted/60 text-muted-foreground hover:text-foreground"
                      }`}
                  >
                    <div className="font-medium text-xs">Others (Mgmt)</div>
                  </button>
                </div>
              </div>
            )}

            {/* Bulk Import option - appears only after Category is selected */}
            {!editingEmp && empForm.category && (
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 p-3.5 bg-emerald-500/10 border border-emerald-500/30 rounded-xl animate-in fade-in slide-in-from-top-1 shadow-xs">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-emerald-600/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-bold shrink-0">
                    <FileSpreadsheet className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="font-semibold text-xs text-foreground flex items-center gap-2">
                      Bulk Import {empForm.category === "staff" ? "Staff" : empForm.category === "blue_collar" ? "Blue Collar" : empForm.category === "subcontractor" ? "Subcontractor Labour" : "Management"} via Excel
                      <Badge variant="outline" className="text-[10px] bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30 font-medium">
                        Excel .xlsx
                      </Badge>
                    </h3>
                    <p className="text-[11px] text-muted-foreground mt-0.5">
                      Download the pre-formatted template for {empForm.category === "staff" ? "Staff" : empForm.category === "blue_collar" ? "Blue Collar" : empForm.category === "subcontractor" ? "Subcontractor Labour" : "Management"}, upload your data, and import all at once with duplicate checking or bulk override.
                    </p>
                  </div>
                </div>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => setBulkImportOpen(true)}
                  className="shrink-0 h-8 gap-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs cursor-pointer"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  Bulk Import Excel
                </Button>
              </div>
            )}

            {/* 2. EasyTimePro Biometric New Employee Suggestions & Reference Strip */}
            {!editingEmp && (
              <div className="space-y-2">
                {/* Collapsed / Dismissed state bar with Open Option */}
                {isBiometricBannerDismissed ? (
                  <div className="flex items-center justify-between p-2.5 bg-muted/40 border rounded-xl">
                    <div className="flex items-center gap-2">
                      <Sparkles className="w-3.5 h-3.5 text-muted-foreground" />
                      <span className="text-xs text-muted-foreground">
                        EasyTimePro biometric sync & employee lookup
                      </span>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setIsBiometricBannerDismissed(false)}
                      className="h-7 text-xs px-2.5 text-primary hover:text-primary font-medium"
                    >
                      Show Biometric Search
                    </Button>
                  </div>
                ) : (
                  <div className="p-3.5 bg-card border rounded-xl space-y-3 relative shadow-xs animate-in fade-in slide-in-from-top-1">
                    {/* Header */}
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <div className="w-6 h-6 rounded-full bg-muted flex items-center justify-center text-muted-foreground">
                          <Sparkles className="w-3.5 h-3.5" />
                        </div>
                        <span className="font-semibold text-xs text-foreground">
                          EasyTimePro Biometric Integration
                        </span>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            clearAttendanceApiCache("/personnel/api/employees");
                            refetchVendorEmployees();
                            toast.info("Refreshed EasyTimePro employees list");
                          }}
                          className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors"
                          title="Refresh from EasyTimePro Server"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${isVendorEmployeesLoading ? "animate-spin text-primary" : ""}`} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setIsBiometricBannerDismissed(true)}
                          className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted/50 transition-colors"
                          title="Close / Dismiss"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {/* Content */}
                    {isVendorEmployeesLoading ? (
                      <div className="flex items-center gap-2 text-xs text-muted-foreground py-1">
                        <RefreshCw className="w-3.5 h-3.5 animate-spin text-muted-foreground" />
                        <span>Checking EasyTimePro biometric server for new employees...</span>
                      </div>
                    ) : newBiometricEmployees.length > 0 ? (
                      <div className="space-y-2.5">
                        <p className="text-[11px] text-muted-foreground">
                          {empForm.category ? (
                            <>
                              Search and select a biometric employee below to auto-fill into the <span className="font-semibold text-primary capitalize">{empForm.category === "management" ? "Others (Mgmt)" : empForm.category}</span> form:
                            </>
                          ) : (
                            <span className="text-muted-foreground font-medium">
                              ⚠️ Please select an Employee Category above first before choosing biometric data to auto-fill.
                            </span>
                          )}
                        </p>

                        {/* Search Bar with Floating Autocomplete Dropdown */}
                        <div className="relative">
                          <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
                          <Input
                            type="text"
                            value={biometricSearchQuery}
                            onFocus={() => setIsBiometricDropdownOpen(true)}
                            onBlur={() => setTimeout(() => setIsBiometricDropdownOpen(false), 250)}
                            onChange={(e) => {
                              setBiometricSearchQuery(e.target.value);
                              setIsBiometricDropdownOpen(true);
                            }}
                            placeholder="Type employee code (#) or name to search..."
                            className="h-8 text-xs pl-8 pr-7 bg-background border-muted-foreground/30 focus-visible:ring-1"
                          />
                          {biometricSearchQuery && (
                            <button
                              type="button"
                              onClick={() => {
                                setBiometricSearchQuery("");
                                setIsBiometricDropdownOpen(false);
                              }}
                              className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground p-0.5"
                              title="Clear search"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          )}

                          {/* Autocomplete Search Dropdown */}
                          {isBiometricDropdownOpen && biometricSearchQuery.trim().length > 0 && (
                            <div className="absolute left-0 right-0 top-full mt-1.5 z-50 bg-popover text-popover-foreground border border-border rounded-lg shadow-xl overflow-hidden max-h-56 overflow-y-auto animate-in fade-in zoom-in-95">
                              <div className="p-1 space-y-0.5">
                                {filteredBiometricEmployees.length > 0 ? (
                                  filteredBiometricEmployees.map((apiEmp: any) => {
                                    const rawCode = String(apiEmp.emp_code || apiEmp.id || "").trim();
                                    const rawFirst = String(apiEmp.first_name || "").trim();
                                    const rawLast = String(apiEmp.last_name || "").trim();
                                    const displayName = [rawFirst, rawLast].filter(Boolean).join(" ") || rawFirst || rawCode;
                                    const isSelected = selectedBiometricRef?.emp_code === rawCode || (empForm.emp_code === rawCode && Boolean(selectedBiometricRef));
                                    const deptName = apiEmp.department?.dept_name || apiEmp.department || "";
                                    const posName = apiEmp.position?.position_name || apiEmp.position || "";

                                    return (
                                      <button
                                        key={rawCode}
                                        type="button"
                                        onMouseDown={(e) => {
                                          e.preventDefault();
                                          handleSelectBiometricEmp(apiEmp);
                                        }}
                                        className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-md text-xs text-left transition-colors cursor-pointer ${isSelected
                                            ? "bg-primary text-primary-foreground font-medium"
                                            : "hover:bg-muted/80 text-foreground"
                                          }`}
                                      >
                                        <div className="flex items-center gap-2 min-w-0">
                                          {isSelected ? (
                                            <Check className="w-3.5 h-3.5 shrink-0" />
                                          ) : (
                                            <Badge variant="outline" className="px-1.5 py-0 text-[10px] font-mono font-bold shrink-0">
                                              #{rawCode}
                                            </Badge>
                                          )}
                                          <span className="font-medium truncate">{displayName}</span>
                                        </div>
                                        <div className="flex items-center gap-1.5 shrink-0 text-[10px] opacity-80">
                                          {deptName && (
                                            <span className="px-1.5 py-0.5 bg-muted rounded">
                                              {typeof deptName === "object" ? deptName.dept_name : deptName}
                                            </span>
                                          )}
                                          {posName && (
                                            <span className="px-1.5 py-0.5 bg-muted/60 rounded hidden sm:inline">
                                              {typeof posName === "object" ? posName.position_name : posName}
                                            </span>
                                          )}
                                        </div>
                                      </button>
                                    );
                                  })
                                ) : (
                                  <div className="p-3 text-center text-xs text-muted-foreground">
                                    No biometric employees found matching "<span className="font-semibold text-foreground">{biometricSearchQuery}</span>"
                                  </div>
                                )}
                              </div>
                            </div>
                          )}
                        </div>

                        {/* Selected Biometric Employee Pill & Details */}
                        {selectedBiometricRef && (
                          <div className="space-y-2">
                            <div className="flex items-center justify-between p-2.5 bg-primary/10 border border-primary/30 rounded-lg text-xs">
                              <div className="flex items-center gap-2 min-w-0">
                                <Check className="w-3.5 h-3.5 text-primary shrink-0" />
                                <span className="font-medium text-foreground truncate">
                                  Auto-filled: <span className="font-mono font-bold text-primary">#{selectedBiometricRef.emp_code}</span> — {[selectedBiometricRef.first_name, selectedBiometricRef.last_name].filter(Boolean).join(" ")}
                                </span>
                                {(selectedBiometricRef.department?.dept_name || selectedBiometricRef.department) && (
                                  <Badge variant="outline" className="text-[10px] py-0 px-1 text-muted-foreground">
                                    {typeof selectedBiometricRef.department === "object" ? selectedBiometricRef.department?.dept_name : selectedBiometricRef.department}
                                  </Badge>
                                )}
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedBiometricRef(null);
                                  setEmpForm((prev) => ({ ...prev, emp_code: "", first_name: "" }));
                                  toast.info("Cleared biometric selection");
                                }}
                                className="p-1 text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded transition-colors"
                                title="Clear Selection"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>

                            {/* Reference Metadata Details */}
                            <div className="p-2.5 bg-background/80 rounded-lg border text-xs space-y-1.5">
                              <div className="flex items-center justify-between">
                                <span className="font-medium text-muted-foreground flex items-center gap-1 text-[11px]">
                                  <Info className="w-3.5 h-3.5 text-primary" /> EasyTimePro Reference Data for #{selectedBiometricRef.emp_code}:
                                </span>
                                <span className="text-[10px] text-muted-foreground italic">
                                  Reference only (Code & Name auto-filled)
                                </span>
                              </div>

                              <div className="flex flex-wrap gap-1.5">
                                {(selectedBiometricRef.department?.dept_name || selectedBiometricRef.department) && (
                                  <span className="px-2 py-0.5 bg-muted rounded text-[11px] text-foreground">
                                    🏢 Dept: <b>{typeof selectedBiometricRef.department === "object" ? selectedBiometricRef.department?.dept_name : selectedBiometricRef.department}</b>
                                  </span>
                                )}
                                {(selectedBiometricRef.position?.position_name || selectedBiometricRef.position) && (
                                  <span className="px-2 py-0.5 bg-muted rounded text-[11px] text-foreground">
                                    💼 Position: <b>{typeof selectedBiometricRef.position === "object" ? selectedBiometricRef.position?.position_name : selectedBiometricRef.position}</b>
                                  </span>
                                )}
                                {selectedBiometricRef.card_no && (
                                  <span className="px-2 py-0.5 bg-muted rounded text-[11px] text-foreground">
                                    💳 Card: <b>{selectedBiometricRef.card_no}</b>
                                  </span>
                                )}
                                {selectedBiometricRef.hire_date && (
                                  <span className="px-2 py-0.5 bg-muted rounded text-[11px] text-foreground">
                                    📅 DOJ: <b>{selectedBiometricRef.hire_date}</b>
                                  </span>
                                )}
                                {selectedBiometricRef.mobile && (
                                  <span className="px-2 py-0.5 bg-muted rounded text-[11px] text-foreground">
                                    📞 Mobile: <b>{selectedBiometricRef.mobile}</b>
                                  </span>
                                )}
                                {selectedBiometricRef.gender && (
                                  <span className="px-2 py-0.5 bg-muted rounded text-[11px] text-foreground">
                                    🚻 Gender: <b>{selectedBiometricRef.gender === "M" ? "Male" : selectedBiometricRef.gender === "F" ? "Female" : selectedBiometricRef.gender}</b>
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="flex items-center justify-between text-xs text-muted-foreground py-0.5">
                        <span className="flex items-center gap-1.5">
                          <CheckCircle2 className="w-4 h-4 text-green-500" />
                          All biometric employees from EasyTimePro server are already registered in the database.
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* 3. Placeholder when no category is selected yet */}
            {!activeCategory && (
              <div className="border border-dashed rounded-xl p-8 bg-muted/20 text-center space-y-2 animate-in fade-in">
                <div className="w-10 h-10 rounded-full bg-primary/10 text-primary mx-auto flex items-center justify-center">
                  <Layers className="w-5 h-5" />
                </div>
                <div className="font-semibold text-sm text-foreground">Select an Employee Category to Begin</div>
                <p className="text-xs text-muted-foreground max-w-md mx-auto">
                  Please click one of the category buttons above (<span className="font-medium text-foreground">Staff</span>, <span className="font-medium text-foreground">Blue Collar</span>, <span className="font-medium text-foreground">Subcontractor</span>, or <span className="font-medium text-foreground">Others (Mgmt)</span>) to start filling the employee profile.
                </p>
              </div>
            )}

            {/* ========================================================================= */}
            {/* 1. CATEGORY: STAFF (vme_staff) */}
            {/* ========================================================================= */}
            {activeCategory === "staff" && (
              <div className="space-y-6">
                {/* SECTION: WORK & BASIC INFO */}
                <div className="border rounded-xl p-4 bg-card shadow-sm space-y-3">
                  <div className="flex items-center gap-2 border-b pb-2 text-foreground font-semibold text-xs">
                    <Briefcase className="w-4 h-4 text-primary" /> WORK & BASIC INFO
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="font-semibold block mb-1">EMP. NO *</label>
                      <Input
                        value={empForm.emp_code}
                        disabled={Boolean(editingEmp)}
                        onChange={(e) => setEmpForm({ ...empForm, emp_code: e.target.value })}
                        placeholder="e.g. 00123"
                        className={`h-8 text-xs font-mono ${duplicateEmpWarning ? "border-destructive ring-1 ring-destructive/40 bg-destructive/5" : ""}`}
                      />
                      {duplicateEmpWarning && (
                        <div className="flex items-start gap-1.5 mt-1.5 p-1.5 rounded-md bg-destructive/10 border border-destructive/20 text-destructive text-[11px] leading-tight">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                          <span>{duplicateEmpWarning.message}</span>
                        </div>
                      )}
                    </div>
                    <div>
                      <label className="font-semibold block mb-1">NAME *</label>
                      <Input
                        value={empForm.first_name}
                        onChange={(e) => setEmpForm({ ...empForm, first_name: e.target.value })}
                        placeholder="Full Name"
                        className="h-8 text-xs"
                      />
                    </div>
                    <div>
                      <label className="font-semibold block mb-1">EMPLOYMENT STATUS *</label>
                      <Select
                        value={empForm.status || ""}
                        onValueChange={(val) => setEmpForm({ ...empForm, status: val })}
                      >
                        <SelectTrigger className="h-8 text-xs bg-background"><SelectValue placeholder="Select Status" /></SelectTrigger>
                        <SelectContent>
                          <ToggleSelectItem value="Active" currentValue={empForm.status} onValueChange={(val) => setEmpForm({ ...empForm, status: val })}>Active</ToggleSelectItem>
                          <ToggleSelectItem value="Inactive" currentValue={empForm.status} onValueChange={(val) => setEmpForm({ ...empForm, status: val })}>Inactive</ToggleSelectItem>
                          <ToggleSelectItem value="Relieved" currentValue={empForm.status} onValueChange={(val) => setEmpForm({ ...empForm, status: val })}>Relieved</ToggleSelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    {/* DEPARTMENT DROPDOWN */}
                    <div>
                      <label className="font-semibold block mb-1">DEPARTMENT *</label>
                      <Select
                        value={empForm.department || ""}
                        onValueChange={(val) => setEmpForm({ ...empForm, department: val })}
                      >
                        <SelectTrigger className="h-8 text-xs bg-background">
                          <SelectValue placeholder="Select Department" />
                        </SelectTrigger>
                        <SelectContent className="max-h-60">
                          {empForm.department && !departmentOptions.some((d) => d.name.toLowerCase() === (empForm.department || "").toLowerCase()) && (
                            <ToggleSelectItem value={empForm.department} currentValue={empForm.department} onValueChange={(val) => setEmpForm({ ...empForm, department: val })}>
                              {empForm.department}
                            </ToggleSelectItem>
                          )}
                          {departmentOptions.map((dept) => (
                            <ToggleSelectItem key={dept.code + dept.name} value={dept.name} currentValue={empForm.department} onValueChange={(val) => setEmpForm({ ...empForm, department: val })}>
                              {dept.name} ({dept.code})
                            </ToggleSelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    {/* DESIGNATION DROPDOWN */}
                    <div>
                      <label className="font-semibold block mb-1">DESIGNATION *</label>
                      <Select
                        value={empForm.designation || ""}
                        onValueChange={(val) => setEmpForm({ ...empForm, designation: val })}
                      >
                        <SelectTrigger className="h-8 text-xs bg-background">
                          <SelectValue placeholder="Select Designation" />
                        </SelectTrigger>
                        <SelectContent className="max-h-60">
                          {empForm.designation && !designationOptions.some((p) => p.name.toLowerCase() === (empForm.designation || "").toLowerCase()) && (
                            <ToggleSelectItem value={empForm.designation} currentValue={empForm.designation} onValueChange={(val) => setEmpForm({ ...empForm, designation: val })}>
                              {empForm.designation}
                            </ToggleSelectItem>
                          )}
                          {designationOptions.map((desig) => (
                            <ToggleSelectItem key={desig.code + desig.name} value={desig.name} currentValue={empForm.designation} onValueChange={(val) => setEmpForm({ ...empForm, designation: val })}>
                              {desig.name} ({desig.code})
                            </ToggleSelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    {/* WORKING LOCATION DROPDOWN */}
                    <div>
                      <label className="font-semibold block mb-1">WORKING LOCATION *</label>
                      <Select
                        value={empForm.location || ""}
                        onValueChange={(val) => setEmpForm({ ...empForm, location: val })}
                      >
                        <SelectTrigger className="h-8 text-xs bg-background">
                          <SelectValue placeholder="Select Location" />
                        </SelectTrigger>
                        <SelectContent className="max-h-60">
                          {empForm.location && !locationOptions.some((l) => l.name.toLowerCase() === (empForm.location || "").toLowerCase()) && (
                            <ToggleSelectItem value={empForm.location} currentValue={empForm.location} onValueChange={(val) => setEmpForm({ ...empForm, location: val })}>
                              {empForm.location}
                            </ToggleSelectItem>
                          )}
                          {locationOptions.map((loc) => (
                            <ToggleSelectItem key={loc.code + loc.name} value={loc.name} currentValue={empForm.location} onValueChange={(val) => setEmpForm({ ...empForm, location: val })}>
                              {loc.name} ({loc.code})
                            </ToggleSelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                </div>

                {/* SECTION: PERSONAL & STATUTORY DETAILS */}
                <div className="border rounded-xl p-4 bg-card shadow-sm space-y-3">
                  <div className="flex items-center gap-2 border-b pb-2 text-foreground font-semibold text-xs">
                    <User className="w-4 h-4 text-primary" /> PERSONAL & STATUTORY DETAILS
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                    <div>
                      <label className="font-semibold block mb-1">DATE OF BIRTH (YYYY-MM-DD) *</label>
                      <Input
                        type="date"
                        value={empForm.dob || ""}
                        onChange={(e) => handleDobChange(e.target.value)}
                        className="h-8 text-xs"
                      />
                    </div>
                    <div>
                      <label className="font-semibold block mb-1">AGE (YEARS) *</label>
                      <Input
                        type="number"
                        value={empForm.age || ""}
                        onChange={(e) => setEmpForm({ ...empForm, age: e.target.value })}
                        placeholder="Auto / Manual"
                        className="h-8 text-xs"
                      />
                    </div>
                    <div>
                      <label className="font-semibold block mb-1">DATE OF JOINING (YYYY-MM-DD) *</label>
                      <Input
                        type="date"
                        value={empForm.doj || ""}
                        onChange={(e) => setEmpForm({ ...empForm, doj: e.target.value })}
                        className="h-8 text-xs"
                      />
                    </div>
                    <div>
                      <label className="font-semibold block mb-1">MOBILE NUMBER *</label>
                      <Input
                        value={empForm.mobile || ""}
                        onChange={(e) => setEmpForm({ ...empForm, mobile: e.target.value })}
                        placeholder="10-digit Mobile"
                        className="h-8 text-xs"
                      />
                    </div>
                    <div>
                      <label className="font-semibold block mb-1">FATHER NAME *</label>
                      <Input
                        value={empForm.father_name || ""}
                        onChange={(e) => setEmpForm({ ...empForm, father_name: e.target.value })}
                        placeholder="Father Name"
                        className="h-8 text-xs"
                      />
                    </div>
                    <div>
                      <label className="font-semibold block mb-1">BLOOD GROUP *</label>
                      <Select
                        value={empForm.blood_group || ""}
                        onValueChange={(val) => setEmpForm({ ...empForm, blood_group: val })}
                      >
                        <SelectTrigger className="h-8 text-xs bg-background"><SelectValue placeholder="Select Blood Group" /></SelectTrigger>
                        <SelectContent>
                          {["A+", "A-", "B+", "B-", "O+", "O-", "AB+", "AB-"].map((bg) => (
                            <ToggleSelectItem key={bg} value={bg} currentValue={empForm.blood_group} onValueChange={(val) => setEmpForm({ ...empForm, blood_group: val })}>
                              {bg}
                            </ToggleSelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <label className="font-semibold block mb-1">MARITAL STATUS *</label>
                      <Select
                        value={empForm.marital_status || ""}
                        onValueChange={(val) => setEmpForm({ ...empForm, marital_status: val })}
                      >
                        <SelectTrigger className="h-8 text-xs bg-background"><SelectValue placeholder="Select Marital Status" /></SelectTrigger>
                        <SelectContent>
                          <ToggleSelectItem value="Single" currentValue={empForm.marital_status} onValueChange={(val) => setEmpForm({ ...empForm, marital_status: val })}>Single</ToggleSelectItem>
                          <ToggleSelectItem value="Married" currentValue={empForm.marital_status} onValueChange={(val) => setEmpForm({ ...empForm, marital_status: val })}>Married</ToggleSelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    {empForm.marital_status === "Married" && (
                      <div>
                        <label className="font-semibold block mb-1 text-primary">MARRIAGE DATE</label>
                        <Input
                          type="date"
                          value={empForm.marriage_date || ""}
                          onChange={(e) => setEmpForm({ ...empForm, marriage_date: e.target.value })}
                          className="h-8 text-xs border-primary/50"
                        />
                      </div>
                    )}
                    <div>
                      <label className="font-semibold block mb-1">AADHAR NUMBER *</label>
                      <Input
                        value={empForm.aadhar_number || ""}
                        onChange={(e) => setEmpForm({ ...empForm, aadhar_number: e.target.value })}
                        placeholder="12-digit Aadhar"
                        className="h-8 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="font-semibold block mb-1">PAN NUMBER</label>
                      <Input
                        value={empForm.pan_number || ""}
                        onChange={(e) => setEmpForm({ ...empForm, pan_number: e.target.value.toUpperCase() })}
                        placeholder="10-digit PAN"
                        className="h-8 text-xs font-mono uppercase"
                      />
                    </div>
                    <div>
                      <label className="font-semibold block mb-1">UAN NUMBER</label>
                      <Input
                        value={empForm.uan_number || ""}
                        onChange={(e) => setEmpForm({ ...empForm, uan_number: e.target.value })}
                        placeholder="UAN Number"
                        className="h-8 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="font-semibold block mb-1">EPF NUMBER</label>
                      <Input
                        value={empForm.epf_number || ""}
                        onChange={(e) => setEmpForm({ ...empForm, epf_number: e.target.value })}
                        placeholder="EPF Number"
                        className="h-8 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="font-semibold block mb-1">ESI NUMBER</label>
                      <Input
                        value={empForm.esi_number || ""}
                        onChange={(e) => setEmpForm({ ...empForm, esi_number: e.target.value })}
                        placeholder="ESI Number"
                        className="h-8 text-xs font-mono"
                      />
                    </div>
                  </div>
                </div>

                {/* SECTION: UNIFORM & SIZES */}
                <div className="border rounded-xl p-4 bg-card shadow-sm space-y-3">
                  <div className="flex items-center gap-2 border-b pb-2 text-foreground font-semibold text-xs">
                    <Sparkles className="w-4 h-4 text-primary" /> UNIFORM SIZES
                  </div>
                  <div className="grid grid-cols-3 gap-3">
                    <div>
                      <label className="font-semibold block mb-1">SHIRT SIZE</label>
                      <Input
                        value={empForm.shirt_size || ""}
                        onChange={(e) => setEmpForm({ ...empForm, shirt_size: e.target.value })}
                        placeholder="e.g. M, L, XL, 40"
                        className="h-8 text-xs"
                      />
                    </div>
                    <div>
                      <label className="font-semibold block mb-1">PANT SIZE</label>
                      <Input
                        value={empForm.pant_size || ""}
                        onChange={(e) => setEmpForm({ ...empForm, pant_size: e.target.value })}
                        placeholder="e.g. 32, 34, 36"
                        className="h-8 text-xs"
                      />
                    </div>
                    <div>
                      <label className="font-semibold block mb-1">SHOE SIZE</label>
                      <Input
                        value={empForm.shoe_size || ""}
                        onChange={(e) => setEmpForm({ ...empForm, shoe_size: e.target.value })}
                        placeholder="e.g. 7, 8, 9, 10"
                        className="h-8 text-xs"
                      />
                    </div>
                  </div>
                </div>

                {/* SECTION: EMERGENCY DETAILS */}
                <div className="border rounded-xl p-4 bg-card shadow-sm space-y-3">
                  <div className="flex items-center gap-2 border-b pb-2 text-foreground font-semibold text-xs">
                    <ShieldAlert className="w-4 h-4 text-destructive" /> EMERGENCY DETAILS
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="font-semibold block mb-1">CONTACT NUMBER</label>
                      <Input
                        value={empForm.emergency_contact_phone || ""}
                        onChange={(e) => setEmpForm({ ...empForm, emergency_contact_phone: e.target.value })}
                        placeholder="Emergency Phone"
                        className="h-8 text-xs"
                      />
                    </div>
                    <div>
                      <label className="font-semibold block mb-1">NAME</label>
                      <Input
                        value={empForm.emergency_contact_name || ""}
                        onChange={(e) => setEmpForm({ ...empForm, emergency_contact_name: e.target.value })}
                        placeholder="Contact Person Name"
                        className="h-8 text-xs"
                      />
                    </div>
                    <div>
                      <label className="font-semibold block mb-1">RELATION</label>
                      <Input
                        value={empForm.emergency_contact_relation || ""}
                        onChange={(e) => setEmpForm({ ...empForm, emergency_contact_relation: e.target.value })}
                        placeholder="e.g. Father / Spouse / Brother"
                        className="h-8 text-xs"
                      />
                    </div>
                  </div>
                </div>

                {/* SECTION: CONTACT & ADDRESSES */}
                <div className="border rounded-xl p-4 bg-card shadow-sm space-y-3">
                  <div className="flex items-center justify-between border-b pb-2">
                    <div className="flex items-center gap-2 text-foreground font-semibold text-xs">
                      <MapPin className="w-4 h-4 text-primary" /> ADDRESS & COMMUNICATION
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={handleCopyAddress}
                      className="h-6 text-[11px] text-primary gap-1"
                    >
                      <Copy className="w-3 h-3" /> Copy Present to Permanent
                    </Button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="font-semibold block mb-1">PRESENT ADDRESS</label>
                      <Textarea
                        value={empForm.present_address || ""}
                        onChange={(e) => setEmpForm({ ...empForm, present_address: e.target.value })}
                        placeholder="Current residential address"
                        className="text-xs min-h-[60px]"
                      />
                    </div>
                    <div>
                      <label className="font-semibold block mb-1">PERMANENT ADDRESS</label>
                      <Textarea
                        value={empForm.permanent_address || ""}
                        onChange={(e) => setEmpForm({ ...empForm, permanent_address: e.target.value })}
                        placeholder="Permanent native address"
                        className="text-xs min-h-[60px]"
                      />
                    </div>
                    <div>
                      <label className="font-semibold block mb-1">E.MAIL ADDRESS</label>
                      <Input
                        type="email"
                        value={empForm.email || ""}
                        onChange={(e) => setEmpForm({ ...empForm, email: e.target.value })}
                        placeholder="name@vme.in"
                        className="h-8 text-xs"
                      />
                    </div>
                    <div>
                      <label className="font-semibold block mb-1">LANGUAGES KNOWN</label>
                      <Input
                        value={empForm.languages_known || ""}
                        onChange={(e) => setEmpForm({ ...empForm, languages_known: e.target.value })}
                        placeholder="e.g. English, Tamil, Hindi"
                        className="h-8 text-xs"
                      />
                    </div>
                  </div>
                </div>

                {/* SECTION: EDUCATION & EXPERIENCE */}
                <div className="border rounded-xl p-4 bg-card shadow-sm space-y-3">
                  <div className="flex items-center gap-2 border-b pb-2 text-foreground font-semibold text-xs">
                    <GraduationCap className="w-4 h-4 text-primary" /> EDUCATIONAL QUALIFICATION & EXPERIENCE
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                    <div className="sm:col-span-3">
                      <label className="font-semibold block mb-1">EDUCATION QUALIFICATION</label>
                      <Input
                        value={empForm.education || ""}
                        onChange={(e) => setEmpForm({ ...empForm, education: e.target.value })}
                        placeholder="Degree / Diploma / SSLC / HSC"
                        className="h-8 text-xs"
                      />
                    </div>
                    <div>
                      <label className="font-semibold block mb-1">YEAR</label>
                      <Input
                        value={empForm.education_year || ""}
                        onChange={(e) => setEmpForm({ ...empForm, education_year: e.target.value })}
                        placeholder="e.g. 2018"
                        className="h-8 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="font-semibold block mb-1">PREVIOUS EXP. (YEARS)</label>
                      <Input
                        type="number"
                        step="0.1"
                        value={empForm.previous_exp_years ?? ""}
                        onChange={(e) => handleExpFieldChange("previous_exp_years", e.target.value)}
                        placeholder="e.g. 3.5"
                        className="h-8 text-xs"
                      />
                    </div>
                    <div>
                      <label className="font-semibold block mb-1">PREVIOUS COMPANY</label>
                      <Input
                        value={empForm.previous_company || ""}
                        onChange={(e) => setEmpForm({ ...empForm, previous_company: e.target.value })}
                        placeholder="Previous Employer"
                        className="h-8 text-xs"
                      />
                    </div>
                    <div>
                      <label className="font-semibold block mb-1">LAST EXP. (YEARS)</label>
                      <Input
                        type="number"
                        step="0.1"
                        value={empForm.last_exp_years ?? ""}
                        onChange={(e) => handleExpFieldChange("last_exp_years", e.target.value)}
                        placeholder="e.g. 2.0"
                        className="h-8 text-xs"
                      />
                    </div>
                    <div>
                      <label className="font-semibold block mb-1">TOTAL EXP. (YEARS)</label>
                      <Input
                        value={empForm.total_experience_years ?? ""}
                        onChange={(e) => setEmpForm({ ...empForm, total_experience_years: e.target.value })}
                        placeholder="Auto / Total"
                        className="h-8 text-xs font-semibold bg-muted/30"
                      />
                    </div>
                    <div className="sm:col-span-4">
                      <label className="font-semibold block mb-1">VME PRECAST WORKING EXPERIENCE</label>
                      <Input
                        value={empForm.vme_experience || ""}
                        onChange={(e) => setEmpForm({ ...empForm, vme_experience: e.target.value })}
                        placeholder="e.g. 2 years as Quality Control Lead"
                        className="h-8 text-xs"
                      />
                    </div>
                  </div>
                </div>

                {/* SECTION: BANK DETAILS */}
                <div className="border rounded-xl p-4 bg-card shadow-sm space-y-3">
                  <div className="flex items-center gap-2 border-b pb-2 text-foreground font-semibold text-xs">
                    <CreditCard className="w-4 h-4 text-primary" /> BANK DETAILS
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 sm:grid-cols-4 gap-3">
                    <div>
                      <label className="font-semibold block mb-1">BANK NAME *</label>
                      <Input
                        value={empForm.bank_name || ""}
                        onChange={(e) => setEmpForm({ ...empForm, bank_name: e.target.value })}
                        placeholder="e.g. HDFC / SBI / ICICI"
                        className="h-8 text-xs"
                      />
                    </div>
                    <div>
                      <label className="font-semibold block mb-1">ACCOUNT NUMBER *</label>
                      <Input
                        value={empForm.account_number || ""}
                        onChange={(e) => setEmpForm({ ...empForm, account_number: e.target.value })}
                        placeholder="Account Number"
                        className="h-8 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="font-semibold block mb-1">BRANCH *</label>
                      <Input
                        value={empForm.branch || ""}
                        onChange={(e) => setEmpForm({ ...empForm, branch: e.target.value })}
                        placeholder="Branch Name"
                        className="h-8 text-xs"
                      />
                    </div>
                    <div>
                      <label className="font-semibold block mb-1">IFSC CODE *</label>
                      <Input
                        value={empForm.ifsc_code || ""}
                        onChange={(e) => setEmpForm({ ...empForm, ifsc_code: e.target.value.toUpperCase() })}
                        placeholder="IFSC Code"
                        className="h-8 text-xs font-mono uppercase"
                      />
                    </div>
                  </div>
                </div>

                {/* SECTION: FIXED SALARY DETAILS (EARNINGS AUTO-CALCULATIONS) */}
                <div className="border rounded-xl p-4 bg-card shadow-sm space-y-3">
                  <div className="flex items-center justify-between border-b pb-2">
                    <div className="flex items-center gap-2 text-foreground font-semibold text-xs">
                      <DollarSign className="w-4 h-4 text-emerald-600" /> FIXED SALARY DETAILS
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="font-semibold block mb-1 text-primary">FIXED SALARY *</label>
                      <Input
                        type="number"
                        value={empForm.fixed_salary ?? ""}
                        onChange={(e) => handleFixedSalaryChange(e.target.value)}
                        placeholder="Enter Fixed Salary"
                        className="h-8 text-xs font-mono font-semibold border-primary/50"
                      />
                    </div>
                    <div>
                      <label className="font-semibold block mb-1">BASIC *</label>
                      <Input
                        type="number"
                        value={empForm.basic_salary ?? ""}
                        onChange={(e) => handleBasicChange(e.target.value)}
                        placeholder="Auto Basic"
                        className="h-8 text-xs font-mono bg-muted/20"
                      />
                    </div>
                    <div>
                      <label className="font-semibold block mb-1">HOUSE RENT ALLOWANCE *</label>
                      <Input
                        type="number"
                        value={empForm.hra ?? ""}
                        disabled
                        placeholder="Auto HRA"
                        className="h-8 text-xs font-mono bg-muted/40"
                      />
                    </div>
                    <div>
                      <label className="font-semibold block mb-1">MEDICAL ALLOWANCE *</label>
                      <Input
                        type="number"
                        value={empForm.medical_allowance ?? ""}
                        onChange={(e) => handleAllowanceChange("medical_allowance", e.target.value)}
                        placeholder="0"
                        className="h-8 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="font-semibold block mb-1">TRAVELLING ALLOWANCE *</label>
                      <Input
                        type="number"
                        value={empForm.travelling_allowance ?? ""}
                        onChange={(e) => handleAllowanceChange("travelling_allowance", e.target.value)}
                        placeholder="0"
                        className="h-8 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="font-semibold block mb-1">SPECIAL ALLOWANCE *</label>
                      <Input
                        type="number"
                        value={empForm.special_allowance ?? ""}
                        disabled
                        placeholder="Auto Special"
                        className="h-8 text-xs font-mono bg-muted/40"
                      />
                    </div>
                    <div>
                      <label className="font-semibold block mb-1">OVER TIME RATE PER HOUR</label>
                      <Input
                        type="number"
                        value={empForm.overtime_rate_per_hour ?? ""}
                        onChange={(e) => setEmpForm({ ...empForm, overtime_rate_per_hour: e.target.value })}
                        placeholder="Enter OT Rate"
                        className="h-8 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="font-semibold block mb-1">PROFESSIONAL TAX</label>
                      <Input
                        type="number"
                        value={empForm.professional_tax ?? ""}
                        onChange={(e) => setEmpForm({ ...empForm, professional_tax: e.target.value })}
                        placeholder="Enter PT"
                        className="h-8 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="font-semibold block mb-1 text-emerald-600">GROSS SALARY *</label>
                      <Input
                        type="number"
                        value={empForm.gross_salary ?? ""}
                        disabled
                        placeholder="Auto Gross"
                        className="h-8 text-xs font-mono font-bold bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300"
                      />
                    </div>
                  </div>
                </div>

                {/* SECTION: LOGIN CREDENTIALS (ESS PORTAL) */}
                <div className="border rounded-xl p-4 bg-card shadow-sm space-y-3">
                  <div className="flex items-center gap-2 border-b pb-2 text-foreground font-semibold text-xs">
                    <KeyRound className="w-4 h-4 text-primary" /> LOGIN CREDENTIALS (ESS PORTAL)
                  </div>
                  <div className="space-y-2">
                    <p className="text-[11px] text-muted-foreground">
                      {editingEmp
                        ? "Leave password field blank to keep current credentials. Enter a new password below to reset employee portal access."
                        : `Default password is set to employee ID (${empForm.emp_code || "EMP_ID"}). You can optionally specify a custom password below.`}
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="font-semibold block mb-1">
                          {editingEmp ? "RESET PASSWORD" : "CUSTOM PASSWORD (OPTIONAL)"}
                        </label>
                        <div className="relative">
                          <Input
                            type={showPassword ? "text" : "password"}
                            value={empForm.password || ""}
                            onChange={(e) => setEmpForm({ ...empForm, password: e.target.value })}
                            placeholder={editingEmp ? "Leave blank to keep unchanged" : "Leave blank to default to Emp ID"}
                            autoComplete="new-password"
                            name="new-emp-custom-password-staff"
                            className="h-8 text-xs font-mono pr-8"
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword(!showPassword)}
                            className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                          >
                            {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* ========================================================================= */}
            {/* 2. CATEGORY: BLUE COLLAR EMPLOYEE (blue_collar_employees) */}
            {/* ========================================================================= */}
            {activeCategory === "blue_collar" && (
              <div className="space-y-6">
                {/* SECTION: WORK & BASIC INFO */}
                <div className="border rounded-xl p-4 bg-card shadow-sm space-y-3">
                  <div className="flex items-center gap-2 border-b pb-2 text-foreground font-semibold text-xs">
                    <Briefcase className="w-4 h-4 text-primary" /> BASIC & PLACEMENT INFO
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="font-semibold block mb-1">EMP. NO *</label>
                      <Input
                        value={empForm.emp_code}
                        disabled={Boolean(editingEmp)}
                        onChange={(e) => setEmpForm({ ...empForm, emp_code: e.target.value })}
                        placeholder="e.g. BC-001"
                        className={`h-8 text-xs font-mono ${duplicateEmpWarning ? "border-destructive ring-1 ring-destructive/40 bg-destructive/5" : ""}`}
                      />
                      {duplicateEmpWarning && (
                        <div className="flex items-start gap-1.5 mt-1.5 p-1.5 rounded-md bg-destructive/10 border border-destructive/20 text-destructive text-[11px] leading-tight">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                          <span>{duplicateEmpWarning.message}</span>
                        </div>
                      )}
                    </div>
                    <div>
                      <label className="font-semibold block mb-1">NAME *</label>
                      <Input
                        value={empForm.first_name}
                        onChange={(e) => setEmpForm({ ...empForm, first_name: e.target.value })}
                        placeholder="Worker Name"
                        className="h-8 text-xs"
                      />
                    </div>
                    <div>
                      <label className="font-semibold block mb-1">EMPLOYMENT STATUS *</label>
                      <Select
                        value={empForm.status || ""}
                        onValueChange={(val) => setEmpForm({ ...empForm, status: val })}
                      >
                        <SelectTrigger className="h-8 text-xs bg-background"><SelectValue placeholder="Select Status" /></SelectTrigger>
                        <SelectContent>
                          <ToggleSelectItem value="Active" currentValue={empForm.status} onValueChange={(val) => setEmpForm({ ...empForm, status: val })}>Active</ToggleSelectItem>
                          <ToggleSelectItem value="Inactive" currentValue={empForm.status} onValueChange={(val) => setEmpForm({ ...empForm, status: val })}>Inactive</ToggleSelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    {/* DEPARTMENT DROPDOWN */}
                    <div>
                      <label className="font-semibold block mb-1">DEPARTMENT *</label>
                      <Select
                        value={empForm.department || ""}
                        onValueChange={(val) => setEmpForm({ ...empForm, department: val })}
                      >
                        <SelectTrigger className="h-8 text-xs bg-background">
                          <SelectValue placeholder="Select Department" />
                        </SelectTrigger>
                        <SelectContent className="max-h-60">
                          {empForm.department && !departmentOptions.some((d) => d.name.toLowerCase() === (empForm.department || "").toLowerCase()) && (
                            <ToggleSelectItem value={empForm.department} currentValue={empForm.department} onValueChange={(val) => setEmpForm({ ...empForm, department: val })}>
                              {empForm.department}
                            </ToggleSelectItem>
                          )}
                          {departmentOptions.map((dept) => (
                            <ToggleSelectItem key={dept.code + dept.name} value={dept.name} currentValue={empForm.department} onValueChange={(val) => setEmpForm({ ...empForm, department: val })}>
                              {dept.name} ({dept.code})
                            </ToggleSelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    {/* DESIGNATION DROPDOWN */}
                    <div>
                      <label className="font-semibold block mb-1">DESIGNATION *</label>
                      <Select
                        value={empForm.designation || ""}
                        onValueChange={(val) => setEmpForm({ ...empForm, designation: val })}
                      >
                        <SelectTrigger className="h-8 text-xs bg-background">
                          <SelectValue placeholder="Select Designation" />
                        </SelectTrigger>
                        <SelectContent className="max-h-60">
                          {empForm.designation && !designationOptions.some((p) => p.name.toLowerCase() === (empForm.designation || "").toLowerCase()) && (
                            <ToggleSelectItem value={empForm.designation} currentValue={empForm.designation} onValueChange={(val) => setEmpForm({ ...empForm, designation: val })}>
                              {empForm.designation}
                            </ToggleSelectItem>
                          )}
                          {designationOptions.map((desig) => (
                            <ToggleSelectItem key={desig.code + desig.name} value={desig.name} currentValue={empForm.designation} onValueChange={(val) => setEmpForm({ ...empForm, designation: val })}>
                              {desig.name} ({desig.code})
                            </ToggleSelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    {/* WORKING LOCATION DROPDOWN */}
                    <div>
                      <label className="font-semibold block mb-1">WORKING LOCATION *</label>
                      <Select
                        value={empForm.location || ""}
                        onValueChange={(val) => setEmpForm({ ...empForm, location: val })}
                      >
                        <SelectTrigger className="h-8 text-xs bg-background">
                          <SelectValue placeholder="Select Location" />
                        </SelectTrigger>
                        <SelectContent className="max-h-60">
                          {empForm.location && !locationOptions.some((l) => l.name.toLowerCase() === (empForm.location || "").toLowerCase()) && (
                            <ToggleSelectItem value={empForm.location} currentValue={empForm.location} onValueChange={(val) => setEmpForm({ ...empForm, location: val })}>
                              {empForm.location}
                            </ToggleSelectItem>
                          )}
                          {locationOptions.map((loc) => (
                            <ToggleSelectItem key={loc.code + loc.name} value={loc.name} currentValue={empForm.location} onValueChange={(val) => setEmpForm({ ...empForm, location: val })}>
                              {loc.name} ({loc.code})
                            </ToggleSelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                </div>

                {/* SECTION: PERSONAL & STATUTORY */}
                <div className="border rounded-xl p-4 bg-card shadow-sm space-y-3">
                  <div className="flex items-center gap-2 border-b pb-2 text-foreground font-semibold text-xs">
                    <User className="w-4 h-4 text-primary" /> PERSONAL & STATUTORY DETAILS
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="font-semibold block mb-1">DATE OF BIRTH (YYYY-MM-DD) *</label>
                      <Input
                        type="date"
                        value={empForm.dob || ""}
                        onChange={(e) => handleDobChange(e.target.value)}
                        className="h-8 text-xs"
                      />
                    </div>
                    <div>
                      <label className="font-semibold block mb-1">AGE *</label>
                      <Input
                        type="number"
                        value={empForm.age || ""}
                        onChange={(e) => setEmpForm({ ...empForm, age: e.target.value })}
                        placeholder="Auto / Manual"
                        className="h-8 text-xs"
                      />
                    </div>
                    <div>
                      <label className="font-semibold block mb-1">DATE OF JOINING (YYYY-MM-DD) *</label>
                      <Input
                        type="date"
                        value={empForm.doj || ""}
                        onChange={(e) => setEmpForm({ ...empForm, doj: e.target.value })}
                        className="h-8 text-xs"
                      />
                    </div>
                    <div>
                      <label className="font-semibold block mb-1">MOBILE NUMBER</label>
                      <Input
                        value={empForm.mobile || ""}
                        onChange={(e) => setEmpForm({ ...empForm, mobile: e.target.value })}
                        placeholder="Mobile Number (Optional)"
                        className="h-8 text-xs"
                      />
                    </div>
                    <div>
                      <label className="font-semibold block mb-1">AADHAR NUMBER</label>
                      <Input
                        value={empForm.aadhar_number || ""}
                        onChange={(e) => setEmpForm({ ...empForm, aadhar_number: e.target.value })}
                        placeholder="12-digit Aadhar (Optional)"
                        className="h-8 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="font-semibold block mb-1">PAN NUMBER</label>
                      <Input
                        value={empForm.pan_number || ""}
                        onChange={(e) => setEmpForm({ ...empForm, pan_number: e.target.value.toUpperCase() })}
                        placeholder="10-digit PAN"
                        className="h-8 text-xs font-mono uppercase"
                      />
                    </div>
                    <div>
                      <label className="font-semibold block mb-1">BLOOD GROUP *</label>
                      <Select
                        value={empForm.blood_group || ""}
                        onValueChange={(val) => setEmpForm({ ...empForm, blood_group: val })}
                      >
                        <SelectTrigger className="h-8 text-xs bg-background"><SelectValue placeholder="Select Blood Group" /></SelectTrigger>
                        <SelectContent>
                          {["A+", "A-", "B+", "B-", "O+", "O-", "AB+", "AB-"].map((bg) => (
                            <ToggleSelectItem key={bg} value={bg} currentValue={empForm.blood_group} onValueChange={(val) => setEmpForm({ ...empForm, blood_group: val })}>
                              {bg}
                            </ToggleSelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <label className="font-semibold block mb-1">FATHER NAME *</label>
                      <Input
                        value={empForm.father_name || ""}
                        onChange={(e) => setEmpForm({ ...empForm, father_name: e.target.value })}
                        placeholder="Father Name"
                        className="h-8 text-xs"
                      />
                    </div>
                    <div>
                      <label className="font-semibold block mb-1">MARITAL STATUS *</label>
                      <Select
                        value={empForm.marital_status || ""}
                        onValueChange={(val) => setEmpForm({ ...empForm, marital_status: val })}
                      >
                        <SelectTrigger className="h-8 text-xs bg-background"><SelectValue placeholder="Select Marital Status" /></SelectTrigger>
                        <SelectContent>
                          <ToggleSelectItem value="Single" currentValue={empForm.marital_status} onValueChange={(val) => setEmpForm({ ...empForm, marital_status: val })}>Single</ToggleSelectItem>
                          <ToggleSelectItem value="Married" currentValue={empForm.marital_status} onValueChange={(val) => setEmpForm({ ...empForm, marital_status: val })}>Married</ToggleSelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                </div>

                {/* SECTION: EMERGENCY DETAILS */}
                <div className="border rounded-xl p-4 bg-card shadow-sm space-y-3">
                  <div className="flex items-center gap-2 border-b pb-2 text-foreground font-semibold text-xs">
                    <ShieldAlert className="w-4 h-4 text-destructive" /> EMERGENCY DETAILS
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="font-semibold block mb-1">CONTACT NUMBER</label>
                      <Input
                        value={empForm.emergency_contact_phone || ""}
                        onChange={(e) => setEmpForm({ ...empForm, emergency_contact_phone: e.target.value })}
                        placeholder="Emergency Phone"
                        className="h-8 text-xs"
                      />
                    </div>
                    <div>
                      <label className="font-semibold block mb-1">NAME</label>
                      <Input
                        value={empForm.emergency_contact_name || ""}
                        onChange={(e) => setEmpForm({ ...empForm, emergency_contact_name: e.target.value })}
                        placeholder="Contact Person Name"
                        className="h-8 text-xs"
                      />
                    </div>
                    <div>
                      <label className="font-semibold block mb-1">RELATION</label>
                      <Input
                        value={empForm.emergency_contact_relation || ""}
                        onChange={(e) => setEmpForm({ ...empForm, emergency_contact_relation: e.target.value })}
                        placeholder="e.g. Father / Spouse / Brother"
                        className="h-8 text-xs"
                      />
                    </div>
                  </div>
                </div>

                {/* SECTION: ADDRESS & LANGUAGES */}
                <div className="border rounded-xl p-4 bg-card shadow-sm space-y-3">
                  <div className="flex items-center justify-between border-b pb-2">
                    <div className="flex items-center gap-2 text-foreground font-semibold text-xs">
                      <MapPin className="w-4 h-4 text-primary" /> ADDRESS & LANGUAGES
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={handleCopyAddress}
                      className="h-6 text-[11px] text-primary gap-1"
                    >
                      <Copy className="w-3 h-3" /> Copy Present to Permanent
                    </Button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="font-semibold block mb-1">PRESENT ADDRESS</label>
                      <Textarea
                        value={empForm.present_address || ""}
                        onChange={(e) => setEmpForm({ ...empForm, present_address: e.target.value })}
                        placeholder="Current residential address"
                        className="text-xs min-h-[60px]"
                      />
                    </div>
                    <div>
                      <label className="font-semibold block mb-1">PERMANENT ADDRESS</label>
                      <Textarea
                        value={empForm.permanent_address || ""}
                        onChange={(e) => setEmpForm({ ...empForm, permanent_address: e.target.value })}
                        placeholder="Permanent native address"
                        className="text-xs min-h-[60px]"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="font-semibold block mb-1">LANGUAGES KNOWN</label>
                      <Input
                        value={empForm.languages_known || ""}
                        onChange={(e) => setEmpForm({ ...empForm, languages_known: e.target.value })}
                        placeholder="e.g. Tamil, Hindi, Telugu"
                        className="h-8 text-xs"
                      />
                    </div>
                  </div>
                </div>

                {/* SECTION: BANK DETAILS */}
                <div className="border rounded-xl p-4 bg-card shadow-sm space-y-3">
                  <div className="flex items-center gap-2 border-b pb-2 text-foreground font-semibold text-xs">
                    <CreditCard className="w-4 h-4 text-primary" /> BANK DETAILS
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 sm:grid-cols-4 gap-3">
                    <div>
                      <label className="font-semibold block mb-1">BANK NAME *</label>
                      <Input
                        value={empForm.bank_name || ""}
                        onChange={(e) => setEmpForm({ ...empForm, bank_name: e.target.value })}
                        placeholder="Bank Name"
                        className="h-8 text-xs"
                      />
                    </div>
                    <div>
                      <label className="font-semibold block mb-1">ACCOUNT NUMBER *</label>
                      <Input
                        value={empForm.account_number || ""}
                        onChange={(e) => setEmpForm({ ...empForm, account_number: e.target.value })}
                        placeholder="Account Number"
                        className="h-8 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="font-semibold block mb-1">BRANCH *</label>
                      <Input
                        value={empForm.branch || ""}
                        onChange={(e) => setEmpForm({ ...empForm, branch: e.target.value })}
                        placeholder="Branch Name"
                        className="h-8 text-xs"
                      />
                    </div>
                    <div>
                      <label className="font-semibold block mb-1">IFSC CODE *</label>
                      <Input
                        value={empForm.ifsc_code || ""}
                        onChange={(e) => setEmpForm({ ...empForm, ifsc_code: e.target.value.toUpperCase() })}
                        placeholder="IFSC Code"
                        className="h-8 text-xs font-mono uppercase"
                      />
                    </div>
                  </div>
                </div>

                {/* SECTION: FIXED SALARY DETAILS (EARNINGS AUTO-CALCULATIONS) */}
                <div className="border rounded-xl p-4 bg-card shadow-sm space-y-3">
                  <div className="flex items-center justify-between border-b pb-2">
                    <div className="flex items-center gap-2 text-foreground font-semibold text-xs">
                      <DollarSign className="w-4 h-4 text-emerald-600" /> FIXED SALARY DETAILS
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="font-semibold block mb-1 text-primary">FIXED SALARY *</label>
                      <Input
                        type="number"
                        value={empForm.fixed_salary ?? ""}
                        onChange={(e) => handleFixedSalaryChange(e.target.value)}
                        placeholder="Enter Fixed Salary"
                        className="h-8 text-xs font-mono font-semibold border-primary/50"
                      />
                    </div>
                    <div>
                      <label className="font-semibold block mb-1">BASIC *</label>
                      <Input
                        type="number"
                        value={empForm.basic_salary ?? ""}
                        onChange={(e) => handleBasicChange(e.target.value)}
                        placeholder="Auto Basic"
                        className="h-8 text-xs font-mono bg-muted/20"
                      />
                    </div>
                    <div>
                      <label className="font-semibold block mb-1">HOUSE RENT ALLOWANCE *</label>
                      <Input
                        type="number"
                        value={empForm.hra ?? ""}
                        disabled
                        placeholder="Auto HRA"
                        className="h-8 text-xs font-mono bg-muted/40"
                      />
                    </div>
                    <div>
                      <label className="font-semibold block mb-1">MEDICAL ALLOWANCE *</label>
                      <Input
                        type="number"
                        value={empForm.medical_allowance ?? ""}
                        onChange={(e) => handleAllowanceChange("medical_allowance", e.target.value)}
                        placeholder="0"
                        className="h-8 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="font-semibold block mb-1">TRAVELLING ALLOWANCE *</label>
                      <Input
                        type="number"
                        value={empForm.travelling_allowance ?? ""}
                        onChange={(e) => handleAllowanceChange("travelling_allowance", e.target.value)}
                        placeholder="0"
                        className="h-8 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="font-semibold block mb-1">SPECIAL ALLOWANCE *</label>
                      <Input
                        type="number"
                        value={empForm.special_allowance ?? ""}
                        disabled
                        placeholder="Auto Special"
                        className="h-8 text-xs font-mono bg-muted/40"
                      />
                    </div>
                    <div>
                      <label className="font-semibold block mb-1">OVER TIME RATE PER HOUR</label>
                      <Input
                        type="number"
                        value={empForm.overtime_rate_per_hour ?? ""}
                        onChange={(e) => setEmpForm({ ...empForm, overtime_rate_per_hour: e.target.value })}
                        placeholder="Enter OT Rate"
                        className="h-8 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="font-semibold block mb-1">PROFESSIONAL TAX</label>
                      <Input
                        type="number"
                        value={empForm.professional_tax ?? ""}
                        onChange={(e) => setEmpForm({ ...empForm, professional_tax: e.target.value })}
                        placeholder="Enter PT"
                        className="h-8 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="font-semibold block mb-1 text-emerald-600">GROSS SALARY *</label>
                      <Input
                        type="number"
                        value={empForm.gross_salary ?? ""}
                        disabled
                        placeholder="Auto Gross"
                        className="h-8 text-xs font-mono font-bold bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300"
                      />
                    </div>
                  </div>
                </div>

                {/* SECTION: LOGIN CREDENTIALS (ESS PORTAL) */}
                <div className="border rounded-xl p-4 bg-card shadow-sm space-y-3">
                  <div className="flex items-center gap-2 border-b pb-2 text-foreground font-semibold text-xs">
                    <KeyRound className="w-4 h-4 text-primary" /> LOGIN CREDENTIALS (ESS PORTAL)
                  </div>
                  <div className="space-y-2">
                    <p className="text-[11px] text-muted-foreground">
                      {editingEmp
                        ? "Leave password field blank to keep current credentials. Enter a new password below to reset employee portal access."
                        : `Default password is set to employee ID (${empForm.emp_code || "EMP_ID"}). You can optionally specify a custom password below.`}
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="font-semibold block mb-1">
                          {editingEmp ? "RESET PASSWORD" : "CUSTOM PASSWORD (OPTIONAL)"}
                        </label>
                        <div className="relative">
                          <Input
                            type={showPassword ? "text" : "password"}
                            value={empForm.password || ""}
                            onChange={(e) => setEmpForm({ ...empForm, password: e.target.value })}
                            placeholder={editingEmp ? "Leave blank to keep unchanged" : "Leave blank to default to Emp ID"}
                            autoComplete="new-password"
                            name="new-emp-custom-password-bc"
                            className="h-8 text-xs font-mono pr-8"
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword(!showPassword)}
                            className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                          >
                            {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* ========================================================================= */}
            {/* 3. CATEGORY: SUBCONTRACTOR LABOUR (subcontractor_labour) */}
            {/* ========================================================================= */}
            {activeCategory === "subcontractor" && (
              <div className="space-y-6">
                <div className="border rounded-xl p-4 bg-card shadow-sm space-y-3">
                  <div className="flex items-center gap-2 border-b pb-2 text-foreground font-semibold text-xs">
                    <Building2 className="w-4 h-4 text-primary" /> LABOUR IDENTIFICATION & PLACEMENT
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="font-semibold block mb-1">EMP. NO *</label>
                      <Input
                        value={empForm.emp_code}
                        disabled={Boolean(editingEmp)}
                        onChange={(e) => setEmpForm({ ...empForm, emp_code: e.target.value })}
                        placeholder="e.g. SL-001"
                        className={`h-8 text-xs font-mono ${duplicateEmpWarning ? "border-destructive ring-1 ring-destructive/40 bg-destructive/5" : ""}`}
                      />
                      {duplicateEmpWarning && (
                        <div className="flex items-start gap-1.5 mt-1.5 p-1.5 rounded-md bg-destructive/10 border border-destructive/20 text-destructive text-[11px] leading-tight">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                          <span>{duplicateEmpWarning.message}</span>
                        </div>
                      )}
                    </div>
                    <div>
                      <label className="font-semibold block mb-1">NAME *</label>
                      <Input
                        value={empForm.first_name}
                        onChange={(e) => setEmpForm({ ...empForm, first_name: e.target.value })}
                        placeholder="Labour / Worker Name"
                        className="h-8 text-xs"
                      />
                    </div>
                    <div>
                      <label className="font-semibold block mb-1">STATUS *</label>
                      <Select
                        value={empForm.status || ""}
                        onValueChange={(val) => setEmpForm({ ...empForm, status: val })}
                      >
                        <SelectTrigger className="h-8 text-xs bg-background"><SelectValue placeholder="Select Status" /></SelectTrigger>
                        <SelectContent>
                          <ToggleSelectItem value="Active" currentValue={empForm.status} onValueChange={(val) => setEmpForm({ ...empForm, status: val })}>Active</ToggleSelectItem>
                          <ToggleSelectItem value="Inactive" currentValue={empForm.status} onValueChange={(val) => setEmpForm({ ...empForm, status: val })}>Inactive</ToggleSelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="sm:col-span-3">
                      <label className="font-semibold block mb-1">CONTRACTOR NAME *</label>
                      <Select
                        value={empForm.subcontractor_name || empForm.contractor || ""}
                        onValueChange={(val) => {
                          const selected = contractorOptions.find((c) => c.name === val);
                          setEmpForm({
                            ...empForm,
                            subcontractor_name: val,
                            contractor: val,
                            subcontractor_code: selected?.code || empForm.subcontractor_code || "",
                          });
                        }}
                      >
                        <SelectTrigger className="h-8 text-xs bg-background">
                          <SelectValue placeholder="Select Contractor" />
                        </SelectTrigger>
                        <SelectContent className="max-h-60">
                          {(empForm.subcontractor_name || empForm.contractor) &&
                            !contractorOptions.some(
                              (c) =>
                                c.name.toLowerCase() ===
                                (empForm.subcontractor_name || empForm.contractor || "").toLowerCase()
                            ) && (
                              <ToggleSelectItem
                                value={empForm.subcontractor_name || empForm.contractor || ""}
                                currentValue={empForm.subcontractor_name || empForm.contractor || ""}
                                onValueChange={(val) =>
                                  setEmpForm({
                                    ...empForm,
                                    subcontractor_name: val,
                                    contractor: val,
                                    subcontractor_code: "",
                                  })
                                }
                              >
                                {empForm.subcontractor_name || empForm.contractor}
                              </ToggleSelectItem>
                            )}
                          {contractorOptions.map((c) => (
                            <ToggleSelectItem
                              key={c.code + c.name}
                              value={c.name}
                              currentValue={empForm.subcontractor_name || empForm.contractor || ""}
                              onValueChange={(val) => {
                                const selected = contractorOptions.find((co) => co.name === val);
                                setEmpForm({
                                  ...empForm,
                                  subcontractor_name: val,
                                  contractor: val,
                                  subcontractor_code: selected?.code || "",
                                });
                              }}
                            >
                              {c.name} ({c.code})
                            </ToggleSelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    {/* DEPARTMENT DROPDOWN */}
                    <div>
                      <label className="font-semibold block mb-1">DEPARTMENT *</label>
                      <Select
                        value={empForm.department || ""}
                        onValueChange={(val) => setEmpForm({ ...empForm, department: val })}
                      >
                        <SelectTrigger className="h-8 text-xs bg-background">
                          <SelectValue placeholder="Select Department" />
                        </SelectTrigger>
                        <SelectContent className="max-h-60">
                          {empForm.department && !departmentOptions.some((d) => d.name.toLowerCase() === (empForm.department || "").toLowerCase()) && (
                            <ToggleSelectItem value={empForm.department} currentValue={empForm.department} onValueChange={(val) => setEmpForm({ ...empForm, department: val })}>
                              {empForm.department}
                            </ToggleSelectItem>
                          )}
                          {departmentOptions.map((dept) => (
                            <ToggleSelectItem key={dept.code + dept.name} value={dept.name} currentValue={empForm.department} onValueChange={(val) => setEmpForm({ ...empForm, department: val })}>
                              {dept.name} ({dept.code})
                            </ToggleSelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    {/* DESIGNATION DROPDOWN */}
                    <div>
                      <label className="font-semibold block mb-1">DESIGNATION *</label>
                      <Select
                        value={empForm.designation || ""}
                        onValueChange={(val) => setEmpForm({ ...empForm, designation: val })}
                      >
                        <SelectTrigger className="h-8 text-xs bg-background">
                          <SelectValue placeholder="Select Designation" />
                        </SelectTrigger>
                        <SelectContent className="max-h-60">
                          {empForm.designation && !designationOptions.some((p) => p.name.toLowerCase() === (empForm.designation || "").toLowerCase()) && (
                            <ToggleSelectItem value={empForm.designation} currentValue={empForm.designation} onValueChange={(val) => setEmpForm({ ...empForm, designation: val })}>
                              {empForm.designation}
                            </ToggleSelectItem>
                          )}
                          {designationOptions.map((desig) => (
                            <ToggleSelectItem key={desig.code + desig.name} value={desig.name} currentValue={empForm.designation} onValueChange={(val) => setEmpForm({ ...empForm, designation: val })}>
                              {desig.name} ({desig.code})
                            </ToggleSelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    {/* WORKING LOCATION DROPDOWN */}
                    <div>
                      <label className="font-semibold block mb-1">WORKING LOCATION *</label>
                      <Select
                        value={empForm.location || ""}
                        onValueChange={(val) => setEmpForm({ ...empForm, location: val })}
                      >
                        <SelectTrigger className="h-8 text-xs bg-background">
                          <SelectValue placeholder="Select Location" />
                        </SelectTrigger>
                        <SelectContent className="max-h-60">
                          {empForm.location && !locationOptions.some((l) => l.name.toLowerCase() === (empForm.location || "").toLowerCase()) && (
                            <ToggleSelectItem value={empForm.location} currentValue={empForm.location} onValueChange={(val) => setEmpForm({ ...empForm, location: val })}>
                              {empForm.location}
                            </ToggleSelectItem>
                          )}
                          {locationOptions.map((loc) => (
                            <ToggleSelectItem key={loc.code + loc.name} value={loc.name} currentValue={empForm.location} onValueChange={(val) => setEmpForm({ ...empForm, location: val })}>
                              {loc.name} ({loc.code})
                            </ToggleSelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                </div>

                <div className="border rounded-xl p-4 bg-card shadow-sm space-y-3">
                  <div className="flex items-center gap-2 border-b pb-2 text-foreground font-semibold text-xs">
                    <DollarSign className="w-4 h-4 text-emerald-600" /> WAGE & BILLING STRUCTURE
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                    <div>
                      <label className="font-semibold block mb-1">BILL TYPE *</label>
                      <Select
                        value={empForm.bill_type || ""}
                        onValueChange={(val) => setEmpForm({ ...empForm, bill_type: val })}
                      >
                        <SelectTrigger className="h-8 text-xs bg-background">
                          <SelectValue placeholder="Select Bill Type" />
                        </SelectTrigger>
                        <SelectContent>
                          <ToggleSelectItem value="NMR" currentValue={empForm.bill_type} onValueChange={(val) => setEmpForm({ ...empForm, bill_type: val })}>NMR</ToggleSelectItem>
                          <ToggleSelectItem value="Rate" currentValue={empForm.bill_type} onValueChange={(val) => setEmpForm({ ...empForm, bill_type: val })}>Rate</ToggleSelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <label className="font-semibold block mb-1">PER MONTH SALARY</label>
                      <Input
                        type="number"
                        value={empForm.per_month_salary ?? ""}
                        onChange={(e) => setEmpForm({ ...empForm, per_month_salary: e.target.value })}
                        placeholder="0"
                        className="h-8 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="font-semibold block mb-1">PER DAY SALARY</label>
                      <Input
                        type="number"
                        value={empForm.per_day_salary ?? ""}
                        onChange={(e) => setEmpForm({ ...empForm, per_day_salary: e.target.value })}
                        placeholder="0"
                        className="h-8 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="font-semibold block mb-1">PER HOUR SALARY</label>
                      <Input
                        type="number"
                        value={empForm.per_hour_salary ?? ""}
                        onChange={(e) => setEmpForm({ ...empForm, per_hour_salary: e.target.value })}
                        placeholder="0"
                        className="h-8 text-xs font-mono"
                      />
                    </div>
                  </div>
                </div>

                {/* SECTION: LOGIN CREDENTIALS (ESS PORTAL) */}
                <div className="border rounded-xl p-4 bg-card shadow-sm space-y-3">
                  <div className="flex items-center gap-2 border-b pb-2 text-foreground font-semibold text-xs">
                    <KeyRound className="w-4 h-4 text-primary" /> LOGIN CREDENTIALS (ESS PORTAL)
                  </div>
                  <div className="space-y-2">
                    <p className="text-[11px] text-muted-foreground">
                      {editingEmp
                        ? "Leave password field blank to keep current credentials. Enter a new password below to reset employee portal access."
                        : `Default password is set to employee ID (${empForm.emp_code || "EMP_ID"}). You can optionally specify a custom password below.`}
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="font-semibold block mb-1">
                          {editingEmp ? "RESET PASSWORD" : "CUSTOM PASSWORD (OPTIONAL)"}
                        </label>
                        <div className="relative">
                          <Input
                            type={showPassword ? "text" : "password"}
                            value={empForm.password || ""}
                            onChange={(e) => setEmpForm({ ...empForm, password: e.target.value })}
                            placeholder={editingEmp ? "Leave blank to keep unchanged" : "Leave blank to default to Emp ID"}
                            autoComplete="new-password"
                            name="new-emp-custom-password-sub"
                            className="h-8 text-xs font-mono pr-8"
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword(!showPassword)}
                            className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                          >
                            {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* ========================================================================= */}
            {/* 4. CATEGORY: OTHERS (vme_management) */}
            {/* ========================================================================= */}
            {activeCategory === "management" && (
              <div className="space-y-6">
                <div className="border rounded-xl p-4 bg-card shadow-sm space-y-3">
                  <div className="flex items-center gap-2 border-b pb-2 text-foreground font-semibold text-xs">
                    <UserCheck className="w-4 h-4 text-primary" /> MANAGEMENT & GROUP PROFILE
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="font-semibold block mb-1">EMP. NO *</label>
                      <Input
                        value={empForm.emp_code}
                        disabled={Boolean(editingEmp)}
                        onChange={(e) => setEmpForm({ ...empForm, emp_code: e.target.value })}
                        placeholder="e.g. 00001"
                        className={`h-8 text-xs font-mono ${duplicateEmpWarning ? "border-destructive ring-1 ring-destructive/40 bg-destructive/5" : ""}`}
                      />
                      {duplicateEmpWarning && (
                        <div className="flex items-start gap-1.5 mt-1.5 p-1.5 rounded-md bg-destructive/10 border border-destructive/20 text-destructive text-[11px] leading-tight">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                          <span>{duplicateEmpWarning.message}</span>
                        </div>
                      )}
                    </div>
                    <div>
                      <label className="font-semibold block mb-1">NAME *</label>
                      <Input
                        value={empForm.first_name}
                        onChange={(e) => setEmpForm({ ...empForm, first_name: e.target.value })}
                        placeholder="Executive / Leader Name"
                        className="h-8 text-xs"
                      />
                    </div>
                    <div>
                      <label className="font-semibold block mb-1">CONTRACTOR *</label>
                      <Select
                        value={empForm.contractor || ""}
                        onValueChange={(val) => setEmpForm({ ...empForm, contractor: val })}
                      >
                        <SelectTrigger className="h-8 text-xs bg-background">
                          <SelectValue placeholder="Select Contractor" />
                        </SelectTrigger>
                        <SelectContent className="max-h-60">
                          {empForm.contractor &&
                            !contractorOptions.some(
                              (c) => c.name.toLowerCase() === (empForm.contractor || "").toLowerCase()
                            ) && (
                              <ToggleSelectItem value={empForm.contractor} currentValue={empForm.contractor} onValueChange={(val) => setEmpForm({ ...empForm, contractor: val })}>
                                {empForm.contractor}
                              </ToggleSelectItem>
                            )}
                          {contractorOptions.map((c) => (
                            <ToggleSelectItem key={c.code + c.name} value={c.name} currentValue={empForm.contractor} onValueChange={(val) => setEmpForm({ ...empForm, contractor: val })}>
                              {c.name} ({c.code})
                            </ToggleSelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <label className="font-semibold block mb-1">STATUS *</label>
                      <Select
                        value={empForm.status || ""}
                        onValueChange={(val) => setEmpForm({ ...empForm, status: val })}
                      >
                        <SelectTrigger className="h-8 text-xs bg-background"><SelectValue placeholder="Select Status" /></SelectTrigger>
                        <SelectContent>
                          <ToggleSelectItem value="Active" currentValue={empForm.status} onValueChange={(val) => setEmpForm({ ...empForm, status: val })}>Active</ToggleSelectItem>
                          <ToggleSelectItem value="Inactive" currentValue={empForm.status} onValueChange={(val) => setEmpForm({ ...empForm, status: val })}>Inactive</ToggleSelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    {/* DEPARTMENT DROPDOWN */}
                    <div>
                      <label className="font-semibold block mb-1">DEPARTMENT *</label>
                      <Select
                        value={empForm.department || ""}
                        onValueChange={(val) => setEmpForm({ ...empForm, department: val })}
                      >
                        <SelectTrigger className="h-8 text-xs bg-background">
                          <SelectValue placeholder="Select Department" />
                        </SelectTrigger>
                        <SelectContent className="max-h-60">
                          {empForm.department && !departmentOptions.some((d) => d.name.toLowerCase() === (empForm.department || "").toLowerCase()) && (
                            <ToggleSelectItem value={empForm.department} currentValue={empForm.department} onValueChange={(val) => setEmpForm({ ...empForm, department: val })}>
                              {empForm.department}
                            </ToggleSelectItem>
                          )}
                          {departmentOptions.map((dept) => (
                            <ToggleSelectItem key={dept.code + dept.name} value={dept.name} currentValue={empForm.department} onValueChange={(val) => setEmpForm({ ...empForm, department: val })}>
                              {dept.name} ({dept.code})
                            </ToggleSelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    {/* DESIGNATION DROPDOWN */}
                    <div>
                      <label className="font-semibold block mb-1">DESIGNATION *</label>
                      <Select
                        value={empForm.designation || ""}
                        onValueChange={(val) => setEmpForm({ ...empForm, designation: val })}
                      >
                        <SelectTrigger className="h-8 text-xs bg-background">
                          <SelectValue placeholder="Select Designation" />
                        </SelectTrigger>
                        <SelectContent className="max-h-60">
                          {empForm.designation && !designationOptions.some((p) => p.name.toLowerCase() === (empForm.designation || "").toLowerCase()) && (
                            <ToggleSelectItem value={empForm.designation} currentValue={empForm.designation} onValueChange={(val) => setEmpForm({ ...empForm, designation: val })}>
                              {empForm.designation}
                            </ToggleSelectItem>
                          )}
                          {designationOptions.map((desig) => (
                            <ToggleSelectItem key={desig.code + desig.name} value={desig.name} currentValue={empForm.designation} onValueChange={(val) => setEmpForm({ ...empForm, designation: val })}>
                              {desig.name} ({desig.code})
                            </ToggleSelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    {/* WORKING LOCATION DROPDOWN */}
                    <div className="sm:col-span-2">
                      <label className="font-semibold block mb-1">WORKING LOCATION *</label>
                      <Select
                        value={empForm.location || ""}
                        onValueChange={(val) => setEmpForm({ ...empForm, location: val })}
                      >
                        <SelectTrigger className="h-8 text-xs bg-background">
                          <SelectValue placeholder="Select Location" />
                        </SelectTrigger>
                        <SelectContent className="max-h-60">
                          {empForm.location && !locationOptions.some((l) => l.name.toLowerCase() === (empForm.location || "").toLowerCase()) && (
                            <ToggleSelectItem value={empForm.location} currentValue={empForm.location} onValueChange={(val) => setEmpForm({ ...empForm, location: val })}>
                              {empForm.location}
                            </ToggleSelectItem>
                          )}
                          {locationOptions.map((loc) => (
                            <ToggleSelectItem key={loc.code + loc.name} value={loc.name} currentValue={empForm.location} onValueChange={(val) => setEmpForm({ ...empForm, location: val })}>
                              {loc.name} ({loc.code})
                            </ToggleSelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Sticky Bottom Action Footer */}
        <div className="sticky bottom-0 z-30 bg-card/95 backdrop-blur-sm border-t border-border px-6 py-3 shadow-md flex items-center justify-between">
          <div className="text-[11px] text-muted-foreground flex items-center gap-2">
            {duplicateEmpWarning ? (
              <span className="text-destructive font-medium flex items-center gap-1">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                Cannot add: EMP. NO already exists in DB.
              </span>
            ) : (
              "* Required fields."
            )}
          </div>
          <div className="flex items-center gap-2">
            {!editingEmp && empForm.category && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setBulkImportOpen(true)}
                className="h-8 gap-1.5 text-xs font-semibold border-emerald-500/40 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Bulk Import Excel
              </Button>
            )}
            <Button variant="outline" size="sm" onClick={handleBack} className="h-8 text-xs cursor-pointer">
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={() => {
                if (!editingEmp && duplicateEmpWarning) {
                  toast.error(duplicateEmpWarning.message);
                  return;
                }
                saveEmpMutation.mutate();
              }}
              disabled={saveEmpMutation.isPending || (!editingEmp && Boolean(duplicateEmpWarning))}
              className="h-8 gap-1.5 text-xs font-semibold cursor-pointer"
            >
              {saveEmpMutation.isPending ? "Saving to DB..." : editingEmp ? "Update in DB" : "Add Employee"}
            </Button>
          </div>
        </div>

        {/* Bulk Employee Import Modal (Available after selecting category in Add Employee) */}
        {empForm.category && (
          <BulkEmployeeImportModal
            open={bulkImportOpen}
            onOpenChange={setBulkImportOpen}
            category={empForm.category as EmployeeCategory}
            departmentOptions={departmentOptions}
            designationOptions={designationOptions}
            locationOptions={locationOptions}
            contractorOptions={contractorOptions}
            existingEmployees={dbDirectEmployees}
            onSuccess={() => {
              qc.invalidateQueries({ queryKey: ["db_employees_direct_tables"] });
              qc.invalidateQueries({ queryKey: ["database_employees_unified_map"] });
              qc.invalidateQueries({ queryKey: ["vendor_employees_api"] });
              qc.invalidateQueries({ queryKey: ["workforce_inactivity_subcontractors"] });
              setEmpModalOpen(false);
            }}
          />
        )}
      </div>
    );
  }

  return (
    <div className="flex h-[calc(100vh-56px)] flex-col bg-background overflow-hidden">
        <div className="flex-1 overflow-hidden p-2.5 sm:p-3 flex flex-col min-h-0">
          <VendorAttendanceTable
            title="Employee"
            data={mappedEmployees}
            totalCount={mappedEmployees.length}
            isLoading={isDbDirectLoading && mappedEmployees.length === 0}
            error={dbDirectError as Error | null}
            isEmployeePage={true}
            onAddEmployee={handleOpenAdd}
            onEdit={handleOpenEdit}
            onEmpCodeClick={handleEmpCodeClick}
            explicitDepartments={explicitDepartments}
          />
        </div>

        {/* Financials Modal */}
        <EmployeeFinancialsModal
          open={financialsModal.open}
          onOpenChange={(open) => setFinancialsModal((prev) => ({ ...prev, open }))}
          empCode={financialsModal.empCode}
          empName={financialsModal.empName}
        />
      </div>
      );
}

