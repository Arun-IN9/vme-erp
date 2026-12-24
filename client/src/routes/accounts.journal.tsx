import { createFileRoute, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Fragment, useEffect, useMemo, useState } from "react";
import {
  BookOpen, Plus, Trash2, CheckCircle2, AlertTriangle, Search, ChevronDown, ChevronRight, ChevronLeft,
  ChevronsUpDown, Undo2, Download, RotateCcw, Equal, Landmark, ArrowLeftRight, FileText, Check, ArrowLeft,
} from "lucide-react";
import { format } from "date-fns";
import type { DateRange } from "react-day-picker";
import { DateRangePicker } from "@/components/ui/date-range-picker";
import { fetchMergedLedgerAccounts, type LedgerAccount } from "@/lib/ledger-accounts";
import { exportRowsToExcel } from "@/lib/excel";

export const Route = createFileRoute("/accounts/journal")({
  head: () => ({ meta: [{ title: "Journal · Precast ERP" }] }),
  component: JournalPage,
});

// ---------------------------------------------------------------------------
// Types & helpers
// ---------------------------------------------------------------------------
type JournalLine = {
  id: string;
  account_id: string;
  debit_amount: number;
  credit_amount: number;
  cost_center_id: string | null;
};

type JournalEntry = {
  id: string;
  entry_no: string | null;
  entry_date: string;
  entry_type: string;
  source_document_type: string | null;
  source_document_id: string | null;
  narration: string | null;
  status: "Posted" | "Reversed" | "Draft";
  reversal_of: string | null;
  created_at: string;
  journal_lines: JournalLine[];
};

type FormLine = { key: number; account_id: string; narration: string; debit: string; credit: string; cost_center_id: string };

const ENTRY_TYPES = ["Manual", "Bank Receipt", "Bank Payment", "Cash Receipt", "Cash Payment", "Contra", "Reversal"] as const;

const TYPE_LABEL: Record<string, string> = {
  Manual: "Journal",
  "Bank Receipt": "Bank Receipt",
  "Bank Payment": "Bank Payment",
  "Cash Receipt": "Cash Receipt",
  "Cash Payment": "Cash Payment",
  Contra: "Contra",
  Reversal: "Reversal",
};

const typeBadge = (t: string) =>
  t === "Manual" ? "bg-violet-500/10 text-violet-700 dark:text-violet-400 border-violet-300/40" :
  t === "Bank Receipt" ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-300/40" :
  t === "Bank Payment" ? "bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-300/40" :
  t === "Cash Receipt" ? "bg-teal-500/10 text-teal-700 dark:text-teal-400 border-teal-300/40" :
  t === "Cash Payment" ? "bg-orange-500/10 text-orange-700 dark:text-orange-400 border-orange-300/40" :
  t === "Contra" ? "bg-sky-500/10 text-sky-700 dark:text-sky-400 border-sky-300/40" :
  t === "Reversal" ? "bg-zinc-500/10 text-zinc-700 dark:text-zinc-300 border-zinc-300/40" :
  "bg-muted text-muted-foreground border-border";

const TypeIcon = ({ t }: { t: string }) =>
  t === "Manual" ? <FileText className="h-3 w-3" /> :
  t === "Contra" ? <ArrowLeftRight className="h-3 w-3" /> :
  t === "Reversal" ? <Undo2 className="h-3 w-3" /> :
  <Landmark className="h-3 w-3" />;

const money = (n: number) => n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const num = (s: string) => {
  const v = parseFloat(s);
  return Number.isFinite(v) ? v : 0;
};
const round2 = (n: number) => Math.round(n * 100) / 100;
const showDate = (d: string) => format(new Date(`${d}T00:00:00`), "dd MMM yyyy");
const isoDate = (d: Date) => format(d, "yyyy-MM-dd");

/** April–March fiscal year containing the date */
function fyRange(d = new Date()) {
  const y = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1;
  return { from: `${y}-04-01`, to: `${y + 1}-03-31` };
}

function presetRange(preset: string): { from: string; to: string } | null {
  const now = new Date();
  if (preset === "this_month") {
    return { from: isoDate(new Date(now.getFullYear(), now.getMonth(), 1)), to: isoDate(new Date(now.getFullYear(), now.getMonth() + 1, 0)) };
  }
  if (preset === "last_month") {
    return { from: isoDate(new Date(now.getFullYear(), now.getMonth() - 1, 1)), to: isoDate(new Date(now.getFullYear(), now.getMonth(), 0)) };
  }
  if (preset === "this_fy") return fyRange(now);
  if (preset === "last_fy") return fyRange(new Date(now.getFullYear() - 1, now.getMonth(), 1));
  return null;
}

let lineKey = 1;
const blankLine = (): FormLine => ({ key: lineKey++, account_id: "", narration: "", debit: "", credit: "", cost_center_id: "" });

