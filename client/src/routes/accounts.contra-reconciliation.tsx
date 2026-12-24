import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { format } from "date-fns";
import type { DateRange } from "react-day-picker";
import { DateRangePicker } from "@/components/ui/date-range-picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import {
  ColumnFilterHeader,
  applyColumnFilters,
  emptyColumnFilterState,
  type ColumnFilterState,
} from "@/components/ui/column-filter";
import {
  ArrowRightLeft, CheckCircle2, XCircle, Clock, Search, ShieldCheck, Ban, Download,
} from "lucide-react";
import { exportRowsToExcel } from "@/lib/excel";

export const Route = createFileRoute("/accounts/contra-reconciliation")({
  head: () => ({ meta: [{ title: "Contra Reconciliation · Precast ERP" }] }),
  component: ContraReconciliationPage,
});

type ContraRow = {
  id: string;
  contra_no: string;
  contra_type: string;
  transaction_date: string;
  value_date: string | null;
  amount: number;
  source_bank_name: string | null;
  destination_bank_name: string | null;
  ledger_debit: string | null;
  ledger_credit: string | null;
  transfer_ref_no: string | null;
  deposit_ref_no: string | null;
  utr_no: string | null;
  cheque_no: string | null;
  purpose: string | null;
  remarks: string | null;
  status: string;
  created_by: string | null;
};

