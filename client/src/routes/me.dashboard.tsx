import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { employeeCodeFromLogin } from "@/lib/login-employee";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { CalendarCheck, Inbox, Clock, CalendarIcon, Briefcase, FileText, Megaphone, Cake, ChevronRight, FileDown } from "lucide-react";
import { StatusBadge } from "@/components/StatusBadge";
import { format, startOfWeek, endOfWeek } from "date-fns";
import { getEmployeeEffectiveStatus } from "@/lib/hr-status";

export const Route = createFileRoute("/me/dashboard")({
  component: DashboardPage,
});

import { fetchVendorTransactions, fetchVendorEmployeeByCode } from "@/lib/attendance-api";

const isUuid = (str: string | undefined): boolean => {
  if (!str) return false;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str);
};

function useMyEmployee() {
  return useQuery({
    queryKey: ["me-employee-dash"],
    queryFn: async () => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) return null;

      const empCode = employeeCodeFromLogin(u.user);
      if (!empCode) return null;

      let dbEmp: any = null;

      const cleanCode = empCode.trim();
      const unpadded = !isNaN(Number(cleanCode)) ? String(parseInt(cleanCode, 10)) : cleanCode;
      const padded = !isNaN(Number(cleanCode)) ? String(parseInt(cleanCode, 10)).padStart(5, "0") : cleanCode;

      if (!dbEmp && cleanCode) {
        const { data: byStaff } = await (supabase as any)
          .from("vme_staff")
          .select("*")
          .or(`emp_id.ilike.${cleanCode},emp_id.ilike.${unpadded},emp_id.ilike.${padded}`)
          .maybeSingle();
        if (byStaff) dbEmp = byStaff;
      }

      if (!dbEmp && cleanCode) {
        const { data: byBC } = await (supabase as any)
          .from("blue_collar_employees")
          .select("*")
          .or(`emp_id.ilike.${cleanCode},emp_id.ilike.${unpadded},emp_id.ilike.${padded}`)
          .maybeSingle();
        if (byBC) dbEmp = byBC;
      }

      const targetEmpCode = cleanCode || dbEmp?.employee_id || dbEmp?.emp_id || "";

      const vendorEmp = await fetchVendorEmployeeByCode(targetEmpCode);

      const firstName = vendorEmp?.first_name || dbEmp?.first_name || (dbEmp?.full_name ? dbEmp.full_name.split(" ")[0] : targetEmpCode);
      const lastName = vendorEmp?.last_name || dbEmp?.last_name || "";
      const deptName = vendorEmp?.department?.dept_name || dbEmp?.department?.name || "Precast Department";
      const designation = vendorEmp?.position?.position_name || dbEmp?.designation || "Employee";

      return {
        ...dbEmp,
        id: isUuid(dbEmp?.id) ? dbEmp.id : null,
        emp_code: targetEmpCode,
        employee_id: targetEmpCode,
        first_name: firstName,
        last_name: lastName,
        full_name: `${firstName} ${lastName}`.trim(),
        department_name: deptName,
        designation: designation,
        vendor_data: vendorEmp,
      };
    },
  });
}

function useTodayAttendance(empCode: string | undefined) {
  return useQuery({
    queryKey: ["me-attendance-today-iclock", empCode],
    enabled: !!empCode,
    queryFn: async () => {
      if (!empCode) return null;
      const todayStr = format(new Date(), "yyyy-MM-dd");
      const startTime = `${todayStr} 00:00:00`;
      const endTime = `${todayStr} 23:59:59`;

      try {
        const res = await fetchVendorTransactions({ startTime, endTime, pageSize: 1000 });
        const allTx = res.data || [];
        const empTx = allTx.filter((t: any) => String(t.emp_code || "").toUpperCase() === empCode.toUpperCase());

        if (empTx.length === 0) return null;

        empTx.sort((a: any, b: any) => new Date(a.punch_time).getTime() - new Date(b.punch_time).getTime());

        const checkInTx = empTx[0];
        const checkOutTx = empTx.length > 1 ? empTx[empTx.length - 1] : null;

        const checkInDate = new Date(checkInTx.punch_time);
        const checkOutDate = checkOutTx ? new Date(checkOutTx.punch_time) : null;

        let totalWorkingHours = 0;
        if (checkInDate && checkOutDate && checkOutDate > checkInDate) {
          totalWorkingHours = (checkOutDate.getTime() - checkInDate.getTime()) / (1000 * 60 * 60);
        }

        return {
          checkIn: checkInDate.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
          checkOut: checkOutDate ? checkOutDate.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "--:--",
          totalWorkingHours: totalWorkingHours > 0 ? totalWorkingHours.toFixed(2) : "0.00",
          status: "Present",
          count: empTx.length,
        };
      } catch (e) {
        console.error("Error fetching today's transactions:", e);
        return null;
      }
    },
  });
}

