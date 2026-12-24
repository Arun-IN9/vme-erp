import React, { useState, useMemo, useEffect } from "react";
import { format, subDays, isValid } from "date-fns";
import { toast } from "sonner";
import {
  FileText, Plus, Search, RefreshCw, Trash2, Edit3,
  DollarSign, CheckCircle2, Clock, Lock, AlertCircle, Eye, Download, Check,
  ArrowLeft, Users, Calendar, Building2, ChevronRight, Calculator, HardHat,
  Split, Utensils, CheckSquare, Square, Info,
  FileSpreadsheet,
} from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import {
  type NmrLabourBill,
  type NmrLabourBillItem,
  type NmrOtherDeduction,
  type NmrLabourDeductionAllocation,
  type LabourerDateBillingInfo,
  getNmrLabourBills,
  saveNmrLabourBill,
  deleteNmrLabourBill,
  clearAllNmrLabourBills,
  generateNextNmrBillNumber,
  numberToWordsINR,
  getLabourerDateBillingStatus,
  calculateUsageDeductionSplits,
  normalizeEmpCode,
} from "@/lib/nmr-billing";
import {
  type BlueCollarOtBill,
  type BlueCollarOtBillItem,
  fetchBlueCollarOtBills,
  saveBlueCollarOtBill,
  updateBlueCollarOtBillStatus,
  deleteBlueCollarOtBill,
  generateNextOtBillNumber,
  exportOtRequestFormPdf,
} from "@/lib/blue-collar-ot-billing";
import { fetchBlueCollarOtRecords } from "@/lib/blue-collar-ot";
import { PRESEEDED_NMR_DEPARTMENTS, type NmrUserSession, matchesDepartment } from "@/lib/nmr-auth";
import { useDatabaseEmployees, type DatabaseEmployee, getCanonicalEmpCode, getDatabaseEmployee } from "@/lib/db-employees";
import { fetchVendorTransactions, fetchVendorEmployees } from "@/lib/attendance-api";
import { isDesignatedPunchForEmployee } from "@/lib/attendance-shift-calc";
import { BillingDocumentForm } from "@/components/billing-document-form";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { formatLaborType, calculatePerHourSalary, findMatchingLaborCategory } from "@/lib/labor-categories";

import { BlueCollarOtBillingSection } from "@/components/blue-collar-ot-billing-section";
import { NmrLabourBillExcelModal } from "@/components/nmr-labour-bill-excel-modal";

interface NmrLabourBillingSectionProps {
  session: NmrUserSession;
  isHRorAdmin?: boolean;
  initialBillId?: string;
  readOnly?: boolean;
}

interface WorkNameOption {
  name: string;
  rate: number;
  uom: string;
}

export interface LabourDateRecord {
  date: string; // "YYYY-MM-DD"
  dayName: string; // "Mon", "Tue", etc.
  hours: number;
  duration_str: string;
  isBilled: boolean;
  billedInfo?: LabourerDateBillingInfo;
  selected: boolean; // Selected for inclusion in this bill (only applicable if !isBilled)
}

interface LabourLineSelection {
  id: string;
  emp_code: string;
  emp_name: string;
  designation: string;
  contractor: string;
  department: string;
  total_hours: number; // Sum of hours from selected unbilled dates
  total_duration_str: string;
  per_day_salary: number;
  per_hour_salary: number;
  labor_type: string; // "Designation - Per Day Salary", e.g. "Welder - 1000"
  rate: number;       // Hourly rate (per_hour_salary)
  uom: string;
  amount: number;
  included: boolean;
  dates: LabourDateRecord[]; // All active working dates in selected period
  unbilled_count: number;
  billed_count: number;
}

