export const ROLES = [
  "Admin",
  "Design Team",
  "Planning Team",
  "Production Team",
  "QC Team",
  "Store Team",
  "Billing Team",
  "Management",
  "HR Admin",
  "Employee",
  "Site Engineer",
  "Accounts",
  "Sales",
] as const;

export type Role = (typeof ROLES)[number];

import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { fetchUserModulePermissions, withSubModules } from "./permissions";
import { authClient } from "@/lib/auth-client";
import { EXPRESS_AUTH } from "@/lib/auth-mode";
import { labourSession } from "./express-auth";
import { setStoredNmrSession } from "./nmr-auth";

// Cached role derived from the authenticated user's server-side role assignment
// in public.user_roles.
let currentRole: Role | null = null;
let isRoleLoaded: boolean = false;
let currentUserCustomPermissions: Set<string> | null = null;
const listeners = new Set<() => void>();

export function setCurrentUserCustomPermissions(keys: Set<string> | null) {
  currentUserCustomPermissions = keys;
  emit();
}

export function getCurrentUserCustomPermissions(): Set<string> | null {
  return currentUserCustomPermissions;
}

export const DEMO_EMAIL_TO_ROLE: Record<string, Role> = {
  "admin@precast.erp": "Admin",
  "design-team@precast.erp": "Design Team",
  "planning-team@precast.erp": "Planning Team",
  "production-team@precast.erp": "Production Team",
  "qc-team@precast.erp": "QC Team",
  "store-team@precast.erp": "Store Team",
  "billing-team@precast.erp": "Billing Team",
  "management@precast.erp": "Management",
  "hr-admin@precast.erp": "HR Admin",
  "hr.admin@precast.erp": "HR Admin",
  "employee@precast.erp": "Employee",
  "site-engineer@precast.erp": "Site Engineer",
  "accounts@precast.erp": "Accounts",
  "sales@precast.erp": "Sales",
};

function emit() {
  listeners.forEach((l) => l());
}

export async function refreshRoleFromServer() {
  const { data: userData } = await authClient.getUser();
  if (!userData?.user) {
    currentRole = null;
    currentUserCustomPermissions = null;
    isRoleLoaded = true;
    emit();
    return;
  }
  
  if (EXPRESS_AUTH) {
    // Role, modules and department are decided by the server
    const server = userData.user.server;
    currentRole = server?.role ?? null;
    currentUserCustomPermissions = server?.modules ? withSubModules(server.modules) : null;
    setStoredNmrSession(server ? labourSession(server) : null);
    isRoleLoaded = true;
    emit();
    return;
  }

  let resolvedRole: Role | null = null;

  // 1. Check user_roles database table FIRST for authoritative assigned role
  try {
    const { data: roleRecords, error: roleError } = await supabase
      .from("user_roles" as any)
      .select("role")
      .eq("user_id", userData.user.id);

    if (!roleError && roleRecords && roleRecords.length > 0) {
      const roles = roleRecords.map((r: any) => r.role as Role).filter((r: any) => ROLES.includes(r));
      if (roles.length > 0) {
        resolvedRole = roles.includes("Admin") ? "Admin" : roles[0];
      }
    }
  } catch (err) {
    console.warn("user_roles refresh error:", err);
  }

  // 2. Check user_metadata role
  if (!resolvedRole && userData.user.user_metadata?.role && ROLES.includes(userData.user.user_metadata.role as Role)) {
    resolvedRole = userData.user.user_metadata.role as Role;
  }

  // 3. Fallback to demo email mapping
  const userEmail = userData.user.email?.toLowerCase();
  if (!resolvedRole && userEmail && DEMO_EMAIL_TO_ROLE[userEmail]) {
    resolvedRole = DEMO_EMAIL_TO_ROLE[userEmail];
  }

  // 4. Fallback to Employee for employee emails
  if (!resolvedRole && userEmail && (userEmail.endsWith("@employee.precast.erp") || userEmail === "employee@precast.erp")) {
    resolvedRole = "Employee";
  }

  currentRole = resolvedRole;

  // Hydrate custom permissions from Supabase or localStorage fallback
  try {
    let empCode = "";
    if (userEmail && userEmail.endsWith("@employee.precast.erp")) {
      const prefix = userEmail.split("@")[0].toUpperCase();
      if (prefix !== "EMPLOYEE") empCode = prefix;
    } else if (userData.user.user_metadata?.emp_code) {
      empCode = String(userData.user.user_metadata.emp_code).toUpperCase();
    } else if (userEmail) {
      empCode = userEmail;
    }

    const { hasCustom, grantedKeys } = await fetchUserModulePermissions(
      empCode,
      userData.user.id
    );

    if (hasCustom) {
      currentUserCustomPermissions = grantedKeys;
    } else {
      currentUserCustomPermissions = null;
    }
  } catch (err) {
    console.warn("Could not hydrate custom permissions:", err);
    currentUserCustomPermissions = null;
  }

  isRoleLoaded = true;
  emit();
}

