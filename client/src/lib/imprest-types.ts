import { supabase } from "@/integrations/supabase/client";

export type ImprestPaymentMode = "UPI" | "NEFT" | "RTGS" | "CHEQUE" | "CASH";

export type ImprestStatus = "Pending" | "Settled";

export interface ImprestExpenseBill {
  id: string;
  imprest_id: string;
  bill_date: string;
  bill_no?: string;
  expense_head: string;
  description: string;
  amount: number;
  attachment_url?: string;
  created_at: string;
}

export interface StaffBankDetails {
  bank_name?: string;
  account_number?: string;
  branch?: string;
  ifsc_code?: string;
  upi_id?: string;
  pan_number?: string;
}

export interface StaffMember {
  id: string;
  emp_id: string;
  name: string;
  department?: string;
  designation?: string;
  phone?: string;
  mobile?: string;
  email?: string;
  location?: string;
  bank_name?: string;
  account_number?: string;
  branch?: string;
  ifsc_code?: string;
  upi_id?: string;
  pan_number?: string;
}

export interface ImprestRecord {
  id: string;
  imprest_no: string;
  transaction_date: string;

  // Staff details
  staff_id: string;
  staff_name: string;
  emp_code: string;
  department?: string;
  designation?: string;

  // Project / Work Order details
  project_id?: string;
  project_code?: string;
  project_name?: string;

  // Staff Bank / Payment Target Details
  staff_bank_name?: string;
  staff_account_no?: string;
  staff_ifsc?: string;
  staff_branch?: string;
  staff_upi_id?: string;
  staff_pan?: string;

  // Amount & Mode
  amount: number;
  amount_in_words?: string;
  outstanding_amount?: number;
  payment_mode: ImprestPaymentMode;

  // Real Expense Tracking (Submitted bills against this advance)
  expense_bills?: ImprestExpenseBill[];
  total_expensed?: number;
  remaining_amount?: number;

  // Company Bank (Source)
  company_bank_id?: string;
  company_bank_name?: string;
  company_account_no?: string;
  company_ifsc?: string;
  company_branch?: string;

  // Mode Specific Details
  reference_no?: string; // UPI Ref or NEFT/RTGS UTR
  utr_no?: string;
  cheque_no?: string;
  cheque_date?: string;
  cheque_type?: string;
  cheque_clearance_date?: string;
  cash_voucher_no?: string;
  handed_over_by?: string;
  handed_over_to?: string;
  bank_charges?: number;

  // Notes & Accounting
  purpose?: string;
  remarks?: string;
  cost_centre_id?: string;
  cost_centre_name?: string;
  status: ImprestStatus;
  settled_date?: string;
  settled_amount?: number;
  attachment_url?: string;
  attachment_name?: string;
  created_by?: string;
  created_at: string;
  updated_at?: string;
}

export const LOCAL_IMPREST_RECORDS_KEY = "vme_accounts_imprest_cache_v1";

