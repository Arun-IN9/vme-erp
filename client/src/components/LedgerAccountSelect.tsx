import { useMemo } from "react";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { BANK_MANAGED_SUB_GROUPS, type LedgerAccount } from "@/lib/ledger-accounts";

const PARTY = "__party__";

/** Group a party's ledger is created under. */
export function partyLedgerGroup(partyType?: string): string | undefined {
  switch (partyType) {
    case "Vendor":
    case "Subcontractor":
      return "Sundry Creditors";
    case "Customer":
      return "Sundry Debtors";
    case "Employee":
      return "Employees";
    default:
      return undefined;
  }
}

interface Props {
  ledgers: LedgerAccount[];
  /** Ledger picked by the user, or "" to use the party's own ledger. */
  value: string;
  onChange: (id: string) => void;
  /** Vendor / Subcontractor / Customer / Employee / Other */
  partyType?: string;
  /** Selected party. When set (and the type has party ledgers), its ledger is the default. */
  partyName?: string;
  label?: string;
}

/**
 * The "Particulars" ledger of a bank voucher (the side that is not the bank).
 * Default: the party's own ledger (created automatically on save).
 * Otherwise the user must pick a ledger (e.g. Bank Charges, Rent).
 */
export function LedgerAccountSelect({ ledgers, value, onChange, partyType, partyName, label }: Props) {
  const partyGroup = partyLedgerGroup(partyType);
  const hasParty = Boolean(partyGroup && partyName?.trim());

  const options = useMemo(
    () =>
      ledgers
        .filter(
          (l) =>
            l.is_active &&
            !l.is_bank_managed &&
            !l.is_party_ledger &&
            !BANK_MANAGED_SUB_GROUPS.includes(l.sub_group) &&
            l.sub_group !== "Cash-in-Hand"
        )
        .sort((a, b) => a.account_name.localeCompare(b.account_name)),
    [ledgers]
  );

  const existingPartyLedger = hasParty
    ? ledgers.find(
        (l) => l.is_party_ledger && l.party_type === partyType && l.account_name.trim().toLowerCase() === partyName!.trim().toLowerCase()
      )
    : undefined;
  const picked = value ? ledgers.find((l) => l.id === value) : undefined;

  return (
    <div className="space-y-1.5">
      <Label className="text-xs font-semibold">{label || "Ledger (Particulars)"} *</Label>
      <Select value={value || (hasParty ? PARTY : undefined)} onValueChange={(v) => onChange(v === PARTY ? "" : v)}>
        <SelectTrigger className="h-9 text-xs bg-background">
          <SelectValue placeholder="Select ledger" />
        </SelectTrigger>
        <SelectContent className="max-h-[300px] overflow-y-auto">
          {hasParty && (
            <SelectItem value={PARTY} className="text-xs">
              {partyName} – {partyType} ledger ({partyGroup})
            </SelectItem>
          )}
          {options.map((l) => (
            <SelectItem key={l.id} value={l.id} className="text-xs">
              {l.account_name}
              <span className="text-muted-foreground"> · {l.sub_group}</span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <p className={`text-[11px] ${picked || hasParty ? "text-muted-foreground" : "text-amber-700 dark:text-amber-400"}`}>
        {picked
          ? `Posts to ${picked.account_code} · ${picked.account_name} (${picked.sub_group}).`
          : hasParty
            ? existingPartyLedger
              ? `Posts to ${existingPartyLedger.account_code} · ${existingPartyLedger.account_name} (${partyGroup}).`
              : `A ledger for ${partyName} will be created under ${partyGroup} when you save.`
            : options.length === 0
              ? "No ledgers yet. Create the ledger (e.g. Bank Charges, Rent) in Chart of Accounts first."
              : "Select the ledger this amount belongs to."}
      </p>
    </div>
  );
}
