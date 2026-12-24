import { Link, useRouterState } from "@tanstack/react-router";
import { useState, useMemo, useRef, useEffect } from "react";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubItem,
  SidebarMenuSubButton,
  SidebarHeader,
  SidebarFooter,
  useSidebar,
} from "@/components/ui/sidebar";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  LayoutDashboard, Briefcase, FileSpreadsheet, ListTree, Ruler, Calculator,
  CalendarRange, ClipboardList, Activity, Scale, GitCompareArrows, Gauge,
  PackageSearch, Warehouse, TriangleAlert, Container, Truck, LayoutGrid,
  ShieldCheck, Receipt, FileBarChart, Layers3, Folder, Files, ShieldAlert,
  HardHat, TrendingUp, MapPin, Map, Crosshair, BookOpen,
  Users, UserCheck, UserX, Building2, CalendarCheck, Inbox, BadgeIndianRupee, PieChart, User2, Settings2, Landmark,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  ShoppingCart,
  Package,
  ScanFace,
  Sliders,
  ArrowRightLeft,
  Wallet,
} from "lucide-react";
import { hasAccess, useRole, useCustomPermissions } from "@/lib/roles";
import { useCompanySettings } from "@/lib/company-settings";
import { useNmrSession } from "@/lib/nmr-auth";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { authClient } from "@/lib/auth-client";
import { cn } from "@/lib/utils";

type SubItem = { title: string; url: string; key?: string; dept?: string; subItems?: SubItem[] };
type Item = { title: string; url: string; icon: any; key: string; subItems?: SubItem[] };

const BANK_VOUCHERS_SUBITEMS: SubItem[] = [
  { title: "Bank Receipt", url: "/accounts/bank-vouchers?tab=receipt", key: "accounts-bank-vouchers:receipt" },
  { title: "Bank Payment", url: "/accounts/bank-vouchers?tab=payment", key: "accounts-bank-vouchers:payment" },
  { title: "Imprest", url: "/accounts/imprest", key: "accounts-bank-vouchers:imprest" },
  { title: "Bank Summary", url: "/accounts/bank-summary", key: "accounts-bank-vouchers:summary" },
];

const CASH_VOUCHERS_SUBITEMS: SubItem[] = [
  { title: "Cash Receipt", url: "/accounts/cash-vouchers?tab=receipt", key: "accounts-cash-vouchers:receipt" },
  { title: "Cash Payment", url: "/accounts/cash-vouchers?tab=payment", key: "accounts-cash-vouchers:payment" },
  { title: "Cash Book", url: "/accounts/cash-vouchers?tab=book", key: "accounts-cash-vouchers:book" },
];

const RECONCILIATION_SUBITEMS: SubItem[] = [
  { title: "Bank Reconciliation", url: "/accounts/bank-reconciliation", key: "accounts-bank-reconciliation" },
  { title: "Contra Reconciliation", url: "/accounts/contra-reconciliation", key: "accounts-contra-reconciliation" },
  { title: "Cash Approvals", url: "/accounts/cash-vouchers?tab=approvals", key: "accounts-cash-vouchers:approvals" },
];

const PURCHASES_SUBITEMS: SubItem[] = [
  { title: "Purchase Orders", url: "/accounts/purchases?tab=orders", key: "accounts-purchases:orders" },
  { title: "GRN (Goods Received)", url: "/accounts/purchases?tab=grn", key: "accounts-purchases:grn" },
  { title: "Vendor Bills", url: "/accounts/purchases?tab=invoices", key: "accounts-purchases:invoices" },
  { title: "Vendor Ledger", url: "/accounts/vendor-ledger", key: "accounts-purchases:vendor-ledger" },
  { title: "Debit Notes", url: "/accounts/credit-debit-notes?type=DEBIT_NOTE", key: "accounts-purchases:debit-notes" },
  { title: "Credit Notes", url: "/accounts/credit-debit-notes?type=CREDIT_NOTE", key: "accounts-purchases:credit-notes" },
];

export const ACCOUNTS_PURCHASE_SUBITEMS: SubItem[] = [
  { title: "Vendor Ledger", url: "/accounts/vendor-ledger", key: "accounts-purchases:vendor-ledger" },
  { title: "Debit Notes", url: "/accounts/credit-debit-notes?type=DEBIT_NOTE", key: "accounts-purchases:debit-notes" },
  { title: "Credit Notes", url: "/accounts/credit-debit-notes?type=CREDIT_NOTE", key: "accounts-purchases:credit-notes" },
];

export const ACCOUNTS_BILLING_SUBITEMS: SubItem[] = [
  { title: "NMR Labour Bill", url: "/subcontractor-billing?from=accounts&tab=nmr", key: "accounts-billing:nmr" },
  { title: "Rate Labour Billing", url: "/subcontractor-billing?from=accounts&tab=rate", key: "accounts-billing:rate" },
];

const NMR_SITE_SUBITEMS: SubItem[] = [
  { title: "KPR", url: "/hr/nmr?dept=KPR", dept: "KPR", key: "hr-nmr-site:kpr" },
];

