import React, { useState, useMemo, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { format, startOfDay, endOfDay, subDays, addDays } from "date-fns";
import { DateRange } from "react-day-picker";
import { toast } from "sonner";
import * as XLSX from "xlsx";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { exportRowsToExcel, exportAttendanceToExcel } from "@/lib/excel";
import { exportAttendanceToPdf, exportTableToPdf } from "@/lib/pdf";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { DateRangePicker } from "@/components/ui/date-range-picker";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  MapPin,
  Search,
  RefreshCw,
  LogIn,
  LogOut,
  Calendar,
  ShieldCheck,
  Loader2,
  Eye,
  Trash2,
  Clock,
  Navigation,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  ChevronsLeft,
  ChevronsRight,
  Download,
  CalendarDays,
  ListFilter,
  FileSpreadsheet,
  FileText,
} from "lucide-react";
import {
  fetchFaceAttendanceLogs,
  deleteFaceAttendanceLog,
  FaceAttendanceRecord,
  reverseGeocodeCoordinates,
} from "@/lib/face-attendance-api";
import { useDatabaseEmployees, getDatabaseEmployee, getCanonicalEmpCode } from "@/lib/db-employees";
import { supabase } from "@/integrations/supabase/client";

import { useRole } from "@/lib/roles";
import { useRouterState } from "@tanstack/react-router";

function GeoLocationCell({
  latitude,
  longitude,
  accuracy,
}: {
  latitude: number;
  longitude: number;
  accuracy?: number;
}) {
  const [address, setAddress] = useState<string>("");

  useEffect(() => {
    let active = true;
    reverseGeocodeCoordinates(latitude, longitude).then((addr) => {
      if (active && addr) setAddress(addr);
    });
    return () => {
      active = false;
    };
  }, [latitude, longitude]);

  return (
    <div className="space-y-0.5">
      <div className="font-semibold text-foreground text-xs flex items-center gap-1">
        <Navigation className="h-3 w-3 text-emerald-600 shrink-0" />
        <span className="truncate max-w-[170px]" title={address || `${latitude.toFixed(4)}, ${longitude.toFixed(4)}`}>
          {address || "Locating area..."}
        </span>
      </div>
      <div className="font-mono text-[10px] text-muted-foreground">
        {latitude.toFixed(4)}, {longitude.toFixed(4)}
        {accuracy && ` (±${Math.round(accuracy)}m)`}
      </div>
    </div>
  );
}

