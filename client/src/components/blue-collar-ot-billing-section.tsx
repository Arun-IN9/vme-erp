import React, { useState, useMemo, useEffect } from "react";
import { format, subDays, isValid } from "date-fns";
import { toast } from "sonner";
import {
  FileText, Plus, Search, RefreshCw, Trash2, Edit3,
  CheckCircle2, Clock, Lock, AlertCircle, Eye, Download, Check,
  ArrowLeft, Users, Calendar, Building2, ChevronRight, X, Send
} from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { getCompanySettings } from "@/lib/company-settings";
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
import { type NmrUserSession, matchesDepartment, PRESEEDED_NMR_DEPARTMENTS } from "@/lib/nmr-auth";
import { useDatabaseEmployees, type DatabaseEmployee, getCanonicalEmpCode, getDatabaseEmployee } from "@/lib/db-employees";
import { fetchVendorTransactions, fetchVendorEmployees } from "@/lib/attendance-api";
import { isDesignatedPunchForEmployee } from "@/lib/attendance-shift-calc";
import { cn } from "@/lib/utils";

interface BlueCollarOtBillingSectionProps {
  session: NmrUserSession;
  isHRorAdmin?: boolean;
  readOnly?: boolean;
  showApprovalActions?: boolean;
  hideAddBill?: boolean;
}

