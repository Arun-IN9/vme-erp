// Bank Voucher and Bank Master Data Definitions, Types, and Configurations
import { supabase } from "@/integrations/supabase/client";

export type VoucherType = "RECEIPT" | "PAYMENT";
export type VoucherStatus = "Pending" | "Reconciled" | "Draft" | "Cancelled" | "Posted";
export type ReconciliationStatus = "Unreconciled" | "Reconciled" | "Exception";
export type BankAccountType = 
  | "Current Account" 
  | "Savings Account" 
  | "Overdraft Account (OD)" 
  | "Cash Credit Account (CC)" 
  | "Overdraft / CC" 
  | "Escrow / Project Account" 
  | "Fixed Deposit Account";

export interface BankAccount {
  id: string;
  bank_name: string;
  account_name: string;
  account_number: string;
  masked_account_number?: string;
  branch: string;
  ifsc: string;
  account_type: BankAccountType;
  opening_balance: number;
  opening_balance_date: string;
  ledger_account_id?: string;
  ledger_account_name?: string;
  status: "Active" | "Inactive";
  remarks?: string;
  created_at: string;
  updated_at: string;
}

export interface BankVoucher {
  id: string;
  voucher_no: string;
  voucher_type: VoucherType;
  transaction_date: string;
  valid_date: string;
  bank_account_id: string;
  bank_name: string;
  account_number?: string;
  party_id?: string;
  party_name: string;
  party_type?: "Customer" | "Vendor" | "Subcontractor" | "Employee" | "Transporter" | "Service Vendor" | "Other";
  amount: number;
  payment_mode: string;
  reference_no: string;
  cost_centre_id?: string;
  cost_centre_name?: string;
  project_id?: string;
  project_name?: string;
  payment_category?: string;
  payment_sub_type?: string;
  invoice_id?: string;
  invoice_reference?: string;
  purpose: string;
  accounting_ledger_id?: string;
  accounting_ledger_name?: string;
  status: VoucherStatus;
  reconciliation_status: ReconciliationStatus;
  bank_statement_date?: string;
  bank_statement_reference?: string;
  reconciled_date?: string;
  reconciled_by?: string;
  reconciled_notes?: string;
  approved_by?: string;
  approved_at?: string;
  approval_notes?: string;
  created_by?: string;
  created_at: string;
  updated_by?: string;
  updated_at?: string;
  posted_by?: string;
  posted_at?: string;
  cancelled_by?: string;
  cancelled_at?: string;
  cancellation_reason?: string;
}

// Payment Modes
export const PAYMENT_MODES = [
  "NEFT",
  "RTGS",
  "IMPS",
  "UPI",
  "Bank Transfer",
  "Cheque",
  "Demand Draft",
  "Cash Deposit",
  "ECS",
  "NACH",
  "Card",
  "Other"
] as const;