function usePendingRequests(employeeId: string | undefined) {
  return useQuery({
    queryKey: ["me-pending-requests", employeeId],
    enabled: !!employeeId && isUuid(employeeId),
    queryFn: async () => {
      if (!employeeId || !isUuid(employeeId)) return { leaves: [], ods: [], perms: [], total: 0 };
      const { data: leaves } = await (supabase as any).from("hr_leave_requests").select("*").eq("employee_id", employeeId).eq("status", "pending");
      const { data: ods } = await (supabase as any).from("hr_od_requests").select("*").eq("employee_id", employeeId).eq("status", "pending");
      const { data: perms } = await (supabase as any).from("hr_permission_requests").select("*").eq("employee_id", employeeId).eq("status", "pending");
      return {
        leaves: leaves || [],
        ods: ods || [],
        perms: perms || [],
        total: (leaves?.length || 0) + (ods?.length || 0) + (perms?.length || 0)
      };
    },
  });
}

function useCurrentWeekAttendance(empCode: string | undefined) {
  return useQuery({
    queryKey: ["me-attendance-current-week", empCode],
    enabled: !!empCode,
    queryFn: async () => {
      if (!empCode) return [];
      const now = new Date();
      const weekStart = startOfWeek(now, { weekStartsOn: 1 });
      const weekEnd = endOfWeek(now, { weekStartsOn: 1 });

      const startTime = format(weekStart, "yyyy-MM-dd") + " 00:00:00";
      const endTime = format(weekEnd, "yyyy-MM-dd") + " 23:59:59";

      try {
        const res = await fetchVendorTransactions({ empCode, startTime, endTime, pageSize: 10000 });
        const rawTxList = res.data || [];
        const empTx = rawTxList.filter((tx: any) => String(tx.emp_code || "").toUpperCase() === empCode.toUpperCase());

        const parsePunchDate = (pt: any): Date => {
          if (!pt) return new Date();
          if (pt instanceof Date) return pt;
          const str = String(pt).trim();
          const match = str.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[T\s](\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
          if (match) {
            return new Date(parseInt(match[1], 10), parseInt(match[2], 10) - 1, parseInt(match[3], 10), match[4] ? parseInt(match[4], 10) : 0, match[5] ? parseInt(match[5], 10) : 0, match[6] ? parseInt(match[6], 10) : 0);
          }
          return new Date(str);
        };

        const chronologicalPunches = [...empTx]
          .map((tx: any) => ({
            time: parsePunchDate(tx.punch_time),
            state: String(tx.punch_state ?? ""),
            area: tx.area_alias || tx.area_name || tx.terminal_alias || "Main Office",
          }))
          .filter(p => !isNaN(p.time.getTime()))
          .sort((a, b) => a.time.getTime() - b.time.getTime());

        const SHIFT_GAP_MS = 0;
        const SHIFT_MAX_DURATION_MS = 20 * 60 * 60 * 1000;

        type ShiftType = { checkIns: Date[]; checkOuts: Date[]; area: string };
        let currentShift: ShiftType | null = null;
        const shifts: ShiftType[] = [];

        for (const p of chronologicalPunches) {
          if (!currentShift) {
            currentShift = { checkIns: [], checkOuts: [], area: p.area };
          }

          if (currentShift.checkIns.length > 0) {
            const firstIn = currentShift.checkIns[0];
            if (p.time.getTime() - firstIn.getTime() > SHIFT_MAX_DURATION_MS) {
              shifts.push(currentShift);
              currentShift = { checkIns: [], checkOuts: [], area: p.area };
            }
          }

          if (p.state === "0") {
            if (currentShift.checkOuts.length > 0) {
              const lastOut = currentShift.checkOuts[currentShift.checkOuts.length - 1];
              if (p.time.getTime() - lastOut.getTime() > SHIFT_GAP_MS) {
                shifts.push(currentShift);
                currentShift = { checkIns: [], checkOuts: [], area: p.area };
              }
            }
            currentShift.checkIns.push(p.time);
          } else if (p.state === "1") {
            currentShift.checkOuts.push(p.time);
          } else {
            currentShift.checkIns.push(p.time);
          }
        }
        if (currentShift && (currentShift.checkIns.length > 0 || currentShift.checkOuts.length > 0)) {
          shifts.push(currentShift);
        }

        const dailyShifts = new Map<string, { firstCheckIn: Date | null, lastCheckOut: Date | null, totalMs: number, area: string }>();

        shifts.forEach((shift) => {
          const checkInsByDate = new Map<string, Date[]>();
          shift.checkIns.forEach(ci => {
            const dStr = format(ci, "yyyy-MM-dd");
            if (!checkInsByDate.has(dStr)) checkInsByDate.set(dStr, []);
            checkInsByDate.get(dStr)!.push(ci);
          });

          const checkOutsByDate = new Map<string, Date[]>();
          shift.checkOuts.forEach(co => {
            const dStr = format(co, "yyyy-MM-dd");
            if (!checkOutsByDate.has(dStr)) checkOutsByDate.set(dStr, []);
            checkOutsByDate.get(dStr)!.push(co);
          });

          const inDateKeys = Array.from(checkInsByDate.keys()).sort();
          const outDateKeys = Array.from(checkOutsByDate.keys()).sort();

          const updateDailyShift = (dStr: string, firstCheckIn: Date | null, lastCheckOut: Date | null) => {
            let shiftMs = 0;
            if (firstCheckIn && lastCheckOut && lastCheckOut > firstCheckIn) {
              shiftMs = lastCheckOut.getTime() - firstCheckIn.getTime();
            }

            if (!dailyShifts.has(dStr)) {
              dailyShifts.set(dStr, { firstCheckIn, lastCheckOut, totalMs: shiftMs, area: shift.area });
            } else {
              const existing = dailyShifts.get(dStr)!;
              if (firstCheckIn && (!existing.firstCheckIn || firstCheckIn < existing.firstCheckIn)) {
                existing.firstCheckIn = firstCheckIn;
              }
              if (lastCheckOut && (!existing.lastCheckOut || lastCheckOut > existing.lastCheckOut)) {
                existing.lastCheckOut = lastCheckOut;
              }
              existing.totalMs += shiftMs;
            }
          };

          inDateKeys.forEach((dStr, idx) => {
            const isLastInGroup = idx === inDateKeys.length - 1;
            const checkInsForDate = checkInsByDate.get(dStr)!;
            const firstCheckIn = checkInsForDate[0];

            let lastCheckOut: Date | null = null;
            if (isLastInGroup && outDateKeys.length > 0) {
              const firstOutDateStr = outDateKeys[0];
              const checkOutsForFirstOutDate = checkOutsByDate.get(firstOutDateStr)!;
              const candidateOut = checkOutsForFirstOutDate[checkOutsForFirstOutDate.length - 1];
              if (candidateOut && candidateOut > firstCheckIn && (candidateOut.getTime() - firstCheckIn.getTime() <= SHIFT_MAX_DURATION_MS)) {
                lastCheckOut = candidateOut;
              }
            }
            updateDailyShift(dStr, firstCheckIn, lastCheckOut);
          });

          outDateKeys.forEach((dStr, idx) => {
            const checkOutsForDate = checkOutsByDate.get(dStr)!;
            const lastCheckOut = checkOutsForDate[checkOutsForDate.length - 1];

            let isPairedWithIn = false;
            if (inDateKeys.length > 0) {
              const lastInDateStr = inDateKeys[inDateKeys.length - 1];
              const checkInsForLastInDate = checkInsByDate.get(lastInDateStr)!;
              const firstCheckIn = checkInsForLastInDate[0];
              if (idx === 0 && lastCheckOut && firstCheckIn && lastCheckOut > firstCheckIn && (lastCheckOut.getTime() - firstCheckIn.getTime() <= SHIFT_MAX_DURATION_MS)) {
                isPairedWithIn = true;
              }
            }

            if (!isPairedWithIn) {
              updateDailyShift(dStr, null, lastCheckOut);
            }
          });
        });

        const rows: any[] = [];
        Array.from(dailyShifts.entries()).forEach(([dStr, summary]) => {
          const { firstCheckIn, lastCheckOut, totalMs, area } = summary;

          let workTime = "—";
          if (totalMs > 0 && totalMs <= SHIFT_MAX_DURATION_MS) {
            const hrs = Math.floor(totalMs / (1000 * 60 * 60));
            const mins = Math.floor((totalMs % (1000 * 60 * 60)) / (1000 * 60));
            workTime = `${hrs.toString().padStart(2, "0")}:${mins.toString().padStart(2, "0")}`;
          }

          let totalTime = "—";
          if (firstCheckIn && lastCheckOut && lastCheckOut > firstCheckIn) {
            const grossMs = lastCheckOut.getTime() - firstCheckIn.getTime();
            if (grossMs <= SHIFT_MAX_DURATION_MS) {
              const gHrs = Math.floor(grossMs / (1000 * 60 * 60));
              const gMins = Math.floor((grossMs % (1000 * 60 * 60)) / (1000 * 60));
              totalTime = `${gHrs.toString().padStart(2, "0")}:${gMins.toString().padStart(2, "0")}`;
            }
          }

          rows.push({
            id: `${dStr}-${area}`,
            date: dStr,
            area: area,
            inTime: firstCheckIn ? format(firstCheckIn, "dd/MM/yy hh:mm a") : "--:--",
            outTime: lastCheckOut ? format(lastCheckOut, "dd/MM/yy hh:mm a") : "--:--",
            work_hrs: workTime,
            total_hrs: totalTime,
            rawDate: firstCheckIn || lastCheckOut
          });
        });

        return rows.sort((a, b) => (b.rawDate?.getTime() || 0) - (a.rawDate?.getTime() || 0));
      } catch (e) {
        console.error("Error fetching current week attendance:", e);
        return [];
      }
    },
  });
}

function DashboardPage() {
  const { data: me, isLoading: isLoadingMe } = useMyEmployee();
  const { data: todayAtt } = useTodayAttendance(me?.emp_code);
  const { data: pendingReqs } = usePendingRequests(me?.id);
  const { data: weekAtt = [], isLoading: isLoadingWeekAtt } = useCurrentWeekAttendance(me?.emp_code);

  if (isLoadingMe) return <div className="p-8 text-center text-muted-foreground">Loading employee profile...</div>;
  if (!me) return (
    <div className="p-8 text-center text-destructive flex flex-col items-center justify-center gap-2 h-64">
      <div className="font-bold text-lg">Employee Profile Not Found</div>
      <div className="text-sm opacity-90 max-w-md">
        Your user account is not linked to an employee record in the HR system. Please ask HR or the Administrator to add your employee profile or link it to this account.
      </div>
    </div>
  );

  const weekStartStr = format(startOfWeek(new Date(), { weekStartsOn: 1 }), "dd MMM yyyy");
  const weekEndStr = format(endOfWeek(new Date(), { weekStartsOn: 1 }), "dd MMM yyyy");

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        
        {/* Welcome Profile Card */}
        <Card className="md:col-span-2 overflow-hidden relative">
          <div className="absolute inset-0 bg-gradient-to-br from-primary/10 to-transparent pointer-events-none" />
          <CardContent className="p-6 relative z-10 flex flex-col md:flex-row gap-6 items-center md:items-start">
            <div className="h-24 w-24 rounded-full bg-primary/20 flex items-center justify-center text-3xl font-bold text-primary shrink-0 border-4 border-background shadow-sm">
              {me.first_name?.charAt(0) || me.full_name?.charAt(0) || "U"}
            </div>
            <div className="flex-1 text-center md:text-left space-y-1">
              <h2 className="text-2xl font-bold text-foreground">Welcome back, {me.first_name}</h2>
              <div className="text-sm font-medium text-muted-foreground flex items-center justify-center md:justify-start gap-2">
                <Briefcase className="w-4 h-4" /> {me.designation || "Employee"} • {me.department_name || me.department?.name || "Department"}
              </div>
              <div className="pt-3 flex flex-wrap justify-center md:justify-start gap-3">
                {(() => {
                  const isInactive = me?.emp_code ? getEmployeeEffectiveStatus(me.emp_code) === "inactive" : false;
                  return <StatusBadge status={isInactive ? "Inactive" : "Active"} />;
                })()}
                <span className="text-xs bg-muted text-muted-foreground px-2 py-1 rounded-sm mono border border-border">ID: {me.employee_id}</span>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Today's Attendance */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-muted-foreground flex items-center gap-2">
              <Clock className="w-4 h-4" /> Today's Attendance
            </CardTitle>
          </CardHeader>
          <CardContent>
            {todayAtt ? (
              <div className="space-y-4">
                <div className="flex justify-between items-end">
                  <div className="text-3xl font-bold">{todayAtt.status || "Present"}</div>
                  <StatusBadge status="active" />
                </div>
                <div className="grid grid-cols-2 gap-2 text-sm mt-4">
                  <div className="bg-muted/50 p-2.5 rounded-sm border border-border text-center">
                    <div className="text-[11px] text-muted-foreground mb-1">Check In</div>
                    <div className="font-semibold mono text-xs text-green-600 dark:text-green-400">{todayAtt.checkIn}</div>
                  </div>
                  <div className="bg-muted/50 p-2.5 rounded-sm border border-border text-center">
                    <div className="text-[11px] text-muted-foreground mb-1">Check Out</div>
                    <div className="font-semibold mono text-xs text-red-500 dark:text-red-400">{todayAtt.checkOut}</div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="py-6 text-center text-sm text-muted-foreground bg-muted/30 rounded-sm border border-border/50 border-dashed">
                No attendance record yet today
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Current Week Attendance Table */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between py-4">
          <CardTitle className="text-sm flex items-center gap-2">
            <CalendarCheck className="w-4 h-4 text-primary" /> Current Week Attendance
          </CardTitle>
          <div className="text-xs text-muted-foreground font-medium bg-muted/50 px-2.5 py-1 rounded-sm border border-border">
            {weekStartStr} – {weekEndStr}
          </div>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead className="bg-muted/30 border-y border-border">
                <tr className="text-[10px] uppercase tracking-wider mono text-muted-foreground text-left">
                  <th className="px-4 py-3">Area</th>
                  <th className="px-4 py-3 text-right">Check In</th>
                  <th className="px-4 py-3 text-right">Check Out</th>
                  <th className="px-4 py-3 text-right">Work Hours</th>
                  <th className="px-4 py-3 text-right">Total Hours</th>
                </tr>
              </thead>
              <tbody>
                {isLoadingWeekAtt ? (
                  <tr>
                    <td colSpan={5} className="text-center py-6 text-muted-foreground">
                      Loading current week attendance...
                    </td>
                  </tr>
                ) : weekAtt.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="text-center py-6 text-muted-foreground">
                      No attendance records found for this week ({weekStartStr} - {weekEndStr}).
                    </td>
                  </tr>
                ) : (
                  weekAtt.map((row: any) => (
                    <tr key={row.id} className="border-b border-border/60 hover:bg-accent/5 transition-colors">
                      <td className="px-4 py-2.5 text-muted-foreground max-w-[200px] truncate" title={row.area}>
                        {row.area}
                      </td>
                      <td className="px-4 py-2.5 mono text-right font-medium text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                        {row.inTime}
                      </td>
                      <td className="px-4 py-2.5 mono text-right font-medium text-rose-500 dark:text-rose-400 whitespace-nowrap">
                        {row.outTime}
                      </td>
                      <td className="px-4 py-2.5 mono text-right font-bold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                        {row.work_hrs}
                      </td>
                      <td className="px-4 py-2.5 mono text-right font-bold text-primary whitespace-nowrap">
                        {row.total_hrs}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
        
        {/* Quick Actions */}
        <Card className="md:col-span-1">
          <CardHeader>
            <CardTitle className="text-sm">Quick Actions</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <Button variant="outline" className="w-full justify-start text-left" asChild>
              <Link to="/me/leave"><Inbox className="w-4 h-4 mr-2" /> Apply Leave</Link>
            </Button>
            <Button variant="outline" className="w-full justify-start text-left" asChild>
              <Link to="/me/leave"><Clock className="w-4 h-4 mr-2" /> Apply Permission</Link>
            </Button>
            <Button variant="outline" className="w-full justify-start text-left" asChild>
              <Link to="/me/leave"><Briefcase className="w-4 h-4 mr-2" /> Apply OD</Link>
            </Button>
            <Button variant="outline" className="w-full justify-start text-left" asChild>
              <Link to="/me/attendance"><CalendarCheck className="w-4 h-4 mr-2" /> View Attendance</Link>
            </Button>
            {me.category !== "Sub Contractor" && (
              <Button variant="outline" className="w-full justify-start text-left" asChild>
                <Link to="/me/payroll"><FileDown className="w-4 h-4 mr-2" /> Download Payslip</Link>
              </Button>
            )}
          </CardContent>
        </Card>

        {/* Pending Requests & Leave Balances */}
        <Card className="md:col-span-3">
          <CardHeader>
            <CardTitle className="text-sm">My Requests & Balances</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
              <div className="bg-primary/5 border border-primary/20 rounded-lg p-4 flex items-center justify-between">
                <div>
                  <div className="text-sm text-muted-foreground font-medium mb-1">Leave Balance</div>
                  <div className="text-2xl font-bold">12 <span className="text-xs text-muted-foreground font-normal">days</span></div>
                </div>
                <div className="bg-primary/10 p-2 rounded-full"><CalendarIcon className="w-5 h-5 text-primary" /></div>
              </div>
              <div className="bg-amber-500/5 border border-amber-500/20 rounded-lg p-4 flex items-center justify-between">
                <div>
                  <div className="text-sm text-muted-foreground font-medium mb-1">Pending Leaves</div>
                  <div className="text-2xl font-bold">{pendingReqs?.leaves?.length || 0}</div>
                </div>
                <div className="bg-amber-500/10 p-2 rounded-full"><Inbox className="w-5 h-5 text-amber-600" /></div>
              </div>
              <div className="bg-blue-50 dark:bg-blue-950/300/5 border border-blue-500/20 rounded-lg p-4 flex items-center justify-between">
                <div>
                  <div className="text-sm text-muted-foreground font-medium mb-1">Pending Permissions</div>
                  <div className="text-2xl font-bold">{pendingReqs?.perms?.length || 0}</div>
                </div>
                <div className="bg-blue-50 dark:bg-blue-950/300/10 p-2 rounded-full"><Clock className="w-5 h-5 text-blue-600 dark:text-blue-400" /></div>
              </div>
            </div>

            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-3 border-b border-border pb-2">Recent Pending Approvals</h3>
            {pendingReqs?.total === 0 ? (
              <div className="text-sm text-muted-foreground text-center py-4 bg-muted/20 rounded-sm border border-border/50">You have no pending requests.</div>
            ) : (
              <div className="space-y-2">
                {pendingReqs?.leaves.map((req: any) => (
                  <div key={`l-${req.id}`} className="flex justify-between items-center p-3 text-sm border border-border rounded-sm hover:bg-muted/30 transition-colors">
                    <div className="flex items-center gap-3"><Inbox className="w-4 h-4 text-muted-foreground" /> <span className="font-medium">Leave Request</span> <span className="text-xs text-muted-foreground ml-2">{req.start_date} to {req.end_date} ({req.days} days)</span></div>
                    <StatusBadge status="pending" />
                  </div>
                ))}
                {pendingReqs?.ods.map((req: any) => (
                  <div key={`od-${req.id}`} className="flex justify-between items-center p-3 text-sm border border-border rounded-sm hover:bg-muted/30 transition-colors">
                    <div className="flex items-center gap-3"><Briefcase className="w-4 h-4 text-muted-foreground" /> <span className="font-medium">OD Request</span> <span className="text-xs text-muted-foreground ml-2">{req.od_date} • {req.location}</span></div>
                    <StatusBadge status="pending" />
                  </div>
                ))}
                {pendingReqs?.perms.map((req: any) => (
                  <div key={`p-${req.id}`} className="flex justify-between items-center p-3 text-sm border border-border rounded-sm hover:bg-muted/30 transition-colors">
                    <div className="flex items-center gap-3"><Clock className="w-4 h-4 text-muted-foreground" /> <span className="font-medium">Permission Request</span> <span className="text-xs text-muted-foreground ml-2">{req.perm_date} • {req.from_time} - {req.to_time}</span></div>
                    <StatusBadge status="pending" />
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

    </div>
  );
}
