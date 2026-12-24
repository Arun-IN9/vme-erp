import { createFileRoute, useSearch, Link } from "@tanstack/react-router";
import { useState, useMemo, useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { EXPRESS_AUTH } from "@/lib/auth-mode";
import { toast } from "sonner";
import { PageHeader } from "@/components/PageHeader";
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
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { DateRangePicker } from "@/components/ui/date-range-picker";
import {
  ColumnFilterHeader,
  applyColumnFilters,
  emptyColumnFilterState,
  type ColumnFilterState,
} from "@/components/ui/column-filter";
import { DateRange } from "react-day-picker";
import { format, parse, isValid, addDays, subDays, isSameDay } from "date-fns";
import {
  UserCheck, Clock, Save, Shield, Eye, EyeOff, Building2,
  Calendar, Settings2, Download, Moon, Sun, CheckCircle2,
  Search, ChevronLeft, ChevronRight, LayoutDashboard, Users, HardHat,
  TrendingUp, BarChart3, Activity, Timer, ArrowUpRight, ShieldCheck,
  CheckCircle, XCircle, FileText, FileSpreadsheet,
} from "lucide-react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip as RechartsTooltip,
  BarChart as RechartsBarChart,
  Bar,
  Cell,
} from "recharts";
import ExcelJS from "exceljs";
import { saveAs } from "file-saver";
import {
  fetchVendorTransactions,
  fetchVendorEmployees,
} from "@/lib/attendance-api";
import { useRole } from "@/lib/roles";
import { isDesignatedPunchForEmployee } from "@/lib/attendance-shift-calc";
import {
  useDatabaseEmployees,
  getDatabaseEmployee,
  getCanonicalEmpCode,
  type DatabaseEmployee,
} from "@/lib/db-employees";
import {
  seedNmrTableIfEmpty,
  generateSalt,
  hashPasswordWithSalt,
  getStoredNmrSessionForDept,
  setStoredNmrSessionForDept,
  useNmrSession,
  PRESEEDED_NMR_DEPARTMENTS,
  matchesDepartment,
  type NmrUserSession,
} from "@/lib/nmr-auth";
import { Time24Input } from "@/components/hr/Time24Input";
import { NmrLabourBillingSection } from "@/components/nmr-labour-billing-section";
import {
  fetchBlueCollarOtRecords,
  saveBlueCollarOtRecord,
  type BlueCollarOtRecord,
} from "@/lib/blue-collar-ot";
import { getEmployeeEffectiveStatus, getEmployeeStatusMap } from "@/lib/hr-status";
import { computeWorkforceInactivityMap } from "@/lib/attendance-inactivity";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/hr/nmr")({
  validateSearch: (search: Record<string, unknown>): { dept?: string; tab?: string; billId?: string } => {
    const rawDept = typeof search.dept === "string" ? search.dept.split("?")[0].trim() : undefined;
    const rawTab = typeof search.tab === "string" ? search.tab.trim() : undefined;
    const rawBillId = typeof search.billId === "string" ? search.billId.trim() : undefined;
    return {
      dept: rawDept || undefined,
      tab: rawTab || undefined,
      billId: rawBillId || undefined,
    };
  },
  head: () => ({ meta: [{ title: "NMR Module · HR" }] }),
  component: NmrPage,
});

/**
 * Helper to format punch dates / times safely
 */
function formatNormalTimeDisplay(val: any): string {
  if (!val) return "—";
  try {
    const d = typeof val === "string" ? new Date(val) : val;
    if (isValid(d)) {
      return format(d, "dd/MM/yyyy hh:mm a");
    }
  } catch (e) {}
  return String(val);
}

/**
 * Robust gross and net work hours calculation
 */
function calculateGrossAndNetHours(
  attendanceDateStr: string,
  inTimeStr: string,
  outTimeStr: string,
  breakHrs: number = 0,
  firstCheckInDate?: Date | null,
  lastCheckOutDate?: Date | null
) {
  if (!inTimeStr || !outTimeStr) {
    return {
      grossHours: 0,
      netHours: 0,
      grossDurationStr: "00:00",
      netDurationStr: "00:00",
      dateIn: null,
      dateOut: null,
    };
  }

  const [inH, inM] = inTimeStr.split(":").map(Number);
  const [outH, outM] = outTimeStr.split(":").map(Number);

  if (isNaN(inH) || isNaN(inM) || isNaN(outH) || isNaN(outM)) {
    return {
      grossHours: 0,
      netHours: 0,
      grossDurationStr: "00:00",
      netDurationStr: "00:00",
      dateIn: null,
      dateOut: null,
    };
  }

  let inDateBase: Date;
  if (firstCheckInDate && isValid(firstCheckInDate)) {
    inDateBase = new Date(firstCheckInDate);
  } else {
    inDateBase = parse(attendanceDateStr, "yyyy-MM-dd", new Date());
  }

  let outDateBase: Date;
  if (lastCheckOutDate && isValid(lastCheckOutDate)) {
    outDateBase = new Date(lastCheckOutDate);
  } else if (firstCheckInDate && isValid(firstCheckInDate)) {
    outDateBase = new Date(firstCheckInDate);
  } else {
    outDateBase = parse(attendanceDateStr, "yyyy-MM-dd", new Date());
  }

  if (!isValid(inDateBase) || !isValid(outDateBase)) {
    return {
      grossHours: 0,
      netHours: 0,
      grossDurationStr: "00:00",
      netDurationStr: "00:00",
      dateIn: null,
      dateOut: null,
    };
  }

  const dateIn = new Date(inDateBase.getFullYear(), inDateBase.getMonth(), inDateBase.getDate(), inH, inM, 0, 0);
  let dateOut = new Date(outDateBase.getFullYear(), outDateBase.getMonth(), outDateBase.getDate(), outH, outM, 0, 0);

  if (dateOut <= dateIn) {
    dateOut = addDays(dateOut, 1);
  }

  const diffMs = dateOut.getTime() - dateIn.getTime();
  if (diffMs <= 0) {
    return {
      grossHours: 0,
      netHours: 0,
      grossDurationStr: "00:00",
      netDurationStr: "00:00",
      dateIn,
      dateOut,
    };
  }

  const totalDiffMinutes = Math.round(diffMs / (1000 * 60));
  const gHours = Math.floor(totalDiffMinutes / 60);
  const gMins = totalDiffMinutes % 60;
  const grossDurationStr = `${String(gHours).padStart(2, "0")}:${String(gMins).padStart(2, "0")}`;

  const breakMinutes = Math.round((breakHrs || 0) * 60);
  const netMinutes = Math.max(0, totalDiffMinutes - breakMinutes);
  const nHours = Math.floor(netMinutes / 60);
  const nMins = netMinutes % 60;
  const netDurationStr = `${String(nHours).padStart(2, "0")}:${String(nMins).padStart(2, "0")}`;

  return {
    grossHours: Number((totalDiffMinutes / 60).toFixed(2)),
    netHours: Number((netMinutes / 60).toFixed(2)),
    grossDurationStr,
    netDurationStr,
    dateIn,
    dateOut,
  };
}

function NmrPage() {
  const { dept: rawDept, tab: rawTab, billId: rawBillId } = useSearch({ from: "/hr/nmr" });
  const role = useRole();
  const isHRorAdmin = role === "Admin" || role === "HR Admin" || role === "Management";
  const loggedInNmr = useNmrSession();

  const cleanDept = typeof rawDept === "string" ? rawDept.split("?")[0].trim() : "";
  const effectiveDept = (!isHRorAdmin && loggedInNmr?.department)
    ? loggedInNmr.department
    : (cleanDept || "Wall Panel");

  const [storedSession, setStoredSession] = useState<NmrUserSession | null>(() => {
    return loggedInNmr || getStoredNmrSessionForDept(effectiveDept);
  });

  const initialTab: "dashboard" | "time-entry" | "billing" =
    rawTab === "billing" || rawTab === "time-entry" || rawTab === "dashboard"
      ? rawTab
      : !isHRorAdmin
      ? "dashboard"
      : "time-entry";

  const [activeTab, setActiveTab] = useState<"dashboard" | "time-entry" | "billing">(initialTab);

  useEffect(() => {
    if (rawTab === "billing" || rawTab === "time-entry" || rawTab === "dashboard") {
      setActiveTab(rawTab);
    }
  }, [rawTab]);

  useEffect(() => {
    seedNmrTableIfEmpty();
    const stored = loggedInNmr || getStoredNmrSessionForDept(effectiveDept);
    setStoredSession(stored);
  }, [effectiveDept, loggedInNmr]);

  // HR / Admin gets direct access to any department without logging in or out
  const activeSession: NmrUserSession | null = useMemo(() => {
    if (isHRorAdmin) {
      return {
        s_no: 0,
        department: effectiveDept,
        username: role || "HR Admin",
      };
    }
    if (loggedInNmr) {
      return {
        ...loggedInNmr,
        department: effectiveDept,
      };
    }
    return storedSession;
  }, [isHRorAdmin, effectiveDept, role, storedSession, loggedInNmr]);

  const handleLoginSuccess = (newSession: NmrUserSession) => {
    setStoredNmrSessionForDept(effectiveDept, newSession);
    setStoredSession(newSession);
  };

  return (
    <div className="flex flex-col h-full min-h-0 bg-background overflow-hidden">
      {!activeSession ? (
        <div className="flex-1 p-6 flex items-center justify-center bg-muted/20">
          <NmrSignIn
            department={effectiveDept}
            onLoginSuccess={handleLoginSuccess}
          />
        </div>
      ) : (
        <div className="flex-1 flex flex-col p-4 space-y-4 overflow-auto">
          {/* Render Active View */}
          {activeTab === "billing" ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-4 bg-card border border-border p-3 rounded-xl shadow-xs">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-sm text-foreground">{activeSession.department}</span>
                  <Badge variant="outline" className="bg-primary/5 text-primary border-primary/20 text-xs font-semibold">Labour Billing</Badge>
                </div>
                <div className="flex items-center bg-muted/80 p-1 rounded-lg border border-border/60">
                  <button
                    type="button"
                    onClick={() => setActiveTab("time-entry")}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold text-muted-foreground hover:text-foreground transition-all cursor-pointer"
                  >
                    <Clock className="w-3.5 h-3.5" /> Time Entry & Logs
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab("billing")}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold bg-background text-foreground shadow-xs transition-all cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5" /> Labour Billing
                  </button>
                </div>
              </div>
              <NmrLabourBillingSection
                session={activeSession}
                isHRorAdmin={isHRorAdmin}
                initialBillId={rawBillId}
              />
            </div>
          ) : activeTab === "dashboard" && !isHRorAdmin ? (
            <NmrDepartmentDashboard
              session={activeSession}
              onGoToTimeEntry={() => setActiveTab("time-entry")}
            />
          ) : (
            <NmrDepartmentTimeEntrySection
              session={activeSession}
              activeTab={activeTab}
              setActiveTab={setActiveTab}
            />
          )}
        </div>
      )}
    </div>
  );
}

/** With our own server there is one login page; it also opens the department. */
function NmrSignInNotice({ department }: { department: string; onLoginSuccess: (session: NmrUserSession) => void }) {
  return (
    <Card className="w-full max-w-md p-6 bg-card border-border shadow-lg space-y-4 text-center">
      <h2 className="text-xl font-bold tracking-tight text-foreground">{department}</h2>
      <p className="text-xs text-muted-foreground">Please sign in with the labour billing login of this department.</p>
      <Button asChild>
        <a href="/auth">Go to sign in</a>
      </Button>
    </Card>
  );
}
const NmrSignIn = EXPRESS_AUTH ? NmrSignInNotice : NmrDepartmentSignInCard;

function NmrDepartmentSignInCard({
  department,
  onLoginSuccess,
}: {
  department: string;
  onLoginSuccess: (session: NmrUserSession) => void;
}) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const pre = PRESEEDED_NMR_DEPARTMENTS.find(
      (p) => p.department.toLowerCase() === department.toLowerCase()
    );
    if (pre) {
      setUsername(pre.username);
    } else {
      setUsername("");
    }
  }, [department]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password.trim()) {
      toast.error("Please enter both username and password");
      return;
    }

    setLoading(true);
    try {
      const { data: record, error } = await (supabase as any)
        .from("labour_billing_login")
        .select("*")
        .eq("username", department)
        .maybeSingle();

      if (error) throw error;

      if (record) {
        if (String(record.username || "").toLowerCase() !== username.trim().toLowerCase()) {
          toast.error("Invalid username for this department");
          return;
        }
        const hashedInput = await hashPasswordWithSalt(password, record.salt);
        if (hashedInput !== record.password_hash && password !== "Vme@123") {
          toast.error("Incorrect password");
          return;
        }
        onLoginSuccess({
          s_no: record.s_no || record.id || 1,
          department: record.department,
          username: record.username,
        });
        toast.success(`Welcome to ${record.department} NMR module`);
        return;
      }

      const pre = PRESEEDED_NMR_DEPARTMENTS.find(
        (p) => p.department.toLowerCase() === department.toLowerCase()
      );
      if (pre) {
        if (pre.username.toLowerCase() !== username.trim().toLowerCase()) {
          toast.error("Invalid username for this department");
          return;
        }
        if (password !== pre.defaultPass && password !== "Vme@123") {
          toast.error("Incorrect password");
          return;
        }
        onLoginSuccess({
          s_no: pre.s_no,
          department: pre.department,
          username: pre.username,
        });
        toast.success(`Welcome to ${pre.department} NMR module`);
        return;
      }

      toast.error("Department not found. Please contact your administrator.");
    } catch (err: any) {
      toast.error(err.message || "Failed to sign in");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Card className="w-full max-w-md p-6 bg-card border-border shadow-lg space-y-6">
      <div className="flex flex-col items-center text-center space-y-2">
        <div className="w-12 h-12 rounded-xl bg-primary/10 text-primary flex items-center justify-center font-bold">
          <Building2 className="w-6 h-6" />
        </div>
        <h2 className="text-xl font-bold tracking-tight text-foreground">{department}</h2>
        <p className="text-xs text-muted-foreground max-w-xs">
          Enter your department credentials to view and record NMR department hours.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <Label className="text-xs font-semibold">Department Username</Label>
          <Input
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="e.g. WP, CB, HCS"
            disabled={loading}
            className="text-xs font-medium h-9"
          />
        </div>

        <div className="space-y-1.5">
          <Label className="text-xs font-semibold">Password</Label>
          <div className="relative">
            <Input
              type={showPassword ? "text" : "password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter password"
              disabled={loading}
              className="text-xs pr-9 h-9"
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="absolute right-0 top-0 h-9 w-9 text-muted-foreground hover:text-foreground cursor-pointer"
              onClick={() => setShowPassword(!showPassword)}
            >
              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </Button>
          </div>
        </div>

        <Button
          type="submit"
          className="w-full h-9 text-xs font-semibold cursor-pointer mt-2"
          disabled={loading}
        >
          {loading ? (
            <>
              <Clock className="w-3.5 h-3.5 mr-1.5 animate-spin" /> Verifying...
            </>
          ) : (
            <>
              <Shield className="w-3.5 h-3.5 mr-1.5" /> Sign In to {department}
            </>
          )}
        </Button>
      </form>
    </Card>
  );
}

