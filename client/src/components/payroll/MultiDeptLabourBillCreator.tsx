import React, { useState, useMemo, useEffect } from "react";
import { format, subDays, isValid, parseISO } from "date-fns";
import { toast } from "sonner";
import { useQuery } from "@tanstack/react-query";
import { PDFDocument } from "pdf-lib";
import { buildLabourBillPdfDoc } from "@/components/billing-document-form";
import { exportLabourBillToPdf } from "@/components/nmr-labour-bill-excel-modal";
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  DollarSign,
  FileSpreadsheet,
  FileText,
  Info,
  Lock,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Trash2,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  ColumnFilterHeader,
  applyColumnFilters,
  emptyColumnFilterState,
  type ColumnFilterState,
} from "@/components/ui/column-filter";
import {
  type NmrLabourBill,
  type NmrLabourBillItem,
  type NmrOtherDeduction,
  type LabourerDateBillingInfo,
  saveNmrLabourBill,
  generateNextNmrBillNumber,
  getLabourerDateBillingStatus,
  calculateUsageDeductionSplits,
  numberToWordsINR,
} from "@/lib/nmr-billing";
import { PRESEEDED_NMR_DEPARTMENTS, matchesDepartment } from "@/lib/nmr-auth";
import { useDatabaseEmployees } from "@/lib/db-employees";
import { formatLaborType, calculatePerHourSalary } from "@/lib/labor-categories";
import { exportSubcontractorBillsToExcel } from "@/components/nmr-labour-bill-excel-modal";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";

interface MultiDeptLabourBillCreatorProps {
  existingBills: NmrLabourBill[];
  userRole?: string;
  scope?: "factory" | "site";
  onBack: () => void;
  onGenerated: (createdBills: NmrLabourBill[]) => void;
}

interface LabourDateRow {
  date: string;
  dayName: string;
  hours: number;
  isBilled: boolean;
  billedInfo?: LabourerDateBillingInfo;
  selected: boolean;
}

interface MultiLabourLine {
  key: string; // `${dept}::${emp_code}`
  emp_code: string;
  emp_name: string;
  designation: string;
  contractor: string;
  department: string;
  working_location?: string;
  per_day_salary: number;
  per_hour_salary: number;
  labor_type: string;
  rate: number;
  included: boolean;
  dates: LabourDateRow[];
  total_hours: number;
  amount: number;
  unbilled_count: number;
  billed_count: number;
}

