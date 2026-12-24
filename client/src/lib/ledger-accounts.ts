import { supabase } from "@/integrations/supabase/client";

export type AccountGroup = "Asset" | "Liability" | "Equity" | "Revenue" | "Expense";

/** Groups whose ledgers are created by Bank Master. */
export const BANK_MANAGED_SUB_GROUPS = ["Bank Accounts", "Bank OD A/c"];
/** Groups whose ledgers are created automatically for parties (vendors, customers, employees). */
export const PARTY_SUB_GROUPS = ["Sundry Creditors", "Sundry Debtors", "Employees"];

/** A standard account group (Bank Accounts, Sundry Creditors, Direct Expenses, ...). */
export interface AccountGroupRow {
  group_name: string;
  nature: AccountGroup;
  managed_by: "bank" | "party" | "cash" | null;
  sort_order: number;
  description?: string | null;
}

export interface LedgerAccount {
  id: string;
  account_code: string;
  account_name: string;
  /** Nature: Asset / Liability / Equity / Revenue / Expense (follows the group). */
  account_group: AccountGroup;
  /** The group, e.g. "Bank Accounts", "Sundry Creditors", "Indirect Expenses". */
  sub_group: string;
  account_type: "Debit" | "Credit";
  opening_balance: number;
  is_control_account: boolean;
  allow_manual_journal: boolean;
  is_active: boolean;
  /** Linked to a Bank Master record (edit from Bank Master). */
  is_bank_managed?: boolean;
  linked_bank_id?: string;
  linked_bank_name?: string;
  /** Linked to a Cash Master box (edit from Cash Master). */
  is_cash_managed?: boolean;
  linked_cash_box_name?: string;
  /** Vendor / Subcontractor / Customer / Employee ledger created from vouchers. */
  party_type?: string | null;
  is_party_ledger?: boolean;
  created_at?: string;
  updated_at?: string;
  [key: string]: any;
}

export function natureToDrCr(nature: AccountGroup): "Debit" | "Credit" {
  return nature === "Asset" || nature === "Expense" ? "Debit" : "Credit";
}

const CODE_PREFIX: Record<AccountGroup, string> = {
  Asset: "AST",
  Liability: "LIA",
  Equity: "EQT",
  Revenue: "REV",
  Expense: "EXP",
};

