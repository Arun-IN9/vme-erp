import { supabase } from "@/integrations/supabase/client";
import { matchesDepartment } from "@/lib/nmr-auth";

export interface NmrLabourBillItem {
  id: string;
  s_no: number;
  description: string; // e.g. "Sivanandham - Welder - 1000"
  uom: string;         // e.g. "Hrs", "Days", "Nos"
  qty: number;         // e.g. 6.6, 8.0
  rate: number;        // e.g. 125 (per hour salary)
  amount: number;      // qty * rate
  emp_code?: string;
  emp_name?: string;
  designation?: string;
  per_day_salary?: number;
  per_hour_salary?: number;
  labor_type?: string; // Display format: "Designation - Per Day Salary" e.g. "Welder - 1000"
  billed_dates?: string[]; // Specific dates covered by this labourer in this bill (YYYY-MM-DD)
  daily_hours?: Record<string, number>; // Specific hours worked per date e.g. {"2026-10-20": 8.0, ...}
  tds_amount?: number;
  other_deductions_amount?: number;
  net_payable?: number;
  department?: string;
  working_location?: string;
}

export interface NmrLabourDeductionAllocation {
  emp_code: string;
  emp_name: string;
  usage_units?: number; // e.g. meals consumed, unit counts
  amount: number;       // Individual deduction allocated to this labourer
}

export interface NmrOtherDeduction {
  id: string;
  reason: string;       // User entered note/reason e.g. "Food / Mess Charges", "Damaged Material", etc.
  total_amount: number; // e.g. 1000
  split_type: "usage" | "direct"; // "usage" (Auto-split by usage) or "direct" (Direct allocation)
  allocations: NmrLabourDeductionAllocation[];
}

export interface NmrLabourBill {
  id: string;
  bill_no: string;              // e.g. "VME/NMR/2627/00001"
  bill_date: string;            // "YYYY-MM-DD" or "DD-MM-YYYY"
  billing_period_start: string; // "YYYY-MM-DD"
  billing_period_end: string;   // "YYYY-MM-DD"
  department: string;           // "Maintenance", "Wall Panel", etc.
  working_location?: string;    // e.g. "KPR" for Site NMR bills
  work_order_id?: string;       // Linked Work Order UUID
  work_order_no: string;        // "WO/2026/042" or "101"
  contractor_id?: string;       // Linked Subcontractor UUID
  
  // Company details (To)
  company_name: string;
  company_address: string;
  company_gstin: string;

  // Subcontractor details (From)
  subcontractor_name: string;
  subcontractor_so: string;
  subcontractor_address: string;
  subcontractor_gstin: string;
  subcontractor_pan: string;

  // Items
  items: NmrLabourBillItem[];

  // Other Deductions
  other_deductions?: NmrOtherDeduction[];
  total_other_deductions?: number;

  // Totals & Deductions
  sub_total: number;
  total: number;
  tds_pct: number;         // 1 (%)
  tds_amount: number;      // -(sub_total * 0.01)
  retention_pct: number;   // e.g. 0 or 5 (%)
  retention_amount: number;// -(sub_total * (retention_pct / 100))
  round_off: number;       // e.g. 0.25 (can be + or -)
  grand_total: number;     // sub_total - tds - retention - other_deductions + round_off
  grand_total_words: string;
  net_payable_total?: number;

  status: "Draft" | "Pending HR Approval" | "Pending Accounts Approval" | "Approved" | "Rejected" | "Paid";
  
  // Audit Trail & Approvals
  created_by?: string;
  created_at?: string;
  updated_at?: string;
  hr_approved_at?: string;
  hr_approved_by?: string;
  accounts_approved_at?: string;
  accounts_approved_by?: string;
  rejected_at?: string;
  rejected_by?: string;
  rejection_reason?: string;
}

const LEGACY_STORAGE_KEY_V1 = "vme_nmr_labour_bills_records_v1";
const STORAGE_KEY = "vme_nmr_labour_bills_records_v2";

// Automatically purge legacy localstorage cache across all browsers and devices
if (typeof window !== "undefined") {
  try {
    localStorage.removeItem(LEGACY_STORAGE_KEY_V1);
    localStorage.removeItem("vme_nmr_labour_bills_records");
    localStorage.removeItem("nmr_labour_bills");
  } catch (e) {}
}

/**
 * Permanently delete and clear all NMR labour bills from Supabase and local cache
 */
