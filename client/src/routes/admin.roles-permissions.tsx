import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { authClient } from "@/lib/auth-client";
import { EXPRESS_AUTH } from "@/lib/auth-mode";
import { fetchEmployeeAuth, fetchEmployeeRows, fetchLabourLogins, fetchPermissionRows, usePortalUserFns } from "@/lib/admin-api";
import { PageHeader } from "@/components/PageHeader";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ShieldCheck,
  Users,
  Search,
  RotateCcw,
  Save,
  AlertCircle,
  CheckSquare,
  Square,
  MinusSquare,
  Loader2,
  ChevronDown,
  ChevronUp,
  LayoutDashboard,
  Sliders,
  CalendarRange,
  Activity,
  Warehouse,
  Inbox,
  Receipt,
  HardHat,
  Landmark,
  Settings2,
  Folder,
  IdCard,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { ROLES, refreshRoleFromServer, type Role } from "@/lib/roles";
import {
  ERP_MODULE_STRUCTURE,
  ALL_MODULE_KEYS,
  getDefaultKeysForRole,
  fetchUserModulePermissions,
  saveUserModulePermissions,
  resetUserToRoleDefaults,
  PARENT_TO_SUB_MODULES,
  SUB_TO_PARENT_MODULE,
  type ModuleCategory,
  type SubModuleItem,
} from "@/lib/permissions";
import type { PortalUser } from "@/lib/admin-users.functions";

async function fetchAllRange<T = any>(buildQuery: () => any): Promise<T[]> {
  const out: T[] = [];
  let offset = 0;
  while (true) {
    const { data, error } = await buildQuery().range(offset, offset + 999);
    if (error) throw error;
    const rows = Array.isArray(data) ? data : [];
    out.push(...rows);
    if (rows.length < 1000) break;
    offset += 1000;
  }
  return out;
}