/** Next free account code for a nature: highest existing numeric suffix + 1. */
export function getNextLedgerCode(group: AccountGroup, accounts: Pick<LedgerAccount, "account_code">[]): string {
  const prefix = CODE_PREFIX[group] || "ACC";
  const re = new RegExp(`^${prefix}-(\\d+)$`, "i");
  let max = 0;
  for (const a of accounts) {
    const m = re.exec((a.account_code || "").trim());
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `${prefix}-${String(max + 1).padStart(3, "0")}`;
}

/** Standard account groups, in display order. */
export async function fetchAccountGroups(): Promise<AccountGroupRow[]> {
  const { data, error } = await (supabase as any).from("account_groups").select("*").order("sort_order");
  if (error) {
    console.warn("account_groups fetch error:", error);
    return [];
  }
  return (data || []) as AccountGroupRow[];
}

function mapDbAccount(
  dbAcc: any,
  bankByLedger: Map<string, { id: string; name: string }>,
  cashByLedger: Map<string, string> = new Map(),
): LedgerAccount {
  const bank = bankByLedger.get(dbAcc.id);
  const cashBox = cashByLedger.get(String(dbAcc.id));
  return {
    id: dbAcc.id,
    account_code: dbAcc.account_code,
    account_name: dbAcc.account_name,
    account_group: dbAcc.account_group,
    sub_group: dbAcc.sub_group || "",
    account_type: dbAcc.account_type || "Debit",
    opening_balance: Number(dbAcc.opening_balance) || 0,
    is_control_account: Boolean(dbAcc.is_control_account),
    allow_manual_journal: dbAcc.allow_manual_journal !== false,
    is_active: dbAcc.is_active !== false,
    is_bank_managed: Boolean(bank),
    linked_bank_id: bank?.id,
    linked_bank_name: bank?.name,
    is_cash_managed: Boolean(cashBox) || dbAcc.sub_group === "Cash-in-Hand",
    linked_cash_box_name: cashBox,
    party_type: dbAcc.party_type || null,
    is_party_ledger: Boolean(dbAcc.party_type),
    created_at: dbAcc.created_at,
    updated_at: dbAcc.updated_at,
  };
}

/** All ledgers, with bank-linked and party ledgers flagged. */
export async function fetchMergedLedgerAccounts(): Promise<LedgerAccount[]> {
  const bankByLedger = new Map<string, { id: string; name: string }>();
  const cashByLedger = new Map<string, string>();
  let list: LedgerAccount[] = [];

  try {
    const [{ data, error }, banksRes, cashRes] = await Promise.all([
      (supabase as any).from("ledger_accounts").select("*").order("account_code"),
      (supabase as any).from("bank_master").select("id, bank_name, account_number, ledger_account_id"),
      (supabase as any).from("cash_master").select("name, ledger_account_id"),
    ]);

    // cash_master exists after migration 20261223120000; ignore if not yet run
    if (!cashRes?.error && Array.isArray(cashRes?.data)) {
      for (const c of cashRes.data) {
        if (c.ledger_account_id) cashByLedger.set(String(c.ledger_account_id), c.name);
      }
    }

    if (!banksRes?.error && Array.isArray(banksRes?.data)) {
      for (const b of banksRes.data) {
        if (b.ledger_account_id) {
          const last4 = String(b.account_number || "").replace(/\s/g, "").slice(-4);
          bankByLedger.set(String(b.ledger_account_id), { id: b.id, name: `${b.bank_name}${last4 ? ` ••${last4}` : ""}` });
        }
      }
    }

    if (!error && Array.isArray(data)) {
      list = data.map((d: any) => mapDbAccount(d, bankByLedger, cashByLedger));
    } else if (error) {
      console.warn("Could not fetch ledger accounts:", error);
    }
  } catch (err) {
    console.warn("Could not fetch ledger accounts:", err);
  }

  return list.sort((a, b) =>
    a.account_code.localeCompare(b.account_code, undefined, { numeric: true, sensitivity: "base" })
  );
}

export type LedgerAccountInput = {
  id?: string;
  account_code: string;
  account_name: string;
  /** The group, e.g. "Indirect Expenses". Nature and Dr/Cr follow from it. */
  sub_group: string;
  opening_balance: number;
  is_active: boolean;
  /** Party ledgers: only opening balance and status are saved. */
  is_party_ledger?: boolean;
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function friendlyDbError(error: any, fallback: string): Error {
  const msg: string = error?.message || "";
  if (error?.code === "23505" || /duplicate key/i.test(msg)) {
    return new Error(/name/i.test(msg) ? "A ledger with this name already exists." : "This account code already exists. Refresh and try again.");
  }
  if (error?.code === "23503" || /foreign key/i.test(msg)) {
    return new Error("This ledger is used in transactions or linked to a bank account, so it cannot be deleted. Mark it Inactive instead.");
  }
  return new Error(msg || fallback);
}

/** Create (no id) or update (existing id) a ledger. */
export async function saveLedgerAccount(account: LedgerAccountInput, groups: AccountGroupRow[]): Promise<void> {
  const isUpdate = Boolean(account.id && UUID_RE.test(account.id));

  if (isUpdate && account.is_party_ledger) {
    const { error } = await (supabase as any)
      .from("ledger_accounts")
      .update({ opening_balance: Number(account.opening_balance) || 0, is_active: Boolean(account.is_active) })
      .eq("id", account.id);
    if (error) throw friendlyDbError(error, "Failed to save ledger");
    return;
  }

  const group = groups.find((g) => g.group_name === account.sub_group);
  if (!group) throw new Error("Choose a group for the ledger.");
  if (!isUpdate && group.managed_by === "bank") throw new Error("Bank ledgers are created from Bank Master.");
  if (!isUpdate && group.managed_by === "cash") throw new Error("Cash ledgers are created from Cash Master.");
  if (!isUpdate && group.managed_by === "party") {
    throw new Error(`Ledgers in "${group.group_name}" are created automatically when the party is used on a voucher.`);
  }

  const payload = {
    account_code: account.account_code.trim().toUpperCase(),
    account_name: account.account_name.trim(),
    account_group: group.nature,
    sub_group: group.group_name,
    account_type: natureToDrCr(group.nature),
    opening_balance: Number(account.opening_balance) || 0,
    is_active: Boolean(account.is_active),
  };

  const { error } = isUpdate
    ? await (supabase as any).from("ledger_accounts").update(payload).eq("id", account.id)
    : await (supabase as any).from("ledger_accounts").insert(payload);
  if (error) throw friendlyDbError(error, "Failed to save ledger");
}

/** Delete a ledger (refused by the database if it has transactions). */
export async function deleteLedgerAccount(acc: LedgerAccount): Promise<void> {
  if (acc.is_bank_managed) {
    throw new Error("This ledger belongs to a bank account. Delete or deactivate the bank in Bank Master.");
  }
  if (acc.is_cash_managed) {
    throw new Error("This ledger belongs to a cash box. Delete or deactivate the box in Cash Master.");
  }
  if (acc.is_party_ledger) {
    throw new Error("Party ledgers cannot be deleted here. Mark the ledger Inactive instead.");
  }
  const { error } = await (supabase as any).from("ledger_accounts").delete().eq("id", acc.id);
  if (error) throw friendlyDbError(error, "Failed to delete ledger");
}
