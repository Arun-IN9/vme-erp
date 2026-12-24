export interface TourStepConfig {
  element: string;
  title: string;
  description: string;
  side?: "top" | "bottom" | "left" | "right";
  align?: "start" | "center" | "end";
  actionText?: string;
}

export interface PageTour {
  pageTitle: string;
  tourId: string;
  steps: TourStepConfig[];
}

export const HR_TOURS: Record<string, PageTour> = {
  // 1. HR Dashboard
  "hr-dashboard": {
    pageTitle: "HR Overview & Workforce Dashboard",
    tourId: "hr-dashboard",
    steps: [
      {
        element: '[data-tour="hr-stats-cards"], .grid:has(.stat-card), .grid:first-of-type',
        title: "Workforce & Attendance Metrics",
        description: "Get real-time insights on total active workforce, present personnel, biometric sync counts, and contractor labor deployed today.",
        side: "bottom",
        align: "start",
        actionText: "📊 View Metrics",
      },
      {
        element: '[data-tour="hr-area-filter"], select, [role="combobox"]',
        title: "Area & Department Filter",
        description: "Filter attendance and labor deployment by precast production yard, casting beds, batching plant, or corporate office.",
        side: "bottom",
        align: "start",
        actionText: "🏢 Select Location",
      },
      {
        element: '[data-tour="hr-search-personnel"], input[placeholder*="Search"]',
        title: "Quick Personnel Search",
        description: "Quickly locate any employee or contractor by typing their name, employee code, or designation.",
        side: "bottom",
        align: "start",
        actionText: "🔍 Type to search",
      },
      {
        element: '[data-tour="hr-refresh-btn"], button:has(svg.lucide-refresh-cw)',
        title: "Live Refresh & Biometric Sync",
        description: "Click to fetch the latest attendance punch logs from biometric face/fingerprint terminals across your facilities.",
        side: "bottom",
        align: "end",
        actionText: "🔄 Sync Real-Time",
      },
      {
        element: '[data-tour="hr-attendance-chart"], .recharts-responsive-container, canvas',
        title: "Attendance Trends & Analytics",
        description: "Visualize 30-day attendance patterns, peak check-in timings, and overtime trends to optimize production shifts.",
        side: "top",
        align: "center",
        actionText: "📈 Trend Analysis",
      },
    ],
  },

  // 2. Employees Directory
  "hr-employees": {
    pageTitle: "Employees Management & KYC",
    tourId: "hr-employees",
    steps: [
      {
        element: '[data-tour="add-employee-btn"], button:has(svg.lucide-plus), button:has(svg.lucide-user-plus)',
        title: "Onboard New Employee",
        description: "Click here to add an employee. Enter personal details, KYC (Aadhaar/PAN), emergency contacts, bank details, and face enrollment.",
        side: "bottom",
        align: "end",
        actionText: "➕ Add New Employee",
      },
      {
        element: '[data-tour="employee-search"], input[placeholder*="Search"]',
        title: "Filter by Name, Code or Department",
        description: "Search across hundreds of employees instantly using name, mobile, employee ID, or trade specialization.",
        side: "bottom",
        align: "start",
        actionText: "🔍 Search Workforce",
      },
      {
        element: '[data-tour="employee-tabs"], [role="tablist"]',
        title: "Directory Views",
        description: "Switch seamlessly between Active Employees, Pending Approvals, Inactive/Resigned Staff, and Contractor Roster.",
        side: "bottom",
        align: "start",
        actionText: "📂 Switch Views",
      },
      {
        element: '[data-tour="employee-export-btn"], button:has(svg.lucide-download), button:has(svg.lucide-file-text)',
        title: "Export & Import Roster",
        description: "Download complete employee master register in Excel/CSV format or bulk-import employee profiles from spreadsheet.",
        side: "bottom",
        align: "end",
        actionText: "📥 Excel Export",
      },
      {
        element: '[data-tour="employee-table"], table, [role="table"], .divide-y',
        title: "Employee Profiles & Actions",
        description: "Click any row to open the full profile, assign salary master grade, edit job roles, register face biometrics, or generate ID cards.",
        side: "top",
        align: "center",
        actionText: "👤 View Full Profile",
      },
    ],
  },

  // 3. Attendance Tracking
  "hr-attendance": {
    pageTitle: "Daily Attendance & Biometric Punches",
    tourId: "hr-attendance",
    steps: [
      {
        element: '[data-tour="attendance-date-picker"], input[type="date"], button:has(svg.lucide-calendar)',
        title: "Select Attendance Date / Period",
        description: "Choose the target date or date range to inspect attendance logs, shift hours, and overtime records.",
        side: "bottom",
        align: "start",
        actionText: "📅 Select Date",
      },
      {
        element: '[data-tour="attendance-sync-btn"], button:has(svg.lucide-refresh-cw)',
        title: "Sync Biometric Devices",
        description: "Fetch raw punch-in and punch-out events directly from face recognition kiosks and RFID gate readers.",
        side: "bottom",
        align: "end",
        actionText: "🔄 Pull Device Punches",
      },
      {
        element: '[data-tour="manual-punch-btn"], button:has(svg.lucide-plus), [data-tour="add-punch"]',
        title: "Manual Punch / Regularization",
        description: "Manually log official outdoor duty, field visits, or adjust a missed punch with supervisor approval remarks.",
        side: "bottom",
        align: "end",
        actionText: "✍️ Add Manual Punch",
      },
      {
        element: '[data-tour="attendance-summary-cards"], .grid:has(.stat-card), .grid:first-of-type',
        title: "Daily Attendance Breakdown",
        description: "Instant breakdown of On-Time arrivals, Late marks, Early departures, Half-days, and Absenteeism.",
        side: "bottom",
        align: "start",
        actionText: "⏱️ Shift Summary",
      },
      {
        element: '[data-tour="attendance-table"], table, [role="table"]',
        title: "Detailed Punch Timeline",
        description: "Review first-in, last-out, total working duration, lunch break deductions, and overtime (OT) hours per employee.",
        side: "top",
        align: "center",
        actionText: "📋 Review Punches",
      },
    ],
  },

  // 4. Attendance Error Punches
  "hr-error-punches": {
    pageTitle: "Resolve Attendance Anomalies & Missed Punches",
    tourId: "hr-error-punches",
    steps: [
      {
        element: '[data-tour="error-filter"], select, [role="combobox"]',
        title: "Filter Punch Discrepancies",
        description: "Isolate single punches (In without Out, or Out without In), invalid timestamps, or duplicate scan records.",
        side: "bottom",
        align: "start",
        actionText: "🔍 Filter Discrepancies",
      },
      {
        element: '[data-tour="error-table"], table, [role="table"]',
        title: "Inspect Mismatched Records",
        description: "Review the affected employee code, timestamp of recorded punch, and terminal location.",
        side: "top",
        align: "center",
        actionText: "⚠️ Identify Anomaly",
      },
      {
        element: '[data-tour="resolve-punch-btn"], table button, [data-tour="action-btn"]',
        title: "Regularize & Approve Record",
        description: "Click to append the corresponding In/Out time, input supervisor justification, and restore the shift status to valid.",
        side: "left",
        align: "center",
        actionText: "✅ Regularize Punch",
      },
    ],
  },

  // 5. Payroll Management
  "hr-payroll": {
    pageTitle: "Payroll Processing & Salary Disbursement",
    tourId: "hr-payroll",
    steps: [
      {
        element: '[data-tour="payroll-month-selector"], input[type="month"], select, [role="combobox"]',
        title: "Select Salary Month & Year",
        description: "Select the payroll wage cycle (e.g., October 2026) to process earnings and statutory deductions.",
        side: "bottom",
        align: "start",
        actionText: "🗓️ Pick Wage Month",
      },
      {
        element: '[data-tour="generate-payroll-btn"], button:has(svg.lucide-calculator), button:has(svg.lucide-play), [data-tour="process-batch"]',
        title: "Calculate & Process Payroll Batch",
        description: "Compute wages automatically based on finalized attendance, approved overtime, statutory PF/ESI, and salary advances.",
        side: "bottom",
        align: "end",
        actionText: "⚡ Calculate Salaries",
      },
      {
        element: '[data-tour="payroll-summary-cards"], .grid:has(.stat-card), .grid:first-of-type',
        title: "Gross vs Net Payout Summary",
        description: "Review total Gross Pay, Statutory EPF/ESI contributions, Professional Tax, and Total Net Bank Payout.",
        side: "bottom",
        align: "start",
        actionText: "💰 Audit Totals",
      },
      {
        element: '[data-tour="payroll-export-btn"], button:has(svg.lucide-download), button:has(svg.lucide-file-text)',
        title: "Bank Disbursement & Payslip Export",
        description: "Download the Bank NEFT/RTGS salary transfer file and bulk generate digital PDF salary slips for all staff.",
        side: "bottom",
        align: "end",
        actionText: "📄 Export Payslips",
      },
      {
        element: '[data-tour="finalize-payroll-btn"], button:has(svg.lucide-lock), button:has(svg.lucide-check-circle)',
        title: "Lock & Finalize Salary Batch",
        description: "Freeze the payroll cycle to prevent modifications and sync ledger entries with the Accounts module.",
        side: "bottom",
        align: "end",
        actionText: "🔒 Lock Wage Cycle",
      },
    ],
  },

  // 6. Salary Master
  "hr-salary-master": {
    pageTitle: "Salary Grade Templates & CTC Structures",
    tourId: "hr-salary-master",
    steps: [
      {
        element: '[data-tour="add-salary-template-btn"], button:has(svg.lucide-plus)',
        title: "Create New Salary Structure",
        description: "Define a wage template for specific grades (e.g. Plant Engineer, Quality Inspector, Welder, Casting Foreman).",
        side: "bottom",
        align: "end",
        actionText: "➕ Create Grade Template",
      },
      {
        element: '[data-tour="earnings-section"], .card:has(h3), [data-tour="earnings"]',
        title: "Earnings Components",
        description: "Configure formula rules for Basic Pay, House Rent Allowance (HRA), Conveyance, and Production Incentives.",
        side: "right",
        align: "start",
        actionText: "💵 Configure Earnings",
      },
      {
        element: '[data-tour="deductions-section"], [data-tour="deductions"]',
        title: "Statutory & Voluntary Deductions",
        description: "Set rules for Employee Provident Fund (12% EPF), ESIC (0.75%), Professional Tax slabs, and Welfare Fund.",
        side: "left",
        align: "start",
        actionText: "🛡️ Statutory Rules",
      },
      {
        element: '[data-tour="salary-table"], table, [role="table"]',
        title: "Designation & CTC Mapping",
        description: "Audit how salary templates are mapped to employee designations and preview monthly vs annual CTC.",
        side: "top",
        align: "center",
        actionText: "📊 Audit Pay Slabs",
      },
    ],
  },

  // 7. Approvals Hub
  "hr-approvals": {
    pageTitle: "Approvals Hub: Leaves, Advances & Overtime",
    tourId: "hr-approvals",
    steps: [
      {
        element: '[data-tour="approvals-tabs"], [role="tablist"]',
        title: "Approval Workflow Categories",
        description: "Switch between Leave Requests (Casual/Sick/Earned), Salary Advance Loans, and Overtime Authorizations.",
        side: "bottom",
        align: "start",
        actionText: "📂 Switch Categories",
      },
      {
        element: '[data-tour="approvals-pending-badge"], .badge, [data-tour="pending-count"]',
        title: "Pending Action Counter",
        description: "Shows how many requests are awaiting your review before shift rosters or payroll locks.",
        side: "bottom",
        align: "start",
        actionText: "⏳ Review Backlog",
      },
      {
        element: '[data-tour="approval-action-btn"], table button:has(svg.lucide-check), [data-tour="approve-btn"]',
        title: "1-Click Approve / Reject",
        description: "Review employee leave balance or advance amount, add optional comments, and instantly Approve or Reject.",
        side: "left",
        align: "center",
        actionText: "✅ Approve Request",
      },
    ],
  },

  // 8. Subcontractors & Labor Agencies
  "hr-subcontractors": {
    pageTitle: "Subcontractors & Outsourced Labor Roster",
    tourId: "hr-subcontractors",
    steps: [
      {
        element: '[data-tour="add-subcontractor-btn"], button:has(svg.lucide-plus)',
        title: "Register Labor Contractor Agency",
        description: "Onboard new labor contractors with GSTIN, agency contract agreement, trade skills, and billing rate terms.",
        side: "bottom",
        align: "end",
        actionText: "➕ Add Contractor Agency",
      },
      {
        element: '[data-tour="contractor-search"], input[placeholder*="Search"]',
        title: "Search by Agency or Trade",
        description: "Filter contractors supplying rebar tying gangs, shuttering carpenters, mould makers, or crane riggers.",
        side: "bottom",
        align: "start",
        actionText: "🔍 Find Contractor",
      },
      {
        element: '[data-tour="contractor-table"], table, [role="table"]',
        title: "Labor Strength & Deployments",
        description: "Track deployed headcount across casting bays, verify active badges, and view cumulative monthly billing.",
        side: "top",
        align: "center",
        actionText: "👷 Manage Deployment",
      },
    ],
  },

  // 9. NMR Daily Labour
  "hr-nmr": {
    pageTitle: "Non-Muster Roll (NMR) Daily Gang Attendance",
    tourId: "hr-nmr",
    steps: [
      {
        element: '[data-tour="nmr-date-site"], input[type="date"], select, [role="combobox"]',
        title: "Select Shift Date & Project Location",
        description: "Choose the factory shift or erection site where daily NMR labor gangs were deployed.",
        side: "bottom",
        align: "start",
        actionText: "📍 Set Date & Site",
      },
      {
        element: '[data-tour="add-nmr-entry-btn"], button:has(svg.lucide-plus)',
        title: "Log Daily Gang Strength",
        description: "Record headcounts for masons, bar benders, helpers, and overtime hours under specific site supervisors.",
        side: "bottom",
        align: "end",
        actionText: "✍️ Log Gang Entry",
      },
      {
        element: '[data-tour="nmr-summary-cards"], .grid:has(.stat-card), .grid:first-of-type',
        title: "NMR Headcount & Shift Hours",
        description: "Review aggregate mandays and direct labor cost to track against the production budget.",
        side: "bottom",
        align: "start",
        actionText: "⏱️ Audit Mandays",
      },
    ],
  },

  // 10. Departments & Designations
  "hr-departments": {
    pageTitle: "Departments & Organizational Hierarchy",
    tourId: "hr-departments",
    steps: [
      {
        element: '[data-tour="add-department-btn"], button:has(svg.lucide-plus)',
        title: "Create Department / Section",
        description: "Set up organizational divisions: Batching Plant, Precast Yard, Quality Control, Dispatch, or Design.",
        side: "bottom",
        align: "end",
        actionText: "➕ Add Department",
      },
      {
        element: '[data-tour="dept-list"], .space-y-4, .grid, table',
        title: "Designations & Reporting Lines",
        description: "Map job designations, assign department heads (HODs), and define approval hierarchy trees.",
        side: "top",
        align: "start",
        actionText: "🏢 Department Tree",
      },
    ],
  },

  // 11. HR Reports & Statutory Compliance
  "hr-reports": {
    pageTitle: "HR Statutory Reports & Analytics",
    tourId: "hr-reports",
    steps: [
      {
        element: '[data-tour="report-type-selector"], select, [role="combobox"], [role="tablist"]',
        title: "Select Report Type",
        description: "Choose from Monthly Muster Roll (Form 25), PF ECR Challan, ESIC Monthly Return, Wage Slips, or Overtime Register.",
        side: "bottom",
        align: "start",
        actionText: "📑 Pick Report Type",
      },
      {
        element: '[data-tour="report-date-range"], input[type="date"], input[type="month"]',
        title: "Set Reporting Period",
        description: "Select the wage cycle month, financial quarter, or fiscal year for statutory compliance generation.",
        side: "bottom",
        align: "start",
        actionText: "📅 Choose Period",
      },
      {
        element: '[data-tour="generate-report-btn"], button:has(svg.lucide-file-text), button:has(svg.lucide-download)',
        title: "Generate & Export Report",
        description: "Click to generate compliant reports formatted for government portals, labor inspectors, or internal audits.",
        side: "bottom",
        align: "end",
        actionText: "📥 Generate & Download",
      },
    ],
  },

  // 12. Face Attendance Kiosk
  "hr-face-attendance": {
    pageTitle: "Face Recognition Attendance Terminal",
    tourId: "hr-face-attendance",
    steps: [
      {
        element: '[data-tour="kiosk-camera"], video, [data-tour="webcam-box"], .aspect-video',
        title: "Real-Time Face Scanner",
        description: "Point the camera at employees entering or leaving. Face verification triggers instantly within 400 milliseconds.",
        side: "bottom",
        align: "center",
        actionText: "📷 Camera Scanner",
      },
      {
        element: '[data-tour="kiosk-status"], [data-tour="terminal-status"], .badge',
        title: "Device Status & Biometric AI Model",
        description: "Monitors online terminal connectivity and neural model readiness for anti-spoofing face recognition.",
        side: "bottom",
        align: "start",
        actionText: "🟢 Terminal Status",
      },
    ],
  },

  // 13. Labour Cost Sheet
  "hr-cost-sheet": {
    pageTitle: "Production Labour Costing & Variance",
    tourId: "hr-cost-sheet",
    steps: [
      {
        element: '[data-tour="cost-project-filter"], select, [role="combobox"]',
        title: "Filter by Project / Casting Bed",
        description: "Isolate labor expenditures against specific precast projects (e.g. Metro Viaduct, Stadium Bleachers, Precast Walls).",
        side: "bottom",
        align: "start",
        actionText: "🏗️ Select Project",
      },
      {
        element: '[data-tour="cost-summary"], .grid:has(.stat-card), .grid:first-of-type',
        title: "Direct vs Contractor Labor Cost",
        description: "Compare planned budget vs actual payroll expense to track manhour efficiency per cubic meter of concrete cast.",
        side: "bottom",
        align: "start",
        actionText: "💵 Audit Variance",
      },
    ],
  },

  // 14. Labour Billing
  "hr-labour-billing": {
    pageTitle: "Subcontractor Labour Billing & Invoices",
    tourId: "hr-labour-billing",
    steps: [
      {
        element: '[data-tour="billing-contractor-select"], select, [role="combobox"]',
        title: "Choose Contractor & Period",
        description: "Select the labor supplier and date range to consolidate verified mandays and piece-rate milestones.",
        side: "bottom",
        align: "start",
        actionText: "📋 Choose Contractor",
      },
      {
        element: '[data-tour="create-bill-btn"], button:has(svg.lucide-plus), [data-tour="generate-bill"]',
        title: "Generate Subcontractor Bill",
        description: "Create draft invoice with TDS deductions, retention money, and advance adjustments for accounting release.",
        side: "bottom",
        align: "end",
        actionText: "📄 Generate Bill",
      },
    ],
  },

  // 15. General Precast ERP Workspace Overview (Universal guide for all other pages)
  "general-erp": {
    pageTitle: "Precast ERP Interactive System Guide",
    tourId: "general-erp",
    steps: [
      {
        element: 'header, [data-sidebar="trigger"]',
        title: "Top Navigation Bar",
        description: "View current module title, toggle dark/light theme, review real-time notifications, access BIM models, and manage your profile.",
        side: "bottom",
        align: "start",
        actionText: "🧭 Top Navigation",
      },
      {
        element: 'aside, [data-sidebar="sidebar"], .sidebar',
        title: "Module Navigation Sidebar",
        description: "Navigate smoothly between Human Resources, Production Planning, Casting Beds, Quality Control, Billing, Inventory, and Sales.",
        side: "right",
        align: "start",
        actionText: "📂 Module Menu",
      },
      {
        element: 'main, [role="main"], .flex-1',
        title: "Active Workspace Area",
        description: "Your primary workspace hosting real-time tables, transactional forms, analytics charts, and report exports.",
        side: "top",
        align: "center",
        actionText: "💻 Workspace",
      },
    ],
  },
};

