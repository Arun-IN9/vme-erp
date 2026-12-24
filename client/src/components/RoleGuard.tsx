import { type ReactNode, useEffect } from "react";
import { useRouterState, Link, useNavigate } from "@tanstack/react-router";
import { useRoleState, hasAccess, getRoleHomeRoute } from "@/lib/roles";
import { useNmrSession } from "@/lib/nmr-auth";
import { ShieldAlert, ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";

// Map pathname to module key used in MODULE_ACCESS
const ROUTE_TO_KEY: Record<string, string> = {
  "/dashboard": "dashboard",
  "/admin/users": "admin-user-management",
  "/admin/roles-permissions": "admin-roles-permissions",
  "/projects": "projects",
  "/configurator": "configurator",
  "/standard-products": "standard-products",
  "/revit-import": "revit-import",
  "/boq": "boq",
  "/bbs": "bbs",
  "/steel-density": "steel-density",
  "/planning-project-master": "planning-project-master",
  "/tanks-division": "planning-project-master",
  "/tender-estimate": "tender-estimate",
  "/project-tracker": "project-tracker",
  "/costing": "costing",
  "/planning": "planning",
  "/production-orders": "production-orders",
  "/production-report": "production-orders",
  "/mrp": "mrp",
  "/production-tracking": "production-tracking",
  "/erection-data": "erection-data",
  "/factory-daily/entries": "factory-daily-entries",
  "/balance-analysis": "balance-analysis",
  "/estimate-vs-actual": "estimate-vs-actual",
  "/status-tracker": "status-tracker",
  "/qc": "qc",
  "/inventory": "inventory",
  "/stock-forecast": "stock-forecast",
  "/yard": "yard",
  "/dispatch": "dispatch",
  "/client-billing": "client-billing",
  "/sales/enquiries": "sales-enquiries",
  "/sales/quotes": "sales-quotes",
  "/sales/orders": "sales-orders",
  "/sales/delivery-challan": "sales-delivery-challan",
  "/sales/invoices": "sales-invoices",
  "/sales/documents": "sales-documents",
  "/sales/cost-profit-ledger": "sales-cost-profit-ledger",
  "/sales/library": "sales-library",
  "/subcontractor-billing": "subcontractor-billing",
  "/products": "products",
  "/site-daily/dashboard": "site-daily-dashboard",
  "/site-daily/entries": "site-daily-entries",
  "/site-daily/reports": "site-daily-reports",
  "/admin-legacy-backfill": "admin-legacy-backfill",
  "/bank-master": "bank-master",
  "/cash-master": "cash-master",
  "/accounts/cash-vouchers": "accounts-cash-vouchers",
  "/accounts/bank-vouchers": "accounts-bank-vouchers",
  "/accounts/contra": "accounts-contra",
  "/accounts/imprest": "accounts-imprest",
  "/accounts/bank-reconciliation": "accounts-bank-reconciliation",
  "/accounts/contra-reconciliation": "accounts-contra-reconciliation",
  "/ledger-master": "accounts-bank-ledger",
  "/accounts/ledgers": "accounts-ledgers",
  "/accounts/fiscal-calendar": "accounts-fiscal-calendar",
  "/accounts/journal": "accounts-journal",
  "/accounts/trial-balance": "accounts-trial-balance",
  "/accounts/sub-ledgers": "accounts-sub-ledgers",
  "/accounts/inventory": "accounts-inventory",
  "/accounts/bom": "accounts-bom",
  "/accounts/production-costing": "accounts-production-costing",
  "/accounts/financial-reports": "accounts-financial-reports",
  "/accounts/billing": "accounts-sales-billing",
  "/accounts/sales": "accounts-sales",
  "/accounts/purchases": "accounts-purchases",
  "/accounts/vendor-ledger": "accounts-purchases:vendor-ledger",
  "/accounts/credit-debit-notes": "accounts-credit-debit-notes",
  "/accounts/banking": "accounts-banking",
  "/accounts/assets": "accounts-assets",
  "/accounts/employee-payroll": "accounts-employee-payroll",
  "/accounts/reports": "accounts-reports",
  "/project-master": "project-master",
  "/cost-centre-master": "cost-centre-master",
  "/item-master": "item-master",
  "/subcontractor-master": "subcontractor-master",
  "/work-orders": "work-orders",
  "/masters/rates": "rate-masters",
  "/site-daily/masters": "site-daily-masters",
  "/documents": "documents",
  "/reports": "reports",
  "/audit": "audit",
  "/hr": "hr-dashboard",
  "/hr/employees": "hr-employees",
  "/hr/salary-master": "hr-salary-master",
  "/hr/sub-contractors": "hr-sub-contractors",
  "/hr/inactive-subcontractors": "hr-inactive-employees",
  "/hr/inactive-employees": "hr-inactive-employees",
  "/hr/departments": "hr-departments",
  "/hr/nmr/billing": "hr-nmr",
  "/hr/nmr": "hr-nmr",
  "/hr/labour-billing": "hr-labour-billing",
  "/hr/labour-billing-site": "hr-labour-billing-site",
  "/hr/attendance": "hr-attendance",
  "/hr/face-attendance": "hr-face-attendance",
  "/hr/approvals": "hr-approvals",
  "/hr/payroll": "hr-payroll",
  "/hr/cost-sheet": "hr-cost-sheet",
  "/hr/reports": "hr-reports",
  "/hr/masters-settings": "hr-masters-settings",
  "/me/dashboard": "me-dashboard",
  "/me/profile": "me-profile",
  "/me/attendance": "me-attendance",
  "/me/leave": "me-leave",
  "/me/payroll": "me-payroll",
  "/me/face-attendance": "me-face-attendance",
  "/me/settings": "me-settings",
};

// Shared routes that can be accessed via either module key
const ROUTE_ALT_KEYS: Record<string, string[]> = {
  "/subcontractor-billing": ["accounts-billing"],
  "/hr/nmr": ["hr-nmr-site"],
  "/production-report": ["production-report"],
};

export function RoleGuard({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const { role, isLoading } = useRoleState();
  const nmrSession = useNmrSession();
  const isHRorAdmin = role === "Admin" || role === "HR Admin" || role === "Management";

  // Determine key for current route (longest match first to prevent prefix shadow like /hr shadowing /hr/nmr)
  const matchedRoute = Object.keys(ROUTE_TO_KEY)
    .filter((path) => pathname === path || (path !== "/" && (pathname + "/").startsWith(path + "/")))
    .sort((a, b) => b.length - a.length)[0];

  const moduleKey = matchedRoute ? ROUTE_TO_KEY[matchedRoute] : null;

  // Automatically redirect Accounts role away from work-orders to Chart of Accounts
  useEffect(() => {
    if (!isLoading && role === "Accounts" && moduleKey === "work-orders") {
      navigate({ to: getRoleHomeRoute(role) as any, replace: true });
    }
  }, [isLoading, role, moduleKey, navigate]);

  if (isLoading) {
    return (
      <div className="flex min-h-[80vh] flex-col items-center justify-center p-6 text-center animate-in fade-in duration-200">
        <div className="text-sm text-muted-foreground mono uppercase tracking-wider">
          Verifying permissions...
        </div>
      </div>
    );
  }

  // If page doesn't map to a specific restricted key, allow access
  if (!moduleKey) {
    return <>{children}</>;
  }

  // If logged in via NMR credentials (and not HR/Admin), they can strictly access hr-nmr
  if (nmrSession && !isHRorAdmin) {
    if (moduleKey === "hr-nmr") {
      return <>{children}</>;
    }
  }

  // Check standard access permission (plus alternate keys for shared routes)
  const altKeys = matchedRoute ? ROUTE_ALT_KEYS[matchedRoute] : undefined;
  const allowed =
    hasAccess(moduleKey, role) ||
    Boolean(altKeys && altKeys.some((k) => hasAccess(k, role)));

  if (!allowed) {
    return (
      <div className="flex min-h-[80vh] flex-col items-center justify-center p-6 text-center animate-in fade-in duration-200">
        <div className="w-16 h-16 rounded-full bg-destructive/10 text-destructive flex items-center justify-center mb-4">
          <ShieldAlert className="w-8 h-8" />
        </div>
        <h2 className="text-2xl font-bold tracking-tight text-foreground">Access Restricted</h2>
        <p className="text-sm text-muted-foreground mt-2 max-w-md">
          Your current role <span className="font-semibold text-foreground">({nmrSession && !isHRorAdmin ? `${nmrSession.department} NMR User` : role || "Guest"})</span> does not have permission to access this module page.
        </p>
        <div className="mt-6 flex gap-3">
          <Button asChild variant="default" className="gap-2">
            {nmrSession && !isHRorAdmin ? (
              <Link to="/hr/nmr" search={{ dept: nmrSession.department }}>
                <ArrowLeft className="w-4 h-4" /> Go to {nmrSession.department} NMR
              </Link>
            ) : (
              <Link to={getRoleHomeRoute(role)}>
                <ArrowLeft className="w-4 h-4" /> Go to Home
              </Link>
            )}
          </Button>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}

