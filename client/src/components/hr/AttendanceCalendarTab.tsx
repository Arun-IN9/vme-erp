import React, { useState, useMemo, useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { format, differenceInDays, addDays, subDays, startOfMonth, endOfMonth } from "date-fns";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { Edit2, Calendar, CheckCircle2, BadgeCheck, MapPin, PartyPopper, Upload, AlertCircle, Clock } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { fetchVendorTransactions } from "@/lib/attendance-api";
import { isDesignatedPunchForEmployee } from "@/lib/attendance-shift-calc";
import { useDatabaseEmployees, getDatabaseEmployee, getCanonicalEmpCode } from "@/lib/db-employees";
import { CompanyHoliday, useCompanyHolidays, createHolidayMap } from "@/lib/holidays";
import {
  ColumnFilterHeader,
  emptyColumnFilterState,
  applyColumnFilters,
  type ColumnFilterState,
} from "@/components/ui/column-filter";

interface AttendanceCalendarTabProps {
  dateRange?: { from: Date; to: Date };
  empMap: Map<string, any>;
  filteredRawTransactions: any[];
  searchTerm: string; // Emp Code, Name, Contractor, Department
  searchTermDept?: string; // Department Name or Secondary Search
  searchTermSecondary?: string; // Secondary Search
  readOnly?: boolean; // When true, only view details without regularization edit form
  viewMode?: "attendance" | "working_hours";
  onCountChange?: (count: number) => void;
  dataRef?: React.MutableRefObject<any[]>;
}

const parsePunchDate = (pt: string | Date | null | undefined): Date => {
  if (!pt) return new Date();
  if (pt instanceof Date) return pt;
  const str = String(pt).trim();
  if (str.endsWith("Z") || (str.includes("+") && str.length > 15)) {
    return new Date(str);
  }
  const match = str.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s](\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (match) {
    const y = parseInt(match[1], 10);
    const m = parseInt(match[2], 10) - 1;
    const d = parseInt(match[3], 10);
    const hh = match[4] ? parseInt(match[4], 10) : 0;
    const mm = match[5] ? parseInt(match[5], 10) : 0;
    const ss = match[6] ? parseInt(match[6], 10) : 0;
    return new Date(y, m, d, hh, mm, ss);
  }
  const matchDmy = str.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})(?:[T\s](\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (matchDmy) {
    const d = parseInt(matchDmy[1], 10);
    const m = parseInt(matchDmy[2], 10) - 1;
    const y = parseInt(matchDmy[3], 10);
    const hh = matchDmy[4] ? parseInt(matchDmy[4], 10) : 0;
    const mm = matchDmy[5] ? parseInt(matchDmy[5], 10) : 0;
    const ss = matchDmy[6] ? parseInt(matchDmy[6], 10) : 0;
    return new Date(y, m, d, hh, mm, ss);
  }
  return new Date(str);
};

function formatCompOffReasonText(reason: string | null | undefined): string {
  if (!reason) return "—";
  return reason.replace(/\[(?:Earned|Comp Off Date):\s*(\d{4}\s*[-/]\s*\d{1,2}\s*[-/]\s*\d{1,2})\s*\|\s*(\d+(?:\.\d+)?)\s*hrs\]/gi, (match, dateRaw, hrsStr) => {
    const parts = dateRaw.split(/[-/]/).map((s: string) => s.trim());
    const formattedDate = parts.length === 3 ? `${parts[0]}-${parts[1].padStart(2, "0")}-${parts[2].padStart(2, "0")}` : dateRaw.replace(/\s+/g, "");
    const hrsNum = parseFloat(hrsStr);
    if (!isNaN(hrsNum)) {
      const h = Math.floor(hrsNum);
      const m = Math.round((hrsNum - h) * 60);
      const formattedTime = m > 0 ? `${h}h ${m}m` : `${h}h`;
      return `[Earned: ${formattedDate} | ${formattedTime}]`;
    }
    return `[Earned: ${formattedDate} | ${hrsStr} hrs]`;
  });
}

export function AttendanceCalendarTab({
  dateRange: propDateRange,
  empMap,
  filteredRawTransactions,
  searchTerm,
  searchTermDept = "",
  searchTermSecondary = "",
  readOnly = false,
  viewMode = "attendance",
  onCountChange,
  dataRef,
}: AttendanceCalendarTabProps) {
  const qc = useQueryClient();
  const { data: dbEmployeesMap } = useDatabaseEmployees();
  const { data: companyHolidays = [] } = useCompanyHolidays();
  const holidayMap = useMemo(() => createHolidayMap(companyHolidays), [companyHolidays]);
  const [colState, setColState] = useState<ColumnFilterState>(emptyColumnFilterState);

  // Calculate start, end, and all days from propDateRange
  const { calStartDate, calEndDate, days, startDateStr, endDateStr } = useMemo(() => {
    const startD = propDateRange?.from || startOfMonth(new Date());
    const endD = propDateRange?.to || propDateRange?.from || endOfMonth(new Date());
    const sStr = format(startD, "yyyy-MM-dd");
    const eStr = format(endD, "yyyy-MM-dd");
    const count = differenceInDays(endD, startD) + 1;
    const dArray = Array.from({ length: Math.max(1, count) }, (_, i) => addDays(startD, i));

    return {
      calStartDate: startD,
      calEndDate: endD,
      days: dArray,
      startDateStr: sStr,
      endDateStr: eStr,
    };
  }, [propDateRange]);

  // Local state to store overrides until a real backend table is created (kept for backward compat)
  const [manualOverrides, setManualOverrides] = useState<Record<string, { status: string; reason: string }>>({})

  // Fetch persisted HR attendance overrides from the database
  const { data: persistedOverrides = [], refetch: refetchOverrides } = useQuery({
    queryKey: ["hr_attendance_overrides_calendar", startDateStr, endDateStr],
    staleTime: 5 * 60 * 1000,
    gcTime: 15 * 60 * 1000,
    queryFn: async () => {
      const { data } = await (supabase as any)
        .from("hr_attendance_overrides")
        .select("*")
        .gte("attendance_date", startDateStr)
        .lte("attendance_date", endDateStr);
      return data || [];
    },
  });

  // Build a quick lookup map: "empCode_dateStr" -> override record
  const persistedOverridesMap = useMemo(() => {
    const m = new Map<string, any>();
    persistedOverrides.forEach((ov: any) => {
      const dateStr = (ov.attendance_date || "").split("T")[0];
      const rawId = String(ov.employee_id || "").trim();
      const canonical = getCanonicalEmpCode(rawId, dbEmployeesMap);
      if (canonical) m.set(`${canonical}_${dateStr}`, ov);
      if (rawId) m.set(`${rawId}_${dateStr}`, ov);
    });
    return m;
  }, [persistedOverrides, dbEmployeesMap]);

  const calculatePunchHours = (
    inStr?: string,
    outStr?: string,
    inDateStr?: string,
    outDateStr?: string
  ): number => {
    if (!inStr || !outStr || inStr === "—" || outStr === "—") return 0;
    try {
      const parseDateTime = (raw: string, fallbackDate?: string): Date | null => {
        const trimmed = raw.trim();
        const datePrefixMatch = trimmed.match(/^(\d{4}-\d{2}-\d{2})(?:[T\s]+(.+))?$/);
        const datePart = datePrefixMatch?.[1] || fallbackDate;
        const timePart = (datePrefixMatch?.[2] ?? trimmed).trim();
        const match = timePart.match(/(\d{1,2})[:.](\d{2})(?:\s*(AM|PM))?/i);
        if (!match) return null;

        let h = parseInt(match[1], 10);
        const m = parseInt(match[2], 10);
        if (isNaN(h) || isNaN(m) || m < 0 || m > 59) return null;

        const period = match[3]?.toUpperCase() as "AM" | "PM" | undefined;
        if (period) {
          if (h < 1 || h > 12) return null;
          if (period === "PM" && h < 12) h += 12;
          if (period === "AM" && h === 12) h = 0;
        } else if (h < 0 || h > 23) {
          return null;
        }

        if (datePart) {
          const [y, mo, d] = datePart.split("-").map(Number);
          if (y && mo && d) return new Date(y, mo - 1, d, h, m, 0);
        }
        return new Date(2000, 0, 1, h, m, 0);
      };

      const dIn = parseDateTime(inStr, inDateStr);
      const dOut = parseDateTime(outStr, outDateStr || inDateStr);
      if (dIn && dOut && dOut.getTime() > dIn.getTime()) {
        return (dOut.getTime() - dIn.getTime()) / (1000 * 60 * 60);
      }
    } catch (e) { }
    return 0;
  };

  // Fetch full month's biometric transactions only if parent did not already supply them
  const hasParentTransactions = Boolean(filteredRawTransactions && filteredRawTransactions.length > 0);
  const { data: monthTxResp, isLoading: isTxLoading } = useQuery({
    queryKey: ["vendor_transactions_calendar_tab", startDateStr, endDateStr],
    enabled: !hasParentTransactions,
    staleTime: 5 * 60 * 1000,
    gcTime: 15 * 60 * 1000,
    queryFn: async () => {
      const prevDay = format(subDays(calStartDate, 1), "yyyy-MM-dd");
      const nextDay = format(addDays(calEndDate, 1), "yyyy-MM-dd");
      return fetchVendorTransactions({
        startTime: `${prevDay} 00:00:00`,
        endTime: `${nextDay} 23:59:59`,
        pageSize: 10000,
      });
    },
  });

  const activeRawTransactions = useMemo(() => {
    if (filteredRawTransactions && filteredRawTransactions.length > 0) {
      return filteredRawTransactions;
    }
    if (monthTxResp?.data && Array.isArray(monthTxResp.data) && monthTxResp.data.length > 0) {
      return monthTxResp.data;
    }
    return [];
  }, [monthTxResp?.data, filteredRawTransactions]);

  // Fetch Leave Types for regularization sync
  const { data: leaveTypes = [] } = useQuery({
    queryKey: ["hr_leave_types_calendar"],
    staleTime: 10 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
    queryFn: async () => {
      const { data } = await (supabase as any).from("hr_leave_types").select("*");
      return data || [];
    }
  });

  // Fetch HR Approvals (Leaves, Permissions, ODs, LOPs, Missing Punches) for the entire month
  const { data: approvalsData = { leaves: [], perms: [], ods: [], missingPunches: [] }, isLoading: isApprovalsLoading, refetch: refetchApprovals } = useQuery({
    queryKey: ["hr_approvals_calendar", startDateStr, endDateStr],
    staleTime: 5 * 60 * 1000,
    gcTime: 15 * 60 * 1000,
    queryFn: async () => {
      const [leaves, perms, ods, missingPunches] = await Promise.all([
        (supabase as any).from("hr_leave_requests").select("*, type:hr_leave_types(code, name)").in("status", ["approved"]).lte("start_date", `${endDateStr}T23:59:59`).gte("end_date", startDateStr),
        (supabase as any).from("hr_permission_requests").select("*").in("status", ["approved"]).gte("perm_date", startDateStr).lte("perm_date", endDateStr),
        (supabase as any).from("hr_od_requests").select("*").in("status", ["approved"]).gte("od_date", startDateStr).lte("od_date", endDateStr),
        (supabase as any).from("hr_missing_punch_requests").select("*").in("status", ["approved", "pending"]).gte("request_date", startDateStr).lte("request_date", endDateStr)
      ]);
      return {
        leaves: leaves.data || [],
        perms: perms.data || [],
        ods: ods.data || [],
        missingPunches: missingPunches.data || []
      };
    }
  });

  const calendarData = useMemo(() => {
    // Pre-calculate Day Metadata once to avoid repeatedly formatting dates in loops
    const dayMetadata = days.map((d) => {
      const dStr = format(d, "yyyy-MM-dd");
      return {
        date: d,
        dStr,
        isHoliday: holidayMap.has(dStr),
        holidayObj: holidayMap.get(dStr),
        isSunday: d.getDay() === 0,
      };
    });

    // 1. Organize Raw Transactions by Emp and Date with actual Date objects
    const txByEmpDate = new Map<string, Map<string, { ins: Date[]; outs: Date[] }>>();

    const addTxToMap = (code: string, dateStr: string, pDate: Date, state: string) => {
      if (!txByEmpDate.has(code)) txByEmpDate.set(code, new Map());
      const dateMap = txByEmpDate.get(code)!;
      if (!dateMap.has(dateStr)) dateMap.set(dateStr, { ins: [], outs: [] });
      const group = dateMap.get(dateStr)!;
      if (state === "1") group.outs.push(pDate);
      else group.ins.push(pDate);
    };

    activeRawTransactions.forEach((tx: any) => {
      if (!tx.punch_time) return;
      const rawCode = String(tx.emp_code || "").trim();
      if (!rawCode) return;
      const canonical = getCanonicalEmpCode(rawCode, dbEmployeesMap);
      const pDate = parsePunchDate(tx.punch_time);
      if (isNaN(pDate.getTime())) return;
      const dateStr = format(pDate, "yyyy-MM-dd");

      const dbEmp = getDatabaseEmployee(dbEmployeesMap, canonical || rawCode);
      const designated = isDesignatedPunchForEmployee(tx, dbEmp);
      if (!designated.isEligible) return;

      const effectiveState = designated.state;

      if (canonical) addTxToMap(canonical, dateStr, pDate, effectiveState);
      addTxToMap(rawCode, dateStr, pDate, effectiveState);
      if (!isNaN(Number(rawCode))) addTxToMap(String(parseInt(rawCode, 10)), dateStr, pDate, effectiveState);
      if (rawCode.length < 5 && !isNaN(Number(rawCode))) addTxToMap(rawCode.padStart(5, "0"), dateStr, pDate, effectiveState);
    });

    // Pre-sort punches once per group so we never sort repeatedly in matrix generation
    txByEmpDate.forEach((dateMap) => {
      dateMap.forEach((group) => {
        group.ins.sort((a, b) => a.getTime() - b.getTime());
        group.outs.sort((a, b) => a.getTime() - b.getTime());
      });
    });

    // Pre-index Approvals into fast O(1) hash maps
    const leavesMap = new Map<string, any>();
    (approvalsData.leaves || []).forEach((l: any) => {
      if (!l.start_date || !l.end_date) return;
      const lStartStr = l.start_date.split("T")[0];
      const lEndStr = l.end_date.split("T")[0];
      const canonicalCode = getCanonicalEmpCode(l.employee_id, dbEmployeesMap);
      const rawId = String(l.employee_id || "").trim();

      const startDay = new Date(lStartStr < startDateStr ? startDateStr : lStartStr);
      const endDay = new Date(lEndStr > endDateStr ? endDateStr : lEndStr);

      if (!isNaN(startDay.getTime()) && !isNaN(endDay.getTime())) {
        const cur = new Date(startDay);
        while (cur <= endDay) {
          const curStr = format(cur, "yyyy-MM-dd");
          if (canonicalCode) leavesMap.set(`${canonicalCode}_${curStr}`, l);
          if (rawId) leavesMap.set(`${rawId}_${curStr}`, l);
          cur.setDate(cur.getDate() + 1);
        }
      }
    });

    const permsMap = new Map<string, any>();
    (approvalsData.perms || []).forEach((p: any) => {
      if (!p.perm_date) return;
      const canonicalCode = getCanonicalEmpCode(p.employee_id, dbEmployeesMap);
      const rawId = String(p.employee_id || "").trim();
      if (canonicalCode) permsMap.set(`${canonicalCode}_${p.perm_date}`, p);
      if (rawId) permsMap.set(`${rawId}_${p.perm_date}`, p);
    });

    const odsMap = new Map<string, any>();
    (approvalsData.ods || []).forEach((o: any) => {
      if (!o.od_date) return;
      const canonicalCode = getCanonicalEmpCode(o.employee_id, dbEmployeesMap);
      const rawId = String(o.employee_id || "").trim();
      if (canonicalCode) odsMap.set(`${canonicalCode}_${o.od_date}`, o);
      if (rawId) odsMap.set(`${rawId}_${o.od_date}`, o);
    });

    const approvedMpMap = new Map<string, any>();
    const pendingMpMap = new Map<string, any>();
    (approvalsData.missingPunches || []).forEach((m: any) => {
      if (!m.request_date) return;
      const canonicalCode = getCanonicalEmpCode(m.employee_id, dbEmployeesMap);
      const rawId = String(m.employee_id || "").trim();
      if (m.status === "approved") {
        if (canonicalCode) approvedMpMap.set(`${canonicalCode}_${m.request_date}`, m);
        if (rawId) approvedMpMap.set(`${rawId}_${m.request_date}`, m);
      } else if (m.status === "pending") {
        if (canonicalCode) pendingMpMap.set(`${canonicalCode}_${m.request_date}`, m);
        if (rawId) pendingMpMap.set(`${rawId}_${m.request_date}`, m);
      }
    });

    // 2. Build final rows
    const rows: any[] = [];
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

    const term1 = searchTerm.trim().toLowerCase();
    const term2 = (searchTermSecondary || searchTermDept || "").trim().toLowerCase();
    const todayStr = format(new Date(), "yyyy-MM-dd");

    allCodes.forEach((empCode) => {
      const cleanEmpCode = empCode;
      const dbEmp = getDatabaseEmployee(dbEmployeesMap, empCode);
      const emp = empMap.get(cleanEmpCode) || empMap.get(String(parseInt(cleanEmpCode, 10))) || {};

      const firstName = emp.first_name || "";
      const lastName = emp.last_name || "";
      const empName = dbEmp?.name || `${firstName} ${lastName}`.trim() || emp.name || empCode || "—";
      const contractorName = dbEmp?.contractor || (emp.category === "staff" ? "Staff" : emp.category || "—");

      let deptName = dbEmp?.department;
      if (!deptName || deptName === "—") {
        deptName = typeof emp.department === "object" ? emp.department?.dept_name || emp.department?.name : emp.department || emp.dept_name || "—";
      }
      deptName = deptName || "—";

      // Generic matches check for a term against all relevant row text
      const matchesTerm = (t: string) => {
        return (
          empCode.toLowerCase().includes(t) ||
          empName.toLowerCase().includes(t) ||
          contractorName.toLowerCase().includes(t) ||
          deptName.toLowerCase().includes(t)
        );
      };

      // Filter by Search Term 1
      if (term1 && !matchesTerm(term1)) {
        return; // skip
      }

      // Filter by Search Term 2
      if (term2 && !matchesTerm(term2)) {
        return; // skip
      }

      const rowEvents: Record<string, { status: string; workHrs?: number; reason?: string; isManual?: boolean; actualIn?: string; actualOut?: string; compOffDetails?: any; halfDayLeaveDetails?: any; odDetails?: any; punches?: Array<{ time: string; type: "IN" | "OUT" }> }> = {};

      const empTxMap = txByEmpDate.get(cleanEmpCode);

      dayMetadata.forEach(({ dStr, isHoliday, holidayObj, isSunday }) => {
        const overrideKey = `${empCode}_${dStr}`;

        if (manualOverrides[overrideKey]) {
          rowEvents[dStr] = {
            status: manualOverrides[overrideKey].status,
            reason: manualOverrides[overrideKey].reason,
            isManual: true
          };
          return;
        }

        if (dStr > todayStr) {
          if (isHoliday) {
            rowEvents[dStr] = { status: "Holiday", reason: holidayObj?.name };
            return;
          }
          if (isSunday) {
            rowEvents[dStr] = { status: "Week Off" };
            return;
          }
          rowEvents[dStr] = { status: "" };
          return;
        }

        // Check for persisted HR override first (HD/MP overrides only)
        const persistedOverride = persistedOverridesMap.get(`${cleanEmpCode}_${dStr}`);
        if (persistedOverride) {
          const oWorkHrs = calculatePunchHours(persistedOverride.updated_check_in, persistedOverride.updated_check_out);
          rowEvents[dStr] = {
            status: persistedOverride.updated_status,
            reason: persistedOverride.reason,
            isManual: true,
            actualIn: persistedOverride.updated_check_in,
            actualOut: persistedOverride.updated_check_out,
            workHrs: oWorkHrs > 0 ? Math.round(oWorkHrs * 100) / 100 : undefined,
            punches: [
              ...(persistedOverride.updated_check_in && persistedOverride.updated_check_in !== "—" ? [{ time: persistedOverride.updated_check_in, type: "IN" as const }] : []),
              ...(persistedOverride.updated_check_out && persistedOverride.updated_check_out !== "—" ? [{ time: persistedOverride.updated_check_out, type: "OUT" as const }] : []),
            ],
          };
          return;
        }

        const txGroup = empTxMap?.get(dStr);
        const firstIn = txGroup?.ins && txGroup.ins.length > 0 ? txGroup.ins[0] : null;
        const lastOut = txGroup?.outs && txGroup.outs.length > 0 ? txGroup.outs[txGroup.outs.length - 1] : null;

        const hasLeave = leavesMap.get(`${cleanEmpCode}_${dStr}`);
        const hasPerm = permsMap.get(`${cleanEmpCode}_${dStr}`);
        const hasOD = odsMap.get(`${cleanEmpCode}_${dStr}`);
        const hasApprovedMP = approvedMpMap.get(`${cleanEmpCode}_${dStr}`);
        const hasPendingMP = pendingMpMap.get(`${cleanEmpCode}_${dStr}`);

        // LOP check (Assuming leave type "LOP" or "Loss of Pay")
        const isLOP = hasLeave && (hasLeave.type?.name?.toLowerCase().includes("lop") || hasLeave.type?.name?.toLowerCase().includes("loss of pay"));

        // Calculate work hours for HD (Half Day) logic (< 5 hrs = HD)
        let workHrs = 0;
        if (hasApprovedMP) {
          const mInStr = hasApprovedMP.missing_check_in || hasApprovedMP.actual_check_in;
          const mOutStr = hasApprovedMP.missing_check_out || hasApprovedMP.actual_check_out;
          workHrs = calculatePunchHours(mInStr, mOutStr);
        } else if (firstIn && lastOut && lastOut > firstIn) {
          workHrs = (lastOut.getTime() - firstIn.getTime()) / (1000 * 60 * 60);
        }

        let finalStatus = "Absent";
        const hasOtherApproval = Boolean(hasOD || hasLeave || hasPerm);

        const isCO = hasLeave && (hasLeave.type?.code === 'CO' || hasLeave.leave_type?.code === 'CO');
        const isHalfDayCO = isCO && hasLeave.days === 0.5;
        const isHalfDayLeave = hasLeave && !isCO && hasLeave.days === 0.5;
        const isHalfDayOD = Boolean(hasOD && (String(hasOD.purpose || "").includes("[Half Day]") || (workHrs > 0 && workHrs < 5.0)));

        const regStatusMatch = hasApprovedMP?.reason?.match(/\[HR Regularization:\s*([^\]]+)\]/i);
        const regularizedStatus = regStatusMatch ? regStatusMatch[1].trim() : null;

        if (regularizedStatus) {
          finalStatus = regularizedStatus;
        } else if (isHalfDayCO) {
          finalStatus = "Half Day (CO)";
        } else if (isCO) {
          finalStatus = "Present (CO)";
        } else if (isHalfDayLeave) {
          const lCode = hasLeave.type?.code || hasLeave.leave_type?.code || "Leave";
          finalStatus = `Half Day (${lCode})`;
        } else if (isHalfDayOD) {
          finalStatus = "Half Day (OD)";
        } else if (isHoliday) {
          // Holiday date:
          if (hasLeave) {
            const lCode = hasLeave.type?.code || hasLeave.leave_type?.code;
            finalStatus = isLOP ? "LOP" : lCode ? `Leave (${lCode})` : "Leave";
          } else if (hasOD) {
            finalStatus = "OD";
          } else if (hasPerm) {
            finalStatus = (firstIn || lastOut) ? "Present & Permission" : "Permission";
          } else if (hasApprovedMP) {
            finalStatus = workHrs >= 5.0 ? "Present (Holiday)" : "Half Day";
          } else if (firstIn && lastOut) {
            if (workHrs > 0 && workHrs < 5.0) {
              finalStatus = "Half Day";
            } else {
              finalStatus = "Present (Holiday)";
            }
          } else if ((firstIn && !lastOut) || (!firstIn && lastOut) || hasPendingMP) {
            finalStatus = "Missed Punch";
          } else {
            finalStatus = "Holiday";
          }
        } else if (hasApprovedMP) {
          // Missing punch approved by HR:
          // Changes from MP to Present (P) only if work hours > 5 hrs, else Half Day (HD)
          if (workHrs > 5.0 || hasOtherApproval) {
            finalStatus = "Present";
          } else {
            finalStatus = "Half Day";
          }
        } else if (hasLeave) {
          const lCode = hasLeave.type?.code || hasLeave.leave_type?.code;
          finalStatus = isLOP ? "LOP" : lCode ? `Leave (${lCode})` : "Leave";
        } else if (hasOD) {
          finalStatus = (firstIn && lastOut) ? "Present & OD" : (isHalfDayOD ? "Half Day (OD)" : "OD");
        } else if (hasPerm) {
          finalStatus = (firstIn || lastOut) ? "Present & Permission" : "Permission";
        } else if ((firstIn && lastOut)) {
          if (workHrs > 0 && workHrs < 5.0 && !hasOtherApproval) finalStatus = "Half Day";
          else finalStatus = "Present";
        } else if ((firstIn && !lastOut) || (!firstIn && lastOut) || hasPendingMP) {
          finalStatus = "Missed Punch";
        } else if (isSunday) {
          finalStatus = "Week Off";
        } else {
          // No check in/out and not Sunday
          finalStatus = "Absent";
        }

        const formatPunchTime = (pDate: Date | null) => (pDate ? format(pDate, "hh:mm a") : "—");

        let compOffPayload: any = undefined;
        if (isCO) {
          const earnedMatch = hasLeave?.reason?.match(/\[(?:Earned|Comp Off Date):\s*(\d{4}\s*[-/]\s*\d{1,2}\s*[-/]\s*\d{1,2})/i);
          let earnedDateStr: string | null = null;
          if (earnedMatch) {
            const parts = earnedMatch[1].split(/[-/]/).map((s: string) => s.trim());
            if (parts.length === 3) {
              earnedDateStr = `${parts[0]}-${parts[1].padStart(2, "0")}-${parts[2].padStart(2, "0")}`;
            } else {
              earnedDateStr = earnedMatch[1].replace(/\s+/g, "");
            }
          }
          let earnedIn = "—";
          let earnedOut = "—";
          if (earnedDateStr) {
            const eTxGroup =
              txByEmpDate.get(cleanEmpCode)?.get(earnedDateStr) ||
              txByEmpDate.get(String(parseInt(cleanEmpCode, 10)))?.get(earnedDateStr) ||
              (empCode ? txByEmpDate.get(empCode)?.get(earnedDateStr) : undefined);

            const eIns = eTxGroup?.ins || [];
            const eOuts = eTxGroup?.outs || [];
            if (eIns.length > 0) earnedIn = format(eIns[0], "hh:mm a");
            if (eOuts.length > 0) earnedOut = format(eOuts[eOuts.length - 1], "hh:mm a");
          }
          compOffPayload = {
            ...hasLeave,
            appliedDate: dStr,
            earnedDate: earnedDateStr,
            earnedIn,
            earnedOut,
          };
        }

        let halfDayLeavePayload: any = undefined;
        if (isHalfDayLeave) {
          halfDayLeavePayload = {
            ...hasLeave,
            appliedDate: dStr,
          };
        }

        let odPayload: any = undefined;
        if (hasOD) {
          odPayload = {
            ...hasOD,
            appliedDate: dStr,
            isHalfDay: isHalfDayOD,
            duration: isHalfDayOD ? "0.5 Half Day (Approved)" : "1.0 Full Day (Approved)"
          };
        }

        const punchesList: Array<{ time: string; type: "IN" | "OUT" }> = [];
        if (txGroup) {
          (txGroup.ins || []).forEach((t: Date) => punchesList.push({ time: formatPunchTime(t), type: "IN" }));
          (txGroup.outs || []).forEach((t: Date) => punchesList.push({ time: formatPunchTime(t), type: "OUT" }));
        }

        rowEvents[dStr] = {
          status: finalStatus,
          workHrs: Math.round(workHrs * 100) / 100,
          actualIn: formatPunchTime(firstIn),
          actualOut: formatPunchTime(lastOut),
          compOffDetails: compOffPayload,
          halfDayLeaveDetails: halfDayLeavePayload,
          odDetails: odPayload,
          punches: punchesList,
        };
      });

      rows.push({
        empCode,
        empName,
        contractorName: contractorName || "—",
        deptName: deptName || "—",
        events: rowEvents
      });
    });

    const sortedRows = rows.sort((a, b) => {
      const deptA = String(a.deptName || "").trim();
      const deptB = String(b.deptName || "").trim();
      if (deptA !== deptB) {
        return deptA.localeCompare(deptB, undefined, { sensitivity: "base" });
      }
      const codeA = String(a.empCode || "").trim();
      const codeB = String(b.empCode || "").trim();
      const numA = Number(codeA);
      const numB = Number(codeB);
      if (!isNaN(numA) && !isNaN(numB)) {
        return numA - numB;
      }
      return codeA.localeCompare(codeB, undefined, { numeric: true, sensitivity: "base" });
    });

    return applyColumnFilters(sortedRows, colState, (r, key) => String((r as any)[key] ?? ""));
  }, [empMap, activeRawTransactions, approvalsData, days, searchTerm, searchTermDept, searchTermSecondary, manualOverrides, persistedOverridesMap, dbEmployeesMap, holidayMap, startDateStr, endDateStr, colState]);

  const [currentPage, setCurrentPage] = useState(1);
  const [rowsPerPage, setRowsPerPage] = useState(20);

  const totalItems = calendarData.length;
  const totalPages = Math.ceil(totalItems / rowsPerPage) || 1;

  if (dataRef) {
    dataRef.current = calendarData;
  }

  useEffect(() => {
    onCountChange?.(calendarData.length);
  }, [calendarData.length, onCountChange]);

  const paginatedData = useMemo(() => {
    return calendarData.slice((currentPage - 1) * rowsPerPage, currentPage * rowsPerPage);
  }, [calendarData, currentPage, rowsPerPage]);

  const [compOffModal, setCompOffModal] = useState<{
    isOpen: boolean;
    empCode: string;
    empName: string;
    deptName: string;
    date: string;
    duration: string;
    reason: string;
    actualIn: string;
    actualOut: string;
    earnedDate?: string | null;
    earnedIn?: string;
    earnedOut?: string;
    details: any;
  } | null>(null);

  const [halfDayLeaveModal, setHalfDayLeaveModal] = useState<{
    isOpen: boolean;
    empCode: string;
    empName: string;
    deptName: string;
    date: string;
    duration: string;
    leaveType: string;
    leaveCode: string;
    reason: string;
    actualIn: string;
    actualOut: string;
    details: any;
  } | null>(null);

  const [odModal, setOdModal] = useState<{
    isOpen: boolean;
    empCode: string;
    empName: string;
    deptName: string;
    date: string;
    duration: string;
    location: string;
    purpose: string;
    actualIn: string;
    actualOut: string;
    details?: any;
  } | null>(null);

  const [workingHoursModal, setWorkingHoursModal] = useState<{
    isOpen: boolean;
    empCode: string;
    empName: string;
    deptName: string;
    contractorName: string;
    date: string;
    workHrs: number;
    status: string;
    actualIn: string;
    actualOut: string;
    punches?: Array<{ time: string; type: "IN" | "OUT" }>;
  } | null>(null);

  const [punchDialog, setPunchDialog] = useState<{
    isOpen: boolean;
    mode: "regularize" | "sick_leave";
    empCode: string;
    empName: string;
    deptName: string;
    date: string;
    inDate: string;
    outDate: string;
    actualIn: string;
    actualOut: string;
    inTime: string;
    inPeriod: "AM" | "PM";
    outTime: string;
    outPeriod: "AM" | "PM";
    hasTimeEdited?: boolean;
    status: string;
    reason: string;
    isSubmitting: boolean;
    _originalStatus: string;
    holidayInfo?: CompanyHoliday | null;
    compOffInfo?: {
      appliedDate: string;
      earnedDate?: string | null;
      earnedIn?: string;
      earnedOut?: string;
      duration?: string;
    } | null;
    slStartDate: string;
    slEndDate: string;
    slReason: string;
    slAttachment: File | null;
  }>({
    isOpen: false,
    mode: "regularize",
    empCode: "",
    empName: "",
    deptName: "",
    date: "",
    inDate: "",
    outDate: "",
    actualIn: "—",
    actualOut: "—",
    inTime: "09:00",
    inPeriod: "AM",
    outTime: "06:00",
    outPeriod: "PM",
    status: "Present",
    reason: "",
    isSubmitting: false,
    _originalStatus: "",
    holidayInfo: null,
    compOffInfo: null,
    slStartDate: "",
    slEndDate: "",
    slReason: "",
    slAttachment: null,
  });

  const parseFormattedTime = (tStr: string) => {
    if (!tStr || tStr === "—") return { time: "", period: "AM" as "AM" | "PM" };
    const str = tStr.trim();
    const matchAmpm = str.match(/(?:T|\s|^)?(\d{1,2})[:.](\d{2})(?:[:.]\d{2})?\s*(am|pm)/i);
    if (matchAmpm) {
      let h = parseInt(matchAmpm[1], 10);
      const m = matchAmpm[2];
      const period = matchAmpm[3].toUpperCase() as "AM" | "PM";
      return { time: `${String(h).padStart(2, "0")}:${m}`, period };
    }
    const matchTime = str.match(/(?:T|\s|^)?(\d{1,2})[:.](\d{2})/);
    if (matchTime) {
      let h = parseInt(matchTime[1], 10);
      const m = matchTime[2];
      const period: "AM" | "PM" = h >= 12 ? "PM" : "AM";
      h = h % 12 || 12;
      return { time: `${String(h).padStart(2, "0")}:${m}`, period };
    }
    return { time: "", period: "AM" as "AM" | "PM" };
  };

  const handleCellClick = (
    empCode: string,
    empName: string,
    deptName: string,
    dStr: string,
    currentStatus: string,
    actualIn?: string,
    actualOut?: string,
    compOffDetails?: any,
    halfDayLeaveDetails?: any,
    odDetails?: any,
    forceOpenPunchDialog: boolean = false
  ) => {
    if (compOffDetails && !forceOpenPunchDialog) {
      setCompOffModal({
        isOpen: true,
        empCode,
        empName,
        deptName,
        date: dStr,
        duration: compOffDetails.days === 0.5 ? "0.5 Half Day (Considered Half Day)" : "1.0 Full Day (Considered Present)",
        reason: formatCompOffReasonText(compOffDetails.reason),
        actualIn: actualIn || "—",
        actualOut: actualOut || "—",
        earnedDate: compOffDetails.earnedDate,
        earnedIn: compOffDetails.earnedIn,
        earnedOut: compOffDetails.earnedOut,
        details: compOffDetails,
      });
      return;
    }

    if (halfDayLeaveDetails && !forceOpenPunchDialog) {
      setHalfDayLeaveModal({
        isOpen: true,
        empCode,
        empName,
        deptName,
        date: dStr,
        duration: "0.5 Half Day (Approved)",
        leaveType: halfDayLeaveDetails.type?.name || halfDayLeaveDetails.type?.code || "Leave",
        leaveCode: halfDayLeaveDetails.type?.code || "CL",
        reason: halfDayLeaveDetails.reason || "—",
        actualIn: actualIn || "—",
        actualOut: actualOut || "—",
        details: halfDayLeaveDetails,
      });
      return;
    }

    if (odDetails && !forceOpenPunchDialog) {
      setOdModal({
        isOpen: true,
        empCode,
        empName,
        deptName,
        date: dStr,
        duration: odDetails.isHalfDay ? "0.5 Half Day (Approved)" : "1.0 Full Day (Approved)",
        location: odDetails.location || "—",
        purpose: odDetails.purpose || "—",
        actualIn: actualIn || "—",
        actualOut: actualOut || "—",
        details: odDetails,
      });
      return;
    }

    const defaultInTime = (compOffDetails?.earnedIn && compOffDetails.earnedIn !== "—") ? compOffDetails.earnedIn : (actualIn || "");
    const defaultOutTime = (compOffDetails?.earnedOut && compOffDetails.earnedOut !== "—") ? compOffDetails.earnedOut : (actualOut || "");
    const pIn = parseFormattedTime(defaultInTime);
    const pOut = parseFormattedTime(defaultOutTime);

    setPunchDialog({
      isOpen: true,
      mode: "regularize",
      empCode,
      empName,
      deptName,
      date: dStr,
      inDate: dStr,
      outDate: dStr,
      actualIn: actualIn || "—",
      actualOut: actualOut || "—",
      inTime: pIn.time || "09:00",
      inPeriod: pIn.period || "AM",
      outTime: pOut.time || "06:00",
      outPeriod: pOut.period || "PM",
      hasTimeEdited: false,
      status: currentStatus.includes("Present") ? "Present" : currentStatus.includes("Half") ? "Half Day" : currentStatus || "Present",
      reason: "",
      isSubmitting: false,
      _originalStatus: currentStatus,
      holidayInfo: holidayMap.get(dStr) || null,
      compOffInfo: compOffDetails ? {
        appliedDate: dStr,
        earnedDate: compOffDetails.earnedDate,
        earnedIn: compOffDetails.earnedIn,
        earnedOut: compOffDetails.earnedOut,
        duration: compOffDetails.days === 0.5 ? "0.5 Half Day" : "1.0 Full Day",
      } : null,
      slStartDate: dStr,
      slEndDate: dStr,
      slReason: "",
      slAttachment: null,
    });
  };

  const handleSaveSickLeave = async () => {
    const rawStatus = punchDialog._originalStatus || punchDialog.status;
    const workHrs = calculatePunchHours(punchDialog.actualIn, punchDialog.actualOut);
    const isFullDayPresent = (
      rawStatus === "Present" ||
      rawStatus === "P" ||
      rawStatus.includes("Present (") ||
      rawStatus.includes("P(CO)") ||
      rawStatus.includes("P(H)") ||
      rawStatus.includes("Present (Holiday)") ||
      rawStatus.includes("Holiday (Present)") ||
      rawStatus.includes("Present &") ||
      rawStatus.includes("P+Perm") ||
      rawStatus.includes("P+OD") ||
      (workHrs >= 5.0 && !rawStatus.includes("Half") && !rawStatus.includes("HD"))
    );

    if (isFullDayPresent) {
      toast.error(`Sick Leave cannot be applied for Present days (${rawStatus}).`);
      return;
    }

    if (!punchDialog.slStartDate) {
      toast.error("Please select From Date");
      return;
    }
    if (!punchDialog.slEndDate) {
      toast.error("Please select To Date");
      return;
    }
    if (!punchDialog.slReason.trim()) {
      toast.error("Please provide Reason (Symptoms)");
      return;
    }

    const d1 = new Date(punchDialog.slStartDate);
    const d2 = new Date(punchDialog.slEndDate);
    let totalDays = Math.round((d2.getTime() - d1.getTime()) / (1000 * 3600 * 24)) + 1;
    if (isNaN(totalDays) || totalDays < 1) {
      toast.error("To Date must be equal to or after From Date");
      return;
    }

    const isSingleDay = punchDialog.slStartDate === punchDialog.slEndDate;
    const isHalfDaySL = isSingleDay && workHrs >= 1.0 && workHrs < 5.0;

    let appliedDays = isHalfDaySL ? 0.5 : totalDays;

    if (appliedDays >= 3 && !punchDialog.slAttachment) {
      toast.error("Medical Certificate is required for Sick Leave of 3 or more days.");
      return;
    }

    setPunchDialog(prev => ({ ...prev, isSubmitting: true }));
    try {
      const canonicalCode = getCanonicalEmpCode(punchDialog.empCode, dbEmployeesMap);
      const dbEmp = getDatabaseEmployee(dbEmployeesMap, canonicalCode);
      const targetEmpId = dbEmp?.emp_id || canonicalCode;

      let slType = leaveTypes.find((t: any) => t.code === "SL");
      if (!slType) {
        const { data: dbSL } = await (supabase as any).from("hr_leave_types").select("*").eq("code", "SL").maybeSingle();
        slType = dbSL;
      }
      if (!slType) {
        throw new Error("Sick Leave (SL) type not configured in database.");
      }

      let attachment_url: string | null = null;
      if (punchDialog.slAttachment) {
        const ext = punchDialog.slAttachment.name.split('.').pop();
        const path = `leave-attachments/${targetEmpId}/${Date.now()}.${ext}`;
        const { error: upErr } = await supabase.storage.from("hr-documents").upload(path, punchDialog.slAttachment);
        if (upErr) throw new Error("Proof upload failed: " + upErr.message);
        const { data: urlData } = supabase.storage.from("hr-documents").getPublicUrl(path);
        attachment_url = urlData?.publicUrl || null;
      }

      const reasonText = isHalfDaySL ? `[Half Day] ${punchDialog.slReason.trim()}` : punchDialog.slReason.trim();

      const { error: insertErr } = await (supabase as any).from("hr_leave_requests").insert({
        employee_id: targetEmpId,
        leave_type_id: slType.id,
        start_date: punchDialog.slStartDate,
        end_date: punchDialog.slEndDate,
        days: appliedDays,
        reason: reasonText,
        attachment_url,
        status: "approved",
        approved_at: new Date().toISOString(),
      });
      if (insertErr) throw insertErr;

      // Persist to hr_attendance_overrides for instant calendar update
      const { data: authData } = await supabase.auth.getUser();
      const currentUserId = authData?.user?.id || null;
      const currentUserEmail = authData?.user?.email || "HR";
      const currentUserName = authData?.user?.user_metadata?.full_name
        || authData?.user?.user_metadata?.name
        || currentUserEmail;

      const { error: slOverrideErr } = await (supabase as any).from("hr_attendance_overrides").upsert({
        employee_id: targetEmpId,
        employee_name: punchDialog.empName || targetEmpId,
        attendance_date: punchDialog.slStartDate,
        original_status: punchDialog._originalStatus || "",
        original_check_in: punchDialog.actualIn !== "—" ? punchDialog.actualIn : null,
        original_check_out: punchDialog.actualOut !== "—" ? punchDialog.actualOut : null,
        updated_status: isHalfDaySL ? "Half Day (SL)" : "Leave (SL)",
        updated_check_in: punchDialog.actualIn !== "—" ? punchDialog.actualIn : "—",
        updated_check_out: punchDialog.actualOut !== "—" ? punchDialog.actualOut : "—",
        updated_total_hours: "00:00",
        updated_total_minutes: 0,
        reason: `Sick Leave (SL): ${punchDialog.slReason.trim()}`,
        updated_by_id: currentUserId,
        updated_by_name: currentUserName,
        updated_at: new Date().toISOString(),
      }, { onConflict: "employee_id,attendance_date" });
      if (slOverrideErr) throw slOverrideErr;

      toast.success("Sick Leave applied and approved successfully!");
      setPunchDialog(prev => ({ ...prev, isOpen: false, isSubmitting: false }));

      // Invalidate queries so it instantly reflects in Leave Approval History, Attendance Calendar & ESS Monthly Calendar
      await refetchApprovals();
      await refetchOverrides();
      qc.invalidateQueries({ queryKey: ["hr_attendance_overrides_calendar"] });
      qc.invalidateQueries({ queryKey: ["hr_attendance_overrides_nmr"] });
      qc.invalidateQueries({ queryKey: ["attendance_leave_breakdown"] });
      qc.invalidateQueries({ queryKey: ["month_leaves_and_od_payroll"] });
      qc.invalidateQueries({ queryKey: ["hr_employees_payroll"] });
      qc.invalidateQueries({ queryKey: ["hr_all_approvals_data"] });
      qc.invalidateQueries({ queryKey: ["hr_leave_requests"] });
      qc.invalidateQueries({ queryKey: ["hr_approvals_calendar"] });
      qc.invalidateQueries({ queryKey: ["me-attendance-monthly-iclock"] });
      qc.invalidateQueries({ queryKey: ["me-leave-history"] });
      qc.invalidateQueries({ queryKey: ["me-leave-balances"] });
      qc.invalidateQueries({ queryKey: ["vendor_transactions_calendar_tab"] });
      qc.invalidateQueries({ queryKey: ["salary_records"] });
    } catch (e: any) {
      toast.error(e.message || "Failed to save Sick Leave");
      setPunchDialog(prev => ({ ...prev, isSubmitting: false }));
    }
  };

  const handleSavePunchRegularization = async () => {
    if (!punchDialog.reason.trim()) {
      toast.error("Please enter a reason for the attendance regularization.");
      return;
    }

    // Helper: parse time string ("09:00" + "AM"/"PM") → total minutes since midnight
    const parseTimeToMinutes = (timeStr: string, period?: "AM" | "PM"): number | null => {
      if (!timeStr || timeStr === "—") return null;
      const match = timeStr.match(/(\d{1,2})[:.](\d{2})(?:\s*(AM|PM))?/i);
      if (!match) return null;
      let h = parseInt(match[1], 10);
      const m = parseInt(match[2], 10);
      const p = (match[3]?.toUpperCase() || period || (h >= 12 ? "PM" : "AM")) as "AM" | "PM";
      if (p === "PM" && h < 12) h += 12;
      if (p === "AM" && h === 12) h = 0;
      return h * 60 + m;
    };

    // Validate checkout is after checkin (including next-day checkouts)
    const inDateStr = punchDialog.inDate || punchDialog.date;
    const outDateStr = punchDialog.outDate || punchDialog.date;
    const inMins = parseTimeToMinutes(punchDialog.inTime, punchDialog.inPeriod);
    const outMins = parseTimeToMinutes(punchDialog.outTime, punchDialog.outPeriod);
    const toEpochMs = (dateStr: string, mins: number | null): number | null => {
      if (mins === null || !dateStr) return null;
      const d = new Date(`${dateStr}T00:00:00Z`);
      if (isNaN(d.getTime())) return null;
      return d.getTime() + mins * 60000;
    };
    const inEpoch = toEpochMs(inDateStr, inMins);
    const outEpoch = toEpochMs(outDateStr, outMins);
    if (inEpoch !== null && outEpoch !== null && outEpoch <= inEpoch) {
      toast.error("Check Out time must be later than Check In time.");
      return;
    }

    setPunchDialog(prev => ({ ...prev, isSubmitting: true }));
    try {
      const canonicalCode = getCanonicalEmpCode(punchDialog.empCode, dbEmployeesMap);
      const dbEmp = getDatabaseEmployee(dbEmployeesMap, canonicalCode);
      const targetEmpId = dbEmp?.emp_id || canonicalCode;

      const toIsoTimestamp = (dateStr: string, timeStr?: string, period?: "AM" | "PM") => {
        if (!timeStr || timeStr === "—") return null;
        const match = timeStr.match(/(\d{1,2})[:.](\d{2})(?:\s*(AM|PM))?/i);
        if (!match) return null;
        let h = parseInt(match[1], 10);
        const m = parseInt(match[2], 10);
        const p = (match[3]?.toUpperCase() || period || (h >= 12 ? "PM" : "AM")) as "AM" | "PM";
        if (p === "PM" && h < 12) h += 12;
        if (p === "AM" && h === 12) h = 0;
        return `${dateStr}T${String(h).padStart(2, "0")}:${String(m || 0).padStart(2, "0")}:00.000Z`;
      };

      const fullActualIn = toIsoTimestamp(punchDialog.inDate || punchDialog.date, punchDialog.actualIn);
      const fullActualOut = toIsoTimestamp(punchDialog.outDate || punchDialog.date, punchDialog.actualOut);
      const fullMissingIn = toIsoTimestamp(punchDialog.inDate || punchDialog.date, punchDialog.inTime, punchDialog.inPeriod);
      const fullMissingOut = toIsoTimestamp(punchDialog.outDate || punchDialog.date, punchDialog.outTime, punchDialog.outPeriod);

      // Format for display (HH:mm AM/PM)
      const formatDisplayTime = (timeStr: string, period: "AM" | "PM"): string => {
        if (!timeStr || timeStr === "—") return "—";
        const match = timeStr.match(/(\d{1,2})[:.](\d{2})/);
        if (!match) return timeStr;
        return `${String(match[1]).padStart(2, "0")}:${match[2]} ${period}`;
      };

      // Compute total minutes (integer, never decimal)
      const totalMinutes = (inEpoch !== null && outEpoch !== null && outEpoch > inEpoch)
        ? Math.round((outEpoch - inEpoch) / 60000)
        : 0;
      const totalHoursDisplay = totalMinutes > 0
        ? `${String(Math.floor(totalMinutes / 60)).padStart(2, "0")}:${String(totalMinutes % 60).padStart(2, "0")}`
        : "00:00";

      // Save punch regularization record (existing behavior)
      await (supabase as any).from("hr_missing_punch_requests").upsert({
        employee_id: targetEmpId,
        request_date: punchDialog.date,
        actual_check_in: fullActualIn,
        actual_check_out: fullActualOut,
        missing_check_in: fullMissingIn,
        missing_check_out: fullMissingOut,
        reason: `[HR Regularization: ${punchDialog.status}] ${punchDialog.reason}`,
        status: "approved",
        approved_at: new Date().toISOString(),
      }, { onConflict: "employee_id,request_date" });

      // Use the original status captured when the dialog was opened (stored as _originalStatus)
      const originalStatusForOverride = punchDialog._originalStatus || "";

      // Always persist HR attendance regularization so changes survive page refresh
      const { data: authData } = await supabase.auth.getUser();
      const currentUserId = authData?.user?.id || null;
      const currentUserEmail = authData?.user?.email || "HR";
      const currentUserName = authData?.user?.user_metadata?.full_name
        || authData?.user?.user_metadata?.name
        || currentUserEmail;

      const { error: overrideErr } = await (supabase as any).from("hr_attendance_overrides").upsert({
        employee_id: targetEmpId,
        employee_name: punchDialog.empName || targetEmpId,
        attendance_date: punchDialog.date,
        original_status: originalStatusForOverride,
        original_check_in: punchDialog.actualIn !== "—" ? punchDialog.actualIn : null,
        original_check_out: punchDialog.actualOut !== "—" ? punchDialog.actualOut : null,
        updated_status: punchDialog.status,
        updated_check_in: formatDisplayTime(punchDialog.inTime, punchDialog.inPeriod),
        updated_check_out: formatDisplayTime(punchDialog.outTime, punchDialog.outPeriod),
        updated_total_hours: totalHoursDisplay,
        updated_total_minutes: totalMinutes,
        reason: punchDialog.reason.trim(),
        updated_by_id: currentUserId,
        updated_by_name: currentUserName,
        updated_at: new Date().toISOString(),
      }, { onConflict: "employee_id,attendance_date" });
      if (overrideErr) throw overrideErr;

      // If status is Leave, LOP, Comp Off, or OD, also register in leaves / od requests
      const st = punchDialog.status;
      if (st === "LOP" || st === "Leave" || st === "Comp Off" || st === "Comp Off (Half Day)") {
        const typeCode = st === "LOP" ? "LOP" : st.includes("Comp Off") ? "CO" : "CL";
        const matchedType = leaveTypes.find((t: any) => t.code === typeCode) || leaveTypes[0];
        const days = st === "Comp Off (Half Day)" ? 0.5 : 1.0;
        if (matchedType) {
          await (supabase as any).from("hr_leave_requests").upsert({
            employee_id: targetEmpId,
            leave_type_id: matchedType.id,
            start_date: `${punchDialog.date}T00:00:00`,
            end_date: `${punchDialog.date}T23:59:59`,
            days,
            reason: `[Attendance Regularization] ${punchDialog.reason}`,
            status: "approved",
            approved_at: new Date().toISOString(),
          }, { onConflict: "employee_id,start_date" });
        }
      } else if (st === "OD") {
        await (supabase as any).from("hr_od_requests").upsert({
          employee_id: targetEmpId,
          od_date: punchDialog.date,
          location: "On Duty Regularization",
          purpose: `[Attendance Regularization] ${punchDialog.reason}`,
          status: "approved",
          approved_at: new Date().toISOString(),
        }, { onConflict: "employee_id,od_date" });
      }

      const overrideKey = `${punchDialog.empCode}_${punchDialog.date}`;
      setManualOverrides(prev => ({
        ...prev,
        [overrideKey]: { status: punchDialog.status, reason: punchDialog.reason }
      }));

      await refetchApprovals();
      await refetchOverrides();
      qc.invalidateQueries({ queryKey: ["hr_approvals_calendar"] });
      qc.invalidateQueries({ queryKey: ["hr_all_approvals_data"] });
      qc.invalidateQueries({ queryKey: ["hr_leave_requests"] });
      qc.invalidateQueries({ queryKey: ["me-attendance-monthly-iclock"] });
      qc.invalidateQueries({ queryKey: ["me-leave-history"] });
      qc.invalidateQueries({ queryKey: ["me-leave-balances"] });
      qc.invalidateQueries({ queryKey: ["vendor_transactions_calendar_tab"] });
      qc.invalidateQueries({ queryKey: ["hr_attendance_overrides_calendar"] });
      qc.invalidateQueries({ queryKey: ["hr_attendance_overrides_nmr"] });
      qc.invalidateQueries({ queryKey: ["attendance_leave_breakdown"] });
      qc.invalidateQueries({ queryKey: ["month_leaves_and_od_payroll"] });
      qc.invalidateQueries({ queryKey: ["hr_employees_payroll"] });
      qc.invalidateQueries({ queryKey: ["salary_records"] });
      qc.invalidateQueries({ queryKey: ["hr_leaves_month"] });
      qc.invalidateQueries({ queryKey: ["vendor_transactions"] });

      toast.success("Attendance regularization saved successfully.");
      setPunchDialog(prev => ({ ...prev, isOpen: false, isSubmitting: false }));
    } catch (e: any) {
      toast.error(e.message || "Failed to save regularization");
      setPunchDialog(prev => ({ ...prev, isSubmitting: false }));
    }
  };

  const getStatusSymbol = (status: string) => {
    if (status.includes("Present & Permission")) return <span className="text-emerald-600 font-bold bg-emerald-100 dark:bg-emerald-950/40 px-1 rounded" title={status}>P+Perm</span>;
    if (status.includes("Present & OD")) return <span className="text-emerald-600 font-bold bg-emerald-100 dark:bg-emerald-950/40 px-1 rounded" title={status}>P+OD</span>;
    if (status.includes("Missed Punch")) return <span className="text-orange-600 font-bold bg-orange-100 dark:bg-orange-950/40 px-1 rounded" title={status}>MP</span>;
    if (status.includes("Comp Off (Half Day)") || status === "HD(CO)" || status.includes("Half Day (CO)")) return <span className="text-amber-700 font-bold bg-amber-100 dark:bg-amber-950/40 px-1 rounded border border-amber-500/30" title="Half Day (Comp Off Approved)">HD (CO)</span>;
    if (status.includes("Comp Off") || status.includes("Present (CO)") || status === "CO" || status === "P(CO)") return <span className="text-emerald-600 font-bold bg-emerald-100 dark:bg-emerald-950/40 px-1 rounded border border-emerald-500/30" title="Present (Comp Off Approved)">P (CO)</span>;
    if (status.includes("Half Day (OD)") || status === "HD(OD)" || status.includes("HD (OD)")) {
      return <span className="text-indigo-700 dark:text-indigo-300 font-bold bg-indigo-100 dark:bg-indigo-950/40 px-1 rounded border border-indigo-500/30" title="Half Day On Duty Approved (HD OD)">HD (OD)</span>;
    }
    if (status.startsWith("Half Day (") || status.includes("HD (CL)") || status.includes("HD (EL)") || status.includes("HD (SL)") || status.includes("HD (L)") || status.includes("HD (P)") || status === "HD(P)") {
      const match = status.match(/Half Day \(([^)]+)\)/i) || status.match(/HD \(([^)]+)\)/i);
      const code = match ? match[1] : "L";
      return <span className="text-purple-700 dark:text-purple-300 font-bold bg-purple-100 dark:bg-purple-950/40 px-1 rounded border border-purple-500/30" title={`Half Day Leave Approved (${status})`}>HD ({code})</span>;
    }
    if (status.includes("Present (Holiday)") || status.includes("Holiday (Present)") || status === "P(H)" || status === "H(P)") {
      return <span className="text-emerald-700 dark:text-emerald-300 font-bold bg-emerald-100 dark:bg-emerald-950/60 px-1 rounded border border-emerald-500/40" title={status}>P (H)</span>;
    }
    if (status.includes("Holiday") || status === "H") {
      return <span className="text-purple-700 dark:text-purple-300 font-bold bg-purple-100 dark:bg-purple-950/60 px-1 rounded border border-purple-500/30" title={status}>H</span>;
    }
    if (status.includes("Half Day")) return <span className="text-amber-700 font-bold bg-amber-100 dark:bg-amber-950/40 px-1 rounded" title={status}>HD</span>;
    if (status.includes("Present")) return <span className="text-emerald-500 font-bold" title={status}>P</span>;
    if (status.includes("Week Off") || status === "WO") return <span className="text-slate-600 dark:text-slate-300 font-bold bg-slate-100 dark:bg-slate-800/80 px-1 rounded" title="Week Off (Sunday)">WO</span>;
    if (status.includes("Absent")) return <span className="text-rose-500 font-bold" title={status}>A</span>;
    if (status.startsWith("Leave (") || status === "CL" || status === "EL" || status === "SL" || status === "PL") {
      const match = status.match(/Leave \(([^)]+)\)/i);
      const code = match ? match[1].toUpperCase() : status.toUpperCase();
      return (
        <span className="text-blue-600 dark:text-blue-400 font-bold bg-blue-50 dark:bg-blue-950/40 px-1 rounded border border-blue-500/20" title={status}>
          {code}
        </span>
      );
    }
    if (status.includes("Leave")) return <span className="text-blue-500 font-bold bg-blue-50 dark:bg-blue-950/40 px-1 rounded" title={status}>L</span>;
    if (status.includes("OD")) return <span className="text-purple-500 font-bold bg-purple-50 dark:bg-purple-950/40 px-1 rounded" title={status}>OD</span>;
    if (status.includes("LOP")) return <span className="text-rose-700 font-bold bg-rose-100 dark:bg-rose-950/40 px-1 rounded" title={status}>LOP</span>;
    return <span className="text-muted-foreground text-[10px]">{status}</span>;
  };

  return (
    <div className="bg-card border border-border rounded-sm overflow-hidden shadow-xs flex-1 min-h-0 flex flex-col mt-4">
      <div className="overflow-auto flex-1 min-h-0 overflow-x-auto overflow-y-auto">
        <table className="w-max min-w-full text-[12px] whitespace-nowrap border-collapse">
          <thead className="bg-muted border-b border-border sticky top-0 z-20">
            <tr className="text-center font-bold text-[11px] uppercase tracking-wider text-black dark:text-white">
              <th className="px-3 py-3 border-r border-border/40 w-14 min-w-[56px] max-w-[56px] text-center sticky left-0 top-0 z-30 bg-muted">
                S.no
              </th>
              <th className="px-3 py-3 border-r border-border/40 w-36 min-w-[145px] max-w-[145px] text-left sticky left-[56px] top-0 z-30 bg-muted">
                <ColumnFilterHeader columnKey="empCode" label="Employee Code" state={colState} onStateChange={setColState} data={calendarData} />
              </th>
              <th className="px-3 py-3 border-r border-border/40 w-48 min-w-[185px] max-w-[185px] text-left sticky left-[201px] top-0 z-30 bg-muted shadow-[2px_0_5px_-2px_rgba(0,0,0,0.15)]">
                <ColumnFilterHeader columnKey="empName" label="Employee Name" state={colState} onStateChange={setColState} data={calendarData} />
              </th>
              <th className="px-4 py-3 border-r border-border/40 text-left bg-muted">
                <ColumnFilterHeader columnKey="contractorName" label="Contractor" state={colState} onStateChange={setColState} data={calendarData} />
              </th>
              <th className="px-4 py-3 border-r border-border/40 text-left bg-muted">
                <ColumnFilterHeader columnKey="deptName" label="Department" state={colState} onStateChange={setColState} data={calendarData} />
              </th>
              {days.map(d => {
                const dStr = format(d, "yyyy-MM-dd");
                const isHoliday = holidayMap.has(dStr);
                const holidayObj = holidayMap.get(dStr);
                return (
                  <th
                    key={d.toISOString()}
                    className={`px-2 py-2 border-r border-border/40 min-w-[50px] bg-muted ${isHoliday ? "bg-purple-100/70 dark:bg-purple-950/40 text-purple-700 dark:text-purple-300 font-bold" : ""}`}
                    title={isHoliday ? `Holiday: ${holidayObj?.name} (${holidayObj?.type})` : undefined}
                  >
                    <div>{format(d, "dd MMM")}</div>
                    {isHoliday && (
                      <div className="text-[9px] font-normal truncate max-w-[65px] mx-auto text-purple-600 dark:text-purple-300">
                        {holidayObj?.name}
                      </div>
                    )}
                  </th>
                );
              })}
              {viewMode === "working_hours" ? (
                <th className="px-3 py-2 text-right bg-muted font-bold border-l border-border/40 min-w-[70px]">
                  Total Hrs
                </th>
              ) : (
                <>
                  <th className="px-3 py-2 text-center bg-muted font-bold border-l border-border/40 min-w-[85px] whitespace-nowrap">
                    Total Present
                  </th>
                  <th className="px-3 py-2 text-center bg-muted font-bold border-l border-border/40 min-w-[85px] whitespace-nowrap">
                    Total Absent
                  </th>
                  <th className="px-3 py-2 text-center bg-muted font-bold border-l border-border/40 min-w-[70px] whitespace-nowrap">
                    Total OD
                  </th>
                  <th className="px-3 py-2 text-center bg-muted font-bold border-l border-border/40 min-w-[70px] whitespace-nowrap">
                    Total MP
                  </th>
                  <th className="px-3 py-2 text-center bg-muted font-bold border-l border-border/40 min-w-[80px] whitespace-nowrap">
                    Total PERM
                  </th>
                  <th className="px-3 py-2 text-center bg-muted font-bold border-l border-border/40 min-w-[70px] whitespace-nowrap">
                    Total HD
                  </th>
                  <th className="px-3 py-2 text-center bg-muted font-bold border-l border-border/40 min-w-[85px] whitespace-nowrap">
                    Other Leaves
                  </th>
                  <th className="px-3 py-2 text-center bg-muted font-bold border-l border-border/40 min-w-[75px] whitespace-nowrap">
                    Paid Days
                  </th>
                  <th className="px-3 py-2 text-center bg-muted font-bold border-l border-border/40 min-w-[75px] whitespace-nowrap">
                    LOP Days
                  </th>
                </>
              )}
            </tr>
          </thead>
          <tbody>
            {paginatedData.length === 0 ? (
              <tr>
                <td colSpan={days.length + (viewMode === "working_hours" ? 6 : 14)} className="text-center py-12 text-muted-foreground">
                  No {viewMode === "working_hours" ? "working hour" : "attendance"} records match your filters.
                </td>
              </tr>
            ) : (
              paginatedData.map((row, idx) => {
                let totPresent = 0;
                let totAbsent = 0;
                let totOD = 0;
                let totMP = 0;
                let totPerm = 0;
                let totHD = 0;
                let totLeaves = 0;
                let lopDays = 0;
                let countedDays = 0;

                if (viewMode !== "working_hours") {
                  days.forEach((d) => {
                    const dStr = format(d, "yyyy-MM-dd");
                    const s = String(row.events?.[dStr]?.status || "").trim();
                    if (!s) return;
                    countedDays++;
                    const sLow = s.toLowerCase();

                    if (s.includes("Present & Permission") || s === "P+Perm" || s === "PERM") {
                      totPresent++;
                      totPerm++;
                    } else if (s.includes("Present & OD") || s === "P+OD") {
                      totPresent++;
                      totOD++;
                    } else if (s.includes("Missed Punch") || s === "MP") {
                      totMP++;
                      lopDays += 1;
                    } else if (s.includes("Half Day (CO)") || s.includes("Comp Off (Half Day)")) {
                      totHD++;
                      totLeaves++;
                    } else if (s.includes("Half Day (OD)") || s.includes("HD(OD)")) {
                      totHD++;
                      totOD++;
                    } else if (s.startsWith("Half Day (") || s.includes("HD (")) {
                      totHD++;
                      totLeaves++;
                    } else if (s.includes("Half Day") || s === "HD" || s === "partial") {
                      totHD++;
                      lopDays += 0.5;
                    } else if (s.includes("Present") || s === "P" || s === "present") {
                      totPresent++;
                    } else if (s.includes("Absent") || s === "A" || s === "missing") {
                      totAbsent++;
                      lopDays += 1;
                    } else if (s.includes("LOP") || sLow === "lop") {
                      totAbsent++;
                      lopDays += 1;
                    } else if (s.includes("OD") || sLow === "od" || s.includes("On Duty")) {
                      totOD++;
                    } else if (s.includes("Permission") || s === "PRM" || s === "Perm") {
                      totPerm++;
                    } else if (
                      s.includes("Leave") ||
                      s === "L" ||
                      s === "CL" ||
                      s === "EL" ||
                      s === "SL" ||
                      s.includes("Comp Off")
                    ) {
                      totLeaves++;
                    }
                  });
                }
                const paidDays = Math.max(0, countedDays - lopDays);
                const fmtSummary = (n: number) => (n % 1 === 0 ? String(n) : n.toFixed(1));

                return (
                <tr key={row.empCode} className="group border-b border-border/60 hover:bg-muted/50 transition-colors text-center">
                  <td className="px-3 py-2 text-[11px] mono text-muted-foreground text-center border-r border-border/30 sticky left-0 z-10 bg-card group-hover:bg-muted">
                    {(currentPage - 1) * rowsPerPage + idx + 1}
                  </td>
                  <td className="px-3 py-2 text-left font-bold text-primary border-r border-border/30 whitespace-nowrap min-w-[145px] max-w-[145px] sticky left-[56px] z-10 bg-card group-hover:bg-muted">
                    {row.empCode}
                  </td>
                  <td className="px-3 py-2 text-left font-medium text-foreground border-r border-border/30 whitespace-nowrap truncate min-w-[185px] max-w-[185px] sticky left-[201px] z-10 bg-card group-hover:bg-muted shadow-[2px_0_5px_-2px_rgba(0,0,0,0.15)]" title={row.empName}>
                    {row.empName}
                  </td>
                  <td className="px-4 py-2 text-left border-r border-border/30 text-xs text-muted-foreground truncate max-w-[150px]" title={row.contractorName}>
                    {row.contractorName || "—"}
                  </td>
                  <td className="px-4 py-2 text-left border-r border-border/30 text-xs text-muted-foreground truncate max-w-[150px]" title={row.deptName}>
                    {row.deptName || "—"}
                  </td>
                  {days.map(d => {
                    const dStr = format(d, "yyyy-MM-dd");
                    const event = row.events[dStr] || { status: "—" };
                    const workHrs = (event as any).workHrs || 0;
                    return (
                      <td
                        key={dStr}
                        className="px-1 py-1 border-r border-border/30 relative group cursor-pointer hover:bg-accent/20 transition-colors"
                        onClick={() => {
                          if (viewMode === "working_hours") {
                            setWorkingHoursModal({
                              isOpen: true,
                              empCode: row.empCode,
                              empName: row.empName,
                              deptName: row.deptName,
                              contractorName: row.contractorName,
                              date: dStr,
                              workHrs: (event as any).workHrs || 0,
                              status: event.status || "—",
                              actualIn: (event as any).actualIn || "—",
                              actualOut: (event as any).actualOut || "—",
                              punches: (event as any).punches || [],
                            });
                            return;
                          }
                          handleCellClick(row.empCode, row.empName, row.deptName, dStr, event.status, (event as any).actualIn, (event as any).actualOut, (event as any).compOffDetails, (event as any).halfDayLeaveDetails, (event as any).odDetails);
                        }}
                      >
                        <div className="flex items-center justify-center h-full w-full relative">
                          {viewMode === "working_hours" ? (
                            workHrs > 0 ? (
                              <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400 text-[11px]" title={`Work Hours: ${workHrs.toFixed(2)} Hrs`}>
                                {workHrs % 1 === 0 ? workHrs : workHrs.toFixed(1)}
                              </span>
                            ) : (
                              <span className="text-muted-foreground/60 text-[11px] font-mono">—</span>
                            )
                          ) : (
                            getStatusSymbol(event.status)
                          )}
                          {event.isManual && (
                            <span className="absolute top-0 right-0 w-1.5 h-1.5 bg-blue-500 rounded-full" title={`Manual override: ${event.reason || ""}`} />
                          )}
                        </div>
                      </td>
                    );
                  })}
                  {viewMode === "working_hours" ? (
                    <td className="px-3 py-2 text-right font-mono font-bold text-primary bg-primary/5 border-l border-border/40">
                      {days.reduce((sum, d) => sum + ((row.events[format(d, "yyyy-MM-dd")] as any)?.workHrs || 0), 0).toFixed(1)}
                    </td>
                  ) : (
                    <>
                      <td className="px-3 py-2 text-center font-mono text-xs border-l border-border/40">
                        {fmtSummary(totPresent)}
                      </td>
                      <td className="px-3 py-2 text-center font-mono text-xs border-l border-border/40">
                        {fmtSummary(totAbsent)}
                      </td>
                      <td className="px-3 py-2 text-center font-mono text-xs border-l border-border/40">
                        {fmtSummary(totOD)}
                      </td>
                      <td className="px-3 py-2 text-center font-mono text-xs border-l border-border/40">
                        {fmtSummary(totMP)}
                      </td>
                      <td className="px-3 py-2 text-center font-mono text-xs border-l border-border/40">
                        {fmtSummary(totPerm)}
                      </td>
                      <td className="px-3 py-2 text-center font-mono text-xs border-l border-border/40">
                        {fmtSummary(totHD)}
                      </td>
                      <td className="px-3 py-2 text-center font-mono text-xs border-l border-border/40">
                        {fmtSummary(totLeaves)}
                      </td>
                      <td className="px-3 py-2 text-center font-mono font-bold text-xs border-l border-border/40">
                        {fmtSummary(paidDays)}
                      </td>
                      <td className="px-3 py-2 text-center font-mono font-bold text-xs border-l border-border/40">
                        {fmtSummary(lopDays)}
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

      {totalItems > 0 && (
        <div className="p-3 border-t border-border flex items-center justify-between text-xs text-muted-foreground bg-muted/10">
          <div className="flex items-center gap-2">
            <span>Rows per page:</span>
            <select
              value={rowsPerPage}
              onChange={(e) => {
                setRowsPerPage(Number(e.target.value));
                setCurrentPage(1);
              }}
              className="bg-background border border-border rounded px-2 py-1"
            >
              <option value={10}>10</option>
              <option value={20}>20</option>
              <option value={50}>50</option>
              <option value={100}>100</option>
              <option value={99999}>All</option>
            </select>
          </div>
          <div className="flex items-center gap-4">
            <span>
              Page {currentPage} of {totalPages} ({totalItems} records)
            </span>
            <div className="flex items-center gap-1.5">
              <Button
                variant="outline"
                size="sm"
                className="h-8 px-3 text-xs"
                disabled={currentPage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              >
                Prev
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="h-8 px-3 text-xs"
                disabled={currentPage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              >
                Next
              </Button>
            </div>
          </div>
        </div>
      )}
      {/* Attendance Regularization / Details Dialog */}
      <Dialog open={punchDialog.isOpen} onOpenChange={(open) => !open && setPunchDialog(prev => ({ ...prev, isOpen: false }))}>
        <DialogContent className="sm:max-w-[480px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {readOnly ? (
                <>
                  <Calendar className="w-4 h-4 text-primary" /> Attendance Details
                </>
              ) : punchDialog.mode === "sick_leave" ? (
                <>
                  <Calendar className="w-4 h-4 text-emerald-600 dark:text-emerald-400" /> Apply for Sick Leave (SL)
                </>
              ) : (
                <>
                  <Edit2 className="w-4 h-4 text-primary" /> Attendance Regularization
                </>
              )}
            </DialogTitle>
            <DialogDescription>
              {readOnly
                ? `Attendance details for ${punchDialog.empName} (${punchDialog.empCode}) on ${punchDialog.date}.`
                : punchDialog.mode === "sick_leave"
                  ? `Apply and approve Sick Leave (SL) for ${punchDialog.empName} (${punchDialog.empCode}).`
                  : `Directly regularize biometric punches and attendance status for ${punchDialog.empName} (${punchDialog.empCode}) on ${punchDialog.date}.`}
            </DialogDescription>
          </DialogHeader>

          {(() => {
            const rawStatus = punchDialog._originalStatus || punchDialog.status;
            const workHrs = calculatePunchHours(punchDialog.actualIn, punchDialog.actualOut);
            const isFullDayPresent = (
              rawStatus === "Present" ||
              rawStatus === "P" ||
              rawStatus.includes("Present (") ||
              rawStatus.includes("P(CO)") ||
              rawStatus.includes("P(H)") ||
              rawStatus.includes("Present (Holiday)") ||
              rawStatus.includes("Holiday (Present)") ||
              rawStatus.includes("Present &") ||
              rawStatus.includes("P+Perm") ||
              rawStatus.includes("P+OD") ||
              (workHrs >= 5.0 && !rawStatus.includes("Half") && !rawStatus.includes("HD"))
            );

            return (
              <>
                {!readOnly && (
                  <div className="flex items-center gap-1 bg-muted p-1 rounded-md border border-border">
                    <button
                      type="button"
                      onClick={() => setPunchDialog(prev => ({ ...prev, mode: "regularize" }))}
                      className={`flex-1 py-1.5 px-2 text-xs font-semibold rounded-sm transition-all ${
                        punchDialog.mode === "regularize"
                          ? "bg-background text-foreground shadow-2xs"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      Regularize Attendance
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (isFullDayPresent) {
                          toast.error(`Sick Leave cannot be applied for Present days (${rawStatus}).`);
                          return;
                        }
                        setPunchDialog(prev => ({ ...prev, mode: "sick_leave" }));
                      }}
                      className={`flex-1 py-1.5 px-2 text-xs font-semibold rounded-sm transition-all ${
                        isFullDayPresent
                          ? "opacity-50 cursor-not-allowed text-muted-foreground hover:text-muted-foreground"
                          : punchDialog.mode === "sick_leave"
                            ? "bg-background text-emerald-600 dark:text-emerald-400 shadow-2xs"
                            : "text-muted-foreground hover:text-foreground"
                      }`}
                      title={isFullDayPresent ? `Sick Leave cannot be applied for Present days (${rawStatus})` : "Apply for Sick Leave (SL)"}
                    >
                      Apply for Sick Leave (SL)
                    </button>
                  </div>
                )}

                <div className="grid gap-4 py-2">
                  {punchDialog.holidayInfo && (
                    <div className="flex items-center gap-2 p-2.5 rounded-md bg-purple-50 dark:bg-purple-950/40 border border-purple-200 dark:border-purple-800 text-purple-800 dark:text-purple-200 text-xs font-medium">
                      <PartyPopper className="w-4 h-4 text-purple-600 dark:text-purple-400 shrink-0" />
                      <div>
                        <span>Official Holiday: <strong>{punchDialog.holidayInfo.name}</strong> ({punchDialog.holidayInfo.type})</span>
                        <div className="text-[11px] text-purple-600 dark:text-purple-300 font-normal">
                          {punchDialog.holidayInfo.plantClosed ? "Plant Closed (Full Paid Holiday)" : "Restricted / Optional Holiday"}
                          {punchDialog.holidayInfo.description ? ` — ${punchDialog.holidayInfo.description}` : ""}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Info bar */}
                  <div className="bg-muted/40 p-3 rounded-md border border-border text-xs grid grid-cols-2 gap-2">
                    <div>
                      <span className="text-muted-foreground block font-medium">Department</span>
                      <span className="font-semibold">{punchDialog.deptName || "—"}</span>
                    </div>
                    <div>
                      <span className="text-muted-foreground block font-medium">
                        {punchDialog.compOffInfo ? "Comp Off Applied Date" : "Selected Date"}
                      </span>
                      <span className="font-semibold font-mono">{punchDialog.date}</span>
                    </div>
                    <div>
                      <span className="text-muted-foreground block font-medium">Attendance Status</span>
                      <span className="font-semibold text-primary">{punchDialog._originalStatus || punchDialog.status}</span>
                    </div>
                    <div>
                      <span className="text-muted-foreground block font-medium">Total Calculated Hrs</span>
                      <span className="font-mono font-medium">
                        {(() => {
                          if (punchDialog.hasTimeEdited) {
                            const editedIn = punchDialog.inTime ? `${punchDialog.inTime} ${punchDialog.inPeriod}` : "";
                            const editedOut = punchDialog.outTime ? `${punchDialog.outTime} ${punchDialog.outPeriod}` : "";
                            const hrs = calculatePunchHours(
                              editedIn,
                              editedOut,
                              punchDialog.inDate || punchDialog.date,
                              punchDialog.outDate || punchDialog.inDate || punchDialog.date
                            );
                            return `${hrs.toFixed(1)} hrs`;
                          }
                          if (punchDialog.actualIn && punchDialog.actualOut && punchDialog.actualIn !== "—" && punchDialog.actualOut !== "—") {
                            return `${calculatePunchHours(punchDialog.actualIn, punchDialog.actualOut).toFixed(1)} hrs`;
                          }
                          return "0.0 hrs";
                        })()}
                      </span>
                    </div>
                    {!punchDialog.compOffInfo && (
                      <>
                        <div>
                          <span className="text-muted-foreground block font-medium">Recorded Check In</span>
                          <span className="font-mono font-medium text-emerald-600 dark:text-emerald-400">
                            {punchDialog.actualIn !== "—" ? punchDialog.actualIn : "—"}
                          </span>
                        </div>
                        <div>
                          <span className="text-muted-foreground block font-medium">Recorded Check Out</span>
                          <span className="font-mono font-medium text-rose-500 dark:text-rose-400">
                            {punchDialog.actualOut !== "—" ? punchDialog.actualOut : "—"}
                          </span>
                        </div>
                      </>
                    )}
                  </div>

                  {/* Comp Off Information Banner */}
                  {punchDialog.compOffInfo && (
                    <div className="rounded-md border border-indigo-200 dark:border-indigo-800 bg-indigo-50/80 dark:bg-indigo-950/40 p-3 space-y-2 text-xs">
                      <div className="font-bold text-indigo-700 dark:text-indigo-300 flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                        Comp Off Leave Information
                      </div>
                      <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-[11px]">
                        <div><span className="text-muted-foreground">Comp Off Applied Date:</span> <span className="font-mono font-semibold text-foreground">{punchDialog.compOffInfo.appliedDate}</span></div>
                        <div><span className="text-muted-foreground">Earned Comp Off Date:</span> <span className="font-mono font-semibold text-foreground">{punchDialog.compOffInfo.earnedDate || "—"}</span></div>
                        <div><span className="text-muted-foreground">Earned Day Check In:</span> <span className="font-mono font-semibold text-emerald-600 dark:text-emerald-400">{punchDialog.compOffInfo.earnedIn || "—"}</span></div>
                        <div><span className="text-muted-foreground">Earned Day Check Out:</span> <span className="font-mono font-semibold text-rose-500 dark:text-rose-400">{punchDialog.compOffInfo.earnedOut || "—"}</span></div>
                        <div className="col-span-2"><span className="text-muted-foreground">Granted Duration:</span> <span className="font-semibold text-emerald-600 dark:text-emerald-400">{punchDialog.compOffInfo.duration || "1.0 Full Day"}</span></div>
                      </div>
                    </div>
                  )}

                  {/* Persisted override history (read-only) */}
                  {(() => {
                    const existingOverride = persistedOverridesMap.get(`${punchDialog.empCode}_${punchDialog.date}`);
                    if (!existingOverride) return null;
                    const updAtStr = existingOverride.updated_at
                      ? format(new Date(existingOverride.updated_at), "dd/MM/yy HH:mm")
                      : "—";
                    const totalHrs = existingOverride.updated_total_hours || "—";
                    return (
                      <div className="rounded-md border border-indigo-300 dark:border-indigo-700 bg-indigo-50 dark:bg-indigo-950/40 p-3 text-xs">
                        <div className="font-bold text-indigo-700 dark:text-indigo-300 mb-2 flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Previous HR Correction on Record
                        </div>
                        <div className="grid grid-cols-2 gap-x-4 gap-y-1">
                          <div><span className="text-muted-foreground">Original Status:</span> <span className="font-semibold text-amber-700 dark:text-amber-400">{existingOverride.original_status}</span></div>
                          <div><span className="text-muted-foreground">Updated To:</span> <span className="font-semibold text-emerald-700 dark:text-emerald-400">{existingOverride.updated_status}</span></div>
                          <div><span className="text-muted-foreground">Updated In:</span> <span className="mono">{existingOverride.updated_check_in}</span></div>
                          <div><span className="text-muted-foreground">Updated Out:</span> <span className="mono">{existingOverride.updated_check_out}</span></div>
                          <div><span className="text-muted-foreground">Total Hours:</span> <span className="mono font-bold">{totalHrs} hrs</span></div>
                          <div><span className="text-muted-foreground">By:</span> <span className="font-medium">{existingOverride.updated_by_name || "HR"}</span></div>
                          <div className="col-span-2"><span className="text-muted-foreground">At:</span> <span className="mono">{updAtStr}</span></div>
                          <div className="col-span-2"><span className="text-muted-foreground">Reason:</span> <span className="italic">{existingOverride.reason}</span></div>
                        </div>
                        {!readOnly && <p className="mt-2 text-amber-600 dark:text-amber-400 font-medium">Saving again will update this record.</p>}
                      </div>
                    );
                  })()}

                  {!readOnly && punchDialog.mode === "sick_leave" && (
                    <>
                      {isFullDayPresent ? (
                        <div className="bg-rose-500/10 border border-rose-500/30 rounded-lg p-3 flex items-start gap-2.5 text-xs text-rose-900 dark:text-rose-200">
                          <AlertCircle className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400 mt-0.5" />
                          <div className="space-y-0.5">
                            <div className="font-bold text-foreground">
                              Sick Leave Not Applicable (Present Day)
                            </div>
                            <p className="text-muted-foreground">
                              Employee is marked as <strong>{rawStatus}</strong> ({workHrs > 0 ? `${workHrs.toFixed(1)} hrs recorded` : "Full Day Present"}). Sick Leave cannot be applied for Present days.
                            </p>
                          </div>
                        </div>
                      ) : (
                        (() => {
                          const isSingleDay = punchDialog.slStartDate === punchDialog.slEndDate;
                          const isHalfDay = isSingleDay && workHrs >= 1.0 && workHrs < 5.0;
                          return (
                            <>
                              {isHalfDay && (
                                <div className="bg-amber-500/10 border border-amber-500/30 rounded-lg p-3 flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
                                  <AlertCircle className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400 mt-0.5" />
                                  <div className="space-y-0.5">
                                    <div className="font-bold text-foreground">
                                      Half Day Attendance Detected ({workHrs.toFixed(1)} hrs recorded)
                                    </div>
                                    <p className="text-muted-foreground">
                                      Sick Leave will be applied for <strong>Half Day (0.5 Day)</strong>. On saving, 0.5 days will be deducted from SL balance with no LOP deduction.
                                    </p>
                                  </div>
                                </div>
                              )}

                              <div className="grid grid-cols-2 gap-3">
                                <div>
                                  <Label className="text-xs font-semibold mb-1 block">From Date *</Label>
                                  <Input
                                    type="date"
                                    className="h-8 text-xs font-mono"
                                    value={punchDialog.slStartDate}
                                    onChange={(e) => {
                                      const v = e.target.value;
                                      setPunchDialog(prev => ({
                                        ...prev,
                                        slStartDate: v,
                                        slEndDate: isHalfDay ? v : (prev.slEndDate || v)
                                      }));
                                    }}
                                  />
                                </div>
                                <div>
                                  <Label className="text-xs font-semibold mb-1 block">To Date *</Label>
                                  <Input
                                    type="date"
                                    className="h-8 text-xs font-mono"
                                    value={isHalfDay ? punchDialog.slStartDate : punchDialog.slEndDate}
                                    disabled={isHalfDay}
                                    onChange={(e) => setPunchDialog(prev => ({ ...prev, slEndDate: e.target.value }))}
                                  />
                                </div>
                              </div>

                              <div className="grid gap-1.5">
                                <Label className="text-xs font-semibold">Reason (Symptoms) *</Label>
                                <Textarea
                                  placeholder="Please describe medical symptoms / illness..."
                                  value={punchDialog.slReason}
                                  onChange={(e) => setPunchDialog(prev => ({ ...prev, slReason: e.target.value }))}
                                  className="text-xs min-h-[70px]"
                                />
                              </div>

                              <div className="grid gap-1.5">
                                <Label className="text-xs font-semibold">
                                  Medical Certificate {(() => {
                                    const d1 = new Date(punchDialog.slStartDate);
                                    const d2 = new Date(punchDialog.slEndDate);
                                    const diffDays = Math.round((d2.getTime() - d1.getTime()) / (1000 * 3600 * 24)) + 1;
                                    return diffDays >= 3 ? <span className="text-rose-600 font-bold">(Mandatory for &ge; 3 days) *</span> : <span className="text-muted-foreground font-normal">(Optional for &lt; 3 days)</span>;
                                  })()}
                                </Label>
                                <label className="border-2 border-dashed border-border rounded-md p-3 text-center cursor-pointer hover:bg-muted/10 transition-colors block">
                                  <input
                                    type="file"
                                    className="hidden"
                                    accept=".pdf,.jpg,.jpeg,.png"
                                    onChange={(e) => {
                                      if (e.target.files?.[0]) {
                                        setPunchDialog(prev => ({ ...prev, slAttachment: e.target.files![0] }));
                                      }
                                    }}
                                  />
                                  <Upload className="w-4 h-4 mx-auto mb-1 text-muted-foreground" />
                                  <span className="text-xs text-muted-foreground">
                                    {punchDialog.slAttachment ? punchDialog.slAttachment.name : "Click to upload Medical Certificate"}
                                  </span>
                                </label>
                              </div>
                            </>
                          );
                        })()
                      )}
                    </>
                  )}

                  {!readOnly && punchDialog.mode === "regularize" && (
                    <>
                      {/* Check in / Check out time pickers with dynamic dates */}
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <Label className="text-xs font-semibold mb-1 block">
                            Check In Time ({punchDialog.inDate || punchDialog.date})
                          </Label>
                          <div className="space-y-1.5">
                            <Input
                              type="date"
                              value={punchDialog.inDate || punchDialog.date}
                              onChange={(e) => {
                                const v = e.target.value;
                                setPunchDialog(prev => ({
                                  ...prev,
                                  inDate: v,
                                  outDate: prev.outDate || v,
                                  hasTimeEdited: true,
                                }));
                              }}
                              className="h-7 text-xs font-mono"
                            />
                            <div className="flex gap-1.5">
                              <Input
                                type="text"
                                placeholder="09:00"
                                value={punchDialog.inTime}
                                onChange={(e) => setPunchDialog(prev => ({ ...prev, inTime: e.target.value, hasTimeEdited: true }))}
                                className="h-8 text-xs font-mono"
                              />
                              <Select
                                value={punchDialog.inPeriod}
                                onValueChange={(v: "AM" | "PM") => setPunchDialog(prev => ({ ...prev, inPeriod: v, hasTimeEdited: true }))}
                              >
                                <SelectTrigger className="h-8 w-20 text-xs">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="AM">AM</SelectItem>
                                  <SelectItem value="PM">PM</SelectItem>
                                </SelectContent>
                              </Select>
                            </div>
                          </div>
                        </div>

                        <div>
                          <Label className="text-xs font-semibold mb-1 block">
                            Check Out Time ({punchDialog.outDate || punchDialog.date})
                          </Label>
                          <div className="space-y-1.5">
                            <Input
                              type="date"
                              value={punchDialog.outDate || punchDialog.date}
                              onChange={(e) => setPunchDialog(prev => ({ ...prev, outDate: e.target.value, hasTimeEdited: true }))}
                              className="h-7 text-xs font-mono"
                            />
                            <div className="flex gap-1.5">
                              <Input
                                type="text"
                                placeholder="06:00"
                                value={punchDialog.outTime}
                                onChange={(e) => setPunchDialog(prev => ({ ...prev, outTime: e.target.value, hasTimeEdited: true }))}
                                className="h-8 text-xs font-mono"
                              />
                              <Select
                                value={punchDialog.outPeriod}
                                onValueChange={(v: "AM" | "PM") => setPunchDialog(prev => ({ ...prev, outPeriod: v, hasTimeEdited: true }))}
                              >
                                <SelectTrigger className="h-8 w-20 text-xs">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="AM">AM</SelectItem>
                                  <SelectItem value="PM">PM</SelectItem>
                                </SelectContent>
                              </Select>
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Status selection */}
                      <div className="grid gap-1.5">
                        <Label className="text-xs font-semibold">Attendance Status</Label>
                        <Select
                          value={punchDialog.status}
                          onValueChange={(v) => setPunchDialog(prev => ({ ...prev, status: v }))}
                        >
                          <SelectTrigger className="h-8 text-xs">
                            <SelectValue placeholder="Select status" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="Present">Present (P)</SelectItem>
                            <SelectItem value="Half Day">Half Day (HD)</SelectItem>
                            <SelectItem value="Comp Off">Comp Off (CO)</SelectItem>
                            <SelectItem value="Comp Off (Half Day)">Comp Off Half Day (HD CO)</SelectItem>
                            <SelectItem value="Leave">Leave (L)</SelectItem>
                            <SelectItem value="OD">On Duty (OD)</SelectItem>
                            <SelectItem value="LOP">Loss of Pay (LOP)</SelectItem>
                            <SelectItem value="Week Off">Week Off (WO)</SelectItem>
                            <SelectItem value="Absent">Absent (A)</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      {/* Reason */}
                      <div className="grid gap-1.5">
                        <Label className="text-xs font-semibold">Reason for Regularization *</Label>
                        <Textarea
                          placeholder="e.g. Biometric device offline / On site duty / Approved punch correction..."
                          value={punchDialog.reason}
                          onChange={(e) => setPunchDialog(prev => ({ ...prev, reason: e.target.value }))}
                          className="text-xs min-h-[70px]"
                        />
                      </div>
                    </>
                  )}
                </div>
                <DialogFooter className="gap-2 sm:gap-0">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setPunchDialog(prev => ({ ...prev, isOpen: false }))}
                    disabled={punchDialog.isSubmitting}
                  >
                    {readOnly ? "Close" : "Cancel"}
                  </Button>
                  {!readOnly && (
                    punchDialog.mode === "sick_leave" ? (
                      <Button
                        size="sm"
                        onClick={handleSaveSickLeave}
                        disabled={punchDialog.isSubmitting || isFullDayPresent}
                        className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold disabled:opacity-50"
                      >
                        {punchDialog.isSubmitting ? "Saving..." : "Save"}
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        onClick={handleSavePunchRegularization}
                        disabled={punchDialog.isSubmitting}
                        className="font-semibold"
                      >
                        {punchDialog.isSubmitting ? "Saving..." : "Save"}
                      </Button>
                    )
                  )}
                </DialogFooter>
              </>
            );
          })()}
        </DialogContent>
      </Dialog>

      {/* Approved Comp Off Details Modal */}
      <Dialog open={!!compOffModal?.isOpen} onOpenChange={(open) => !open && setCompOffModal(null)}>
        <DialogContent className="sm:max-w-[480px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <BadgeCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400" />
              Comp Off Leave Details (Approved)
            </DialogTitle>
            <DialogDescription>
              Approved Comp Off leave record credited as Present in attendance.
            </DialogDescription>
          </DialogHeader>
          {compOffModal && (
            <div className="space-y-4 py-2 text-xs">
              <div className="flex items-center gap-2 p-2.5 rounded-md bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 font-medium">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span>This date has an approved Comp Off leave, credited as <strong>{compOffModal.duration.includes("Half") ? "Half Day" : "Present"}</strong> in attendance.</span>
              </div>

              <div className="grid grid-cols-2 gap-2 bg-muted/40 p-3 rounded-md border border-border">
                <div>
                  <span className="text-muted-foreground block text-[11px]">Employee</span>
                  <span className="font-semibold text-foreground">{compOffModal.empName} <span className="mono text-primary">({compOffModal.empCode})</span></span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px]">Department</span>
                  <span className="font-semibold text-foreground">{compOffModal.deptName}</span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px]">Comp Off Applied Date</span>
                  <span className="font-mono font-semibold text-foreground">{compOffModal.date}</span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px]">Leave Type</span>
                  <span className="font-semibold text-foreground">Comp Off (CO)</span>
                </div>
                {compOffModal.earnedDate && (
                  <div>
                    <span className="text-muted-foreground block text-[11px]">Earned Comp Off Date</span>
                    <span className="font-mono font-semibold text-foreground">{compOffModal.earnedDate}</span>
                  </div>
                )}
                {compOffModal.earnedDate && (
                  <div>
                    <span className="text-muted-foreground block text-[11px]">Earned Day Punches</span>
                    <span className="font-mono text-xs font-medium">
                      <span className="text-emerald-600 dark:text-emerald-400">{compOffModal.earnedIn || "—"}</span> – <span className="text-rose-500 dark:text-rose-400">{compOffModal.earnedOut || "—"}</span>
                    </span>
                  </div>
                )}
                <div>
                  <span className="text-muted-foreground block text-[11px]">Granted Duration</span>
                  <span className="font-semibold text-emerald-600 dark:text-emerald-400">{compOffModal.duration}</span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px]">Status</span>
                  <span className="font-semibold text-emerald-600 dark:text-emerald-400">Approved</span>
                </div>
              </div>

              <div className="p-3 bg-muted/30 rounded-md border border-border space-y-1">
                <span className="text-muted-foreground block text-[11px] font-medium">Reason & Earned Shift:</span>
                <p className="text-foreground font-medium text-xs whitespace-pre-wrap">
                  {compOffModal.reason}
                </p>
              </div>

              <DialogFooter className="gap-2 sm:gap-0 pt-2">
                <Button variant="outline" size="sm" onClick={() => setCompOffModal(null)}>Close</Button>
                {!readOnly && (
                  <Button size="sm" variant="secondary" className="text-xs" onClick={() => { const d = compOffModal; setCompOffModal(null); handleCellClick(d.empCode, d.empName, d.deptName, d.date, "Present (CO)", d.actualIn, d.actualOut, d.details, undefined, true); }}>Edit / Regularize</Button>
                )}
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Approved Half Day Leave Details Modal */}
      <Dialog open={!!halfDayLeaveModal?.isOpen} onOpenChange={(open) => !open && setHalfDayLeaveModal(null)}>
        <DialogContent className="sm:max-w-[480px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <BadgeCheck className="w-5 h-5 text-purple-600 dark:text-purple-400" />
              Half Day Leave Details (Approved)
            </DialogTitle>
            <DialogDescription>
              Approved Half Day leave record credited as 0.5 Day Leave with no LOP deduction.
            </DialogDescription>
          </DialogHeader>
          {halfDayLeaveModal && (
            <div className="space-y-4 py-2 text-xs">
              <div className="flex items-center gap-2 p-2.5 rounded-md bg-purple-50 dark:bg-purple-950/40 border border-purple-200 dark:border-purple-800 text-purple-800 dark:text-purple-200 font-medium">
                <BadgeCheck className="w-4 h-4 text-purple-600 dark:text-purple-400 shrink-0" />
                <span>This date has an approved <strong>Half Day ({halfDayLeaveModal.leaveType})</strong>, credited with no LOP deduction.</span>
              </div>

              <div className="grid grid-cols-2 gap-2 bg-muted/40 p-3 rounded-md border border-border">
                <div>
                  <span className="text-muted-foreground block text-[11px]">Employee</span>
                  <span className="font-semibold text-foreground">{halfDayLeaveModal.empName} <span className="mono text-primary">({halfDayLeaveModal.empCode})</span></span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px]">Department</span>
                  <span className="font-semibold text-foreground">{halfDayLeaveModal.deptName}</span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px]">Leave Date</span>
                  <span className="font-mono font-semibold text-foreground">{halfDayLeaveModal.date}</span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px]">Leave Type</span>
                  <span className="font-semibold text-foreground">{halfDayLeaveModal.leaveType} ({halfDayLeaveModal.leaveCode})</span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px]">Granted Duration</span>
                  <span className="font-semibold text-purple-600 dark:text-purple-400">{halfDayLeaveModal.duration}</span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px]">Status</span>
                  <span className="font-semibold text-emerald-600 dark:text-emerald-400">Approved</span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px]">Recorded Check In</span>
                  <span className={`font-mono text-xs font-medium ${halfDayLeaveModal.actualIn !== "—" ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground"}`}>
                    {halfDayLeaveModal.actualIn !== "—" ? halfDayLeaveModal.actualIn : "—"}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px]">Recorded Check Out</span>
                  <span className={`font-mono text-xs font-medium ${halfDayLeaveModal.actualOut !== "—" ? "text-rose-500 dark:text-rose-400" : "text-muted-foreground"}`}>
                    {halfDayLeaveModal.actualOut !== "—" ? halfDayLeaveModal.actualOut : "—"}
                  </span>
                </div>
              </div>

              <div className="p-3 bg-muted/30 rounded-md border border-border space-y-1">
                <span className="text-muted-foreground block text-[11px] font-medium">Reason for Leave:</span>
                <p className="text-foreground font-medium text-xs whitespace-pre-wrap">
                  {halfDayLeaveModal.reason}
                </p>
              </div>

              <DialogFooter className="gap-2 sm:gap-0 pt-2">
                <Button variant="outline" size="sm" onClick={() => setHalfDayLeaveModal(null)}>Close</Button>
                {!readOnly && (
                  <Button size="sm" variant="secondary" className="text-xs" onClick={() => { const d = halfDayLeaveModal; setHalfDayLeaveModal(null); handleCellClick(d.empCode, d.empName, d.deptName, d.date, `Half Day (${d.leaveCode})`, d.actualIn, d.actualOut, undefined, d.details, undefined, true); }}>Edit / Regularize</Button>
                )}
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Approved On Duty (OD) Details Modal */}
      <Dialog open={!!odModal?.isOpen} onOpenChange={(open) => !open && setOdModal(null)}>
        <DialogContent className="sm:max-w-[480px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <MapPin className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
              {odModal?.duration.includes("Half") ? "Half Day On Duty Details (Approved)" : "On Duty (OD) Details (Approved)"}
            </DialogTitle>
            <DialogDescription>
              {odModal?.duration.includes("Half")
                ? "Approved Half Day On Duty record credited as 0.5 Day OD with no LOP deduction."
                : "Approved full day On Duty (OD) record credited as Present with no LOP deduction."}
            </DialogDescription>
          </DialogHeader>
          {odModal && (
            <div className="space-y-4 py-2 text-xs">
              <div className="flex items-center gap-2 p-2.5 rounded-md bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 text-indigo-800 dark:text-indigo-200 font-medium">
                <BadgeCheck className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                <span>This date has an approved <strong>{odModal.duration.includes("Half") ? "Half Day On Duty (OD)" : "On Duty (OD)"}</strong>, credited with no LOP deduction.</span>
              </div>

              <div className="grid grid-cols-2 gap-2 bg-muted/40 p-3 rounded-md border border-border">
                <div>
                  <span className="text-muted-foreground block text-[11px]">Employee</span>
                  <span className="font-semibold text-foreground">{odModal.empName} <span className="mono text-primary">({odModal.empCode})</span></span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px]">Department</span>
                  <span className="font-semibold text-foreground">{odModal.deptName}</span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px]">OD Date</span>
                  <span className="font-mono font-semibold text-foreground">{odModal.date}</span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px]">Location</span>
                  <span className="font-semibold text-foreground">{odModal.location}</span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px]">Granted Duration</span>
                  <span className="font-semibold text-indigo-600 dark:text-indigo-400">{odModal.duration}</span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px]">Status</span>
                  <span className="font-semibold text-emerald-600 dark:text-emerald-400">Approved</span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px]">Recorded Check In</span>
                  <span className={`font-mono text-xs font-medium ${odModal.actualIn !== "—" ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground"}`}>
                    {odModal.actualIn !== "—" ? odModal.actualIn : "—"}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px]">Recorded Check Out</span>
                  <span className={`font-mono text-xs font-medium ${odModal.actualOut !== "—" ? "text-rose-500 dark:text-rose-400" : "text-muted-foreground"}`}>
                    {odModal.actualOut !== "—" ? odModal.actualOut : "—"}
                  </span>
                </div>
              </div>

              <div className="p-3 bg-muted/30 rounded-md border border-border space-y-1">
                <span className="text-muted-foreground block text-[11px] font-medium">Purpose / Task:</span>
                <p className="text-foreground font-medium text-xs whitespace-pre-wrap">
                  {odModal.purpose}
                </p>
              </div>

              <DialogFooter className="gap-2 sm:gap-0 pt-2">
                <Button variant="outline" size="sm" onClick={() => setOdModal(null)}>Close</Button>
                {!readOnly && (
                  <Button size="sm" variant="secondary" className="text-xs" onClick={() => { const d = odModal; setOdModal(null); handleCellClick(d.empCode, d.empName, d.deptName, d.date, d.duration.includes("Half") ? "Half Day (OD)" : "OD", d.actualIn, d.actualOut, undefined, undefined, d.details, true); }}>Edit / Regularize</Button>
                )}
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Working Hours Details Modal (Read-Only) */}
      <Dialog open={Boolean(workingHoursModal?.isOpen)} onOpenChange={(open) => !open && setWorkingHoursModal(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-bold text-foreground">
              <Clock className="w-4 h-4 text-primary" />
              Work Hours Details
            </DialogTitle>
            <DialogDescription>
              Daily work hours and biometric punch logs for {workingHoursModal?.empName} ({workingHoursModal?.empCode}).
            </DialogDescription>
          </DialogHeader>

          {workingHoursModal && (
            <div className="space-y-4 py-2">
              {/* Employee & Date info */}
              <div className="bg-muted/40 border border-border/60 rounded-lg p-3 text-xs space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Employee:</span>
                  <span className="font-semibold text-foreground">{workingHoursModal.empName} ({workingHoursModal.empCode})</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Department:</span>
                  <span className="font-medium text-foreground">{workingHoursModal.deptName}</span>
                </div>
                {workingHoursModal.contractorName && workingHoursModal.contractorName !== "—" && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Contractor:</span>
                    <span className="font-medium text-foreground">{workingHoursModal.contractorName}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Date:</span>
                  <span className="font-semibold text-foreground">
                    {format(new Date(workingHoursModal.date + "T00:00:00"), "EEEE, dd MMMM yyyy")}
                  </span>
                </div>
              </div>

              {/* Work Hours and Day Status Cards */}
              <div className="grid grid-cols-2 gap-3">
                <div className="bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 rounded-lg p-3 text-center">
                  <div className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400 uppercase tracking-wider">
                    Work Hours
                  </div>
                  <div className="text-2xl font-bold font-mono text-emerald-800 dark:text-emerald-300 mt-1">
                    {workingHoursModal.workHrs > 0
                      ? `${workingHoursModal.workHrs.toFixed(2)} Hrs`
                      : "0.00 Hrs"}
                  </div>
                </div>

                <div className="bg-muted/50 border border-border rounded-lg p-3 text-center">
                  <div className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">
                    Day Status
                  </div>
                  <div className="text-base font-bold text-foreground mt-2">
                    {workingHoursModal.status}
                  </div>
                </div>
              </div>

              {/* In / Out Timestamps */}
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="border border-border/60 rounded-md p-2.5 bg-card">
                  <span className="text-muted-foreground block text-[11px]">First Check In:</span>
                  <span className={`font-mono font-semibold text-sm ${workingHoursModal.actualIn !== "—" ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground"}`}>
                    {workingHoursModal.actualIn}
                  </span>
                </div>
                <div className="border border-border/60 rounded-md p-2.5 bg-card">
                  <span className="text-muted-foreground block text-[11px]">Last Check Out:</span>
                  <span className={`font-mono font-semibold text-sm ${workingHoursModal.actualOut !== "—" ? "text-rose-500 dark:text-rose-400" : "text-muted-foreground"}`}>
                    {workingHoursModal.actualOut}
                  </span>
                </div>
              </div>

              {/* Punch Logs */}
              {workingHoursModal.punches && workingHoursModal.punches.length > 0 && (
                <div className="border border-border/60 rounded-md p-3 bg-muted/20">
                  <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider block mb-2">
                    Biometric Punch Logs ({workingHoursModal.punches.length})
                  </span>
                  <div className="max-h-32 overflow-y-auto space-y-1">
                    {workingHoursModal.punches.map((p, pIdx) => (
                      <div key={pIdx} className="flex justify-between items-center text-xs py-1 border-b border-border/30 last:border-0">
                        <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${p.type === "IN" ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300" : "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300"}`}>
                          PUNCH {p.type}
                        </span>
                        <span className="font-mono text-muted-foreground">{p.time}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <DialogFooter className="pt-2">
                <Button variant="outline" size="sm" onClick={() => setWorkingHoursModal(null)}>
                  Close
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
