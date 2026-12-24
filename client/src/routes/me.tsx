import { createFileRoute, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import { PageHeader } from "@/components/PageHeader";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { employeeCodeFromLogin, UNLINKED_LOGIN_MESSAGE } from "@/lib/login-employee";
import { fetchVendorEmployeeByCode } from "@/lib/attendance-api";
import { checkEmployeeInactivity } from "@/lib/attendance-inactivity";
import { AlertTriangle, ShieldAlert, PhoneCall } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getEmployeeEffectiveStatus, fetchAuthoritativeEmployeeStatus } from "@/lib/hr-status";
import { useRole } from "@/lib/roles";
import { useEffect } from "react";

export const Route = createFileRoute("/me")({
  component: MeLayout,
});

function useMyEmployee() {
  return useQuery({
    queryKey: ["me-employee-layout"],
    queryFn: async () => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) return null;

      const empCode = employeeCodeFromLogin(u.user);
      if (!empCode) return { unlinked: true } as any;

      let data: any = null;

      const cleanCode = empCode.trim();
      const unpadded = !isNaN(Number(cleanCode)) ? String(parseInt(cleanCode, 10)) : cleanCode;
      const padded = !isNaN(Number(cleanCode)) ? String(parseInt(cleanCode, 10)).padStart(5, "0") : cleanCode;

      if (!data && cleanCode) {
        const { data: byStaffCode } = await (supabase as any)
          .from("vme_staff")
          .select("*")
          .or(`emp_id.ilike.${cleanCode},emp_id.ilike.${unpadded},emp_id.ilike.${padded}`)
          .maybeSingle();
        if (byStaffCode) data = byStaffCode;
      }

      if (!data && cleanCode) {
        const { data: byBCCode } = await (supabase as any)
          .from("blue_collar_employees")
          .select("*")
          .or(`emp_id.ilike.${cleanCode},emp_id.ilike.${unpadded},emp_id.ilike.${padded}`)
          .maybeSingle();
        if (byBCCode) data = byBCCode;
      }

      if (!data && cleanCode) {
        const { data: bySubCode } = await (supabase as any)
          .from("subcontractor_labour")
          .select("*")
          .or(`employee_code.ilike.${cleanCode},employee_code.ilike.${unpadded},employee_code.ilike.${padded}`)
          .maybeSingle();
        if (bySubCode) data = bySubCode;
      }

      const finalEmpCode = cleanCode || data?.emp_id || data?.employee_code || data?.employee_id || "";
      const finalUnpadded = !isNaN(Number(finalEmpCode)) ? String(parseInt(finalEmpCode, 10)) : finalEmpCode;
      const finalPadded = !isNaN(Number(finalEmpCode)) ? String(parseInt(finalEmpCode, 10)).padStart(5, "0") : finalEmpCode;
      const targets = Array.from(new Set([finalEmpCode, finalUnpadded, finalPadded])).filter(Boolean);

      const { data: subCheck } = await (supabase as any)
        .from("subcontractor_labour")
        .select("id, status, working_location")
        .in("employee_code", targets)
        .maybeSingle();

      const isSubcontractor = Boolean(subCheck);
      const vendorEmp = finalEmpCode ? await fetchVendorEmployeeByCode(finalEmpCode) : null;
      const inactivity = finalEmpCode ? await checkEmployeeInactivity(finalEmpCode, 10) : null;

      // 1. Authoritative check
      const authStatus = await fetchAuthoritativeEmployeeStatus(finalEmpCode);

      // 2. Direct check on hr_reactivation_requests
      let isReactivationApproved = false;
      let isReactivationRejected = false;
      let isReactivationPending = false;

      try {
        const { data: reactRecord } = await (supabase as any)
          .from("hr_reactivation_requests")
          .select("status, approved_at")
          .in("emp_code", targets)
          .order("updated_at", { ascending: false })
          .limit(1);

        if (reactRecord && reactRecord.length > 0) {
          const st = reactRecord[0].status;
          if (st === "approved") isReactivationApproved = true;
          if (st === "rejected") isReactivationRejected = true;
          if (st === "pending") isReactivationPending = true;
        }
      } catch (e) {}

      const isExplicitActive = isReactivationApproved || authStatus.status === "active";

      const isInactive = isExplicitActive
        ? false
        : isReactivationRejected || isReactivationPending || authStatus.status === "inactive" || Boolean(inactivity?.isInactive);

      const firstName = vendorEmp?.first_name || (data?.emp_name || data?.full_name ? (data.emp_name || data.full_name).split(" ")[0] : (finalEmpCode || "Employee"));

      return {
        ...data,
        emp_code: finalEmpCode,
        employee_id: finalEmpCode,
        first_name: firstName,
        full_name: data?.emp_name || data?.full_name || `${firstName} User`,
        inactivity,
        isInactive,
        isSubcontractor,
      };
    },
    staleTime: 5 * 60 * 1000,
    gcTime: 15 * 60 * 1000,
  });
}

