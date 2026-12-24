import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Lock, Unlock, Calendar, AlertCircle, Plus, CalendarRange, ShieldCheck, History } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { useEffect, useMemo, useState } from "react";
import { format } from "date-fns";
import { useRole } from "@/lib/roles";

export const Route = createFileRoute("/accounts/fiscal-calendar")({
  head: () => ({ meta: [{ title: "Fiscal Calendar · Precast ERP" }] }),
  component: FiscalCalendarPage,
});

type PeriodStatus = "Open" | "Soft-Close" | "Closed";

type FiscalYear = {
  id: string;
  year_name: string;
  start_date: string;
  end_date: string;
  status: "Open" | "Closed";
};

type FiscalPeriod = {
  id: string;
  year_id: string;
  period_name: string;
  start_date: string;
  end_date: string;
  status: PeriodStatus;
};

type StatusChange = { record_id: string; occurred_at: string; user_name: string | null; reason: string | null; changes: any };

const RANK: Record<PeriodStatus, number> = { Open: 0, "Soft-Close": 1, Closed: 2 };

const STATUS_STYLE: Record<PeriodStatus, { card: string; badge: string }> = {
  Open: {
    card: "border-emerald-200 dark:border-emerald-900 bg-emerald-50/30 dark:bg-emerald-950/10",
    badge: "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400",
  },
  "Soft-Close": {
    card: "border-amber-200 dark:border-amber-900 bg-amber-50/30 dark:bg-amber-950/10",
    badge: "bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-400",
  },
  Closed: {
    card: "border-rose-200 dark:border-rose-900 bg-rose-50/30 dark:bg-rose-950/10",
    badge: "bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-400",
  },
};

const showDate = (d: string) => format(new Date(`${d}T00:00:00`), "dd MMM yyyy");