const NMR_DEPARTMENTS: SubItem[] = [
  { title: "Wall Panel", url: "/hr/nmr?dept=Wall+Panel", dept: "Wall Panel", key: "hr-nmr:wall-panel" },
  { title: "Column Beam", url: "/hr/nmr?dept=Column+Beam", dept: "Column Beam", key: "hr-nmr:column-beam" },
  { title: "Hollow Core Slab", url: "/hr/nmr?dept=Hollow+Core+Slab", dept: "Hollow Core Slab", key: "hr-nmr:hollow-core-slab" },
  { title: "3rd Phase", url: "/hr/nmr?dept=3rd+Phase", dept: "3rd Phase", key: "hr-nmr:3rd-phase" },
  { title: "QC Lab", url: "/hr/nmr?dept=QC+Lab", dept: "QC Lab", key: "hr-nmr:qc-lab" },
  { title: "Batching Plant", url: "/hr/nmr?dept=Batching+Plant", dept: "Batching Plant", key: "hr-nmr:batching-plant" },
  { title: "Logistics", url: "/hr/nmr?dept=Logistics", dept: "Logistics", key: "hr-nmr:logistics" },
  { title: "4th Phase", url: "/hr/nmr?dept=4th+Phase", dept: "4th Phase", key: "hr-nmr:4th-phase" },
  { title: "Maintenance", url: "/hr/nmr?dept=Maintenance", dept: "Maintenance", key: "hr-nmr:maintenance" },
  { title: "House Keeping", url: "/hr/nmr?dept=House+Keeping", dept: "House Keeping", key: "hr-nmr:house-keeping" },
  { title: "Store", url: "/hr/nmr?dept=Store", dept: "Store", key: "hr-nmr:store" },
  { title: "Production", url: "/hr/nmr?dept=Production", dept: "Production", key: "hr-nmr:production" },
];



const SUBCONTRACTOR_ATTENDANCE_SUBITEMS: SubItem[] = [
  { title: "Daily Summary", url: "/hr/sub-contractors?tab=attendance&sub=daily_summary" },
  { title: "Error Punches", url: "/hr/attendance/error/punches" },
];

const SUBCONTRACTOR_SUBITEMS: SubItem[] = [
  { title: "Contractor Master", url: "/hr/sub-contractors?tab=agencies", key: "hr-sub-contractors:agencies" },
  { title: "Workforce", url: "/hr/sub-contractors?tab=workers", key: "hr-sub-contractors:workers" },
  {
    title: "Attendance & Sync",
    url: "/hr/sub-contractors?tab=attendance",
    key: "hr-sub-contractors:attendance",
    subItems: SUBCONTRACTOR_ATTENDANCE_SUBITEMS,
  },
  { title: "Reports", url: "/hr/sub-contractors?tab=reports", key: "hr-sub-contractors:reports" },
];

const DEPARTMENT_SUBITEMS: SubItem[] = [
  { title: "Department", url: "/hr/departments?tab=department", key: "hr-departments:department" },
  { title: "Area", url: "/hr/departments?tab=area", key: "hr-departments:area" },
  { title: "Designation", url: "/hr/departments?tab=designation", key: "hr-departments:designation" },
  { title: "Location", url: "/hr/departments?tab=location", key: "hr-departments:location" },
];

const ATTENDANCE_SUBITEMS: SubItem[] = [
  { title: "Daily Attendance", url: "/hr/attendance?tab=daily_summary", key: "hr-attendance:daily_summary" },
  { title: "Error Punches", url: "/hr/attendance/error/punches", key: "hr-attendance:error_punches" },
  { title: "Attendance Calendar", url: "/hr/attendance?tab=attendance_calendar", key: "hr-attendance:attendance_calendar" },
  { title: "Working Calendar", url: "/hr/attendance?tab=working_calendar", key: "hr-attendance:working_calendar" },
];

const PERMISSION_APPROVAL_SUBITEMS: SubItem[] = [
  { title: "Leave", url: "/hr/approvals?tab=approvals&type=Leave" },
  { title: "Permission", url: "/hr/approvals?tab=approvals&type=Permission" },
  { title: "On Duty", url: "/hr/approvals?tab=approvals&type=On+Duty" },
  { title: "Punches", url: "/hr/approvals?tab=approvals&type=Punches" },
];

const LEAVE_APPROVALS_SUBITEMS: SubItem[] = [
  {
    title: "Permission Approval",
    url: "/hr/approvals?tab=approvals",
    key: "hr-approvals:approvals",
    subItems: PERMISSION_APPROVAL_SUBITEMS,
  },
  { title: "Reactivation Approvals", url: "/hr/approvals?tab=reactivations", key: "hr-approvals:reactivations" },
  { title: "Team Calendar", url: "/hr/approvals?tab=calendar", key: "hr-approvals:calendar" },
  { title: "Holidays Calendar", url: "/hr/approvals?tab=holidays", key: "hr-approvals:holidays" },
];

const PAYROLL_SUBITEMS: SubItem[] = [
  { title: "VME Employees", url: "/hr/payroll?tab=vme_employees", key: "hr-payroll:vme_employees" },
  { title: "Blue Collar Employees", url: "/hr/payroll?tab=rathinam_employees", key: "hr-payroll:rathinam_employees" },
  { title: "Loan Master", url: "/hr/payroll?tab=loan_master", key: "hr-payroll:loan_master" },
  { title: "Audit & History", url: "/hr/payroll?tab=audit_logs", key: "hr-payroll:audit_logs" },
];

