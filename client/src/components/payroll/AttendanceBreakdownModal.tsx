import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { reportLoadError } from "@/lib/db-errors";
import { format } from "date-fns";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Calendar,
  CheckCircle2,
  CalendarDays,
  Clock,
  AlertCircle,
  Loader2,
  Building2,
  UserCheck,
  Palmtree,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import { MONTHS } from "@/lib/hr-utils";
import { useCompanyHolidays, createHolidayMap } from "@/lib/holidays";
import { fetchVendorTransactions } from "@/lib/attendance-api";
import { isDesignatedPunchForEmployee } from "@/lib/attendance-shift-calc";

interface AttendanceBreakdownModalProps {
  isOpen: boolean;
  onClose: () => void;
  employee: any;
  month: number;
  year: number;
}

export interface DayBreakdownRow {
  sNo: number;
  dateStr: string;
  formattedDate: string;
  dayOfWeek: string;
  isSunday: boolean;
  isHoliday: boolean;
  holidayName?: string;
  status: string;
  statusColor: string;
  leaveType: string;
  leaveTypeColor: string;
  duration: string;
  payImpact: string;
  payImpactType: "paid" | "half" | "lop";
  lopAddition: number;
  paidAddition: number;
}

const getSafeString = (val: any): string => {
  if (!val) return "";
  if (typeof val === "object") {
    return String(val.name || val.title || val.code || val.label || "");
  }
  return String(val);
};

export interface AttendanceBreakdownSummary {
  totalDays: number;
  presentDays: number;
  paidLeaveDays: number;
  clDays: number;
  slDays: number;
  elDays: number;
  coDays: number;
  otherPaidLeaveDays: number;
  hdDays: number;
  hdCount: number;
  odDays: number;
  weeklyOffHolidayDays: number;
  totalLopDays: number;
  netPaidDays: number;
  leaveTypeBreakdown?: Record<string, { code: string; name: string; days: number }>;
}

const parseLocalDateTime = (pt: string | Date | null | undefined): Date => {
  if (!pt) return new Date(NaN);
  if (pt instanceof Date) return pt;
  const str = String(pt).trim();
  if (str.endsWith("Z") || (str.includes("+") && str.length > 15)) {
    return new Date(str);
  }
  const match = str.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s](\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (match) {
    return new Date(
      parseInt(match[1], 10),
      parseInt(match[2], 10) - 1,
      parseInt(match[3], 10),
      match[4] ? parseInt(match[4], 10) : 0,
      match[5] ? parseInt(match[5], 10) : 0,
      match[6] ? parseInt(match[6], 10) : 0
    );
  }
  return new Date(str);
};