function FiscalCalendarPage() {
  const qc = useQueryClient();
  const role = useRole();
  const canManage = role === "Admin" || role === "Accounts";

  const [selectedYearId, setSelectedYearId] = useState<string>("");
  const [confirm, setConfirm] = useState<{ period: FiscalPeriod; newStatus: PeriodStatus } | null>(null);
  const [reason, setReason] = useState("");

  // ---- Data ---------------------------------------------------------------------
  const { data: years = [], isLoading: loadingYears } = useQuery({
    queryKey: ["fiscal_years"],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("fiscal_years").select("*").order("start_date", { ascending: false });
      if (error) throw error;
      return (data || []) as FiscalYear[];
    },
  });

  // Default to the year containing today, else the latest
  useEffect(() => {
    if (selectedYearId || years.length === 0) return;
    const today = format(new Date(), "yyyy-MM-dd");
    const current = years.find((y) => y.start_date <= today && y.end_date >= today);
    setSelectedYearId((current || years[0]).id);
  }, [years, selectedYearId]);

  const { data: periods = [], isLoading: loadingPeriods } = useQuery({
    queryKey: ["fiscal_periods", selectedYearId],
    enabled: !!selectedYearId,
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("fiscal_periods").select("*").eq("year_id", selectedYearId).order("start_date");
      if (error) throw error;
      return (data || []) as FiscalPeriod[];
    },
  });

  // Last status change per period, from the audit log (visible to Admin / Accounts)
  const { data: lastChanges = new Map<string, StatusChange>() } = useQuery({
    queryKey: ["fiscal_period_changes", selectedYearId, periods.map((p) => p.id).join(",")],
    enabled: canManage && periods.length > 0,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("audit_events")
        .select("record_id, occurred_at, user_name, reason, changes")
        .eq("table_name", "fiscal_periods")
        .eq("action", "UPDATE")
        .in("record_id", periods.map((p) => p.id))
        .order("occurred_at", { ascending: false })
        .limit(500);
      if (error) return new Map<string, StatusChange>();
      const m = new Map<string, StatusChange>();
      for (const r of (data || []) as StatusChange[]) {
        if (r.changes?.status && !m.has(r.record_id)) m.set(r.record_id, r);
      }
      return m;
    },
  });

  const counts = useMemo(() => {
    const c = { Open: 0, "Soft-Close": 0, Closed: 0 } as Record<PeriodStatus, number>;
    periods.forEach((p) => { c[p.status] = (c[p.status] || 0) + 1; });
    return c;
  }, [periods]);

  // ---- Status change ---------------------------------------------------------------
  const isReopen = !!confirm && RANK[confirm.newStatus] < RANK[confirm.period.status];

  const updateStatusMut = useMutation({
    mutationFn: async () => {
      if (!confirm) return;
      if (isReopen && !reason.trim()) throw new Error("Enter a reason for reopening this month.");
      const { error } = await (supabase as any).rpc("set_fiscal_period_status", {
        p_period_id: confirm.period.id,
        p_status: confirm.newStatus,
        p_reason: reason.trim() || null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(`${confirm?.period.period_name} is now ${confirm?.newStatus}`);
      qc.invalidateQueries({ queryKey: ["fiscal_periods"] });
      qc.invalidateQueries({ queryKey: ["open_fiscal_periods"] });
      qc.invalidateQueries({ queryKey: ["fiscal_period_changes"] });
      setConfirm(null);
      setReason("");
    },
    onError: (err: any) => toast.error(err.message || "Failed to change the status"),
  });

  const handleStatusChange = (period: FiscalPeriod, newStatus: PeriodStatus) => {
    if (period.status === newStatus) return;
    setReason("");
    setConfirm({ period, newStatus });
  };

  // ---- Create fiscal year ------------------------------------------------------------
  const [createOpen, setCreateOpen] = useState(false);
  const [newYearStart, setNewYearStart] = useState("");

  // Default: the day after the latest year ends (e.g. 2027-04-01 after FY 2026-27)
  const nextYearStart = (() => {
    const latest = [...years].sort((a, b) => b.end_date.localeCompare(a.end_date))[0];
    if (!latest) return `${new Date().getFullYear()}-04-01`;
    const d = new Date(`${latest.end_date}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + 1);
    return d.toISOString().slice(0, 10);
  })();

  const createYearMut = useMutation({
    mutationFn: async (startDate: string) => {
      const { data, error } = await (supabase as any).rpc("create_fiscal_year", { p_start_date: startDate });
      if (error) throw error;
      return data as string;
    },
    onSuccess: (newId) => {
      toast.success("Fiscal year created with 12 monthly periods");
      qc.invalidateQueries({ queryKey: ["fiscal_years"] });
      qc.invalidateQueries({ queryKey: ["open_fiscal_periods"] });
      if (newId) setSelectedYearId(newId);
      setCreateOpen(false);
    },
    onError: (err: any) => toast.error(err.message || "Failed to create fiscal year"),
  });

  // ---- Render ----------------------------------------------------------------------------
  return (
    <div className="p-4 sm:p-5 w-full space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-foreground flex items-center gap-2">
            <CalendarRange className="h-5 w-5 text-primary" /> Fiscal Calendar
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">
            Financial years and their months. A month's status decides what can still be posted in it.
          </p>
        </div>
        {canManage && (
          <Button size="sm" variant="outline" className="h-8 text-xs gap-1.5"
            onClick={() => { setNewYearStart(nextYearStart); setCreateOpen(true); }}>
            <Plus className="h-3.5 w-3.5" /> Create Fiscal Year
          </Button>
        )}
      </div>

      <div className="bg-card border border-border rounded-xl p-3 shadow-xs flex flex-wrap items-center gap-3">
        <Select value={selectedYearId} onValueChange={setSelectedYearId} disabled={loadingYears}>
          <SelectTrigger className="w-48 h-8 text-xs font-semibold bg-background">
            <SelectValue placeholder="Select year" />
          </SelectTrigger>
          <SelectContent>
            {years.map((y) => <SelectItem key={y.id} value={y.id} className="text-xs font-semibold">{y.year_name}</SelectItem>)}
          </SelectContent>
        </Select>
        <div className="flex items-center gap-3 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-emerald-500" /> Open {counts.Open}</span>
          <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-amber-400" /> Soft-Close {counts["Soft-Close"]}</span>
          <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-rose-500" /> Closed {counts.Closed}</span>
        </div>
        {!canManage && (
          <span className="ml-auto text-[11px] text-muted-foreground flex items-center gap-1">
            <Lock className="h-3 w-3" /> Only Admin and Accounts users can change a month's status.
          </span>
        )}
      </div>

      <div className="rounded-lg border border-border bg-muted/20 px-4 py-2.5 text-[11px] text-muted-foreground leading-relaxed">
        <b className="text-foreground">Open:</b> all entries allowed. <b className="text-foreground">Soft-Close:</b> only manual journals (month-end adjustments); bank and contra vouchers are refused.{" "}
        <b className="text-foreground">Closed:</b> nothing can be posted. Months are closed in date order. Reopening needs a reason, and every change is recorded in the Audit Log.
      </div>

      {loadingPeriods ? (
        <div className="h-48 flex items-center justify-center text-muted-foreground text-xs">Loading periods…</div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {periods.map((p) => {
            const last = lastChanges.get(p.id);
            return (
              <div key={p.id} className={`border rounded-lg p-4 transition-all ${STATUS_STYLE[p.status].card}`}>
                <div className="flex items-start justify-between">
                  <div>
                    <h3 className="font-bold text-foreground text-sm flex items-center gap-2">
                      {p.period_name}
                      {p.status === "Closed" ? <Lock className="h-3.5 w-3.5 text-rose-500" /> : p.status === "Open" ? <Unlock className="h-3.5 w-3.5 text-emerald-500" /> : <ShieldCheck className="h-3.5 w-3.5 text-amber-500" />}
                    </h3>
                    <p className="text-[11px] text-muted-foreground font-mono mt-1">{showDate(p.start_date)} – {showDate(p.end_date)}</p>
                  </div>
                  <span className={`inline-flex px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${STATUS_STYLE[p.status].badge}`}>{p.status}</span>
                </div>

                {last && (
                  <p className="mt-2 text-[11px] text-muted-foreground flex items-start gap-1">
                    <History className="h-3 w-3 mt-0.5 shrink-0" />
                    <span>
                      {last.changes.status.old} → {last.changes.status.new} by {last.user_name || "Unknown"} on {format(new Date(last.occurred_at), "dd MMM yyyy")}
                      {last.reason ? ` · ${last.reason}` : ""}
                    </span>
                  </p>
                )}

                {canManage && (
                  <div className="mt-3 pt-3 border-t border-border/60">
                    <Select value={p.status} onValueChange={(v) => handleStatusChange(p, v as PeriodStatus)}>
                      <SelectTrigger className="h-8 text-xs font-semibold bg-background"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="Open" className="text-xs">Open</SelectItem>
                        <SelectItem value="Soft-Close" className="text-xs">Soft-Close</SelectItem>
                        <SelectItem value="Closed" className="text-xs text-rose-600">Closed</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Confirm status change */}
      <Dialog open={!!confirm} onOpenChange={(o) => { if (!o) { setConfirm(null); setReason(""); } }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-foreground">
              <AlertCircle className="h-5 w-5 text-amber-500" />
              {isReopen ? "Reopen" : "Close"} {confirm?.period.period_name}
            </DialogTitle>
            <DialogDescription className="text-xs pt-1">
              Change from <b>{confirm?.period.status}</b> to <b>{confirm?.newStatus}</b>.
            </DialogDescription>
          </DialogHeader>

          {confirm?.newStatus === "Closed" && (
            <div className="p-3 bg-rose-50 dark:bg-rose-950/30 border border-rose-100 dark:border-rose-900 rounded-md text-rose-800 dark:text-rose-300 text-xs">
              Nothing can be posted in a closed month. Make sure bank reconciliation, provisions and GST filing for this month are done.
            </div>
          )}
          {confirm?.newStatus === "Soft-Close" && !isReopen && (
            <div className="p-3 bg-amber-50 dark:bg-amber-950/30 border border-amber-100 dark:border-amber-900 rounded-md text-amber-800 dark:text-amber-300 text-xs">
              Bank and contra vouchers dated in this month will be refused. Manual journals (adjustments) are still allowed.
            </div>
          )}
          {isReopen && (
            <div className="p-3 bg-amber-50 dark:bg-amber-950/30 border border-amber-100 dark:border-amber-900 rounded-md text-amber-800 dark:text-amber-300 text-xs">
              Reopening allows changes to a month that was already reviewed. The reason is recorded in the Audit Log.
            </div>
          )}

          <div className="space-y-1.5">
            <label className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              Reason {isReopen ? <span className="text-rose-600">(required)</span> : "(optional)"}
            </label>
            <Textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={2} className="text-xs resize-none"
              placeholder={isReopen ? "e.g. Late vendor bill for this month" : "e.g. November review complete"} />
          </div>

          <DialogFooter className="mt-2">
            <Button variant="outline" size="sm" onClick={() => { setConfirm(null); setReason(""); }}>Cancel</Button>
            <Button size="sm" variant={confirm?.newStatus === "Closed" ? "destructive" : "default"}
              onClick={() => updateStatusMut.mutate()}
              disabled={updateStatusMut.isPending || (isReopen && !reason.trim())}>
              {updateStatusMut.isPending ? "Saving…" : `Set to ${confirm?.newStatus}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Create fiscal year */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-foreground">
              <Calendar className="h-5 w-5 text-muted-foreground" /> Create Fiscal Year
            </DialogTitle>
            <DialogDescription className="text-xs pt-1">
              Creates a 12-month fiscal year starting on this date, with one Open period per month.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <label className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">First day of the year</label>
            <Input type="date" value={newYearStart} onChange={(e) => setNewYearStart(e.target.value)} className="h-9 font-mono" />
          </div>
          <DialogFooter className="mt-2">
            <Button variant="outline" size="sm" onClick={() => setCreateOpen(false)}>Cancel</Button>
            <Button size="sm" onClick={() => createYearMut.mutate(newYearStart)} disabled={!newYearStart || createYearMut.isPending}>
              {createYearMut.isPending ? "Creating…" : "Create"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