export function NmrLabourBillingSection({
  session,
  isHRorAdmin = false,
  initialBillId,
  readOnly = false,
}: NmrLabourBillingSectionProps) {
  const [billingCategory, setBillingCategory] = useState<"subcontractor" | "blue-collar">("subcontractor");
  const isSiteSession = session.department.trim().toLowerCase() === "kpr";
  const [viewMode, setViewMode] = useState<"list" | "create">("list");
  const [bills, setBills] = useState<NmrLabourBill[]>([]);
  const [isLoadingBills, setIsLoadingBills] = useState(true);
  const [selectedBill, setSelectedBill] = useState<NmrLabourBill | null>(null);
  const [excelViewBill, setExcelViewBill] = useState<NmrLabourBill | null>(null);

  // Filter and search state
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedDeptFilter, setSelectedDeptFilter] = useState<string>(
    isHRorAdmin ? "All" : session.department
  );
  const [statusFilter, setStatusFilter] = useState("All");

  // Create Screen State
  const [newSubcontractor, setNewSubcontractor] = useState<string>("");
  const [selectedWorkOrderId, setSelectedWorkOrderId] = useState("");
  const [newStartDate, setNewStartDate] = useState(format(subDays(new Date(), 6), "yyyy-MM-dd"));
  const [newEndDate, setNewEndDate] = useState(format(new Date(), "yyyy-MM-dd"));
  const [newBillDate, setNewBillDate] = useState(format(new Date(), "yyyy-MM-dd"));
  const [newRetentionPct, setNewRetentionPct] = useState(0);
  const [newRoundOff, setNewRoundOff] = useState(0.25);
  const [isCreating, setIsCreating] = useState(false);

  // Date Tracking & Other Deductions State
  const [otherDeductions, setOtherDeductions] = useState<NmrOtherDeduction[]>([]);
  const [dateTrackingTab, setDateTrackingTab] = useState<"unbilled" | "billed">("unbilled");
  const [dateTrackingLabourFilter, setDateTrackingLabourFilter] = useState<string>("all");

  // Labour items being edited for the new bill
  const [labourLines, setLabourLines] = useState<LabourLineSelection[]>([]);
  const [isLoadingLabourHours, setIsLoadingLabourHours] = useState(false);

  // Load database employees
  const { data: dbEmployeesMap } = useDatabaseEmployees();

  // Subcontractors mapped to logged-in NMR department
  const mappedSubcontractorsForDept = useMemo(() => {
    const set = new Set<string>();
    if (dbEmployeesMap) {
      dbEmployeesMap.forEach((emp) => {
        if (matchesDepartment(emp.department, session.department, emp.location)) {
          const c = (emp.contractor || "").trim();
          const cLow = c.toLowerCase();
          const isBlueCollar =
            emp.sourceTable === "blue_collar_employees" ||
            cLow.includes("blue collar") ||
            cLow.includes("rathinam") ||
            (String(emp.emp_id || "").trim().startsWith("20") && String(emp.emp_id || "").trim().length >= 4);

          if (
            c &&
            c !== "—" &&
            !cLow.includes("staff") &&
            !cLow.includes("management") &&
            !cLow.includes("vme group") &&
            !isBlueCollar
          ) {
            set.add(c);
          }
        }
      });
    }
    // Preseed default if empty
    if (set.size === 0) {
      set.add("Velu");
      set.add("Ravi Kumar Contractors");
      set.add("MKS Building");
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [dbEmployeesMap, session.department]);

  // Set default subcontractor when list is ready
  useEffect(() => {
    if (mappedSubcontractorsForDept.length > 0 && !newSubcontractor) {
      setNewSubcontractor(mappedSubcontractorsForDept[0]);
    }
  }, [mappedSubcontractorsForDept, newSubcontractor]);

  // Fetch Labour Work Orders
  const { data: dbWorkOrders = [] } = useQuery({
    queryKey: ["work_orders_for_nmr_billing"],
    queryFn: async () => {
      let dbOrders: any[] = [];
      try {
        const { data } = await (supabase as any)
          .from("work_orders")
          .select("*, project:project_master(*), contractor:subcontractor_master(*), lines:work_order_lines(*)")
          .eq("wo_type", "Labour Work Order")
          .order("created_at", { ascending: false });
        if (data && data.length > 0) dbOrders = data;
      } catch (e) {}

      // Fallback sample labour work orders
      if (dbOrders.length === 0) {
        dbOrders = [
          {
            id: "wo_seed_1",
            wo_number: "WO/2026/042",
            wo_type: "Labour Work Order",
            contractor_id: "velu_id",
            subcontractor_name: "Velu",
            contractor: { company_name: "Velu" },
            project_name: "Precast Factory Expansion",
            lines: [
              { item: "Welding Work", work_type_name: "Welding Work", rate: 125, uom: "Hrs", desc: "Welding & Fabrication" },
              { item: "Fitting Work", work_type_name: "Fitting Work", rate: 125, uom: "Hrs", desc: "Fitting & Alignment" },
              { item: "Bar Bending Work", work_type_name: "Bar Bending Work", rate: 135, uom: "Hrs", desc: "Steel & Rebar fabrication" },
            ]
          },
          {
            id: "wo_seed_2",
            wo_number: "WO/2026/089",
            wo_type: "Labour Work Order",
            contractor_id: "ravi_id",
            subcontractor_name: "Ravi Kumar Contractors",
            contractor: { company_name: "Ravi Kumar Contractors" },
            project_name: "Site Erection Phase 2",
            lines: [
              { item: "Erection Work", work_type_name: "Erection Work", rate: 150, uom: "Hrs", desc: "Precast Wall & Slab Erection" },
              { item: "General Labour Work", work_type_name: "General Labour Work", rate: 110, uom: "Hrs", desc: "Site handling" },
            ]
          }
        ];
      }

      return dbOrders;
    }
  });

  // Available Labour Work Orders for the selected Sub-Contractor
  const availableWorkOrders = useMemo(() => {
    if (!newSubcontractor) return [];
    const term = newSubcontractor.toLowerCase().trim();
    return dbWorkOrders.filter((wo: any) => {
      const cName = (wo.subcontractor_name || wo.contractor?.company_name || wo.contractor?.name || "").toLowerCase().trim();
      return cName.includes(term) || term.includes(cName);
    });
  }, [newSubcontractor, dbWorkOrders]);

  // Selected Work Order object
  const selectedWorkOrder = useMemo(() => {
    return availableWorkOrders.find((w: any) => w.id === selectedWorkOrderId) || availableWorkOrders[0] || null;
  }, [availableWorkOrders, selectedWorkOrderId]);

  // Available Work Names in the selected Work Order
  const availableWorkNames: WorkNameOption[] = useMemo(() => {
    if (!selectedWorkOrder || !selectedWorkOrder.lines) return [];
    return selectedWorkOrder.lines.map((l: any) => ({
      name: l.work_type_name || l.item || "Labour Work",
      rate: Number(l.rate) || 125,
      uom: l.uom || "Hrs",
    }));
  }, [selectedWorkOrder]);

  // When subcontractor changes or available work orders change, preselect the first WO
  useEffect(() => {
    if (availableWorkOrders.length > 0) {
      setSelectedWorkOrderId(availableWorkOrders[0].id);
    } else {
      setSelectedWorkOrderId("");
    }
  }, [newSubcontractor, availableWorkOrders.length]);

  // Load Bills (with strict NMR department isolation)
  const loadBills = async () => {
    setIsLoadingBills(true);
    try {
      const deptFilter = isHRorAdmin && selectedDeptFilter === "All" ? undefined : (isHRorAdmin ? selectedDeptFilter : session.department);
      const data = await getNmrLabourBills(deptFilter);
      setBills(data);

      if (initialBillId && !selectedBill) {
        const found = data.find((b) => b.id === initialBillId || b.bill_no === initialBillId);
        if (found) setSelectedBill(found);
      }
    } catch (e) {
      toast.error("Failed to load labour bills");
    } finally {
      setIsLoadingBills(false);
    }
  };

  useEffect(() => {
    loadBills();

    // Live Real-Time Listener: Automatically pushes created bills and status changes to other users without refresh
    const handleRealtimeRow = (payload: any) => {
      const raw = (payload.new || payload.old) as any;
      if (raw?.department === "Labour Billing Rate" || (raw?.bill_no && String(raw.bill_no).startsWith("VME/RATE/"))) {
        return;
      }

      const deptFilter = isHRorAdmin && selectedDeptFilter === "All" ? undefined : (isHRorAdmin ? selectedDeptFilter : session.department);

      if (payload.eventType === "INSERT") {
        const row: any = payload.new;
        const parsed: NmrLabourBill = {
          ...row,
          items: typeof row.items === "string" ? JSON.parse(row.items) : (Array.isArray(row.items) ? row.items : []),
          other_deductions: typeof row.other_deductions === "string" ? JSON.parse(row.other_deductions) : (Array.isArray(row.other_deductions) ? row.other_deductions : []),
        };
        if (!deptFilter || matchesDepartment(parsed.department, deptFilter)) {
          setBills((prev) => [parsed, ...prev.filter((b) => b.id !== parsed.id)]);
        }
      } else if (payload.eventType === "UPDATE") {
        const row: any = payload.new;
        const parsed: NmrLabourBill = {
          ...row,
          items: typeof row.items === "string" ? JSON.parse(row.items) : (Array.isArray(row.items) ? row.items : []),
          other_deductions: typeof row.other_deductions === "string" ? JSON.parse(row.other_deductions) : (Array.isArray(row.other_deductions) ? row.other_deductions : []),
        };
        if (!deptFilter || matchesDepartment(parsed.department, deptFilter)) {
          setBills((prev) => prev.map((b) => (b.id === parsed.id ? parsed : b)));
          setSelectedBill((curr) => (curr?.id === parsed.id ? parsed : curr));
        } else {
          setBills((prev) => prev.filter((b) => b.id !== parsed.id));
        }
      } else if (payload.eventType === "DELETE") {
        const row: any = payload.old;
        if (row?.id) {
          setBills((prev) => prev.filter((b) => b.id !== row.id));
          setSelectedBill((curr) => (curr?.id === row.id ? null : curr));
        }
      }
    };

    const channel = supabase
      .channel(`public:labour_bills_overall_section_${session.department || "all"}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "labour_bills_overall" },
        handleRealtimeRow
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "nmr_labour_bills" },
        handleRealtimeRow
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [selectedDeptFilter, session.department]);

  // Auto-fetch labours and calculate period hours whenever subcontractor, date range, or work order changes
  useEffect(() => {
    if (viewMode !== "create" || !newSubcontractor || !newStartDate || !newEndDate) return;

    let isMounted = true;
    setIsLoadingLabourHours(true);

    const fetchLaboursAndHours = async () => {
      try {
        const qStartDT = `${newStartDate} 00:00:00`;
        const qEndDT = `${newEndDate} 23:59:59`;

        // 1. Fetch biometric transactions in date range
        let txList: any[] = [];
        try {
          const resp = await fetchVendorTransactions({ startTime: qStartDT, endTime: qEndDT, pageSize: 5000 });
          txList = resp?.data || [];
        } catch (e) {}

        // 2. Fetch saved attendance from DB (site_nmr_attendance for KPR site, nmr_attendance for factory depts)
        let dbAtt: any[] = [];
        try {
          const isKprSite = session.department.trim().toLowerCase() === "kpr";
          if (isKprSite) {
            const { data } = await (supabase as any)
              .from("site_nmr_attendance")
              .select("*")
              .eq("location", "KPR")
              .gte("attendance_date", newStartDate)
              .lte("attendance_date", newEndDate);
            if (data) {
              dbAtt = data;
            }
          } else {
            const { data } = await (supabase as any)
              .from("nmr_attendance")
              .select("*")
              .gte("attendance_date", newStartDate)
              .lte("attendance_date", newEndDate);
            if (data) {
              dbAtt = data.filter((d: any) => matchesDepartment(d.department, session.department));
            }
          }
        } catch (e) {}

        // 3. Find labours matching selected subcontractor and department
        const targetLabours: DatabaseEmployee[] = [];
        const seenCodes = new Set<string>();

        if (dbEmployeesMap) {
          dbEmployeesMap.forEach((emp) => {
            const clean = String(emp.emp_id || "").trim();
            if (!clean) return;
            const norm = !isNaN(Number(clean)) ? String(parseInt(clean, 10)) : clean.toUpperCase();
            if (seenCodes.has(norm)) return;

            const matchesDept = matchesDepartment(emp.department, session.department, emp.location);
            const matchesSub = (emp.contractor || "").toLowerCase().trim() === newSubcontractor.toLowerCase().trim();

            if (matchesDept && matchesSub) {
              seenCodes.add(norm);
              targetLabours.push(emp);
            }
          });
        }

        // 4. Calculate total hours for each labour from biometrics and saved attendance
        const defaultWorkName = availableWorkNames[0]?.name || "Labour Work";
        const defaultRate = availableWorkNames[0]?.rate || 125;
        const defaultUom = availableWorkNames[0]?.uom || "Hrs";

        // Group biometric punches by employee
        const groupedByEmp = new Map<string, any[]>();
        txList.forEach((tx: any) => {
          const empCode = String(tx.emp_code || "").trim();
          if (!empCode || !tx.punch_time) return;
          const dateObj = new Date(tx.punch_time);
          if (isNaN(dateObj.getTime())) return;
          const dbEmp = getDatabaseEmployee(dbEmployeesMap, empCode);
          if (!isDesignatedPunchForEmployee(tx, dbEmp).isEligible) return;

          const upperCode = empCode.toUpperCase();
          if (!groupedByEmp.has(upperCode)) groupedByEmp.set(upperCode, []);
          groupedByEmp.get(upperCode)!.push({
            time: dateObj,
            state: String(tx.punch_state ?? ""),
          });
        });

        // Compile all calendar dates in the requested billing period
        const calendarDates: string[] = [];
        if (newStartDate && newEndDate && newStartDate <= newEndDate) {
          let curr = new Date(newStartDate);
          const endD = new Date(newEndDate);
          while (curr <= endD) {
            calendarDates.push(format(curr, "yyyy-MM-dd"));
            curr.setDate(curr.getDate() + 1);
          }
        }

        const lines: LabourLineSelection[] = [];

        targetLabours.forEach((labour) => {
          const cleanCode = String(labour.emp_id).trim();
          const normCode = !isNaN(Number(cleanCode)) ? String(parseInt(cleanCode, 10)) : cleanCode.toUpperCase();
          const unpadded = !isNaN(Number(cleanCode)) ? String(parseInt(cleanCode, 10)) : cleanCode;
          const padded5 = !isNaN(Number(cleanCode)) ? String(parseInt(cleanCode, 10)).padStart(5, "0") : cleanCode;

          // Check if saved in dbAtt
          const matchingDbRows = dbAtt.filter(
            (r) =>
              (!isNaN(Number(r.emp_code)) ? String(parseInt(r.emp_code, 10)) : String(r.emp_code).toUpperCase()) === normCode
          );

          // Map hours by date
          const hoursByDateMap = new Map<string, number>();

          if (matchingDbRows.length > 0) {
            matchingDbRows.forEach((r) => {
              if (r.attendance_date) {
                hoursByDateMap.set(
                  r.attendance_date,
                  Number(r.total_hrs || r.work_hours || 0)
                );
              }
            });
          } else {
            // Compute from biometric punches
            const rawPunches = (
              groupedByEmp.get(cleanCode.toUpperCase()) ||
              groupedByEmp.get(normCode) ||
              groupedByEmp.get(unpadded.toUpperCase()) ||
              groupedByEmp.get(padded5.toUpperCase()) ||
              []
            ).slice();
            rawPunches.sort((a: any, b: any) => a.time.getTime() - b.time.getTime());

            // Group punches by date
            const punchesByDate = new Map<string, Date[]>();
            rawPunches.forEach((p: any) => {
              const dStr = format(p.time, "yyyy-MM-dd");
              if (dStr >= newStartDate && dStr <= newEndDate) {
                if (!punchesByDate.has(dStr)) punchesByDate.set(dStr, []);
                punchesByDate.get(dStr)!.push(p.time);
              }
            });

            punchesByDate.forEach((times, dStr) => {
              if (times.length >= 2) {
                const firstIn = times[0];
                const lastOut = times[times.length - 1];
                if (lastOut.getTime() > firstIn.getTime()) {
                  const ms = lastOut.getTime() - firstIn.getTime();
                  const hrs = Math.round((ms / (1000 * 60 * 60)) * 100) / 100;
                  hoursByDateMap.set(dStr, hrs);
                }
              }
            });
          }

          // Build date-wise records for this labourer
          const dateRecords: LabourDateRecord[] = [];
          let unbilledHours = 0;
          let unbilledCount = 0;
          let billedCount = 0;

          calendarDates.forEach((dStr) => {
            const hrsOnDate = hoursByDateMap.get(dStr) || 0;
            if (hrsOnDate > 0) {
              const billingInfo = getLabourerDateBillingStatus(bills, cleanCode, dStr);
              const isBilled = billingInfo.isBilled;
              const dayName = format(new Date(dStr), "EEE");
              const totalM = Math.round(hrsOnDate * 60);
              const durStr = `${String(Math.floor(totalM / 60)).padStart(2, "0")}:${String(totalM % 60).padStart(2, "0")}`;

              if (isBilled) {
                billedCount++;
              } else {
                unbilledCount++;
                unbilledHours += hrsOnDate;
              }

              dateRecords.push({
                date: dStr,
                dayName,
                hours: hrsOnDate,
                duration_str: durStr,
                isBilled,
                billedInfo: isBilled ? billingInfo : undefined,
                selected: !isBilled, // Only unbilled dates are selected by default
              });
            }
          });

          unbilledHours = Math.round(unbilledHours * 100) / 100;
          const rawTotalHours = Array.from(hoursByDateMap.values()).reduce((acc, h) => acc + h, 0);

          // Include labourer if they have active hours in this period (billed or unbilled)
          if (rawTotalHours >= 1.0 || dateRecords.length > 0) {
            const totalMins = Math.round(unbilledHours * 60);
            const pHours = Math.floor(totalMins / 60);
            const pMins = totalMins % 60;
            const durationStr = `${String(pHours).padStart(2, "0")}:${String(pMins).padStart(2, "0")}`;

            // Auto-fetch designation, per-day salary, and per-hour salary from database
            const dbLabour = dbEmployeesMap ? getDatabaseEmployee(dbEmployeesMap, cleanCode) : null;
            const designation = dbLabour?.designation && dbLabour.designation !== "—" 
              ? dbLabour.designation 
              : (labour.designation && labour.designation !== "—" ? labour.designation : "Worker");
            
            let perDaySalary = dbLabour?.per_day_salary ?? (labour as any).per_day_salary ?? 0;
            let perHourSalary = dbLabour?.per_hour_salary ?? (labour as any).per_hour_salary ?? 0;

            // If salary is not set in DB, fallback to matching labor category
            if (!perDaySalary || !perHourSalary) {
              const matchedCat = findMatchingLaborCategory(designation, perDaySalary);
              if (matchedCat) {
                if (!perDaySalary) perDaySalary = matchedCat.perDaySalary;
                if (!perHourSalary) perHourSalary = matchedCat.perHourSalary;
              } else {
                if (!perDaySalary && perHourSalary) perDaySalary = perHourSalary * 8;
                if (perDaySalary && !perHourSalary) perHourSalary = Math.round(perDaySalary / 8);
              }
            }

            const effectiveRate = perHourSalary > 0 ? perHourSalary : defaultRate;
            const laborType = formatLaborType(designation, perDaySalary);

            lines.push({
              id: `labour_${cleanCode}`,
              emp_code: cleanCode,
              emp_name: labour.name || `Labour ${cleanCode}`,
              designation,
              contractor: labour.contractor || newSubcontractor,
              department: labour.department || session.department,
              total_hours: unbilledHours,
              total_duration_str: durationStr,
              per_day_salary: perDaySalary,
              per_hour_salary: effectiveRate,
              labor_type: laborType,
              rate: effectiveRate,
              uom: defaultUom,
              amount: Math.round(unbilledHours * effectiveRate * 100) / 100,
              included: unbilledHours > 0,
              dates: dateRecords,
              unbilled_count: unbilledCount,
              billed_count: billedCount,
            });
          }
        });

        if (isMounted) {
          setLabourLines(lines);
        }
      } catch (err) {
        console.error("Error fetching labours:", err);
      } finally {
        if (isMounted) setIsLoadingLabourHours(false);
      }
    };

    fetchLaboursAndHours();

    return () => {
      isMounted = false;
    };
  }, [viewMode, newSubcontractor, newStartDate, newEndDate, session.department, availableWorkNames, dbEmployeesMap, bills]);

  // Synchronize Other Deductions allocations with included labour lines
  useEffect(() => {
    const activeLabours = labourLines.filter((l) => l.included && l.total_hours > 0);
    if (activeLabours.length === 0) return;

    setOtherDeductions((prevDeds) => {
      return prevDeds.map((ded) => {
        const updatedAllocations = activeLabours.map((l) => {
          const existing = ded.allocations.find((a) => a.emp_code === l.emp_code);
          if (existing) {
            return { ...existing, emp_name: l.emp_name };
          }
          return {
            emp_code: l.emp_code,
            emp_name: l.emp_name,
            usage_units: 1,
            amount: 0,
          };
        });

        if (ded.split_type === "usage") {
          return {
            ...ded,
            allocations: calculateUsageDeductionSplits(ded.total_amount, updatedAllocations),
          };
        }

        return {
          ...ded,
          allocations: updatedAllocations,
        };
      });
    });
  }, [labourLines.map((l) => `${l.emp_code}_${l.included}_${l.total_hours}`).join(",")]);

  // ── Date Selection Handlers ────────────────────────────────────────────────
  const handleToggleLabourDate = (empCode: string, dateStr: string) => {
    setLabourLines((prev) =>
      prev.map((line) => {
        if (normalizeEmpCode(line.emp_code) !== normalizeEmpCode(empCode)) return line;

        const updatedDates = line.dates.map((d) => {
          if (d.date !== dateStr) return d;
          if (d.isBilled) return d; // Locked, cannot toggle
          return { ...d, selected: !d.selected };
        });

        const selectedUnbilledDates = updatedDates.filter((d) => !d.isBilled && d.selected);
        const newTotalHours = Math.round(selectedUnbilledDates.reduce((acc, d) => acc + d.hours, 0) * 100) / 100;
        const totalMins = Math.round(newTotalHours * 60);
        const pHours = Math.floor(totalMins / 60);
        const pMins = totalMins % 60;
        const durationStr = `${String(pHours).padStart(2, "0")}:${String(pMins).padStart(2, "0")}`;

        return {
          ...line,
          dates: updatedDates,
          total_hours: newTotalHours,
          total_duration_str: durationStr,
          amount: Math.round(newTotalHours * line.rate * 100) / 100,
          included: newTotalHours > 0,
        };
      })
    );
  };

  const handleSelectAllUnbilledDates = (empCode?: string) => {
    setLabourLines((prev) =>
      prev.map((line) => {
        if (empCode && normalizeEmpCode(line.emp_code) !== normalizeEmpCode(empCode)) return line;

        const updatedDates = line.dates.map((d) => {
          if (d.isBilled) return d;
          return { ...d, selected: true };
        });

        const selectedUnbilledDates = updatedDates.filter((d) => !d.isBilled && d.selected);
        const newTotalHours = Math.round(selectedUnbilledDates.reduce((acc, d) => acc + d.hours, 0) * 100) / 100;
        const totalMins = Math.round(newTotalHours * 60);
        const pHours = Math.floor(totalMins / 60);
        const pMins = totalMins % 60;
        const durationStr = `${String(pHours).padStart(2, "0")}:${String(pMins).padStart(2, "0")}`;

        return {
          ...line,
          dates: updatedDates,
          total_hours: newTotalHours,
          total_duration_str: durationStr,
          amount: Math.round(newTotalHours * line.rate * 100) / 100,
          included: newTotalHours > 0,
        };
      })
    );
  };

  const handleDeselectAllUnbilledDates = (empCode?: string) => {
    setLabourLines((prev) =>
      prev.map((line) => {
        if (empCode && normalizeEmpCode(line.emp_code) !== normalizeEmpCode(empCode)) return line;

        const updatedDates = line.dates.map((d) => {
          if (d.isBilled) return d;
          return { ...d, selected: false };
        });

        return {
          ...line,
          dates: updatedDates,
          total_hours: 0,
          total_duration_str: "00:00",
          amount: 0,
          included: false,
        };
      })
    );
  };

  // ── Other Deductions Handlers ─────────────────────────────────────────────
  const handleAddOtherDeduction = () => {
    const activeLabours = labourLines.filter((l) => l.included && l.total_hours > 0);
    const targetLabours = activeLabours.length > 0 ? activeLabours : labourLines;

    const newDed: NmrOtherDeduction = {
      id: `ded_${Date.now()}`,
      reason: "",
      total_amount: 0,
      split_type: "usage",
      allocations: targetLabours.map((l) => ({
        emp_code: l.emp_code,
        emp_name: l.emp_name,
        usage_units: 1,
        amount: 0,
      })),
    };

    setOtherDeductions((prev) => [...prev, newDed]);
  };

  const handleRemoveOtherDeduction = (id: string) => {
    setOtherDeductions((prev) => prev.filter((d) => d.id !== id));
  };

  const handleUpdateDeductionReason = (id: string, reason: string) => {
    setOtherDeductions((prev) =>
      prev.map((d) => (d.id === id ? { ...d, reason } : d))
    );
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

  const handleUpdateLabourUsageUnits = (id: string, empCode: string, units: number) => {
    setOtherDeductions((prev) =>
      prev.map((d) => {
        if (d.id !== id) return d;
        const updatedAllocations = d.allocations.map((a) =>
          a.emp_code === empCode ? { ...a, usage_units: Math.max(0, units) } : a
        );
        return {
          ...d,
          allocations: calculateUsageDeductionSplits(d.total_amount, updatedAllocations),
        };
      })
    );
  };

  const handleUpdateLabourDirectAmount = (id: string, empCode: string, amount: number) => {
    setOtherDeductions((prev) =>
      prev.map((d) => {
        if (d.id !== id) return d;
        const updatedAllocations = d.allocations.map((a) =>
          a.emp_code === empCode ? { ...a, amount: Math.max(0, amount) } : a
        );
        return {
          ...d,
          allocations: updatedAllocations,
        };
      })
    );
  };

  const handleDistributeRemainingDirect = (id: string) => {
    setOtherDeductions((prev) =>
      prev.map((d) => {
        if (d.id !== id) return d;
        const currentSum = d.allocations.reduce((acc, a) => acc + (a.amount || 0), 0);
        const remaining = d.total_amount - currentSum;
        if (remaining <= 0 || d.allocations.length === 0) return d;

        const share = Math.floor(remaining / d.allocations.length);
        const remainder = remaining - share * d.allocations.length;

        const updatedAllocations = d.allocations.map((a, idx) => ({
          ...a,
          amount: a.amount + share + (idx < remainder ? 1 : 0),
        }));

        return { ...d, allocations: updatedAllocations };
      })
    );
  };

  // Map of per-labour total deductions and breakdowns
  const labourDeductionsMap = useMemo(() => {
    const map = new Map<string, { totalDeductions: number; breakdown: { reason: string; amount: number }[] }>();

    labourLines.forEach((l) => {
      let total = 0;
      const breakdown: { reason: string; amount: number }[] = [];
      otherDeductions.forEach((d) => {
        const alloc = d.allocations.find((a) => a.emp_code === l.emp_code);
        if (alloc && alloc.amount > 0) {
          total += alloc.amount;
          breakdown.push({ reason: d.reason || "Other Deduction", amount: alloc.amount });
        }
      });
      map.set(l.emp_code, { totalDeductions: total, breakdown });
    });

    return map;
  }, [labourLines, otherDeductions]);

  // Handle Per Day Salary Change for an individual labour
  const handleLabourSalaryChange = (index: number, perDay: number) => {
    const updated = [...labourLines];
    const hrs = updated[index].total_hours;
    const perHour = Math.round(perDay / 8);
    const laborType = formatLaborType(updated[index].designation, perDay);
    updated[index] = {
      ...updated[index],
      per_day_salary: perDay,
      per_hour_salary: perHour,
      labor_type: laborType,
      rate: perHour,
      amount: Math.round(hrs * perHour * 100) / 100,
    };
    setLabourLines(updated);
  };

  // Handle Rate / Per Hour Salary Change for an individual labour
  const handleLabourRateChange = (index: number, rate: number) => {
    const updated = [...labourLines];
    const hrs = updated[index].total_hours;
    updated[index] = {
      ...updated[index],
      rate,
      per_hour_salary: rate,
      amount: Math.round(hrs * rate * 100) / 100,
    };
    setLabourLines(updated);
  };

  // Handle Hours Change for an individual labour
  const handleLabourHoursChange = (index: number, hrs: number) => {
    const updated = [...labourLines];
    const rate = updated[index].rate;
    const totalMins = Math.round(hrs * 60);
    const pHours = Math.floor(totalMins / 60);
    const pMins = totalMins % 60;
    const durationStr = `${String(pHours).padStart(2, "0")}:${String(pMins).padStart(2, "0")}`;

    updated[index] = {
      ...updated[index],
      total_hours: hrs,
      total_duration_str: durationStr,
      amount: Math.round(hrs * rate * 100) / 100,
    };
    setLabourLines(updated);
  };

  // Toggle Labour Inclusion
  const handleToggleLabour = (index: number) => {
    const updated = [...labourLines];
    const newInc = !updated[index].included;
    updated[index] = { ...updated[index], included: newInc };
    setLabourLines(updated);
  };

  // Live Bill Calculation
  const billSummary = useMemo(() => {
    const activeLines = labourLines.filter((l) => l.included && l.total_hours > 0);
    const subTotal = activeLines.reduce((acc, l) => acc + (Number(l.amount) || 0), 0);
    const tdsAmount = Math.round((subTotal * 1) / 100);
    const retentionAmount = Math.round((subTotal * (newRetentionPct || 0)) / 100);
    const totalOtherDeductions = otherDeductions.reduce(
      (acc, d) => acc + (Number(d.total_amount) || 0),
      0
    );
    const grandTotal = Math.max(
      0,
      Math.round(subTotal - tdsAmount - retentionAmount - totalOtherDeductions + (newRoundOff || 0))
    );
    const grandTotalWords = numberToWordsINR(grandTotal);

    return {
      activeCount: activeLines.length,
      subTotal,
      tdsAmount,
      retentionAmount,
      totalOtherDeductions,
      grandTotal,
      grandTotalWords,
    };
  }, [labourLines, newRetentionPct, newRoundOff, otherDeductions]);

  // Aggregate Billed vs Unbilled date lists for the tables
  const allUnbilledDateRows = useMemo(() => {
    const rows: {
      labourId: string;
      emp_code: string;
      emp_name: string;
      designation: string;
      rate: number;
      date: string;
      dayName: string;
      hours: number;
      duration_str: string;
      amount: number;
      selected: boolean;
    }[] = [];

    labourLines.forEach((l) => {
      if (dateTrackingLabourFilter !== "all" && l.emp_code !== dateTrackingLabourFilter) return;

      l.dates
        .filter((d) => !d.isBilled)
        .forEach((d) => {
          rows.push({
            labourId: l.id,
            emp_code: l.emp_code,
            emp_name: l.emp_name,
            designation: l.designation,
            rate: l.rate,
            date: d.date,
            dayName: d.dayName,
            hours: d.hours,
            duration_str: d.duration_str,
            amount: Math.round(d.hours * l.rate * 100) / 100,
            selected: d.selected,
          });
        });
    });

    return rows.sort((a, b) => a.date.localeCompare(b.date));
  }, [labourLines, dateTrackingLabourFilter]);

  const allBilledDateRows = useMemo(() => {
    const rows: {
      labourId: string;
      emp_code: string;
      emp_name: string;
      designation: string;
      date: string;
      dayName: string;
      hours: number;
      duration_str: string;
      billedInfo?: LabourerDateBillingInfo;
    }[] = [];

    labourLines.forEach((l) => {
      if (dateTrackingLabourFilter !== "all" && l.emp_code !== dateTrackingLabourFilter) return;

      l.dates
        .filter((d) => d.isBilled)
        .forEach((d) => {
          rows.push({
            labourId: l.id,
            emp_code: l.emp_code,
            emp_name: l.emp_name,
            designation: l.designation,
            date: d.date,
            dayName: d.dayName,
            hours: d.hours,
            duration_str: d.duration_str,
            billedInfo: d.billedInfo,
          });
        });
    });

    return rows.sort((a, b) => a.date.localeCompare(b.date));
  }, [labourLines, dateTrackingLabourFilter]);

  // Overall counts for summary headers
  const totalPeriodBilledCount = useMemo(() => {
    return labourLines.reduce((acc, l) => acc + l.dates.filter((d) => d.isBilled).length, 0);
  }, [labourLines]);

  const totalPeriodUnbilledCount = useMemo(() => {
    return labourLines.reduce((acc, l) => acc + l.dates.filter((d) => !d.isBilled).length, 0);
  }, [labourLines]);

  const totalPeriodSelectedCount = useMemo(() => {
    return labourLines.reduce((acc, l) => acc + l.dates.filter((d) => !d.isBilled && d.selected).length, 0);
  }, [labourLines]);

  // Create and Generate Bill Handler with comprehensive validation
  const handleCreateAndGenerateBill = async () => {
    if (!newSubcontractor.trim()) {
      toast.error("Please select a Sub-Contractor");
      return;
    }
    if (!selectedWorkOrder) {
      toast.error("Please select an authorized Labour Work Order");
      return;
    }

    const activeLines = labourLines.filter((l) => l.included && l.total_hours > 0);
    if (activeLines.length === 0) {
      toast.error("Please include at least one labour with unbilled hours in the bill");
      return;
    }

    // 1. Validation: Validate against overlapping date ranges
    for (const l of activeLines) {
      const overlapping = l.dates.find((d) => d.isBilled && d.selected);
      if (overlapping) {
        toast.error(
          `Date ${overlapping.date} for ${l.emp_name} is already billed in ${overlapping.billedInfo?.billNo || "another bill"}. Overlapping dates cannot be double-billed.`
        );
        return;
      }
    }

    // 2. Validation: Ensure at least one unbilled date is selected
    const selectedUnbilledDates = activeLines.flatMap((l) =>
      l.dates.filter((d) => !d.isBilled && d.selected)
    );
    if (selectedUnbilledDates.length === 0 && activeLines.every((l) => l.total_hours <= 0)) {
      toast.error("No unbilled dates selected. Please select at least one unbilled date to create a bill.");
      return;
    }

    // 3. Validation: Other Deductions
    for (let i = 0; i < otherDeductions.length; i++) {
      const ded = otherDeductions[i];
      if (!ded.reason.trim()) {
        toast.error(`Please provide a reason / note for Deduction #${i + 1}`);
        return;
      }
      if (ded.total_amount <= 0) {
        toast.error(`Total amount for Deduction #${i + 1} ("${ded.reason}") must be greater than ₹0`);
        return;
      }

      const sumAllocations = ded.allocations.reduce((acc, a) => acc + (a.amount || 0), 0);
      if (sumAllocations !== ded.total_amount) {
        toast.error(
          `In Deduction "${ded.reason}", sum of allocations (₹${sumAllocations}) does not equal total amount (₹${ded.total_amount}). Discrepancy: ₹${Math.abs(ded.total_amount - sumAllocations)}`
        );
        return;
      }
    }

    setIsCreating(true);
    try {
      const billNo = await generateNextNmrBillNumber();
      const newId = `bill_${Date.now()}`;

      // Build Bill Items formatted with Labor Type, Billed Dates, TDS, Other Deductions, Net Payable
      const items: NmrLabourBillItem[] = activeLines.map((l, idx) => {
        const dedInfo = labourDeductionsMap.get(l.emp_code);
        const otherDedAmt = dedInfo?.totalDeductions || 0;
        const tdsAmt = Math.round(l.amount * 0.01);
        const netPayable = Math.max(0, l.amount - tdsAmt - otherDedAmt);
        const billedDates = l.dates.filter((d) => !d.isBilled && d.selected).map((d) => d.date);
        const dailyHours: Record<string, number> = {};
        l.dates
          .filter((d) => !d.isBilled && d.selected)
          .forEach((d) => {
            dailyHours[d.date] = d.hours;
          });

        return {
          id: `item_${idx + 1}`,
          s_no: idx + 1,
          description: `${l.emp_name} - ${l.labor_type}`,
          uom: l.uom || "Hrs",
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
          other_deductions_amount: otherDedAmt,
          net_payable: netPayable,
          department: l.department,
          ...(isSiteSession ? { working_location: session.department } : {}),
        };
      });

      const billDepartment = isSiteSession
        ? Array.from(new Set(activeLines.map((l) => l.department).filter(Boolean))).join(", ") || session.department
        : session.department;

      const newBillRecord: NmrLabourBill = {
        id: newId,
        bill_no: billNo,
        bill_date: newBillDate,
        billing_period_start: newStartDate,
        billing_period_end: newEndDate,
        department: billDepartment,
        ...(isSiteSession ? { working_location: session.department } : {}),
        work_order_id: selectedWorkOrder.id,
        work_order_no: selectedWorkOrder.wo_number,
        contractor_id: selectedWorkOrder.contractor_id,
        company_name: "VME Precast Products",
        company_address: "No 114, Shop No 5\nTS Krishna Nagar, Mugappair East,\nChennai 600037\nTamil Nadu",
        company_gstin: "33AATFV6546M1ZB",
        subcontractor_name: newSubcontractor,
        subcontractor_so: "S/O A.Sampath",
        subcontractor_address: "No.3/34, Samandhi Poo Street, Pondur,\nKancheepuram 600037\nTamil Nadu",
        subcontractor_gstin: "",
        subcontractor_pan: "AOFPV8386K",
        items,
        other_deductions: otherDeductions,
        total_other_deductions: billSummary.totalOtherDeductions,
        sub_total: billSummary.subTotal,
        total: billSummary.subTotal,
        tds_pct: 1,
        tds_amount: billSummary.tdsAmount,
        retention_pct: newRetentionPct,
        retention_amount: billSummary.retentionAmount,
        round_off: newRoundOff,
        grand_total: billSummary.grandTotal,
        grand_total_words: billSummary.grandTotalWords,
        net_payable_total: billSummary.grandTotal,
        status: "Pending HR Approval",
        created_by: session.username || "NMR User",
        created_at: new Date().toISOString(),
      };

      const saved = await saveNmrLabourBill(newBillRecord);
      toast.success(`Labour Bill ${saved.bill_no} generated and submitted for HR Approval!`);
      setBills((prev) => [saved, ...prev.filter((b) => b.id !== saved.id)]);
      setSelectedBill(saved);
      setViewMode("list");
    } catch (err: any) {
      toast.error(err.message || "Failed to create labour bill");
    } finally {
      setIsCreating(false);
    }
  };

  const handleDeleteBill = async (billId: string, billNo: string) => {
    if (confirm(`Are you sure you want to delete Labour Bill ${billNo}?`)) {
      setBills((prev) => prev.filter((b) => b.id !== billId));
      if (selectedBill?.id === billId) setSelectedBill(null);
      try {
        await deleteNmrLabourBill(billId);
        toast.success(`Bill ${billNo} deleted`);
      } catch (e: any) {
        toast.error(e.message || "Failed to delete bill");
        await loadBills();
      }
    }
  };

  // Filtered bills list
  const filteredBills = useMemo(() => {
    let list = bills;
    if (searchTerm.trim()) {
      const term = searchTerm.toLowerCase().trim();
      list = list.filter(
        (b) =>
          b.bill_no.toLowerCase().includes(term) ||
          b.subcontractor_name.toLowerCase().includes(term) ||
          b.department.toLowerCase().includes(term) ||
          b.work_order_no.toLowerCase().includes(term)
      );
    }
    if (statusFilter !== "All") {
      list = list.filter((b) => b.status === statusFilter);
    }
    return list;
  }, [bills, searchTerm, statusFilter]);

  // Statistics
  const stats = useMemo(() => {
    const totalCount = bills.length;
    const totalAmount = bills.reduce((acc, b) => acc + (b.grand_total || 0), 0);
    const approvedCount = bills.filter((b) => b.status === "Approved" || b.status === "Paid").length;
    const draftCount = bills.filter((b) => b.status === "Draft" || b.status === "Pending HR Approval" || b.status === "Pending Accounts Approval").length;
    return {
      totalCount,
      totalAmount,
      approvedCount,
      draftCount,
    };
  }, [bills]);

  // ── Render Full Bill Document Preview/Edit View ──────────────────────────────
  if (selectedBill) {
    return (
      <BillingDocumentForm
        bill={selectedBill}
        onBack={() => {
          setSelectedBill(null);
          loadBills();
        }}
        onSave={(saved) => {
          setSelectedBill(saved);
          loadBills();
        }}
      />
    );
  }

  // ── Render Dedicated New Labour Billing Page ────────────────────────────────
  if (viewMode === "create") {
    return (
      <div className="space-y-6 animate-in fade-in max-w-6xl mx-auto">
        {/* Top Navigation Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-card border border-border p-4 rounded-xl shadow-xs">
          <div className="flex items-center gap-3">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setViewMode("list")}
              className="gap-1.5 text-xs h-9 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" /> Back to Bills List
            </Button>
            <div>
              <h2 className="text-base font-bold tracking-tight text-foreground flex items-center gap-2">
                <FileText className="w-4 h-4 text-primary" /> Create New Labour Bill
                <Badge variant="outline" className="bg-primary/10 text-primary border-primary/30 text-[11px]">
                  {session.department}
                </Badge>
              </h2>
              <p className="text-xs text-muted-foreground">
                Generate official NMR Labour Bill mapped to verified Work Orders and Biometric Hours.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setViewMode("list")}
              className="text-xs h-9"
            >
              Cancel
            </Button>
            <Button
              size="sm"
              disabled={isCreating || labourLines.filter((l) => l.included).length === 0}
              onClick={handleCreateAndGenerateBill}
              className="gap-1.5 text-xs font-semibold bg-primary hover:bg-primary/90 text-primary-foreground h-9 shadow-xs cursor-pointer"
            >
              {isCreating ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
              Generate & Preview Bill
            </Button>
          </div>
        </div>

        {/* Form Controls Card */}
        <Card className="p-5 bg-card border-border shadow-xs space-y-4">
          <div className="border-b border-border pb-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              1. Billing Parameters & Work Order Mapping
            </h3>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            {/* NMR Department / Location (Fixed) */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">
                {isSiteSession ? "NMR Location" : "NMR Department"}
              </Label>
              <div className="h-9 px-3 bg-muted/60 border border-border rounded flex items-center justify-between text-xs">
                <span className="font-semibold text-foreground">{session.department}</span>
                <Lock className="w-3.5 h-3.5 text-muted-foreground" />
              </div>
            </div>

            {/* Sub-Contractor (Filtered to Logged-in NMR Department) */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">
                Sub-Contractor ({session.department}) *
              </Label>
              <Select value={newSubcontractor} onValueChange={setNewSubcontractor}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Select contractor" />
                </SelectTrigger>
                <SelectContent>
                  {mappedSubcontractorsForDept.map((sub) => (
                    <SelectItem key={sub} value={sub}>
                      {sub}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Billing Period (Start & End) */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Billing Period Start *</Label>
              <Input
                type="date"
                value={newStartDate}
                onChange={(e) => setNewStartDate(e.target.value)}
                className="h-9 text-xs font-mono"
              />
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Billing Period End *</Label>
              <Input
                type="date"
                value={newEndDate}
                onChange={(e) => setNewEndDate(e.target.value)}
                className="h-9 text-xs font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 pt-2">
            {/* Work Order (Strictly 1 Labour Work Order for Subcontractor) */}
            <div className="md:col-span-2 space-y-1.5">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-semibold">Labour Work Order *</Label>
                <span className="text-[10px] text-muted-foreground">
                  {availableWorkOrders.length} Available for {newSubcontractor}
                </span>
              </div>
              {availableWorkOrders.length > 0 ? (
                <Select value={selectedWorkOrderId} onValueChange={setSelectedWorkOrderId}>
                  <SelectTrigger className="h-9 text-xs font-mono">
                    <SelectValue placeholder="Select Labour Work Order" />
                  </SelectTrigger>
                  <SelectContent>
                    {availableWorkOrders.map((wo: any) => (
                      <SelectItem key={wo.id} value={wo.id}>
                        <div className="flex items-center justify-between gap-3">
                          <span className="font-bold">{wo.wo_number}</span>
                          <span className="text-muted-foreground text-[10px]">
                            {wo.project_name || "Factory"} • ({wo.lines?.length || 0} Scope Items)
                          </span>
                        </div>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <div className="p-2.5 rounded bg-amber-500/10 border border-amber-500/30 text-amber-800 dark:text-amber-300 text-[11px] flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <div>
                    <span>No Labour Work Orders found for <b>{newSubcontractor}</b>.</span>
                    <p className="mt-0.5 text-[10px] text-muted-foreground">
                      Please create a Labour Work Order in <b>Master → Purchase/Service Order</b>.
                    </p>
                  </div>
                </div>
              )}
            </div>

            {/* Bill Date */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Bill Date</Label>
              <Input
                type="date"
                value={newBillDate}
                onChange={(e) => setNewBillDate(e.target.value)}
                className="h-9 text-xs font-mono"
              />
            </div>

            {/* Retention % */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Retention % (Optional)</Label>
              <Input
                type="number"
                step="1"
                min="0"
                max="100"
                value={newRetentionPct}
                onChange={(e) => setNewRetentionPct(parseFloat(e.target.value) || 0)}
                placeholder="e.g. 0 or 5"
                className="h-9 text-xs font-mono"
              />
            </div>
          </div>
        </Card>

        {/* ── 2. Billed vs Unbilled Tracking (Per Labourer) ─────────────────── */}
        <Card className="p-5 bg-card border-border shadow-xs space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-border pb-3">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-primary" />
                  2. Billed vs Unbilled Date Tracking (Per Labourer)
                </h3>
                <Badge variant="outline" className="bg-primary/5 text-primary border-primary/20 text-[10px]">
                  Overlapping Date Prevention
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground mt-0.5">
                Dates already covered by an existing bill (In Progress / Completed) are locked from double-billing. Only unbilled dates are selectable.
              </p>
            </div>

            {/* Overall Date Statistics */}
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline" className="bg-muted text-muted-foreground text-xs py-1 px-2.5">
                Total Working Dates: <span className="font-bold ml-1 text-foreground">{totalPeriodBilledCount + totalPeriodUnbilledCount}</span>
              </Badge>
              <Badge variant="outline" className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-300 text-xs py-1 px-2.5">
                Unbilled (Available): <span className="font-bold ml-1">{totalPeriodUnbilledCount}</span>
                <span className="text-[10px] ml-1 opacity-80">({totalPeriodSelectedCount} selected)</span>
              </Badge>
              <Badge variant="outline" className="bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-300 text-xs py-1 px-2.5">
                <Lock className="w-3 h-3 mr-1 inline" /> Billed (Locked): <span className="font-bold ml-1">{totalPeriodBilledCount}</span>
              </Badge>
            </div>
          </div>

          {/* Table Selector Tabs & Filters */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-muted/40 p-2.5 rounded-lg border border-border">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setDateTrackingTab("unbilled")}
                className={cn(
                  "flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-all cursor-pointer",
                  dateTrackingTab === "unbilled"
                    ? "bg-background text-emerald-700 dark:text-emerald-400 border border-emerald-300 shadow-xs font-bold"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <CheckSquare className="w-3.5 h-3.5 text-emerald-600" />
                Unbilled Dates Table ({allUnbilledDateRows.length})
                {totalPeriodSelectedCount > 0 && (
                  <Badge className="bg-emerald-600 text-white text-[10px] h-4 px-1 ml-0.5">
                    {totalPeriodSelectedCount} Sel
                  </Badge>
                )}
              </button>

              <button
                type="button"
                onClick={() => setDateTrackingTab("billed")}
                className={cn(
                  "flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-all cursor-pointer",
                  dateTrackingTab === "billed"
                    ? "bg-background text-amber-700 dark:text-amber-400 border border-amber-300 shadow-xs font-bold"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <Lock className="w-3.5 h-3.5 text-amber-600" />
                Billed Dates Table ({allBilledDateRows.length})
                {totalPeriodBilledCount > 0 && (
                  <Badge variant="outline" className="bg-amber-500/15 text-amber-700 border-amber-400 text-[10px] h-4 px-1 ml-0.5">
                    Locked
                  </Badge>
                )}
              </button>
            </div>

            <div className="flex items-center gap-2">
              {/* Labourer Filter Dropdown */}
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] text-muted-foreground whitespace-nowrap">Filter Labour:</span>
                <Select value={dateTrackingLabourFilter} onValueChange={setDateTrackingLabourFilter}>
                  <SelectTrigger className="h-8 w-44 text-xs bg-background">
                    <SelectValue placeholder="All Labourers" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Labourers ({labourLines.length})</SelectItem>
                    {labourLines.map((l) => (
                      <SelectItem key={l.emp_code} value={l.emp_code}>
                        {l.emp_code} - {l.emp_name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Quick Select Buttons (Only for Unbilled Tab) */}
              {dateTrackingTab === "unbilled" && (
                <div className="flex items-center gap-1">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => handleSelectAllUnbilledDates(dateTrackingLabourFilter !== "all" ? dateTrackingLabourFilter : undefined)}
                    className="h-8 text-[11px] px-2.5 cursor-pointer text-emerald-700 hover:text-emerald-800 hover:bg-emerald-50 dark:hover:bg-emerald-950/20"
                  >
                    Select All
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => handleDeselectAllUnbilledDates(dateTrackingLabourFilter !== "all" ? dateTrackingLabourFilter : undefined)}
                    className="h-8 text-[11px] px-2.5 cursor-pointer text-muted-foreground"
                  >
                    Deselect All
                  </Button>
                </div>
              )}
            </div>
          </div>

          {/* Render Active Table: Unbilled Table vs Billed Table */}
          {dateTrackingTab === "unbilled" ? (
            <div className="border border-border rounded-xl overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-emerald-50/60 dark:bg-emerald-950/20 text-emerald-900 dark:text-emerald-200 font-semibold border-b border-border uppercase tracking-wider">
                  <tr>
                    <th className="px-3 py-2.5 w-12 text-center">Include</th>
                    <th className="px-3 py-2.5">Date</th>
                    <th className="px-3 py-2.5">Day</th>
                    <th className="px-3 py-2.5">Emp Code</th>
                    <th className="px-3 py-2.5">Labour Name</th>
                    <th className="px-3 py-2.5">Designation</th>
                    <th className="px-3 py-2.5 text-center font-bold text-purple-700 dark:text-purple-400">
                      Hours Worked
                    </th>
                    <th className="px-3 py-2.5 text-right">Rate (₹/Hr)</th>
                    <th className="px-3 py-2.5 text-right font-bold">Line Total (₹)</th>
                    <th className="px-3 py-2.5 text-center">Billing Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {isLoadingLabourHours ? (
                    <tr>
                      <td colSpan={10} className="text-center py-8 text-muted-foreground">
                        <div className="flex flex-col items-center gap-1.5">
                          <RefreshCw className="w-5 h-5 animate-spin text-primary" />
                          <span>Scanning attendance transactions and computing unbilled dates...</span>
                        </div>
                      </td>
                    </tr>
                  ) : allUnbilledDateRows.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="text-center py-8 text-muted-foreground">
                        <div className="flex flex-col items-center gap-1.5">
                          <CheckCircle2 className="w-7 h-7 text-emerald-600/60" />
                          <span className="font-semibold text-foreground">No Unbilled Dates Available</span>
                          <span className="text-xs text-muted-foreground">
                            All working dates for this period are already covered by existing bills, or no attendance was recorded.
                          </span>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    allUnbilledDateRows.map((row) => (
                      <tr
                        key={`${row.emp_code}_${row.date}`}
                        className={cn(
                          "hover:bg-muted/30 transition-colors",
                          !row.selected && "opacity-40 bg-muted/20"
                        )}
                      >
                        <td className="px-3 py-2 text-center">
                          <input
                            type="checkbox"
                            checked={row.selected}
                            onChange={() => handleToggleLabourDate(row.emp_code, row.date)}
                            className="h-4 w-4 rounded border-border text-emerald-600 cursor-pointer accent-emerald-600"
                          />
                        </td>
                        <td className="px-3 py-2 font-mono font-semibold text-foreground whitespace-nowrap">
                          {format(new Date(row.date), "dd-MM-yyyy")}
                        </td>
                        <td className="px-3 py-2 text-muted-foreground">
                          <Badge variant="outline" className="text-[10px] font-mono">
                            {row.dayName}
                          </Badge>
                        </td>
                        <td className="px-3 py-2 font-mono font-semibold text-primary">
                          {row.emp_code}
                        </td>
                        <td className="px-3 py-2 font-medium text-foreground whitespace-nowrap">
                          {row.emp_name}
                        </td>
                        <td className="px-3 py-2 text-muted-foreground">
                          <Badge variant="outline" className="text-[10px] bg-background">
                            {row.designation}
                          </Badge>
                        </td>
                        <td className="px-3 py-2 text-center font-mono font-bold text-purple-700 dark:text-purple-400">
                          {row.hours} <span className="text-[10px] text-muted-foreground">({row.duration_str})</span>
                        </td>
                        <td className="px-3 py-2 text-right font-mono">
                          ₹ {row.rate}
                        </td>
                        <td className="px-3 py-2 text-right font-mono font-bold text-foreground">
                          ₹ {row.amount.toLocaleString("en-IN")}
                        </td>
                        <td className="px-3 py-2 text-center">
                          <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-300 text-[10px] font-medium">
                            Unbilled · Ready
                          </Badge>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="border border-border rounded-xl overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-amber-50/60 dark:bg-amber-950/20 text-amber-900 dark:text-amber-200 font-semibold border-b border-border uppercase tracking-wider">
                  <tr>
                    <th className="px-3 py-2.5 w-10 text-center">Lock</th>
                    <th className="px-3 py-2.5">Date</th>
                    <th className="px-3 py-2.5">Day</th>
                    <th className="px-3 py-2.5">Emp Code</th>
                    <th className="px-3 py-2.5">Labour Name</th>
                    <th className="px-3 py-2.5">Covered Bill No</th>
                    <th className="px-3 py-2.5">Existing Bill Period</th>
                    <th className="px-3 py-2.5 text-center">Existing Bill Status</th>
                    <th className="px-3 py-2.5 text-center font-bold text-purple-700 dark:text-purple-400">
                      Billed Hours
                    </th>
                    <th className="px-3 py-2.5 text-center">Double-Billing Protection</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {isLoadingLabourHours ? (
                    <tr>
                      <td colSpan={10} className="text-center py-8 text-muted-foreground">
                        <div className="flex flex-col items-center gap-1.5">
                          <RefreshCw className="w-5 h-5 animate-spin text-primary" />
                          <span>Checking existing bills for covered dates...</span>
                        </div>
                      </td>
                    </tr>
                  ) : allBilledDateRows.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="text-center py-8 text-muted-foreground">
                        <div className="flex flex-col items-center gap-1.5">
                          <CheckCircle2 className="w-7 h-7 text-muted-foreground/40" />
                          <span className="font-semibold text-foreground">No Dates Currently Billed</span>
                          <span className="text-xs text-muted-foreground">
                            None of the working dates in this period are covered by existing In-Progress or Completed bills.
                          </span>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    allBilledDateRows.map((row) => (
                      <tr
                        key={`${row.emp_code}_${row.date}`}
                        className="bg-amber-500/5 hover:bg-amber-500/10 transition-colors"
                      >
                        <td className="px-3 py-2 text-center">
                          <Lock className="w-3.5 h-3.5 text-amber-600 inline" />
                        </td>
                        <td className="px-3 py-2 font-mono font-semibold text-foreground whitespace-nowrap">
                          {format(new Date(row.date), "dd-MM-yyyy")}
                        </td>
                        <td className="px-3 py-2 text-muted-foreground">
                          <Badge variant="outline" className="text-[10px] font-mono">
                            {row.dayName}
                          </Badge>
                        </td>
                        <td className="px-3 py-2 font-mono font-semibold text-primary">
                          {row.emp_code}
                        </td>
                        <td className="px-3 py-2 font-medium text-foreground whitespace-nowrap">
                          {row.emp_name}
                        </td>
                        <td className="px-3 py-2 font-mono font-bold text-primary whitespace-nowrap">
                          {row.billedInfo?.billNo || "—"}
                        </td>
                        <td className="px-3 py-2 text-muted-foreground font-mono text-[11px] whitespace-nowrap">
                          {row.billedInfo?.periodStart && row.billedInfo?.periodEnd
                            ? `${format(new Date(row.billedInfo.periodStart), "dd-MM")} to ${format(new Date(row.billedInfo.periodEnd), "dd-MM-yyyy")}`
                            : "—"}
                        </td>
                        <td className="px-3 py-2 text-center whitespace-nowrap">
                          <Badge
                            className={cn(
                              "text-[10px] font-semibold border",
                              row.billedInfo?.statusCategory === "Completed"
                                ? "bg-blue-500/15 text-blue-700 dark:text-blue-400 border-blue-300"
                                : "bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-300"
                            )}
                          >
                            {row.billedInfo?.statusCategory}: {row.billedInfo?.billStatus}
                          </Badge>
                        </td>
                        <td className="px-3 py-2 text-center font-mono font-bold text-purple-700 dark:text-purple-400">
                          {row.hours} <span className="text-[10px] text-muted-foreground">({row.duration_str})</span>
                        </td>
                        <td className="px-3 py-2 text-center">
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                            <Lock className="w-3 h-3" /> Locked (Already Billed)
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        {/* ── 3. Labours & Period Working Hours (Summary per Labourer) ──────── */}
        <Card className="p-5 bg-card border-border shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-border pb-3">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-primary" />
                3. Labours & Period Working Hours ({session.department})
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                Hours and Gross Wages are automatically computed from <b>selected unbilled dates</b>. Individual deductions & Net Payable are updated live.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Badge variant="outline" className="bg-primary/5 text-primary border-primary/20 text-xs">
                {billSummary.activeCount} of {labourLines.length} Labours Included
              </Badge>
            </div>
          </div>

          <div className="border border-border rounded-xl overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-muted text-black dark:text-white font-bold border-b border-border uppercase tracking-wider">
                <tr>
                  <th className="px-3 py-2.5 w-10 text-center font-bold text-black dark:text-white">Inc</th>
                  <th className="px-3 py-2.5 font-bold text-black dark:text-white">Emp Code</th>
                  <th className="px-3 py-2.5 font-bold text-black dark:text-white">Labour Name</th>
                  <th className="px-3 py-2.5 font-bold text-black dark:text-white">Designation</th>
                  <th className="px-3 py-2.5 bg-primary/5 text-primary min-w-[150px] font-bold">
                    Labor Type
                  </th>
                  <th className="px-3 py-2.5 w-24 text-right font-bold text-black dark:text-white">Per Day (₹)</th>
                  <th className="px-3 py-2.5 bg-purple-500/10 text-purple-700 dark:text-purple-400 font-bold text-center min-w-[130px]">
                    Unbilled Hours
                  </th>
                  <th className="px-3 py-2.5 w-24 text-right font-bold text-black dark:text-white">Rate (₹/Hr)</th>
                  <th className="px-3 py-2.5 w-28 text-right font-bold text-black dark:text-white">Gross Wages (₹)</th>
                  <th className="px-3 py-2.5 w-28 text-right font-bold text-rose-600 bg-rose-500/5">
                    Other Ded (₹)
                  </th>
                  <th className="px-3 py-2.5 w-24 text-right font-bold text-rose-600">TDS 1% (₹)</th>
                  <th className="px-3 py-2.5 w-28 text-right font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-500/5">
                    Net Payable (₹)
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {isLoadingLabourHours ? (
                  <tr>
                    <td colSpan={12} className="text-center py-10 text-muted-foreground">
                      <div className="flex flex-col items-center gap-2">
                        <RefreshCw className="w-6 h-6 animate-spin text-primary" />
                        <span>Fetching labours and aggregating working hours for {session.department}...</span>
                      </div>
                    </td>
                  </tr>
                ) : labourLines.length === 0 ? (
                  <tr>
                    <td colSpan={12} className="text-center py-10 text-muted-foreground">
                      <div className="flex flex-col items-center gap-2">
                        <Users className="w-8 h-8 text-muted-foreground/40" />
                        <span>No labours found for {newSubcontractor} under {session.department} in this period.</span>
                      </div>
                    </td>
                  </tr>
                ) : (
                  labourLines.map((line, idx) => {
                    const dedInfo = labourDeductionsMap.get(line.emp_code);
                    const otherDedAmt = dedInfo?.totalDeductions || 0;
                    const tdsAmt = Math.round(line.amount * 0.01);
                    const netPayable = Math.max(0, line.amount - tdsAmt - otherDedAmt);
                    const selectedUnbilledDatesCount = line.dates.filter((d) => !d.isBilled && d.selected).length;

                    return (
                      <tr
                        key={line.id}
                        className={cn(
                          "hover:bg-muted/30 transition-colors",
                          !line.included && "opacity-40 bg-muted/20"
                        )}
                      >
                        {/* Checkbox */}
                        <td className="px-3 py-2.5 text-center">
                          <input
                            type="checkbox"
                            checked={line.included}
                            onChange={() => handleToggleLabour(idx)}
                            className="h-4 w-4 rounded border-border text-primary cursor-pointer accent-primary"
                          />
                        </td>

                        {/* Emp Code */}
                        <td className="px-3 py-2.5 font-mono font-semibold text-primary">
                          {line.emp_code}
                        </td>

                        {/* Labour Name */}
                        <td className="px-3 py-2.5 font-medium text-foreground whitespace-nowrap">
                          {line.emp_name}
                        </td>

                        {/* Designation */}
                        <td className="px-3 py-2.5 text-muted-foreground whitespace-nowrap">
                          <Badge variant="outline" className="text-[10px] bg-background">
                            {line.designation}
                          </Badge>
                        </td>

                        {/* Labor Type */}
                        <td className="px-3 py-2 bg-primary/5 whitespace-nowrap">
                          <Badge className="bg-primary/15 text-primary hover:bg-primary/20 font-mono text-xs font-bold border-primary/30">
                            {line.labor_type}
                          </Badge>
                        </td>

                        {/* Per Day Salary */}
                        <td className="px-3 py-2 text-right">
                          <Input
                            type="number"
                            step="25"
                            min="0"
                            value={line.per_day_salary}
                            onChange={(e) => handleLabourSalaryChange(idx, parseFloat(e.target.value) || 0)}
                            className="h-7 w-20 text-right text-xs font-mono font-semibold"
                          />
                        </td>

                        {/* Total Unbilled Period Hours */}
                        <td className="px-3 py-2 text-center bg-purple-500/5">
                          <div className="flex flex-col items-center justify-center gap-0.5">
                            <div className="flex items-center gap-1">
                              <Input
                                type="number"
                                step="0.5"
                                min="0"
                                value={line.total_hours}
                                onChange={(e) => handleLabourHoursChange(idx, parseFloat(e.target.value) || 0)}
                                className="h-7 w-16 text-center text-xs font-mono font-bold text-purple-700 dark:text-purple-400 bg-background"
                              />
                              <span className="text-[10px] text-muted-foreground font-mono">
                                ({line.total_duration_str})
                              </span>
                            </div>
                            <span className="text-[10px] text-emerald-600 font-medium">
                              {selectedUnbilledDatesCount} unbilled dates
                            </span>
                          </div>
                        </td>

                        {/* Per Hour Salary */}
                        <td className="px-3 py-2 text-right">
                          <div className="flex items-center justify-end gap-1">
                            <Input
                              type="number"
                              step="1"
                              min="0"
                              value={line.rate}
                              onChange={(e) => handleLabourRateChange(idx, parseFloat(e.target.value) || 0)}
                              className="h-7 w-16 text-right text-xs font-mono"
                            />
                            <span className="text-[10px] text-muted-foreground">/Hr</span>
                          </div>
                        </td>

                        {/* Gross Wages (Line Total) */}
                        <td className="px-3 py-2.5 text-right font-mono font-bold text-foreground whitespace-nowrap">
                          ₹ {line.amount.toLocaleString("en-IN")}
                        </td>

                        {/* Other Deductions */}
                        <td className="px-3 py-2.5 text-right font-mono font-semibold text-rose-600 bg-rose-500/5 whitespace-nowrap">
                          {otherDedAmt > 0 ? `- ₹ ${otherDedAmt.toLocaleString("en-IN")}` : "₹ 0"}
                        </td>

                        {/* TDS 1% */}
                        <td className="px-3 py-2.5 text-right font-mono text-rose-600 whitespace-nowrap">
                          - ₹ {tdsAmt.toLocaleString("en-IN")}
                        </td>

                        {/* Net Payable per Labourer */}
                        <td className="px-3 py-2.5 text-right font-mono font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-500/5 whitespace-nowrap">
                          ₹ {netPayable.toLocaleString("en-IN")}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </Card>

        {/* ── 4. Other Deductions & Labour Allocations ───────────────────────── */}
        <Card className="p-5 bg-card border-border shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border pb-3">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                  <Split className="w-3.5 h-3.5 text-primary" />
                  4. Other Deductions & Labour Allocations
                </h3>
                <Badge variant="outline" className="bg-primary/5 text-primary border-primary/20 text-[10px]">
                  Custom / Non-Hardcoded Reasons
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground mt-0.5">
                Enter total deduction amount with free-text reason (e.g. food/mess, damaged materials, theft, tools). Distribute via <b>Auto-split by usage</b> (meals/units) or <b>Direct allocation</b> (custom ₹ per labourer).
              </p>
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleAddOtherDeduction}
              className="gap-1.5 text-xs font-semibold text-primary hover:text-primary hover:bg-primary/10 border-primary/30 h-8 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Add Deduction Entry
            </Button>
          </div>

          {otherDeductions.length === 0 ? (
            <div className="p-6 rounded-xl border border-dashed border-border bg-muted/20 text-center space-y-2">
              <Utensils className="w-7 h-7 mx-auto text-muted-foreground/40" />
              <p className="text-xs font-semibold text-foreground">No Other Deductions Added</p>
              <p className="text-[11px] text-muted-foreground max-w-md mx-auto">
                If the sub-contractor or labourers incurred deductions for food (breakfast/lunch/dinner), damaged/stolen materials, safety violations, or other causes, click <b>Add Deduction Entry</b> above.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {otherDeductions.map((ded, dedIdx) => {
                const sumAllocated = ded.allocations.reduce((acc, a) => acc + (a.amount || 0), 0);
                const isBalanced = sumAllocated === ded.total_amount && ded.total_amount > 0;
                const discrepancy = ded.total_amount - sumAllocated;
                const totalUnits = ded.allocations.reduce((acc, a) => acc + (a.usage_units || 0), 0);

                return (
                  <Card key={ded.id} className="p-4 bg-muted/20 border-border/80 space-y-3.5 shadow-xs">
                    {/* Deduction Header Row */}
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 bg-card p-3 rounded-lg border border-border">
                      <div className="flex flex-wrap items-center gap-3 flex-1">
                        <span className="text-xs font-bold text-muted-foreground">
                          #{dedIdx + 1}
                        </span>

                        {/* Free-text Reason / Note Input */}
                        <div className="flex-1 min-w-[220px]">
                          <Input
                            placeholder="Reason / Note (e.g. Food / Canteen Meals, Damaged Materials, Theft...)"
                            value={ded.reason}
                            onChange={(e) => handleUpdateDeductionReason(ded.id, e.target.value)}
                            className="h-8 text-xs font-medium"
                          />
                        </div>

                        {/* Total Deduction Amount */}
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-semibold text-muted-foreground">Total ₹:</span>
                          <Input
                            type="number"
                            min="0"
                            step="10"
                            placeholder="Amount"
                            value={ded.total_amount || ""}
                            onChange={(e) => handleUpdateDeductionAmount(ded.id, parseFloat(e.target.value) || 0)}
                            className="h-8 w-28 text-xs font-mono font-bold text-foreground"
                          />
                        </div>

                        {/* Distribution Mode Toggle */}
                        <div className="flex items-center bg-muted p-0.5 rounded-md border border-border">
                          <button
                            type="button"
                            onClick={() => handleUpdateDeductionSplitType(ded.id, "usage")}
                            className={cn(
                              "px-2.5 py-1 text-[11px] font-semibold rounded transition-all cursor-pointer",
                              ded.split_type === "usage"
                                ? "bg-background text-primary shadow-xs font-bold"
                                : "text-muted-foreground hover:text-foreground"
                            )}
                          >
                            Auto-Split by Usage
                          </button>
                          <button
                            type="button"
                            onClick={() => handleUpdateDeductionSplitType(ded.id, "direct")}
                            className={cn(
                              "px-2.5 py-1 text-[11px] font-semibold rounded transition-all cursor-pointer",
                              ded.split_type === "direct"
                                ? "bg-background text-primary shadow-xs font-bold"
                                : "text-muted-foreground hover:text-foreground"
                            )}
                          >
                            Direct Allocation
                          </button>
                        </div>
                      </div>

                      {/* Validation & Remove Button */}
                      <div className="flex items-center gap-2">
                        {isBalanced ? (
                          <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-300 text-[11px] py-1">
                            <CheckCircle2 className="w-3 h-3 mr-1 inline" />
                            Balanced (₹ {sumAllocated.toLocaleString("en-IN")})
                          </Badge>
                        ) : (
                          <div className="flex items-center gap-1.5">
                            <Badge variant="destructive" className="text-[11px] py-1">
                              <AlertCircle className="w-3 h-3 mr-1 inline" />
                              {discrepancy > 0 ? `₹${discrepancy} Unallocated` : `Exceeds by ₹${Math.abs(discrepancy)}`}
                            </Badge>
                            {ded.split_type === "direct" && discrepancy > 0 && (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => handleDistributeRemainingDirect(ded.id)}
                                className="h-7 text-[10px] px-2 text-primary border-primary/30"
                              >
                                Distribute Evenly
                              </Button>
                            )}
                          </div>
                        )}

                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => handleRemoveOtherDeduction(ded.id)}
                          className="h-8 w-8 p-0 text-muted-foreground hover:text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      </div>
                    </div>

                    {/* Labour Allocation Sub-Table */}
                    <div className="border border-border rounded-lg overflow-x-auto bg-card">
                      <table className="w-full text-xs text-left">
                        <thead className="bg-muted/60 text-muted-foreground font-semibold border-b border-border">
                          <tr>
                            <th className="px-3 py-2 w-28">Emp Code</th>
                            <th className="px-3 py-2">Labour Name</th>
                            {ded.split_type === "usage" ? (
                              <>
                                <th className="px-3 py-2 w-36 text-center">Usage Units (Meals / Days)</th>
                                <th className="px-3 py-2 w-28 text-center">Share Ratio</th>
                                <th className="px-3 py-2 w-32 text-right font-bold text-rose-600">Allocated Amount (₹)</th>
                              </>
                            ) : (
                              <>
                                <th className="px-3 py-2 w-48 text-right font-bold text-rose-600">
                                  Direct Allocation Amount (₹)
                                </th>
                                <th className="px-3 py-2 w-28 text-right">% of Total</th>
                              </>
                            )}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {ded.allocations.length === 0 ? (
                            <tr>
                              <td colSpan={ded.split_type === "usage" ? 5 : 4} className="text-center py-4 text-muted-foreground">
                                No included labourers available for allocation.
                              </td>
                            </tr>
                          ) : (
                            ded.allocations.map((alloc) => {
                              const pct = ded.total_amount > 0 ? Math.round((alloc.amount / ded.total_amount) * 100) : 0;

                              return (
                                <tr key={alloc.emp_code} className="hover:bg-muted/20">
                                  <td className="px-3 py-2 font-mono font-semibold text-primary">
                                    {alloc.emp_code}
                                  </td>
                                  <td className="px-3 py-2 font-medium text-foreground">
                                    {alloc.emp_name}
                                  </td>

                                  {ded.split_type === "usage" ? (
                                    <>
                                      <td className="px-3 py-1.5 text-center">
                                        <Input
                                          type="number"
                                          min="0"
                                          step="1"
                                          value={alloc.usage_units ?? 1}
                                          onChange={(e) =>
                                            handleUpdateLabourUsageUnits(
                                              ded.id,
                                              alloc.emp_code,
                                              parseFloat(e.target.value) || 0
                                            )
                                          }
                                          className="h-7 w-20 text-center text-xs font-mono font-bold mx-auto"
                                        />
                                      </td>
                                      <td className="px-3 py-2 text-center text-muted-foreground font-mono">
                                        {alloc.usage_units ?? 1} / {totalUnits} ({totalUnits > 0 ? Math.round(((alloc.usage_units ?? 1) / totalUnits) * 100) : 0}%)
                                      </td>
                                      <td className="px-3 py-2 text-right font-mono font-bold text-rose-600">
                                        ₹ {alloc.amount.toLocaleString("en-IN")}
                                      </td>
                                    </>
                                  ) : (
                                    <>
                                      <td className="px-3 py-1.5 text-right">
                                        <Input
                                          type="number"
                                          min="0"
                                          step="10"
                                          value={alloc.amount || ""}
                                          onChange={(e) =>
                                            handleUpdateLabourDirectAmount(
                                              ded.id,
                                              alloc.emp_code,
                                              parseFloat(e.target.value) || 0
                                            )
                                          }
                                          placeholder="₹ Amount"
                                          className="h-7 w-28 text-right text-xs font-mono font-bold text-rose-600 ml-auto"
                                        />
                                      </td>
                                      <td className="px-3 py-2 text-right text-muted-foreground font-mono">
                                        {pct}%
                                      </td>
                                    </>
                                  )}
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </Card>

        {/* ── 5. Bill Summary & Net Payable Table ───────────────────────────── */}
        <Card className="p-5 bg-card border-border shadow-xs space-y-6">
          <div className="border-b border-border pb-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
              <Calculator className="w-3.5 h-3.5 text-primary" />
              5. Bill Summary & Net Payable Calculation
            </h3>
            <p className="text-xs text-muted-foreground mt-0.5">
              Itemized breakdown of Gross Wages, Statutory TDS, Retention, and all Other Deductions with net payable per labourer.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Left: Overall Financial Summary */}
            <div className="lg:col-span-5 space-y-3">
              <div className="p-4 bg-muted/40 rounded-xl border border-border space-y-2 text-xs">
                <div className="flex items-center justify-between text-muted-foreground pb-1 border-b border-border">
                  <span className="font-semibold">Sub-Total ({billSummary.activeCount} Labours):</span>
                  <span className="font-mono font-bold text-foreground text-sm">
                    ₹ {billSummary.subTotal.toLocaleString("en-IN")}
                  </span>
                </div>

                <div className="flex items-center justify-between text-muted-foreground">
                  <span>TDS Deduction (1%):</span>
                  <span className="font-mono font-medium text-rose-600">
                    - ₹ {billSummary.tdsAmount.toLocaleString("en-IN")}
                  </span>
                </div>

                {billSummary.retentionAmount > 0 && (
                  <div className="flex items-center justify-between text-muted-foreground">
                    <span>Retention ({newRetentionPct}%):</span>
                    <span className="font-mono font-medium text-rose-600">
                      - ₹ {billSummary.retentionAmount.toLocaleString("en-IN")}
                    </span>
                  </div>
                )}

                {/* Other Deductions Breakdown */}
                {otherDeductions.length > 0 && (
                  <div className="pt-2 border-t border-border/80 space-y-1.5">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                      Other Deductions Breakdown
                    </span>
                    {otherDeductions.map((d, i) => (
                      <div key={d.id} className="flex items-center justify-between text-[11px] pl-2 text-muted-foreground">
                        <span className="truncate max-w-[200px]">
                          • {d.reason || `Deduction #${i + 1}`} ({d.split_type === "usage" ? "Usage Split" : "Direct"}):
                        </span>
                        <span className="font-mono text-rose-600 font-semibold">
                          - ₹ {d.total_amount.toLocaleString("en-IN")}
                        </span>
                      </div>
                    ))}
                    <div className="flex items-center justify-between font-semibold text-rose-600 pt-1 border-t border-dashed border-border text-xs">
                      <span>Total Other Deductions:</span>
                      <span className="font-mono">
                        - ₹ {billSummary.totalOtherDeductions.toLocaleString("en-IN")}
                      </span>
                    </div>
                  </div>
                )}

                <div className="flex items-center justify-between text-muted-foreground pt-1 border-t border-border">
                  <span>Round Off:</span>
                  <span className="font-mono text-foreground font-semibold">
                    {newRoundOff >= 0 ? `+${newRoundOff}` : newRoundOff}
                  </span>
                </div>
              </div>

              {/* Grand Total Box */}
              <div className="p-4 bg-primary/5 border border-primary/20 rounded-xl space-y-2">
                <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                  Overall Net Total Payable
                </span>
                <p className="text-3xl font-extrabold text-foreground font-mono">
                  ₹ {billSummary.grandTotal.toLocaleString("en-IN")}
                </p>
                <p className="text-xs text-muted-foreground italic">
                  {billSummary.grandTotalWords} Rupees Only
                </p>
              </div>

              <Button
                size="sm"
                disabled={isCreating || billSummary.activeCount === 0}
                onClick={handleCreateAndGenerateBill}
                className="w-full gap-2 text-xs font-bold bg-primary hover:bg-primary/90 text-primary-foreground h-11 shadow-md cursor-pointer"
              >
                {isCreating ? <RefreshCw className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                Generate & Preview Labour Bill
              </Button>
            </div>

            {/* Right: Net Payable per Labourer Breakdown Table */}
            <div className="lg:col-span-7 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Net Payable Breakdown Per Labourer
                </span>
                <span className="text-[11px] text-muted-foreground">
                  Formula: <b>Net = Wages − TDS − Other Deductions</b>
                </span>
              </div>

              <div className="border border-border rounded-xl overflow-x-auto bg-card">
                <table className="w-full text-xs text-left">
                  <thead className="bg-muted/80 text-muted-foreground font-semibold border-b border-border uppercase tracking-wider">
                    <tr>
                      <th className="px-3 py-2 text-center w-10">S.No</th>
                      <th className="px-3 py-2">Emp Code</th>
                      <th className="px-3 py-2">Labour Name</th>
                      <th className="px-3 py-2 text-right">Gross Wages</th>
                      <th className="px-3 py-2 text-right text-rose-600">TDS (1%)</th>
                      <th className="px-3 py-2 text-right text-rose-600">Other Ded</th>
                      <th className="px-3 py-2 text-right font-bold text-emerald-700 dark:text-emerald-400">
                        Net Payable
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {labourLines
                      .filter((l) => l.included && l.total_hours > 0)
                      .map((l, idx) => {
                        const dedInfo = labourDeductionsMap.get(l.emp_code);
                        const otherDedAmt = dedInfo?.totalDeductions || 0;
                        const tdsAmt = Math.round(l.amount * 0.01);
                        const netPayable = Math.max(0, l.amount - tdsAmt - otherDedAmt);

                        return (
                          <tr key={l.emp_code} className="hover:bg-muted/20">
                            <td className="px-3 py-2 text-center text-muted-foreground">{idx + 1}</td>
                            <td className="px-3 py-2 font-mono font-semibold text-primary">{l.emp_code}</td>
                            <td className="px-3 py-2 font-medium text-foreground">{l.emp_name}</td>
                            <td className="px-3 py-2 text-right font-mono">
                              ₹ {l.amount.toLocaleString("en-IN")}
                            </td>
                            <td className="px-3 py-2 text-right font-mono text-rose-600">
                              - ₹ {tdsAmt.toLocaleString("en-IN")}
                            </td>
                            <td className="px-3 py-2 text-right font-mono text-rose-600">
                              {otherDedAmt > 0 ? `- ₹ ${otherDedAmt.toLocaleString("en-IN")}` : "₹ 0"}
                            </td>
                            <td className="px-3 py-2 text-right font-mono font-bold text-emerald-700 dark:text-emerald-400">
                              ₹ {netPayable.toLocaleString("en-IN")}
                            </td>
                          </tr>
                        );
                      })}
                  </tbody>
                  {/* Totals Row */}
                  <tfoot className="bg-muted/90 font-bold border-t-2 border-border text-foreground">
                    <tr>
                      <td colSpan={3} className="px-3 py-2.5 text-right font-bold uppercase text-[11px]">
                        Overall Totals:
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono">
                        ₹ {billSummary.subTotal.toLocaleString("en-IN")}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-rose-600">
                        - ₹ {billSummary.tdsAmount.toLocaleString("en-IN")}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-rose-600">
                        - ₹ {billSummary.totalOtherDeductions.toLocaleString("en-IN")}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-emerald-700 dark:text-emerald-400 text-sm">
                        ₹ {billSummary.grandTotal.toLocaleString("en-IN")}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          </div>
        </Card>
      </div>
    );
  }

  // ── Render Standard List View ───────────────────────────────────────────────
  return (
    <div className="space-y-6 animate-in fade-in">
      {/* Top Workforce Category Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-card border border-border p-3.5 rounded-xl shadow-xs">
        <div className="flex flex-col gap-1">
          <label className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Labour Billing Mode
          </label>
          <div className="flex items-center bg-muted/60 p-1 rounded-lg border border-border w-fit">
            <button
              type="button"
              onClick={() => setBillingCategory("subcontractor")}
              className={cn(
                "flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-all cursor-pointer",
                billingCategory === "subcontractor"
                  ? "bg-background text-foreground shadow-xs font-bold"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <HardHat className="w-3.5 h-3.5" />
              Subcontractor Labour Bills
            </button>
            <button
              type="button"
              onClick={() => setBillingCategory("blue-collar")}
              className={cn(
                "flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-all cursor-pointer",
                billingCategory === "blue-collar"
                  ? "bg-amber-500/10 text-amber-700 dark:text-amber-400 font-bold border border-amber-500/30 shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <Users className="w-3.5 h-3.5" />
              Blue Collar Employee OT Bills
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Badge variant="outline" className="bg-primary/5 text-primary border-primary/20 text-xs py-1 px-2.5">
            {session.department}
          </Badge>
          {isHRorAdmin && (
            <Badge variant="outline" className="bg-purple-500/10 text-purple-700 border-purple-300 text-[11px] py-1 px-2">
              HR Direct Access
            </Badge>
          )}
        </div>
      </div>

      {/* Conditionally render Blue Collar OT Billing vs Subcontractor Labour Billing */}
      {billingCategory === "blue-collar" ? (
        <BlueCollarOtBillingSection
          session={session}
          isHRorAdmin={isHRorAdmin}
          readOnly={readOnly}
          showApprovalActions={false}
        />
      ) : (
        <>
          {/* Top Banner Stats Card */}
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
            <Card className="p-4 bg-card border-border flex items-center justify-between">
              <div>
                <p className="text-xs text-muted-foreground font-medium uppercase">Total Bills</p>
                <p className="text-2xl font-bold text-foreground font-mono">{stats.totalCount}</p>
              </div>
              <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center text-primary">
                <FileText className="w-5 h-5" />
              </div>
            </Card>

            <Card className="p-4 bg-card border-border flex items-center justify-between">
              <div>
                <p className="text-xs text-muted-foreground font-medium uppercase">Total Value</p>
                <p className="text-2xl font-bold text-foreground font-mono">
                  ₹ {stats.totalAmount.toLocaleString("en-IN")}
                </p>
              </div>
              <div className="w-10 h-10 rounded-full bg-emerald-500/10 flex items-center justify-center text-emerald-600">
                <DollarSign className="w-5 h-5" />
              </div>
            </Card>

            <Card className="p-4 bg-card border-border flex items-center justify-between">
              <div>
                <p className="text-xs text-muted-foreground font-medium uppercase">Approved</p>
                <p className="text-2xl font-bold text-foreground font-mono">{stats.approvedCount}</p>
              </div>
              <div className="w-10 h-10 rounded-full bg-blue-500/10 flex items-center justify-center text-blue-600">
                <CheckCircle2 className="w-5 h-5" />
              </div>
            </Card>

            <Card className="p-4 bg-card border-border flex items-center justify-between">
              <div>
                <p className="text-xs text-muted-foreground font-medium uppercase">Pending</p>
                <p className="text-2xl font-bold text-foreground font-mono">{stats.draftCount}</p>
              </div>
              <div className="w-10 h-10 rounded-full bg-amber-500/10 flex items-center justify-center text-amber-600">
                <Clock className="w-5 h-5" />
              </div>
            </Card>
          </div>

          {/* Action and Filter Bar */}
          <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
            <div className="flex flex-wrap items-center gap-2">
              {!readOnly && (
                <Button
                  onClick={() => setViewMode("create")}
                  size="sm"
                  className="gap-1.5 text-xs font-semibold bg-primary hover:bg-primary/90 text-primary-foreground shadow-xs cursor-pointer h-9"
                >
                  <Plus className="w-4 h-4" /> Add Labour Bill
                </Button>
              )}

              <div className="relative w-64">
                <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  placeholder="Search Bill No, Contractor, Dept..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-8 h-9 text-xs"
                />
              </div>

              {isHRorAdmin && (
                <Select value={selectedDeptFilter} onValueChange={setSelectedDeptFilter}>
                  <SelectTrigger className="h-9 w-44 text-xs">
                    <SelectValue placeholder="Department" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="All">All Departments</SelectItem>
                    {PRESEEDED_NMR_DEPARTMENTS.map((d) => (
                      <SelectItem key={d.department} value={d.department}>
                        {d.department}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}

              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="h-9 w-48 text-xs">
                  <SelectValue placeholder="Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="All">All Statuses</SelectItem>
                  <SelectItem value="Draft">Draft</SelectItem>
                  <SelectItem value="Pending HR Approval">Pending HR Approval</SelectItem>
                  <SelectItem value="Pending Accounts Approval">Pending Accounts Approval</SelectItem>
                  <SelectItem value="Approved">Approved</SelectItem>
                  <SelectItem value="Rejected">Rejected</SelectItem>
                  <SelectItem value="Paid">Paid</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Bills Table */}
          <div className="border border-border rounded-xl overflow-x-auto bg-card shadow-xs">
            <table className="w-full text-xs text-left">
              <thead className="bg-muted text-black dark:text-white font-bold border-b border-border uppercase tracking-wider">
                <tr>
                  <th className="px-4 py-3 font-bold text-black dark:text-white">Bill Number</th>
                  <th className="px-3 py-3 font-bold text-black dark:text-white">Bill Date</th>
                  <th className="px-3 py-3 font-bold text-black dark:text-white">Sub Contractor</th>
                  <th className="px-3 py-3 font-bold text-black dark:text-white">Department</th>
                  <th className="px-3 py-3 font-bold text-black dark:text-white">Work Order</th>
                  <th className="px-3 py-3 font-bold text-black dark:text-white">Billing Period</th>
                  <th className="px-3 py-3 text-right font-bold text-black dark:text-white">Grand Total (₹)</th>
                  <th className="px-3 py-3 text-center font-bold text-black dark:text-white">Status</th>
                  <th className="px-3 py-3 text-center font-bold text-black dark:text-white">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {isLoadingBills ? (
                  <tr>
                    <td colSpan={9} className="text-center py-10 text-muted-foreground">
                      <div className="flex flex-col items-center gap-2">
                        <RefreshCw className="w-6 h-6 animate-spin text-primary" />
                        <span>Loading labour bills for {session.department}...</span>
                      </div>
                    </td>
                  </tr>
                ) : filteredBills.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="text-center py-12 text-muted-foreground">
                      <div className="flex flex-col items-center gap-2">
                        <FileText className="w-8 h-8 text-muted-foreground/40" />
                        <span className="font-semibold text-foreground">No labour bills found for {session.department}</span>
                        <p className="text-xs max-w-sm">
                          Click <b className="text-foreground">"+ Add Labour Bill"</b> to open the dedicated Labour Billing creation page.
                        </p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  filteredBills.map((b) => (
                    <tr key={b.id} className="hover:bg-muted/30 transition-colors">
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => setSelectedBill(b)}
                          className="font-mono font-bold text-primary hover:underline flex items-center gap-1 cursor-pointer"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          {b.bill_no}
                        </button>
                      </td>

                      <td className="px-3 py-3 text-muted-foreground font-mono">
                        {b.bill_date}
                      </td>

                      <td className="px-3 py-3 font-semibold text-foreground">
                        {b.subcontractor_name}
                      </td>

                      <td className="px-3 py-3 text-muted-foreground">
                        <Badge variant="outline" className="text-[10px] font-normal">
                          {b.department}
                        </Badge>
                      </td>

                      <td className="px-3 py-3 font-mono text-muted-foreground">
                        {b.work_order_no || "—"}
                      </td>

                      <td className="px-3 py-3 font-mono text-muted-foreground">
                        {b.billing_period_start} to {b.billing_period_end}
                      </td>

                      <td className="px-3 py-3 font-mono font-bold text-right text-foreground">
                        ₹ {b.grand_total.toLocaleString("en-IN")}
                      </td>

                      <td className="px-3 py-3 text-center">
                        <Badge
                          variant="outline"
                          className={cn(
                            "text-[10px] font-semibold",
                            b.status === "Approved" || b.status === "Paid"
                              ? "bg-emerald-500/10 text-emerald-600 border-emerald-500/30"
                              : b.status === "Pending Accounts Approval"
                              ? "bg-blue-500/10 text-blue-600 border-blue-500/30"
                              : b.status === "Pending HR Approval"
                              ? "bg-amber-500/10 text-amber-600 border-amber-500/30"
                              : b.status === "Rejected"
                              ? "bg-rose-500/10 text-rose-600 border-rose-500/30"
                              : "bg-slate-500/10 text-slate-600 border-slate-500/30"
                          )}
                        >
                          {b.status}
                        </Badge>
                      </td>

                      <td className="px-3 py-3 text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          {/* View in Excel Detailed Action */}
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => setExcelViewBill(b)}
                            title="View Detailed Bill in Excel & Download"
                            className="h-7 w-7 text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 cursor-pointer"
                          >
                            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                          </Button>

                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => setSelectedBill(b)}
                            title={readOnly ? "View & Download Bill" : "Open & Edit Bill"}
                            className="h-7 w-7 text-primary hover:bg-primary/10 cursor-pointer"
                          >
                            {readOnly ? <Eye className="w-3.5 h-3.5" /> : <Edit3 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />}
                          </Button>

                          {!readOnly && (
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => handleDeleteBill(b.id, b.bill_no)}
                              title="Delete Bill"
                              className="h-7 w-7 text-rose-500 hover:bg-rose-50 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5 text-red-600 dark:text-red-400" />
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* Detailed Labour Bill Statement Modal (Excel View & Download) */}
      <NmrLabourBillExcelModal
        bill={excelViewBill}
        isOpen={!!excelViewBill}
        onClose={() => setExcelViewBill(null)}
        onUpdateBill={(updated) => {
          setBills((prev) => prev.map((x) => (x.id === updated.id ? updated : x)));
          setExcelViewBill(updated);
        }}
      />
    </div>
  );
}
