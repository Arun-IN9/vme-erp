import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { useMemo, useState } from "react";
import type { DateRange } from "react-day-picker";
import { DateRangePicker } from "@/components/ui/date-range-picker";
import {
  ColumnFilterHeader,
  applyColumnFilters,
  emptyColumnFilterState,
  type ColumnFilterState,
} from "@/components/ui/column-filter";
import {
  Wallet, Plus, Pencil, Trash2, Lock, AlertTriangle, Search, CheckCircle2, XCircle, ArrowLeft,
} from "lucide-react";
import { useRoleState } from "@/lib/roles";
import {
  CASH_LOCATIONS, type CashBox, type CashLocation,
  fetchCashBoxes, saveCashBox, deleteCashBox, inr,
} from "@/lib/cash";

export const Route = createFileRoute("/cash-master")({
  head: () => ({ meta: [{ title: "Cash Master · Precast ERP" }] }),
  component: CashMasterPage,
});

type FormState = {
  id: string;
  name: string;
  location: CashLocation;
  custodian_user_id: string;
  cost_centre_id: string;
  cash_limit: string;
  opening_balance: string;
  status: "Active" | "Inactive";
  remarks: string;
  allowed_user_ids: string[];
};

const emptyForm = (): FormState => ({
  id: "", name: "", location: "Office", custodian_user_id: "", cost_centre_id: "",
  cash_limit: "", opening_balance: "", status: "Active", remarks: "", allowed_user_ids: [],
});

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------
function CashMasterPage() {
  const qc = useQueryClient();
  const { role, isLoading: roleLoading } = useRoleState();
  const canManage = role === "Admin" || role === "Accounts";

  const [sheetOpen, setSheetOpen] = useState(false);
  const [form, setForm] = useState<FormState>(emptyForm());
  const [deleteTarget, setDeleteTarget] = useState<CashBox | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [dateRange, setDateRange] = useState<DateRange | undefined>(undefined);
  const [colState, setColState] = useState<ColumnFilterState>(emptyColumnFilterState);

  const { data: boxes = [], isLoading, error } = useQuery({
    queryKey: ["cash_boxes"],
    enabled: canManage,
    queryFn: fetchCashBoxes,
  });

  const { data: costCentres = [] } = useQuery({
    queryKey: ["cost_centre_master"],
    enabled: canManage,
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("cost_centre_master").select("*").order("cost_centre");
      if (error) throw error;
      return (data || []) as { id: string; cost_centre: string; cost_centre_id?: string }[];
    },
  });

  const totals = useMemo(() => {
    const active = boxes.filter((b) => b.status === "Active");
    const inactive = boxes.filter((b) => b.status !== "Active");
    return {
      count: active.length,
      inactiveCount: inactive.length,
      cash: active.reduce((s, b) => s + b.balance, 0),
      pending: active.reduce((s, b) => s + b.pending_payments + b.pending_receipts, 0),
      overLimit: active.filter((b) => b.cash_limit > 0 && b.balance > b.cash_limit).length,
    };
  }, [boxes]);

  const baseBoxes = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return boxes.filter((b) => {
      if (statusFilter !== "all" && b.status !== statusFilter) return false;
      if (dateRange?.from) {
        const created = (b as any).created_at ? String((b as any).created_at).slice(0, 10) : "";
        const fromStr = dateRange.from.toISOString().slice(0, 10);
        const toStr = (dateRange.to || dateRange.from).toISOString().slice(0, 10);
        if (created && (created < fromStr || created > toStr)) return false;
      }
      if (!q) return true;
      return `${b.name} ${b.location} ${b.ledger_code || ""} ${b.cost_centre_name || ""} ${b.custodian_name || ""}`
        .toLowerCase()
        .includes(q);
    });
  }, [boxes, searchTerm, statusFilter, dateRange]);

  const boxAccessor = (b: CashBox, key: string) => {
    if (key === "name") return b.name || "";
    if (key === "location") return b.location || "";
    if (key === "ledger") return b.ledger_code || b.cost_centre_name || "";
    if (key === "cash_limit") return b.cash_limit ? inr(b.cash_limit) : "—";
    if (key === "balance") return inr(b.balance);
    if (key === "status") return b.status || "";
    return "";
  };

  const filteredBoxes = useMemo(
    () => applyColumnFilters(baseBoxes, colState, boxAccessor),
    [baseBoxes, colState]
  );

  const boxOptionsFor = (key: string) =>
    Array.from(new Set(baseBoxes.map((b) => boxAccessor(b, key)))).sort((a, b) => a.localeCompare(b));

  const set = (patch: Partial<FormState>) => setForm((f) => ({ ...f, ...patch }));

  const openNew = () => { setForm(emptyForm()); setSheetOpen(true); };
  const openEdit = (b: CashBox) => {
    setForm({
      id: b.id, name: b.name, location: b.location, custodian_user_id: b.custodian_user_id || "",
      cost_centre_id: b.cost_centre_id || "", cash_limit: b.cash_limit ? String(b.cash_limit) : "",
      opening_balance: String(b.opening_balance || ""), status: b.status, remarks: b.remarks || "",
      allowed_user_ids: b.allowed_user_ids || [],
    });
    setSheetOpen(true);
  };

  const saveMut = useMutation({
    mutationFn: async () => {
      if (!form.name.trim()) throw new Error("Enter the cash box name.");
      const payload: Record<string, unknown> = {
        id: form.id || null,
        name: form.name.trim(),
        location: form.location,
        custodian_user_id: form.custodian_user_id || null,
        cost_centre_id: form.cost_centre_id || null,
        cash_limit: Number(form.cash_limit || 0),
        status: form.status,
        remarks: form.remarks,
        allowed_user_ids: form.allowed_user_ids,
      };
      if (!form.id) payload.opening_balance = Number(form.opening_balance || 0);
      return saveCashBox(payload);
    },
    onSuccess: () => {
      toast.success(form.id ? "Cash box updated" : "Cash box created with its Cash-in-Hand ledger");
      qc.invalidateQueries({ queryKey: ["cash_boxes"] });
      qc.invalidateQueries({ queryKey: ["ledger_accounts"] });
      setSheetOpen(false);
    },
    onError: (err: any) => toast.error(err.message || "Could not save the cash box"),
  });

  const deleteMut = useMutation({
    mutationFn: async () => { if (deleteTarget) await deleteCashBox(deleteTarget.id); },
    onSuccess: () => {
      toast.success("Cash box deleted");
      qc.invalidateQueries({ queryKey: ["cash_boxes"] });
      qc.invalidateQueries({ queryKey: ["ledger_accounts"] });
      setDeleteTarget(null);
    },
    onError: (err: any) => { toast.error(err.message || "Could not delete"); setDeleteTarget(null); },
  });

  // ---- Access -------------------------------------------------------------------------
  if (roleLoading) return <div className="p-12 text-center text-xs text-muted-foreground">Loading…</div>;
  if (!canManage) {
    return (
      <div className="p-12 text-center space-y-3 max-w-md mx-auto">
        <div className="h-10 w-10 rounded-full bg-muted flex items-center justify-center mx-auto"><Lock className="h-5 w-5 text-muted-foreground" /></div>
        <div className="font-semibold text-sm text-foreground">Cash Master</div>
        <p className="text-xs text-muted-foreground">Only Admin and Accounts users can manage cash boxes.</p>
      </div>
    );
  }

  // Full-screen create / edit view
  if (sheetOpen) {
    return (
      <div className="min-h-[calc(100vh-3.5rem)] flex flex-col bg-background">
        <div className="px-4 sm:px-6 py-2.5 border-b border-border bg-card flex items-center gap-3">
          <Button type="button" variant="outline" size="sm" className="h-8 text-xs gap-1.5" onClick={() => setSheetOpen(false)}>
            <ArrowLeft className="h-3.5 w-3.5" /> Back
          </Button>
          <h2 className="flex items-center gap-2 text-sm font-bold text-foreground">
            <Wallet className="h-4 w-4 text-primary" /> {form.id ? "Edit Cash Box" : "New Cash Box"}
          </h2>
        </div>

        <div className="flex-1 p-4 sm:p-6 overflow-y-auto">
          <div className="border border-border rounded-md bg-card p-4 sm:p-6 space-y-4 text-xs w-full">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Name *</label>
                <Input value={form.name} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. Factory Cash" className="h-9 bg-background" />
              </div>
              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Location</label>
                <Select value={form.location} onValueChange={(v) => set({ location: v as CashLocation })}>
                  <SelectTrigger className="h-9 text-xs bg-background"><SelectValue /></SelectTrigger>
                  <SelectContent>{CASH_LOCATIONS.map((l) => <SelectItem key={l} value={l} className="text-xs">{l}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Status</label>
                <Select value={form.status} onValueChange={(v) => set({ status: v as "Active" | "Inactive" })}>
                  <SelectTrigger className="h-9 text-xs bg-background"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Active" className="text-xs">Active</SelectItem>
                    <SelectItem value="Inactive" className="text-xs">Inactive</SelectItem>
                  </SelectContent>
                </Select>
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
                <label className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Cash limit (₹)</label>
                <Input type="number" min="0" value={form.cash_limit} onChange={(e) => set({ cash_limit: e.target.value })} placeholder="0 = no limit" className="h-9 font-mono bg-background" />
              </div>
              {!form.id && (
                <div className="space-y-1.5">
                  <label className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Opening balance (₹)</label>
                  <Input type="number" min="0" value={form.opening_balance} onChange={(e) => set({ opening_balance: e.target.value })} placeholder="0" className="h-9 font-mono bg-background" />
                </div>
              )}
              <div className="space-y-1.5 sm:col-span-2 lg:col-span-3">
                <label className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Remarks</label>
                <Textarea value={form.remarks} onChange={(e) => set({ remarks: e.target.value })} rows={3} className="text-xs resize-none bg-background" />
              </div>
            </div>
          </div>
        </div>

        <div className="px-4 sm:px-6 py-3 border-t border-border bg-card flex justify-end gap-2">
          <Button variant="outline" size="sm" onClick={() => setSheetOpen(false)}>Cancel</Button>
          <Button size="sm" className="font-semibold" disabled={saveMut.isPending} onClick={() => saveMut.mutate()}>
            {saveMut.isPending ? "Saving…" : form.id ? "Save changes" : "Create cash box"}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background pb-6">
      <div className="p-3.5 sm:p-4 space-y-3 w-full">
        {/* Unified Top Card Section: 4 KPIs + Actions (Search, Status Filter, Add) */}
        <div className="border border-border rounded-md bg-card shadow-xs p-3 sm:p-3.5 space-y-3">
          {/* 4 KPI Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
            <div className="border border-border/70 rounded-md bg-muted/20 dark:bg-muted/10 p-2.5 sm:p-3 flex items-center justify-between">
              <div className="space-y-0.5 min-w-0">
                <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider truncate">Total Cash Balance</p>
                <p className="text-base sm:text-lg font-bold font-mono text-foreground truncate">{inr(totals.cash)}</p>
                <p className="text-[10px] text-muted-foreground truncate">Across {totals.count} active cash boxes</p>
              </div>
              <div className="h-8 w-8 rounded-md bg-primary/10 flex items-center justify-center text-primary shrink-0 ml-2">
                <Wallet className="h-4 w-4" />
              </div>
            </div>

            <div className="border border-border/70 rounded-md bg-muted/20 dark:bg-muted/10 p-2.5 sm:p-3 flex items-center justify-between">
              <div className="space-y-0.5 min-w-0">
                <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider truncate">Waiting for Approval</p>
                <p className="text-base sm:text-lg font-bold font-mono text-amber-600 dark:text-amber-400 truncate">{inr(totals.pending)}</p>
                <p className="text-[10px] text-muted-foreground truncate">Pending receipts & payments</p>
              </div>
              <div className="h-8 w-8 rounded-md bg-amber-500/10 flex items-center justify-center text-amber-600 dark:text-amber-400 shrink-0 ml-2">
                <AlertTriangle className="h-4 w-4" />
              </div>
            </div>

            <div className="border border-border/70 rounded-md bg-muted/20 dark:bg-muted/10 p-2.5 sm:p-3 flex items-center justify-between">
              <div className="space-y-0.5 min-w-0">
                <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider truncate">Active Cash Boxes</p>
                <p className="text-base sm:text-lg font-bold font-mono text-emerald-600 dark:text-emerald-400 truncate">{totals.count}</p>
                <p className="text-[10px] text-muted-foreground truncate">Ready for vouchers</p>
              </div>
              <div className="h-8 w-8 rounded-md bg-emerald-500/10 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0 ml-2">
                <CheckCircle2 className="h-4 w-4" />
              </div>
            </div>

            <div className="border border-border/70 rounded-md bg-muted/20 dark:bg-muted/10 p-2.5 sm:p-3 flex items-center justify-between">
              <div className="space-y-0.5 min-w-0">
                <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider truncate">Inactive / Over Limit</p>
                <p className="text-base sm:text-lg font-bold font-mono text-zinc-500 truncate">{totals.inactiveCount} / <span className={totals.overLimit > 0 ? "text-rose-600" : ""}>{totals.overLimit}</span></p>
                <p className="text-[10px] text-muted-foreground truncate">Closed or above holding limit</p>
              </div>
              <div className="h-8 w-8 rounded-md bg-zinc-500/10 flex items-center justify-center text-zinc-500 shrink-0 ml-2">
                <XCircle className="h-4 w-4" />
              </div>
            </div>
          </div>

          {/* Search, Filter & Add Button Bar */}
          <div className="border-t border-border/60 pt-2.5 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
            <div className="flex flex-1 flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[200px] max-w-sm">
                <Search className="h-3.5 w-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
                <Input
                  placeholder="Search cash box, location, ledger, custodian..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="h-8 pl-8 text-xs bg-background"
                />
              </div>

              <DateRangePicker
                date={dateRange}
                setDate={setDateRange}
                placeholder="Filter by date range"
                className="h-8"
              />

              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="h-8 w-32 text-xs bg-background">
                  <SelectValue placeholder="All Statuses" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all" className="text-xs">All Statuses</SelectItem>
                  <SelectItem value="Active" className="text-xs">Active Only</SelectItem>
                  <SelectItem value="Inactive" className="text-xs">Inactive Only</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <Button
              size="sm"
              onClick={openNew}
              className="gap-1.5 bg-primary text-primary-foreground font-semibold h-8 text-xs px-3 shadow-xs shrink-0 self-end sm:self-auto"
            >
              <Plus className="h-3.5 w-3.5" /> Add Cash Box
            </Button>
          </div>
        </div>

        {/* Cash Boxes Table Card */}
        <div className="border border-border rounded-md bg-card overflow-hidden shadow-xs">
          {isLoading ? (
            <div className="p-12 text-center text-xs text-muted-foreground">Loading cash boxes…</div>
          ) : error ? (
            <div className="p-12 text-center text-xs text-rose-600">
              Could not load cash boxes: {(error as any).message}
              <div className="text-muted-foreground mt-1">If this mentions cash_box_summary, run the migration 20261223120000_cash_master_and_cash_vouchers.sql.</div>
            </div>
          ) : filteredBoxes.length === 0 ? (
            <div className="p-12 text-center space-y-3">
              <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center text-primary mx-auto"><Wallet className="h-5 w-5" /></div>
              <div className="font-semibold text-sm">{boxes.length === 0 ? "No cash boxes yet" : "No matching cash boxes"}</div>
              {boxes.length === 0 && (
                <Button size="sm" onClick={openNew} className="gap-1.5 text-xs font-semibold"><Plus className="h-3.5 w-3.5" /> Add Cash Box</Button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse border-b border-border">
                <thead className="bg-muted/50 border-b border-border">
                  <tr className="border-b border-border text-[11px] font-bold uppercase tracking-wider text-black dark:text-zinc-100">
                    <th className="py-2 px-2.5 border-r border-border text-center w-12">S.No</th>
                    <th className="py-2 px-3 border-r border-border text-left">
                      <ColumnFilterHeader label="Cash Box" columnKey="name" options={boxOptionsFor("name")} state={colState} onStateChange={setColState} />
                    </th>
                    <th className="py-2 px-3 border-r border-border text-left">
                      <ColumnFilterHeader label="Location" columnKey="location" options={boxOptionsFor("location")} state={colState} onStateChange={setColState} />
                    </th>
                    <th className="py-2 px-3 border-r border-border text-left">
                      <ColumnFilterHeader label="Ledger & Cost Centre" columnKey="ledger" options={boxOptionsFor("ledger")} state={colState} onStateChange={setColState} />
                    </th>
                    <th className="py-2 px-3 border-r border-border text-right">
                      <div className="flex justify-end">
                        <ColumnFilterHeader label="Cash Limit" columnKey="cash_limit" options={boxOptionsFor("cash_limit")} state={colState} onStateChange={setColState} />
                      </div>
                    </th>
                    <th className="py-2 px-3 border-r border-border text-right">
                      <div className="flex justify-end">
                        <ColumnFilterHeader label="Live Balance" columnKey="balance" options={boxOptionsFor("balance")} state={colState} onStateChange={setColState} />
                      </div>
                    </th>
                    <th className="py-2 px-3 border-r border-border text-center w-24">
                      <div className="flex justify-center">
                        <ColumnFilterHeader label="Status" columnKey="status" options={boxOptionsFor("status")} state={colState} onStateChange={setColState} />
                      </div>
                    </th>
                    <th className="py-2 px-3 text-center w-24">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filteredBoxes.map((b, idx) => {
                    const over = b.cash_limit > 0 && b.balance > b.cash_limit;
                    return (
                      <tr key={b.id} className={`hover:bg-muted/30 transition-colors ${b.status === "Inactive" ? "opacity-60" : ""}`}>
                        <td className="py-2 px-2.5 border-r border-border text-center font-mono text-muted-foreground">{idx + 1}</td>
                        <td className="py-2 px-3 border-r border-border font-semibold text-foreground">{b.name}</td>
                        <td className="py-2 px-3 border-r border-border text-muted-foreground">{b.location}</td>
                        <td className="py-2 px-3 border-r border-border">
                          <div className="font-mono text-[11px] font-medium text-foreground">{b.ledger_code}</div>
                          <div className="text-[10px] text-muted-foreground">{b.cost_centre_name || "—"}</div>
                        </td>
                        <td className="py-2 px-3 border-r border-border text-right font-mono whitespace-nowrap">
                          {b.cash_limit > 0 ? (
                            <span className={over ? "text-rose-600 font-semibold" : "text-muted-foreground"}>
                              {inr(b.cash_limit)}
                            </span>
                          ) : "—"}
                        </td>
                        <td className="py-2 px-3 border-r border-border text-right whitespace-nowrap">
                          <div className={`font-mono font-bold ${b.balance < 0 ? "text-rose-600" : "text-foreground"}`}>{inr(b.balance)}</div>
                          {(b.pending_receipts > 0 || b.pending_payments > 0) && (
                            <div className="text-[10px] text-amber-700 dark:text-amber-400 font-mono">
                              Pending +{inr(b.pending_receipts)} / −{inr(b.pending_payments)}
                            </div>
                          )}
                        </td>
                        <td className="py-2 px-3 border-r border-border text-center">
                          <span className={`inline-flex px-2 py-0.5 rounded text-[10px] font-semibold ${b.status === "Active" ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400" : "bg-zinc-500/15 text-zinc-600"}`}>
                            {b.status}
                          </span>
                        </td>
                        <td className="py-2 px-3 text-center whitespace-nowrap">
                          <div className="flex items-center justify-center gap-1">
                            <Button size="icon" variant="ghost" className="h-7 w-7 text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/30" onClick={() => openEdit(b)} title="Edit">
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                            <Button size="icon" variant="ghost" className="h-7 w-7 text-muted-foreground hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30" onClick={() => setDeleteTarget(b)} title="Delete">
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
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

      <Dialog open={!!deleteTarget} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><Trash2 className="h-5 w-5 text-rose-600" /> Delete {deleteTarget?.name}?</DialogTitle>
            <DialogDescription className="text-xs pt-1">
              Removes the cash box and its ledger. A box that has any voucher or entry cannot be deleted; make it Inactive instead.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setDeleteTarget(null)}>Keep it</Button>
            <Button variant="destructive" size="sm" disabled={deleteMut.isPending} onClick={() => deleteMut.mutate()}>Delete</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      </div>
    </div>
  );
}
