import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { format } from "date-fns";
import { Loader2, IndianRupee } from "lucide-react";
import { MONTHS } from "@/lib/hr-utils";

export function PayrollLoanDetailsModal({ 
  isOpen, 
  onClose, 
  employee,
  loanId
}: { 
  isOpen: boolean; 
  onClose: () => void; 
  employee: any;
  loanId: string;
}) {
  const { data: loan, isLoading: loanLoading } = useQuery({
    queryKey: ["loan_details", loanId],
    queryFn: async () => {
      const { data } = await supabase.from("employee_loans").select("*").eq("id", loanId).single();
      return data;
    },
    enabled: !!loanId && isOpen,
  });

  const { data: history, isLoading: historyLoading } = useQuery({
    queryKey: ["loan_history_details", loanId],
    queryFn: async () => {
      const { data } = await supabase.from("employee_loan_history")
        .select("*")
        .eq("loan_id", loanId)
        .order("created_at", { ascending: true });
      return data || [];
    },
    enabled: !!loanId && isOpen,
  });

  const getDeductionMonthLabel = (h: any) => {
    if (h.month && h.year) {
      return `${MONTHS[h.month - 1]} ${h.year}`;
    }
    if (h.reason) {
      const match = String(h.reason).match(/(?:for|in)\s+([A-Za-z]+)\s+(\d{4})/i);
      if (match) {
        return `${match[1]} ${match[2]}`;
      }
    }
    if (h.date) return format(new Date(h.date), "MMM yyyy");
    if (h.created_at) return format(new Date(h.created_at), "MMM yyyy");
    return "-";
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Loan Details - {employee?.full_name}</DialogTitle>
          <DialogDescription>
            Complete loan record and history.
          </DialogDescription>
        </DialogHeader>
        
        {(loanLoading || historyLoading) ? (
          <div className="flex justify-center p-8"><Loader2 className="w-6 h-6 animate-spin text-muted-foreground" /></div>
        ) : loan ? (
          <div className="space-y-6">
            {/* Main Loan Details */}
            <div className="bg-muted/30 rounded-md p-4 border border-border">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
                <div>
                  <span className="text-muted-foreground text-xs block mb-1">Total Loan Amount</span>
                  <span className="font-semibold text-primary">₹{Number(loan.loan_amount).toLocaleString()}</span>
                </div>
                <div>
                  <span className="text-muted-foreground text-xs block mb-1">Monthly EMI</span>
                  <span className="font-semibold">₹{Number(loan.deduction_amount || 0).toLocaleString()}</span>
                </div>
                <div>
                  <span className="text-muted-foreground text-xs block mb-1">Start Date</span>
                  <span className="font-semibold">{loan.date ? format(new Date(loan.date), "MMM yyyy") : "-"}</span>
                </div>
                <div>
                  <span className="text-muted-foreground text-xs block mb-1">Status</span>
                  <span className={`font-semibold ${loan.status === 'completed' ? 'text-green-600' : 'text-amber-600'}`}>
                    {loan.status ? loan.status.charAt(0).toUpperCase() + loan.status.slice(1) : "-"}
                  </span>
                </div>
              </div>
            </div>

            {/* History Table */}
            <div>
              <h4 className="text-sm font-semibold mb-2 flex items-center gap-2">
                <IndianRupee className="w-4 h-4 text-primary" /> Loan History & Deductions
              </h4>
              <div className="border border-border rounded-md overflow-hidden text-sm">
                <table className="w-full">
                  <thead className="bg-muted/50 border-b border-border">
                    <tr>
                      <th className="px-3 py-2 text-left font-medium text-xs text-muted-foreground">Date</th>
                      <th className="px-3 py-2 text-right font-medium text-xs text-muted-foreground">Amount Deducted</th>
                      <th className="px-3 py-2 text-right font-medium text-xs text-muted-foreground">Balance</th>
                      <th className="px-3 py-2 text-center font-medium text-xs text-muted-foreground">Skip</th>
                      <th className="px-3 py-2 text-left font-medium text-xs text-muted-foreground">Reason</th>
                    </tr>
                  </thead>
                  <tbody>
                    {history && history.length > 0 ? history.map((h: any, idx: number) => (
                      <tr key={h.id} className="border-b border-border last:border-0 hover:bg-muted/20">
                        <td className="px-3 py-2 whitespace-nowrap font-medium text-foreground">
                          {getDeductionMonthLabel(h)}
                        </td>
                        <td className="px-3 py-2 text-right text-red-500">
                          {(h.deduction_amount !== null && h.deduction_amount !== undefined) 
                            ? `₹${Number(h.deduction_amount).toLocaleString()}` 
                            : (h.repaid_amount ? `₹${Number(h.repaid_amount).toLocaleString()}` : "-")}
                        </td>
                        <td className="px-3 py-2 text-right font-bold">
                          ₹{Number(h.balance || 0).toLocaleString()}
                        </td>
                        <td className="px-3 py-2 text-center">
                          {h.is_freeze ? <span className="text-[10px] text-amber-600 font-semibold">Active</span> : "-"}
                        </td>
                        <td className="px-3 py-2 truncate max-w-[150px]" title={h.reason || h.notes}>{h.reason || h.notes || "-"}</td>
                      </tr>
                    )) : (
                      <tr>
                        <td colSpan={5} className="text-center py-4 text-muted-foreground text-sm">No history records found.</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        ) : (
          <div className="text-center text-muted-foreground p-4">Loan data not found.</div>
        )}
      </DialogContent>
    </Dialog>
  );
}