function MeLayout() {
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const role = useRole();
  const isHRorAdmin = role === "Admin" || role === "HR Admin" || role === "Management";
  const { data: me, isLoading } = useMyEmployee();

  useEffect(() => {
    if (me?.isSubcontractor && !isHRorAdmin) {
      if (pathname !== "/me/face-attendance" && !pathname.startsWith("/hr/face-attendance")) {
        navigate({ to: "/me/face-attendance", replace: true });
      }
    }
  }, [me?.isSubcontractor, isHRorAdmin, pathname, navigate]);

  if (me?.isSubcontractor && !isHRorAdmin && pathname !== "/me/face-attendance" && !pathname.startsWith("/hr/face-attendance")) {
    return (
      <div className="flex flex-col h-full bg-background min-w-0 items-center justify-center p-8">
        <div className="text-center space-y-2">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto"></div>
          <p className="text-xs text-muted-foreground">Redirecting to Face Attendance System...</p>
        </div>
      </div>
    );
  }

  const effStatus = me?.emp_code ? getEmployeeEffectiveStatus(me.emp_code) : "active";
  const isEffectiveActive = effStatus === "active";
  const isInactive = isEffectiveActive ? false : (Boolean(me?.isInactive) || Boolean(me?.inactivity?.isInactive) || effStatus === "inactive");
  const isBiometricInactivity = Boolean(me?.inactivity?.isInactive) && (me?.inactivity?.daysInactive || 0) >= 10;
  const daysInactive = me?.inactivity?.daysInactive ?? 10;

  return (
    <div className="flex flex-col h-full bg-background min-w-0 overflow-x-hidden">
      <PageHeader 
        title="Employee Self-Service" 
        actions={
          <div className="flex items-center gap-2">
            {isInactive && (
              <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 border border-rose-400/50">
                Inactive
              </span>
            )}
            <span className="text-xs text-muted-foreground font-medium truncate max-w-[160px] sm:max-w-none">
              {me?.first_name ? `${me.first_name} (${me.employee_id || ''})` : me?.full_name ?? (me?.unlinked ? "Not linked" : "Loading profile...")}
            </span>
          </div>
        } 
      />

      {me?.unlinked && pathname !== "/me/face-attendance" ? (
        <div className="flex-1 p-4 md:p-8 flex items-center justify-center">
          <div role="alert" className="max-w-lg w-full bg-card border border-amber-500/50 rounded-xl p-6 shadow-md flex items-center gap-3">
            <AlertTriangle className="h-6 w-6 text-amber-600 shrink-0" />
            <p className="text-sm font-medium">{UNLINKED_LOGIN_MESSAGE}</p>
          </div>
        </div>
      ) : isInactive ? (
        <div className="flex-1 p-4 md:p-8 flex items-center justify-center">
          <div className="max-w-lg w-full bg-card border-2 border-rose-500/40 rounded-xl p-6 shadow-md space-y-4">
            <div className="flex items-center gap-3">
              <div className="h-12 w-12 rounded-full bg-rose-100 dark:bg-rose-950/70 border border-rose-300 dark:border-rose-800 flex items-center justify-center shrink-0">
                <AlertTriangle className="h-6 w-6 text-rose-600 dark:text-rose-400" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-rose-700 dark:text-rose-400">Account Inactive — Access Blocked</h2>
                <p className="text-xs text-muted-foreground">
                  {isBiometricInactivity ? "Biometric transaction inactivity policy restriction" : "Administrative status restriction by HR Department"}
                </p>
              </div>
            </div>

            <div className="p-3.5 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 rounded-md text-xs text-rose-900 dark:text-rose-200 leading-relaxed font-medium">
              {isBiometricInactivity ? (
                <>
                  Your employee account <strong className="font-mono underline">({me?.emp_code || 'ID'})</strong> has been marked as <strong>Inactive</strong> because no biometric punch transactions have been recorded for <strong>{daysInactive} days</strong> (10 or more days).
                </>
              ) : (
                <>
                  Your employee account <strong className="font-mono underline">({me?.emp_code || 'ID'})</strong> has been deactivated by the <strong>HR Department</strong>. Employee Self-Service (ESS) access is currently disabled.
                </>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2 bg-muted/30 p-3 rounded-md border border-border text-xs">
              <div>
                <span className="text-muted-foreground block text-[11px]">Employee Code</span>
                <span className="font-mono font-bold text-foreground">{me?.emp_code || "—"}</span>
              </div>
              <div>
                <span className="text-muted-foreground block text-[11px]">Account Status</span>
                <span className="font-mono font-bold text-rose-600 dark:text-rose-400">
                  Inactive
                </span>
              </div>
              <div>
                <span className="text-muted-foreground block text-[11px]">
                  {isBiometricInactivity ? "Days Inactive" : "Deactivation Type"}
                </span>
                <span className="font-mono font-bold text-rose-600 dark:text-rose-400">
                  {isBiometricInactivity ? `${daysInactive} Days` : "Manual HR Deactivation"}
                </span>
              </div>
              <div>
                <span className="text-muted-foreground block text-[11px]">Last Recorded Punch</span>
                <span className="font-mono font-semibold text-foreground">{me?.inactivity?.lastPunchDate || (isBiometricInactivity ? "No Punch in 45 Days" : "—")}</span>
              </div>
            </div>

            <div className="p-3 bg-muted/20 rounded-md border border-border space-y-1 text-xs text-muted-foreground">
              <span className="text-foreground font-semibold block">Reactivation Steps:</span>
              <p>
                {isBiometricInactivity ? (
                  <>
                    Employee Self-Service (ESS) login is disabled while your status is inactive. Please contact the <strong>HR Department / HR Admin</strong> to regularize your attendance records and reactivate your profile.
                  </>
                ) : (
                  <>
                    Your account was deactivated administratively. Please contact the <strong>HR Department / HR Admin</strong> to reactivate your employee profile and restore your ESS access.
                  </>
                )}
              </p>
            </div>

            <Button 
              variant="outline" 
              className="w-full text-xs font-medium" 
              onClick={async () => {
                await supabase.auth.signOut();
                window.location.href = "/auth";
              }}
            >
              Sign Out
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto overflow-x-hidden p-3 sm:p-4 md:p-6">
          <Outlet />
        </div>
      )}
    </div>
  );
}
