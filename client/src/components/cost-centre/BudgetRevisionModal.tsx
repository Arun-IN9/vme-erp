import React, { useState } from "react";
import { CostCentreNode, costCentreApi, BudgetRevision } from "@/lib/cost-centre-api";
import { TrendingUp, History, CheckCircle2, AlertCircle, FileCheck, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { toast } from "sonner";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  node: CostCentreNode | null;
  onSuccess: () => void;
}

export const BudgetRevisionModal: React.FC<Props> = ({
  open,
  onOpenChange,
  node,
  onSuccess
}) => {
  const [newBudget, setNewBudget] = useState<number>(0);
  const [reason, setReason] = useState("");
  const [approvedBy, setApprovedBy] = useState("S. Ramanathan (VP Projects)");

  React.useEffect(() => {
    if (node) {
      setNewBudget(node.revised_budget || node.base_budget || 0);
      setReason("");
    }
  }, [node]);

  if (!node) return null;

  const currentBudget = node.revised_budget || node.base_budget || 0;
  const varianceAmount = newBudget - currentBudget;
  const variancePercent = currentBudget > 0 ? (varianceAmount / currentBudget) * 100 : 0;

  const nodeRevisions = costCentreApi.getRevisions().filter(r => r.cost_centre_id === node.id);

  const handleSaveRevision = () => {
    if (newBudget <= 0) {
      toast.error("Please enter a valid revised budget amount.");
      return;
    }
    if (!reason.trim()) {
      toast.error("Please provide a justification reason for this budget revision.");
      return;
    }
    if (!approvedBy.trim()) {
      toast.error("Please enter the Approver's Name.");
      return;
    }

    const res = costCentreApi.recordBudgetRevision(
      node.id,
      newBudget,
      reason.trim(),
      approvedBy.trim()
    );

    if (res.success) {
      toast.success(`Budget updated for "${node.name}". Revision recorded in audit log.`);
      onSuccess();
      onOpenChange(false);
    } else {
      toast.error(res.error || "Failed to record budget revision");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <TrendingUp className="h-5 w-5 text-primary" />
            Budget Revision & Audit Control: {node.name}
          </DialogTitle>
          <DialogDescription>
            Cost Centre Code: <span className="font-mono font-bold text-foreground">{node.code}</span> • Path: <span className="font-mono text-xs">{node.path}</span>
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {/* Current Budget Summary Card */}
          <div className="grid grid-cols-3 gap-3 p-3.5 bg-muted/40 rounded-lg border border-border">
            <div>
              <div className="text-[11px] text-muted-foreground uppercase font-bold">Base Initial Budget</div>
              <div className="font-mono text-sm font-semibold text-foreground mt-0.5">
                ₹ {node.base_budget.toLocaleString("en-IN")}
              </div>
            </div>

            <div>
              <div className="text-[11px] text-muted-foreground uppercase font-bold">Current Active Budget</div>
              <div className="font-mono text-sm font-bold text-primary mt-0.5">
                ₹ {currentBudget.toLocaleString("en-IN")}
              </div>
            </div>

            <div>
              <div className="text-[11px] text-muted-foreground uppercase font-bold">Total Revisions</div>
              <div className="font-mono text-sm font-semibold text-foreground mt-0.5">
                {nodeRevisions.length} Prior Revisions
              </div>
            </div>
          </div>

          {/* New Revision Form */}
          <div className="p-4 bg-card rounded-lg border border-border space-y-3">
            <h4 className="text-xs font-bold text-foreground uppercase tracking-wider">Propose New Revised Budget</h4>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-foreground">New Budget Amount (₹) *</label>
                <Input
                  type="number"
                  value={newBudget || ""}
                  onChange={e => setNewBudget(Number(e.target.value))}
                  className="h-8 font-mono text-xs font-bold"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-foreground">Authorizing Approver *</label>
                <Input
                  value={approvedBy}
                  onChange={e => setApprovedBy(e.target.value)}
                  placeholder="e.g. Director / COO"
                  className="h-8 text-xs"
                />
              </div>
            </div>

            {/* Live Delta Banner */}
            <div className={`p-2.5 rounded-lg flex items-center justify-between text-xs font-mono font-bold ${
              varianceAmount > 0 
                ? "bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-950/40 dark:text-amber-300"
                : varianceAmount < 0
                  ? "bg-emerald-50 text-emerald-800 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300"
                  : "bg-muted text-muted-foreground"
            }`}>
              <span>Budget Change Variance:</span>
              <span>
                {varianceAmount > 0 ? `+ ₹ ${varianceAmount.toLocaleString("en-IN")} (+${Math.round(variancePercent * 10) / 10}%)` : varianceAmount < 0 ? `- ₹ ${Math.abs(varianceAmount).toLocaleString("en-IN")} (${Math.round(variancePercent * 10) / 10}%)` : "No Change"}
              </span>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-foreground">Justification Reason (Mandatory Audit Requirement) *</label>
              <Input
                value={reason}
                onChange={e => setReason(e.target.value)}
                placeholder="e.g. Scope expansion: Added 12 additional shear wall panels on 7th floor as per revised structural drawings"
                className="h-8 text-xs"
              />
            </div>
          </div>

          {/* Historical Revisions Log */}
          <div className="space-y-2">
            <h4 className="text-xs font-bold text-foreground uppercase tracking-wider flex items-center gap-1.5">
              <History className="h-3.5 w-3.5 text-muted-foreground" />
              Revision Audit History
            </h4>

            {nodeRevisions.length === 0 ? (
              <div className="p-3 bg-muted/20 border border-border/50 rounded-lg text-center text-xs text-muted-foreground italic">
                No past revisions recorded for this cost centre. Base budget remains original.
              </div>
            ) : (
              <div className="space-y-2 max-h-40 overflow-y-auto pr-1">
                {nodeRevisions.map(rev => (
                  <div key={rev.id} className="p-2.5 bg-muted/30 border border-border rounded-lg text-xs space-y-1">
                    <div className="flex items-center justify-between font-mono">
                      <span className="font-bold text-primary">Revision #{rev.revision_no} • {rev.revision_date}</span>
                      <span className="text-muted-foreground font-sans">Approved by: {rev.approved_by}</span>
                    </div>
                    <div className="flex items-center gap-2 font-mono text-[11px]">
                      <span className="text-muted-foreground">₹ {rev.old_amount.toLocaleString("en-IN")}</span>
                      <ArrowRight className="h-3 w-3 text-muted-foreground" />
                      <span className="font-bold text-foreground">₹ {rev.new_amount.toLocaleString("en-IN")}</span>
                      <span className={`px-1.5 py-0.2 rounded text-[10px] ${rev.variance >= 0 ? "text-amber-600 font-bold" : "text-emerald-600 font-bold"}`}>
                        ({rev.variance >= 0 ? `+₹${rev.variance.toLocaleString("en-IN")}` : `-₹${Math.abs(rev.variance).toLocaleString("en-IN")}`})
                      </span>
                    </div>
                    <div className="text-[11px] text-muted-foreground italic">
                      "{rev.reason}"
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button size="sm" onClick={handleSaveRevision}>
            <CheckCircle2 className="h-3.5 w-3.5 mr-1" /> Commit Budget Revision
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
