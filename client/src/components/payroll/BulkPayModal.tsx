import { useState, useMemo } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
  DialogFooter, DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { StatusBadge } from "@/components/StatusBadge";
import { fmtINR, MONTHS } from "@/lib/hr-utils";
import { CheckSquare, Square, Loader2, Layers, IndianRupee } from "lucide-react";

interface BulkPayModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** All salary_records for the selected month that are PENDING */
  pendingRecords: any[];
  /** Lookup map: employee_id → employee row */
  employeeMap: Record<string, any>;
  month: number;
  year: number;
  onSuccess: () => void;
}

export function BulkPayModal({
  isOpen, onClose, pendingRecords, employeeMap, month, year, onSuccess,
}: BulkPayModalProps) {
  const queryClient = useQueryClient();

  const [filterType, setFilterType] = useState<"all" | "staff" | "rathinam">("all");
  const [filterRole, setFilterRole] = useState("all");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [notes, setNotes] = useState("");

  // Unique roles from pending records' employees
  const roles = useMemo(() => {
    const set = new Set<string>();
    pendingRecords.forEach((r) => {
      const emp = employeeMap[r.employee_id];
      if (emp?.designation) set.add(emp.designation);
    });
    return Array.from(set).sort();
  }, [pendingRecords, employeeMap]);

  // Filtered pending records
  const filtered = useMemo(() => {
    return pendingRecords.filter((r) => {
      if (filterType !== "all" && r.employee_type !== filterType) return false;
      if (filterRole !== "all") {
        const emp = employeeMap[r.employee_id];
        if (emp?.designation !== filterRole) return false;
      }
      return true;
    });
  }, [pendingRecords, filterType, filterRole, employeeMap]);

  // Totals of selected
  const selectedRecords = filtered.filter((r) => selectedIds.has(r.id));
  const totalNet = selectedRecords.reduce((s, r) => s + Number(r.net_salary), 0);
  const totalGross = selectedRecords.reduce((s, r) => s + Number(r.gross_salary), 0);

  const toggleOne = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const selectAll = () => setSelectedIds(new Set(filtered.map((r) => r.id)));
  const clearAll  = () => setSelectedIds(new Set());

  const bulkPay = useMutation({
    mutationFn: async () => {
      if (selectedIds.size === 0) throw new Error("No employees selected.");
      const { data: userData } = await supabase.auth.getUser();
      const now = new Date().toISOString();

      const updates = Array.from(selectedIds).map((recId) => {
        const rec = pendingRecords.find((r) => r.id === recId)!;
        return (supabase as any)
          .from("salary_records")
          .update({
            status:  "PAID",
            notes:   notes || rec.notes,
            paid_by: userData?.user?.id ?? null,
            paid_at: now,
          })
          .eq("id", recId);
      });

      const results = await Promise.all(updates);
      const failed  = results.filter((r) => r.error);
      if (failed.length > 0) throw new Error(`${failed.length} record(s) failed to update.`);
    },
    onSuccess: () => {
      const count = selectedIds.size;
      toast.success(`Bulk payment completed — ${count} employee${count !== 1 ? "s" : ""} marked as PAID for ${MONTHS[month - 1]} ${year}`);
      queryClient.invalidateQueries({ queryKey: ["salary_records"] });
      onSuccess();
      onClose();
    },
    onError: (err: any) => toast.error(err.message ?? "Bulk payment failed."),
  });

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-2xl bg-card border-border max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base font-bold">
            <Layers className="w-4 h-4 text-primary" />
            Bulk Pay — {MONTHS[month - 1]} {year}
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            Select PENDING employees below and mark all as PAID in one action.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {/* Filters */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-xs font-semibold">Employee Type</Label>
              <Select value={filterType} onValueChange={(v) => { setFilterType(v as any); clearAll(); }}>
                <SelectTrigger className="h-8 text-xs mt-1">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Types</SelectItem>
                  <SelectItem value="staff">VME Staff</SelectItem>
                  <SelectItem value="rathinam">Rathinam Engineering</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs font-semibold">Role / Designation</Label>
              <Select value={filterRole} onValueChange={(v) => { setFilterRole(v); clearAll(); }}>
                <SelectTrigger className="h-8 text-xs mt-1">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Roles</SelectItem>
                  {roles.map((r) => (
                    <SelectItem key={r} value={r}>{r}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Select/Clear actions */}
          <div className="flex items-center justify-between text-xs">
            <div className="text-muted-foreground">
              <strong className="text-foreground">{filtered.length}</strong> PENDING employees shown
            </div>
            <div className="flex gap-2">
              <button
                onClick={selectAll}
                className="text-primary hover:underline font-semibold"
              >
                Select All ({filtered.length})
              </button>
              <span className="text-muted-foreground/50">|</span>
              <button
                onClick={clearAll}
                className="text-muted-foreground hover:underline"
              >
                Clear
              </button>
            </div>
          </div>

          {/* Employee checklist */}
          <div className="border border-border rounded-lg overflow-hidden max-h-60 overflow-y-auto">
            {filtered.length === 0 ? (
              <div className="py-6 text-center text-xs text-muted-foreground">
                No PENDING records match the selected filters.
              </div>
            ) : (
              <table className="w-full text-xs">
                <thead className="bg-muted/40 border-b border-border text-[10px] uppercase font-bold text-muted-foreground sticky top-0">
                  <tr>
                    <th className="px-3 py-2 w-8">
                      <input
                        type="checkbox"
                        checked={selectedIds.size === filtered.length && filtered.length > 0}
                        onChange={(e) => e.target.checked ? selectAll() : clearAll()}
                        className="rounded border-border"
                      />
                    </th>
                    <th className="px-3 py-2 text-left">Employee</th>
                    <th className="px-3 py-2 text-left">Role</th>
                    <th className="px-3 py-2 text-left">Type</th>
                    <th className="px-3 py-2 text-right">Net Pay</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {filtered.map((rec) => {
                    const emp = employeeMap[rec.employee_id];
                    const checked = selectedIds.has(rec.id);
                    return (
                      <tr
                        key={rec.id}
                        className={`cursor-pointer hover:bg-muted/20 transition-colors ${checked ? "bg-primary/5" : ""}`}
                        onClick={() => toggleOne(rec.id)}
                      >
                        <td className="px-3 py-2 text-center">
                          {checked
                            ? <CheckSquare className="w-4 h-4 text-primary inline" />
                            : <Square className="w-4 h-4 text-muted-foreground/40 inline" />}
                        </td>
                        <td className="px-3 py-2 font-sans">
                          <div className="font-semibold text-foreground">{emp?.full_name ?? "—"}</div>
                          <div className="font-mono text-[10px] text-muted-foreground">{emp?.employee_id}</div>
                        </td>
                        <td className="px-3 py-2 font-sans text-muted-foreground">
                          {emp?.designation ?? "—"}
                        </td>
                        <td className="px-3 py-2">
                          <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full ${
                            rec.employee_type === "staff"
                              ? "bg-blue-50 dark:bg-blue-950/300/10 text-blue-600 dark:text-blue-400"
                              : "bg-orange-500/10 text-orange-600"
                          }`}>
                            {rec.employee_type === "staff" ? "VME" : "Rathinam"}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-right font-mono font-bold text-primary">
                          {fmtINR(rec.net_salary)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>

          {/* Notes */}
          <div>
            <Label className="text-xs font-semibold">Batch Notes (applied to all selected)</Label>
            <Textarea
              placeholder="e.g. July 2026 salary disbursement via bank transfer"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="h-14 text-xs resize-none mt-1"
            />
          </div>

          {/* Summary strip */}
          {selectedIds.size > 0 && (
            <div className="bg-primary/10 border border-primary/30 rounded-lg px-4 py-3 flex items-center justify-between text-xs">
              <div className="space-y-0.5">
                <div className="font-bold text-foreground">
                  {selectedIds.size} employee{selectedIds.size !== 1 ? "s" : ""} selected
                </div>
                <div className="text-muted-foreground">
                  Gross: <span className="font-mono font-semibold text-foreground">{fmtINR(totalGross)}</span>
                </div>
              </div>
              <div className="text-right">
                <div className="text-muted-foreground text-[10px] uppercase font-bold">Total Net Payable</div>
                <div className="text-2xl font-extrabold font-mono text-primary flex items-center gap-1">
                  <IndianRupee className="w-5 h-5" />
                  {Math.round(totalNet).toLocaleString("en-IN")}
                </div>
              </div>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" size="sm" onClick={onClose}>Cancel</Button>
          <Button
            size="sm"
            onClick={() => bulkPay.mutate()}
            disabled={selectedIds.size === 0 || bulkPay.isPending}
            className="font-bold gap-1.5"
          >
            {bulkPay.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            Pay {selectedIds.size > 0 ? `${selectedIds.size} Employee${selectedIds.size !== 1 ? "s" : ""}` : "Selected"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