export async function clearAllNmrLabourBills(): Promise<boolean> {
  if (typeof window !== "undefined") {
    try {
      localStorage.removeItem(LEGACY_STORAGE_KEY_V1);
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem("vme_nmr_labour_bills_records");
      localStorage.removeItem("nmr_labour_bills");
    } catch (e) {}
  }

  try {
    const { error: err1 } = await (supabase as any)
      .from("labour_bills_overall")
      .delete()
      .neq("id", "00000000-0000-0000-0000-000000000000");

    if (err1 && err1.code === "42P01") {
      await (supabase as any)
        .from("nmr_labour_bills")
        .delete()
        .neq("id", "00000000-0000-0000-0000-000000000000");
    }
  } catch (e) {
    console.error("[NMR Billing] Error clearing bills in Supabase:", e);
  }

  return true;
}

/**
 * Convert numbers to Indian Rupees in words
 */
export function numberToWordsINR(num: number): string {
  if (isNaN(num) || num === 0) return "Zero";

  const absoluteNum = Math.abs(Math.round(num));

  const a = [
    "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine",
    "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen",
    "Seventeen", "Eighteen", "Nineteen",
  ];
  const b = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

  function convertTwoDigits(n: number): string {
    if (n === 0) return "";
    if (n < 20) return a[n];
    const tens = b[Math.floor(n / 10)];
    const units = a[n % 10];
    return units ? `${tens} ${units}` : tens;
  }

  function convertThreeDigits(n: number): string {
    const hundreds = Math.floor(n / 100);
    const remainder = n % 100;
    let res = "";
    if (hundreds > 0) {
      res += `${a[hundreds]} Hundred`;
      if (remainder > 0) res += " and ";
    }
    if (remainder > 0) {
      res += convertTwoDigits(remainder);
    }
    return res;
  }

  const crore = Math.floor(absoluteNum / 10000000);
  let remainder = absoluteNum % 10000000;
  const lakh = Math.floor(remainder / 100000);
  remainder %= 100000;
  const thousand = Math.floor(remainder / 1000);
  remainder %= 1000;
  const rest = remainder;

  let words = "";
  if (crore > 0) words += `${convertThreeDigits(crore)} Crore `;
  if (lakh > 0) words += `${convertTwoDigits(lakh)} Lakh `;
  if (thousand > 0) words += `${convertTwoDigits(thousand)} Thousand `;
  if (rest > 0) words += `${convertThreeDigits(rest)}`;

  const finalStr = words.trim();
  return finalStr || "Zero";
}

/**
 * Generate sequential NMR bill number: VME/NMR/2627/00001
 */
export async function generateNextNmrBillNumber(): Promise<string> {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth() + 1; // 1-12
  
  // Financial Year e.g. 2026-2027 => 2627
  let startYearShort = year % 100;
  let endYearShort = (year + 1) % 100;
  if (month < 4) {
    startYearShort = (year - 1) % 100;
    endYearShort = year % 100;
  }
  const fyPrefix = `${String(startYearShort).padStart(2, "0")}${String(endYearShort).padStart(2, "0")}`;
  const pattern = new RegExp(`^VME/NMR/${fyPrefix}/(\\d{5})$`, "i");

  let maxSeq = 0;

  // 1. Check Supabase cloud records (global across all users/browsers)
  try {
    let { data, error } = await (supabase as any)
      .from("labour_bills_overall")
      .select("bill_no");

    if (error && error.code === "42P01") {
      const fallback = await (supabase as any)
        .from("nmr_labour_bills")
        .select("bill_no");
      data = fallback.data;
    }

    if (data && Array.isArray(data)) {
      data.forEach((row: any) => {
        const match = (row.bill_no || "").match(pattern);
        if (match && match[1]) {
          const seq = parseInt(match[1], 10);
          if (!isNaN(seq) && seq > maxSeq) {
            maxSeq = seq;
          }
        }
      });
    }
  } catch (e) {}

    const nextSeq = maxSeq + 1;
    return `VME/NMR/${fyPrefix}/${String(nextSeq).padStart(5, "0")}`;
}

/**
 * Normalize employee code for comparison
 */
export function normalizeEmpCode(clean?: string): string {
  if (!clean) return "";
  const s = String(clean).trim();
  if (!s) return "";
  return !isNaN(Number(s)) ? String(parseInt(s, 10)) : s.toUpperCase();
}

/**
 * Check if a bill is currently In Progress (Draft, Pending Approval)
 */
export function isBillStatusInProgress(status: string): boolean {
  return status === "Draft" || status === "Pending HR Approval" || status === "Pending Accounts Approval";
}

/**
 * Check if a bill is Completed (Approved, Paid)
 */
export function isBillStatusCompleted(status: string): boolean {
  return status === "Approved" || status === "Paid";
}

