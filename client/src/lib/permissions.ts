import { supabase } from "@/integrations/supabase/client";
import { EXPRESS_AUTH } from "@/lib/auth-mode";
import { fetchPermissionRows, savePermissions } from "@/lib/admin-api";
import { type Role, MODULE_ACCESS, ROLES } from "@/lib/roles";

export interface SubModuleItem {
  key: string;
  title: string;
  url: string;
  description?: string;
  badge?: string;
  subModules?: SubModuleItem[];
}

export interface ModuleCategory {
  id: string;
  title: string;
  description: string;
  iconName: string;
  modules: SubModuleItem[];
}

export const ERP_MODULE_STRUCTURE: ModuleCategory[] = [
  {
    id: "overview",
    title: "Overview",
    description: "Executive dashboards and high-level project visibility",
    iconName: "LayoutDashboard",
    modules: [
      { key: "dashboard", title: "Dashboard", url: "/dashboard", description: "Main KPI overview and operational health" },
      { key: "projects", title: "Projects", url: "/projects", description: "All active and completed precast projects" },
    ],
  },
  {
    id: "design",
    title: "Design",
    description: "CAD/BIM models, product configurator, BBS, and steel calculation",
    iconName: "Sliders",
    modules: [
      { key: "configurator", title: "Configurator", url: "/configurator", description: "Custom precast element parametric design" },
      { key: "standard-products", title: "Standard Product", url: "/standard-products", description: "Catalog of standard precast elements" },
      { key: "revit-import", title: "Revit Import", url: "/revit-import", description: "Direct BIM / Revit model synchronization" },
      { key: "boq", title: "BOQ", url: "/boq", description: "Itemized precast component material quantities" },
      { key: "bbs", title: "Bar Bending Schedule", url: "/bbs", description: "Rebar cutting and bending specs" },
      { key: "steel-density", title: "Steel Density", url: "/steel-density", description: "Steel density calculations per concrete volume" },
    ],
  },
  {
    id: "planning_costing",
    title: "Planning & Costing",
    description: "Project master planning, costing, tender estimates, and MRP",
    iconName: "CalendarRange",
    modules: [
      { key: "planning-project-master", title: "Project Master", url: "/planning-project-master", description: "Project milestone planning and master scheduling" },
      { key: "tender-estimate", title: "Tender Estimate", url: "/tender-estimate", description: "Tender bids and initial cost estimates" },
      { key: "project-tracker", title: "Profit and Loss Summary", url: "/project-tracker", description: "Real-time project tracker and margin analysis" },
      { key: "element-material-summary", title: "Element Quantities", url: "/element-material-summary", description: "Aggregated element quantities and BOM materials" },
      { key: "costing", title: "Costing", url: "/costing", description: "Activity and rate-based production costing" },
      { key: "planning", title: "Production Planning", url: "/planning", description: "Casting bed allocation and batch planning" },
      { key: "production-orders", title: "Production Orders", url: "/production-orders", description: "Work release orders for factory casting" },
      { key: "mrp", title: "MRP", url: "/mrp", description: "Automated reorder and raw material supply calculations" },
    ],
  },
  {
    id: "production",
    title: "Production",
    description: "Factory floor progress, casting logs, QA/QC tests, and erection tracking",
    iconName: "Activity",
    modules: [
      { key: "production-tracking", title: "Production Tracking", url: "/production-tracking", description: "Daily casting progress and station updates" },
      { key: "erection-data", title: "Erection Data", url: "/erection-data", description: "On-site crane erection and jointing tracking" },
      { key: "factory-daily-entries", title: "Factory Daily Entries", url: "/factory-daily/entries", description: "Foreman casting logs and cycle reports" },
      { key: "balance-analysis", title: "Balance Analysis", url: "/balance-analysis", description: "Planned vs cast vs dispatched balance matrix" },
      { key: "estimate-vs-actual", title: "Estimate vs Actual", url: "/estimate-vs-actual", description: "Variance analysis on material and labor consumption" },
      { key: "status-tracker", title: "Status Tracker", url: "/status-tracker", description: "Live precast element lifecycle status" },
      { key: "qc", title: "Quality Control", url: "/qc", description: "Pre-pour and post-pour inspection checklists & cube tests" },
    ],
  },
  {
    id: "inventory_logistics",
    title: "Inventory & Logistics",
    description: "Store materials, yard stock, dispatch passes, and delivery tracking",
    iconName: "Warehouse",
    modules: [
      { key: "inventory", title: "Inventory", url: "/inventory", description: "Raw materials, aggregates, rebar, and consumables stock" },
      { key: "stock-forecast", title: "Stock Forecast", url: "/stock-forecast", description: "Inventory burn-down projection and stockout warnings" },
      { key: "yard", title: "Yard Management", url: "/yard", description: "Cured element stack locations and yard inventory" },
      { key: "dispatch", title: "Dispatch", url: "/dispatch", description: "Trailer loading, gate passes, and transit tracking" },
    ],
  },
  {
    id: "sales_commercial",
    title: "Sales",
    description: "Client leads, quotations, sales orders, and delivery challans",
    iconName: "Inbox",
    modules: [
      { key: "sales-enquiries", title: "Enquiries", url: "/sales/enquiries", description: "Inbound customer tenders and RFQs" },
      { key: "sales-quotes", title: "Quotations", url: "/sales/quotes", description: "Client price proposals and formal quotations" },
      { key: "sales-documents", title: "Document", url: "/sales/documents", description: "Contracts, specifications, and drawing transmittals" },
      { key: "sales-library", title: "Library", url: "/sales/library", description: "Rate templates and product collateral" },
      { key: "sales-orders", title: "Sales Order", url: "/sales/orders", description: "Confirmed client purchase orders and contracts" },
      { key: "sales-delivery-challan", title: "Delivery Challan", url: "/sales/delivery-challan", description: "Official transport and dispatch challans" },
    ],
  },
  {
    id: "billing",
    title: "Billing",
    description: "Tax invoices, client milestone bills, and subcontractor certifications",
    iconName: "Receipt",
    modules: [
      { key: "sales-invoices", title: "Invoices", url: "/sales/invoices", description: "GST tax invoices and credit billing records" },
      { key: "client-billing", title: "Client Billing", url: "/client-billing", description: "Running account work measurement bills" },
      { key: "subcontractor-billing", title: "Labour Billing Rate", url: "/subcontractor-billing", description: "Piece-rate and work certification payments" },
    ],
  },
  {
    id: "site_daily",
    title: "Site Daily Reports",
    description: "Field erection logs, site weather, manpower, and legacy backfill",
    iconName: "HardHat",
    modules: [
      { key: "site-daily-dashboard", title: "Dashboard", url: "/site-daily/dashboard", description: "High-level overview of site activities and progress" },
      { key: "site-daily-entries", title: "Daily Entries", url: "/site-daily/entries", description: "Daily site engineer reports, weather, and labor counts" },
      { key: "site-daily-reports", title: "Daily Reports", url: "/site-daily/reports", description: "Consolidated site analytics and history" },
      { key: "admin-legacy-backfill", title: "Legacy Backfill", url: "/admin-legacy-backfill", description: "Historical site data entry and reconciliation" },
    ],
  },
  {
    id: "accounts_finance",
    title: "Accounts & Ledger",
    description: "Double-entry general ledger, vouchers, banking, trial balance, and P&L",
    iconName: "Landmark",
    modules: [
      { key: "bank-master", title: "Bank Master", url: "/bank-master", description: "Company banking accounts and IFSC configurations" },
      {
        key: "accounts-bank-vouchers",
        title: "Bank Vouchers",
        url: "/accounts/bank-vouchers",
        description: "Payment and receipt transaction vouchers",
        subModules: [
          { key: "accounts-bank-vouchers:receipt", title: "Bank Receipt", url: "/accounts/bank-vouchers?tab=receipt", description: "Customer & inward receipts" },
          { key: "accounts-bank-vouchers:payment", title: "Bank Payment", url: "/accounts/bank-vouchers?tab=payment", description: "Supplier & expense disbursements" },
          { key: "accounts-bank-vouchers:imprest", title: "Imprest", url: "/accounts/imprest", description: "Petty cash float and site imprest vouchers" },
        ],
      },
      { key: "cash-master", title: "Cash Master", url: "/cash-master", description: "Cash boxes, custodians, cash limits and allowed users" },
      {
        key: "accounts-cash-vouchers",
        title: "Cash Vouchers",
        url: "/accounts/cash-vouchers",
        description: "Cash receipts and payments with approval, and the cash book",
        subModules: [
          { key: "accounts-cash-vouchers:receipt", title: "Cash Receipt", url: "/accounts/cash-vouchers?tab=receipt", description: "Cash received into a cash box" },
          { key: "accounts-cash-vouchers:payment", title: "Cash Payment", url: "/accounts/cash-vouchers?tab=payment", description: "Cash paid from a cash box" },
          { key: "accounts-cash-vouchers:approvals", title: "Cash Approvals", url: "/accounts/cash-vouchers?tab=approvals", description: "Approve or reject pending cash vouchers" },
          { key: "accounts-cash-vouchers:book", title: "Cash Book", url: "/accounts/cash-vouchers?tab=book", description: "Day-wise cash book per cash box" },
        ],
      },
      { key: "accounts-contra", title: "Contra", url: "/accounts/contra", description: "Internal bank-to-bank and cash transfers" },
      { key: "accounts-imprest", title: "Imprest", url: "/accounts/imprest", description: "Petty cash float and site imprest reimbursements" },
      {
        key: "accounts-purchases",
        title: "Purchases",
        url: "/accounts/purchases",
        description: "Vendor bills, Purchase Orders, and GRN 3-way matching",
        subModules: [
          { key: "accounts-purchases:orders", title: "Purchase Orders", url: "/accounts/purchases?tab=orders", description: "PO contracts and purchase commitments" },
          { key: "accounts-purchases:grn", title: "GRN (Goods Received)", url: "/accounts/purchases?tab=grn", description: "Material inward inspection logs" },
          { key: "accounts-purchases:invoices", title: "Vendor Bills", url: "/accounts/purchases?tab=invoices", description: "Supplier tax invoices and 3-way matching" },
          { key: "accounts-purchases:vendor-ledger", title: "Vendor Ledger", url: "/accounts/vendor-ledger", description: "Bill-by-bill ageing, TDS and real-time balances" },
          { key: "accounts-purchases:debit-notes", title: "Debit Notes", url: "/accounts/credit-debit-notes?type=DEBIT_NOTE", description: "Purchase return and debit adjustments" },
          { key: "accounts-purchases:credit-notes", title: "Credit Notes", url: "/accounts/credit-debit-notes?type=CREDIT_NOTE", description: "Vendor credit adjustments" },
        ],
      },
      {
        key: "accounts-billing",
        title: "Labour Billing",
        url: "/subcontractor-billing",
        description: "Subcontractor and service voucher posting",
        subModules: [
          { key: "accounts-billing:nmr", title: "NMR Labour Bill", url: "/subcontractor-billing?tab=nmr", description: "Daily muster and attendance labour bills" },
          { key: "accounts-billing:rate", title: "Rate Labour Billing", url: "/subcontractor-billing?tab=rate", description: "Piece-rate contractor production bills" },
        ],
      },
      { key: "accounts-sales-billing", title: "Sales & RA Billing", url: "/accounts/billing", description: "Client running account bills and work measurement" },
      { key: "accounts-credit-debit-notes", title: "Credit & Debit Notes", url: "/accounts/credit-debit-notes", description: "Purchase and sales invoice adjustments" },
      { key: "accounts-bank-reconciliation", title: "Bank Reconciliation", url: "/accounts/bank-reconciliation", description: "Statement reconciliation with bank vouchers" },
      { key: "accounts-contra-reconciliation", title: "Contra Reconciliation", url: "/accounts/contra-reconciliation", description: "Review and reconcile contra vouchers" },
      { key: "accounts-bank-ledger", title: "Bank Ledger", url: "/ledger-master", description: "Passbook audit view with running balance" },
      { key: "accounts-ledgers", title: "Chart of Accounts", url: "/accounts/ledgers", description: "Account tree: Assets, Liabilities, Incomes & Expenses" },
      { key: "accounts-employee-payroll", title: "Employee Payroll", url: "/accounts/employee-payroll", description: "Monthly salary expense and statutory deduction postings" },
      { key: "accounts-reports", title: "Accounts Reports", url: "/accounts/reports", description: "Ledger statements, cash flow, and tax reports" },
      { key: "accounts-fiscal-calendar", title: "Fiscal Calendar", url: "/accounts/fiscal-calendar", description: "Financial year definitions and period locks" },
      { key: "accounts-journal", title: "Journal Entry Engine", url: "/accounts/journal", description: "Manual journal vouchers and opening balances" },
      { key: "accounts-trial-balance", title: "Trial Balance", url: "/accounts/trial-balance", description: "Real-time debit-credit balance verification" },
      { key: "accounts-sub-ledgers", title: "AP & AR Sub-Ledgers", url: "/accounts/sub-ledgers", description: "Debtors and Creditors aged transaction ledgers" },
      { key: "accounts-inventory", title: "Inventory Valuation", url: "/accounts/inventory", description: "FIFO / weighted average valuation sync" },
      { key: "accounts-bom", title: "BOM & Cost Rollup", url: "/accounts/bom", description: "Direct and indirect cost rollup onto finished precast" },
      { key: "accounts-production-costing", title: "Production Costing & WIP", url: "/accounts/production-costing", description: "Work-in-progress capitalisation and unit cost" },
      { key: "accounts-financial-reports", title: "P&L & Balance Sheet", url: "/accounts/financial-reports", description: "Comprehensive statutory financial statements" },
      { key: "accounts-banking", title: "Banking & BGs", url: "/accounts/banking", description: "Letter of Credit (LC) and Bank Guarantee (BG) tracking" },
      { key: "accounts-assets", title: "Fixed Assets", url: "/accounts/assets", description: "Plant machinery asset register and depreciation schedules" },
    ],
  },
  {
    id: "masters",
    title: "Masters",
    description: "Core ERP entities: items, vendors, cost centres, rates, and projects",
    iconName: "Settings2",
    modules: [
      { key: "project-master", title: "Project Master", url: "/project-master", description: "Global client precast project directory" },
      { key: "cost-centre-master", title: "Cost Centre Master", url: "/cost-centre-master", description: "Department and site cost allocation centres" },
      { key: "item-master", title: "Item Master", url: "/item-master", description: "Raw material and asset stock keeping units (SKU)" },
      { key: "vendor-master", title: "Vendor Master", url: "/vendor-master", description: "Suppliers, GST numbers, and payment terms" },
      { key: "subcontractor-master", title: "Sub contract master", url: "/subcontractor-master", description: "Labor and erection contractor profiles" },
      { key: "work-orders", title: "Purchase / Service Order", url: "/work-orders", description: "Official vendor purchase and service work orders" },
      { key: "rate-masters", title: "Rate Masters", url: "/masters/rates", description: "Piece-rate and hourly labor wage matrices" },
      { key: "site-daily-masters", title: "Site Masters", url: "/site-daily/masters", description: "Machinery, cranes, and site operational parameters" },
    ],
  },
  {
    id: "system",
    title: "System",
    description: "Centralized documents, global reports, and audit approvals",
    iconName: "Folder",
    modules: [
      { key: "documents", title: "Documents", url: "/documents", description: "Engineering blueprints, certifications, and approvals" },
      { key: "reports", title: "Reports", url: "/reports", description: "Consolidated operational and performance analytics" },
      { key: "audit", title: "Audit Log", url: "/audit", description: "Who created, edited or deleted accounts & finance records" },
    ],
  },
  {
    id: "hr",
    title: "Human Resources",
    description: "Workforce directory, attendance biometrics, approvals, payroll, and NMR",
    iconName: "Users",
    modules: [
      { key: "hr-dashboard", title: "HR Dashboard", url: "/hr", description: "Workforce strength, daily muster, and attendance rates" },
      { key: "hr-employees", title: "Employees", url: "/hr/employees", description: "Staff and workers master profiles and salary info" },
      { key: "hr-inactive-employees", title: "Inactive Employees", url: "/hr/inactive-subcontractors", description: "Dormant workers, reactivation approval queue & audit" },
      { key: "hr-salary-master", title: "Salary Master", url: "/hr/salary-master", description: "Compensation structures, EPF/ESI, and allowances" },
      {
        key: "hr-sub-contractors",
        title: "Sub-Contractors",
        url: "/hr/sub-contractors",
        description: "Subcontractor workforce deployment and daily muster",
        subModules: [
          { key: "hr-sub-contractors:agencies", title: "Contractor Master", url: "/hr/sub-contractors?tab=agencies", description: "Manage subcontractor agencies" },
          { key: "hr-sub-contractors:workers", title: "Workforce", url: "/hr/sub-contractors?tab=workers", description: "Subcontractor labour directory" },
          { key: "hr-sub-contractors:attendance", title: "Attendance & Sync", url: "/hr/sub-contractors?tab=attendance", description: "Daily summary and error punches" },
          { key: "hr-sub-contractors:reports", title: "Reports", url: "/hr/sub-contractors?tab=reports", description: "Subcontractor attendance reports" },
        ],
      },
      {
        key: "hr-departments",
        title: "Departments",
        url: "/hr/departments",
        description: "Organizational hierarchy, departments, and designations",
        subModules: [
          { key: "hr-departments:department", title: "Department", url: "/hr/departments?tab=department", description: "Department master" },
          { key: "hr-departments:area", title: "Area", url: "/hr/departments?tab=area", description: "Factory & site areas" },
          { key: "hr-departments:designation", title: "Designation", url: "/hr/departments?tab=designation", description: "Employee designations" },
          { key: "hr-departments:location", title: "Location", url: "/hr/departments?tab=location", description: "Working locations" },
        ],
      },
      {
        key: "hr-nmr",
        title: "NMR",
        url: "/hr/nmr",
        description: "Department plant daily OT and normal muster entries",
        subModules: [
          { key: "hr-nmr:wall-panel", title: "Wall Panel", url: "/hr/nmr?dept=Wall+Panel", description: "Wall Panel NMR" },
          { key: "hr-nmr:column-beam", title: "Column Beam", url: "/hr/nmr?dept=Column+Beam", description: "Column Beam NMR" },
          { key: "hr-nmr:hollow-core-slab", title: "Hollow Core Slab", url: "/hr/nmr?dept=Hollow+Core+Slab", description: "Hollow Core Slab NMR" },
          { key: "hr-nmr:3rd-phase", title: "3rd Phase", url: "/hr/nmr?dept=3rd+Phase", description: "3rd Phase NMR" },
          { key: "hr-nmr:qc-lab", title: "QC Lab", url: "/hr/nmr?dept=QC+Lab", description: "QC Lab NMR" },
          { key: "hr-nmr:batching-plant", title: "Batching Plant", url: "/hr/nmr?dept=Batching+Plant", description: "Batching Plant NMR" },
          { key: "hr-nmr:logistics", title: "Logistics", url: "/hr/nmr?dept=Logistics", description: "Logistics NMR" },
          { key: "hr-nmr:4th-phase", title: "4th Phase", url: "/hr/nmr?dept=4th+Phase", description: "4th Phase NMR" },
          { key: "hr-nmr:maintenance", title: "Maintenance", url: "/hr/nmr?dept=Maintenance", description: "Maintenance NMR" },
          { key: "hr-nmr:house-keeping", title: "House Keeping", url: "/hr/nmr?dept=House+Keeping", description: "House Keeping NMR" },
          { key: "hr-nmr:store", title: "Store", url: "/hr/nmr?dept=Store", description: "Store NMR" },
          { key: "hr-nmr:production", title: "Production", url: "/hr/nmr?dept=Production", description: "Production NMR" },
        ],
      },
      {
        key: "hr-nmr-site",
        title: "NMR Site",
        url: "/hr/nmr?dept=KPR",
        description: "Site location daily OT and normal muster entries",
        subModules: [
          { key: "hr-nmr-site:kpr", title: "KPR", url: "/hr/nmr?dept=KPR", description: "KPR Site NMR" },
        ],
      },
      { key: "hr-labour-billing", title: "Labour Billing", url: "/hr/labour-billing", description: "Consolidated NMR billing bills and approvals" },
      { key: "hr-labour-billing-site", title: "Labour Billing Site", url: "/hr/labour-billing-site", description: "Consolidated Site NMR billing bills and approvals" },
      {
        key: "hr-attendance",
        title: "Attendance",
        url: "/hr/attendance",
        description: "Biometric punch imports, error punches, and overtime",
        subModules: [
          { key: "hr-attendance:daily_summary", title: "Daily Attendance", url: "/hr/attendance?tab=daily_summary", description: "Daily attendance summary" },
          { key: "hr-attendance:error_punches", title: "Error Punches", url: "/hr/attendance/error/punches", description: "Unmatched biometric punches" },
          { key: "hr-attendance:attendance_calendar", title: "Attendance Calendar", url: "/hr/attendance?tab=attendance_calendar", description: "Monthly attendance calendar" },
          { key: "hr-attendance:working_calendar", title: "Working Calendar", url: "/hr/attendance?tab=working_calendar", description: "Working days & holidays setup" },
        ],
      },
      {
        key: "hr-face-attendance",
        title: "Face Attendance",
        url: "/hr/face-attendance",
        description: "Camera biometric registration and kiosk logs",
        subModules: [
          { key: "hr-face-attendance:kiosk", title: "Face Attendance", url: "/hr/face-attendance?tab=kiosk", description: "Face attendance kiosk" },
          { key: "hr-face-attendance:register", title: "Face Registration", url: "/hr/face-attendance?tab=register", description: "Register employee faces" },
          { key: "hr-face-attendance:logs", title: "Punch Log", url: "/hr/face-attendance?tab=logs", description: "Face punch logs" },
        ],
      },
      {
        key: "hr-approvals",
        title: "Leave & Permissions",
        url: "/hr/approvals",
        description: "Leave requests, on-duty approvals, and OT authorizations",
        subModules: [
          { key: "hr-approvals:approvals", title: "Permission Approval", url: "/hr/approvals?tab=approvals", description: "Leave, permission, on-duty & punches" },
          { key: "hr-approvals:reactivations", title: "Reactivation Approvals", url: "/hr/approvals?tab=reactivations", description: "Inactive employee reactivations" },
          { key: "hr-approvals:calendar", title: "Team Calendar", url: "/hr/approvals?tab=calendar", description: "Team leave calendar" },
          { key: "hr-approvals:holidays", title: "Holidays Calendar", url: "/hr/approvals?tab=holidays", description: "Company holidays calendar" },
        ],
      },
      {
        key: "hr-payroll",
        title: "Payroll",
        url: "/hr/payroll",
        description: "Salary computations, deductions, advances, and payslips",
        subModules: [
          { key: "hr-payroll:vme_employees", title: "VME Employees", url: "/hr/payroll?tab=vme_employees", description: "Staff & management payroll" },
          { key: "hr-payroll:rathinam_employees", title: "Blue Collar Employees", url: "/hr/payroll?tab=rathinam_employees", description: "Blue collar payroll" },
          { key: "hr-payroll:loan_master", title: "Loan Master", url: "/hr/payroll?tab=loan_master", description: "Employee advances & loans" },
          { key: "hr-payroll:audit_logs", title: "Audit & History", url: "/hr/payroll?tab=audit_logs", description: "Payroll audit logs" },
        ],
      },
      {
        key: "hr-reports",
        title: "Reports & Analytics",
        url: "/hr/reports",
        description: "Attendance registers, muster rolls, and statutory summaries",
        subModules: [
          { key: "hr-reports:attendance", title: "Attendance Reports", url: "/hr/reports?tab=attendance", description: "Attendance analytics & exports" },
          { key: "hr-reports:leave", title: "Leave Reports", url: "/hr/reports?tab=leave", description: "Leave summary reports" },
          { key: "hr-reports:payroll", title: "Payroll Reports", url: "/hr/reports?tab=payroll", description: "Payroll & statutory reports" },
        ],
      },
    ],
  },
  {
    id: "administration",
    title: "Administration",
    description: "Portal user accounts, system security, and role permissions",
    iconName: "ShieldCheck",
    modules: [
      { key: "admin-user-management", title: "User Management", url: "/admin/users", description: "Manage ERP logins, passwords, and assigned base roles" },
      { key: "admin-roles-permissions", title: "Roles & Permissions", url: "/admin/roles-permissions", description: "Granular per-user module and sub-module access control" },
      { key: "admin-company-settings", title: "Company Settings", url: "/admin/company_settings", description: "Company profile, logo, GSTIN, factory address and document branding" },
    ],
  },
  {
    id: "self_service",
    title: "Employee Self-Service",
    description: "Employee personal dashboard, leave applications, and punch logs",
    iconName: "IdCard",
    modules: [
      { key: "me-dashboard", title: "My Dashboard", url: "/me/dashboard", description: "Personal attendance summary and company notices" },
      { key: "me-attendance", title: "My Attendance", url: "/me/attendance", description: "Personal monthly punch records and work hours" },
      {
        key: "me-face-attendance",
        title: "Face Attendance",
        url: "/me/face-attendance",
        description: "Clock in and out using mobile / kiosk face recognition",
        subModules: [
          { key: "me-face-attendance:kiosk", title: "Face Attendance", url: "/me/face-attendance?tab=kiosk", description: "Face attendance kiosk" },
          { key: "me-face-attendance:logs", title: "Punch Log", url: "/me/face-attendance?tab=logs", description: "Personal face punch logs" },
        ],
      },
      { key: "me-leave", title: "My Leaves", url: "/me/leave", description: "Submit leave requests and permission slips" },
      { key: "me-payroll", title: "My Payroll", url: "/me/payroll", description: "View monthly payslips and active advance loans" },
      { key: "me-settings", title: "Settings", url: "/me/settings", description: "Password changes and profile preferences" },
    ],
  },
];