// Initial fetch + react to auth changes (browser only)
if (typeof window !== "undefined") {
  refreshRoleFromServer();
  authClient.onAuthStateChange((event) => {
    if (event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "USER_UPDATED") {
      isRoleLoaded = false;
      refreshRoleFromServer();
    }
  });
}

export function getRole(): Role | null {
  return currentRole;
}

export function useRole(): Role | null {
  const [, setTick] = useState(0);
  useEffect(() => {
    const fn = () => setTick((t) => t + 1);
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }, []);
  return currentRole;
}

export function useCustomPermissions(): Set<string> | null {
  const [, setTick] = useState(0);
  useEffect(() => {
    const fn = () => setTick((t) => t + 1);
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }, []);
  return currentUserCustomPermissions;
}

export function useRoleState(): {
  role: Role | null;
  isLoading: boolean;
  customPermissions: Set<string> | null;
} {
  const [, setTick] = useState(0);
  useEffect(() => {
    const fn = () => setTick((t) => t + 1);
    listeners.add(fn);
    return () => {
      listeners.delete(fn);
    };
  }, []);
  return {
    role: currentRole,
    isLoading: !isRoleLoaded,
    customPermissions: currentUserCustomPermissions,
  };
}

// Module → roles with access. Admin always has access.
export const MODULE_ACCESS: Record<string, Role[]> = {
  // Overview
  dashboard: ["Admin", "Management"],
  projects: ["Admin", "Management"],

  // Design (6 modules)
  configurator: ["Admin", "Design Team", "Management"],
  "standard-products": ["Admin", "Design Team", "Management"],
  "revit-import": ["Admin", "Design Team", "Management"],
  boq: ["Admin", "Design Team", "Management"],
  bbs: ["Admin", "Design Team", "Management"],
  "steel-density": ["Admin", "Design Team", "Management"],

  // Planning & Costing (8 modules)
  "planning-project-master": ["Admin", "Planning Team", "Management"],
  "tender-estimate": ["Admin", "Planning Team", "Management"],
  "project-tracker": ["Admin", "Planning Team", "Management"],
  "element-material-summary": ["Admin", "Planning Team", "Management"],
  costing: ["Admin", "Planning Team", "Management"],
  planning: ["Admin", "Planning Team", "Management"],
  "production-orders": ["Admin", "Planning Team", "Management"],
  mrp: ["Admin", "Planning Team", "Management"],

  // Production (7 modules)
  "production-tracking": ["Admin", "Production Team", "Management"],
  "erection-data": ["Admin", "Production Team", "Management"],
  "factory-daily-entries": ["Admin", "Production Team", "Management"],
  "balance-analysis": ["Admin", "Production Team", "Management"],
  "estimate-vs-actual": ["Admin", "Production Team", "Management"],
  "status-tracker": ["Admin", "Production Team", "Management"],
  qc: ["Admin", "QC Team", "Production Team", "Management"],

  // Inventory & Logistics (4 modules)
  inventory: ["Admin", "Store Team", "Management"],
  "stock-forecast": ["Admin", "Store Team", "Management"],
  yard: ["Admin", "Store Team", "Management"],
  dispatch: ["Admin", "Store Team", "Management"],

  // Sales (6 modules)
  "sales-enquiries": ["Admin", "Sales", "Management"],
  "sales-quotes": ["Admin", "Sales", "Management"],
  "sales-documents": ["Admin", "Sales", "Management"],
  "sales-library": ["Admin", "Sales", "Management"],
  "sales-orders": ["Admin", "Sales", "Management"],
  "sales-delivery-challan": ["Admin", "Sales", "Management"],

  // Billing (3 modules)
  "sales-invoices": ["Admin", "Billing Team", "Management"],
  "client-billing": ["Admin", "Billing Team", "Management"],
  "subcontractor-billing": ["Admin", "Billing Team", "Management"],

  // Site Daily Reports (4 modules)
  "site-daily-dashboard": ["Admin", "Site Engineer", "Management"],
  "site-daily-entries": ["Admin", "Site Engineer", "Management"],
  "site-daily-reports": ["Admin", "Site Engineer", "Management"],
  "admin-legacy-backfill": ["Admin", "Site Engineer", "Management"],

  // Masters (8 modules)
  "project-master": ["Admin", "Management"],
  "cost-centre-master": ["Admin", "Management"],
  "item-master": ["Admin", "Management"],
  "vendor-master": ["Admin", "Management"],
  "subcontractor-master": ["Admin", "Management"],
  "work-orders": ["Admin", "Management"],
  "rate-masters": ["Admin", "Management"],
  "site-daily-masters": ["Admin", "Management"],

  // System (3 modules)
  documents: ["Admin", "Management"],
  audit: ["Admin", "Accounts"],
  reports: ["Admin", "Management"],

  // Administration (2 modules)
  "admin-user-management": ["Admin"],
  "admin-roles-permissions": ["Admin"],

  // Accounts & Ledger (23 modules)
  "bank-master": ["Admin", "Accounts", "Management"],
  "cash-master": ["Admin", "Accounts"],
  "accounts-cash-vouchers": ["Admin", "Accounts"],
  "accounts-bank-vouchers": ["Admin", "Accounts", "Management"],
  "accounts-contra": ["Admin", "Accounts", "Management"],
  "accounts-imprest": ["Admin", "Accounts", "Management"],
  "accounts-purchases": ["Admin", "Accounts", "Management"],
  "accounts-billing": ["Admin", "Accounts", "Management"],
  "accounts-sales-billing": ["Admin", "Accounts", "Management"],
  "accounts-credit-debit-notes": ["Admin", "Accounts", "Management"],
  "accounts-bank-reconciliation": ["Admin", "Accounts", "Management"],
  "accounts-contra-reconciliation": ["Admin", "Accounts", "Management"],
  "accounts-bank-ledger": ["Admin", "Accounts", "Management"],
  "accounts-ledgers": ["Admin", "Accounts", "Management"],
  "accounts-employee-payroll": ["Admin", "Accounts", "Management"],
  "accounts-reports": ["Admin", "Accounts", "Management"],
  "accounts-fiscal-calendar": ["Admin", "Accounts", "Management"],
  "accounts-journal": ["Admin", "Accounts", "Management"],
  "accounts-trial-balance": ["Admin", "Accounts", "Management"],
  "accounts-sub-ledgers": ["Admin", "Accounts", "Management"],
  "accounts-inventory": ["Admin", "Accounts", "Management"],
  "accounts-bom": ["Admin", "Accounts", "Management"],
  "accounts-production-costing": ["Admin", "Accounts", "Management"],
  "accounts-financial-reports": ["Admin", "Accounts", "Management"],
  "accounts-banking": ["Admin", "Accounts", "Management"],
  "accounts-assets": ["Admin", "Accounts", "Management"],
};

