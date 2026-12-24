import { supabase } from "@/integrations/supabase/client";
import { EXPRESS_AUTH } from "@/lib/auth-mode";

export type ContraType = "DEPOSIT" | "WITHDRAWAL" | "CASH_DEPOSIT" | "CASH_WITHDRAWAL";

export type DepositMode = 
  | "CASH" 
  | "CHEQUE" 
  | "ELECTRONIC" // NEFT / RTGS / IMPS
  | "DEMAND_DRAFT" 
  | "CHALLAN";

export type WithdrawalMode = 
  | "ATM" 
  | "CHEQUE" 
  | "DEMAND_DRAFT" // DD Issue
  | "CASH_COUNTER" 
  | "BANK_TRANSFER" // Internal electronic transfer
  | "OTHER";

export interface CashDenomination {
  note: number;
  count: number;
}

export interface AuditTrailEntry {
  timestamp: string;
  action: string;
  user?: string;
  details?: string;
}

export interface ContraVoucher {
  id: string;
  contra_no: string; // Auto-generated & immutable
  contra_type: ContraType;
  transaction_date: string;
  value_date: string;
  amount: number;

  // Common Meta
  remarks?: string;
  attachment_url?: string;
  attachment_name?: string;
  status: "Pending" | "Confirmed" | "Cancelled";
  cost_centre_id?: string;
  cost_centre_name?: string;

  // Double-Entry Accounting Ledgers
  ledger_debit?: string;
  ledger_credit?: string;
  cash_ledger_id?: string;
  cash_ledger_name?: string;
  audit_trail?: AuditTrailEntry[];

  // ==========================================
  // DEPOSIT COMMON & MODE SPECIFIC FIELDS
  // ==========================================
  deposit_mode?: DepositMode;
  deposited_by?: string; // Deposited By (person name)
  deposit_ref_no?: string; // Reference / Receipt Number

  // Deposit Destination Bank (Existing configured account auto-fill)
  destination_bank_id?: string;
  destination_bank_name?: string;
  destination_account_no?: string;
  destination_account_holder?: string;
  destination_ifsc?: string;
  destination_branch?: string;

  // Mode 1: Cash Deposit & Challan
  deposit_slip_no?: string; // Cash deposit slip / challan number
  deposit_channel?: "COUNTER" | "CDM"; // Counter or cash deposit machine
  deposit_branch?: string; // Bank branch where cash deposited
  depositor_name?: string; // Depositor's name
  depositor_phone?: string;
  purpose?: string; // Purpose of deposit
  cash_denominations?: CashDenomination[];

  // Mode 2: Cheque Deposit
  cheque_no?: string;
  cheque_date?: string;
  drawer_name?: string;
  drawer_bank?: string;
  drawer_branch?: string;
  realization_date?: string;
  cheque_status?: "Deposited" | "Pending" | "Cleared" | "Bounced" | "Issued" | "Cancelled";

  // Mode 3: Electronic (NEFT / RTGS / IMPS) & Demand Draft
  transfer_mode?: "NEFT" | "RTGS" | "IMPS";
  utr_no?: string; // UTR / transaction reference number
  remitter_name?: string;
  remitter_bank?: string;
  remitter_account_no?: string;
  remitter_ifsc?: string;
  bank_charges?: number;

  // Mode 4: Demand Draft (DD) Deposit / Issue
  dd_no?: string;
  dd_date?: string;
  dd_issuing_bank?: string;
  dd_issuing_branch?: string;
  dd_payable_at?: string;
  dd_beneficiary?: string;
  payee_name?: string; // Payee / Beneficiary Name

  // ==========================================
  // WITHDRAWAL COMMON & MODE SPECIFIC FIELDS
  // ==========================================
  withdrawal_mode?: WithdrawalMode;
  withdrawn_by?: string; // Withdrawn By (person name)
  withdrawal_ref_no?: string;

  // Withdrawal Source Bank (Existing configured account auto-fill)
  source_bank_id?: string;
  source_bank_name?: string;
  source_account_no?: string;
  source_account_holder?: string;
  source_ifsc?: string;
  source_branch?: string;

  // Mode 1: ATM
  atm_txn_ref?: string; // ATM transaction ID / RRN
  withdrawal_date?: string;
  atm_location?: string;
  terminal_id?: string;
  card_last_four?: string;

  // Mode 2: Cheque Withdrawal
  cheque_type?: "SELF" | "BEARER" | "ORDER";

  // Mode 3: Cash Counter
  counter_slip_no?: string; // Withdrawal slip / token number
  recipient_name?: string;
  authorized_person?: string;
  bank_ref_no?: string;

  // Mode 4: Bank Transfer (Internal)
  beneficiary_name?: string;
  beneficiary_account_no?: string;
  beneficiary_ifsc?: string;

  // Mode 5: Other
  mode_description?: string;

  // System timestamps
  created_by?: string;
  created_at: string;
  updated_by?: string;
  updated_at?: string;
}

export const LOCAL_CONTRA_VOUCHERS_KEY = "vme_contra_vouchers_cache_v2";

export function getContraPersonName(c: ContraVoucher): string {
  if (c.contra_type === "DEPOSIT" || c.contra_type === "CASH_DEPOSIT") {
    return c.deposited_by || c.depositor_name || c.drawer_name || c.remitter_name || c.payee_name || "—";
  }
  return (
    c.withdrawn_by ||
    c.recipient_name ||
    c.authorized_person ||
    c.payee_name ||
    c.beneficiary_name ||
    c.dd_beneficiary ||
    (c.audit_trail && c.audit_trail.length > 0 ? c.audit_trail[0].user || "" : "") ||
    "—"
  );
}