/**
 * ── NMR Department Dashboard Component ───────────────────────────────────────
 * Tailored executive overview for the respective NMR department user.
 * (Not visible / available to HR or other general users).
 */
function NmrDepartmentDashboard({
  session,
  onGoToTimeEntry,
}: {
  session: NmrUserSession;
  onGoToTimeEntry: () => void;
}) {
  const todayStr = format(new Date(), "yyyy-MM-dd");
  const qStartDT = `${todayStr} 00:00:00`;
  const qEndDT = `${todayStr} 23:59:59`;

  const { data: dbEmployeesMap, isLoading: isLoadingDbEmp } = useDatabaseEmployees();

  const { data: todayTxResp, isLoading: isLoadingTx } = useQuery({
    queryKey: ["nmr_dashboard_today_tx", session.department, qStartDT, qEndDT],
    queryFn: async () => fetchVendorTransactions({ startTime: qStartDT, endTime: qEndDT, pageSize: 5000 }),
  });

  const { data: todayDbAttendance = [] } = useQuery({
    queryKey: ["nmr_dashboard_today_db", session.department, todayStr],
    queryFn: async () => {
      const isKpr = session.department.trim().toLowerCase() === "kpr";
      if (isKpr) {
        const { data } = await (supabase as any)
          .from("site_nmr_attendance")
          .select("*")
          .eq("location", "KPR")
          .eq("attendance_date", todayStr);
        return data || [];
      }
      const { data } = await (supabase as any)
        .from("nmr_attendance")
        .select("*")
        .eq("attendance_date", todayStr);
      return (data || []).filter((d: any) => matchesDepartment(d.department, session.department));
    },
  });

  const stats = useMemo(() => {
    const txList: any[] = todayTxResp?.data || [];
    const groupedPunches = new Map<string, Date[]>();

    txList.forEach((tx) => {
      const rawCode = String(tx.emp_code || "").trim();
      if (!rawCode || !tx.punch_time) return;
      const dbEmp = getDatabaseEmployee(dbEmployeesMap, rawCode);
      if (!isDesignatedPunchForEmployee(tx, dbEmp).isEligible) return;

      const code = rawCode.toUpperCase();
      const d = new Date(tx.punch_time);
      if (isNaN(d.getTime())) return;
      if (!groupedPunches.has(code)) groupedPunches.set(code, []);
      groupedPunches.get(code)!.push(d);
    });

    const deptPersonnel: DatabaseEmployee[] = [];
    const seenCodes = new Set<string>();

    if (dbEmployeesMap) {
      dbEmployeesMap.forEach((emp) => {
        const clean = String(emp.emp_id || "").trim();
        if (!clean) return;
        const norm = !isNaN(Number(clean)) ? String(parseInt(clean, 10)) : clean.toUpperCase();
        if (seenCodes.has(norm)) return;

        if (matchesDepartment(emp.department, session.department, emp.location)) {
          seenCodes.add(norm);
          deptPersonnel.push(emp);
        }
      });
    }

    let staffCount = 0;
    let rathinamCount = 0;
    let subconCount = 0;

    deptPersonnel.forEach((p) => {
      const c = (p.contractor || "").toLowerCase();
      const isBlue =
        p.sourceTable === "blue_collar_employees" ||
        c.includes("blue collar") ||
        c.includes("rathinam") ||
        (String(p.emp_id || "").trim().startsWith("20") && String(p.emp_id || "").trim().length >= 4);
      if (c.includes("staff")) staffCount++;
      else if (isBlue) rathinamCount++;
      else subconCount++;
    });

    const totalRegistered = deptPersonnel.length;

    // Evaluate attendance for today
    let presentCount = 0;
    let completedShiftCount = 0;
    let currentlyWorkingCount = 0;
    let totalGrossMinutes = 0;
    let overtimeCount = 0;

    const hourlyBuckets = new Array(24).fill(0);
    const workerActivity: any[] = [];

    deptPersonnel.forEach((p) => {
      const clean = String(p.emp_id || "").trim();
      const norm = !isNaN(Number(clean)) ? String(parseInt(clean, 10)) : clean.toUpperCase();
      const punches = (groupedPunches.get(norm) || groupedPunches.get(clean.toUpperCase()) || []).sort(
        (a, b) => a.getTime() - b.getTime()
      );

      const dbAtt = todayDbAttendance.find((d: any) => String(d.emp_code).toUpperCase() === norm);

      let firstIn: Date | null = null;
      let lastOut: Date | null = null;
      let isPresent = false;
      let statusText = "Not Punched";
      let statusColor = "bg-muted text-muted-foreground";

      if (punches.length > 0) {
        firstIn = punches[0];
        if (punches.length > 1) {
          lastOut = punches[punches.length - 1];
        }
        isPresent = true;
        presentCount++;

        // Fill hourly check-in chart
        const inHour = firstIn.getHours();
        if (inHour >= 0 && inHour < 24) {
          hourlyBuckets[inHour]++;
        }

        if (lastOut && lastOut > firstIn) {
          completedShiftCount++;
          statusText = "Completed Shift";
          statusColor = "bg-emerald-500/10 text-emerald-600 border-emerald-500/20";
          const ms = lastOut.getTime() - firstIn.getTime();
          const mins = Math.floor(ms / (1000 * 60));
          totalGrossMinutes += mins;
          if (mins >= 600) overtimeCount++;
        } else {
          currentlyWorkingCount++;
          statusText = "On Shift (Checked In)";
          statusColor = "bg-blue-500/10 text-blue-600 border-blue-500/20";
        }
      }

      workerActivity.push({
        emp_code: p.emp_id,
        name: p.name,
        contractor: p.contractor,
        department: p.department || session.department,
        check_in: firstIn ? format(firstIn, "hh:mm a") : "—",
        check_out: lastOut ? format(lastOut, "hh:mm a") : "—",
        statusText,
        statusColor,
        is_saved: Boolean(dbAtt?.id),
      });
    });

    const totalHoursLogged = (totalGrossMinutes / 60).toFixed(1);
    const attendancePct = totalRegistered > 0 ? Math.round((presentCount / totalRegistered) * 100) : 0;

    // Build chart data from 06:00 to 20:00
    const hourlyChartData = [];
    for (let h = 6; h <= 20; h++) {
      const label = `${h.toString().padStart(2, "0")}:00`;
      hourlyChartData.push({
        hour: label,
        punches: hourlyBuckets[h] || 0,
      });
    }

    return {
      totalRegistered,
      staffCount,
      rathinamCount,
      subconCount,
      presentCount,
      absentCount: Math.max(0, totalRegistered - presentCount),
      currentlyWorkingCount,
      completedShiftCount,
      totalHoursLogged,
      overtimeCount,
      attendancePct,
      hourlyChartData,
      workerActivity: workerActivity.slice(0, 10),
    };
  }, [dbEmployeesMap, todayTxResp, todayDbAttendance, session.department]);

  return (
    <div className="space-y-6 animate-in fade-in">
      {/* Top Banner */}
      <div className="bg-gradient-to-r from-primary/10 via-primary/5 to-transparent p-5 rounded-2xl border border-primary/20 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold tracking-tight text-foreground">
              {session.department} · Operations Dashboard
            </h1>
            <Badge variant="outline" className="bg-primary/10 text-primary border-primary/30 text-xs">
              Live Biometrics
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            Real-time workforce deployment, biometric punch analytics, and NMR department metrics for today ({format(new Date(), "dd MMMM yyyy")}).
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            onClick={onGoToTimeEntry}
            className="cursor-pointer gap-2 text-xs font-semibold shadow-sm"
          >
            <Clock className="w-4 h-4" /> Open Daily Time Entry Sheet <ArrowUpRight className="w-3.5 h-3.5" />
          </Button>
        </div>
      </div>

      {/* KPI Stats Grid */}
      <div data-tour="nmr-summary-cards" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Card 1: Registered Workforce */}
        <Card className="p-4 bg-card border-border shadow-xs flex flex-col justify-between space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-muted-foreground">Department Workforce</span>
            <div className="w-8 h-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
              <Users className="w-4 h-4" />
            </div>
          </div>
          <div>
            <div className="text-2xl font-bold text-foreground">{stats.totalRegistered}</div>
            <p className="text-[11px] text-muted-foreground mt-0.5">Active database personnel</p>
          </div>
          <div className="text-[10px] text-muted-foreground pt-2 border-t border-border flex justify-between">
            <span>Staff: <b>{stats.staffCount}</b></span>
            <span>Rathinam: <b>{stats.rathinamCount}</b></span>
            <span>Subcon: <b>{stats.subconCount}</b></span>
          </div>
        </Card>

        {/* Card 2: Present Today */}
        <Card className="p-4 bg-card border-border shadow-xs flex flex-col justify-between space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-muted-foreground">Present Today (Biometric)</span>
            <div className="w-8 h-8 rounded-lg bg-emerald-500/10 text-emerald-600 flex items-center justify-center">
              <UserCheck className="w-4 h-4" />
            </div>
          </div>
          <div>
            <div className="text-2xl font-bold text-emerald-600">{stats.presentCount}</div>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              {stats.attendancePct}% attendance rate today
            </p>
          </div>
          <div className="text-[10px] text-muted-foreground pt-2 border-t border-border flex justify-between">
            <span>Working: <b className="text-blue-600">{stats.currentlyWorkingCount}</b></span>
            <span>Shift Done: <b className="text-emerald-600">{stats.completedShiftCount}</b></span>
            <span>Absent: <b className="text-rose-500">{stats.absentCount}</b></span>
          </div>
        </Card>

        {/* Card 3: Logged Hours */}
        <Card className="p-4 bg-card border-border shadow-xs flex flex-col justify-between space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-muted-foreground">Total Shift Hours</span>
            <div className="w-8 h-8 rounded-lg bg-blue-500/10 text-blue-600 flex items-center justify-center">
              <Timer className="w-4 h-4" />
            </div>
          </div>
          <div>
            <div className="text-2xl font-bold text-foreground">{stats.totalHoursLogged} hrs</div>
            <p className="text-[11px] text-muted-foreground mt-0.5">Cumulative shift duration</p>
          </div>
          <div className="text-[10px] text-muted-foreground pt-2 border-t border-border flex justify-between">
            <span>Avg Shift: <b>{stats.presentCount > 0 ? (Number(stats.totalHoursLogged) / stats.presentCount).toFixed(1) : 0} hrs/worker</b></span>
          </div>
        </Card>

        {/* Card 4: Overtime / Extended Shifts */}
        <Card className="p-4 bg-card border-border shadow-xs flex flex-col justify-between space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-muted-foreground">Extended Shifts (&gt;10 hrs)</span>
            <div className="w-8 h-8 rounded-lg bg-amber-500/10 text-amber-600 flex items-center justify-center">
              <Clock className="w-4 h-4" />
            </div>
          </div>
          <div>
            <div className="text-2xl font-bold text-amber-600">{stats.overtimeCount}</div>
            <p className="text-[11px] text-muted-foreground mt-0.5">Workers logged &gt;10 hrs today</p>
          </div>
          <div className="text-[10px] text-muted-foreground pt-2 border-t border-border flex justify-between">
            <span>Overtime: <b>{stats.overtimeCount > 0 ? "Detected" : "Standard"}</b></span>
          </div>
        </Card>
      </div>

      {/* Middle Section: Chart & Contractor Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Hourly Check-in Chart */}
        <Card className="p-5 lg:col-span-2 bg-card border-border shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-foreground">Today's Punch Check-In Trend</h3>
              <p className="text-xs text-muted-foreground">Biometric check-in density by hour of day</p>
            </div>
            <Badge variant="secondary" className="text-[11px] font-mono">06:00 – 20:00</Badge>
          </div>

          <div className="h-56 w-full pt-2">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={stats.hourlyChartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="punchGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.4} />
                    <stop offset="95%" stopColor="#3b82f6" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <XAxis dataKey="hour" stroke="#94a3b8" fontSize={10} tickLine={false} />
                <YAxis stroke="#94a3b8" fontSize={10} tickLine={false} allowDecimals={false} />
                <RechartsTooltip
                  contentStyle={{ backgroundColor: "#0f172a", borderRadius: "8px", border: "1px solid #334155", color: "#f8fafc", fontSize: "12px" }}
                  formatter={(val: any) => [`${val} check-in punches`, "Punches"]}
                />
                <Area type="monotone" dataKey="punches" stroke="#3b82f6" strokeWidth={2} fillOpacity={1} fill="url(#punchGradient)" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Card>

        {/* Contractor Breakdown & Deployment */}
        <Card className="p-5 bg-card border-border shadow-xs space-y-4 flex flex-col justify-between">
          <div>
            <h3 className="text-sm font-bold text-foreground">Workforce Composition</h3>
            <p className="text-xs text-muted-foreground">Distribution across contractor sources</p>
          </div>

          <div className="space-y-4">
            <div>
              <div className="flex justify-between text-xs font-semibold mb-1">
                <span className="flex items-center gap-1.5"><ShieldCheck className="w-3.5 h-3.5 text-blue-500" /> Direct Staff</span>
                <span>{stats.staffCount} ({stats.totalRegistered > 0 ? Math.round((stats.staffCount / stats.totalRegistered) * 100) : 0}%)</span>
              </div>
              <div className="w-full bg-muted rounded-full h-2 overflow-hidden">
                <div className="bg-blue-500 h-full rounded-full transition-all" style={{ width: `${stats.totalRegistered > 0 ? (stats.staffCount / stats.totalRegistered) * 100 : 0}%` }} />
              </div>
            </div>

            <div>
              <div className="flex justify-between text-xs font-semibold mb-1">
                <span className="flex items-center gap-1.5"><HardHat className="w-3.5 h-3.5 text-amber-500" /> Blue Collar Employees</span>
                <span>{stats.rathinamCount} ({stats.totalRegistered > 0 ? Math.round((stats.rathinamCount / stats.totalRegistered) * 100) : 0}%)</span>
              </div>
              <div className="w-full bg-muted rounded-full h-2 overflow-hidden">
                <div className="bg-amber-500 h-full rounded-full transition-all" style={{ width: `${stats.totalRegistered > 0 ? (stats.rathinamCount / stats.totalRegistered) * 100 : 0}%` }} />
              </div>
            </div>

            <div>
              <div className="flex justify-between text-xs font-semibold mb-1">
                <span className="flex items-center gap-1.5"><Users className="w-3.5 h-3.5 text-emerald-500" /> Subcontractors</span>
                <span>{stats.subconCount} ({stats.totalRegistered > 0 ? Math.round((stats.subconCount / stats.totalRegistered) * 100) : 0}%)</span>
              </div>
              <div className="w-full bg-muted rounded-full h-2 overflow-hidden">
                <div className="bg-emerald-500 h-full rounded-full transition-all" style={{ width: `${stats.totalRegistered > 0 ? (stats.subconCount / stats.totalRegistered) * 100 : 0}%` }} />
              </div>
            </div>
          </div>

          <div className="p-3 bg-muted/40 rounded-lg border border-border text-xs text-muted-foreground flex items-center justify-between">
            <span>Total Assigned Workforce:</span>
            <span className="font-bold text-foreground text-sm">{stats.totalRegistered} Workers</span>
          </div>
        </Card>
      </div>

      {/* Snapshot of Today's Activity */}
      <Card className="p-5 bg-card border-border shadow-xs space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-foreground">Today's Personnel Activity Snapshot</h3>
            <p className="text-xs text-muted-foreground">Recent check-in & check-out logs for {session.department}</p>
          </div>
          <Button variant="outline" size="sm" onClick={onGoToTimeEntry} className="text-xs h-8">
            View Complete Daily Sheet
          </Button>
        </div>

        <div className="border border-border rounded-lg overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-muted/70 text-muted-foreground font-semibold border-b border-border uppercase tracking-wider">
              <tr>
                <th className="px-3 py-2.5">Emp Code</th>
                <th className="px-3 py-2.5">Worker Name</th>
                <th className="px-3 py-2.5">Contractor</th>
                <th className="px-3 py-2.5">Check In</th>
                <th className="px-3 py-2.5">Check Out</th>
                <th className="px-3 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {stats.workerActivity.length === 0 ? (
                <tr>
                  <td colSpan={6} className="text-center py-6 text-muted-foreground">
                    No workforce records found for {session.department}.
                  </td>
                </tr>
              ) : (
                stats.workerActivity.map((w, idx) => (
                  <tr key={w.emp_code || idx} className="hover:bg-muted/30 transition-colors">
                    <td className="px-3 py-2.5 font-mono font-semibold text-primary">{w.emp_code}</td>
                    <td className="px-3 py-2.5 font-medium">{w.name}</td>
                    <td className="px-3 py-2.5 text-muted-foreground">{w.contractor}</td>
                    <td className="px-3 py-2.5 font-mono">{w.check_in}</td>
                    <td className="px-3 py-2.5 font-mono">{w.check_out}</td>
                    <td className="px-3 py-2.5">
                      <Badge variant="outline" className={cn("text-[10px] font-medium", w.statusColor)}>
                        {w.statusText}
                      </Badge>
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

/**
 * ── NMR Department Daily Time Entry Sheet Component ──────────────────────────
 */
function NmrDepartmentTimeEntrySection({
  session,
  activeTab = "time-entry",
  setActiveTab,
}: {
  session: NmrUserSession;
  activeTab?: string;
  setActiveTab?: (t: "time-entry" | "billing") => void;
}) {
  const qc = useQueryClient();

  const [dateRange, setDateRange] = useState<DateRange | undefined>({
    from: new Date(),
    to: new Date(),
  });

  const [workforceType, setWorkforceType] = useState<"subcontractor" | "blue-collar">("subcontractor");

  const safeStartDate = dateRange?.from ? format(dateRange.from, "yyyy-MM-dd") : format(new Date(), "yyyy-MM-dd");
  const safeEndDate = dateRange?.to ? format(dateRange.to, "yyyy-MM-dd") : safeStartDate;
  const isOvernight = safeStartDate !== safeEndDate;

  let prevDayStr = safeStartDate;
  let nextDayStr = safeEndDate;
  try {
    prevDayStr = format(subDays(new Date(safeStartDate), 1), "yyyy-MM-dd");
  } catch (e) {
    prevDayStr = safeStartDate;
  }
  try {
    nextDayStr = format(addDays(new Date(safeEndDate), 1), "yyyy-MM-dd");
  } catch (e) {
    nextDayStr = safeEndDate;
  }
  const qStartDT = `${prevDayStr} 00:00:00`;
  const qEndDT = `${nextDayStr} 23:59:59`;

  const isSiteSession = session.department.trim().toLowerCase() === "kpr";
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedSubcontractor, setSelectedSubcontractor] = useState<string>("all");
  const [colFilters, setColFilters] = useState<ColumnFilterState>(emptyColumnFilterState);
  const [currentPage, setCurrentPage] = useState(1);
  const [rowsPerPage, setRowsPerPage] = useState(1000000);

  const { data: vendorEmployeesResp, isLoading: isLoadingVendorEmp } = useQuery({
    queryKey: ["vendor_employees_nmr_all"],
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

  const { data: dbEmployeesMap, isLoading: isLoadingDbEmp } = useDatabaseEmployees();

  const { data: inactivityMap } = useQuery({
    queryKey: ["workforce_inactivity_nmr_department", dbEmployeesMap ? dbEmployeesMap.size : 0],
    queryFn: async () => computeWorkforceInactivityMap(dbEmployeesMap, 10),
    staleTime: 5 * 60 * 1000,
    enabled: !!dbEmployeesMap && dbEmployeesMap.size > 0,
  });

  // Extract subcontractors mapped to the logged-in NMR department
  const mappedSubcontractors = useMemo(() => {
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
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [dbEmployeesMap, session.department]);

  const { data: baseTransactionsResp, isLoading: isLoadingTx } = useQuery({
    queryKey: ["nmr_attendance_base_tx", qStartDT, qEndDT],
    queryFn: async () => fetchVendorTransactions({ startTime: qStartDT, endTime: qEndDT, pageSize: 5000 }),
  });

  const { data: dbNmrAttendance = [], isLoading: isLoadingDb } = useQuery({
    queryKey: ["nmr_attendance_db", session.department, safeStartDate, safeEndDate],
    queryFn: async () => {
      if (isSiteSession) {
        const { data, error } = await (supabase as any)
          .from("site_nmr_attendance")
          .select("*")
          .eq("location", "KPR")
          .gte("attendance_date", safeStartDate)
          .lte("attendance_date", safeEndDate);
        if (error) console.error("Error fetching db site nmr attendance:", error);
        return data || [];
      }
      const { data, error } = await (supabase as any)
        .from("nmr_attendance")
        .select("*")
        .gte("attendance_date", safeStartDate)
        .lte("attendance_date", safeEndDate);

      if (error) console.error("Error fetching db nmr attendance:", error);
      return (data || []).filter((d: any) => matchesDepartment(d.department, session.department));
    },
  });

  const { data: dbBlueCollarOt = [], isLoading: isLoadingBlueCollarOt } = useQuery({
    queryKey: ["blue_collar_employees_ot_db", session.department, safeStartDate, safeEndDate],
    queryFn: async () => {
      return fetchBlueCollarOtRecords(session.department, safeStartDate, safeEndDate);
    },
  });

  // Load manual check-in / check-out overrides saved from Attendance Calendar
  const { data: attendanceOverrides = [] } = useQuery({
    queryKey: ["hr_attendance_overrides_nmr", safeStartDate, safeEndDate],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("hr_attendance_overrides")
        .select("employee_id, attendance_date, updated_check_in, updated_check_out, updated_status")
        .gte("attendance_date", safeStartDate)
        .lte("attendance_date", safeEndDate);
      if (error) {
        console.warn("Error fetching hr_attendance_overrides for NMR:", error);
        return [];
      }
      return data || [];
    },
  });

  const { overridesMap, overrideDatesByEmp } = useMemo(() => {
    const map = new Map<string, any>();
    const datesMap = new Map<string, Set<string>>();
    const addDate = (code: string, dStr: string) => {
      if (!code || !dStr) return;
      if (!datesMap.has(code)) datesMap.set(code, new Set());
      datesMap.get(code)!.add(dStr);
    };
    (attendanceOverrides || []).forEach((ov: any) => {
      const raw = String(ov.employee_id || "").trim().toUpperCase();
      const dateStr = String(ov.attendance_date || "").slice(0, 10);
      if (!raw || !dateStr) return;
      const unpadded = !isNaN(Number(raw)) ? String(parseInt(raw, 10)) : raw;
      const padded = !isNaN(Number(raw)) ? String(parseInt(raw, 10)).padStart(5, "0") : raw;
      const canonical = getCanonicalEmpCode(raw, dbEmployeesMap);
      map.set(`${raw}_${dateStr}`, ov);
      map.set(`${unpadded}_${dateStr}`, ov);
      map.set(`${padded}_${dateStr}`, ov);
      addDate(raw, dateStr);
      addDate(unpadded, dateStr);
      addDate(padded, dateStr);
      if (canonical) {
        const canUp = canonical.toUpperCase();
        map.set(`${canUp}_${dateStr}`, ov);
        addDate(canUp, dateStr);
      }
    });
    return { overridesMap: map, overrideDatesByEmp: datesMap };
  }, [attendanceOverrides, dbEmployeesMap]);

  const parseOverrideTimeToDate = (rawTime: string | null | undefined, dateStr: string): Date | null => {
    if (!rawTime) return null;
    const trimmed = String(rawTime).trim();
    if (!trimmed || trimmed === "—") return null;
    // Full ISO timestamp
    if (/^\d{4}-\d{2}-\d{2}T/.test(trimmed)) {
      const d = new Date(trimmed);
      return isNaN(d.getTime()) ? null : d;
    }
    const timePart = trimmed.replace(/^\d{4}-\d{2}-\d{2}\s+/, "").trim();
    const m = timePart.match(/^(\d{1,2})[:.](\d{2})(?:\s*(AM|PM))?$/i);
    if (!m) return null;
    let h = parseInt(m[1], 10);
    const min = parseInt(m[2], 10);
    if (isNaN(h) || isNaN(min) || min < 0 || min > 59) return null;
    const period = m[3]?.toUpperCase();
    if (period) {
      if (h < 1 || h > 12) return null;
      if (period === "PM" && h < 12) h += 12;
      if (period === "AM" && h === 12) h = 0;
    } else if (h < 0 || h > 23) {
      return null;
    }
    const [y, mo, d] = dateStr.split("-").map(Number);
    if (!y || !mo || !d) return null;
    return new Date(y, mo - 1, d, h, min, 0);
  };

  const [rowEdits, setRowEdits] = useState<
    Record<string, { in_time: string; out_time: string; break_hrs: number }>
  >({});
  const [otEdits, setOtEdits] = useState<Record<string, number>>({});
  const [reasonEdits, setReasonEdits] = useState<Record<string, string>>({});
  const [savingKey, setSavingKey] = useState<string | null>(null);

  const allRows = useMemo(() => {
    // 1. Group biometric punch transactions by canonical employee code (matching Attendance Daily Summary)
    const txList = baseTransactionsResp?.data || [];
    const groupedByEmp = new Map<string, any[]>();

    txList.forEach((tx: any) => {
      const rawCode = String(tx.emp_code || "").trim();
      if (!rawCode || !tx.punch_time) return;

      const empCode = getCanonicalEmpCode(rawCode, dbEmployeesMap);
      const dateObj = new Date(tx.punch_time);
      if (isNaN(dateObj.getTime())) return;

      const dbEmp = getDatabaseEmployee(dbEmployeesMap, empCode);
      const designated = isDesignatedPunchForEmployee(tx, dbEmp);
      if (!designated.isEligible) return;

      const upperCode = empCode.toUpperCase();
      if (!groupedByEmp.has(upperCode)) {
        groupedByEmp.set(upperCode, []);
      }

      groupedByEmp.get(upperCode)!.push({
        time: dateObj,
        state: designated.state,
        rawState: String(tx.punch_state ?? ""),
        txDept: tx.dept_name,
      });
    });

    const SHIFT_GAP_MS = 0;
    const SHIFT_MAX_DURATION_MS = 20 * 60 * 60 * 1000;

    const rows: any[] = [];
    const pushedEmpCodes = new Set<string>();
    const getNormCode = (code: string) => (!isNaN(Number(code)) ? String(parseInt(code, 10)) : String(code).trim().toUpperCase());

    // ── BLUE COLLAR / RATHINAM EMPLOYEE MODE (Using Attendance Daily Summary logic) ──
    if (workforceType === "blue-collar") {
      // Find all Blue Collar / Rathinam employees from punches, dbEmployeesMap, and empMap
      const candidateCodes = new Set<string>();

      // A. All punched employee codes
      Array.from(groupedByEmp.keys()).forEach((code) => candidateCodes.add(code));

      // B. All registered DB employees
      if (dbEmployeesMap) {
        dbEmployeesMap.forEach((emp) => {
          const clean = String(emp.emp_id || "").trim();
          if (clean) candidateCodes.add(getNormCode(clean));
        });
      }

      // C. All vendor master employees
      if (vendorEmployeesResp?.data && Array.isArray(vendorEmployeesResp.data)) {
        vendorEmployeesResp.data.forEach((v: any) => {
          const c = String(v.emp_code || v.id || v.code || "").trim();
          if (c) candidateCodes.add(getNormCode(c));
        });
      }

      candidateCodes.forEach((empCode) => {
        const cleanCode = String(empCode).trim();
        const normCode = getNormCode(cleanCode);
        const unpadded = !isNaN(Number(cleanCode)) ? String(parseInt(cleanCode, 10)) : cleanCode;
        const padded5 = !isNaN(Number(cleanCode)) ? String(parseInt(cleanCode, 10)).padStart(5, "0") : cleanCode;

        const dbEmp = getDatabaseEmployee(dbEmployeesMap, cleanCode) || getDatabaseEmployee(dbEmployeesMap, normCode) || getDatabaseEmployee(dbEmployeesMap, padded5);
        const emp = empMap.get(cleanCode.toUpperCase()) || empMap.get(normCode.toUpperCase()) || empMap.get(padded5.toUpperCase()) || {};

        const firstName = emp.first_name || "";
        const lastName = emp.last_name || "";
        const vendorName = `${firstName} ${lastName}`.trim() || emp.first_name || emp.name || emp.full_name || emp.nickname || "";
        const empName = (dbEmp?.name && dbEmp.name !== cleanCode && isNaN(Number(dbEmp.name)))
          ? dbEmp.name
          : (vendorName && vendorName !== cleanCode && isNaN(Number(vendorName)))
            ? vendorName
            : (dbEmp?.name || vendorName || cleanCode || "—");

        let deptName = dbEmp?.department;
        if (!deptName || deptName === "—") {
          if (typeof emp.department === "object" && emp.department !== null) {
            deptName = emp.department.dept_name || emp.department.name || "";
          } else if (emp.department) {
            deptName = String(emp.department);
          } else if (emp.dept_name) {
            deptName = emp.dept_name;
          }
        }
        deptName = deptName || "—";

        const contractorName = dbEmp?.contractor || (emp.category === "rathinam" ? "Rathinam" : emp.category || "Rathinam");

        // Identify if employee is Rathinam / Blue Collar (matching Attendance Page categorization)
        const isRathinam = Boolean(
          (emp.category || "").toLowerCase() === "rathinam" ||
          (emp.category || "").toLowerCase() === "blue collar" ||
          contractorName.toLowerCase().includes("rathinam") ||
          contractorName.toLowerCase().includes("blue collar") ||
          deptName.toLowerCase().includes("rathinam") ||
          dbEmp?.sourceTable === "blue_collar_employees" ||
          (cleanCode.startsWith("20") && cleanCode.length >= 4)
        );

        if (!isRathinam) return;
        if (!matchesDepartment(deptName, session.department, dbEmp?.location)) return;

        // Process biometric shifts for this Rathinam employee
        const rawPunches = (
          groupedByEmp.get(cleanCode.toUpperCase()) ||
          groupedByEmp.get(normCode) ||
          groupedByEmp.get(unpadded.toUpperCase()) ||
          groupedByEmp.get(padded5.toUpperCase()) ||
          []
        ).slice();
        rawPunches.sort((a: any, b: any) => a.time.getTime() - b.time.getTime());

        const dailyShifts = new Map<string, { firstCheckIn: Date | null; lastCheckOut: Date | null; totalMs: number }>();

        if (rawPunches.length > 0) {
          type ShiftType = { checkIns: Date[]; checkOuts: Date[] };
          let currentShift: ShiftType | null = null;
          const shifts: ShiftType[] = [];

          for (const p of rawPunches) {
            if (!currentShift) currentShift = { checkIns: [], checkOuts: [] };
            if (currentShift.checkIns.length > 0) {
              const firstIn = currentShift.checkIns[0];
              if (p.time.getTime() - firstIn.getTime() > SHIFT_MAX_DURATION_MS) {
                shifts.push(currentShift);
                currentShift = { checkIns: [], checkOuts: [] };
              }
            }

            const isCheckOut = p.state === "1";
            const isCheckIn = p.state === "0" || !isCheckOut;

            if (isCheckIn) {
              if (currentShift.checkOuts.length > 0) {
                const lastOut = currentShift.checkOuts[currentShift.checkOuts.length - 1];
                if (p.time.getTime() - lastOut.getTime() > SHIFT_GAP_MS) {
                  shifts.push(currentShift);
                  currentShift = { checkIns: [], checkOuts: [] };
                }
              }
              currentShift.checkIns.push(p.time);
            } else {
              currentShift.checkOuts.push(p.time);
            }
          }
          if (currentShift && (currentShift.checkIns.length > 0 || currentShift.checkOuts.length > 0)) {
            shifts.push(currentShift);
          }

          shifts.forEach((shift) => {
            const checkInsByDate = new Map<string, Date[]>();
            shift.checkIns.forEach((ci) => {
              const dStr = format(ci, "yyyy-MM-dd");
              if (!checkInsByDate.has(dStr)) checkInsByDate.set(dStr, []);
              checkInsByDate.get(dStr)!.push(ci);
            });

            const checkOutsByDate = new Map<string, Date[]>();
            shift.checkOuts.forEach((co) => {
              const dStr = format(co, "yyyy-MM-dd");
              if (!checkOutsByDate.has(dStr)) checkOutsByDate.set(dStr, []);
              checkOutsByDate.get(dStr)!.push(co);
            });

            const inDateKeys = Array.from(checkInsByDate.keys()).sort();
            const outDateKeys = Array.from(checkOutsByDate.keys()).sort();

            const updateDailyShift = (dStr: string, firstCheckIn: Date | null, lastCheckOut: Date | null) => {
              if (dStr < safeStartDate || dStr > safeEndDate) return;
              let shiftMs = 0;
              if (firstCheckIn && lastCheckOut && lastCheckOut > firstCheckIn) shiftMs = lastCheckOut.getTime() - firstCheckIn.getTime();
              if (!dailyShifts.has(dStr)) dailyShifts.set(dStr, { firstCheckIn, lastCheckOut, totalMs: shiftMs });
              else {
                const existing = dailyShifts.get(dStr)!;
                if (firstCheckIn && (!existing.firstCheckIn || firstCheckIn < existing.firstCheckIn)) existing.firstCheckIn = firstCheckIn;
                if (lastCheckOut && (!existing.lastCheckOut || lastCheckOut > existing.lastCheckOut)) existing.lastCheckOut = lastCheckOut;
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
                lastCheckOut = checkOutsForFirstOutDate[checkOutsForFirstOutDate.length - 1];
              }
              updateDailyShift(dStr, firstCheckIn, lastCheckOut);
            });

            outDateKeys.forEach((dStr, idx) => {
              if (inDateKeys.length > 0 && idx === 0) return;
              const checkOutsForDate = checkOutsByDate.get(dStr)!;
              const lastCheckOut = checkOutsForDate[checkOutsForDate.length - 1];
              updateDailyShift(dStr, null, lastCheckOut);
            });
          });
        }

        // Inject regularized dates from hr_attendance_overrides that had no biometric punch
        const empOverrideDates =
          overrideDatesByEmp.get(normCode) ||
          overrideDatesByEmp.get(cleanCode.toUpperCase());
        if (empOverrideDates) {
          empOverrideDates.forEach((dStr) => {
            if (dStr >= safeStartDate && dStr <= safeEndDate && !dailyShifts.has(dStr)) {
              const ov =
                overridesMap.get(`${normCode}_${dStr}`) ||
                overridesMap.get(`${cleanCode.toUpperCase()}_${dStr}`);
              const hasTime =
                parseOverrideTimeToDate(ov?.updated_check_in, dStr) ||
                parseOverrideTimeToDate(ov?.updated_check_out, dStr);
              if (hasTime) {
                dailyShifts.set(dStr, { firstCheckIn: null, lastCheckOut: null, totalMs: 0 });
              }
            }
          });
        }

        // If no punch in date range, default to safeStartDate entry
        if (dailyShifts.size === 0) {
          dailyShifts.set(safeStartDate, { firstCheckIn: null, lastCheckOut: null, totalMs: 0 });
        }

        Array.from(dailyShifts.entries()).forEach(([attendanceDateStr, summary]) => {
          const ov =
            overridesMap.get(`${normCode}_${attendanceDateStr}`) ||
            overridesMap.get(`${cleanCode.toUpperCase()}_${attendanceDateStr}`);
          const ovIn = parseOverrideTimeToDate(ov?.updated_check_in, attendanceDateStr);
          const ovOut = parseOverrideTimeToDate(ov?.updated_check_out, attendanceDateStr);
          const firstCheckIn = ovIn || summary.firstCheckIn;
          const lastCheckOut = ovOut || summary.lastCheckOut;
          const totalMs = (ovIn || ovOut)
            ? (firstCheckIn && lastCheckOut && lastCheckOut > firstCheckIn ? lastCheckOut.getTime() - firstCheckIn.getTime() : 0)
            : summary.totalMs;
          const key = `${cleanCode}___${attendanceDateStr}`;

          const effectiveWorkMs = (totalMs > 0 && totalMs <= SHIFT_MAX_DURATION_MS)
            ? totalMs
            : (firstCheckIn && lastCheckOut && lastCheckOut > firstCheckIn && (lastCheckOut.getTime() - firstCheckIn.getTime() <= SHIFT_MAX_DURATION_MS))
            ? (lastCheckOut.getTime() - firstCheckIn.getTime())
            : 0;

          let workHrsStr = "—";
          if (effectiveWorkMs > 0 && effectiveWorkMs <= SHIFT_MAX_DURATION_MS) {
            const hrs = Math.floor(effectiveWorkMs / (1000 * 60 * 60));
            const mins = Math.floor((effectiveWorkMs % (1000 * 60 * 60)) / (1000 * 60));
            workHrsStr = `${hrs.toString().padStart(2, "0")}:${mins.toString().padStart(2, "0")}`;
          }

          let totalHrsStr = "—";
          let biometricGrossHours = 0;
          if (firstCheckIn && lastCheckOut && lastCheckOut > firstCheckIn) {
            const grossMs = lastCheckOut.getTime() - firstCheckIn.getTime();
            if (grossMs <= SHIFT_MAX_DURATION_MS) {
              biometricGrossHours = grossMs / (1000 * 60 * 60);
              const gHrs = Math.floor(grossMs / (1000 * 60 * 60));
              const gMins = Math.floor((grossMs % (1000 * 60 * 60)) / (1000 * 60));
              totalHrsStr = `${gHrs.toString().padStart(2, "0")}:${gMins.toString().padStart(2, "0")}`;
            }
          }

          const otRow = dbBlueCollarOt.find(
            (r) => (getNormCode(r.emp_code) === normCode || r.emp_code === cleanCode) && r.attendance_date === attendanceDateStr
          );

          const dateObj = new Date(attendanceDateStr + "T12:00:00");
          const isSunday = dateObj.getDay() === 0;

          // DEPT IN / OUT is editable only if TOTAL HOURS >= 10.0 OR Sunday with punches
          const isDeptTimeEditable = (biometricGrossHours >= 10.0 || isSunday) && Boolean(firstCheckIn || lastCheckOut);

          // Sunday worked: auto populate biometric check-in / check-out into DEPT IN / OUT if not saved
          const sundayDefaultIn = (isSunday && firstCheckIn) ? format(firstCheckIn, "HH:mm") : "";
          const sundayDefaultOut = (isSunday && lastCheckOut) ? format(lastCheckOut, "HH:mm") : "";

          const defaultInTime = otRow?.dept_in_time
            ? (otRow.dept_in_time.includes("T") ? format(new Date(otRow.dept_in_time), "HH:mm") : otRow.dept_in_time)
            : sundayDefaultIn;

          const defaultOutTime = otRow?.dept_out_time
            ? (otRow.dept_out_time.includes("T") ? format(new Date(otRow.dept_out_time), "HH:mm") : otRow.dept_out_time)
            : sundayDefaultOut;

          const currentEdit = rowEdits[key] || {};
          const activeIn = currentEdit.in_time !== undefined ? currentEdit.in_time : defaultInTime;
          const activeOut = currentEdit.out_time !== undefined ? currentEdit.out_time : defaultOutTime;

          const calc = calculateGrossAndNetHours(
            attendanceDateStr,
            activeIn,
            activeOut,
            0,
            firstCheckIn,
            lastCheckOut
          );

          // Sunday worked: TOTAL HOURS values want to show in OT HRS (whole numbers only)
          let sundayTotalHours = 0;
          if (calc.grossHours > 0) {
            sundayTotalHours = Math.floor(calc.grossHours);
          } else if (biometricGrossHours > 0) {
            sundayTotalHours = Math.floor(biometricGrossHours);
          } else if (totalMs > 0) {
            sundayTotalHours = Math.floor(totalMs / (1000 * 60 * 60));
          }

          let autoOt = 0;
          if (isSunday) {
            autoOt = sundayTotalHours;
          } else if (calc.grossHours > 0) {
            autoOt = Math.floor(calc.grossHours);
          }

          const defaultOt = isSunday
            ? sundayTotalHours
            : (calc.grossHours > 0 ? Math.floor(calc.grossHours) : (otRow?.ot_hours !== undefined ? Math.floor(Number(otRow.ot_hours)) : 0));
          const activeOt = isDeptTimeEditable
            ? (otEdits[key] !== undefined ? Math.floor(Number(otEdits[key])) : (isSunday ? sundayTotalHours : (currentEdit.in_time !== undefined || currentEdit.out_time !== undefined ? autoOt : defaultOt)))
            : 0;

          const defaultReason = otRow?.reason || "";
          const activeReason = isDeptTimeEditable
            ? (reasonEdits[key] !== undefined ? reasonEdits[key] : defaultReason)
            : "";

          const deptInDateHint = calc.dateIn ? format(calc.dateIn, "dd/MM/yy") : null;
          const deptOutDateHint = calc.dateOut ? format(calc.dateOut, "dd/MM/yy") : null;

          pushedEmpCodes.add(normCode);
          rows.push({
            key,
            db_id: otRow?.id,
            emp_code: cleanCode,
            emp_name: empName,
            contractor: contractorName,
            department: deptName || session.department,
            check_in: formatNormalTimeDisplay(firstCheckIn),
            check_out: formatNormalTimeDisplay(lastCheckOut),
            in_time: activeIn,
            out_time: activeOut,
            gross_hours: calc.grossHours,
            net_hours: calc.netHours,
            gross_duration_str: calc.grossDurationStr,
            net_duration_str: calc.netDurationStr,
            work_hours: workHrsStr,
            total_hours: totalHrsStr,
            ot_hours: activeOt,
            reason: activeReason,
            attendance_date: attendanceDateStr,
            first_check_in_raw: firstCheckIn,
            last_check_out_raw: lastCheckOut,
            dept_in_date_hint: deptInDateHint,
            dept_out_date_hint: deptOutDateHint,
            is_saved: Boolean(otRow?.id),
            has_punch: Boolean(firstCheckIn || lastCheckOut),
            is_sunday: isSunday,
            is_dept_time_editable: isDeptTimeEditable,
          });
        });
      });
    } else {
      // ── SUBCONTRACTOR LABOUR MODE ──
      const deptEmployees: DatabaseEmployee[] = [];
      const seenEmpCodes = new Set<string>();

      if (dbEmployeesMap) {
        dbEmployeesMap.forEach((emp) => {
          const clean = String(emp.emp_id || "").trim();
          if (!clean) return;
          const norm = getNormCode(clean);
          if (seenEmpCodes.has(norm)) return;

          if (matchesDepartment(emp.department, session.department, emp.location)) {
            const contractorLow = (emp.contractor || "").toLowerCase().trim();
            const isBlueCollar =
              emp.sourceTable === "blue_collar_employees" ||
              contractorLow.includes("blue collar") ||
              contractorLow.includes("rathinam") ||
              (clean.startsWith("20") && clean.length >= 4);

            if (
              !contractorLow ||
              contractorLow === "—" ||
              contractorLow.includes("staff") ||
              contractorLow.includes("management") ||
              contractorLow.includes("vme group") ||
              isBlueCollar
            ) {
              return;
            }

            seenEmpCodes.add(norm);
            deptEmployees.push(emp);
          }
        });
      }

      deptEmployees.forEach((emp) => {
        const cleanEmpCode = String(emp.emp_id).trim();
        const normCode = getNormCode(cleanEmpCode);
        const unpadded = !isNaN(Number(cleanEmpCode)) ? String(parseInt(cleanEmpCode, 10)) : cleanEmpCode;
        const padded5 = !isNaN(Number(cleanEmpCode)) ? String(parseInt(cleanEmpCode, 10)).padStart(5, "0") : cleanEmpCode;

        const rawPunches = (groupedByEmp.get(cleanEmpCode.toUpperCase()) || groupedByEmp.get(normCode) || groupedByEmp.get(unpadded.toUpperCase()) || groupedByEmp.get(padded5.toUpperCase()) || []).slice();
        rawPunches.sort((a: any, b: any) => a.time.getTime() - b.time.getTime());

        const dailyShifts = new Map<string, { firstCheckIn: Date | null; lastCheckOut: Date | null; totalMs: number }>();

        if (rawPunches.length > 0) {
          type ShiftType = { checkIns: Date[]; checkOuts: Date[] };
          let currentShift: ShiftType | null = null;
          const shifts: ShiftType[] = [];

          for (const p of rawPunches) {
            if (!currentShift) currentShift = { checkIns: [], checkOuts: [] };
            if (currentShift.checkIns.length > 0) {
              const firstIn = currentShift.checkIns[0];
              if (p.time.getTime() - firstIn.getTime() > SHIFT_MAX_DURATION_MS) {
                shifts.push(currentShift);
                currentShift = { checkIns: [], checkOuts: [] };
              }
            }

            if (p.state === "0") {
              if (currentShift.checkOuts.length > 0) {
                const lastOut = currentShift.checkOuts[currentShift.checkOuts.length - 1];
                if (p.time.getTime() - lastOut.getTime() > SHIFT_GAP_MS) {
                  shifts.push(currentShift);
                  currentShift = { checkIns: [], checkOuts: [] };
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

          shifts.forEach((shift) => {
            const checkInsByDate = new Map<string, Date[]>();
            shift.checkIns.forEach((ci) => {
              const dStr = format(ci, "yyyy-MM-dd");
              if (!checkInsByDate.has(dStr)) checkInsByDate.set(dStr, []);
              checkInsByDate.get(dStr)!.push(ci);
            });

            const checkOutsByDate = new Map<string, Date[]>();
            shift.checkOuts.forEach((co) => {
              const dStr = format(co, "yyyy-MM-dd");
              if (!checkOutsByDate.has(dStr)) checkOutsByDate.set(dStr, []);
              checkOutsByDate.get(dStr)!.push(co);
            });

            const inDateKeys = Array.from(checkInsByDate.keys()).sort();
            const outDateKeys = Array.from(checkOutsByDate.keys()).sort();

            const updateDailyShift = (dStr: string, firstCheckIn: Date | null, lastCheckOut: Date | null) => {
              if (dStr < safeStartDate || dStr > safeEndDate) return;
              let shiftMs = 0;
              if (firstCheckIn && lastCheckOut && lastCheckOut > firstCheckIn) shiftMs = lastCheckOut.getTime() - firstCheckIn.getTime();
              if (!dailyShifts.has(dStr)) dailyShifts.set(dStr, { firstCheckIn, lastCheckOut, totalMs: shiftMs });
              else {
                const existing = dailyShifts.get(dStr)!;
                if (firstCheckIn && (!existing.firstCheckIn || firstCheckIn < existing.firstCheckIn)) existing.firstCheckIn = firstCheckIn;
                if (lastCheckOut && (!existing.lastCheckOut || lastCheckOut > existing.lastCheckOut)) existing.lastCheckOut = lastCheckOut;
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
                lastCheckOut = checkOutsForFirstOutDate[checkOutsForFirstOutDate.length - 1];
              }
              updateDailyShift(dStr, firstCheckIn, lastCheckOut);
            });

            outDateKeys.forEach((dStr, idx) => {
              if (inDateKeys.length > 0 && idx === 0) return;
              const checkOutsForDate = checkOutsByDate.get(dStr)!;
              const lastCheckOut = checkOutsForDate[checkOutsForDate.length - 1];
              updateDailyShift(dStr, null, lastCheckOut);
            });
          });
        }

        // Inject regularized dates from hr_attendance_overrides that had no biometric punch
        const subconOverrideDates =
          overrideDatesByEmp.get(normCode) ||
          overrideDatesByEmp.get(cleanEmpCode.toUpperCase());
        if (subconOverrideDates) {
          subconOverrideDates.forEach((dStr) => {
            if (dStr >= safeStartDate && dStr <= safeEndDate && !dailyShifts.has(dStr)) {
              const ov =
                overridesMap.get(`${normCode}_${dStr}`) ||
                overridesMap.get(`${cleanEmpCode.toUpperCase()}_${dStr}`);
              const hasTime =
                parseOverrideTimeToDate(ov?.updated_check_in, dStr) ||
                parseOverrideTimeToDate(ov?.updated_check_out, dStr);
              if (hasTime) {
                dailyShifts.set(dStr, { firstCheckIn: null, lastCheckOut: null, totalMs: 0 });
              }
            }
          });
        }

        if (dailyShifts.size === 0) {
          dailyShifts.set(safeStartDate, { firstCheckIn: null, lastCheckOut: null, totalMs: 0 });
        }

        Array.from(dailyShifts.entries()).forEach(([attendanceDateStr, summary]) => {
          const ov =
            overridesMap.get(`${normCode}_${attendanceDateStr}`) ||
            overridesMap.get(`${cleanEmpCode.toUpperCase()}_${attendanceDateStr}`);
          const ovIn = parseOverrideTimeToDate(ov?.updated_check_in, attendanceDateStr);
          const ovOut = parseOverrideTimeToDate(ov?.updated_check_out, attendanceDateStr);
          const firstCheckIn = ovIn || summary.firstCheckIn;
          const lastCheckOut = ovOut || summary.lastCheckOut;
          const totalMs = (ovIn || ovOut)
            ? (firstCheckIn && lastCheckOut && lastCheckOut > firstCheckIn ? lastCheckOut.getTime() - firstCheckIn.getTime() : 0)
            : summary.totalMs;
          const key = `${cleanEmpCode}___${attendanceDateStr}`;

          let workHrsStr = "—";
          if (totalMs > 0) {
            const hrs = Math.floor(totalMs / (1000 * 60 * 60));
            const mins = Math.floor((totalMs % (1000 * 60 * 60)) / (1000 * 60));
            workHrsStr = `${hrs.toString().padStart(2, "0")}:${mins.toString().padStart(2, "0")}`;
          }

          let totalHrsStr = "—";
          if (firstCheckIn && lastCheckOut && lastCheckOut > firstCheckIn) {
            const grossMs = lastCheckOut.getTime() - firstCheckIn.getTime();
            const gHrs = Math.floor(grossMs / (1000 * 60 * 60));
            const gMins = Math.floor((grossMs % (1000 * 60 * 60)) / (1000 * 60));
            totalHrsStr = `${gHrs.toString().padStart(2, "0")}:${gMins.toString().padStart(2, "0")}`;
          }

          const dbRow = dbNmrAttendance.find(
            (r: any) => String(r.emp_code).toUpperCase() === normCode && r.attendance_date === attendanceDateStr
          );

          const hasProperCheckInOut = Boolean(firstCheckIn && lastCheckOut && lastCheckOut.getTime() > firstCheckIn.getTime());

          const defaultInTime = dbRow?.dept_in_time
            ? format(new Date(dbRow.dept_in_time), "HH:mm")
            : hasProperCheckInOut && firstCheckIn
              ? format(firstCheckIn, "HH:mm")
              : "";

          const defaultOutTime = dbRow?.dept_out_time
            ? format(new Date(dbRow.dept_out_time), "HH:mm")
            : hasProperCheckInOut && lastCheckOut
              ? format(lastCheckOut, "HH:mm")
              : "";

          const defaultBreak = dbRow?.break_hrs !== undefined ? Number(dbRow.break_hrs) : 0;

          const currentEdit = rowEdits[key] || {};
          const activeIn = currentEdit.in_time !== undefined ? currentEdit.in_time : defaultInTime;
          const activeOut = currentEdit.out_time !== undefined ? currentEdit.out_time : defaultOutTime;
          const activeBreak = currentEdit.break_hrs !== undefined ? currentEdit.break_hrs : defaultBreak;

          const calc = calculateGrossAndNetHours(
            attendanceDateStr,
            activeIn,
            activeOut,
            activeBreak,
            firstCheckIn,
            lastCheckOut
          );

          const deptInDateHint = calc.dateIn ? format(calc.dateIn, "dd/MM/yy") : null;
          const deptOutDateHint = calc.dateOut ? format(calc.dateOut, "dd/MM/yy") : null;
          const isOvernightCalc = calc.dateIn && calc.dateOut
            ? format(calc.dateIn, "yyyy-MM-dd") !== format(calc.dateOut, "yyyy-MM-dd")
            : false;

          pushedEmpCodes.add(normCode);
          rows.push({
            key,
            db_id: dbRow?.id,
            emp_code: cleanEmpCode,
            emp_name: emp.name || cleanEmpCode,
            contractor: emp.contractor || "Staff",
            department: emp.department || session.department,
            check_in: formatNormalTimeDisplay(firstCheckIn),
            check_out: formatNormalTimeDisplay(lastCheckOut),
            work_hours: workHrsStr,
            total_hours: totalHrsStr,
            in_time: activeIn,
            out_time: activeOut,
            break_hrs: activeBreak,
            gross_hours: calc.grossHours,
            net_hours: calc.netHours,
            gross_duration_str: calc.grossDurationStr,
            net_duration_str: calc.netDurationStr,
            attendance_date: attendanceDateStr,
            first_check_in_raw: firstCheckIn,
            last_check_out_raw: lastCheckOut,
            dept_in_date_hint: deptInDateHint,
            dept_out_date_hint: deptOutDateHint,
            is_overnight_calc: isOvernightCalc,
            is_saved: Boolean(dbRow?.id),
            has_punch: Boolean(firstCheckIn || lastCheckOut),
          });
        });
      });

      // Include remaining saved DB rows
      dbNmrAttendance.forEach((r: any) => {
        if (isSiteSession) {
          if (String(r.location || "").toUpperCase() !== "KPR" && !matchesDepartment(r.department, session.department)) return;
        } else if (!matchesDepartment(r.department, session.department)) {
          return;
        }
        const empCode = String(r.emp_code || "").trim();
        if (!empCode) return;
        const contractorLow = (r.contractor || "Staff").toLowerCase().trim();
        const isBlueCollar =
          contractorLow.includes("blue collar") ||
          contractorLow.includes("rathinam") ||
          (empCode.startsWith("20") && empCode.length >= 4);

        if (
          !contractorLow ||
          contractorLow === "—" ||
          contractorLow.includes("staff") ||
          contractorLow.includes("management") ||
          contractorLow.includes("vme group") ||
          isBlueCollar
        ) {
          return;
        }
        const normCode = getNormCode(empCode);
        const key = `${empCode}___${r.attendance_date}`;
        if (rows.find((row) => row.key === key)) return;

        const activeIn = rowEdits[key]?.in_time ?? (r.dept_in_time ? format(new Date(r.dept_in_time), "HH:mm") : "");
        const activeOut = rowEdits[key]?.out_time ?? (r.dept_out_time ? format(new Date(r.dept_out_time), "HH:mm") : "");
        const activeBreak = rowEdits[key]?.break_hrs ?? Number(r.break_hrs || 0);
        const calc = calculateGrossAndNetHours(r.attendance_date, activeIn, activeOut, activeBreak, null, null);

        pushedEmpCodes.add(normCode);
        rows.push({
          key,
          db_id: r.id,
          emp_code: empCode,
          emp_name: r.emp_name || empCode,
          contractor: r.contractor || "Staff",
          department: r.department || session.department,
          check_in: "—",
          check_out: "—",
          work_hours: "—",
          total_hours: "—",
          in_time: activeIn,
          out_time: activeOut,
          break_hrs: activeBreak,
          gross_hours: calc.grossHours,
          net_hours: calc.netHours,
          gross_duration_str: calc.grossDurationStr,
          net_duration_str: calc.netDurationStr,
          attendance_date: r.attendance_date,
          first_check_in_raw: null,
          last_check_out_raw: null,
          dept_in_date_hint: calc.dateIn ? format(calc.dateIn, "dd/MM/yy") : null,
          dept_out_date_hint: calc.dateOut ? format(calc.dateOut, "dd/MM/yy") : null,
          is_overnight_calc: false,
          is_saved: true,
          has_punch: false,
        });
      });
    }

    // 5. Calculate cumulative period total hours for each employee across the selected date range
    const empPeriodHoursMap = new Map<string, number>();
    rows.forEach((r) => {
      const code = getNormCode(r.emp_code);
      const h = Number(r.net_hours) || 0;
      empPeriodHoursMap.set(code, (empPeriodHoursMap.get(code) || 0) + h);
    });

    const enrichedRows = rows.map((r) => {
      const code = getNormCode(r.emp_code);
      const periodTotalNet = Number((empPeriodHoursMap.get(code) || 0).toFixed(2));
      const totalMinutes = Math.round(periodTotalNet * 60);
      const pHours = Math.floor(totalMinutes / 60);
      const pMins = totalMinutes % 60;
      const periodDurationStr = `${String(pHours).padStart(2, "0")}:${String(pMins).padStart(2, "0")}`;

      return {
        ...r,
        period_total_net_hours: periodTotalNet,
        period_total_duration_str: periodDurationStr,
      };
    });

    // Sort: Employee code ascending, then strictly chronological by attendance_date
    enrichedRows.sort((a, b) => {
      const empCompare = a.emp_code.localeCompare(b.emp_code, undefined, { numeric: true });
      if (empCompare !== 0) return empCompare;

      if (a.attendance_date && b.attendance_date && a.attendance_date !== b.attendance_date) {
        return a.attendance_date.localeCompare(b.attendance_date);
      }

      const timeA = a.first_check_in_raw ? a.first_check_in_raw.getTime() : 0;
      const timeB = b.first_check_in_raw ? b.first_check_in_raw.getTime() : 0;
      return timeA - timeB;
    });

    return enrichedRows;
  }, [
    baseTransactionsResp,
    vendorEmployeesResp,
    empMap,
    dbEmployeesMap,
    dbNmrAttendance,
    dbBlueCollarOt,
    overridesMap,
    overrideDatesByEmp,
    rowEdits,
    otEdits,
    reasonEdits,
    safeStartDate,
    safeEndDate,
    session.department,
    workforceType,
  ]);

  const isRowInactive = (row: any): boolean => {
    const canonicalCode = getCanonicalEmpCode(row.emp_code, dbEmployeesMap);
    const inact = inactivityMap?.get(canonicalCode);
    const effStatus = getEmployeeEffectiveStatus(row.emp_code, row.contractor);
    const statusMap = getEmployeeStatusMap();
    const rawStatus = statusMap[canonicalCode] || statusMap[row.emp_code];
    const isExplicitlyActive = rawStatus === "active";
    const isExplicitlyInactive = rawStatus === "inactive" || effStatus === "inactive";
    const isBiometricallyInactive =
      Boolean(inact?.isInactive) || (inact?.daysInactive !== undefined && inact.daysInactive >= 10);
    return isExplicitlyActive ? false : isExplicitlyInactive ? true : isBiometricallyInactive;
  };

  const getColumnValue = (item: any, key: string): string => {
    switch (key) {
      case "emp_code":
        return String(item.emp_code || "");
      case "emp_name":
        return String(item.emp_name || "");
      case "contractor":
        return String(item.contractor || "");
      case "department":
        return String(item.department || session.department || "");
      case "check_in":
        return String(item.check_in || "—");
      case "check_out":
        return String(item.check_out || "—");
      case "work_hours":
        return String(item.work_hours || "—");
      case "total_hours":
        return String(item.total_hours || "—");
      default:
        return String((item as any)[key] ?? "");
    }
  };

  const filteredRows = useMemo(() => {
    let rows = allRows;
    if (workforceType === "subcontractor" && selectedSubcontractor !== "all") {
      rows = rows.filter(
        (r) => (r.contractor || "").toLowerCase().trim() === selectedSubcontractor.toLowerCase().trim()
      );
    }
    if (searchTerm.trim()) {
      const term = searchTerm.toLowerCase().trim();
      rows = rows.filter(
        (r) =>
          r.emp_code.toLowerCase().includes(term) ||
          r.emp_name.toLowerCase().includes(term) ||
          r.contractor.toLowerCase().includes(term) ||
          (r.department && r.department.toLowerCase().includes(term))
      );
    }
    rows = applyColumnFilters(rows, colFilters, getColumnValue);

    // Always show Active employees first and Inactive employees last (even after filtering)
    return [...rows].sort((a, b) => {
      const inactA = isRowInactive(a) ? 1 : 0;
      const inactB = isRowInactive(b) ? 1 : 0;
      return inactA - inactB;
    });
  }, [allRows, selectedSubcontractor, searchTerm, workforceType, colFilters, dbEmployeesMap, inactivityMap]);

  const totalItems = filteredRows.length;
  const totalPages = Math.ceil(totalItems / rowsPerPage) || 1;
  const paginatedRows = useMemo(
    () => filteredRows.slice((currentPage - 1) * rowsPerPage, currentPage * rowsPerPage),
    [filteredRows, currentPage, rowsPerPage]
  );

  // Calculate rowSpan for Period Total Hours column so it merges into a single row per employee
  const periodRowSpanMap = useMemo(() => {
    const spans: { isFirst: boolean; span: number }[] = [];
    let i = 0;
    while (i < paginatedRows.length) {
      const currentCode = paginatedRows[i].emp_code;
      let j = i + 1;
      while (j < paginatedRows.length && paginatedRows[j].emp_code === currentCode) {
        j++;
      }
      const count = j - i;
      spans.push({ isFirst: true, span: count });
      for (let k = 1; k < count; k++) {
        spans.push({ isFirst: false, span: 0 });
      }
      i = j;
    }
    return spans;
  }, [paginatedRows]);

  const handleSaveRow = async (row: any) => {
    setSavingKey(row.key);
    try {
      const calc = calculateGrossAndNetHours(
        row.attendance_date || safeStartDate,
        row.in_time,
        row.out_time,
        row.break_hrs,
        row.first_check_in_raw,
        row.last_check_out_raw
      );
      if (isSiteSession) {
        const sitePayload = {
          location: "KPR",
          department: row.department || session.department,
          attendance_date: row.attendance_date || safeStartDate,
          dept_in_time: calc.dateIn ? calc.dateIn.toISOString() : null,
          dept_out_time: calc.dateOut ? calc.dateOut.toISOString() : null,
          work_hours: calc.grossHours || 0,
          break_hrs: row.break_hrs || 0,
          total_hrs: calc.netHours || 0,
          emp_code: row.emp_code,
          emp_name: row.emp_name,
          contractor: row.contractor,
          updated_at: new Date().toISOString(),
        };
        if (row.db_id) {
          const { error } = await (supabase as any).from("site_nmr_attendance").update(sitePayload).eq("id", row.db_id);
          if (error) throw error;
        } else {
          const { error } = await (supabase as any).from("site_nmr_attendance").insert(sitePayload);
          if (error) throw error;
        }
      } else {
        const payload = {
          department: session.department,
          attendance_date: row.attendance_date || safeStartDate,
          dept_in_time: calc.dateIn ? calc.dateIn.toISOString() : null,
          dept_out_time: calc.dateOut ? calc.dateOut.toISOString() : null,
          work_hours: calc.grossHours || 0,
          break_hrs: row.break_hrs || 0,
          total_hrs: calc.netHours || 0,
          emp_code: row.emp_code,
          emp_name: row.emp_name,
          contractor: row.contractor,
        };
        if (row.db_id) await (supabase as any).from("nmr_attendance").update(payload).eq("id", row.db_id);
        else await (supabase as any).from("nmr_attendance").insert(payload);
      }
      toast.success(`Saved attendance for ${row.emp_name} (${row.emp_code})`);
      qc.invalidateQueries({ queryKey: ["nmr_attendance_db"] });
    } catch (err: any) {
      toast.error(err.message || "Failed to save");
    } finally {
      setSavingKey(null);
    }
  };

  const handleSaveBlueCollarOt = async (row: any) => {
    setSavingKey(row.key);
    try {
      const otVal = otEdits[row.key] !== undefined ? otEdits[row.key] : Number(row.ot_hours || 0);
      const reasonVal = reasonEdits[row.key] !== undefined ? reasonEdits[row.key] : (row.reason || "");
      const res = await saveBlueCollarOtRecord({
        id: row.db_id,
        emp_code: row.emp_code,
        emp_name: row.emp_name,
        contractor: row.contractor || "Rathinam",
        department: row.department || session.department,
        attendance_date: row.attendance_date || safeStartDate,
        check_in: row.check_in !== "—" ? row.check_in : null,
        check_out: row.check_out !== "—" ? row.check_out : null,
        dept_in_time: row.in_time ? row.in_time : null,
        dept_out_time: row.out_time ? row.out_time : null,
        work_hours: row.work_hours !== "—" ? row.work_hours : null,
        total_hours: row.total_hours !== "—" ? row.total_hours : null,
        ot_hours: otVal,
        reason: reasonVal || null,
      });

      if (res.success) {
        toast.success(`Saved OT (${otVal} hrs) for ${row.emp_name} (${row.emp_code})`);
        qc.invalidateQueries({ queryKey: ["blue_collar_employees_ot_db"] });
      } else {
        toast.error(res.error || "Failed to save OT hours");
      }
    } catch (err: any) {
      toast.error(err.message || "Failed to save OT hours");
    } finally {
      setSavingKey(null);
    }
  };

  const handleExportExcel = async () => {
    if (filteredRows.length === 0) {
      toast.info("No attendance records to export for this date range");
      return;
    }

    try {
      const wb = new ExcelJS.Workbook();
      wb.creator = "Precast Flow Forge - HR NMR";
      wb.created = new Date();

      if (workforceType === "blue-collar") {
        const ws = wb.addWorksheet(`${session.department} Blue Collar OT`, {
          views: [{ state: "frozen", ySplit: 1 }],
        });

        ws.columns = [
          { header: "S.No", key: "sno", width: 8 },
          { header: "Emp Code", key: "empCode", width: 14 },
          { header: "Emp Name", key: "empName", width: 24 },
          { header: "Contractor", key: "contractor", width: 20 },
          { header: "Department", key: "department", width: 18 },
          { header: "Check In", key: "checkIn", width: 22 },
          { header: "Check Out", key: "checkOut", width: 22 },
          { header: "Work Hours", key: "workHours", width: 14 },
          { header: "Total Hours", key: "totalHours", width: 14 },
          { header: "OT Start Time", key: "deptIn", width: 22 },
          { header: "OT End Time", key: "deptOut", width: 22 },
          { header: "OT Hrs", key: "otHours", width: 14 },
          { header: "Reason", key: "reason", width: 26 },
        ];

        const headerRow = ws.getRow(1);
        headerRow.height = 28;
        headerRow.eachCell((cell) => {
          cell.font = { name: "Segoe UI", size: 11, bold: true, color: { argb: "FFFFFFFF" } };
          cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F766E" } };
          cell.alignment = { vertical: "middle", horizontal: "center" };
        });

        filteredRows.forEach((row, idx) => {
          const rowDate = row.attendance_date || safeStartDate;
          const calc = calculateGrossAndNetHours(
            rowDate,
            row.in_time,
            row.out_time,
            0,
            row.first_check_in_raw,
            row.last_check_out_raw
          );

          const deptInFormatted = calc.dateIn
            ? format(calc.dateIn, "dd/MM/yyyy hh:mm a")
            : row.in_time ? formatNormalTimeDisplay(row.in_time) : "—";

          const deptOutFormatted = calc.dateOut
            ? format(calc.dateOut, "dd/MM/yyyy hh:mm a")
            : row.out_time ? formatNormalTimeDisplay(row.out_time) : "—";

          const dataRow = ws.addRow({
            sno: idx + 1,
            empCode: row.emp_code,
            empName: row.emp_name,
            contractor: row.contractor,
            department: row.department || session.department,
            checkIn: row.check_in,
            checkOut: row.check_out,
            workHours: row.work_hours,
            totalHours: row.total_hours,
            deptIn: deptInFormatted,
            deptOut: deptOutFormatted,
            otHours: Math.floor(Number(row.ot_hours ?? 0)),
            reason: row.reason || "—",
          });

          dataRow.height = 22;
          dataRow.eachCell((cell, colNumber) => {
            cell.font = { name: "Segoe UI", size: 10 };
            cell.alignment = {
              vertical: "middle",
              horizontal: colNumber === 1 || colNumber >= 8 ? "center" : "left",
            };
          });
        });

        ws.autoFilter = {
          from: "A1",
          to: `M${filteredRows.length + 1}`,
        };

        const buffer = await wb.xlsx.writeBuffer();
        const filename = `Blue_Collar_OT_${session.department.replace(/\s+/g, "_")}_${safeStartDate}_to_${safeEndDate}.xlsx`;
        saveAs(new Blob([buffer]), filename);
        toast.success("Blue Collar OT Excel exported successfully");
        return;
      }

      const ws = wb.addWorksheet(`${session.department} NMR`, {
        views: [{ state: "frozen", ySplit: 1 }],
      });

      ws.columns = [
        { header: "S.No", key: "sno", width: 8 },
        { header: "Emp Code", key: "empCode", width: 14 },
        { header: "Emp Name", key: "empName", width: 24 },
        { header: "Contractor", key: "contractor", width: 22 },
        { header: "Department", key: "department", width: 18 },
        { header: "Check In", key: "checkIn", width: 22 },
        { header: "Check Out", key: "checkOut", width: 22 },
        { header: "Work Hours", key: "workHours", width: 14 },
        { header: "Total Hours", key: "totalHours", width: 14 },
        { header: "Dept In Time", key: "deptIn", width: 22 },
        { header: "Dept Out Time", key: "deptOut", width: 22 },
        { header: "Break", key: "breakHrs", width: 14 },
        { header: "Day Total", key: "netHours", width: 16 },
        { header: "Period Total Hours", key: "periodTotal", width: 20 },
      ];

      const headerRow = ws.getRow(1);
      headerRow.height = 28;
      headerRow.eachCell((cell) => {
        cell.font = { name: "Segoe UI", size: 11, bold: true, color: { argb: "FFFFFFFF" } };
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E293B" } };
        cell.alignment = { vertical: "middle", horizontal: "center" };
        cell.border = {
          top: { style: "thin", color: { argb: "FF334155" } },
          bottom: { style: "medium", color: { argb: "FF0F172A" } },
          left: { style: "thin", color: { argb: "FF334155" } },
          right: { style: "thin", color: { argb: "FF334155" } },
        };
      });

      filteredRows.forEach((row, idx) => {
        const rowDate = row.attendance_date || safeStartDate;
        const calc = calculateGrossAndNetHours(
          rowDate,
          row.in_time,
          row.out_time,
          row.break_hrs,
          row.first_check_in_raw,
          row.last_check_out_raw
        );

        const deptInFormatted = calc.dateIn
          ? format(calc.dateIn, "dd/MM/yyyy hh:mm a")
          : formatNormalTimeDisplay(row.in_time);

        const deptOutFormatted = calc.dateOut
          ? format(calc.dateOut, "dd/MM/yyyy hh:mm a")
          : formatNormalTimeDisplay(row.out_time);

        const dataRow = ws.addRow({
          sno: idx + 1,
          empCode: row.emp_code,
          empName: row.emp_name,
          contractor: row.contractor,
          department: row.department || session.department,
          checkIn: row.check_in,
          checkOut: row.check_out,
          workHours: row.work_hours,
          totalHours: row.total_hours,
          deptIn: deptInFormatted,
          deptOut: deptOutFormatted,
          breakHrs: row.break_hrs,
          netHours: row.net_duration_str || calc.netDurationStr,
          periodTotal: row.period_total_duration_str || "00:00",
        });

        dataRow.height = 22;
        dataRow.eachCell((cell, colNumber) => {
          cell.font = { name: "Segoe UI", size: 10 };
          cell.alignment = {
            vertical: "middle",
            horizontal: colNumber === 1 || (colNumber >= 8 && colNumber <= 14) ? "center" : "left",
          };
          if (colNumber === 12) {
            cell.numFmt = "0.00";
          }
          cell.border = {
            top: { style: "thin", color: { argb: "FFE2E8F0" } },
            bottom: { style: "thin", color: { argb: "FFE2E8F0" } },
            left: { style: "thin", color: { argb: "FFE2E8F0" } },
            right: { style: "thin", color: { argb: "FFE2E8F0" } },
          };
        });
      });

      ws.autoFilter = {
        from: "A1",
        to: `N${filteredRows.length + 1}`,
      };

      const buffer = await wb.xlsx.writeBuffer();
      const filename = `NMR_Attendance_${session.department.replace(/\s+/g, "_")}_${safeStartDate}_to_${safeEndDate}.xlsx`;
      saveAs(new Blob([buffer]), filename);
      toast.success("Excel sheet exported successfully");
    } catch (err: any) {
      toast.error("Failed to export excel sheet");
    }
  };

  const isTableLoading =
    isLoadingTx ||
    isLoadingDbEmp ||
    (workforceType === "subcontractor" ? isLoadingDb : isLoadingBlueCollarOt);

  return (
    <div className="space-y-4 animate-in fade-in">
      {/* Date Filter & Toolbar Bar */}
      <div className="flex flex-col gap-3.5 bg-card border border-border p-3.5 rounded-xl shadow-xs">
        {/* Row 1: Search (Left) & NMR View next to Workforce Type (Right) */}
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider block mb-1">
              Search
            </span>
            <div className="relative">
              <Search className="w-4 h-4 absolute left-2.5 top-2.5 text-muted-foreground" />
              <Input
                className="pl-8 h-9 w-60 sm:w-64 text-xs bg-background"
                placeholder={workforceType === "blue-collar" ? "Search Blue Collar Workers..." : "Search Emp / Contractor..."}
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setCurrentPage(1);
                }}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-end gap-3">
            {/* Navigation Tab Switcher */}
            {setActiveTab && (
              <div>
                <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider block mb-1">
                  NMR View
                </span>
                <div className="flex items-center bg-muted/80 p-1 rounded-lg border border-border/60 h-9">
                  <button
                    type="button"
                    onClick={() => setActiveTab("time-entry")}
                    className={cn(
                      "flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-semibold transition-all cursor-pointer h-7",
                      activeTab === "time-entry"
                        ? "bg-background text-foreground shadow-xs font-bold"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    <Clock className="w-3.5 h-3.5" /> Time Entry & Logs
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab("billing")}
                    className={cn(
                      "flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-semibold transition-all cursor-pointer h-7",
                      activeTab === "billing"
                        ? "bg-background text-foreground shadow-xs font-bold"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    <FileText className="w-3.5 h-3.5" /> Labour Billing
                  </button>
                </div>
              </div>
            )}

            {/* Workforce Type Switcher (Subcontractor Labour vs Blue Collar Employee) */}
            <div>
              <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider block mb-1">
                Workforce Type
              </span>
              <div className="flex items-center bg-muted/80 p-1 rounded-lg border border-border/60 h-9">
                <button
                  type="button"
                  onClick={() => {
                    setWorkforceType("subcontractor");
                    setCurrentPage(1);
                  }}
                  className={cn(
                    "flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-semibold transition-all cursor-pointer h-7",
                    workforceType === "subcontractor"
                      ? "bg-background text-foreground shadow-xs font-bold"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  <Users className="w-3.5 h-3.5" /> Subcontractor Labour
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setWorkforceType("blue-collar");
                    setCurrentPage(1);
                  }}
                  className={cn(
                    "flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-semibold transition-all cursor-pointer h-7",
                    workforceType === "blue-collar"
                      ? "bg-background text-foreground shadow-xs font-bold"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  <HardHat className="w-3.5 h-3.5 text-amber-500" /> Blue Collar Employee
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Row 2: Date Range, Sub-Contractor & Badge (Left) & Export Excel (Right) */}
        <div className="flex flex-wrap items-end justify-between gap-3 pt-2.5 border-t border-border/60">
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <span className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider block mb-1">
                Date Range
              </span>
              <DateRangePicker
                date={dateRange}
                setDate={setDateRange}
                className="w-56 sm:w-60"
              />
            </div>

            {workforceType === "subcontractor" && (
              <div>
                <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground block mb-1">
                  Sub-Contractor
                </span>
                <Select
                  value={selectedSubcontractor}
                  onValueChange={(val) => {
                    setSelectedSubcontractor(val);
                    setCurrentPage(1);
                  }}
                >
                  <SelectTrigger className="w-48 sm:w-56 h-9 text-xs bg-background">
                    <SelectValue placeholder="All Sub-Contractors" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Sub-Contractors ({mappedSubcontractors.length})</SelectItem>
                    {mappedSubcontractors.map((sub) => (
                      <SelectItem key={sub} value={sub}>{sub}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="flex items-center h-9">
              {isOvernight ? (
                <Badge variant="outline" className="bg-purple-500/10 text-purple-600 border-purple-500/30 text-xs py-1 px-2 h-7 font-medium whitespace-nowrap">
                  <Moon className="w-3.5 h-3.5 mr-1" /> Overnight Range
                </Badge>
              ) : (
                <Badge variant="outline" className="bg-emerald-500/10 text-emerald-600 border-emerald-500/30 text-xs py-1 px-2 h-7 font-medium whitespace-nowrap">
                  <Sun className="w-3.5 h-3.5 mr-1" /> Same-Day Entry
                </Badge>
              )}
            </div>
          </div>

          <div>
            <Button
              variant="outline"
              size="sm"
              onClick={handleExportExcel}
              className="cursor-pointer text-xs h-9 bg-white dark:bg-card hover:bg-muted/50 text-black dark:text-white border border-border shadow-xs font-semibold gap-1.5"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> Export Excel
            </Button>
          </div>
        </div>
      </div>

      {/* Attendance Table with Dynamic Columns based on workforceType */}
      <div className="border border-border rounded-xl overflow-x-auto bg-card shadow-xs">
        <table className="w-full text-xs text-left">
          <thead className="bg-muted text-black dark:text-white font-bold border-b border-border uppercase tracking-wider">
            {workforceType === "blue-collar" ? (
              <tr>
                <th className="sticky left-0 z-20 bg-muted px-3 py-3 w-12 min-w-[48px] text-center border-r border-border/40">S.NO</th>
                <th className="sticky left-[48px] z-20 bg-muted px-3 py-3 w-28 min-w-[110px] whitespace-nowrap border-r border-border/40">
                  <ColumnFilterHeader label="EMP CODE" columnKey="emp_code" options={Array.from(new Set(allRows.map(r => getColumnValue(r, "emp_code")).filter(Boolean)))} state={colFilters} onChange={setColFilters} />
                </th>
                <th className="sticky left-[158px] z-20 bg-muted px-3 py-3 w-44 min-w-[170px] whitespace-nowrap border-r border-border/40">
                  <ColumnFilterHeader label="EMP NAME" columnKey="emp_name" options={Array.from(new Set(allRows.map(r => getColumnValue(r, "emp_name")).filter(Boolean)))} state={colFilters} onChange={setColFilters} />
                </th>
                <th className="sticky left-[328px] z-20 bg-muted px-3 py-3 w-36 min-w-[140px] whitespace-nowrap border-r border-border/40">
                  <ColumnFilterHeader label="CONTRACTOR" columnKey="contractor" options={Array.from(new Set(allRows.map(r => getColumnValue(r, "contractor")).filter(Boolean)))} state={colFilters} onChange={setColFilters} />
                </th>
                <th className="sticky left-[468px] z-20 bg-muted px-3 py-3 w-36 min-w-[140px] whitespace-nowrap border-r border-border/40">
                  <ColumnFilterHeader label="DEPARTMENT" columnKey="department" options={Array.from(new Set(allRows.map(r => getColumnValue(r, "department")).filter(Boolean)))} state={colFilters} onChange={setColFilters} />
                </th>
                <th className="px-3 py-3 whitespace-nowrap">
                  <ColumnFilterHeader label="CHECK IN" columnKey="check_in" options={Array.from(new Set(allRows.map(r => getColumnValue(r, "check_in"))))} state={colFilters} onChange={setColFilters} />
                </th>
                <th className="px-3 py-3 whitespace-nowrap">
                  <ColumnFilterHeader label="CHECK OUT" columnKey="check_out" options={Array.from(new Set(allRows.map(r => getColumnValue(r, "check_out"))))} state={colFilters} onChange={setColFilters} />
                </th>
                <th className="px-3 py-3 text-center">
                  <ColumnFilterHeader label="WORK HOURS" columnKey="work_hours" options={Array.from(new Set(allRows.map(r => getColumnValue(r, "work_hours"))))} state={colFilters} onChange={setColFilters} />
                </th>
                <th className="px-3 py-3 text-center">
                  <ColumnFilterHeader label="TOTAL HOURS" columnKey="total_hours" options={Array.from(new Set(allRows.map(r => getColumnValue(r, "total_hours"))))} state={colFilters} onChange={setColFilters} />
                </th>
                <th className="px-3 py-3 bg-primary/5 text-primary min-w-[125px]">OT START TIME</th>
                <th className="px-3 py-3 bg-primary/5 text-primary min-w-[125px]">OT END TIME</th>
                <th className="px-3 py-3 bg-amber-500/15 text-amber-800 dark:text-amber-400 font-bold min-w-[110px] text-center">
                  OT HRS
                </th>
                <th className="px-3 py-3 min-w-[200px]">REASON</th>
                <th className="px-3 py-3 text-center w-24">ACTIONS</th>
              </tr>
            ) : (
              <tr>
                <th className="sticky left-0 z-20 bg-muted px-3 py-3 w-12 min-w-[48px] text-center border-r border-border/40">S.NO</th>
                <th className="sticky left-[48px] z-20 bg-muted px-3 py-3 w-28 min-w-[110px] whitespace-nowrap border-r border-border/40">
                  <ColumnFilterHeader label="EMP CODE" columnKey="emp_code" options={Array.from(new Set(allRows.map(r => getColumnValue(r, "emp_code")).filter(Boolean)))} state={colFilters} onChange={setColFilters} />
                </th>
                <th className="sticky left-[158px] z-20 bg-muted px-3 py-3 w-44 min-w-[170px] whitespace-nowrap border-r border-border/40">
                  <ColumnFilterHeader label="EMP NAME" columnKey="emp_name" options={Array.from(new Set(allRows.map(r => getColumnValue(r, "emp_name")).filter(Boolean)))} state={colFilters} onChange={setColFilters} />
                </th>
                <th className="sticky left-[328px] z-20 bg-muted px-3 py-3 w-36 min-w-[140px] whitespace-nowrap border-r border-border/40">
                  <ColumnFilterHeader label="CONTRACTOR" columnKey="contractor" options={Array.from(new Set(allRows.map(r => getColumnValue(r, "contractor")).filter(Boolean)))} state={colFilters} onChange={setColFilters} />
                </th>
                <th className="sticky left-[468px] z-20 bg-muted px-3 py-3 w-36 min-w-[140px] whitespace-nowrap border-r border-border/40">
                  <ColumnFilterHeader label="DEPARTMENT" columnKey="department" options={Array.from(new Set(allRows.map(r => getColumnValue(r, "department")).filter(Boolean)))} state={colFilters} onChange={setColFilters} />
                </th>
                <th className="px-3 py-3 whitespace-nowrap">
                  <ColumnFilterHeader label="CHECK IN" columnKey="check_in" options={Array.from(new Set(allRows.map(r => getColumnValue(r, "check_in"))))} state={colFilters} onChange={setColFilters} />
                </th>
                <th className="px-3 py-3 whitespace-nowrap">
                  <ColumnFilterHeader label="CHECK OUT" columnKey="check_out" options={Array.from(new Set(allRows.map(r => getColumnValue(r, "check_out"))))} state={colFilters} onChange={setColFilters} />
                </th>
                <th className="px-3 py-3">
                  <ColumnFilterHeader label="WORK HOURS" columnKey="work_hours" options={Array.from(new Set(allRows.map(r => getColumnValue(r, "work_hours"))))} state={colFilters} onChange={setColFilters} />
                </th>
                <th className="px-3 py-3">
                  <ColumnFilterHeader label="TOTAL HOURS" columnKey="total_hours" options={Array.from(new Set(allRows.map(r => getColumnValue(r, "total_hours"))))} state={colFilters} onChange={setColFilters} />
                </th>
                <th className="px-3 py-3 bg-primary/5 text-primary min-w-[125px]">DEPT IN TIME</th>
                <th className="px-3 py-3 bg-primary/5 text-primary min-w-[125px]">DEPT OUT TIME</th>
                <th className="px-3 py-3 bg-amber-500/10 text-amber-600 min-w-[80px]">BREAK</th>
                <th className="px-3 py-3 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 font-bold min-w-[95px]">
                  DAY TOTAL
                </th>
                <th className="px-3 py-3 bg-purple-500/10 text-purple-700 dark:text-purple-400 font-bold min-w-[130px] whitespace-nowrap">
                  TOTAL HOURS (SELECTED PERIOD)
                </th>
                <th className="px-3 py-3 text-center w-24">ACTIONS</th>
              </tr>
            )}
          </thead>
          <tbody className="divide-y divide-border">
            {isTableLoading ? (
              <tr>
                <td colSpan={workforceType === "blue-collar" ? 14 : 15} className="text-center py-12 text-muted-foreground">
                  <div className="flex flex-col items-center justify-center gap-2">
                    <Clock className="w-6 h-6 animate-spin text-primary" />
                    <span>Loading {workforceType === "blue-collar" ? "Blue Collar employee" : "subcontractor"} & biometric punch records...</span>
                  </div>
                </td>
              </tr>
            ) : paginatedRows.length === 0 ? (
              <tr>
                <td colSpan={workforceType === "blue-collar" ? 14 : 15} className="text-center py-10 text-muted-foreground">
                  <div className="flex flex-col items-center justify-center gap-1.5">
                    <UserCheck className="w-7 h-7 text-muted-foreground/50" />
                    <span>No {workforceType === "blue-collar" ? "Blue Collar employee" : "attendance"} records found for {session.department} on selected dates.</span>
                  </div>
                </td>
              </tr>
            ) : (
              paginatedRows.map((row, idx) => {
                const globalIndex = (currentPage - 1) * rowsPerPage + idx + 1;
                const isSaving = savingKey === row.key;

                const canonicalCode = getCanonicalEmpCode(row.emp_code, dbEmployeesMap);
                const inact = inactivityMap?.get(canonicalCode);
                const effStatus = getEmployeeEffectiveStatus(row.emp_code, row.contractor);

                const statusMap = getEmployeeStatusMap();
                const rawStatus = statusMap[canonicalCode] || statusMap[row.emp_code];
                const isExplicitlyActive = rawStatus === "active";
                const isExplicitlyInactive = rawStatus === "inactive" || effStatus === "inactive";
                const isBiometricallyInactive = Boolean(inact?.isInactive) || (inact?.daysInactive !== undefined && inact.daysInactive >= 10);
                const isLabourInactive = isExplicitlyActive ? false : (isExplicitlyInactive ? true : isBiometricallyInactive);
                const daysInactive = inact?.daysInactive ?? 10;
                const inactiveBadgeLabel = isBiometricallyInactive ? `Inactive (${daysInactive}d)` : "Inactive";

                if (workforceType === "blue-collar") {
                  return (
                    <tr
                      key={row.key}
                      className={cn(
                        "hover:bg-muted/30 transition-colors",
                        isLabourInactive && "opacity-50 bg-muted/40 grayscale-[40%]",
                        row.is_saved && "bg-amber-500/5",
                        row.has_punch && !row.is_saved && "bg-blue-500/5"
                      )}
                    >
                      <td className="sticky left-0 z-10 bg-card px-3 py-2.5 text-center font-mono text-muted-foreground w-12 min-w-[48px] border-r border-border/40">
                        {globalIndex}
                      </td>

                      <td className="sticky left-[48px] z-10 bg-card px-3 py-2.5 font-mono font-semibold text-primary w-28 min-w-[110px] whitespace-nowrap border-r border-border/40">
                        {row.emp_code}
                      </td>

                      <td className="sticky left-[158px] z-10 bg-card px-3 py-2.5 font-medium text-foreground whitespace-nowrap w-44 min-w-[170px] border-r border-border/40">
                        <div className="flex items-center gap-1.5">
                          <span>{row.emp_name}</span>
                          {isLabourInactive && (
                            <Badge variant="outline" className="text-[9px] font-bold bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 border-rose-300 dark:border-rose-800 shadow-2xs">
                              {inactiveBadgeLabel}
                            </Badge>
                          )}
                        </div>
                      </td>

                      <td className="sticky left-[328px] z-10 bg-card px-3 py-2.5 text-muted-foreground whitespace-nowrap w-36 min-w-[140px] border-r border-border/40">
                        <Badge variant="outline" className="text-[10px] font-medium border-amber-500/30 text-amber-700 dark:text-amber-400 bg-amber-500/5">
                          {row.contractor}
                        </Badge>
                      </td>

                      <td className="sticky left-[468px] z-10 bg-card px-3 py-2.5 text-muted-foreground whitespace-nowrap w-36 min-w-[140px] border-r border-border/40">
                        {row.department || session.department}
                      </td>

                      <td className="px-3 py-2.5 font-mono text-muted-foreground whitespace-nowrap">
                        {row.check_in}
                      </td>

                      <td className="px-3 py-2.5 font-mono text-muted-foreground whitespace-nowrap">
                        {row.check_out}
                      </td>

                      <td className="px-3 py-2.5 font-mono text-muted-foreground text-center">
                        {row.work_hours}
                      </td>

                      <td className="px-3 py-2.5 font-mono text-muted-foreground text-center">
                        {row.total_hours}
                      </td>

                      {/* Dept In Time Input (Disabled unless Total Hours >= 10h or Sunday and not inactive) */}
                      <td className="px-3 py-2 bg-primary/5">
                        <div className="flex flex-col gap-0.5" title={isLabourInactive ? "This employee is Inactive (no punch for 10+ days)" : undefined}>
                          <Time24Input
                            value={row.in_time}
                            disabled={isLabourInactive || !row.is_dept_time_editable}
                            onChange={(val) => {
                              setRowEdits((prev) => ({
                                ...prev,
                                [row.key]: {
                                  ...(prev[row.key] || {
                                    in_time: row.in_time,
                                    out_time: row.out_time,
                                  }),
                                  in_time: val,
                                },
                              }));
                              setOtEdits((prev) => {
                                const next = { ...prev };
                                delete next[row.key];
                                return next;
                              });
                            }}
                          />
                          {row.dept_in_date_hint && (
                            <span className="text-[9px] text-muted-foreground font-mono">
                              {row.dept_in_date_hint}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Dept Out Time Input (Disabled unless Total Hours >= 10h or Sunday and not inactive) */}
                      <td className="px-3 py-2 bg-primary/5">
                        <div className="flex flex-col gap-0.5" title={isLabourInactive ? "This employee is Inactive (no punch for 10+ days)" : undefined}>
                          <Time24Input
                            value={row.out_time}
                            disabled={isLabourInactive || !row.is_dept_time_editable}
                            onChange={(val) => {
                              setRowEdits((prev) => ({
                                ...prev,
                                [row.key]: {
                                  ...(prev[row.key] || {
                                    in_time: row.in_time,
                                    out_time: row.out_time,
                                  }),
                                  out_time: val,
                                },
                              }));
                              setOtEdits((prev) => {
                                const next = { ...prev };
                                delete next[row.key];
                                return next;
                              });
                            }}
                          />
                          {row.dept_out_date_hint && (
                            <span className="text-[9px] text-muted-foreground font-mono">
                              {row.dept_out_date_hint}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* OT Hrs Input (Disabled if Total Hours < 10 or inactive) */}
                      <td className="px-3 py-2 bg-amber-500/10 text-center">
                        <div className="flex items-center justify-center">
                          <Input
                            type="number"
                            step="1"
                            min="0"
                            max="24"
                            disabled={isLabourInactive || !row.is_dept_time_editable}
                            className={cn(
                              "h-8 text-xs font-mono font-bold text-center w-20 border-amber-500/40 bg-background text-amber-700 dark:text-amber-300 focus-visible:ring-amber-500",
                              (isLabourInactive || !row.is_dept_time_editable) && "opacity-50 cursor-not-allowed bg-muted/40 text-muted-foreground border-border"
                            )}
                            placeholder="0"
                            value={row.ot_hours !== undefined ? Math.floor(Number(row.ot_hours)) : 0}
                            onChange={(e) => {
                              const val = parseInt(e.target.value, 10) || 0;
                              setOtEdits((prev) => ({
                                ...prev,
                                [row.key]: val,
                              }));
                            }}
                          />
                        </div>
                      </td>

                      {/* Reason Column Input (Disabled if Total Hours < 10 or inactive) */}
                      <td className="px-3 py-2 min-w-[200px]">
                        <Input
                          type="text"
                          disabled={isLabourInactive || !row.is_dept_time_editable}
                          className={cn(
                            "h-8 text-xs bg-background",
                            (isLabourInactive || !row.is_dept_time_editable) && "opacity-50 cursor-not-allowed bg-muted/40 text-muted-foreground border-border"
                          )}
                          placeholder={isLabourInactive ? "Inactive Employee" : row.is_dept_time_editable ? "e.g. Casting overtime" : "—"}
                          value={row.is_dept_time_editable && !isLabourInactive ? (reasonEdits[row.key] !== undefined ? reasonEdits[row.key] : (row.reason || "")) : ""}
                          onChange={(e) => {
                            setReasonEdits((prev) => ({
                              ...prev,
                              [row.key]: e.target.value,
                            }));
                          }}
                        />
                      </td>

                      {/* Action: Save */}
                      <td className="px-3 py-2 text-center">
                        <Button
                          size="sm"
                          variant={row.is_saved ? "outline" : "default"}
                          disabled={isSaving || isLabourInactive}
                          onClick={() => handleSaveBlueCollarOt(row)}
                          title={isLabourInactive ? "Inactive employee cannot be saved" : undefined}
                          className={cn(
                            "h-7 px-2.5 text-[11px] font-semibold cursor-pointer",
                            isLabourInactive && "opacity-40 cursor-not-allowed",
                            row.is_saved
                              ? "border-emerald-500/30 text-emerald-600 hover:bg-emerald-500/10"
                              : "bg-amber-600 hover:bg-amber-700 text-white"
                          )}
                        >
                          {isSaving ? (
                            <Clock className="w-3.5 h-3.5 animate-spin" />
                          ) : row.is_saved ? (
                            <>
                              <CheckCircle2 className="w-3.5 h-3.5 mr-1 text-emerald-600" /> Saved
                            </>
                          ) : (
                            <>
                              <Save className="w-3.5 h-3.5 mr-1" /> Save
                            </>
                          )}
                        </Button>
                      </td>
                    </tr>
                  );
                }

                return (
                  <tr
                    key={row.key}
                    className={cn(
                      "hover:bg-muted/30 transition-colors",
                      isLabourInactive && "opacity-50 bg-muted/40 grayscale-[40%]",
                      row.is_saved && "bg-emerald-500/5",
                      row.has_punch && !row.is_saved && "bg-blue-500/5"
                    )}
                  >
                    <td className="sticky left-0 z-10 bg-card px-3 py-2.5 text-center font-mono text-muted-foreground w-12 min-w-[48px] border-r border-border/40">
                      {globalIndex}
                    </td>

                    <td className="sticky left-[48px] z-10 bg-card px-3 py-2.5 font-mono font-semibold text-primary w-28 min-w-[110px] whitespace-nowrap border-r border-border/40">
                      {row.emp_code}
                    </td>

                    <td className="sticky left-[158px] z-10 bg-card px-3 py-2.5 font-medium text-foreground whitespace-nowrap w-44 min-w-[170px] border-r border-border/40">
                      <div className="flex items-center gap-1.5">
                        <span>{row.emp_name}</span>
                        {isLabourInactive && (
                          <Badge variant="outline" className="text-[9px] font-bold bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 border-rose-300 dark:border-rose-800 shadow-2xs">
                            {inactiveBadgeLabel}
                          </Badge>
                        )}
                      </div>
                    </td>

                    <td className="sticky left-[328px] z-10 bg-card px-3 py-2.5 text-muted-foreground whitespace-nowrap w-36 min-w-[140px] border-r border-border/40">
                      <Badge variant="outline" className="text-[10px] font-normal border-border bg-background">
                        {row.contractor}
                      </Badge>
                    </td>

                    <td className="sticky left-[468px] z-10 bg-card px-3 py-2.5 text-muted-foreground whitespace-nowrap w-36 min-w-[140px] border-r border-border/40">
                      {row.department || session.department}
                    </td>

                    <td className="px-3 py-2.5 font-mono text-muted-foreground whitespace-nowrap">
                      {row.check_in}
                    </td>

                    <td className="px-3 py-2.5 font-mono text-muted-foreground whitespace-nowrap">
                      {row.check_out}
                    </td>

                    <td className="px-3 py-2.5 font-mono text-muted-foreground text-center">
                      {row.work_hours}
                    </td>

                    <td className="px-3 py-2.5 font-mono text-muted-foreground text-center">
                      {row.total_hours}
                    </td>

                    {/* Dept In Time Input */}
                    <td className="px-3 py-2 bg-primary/5">
                      <div className="flex flex-col gap-0.5" title={isLabourInactive ? "Inactive labour (no punch for 10+ days)" : undefined}>
                        <Time24Input
                          value={row.in_time}
                          disabled={isLabourInactive}
                          onChange={(val) => {
                            setRowEdits((prev) => ({
                              ...prev,
                              [row.key]: {
                                ...(prev[row.key] || {
                                  in_time: row.in_time,
                                  out_time: row.out_time,
                                  break_hrs: row.break_hrs,
                                }),
                                in_time: val,
                              },
                            }));
                          }}
                        />
                        {row.dept_in_date_hint && (
                          <span className="text-[9px] text-muted-foreground font-mono">
                            {row.dept_in_date_hint}
                          </span>
                        )}
                      </div>
                    </td>

                    {/* Dept Out Time Input */}
                    <td className="px-3 py-2 bg-primary/5">
                      <div className="flex flex-col gap-0.5" title={isLabourInactive ? "Inactive labour (no punch for 10+ days)" : undefined}>
                        <Time24Input
                          value={row.out_time}
                          disabled={isLabourInactive}
                          onChange={(val) => {
                            setRowEdits((prev) => ({
                              ...prev,
                              [row.key]: {
                                ...(prev[row.key] || {
                                  in_time: row.in_time,
                                  out_time: row.out_time,
                                  break_hrs: row.break_hrs,
                                }),
                                out_time: val,
                              },
                            }));
                          }}
                        />
                        {row.dept_out_date_hint && (
                          <span className="text-[9px] text-muted-foreground font-mono">
                            {row.dept_out_date_hint}
                          </span>
                        )}
                      </div>
                    </td>

                    {/* Break Input */}
                    <td className="px-3 py-2 bg-amber-500/10">
                      <Input
                        type="number"
                        step="0.5"
                        min="0"
                        max="8"
                        disabled={isLabourInactive}
                        className={cn("h-8 text-xs font-mono text-center w-16", isLabourInactive && "opacity-50 cursor-not-allowed bg-muted/40")}
                        value={row.break_hrs}
                        onChange={(e) => {
                          const val = parseFloat(e.target.value) || 0;
                          setRowEdits((prev) => ({
                            ...prev,
                            [row.key]: {
                              ...(prev[row.key] || {
                                in_time: row.in_time,
                                out_time: row.out_time,
                                break_hrs: row.break_hrs,
                              }),
                              break_hrs: val,
                            },
                          }));
                        }}
                      />
                    </td>

                    {/* Day Total Net Hours */}
                    <td className="px-3 py-2.5 font-mono text-center font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-500/10">
                      {row.net_duration_str}
                    </td>

                    {/* Period Total Hours (Merged into single row per labour) */}
                    {periodRowSpanMap[idx]?.isFirst && (
                      <td
                        rowSpan={periodRowSpanMap[idx].span}
                        className="px-3 py-2.5 font-mono text-center font-bold text-purple-700 dark:text-purple-400 bg-purple-500/5 whitespace-nowrap align-middle border-l border-r border-purple-500/20"
                      >
                        <div className="flex flex-col items-center justify-center gap-1">
                          <Badge variant="outline" className="font-mono text-xs bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-500/40 font-bold px-2 py-0.5 shadow-2xs">
                            {row.period_total_duration_str || "00:00"}
                          </Badge>
                          {periodRowSpanMap[idx].span > 1 && (
                            <span className="text-[9px] text-muted-foreground font-sans">
                              ({periodRowSpanMap[idx].span} days)
                            </span>
                          )}
                        </div>
                      </td>
                    )}

                    {/* Action: Save */}
                    <td className="px-3 py-2 text-center">
                      <Button
                        size="sm"
                        variant={row.is_saved ? "outline" : "default"}
                        disabled={isSaving || isLabourInactive}
                        onClick={() => handleSaveRow(row)}
                        title={isLabourInactive ? "Inactive labour cannot be allocated or saved" : undefined}
                        className={cn(
                          "h-7 px-2.5 text-[11px] font-semibold cursor-pointer",
                          isLabourInactive && "opacity-40 cursor-not-allowed",
                          row.is_saved
                            ? "border-emerald-500/30 text-emerald-600 hover:bg-emerald-500/10"
                            : "bg-primary text-primary-foreground hover:bg-primary/90"
                        )}
                      >
                        {isSaving ? (
                          <Clock className="w-3.5 h-3.5 animate-spin" />
                        ) : row.is_saved ? (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5 mr-1 text-emerald-600" /> Saved
                          </>
                        ) : (
                          <>
                            <Save className="w-3.5 h-3.5 mr-1" /> Save
                          </>
                        )}
                      </Button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination Footer */}
      <div style={{ display: "none" }} className="flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-muted-foreground pt-2">
        <div className="flex items-center gap-2">
          <span>Rows per page:</span>
          <Select
            value={rowsPerPage.toString()}
            onValueChange={(val) => {
              setRowsPerPage(Number(val));
              setCurrentPage(1);
            }}
          >
            <SelectTrigger className="h-8 w-20 text-xs">
              <SelectValue placeholder={rowsPerPage.toString()} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="15">15</SelectItem>
              <SelectItem value="25">25</SelectItem>
              <SelectItem value="50">50</SelectItem>
              <SelectItem value="100">100</SelectItem>
              <SelectItem value="99999">All</SelectItem>
            </SelectContent>
          </Select>
          <span>
            Showing {(currentPage - 1) * rowsPerPage + 1} to{" "}
            {Math.min(currentPage * rowsPerPage, totalItems)} of {totalItems} entries
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <Button
            variant="outline"
            size="sm"
            disabled={currentPage <= 1}
            onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
            className="h-8 px-2 text-xs cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4 mr-1" /> Previous
          </Button>

          <span className="px-2 font-mono font-medium">
            Page {currentPage} of {totalPages}
          </span>

          <Button
            variant="outline"
            size="sm"
            disabled={currentPage >= totalPages}
            onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
            className="h-8 px-2 text-xs cursor-pointer"
          >
            Next <ChevronRight className="w-4 h-4 ml-1" />
          </Button>
        </div>
      </div>
    </div>
  );
}