export function FaceAttendanceLogsTab({
  isESS = false,
  employeeCode,
}: {
  isESS?: boolean;
  employeeCode?: string;
} = {}) {
  const queryClient = useQueryClient();
  const { data: dbEmployeesMap, isLoading: isLoadingDbEmp } = useDatabaseEmployees();
  const role = useRole();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const isHRorAdmin = role === "Admin" || role === "HR Admin" || role === "Management";
  const isESSView = isESS || pathname.startsWith("/me") || (role === "Employee" && !isHRorAdmin);

  // Fetch logged in user auth info to resolve employee code for ESS
  const { data: authEmployeeInfo } = useQuery({
    queryKey: ["auth_employee_info_face_logs"],
    queryFn: async () => {
      const { data: u } = await supabase.auth.getUser();
      if (!u?.user) return null;
      let empCode = "";
      const email = (u.user.email || "").toLowerCase();
      if (email.endsWith("@employee.precast.erp")) {
        const prefix = email.split("@")[0].toUpperCase();
        if (prefix !== "EMPLOYEE") empCode = prefix;
      } else if (u.user.user_metadata?.emp_code) {
        empCode = String(u.user.user_metadata.emp_code).toUpperCase();
      }
      return { empCode, email };
    },
    staleTime: 5 * 60 * 1000,
  });

  const targetEmpCode = employeeCode || (isESSView ? authEmployeeInfo?.empCode : undefined);

  // Active sub-tab: "daily_summary" | "all_transactions"
  const [activeTab, setActiveTab] = useState<"daily_summary" | "all_transactions">("daily_summary");

  // Dual search terms
  const [searchTerm, setSearchTerm] = useState("");
  const [searchTermSecondary, setSearchTermSecondary] = useState("");

  const [dateRange, setDateRange] = useState<DateRange | undefined>({
    from: startOfDay(new Date()),
    to: endOfDay(new Date()),
  });
  const [punchTypeFilter, setPunchTypeFilter] = useState<string>("ALL");

  // Pagination states
  const [pageSize, setPageSize] = useState<number>(15);
  const [currentPage, setCurrentPage] = useState<number>(1);

  // Modal states
  const [viewingRecord, setViewingRecord] = useState<FaceAttendanceRecord | null>(null);
  const [deletingRecord, setDeletingRecord] = useState<FaceAttendanceRecord | null>(null);

  // Expand / collapse state for grouped daily transactions in All Transactions tab
  const [expandedRowIds, setExpandedRowIds] = useState<Set<string>>(new Set());

  const toggleRowExpand = (id: string) => {
    setExpandedRowIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // Buffer date range by 1 day on each side to ensure overnight / cross-midnight shifts always pair accurately
  const queryDateRange = useMemo(() => {
    if (!dateRange?.from) return dateRange;
    const from = subDays(startOfDay(dateRange.from), 1);
    const to = dateRange.to ? addDays(endOfDay(dateRange.to), 1) : addDays(endOfDay(dateRange.from), 1);
    return { from, to };
  }, [dateRange]);

  const {
    data: logs = [],
    isLoading: isLoadingLogs,
    refetch,
    isRefetching,
  } = useQuery({
    queryKey: [
      "face_attendance_logs",
      queryDateRange?.from?.toISOString(),
      queryDateRange?.to?.toISOString(),
      punchTypeFilter,
      targetEmpCode || "ALL",
    ],
    queryFn: () =>
      fetchFaceAttendanceLogs({
        dateRange: queryDateRange,
        punch_type: punchTypeFilter,
        employee_code: targetEmpCode,
        limit: 1000,
      }),
  });

  const isLoading = isLoadingLogs;

  // Delete mutation
  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      await deleteFaceAttendanceLog(id);
    },
    onSuccess: () => {
      toast.success("Attendance record deleted successfully.");
      queryClient.invalidateQueries({ queryKey: ["face_attendance_logs"] });
      setDeletingRecord(null);
    },
    onError: (err: Error) => {
      toast.error(err.message || "Failed to delete record.");
    },
  });

  // Fetch active Comp Off leave requests to check used dates across all employees
  const { data: allCompOffRequests = [] } = useQuery({
    queryKey: ["hr_comp_off_requests_face_logs"],
    staleTime: 5 * 60 * 1000,
    gcTime: 15 * 60 * 1000,
    queryFn: async () => {
      const { data } = await (supabase as any)
        .from("hr_leave_requests")
        .select("employee_id, days, reason, start_date, end_date, hr_leave_types!inner(code)")
        .eq("hr_leave_types.code", "CO")
        .neq("status", "rejected");
      return data || [];
    },
  });

  // =========================================================================
  // Process Daily Summary Tab Data (Shift-based calculation)
  // Exact same logic as hr.attendance.tsx:
  // 1. Groups punches by employee ID and forms shifts within 20h max window
  // 2. Pairs overnight check-in (e.g. 29 Sep 06:31 PM) with next-day check-out (30 Sep 10:41 AM)
  // 3. Enriches employee details from:
  //    vme_management, vme_staff, blue_collar_employees, subcontractor_labour
  // 4. Calculates Net Work Hours, Gross Total Hours, Sunday & Overtime Comp-Off
  // =========================================================================
  const dailySummaryRows = useMemo(() => {
    if (!logs.length) return [];

    const safeStartDate = dateRange?.from ? format(dateRange.from, "yyyy-MM-dd") : "1970-01-01";
    const safeEndDate = dateRange?.to ? format(dateRange.to, "yyyy-MM-dd") : "2099-12-31";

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

    let filteredLogs = logs;
    if (targetEmpCode) {
      const targetCanon = getCanonicalEmpCode(targetEmpCode, dbEmployeesMap) || targetEmpCode.trim().toUpperCase();
      const numTarget = !isNaN(Number(targetCanon)) ? String(parseInt(targetCanon, 10)) : targetCanon;
      const padTarget = !isNaN(Number(targetCanon)) ? targetCanon.padStart(5, "0") : targetCanon;
      const targetCodes = new Set([targetCanon, numTarget, padTarget, targetEmpCode.trim().toUpperCase()]);
      filteredLogs = logs.filter((l) => {
        const c = getCanonicalEmpCode(l.employee_code, dbEmployeesMap) || l.employee_code.trim().toUpperCase();
        return targetCodes.has(c) || targetCodes.has(l.employee_code.trim().toUpperCase());
      });
    }

    filteredLogs.forEach((tx) => {
      const empCode = getCanonicalEmpCode(tx.employee_code, dbEmployeesMap) || tx.employee_code.trim().toUpperCase();
      if (!empCode || !tx.punch_time) return;

      const dateObj = new Date(tx.punch_time);
      if (isNaN(dateObj.getTime())) return;

      if (!groupedByEmp.has(empCode)) {
        groupedByEmp.set(empCode, []);
      }

      const isCheckOut = tx.punch_type === "CHECK_OUT";
      const effectiveState = isCheckOut ? "1" : "0";

      groupedByEmp.get(empCode)!.push({
        time: dateObj,
        state: effectiveState,
        raw: tx,
      });
    });

    const rows: any[] = [];
    const SHIFT_GAP_MS = 0; // instantly start new shift after checkout
    const SHIFT_MAX_DURATION_MS = 20 * 60 * 60 * 1000; // 20 hours cutoff

    Array.from(groupedByEmp.entries()).forEach(([empCode, punches]) => {
      // Sort punches chronologically
      punches.sort((a: any, b: any) => a.time.getTime() - b.time.getTime());

      // Resolve employee metadata across 4 database tables:
      // vme_management, vme_staff, blue_collar_employees, subcontractor_labour
      const cleanCode = String(empCode).trim();
      const dbEmp = getDatabaseEmployee(dbEmployeesMap, empCode);
      const samplePunch = punches[0]?.raw || {};

      const empName =
        dbEmp?.name && dbEmp.name !== cleanCode && isNaN(Number(dbEmp.name))
          ? dbEmp.name
          : samplePunch.employee_name || empCode;

      const rawCat = String(samplePunch.employee_category || "Staff").toLowerCase();
      const fallbackContractor =
        rawCat.includes("staff") || rawCat === "vme_staff"
          ? "Staff"
          : rawCat.includes("manage") || rawCat === "vme_management"
          ? "VME Group"
          : rawCat.includes("blue") || rawCat === "blue_collar_employees"
          ? "Blue Collar"
          : samplePunch.employee_category || "Staff";

      const contractorName =
        dbEmp?.contractor && dbEmp.contractor !== "—"
          ? dbEmp.contractor
          : dbEmp?.sourceTable === "vme_management"
          ? "VME Group"
          : dbEmp?.sourceTable === "vme_staff"
          ? "Staff"
          : fallbackContractor;

      const deptName = dbEmp?.department && dbEmp.department !== "—" ? dbEmp.department : dbEmp?.sourceTable === "vme_management" ? "Management" : "—";
      const designation = dbEmp?.designation && dbEmp.designation !== "—" ? dbEmp.designation : "—";

      // Group punches by shift cycles (Day Shift vs Overnight / Night Shift)
      type ShiftRecord = {
        shiftType: "DAY" | "NIGHT";
        firstCheckIn: Date | null;
        lastCheckOut: Date | null;
        workMs: number;
        grossMs: number;
        shiftDateStr: string;
      };

      const detectedShifts: ShiftRecord[] = [];

      // Partition punches by their start date
      const dateMap = new Map<string, any[]>();
      punches.forEach((p) => {
        const dStr = format(p.time, "yyyy-MM-dd");
        if (!dateMap.has(dStr)) dateMap.set(dStr, []);
        dateMap.get(dStr)!.push(p);
      });

      const dates = Array.from(dateMap.keys()).sort();

      // Track checkouts that were consumed by an overnight shift from previous day
      const consumedCheckOutTimes = new Set<number>();

      dates.forEach((dStr, dIdx) => {
        const dayPunches = dateMap.get(dStr)!;

        // Separate daytime punches from overnight punch (if any)
        const checkIns = dayPunches.filter((p) => p.state === "0");
        const checkOuts = dayPunches.filter((p) => p.state === "1" && !consumedCheckOutTimes.has(p.time.getTime()));

        if (checkIns.length === 0 && checkOuts.length === 0) return;

        // Check if there is an evening check-in that extends into next day's morning (Overnight Shift)
        let nightInPunch: any = null;
        let nightOutPunch: any = null;

        if (checkIns.length > 0) {
          const lastIn = checkIns[checkIns.length - 1];
          // A check-in is an overnight shift ONLY IF there is NO check-out on the same day after it
          const hasCheckOutAfterLastIn = checkOuts.some((co) => co.time > lastIn.time);

          if (!hasCheckOutAfterLastIn) {
            // Check if there is a checkout on the next day within 20 hours
            if (dIdx + 1 < dates.length) {
              const nextDayPunches = dateMap.get(dates[dIdx + 1])!;
              const nextDayOuts = nextDayPunches.filter((p) => p.state === "1");
              if (nextDayOuts.length > 0) {
                const candidateOut = nextDayOuts[0];
                const diffMs = candidateOut.time.getTime() - lastIn.time.getTime();
                if (candidateOut.time > lastIn.time && diffMs <= SHIFT_MAX_DURATION_MS) {
                  nightInPunch = lastIn;
                  nightOutPunch = candidateOut;
                  consumedCheckOutTimes.add(candidateOut.time.getTime());
                }
              }
            }
          }
        }

        // 1. Process Daytime Shift (all check-ins and check-outs on date dStr excluding the night shift in)
        const dayShiftIns = checkIns.filter((ci) => ci !== nightInPunch);
        const dayShiftOuts = checkOuts.filter((co) => co !== nightOutPunch && (!nightInPunch || co.time < nightInPunch.time));

        if (dayShiftIns.length > 0 || dayShiftOuts.length > 0) {
          const firstIn = dayShiftIns.length > 0 ? dayShiftIns[0].time : dayPunches[0].time;
          const lastOut = dayShiftOuts.length > 0 ? dayShiftOuts[dayShiftOuts.length - 1].time : null;

          let grossMs = 0;
          if (firstIn && lastOut && lastOut > firstIn) {
            grossMs = lastOut.getTime() - firstIn.getTime();
          }

          // Net work time
          let netWorkMs = 0;
          let currentIn: number | null = null;
          dayPunches.forEach((p) => {
            if (p === nightInPunch || consumedCheckOutTimes.has(p.time.getTime())) return;
            if (p.state === "0") {
              if (currentIn === null) currentIn = p.time.getTime();
            } else if (p.state === "1") {
              if (currentIn !== null && p.time.getTime() > currentIn) {
                netWorkMs += p.time.getTime() - currentIn;
                currentIn = null;
              }
            }
          });

          const effectiveWorkMs = netWorkMs > 0 ? netWorkMs : grossMs;

          detectedShifts.push({
            shiftType: "DAY",
            firstCheckIn: firstIn,
            lastCheckOut: lastOut,
            workMs: effectiveWorkMs,
            grossMs: grossMs > 0 ? grossMs : effectiveWorkMs,
            shiftDateStr: dStr,
          });
        }

        // 2. Process Night Shift (if present)
        if (nightInPunch && nightOutPunch) {
          const nInTime: Date = nightInPunch.time;
          const nOutTime: Date = nightOutPunch.time;
          const nGrossMs = nOutTime.getTime() - nInTime.getTime();

          detectedShifts.push({
            shiftType: "NIGHT",
            firstCheckIn: nInTime,
            lastCheckOut: nOutTime,
            workMs: nGrossMs,
            grossMs: nGrossMs,
            shiftDateStr: dStr,
          });
        }
      });

      // Map detected shifts into Daily Summary rows
      detectedShifts.forEach((shift, sIdx) => {
        const { shiftType, firstCheckIn, lastCheckOut, workMs, grossMs, shiftDateStr } = shift;

        if (shiftDateStr < safeStartDate || shiftDateStr > safeEndDate) return;

        let workTime = "—";
        if (workMs > 0 && workMs <= SHIFT_MAX_DURATION_MS) {
          const hrs = Math.floor(workMs / (1000 * 60 * 60));
          const mins = Math.floor((workMs % (1000 * 60 * 60)) / (1000 * 60));
          workTime = `${hrs.toString().padStart(2, "0")}:${mins.toString().padStart(2, "0")}`;
        }

        let totalTime = "—";
        let compOffTime = "—";
        let compOffMs = 0;
        const NINE_HOURS_MS = 9 * 60 * 60 * 1000;
        const FOUR_HOURS_MS = 4 * 60 * 60 * 1000;
        const dateObj = new Date(shiftDateStr + "T12:00:00");
        const isSunday = dateObj.getDay() === 0;

        if (grossMs > 0 && grossMs <= SHIFT_MAX_DURATION_MS) {
          const gHrs = Math.floor(grossMs / (1000 * 60 * 60));
          const gMins = Math.floor((grossMs % (1000 * 60 * 60)) / (1000 * 60));
          totalTime = `${gHrs.toString().padStart(2, "0")}:${gMins.toString().padStart(2, "0")}`;

          // Sunday rule: 100% of hours count as Comp Off. Normal days: gross > 9h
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

        const isUsed = usedCompOffMap.has(`${cleanCode}-${shiftDateStr}`) || usedCompOffMap.has(`${empCode}-${shiftDateStr}`);
        const usedDays = usedCompOffMap.get(`${cleanCode}-${shiftDateStr}`) || usedCompOffMap.get(`${empCode}-${shiftDateStr}`);
        const isApplied = appliedCompOffMap.has(`${cleanCode}-${shiftDateStr}`) || appliedCompOffMap.has(`${empCode}-${shiftDateStr}`);
        const appliedDays = appliedCompOffMap.get(`${cleanCode}-${shiftDateStr}`) || appliedCompOffMap.get(`${empCode}-${shiftDateStr}`);

        const formatFull = (d: Date | null) => (d ? format(d, "dd/MM/yyyy hh:mm a") : "—");

        rows.push({
          id: `${empCode}-${shiftDateStr}-${shiftType}-${sIdx}`,
          employee_id: empCode,
          employee_name: empName,
          contractor: contractorName,
          department: deptName,
          designation: designation,
          check_in: formatFull(firstCheckIn),
          check_out: formatFull(lastCheckOut),
          work_hrs: workTime,
          total_hrs: totalTime,
          comp_off_hrs: compOffTime,
          is_comp_off_used: isUsed,
          used_days: usedDays,
          is_comp_off_applied: isApplied,
          applied_days: appliedDays,
          is_sunday: isSunday,
          raw_date: shiftDateStr,
          raw_timestamp: firstCheckIn ? firstCheckIn.getTime() : 0,
        });
      });
    });

    // Sort summary rows descending chronologically
    rows.sort((a, b) => b.raw_timestamp - a.raw_timestamp || b.raw_date.localeCompare(a.raw_date));

    return rows;
  }, [logs, dbEmployeesMap, dateRange, allCompOffRequests]);

  // Dual Search Filter for Daily Summary
  const filteredDailySummary = useMemo(() => {
    let result = dailySummaryRows;

    if (searchTerm.trim()) {
      const q = searchTerm.toLowerCase().trim();
      result = result.filter(
        (r) =>
          r.employee_id.toLowerCase().includes(q) ||
          r.employee_name.toLowerCase().includes(q) ||
          r.contractor.toLowerCase().includes(q) ||
          r.department.toLowerCase().includes(q) ||
          r.designation.toLowerCase().includes(q)
      );
    }

    if (searchTermSecondary.trim()) {
      const q2 = searchTermSecondary.toLowerCase().trim();
      result = result.filter(
        (r) =>
          r.employee_id.toLowerCase().includes(q2) ||
          r.employee_name.toLowerCase().includes(q2) ||
          r.contractor.toLowerCase().includes(q2) ||
          r.department.toLowerCase().includes(q2) ||
          r.designation.toLowerCase().includes(q2)
      );
    }

    return result;
  }, [dailySummaryRows, searchTerm, searchTermSecondary]);

  // Dual Search Filter & Grouping for All Transactions (consolidated per employee per date)
  const filteredAllTransactions = useMemo(() => {
    const safeStart = dateRange?.from ? format(dateRange.from, "yyyy-MM-dd") : "1970-01-01";
    const safeEnd = dateRange?.to ? format(dateRange.to, "yyyy-MM-dd") : "2099-12-31";

    let rawList = logs.filter((l) => {
      if (!l.punch_time) return false;
      const dStr = format(new Date(l.punch_time), "yyyy-MM-dd");
      return dStr >= safeStart && dStr <= safeEnd;
    });

    if (punchTypeFilter && punchTypeFilter !== "ALL") {
      rawList = rawList.filter((l) => l.punch_type === punchTypeFilter);
    }

    if (searchTerm.trim()) {
      const q = searchTerm.toLowerCase().trim();
      rawList = rawList.filter(
        (l) =>
          l.employee_code.toLowerCase().includes(q) ||
          l.employee_name.toLowerCase().includes(q) ||
          l.location_name.toLowerCase().includes(q) ||
          (l.captured_location && l.captured_location.toLowerCase().includes(q))
      );
    }

    if (searchTermSecondary.trim()) {
      const q2 = searchTermSecondary.toLowerCase().trim();
      rawList = rawList.filter(
        (l) =>
          l.employee_code.toLowerCase().includes(q2) ||
          l.employee_name.toLowerCase().includes(q2) ||
          l.location_name.toLowerCase().includes(q2) ||
          (l.captured_location && l.captured_location.toLowerCase().includes(q2))
      );
    }

    if (targetEmpCode) {
      const targetCanon = getCanonicalEmpCode(targetEmpCode, dbEmployeesMap) || targetEmpCode.trim().toUpperCase();
      const numTarget = !isNaN(Number(targetCanon)) ? String(parseInt(targetCanon, 10)) : targetCanon;
      const padTarget = !isNaN(Number(targetCanon)) ? targetCanon.padStart(5, "0") : targetCanon;
      const targetCodes = new Set([targetCanon, numTarget, padTarget, targetEmpCode.trim().toUpperCase()]);
      rawList = rawList.filter((l) => {
        const c = getCanonicalEmpCode(l.employee_code, dbEmployeesMap) || l.employee_code.trim().toUpperCase();
        return targetCodes.has(c) || targetCodes.has(l.employee_code.trim().toUpperCase());
      });
    }

    // Sort punches descending by punch_time
    rawList.sort((a, b) => new Date(b.punch_time || 0).getTime() - new Date(a.punch_time || 0).getTime());

    // Group by (employee_code, date)
    const groupsMap = new Map<string, any>();

    for (const log of rawList) {
      if (!log.punch_time) continue;
      const pDate = new Date(log.punch_time);
      const dateStr = format(pDate, "yyyy-MM-dd");
      const canonicalCode = getCanonicalEmpCode(log.employee_code, dbEmployeesMap);
      const groupKey = `${canonicalCode || log.employee_code}_${dateStr}`;

      let group = groupsMap.get(groupKey);
      if (!group) {
        group = {
          id: groupKey,
          employee_code: log.employee_code,
          employee_name: log.employee_name,
          date_str: dateStr,
          date_display: format(pDate, "dd MMM yyyy"),
          snapshot_url: log.snapshot_url,
          captured_location: log.captured_location || log.location_name || "—",
          latitude: log.latitude,
          longitude: log.longitude,
          gps_accuracy_meters: log.gps_accuracy_meters,
          punch_by: log.punch_by || "—",
          check_in_count: 0,
          check_out_count: 0,
          total_punches: 0,
          punches: [],
        };
        groupsMap.set(groupKey, group);
      }

      if (log.punch_type === "CHECK_IN") group.check_in_count += 1;
      if (log.punch_type === "CHECK_OUT") group.check_out_count += 1;
      group.total_punches += 1;

      group.punches.push({
        id: log.id || `${groupKey}_${group.punches.length}`,
        punch_type: log.punch_type,
        punch_time: log.punch_time,
        time_display: format(pDate, "hh:mm:ss a"),
        captured_location: log.captured_location || log.location_name || "—",
        latitude: log.latitude,
        longitude: log.longitude,
        gps_accuracy_meters: log.gps_accuracy_meters,
        punch_by: log.punch_by || "—",
        raw: log,
      });
    }

    return Array.from(groupsMap.values());
  }, [logs, dateRange, punchTypeFilter, searchTerm, searchTermSecondary, dbEmployeesMap]);

  // Reset to page 1 whenever filters or tab changes
  useEffect(() => {
    setCurrentPage(1);
  }, [activeTab, searchTerm, searchTermSecondary, dateRange?.from?.getTime(), dateRange?.to?.getTime(), punchTypeFilter, pageSize]);

  // Active records based on tab
  const currentActiveData = activeTab === "daily_summary" ? filteredDailySummary : filteredAllTransactions;
  const totalPages = Math.max(1, Math.ceil(currentActiveData.length / pageSize));
  const startIndex = (currentPage - 1) * pageSize;
  const paginatedRows = useMemo(() => {
    return currentActiveData.slice(startIndex, startIndex + pageSize);
  }, [currentActiveData, startIndex, pageSize]);

  // =========================================================================
  // Excel & PDF Exports (Exact same layout, styles, and branding as Attendance page)
  // =========================================================================
  const handleExportExcel = () => {
    if (!currentActiveData.length) {
      toast.info("No data available to export.");
      return;
    }

    const safeStartDate = dateRange?.from ? format(dateRange.from, "yyyy-MM-dd") : "start";
    const safeEndDate = dateRange?.to ? format(dateRange.to, "yyyy-MM-dd") : "end";

    let filterName = "";
    if (searchTerm) {
      const firstRowName = currentActiveData[0]?.employee_name;
      const allSame = firstRowName && currentActiveData.every((r: any) => r.employee_name === firstRowName);
      filterName = allSame ? firstRowName : searchTerm;
    }

    if (activeTab === "daily_summary") {
      const keys = ["employee_id", "employee_name", "contractor", "department", "designation", "check_in", "check_out", "work_hrs", "total_hrs", "comp_off_hrs"];
      const headers = ["Employee ID", "Employee Name", "Contractor", "Department", "Designation", "Check In", "Check Out", "Work Hrs", "Total Hrs", "Comp Off (Hrs)"];
      exportAttendanceToExcel(
        filteredDailySummary,
        keys,
        headers,
        dateRange || { from: new Date(), to: new Date() },
        `Face_Attendance_Daily_Summary_${safeStartDate}_to_${safeEndDate}.xlsx`,
        filterName
      );
    } else {
      const exportCols = [
        { header: "Date", key: "date_display" as const },
        { header: "Employee Code", key: "employee_code" as const },
        { header: "Employee Name", key: "employee_name" as const },
        { header: "Captured Location", key: "captured_location" as const },
        { header: "GPS Coordinates", getValue: (r: any) => r.latitude && r.longitude ? `${r.latitude.toFixed(4)}, ${r.longitude.toFixed(4)}` : "—" },
        { header: "Punch By", getValue: (r: any) => r.punch_by || r.punches?.[0]?.punch_by || "—" },
        { header: "Check In Count", getValue: (r: any) => r.check_in_count },
        { header: "Check Out Count", getValue: (r: any) => r.check_out_count },
        { header: "Total Punches", getValue: (r: any) => r.total_punches },
        { header: "Punches Timeline", getValue: (r: any) => r.punches?.map((p: any) => `${p.punch_type === "CHECK_IN" ? "IN" : "OUT"} - ${p.time_display}${p.punch_by && p.punch_by !== "—" ? ` (${p.punch_by})` : ""}`).join(" | ") || "—" },
      ];
      exportRowsToExcel(
        filteredAllTransactions,
        exportCols,
        `Face_Attendance_Transactions_${safeStartDate}_to_${safeEndDate}.xlsx`
      );
    }

    toast.success("Excel report exported successfully.");
  };

  const handleExportPDF = () => {
    if (!currentActiveData.length) {
      toast.info("No data available to export.");
      return;
    }

    const safeStartDate = dateRange?.from ? format(dateRange.from, "yyyy-MM-dd") : "start";
    const safeEndDate = dateRange?.to ? format(dateRange.to, "yyyy-MM-dd") : "end";

    let filterName = "";
    if (searchTerm) {
      const firstRowName = currentActiveData[0]?.employee_name;
      const allSame = firstRowName && currentActiveData.every((r: any) => r.employee_name === firstRowName);
      filterName = allSame ? firstRowName : searchTerm;
    }

    if (activeTab === "daily_summary") {
      const keys = ["employee_id", "employee_name", "contractor", "department", "designation", "check_in", "check_out", "work_hrs", "total_hrs", "comp_off_hrs"];
      const headers = ["Employee ID", "Employee Name", "Contractor", "Department", "Designation", "Check In", "Check Out", "Work Hrs", "Total Hrs", "Comp Off (Hrs)"];
      exportAttendanceToPdf(
        filteredDailySummary,
        keys,
        headers,
        dateRange || { from: new Date(), to: new Date() },
        `Face_Attendance_Daily_Summary_${safeStartDate}_to_${safeEndDate}.pdf`,
        filterName
      );
    } else {
      const headers = ["Date", "Employee Code", "Employee Name", "Captured Location", "Punch By", "Punches Summary", "Punches Timeline"];
      const tableData = filteredAllTransactions.map((l: any) => [
        l.date_display,
        l.employee_code,
        l.employee_name,
        l.captured_location || "—",
        l.punch_by || l.punches?.[0]?.punch_by || "—",
        `${l.check_in_count} In / ${l.check_out_count} Out (${l.total_punches} total)`,
        l.punches?.map((p: any) => `${p.punch_type === "CHECK_IN" ? "IN" : "OUT"}: ${p.time_display}${p.punch_by && p.punch_by !== "—" ? ` (${p.punch_by})` : ""}`).join(" | ") || "—",
      ]);
      exportTableToPdf(headers, tableData, "Face Attendance Transactions", `Face_Attendance_Transactions_${safeStartDate}_to_${safeEndDate}.pdf`);
    }

    toast.success("PDF report downloaded successfully.");
  };

  return (
    <div className="space-y-3.5">
      {/* Top Filter Bar */}
      <Card className="border-border shadow-sm">
        <CardContent className="p-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2.5 items-end">
            {/* Date Range Picker */}
            <div className="space-y-1">
              <label className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5">
                <Calendar className="h-3.5 w-3.5 text-primary" /> Date Range
              </label>
              <DateRangePicker date={dateRange} setDate={setDateRange} placeholder="Select date range" />
            </div>

            {/* Punch Type Filter */}
            <div className="space-y-1">
              <label className="text-xs font-semibold text-muted-foreground">Punch Type</label>
              <Select value={punchTypeFilter} onValueChange={setPunchTypeFilter}>
                <SelectTrigger className="h-9 text-xs sm:text-sm">
                  <SelectValue placeholder="All Punches" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All Punches</SelectItem>
                  <SelectItem value="CHECK_IN">Check-In Only</SelectItem>
                  <SelectItem value="CHECK_OUT">Check-Out Only</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Search Bar 1 */}
            <div className="space-y-1">
              <label className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5">
                <Search className="h-3.5 w-3.5 text-primary" /> Search 1 (ID / Name / Dept)
              </label>
              <Input
                type="text"
                placeholder="Search code, name, dept..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="text-xs sm:text-sm h-9"
              />
            </div>

            {/* Refresh Button */}
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => refetch()}
                disabled={isRefetching}
                className="h-9 gap-1.5 w-full font-medium text-xs cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isRefetching ? "animate-spin" : ""}`} />
                Refresh Logs
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Main Table Card with Tabs Switcher */}
      <Card className="border-border shadow-sm overflow-hidden flex flex-col">
        <CardHeader className="py-2.5 px-3 sm:px-4 bg-muted/20 border-b border-border flex flex-col md:flex-row items-start md:items-center justify-between gap-2.5">
          {/* Sub-Tabs Switcher */}
          <div className="flex items-center bg-muted p-1 rounded-lg border border-border w-full md:w-auto shrink-0">
            <button
              onClick={() => setActiveTab("daily_summary")}
              className={`flex-1 md:flex-initial flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-semibold rounded-md transition-all cursor-pointer ${
                activeTab === "daily_summary"
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <CalendarDays className="h-3.5 w-3.5 text-primary shrink-0" />
              <span>Daily Summary</span>
              <span className="text-[10px] opacity-75">({filteredDailySummary.length})</span>
            </button>
            <button
              onClick={() => setActiveTab("all_transactions")}
              className={`flex-1 md:flex-initial flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-semibold rounded-md transition-all cursor-pointer ${
                activeTab === "all_transactions"
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <ListFilter className="h-3.5 w-3.5 text-primary shrink-0" />
              <span>All Transactions</span>
              <span className="text-[10px] opacity-75">({filteredAllTransactions.length})</span>
            </button>
          </div>

          {/* Right Controls: Search 2, Per Page, Exports */}
          <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap w-full md:w-auto justify-between md:justify-end">
            <div className="relative flex-1 sm:flex-initial w-full sm:w-48 md:w-56">
              <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                placeholder="Search 2: intersection..."
                value={searchTermSecondary}
                onChange={(e) => setSearchTermSecondary(e.target.value)}
                className="pl-8 h-8 text-xs w-full"
              />
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <span className="text-xs text-muted-foreground hidden xs:inline">Per page:</span>
              <Select
                value={pageSize >= 9999 ? "all" : String(pageSize)}
                onValueChange={(val) => setPageSize(val === "all" ? 100000 : Number(val))}
              >
                <SelectTrigger className="h-8 w-[68px] sm:w-[72px] text-xs font-medium">
                  <SelectValue placeholder="15" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="15">15</SelectItem>
                  <SelectItem value="25">25</SelectItem>
                  <SelectItem value="50">50</SelectItem>
                  <SelectItem value="100">100</SelectItem>
                  <SelectItem value="all">All</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <Button
                variant="outline"
                size="sm"
                onClick={handleExportExcel}
                disabled={currentActiveData.length === 0}
                className="h-8 text-xs gap-1 sm:gap-1.5 px-2 sm:px-2.5 cursor-pointer"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
                <span className="hidden xs:inline">Excel</span>
              </Button>

              <Button
                variant="outline"
                size="sm"
                onClick={handleExportPDF}
                disabled={currentActiveData.length === 0}
                className="h-8 text-xs gap-1 sm:gap-1.5 px-2 sm:px-2.5 cursor-pointer"
              >
                <FileText className="h-3.5 w-3.5 text-rose-600" />
                <span className="hidden xs:inline">PDF</span>
              </Button>
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          <div className="overflow-auto max-h-[540px] sm:max-h-[600px] w-full border-b border-border/40 scrollbar-thin">
            {/* ========================================================================= */}
            {/* TAB 1: DAILY SUMMARY TABLE */}
            {/* ========================================================================= */}
            {activeTab === "daily_summary" && (
              <table className="w-full text-left text-xs border-collapse min-w-[960px]">
                <thead className="sticky top-0 z-10 bg-muted/95 backdrop-blur-md shadow-sm border-b-2 border-border">
                  <tr className="text-muted-foreground font-semibold">
                    <th className="py-2.5 px-3 border-r border-border w-12 text-center bg-muted/95">#</th>
                    <th className="py-2.5 px-3 border-r border-border bg-muted/95 whitespace-nowrap">Employee ID</th>
                    <th className="py-2.5 px-3 border-r border-border bg-muted/95 whitespace-nowrap">Employee Name</th>
                    <th className="py-2.5 px-3 border-r border-border bg-muted/95 whitespace-nowrap">Contractor</th>
                    <th className="py-2.5 px-3 border-r border-border bg-muted/95 whitespace-nowrap">Department</th>
                    <th className="py-2.5 px-3 border-r border-border bg-muted/95 whitespace-nowrap">Designation</th>
                    <th className="py-2.5 px-3 border-r border-border bg-muted/95 text-right whitespace-nowrap">Check In</th>
                    <th className="py-2.5 px-3 border-r border-border bg-muted/95 text-right whitespace-nowrap">Check Out</th>
                    <th className="py-2.5 px-3 border-r border-border bg-muted/95 text-right whitespace-nowrap">Work Hours</th>
                    <th className="py-2.5 px-3 border-r border-border bg-muted/95 text-right whitespace-nowrap">Total Hours</th>
                    <th className="py-2.5 px-3 bg-muted/95 text-right whitespace-nowrap">Comp Off (Hrs)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border border-b border-border">
                  {isLoading ? (
                    <tr>
                      <td colSpan={11} className="py-10 text-center text-muted-foreground">
                        <Loader2 className="h-5 w-5 animate-spin mx-auto mb-2 text-primary" />
                        Calculating daily attendance summaries...
                      </td>
                    </tr>
                  ) : paginatedRows.length === 0 ? (
                    <tr>
                      <td colSpan={11} className="py-10 text-center text-muted-foreground">
                        No attendance summary records found matching your filters.
                      </td>
                    </tr>
                  ) : (
                    paginatedRows.map((row: any, idx: number) => (
                      <tr key={row.id} className="hover:bg-muted/30 transition-colors align-middle">
                        <td className="py-2.5 px-3 text-center text-muted-foreground font-mono border-r border-border bg-muted/5 align-middle">
                          {startIndex + idx + 1}
                        </td>
                        <td className="py-2.5 px-3 font-mono font-bold text-primary border-r border-border whitespace-nowrap align-middle">
                          {row.employee_id}
                        </td>
                        <td className="py-2.5 px-3 font-semibold text-foreground border-r border-border whitespace-nowrap align-middle">
                          {row.employee_name}
                        </td>
                        <td className="py-2.5 px-3 text-muted-foreground border-r border-border whitespace-nowrap align-middle">
                          <span className="font-medium text-foreground">{row.contractor}</span>
                        </td>
                        <td className="py-2.5 px-3 text-muted-foreground border-r border-border whitespace-nowrap align-middle">
                          {row.department}
                        </td>
                        <td className="py-2.5 px-3 text-muted-foreground border-r border-border whitespace-nowrap align-middle">
                          {row.designation}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-right font-medium text-emerald-600 dark:text-emerald-400 border-r border-border whitespace-nowrap align-middle">
                          {row.check_in}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-right font-medium text-blue-600 dark:text-blue-400 border-r border-border whitespace-nowrap align-middle">
                          {row.check_out}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-right font-bold text-emerald-600 dark:text-emerald-400 border-r border-border whitespace-nowrap align-middle">
                          {row.work_hrs}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-right font-bold text-primary border-r border-border whitespace-nowrap align-middle">
                          {row.total_hrs}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-right font-bold whitespace-nowrap align-middle">
                          {row.is_comp_off_applied ? (
                            <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                              Comp Off Applied ({row.applied_days === 0.5 ? "0.5 Day" : "1.0 Day"})
                            </span>
                          ) : row.is_comp_off_used ? (
                            <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-bold bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                              Used ({row.used_days === 0.5 ? "0.5 Day" : "1.0 Day"})
                            </span>
                          ) : row.comp_off_hrs !== "—" ? (
                            <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-bold bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30">
                              {row.comp_off_hrs} (Available)
                            </span>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            )}

            {/* ========================================================================= */}
            {/* TAB 2: ALL TRANSACTIONS TABLE */}
            {/* ========================================================================= */}
            {activeTab === "all_transactions" && (
              <table className="w-full text-left text-xs border-collapse min-w-[840px]">
                <thead className="sticky top-0 z-10 bg-muted/95 backdrop-blur-md shadow-sm border-b-2 border-border">
                  <tr className="text-muted-foreground font-semibold">
                    <th className="py-2.5 px-3 border-r border-border w-12 text-center bg-muted/95">#</th>
                    <th className="py-2.5 px-3 border-r border-border bg-muted/95">Employee</th>
                    <th className="py-2.5 px-3 border-r border-border bg-muted/95">Date</th>
                    <th className="py-2.5 px-3 border-r border-border bg-muted/95">Captured Location</th>
                    <th className="py-2.5 px-3 border-r border-border bg-muted/95">GPS Geolocation</th>
                    <th className="py-2.5 px-3 border-r border-border bg-muted/95">Punch Type</th>
                    <th className="py-2.5 px-3 bg-muted/95 text-center">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border border-b border-border">
                  {isLoading ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-muted-foreground">
                        <Loader2 className="h-5 w-5 animate-spin mx-auto mb-2 text-primary" />
                        Loading biometric transactions...
                      </td>
                    </tr>
                  ) : paginatedRows.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-muted-foreground">
                        No face attendance punches recorded for this date.
                      </td>
                    </tr>
                  ) : (
                    paginatedRows.map((row: any, idx: number) => {
                      const isExpanded = expandedRowIds.has(row.id);

                      return (
                        <tr key={row.id} className="hover:bg-muted/30 transition-colors align-middle">
                          <td className="py-2.5 px-3 text-center text-muted-foreground font-mono border-r border-border bg-muted/5 align-middle">
                            {startIndex + idx + 1}
                          </td>
                          <td className="py-2.5 px-3 border-r border-border align-middle">
                            <div className="flex items-center gap-2.5">
                              {row.snapshot_url ? (
                                <img
                                  src={row.snapshot_url}
                                  alt={row.employee_name}
                                  className="w-8 h-8 rounded-full object-cover border border-border shrink-0"
                                />
                              ) : (
                                <div className="w-8 h-8 rounded-full bg-primary/10 text-primary flex items-center justify-center font-bold text-xs shrink-0">
                                  {row.employee_name.slice(0, 2).toUpperCase()}
                                </div>
                              )}
                              <div>
                                <div className="font-semibold text-foreground text-sm">{row.employee_name}</div>
                                <div className="font-mono text-[11px] text-muted-foreground font-bold">
                                  {row.employee_code}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="py-2.5 px-3 font-mono font-medium text-foreground whitespace-nowrap border-r border-border align-middle">
                            <span className="text-xs font-semibold text-foreground">
                              {row.date_display}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap border-r border-border align-middle">
                            <Badge variant="secondary" className="font-medium text-xs bg-muted border-border gap-1">
                              <MapPin className="h-3 w-3 text-primary shrink-0" />
                              {row.captured_location}
                            </Badge>
                          </td>
                          <td className="py-2.5 px-3 border-r border-border align-middle">
                            {row.latitude !== undefined && row.longitude !== undefined ? (
                              <GeoLocationCell
                                latitude={row.latitude}
                                longitude={row.longitude}
                                accuracy={row.gps_accuracy_meters}
                              />
                            ) : (
                              <span className="text-muted-foreground">—</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 border-r border-border align-middle">
                            <div className="space-y-1.5">
                              {/* Initial Counts & Toggle Button */}
                              <div className="flex items-center gap-1.5 flex-wrap">
                                {row.check_in_count > 0 && (
                                  <Badge
                                    variant="outline"
                                    className="gap-1 font-semibold text-[11px] bg-emerald-100 text-emerald-800 border-emerald-300 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-700/50"
                                  >
                                    <LogIn className="h-3 w-3" /> {row.check_in_count} In
                                  </Badge>
                                )}
                                {row.check_out_count > 0 && (
                                  <Badge
                                    variant="outline"
                                    className="gap-1 font-semibold text-[11px] bg-rose-100 text-rose-800 border-rose-300 hover:bg-rose-100 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-700/50"
                                  >
                                    <LogOut className="h-3 w-3" /> {row.check_out_count} Out
                                  </Badge>
                                )}
                                <button
                                  type="button"
                                  onClick={() => toggleRowExpand(row.id)}
                                  className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:text-primary/80 bg-primary/10 hover:bg-primary/15 px-2 py-0.5 rounded-md border border-primary/20 transition-all cursor-pointer shadow-2xs"
                                  title={isExpanded ? "Collapse details" : "Click to view all individual punches"}
                                >
                                  <span>{isExpanded ? "Collapse" : `${row.total_punches} ${row.total_punches === 1 ? "Punch" : "Punches"}`}</span>
                                  {isExpanded ? (
                                    <ChevronUp className="h-3 w-3" />
                                  ) : (
                                    <ChevronDown className="h-3 w-3" />
                                  )}
                                </button>
                              </div>

                              {/* Elaborated punches list when expanded */}
                              {isExpanded && (
                                <div className="mt-2 space-y-1.5 bg-muted/40 p-2.5 rounded-lg border border-border/70 max-w-lg animate-in fade-in-50 duration-200">
                                  {row.punches.map((p: any, pIdx: number) => (
                                    <div
                                      key={p.id || pIdx}
                                      className="flex items-center justify-between gap-2 text-xs py-1 px-1.5 rounded hover:bg-muted/60 transition-colors"
                                    >
                                      <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                                        <Badge
                                          variant="outline"
                                          className={`gap-1 font-semibold text-[10px] ${
                                            p.punch_type === "CHECK_IN"
                                              ? "bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-700/50"
                                              : "bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-700/50"
                                          }`}
                                        >
                                          {p.punch_type === "CHECK_IN" ? (
                                            <>
                                              <LogIn className="h-2.5 w-2.5" /> Check In
                                            </>
                                          ) : (
                                            <>
                                              <LogOut className="h-2.5 w-2.5" /> Check Out
                                            </>
                                          )}
                                        </Badge>
                                        <span className="font-mono text-xs font-semibold text-foreground">
                                          - {p.time_display}
                                        </span>
                                        {p.captured_location && p.captured_location !== "—" && (
                                          <span className="text-[10px] text-muted-foreground">
                                            ({p.captured_location})
                                          </span>
                                        )}
                                        {p.punch_by && p.punch_by !== "—" && (
                                          <span className="text-[10px] text-muted-foreground">
                                            • Punch by: <strong className="text-foreground font-semibold">{p.punch_by}</strong>
                                          </span>
                                        )}
                                      </div>
                                      {p.raw && (
                                        <Button
                                          variant="ghost"
                                          size="icon"
                                          onClick={() => setViewingRecord(p.raw)}
                                          className="h-6 w-6 text-muted-foreground hover:text-primary cursor-pointer shrink-0"
                                          title="View audit record"
                                        >
                                          <Eye className="h-3.5 w-3.5" />
                                        </Button>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-center align-middle">
                            <div className="flex items-center justify-center">
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => setViewingRecord(row.punches[0]?.raw || null)}
                                className="h-7 w-7 text-muted-foreground hover:text-primary cursor-pointer"
                                title="View Latest Biometric Audit Record"
                              >
                                <Eye className="h-4 w-4" />
                              </Button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            )}
          </div>

          {/* Table Footer with Pagination */}
          <div className="py-2.5 px-3 sm:px-4 bg-muted/20 border-t border-border flex flex-col sm:flex-row items-center justify-between gap-2.5 text-xs text-muted-foreground">
            <div>
              Showing <span className="font-semibold text-foreground">{currentActiveData.length > 0 ? startIndex + 1 : 0}</span> to{" "}
              <span className="font-semibold text-foreground">{Math.min(startIndex + pageSize, currentActiveData.length)}</span> of{" "}
              <span className="font-semibold text-foreground">{currentActiveData.length}</span> entries
            </div>

            {totalPages > 1 && (
              <div className="flex items-center gap-1">
                <Button
                  variant="outline"
                  size="icon"
                  className="h-7 w-7"
                  onClick={() => setCurrentPage(1)}
                  disabled={currentPage === 1}
                  title="First Page"
                >
                  <ChevronsLeft className="h-3.5 w-3.5" />
                </Button>
                <Button
                  variant="outline"
                  size="icon"
                  className="h-7 w-7"
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  disabled={currentPage === 1}
                  title="Previous Page"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </Button>
                <div className="px-2.5 py-1 font-semibold text-xs rounded border border-border bg-background">
                  Page {currentPage} of {totalPages}
                </div>
                <Button
                  variant="outline"
                  size="icon"
                  className="h-7 w-7"
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  disabled={currentPage === totalPages}
                  title="Next Page"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </Button>
                <Button
                  variant="outline"
                  size="icon"
                  className="h-7 w-7"
                  onClick={() => setCurrentPage(totalPages)}
                  disabled={currentPage === totalPages}
                  title="Last Page"
                >
                  <ChevronsRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* View Punch Details Modal */}
      {viewingRecord && (
        <Dialog open={!!viewingRecord} onOpenChange={(open) => !open && setViewingRecord(null)}>
          <DialogContent className="w-[95vw] sm:max-w-md max-h-[90vh] overflow-y-auto p-4 sm:p-6">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-base">
                <Clock className="h-4 w-4 text-primary" />
                Attendance Punch Details
              </DialogTitle>
              <DialogDescription className="text-xs">
                Verified biometric face scan audit record
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 pt-2">
              <div className="flex items-center gap-3.5 p-3 bg-muted/40 rounded-lg border border-border">
                {viewingRecord.snapshot_url ? (
                  <img
                    src={viewingRecord.snapshot_url}
                    alt={viewingRecord.employee_name}
                    className="w-16 h-16 rounded-lg object-cover border border-border shadow-sm shrink-0"
                  />
                ) : (
                  <div className="w-16 h-16 rounded-lg bg-primary/10 text-primary flex items-center justify-center font-bold text-lg shrink-0">
                    {viewingRecord.employee_name.slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div className="space-y-1">
                  <div className="font-bold text-base text-foreground">{viewingRecord.employee_name}</div>
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-mono font-bold text-primary">{viewingRecord.employee_code}</span>
                    <span>•</span>
                    <Badge
                      className={`text-[10px] px-2 py-0.5 ${
                        viewingRecord.punch_type === "CHECK_IN"
                          ? "bg-emerald-100 text-emerald-800 border-emerald-300"
                          : "bg-blue-100 text-blue-800 border-blue-300"
                      }`}
                      variant="outline"
                    >
                      {viewingRecord.punch_type === "CHECK_IN" ? "Check In" : "Check Out"}
                    </Badge>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <div className="p-2.5 bg-muted/30 rounded border border-border/60">
                  <div className="text-muted-foreground text-[11px] mb-0.5">Punch Timestamp (IST)</div>
                  <div className="font-mono font-semibold text-foreground">
                    {viewingRecord.punch_time ? format(new Date(viewingRecord.punch_time), "dd MMM yyyy, hh:mm:ss a") : "—"}
                  </div>
                </div>

                <div className="p-2.5 bg-muted/30 rounded border border-border/60">
                  <div className="text-muted-foreground text-[11px] mb-0.5">Confidence Match</div>
                  <div className="font-semibold text-emerald-700 flex items-center gap-1">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    {viewingRecord.match_score !== undefined ? `${Math.round(viewingRecord.match_score * 100)}% Verified` : "Verified"}
                  </div>
                </div>

                <div className="p-2.5 bg-muted/30 rounded border border-border/60">
                  <div className="text-muted-foreground text-[11px] mb-0.5">Location (Base)</div>
                  <div className="font-semibold text-foreground">
                    {viewingRecord.assigned_location || viewingRecord.location_name || "Factory"}
                  </div>
                </div>

                <div className="p-2.5 bg-muted/30 rounded border border-border/60">
                  <div className="text-muted-foreground text-[11px] mb-0.5">Location (Captured)</div>
                  <div className="font-semibold text-foreground">
                    {viewingRecord.captured_location || viewingRecord.location_name || "—"}
                  </div>
                </div>

                <div className="p-2.5 bg-muted/30 rounded border border-border/60">
                  <div className="text-muted-foreground text-[11px] mb-0.5">Punch By (Logged User)</div>
                  <div className="font-semibold text-foreground">
                    {viewingRecord.punch_by || "—"}
                  </div>
                </div>

                <div className="p-2.5 bg-muted/30 rounded border border-border/60 sm:col-span-2">
                  <div className="text-muted-foreground text-[11px] mb-0.5 flex items-center gap-1">
                    <Navigation className="h-3 w-3 text-emerald-600" />
                    GPS Coordinates & Accuracy
                  </div>
                  <div className="font-mono text-foreground font-semibold flex items-center justify-between">
                    <span>
                      {viewingRecord.latitude.toFixed(6)}, {viewingRecord.longitude.toFixed(6)}
                    </span>
                    {viewingRecord.gps_accuracy_meters && (
                      <Badge variant="outline" className="text-[10px] text-emerald-700 bg-emerald-50">
                        ±{Math.round(viewingRecord.gps_accuracy_meters)}m accuracy
                      </Badge>
                    )}
                  </div>
                </div>
              </div>
            </div>

            <DialogFooter className="pt-3">
              <Button variant="outline" size="sm" onClick={() => setViewingRecord(null)} className="w-full">
                Close
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* Delete Confirmation Alert */}
      {deletingRecord && (
        <AlertDialog open={!!deletingRecord} onOpenChange={(open) => !open && setDeletingRecord(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete Attendance Punch Record?</AlertDialogTitle>
              <AlertDialogDescription>
                Are you sure you want to delete the attendance punch for{" "}
                <strong>{deletingRecord.employee_name} ({deletingRecord.employee_code})</strong> recorded at{" "}
                {deletingRecord.punch_time ? format(new Date(deletingRecord.punch_time), "dd MMM yyyy hh:mm a") : ""}?
                This action cannot be undone.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={deleteMutation.isPending}>Cancel</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => deletingRecord?.id && deleteMutation.mutate(deletingRecord.id)}
                disabled={deleteMutation.isPending || !deletingRecord?.id}
                className="bg-destructive hover:bg-destructive/90 text-destructive-foreground"
              >
                {deleteMutation.isPending ? "Deleting..." : "Delete Record"}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </div>
  );
}