const REPORTS_SUBITEMS: SubItem[] = [
  { title: "Attendance Reports", url: "/hr/reports?tab=attendance", key: "hr-reports:attendance" },
  { title: "Leave Reports", url: "/hr/reports?tab=leave", key: "hr-reports:leave" },
  { title: "Payroll Reports", url: "/hr/reports?tab=payroll", key: "hr-reports:payroll" },
];

const FACE_ATTENDANCE_SUBITEMS: SubItem[] = [
  { title: "Face Attendance", url: "/hr/face-attendance?tab=kiosk", key: "hr-face-attendance:kiosk" },
  { title: "Face Registration", url: "/hr/face-attendance?tab=register", key: "hr-face-attendance:register" },
  { title: "Punch Log", url: "/hr/face-attendance?tab=logs", key: "hr-face-attendance:logs" },
];

const ESS_FACE_ATTENDANCE_SUBITEMS: SubItem[] = [
  { title: "Face Attendance", url: "/me/face-attendance?tab=kiosk" },
  { title: "Punch Log", url: "/me/face-attendance?tab=logs" },
];

const SECTIONS: { label: string; items: Item[] }[] = [
  {
    label: "Overview",
    items: [
      { title: "Dashboard", url: "/dashboard", icon: LayoutDashboard, key: "dashboard" },
      { title: "Projects", url: "/projects", icon: Briefcase, key: "projects" },
    ],
  },
  {
    label: "Design",
    items: [
      { title: "Configurator", url: "/configurator", icon: Sliders, key: "configurator" },
      { title: "Standard Product", url: "/standard-products", icon: Package, key: "standard-products" },
      { title: "Revit Import", url: "/revit-import", icon: FileSpreadsheet, key: "revit-import" },
      { title: "BOQ", url: "/boq", icon: ListTree, key: "boq" },
      { title: "Bar Bending Schedule", url: "/bbs", icon: Ruler, key: "bbs" },
      { title: "Steel Density", url: "/steel-density", icon: Gauge, key: "steel-density" },
    ],
  },
  {
    label: "Planning & Costing",
    items: [
      { title: "Project Master", url: "/planning-project-master", icon: Briefcase, key: "planning-project-master" },
      { title: "Tanks Division", url: "/tanks-division", icon: Warehouse, key: "planning-project-master" },
      { title: "Tender Estimate", url: "/tender-estimate", icon: FileSpreadsheet, key: "tender-estimate" },
      { title: "Profit and Loss Summary", url: "/project-tracker", icon: TrendingUp, key: "project-tracker" },
      { title: "Element Quantities", url: "/element-material-summary", icon: Layers3, key: "element-material-summary" },
      { title: "Costing", url: "/costing", icon: Calculator, key: "costing" },
      { title: "Production Planning", url: "/planning", icon: CalendarRange, key: "planning" },
      { title: "Production Orders", url: "/production-orders", icon: ClipboardList, key: "production-orders" },
      { title: "Production Report", url: "/production-report", icon: FileBarChart, key: "production-report" },
      { title: "MRP", url: "/mrp", icon: PackageSearch, key: "mrp" },
    ],
  },
  {
    label: "Production",
    items: [
      { title: "Production Tracking", url: "/production-tracking", icon: Activity, key: "production-tracking" },
      { title: "Erection Data", url: "/erection-data", icon: HardHat, key: "erection-data" },
      { title: "Factory Daily Entries", url: "/factory-daily/entries", icon: ClipboardList, key: "factory-daily-entries" },
      { title: "Balance Analysis", url: "/balance-analysis", icon: Scale, key: "balance-analysis" },
      { title: "Estimate vs Actual", url: "/estimate-vs-actual", icon: GitCompareArrows, key: "estimate-vs-actual" },
      { title: "Status Tracker", url: "/status-tracker", icon: LayoutGrid, key: "status-tracker" },
      { title: "Quality Control", url: "/qc", icon: ShieldCheck, key: "qc" },
    ],
  },
  {
    label: "Inventory & Logistics",
    items: [
      { title: "Inventory", url: "/inventory", icon: Warehouse, key: "inventory" },
      { title: "Stock Forecast", url: "/stock-forecast", icon: TriangleAlert, key: "stock-forecast" },
      { title: "Yard Management", url: "/yard", icon: Container, key: "yard" },
      { title: "Dispatch", url: "/dispatch", icon: Truck, key: "dispatch" },
    ],
  },
  {
    label: "Sales",
    items: [
      { title: "Enquiries", url: "/sales/enquiries", icon: Inbox, key: "sales-enquiries" },
      { title: "Quotations", url: "/sales/quotes", icon: FileSpreadsheet, key: "sales-quotes" },
      { title: "Document", url: "/sales/documents", icon: Files, key: "sales-documents" },
      { title: "Library", url: "/sales/library", icon: Layers3, key: "sales-library" },
      { title: "Sales Order", url: "/sales/orders", icon: ClipboardList, key: "sales-orders" },
      { title: "Delivery Challan", url: "/sales/delivery-challan", icon: Truck, key: "sales-delivery-challan" },
    ],
  },
  {
    label: "Billing",
    items: [
      { title: "Invoices", url: "/sales/invoices", icon: BadgeIndianRupee, key: "sales-invoices" },
      { title: "Client Billing", url: "/client-billing", icon: Receipt, key: "client-billing" },
      { title: "Labour Billing Rate", url: "/subcontractor-billing", icon: Receipt, key: "subcontractor-billing" },
    ],
  },
  {
    label: "Site Daily Reports",
    items: [
      { title: "Dashboard", url: "/site-daily/dashboard", icon: LayoutDashboard, key: "site-daily-dashboard" },
      { title: "Daily Entries", url: "/site-daily/entries", icon: ClipboardList, key: "site-daily-entries" },
      { title: "Daily Reports", url: "/site-daily/reports", icon: FileBarChart, key: "site-daily-reports" },
      { title: "Legacy Backfill", url: "/admin-legacy-backfill", icon: HardHat, key: "admin-legacy-backfill" },
    ],
  },
  {
    label: "Administration",
    items: [
      { title: "User Management", url: "/admin/users", icon: Users, key: "admin-user-management" },
      { title: "Roles & Permissions", url: "/admin/roles-permissions", icon: ShieldCheck, key: "admin-roles-permissions" },
      { title: "Company Settings", url: "/admin/company_settings", icon: Building2, key: "admin-company-settings" },
    ],
  },
  {
    label: "Accounts & Ledger",
    items: [
      { title: "Bank Master", url: "/bank-master", icon: Landmark, key: "bank-master" },
      { title: "Cash Master", url: "/cash-master", icon: Wallet, key: "cash-master" },
      {
        title: "Bank Vouchers",
        url: "/accounts/bank-vouchers",
        icon: Landmark,
        key: "accounts-bank-vouchers",
        subItems: BANK_VOUCHERS_SUBITEMS,
      },
      {
        title: "Cash Vouchers",
        url: "/accounts/cash-vouchers",
        icon: Wallet,
        key: "accounts-cash-vouchers",
        subItems: CASH_VOUCHERS_SUBITEMS,
      },
      { title: "Contra", url: "/accounts/contra", icon: ArrowRightLeft, key: "accounts-contra" },
      {
        title: "Purchases",
        url: "/accounts/purchases",
        icon: ShoppingCart,
        key: "accounts-purchases",
        subItems: PURCHASES_SUBITEMS
      },
      {
        title: "Labour Billing",
        url: "/subcontractor-billing",
        icon: Receipt,
        key: "accounts-billing",
        subItems: ACCOUNTS_BILLING_SUBITEMS,
      },
      { title: "Credit & Debit Notes", url: "/accounts/credit-debit-notes", icon: Scale, key: "accounts-credit-debit-notes" },
      {
        title: "Reconciliation",
        url: "/accounts/bank-reconciliation",
        icon: ShieldCheck,
        key: "accounts-bank-reconciliation",
        subItems: RECONCILIATION_SUBITEMS,
      },
      { title: "Bank Ledger", url: "/ledger-master", icon: BookOpen, key: "accounts-bank-ledger" },
      { title: "Chart of Accounts", url: "/accounts/ledgers", icon: ListTree, key: "accounts-ledgers" },
      { title: "Employee Payroll", url: "/accounts/employee-payroll", icon: BadgeIndianRupee, key: "accounts-employee-payroll" },
      { title: "Accounts Reports", url: "/accounts/reports", icon: FileBarChart, key: "accounts-reports" },
      { title: "Fiscal Calendar", url: "/accounts/fiscal-calendar", icon: CalendarRange, key: "accounts-fiscal-calendar" },
      { title: "Journal Entry Engine", url: "/accounts/journal", icon: BookOpen, key: "accounts-journal" },
      { title: "Trial Balance", url: "/accounts/trial-balance", icon: Scale, key: "accounts-trial-balance" },
      { title: "AP & AR Sub-Ledgers", url: "/accounts/sub-ledgers", icon: Users, key: "accounts-sub-ledgers" },
      { title: "Inventory Valuation", url: "/accounts/inventory", icon: Warehouse, key: "accounts-inventory" },
      { title: "BOM & Cost Rollup", url: "/accounts/bom", icon: Layers3, key: "accounts-bom" },
      { title: "Production Costing & WIP", url: "/accounts/production-costing", icon: Calculator, key: "accounts-production-costing" },
      { title: "P&L & Balance Sheet", url: "/accounts/financial-reports", icon: PieChart, key: "accounts-financial-reports" },
      { title: "Sales & RA Billing", url: "/accounts/billing", icon: Receipt, key: "accounts-sales-billing" },
      { title: "Banking & BGs", url: "/accounts/banking", icon: BadgeIndianRupee, key: "accounts-banking" },
      { title: "Fixed Assets", url: "/accounts/assets", icon: Warehouse, key: "accounts-assets" },
    ],
  },
  {
    label: "Masters",
    items: [
      { title: "Project Master", url: "/project-master", icon: Folder, key: "project-master" },
      { title: "Cost Centre Master", url: "/cost-centre-master", icon: Folder, key: "cost-centre-master" },
      { title: "Item Master", url: "/item-master", icon: Files, key: "item-master" },
      { title: "Vendor Master", url: "/vendor-master", icon: Building2, key: "vendor-master" },
      { title: "Sub contract master", url: "/subcontractor-master", icon: Files, key: "subcontractor-master" },
      { title: "Purchase / Service Order", url: "/work-orders", icon: ShoppingCart, key: "work-orders" },
      { title: "Rate Masters", url: "/masters/rates", icon: Calculator, key: "rate-masters" },
      { title: "Site Masters", url: "/site-daily/masters", icon: Settings2, key: "site-daily-masters" },
    ],
  },
  {
    label: "System",
    items: [
      { title: "Documents", url: "/documents", icon: Folder, key: "documents" },
      { title: "Reports", url: "/reports", icon: Files, key: "reports" },
      { title: "Audit Log", url: "/audit", icon: ShieldAlert, key: "audit" },
    ],
  },
  {
    label: "Human Resources",
    items: [
      { title: "HR Dashboard", url: "/hr", icon: LayoutDashboard, key: "hr-dashboard" },
      { title: "Employees", url: "/hr/employees", icon: Users, key: "hr-employees" },
      { title: "Inactive Employees", url: "/hr/inactive-subcontractors", icon: UserX, key: "hr-inactive-employees" },
      { title: "Salary Master", url: "/hr/salary-master", icon: BadgeIndianRupee, key: "hr-salary-master" },
      {
        title: "Sub-Contractors",
        url: "/hr/sub-contractors",
        icon: HardHat,
        key: "hr-sub-contractors",
        subItems: SUBCONTRACTOR_SUBITEMS,
      },
      {
        title: "Departments",
        url: "/hr/departments",
        icon: Building2,
        key: "hr-departments",
        subItems: DEPARTMENT_SUBITEMS,
      },
      {
        title: "NMR",
        url: "/hr/nmr",
        icon: UserCheck,
        key: "hr-nmr",
        subItems: NMR_DEPARTMENTS,
      },
      {
        title: "NMR Site",
        url: "/hr/nmr?dept=KPR",
        icon: MapPin,
        key: "hr-nmr-site",
        subItems: NMR_SITE_SUBITEMS,
      },
      { title: "Labour Billing", url: "/hr/labour-billing", icon: Receipt, key: "hr-labour-billing" },
      { title: "Labour Billing Site", url: "/hr/labour-billing-site", icon: Receipt, key: "hr-labour-billing-site" },
      {
        title: "Attendance",
        url: "/hr/attendance",
        icon: CalendarCheck,
        key: "hr-attendance",
        subItems: ATTENDANCE_SUBITEMS,
      },
      {
        title: "Face Attendance",
        url: "/hr/face-attendance",
        icon: ScanFace,
        key: "hr-face-attendance",
        subItems: FACE_ATTENDANCE_SUBITEMS,
      },
      {
        title: "Leave & Permissions",
        url: "/hr/approvals",
        icon: Inbox,
        key: "hr-approvals",
        subItems: LEAVE_APPROVALS_SUBITEMS,
      },
      {
        title: "Payroll",
        url: "/hr/payroll",
        icon: BadgeIndianRupee,
        key: "hr-payroll",
        subItems: PAYROLL_SUBITEMS,
      },
      {
        title: "Reports & Analytics",
        url: "/hr/reports",
        icon: FileBarChart,
        key: "hr-reports",
        subItems: REPORTS_SUBITEMS,
      },
    ],
  },
  {
    label: "Employee Self-Service",
    items: [
      {
        title: "Face Attendance",
        url: "/me/face-attendance",
        icon: ScanFace,
        key: "me-face-attendance",
        subItems: ESS_FACE_ATTENDANCE_SUBITEMS,
      },
      { title: "My Dashboard", url: "/me/dashboard", icon: LayoutDashboard, key: "me-dashboard" },
      { title: "My Attendance", url: "/me/attendance", icon: CalendarCheck, key: "me-attendance" },
      { title: "My Leaves", url: "/me/leave", icon: Inbox, key: "me-leave" },
      { title: "My Payroll", url: "/me/payroll", icon: BadgeIndianRupee, key: "me-payroll" },
      { title: "Settings", url: "/me/settings", icon: Settings2, key: "me-settings" },
    ],
  },
];