export function BlueCollarOtBillingSection({
  session,
  isHRorAdmin = false,
  readOnly = false,
  showApprovalActions = isHRorAdmin,
  hideAddBill = false,
}: BlueCollarOtBillingSectionProps) {
  const [viewMode, setViewMode] = useState<"list" | "create">("list");
  const [otBills, setOtBills] = useState<BlueCollarOtBill[]>([]);
  const [isLoadingBills, setIsLoadingBills] = useState(true);
  const [selectedBill, setSelectedBill] = useState<BlueCollarOtBill | null>(null);

  // Search & Filters
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedDeptFilter, setSelectedDeptFilter] = useState<string>(
    isHRorAdmin ? "All" : session.department
  );
  const [statusFilter, setStatusFilter] = useState("All");

  // Create Form State
  const [newEmpCode, setNewEmpCode] = useState("");
  const [newStartDate, setNewStartDate] = useState(format(subDays(new Date(), 30), "yyyy-MM-dd"));
  const [newEndDate, setNewEndDate] = useState(format(new Date(), "yyyy-MM-dd"));
  const [newBillDate, setNewBillDate] = useState(format(new Date(), "yyyy-MM-dd"));
  const [newInChargeName, setNewInChargeName] = useState(session.username || "Department In-Charge");
  const [otItems, setOtItems] = useState<BlueCollarOtBillItem[]>([]);
  const [isLoadingOtData, setIsLoadingOtData] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  // Load database employees
  const { data: dbEmployeesMap } = useDatabaseEmployees();

  // Load vendor employee master list
  const { data: vendorEmployeesResp } = useQuery({
    queryKey: ["vendor_employees_for_ot_billing"],
    queryFn: async () => fetchVendorEmployees(10000),
  });

  const empMap = useMemo(() => {
    const map = new Map<string, any>();
    if (vendorEmployeesResp?.data && Array.isArray(vendorEmployeesResp.data)) {
      vendorEmployeesResp.data.forEach((emp: any) => {
        const raw = String(emp.emp_code || emp.id || emp.code || "").trim().toUpperCase();
        if (raw) {
          map.set(raw, emp);
          if (!isNaN(Number(raw))) {
            map.set(String(parseInt(raw, 10)), emp);
            map.set(String(parseInt(raw, 10)).padStart(5, "0"), emp);
          }
        }
      });
    }
    return map;
  }, [vendorEmployeesResp?.data]);

  // Extract Rathinam / Blue Collar employees mapped to logged-in NMR department
  const blueCollarEmployeesForDept = useMemo(() => {
    const list: { emp_code: string; name: string; designation: string; department: string }[] = [];
    const seen = new Set<string>();

    const checkAndAdd = (code: string, name: string, designation: string, dept: string, contractor: string, category: string) => {
      const clean = String(code || "").trim();
      if (!clean) return;
      const norm = !isNaN(Number(clean)) ? String(parseInt(clean, 10)) : clean.toUpperCase();
      if (seen.has(norm)) return;

      const isRathinam =
        category.toLowerCase() === "rathinam" ||
        contractor.toLowerCase().includes("rathinam") ||
        dept.toLowerCase().includes("rathinam") ||
        (clean.startsWith("20") && clean.length >= 4);

      if (isRathinam && matchesDepartment(dept, session.department)) {
        seen.add(norm);
        list.push({
          emp_code: clean,
          name: name || clean,
          designation: designation || "Operator",
          department: dept || session.department,
        });
      }
    };

    if (dbEmployeesMap) {
      dbEmployeesMap.forEach((emp) => {
        checkAndAdd(
          emp.emp_id,
          emp.name,
          emp.designation || "",
          emp.department || "",
          emp.contractor || "",
          emp.sourceTable === "blue_collar_employees" ? "rathinam" : ""
        );
      });
    }

    if (vendorEmployeesResp?.data && Array.isArray(vendorEmployeesResp.data)) {
      vendorEmployeesResp.data.forEach((v: any) => {
        const c = String(v.emp_code || v.id || v.code || "").trim();
        const vName = (v.first_name || v.last_name)
          ? `${v.first_name || ""} ${v.last_name || ""}`.trim()
          : (v.name || v.full_name || v.nickname || c);
        const vDept = typeof v.department === "object" ? v.department?.dept_name || v.department?.name : v.department || v.dept_name || "";
        checkAndAdd(c, vName, v.designation || "", vDept, v.category || "", v.category || "");
      });
    }

    return list.sort((a, b) => a.emp_code.localeCompare(b.emp_code, undefined, { numeric: true }));
  }, [dbEmployeesMap, vendorEmployeesResp?.data, session.department]);

  // Preselect first employee when list is available
  useEffect(() => {
    if (blueCollarEmployeesForDept.length > 0 && !newEmpCode) {
      setNewEmpCode(blueCollarEmployeesForDept[0].emp_code);
    }
  }, [blueCollarEmployeesForDept, newEmpCode]);

  // Load OT Bills
  const loadBills = async () => {
    setIsLoadingBills(true);
    try {
      const deptFilter = isHRorAdmin && selectedDeptFilter === "All" ? undefined : (isHRorAdmin ? selectedDeptFilter : session.department);
      const data = await fetchBlueCollarOtBills(deptFilter);
      setOtBills(data);
    } catch (e) {
      toast.error("Failed to load Blue Collar OT bills");
    } finally {
      setIsLoadingBills(false);
    }
  };

  useEffect(() => {
    loadBills();
  }, [selectedDeptFilter, session.department]);

  // Selected employee metadata
  const selectedEmpMeta = useMemo(() => {
    return blueCollarEmployeesForDept.find((e) => e.emp_code === newEmpCode) || {
      emp_code: newEmpCode,
      name: newEmpCode || "—",
      designation: "Operator",
      department: session.department,
    };
  }, [blueCollarEmployeesForDept, newEmpCode, session.department]);

  // Fetch punches & OT records when employee or date range changes in Create mode
  useEffect(() => {
    if (viewMode !== "create" || !newEmpCode || !newStartDate || !newEndDate) return;

    let isMounted = true;
    setIsLoadingOtData(true);

    const loadEmpOtData = async () => {
      try {
        const qStartDT = `${newStartDate} 00:00:00`;
        const qEndDT = `${newEndDate} 23:59:59`;

        // 1. Fetch vendor transactions
        let txList: any[] = [];
        try {
          const resp = await fetchVendorTransactions({ startTime: qStartDT, endTime: qEndDT, pageSize: 5000 });
          txList = resp?.data || [];
        } catch (e) {}

        // 2. Fetch saved OT from blue_collar_employees_ot
        let savedOtList: any[] = [];
        try {
          savedOtList = await fetchBlueCollarOtRecords(session.department, newStartDate, newEndDate);
        } catch (e) {}

        const normTargetCode = !isNaN(Number(newEmpCode)) ? String(parseInt(newEmpCode, 10)) : newEmpCode.toUpperCase();

        // Group transactions for this employee
        const punches: any[] = [];
        txList.forEach((tx: any) => {
          const rawCode = String(tx.emp_code || "").trim();
          const canonical = getCanonicalEmpCode(rawCode, dbEmployeesMap);
          const norm = !isNaN(Number(canonical)) ? String(parseInt(canonical, 10)) : canonical.toUpperCase();

          const dbEmp = getDatabaseEmployee(dbEmployeesMap, canonical || rawCode);
          if (norm === normTargetCode && tx.punch_time && isDesignatedPunchForEmployee(tx, dbEmp).isEligible) {
            const dateObj = new Date(tx.punch_time);
            if (!isNaN(dateObj.getTime())) {
              punches.push({
                time: dateObj,
                state: String(tx.punch_state ?? ""),
              });
            }
          }
        });

        punches.sort((a, b) => a.time.getTime() - b.time.getTime());

        // Group punches by day
        const punchesByDate = new Map<string, Date[]>();
        punches.forEach((p) => {
          const dStr = format(p.time, "yyyy-MM-dd");
          if (dStr >= newStartDate && dStr <= newEndDate) {
            if (!punchesByDate.has(dStr)) punchesByDate.set(dStr, []);
            punchesByDate.get(dStr)!.push(p.time);
          }
        });

        // Generate all dates in range
        const items: BlueCollarOtBillItem[] = [];
        const start = new Date(newStartDate);
        const end = new Date(newEndDate);

        for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
          const dStr = format(d, "yyyy-MM-dd");
          const formattedDate = format(d, "dd/MM/yyyy");
          const dayPunches = punchesByDate.get(dStr) || [];

          let inTimeStr = "—";
          let outTimeStr = "—";
          let deptInTimeStr = "—";
          let deptOutTimeStr = "—";
          let workHrsStr = "—";
          let calculatedOt = 0;

          if (dayPunches.length >= 2) {
            const firstIn = dayPunches[0];
            const lastOut = dayPunches[dayPunches.length - 1];
            inTimeStr = format(firstIn, "hh:mm a");
            outTimeStr = format(lastOut, "hh:mm a");

            if (lastOut.getTime() > firstIn.getTime()) {
              const ms = lastOut.getTime() - firstIn.getTime();
              const hrs = Math.floor(ms / (1000 * 60 * 60));
              const mins = Math.floor((ms % (1000 * 60 * 60)) / (1000 * 60));
              workHrsStr = `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}`;
            }
          } else if (dayPunches.length === 1) {
            inTimeStr = format(dayPunches[0], "hh:mm a");
          }

          // Check strictly if previously saved in Time Entry & Log (blue_collar_employees_ot)
          const savedRow = savedOtList.find((r) => {
            const rNorm = !isNaN(Number(r.emp_code)) ? String(parseInt(r.emp_code, 10)) : String(r.emp_code || "").trim().toUpperCase();
            return (
              (rNorm === normTargetCode ||
                String(r.emp_code || "").trim().toUpperCase() === String(newEmpCode).trim().toUpperCase()) &&
              r.attendance_date === dStr
            );
          });

          if (savedRow) {
            if (savedRow.check_in && savedRow.check_in !== "—") {
              const parts = savedRow.check_in.split(" ");
              inTimeStr = parts[1] ? `${parts[1]} ${parts[2] || ""}`.trim() : savedRow.check_in;
            }
            if (savedRow.check_out && savedRow.check_out !== "—") {
              const parts = savedRow.check_out.split(" ");
              outTimeStr = parts[1] ? `${parts[1]} ${parts[2] || ""}`.trim() : savedRow.check_out;
            }
            if (savedRow.dept_in_time && savedRow.dept_in_time !== "—") {
              deptInTimeStr = savedRow.dept_in_time;
            }
            if (savedRow.dept_out_time && savedRow.dept_out_time !== "—") {
              deptOutTimeStr = savedRow.dept_out_time;
            }
            if (savedRow.work_hours && savedRow.work_hours !== "—") {
              workHrsStr = savedRow.work_hours;
            }
            if (savedRow.ot_hours !== undefined) {
              calculatedOt = Math.floor(Number(savedRow.ot_hours) || 0);
            }
          }

          // Include row in the form
          items.push({
            date: formattedDate,
            in_time: inTimeStr,
            out_time: outTimeStr,
            dept_in_time: deptInTimeStr,
            dept_out_time: deptOutTimeStr,
            work_hours: workHrsStr,
            ot_hours: calculatedOt,
            reason:
              savedRow?.reason !== undefined && savedRow?.reason !== null && String(savedRow.reason).trim() !== ""
                ? String(savedRow.reason).trim()
                : "",
          });
        }

        if (isMounted) {
          setOtItems(items);
        }
      } catch (err) {
        console.error("Error loading employee OT records:", err);
      } finally {
        if (isMounted) setIsLoadingOtData(false);
      }
    };

    loadEmpOtData();

    return () => {
      isMounted = false;
    };
  }, [viewMode, newEmpCode, newStartDate, newEndDate, session.department]);

  // Total OT Hours
  const totalOtHoursSum = useMemo(() => {
    return Math.floor(otItems.reduce((acc, item) => acc + (Number(item.ot_hours) || 0), 0));
  }, [otItems]);

  const handleOtHoursChange = (index: number, val: number) => {
    setOtItems((prev) => {
      const updated = [...prev];
      updated[index] = { ...updated[index], ot_hours: Math.floor(Math.max(0, val)) };
      return updated;
    });
  };

  const handleReasonChange = (index: number, val: string) => {
    setOtItems((prev) => {
      const updated = [...prev];
      updated[index] = { ...updated[index], reason: val };
      return updated;
    });
  };

  // Generate & Preview OT Bill
  const handleGeneratePreview = () => {
    if (!newEmpCode) {
      toast.error("Please select an employee");
      return;
    }

    const billNo = generateNextOtBillNumber(session.department);
    const draftBill: BlueCollarOtBill = {
      bill_number: billNo,
      bill_date: newBillDate,
      emp_code: selectedEmpMeta.emp_code,
      emp_name: selectedEmpMeta.name,
      contractor: "Rathinam",
      department: selectedEmpMeta.department || session.department,
      designation: selectedEmpMeta.designation || "Operator",
      in_charge_name: newInChargeName,
      start_date: newStartDate,
      end_date: newEndDate,
      total_ot_hours: Math.floor(totalOtHoursSum),
      items: otItems,
      status: "Draft",
    };

    setSelectedBill(draftBill);
  };

  // Save Bill
  const handleSaveOtBill = async (billToSave: BlueCollarOtBill) => {
    setIsSaving(true);
    try {
      const res = await saveBlueCollarOtBill(billToSave);
      if (res.success && res.data) {
        toast.success(`OT Bill ${res.data.bill_number} saved successfully!`);
        setSelectedBill(res.data);
        await loadBills();
      } else {
        toast.error(res.error || "Failed to save OT bill");
      }
    } catch (err: any) {
      toast.error(err.message || "Failed to save OT bill");
    } finally {
      setIsSaving(false);
    }
  };

  // Send to HR
  const handleSendToHr = async (bill: BlueCollarOtBill) => {
    try {
      let currentBill = bill;
      if (!bill.id || bill.id.startsWith("local_")) {
        const saveRes = await saveBlueCollarOtBill({ ...bill, status: "Pending HR Approval" });
        if (saveRes.success && saveRes.data) currentBill = saveRes.data;
      } else {
        await updateBlueCollarOtBillStatus(bill.id, "Pending HR Approval");
        currentBill = { ...bill, status: "Pending HR Approval" };
      }

      toast.success(`OT Bill ${currentBill.bill_number} submitted to HR for Approval!`);
      setSelectedBill(currentBill);
      await loadBills();
    } catch (e) {
      toast.error("Failed to submit bill to HR");
    }
  };

  // Approve / Reject
  const handleUpdateStatus = async (billId: string, status: "Approved" | "Rejected") => {
    try {
      await updateBlueCollarOtBillStatus(billId, status);
      toast.success(`OT Bill status updated to ${status}!`);
      if (selectedBill && selectedBill.id === billId) {
        setSelectedBill({ ...selectedBill, status });
      }
      await loadBills();
    } catch (e) {
      toast.error("Failed to update bill status");
    }
  };

  // Delete Bill
  const handleDeleteBill = async (billId: string, billNo: string) => {
    if (confirm(`Are you sure you want to delete OT Bill ${billNo}?`)) {
      await deleteBlueCollarOtBill(billId);
      toast.success(`OT Bill ${billNo} deleted`);
      loadBills();
    }
  };

  // Filtered bills list
  const filteredOtBills = useMemo(() => {
    let list = otBills;
    if (searchTerm.trim()) {
      const term = searchTerm.toLowerCase().trim();
      list = list.filter(
        (b) =>
          b.bill_number.toLowerCase().includes(term) ||
          b.emp_code.toLowerCase().includes(term) ||
          b.emp_name.toLowerCase().includes(term) ||
          b.department.toLowerCase().includes(term)
      );
    }
    if (statusFilter !== "All") {
      list = list.filter((b) => b.status === statusFilter);
    }
    return list;
  }, [otBills, searchTerm, statusFilter]);

  // Statistics
  const stats = useMemo(() => {
    const totalBills = otBills.length;
    const totalOtHrs = otBills.reduce((acc, b) => acc + (Number(b.total_ot_hours) || 0), 0);
    const approvedCount = otBills.filter((b) => b.status === "Approved").length;
    const pendingCount = otBills.filter((b) => b.status === "Pending HR Approval" || b.status === "Draft").length;
    return {
      totalBills,
      totalOtHrs: Number(totalOtHrs.toFixed(1)),
      approvedCount,
      pendingCount,
    };
  }, [otBills]);

  // ── Render Full Over Time Request Form Preview/Edit View ─────────────────────
  if (selectedBill) {
    return (
      <div className="space-y-6 animate-in fade-in max-w-4xl mx-auto pb-12">
        {/* Navigation & Action Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-card border border-border p-4 rounded-xl shadow-xs">
          <div className="flex items-center gap-3">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setSelectedBill(null);
                loadBills();
              }}
              className="gap-1.5 text-xs h-9 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" /> Back to OT Bills
            </Button>
            <div>
              <h2 className="text-base font-bold tracking-tight text-foreground flex items-center gap-2">
                <FileText className="w-4 h-4 text-primary" /> {selectedBill.bill_number}
                <Badge
                  variant="outline"
                  className={cn(
                    "text-[11px] font-semibold",
                    selectedBill.status === "Approved"
                      ? "bg-emerald-500/10 text-emerald-600 border-emerald-500/30"
                      : selectedBill.status === "Pending HR Approval"
                      ? "bg-amber-500/10 text-amber-600 border-amber-500/30"
                      : selectedBill.status === "Rejected"
                      ? "bg-rose-500/10 text-rose-600 border-rose-500/30"
                      : "bg-slate-500/10 text-slate-600 border-slate-500/30"
                  )}
                >
                  {selectedBill.status}
                </Badge>
              </h2>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => exportOtRequestFormPdf(selectedBill)}
              className="gap-1.5 text-xs h-9 font-semibold text-primary border-primary/30 hover:bg-primary/5 cursor-pointer"
            >
              <Download className="w-4 h-4" /> Download as PDF
            </Button>

            {!readOnly && (
              <Button
                variant="outline"
                size="sm"
                disabled={isSaving}
                onClick={() => handleSaveOtBill(selectedBill)}
                className="gap-1.5 text-xs h-9 font-semibold cursor-pointer"
              >
                {isSaving ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                Save
              </Button>
            )}

            {!readOnly && selectedBill.status === "Draft" && (
              <Button
                size="sm"
                onClick={() => handleSendToHr(selectedBill)}
                className="gap-1.5 text-xs h-9 font-bold bg-amber-600 hover:bg-amber-700 text-white shadow-xs cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" /> Send Request to HR
              </Button>
            )}

            {showApprovalActions && selectedBill.status === "Pending HR Approval" && (
              <>
                <Button
                  size="sm"
                  onClick={() => selectedBill.id && handleUpdateStatus(selectedBill.id, "Approved")}
                  className="gap-1.5 text-xs h-9 font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" /> Approve OT Bill
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => selectedBill.id && handleUpdateStatus(selectedBill.id, "Rejected")}
                  className="gap-1.5 text-xs h-9 font-bold text-rose-600 border-rose-200 hover:bg-rose-50 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" /> Reject
                </Button>
              </>
            )}
          </div>
        </div>

        {/* Printable Physical Document Preview Container */}
        <div className="bg-white text-black p-6 sm:p-10 rounded-xl shadow-lg border border-border/80 font-sans overflow-x-auto">
          {/* Document Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b-2 border-black pb-3">
            <div className="flex items-center gap-3 shrink-0">
              {getCompanySettings()?.logo_url ? (
                <img src={getCompanySettings()!.logo_url} alt={getCompanySettings()?.company_name || "Logo"} className="h-12 w-auto object-contain" />
              ) : null}
              <div className="text-[11px] leading-tight text-neutral-800">
                <div className="font-black text-xs text-black uppercase tracking-wide">{getCompanySettings()?.company_name || ""}</div>
                <div>{[getCompanySettings()?.reg_address_line1, getCompanySettings()?.reg_address_line2].filter(Boolean).join(", ")}</div>
                <div>{[getCompanySettings()?.reg_city, getCompanySettings()?.reg_pincode].filter(Boolean).join(" ")}</div>
                <div>{getCompanySettings()?.reg_state || ""}</div>
              </div>
            </div>
            <div className="text-left sm:text-right">
              <h1 className="text-base sm:text-lg font-black tracking-wide uppercase">Over Time Request Form</h1>
              <div className="text-xs font-mono font-bold text-neutral-600">{selectedBill.bill_number}</div>
            </div>
          </div>

          {/* Header Metadata Grid */}
          <div className="border border-black border-t-0 text-xs">
            <div className="grid grid-cols-2 sm:grid-cols-4 border-b border-black">
              <div className="p-2.5 font-bold border-r border-black bg-neutral-100/50">Employee Name:</div>
              <div className="p-2.5 border-r border-black font-semibold">{selectedBill.emp_name}</div>
              <div className="p-2.5 font-bold border-r border-black bg-neutral-100/50">Employee ID:</div>
              <div className="p-2.5 font-mono font-bold">{selectedBill.emp_code}</div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 border-b border-black">
              <div className="p-2.5 font-bold border-r border-black bg-neutral-100/50">Department:</div>
              <div className="p-2.5 border-r border-black font-semibold">{selectedBill.department}</div>
              <div className="p-2.5 font-bold border-r border-black bg-neutral-100/50">Designation:</div>
              <div className="p-2.5 font-semibold">{selectedBill.designation}</div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4">
              <div className="p-2.5 font-bold border-r border-black bg-neutral-100/50">Department In-Charge:</div>
              <div className="p-2.5 border-r border-black font-semibold">{selectedBill.in_charge_name}</div>
              <div className="p-2.5 font-bold border-r border-black bg-neutral-100/50">Bill Range:</div>
              <div className="p-2.5 font-semibold font-mono">{selectedBill.start_date} to {selectedBill.end_date}</div>
            </div>
          </div>

          {/* Line Items Table */}
          <div className="mt-4 border border-black overflow-x-auto text-xs">
            <table className="w-full text-center border-collapse">
              <thead>
                <tr className="border-b border-black font-bold bg-neutral-100/60">
                  <th className="p-2 border-r border-black w-24">Date</th>
                  <th className="p-2 border-r border-black w-24">In Time</th>
                  <th className="p-2 border-r border-black w-24">Out Time</th>
                  <th className="p-2 border-r border-black w-20">W. Hours</th>
                  <th className="p-2 border-r border-black w-24 bg-primary/5 text-primary">OT Start</th>
                  <th className="p-2 border-r border-black w-24 bg-primary/5 text-primary">OT End</th>
                  <th className="p-2 border-r border-black w-20 bg-amber-50">OT Hours</th>
                  <th className="p-2 text-left pl-3">Reason for OT</th>
                </tr>
              </thead>
              <tbody>
                {selectedBill.items.map((item, idx) => (
                  <tr key={idx} className="border-b border-black/70 hover:bg-neutral-50/50">
                    <td className="p-2 border-r border-black font-mono">{item.date}</td>
                    <td className="p-2 border-r border-black font-mono text-[11px]">{item.in_time}</td>
                    <td className="p-2 border-r border-black font-mono text-[11px]">{item.out_time}</td>
                    <td className="p-2 border-r border-black font-mono">{item.work_hours}</td>
                    <td className="p-2 border-r border-black font-mono text-[11px] font-semibold text-primary bg-primary/5">{item.dept_in_time || "—"}</td>
                    <td className="p-2 border-r border-black font-mono text-[11px] font-semibold text-primary bg-primary/5">{item.dept_out_time || "—"}</td>
                    <td className="p-2 border-r border-black font-mono font-bold bg-amber-50/50">
                      {item.ot_hours ? Math.floor(Number(item.ot_hours)) : 0}
                    </td>
                    <td className="p-2 text-left pl-3 font-medium text-neutral-700">
                      {item.reason || "—"}
                    </td>
                  </tr>
                ))}

                {/* Total Row */}
                <tr className="font-bold bg-neutral-100/80 border-t-2 border-black">
                  <td colSpan={6} className="p-2.5 text-center uppercase tracking-wider border-r border-black font-black">
                    Total
                  </td>
                  <td className="p-2.5 text-center font-mono font-black text-sm border-r border-black bg-amber-100/80">
                    {Math.floor(Number(selectedBill.total_ot_hours || 0))}
                  </td>
                  <td className="p-2.5 text-left pl-3 text-neutral-500 italic text-[11px]">
                    Total Overtime Hours Request
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Signatures Section */}
          <div className="grid grid-cols-3 gap-6 pt-16 text-center text-xs font-bold text-neutral-800">
            <div>
              <div className="border-t border-black pt-2">Employee Signature</div>
            </div>
            <div>
              <div className="border-t border-black pt-2">In-Charge Signature</div>
            </div>
            <div>
              <div className="border-t border-black pt-2">HR Signature</div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ── Render Create New OT Bill View ─────────────────────────────────────────
  if (viewMode === "create") {
    return (
      <div className="space-y-6 animate-in fade-in max-w-5xl mx-auto pb-12">
        {/* Top Navigation Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-card border border-border p-4 rounded-xl shadow-xs">
          <div className="flex items-center gap-3">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setViewMode("list")}
              className="gap-1.5 text-xs h-9 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" /> Back to OT Bills List
            </Button>
            <div>
              <h2 className="text-base font-bold tracking-tight text-foreground flex items-center gap-2">
                <FileText className="w-4 h-4 text-primary" /> Create New OT Bill
                <Badge variant="outline" className="bg-primary/10 text-primary border-primary/30 text-[11px]">
                  {session.department}
                </Badge>
              </h2>
              <p className="text-xs text-muted-foreground">
                Select a Blue Collar employee and date range to auto-load biometric hours and generate an Over Time Request Form.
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
              disabled={isLoadingOtData || !newEmpCode}
              onClick={handleGeneratePreview}
              className="gap-1.5 text-xs font-semibold bg-primary hover:bg-primary/90 text-primary-foreground h-9 shadow-xs cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5" /> Generate & Preview OT Bill
            </Button>
          </div>
        </div>

        {/* Controls Card */}
        <Card className="p-5 bg-card border-border shadow-xs space-y-4">
          <div className="border-b border-border pb-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              1. Overtime Request Details
            </h3>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            {/* NMR Department */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Department</Label>
              <div className="h-9 px-3 bg-muted/60 border border-border rounded flex items-center justify-between text-xs">
                <span className="font-semibold text-foreground">{session.department}</span>
                <Lock className="w-3.5 h-3.5 text-muted-foreground" />
              </div>
            </div>

            {/* Blue Collar Employee Dropdown */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Employee *</Label>
              <Select value={newEmpCode} onValueChange={setNewEmpCode}>
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Select Employee" />
                </SelectTrigger>
                <SelectContent>
                  {blueCollarEmployeesForDept.map((emp) => (
                    <SelectItem key={emp.emp_code} value={emp.emp_code}>
                      <span className="font-mono font-semibold">{emp.emp_code}</span> - {emp.name} ({emp.designation})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Billing Period Start */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Bill Date Range (Start) *</Label>
              <Input
                type="date"
                value={newStartDate}
                onChange={(e) => setNewStartDate(e.target.value)}
                className="h-9 text-xs font-mono"
              />
            </div>

            {/* Billing Period End */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Bill Date Range (End) *</Label>
              <Input
                type="date"
                value={newEndDate}
                onChange={(e) => setNewEndDate(e.target.value)}
                className="h-9 text-xs font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
            {/* Department In-Charge */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Department In-Charge Name *</Label>
              <Input
                value={newInChargeName}
                onChange={(e) => setNewInChargeName(e.target.value)}
                placeholder="Enter In-Charge Name"
                className="h-9 text-xs"
              />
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
          </div>
        </Card>

        {/* Daily Punches & OT Hours Table */}
        <Card className="p-5 bg-card border-border shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-border pb-3">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                2. Biometric Working Records & OT Hours ({selectedEmpMeta.name})
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                Punches and hours pulled from biometrics and saved attendance records.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Badge variant="outline" className="bg-amber-500/10 text-amber-700 border-amber-500/30 text-xs font-bold font-mono">
                Total OT: {Math.floor(totalOtHoursSum)} Hrs
              </Badge>
            </div>
          </div>

          <div className="border border-border rounded-xl overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-muted/80 text-muted-foreground font-semibold border-b border-border uppercase tracking-wider">
                <tr>
                  <th className="px-3 py-2.5">Date</th>
                  <th className="px-3 py-2.5 text-center">In Time</th>
                  <th className="px-3 py-2.5 text-center">Out Time</th>
                  <th className="px-3 py-2.5 text-center">W. Hours</th>
                  <th className="px-3 py-2.5 text-center bg-primary/5 text-primary min-w-[100px]">OT Start Time</th>
                  <th className="px-3 py-2.5 text-center bg-primary/5 text-primary min-w-[100px]">OT End Time</th>
                  <th className="px-3 py-2.5 text-center bg-amber-500/10 text-amber-700 dark:text-amber-400 font-bold min-w-[100px]">
                    OT Hours
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {isLoadingOtData ? (
                  <tr>
                    <td colSpan={7} className="text-center py-10 text-muted-foreground">
                      <div className="flex flex-col items-center gap-2">
                        <RefreshCw className="w-6 h-6 animate-spin text-primary" />
                        <span>Loading biometric punches and OT hours for {selectedEmpMeta.name}...</span>
                      </div>
                    </td>
                  </tr>
                ) : otItems.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="text-center py-10 text-muted-foreground">
                      <span>No attendance records found for this period.</span>
                    </td>
                  </tr>
                ) : (
                  otItems.map((item, idx) => (
                    <tr key={idx} className="hover:bg-muted/30 transition-colors">
                      <td className="px-3 py-2.5 font-mono font-semibold text-foreground">
                        {item.date}
                      </td>
                      <td className="px-3 py-2.5 text-center font-mono text-muted-foreground">
                        {item.in_time}
                      </td>
                      <td className="px-3 py-2.5 text-center font-mono text-muted-foreground">
                        {item.out_time}
                      </td>
                      <td className="px-3 py-2.5 text-center font-mono font-semibold text-foreground">
                        {item.work_hours}
                      </td>
                      <td className="px-3 py-2.5 text-center font-mono text-primary font-medium bg-primary/5">
                        {item.dept_in_time || "—"}
                      </td>
                      <td className="px-3 py-2.5 text-center font-mono text-primary font-medium bg-primary/5">
                        {item.dept_out_time || "—"}
                      </td>
                      <td className="px-3 py-2.5 text-center bg-amber-500/5 font-mono font-bold text-amber-700 dark:text-amber-400">
                        {Math.floor(Number(item.ot_hours || 0))}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-border">
            <span className="text-xs text-muted-foreground font-medium">
              Calculated Total Overtime: <b className="text-foreground font-mono text-sm">{Math.floor(totalOtHoursSum)} Hours</b>
            </span>
            <Button
              size="sm"
              disabled={isLoadingOtData || !newEmpCode}
              onClick={handleGeneratePreview}
              className="gap-1.5 text-xs font-bold bg-primary hover:bg-primary/90 text-primary-foreground h-9 shadow-xs cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5" /> Generate & Preview OT Bill
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  // ── Render Standard List View ───────────────────────────────────────────────
  return (
    <div className="space-y-6 animate-in fade-in">
      {/* Top 4 KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
        <Card className="p-4 bg-card border-border flex items-center justify-between">
          <div>
            <p className="text-xs text-muted-foreground font-medium uppercase">Total Bills</p>
            <p className="text-2xl font-bold text-foreground font-mono">{stats.totalBills}</p>
          </div>
          <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center text-primary">
            <FileText className="w-5 h-5" />
          </div>
        </Card>

        <Card className="p-4 bg-card border-border flex items-center justify-between">
          <div>
            <p className="text-xs text-muted-foreground font-medium uppercase">Total OT hrs</p>
            <p className="text-2xl font-bold text-amber-600 font-mono">
              {stats.totalOtHrs} <span className="text-sm font-normal text-muted-foreground">hrs</span>
            </p>
          </div>
          <div className="w-10 h-10 rounded-full bg-amber-500/10 flex items-center justify-center text-amber-600">
            <Clock className="w-5 h-5" />
          </div>
        </Card>

        <Card className="p-4 bg-card border-border flex items-center justify-between">
          <div>
            <p className="text-xs text-muted-foreground font-medium uppercase">Approved</p>
            <p className="text-2xl font-bold text-emerald-600 font-mono">{stats.approvedCount}</p>
          </div>
          <div className="w-10 h-10 rounded-full bg-emerald-500/10 flex items-center justify-center text-emerald-600">
            <CheckCircle2 className="w-5 h-5" />
          </div>
        </Card>

        <Card className="p-4 bg-card border-border flex items-center justify-between">
          <div>
            <p className="text-xs text-muted-foreground font-medium uppercase">Pending</p>
            <p className="text-2xl font-bold text-amber-500 font-mono">{stats.pendingCount}</p>
          </div>
          <div className="w-10 h-10 rounded-full bg-amber-500/10 flex items-center justify-center text-amber-500">
            <Clock className="w-5 h-5" />
          </div>
        </Card>
      </div>

      {/* Toolbar */}
      <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
        <div className="flex flex-wrap items-center gap-2">
          {!readOnly && !hideAddBill && (
            <Button
              onClick={() => setViewMode("create")}
              size="sm"
              className="gap-1.5 text-xs font-semibold bg-primary hover:bg-primary/90 text-primary-foreground shadow-xs cursor-pointer h-9"
            >
              <Plus className="w-4 h-4" /> Add OT Bill
            </Button>
          )}

          <div className="relative w-64">
            <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              placeholder="Search Bill No, Emp Code, Name..."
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
              <SelectItem value="Approved">Approved</SelectItem>
              <SelectItem value="Rejected">Rejected</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Table */}
      <div className="border border-border rounded-xl overflow-x-auto bg-card shadow-xs">
        <table className="w-full text-xs text-left">
          <thead className="bg-muted/80 text-muted-foreground font-semibold border-b border-border uppercase tracking-wider">
            <tr>
              <th className="px-4 py-3">Bill Number</th>
              <th className="px-3 py-3">Bill Date</th>
              <th className="px-3 py-3">Employee</th>
              <th className="px-3 py-3">Department</th>
              <th className="px-3 py-3">Billing Period</th>
              <th className="px-3 py-3 text-center">OT Hrs</th>
              <th className="px-3 py-3 text-center">Status</th>
              <th className="px-3 py-3 text-center">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {isLoadingBills ? (
              <tr>
                <td colSpan={8} className="text-center py-10 text-muted-foreground">
                  <div className="flex flex-col items-center gap-2">
                    <RefreshCw className="w-6 h-6 animate-spin text-primary" />
                    <span>Loading Blue Collar OT bills for {session.department}...</span>
                  </div>
                </td>
              </tr>
            ) : filteredOtBills.length === 0 ? (
              <tr>
                <td colSpan={8} className="text-center py-12 text-muted-foreground">
                  <div className="flex flex-col items-center gap-2">
                    <FileText className="w-8 h-8 text-muted-foreground/40" />
                    <span className="font-semibold text-foreground">No Blue Collar OT bills found for {session.department}</span>
                    {!hideAddBill ? (
                      <p className="text-xs max-w-sm">
                        Click <b className="text-foreground">"+ Add OT Bill"</b> to generate an official Over Time Request Form.
                      </p>
                    ) : (
                      <p className="text-xs max-w-sm">
                        No Over Time Request Forms have been submitted yet.
                      </p>
                    )}
                  </div>
                </td>
              </tr>
            ) : (
              filteredOtBills.map((b) => (
                <tr key={b.id} className="hover:bg-muted/30 transition-colors">
                  {/* Bill Number */}
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => setSelectedBill(b)}
                      className="font-mono font-bold text-primary hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      {b.bill_number}
                    </button>
                  </td>

                  {/* Bill Date */}
                  <td className="px-3 py-3 text-muted-foreground font-mono">
                    {b.bill_date}
                  </td>

                  {/* Employee */}
                  <td className="px-3 py-3 font-medium text-foreground">
                    <span className="font-mono font-semibold text-primary">{b.emp_code}</span> - {b.emp_name}
                  </td>

                  {/* Department */}
                  <td className="px-3 py-3 text-muted-foreground">
                    <Badge variant="outline" className="text-[10px] font-normal">
                      {b.department}
                    </Badge>
                  </td>

                  {/* Billing Period */}
                  {/* OT Start */}
                  <td className="px-3 py-3 font-mono text-muted-foreground text-[11px]">
                    {b.start_date}
                  </td>

                  {/* OT End */}
                  <td className="px-3 py-3 font-mono text-muted-foreground text-[11px]">
                    {b.end_date}
                  </td>

                  {/* OT Hrs */}
                  <td className="px-4 py-3 font-mono font-bold text-amber-700 dark:text-amber-400">
                    {Math.floor(Number(b.total_ot_hours || 0))} hrs
                  </td>

                  {/* Status */}
                  <td className="px-3 py-3 text-center">
                    <Badge
                      variant="outline"
                      className={cn(
                        "text-[10px] font-semibold",
                        b.status === "Approved"
                          ? "bg-emerald-500/10 text-emerald-600 border-emerald-500/30"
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

                  {/* Action */}
                  <td className="px-3 py-3 text-center">
                    <div className="flex items-center justify-center gap-1.5">
                      {/* Send Request to HR button for Draft */}
                      {b.status === "Draft" && !readOnly && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleSendToHr(b)}
                          className="h-7 text-[11px] font-semibold gap-1 text-amber-600 border-amber-300 hover:bg-amber-50 cursor-pointer"
                        >
                          <Send className="w-3 h-3" /> Send to HR
                        </Button>
                      )}

                      {/* HR Quick Approve & Reject in Table */}
                      {showApprovalActions && b.status === "Pending HR Approval" && (
                        <>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => b.id && handleUpdateStatus(b.id, "Approved")}
                            className="h-7 text-[11px] font-semibold gap-1 text-emerald-600 border-emerald-300 hover:bg-emerald-50 cursor-pointer"
                          >
                            <Check className="w-3 h-3" /> Approve
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => b.id && handleUpdateStatus(b.id, "Rejected")}
                            className="h-7 text-[11px] font-semibold gap-1 text-rose-600 border-rose-300 hover:bg-rose-50 cursor-pointer"
                          >
                            <X className="w-3 h-3" /> Reject
                          </Button>
                        </>
                      )}

                      {/* View button */}
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => setSelectedBill(b)}
                        title="View & Edit Over Time Form"
                        className="h-7 w-7 text-primary hover:bg-primary/10 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </Button>

                      {/* Download PDF */}
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => exportOtRequestFormPdf(b)}
                        title="Download as PDF"
                        className="h-7 w-7 text-muted-foreground hover:bg-muted cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </Button>

                      {/* Delete */}
                      {!readOnly && (
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => b.id && handleDeleteBill(b.id, b.bill_number)}
                          title="Delete OT Bill"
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
    </div>
  );
}
