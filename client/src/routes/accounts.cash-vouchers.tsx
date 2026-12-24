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
  Wallet, Plus, Search, ChevronDown, ChevronRight, ChevronUp, ChevronsUpDown, Check, CheckCircle2, XCircle, Ban, Pencil,
  AlertTriangle, ArrowDownLeft, ArrowUpRight, ClipboardCheck, BookOpen, Download, RotateCcw, Lock, Clock, ArrowLeft,
} from "lucide-react";
import { format } from "date-fns";
import type { DateRange } from "react-day-picker";
import { DateRangePicker } from "@/components/ui/date-range-picker";
import {
  ColumnFilterHeader,
  applyColumnFilters,
  emptyColumnFilterState,
  type ColumnFilterState,
} from "@/components/ui/column-filter";
import { useRoleState } from "@/lib/roles";
import { fetchMergedLedgerAccounts } from "@/lib/ledger-accounts";
import { LedgerAccountSelect } from "@/components/LedgerAccountSelect";
import { exportRowsToExcel } from "@/lib/excel";
import {
  type CashBox, type CashVoucher, type CashVoucherType, type CashPartyType, type CashBookRow,
  CASH_RECEIPT_CATEGORIES, CASH_PAYMENT_CATEGORIES, RECEIPT_PARTY_TYPES, PAYMENT_PARTY_TYPES,
  fetchCashBoxes, fetchCashVouchers, saveCashVoucher, approveCashVoucher, rejectCashVoucher, cancelCashVoucher,
  fetchCashBook, readCashError, inr,
} from "@/lib/cash";

export const Route = createFileRoute("/accounts/cash-vouchers")({
  head: () => ({ meta: [{ title: "Cash Vouchers · Precast ERP" }] }),
  component: CashVouchersPage,
});

type Tab = "receipt" | "payment" | "approvals" | "book";
type PartyOption = { id: string; name: string; info?: string };

const isoDate = (d: Date) => format(d, "yyyy-MM-dd");
const showDate = (d: string) => format(new Date(`${d}T00:00:00`), "dd MMM yyyy");
const monthStart = () => { const n = new Date(); return isoDate(new Date(n.getFullYear(), n.getMonth(), 1)); };

const STATUS_STYLE: Record<string, string> = {
  Pending: "bg-amber-500/15 text-amber-700 dark:text-amber-400",
  Approved: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
  Rejected: "bg-rose-500/15 text-rose-700 dark:text-rose-400",
  Cancelled: "bg-zinc-500/15 text-zinc-600 dark:text-zinc-300",
};

type FormState = {
  id: string;
  cash_box_id: string;
  transaction_date: string;
  party_type: CashPartyType;
  party_id: string;
  party_name: string;
  ledger_account_id: string;
  category: string;
  sub_type: string;
  amount: string;
  cost_centre_id: string;
  project_id: string;
  reference_no: string;
  narration: string;
};

const emptyForm = (type: CashVoucherType, boxId = ""): FormState => ({
  id: "", cash_box_id: boxId, transaction_date: isoDate(new Date()),
  party_type: type === "RECEIPT" ? "Customer" : "Other", party_id: "", party_name: "",
  ledger_account_id: "", category: "", sub_type: "", amount: "", cost_centre_id: "", project_id: "",
  reference_no: "", narration: "",
});