// Helper mapping to find category for any module key
export const MODULE_KEY_TO_CATEGORY: Record<string, string> = {};
export const ALL_MODULE_KEYS: string[] = [];
export const PARENT_TO_SUB_MODULES: Record<string, SubModuleItem[]> = {};
export const SUB_TO_PARENT_MODULE: Record<string, string> = {};

for (const cat of ERP_MODULE_STRUCTURE) {
  for (const mod of cat.modules) {
    MODULE_KEY_TO_CATEGORY[mod.key] = cat.id;
    ALL_MODULE_KEYS.push(mod.key);
    if (mod.subModules && mod.subModules.length > 0) {
      PARENT_TO_SUB_MODULES[mod.key] = mod.subModules;
      for (const sub of mod.subModules) {
        MODULE_KEY_TO_CATEGORY[sub.key] = cat.id;
        ALL_MODULE_KEYS.push(sub.key);
        SUB_TO_PARENT_MODULE[sub.key] = mod.key;
      }
    }
  }
}

/**
 * Returns default set of module keys granted to a given role
 */
export function getDefaultKeysForRole(role: Role | null): Set<string> {
  if (!role) return new Set();
  
  const granted = new Set<string>();

  // Admin and Management get everything except employee self-service by default
  if (role === "Admin" || role === "Management") {
    for (const key of ALL_MODULE_KEYS) {
      if (!key.startsWith("me-")) {
        granted.add(key);
      }
    }
    if (role === "Admin") {
      granted.add("admin-roles-permissions");
      granted.add("admin-user-management");
      granted.add("admin-company-settings");
    }
    // For every granted parent module, automatically include its sub-modules by default
  for (const key of Array.from(granted)) {
    const subs = PARENT_TO_SUB_MODULES[key];
    if (subs && subs.length > 0) {
      for (const sub of subs) {
        granted.add(sub.key);
      }
    }
  }

  return granted;
  }

  // Employee role gets ESS modules
  if (role === "Employee") {
    granted.add("me-dashboard");
    granted.add("me-attendance");
    granted.add("me-face-attendance");
    granted.add("me-leave");
    granted.add("me-payroll");
    granted.add("me-settings");
    // For every granted parent module, automatically include its sub-modules by default
  for (const key of Array.from(granted)) {
    const subs = PARENT_TO_SUB_MODULES[key];
    if (subs && subs.length > 0) {
      for (const sub of subs) {
        granted.add(sub.key);
      }
    }
  }

  return granted;
  }

  // Role -> Complete functional module categories granted by default
  const ROLE_FULL_CATEGORIES: Record<string, string[]> = {
    "Planning Team": ["planning_costing"],
    "Design Team": ["design"],
    "Production Team": ["production"],
    "QC Team": [], // QC Team gets qc from MODULE_ACCESS
    "Store Team": ["inventory_logistics"],
    "Billing Team": ["billing"],
    "Accounts": ["accounts_finance"],
    "Sales": ["sales_commercial"],
    "Site Engineer": ["site_daily"],
    "HR Admin": ["hr"],
  };

  const fullCats = ROLE_FULL_CATEGORIES[role];
  if (fullCats) {
    for (const catId of fullCats) {
      const cat = ERP_MODULE_STRUCTURE.find((c) => c.id === catId);
      if (cat) {
        for (const mod of cat.modules) {
          granted.add(mod.key);
        }
      }
    }
  }

  // Also include any shared or cross-department modules defined in MODULE_ACCESS (valid structure keys only)
  for (const [key, roles] of Object.entries(MODULE_ACCESS)) {
    if (roles?.includes(role) && ALL_MODULE_KEYS.includes(key)) {
      granted.add(key);
    }
  }

  // For every granted parent module, automatically include its sub-modules by default
  for (const key of Array.from(granted)) {
    const subs = PARENT_TO_SUB_MODULES[key];
    if (subs && subs.length > 0) {
      for (const sub of subs) {
        granted.add(sub.key);
      }
    }
  }

  return granted;
}

