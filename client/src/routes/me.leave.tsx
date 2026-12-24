import { createFileRoute } from "@tanstack/react-router";
import { useState, useMemo, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { employeeCodeFromLogin } from "@/lib/login-employee";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { CalendarDays, Clock, MapPin, Upload, History, ArrowRight, AlertCircle, Trash2, Pencil, Plus, Minus, ChevronDown, IndianRupee } from "lucide-react";
import { StatusBadge } from "@/components/StatusBadge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

import { DateRangePicker } from "@/components/ui/date-range-picker";
import { DateRange } from "react-day-picker";
import { format, startOfMonth, endOfMonth } from "date-fns";
import { fetchVendorEmployeeByCode, fetchVendorTransactions } from "@/lib/attendance-api";
import { isDesignatedPunchForEmployee, computeEmployeeAttendanceShifts } from "@/lib/attendance-shift-calc";
import { getCanonicalEmpCode, fetchDatabaseEmployeesMap, getDatabaseEmployee } from "@/lib/db-employees";

export const Route = createFileRoute("/me/leave")({
  head: () => ({ meta: [{ title: "Leave Management · ESS" }] }),
  component: LeaveManagementPage,
});



const isValidId = (str: string | undefined): boolean => {
  return !!str && str.trim().length > 0;
};

function formatCompOffReasonText(reason: string | null | undefined): string {
  if (!reason) return "—";
  return reason.replace(/\[(?:Earned|Comp Off Date):\s*(\d{4}-\d{2}-\d{2})\s*\|\s*(\d+(?:\.\d+)?)\s*hrs\]/gi, (match, date, hrsStr) => {
    const hrsNum = parseFloat(hrsStr);
    if (!isNaN(hrsNum)) {
      const h = Math.floor(hrsNum);
      const m = Math.round((hrsNum - h) * 60);
      const formattedTime = m > 0 ? `${h}h ${m}m` : `${h}h`;
      return `[Earned: ${date} | ${formattedTime}]`;
    }
    return match;
  });
}

function useMyEmployee() {
  return useQuery({
    queryKey: ["me-employee-leave"],
    queryFn: async () => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) return null;

      const empCode = employeeCodeFromLogin(u.user);
      if (!empCode) return null;

      const dbMap = await fetchDatabaseEmployeesMap();
      let data: any = null;

      // Find by employee code by empCode
      if (!data && empCode) {
        const { data: staffData } = await (supabase as any)
          .from("vme_staff")
          .select("*")
          .ilike("emp_id", empCode)
          .maybeSingle();
        if (staffData) data = { ...staffData, full_name: staffData.name, employee_id: staffData.emp_id, sourceTable: "vme_staff" };
      }

      const rawEmpCode = data?.employee_id || data?.emp_id || empCode;
      const dbEmp = getDatabaseEmployee(dbMap, rawEmpCode);
      const finalEmpCode = dbEmp?.emp_id || rawEmpCode;
      const finalId = data?.id || finalEmpCode;

      const sumSalaryFields = (row: any) => {
        if (!row) return 0;
        const parts =
          Number(row.basic_salary ?? 0) +
          Number(row.hra ?? 0) +
          Number(row.medical_allowance ?? 0) +
          Number(row.travelling_allowance ?? row.travel_allowance ?? 0) +
          Number(row.special_allowance ?? 0);
        return parts > 0 ? parts : Number(row.gross_salary ?? 0);
      };

      let monthlyGrossSalary = sumSalaryFields(data);
      if (monthlyGrossSalary <= 0 && finalEmpCode) {
        const variants = new Set<string>([finalEmpCode]);
        if (!isNaN(Number(finalEmpCode))) {
          const unpadded = String(parseInt(finalEmpCode, 10));
          variants.add(unpadded);
          variants.add(unpadded.padStart(5, "0"));
        }
        const { data: structRows } = await (supabase as any)
          .from("employee_salary_details")
          .select("*")
          .in("emp_code", Array.from(variants))
          .eq("is_active", true);
        if (structRows && structRows.length > 0) {
          monthlyGrossSalary = sumSalaryFields(structRows[0]);
        }
      }

      return {
        ...(data || {}),
        id: finalId,
        employee_id: finalEmpCode,
        emp_code: finalEmpCode,
        full_name: dbEmp?.name || data?.full_name || u.user.email?.split("@")[0] || "Employee User",
        location: dbEmp?.location || data?.location || "",
        working_location: dbEmp?.working_location || data?.working_location || "",
        sourceTable: dbEmp?.sourceTable || data?.sourceTable || "vme_staff",
        isStaff: dbEmp?.isStaff ?? true,
        monthly_gross_salary: monthlyGrossSalary,
      };
    },
  });
}

/**
 * Returns EL eligibility based on date_of_joining (or created_at fallback).
 * EL kicks in only after 1 full year of service. Accrual: 1 EL/month = 12/year.
 */
function getELEligibility(hireDateFromAPI: string | null) {
  const doj = hireDateFromAPI;
  if (!doj) return { isEligible: false, eligibleFromDate: null, completedYears: 0, completedMonths: 0, dojDate: null };

  const joinDate = new Date(doj);
  const today = new Date();

  // Calculate completed full months of service
  let months = (today.getFullYear() - joinDate.getFullYear()) * 12 + (today.getMonth() - joinDate.getMonth());
  if (today.getDate() < joinDate.getDate()) months -= 1;
  if (months < 0) months = 0;

  const completedYears = Math.floor(months / 12);

  return {
    isEligible: completedYears >= 1,
    eligibleFromDate: new Date(joinDate.getFullYear() + 1, joinDate.getMonth(), joinDate.getDate()),
    completedYears,
    completedMonths: months,
    dojDate: joinDate,
  };
}

const MAX_EL_CARRY_FORWARD = 75;

