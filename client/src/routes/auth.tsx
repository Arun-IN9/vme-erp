import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { HardHat, ArrowLeft, Loader2, Eye, EyeOff, AlertTriangle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { EXPRESS_AUTH } from "@/lib/auth-mode";
import { ApiError, labourSession, serverLogin } from "@/lib/express-auth";
import { employeeCodeFromEmail, UNLINKED_LOGIN_MESSAGE } from "@/lib/login-employee";
import { toast } from "sonner";
import { ROLES, type Role, getRoleHomeRoute, DEMO_EMAIL_TO_ROLE } from "@/lib/roles";
import { verifyNmrLogin, setStoredNmrSessionForDept, setStoredNmrSession } from "@/lib/nmr-auth";
import { checkEmployeeInactivity } from "@/lib/attendance-inactivity";
import { getEmployeeEffectiveStatus, fetchAuthoritativeEmployeeStatus } from "@/lib/hr-status";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export const Route = createFileRoute("/auth")({
  head: () => ({ meta: [{ title: "Sign In · Precast ERP" }] }),
  component: AuthPage,
});

const DEMO_PASSWORD = "Precast@2026";

const SERVER_BUSY_MSG =
  "The server is busy right now and couldn't check your login. Please wait a minute and try again.";

/** True when a sign-in failed because the backend was slow/unreachable, not because the password was wrong. */
function isServiceError(err: any): boolean {
  if (!err) return false;
  const status = Number(err.status ?? 0);
  if (status >= 500 || status === 408 || status === 429) return true;
  const name = String(err.name || "");
  if (name === "AuthRetryableFetchError" || name === "AuthUnknownError") return true;
  const msg = String(err.message || "").toLowerCase();
  return /failed to fetch|network|timeout|timed out|deadline|unavailable|gateway|upstream|failed to connect/.test(msg);
}
const slug = (r: Role) => r.toLowerCase().replace(/\s+/g, "-");
const demoEmail = (r: Role) => `${slug(r)}@precast.erp`;

async function signInOrSignUp(email: string, password: string) {
  let { error } = await supabase.auth.signInWithPassword({ email, password });
  if (!error) return;
  const signup = await supabase.auth.signUp({
    email,
    password,
    options: { emailRedirectTo: `${window.location.origin}/dashboard` },
  });
  if (signup.error) throw signup.error;
  const retry = await supabase.auth.signInWithPassword({ email, password });
  if (retry.error) throw retry.error;
}

function AuthPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState<string | null>(null);
  const [inactiveAlert, setInactiveAlert] = useState<{
    isOpen: boolean;
    empCode: string;
    daysInactive: number;
    lastPunchDate: string | null;
    lastPunchTime: string | null;
    reason: "manual" | "biometric";
  } | null>(null);

  /** Login on our own server: it checks the password and decides the role. */
  async function handleServerSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading("manual");
    try {
      const { user, employeeKind } = await serverLogin(email.trim(), password);
      setStoredNmrSession(labourSession(user));
      qc.clear();
      if (user.labour) {
        toast.success(`Welcome to ${user.labour.department} NMR`);
        navigate({ to: "/hr/nmr", search: { dept: user.labour.department } });
      } else if (employeeKind === "subcontractor") {
        toast.success(`Signed in as Subcontractor Labour (${user.employeeCode})`);
        navigate({ to: "/me/face-attendance" });
      } else {
        toast.success(`Signed in as ${user.role}`);
        navigate({ to: getRoleHomeRoute(user.role) });
      }
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Sign-in failed");
    } finally {
      setLoading(null);
    }
  }

  async function handleSupabaseSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading("manual");
    try {
      let loginEmail = email.trim();
      let authPassword = password;
      let isEmployeeLogin = false;
      let requiresAuthPasswordReset = false;

      // Check Labour Billing / NMR login first (supports both email and username)
      const nmrResult = await verifyNmrLogin(loginEmail, password);
      if (nmrResult.success && nmrResult.session) {
        setStoredNmrSessionForDept(nmrResult.session.department, nmrResult.session);
        setStoredNmrSession(nmrResult.session);
        try {
          await supabase.auth.signOut();
        } catch {}
        let signedInLabour = false;
        try {
          const deptName = nmrResult.session.department || "labour_user";
          const slug = deptName.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "") || "labour_user";
          const { data: labourEmail } = await (supabase as any).rpc("ensure_labour_billing_auth_user", {
            p_username: deptName,
          });
          if (labourEmail) {
            const { error: lErr } = await supabase.auth.signInWithPassword({
              email: String(labourEmail),
              password: `${slug}#LabourBilling2026!`,
            });
            if (!lErr) signedInLabour = true;
          }
        } catch {}
        if (!signedInLabour) {
          try {
            await signInOrSignUp("production-team@precast.erp", DEMO_PASSWORD);
          } catch {}
        }

        qc.invalidateQueries({ queryKey: ["topbar-me"] });
        qc.invalidateQueries({ queryKey: ["topbar-me-emp"] });
        qc.invalidateQueries({ queryKey: ["admin_nmr_logins"] });
        toast.success(`Welcome to ${nmrResult.session.department} NMR`);
        navigate({
          to: "/hr/nmr",
          search: { dept: nmrResult.session.department },
        });
        return;
      }

      if (!loginEmail.includes("@")) {
        const lowerInput = loginEmail.toLowerCase();
        let matchedDemoEmail = "";
        for (const [demoKey] of Object.entries(DEMO_EMAIL_TO_ROLE)) {
          const prefix = demoKey.split("@")[0];
          if (prefix === lowerInput || demoKey === lowerInput) {
            matchedDemoEmail = demoKey;
            break;
          }
        }

        if (matchedDemoEmail) {
          loginEmail = matchedDemoEmail;
        } else {
          // Check if this is a Portal User with username alias (skip for purely numeric employee codes to avoid unnecessary 400s)
          const portalAliasEmail = `${lowerInput}@portal.precast.erp`;
          let isPortalSuccess = false;
          let portalServiceError = false;
          if (!/^\d+$/.test(lowerInput)) {
            try {
              const { data: pData, error: pErr } = await supabase.auth.signInWithPassword({
                email: portalAliasEmail,
                password: password,
              });
              if (!pErr && pData?.user) {
                loginEmail = portalAliasEmail;
                authPassword = password;
                isPortalSuccess = true;
              } else if (isServiceError(pErr)) {
                console.error("[Auth] Portal alias signInWithPassword service error:", pErr);
                portalServiceError = true;
              }
            } catch (e) {
              if (isServiceError(e)) {
                console.error("[Auth] Portal alias signInWithPassword exception:", e);
                portalServiceError = true;
              }
            }
          }
          if (portalServiceError) throw new Error(SERVER_BUSY_MSG);

          if (!isPortalSuccess) {
            let empCode = loginEmail.trim();
            if (empCode.includes("@")) {
              empCode = empCode.split("@")[0].trim();
            }
            const rawCode = empCode.toUpperCase();
            const unpaddedCode = !isNaN(Number(rawCode)) ? String(parseInt(rawCode, 10)) : rawCode;
            const paddedCode = !isNaN(Number(rawCode)) ? String(parseInt(rawCode, 10)).padStart(5, "0") : rawCode;

            // 1. Verify credentials first before running any inactivity checks
            let { data: ok, error: rpcError } = await supabase.rpc(
              "verify_employee_code" as any,
              { _emp_code: rawCode, _password: password } as any,
            );

            if (rpcError) {
              console.error("[Auth] verify_employee_code RPC error:", rpcError);
              throw new Error(SERVER_BUSY_MSG);
            }

            if (!ok) {
              if (unpaddedCode !== rawCode) {
                const { data: okUnpadded } = await supabase.rpc(
                  "verify_employee_code" as any,
                  { _emp_code: unpaddedCode, _password: password } as any,
                );
                if (okUnpadded) ok = true;
              }
              if (!ok && paddedCode !== rawCode) {
                const { data: okPadded } = await supabase.rpc(
                  "verify_employee_code" as any,
                  { _emp_code: paddedCode, _password: password } as any,
                );
                if (okPadded) ok = true;
              }
            }

            loginEmail = `${rawCode}@employee.precast.erp`;
            authPassword = `${rawCode}#SecureEmployee2026!`;
            isEmployeeLogin = true;

            if (!ok) {
              const { error: syncErr } = await supabase.auth.signInWithPassword({ email: loginEmail, password: password });
              if (!syncErr) {
                ok = true;
                requiresAuthPasswordReset = true;
              } else if (isServiceError(syncErr)) {
                console.error("[Auth] Fallback employee signInWithPassword service error:", syncErr);
                throw new Error(SERVER_BUSY_MSG);
              } else {
                throw new Error("Invalid username/employee code or password");
              }
            }
          }
        }
      }

      let { error: authError } = await supabase.auth.signInWithPassword({ email: loginEmail, password: authPassword });

      // Fallback: If direct Supabase Auth fails for an email address, verify if credentials match synced employee credentials
      if (authError && loginEmail.includes("@")) {
        const rawPrefix = loginEmail.split("@")[0].trim().toUpperCase();
        let okEmp = false;
        try {
          const { data: ok1 } = await supabase.rpc("verify_employee_code" as any, {
            _emp_code: rawPrefix,
            _password: password,
          } as any);
          if (ok1) okEmp = true;
        } catch { }

        if (!okEmp) {
          try {
            const { data: ok2 } = await supabase.rpc("verify_employee_code" as any, {
              _emp_code: loginEmail.toLowerCase(),
              _password: password,
            } as any);
            if (ok2) okEmp = true;
          } catch { }
        }

        if (okEmp) {
          loginEmail = `${rawPrefix}@employee.precast.erp`;
          authPassword = `${rawPrefix}#SecureEmployee2026!`;
          isEmployeeLogin = true;

          const retry = await supabase.auth.signInWithPassword({ email: loginEmail, password: authPassword });
          if (!retry.error) {
            authError = null;
          } else {
            try {
              const signup = await supabase.auth.signUp({
                email: loginEmail,
                password: authPassword,
              });
              if (!signup.error) {
                const retry2 = await supabase.auth.signInWithPassword({ email: loginEmail, password: authPassword });
                if (!retry2.error) {
                  authError = null;
                }
              }
            } catch { }
          }
        }
      }


      if (isServiceError(authError)) {
        console.error("[Auth] Primary signInWithPassword service error:", authError);
        throw new Error(SERVER_BUSY_MSG);
      }
      if (authError && isEmployeeLogin) {
        try {
          const signup = await supabase.auth.signUp({
            email: loginEmail,
            password: authPassword,
          });
          if (!signup.error) {
            const retry = await supabase.auth.signInWithPassword({ email: loginEmail, password: authPassword });
            if (!retry.error) {
              authError = null;
            }
          }
        } catch { }
      }

      if (authError) {
        if (isServiceError(authError)) {
          console.error("[Auth] Retry signInWithPassword service error:", authError);
          throw new Error(SERVER_BUSY_MSG);
        }
        throw new Error(isEmployeeLogin ? "Invalid Employee Code or Password" : "Invalid username/email or password");
      }

      if (requiresAuthPasswordReset) {
        await supabase.auth.updateUser({ password: authPassword });
      }

      const { data: userData } = await supabase.auth.getUser();
      if (!userData?.user) {
        throw new Error("Authentication failed. Please verify your credentials.");
      }

      qc.invalidateQueries({ queryKey: ["admin_portal_users"] });
      qc.invalidateQueries({ queryKey: ["admin_employee_auth"] });

      let userRole: Role | null = null;

      // 1. Check database public.user_roles FIRST for authoritative assigned role
      if (userData.user.id) {
        const { data: roleRecords } = await supabase
          .from("user_roles" as any)
          .select("role")
          .eq("user_id", userData.user.id);
        if (roleRecords && roleRecords.length > 0) {
          const roles = roleRecords.map((r: any) => r.role as Role).filter((r: any) => ROLES.includes(r));
          if (roles.length > 0) {
            userRole = roles.includes("Admin") ? "Admin" : roles[0];
          }
        }
      }

      // 2. Check user_metadata role
      if (!userRole && userData.user.user_metadata?.role && ROLES.includes(userData.user.user_metadata.role as Role)) {
        userRole = userData.user.user_metadata.role as Role;
      }

      // 3. Fallback to demo email mapping
      const userEmail = userData.user.email?.toLowerCase();
      if (!userRole && userEmail && DEMO_EMAIL_TO_ROLE[userEmail]) {
        userRole = DEMO_EMAIL_TO_ROLE[userEmail];
      }

      // 4. Fallback to Employee for employee logins / employee emails
      if (!userRole && (isEmployeeLogin || userEmail?.endsWith("@employee.precast.erp") || userEmail === "employee@precast.erp")) {
        userRole = "Employee";
      }

      // Workforce / Employee active status and dormancy verification
      if (isEmployeeLogin || userData.user.email?.endsWith("@employee.precast.erp") || userData.user.email === "employee@precast.erp") {
        const checkCode = employeeCodeFromEmail(userData.user);
        if (!checkCode) {
          await supabase.auth.signOut();
          throw new Error(UNLINKED_LOGIN_MESSAGE);
        }

        const unpaddedCheck = !isNaN(Number(checkCode)) ? String(parseInt(checkCode, 10)) : checkCode;
        const paddedCheck = !isNaN(Number(checkCode)) ? String(parseInt(checkCode, 10)).padStart(5, "0") : checkCode;
        const targets = Array.from(new Set([checkCode, unpaddedCheck, paddedCheck])).filter(Boolean);

        // 1. Check real-time authoritative status from Supabase
        const authStatus = await fetchAuthoritativeEmployeeStatus(checkCode);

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
        } catch (e) {
          console.warn("hr_reactivation_requests lookup at login:", e);
        }

        const { data: subCheck } = await (supabase as any)
          .from("subcontractor_labour")
          .select("status, working_location")
          .in("employee_code", targets)
          .maybeSingle();

        // 3. Evaluate active status
        const isExplicitActive = isReactivationApproved || authStatus.status === "active";
        const inact = await checkEmployeeInactivity(checkCode, 10);

        const isBiometricInact = !isExplicitActive && Boolean(inact.isInactive) && (inact.daysInactive || 0) >= 10;
        const isManualInact = !isExplicitActive && (
          isReactivationRejected ||
          isReactivationPending ||
          authStatus.status === "inactive"
        );

        if (isManualInact || isBiometricInact) {
          const reason: "manual" | "biometric" = isBiometricInact ? "biometric" : "manual";
          setInactiveAlert({
            isOpen: true,
            empCode: checkCode,
            daysInactive: inact.daysInactive || 10,
            lastPunchDate: inact.lastPunchDate,
            lastPunchTime: inact.lastPunchTime,
            reason,
          });
          await supabase.auth.signOut();
          throw new Error(
            reason === "biometric"
              ? `Your employee account (${checkCode}) is Inactive due to 10+ days without attendance. Login is disabled.`
              : `Your employee account (${checkCode}) has been deactivated by the HR Department. Login is disabled.`
          );
        }

        // If logged in user is a subcontractor labour, direct them straight to Face Attendance System
        if (subCheck) {
          setStoredNmrSession(null);
          toast.success(`Signed in as Subcontractor Labour (${checkCode})`);
          navigate({ to: "/me/face-attendance" });
          return;
        }
      }

      if (!userRole) {
        throw new Error("Unable to determine permissions for this account. Please contact an administrator.");
      }

      // Clear any stale NMR session(s) once non-NMR login succeeds
      setStoredNmrSession(null);

      toast.success(`Signed in as ${userRole}`);
      const target = getRoleHomeRoute(userRole);
      navigate({ to: target });
    } catch (err: any) {
      toast.error(err?.message ?? "Sign-in failed");
    } finally {
      setLoading(null);
    }
  }

  const handleSubmit = EXPRESS_AUTH ? handleServerSubmit : handleSupabaseSubmit;

  return (
    <div className="min-h-screen grid lg:grid-cols-[1fr_1.2fr]">
      <div className="hidden lg:flex flex-col justify-between bg-card border-r border-border p-10 relative overflow-hidden">
        <div
          aria-hidden
          className="absolute inset-0 opacity-[0.06]"
          style={{
            backgroundImage:
              "linear-gradient(to right, currentColor 1px, transparent 1px), linear-gradient(to bottom, currentColor 1px, transparent 1px)",
            backgroundSize: "40px 40px",
          }}
        />
        <div className="relative">
          <Link
            to="/"
            className="inline-flex items-center gap-2 text-xs mono uppercase tracking-wider text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="h-3 w-3" /> Back to home
          </Link>
          <div className="mt-12 flex items-center gap-3">
            <div className="h-11 w-11 grid place-items-center rounded-sm bg-primary text-primary-foreground">
              <HardHat className="h-6 w-6" strokeWidth={2.5} />
            </div>
            <div>
              <div className="display text-2xl tracking-wider leading-none">PRECAST.ERP</div>
              <div className="text-[10px] uppercase tracking-[0.18em] mono text-muted-foreground mt-1">
                Production Suite
              </div>
            </div>
          </div>
        </div>
        <div className="relative">
          <div className="display text-3xl leading-tight">
            From rebar to <span className="text-primary">RA bill</span>.
          </div>
          <p className="mt-3 text-sm text-muted-foreground max-w-sm">
            Sign in with your username to access your plant modules.
          </p>
        </div>
        <div className="relative text-[10px] mono uppercase tracking-[0.2em] text-muted-foreground">
          v1.0 · Build 2511.08 · Dev Mode
        </div>
      </div>

      <div className="flex flex-col justify-center p-6 md:p-10 overflow-y-auto">
        <div className="max-w-2xl w-full mx-auto">
          <div className="text-[10px] mono uppercase tracking-[0.22em] text-primary mb-3">
            ▸ Precast ERP Sign In
          </div>
          <h1 className="display text-3xl tracking-tight mb-1">
            Access your plant.
          </h1>
          <p className="text-sm text-muted-foreground mb-6">
            Enter your credentials to access your account.
          </p>

          <form onSubmit={handleSubmit} className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="text-[10px] mono uppercase tracking-[0.18em] text-muted-foreground">
                Employee Code / Username
              </label>
              <Input
                type="text"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="mt-1 w-full text-sm mono bg-background"
                placeholder="Username"
                autoCapitalize="none"
              />
            </div>
            <div>
              <label className="text-[10px] mono uppercase tracking-[0.18em] text-muted-foreground">
                Password
              </label>
              <div className="relative mt-1">
                <Input
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  className="w-full text-sm mono pr-10 bg-background"
                  placeholder="Password"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition cursor-pointer"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>
            <Button
              type="submit"
              disabled={loading !== null}
              className="sm:col-span-2 mt-1 w-full"
            >
              {loading === "manual" && <Loader2 className="h-3.5 w-3.5 animate-spin mr-2" />}
              Sign In
            </Button>
          </form>
        </div>
      </div>

      <Dialog open={!!inactiveAlert?.isOpen} onOpenChange={(open) => !open && setInactiveAlert(null)}>
        <DialogContent className="sm:max-w-[460px] border-rose-500/40">
          <DialogHeader>
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-full bg-rose-100 dark:bg-rose-950/60 border border-rose-300 dark:border-rose-800 flex items-center justify-center shrink-0">
                <AlertTriangle className="h-5 w-5 text-rose-600 dark:text-rose-400" />
              </div>
              <div>
                <DialogTitle className="text-base text-rose-700 dark:text-rose-400">
                  Account Inactive — Access Blocked
                </DialogTitle>
                <DialogDescription className="text-xs">
                  {inactiveAlert?.reason === "manual"
                    ? "Administrative status restriction by HR Department"
                    : "Biometric transaction inactivity policy restriction"}
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>

          {inactiveAlert && (
            <div className="space-y-4 py-2 text-xs">
              <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 rounded-md text-rose-900 dark:text-rose-200 leading-relaxed font-medium">
                {inactiveAlert.reason === "manual" ? (
                  <>
                    Your employee account <strong className="font-mono underline">({inactiveAlert.empCode})</strong> has been deactivated by the <strong>HR Department</strong>. Employee Self-Service (ESS) login access is currently disabled.
                  </>
                ) : (
                  <>
                    Your employee account <strong className="font-mono underline">({inactiveAlert.empCode})</strong> has been marked as <strong>Inactive</strong> because no biometric punch transactions have been recorded for <strong>{inactiveAlert.daysInactive} days</strong> (10 or more days).
                  </>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2 bg-muted/40 p-3 rounded-md border border-border">
                <div>
                  <span className="text-muted-foreground block text-[11px]">Employee Code</span>
                  <span className="font-mono font-bold text-foreground">{inactiveAlert.empCode}</span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px]">Status</span>
                  <span className="font-bold text-rose-600 dark:text-rose-400">
                    Inactive
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px]">
                    {inactiveAlert.reason === "manual" ? "Deactivation Type" : "Days Inactive"}
                  </span>
                  <span className="font-mono font-bold text-rose-600 dark:text-rose-400">
                    {inactiveAlert.reason === "manual" ? "Manual HR Deactivation" : `${inactiveAlert.daysInactive} Days`}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px]">Last Punch Date</span>
                  <span className="font-mono font-semibold text-foreground">
                    {inactiveAlert.lastPunchDate || (inactiveAlert.reason === "manual" ? "—" : "No Punch in 45 Days")}
                  </span>
                </div>
              </div>

              <div className="p-3 bg-muted/30 rounded-md border border-border space-y-1 text-muted-foreground">
                <span className="text-foreground font-semibold block text-xs">Action Required:</span>
                <p>
                  {inactiveAlert.reason === "manual" ? (
                    <>
                      Your employee account was deactivated administratively. Please contact the <strong>HR Department / HR Admin</strong> to reactivate your employee profile and restore your ESS login access.
                    </>
                  ) : (
                    <>
                      Employee Self-Service (ESS) login is disabled while your status is inactive. Please contact the <strong>HR Department / HR Admin</strong> to regularize your attendance records and reactivate your profile.
                    </>
                  )}
                </p>
              </div>

              <DialogFooter className="pt-2">
                <Button variant="default" className="w-full bg-rose-600 hover:bg-rose-700 text-white font-medium" onClick={() => setInactiveAlert(null)}>
                  Understood & Close
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