export function MultiDeptLabourBillCreator({
  existingBills,
  userRole = "HR Admin",
  scope = "factory",
  onBack,
  onGenerated,
}: MultiDeptLabourBillCreatorProps) {
  const { data: dbEmployeesMap } = useDatabaseEmployees();
  const dbEmployees = useMemo(
    () => (dbEmployeesMap ? Array.from(dbEmployeesMap.values()) : []),
    [dbEmployeesMap]
  );
  const allNmrDepartments = useMemo(
    () =>
      PRESEEDED_NMR_DEPARTMENTS.filter((d) =>
        scope === "site"
          ? d.department.trim().toLowerCase() === "kpr"
          : d.department.trim().toLowerCase() !== "kpr"
      ).map((d) => d.department),
    [scope]
  );

  // Section 1 state: Departments/Locations (all checked by default), Subcontractors (all checked by default), Dates, Work Orders
  const [selectedDepartments, setSelectedDepartments] = useState<string[]>(() =>
    PRESEEDED_NMR_DEPARTMENTS.filter((d) =>
      scope === "site"
        ? d.department.trim().toLowerCase() === "kpr"
        : d.department.trim().toLowerCase() !== "kpr"
    ).map((d) => d.department)
  );
  const [deptPopoverOpen, setDeptPopoverOpen] = useState(false);
  const [deptSearch, setDeptSearch] = useState("");
  const [selectedSubcontractors, setSelectedSubcontractors] = useState<string[]>([]);
  const [hasInitializedSubs, setHasInitializedSubs] = useState(false);
  const [subPopoverOpen, setSubPopoverOpen] = useState(false);
  const [subSearch, setSubSearch] = useState("");
  const [showTimeEntryStatusView, setShowTimeEntryStatusView] = useState(false);

  // Section 3 & 4 tabs, search & column filters
  const [dateTrackingTab, setDateTrackingTab] = useState<"unbilled" | "billed">("unbilled");
  const [unbilledSearch, setUnbilledSearch] = useState("");
  const [billedSearch, setBilledSearch] = useState("");
  const [labourSearch, setLabourSearch] = useState("");
  const [unbilledColState, setUnbilledColState] = useState<ColumnFilterState>(emptyColumnFilterState);
  const [billedColState, setBilledColState] = useState<ColumnFilterState>(emptyColumnFilterState);
  const [labourColState, setLabourColState] = useState<ColumnFilterState>(emptyColumnFilterState);

  const [startDate, setStartDate] = useState<string>(() => format(subDays(new Date(), 14), "yyyy-MM-dd"));
  const [endDate, setEndDate] = useState<string>(() => format(new Date(), "yyyy-MM-dd"));
  const [billDate, setBillDate] = useState<string>(() => format(new Date(), "yyyy-MM-dd"));
  const [workOrderBySub, setWorkOrderBySub] = useState<Record<string, string>>({});

  // Section 3 & 4 state
  const [labourLines, setLabourLines] = useState<MultiLabourLine[]>([]);
  const [isLoadingAttendance, setIsLoadingAttendance] = useState(false);

  // Section 5 state: Other Deductions & Labour Allocations
  const [otherDeductions, setOtherDeductions] = useState<NmrOtherDeduction[]>([]);
  const [isGenerating, setIsGenerating] = useState(false);

  // Fetch Labour Work Orders
  const { data: dbWorkOrders = [] } = useQuery({
    queryKey: ["work_orders_for_multi_nmr_billing"],
    queryFn: async () => {
      try {
        const { data } = await (supabase as any)
          .from("work_orders")
          .select("*, project:project_master(*), contractor:subcontractor_master(*), lines:work_order_lines(*)")
          .eq("wo_type", "Labour Work Order")
          .order("created_at", { ascending: false });
        return data || [];
      } catch {
        return [];
      }
    },
  });

  // NMR employees belonging to the currently selected departments (matching NMR Module · HR subcontractor rules)
  const nmrEmployeesInSelectedDepts = useMemo(() => {
    return dbEmployees.filter((emp) => {
      const c = String(emp.contractor || "").trim();
      const cLow = c.toLowerCase();
      const empIdStr = String(emp.emp_id || "").trim();
      const isBlueCollar =
        emp.sourceTable === "blue_collar_employees" ||
        cLow.includes("blue collar") ||
        cLow.includes("rathinam") ||
        (empIdStr.startsWith("20") && empIdStr.length >= 4);

      if (
        !c ||
        c === "—" ||
        cLow.includes("staff") ||
        cLow.includes("management") ||
        cLow.includes("vme group") ||
        isBlueCollar
      ) {
        return false;
      }

      const empDept = String(emp.department || "").trim();
      const empLoc = String(emp.location || "").trim();
      return selectedDepartments.some((d) => matchesDepartment(empDept, d, empLoc));
    });
  }, [dbEmployees, selectedDepartments]);

  // Available subcontractors across selected departments
  const availableSubcontractors = useMemo(() => {
    const set = new Set<string>();
    nmrEmployeesInSelectedDepts.forEach((emp) => {
      const sub = String(emp.contractor || "").trim();
      if (sub) set.add(sub);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [nmrEmployeesInSelectedDepts]);

  // Select all subcontractors by default when first loaded
  useEffect(() => {
    if (!hasInitializedSubs && availableSubcontractors.length > 0) {
      setSelectedSubcontractors(availableSubcontractors);
      setHasInitializedSubs(true);
    }
  }, [availableSubcontractors, hasInitializedSubs]);

  // Auto-map each subcontractor to their first matching Labour Work Order
  const workOrdersForSub = useMemo(() => {
    const map: Record<string, any[]> = {};
    availableSubcontractors.forEach((sub) => {
      const term = sub.toLowerCase().trim();
      map[sub] = dbWorkOrders.filter((wo: any) => {
        const cName = String(
          wo.subcontractor_name || wo.contractor?.company_name || wo.contractor?.name || ""
        )
          .toLowerCase()
          .trim();
        return cName && (cName.includes(term) || term.includes(cName));
      });
    });
    return map;
  }, [availableSubcontractors, dbWorkOrders]);

  useEffect(() => {
    setWorkOrderBySub((prev) => {
      const next = { ...prev };
      let changed = false;
      selectedSubcontractors.forEach((sub) => {
        const list = workOrdersForSub[sub] || [];
        if (list.length > 0 && (!next[sub] || !list.some((w: any) => w.id === next[sub]))) {
          next[sub] = list[0].id;
          changed = true;
        }
      });
      return changed ? next : prev;
    });
  }, [selectedSubcontractors, workOrdersForSub]);

  // Fetch saved attendance rows for the selected period (strictly NO biometric fallback)
  const { data: savedAttendanceRows = [], isFetching: isFetchingAtt } = useQuery({
    queryKey: ["nmr_attendance_multi_billing", scope, startDate, endDate],
    enabled: Boolean(startDate && endDate && startDate <= endDate),
    staleTime: 0,
    refetchOnMount: "always",
    queryFn: async () => {
      if (scope === "site") {
        const siteRes = await (supabase as any)
          .from("site_nmr_attendance")
          .select("*")
          .gte("attendance_date", startDate)
          .lte("attendance_date", endDate);
        return (!siteRes.error && Array.isArray(siteRes.data)) ? siteRes.data : [];
      }
      const factoryRes = await (supabase as any)
        .from("nmr_attendance")
        .select("*")
        .gte("attendance_date", startDate)
        .lte("attendance_date", endDate);
      return (!factoryRes.error && Array.isArray(factoryRes.data)) ? factoryRes.data : [];
    },
  });

  // Section 2: Time Entry verification per (Department, Subcontractor)
  const timeEntryStatuses = useMemo(() => {
    const rows: Array<{
      key: string;
      department: string;
      subcontractor: string;
      labourCount: number;
      savedDatesCount: number;
      isSaved: boolean;
      labours: typeof nmrEmployeesInSelectedDepts;
    }> = [];

    selectedDepartments.forEach((dept) => {
      selectedSubcontractors.forEach((sub) => {
        const pairLabours = nmrEmployeesInSelectedDepts.filter(
          (emp) =>
            matchesDepartment(String(emp.department || ""), dept, String(emp.location || "")) &&
            String(emp.contractor || "").trim() === sub
        );
        if (pairLabours.length === 0) return;

        const empCodeSet = new Set(
          pairLabours.map((e) => {
            const raw = String(e.emp_id || "").trim();
            return !isNaN(Number(raw)) ? String(parseInt(raw, 10)) : raw.toUpperCase();
          })
        );

        const matchingSavedDates = new Set<string>();
        savedAttendanceRows.forEach((att: any) => {
          if (scope === "site") {
            if (String(att.location || "KPR").trim().toLowerCase() !== dept.trim().toLowerCase()) return;
          } else {
            if (att.department && !matchesDepartment(att.department, dept)) return;
          }
          const dStr = String(att.attendance_date || "");
          if (!dStr || dStr < startDate || dStr > endDate) return;
          const rawCode = String(att.emp_code || "").trim();
          const norm = !isNaN(Number(rawCode)) ? String(parseInt(rawCode, 10)) : rawCode.toUpperCase();
          if (empCodeSet.has(norm)) {
            matchingSavedDates.add(dStr);
          }
        });

        rows.push({
          key: `${dept}::${sub}`,
          department: dept,
          subcontractor: sub,
          labourCount: pairLabours.length,
          savedDatesCount: matchingSavedDates.size,
          isSaved: matchingSavedDates.size > 0,
          labours: pairLabours,
        });
      });
    });

    return rows;
  }, [selectedDepartments, selectedSubcontractors, nmrEmployeesInSelectedDepts, savedAttendanceRows, startDate, endDate]);

  // Build Section 3 & Section 4 labourLines strictly from pairs where Time Entry IS saved
  useEffect(() => {
    setIsLoadingAttendance(isFetchingAtt);
    const savedPairs = timeEntryStatuses.filter((t) => t.isSaved);
    const nextLines: MultiLabourLine[] = [];

    savedPairs.forEach((pair) => {
      pair.labours.forEach((emp) => {
        const cleanCode = String(emp.emp_id || "").trim();
        const normCode = !isNaN(Number(cleanCode))
          ? String(parseInt(cleanCode, 10))
          : cleanCode.toUpperCase();

        const empRows = savedAttendanceRows.filter((att: any) => {
          if (scope === "site") {
            if (String(att.location || "KPR").trim().toLowerCase() !== pair.department.trim().toLowerCase()) return false;
          } else {
            if (att.department && !matchesDepartment(att.department, pair.department, String(emp.location || ""))) return false;
          }
          const dStr = String(att.attendance_date || "");
          if (!dStr || dStr < startDate || dStr > endDate) return false;
          const rRaw = String(att.emp_code || "").trim();
          const rNorm = !isNaN(Number(rRaw)) ? String(parseInt(rRaw, 10)) : rRaw.toUpperCase();
          return rNorm === normCode;
        });

        const hoursByDate = new Map<string, number>();
        empRows.forEach((r: any) => {
          const h = Number(r.total_hrs || r.work_hours || 0);
          if (h > 0) hoursByDate.set(r.attendance_date, h);
        });

        if (hoursByDate.size === 0) return;

        const perDaySalary = Number(emp.per_day_salary) || 0;
        const perHourSalary = calculatePerHourSalary(perDaySalary);
        const designation = emp.designation || "Helper";
        const laborType = formatLaborType(designation, perDaySalary);

        const dates: LabourDateRow[] = [];
        Array.from(hoursByDate.entries())
          .sort(([a], [b]) => a.localeCompare(b))
          .forEach(([dStr, hrs]) => {
            const parsed = parseISO(dStr);
            const dayName = isValid(parsed) ? format(parsed, "EEE") : "";
            const billingStatus = getLabourerDateBillingStatus(
              existingBills,
              cleanCode,
              dStr
            );
            dates.push({
              date: dStr,
              dayName,
              hours: hrs,
              isBilled: billingStatus.isBilled,
              billedInfo: billingStatus,
              selected: !billingStatus.isBilled,
            });
          });

        const unbilledDates = dates.filter((d) => !d.isBilled && d.selected);
        const totalHours = Math.round(unbilledDates.reduce((s, d) => s + d.hours, 0) * 100) / 100;
        const amount = Math.round(totalHours * perHourSalary);

        const actualDepartment = scope === "site"
          ? String(empRows[0]?.department || emp.department || "General").trim()
          : pair.department;
        const workingLocation = scope === "site"
          ? String(empRows[0]?.location || emp.location || pair.department || "KPR").trim()
          : undefined;

        nextLines.push({
          key: `${pair.department}::${cleanCode}`,
          emp_code: cleanCode,
          emp_name: emp.name || cleanCode,
          designation,
          contractor: pair.subcontractor,
          department: actualDepartment,
          working_location: workingLocation,
          per_day_salary: perDaySalary,
          per_hour_salary: perHourSalary,
          labor_type: laborType,
          rate: perHourSalary,
          included: unbilledDates.length > 0,
          dates,
          total_hours: totalHours,
          amount,
          unbilled_count: dates.filter((d) => !d.isBilled).length,
          billed_count: dates.filter((d) => d.isBilled).length,
        });
      });
    });

    setLabourLines(nextLines);
  }, [timeEntryStatuses, savedAttendanceRows, existingBills, isFetchingAtt, startDate, endDate]);

  // Toggle single unbilled date
  const handleToggleDateSelection = (lineKey: string, dateStr: string) => {
    setLabourLines((prev) =>
      prev.map((line) => {
        if (line.key !== lineKey) return line;
        const updatedDates = line.dates.map((d) =>
          d.date === dateStr && !d.isBilled ? { ...d, selected: !d.selected } : d
        );
        const totalHours =
          Math.round(
            updatedDates
              .filter((d) => !d.isBilled && d.selected)
              .reduce((s, d) => s + d.hours, 0) * 100
          ) / 100;
        const amount = Math.round(totalHours * line.rate);
        return {
          ...line,
          dates: updatedDates,
          total_hours: totalHours,
          amount,
          included: totalHours > 0 ? line.included : false,
        };
      })
    );
  };

  // Toggle all unbilled dates
  const handleToggleAllUnbilledDates = (selectAll: boolean) => {
    setLabourLines((prev) =>
      prev.map((line) => {
        const updatedDates = line.dates.map((d) =>
          !d.isBilled ? { ...d, selected: selectAll } : d
        );
        const totalHours =
          Math.round(
            updatedDates
              .filter((d) => !d.isBilled && d.selected)
              .reduce((s, d) => s + d.hours, 0) * 100
          ) / 100;
        const amount = Math.round(totalHours * line.rate);
        return {
          ...line,
          dates: updatedDates,
          total_hours: totalHours,
          amount,
          included: selectAll && totalHours > 0,
        };
      })
    );
  };

  const handleToggleLabourIncluded = (lineKey: string) => {
    setLabourLines((prev) =>
      prev.map((l) => (l.key === lineKey ? { ...l, included: !l.included } : l))
    );
  };

  // Aggregate Section 3 Unbilled & Billed date rows
  const { unbilledDateRows, billedDateRows } = useMemo(() => {
    const unbilled: Array<{ line: MultiLabourLine; d: LabourDateRow }> = [];
    const billed: Array<{ line: MultiLabourLine; d: LabourDateRow }> = [];
    labourLines.forEach((line) => {
      line.dates.forEach((d) => {
        if (d.isBilled) billed.push({ line, d });
        else unbilled.push({ line, d });
      });
    });
    return { unbilledDateRows: unbilled, billedDateRows: billed };
  }, [labourLines]);

  // Section 5: Other Deductions helpers
  const includedLines = useMemo(
    () => labourLines.filter((l) => l.included && l.total_hours > 0),
    [labourLines]
  );

  const handleAddOtherDeduction = () => {
    if (includedLines.length === 0) {
      toast.error("Please include at least one labour before adding deductions.");
      return;
    }
    const newDed: NmrOtherDeduction = {
      id: `ded_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      reason: "",
      total_amount: 0,
      split_type: "usage",
      allocations: includedLines.map((l) => ({
        emp_code: l.emp_code,
        emp_name: `${l.emp_name} (${l.department})`,
        usage_units: 1,
        amount: 0,
      })),
    };
    setOtherDeductions((prev) => [...prev, newDed]);
  };

  const handleUpdateDeductionReason = (id: string, reason: string) => {
    setOtherDeductions((prev) => prev.map((d) => (d.id === id ? { ...d, reason } : d)));
  };

  const handleUpdateDeductionAmount = (id: string, amount: number) => {
    setOtherDeductions((prev) =>
      prev.map((d) => {
        if (d.id !== id) return d;
        const totalAmount = Math.max(0, amount);
        if (d.split_type === "usage") {
          return {
            ...d,
            total_amount: totalAmount,
            allocations: calculateUsageDeductionSplits(totalAmount, d.allocations),
          };
        }
        return { ...d, total_amount: totalAmount };
      })
    );
  };

  const handleUpdateDeductionSplitType = (id: string, split_type: "usage" | "direct") => {
    setOtherDeductions((prev) =>
      prev.map((d) => {
        if (d.id !== id) return d;
        if (split_type === "usage") {
          return {
            ...d,
            split_type,
            allocations: calculateUsageDeductionSplits(d.total_amount, d.allocations),
          };
        }
        return { ...d, split_type };
      })
    );
  };

  const handleUpdateAllocationUnits = (id: string, empCode: string, units: number) => {
    setOtherDeductions((prev) =>
      prev.map((d) => {
        if (d.id !== id) return d;
        const updated = d.allocations.map((a) =>
          a.emp_code === empCode ? { ...a, usage_units: Math.max(0, units) } : a
        );
        return {
          ...d,
          allocations: calculateUsageDeductionSplits(d.total_amount, updated),
        };
      })
    );
  };

  const handleUpdateDirectAmount = (id: string, empCode: string, amt: number) => {
    setOtherDeductions((prev) =>
      prev.map((d) => {
        if (d.id !== id) return d;
        const updated = d.allocations.map((a) =>
          a.emp_code === empCode ? { ...a, amount: Math.max(0, amt) } : a
        );
        return { ...d, allocations: updated };
      })
    );
  };

  // Map deductions by emp_code
  const deductionsByEmpCode = useMemo(() => {
    const map = new Map<string, number>();
    otherDeductions.forEach((d) => {
      d.allocations.forEach((a) => {
        map.set(a.emp_code, (map.get(a.emp_code) || 0) + (a.amount || 0));
      });
    });
    return map;
  }, [otherDeductions]);

  // Section 6: Per-(Department, Subcontractor) Bill Summaries
  const billSummaries = useMemo(() => {
      const groups = new Map<
      string,
      {
        department: string;
        working_location?: string;
        subcontractor: string;
        lines: MultiLabourLine[];
        totalHours: number;
        grossWages: number;
        otherDed: number;
        tdsAmount: number;
        netPayable: number;
      }
    >();

    includedLines.forEach((line) => {
      const k = scope === "site"
        ? `${line.working_location || "KPR"}::${line.department}::${line.contractor}`
        : `${line.department}::${line.contractor}`;
      if (!groups.has(k)) {
        groups.set(k, {
          department: line.department,
          working_location: line.working_location,
          subcontractor: line.contractor,
          lines: [],
          totalHours: 0,
          grossWages: 0,
          otherDed: 0,
          tdsAmount: 0,
          netPayable: 0,
        });
      }
      const g = groups.get(k)!;
      const empOtherDed = deductionsByEmpCode.get(line.emp_code) || 0;
      const empTds = Math.round(line.amount * 0.01);
      const empNet = Math.max(0, line.amount - empTds - empOtherDed);

      g.lines.push(line);
      g.totalHours = Math.round((g.totalHours + line.total_hours) * 100) / 100;
      g.grossWages += line.amount;
      g.otherDed += empOtherDed;
      g.tdsAmount += empTds;
      g.netPayable += empNet;
    });

    return Array.from(groups.values());
  }, [includedLines, deductionsByEmpCode]);

  const grandTotals = useMemo(() => {
    return billSummaries.reduce(
      (acc, g) => ({
        labours: acc.labours + g.lines.length,
        hours: Math.round((acc.hours + g.totalHours) * 100) / 100,
        gross: acc.gross + g.grossWages,
        otherDed: acc.otherDed + g.otherDed,
        tds: acc.tds + g.tdsAmount,
        net: acc.net + g.netPayable,
      }),
      { labours: 0, hours: 0, gross: 0, otherDed: 0, tds: 0, net: 0 }
    );
  }, [billSummaries]);

  // Generate Bills & Download Excel per Sub-Contractor (with separate sheets per Department)
  const handleGenerateBills = async () => {
    if (billSummaries.length === 0) {
      toast.error("No billable labours with saved Time Entry and unbilled hours selected.");
      return;
    }

    for (let i = 0; i < otherDeductions.length; i++) {
      const ded = otherDeductions[i];
      if (!ded.reason.trim()) {
        toast.error(`Please provide a reason for Deduction #${i + 1}`);
        return;
      }
      if (ded.total_amount <= 0) {
        toast.error(`Total amount for Deduction "${ded.reason}" must be greater than ₹0`);
        return;
      }
      const sumAlloc = ded.allocations.reduce((s, a) => s + (a.amount || 0), 0);
      if (sumAlloc !== ded.total_amount) {
        toast.error(
          `In Deduction "${ded.reason}", sum of allocations (₹${sumAlloc}) does not match total (₹${ded.total_amount}).`
        );
        return;
      }
    }

    setIsGenerating(true);
    try {
      const createdBills: NmrLabourBill[] = [];

      for (const group of billSummaries) {
        const billNo = await generateNextNmrBillNumber();
        const selectedWoId = workOrderBySub[group.subcontractor];
        const woObj = (workOrdersForSub[group.subcontractor] || []).find(
          (w: any) => w.id === selectedWoId
        );

        const items: NmrLabourBillItem[] = group.lines.map((l, idx) => {
          const empOtherDed = deductionsByEmpCode.get(l.emp_code) || 0;
          const tdsAmt = Math.round(l.amount * 0.01);
          const netPayable = Math.max(0, l.amount - tdsAmt - empOtherDed);
          const selectedDates = l.dates.filter((d) => !d.isBilled && d.selected);
          const billedDates = selectedDates.map((d) => d.date);
          const dailyHours: Record<string, number> = {};
          selectedDates.forEach((d) => {
            dailyHours[d.date] = d.hours;
          });

          return {
            id: `item_${idx + 1}`,
            s_no: idx + 1,
            description: `${l.emp_name} - ${l.labor_type}`,
            uom: "Hrs",
            qty: l.total_hours,
            rate: l.rate,
            amount: l.amount,
            emp_code: l.emp_code,
            emp_name: l.emp_name,
            designation: l.designation,
            per_day_salary: l.per_day_salary,
            per_hour_salary: l.rate,
            labor_type: l.labor_type,
            billed_dates: billedDates,
            daily_hours: dailyHours,
            tds_amount: tdsAmt,
            other_deductions_amount: empOtherDed,
            net_payable: netPayable,
            department: l.department,
            ...(l.working_location ? { working_location: l.working_location } : {}),
          };
        });

        // Deductions belonging to this group's employees
        const groupEmpCodes = new Set(group.lines.map((l) => l.emp_code));
        const groupDeds: NmrOtherDeduction[] = otherDeductions
          .map((d) => {
            const allocs = d.allocations.filter((a) => groupEmpCodes.has(a.emp_code));
            const tot = allocs.reduce((s, a) => s + (a.amount || 0), 0);
            return { ...d, total_amount: tot, allocations: allocs };
          })
          .filter((d) => d.total_amount > 0);

        const newBill: NmrLabourBill = {
          id: `bill_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          bill_no: billNo,
          bill_date: billDate,
          billing_period_start: startDate,
          billing_period_end: endDate,
          department: group.department,
          ...(group.working_location ? { working_location: group.working_location } : {}),
          work_order_id: woObj?.id || "",
          work_order_no: woObj?.wo_number || "—",
          contractor_id: woObj?.contractor_id || "",
          company_name: "VME Precast Products",
          company_address: "No 114, Shop No 5\nTS Krishna Nagar, Mugappair East,\nChennai 600037\nTamil Nadu",
          company_gstin: "33AATFV6546M1ZB",
          subcontractor_name: group.subcontractor,
          subcontractor_so: "",
          subcontractor_address: "",
          subcontractor_gstin: "",
          subcontractor_pan: "",
          items,
          other_deductions: groupDeds,
          total_other_deductions: group.otherDed,
          sub_total: group.grossWages,
          total: group.grossWages,
          tds_pct: 1,
          tds_amount: group.tdsAmount,
          retention_pct: 0,
          retention_amount: 0,
          round_off: 0,
          grand_total: group.netPayable,
          grand_total_words: numberToWordsINR(group.netPayable),
          net_payable_total: group.netPayable,
          status: "Pending HR Approval",
          created_by: userRole,
          created_at: new Date().toISOString(),
        };

        const saved = await saveNmrLabourBill(newBill);
        createdBills.push(saved);
      }

      // Download separate Excel workbook per Sub-Contractor (with separate sheets per Department)
      const billsBySub = new Map<string, NmrLabourBill[]>();
      createdBills.forEach((b) => {
        if (!billsBySub.has(b.subcontractor_name)) billsBySub.set(b.subcontractor_name, []);
        billsBySub.get(b.subcontractor_name)!.push(b);
      });

      billsBySub.forEach((subBills, subName) => {
        exportSubcontractorBillsToExcel(subName, subBills, startDate, endDate);
      });

      // Also generate & download ONE combined PDF containing all Bills + Attendance Details
      try {
        const mergedPdf = await PDFDocument.create();
        for (const b of createdBills) {
          const billDoc = await buildLabourBillPdfDoc(b);
          const billBytes = new Uint8Array(billDoc.output("arraybuffer"));
          const billPdf = await PDFDocument.load(billBytes);
          const billPages = await mergedPdf.copyPages(billPdf, billPdf.getPageIndices());
          billPages.forEach((p) => mergedPdf.addPage(p));

          const attBytes = await exportLabourBillToPdf(b, undefined, true);
          if (attBytes) {
            const attPdf = await PDFDocument.load(attBytes);
            const attPages = await mergedPdf.copyPages(attPdf, attPdf.getPageIndices());
            attPages.forEach((p) => mergedPdf.addPage(p));
          }
        }
        const mergedBytes = await mergedPdf.save();
        const blob = new Blob([new Uint8Array(mergedBytes)], { type: "application/pdf" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `Labour_Bills_Combined_${startDate}_to_${endDate}.pdf`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      } catch (pdfErr) {
        console.warn("Combined PDF export warning:", pdfErr);
      }

      toast.success(
        `Generated ${createdBills.length} bill(s), downloaded ${billsBySub.size} Excel workbook(s) & 1 combined PDF!`
      );
      onGenerated(createdBills);
    } catch (err: any) {
      toast.error(err?.message || "Failed to generate bills.");
    } finally {
      setIsGenerating(false);
    }
  };

  const filteredDepts = useMemo(() => {
    const q = deptSearch.trim().toLowerCase();
    if (!q) return allNmrDepartments;
    return allNmrDepartments.filter((d) => d.toLowerCase().includes(q));
  }, [allNmrDepartments, deptSearch]);

  const filteredSubs = useMemo(() => {
    const q = subSearch.trim().toLowerCase();
    if (!q) return availableSubcontractors;
    return availableSubcontractors.filter((s) => s.toLowerCase().includes(q));
  }, [availableSubcontractors, subSearch]);

  const dateRowAccessor = (row: { line: MultiLabourLine; d: LabourDateRow }, key: string): string => {
    const { line, d } = row;
    switch (key) {
      case "date": return d.date;
      case "dayName": return d.dayName;
      case "emp_code": return line.emp_code;
      case "emp_name": return line.emp_name;
      case "department": return line.department;
      case "working_location": return line.working_location || "";
      case "contractor": return line.contractor;
      case "designation": return line.designation;
      case "hours": return d.hours.toFixed(2);
      case "rate": return line.rate.toFixed(2);
      case "line_total": return String(Math.round(d.hours * line.rate));
      case "status": return d.isBilled ? "Billed" : "Unbilled";
      case "bill_no": return d.billedInfo?.billNo || "Billed";
      default: return "";
    }
  };

  const unbilledRowsWithSearch = useMemo(() => {
    const q = unbilledSearch.trim().toLowerCase();
    if (!q) return unbilledDateRows;
    return unbilledDateRows.filter(({ line, d }) =>
      d.date.toLowerCase().includes(q) ||
      line.emp_code.toLowerCase().includes(q) ||
      line.contractor.toLowerCase().includes(q) ||
      line.department.toLowerCase().includes(q) ||
      line.emp_name.toLowerCase().includes(q)
    );
  }, [unbilledDateRows, unbilledSearch]);

  const filteredUnbilledRows = useMemo(
    () => applyColumnFilters(unbilledRowsWithSearch, unbilledColState, dateRowAccessor),
    [unbilledRowsWithSearch, unbilledColState]
  );

  const billedRowsWithSearch = useMemo(() => {
    const q = billedSearch.trim().toLowerCase();
    if (!q) return billedDateRows;
    return billedDateRows.filter(({ line, d }) =>
      d.date.toLowerCase().includes(q) ||
      line.emp_code.toLowerCase().includes(q) ||
      line.contractor.toLowerCase().includes(q) ||
      line.department.toLowerCase().includes(q) ||
      line.emp_name.toLowerCase().includes(q)
    );
  }, [billedDateRows, billedSearch]);

  const filteredBilledRows = useMemo(
    () => applyColumnFilters(billedRowsWithSearch, billedColState, dateRowAccessor),
    [billedRowsWithSearch, billedColState]
  );

  const labourLineAccessor = (l: MultiLabourLine, key: string): string => {
    const otherDed = deductionsByEmpCode.get(l.emp_code) || 0;
    const tdsAmt = l.included ? Math.round(l.amount * 0.01) : 0;
    const netPay = l.included ? Math.max(0, l.amount - tdsAmt - otherDed) : 0;
    switch (key) {
      case "emp_code": return l.emp_code;
      case "emp_name": return l.emp_name;
      case "department": return l.department;
      case "working_location": return l.working_location || "";
      case "contractor": return l.contractor;
      case "designation": return l.designation;
      case "labor_type": return l.labor_type;
      case "per_day_salary": return String(l.per_day_salary);
      case "total_hours": return l.total_hours.toFixed(2);
      case "rate": return l.rate.toFixed(2);
      case "amount": return String(l.amount);
      case "other_ded": return String(otherDed);
      case "tds": return String(tdsAmt);
      case "net_pay": return String(netPay);
      default: return "";
    }
  };

  const labourLinesWithSearch = useMemo(() => {
    const q = labourSearch.trim().toLowerCase();
    if (!q) return labourLines;
    return labourLines.filter((l) =>
      l.emp_code.toLowerCase().includes(q) ||
      l.emp_name.toLowerCase().includes(q) ||
      l.department.toLowerCase().includes(q) ||
      l.contractor.toLowerCase().includes(q) ||
      l.dates.some((d) => d.date.toLowerCase().includes(q))
    );
  }, [labourLines, labourSearch]);

  const filteredLabourLines = useMemo(
    () => applyColumnFilters(labourLinesWithSearch, labourColState, labourLineAccessor),
    [labourLinesWithSearch, labourColState, deductionsByEmpCode]
  );

  const allFilteredUnbilledSelected =
    filteredUnbilledRows.length > 0 && filteredUnbilledRows.every(({ d }) => d.selected);

  const handleToggleFilteredUnbilledDates = (selectAll: boolean) => {
    const targetKeys = new Set(filteredUnbilledRows.map(({ line, d }) => `${line.key}::${d.date}`));
    setLabourLines((prev) =>
      prev.map((line) => {
        const updatedDates = line.dates.map((d) =>
          !d.isBilled && targetKeys.has(`${line.key}::${d.date}`) ? { ...d, selected: selectAll } : d
        );
        const totalHours =
          Math.round(
            updatedDates
              .filter((d) => !d.isBilled && d.selected)
              .reduce((s, d) => s + d.hours, 0) * 100
          ) / 100;
        const amount = Math.round(totalHours * line.rate);
        return {
          ...line,
          dates: updatedDates,
          total_hours: totalHours,
          amount,
          included: totalHours > 0,
        };
      })
    );
  };

  if (showTimeEntryStatusView) {
    return (
      <div className="space-y-3 animate-in fade-in w-full">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-card border border-border p-3 rounded-xl shadow-xs">
          <div className="flex items-center gap-3">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowTimeEntryStatusView(false)}
              className="gap-1.5 text-xs h-8 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> Back
            </Button>
            <div>
              <h2 className="text-sm font-bold tracking-tight text-foreground flex items-center gap-2">
                <Clock className="w-4 h-4 text-primary" /> Time Entry Status ({scope === "site" ? "Location" : "Department"} &amp; Sub-Contractor Wise)
              </h2>
              <p className="text-[11px] text-muted-foreground">
                Only {scope === "site" ? "locations" : "departments"} and subcontractors with <strong>saved Time Entry</strong> in this period can proceed to billing. Missing entries are blocked.
              </p>
            </div>
          </div>
          {isLoadingAttendance && (
            <span className="text-xs text-primary flex items-center gap-1">
              <RefreshCw className="w-3.5 h-3.5 animate-spin" /> Checking Time Entries...
            </span>
          )}
        </div>

        <Card className="p-3 bg-card border-border shadow-xs">
          <div className="border border-border rounded-lg overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="bg-muted border-b border-border text-[11px] font-bold uppercase text-muted-foreground">
                <tr>
                  <th className="px-3 py-2">{scope === "site" ? "NMR Location" : "Department"}</th>
                  <th className="px-3 py-2">Sub-Contractor</th>
                  <th className="px-3 py-2 text-center">Labours</th>
                  <th className="px-3 py-2 text-center">Saved Time Entry Days</th>
                  <th className="px-3 py-2 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {timeEntryStatuses.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="text-center py-6 text-muted-foreground">
                      No matching NMR labourers found for the selected Departments and Sub-Contractors.
                    </td>
                  </tr>
                ) : (
                  timeEntryStatuses.map((row) => (
                    <tr key={row.key} className="hover:bg-muted/20">
                      <td className="px-3 py-2 font-semibold">{row.department}</td>
                      <td className="px-3 py-2">{row.subcontractor}</td>
                      <td className="px-3 py-2 text-center font-mono">{row.labourCount}</td>
                      <td className="px-3 py-2 text-center font-mono">{row.savedDatesCount} day(s)</td>
                      <td className="px-3 py-2 text-center">
                        {row.isSaved ? (
                          <Badge className="bg-emerald-500/15 text-emerald-700 border-emerald-500/30 text-[10px] font-semibold">
                            <CheckCircle2 className="w-3 h-3 mr-1" /> Entered &amp; Saved
                          </Badge>
                        ) : (
                          <Badge className="bg-destructive/15 text-destructive border-destructive/30 text-[10px] font-semibold">
                            <ShieldAlert className="w-3 h-3 mr-1" /> Not Entered (Blocked)
                          </Badge>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-3 animate-in fade-in w-full">
      {/* Top Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-card border border-border p-3 rounded-xl shadow-xs">
        <div className="flex items-center gap-3">
          <Button variant="outline" size="sm" onClick={onBack} className="gap-1.5 text-xs h-8 cursor-pointer">
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Bills List
          </Button>
          <h2 className="text-base font-bold tracking-tight text-foreground flex items-center gap-2">
            <FileText className="w-4 h-4 text-primary" /> Generate Labour Bill
          </h2>
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setShowTimeEntryStatusView(true)}
            className="gap-1.5 text-xs font-semibold h-8 cursor-pointer"
          >
            <Clock className="w-3.5 h-3.5 text-primary" /> Time Entry Status
          </Button>
          <Button
            size="sm"
            disabled={isGenerating || billSummaries.length === 0}
            onClick={handleGenerateBills}
            className="gap-1.5 text-xs font-semibold h-8 shadow-xs cursor-pointer"
          >
            {isGenerating ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <FileSpreadsheet className="w-3.5 h-3.5" />
            )}
            Generate Bill ({billSummaries.length})
          </Button>
        </div>
      </div>

      {/* 1. Billing Parameters, NMR Departments & Sub-Contractors */}
      <Card className="p-3.5 bg-card border-border shadow-xs space-y-3">
        <div className="border-b border-border pb-2 flex items-center justify-between">
          <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
            {scope === "site"
              ? "1. Billing Parameters, NMR Locations & Sub-Contractors"
              : "1. Billing Parameters, NMR Departments & Sub-Contractors"}
          </h3>
          <span className="text-[11px] text-muted-foreground">
            {selectedDepartments.length} / {allNmrDepartments.length} {scope === "site" ? "Locations" : "Departments"} · {selectedSubcontractors.length} / {availableSubcontractors.length} Sub-Contractors
          </span>
        </div>

        {/* NMR Departments/Locations Dropdown, Sub-Contractors Dropdown, Period Start, Period End, Bill Date */}
        <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
          <div className="space-y-1">
            <Label className="text-xs font-semibold">
              {scope === "site" ? "NMR Locations *" : "NMR Departments *"}
            </Label>
            <Popover open={deptPopoverOpen} onOpenChange={setDeptPopoverOpen}>
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  role="combobox"
                  className="w-full h-9 justify-between bg-background text-xs font-normal px-3"
                >
                  <span className="truncate">
                    {selectedDepartments.length === 0
                      ? scope === "site" ? "Select NMR Locations" : "Select NMR Departments"
                      : selectedDepartments.length === allNmrDepartments.length
                      ? `All Selected (${selectedDepartments.length})`
                      : `${selectedDepartments.length} ${scope === "site" ? "Location(s)" : "Department(s)"} Selected`}
                  </span>
                  <ChevronDown className="ml-2 h-3.5 w-3.5 shrink-0 opacity-50" />
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-[260px] p-2 space-y-2" align="start">
                <Input
                  placeholder={scope === "site" ? "Search location..." : "Search department..."}
                  value={deptSearch}
                  onChange={(e) => setDeptSearch(e.target.value)}
                  className="h-8 text-xs"
                />
                <div className="max-h-56 overflow-y-auto space-y-0.5">
                  {filteredDepts.length === 0 ? (
                    <div className="py-3 text-center text-xs text-muted-foreground">
                      {scope === "site" ? "No locations found" : "No departments found"}
                    </div>
                  ) : (
                    filteredDepts.map((dept) => {
                      const checked = selectedDepartments.includes(dept);
                      return (
                        <button
                          key={dept}
                          type="button"
                          onClick={() =>
                            setSelectedDepartments((prev) =>
                              checked ? prev.filter((d) => d !== dept) : [...prev, dept]
                            )
                          }
                          className={cn(
                            "w-full flex items-center justify-between px-2 py-1.5 text-xs rounded-sm text-left transition-colors",
                            checked ? "bg-primary/10 text-primary font-semibold" : "hover:bg-accent"
                          )}
                        >
                          <div className="flex items-center gap-2 truncate">
                            <input type="checkbox" checked={checked} readOnly className="rounded" />
                            <span className="truncate">{dept}</span>
                          </div>
                          {checked && <Check className="h-3.5 w-3.5 shrink-0 text-primary" />}
                        </button>
                      );
                    })
                  )}
                </div>
              </PopoverContent>
            </Popover>
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-semibold">Sub-Contractors *</Label>
            <Popover open={subPopoverOpen} onOpenChange={setSubPopoverOpen}>
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  role="combobox"
                  className="w-full h-9 justify-between bg-background text-xs font-normal px-3"
                >
                  <span className="truncate">
                    {selectedSubcontractors.length === 0
                      ? "Select Sub-Contractors"
                      : selectedSubcontractors.length === availableSubcontractors.length
                      ? `All Selected (${selectedSubcontractors.length})`
                      : `${selectedSubcontractors.length} Sub-Contractor(s) Selected`}
                  </span>
                  <ChevronDown className="ml-2 h-3.5 w-3.5 shrink-0 opacity-50" />
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-[300px] p-2 space-y-2" align="start">
                <Input
                  placeholder="Search subcontractor..."
                  value={subSearch}
                  onChange={(e) => setSubSearch(e.target.value)}
                  className="h-8 text-xs"
                />
                <div className="flex items-center justify-between border-b border-border pb-1.5">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-6 px-2 text-[11px]"
                    onClick={() => setSelectedSubcontractors(availableSubcontractors)}
                  >
                    Select All
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-6 px-2 text-[11px] text-muted-foreground"
                    onClick={() => setSelectedSubcontractors([])}
                  >
                    Clear
                  </Button>
                </div>
                <div className="max-h-56 overflow-y-auto space-y-0.5">
                  {filteredSubs.length === 0 ? (
                    <div className="py-3 text-center text-xs text-muted-foreground">
                      No subcontractors found
                    </div>
                  ) : (
                    filteredSubs.map((sub) => {
                      const checked = selectedSubcontractors.includes(sub);
                      return (
                        <button
                          key={sub}
                          type="button"
                          onClick={() =>
                            setSelectedSubcontractors((prev) =>
                              checked ? prev.filter((s) => s !== sub) : [...prev, sub]
                            )
                          }
                          className={cn(
                            "w-full flex items-center justify-between px-2 py-1.5 text-xs rounded-sm text-left transition-colors",
                            checked ? "bg-primary/10 text-primary font-semibold" : "hover:bg-accent"
                          )}
                        >
                          <div className="flex items-center gap-2 truncate">
                            <input type="checkbox" checked={checked} readOnly className="rounded" />
                            <span className="truncate">{sub}</span>
                          </div>
                          {checked && <Check className="h-3.5 w-3.5 shrink-0 text-primary" />}
                        </button>
                      );
                    })
                  )}
                </div>
              </PopoverContent>
            </Popover>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs font-semibold">Billing Period Start *</Label>
            <Input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="h-9 text-xs font-mono"
            />
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs font-semibold">Billing Period End *</Label>
            <Input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="h-9 text-xs font-mono"
            />
          </div>

          <div className="space-y-1">
            <Label className="text-xs font-semibold">Bill Date *</Label>
            <Input
              type="date"
              value={billDate}
              onChange={(e) => setBillDate(e.target.value)}
              className="h-9 text-xs font-mono"
            />
          </div>
        </div>
      </Card>

      {/* Billed vs Unbilled Date Tracking (Per Labourer) */}
      <Card className="p-3.5 bg-card border-border shadow-xs space-y-2.5">
        <div className="border-b border-border pb-2 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              2. Billed vs Unbilled Date Tracking (Per Labourer)
            </h3>
            <p className="text-[11px] text-muted-foreground">
              Showing saved Time Entry dates for eligible departments &amp; subcontractors. Already billed dates are locked.
            </p>
          </div>
          <div className="inline-flex rounded-lg border border-border bg-muted p-0.5">
            <button
              type="button"
              onClick={() => setDateTrackingTab("unbilled")}
              className={cn(
                "px-3 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer",
                dateTrackingTab === "unbilled"
                  ? "bg-emerald-600 text-white shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              Unbilled ({unbilledDateRows.length})
            </button>
            <button
              type="button"
              onClick={() => setDateTrackingTab("billed")}
              className={cn(
                "px-3 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer",
                dateTrackingTab === "billed"
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              Billed ({billedDateRows.length})
            </button>
          </div>
        </div>

        {dateTrackingTab === "unbilled" ? (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="relative w-full sm:w-80">
                <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
                <Input
                  value={unbilledSearch}
                  onChange={(e) => setUnbilledSearch(e.target.value)}
                  placeholder="Search by date, emp code, subcontractor, dept, name..."
                  className="h-8 pl-8 text-xs"
                />
              </div>
              <span className="text-[11px] text-muted-foreground">
                Showing {filteredUnbilledRows.length} of {unbilledDateRows.length} unbilled row(s)
              </span>
            </div>

            <div className="border border-border rounded-lg overflow-x-auto max-h-[320px]">
              <table className="w-full text-xs text-left border-collapse">
                <thead className="bg-emerald-100 dark:bg-emerald-950 border-b border-border text-[10px] font-bold uppercase text-emerald-900 dark:text-emerald-200 sticky top-0 z-10">
                  <tr>
                    <th className="px-2.5 py-2 text-center bg-emerald-100 dark:bg-emerald-950 whitespace-nowrap">
                      <label className="inline-flex items-center gap-1 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={allFilteredUnbilledSelected}
                          onChange={(e) => handleToggleFilteredUnbilledDates(e.target.checked)}
                          disabled={filteredUnbilledRows.length === 0}
                          className="rounded"
                          title="Select / deselect all visible unbilled dates"
                        />
                        <span>Include</span>
                      </label>
                    </th>
                    <th className="px-2.5 py-2 bg-emerald-100 dark:bg-emerald-950 whitespace-nowrap"><ColumnFilterHeader label="Date" columnKey="date" data={unbilledRowsWithSearch} accessor={dateRowAccessor} state={unbilledColState} onChange={setUnbilledColState} /></th>
                    <th className="px-2.5 py-2 bg-emerald-100 dark:bg-emerald-950 whitespace-nowrap"><ColumnFilterHeader label="Day" columnKey="dayName" data={unbilledRowsWithSearch} accessor={dateRowAccessor} state={unbilledColState} onChange={setUnbilledColState} /></th>
                    <th className="px-2.5 py-2 bg-emerald-100 dark:bg-emerald-950 whitespace-nowrap"><ColumnFilterHeader label="Emp Code" columnKey="emp_code" data={unbilledRowsWithSearch} accessor={dateRowAccessor} state={unbilledColState} onChange={setUnbilledColState} /></th>
                    <th className="px-2.5 py-2 bg-emerald-100 dark:bg-emerald-950 whitespace-nowrap"><ColumnFilterHeader label="Labour Name" columnKey="emp_name" data={unbilledRowsWithSearch} accessor={dateRowAccessor} state={unbilledColState} onChange={setUnbilledColState} /></th>
                    <th className="px-2.5 py-2 bg-emerald-100 dark:bg-emerald-950 whitespace-nowrap"><ColumnFilterHeader label="Department" columnKey="department" data={unbilledRowsWithSearch} accessor={dateRowAccessor} state={unbilledColState} onChange={setUnbilledColState} /></th>
                    {scope === "site" && (
                      <th className="px-2.5 py-2 bg-emerald-100 dark:bg-emerald-950 whitespace-nowrap"><ColumnFilterHeader label="Working Location" columnKey="working_location" data={unbilledRowsWithSearch} accessor={dateRowAccessor} state={unbilledColState} onChange={setUnbilledColState} /></th>
                    )}
                    <th className="px-2.5 py-2 bg-emerald-100 dark:bg-emerald-950 whitespace-nowrap"><ColumnFilterHeader label="Sub-Contractor" columnKey="contractor" data={unbilledRowsWithSearch} accessor={dateRowAccessor} state={unbilledColState} onChange={setUnbilledColState} /></th>
                    <th className="px-2.5 py-2 bg-emerald-100 dark:bg-emerald-950 whitespace-nowrap"><ColumnFilterHeader label="Designation" columnKey="designation" data={unbilledRowsWithSearch} accessor={dateRowAccessor} state={unbilledColState} onChange={setUnbilledColState} /></th>
                    <th className="px-2.5 py-2 bg-emerald-100 dark:bg-emerald-950 text-right whitespace-nowrap"><ColumnFilterHeader label="Hours Worked" columnKey="hours" data={unbilledRowsWithSearch} accessor={dateRowAccessor} state={unbilledColState} onChange={setUnbilledColState} className="justify-end" /></th>
                    <th className="px-2.5 py-2 bg-emerald-100 dark:bg-emerald-950 text-right whitespace-nowrap"><ColumnFilterHeader label="Rate (₹/Hr)" columnKey="rate" data={unbilledRowsWithSearch} accessor={dateRowAccessor} state={unbilledColState} onChange={setUnbilledColState} className="justify-end" /></th>
                    <th className="px-2.5 py-2 bg-emerald-100 dark:bg-emerald-950 text-right whitespace-nowrap"><ColumnFilterHeader label="Line Total (₹)" columnKey="line_total" data={unbilledRowsWithSearch} accessor={dateRowAccessor} state={unbilledColState} onChange={setUnbilledColState} className="justify-end" /></th>
                    <th className="px-2.5 py-2 bg-emerald-100 dark:bg-emerald-950 text-center whitespace-nowrap"><ColumnFilterHeader label="Billing Status" columnKey="status" data={unbilledRowsWithSearch} accessor={dateRowAccessor} state={unbilledColState} onChange={setUnbilledColState} className="justify-center" /></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filteredUnbilledRows.length === 0 ? (
                    <tr>
                      <td colSpan={12} className="text-center py-5 text-muted-foreground">
                        No unbilled dates match your search or filters.
                      </td>
                    </tr>
                  ) : (
                    filteredUnbilledRows.map(({ line, d }) => (
                      <tr key={`${line.key}-${d.date}`} className="hover:bg-muted/20">
                        <td className="px-2.5 py-1.5 text-center">
                          <input
                            type="checkbox"
                            checked={d.selected}
                            onChange={() => handleToggleDateSelection(line.key, d.date)}
                            className="rounded"
                          />
                        </td>
                        <td className="px-2.5 py-1.5 font-mono">{d.date}</td>
                        <td className="px-2.5 py-1.5 text-muted-foreground">{d.dayName}</td>
                        <td className="px-2.5 py-1.5 font-mono font-semibold">{line.emp_code}</td>
                        <td className="px-2.5 py-1.5 font-medium">{line.emp_name}</td>
                        <td className="px-2.5 py-1.5">{line.department}</td>
                        {scope === "site" && (
                          <td className="px-2.5 py-1.5">
                            <Badge variant="secondary" className="text-[10px]">{line.working_location || "KPR"}</Badge>
                          </td>
                        )}
                        <td className="px-2.5 py-1.5">{line.contractor}</td>
                        <td className="px-2.5 py-1.5 text-muted-foreground">{line.designation}</td>
                        <td className="px-2.5 py-1.5 text-right font-mono">{d.hours.toFixed(2)}</td>
                        <td className="px-2.5 py-1.5 text-right font-mono">{line.rate.toFixed(2)}</td>
                        <td className="px-2.5 py-1.5 text-right font-mono font-semibold">
                          ₹{Math.round(d.hours * line.rate).toLocaleString("en-IN")}
                        </td>
                        <td className="px-2.5 py-1.5 text-center">
                          <Badge variant="outline" className="bg-emerald-500/10 text-emerald-700 border-emerald-500/30 text-[10px]">
                            Unbilled
                          </Badge>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="relative w-full sm:w-80">
                <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
                <Input
                  value={billedSearch}
                  onChange={(e) => setBilledSearch(e.target.value)}
                  placeholder="Search by date, emp code, subcontractor, dept, name..."
                  className="h-8 pl-8 text-xs"
                />
              </div>
              <span className="text-[11px] text-muted-foreground">
                Showing {filteredBilledRows.length} of {billedDateRows.length} billed row(s)
              </span>
            </div>

            <div className="border border-border rounded-lg overflow-x-auto max-h-[320px]">
              <table className="w-full text-xs text-left border-collapse">
                <thead className="bg-muted border-b border-border text-[10px] font-bold uppercase text-foreground sticky top-0 z-10">
                  <tr>
                    <th className="px-2.5 py-2 text-center bg-muted whitespace-nowrap">Locked</th>
                    <th className="px-2.5 py-2 bg-muted whitespace-nowrap"><ColumnFilterHeader label="Date" columnKey="date" data={billedRowsWithSearch} accessor={dateRowAccessor} state={billedColState} onChange={setBilledColState} /></th>
                    <th className="px-2.5 py-2 bg-muted whitespace-nowrap"><ColumnFilterHeader label="Emp Code" columnKey="emp_code" data={billedRowsWithSearch} accessor={dateRowAccessor} state={billedColState} onChange={setBilledColState} /></th>
                    <th className="px-2.5 py-2 bg-muted whitespace-nowrap"><ColumnFilterHeader label="Labour Name" columnKey="emp_name" data={billedRowsWithSearch} accessor={dateRowAccessor} state={billedColState} onChange={setBilledColState} /></th>
                    <th className="px-2.5 py-2 bg-muted whitespace-nowrap"><ColumnFilterHeader label="Department" columnKey="department" data={billedRowsWithSearch} accessor={dateRowAccessor} state={billedColState} onChange={setBilledColState} /></th>
                    {scope === "site" && (
                      <th className="px-2.5 py-2 bg-muted whitespace-nowrap"><ColumnFilterHeader label="Working Location" columnKey="working_location" data={billedRowsWithSearch} accessor={dateRowAccessor} state={billedColState} onChange={setBilledColState} /></th>
                    )}
                    <th className="px-2.5 py-2 bg-muted whitespace-nowrap"><ColumnFilterHeader label="Sub-Contractor" columnKey="contractor" data={billedRowsWithSearch} accessor={dateRowAccessor} state={billedColState} onChange={setBilledColState} /></th>
                    <th className="px-2.5 py-2 bg-muted text-right whitespace-nowrap"><ColumnFilterHeader label="Hours" columnKey="hours" data={billedRowsWithSearch} accessor={dateRowAccessor} state={billedColState} onChange={setBilledColState} className="justify-end" /></th>
                    <th className="px-2.5 py-2 bg-muted whitespace-nowrap"><ColumnFilterHeader label="Billed In Bill No" columnKey="bill_no" data={billedRowsWithSearch} accessor={dateRowAccessor} state={billedColState} onChange={setBilledColState} /></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filteredBilledRows.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="text-center py-5 text-muted-foreground">
                        No previously billed dates match your search or filters.
                      </td>
                    </tr>
                  ) : (
                    filteredBilledRows.map(({ line, d }) => (
                      <tr key={`billed-${line.key}-${d.date}`} className="bg-muted/10 text-muted-foreground">
                        <td className="px-2.5 py-1.5 text-center">
                          <Lock className="w-3.5 h-3.5 inline text-muted-foreground" />
                        </td>
                        <td className="px-2.5 py-1.5 font-mono">{d.date}</td>
                        <td className="px-2.5 py-1.5 font-mono">{line.emp_code}</td>
                        <td className="px-2.5 py-1.5">{line.emp_name}</td>
                        <td className="px-2.5 py-1.5">{line.department}</td>
                        {scope === "site" && (
                          <td className="px-2.5 py-1.5">
                            <Badge variant="secondary" className="text-[10px]">{line.working_location || "KPR"}</Badge>
                          </td>
                        )}
                        <td className="px-2.5 py-1.5">{line.contractor}</td>
                        <td className="px-2.5 py-1.5 text-right font-mono">{d.hours.toFixed(2)}</td>
                        <td className="px-2.5 py-1.5 font-mono font-semibold text-primary">
                          {d.billedInfo?.billNo || "Billed"}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Card>

      {/* 3. Labours & Period Working Hours */}
      <Card className="p-3.5 bg-card border-border shadow-xs space-y-2.5">
        <div className="border-b border-border pb-2 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-primary" /> 3. Labours &amp; Period Working Hours
            </h3>
            <p className="text-[11px] text-muted-foreground">
              Hours and Gross Wages are computed from selected unbilled dates. Individual deductions &amp; Net Payable update live.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-64 sm:w-72">
              <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
              <Input
                value={labourSearch}
                onChange={(e) => setLabourSearch(e.target.value)}
                placeholder="Search by date, emp code, subcontractor, dept, name..."
                className="h-8 pl-8 text-xs"
              />
            </div>
            <Badge variant="outline" className="text-xs">
              {includedLines.length} of {labourLines.length} Labours Included
            </Badge>
          </div>
        </div>

        <div className="border border-border rounded-lg overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead className="bg-muted border-b border-border text-[10px] font-bold uppercase text-foreground">
              <tr>
                <th className="px-2.5 py-2 text-center bg-muted whitespace-nowrap">Inc</th>
                <th className="px-2.5 py-2 bg-muted whitespace-nowrap"><ColumnFilterHeader label="Emp Code" columnKey="emp_code" data={labourLinesWithSearch} accessor={labourLineAccessor} state={labourColState} onChange={setLabourColState} /></th>
                <th className="px-2.5 py-2 bg-muted whitespace-nowrap"><ColumnFilterHeader label="Labour Name" columnKey="emp_name" data={labourLinesWithSearch} accessor={labourLineAccessor} state={labourColState} onChange={setLabourColState} /></th>
                <th className="px-2.5 py-2 bg-muted whitespace-nowrap"><ColumnFilterHeader label="Department" columnKey="department" data={labourLinesWithSearch} accessor={labourLineAccessor} state={labourColState} onChange={setLabourColState} /></th>
                {scope === "site" && (
                  <th className="px-2.5 py-2 bg-muted whitespace-nowrap"><ColumnFilterHeader label="Working Location" columnKey="working_location" data={labourLinesWithSearch} accessor={labourLineAccessor} state={labourColState} onChange={setLabourColState} /></th>
                )}
                <th className="px-2.5 py-2 bg-muted whitespace-nowrap"><ColumnFilterHeader label="Sub-Contractor" columnKey="contractor" data={labourLinesWithSearch} accessor={labourLineAccessor} state={labourColState} onChange={setLabourColState} /></th>
                <th className="px-2.5 py-2 bg-muted whitespace-nowrap"><ColumnFilterHeader label="Designation" columnKey="designation" data={labourLinesWithSearch} accessor={labourLineAccessor} state={labourColState} onChange={setLabourColState} /></th>
                <th className="px-2.5 py-2 bg-blue-100 dark:bg-blue-950 text-blue-800 dark:text-blue-200 whitespace-nowrap"><ColumnFilterHeader label="Labor Type" columnKey="labor_type" data={labourLinesWithSearch} accessor={labourLineAccessor} state={labourColState} onChange={setLabourColState} /></th>
                <th className="px-2.5 py-2 bg-muted text-right whitespace-nowrap"><ColumnFilterHeader label="Per Day (₹)" columnKey="per_day_salary" data={labourLinesWithSearch} accessor={labourLineAccessor} state={labourColState} onChange={setLabourColState} className="justify-end" /></th>
                <th className="px-2.5 py-2 bg-purple-100 dark:bg-purple-950 text-purple-800 dark:text-purple-200 text-right whitespace-nowrap"><ColumnFilterHeader label="Unbilled Hours" columnKey="total_hours" data={labourLinesWithSearch} accessor={labourLineAccessor} state={labourColState} onChange={setLabourColState} className="justify-end" /></th>
                <th className="px-2.5 py-2 bg-muted text-right whitespace-nowrap"><ColumnFilterHeader label="Rate (₹/Hr)" columnKey="rate" data={labourLinesWithSearch} accessor={labourLineAccessor} state={labourColState} onChange={setLabourColState} className="justify-end" /></th>
                <th className="px-2.5 py-2 bg-muted text-right whitespace-nowrap"><ColumnFilterHeader label="Gross Wages (₹)" columnKey="amount" data={labourLinesWithSearch} accessor={labourLineAccessor} state={labourColState} onChange={setLabourColState} className="justify-end" /></th>
                <th className="px-2.5 py-2 bg-rose-100 dark:bg-rose-950 text-rose-800 dark:text-rose-200 text-right whitespace-nowrap"><ColumnFilterHeader label="Other Ded (₹)" columnKey="other_ded" data={labourLinesWithSearch} accessor={labourLineAccessor} state={labourColState} onChange={setLabourColState} className="justify-end" /></th>
                <th className="px-2.5 py-2 bg-muted text-rose-700 dark:text-rose-300 text-right whitespace-nowrap"><ColumnFilterHeader label="TDS 1% (₹)" columnKey="tds" data={labourLinesWithSearch} accessor={labourLineAccessor} state={labourColState} onChange={setLabourColState} className="justify-end" /></th>
                <th className="px-2.5 py-2 bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-200 text-right whitespace-nowrap"><ColumnFilterHeader label="Net Payable (₹)" columnKey="net_pay" data={labourLinesWithSearch} accessor={labourLineAccessor} state={labourColState} onChange={setLabourColState} className="justify-end" /></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filteredLabourLines.length === 0 ? (
                <tr>
                  <td colSpan={14} className="text-center py-6 text-muted-foreground">
                    No labours match the selected Departments, Sub-Contractors, search, or column filters.
                  </td>
                </tr>
              ) : (
                filteredLabourLines.map((l) => {
                  const otherDed = deductionsByEmpCode.get(l.emp_code) || 0;
                  const tdsAmt = l.included ? Math.round(l.amount * 0.01) : 0;
                  const netPay = l.included ? Math.max(0, l.amount - tdsAmt - otherDed) : 0;
                  return (
                    <tr key={l.key} className={cn("hover:bg-muted/20", !l.included && "opacity-50")}>
                      <td className="px-2.5 py-2 text-center">
                        <input
                          type="checkbox"
                          checked={l.included}
                          disabled={l.total_hours <= 0}
                          onChange={() => handleToggleLabourIncluded(l.key)}
                          className="rounded"
                        />
                      </td>
                      <td className="px-2.5 py-2 font-mono font-semibold">{l.emp_code}</td>
                      <td className="px-2.5 py-2 font-medium">{l.emp_name}</td>
                      <td className="px-2.5 py-2">{l.department}</td>
                      {scope === "site" && (
                        <td className="px-2.5 py-2">
                          <Badge variant="secondary" className="text-[10px]">{l.working_location || "KPR"}</Badge>
                        </td>
                      )}
                      <td className="px-2.5 py-2">{l.contractor}</td>
                      <td className="px-2.5 py-2 text-muted-foreground">{l.designation}</td>
                      <td className="px-2.5 py-2 bg-blue-500/5 font-medium text-blue-700 dark:text-blue-300">{l.labor_type}</td>
                      <td className="px-2.5 py-2 text-right font-mono">{l.per_day_salary.toLocaleString("en-IN")}</td>
                      <td className="px-2.5 py-2 text-right font-mono font-bold bg-purple-500/5 text-purple-700 dark:text-purple-300">
                        {l.total_hours.toFixed(2)}
                      </td>
                      <td className="px-2.5 py-2 text-right font-mono">{l.rate.toFixed(2)}</td>
                      <td className="px-2.5 py-2 text-right font-mono font-semibold">
                        ₹{l.amount.toLocaleString("en-IN")}
                      </td>
                      <td className="px-2.5 py-2 text-right font-mono bg-rose-500/5 text-rose-700 dark:text-rose-300">
                        ₹{otherDed.toLocaleString("en-IN")}
                      </td>
                      <td className="px-2.5 py-2 text-right font-mono text-rose-700 dark:text-rose-300">
                        ₹{tdsAmt.toLocaleString("en-IN")}
                      </td>
                      <td className="px-2.5 py-2 text-right font-mono font-bold bg-emerald-500/5 text-emerald-700 dark:text-emerald-300">
                        ₹{netPay.toLocaleString("en-IN")}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* 4. Other Deductions & Labour Allocations */}
      <Card className="p-3.5 bg-card border-border shadow-xs space-y-2.5">
        <div className="border-b border-border pb-2 flex items-center justify-between">
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              4. Other Deductions &amp; Labour Allocations
            </h3>
            <p className="text-[11px] text-muted-foreground">
              Optional deductions (Mess, Room Rent, Advance, Penalty) split across included labours via Usage or Direct allocation.
            </p>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={handleAddOtherDeduction} className="h-8 text-xs gap-1">
            <Plus className="w-3.5 h-3.5" /> Add Deduction
          </Button>
        </div>

        {otherDeductions.length === 0 ? (
          <div className="text-center py-2.5 text-xs text-muted-foreground flex items-center justify-center gap-1.5">
            <Info className="w-3.5 h-3.5" /> No other deductions added. Click &ldquo;Add Deduction&rdquo; to allocate deductions to labours.
          </div>
        ) : (
          <div className="space-y-3">
            {otherDeductions.map((ded, idx) => (
              <div key={ded.id} className="p-3 rounded-lg border border-border bg-muted/20 space-y-3">
                <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
                  <div className="md:col-span-2 space-y-1">
                    <Label className="text-[11px] font-semibold">Deduction #{idx + 1} Reason *</Label>
                    <Input
                      placeholder="e.g. Mess Charges / Advance Recovery"
                      value={ded.reason}
                      onChange={(e) => handleUpdateDeductionReason(ded.id, e.target.value)}
                      className="h-8 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px] font-semibold">Total Amount (₹) *</Label>
                    <Input
                      type="number"
                      value={ded.total_amount || ""}
                      onChange={(e) => handleUpdateDeductionAmount(ded.id, Number(e.target.value) || 0)}
                      className="h-8 text-xs font-mono"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      value={ded.split_type}
                      onChange={(e) => handleUpdateDeductionSplitType(ded.id, e.target.value as "usage" | "direct")}
                      className="h-8 px-2 rounded border border-input bg-background text-xs flex-1"
                    >
                      <option value="usage">Split by Usage</option>
                      <option value="direct">Direct Amount</option>
                    </select>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => setOtherDeductions((prev) => prev.filter((d) => d.id !== ded.id))}
                      className="h-8 w-8 text-destructive hover:bg-destructive/10"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {ded.allocations.map((alloc) => (
                    <div key={alloc.emp_code} className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded border border-border bg-background text-xs">
                      <span className="truncate font-medium" title={alloc.emp_name}>{alloc.emp_name}</span>
                      {ded.split_type === "usage" ? (
                        <div className="flex items-center gap-1.5 shrink-0">
                          <Input
                            type="number"
                            value={alloc.usage_units ?? 0}
                            onChange={(e) => handleUpdateAllocationUnits(ded.id, alloc.emp_code, Number(e.target.value) || 0)}
                            className="w-14 h-6 text-xs text-center font-mono px-1"
                          />
                          <span className="font-mono font-semibold text-rose-600 w-16 text-right">
                            ₹{(alloc.amount || 0).toLocaleString("en-IN")}
                          </span>
                        </div>
                      ) : (
                        <Input
                          type="number"
                          value={alloc.amount || ""}
                          onChange={(e) => handleUpdateDirectAmount(ded.id, alloc.emp_code, Number(e.target.value) || 0)}
                          className="w-20 h-6 text-xs text-right font-mono px-1.5"
                        />
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* 5. Bill Summary & Net Payable Calculation */}
      <Card className="p-3.5 bg-card border-border shadow-xs space-y-2.5">
        <div className="border-b border-border pb-2 flex items-center justify-between">
          <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
            <DollarSign className="w-3.5 h-3.5 text-primary" /> 5. Bill Summary &amp; Net Payable Calculation
          </h3>
          <span className="text-xs font-mono font-bold text-primary">
            {billSummaries.length} Bill(s) to Generate
          </span>
        </div>

        <div className="border border-border rounded-lg overflow-x-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead className="bg-muted/50 border-b border-border text-[10px] font-bold uppercase text-muted-foreground">
              <tr>
                <th className="px-3 py-2.5">Department</th>
                {scope === "site" && <th className="px-3 py-2.5">Working Location</th>}
                <th className="px-3 py-2.5">Sub-Contractor</th>
                <th className="px-3 py-2.5">Work Order</th>
                <th className="px-3 py-2.5 text-center">Labours</th>
                <th className="px-3 py-2.5 text-right">Total Hours</th>
                <th className="px-3 py-2.5 text-right">Gross Wages (₹)</th>
                <th className="px-3 py-2.5 text-right text-rose-700 dark:text-rose-300">Other Ded (₹)</th>
                <th className="px-3 py-2.5 text-right text-rose-700 dark:text-rose-300">TDS 1% (₹)</th>
                <th className="px-3 py-2.5 text-right text-emerald-700 dark:text-emerald-300">Net Payable (₹)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {billSummaries.length === 0 ? (
                <tr>
                  <td colSpan={9} className="text-center py-6 text-muted-foreground">
                    No billable summary available.
                  </td>
                </tr>
              ) : (
                billSummaries.map((g) => {
                  const woId = workOrderBySub[g.subcontractor];
                  const wo = (workOrdersForSub[g.subcontractor] || []).find((w: any) => w.id === woId);
                  return (
                    <tr key={`${g.working_location || ""}::${g.department}::${g.subcontractor}`} className="hover:bg-muted/20">
                      <td className="px-3 py-2 font-semibold">{g.department}</td>
                      {scope === "site" && (
                        <td className="px-3 py-2">
                          <Badge variant="secondary" className="text-[10px]">{g.working_location || "KPR"}</Badge>
                        </td>
                      )}
                      <td className="px-3 py-2">{g.subcontractor}</td>
                      <td className="px-3 py-2 font-mono text-muted-foreground">{wo?.wo_number || "—"}</td>
                      <td className="px-3 py-2 text-center font-mono">{g.lines.length}</td>
                      <td className="px-3 py-2 text-right font-mono">{g.totalHours.toFixed(2)}</td>
                      <td className="px-3 py-2 text-right font-mono font-semibold">₹{g.grossWages.toLocaleString("en-IN")}</td>
                      <td className="px-3 py-2 text-right font-mono text-rose-600">₹{g.otherDed.toLocaleString("en-IN")}</td>
                      <td className="px-3 py-2 text-right font-mono text-rose-600">₹{g.tdsAmount.toLocaleString("en-IN")}</td>
                      <td className="px-3 py-2 text-right font-mono font-bold text-emerald-700 dark:text-emerald-400">
                        ₹{g.netPayable.toLocaleString("en-IN")}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            {billSummaries.length > 0 && (
              <tfoot className="bg-primary/5 border-t-2 border-primary/20 font-bold">
                <tr>
                  <td colSpan={3} className="px-3 py-2.5 text-right uppercase text-[11px]">
                    Grand Total ({billSummaries.length} Bills)
                  </td>
                  <td className="px-3 py-2.5 text-center font-mono">{grandTotals.labours}</td>
                  <td className="px-3 py-2.5 text-right font-mono">{grandTotals.hours.toFixed(2)}</td>
                  <td className="px-3 py-2.5 text-right font-mono">₹{grandTotals.gross.toLocaleString("en-IN")}</td>
                  <td className="px-3 py-2.5 text-right font-mono text-rose-600">₹{grandTotals.otherDed.toLocaleString("en-IN")}</td>
                  <td className="px-3 py-2.5 text-right font-mono text-rose-600">₹{grandTotals.tds.toLocaleString("en-IN")}</td>
                  <td className="px-3 py-2.5 text-right font-mono text-emerald-700 dark:text-emerald-400 text-sm">
                    ₹{grandTotals.net.toLocaleString("en-IN")}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </Card>
    </div>
  );
}