function LeaveManagementPage() {
  const { data: me } = useMyEmployee();
  const [dateRange, setDateRange] = useState<DateRange | undefined>(() => ({
    from: startOfMonth(new Date()),
    to: endOfMonth(new Date()),
  }));
  const [applyModal, setApplyModal] = useState<"leave" | "permission" | "od" | "el_gain" | null>(null);
  const [elGainInitialTab, setElGainInitialTab] = useState<"normal" | "excess">("normal");
  const isStaffUser = me?.sourceTable === "vme_staff";

  const startDate = dateRange?.from ? format(dateRange.from, "yyyy-MM-dd") : format(startOfMonth(new Date()), "yyyy-MM-dd");
  const endDate = dateRange?.to ? format(dateRange.to, "yyyy-MM-dd") : (dateRange?.from ? format(dateRange.from, "yyyy-MM-dd") : format(endOfMonth(new Date()), "yyyy-MM-dd"));
  const year = dateRange?.from ? dateRange.from.getFullYear().toString() : new Date().getFullYear().toString();
  const month = dateRange?.to ? (dateRange.to.getMonth() + 1).toString() : (dateRange?.from ? (dateRange.from.getMonth() + 1).toString() : (new Date().getMonth() + 1).toString());

  const { data: extEmp } = useQuery({
    queryKey: ["external-employee-data", me?.emp_code],
    enabled: !!me?.emp_code,
    queryFn: async () => fetchVendorEmployeeByCode(me!.emp_code),
  });
  const hireDate = extEmp?.hire_date || me?.date_of_joining || me?.created_at || null;

  return (
    <div className="space-y-6">
      {/* Top Header Row with Filters & Apply Button */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center bg-card p-3 rounded-lg border border-border gap-3">
        <h3 className="font-semibold text-sm flex items-center gap-2">
          <History className="w-4 h-4 text-primary" /> History & Balances
        </h3>

        <div className="flex flex-wrap items-center gap-2 sm:gap-3 w-full sm:w-auto justify-between sm:justify-end">
          <DateRangePicker date={dateRange} setDate={setDateRange} className="w-56 sm:w-64" />

          {/* Quick Apply Request Dropdown Button */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size="sm" className="h-8 px-3 gap-1.5 font-medium shadow-sm">
                <Plus className="w-4 h-4" /> Apply Request <ChevronDown className="w-3.5 h-3.5 opacity-70" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              <DropdownMenuItem onClick={() => setApplyModal("leave")} className="cursor-pointer gap-2 py-2">
                <CalendarDays className="w-4 h-4 text-blue-500" /> Apply Leave (CL / EL / LOP)
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setApplyModal("permission")} className="cursor-pointer gap-2 py-2">
                <Clock className="w-4 h-4 text-amber-500" /> Permission
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => setApplyModal("od")} className="cursor-pointer gap-2 py-2">
                <MapPin className="w-4 h-4 text-purple-500" /> On Duty (OD)
              </DropdownMenuItem>
              {isStaffUser && (
                <DropdownMenuItem
                  onClick={() => {
                    setElGainInitialTab("normal");
                    setApplyModal("el_gain");
                  }}
                  className="cursor-pointer gap-2 py-2"
                >
                  <IndianRupee className="w-4 h-4 text-emerald-600" /> EL Gain
                </DropdownMenuItem>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* Balances & History Cards */}
      <LeaveBalances
        employee={me}
        hireDate={hireDate}
        year={year}
        month={month}
        startDate={startDate}
        endDate={endDate}
        onClaimExcessEl={() => {
          setElGainInitialTab("excess");
          setApplyModal("el_gain");
        }}
      />

      <div className="grid grid-cols-1 gap-6">
        <LeaveHistory employeeId={me?.emp_code} year={year} month={month} startDate={startDate} endDate={endDate} />
        {isStaffUser && <ElGainHistory employeeId={me?.emp_code} />}
        <PermissionHistory employeeId={me?.emp_code} year={year} month={month} startDate={startDate} endDate={endDate} />
        <ODHistory employeeId={me?.emp_code} year={year} month={month} startDate={startDate} endDate={endDate} />
      </div>

      {/* Apply Request Modal */}
      <Dialog open={!!applyModal} onOpenChange={(open) => !open && setApplyModal(null)}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {applyModal === "leave" && "Apply for Leave"}
              {applyModal === "permission" && "Apply for Permission"}
              {applyModal === "od" && "Apply for On Duty (OD)"}
              {applyModal === "el_gain" && "Apply for EL Gain (₹)"}
            </DialogTitle>
            <DialogDescription className="sr-only">Form to submit employee leave or permission requests.</DialogDescription>
          </DialogHeader>
          <div className="py-2">
            {applyModal === "leave" && <ApplyLeaveTab employee={me} hireDate={hireDate} onSuccess={() => setApplyModal(null)} />}
            {applyModal === "permission" && <PermissionTab employeeId={me?.emp_code} onSuccess={() => setApplyModal(null)} />}
            {applyModal === "od" && <OnDutyTab employeeId={me?.emp_code} onSuccess={() => setApplyModal(null)} />}
            {applyModal === "el_gain" && (
              <ElGainTab
                employee={me}
                hireDate={hireDate}
                year={year}
                initialTab={elGainInitialTab}
                onSuccess={() => setApplyModal(null)}
              />
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ----------------- HISTORY & BALANCES -----------------

function LeaveBalances({
  employee,
  hireDate,
  year,
  month,
  startDate,
  endDate,
  onClaimExcessEl,
}: {
  employee?: any;
  hireDate: string | null;
  year: string;
  month: string;
  startDate?: string;
  endDate?: string;
  onClaimExcessEl?: () => void;
}) {
  const employeeId = employee?.emp_code;
  const elEligibility = getELEligibility(hireDate);

  const { data: types = [] } = useQuery({
    queryKey: ["hr_leave_types"],
    queryFn: async () => { const { data } = await (supabase as any).from("hr_leave_types").select("*").order("id"); return data || []; }
  });

  const paddedMonth = month.padStart(2, '0');
  const lastDay = new Date(parseInt(year), parseInt(month), 0).getDate();
  const monthStart = startDate || `${year}-${paddedMonth}-01`;
  const monthEnd = endDate || `${year}-${paddedMonth}-${lastDay.toString().padStart(2, '0')}`;



  const { data: balances = [] } = useQuery({
    queryKey: ["me-leave-balances", employeeId, year],
    enabled: !!employeeId && isValidId(employeeId),
    queryFn: async () => {
      if (!employeeId || !isValidId(employeeId)) return [];
      const { data, error } = await (supabase as any)
        .from("hr_leave_balances")
        .select("*")
        .eq("employee_id", employeeId)
        .eq("year", parseInt(year));
      if (error) return [];
      return data || [];
    },
  });

  const { data: requests = [] } = useQuery({
    queryKey: ["me-leave-balances-requests", employeeId, year],
    enabled: !!employeeId && isValidId(employeeId),
    queryFn: async () => {
      if (!employeeId || !isValidId(employeeId)) return [];
      const { data, error } = await (supabase as any)
        .from("hr_leave_requests")
        .select("*")
        .eq("employee_id", employeeId)
        .gte("start_date", `${year}-01-01`)
        .lte("start_date", `${year}-12-31`)
        .neq("status", "rejected");
      if (error) return [];
      return data || [];
    },
  });

  // Fetch ALL-TIME EL requests for cumulative carry-forward calculation
  const { data: allTimeELRequests = [] } = useQuery({
    queryKey: ["me-el-requests-all", employeeId],
    enabled: !!employeeId && isValidId(employeeId),
    queryFn: async () => {
      if (!employeeId || !isValidId(employeeId)) return [];
      const elType = types.find((t: any) => t.code === 'EL');
      if (!elType) return [];
      const { data } = await (supabase as any)
        .from("hr_leave_requests")
        .select("*")
        .eq("employee_id", employeeId)
        .eq("leave_type_id", elType.id)
        .neq("status", "rejected");
      return data || [];
    },
  });

  // Fetch ALL-TIME EL Gain requests (non-rejected) so encashed EL days are deducted from EL balance
  const { data: allTimeElGainRequests = [] } = useQuery({
    queryKey: ["me-el-gain-active", employeeId],
    enabled: !!employeeId && isValidId(employeeId),
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
    refetchInterval: 5000,
    queryFn: async () => {
      if (!employeeId || !isValidId(employeeId)) return [];
      const { data, error } = await (supabase as any)
        .from("hr_el_gain_requests")
        .select("id, requested_el_days, status")
        .eq("employee_id", employeeId)
        .neq("status", "rejected");
      if (error) return [];
      return data || [];
    },
  });

  const { data: monthlyPerms = [] } = useQuery({
    queryKey: ["me-perm-balances", employeeId, monthStart, monthEnd],
    enabled: !!employeeId && isValidId(employeeId),
    queryFn: async () => {
      if (!employeeId || !isValidId(employeeId)) return [];
      const { data } = await (supabase as any)
        .from("hr_permission_requests")
        .select("*")
        .eq("employee_id", employeeId)
        .gte("perm_date", monthStart)
        .lte("perm_date", monthEnd)
        .neq("status", "rejected");
      return data || [];
    }
  });

  const { data: monthlyODs = [] } = useQuery({
    queryKey: ["me-od-balances", employeeId, monthStart, monthEnd],
    enabled: !!employeeId && isValidId(employeeId),
    queryFn: async () => {
      if (!employeeId || !isValidId(employeeId)) return [];
      const { data } = await (supabase as any)
        .from("hr_od_requests")
        .select("*")
        .eq("employee_id", employeeId)
        .gte("od_date", monthStart)
        .lte("od_date", monthEnd)
        .neq("status", "rejected");
      return data || [];
    }
  });

  const colors: Record<string, string> = { CL: "blue", SL: "green", EL: "purple", CO: "amber" };

  let permHoursUsed = 0;
  monthlyPerms.forEach((p: any) => {
    if (p.from_time && p.to_time) {
      const d = new Date();
      const [fH, fM] = p.from_time.split(':').map(Number);
      const [tH, tM] = p.to_time.split(':').map(Number);
      const diff = (new Date(d.getFullYear(), d.getMonth(), d.getDate(), tH, tM).getTime() - new Date(d.getFullYear(), d.getMonth(), d.getDate(), fH, fM).getTime()) / 3600000;
      if (diff > 0) permHoursUsed += diff;
    }
  });

  const excessELBannerInfo = useMemo(() => {
    if (!elEligibility.isEligible || employee?.sourceTable !== "vme_staff") return { excessEL: 0, amount: 0 };
    const systemLiveYear = 2026;
    const yearsSinceLive = Math.max(0, parseInt(year) - systemLiveYear + 1);
    const accruedYears = Math.min(elEligibility.completedYears, yearsSinceLive);
    const totalAccrued = accruedYears * 12;
    const totalConsumed = allTimeELRequests.reduce((sum: number, r: any) => sum + (r.days || 0), 0);
    const totalEncashed = allTimeElGainRequests
      .filter((r: any) => r.status !== "rejected")
      .reduce((sum: number, r: any) => sum + Number(r.requested_el_days || 0), 0);
    const rawEL = Math.max(0, totalAccrued - totalConsumed - totalEncashed);
    const excessEL = Math.max(0, rawEL - MAX_EL_CARRY_FORWARD);
    const now = new Date();
    const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    const oneDaySal = daysInMonth > 0 ? Math.round(Number(employee?.monthly_gross_salary || 0) / daysInMonth) : 0;
    return { excessEL, amount: Math.round(excessEL * oneDaySal) };
  }, [elEligibility, employee, year, allTimeELRequests, allTimeElGainRequests]);

  return (
    <div className="space-y-4">
      {excessELBannerInfo.excessEL > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-xs">
          <div className="flex items-start sm:items-center gap-2.5 text-emerald-900 dark:text-emerald-200">
            <AlertCircle className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5 sm:mt-0" />
            <span>
              You have <strong>{excessELBannerInfo.excessEL} excess EL day(s)</strong> above the {MAX_EL_CARRY_FORWARD}-day carry-forward limit automatically moved to <strong>EL Gain</strong>
              {excessELBannerInfo.amount > 0 ? ` (₹${excessELBannerInfo.amount.toLocaleString("en-IN")})` : ""}. Please claim it.
            </span>
          </div>
          {onClaimExcessEl && (
            <Button
              size="sm"
              onClick={onClaimExcessEl}
              className="h-8 px-3 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shrink-0 cursor-pointer"
            >
              Claim Excess EL
            </Button>
          )}
        </div>
      )}

      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-4">
      {types.map((t: any) => {
        const bal = balances.find((b: any) => b.leave_type_id === t.id);
        const used = requests.filter((r: any) => r.leave_type_id === t.id).reduce((sum: number, r: any) => sum + (r.days || 0), 0);
        const monthlyUsed = requests.filter((r: any) => r.leave_type_id === t.id && r.start_date >= monthStart && r.start_date <= monthEnd).reduce((sum: number, r: any) => sum + (r.days || 0), 0);

        let displayBal = 0;
        let elNotEligible = false;
        let excessELForCard = 0;

        if (t.code === 'EL') {
          if (!elEligibility.isEligible) {
            displayBal = 0;
            elNotEligible = true;
          } else {
            // EL logic starts from 2026 (Go-Live Year). 
            // Cap the accrued years to (current year - 2025) to avoid granting decades of unused historical leaves.
            const systemLiveYear = 2026;
            const yearsSinceLive = Math.max(0, parseInt(year) - systemLiveYear + 1);
            const accruedYears = Math.min(elEligibility.completedYears, yearsSinceLive);

            // Cumulative carry-forward: 12 EL per valid accrued year (capped at 75 EL; excess moves to EL Gain)
            const totalAccrued = accruedYears * 12;
            const totalConsumed = allTimeELRequests.reduce((sum: number, r: any) => sum + (r.days || 0), 0);
            const totalEncashed = allTimeElGainRequests
              .filter((r: any) => r.status !== "rejected")
              .reduce((sum: number, r: any) => sum + Number(r.requested_el_days || 0), 0);
            const rawEL = Math.max(0, totalAccrued - totalConsumed - totalEncashed);
            displayBal = Math.min(MAX_EL_CARRY_FORWARD, rawEL);
            excessELForCard = Math.max(0, rawEL - MAX_EL_CARRY_FORWARD);
          }
        } else if (t.code === 'CL') {
          let initialBal = bal ? bal.balance : t.max_days_per_year || 12;
          displayBal = Math.max(0, initialBal - used);
        } else if (t.code === 'SL') {
          let initialBal = bal ? bal.balance : t.max_days_per_year || 12;
          displayBal = Math.max(0, initialBal - used);
        } else if (t.code === 'LOP') {
          displayBal = used;
        } else {
          let initialBal = bal ? bal.balance : t.max_days_per_year || 0;
          displayBal = Math.max(0, initialBal - used);
        }

        const color = colors[t.code] || "blue";

        // Calculate available CL carry-forward for the selected month
        const monthNum = parseInt(month, 10);
        const accruedCL = Math.min(12, isNaN(monthNum) ? 1 : monthNum);
        const ytdCLConsumed = requests
          .filter((r: any) => r.leave_type_id === t.id && r.start_date <= monthEnd)
          .reduce((sum: number, r: any) => sum + (r.days || 0), 0);
        const clAvailableInMonth = Math.max(0, accruedCL - ytdCLConsumed);

        return (
          <Card key={t.id} className={`border-l-2 border-l-${color}-500`}>
            <CardContent className="p-4">
              <div className="text-[10px] font-medium uppercase tracking-[0.18em] text-muted-foreground mono">
                {t.name} ({t.code})
              </div>
              <div className="mt-1.5 text-2xl font-bold tabular text-foreground flex items-end gap-1">
                {displayBal}{" "}
                {t.code === 'EL' && !elNotEligible && <span className="text-xs font-normal text-muted-foreground mb-1">/ 12 Yr</span>}
                {t.code === 'CL' && <span className="text-xs font-normal text-muted-foreground mb-1">/ {t.max_days_per_year || 12} Yr</span>}
                {t.code === 'SL' && <span className="text-xs font-normal text-muted-foreground mb-1">/ {t.max_days_per_year || 12} Yr</span>}
              </div>
              {t.code === 'CL' ? (
                <div className="text-xs text-muted-foreground mt-2 space-y-0.5">
                  <div>Avail. to apply: <span className="font-semibold text-emerald-600 dark:text-emerald-400">{clAvailableInMonth} CL</span></div>
                  <div>This month used: <span className="font-semibold text-foreground">{monthlyUsed}</span></div>
                </div>
              ) : t.code === 'SL' ? (
                <div className="text-xs text-muted-foreground mt-2 space-y-0.5">
                  <div>This month used: <span className="font-semibold text-foreground">{monthlyUsed}</span></div>
                  <div>Year used: <span className="font-semibold text-foreground">{used}</span></div>
                </div>
              ) : elNotEligible ? (
                <div className="text-[10px] text-amber-500 font-medium mt-2 flex items-center gap-1">
                  <AlertCircle className="w-3 h-3" /> Eligible after 1 yr of service
                </div>
              ) : t.code === 'EL' && excessELForCard > 0 ? (
                <div className="text-xs text-muted-foreground mt-2 space-y-0.5">
                  <div>This month: <span className="font-semibold text-foreground">{monthlyUsed}</span></div>
                  <div className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                    +{excessELForCard} Excess in EL Gain
                  </div>
                </div>
              ) : (
                <div className="text-xs text-muted-foreground mt-2">
                  This month: <span className="font-semibold text-foreground">{monthlyUsed}</span>
                </div>
              )}
            </CardContent>
          </Card>
        );
      })}

      <Card className="border-l-2 border-l-amber-500">
        <CardContent className="p-4">
          <div className="text-[10px] font-medium uppercase tracking-[0.18em] text-muted-foreground mono">
            Permission (M)
          </div>
          <div className="mt-1.5 text-2xl font-bold tabular text-foreground flex items-end gap-1">
            {monthlyPerms.length} <span className="text-xs font-normal text-muted-foreground mb-1">/ 2 Used</span>
          </div>
          <div className="text-xs text-muted-foreground mt-2">
            Hrs used: <span className="font-semibold text-foreground">{permHoursUsed}</span> / 4 max
          </div>
        </CardContent>
      </Card>

      <Card className="border-l-2 border-l-indigo-500">
        <CardContent className="p-4">
          <div className="text-[10px] font-medium uppercase tracking-[0.18em] text-muted-foreground mono">
            On Duty (M)
          </div>
          <div className="mt-1.5 text-2xl font-bold tabular text-foreground">
            {monthlyODs.length}
          </div>
          <div className="text-xs text-muted-foreground mt-2">
            ODs this month
          </div>
        </CardContent>
      </Card>
      </div>
    </div>
  );
}

function LeaveHistory({ employeeId, year, month, startDate, endDate }: { employeeId?: string, year: string, month: string, startDate?: string, endDate?: string }) {
  const qc = useQueryClient();
  const [deleteModal, setDeleteModal] = useState<{ isOpen: boolean; id: string | null }>({ isOpen: false, id: null });
  const [editModal, setEditModal] = useState<{ isOpen: boolean; data: any }>({ isOpen: false, data: null });
  const [viewReason, setViewReason] = useState<{ title: string; reason: string } | null>(null);

  const paddedMonth = month.padStart(2, '0');
  const lastDay = new Date(parseInt(year), parseInt(month), 0).getDate();
  const monthStart = startDate || `${year}-${paddedMonth}-01`;
  const monthEnd = endDate || `${year}-${paddedMonth}-${lastDay.toString().padStart(2, '0')}`;

  const { data: types = [] } = useQuery({
    queryKey: ["hr_leave_types"],
    queryFn: async () => { const { data } = await (supabase as any).from("hr_leave_types").select("*"); return data || []; }
  });

  const { data: list = [], isLoading } = useQuery({
    queryKey: ["me-leave-history", employeeId, monthStart, monthEnd],
    enabled: !!employeeId && isValidId(employeeId),
    queryFn: async () => {
      if (!employeeId || !isValidId(employeeId)) return [];
      const { data, error } = await (supabase as any)
        .from("hr_leave_requests")
        .select("*, type:hr_leave_types(name)")
        .eq("employee_id", employeeId)
        .gte("start_date", monthStart)
        .lte("start_date", monthEnd)
        .order("created_at", { ascending: false })
        .limit(50);
      if (error) throw error;
      return (data || []) as any[];
    },
  });

  const invalidateAll = () => {
    qc.invalidateQueries({ queryKey: ["me-leave-history"] });
    qc.invalidateQueries({ queryKey: ["me-leave-balances"] });
    qc.invalidateQueries({ queryKey: ["me-leave-balances-requests"] });
    qc.invalidateQueries({ queryKey: ["me-el-requests-all"] });
    qc.invalidateQueries({ queryKey: ["me-comp-off-transactions"] });
    qc.invalidateQueries({ queryKey: ["me-perm-history"] });
    qc.invalidateQueries({ queryKey: ["me-perm-balances"] });
    qc.invalidateQueries({ queryKey: ["me-od-history"] });
    qc.invalidateQueries({ queryKey: ["me-od-balances"] });
    qc.invalidateQueries({ queryKey: ["hr_leave_requests"] });
  };

  const del = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await (supabase as any).from("hr_leave_requests").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Deleted request");
      invalidateAll();
      setDeleteModal({ isOpen: false, id: null });
    },
    onError: (e: any) => toast.error(e.message)
  });

  const edit = useMutation({
    mutationFn: async (payload: any) => {
      if (!payload.leave_type_id) throw new Error("Please select a Leave Type");
      if (!payload.start_date) throw new Error("Please select From Date");
      if (!payload.end_date) throw new Error("Please select To Date");
      if (!payload.reason || !payload.reason.trim()) throw new Error("Please provide a Reason");

      const d1 = new Date(payload.start_date); const d2 = new Date(payload.end_date);
      const days = (d2.getTime() - d1.getTime()) / (1000 * 3600 * 24) + 1;
      if (isNaN(days) || days < 1) throw new Error("Invalid date range: To Date must be on or after From Date");

      // Check for overlapping leaves
      const { data: overlappingLeaves } = await (supabase as any)
        .from("hr_leave_requests")
        .select("id, start_date, end_date, status, type:hr_leave_types(name)")
        .eq("employee_id", employeeId)
        .neq("id", payload.id)
        .neq("status", "rejected")
        .lte("start_date", payload.end_date)
        .gte("end_date", payload.start_date);

      if (overlappingLeaves && overlappingLeaves.length > 0) {
        const match = overlappingLeaves[0];
        throw new Error(`Overlapping leave request already exists from ${match.start_date} to ${match.end_date} (${match.status.toUpperCase()}).`);
      }

      const { id, type, ...rest } = payload;
      rest.days = days;
      rest.reason = rest.reason.trim();
      const { error } = await (supabase as any).from("hr_leave_requests").update(rest).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Updated request");
      invalidateAll();
      setEditModal({ isOpen: false, data: null });
    },
    onError: (e: any) => toast.error(e.message)
  });

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle className="text-sm flex items-center gap-2"><CalendarDays className="w-4 h-4 text-primary" /> Leave Requests</CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="text-center py-4 text-muted-foreground text-sm">Loading...</div>
          ) : list.length === 0 ? (
            <div className="text-center py-6 text-sm text-muted-foreground bg-muted/20 border border-border/50 rounded-sm border-dashed">No leave requests found.</div>
          ) : (
            <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
              <table className="w-full text-[13px]">
                <thead className="bg-muted/30 border-b border-border">
                  <tr className="text-[10px] uppercase tracking-wider mono text-muted-foreground text-left">
                    <th className="px-4 py-2.5">Type</th>
                    <th className="px-4 py-2.5">From</th>
                    <th className="px-4 py-2.5">To</th>
                    <th className="px-4 py-2.5 text-right">Days</th>
                    <th className="px-4 py-2.5">Reason</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {list.map((r: any) => (
                    <tr key={r.id} className="border-b border-border/60 hover:bg-muted/30 transition-colors">
                      <td className="px-4 py-2.5 font-medium">
                        {r.days === 0.5 || String(r.reason || '').includes('[Half Day]')
                          ? `Half Day - ${r.type?.name || "Leave"}`
                          : (r.type?.name || "Leave")}
                      </td>
                      <td className="px-4 py-2.5 mono">{r.start_date}</td>
                      <td className="px-4 py-2.5 mono">{r.end_date}</td>
                      <td className="px-4 py-2.5 mono text-right font-semibold">{r.days}</td>
                      <td
                        className="px-4 py-2.5 text-muted-foreground truncate max-w-[200px] cursor-pointer hover:text-primary hover:underline transition-colors"
                        title="Click to view full reason"
                        onClick={() => setViewReason({ title: `${r.type?.name || "Leave"} Request Reason`, reason: formatCompOffReasonText(r.reason) || "No reason provided." })}
                      >
                        {formatCompOffReasonText(r.reason)}
                      </td>
                      <td className="px-4 py-2.5"><StatusBadge status={r.status} /></td>
                      <td className="px-4 py-2.5">
                        <div className="flex justify-end gap-1">
                          {r.status === 'pending' ? (
                            <>
                              <Button variant="ghost" size="icon" className="h-7 w-7 text-blue-500 dark:text-blue-400" onClick={() => setEditModal({ isOpen: true, data: { ...r } })}><Pencil className="w-3.5 h-3.5" /></Button>
                              <Button variant="ghost" size="icon" className="h-7 w-7 text-red-500 dark:text-red-400" onClick={() => setDeleteModal({ isOpen: true, id: r.id })}><Trash2 className="w-3.5 h-3.5" /></Button>
                            </>
                          ) : <span className="text-xs text-muted-foreground px-2">—</span>}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={!!viewReason} onOpenChange={(open) => !open && setViewReason(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-sm font-semibold">{viewReason?.title || "Leave Request Reason"}</DialogTitle>
          </DialogHeader>
          <div className="p-3 bg-muted/40 rounded-md border border-border text-sm leading-relaxed whitespace-pre-wrap max-h-[300px] overflow-y-auto">
            {viewReason?.reason || "No reason provided."}
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setViewReason(null)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={deleteModal.isOpen} onOpenChange={(open) => !open && setDeleteModal({ isOpen: false, id: null })}>
        <DialogContent>
          <DialogHeader><DialogTitle className="text-destructive flex items-center gap-2"><Trash2 className="w-5 h-5" /> Confirm Deletion</DialogTitle></DialogHeader>
          <div className="py-4 text-sm">Are you sure you want to delete this Leave request? This cannot be undone.</div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteModal({ isOpen: false, id: null })}>Cancel</Button>
            <Button variant="destructive" onClick={() => { if (deleteModal.id) del.mutate(deleteModal.id); }} disabled={del.isPending}>Delete Request</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={editModal.isOpen} onOpenChange={(open) => !open && setEditModal({ isOpen: false, data: null })}>
        <DialogContent>
          <DialogHeader><DialogTitle>Edit Leave Request</DialogTitle></DialogHeader>
          {editModal.data && (
            <div className="grid grid-cols-2 gap-4 py-4">
              <div className="col-span-2">
                <label className="text-xs font-medium mb-1.5 block">Leave Type <span className="text-red-500">*</span></label>
                <Select value={editModal.data.leave_type_id} onValueChange={v => setEditModal({ ...editModal, data: { ...editModal.data, leave_type_id: v } })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{types.map((t: any) => <SelectItem key={t.id} value={t.id}>{t.name}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div><label className="text-xs font-medium mb-1.5 block">From Date <span className="text-red-500">*</span></label><Input type="date" value={editModal.data.start_date} onChange={e => setEditModal({ ...editModal, data: { ...editModal.data, start_date: e.target.value } })} /></div>
              <div><label className="text-xs font-medium mb-1.5 block">To Date <span className="text-red-500">*</span></label><Input type="date" value={editModal.data.end_date} onChange={e => setEditModal({ ...editModal, data: { ...editModal.data, end_date: e.target.value } })} /></div>
              <div className="col-span-2"><label className="text-xs font-medium mb-1.5 block">Reason <span className="text-red-500">*</span></label><Textarea value={editModal.data.reason} onChange={e => setEditModal({ ...editModal, data: { ...editModal.data, reason: e.target.value } })} placeholder="Please provide a valid reason..." /></div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditModal({ isOpen: false, data: null })}>Cancel</Button>
            <Button onClick={() => {
              if (!editModal.data?.leave_type_id) { toast.error("Please select a Leave Type"); return; }
              if (!editModal.data?.start_date) { toast.error("Please select From Date"); return; }
              if (!editModal.data?.end_date) { toast.error("Please select To Date"); return; }
              if (!editModal.data?.reason || !editModal.data.reason.trim()) { toast.error("Please provide a Reason"); return; }
              edit.mutate(editModal.data);
            }} disabled={edit.isPending}>Save Changes</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function PermissionHistory({ employeeId, year, month, startDate, endDate }: { employeeId?: string, year: string, month: string, startDate?: string, endDate?: string }) {
  const qc = useQueryClient();
  const [deleteModal, setDeleteModal] = useState<{ isOpen: boolean; id: string | null }>({ isOpen: false, id: null });
  const [editModal, setEditModal] = useState<{ isOpen: boolean; data: any }>({ isOpen: false, data: null });

  const paddedMonth = month.padStart(2, '0');
  const lastDay = new Date(parseInt(year), parseInt(month), 0).getDate();
  const monthStart = startDate || `${year}-${paddedMonth}-01`;
  const monthEnd = endDate || `${year}-${paddedMonth}-${lastDay.toString().padStart(2, '0')}`;

  const { data: list = [], isLoading } = useQuery({
    queryKey: ["me-perm-history", employeeId, monthStart, monthEnd],
    enabled: !!employeeId && isValidId(employeeId),
    queryFn: async () => {
      if (!employeeId || !isValidId(employeeId)) return [];
      const { data, error } = await (supabase as any)
        .from("hr_permission_requests")
        .select("*")
        .eq("employee_id", employeeId)
        .gte("perm_date", monthStart)
        .lte("perm_date", monthEnd)
        .order("created_at", { ascending: false })
        .limit(50);
      if (error) throw error;
      return (data || []) as any[];
    },
  });

  const del = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await (supabase as any).from("hr_permission_requests").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Deleted request");
      qc.invalidateQueries({ queryKey: ["me-perm-history"] });
      qc.invalidateQueries({ queryKey: ["me-perm-balances"] });
      qc.invalidateQueries({ queryKey: ["me-leave-balances"] });
      setDeleteModal({ isOpen: false, id: null });
    },
    onError: (e: any) => toast.error(e.message)
  });

  const edit = useMutation({
    mutationFn: async (payload: any) => {
      if (!payload.perm_date) throw new Error("Please select Date");
      if (!payload.from_time) throw new Error("Please select From Time");
      if (!payload.to_time) throw new Error("Please select To Time");
      if (!payload.reason || !payload.reason.trim()) throw new Error("Please provide a Reason");

      // Basic validation
      const d = new Date(payload.perm_date);
      const [fH, fM] = payload.from_time.split(':').map(Number);
      const [tH, tM] = payload.to_time.split(':').map(Number);
      const start = new Date(d.getFullYear(), d.getMonth(), d.getDate(), fH, fM);
      const end = new Date(d.getFullYear(), d.getMonth(), d.getDate(), tH, tM);
      if (end <= start) throw new Error("To Time must be after From Time");
      const diffHrs = (end.getTime() - start.getTime()) / (1000 * 60 * 60);
      if (diffHrs > 2) throw new Error("Permission duration cannot exceed 2 hours per request.");

      const { id, ...rest } = payload;
      rest.reason = rest.reason.trim();
      const { error } = await (supabase as any).from("hr_permission_requests").update(rest).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Updated request");
      qc.invalidateQueries({ queryKey: ["me-perm-history"] });
      qc.invalidateQueries({ queryKey: ["me-perm-balances"] });
      qc.invalidateQueries({ queryKey: ["me-leave-balances"] });
      setEditModal({ isOpen: false, data: null });
    },
    onError: (e: any) => toast.error(e.message)
  });

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle className="text-sm flex items-center gap-2"><Clock className="w-4 h-4 text-amber-500" /> Permission Requests</CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="text-center py-4 text-muted-foreground text-sm">Loading...</div>
          ) : list.length === 0 ? (
            <div className="text-center py-6 text-sm text-muted-foreground bg-muted/20 border border-border/50 rounded-sm border-dashed">No permission requests found.</div>
          ) : (
            <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
              <table className="w-full text-[13px]">
                <thead className="bg-muted/30 border-b border-border">
                  <tr className="text-[10px] uppercase tracking-wider mono text-muted-foreground text-left">
                    <th className="px-4 py-2.5">Date</th>
                    <th className="px-4 py-2.5">From</th>
                    <th className="px-4 py-2.5">To</th>
                    <th className="px-4 py-2.5">Reason</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {list.map((r: any) => (
                    <tr key={r.id} className="border-b border-border/60 hover:bg-muted/30 transition-colors">
                      <td className="px-4 py-2.5 mono font-medium">{r.perm_date}</td>
                      <td className="px-4 py-2.5 mono">{r.from_time}</td>
                      <td className="px-4 py-2.5 mono">{r.to_time}</td>
                      <td className="px-4 py-2.5 text-muted-foreground truncate max-w-[200px]">{r.reason || "—"}</td>
                      <td className="px-4 py-2.5"><StatusBadge status={r.status} /></td>
                      <td className="px-4 py-2.5">
                        <div className="flex justify-end gap-1">
                          {r.status === 'pending' ? (
                            <>
                              <Button variant="ghost" size="icon" className="h-7 w-7 text-blue-500 dark:text-blue-400" onClick={() => setEditModal({ isOpen: true, data: { ...r } })}><Pencil className="w-3.5 h-3.5" /></Button>
                              <Button variant="ghost" size="icon" className="h-7 w-7 text-red-500 dark:text-red-400" onClick={() => setDeleteModal({ isOpen: true, id: r.id })}><Trash2 className="w-3.5 h-3.5" /></Button>
                            </>
                          ) : <span className="text-xs text-muted-foreground px-2">—</span>}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={deleteModal.isOpen} onOpenChange={(open) => !open && setDeleteModal({ isOpen: false, id: null })}>
        <DialogContent>
          <DialogHeader><DialogTitle className="text-destructive flex items-center gap-2"><Trash2 className="w-5 h-5" /> Confirm Deletion</DialogTitle></DialogHeader>
          <div className="py-4 text-sm">Are you sure you want to delete this Permission request? This cannot be undone.</div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteModal({ isOpen: false, id: null })}>Cancel</Button>
            <Button variant="destructive" onClick={() => { if (deleteModal.id) del.mutate(deleteModal.id); }} disabled={del.isPending}>Delete Request</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={editModal.isOpen} onOpenChange={(open) => !open && setEditModal({ isOpen: false, data: null })}>
        <DialogContent>
          <DialogHeader><DialogTitle>Edit Permission Request</DialogTitle></DialogHeader>
          {editModal.data && (
            <div className="grid grid-cols-2 gap-4 py-4">
              <div className="col-span-2"><label className="text-xs font-medium mb-1.5 block">Date <span className="text-red-500">*</span></label><Input type="date" value={editModal.data.perm_date} onChange={e => setEditModal({ ...editModal, data: { ...editModal.data, perm_date: e.target.value } })} /></div>
              <div><label className="text-xs font-medium mb-1.5 block">From Time <span className="text-red-500">*</span></label><Input type="time" value={editModal.data.from_time} onChange={e => setEditModal({ ...editModal, data: { ...editModal.data, from_time: e.target.value } })} /></div>
              <div><label className="text-xs font-medium mb-1.5 block">To Time <span className="text-red-500">*</span></label><Input type="time" value={editModal.data.to_time} onChange={e => setEditModal({ ...editModal, data: { ...editModal.data, to_time: e.target.value } })} /></div>
              <div className="col-span-2"><label className="text-xs font-medium mb-1.5 block">Reason <span className="text-red-500">*</span></label><Textarea value={editModal.data.reason} onChange={e => setEditModal({ ...editModal, data: { ...editModal.data, reason: e.target.value } })} placeholder="Reason for permission..." /></div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditModal({ isOpen: false, data: null })}>Cancel</Button>
            <Button onClick={() => {
              if (!editModal.data?.perm_date) { toast.error("Please select Date"); return; }
              if (!editModal.data?.from_time) { toast.error("Please select From Time"); return; }
              if (!editModal.data?.to_time) { toast.error("Please select To Time"); return; }
              if (!editModal.data?.reason || !editModal.data.reason.trim()) { toast.error("Please provide a Reason"); return; }
              edit.mutate(editModal.data);
            }} disabled={edit.isPending}>Save Changes</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function ODHistory({ employeeId, year, month, startDate, endDate }: { employeeId?: string, year: string, month: string, startDate?: string, endDate?: string }) {
  const qc = useQueryClient();
  const [deleteModal, setDeleteModal] = useState<{ isOpen: boolean; id: string | null }>({ isOpen: false, id: null });
  const [editModal, setEditModal] = useState<{ isOpen: boolean; data: any }>({ isOpen: false, data: null });

  const paddedMonth = month.padStart(2, '0');
  const lastDay = new Date(parseInt(year), parseInt(month), 0).getDate();
  const monthStart = startDate || `${year}-${paddedMonth}-01`;
  const monthEnd = endDate || `${year}-${paddedMonth}-${lastDay.toString().padStart(2, '0')}`;

  const { data: list = [], isLoading } = useQuery({
    queryKey: ["me-od-history", employeeId, monthStart, monthEnd],
    enabled: !!employeeId && isValidId(employeeId),
    queryFn: async () => {
      if (!employeeId || !isValidId(employeeId)) return [];
      const { data, error } = await (supabase as any)
        .from("hr_od_requests")
        .select("*")
        .eq("employee_id", employeeId)
        .gte("od_date", monthStart)
        .lte("od_date", monthEnd)
        .order("created_at", { ascending: false })
        .limit(50);
      if (error) throw error;
      return (data || []) as any[];
    },
  });

  const del = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await (supabase as any).from("hr_od_requests").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Deleted request");
      qc.invalidateQueries({ queryKey: ["me-od-history"] });
      qc.invalidateQueries({ queryKey: ["me-od-balances"] });
      qc.invalidateQueries({ queryKey: ["me-leave-balances"] });
      setDeleteModal({ isOpen: false, id: null });
    },
    onError: (e: any) => toast.error(e.message)
  });

  const edit = useMutation({
    mutationFn: async (payload: any) => {
      if (!payload.od_date) throw new Error("Please select Date");
      if (!payload.location || !payload.location.trim()) throw new Error("Please enter Location / Customer Name");
      if (!payload.purpose || !payload.purpose.trim()) throw new Error("Please enter Purpose / Task");

      const { id, ...rest } = payload;
      rest.location = rest.location.trim();
      rest.purpose = rest.purpose.trim();
      const { error } = await (supabase as any).from("hr_od_requests").update(rest).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Updated request");
      qc.invalidateQueries({ queryKey: ["me-od-history"] });
      qc.invalidateQueries({ queryKey: ["me-od-balances"] });
      qc.invalidateQueries({ queryKey: ["me-leave-balances"] });
      setEditModal({ isOpen: false, data: null });
    },
    onError: (e: any) => toast.error(e.message)
  });

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle className="text-sm flex items-center gap-2"><MapPin className="w-4 h-4 text-purple-500" /> On Duty (OD) Requests</CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="text-center py-4 text-muted-foreground text-sm">Loading...</div>
          ) : list.length === 0 ? (
            <div className="text-center py-6 text-sm text-muted-foreground bg-muted/20 border border-border/50 rounded-sm border-dashed">No OD requests found.</div>
          ) : (
            <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
              <table className="w-full text-[13px]">
                <thead className="bg-muted/30 border-b border-border">
                  <tr className="text-[10px] uppercase tracking-wider mono text-muted-foreground text-left">
                    <th className="px-4 py-2.5">Date</th>
                    <th className="px-4 py-2.5">Location</th>
                    <th className="px-4 py-2.5">Purpose</th>
                    <th className="px-4 py-2.5">Status</th>
                    <th className="px-4 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {list.map((r: any) => (
                    <tr key={r.id} className="border-b border-border/60 hover:bg-muted/30 transition-colors">
                      <td className="px-4 py-2.5 mono font-medium">
                        {String(r.purpose || '').includes('[Half Day]') ? (
                          <div className="flex flex-col">
                            <span className="text-xs font-semibold text-indigo-600 dark:text-indigo-400">Half Day - On Duty</span>
                            <span className="text-[11px] text-muted-foreground">{r.od_date}</span>
                          </div>
                        ) : (
                          r.od_date
                        )}
                      </td>
                      <td className="px-4 py-2.5">{r.location || "—"}</td>
                      <td className="px-4 py-2.5 text-muted-foreground truncate max-w-[200px]">{r.purpose || "—"}</td>
                      <td className="px-4 py-2.5"><StatusBadge status={r.status} /></td>
                      <td className="px-4 py-2.5">
                        <div className="flex justify-end gap-1">
                          {r.status === 'pending' ? (
                            <>
                              <Button variant="ghost" size="icon" className="h-7 w-7 text-blue-500 dark:text-blue-400" onClick={() => setEditModal({ isOpen: true, data: { ...r } })}><Pencil className="w-3.5 h-3.5" /></Button>
                              <Button variant="ghost" size="icon" className="h-7 w-7 text-red-500 dark:text-red-400" onClick={() => setDeleteModal({ isOpen: true, id: r.id })}><Trash2 className="w-3.5 h-3.5" /></Button>
                            </>
                          ) : <span className="text-xs text-muted-foreground px-2">—</span>}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={deleteModal.isOpen} onOpenChange={(open) => !open && setDeleteModal({ isOpen: false, id: null })}>
        <DialogContent>
          <DialogHeader><DialogTitle className="text-destructive flex items-center gap-2"><Trash2 className="w-5 h-5" /> Confirm Deletion</DialogTitle></DialogHeader>
          <div className="py-4 text-sm">Are you sure you want to delete this OD request? This cannot be undone.</div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteModal({ isOpen: false, id: null })}>Cancel</Button>
            <Button variant="destructive" onClick={() => { if (deleteModal.id) del.mutate(deleteModal.id); }} disabled={del.isPending}>Delete Request</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={editModal.isOpen} onOpenChange={(open) => !open && setEditModal({ isOpen: false, data: null })}>
        <DialogContent>
          <DialogHeader><DialogTitle>Edit OD Request</DialogTitle></DialogHeader>
          {editModal.data && (
            <div className="grid grid-cols-1 gap-4 py-4">
              <div><label className="text-xs font-medium mb-1.5 block">Date <span className="text-red-500">*</span></label><Input type="date" value={editModal.data.od_date} onChange={e => setEditModal({ ...editModal, data: { ...editModal.data, od_date: e.target.value } })} /></div>
              <div><label className="text-xs font-medium mb-1.5 block">Location / Customer Name <span className="text-red-500">*</span></label><Input value={editModal.data.location} onChange={e => setEditModal({ ...editModal, data: { ...editModal.data, location: e.target.value } })} placeholder="e.g. DLF Site, Client Meeting" /></div>
              <div><label className="text-xs font-medium mb-1.5 block">Purpose / Task <span className="text-red-500">*</span></label><Textarea value={editModal.data.purpose} onChange={e => setEditModal({ ...editModal, data: { ...editModal.data, purpose: e.target.value } })} placeholder="Details of the OD assignment..." /></div>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditModal({ isOpen: false, data: null })}>Cancel</Button>
            <Button onClick={() => {
              if (!editModal.data?.od_date) { toast.error("Please select Date"); return; }
              if (!editModal.data?.location || !editModal.data.location.trim()) { toast.error("Please enter Location / Customer Name"); return; }
              if (!editModal.data?.purpose || !editModal.data.purpose.trim()) { toast.error("Please enter Purpose / Task"); return; }
              edit.mutate(editModal.data);
            }} disabled={edit.isPending}>Save Changes</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

// ----------------- APPLY FORMS -----------------

function toLocalDateString(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function parseDateInput(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, m - 1, d, 12, 0, 0); // Local noon to avoid timezone shifts
}

function ApplyLeaveTab({ employee, hireDate, onSuccess }: { employee?: any; hireDate: string | null; onSuccess?: () => void }) {
  const employeeId = employee?.emp_code;
  const qc = useQueryClient();
  const [form, setForm] = useState<any>({ leave_type_id: "", start_date: "", end_date: "", reason: "" });
  const [attachment, setAttachment] = useState<File | null>(null);

  const [confirmModal, setConfirmModal] = useState<{
    isOpen: boolean;
    title: string;
    description: string;
    requestsToInsert: any[];
  }>({ isOpen: false, title: "", description: "", requestsToInsert: [] });

  const [compOffHours, setCompOffHours] = useState<number>(4);

  const { data: types = [] } = useQuery({
    queryKey: ["hr_leave_types"],
    queryFn: async () => { const { data } = await (supabase as any).from("hr_leave_types").select("*"); return data || []; }
  });

  const targetUuid = employeeId; // Directly use emp_code

  const { data: balances = [] } = useQuery({
    queryKey: ["me-leave-balances", targetUuid, new Date().getFullYear().toString()],
    enabled: !!targetUuid,
    queryFn: async () => {
      if (!targetUuid) return [];
      const { data } = await (supabase as any).from("hr_leave_balances").select("*, type:hr_leave_types(name, code, max_days_per_year)").eq("employee_id", targetUuid).eq("year", new Date().getFullYear());
      return data || [];
    }
  });

  const { data: requests = [] } = useQuery({
    queryKey: ["me-leave-balances-requests", targetUuid, new Date().getFullYear().toString()],
    enabled: !!targetUuid,
    queryFn: async () => {
      if (!targetUuid) return [];
      const year = new Date().getFullYear();
      const { data } = await (supabase as any).from("hr_leave_requests")
        .select("*").eq("employee_id", targetUuid).gte("start_date", `${year}-01-01`).lte("start_date", `${year}-12-31`).neq("status", "rejected");
      return data || [];
    }
  });

  const { data: allTimeELRequests = [] } = useQuery({
    queryKey: ["me-el-requests-all", targetUuid],
    enabled: !!targetUuid,
    queryFn: async () => {
      if (!targetUuid) return [];
      const elType = types.find((t: any) => t.code === 'EL');
      if (!elType) return [];
      const { data } = await (supabase as any)
        .from("hr_leave_requests")
        .select("*")
        .eq("employee_id", targetUuid)
        .eq("leave_type_id", elType.id)
        .neq("status", "rejected");
      return data || [];
    },
  });

  const { data: allTimeElGainRequestsInForm = [] } = useQuery({
    queryKey: ["me-el-gain-active", targetUuid],
    enabled: !!targetUuid,
    staleTime: 0,
    refetchOnMount: "always",
    queryFn: async () => {
      if (!targetUuid) return [];
      const { data, error } = await (supabase as any)
        .from("hr_el_gain_requests")
        .select("id, requested_el_days, status")
        .eq("employee_id", targetUuid)
        .neq("status", "rejected");
      if (error) return [];
      return data || [];
    },
  });

  // Determine target month for Comp Off & Attendance lookup
  const queryMonthPrefix = useMemo(() => {
    if (form.start_date) return form.start_date.slice(0, 7);
    const now = new Date();
    const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    return `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, "0")}`;
  }, [form.start_date]);

  // Fetch biometric transactions to calculate earned Comp Off hours & detect Half Day attendance
  const { data: myTransactions = [] } = useQuery({
    queryKey: ["me-comp-off-transactions", targetUuid, queryMonthPrefix],
    enabled: !!targetUuid && !!queryMonthPrefix,
    queryFn: async () => {
      if (!targetUuid || !queryMonthPrefix) return [];
      try {
        const [yStr, mStr] = queryMonthPrefix.split("-");
        const y = Number(yStr);
        const m = Number(mStr);
        const monthStart = new Date(y, m - 1, 1);
        const monthEnd = new Date(y, m, 1); // +1 day buffer for overnight shifts
        const pad2 = (n: number) => String(n).padStart(2, "0");
        const startDateTime = `${monthStart.getFullYear()}-${pad2(monthStart.getMonth() + 1)}-01 00:00:00`;
        const endDateTime = `${monthEnd.getFullYear()}-${pad2(monthEnd.getMonth() + 1)}-${pad2(monthEnd.getDate())} 23:59:59`;

        const dbMap = await fetchDatabaseEmployeesMap();
        const targetCanonical = getCanonicalEmpCode(targetUuid, dbMap);

        const codeVariants = new Set<string>();
        const addCodeVariants = (c: string) => {
          const trimmed = String(c || "").trim();
          if (!trimmed) return;
          codeVariants.add(trimmed);
          if (!isNaN(Number(trimmed))) {
            const unpadded = String(parseInt(trimmed, 10));
            codeVariants.add(unpadded);
            codeVariants.add(unpadded.padStart(5, "0"));
          }
        };
        addCodeVariants(targetUuid);
        addCodeVariants(targetCanonical);

        const queries = Array.from(codeVariants).map((code) =>
          fetchVendorTransactions({
            empCode: code,
            startTime: startDateTime,
            endTime: endDateTime,
            pageSize: 10000,
          })
        );
        const results = await Promise.all(queries);
        const combined: any[] = [];
        const seen = new Set<string>();
        results.forEach((res) => {
          const list = res?.data || (Array.isArray(res) ? res : []);
          list.forEach((tx: any) => {
            const txCode = String(tx.emp_code || "").trim();
            const txCanonical = getCanonicalEmpCode(txCode, dbMap);
            const matches =
              codeVariants.has(txCode) ||
              codeVariants.has(txCode.toUpperCase()) ||
              (txCanonical &&
                (codeVariants.has(txCanonical) ||
                  txCanonical.toUpperCase() === targetCanonical.toUpperCase()));
            if (!matches) return;
            const key = String(tx.id || `${txCode}_${tx.punch_time}_${tx.punch_state}`);
            if (!seen.has(key)) {
              seen.add(key);
              combined.push(tx);
            }
          });
        });
        return combined;
      } catch (e) {
        return [];
      }
    }
  });

  const [selectedEarnedDate, setSelectedEarnedDate] = useState<string>("");

  const { allEarnedDates, compOffEarnedHours, dailyAttendanceMap } = useMemo(() => {
    if (!myTransactions.length) return { allEarnedDates: [], compOffEarnedHours: 0, dailyAttendanceMap: new Map<string, any>() };

    const empProfileForPunch = {
      sourceTable: employee?.sourceTable || "vme_staff",
      isStaff: employee?.isStaff ?? true,
      location: employee?.location || "",
      working_location: employee?.working_location || "",
    };

    const [yStr, mStr] = queryMonthPrefix.split("-");
    const y = Number(yStr);
    const m = Number(mStr);
    const pad2 = (n: number) => String(n).padStart(2, "0");
    const lastDay = new Date(y, m, 0).getDate();
    const monthStartStr = `${y}-${pad2(m)}-01`;
    const monthEndStr = `${y}-${pad2(m)}-${pad2(lastDay)}`;

    const { dailyMap } = computeEmployeeAttendanceShifts(
      myTransactions,
      monthStartStr,
      monthEndStr,
      undefined,
      empProfileForPunch
    );

    let totalEarned = 0;
    const NINE_HOURS_MS = 9 * 60 * 60 * 1000;
    const FOUR_HOURS_MS = 4 * 60 * 60 * 1000;
    const earnedList: any[] = [];
    const dailyAttendanceMap = new Map<string, {
      isHalfDay: boolean;
      firstCheckIn: Date | null;
      lastCheckOut: Date | null;
      workHoursNum: number;
      exactTimeStr: string;
    }>();

    dailyMap.forEach((daySummary, dateStr) => {
      const { firstCheckIn, lastCheckOut, grossMs } = daySummary;
      const grossHrs = grossMs / (1000 * 60 * 60);
      const workHoursNum = parseFloat(grossHrs.toFixed(1));
      const fullH = Math.floor(grossHrs);
      const fullM = Math.floor((grossMs % (1000 * 60 * 60)) / (1000 * 60));
      const exactAttTimeStr = grossMs > 0 ? (fullM > 0 ? `${fullH}h ${fullM}m` : `${fullH}h`) : "—";
      const isHalfDay = grossHrs >= 1.0 && grossHrs < 5.0;

      dailyAttendanceMap.set(dateStr, {
        isHalfDay,
        firstCheckIn,
        lastCheckOut,
        workHoursNum,
        exactTimeStr: exactAttTimeStr,
      });

      if (grossMs > 0) {
        const dateObj = new Date(dateStr + "T12:00:00");
        const isSunday = dateObj.getDay() === 0;

        let compOffMs = 0;
        if (isSunday) {
          compOffMs = grossMs;
        } else if (grossMs > NINE_HOURS_MS) {
          compOffMs = grossMs - NINE_HOURS_MS;
        }

        if (compOffMs >= FOUR_HOURS_MS) {
          const cFullHours = Math.floor(compOffMs / (1000 * 60 * 60));
          const cMins = Math.floor((compOffMs % (1000 * 60 * 60)) / (1000 * 60));
          const exactTimeStr = cMins > 0 ? `${cFullHours}h ${cMins}m` : `${cFullHours}h`;
          const compOffHoursNum = parseFloat((compOffMs / (1000 * 60 * 60)).toFixed(1));
          totalEarned += compOffHoursNum;
          const eligibleDays = compOffHoursNum >= 7 ? 1.0 : 0.5;
          const formattedDate = dateObj.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });

          earnedList.push({
            date: dateStr,
            displayDate: formattedDate,
            isSunday,
            totalHours: parseFloat((grossMs / 3600000).toFixed(1)),
            compOffHours: compOffHoursNum,
            exactTimeStr,
            eligibleDays,
            label: `${formattedDate}${isSunday ? " (Sunday Work)" : ""} — ${exactTimeStr} (${eligibleDays === 1.0 ? "Full Day / 1.0 Day" : "Half Day / 0.5 Day"})`
          });
        }
      }
    });

    return { allEarnedDates: earnedList, compOffEarnedHours: Math.round(totalEarned * 10) / 10, dailyAttendanceMap };
  }, [myTransactions, employee, queryMonthPrefix]);

  const { usedEarnedDates, compOffConsumedHours } = useMemo(() => {
    const coType = types.find((t: any) => t.code === 'CO');
    if (!coType) return { usedEarnedDates: new Set<string>(), compOffConsumedHours: 0 };
    const coRequests = requests.filter((r: any) => r.leave_type_id === coType.id && r.status !== 'rejected');

    const usedSet = new Set<string>();
    let consumed = 0;
    coRequests.forEach((req: any) => {
      const matchDate = req.reason?.match(/\[(?:Earned|Comp Off Date):\s*(\d{4}-\d{2}-\d{2})/i);
      if (matchDate && matchDate[1]) {
        usedSet.add(matchDate[1]);
      }
      const matchHrs = req.reason?.match(/\[Comp Off:\s*(\d+)\s*hrs\]/i);
      if (matchHrs && matchHrs[1]) {
        consumed += Number(matchHrs[1]);
      } else {
        consumed += (req.days || 1) >= 1 ? 8 : 4;
      }
    });

    return { usedEarnedDates: usedSet, compOffConsumedHours: consumed };
  }, [requests, types]);

  const prevMonthEnd = useMemo(() => {
    const now = new Date();
    const lastDayPrevMonth = new Date(now.getFullYear(), now.getMonth(), 0);
    return `${lastDayPrevMonth.getFullYear()}-${String(lastDayPrevMonth.getMonth() + 1).padStart(2, "0")}-${String(lastDayPrevMonth.getDate()).padStart(2, "0")}`;
  }, []);

  const currentMonthPrefix = useMemo(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  }, []);

  const prevMonthPrefix = useMemo(() => prevMonthEnd.slice(0, 7), [prevMonthEnd]);

  const isCurrentOrFutureMonth = useMemo(() => {
    if (!form.start_date) return false;
    return form.start_date.slice(0, 7) >= currentMonthPrefix;
  }, [form.start_date, currentMonthPrefix]);

  const targetMonthPrefix = useMemo(() => {
    if (form.start_date) {
      return form.start_date.slice(0, 7);
    }
    return prevMonthPrefix;
  }, [form.start_date, prevMonthPrefix]);

  const targetMonthLabel = useMemo(() => {
    const [yStr, mStr] = targetMonthPrefix.split("-");
    const d = new Date(Number(yStr), Number(mStr) - 1, 1);
    return d.toLocaleDateString("en-US", { month: "long", year: "numeric" });
  }, [targetMonthPrefix]);

  const availableEarnedDates = useMemo(() => {
    if (!form.start_date || isCurrentOrFutureMonth) return [];
    return allEarnedDates
      .filter((d: any) => {
        const notUsed = !usedEarnedDates.has(d.date);
        const inMonth = d.date.startsWith(targetMonthPrefix);
        const onOrBeforeFromDate = form.start_date ? d.date <= form.start_date : true;
        return notUsed && inMonth && onOrBeforeFromDate;
      })
      .sort((a: any, b: any) => b.date.localeCompare(a.date));
  }, [allEarnedDates, usedEarnedDates, targetMonthPrefix, form.start_date, isCurrentOrFutureMonth]);

  const monthEarnedHours = useMemo(() => {
    const monthEarned = allEarnedDates
      .filter((d: any) => d.date.startsWith(targetMonthPrefix))
      .reduce((sum: number, d: any) => sum + (d.compOffHours || 0), 0);
    return Math.round(monthEarned * 10) / 10;
  }, [allEarnedDates, targetMonthPrefix]);

  const monthConsumedHours = useMemo(() => {
    const coType = types.find((t: any) => t.code === 'CO');
    if (!coType) return 0;
    const coRequests = requests.filter((r: any) => r.leave_type_id === coType.id && r.status !== 'rejected');
    let consumed = 0;
    coRequests.forEach((req: any) => {
      const matchDate = req.reason?.match(/\[(?:Earned|Comp Off Date):\s*(\d{4}-\d{2}-\d{2})/i);
      const isForThisMonth = matchDate ? matchDate[1].startsWith(targetMonthPrefix) : (req.start_date && req.start_date.startsWith(targetMonthPrefix));
      if (isForThisMonth) {
        const matchHrs = req.reason?.match(/\[Comp Off:\s*(\d+)\s*hrs\]/i);
        if (matchHrs && matchHrs[1]) {
          consumed += Number(matchHrs[1]);
        } else {
          consumed += (req.days || 1) >= 1 ? 8 : 4;
        }
      }
    });
    return consumed;
  }, [requests, types, targetMonthPrefix]);

  const monthAvailableHours = Math.max(0, monthEarnedHours - monthConsumedHours);
  const availableCompOffHours = Math.max(0, compOffEarnedHours - compOffConsumedHours);

  const selectedEarnedObj = availableEarnedDates.find((d: any) => d.date === selectedEarnedDate) || availableEarnedDates[0] || null;

  useEffect(() => {
    if (!form.start_date) return;
    const chosenType = types.find((t: any) => t.id === form.leave_type_id);
    if (chosenType?.code === 'CL' || chosenType?.code === 'EL') {
      const att = dailyAttendanceMap?.get(form.start_date);
      if (att?.isHalfDay) {
        setForm((prev: any) => ({
          ...prev,
          end_date: prev.start_date,
        }));
      }
    }
  }, [form.start_date, form.leave_type_id, dailyAttendanceMap, types]);

  const submit = useMutation({
    mutationFn: async (requestsToInsert: any[]) => {
      const empUuid = employeeId;
      if (!empUuid) throw new Error("Employee ID missing");
      if (!form.start_date || !form.end_date) throw new Error("Dates missing");

      let attachment_url: string | null = null;
      if (attachment) {
        const ext = attachment.name.split('.').pop();
        const path = `leave-attachments/${empUuid}/${Date.now()}.${ext}`;
        const { error: upErr } = await supabase.storage.from("hr-documents").upload(path, attachment);
        if (upErr) throw new Error("Proof upload failed: " + upErr.message);
        const { data: urlData } = supabase.storage.from("hr-documents").getPublicUrl(path);
        attachment_url = urlData?.publicUrl || null;
      }

      let currentDate = parseDateInput(form.start_date);

      for (const req of requestsToInsert) {
        const chunkStart = new Date(currentDate);
        const chunkEnd = new Date(currentDate);
        chunkEnd.setDate(chunkEnd.getDate() + Math.ceil(req.days) - 1);

        const payload: any = {
          employee_id: empUuid,
          leave_type_id: req.leave_type_id,
          start_date: toLocalDateString(chunkStart),
          end_date: toLocalDateString(chunkEnd),
          days: req.days,
          reason: req.reason || form.reason || null,
          attachment_url: attachment_url || null,
          status: "pending"
        };

        const { error } = await (supabase as any).from("hr_leave_requests").insert(payload);
        if (error) throw error;

        currentDate = new Date(chunkEnd);
        currentDate.setDate(currentDate.getDate() + 1);
      }
    },
    onSuccess: () => {
      toast.success("Leave request submitted successfully!");
      setForm({ leave_type_id: "", start_date: "", end_date: "", reason: "" });
      setAttachment(null);
      setConfirmModal({ isOpen: false, title: "", description: "", requestsToInsert: [] });
      qc.invalidateQueries({ queryKey: ["me-leave-balances"] });
      qc.invalidateQueries({ queryKey: ["me-leave-balances-requests"] });
      qc.invalidateQueries({ queryKey: ["me-leave-history"] });
      qc.invalidateQueries({ queryKey: ["me-el-requests-all"] });
      if (onSuccess) onSuccess();
    },
    onError: (e: any) => toast.error(e.message)
  });

  const handlePreSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const empUuid = employeeId;
      if (!empUuid) throw new Error("Employee ID missing");
      if (!form.leave_type_id) throw new Error("Please select a Leave Type");
      if (!form.start_date) throw new Error("Please select From Date");
      if (!form.end_date) throw new Error("Please select To Date");
      if (!form.reason || !form.reason.trim()) throw new Error("Please provide a Reason");

      const d1 = parseDateInput(form.start_date);
      const d2 = parseDateInput(form.end_date);
      const totalDays = Math.round((d2.getTime() - d1.getTime()) / (1000 * 3600 * 24)) + 1;
      if (isNaN(totalDays) || totalDays < 1) throw new Error("Invalid date range: To Date must be on or after From Date");

      const { data: overlappingLeaves, error: overlapErr } = await (supabase as any)
        .from("hr_leave_requests")
        .select("id, start_date, end_date, status, type:hr_leave_types(name)")
        .eq("employee_id", empUuid)
        .neq("status", "rejected")
        .lte("start_date", form.end_date)
        .gte("end_date", form.start_date);

      if (overlapErr) throw overlapErr;
      if (overlappingLeaves && overlappingLeaves.length > 0) {
        const match = overlappingLeaves[0];
        throw new Error(`You have already applied for ${match.type?.name || 'Leave'} from ${match.start_date} to ${match.end_date} (${match.status.toUpperCase()}). Overlapping leave dates are not allowed.`);
      }

      const clType = types.find((t: any) => t.code === 'CL') || { id: form.leave_type_id, code: 'CL', name: 'Casual Leave' };
      const elType = types.find((t: any) => t.code === 'EL') || { id: form.leave_type_id, code: 'EL', name: 'Earned Leave' };
      const lopType = types.find((t: any) => t.code === 'LOP') || types.find((t: any) => t.name?.toLowerCase().includes('loss of pay')) || { id: form.leave_type_id, code: 'LOP', name: 'Loss of Pay' };
      const coType = types.find((t: any) => t.code === 'CO');
      const selectedType = types.find((t: any) => t.id === form.leave_type_id);

      const getBalance = (code: string) => {
        const t = types.find((t: any) => t.code === code);
        if (!t) return 0;
        if (code === 'EL') {
          const elig = getELEligibility(hireDate);
          if (!elig.isEligible) return 0;
          const systemLiveYear = 2026;
          const currentYr = new Date().getFullYear();
          const yearsSinceLive = Math.max(0, currentYr - systemLiveYear + 1);
          const accruedYears = Math.min(elig.completedYears, yearsSinceLive);
          const totalAccrued = accruedYears * 12;
          const totalConsumed = allTimeELRequests.reduce((sum: number, r: any) => sum + (r.days || 0), 0);
          const totalEncashed = allTimeElGainRequestsInForm
            .filter((r: any) => r.status !== "rejected")
            .reduce((sum: number, r: any) => sum + Number(r.requested_el_days || 0), 0);
          return Math.min(MAX_EL_CARRY_FORWARD, Math.max(0, totalAccrued - totalConsumed - totalEncashed));
        }
        const balRow = balances.find((b: any) => b.leave_type_id === t.id);
        const used = requests.filter((r: any) => r.leave_type_id === t.id).reduce((sum: number, r: any) => sum + (r.days || 0), 0);
        let initialBal = balRow ? balRow.balance : (['CL'].includes(code) ? (t.max_days_per_year || 0) : 0);
        return Math.max(0, initialBal - used);
      };

      let elBal = getBalance('EL');
      let requestsToInsert: any[] = [];
      let shouldConfirm = false;
      let confirmTitle = "";
      let confirmDesc = "";

      const isHalfDayAttendance = (['CL', 'EL', 'CO'].includes(selectedType?.code)) && (dailyAttendanceMap?.get(form.start_date)?.isHalfDay || false);
      const requestedDays = isHalfDayAttendance ? 0.5 : totalDays;

      if (selectedType?.code === 'CL') {
        const reqYear = d1.getFullYear();
        const reqMonth = d1.getMonth() + 1;
        const accruedCL = Math.min(12, reqMonth);
        const yearEndForMonth = `${reqYear}-${String(reqMonth).padStart(2, '0')}-${String(new Date(reqYear, reqMonth, 0).getDate()).padStart(2, '0')}`;

        const { data: clTypesInDb } = await (supabase as any).from("hr_leave_types").select("id").eq("code", "CL");
        const clTypeIds = (clTypesInDb || []).map((t: any) => t.id);
        if (clType.id && !clTypeIds.includes(clType.id)) clTypeIds.push(clType.id);

        const { data: existingCL, error: clErr } = await (supabase as any).from("hr_leave_requests")
          .select("id, days, start_date, end_date")
          .eq("employee_id", empUuid)
          .in("leave_type_id", clTypeIds)
          .gte("start_date", `${reqYear}-01-01`)
          .lte("start_date", yearEndForMonth)
          .neq("status", "rejected");

        if (clErr) throw clErr;

        const clUsedYTD = (existingCL || []).reduce((sum: number, r: any) => sum + (r.days || 0), 0);
        const maxAllowedCL = Math.max(0, accruedCL - clUsedYTD);
        if (requestedDays > maxAllowedCL) {
          if (maxAllowedCL <= 0) {
            requestsToInsert.push({ leave_type_id: lopType.id, days: requestedDays });
            shouldConfirm = true;
            confirmTitle = "Casual Leave (CL) Limit Reached";
            confirmDesc = `You have used all accrued Casual Leave (CL) day(s) up to this month (${clUsedYTD} used, 0 available). Do you want to apply these ${requestedDays} day(s) as Loss of Pay (LOP) instead?`;
          } else if (maxAllowedCL < 1) {
            // e.g. 0.5 CL available, but user is applying for a full day (>= 1.0 day)
            requestsToInsert.push({ leave_type_id: lopType.id, days: requestedDays });
            shouldConfirm = true;
            confirmTitle = "Casual Leave (CL) Insufficient for Full Day";
            confirmDesc = `You have only ${maxAllowedCL} Casual Leave (CL) available, which can only be applied for a 0.5 Half Day leave. Since you are applying for a full day (${requestedDays} day(s)), do you want to apply ${requestedDays} day(s) as Loss of Pay (LOP)?`;
          } else {
            // maxAllowedCL >= 1, but requestedDays is larger (e.g. 2 days requested with 1 or 1.5 available)
            const wholeCL = Math.floor(maxAllowedCL);
            const remainingLOP = requestedDays - wholeCL;
            requestsToInsert.push({ leave_type_id: clType.id, days: wholeCL });
            if (remainingLOP > 0) {
              requestsToInsert.push({ leave_type_id: lopType.id, days: remainingLOP });
            }
            shouldConfirm = true;
            confirmTitle = "Casual Leave (CL) Accrual Limit Exceeded";
            confirmDesc = `You have ${maxAllowedCL} CL day(s) available up to this month. Do you want to apply ${wholeCL} day(s) as Casual Leave (CL) and the remaining ${remainingLOP} day(s) as Loss of Pay (LOP)?`;
          }
        } else {
          requestsToInsert.push({
            leave_type_id: clType.id,
            days: requestedDays,
            reason: isHalfDayAttendance ? `[Half Day] ${form.reason?.trim() || ""}`.trim() : form.reason
          });
        }
      } else if (selectedType?.code === 'EL') {
        const elig = getELEligibility(hireDate);
        if (!elig.isEligible) { elBal = 0; }

        const maxAllowedEL = Math.min(12, Math.max(0, elBal));

        if (requestedDays > 12) {
          if (maxAllowedEL > 0) {
            requestsToInsert.push({ leave_type_id: elType.id, days: maxAllowedEL });
            requestsToInsert.push({ leave_type_id: lopType.id, days: requestedDays - maxAllowedEL });
            shouldConfirm = true;
            if (elBal >= 12) {
              confirmTitle = "Maximum EL Limit (12 Days)";
              confirmDesc = `You can apply a maximum of 12 Earned Leave (EL) days per request. Do you want to apply 12 day(s) as EL and the remaining ${requestedDays - 12} day(s) as Loss of Pay (LOP)?`;
            } else {
              confirmTitle = "EL Balance Exceeded";
              confirmDesc = `You only have ${elBal} Earned Leave (EL) day(s) remaining (maximum allowed is 12). Do you want to apply ${elBal} day(s) as EL and the remaining ${requestedDays - elBal} day(s) as Loss of Pay (LOP)?`;
            }
          } else {
            requestsToInsert.push({ leave_type_id: lopType.id, days: requestedDays });
            shouldConfirm = true;
            confirmTitle = "EL Exhausted / Not Eligible";
            confirmDesc = `You have 0 Earned Leave (EL) days available${!elig.isEligible ? " (EL requires 1 year of service)" : ""}. Do you want to apply all ${requestedDays} day(s) as Loss of Pay (LOP)?`;
          }
        } else if (requestedDays > elBal) {
          if (elBal > 0) {
            requestsToInsert.push({ leave_type_id: elType.id, days: elBal });
            requestsToInsert.push({ leave_type_id: lopType.id, days: requestedDays - elBal });
            shouldConfirm = true;
            confirmTitle = "EL Balance Exceeded";
            confirmDesc = `You only have ${elBal} Earned Leave (EL) day(s) remaining. Do you want to apply ${elBal} day(s) as EL and the remaining ${requestedDays - elBal} day(s) as Loss of Pay (LOP)?`;
          } else {
            requestsToInsert.push({ leave_type_id: lopType.id, days: requestedDays });
            shouldConfirm = true;
            confirmTitle = "EL Exhausted / Not Eligible";
            confirmDesc = `You have 0 Earned Leave (EL) days available${!elig.isEligible ? " (EL requires 1 year of service)" : ""}. Do you want to apply all ${requestedDays} day(s) as Loss of Pay (LOP)?`;
          }
        } else {
          requestsToInsert.push({
            leave_type_id: elType.id,
            days: requestedDays,
            reason: isHalfDayAttendance ? `[Half Day] ${form.reason?.trim() || ""}`.trim() : form.reason
          });
        }
      } else if (selectedType?.code === 'CO') {
        const currentMonthPrefix = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, "0")}`;
        if (form.start_date.slice(0, 7) >= currentMonthPrefix) {
          throw new Error("Comp Off can only be applied for previous months, not the current or future month.");
        }
        if (!availableEarnedDates.length) {
          throw new Error(`You do not have any available earned Comp Off dates on or before ${form.start_date} in this month.`);
        }
        const earnedToUse = availableEarnedDates.find((d: any) => d.date === selectedEarnedDate) || availableEarnedDates[0];
        if (!earnedToUse) throw new Error("Please select an available earned Comp Off date.");

        const exactTime = earnedToUse.exactTimeStr || (earnedToUse.compOffHours ? `${earnedToUse.compOffHours} hrs` : "4 hrs");
        const coDays = isHalfDayAttendance ? 0.5 : (earnedToUse.eligibleDays || 0.5);
        requestsToInsert.push({
          leave_type_id: coType.id,
          days: coDays,
          reason: `[Earned: ${earnedToUse.date} | ${exactTime}]${isHalfDayAttendance ? " [Half Day]" : ""} ${form.reason?.trim() || ""}`.trim()
        });
      } else {
        requestsToInsert.push({ leave_type_id: selectedType.id, days: totalDays, reason: form.reason });
      }

      requestsToInsert = requestsToInsert.filter(req => req.days > 0);
      if (shouldConfirm) {
        setConfirmModal({ isOpen: true, title: confirmTitle, description: confirmDesc, requestsToInsert });
      } else {
        submit.mutate(requestsToInsert);
      }
    } catch (e: any) {
      toast.error(e.message || "Failed to process leave request");
    }
  };

  const selectedType = types.find((t: any) => t.id === form.leave_type_id);
  const selectedDateAttendance = form.start_date ? dailyAttendanceMap?.get(form.start_date) : null;
  const isHalfDayOnSelectedDate = selectedDateAttendance?.isHalfDay || false;

  if (confirmModal.isOpen) {
    return (
      <div className="w-full bg-card border-2 border-amber-500/40 rounded-lg p-5 shadow-lg animate-in fade-in zoom-in-95 duration-200">
        <div className="flex items-start gap-3.5">
          <div className="p-2.5 bg-amber-500/10 text-amber-600 dark:text-amber-400 rounded-full shrink-0 mt-0.5">
            <AlertCircle className="w-6 h-6" />
          </div>
          <div className="space-y-2 flex-1">
            <h3 className="text-base font-bold text-foreground">
              {confirmModal.title}
            </h3>
            <p className="text-sm text-muted-foreground leading-relaxed">
              {confirmModal.description}
            </p>

            <div className="mt-4 p-3.5 bg-muted/50 rounded-md border border-border/70 text-xs space-y-2">
              <div className="font-semibold text-foreground">Requested Breakdown:</div>
              <div className="grid grid-cols-1 gap-2">
                {confirmModal.requestsToInsert.map((req, idx) => {
                  const typeObj = types.find((t: any) => t.id === req.leave_type_id);
                  const isLop = typeObj?.code === 'LOP';
                  return (
                    <div key={idx} className="flex justify-between items-center py-1.5 px-2.5 rounded bg-background border border-border/60">
                      <span className="font-medium text-foreground">
                        • {typeObj?.name || 'Leave'} ({typeObj?.code || 'REQ'}):
                      </span>
                      <span className={`font-bold px-2 py-0.5 rounded text-xs ${isLop ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-900/50' : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-900/50'}`}>
                        {req.days} Day(s)
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        <div className="flex justify-end items-center gap-3 mt-6 pt-4 border-t border-border">
          <Button
            type="button"
            variant="outline"
            onClick={() => setConfirmModal({ isOpen: false, title: "", description: "", requestsToInsert: [] })}
          >
            Cancel
          </Button>
          <Button
            type="button"
            className="bg-amber-600 hover:bg-amber-700 text-white font-semibold shadow-sm"
            onClick={() => submit.mutate(confirmModal.requestsToInsert)}
            disabled={submit.isPending}
          >
            Confirm &amp; Submit
          </Button>
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="w-full bg-card border border-border rounded-lg p-5 shadow-sm animate-in fade-in slide-in-from-bottom-2 duration-300">
        <h2 className="text-lg font-bold mb-4 border-b border-border pb-2">Apply for Leave</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="text-xs font-medium text-muted-foreground mb-1.5 block">Leave Type <span className="text-red-500">*</span></label>
            <Select
              value={form.leave_type_id}
              onValueChange={v => {
                const chosen = types.find((t: any) => t.id === v);
                if (['CL', 'EL', 'CO'].includes(chosen?.code) && form.start_date) {
                  const att = dailyAttendanceMap?.get(form.start_date);
                  if (att?.isHalfDay) {
                    setForm({ ...form, leave_type_id: v, end_date: form.start_date });
                    return;
                  }
                }
                setForm({ ...form, leave_type_id: v });
                if (chosen?.code === 'CO' && availableEarnedDates.length > 0 && !selectedEarnedDate) {
                  setSelectedEarnedDate(availableEarnedDates[0].date);
                }
              }}
            >
              <SelectTrigger className="h-9"><SelectValue placeholder="Select type..." /></SelectTrigger>
              <SelectContent>
                {types.filter((t: any) => ['CL', 'EL', 'CO'].includes(t.code)).map((t: any) => <SelectItem key={t.id} value={t.id}>{t.name} ({t.code})</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div>
            <label className="text-xs font-medium text-muted-foreground mb-1.5 block">From Date <span className="text-red-500">*</span></label>
            <Input
              type="date"
              max={selectedType?.code === 'CO' ? prevMonthEnd : undefined}
              className="h-9"
              value={form.start_date}
              onChange={e => {
                const newDate = e.target.value;
                const att = dailyAttendanceMap?.get(newDate);
                const isHD = att?.isHalfDay || false;

                if (isHD && ['CL', 'EL', 'CO'].includes(selectedType?.code)) {
                  setForm({
                    ...form,
                    start_date: newDate,
                    end_date: newDate
                  });
                } else {
                  setForm({
                    ...form,
                    start_date: newDate,
                    end_date: (selectedType?.code === 'CO') ? newDate : (form.end_date || newDate)
                  });
                }
              }}
            />
          </div>
          <div>
            <label className="text-xs font-medium text-muted-foreground mb-1.5 block">To Date <span className="text-red-500">*</span></label>
            <Input
              type="date"
              max={selectedType?.code === 'CO' ? prevMonthEnd : undefined}
              className="h-9"
              value={isHalfDayOnSelectedDate && ['CL', 'EL', 'CO'].includes(selectedType?.code) ? form.start_date : form.end_date}
              disabled={selectedType?.code === 'CO' || (isHalfDayOnSelectedDate && ['CL', 'EL', 'CO'].includes(selectedType?.code))}
              onChange={e => setForm({ ...form, end_date: e.target.value })}
            />
          </div>

          {isHalfDayOnSelectedDate && ['CL', 'EL', 'CO'].includes(selectedType?.code) && (
            <div className="md:col-span-3 bg-amber-500/10 border border-amber-500/30 rounded-lg p-3 flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200 animate-in fade-in">
              <AlertCircle className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400 mt-0.5" />
              <div className="space-y-0.5">
                <div className="font-bold text-foreground">
                  Half Day Attendance Detected for {form.start_date} {selectedDateAttendance?.exactTimeStr ? `(Recorded: ${selectedDateAttendance.exactTimeStr})` : ""}
                </div>
                <p className="text-muted-foreground">
                  Leave is automatically applied for <strong>Half Day (0.5 Day)</strong>. When approved, only <strong>0.5 days</strong> will be deducted from your {selectedType?.name} balance, and payroll will credit the day as a full paid day (no LOP).
                </p>
              </div>
            </div>
          )}

          {selectedType?.code === 'CO' && (
            <div className={`md:col-span-3 border rounded-lg p-4 space-y-3 ${isCurrentOrFutureMonth ? "bg-rose-50/60 dark:bg-rose-950/30 border-rose-200 dark:border-rose-900/50" : "bg-indigo-50/50 dark:bg-indigo-950/20 border-indigo-200 dark:border-indigo-800/60"}`}>
              {!form.start_date ? (
                <div className="flex items-center gap-2.5 text-indigo-800 dark:text-indigo-300 font-medium text-xs py-1">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>Select a From Date in a previous month to view available Comp Off balance and earned dates.</span>
                </div>
              ) : isCurrentOrFutureMonth ? (
                <div className="flex items-center gap-2.5 text-rose-600 dark:text-rose-400 font-semibold text-sm py-1">
                  <AlertCircle className="w-5 h-5 shrink-0" />
                  <span>Comp Off cannot be applied for current or future months. Please select a previous month date.</span>
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <div>
                      <span className="text-xs font-bold text-indigo-900 dark:text-indigo-200 block">
                        Comp Off Balance & Available Dates ({targetMonthLabel})
                      </span>
                      <span className="text-xs text-muted-foreground">
                        Earned: <strong>{monthEarnedHours} hrs</strong> · Used: <strong>{monthConsumedHours} hrs</strong> · Available: <strong className="text-indigo-600 dark:text-indigo-400">{monthAvailableHours} hrs</strong> ({availableEarnedDates.length} Unused Date{availableEarnedDates.length === 1 ? '' : 's'})
                      </span>
                    </div>
                    <div>
                      {availableEarnedDates.length === 0 ? (
                        <span className="text-xs font-semibold text-rose-600 bg-rose-50 dark:bg-rose-950/40 px-2 py-1 rounded border border-rose-200">
                          No Unused Comp Off Dates in {targetMonthLabel}
                        </span>
                      ) : (
                        <span className="text-xs font-semibold text-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 px-2 py-1 rounded border border-emerald-200">
                          {availableEarnedDates.length} Date(s) Eligible in {targetMonthLabel}
                        </span>
                      )}
                    </div>
                  </div>

                  {availableEarnedDates.length > 0 ? (
                    <div className="pt-2 border-t border-indigo-200/60 dark:border-indigo-800/40 grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
                      <div>
                        <label className="text-xs font-semibold text-foreground mb-1 block">
                          Select Earned Date to Redeem ({targetMonthLabel}) <span className="text-red-500">*</span>
                        </label>
                        <Select
                          value={selectedEarnedDate || availableEarnedDates[0]?.date}
                          onValueChange={(v) => setSelectedEarnedDate(v)}
                        >
                          <SelectTrigger className="h-9">
                            <SelectValue placeholder="Select earned date..." />
                          </SelectTrigger>
                          <SelectContent>
                            {availableEarnedDates.map((item: any) => (
                              <SelectItem key={item.date} value={item.date}>
                                {item.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      {selectedEarnedObj && (
                        <div className="p-2.5 rounded-md bg-background border border-border text-xs space-y-1">
                          <div className="flex justify-between items-center">
                            <span className="text-muted-foreground text-[11px]">Selected Earned Shift:</span>
                            <span className="font-bold text-foreground">{selectedEarnedObj.displayDate} {selectedEarnedObj.isSunday && <span className="text-indigo-600 dark:text-indigo-400 font-semibold">(Sunday)</span>}</span>
                          </div>
                          <div className="flex justify-between items-center">
                            <span className="text-muted-foreground text-[11px]">Comp Off Duration Granted:</span>
                            <strong className={selectedEarnedObj.eligibleDays === 1.0 ? "text-emerald-600 dark:text-emerald-400 font-bold" : "text-amber-600 dark:text-amber-400 font-bold"}>
                              {selectedEarnedObj.eligibleDays === 1.0 ? "1.0 Full Day (Considered Present)" : "0.5 Half Day (Considered Half Day)"}
                            </strong>
                          </div>
                          <div className="text-[10px] text-muted-foreground">
                            {selectedEarnedObj.isSunday ? "Sunday shift total work hours: " + (selectedEarnedObj.exactTimeStr || selectedEarnedObj.compOffHours + " hrs") : "Extra shift hours earned: " + (selectedEarnedObj.exactTimeStr || selectedEarnedObj.compOffHours + " hrs")} (4–6 hrs = 0.5 Day, 7–12 hrs = 1.0 Day)
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="text-xs text-rose-600 dark:text-rose-400 pt-1">
                      ⚠ You do not have any unused earned Comp Off dates in {targetMonthLabel}. Comp Off is earned on Sunday shifts (&ge; 4 hrs) or weekday shifts with Total Hours &gt; 9 hrs and extra hours &ge; 4 hrs.
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          <div className="md:col-span-3"><label className="text-xs font-medium text-muted-foreground mb-1.5 block">Reason <span className="text-red-500">*</span></label><Textarea value={form.reason} onChange={e => setForm({ ...form, reason: e.target.value })} placeholder="Please provide a valid reason..." className="min-h-[80px]" /></div>

          <div className="md:col-span-3">
            <label className="text-xs font-medium text-muted-foreground mb-1.5 block">Attachments</label>
            <label className="border-2 border-dashed border-border rounded-md p-3 text-center cursor-pointer hover:bg-muted/10 transition-colors block">
              <input type="file" className="hidden" accept=".pdf,.jpg,.jpeg,.png,.doc,.docx" onChange={e => { if (e.target.files?.[0]) setAttachment(e.target.files[0]); }} />
              <Upload className="w-4 h-4 mx-auto mb-1 text-muted-foreground" />
              <span className="text-xs text-muted-foreground">{attachment ? attachment.name : 'Click to upload files'}</span>
            </label>
            {attachment && (
              <div className="flex items-center gap-2 mt-2 text-xs">
                <span className="text-green-600 dark:text-green-400 font-medium">✓ {attachment.name}</span>
                <span className="text-muted-foreground">({(attachment.size / 1024).toFixed(1)} KB)</span>
                <button className="text-red-500 dark:text-red-400 hover:underline ml-auto" onClick={() => setAttachment(null)}>Remove</button>
              </div>
            )}
          </div>
        </div>
        <div className="flex justify-end items-center mt-6 pt-4 border-t border-border">
          <Button onClick={handlePreSubmit} disabled={submit.isPending}>Submit Request</Button>
        </div>
      </div>
    </>
  );
}

function PermissionTab({ employeeId, onSuccess }: { employeeId?: string; onSuccess?: () => void }) {
  const qc = useQueryClient();
  const [form, setForm] = useState<any>({ perm_date: "", from_time: "", to_time: "", reason: "" });
  const [alertModal, setAlertModal] = useState<{ isOpen: boolean; message: string }>({ isOpen: false, message: "" });

  const getEmpUuid = async () => {
    return employeeId || "";
  };

  const submit = useMutation({
    mutationFn: async () => {
      const empUuid = employeeId;
      if (!empUuid) throw new Error("Employee ID missing");
      const { error } = await (supabase as any).from("hr_permission_requests").insert({
        employee_id: empUuid,
        perm_date: form.perm_date,
        from_time: form.from_time,
        to_time: form.to_time,
        reason: form.reason.trim(),
        status: 'pending'
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Permission Request Submitted");
      qc.invalidateQueries({ queryKey: ["me-perm-history"] });
      setForm({ perm_date: "", from_time: "", to_time: "", reason: "" });
      onSuccess?.();
    },
    onError: (e: any) => toast.error(e.message)
  });

  const handlePreSubmit = async () => {
    try {
      if (!form.perm_date) {
        toast.error("Please select Date");
        return;
      }
      if (!form.from_time) {
        toast.error("Please select From Time");
        return;
      }
      if (!form.to_time) {
        toast.error("Please select To Time");
        return;
      }
      if (!form.reason || !form.reason.trim()) {
        toast.error("Please provide a Reason");
        return;
      }

      const empUuid = employeeId;
      if (!empUuid) throw new Error("Employee ID missing");

      // Check Duration (max 2 hours)
      const dateObj = new Date(form.perm_date);
      const [fH, fM] = form.from_time.split(':').map(Number);
      const [tH, tM] = form.to_time.split(':').map(Number);

      const start = new Date(dateObj.getFullYear(), dateObj.getMonth(), dateObj.getDate(), fH, fM);
      const end = new Date(dateObj.getFullYear(), dateObj.getMonth(), dateObj.getDate(), tH, tM);

      if (end <= start) {
        toast.error("To Time must be after From Time");
        return;
      }

      const diffHrs = (end.getTime() - start.getTime()) / (1000 * 60 * 60);
      if (diffHrs > 2) {
        setAlertModal({ isOpen: true, message: "Permission duration cannot exceed 2 hours per request." });
        return;
      }

      // Check Monthly Limit (max 2 requests per month)
      const year = dateObj.getFullYear();
      const monthStr = String(dateObj.getMonth() + 1).padStart(2, '0');
      const startOfMonth = `${year}-${monthStr}-01`;
      const endOfMonth = new Date(year, dateObj.getMonth() + 1, 0).toISOString().split('T')[0];

      const { data: existing, error } = await (supabase as any).from("hr_permission_requests")
        .select("id")
        .eq("employee_id", empUuid)
        .gte("perm_date", startOfMonth)
        .lte("perm_date", endOfMonth)
        .neq("status", "rejected");

      if (error) throw error;

      if (existing && existing.length >= 2) {
        setAlertModal({ isOpen: true, message: "You have already reached the maximum limit of 2 permission requests for this month." });
        return;
      }

      submit.mutate();
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  if (alertModal.isOpen) {
    return (
      <div className="w-full bg-card border-2 border-destructive/40 rounded-lg p-5 shadow-lg animate-in fade-in zoom-in-95 duration-200">
        <div className="flex items-start gap-3.5">
          <div className="p-2.5 bg-destructive/10 text-destructive rounded-full shrink-0 mt-0.5">
            <AlertCircle className="w-6 h-6" />
          </div>
          <div className="space-y-2 flex-1">
            <h3 className="text-base font-bold text-destructive">
              Request Not Allowed
            </h3>
            <p className="text-sm text-foreground leading-relaxed">
              {alertModal.message}
            </p>
          </div>
        </div>
        <div className="flex justify-end mt-6 pt-4 border-t border-border">
          <Button variant="outline" onClick={() => setAlertModal({ isOpen: false, message: "" })}>
            Close
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full bg-card border border-border rounded-lg p-5 shadow-sm animate-in fade-in slide-in-from-bottom-2 duration-300">
      <div className="flex items-center justify-between border-b border-border mb-4 pb-2">
        <h2 className="text-lg font-bold">Request Permission</h2>
        <div className="bg-blue-50 dark:bg-blue-950/300/10 text-blue-500 dark:text-blue-400 px-3 py-1 rounded-md text-xs flex items-center gap-1 font-medium border border-blue-500/20">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          Max 2 hrs/request, 2 requests/month.
        </div>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div><label className="text-xs font-medium text-muted-foreground mb-1.5 block">Date <span className="text-red-500">*</span></label><Input type="date" className="h-9" value={form.perm_date} onChange={e => setForm({ ...form, perm_date: e.target.value })} /></div>
        <div><label className="text-xs font-medium text-muted-foreground mb-1.5 block">From Time <span className="text-red-500">*</span></label><Input type="time" className="h-9" value={form.from_time} onChange={e => setForm({ ...form, from_time: e.target.value })} /></div>
        <div><label className="text-xs font-medium text-muted-foreground mb-1.5 block">To Time <span className="text-red-500">*</span></label><Input type="time" className="h-9" value={form.to_time} onChange={e => setForm({ ...form, to_time: e.target.value })} /></div>
        <div className="md:col-span-3"><label className="text-xs font-medium text-muted-foreground mb-1.5 block">Reason <span className="text-red-500">*</span></label><Textarea value={form.reason} onChange={e => setForm({ ...form, reason: e.target.value })} placeholder="Reason for permission..." className="min-h-[80px]" /></div>
      </div>
      <div className="flex justify-end items-center mt-6 pt-4 border-t border-border">
        <Button onClick={handlePreSubmit} disabled={submit.isPending}>Submit Request</Button>
      </div>
    </div>
  );
}

function OnDutyTab({ employeeId, onSuccess }: { employeeId?: string; onSuccess?: () => void }) {
  const qc = useQueryClient();
  const [form, setForm] = useState<any>({ od_date: "", purpose: "", location: "" });

  const targetUuid = employeeId;

  // Fetch biometric transactions to detect Half Day attendance
  const { data: myTransactions = [] } = useQuery({
    queryKey: ["me-od-transactions", targetUuid],
    enabled: !!targetUuid,
    queryFn: async () => {
      if (!targetUuid) return [];
      try {
        const year = new Date().getFullYear();
        const startDateTime = `${year}-01-01 00:00:00`;
        const endDateTime = `${year}-12-31 23:59:59`;
        const res = await fetchVendorTransactions({
          empCode: targetUuid,
          startTime: startDateTime,
          endTime: endDateTime,
          pageSize: 10000
        });
        const rawTxList = res?.data || (Array.isArray(res) ? res : []);
        return rawTxList.filter((tx: any) => String(tx.emp_code || "").toUpperCase() === targetUuid.toUpperCase());
      } catch (e) {
        return [];
      }
    }
  });

  const dailyAttendanceMap = useMemo(() => {
    const map = new Map<string, { isHalfDay: boolean; exactTimeStr: string }>();
    if (!myTransactions.length) return map;

    const directPunchesByDate = new Map<string, Date[]>();
    myTransactions.forEach((p: any) => {
      if (!p.punch_time) return;
      if (!isDesignatedPunchForEmployee(p, { sourceTable: "vme_staff", isStaff: true, location: "Factory" }).isEligible) return;
      const d = new Date(p.punch_time);
      if (isNaN(d.getTime())) return;
      const dStr = format(d, "yyyy-MM-dd");
      if (!directPunchesByDate.has(dStr)) directPunchesByDate.set(dStr, []);
      directPunchesByDate.get(dStr)!.push(d);
    });

    directPunchesByDate.forEach((pList, dStr) => {
      pList.sort((a, b) => a.getTime() - b.getTime());
      const fIn = pList[0];
      const lOut = pList.length > 1 ? pList[pList.length - 1] : null;
      if (fIn && lOut && lOut > fIn) {
        const grossMs = lOut.getTime() - fIn.getTime();
        const grossHrs = grossMs / (1000 * 60 * 60);
        if (grossHrs >= 1.0 && grossHrs < 5.0) {
          const fullH = Math.floor(grossHrs);
          const fullM = Math.floor((grossMs % (1000 * 60 * 60)) / (1000 * 60));
          const exactTimeStr = fullM > 0 ? `${fullH}h ${fullM}m` : `${fullH}h`;
          map.set(dStr, { isHalfDay: true, exactTimeStr });
        }
      }
    });

    return map;
  }, [myTransactions]);

  const selectedDateAttendance = form.od_date ? dailyAttendanceMap.get(form.od_date) : null;
  const isHalfDayOnSelectedDate = selectedDateAttendance?.isHalfDay || false;

  const submit = useMutation({
    mutationFn: async () => {
      const empUuid = employeeId;
      if (!empUuid) throw new Error("Employee ID missing");
      const isHalfDay = isHalfDayOnSelectedDate;
      const purposeText = isHalfDay ? `[Half Day] ${form.purpose.trim()}` : form.purpose.trim();
      const { error } = await (supabase as any).from("hr_od_requests").insert({
        employee_id: empUuid,
        od_date: form.od_date,
        location: form.location.trim(),
        purpose: purposeText,
        status: 'pending'
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("OD Request Submitted");
      qc.invalidateQueries({ queryKey: ["me-od-history"] });
      qc.invalidateQueries({ queryKey: ["me-od-balances"] });
      qc.invalidateQueries({ queryKey: ["me-leave-history"] });
      qc.invalidateQueries({ queryKey: ["me-leave-balances"] });
      setForm({ od_date: "", purpose: "", location: "" });
      onSuccess?.();
    },
    onError: (e: any) => toast.error(e.message)
  });

  const handlePreSubmit = async () => {
    try {
      if (!form.od_date) {
        toast.error("Please select Date");
        return;
      }
      if (!form.location || !form.location.trim()) {
        toast.error("Please enter Location / Customer Name");
        return;
      }
      if (!form.purpose || !form.purpose.trim()) {
        toast.error("Please enter Purpose / Task");
        return;
      }

      const empUuid = employeeId;
      if (!empUuid) throw new Error("Employee ID missing");

      const { data: existingOD } = await (supabase as any)
        .from("hr_od_requests")
        .select("id, od_date, status")
        .eq("employee_id", empUuid)
        .eq("od_date", form.od_date)
        .neq("status", "rejected");

      if (existingOD && existingOD.length > 0) {
        throw new Error(`You have already submitted an On Duty (OD) request for ${form.od_date} (Status: ${existingOD[0].status.toUpperCase()}).`);
      }

      const { data: overlappingLeaveForOD } = await (supabase as any)
        .from("hr_leave_requests")
        .select("id, start_date, end_date, status, type:hr_leave_types(name)")
        .eq("employee_id", empUuid)
        .neq("status", "rejected")
        .lte("start_date", form.od_date)
        .gte("end_date", form.od_date);

      if (overlappingLeaveForOD && overlappingLeaveForOD.length > 0) {
        const match = overlappingLeaveForOD[0];
        throw new Error(`You have already applied for ${match.type?.name || 'Leave'} on ${form.od_date} (Status: ${match.status.toUpperCase()}). Cannot apply for OD on the same date.`);
      }

      submit.mutate();
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  return (
    <div className="w-full bg-card border border-border rounded-lg p-5 shadow-sm animate-in fade-in slide-in-from-bottom-2 duration-300">
      <h2 className="text-lg font-bold mb-4 border-b border-border pb-2">Apply for On Duty (OD)</h2>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div><label className="text-xs font-medium text-muted-foreground mb-1.5 block">Date <span className="text-red-500">*</span></label><Input type="date" className="h-9" value={form.od_date} onChange={e => setForm({ ...form, od_date: e.target.value })} /></div>
        <div><label className="text-xs font-medium text-muted-foreground mb-1.5 block">Location / Customer Name <span className="text-red-500">*</span></label><Input className="h-9" value={form.location} onChange={e => setForm({ ...form, location: e.target.value })} placeholder="e.g. DLF Site, Client Meeting" /></div>
        <div className="md:col-span-2"><label className="text-xs font-medium text-muted-foreground mb-1.5 block">Purpose / Task <span className="text-red-500">*</span></label><Textarea value={form.purpose} onChange={e => setForm({ ...form, purpose: e.target.value })} placeholder="Details of the OD assignment..." className="min-h-[80px]" /></div>

        {isHalfDayOnSelectedDate && (
          <div className="md:col-span-2 bg-amber-500/10 border border-amber-500/30 rounded-lg p-3 flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200 animate-in fade-in">
            <AlertCircle className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400 mt-0.5" />
            <div className="space-y-0.5">
              <div className="font-bold text-foreground">
                Half Day Attendance Detected for {form.od_date} {selectedDateAttendance?.exactTimeStr ? `(Recorded: ${selectedDateAttendance.exactTimeStr})` : ""}
              </div>
              <p className="text-muted-foreground">
                On Duty is applied for <strong>Half Day (0.5 Day)</strong>. When approved, payroll will credit this as a full paid day (no LOP deduction).
              </p>
            </div>
          </div>
        )}
      </div>
      <div className="flex justify-between items-center mt-6 pt-4 border-t border-border">
        <div className="text-sm text-muted-foreground">Workflow: <span className="font-medium text-foreground">Manager</span> <ArrowRight className="w-3 h-3 inline mx-1" /> <span className="font-medium text-foreground">HR</span></div>
        <Button onClick={handlePreSubmit} disabled={submit.isPending}>Submit Request</Button>
      </div>
    </div>
  );
}

function SickLeaveTab({ employeeId, onSuccess }: { employeeId?: string; onSuccess?: () => void }) {
  const qc = useQueryClient();
  const [form, setForm] = useState<any>({ start_date: "", end_date: "", reason: "" });
  const [attachment, setAttachment] = useState<File | null>(null);

  const targetUuid = employeeId;

  // Fetch biometric transactions to detect Half Day attendance
  const { data: myTransactions = [] } = useQuery({
    queryKey: ["me-sl-transactions", targetUuid],
    enabled: !!targetUuid,
    queryFn: async () => {
      if (!targetUuid) return [];
      try {
        const year = new Date().getFullYear();
        const startDateTime = `${year}-01-01 00:00:00`;
        const endDateTime = `${year}-12-31 23:59:59`;
        const res = await fetchVendorTransactions({
          empCode: targetUuid,
          startTime: startDateTime,
          endTime: endDateTime,
          pageSize: 10000
        });
        const rawTxList = res?.data || (Array.isArray(res) ? res : []);
        return rawTxList.filter((tx: any) => String(tx.emp_code || "").toUpperCase() === targetUuid.toUpperCase());
      } catch (e) {
        return [];
      }
    }
  });

  const dailyAttendanceMap = useMemo(() => {
    const map = new Map<string, { isHalfDay: boolean; exactTimeStr: string }>();
    if (!myTransactions.length) return map;

    const directPunchesByDate = new Map<string, Date[]>();
    myTransactions.forEach((p: any) => {
      if (!p.punch_time) return;
      const d = new Date(p.punch_time);
      if (isNaN(d.getTime())) return;
      const dStr = format(d, "yyyy-MM-dd");
      if (!directPunchesByDate.has(dStr)) directPunchesByDate.set(dStr, []);
      directPunchesByDate.get(dStr)!.push(d);
    });

    directPunchesByDate.forEach((pList, dStr) => {
      pList.sort((a, b) => a.getTime() - b.getTime());
      const fIn = pList[0];
      const lOut = pList.length > 1 ? pList[pList.length - 1] : null;
      if (fIn && lOut && lOut > fIn) {
        const grossMs = lOut.getTime() - fIn.getTime();
        const grossHrs = grossMs / (1000 * 60 * 60);
        if (grossHrs >= 1.0 && grossHrs < 5.0) {
          const fullH = Math.floor(grossHrs);
          const fullM = Math.floor((grossMs % (1000 * 60 * 60)) / (1000 * 60));
          const exactTimeStr = fullM > 0 ? `${fullH}h ${fullM}m` : `${fullH}h`;
          map.set(dStr, { isHalfDay: true, exactTimeStr });
        }
      }
    });

    return map;
  }, [myTransactions]);

  const isSingleDateSelected = form.start_date && form.end_date && form.start_date === form.end_date;
  const selectedDateAttendance = form.start_date ? dailyAttendanceMap.get(form.start_date) : null;
  const isHalfDayOnSelectedDate = Boolean(isSingleDateSelected && selectedDateAttendance?.isHalfDay);

  const { data: slType } = useQuery({
    queryKey: ["hr_leave_type_sl"],
    queryFn: async () => {
      const { data } = await (supabase as any).from("hr_leave_types").select("*").eq("code", "SL").maybeSingle();
      return data;
    }
  });

  const submit = useMutation({
    mutationFn: async () => {
      const empUuid = employeeId;
      if (!empUuid) throw new Error("Employee ID missing");
      if (!slType) throw new Error("SL leave type not configured in database.");

      const d1 = new Date(form.start_date); const d2 = new Date(form.end_date);
      let days = (d2.getTime() - d1.getTime()) / (1000 * 3600 * 24) + 1;
      if (isNaN(days) || days < 1) throw new Error("Invalid date range: To Date must be on or after From Date");

      if (isHalfDayOnSelectedDate) {
        days = 0.5;
      }

      let attachment_url: string | null = null;
      if (attachment) {
        const ext = attachment.name.split('.').pop();
        const path = `leave-attachments/${empUuid}/${Date.now()}.${ext}`;
        const { error: upErr } = await supabase.storage.from("hr-documents").upload(path, attachment);
        if (upErr) throw new Error("Proof upload failed: " + upErr.message);
        const { data: urlData } = supabase.storage.from("hr-documents").getPublicUrl(path);
        attachment_url = urlData?.publicUrl || null;
      } else if (days >= 3) {
        throw new Error("Medical Certificate is required for Sick Leave of 3 or more days.");
      }

      const reasonText = isHalfDayOnSelectedDate ? `[Half Day] ${form.reason.trim()}` : form.reason.trim();
      const payload: any = {
        employee_id: empUuid, leave_type_id: slType.id,
        start_date: form.start_date, end_date: form.end_date,
        reason: reasonText, days, status: 'pending'
      };
      if (attachment_url) payload.attachment_url = attachment_url;

      const { error } = await (supabase as any).from("hr_leave_requests").insert(payload);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Sick Leave Request Submitted");
      qc.invalidateQueries({ queryKey: ["me-leave-history"] });
      qc.invalidateQueries({ queryKey: ["me-leave-balances"] });
      qc.invalidateQueries({ queryKey: ["me-leave-balances-requests"] });
      qc.invalidateQueries({ queryKey: ["me-el-requests-all"] });
      qc.invalidateQueries({ queryKey: ["hr_leave_requests"] });
      setForm({ start_date: "", end_date: "", reason: "" });
      setAttachment(null);
      onSuccess?.();
    },
    onError: (e: any) => toast.error(e.message)
  });

  const handlePreSubmit = async () => {
    try {
      if (!form.start_date) {
        toast.error("Please select From Date");
        return;
      }
      if (!form.end_date) {
        toast.error("Please select To Date");
        return;
      }
      if (!form.reason || !form.reason.trim()) {
        toast.error("Please provide Reason (Symptoms)");
        return;
      }
      const d1 = new Date(form.start_date);
      const d2 = new Date(form.end_date);
      const days = (d2.getTime() - d1.getTime()) / (1000 * 3600 * 24) + 1;
      if (isNaN(days) || days < 1) {
        toast.error("To Date must be equal to or after From Date");
        return;
      }
      if (days >= 3 && !attachment) {
        toast.error("Medical Certificate is required for Sick Leave of 3 or more days.");
        return;
      }

      const empUuid = employeeId;
      if (!empUuid) throw new Error("Employee ID missing");

      // Check for overlapping active leave requests
      const { data: overlappingLeaves, error: overlapErr } = await (supabase as any)
        .from("hr_leave_requests")
        .select("id, start_date, end_date, status, type:hr_leave_types(name)")
        .eq("employee_id", empUuid)
        .neq("status", "rejected")
        .lte("start_date", form.end_date)
        .gte("end_date", form.start_date);

      if (overlapErr) throw overlapErr;

      if (overlappingLeaves && overlappingLeaves.length > 0) {
        const match = overlappingLeaves[0];
        throw new Error(`You have already applied for ${match.type?.name || 'Leave'} from ${match.start_date} to ${match.end_date} (Status: ${match.status.toUpperCase()}). Overlapping leave dates are not allowed.`);
      }

      submit.mutate();
    } catch (e: any) {
      toast.error(e.message);
    }
  };

  return (
    <div className="w-full bg-card border border-border rounded-lg p-5 shadow-sm animate-in fade-in slide-in-from-bottom-2 duration-300">
      <h2 className="text-lg font-bold mb-4 border-b border-border pb-2 text-green-600 dark:text-green-400">Apply for Sick Leave (SL)</h2>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div>
          <label className="text-xs font-medium text-muted-foreground mb-1.5 block">From Date <span className="text-red-500">*</span></label>
          <Input
            type="date"
            className="h-9"
            value={form.start_date}
            onChange={e => {
              const newDate = e.target.value;
              const att = dailyAttendanceMap.get(newDate);
              if (att?.isHalfDay) {
                setForm({ ...form, start_date: newDate, end_date: newDate });
              } else {
                setForm({ ...form, start_date: newDate, end_date: form.end_date || newDate });
              }
            }}
          />
        </div>
        <div>
          <label className="text-xs font-medium text-muted-foreground mb-1.5 block">To Date <span className="text-red-500">*</span></label>
          <Input
            type="date"
            className="h-9"
            value={isHalfDayOnSelectedDate ? form.start_date : form.end_date}
            disabled={isHalfDayOnSelectedDate}
            onChange={e => setForm({ ...form, end_date: e.target.value })}
          />
        </div>

        {isHalfDayOnSelectedDate && (
          <div className="md:col-span-2 bg-amber-500/10 border border-amber-500/30 rounded-lg p-3 flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200 animate-in fade-in">
            <AlertCircle className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-400 mt-0.5" />
            <div className="space-y-0.5">
              <div className="font-bold text-foreground">
                Half Day Attendance Detected for {form.start_date} {selectedDateAttendance?.exactTimeStr ? `(Recorded: ${selectedDateAttendance.exactTimeStr})` : ""}
              </div>
              <p className="text-muted-foreground">
                Sick Leave is applied for <strong>Half Day (0.5 Day)</strong>. When approved, only <strong>0.5 days</strong> will be deducted from your SL balance with no LOP deduction.
              </p>
            </div>
          </div>
        )}

        <div className="md:col-span-2"><label className="text-xs font-medium text-muted-foreground mb-1.5 block">Reason (Symptoms) <span className="text-red-500">*</span></label><Textarea value={form.reason} onChange={e => setForm({ ...form, reason: e.target.value })} placeholder="Please describe symptoms..." className="min-h-[80px]" /></div>

        <div className="md:col-span-2">
          <label className="text-xs font-medium text-muted-foreground mb-1.5 block">Medical Certificate {form.start_date && form.end_date && ((new Date(form.end_date).getTime() - new Date(form.start_date).getTime()) / (1000 * 3600 * 24) + 1 >= 3) ? <span className="text-red-500 font-semibold">(Mandatory for &ge; 3 days) *</span> : <span className="text-muted-foreground">(Required for &ge; 3 days)</span>}</label>
          <label className="border-2 border-dashed border-border rounded-md p-3 text-center cursor-pointer hover:bg-muted/10 transition-colors block">
            <input type="file" className="hidden" accept=".pdf,.jpg,.jpeg,.png" onChange={e => { if (e.target.files?.[0]) setAttachment(e.target.files[0]); }} />
            <Upload className="w-4 h-4 mx-auto mb-1 text-muted-foreground" />
            <span className="text-xs text-muted-foreground">{attachment ? attachment.name : 'Click to upload Medical Certificate'}</span>
          </label>
        </div>
      </div>
      <div className="flex justify-between items-center mt-6 pt-4 border-t border-border">
        <div className="text-sm text-muted-foreground">Workflow: <span className="font-medium text-foreground">Manager</span> <ArrowRight className="w-3 h-3 inline mx-1" /> <span className="font-medium text-foreground">HR</span></div>
        <Button onClick={handlePreSubmit} disabled={submit.isPending} className="bg-green-600 hover:bg-green-700">Submit Sick Leave</Button>
      </div>
    </div>
  );
}

// ----------------- STAFF EL GAIN (ENCASHMENT) -----------------

function roundDownToHalf(val: number): number {
  if (!isFinite(val) || val <= 0) return 0;
  return Math.floor(val * 2) / 2;
}

function ElGainTab({
  employee,
  hireDate,
  year,
  initialTab = "normal",
  onSuccess,
}: {
  employee?: any;
  hireDate: string | null;
  year?: string;
  initialTab?: "normal" | "excess";
  onSuccess?: () => void;
}) {
  const employeeId = employee?.emp_code;
  const qc = useQueryClient();
  const [activeTab, setActiveTab] = useState<"normal" | "excess">(initialTab);
  const [requestedDaysStr, setRequestedDaysStr] = useState<string>("");
  const [hasInitializedDays, setHasInitializedDays] = useState<boolean>(false);
  const [reason, setReason] = useState<string>("");

  const { data: types = [] } = useQuery({
    queryKey: ["hr_leave_types"],
    queryFn: async () => { const { data } = await (supabase as any).from("hr_leave_types").select("*"); return data || []; }
  });

  const { data: allTimeELRequests = [] } = useQuery({
    queryKey: ["me-el-requests-all", employeeId],
    enabled: !!employeeId && isValidId(employeeId),
    queryFn: async () => {
      const elType = types.find((t: any) => t.code === 'EL');
      if (!elType) return [];
      const { data } = await (supabase as any)
        .from("hr_leave_requests")
        .select("id, days")
        .eq("employee_id", employeeId)
        .eq("leave_type_id", elType.id)
        .neq("status", "rejected");
      return data || [];
    },
  });

  const { data: existingElGains = [] } = useQuery({
    queryKey: ["me-el-gain-requests", employeeId],
    enabled: !!employeeId && isValidId(employeeId),
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
    refetchInterval: 5000,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("hr_el_gain_requests")
        .select("*")
        .eq("employee_id", employeeId)
        .order("created_at", { ascending: false });
      if (error) return [];
      return data || [];
    },
  });

  const { rawEL, usableEL, excessEL } = useMemo(() => {
    const elig = getELEligibility(hireDate);
    if (!elig.isEligible) return { rawEL: 0, usableEL: 0, excessEL: 0 };
    const systemLiveYear = 2026;
    const parsedYear = year ? parseInt(year, 10) : NaN;
    const currentYr = Number.isFinite(parsedYear) ? parsedYear : new Date().getFullYear();
    const yearsSinceLive = Math.max(0, currentYr - systemLiveYear + 1);
    const accruedYears = Math.min(elig.completedYears, yearsSinceLive);
    const totalAccrued = accruedYears * 12;
    const totalConsumed = allTimeELRequests.reduce((sum: number, r: any) => sum + Number(r.days || 0), 0);
    const totalEncashed = existingElGains
      .filter((r: any) => r.status !== "rejected")
      .reduce((sum: number, r: any) => sum + Number(r.requested_el_days || 0), 0);
    const raw = Math.max(0, totalAccrued - totalConsumed - totalEncashed);
    return {
      rawEL: raw,
      usableEL: Math.min(MAX_EL_CARRY_FORWARD, raw),
      excessEL: Math.max(0, raw - MAX_EL_CARRY_FORWARD),
    };
  }, [hireDate, year, allTimeELRequests, existingElGains]);

  const maxNormalEncashable = useMemo(() => roundDownToHalf(usableEL * 0.75), [usableEL]);

  useEffect(() => {
    if (!hasInitializedDays && maxNormalEncashable > 0) {
      setRequestedDaysStr(String(maxNormalEncashable));
      setHasInitializedDays(true);
    }
  }, [maxNormalEncashable, hasInitializedDays]);

  const now = new Date();
  const daysInCurrentMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const monthlyGross = Number(employee?.monthly_gross_salary || 0);
  const oneDaySalary = daysInCurrentMonth > 0 ? Math.round(monthlyGross / daysInCurrentMonth) : 0;

  const requestedDaysNum = Number(requestedDaysStr || 0);
  const totalNormalGainAmount = Math.round(Math.max(0, requestedDaysNum) * oneDaySalary);
  const totalExcessGainAmount = Math.round(Math.max(0, excessEL) * oneDaySalary);

  const submitMutation = useMutation({
    mutationFn: async () => {
      if (!employeeId) throw new Error("Employee ID missing");

      if (activeTab === "excess") {
        if (excessEL <= 0) {
          throw new Error(`No excess EL above the ${MAX_EL_CARRY_FORWARD}-day carry-forward limit.`);
        }
        const trimmedReason = reason.trim();
        const { error } = await (supabase as any).from("hr_el_gain_requests").insert({
          employee_id: employeeId,
          employee_name: employee?.full_name || employee?.name || employeeId,
          department: employee?.department || null,
          designation: employee?.designation || null,
          available_el_at_request: rawEL,
          max_encashable_el: excessEL,
          requested_el_days: excessEL,
          monthly_gross_salary: monthlyGross,
          one_day_salary: oneDaySalary,
          total_gain_amount: totalExcessGainAmount,
          reason: trimmedReason ? `[Excess EL > 75] ${trimmedReason}` : "[Excess EL > 75] Auto-moved excess EL claim",
          status: "pending_hr",
        });
        if (error) throw error;
        return;
      }

      if (usableEL <= 0 || maxNormalEncashable <= 0) {
        throw new Error("You do not have sufficient EL balance for EL Gain.");
      }
      if (!isFinite(requestedDaysNum) || requestedDaysNum <= 0) {
        throw new Error("Enter valid EL days to encash.");
      }
      if (Math.round(requestedDaysNum * 2) !== requestedDaysNum * 2) {
        throw new Error("EL days must be a whole number or .5 half-day (e.g., 5 or 5.5).");
      }
      if (requestedDaysNum > maxNormalEncashable) {
        throw new Error(`Maximum encashable EL is ${maxNormalEncashable} day(s) (75% of ${usableEL} EL).`);
      }
      const { error } = await (supabase as any).from("hr_el_gain_requests").insert({
        employee_id: employeeId,
        employee_name: employee?.full_name || employee?.name || employeeId,
        department: employee?.department || null,
        designation: employee?.designation || null,
        available_el_at_request: usableEL,
        max_encashable_el: maxNormalEncashable,
        requested_el_days: requestedDaysNum,
        monthly_gross_salary: monthlyGross,
        one_day_salary: oneDaySalary,
        total_gain_amount: totalNormalGainAmount,
        reason: reason.trim() || null,
        status: "pending_hr",
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("EL Gain request submitted to HR!");
      qc.invalidateQueries({ queryKey: ["me-el-gain-requests"] });
      qc.invalidateQueries({ queryKey: ["me-el-gain-active"] });
      qc.invalidateQueries({ queryKey: ["me-el-gain-history"] });
      qc.invalidateQueries({ queryKey: ["hr_el_gain_requests"] });
      qc.refetchQueries({ queryKey: ["me-el-gain-history"] });
      qc.refetchQueries({ queryKey: ["me-el-gain-active"] });
      qc.refetchQueries({ queryKey: ["me-el-gain-requests"] });
      if (onSuccess) onSuccess();
    },
    onError: (err: any) => {
      toast.error(err?.message || "Failed to submit EL Gain request");
    },
  });

  return (
    <div className="space-y-4">
      {/* Two Tabs: Normal EL Gain | Excess EL Gain (> 75 EL) */}
      <div className="grid grid-cols-2 rounded-lg border border-border bg-muted p-1 gap-1">
        <button
          type="button"
          onClick={() => setActiveTab("normal")}
          className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
            activeTab === "normal"
              ? "bg-primary text-primary-foreground shadow-xs"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          Normal EL Gain
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("excess")}
          className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer flex items-center justify-center gap-1.5 ${
            activeTab === "excess"
              ? "bg-emerald-600 text-white shadow-xs"
              : "text-muted-foreground hover:text-foreground"
          }`}
        >
          <span>Excess EL Gain (&gt; {MAX_EL_CARRY_FORWARD} EL)</span>
          {excessEL > 0 && (
            <span className="px-1.5 py-0.2 rounded-full bg-white/20 text-[10px] font-mono">
              {excessEL}
            </span>
          )}
        </button>
      </div>

      {activeTab === "normal" ? (
        <>
          <div className="grid grid-cols-3 gap-3 bg-muted/40 p-3 rounded-lg border border-border text-xs">
            <div>
              <div className="text-muted-foreground">Available EL</div>
              <div className="text-base font-bold font-mono text-foreground">{usableEL} Days</div>
            </div>
            <div>
              <div className="text-muted-foreground">Max 75% Encashable</div>
              <div className="text-base font-bold font-mono text-primary">{maxNormalEncashable} Days</div>
            </div>
            <div>
              <div className="text-muted-foreground">1-Day Salary ({daysInCurrentMonth}d)</div>
              <div className="text-base font-bold font-mono text-emerald-700 dark:text-emerald-400">
                ₹{oneDaySalary.toLocaleString("en-IN")}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground block">
                EL Days to Encash * (Max {maxNormalEncashable})
              </label>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  disabled={maxNormalEncashable <= 0 || requestedDaysNum <= 0.5}
                  onClick={() => {
                    const next = Math.max(0.5, Math.round((requestedDaysNum - 0.5) * 2) / 2);
                    setRequestedDaysStr(String(next));
                  }}
                  className="h-9 w-9 shrink-0 cursor-pointer"
                  title="Decrease by 0.5"
                >
                  <Minus className="w-4 h-4" />
                </Button>
                <Input
                  type="text"
                  inputMode="decimal"
                  disabled={maxNormalEncashable <= 0}
                  value={requestedDaysStr}
                  onChange={(e) => {
                    const raw = e.target.value;
                    if (raw === "") {
                      setRequestedDaysStr("");
                      return;
                    }
                    const val = raw === "." ? "0." : raw;
                    if (!/^\d*(\.5?)?$/.test(val)) return;
                    const num = Number(val);
                    if (isFinite(num) && num > maxNormalEncashable) {
                      setRequestedDaysStr(String(maxNormalEncashable));
                      return;
                    }
                    setRequestedDaysStr(val);
                  }}
                  onBlur={() => {
                    if (maxNormalEncashable <= 0) {
                      setRequestedDaysStr("0");
                      return;
                    }
                    const num = Number(requestedDaysStr);
                    if (!requestedDaysStr || !isFinite(num) || num <= 0) {
                      setRequestedDaysStr("0.5");
                      return;
                    }
                    const clamped = Math.min(maxNormalEncashable, Math.round(num * 2) / 2);
                    setRequestedDaysStr(String(Math.max(0.5, clamped)));
                  }}
                  className="h-9 flex-1 text-center font-mono font-bold text-sm"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  disabled={maxNormalEncashable <= 0 || requestedDaysNum >= maxNormalEncashable}
                  onClick={() => {
                    const next = Math.min(maxNormalEncashable, Math.round((requestedDaysNum + 0.5) * 2) / 2);
                    setRequestedDaysStr(String(next));
                  }}
                  className="h-9 w-9 shrink-0 cursor-pointer"
                  title="Increase by 0.5"
                >
                  <Plus className="w-4 h-4" />
                </Button>
              </div>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-muted-foreground block">
                Calculated EL Gain Amount (₹)
              </label>
              <div className="h-9 px-3 rounded-md border border-emerald-500/40 bg-emerald-500/10 flex items-center justify-between font-mono font-bold text-emerald-700 dark:text-emerald-400">
                <span>₹ {totalNormalGainAmount.toLocaleString("en-IN")}</span>
                <span className="text-[10px] font-normal text-muted-foreground">
                  {requestedDaysNum || 0} × ₹{oneDaySalary.toLocaleString("en-IN")}
                </span>
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium text-muted-foreground block">Remarks (Optional)</label>
            <Textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Optional note for HR..."
              className="min-h-[70px]"
            />
          </div>

          <div className="flex justify-end items-center pt-3 border-t border-border">
            <Button
              onClick={() => submitMutation.mutate()}
              disabled={submitMutation.isPending || maxNormalEncashable <= 0}
              className="bg-emerald-600 hover:bg-emerald-700 text-white"
            >
              Submit EL Gain Request
            </Button>
          </div>
        </>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-3 bg-muted/40 p-3 rounded-lg border border-border text-xs">
            <div>
              <div className="text-muted-foreground">Total Accrued EL</div>
              <div className="text-base font-bold font-mono text-foreground">{rawEL} Days</div>
            </div>
            <div>
              <div className="text-muted-foreground">Excess EL (&gt; {MAX_EL_CARRY_FORWARD})</div>
              <div className="text-base font-bold font-mono text-emerald-600 dark:text-emerald-400">{excessEL} Days</div>
            </div>
            <div>
              <div className="text-muted-foreground">1-Day Salary ({daysInCurrentMonth}d)</div>
              <div className="text-base font-bold font-mono text-emerald-700 dark:text-emerald-400">
                ₹{oneDaySalary.toLocaleString("en-IN")}
              </div>
            </div>
          </div>

          {excessEL <= 0 ? (
            <div className="p-4 rounded-lg border border-border bg-muted/20 text-center text-xs text-muted-foreground">
              No excess EL above the {MAX_EL_CARRY_FORWARD}-day carry-forward limit to claim.
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-muted-foreground block">
                    Excess EL Days to Claim (All)
                  </label>
                  <div className="h-9 px-3 rounded-md border border-input bg-muted/40 flex items-center font-mono font-bold text-sm text-foreground">
                    {excessEL} Days
                  </div>
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-medium text-muted-foreground block">
                    Calculated Excess EL Gain Amount (₹)
                  </label>
                  <div className="h-9 px-3 rounded-md border border-emerald-500/40 bg-emerald-500/10 flex items-center justify-between font-mono font-bold text-emerald-700 dark:text-emerald-400">
                    <span>₹ {totalExcessGainAmount.toLocaleString("en-IN")}</span>
                    <span className="text-[10px] font-normal text-muted-foreground">
                      {excessEL} × ₹{oneDaySalary.toLocaleString("en-IN")}
                    </span>
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-muted-foreground block">Remarks (Optional)</label>
                <Textarea
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Optional note for HR..."
                  className="min-h-[70px]"
                />
              </div>
            </>
          )}

          <div className="flex justify-end items-center pt-3 border-t border-border">
            <Button
              onClick={() => submitMutation.mutate()}
              disabled={submitMutation.isPending || excessEL <= 0}
              className="bg-emerald-600 hover:bg-emerald-700 text-white"
            >
              Claim All Excess EL ({excessEL} Days)
            </Button>
          </div>
        </>
      )}
    </div>
  );
}

function ElGainHistory({ employeeId }: { employeeId?: string }) {
  const qc = useQueryClient();
  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["me-el-gain-history", employeeId],
    enabled: !!employeeId && isValidId(employeeId),
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
    refetchInterval: 5000,
    queryFn: async () => {
      if (!employeeId || !isValidId(employeeId)) return [];
      const { data, error } = await (supabase as any)
        .from("hr_el_gain_requests")
        .select("*")
        .eq("employee_id", employeeId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data || [];
    },
  });

  useEffect(() => {
    const channel = supabase
      .channel("me_el_gain_history_realtime")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "hr_el_gain_requests" },
        () => {
          qc.invalidateQueries({ queryKey: ["me-el-gain-history"] });
          qc.invalidateQueries({ queryKey: ["me-el-gain-active"] });
          qc.invalidateQueries({ queryKey: ["me-el-gain-requests"] });
        }
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [qc]);

  return (
    <Card className="p-4">
      <div className="flex items-center justify-between mb-3">
        <h4 className="font-semibold text-sm flex items-center gap-2">
          <IndianRupee className="w-4 h-4 text-emerald-600" /> EL Gain Requests
        </h4>
      </div>
      {isLoading ? (
        <div className="text-center py-6 text-xs text-muted-foreground">Loading EL Gain requests...</div>
      ) : rows.length === 0 ? (
        <div className="text-center py-6 text-sm text-muted-foreground bg-muted/20 border border-border rounded-lg">
          No EL gain requests found.
        </div>
      ) : (
        <div className="overflow-x-auto border border-border rounded-lg">
          <table className="w-full text-xs text-left">
            <thead className="bg-muted text-muted-foreground font-semibold uppercase text-[10px]">
              <tr>
                <th className="px-3 py-2">Date</th>
                <th className="px-3 py-2 text-right">Encashed EL</th>
                <th className="px-3 py-2 text-right">1-Day Salary</th>
                <th className="px-3 py-2 text-right">Total Gain (₹)</th>
                <th className="px-3 py-2">Remarks / Audit</th>
                <th className="px-3 py-2">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map((r: any) => (
                <tr key={r.id}>
                  <td className="px-3 py-2 font-mono">{r.created_at ? new Date(r.created_at).toLocaleDateString("en-IN") : "—"}</td>
                  <td className="px-3 py-2 text-right font-mono font-semibold">{r.requested_el_days} Days</td>
                  <td className="px-3 py-2 text-right font-mono">₹{Math.round(Number(r.one_day_salary || 0)).toLocaleString("en-IN")}</td>
                  <td className="px-3 py-2 text-right font-mono font-bold text-emerald-700 dark:text-emerald-400">
                    ₹{Math.round(Number(r.total_gain_amount || 0)).toLocaleString("en-IN")}
                  </td>
                  <td className="px-3 py-2 text-muted-foreground">
                    {r.rejection_reason ? (
                      <span className="text-rose-600">{r.rejection_reason}</span>
                    ) : (
                      r.reason || "—"
                    )}
                  </td>
                  <td className="px-3 py-2">
                    <StatusBadge
                      status={
                        r.status === "approved"
                          ? "approved"
                          : r.status === "rejected"
                          ? "rejected"
                          : "pending"
                      }
                    />
                    {r.status === "pending_hr" && <span className="ml-1.5 text-[10px] text-muted-foreground">(Pending HR)</span>}
                    {r.status === "pending_accounts" && <span className="ml-1.5 text-[10px] text-blue-600">(Pending Accounts)</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