export interface LabourerDateBillingInfo {
  isBilled: boolean;
  billId?: string;
  billNo?: string;
  billStatus?: "In Progress" | "Completed";
  billStatusRaw?: string;
  billPeriod?: string;
  billDate?: string;
  periodStart?: string;
  periodEnd?: string;
  statusCategory?: "In Progress" | "Completed";
  hoursBilled?: number;
}

/**
 * Check whether a given employee code on a specific date is already covered by an existing bill.
 * Statuses "In Progress" (Draft / Pending Approval) and "Completed" (Approved / Paid) count as billed.
 * "Rejected" bills are ignored (unbilled).
 */
export function getLabourerDateBillingStatus(
  bills: NmrLabourBill[],
  empCode: string,
  dateStr: string
): LabourerDateBillingInfo {
  const norm = normalizeEmpCode(empCode);
  if (!norm || !dateStr) return { isBilled: false };

  for (const bill of bills) {
    if (bill.status === "Rejected") continue;

    // Check if labourer is in this bill's items
    const matchingItem = (bill.items || []).find((item) => {
      const itemCodeNorm = normalizeEmpCode(item.emp_code);
      if (itemCodeNorm && itemCodeNorm === norm) return true;
      // Also match description if it contains code
      if (item.description && item.description.includes(empCode)) return true;
      return false;
    });

    if (matchingItem) {
      // Check if specific billed_dates is recorded
      let dateMatches = false;
      if (matchingItem.billed_dates && Array.isArray(matchingItem.billed_dates) && matchingItem.billed_dates.length > 0) {
        dateMatches = matchingItem.billed_dates.includes(dateStr);
      } else {
        // Fallback to billing period range
        const start = bill.billing_period_start;
        const end = bill.billing_period_end;
        if (start && end && dateStr >= start && dateStr <= end) {
          dateMatches = true;
        }
      }

      if (dateMatches) {
        const isCompleted = isBillStatusCompleted(bill.status);
        const mappedStatus: "In Progress" | "Completed" = isCompleted ? "Completed" : "In Progress";
        return {
          isBilled: true,
          billId: bill.id,
          billNo: bill.bill_no,
          billStatus: mappedStatus,
          billStatusRaw: bill.status,
          statusCategory: mappedStatus,
          billPeriod: `${bill.billing_period_start} to ${bill.billing_period_end}`,
          periodStart: bill.billing_period_start,
          periodEnd: bill.billing_period_end,
          billDate: bill.bill_date,
          hoursBilled: matchingItem.qty,
        };
      }
    }
  }

  return { isBilled: false };
}

/**
 * Distribute a total deduction amount in proportion to usage units across labourers.
 * Exact rounding adjustment guarantees sum(allocations) === totalAmount strictly.
 */
export function calculateUsageDeductionSplits(
  totalAmount: number,
  labours: { emp_code: string; emp_name: string; usage_units?: number }[]
): NmrLabourDeductionAllocation[] {
  const roundedTotal = Math.max(0, Math.round(totalAmount));
  if (roundedTotal === 0 || labours.length === 0) {
    return labours.map((l) => ({ ...l, amount: 0 }));
  }

  const totalUnits = labours.reduce((acc, l) => acc + (Math.max(0, Number(l.usage_units) || 0)), 0);
  if (totalUnits === 0) {
    // If no units, split equally
    const baseShare = Math.floor(roundedTotal / labours.length);
    let remainder = roundedTotal - baseShare * labours.length;
    return labours.map((l, idx) => {
      const extra = idx < remainder ? 1 : 0;
      return { ...l, amount: baseShare + extra };
    });
  }

  // Calculate proportional share
  let runningSum = 0;
  let maxUnitIdx = 0;
  let maxUnits = -1;

  const results = labours.map((l, idx) => {
    const units = Math.max(0, Number(l.usage_units) || 0);
    if (units > maxUnits) {
      maxUnits = units;
      maxUnitIdx = idx;
    }
    const share = Math.round((units / totalUnits) * roundedTotal);
    runningSum += share;
    return { ...l, amount: share };
  });

  // Reconcile any rounding difference on the item with the highest usage
  const diff = roundedTotal - runningSum;
  if (diff !== 0 && results[maxUnitIdx]) {
    results[maxUnitIdx].amount = Math.max(0, results[maxUnitIdx].amount + diff);
  }

  return results;
}

/**
 * Helper to sanitize and map an NMR Labour Bill to Supabase table schema
 */