// ---------------------------------------------------------------------------
// Searchable ledger picker
// ---------------------------------------------------------------------------
function LedgerPicker({
  accounts, value, onChange,
}: { accounts: LedgerAccount[]; value: string; onChange: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const selected = accounts.find((a) => a.id === value);

  const groups = useMemo(() => {
    const m = new Map<string, LedgerAccount[]>();
    for (const a of accounts) {
      const g = a.sub_group || "Other";
      if (!m.has(g)) m.set(g, []);
      m.get(g)!.push(a);
    }
    return Array.from(m.entries());
  }, [accounts]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" role="combobox" aria-expanded={open}
          className="h-8 w-full justify-between text-xs font-normal bg-background px-2.5">
          {selected ? (
            <span className="truncate text-left">
              <span className="font-mono text-muted-foreground mr-1.5">{selected.account_code}</span>
              <span className="font-medium text-foreground">{selected.account_name}</span>
            </span>
          ) : (
            <span className="text-muted-foreground">Select ledger…</span>
          )}
          <ChevronsUpDown className="h-3.5 w-3.5 opacity-50 shrink-0" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="p-0 w-[420px]" align="start">
        <Command>
          <CommandInput placeholder="Search by ledger name, code or group…" className="h-9 text-xs" />
          <CommandList className="max-h-72">
            <CommandEmpty className="py-6 text-center text-xs text-muted-foreground">No ledger found.</CommandEmpty>
            {groups.map(([g, list]) => (
              <CommandGroup key={g} heading={g}>
                {list.map((a) => (
                  <CommandItem
                    key={a.id}
                    value={`${a.account_code} ${a.account_name} ${g} ${a.id}`}
                    onSelect={() => { onChange(a.id); setOpen(false); }}
                    className="text-xs"
                  >
                    <Check className={`h-3.5 w-3.5 mr-1 ${a.id === value ? "opacity-100" : "opacity-0"}`} />
                    <span className="font-mono text-muted-foreground w-16 shrink-0">{a.account_code}</span>
                    <span className="truncate">{a.account_name}</span>
                    <span className="ml-auto text-[10px] text-muted-foreground">{a.account_type === "Debit" ? "Dr" : "Cr"}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------
function JournalPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const searchStr = useRouterState({ select: (s) => s.location.searchStr });
  const isNewMode = new URLSearchParams(searchStr).get("mode") === "new";

  // Register filters
  const [preset, setPreset] = useState("this_fy");
  const [fromDate, setFromDate] = useState(fyRange().from);
  const [toDate, setToDate] = useState(fyRange().to);
  const [dateRange, setDateRange] = useState<DateRange | undefined>({
    from: new Date(`${fyRange().from}T00:00:00`),
    to: new Date(`${fyRange().to}T00:00:00`),
  });
  const handleDateRangeChange = (range: DateRange | undefined) => {
    setDateRange(range);
    if (range?.from) {
      setFromDate(isoDate(range.from));
      setToDate(range.to ? isoDate(range.to) : isoDate(range.from));
      setPreset("custom");
    } else {
      const r = fyRange();
      setFromDate(r.from);
      setToDate(r.to);
      setPreset("this_fy");
    }
  };
  const [typeFilter, setTypeFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [pageSize, setPageSize] = useState("all");
  const [page, setPage] = useState(1);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [highlightId, setHighlightId] = useState<string | null>(null);

  // New journal (synced with ?mode=new so Topbar displays "New Journal Entry")
  const sheetOpen = isNewMode;
  const setSheetOpen = (open: boolean) => {
    navigate({
      to: "/accounts/journal",
      search: (open ? { mode: "new" } : {}) as any,
      replace: true,
    });
  };
  const [entryDate, setEntryDate] = useState(isoDate(new Date()));
  const fyLabel = useMemo(() => {
    const d = entryDate ? new Date(`${entryDate}T00:00:00`) : new Date();
    const y = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1;
    const s = String(y).slice(-2);
    const e = String(y + 1).slice(-2);
    return `${s}-${e}`;
  }, [entryDate]);

  const { data: nextVoucherNo = `JV/${fyLabel}/0001` } = useQuery({
    queryKey: ["next_journal_entry_no", fyLabel],
    enabled: sheetOpen,
    staleTime: 0,
    refetchOnMount: "always",
    queryFn: async () => {
      const base = `JV/${fyLabel}/`;
      const { data, error } = await (supabase as any)
        .from("journal_entries")
        .select("entry_no")
        .like("entry_no", `${base}%`);
      if (error || !Array.isArray(data)) return `${base}0001`;
      let maxNum = 0;
      for (const row of data) {
        const suffix = String(row?.entry_no || "").slice(base.length);
        if (/^\d+$/.test(suffix)) {
          const n = parseInt(suffix, 10);
          if (n > maxNum) maxNum = n;
        }
      }
      return `${base}${String(maxNum + 1).padStart(4, "0")}`;
    },
  });
  const [narration, setNarration] = useState("");
  const [lines, setLines] = useState<FormLine[]>([blankLine(), blankLine()]);

  // Reverse
  const [reverseTarget, setReverseTarget] = useState<JournalEntry | null>(null);
  const [reverseDate, setReverseDate] = useState(isoDate(new Date()));
  const [reverseReason, setReverseReason] = useState("");

  // ---- Data -----------------------------------------------------------------
  const { data: allAccounts = [] } = useQuery({
    queryKey: ["ledger_accounts"],
    queryFn: fetchMergedLedgerAccounts,
  });

  const accountById = useMemo(() => new Map(allAccounts.map((a) => [a.id, a])), [allAccounts]);
  const postableAccounts = useMemo(
    () => allAccounts.filter((a) => a.is_active && !a.is_control_account && a.allow_manual_journal !== false),
    [allAccounts],
  );

  const { data: openPeriods = [] } = useQuery({
    queryKey: ["open_fiscal_periods"],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("fiscal_periods").select("*").neq("status", "Closed");
      if (error) throw error;
      return (data || []) as { id: string; period_name: string; start_date: string; end_date: string; status: string }[];
    },
  });

  const { data: costCenters = [] } = useQuery({
    queryKey: ["cost_centre_master"],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("cost_centre_master").select("*");
      if (error) throw error;
      return (data || []) as { id: string; name: string }[];
    },
  });
  const costCentreName = useMemo(() => new Map(costCenters.map((c) => [c.id, c.name])), [costCenters]);

  const { data: entries = [], isLoading, error: entriesError } = useQuery({
    queryKey: ["journal_register", fromDate, toDate],
    queryFn: async () => {
      let q = (supabase as any)
        .from("journal_entries")
        .select("id, entry_no, entry_date, entry_type, source_document_type, source_document_id, narration, status, reversal_of, created_at, journal_lines(id, account_id, debit_amount, credit_amount, cost_center_id)")
        .order("entry_date", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(5000);
      if (fromDate) q = q.gte("entry_date", fromDate);
      if (toDate) q = q.lte("entry_date", toDate);
      const { data, error } = await q;
      if (error) throw error;
      return (data || []) as JournalEntry[];
    },
  });

  // ---- Register rows ----------------------------------------------------------
  const entryNoById = useMemo(() => new Map(entries.map((e) => [e.id, e.entry_no || ""])), [entries]);
  const reversedBy = useMemo(() => {
    const m = new Map<string, JournalEntry>();
    for (const e of entries) if (e.reversal_of) m.set(e.reversal_of, e);
    return m;
  }, [entries]);

  const ledgerLabel = (id: string) => accountById.get(id)?.account_name || "Unknown ledger";
  const entryTotal = (e: JournalEntry) => e.journal_lines.reduce((s, l) => s + Number(l.debit_amount || 0), 0);

  const filtered = useMemo(() => {
    const s = search.trim().toLowerCase();
    return entries.filter((e) => {
      if (typeFilter !== "all" && e.entry_type !== typeFilter) return false;
      if (statusFilter !== "all" && e.status !== statusFilter) return false;
      if (!s) return true;
      const hay = [
        e.entry_no, e.narration, e.entry_type, money(entryTotal(e)), String(entryTotal(e)),
        ...e.journal_lines.map((l) => `${accountById.get(l.account_id)?.account_code || ""} ${ledgerLabel(l.account_id)}`),
      ].join(" ").toLowerCase();
      return hay.includes(s);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entries, typeFilter, statusFilter, search, accountById]);

  useEffect(() => setPage(1), [typeFilter, statusFilter, search, fromDate, toDate, pageSize]);

  const rowsPerPage = pageSize === "all" ? filtered.length || 1 : Number(pageSize);
  const totalPages = Math.max(1, Math.ceil(filtered.length / rowsPerPage));
  const startIndex = (page - 1) * rowsPerPage;
  const pageRows = filtered.slice(startIndex, startIndex + rowsPerPage);

  const stats = useMemo(() => {
    const live = filtered.filter((e) => e.status === "Posted" && e.entry_type !== "Reversal");
    return {
      count: filtered.length,
      amount: live.reduce((s, e) => s + entryTotal(e), 0),
      manual: filtered.filter((e) => e.entry_type === "Manual").length,
      reversed: filtered.filter((e) => e.status === "Reversed").length,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filtered]);

  const toggle = (id: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });

  const filtersActive = typeFilter !== "all" || statusFilter !== "all" || search.trim() !== "" || preset !== "this_fy";
  const resetFilters = () => {
    const r = fyRange();
    setPreset("this_fy"); setFromDate(r.from); setToDate(r.to);
    setTypeFilter("all"); setStatusFilter("all"); setSearch("");
  };

  const applyPreset = (p: string) => {
    setPreset(p);
    const r = presetRange(p);
    if (r) { setFromDate(r.from); setToDate(r.to); }
  };

  const handleExport = () => {
    type Row = { no: string; date: string; type: string; status: string; code: string; ledger: string; cc: string; dr: number; cr: number; narration: string };
    const rows: Row[] = [];
    for (const e of filtered) {
      for (const l of e.journal_lines) {
        rows.push({
          no: e.entry_no || "", date: e.entry_date, type: TYPE_LABEL[e.entry_type] || e.entry_type, status: e.status,
          code: accountById.get(l.account_id)?.account_code || "", ledger: ledgerLabel(l.account_id),
          cc: l.cost_center_id ? costCentreName.get(l.cost_center_id) || "" : "",
          dr: Number(l.debit_amount || 0), cr: Number(l.credit_amount || 0), narration: e.narration || "",
        });
      }
    }
    exportRowsToExcel(rows, [
      { header: "Voucher No", key: "no" }, { header: "Date", key: "date" }, { header: "Type", key: "type" },
      { header: "Status", key: "status" }, { header: "Ledger Code", key: "code" }, { header: "Ledger", key: "ledger" },
      { header: "Cost Centre", key: "cc" }, { header: "Debit", key: "dr" }, { header: "Credit", key: "cr" },
      { header: "Narration", key: "narration" },
    ], `journal_${fromDate}_to_${toDate}.xlsx`);
    toast.success(`Exported ${filtered.length} entries`);
  };

  // ---- New journal form -------------------------------------------------------
  const totalDebit = round2(lines.reduce((s, l) => s + num(l.debit), 0));
  const totalCredit = round2(lines.reduce((s, l) => s + num(l.credit), 0));
  const difference = round2(totalDebit - totalCredit);
  const isBalanced = totalDebit > 0 && difference === 0;
  const datePeriod = openPeriods.find((p) => p.start_date <= entryDate && p.end_date >= entryDate);

  const setLine = (key: number, patch: Partial<FormLine>) =>
    setLines((prev) => prev.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  const fillDifference = (l: FormLine) => {
    // Put the amount that balances the entry on this line
    const otherDr = totalDebit - num(l.debit);
    const otherCr = totalCredit - num(l.credit);
    const diff = round2(otherDr - otherCr);
    if (diff > 0) setLine(l.key, { credit: String(diff), debit: "" });
    else if (diff < 0) setLine(l.key, { debit: String(-diff), credit: "" });
  };

  const resetForm = () => {
    setEntryDate(isoDate(new Date()));
    setNarration("");
    setLines([blankLine(), blankLine()]);
  };

  const postMut = useMutation({
    mutationFn: async () => {
      if (!datePeriod) throw new Error("The entry date is not in an open fiscal period. Check Accounts > Fiscal Calendar.");

      const filled = lines.filter((l) => l.account_id || num(l.debit) !== 0 || num(l.credit) !== 0);
      for (let i = 0; i < filled.length; i++) {
        const l = filled[i];
        if (!l.account_id) throw new Error(`Line ${i + 1}: select a ledger.`);
        const dr = num(l.debit);
        const cr = num(l.credit);
        if (dr < 0 || cr < 0) throw new Error(`Line ${i + 1}: amounts cannot be negative.`);
        if ((dr > 0) === (cr > 0)) throw new Error(`Line ${i + 1}: enter either a debit or a credit amount.`);
      }
      if (filled.length < 2) throw new Error("A journal entry needs at least 2 lines.");

      // Combine unique line narrations into header narration for the existing post_manual_journal RPC
      const combinedNarration = Array.from(
        new Set(filled.map((l) => l.narration.trim()).filter(Boolean))
      ).join(" | ") || narration.trim();

      // Header and lines are saved together; the database checks Dr = Cr, the period and the ledgers.
      const { data, error } = await (supabase as any).rpc("post_manual_journal", {
        p_entry_date: entryDate,
        p_narration: combinedNarration,
        p_lines: filled.map((l) => ({
          account_id: l.account_id,
          debit: num(l.debit),
          credit: num(l.credit),
          cost_center_id: l.cost_center_id || null,
        })),
      });
      if (error) throw error;
      return data as string;
    },
    onSuccess: async (newId) => {
      // Make sure the new entry is inside the visible date range
      if (entryDate < fromDate || entryDate > toDate) {
        const r = fyRange(new Date(`${entryDate}T00:00:00`));
        setPreset("custom"); setFromDate(r.from); setToDate(r.to);
      }
      setTypeFilter("all"); setStatusFilter("all"); setSearch("");
      setSheetOpen(false);
      resetForm();
      setHighlightId(newId);
      setExpanded((prev) => new Set(prev).add(newId));
      await qc.invalidateQueries({ queryKey: ["journal_register"] });
      qc.invalidateQueries({ queryKey: ["next_journal_entry_no"] });
      qc.invalidateQueries({ queryKey: ["ledger_balances"] });
      qc.invalidateQueries({ queryKey: ["trial_balance_rows"] });
      qc.invalidateQueries({ queryKey: ["bank_account_balances"] });

      const { data } = await (supabase as any).from("journal_entries").select("entry_no").eq("id", newId).maybeSingle();
      toast.success(data?.entry_no ? `Journal ${data.entry_no} posted` : "Journal posted");
    },
    onError: (err: any) => toast.error(err.message || "Failed to post journal entry"),
  });

  // ---- Reverse ------------------------------------------------------------------
  const reverseMut = useMutation({
    mutationFn: async () => {
      if (!reverseTarget) return null;
      const { data, error } = await (supabase as any).rpc("reverse_manual_journal", {
        p_entry_id: reverseTarget.id,
        p_reversal_date: reverseDate,
        p_reason: reverseReason,
      });
      if (error) throw error;
      return data as string;
    },
    onSuccess: async (newId) => {
      toast.success(`${reverseTarget?.entry_no || "Entry"} reversed`);
      setReverseTarget(null);
      setReverseReason("");
      if (newId) setHighlightId(newId);
      if (reverseDate > toDate) setToDate(reverseDate);
      await qc.invalidateQueries({ queryKey: ["journal_register"] });
      qc.invalidateQueries({ queryKey: ["next_journal_entry_no"] });
      qc.invalidateQueries({ queryKey: ["ledger_balances"] });
      qc.invalidateQueries({ queryKey: ["trial_balance_rows"] });
      qc.invalidateQueries({ queryKey: ["bank_account_balances"] });
    },
    onError: (err: any) => toast.error(err.message || "Failed to reverse entry"),
  });

  const openReverse = (e: JournalEntry) => {
    const today = isoDate(new Date());
    setReverseDate(today < e.entry_date ? e.entry_date : today);
    setReverseReason("");
    setReverseTarget(e);
  };

  // ---- Render -------------------------------------------------------------------
  const particulars = (e: JournalEntry) => {
    const dr = e.journal_lines.filter((l) => Number(l.debit_amount) > 0);
    const cr = e.journal_lines.filter((l) => Number(l.credit_amount) > 0);
    const name = (ls: JournalLine[]) =>
      ls.length === 0 ? "—" : `${ledgerLabel(ls[0].account_id)}${ls.length > 1 ? ` +${ls.length - 1} more` : ""}`;
    return (
      <div className="flex flex-col gap-0.5 min-w-0">
        <span className="truncate"><span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-400 mr-1.5">Dr</span>{name(dr)}</span>
        <span className="truncate"><span className="text-[10px] font-bold text-blue-700 dark:text-blue-400 mr-1.5">Cr</span>{name(cr)}</span>
      </div>
    );
  };

  if (sheetOpen) {
    return (
      <div className="min-h-[calc(100vh-3.5rem)] flex flex-col bg-background">
        {/* Back action */}
        <div className="px-4 sm:px-6 py-2.5 border-b border-border bg-card flex items-center">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 text-xs gap-1.5"
            onClick={() => setSheetOpen(false)}
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back
          </Button>
        </div>

        {/* Full-screen content */}
        <div className="flex-1 p-4 sm:p-6 space-y-4 text-xs overflow-y-auto">
          <div className="flex flex-wrap items-end gap-4">
            <div className="space-y-1.5 w-48">
              <label className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Voucher No</label>
              <Input
                value={nextVoucherNo}
                readOnly
                disabled
                className="h-9 font-mono font-semibold bg-muted/60 text-foreground cursor-not-allowed opacity-100"
              />
            </div>
            <div className="space-y-1.5 w-48">
              <label className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Entry date</label>
              <Input type="date" value={entryDate} onChange={(e) => setEntryDate(e.target.value)} className="h-9 font-mono bg-card" />
            </div>
            <div className="pb-2">
              {datePeriod ? (
                <span className={`text-[11px] font-medium ${datePeriod.status === "Soft-Close" ? "text-amber-700" : "text-muted-foreground"}`}>
                  {datePeriod.period_name} · {datePeriod.status === "Soft-Close" ? "Soft-Closed (adjustments only)" : "Open"}
                </span>
              ) : (
                <span className="text-[11px] font-medium text-rose-600">No open fiscal period for this date.</span>
              )}
            </div>
          </div>

          <div className="border border-border rounded-md overflow-x-auto bg-card">
            <table className="w-full text-xs">
              <thead className="bg-muted/50 border-b border-border text-[11px] font-bold uppercase tracking-wider text-foreground">
                <tr>
                  <th className="py-2.5 px-2 w-10 text-center">#</th>
                  <th className="py-2.5 px-2 text-left min-w-[240px]">Ledger</th>
                  <th className="py-2.5 px-2 text-left min-w-[240px]">Narration</th>
                  <th className="py-2.5 px-2 text-left w-48">Cost centre</th>
                  <th className="py-2.5 px-2 text-right w-36">Debit (₹)</th>
                  <th className="py-2.5 px-2 text-right w-36">Credit (₹)</th>
                  <th className="py-2.5 px-2 w-16"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {lines.map((l, idx) => (
                  <tr key={l.key}>
                    <td className="py-2 px-2 text-center text-muted-foreground font-bold">{idx + 1}</td>
                    <td className="py-2 px-2 min-w-[240px]">
                      <LedgerPicker accounts={postableAccounts} value={l.account_id} onChange={(id) => setLine(l.key, { account_id: id })} />
                    </td>
                    <td className="py-2 px-2 min-w-[240px]">
                      <Input
                        value={l.narration}
                        onChange={(e) => setLine(l.key, { narration: e.target.value })}
                        placeholder="Enter narration..."
                        className="h-8 text-xs bg-background"
                      />
                    </td>
                    <td className="py-2 px-2">
                      <Select value={l.cost_center_id || "none"} onValueChange={(v) => setLine(l.key, { cost_center_id: v === "none" ? "" : v })}>
                        <SelectTrigger className="h-8 text-xs bg-background"><SelectValue placeholder="None" /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none" className="text-xs">None</SelectItem>
                          {costCenters.map((cc) => <SelectItem key={cc.id} value={cc.id} className="text-xs">{cc.name}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    </td>
                    <td className="py-2 px-2">
                      <Input type="number" min="0" step="0.01" inputMode="decimal" value={l.debit} placeholder="0.00"
                        onChange={(e) => setLine(l.key, { debit: e.target.value, credit: e.target.value ? "" : l.credit })}
                        className="h-8 text-right font-mono bg-background" />
                    </td>
                    <td className="py-2 px-2">
                      <Input type="number" min="0" step="0.01" inputMode="decimal" value={l.credit} placeholder="0.00"
                        onChange={(e) => setLine(l.key, { credit: e.target.value, debit: e.target.value ? "" : l.debit })}
                        className="h-8 text-right font-mono bg-background" />
                    </td>
                    <td className="py-2 px-2 whitespace-nowrap text-right">
                      <button type="button" onClick={() => fillDifference(l)} disabled={difference === 0 && !(num(l.debit) || num(l.credit))}
                        className="p-1 rounded text-muted-foreground hover:text-primary hover:bg-muted disabled:opacity-30"
                        title="Put the balancing amount on this line">
                        <Equal className="h-3.5 w-3.5" />
                      </button>
                      <button type="button"
                        onClick={() => setLines((prev) => (prev.length <= 2 ? prev : prev.filter((x) => x.key !== l.key)))}
                        disabled={lines.length <= 2}
                        className="p-1 rounded text-muted-foreground hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 disabled:opacity-30"
                        title="Remove line">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="bg-muted/30 border-t border-border font-bold">
                <tr>
                  <td colSpan={4} className="py-2.5 px-2">
                    <Button type="button" variant="outline" size="sm" className="h-7 text-xs gap-1"
                      onClick={() => setLines((prev) => [...prev, blankLine()])}>
                      <Plus className="h-3.5 w-3.5" /> Add line
                    </Button>
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono">{money(totalDebit)}</td>
                  <td className="py-2.5 px-2 text-right font-mono">{money(totalCredit)}</td>
                  <td></td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>

        {/* Footer status bar */}
        <div className="px-4 sm:px-6 py-3 border-t border-border bg-card flex flex-wrap items-center justify-between gap-3">
          <div className={`flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-bold border ${
            isBalanced ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-400 dark:border-emerald-900"
              : "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/30 dark:text-rose-400 dark:border-rose-900"
          }`}>
            {isBalanced ? (
              <><CheckCircle2 className="h-4 w-4" /> Balanced · ₹ {money(totalDebit)}</>
            ) : totalDebit === 0 && totalCredit === 0 ? (
              <><AlertTriangle className="h-4 w-4" /> Enter amounts</>
            ) : (
              <><AlertTriangle className="h-4 w-4" /> Difference ₹ {money(Math.abs(difference))} ({difference > 0 ? "more debit" : "more credit"})</>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => setSheetOpen(false)}>Cancel</Button>
            <Button size="sm" disabled={!isBalanced || !datePeriod || postMut.isPending} onClick={() => postMut.mutate()} className="font-semibold">
              {postMut.isPending ? "Posting…" : "Post Journal"}
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-5 w-full space-y-4">
      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { label: "Entries", value: stats.count.toLocaleString("en-IN"), hint: `${showDate(fromDate)} – ${showDate(toDate)}`, tone: "border-l-primary" },
          { label: "Value posted", value: `₹ ${money(stats.amount)}`, hint: "Excludes reversed entries", tone: "border-l-emerald-500" },
          { label: "Manual journals", value: stats.manual.toLocaleString("en-IN"), hint: "JV entries in view", tone: "border-l-violet-500" },
          { label: "Reversed", value: stats.reversed.toLocaleString("en-IN"), hint: "Cancelled by a reversal", tone: "border-l-zinc-400" },
        ].map((s) => (
          <div key={s.label} className={`bg-card border border-border border-l-4 ${s.tone} rounded-lg px-4 py-3 shadow-xs`}>
            <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{s.label}</div>
            <div className="mt-1 text-lg font-bold text-foreground font-mono truncate">{s.value}</div>
            <div className="text-[11px] text-muted-foreground mt-0.5 truncate">{s.hint}</div>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="bg-card border border-border rounded-xl p-3 shadow-xs flex flex-wrap items-center gap-2.5">
        <div className="relative w-full sm:w-72">
          <Search className="h-3.5 w-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)}
            placeholder="Search voucher no, ledger, narration, amount…" className="h-8 pl-8 text-xs bg-background" />
        </div>

        <DateRangePicker
          date={dateRange}
          setDate={handleDateRangeChange}
          placeholder="Select date range"
          className="h-8"
        />

        <Select value={typeFilter} onValueChange={setTypeFilter}>
          <SelectTrigger className="h-8 w-36 text-xs bg-background"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all" className="text-xs">All types</SelectItem>
            {ENTRY_TYPES.map((t) => <SelectItem key={t} value={t} className="text-xs">{TYPE_LABEL[t]}</SelectItem>)}
          </SelectContent>
        </Select>

        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="h-8 w-32 text-xs bg-background"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all" className="text-xs">All status</SelectItem>
            <SelectItem value="Posted" className="text-xs">Posted</SelectItem>
            <SelectItem value="Reversed" className="text-xs">Reversed</SelectItem>
          </SelectContent>
        </Select>

        <Button size="sm" variant="outline" className="h-8 text-xs gap-1.5" onClick={handleExport} disabled={filtered.length === 0}>
          <Download className="h-3.5 w-3.5" /> Export
        </Button>
        <Button size="sm" className="h-8 text-xs gap-1.5 font-semibold" onClick={() => setSheetOpen(true)}>
          <Plus className="h-3.5 w-3.5" /> New Journal
        </Button>

        {filtersActive && (
          <Button size="sm" variant="ghost" onClick={resetFilters} className="h-8 text-xs gap-1">
            <RotateCcw className="h-3 w-3" /> Reset
          </Button>
        )}
        <span className="ml-auto text-xs text-muted-foreground">
          Showing <b className="text-foreground">{filtered.length}</b> of {entries.length}
        </span>
      </div>

      {/* Register */}
      <div className="border border-border rounded-lg bg-card overflow-hidden shadow-xs">
        {isLoading ? (
          <div className="p-12 text-center text-muted-foreground text-xs">Loading journal…</div>
        ) : entriesError ? (
          <div className="p-12 text-center text-xs text-rose-600">
            Could not load the journal: {(entriesError as any).message}
            <div className="text-muted-foreground mt-1">If this mentions entry_no, run the migration 20261214130000_journal_register.sql.</div>
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center text-primary mx-auto">
              <BookOpen className="h-5 w-5" />
            </div>
            <div className="font-semibold text-sm text-foreground">No journal entries</div>
            <p className="text-xs text-muted-foreground max-w-md mx-auto">
              {entries.length > 0
                ? "No entries match these filters."
                : "Nothing posted in this date range yet. Bank vouchers and contra entries appear here automatically."}
            </p>
            {entries.length > 0 ? (
              <Button size="sm" variant="outline" onClick={resetFilters} className="gap-1.5 text-xs">
                <RotateCcw className="h-3.5 w-3.5" /> Reset filters
              </Button>
            ) : (
              <Button size="sm" onClick={() => setSheetOpen(true)} className="gap-1.5 text-xs font-semibold">
                <Plus className="h-3.5 w-3.5" /> New Journal
              </Button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead className="bg-muted/50 border-b border-border text-foreground font-bold uppercase tracking-wider text-[11px] whitespace-nowrap">
                <tr>
                  <th className="py-2.5 px-2 w-8"></th>
                  <th className="py-2.5 px-3">Date</th>
                  <th className="py-2.5 px-3">Voucher No</th>
                  <th className="py-2.5 px-3">Type</th>
                  <th className="py-2.5 px-3">Particulars</th>
                  <th className="py-2.5 px-3">Narration</th>
                  <th className="py-2.5 px-3 text-right">Amount (₹)</th>
                  <th className="py-2.5 px-3 text-center">Status</th>
                  <th className="py-2.5 px-3 text-center w-24">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border text-foreground">
                {pageRows.map((e) => {
                  const open = expanded.has(e.id);
                  const total = entryTotal(e);
                  const revBy = reversedBy.get(e.id);
                  const isReversed = e.status === "Reversed";
                  return (
                    <Fragment key={e.id}>
                      <tr
                        onClick={() => toggle(e.id)}
                        className={`cursor-pointer transition-colors ${
                          highlightId === e.id ? "bg-primary/5 hover:bg-primary/10" : open ? "bg-muted/30" : "hover:bg-muted/30"
                        } ${isReversed ? "text-muted-foreground" : ""}`}
                      >
                        <td className="py-2 px-2 text-center text-muted-foreground">
                          {open ? <ChevronDown className="h-3.5 w-3.5 inline" /> : <ChevronRight className="h-3.5 w-3.5 inline" />}
                        </td>
                        <td className="py-2 px-3 whitespace-nowrap font-mono">{showDate(e.entry_date)}</td>
                        <td className={`py-2 px-3 whitespace-nowrap font-mono font-bold ${isReversed ? "line-through decoration-muted-foreground/60" : ""}`}>
                          {e.entry_no || "—"}
                          {highlightId === e.id && (
                            <span className="ml-1.5 text-[9px] font-sans font-bold uppercase text-primary bg-primary/10 px-1 py-0.5 rounded no-underline">New</span>
                          )}
                        </td>
                        <td className="py-2 px-3 whitespace-nowrap">
                          <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-semibold ${typeBadge(e.entry_type)}`}>
                            <TypeIcon t={e.entry_type} /> {TYPE_LABEL[e.entry_type] || e.entry_type}
                          </span>
                        </td>
                        <td className="py-2 px-3 max-w-[260px]">{particulars(e)}</td>
                        <td className="py-2 px-3 max-w-[280px]">
                          <span className="line-clamp-2 text-muted-foreground">{e.narration || "—"}</span>
                        </td>
                        <td className="py-2 px-3 text-right font-mono font-bold whitespace-nowrap">{money(total)}</td>
                        <td className="py-2 px-3 text-center">
                          {isReversed ? (
                            <span className="inline-flex px-2 py-0.5 rounded-md text-[10px] font-semibold bg-zinc-500/15 text-zinc-600 dark:text-zinc-300"
                              title={revBy?.entry_no ? `Reversed by ${revBy.entry_no}` : "Reversed"}>
                              Reversed
                            </span>
                          ) : (
                            <span className="inline-flex px-2 py-0.5 rounded-md text-[10px] font-semibold bg-emerald-500/15 text-emerald-700 dark:text-emerald-400">
                              Posted
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-3 text-center" onClick={(ev) => ev.stopPropagation()}>
                          {e.entry_type === "Manual" && e.status === "Posted" ? (
                            <Button size="sm" variant="ghost" className="h-7 px-2 text-[11px] gap-1 text-muted-foreground hover:text-rose-600"
                              onClick={() => openReverse(e)} title="Cancel this journal by posting the opposite entry">
                              <Undo2 className="h-3.5 w-3.5" /> Reverse
                            </Button>
                          ) : (
                            <span className="text-[10px] text-muted-foreground">—</span>
                          )}
                        </td>
                      </tr>

                      {open && (
                        <tr className="bg-muted/20">
                          <td></td>
                          <td colSpan={8} className="py-3 pr-4">
                            <div className="rounded-md border border-border bg-background overflow-hidden">
                              <table className="w-full text-xs">
                                <thead className="bg-muted/40 text-[10px] uppercase tracking-wider text-muted-foreground">
                                  <tr>
                                    <th className="py-1.5 px-3 text-left w-24">Code</th>
                                    <th className="py-1.5 px-3 text-left">Ledger</th>
                                    <th className="py-1.5 px-3 text-left">Cost Centre</th>
                                    <th className="py-1.5 px-3 text-right w-36">Debit (₹)</th>
                                    <th className="py-1.5 px-3 text-right w-36">Credit (₹)</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-border">
                                  {[...e.journal_lines]
                                    .sort((a, b) => Number(b.debit_amount) - Number(a.debit_amount))
                                    .map((l) => {
                                      const acc = accountById.get(l.account_id);
                                      return (
                                        <tr key={l.id}>
                                          <td className="py-1.5 px-3 font-mono text-muted-foreground">{acc?.account_code || "—"}</td>
                                          <td className={`py-1.5 px-3 font-medium ${Number(l.credit_amount) > 0 ? "pl-8" : ""}`}>
                                            {Number(l.credit_amount) > 0 ? "To " : ""}{ledgerLabel(l.account_id)}
                                            {acc?.sub_group && <span className="ml-2 text-[10px] text-muted-foreground">{acc.sub_group}</span>}
                                          </td>
                                          <td className="py-1.5 px-3 text-muted-foreground">{l.cost_center_id ? costCentreName.get(l.cost_center_id) || "—" : "—"}</td>
                                          <td className="py-1.5 px-3 text-right font-mono">{Number(l.debit_amount) > 0 ? money(Number(l.debit_amount)) : ""}</td>
                                          <td className="py-1.5 px-3 text-right font-mono">{Number(l.credit_amount) > 0 ? money(Number(l.credit_amount)) : ""}</td>
                                        </tr>
                                      );
                                    })}
                                </tbody>
                                <tfoot className="bg-muted/30 font-bold">
                                  <tr>
                                    <td colSpan={3} className="py-1.5 px-3 text-right text-muted-foreground">Total</td>
                                    <td className="py-1.5 px-3 text-right font-mono">{money(total)}</td>
                                    <td className="py-1.5 px-3 text-right font-mono">
                                      {money(e.journal_lines.reduce((s, l) => s + Number(l.credit_amount || 0), 0))}
                                    </td>
                                  </tr>
                                </tfoot>
                              </table>
                              <div className="px-3 py-2 border-t border-border flex flex-wrap gap-x-6 gap-y-1 text-[11px] text-muted-foreground">
                                {e.narration && <span><b className="text-foreground">Narration:</b> {e.narration}</span>}
                                <span><b className="text-foreground">Recorded:</b> {format(new Date(e.created_at), "dd MMM yyyy, hh:mm a")}</span>
                                {e.reversal_of && (
                                  <span><b className="text-foreground">Reverses:</b> {entryNoById.get(e.reversal_of) || "an earlier entry"}</span>
                                )}
                                {revBy && <span><b className="text-foreground">Reversed by:</b> {revBy.entry_no}</span>}
                                {e.entry_type !== "Manual" && e.entry_type !== "Reversal" && (
                                  <span>Posted automatically from the {e.entry_type === "Contra" ? "Contra" : e.entry_type.startsWith("Cash") ? "Cash Receipt / Payment" : "Bank Receipt / Payment"} voucher. Edit or cancel the voucher to change it.</span>
                                )}
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {filtered.length > 0 && (
          <div style={{ display: "none" }} className="px-3.5 py-2 border-t border-border bg-card flex flex-col sm:flex-row items-center justify-between gap-2.5 text-xs text-muted-foreground">
            <div className="flex items-center gap-2">
              <span className="text-[11px]">Rows per page:</span>
              <Select value={pageSize} onValueChange={setPageSize}>
                <SelectTrigger className="h-7 w-20 text-xs bg-background"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {["25", "50", "100", "all"].map((v) => (
                    <SelectItem key={v} value={v} className="text-xs">{v === "all" ? "All" : v}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <span className="text-[11px]">
                {startIndex + 1}–{Math.min(startIndex + rowsPerPage, filtered.length)} of {filtered.length}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="h-7 px-2 text-xs">
                <ChevronLeft className="h-3.5 w-3.5 mr-1" /> Previous
              </Button>
              <span className="px-2 font-mono text-[11px] font-medium text-foreground">Page {page} of {totalPages}</span>
              <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)} className="h-7 px-2 text-xs">
                Next <ChevronRight className="h-3.5 w-3.5 ml-1" />
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Reverse */}
      <Dialog open={!!reverseTarget} onOpenChange={(o) => !o && setReverseTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-foreground">
              <Undo2 className="h-5 w-5 text-rose-600" /> Reverse {reverseTarget?.entry_no}
            </DialogTitle>
            <DialogDescription className="text-xs pt-1">
              Posts the opposite entry (every debit becomes a credit) so the effect of this journal is cancelled.
              The original stays in the register marked Reversed.
            </DialogDescription>
          </DialogHeader>
          {reverseTarget && (
            <div className="space-y-3 text-xs">
              <div className="rounded-md border border-border bg-muted/30 px-3 py-2 flex justify-between gap-3">
                <span className="min-w-0">{showDate(reverseTarget.entry_date)} · {reverseTarget.narration || "No narration"}</span>
                <b className="font-mono whitespace-nowrap">₹ {money(entryTotal(reverseTarget))}</b>
              </div>
              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Reversal date</label>
                <Input type="date" value={reverseDate} min={reverseTarget.entry_date} onChange={(e) => setReverseDate(e.target.value)}
                  className="h-9 font-mono" />
              </div>
              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Reason</label>
                <Input value={reverseReason} onChange={(e) => setReverseReason(e.target.value)} placeholder="e.g. Posted twice" className="h-9" />
              </div>
            </div>
          )}
          <DialogFooter className="mt-2">
            <Button variant="outline" size="sm" onClick={() => setReverseTarget(null)}>Cancel</Button>
            <Button variant="destructive" size="sm" disabled={reverseMut.isPending || !reverseDate} onClick={() => reverseMut.mutate()}>
              {reverseMut.isPending ? "Reversing…" : "Reverse entry"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
