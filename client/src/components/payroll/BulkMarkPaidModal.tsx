import React, { useState, useMemo } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Loader2, CheckCircle2, Check, X, ShieldAlert } from "lucide-react";
import { fmtINR, MONTHS } from "@/lib/hr-utils";

export interface BulkMarkPaidModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedIds: Set<string>;
  recordMap: Record<string, any>;
  employeeMap: Record<string, any>;
  month: number;
  year: number;
  allActiveLoans: any[];
  onConfirm: (decisions: Record<string, "accepted" | "rejected">) => void;
  isPending: boolean;
}

export function BulkMarkPaidModal({
  isOpen,
  onClose,
  selectedIds,
  recordMap,
  employeeMap,
  month,
  year,
  allActiveLoans,
  onConfirm,
  isPending,
}: BulkMarkPaidModalProps) {
  // Find which selected employees have a skip loan request raised by HR
  const requestedSkipEmployees = useMemo(() => {
    return Array.from(selectedIds)
      .map((id) => {
        const raw = String(id).trim();
        const unpadded = !isNaN(Number(raw)) ? String(parseInt(raw, 10)) : raw;
        const padded = !isNaN(Number(raw)) ? String(parseInt(raw, 10)).padStart(5, "0") : raw;
        const emp = employeeMap[id] || employeeMap[raw] || employeeMap[unpadded] || employeeMap[padded];
        const rec = recordMap[id] || recordMap[raw] || recordMap[unpadded] || recordMap[padded];
        const loan = (allActiveLoans || []).find(
          (l: any) => l.emp_code === raw || l.emp_code === unpadded || l.emp_code === padded
        );

        const hasSkipReq =
          rec?.status === "PENDING" &&
          (rec?.deductions_snapshot?.skip_loan_status === "requested" ||
          (rec?.deductions_snapshot?.skip_loan_reason && !rec?.deductions_snapshot?.skip_loan_status));

        if (!hasSkipReq) return null;

        return {
          id: raw,
          empCode: emp?.emp_code || emp?.employee_id || raw,
          name: emp?.full_name || emp?.name || raw,
          department: emp?.department?.name || emp?.department || "Staff",
          emi: Number(loan?.deduction_amount || rec?.deductions_snapshot?.Advance || 0),
          reason: rec?.deductions_snapshot?.skip_loan_reason || "Requested by HR",
          rec,
          loan,
        };
      })
      .filter(Boolean) as Array<{
      id: string;
      empCode: string;
      name: string;
      department: string;
      emi: number;
      reason: string;
      rec: any;
      loan: any;
    }>;
  }, [selectedIds, employeeMap, recordMap, allActiveLoans]);

  // Initial state: default each to "accepted"
  const [decisions, setDecisions] = useState<Record<string, "accepted" | "rejected">>({});

  // Sync default decisions whenever requestedSkipEmployees changes
  React.useEffect(() => {
    const init: Record<string, "accepted" | "rejected"> = {};
    requestedSkipEmployees.forEach((item) => {
      init[item.id] = decisions[item.id] || "accepted";
    });
    setDecisions(init);
  }, [requestedSkipEmployees]);

  const handleSetDecision = (id: string, decision: "accepted" | "rejected") => {
    setDecisions((prev) => ({ ...prev, [id]: decision }));
  };

  const handleSetAll = (decision: "accepted" | "rejected") => {
    const updated: Record<string, "accepted" | "rejected"> = {};
    requestedSkipEmployees.forEach((item) => {
      updated[item.id] = decision;
    });
    setDecisions(updated);
  };

  const selectedCount = selectedIds.size;
  const acceptedCount = requestedSkipEmployees.filter(
    (item) => (decisions[item.id] || "accepted") === "accepted"
  ).length;
  const rejectedCount = requestedSkipEmployees.length - acceptedCount;

  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open && !isPending) onClose(); }}>
      <DialogContent className="max-w-2xl max-h-[85vh] flex flex-col p-6">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-emerald-600" />
            Bulk Mark As Paid — {MONTHS[month - 1]} {year}
          </DialogTitle>
          <DialogDescription>
            Marking salaries as <strong>PAID</strong> for <strong>{selectedCount}</strong> pending employee(s).
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto space-y-4 py-2">
          {requestedSkipEmployees.length === 0 ? (
            <div className="p-4 bg-muted/30 border border-border rounded-lg text-sm text-muted-foreground">
              None of the <strong>{selectedCount}</strong> selected pending employees have pending skip loan requests. All standard deductions and active loan EMIs will be deducted and marked as <strong>PAID</strong>.
            </div>
          ) : (
            <div className="space-y-3">
              <div className="p-3 bg-emerald-500/10 border border-emerald-500/30 rounded-lg text-xs text-emerald-950 dark:text-emerald-200 flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <strong>{requestedSkipEmployees.length}</strong> employee(s) have a <strong>Loan Skip Request</strong> submitted by HR. Please review HR's reason and choose to <strong>Accept</strong> (waive EMI) or <strong>Reject</strong> (deduct EMI) for each:
                </div>
              </div>

              {/* Batch Toggle Buttons */}
              <div className="flex items-center justify-between p-2 bg-muted/40 rounded-lg text-xs">
                <span className="font-semibold text-muted-foreground">Quick Batch Decisions:</span>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 text-xs border-emerald-500/40 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/15 font-semibold gap-1"
                    onClick={() => handleSetAll("accepted")}
                  >
                    <Check className="w-3 h-3 text-emerald-600" /> Accept All ({requestedSkipEmployees.length})
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 text-xs border-destructive/40 text-destructive hover:bg-destructive/10 font-semibold gap-1"
                    onClick={() => handleSetAll("rejected")}
                  >
                    <X className="w-3 h-3 text-destructive" /> Reject All ({requestedSkipEmployees.length})
                  </Button>
                </div>
              </div>

              {/* Table of Requests */}
              <div className="border border-border rounded-lg overflow-hidden max-h-60 overflow-y-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-muted text-muted-foreground uppercase text-[10px] font-bold border-b border-border sticky top-0 z-10 backdrop-blur-xs">
                    <tr>
                      <th className="px-3 py-2">Emp Code</th>
                      <th className="px-3 py-2">Employee Name</th>
                      <th className="px-3 py-2 text-right">EMI</th>
                      <th className="px-3 py-2">HR Request Reason</th>
                      <th className="px-3 py-2 text-center w-36">Decision</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {requestedSkipEmployees.map((item) => {
                      const dec = decisions[item.id] || "accepted";
                      const isAccept = dec === "accepted";
                      return (
                        <tr key={item.id} className={isAccept ? "bg-emerald-500/5" : ""}>
                          <td className="px-3 py-2 font-mono text-[11px] font-semibold">{item.empCode}</td>
                          <td className="px-3 py-2 font-medium">{item.name}</td>
                          <td className="px-3 py-2 text-right font-mono font-semibold text-amber-600">
                            {fmtINR(item.emi)}
                          </td>
                          <td className="px-3 py-2 text-muted-foreground text-[11px]">
                            <span className="font-medium text-foreground">{item.reason}</span>
                          </td>
                          <td className="px-3 py-2 text-center">
                            <div className="inline-flex rounded-md border border-border p-0.5 bg-muted/40">
                              <button
                                type="button"
                                className={`px-2 py-1 text-[10px] font-bold rounded transition-colors ${
                                  isAccept
                                    ? "bg-emerald-600 text-white shadow-xs"
                                    : "text-muted-foreground hover:text-foreground"
                                }`}
                                onClick={() => handleSetDecision(item.id, "accepted")}
                              >
                                Accept
                              </button>
                              <button
                                type="button"
                                className={`px-2 py-1 text-[10px] font-bold rounded transition-colors ${
                                  !isAccept
                                    ? "bg-destructive text-white shadow-xs"
                                    : "text-muted-foreground hover:text-foreground"
                                }`}
                                onClick={() => handleSetDecision(item.id, "rejected")}
                              >
                                Reject
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        <DialogFooter className="pt-2 border-t border-border flex items-center justify-between sm:justify-between w-full">
          <div className="text-xs text-muted-foreground">
            {requestedSkipEmployees.length > 0 ? (
              <span>
                <strong className="text-emerald-600">{acceptedCount} Accepted</strong> (waived) /{" "}
                <strong className="text-destructive">{rejectedCount} Rejected</strong> (deducted)
              </span>
            ) : (
              <span>All active loan EMIs will be deducted</span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={onClose} disabled={isPending}>
              Cancel
            </Button>
            <Button
              size="sm"
              className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold gap-1.5"
              onClick={() => onConfirm(decisions)}
              disabled={isPending}
            >
              {isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
              Confirm & Mark Paid ({selectedCount})
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