export const LOCAL_STORAGE_KEY_PREFIX = "erp_custom_permissions_";

/**
 * Normalizes an employee code to all its lookup representations:
 * e.g. "1" -> ["1", "00001"], "00001" -> ["00001", "1"].
 */
export function getEmpCodeVariants(empCode: string): string[] {
  const clean = (empCode || "").trim().toUpperCase();
  if (!clean) return [];
  const unpadded = !isNaN(Number(clean)) ? String(parseInt(clean, 10)) : clean;
  const padded = !isNaN(Number(clean)) ? String(parseInt(clean, 10)).padStart(5, "0") : clean;
  return Array.from(new Set([clean, unpadded, padded])).filter(Boolean);
}

function isUuid(val: string | null | undefined): val is string {
  return Boolean(val && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val.trim()));
}

/** Adds all sub-keys of a module that was granted without any specific sub-key. */
export function withSubModules(keys: Iterable<string>): Set<string> {
  const granted = new Set<string>(keys);
  for (const [parentKey, subs] of Object.entries(PARENT_TO_SUB_MODULES)) {
    if (granted.has(parentKey) && !subs.some((s) => granted.has(s.key))) {
      for (const s of subs) granted.add(s.key);
    }
  }
  return granted;
}

/**
 * Fetches granted module keys for a user / emp_code.
 * Checks Supabase user_module_permissions table.
 */