// HR module access — strictly the 13 active HR modules
const HR_KEYS = [
  "hr-dashboard",
  "hr-employees",
  "hr-inactive-employees",
  "hr-salary-master",
  "hr-sub-contractors",
  "hr-departments",
  "hr-nmr",
  "hr-nmr-site",
  "hr-labour-billing",
  "hr-labour-billing-site",
  "hr-attendance",
  "hr-face-attendance",
  "hr-approvals",
  "hr-payroll",
  "hr-reports",
];
for (const k of HR_KEYS) {
  MODULE_ACCESS[k] = ["Admin", "Management", "HR Admin"];
}

// Face Attendance administrative access for HR / Admin / Management
MODULE_ACCESS["hr-face-attendance"] = [
  "Admin",
  "Management",
  "HR Admin",
];

// Employees only get the self-service workspace (hide from HR Admin and Management)
MODULE_ACCESS["me-dashboard"] = ["Employee"];
MODULE_ACCESS["me-attendance"] = ["Employee"];
MODULE_ACCESS["me-leave"] = ["Employee"];
MODULE_ACCESS["me-payroll"] = ["Employee"];
MODULE_ACCESS["me-face-attendance"] = ["Employee"];
MODULE_ACCESS["me-settings"] = ["Employee"];

export function hasAccess(moduleKey: string, role: Role | null): boolean {
  if (!role) return false;
  // Admin always retains access to administration permissions manager
  if (role === "Admin" && moduleKey === "admin-roles-permissions") return true;

  // If specific custom user permissions are configured, check custom override
  if (currentUserCustomPermissions !== null) {
    if (currentUserCustomPermissions.has(moduleKey)) return true;

    // Check imprest alias
    if (moduleKey === "accounts-imprest" && currentUserCustomPermissions.has("accounts-bank-vouchers:imprest")) {
      return true;
    }
    if (moduleKey === "accounts-bank-vouchers:imprest" && currentUserCustomPermissions.has("accounts-imprest")) {
      return true;
    }

    // If checking a sub-key (e.g. "parent:sub"), check if parent is granted AND no sibling sub-keys are configured
    if (moduleKey.includes(":")) {
      const parentKey = moduleKey.split(":")[0];
      if (!currentUserCustomPermissions.has(parentKey)) return false;
      const hasAnySubKey = Array.from(currentUserCustomPermissions).some((k) => k.startsWith(`${parentKey}:`));
      if (!hasAnySubKey) return true;
    }
    return false;
  }
  // Let Admin see everything EXCEPT Employee Self-Service (unless explicitly added)
  if (role === "Admin" && !moduleKey.startsWith("me-")) return true;
  if (moduleKey.includes(":")) {
    const parentKey = moduleKey.split(":")[0];
    return MODULE_ACCESS[parentKey]?.includes(role) ?? false;
  }
  return MODULE_ACCESS[moduleKey]?.includes(role) ?? false;
}

export function getRoleHomeRoute(role: Role | null): string {
  switch (role) {
    case "HR Admin":
      return "/hr";
    case "Accounts":
      return "/accounts/ledgers";
    case "Sales":
      return "/sales/enquiries";
    case "Employee":
      return "/me/dashboard";
    case "Site Engineer":
      return "/site-daily/dashboard";
    case "Design Team":
      return "/revit-import";
    case "Planning Team":
      return "/planning-project-master";
    case "Production Team":
      return "/factory-daily/entries";
    case "QC Team":
      return "/qc";
    case "Store Team":
      return "/inventory";
    case "Billing Team":
      return "/client-billing";
    case "Admin":
    case "Management":
    default:
      return "/dashboard";
  }
}