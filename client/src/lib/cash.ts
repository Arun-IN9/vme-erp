// Cash Master & Cash Vouchers: types and database calls.
// All writes go through database functions (save_cash_box, save_cash_voucher, approve / reject / cancel),
// which check permissions, fiscal periods, cash balance and Income Tax cash limits.
import { supabase } from "@/integrations/supabase/client";

export type CashLocation = "Office" | "Factory" | "Store" | "Site" | "Other";
export const CASH_LOCATIONS: CashLocation[] = ["Office", "Factory", "Store", "Site", "Other"];

export type CashVoucherType = "RECEIPT" | "PAYMENT";
export type CashVoucherStatus = "Pending" | "Approved" | "Rejected" | "Cancelled";
export type CashPartyType = "Vendor" | "Subcontractor" | "Customer" | "Employee" | "Other";

export interface CashBox {
  id: string;
  name: string;
  location: CashLocation;
  custodian_user_id: string | null;
  custodian_name: string | null;
  cost_centre_id: string | null;
  cost_centre_name: string | null;
  cash_limit: number;
  status: "Active" | "Inactive";
  remarks: string | null;
  ledger_account_id: string;
  ledger_code: string;
  ledger_name: string;
  opening_balance: number;
  balance: number;
  pending_receipts: number;
  pending_payments: number;
  allowed_user_ids: string[];
  allowed_user_names: string[];
  can_post: boolean;
}

export interface CashUserOption {
  user_id: string;
  display_name: string | null;
  email: string;
  roles: string[] | null;
}

export interface CashVoucher {
  id: string;
  voucher_no: string;
  voucher_type: CashVoucherType;
  transaction_date: string;
  cash_box_id: string;
  party_type: CashPartyType;
  party_id: string | null;
  party_name: string | null;
  ledger_account_id: string;
  ledger_account_name: string | null;
  category: string | null;
  sub_type: string | null;
  amount: number;
  cost_centre_id: string | null;
  cost_centre_name: string | null;
  project_id: string | null;
  project_name: string | null;
  reference_no: string | null;
  narration: string | null;
  limit_warning: string | null;
  limit_reason: string | null;
  status: CashVoucherStatus;
  submitted_by: string | null;
  submitted_by_name: string | null;
  submitted_at: string;
  approved_by_name: string | null;
  approved_at: string | null;
  approval_notes: string | null;
  rejected_by_name: string | null;
  rejected_at: string | null;
  rejection_reason: string | null;
  cancelled_by_name: string | null;
  cancelled_at: string | null;
  cancel_reason: string | null;
}

export interface CashBookRow {
  sort_no: number;
  entry_date: string;
  entry_no: string | null;
  entry_type: string;
  particulars: string | null;
  narration: string | null;
  receipt: number | null;
  payment: number | null;
  balance: number;
}

/** Receipt categories (what the cash came in for). */
export const CASH_RECEIPT_CATEGORIES: Record<string, string[]> = {
  "Customer Receipt": ["Against Invoice", "Advance from Customer", "Retention Release", "Other Customer Receipt"],
  "Sale of Scrap / Material": ["Scrap Sale", "Material Sale", "Empty Bags / Drums"],
  "Staff Return": ["Imprest Return", "Advance Recovery", "Excess Payment Return"],
  "Refund / Recovery": ["Vendor Refund", "Deposit Refund", "Insurance Claim", "Other Recovery"],
  "Other Receipt": ["Miscellaneous Income", "Other"],
};

/** Payment categories shown for cash. Transport Payment uses the Rs 35,000 limit. */
export const CASH_PAYMENT_CATEGORIES: Record<string, string[]> = {
  "Vendor Payment": ["Hardware Purchase", "Consumables", "Electrical Material", "Plumbing Material", "Spare Parts", "Other Vendor Purchase"],
  "Transport Payment": ["Loading Charges", "Unloading Charges", "Local Transport", "Diesel / Fuel", "Crane / Vehicle Charges", "Other Transport Expense"],
  "Labour Payment": ["Loading Labour", "Unloading Labour", "Casual Labour", "Other Labour"],
  "Staff Payment": ["Staff Reimbursement", "Travel Reimbursement", "Salary Advance", "Other Staff Payment"],
  "Office & Factory Expense": ["Tea & Refreshments", "Printing & Stationery", "Postage & Courier", "Repairs & Maintenance", "Cleaning", "Pooja / Festival", "Other Expense"],
  "Site Expense": ["Site Miscellaneous", "Accommodation", "Food", "Other Site Expense"],
  "Other Payment": ["Other"],
};

