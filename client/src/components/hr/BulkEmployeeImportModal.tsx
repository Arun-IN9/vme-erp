import React, { useState, useMemo, useRef } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  FileSpreadsheet,
  UploadCloud,
  Download,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  RefreshCw,
  X,
  Layers,
  ArrowRight,
  ShieldAlert,
  Info,
  Check,
  Pencil,
  Trash2,
} from "lucide-react";
import * as XLSX from "xlsx-js-style";
import bcrypt from "bcryptjs";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { setEmployeeStatus } from "@/lib/hr-status";
import { clearInactivityCache } from "@/lib/attendance-inactivity";
import { useQueryClient } from "@tanstack/react-query";

export type EmployeeCategory = "staff" | "blue_collar" | "subcontractor" | "management";

interface BulkEmployeeImportModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  category: EmployeeCategory;
  departmentOptions: { code: string; name: string }[];
  designationOptions: { code: string; name: string }[];
  locationOptions: { code: string; name: string }[];
  contractorOptions?: { code: string; name: string }[];
  existingEmployees: any[];
  onSuccess: () => void;
}

interface ParsedEmployeeRow {
  rowNum: number;
  emp_code: string;
  name: string;
  department: string;
  department_id?: string | null;
  designation: string;
  designation_id?: string | null;
  location: string;
  location_id?: string | null;
  status: string;
  action: "insert" | "override" | "skipped" | "error";
  errors: string[];
  warnings: string[];
  raw: Record<string, any>;
}

