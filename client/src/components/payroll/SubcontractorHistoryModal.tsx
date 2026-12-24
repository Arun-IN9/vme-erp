import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { History, FileText, ExternalLink, RotateCcw, AlertTriangle, CheckCircle, ShieldAlert } from "lucide-react";
import { useRole } from "@/lib/roles";

interface SubcontractorHistoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  subcontractorId: number;
  subcontractorName: string;
  projectCode: string;
  paymentId?: string;
  totalPayable: number;
  onRefresh: () => void;
}

export function SubcontractorHistoryModal({
  isOpen,
  onClose,
  subcontractorId,
  subcontractorName,
  projectCode,
  paymentId,
  totalPayable,
  onRefresh,
}: SubcontractorHistoryModalProps) {
  const currentRole = useRole();
  const isAdmin = currentRole === "Admin";
  const queryClient = useQueryClient();
  const [showFullHistory, setShowFullHistory] = useState<boolean>(false);

  // Reversal State
  const [reversingLogId, setReversingLogId] = useState<string | null>(null);
  const [reversalReason, setReversalReason] = useState<string>("");

  const formatINR = (n: number) => "₹" + Math.round(n).toLocaleString("en-IN");

  // Fetch payment logs for this subcontractor & project
  const { data: logs = [], isLoading } = useQuery({
    queryKey: ["subcontractor_payment_history", subcontractorId, projectCode, paymentId],
    enabled: isOpen,
    queryFn: async () => {
      let query = (supabase as any)
        .from("subcontractor_payment_logs")
        .select("*")
        .eq("subcontractor_id", subcontractorId)
        .order("created_at", { ascending: false });

      if (paymentId) {
        query = query.eq("payment_id", paymentId);
      }

      const { data, error } = await query;
      if (error) throw error;
      return (data || []) as any[];
    },
  });

  // Calculate totals from active logs
  const activeLogs = logs.filter((l) => !l.is_reversed);
  const totalPaid = activeLogs.reduce((sum, l) => sum + Number(l.amount_paid || 0), 0);
  const balance = Math.max(0, totalPayable - totalPaid);

  // Pagination display logic: show 4 latest by default
  const displayedLogs = showFullHistory ? logs : logs.slice(0, 4);

  // Reverse Payment Mutation (Admin Only)
  const reversePayment = useMutation({
    mutationFn: async ({ logId, amount }: { logId: string; amount: number }) => {
      if (!reversalReason.trim()) {
        throw new Error("Mandatory reversal reason is required.");
      }

      const { data: userData } = await supabase.auth.getUser();

      // 1. Mark log as reversed
      const { error: revErr } = await (supabase as any)
        .from("subcontractor_payment_logs")
        .update({
          is_reversed: true,
          reversed_at: new Date().toISOString(),
          reversed_by: userData?.user?.id || null,
          reversal_reason: reversalReason,
        })
        .eq("id", logId);

      if (revErr) throw revErr;

      // 2. Update parent payment record
      const newTotalPaid = Math.max(0, totalPaid - amount);
      const newStatus = newTotalPaid === 0 ? "Pending" : newTotalPaid >= totalPayable - 1 ? "Paid" : "Partial";

      if (paymentId) {
        await (supabase as any)
          .from("subcontractor_payments")
          .update({
            total_paid: newTotalPaid,
            status: newStatus,
            last_synced_at: new Date().toISOString(),
          })
          .eq("id", paymentId);
      }

      // 3. Record Audit Log
      await (supabase as any).from("hr_payroll_audit_logs").insert({
        entity_type: "subcontractor_payment",
        entity_id: String(logId),
        action: "PAYMENT_REVERSED",
        old_value: `Paid Amount: ${amount}`,
        new_value: `Reversed by Admin. Reason: ${reversalReason}`,
        performed_by: userData?.user?.id || null,
        remarks: `Reversed payment entry #${logId}`,
      });
    },
    onSuccess: () => {
      toast.success("Payment entry successfully reversed!");
      setReversingLogId(null);
      setReversalReason("");
      queryClient.invalidateQueries({ queryKey: ["subcontractor_payment_history"] });
      onRefresh();
    },
    onError: (err: any) => {
      toast.error(err.message || "Failed to reverse payment.");
    },
  });

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-2xl bg-card border-border">
        <DialogHeader>
          <DialogTitle className="text-base font-bold flex items-center gap-2">
            <History className="w-4 h-4 text-primary" /> Payment History & Audit Ledger
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            Contractor: <strong className="text-foreground">{subcontractorName}</strong> | Project: <strong className="text-foreground">{projectCode}</strong>
          </DialogDescription>
        </DialogHeader>

        {/* Financial Summary Top Ribbon */}
        <div className="grid grid-cols-3 gap-3 p-3 bg-muted/30 border border-border rounded-lg text-center text-xs">
          <div>
            <span className="text-[10px] uppercase text-muted-foreground block">Total Payable</span>
            <span className="font-bold font-mono text-sm">{formatINR(totalPayable)}</span>
          </div>
          <div>
            <span className="text-[10px] uppercase text-muted-foreground block">Total Paid</span>
            <span className="font-bold font-mono text-sm text-green-600 dark:text-green-400">{formatINR(totalPaid)}</span>
          </div>
          <div>
            <span className="text-[10px] uppercase text-muted-foreground block">Remaining Balance</span>
            <span className="font-bold font-mono text-sm text-primary">{formatINR(balance)}</span>
          </div>
        </div>

        {/* Payment History List */}
        <div className="space-y-3 py-2">
          <div className="flex justify-between items-center text-xs">
            <span className="font-semibold text-muted-foreground">
              Showing {displayedLogs.length} of {logs.length} payment records
            </span>
            {logs.length > 4 && (
              <Button
                variant="ghost"
                size="sm"
                className="h-7 text-xs text-primary hover:underline"
                onClick={() => setShowFullHistory(!showFullHistory)}
              >
                {showFullHistory ? "Collapse History" : "View Full History"}
              </Button>
            )}
          </div>

          {isLoading ? (
            <div className="py-8 text-center text-xs text-muted-foreground">Loading payment logs...</div>
          ) : logs.length === 0 ? (
            <div className="py-8 text-center text-xs text-muted-foreground border border-dashed rounded-lg bg-muted/20">
              No payments recorded yet for this project.
            </div>
          ) : (
            <div className="border border-border rounded-lg overflow-hidden max-h-[340px] overflow-y-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-muted/40 border-b border-border text-[10px] uppercase font-bold text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2">Date & Time</th>
                    <th className="px-3 py-2 text-right">Amount Paid</th>
                    <th className="px-3 py-2">Mode</th>
                    <th className="px-3 py-2">Remarks / Proof</th>
                    <th className="px-3 py-2 text-center">Status</th>
                    {isAdmin && <th className="px-3 py-2 text-right">Action</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60 font-mono text-[11px]">
                  {displayedLogs.map((log: any) => (
                    <tr
                      key={log.id}
                      className={log.is_reversed ? "bg-destructive/5 text-muted-foreground line-through" : "hover:bg-muted/20"}
                    >
                      <td className="px-3 py-2.5 font-sans">
                        {new Date(log.created_at).toLocaleString("en-IN", {
                          day: "2-digit",
                          month: "short",
                          year: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </td>
                      <td className="px-3 py-2.5 text-right font-bold text-foreground">
                        {formatINR(Number(log.amount_paid))}
                      </td>
                      <td className="px-3 py-2.5 font-sans">{log.payment_mode}</td>
                      <td className="px-3 py-2.5 font-sans">
                        <div className="truncate max-w-[140px]" title={log.remarks}>
                          {log.remarks || "-"}
                        </div>
                        {log.proof_url && (
                          <a
                            href={log.proof_url}
                            target="_blank"
                            rel="noreferrer"
                            className="text-[10px] text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1 mt-0.5"
                          >
                            <ExternalLink className="w-2.5 h-2.5" /> View Receipt
                          </a>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-center font-sans">
                        {log.is_reversed ? (
                          <span className="text-[10px] bg-destructive/10 text-destructive px-1.5 py-0.5 rounded font-bold">
                            Reversed
                          </span>
                        ) : (
                          <span className="text-[10px] bg-green-50 dark:bg-green-950/300/10 text-green-600 dark:text-green-400 px-1.5 py-0.5 rounded font-bold">
                            Valid
                          </span>
                        )}
                      </td>
                      {isAdmin && (
                        <td className="px-3 py-2.5 text-right font-sans">
                          {!log.is_reversed && (
                            <Button
                              size="sm"
                              variant="ghost"
                              className="h-6 px-2 text-[10px] text-destructive hover:bg-destructive/10"
                              onClick={() => setReversingLogId(log.id)}
                            >
                              <RotateCcw className="w-3 h-3 mr-1" /> Reverse
                            </Button>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Admin Payment Reversal Dialog Overlay */}
          {reversingLogId && (
            <div className="p-3 bg-destructive/10 border border-destructive/30 rounded-lg space-y-3 mt-3 animate-in fade-in">
              <div className="flex items-center gap-2 text-destructive font-bold text-xs">
                <ShieldAlert className="w-4 h-4" /> Confirm Payment Reversal (Admin Only)
              </div>
              <div className="space-y-1">
                <Label htmlFor="revReason" className="text-[11px] font-semibold">
                  Mandatory Reversal Reason <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="revReason"
                  placeholder="e.g. Duplicate entry or incorrect account credited"
                  value={reversalReason}
                  onChange={(e) => setReversalReason(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>
              <div className="flex justify-end gap-2">
                <Button variant="outline" size="sm" className="h-7 text-xs" onClick={() => setReversingLogId(null)}>
                  Cancel
                </Button>
                <Button
                  size="sm"
                  variant="destructive"
                  className="h-7 text-xs font-bold"
                  onClick={() => {
                    const targetLog = logs.find((l) => l.id === reversingLogId);
                    if (targetLog) {
                      reversePayment.mutate({
                        logId: reversingLogId,
                        amount: Number(targetLog.amount_paid),
                      });
                    }
                  }}
                >
                  Confirm Reversal
                </Button>
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