export function generateNextContraNo(type: "DEPOSIT" | "WITHDRAWAL" | "CASH_DEPOSIT" | "CASH_WITHDRAWAL", existingList: ContraVoucher[]): string {
  const isDeposit = type === "DEPOSIT" || type === "CASH_DEPOSIT";
  const prefix = isDeposit ? "CONTR-DEP" : "CONTR-WDL";
  
  const d = new Date();
  const yearMonth = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}`;
  
  // Find highest sequence for this month
  const matching = existingList.filter(v => v.contra_no && v.contra_no.startsWith(`${prefix}-${yearMonth}`));
  let maxSeq = 0;
  matching.forEach(v => {
    const parts = v.contra_no.split("-");
    const numPart = parseInt(parts[parts.length - 1], 10);
    if (!isNaN(numPart) && numPart > maxSeq) {
      maxSeq = numPart;
    }
  });

  const nextSeq = String(maxSeq + 1).padStart(4, "0");
  return `${prefix}-${yearMonth}-${nextSeq}`;
}

const CONTRA_SUPABASE_COLUMNS = new Set([
  "id", "contra_no", "contra_type", "transaction_date", "value_date", "amount",
  "depositor_name", "depositor_phone", "destination_bank_id", "destination_bank_name",
  "destination_account_no", "destination_ifsc", "destination_branch", "deposit_ref_no",
  "cash_denominations", "deposit_mode", "deposit_channel", "deposit_slip_no",
  "realization_date", "cheque_status", "drawer_name", "drawer_bank", "drawer_branch",
  "remitter_name", "remitter_bank", "remitter_account_no", "remitter_ifsc", "utr_no",
  "dd_payable_at", "dd_issuing_bank", "withdrawal_method", "cheque_type", "source_bank_id",
  "source_bank_name", "source_account_no", "source_ifsc", "cheque_no", "cheque_date",
  "payee_name", "atm_txn_ref", "card_last_four", "atm_location", "terminal_id", "dd_no",
  "dd_date", "dd_beneficiary", "bank_charges", "counter_slip_no", "authorized_person",
  "id_proof_details", "recipient_name", "beneficiary_name", "beneficiary_account_no",
  "beneficiary_ifsc", "mode_description", "transfer_mode", "transfer_ref_no",
  "ledger_debit", "ledger_credit", "cash_ledger_id", "cash_ledger_name",
  "cost_centre_id", "cost_centre_name", "purpose",
  "remarks", "attachment_url", "attachment_name", "status", "audit_trail",
  "created_by", "created_at", "updated_by", "updated_at"
]);

export function toSupabaseContraPayload(voucher: Partial<ContraVoucher>): Record<string, any> {
  const payload: Record<string, any> = {};

  const mapped: Record<string, any> = {
    ...voucher,
    depositor_name: voucher.depositor_name || voucher.deposited_by || null,
    recipient_name: voucher.recipient_name || voucher.withdrawn_by || null,
    withdrawal_method: (voucher as any).withdrawal_method || voucher.withdrawal_mode || null,
    destination_branch: voucher.destination_branch || (voucher as any).deposit_branch || null,
    dd_issuing_bank: voucher.dd_issuing_bank || (voucher as any).dd_issuing_branch || null,
  };

  for (const key of Object.keys(mapped)) {
    if (CONTRA_SUPABASE_COLUMNS.has(key) && mapped[key] !== undefined) {
      payload[key] = mapped[key];
    }
  }

  return payload;
}

async function ensureContraAuth() {
  if (EXPRESS_AUTH) return; // no automatic login with a built-in password
  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) {
      await supabase.auth.signInWithPassword({
        email: "admin@precast.erp",
        password: "Precast@2026",
      });
    }
  } catch {}
}

export async function fetchContraVouchers(): Promise<ContraVoucher[]> {
  await ensureContraAuth();

  let dbList: ContraVoucher[] = [];
  try {
    const { data, error } = await (supabase as any)
      .from("contra_vouchers")
      .select("*")
      .order("transaction_date", { ascending: false });
    if (!error && Array.isArray(data)) {
      dbList = data.map((r: any) => ({
        ...r,
        withdrawal_mode: r.withdrawal_mode || r.withdrawal_method || undefined,
      }));
    } else if (error) {
      console.warn("Could not fetch contra vouchers from Supabase:", error);
    }
  } catch (err) {
    console.warn("Could not fetch contra vouchers from Supabase:", err);
  }

  return dbList.sort((a, b) => 
    new Date(b.transaction_date).getTime() - new Date(a.transaction_date).getTime()
  );
}

export async function saveContraVoucher(voucher: ContraVoucher): Promise<ContraVoucher> {
  await ensureContraAuth();

  const cleanVoucher = {
    ...voucher,
    updated_at: new Date().toISOString(),
  };

  const dbPayload = toSupabaseContraPayload(cleanVoucher);

  // 1. Save directly to Supabase Cloud Database (per user requirement: save only in database)
  const { error } = await (supabase as any)
    .from("contra_vouchers")
    .upsert(dbPayload, { onConflict: "id" });

  if (error) {
    console.error("Supabase contra voucher write error:", error);
    throw new Error(error.message || "Failed to save contra voucher to database");
  }

  // Clear legacy local cache so only DB is used
  if (typeof window !== "undefined") {
    try {
      localStorage.removeItem(LOCAL_CONTRA_VOUCHERS_KEY);
    } catch {}
  }

  return cleanVoucher;
}