export async function fetchUserModulePermissions(
  empCode: string,
  userId?: string | null
): Promise<{
  hasCustom: boolean;
  grantedKeys: Set<string>;
}> {
  const codeVariants = getEmpCodeVariants(empCode);
  const rawId = (userId || "").trim();
  const cleanId = isUuid(rawId) ? rawId : "";

  if (codeVariants.length === 0 && !cleanId) {
    return { hasCustom: false, grantedKeys: new Set() };
  }

  if (EXPRESS_AUTH) {
    const rows = (await fetchPermissionRows()).filter(
      (row) => (cleanId && row.user_id === cleanId) || codeVariants.includes(row.emp_code.trim().toUpperCase()),
    );
    return {
      hasCustom: rows.length > 0,
      grantedKeys: withSubModules(rows.filter((row) => row.is_granted).map((row) => row.module_key)),
    };
  }

  // 1. Try Supabase
  try {
    let query = (supabase as any)
      .from("user_module_permissions")
      .select("module_key, is_granted");

    if (cleanId && codeVariants.length > 0) {
      const orClauses = [
        `user_id.eq.${cleanId}`,
        ...codeVariants.map((c) => `emp_code.eq.${c}`),
      ];
      query = query.or(orClauses.join(","));
    } else if (cleanId) {
      query = query.eq("user_id", cleanId);
    } else {
      query = query.in("emp_code", codeVariants);
    }

    const { data, error } = await query;

    if (!error) {
      if (Array.isArray(data) && data.length > 0) {
        return {
          hasCustom: true,
          grantedKeys: withSubModules(data.filter((row: any) => row.is_granted).map((row: any) => row.module_key)),
        };
      } else {
        return { hasCustom: false, grantedKeys: new Set() };
      }
    }
  } catch (err) {
    console.warn("fetchUserModulePermissions DB lookup failed:", err);
  }

  return { hasCustom: false, grantedKeys: new Set() };

  return { hasCustom: false, grantedKeys: new Set() };
}

