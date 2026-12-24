import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  useRouterState,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";

import appCss from "../styles.css?url";
import { initTheme } from "@/lib/theme";
import { reportLovableError } from "../lib/lovable-error-reporting";
import { SidebarProvider } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/AppSidebar";
import { Topbar } from "@/components/Topbar";
import { Toaster } from "@/components/ui/sonner";
import { ExportPreviewModal } from "@/components/ExportPreviewModal";
import { supabase } from "@/integrations/supabase/client";
import { authClient } from "@/lib/auth-client";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { RoleGuard } from "@/components/RoleGuard";
import { ErpAssistantWidget } from "@/components/ErpAssistantWidget";
import { TutorialTourProvider } from "@/components/tutorial/TutorialContext";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: { error: any; reset: () => void }) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        {error && (
          <div className="mt-4 p-3 text-left bg-destructive/10 border border-destructive/20 rounded-md overflow-auto max-h-60 text-xs font-mono text-destructive">
            <p className="font-bold">{error.name}: {error.message}</p>
            <pre className="mt-1 whitespace-pre-wrap">{error.stack}</pre>
          </div>
        )}
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "Precast ERP & Production Management" },
      { name: "description", content: "Enterprise ERP for precast concrete manufacturing — design, planning, production, inventory, dispatch, billing." },
      { name: "author", content: "Precast.ERP" },
      { property: "og:title", content: "Precast ERP & Production Management" },
      { property: "og:description", content: "Enterprise ERP for precast concrete manufacturing — design, planning, production, inventory, dispatch, billing." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "twitter:title", content: "Precast ERP & Production Management" },
      { name: "twitter:description", content: "Enterprise ERP for precast concrete manufacturing — design, planning, production, inventory, dispatch, billing." },
      { property: "og:image", content: "https://pub-bb2e103a32db4e198524a2e9ed8f35b4.r2.dev/8a4a2b78-d2cf-4a88-af97-223aa1fb92ea/id-preview-92043b2b--4b244453-2945-488b-a09a-cde60854cd96.lovable.app-1780998909105.png" },
      { name: "twitter:image", content: "https://pub-bb2e103a32db4e198524a2e9ed8f35b4.r2.dev/8a4a2b78-d2cf-4a88-af97-223aa1fb92ea/id-preview-92043b2b--4b244453-2945-488b-a09a-cde60854cd96.lovable.app-1780998909105.png" },
    ],
    links: [
      {
        rel: "icon",
        type: "image/png",
        sizes: "32x32",
        href: "/favicon-32x32.png",
      },
      {
        rel: "icon",
        type: "image/png",
        sizes: "16x16",
        href: "/favicon-16x16.png",
      },
      {
        rel: "icon",
        type: "image/png",
        href: "/favicon.png",
      },
      {
        rel: "shortcut icon",
        href: "/favicon.ico",
      },
      {
        rel: "apple-touch-icon",
        sizes: "180x180",
        href: "/apple-touch-icon.png",
      },
      {
        rel: "stylesheet",
        href: appCss,
      },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      { rel: "stylesheet", href: "https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;500;600;700&family=DM+Sans:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600&display=swap" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

const themeInitScript = `(function(){try{var t=localStorage.getItem("vme-theme");if(t!=="light"&&t!=="dark")t="dark";document.documentElement.classList.toggle("dark",t==="dark")}catch(e){document.documentElement.classList.add("dark")}})();`;

const purgeLegacyPr2601Script = `(function(){try{
  var exactKeys = [
    "precast:project_master",
    "precast:project_elements",
    "precast:production_orders",
    "precast:production_order_elements",
    "precast:bank_accounts_v1",
    "precast:bank_vouchers_v1",
    "precast:custom_payment_categories_map",
    "precast:imprest_records_v1",
    "vme_bank_accounts_master_v1",
    "vme_bank_vouchers_store_v1",
    "vme_credit_debit_notes_cache_v1",
    "vme_tax_invoices_cache_v1",
    "vme_bill_allocations_cache_v1",
    "vme_vendor_opening_balances_v1",
    "vme_ledger_accounts_master_v1",
    "vme_ledger_accounts_master_v2",
    "vme_ledger_accounts_master_v3",
    "vme_consolidated_orders_cache_v1",
    "vme_grn_store_v1",
    "vme_contra_vouchers_store_v1",
    "mock_dprs",
    "blue_collar_employees_ot_billing_cache",
    "blue_collar_employees_ot_cache",
    "bmc_company_settings_cache",
    "vme_sales_orders_store_v1",
    "vme_sales_delivery_challans_v1",
    "vme_sales_delivery_challans_v2",
    "vme_clients_store_v1",
    "vme_projects_store_v1",
    "vme_labour_work_orders_cache_v1",
    "sales_order_documents_db_cache",
    "precast:sales_enquiries_full",
    "precast:sales_enquiries",
    "precast:quotes",
    "precast:work_orders",
    "precast:last_quote_boq",
    "vme_precast_product_enquiries",
    "precast_custom_shapes_library_v1",
    "precast_product_library_items",
    "revit_sync_standard_products_catalog",
    "precast:dispatches",
    "precast:active_survey_workout",
    "precast:last_enquiry_id",
    "precast:enquiry_topography_surveys",
    "vme_custom_tank_presets",
    "precast:custom_element_types",
    "precast:custom_shape_codes",
    "precast:inventory_custom_categories",
    "precast:raw_materials_list",
    "precast:inventory_transactions",
    "precast:fifo_stock_layers",
    "precast:raw_material_grns",
    "precast:raw_material_issues",
    "precast_mps_plan_created",
    "precast_tracker_rates",
    "vme_erp_assistant_chat_history",
    "precast_face_profile_status_map_v2",
    "precast_face_punch_cooldowns_v1",
    "vme_applied_company_holidays_v5",
    "precast_employee_status_map_v2",
    "precast_contractor_status_map_v2",
    "precast_employee_activation_dates_v2",
    "vme_nmr_daily_records_cache_v1",
    "vme_nmr_daily_records_pending_queue_v1",
    "vme_revit_sync_batches_v1",
    "vme_dispatches_storage"
  ];
  for (var i = 0; i < exactKeys.length; i++) {
    localStorage.removeItem(exactKeys[i]);
  }

  // Iterate all keys in localStorage to purge any dynamic/parameterized ERP caches
  var prefixesToPurge = [
    "boq_lines_",
    "erp_custom_permissions_",
    "ifc_mappings_",
    "post_production_expenses_",
    "site_reports_",
    "project_raw_material_rates_",
    "project_design_mix_proportions_",
    "project_rate_analysis_",
    "project_rate_revisions_",
    "precast:project_elements",
    "precast:po_elements_",
    "precast:project_3d_",
    "precast:quote_boq_",
    "precast:edits:",
    "precast:draft:",
    "vme_hr_reactivation_requests"
  ];

  var allKeys = [];
  for (var j = 0; j < localStorage.length; j++) {
    var k = localStorage.key(j);
    if (k) allKeys.push(k);
  }

  for (var m = 0; m < allKeys.length; m++) {
    var currentKey = allKeys[m];
    for (var p = 0; p < prefixesToPurge.length; p++) {
      if (currentKey.indexOf(prefixesToPurge[p]) === 0) {
        localStorage.removeItem(currentKey);
        break;
      }
    }
  }
}catch(e){}})();`;

const translatePatchScript = `
if (typeof Node === 'function' && Node.prototype) {
  const originalRemoveChild = Node.prototype.removeChild;
  Node.prototype.removeChild = function (child) {
    if (child.parentNode !== this) {
      return child;
    }
    return originalRemoveChild.apply(this, arguments);
  };
  const originalInsertBefore = Node.prototype.insertBefore;
  Node.prototype.insertBefore = function (newNode, referenceNode) {
    if (referenceNode && referenceNode.parentNode !== this) {
      return newNode;
    }
    return originalInsertBefore.apply(this, arguments);
  };
}
`;

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png" />
        <link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png" />
        <link rel="icon" type="image/png" href="/favicon.png" />
        <link rel="shortcut icon" href="/favicon.ico" />
        <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
        <script dangerouslySetInnerHTML={{ __html: purgeLegacyPr2601Script }} />
        <script dangerouslySetInnerHTML={{ __html: translatePatchScript }} />
        <script dangerouslySetInnerHTML={{ __html: `function googleTranslateElementInit() { new google.translate.TranslateElement({pageLanguage: 'en', autoDisplay: false}, 'google_translate_element'); }` }} />
        <script src="https://translate.google.com/translate_a/element.js?cb=googleTranslateElementInit" async defer></script>
        <HeadContent />
      </head>
      <body suppressHydrationWarning>
        <div id="google_translate_element" style={{ display: 'none' }} dangerouslySetInnerHTML={{ __html: "" }} suppressHydrationWarning></div>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function ThemeInit() {
  useEffect(() => {
    initTheme();
    try {
      const prefixesToPurge = [
        "boq_lines_",
        "erp_custom_permissions_",
        "ifc_mappings_",
        "post_production_expenses_",
        "site_reports_",
        "project_raw_material_rates_",
        "project_design_mix_proportions_",
        "project_rate_analysis_",
        "project_rate_revisions_",
        "precast:project_elements",
        "precast:po_elements_",
        "precast:project_3d_",
        "precast:quote_boq_",
        "precast:edits:",
        "precast:draft:",
        "vme_hr_reactivation_requests",
        "PR-2601",
        "pr-2601"
      ];
      const exactKeys = [
        "precast:project_master",
        "precast:project_elements",
        "precast:production_orders",
        "precast:production_order_elements",
        "precast:bank_accounts_v1",
        "precast:bank_vouchers_v1",
        "precast:custom_payment_categories_map",
        "precast:imprest_records_v1",
        "vme_bank_accounts_master_v1",
        "vme_bank_vouchers_store_v1",
        "vme_credit_debit_notes_cache_v1",
        "vme_tax_invoices_cache_v1",
        "vme_bill_allocations_cache_v1",
        "vme_vendor_opening_balances_v1",
        "vme_ledger_accounts_master_v1",
        "vme_ledger_accounts_master_v2",
        "vme_ledger_accounts_master_v3",
        "vme_consolidated_orders_cache_v1",
        "vme_grn_store_v1",
        "vme_contra_vouchers_store_v1",
        "mock_dprs",
        "blue_collar_employees_ot_billing_cache",
        "blue_collar_employees_ot_cache",
        "bmc_company_settings_cache",
        "vme_sales_orders_store_v1",
        "vme_sales_delivery_challans_v1",
        "vme_sales_delivery_challans_v2",
        "vme_clients_store_v1",
        "vme_projects_store_v1",
        "vme_labour_work_orders_cache_v1",
        "sales_order_documents_db_cache",
        "precast:sales_enquiries_full",
        "precast:sales_enquiries",
        "precast:quotes",
        "precast:work_orders",
        "precast:last_quote_boq",
        "vme_precast_product_enquiries",
        "precast_custom_shapes_library_v1",
        "precast_product_library_items",
        "revit_sync_standard_products_catalog",
        "precast:dispatches",
        "precast:active_survey_workout",
        "precast:last_enquiry_id",
        "precast:enquiry_topography_surveys",
        "vme_custom_tank_presets",
        "precast:custom_element_types",
        "precast:custom_shape_codes",
        "precast:inventory_custom_categories",
        "precast:raw_materials_list",
        "precast:inventory_transactions",
        "precast:fifo_stock_layers",
        "precast:raw_material_grns",
        "precast:raw_material_issues",
        "precast_mps_plan_created",
        "precast_tracker_rates",
        "vme_erp_assistant_chat_history",
        "precast_face_profile_status_map_v2",
        "precast_face_punch_cooldowns_v1",
        "vme_applied_company_holidays_v5",
        "precast_employee_status_map_v2",
        "precast_contractor_status_map_v2",
        "precast_employee_activation_dates_v2",
        "vme_nmr_daily_records_cache_v1",
        "vme_nmr_daily_records_pending_queue_v1",
        "vme_revit_sync_batches_v1",
        "vme_dispatches_storage"
      ];
      exactKeys.forEach((k) => localStorage.removeItem(k));
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const key = localStorage.key(i);
        if (key && prefixesToPurge.some((p) => key.startsWith(p) || key.includes(p))) {
          localStorage.removeItem(key);
        }
      }
    } catch {}
  }, []);
  return null;
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const isPublicRoute =
    pathname === "/" ||
    pathname === "/auth" ||
    pathname.startsWith("/face-attendance") ||
    pathname.startsWith("/showcase-3d");

  if (isPublicRoute) {
    return (
      <QueryClientProvider client={queryClient}>
        <TutorialTourProvider>
          <ThemeInit />
          <div className="min-h-screen w-full bg-background text-foreground">
            <Outlet />
            <Toaster />
            <ErpAssistantWidget />
          </div>
        </TutorialTourProvider>
      </QueryClientProvider>
    );
  }

  return (
    <QueryClientProvider client={queryClient}>
      <TutorialTourProvider>
        <ThemeInit />
        <AuthGate>
          <SidebarProvider className="min-h-screen">
            <div className="flex min-h-screen w-full bg-background text-foreground">
              <AppSidebar />
              <div className="flex-1 flex flex-col min-w-0 min-h-screen">
                <Topbar />
                <main className="flex-1 min-w-0">
                  <RoleGuard>
                    <Outlet />
                  </RoleGuard>
                </main>
              </div>
            </div>
          </SidebarProvider>
          <Toaster />
          <ExportPreviewModal />
          <ErpAssistantWidget />
        </AuthGate>
      </TutorialTourProvider>
    </QueryClientProvider>
  );
}

function AuthGate({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const [status, setStatus] = useState<"checking" | "authed">("checking");

  useEffect(() => {
    let active = true;
    authClient.getSession().then(({ data }) => {
      if (!active) return;
      if (!data.session) {
        navigate({ to: "/auth", replace: true });
      } else {
        setStatus("authed");
      }
    });
    const { data: sub } = authClient.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT" || !session) {
        navigate({ to: "/auth", replace: true });
      } else {
        setStatus("authed");
      }
    });
    return () => {
      active = false;
      sub.subscription.unsubscribe();
    };
  }, [navigate]);

  if (status !== "authed") {
    return (
      <div className="min-h-screen w-full flex items-center justify-center bg-background text-muted-foreground text-sm mono uppercase tracking-wider">
        Checking session…
      </div>
    );
  }
  return <>{children}</>;
}
