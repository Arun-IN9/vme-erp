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
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Loader2, AlertCircle, Send, CheckSquare } from "lucide-react";
import { fmtINR, MONTHS } from "@/lib/hr-utils";

export interface BulkInitialPayModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedIds: Set<string>;
  employeeMap: Record<string, any>;
  month: number;
  year: number;
  allActiveLoans: any[];
  onConfirm: (skipRequests: Record<string, { skip: boolean; reason: string }>) => void;
  isPending: boolean;
}

export function BulkInitialPayModal({
  isOpen,
  onClose,
  selectedIds,
  employeeMap,
  month,
  year,
  allActiveLoans,
  onConfirm,
  isPending,
}: BulkInitialPayModalProps) {
  // Find which selected employees have active loans started on or before this month/year
  const activeLoanEmployees = useMemo(() => {
    return Array.from(selectedIds)
      .map((id) => {
        const raw = String(id).trim();
        const unpadded = !isNaN(Number(raw)) ? String(parseInt(raw, 10)) : raw;
        const padded = !isNaN(Number(raw)) ? String(parseInt(raw, 10)).padStart(5, "0") : raw;
        const emp = employeeMap[id] || employeeMap[raw] || employeeMap[unpadded] || employeeMap[padded];
        const loan = (allActiveLoans || []).find(
          (l: any) => l.emp_code === raw || l.emp_code === unpadded || l.emp_code === padded
        );
        if (!loan) return null;

        const loanDateStr = loan.date || loan.created_at;
        const loanDate = loanDateStr ? new Date(loanDateStr) : null;
        const isStarted =
          !loanDate ||
          year > loanDate.getFullYear() ||
          (year === loanDate.getFullYear() && month >= loanDate.getMonth() + 1);

        if (!isStarted) return null;

        return {
          id: raw,
          empCode: emp?.emp_code || emp?.employee_id || raw,
          name: emp?.full_name || emp?.name || raw,
          department: emp?.department?.name || emp?.department || "Staff",
          loanAmount: Number(loan.loan_amount || 0),
          emi: Number(loan.deduction_amount || 0),
          loan,
        };
      })
      .filter(Boolean) as Array<{
      id: string;
      empCode: string;
      name: string;
      department: string;
      loanAmount: number;
      emi: number;
      loan: any;
    }>;
  }, [selectedIds, employeeMap, allActiveLoans, month, year]);

  const [skipRequests, setSkipRequests] = useState<Record<string, { skip: boolean; reason: string }>>({});
  const [bulkReason, setBulkReason] = useState("");

  const handleToggleSkip = (id: string, checked: boolean) => {
    setSkipRequests((prev) => ({
      ...prev,
      [id]: {
        skip: checked,
        reason: checked ? (prev[id]?.reason || bulkReason || "") : "",
      },
    }));
  };

  const handleReasonChange = (id: string, reason: string) => {
    setSkipRequests((prev) => ({
      ...prev,
      [id]: {
        skip: prev[id]?.skip ?? true,
        reason,
      },
    }));
  };

  const handleToggleAll = (checked: boolean) => {
    const updated: Record<string, { skip: boolean; reason: string }> = {};
    activeLoanEmployees.forEach((item) => {
      updated[item.id] = {
        skip: checked,
        reason: checked ? (skipRequests[item.id]?.reason || bulkReason || "") : "",
      };
    });
    setSkipRequests(updated);
  };

  const handleApplyBulkReason = () => {
    if (!bulkReason.trim()) return;
    setSkipRequests((prev) => {
      const next = { ...prev };
      activeLoanEmployees.forEach((item) => {
        if (next[item.id]?.skip) {
          next[item.id] = { ...next[item.id], reason: bulkReason.trim() };
        }
      });
      return next;
    });
  };

  const anyCheckedMissingReason = activeLoanEmployees.some(
    (item) => skipRequests[item.id]?.skip && !skipRequests[item.id]?.reason?.trim()
  );

  const selectedCount = selectedIds.size;
  const requestedSkipCount = Object.values(skipRequests).filter((v) => v.skip).length;

  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open && !isPending) onClose(); }}>
      <DialogContent className="max-w-2xl max-h-[85vh] flex flex-col p-6">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <CheckSquare className="w-5 h-5 text-green-600" />
            Bulk Initial Pay — {MONTHS[month - 1]} {year}
          </DialogTitle>
          <DialogDescription>
            Processing salary generation for <strong>{selectedCount}</strong> selected employee(s).
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto space-y-4 py-2">
          {activeLoanEmployees.length === 0 ? (
            <div className="p-4 bg-muted/30 border border-border rounded-lg text-sm text-muted-foreground">
              None of the <strong>{selectedCount}</strong> selected employees currently have active loans. Salaries will be generated with standard biometric LOP and deductions, and sent to Accounts as <strong>PENDING</strong>.
            </div>
          ) : (
            <div className="space-y-3">
              <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-lg text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <strong>{activeLoanEmployees.length}</strong> of the selected employee(s) have an active loan. You can optionally request Accounts to <strong>skip their loan deduction</strong> for this month by checking the box and providing a reason.
                </div>
              </div>

              {/* Bulk Controls */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2 p-2 bg-muted/40 rounded-lg text-xs">
                <label className="flex items-center gap-2 cursor-pointer font-semibold">
                  <Checkbox
                    checked={
                      activeLoanEmployees.length > 0 &&
                      activeLoanEmployees.every((item) => skipRequests[item.id]?.skip)
                    }
                    onCheckedChange={(checked) => handleToggleAll(!!checked)}
                  />
                  <span>Select All ({activeLoanEmployees.length}) for Skip Request</span>
                </label>
                <div className="flex items-center gap-1.5 flex-1 max-w-xs">
                  <Input
                    placeholder="Common reason (e.g. Festival / Medical)"
                    value={bulkReason}
                    onChange={(e) => setBulkReason(e.target.value)}
                    className="h-7 text-xs bg-background"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 text-xs shrink-0"
                    onClick={handleApplyBulkReason}
                    disabled={!bulkReason.trim()}
                  >
                    Apply to Checked
                  </Button>
                </div>
              </div>

              {/* Table of Active Loan Employees */}
              <div className="border border-border rounded-lg overflow-hidden max-h-60 overflow-y-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-muted text-muted-foreground uppercase text-[10px] font-bold border-b border-border sticky top-0 z-10 backdrop-blur-xs">
                    <tr>
                      <th className="px-3 py-2 w-10 text-center">Skip?</th>
                      <th className="px-3 py-2">Emp Code</th>
                      <th className="px-3 py-2">Employee Name</th>
                      <th className="px-3 py-2 text-right">Monthly EMI</th>
                      <th className="px-3 py-2 w-1/2">Reason for Skip Request</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {activeLoanEmployees.map((item) => {
                      const isChecked = !!skipRequests[item.id]?.skip;
                      const reasonVal = skipRequests[item.id]?.reason || "";
                      return (
                        <tr key={item.id} className={isChecked ? "bg-amber-500/5" : ""}>
                          <td className="px-3 py-2 text-center">
                            <Checkbox
                              checked={isChecked}
                              onCheckedChange={(c) => handleToggleSkip(item.id, !!c)}
                            />
                          </td>
                          <td className="px-3 py-2 font-mono text-[11px] font-semibold">{item.empCode}</td>
                          <td className="px-3 py-2 font-medium">{item.name}</td>
                          <td className="px-3 py-2 text-right font-mono font-semibold text-amber-600">
                            {fmtINR(item.emi)}
                          </td>
                          <td className="px-3 py-2">
                            <Input
                              placeholder="Reason required for skip..."
                              value={reasonVal}
                              onChange={(e) => handleReasonChange(item.id, e.target.value)}
                              disabled={!isChecked}
                              className={`h-7 text-xs ${
                                isChecked && !reasonVal.trim() ? "border-destructive bg-destructive/5" : ""
                              } ${!isChecked ? "bg-muted/40 cursor-not-allowed opacity-60" : "bg-background"}`}
                            />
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
            {requestedSkipCount > 0 ? (
              <span className="text-amber-600 font-semibold">
                {requestedSkipCount} skip request(s) will be submitted to Accounts
              </span>
            ) : (
              <span>Standard EMI deduction will apply to active loans</span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={onClose} disabled={isPending}>
              Cancel
            </Button>
            <Button
              size="sm"
              className="bg-green-600 hover:bg-green-700 text-white font-semibold gap-1.5"
              onClick={() => onConfirm(skipRequests)}
              disabled={isPending || anyCheckedMissingReason}
            >
              {isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              Submit Initial Pay ({selectedCount})
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