function parseSubItemUrl(url: string) {
  const parts = url.split("?");
  const path = parts[0];
  const query: Record<string, string> = {};
  if (parts[1]) {
    const sp = new URLSearchParams(parts[1]);
    sp.forEach((v, k) => {
      query[k] = v;
    });
  }
  return { path, query };
}

interface CollapsibleNavItemProps {
  item: Item;
  collapsed: boolean;
  pathname: string;
  searchStr: string;
  isOpen: boolean;
  isParentActive: boolean;
  onOpenChange: (open: boolean) => void;
  activeSubItems: SubItem[];
  openSubDropdownKey: string | null;
  setOpenSubDropdownKey: React.Dispatch<React.SetStateAction<string | null>>;
}

function CollapsibleNavItem({
  item,
  collapsed,
  pathname,
  searchStr,
  isOpen,
  isParentActive,
  onOpenChange,
  activeSubItems,
  openSubDropdownKey,
  setOpenSubDropdownKey,
}: CollapsibleNavItemProps) {
  const itemRef = useRef<HTMLLIElement | null>(null);

  useEffect(() => {
    if (isOpen && itemRef.current) {
      const timer = setTimeout(() => {
        itemRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "nearest",
        });
      }, 100);
      return () => clearTimeout(timer);
    }
  }, [isOpen]);

  return (
    <Collapsible
      key={item.key}
      asChild
      open={isOpen}
      onOpenChange={onOpenChange}
      className="group/collapsible"
    >
      <SidebarMenuItem ref={itemRef}>
        <CollapsibleTrigger asChild>
          <SidebarMenuButton
            tooltip={item.title}
            isActive={isParentActive}
            className="w-full justify-between cursor-pointer"
          >
            <div className="flex items-center gap-2.5">
              <item.icon className="h-4 w-4 shrink-0" />
              {!collapsed && <span className="truncate">{item.title}</span>}
            </div>
            {!collapsed && (
              <ChevronRight className="ml-auto h-3.5 w-3.5 shrink-0 transition-transform duration-200 group-data-[state=open]/collapsible:rotate-90 text-muted-foreground" />
            )}
          </SidebarMenuButton>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <SidebarMenuSub>
            {activeSubItems.map((sub) => {
              // Nested Sub-Items (e.g. Attendance Reports with areas, Leave & OD with sub-reports)
              if (sub.subItems && sub.subItems.length > 0) {
                const isAnyChildActive = sub.subItems.some((child) => {
                  const { path, query } = parseSubItemUrl(child.url);
                  if (pathname !== path) return false;
                  const hasQueryParams = Object.keys(query).length > 0;
                  if (!hasQueryParams) {
                    return (
                      !searchStr ||
                      searchStr === "" ||
                      (!searchStr.includes("area=") && !searchStr.includes("sub="))
                    );
                  }
                  return Object.entries(query).every(([k, v]) => {
                    const cleanV = decodeURIComponent(v);
                    return (
                      searchStr.includes(`${k}=${encodeURIComponent(cleanV)}`) ||
                      searchStr.includes(`${k}=${cleanV.replace(/ /g, "+")}`) ||
                      searchStr.includes(`${k}=${cleanV}`)
                    );
                  });
                });
                const isSubOpen =
                  openSubDropdownKey === sub.title ||
                  (openSubDropdownKey === null && isAnyChildActive);

                return (
                  <Collapsible
                    key={sub.title}
                    open={isSubOpen}
                    onOpenChange={(open) =>
                      setOpenSubDropdownKey(open ? sub.title : null)
                    }
                    className="group/subcollapsible"
                  >
                    <SidebarMenuSubItem>
                      <CollapsibleTrigger asChild>
                        <SidebarMenuSubButton
                          isActive={isAnyChildActive}
                          className="w-full justify-between cursor-pointer font-medium"
                        >
                          <span className="truncate">{sub.title}</span>
                          <ChevronRight className="ml-auto h-3 w-3 shrink-0 transition-transform duration-200 group-data-[state=open]/subcollapsible:rotate-90 text-muted-foreground" />
                        </SidebarMenuSubButton>
                      </CollapsibleTrigger>
                      <CollapsibleContent>
                        <div className="pl-2 border-l border-sidebar-border ml-2 my-1 space-y-0.5">
                          {sub.subItems.map((child) => {
                            const { path, query } = parseSubItemUrl(child.url);
                            const hasQueryParams = Object.keys(query).length > 0;
                            let isChildActive = false;
                            if (pathname === path) {
                              if (!hasQueryParams) {
                                isChildActive =
                                  !searchStr ||
                                  searchStr === "" ||
                                  (!searchStr.includes("area=") &&
                                    !searchStr.includes("sub="));
                              } else {
                                isChildActive = Object.entries(query).every(
                                  ([k, v]) => {
                                    const cleanV = decodeURIComponent(v);
                                    return (
                                      searchStr.includes(
                                        `${k}=${encodeURIComponent(cleanV)}`
                                      ) ||
                                      searchStr.includes(
                                        `${k}=${cleanV.replace(/ /g, "+")}`
                                      ) ||
                                      searchStr.includes(`${k}=${cleanV}`)
                                    );
                                  }
                                );
                              }
                            }

                            return (
                              <SidebarMenuSubButton
                                key={child.title}
                                asChild
                                isActive={isChildActive}
                                className="text-xs h-7"
                              >
                                <Link
                                  to={path as any}
                                  search={(hasQueryParams ? query : undefined) as any}
                                >
                                  <span className="truncate">{child.title}</span>
                                </Link>
                              </SidebarMenuSubButton>
                            );
                          })}
                        </div>
                      </CollapsibleContent>
                    </SidebarMenuSubItem>
                  </Collapsible>
                );
              }

              const { path, query } = parseSubItemUrl(sub.url);
              const hasQueryParams = Object.keys(query).length > 0;

              let isSubActive = false;
              if (pathname === path) {
                if (!hasQueryParams) {
                  isSubActive =
                    !searchStr ||
                    searchStr === "" ||
                    (!searchStr.includes("tab=") &&
                      !searchStr.includes("product=") &&
                      !searchStr.includes("dept="));
                } else {
                  isSubActive = Object.entries(query).every(([k, v]) => {
                    const cleanV = decodeURIComponent(v);
                    return (
                      searchStr.includes(`${k}=${encodeURIComponent(cleanV)}`) ||
                      searchStr.includes(`${k}=${cleanV.replace(/ /g, "+")}`) ||
                      searchStr.includes(`${k}=${cleanV}`)
                    );
                  });
                }
              }

              return (
                <SidebarMenuSubItem key={sub.title}>
                  <SidebarMenuSubButton asChild isActive={isSubActive}>
                    <Link
                      to={path as any}
                      search={(hasQueryParams ? query : undefined) as any}
                    >
                      <span className="truncate">{sub.title}</span>
                    </Link>
                  </SidebarMenuSubButton>
                </SidebarMenuSubItem>
              );
            })}
          </SidebarMenuSub>
        </CollapsibleContent>
      </SidebarMenuItem>
    </Collapsible>
  );
}