export function BulkEmployeeImportModal({
  open,
  onOpenChange,
  category,
  departmentOptions,
  designationOptions,
  locationOptions,
  contractorOptions = [],
  existingEmployees = [],
  onSuccess,
}: BulkEmployeeImportModalProps) {
  const qc = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [overrideExisting, setOverrideExisting] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [rawRows, setRawRows] = useState<Record<string, any>[]>([]);
  const [activeTabFilter, setActiveTabFilter] = useState<"all" | "valid" | "override" | "skipped" | "errors">("all");
  const [isImporting, setIsImporting] = useState(false);
  const [importProgress, setImportProgress] = useState<{ current: number; total: number }>({ current: 0, total: 0 });

  // Row Edit Modal State
  const [editingRowIndex, setEditingRowIndex] = useState<number | null>(null);
  const [editFormData, setEditFormData] = useState<Record<string, any>>({});

  // Map category to readable label & table
  const categoryMeta = useMemo(() => {
    switch (category) {
      case "staff":
        return {
          label: "Staff",
          table: "vme_staff",
          codeField: "emp_id",
          nameField: "name",
          color: "text-blue-600 dark:text-blue-400",
          bgColor: "bg-blue-500/10 border-blue-500/30",
        };
      case "blue_collar":
        return {
          label: "Blue Collar",
          table: "blue_collar_employees",
          codeField: "emp_id",
          nameField: "name",
          color: "text-indigo-600 dark:text-indigo-400",
          bgColor: "bg-indigo-500/10 border-indigo-500/30",
        };
      case "subcontractor":
        return {
          label: "Subcontractor Labour",
          table: "subcontractor_labour",
          codeField: "employee_code",
          nameField: "employee_name",
          color: "text-amber-600 dark:text-amber-400",
          bgColor: "bg-amber-500/10 border-amber-500/30",
        };
      case "management":
        return {
          label: "Management (Others)",
          table: "vme_management",
          codeField: "emp_id",
          nameField: "name",
          color: "text-purple-600 dark:text-purple-400",
          bgColor: "bg-purple-500/10 border-purple-500/30",
        };
    }
  }, [category]);

  // Lookup helper for master data IDs
  const resolveDeptId = (deptNameOrCode: string): string | null => {
    if (!deptNameOrCode) return null;
    const clean = deptNameOrCode.trim().toLowerCase();
    const opt = departmentOptions.find(
      (d) => d.name.toLowerCase() === clean || d.code.toLowerCase() === clean
    );
    return opt ? opt.code : null;
  };

  const resolveDesigId = (desigNameOrCode: string): string | null => {
    if (!desigNameOrCode) return null;
    const clean = desigNameOrCode.trim().toLowerCase();
    const opt = designationOptions.find(
      (p) => p.name.toLowerCase() === clean || p.code.toLowerCase() === clean
    );
    return opt ? opt.code : null;
  };

  const resolveLocId = (locNameOrCode: string): string | null => {
    if (!locNameOrCode) return null;
    const clean = locNameOrCode.trim().toLowerCase();
    const opt = locationOptions.find(
      (l) => l.name.toLowerCase() === clean || l.code.toLowerCase() === clean
    );
    return opt ? opt.code : null;
  };

  // Helper to normalize header string (stripping parenthetical hints like "(YYYY-MM-DD)", "(NMR / Fixed / Production)")
  const normalizeKey = (key: string): string => {
    return key
      .replace(/\(.*?\)/g, "")
      .trim()
      .toLowerCase()
      .replace(/[\s\-_.\*]+/g, "");
  };

  // Helper to normalize header string retaining parenthetical text for exact matching
  const normalizeKeyRaw = (key: string): string => {
    return key
      .trim()
      .toLowerCase()
      .replace(/[\s\-_.\(\)\*]+/g, "");
  };

  // Robust date sanitizer converting Date objects, Excel date serial numbers, and string variants into YYYY-MM-DD
  const formatDateValue = (val: any): string => {
    if (val === undefined || val === null) return "";
    if (val instanceof Date) {
      if (isNaN(val.getTime())) return "";
      const y = val.getFullYear();
      const m = String(val.getMonth() + 1).padStart(2, "0");
      const d = String(val.getDate()).padStart(2, "0");
      return `${y}-${m}-${d}`;
    }

    const str = String(val).trim();
    if (!str) return "";

    // If it's a numeric Excel serial date (e.g. 34469 -> 1994-05-15, 44936 -> 2023-01-10)
    if (/^\d{4,6}(\.\d+)?$/.test(str) && Number(str) > 1000 && Number(str) < 100000) {
      const dt = new Date(Math.round((Number(str) - 25569) * 86400 * 1000));
      if (!isNaN(dt.getTime())) {
        const y = dt.getUTCFullYear();
        const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
        const d = String(dt.getUTCDate()).padStart(2, "0");
        return `${y}-${m}-${d}`;
      }
    }

    // Already YYYY-MM-DD
    if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
      return str;
    }

    // ISO timestamp format YYYY-MM-DDTHH:mm:ss...
    if (/^\d{4}-\d{2}-\d{2}T/.test(str)) {
      return str.split("T")[0];
    }

    // YYYY/MM/DD
    if (/^\d{4}\/\d{1,2}\/\d{1,2}$/.test(str)) {
      const [y, m, d] = str.split("/");
      return `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
    }

    // DD-MM-YYYY or DD/MM/YYYY or DD.MM.YYYY
    const dmyMatch = str.match(/^(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{4})$/);
    if (dmyMatch) {
      const [, d, m, y] = dmyMatch;
      return `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
    }

    // Fallback Date.parse
    const parsedTs = Date.parse(str);
    if (!isNaN(parsedTs)) {
      const dt = new Date(parsedTs);
      const y = dt.getFullYear();
      const m = String(dt.getMonth() + 1).padStart(2, "0");
      const d = String(dt.getDate()).padStart(2, "0");
      return `${y}-${m}-${d}`;
    }

    return str;
  };

  // Helper to extract field value by possible header variants
  const getField = (row: Record<string, any>, ...keys: string[]): string => {
    const rowNormalized: Record<string, any> = {};
    for (const [k, v] of Object.entries(row)) {
      rowNormalized[normalizeKey(k)] = v;
      rowNormalized[normalizeKeyRaw(k)] = v;
    }
    for (const key of keys) {
      const nKey = normalizeKey(key);
      const rKey = normalizeKeyRaw(key);
      if (rowNormalized[nKey] !== undefined && rowNormalized[nKey] !== null && String(rowNormalized[nKey]).trim() !== "") {
        return String(rowNormalized[nKey]).trim();
      }
      if (rowNormalized[rKey] !== undefined && rowNormalized[rKey] !== null && String(rowNormalized[rKey]).trim() !== "") {
        return String(rowNormalized[rKey]).trim();
      }
    }
    return "";
  };

  // Build the parsed and validated rows list
  const parsedRows: ParsedEmployeeRow[] = useMemo(() => {
    if (!rawRows || rawRows.length === 0) return [];

    const seenCodesInBatch = new Map<string, number>();

    return rawRows.map((row, idx) => {
      const rowNum = idx + 2; // Row 1 is header
      const errors: string[] = [];
      const warnings: string[] = [];

      // Extract basic identifiers
      const emp_code = getField(
        row,
        "emp_code",
        "emp_id",
        "employee_code",
        "empid",
        "empcode",
        "code",
        "id"
      );
      const name = getField(
        row,
        "name",
        "full_name",
        "employee_name",
        "fullname",
        "first_name",
        "firstname"
      );
      const department = getField(row, "department", "dept", "dept_name");
      const designation = getField(row, "designation", "position", "role", "designation_name");
      const location = getField(row, "location", "working_location", "site", "factory", "place");
      const status = getField(row, "status", "emp_status") || "Active";

      // 1. Mandatory Code & Name check
      if (!emp_code) {
        errors.push("EMP Code is missing.");
      }
      if (!name) {
        errors.push("Employee Name is missing.");
      }

      // 2. Intra-batch duplicate check
      if (emp_code) {
        const cleanCode = emp_code.toLowerCase();
        if (seenCodesInBatch.has(cleanCode)) {
          errors.push(`Duplicate EMP Code within this Excel file (same as Row ${seenCodesInBatch.get(cleanCode)}).`);
        } else {
          seenCodesInBatch.set(cleanCode, rowNum);
        }
      }

      // 3. Resolve Master IDs
      const deptId = resolveDeptId(department);
      const desigId = resolveDesigId(designation);
      const locId = resolveLocId(location);

      // Category-specific mandatory checks
      if (category === "staff" || category === "blue_collar") {
        if (!department) errors.push("Department is required.");
        if (!designation) errors.push("Designation is required.");
        if (!location) errors.push("Location is required.");

        const mobile = getField(row, "mobile", "phone", "contact", "mobile_number");
        const aadhar = getField(row, "aadhar", "aadhar_number", "aadharno", "uid");
        const dob = formatDateValue(getField(row, "dob", "dob (yyyy-mm-dd)", "date_of_birth", "birth_date"));
        const doj = formatDateValue(getField(row, "doj", "doj (yyyy-mm-dd)", "date_of_joining", "joining_date", "hire_date"));
        const father = getField(row, "father_name", "father", "fathername");
        const blood = getField(row, "blood_group", "blood", "bloodgroup");
        const marital = getField(row, "marital_status", "marital", "marriage_status");
        const bank = getField(row, "bank_name", "bank");
        const acc = getField(row, "account_number", "acc_no", "accountno", "bank_account");
        const ifsc = getField(row, "ifsc_code", "ifsc", "ifsc_no");
        const branch = getField(row, "branch", "bank_branch");
        const salary = getField(row, "fixed_salary", "basic_salary", "salary", "gross_salary");

        if (category === "staff") {
          if (!mobile) warnings.push("Mobile number is empty.");
          if (!aadhar) warnings.push("Aadhar number is empty.");
        }
        if (!dob) warnings.push("DOB is empty.");
        if (!doj) warnings.push("DOJ is empty.");
        if (!father) warnings.push("Father's name is empty.");
        if (!blood) warnings.push("Blood group is empty.");
        if (!marital) warnings.push("Marital status is empty.");
        if (!bank || !acc || !ifsc || !branch) warnings.push("Incomplete Bank details.");
        if (!salary) warnings.push("Salary is not specified.");
      } else if (category === "subcontractor") {
        const subName = getField(row, "subcontractor_name", "contractor", "subcontractor", "agency");
        const billType = getField(row, "bill_type", "billtype") || "NMR";
        if (!subName) errors.push("Subcontractor Name is required.");
        if (!billType) errors.push("Bill Type (e.g. NMR) is required.");
        if (!department) errors.push("Department is required.");
        if (!designation) errors.push("Designation is required.");
        if (!location) errors.push("Location is required.");
      } else if (category === "management") {
        const contractor = getField(row, "contractor", "company", "group") || "VME Group";
        if (!contractor) errors.push("Contractor / Group is required.");
        if (!department) errors.push("Department is required.");
        if (!designation) errors.push("Designation is required.");
        if (!location) errors.push("Location is required.");
      }

      // 4. Duplicate & Override check against existing employees in database
      let action: "insert" | "override" | "skipped" | "error" = "insert";

      if (emp_code) {
        const clean = emp_code.toLowerCase();
        const unpadded = !isNaN(Number(clean)) ? String(parseInt(clean, 10)) : clean;
        const padded4 = !isNaN(Number(clean)) ? String(parseInt(clean, 10)).padStart(4, "0") : clean;
        const padded5 = !isNaN(Number(clean)) ? String(parseInt(clean, 10)).padStart(5, "0") : clean;

        const existingMatch = existingEmployees.find((e: any) => {
          const ec = String(e.emp_code || e.id || "").trim().toLowerCase();
          return ec === clean || ec === unpadded || ec === padded4 || ec === padded5;
        });

        if (existingMatch) {
          const matchCat = existingMatch.category || "staff";

          if (matchCat !== category) {
            // Collision with another category! Always an error to protect cross-table integrity
            errors.push(
              `EMP Code "${emp_code}" already belongs to ${matchCat.toUpperCase()} category (${existingMatch.first_name || existingMatch.name || "Employee"}). Cross-category duplicates/overrides are blocked.`
            );
            action = "error";
          } else {
            // Found in SAME category!
            if (overrideExisting) {
              action = "override";
              warnings.push(
                `Will update existing ${categoryMeta.label} profile for ${existingMatch.first_name || existingMatch.name || emp_code}.`
              );
            } else {
              action = "skipped";
              warnings.push(`Already exists in ${categoryMeta.label}. Skipped (Override option is disabled).`);
            }
          }
        }
      }

      if (errors.length > 0) {
        action = "error";
      }

      return {
        rowNum,
        emp_code,
        name,
        department,
        department_id: deptId,
        designation,
        designation_id: desigId,
        location,
        location_id: locId,
        status,
        action,
        errors,
        warnings,
        raw: row,
      };
    });
  }, [rawRows, category, overrideExisting, existingEmployees, categoryMeta]);

  // Counts summary
  const summary = useMemo(() => {
    let insertCount = 0;
    let overrideCount = 0;
    let skippedCount = 0;
    let errorCount = 0;

    parsedRows.forEach((r) => {
      if (r.action === "insert") insertCount++;
      else if (r.action === "override") overrideCount++;
      else if (r.action === "skipped") skippedCount++;
      else if (r.action === "error") errorCount++;
    });

    return {
      total: parsedRows.length,
      insert: insertCount,
      override: overrideCount,
      skipped: skippedCount,
      errors: errorCount,
      validToProcess: insertCount + overrideCount,
    };
  }, [parsedRows]);

  // Filtered rows for the preview table
  const displayedRows = useMemo(() => {
    if (activeTabFilter === "valid") {
      return parsedRows.filter((r) => r.action === "insert");
    }
    if (activeTabFilter === "override") {
      return parsedRows.filter((r) => r.action === "override");
    }
    if (activeTabFilter === "skipped") {
      return parsedRows.filter((r) => r.action === "skipped");
    }
    if (activeTabFilter === "errors") {
      return parsedRows.filter((r) => r.action === "error");
    }
    return parsedRows;
  }, [parsedRows, activeTabFilter]);

  // 1. Download Category-Tailored Excel Template
  const handleDownloadTemplate = () => {
    const wb = XLSX.utils.book_new();

    let headers: string[] = [];
    let sampleRow: any[] = [];

    if (category === "staff") {
      headers = [
        "EMP Code *",
        "Full Name *",
        "Department *",
        "Designation *",
        "Location *",
        "Status",
        "DOB (YYYY-MM-DD)",
        "Age",
        "DOJ (YYYY-MM-DD)",
        "Mobile *",
        "Aadhar Number *",
        "PAN Number",
        "UAN Number",
        "EPF Number",
        "ESI Number",
        "Blood Group",
        "Father Name",
        "Marital Status",
        "Marriage Date",
        "Gender",
        "Shirt Size",
        "Pant Size",
        "Shoe Size",
        "Emergency Contact Name",
        "Emergency Contact Phone",
        "Emergency Contact Relation",
        "Present Address",
        "Permanent Address",
        "Email",
        "Languages Known",
        "Education",
        "Education Year",
        "Previous Company",
        "Previous Exp Years",
        "Total Exp Years",
        "Bank Name",
        "Account Number",
        "Branch",
        "IFSC Code",
        "Fixed Salary",
        "Basic Salary",
        "HRA",
        "Medical Allowance",
        "Travelling Allowance",
        "Special Allowance",
        "Overtime Rate Per Hour",
        "Professional Tax",
        "Gross Salary",
      ];
      sampleRow = [
        "VME-1001",
        "Rajesh Kumar",
        departmentOptions[0]?.name || "Production",
        designationOptions[0]?.name || "Senior Engineer",
        locationOptions[0]?.name || "Factory",
        "Active",
        "1994-05-15",
        30,
        "2023-01-10",
        "9876543210",
        "123456789012",
        "ABCDE1234F",
        "100123456789",
        "TN/12345/001",
        "1234567890",
        "O+",
        "Sundaram",
        "Married",
        "2020-02-14",
        "Male",
        "40",
        "32",
        "8",
        "Sundaram",
        "9876543211",
        "Father",
        "123 Factory Road, Chennai",
        "123 Factory Road, Chennai",
        "rajesh@example.com",
        "English, Tamil",
        "B.E Civil",
        "2016",
        "L&T Construction",
        4,
        7,
        "State Bank of India",
        "123456789012",
        "Ambattur",
        "SBIN0001234",
        35000,
        17500,
        7000,
        2000,
        3000,
        3500,
        0,
        200,
        35000,
      ];
    } else if (category === "blue_collar") {
      headers = [
        "EMP Code *",
        "Full Name *",
        "Department *",
        "Designation *",
        "Location *",
        "Status",
        "DOB (YYYY-MM-DD)",
        "Age",
        "DOJ (YYYY-MM-DD)",
        "Mobile",
        "Aadhar Number",
        "PAN Number",
        "Blood Group",
        "Father Name",
        "Marital Status",
        "Emergency Contact Name",
        "Emergency Contact Phone",
        "Emergency Contact Relation",
        "Present Address",
        "Permanent Address",
        "Languages Known",
        "Bank Name",
        "Account Number",
        "Branch",
        "IFSC Code",
        "Fixed Salary",
        "Basic Salary",
        "HRA",
        "Medical Allowance",
        "Travelling Allowance",
        "Special Allowance",
        "Overtime Rate Per Hour",
        "Professional Tax",
        "Gross Salary",
      ];
      sampleRow = [
        "BC-2001",
        "Murugan S",
        departmentOptions[0]?.name || "Production",
        designationOptions[0]?.name || "Moulding Operator",
        locationOptions[0]?.name || "Factory",
        "Active",
        "1996-08-20",
        28,
        "2023-04-01",
        "9876543220",
        "234567890123",
        "",
        "B+",
        "Subramani",
        "Single",
        "Subramani",
        "9876543221",
        "Father",
        "Factory Quarters, Chennai",
        "Salem, Tamil Nadu",
        "Tamil",
        "Canara Bank",
        "987654321098",
        "Poonamallee",
        "CNRB0001234",
        18000,
        10000,
        4000,
        1000,
        1500,
        1500,
        100,
        150,
        18000,
      ];
    } else if (category === "subcontractor") {
      headers = [
        "Employee Code *",
        "Employee Name *",
        "Subcontractor Name *",
        "Subcontractor Code",
        "Department *",
        "Designation *",
        "Working Location *",
        "Bill Type * (NMR / Fixed / Production)",
        "Per Month Salary",
        "Per Day Salary",
        "Per Hour Salary",
        "Status",
      ];
      sampleRow = [
        "SUB-3001",
        "Selvam K",
        contractorOptions[0]?.name || "Sree Builders",
        contractorOptions[0]?.code || "CON-01",
        departmentOptions[0]?.name || "Casting",
        designationOptions[0]?.name || "Steel Fixer",
        locationOptions[0]?.name || "Factory",
        "NMR",
        0,
        750,
        93.75,
        "Active",
      ];
    } else {
      // Management
      headers = [
        "EMP Code *",
        "Full Name *",
        "Contractor *",
        "Department *",
        "Designation *",
        "Working Location *",
        "Status",
      ];
      sampleRow = [
        "MGT-4001",
        "Karthik Raja",
        "VME Group",
        "Management",
        "General Manager",
        locationOptions[0]?.name || "Head Office",
        "Active",
      ];
    }

    const data = [headers, sampleRow];
    const ws = XLSX.utils.aoa_to_sheet(data);

    // Style the header row
    const colWidths: { wch: number }[] = headers.map((h, i) => {
      const sampleLen = sampleRow[i] ? String(sampleRow[i]).length : 0;
      return { wch: Math.max(h.length + 3, sampleLen + 4, 14) };
    });
    ws["!cols"] = colWidths;

    for (let c = 0; c < headers.length; c++) {
      const cellRef = XLSX.utils.encode_cell({ r: 0, c });
      if (ws[cellRef]) {
        ws[cellRef].s = {
          font: { bold: true, color: { rgb: "FFFFFF" } },
          fill: { fgColor: { rgb: "1E293B" } }, // Slate 800
          alignment: { horizontal: "center", vertical: "center", wrapText: true },
        };
      }
    }

    XLSX.utils.book_append_sheet(wb, ws, "Template");
    XLSX.writeFile(wb, `${category}_employee_import_template.xlsx`);
    toast.success(`Downloaded ${categoryMeta.label} Excel template!`);
  };

  // 2. Handle File Upload & Parse
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setSelectedFile(file);
    try {
      const buffer = await file.arrayBuffer();
      const wb = XLSX.read(buffer, { type: "array", cellDates: true });
      const sheetName = wb.SheetNames[0];
      if (!sheetName) {
        toast.error("The uploaded Excel workbook contains no sheets.");
        return;
      }
      const sheet = wb.Sheets[sheetName];
      const parsedJson: any[] = XLSX.utils.sheet_to_json(sheet, {
        defval: "",
        raw: false,
        dateNF: "yyyy-mm-dd",
      });

      if (!parsedJson || parsedJson.length === 0) {
        toast.error("No data rows found in the uploaded file.");
        setRawRows([]);
        return;
      }

      setRawRows(parsedJson);
      toast.success(`Parsed ${parsedJson.length} rows from ${file.name}`);
    } catch (err: any) {
      console.error("Excel parse error:", err);
      toast.error("Failed to parse Excel file: " + (err.message || "Unknown error"));
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  // 2b. Open Edit Row Dialog
  const handleOpenEditRow = (index: number) => {
    const raw = rawRows[index];
    if (!raw) return;

    const rowParsed = parsedRows[index];

    setEditFormData({
      emp_code: rowParsed?.emp_code || getField(raw, "emp_code", "emp_id", "employee_code", "code"),
      name: rowParsed?.name || getField(raw, "name", "full_name", "employee_name"),
      department: rowParsed?.department || getField(raw, "department", "dept"),
      designation: rowParsed?.designation || getField(raw, "designation", "position"),
      location: rowParsed?.location || getField(raw, "location", "working_location", "site"),
      status: rowParsed?.status || getField(raw, "status") || "Active",

      // Subcontractor specific
      subcontractor_name: getField(raw, "subcontractor_name", "contractor", "subcontractor") || contractorOptions[0]?.name || "",
      subcontractor_code: getField(raw, "subcontractor_code") || "",
      bill_type: getField(raw, "bill_type") || "NMR",
      per_day_salary: getField(raw, "per_day_salary") || "",
      per_month_salary: getField(raw, "per_month_salary") || "",
      per_hour_salary: getField(raw, "per_hour_salary") || "",

      // Staff / Blue collar specific
      mobile: getField(raw, "mobile", "phone"),
      aadhar_number: getField(raw, "aadhar_number", "aadhar"),
      pan_number: getField(raw, "pan_number", "pan"),
      dob: formatDateValue(getField(raw, "dob", "dob (yyyy-mm-dd)", "date_of_birth")),
      age: getField(raw, "age"),
      doj: formatDateValue(getField(raw, "doj", "doj (yyyy-mm-dd)", "date_of_joining")),
      father_name: getField(raw, "father_name", "father"),
      blood_group: getField(raw, "blood_group", "blood"),
      marital_status: getField(raw, "marital_status") || "Single",
      bank_name: getField(raw, "bank_name", "bank"),
      account_number: getField(raw, "account_number", "accountno"),
      branch: getField(raw, "branch"),
      ifsc_code: getField(raw, "ifsc_code", "ifsc"),
      fixed_salary: getField(raw, "fixed_salary", "basic_salary"),
      basic_salary: getField(raw, "basic_salary"),
      hra: getField(raw, "hra"),
      gross_salary: getField(raw, "gross_salary"),

      // Management specific
      contractor: getField(raw, "contractor") || "VME Group",
    });
    setEditingRowIndex(index);
  };

  // 2c. Save Row Edits & Revalidate
  const handleSaveRowEdit = () => {
    if (editingRowIndex === null) return;
    const currentRaw = rawRows[editingRowIndex] || {};

    const updatedRaw: Record<string, any> = {
      ...currentRaw,
      ...editFormData,
      emp_code: editFormData.emp_code,
      emp_id: editFormData.emp_code,
      employee_code: editFormData.emp_code,
      name: editFormData.name,
      employee_name: editFormData.name,
      full_name: editFormData.name,
      department: editFormData.department,
      designation: editFormData.designation,
      location: editFormData.location,
      working_location: editFormData.location,
      status: editFormData.status || "Active",
    };

    if (category === "subcontractor") {
      updatedRaw.subcontractor_name = editFormData.subcontractor_name;
      updatedRaw.subcontractor_code = editFormData.subcontractor_code;
      updatedRaw.bill_type = editFormData.bill_type;
      updatedRaw.per_day_salary = editFormData.per_day_salary;
      updatedRaw.per_month_salary = editFormData.per_month_salary;
      updatedRaw.per_hour_salary = editFormData.per_hour_salary;
    } else if (category === "management") {
      updatedRaw.contractor = editFormData.contractor;
    } else {
      updatedRaw.mobile = editFormData.mobile;
      updatedRaw.aadhar_number = editFormData.aadhar_number;
      updatedRaw.pan_number = editFormData.pan_number;
      updatedRaw.dob = formatDateValue(editFormData.dob);
      updatedRaw.age = editFormData.age;
      updatedRaw.doj = formatDateValue(editFormData.doj);
      updatedRaw["DOB (YYYY-MM-DD)"] = updatedRaw.dob;
      updatedRaw["DOJ (YYYY-MM-DD)"] = updatedRaw.doj;
      updatedRaw.father_name = editFormData.father_name;
      updatedRaw.blood_group = editFormData.blood_group;
      updatedRaw.marital_status = editFormData.marital_status;
      updatedRaw.bank_name = editFormData.bank_name;
      updatedRaw.account_number = editFormData.account_number;
      updatedRaw.branch = editFormData.branch;
      updatedRaw.ifsc_code = editFormData.ifsc_code;
      updatedRaw.fixed_salary = editFormData.fixed_salary;
      updatedRaw.basic_salary = editFormData.basic_salary;
      updatedRaw.hra = editFormData.hra;
      updatedRaw.gross_salary = editFormData.gross_salary;
    }

    const nextRows = [...rawRows];
    nextRows[editingRowIndex] = updatedRaw;
    setRawRows(nextRows);
    setEditingRowIndex(null);
    toast.success(`Row #${editingRowIndex + 2} updated and revalidated!`);
  };

  // 2d. Remove Row from Batch
  const handleRemoveRow = (index: number) => {
    const rowToRemove = parsedRows[index];
    const next = rawRows.filter((_, i) => i !== index);
    setRawRows(next);
    toast.info(`Removed Row #${index + 2} (${rowToRemove?.name || rowToRemove?.emp_code || "Row"}) from import list`);
  };

  // Safe dropdown lists with custom value retention
  const deptDropdownList = useMemo(() => {
    const list = [...departmentOptions];
    if (editFormData.department && !list.some((d) => d.name.toLowerCase() === String(editFormData.department).toLowerCase())) {
      list.unshift({ code: "CUSTOM", name: editFormData.department });
    }
    return list;
  }, [departmentOptions, editFormData.department]);

  const desigDropdownList = useMemo(() => {
    const list = [...designationOptions];
    if (editFormData.designation && !list.some((p) => p.name.toLowerCase() === String(editFormData.designation).toLowerCase())) {
      list.unshift({ code: "CUSTOM", name: editFormData.designation });
    }
    return list;
  }, [designationOptions, editFormData.designation]);

  const locDropdownList = useMemo(() => {
    const list = [...locationOptions];
    if (editFormData.location && !list.some((l) => l.name.toLowerCase() === String(editFormData.location).toLowerCase())) {
      list.unshift({ code: "CUSTOM", name: editFormData.location });
    }
    return list;
  }, [locationOptions, editFormData.location]);

  const contractorDropdownList = useMemo(() => {
    const list = [...contractorOptions];
    if (editFormData.subcontractor_name && !list.some((c) => c.name.toLowerCase() === String(editFormData.subcontractor_name).toLowerCase())) {
      list.unshift({ code: "CUSTOM", name: editFormData.subcontractor_name });
    }
    return list;
  }, [contractorOptions, editFormData.subcontractor_name]);

  // 3. Execute Batch Database Insertion & Override
  const handleConfirmImport = async () => {
    const rowsToProcess = parsedRows.filter(
      (r) => r.action === "insert" || (overrideExisting && r.action === "override")
    );

    if (rowsToProcess.length === 0) {
      toast.error("No valid rows available to import. Please check validation errors.");
      return;
    }

    setIsImporting(true);
    setImportProgress({ current: 0, total: rowsToProcess.length });

    let createdCount = 0;
    let updatedCount = 0;
    const errorsList: string[] = [];
    const activeReactivations: any[] = [];
    const inactiveDeactivations: any[] = [];

    try {
      for (let i = 0; i < rowsToProcess.length; i++) {
        const item = rowsToProcess[i];
        setImportProgress({ current: i + 1, total: rowsToProcess.length });

        const raw = item.raw;
        const cleanCode = item.emp_code;
        const name = item.name;

        // Default password for ESS
        const defaultPasswordHash = bcrypt.hashSync(cleanCode, bcrypt.genSaltSync(10));

        if (category === "staff") {
          const payload: Record<string, any> = {
            emp_id: cleanCode,
            name: name,
            department: item.department || null,
            department_id: item.department_id || null,
            designation: item.designation || null,
            designation_id: item.designation_id || null,
            location: item.location || null,
            location_id: item.location_id || null,
            status: item.status || "Active",
            dob: formatDateValue(getField(raw, "dob", "dob (yyyy-mm-dd)", "date_of_birth")) || null,
            age: getField(raw, "age") || null,
            doj: formatDateValue(getField(raw, "doj", "doj (yyyy-mm-dd)", "date_of_joining")) || null,
            hire_date: formatDateValue(getField(raw, "doj", "doj (yyyy-mm-dd)", "date_of_joining")) || null,
            mobile: getField(raw, "mobile", "phone") || null,
            aadhar_number: getField(raw, "aadhar_number", "aadhar") || null,
            pan_number: getField(raw, "pan_number", "pan") || null,
            uan_number: getField(raw, "uan_number", "uan") || null,
            epf_number: getField(raw, "epf_number", "epf") || null,
            esi_number: getField(raw, "esi_number", "esi") || null,
            blood_group: getField(raw, "blood_group", "blood") || null,
            father_name: getField(raw, "father_name", "father") || null,
            marital_status: getField(raw, "marital_status", "marital") || "Single",
            marriage_date: formatDateValue(getField(raw, "marriage_date")) || null,
            shirt_size: getField(raw, "shirt_size") || null,
            pant_size: getField(raw, "pant_size") || null,
            shoe_size: getField(raw, "shoe_size") || null,
            emergency_contact_phone: getField(raw, "emergency_contact_phone") || null,
            emergency_contact_name: getField(raw, "emergency_contact_name") || null,
            emergency_contact_relation: getField(raw, "emergency_contact_relation") || null,
            present_address: getField(raw, "present_address") || null,
            permanent_address: getField(raw, "permanent_address") || null,
            email: getField(raw, "email") || null,
            languages_known: getField(raw, "languages_known") || null,
            education: getField(raw, "education") || null,
            education_year: getField(raw, "education_year") || null,
            previous_exp_years: getField(raw, "previous_exp_years") ? Number(getField(raw, "previous_exp_years")) : null,
            previous_company: getField(raw, "previous_company") || null,
            total_experience_years: getField(raw, "total_exp_years", "total_experience_years")
              ? Number(getField(raw, "total_exp_years", "total_experience_years"))
              : null,
            bank_name: getField(raw, "bank_name", "bank") || null,
            account_number: getField(raw, "account_number", "accountno") || null,
            branch: getField(raw, "branch") || null,
            ifsc_code: getField(raw, "ifsc_code", "ifsc") || null,
            fixed_salary: getField(raw, "fixed_salary") ? Number(getField(raw, "fixed_salary")) : null,
            basic_salary: getField(raw, "basic_salary") ? Number(getField(raw, "basic_salary")) : null,
            hra: getField(raw, "hra") ? Number(getField(raw, "hra")) : null,
            medical_allowance: getField(raw, "medical_allowance") ? Number(getField(raw, "medical_allowance")) : null,
            travelling_allowance: getField(raw, "travelling_allowance") ? Number(getField(raw, "travelling_allowance")) : null,
            special_allowance: getField(raw, "special_allowance") ? Number(getField(raw, "special_allowance")) : null,
            overtime_rate_per_hour: getField(raw, "overtime_rate_per_hour") ? Number(getField(raw, "overtime_rate_per_hour")) : null,
            professional_tax: getField(raw, "professional_tax") ? Number(getField(raw, "professional_tax")) : null,
            gross_salary: getField(raw, "gross_salary") ? Number(getField(raw, "gross_salary")) : null,
            password: defaultPasswordHash,
          };

          const { error } = await (supabase as any).from("vme_staff").upsert(payload, { onConflict: "emp_id" });
          if (error) throw error;

        } else if (category === "blue_collar") {
          const payload: Record<string, any> = {
            emp_id: cleanCode,
            name: name,
            department: item.department || null,
            department_id: item.department_id || null,
            designation: item.designation || null,
            designation_id: item.designation_id || null,
            location: item.location || null,
            location_id: item.location_id || null,
            status: item.status || "Active",
            dob: formatDateValue(getField(raw, "dob", "dob (yyyy-mm-dd)", "date_of_birth", "birth_date")) || null,
            age: getField(raw, "age") || null,
            doj: formatDateValue(getField(raw, "doj", "doj (yyyy-mm-dd)", "date_of_joining", "joining_date", "hire_date")) || null,
            mobile: getField(raw, "mobile") || null,
            aadhar_number: getField(raw, "aadhar_number", "aadhar") || null,
            pan_number: getField(raw, "pan_number", "pan") || null,
            blood_group: getField(raw, "blood_group") || null,
            father_name: getField(raw, "father_name") || null,
            marital_status: getField(raw, "marital_status") || "Single",
            emergency_contact_phone: getField(raw, "emergency_contact_phone") || null,
            emergency_contact_name: getField(raw, "emergency_contact_name") || null,
            emergency_contact_relation: getField(raw, "emergency_contact_relation") || null,
            present_address: getField(raw, "present_address") || null,
            permanent_address: getField(raw, "permanent_address") || null,
            languages_known: getField(raw, "languages_known") || null,
            bank_name: getField(raw, "bank_name") || null,
            account_number: getField(raw, "account_number") || null,
            branch: getField(raw, "branch") || null,
            ifsc_code: getField(raw, "ifsc_code") || null,
            fixed_salary: getField(raw, "fixed_salary") ? Number(getField(raw, "fixed_salary")) : null,
            basic_salary: getField(raw, "basic_salary") ? Number(getField(raw, "basic_salary")) : null,
            hra: getField(raw, "hra") ? Number(getField(raw, "hra")) : null,
            medical_allowance: getField(raw, "medical_allowance") ? Number(getField(raw, "medical_allowance")) : null,
            travelling_allowance: getField(raw, "travelling_allowance") ? Number(getField(raw, "travelling_allowance")) : null,
            special_allowance: getField(raw, "special_allowance") ? Number(getField(raw, "special_allowance")) : null,
            overtime_rate_per_hour: getField(raw, "overtime_rate_per_hour") ? Number(getField(raw, "overtime_rate_per_hour")) : null,
            professional_tax: getField(raw, "professional_tax") ? Number(getField(raw, "professional_tax")) : null,
            gross_salary: getField(raw, "gross_salary") ? Number(getField(raw, "gross_salary")) : null,
            password: defaultPasswordHash,
          };

          const { error } = await (supabase as any)
            .from("blue_collar_employees")
            .upsert(payload, { onConflict: "emp_id" });
          if (error) throw error;

        } else if (category === "subcontractor") {
          const subName = getField(raw, "subcontractor_name", "contractor") || "Subcontractor";
          const subCode = getField(raw, "subcontractor_code") || null;
          const billType = getField(raw, "bill_type") || "NMR";

          const payload: Record<string, any> = {
            employee_code: cleanCode,
            employee_name: name,
            subcontractor_name: subName,
            subcontractor_code: subCode,
            department: item.department || null,
            department_id: item.department_id || null,
            designation: item.designation || null,
            designation_id: item.designation_id || null,
            working_location: item.location || null,
            location_id: item.location_id || null,
            bill_type: billType,
            per_month_salary: getField(raw, "per_month_salary") ? Number(getField(raw, "per_month_salary")) : null,
            per_day_salary: getField(raw, "per_day_salary") ? Number(getField(raw, "per_day_salary")) : null,
            per_hour_salary: getField(raw, "per_hour_salary") ? Number(getField(raw, "per_hour_salary")) : null,
            status: item.status || "Active",
            password: defaultPasswordHash,
          };

          const { error } = await (supabase as any)
            .from("subcontractor_labour")
            .upsert(payload, { onConflict: "employee_code" });
          if (error) throw error;

        } else {
          // Management
          const payload: Record<string, any> = {
            emp_id: cleanCode,
            name: name,
            contractor: getField(raw, "contractor") || "VME Group",
            department: item.department || "Management",
            department_id: item.department_id || null,
            designation: item.designation || null,
            designation_id: item.designation_id || null,
            working_location: item.location || null,
            location_id: item.location_id || null,
            status: item.status || "Active",
            password: defaultPasswordHash,
          };

          const { error } = await (supabase as any)
            .from("vme_management")
            .upsert(payload, { onConflict: "emp_id" });
          if (error) throw error;
        }

        // Active status registry & 10-day grace period
        const isRowActive = !item.status || String(item.status).trim().toLowerCase() === "active";
        const nowIso = new Date().toISOString();
        const resolvedCatFormatted =
          category === "staff" ? "Staff" :
          category === "blue_collar" ? "Blue Collar" :
          category === "management" ? "Others" : "Subcontractor";
        const contractorName = getField(raw, "contractor", "subcontractor_name") ||
          (category === "staff" ? "Staff" : category === "blue_collar" ? "Blue Collar Employee" : category === "management" ? "VME Group" : "Subcontractor");

        if (isRowActive) {
          setEmployeeStatus(cleanCode, "active");
          activeReactivations.push({
            emp_code: cleanCode,
            emp_name: name,
            category: resolvedCatFormatted,
            contractor_name: contractorName,
            department: item.department || "Production",
            designation: item.designation || "Staff",
            days_inactive: 0,
            rejoined_punch_time: nowIso,
            rejoined_punch_device: "Bulk Excel Import",
            status: "approved",
            approved_by: "HR Admin (Bulk Import)",
            approved_at: nowIso,
            notes: "Activated via Bulk Excel Import (10-day grace period granted)",
            updated_at: nowIso,
          });
        } else {
          setEmployeeStatus(cleanCode, "inactive");
          inactiveDeactivations.push({
            emp_code: cleanCode,
            emp_name: name,
            category: resolvedCatFormatted,
            contractor_name: contractorName,
            department: item.department || "Production",
            designation: item.designation || "Staff",
            days_inactive: 10,
            rejoined_punch_time: nowIso,
            rejoined_punch_device: "Bulk Excel Import",
            status: "rejected",
            rejected_by: "HR Admin (Bulk Import)",
            rejected_at: nowIso,
            rejection_reason: "Marked Inactive via Bulk Excel Import",
            notes: "Deactivated manually via Bulk Excel Import",
            updated_at: nowIso,
          });
        }

        if (item.action === "insert") {
          createdCount++;
        } else {
          updatedCount++;
        }
      }

      // Persist reactivation status & grant 10-day grace period in Supabase
      if (activeReactivations.length > 0) {
        try {
          await (supabase as any)
            .from("hr_reactivation_requests")
            .upsert(activeReactivations, { onConflict: "emp_code" });
        } catch (reactErr) {
          console.warn("Failed to batch upsert active reactivations:", reactErr);
        }
      }

      if (inactiveDeactivations.length > 0) {
        try {
          await (supabase as any)
            .from("hr_reactivation_requests")
            .upsert(inactiveDeactivations, { onConflict: "emp_code" });
        } catch (reactErr) {
          console.warn("Failed to batch upsert inactive reactivations:", reactErr);
        }
      }

      // Auto-provision Supabase Auth logins for all categories in background
      try {
        await (supabase as any).rpc("provision_missing_employee_auth_users");
      } catch (authProvErr) {
        console.warn("Auto-provision missing employee logins notice:", authProvErr);
      }

      clearInactivityCache(true);
      qc.invalidateQueries({ queryKey: ["db_employees_direct_tables"] });
      qc.invalidateQueries({ queryKey: ["database_employees_unified_map"] });
      qc.invalidateQueries({ queryKey: ["vendor_employees_api"] });
      qc.invalidateQueries({ queryKey: ["workforce_inactivity_subcontractors"] });
      qc.invalidateQueries({ queryKey: ["hr_reactivation_requests"] });

      toast.success(
        `Import Complete: ${createdCount} employees added, ${updatedCount} updated${
          summary.skipped > 0 ? `, ${summary.skipped} skipped` : ""
        }.`
      );

      onSuccess();
      onOpenChange(false);
      // Reset state
      setRawRows([]);
      setSelectedFile(null);
    } catch (err: any) {
      console.error("Batch import error:", err);
      toast.error("Import failed: " + (err.message || "Unknown database error"));
    } finally {
      setIsImporting(false);
    }
  };

  const handleReset = () => {
    setRawRows([]);
    setSelectedFile(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[92vh] flex flex-col p-0 overflow-hidden bg-background">
        {/* Header */}
        <DialogHeader className="p-4 sm:p-5 pr-14 sm:pr-16 border-b border-border bg-card">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center font-bold shrink-0">
                <FileSpreadsheet className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <DialogTitle className="text-base sm:text-lg font-bold flex items-center gap-2 flex-wrap">
                  Bulk Import {categoryMeta.label} via Excel
                  <Badge variant="outline" className={`text-xs ${categoryMeta.bgColor} ${categoryMeta.color}`}>
                    {categoryMeta.label}
                  </Badge>
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground mt-0.5 truncate sm:whitespace-normal">
                  Upload an Excel (.xlsx / .xls) file to bulk add or update employees in the{" "}
                  <code className="text-foreground font-mono font-semibold">{categoryMeta.table}</code> table.
                </DialogDescription>
              </div>
            </div>

            <Button
              variant="outline"
              size="sm"
              onClick={handleDownloadTemplate}
              className="gap-1.5 h-8 text-xs font-semibold shrink-0 cursor-pointer border-primary/30 text-primary hover:bg-primary/10 self-start sm:self-center"
            >
              <Download className="w-3.5 h-3.5" />
              Download Template
            </Button>
          </div>
        </DialogHeader>

        {/* Body Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 text-xs">
          {/* Step 1: Upload / Dropzone & Override Toggle */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {/* File Dropzone */}
            <div className="md:col-span-2 border-2 border-dashed border-border rounded-xl p-4 bg-muted/20 hover:bg-muted/40 transition-colors flex flex-col items-center justify-center text-center relative cursor-pointer">
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={handleFileUpload}
                className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
              />
              <UploadCloud className="w-8 h-8 text-muted-foreground mb-2" />
              <div className="font-semibold text-xs text-foreground">
                {selectedFile ? selectedFile.name : "Click to select or drag and drop your Excel sheet"}
              </div>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                Supports .xlsx and .xls formatted with headers matching the template
              </p>
              {selectedFile && (
                <div className="mt-2 flex items-center gap-2">
                  <Badge variant="secondary" className="text-[11px]">
                    {(selectedFile.size / 1024).toFixed(1)} KB
                  </Badge>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleReset();
                    }}
                    className="h-6 px-2 text-xs text-rose-500 hover:text-rose-600 hover:bg-rose-500/10 cursor-pointer"
                  >
                    Remove
                  </Button>
                </div>
              )}
            </div>

            {/* Bulk Override Toggle Card */}
            <div className="border border-border rounded-xl p-3.5 bg-card flex flex-col justify-between space-y-2">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="bulk-override-toggle" className="font-semibold text-xs text-foreground flex items-center gap-1.5 cursor-pointer">
                    <ShieldAlert className="w-3.5 h-3.5 text-amber-500" />
                    Bulk Override
                  </Label>
                  <Switch
                    id="bulk-override-toggle"
                    checked={overrideExisting}
                    onCheckedChange={setOverrideExisting}
                  />
                </div>
                <p className="text-[11px] text-muted-foreground leading-relaxed">
                  {overrideExisting ? (
                    <span className="text-blue-600 dark:text-blue-400 font-medium">
                      <span className="font-bold">Override Enabled:</span> If an EMP Code already exists in {categoryMeta.label}, it will be updated with the Excel row values.
                    </span>
                  ) : (
                    <span>
                      <span className="font-bold text-foreground">Safe Mode (Default):</span> Existing EMP Codes will be safely skipped. Only new employees will be inserted.
                    </span>
                  )}
                </p>
              </div>

              <div className="text-[10px] text-muted-foreground/80 border-t pt-2">
                * Note: Cross-category duplicates are strictly blocked in both modes.
              </div>
            </div>
          </div>

          {/* Step 2: Validation Summary & Filter Pills */}
          {parsedRows.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between flex-wrap gap-2 p-2.5 bg-muted/40 rounded-xl border">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setActiveTabFilter("all")}
                    className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-all ${
                      activeTabFilter === "all"
                        ? "bg-foreground text-background shadow-xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    All ({summary.total})
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTabFilter("valid")}
                    className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-all flex items-center gap-1 ${
                      activeTabFilter === "valid"
                        ? "bg-emerald-600 text-white shadow-xs"
                        : "text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10"
                    }`}
                  >
                    <CheckCircle2 className="w-3 h-3" /> New ({summary.insert})
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTabFilter("override")}
                    className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-all flex items-center gap-1 ${
                      activeTabFilter === "override"
                        ? "bg-blue-600 text-white shadow-xs"
                        : "text-blue-600 dark:text-blue-400 hover:bg-blue-500/10"
                    }`}
                  >
                    <RefreshCw className="w-3 h-3" /> Update / Override ({summary.override})
                  </button>
                  {summary.skipped > 0 && (
                    <button
                      type="button"
                      onClick={() => setActiveTabFilter("skipped")}
                      className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-all flex items-center gap-1 ${
                        activeTabFilter === "skipped"
                          ? "bg-amber-600 text-white shadow-xs"
                          : "text-amber-600 dark:text-amber-400 hover:bg-amber-500/10"
                      }`}
                    >
                      <AlertTriangle className="w-3 h-3" /> Skipped ({summary.skipped})
                    </button>
                  )}
                  {summary.errors > 0 && (
                    <button
                      type="button"
                      onClick={() => setActiveTabFilter("errors")}
                      className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-all flex items-center gap-1 ${
                        activeTabFilter === "errors"
                          ? "bg-rose-600 text-white shadow-xs"
                          : "text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
                      }`}
                    >
                      <AlertCircle className="w-3 h-3" /> Errors ({summary.errors})
                    </button>
                  )}
                </div>

                <div className="text-[11px] text-muted-foreground font-medium">
                  {summary.validToProcess} of {summary.total} rows ready to import
                </div>
              </div>

              {/* Step 3: Interactive Preview Table */}
              <div className="border border-border rounded-xl overflow-hidden bg-card shadow-xs">
                <div className="max-h-[340px] overflow-y-auto">
                  <table className="w-full text-left border-collapse text-[11px]">
                    <thead className="bg-muted/70 sticky top-0 z-10 border-b border-border text-muted-foreground font-semibold">
                      <tr>
                        <th className="py-2 px-3 w-10 text-center">#</th>
                        <th className="py-2 px-3 w-28">Action</th>
                        <th className="py-2 px-3 w-24">EMP Code</th>
                        <th className="py-2 px-3 w-36">Name</th>
                        <th className="py-2 px-3 w-32">Department</th>
                        <th className="py-2 px-3 w-32">Designation</th>
                        <th className="py-2 px-3 w-28">Location</th>
                        <th className="py-2 px-3">Validation Status / Notes</th>
                        <th className="py-2 px-3 w-20 text-center">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                      {displayedRows.length === 0 ? (
                        <tr>
                          <td colSpan={9} className="py-6 text-center text-muted-foreground text-xs">
                            No rows match the selected filter.
                          </td>
                        </tr>
                      ) : (
                        displayedRows.map((row) => {
                          const isError = row.action === "error";
                          const isOverride = row.action === "override";
                          const isSkipped = row.action === "skipped";
                          const isInsert = row.action === "insert";

                          return (
                            <tr
                              key={row.rowNum}
                              className={`transition-colors ${
                                isError
                                  ? "bg-rose-500/5 hover:bg-rose-500/10"
                                  : isOverride
                                  ? "bg-blue-500/5 hover:bg-blue-500/10"
                                  : isSkipped
                                  ? "bg-amber-500/5 hover:bg-amber-500/10 text-muted-foreground"
                                  : "hover:bg-muted/30"
                              }`}
                            >
                              <td className="py-2 px-3 text-center text-muted-foreground font-mono">
                                {row.rowNum}
                              </td>
                              <td className="py-2 px-3">
                                {isInsert && (
                                  <Badge className="bg-emerald-600 hover:bg-emerald-600 text-white text-[10px] gap-1 px-1.5 py-0.5">
                                    <Check className="w-2.5 h-2.5" /> New Insert
                                  </Badge>
                                )}
                                {isOverride && (
                                  <Badge className="bg-blue-600 hover:bg-blue-600 text-white text-[10px] gap-1 px-1.5 py-0.5">
                                    <RefreshCw className="w-2.5 h-2.5" /> Override
                                  </Badge>
                                )}
                                {isSkipped && (
                                  <Badge variant="outline" className="text-amber-600 dark:text-amber-400 border-amber-500/40 text-[10px] gap-1 px-1.5 py-0.5">
                                    <AlertTriangle className="w-2.5 h-2.5" /> Skip
                                  </Badge>
                                )}
                                {isError && (
                                  <Badge variant="destructive" className="text-[10px] gap-1 px-1.5 py-0.5">
                                    <AlertCircle className="w-2.5 h-2.5" /> Error
                                  </Badge>
                                )}
                              </td>
                              <td className="py-2 px-3 font-semibold text-foreground font-mono">
                                {row.emp_code || <span className="text-rose-500 font-normal italic">Missing</span>}
                              </td>
                              <td className="py-2 px-3 font-medium text-foreground">
                                {row.name || <span className="text-rose-500 font-normal italic">Missing</span>}
                              </td>
                              <td className="py-2 px-3 text-muted-foreground truncate max-w-[120px]">
                                {row.department || <span className="text-muted-foreground/50">-</span>}
                              </td>
                              <td className="py-2 px-3 text-muted-foreground truncate max-w-[120px]">
                                {row.designation || <span className="text-muted-foreground/50">-</span>}
                              </td>
                              <td className="py-2 px-3 text-muted-foreground truncate max-w-[120px]">
                                {row.location || <span className="text-muted-foreground/50">-</span>}
                              </td>
                              <td className="py-2 px-3">
                                {row.errors.length > 0 && (
                                  <div className="text-rose-600 dark:text-rose-400 font-medium space-y-0.5">
                                    {row.errors.map((err, eIdx) => (
                                      <div key={eIdx} className="flex items-center gap-1">
                                        <AlertCircle className="w-3 h-3 shrink-0" />
                                        <span>{err}</span>
                                      </div>
                                    ))}
                                  </div>
                                )}
                                {row.warnings.length > 0 && row.errors.length === 0 && (
                                  <div className="text-muted-foreground space-y-0.5">
                                    {row.warnings.map((warn, wIdx) => (
                                      <div key={wIdx} className="flex items-center gap-1">
                                        <Info className="w-3 h-3 text-amber-500 shrink-0" />
                                        <span>{warn}</span>
                                      </div>
                                    ))}
                                  </div>
                                )}
                                {row.errors.length === 0 && row.warnings.length === 0 && (
                                  <span className="text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                                    <CheckCircle2 className="w-3 h-3" /> Ready
                                  </span>
                                )}
                              </td>
                              <td className="py-2 px-3 text-center">
                                <div className="flex items-center justify-center gap-1">
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => handleOpenEditRow(row.rowNum - 2)}
                                    className="h-7 w-7 p-0 text-muted-foreground hover:text-primary hover:bg-primary/10 cursor-pointer"
                                    title="Edit this row"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => handleRemoveRow(row.rowNum - 2)}
                                    className="h-7 w-7 p-0 text-muted-foreground hover:text-rose-600 hover:bg-rose-500/10 cursor-pointer"
                                    title="Remove this row"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </Button>
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* If no rows loaded yet */}
          {parsedRows.length === 0 && (
            <div className="p-6 text-center space-y-3 bg-muted/10 border rounded-xl">
              <Layers className="w-8 h-8 text-muted-foreground/60 mx-auto" />
              <div className="space-y-1">
                <h4 className="font-semibold text-xs text-foreground">How Bulk Import Works:</h4>
                <ol className="text-[11px] text-muted-foreground space-y-1 max-w-md mx-auto list-decimal list-inside text-left">
                  <li>Click <strong>Download Template</strong> to get the formatted Excel file for {categoryMeta.label}.</li>
                  <li>Paste or enter your employee data into the Excel sheet.</li>
                  <li>Upload the saved file above to review validation and duplicate checks.</li>
                  <li>Toggle <strong>Bulk Override</strong> if you want to update existing employees.</li>
                  <li>Click <strong>Confirm & Import</strong> to write directly to database.</li>
                </ol>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <DialogFooter className="p-4 border-t border-border bg-card flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            {isImporting ? (
              <span className="flex items-center gap-1.5 text-primary font-semibold">
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                Importing row {importProgress.current} of {importProgress.total}...
              </span>
            ) : parsedRows.length > 0 ? (
              <span>
                Ready to process: <strong className="text-foreground">{summary.validToProcess}</strong> employee(s)
              </span>
            ) : null}
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onOpenChange(false)}
              disabled={isImporting}
              className="h-8 text-xs cursor-pointer"
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handleConfirmImport}
              disabled={isImporting || parsedRows.length === 0 || summary.validToProcess === 0}
              className="h-8 gap-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
            >
              {isImporting ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  Importing...
                </>
              ) : (
                <>
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  Confirm & Import ({summary.validToProcess})
                </>
              )}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>

      {/* Quick Edit Row Dialog (Dynamic across all 4 categories) */}
      <Dialog
        open={editingRowIndex !== null}
        onOpenChange={(open) => {
          if (!open) setEditingRowIndex(null);
        }}
      >
        <DialogContent className="max-w-xl max-h-[88vh] flex flex-col p-0 overflow-hidden bg-background">
          <DialogHeader className="p-4 pr-12 border-b border-border bg-card">
            <div className="flex items-center justify-between">
              <div>
                <DialogTitle className="text-sm sm:text-base font-bold flex items-center gap-2">
                  <Pencil className="w-4 h-4 text-primary" />
                  Edit Row #{editingRowIndex !== null ? editingRowIndex + 2 : ""}
                  <Badge variant="outline" className={`text-[10px] ${categoryMeta.bgColor} ${categoryMeta.color}`}>
                    {categoryMeta.label}
                  </Badge>
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                  Update missing or invalid fields. When saved, this row is immediately re-checked.
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
            {/* Core Identification */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-[11px] font-semibold text-foreground">
                  EMP Code <span className="text-rose-500">*</span>
                </Label>
                <Input
                  value={editFormData.emp_code || ""}
                  onChange={(e) => setEditFormData((prev) => ({ ...prev, emp_code: e.target.value }))}
                  placeholder="e.g. 50602"
                  className="h-8 text-xs font-mono"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-[11px] font-semibold text-foreground">
                  Employee Name <span className="text-rose-500">*</span>
                </Label>
                <Input
                  value={editFormData.name || ""}
                  onChange={(e) => setEditFormData((prev) => ({ ...prev, name: e.target.value }))}
                  placeholder="e.g. Mohammed"
                  className="h-8 text-xs"
                />
              </div>
            </div>

            {/* Core Placement: Department, Designation, Location, Status */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 bg-muted/20 border border-border rounded-xl">
              <div className="space-y-1">
                <Label className="text-[11px] font-semibold text-foreground">
                  Department <span className="text-rose-500">*</span>
                </Label>
                <Select
                  value={editFormData.department || ""}
                  onValueChange={(val) => setEditFormData((prev) => ({ ...prev, department: val }))}
                >
                  <SelectTrigger className="h-8 text-xs bg-background">
                    <SelectValue placeholder="Select Department" />
                  </SelectTrigger>
                  <SelectContent className="max-h-56">
                    {deptDropdownList.map((dept) => (
                      <SelectItem key={dept.code || dept.name} value={dept.name} className="text-xs">
                        {dept.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-[11px] font-semibold text-foreground">
                  Designation <span className="text-rose-500">*</span>
                </Label>
                <Select
                  value={editFormData.designation || ""}
                  onValueChange={(val) => setEditFormData((prev) => ({ ...prev, designation: val }))}
                >
                  <SelectTrigger className="h-8 text-xs bg-background">
                    <SelectValue placeholder="Select Designation" />
                  </SelectTrigger>
                  <SelectContent className="max-h-56">
                    {desigDropdownList.map((desig) => (
                      <SelectItem key={desig.code || desig.name} value={desig.name} className="text-xs">
                        {desig.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-[11px] font-semibold text-foreground">
                  Location <span className="text-rose-500">*</span>
                </Label>
                <Select
                  value={editFormData.location || ""}
                  onValueChange={(val) => setEditFormData((prev) => ({ ...prev, location: val }))}
                >
                  <SelectTrigger className="h-8 text-xs bg-background">
                    <SelectValue placeholder="Select Location" />
                  </SelectTrigger>
                  <SelectContent className="max-h-56">
                    {locDropdownList.map((loc) => (
                      <SelectItem key={loc.code || loc.name} value={loc.name} className="text-xs">
                        {loc.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-[11px] font-semibold text-foreground">Status</Label>
                <Select
                  value={editFormData.status || "Active"}
                  onValueChange={(val) => setEditFormData((prev) => ({ ...prev, status: val }))}
                >
                  <SelectTrigger className="h-8 text-xs bg-background">
                    <SelectValue placeholder="Select Status" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Active" className="text-xs">Active</SelectItem>
                    <SelectItem value="Inactive" className="text-xs">Inactive</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Category 1: Subcontractor Details */}
            {category === "subcontractor" && (
              <div className="p-3 bg-muted/20 border border-border rounded-xl space-y-3">
                <div className="font-semibold text-xs text-foreground flex items-center gap-1.5">
                  Subcontractor & Billing Details
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-[11px] font-semibold text-foreground">
                      Subcontractor Name <span className="text-rose-500">*</span>
                    </Label>
                    <Select
                      value={editFormData.subcontractor_name || ""}
                      onValueChange={(val) => setEditFormData((prev) => ({ ...prev, subcontractor_name: val }))}
                    >
                      <SelectTrigger className="h-8 text-xs bg-background">
                        <SelectValue placeholder="Select Subcontractor" />
                      </SelectTrigger>
                      <SelectContent className="max-h-56">
                        {contractorDropdownList.map((c) => (
                          <SelectItem key={c.code || c.name} value={c.name} className="text-xs">
                            {c.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-[11px] font-semibold text-foreground">
                      Bill Type <span className="text-rose-500">*</span>
                    </Label>
                    <Select
                      value={editFormData.bill_type || "NMR"}
                      onValueChange={(val) => setEditFormData((prev) => ({ ...prev, bill_type: val }))}
                    >
                      <SelectTrigger className="h-8 text-xs bg-background">
                        <SelectValue placeholder="Select Bill Type" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="NMR" className="text-xs">NMR</SelectItem>
                        <SelectItem value="Fixed" className="text-xs">Fixed</SelectItem>
                        <SelectItem value="Production" className="text-xs">Production</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-[11px] font-semibold text-foreground">Subcontractor Code</Label>
                    <Input
                      value={editFormData.subcontractor_code || ""}
                      onChange={(e) => setEditFormData((prev) => ({ ...prev, subcontractor_code: e.target.value }))}
                      placeholder="e.g. SC-01"
                      className="h-8 text-xs"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label className="text-[11px] font-semibold text-foreground">Per Day Salary (₹)</Label>
                    <Input
                      type="number"
                      value={editFormData.per_day_salary || ""}
                      onChange={(e) => setEditFormData((prev) => ({ ...prev, per_day_salary: e.target.value }))}
                      placeholder="e.g. 750"
                      className="h-8 text-xs"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label className="text-[11px] font-semibold text-foreground">Per Month Salary (₹)</Label>
                    <Input
                      type="number"
                      value={editFormData.per_month_salary || ""}
                      onChange={(e) => setEditFormData((prev) => ({ ...prev, per_month_salary: e.target.value }))}
                      placeholder="e.g. 18000"
                      className="h-8 text-xs"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label className="text-[11px] font-semibold text-foreground">Per Hour Salary (₹)</Label>
                    <Input
                      type="number"
                      value={editFormData.per_hour_salary || ""}
                      onChange={(e) => setEditFormData((prev) => ({ ...prev, per_hour_salary: e.target.value }))}
                      placeholder="e.g. 93.75"
                      className="h-8 text-xs"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Category 2: Management Details */}
            {category === "management" && (
              <div className="p-3 bg-muted/20 border border-border rounded-xl space-y-3">
                <div className="font-semibold text-xs text-foreground">Group Profile</div>
                <div className="space-y-1">
                  <Label className="text-[11px] font-semibold text-foreground">
                    Contractor / Company <span className="text-rose-500">*</span>
                  </Label>
                  <Input
                    value={editFormData.contractor || "VME Group"}
                    onChange={(e) => setEditFormData((prev) => ({ ...prev, contractor: e.target.value }))}
                    placeholder="e.g. VME Group"
                    className="h-8 text-xs"
                  />
                </div>
              </div>
            )}

            {/* Category 3 & 4: Staff & Blue Collar Details */}
            {(category === "staff" || category === "blue_collar") && (
              <div className="p-3 bg-muted/20 border border-border rounded-xl space-y-3">
                <div className="font-semibold text-xs text-foreground flex items-center gap-1.5">
                  Personal, Statutory & Salary Details
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-[11px] font-semibold text-foreground">Mobile Number</Label>
                    <Input
                      value={editFormData.mobile || ""}
                      onChange={(e) => setEditFormData((prev) => ({ ...prev, mobile: e.target.value }))}
                      placeholder="10 digit mobile"
                      className="h-8 text-xs"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label className="text-[11px] font-semibold text-foreground">Aadhar Number</Label>
                    <Input
                      value={editFormData.aadhar_number || ""}
                      onChange={(e) => setEditFormData((prev) => ({ ...prev, aadhar_number: e.target.value }))}
                      placeholder="12 digit aadhar"
                      className="h-8 text-xs"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label className="text-[11px] font-semibold text-foreground">Date of Birth (DOB)</Label>
                    <Input
                      type="date"
                      value={editFormData.dob || ""}
                      onChange={(e) => setEditFormData((prev) => ({ ...prev, dob: e.target.value }))}
                      className="h-8 text-xs"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label className="text-[11px] font-semibold text-foreground">Date of Joining (DOJ)</Label>
                    <Input
                      type="date"
                      value={editFormData.doj || ""}
                      onChange={(e) => setEditFormData((prev) => ({ ...prev, doj: e.target.value }))}
                      className="h-8 text-xs"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label className="text-[11px] font-semibold text-foreground">Father Name</Label>
                    <Input
                      value={editFormData.father_name || ""}
                      onChange={(e) => setEditFormData((prev) => ({ ...prev, father_name: e.target.value }))}
                      placeholder="Father's full name"
                      className="h-8 text-xs"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label className="text-[11px] font-semibold text-foreground">Blood Group</Label>
                    <Select
                      value={editFormData.blood_group || ""}
                      onValueChange={(val) => setEditFormData((prev) => ({ ...prev, blood_group: val }))}
                    >
                      <SelectTrigger className="h-8 text-xs bg-background">
                        <SelectValue placeholder="Select Blood Group" />
                      </SelectTrigger>
                      <SelectContent>
                        {["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"].map((bg) => (
                          <SelectItem key={bg} value={bg} className="text-xs">
                            {bg}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-[11px] font-semibold text-foreground">Marital Status</Label>
                    <Select
                      value={editFormData.marital_status || "Single"}
                      onValueChange={(val) => setEditFormData((prev) => ({ ...prev, marital_status: val }))}
                    >
                      <SelectTrigger className="h-8 text-xs bg-background">
                        <SelectValue placeholder="Select Marital Status" />
                      </SelectTrigger>
                      <SelectContent>
                        {["Single", "Married", "Divorced", "Widowed"].map((ms) => (
                          <SelectItem key={ms} value={ms} className="text-xs">
                            {ms}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-[11px] font-semibold text-foreground">Fixed Salary (₹)</Label>
                    <Input
                      type="number"
                      value={editFormData.fixed_salary || ""}
                      onChange={(e) => setEditFormData((prev) => ({ ...prev, fixed_salary: e.target.value }))}
                      placeholder="e.g. 25000"
                      className="h-8 text-xs"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label className="text-[11px] font-semibold text-foreground">Bank Name</Label>
                    <Input
                      value={editFormData.bank_name || ""}
                      onChange={(e) => setEditFormData((prev) => ({ ...prev, bank_name: e.target.value }))}
                      placeholder="e.g. State Bank of India"
                      className="h-8 text-xs"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label className="text-[11px] font-semibold text-foreground">Account Number</Label>
                    <Input
                      value={editFormData.account_number || ""}
                      onChange={(e) => setEditFormData((prev) => ({ ...prev, account_number: e.target.value }))}
                      placeholder="Bank account number"
                      className="h-8 text-xs font-mono"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label className="text-[11px] font-semibold text-foreground">Branch</Label>
                    <Input
                      value={editFormData.branch || ""}
                      onChange={(e) => setEditFormData((prev) => ({ ...prev, branch: e.target.value }))}
                      placeholder="Bank branch name"
                      className="h-8 text-xs"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label className="text-[11px] font-semibold text-foreground">IFSC Code</Label>
                    <Input
                      value={editFormData.ifsc_code || ""}
                      onChange={(e) => setEditFormData((prev) => ({ ...prev, ifsc_code: e.target.value.toUpperCase() }))}
                      placeholder="e.g. SBIN0001234"
                      className="h-8 text-xs font-mono uppercase"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          <DialogFooter className="p-3 border-t border-border bg-card flex items-center justify-between">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setEditingRowIndex(null)}
              className="h-8 text-xs"
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handleSaveRowEdit}
              className="h-8 gap-1.5 text-xs font-semibold bg-primary text-primary-foreground"
            >
              <Check className="w-3.5 h-3.5" />
              Save Changes & Revalidate
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Dialog>
  );
}
