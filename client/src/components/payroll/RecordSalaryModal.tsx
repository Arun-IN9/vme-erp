import { useState, useEffect, useMemo, useRef } from "react";
import { useMutation, useQueryClient, useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
  DialogFooter, DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Calculator, IndianRupee, Loader2, CalendarDays, Check, X, Send, Clock, AlertCircle } from "lucide-react";
import { fmtINR, MONTHS } from "@/lib/hr-utils";
import { fetchVendorTransactions } from "@/lib/attendance-api";
import { AttendanceBreakdownModal, useAttendanceBreakdown } from "@/components/payroll/AttendanceBreakdownModal";
import { useCompanyHolidays, createHolidayMap } from "@/lib/holidays";

interface RecordSalaryModalProps {
  isOpen: boolean;
  onClose: () => void;
  employee: any;
  salaryRecord: any | null;
  month: number;
  year: number;
  onSuccess: () => void;
  isAccountsView?: boolean;
}

const isUuid = (str: string | undefined): boolean => {
  if (!str) return false;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str);
};

export function RecordSalaryModal({
  isOpen, onClose, employee, salaryRecord, month, year, onSuccess, isAccountsView = false,
}: RecordSalaryModalProps) {
  const queryClient = useQueryClient();
  const isVME = employee?.category ? employee.category === "staff" : (salaryRecord?.employee_type === "staff");

  const { data: companyHolidays = [] } = useCompanyHolidays();
  const holidayMap = useMemo(() => createHolidayMap(companyHolidays), [companyHolidays]);

  // Fetch active salary structure for this employee from vme_staff or blue_collar_employees (with fallback)
  const { data: salaryStructure, isLoading: loadingStruct } = useQuery({
    queryKey: ["salary_structure_vme_staff", employee?.id, employee?.emp_code],
    enabled: !!(employee?.id || employee?.emp_code) && isOpen,
    queryFn: async () => {
      const empCode = String(employee?.emp_code || employee?.id || "").trim();
      const unpadded = !isNaN(Number(empCode)) ? String(parseInt(empCode, 10)) : empCode;
      const padded = !isNaN(Number(empCode)) ? String(parseInt(empCode, 10)).padStart(5, '0') : empCode;

      // 1. Check vme_staff for staff salary structure
      const { data: staffData } = await (supabase as any)
        .from("vme_staff")
        .select("*")
        .or(`emp_id.eq.${empCode},emp_id.eq.${unpadded},emp_id.eq.${padded}`)
        .maybeSingle();

      if (staffData && (staffData.fixed_salary !== null || staffData.basic_salary !== null)) {
        return {
          fixed_salary: Number(staffData.fixed_salary) || 0,
          basic_salary: Number(staffData.basic_salary) || 0,
          hra: Number(staffData.hra) || 0,
          medical_allowance: Number(staffData.medical_allowance) || 0,
          travel_allowance: Number(staffData.travel_allowance ?? staffData.travelling_allowance) || 0,
          special_allowance: Number(staffData.special_allowance) || 0,
          epf_deduction: Number(staffData.epf_deduction) || 0,
          esi_deduction: Number(staffData.esi_deduction) || 0,
          professional_tax: Math.abs(Number(staffData.professional_tax || 0)),
          final_salary: Number(staffData.final_salary) || 0,
        };
      }

      // 2. Check blue_collar_employees for blue collar employee salary structure
      const { data: bcData } = await (supabase as any)
        .from("blue_collar_employees")
        .select("*")
        .or(`emp_id.eq.${empCode},emp_id.eq.${unpadded},emp_id.eq.${padded}`)
        .maybeSingle();

      if (bcData && (bcData.fixed_salary !== null || bcData.basic_salary !== null)) {
        return {
          fixed_salary: Number(bcData.fixed_salary) || 0,
          basic_salary: Number(bcData.basic_salary) || 0,
          hra: Number(bcData.hra) || 0,
          medical_allowance: Number(bcData.medical_allowance) || 0,
          travel_allowance: Number(bcData.travel_allowance ?? bcData.travelling_allowance) || 0,
          special_allowance: Number(bcData.special_allowance) || 0,
          epf_deduction: Number(bcData.epf_deduction) || 0,
          esi_deduction: Number(bcData.esi_deduction) || 0,
          overtime_rate_per_hour: Number(bcData.overtime_rate_per_hour) || 0,
          professional_tax: Math.abs(Number(bcData.professional_tax || 0)),
          final_salary: Number(bcData.gross_salary ?? bcData.fixed_salary) || 0,
        };
      }

      const { data } = await (supabase as any)
        .from("employee_salary_details")
        .select("*")
        .eq("emp_code", empCode)
        .eq("is_active", true)
        .limit(1)
        .maybeSingle();
      return data as any;
    },
  });

  const { summary: attendanceSummary } = useAttendanceBreakdown({
    employee,
    month,
    year,
    enabled: !!(employee?.id || employee?.emp_code || employee?.emp_id) && isOpen,
  });
  const lopLeaveDays = attendanceSummary?.totalLopDays ?? 0;


  const { data: activeLoan } = useQuery({
    queryKey: ["active_loan", employee?.id, employee?.emp_code],
    enabled: !!(employee?.id || employee?.emp_code) && isOpen,
    queryFn: async () => {
      const empCode = String(employee?.emp_code || employee?.id || "").trim();
      const unpadded = !isNaN(Number(empCode)) ? String(parseInt(empCode, 10)) : empCode;
      const padded = !isNaN(Number(empCode)) ? String(parseInt(empCode, 10)).padStart(5, '0') : empCode;

      const { data } = await (supabase as any)
        .from("employee_loans")
        .select("*")
        .or(`emp_code.eq.${empCode},emp_code.eq.${unpadded},emp_code.eq.${padded}`)
        .eq("status", "active")
        .order("date", { ascending: true })
        .limit(1)
        .maybeSingle();
      return data;
    }
  });

  const { data: latestLoan } = useQuery({
    queryKey: ["latest_loan", activeLoan?.id],
    enabled: !!activeLoan?.id && isOpen,
    queryFn: async () => {
      const { data: hist } = await (supabase as any)
        .from("employee_loan_history")
        .select("deduction_amount, is_freeze")
        .eq("loan_id", activeLoan.id);
      
      const loanAmt = Number(activeLoan.loan_amount || 0);
      const rawDeducted = (hist || []).reduce((acc: number, h: any) => acc + (h.is_freeze ? 0 : Number(h.deduction_amount || 0)), 0);
      const totalDeducted = Math.min(loanAmt, Math.max(0, rawDeducted));
      const calculatedBalance = Math.max(0, loanAmt - totalDeducted);
      return { balance: calculatedBalance };
    }
  });

  // Automatically fetch approved OT hours for Blue Collar employees
  const { data: approvedBlueCollarOtHours = 0 } = useQuery({
    queryKey: ["blue_collar_approved_ot_salary", employee?.id, employee?.emp_id, month, year],
    enabled: !!(employee?.id || employee?.emp_id) && isOpen && !isVME,
    queryFn: async () => {
      const rawCode = String(employee?.emp_id || employee?.emp_code || employee?.id || "").trim();
      const normTarget = !isNaN(Number(rawCode)) ? String(parseInt(rawCode, 10)) : rawCode.toUpperCase();
      const startDate = `${year}-${String(month).padStart(2, "0")}-01`;
      const lastDay = new Date(year, month, 0).getDate();
      const endDate = `${year}-${String(month).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;

      let totalOt = 0;

      // 1. Query approved bills from blue_collar_employees_ot_billing
      try {
        const { data: bills } = await (supabase as any)
          .from("blue_collar_employees_ot_billing")
          .select("total_ot_hours, status, emp_code, start_date, end_date")
          .eq("status", "Approved")
          .gte("start_date", startDate)
          .lte("end_date", endDate);

        if (bills && bills.length > 0) {
          const matchingBills = bills.filter((b: any) => {
            const c = String(b.emp_code || "").trim();
            const n = !isNaN(Number(c)) ? String(parseInt(c, 10)) : c.toUpperCase();
            return n === normTarget || c === rawCode;
          });
          if (matchingBills.length > 0) {
            totalOt = matchingBills.reduce((acc: number, cur: any) => acc + (Number(cur.total_ot_hours) || 0), 0);
          }
        }
      } catch (e) {}

      // 2. Fallback to blue_collar_employees_ot if no bill generated yet
      if (totalOt === 0) {
        try {
          const { data: otRows } = await (supabase as any)
            .from("blue_collar_employees_ot")
            .select("ot_hours, emp_code")
            .gte("attendance_date", startDate)
            .lte("attendance_date", endDate);

          if (otRows && otRows.length > 0) {
            const matchingRows = otRows.filter((r: any) => {
              const c = String(r.emp_code || "").trim();
              const n = !isNaN(Number(c)) ? String(parseInt(c, 10)) : c.toUpperCase();
              return n === normTarget || c === rawCode;
            });
            totalOt = matchingRows.reduce((acc: number, cur: any) => acc + (Number(cur.ot_hours) || 0), 0);
          }
        } catch (e) {}
      }

      return Number(totalOt.toFixed(1));
    },
  });

  const [paidDays, setPaidDays] = useState(30);
  const [lopDays, setLopDays] = useState(0);
  const userEditedAttendanceRef = useRef(false);
  const [notes, setNotes] = useState("");

  const [fixedBasic, setFixedBasic] = useState(0);
  const [fixedHRA, setFixedHRA] = useState(0);
  const [fixedMedical, setFixedMedical] = useState(0);
  const [fixedTravel, setFixedTravel] = useState(0);
  const [fixedSpecial, setFixedSpecial] = useState(0);
  const [fixedOT, setFixedOT] = useState(0);
  const [totalOtHrs, setTotalOtHrs] = useState(0);
  const [otRate, setOtRate] = useState(0);
  const [fixedProfTax, setFixedProfTax] = useState(0);
  const [fixedEPF, setFixedEPF] = useState(0);
  const [fixedESI, setFixedESI] = useState(0);
  const [fixedAdvance, setFixedAdvance] = useState(0);

  const [fixedOthers, setFixedOthers] = useState(0);
  const [fixedPLI, setFixedPLI] = useState(0);

  const [fixedIT, setFixedIT] = useState(0);
  const [isSkippingLoan, setIsSkippingLoan] = useState(false);
  const [skipLoanStatus, setSkipLoanStatus] = useState<"none" | "requested" | "accepted" | "rejected">("none");
  const [skipLoanReason, setSkipLoanReason] = useState("");
  const [showSkipDialog, setShowSkipDialog] = useState(false);
  const [tempSkipReason, setTempSkipReason] = useState("");
  const [showBreakdown, setShowBreakdown] = useState(false);

  // Compute standard monthly loan EMI based on active loan and remaining balance
  const standardLoanEMI = useMemo(() => {
    if (!activeLoan || activeLoan.is_freeze) return 0;
    const loanDateStr = activeLoan.date || activeLoan.created_at;
    const loanDate = loanDateStr ? new Date(loanDateStr) : null;
    const isLoanStarted = !loanDate || (
      year > loanDate.getFullYear() ||
      (year === loanDate.getFullYear() && month >= (loanDate.getMonth() + 1))
    );
    if (!isLoanStarted) return 0;
    const balance = latestLoan?.balance !== undefined ? Number(latestLoan.balance) : Number(activeLoan.loan_amount || 0);
    const monthlyEMI = Number(activeLoan.deduction_amount ?? 0);
    if (balance <= 0) return 0;
    return Math.min(monthlyEMI, balance);
  }, [activeLoan, latestLoan, year, month]);

  const daysInMonth = new Date(year, month, 0).getDate();

  useEffect(() => {
    if (!isOpen) {
      userEditedAttendanceRef.current = false;
      return;
    }
    const daysCount = new Date(year, month, 0).getDate();
    if (salaryRecord) {
      const isRecordPaid = salaryRecord.status === "PAID";
      const hasStoredPaid = salaryRecord.paid_days !== undefined && salaryRecord.paid_days !== null;
      const hasStoredLop = salaryRecord.lop_days !== undefined && salaryRecord.lop_days !== null;

      let pDays: number;
      let lDays: number;

      if (isRecordPaid && hasStoredPaid && hasStoredLop) {
        pDays = Number(salaryRecord.paid_days);
        lDays = Number(salaryRecord.lop_days);
      } else if (!userEditedAttendanceRef.current && attendanceSummary && (attendanceSummary.presentDays > 0 || attendanceSummary.totalLopDays > 0 || attendanceSummary.paidLeaveDays > 0)) {
        pDays = attendanceSummary.netPaidDays;
        lDays = attendanceSummary.totalLopDays;
      } else if (hasStoredPaid && hasStoredLop) {
        pDays = Number(salaryRecord.paid_days);
        lDays = Number(salaryRecord.lop_days);
      } else if (hasStoredPaid) {
        pDays = Number(salaryRecord.paid_days);
        lDays = Math.max(0, daysCount - pDays);
      } else if (hasStoredLop) {
        lDays = Number(salaryRecord.lop_days);
        pDays = Math.max(0, daysCount - lDays);
      } else {
        lDays = attendanceSummary ? attendanceSummary.totalLopDays : 0;
        pDays = attendanceSummary ? attendanceSummary.netPaidDays : Math.max(0, daysCount - lDays);
      }

      setPaidDays(pDays);
      setLopDays(lDays);
      setNotes(salaryRecord.notes ?? "");

      const earnSnap = salaryRecord.earnings_snapshot || {};
      const dedSnap = salaryRecord.deductions_snapshot || {};

      // Restore Total OT Hours
      const savedOtHrs = Number(
        salaryRecord.total_ot_hours ??
        salaryRecord.ot_hours ??
        earnSnap["total_ot_hours"] ??
        earnSnap["ot_hours"] ??
        earnSnap["Total OT Hrs"] ??
        earnSnap["total_ot_hrs"] ??
        0
      );
      if (savedOtHrs > 0) {
        setTotalOtHrs(savedOtHrs);
      } else if (approvedBlueCollarOtHours > 0) {
        setTotalOtHrs(approvedBlueCollarOtHours);
      } else {
        setTotalOtHrs(0);
      }

      // Restore OT Allowance
      const savedOtAllowance = Number(
        earnSnap["OT Allowance_fixed"] ??
        earnSnap["OT Allowance"] ??
        earnSnap["ot_allowance"] ??
        earnSnap["OT"] ??
        earnSnap["ot"] ??
        salaryRecord.ot_amount ??
        0
      );
      if (savedOtAllowance > 0) {
        setFixedOT(savedOtAllowance);
      }

      const pliVal = Number(earnSnap["PLI_fixed"] ?? earnSnap["PLI"] ?? earnSnap["pli"] ?? 0);
      setFixedPLI(pliVal);

      const othersVal = Number(dedSnap["Others"] ?? dedSnap["Other"] ?? dedSnap["others"] ?? dedSnap["other"] ?? salaryRecord.other_deductions ?? 0);
      setFixedOthers(othersVal);

      const itVal = Number(dedSnap["IT"] ?? dedSnap["it"] ?? dedSnap["Income Tax"] ?? dedSnap["income_tax"] ?? 0);
      setFixedIT(itVal);

      const isSkipped = !!(
        salaryRecord.deductions_snapshot?.is_skipped_loan ||
        salaryRecord.deductions_snapshot?.isSkippingLoan ||
        (salaryRecord.deductions_snapshot && Number(salaryRecord.deductions_snapshot.Advance) === 0 && (salaryRecord.deductions_snapshot.skip_loan_reason || salaryRecord.deductions_snapshot.skipReason))
      );
      const savedSkipStatus = salaryRecord.deductions_snapshot?.skip_loan_status;
      let effectiveSkipStatus: "none" | "requested" | "accepted" | "rejected" =
        (savedSkipStatus as any) || (isSkipped ? "accepted" : "none");

      // When salary record is in PENDING status (e.g. newly recorded by HR, or revoked back to Mark As Paid)
      // and has a skip loan reason from HR, the status should be "requested" so Accounts sees Accept/Reject buttons
      if (salaryRecord.status === "PENDING" && salaryRecord.deductions_snapshot?.skip_loan_reason) {
        effectiveSkipStatus = "requested";
      }

      setSkipLoanStatus(effectiveSkipStatus);

      if (effectiveSkipStatus === "accepted") {
        setIsSkippingLoan(true);
        setSkipLoanReason(salaryRecord.deductions_snapshot?.skip_loan_reason || salaryRecord.deductions_snapshot?.skipReason || "Skipped by HR");
        setFixedAdvance(0);
      } else if (effectiveSkipStatus === "requested") {
        setIsSkippingLoan(false);
        setSkipLoanReason(salaryRecord.deductions_snapshot?.skip_loan_reason || "");
        if (salaryRecord.deductions_snapshot?.Advance !== undefined && Number(salaryRecord.deductions_snapshot.Advance) > 0) {
          setFixedAdvance(Number(salaryRecord.deductions_snapshot.Advance));
        } else if (standardLoanEMI > 0) {
          setFixedAdvance(standardLoanEMI);
        }
      } else if (effectiveSkipStatus === "rejected") {
        setIsSkippingLoan(false);
        setSkipLoanReason(salaryRecord.deductions_snapshot?.skip_loan_reason || "");
        if (salaryRecord.deductions_snapshot?.Advance !== undefined && Number(salaryRecord.deductions_snapshot.Advance) > 0) {
          setFixedAdvance(Number(salaryRecord.deductions_snapshot.Advance));
        } else if (standardLoanEMI > 0) {
          setFixedAdvance(standardLoanEMI);
        }
      } else {
        setIsSkippingLoan(false);
        setSkipLoanReason("");
        if (salaryRecord.deductions_snapshot?.Advance !== undefined) {
          setFixedAdvance(Number(salaryRecord.deductions_snapshot.Advance));
        }
      }
    } else {
      const initLop = attendanceSummary ? attendanceSummary.totalLopDays : 0;
      const initPaid = attendanceSummary ? attendanceSummary.netPaidDays : daysCount;
      setLopDays(initLop);
      setPaidDays(initPaid);
      setNotes("");
      setFixedPLI(0);
      setFixedOthers(0);
      setFixedIT(0);
      setIsSkippingLoan(false);
      setSkipLoanStatus("none");
      setSkipLoanReason("");
      setTotalOtHrs(approvedBlueCollarOtHours > 0 ? approvedBlueCollarOtHours : 0);
    }
  }, [isOpen, salaryRecord, month, year, attendanceSummary?.netPaidDays, attendanceSummary?.totalLopDays, approvedBlueCollarOtHours]);

  // Sync live Attendance & Leave Breakdown values when ready (for PENDING or unrecorded)
  useEffect(() => {
    if (!isOpen || userEditedAttendanceRef.current || !attendanceSummary) return;
    if (!salaryRecord || salaryRecord.status === "PENDING" || salaryRecord.paid_days === null) {
      setPaidDays(attendanceSummary.netPaidDays);
      setLopDays(attendanceSummary.totalLopDays);
    }
  }, [isOpen, attendanceSummary?.netPaidDays, attendanceSummary?.totalLopDays, salaryRecord?.status]);

  const handlePaidDaysChange = (val: number | string) => {
    userEditedAttendanceRef.current = true;
    const daysCount = new Date(year, month, 0).getDate();
    if (val === "" || isNaN(Number(val))) {
      setPaidDays(0);
      setLopDays(daysCount);
      return;
    }
    const p = Math.max(0, Math.min(daysCount, Number(val)));
    setPaidDays(p);
    setLopDays(Math.max(0, daysCount - p));
  };

  const handleLopDaysChange = (val: number | string) => {
    userEditedAttendanceRef.current = true;
    const daysCount = new Date(year, month, 0).getDate();
    if (val === "" || isNaN(Number(val))) {
      setLopDays(0);
      setPaidDays(daysCount);
      return;
    }
    const l = Math.max(0, Math.min(daysCount, Number(val)));
    setLopDays(l);
    setPaidDays(Math.max(0, daysCount - l));
  };

  useEffect(() => {
    if (salaryStructure) {
      setFixedBasic(Number(salaryStructure.basic_salary ?? 0));
      setFixedHRA(Number(salaryStructure.hra ?? 0));
      setFixedMedical(Number(salaryStructure.medical_allowance ?? 0));
      setFixedTravel(Number(salaryStructure.travel_allowance ?? 0));
      setFixedSpecial(Number(salaryStructure.special_allowance ?? 0));

      if (salaryRecord?.deductions_snapshot?.Advance !== undefined) {
        const savedAdv = Number(salaryRecord.deductions_snapshot.Advance);
        if (savedAdv > 0) {
          setFixedAdvance(savedAdv);
        } else if (isSkippingLoan) {
          setFixedAdvance(0);
        } else if (standardLoanEMI > 0) {
          setFixedAdvance(standardLoanEMI);
        } else {
          setFixedAdvance(0);
        }
      } else if (isSkippingLoan) {
        setFixedAdvance(0);
      } else if (standardLoanEMI > 0) {
        setFixedAdvance(standardLoanEMI);
      } else {
        setFixedAdvance(0);
      }
    }
  }, [salaryStructure, latestLoan, activeLoan, salaryRecord, standardLoanEMI, isSkippingLoan]);

  useEffect(() => {
    if (salaryStructure) {
      setFixedProfTax(Math.abs(Number(salaryStructure.professional_tax ?? 0)));
      setFixedEPF(Math.abs(Number(salaryStructure.epf_deduction ?? 0)));
      setFixedESI(Math.abs(Number(salaryStructure.esi_deduction ?? 0)));
    }
  }, [salaryStructure]);

  const fixedGross = fixedBasic + fixedHRA + fixedMedical + fixedTravel + fixedSpecial;

  useEffect(() => {
    if (!isVME && (salaryStructure as any)?.overtime_rate_per_hour && Number((salaryStructure as any).overtime_rate_per_hour) > 0) {
      setOtRate(Number((salaryStructure as any).overtime_rate_per_hour));
    } else {
      const daysInMonth = new Date(year, month, 0).getDate();
      const rate = (fixedGross / daysInMonth) / 8;
      setOtRate(parseFloat(rate.toFixed(2)));
    }
  }, [fixedGross, month, year, isVME, salaryStructure]);

  useEffect(() => {
    if (totalOtHrs > 0 && otRate > 0) {
      setFixedOT(Math.round(totalOtHrs * otRate));
    } else if (salaryRecord?.earnings_snapshot?.["OT Allowance"] && totalOtHrs === 0) {
      setFixedOT(Number(salaryRecord.earnings_snapshot["OT Allowance"]));
    }
  }, [totalOtHrs, otRate, salaryRecord]);

  const totalDays = (paidDays + lopDays) > 0 ? (paidDays + lopDays) : daysInMonth;
  const ratio = totalDays > 0 ? Math.min(1, Math.max(0, paidDays / totalDays)) : 1;

  const actualBasic = Math.round(fixedBasic * ratio);
  const actualHRA = Math.round(fixedHRA * ratio);
  const actualMedical = Math.round(fixedMedical * ratio);
  const actualTravel = Math.round(fixedTravel * ratio);
  const actualOT = fixedOT; // OT Allowance is based on total OT hrs worked and is not reduced by LOP ratio

  const actualGross = Math.round(fixedGross * ratio);
  const actualSpecial = Math.max(0, actualGross - actualBasic - actualHRA - actualMedical - actualTravel);

  const actualProfTax = fixedProfTax;
  const actualEPF = fixedEPF;
  const actualESI = fixedESI;
  const actualAdvance = isSkippingLoan ? 0 : fixedAdvance;
  const actualOthers = fixedOthers;
  const actualIT = fixedIT;

  const actualPLI = fixedPLI; // PLI is an editable performance incentive entered by HR and does not re-prorate

  const totalEarnings = actualGross + (isVME ? actualPLI : actualOT);
  const totalDeductions = actualProfTax + actualEPF + actualESI + actualAdvance + actualOthers + actualIT;
  const netSalary = Math.max(0, totalEarnings - totalDeductions);

  const earningsRows = useMemo(() => [
    { label: "Basic Salary", fixed: fixedBasic, actual: actualBasic, setFixed: setFixedBasic },
    { label: "HRA", fixed: fixedHRA, actual: actualHRA, setFixed: setFixedHRA },
    { label: "Medical Allowance", fixed: fixedMedical, actual: actualMedical, setFixed: setFixedMedical },
    { label: "Travelling Allowance", fixed: fixedTravel, actual: actualTravel, setFixed: setFixedTravel },
    { label: "Special Allowance", fixed: fixedSpecial, actual: actualSpecial, setFixed: setFixedSpecial },
    isVME
      ? { label: "PLI", fixed: fixedPLI, actual: actualPLI, setFixed: setFixedPLI, editable: true }
      : { label: "OT Allowance", fixed: fixedOT, actual: actualOT, setFixed: setFixedOT },
  ], [fixedBasic, fixedHRA, fixedMedical, fixedTravel, fixedSpecial, fixedOT, fixedPLI, actualBasic, actualHRA, actualMedical, actualTravel, actualSpecial, actualOT, actualPLI, isVME]);

  const deductionRows = useMemo(() => [
    { label: "Professional Tax", fixed: fixedProfTax, actual: actualProfTax, setFixed: setFixedProfTax },
    { label: "EPF", fixed: fixedEPF, actual: actualEPF, setFixed: setFixedEPF },
    { label: "ESI", fixed: fixedESI, actual: actualESI, setFixed: setFixedESI },
    { label: "Advance", fixed: fixedAdvance, actual: actualAdvance, setFixed: setFixedAdvance },
    { label: "Others", fixed: fixedOthers, actual: actualOthers, setFixed: setFixedOthers, editable: true },
    { label: "IT", fixed: fixedIT, actual: actualIT, setFixed: setFixedIT, editable: true },
  ], [fixedProfTax, fixedEPF, fixedESI, fixedAdvance, fixedOthers, fixedIT, actualProfTax, actualEPF, actualESI, actualAdvance, actualOthers, actualIT]);

  const saveRecord = useMutation({
    mutationFn: async () => {
      const { data: userData } = await supabase.auth.getUser();

      const earningsSnap: Record<string, any> = {
        "Basic Salary": actualBasic,
        HRA: actualHRA,
        "Medical Allowance": actualMedical,
        "Travelling Allowance": actualTravel,
        "Special Allowance": actualSpecial,
        ...(isVME
          ? { "PLI": actualPLI, "PLI_fixed": fixedPLI }
          : {
              "OT Allowance": actualOT,
              "OT Allowance_fixed": fixedOT,
              "total_ot_hours": totalOtHrs,
              "ot_hours": totalOtHrs,
              "ot_rate": otRate,
            }),
      };
      const deductionsSnap: Record<string, any> = {
        "Professional Tax": actualProfTax,
        EPF: actualEPF,
        ESI: actualESI,
        Advance: actualAdvance,
        Others: actualOthers,
        IT: actualIT,
        is_skipped_loan: isSkippingLoan,
        skip_loan_status: skipLoanStatus,
        skip_loan_reason: (skipLoanStatus !== "none" && skipLoanReason) ? skipLoanReason : undefined,
      };

      const targetStatus = isAccountsView ? "PAID" : (salaryRecord?.status === "PAID" ? "PAID" : "PENDING");

      const record = {
        ...(salaryRecord?.id ? { id: salaryRecord.id } : {}),
        employee_id: salaryRecord?.employee_id || employee.emp_code || employee.employee_id || employee.id,
        month,
        year,
        paid_days: paidDays,
        lop_days: lopDays,
        gross_salary: totalEarnings,
        basic: actualBasic,
        hra: actualHRA,
        pf_amount: actualEPF,
        tax_amount: actualProfTax,
        leave_deduction: 0,
        other_deductions: actualESI + actualAdvance + actualOthers + actualIT,
        net_salary: netSalary,
        status: targetStatus,
        employee_type: employee?.category ?? salaryRecord?.employee_type ?? "rathinam_employees",
        notes,
        earnings_snapshot: earningsSnap,
        deductions_snapshot: deductionsSnap,
        paid_by: isAccountsView ? (userData?.user?.id ?? null) : (salaryRecord?.paid_by ?? userData?.user?.id ?? null),
        paid_at: isAccountsView ? new Date().toISOString() : (salaryRecord?.paid_at ?? new Date().toISOString()),
      };

      const { error } = await (supabase as any)
        .from("salary_records")
        .upsert(record, { onConflict: salaryRecord?.id ? undefined : "employee_id,month,year" });
      if (error) throw error;

      await (supabase as any).from("hr_payroll_audit_logs").insert({
        entity_type: employee.category ?? "staff",
        entity_id: String(employee.id || employee.employee_id || employee.emp_code || "N/A"),
        action: isAccountsView ? "MARK_AS_PAID" : "RECORD_SALARY",
        new_value: isAccountsView
          ? `Marked salary of ₹${netSalary} as PAID for ${MONTHS[month - 1]} ${year}${isSkippingLoan ? " (Loan Skip Accepted)" : (skipLoanStatus === "rejected" ? " (Loan Skip Rejected)" : "")}`
          : `Recorded salary of ₹${netSalary} (Pending Approval) for ${MONTHS[month - 1]} ${year}${skipLoanStatus === "requested" ? " (Loan Skip Requested)" : ""}`,
        performed_by: userData?.user?.id || null,
        remarks: notes || (isAccountsView
          ? (isSkippingLoan ? "Payment confirmed by Accounts (Loan EMI waived)" : (skipLoanStatus === "rejected" ? "Payment confirmed by Accounts (Loan EMI skip rejected)" : "Payment confirmed by Accounts"))
          : (skipLoanStatus === "requested" ? `Salary recorded by HR - Loan skip requested: ${skipLoanReason}` : "Salary recorded by HR")),
      });

      if (isAccountsView && (actualAdvance > 0 || isSkippingLoan)) {
        const empCode = String(employee?.emp_code || employee?.id || "").trim();
        const unpadded = !isNaN(Number(empCode)) ? String(parseInt(empCode, 10)) : empCode;
        const padded = !isNaN(Number(empCode)) ? String(parseInt(empCode, 10)).padStart(5, '0') : empCode;

        const { data: activeLoanRow } = await (supabase as any)
          .from("employee_loans")
          .select("id, loan_amount, emp_code, date, created_at")
          .or(`emp_code.eq.${empCode},emp_code.eq.${unpadded},emp_code.eq.${padded}`)
          .eq("status", "active")
          .order("date", { ascending: true })
          .limit(1)
          .maybeSingle();

        const loanDateStr = activeLoanRow?.date || activeLoanRow?.created_at;
        const loanDate = loanDateStr ? new Date(loanDateStr) : null;
        const isLoanStarted = !loanDate || (
          year > loanDate.getFullYear() ||
          (year === loanDate.getFullYear() && month >= (loanDate.getMonth() + 1))
        );

        if (activeLoanRow && isLoanStarted) {
          const { data: allHist } = await (supabase as any)
            .from("employee_loan_history")
            .select("deduction_amount, is_freeze")
            .eq("loan_id", activeLoanRow.id);

          const maxLoanAmt = Number(activeLoanRow.loan_amount || 0);
          const rawDeducted = (allHist || []).reduce((acc: number, h: any) => acc + (h.is_freeze ? 0 : Number(h.deduction_amount || 0)), 0);
          const totalDeducted = Math.min(maxLoanAmt, Math.max(0, rawDeducted));
          const currentBalance = Math.max(0, maxLoanAmt - totalDeducted);
          const todayDate = new Date().toISOString().split('T')[0];

          if (isSkippingLoan) {
            const { error: histErr } = await (supabase as any).from("employee_loan_history").insert({
              emp_code: activeLoanRow.emp_code || empCode,
              loan_id: activeLoanRow.id,
              loan_amount: maxLoanAmt,
              deduction_amount: 0,
              repaid_amount: 0,
              balance: currentBalance,
              month,
              year,
              date: todayDate,
              reason: skipLoanReason ? `Skipped EMI for ${MONTHS[month - 1]} ${year} - ${skipLoanReason}` : `Skipped EMI for ${MONTHS[month - 1]} ${year}`,
              notes: skipLoanReason ? `Skipped EMI for ${MONTHS[month - 1]} ${year} - ${skipLoanReason}` : `Skipped EMI for ${MONTHS[month - 1]} ${year}`,
              is_freeze: true,
            });
            if (histErr) throw histErr;
          } else if (actualAdvance > 0) {
            const newBalance = Math.max(0, currentBalance - actualAdvance);
            const { error: histErr } = await (supabase as any).from("employee_loan_history").insert({
              emp_code: activeLoanRow.emp_code || empCode,
              loan_id: activeLoanRow.id,
              loan_amount: maxLoanAmt,
              deduction_amount: actualAdvance,
              repaid_amount: actualAdvance,
              balance: newBalance,
              month,
              year,
              date: todayDate,
              reason: `Monthly EMI deduction for ${MONTHS[month - 1]} ${year}`,
              notes: `Monthly EMI deduction for ${MONTHS[month - 1]} ${year}`,
              is_freeze: false,
            });
            if (histErr) throw histErr;

            if (newBalance <= 0) {
              await (supabase as any).from("employee_loans").update({ status: "completed" }).eq("id", activeLoanRow.id);

              // Auto-promote the next waiting loan to active
              const { data: nextWaitingLoan } = await (supabase as any)
                .from("employee_loans")
                .select("id")
                .or(`emp_code.eq.${empCode},emp_code.eq.${unpadded},emp_code.eq.${padded}`)
                .eq("status", "waiting")
                .order("created_at", { ascending: true })
                .limit(1)
                .maybeSingle();

              if (nextWaitingLoan?.id) {
                await (supabase as any).from("employee_loans").update({ status: "active" }).eq("id", nextWaitingLoan.id);
              }
            }
          }
        }
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["salary_records"] });
      queryClient.invalidateQueries({ queryKey: ["salary_records_history"] });
      queryClient.invalidateQueries({ queryKey: ["active_loan_info"] });
      queryClient.invalidateQueries({ queryKey: ["active_loan"] });
      queryClient.invalidateQueries({ queryKey: ["latest_loan"] });
      queryClient.invalidateQueries({ queryKey: ["loan_master_all_loans"] });
      queryClient.invalidateQueries({ queryKey: ["loan_master_all_histories"] });
      queryClient.invalidateQueries({ queryKey: ["loan_history_details"] });
      if (isAccountsView) {
        toast.success(`Salary marked as PAID for ${employee?.full_name || employee?.id}!`);
      } else {
        toast.success(`Salary recorded (Pending Accounts approval) for ${employee?.full_name || employee?.id}!`);
      }
      onSuccess();
      onClose();
    },
    onError: (err: any) => {
      toast.error(err.message || "Failed to save salary record.");
    },
  });

  const monthName = MONTHS[month - 1] ?? "";

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-2xl bg-card border-border max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base font-bold">
            <IndianRupee className="w-4 h-4 text-primary" />
            {isAccountsView ? "Mark Salary As Paid" : "Record Salary"} — {monthName} {year}
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            {isAccountsView
              ? `Review salary details submitted by HR for ${employee?.full_name} (${employee?.employee_id || employee?.id}) and confirm payment.`
              : `Enter/verify payroll breakdown for ${employee?.full_name} (${employee?.employee_id || employee?.id}). Status will be Pending for Accounts approval.`}
          </DialogDescription>
        </DialogHeader>

        {loadingStruct ? (
          <div className="py-8 flex items-center justify-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="w-4 h-4 animate-spin" /> Loading salary structure…
          </div>
        ) : !salaryStructure ? (
          <div className="py-8 text-center text-sm text-muted-foreground space-y-2">
            <p className="font-semibold text-amber-600">No active salary structure found</p>
            <p className="text-xs">Please configure a salary structure for this employee first (Employees → Salary tab → Edit Active).</p>
          </div>
        ) : (
          <div className="space-y-4 py-1 text-xs">
            {/* Attendance — Paid Days & LOP */}
            <div className="bg-muted/30 border border-border rounded-lg p-3 grid grid-cols-3 gap-4 items-end">
              <div>
                <Label className="text-xs font-semibold">Gross Salary (Fixed)</Label>
                <div className="text-sm font-bold text-primary font-mono mt-1">{fmtINR(fixedGross)}</div>
              </div>
              <div>
                <Label className="text-xs font-semibold">Paid Days</Label>
                <Input
                  type="number" min={0} max={daysInMonth}
                  value={paidDays}
                  onChange={(e) => handlePaidDaysChange(e.target.value)}
                  className="h-8 text-xs font-mono mt-1"
                />
              </div>
              <div>
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-semibold">LOP Days</Label>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setShowBreakdown(true)}
                    className="h-5 text-[10px] px-1.5 py-0 text-primary hover:text-primary hover:bg-primary/10 font-medium gap-1 flex items-center"
                    title="View Attendance & Leave Breakdown"
                  >
                    <CalendarDays className="w-3 h-3 text-primary" />
                    Breakdown
                  </Button>
                </div>
                <Input
                  type="number" min={0} max={daysInMonth}
                  value={lopDays}
                  onChange={(e) => handleLopDaysChange(e.target.value)}
                  className="h-8 text-xs font-mono mt-1"
                />
              </div>
              {!isVME && (
                <>
                  <div>
                    <Label className="text-xs font-semibold">Total OT Hrs</Label>
                    <Input
                      type="number" min={0}
                      value={totalOtHrs}
                      onChange={(e) => setTotalOtHrs(Number(e.target.value))}
                      className="h-8 text-xs font-mono mt-1"
                    />
                  </div>
                  <div>
                    <Label className="text-xs font-semibold">OT Hrs (Rate)</Label>
                    <Input
                      type="number" min={0} step="0.01"
                      value={otRate}
                      disabled
                      className="h-8 text-xs font-mono mt-1 bg-muted"
                    />
                  </div>
                </>
              )}
            </div>

            {/* Attendance & Leave Quick Breakdown Strip */}
            {(attendanceSummary?.paidLeaveDays > 0 || (attendanceSummary?.hdCount ?? 0) > 0 || attendanceSummary?.totalLopDays > 0) && (
              <div className="flex items-center justify-between bg-muted/30 border border-border/60 px-3 py-1.5 rounded-lg text-xs gap-2 flex-wrap">
                <div className="flex items-center gap-1.5 flex-wrap text-[11px]">
                  <span className="text-muted-foreground font-semibold">Recorded:</span>
                  {attendanceSummary.paidLeaveDays > 0 && (
                    <Badge variant="outline" className="text-[10px] h-5 px-1.5 font-mono bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/30">
                      Leaves: {attendanceSummary.paidLeaveDays}d ({[
                        attendanceSummary.clDays > 0 ? `${attendanceSummary.clDays} CL` : null,
                        attendanceSummary.slDays > 0 ? `${attendanceSummary.slDays} SL` : null,
                        attendanceSummary.elDays > 0 ? `${attendanceSummary.elDays} EL` : null,
                        attendanceSummary.coDays > 0 ? `${attendanceSummary.coDays} CO` : null,
                      ].filter(Boolean).join(" • ")})
                    </Badge>
                  )}
                  {(attendanceSummary.hdCount ?? 0) > 0 && (
                    <Badge variant="outline" className="text-[10px] h-5 px-1.5 font-mono bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30 font-semibold">
                      HD: {attendanceSummary.hdCount} ({attendanceSummary.hdDays}d)
                    </Badge>
                  )}
                  {attendanceSummary.totalLopDays > 0 && (
                    <Badge variant="outline" className="text-[10px] h-5 px-1.5 font-mono bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/30">
                      LOP: {attendanceSummary.totalLopDays}d
                    </Badge>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  {(paidDays !== attendanceSummary.netPaidDays || lopDays !== attendanceSummary.totalLopDays) && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        userEditedAttendanceRef.current = false;
                        setPaidDays(attendanceSummary.netPaidDays);
                        setLopDays(attendanceSummary.totalLopDays);
                        toast.success("Applied Attendance & Leave Breakdown values!");
                      }}
                      className="h-5 text-[10px] px-1.5 font-medium text-primary hover:bg-primary/10 border-primary/30"
                    >
                      Apply Breakdown
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setShowBreakdown(true)}
                    className="h-5 text-[10px] px-1.5 text-primary hover:text-primary hover:bg-primary/10 font-medium"
                  >
                    View Details &rarr;
                  </Button>
                </div>
              </div>
            )}

            {lopDays > 0 && (
              <div className="text-[10px] text-amber-600 bg-amber-500/10 border border-amber-500/30 rounded px-2 py-1.5">
                ✨ LOP applied: Actual values are calculated as <strong>Fixed × {paidDays} / ({paidDays} + {lopDays})</strong>
              </div>
            )}

            {/* Skip Loan Deduction Section */}
            {(!activeLoan || (standardLoanEMI === 0 && !isSkippingLoan && skipLoanStatus === "none")) ? (
              <div className="flex items-center justify-between bg-muted/20 border border-border/50 p-2.5 rounded-lg">
                <div className="flex flex-col">
                  <Label className="text-xs font-semibold text-muted-foreground">Skip Loan Deduction this month?</Label>
                  <span className="text-[10px] text-muted-foreground">No active loan EMI deduction for this employee</span>
                </div>
                <div className="relative inline-flex h-5 w-9 shrink-0 items-center rounded-full bg-muted cursor-not-allowed opacity-50">
                  <span className="inline-block h-4 w-4 rounded-full bg-white/70 shadow ring-0 translate-x-0" />
                </div>
              </div>
            ) : isAccountsView ? (
              /* Accounts View: Review request with Accept and Reject buttons */
              <div className={`space-y-2 p-2.5 rounded-lg border transition-all ${
                skipLoanStatus === "accepted"
                  ? "bg-emerald-500/10 border-emerald-500/30"
                  : skipLoanStatus === "rejected"
                  ? "bg-destructive/10 border-destructive/25"
                  : skipLoanStatus === "requested"
                  ? "bg-amber-500/10 border-amber-500/40"
                  : "bg-muted/30 border-border/60"
              }`}>
                <div className="flex items-center justify-between">
                  <div className="flex flex-col">
                    <div className="flex items-center gap-2">
                      <Label className={`text-xs font-bold ${
                        skipLoanStatus === "accepted"
                          ? "text-emerald-700 dark:text-emerald-400"
                          : skipLoanStatus === "rejected"
                          ? "text-destructive"
                          : "text-amber-600"
                      }`}>
                        Skip Loan Deduction this month?
                      </Label>
                      {skipLoanStatus === "accepted" && (
                        <Badge className="text-[9px] h-4 bg-emerald-600 text-white font-medium">ON (Accepted)</Badge>
                      )}
                      {skipLoanStatus === "rejected" && (
                        <Badge variant="outline" className="text-[9px] h-4 border-destructive/40 text-destructive font-medium">OFF (Rejected)</Badge>
                      )}
                      {skipLoanStatus === "requested" && (
                        <Badge variant="outline" className="text-[9px] h-4 bg-amber-500/20 text-amber-700 dark:text-amber-300 border-amber-500/40 font-semibold animate-pulse">
                          Awaiting Decision
                        </Badge>
                      )}
                    </div>
                    <span className="text-[10px] text-muted-foreground">
                      {skipLoanStatus === "accepted"
                        ? "Advance EMI waived (₹0) for this month"
                        : skipLoanStatus === "rejected"
                        ? `Standard EMI applied (₹${actualAdvance || standardLoanEMI})`
                        : skipLoanStatus === "requested"
                        ? `HR requested to waive monthly EMI of ₹${standardLoanEMI || fixedAdvance}`
                        : "No skip requested by HR"}
                    </span>
                  </div>

                  {/* Toggle Switch - Automatically reflects Accept (ON) or Reject (OFF) */}
                  <div className="flex items-center gap-2">
                    <div
                      className={`relative inline-flex h-5 w-9 shrink-0 items-center justify-center rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out cursor-not-allowed ${
                        isSkippingLoan ? "bg-emerald-500" : "bg-muted"
                      }`}
                    >
                      <span
                        className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                          isSkippingLoan ? "translate-x-4" : "translate-x-0"
                        }`}
                      />
                    </div>

                    {skipLoanStatus === "accepted" && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-6 text-[10px] px-1.5 text-muted-foreground hover:text-destructive"
                        onClick={() => {
                          setIsSkippingLoan(false);
                          setSkipLoanStatus("rejected");
                          if (standardLoanEMI > 0) setFixedAdvance(standardLoanEMI);
                          toast.info("Changed to Rejected. Standard EMI applied.");
                        }}
                      >
                        Change to Reject
                      </Button>
                    )}
                    {skipLoanStatus === "rejected" && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-6 text-[10px] px-1.5 text-muted-foreground hover:text-emerald-600"
                        onClick={() => {
                          setIsSkippingLoan(true);
                          setSkipLoanStatus("accepted");
                          toast.success("Changed to Accepted. Loan deduction waived.");
                        }}
                      >
                        Change to Accept
                      </Button>
                    )}
                  </div>
                </div>

                {/* HR Request Details & Accept/Reject Buttons */}
                {skipLoanStatus === "requested" && (
                  <div className="space-y-2 pt-1 border-t border-amber-500/20">
                    {skipLoanReason && (
                      <div className="text-[11px] text-amber-900 dark:text-amber-200 font-medium bg-amber-500/15 rounded p-2 border border-amber-500/25">
                        <span className="font-bold">HR Reason for Request:</span> {skipLoanReason}
                      </div>
                    )}
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] text-muted-foreground font-medium">
                        Action on Skip Request:
                      </span>
                      <div className="flex items-center gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          className="h-6 text-[11px] px-2.5 gap-1 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold shadow-xs"
                          onClick={() => {
                            setIsSkippingLoan(true);
                            setSkipLoanStatus("accepted");
                            toast.success("Skip Loan Deduction Accepted! Toggle turned ON, Advance EMI set to ₹0.");
                          }}
                        >
                          <Check className="w-3 h-3" />
                          Accept
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-6 text-[11px] px-2.5 gap-1 border-destructive/40 text-destructive hover:bg-destructive/10 font-semibold"
                          onClick={() => {
                            setIsSkippingLoan(false);
                            setSkipLoanStatus("rejected");
                            if (standardLoanEMI > 0) {
                              setFixedAdvance(standardLoanEMI);
                            }
                            toast.info("Skip Loan Deduction Rejected. Toggle remains OFF, standard EMI applied.");
                          }}
                        >
                          <X className="w-3 h-3" />
                          Reject
                        </Button>
                      </div>
                    </div>
                  </div>
                )}

                {skipLoanStatus !== "requested" && skipLoanReason && (
                  <div className={`text-[11px] font-medium rounded px-2.5 py-1 border ${
                    skipLoanStatus === "accepted"
                      ? "text-emerald-900 dark:text-emerald-200 bg-emerald-500/10 border-emerald-500/20"
                      : "text-muted-foreground bg-muted/40 border-border/40"
                  }`}>
                    <span className="font-bold">Reason:</span> {skipLoanReason}
                  </div>
                )}
              </div>
            ) : (
              /* HR View: Direct toggle is disabled, Request option added */
              <div className={`space-y-1.5 p-2.5 rounded-lg border transition-all ${
                skipLoanStatus === "requested"
                  ? "bg-amber-500/10 border-amber-500/30"
                  : skipLoanStatus === "accepted"
                  ? "bg-emerald-500/10 border-emerald-500/30"
                  : skipLoanStatus === "rejected"
                  ? "bg-destructive/10 border-destructive/25"
                  : "bg-amber-500/10 border-amber-500/30"
              }`}>
                <div className="flex items-center justify-between">
                  <div className="flex flex-col">
                    <div className="flex items-center gap-2">
                      <Label className={`text-xs font-bold ${
                        skipLoanStatus === "accepted"
                          ? "text-emerald-700 dark:text-emerald-400"
                          : skipLoanStatus === "rejected"
                          ? "text-destructive"
                          : "text-amber-600"
                      }`}>
                        Skip Loan Deduction this month?
                      </Label>
                      {skipLoanStatus === "requested" && (
                        <Badge variant="outline" className="text-[9px] h-4 bg-amber-500/20 text-amber-700 dark:text-amber-300 border-amber-500/40 font-semibold gap-1">
                          <Clock className="w-2.5 h-2.5" /> Pending Accounts
                        </Badge>
                      )}
                      {skipLoanStatus === "accepted" && (
                        <Badge className="text-[9px] h-4 bg-emerald-600 text-white font-medium">Approved by Accounts</Badge>
                      )}
                      {skipLoanStatus === "rejected" && (
                        <Badge variant="outline" className="text-[9px] h-4 border-destructive/40 text-destructive font-medium">Rejected by Accounts</Badge>
                      )}
                    </div>
                    <span className="text-[10px] text-muted-foreground">
                      {skipLoanStatus === "requested"
                        ? "Request submitted — awaiting Accounts decision on Mark As Paid"
                        : skipLoanStatus === "accepted"
                        ? "Accounts approved waiving loan deduction for this month"
                        : skipLoanStatus === "rejected"
                        ? "Accounts rejected skip request — normal EMI will be deducted"
                        : "Toggle is disabled; use Request Skip to ask Accounts approval"}
                    </span>
                  </div>

                  {/* Toggle switch (disabled for HR) & Request Button */}
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled
                      title="Direct toggle is disabled. Click Request Skip to request Accounts approval."
                      className={`relative inline-flex h-5 w-9 shrink-0 items-center justify-center rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out cursor-not-allowed opacity-80 ${
                        isSkippingLoan ? "bg-amber-500" : "bg-muted"
                      }`}
                    >
                      <span
                        className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                          isSkippingLoan ? "translate-x-4" : "translate-x-0"
                        }`}
                      />
                    </button>

                    {skipLoanStatus === "none" && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-6 text-[10px] px-2 gap-1 border-amber-500/40 text-amber-700 dark:text-amber-300 hover:bg-amber-500/15 font-semibold"
                        onClick={() => {
                          setTempSkipReason("");
                          setShowSkipDialog(true);
                        }}
                      >
                        <Send className="w-2.5 h-2.5" />
                        Request Skip
                      </Button>
                    )}
                  </div>
                </div>

                {/* Requested Details for HR */}
                {skipLoanStatus === "requested" && (
                  <div className="flex items-center justify-between bg-amber-500/15 border border-amber-500/30 rounded p-2 text-xs">
                    <div className="text-[11px] text-amber-800 dark:text-amber-200">
                      <span className="font-bold">Requested Reason:</span> {skipLoanReason}
                    </div>
                    <div className="flex items-center gap-1 shrink-0 ml-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-5 text-[10px] px-1.5 text-muted-foreground hover:text-foreground"
                        onClick={() => {
                          setTempSkipReason(skipLoanReason);
                          setShowSkipDialog(true);
                        }}
                      >
                        Edit
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-5 text-[10px] px-1.5 text-destructive hover:bg-destructive/10"
                        onClick={() => {
                          setSkipLoanStatus("none");
                          setSkipLoanReason("");
                          setIsSkippingLoan(false);
                          if (standardLoanEMI > 0) setFixedAdvance(standardLoanEMI);
                          toast.info("Loan skip request cancelled");
                        }}
                      >
                        Cancel
                      </Button>
                    </div>
                  </div>
                )}

                {skipLoanStatus === "rejected" && (
                  <div className="flex items-center justify-between bg-destructive/10 border border-destructive/20 rounded p-2 text-xs">
                    <div className="text-[11px] text-destructive">
                      <span className="font-bold">Rejected by Accounts.</span> Previous reason: {skipLoanReason}
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-5 text-[10px] px-1.5 text-amber-700 dark:text-amber-300 hover:bg-amber-500/10"
                      onClick={() => {
                        setTempSkipReason(skipLoanReason);
                        setShowSkipDialog(true);
                      }}
                    >
                      Re-request
                    </Button>
                  </div>
                )}

                {skipLoanStatus === "accepted" && skipLoanReason && (
                  <div className="text-[11px] text-emerald-800 dark:text-emerald-300 font-medium bg-emerald-500/15 rounded px-2.5 py-1.5 border border-emerald-500/25">
                    <span className="font-bold">Reason for Skipping:</span> {skipLoanReason}
                  </div>
                )}
              </div>
            )}

            {/* Earnings & Deductions Table */}
            <div className="grid grid-cols-2 gap-3">
              {/* Earnings */}
              <div className="border border-border rounded-lg overflow-hidden">
                <div className="bg-muted/40 p-2 font-bold uppercase text-[10px] tracking-wider text-foreground border-b border-border grid grid-cols-3">
                  <span>Earnings</span>
                  <span className="text-right">Fixed</span>
                  <span className="text-right">Gross</span>
                </div>
                <div className="divide-y divide-border/60 text-[11px]">
                  {earningsRows.map((r) => (
                    <div key={r.label} className="p-2 grid grid-cols-3 items-center">
                      <span className="text-muted-foreground">{r.label}</span>
                      <Input
                        type="number"
                        value={r.fixed || ""}
                        onChange={(e) => r.setFixed(Number(e.target.value))}
                        disabled={isAccountsView || !(r as any).editable}
                        className={`h-6 text-[11px] text-right font-mono w-full ${!isAccountsView && (r as any).editable ? "" : "bg-muted"}`}
                      />
                      <span className="text-right font-mono font-semibold text-foreground">{fmtINR(r.actual)}</span>
                    </div>
                  ))}
                </div>
                <div className="bg-muted/30 p-2 font-bold grid grid-cols-3 border-t border-border text-xs">
                  <span>Total Earnings</span>
                  <span className="text-right font-mono">{fmtINR(fixedBasic + fixedHRA + fixedMedical + fixedTravel + fixedSpecial + (isVME ? fixedPLI : fixedOT))}</span>
                  <span className="text-right font-mono text-foreground">{fmtINR(totalEarnings)}</span>
                </div>
              </div>

              {/* Deductions */}
              <div className="border border-border rounded-lg overflow-hidden">
                <div className="bg-muted/40 p-2 font-bold uppercase text-[10px] tracking-wider text-destructive border-b border-border grid grid-cols-3">
                  <span>Deductions</span>
                  <span className="text-right">Fixed</span>
                  <span className="text-right">Gross</span>
                </div>
                <div className="divide-y divide-border/60 text-[11px]">
                  {deductionRows.map((r: any) => (
                    <div key={r.label} className="p-2 grid grid-cols-3 items-center">
                      <span className="text-muted-foreground">{r.label}</span>
                      <Input
                        type="number"
                        value={r.fixed || ""}
                        onChange={(e) => r.setFixed(Number(e.target.value))}
                        disabled={isAccountsView || !r.editable}
                        className={`h-6 text-[11px] text-right font-mono w-full ${!isAccountsView && r.editable ? "" : "bg-muted"}`}
                      />
                      <span className="text-right font-mono font-semibold text-destructive">{fmtINR(r.actual)}</span>
                    </div>
                  ))}
                </div>
                <div className="bg-muted/30 p-2 font-bold grid grid-cols-3 border-t border-border text-xs text-destructive">
                  <span>Total Deductions</span>
                  <span className="text-right font-mono">{fmtINR(fixedProfTax + fixedEPF + fixedESI + fixedAdvance + fixedOthers + fixedIT)}</span>
                  <span className="text-right font-mono">{fmtINR(totalDeductions)}</span>
                </div>
              </div>
            </div>

            {/* Net Pay */}
            <div className="flex justify-between py-3 px-4 bg-primary/10 border border-primary/30 rounded-lg text-sm font-extrabold text-primary">
              <div className="flex items-center gap-1.5">
                <Calculator className="w-4 h-4" />
                <span>Net Salary Payable</span>
              </div>
              <span className="font-mono text-lg">{fmtINR(netSalary)}</span>
            </div>

            {/* Notes / Reason on Other Deduction */}
            <div className="space-y-1">
              <Label className="text-xs font-semibold">Reason on Other Deduction</Label>
              <Textarea
                placeholder={isAccountsView ? "No reason specified by HR" : "Reason for other deduction..."}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                disabled={isAccountsView}
                className={`h-16 text-xs resize-none ${isAccountsView ? "bg-muted cursor-default text-foreground opacity-90" : ""}`}
              />
            </div>

            {salaryRecord?.status === "PAID" && (
              <div className="text-[10px] text-amber-600 bg-amber-500/10 border border-amber-500/30 rounded px-2 py-1.5">
                ⚠ This month's salary is already marked as <strong>PAID</strong>. Submitting will update the record.
              </div>
            )}
          </div>
        )}

        <DialogFooter className="flex items-center justify-between gap-2 border-t border-border pt-3 mt-4">
          <Button variant="outline" size="sm" onClick={onClose}>Cancel</Button>
          <Button
            size="sm"
            onClick={() => saveRecord.mutate()}
            disabled={saveRecord.isPending || loadingStruct || !salaryStructure}
            className={isAccountsView ? "bg-emerald-600 hover:bg-emerald-700 text-white font-bold gap-1.5" : "font-bold gap-1.5"}
          >
            {saveRecord.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            {isAccountsView ? "Mark As Paid" : "Record Salary"}
          </Button>
        </DialogFooter>
      </DialogContent>
      <Dialog open={showSkipDialog} onOpenChange={setShowSkipDialog}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Request to Skip Loan Deduction</DialogTitle>
            <DialogDescription>
              Submit a request for Accounts approval to skip this employee's loan EMI deduction for this month. Accounts will review and decide to Accept or Reject during Mark As Paid.
            </DialogDescription>
          </DialogHeader>
          <div className="py-3">
            <Textarea
              placeholder="Enter reason for requesting skip (e.g. employee financial relief request, medical emergency)..."
              value={tempSkipReason}
              onChange={(e) => setTempSkipReason(e.target.value)}
              className="min-h-[90px] text-xs"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setShowSkipDialog(false)}>Cancel</Button>
            <Button size="sm" onClick={() => {
              if (tempSkipReason.trim()) {
                setSkipLoanStatus("requested");
                setSkipLoanReason(tempSkipReason.trim());
                setIsSkippingLoan(false);
                setShowSkipDialog(false);
                toast.info("Loan skip request recorded. Submit salary to send for Accounts approval.");
              } else {
                toast.error("Please enter a reason for the skip request");
              }
            }}>Submit Request</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {showBreakdown && (
        <AttendanceBreakdownModal
          isOpen={showBreakdown}
          onClose={() => setShowBreakdown(false)}
          employee={employee}
          month={month}
          year={year}
        />
      )}
    </Dialog>
  );
}