// 10 Main Payment Categories & Their Sub-Types
export const PAYMENT_CATEGORY_MAP: Record<string, string[]> = {
  "Vendor Payment": [
    "Raw Material Purchase",
    "Cement Purchase",
    "Steel Purchase",
    "Aggregate Purchase",
    "Sand Purchase",
    "Precast Material Purchase",
    "Hardware Purchase",
    "Electrical Material",
    "Plumbing Material",
    "Consumables",
    "Packing Material",
    "Plant & Machinery Purchase",
    "Spare Parts",
    "Other Vendor Purchase"
  ],
  "Transport Payment": [
    "Raw Material Transport",
    "Finished Product Transport",
    "Precast Element Transport",
    "Loading Charges",
    "Unloading Charges",
    "Crane / Vehicle Charges",
    "Local Transport",
    "Long Distance Transport",
    "Diesel / Fuel",
    "Other Transport Expense"
  ],
  "Service Vendor": [
    "Equipment Rental",
    "Machinery Maintenance",
    "Electrical Service",
    "Plumbing Service",
    "AMC",
    "IT Service",
    "Professional Service",
    "Consultancy",
    "Security Service",
    "Housekeeping",
    "Testing / Inspection",
    "Calibration",
    "Other Service"
  ],
  "Labour Payment": [
    "Contract Labour",
    "Subcontractor Labour",
    "Production Labour",
    "Loading Labour",
    "Unloading Labour",
    "Fabrication Labour",
    "Welding Labour",
    "Casting Labour",
    "Finishing Labour",
    "Other Labour"
  ],
  "Site Erection": [
    "Erection Labour",
    "Crane Charges",
    "Erection Contractor",
    "Site Labour",
    "Equipment Rental",
    "Site Transportation",
    "Accommodation",
    "Site Miscellaneous",
    "Other Erection Expense"
  ],
  "Staff Payment": [
    "Imprest Reimbursement",
    "Staff Reimbursement",
    "Imprest Advance",
    "Salary Advance",
    "Monthly Salary",
    "Staff Incentive",
    "Travel Reimbursement",
    "Other Staff Payment"
  ],
  "Staff Salary": [
    "Monthly Salary",
    "Salary Advance",
    "Incentive",
    "Bonus",
    "Arrears",
    "Reimbursement",
    "Other Staff Payment"
  ],
  "Blue Collar Employee Salary": [
    "Monthly Wages",
    "Overtime",
    "Attendance Payment",
    "Salary Advance",
    "Incentive",
    "Bonus",
    "Arrears",
    "Reimbursement",
    "Other Wage Payment"
  ],
  "Administrative Payment": [
    "Office Rent",
    "Electricity",
    "Internet",
    "Telephone",
    "Stationery",
    "Office Supplies",
    "Software Subscription",
    "Travel Expense",
    "Food / Refreshment",
    "Repairs & Maintenance",
    "Insurance",
    "Professional Fees",
    "Legal Fees",
    "Audit Fees",
    "Government Fees",
    "Registration Fees",
    "Office Maintenance",
    "Other Administrative Expense"
  ],
  "Financial Expense": [
    "Bank Charges",
    "Transaction Charges",
    "Interest Expense",
    "Loan Interest",
    "Processing Fees",
    "Finance Charges",
    "Payment Gateway Charges",
    "Penalty / Late Payment Charges",
    "Other Financial Expense"
  ],
  "Other Payment": [
    "Miscellaneous Expense",
    "Refund to Customer",
    "Security Deposit",
    "Advance Payment",
    "Employee Advance",
    "Other"
  ]
};