/**
 * Helper to identify which tour belongs to a given pathname
 */
export function getTourKeyFromPathname(pathname: string): string {
  const cleanPath = pathname.replace(/\/$/, "");
  
  if (cleanPath === "/hr" || cleanPath === "") return "hr-dashboard";
  if (cleanPath.startsWith("/hr/employees")) return "hr-employees";
  if (cleanPath.startsWith("/hr/attendance/error")) return "hr-error-punches";
  if (cleanPath.startsWith("/hr/attendance")) return "hr-attendance";
  if (cleanPath.startsWith("/hr/payroll")) return "hr-payroll";
  if (cleanPath.startsWith("/hr/salary-master")) return "hr-salary-master";
  if (cleanPath.startsWith("/hr/approvals")) return "hr-approvals";
  if (cleanPath.startsWith("/hr/sub-contractors") || cleanPath.startsWith("/hr/subcontractors")) return "hr-subcontractors";
  if (cleanPath.startsWith("/hr/nmr")) return "hr-nmr";
  if (cleanPath.startsWith("/hr/departments")) return "hr-departments";
  if (cleanPath.startsWith("/hr/reports")) return "hr-reports";
  if (cleanPath.startsWith("/hr/face-attendance")) return "hr-face-attendance";
  if (cleanPath.startsWith("/hr/cost-sheet")) return "hr-cost-sheet";
  if (cleanPath.startsWith("/hr/labour-billing")) return "hr-labour-billing";

  return "general-erp";
}