export async function fetchAttendanceBreakdownSummary({
  employee,
  month,
  year,
  companyHolidays,
  prefetchedData,
}: {
  employee: any;
  month: number;
  year: number;
  companyHolidays?: any[];
  prefetchedData?: {
    leaves?: any[];
    ods?: any[];
    overrides?: any[];
    transactions?: any[];
  };
}): Promise<{ summary: AttendanceBreakdownSummary; rows: DayBreakdownRow[] }> {
  const daysInMonth = new Date(year, month, 0).getDate();
  const startDate = `${year}-${String(month).padStart(2, "0")}-01`;
  const endDate = `${year}-${String(month).padStart(2, "0")}-${String(daysInMonth).padStart(2, "0")}`;

  const rawCode = getSafeString(
    employee?.emp_code || employee?.emp_id || employee?.employee_id || employee?.id || ""
  ).trim();
  const unpadded = !isNaN(Number(rawCode)) ? String(parseInt(rawCode, 10)) : rawCode;
  const padded = !isNaN(Number(rawCode)) ? String(parseInt(rawCode, 10)).padStart(5, '0') : rawCode;
  const allEmpVariants = Array.from(
    new Set([rawCode, unpadded, padded, rawCode.toUpperCase(), unpadded.toUpperCase(), padded.toUpperCase()])
  ).filter(Boolean);
  const empCodeUpper = rawCode.toUpperCase();

  // 1. Fetch Company Holidays if not passed
  let holidays = companyHolidays;
  if (!holidays) {
    const { data: hData, error: holidayError } = await (supabase as any).from("hr_company_holidays").select("*");
    if (holidayError) reportLoadError("company holidays", holidayError);
    holidays = hData || [];
  }
  const holidayMap = createHolidayMap(holidays);

  // 2. Fetch Leaves, OD, Attendance Regularization Overrides, & Transactions for the Month in parallel
  //    (reuses prefetchedData when provided by bulk Excel/PDF export for instant calculation)
  const [leaveRes, odRes, overridesRes, txResp] = await Promise.all([
    prefetchedData?.leaves !== undefined
      ? Promise.resolve({ data: prefetchedData.leaves })
      : (supabase as any)
          .from("hr_leave_requests")
          .select("days, start_date, end_date, reason, type:hr_leave_types(name, code)")
          .in("employee_id", allEmpVariants)
          .eq("status", "approved")
          .lte("start_date", endDate)
          .gte("end_date", startDate),
    prefetchedData?.ods !== undefined
      ? Promise.resolve({ data: prefetchedData.ods })
      : (supabase as any)
          .from("hr_od_requests")
          .select("od_date, status, purpose")
          .in("employee_id", allEmpVariants)
          .eq("status", "approved")
          .gte("od_date", startDate)
          .lte("od_date", endDate),
    prefetchedData?.overrides !== undefined
      ? Promise.resolve({ data: prefetchedData.overrides })
      : (supabase as any)
          .from("hr_attendance_overrides")
          .select("employee_id, attendance_date, updated_status, updated_total_hours, reason")
          .in("employee_id", allEmpVariants)
          .gte("attendance_date", startDate)
          .lte("attendance_date", endDate),
    prefetchedData?.transactions !== undefined
      ? Promise.resolve({ data: prefetchedData.transactions })
      : empCodeUpper
        ? fetchVendorTransactions({
            empCode: empCodeUpper,
            startTime: `${startDate} 00:00:00`,
            endTime: `${endDate} 23:59:59`,
            pageSize: 10000,
          }).catch((err) => {
            console.error("Error fetching biometric transactions for breakdown:", err);
            return { data: [] };
          })
        : Promise.resolve({ data: [] }),
  ]);

  const leaveData = leaveRes.data || [];
  const odData = odRes.data || [];
  const overridesData = overridesRes?.data || [];

  // Group biometric punches using local date parsing (aligned with AttendanceCalendarTab)
  let txsByDay = new Map<number, { ins: Date[]; outs: Date[] }>();
  const empVariantSet = new Set(allEmpVariants.map((c) => c.toUpperCase()));
  (txResp?.data || []).forEach((tx: any) => {
    if (empVariantSet.has(String(tx.emp_code || "").toUpperCase()) && tx.punch_time) {
      const designated = isDesignatedPunchForEmployee(tx, employee);
      if (!designated.isEligible) return; // Only count designated device punches for payroll

      const dObj = parseLocalDateTime(tx.punch_time);
      if (isNaN(dObj.getTime())) return;
      if (dObj.getFullYear() !== year || dObj.getMonth() !== month - 1) return;
      const day = dObj.getDate();
      if (!txsByDay.has(day)) txsByDay.set(day, { ins: [], outs: [] });
      const group = txsByDay.get(day)!;
      if (designated.state === "0") group.ins.push(dObj);
      else group.outs.push(dObj);
    }
  });

  // Map leaves by day (supports multi-day leaves spanning month boundaries)
  const leavesByDay = new Map<number, { code: string; name: string; isHalfDay: boolean; daysNum: number }>();
  leaveData.forEach((l: any) => {
    const sDate = parseLocalDateTime(l.start_date);
    const eDate = l.end_date ? parseLocalDateTime(l.end_date) : sDate;
    if (isNaN(sDate.getTime()) || isNaN(eDate.getTime())) return;
    const sD = sDate.getFullYear() === year && sDate.getMonth() === month - 1 ? sDate.getDate() : (sDate < new Date(year, month - 1, 1) ? 1 : daysInMonth + 1);
    const eD = eDate.getFullYear() === year && eDate.getMonth() === month - 1 ? Math.min(daysInMonth, eDate.getDate()) : (eDate > new Date(year, month - 1, daysInMonth) ? daysInMonth : 0);
    const daysNum = Number(l.days) || 1;
    const isHalf = daysNum === 0.5 || String(l.reason || "").includes("[Half Day]");
    const typeObj = Array.isArray(l.type) ? l.type[0] : l.type;
    const code = getSafeString(typeObj?.code) || "LEAVE";
    const name = getSafeString(typeObj?.name) || code;
    for (let i = Math.max(1, sD); i <= Math.min(daysInMonth, eD); i++) {
      leavesByDay.set(i, { code, name, isHalfDay: isHalf, daysNum });
    }
  });

  // Map ODs by day
  const odByDay = new Map<number, { isHalfDay: boolean; purpose?: string }>();
  odData.forEach((od: any) => {
    if (od.od_date) {
      const dObj = parseLocalDateTime(od.od_date);
      if (isNaN(dObj.getTime())) return;
      const d = dObj.getDate();
      const isHalf = String(od.purpose || "").includes("[Half Day]");
      odByDay.set(d, { isHalfDay: isHalf, purpose: od.purpose });
    }
  });

  // Map HR Attendance Calendar regularizations (hr_attendance_overrides) by day
  const overridesByDay = new Map<number, { updated_status: string; reason?: string; updated_total_hours?: string }>();
  overridesData.forEach((ov: any) => {
    if (ov.attendance_date) {
      const dStr = String(ov.attendance_date).slice(0, 10);
      const dayNum = Number(dStr.split("-")[2]);
      if (dayNum >= 1 && dayNum <= daysInMonth) {
        overridesByDay.set(dayNum, {
          updated_status: String(ov.updated_status || "").trim(),
          reason: ov.reason || "",
          updated_total_hours: ov.updated_total_hours || "",
        });
      }
    }
  });

  // Process each day of the month
  const rows: DayBreakdownRow[] = [];
  let countPresent = 0;
  let countPaidLeaves = 0;
  let countCL = 0;
  let countSL = 0;
  let countEL = 0;
  let countCO = 0;
  let countOtherPaid = 0;
  let countHD = 0;
  let countHDDays = 0;
  const leaveBreakdownMap: Record<string, { code: string; name: string; days: number }> = {
    CL: { code: "CL", name: "Casual Leave", days: 0 },
    SL: { code: "SL", name: "Sick Leave", days: 0 },
    EL: { code: "EL", name: "Earned Leave", days: 0 },
    CO: { code: "CO", name: "Comp Off", days: 0 },
  };
  let countOD = 0;
  let countWeeklyOffHoliday = 0;
  let totalLop = 0;
  let totalPaid = 0;

  for (let day = 1; day <= daysInMonth; day++) {
    const dateObj = new Date(year, month - 1, day);
    const dateStr = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    const formattedDate = format(dateObj, "dd MMM yyyy");
    const dayOfWeek = format(dateObj, "EEE");
    const isSunday = dateObj.getDay() === 0;
    const holiday = holidayMap.get(dateStr);

    const txGroup = txsByDay.get(day);
    const hasPunches = txGroup && (txGroup.ins.length > 0 || txGroup.outs.length > 0);
    let workHrs = 0;
    if (txGroup && txGroup.ins.length > 0 && txGroup.outs.length > 0) {
      txGroup.ins.sort((a, b) => a.getTime() - b.getTime());
      txGroup.outs.sort((a, b) => a.getTime() - b.getTime());
      const firstIn = txGroup.ins[0];
      const lastOut = txGroup.outs[txGroup.outs.length - 1];
      if (lastOut > firstIn) {
        workHrs = (lastOut.getTime() - firstIn.getTime()) / (1000 * 60 * 60);
      }
    }

    const leaveInfo = leavesByDay.get(day);
    const odInfo = odByDay.get(day);
    const overrideInfo = overridesByDay.get(day);

    let status = "Present";
    let statusColor = "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800";
    let leaveType = "—";
    let leaveTypeColor = "text-muted-foreground";
    let duration = "1.0 Day";
    let payImpact = "+1.0 Paid";
    let payImpactType: "paid" | "half" | "lop" = "paid";
    let lopAdd = 0;
    let paidAdd = 1.0;

    // 0. Check HR Attendance Calendar Regularization Override (highest priority — prevents double-counting)
    if (overrideInfo && overrideInfo.updated_status) {
      const ovSt = overrideInfo.updated_status;
      const ovLow = ovSt.toLowerCase();

      if (ovLow === "present") {
        status = "Present (Regularized)";
        statusColor = "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800";
        leaveType = "Attendance Regularization";
        leaveTypeColor = "text-emerald-700 dark:text-emerald-400 font-medium";
        duration = "1.0 Day";
        payImpact = "+1.0 Paid";
        payImpactType = "paid";
        lopAdd = 0;
        paidAdd = 1.0;
        countPresent += 1;
      } else if (ovLow === "half day") {
        status = "Half Day (Regularized)";
        statusColor = "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800";
        leaveType = "Attendance Regularization";
        leaveTypeColor = "text-amber-700 dark:text-amber-400 font-semibold";
        duration = "0.5 Day";
        payImpact = "+0.5 Paid / +0.5 LOP";
        payImpactType = "half";
        lopAdd = 0.5;
        paidAdd = 0.5;
        countHD += 1;
        countHDDays += 0.5;
        countPresent += 0.5;
      } else if (ovLow === "absent" || ovLow === "lop") {
        status = ovLow === "lop" ? "Leave (LOP · Regularized)" : "Absent (Regularized)";
        statusColor = "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800";
        leaveType = ovLow === "lop" ? "LOP (Loss of Pay)" : "Absent (Regularized)";
        leaveTypeColor = "text-rose-700 dark:text-rose-400 font-semibold";
        duration = "1.0 Day";
        payImpact = "+1.0 LOP (Unpaid)";
        payImpactType = "lop";
        lopAdd = 1.0;
        paidAdd = 0.0;
      } else if (ovLow === "week off" || ovLow === "weekly off" || ovLow === "holiday") {
        status = ovLow === "holiday" ? "Holiday (Regularized)" : "Weekly Off (Regularized)";
        statusColor = "bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700";
        leaveType = ovLow === "holiday" ? "Company Holiday" : "Weekly Off (WO)";
        leaveTypeColor = "text-slate-600 dark:text-slate-400";
        duration = "1.0 Day";
        payImpact = "+1.0 Paid";
        payImpactType = "paid";
        lopAdd = 0;
        paidAdd = 1.0;
        countWeeklyOffHoliday += 1;
      } else if (ovLow === "od" || ovLow === "on duty") {
        status = "On Duty (Regularized)";
        statusColor = "bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/40 dark:text-purple-300 dark:border-purple-800";
        leaveType = "OD (On Duty)";
        leaveTypeColor = "text-purple-700 dark:text-purple-400 font-medium";
        duration = "1.0 Day";
        payImpact = "+1.0 Paid";
        payImpactType = "paid";
        lopAdd = 0;
        paidAdd = 1.0;
        countOD += 1;
      } else if (ovLow === "comp off") {
        status = "Comp Off (Regularized)";
        statusColor = "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800";
        leaveType = "CO (Comp Off)";
        leaveTypeColor = "text-blue-700 dark:text-blue-400 font-medium";
        duration = "1.0 Day";
        payImpact = "+1.0 Paid";
        payImpactType = "paid";
        lopAdd = 0;
        paidAdd = 1.0;
        countCO += 1;
        countPaidLeaves += 1;
        leaveBreakdownMap.CO.days += 1;
      } else if (ovLow === "comp off (half day)") {
        status = "Comp Off Half Day (Regularized)";
        statusColor = "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800";
        leaveType = "CO (0.5 Day) + 0.5 Work";
        leaveTypeColor = "text-blue-700 dark:text-blue-400 font-medium";
        duration = "0.5 Day CO + 0.5 Work";
        payImpact = "+1.0 Paid";
        payImpactType = "paid";
        lopAdd = 0;
        paidAdd = 1.0;
        countCO += 0.5;
        countPaidLeaves += 0.5;
        countHD += 1;
        countHDDays += 0.5;
        countPresent += 0.5;
        leaveBreakdownMap.CO.days += 0.5;
      } else if (ovLow === "sl" || ovLow === "sick leave") {
        status = "Sick Leave (Regularized)";
        statusColor = "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800";
        leaveType = "SL (Sick Leave)";
        leaveTypeColor = "text-blue-700 dark:text-blue-400 font-medium";
        duration = "1.0 Day";
        payImpact = "+1.0 Paid";
        payImpactType = "paid";
        lopAdd = 0;
        paidAdd = 1.0;
        countSL += 1;
        countPaidLeaves += 1;
        leaveBreakdownMap.SL.days += 1;
      } else {
        // Leave / CL / other regularized paid leave
        status = `${ovSt} (Regularized)`;
        statusColor = "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800";
        leaveType = ovLow === "leave" ? "CL (Casual Leave)" : ovSt;
        leaveTypeColor = "text-blue-700 dark:text-blue-400 font-medium";
        duration = "1.0 Day";
        payImpact = "+1.0 Paid";
        payImpactType = "paid";
        lopAdd = 0;
        paidAdd = 1.0;
        if (ovLow === "el") {
          countEL += 1;
          leaveBreakdownMap.EL.days += 1;
        } else {
          countCL += 1;
          leaveBreakdownMap.CL.days += 1;
        }
        countPaidLeaves += 1;
      }
    }
    // 1. Check Approved Leave
    else if (leaveInfo) {
      const isLopLeave = leaveInfo.code === "LOP";
      if (isLopLeave) {
        if (leaveInfo.isHalfDay) {
          countHD += 1;
          countHDDays += 0.5;
          if (hasPunches) {
            status = "Half Day Leave (LOP) + Worked";
            statusColor = "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800";
            leaveType = "LOP (0.5 Day Leave + 0.5 Work)";
            leaveTypeColor = "text-amber-700 dark:text-amber-400 font-semibold";
            duration = "0.5 Day LOP + 0.5 Work";
            payImpact = "+0.5 Paid / +0.5 LOP";
            payImpactType = "half";
            lopAdd = 0.5;
            paidAdd = 0.5;
            countPresent += 0.5;
          } else {
            status = "Half Day Leave (LOP) + Unexcused";
            statusColor = "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800";
            leaveType = "LOP (0.5 Day LOP + 0.5 Absent)";
            leaveTypeColor = "text-rose-700 dark:text-rose-400 font-semibold";
            duration = "1.0 Day";
            payImpact = "+1.0 LOP (Unpaid)";
            payImpactType = "lop";
            lopAdd = 1.0;
            paidAdd = 0.0;
          }
        } else {
          status = "Leave (LOP)";
          statusColor = "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800";
          leaveType = "LOP (Loss of Pay)";
          leaveTypeColor = "text-rose-700 dark:text-rose-400 font-semibold";
          duration = "1.0 Day";
          payImpact = "+1.0 LOP (Unpaid)";
          payImpactType = "lop";
          lopAdd = 1.0;
          paidAdd = 0.0;
        }
      } else {
        // Approved Paid Leave (CL, SL, EL, CO, ML, etc.)
        const rawLeaveCode = (leaveInfo.code || "LEAVE").toUpperCase().trim();
        const addDays = leaveInfo.isHalfDay ? 0.5 : 1.0;
        if (rawLeaveCode === "CL") countCL += addDays;
        else if (rawLeaveCode === "SL") countSL += addDays;
        else if (rawLeaveCode === "EL") countEL += addDays;
        else if (rawLeaveCode === "CO") countCO += addDays;
        else countOtherPaid += addDays;

        if (!leaveBreakdownMap[rawLeaveCode]) {
          leaveBreakdownMap[rawLeaveCode] = {
            code: rawLeaveCode,
            name: leaveInfo.name || rawLeaveCode,
            days: 0,
          };
        }
        leaveBreakdownMap[rawLeaveCode].days += addDays;

        if (leaveInfo.isHalfDay) {
          countHD += 1;
          countHDDays += 0.5;
          if (hasPunches) {
            status = "Present + Half Day Leave";
            statusColor = "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800";
            leaveType = `${leaveInfo.code} (Half Day)`;
            leaveTypeColor = "text-blue-700 dark:text-blue-400 font-semibold";
            duration = "0.5 Day Leave + 0.5 Work";
            payImpact = "+1.0 Paid";
            payImpactType = "paid";
            lopAdd = 0;
            paidAdd = 1.0;
            countPaidLeaves += 0.5;
            countPresent += 0.5;
          } else {
            status = "Half Day Leave + Unexcused";
            statusColor = "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800";
            leaveType = `${leaveInfo.code} (Half Day)`;
            leaveTypeColor = "text-blue-700 dark:text-blue-400 font-semibold";
            duration = "0.5 Day";
            payImpact = "+0.5 Paid / +0.5 LOP";
            payImpactType = "half";
            lopAdd = 0.5;
            paidAdd = 0.5;
            countPaidLeaves += 0.5;
          }
        } else {
          status = "Leave";
          statusColor = "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800";
          leaveType = `${leaveInfo.code} (${leaveInfo.name})`;
          leaveTypeColor = "text-blue-700 dark:text-blue-400 font-semibold";
          duration = "1.0 Day";
          payImpact = "+1.0 Paid";
          payImpactType = "paid";
          lopAdd = 0;
          paidAdd = 1.0;
          countPaidLeaves += 1.0;
        }
      }
    }
    // 2. Check Approved On Duty (OD)
    else if (odInfo) {
      if (odInfo.isHalfDay) {
        countHD += 1;
        countHDDays += 0.5;
        if (hasPunches) {
          status = "Half Day On Duty + Worked";
          statusColor = "bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/40 dark:text-purple-300 dark:border-purple-800";
          leaveType = "OD (0.5 Day OD + 0.5 Work)";
          leaveTypeColor = "text-purple-700 dark:text-purple-400 font-semibold";
          duration = "0.5 Day OD + 0.5 Work";
          payImpact = "+1.0 Paid";
          payImpactType = "paid";
          countOD += 0.5;
          countPresent += 0.5;
          lopAdd = 0;
          paidAdd = 1.0;
        } else {
          status = "Half Day On Duty + Unexcused";
          statusColor = "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800";
          leaveType = "OD (0.5 Day OD + 0.5 Absent)";
          leaveTypeColor = "text-purple-700 dark:text-purple-400 font-semibold";
          duration = "0.5 Day";
          payImpact = "+0.5 Paid / +0.5 LOP";
          payImpactType = "half";
          countOD += 0.5;
          lopAdd = 0.5;
          paidAdd = 0.5;
        }
      } else {
        status = "On Duty";
        statusColor = "bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/40 dark:text-purple-300 dark:border-purple-800";
        leaveType = "OD (On Duty)";
        leaveTypeColor = "text-purple-700 dark:text-purple-400 font-semibold";
        duration = "1.0 Day";
        payImpact = "+1.0 Paid";
        payImpactType = "paid";
        countOD += 1.0;
        lopAdd = 0;
        paidAdd = 1.0;
      }
    }
    // 3. Check Weekly Off (Sunday)
    else if (isSunday) {
      status = hasPunches ? "Weekly Off (Worked)" : "Weekly Off";
      statusColor = "bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-900/60 dark:text-slate-300 dark:border-slate-800";
      leaveType = "Sunday (WO)";
      leaveTypeColor = "text-slate-600 dark:text-slate-400 font-medium";
      duration = "1.0 Day";
      payImpact = "+1.0 Paid";
      payImpactType = "paid";
      lopAdd = 0;
      paidAdd = 1.0;
      countWeeklyOffHoliday += 1.0;
    }
    // 4. Check Company Holiday
    else if (holiday) {
      status = hasPunches ? "Holiday (Worked)" : "Holiday";
      statusColor = "bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:border-indigo-800";
      leaveType = `Holiday (${holiday.name})`;
      leaveTypeColor = "text-indigo-700 dark:text-indigo-400 font-semibold";
      duration = "1.0 Day";
      payImpact = "+1.0 Paid";
      payImpactType = "paid";
      lopAdd = 0;
      paidAdd = 1.0;
      countWeeklyOffHoliday += 1.0;
    }
    // 5. Regular Working Day
    else {
      const hasIn = Boolean(txGroup && txGroup.ins.length > 0);
      const hasOut = Boolean(txGroup && txGroup.outs.length > 0);
      if (hasIn && hasOut) {
        if (workHrs >= 1.0 && workHrs < 5.0) {
          status = "Half Day";
          statusColor = "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800";
          leaveType = "HD-LOP (Short Hours)";
          leaveTypeColor = "text-amber-700 dark:text-amber-400 font-semibold";
          duration = "0.5 Day";
          payImpact = "+0.5 Paid / +0.5 LOP";
          payImpactType = "half";
          lopAdd = 0.5;
          paidAdd = 0.5;
          countPresent += 0.5;
          countHD += 1;
          countHDDays += 0.5;
        } else {
          status = "Present";
          statusColor = "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800";
          leaveType = "—";
          leaveTypeColor = "text-muted-foreground";
          duration = "1.0 Day";
          payImpact = "+1.0 Paid";
          payImpactType = "paid";
          lopAdd = 0;
          paidAdd = 1.0;
          countPresent += 1.0;
        }
      } else if (hasIn || hasOut) {
        // Single punch (missing IN or OUT) — aligned with Attendance Calendar "Missed Punch"
        status = "Missed Punch";
        statusColor = "bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-950/40 dark:text-orange-300 dark:border-orange-800";
        leaveType = "LOP (Missed Punch)";
        leaveTypeColor = "text-orange-700 dark:text-orange-400 font-semibold";
        duration = "1.0 Day";
        payImpact = "+1.0 LOP (Unpaid)";
        payImpactType = "lop";
        lopAdd = 1.0;
        paidAdd = 0.0;
      } else {
        // Absent on working day with no punches
        status = "Absent";
        statusColor = "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800";
        leaveType = "LOP (Absent)";
        leaveTypeColor = "text-rose-700 dark:text-rose-400 font-semibold";
        duration = "1.0 Day";
        payImpact = "+1.0 LOP (Unpaid)";
        payImpactType = "lop";
        lopAdd = 1.0;
        paidAdd = 0.0;
      }
    }

    totalLop += lopAdd;
    totalPaid += paidAdd;

    rows.push({
      sNo: day,
      dateStr,
      formattedDate,
      dayOfWeek,
      isSunday,
      isHoliday: !!holiday,
      holidayName: holiday?.name,
      status,
      statusColor,
      leaveType,
      leaveTypeColor,
      duration,
      payImpact,
      payImpactType,
      lopAddition: lopAdd,
      paidAddition: paidAdd,
    });
  }

  return {
    rows,
    summary: {
      totalDays: daysInMonth,
      presentDays: Number(countPresent.toFixed(1)),
      paidLeaveDays: Number(countPaidLeaves.toFixed(1)),
      clDays: Number(countCL.toFixed(1)),
      slDays: Number(countSL.toFixed(1)),
      elDays: Number(countEL.toFixed(1)),
      coDays: Number(countCO.toFixed(1)),
      otherPaidLeaveDays: Number(countOtherPaid.toFixed(1)),
      hdDays: Number(countHDDays.toFixed(1)),
      hdCount: countHD,
      odDays: Number(countOD.toFixed(1)),
      weeklyOffHolidayDays: Number(countWeeklyOffHoliday.toFixed(1)),
      totalLopDays: Number(totalLop.toFixed(1)),
      netPaidDays: Number(totalPaid.toFixed(1)),
      leaveTypeBreakdown: leaveBreakdownMap,
    },
  };
}