// Automatic Default Accounting Ledger mapping based on category + sub-type
export const LEDGER_ACCOUNT_MAPPING: Record<string, string> = {
  // Vendor Payment
  "Cement Purchase": "Raw Material – Cement",
  "Steel Purchase": "Raw Material – Reinforcement Steel",
  "Aggregate Purchase": "Raw Material – Aggregates",
  "Sand Purchase": "Raw Material – M-Sand / River Sand",
  "Raw Material Purchase": "Raw Material – General",
  "Precast Material Purchase": "Raw Material – Admixtures & Precast Materials",
  "Hardware Purchase": "Hardware & Embedment Items",
  "Electrical Material": "Electrical Materials",
  "Plumbing Material": "Plumbing Materials",
  "Consumables": "Factory Consumables & Shims",
  "Packing Material": "Packing & Shifting Material",
  "Plant & Machinery Purchase": "Capital Asset – Plant & Machinery",
  "Spare Parts": "Machinery Repairs & Spares",
  "Other Vendor Purchase": "Trade Payables – Vendors",

  // Transport Payment
  "Raw Material Transport": "Inward Freight & Logistics",
  "Finished Product Transport": "Finished Goods Transportation",
  "Precast Element Transport": "Precast Trailer Freight",
  "Loading Charges": "Loading & Shifting Charges",
  "Unloading Charges": "Unloading Charges",
  "Crane / Vehicle Charges": "Mobile Crane & Vehicle Hire",
  "Local Transport": "Local Cartage",
  "Long Distance Transport": "Highway Freight Logistics",
  "Diesel / Fuel": "Fuel & Diesel Expense",
  "Other Transport Expense": "Freight & Logistics Expense",

  // Service Vendor
  "Equipment Rental": "Equipment Hire Charges",
  "Machinery Maintenance": "Plant & Machinery Maintenance",
  "Electrical Service": "Electrical Maintenance",
  "Plumbing Service": "Plumbing & Piping Maintenance",
  "AMC": "Annual Maintenance Contracts (AMC)",
  "IT Service": "IT & Software Services",
  "Professional Service": "Professional & Advisory Fees",
  "Consultancy": "Engineering & Design Consultancy",
  "Security Service": "Factory Security Services",
  "Housekeeping": "Housekeeping & Sanitization",
  "Testing / Inspection": "Quality Testing & Third-Party QA",
  "Calibration": "Equipment Calibration Charges",
  "Other Service": "General Services Expense",

  // Labour Payment
  "Subcontractor Payment": "Subcontractor Piece-rate Labour",
  "Contract Labour": "Contract Labour Charges",
  "Subcontractor Labour": "Subcontractor Piece-rate Labour",
  "Production Labour": "Direct Casting Production Labour",
  "Loading Labour": "Yard Handling & Loading Labour",
  "Unloading Labour": "Site Unloading Labour",
  "Fabrication Labour": "Rebar Fabrication & Mould Labour",
  "Welding Labour": "Structural Welding Labour",
  "Casting Labour": "Concreting & Pouring Labour",
  "Finishing Labour": "Precast Element Finishing Labour",
  "Other Labour": "Direct Labour Expense",

  // Site Erection
  "Erection Labour": "Site Erection Labour",
  "Crane Charges": "Heavy Erection Crane Hire",
  "Erection Contractor": "Subcontractor – Site Erection",
  "Site Labour": "Site Support Labour",
  "Site Transportation": "Site Handling Transportation",
  "Accommodation": "Site Staff & Riggers Accommodation",
  "Site Miscellaneous": "Site Sundry Expenses",
  "Other Erection Expense": "Post-Production / Site Erection Cost",

  // Staff Payment
  "Imprest Reimbursement": "Staff Imprest & Expense Reimbursements",
  "Staff Reimbursement": "Employee Expense Reimbursements",
  "Imprest Advance": "Staff Imprest Advances",

  // Staff Salary
  "Monthly Salary": "Salaries & Allowances",
  "Salary Advance": "Staff Salary Advances",
  "Incentive": "Staff Performance Incentives",
  "Bonus": "Staff Bonus & Ex-gratia",
  "Arrears": "Salary Arrears",
  "Reimbursement": "Employee Expense Reimbursements",
  "Other Staff Payment": "Staff Welfare & Compensation",

  // Blue Collar Employee Salary
  "Monthly Wages": "Factory Blue Collar Wages",
  "Overtime": "Blue Collar Overtime Wages (OT)",
  "Attendance Payment": "NMR Attendance Wages",
  "Other Wage Payment": "Factory Direct Wages",

  // Administrative Payment
  "Office Rent": "Administrative – Office Rent",
  "Electricity": "Electricity & Power Charges",
  "Internet": "Internet & Communication",
  "Telephone": "Telephone & Mobile Expense",
  "Stationery": "Printing & Stationery",
  "Office Supplies": "Office Supplies & Pantry",
  "Software Subscription": "Software & Cloud Subscriptions",
  "Travel Expense": "Travelling & Conveyance",
  "Food / Refreshment": "Staff Refreshment & Food",
  "Repairs & Maintenance": "Office Repairs & Maintenance",
  "Insurance": "Insurance – Plant, Machinery & Transit",
  "Professional Fees": "Legal & Professional Charges",
  "Legal Fees": "Legal Expenses",
  "Audit Fees": "Audit & Compliance Fees",
  "Government Fees": "Statutory & Government Fees",
  "Registration Fees": "Tender & Registration Fees",
  "Office Maintenance": "Office Upkeep & Maintenance",
  "Other Administrative Expense": "Administrative Overheads",

  // Financial Expense
  "Bank Charges": "Bank Charges & Commission",
  "Transaction Charges": "Bank Transaction Charges",
  "Interest Expense": "Bank Interest & Finance Cost",
  "Loan Interest": "Term Loan / Working Capital Interest",
  "Processing Fees": "Bank Processing Fees",
  "Finance Charges": "Finance Charges",
  "Payment Gateway Charges": "Payment Gateway Charges",
  "Penalty / Late Payment Charges": "Interest & Penalties",
  "Other Financial Expense": "Financial Expenses",

  // Other Payment
  "Miscellaneous Expense": "Miscellaneous Expenses",
  "Refund to Customer": "Customer Refund / Advance Settlement",
  "Security Deposit": "Security Deposits Paid",
  "Advance Payment": "Vendor Advances Paid",
  "Employee Advance": "Employee Advances",
  "Other": "Sundry Payables"
};