function mapBillToDatabasePayload(bill: NmrLabourBill): any {
  return {
    id: bill.id,
    bill_no: bill.bill_no,
    bill_date: bill.bill_date,
    billing_period_start: bill.billing_period_start,
    billing_period_end: bill.billing_period_end,
    department: bill.department,
    work_order_id: bill.work_order_id || null,
    work_order_no: bill.work_order_no,
    contractor_id: bill.contractor_id || null,
    company_name: bill.company_name,
    company_address: bill.company_address,
    company_gstin: bill.company_gstin,
    subcontractor_name: bill.subcontractor_name,
    subcontractor_so: bill.subcontractor_so,
    subcontractor_address: bill.subcontractor_address,
    subcontractor_gstin: bill.subcontractor_gstin,
    subcontractor_pan: bill.subcontractor_pan,
    items: typeof bill.items === "string" ? bill.items : JSON.stringify(bill.items || []),
    other_deductions: typeof bill.other_deductions === "string" ? bill.other_deductions : JSON.stringify(bill.other_deductions || []),
    total_other_deductions: bill.total_other_deductions || 0,
    sub_total: bill.sub_total || 0,
    total: bill.total || 0,
    tds_pct: bill.tds_pct ?? 1,
    tds_amount: bill.tds_amount || 0,
    retention_pct: bill.retention_pct || 0,
    retention_amount: bill.retention_amount || 0,
    round_off: bill.round_off || 0,
    grand_total: bill.grand_total || 0,
    grand_total_words: bill.grand_total_words || "",
    net_payable_total: bill.net_payable_total || bill.grand_total || 0,
    status: bill.status || "Draft",
    created_by: bill.created_by,
    created_at: bill.created_at || new Date().toISOString(),
    updated_at: bill.updated_at || new Date().toISOString(),
    hr_approved_at: bill.hr_approved_at,
    hr_approved_by: bill.hr_approved_by,
    accounts_approved_at: bill.accounts_approved_at,
    accounts_approved_by: bill.accounts_approved_by,
    rejected_at: bill.rejected_at,
    rejected_by: bill.rejected_by,
    rejection_reason: bill.rejection_reason,
  };
}

/**
 * Fetch all NMR labour bills (from Supabase cloud as single source of truth)
 */
export async function getNmrLabourBills(department?: string): Promise<NmrLabourBill[]> {
  try {
    let { data, error } = await (supabase as any)
      .from("labour_bills_overall")
      .select("*")
      .neq("department", "Labour Billing Rate")
      .order("created_at", { ascending: false });

    if (error && error.code === "42P01") {
      const fallback = await (supabase as any)
        .from("nmr_labour_bills")
        .select("*")
        .neq("department", "Labour Billing Rate")
        .order("created_at", { ascending: false });
      data = fallback.data;
      error = fallback.error;
    }

    if (!error && data !== null && Array.isArray(data)) {
      let bills: NmrLabourBill[] = data.map((d: any) => ({
        ...d,
        items: typeof d.items === "string" ? JSON.parse(d.items) : (Array.isArray(d.items) ? d.items : []),
        other_deductions: typeof d.other_deductions === "string"
          ? JSON.parse(d.other_deductions)
          : (Array.isArray(d.other_deductions) ? d.other_deductions : []),
      }));

      // NMR bills exclude piece-rate Labour Billing Rate bills
      bills = bills.filter((b) => b.department !== "Labour Billing Rate" && !(b.bill_no && b.bill_no.startsWith("VME/RATE/")));

      if (department && department.trim() && department !== "All") {
        bills = bills.filter((b) => matchesDepartment(b.department, department));
      }
      return bills;
    }
  } catch (e) {
    console.warn("[NMR Billing] Error querying Supabase labour_bills_overall:", e);
  }

  return [];
}

/**
 * Get a single bill by ID
 */
export async function getNmrLabourBillById(id: string): Promise<NmrLabourBill | null> {
  const all = await getNmrLabourBills();
  return all.find((b) => b.id === id || b.bill_no === id) || null;
}

/**
 * Save / Update an NMR Labour Bill
 */
export async function saveNmrLabourBill(bill: NmrLabourBill): Promise<NmrLabourBill> {
  const updatedBill: NmrLabourBill = {
    ...bill,
    updated_at: new Date().toISOString(),
  };

  // 1. Persist to Supabase (Single Source of Truth)
  try {
    const payload = mapBillToDatabasePayload(updatedBill);
    let { error } = await (supabase as any)
      .from("labour_bills_overall")
      .upsert(payload, { onConflict: "id" });

    if (error && error.code === "42P01") {
      const fallback = await (supabase as any)
        .from("nmr_labour_bills")
        .upsert(payload, { onConflict: "id" });
      error = fallback.error;
    }

    if (error) {
      console.error("[NMR Billing] Supabase upsert error:", error);
    }
  } catch (e) {
    console.error("[NMR Billing] Supabase error while saving bill:", e);
  }

  return updatedBill;
}