export function useAttendanceBreakdown({
  employee,
  month,
  year,
  enabled = true,
}: {
  employee: any;
  month: number;
  year: number;
  enabled?: boolean;
}) {
  const daysInMonth = new Date(year, month, 0).getDate();
  const startDate = `${year}-${String(month).padStart(2, "0")}-01`;
  const endDate = `${year}-${String(month).padStart(2, "0")}-${String(daysInMonth).padStart(2, "0")}`;

  const rawCode = getSafeString(
    employee?.emp_code || employee?.emp_id || employee?.employee_id || employee?.id || ""
  ).trim();
  const unpadded = !isNaN(Number(rawCode)) ? String(parseInt(rawCode, 10)) : rawCode;
  const padded = !isNaN(Number(rawCode)) ? String(parseInt(rawCode, 10)).padStart(5, '0') : rawCode;
  const allEmpVariants = Array.from(
    new Set([rawCode, unpadded, padded, rawCode.toUpperCase(), unpadded.toUpperCase(), padded.toUpperCase()])
  ).filter(Boolean);
  const empCodeUpper = rawCode.toUpperCase();

  // 1. Fetch Company Holidays
  const { data: companyHolidays = [] } = useCompanyHolidays();
  const holidayMap = useMemo(() => createHolidayMap(companyHolidays), [companyHolidays]);

  // 2. Fetch Leaves & OD & Transactions for the Month
  const query = useQuery({
    queryKey: ["attendance_leave_breakdown", empCodeUpper, month, year, companyHolidays.length],
    enabled: !!empCodeUpper && enabled,
    queryFn: () => fetchAttendanceBreakdownSummary({ employee, month, year, companyHolidays }),
  });
  if (false as boolean) (async () => {
      // A. Query Approved Leaves (matching unpadded, padded, or raw code)
      const { data: leaveData } = await (supabase as any)
        .from("hr_leave_requests")
        .select("days, start_date, end_date, reason, type:hr_leave_types(name, code)")
        .in("employee_id", allEmpVariants)
        .eq("status", "approved")
        .gte("start_date", startDate)
        .lte("start_date", endDate);

      // B. Query Approved On Duty (OD)
      const { data: odData } = await (supabase as any)
        .from("hr_od_requests")
        .select("od_date, status, purpose")
        .in("employee_id", allEmpVariants)
        .eq("status", "approved")
        .gte("od_date", startDate)
        .lte("od_date", endDate);

      // C. Query Biometric Transactions
      let txsByDay = new Map<number, { ins: Date[]; outs: Date[] }>();
      try {
        const txResp = await fetchVendorTransactions({
          empCode: empCodeUpper,
          startTime: `${startDate} 00:00:00`,
          endTime: `${endDate} 23:59:59`,
          pageSize: 10000,
        });

        const empVariantSet = new Set(allEmpVariants.map((c) => c.toUpperCase()));
        (txResp.data || []).forEach((tx: any) => {
          if (
            empVariantSet.has(String(tx.emp_code || "").toUpperCase()) &&
            tx.punch_time
          ) {
            const dObj = new Date(tx.punch_time);
            const day = dObj.getDate();
            if (!txsByDay.has(day)) txsByDay.set(day, { ins: [], outs: [] });
            const group = txsByDay.get(day)!;
            if (String(tx.punch_state) === "0") group.ins.push(dObj);
            else if (String(tx.punch_state) === "1") group.outs.push(dObj);
            else group.ins.push(dObj);
          }
        });
      } catch (err) {
        console.error("Error fetching biometric transactions for breakdown:", err);
      }

      // Map leaves by day
      const leavesByDay = new Map<
        number,
        { code: string; name: string; isHalfDay: boolean; daysNum: number }
      >();
      if (leaveData) {
        leaveData.forEach((l: any) => {
          const sDate = new Date(l.start_date);
          const eDate = l.end_date ? new Date(l.end_date) : sDate;
          const sD = sDate.getMonth() === (month - 1) ? sDate.getDate() : 1;
          const eD = eDate.getMonth() === (month - 1) ? Math.min(daysInMonth, eDate.getDate()) : daysInMonth;
          const daysNum = Number(l.days) || 1;
          const isHalf = daysNum === 0.5 || String(l.reason || "").includes("[Half Day]");
          const typeObj = Array.isArray(l.type) ? l.type[0] : l.type;
          const code = getSafeString(typeObj?.code) || "LEAVE";
          const name = getSafeString(typeObj?.name) || code;
          for (let i = sD; i <= eD; i++) {
            leavesByDay.set(i, { code, name, isHalfDay: isHalf, daysNum });
          }
        });
      }

      // Map ODs by day
      const odByDay = new Map<number, { isHalfDay: boolean; purpose?: string }>();
      if (odData) {
        odData.forEach((od: any) => {
          if (od.od_date) {
            const d = new Date(od.od_date).getDate();
            const isHalf = String(od.purpose || "").includes("[Half Day]");
            odByDay.set(d, { isHalfDay: isHalf, purpose: od.purpose });
          }
        });
      }

      // Process each day of the month
      const rows: DayBreakdownRow[] = [];
      let countPresent = 0;
      let countPaidLeaves = 0;
      let countCL = 0;
      let countSL = 0;
      let countEL = 0;
      let countCO = 0;
      let countOtherPaid = 0;
      let countHD = 0;
      let countHDDays = 0;
      const leaveBreakdownMap: Record<string, { code: string; name: string; days: number }> = {
        CL: { code: "CL", name: "Casual Leave", days: 0 },
        SL: { code: "SL", name: "Sick Leave", days: 0 },
        EL: { code: "EL", name: "Earned Leave", days: 0 },
        CO: { code: "CO", name: "Comp Off", days: 0 },
      };
      let countOD = 0;
      let countWeeklyOffHoliday = 0;
      let totalLop = 0;
      let totalPaid = 0;

      for (let day = 1; day <= daysInMonth; day++) {
        const dateStr = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
        const dateObj = new Date(year, month - 1, day);
        const dayOfWeek = format(dateObj, "EEE");
        const formattedDate = format(dateObj, "dd MMM yyyy (EEE)");
        const isSunday = dateObj.getDay() === 0;
        const holiday = holidayMap.get(dateStr);

        const punchGroup = txsByDay.get(day);
        const hasPunches = punchGroup && (punchGroup.ins.length > 0 || punchGroup.outs.length > 0);

        let workHrs = 0;
        if (punchGroup && punchGroup.ins.length > 0 && punchGroup.outs.length > 0) {
          punchGroup.ins.sort((a, b) => a.getTime() - b.getTime());
          punchGroup.outs.sort((a, b) => a.getTime() - b.getTime());
          const firstIn = punchGroup.ins[0];
          const lastOut = punchGroup.outs[punchGroup.outs.length - 1];
          if (lastOut > firstIn) {
            workHrs = (lastOut.getTime() - firstIn.getTime()) / (1000 * 60 * 60);
          }
        }

        const leaveInfo = leavesByDay.get(day);
        const odInfo = odByDay.get(day);

        let status = "Present";
        let statusColor = "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800";
        let leaveType = "—";
        let leaveTypeColor = "text-muted-foreground";
        let duration = "1.0 Day";
        let payImpact = "+1.0 Paid";
        let payImpactType: "paid" | "half" | "lop" = "paid";
        let lopAdd = 0;
        let paidAdd = 1.0;

        // 1. Check Approved Leave
        if (leaveInfo) {
          const isLopLeave = leaveInfo.code === "LOP";
          if (isLopLeave) {
            if (leaveInfo.isHalfDay) {
              countHD += 1;
              countHDDays += 0.5;
              if (hasPunches) {
                status = "Half Day Leave (LOP) + Worked";
                statusColor = "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800";
                leaveType = "LOP (0.5 Day Leave + 0.5 Work)";
                leaveTypeColor = "text-amber-700 dark:text-amber-400 font-semibold";
                duration = "0.5 Day LOP + 0.5 Work";
                payImpact = "+0.5 Paid / +0.5 LOP";
                payImpactType = "half";
                lopAdd = 0.5;
                paidAdd = 0.5;
                countPresent += 0.5;
              } else {
                status = "Half Day Leave (LOP) + Unexcused";
                statusColor = "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800";
                leaveType = "LOP (0.5 Day LOP + 0.5 Absent)";
                leaveTypeColor = "text-rose-700 dark:text-rose-400 font-semibold";
                duration = "1.0 Day";
                payImpact = "+1.0 LOP (Unpaid)";
                payImpactType = "lop";
                lopAdd = 1.0;
                paidAdd = 0.0;
              }
            } else {
              status = "Leave (LOP)";
              statusColor = "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800";
              leaveType = "LOP (Loss of Pay)";
              leaveTypeColor = "text-rose-700 dark:text-rose-400 font-semibold";
              duration = "1.0 Day";
              payImpact = "+1.0 LOP (Unpaid)";
              payImpactType = "lop";
              lopAdd = 1.0;
              paidAdd = 0.0;
            }
          } else {
            // Approved Paid Leave (CL, SL, EL, CO, ML, etc.)
            const rawLeaveCode = (leaveInfo.code || "LEAVE").toUpperCase().trim();
            const addDays = leaveInfo.isHalfDay ? 0.5 : 1.0;
            if (rawLeaveCode === "CL") countCL += addDays;
            else if (rawLeaveCode === "SL") countSL += addDays;
            else if (rawLeaveCode === "EL") countEL += addDays;
            else if (rawLeaveCode === "CO") countCO += addDays;
            else countOtherPaid += addDays;

            if (!leaveBreakdownMap[rawLeaveCode]) {
              leaveBreakdownMap[rawLeaveCode] = {
                code: rawLeaveCode,
                name: leaveInfo.name || rawLeaveCode,
                days: 0,
              };
            }
            leaveBreakdownMap[rawLeaveCode].days += addDays;

            if (leaveInfo.isHalfDay) {
              countHD += 1;
              countHDDays += 0.5;
              if (hasPunches) {
                status = "Present + Half Day Leave";
                statusColor = "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800";
                leaveType = `${leaveInfo.code} (Half Day)`;
                leaveTypeColor = "text-blue-700 dark:text-blue-400 font-semibold";
                duration = "0.5 Day Leave + 0.5 Work";
                payImpact = "+1.0 Paid";
                payImpactType = "paid";
                lopAdd = 0;
                paidAdd = 1.0;
                countPaidLeaves += 0.5;
                countPresent += 0.5;
              } else {
                status = "Half Day Leave + Unexcused";
                statusColor = "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800";
                leaveType = `${leaveInfo.code} (Half Day)`;
                leaveTypeColor = "text-blue-700 dark:text-blue-400 font-semibold";
                duration = "0.5 Day";
                payImpact = "+0.5 Paid / +0.5 LOP";
                payImpactType = "half";
                lopAdd = 0.5;
                paidAdd = 0.5;
                countPaidLeaves += 0.5;
              }
            } else {
              status = "Leave";
              statusColor = "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800";
              leaveType = `${leaveInfo.code} (${leaveInfo.name})`;
              leaveTypeColor = "text-blue-700 dark:text-blue-400 font-semibold";
              duration = "1.0 Day";
              payImpact = "+1.0 Paid";
              payImpactType = "paid";
              lopAdd = 0;
              paidAdd = 1.0;
              countPaidLeaves += 1.0;
            }
          }
        }
        // 2. Check Approved On Duty (OD)
        else if (odInfo) {
          if (odInfo.isHalfDay) {
            countHD += 1;
            countHDDays += 0.5;
            if (hasPunches) {
              status = "Half Day On Duty + Worked";
              statusColor = "bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/40 dark:text-purple-300 dark:border-purple-800";
              leaveType = "OD (0.5 Day OD + 0.5 Work)";
              leaveTypeColor = "text-purple-700 dark:text-purple-400 font-semibold";
              duration = "0.5 Day OD + 0.5 Work";
              payImpact = "+1.0 Paid";
              payImpactType = "paid";
              countOD += 0.5;
              countPresent += 0.5;
              lopAdd = 0;
              paidAdd = 1.0;
            } else {
              status = "Half Day On Duty + Unexcused";
              statusColor = "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800";
              leaveType = "OD (0.5 Day OD + 0.5 Absent)";
              leaveTypeColor = "text-purple-700 dark:text-purple-400 font-semibold";
              duration = "0.5 Day";
              payImpact = "+0.5 Paid / +0.5 LOP";
              payImpactType = "half";
              countOD += 0.5;
              lopAdd = 0.5;
              paidAdd = 0.5;
            }
          } else {
            status = "On Duty";
            statusColor = "bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/40 dark:text-purple-300 dark:border-purple-800";
            leaveType = "OD (On Duty)";
            leaveTypeColor = "text-purple-700 dark:text-purple-400 font-semibold";
            duration = "1.0 Day";
            payImpact = "+1.0 Paid";
            payImpactType = "paid";
            countOD += 1.0;
            lopAdd = 0;
            paidAdd = 1.0;
          }
        }
        // 3. Check Weekly Off (Sunday)
        else if (isSunday) {
          status = hasPunches ? "Weekly Off (Worked)" : "Weekly Off";
          statusColor = "bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-900/60 dark:text-slate-300 dark:border-slate-800";
          leaveType = "Sunday (WO)";
          leaveTypeColor = "text-slate-600 dark:text-slate-400 font-medium";
          duration = "1.0 Day";
          payImpact = "+1.0 Paid";
          payImpactType = "paid";
          lopAdd = 0;
          paidAdd = 1.0;
          countWeeklyOffHoliday += 1.0;
        }
        // 4. Check Company Holiday
        else if (holiday) {
          status = hasPunches ? "Holiday (Worked)" : "Holiday";
          statusColor = "bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:border-indigo-800";
          leaveType = `Holiday (${holiday.name})`;
          leaveTypeColor = "text-indigo-700 dark:text-indigo-400 font-semibold";
          duration = "1.0 Day";
          payImpact = "+1.0 Paid";
          payImpactType = "paid";
          lopAdd = 0;
          paidAdd = 1.0;
          countWeeklyOffHoliday += 1.0;
        }
        // 5. Regular Working Day
        else {
          if (hasPunches) {
            if (workHrs >= 1.0 && workHrs < 5.0) {
              status = "Half Day";
              statusColor = "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800";
              leaveType = "HD-LOP (Short Hours)";
              leaveTypeColor = "text-amber-700 dark:text-amber-400 font-semibold";
              duration = "0.5 Day";
              payImpact = "+0.5 Paid / +0.5 LOP";
              payImpactType = "half";
              lopAdd = 0.5;
              paidAdd = 0.5;
              countPresent += 0.5;
              countHD += 1;
              countHDDays += 0.5;
            } else {
              status = "Present";
              statusColor = "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800";
              leaveType = "—";
              leaveTypeColor = "text-muted-foreground";
              duration = "1.0 Day";
              payImpact = "+1.0 Paid";
              payImpactType = "paid";
              lopAdd = 0;
              paidAdd = 1.0;
              countPresent += 1.0;
            }
          } else {
            // Absent on working day with no punches
            status = "Absent";
            statusColor = "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800";
            leaveType = "LOP (Absent)";
            leaveTypeColor = "text-rose-700 dark:text-rose-400 font-semibold";
            duration = "1.0 Day";
            payImpact = "+1.0 LOP (Unpaid)";
            payImpactType = "lop";
            lopAdd = 1.0;
            paidAdd = 0.0;
          }
        }

        totalLop += lopAdd;
        totalPaid += paidAdd;

        rows.push({
          sNo: day,
          dateStr,
          formattedDate,
          dayOfWeek,
          isSunday,
          isHoliday: !!holiday,
          holidayName: holiday?.name,
          status,
          statusColor,
          leaveType,
          leaveTypeColor,
          duration,
          payImpact,
          payImpactType,
          lopAddition: lopAdd,
          paidAddition: paidAdd,
        });
      }

      return {
        rows,
        summary: {
          totalDays: daysInMonth,
          presentDays: Number(countPresent.toFixed(1)),
          paidLeaveDays: Number(countPaidLeaves.toFixed(1)),
          clDays: Number(countCL.toFixed(1)),
          slDays: Number(countSL.toFixed(1)),
          elDays: Number(countEL.toFixed(1)),
          coDays: Number(countCO.toFixed(1)),
          otherPaidLeaveDays: Number(countOtherPaid.toFixed(1)),
          hdDays: Number(countHDDays.toFixed(1)),
          hdCount: countHD,
          odDays: Number(countOD.toFixed(1)),
          weeklyOffHolidayDays: Number(countWeeklyOffHoliday.toFixed(1)),
          totalLopDays: Number(totalLop.toFixed(1)),
          netPaidDays: Number(totalPaid.toFixed(1)),
          leaveTypeBreakdown: leaveBreakdownMap,
        },
      };
    })();

  const summary: AttendanceBreakdownSummary = query.data?.summary || {
    totalDays: daysInMonth,
    presentDays: 0,
    paidLeaveDays: 0,
    clDays: 0,
    slDays: 0,
    elDays: 0,
    coDays: 0,
    otherPaidLeaveDays: 0,
    hdDays: 0,
    hdCount: 0,
    odDays: 0,
    weeklyOffHolidayDays: 0,
    totalLopDays: 0,
    netPaidDays: daysInMonth,
    leaveTypeBreakdown: {
      CL: { code: "CL", name: "Casual Leave", days: 0 },
      SL: { code: "SL", name: "Sick Leave", days: 0 },
      EL: { code: "EL", name: "Earned Leave", days: 0 },
      CO: { code: "CO", name: "Comp Off", days: 0 },
    },
  };

  return {
    ...query,
    summary,
    breakdownData: query.data,
  };
}

