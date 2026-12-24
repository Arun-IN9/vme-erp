import React, { useState, useEffect } from "react";
import { 
  CostCentreNode, 
  costCentreApi, 
  AllocationBasis, 
  CostAllocationBatch,
  AllocationSplit 
} from "@/lib/cost-centre-api";
import { 
  Scale, 
  ArrowRight, 
  CheckCircle2, 
  RotateCcw, 
  History, 
  AlertCircle,
  FileCheck,
  Percent,
  Sparkles
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { toast } from "sonner";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  poolNode?: CostCentreNode | null;
  onSuccess: () => void;
}

export const CostAllocationModal: React.FC<Props> = ({
  open,
  onOpenChange,
  poolNode,
  onSuccess
}) => {
  const [activeTab, setActiveTab] = useState<"NEW_ALLOCATION" | "BATCH_HISTORY">("NEW_ALLOCATION");
  const [selectedPoolId, setSelectedPoolId] = useState<string>("");
  const [basis, setBasis] = useState<AllocationBasis>("BY_VALUE");
  const [amount, setAmount] = useState<number>(0);
  const [selectedTargetIds, setSelectedTargetIds] = useState<string[]>([]);
  const [manualRatios, setManualRatios] = useState<Record<string, number>>({});
  const [notes, setNotes] = useState("");

  const allNodes = costCentreApi.getNodes();
  const poolNodes = allNodes.filter(n => n.is_allocation_pool || n.code.includes("POOL"));
  const currentPool = allNodes.find(n => n.id === (poolNode ? poolNode.id : selectedPoolId));

  // Find candidate target profit centres under the same work order
  const targetCandidates = allNodes.filter(n => 
    currentPool && 
    n.work_order_id === currentPool.work_order_id && 
    n.id !== currentPool.id && 
    (n.centre_type === "PROFIT_CENTRE" || n.level === 1) &&
    !n.is_allocation_pool
  );

  const batches = costCentreApi.getAllocations();

  useEffect(() => {
    if (poolNode) {
      setSelectedPoolId(poolNode.id);
      setBasis(poolNode.allocation_basis || "BY_VALUE");
    } else if (poolNodes.length > 0 && !selectedPoolId) {
      setSelectedPoolId(poolNodes[0].id);
    }
  }, [poolNode, poolNodes]);

  useEffect(() => {
    // Select all candidates by default
    if (targetCandidates.length > 0 && selectedTargetIds.length === 0) {
      setSelectedTargetIds(targetCandidates.map(t => t.id));
      
      // Calculate equal initial manual ratios
      const equalRatio = Math.round((100 / targetCandidates.length) * 100) / 100;
      const initialRatios: Record<string, number> = {};
      targetCandidates.forEach(t => {
        initialRatios[t.id] = equalRatio;
      });
      setManualRatios(initialRatios);
    }
  }, [selectedPoolId, targetCandidates]);

  // Compute live preview splits
  const computePreviewSplits = (): AllocationSplit[] => {
    if (!amount || selectedTargetIds.length === 0) return [];
    const targets = targetCandidates.filter(t => selectedTargetIds.includes(t.id));
    if (targets.length === 0) return [];

    const splits: AllocationSplit[] = [];

    if (basis === "EQUAL_SPLIT") {
      const splitAmount = Math.round((amount / targets.length) * 100) / 100;
      const ratio = Math.round((100 / targets.length) * 10) / 10;
      targets.forEach(t => {
        splits.push({
          target_cost_centre_id: t.id,
          target_cost_centre_name: t.name,
          target_path: t.path,
          ratio_percentage: ratio,
          allocated_amount: splitAmount
        });
      });
    } else if (basis === "BY_VALUE" || basis === "BY_AREA" || basis === "BY_QUANTITY") {
      let totalMeasure = 0;
      targets.forEach(t => {
        const val = t.quantity || t.revised_budget || t.base_budget || 1;
        totalMeasure += val;
      });

      targets.forEach(t => {
        const val = t.quantity || t.revised_budget || t.base_budget || 1;
        const ratio = totalMeasure > 0 ? (val / totalMeasure) * 100 : (100 / targets.length);
        const splitAmount = Math.round((amount * (ratio / 100)) * 100) / 100;
        splits.push({
          target_cost_centre_id: t.id,
          target_cost_centre_name: t.name,
          target_path: t.path,
          ratio_percentage: Math.round(ratio * 10) / 10,
          allocated_amount: splitAmount
        });
      });
    } else if (basis === "BY_MANUAL_RATIO") {
      targets.forEach(t => {
        const ratio = manualRatios[t.id] || 0;
        const splitAmount = Math.round((amount * (ratio / 100)) * 100) / 100;
        splits.push({
          target_cost_centre_id: t.id,
          target_cost_centre_name: t.name,
          target_path: t.path,
          ratio_percentage: ratio,
          allocated_amount: splitAmount
        });
      });
    }

    return splits;
  };

  const previewSplits = computePreviewSplits();

  const handlePostAllocation = () => {
    if (!currentPool) {
      toast.error("Please select an allocation pool.");
      return;
    }
    if (amount <= 0) {
      toast.error("Please enter a valid amount to allocate.");
      return;
    }
    if (selectedTargetIds.length === 0) {
      toast.error("Please select at least one target profit centre.");
      return;
    }

    const res = costCentreApi.runAllocation(
      currentPool.id,
      selectedTargetIds,
      basis,
      amount,
      notes,
      manualRatios
    );

    if (res.success && res.batch) {
      toast.success(`Allocation Batch ${res.batch.batch_no} posted! Distributed ₹ ${amount.toLocaleString("en-IN")} across ${res.batch.splits.length} centres.`);
      onSuccess();
      onOpenChange(false);
    } else {
      toast.error(res.error || "Failed to post allocation");
    }
  };

  const handleReverseBatch = (batchId: string) => {
    if (confirm("Are you sure you want to reverse this allocation batch? This will cancel all generated ledger entries.")) {
      const res = costCentreApi.reverseAllocation(batchId);
      if (res.success) {
        toast.success(res.message || "Batch reversed");
        onSuccess();
      } else {
        toast.error(res.message || "Failed to reverse");
      }
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center justify-between">
            <DialogTitle className="flex items-center gap-2">
              <Scale className="h-5 w-5 text-amber-600" />
              Shared Cost Allocation Engine
            </DialogTitle>
            <div className="flex items-center gap-1 bg-muted p-0.5 rounded-lg text-xs">
              <button
                className={`px-3 py-1 rounded-md font-medium transition ${
                  activeTab === "NEW_ALLOCATION" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
                }`}
                onClick={() => setActiveTab("NEW_ALLOCATION")}
              >
                Run Allocation
              </button>
              <button
                className={`px-3 py-1 rounded-md font-medium transition ${
                  activeTab === "BATCH_HISTORY" ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
                }`}
                onClick={() => setActiveTab("BATCH_HISTORY")}
              >
                Batch Audit History ({batches.length})
              </button>
            </div>
          </div>
          <DialogDescription>
            Apportion common site mobilisation, supervision, crane setup, or yard overhead pools to individual towers with full double-entry auditability.
          </DialogDescription>
        </DialogHeader>

        {activeTab === "NEW_ALLOCATION" ? (
          <div className="space-y-4 py-2">
            {/* Step 1: Pool & Basis Selection */}
            <div className="grid grid-cols-3 gap-3 p-3.5 bg-muted/40 rounded-lg border border-border">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-foreground">Source Overhead Pool *</label>
                <Select value={selectedPoolId} onValueChange={setSelectedPoolId}>
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue placeholder="Select Pool" />
                  </SelectTrigger>
                  <SelectContent>
                    {poolNodes.map(p => (
                      <SelectItem key={p.id} value={p.id}>
                        [{p.code}] {p.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-foreground">Distribution Basis *</label>
                <Select value={basis} onValueChange={(val: AllocationBasis) => setBasis(val)}>
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="BY_VALUE">Apportion By Budget / Value Share (%)</SelectItem>
                    <SelectItem value="BY_AREA">Apportion By Built-up Area (m²)</SelectItem>
                    <SelectItem value="BY_QUANTITY">Apportion By Quantity / Units</SelectItem>
                    <SelectItem value="EQUAL_SPLIT">Equal 50:50 Split</SelectItem>
                    <SelectItem value="BY_MANUAL_RATIO">Custom Manual % Ratio</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-foreground">Pool Amount to Allocate (₹) *</label>
                <Input
                  type="number"
                  placeholder="e.g. 500000"
                  value={amount || ""}
                  onChange={e => setAmount(Number(e.target.value))}
                  className="h-8 font-mono text-xs"
                />
              </div>
            </div>

            {/* Step 2: Target Towers Selection */}
            <div className="space-y-2">
              <label className="text-xs font-semibold text-foreground flex items-center justify-between">
                <span>Select Target Profit Centres (Towers):</span>
                <span className="text-[11px] text-muted-foreground font-normal">
                  {selectedTargetIds.length} of {targetCandidates.length} Selected
                </span>
              </label>

              <div className="grid grid-cols-2 gap-2">
                {targetCandidates.map(t => {
                  const isChecked = selectedTargetIds.includes(t.id);
                  return (
                    <div
                      key={t.id}
                      onClick={() => {
                        setSelectedTargetIds(prev => 
                          isChecked ? prev.filter(id => id !== t.id) : [...prev, t.id]
                        );
                      }}
                      className={`p-2.5 rounded-lg border cursor-pointer flex items-center justify-between transition ${
                        isChecked ? "border-primary bg-primary/5 dark:bg-primary/10" : "border-border bg-card opacity-60"
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => {}}
                          className="h-4 w-4 rounded border-gray-300 text-primary"
                        />
                        <div>
                          <div className="font-bold text-xs text-foreground">{t.name}</div>
                          <div className="text-[10px] text-muted-foreground font-mono">{t.code} • Budget: ₹ {t.revised_budget.toLocaleString("en-IN")}</div>
                        </div>
                      </div>

                      {basis === "BY_MANUAL_RATIO" && isChecked && (
                        <div className="flex items-center gap-1" onClick={e => e.stopPropagation()}>
                          <Input
                            type="number"
                            value={manualRatios[t.id] || ""}
                            onChange={e => setManualRatios(prev => ({ ...prev, [t.id]: Number(e.target.value) }))}
                            className="w-16 h-7 text-xs font-mono text-right"
                          />
                          <span className="text-xs text-muted-foreground">%</span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Step 3: Live Split Calculation Preview */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-foreground uppercase tracking-wider flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                  Live Apportionment Split Preview
                </h4>
                <span className="text-[11px] font-mono font-bold text-foreground">
                  Total Allocated: ₹ {previewSplits.reduce((s, c) => s + c.allocated_amount, 0).toLocaleString("en-IN")}
                </span>
              </div>

              <div className="bg-card border border-border rounded-lg overflow-hidden">
                <table className="w-full text-xs">
                  <thead className="bg-muted/60 border-b border-border text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    <tr>
                      <th className="py-2 px-3 text-left">Target Centre</th>
                      <th className="py-2 px-3 text-center">Path</th>
                      <th className="py-2 px-3 text-right">Ratio Share %</th>
                      <th className="py-2 px-3 text-right">Apportioned Debit Amount (₹)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {previewSplits.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="py-6 text-center text-muted-foreground italic">
                          Enter amount and select target profit centres to preview live breakdown.
                        </td>
                      </tr>
                    ) : (
                      previewSplits.map(s => (
                        <tr key={s.target_cost_centre_id}>
                          <td className="py-2 px-3 font-semibold text-foreground">{s.target_cost_centre_name}</td>
                          <td className="py-2 px-3 text-center font-mono text-[10px] text-muted-foreground">{s.target_path}</td>
                          <td className="py-2 px-3 text-right font-mono font-bold text-amber-600">{s.ratio_percentage}%</td>
                          <td className="py-2 px-3 text-right font-mono font-bold text-rose-600">
                            + ₹ {s.allocated_amount.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Step 4: Notes */}
            <div className="space-y-1">
              <label className="text-xs font-semibold text-foreground">Allocation Journal Memo</label>
              <Input
                placeholder="e.g. Month-end site office & tower crane mobilisation absorption"
                value={notes}
                onChange={e => setNotes(e.target.value)}
                className="h-8 text-xs"
              />
            </div>
          </div>
        ) : (
          /* BATCH AUDIT HISTORY TAB */
          <div className="space-y-3 py-2">
            {batches.length === 0 ? (
              <div className="py-12 text-center text-muted-foreground">
                <History className="h-8 w-8 mx-auto mb-2 opacity-40" />
                <p className="font-medium text-xs">No previous allocation batches recorded.</p>
              </div>
            ) : (
              batches.map(b => (
                <div key={b.id} className="p-3 bg-card border border-border rounded-lg space-y-2 shadow-sm">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-xs text-primary">{b.batch_no}</span>
                      <span className="text-[11px] text-muted-foreground">Run Date: {b.run_date}</span>
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        b.status === "POSTED" ? "bg-emerald-100 text-emerald-800 border border-emerald-200" : "bg-rose-100 text-rose-800 border border-rose-200"
                      }`}>
                        {b.status}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold text-xs text-foreground">
                        ₹ {b.total_pool_amount.toLocaleString("en-IN")}
                      </span>
                      {b.status === "POSTED" && (
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-7 px-2 text-xs text-rose-600 border-rose-200 hover:bg-rose-50"
                          onClick={() => handleReverseBatch(b.id)}
                        >
                          <RotateCcw className="h-3 w-3 mr-1" /> Reverse
                        </Button>
                      )}
                    </div>
                  </div>

                  <div className="text-xs text-muted-foreground">
                    <span className="font-medium text-foreground">Source Pool:</span> {b.pool_name} ({b.allocation_basis})
                  </div>

                  <div className="bg-muted/40 p-2 rounded text-[11px] space-y-1">
                    {b.splits.map((s, idx) => (
                      <div key={idx} className="flex justify-between font-mono">
                        <span>→ {s.target_cost_centre_name} ({s.ratio_percentage}%)</span>
                        <span className="font-bold text-foreground">₹ {s.allocated_amount.toLocaleString("en-IN")}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ))
            )}
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            Close
          </Button>
          {activeTab === "NEW_ALLOCATION" && (
            <Button size="sm" className="bg-amber-600 hover:bg-amber-700 text-white gap-1.5" onClick={handlePostAllocation}>
              <Scale className="h-3.5 w-3.5" /> Post Allocation Batch
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