export function generateNextImprestNo(existingList: ImprestRecord[]): string {
  const prefix = "IMP";
  const d = new Date();
  const yearMonth = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}`;

  const matching = existingList.filter(
    (v) => v.imprest_no && v.imprest_no.startsWith(`${prefix}-${yearMonth}`)
  );
  let maxSeq = 0;
  matching.forEach((v) => {
    const parts = v.imprest_no.split("-");
    const numPart = parseInt(parts[parts.length - 1], 10);
    if (!isNaN(numPart) && numPart > maxSeq) {
      maxSeq = numPart;
    }
  });

  const nextSeq = String(maxSeq + 1).padStart(4, "0");
  return `${prefix}-${yearMonth}-${nextSeq}`;
}

export function numberToWordsIndian(num: number): string {
  if (num === 0) return "Rupees Zero Only";
  const single = [
    "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten",
    "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen",
  ];
  const double = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

  const formatGroup = (n: number) => {
    let s = "";
    if (n >= 100) {
      s += single[Math.floor(n / 100)] + " Hundred ";
      n %= 100;
    }
    if (n >= 20) {
      s += double[Math.floor(n / 10)] + " ";
      n %= 10;
    }
    if (n > 0) {
      s += single[n] + " ";
    }
    return s.trim();
  };

  let word = "";
  let n = Math.floor(Math.abs(num));

  if (n >= 10000000) {
    word += formatGroup(Math.floor(n / 10000000)) + " Crore ";
    n %= 10000000;
  }
  if (n >= 100000) {
    word += formatGroup(Math.floor(n / 100000)) + " Lakh ";
    n %= 100000;
  }
  if (n >= 1000) {
    word += formatGroup(Math.floor(n / 1000)) + " Thousand ";
    n %= 1000;
  }
  if (n > 0) {
    word += formatGroup(n) + " ";
  }

  return ("Rupees " + word.trim() + " Only").replace(/\s+/g, " ");
}

export function formatINR(val: number | string | undefined | null): string {
  const num = typeof val === "number" ? val : parseFloat(String(val || 0));
  if (isNaN(num)) return "₹0.00";
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(num);
}

export function formatDateDMY(dateStr: string | undefined | null): string {
  if (!dateStr) return "—";
  try {
    const parts = dateStr.split("T")[0].split("-");
    if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
    return dateStr;
  } catch {
    return dateStr;
  }
}

export const EXPENSE_HEAD_OPTIONS = [
  "Site Travel & Conveyance",
  "Materials & Site Consumables",
  "Food & Mess Expenses",
  "Fuel (Crane / Vehicle / DG Set)",
  "Machinery / Equipment Rental",
  "Site Labour & Unloading",
  "Repairs & Maintenance",
  "Statutory / Site Permits / Testing",
  "Miscellaneous & Petty Cash",
];

export const INITIAL_DEMO_IMPREST_RECORDS: ImprestRecord[] = [
  {
    id: "imp-arun-001",
    imprest_no: "IMP-202611-0001",
    transaction_date: "2026-11-01",
    staff_id: "staff-arun",
    staff_name: "Arun Kumar",
    emp_code: "EMP-104",
    department: "Site Execution",
    designation: "Site Engineer",
    project_id: "PR-2024-001",
    project_code: "PR-2024-001",
    project_name: "Metro Depot Package 3",
    cost_centre_id: "PR-2024-001",
    cost_centre_name: "Metro Depot Package 3",
    company_bank_name: "State Bank of India (SBI)",
    payment_mode: "UPI",
    reference_no: "UPI9823419082",
    amount: 5000,
    amount_in_words: "Rupees Five Thousand Only",
    status: "Pending",
    purpose: "Site petty cash & consumables for Metro Depot foundation works",
    expense_bills: [
      {
        id: "bill-101",
        imprest_id: "imp-arun-001",
        bill_date: "2026-11-02",
        bill_no: "FUEL-449",
        expense_head: "Fuel (Crane / Vehicle / DG Set)",
        description: "Diesel for site Hydra crane",
        amount: 1500,
        created_at: "2026-11-02T10:30:00Z",
      },
      {
        id: "bill-102",
        imprest_id: "imp-arun-001",
        bill_date: "2026-11-03",
        bill_no: "MAT-882",
        expense_head: "Materials & Site Consumables",
        description: "Binding wires, safety gloves and marking chalks",
        amount: 800,
        created_at: "2026-11-03T15:20:00Z",
      },
    ],
    total_expensed: 2300,
    remaining_amount: 2700,
    outstanding_amount: 2700,
    settled_amount: 2300,
    created_at: "2026-11-01T09:00:00Z",
  },
  {
    id: "imp-arun-002",
    imprest_no: "IMP-202611-0002",
    transaction_date: "2026-11-02",
    staff_id: "staff-arun",
    staff_name: "Arun Kumar",
    emp_code: "EMP-104",
    department: "Site Execution",
    designation: "Site Engineer",
    project_id: "PR-2024-002",
    project_code: "PR-2024-002",
    project_name: "Water Tank & Sump Installation",
    cost_centre_id: "PR-2024-002",
    cost_centre_name: "Water Tank & Sump Installation",
    company_bank_name: "HDFC Bank",
    payment_mode: "NEFT",
    reference_no: "NEFT88392019",
    amount: 6000,
    amount_in_words: "Rupees Six Thousand Only",
    status: "Pending",
    purpose: "Sump excavation testing and site equipment transport",
    expense_bills: [
      {
        id: "bill-201",
        imprest_id: "imp-arun-002",
        bill_date: "2026-11-03",
        bill_no: "CRANE-01",
        expense_head: "Machinery / Equipment Rental",
        description: "Site crane operator emergency charges",
        amount: 3200,
        created_at: "2026-11-03T11:00:00Z",
      },
    ],
    total_expensed: 3200,
    remaining_amount: 2800,
    outstanding_amount: 2800,
    settled_amount: 3200,
    created_at: "2026-11-02T10:00:00Z",
  },
  {
    id: "imp-arun-003",
    imprest_no: "IMP-202611-0003",
    transaction_date: "2026-11-04",
    staff_id: "staff-arun",
    staff_name: "Arun Kumar",
    emp_code: "EMP-104",
    department: "Site Execution",
    designation: "Site Engineer",
    project_id: "PR-2024-003",
    project_code: "PR-2024-003",
    project_name: "Precast Stormwater Drain Line",
    cost_centre_id: "PR-2024-003",
    cost_centre_name: "Precast Stormwater Drain Line",
    company_bank_name: "State Bank of India (SBI)",
    payment_mode: "CASH",
    cash_voucher_no: "CV-2026-101",
    amount: 4000,
    amount_in_words: "Rupees Four Thousand Only",
    status: "Pending",
    purpose: "Drain trench alignment team mess and travel",
    expense_bills: [],
    total_expensed: 0,
    remaining_amount: 4000,
    outstanding_amount: 4000,
    settled_amount: 0,
    created_at: "2026-11-04T08:30:00Z",
  },
  {
    id: "imp-suresh-001",
    imprest_no: "IMP-202610-0012",
    transaction_date: "2026-10-28",
    staff_id: "staff-suresh",
    staff_name: "Suresh Babu",
    emp_code: "EMP-112",
    department: "Civil Works",
    designation: "Site Supervisor",
    project_id: "PR-2024-004",
    project_code: "PR-2024-004",
    project_name: "Commercial IT Park Tower B",
    cost_centre_id: "PR-2024-004",
    cost_centre_name: "Commercial IT Park Tower B",
    company_bank_name: "State Bank of India (SBI)",
    payment_mode: "NEFT",
    reference_no: "NEFT99201827",
    amount: 4500,
    amount_in_words: "Rupees Four Thousand Five Hundred Only",
    status: "Settled",
    purpose: "Soil investigation and survey camp travel",
    expense_bills: [
      {
        id: "bill-301",
        imprest_id: "imp-suresh-001",
        bill_date: "2026-10-29",
        bill_no: "HOTEL-55",
        expense_head: "Site Travel & Conveyance",
        description: "Site survey team travel tickets & room rent",
        amount: 4500,
        created_at: "2026-10-29T16:00:00Z",
      },
    ],
    total_expensed: 4500,
    remaining_amount: 0,
    outstanding_amount: 0,
    settled_amount: 4500,
    settled_date: "2026-10-30",
    created_at: "2026-10-28T11:00:00Z",
  },
];

export function calculateImprestTotals(record: ImprestRecord): {
  totalExpensed: number;
  remainingAmount: number;
  computedStatus: "Pending" | "Partially Expensed" | "Settled" | "Excess";
} {
  const bills = record.expense_bills || [];
  const totalExpensed = bills.reduce((sum, b) => sum + (Number(b.amount) || 0), 0);
  const given = Number(record.amount || 0);
  const remainingAmount = given - totalExpensed;

  let computedStatus: "Pending" | "Partially Expensed" | "Settled" | "Excess" = "Pending";
  if (record.status === "Settled" || (remainingAmount === 0 && totalExpensed > 0)) {
    computedStatus = "Settled";
  } else if (remainingAmount < 0) {
    computedStatus = "Excess";
  } else if (totalExpensed > 0 && remainingAmount > 0) {
    computedStatus = "Partially Expensed";
  } else {
    computedStatus = "Pending";
  }

  return { totalExpensed, remainingAmount, computedStatus };
}

/**
 * Helper to safely extract expense bills from row
 */
function parseExpenseBills(row: any): ImprestExpenseBill[] {
  if (Array.isArray(row.expense_bills)) {
    return row.expense_bills;
  }
  if (row.attachment_name && typeof row.attachment_name === "string") {
    try {
      const parsed = JSON.parse(row.attachment_name);
      if (Array.isArray(parsed)) return parsed;
      if (parsed && Array.isArray(parsed.bills)) return parsed.bills;
    } catch {}
  }
  return [];
}

/**
 * Fetches all imprest records directly from Supabase database.
 * No localStorage dependency.
 */
export async function fetchImprestRecords(): Promise<ImprestRecord[]> {
  const { data, error } = await (supabase as any)
    .from("accounts_imprest")
    .select("*")
    .order("transaction_date", { ascending: false });

  if (error) {
    console.error("Error fetching accounts_imprest from Supabase:", error);
    return [];
  }

  const list: ImprestRecord[] = (data || []).map((row: any) => {
    const bills = parseExpenseBills(row);
    const totalExpensed =
      bills.reduce((sum, b) => sum + (Number(b.amount) || 0), 0) ||
      Number(row.settled_amount || 0);
    const amount = Number(row.amount || 0);
    const remainingAmount = amount - totalExpensed;

    return {
      ...row,
      project_id: row.cost_centre_id || "NON_PROJECT",
      project_code: row.cost_centre_id || "NON_PROJECT",
      project_name: row.cost_centre_name || "Non-Project / General",
      expense_bills: bills,
      total_expensed: totalExpensed,
      remaining_amount: remainingAmount,
      outstanding_amount: Math.max(0, remainingAmount),
    };
  });

  return list.sort(
    (a, b) =>
      new Date(b.transaction_date).getTime() -
      new Date(a.transaction_date).getTime()
  );
}

/**
 * Saves or updates an imprest record directly in Supabase database.
 * Formats fields strictly matching the table schema.
 */
export async function saveImprestRecord(
  record: ImprestRecord
): Promise<ImprestRecord> {
  const { totalExpensed, remainingAmount, computedStatus } =
    calculateImprestTotals(record);

  // Preserve any file name if present
  let existingFileName = null;
  if (record.attachment_name && typeof record.attachment_name === "string") {
    if (
      !record.attachment_name.startsWith("{") &&
      !record.attachment_name.startsWith("[")
    ) {
      existingFileName = record.attachment_name;
    } else {
      try {
        const parsed = JSON.parse(record.attachment_name);
        if (parsed?.file) existingFileName = parsed.file;
      } catch {}
    }
  }

  const billsJson = JSON.stringify({
    bills: record.expense_bills || [],
    file: existingFileName,
  });

  const dbPayload = {
    id: record.id,
    imprest_no: record.imprest_no,
    transaction_date: record.transaction_date,
    staff_id: record.staff_id || null,
    staff_name: record.staff_name,
    emp_code: record.emp_code,
    department: record.department || null,
    designation: record.designation || null,
    staff_bank_name: record.staff_bank_name || null,
    staff_account_no: record.staff_account_no || null,
    staff_ifsc: record.staff_ifsc || null,
    staff_branch: record.staff_branch || null,
    staff_upi_id: record.staff_upi_id || null,
    staff_pan: record.staff_pan || null,
    amount: Number(record.amount || 0),
    amount_in_words:
      record.amount_in_words || numberToWordsIndian(record.amount || 0),
    payment_mode: record.payment_mode,
    company_bank_id: record.company_bank_id || null,
    company_bank_name: record.company_bank_name || null,
    company_account_no: record.company_account_no || null,
    company_ifsc: record.company_ifsc || null,
    company_branch: record.company_branch || null,
    reference_no: record.reference_no || null,
    utr_no: record.utr_no || null,
    cheque_no: record.cheque_no || null,
    cheque_date: record.cheque_date || null,
    cheque_type: record.cheque_type || null,
    cheque_clearance_date: record.cheque_clearance_date || null,
    cash_voucher_no: record.cash_voucher_no || null,
    handed_over_by: record.handed_over_by || null,
    handed_over_to: record.handed_over_to || null,
    bank_charges: Number(record.bank_charges || 0),
    purpose: record.purpose || null,
    remarks: record.remarks || null,
    cost_centre_id:
      record.project_code ||
      record.project_id ||
      record.cost_centre_id ||
      null,
    cost_centre_name:
      record.project_name ||
      record.cost_centre_name ||
      "Non-Project / General",
    status:
      record.status === "Settled" || computedStatus === "Settled"
        ? "Settled"
        : "Pending",
    settled_date: record.settled_date || null,
    settled_amount: totalExpensed,
    outstanding_amount: Math.max(0, remainingAmount),
    attachment_url: record.attachment_url || null,
    attachment_name: billsJson,
    created_by: record.created_by || null,
    updated_at: new Date().toISOString(),
  };

  const { error } = await (supabase as any)
    .from("accounts_imprest")
    .upsert(dbPayload, { onConflict: "id" });

  if (error) {
    console.error("Supabase accounts_imprest write error:", error);
    throw new Error(
      error.message || "Failed to save imprest voucher to database"
    );
  }

  // Clear legacy localStorage cache key if present
  if (typeof window !== "undefined") {
    try {
      localStorage.removeItem(LOCAL_IMPREST_RECORDS_KEY);
    } catch {}
  }

  return {
    ...record,
    total_expensed: totalExpensed,
    remaining_amount: remainingAmount,
    outstanding_amount: Math.max(0, remainingAmount),
    settled_amount: totalExpensed,
  };
}

export async function addExpenseBillToImprest(
  imprestId: string,
  billData: Omit<ImprestExpenseBill, "id" | "imprest_id" | "created_at">
): Promise<ImprestRecord | null> {
  const records = await fetchImprestRecords();
  const target = records.find(
    (r) => r.id === imprestId || r.imprest_no === imprestId
  );
  if (!target) return null;

  const newBill: ImprestExpenseBill = {
    ...billData,
    id: "bill-" + Date.now() + "-" + Math.random().toString(36).substring(2, 7),
    imprest_id: target.id,
    created_at: new Date().toISOString(),
  };

  const currentBills = target.expense_bills || [];
  const updatedBills = [...currentBills, newBill];

  const updated: ImprestRecord = {
    ...target,
    expense_bills: updatedBills,
  };

  return await saveImprestRecord(updated);
}

export async function removeExpenseBillFromImprest(
  imprestId: string,
  billId: string
): Promise<ImprestRecord | null> {
  const records = await fetchImprestRecords();
  const target = records.find(
    (r) => r.id === imprestId || r.imprest_no === imprestId
  );
  if (!target) return null;

  const currentBills = target.expense_bills || [];
  const updatedBills = currentBills.filter((b) => b.id !== billId);

  const updated: ImprestRecord = {
    ...target,
    expense_bills: updatedBills,
  };

  return await saveImprestRecord(updated);
}

export async function deleteImprestRecord(id: string): Promise<void> {
  const { error } = await (supabase as any)
    .from("accounts_imprest")
    .delete()
    .eq("id", id);

  if (error) {
    console.error("Supabase accounts_imprest delete error:", error);
    throw new Error(
      error.message || "Failed to delete record from database"
    );
  }

  if (typeof window !== "undefined") {
    try {
      localStorage.removeItem(LOCAL_IMPREST_RECORDS_KEY);
    } catch {}
  }
}