// Storage keys
export const LOCAL_BANK_ACCOUNTS_KEY = "vme_bank_accounts_master_v1";
export const LOCAL_BANK_VOUCHERS_KEY = "vme_bank_vouchers_store_v1";

// Mask Account Number helper (e.g. "XXXXXXXX4589")
export function maskAccountNumber(accNo: string): string {
  if (!accNo) return "";
  const clean = accNo.trim();
  if (clean.length <= 4) return clean;
  const lastFour = clean.slice(-4);
  return `XXXX-XXXX-${lastFour}`;
}

// Generate Next Sequential Voucher Number (Strictly Yearly Sequence: BR-YYYY-000001, BP-YYYY-000001)
export function generateNextVoucherNo(
  type: VoucherType, 
  existingVouchers: BankVoucher[] = [], 
  explicitYear?: number | string
): string {
  const currentYear = explicitYear ? parseInt(String(explicitYear), 10) : new Date().getFullYear();
  const validYear = isNaN(currentYear) || currentYear < 2000 ? new Date().getFullYear() : currentYear;
  const prefix = type === "RECEIPT" ? `BR-${validYear}-` : `BP-${validYear}-`;
  
  let maxNum = 0;
  
  // Purge any residual local storage cache
  const allVouchers = [...existingVouchers];
  if (typeof window !== "undefined") {
    try {
      localStorage.removeItem(LOCAL_BANK_VOUCHERS_KEY);
      localStorage.removeItem(LOCAL_BANK_ACCOUNTS_KEY);
    } catch {}
  }

  allVouchers.forEach(v => {
    if (v && v.voucher_no && typeof v.voucher_no === "string" && v.voucher_no.startsWith(prefix)) {
      const numPart = parseInt(v.voucher_no.replace(prefix, ""), 10);
      if (!isNaN(numPart) && numPart > maxNum) {
        maxNum = numPart;
      }
    }
  });

  const nextSeq = String(maxNum + 1).padStart(6, "0");
  return `${prefix}${nextSeq}`;
}

// Async Database Voucher Number Resolver that queries Supabase table across the full calendar year
export async function fetchNextVoucherNoFromDb(
  type: VoucherType,
  existingVouchers: BankVoucher[] = [],
  explicitYear?: number | string
): Promise<string> {
  const currentYear = explicitYear ? parseInt(String(explicitYear), 10) : new Date().getFullYear();
  const validYear = isNaN(currentYear) || currentYear < 2000 ? new Date().getFullYear() : currentYear;
  const prefix = type === "RECEIPT" ? `BR-${validYear}-` : `BP-${validYear}-`;

  let maxNum = 0;

  // 1. Scan memory and local storage
  const localNumStr = generateNextVoucherNo(type, existingVouchers, validYear);
  const localNum = parseInt(localNumStr.replace(prefix, ""), 10);
  if (!isNaN(localNum) && localNum - 1 > maxNum) {
    maxNum = localNum - 1;
  }

  // 2. Query Supabase across the entire calendar year (bypassing any UI month filters)
  try {
    const { data } = await (supabase as any)
      .from("bank_vouchers")
      .select("voucher_no")
      .ilike("voucher_no", `${prefix}%`);
    if (Array.isArray(data)) {
      data.forEach((row: any) => {
        if (row?.voucher_no && typeof row.voucher_no === "string" && row.voucher_no.startsWith(prefix)) {
          const numPart = parseInt(row.voucher_no.replace(prefix, ""), 10);
          if (!isNaN(numPart) && numPart > maxNum) {
            maxNum = numPart;
          }
        }
      });
    }
  } catch (err) {
    console.warn("fetchNextVoucherNoFromDb check note:", err);
  }

  const nextSeq = String(maxNum + 1).padStart(6, "0");
  return `${prefix}${nextSeq}`;
}

// Sanitize Bank Account object for Supabase Database table
export function sanitizeBankAccountForDb(item: any): Partial<BankAccount> {
  return {
    id: String(item.id),
    bank_name: String(item.bank_name || ""),
    account_name: String(item.account_name || ""),
    account_number: String(item.account_number || ""),
    masked_account_number: item.masked_account_number || maskAccountNumber(item.account_number || ""),
    branch: String(item.branch || ""),
    ifsc: String(item.ifsc || "").toUpperCase(),
    account_type: item.account_type || "Current Account",
    opening_balance: Number(item.opening_balance) || 0,
    opening_balance_date: item.opening_balance_date || new Date().toISOString().split("T")[0],
    ledger_account_id: item.ledger_account_id || null,
    ledger_account_name: item.ledger_account_name || null,
    status: item.status === "Inactive" ? "Inactive" : "Active",
    remarks: item.remarks || null,
    created_at: item.created_at || new Date().toISOString(),
    updated_at: item.updated_at || new Date().toISOString()
  };
}

