import { useEffect, useMemo } from "react";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { Bell, Search, Sun, Moon, LogOut, User as UserIcon, Settings, Box, AlertTriangle, ArrowLeft } from "lucide-react";
import { useTopbarTitleOverride } from "@/lib/topbar-title";
import { useRole } from "@/lib/roles";
import { useNmrSession, setStoredNmrSession } from "@/lib/nmr-auth";
import { Input } from "@/components/ui/input";
import { setTheme, useTheme } from "@/lib/theme";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { authClient } from "@/lib/auth-client";
import { EXPRESS_AUTH } from "@/lib/auth-mode";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { toast } from "sonner";
import { fetchVendorEmployeeByCode } from "@/lib/attendance-api";
import { fetchDatabaseEmployeesMap, getDatabaseEmployee } from "@/lib/db-employees";
import { fetchPendingRevitSyncCount } from "@/lib/revit-sync";
import { TutorialButton } from "@/components/tutorial/TutorialButton";
import { usePendingReactivationsCount } from "@/lib/reactivations";

export function Topbar() {
  const role = useRole();
  const nmrSession = useNmrSession();
  const isHRorAdmin = role === "Admin" || role === "HR Admin" || role === "Management";
  const theme = useTheme();
  const qc = useQueryClient();
  const navigate = useNavigate();

  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const titleOverride = useTopbarTitleOverride();
  const searchStr = useRouterState({ select: (s) => s.location.searchStr || "" });
  const searchObj = useRouterState({ select: (s) => (s.location.search as Record<string, any>) || {} });

  const pageTitle = useMemo(() => {
    const rawSearch = searchStr || (typeof window !== "undefined" ? window.location.search : "");
    const sp = new URLSearchParams(rawSearch);
    const tab = (searchObj?.tab as string) || sp.get("tab") || "";
    const mode = (searchObj?.mode as string) || sp.get("mode") || "";

    if (pathname === "/hr" || pathname === "/hr/") return "Human Resources & Workforce Operations Hub";
    if (pathname === "/hr/employees") return "Employee";
    if (pathname === "/hr/salary-master") return "Salary Master";
    if (pathname === "/hr/sub-contractors") return "Sub-Contractor Hub";
    if (pathname === "/hr/inactive-subcontractors" || pathname === "/hr/inactive-employees") return "Inactive Employees";
    if (pathname === "/hr/departments") return "Department Settings";
    if (pathname === "/hr/nmr") return "NMR Module · HR";
    if (pathname === "/hr/labour-billing") return "Labour Billing";
    if (pathname === "/hr/labour-billing-site") return "Labour Billing Site";
    if (pathname.startsWith("/hr/attendance")) return "Attendance";
    if (pathname === "/hr/approvals") {
      if (tab === "calendar") return "Team Calendar";
      if (tab === "holidays") return "Holidays Calendar";
      if (tab === "reactivations") return "Reactivation Approvals";
      return "Leave & Permissions";
    }
    if (pathname === "/hr/payroll") return "Payroll & Disbursement Management";
    if (pathname === "/hr/reports") return "Reports & Analytics";
    if (pathname === "/hr/cost-sheet") return "HR Cost Sheet";
    if (pathname === "/me/face-attendance" || pathname.startsWith("/hr/face-attendance")) {
      if (tab === "register" || tab === "registration") return "Face Attendance System · Face Registration";
      if (tab === "logs") return "Face Attendance System · Punch Log";
      return "Face Attendance System";
    }
    if (pathname === "/me/dashboard") return "My Workspace";
    if (pathname === "/me/attendance") {
      if (tab === "team" || tab === "team_calendar") return "Team Calendar";
      if (tab === "holidays") return "Holidays Calendar";
      return "Attendance & Team Calendar";
    }
    if (pathname === "/me/leave") {
      if (tab === "team") return "Team Calendar";
      if (tab === "holidays") return "Holidays Calendar";
      return "Leave & Permissions";
    }
    if (pathname === "/me/payroll") return "My Payroll";
    if (pathname === "/dashboard") return "Dashboard";
    if (pathname === "/admin/users" || pathname === "/admin/users/") return "User Management";
    if (pathname === "/admin/roles-permissions" || pathname === "/admin/roles-permissions/") return "Roles & Permissions";
    if (pathname === "/admin/company_settings" || pathname === "/admin/company_settings/") return "Company Settings";
    if (pathname === "/audit" || pathname === "/audit/") return "Audit Log";
    if (pathname === "/products") return "Product Master";
    if (pathname === "/project-master") return "Project Master";
    if (pathname === "/subcontractor-master" || pathname === "/subcontractor-master/") return "Sub contract master";
    if (pathname === "/project-tracker") return "Profit and Loss Summary";
    if (pathname === "/configurator") return "Configurator";
    if (pathname === "/revit-import") return "Revit Import";
    if (pathname === "/standard-products") return "Standard Product";
    if (pathname === "/tanks-division") return "Precast Tanks Division";
    if (pathname === "/accounts/purchases" || pathname === "/accounts/purchases/") {
      if (tab === "grn") return "GRN (Goods Received)";
      if (tab === "invoices") return "Vendor Bills";
      if (tab === "orders") return "Purchase Orders";
      if (tab === "adjustments") return "Bill-to-Bill Adjustments";
      if (tab === "notes") return "Debit Notes";
      if (tab === "nmr") return "NMR Labour Bills";
      return "Purchases & Procurement";
    }
    if (pathname === "/accounts/credit-debit-notes" || pathname === "/accounts/credit-debit-notes/") {
      const type = (sp.get("type") || "").toLowerCase();
      if (type.includes("credit")) return "Credit Notes Registry (Sales)";
      return "Debit Notes Registry (Purchases)";
    }
    if (pathname === "/accounts/imprest" || pathname === "/accounts/imprest/") return "Staff Imprest";
    if (pathname === "/accounts/contra" || pathname === "/accounts/contra/") return "Contra Vouchers";
    if (pathname === "/accounts/bank-vouchers" || pathname === "/accounts/bank-vouchers/") return "Bank Vouchers";
    if (pathname === "/accounts/bank-summary" || pathname === "/accounts/bank-summary/") return "Bank Summary";
    if (pathname === "/accounts/bank-reconciliation" || pathname === "/accounts/bank-reconciliation/") return "Bank Reconciliation & Approvals";
    if (pathname === "/accounts/contra-reconciliation" || pathname === "/accounts/contra-reconciliation/") return "Contra Reconciliation";
    if (pathname === "/bank-master" || pathname === "/bank-master/") return "Bank Master";
    if (pathname === "/cash-master" || pathname === "/cash-master/") return "Cash Master";
    if (pathname === "/accounts/cash-vouchers" || pathname === "/accounts/cash-vouchers/") {
      if (tab === "receipt") return "Cash Receipt";
      if (tab === "payment") return "Cash Payment";
      if (tab === "approvals") return "Cash Approvals";
      if (tab === "book") return "Cash Book";
      return "Cash Vouchers";
    }
    if (pathname === "/ledger-master" || pathname === "/ledger-master/") return "Bank Ledger";
    if (pathname === "/accounts/ledgers" || pathname === "/accounts/ledgers/") return "Chart of Accounts";
    if (pathname === "/accounts/journal" || pathname === "/accounts/journal/") {
      if (mode === "new") return "New Journal Entry";
      return "Journal";
    }
    if (pathname === "/accounts/trial-balance" || pathname === "/accounts/trial-balance/") return "Trial Balance";
    if (pathname === "/accounts/employee-payroll" || pathname === "/accounts/employee-payroll/") return "Employee Payroll";
    if (pathname === "/accounts/reports" || pathname === "/accounts/reports/" || pathname.startsWith("/accounts/reports")) return "Accounts & Financial Reports";
    if (pathname === "/accounts/financial-reports" || pathname === "/accounts/financial-reports/") return "Financial & Costing Statements";
    if (pathname === "/subcontractor-billing" || pathname === "/subcontractor-billing/" || pathname.startsWith("/subcontractor-billing")) {
      const isNmr = tab === "nmr" || sp.get("tab") === "nmr" || (typeof window !== "undefined" && window.location.search.includes("tab=nmr"));
      if (isNmr) {
        if (mode === "document") return "NMR Labour Bill Document";
        return "NMR Labour Bill";
      }
      if (mode === "create") return "Create Labour Bill";
      if (mode === "details") return "Labour Bill Details";
      if (mode === "document") return "Labour Bill - Rate";
      return "Labour Billing Rate";
    }
    if (pathname === "/production-report" || pathname === "/production-report/") return "Production Material Consumption Report";
    if (pathname === "/planning" || pathname === "/planning/") return "Production Planning (MPS)";
    if (pathname === "/mrp" || pathname === "/mrp/") return "Material Requirement Planning";
    if (pathname === "/inventory" || pathname === "/inventory/") return "Inventory Management";
    if (pathname === "/stock-forecast" || pathname === "/stock-forecast/") return "Stock Forecast";
    if (pathname === "/yard" || pathname === "/yard/") return "Yard Management";
    if (pathname === "/status-tracker" || pathname === "/status-tracker/") return "Status Tracker · Production to Erection";
    if (pathname.startsWith("/accounts/vendor-ledger")) return "Master Vendor Ledger";
    return "";
  }, [pathname, searchStr, searchObj]);

  const { data: me } = useQuery({
    queryKey: ["me"],
    queryFn: async () => {
      const { data } = await authClient.getUser();
      return data.user;
    },
    staleTime: 15 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
  });

  const { data: meEmp } = useQuery({
    queryKey: ["topbar-employee-resolved"],
    queryFn: async () => {
      const { data: u } = await authClient.getUser();
      if (!u.user) return null;

      let empCode = "";
      if (u.user.email && u.user.email.endsWith("@employee.precast.erp")) {
        empCode = u.user.email.split("@")[0].toUpperCase();
      } else if (u.user.user_metadata?.emp_code) {
        empCode = String(u.user.user_metadata.emp_code).toUpperCase();
      }

      const dbMap = await fetchDatabaseEmployeesMap();
      const match = empCode ? getDatabaseEmployee(dbMap, empCode) : null;
      let vendorEmp: any = null;
      if (empCode) {
        vendorEmp = await fetchVendorEmployeeByCode(empCode);
      }

      const firstName = vendorEmp?.first_name || match?.name || u.user.user_metadata?.full_name || u.user.user_metadata?.name || "";
      const lastName = vendorEmp?.last_name || "";
      const fullName = `${firstName} ${lastName}`.trim() || match?.name || u.user.user_metadata?.full_name || u.user.email || "";

      return {
        first_name: firstName,
        last_name: lastName,
        full_name: fullName,
      };
    },
    staleTime: 15 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
  });

  const isNmrUser = Boolean(nmrSession && !isHRorAdmin);
  const email = isNmrUser ? nmrSession!.department : (me?.email ?? "");
  const displayRole = isNmrUser ? `${nmrSession!.department} (NMR)` : (role ?? "No Role");
  const rawName = isNmrUser
    ? nmrSession!.department
    : (meEmp?.first_name || meEmp?.full_name || me?.user_metadata?.full_name || me?.user_metadata?.name || email);
  const initial = (rawName ? rawName.trim().charAt(0) : "?").toUpperCase();

  const signOut = async () => {
    setStoredNmrSession(null);
    const { error } = await authClient.signOut();
    if (EXPRESS_AUTH && error) {
      toast.error("The server could not be reached, so this device may still be signed in. Please sign out again later.");
    }
    qc.clear();
    toast.success("Signed out");
    navigate({ to: "/auth" });
  };

  const { data: notifs = [] } = useQuery({
    queryKey: ["hr_notifications"],
    queryFn: async () => {
      const { data: u } = await authClient.getUser();
      if (!u.user) return [];
      const { data, error } = await supabase.from("hr_notifications" as any)
        .select("*").eq("user_id", u.user.id).order("created_at", { ascending: false }).limit(20);
      if (error) return [];
      return (data || []) as any[];
    },
    staleTime: 5 * 60 * 1000,
  });

  // Pending Revit BIM sync count — event-driven and realtime, no aggressive polling.
  const { data: pendingRevitCount = 0 } = useQuery({
    queryKey: ["pending_revit_syncs_topbar"],
    queryFn: fetchPendingRevitSyncCount,
    staleTime: 5 * 60 * 1000,
  });

  // Listen to local sync update events
  useEffect(() => {
    const handleSyncUpdate = () => {
      qc.invalidateQueries({ queryKey: ["pending_revit_syncs_topbar"] });
      qc.invalidateQueries({ queryKey: ["revit_sync_batches"] });
    };
    window.addEventListener("revit-sync-updated", handleSyncUpdate);
    return () => window.removeEventListener("revit-sync-updated", handleSyncUpdate);
  }, [qc]);

  const userEmailStr = String(me?.email || "").toLowerCase();
  const userRoleStr = String(role || "").toLowerCase();

  const isBimSyncAuthorized = useMemo(() => {
    // Explicitly exclude HR Admin or HR roles
    if (userEmailStr.includes("hr-admin") || userEmailStr.includes("hr.admin") || userRoleStr.includes("hr admin") || userRoleStr.includes("hr_admin") || userRoleStr.includes("hr")) {
      return false;
    }
    // Allowed emails: Admin, Design, Production, Planning
    if (
      userEmailStr === "admin@precast.erp" ||
      userEmailStr.startsWith("admin@") ||
      userEmailStr.includes("design") ||
      userEmailStr.includes("production") ||
      userEmailStr.includes("planning")
    ) {
      return true;
    }
    // Allowed roles: Admin, Design Team, Production Team, Planning Team
    if (
      userRoleStr === "admin" ||
      userRoleStr === "design team" ||
      userRoleStr === "production team" ||
      userRoleStr === "planning team"
    ) {
      return true;
    }
    return false;
  }, [userEmailStr, userRoleStr]);

  // Realtime subscription for incoming Revit BIM syncs & HR notifications
  useEffect(() => {
    const channel = supabase
      .channel("topbar-revit-sync-alerts")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "revit_sync_batches" },
        (payload) => {
          const newBatch = payload.new as any;
          if (isBimSyncAuthorized) {
            toast.info(`🔔 New Revit Sync: ${newBatch.model_name || "BIM Model"}`, {
              description: `${newBatch.total_elements || 0} elements received from ${newBatch.designer_name || "Revit Plugin"}. Click to review & link to Project Master.`,
              action: {
                label: "Review Now",
                onClick: () => navigate({ to: "/revit-import" }),
              },
              duration: 9000,
            });
          }
          qc.invalidateQueries({ queryKey: ["pending_revit_syncs_topbar"] });
          qc.invalidateQueries({ queryKey: ["revit_sync_batches"] });
        }
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "hr_notifications" },
        () => {
          qc.invalidateQueries({ queryKey: ["hr_notifications"] });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [qc, navigate, isBimSyncAuthorized]);

  // Notification Bell unread count (HR notifications + pending reactivations)
  const pendingReactivations = usePendingReactivationsCount();
  const unread = notifs.filter((n) => !n.read).length + (pendingReactivations > 0 ? 1 : 0);

  const markAllRead = async () => {
    const ids = notifs.filter((n) => !n.read).map((n) => n.id);
    if (ids.length === 0) return;
    await supabase.from("hr_notifications" as any).update({ read: true }).in("id", ids);
    qc.invalidateQueries({ queryKey: ["hr_notifications"] });
  };

  function toggleTheme() {
    setTheme(theme === "dark" ? "light" : "dark");
  }



  return (
    <header className="h-14 shrink-0 flex items-center gap-3 border-b border-border bg-card/60 px-4">
      <SidebarTrigger className="text-foreground" />
      {titleOverride ? (
        <>
          <div className="h-6 w-px bg-border/80" />
          <div className="flex items-center gap-2 min-w-0">
            {titleOverride.onBack && (
              <button
                onClick={titleOverride.onBack}
                className="h-8 w-8 grid place-items-center rounded-sm border border-border bg-background/60 hover:bg-accent/20 shrink-0"
                title="Back"
              >
                <ArrowLeft className="h-4 w-4" />
              </button>
            )}
            <span className="font-bold text-lg sm:text-xl text-foreground tracking-tight truncate">{titleOverride.title}</span>
            {titleOverride.subtitle && (
              <span className="hidden md:inline text-xs text-muted-foreground whitespace-nowrap">{titleOverride.subtitle}</span>
            )}
          </div>
        </>
      ) : pageTitle ? (
        <>
          <div className="h-6 w-px bg-border/80" />
          <div className="flex items-center gap-2">
            <span
              className={
                pathname === "/yard" || pathname === "/yard/"
                  ? "font-bold text-xl sm:text-2xl text-foreground tracking-tight"
                  : "font-bold text-lg sm:text-xl text-foreground tracking-tight"
              }
            >
              {pageTitle}
            </span>
          </div>
        </>
      ) : (
        <div className="h-6 w-px bg-border" />
      )}
      <div className="flex-1" />
      <div className="ml-auto flex items-center gap-2">
        {/* Tutorial Guide button hidden as requested */}

        {isBimSyncAuthorized && (
          <button
            onClick={() => navigate({ to: "/revit-import" })}
            className={`h-8 px-2.5 flex items-center gap-1.5 rounded-sm border transition-all text-xs font-medium ${
              pendingRevitCount > 0
                ? "border-amber-500/40 bg-amber-500/10 text-amber-500 hover:bg-amber-500/20 shadow-sm"
                : "border-border bg-background/60 hover:bg-accent/20 text-muted-foreground hover:text-foreground"
            }`}
            title={`Revit BIM Sync (${pendingRevitCount} pending review)`}
          >
            <Box className={`h-3.5 w-3.5 ${pendingRevitCount > 0 ? "text-amber-500" : ""}`} />
            <span className="hidden sm:inline font-mono text-[11px]">BIM Sync</span>
            {pendingRevitCount > 0 && (
              <span className="h-4 min-w-4 px-1 grid place-items-center rounded-full bg-amber-500 text-[9px] mono text-black font-bold">
                {pendingRevitCount}
              </span>
            )}
          </button>
        )}

        <button
          onClick={toggleTheme}
          className="h-8 w-8 grid place-items-center rounded-sm border border-border bg-background/60 hover:bg-accent/20 transition-colors"
          title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
        >
          {theme === "dark" ? (
            <Sun className="h-4 w-4" />
          ) : (
            <Moon className="h-4 w-4" />
          )}
        </button>
        <Popover>
          <PopoverTrigger asChild>
            <button className="h-8 w-8 grid place-items-center rounded-sm border border-border bg-background/60 hover:bg-accent/20 relative">
              <Bell className="h-4 w-4" />
              {unread > 0 && (
                <span className="absolute -top-1 -right-1 h-4 min-w-4 px-1 grid place-items-center rounded-full bg-primary text-[9px] mono text-primary-foreground font-bold">{unread}</span>
              )}
            </button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-80 p-0">
            <div className="flex items-center justify-between px-3 py-2 border-b border-border">
              <span className="text-xs mono uppercase tracking-wider text-muted-foreground">Notifications</span>
              {unread > 0 && <button onClick={markAllRead} className="text-xs text-primary hover:underline">Mark all read</button>}
            </div>
            <div className="max-h-96 overflow-y-auto">
              {pendingReactivations > 0 && (
                <Link
                  to="/hr/approvals"
                  search={{ tab: "reactivations" }}
                  className="block px-3 py-2.5 border-b border-border/60 bg-amber-500/10 hover:bg-amber-500/15 transition-colors"
                >
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400 mt-0.5 shrink-0" />
                    <div className="flex-1 min-w-0">
                      <div className="text-xs font-bold text-amber-900 dark:text-amber-200">
                        {pendingReactivations} Inactive Employee{pendingReactivations > 1 ? "s" : ""} Punched Attendance Today!
                      </div>
                      <div className="text-[11px] text-amber-800 dark:text-amber-300 mt-0.5 leading-snug">
                        Workers absent for 10+ days have punched attendance and remain inactive pending HR reactivation approval.
                      </div>
                      <div className="text-[10px] mono text-amber-700 dark:text-amber-400 mt-1 font-semibold flex items-center gap-1">
                        Review in Reactivations Approval &rarr;
                      </div>
                    </div>
                  </div>
                </Link>
              )}
              {notifs.length === 0 && pendingReactivations === 0 ? (
                <div className="p-6 text-center text-xs text-muted-foreground">No notifications</div>
              ) : notifs.map((n) => (
                <Link key={n.id} to={n.link || "/dashboard"} className="block px-3 py-2.5 border-b border-border/60 hover:bg-accent/5">
                  <div className="flex items-start gap-2">
                    {!n.read && <span className="h-1.5 w-1.5 rounded-full bg-primary mt-1.5 shrink-0" />}
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium truncate">{n.title}</div>
                      {n.body && <div className="text-xs text-muted-foreground truncate">{n.body}</div>}
                      <div className="text-[10px] mono text-muted-foreground mt-0.5">{new Date(n.created_at).toLocaleString("en-IN")}</div>
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          </PopoverContent>
        </Popover>
        <div className="hidden sm:flex items-center px-2.5 h-8 rounded-sm border border-border bg-background/60 text-[11px] mono uppercase tracking-wider text-muted-foreground">
          {displayRole}
        </div>
        <Popover>
          <PopoverTrigger asChild>
            <button className="h-8 w-8 grid place-items-center rounded-sm bg-primary text-primary-foreground display text-sm hover:opacity-90" title="Account">
              {initial}
            </button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-64 p-0">
            <div className="px-3 py-3 border-b border-border">
              <div className="flex items-center gap-2.5">
                <div className="h-9 w-9 grid place-items-center rounded-sm bg-primary text-primary-foreground display">{initial}</div>
                <div className="min-w-0">
                  <div className="text-sm font-medium truncate">{email || "Not signed in"}</div>
                  <div className="text-[10px] mono uppercase tracking-wider text-muted-foreground">{displayRole}</div>
                </div>
              </div>
            </div>
            <div className="py-1">
              <Link to="/me/dashboard" className="flex items-center gap-2 px-3 py-2 text-sm hover:bg-accent/10">
                <UserIcon className="h-4 w-4 text-muted-foreground" /> My workspace
              </Link>
              <Link to="/dashboard" className="flex items-center gap-2 px-3 py-2 text-sm hover:bg-accent/10">
                <Settings className="h-4 w-4 text-muted-foreground" /> Dashboard
              </Link>
            </div>
            <div className="border-t border-border py-1">
              <button onClick={signOut} className="w-full flex items-center gap-2 px-3 py-2 text-sm text-destructive hover:bg-destructive/10">
                <LogOut className="h-4 w-4" /> Sign out
              </button>
            </div>
          </PopoverContent>
        </Popover>
      </div>
    </header>
  );
}