export function AppSidebar() {
  const { state, toggleSidebar } = useSidebar();
  const collapsed = state === "collapsed";
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const searchStr = useRouterState({ select: (s) => s.location.searchStr || "" });
  const role = useRole();
  const customPermissions = useCustomPermissions();
  const hasCustomPermissions = customPermissions !== null;
  const isHRorAdmin = role === "Admin" || role === "HR Admin" || role === "Management";
  const nmrSession = useNmrSession();
  const { data: companySettings } = useCompanySettings(true);

  const { data: isSubcontractorLabour } = useQuery({
    queryKey: ["is-subcontractor-labour-sidebar"],
    queryFn: async () => {
      const { data: u } = await authClient.getUser();
      if (!u?.user) return false;
      let empCode = "";
      const email = (u.user.email || "").toLowerCase();
      if (email.endsWith("@employee.precast.erp")) {
        const prefix = email.split("@")[0].toUpperCase();
        if (prefix !== "EMPLOYEE") empCode = prefix;
      } else if (u.user.user_metadata?.emp_code) {
        empCode = String(u.user.user_metadata.emp_code).toUpperCase();
      }

      if (!empCode) return false;
      const unpadded = !isNaN(Number(empCode)) ? String(parseInt(empCode, 10)) : empCode;
      const padded = !isNaN(Number(empCode)) ? String(parseInt(empCode, 10)).padStart(5, "0") : empCode;

      const { data: sub } = await (supabase as any)
        .from("subcontractor_labour")
        .select("id")
        .or(`employee_code.ilike.${empCode},employee_code.ilike.${unpadded},employee_code.ilike.${padded}`)
        .maybeSingle();

      return Boolean(sub);
    },
    staleTime: 30 * 60 * 1000,
    gcTime: 60 * 60 * 1000,
  });

  // Accordion state: default null (all closed), at most one open at any time
  const [openDropdownKey, setOpenDropdownKey] = useState<string | null>(null);
  const [openSubDropdownKey, setOpenSubDropdownKey] = useState<string | null>(null);

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="border-b border-sidebar-border">
        <Link
          to="/dashboard"
          className={cn("block px-2 py-1.5", collapsed && "flex justify-center")}
        >
          {companySettings?.logo_url ? (
            collapsed ? (
              <img
                src={companySettings.logo_url}
                alt={companySettings.company_name || "Company Logo"}
                className="h-6 w-auto max-w-none object-left"
              />
            ) : (
              <img
                src={companySettings.logo_url}
                alt={companySettings.company_name || "Company Logo"}
                className="h-10 w-full max-w-[180px] object-contain object-left"
              />
            )
          ) : (
            <div className="flex items-center gap-2 py-1 text-sidebar-foreground">
              <Building2 className="h-5 w-5 text-primary shrink-0" />
              {!collapsed && (
                <span className="text-sm font-bold truncate">
                  {companySettings?.company_name || "Company Settings"}
                </span>
              )}
            </div>
          )}
        </Link>
      </SidebarHeader>

      <SidebarContent>
        {SECTIONS.map((section) => {
          let visible = section.items.filter((i) => hasAccess(i.key, role));

          // If logged in as Subcontractor Labour (and not HR Admin / Admin):
          // ONLY display the "Face Attendance System" item in the entire sidebar, unless custom permissions are assigned!
          if (isSubcontractorLabour && !isHRorAdmin && !hasCustomPermissions) {
            visible = visible.filter((i) => i.key === "me-face-attendance");
          }

          // If logged in via NMR Department credentials (and not HR Admin / Admin):
          // Display "hr-nmr" directly from section.items (since Production Team's default role lacks hr-nmr),
          // unless custom permissions are explicitly configured for this user.
          if (nmrSession && !isHRorAdmin && !hasCustomPermissions) {
            visible = section.items.filter((i) => i.key === "hr-nmr");
          }

          // Accounts role: Masters hidden, Billing section hidden, work-orders hidden, Debit notes under Purchase alone, Credit notes under Sales, Billing for Labour bills
          if (role === "Accounts") {
            if (section.label === "Masters" || section.label === "Billing") return null;
            visible = visible
              .filter(
                (i) =>
                  i.key !== "work-orders" &&
                  i.key !== "accounts-credit-debit-notes" &&
                  i.title !== "Sales & RA Billing" &&
                  i.url !== "/accounts/billing"
              )
              .map((i) => {
                if (i.key === "accounts-purchases") {
                  return {
                    ...i,
                    title: "Purchase",
                    url: "/accounts/purchases",
                    subItems: PURCHASES_SUBITEMS,
                  };
                }
                return i;
              });
          }

          if (visible.length === 0) return null;
          return (
            <Collapsible key={section.label} defaultOpen className="group/section">
              <SidebarGroup>
                <CollapsibleTrigger asChild>
                  <SidebarGroupLabel className="text-[10px] uppercase tracking-[0.18em] mono cursor-pointer justify-between select-none">
                    {section.label}
                    {!collapsed && (
                      <ChevronRight className="h-3.5 w-3.5 shrink-0 transition-transform duration-200 group-data-[state=open]/section:rotate-90 text-sidebar-foreground/60" />
                    )}
                  </SidebarGroupLabel>
                </CollapsibleTrigger>
                <CollapsibleContent>
                  <SidebarGroupContent>
                    <SidebarMenu>
                      {visible.map((item) => {
                        if (item.subItems && item.subItems.length > 0) {
                          let isParentActive = pathname === item.url || pathname.startsWith(item.url + "/");
                          if (item.key === "hr-nmr") {
                            isParentActive = pathname === "/hr/nmr" && !searchStr.toUpperCase().includes("DEPT=KPR");
                          } else if (item.key === "hr-nmr-site") {
                            isParentActive = pathname === "/hr/nmr" && searchStr.toUpperCase().includes("DEPT=KPR");
                          } else if (item.key === "accounts-purchases") {
                            isParentActive =
                              pathname === "/accounts/purchases" ||
                              pathname === "/accounts/vendor-ledger" ||
                              (pathname === "/accounts/credit-debit-notes" &&
                                (searchStr.includes("type=DEBIT_NOTE") ||
                                  searchStr.includes("type=debit") ||
                                  searchStr.includes("type=CREDIT_NOTE") ||
                                  searchStr.includes("type=credit")));
                          } else if (item.key === "accounts-billing") {
                            isParentActive =
                              pathname === "/subcontractor-billing" ||
                              pathname === "/accounts/billing";
                          } else if (item.key === "accounts-bank-vouchers") {
                            isParentActive =
                              pathname === "/accounts/bank-vouchers" ||
                              pathname === "/accounts/imprest" ||
                              pathname === "/accounts/bank-summary";
                          }
                          const isOpen = openDropdownKey === item.key || (openDropdownKey === null && isParentActive);

                          // For NMR sub-items: if department user is logged in, show their department
                          let activeSubItems = item.subItems;
                          if (item.key === "hr-nmr" && !isHRorAdmin && nmrSession?.department) {
                            const deptLow = nmrSession.department.trim().toLowerCase();
                            const flatSubs = item.subItems.flatMap((sub) =>
                              sub.subItems ? [sub, ...sub.subItems] : [sub]
                            );
                            const matchedDept = flatSubs.find(
                              (sub) => !sub.subItems && (sub.dept || sub.title).trim().toLowerCase() === deptLow
                            ) || {
                              title: nmrSession.department,
                              url: `/hr/nmr?dept=${encodeURIComponent(nmrSession.department)}`,
                              dept: nmrSession.department,
                            };

                            activeSubItems = [matchedDept];
                          }

                          // Filter sub-items based on granular custom permissions if active
                          if (hasCustomPermissions && customPermissions) {
                            activeSubItems = activeSubItems.filter((s) => {
                              if (!s.key) return true;
                              if (customPermissions.has(s.key)) return true;
                              if (s.key === "accounts-bank-vouchers:imprest" && customPermissions.has("accounts-imprest")) return true;
                              if (
                                s.key === "accounts-bank-vouchers:summary" &&
                                (customPermissions.has("accounts-bank-vouchers") ||
                                  customPermissions.has("accounts-bank-vouchers:receipt") ||
                                  customPermissions.has("accounts-bank-vouchers:payment"))
                              ) {
                                return true;
                              }
                              return false;
                            });
                          }
                          if (activeSubItems.length === 0) return null;

                          return (
                            <CollapsibleNavItem
                              key={item.key}
                              item={item}
                              collapsed={collapsed}
                              pathname={pathname}
                              searchStr={searchStr}
                              isOpen={isOpen}
                              isParentActive={isParentActive}
                              onOpenChange={(open) => {
                                setOpenDropdownKey(open ? item.key : "__closed__");
                              }}
                              activeSubItems={activeSubItems}
                              openSubDropdownKey={openSubDropdownKey}
                              setOpenSubDropdownKey={setOpenSubDropdownKey}
                            />
                          );
                        }

                        const active = item.url === "/" ? pathname === "/" : (pathname === item.url || pathname.startsWith(item.url + "/"));
                        return (
                          <SidebarMenuItem key={item.url}>
                            <SidebarMenuButton asChild isActive={active}>
                              <Link
                                to={item.url}
                                className={cn(
                                  "flex items-center gap-2.5 text-sm",
                                  active && "border-l-2 border-primary",
                                )}
                              >
                                <item.icon className="h-4 w-4 shrink-0" />
                                {!collapsed && <span className="truncate">{item.title}</span>}
                              </Link>
                            </SidebarMenuButton>
                          </SidebarMenuItem>
                        );
                      })}
                    </SidebarMenu>
                  </SidebarGroupContent>
                </CollapsibleContent>
              </SidebarGroup>
            </Collapsible>
          );
        })}
      </SidebarContent>

      <SidebarFooter className="border-t border-sidebar-border">
        <button
          onClick={toggleSidebar}
          className={cn(
            "flex items-center gap-2 px-2 py-2 text-[11px] font-medium text-sidebar-foreground/80 hover:text-sidebar-foreground hover:bg-sidebar-accent/50 transition-colors w-full",
            collapsed && "justify-center"
          )}
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {collapsed ? (
            <ChevronsRight className="h-4 w-4" />
          ) : (
            <>
              <ChevronsLeft className="h-4 w-4" />
              <span className="truncate">Collapse sidebar</span>
            </>
          )}
        </button>
        {!collapsed && (
          <div className="px-2 py-1.5 text-[10px] text-muted-foreground mono uppercase tracking-wider">
            v1.0 · Build 2511.08
          </div>
        )}
      </SidebarFooter>
    </Sidebar>
  );
}