import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { Loader2, Upload, AlertTriangle, ShieldCheck, CheckCircle2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

interface SubcontractorPayModalProps {
  isOpen: boolean;
  onClose: () => void;
  subcontractorId: number;
  subcontractorName: string;
  projectCode: string;
  totalPayable: number;
  currentPaid: number;
  balance: number;
  paymentId?: string;
  onSuccess: () => void;
}

export function SubcontractorPayModal({
  isOpen,
  onClose,
  subcontractorId,
  subcontractorName,
  projectCode,
  totalPayable,
  currentPaid,
  balance,
  paymentId,
  onSuccess,
}: SubcontractorPayModalProps) {
  const [amount, setAmount] = useState<number | "">("");
  const [paymentMode, setPaymentMode] = useState<string>("Bank Transfer");
  const [remarks, setRemarks] = useState<string>("");
  const [proofFile, setProofFile] = useState<File | null>(null);
  const [isConfirming, setIsConfirming] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  const formatINR = (n: number) => "₹" + Math.round(n).toLocaleString("en-IN");

  const handleInitialSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const payNum = Number(amount);

    if (!payNum || payNum <= 0) {
      toast.error("Please enter a valid payment amount greater than zero.");
      return;
    }

    if (payNum > balance + 0.01) {
      toast.error(`Payment amount (${formatINR(payNum)}) exceeds remaining balance (${formatINR(balance)}).`);
      return;
    }

    // Open double-check confirmation prompt
    setIsConfirming(true);
  };

  const handleConfirmPay = async () => {
    const payNum = Number(amount);
    if (!payNum || payNum <= 0) return;

    setIsSubmitting(true);
    try {
      let uploadedProofUrl: string | null = null;

      // Handle optional proof attachment upload
      if (proofFile) {
        const fileExt = proofFile.name.split(".").pop();
        const fileName = `subcon_proof_${subcontractorId}_${Date.now()}.${fileExt}`;
        const { data: uploadData, error: uploadErr } = await supabase.storage
          .from("documents")
          .upload(`payroll_receipts/${fileName}`, proofFile, { upsert: true });

        if (!uploadErr && uploadData) {
          const { data: pubUrl } = supabase.storage.from("documents").getPublicUrl(`payroll_receipts/${fileName}`);
          uploadedProofUrl = pubUrl?.publicUrl || null;
        }
      }

      // 1. Ensure subcontractor_payments parent record exists
      let targetPaymentId = paymentId;
      const newTotalPaid = currentPaid + payNum;
      const newStatus = newTotalPaid >= totalPayable - 1 ? "Paid" : "Partial";

      if (!targetPaymentId) {
        const { data: upsertData, error: upsertErr } = await (supabase as any)
          .from("subcontractor_payments")
          .upsert({
            subcontractor_id: subcontractorId,
            subcontractor_name: subcontractorName,
            project_code: projectCode,
            total_payable: totalPayable,
            total_paid: newTotalPaid,
            status: newStatus,
            last_synced_at: new Date().toISOString(),
          }, { onConflict: "subcontractor_id,project_code" })
          .select("id")
          .single();

        if (upsertErr) throw upsertErr;
        targetPaymentId = upsertData.id;
      } else {
        const { error: updateErr } = await (supabase as any)
          .from("subcontractor_payments")
          .update({
            total_paid: newTotalPaid,
            status: newStatus,
            last_synced_at: new Date().toISOString(),
          })
          .eq("id", targetPaymentId);

        if (updateErr) throw updateErr;
      }

      // 2. Insert into subcontractor_payment_logs
      const { data: userData } = await supabase.auth.getUser();
      const { error: logErr } = await (supabase as any)
        .from("subcontractor_payment_logs")
        .insert({
          payment_id: targetPaymentId,
          subcontractor_id: subcontractorId,
          amount_paid: payNum,
          payment_mode: paymentMode,
          remarks: remarks || `Payment processed via ${paymentMode}`,
          proof_url: uploadedProofUrl,
          created_by: userData?.user?.id || null,
        });

      if (logErr) throw logErr;

      // 3. Record Audit Log
      await (supabase as any).from("hr_payroll_audit_logs").insert({
        entity_type: "subcontractor_payment",
        entity_id: String(targetPaymentId),
        action: "PAYMENT_RECORDED",
        old_value: `Paid: ${currentPaid}, Status: ${currentPaid === 0 ? "Pending" : "Partial"}`,
        new_value: `Paid: ${newTotalPaid}, Status: ${newStatus}`,
        performed_by: userData?.user?.id || null,
        remarks: `Recorded payment of ${formatINR(payNum)} via ${paymentMode}`,
      });

      toast.success(`Payment of ${formatINR(payNum)} successfully logged for ${subcontractorName}!`);
      onSuccess();
      handleClose();
    } catch (err: any) {
      console.error("Payment processing error:", err);
      toast.error(err.message || "Failed to log subcontractor payment.");
    } finally {
      setIsSubmitting(false);
      setIsConfirming(false);
    }
  };

  const handleClose = () => {
    setAmount("");
    setPaymentMode("Bank Transfer");
    setRemarks("");
    setProofFile(null);
    setIsConfirming(false);
    setIsSubmitting(false);
    onClose();
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && handleClose()}>
      <DialogContent className="max-w-md bg-card border-border">
        <DialogHeader>
          <DialogTitle className="text-base font-bold flex items-center gap-2">
            Record Subcontractor Payout
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            Project: <strong className="text-foreground">{projectCode}</strong> | Contractor: <strong className="text-foreground">{subcontractorName}</strong>
          </DialogDescription>
        </DialogHeader>

        {!isConfirming ? (
          <form onSubmit={handleInitialSubmit} className="space-y-4 py-2">
            {/* Financial Summary Cards */}
            <div className="grid grid-cols-3 gap-2 p-3 bg-muted/30 border border-border rounded-lg text-center text-xs">
              <div>
                <span className="text-[10px] uppercase text-muted-foreground block">Total Payable</span>
                <span className="font-bold font-mono">{formatINR(totalPayable)}</span>
              </div>
              <div>
                <span className="text-[10px] uppercase text-muted-foreground block">Already Paid</span>
                <span className="font-bold font-mono text-green-600 dark:text-green-400">{formatINR(currentPaid)}</span>
              </div>
              <div>
                <span className="text-[10px] uppercase text-muted-foreground block">Remaining Balance</span>
                <span className="font-bold font-mono text-primary">{formatINR(balance)}</span>
              </div>
            </div>

            {/* Amount Input */}
            <div className="space-y-1.5">
              <Label htmlFor="payAmount" className="text-xs font-semibold">
                Amount Being Paid (₹) <span className="text-destructive">*</span>
              </Label>
              <Input
                id="payAmount"
                type="number"
                step="0.01"
                placeholder={`Max ${balance}`}
                value={amount}
                onChange={(e) => setAmount(e.target.value === "" ? "" : Number(e.target.value))}
                className="font-mono text-sm"
                required
              />
            </div>

            {/* Mode of Payment Dropdown */}
            <div className="space-y-1.5">
              <Label htmlFor="payMode" className="text-xs font-semibold">
                Mode of Payment <span className="text-destructive">*</span>
              </Label>
              <Select value={paymentMode} onValueChange={setPaymentMode}>
                <SelectTrigger id="payMode" className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Bank Transfer">Bank Transfer (NEFT / RTGS)</SelectItem>
                  <SelectItem value="UPI">UPI / Digital Payout</SelectItem>
                  <SelectItem value="Cheque">Cheque</SelectItem>
                  <SelectItem value="Cash">Cash</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Remarks */}
            <div className="space-y-1.5">
              <Label htmlFor="payRemarks" className="text-xs font-semibold">
                Payment Remarks / Reference No.
              </Label>
              <Textarea
                id="payRemarks"
                placeholder="e.g. UTR #1298491823 or Bill #4 Clearance"
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                className="text-xs h-20"
              />
            </div>

            {/* Optional Proof Attachment */}
            <div className="space-y-1.5">
              <Label htmlFor="payProof" className="text-xs font-semibold flex items-center justify-between">
                <span>Proof Attachment (Optional)</span>
                <span className="text-[10px] text-muted-foreground">PDF / Image</span>
              </Label>
              <div className="flex items-center gap-2">
                <Input
                  id="payProof"
                  type="file"
                  accept="image/*,application/pdf"
                  onChange={(e) => setProofFile(e.target.files?.[0] || null)}
                  className="text-xs h-9"
                />
                {proofFile && (
                  <span className="text-[10px] font-mono text-green-600 dark:text-green-400 shrink-0 flex items-center gap-1">
                    <CheckCircle2 className="w-3 h-3" /> Selected
                  </span>
                )}
              </div>
            </div>

            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" size="sm" onClick={handleClose}>
                Cancel
              </Button>
              <Button type="submit" size="sm" className="font-semibold">
                Review & Confirm
              </Button>
            </DialogFooter>
          </form>
        ) : (
          /* Double-Click Confirmation Prompt */
          <div className="space-y-4 py-2 animate-in fade-in">
            <div className="p-4 bg-amber-500/10 border border-amber-500/30 rounded-lg space-y-2">
              <div className="flex items-center gap-2 text-amber-600 font-bold text-sm">
                <AlertTriangle className="w-4 h-4" /> Please Confirm Payout Details
              </div>
              <p className="text-xs text-muted-foreground">
                You are about to record a non-reversible payment entry for <strong>{subcontractorName}</strong>.
              </p>
              <div className="text-xs space-y-1 pt-2 font-mono border-t border-amber-500/20">
                <div>Amount: <strong className="text-foreground">{formatINR(Number(amount))}</strong></div>
                <div>Payment Mode: <strong className="text-foreground">{paymentMode}</strong></div>
                {remarks && <div>Remarks: <span className="text-muted-foreground">{remarks}</span></div>}
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsConfirming(false)}
                disabled={isSubmitting}
              >
                Back to Edit
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={handleConfirmPay}
                disabled={isSubmitting}
                className="bg-green-600 hover:bg-green-700 text-white font-bold"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" /> Processing...
                  </>
                ) : (
                  <>
                    <ShieldCheck className="w-4 h-4 mr-1.5" /> Confirm Payment
                  </>
                )}
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