export const Route = createFileRoute("/admin/roles-permissions")({
  head: () => ({
    meta: [
      { title: "Roles & Permissions · VME Precast ERP" },
      { name: "description", content: "Granular module and sub-module access permissions control for ERP portal users and workforce." },
      { property: "og:title", content: "Roles & Permissions · VME Precast ERP" },
      { property: "og:description", content: "Granular module and sub-module access permissions control for ERP portal users and workforce." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: RolesAndPermissionsPage,
});

export interface WorkforceUser {
  id: string; // Auth User ID if portal user, else emp_code
  emp_code: string;
  name: string;
  email: string | null;
  role: Role;
  department: string;
  designation: string;
  sourceTable: "vme_staff" | "vme_management" | "portal_user" | "blue_collar_employees" | "labour_billing_login";
  sourceLabel: "Portal Logins" | "Employee Logins" | "Labour Billing Logins";
  hasPortalAccount: boolean;
  hasCustomPermissions: boolean;
}

function useSessionReady() {
  const [state, setState] = useState<"loading" | "in" | "out">("loading");
  useEffect(() => {
    let active = true;
    authClient.getSession().then(({ data }) => {
      if (active) setState(data.session ? "in" : "out");
    });
    const { data: sub } = authClient.onAuthStateChange((_e, session) => {
      if (active) setState(session ? "in" : "out");
    });
    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, []);
  return state;
}

function CategoryIcon({ name, className = "w-4 h-4 text-primary" }: { name: string; className?: string }) {
  switch (name) {
    case "LayoutDashboard": return <LayoutDashboard className={className} />;
    case "Sliders": return <Sliders className={className} />;
    case "CalendarRange": return <CalendarRange className={className} />;
    case "Activity": return <Activity className={className} />;
    case "Warehouse": return <Warehouse className={className} />;
    case "Inbox": return <Inbox className={className} />;
    case "Receipt": return <Receipt className={className} />;
    case "HardHat": return <HardHat className={className} />;
    case "Landmark": return <Landmark className={className} />;
    case "Settings2": return <Settings2 className={className} />;
    case "Folder": return <Folder className={className} />;
    case "Users": return <Users className={className} />;
    case "ShieldCheck": return <ShieldCheck className={className} />;
    case "IdCard": return <IdCard className={className} />;
    default: return <ShieldCheck className={className} />;
  }
}

function RolesAndPermissionsPage() {
  const session = useSessionReady();
  const { list: fetchPortalUsers } = usePortalUserFns();

  // 1. Fetch Portal Logins
  const { data: portalUsersRaw, isLoading: isLoadingPortal } = useQuery({
    queryKey: ["admin_portal_users"],
    queryFn: () => fetchPortalUsers({ data: undefined as any }),
    enabled: session === "in",
    retry: false,
  });

  // 2. Fetch Employee Logins directly from vme_staff, vme_management, blue_collar_employees (excluding subcontractor_labour) + auth roles
  const { data: employeeRowsRaw, isLoading: isLoadingEmployees } = useQuery({
    queryKey: ["admin_roles_employee_logins"],
    queryFn: async () => {
      if (EXPRESS_AUTH) return fetchEmployeeRows();
      const [staffRows, mgmtRows, bcRows] = await Promise.all([
        fetchAllRange(() => (supabase as any).from("vme_staff").select("emp_id, name, department, department_id, designation").order("emp_id")),
        fetchAllRange(() => (supabase as any).from("vme_management").select("emp_id, name, department, department_id, designation").order("emp_id")),
        fetchAllRange(() => (supabase as any).from("blue_collar_employees").select("emp_id, name, department, department_id, designation").order("emp_id")),
      ]);
      return { staffRows, mgmtRows, bcRows };
    },
    enabled: session === "in",
  });

  const { data: empAuthRows } = useQuery({
    queryKey: ["admin_employee_auth"],
    queryFn: async () => {
      if (EXPRESS_AUTH) return fetchEmployeeAuth();
      try {
        return await fetchAllRange<{ id: string; email: string; last_sign_in_at: string | null; roles: string[] }>(
          () => (supabase as any).rpc("admin_list_employee_auth"),
        );
      } catch {
        return [];
      }
    },
    enabled: session === "in",
    retry: false,
  });

  // 3. Fetch Labour Billing Logins from labour_billing_login table
  const { data: labourBillingRows, isLoading: isLoadingLabourBilling } = useQuery({
    queryKey: ["admin_nmr_logins"],
    queryFn: async () => {
      if (EXPRESS_AUTH) return fetchLabourLogins();
      const { data, error } = await (supabase as any)
        .from("labour_billing_login")
        .select("s_no, username")
        .order("s_no");
      if (error) return [];
      return (data || []) as Array<{ s_no: number; username: string }>;
    },
    enabled: session === "in",
  });

  // 3. Fetch Custom Overrides list from DB
  const { data: customPermissionsList, refetch: refetchCustomOverrides } = useQuery({
    queryKey: ["user_module_permissions_all"],
    queryFn: async () => {
      if (EXPRESS_AUTH) return fetchPermissionRows();
      try {
        const { data, error } = await (supabase as any)
          .from("user_module_permissions")
          .select("emp_code, module_key, is_granted");
        if (error || !data) return [];
        return data as Array<{ emp_code: string; module_key: string; is_granted: boolean }>;
      } catch {
        return [];
      }
    },
    staleTime: 10 * 1000,
  });

  // Build set of custom permission codes
  const customOverrideCodesSet = useMemo(() => {
    const set = new Set<string>();
    if (customPermissionsList) {
      for (const row of customPermissionsList) {
        if (row.emp_code) set.add(row.emp_code.trim().toUpperCase());
      }
    }
    // Also scan localStorage for local cache
    if (typeof window !== "undefined") {
      try {
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (key && key.startsWith("erp_custom_permissions_")) {
            const code = key.replace("erp_custom_permissions_", "").trim().toUpperCase();
            if (code) set.add(code);
          }
        }
      } catch {}
    }
    return set;
  }, [customPermissionsList]);

  // Map employee auth accounts by emp code
  const empAuthByCode = useMemo(() => {
    const map = new Map<string, { id: string; email: string; roles: string[] }>();
    for (const u of empAuthRows || []) {
      const emailLower = (u.email || "").trim().toLowerCase();
      if (emailLower.endsWith("@employee.precast.erp")) {
        const rawCode = emailLower.split("@")[0].toUpperCase();
        if (rawCode && rawCode !== "EMPLOYEE") {
          map.set(rawCode, u);
          if (!isNaN(Number(rawCode))) {
            map.set(String(parseInt(rawCode, 10)), u);
            map.set(String(parseInt(rawCode, 10)).padStart(5, "0"), u);
          }
        }
      }
    }
    return map;
  }, [empAuthRows]);

  // Combine the exact 3 groups from /admin/users: Portal Logins, Employee Logins, Labour Billing Logins
  const workforceUsers = useMemo<WorkforceUser[]>(() => {
    const list: WorkforceUser[] = [];

    // 1. Portal Logins (non-@employee.precast.erp and non-@labour.precast.erp accounts)
    const portalList = ((portalUsersRaw || []) as PortalUser[]).filter((p) => {
      const emailLower = (p.email || "").trim().toLowerCase();
      return !emailLower.endsWith("@employee.precast.erp") && !emailLower.endsWith("@labour.precast.erp");
    });
    for (const p of portalList) {
      const emailLower = (p.email || "").trim().toLowerCase();
      const displayUsername =
        (p.username && p.username.trim()) ||
        (p.user_metadata?.username && String(p.user_metadata.username).trim()) ||
        (p.user_metadata?.full_name && String(p.user_metadata.full_name).trim()) ||
        (p.email ? p.email.split("@")[0] : p.id.slice(0, 8));

      const rawCode =
        (p.user_metadata?.emp_code && String(p.user_metadata.emp_code).trim().toUpperCase()) ||
        displayUsername.toUpperCase();

      let role: Role = "Employee";
      if (p.roles && p.roles[0] && ROLES.includes(p.roles[0] as Role)) {
        role = p.roles[0] as Role;
      } else if (p.user_metadata?.role && ROLES.includes(p.user_metadata.role as Role)) {
        role = p.user_metadata.role as Role;
      }

      const hasCustom =
        customOverrideCodesSet.has(rawCode) ||
        customOverrideCodesSet.has(p.id);

      list.push({
        id: p.id,
        emp_code: rawCode,
        name: displayUsername,
        email: emailLower || p.email,
        role,
        department: p.user_metadata?.department || "Portal",
        designation: p.user_metadata?.designation || role,
        sourceTable: "portal_user",
        sourceLabel: "Portal Logins",
        hasPortalAccount: true,
        hasCustomPermissions: hasCustom,
      });
    }

    // 2. Employee Logins (vme_staff, vme_management, blue_collar_employees — excluding subcontractor_labour)
    const seenEmpCodes = new Set<string>();
    const pushEmpRow = (
      r: any,
      sourceTable: "vme_staff" | "vme_management" | "blue_collar_employees",
    ) => {
      const cleanCode = String(r.emp_id ?? "").trim().toUpperCase();
      if (!cleanCode || seenEmpCodes.has(cleanCode)) return;
      seenEmpCodes.add(cleanCode);

      const unpadded = !isNaN(Number(cleanCode)) ? String(parseInt(cleanCode, 10)) : cleanCode;
      const padded = !isNaN(Number(cleanCode)) ? String(parseInt(cleanCode, 10)).padStart(5, "0") : cleanCode;
      const authUser =
        empAuthByCode.get(cleanCode) ||
        empAuthByCode.get(padded) ||
        empAuthByCode.get(unpadded);

      let role: Role = "Employee";
      if (authUser?.roles?.[0] && ROLES.includes(authUser.roles[0] as Role)) {
        role = authUser.roles[0] as Role;
      } else if (sourceTable === "vme_management") {
        role = "Management";
      }

      const hasCustom =
        customOverrideCodesSet.has(cleanCode) ||
        customOverrideCodesSet.has(unpadded) ||
        customOverrideCodesSet.has(padded) ||
        (authUser ? customOverrideCodesSet.has(authUser.id) : false);

      const dept =
        (r.department && String(r.department).trim()) ||
        (r.department_id && String(r.department_id).trim()) ||
        "—";

      list.push({
        id: authUser?.id || cleanCode,
        emp_code: cleanCode,
        name: (r.name && String(r.name).trim()) || cleanCode,
        email: authUser?.email || `${cleanCode.toLowerCase()}@employee.precast.erp`,
        role,
        department: dept,
        designation: (r.designation && String(r.designation).trim()) || role,
        sourceTable,
        sourceLabel: "Employee Logins",
        hasPortalAccount: Boolean(authUser),
        hasCustomPermissions: hasCustom,
      });
    };

    (employeeRowsRaw?.staffRows || []).forEach((r: any) => pushEmpRow(r, "vme_staff"));
    (employeeRowsRaw?.mgmtRows || []).forEach((r: any) => pushEmpRow(r, "vme_management"));
    (employeeRowsRaw?.bcRows || []).forEach((r: any) => pushEmpRow(r, "blue_collar_employees"));

    // 3. Labour Billing Logins (public.labour_billing_login)
    for (const lb of labourBillingRows || []) {
      const uname = String(lb.username || "").trim();
      if (!uname) continue;
      const upperKey = uname.toUpperCase();
      const hasCustom = customOverrideCodesSet.has(upperKey) || customOverrideCodesSet.has(uname);

      list.push({
        id: `lb-${lb.s_no}`,
        emp_code: upperKey,
        name: uname,
        email: null,
        role: "Employee",
        department: "Labour Billing",
        designation: "NMR / Labour Billing",
        sourceTable: "labour_billing_login",
        sourceLabel: "Labour Billing Logins",
        hasPortalAccount: false,
        hasCustomPermissions: hasCustom,
      });
    }

    return list;
  }, [portalUsersRaw, employeeRowsRaw, empAuthByCode, labourBillingRows, customOverrideCodesSet]);

  // Selected User state
  const [selectedUser, setSelectedUser] = useState<WorkforceUser | null>(null);

  // Set default selection when workforceUsers loads
  useEffect(() => {
    if (!selectedUser && workforceUsers.length > 0) {
      setSelectedUser(workforceUsers[0]);
    } else if (selectedUser) {
      const updated = workforceUsers.find((u) => u.emp_code === selectedUser.emp_code);
      if (updated && updated.hasCustomPermissions !== selectedUser.hasCustomPermissions) {
        setSelectedUser(updated);
      }
    }
  }, [workforceUsers]);

  // Category & search filters on left panel
  const [userSearch, setUserSearch] = useState("");
  const [userCategoryFilter, setUserCategoryFilter] = useState<string>("all");

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return workforceUsers.filter((u) => {
      // Category filter
      if (userCategoryFilter !== "all" && u.sourceLabel !== userCategoryFilter) {
        return false;
      }
      if (!q) return true;
      return u.name.toLowerCase().includes(q);
    });
  }, [workforceUsers, userSearch, userCategoryFilter]);

  // Permissions matrix state for the currently selected user
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [initialKeys, setInitialKeys] = useState<Set<string>>(new Set());
  const [isLoadingPermissions, setIsLoadingPermissions] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  // Category Dropdown Filter on the right panel
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<string>("all");
  const [collapsedCategories, setCollapsedCategories] = useState<Record<string, boolean>>({});

  // Sub-module expansion state per module key (e.g. "accounts-bank-vouchers", "accounts-purchases")
  const [expandedModules, setExpandedModules] = useState<Record<string, boolean>>({});

  const toggleModuleExpanded = (modKey: string) => {
    setExpandedModules((prev) => ({
      ...prev,
      [modKey]: !prev[modKey],
    }));
  };

  // Default module allotment rule:
  // - vme_staff and blue_collar_employees: Default module as ESS (6 modules)
  // - vme_management and subcontractor_labour: Initially NO module allotted (0 modules)
  const ESS_MODULE_KEYS = useMemo(
    () => [
      "me-dashboard",
      "me-attendance",
      "me-face-attendance",
      "me-leave",
      "me-payroll",
      "me-settings",
    ],
    []
  );

  const getDefaultKeysForUser = (user: WorkforceUser | null): Set<string> => {
    if (!user) return new Set();
    if (user.sourceTable === "labour_billing_login") return new Set();

    // The assigned role's full module suite is the authoritative default for all roles
    return getDefaultKeysForRole(user.role);
  };

  // Load permissions whenever selectedUser changes
  useEffect(() => {
    if (!selectedUser) return;
    let active = true;
    setIsLoadingPermissions(true);

    fetchUserModulePermissions(selectedUser.emp_code, selectedUser.id).then(({ hasCustom, grantedKeys }) => {
      if (!active) return;
      if (hasCustom) {
        setSelectedKeys(new Set(grantedKeys));
        setInitialKeys(new Set(grantedKeys));
      } else {
        const defaults = getDefaultKeysForUser(selectedUser);
        setSelectedKeys(new Set(defaults));
        setInitialKeys(new Set(defaults));
      }
      setIsLoadingPermissions(false);
    }).catch((e: any) => {
      // Stay in the loading state: saving now would overwrite permissions nobody has seen
      if (active) toast.error(e?.message || "Could not load the permissions of this user");
    });

    return () => {
      active = false;
    };
  }, [selectedUser?.emp_code, selectedUser?.role, selectedUser?.sourceTable]);

  // Dirty check: check if modified
  const isDirty = useMemo(() => {
    if (selectedKeys.size !== initialKeys.size) return true;
    for (const key of selectedKeys) {
      if (!initialKeys.has(key)) return true;
    }
    return false;
  }, [selectedKeys, initialKeys]);

  // Toggle sub-module key with parent synchronization
  const handleToggleSubModule = (parentKey: string, subKey: string) => {
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      const isCurrentlyChecked = next.has(subKey);

      if (isCurrentlyChecked) {
        next.delete(subKey);
        if (subKey === "accounts-bank-vouchers:imprest") {
          next.delete("accounts-imprest");
        }

        // Check if any sibling sub-modules of parentKey remain active
        const siblings = PARENT_TO_SUB_MODULES[parentKey] || [];
        const hasAnyActiveSibling = siblings.some((s) => s.key !== subKey && next.has(s.key));
        if (!hasAnyActiveSibling) {
          next.delete(parentKey);
        }
      } else {
        next.add(subKey);
        // Automatically ensure parent key is granted when a sub-module is active
        next.add(parentKey);
        if (subKey === "accounts-bank-vouchers:imprest") {
          next.add("accounts-imprest");
        }
      }
      return next;
    });
  };

  // Toggle module key (cascades to all sub-modules if present)
  const handleToggleModule = (key: string) => {
    const subs = PARENT_TO_SUB_MODULES[key];
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (subs && subs.length > 0) {
        const allSubsChecked = subs.every((s) => next.has(s.key)) && next.has(key);
        if (allSubsChecked) {
          next.delete(key);
          subs.forEach((s) => next.delete(s.key));
          if (key === "accounts-bank-vouchers") {
            next.delete("accounts-imprest");
          }
        } else {
          next.add(key);
          subs.forEach((s) => next.add(s.key));
          if (key === "accounts-bank-vouchers") {
            next.add("accounts-imprest");
          }
        }
      } else {
        if (next.has(key)) {
          next.delete(key);
        } else {
          next.add(key);
        }
      }
      return next;
    });
  };

  // Toggle entire category (cascades to modules AND their sub-modules)
  const handleToggleCategory = (category: ModuleCategory) => {
    const catKeys: string[] = [];
    for (const mod of category.modules) {
      catKeys.push(mod.key);
      if (mod.subModules && mod.subModules.length > 0) {
        for (const sub of mod.subModules) {
          catKeys.push(sub.key);
        }
      }
    }
    const allChecked = catKeys.every((k) => selectedKeys.has(k));

    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (allChecked) {
        for (const k of catKeys) next.delete(k);
        if (category.id === "accounts") {
          next.delete("accounts-imprest");
        }
      } else {
        for (const k of catKeys) next.add(k);
        if (category.id === "accounts") {
          next.add("accounts-imprest");
        }
      }
      return next;
    });
  };

  // Quick Action: Grant All Modules
  const handleSelectAll = () => {
    const all = new Set(ALL_MODULE_KEYS);
    all.add("accounts-imprest");
    setSelectedKeys(all);
  };

  // Quick Action: Deselect All Modules
  const handleDeselectAll = () => {
    setSelectedKeys(new Set());
  };

  // Quick Action: Reset to Base Role Defaults
  const handleResetToRoleDefaults = async () => {
    if (!selectedUser) return;
    const defaults = getDefaultKeysForUser(selectedUser);
    setSelectedKeys(new Set(defaults));

    try {
      await resetUserToRoleDefaults(selectedUser.emp_code, selectedUser.id);
      setInitialKeys(new Set(defaults));
      toast.success(
        defaults.size > 0
          ? `Reset ${selectedUser.name}'s permissions to default ESS access`
          : `Reset ${selectedUser.name}'s permissions (no modules allotted by default)`
      );
      refetchCustomOverrides();
      refreshRoleFromServer();
    } catch {
      toast.error("Could not reset permissions to defaults");
    }
  };

  // Save changes
  const handleSavePermissions = async () => {
    if (!selectedUser) return;
    setIsSaving(true);
    try {
      const grantedArray = Array.from(selectedKeys);
      const res = await saveUserModulePermissions({
        empCode: selectedUser.emp_code,
        userId: selectedUser.id || null,
        grantedKeys: grantedArray,
        grantedBy: "Admin",
      });

      if (res.success) {
        setInitialKeys(new Set(selectedKeys));
        toast.success(`Permissions saved for ${selectedUser.name} (${grantedArray.length} modules granted)`);
        refetchCustomOverrides();
        refreshRoleFromServer();
      } else {
        toast.error(res.error || "Failed to save permissions");
      }
    } catch (e: any) {
      toast.error(e?.message || "An error occurred while saving permissions");
    } finally {
      setIsSaving(false);
    }
  };

  // Toggle category collapse
  const toggleCollapse = (catId: string) => {
    setCollapsedCategories((prev) => ({
      ...prev,
      [catId]: !prev[catId],
    }));
  };

  // Filtered module categories based strictly on dropdown selection
  const displayedCategories = useMemo(() => {
    if (selectedCategoryFilter === "all") {
      return ERP_MODULE_STRUCTURE;
    }
    return ERP_MODULE_STRUCTURE.filter((cat) => cat.id === selectedCategoryFilter);
  }, [selectedCategoryFilter]);

  // Overall grant percentage for selected user
  const totalModuleCount = ALL_MODULE_KEYS.length;
  const grantedCount = selectedKeys.size;
  const grantPercentage = Math.round((grantedCount / (totalModuleCount || 1)) * 100);

  // Source table badge styling helper
  const getSourceBadge = (sourceLabel: WorkforceUser["sourceLabel"]) => {
    switch (sourceLabel) {
      case "Portal Logins":
        return <Badge className="text-[10px] px-1.5 py-0 h-4 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">Portal Logins</Badge>;
      case "Employee Logins":
        return <Badge className="text-[10px] px-1.5 py-0 h-4 bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20">Employee Logins</Badge>;
      case "Labour Billing Logins":
        return <Badge className="text-[10px] px-1.5 py-0 h-4 bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20">Labour Billing Logins</Badge>;
      default:
        return null;
    }
  };

  return (
    <div className="w-full min-h-screen bg-background">
      <div className="p-2 w-full">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-2 items-start">

          {/* ================= LEFT PANEL: USER DIRECTORY ================= */}
          <div className="lg:col-span-4 xl:col-span-3">
            <Card className="shadow-xs border-border flex flex-col h-[calc(100vh-74px)]">
              <CardHeader className="p-2 border-b border-border/60 shrink-0 space-y-1.5">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-sm font-semibold flex items-center gap-1.5">
                    <Users className="w-4 h-4 text-primary" />
                    <span>User Directory</span>
                    <Badge variant="secondary" className="ml-1 text-[11px] h-5 px-1.5">
                      {filteredUsers.length}
                    </Badge>
                  </CardTitle>
                </div>

                {/* Search Bar + Category Dropdown Filter */}
                <div className="flex items-center gap-1.5">
                  <div className="relative flex-1 min-w-0">
                    <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-muted-foreground" />
                    <Input
                      placeholder="Search name..."
                      value={userSearch}
                      onChange={(e) => setUserSearch(e.target.value)}
                      className="pl-8 h-8 text-xs"
                    />
                  </div>
                  <Select value={userCategoryFilter} onValueChange={setUserCategoryFilter}>
                    <SelectTrigger className="w-[130px] h-8 text-xs shrink-0 bg-background font-medium">
                      <SelectValue placeholder="Category" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All ({workforceUsers.length})</SelectItem>
                      <SelectItem value="Portal Logins">Portal Logins</SelectItem>
                      <SelectItem value="Employee Logins">Employee Logins</SelectItem>
                      <SelectItem value="Labour Billing Logins">Labour Billing Logins</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </CardHeader>

              <CardContent className="p-1.5 flex-1 overflow-hidden">
                {isLoadingPortal || isLoadingEmployees || isLoadingLabourBilling ? (
                  <div className="h-full flex flex-col items-center justify-center text-xs text-muted-foreground gap-2">
                    <Loader2 className="w-4 h-4 animate-spin text-primary" />
                    <span>Loading workforce employees…</span>
                  </div>
                ) : filteredUsers.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-xs text-muted-foreground px-4 text-center">
                    <AlertCircle className="w-6 h-6 mb-1 text-muted-foreground/60" />
                    <span>No employees found matching &quot;{userSearch}&quot;</span>
                  </div>
                ) : (
                  <div className="h-full overflow-y-auto space-y-1 pr-1">
                    {filteredUsers.map((user) => {
                      const isSelected = selectedUser?.id === user.id && selectedUser?.sourceLabel === user.sourceLabel;
                      return (
                        <div
                          key={`${user.sourceLabel}-${user.id}-${user.emp_code}`}
                          onClick={() => setSelectedUser(user)}
                          className={`group px-2.5 py-2 rounded-md border text-left cursor-pointer transition-all duration-120 ${
                            isSelected
                              ? "bg-primary/10 border-primary ring-1 ring-primary/30 shadow-xs"
                              : "border-border/50 hover:bg-muted/50 hover:border-border"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <div
                                className={`w-7 h-7 rounded-full flex items-center justify-center font-bold text-[10px] shrink-0 ${
                                  isSelected
                                    ? "bg-primary text-primary-foreground shadow-2xs"
                                    : "bg-muted text-muted-foreground group-hover:bg-primary/15 group-hover:text-primary"
                                }`}
                              >
                                {user.name.slice(0, 2).toUpperCase()}
                              </div>
                              <div className="min-w-0">
                                <div className="font-semibold text-xs text-foreground truncate">
                                  {user.name}
                                </div>
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* ================= RIGHT PANEL: MODULES IN ONE SCROLLABLE CARD ================= */}
          <div className="lg:col-span-8 xl:col-span-9 space-y-2">
            {!selectedUser ? (
              <Card className="h-[calc(100vh-74px)] flex flex-col items-center justify-center text-center border-dashed">
                <CardContent className="space-y-2">
                  <div className="w-12 h-12 rounded-full bg-primary/10 text-primary mx-auto flex items-center justify-center">
                    <ShieldCheck className="w-6 h-6" />
                  </div>
                  <h3 className="text-sm font-semibold">Select an Employee</h3>
                  <p className="text-xs text-muted-foreground max-w-xs mx-auto">
                    Select an employee from the workforce directory to configure their module permissions.
                  </p>
                </CardContent>
              </Card>
            ) : (
              <>
                {/* Compact User Header & Action Bar */}
                <Card className="border-border shadow-2xs">
                  <CardContent className="p-2.5">
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
                      {/* Left: User Details */}
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-9 h-9 rounded-lg bg-primary/10 text-primary flex items-center justify-center font-bold text-xs border border-primary/20 shrink-0">
                          {selectedUser.name.slice(0, 2).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <h2 className="text-sm font-bold text-foreground truncate">{selectedUser.name}</h2>
                            <Badge variant="outline" className="font-mono text-[10px] h-4 px-1.5">
                              #{selectedUser.emp_code}
                            </Badge>
                            {getSourceBadge(selectedUser.sourceLabel)}
                          </div>
                          <div className="text-[11px] text-muted-foreground mt-0.5 flex items-center gap-1.5 truncate">
                            <span>{selectedUser.department} • {selectedUser.designation}</span>
                          </div>
                        </div>
                      </div>

                      {/* Right: Access Count + Unsaved + Save Button */}
                      <div className="flex items-center gap-2.5 flex-wrap shrink-0">
                        <div className="flex items-center gap-1.5 text-xs bg-muted/40 border border-border/60 rounded px-2 py-1">
                          <span className="text-[11px] text-muted-foreground whitespace-nowrap">Access:</span>
                          <span className="font-mono text-[11px] text-foreground font-semibold whitespace-nowrap">
                            {grantedCount} / {totalModuleCount} ({grantPercentage}%)
                          </span>
                        </div>
                        {isDirty && (
                          <div className="flex items-center gap-1 text-[11px] text-amber-600 dark:text-amber-400 font-medium bg-amber-500/10 px-2 py-1 rounded border border-amber-500/20">
                            <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                            <span>Unsaved</span>
                          </div>
                        )}
                        <Button
                          size="sm"
                          onClick={handleSavePermissions}
                          disabled={isSaving || !isDirty}
                          className={`h-8 text-xs gap-1.5 font-medium transition-all ${
                            isDirty ? "bg-primary text-primary-foreground shadow-sm" : ""
                          }`}
                        >
                          {isSaving ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              <span>Saving…</span>
                            </>
                          ) : (
                            <>
                              <Save className="w-3.5 h-3.5" />
                              <span>Save Permissions {isDirty && "*"}</span>
                            </>
                          )}
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>

                {/* ================= ONE CARD CONTAINING ALL MODULES & SCROLL ================= */}
                <Card className="border-border shadow-xs flex flex-col h-[calc(100vh-146px)]">
                  {/* Card Header with Category Dropdown Filter */}
                  <CardHeader className="py-2 px-3 border-b border-border/60 bg-muted/20 shrink-0">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-medium text-muted-foreground whitespace-nowrap">
                          Filter Category:
                        </span>
                        <Select
                          value={selectedCategoryFilter}
                          onValueChange={setSelectedCategoryFilter}
                        >
                          <SelectTrigger className="w-[220px] md:w-[260px] h-8 text-xs bg-background">
                            <SelectValue placeholder="All Categories" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="all">
                              All Categories ({ERP_MODULE_STRUCTURE.length})
                            </SelectItem>
                            {ERP_MODULE_STRUCTURE.map((cat) => (
                              <SelectItem key={cat.id} value={cat.id}>
                                {cat.title} ({cat.modules.length})
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                  </CardHeader>

                  {/* Card Content with Vertical Scroll Option */}
                  <CardContent className="p-2 flex-1 overflow-hidden">
                    {isLoadingPermissions ? (
                      <div className="h-full flex items-center justify-center text-xs text-muted-foreground gap-2">
                        <Loader2 className="w-4 h-4 animate-spin text-primary" />
                        <span>Loading modules…</span>
                      </div>
                    ) : (
                      <div className="h-full overflow-y-auto pr-1.5 space-y-2">
                        {displayedCategories.map((category) => {
                          const catModuleKeys = category.modules.map((m) => m.key);
                          const grantedInCat = catModuleKeys.filter((k) => selectedKeys.has(k)).length;
                          const totalInCat = catModuleKeys.length;
                          const allCatChecked = totalInCat > 0 && grantedInCat === totalInCat;
                          const someCatChecked = grantedInCat > 0 && grantedInCat < totalInCat;
                          const isCollapsed = collapsedCategories[category.id] || false;
                          const userDefaults = getDefaultKeysForUser(selectedUser);

                          return (
                            <div
                              key={category.id}
                              className="rounded-lg border border-border/70 bg-card overflow-hidden transition-all shadow-2xs"
                            >
                              {/* Category Header Strip */}
                              <div className="px-3 py-2 bg-muted/30 border-b border-border/50 flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2.5 min-w-0">
                                  {/* Master Category Checkbox */}
                                  <div
                                    onClick={() => handleToggleCategory(category)}
                                    className="cursor-pointer p-0.5 rounded hover:bg-muted shrink-0"
                                    title={allCatChecked ? "Deselect entire category" : "Select entire category"}
                                  >
                                    {allCatChecked ? (
                                      <CheckSquare className="w-4 h-4 text-primary" />
                                    ) : someCatChecked ? (
                                      <MinusSquare className="w-4 h-4 text-primary/70" />
                                    ) : (
                                      <Square className="w-4 h-4 text-muted-foreground" />
                                    )}
                                  </div>

                                  {/* Icon & Title */}
                                  <div
                                    onClick={() => toggleCollapse(category.id)}
                                    className="flex items-center gap-2 cursor-pointer select-none min-w-0"
                                  >
                                    <CategoryIcon name={category.iconName} className="w-3.5 h-3.5 text-primary shrink-0" />
                                    <span className="font-semibold text-xs text-foreground truncate">
                                      {category.title}
                                    </span>
                                    <Badge
                                      variant={grantedInCat === totalInCat ? "default" : grantedInCat > 0 ? "secondary" : "outline"}
                                      className="text-[10px] px-1.5 py-0 font-mono h-4 shrink-0"
                                    >
                                      {grantedInCat} / {totalInCat}
                                    </Badge>
                                  </div>
                                </div>

                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-6 w-6 text-muted-foreground"
                                  onClick={() => toggleCollapse(category.id)}
                                >
                                  {isCollapsed ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
                                </Button>
                              </div>

                              {/* Sub-Modules Checkbox Grid */}
                              {!isCollapsed && (
                                <div className="p-2.5 bg-card/50">
                                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2">
                                    {category.modules.map((mod) => {
                                      const hasSubModules = Boolean(mod.subModules && mod.subModules.length > 0);
                                      const subs = mod.subModules || [];
                                      const grantedSubsCount = subs.filter((s) => selectedKeys.has(s.key)).length;
                                      const totalSubsCount = subs.length;
                                      const isAllSubsChecked = totalSubsCount > 0 && grantedSubsCount === totalSubsCount && selectedKeys.has(mod.key);
                                      const isSomeSubsChecked = totalSubsCount > 0 && (grantedSubsCount > 0 || selectedKeys.has(mod.key)) && !isAllSubsChecked;
                                      const isModChecked = selectedKeys.has(mod.key);
                                      const isExpanded = Boolean(expandedModules[mod.key]);

                                      const isRoleDefault = userDefaults.has(mod.key);
                                      const isModifiedFromDefault = hasSubModules
                                        ? subs.some((s) => selectedKeys.has(s.key) !== userDefaults.has(s.key)) || (isModChecked !== isRoleDefault)
                                        : isModChecked !== isRoleDefault;

                                      if (!hasSubModules) {
                                        return (
                                          <div
                                            key={mod.key}
                                            onClick={() => handleToggleModule(mod.key)}
                                            className={cn(
                                              "px-2.5 py-1.5 rounded-md border text-left cursor-pointer transition-all duration-100 flex items-center gap-2 select-none",
                                              isModChecked
                                                ? "bg-primary/5 border-primary/40 shadow-2xs"
                                                : "border-border/50 bg-background/50 hover:bg-muted/40 hover:border-border"
                                            )}
                                          >
                                            <Checkbox
                                              checked={isModChecked}
                                              onCheckedChange={() => handleToggleModule(mod.key)}
                                              className="h-3.5 w-3.5 shrink-0"
                                              onClick={(e) => e.stopPropagation()}
                                            />
                                            <div className="flex-1 min-w-0 flex items-center justify-between gap-1">
                                              <div className="font-medium text-[11px] text-foreground truncate">
                                                {mod.title}
                                              </div>
                                              <div className="flex items-center gap-1 shrink-0">
                                                {isRoleDefault && (
                                                  <span
                                                    className="text-[8px] px-1 rounded bg-muted text-muted-foreground font-mono"
                                                    title="Default for role"
                                                  >
                                                    Def
                                                  </span>
                                                )}
                                                {isModifiedFromDefault && (
                                                  <span
                                                    className={cn(
                                                      "text-[8px] px-1 rounded font-mono font-medium",
                                                      isModChecked
                                                        ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30"
                                                        : "bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/30"
                                                    )}
                                                  >
                                                    {isModChecked ? "+Add" : "-Off"}
                                                  </span>
                                                )}
                                              </div>
                                            </div>
                                          </div>
                                        );
                                      }

                                      return (
                                        <div
                                          key={mod.key}
                                          className={cn(
                                            "rounded-md border text-left transition-all duration-150 select-none",
                                            isExpanded
                                              ? "col-span-1 md:col-span-2 xl:col-span-3 p-2.5 bg-primary/[0.03] border-primary/40 shadow-xs"
                                              : "px-2.5 py-1.5 border-border/60 bg-background/50 hover:border-primary/30",
                                            isAllSubsChecked && !isExpanded && "bg-primary/5 border-primary/40 shadow-2xs",
                                            isSomeSubsChecked && !isExpanded && "bg-amber-500/[0.06] border-amber-500/40"
                                          )}
                                        >
                                          {/* Parent Module Bar */}
                                          <div
                                            onClick={() => handleToggleModule(mod.key)}
                                            className="flex items-center gap-2 cursor-pointer"
                                          >
                                            <Checkbox
                                              checked={isAllSubsChecked ? true : isSomeSubsChecked ? "indeterminate" : false}
                                              onCheckedChange={() => handleToggleModule(mod.key)}
                                              className="h-3.5 w-3.5 shrink-0"
                                              onClick={(e) => e.stopPropagation()}
                                            />
                                            <div className="flex-1 min-w-0 flex items-center justify-between gap-1.5 flex-wrap">
                                              <div className="flex items-center gap-1.5 min-w-0">
                                                <span className="font-semibold text-[11px] text-foreground truncate">
                                                  {mod.title}
                                                </span>
                                              </div>

                                              <div className="flex items-center gap-1.5 shrink-0">
                                                {/* Sub-modules count pill button */}
                                                <button
                                                  type="button"
                                                  onClick={(e) => {
                                                    e.stopPropagation();
                                                    toggleModuleExpanded(mod.key);
                                                  }}
                                                  className={cn(
                                                    "inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium transition-all border cursor-pointer",
                                                    isExpanded
                                                      ? "bg-primary text-primary-foreground border-primary shadow-xs"
                                                      : grantedSubsCount > 0
                                                      ? "bg-primary/10 text-primary border-primary/20 hover:bg-primary/20"
                                                      : "bg-muted text-muted-foreground border-border hover:bg-muted/80"
                                                  )}
                                                  title="Click to view & select granular sub-modules"
                                                >
                                                  <span>{grantedSubsCount} / {totalSubsCount} Sub-modules</span>
                                                  <ChevronDown className={cn("w-3 h-3 transition-transform duration-200", isExpanded && "rotate-180")} />
                                                </button>

                                                {isRoleDefault && (
                                                  <span
                                                    className="text-[8px] px-1 rounded bg-muted text-muted-foreground font-mono"
                                                    title="Default for role"
                                                  >
                                                    Def
                                                  </span>
                                                )}
                                                {isModifiedFromDefault && (
                                                  <span
                                                    className={cn(
                                                      "text-[8px] px-1 rounded font-mono font-medium",
                                                      isAllSubsChecked
                                                        ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30"
                                                        : isSomeSubsChecked
                                                        ? "bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30"
                                                        : "bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/30"
                                                    )}
                                                  >
                                                    {isAllSubsChecked ? "+Add" : isSomeSubsChecked ? "Partial" : "-Off"}
                                                  </span>
                                                )}
                                              </div>
                                            </div>
                                          </div>

                                          {/* Expanded Sub-Modules Grid */}
                                          {isExpanded && (
                                            <div className="mt-2.5 pt-2 border-t border-border/60 space-y-2">
                                              <div className="flex items-center justify-between text-[11px] text-muted-foreground px-0.5">
                                                <span className="font-medium text-foreground/85 flex items-center gap-1.5">
                                                  <span>Granular Sub-Modules</span>
                                                  <span className="text-[10px] text-muted-foreground">({grantedSubsCount} of {totalSubsCount} active)</span>
                                                </span>
                                                <div className="flex items-center gap-2">
                                                  <button
                                                    type="button"
                                                    onClick={(e) => {
                                                      e.stopPropagation();
                                                      setSelectedKeys((prev) => {
                                                        const next = new Set(prev);
                                                        next.add(mod.key);
                                                        subs.forEach((s) => next.add(s.key));
                                                        if (mod.key === "accounts-bank-vouchers") next.add("accounts-imprest");
                                                        return next;
                                                      });
                                                    }}
                                                    className="text-[10px] text-primary hover:underline font-medium cursor-pointer"
                                                  >
                                                    Select All
                                                  </button>
                                                  <span className="text-muted-foreground/40">•</span>
                                                  <button
                                                    type="button"
                                                    onClick={(e) => {
                                                      e.stopPropagation();
                                                      setSelectedKeys((prev) => {
                                                        const next = new Set(prev);
                                                        next.delete(mod.key);
                                                        subs.forEach((s) => next.delete(s.key));
                                                        if (mod.key === "accounts-bank-vouchers") next.delete("accounts-imprest");
                                                        return next;
                                                      });
                                                    }}
                                                    className="text-[10px] text-muted-foreground hover:text-foreground font-medium cursor-pointer"
                                                  >
                                                    Clear All
                                                  </button>
                                                </div>
                                              </div>

                                              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-1.5">
                                                {subs.map((sub) => {
                                                  const isSubChecked = selectedKeys.has(sub.key);
                                                  const isSubDefault = userDefaults.has(sub.key);
                                                  const isSubModified = isSubChecked !== isSubDefault;

                                                  return (
                                                    <div
                                                      key={sub.key}
                                                      onClick={(e) => {
                                                        e.stopPropagation();
                                                        handleToggleSubModule(mod.key, sub.key);
                                                      }}
                                                      className={cn(
                                                        "px-2.5 py-1.5 rounded border text-left cursor-pointer transition-all flex items-center gap-2 select-none",
                                                        isSubChecked
                                                          ? "bg-primary/10 border-primary/50 text-foreground shadow-2xs"
                                                          : "bg-background border-border/60 hover:bg-muted/50 text-muted-foreground hover:text-foreground"
                                                      )}
                                                    >
                                                      <Checkbox
                                                        checked={isSubChecked}
                                                        onCheckedChange={() => handleToggleSubModule(mod.key, sub.key)}
                                                        className="h-3 w-3 shrink-0"
                                                        onClick={(e) => e.stopPropagation()}
                                                      />
                                                      <div className="flex-1 min-w-0 flex items-center justify-between gap-1">
                                                        <span className="text-[11px] font-medium truncate">
                                                          {sub.title}
                                                        </span>
                                                        <div className="flex items-center gap-1 shrink-0">
                                                          {isSubDefault && (
                                                            <span
                                                              className="text-[8px] px-1 rounded bg-muted text-muted-foreground font-mono"
                                                              title="Default for role"
                                                            >
                                                              Def
                                                            </span>
                                                          )}
                                                          {isSubModified && (
                                                            <span
                                                              className={cn(
                                                                "text-[8px] px-1 rounded font-mono font-medium",
                                                                isSubChecked
                                                                  ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30"
                                                                  : "bg-rose-500/15 text-rose-600 dark:text-rose-400 border border-rose-500/30"
                                                              )}
                                                            >
                                                              {isSubChecked ? "+Add" : "-Off"}
                                                            </span>
                                                          )}
                                                        </div>
                                                      </div>
                                                    </div>
                                                  );
                                                })}
                                              </div>
                                            </div>
                                          )}
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </CardContent>
                </Card>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default RolesAndPermissionsPage;