// Sanitize Bank Voucher object for Supabase Database table
export function sanitizeBankVoucherForDb(v: any): Record<string, any> {
  return {
    id: String(v.id),
    voucher_no: String(v.voucher_no || ""),
    voucher_type: v.voucher_type || "RECEIPT",
    transaction_date: v.transaction_date || new Date().toISOString().split("T")[0],
    valid_date: v.valid_date || v.transaction_date || new Date().toISOString().split("T")[0],
    bank_account_id: String(v.bank_account_id || ""),
    bank_name: String(v.bank_name || ""),
    account_number: v.account_number || null,
    party_id: v.party_id || null,
    party_name: String(v.party_name || ""),
    party_type: v.party_type || "Customer",
    amount: Number(v.amount) || 0,
    payment_mode: String(v.payment_mode || "Bank Transfer"),
    reference_no: v.reference_no || null,
    cost_centre_id: v.cost_centre_id || null,
    cost_centre_name: v.cost_centre_name || null,
    project_id: v.project_id || null,
    project_name: v.project_name || null,
    payment_category: v.payment_category || null,
    payment_sub_type: v.payment_sub_type || null,
    invoice_id: v.invoice_id || null,
    invoice_reference: v.invoice_reference || null,
    purpose: String(v.purpose || ""),
    accounting_ledger_id: v.accounting_ledger_id || null,
    accounting_ledger_name: v.accounting_ledger_name || null,
    status: v.status || "Pending",
    reconciliation_status: v.reconciliation_status || "Unreconciled",
    bank_statement_date: v.bank_statement_date || null,
    bank_statement_reference: v.bank_statement_reference || null,
    reconciled_date: v.reconciled_date || null,
    reconciled_by: v.reconciled_by || null,
    reconciled_notes: v.reconciled_notes || null,
    approved_by: v.approved_by || null,
    approved_at: v.approved_at || null,
    approval_notes: v.approval_notes || null,
    created_by: v.created_by || null,
    created_at: v.created_at || new Date().toISOString(),
    updated_by: v.updated_by || null,
    updated_at: v.updated_at || new Date().toISOString(),
    posted_by: v.posted_by || null,
    posted_at: v.posted_at || null,
    cancelled_by: v.cancelled_by || null,
    cancelled_at: v.cancelled_at || null,
    cancellation_reason: v.cancellation_reason || null
  };
}

// Format date into dd-MMM-yyyy (e.g. 28-Oct-2026)
export function formatDateDMY(dateStr?: string | null): string {
  if (!dateStr) return "—";
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const day = String(d.getDate()).padStart(2, '0');
    const month = months[d.getMonth()];
    const year = d.getFullYear();
    return `${day}-${month}-${year}`;
  } catch {
    return dateStr;
  }
}

// Return the accurate date when a voucher was reconciled
export function getReconciledClearanceDate(v?: BankVoucher | null): string {
  if (!v) return "";
  const isReconciled = v.status === "Reconciled" || v.status === "Posted" || v.reconciliation_status === "Reconciled";
  if (!isReconciled) {
    return v.bank_statement_date ? formatDateDMY(v.bank_statement_date) : "";
  }
  
  // 1. Explicit reconciliation timestamp/date
  if (v.reconciled_date) {
    return formatDateDMY(v.reconciled_date);
  }
  // 2. Explicit approval timestamp
  if (v.approved_at) {
    return formatDateDMY(v.approved_at);
  }
  // 3. User entered bank clearance date different from transaction date
  if (v.bank_statement_date && v.bank_statement_date !== v.transaction_date) {
    return formatDateDMY(v.bank_statement_date);
  }
  // 4. Fallback for reconciled entries to updated_at or created_at
  const fallback = v.updated_at || v.created_at;
  if (fallback) {
    return formatDateDMY(fallback);
  }
  return v.bank_statement_date ? formatDateDMY(v.bank_statement_date) : "—";
}