// ---------------------------------------------------------------------------
// Searchable party picker
// ---------------------------------------------------------------------------
function PartyPicker({ options, value, label, onChange }: {
  options: PartyOption[]; value: string; label: string; onChange: (o: PartyOption | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const selected = options.find((o) => o.id === value);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" role="combobox" className="h-9 w-full justify-between text-xs font-normal bg-background">
          {selected ? <span className="truncate font-medium">{selected.name}</span> : <span className="text-muted-foreground">Select {label.toLowerCase()}…</span>}
          <ChevronsUpDown className="h-3.5 w-3.5 opacity-50 shrink-0" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="p-0 w-[400px]" align="start">
        <Command>
          <CommandInput placeholder={`Search ${label.toLowerCase()}…`} className="h-9 text-xs" />
          <CommandList className="max-h-72">
            <CommandEmpty className="py-6 text-center text-xs text-muted-foreground">Nothing found.</CommandEmpty>
            <CommandGroup>
              {options.map((o) => (
                <CommandItem key={o.id} value={`${o.name} ${o.info || ""} ${o.id}`} onSelect={() => { onChange(o); setOpen(false); }} className="text-xs">
                  <Check className={`h-3.5 w-3.5 mr-1 ${o.id === value ? "opacity-100" : "opacity-0"}`} />
                  <span className="truncate">{o.name}</span>
                  {o.info && <span className="ml-auto text-[10px] text-muted-foreground truncate max-w-[160px]">{o.info}</span>}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------
function CashVouchersPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const searchStr = useRouterState({ select: (s) => s.location.searchStr || "" });
  const tabParam = new URLSearchParams(searchStr).get("tab");
  const tab: Tab = tabParam === "payment" || tabParam === "approvals" || tabParam === "book" ? tabParam : "receipt";
  const setTab = (t: Tab) => navigate({ to: "/accounts/cash-vouchers", search: { tab: t } as any, replace: true });

  const { role } = useRoleState();
  const isManager = role === "Admin" || role === "Accounts";
  const isAdmin = role === "Admin";

  const { data: myId } = useQuery({
    queryKey: ["auth_user_id"],
    queryFn: async () => (await supabase.auth.getUser()).data.user?.id || null,
  });

  // ---- Lookups -----------------------------------------------------------------
  const { data: boxes = [], isLoading: boxesLoading, error: boxesError } = useQuery({ queryKey: ["cash_boxes"], queryFn: fetchCashBoxes });
  const postableBoxes = useMemo(() => boxes.filter((b) => b.can_post), [boxes]);
  const boxById = useMemo(() => new Map(boxes.map((b) => [b.id, b])), [boxes]);

  const { data: ledgers = [] } = useQuery({ queryKey: ["ledger_accounts"], queryFn: fetchMergedLedgerAccounts });

  const { data: costCentres = [] } = useQuery({
    queryKey: ["cost_centre_master"],
    queryFn: async () => {
      const { data } = await (supabase as any).from("cost_centre_master").select("*").order("cost_centre");
      return (data || []) as { id: string; cost_centre: string }[];
    },
  });
  const { data: projects = [] } = useQuery({
    queryKey: ["project_master_for_cash"],
    queryFn: async () => {
      const { data } = await (supabase as any).from("project_master").select("id, project_name").order("project_name");
      return (data || []) as { id: string; project_name: string }[];
    },
  });

  // Same party lists and IDs as Bank Vouchers, so a party keeps one ledger across bank and cash
  const { data: vendors = [] } = useQuery({
    queryKey: ["cash_party_vendors"],
    queryFn: async () => {
      const { data } = await (supabase as any).from("site_daily_suppliers").select("*").order("name");
      return ((data || []) as any[]).map((v) => ({ id: String(v.id), name: v.name || v.vendor_name || v.company_name || "", info: v.category || v.materials || undefined }))
        .filter((o) => o.name) as PartyOption[];
    },
  });
  const { data: subcontractors = [] } = useQuery({
    queryKey: ["cash_party_subcontractors"],
    queryFn: async () => {
      const { data } = await (supabase as any).from("subcontractor_master").select("*").order("company_name");
      return ((data || []) as any[]).map((s) => ({ id: String(s.id || s.code), name: s.company_name || s.name || "", info: s.code || undefined }))
        .filter((o) => o.name) as PartyOption[];
    },
  });
  const { data: employees = [] } = useQuery({
    queryKey: ["cash_party_employees"],
    queryFn: async () => {
      const { data } = await (supabase as any).from("vme_staff").select("*").order("name");
      return ((data || []) as any[]).map((e) => ({ id: String(e.emp_id || e.id), name: e.name || "", info: e.emp_id || e.designation || undefined }))
        .filter((o) => o.name) as PartyOption[];
    },
  });
  const { data: customers = [] } = useQuery({
    queryKey: ["cash_party_customers"],
    queryFn: async () => {
      const { data } = await (supabase as any).from("sales_invoices").select("id, invoice_no, customer_name, notes")
        .not("customer_name", "is", null).order("invoice_date", { ascending: false });
      const map = new Map<string, PartyOption>();
      for (const inv of (data || []) as any[]) {
        let meta: any = {};
        if (typeof inv.notes === "string" && inv.notes.trim().startsWith("{")) { try { meta = JSON.parse(inv.notes); } catch { /* not JSON */ } }
        const no = String(inv.invoice_no || "").toUpperCase();
        const proforma = String(meta.invoice_type || "").toLowerCase().includes("proforma") || no.startsWith("PI-") || no.startsWith("PI/") || no.includes("/PI");
        const name = String(inv.customer_name || "").trim();
        if (proforma || !name || map.has(name.toLowerCase())) continue;
        map.set(name.toLowerCase(), { id: `inv-${inv.id}`, name, info: meta.project_title || (inv.invoice_no ? `Inv: ${inv.invoice_no}` : undefined) });
      }
      return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
    },
  });
  const partyOptions = (t: CashPartyType): PartyOption[] =>
    t === "Vendor" ? vendors : t === "Subcontractor" ? subcontractors : t === "Employee" ? employees : t === "Customer" ? customers : [];

  // ---- Voucher list ----------------------------------------------------------------
  const [fromDate, setFromDate] = useState(monthStart());
  const [toDate, setToDate] = useState(isoDate(new Date()));
  const [voucherDateRange, setVoucherDateRange] = useState<DateRange | undefined>({
    from: new Date(`${monthStart()}T00:00:00`),
    to: new Date(),
  });
  const [approvalDateRange, setApprovalDateRange] = useState<DateRange | undefined>(undefined);
  const [approvalStatusFilter, setApprovalStatusFilter] = useState<string>("all");
  const [bookDateRange, setBookDateRange] = useState<DateRange | undefined>({
    from: new Date(`${monthStart()}T00:00:00`),
    to: new Date(),
  });
  const [boxFilter, setBoxFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [voucherColState, setVoucherColState] = useState<ColumnFilterState>(emptyColumnFilterState);
  const [approvalColState, setApprovalColState] = useState<ColumnFilterState>(emptyColumnFilterState);
  const [bookColState, setBookColState] = useState<ColumnFilterState>(emptyColumnFilterState);

  const listType: CashVoucherType | undefined = tab === "receipt" ? "RECEIPT" : tab === "payment" ? "PAYMENT" : undefined;

  const { data: vouchers = [], isLoading: vouchersLoading } = useQuery({
    queryKey: ["cash_vouchers", listType, fromDate, toDate, boxFilter, statusFilter],
    enabled: tab === "receipt" || tab === "payment",
    queryFn: () => fetchCashVouchers({ type: listType, from: fromDate, to: toDate, boxId: boxFilter, status: statusFilter }),
  });

  const { data: pending = [] } = useQuery({
    queryKey: ["cash_vouchers_pending"],
    queryFn: () => fetchCashVouchers({ status: "Pending" }),
  });

  const { data: allApprovalRows = [] } = useQuery({
    queryKey: ["cash_vouchers_approvals_all"],
    enabled: tab === "approvals",
    queryFn: () => fetchCashVouchers({}),
  });

  const filteredBase = useMemo(() => {
    const s = search.trim().toLowerCase();
    if (!s) return vouchers;
    return vouchers.filter((v) =>
      [v.voucher_no, v.party_name, v.ledger_account_name, v.category, v.sub_type, v.narration, v.reference_no, String(v.amount)]
        .join(" ").toLowerCase().includes(s));
  }, [vouchers, search]);

  const voucherAccessor = (v: CashVoucher, key: string) => {
    if (key === "date") return showDate(v.transaction_date);
    if (key === "voucher_no") return v.voucher_no || "";
    if (key === "type") return v.voucher_type === "RECEIPT" ? "Receipt" : "Payment";
    if (key === "cash_box") return boxById.get(v.cash_box_id)?.name || "";
    if (key === "party") return v.party_name || v.ledger_account_name || "";
    if (key === "category") return v.sub_type || v.category || "";
    if (key === "entered_by") return v.submitted_by_name || "";
    if (key === "amount") return v.amount.toLocaleString("en-IN", { minimumFractionDigits: 2 });
    if (key === "status") return v.status || "";
    return "";
  };

  const filtered = useMemo(
    () => applyColumnFilters(filteredBase, voucherColState, voucherAccessor),
    [filteredBase, voucherColState]
  );
  const voucherOptionsFor = (key: string) =>
    Array.from(new Set(filteredBase.map((v) => voucherAccessor(v, key)))).sort((a, b) => a.localeCompare(b));

  const listTotals = useMemo(() => ({
    approved: filtered.filter((v) => v.status === "Approved").reduce((s, v) => s + v.amount, 0),
    pending: filtered.filter((v) => v.status === "Pending").reduce((s, v) => s + v.amount, 0),
  }), [filtered]);

  const toggle = (id: string) => setExpanded((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["cash_vouchers"] });
    qc.invalidateQueries({ queryKey: ["cash_vouchers_pending"] });
    qc.invalidateQueries({ queryKey: ["cash_vouchers_approvals_all"] });
    qc.invalidateQueries({ queryKey: ["cash_boxes"] });
    qc.invalidateQueries({ queryKey: ["cash_book"] });
    qc.invalidateQueries({ queryKey: ["journal_register"] });
    qc.invalidateQueries({ queryKey: ["ledger_accounts"] });
  };

  // ---- Form -------------------------------------------------------------------------
  const [sheetOpen, setSheetOpen] = useState(false);
  const [formType, setFormType] = useState<CashVoucherType>("RECEIPT");
  const [form, setForm] = useState<FormState>(emptyForm("RECEIPT"));
  const [limitPrompt, setLimitPrompt] = useState<string | null>(null);
  const [limitReason, setLimitReason] = useState("");

  const set = (patch: Partial<FormState>) => setForm((f) => ({ ...f, ...patch }));
  const categories = formType === "RECEIPT" ? CASH_RECEIPT_CATEGORIES : CASH_PAYMENT_CATEGORIES;
  const partyTypes = formType === "RECEIPT" ? RECEIPT_PARTY_TYPES : PAYMENT_PARTY_TYPES;
  const formBox = boxById.get(form.cash_box_id);

  const openNew = (type: CashVoucherType) => {
    setFormType(type);
    setForm(emptyForm(type, postableBoxes.length === 1 ? postableBoxes[0].id : ""));
    setSheetOpen(true);
  };
  const openEdit = (v: CashVoucher) => {
    setFormType(v.voucher_type);
    setForm({
      id: v.id, cash_box_id: v.cash_box_id, transaction_date: v.transaction_date, party_type: v.party_type,
      party_id: v.party_id || "", party_name: v.party_name || "",
      // A party's own ledger is the default; keep an explicitly chosen ledger
      ledger_account_id: ledgers.find((l) => l.id === v.ledger_account_id && !l.is_party_ledger) ? v.ledger_account_id : "",
      category: v.category || "", sub_type: v.sub_type || "", amount: String(v.amount), cost_centre_id: v.cost_centre_id || "",
      project_id: v.project_id || "", reference_no: v.reference_no || "", narration: v.narration || "",
    });
    setSheetOpen(true);
  };

  const buildPayload = (reason?: string) => ({
    id: form.id || null,
    voucher_type: formType,
    transaction_date: form.transaction_date,
    cash_box_id: form.cash_box_id,
    party_type: form.party_type,
    party_id: form.party_type === "Other" ? null : form.party_id || null,
    party_name: form.party_name.trim() || null,
    ledger_account_id: form.ledger_account_id || null,
    category: form.category || null,
    sub_type: form.sub_type || null,
    amount: Number(form.amount || 0),
    cost_centre_id: form.cost_centre_id || null,
    project_id: form.project_id || null,
    project_name: projects.find((p) => p.id === form.project_id)?.project_name || null,
    reference_no: form.reference_no,
    narration: form.narration,
    limit_reason: reason || null,
  });

  const saveMut = useMutation({
    mutationFn: async (reason?: string) => {
      if (!form.cash_box_id) throw new Error("Choose a cash box.");
      if (!(Number(form.amount) > 0)) throw new Error("Enter an amount above zero.");
      if (form.party_type !== "Other" && !form.party_name.trim()) throw new Error(`Select the ${form.party_type.toLowerCase()}.`);
      if (form.party_type === "Other" && !form.ledger_account_id) throw new Error("Select the ledger this amount belongs to.");
      return saveCashVoucher(buildPayload(reason));
    },
    onSuccess: (v) => {
      toast.success(`${v.voucher_no} saved. It reaches the books when Admin / Accounts approve it.`);
      setSheetOpen(false); setLimitPrompt(null); setLimitReason("");
      refresh();
    },
    onError: (err: any) => {
      const e = readCashError(err);
      if (e.limitWarning) { setLimitPrompt(e.limitWarning); return; }
      toast.error(e.message);
    },
  });

  // ---- Approve / reject / cancel / edit approval note ---------------------------------------------------------
  const [action, setAction] = useState<{ kind: "approve" | "reject" | "cancel" | "edit_note"; v: CashVoucher } | null>(null);
  const [actionText, setActionText] = useState("");

  const actionMut = useMutation({
    mutationFn: async () => {
      if (!action) return;
      if (action.kind === "approve") return approveCashVoucher(action.v.id, actionText);
      if (action.kind === "edit_note") {
        const { error } = await (supabase as any)
          .from("cash_vouchers")
          .update({ approval_notes: actionText.trim() || null, updated_at: new Date().toISOString() })
          .eq("id", action.v.id);
        if (error) throw error;
        return;
      }
      if (!actionText.trim()) throw new Error("Enter the reason.");
      if (action.kind === "reject") return rejectCashVoucher(action.v.id, actionText.trim());
      return cancelCashVoucher(action.v.id, actionText.trim());
    },
    onSuccess: () => {
      const label =
        action?.kind === "approve"
          ? "approved and posted to the books"
          : action?.kind === "reject"
          ? "rejected"
          : action?.kind === "edit_note"
          ? "approval note updated"
          : "cancelled";
      toast.success(`${action?.v.voucher_no} ${label}`);
      setAction(null); setActionText("");
      refresh();
    },
    onError: (err: any) => toast.error(readCashError(err).message),
  });

  const canEdit = (v: CashVoucher) => (v.status === "Pending" || v.status === "Rejected") && (isManager || v.submitted_by === myId);
  const canCancel = (v: CashVoucher) => v.status === "Approved" ? isManager : (v.status !== "Cancelled" && (isManager || v.submitted_by === myId));
  const ownVoucher = (v: CashVoucher) => v.submitted_by === myId && !isAdmin;

  // ---- Cash Book -------------------------------------------------------------------------
  const [bookBox, setBookBox] = useState("all");
  const [bookFrom, setBookFrom] = useState(monthStart());
  const [bookTo, setBookTo] = useState(isoDate(new Date()));
  const [showKpis, setShowKpis] = useState(true);

  const { data: book = [], isLoading: bookLoading, error: bookError } = useQuery({
    queryKey: ["cash_book", bookBox, bookFrom, bookTo, boxes.map((b) => b.id).join(",")],
    enabled: tab === "book" && !!bookBox && !!bookFrom && !!bookTo && boxes.length > 0,
    queryFn: async (): Promise<CashBookRow[]> => {
      if (bookBox !== "all") return fetchCashBook(bookBox, bookFrom, bookTo);

      // Fetch all cash boxes in parallel and merge chronologically
      const results = await Promise.all(
        boxes.map(async (b) => ({
          box: b,
          rows: await fetchCashBook(b.id, bookFrom, bookTo),
        }))
      );
      let combinedOpening = 0;
      const entries: CashBookRow[] = [];
      for (const { box, rows } of results) {
        for (const r of rows) {
          if (r.entry_type === "Opening") {
            combinedOpening += Number(r.balance || 0);
          } else {
            entries.push({
              ...r,
              particulars: r.particulars ? `[${box.name}] ${r.particulars}` : `[${box.name}]`,
            });
          }
        }
      }
      entries.sort((a, b) => {
        const d = a.entry_date.localeCompare(b.entry_date);
        if (d !== 0) return d;
        return (a.entry_no || "").localeCompare(b.entry_no || "");
      });
      let running = combinedOpening;
      const merged: CashBookRow[] = [
        {
          sort_no: 0,
          entry_date: bookFrom,
          entry_no: null,
          entry_type: "Opening",
          particulars: "Opening balance (All cash boxes)",
          narration: null,
          receipt: null,
          payment: null,
          balance: combinedOpening,
        },
      ];
      entries.forEach((e, idx) => {
        running += Number(e.receipt || 0) - Number(e.payment || 0);
        merged.push({ ...e, sort_no: idx + 1, balance: running });
      });
      return merged;
    },
  });
  const bookTotals = useMemo(() => {
    const rows = book.filter((r) => r.entry_type !== "Opening");
    return {
      opening: book.find((r) => r.entry_type === "Opening")?.balance ?? 0,
      receipts: rows.reduce((s, r) => s + (r.receipt || 0), 0),
      payments: rows.reduce((s, r) => s + (r.payment || 0), 0),
      closing: book.length ? book[book.length - 1].balance : 0,
    };
  }, [book]);

  const exportBook = () => {
    const boxName = boxById.get(bookBox)?.name || "cash";
    exportRowsToExcel(book.map((r: CashBookRow) => ({
      date: r.entry_date, no: r.entry_no || "", type: r.entry_type, particulars: r.particulars || "",
      narration: r.narration || "", receipt: r.receipt ?? "", payment: r.payment ?? "", balance: r.balance,
    })), [
      { header: "Date", key: "date" }, { header: "Voucher No", key: "no" }, { header: "Type", key: "type" },
      { header: "Particulars", key: "particulars" }, { header: "Narration", key: "narration" },
      { header: "Receipt", key: "receipt" }, { header: "Payment", key: "payment" }, { header: "Balance", key: "balance" },
    ], `cash_book_${boxName.replace(/[^A-Za-z0-9]+/g, "_")}_${bookFrom}_to_${bookTo}.xlsx`);
  };

  // ---- Render helpers ----------------------------------------------------------------------
  const voucherDetails = (v: CashVoucher) => (
    <div className="rounded-md border border-border bg-background p-3 space-y-2 text-xs">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-1">
        <div><span className="text-muted-foreground">Ledger:</span> <b>{v.ledger_account_name || "—"}</b></div>
        <div><span className="text-muted-foreground">Category:</span> {v.category || "—"}{v.sub_type ? ` · ${v.sub_type}` : ""}</div>
        <div><span className="text-muted-foreground">Bill / ref no:</span> {v.reference_no || "—"}</div>
        <div><span className="text-muted-foreground">Cost centre:</span> {v.cost_centre_name || "—"}</div>
        <div><span className="text-muted-foreground">Project:</span> {v.project_name || "—"}</div>
        <div><span className="text-muted-foreground">Entered by:</span> {v.submitted_by_name || "—"} · {format(new Date(v.submitted_at), "dd MMM yyyy, hh:mm a")}</div>
        {v.narration && <div className="sm:col-span-2 lg:col-span-3"><span className="text-muted-foreground">Narration:</span> {v.narration}</div>}
      </div>
      {v.limit_warning && (
        <div className="rounded-md border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/30 px-3 py-2 text-amber-800 dark:text-amber-300">
          <div className="flex items-start gap-1.5"><AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" /><span>{v.limit_warning}</span></div>
          <div className="mt-1"><b>Reason given:</b> {v.limit_reason}</div>
        </div>
      )}
      {v.status === "Approved" && <div className="text-emerald-700 dark:text-emerald-400">Approved by {v.approved_by_name} on {v.approved_at ? format(new Date(v.approved_at), "dd MMM yyyy") : ""}{v.approval_notes ? ` · ${v.approval_notes}` : ""}. Posted to the books as {v.voucher_no}.</div>}
      {v.status === "Rejected" && <div className="text-rose-700 dark:text-rose-400">Rejected by {v.rejected_by_name}: {v.rejection_reason}. Edit and save to send it again.</div>}
      {v.status === "Cancelled" && <div className="text-muted-foreground">Cancelled by {v.cancelled_by_name}: {v.cancel_reason}.</div>}
      <div className="flex flex-wrap justify-end gap-1.5 pt-1">
        {canEdit(v) && <Button size="sm" variant="outline" className="h-7 text-[11px] gap-1" onClick={() => openEdit(v)}><Pencil className="h-3.5 w-3.5" /> Edit</Button>}
        {canCancel(v) && <Button size="sm" variant="outline" className="h-7 text-[11px] gap-1 text-rose-600" onClick={() => { setActionText(""); setAction({ kind: "cancel", v }); }}><Ban className="h-3.5 w-3.5" /> Cancel voucher</Button>}
      </div>
    </div>
  );

  // ---- Render --------------------------------------------------------------------------------
  if (boxesError) {
    return (
      <div className="p-12 text-center text-xs text-rose-600">
        Could not load cash boxes: {(boxesError as any).message}
        <div className="text-muted-foreground mt-1">If this mentions cash_box_summary, run the migration 20261223120000_cash_master_and_cash_vouchers.sql.</div>
      </div>
    );
  }
  if (!boxesLoading && boxes.length === 0) {
    return (
      <div className="p-12 text-center space-y-3 max-w-md mx-auto">
        <div className="h-10 w-10 rounded-full bg-muted flex items-center justify-center mx-auto"><Lock className="h-5 w-5 text-muted-foreground" /></div>
        <div className="font-semibold text-sm">No cash box assigned to you</div>
        <p className="text-xs text-muted-foreground">
          {isManager ? "Create a cash box in Cash Master first." : "Ask Admin / Accounts to add you as custodian or allowed user of a cash box in Cash Master."}
        </p>
      </div>
    );
  }

  const TABS: { key: Tab; label: string; Icon: typeof Wallet; badge?: number; show: boolean }[] = [
    { key: "receipt", label: "Cash Receipt", Icon: ArrowDownLeft, show: true },
    { key: "payment", label: "Cash Payment", Icon: ArrowUpRight, show: true },
    { key: "approvals", label: "Approvals", Icon: ClipboardCheck, badge: pending.length, show: isManager },
    { key: "book", label: "Cash Book", Icon: BookOpen, show: true },
  ];

  const handleVoucherDateRange = (range: DateRange | undefined) => {
    setVoucherDateRange(range);
    if (range?.from) setFromDate(isoDate(range.from));
    else setFromDate(monthStart());
    if (range?.to) setToDate(isoDate(range.to));
    else if (range?.from) setToDate(isoDate(range.from));
    else setToDate(isoDate(new Date()));
  };

  const handleBookDateRange = (range: DateRange | undefined) => {
    setBookDateRange(range);
    if (range?.from) setBookFrom(isoDate(range.from));
    else setBookFrom(monthStart());
    if (range?.to) setBookTo(isoDate(range.to));
    else if (range?.from) setBookTo(isoDate(range.from));
    else setBookTo(isoDate(new Date()));
  };

  const filteredPendingBase = useMemo(() => {
    return allApprovalRows.filter((v) => {
      if (approvalStatusFilter !== "all" && v.status !== approvalStatusFilter) return false;
      if (approvalDateRange?.from) {
        const fromStr = isoDate(approvalDateRange.from);
        const toStr = approvalDateRange.to ? isoDate(approvalDateRange.to) : fromStr;
        if (v.transaction_date < fromStr || v.transaction_date > toStr) return false;
      }
      return true;
    });
  }, [allApprovalRows, approvalStatusFilter, approvalDateRange]);

  const filteredPending = useMemo(
    () => applyColumnFilters(filteredPendingBase, approvalColState, voucherAccessor),
    [filteredPendingBase, approvalColState]
  );
  const approvalOptionsFor = (key: string) =>
    Array.from(new Set(filteredPendingBase.map((v) => voucherAccessor(v, key)))).sort((a, b) => a.localeCompare(b));

  const bookAccessor = (r: CashBookRow, key: string) => {
    if (key === "date") return showDate(r.entry_date);
    if (key === "voucher_no") return r.entry_no || "";
    if (key === "particulars") return r.particulars || "";
    if (key === "narration") return r.narration || "";
    if (key === "receipt") return r.receipt ? r.receipt.toLocaleString("en-IN", { minimumFractionDigits: 2 }) : "";
    if (key === "payment") return r.payment ? r.payment.toLocaleString("en-IN", { minimumFractionDigits: 2 }) : "";
    if (key === "balance") return r.balance.toLocaleString("en-IN", { minimumFractionDigits: 2 });
    return "";
  };
  const filteredBook = useMemo(
    () => applyColumnFilters(book, bookColState, bookAccessor),
    [book, bookColState]
  );
  const bookOptionsFor = (key: string) =>
    Array.from(new Set(book.map((r) => bookAccessor(r, key)))).sort((a, b) => a.localeCompare(b));

  const activeBoxes = boxes.filter((b) => b.status === "Active");
  const totalCashBalance = activeBoxes.reduce((s, b) => s + b.balance, 0);
  const pendingTotalAmount = pending.reduce((s, v) => s + v.amount, 0);
  const overLimitCount = activeBoxes.filter((b) => b.cash_limit > 0 && b.balance > b.cash_limit).length;
  const approvedNetFlow = filtered.reduce(
    (s, v) => (v.status === "Approved" ? s + (v.voucher_type === "RECEIPT" ? v.amount : -v.amount) : s),
    0
  );

  return (
    <div className="min-h-screen bg-background pb-6">
      <div className="p-3.5 sm:p-4 space-y-3 w-full">
        {!sheetOpen && (
        <>
        {/* Top Unified Section Card: Collapsible KPIs + Action Bar */}
        <div className="border border-border rounded-md bg-card shadow-xs p-2.5 sm:p-3 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setShowKpis((s) => !s)}
              className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground transition-colors"
            >
              {showKpis ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              {showKpis ? "Hide summary cards" : "Show summary cards"}
            </button>

            {(tab === "receipt" || tab === "payment") && postableBoxes.length > 0 && (
              <Button size="sm" className="h-8 text-xs gap-1.5 font-semibold px-3 shadow-xs" onClick={() => openNew(tab === "receipt" ? "RECEIPT" : "PAYMENT")}>
                <Plus className="h-3.5 w-3.5" /> New {tab === "receipt" ? "Cash Receipt" : "Cash Payment"}
              </Button>
            )}
          </div>

          {showKpis && (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 pt-1">
              {tab === "book" ? (
                <>
                  <div className="border border-border/70 rounded-md bg-muted/20 dark:bg-muted/10 p-2.5 sm:p-3 flex items-center justify-between">
                    <div className="space-y-0.5 min-w-0">
                      <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider truncate">Opening Balance</p>
                      <p className="text-base sm:text-lg font-bold font-mono text-foreground truncate">{inr(bookTotals.opening)}</p>
                    </div>
                    <div className="h-8 w-8 rounded-md bg-zinc-500/10 flex items-center justify-center text-zinc-500 shrink-0 ml-2">
                      <Wallet className="h-4 w-4" />
                    </div>
                  </div>
                  <div className="border border-border/70 rounded-md bg-muted/20 dark:bg-muted/10 p-2.5 sm:p-3 flex items-center justify-between">
                    <div className="space-y-0.5 min-w-0">
                      <p className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 uppercase tracking-wider truncate">Total Receipts</p>
                      <p className="text-base sm:text-lg font-bold font-mono text-emerald-600 dark:text-emerald-400 truncate">{inr(bookTotals.receipts)}</p>
                    </div>
                    <div className="h-8 w-8 rounded-md bg-emerald-500/10 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0 ml-2">
                      <ArrowDownLeft className="h-4 w-4" />
                    </div>
                  </div>
                  <div className="border border-border/70 rounded-md bg-muted/20 dark:bg-muted/10 p-2.5 sm:p-3 flex items-center justify-between">
                    <div className="space-y-0.5 min-w-0">
                      <p className="text-[10px] font-semibold text-amber-600 dark:text-amber-400 uppercase tracking-wider truncate">Total Payments</p>
                      <p className="text-base sm:text-lg font-bold font-mono text-amber-600 dark:text-amber-400 truncate">{inr(bookTotals.payments)}</p>
                    </div>
                    <div className="h-8 w-8 rounded-md bg-amber-500/10 flex items-center justify-center text-amber-600 dark:text-amber-400 shrink-0 ml-2">
                      <ArrowUpRight className="h-4 w-4" />
                    </div>
                  </div>
                  <div className="border border-border/70 rounded-md bg-muted/20 dark:bg-muted/10 p-2.5 sm:p-3 flex items-center justify-between">
                    <div className="space-y-0.5 min-w-0">
                      <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider truncate">Closing Balance</p>
                      <p className={`text-base sm:text-lg font-bold font-mono truncate ${bookTotals.closing < 0 ? "text-rose-600" : "text-foreground"}`}>{inr(bookTotals.closing)}</p>
                    </div>
                    <div className="h-8 w-8 rounded-md bg-primary/10 flex items-center justify-center text-primary shrink-0 ml-2">
                      <BookOpen className="h-4 w-4" />
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <div className="border border-border/70 rounded-md bg-muted/20 dark:bg-muted/10 p-2.5 sm:p-3 flex items-center justify-between">
                    <div className="space-y-0.5 min-w-0">
                      <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider truncate">Total Cash Balance</p>
                      <p className={`text-base sm:text-lg font-bold font-mono truncate ${totalCashBalance < 0 ? "text-rose-600" : "text-foreground"}`}>
                        {inr(totalCashBalance)}
                      </p>
                      <p className="text-[10px] text-muted-foreground truncate">Across {activeBoxes.length} active cash box{activeBoxes.length === 1 ? "" : "es"}</p>
                    </div>
                    <div className="h-8 w-8 rounded-md bg-primary/10 flex items-center justify-center text-primary shrink-0 ml-2">
                      <Wallet className="h-4 w-4" />
                    </div>
                  </div>

                  <div className="border border-border/70 rounded-md bg-muted/20 dark:bg-muted/10 p-2.5 sm:p-3 flex items-center justify-between">
                    <div className="space-y-0.5 min-w-0">
                      <p className="text-[10px] font-semibold text-amber-600 dark:text-amber-400 uppercase tracking-wider flex items-center gap-1 truncate">
                        <Clock className="h-3 w-3 shrink-0" /> Pending Approvals
                      </p>
                      <p className="text-base sm:text-lg font-bold font-mono text-amber-600 dark:text-amber-400 truncate">
                        {pending.length} <span className="text-xs font-normal text-muted-foreground">({pendingTotalAmount > 0 ? inr(pendingTotalAmount) : "None"})</span>
                      </p>
                      <p className="text-[10px] text-muted-foreground truncate">Awaiting review</p>
                    </div>
                    <div className="h-8 w-8 rounded-md bg-amber-500/10 flex items-center justify-center text-amber-600 dark:text-amber-400 shrink-0 ml-2">
                      <Clock className="h-4 w-4" />
                    </div>
                  </div>

                  <div className="border border-border/70 rounded-md bg-muted/20 dark:bg-muted/10 p-2.5 sm:p-3 flex items-center justify-between">
                    <div className="space-y-0.5 min-w-0">
                      <p className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 uppercase tracking-wider flex items-center gap-1 truncate">
                        <CheckCircle2 className="h-3 w-3 shrink-0" /> Over Cash Limit
                      </p>
                      <p className={`text-base sm:text-lg font-bold font-mono truncate ${overLimitCount > 0 ? "text-rose-600" : "text-emerald-600 dark:text-emerald-400"}`}>
                        {overLimitCount}
                      </p>
                      <p className="text-[10px] text-muted-foreground truncate">{overLimitCount > 0 ? "Boxes above holding limit" : "All boxes within limit"}</p>
                    </div>
                    <div className={`h-8 w-8 rounded-md flex items-center justify-center shrink-0 ml-2 ${overLimitCount > 0 ? "bg-rose-500/10 text-rose-600" : "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"}`}>
                      <AlertTriangle className="h-4 w-4" />
                    </div>
                  </div>

                  <div className="border border-border/70 rounded-md bg-muted/20 dark:bg-muted/10 p-2.5 sm:p-3 flex items-center justify-between">
                    <div className="space-y-0.5 min-w-0">
                      <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider truncate">Net Cash Flow</p>
                      <p className={`text-base sm:text-lg font-bold font-mono truncate ${approvedNetFlow >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}`}>
                        {inr(approvedNetFlow)}
                      </p>
                      <p className="text-[10px] text-muted-foreground truncate">{filtered.length} matching vouchers</p>
                    </div>
                    <div className="h-8 w-8 rounded-md bg-blue-500/10 flex items-center justify-center text-blue-600 dark:text-blue-400 shrink-0 ml-2">
                      <BookOpen className="h-4 w-4" />
                    </div>
                  </div>
                </>
              )}
            </div>
          )}
        </div>

      {/* Receipt / Payment lists */}
      {(tab === "receipt" || tab === "payment") && (
        <>
          <div className="bg-card border border-border rounded-md p-2.5 sm:p-3 shadow-xs flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-64">
              <Search className="h-3.5 w-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search voucher, party, ledger, amount…" className="h-8 pl-8 text-xs bg-background" />
            </div>
            <DateRangePicker
              date={voucherDateRange}
              setDate={handleVoucherDateRange}
              placeholder="Select date range"
              className="h-8"
            />
            <Select value={boxFilter} onValueChange={setBoxFilter}>
              <SelectTrigger className="h-8 w-44 text-xs bg-background"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all" className="text-xs">All cash boxes</SelectItem>
                {boxes.map((b) => <SelectItem key={b.id} value={b.id} className="text-xs">{b.name}</SelectItem>)}
              </SelectContent>
            </Select>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="h-8 w-36 text-xs bg-background"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all" className="text-xs">All status</SelectItem>
                {["Pending", "Approved", "Rejected", "Cancelled"].map((s) => <SelectItem key={s} value={s} className="text-xs">{s}</SelectItem>)}
              </SelectContent>
            </Select>
            <span className="ml-auto text-xs text-muted-foreground">
              Approved <b className="text-foreground font-mono">{inr(listTotals.approved)}</b> · Pending <b className="text-amber-700 dark:text-amber-400 font-mono">{inr(listTotals.pending)}</b>
            </span>
          </div>

          <div className="border border-border rounded-lg bg-card overflow-hidden shadow-xs">
            {vouchersLoading ? (
              <div className="p-12 text-center text-xs text-muted-foreground">Loading…</div>
            ) : filtered.length === 0 ? (
              <div className="p-12 text-center space-y-2">
                <div className="font-semibold text-sm">No {tab === "receipt" ? "cash receipts" : "cash payments"} in this period</div>
                {postableBoxes.length > 0 && (
                  <Button size="sm" onClick={() => openNew(tab === "receipt" ? "RECEIPT" : "PAYMENT")} className="gap-1.5 text-xs font-semibold">
                    <Plus className="h-3.5 w-3.5" /> New {tab === "receipt" ? "Cash Receipt" : "Cash Payment"}
                  </Button>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left border-collapse border-b border-border">
                  <thead className="bg-muted/50 border-b border-border font-bold uppercase tracking-wider text-[11px] whitespace-nowrap">
                    <tr>
                      <th className="py-2.5 px-2 w-8 border-r border-border"></th>
                      <th className="py-2.5 px-2.5 w-12 text-center border-r border-border">S.No</th>
                      <th className="py-2.5 px-3 border-r border-border">
                        <ColumnFilterHeader label="Date" columnKey="date" options={voucherOptionsFor("date")} state={voucherColState} onStateChange={setVoucherColState} />
                      </th>
                      <th className="py-2.5 px-3 border-r border-border">
                        <ColumnFilterHeader label="Voucher No" columnKey="voucher_no" options={voucherOptionsFor("voucher_no")} state={voucherColState} onStateChange={setVoucherColState} />
                      </th>
                      <th className="py-2.5 px-3 border-r border-border">
                        <ColumnFilterHeader label="Cash box" columnKey="cash_box" options={voucherOptionsFor("cash_box")} state={voucherColState} onStateChange={setVoucherColState} />
                      </th>
                      <th className="py-2.5 px-3 border-r border-border">
                        <ColumnFilterHeader label={tab === "receipt" ? "Received from" : "Paid to"} columnKey="party" options={voucherOptionsFor("party")} state={voucherColState} onStateChange={setVoucherColState} />
                      </th>
                      <th className="py-2.5 px-3 border-r border-border">
                        <ColumnFilterHeader label="Category" columnKey="category" options={voucherOptionsFor("category")} state={voucherColState} onStateChange={setVoucherColState} />
                      </th>
                      <th className="py-2.5 px-3 text-right border-r border-border">
                        <div className="flex justify-end">
                          <ColumnFilterHeader label="Amount (₹)" columnKey="amount" options={voucherOptionsFor("amount")} state={voucherColState} onStateChange={setVoucherColState} />
                        </div>
                      </th>
                      <th className="py-2.5 px-3 text-center">
                        <div className="flex justify-center">
                          <ColumnFilterHeader label="Status" columnKey="status" options={voucherOptionsFor("status")} state={voucherColState} onStateChange={setVoucherColState} />
                        </div>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {filtered.map((v, idx) => {
                      const open = expanded.has(v.id);
                      return (
                        <Fragment key={v.id}>
                          <tr onClick={() => toggle(v.id)} className={`cursor-pointer ${open ? "bg-muted/30" : "hover:bg-muted/30"} ${v.status === "Cancelled" ? "text-muted-foreground" : ""}`}>
                            <td className="py-2 px-2 text-center text-muted-foreground border-r border-border">{open ? <ChevronDown className="h-3.5 w-3.5 inline" /> : <ChevronRight className="h-3.5 w-3.5 inline" />}</td>
                            <td className="py-2 px-2.5 text-center font-mono text-muted-foreground border-r border-border">{idx + 1}</td>
                            <td className="py-2 px-3 font-mono whitespace-nowrap border-r border-border">{showDate(v.transaction_date)}</td>
                            <td className={`py-2 px-3 font-mono font-bold whitespace-nowrap border-r border-border ${v.status === "Cancelled" ? "line-through" : ""}`}>
                              {v.voucher_no}
                              {v.limit_warning && <AlertTriangle className="h-3.5 w-3.5 inline ml-1 text-amber-500" />}
                            </td>
                            <td className="py-2 px-3 whitespace-nowrap border-r border-border">{boxById.get(v.cash_box_id)?.name || "—"}</td>
                            <td className="py-2 px-3 max-w-[240px] border-r border-border">
                              <div className="truncate font-medium">{v.party_name || v.ledger_account_name || "—"}</div>
                              <div className="text-[10px] text-muted-foreground">{v.party_type === "Other" ? v.ledger_account_name : v.party_type}</div>
                            </td>
                            <td className="py-2 px-3 max-w-[200px] truncate text-muted-foreground border-r border-border">{v.sub_type || v.category || "—"}</td>
                            <td className="py-2 px-3 text-right font-mono font-bold whitespace-nowrap border-r border-border">{v.amount.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</td>
                            <td className="py-2 px-3 text-center"><span className={`inline-flex px-2 py-0.5 rounded-md text-[10px] font-semibold ${STATUS_STYLE[v.status]}`}>{v.status}</span></td>
                          </tr>
                          {open && (
                            <tr className="bg-muted/20"><td></td><td colSpan={8} className="py-3 pr-4">{voucherDetails(v)}</td></tr>
                          )}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {/* Approvals (Table layout matching Bank Reconciliation) */}
      {tab === "approvals" && isManager && (
        <div className="space-y-3">
          <div className="bg-card border border-border rounded-md p-2.5 sm:p-3 shadow-xs flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <DateRangePicker
                date={approvalDateRange}
                setDate={setApprovalDateRange}
                placeholder="Filter by date range"
                className="h-8"
              />
              <Select value={approvalStatusFilter} onValueChange={setApprovalStatusFilter}>
                <SelectTrigger className="h-8 w-36 text-xs bg-background"><SelectValue placeholder="All Status" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all" className="text-xs">All Status</SelectItem>
                  <SelectItem value="Pending" className="text-xs">Pending</SelectItem>
                  <SelectItem value="Approved" className="text-xs">Approved</SelectItem>
                  <SelectItem value="Rejected" className="text-xs">Rejected</SelectItem>
                  <SelectItem value="Cancelled" className="text-xs">Cancelled</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <span className="text-xs text-muted-foreground">
              {filteredPending.length} voucher{filteredPending.length === 1 ? "" : "s"}
            </span>
          </div>

          <div className="border border-border rounded-md bg-card overflow-hidden shadow-xs">
            {filteredPending.length === 0 ? (
              <div className="p-12 text-center space-y-2">
                <CheckCircle2 className="h-8 w-8 text-emerald-500 mx-auto" />
                <div className="font-semibold text-sm">No matching vouchers</div>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse border-b border-border">
                  <thead className="bg-muted/50 border-b border-border">
                    <tr className="border-b border-border text-[11px] font-bold uppercase tracking-wider text-black dark:text-zinc-100 whitespace-nowrap">
                      <th className="py-2 px-2.5 border-r border-border text-center w-12">S.No</th>
                      <th className="py-2 px-3 border-r border-border text-left">
                        <ColumnFilterHeader label="Type" columnKey="type" options={approvalOptionsFor("type")} state={approvalColState} onStateChange={setApprovalColState} />
                      </th>
                      <th className="py-2 px-3 border-r border-border text-left">
                        <ColumnFilterHeader label="Voucher No" columnKey="voucher_no" options={approvalOptionsFor("voucher_no")} state={approvalColState} onStateChange={setApprovalColState} />
                      </th>
                      <th className="py-2 px-3 border-r border-border text-left">
                        <ColumnFilterHeader label="Date" columnKey="date" options={approvalOptionsFor("date")} state={approvalColState} onStateChange={setApprovalColState} />
                      </th>
                      <th className="py-2 px-3 border-r border-border text-left">
                        <ColumnFilterHeader label="Cash Box" columnKey="cash_box" options={approvalOptionsFor("cash_box")} state={approvalColState} onStateChange={setApprovalColState} />
                      </th>
                      <th className="py-2 px-3 border-r border-border text-left">
                        <ColumnFilterHeader label="Party / Ledger" columnKey="party" options={approvalOptionsFor("party")} state={approvalColState} onStateChange={setApprovalColState} />
                      </th>
                      <th className="py-2 px-3 border-r border-border text-left">
                        <ColumnFilterHeader label="Category / Narration" columnKey="category" options={approvalOptionsFor("category")} state={approvalColState} onStateChange={setApprovalColState} />
                      </th>
                      <th className="py-2 px-3 border-r border-border text-right">
                        <div className="flex justify-end">
                          <ColumnFilterHeader label="Amount (₹)" columnKey="amount" options={approvalOptionsFor("amount")} state={approvalColState} onStateChange={setApprovalColState} />
                        </div>
                      </th>
                      <th className="py-2 px-3 border-r border-border text-center w-24">
                        <div className="flex justify-center">
                          <ColumnFilterHeader label="Status" columnKey="status" options={approvalOptionsFor("status")} state={approvalColState} onStateChange={setApprovalColState} />
                        </div>
                      </th>
                      <th className="py-2 px-3 text-center w-44">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {filteredPending.map((v, idx) => {
                      const lowBalance = v.voucher_type === "PAYMENT" && (boxById.get(v.cash_box_id)?.balance ?? 0) < v.amount;
                      return (
                        <tr key={v.id} className="hover:bg-muted/30 transition-colors">
                          <td className="py-2 px-2.5 border-r border-border text-center font-mono text-muted-foreground">{idx + 1}</td>
                          <td className="py-2 px-3 border-r border-border whitespace-nowrap">
                            <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-semibold ${v.voucher_type === "RECEIPT" ? "bg-emerald-500/10 text-emerald-700 border-emerald-300/40" : "bg-amber-500/10 text-amber-700 border-amber-300/40"}`}>
                              {v.voucher_type === "RECEIPT" ? <ArrowDownLeft className="h-3 w-3" /> : <ArrowUpRight className="h-3 w-3" />}
                              {v.voucher_type === "RECEIPT" ? "Receipt" : "Payment"}
                            </span>
                          </td>
                          <td className="py-2 px-3 border-r border-border font-mono font-bold whitespace-nowrap">
                            {v.voucher_no}
                            {v.limit_warning && <AlertTriangle className="h-3.5 w-3.5 inline ml-1 text-amber-500" />}
                          </td>
                          <td className="py-2 px-3 border-r border-border font-mono whitespace-nowrap">{showDate(v.transaction_date)}</td>
                          <td className="py-2 px-3 border-r border-border whitespace-nowrap">{boxById.get(v.cash_box_id)?.name || "—"}</td>
                          <td className="py-2 px-3 border-r border-border max-w-[220px]">
                            <div className="font-medium truncate">{v.party_name || v.ledger_account_name || "—"}</div>
                            <div className="text-[10px] text-muted-foreground truncate">{v.ledger_account_name || v.party_type}</div>
                          </td>
                          <td className="py-2 px-3 border-r border-border max-w-[240px]">
                            <div className="truncate text-foreground">{v.sub_type || v.category || "—"}</div>
                            {v.narration && <div className="text-[10px] text-muted-foreground truncate">{v.narration}</div>}
                            {v.approval_notes && (
                              <div className="text-[10px] text-emerald-700 dark:text-emerald-400 truncate">Approval note: {v.approval_notes}</div>
                            )}
                            {v.limit_warning && (
                              <div className="text-[10px] text-amber-700 dark:text-amber-400 truncate">Limit reason: {v.limit_reason}</div>
                            )}
                            {lowBalance && v.status === "Pending" && (
                              <div className="text-[10px] text-rose-600 truncate">Low balance: {inr(boxById.get(v.cash_box_id)?.balance ?? 0)}</div>
                            )}
                          </td>
                          <td className="py-2 px-3 border-r border-border text-right font-mono font-bold whitespace-nowrap">
                            {v.amount.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                          </td>
                          <td className="py-2 px-3 border-r border-border text-center">
                            <span className={`inline-flex px-2 py-0.5 rounded-md text-[10px] font-semibold ${STATUS_STYLE[v.status]}`}>
                              {v.status}
                            </span>
                          </td>
                          <td className="py-2 px-3 text-center whitespace-nowrap">
                            <div className="flex items-center justify-center gap-1.5">
                              {v.status === "Pending" ? (
                                <>
                                  <Button size="sm" variant="outline" className="h-7 px-2 text-[11px] gap-1" onClick={() => { setActionText(""); setAction({ kind: "reject", v }); }}>
                                    <XCircle className="h-3 w-3" /> Reject
                                  </Button>
                                  <Button
                                    size="sm"
                                    className="h-7 px-2 text-[11px] gap-1"
                                    disabled={ownVoucher(v)}
                                    title={ownVoucher(v) ? "Another Admin / Accounts user must approve your own voucher" : undefined}
                                    onClick={() => { setActionText(""); setAction({ kind: "approve", v }); }}
                                  >
                                    <CheckCircle2 className="h-3 w-3" /> Approve
                                  </Button>
                                </>
                              ) : v.status === "Approved" ? (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-7 px-2 text-[11px] gap-1"
                                  onClick={() => { setActionText(v.approval_notes || ""); setAction({ kind: "edit_note", v }); }}
                                >
                                  <Pencil className="h-3 w-3" /> Edit Note
                                </Button>
                              ) : (
                                <span className="text-[11px] text-muted-foreground">—</span>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Cash Book */}
      {tab === "book" && (
        <>
          <div className="bg-card border border-border rounded-md p-2.5 sm:p-3 shadow-xs flex flex-wrap items-center gap-2">
            <Select value={bookBox} onValueChange={setBookBox}>
              <SelectTrigger className="h-8 w-52 text-xs bg-background"><SelectValue placeholder="All Cash Boxes" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all" className="text-xs font-semibold">All Cash Boxes</SelectItem>
                {boxes.map((b) => <SelectItem key={b.id} value={b.id} className="text-xs">{b.name}</SelectItem>)}
              </SelectContent>
            </Select>
            <DateRangePicker
              date={bookDateRange}
              setDate={handleBookDateRange}
              placeholder="Select date range"
              className="h-8"
            />
            <Button size="sm" variant="ghost" className="h-8 text-xs gap-1" onClick={() => { const r = { from: new Date(`${monthStart()}T00:00:00`), to: new Date() }; setBookDateRange(r); setBookFrom(monthStart()); setBookTo(isoDate(new Date())); }}><RotateCcw className="h-3 w-3" /> This month</Button>
            <Button size="sm" variant="outline" className="h-8 text-xs gap-1.5 ml-auto" disabled={book.length === 0} onClick={exportBook}><Download className="h-3.5 w-3.5" /> Export</Button>
          </div>

          <div className="border border-border rounded-md bg-card overflow-hidden shadow-xs">
            {bookLoading ? (
              <div className="p-12 text-center text-xs text-muted-foreground">Loading cash book…</div>
            ) : bookError ? (
              <div className="p-12 text-center text-xs text-rose-600">{(bookError as any).message}</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left border-collapse border-b border-border">
                  <thead className="bg-muted/50 border-b border-border font-bold uppercase tracking-wider text-[11px] whitespace-nowrap">
                    <tr>
                      <th className="py-2.5 px-2.5 w-12 text-center border-r border-border">S.No</th>
                      <th className="py-2.5 px-3 border-r border-border">
                        <ColumnFilterHeader label="Date" columnKey="date" options={bookOptionsFor("date")} state={bookColState} onStateChange={setBookColState} />
                      </th>
                      <th className="py-2.5 px-3 border-r border-border">
                        <ColumnFilterHeader label="Voucher No" columnKey="voucher_no" options={bookOptionsFor("voucher_no")} state={bookColState} onStateChange={setBookColState} />
                      </th>
                      <th className="py-2.5 px-3 border-r border-border">
                        <ColumnFilterHeader label="Particulars" columnKey="particulars" options={bookOptionsFor("particulars")} state={bookColState} onStateChange={setBookColState} />
                      </th>
                      <th className="py-2.5 px-3 border-r border-border">
                        <ColumnFilterHeader label="Narration" columnKey="narration" options={bookOptionsFor("narration")} state={bookColState} onStateChange={setBookColState} />
                      </th>
                      <th className="py-2.5 px-3 text-right border-r border-border">
                        <div className="flex justify-end">
                          <ColumnFilterHeader label="Receipt (₹)" columnKey="receipt" options={bookOptionsFor("receipt")} state={bookColState} onStateChange={setBookColState} />
                        </div>
                      </th>
                      <th className="py-2.5 px-3 text-right border-r border-border">
                        <div className="flex justify-end">
                          <ColumnFilterHeader label="Payment (₹)" columnKey="payment" options={bookOptionsFor("payment")} state={bookColState} onStateChange={setBookColState} />
                        </div>
                      </th>
                      <th className="py-2.5 px-3 text-right">
                        <div className="flex justify-end">
                          <ColumnFilterHeader label="Balance (₹)" columnKey="balance" options={bookOptionsFor("balance")} state={bookColState} onStateChange={setBookColState} />
                        </div>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {filteredBook.map((r, idx) => (
                      <tr key={`${r.sort_no}-${r.entry_no}`} className={r.entry_type === "Opening" ? "bg-muted/30 font-semibold" : ""}>
                        <td className="py-2 px-2.5 text-center font-mono text-muted-foreground border-r border-border">{idx + 1}</td>
                        <td className="py-2 px-3 font-mono whitespace-nowrap border-r border-border">{showDate(r.entry_date)}</td>
                        <td className="py-2 px-3 font-mono whitespace-nowrap border-r border-border">{r.entry_no || ""}<div className="text-[10px] text-muted-foreground font-sans">{r.entry_type !== "Opening" ? r.entry_type : ""}</div></td>
                        <td className="py-2 px-3 max-w-[260px] truncate border-r border-border">{r.particulars}</td>
                        <td className="py-2 px-3 max-w-[320px] truncate text-muted-foreground border-r border-border">{r.narration}</td>
                        <td className="py-2 px-3 text-right font-mono text-emerald-700 dark:text-emerald-400 border-r border-border">{r.receipt ? r.receipt.toLocaleString("en-IN", { minimumFractionDigits: 2 }) : ""}</td>
                        <td className="py-2 px-3 text-right font-mono text-amber-700 dark:text-amber-400 border-r border-border">{r.payment ? r.payment.toLocaleString("en-IN", { minimumFractionDigits: 2 }) : ""}</td>
                        <td className={`py-2 px-3 text-right font-mono font-bold ${r.balance < 0 ? "text-rose-600" : ""}`}>{r.balance.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="px-3 py-2 text-[11px] text-muted-foreground border-t border-border">
                  From the books: approved cash vouchers, contra (cash deposited / withdrawn) and reversals. Pending vouchers are not included.
                </p>
              </div>
            )}
          </div>
        </>
      )}

        </>
        )}

      {/* New / edit voucher (inline full-width view so Sidebar & Topbar stay visible) */}
      {sheetOpen && (
        <div className="flex flex-col space-y-3">
          <div className="px-4 py-2.5 border border-border rounded-md bg-card flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Button type="button" variant="outline" size="sm" className="h-8 text-xs gap-1.5" onClick={() => setSheetOpen(false)}>
                <ArrowLeft className="h-3.5 w-3.5" /> Back
              </Button>
              <h2 className="flex items-center gap-2 text-base font-bold text-foreground">
                {formType === "RECEIPT" ? <ArrowDownLeft className="h-5 w-5 text-emerald-600" /> : <ArrowUpRight className="h-5 w-5 text-amber-600" />}
                {form.id ? "Edit" : "New"} {formType === "RECEIPT" ? "Cash Receipt" : "Cash Payment"}
              </h2>
            </div>
          </div>

          <div className="p-4 sm:p-6 flex-1 overflow-y-auto space-y-4 text-xs w-full">
            <div className="border border-border rounded-md bg-card p-4 sm:p-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Cash box *</label>
                <Select value={form.cash_box_id} onValueChange={(v) => set({ cash_box_id: v })}>
                  <SelectTrigger className="h-9 text-xs bg-background"><SelectValue placeholder="Choose cash box" /></SelectTrigger>
                  <SelectContent>{postableBoxes.map((b) => <SelectItem key={b.id} value={b.id} className="text-xs">{b.name} · {inr(b.balance)}</SelectItem>)}</SelectContent>
                </Select>
                {formBox && formType === "PAYMENT" && Number(form.amount) > formBox.balance - formBox.pending_payments && (
                  <p className="text-[11px] text-amber-700 dark:text-amber-400">Balance {inr(formBox.balance)}, already pending {inr(formBox.pending_payments)}. This payment cannot be approved until enough cash is in the box.</p>
                )}
              </div>
              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Date *</label>
                <Input type="date" value={form.transaction_date} onChange={(e) => set({ transaction_date: e.target.value })} className="h-9 font-mono bg-background" />
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{formType === "RECEIPT" ? "Received from" : "Paid to"}</label>
                <Select value={form.party_type} onValueChange={(v) => set({ party_type: v as CashPartyType, party_id: "", party_name: "", ledger_account_id: "" })}>
                  <SelectTrigger className="h-9 text-xs bg-background"><SelectValue /></SelectTrigger>
                  <SelectContent>{partyTypes.map((t) => <SelectItem key={t} value={t} className="text-xs">{t === "Other" ? "Other (no party ledger)" : t}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  {form.party_type === "Other" ? "Name (optional)" : `${form.party_type} *`}
                </label>
                {form.party_type === "Other" ? (
                  <Input value={form.party_name} onChange={(e) => set({ party_name: e.target.value })} placeholder={formType === "RECEIPT" ? "e.g. Scrap buyer" : "e.g. Indian Oil bunk"} className="h-9 bg-background" />
                ) : (
                  <PartyPicker options={partyOptions(form.party_type)} value={form.party_id} label={form.party_type}
                    onChange={(o) => set({ party_id: o?.id || "", party_name: o?.name || "", ledger_account_id: "" })} />
                )}
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Category</label>
                <Select value={form.category || "none"} onValueChange={(v) => set({ category: v === "none" ? "" : v, sub_type: "" })}>
                  <SelectTrigger className="h-9 text-xs bg-background"><SelectValue placeholder="Category" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none" className="text-xs">—</SelectItem>
                    {Object.keys(categories).map((c) => <SelectItem key={c} value={c} className="text-xs">{c}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Sub-type</label>
                <Select value={form.sub_type || "none"} onValueChange={(v) => set({ sub_type: v === "none" ? "" : v })} disabled={!form.category}>
                  <SelectTrigger className="h-9 text-xs bg-background"><SelectValue placeholder="Sub-type" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none" className="text-xs">—</SelectItem>
                    {(categories[form.category] || []).map((s) => <SelectItem key={s} value={s} className="text-xs">{s}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>

              <div className="sm:col-span-2">
                <LedgerAccountSelect ledgers={ledgers} value={form.ledger_account_id} onChange={(id) => set({ ledger_account_id: id })}
                  partyType={form.party_type} partyName={form.party_type === "Other" ? "" : form.party_name}
                  label={formType === "RECEIPT" ? "Credit ledger (Particulars)" : "Debit ledger (Particulars)"} />
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Amount (₹) *</label>
                <Input type="number" min="0" step="0.01" inputMode="decimal" value={form.amount} onChange={(e) => set({ amount: e.target.value })} placeholder="0.00" className="h-9 font-mono text-right bg-background" />
              </div>
              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Bill / reference no</label>
                <Input value={form.reference_no} onChange={(e) => set({ reference_no: e.target.value })} placeholder="e.g. Bill 1452" className="h-9 bg-background" />
              </div>
              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Cost centre</label>
                <Select value={form.cost_centre_id || "none"} onValueChange={(v) => set({ cost_centre_id: v === "none" ? "" : v })}>
                  <SelectTrigger className="h-9 text-xs bg-background"><SelectValue placeholder="None" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none" className="text-xs">None</SelectItem>
                    {costCentres.map((c) => <SelectItem key={c.id} value={c.id} className="text-xs">{c.cost_centre}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Project</label>
                <Select value={form.project_id || "none"} onValueChange={(v) => set({ project_id: v === "none" ? "" : v })}>
                  <SelectTrigger className="h-9 text-xs bg-background"><SelectValue placeholder="None" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none" className="text-xs">None</SelectItem>
                    {projects.map((p) => <SelectItem key={p.id} value={p.id} className="text-xs">{p.project_name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5 sm:col-span-2 lg:col-span-3">
                <label className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Narration</label>
                <Textarea value={form.narration} onChange={(e) => set({ narration: e.target.value })} rows={2} className="text-xs resize-none bg-background"
                  placeholder={formType === "RECEIPT" ? "e.g. Scrap steel sold, 420 kg" : "e.g. Diesel for forklift, 30 litres"} />
              </div>
              </div>
            </div>
          </div>

          <div className="px-4 sm:px-6 py-3 border-t border-border bg-card flex items-center justify-between gap-3">
            <span className="text-sm font-bold font-mono">{inr(Number(form.amount || 0))}</span>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={() => setSheetOpen(false)}>Cancel</Button>
              <Button size="sm" className="font-semibold" disabled={saveMut.isPending} onClick={() => saveMut.mutate(undefined)}>
                {saveMut.isPending ? "Saving…" : "Save & send for approval"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Cash limit reason */}
      <Dialog open={!!limitPrompt} onOpenChange={(o) => { if (!o) { setLimitPrompt(null); setLimitReason(""); } }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-amber-700 dark:text-amber-400"><AlertTriangle className="h-5 w-5" /> Cash limit</DialogTitle>
            <DialogDescription className="text-xs pt-1 text-foreground">{limitPrompt}</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <label className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Reason for paying / receiving in cash *</label>
            <Textarea value={limitReason} onChange={(e) => setLimitReason(e.target.value)} rows={3} className="text-xs resize-none"
              placeholder="e.g. Vendor has no bank account; urgent purchase for mould repair" />
            <p className="text-[11px] text-muted-foreground">Saved with the voucher, shown to the approver and kept in the audit log.</p>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => { setLimitPrompt(null); setLimitReason(""); }}>Go back</Button>
            <Button size="sm" disabled={!limitReason.trim() || saveMut.isPending} onClick={() => saveMut.mutate(limitReason.trim())}>Save with reason</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Approve / reject / cancel / edit note */}
      <Dialog open={!!action} onOpenChange={(o) => { if (!o) { setAction(null); setActionText(""); } }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {action?.kind === "approve" ? (
                <CheckCircle2 className="h-5 w-5 text-emerald-600" />
              ) : action?.kind === "edit_note" ? (
                <Pencil className="h-4 w-4 text-primary" />
              ) : action?.kind === "reject" ? (
                <XCircle className="h-5 w-5 text-rose-600" />
              ) : (
                <Ban className="h-5 w-5 text-rose-600" />
              )}
              {action?.kind === "approve"
                ? "Approve"
                : action?.kind === "edit_note"
                ? "Edit Approval Note"
                : action?.kind === "reject"
                ? "Reject"
                : "Cancel"}{" "}
              {action?.v.voucher_no}
            </DialogTitle>
            <DialogDescription className="text-xs pt-1">
              {action?.kind === "approve" && "Posts the entry to the books with the same number and updates the cash box balance."}
              {action?.kind === "edit_note" && "Updates the approval narration/notes saved on this approved voucher."}
              {action?.kind === "reject" && "Sends it back to the person who entered it. Nothing is posted."}
              {action?.kind === "cancel" && (action.v.status === "Approved"
                ? "Posts a reversal in the books. The voucher stays in the list as Cancelled."
                : "Withdraws the voucher. Nothing was posted, so nothing is reversed.")}
            </DialogDescription>
          </DialogHeader>
          {action && (
            <div className="rounded-md border border-border bg-muted/30 px-3 py-2 text-xs flex justify-between gap-3">
              <span className="min-w-0 truncate">{showDate(action.v.transaction_date)} · {action.v.party_name || action.v.ledger_account_name}</span>
              <b className="font-mono whitespace-nowrap">{inr(action.v.amount)}</b>
            </div>
          )}
          <div className="space-y-1.5">
            <label className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              {action?.kind === "approve" || action?.kind === "edit_note" ? "Notes / Narration (optional)" : "Reason *"}
            </label>
            <Textarea value={actionText} onChange={(e) => setActionText(e.target.value)} rows={2} className="text-xs resize-none" />
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => { setAction(null); setActionText(""); }}>Back</Button>
            <Button
              size="sm"
              variant={action?.kind === "approve" || action?.kind === "edit_note" ? "default" : "destructive"}
              disabled={actionMut.isPending || (action?.kind !== "approve" && action?.kind !== "edit_note" && !actionText.trim())}
              onClick={() => actionMut.mutate()}
            >
              {actionMut.isPending
                ? "Saving…"
                : action?.kind === "approve"
                ? "Approve & post"
                : action?.kind === "edit_note"
                ? "Save note"
                : action?.kind === "reject"
                ? "Reject"
                : "Cancel voucher"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      </div>
    </div>
  );
}
