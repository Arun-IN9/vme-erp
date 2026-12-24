import React, { useState, useMemo } from "react";
import { format, eachDayOfInterval, isValid } from "date-fns";
import * as XLSX from "xlsx";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Calendar,
  Clock,
  Search,
  User,
  Building2,
  Briefcase,
  MapPin,
  FileSpreadsheet,
  ChevronDown,
  ChevronUp,
  X,
  Layers,
  Sparkles,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { computeEmployeeAttendanceShifts, isCheckInPunch, isCheckOutPunch } from "@/lib/attendance-shift-calc";

export interface AttendanceDetailModalProps {
  employee: Record<string, any> | null;
  isOpen: boolean;
  onClose: () => void;
  dateRange?: { from?: Date; to?: Date };
}



export function AttendanceDetailModal({
  employee,
  isOpen,
  onClose,
  dateRange,
}: AttendanceDetailModalProps) {
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [searchTerm, setSearchTerm] = useState<string>("");
  const [expandedDates, setExpandedDates] = useState<Set<string>>(new Set());

  const toggleExpand = (dateStr: string) => {
    setExpandedDates((prev) => {
      const next = new Set(prev);
      if (next.has(dateStr)) next.delete(dateStr);
      else next.add(dateStr);
      return next;
    });
  };

  // Extract employee attributes
  const empCode = employee?.employee_id || employee?.emp_code || employee?.id || "—";
  const empName = employee?.employee_name || employee?.name || employee?.first_name || "—";
  const category = employee?.category || employee?._category || "—";
  const department = employee?.department || employee?.dept_name || "—";
  const designation = employee?.designation || employee?.position || "—";
  const areaName = employee?.areaName || employee?._matchedAreaName || employee?.location || "—";
  const contractor = employee?.contractor || employee?._contractor || "—";
  const allPunches: any[] = useMemo(() => employee?._rawPunches || [], [employee]);
  const leaves: any[] = useMemo(() => employee?._leaves || [], [employee]);
  const ods: any[] = useMemo(() => employee?._ods || [], [employee]);

  // Determine date bounds
  const startDate = useMemo(() => {
    if (dateRange?.from && isValid(dateRange.from)) return dateRange.from;
    if (employee?._dates) {
      const p = new Date(employee._dates);
      if (isValid(p)) return p;
    }
    return new Date();
  }, [dateRange, employee]);

  const endDate = useMemo(() => {
    if (dateRange?.to && isValid(dateRange.to)) return dateRange.to;
    return startDate;
  }, [dateRange, startDate]);

  // Build day-by-day records with shift calculation
  const shiftSummary = useMemo(() => {
    if (!employee) return null;
    const startStr = format(startDate, "yyyy-MM-dd");
    const endStr = format(endDate, "yyyy-MM-dd");
    return computeEmployeeAttendanceShifts(allPunches, startStr, endStr);
  }, [employee, startDate, endDate, allPunches]);

  const dailyRecords = useMemo(() => {
    if (!employee) return [];
    try {
      const start = startDate <= endDate ? startDate : endDate;
      const end = startDate <= endDate ? endDate : startDate;
      const days = eachDayOfInterval({ start, end });

      return days.map((dayObj) => {
        const dateStr = format(dayObj, "yyyy-MM-dd");
        const formattedDate = format(dayObj, "dd/MM/yyyy");
        const dayOfWeek = dayObj.getDay();
        const isSunday = dayOfWeek === 0;
        const weekdayStr = format(dayObj, "EEE");

        // Filter punches for this specific calendar date
        const dayPunches = allPunches
          .filter((p) => String(p.punch_time).split(" ")[0] === dateStr)
          .sort((a, b) => new Date(a.punch_time).getTime() - new Date(b.punch_time).getTime());

        const dayShift = shiftSummary?.dailyMap.get(dateStr);
        const hasPunches = dayPunches.length > 0;

        let status = "Absent";
        let statusBadgeClass = "bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20";
        let firstInTime = "—";
        let firstInTerminal = "—";
        let lastOutTime = "—";
        let lastOutTerminal = "—";
        let workMinutes = 0;
        let grossMinutes = 0;
        let workHoursStr = "—";
        let totalHoursStr = "—";
        let remark = "No punch recorded";

        if (hasPunches) {
          if (dayShift?.firstCheckIn) {
            firstInTime = format(new Date(dayShift.firstCheckIn), "hh:mm a");
            firstInTerminal = dayShift.firstCheckInTerminal || "Terminal";
          }
          if (dayShift?.lastCheckOut) {
            lastOutTime = format(new Date(dayShift.lastCheckOut), "hh:mm a");
            lastOutTerminal = dayShift.lastCheckOutTerminal || "Terminal";
          }

          workMinutes = dayShift?.workMinutes || 0;
          grossMinutes = dayShift?.grossMinutes || 0;
          workHoursStr = dayShift?.workHoursStr || "—";
          totalHoursStr = dayShift?.totalHoursStr || "—";

          if (dayShift?.lastCheckOut || dayPunches.length >= 2) {
            status = "Checked Out";
            statusBadgeClass = "bg-sky-500/10 text-sky-600 dark:text-sky-400 border-sky-500/20";
            remark = `${dayPunches.length} punches logged`;
          } else {
            status = "Present";
            statusBadgeClass = "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20";
            remark = "Checked in (In Premise)";
          }
        } else {
          // Check for approved Leave on this date
          const matchingLeave = leaves.find((l: any) => l.start_date <= dateStr && l.end_date >= dateStr);
          // Check for approved OD on this date
          const matchingOD = ods.find((o: any) => o.od_date === dateStr);

          if (matchingLeave) {
            status = "On Leave";
            statusBadgeClass = "bg-purple-500/10 text-purple-600 dark:text-purple-400 border-purple-500/20";
            remark = matchingLeave.reason ? `Leave: ${matchingLeave.reason}` : "Approved Leave";
          } else if (matchingOD) {
            status = "On OD";
            statusBadgeClass = "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20";
            remark = `Official Duty${matchingOD.purpose ? `: ${matchingOD.purpose}` : ""}${matchingOD.location ? ` (${matchingOD.location})` : ""}`;
          } else if (isSunday) {
            status = "Sunday";
            statusBadgeClass = "bg-slate-500/10 text-slate-600 dark:text-slate-400 border-slate-500/20";
            remark = "Weekly Off";
          } else if (employee.status === "Inactive" || employee._isInactive) {
            status = "Inactive";
            statusBadgeClass = "bg-zinc-500/10 text-zinc-600 dark:text-zinc-400 border-zinc-500/20";
            remark = "Employee Relieved / Inactive";
          } else {
            status = "Absent";
            statusBadgeClass = "bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20";
            remark = "No punch recorded";
          }
        }

        return {
          dateStr,
          formattedDate,
          weekdayStr,
          isSunday,
          status,
          statusBadgeClass,
          firstInTime,
          firstInTerminal,
          lastOutTime,
          lastOutTerminal,
          punchesCount: dayPunches.length,
          allPunches: dayPunches,
          workMinutes,
          grossMinutes,
          workHoursStr,
          totalHoursStr,
          remark,
        };
      });
    } catch (err) {
      console.error("Error computing daily records:", err);
      return [];
    }
  }, [employee, startDate, endDate, allPunches, leaves, ods, shiftSummary]);

  // Overall metrics calculation
  const summaryMetrics = useMemo(() => {
    const totalDays = dailyRecords.length;
    let presentDays = 0;
    let leaveDays = 0;
    let odDays = 0;
    let absentDays = 0;
    let sundayDays = 0;
    let inactiveDays = 0;
    let totalWorkMinutes = 0;
    let totalGrossMinutes = 0;

    dailyRecords.forEach((r) => {
      if (r.status === "Present" || r.status === "Checked Out") {
        presentDays++;
        totalWorkMinutes += r.workMinutes;
        totalGrossMinutes += r.grossMinutes;
      } else if (r.status === "On Leave") {
        leaveDays++;
      } else if (r.status === "On OD") {
        odDays++;
      } else if (r.status === "Sunday") {
        sundayDays++;
      } else if (r.status === "Inactive") {
        inactiveDays++;
      } else {
        absentDays++;
      }
    });

    const wHrs = Math.floor(totalWorkMinutes / 60);
    const wMins = totalWorkMinutes % 60;
    const formattedWorkHours = `${wHrs.toString().padStart(2, "0")}:${wMins.toString().padStart(2, "0")}`;

    const gHrs = Math.floor(totalGrossMinutes / 60);
    const gMins = totalGrossMinutes % 60;
    const formattedTotalHours = `${gHrs.toString().padStart(2, "0")}:${gMins.toString().padStart(2, "0")}`;
    const avgDailyWork = presentDays > 0 ? (totalWorkMinutes / presentDays / 60).toFixed(1) : "0.0";

    return {
      totalDays,
      presentDays,
      leaveDays,
      odDays,
      absentDays,
      sundayDays,
      inactiveDays,
      totalWorkMinutes,
      totalGrossMinutes,
      formattedWorkHours,
      formattedTotalHours,
      avgDailyWork,
    };
  }, [dailyRecords]);

  // Filter and search
  const filteredRecords = useMemo(() => {
    return dailyRecords.filter((r) => {
      if (statusFilter === "present") {
        if (r.status !== "Present" && r.status !== "Checked Out") return false;
      } else if (statusFilter === "leave") {
        if (r.status !== "On Leave") return false;
      } else if (statusFilter === "od") {
        if (r.status !== "On OD") return false;
      } else if (statusFilter === "absent") {
        if (r.status !== "Absent") return false;
      } else if (statusFilter === "sunday") {
        if (r.status !== "Sunday") return false;
      }

      if (searchTerm.trim()) {
        const query = searchTerm.toLowerCase();
        const matchesDate = r.formattedDate.toLowerCase().includes(query) || r.weekdayStr.toLowerCase().includes(query);
        const matchesStatus = r.status.toLowerCase().includes(query);
        const matchesRemark = r.remark.toLowerCase().includes(query);
        const matchesTerminal =
          r.firstInTerminal.toLowerCase().includes(query) || r.lastOutTerminal.toLowerCase().includes(query);
        if (!matchesDate && !matchesStatus && !matchesRemark && !matchesTerminal) return false;
      }

      return true;
    });
  }, [dailyRecords, statusFilter, searchTerm]);

  // Export day-by-day table to Excel
  const handleExportExcel = () => {
    if (!dailyRecords.length) return;
    const exportData = dailyRecords.map((r, i) => ({
      "S.No": i + 1,
      "Employee ID": empCode,
      "Employee Name": empName,
      Department: department,
      Designation: designation,
      Area: areaName,
      Date: r.formattedDate,
      Day: r.weekdayStr,
      Status: r.status,
      "Check In Time": r.firstInTime,
      "Check In Terminal": r.firstInTerminal,
      "Check Out Time": r.lastOutTime,
      "Check Out Terminal": r.lastOutTerminal,
      "Total Punches": r.punchesCount,
      "Work Hours (HH:MM)": r.workHoursStr,
      "Total Hours (HH:MM)": r.totalHoursStr,
      Remarks: r.remark,
    }));

    const ws = XLSX.utils.json_to_sheet(exportData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Attendance Logs");
    XLSX.writeFile(wb, `${empCode}_attendance_${format(startDate, "yyyyMMdd")}_${format(endDate, "yyyyMMdd")}.xlsx`);
  };

  if (!employee) return null;

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-4xl sm:max-w-5xl max-h-[92vh] flex flex-col p-0 overflow-hidden bg-background border border-border shadow-2xl rounded-2xl">
        {/* Header */}
        <div className="p-4 sm:p-5 bg-gradient-to-r from-muted/60 via-card to-muted/40 border-b border-border/80">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="w-11 h-11 rounded-xl bg-primary/10 border border-primary/20 text-primary flex items-center justify-center font-bold text-base shadow-xs shrink-0 mt-0.5">
                <User className="w-6 h-6" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-lg sm:text-xl font-extrabold text-foreground tracking-tight">
                    {empName}
                  </h3>
                  <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-primary/10 text-primary border border-primary/25 shadow-2xs">
                    {empCode}
                  </span>
                  <Badge variant="outline" className="text-[11px] font-semibold">
                    {category}
                  </Badge>
                  {contractor && contractor !== "—" && contractor !== "Staff" && (
                    <Badge variant="secondary" className="text-[11px]">
                      {contractor}
                    </Badge>
                  )}
                </div>

                {/* Subtitle Chips */}
                <div className="flex items-center gap-x-4 gap-y-1.5 flex-wrap text-xs text-muted-foreground mt-1.5">
                  <div className="flex items-center gap-1.5">
                    <Building2 className="w-3.5 h-3.5 text-muted-foreground/80" />
                    <span>Dept:</span>
                    <span className="font-semibold text-foreground">{department}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Briefcase className="w-3.5 h-3.5 text-muted-foreground/80" />
                    <span>Role:</span>
                    <span className="font-semibold text-foreground">{designation}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-muted-foreground/80" />
                    <span>Location:</span>
                    <span className="font-semibold text-foreground">{areaName}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-muted-foreground/80" />
                    <span>Period:</span>
                    <span className="font-semibold text-foreground">
                      {format(startDate, "dd/MM/yyyy")} — {format(endDate, "dd/MM/yyyy")}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 mr-8 mt-0.5">
              <Button
                variant="outline"
                size="sm"
                onClick={handleExportExcel}
                className="gap-1.5 h-8 text-xs font-semibold shrink-0 hidden sm:flex bg-background hover:bg-muted shadow-2xs border-border"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                Export Logs
              </Button>
            </div>
          </div>
        </div>

        {/* Summary Metrics Bar */}
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2 sm:gap-2.5 p-3.5 sm:p-4 bg-muted/20 border-b border-border/60">
          <div className="bg-card p-2.5 rounded-lg border border-border shadow-2xs">
            <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Total Days</span>
            <p className="text-xl font-extrabold font-mono text-foreground mt-0.5">{summaryMetrics.totalDays}</p>
          </div>

          <div className="bg-card p-2.5 rounded-lg border border-border border-l-3 border-l-emerald-500 shadow-2xs">
            <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 uppercase tracking-wider">Present</span>
            <p className="text-xl font-extrabold font-mono text-emerald-600 dark:text-emerald-400 mt-0.5">
              {summaryMetrics.presentDays}
            </p>
          </div>

          <div className="bg-card p-2.5 rounded-lg border border-border border-l-3 border-l-purple-500 shadow-2xs">
            <span className="text-[10px] font-bold text-purple-600 dark:text-purple-400 uppercase tracking-wider">On Leave</span>
            <p className="text-xl font-extrabold font-mono text-purple-600 dark:text-purple-400 mt-0.5">
              {summaryMetrics.leaveDays}
            </p>
          </div>

          <div className="bg-card p-2.5 rounded-lg border border-border border-l-3 border-l-amber-500 shadow-2xs">
            <span className="text-[10px] font-bold text-amber-600 dark:text-amber-400 uppercase tracking-wider">On OD</span>
            <p className="text-xl font-extrabold font-mono text-amber-600 dark:text-amber-400 mt-0.5">
              {summaryMetrics.odDays}
            </p>
          </div>

          <div className="bg-card p-2.5 rounded-lg border border-border border-l-3 border-l-rose-500 shadow-2xs">
            <span className="text-[10px] font-bold text-rose-600 dark:text-rose-400 uppercase tracking-wider">Absent</span>
            <p className="text-xl font-extrabold font-mono text-rose-600 dark:text-rose-400 mt-0.5">
              {summaryMetrics.absentDays}
            </p>
          </div>

          <div className="bg-card p-2.5 rounded-lg border border-border border-l-3 border-l-blue-500 shadow-2xs">
            <span className="text-[10px] font-bold text-blue-600 dark:text-blue-400 uppercase tracking-wider">Work Hrs</span>
            <p className="text-xl font-extrabold font-mono text-blue-600 dark:text-blue-400 mt-0.5">
              {summaryMetrics.formattedWorkHours}
            </p>
          </div>

          <div className="bg-card p-2.5 rounded-lg border border-border border-l-3 border-l-primary shadow-2xs">
            <span className="text-[10px] font-bold text-primary uppercase tracking-wider">Total Hrs</span>
            <p className="text-xl font-extrabold font-mono text-primary mt-0.5">
              {summaryMetrics.formattedTotalHours}
            </p>
          </div>
        </div>

        {/* Filter bar inside modal */}
        <div className="p-3 sm:p-4 border-b border-border flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-1.5 flex-wrap">
            <Button
              variant={statusFilter === "all" ? "default" : "outline"}
              size="sm"
              onClick={() => setStatusFilter("all")}
              className="h-7 text-xs px-2.5"
            >
              All Days ({dailyRecords.length})
            </Button>
            <Button
              variant={statusFilter === "present" ? "default" : "outline"}
              size="sm"
              onClick={() => setStatusFilter("present")}
              className="h-7 text-xs px-2.5"
            >
              Present ({summaryMetrics.presentDays})
            </Button>
            <Button
              variant={statusFilter === "leave" ? "default" : "outline"}
              size="sm"
              onClick={() => setStatusFilter("leave")}
              className="h-7 text-xs px-2.5"
            >
              Leave ({summaryMetrics.leaveDays})
            </Button>
            <Button
              variant={statusFilter === "od" ? "default" : "outline"}
              size="sm"
              onClick={() => setStatusFilter("od")}
              className="h-7 text-xs px-2.5"
            >
              OD ({summaryMetrics.odDays})
            </Button>
            <Button
              variant={statusFilter === "absent" ? "default" : "outline"}
              size="sm"
              onClick={() => setStatusFilter("absent")}
              className="h-7 text-xs px-2.5"
            >
              Absent ({summaryMetrics.absentDays})
            </Button>
          </div>

          <div className="relative w-full sm:w-56">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Filter date or remark..."
              className="h-7 pl-8 text-xs bg-muted/40"
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>

        {/* Day-by-Day Table */}
        <div className="flex-1 overflow-auto p-0 min-h-[300px]">
          <table className="w-full text-xs border-collapse">
            <thead className="bg-muted border-b border-border sticky top-0 z-20">
              <tr className="text-left font-bold text-muted-foreground">
                <th className="px-3 py-2.5 w-10 text-center border-r border-border/40">#</th>
                <th className="px-3.5 py-2.5 border-r border-border/40 whitespace-nowrap">DATE &amp; DAY</th>
                <th className="px-3.5 py-2.5 border-r border-border/40 whitespace-nowrap text-center">STATUS</th>
                <th className="px-3.5 py-2.5 border-r border-border/40 whitespace-nowrap">CHECK IN</th>
                <th className="px-3.5 py-2.5 border-r border-border/40 whitespace-nowrap">CHECK OUT</th>
                <th className="px-3 py-2.5 border-r border-border/40 whitespace-nowrap text-center">PUNCHES</th>
                <th className="px-3.5 py-2.5 border-r border-border/40 whitespace-nowrap text-right">WORK HOURS</th>
                <th className="px-3.5 py-2.5 border-r border-border/40 whitespace-nowrap text-right">TOTAL HOURS</th>
                <th className="px-3.5 py-2.5 whitespace-nowrap">REMARKS</th>
              </tr>
            </thead>
            <tbody>
              {filteredRecords.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-12 text-center text-muted-foreground">
                    No logs found matching your filter.
                  </td>
                </tr>
              ) : (
                filteredRecords.map((r, idx) => {
                  const isExpanded = expandedDates.has(r.dateStr);
                  const isSundayRow = r.isSunday;

                  return (
                    <React.Fragment key={r.dateStr}>
                      <tr
                        className={cn(
                          "border-b border-border/40 hover:bg-accent/15 transition-colors",
                          isSundayRow && "bg-muted/15",
                          isExpanded && "bg-muted/30"
                        )}
                      >
                        <td className="px-3 py-2.5 text-center font-mono text-[11px] text-muted-foreground border-r border-border/30">
                          {idx + 1}
                        </td>

                        <td className="px-3.5 py-2.5 border-r border-border/30 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono font-bold text-foreground">{r.formattedDate}</span>
                            <span
                              className={cn(
                                "text-[10px] font-bold px-1.5 py-0.2 rounded uppercase",
                                isSundayRow
                                  ? "bg-rose-500/10 text-rose-600 dark:text-rose-400 font-extrabold"
                                  : "bg-muted text-muted-foreground"
                              )}
                            >
                              {r.weekdayStr}
                            </span>
                          </div>
                        </td>

                        <td className="px-3.5 py-2.5 border-r border-border/30 text-center whitespace-nowrap">
                          <span
                            className={cn(
                              "inline-flex items-center px-2 py-0.5 rounded text-[11px] font-bold border uppercase",
                              r.statusBadgeClass
                            )}
                          >
                            {r.status}
                          </span>
                        </td>

                        <td className="px-3.5 py-2.5 border-r border-border/30 whitespace-nowrap">
                          {r.firstInTime !== "—" ? (
                            <div>
                              <span className="font-mono font-bold text-foreground">{r.firstInTime}</span>
                              <p className="text-[10px] text-muted-foreground truncate max-w-[140px]">
                                {r.firstInTerminal}
                              </p>
                            </div>
                          ) : (
                            <span className="text-muted-foreground/60 italic">—</span>
                          )}
                        </td>

                        <td className="px-3.5 py-2.5 border-r border-border/30 whitespace-nowrap">
                          {r.lastOutTime !== "—" ? (
                            <div>
                              <span className="font-mono font-bold text-foreground">{r.lastOutTime}</span>
                              <p className="text-[10px] text-muted-foreground truncate max-w-[140px]">
                                {r.lastOutTerminal}
                              </p>
                            </div>
                          ) : (
                            <span className="text-muted-foreground/60 italic">—</span>
                          )}
                        </td>

                        <td className="px-3 py-2.5 border-r border-border/30 text-center whitespace-nowrap">
                          {r.punchesCount > 0 ? (
                            <button
                              type="button"
                              onClick={() => toggleExpand(r.dateStr)}
                              className="inline-flex items-center gap-1 text-[11px] font-mono font-semibold px-2 py-0.5 rounded bg-muted hover:bg-primary/10 hover:text-primary transition-colors cursor-pointer border border-border/60"
                              title="Click to view all punch timestamps"
                            >
                              <span>{r.punchesCount}</span>
                              {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                            </button>
                          ) : (
                            <span className="text-muted-foreground/60 italic">0</span>
                          )}
                        </td>

                        <td className="px-3.5 py-2.5 border-r border-border/30 text-right whitespace-nowrap">
                          {r.workHoursStr !== "—" ? (
                            <span className="font-mono font-bold text-blue-600 dark:text-blue-400">{r.workHoursStr} hrs</span>
                          ) : (
                            <span className="text-muted-foreground/60 italic">—</span>
                          )}
                        </td>

                        <td className="px-3.5 py-2.5 border-r border-border/30 text-right whitespace-nowrap">
                          {r.totalHoursStr !== "—" ? (
                            <span className="font-mono font-bold text-purple-600 dark:text-purple-400">{r.totalHoursStr} hrs</span>
                          ) : (
                            <span className="text-muted-foreground/60 italic">—</span>
                          )}
                        </td>

                        <td className="px-3.5 py-2.5 text-muted-foreground whitespace-nowrap">
                          <span className="text-[11px]">{r.remark}</span>
                        </td>
                      </tr>

                      {/* Expanded Raw Punches Timeline for this day */}
                      {isExpanded && r.allPunches.length > 0 && (
                        <tr className="bg-muted/40 border-b border-border/60">
                          <td colSpan={9} className="px-6 py-3">
                            <div className="space-y-1.5">
                              <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                                <Clock className="w-3 h-3 text-primary" />
                                All Recorded Punches on {r.formattedDate} ({r.allPunches.length} punches)
                              </p>
                              <div className="flex items-center gap-2 flex-wrap pt-1">
                                {r.allPunches.map((punch: any, pIdx: number) => {
                                  const isIn = isCheckInPunch(punch);
                                  const isOut = isCheckOutPunch(punch);
                                  const timeStr = format(new Date(punch.punch_time), "hh:mm:ss a");
                                  const termStr = punch.terminal_alias || punch.area_alias || "Terminal";

                                  return (
                                    <div
                                      key={pIdx}
                                      className={cn(
                                        "flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-mono border shadow-2xs",
                                        isIn
                                          ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
                                          : isOut
                                          ? "bg-sky-500/10 text-sky-700 dark:text-sky-300 border-sky-500/30"
                                          : "bg-card text-foreground border-border"
                                      )}
                                    >
                                      <span className="font-bold">#{pIdx + 1}</span>
                                      <span className="font-semibold">{timeStr}</span>
                                      <span className="text-[10px] uppercase font-bold px-1 rounded bg-black/10 dark:bg-white/10">
                                        {isIn ? "IN" : isOut ? "OUT" : "PUNCH"}
                                      </span>
                                      <span className="text-[10px] opacity-75 max-w-[120px] truncate">({termStr})</span>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Footer */}
        <div className="p-3 sm:p-4 bg-muted/40 border-t border-border flex items-center justify-between gap-3 text-xs text-muted-foreground">
          <div className="flex items-center gap-2">
            <span className="font-medium">
              Showing {filteredRecords.length} days of attendance logs
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={handleExportExcel}
              className="gap-1.5 h-8 text-xs font-semibold sm:hidden"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              Export
            </Button>
            <Button variant="default" size="sm" onClick={onClose} className="h-8 text-xs px-4">
              Close
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