export function AttendanceBreakdownModal({
  isOpen,
  onClose,
  employee,
  month,
  year,
}: AttendanceBreakdownModalProps) {
  const monthName = MONTHS[month - 1] ?? "";
  const { data: breakdownData, isLoading, summary } = useAttendanceBreakdown({
    employee,
    month,
    year,
    enabled: isOpen,
  });

  const empName = getSafeString(employee?.full_name || employee?.name) || "Employee";
  const empCodeDisplay = getSafeString(employee?.emp_code || employee?.emp_id || employee?.employee_id || employee?.id) || "N/A";
  const empDept = getSafeString(employee?.department);
  const empDesig = getSafeString(employee?.designation);

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-4xl bg-card border-border max-h-[92vh] flex flex-col p-0 overflow-hidden shadow-2xl">
        {/* Header */}
        <DialogHeader className="p-4 sm:p-5 border-b border-border bg-muted/20">
          <div className="flex items-center justify-between">
            <div className="space-y-1">
              <DialogTitle className="flex items-center gap-2 text-base sm:text-lg font-bold">
                <CalendarDays className="w-5 h-5 text-primary" />
                Attendance & Leave Breakdown — {monthName} {year}
              </DialogTitle>
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <span className="font-semibold text-foreground">
                  {empName}
                </span>
                <span>•</span>
                <span className="font-mono bg-muted px-1.5 py-0.5 rounded text-[11px]">
                  {empCodeDisplay}
                </span>
                {empDept && (
                  <>
                    <span>•</span>
                    <span>{empDept}</span>
                  </>
                )}
                {empDesig && (
                  <>
                    <span>•</span>
                    <span>{empDesig}</span>
                  </>
                )}
              </div>
            </div>
            <Badge
              variant="outline"
              className="text-xs font-semibold px-2.5 py-1 border-primary/30 text-primary bg-primary/5"
            >
              {monthName} {year}
            </Badge>
          </div>
        </DialogHeader>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {/* Summary Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
            <div className="bg-muted/40 border border-border rounded-lg p-2.5 text-center">
              <div className="text-[10px] font-medium text-muted-foreground uppercase tracking-wider">
                Month Days
              </div>
              <div className="text-base font-bold font-mono mt-0.5">{summary.totalDays}</div>
            </div>

            <div className="bg-emerald-500/10 border border-emerald-500/20 rounded-lg p-2.5 text-center flex flex-col justify-between">
              <div>
                <div className="text-[10px] font-medium text-emerald-700 dark:text-emerald-400 uppercase tracking-wider">
                  Present Days
                </div>
                <div className="text-base font-bold text-emerald-700 dark:text-emerald-300 font-mono mt-0.5">
                  {summary.presentDays}
                </div>
              </div>
              {summary.hdCount > 0 ? (
                <div className="text-[9px] text-amber-700 dark:text-amber-400 font-mono mt-1 font-medium">
                  incl. {summary.hdCount} HD ({summary.hdDays}d)
                </div>
              ) : null}
            </div>

            <div className="bg-blue-500/10 border border-blue-500/20 rounded-lg p-2.5 text-center flex flex-col justify-between">
              <div>
                <div className="text-[10px] font-medium text-blue-700 dark:text-blue-400 uppercase tracking-wider">
                  Paid Leaves
                </div>
                <div className="text-base font-bold text-blue-700 dark:text-blue-300 font-mono mt-0.5">
                  {summary.paidLeaveDays}
                </div>
              </div>
              {summary.paidLeaveDays > 0 ? (
                <div className="flex items-center justify-center gap-1 mt-1 text-[9px] text-blue-700/80 dark:text-blue-300/80 font-mono flex-wrap">
                  {summary.clDays > 0 && <span>CL:{summary.clDays}</span>}
                  {summary.slDays > 0 && <span>SL:{summary.slDays}</span>}
                  {summary.elDays > 0 && <span>EL:{summary.elDays}</span>}
                  {summary.coDays > 0 && <span>CO:{summary.coDays}</span>}
                </div>
              ) : (
                <div className="text-[9px] text-muted-foreground/60 font-mono mt-1">0 leaves</div>
              )}
            </div>

            <div className="bg-purple-500/10 border border-purple-500/20 rounded-lg p-2.5 text-center">
              <div className="text-[10px] font-medium text-purple-700 dark:text-purple-400 uppercase tracking-wider">
                On Duty (OD)
              </div>
              <div className="text-base font-bold text-purple-700 dark:text-purple-300 font-mono mt-0.5">
                {summary.odDays}
              </div>
            </div>

            <div className="bg-slate-500/10 border border-slate-500/20 rounded-lg p-2.5 text-center">
              <div className="text-[10px] font-medium text-slate-700 dark:text-slate-400 uppercase tracking-wider">
                Off / Holidays
              </div>
              <div className="text-base font-bold text-slate-700 dark:text-slate-300 font-mono mt-0.5">
                {summary.weeklyOffHolidayDays}
              </div>
            </div>

            <div className="bg-amber-500/10 border border-amber-500/30 rounded-lg p-2.5 text-center">
              <div className="text-[10px] font-medium text-amber-700 dark:text-amber-400 uppercase tracking-wider">
                LOP Days
              </div>
              <div className="text-base font-bold text-amber-700 dark:text-amber-400 font-mono mt-0.5">
                {summary.totalLopDays}
              </div>
            </div>

            <div className="bg-primary/10 border border-primary/30 rounded-lg p-2.5 text-center col-span-2 sm:col-span-1">
              <div className="text-[10px] font-medium text-primary uppercase tracking-wider">
                Net Paid Days
              </div>
              <div className="text-base font-bold text-primary font-mono mt-0.5">
                {summary.netPaidDays}
              </div>
            </div>
          </div>

          {/* Leave & Attendance Types Breakdown Section */}
          <div className="bg-muted/30 border border-border/80 rounded-lg p-3">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
              <div className="flex items-center gap-2">
                <Palmtree className="w-4 h-4 text-primary" />
                <span className="text-xs font-bold text-foreground uppercase tracking-wide">
                  Leave & Attendance Types Breakdown
                </span>
                <Badge
                  variant="outline"
                  className="text-[10px] h-5 px-2 font-mono bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/30 font-semibold"
                >
                  Total Paid Leaves: {summary.paidLeaveDays} {summary.paidLeaveDays === 1 ? "Day" : "Days"}
                  {summary.hdCount > 0 && ` • ${summary.hdCount} Half ${summary.hdCount === 1 ? "Day" : "Days"} (${summary.hdDays}d)`}
                </Badge>
              </div>
              <span className="text-[11px] text-muted-foreground">
                Approved leaves and attendance impacts recorded for this month
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2">
              {/* CL */}
              <div
                className={`p-2.5 rounded-md border text-center transition-colors ${
                  summary.clDays > 0
                    ? "bg-blue-500/10 border-blue-500/30 dark:bg-blue-950/40 dark:border-blue-800"
                    : "bg-muted/20 border-dashed border-border/60 text-muted-foreground"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold text-blue-700 dark:text-blue-300 uppercase">
                    CL
                  </span>
                  <Badge variant="outline" className="text-[9px] h-3.5 px-1 font-normal border-blue-400/40 text-blue-600 dark:text-blue-300">
                    Casual
                  </Badge>
                </div>
                <div className="text-base font-bold font-mono mt-1 text-foreground">
                  {summary.clDays} <span className="text-[10px] font-normal text-muted-foreground">days</span>
                </div>
              </div>

              {/* SL */}
              <div
                className={`p-2.5 rounded-md border text-center transition-colors ${
                  summary.slDays > 0
                    ? "bg-indigo-500/10 border-indigo-500/30 dark:bg-indigo-950/40 dark:border-indigo-800"
                    : "bg-muted/20 border-dashed border-border/60 text-muted-foreground"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold text-indigo-700 dark:text-indigo-300 uppercase">
                    SL
                  </span>
                  <Badge variant="outline" className="text-[9px] h-3.5 px-1 font-normal border-indigo-400/40 text-indigo-600 dark:text-indigo-300">
                    Sick
                  </Badge>
                </div>
                <div className="text-base font-bold font-mono mt-1 text-foreground">
                  {summary.slDays} <span className="text-[10px] font-normal text-muted-foreground">days</span>
                </div>
              </div>

              {/* EL */}
              <div
                className={`p-2.5 rounded-md border text-center transition-colors ${
                  summary.elDays > 0
                    ? "bg-emerald-500/10 border-emerald-500/30 dark:bg-emerald-950/40 dark:border-emerald-800"
                    : "bg-muted/20 border-dashed border-border/60 text-muted-foreground"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-300 uppercase">
                    EL
                  </span>
                  <Badge variant="outline" className="text-[9px] h-3.5 px-1 font-normal border-emerald-400/40 text-emerald-600 dark:text-emerald-300">
                    Earned
                  </Badge>
                </div>
                <div className="text-base font-bold font-mono mt-1 text-foreground">
                  {summary.elDays} <span className="text-[10px] font-normal text-muted-foreground">days</span>
                </div>
              </div>

              {/* CO */}
              <div
                className={`p-2.5 rounded-md border text-center transition-colors ${
                  summary.coDays > 0
                    ? "bg-purple-500/10 border-purple-500/30 dark:bg-purple-950/40 dark:border-purple-800"
                    : "bg-muted/20 border-dashed border-border/60 text-muted-foreground"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold text-purple-700 dark:text-purple-300 uppercase">
                    CO
                  </span>
                  <Badge variant="outline" className="text-[9px] h-3.5 px-1 font-normal border-purple-400/40 text-purple-600 dark:text-purple-300">
                    Comp Off
                  </Badge>
                </div>
                <div className="text-base font-bold font-mono mt-1 text-foreground">
                  {summary.coDays} <span className="text-[10px] font-normal text-muted-foreground">days</span>
                </div>
              </div>

              {/* HD (Half Day) */}
              <div
                className={`p-2.5 rounded-md border text-center transition-colors ${
                  summary.hdCount > 0
                    ? "bg-amber-500/10 border-amber-500/30 dark:bg-amber-950/40 dark:border-amber-800"
                    : "bg-muted/20 border-dashed border-border/60 text-muted-foreground"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold text-amber-700 dark:text-amber-300 uppercase">
                    HD
                  </span>
                  <Badge variant="outline" className="text-[9px] h-3.5 px-1 font-normal border-amber-400/40 text-amber-600 dark:text-amber-400">
                    Half Day
                  </Badge>
                </div>
                <div className="text-base font-bold font-mono mt-1 text-foreground">
                  {summary.hdCount} <span className="text-[10px] font-normal text-muted-foreground">({summary.hdDays}d)</span>
                </div>
              </div>

              {/* LOP */}
              <div
                className={`p-2.5 rounded-md border text-center transition-colors col-span-2 sm:col-span-1 ${
                  summary.totalLopDays > 0
                    ? "bg-rose-500/10 border-rose-500/30 dark:bg-rose-950/40 dark:border-rose-800"
                    : "bg-muted/20 border-dashed border-border/60 text-muted-foreground"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold text-rose-700 dark:text-rose-300 uppercase">
                    LOP
                  </span>
                  <Badge variant="outline" className="text-[9px] h-3.5 px-1 font-normal border-rose-400/40 text-rose-600 dark:text-rose-400">
                    Unpaid
                  </Badge>
                </div>
                <div className="text-base font-bold font-mono mt-1 text-rose-700 dark:text-rose-400">
                  {summary.totalLopDays} <span className="text-[10px] font-normal text-muted-foreground">days</span>
                </div>
              </div>
            </div>
          </div>

          {/* Table Container */}
          {isLoading ? (
            <div className="py-16 flex flex-col items-center justify-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="w-6 h-6 animate-spin text-primary" />
              <span>Analyzing attendance records & leave types…</span>
            </div>
          ) : (
            <div className="border border-border rounded-lg overflow-hidden">
              <div className="max-h-[50vh] overflow-y-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-muted/80 text-muted-foreground sticky top-0 z-10 border-b border-border shadow-xs">
                    <tr>
                      <th className="py-2.5 px-3 font-semibold text-center w-12">S.No</th>
                      <th className="py-2.5 px-3 font-semibold w-44">Date & Day</th>
                      <th className="py-2.5 px-3 font-semibold w-36">Status</th>
                      <th className="py-2.5 px-3 font-semibold">Leave Type</th>
                      <th className="py-2.5 px-3 font-semibold text-center w-28">Duration</th>
                      <th className="py-2.5 px-3 font-semibold text-right w-36">Salary Impact</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {(breakdownData?.rows || []).map((row) => (
                      <tr
                        key={row.sNo}
                        className={`hover:bg-muted/40 transition-colors ${
                          row.isSunday
                            ? "bg-muted/15"
                            : row.payImpactType === "lop"
                            ? "bg-rose-500/[0.04]"
                            : row.payImpactType === "half"
                            ? "bg-amber-500/[0.04]"
                            : ""
                        }`}
                      >
                        {/* S.No */}
                        <td className="py-2 px-3 text-center font-mono text-muted-foreground text-[11px]">
                          {row.sNo}
                        </td>

                        {/* Date & Day */}
                        <td className="py-2 px-3 font-mono">
                          <span
                            className={`font-medium ${
                              row.isSunday ? "text-slate-500 dark:text-slate-400 font-semibold" : "text-foreground"
                            }`}
                          >
                            {row.formattedDate}
                          </span>
                        </td>

                        {/* Status */}
                        <td className="py-2 px-3">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium border ${row.statusColor}`}
                          >
                            {row.status}
                          </span>
                        </td>

                        {/* Leave Type */}
                        <td className="py-2 px-3">
                          <span className={`text-xs ${row.leaveTypeColor}`}>{row.leaveType}</span>
                        </td>

                        {/* Duration */}
                        <td className="py-2 px-3 text-center font-mono text-[11px] text-muted-foreground">
                          {row.duration}
                        </td>

                        {/* Salary Impact */}
                        <td className="py-2 px-3 text-right font-mono font-semibold text-xs">
                          {row.payImpactType === "paid" && (
                            <span className="text-emerald-700 dark:text-emerald-400">
                              {row.payImpact}
                            </span>
                          )}
                          {row.payImpactType === "half" && (
                            <span className="text-amber-700 dark:text-amber-400">
                              {row.payImpact}
                            </span>
                          )}
                          {row.payImpactType === "lop" && (
                            <span className="text-rose-700 dark:text-rose-400">
                              {row.payImpact}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <DialogFooter className="p-3 sm:p-4 border-t border-border bg-muted/10 flex items-center justify-between gap-2 flex-wrap">
          <div className="text-[11px] text-muted-foreground flex items-center gap-1.5 flex-wrap">
            <Sparkles className="w-3.5 h-3.5 text-primary shrink-0" />
            <span>
              Calculated Breakdown: <strong>{summary.totalLopDays} LOP Days</strong> |{" "}
              <strong>{summary.netPaidDays} Paid Days</strong>
              {summary.paidLeaveDays > 0 && (
                <span className="ml-1 text-muted-foreground">
                  (Leaves: {[
                    summary.clDays > 0 ? `${summary.clDays} CL` : null,
                    summary.slDays > 0 ? `${summary.slDays} SL` : null,
                    summary.elDays > 0 ? `${summary.elDays} EL` : null,
                    summary.coDays > 0 ? `${summary.coDays} CO` : null,
                  ].filter(Boolean).join(" • ")})
                </span>
              )}
              {summary.hdCount > 0 && (
                <span className="ml-1 text-amber-700 dark:text-amber-400 font-semibold">
                  • {summary.hdCount} Half {summary.hdCount === 1 ? "Day" : "Days"} (HD: {summary.hdDays}d)
                </span>
              )}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 text-xs"
              onClick={onClose}
            >
              Close
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