/**
 * Saves/upserts custom permissions for a user.
 */
export async function saveUserModulePermissions({
  empCode,
  userId,
  grantedKeys,
  grantedBy,
}: {
  empCode: string;
  userId?: string | null;
  grantedKeys: string[];
  grantedBy?: string;
}): Promise<{ success: boolean; error?: string }> {
  const codeVariants = getEmpCodeVariants(empCode);
  const rawId = (userId || "").trim();
  const cleanId = isUuid(rawId) ? rawId : "";
  const canonicalCode = codeVariants[0]
    ? (!isNaN(Number(codeVariants[0])) ? String(parseInt(codeVariants[0], 10)).padStart(5, "0") : codeVariants[0])
    : (cleanId || "");

  if (!canonicalCode && !cleanId) {
    return { success: false, error: "Missing employee code or user ID" };
  }

  if (EXPRESS_AUTH) {
    try {
      await savePermissions({ userId: cleanId || null, empCode: empCode.trim() || null, modules: grantedKeys });
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err.message };
    }
  }

  const now = new Date().toISOString();

  // Save directly to Supabase
  try {
    // Delete existing rows for this user / emp_code variants
    let delQuery = (supabase as any).from("user_module_permissions").delete();
    if (cleanId && codeVariants.length > 0) {
      const orClauses = [
        `user_id.eq.${cleanId}`,
        ...codeVariants.map((c) => `emp_code.eq.${c}`),
      ];
      delQuery = delQuery.or(orClauses.join(","));
    } else if (cleanId) {
      delQuery = delQuery.eq("user_id", cleanId);
    } else {
      delQuery = delQuery.in("emp_code", codeVariants);
    }
    const { error: delErr } = await delQuery;
    if (delErr) {
      return { success: false, error: delErr.message };
    }

    // Prepare rows for all granted keys
    if (grantedKeys.length > 0) {
      const rows = grantedKeys.map((key) => ({
        emp_code: canonicalCode,
        user_id: cleanId || null,
        module_key: key,
        is_granted: true,
        granted_by: grantedBy || "Admin",
        updated_at: now,
      }));

      const { error: insErr } = await (supabase as any)
        .from("user_module_permissions")
        .insert(rows);

      if (insErr) {
        console.error("user_module_permissions insert error:", insErr.message);
        return { success: false, error: insErr.message };
      }
    }

    return { success: true };
  } catch (err: any) {
    console.error("saveUserModulePermissions DB upsert error:", err);
    return { success: false, error: err.message };
  }
}

/**
 * Clears custom overrides for a user so they revert to role defaults.
 */
export async function resetUserToRoleDefaults(
  empCode: string,
  userId?: string | null
): Promise<{ success: boolean }> {
  const codeVariants = getEmpCodeVariants(empCode);
  const rawId = (userId || "").trim();
  const cleanId = isUuid(rawId) ? rawId : "";

  if (EXPRESS_AUTH) {
    await savePermissions({ userId: cleanId || null, empCode: empCode.trim() || null, modules: null });
    return { success: true };
  }

  try {
    let delQuery = (supabase as any).from("user_module_permissions").delete();
    if (cleanId && codeVariants.length > 0) {
      const orClauses = [
        `user_id.eq.${cleanId}`,
        ...codeVariants.map((c) => `emp_code.eq.${c}`),
      ];
      delQuery = delQuery.or(orClauses.join(","));
    } else if (cleanId) {
      delQuery = delQuery.eq("user_id", cleanId);
    } else if (codeVariants.length > 0) {
      delQuery = delQuery.in("emp_code", codeVariants);
    }
    await delQuery;
  } catch (err) {
    console.warn("resetUserToRoleDefaults DB delete error:", err);
  }

  return { success: true };
}