/** Party types offered on each voucher type. */
export const RECEIPT_PARTY_TYPES: CashPartyType[] = ["Customer", "Employee", "Vendor", "Other"];
export const PAYMENT_PARTY_TYPES: CashPartyType[] = ["Vendor", "Subcontractor", "Employee", "Other"];

export const LIMIT_ERROR_PREFIX = "CASH_LIMIT|";

/** The database message, or the limit warning text when the voucher needs a reason. */
export function readCashError(err: any): { limitWarning?: string; message: string } {
  const msg: string = err?.message || String(err || "Something went wrong");
  const idx = msg.indexOf(LIMIT_ERROR_PREFIX);
  if (idx >= 0) {
    const raw = msg.slice(idx + LIMIT_ERROR_PREFIX.length).trim();
    const text = raw
      .replace(/\s*\(Income Tax section[^)]*\)/gi, "")
      .replace(/\s*An expense paid in cash above this limit may not be allowed as a deduction\./gi, "")
      .replace(/\s*Receiving this much in cash can attract a penalty equal to the amount\./gi, "")
      .trim();
    return { limitWarning: text, message: text };
  }
  return { message: msg };
}

export async function fetchCashBoxes(): Promise<CashBox[]> {
  const { data, error } = await (supabase as any).rpc("cash_box_summary");
  if (error) throw error;
  return ((data || []) as any[]).map((b) => ({
    ...b,
    cash_limit: Number(b.cash_limit || 0),
    opening_balance: Number(b.opening_balance || 0),
    balance: Number(b.balance || 0),
    pending_receipts: Number(b.pending_receipts || 0),
    pending_payments: Number(b.pending_payments || 0),
    allowed_user_ids: b.allowed_user_ids || [],
    allowed_user_names: b.allowed_user_names || [],
  }));
}

export async function fetchCashUserOptions(): Promise<CashUserOption[]> {
  const { data, error } = await (supabase as any).rpc("cash_user_options");
  if (error) throw error;
  return (data || []) as CashUserOption[];
}

export async function saveCashBox(payload: Record<string, unknown>) {
  const { data, error } = await (supabase as any).rpc("save_cash_box", { p: payload });
  if (error) throw error;
  return data;
}

export async function deleteCashBox(id: string) {
  const { error } = await (supabase as any).rpc("delete_cash_box", { p_id: id });
  if (error) throw error;
}

export async function fetchCashVouchers(filters: {
  type?: CashVoucherType;
  status?: string;
  boxId?: string;
  from?: string;
  to?: string;
}): Promise<CashVoucher[]> {
  let q = (supabase as any).from("cash_vouchers").select("*");
  if (filters.type) q = q.eq("voucher_type", filters.type);
  if (filters.status && filters.status !== "all") q = q.eq("status", filters.status);
  if (filters.boxId && filters.boxId !== "all") q = q.eq("cash_box_id", filters.boxId);
  if (filters.from) q = q.gte("transaction_date", filters.from);
  if (filters.to) q = q.lte("transaction_date", filters.to);
  const { data, error } = await q.order("transaction_date", { ascending: false }).order("created_at", { ascending: false }).limit(2000);
  if (error) throw error;
  return ((data || []) as any[]).map((v) => ({ ...v, amount: Number(v.amount || 0) }));
}

export async function saveCashVoucher(payload: Record<string, unknown>): Promise<CashVoucher> {
  const { data, error } = await (supabase as any).rpc("save_cash_voucher", { p: payload });
  if (error) throw error;
  return data as CashVoucher;
}

export async function approveCashVoucher(id: string, notes?: string) {
  const { error } = await (supabase as any).rpc("approve_cash_voucher", { p_id: id, p_notes: notes || null });
  if (error) throw error;
}

export async function rejectCashVoucher(id: string, reason: string) {
  const { error } = await (supabase as any).rpc("reject_cash_voucher", { p_id: id, p_reason: reason });
  if (error) throw error;
}

export async function cancelCashVoucher(id: string, reason: string) {
  const { error } = await (supabase as any).rpc("cancel_cash_voucher", { p_id: id, p_reason: reason });
  if (error) throw error;
}

export async function fetchCashBook(boxId: string, from: string, to: string): Promise<CashBookRow[]> {
  const { data, error } = await (supabase as any).rpc("cash_book", { p_box: boxId, p_from: from, p_to: to });
  if (error) throw error;
  return ((data || []) as any[]).map((r) => ({
    ...r,
    receipt: r.receipt === null ? null : Number(r.receipt),
    payment: r.payment === null ? null : Number(r.payment),
    balance: Number(r.balance || 0),
  }));
}

export const inr = (n: number) =>
  `₹ ${Number(n || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