const inr = (n: number) =>
  `₹ ${Number(n || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const showDate = (d: string | null) =>
  d ? format(new Date(`${d.slice(0, 10)}T00:00:00`), "dd MMM yyyy") : "—";

const isoDate = (d: Date) => format(d, "yyyy-MM-dd");

const typeLabel = (t: string) => {
  if (t === "CASH_DEPOSIT") return "Cash Deposit";
  if (t === "CASH_WITHDRAWAL") return "Cash Withdrawal";
  if (t === "ACCOUNT_TRANSFER") return "Account Transfer";
  return t || "—";
};

const refOf = (r: ContraRow) =>
  r.utr_no || r.transfer_ref_no || r.deposit_ref_no || r.cheque_no || "—";

const statusBadge = (s: string) => {
  if (s === "Confirmed" || s === "Reconciled") {
    return "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400";
  }
  if (s === "Pending") {
    return "bg-amber-500/15 text-amber-700 dark:text-amber-400";
  }
  return "bg-rose-500/15 text-rose-700 dark:text-rose-400";
};

function ContraReconciliationPage() {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [dateRange, setDateRange] = useState<DateRange | undefined>(undefined);
  const [colState, setColState] = useState<ColumnFilterState>(emptyColumnFilterState);
  const [action, setAction] = useState<{ kind: "confirm" | "cancel"; row: ContraRow } | null>(null);
  const [reason, setReason] = useState("");

  const { data: rows = [], isLoading } = useQuery<ContraRow[]>({
    queryKey: ["contra_reconciliation"],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("contra_vouchers")
        .select(
          "id, contra_no, contra_type, transaction_date, value_date, amount, source_bank_name, destination_bank_name, ledger_debit, ledger_credit, transfer_ref_no, deposit_ref_no, utr_no, cheque_no, purpose, remarks, status, created_by"
        )
        .order("transaction_date", { ascending: false })
        .order("contra_no", { ascending: false });
      if (error) throw error;
      return (data || []).map((r: any) => ({ ...r, amount: Number(r.amount || 0) }));
    },
  });

  const updateStatusMut = useMutation({
    mutationFn: async ({ row, nextStatus, note }: { row: ContraRow; nextStatus: string; note: string }) => {
      const updatedRemarks = note.trim()
        ? [row.remarks, `${nextStatus}: ${note.trim()}`].filter(Boolean).join(" | ")
        : row.remarks;
      const { error } = await (supabase as any)
        .from("contra_vouchers")
        .update({ status: nextStatus, remarks: updatedRemarks, updated_at: new Date().toISOString() })
        .eq("id", row.id);
      if (error) throw error;
    },
    onSuccess: (_d, vars) => {
      toast.success(`${vars.row.contra_no} marked as ${vars.nextStatus}`);
      qc.invalidateQueries({ queryKey: ["contra_reconciliation"] });
      qc.invalidateQueries({ queryKey: ["contra_vouchers"] });
      setAction(null);
      setReason("");
    },
    onError: (err: any) => toast.error(err?.message || "Failed to update contra status"),
  });

  const accessor = (r: ContraRow, key: string) => {
    if (key === "contra_no") return r.contra_no || "";
    if (key === "contra_type") return typeLabel(r.contra_type);
    if (key === "transaction_date") return showDate(r.transaction_date);
    if (key === "from") return r.source_bank_name || r.ledger_credit || "Cash";
    if (key === "to") return r.destination_bank_name || r.ledger_debit || "Cash";
    if (key === "ref") return refOf(r);
    if (key === "purpose") return r.purpose || r.remarks || "";
    if (key === "amount") return r.amount.toLocaleString("en-IN", { minimumFractionDigits: 2 });
    if (key === "status") return r.status || "";
    return "";
  };

  const baseFiltered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (typeFilter !== "all" && r.contra_type !== typeFilter) return false;
      if (statusFilter !== "all" && r.status !== statusFilter) return false;
      if (dateRange?.from) {
        const fromStr = isoDate(dateRange.from);
        const toStr = dateRange.to ? isoDate(dateRange.to) : fromStr;
        if (r.transaction_date < fromStr || r.transaction_date > toStr) return false;
      }
      if (!q) return true;
      return `${r.contra_no} ${typeLabel(r.contra_type)} ${r.source_bank_name || ""} ${r.destination_bank_name || ""} ${refOf(r)} ${r.purpose || ""} ${r.remarks || ""} ${r.amount}`
        .toLowerCase()
        .includes(q);
    });
  }, [rows, search, typeFilter, statusFilter, dateRange]);

  const filtered = useMemo(
    () => applyColumnFilters(baseFiltered, colState, accessor),
    [baseFiltered, colState]
  );

  const optionsFor = (key: string) =>
    Array.from(new Set(baseFiltered.map((r) => accessor(r, key)))).sort((a, b) => a.localeCompare(b));

  const kpis = useMemo(() => {
    const pending = rows.filter((r) => r.status === "Pending");
    const confirmed = rows.filter((r) => r.status === "Confirmed" || r.status === "Reconciled");
    const cancelled = rows.filter((r) => r.status === "Cancelled");
    const totalAmt = filtered
      .filter((r) => r.status !== "Cancelled")
      .reduce((s, r) => s + r.amount, 0);
    return {
      totalCount: rows.length,
      pendingCount: pending.length,
      pendingAmt: pending.reduce((s, r) => s + r.amount, 0),
      confirmedCount: confirmed.length,
      cancelledCount: cancelled.length,
      totalAmt,
    };
  }, [rows, filtered]);

  const handleExport = () => {
    exportRowsToExcel(
      filtered.map((r, i) => ({
        sno: i + 1,
        contra_no: r.contra_no,
        type: typeLabel(r.contra_type),
        date: r.transaction_date,
        from: accessor(r, "from"),
        to: accessor(r, "to"),
        ref: refOf(r),
        purpose: r.purpose || r.remarks || "",
        amount: r.amount,
        status: r.status,
      })),
      [
        { header: "S.No", key: "sno" },
        { header: "Contra No", key: "contra_no" },
        { header: "Type", key: "type" },
        { header: "Date", key: "date" },
        { header: "From", key: "from" },
        { header: "To", key: "to" },
        { header: "Reference", key: "ref" },
        { header: "Purpose / Remarks", key: "purpose" },
        { header: "Amount", key: "amount" },
        { header: "Status", key: "status" },
      ],
      `contra_reconciliation_${isoDate(new Date())}.xlsx`
    );
  };

  return (
    <div className="min-h-screen bg-background pb-6">
      <div className="p-3.5 sm:p-4 space-y-3 w-full">
        {/* Top Unified Card: 4 KPIs + Filters */}
        <div className="border border-border rounded-md bg-card shadow-xs p-3 sm:p-3.5 space-y-3">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
            <div className="border border-border/70 rounded-md bg-muted/20 p-2.5 sm:p-3 flex items-center justify-between">
              <div className="space-y-0.5 min-w-0">
                <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider truncate">Total Contra Value</p>
                <p className="text-base sm:text-lg font-bold font-mono text-foreground truncate">{inr(kpis.totalAmt)}</p>
                <p className="text-[10px] text-muted-foreground truncate">{filtered.length} matching entries</p>
              </div>
              <div className="h-8 w-8 rounded-md bg-primary/10 flex items-center justify-center text-primary shrink-0 ml-2">
                <ArrowRightLeft className="h-4 w-4" />
              </div>
            </div>

            <div className="border border-border/70 rounded-md bg-muted/20 p-2.5 sm:p-3 flex items-center justify-between">
              <div className="space-y-0.5 min-w-0">
                <p className="text-[10px] font-semibold text-amber-600 dark:text-amber-400 uppercase tracking-wider truncate">Pending Review</p>
                <p className="text-base sm:text-lg font-bold font-mono text-amber-600 dark:text-amber-400 truncate">
                  {kpis.pendingCount} <span className="text-xs font-normal text-muted-foreground">({kpis.pendingAmt > 0 ? inr(kpis.pendingAmt) : "None"})</span>
                </p>
                <p className="text-[10px] text-muted-foreground truncate">Awaiting reconciliation</p>
              </div>
              <div className="h-8 w-8 rounded-md bg-amber-500/10 flex items-center justify-center text-amber-600 dark:text-amber-400 shrink-0 ml-2">
                <Clock className="h-4 w-4" />
              </div>
            </div>

            <div className="border border-border/70 rounded-md bg-muted/20 p-2.5 sm:p-3 flex items-center justify-between">
              <div className="space-y-0.5 min-w-0">
                <p className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 uppercase tracking-wider truncate">Confirmed / Reconciled</p>
                <p className="text-base sm:text-lg font-bold font-mono text-emerald-600 dark:text-emerald-400 truncate">{kpis.confirmedCount}</p>
                <p className="text-[10px] text-muted-foreground truncate">Verified contra entries</p>
              </div>
              <div className="h-8 w-8 rounded-md bg-emerald-500/10 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0 ml-2">
                <ShieldCheck className="h-4 w-4" />
              </div>
            </div>

            <div className="border border-border/70 rounded-md bg-muted/20 p-2.5 sm:p-3 flex items-center justify-between">
              <div className="space-y-0.5 min-w-0">
                <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider truncate">Cancelled</p>
                <p className="text-base sm:text-lg font-bold font-mono text-rose-600 dark:text-rose-400 truncate">{kpis.cancelledCount}</p>
                <p className="text-[10px] text-muted-foreground truncate">Voided transfers</p>
              </div>
              <div className="h-8 w-8 rounded-md bg-rose-500/10 flex items-center justify-center text-rose-600 dark:text-rose-400 shrink-0 ml-2">
                <Ban className="h-4 w-4" />
              </div>
            </div>
          </div>

          <div className="border-t border-border/60 pt-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-1 flex-wrap items-center gap-2">
              <div className="relative min-w-[200px] max-w-sm flex-1">
                <Search className="h-3.5 w-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search contra #, bank, ref, purpose..."
                  className="h-8 pl-8 text-xs bg-background"
                />
              </div>

              <DateRangePicker
                date={dateRange}
                setDate={setDateRange}
                placeholder="Filter by date range"
                className="h-8"
              />

              <Select value={typeFilter} onValueChange={setTypeFilter}>
                <SelectTrigger className="h-8 w-40 text-xs bg-background"><SelectValue placeholder="All Types" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all" className="text-xs">All Types</SelectItem>
                  <SelectItem value="CASH_DEPOSIT" className="text-xs">Cash Deposit</SelectItem>
                  <SelectItem value="CASH_WITHDRAWAL" className="text-xs">Cash Withdrawal</SelectItem>
                  <SelectItem value="ACCOUNT_TRANSFER" className="text-xs">Account Transfer</SelectItem>
                </SelectContent>
              </Select>

              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="h-8 w-36 text-xs bg-background"><SelectValue placeholder="All Status" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all" className="text-xs">All Status</SelectItem>
                  <SelectItem value="Pending" className="text-xs">Pending</SelectItem>
                  <SelectItem value="Confirmed" className="text-xs">Confirmed</SelectItem>
                  <SelectItem value="Cancelled" className="text-xs">Cancelled</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <Button size="sm" variant="outline" className="h-8 text-xs gap-1.5" onClick={handleExport} disabled={filtered.length === 0}>
              <Download className="h-3.5 w-3.5" /> Export
            </Button>
          </div>
        </div>

        {/* Bordered Table */}
        <div className="border border-border rounded-md bg-card overflow-hidden shadow-xs">
          {isLoading ? (
            <div className="p-12 text-center text-xs text-muted-foreground">Loading contra vouchers…</div>
          ) : filtered.length === 0 ? (
            <div className="p-12 text-center text-xs text-muted-foreground">No contra vouchers found.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse border-b border-border">
                <thead className="bg-muted/50 border-b border-border">
                  <tr className="border-b border-border text-[11px] font-bold uppercase tracking-wider text-black dark:text-zinc-100 whitespace-nowrap">
                    <th className="py-2 px-2.5 border-r border-border text-center w-12">S.No</th>
                    <th className="py-2 px-3 border-r border-border text-left">
                      <ColumnFilterHeader label="Contra No" columnKey="contra_no" options={optionsFor("contra_no")} state={colState} onStateChange={setColState} />
                    </th>
                    <th className="py-2 px-3 border-r border-border text-left">
                      <ColumnFilterHeader label="Type" columnKey="contra_type" options={optionsFor("contra_type")} state={colState} onStateChange={setColState} />
                    </th>
                    <th className="py-2 px-3 border-r border-border text-left">
                      <ColumnFilterHeader label="Date" columnKey="transaction_date" options={optionsFor("transaction_date")} state={colState} onStateChange={setColState} />
                    </th>
                    <th className="py-2 px-3 border-r border-border text-left">
                      <ColumnFilterHeader label="From" columnKey="from" options={optionsFor("from")} state={colState} onStateChange={setColState} />
                    </th>
                    <th className="py-2 px-3 border-r border-border text-left">
                      <ColumnFilterHeader label="To" columnKey="to" options={optionsFor("to")} state={colState} onStateChange={setColState} />
                    </th>
                    <th className="py-2 px-3 border-r border-border text-left">
                      <ColumnFilterHeader label="Ref / UTR / Chq" columnKey="ref" options={optionsFor("ref")} state={colState} onStateChange={setColState} />
                    </th>
                    <th className="py-2 px-3 border-r border-border text-left">
                      <ColumnFilterHeader label="Purpose / Remarks" columnKey="purpose" options={optionsFor("purpose")} state={colState} onStateChange={setColState} />
                    </th>
                    <th className="py-2 px-3 border-r border-border text-right">
                      <div className="flex justify-end">
                        <ColumnFilterHeader label="Amount (₹)" columnKey="amount" options={optionsFor("amount")} state={colState} onStateChange={setColState} />
                      </div>
                    </th>
                    <th className="py-2 px-3 border-r border-border text-center w-28">
                      <div className="flex justify-center">
                        <ColumnFilterHeader label="Status" columnKey="status" options={optionsFor("status")} state={colState} onStateChange={setColState} />
                      </div>
                    </th>
                    <th className="py-2 px-3 text-center w-44">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filtered.map((r, idx) => (
                    <tr key={r.id} className="hover:bg-muted/30 transition-colors">
                      <td className="py-2 px-2.5 border-r border-border text-center font-mono text-muted-foreground">{idx + 1}</td>
                      <td className="py-2 px-3 border-r border-border font-mono font-bold whitespace-nowrap">{r.contra_no}</td>
                      <td className="py-2 px-3 border-r border-border whitespace-nowrap">{typeLabel(r.contra_type)}</td>
                      <td className="py-2 px-3 border-r border-border font-mono whitespace-nowrap">{showDate(r.transaction_date)}</td>
                      <td className="py-2 px-3 border-r border-border max-w-[180px] truncate">{accessor(r, "from")}</td>
                      <td className="py-2 px-3 border-r border-border max-w-[180px] truncate">{accessor(r, "to")}</td>
                      <td className="py-2 px-3 border-r border-border font-mono whitespace-nowrap text-muted-foreground">{refOf(r)}</td>
                      <td className="py-2 px-3 border-r border-border max-w-[220px] truncate text-muted-foreground">{r.purpose || r.remarks || "—"}</td>
                      <td className="py-2 px-3 border-r border-border text-right font-mono font-bold whitespace-nowrap">
                        {r.amount.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                      </td>
                      <td className="py-2 px-3 border-r border-border text-center">
                        <span className={`inline-flex px-2 py-0.5 rounded text-[10px] font-semibold ${statusBadge(r.status)}`}>
                          {r.status}
                        </span>
                      </td>
                      <td className="py-2 px-3 text-center whitespace-nowrap">
                        <div className="flex items-center justify-center gap-1.5">
                          {r.status !== "Confirmed" && r.status !== "Reconciled" && (
                            <Button
                              size="sm"
                              className="h-7 px-2 text-[11px] gap-1"
                              onClick={() => { setReason(""); setAction({ kind: "confirm", row: r }); }}
                            >
                              <CheckCircle2 className="h-3 w-3" /> Confirm
                            </Button>
                          )}
                          {r.status !== "Cancelled" && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 px-2 text-[11px] gap-1 text-rose-600"
                              onClick={() => { setReason(""); setAction({ kind: "cancel", row: r }); }}
                            >
                              <XCircle className="h-3 w-3" /> Cancel
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Confirm / Cancel dialog */}
      <Dialog open={!!action} onOpenChange={(o) => !o && setAction(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {action?.kind === "confirm" ? (
                <CheckCircle2 className="h-5 w-5 text-emerald-600" />
              ) : (
                <XCircle className="h-5 w-5 text-rose-600" />
              )}
              {action?.kind === "confirm" ? "Confirm / Reconcile" : "Cancel"} {action?.row.contra_no}
            </DialogTitle>
            <DialogDescription className="text-xs pt-1">
              {action?.kind === "confirm"
                ? "Marks this contra voucher as Confirmed / Reconciled."
                : "Marks this contra voucher as Cancelled."}
            </DialogDescription>
          </DialogHeader>
          {action && (
            <div className="rounded-md border border-border bg-muted/30 px-3 py-2 text-xs flex justify-between gap-3">
              <span className="truncate">{showDate(action.row.transaction_date)} · {typeLabel(action.row.contra_type)}</span>
              <b className="font-mono whitespace-nowrap">{inr(action.row.amount)}</b>
            </div>
          )}
          <div className="space-y-1.5">
            <label className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              {action?.kind === "confirm" ? "Note (optional)" : "Reason *"}
            </label>
            <Textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} className="text-xs resize-none" />
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setAction(null)}>Back</Button>
            <Button
              size="sm"
              variant={action?.kind === "confirm" ? "default" : "destructive"}
              disabled={updateStatusMut.isPending || (action?.kind === "cancel" && !reason.trim())}
              onClick={() =>
                action &&
                updateStatusMut.mutate({
                  row: action.row,
                  nextStatus: action.kind === "confirm" ? "Confirmed" : "Cancelled",
                  note: reason,
                })
              }
            >
              {updateStatusMut.isPending ? "Saving…" : action?.kind === "confirm" ? "Confirm" : "Cancel voucher"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
