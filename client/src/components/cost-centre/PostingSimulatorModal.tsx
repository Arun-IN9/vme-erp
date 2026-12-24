import React, { useState } from "react";
import { 
  costCentreApi, 
  CostCentreNode, 
  VoucherType, 
  TransactionType 
} from "@/lib/cost-centre-api";
import { DEFAULT_ACCOUNTING_HEADS } from "@/lib/precast-templates-data";
import { 
  FileText, 
  CheckCircle2, 
  AlertCircle, 
  Plus, 
  ShieldCheck, 
  ShieldAlert,
  ArrowRight
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { toast } from "sonner";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess: () => void;
  initialNodeId?: string;
}

export const PostingSimulatorModal: React.FC<Props> = ({
  open,
  onOpenChange,
  onSuccess,
  initialNodeId
}) => {
  const nodes = costCentreApi.getNodes();
  const [selectedNodeId, setSelectedNodeId] = useState<string>(initialNodeId || "");
  const [voucherType, setVoucherType] = useState<VoucherType>("EXPENSE");
  const [voucherNo, setVoucherNo] = useState(`VOUCH/${new Date().getFullYear()}/${Math.floor(100 + Math.random() * 900)}`);
  const [amount, setAmount] = useState<number>(0);
  const [date, setDate] = useState(new Date().toISOString().split("T")[0]);
  const [accountingHeadId, setAccountingHeadId] = useState("ah-mat-cem");
  const [notes, setNotes] = useState("");

  React.useEffect(() => {
    if (initialNodeId) setSelectedNodeId(initialNodeId);
  }, [initialNodeId]);

  const selectedNode = nodes.find(n => n.id === selectedNodeId);
  const selectedHead = DEFAULT_ACCOUNTING_HEADS.find(h => h.id === accountingHeadId);

  // Determine transaction type based on voucher type
  const isRevenue = voucherType === "CLIENT_RA_INVOICE";
  const transactionType: TransactionType = isRevenue ? "CREDIT" : "DEBIT";

  // Check validation rules
  let isLeafValid = true;
  let validationMessage = "";

  if (selectedNode) {
    if (!selectedNode.is_leaf && !isRevenue) {
      isLeafValid = false;
      validationMessage = `Rule Violation: "${selectedNode.name}" is an intermediate parent node (Level ${selectedNode.level}). ERP requires posting to active leaf elements only.`;
    } else if (isRevenue && selectedNode.centre_type !== "PROFIT_CENTRE") {
      isLeafValid = false;
      validationMessage = `Rule Violation: RA Billing Revenue can only be credited against designated Profit Centres (e.g. Towers/Blocks).`;
    }
  }

  const handlePostTransaction = () => {
    if (!selectedNode) {
      toast.error("Please select a Cost / Profit Centre.");
      return;
    }
    if (!isLeafValid) {
      toast.error(validationMessage);
      return;
    }
    if (amount <= 0) {
      toast.error("Please enter a valid transaction amount.");
      return;
    }

    const res = costCentreApi.postTransaction({
      date,
      cost_centre_id: selectedNode.id,
      cost_centre_name: selectedNode.name,
      cost_centre_path: selectedNode.path,
      work_order_id: selectedNode.work_order_id,
      accounting_head_id: selectedHead?.id || "ah-mat-cem",
      accounting_head_name: selectedHead?.name || "Direct Material",
      accounting_head_category: selectedHead?.category || "DIRECT_MATERIAL",
      voucher_no: voucherNo,
      voucher_type: voucherType,
      transaction_type: transactionType,
      amount,
      notes: notes.trim() || `ERP ${voucherType} Voucher Posting`
    });

    if (res.success) {
      toast.success(`Voucher ${voucherNo} posted successfully! Updated ₹ ${amount.toLocaleString("en-IN")} to ${selectedNode.name}.`);
      onSuccess();
      onOpenChange(false);
    } else {
      toast.error(res.error || "Failed to post transaction");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileText className="h-5 w-5 text-primary" />
            Financial Transaction Entry & Tagging
          </DialogTitle>
          <DialogDescription>
            Simulate posting an Expense, Purchase, Payroll, or Client RA Invoice directly tagged to a specific Cost Centre node.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {/* Voucher Type & Date */}
          <div className="grid grid-cols-3 gap-3 p-3 bg-muted/40 rounded-lg border border-border">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-foreground">Voucher Type *</label>
              <Select value={voucherType} onValueChange={(v: VoucherType) => setVoucherType(v)}>
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="EXPENSE">Site Expense Voucher (DEBIT)</SelectItem>
                  <SelectItem value="PURCHASE">Purchase Invoice / GRN (DEBIT)</SelectItem>
                  <SelectItem value="PAYROLL">Labour / Payroll Run (DEBIT)</SelectItem>
                  <SelectItem value="CLIENT_RA_INVOICE">Client RA Progress Invoice (CREDIT)</SelectItem>
                  <SelectItem value="JOURNAL">General Journal Entry</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-foreground">Voucher Number *</label>
              <Input
                value={voucherNo}
                onChange={e => setVoucherNo(e.target.value)}
                className="h-8 font-mono text-xs"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-foreground">Posting Date *</label>
              <Input
                type="date"
                value={date}
                onChange={e => setDate(e.target.value)}
                className="h-8 text-xs"
              />
            </div>
          </div>

          {/* Target Cost Centre Selection */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-foreground">Target Cost / Profit Centre (Strict Leaf Validation) *</label>
            <Select value={selectedNodeId} onValueChange={setSelectedNodeId}>
              <SelectTrigger className="h-9 text-xs">
                <SelectValue placeholder="Select target Cost Centre node..." />
              </SelectTrigger>
              <SelectContent className="max-h-60">
                {nodes.map(n => (
                  <SelectItem key={n.id} value={n.id}>
                    {"— ".repeat(n.level)} [{n.code}] {n.name} {n.is_leaf ? "(Leaf)" : n.centre_type === "PROFIT_CENTRE" ? "(Profit Centre)" : "(Folder)"}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Validation Banner */}
          {selectedNode && (
            <div className={`p-3 rounded-lg border text-xs flex items-center gap-2.5 ${
              isLeafValid 
                ? "bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300" 
                : "bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300"
            }`}>
              {isLeafValid ? (
                <>
                  <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" />
                  <div>
                    <span className="font-bold">Posting Allowed:</span> Validated as {selectedNode.is_leaf ? "Active Leaf Node" : "Profit Centre Revenue Target"}. Path: <span className="font-mono">{selectedNode.path}</span>
                  </div>
                </>
              ) : (
                <>
                  <ShieldAlert className="h-4 w-4 text-rose-600 shrink-0" />
                  <div>
                    <span className="font-bold">Posting Blocked:</span> {validationMessage}
                  </div>
                </>
              )}
            </div>
          )}

          {/* Accounting Head & Amount */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-foreground">Cost Element / Accounting Head *</label>
              <Select value={accountingHeadId} onValueChange={setAccountingHeadId}>
                <SelectTrigger className="h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="max-h-56">
                  {DEFAULT_ACCOUNTING_HEADS.map(ah => (
                    <SelectItem key={ah.id} value={ah.id}>
                      [{ah.code}] {ah.name} ({ah.category})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-foreground">Transaction Amount (₹) *</label>
              <Input
                type="number"
                placeholder="0.00"
                value={amount || ""}
                onChange={e => setAmount(Number(e.target.value))}
                className="h-8 font-mono text-xs font-bold"
              />
            </div>
          </div>

          {/* Description */}
          <div className="space-y-1">
            <label className="text-xs font-semibold text-foreground">Transaction Memo / Invoice Details</label>
            <Input
              placeholder="e.g. UltraTech Cement Bulk Delivery Invoice #3492 or RA Bill #03 Milestone"
              value={notes}
              onChange={e => setNotes(e.target.value)}
              className="h-8 text-xs"
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button 
            size="sm" 
            disabled={!isLeafValid || amount <= 0} 
            className="gap-1.5" 
            onClick={handlePostTransaction}
          >
            <CheckCircle2 className="h-3.5 w-3.5" /> Post to Ledger
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