/**
 * HR Approval Action
 */
export async function approveNmrBillByHR(billId: string, approvedBy: string = "HR Admin"): Promise<NmrLabourBill | null> {
  const bill = await getNmrLabourBillById(billId);
  if (!bill) return null;

  bill.status = "Pending Accounts Approval";
  bill.hr_approved_at = new Date().toISOString();
  bill.hr_approved_by = approvedBy;
  bill.updated_at = new Date().toISOString();

  try {
    const { error: err1 } = await (supabase as any)
      .from("labour_bills_overall")
      .update({
        status: bill.status,
        hr_approved_at: bill.hr_approved_at,
        hr_approved_by: bill.hr_approved_by,
        updated_at: bill.updated_at,
      })
      .eq("id", bill.id);

    if (err1 && err1.code === "42P01") {
      await (supabase as any)
        .from("nmr_labour_bills")
        .update({
          status: bill.status,
          hr_approved_at: bill.hr_approved_at,
          hr_approved_by: bill.hr_approved_by,
          updated_at: bill.updated_at,
        })
        .eq("id", bill.id);
    }
  } catch (e) {
    console.error("[NMR Billing] Error updating HR approval in Supabase:", e);
  }

  return await saveNmrLabourBill(bill);
}

/**
 * Accounts Approval Action
 */
export async function approveNmrBillByAccounts(billId: string, approvedBy: string = "Accounts Admin"): Promise<NmrLabourBill | null> {
  const bill = await getNmrLabourBillById(billId);
  if (!bill) return null;

  bill.status = "Approved";
  bill.accounts_approved_at = new Date().toISOString();
  bill.accounts_approved_by = approvedBy;
  bill.updated_at = new Date().toISOString();

  try {
    const { error: err1 } = await (supabase as any)
      .from("labour_bills_overall")
      .update({
        status: bill.status,
        accounts_approved_at: bill.accounts_approved_at,
        accounts_approved_by: bill.accounts_approved_by,
        updated_at: bill.updated_at,
      })
      .eq("id", bill.id);

    if (err1 && err1.code === "42P01") {
      await (supabase as any)
        .from("nmr_labour_bills")
        .update({
          status: bill.status,
          accounts_approved_at: bill.accounts_approved_at,
          accounts_approved_by: bill.accounts_approved_by,
          updated_at: bill.updated_at,
        })
        .eq("id", bill.id);
    }
  } catch (e) {
    console.error("[NMR Billing] Error updating Accounts approval in Supabase:", e);
  }

  return await saveNmrLabourBill(bill);
}

/**
 * Rejection Action
 */
export async function rejectNmrBill(billId: string, reason: string, rejectedBy: string = "Approver"): Promise<NmrLabourBill | null> {
  const bill = await getNmrLabourBillById(billId);
  if (!bill) return null;

  bill.status = "Rejected";
  bill.rejected_at = new Date().toISOString();
  bill.rejected_by = rejectedBy;
  bill.rejection_reason = reason;
  bill.updated_at = new Date().toISOString();

  try {
    const { error: err1 } = await (supabase as any)
      .from("labour_bills_overall")
      .update({
        status: bill.status,
        rejected_at: bill.rejected_at,
        rejected_by: bill.rejected_by,
        rejection_reason: bill.rejection_reason,
        updated_at: bill.updated_at,
      })
      .eq("id", bill.id);

    if (err1 && err1.code === "42P01") {
      await (supabase as any)
        .from("nmr_labour_bills")
        .update({
          status: bill.status,
          rejected_at: bill.rejected_at,
          rejected_by: bill.rejected_by,
          rejection_reason: bill.rejection_reason,
          updated_at: bill.updated_at,
        })
        .eq("id", bill.id);
    }
  } catch (e) {
    console.error("[NMR Billing] Error updating rejection in Supabase:", e);
  }

  return await saveNmrLabourBill(bill);
}

/**
 * Delete a bill by ID
 */
export async function deleteNmrLabourBill(id: string): Promise<boolean> {
  try {
    const { error: delErr } = await (supabase as any).from("labour_bills_overall").delete().eq("id", id);
    if (delErr && delErr.code === "42P01") {
      await (supabase as any).from("nmr_labour_bills").delete().eq("id", id);
    }
  } catch (e) {
    console.error("[NMR Billing] Error deleting bill in Supabase:", e);
  }

  return true;
}
