import React, { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Loader2, Plus, ChevronDown, ChevronRight, CheckCircle2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { StatCard } from "@/components/PageHeader";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";

interface LoanDetailsTabProps {
  empCode: string;
}

export function LoanDetailsTab({ empCode }: LoanDetailsTabProps) {
  const [loading, setLoading] = useState(true);
  const [loans, setLoans] = useState<any[]>([]);
  const [history, setHistory] = useState<any[]>([]);
  const [expandedLoan, setExpandedLoan] = useState<string | null>(null);

  const [showAddForm, setShowAddForm] = useState(false);
  const [newDate, setNewDate] = useState(() => new Date().toISOString().split("T")[0]);
  const [newLoanAmt, setNewLoanAmt] = useState("");
  const [newDeductAmt, setNewDeductAmt] = useState("");
  const [isFreeze, setIsFreeze] = useState(false);
  
  const queryClient = useQueryClient();

  useEffect(() => {
    if (empCode) {
      loadData();
    }
  }, [empCode]);

  const loadData = async () => {
    setLoading(true);
    try {
      const { data: loansData, error: loansErr } = await supabase
        .from("employee_loans" as any)
        .select("*")
        .eq("emp_code", empCode)
        .order("created_at", { ascending: false });

      if (loansErr) throw loansErr;
      
      const { data: histData, error: histErr } = await supabase
        .from("employee_loan_history" as any)
        .select("*")
        .eq("emp_code", empCode)
        .order("created_at", { ascending: true });

      if (histErr) throw histErr;
      
      setLoans(loansData || []);
      setHistory(histData || []);
    } catch (err) {
      console.error("Error loading loan data:", err);
    } finally {
      setLoading(false);
    }
  };

  // Calculate proper per-loan and overall metrics
  const totalAmt = loans.reduce((sum, l) => sum + (Number(l.loan_amount) || 0), 0);

  // Total actually deducted across all loans (each loan's deductions capped to its principal)
  const totalDeducted = loans.reduce((sum, loan) => {
    const loanHistory = history.filter((h) => h.loan_id === loan.id);
    const loanAmt = Number(loan.loan_amount) || 0;
    const rawDeducted = loanHistory.reduce((s, h) => s + (h.is_freeze ? 0 : (Number(h.deduction_amount) || 0)), 0);
    const cappedDeducted = Math.min(loanAmt, Math.max(0, rawDeducted));
    return sum + cappedDeducted;
  }, 0);

  const balance = Math.max(0, totalAmt - totalDeducted);

  const loanAmtNum = Number(newLoanAmt) || 0;
  const deductAmtNum = Number(newDeductAmt) || 0;
  const totalMonths = loanAmtNum > 0 && deductAmtNum > 0 ? Math.ceil(loanAmtNum / deductAmtNum) : 0;
  const isExceedingMaxMonths = totalMonths > 12;
  const totalCalculatedRepayment = deductAmtNum * totalMonths;
  const hasUnevenRepayment =
    loanAmtNum > 0 &&
    deductAmtNum > 0 &&
    Math.abs(totalCalculatedRepayment - loanAmtNum) > 0.001;

  const handleSaveLoan = async () => {
    if (!newLoanAmt || !newDeductAmt || !newDate) {
      toast.error("Please fill all required fields");
      return;
    }
    if (loanAmtNum <= 0 || deductAmtNum <= 0) {
      toast.error("Loan Amt and Deduction / Month must be greater than 0");
      return;
    }
    if (totalMonths > 12) {
      toast.error("Total month cannot exceed 12 months");
      return;
    }
    if (hasUnevenRepayment) {
      toast.error(
        `Deduction / Month × Total Month (₹${totalCalculatedRepayment.toLocaleString("en-IN")}) must equal Loan Amt (₹${loanAmtNum.toLocaleString("en-IN")}).`
      );
      return;
    }
    
    setLoading(true);
    try {
      const hasActiveLoan = loans.some(l => l.status === 'active');
      const newStatus = hasActiveLoan ? 'waiting' : 'active';

      const { data: loanResult, error } = await supabase.from("employee_loans" as any).insert({
        emp_code: empCode,
        date: newDate,
        loan_amount: loanAmtNum,
        deduction_amount: deductAmtNum,
        total_months: totalMonths,
        status: newStatus
      }).select().single();
      
      if (error) throw error;
      
      if (newStatus === 'waiting') {
        toast.success("Active loan exists. New loan added to waiting list.");
      } else {
        toast.success("Loan added successfully");
      }
      
      setShowAddForm(false);
      setNewLoanAmt("");
      setNewDeductAmt("");
      setIsFreeze(false);
      loadData();
      queryClient.invalidateQueries({ queryKey: ["latest_loan"] });
      queryClient.invalidateQueries({ queryKey: ["active_loan_info"] });
    } catch (e: any) {
      toast.error(e.message || "Failed to add loan");
    } finally {
      setLoading(false);
    }
  };

  if (loading && loans.length === 0) {
    return (
      <div className="py-8 flex justify-center text-muted-foreground">
        <Loader2 className="w-6 h-6 animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-4 animate-in fade-in">
      <div className="grid grid-cols-3 gap-3">
        <StatCard label="Total Amt" value={totalAmt} accent="primary" />
        <StatCard label="Deducted" value={totalDeducted} accent="accent" />
        <StatCard label="Balance" value={balance} accent={balance > 0 ? "destructive" : "green"} />
      </div>

      <div className="flex justify-between items-center">
        <h4 className="text-sm font-semibold">Loan Records</h4>
        {!showAddForm && (
          <Button size="sm" onClick={() => setShowAddForm(true)} className="h-8 text-xs">
            <Plus className="w-3.5 h-3.5 mr-1.5" /> Add Loan
          </Button>
        )}
      </div>

      {showAddForm && (
        <div className="bg-muted/30 p-4 rounded-md border border-border space-y-4">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold">Date</label>
              <Input type="date" value={newDate} onChange={e => setNewDate(e.target.value)} className="h-8 text-xs" />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold">Loan Amt</label>
              <Input
                type="text"
                inputMode="numeric"
                placeholder="0"
                value={newLoanAmt}
                onChange={e => setNewLoanAmt(e.target.value.replace(/\D/g, ""))}
                className="h-8 text-xs"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold">Deduction / Month</label>
              <Input
                type="text"
                inputMode="numeric"
                placeholder="0"
                value={newDeductAmt}
                onChange={e => setNewDeductAmt(e.target.value.replace(/\D/g, ""))}
                className="h-8 text-xs"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold">Total Month</label>
              <Input
                type="text"
                readOnly
                value={totalMonths > 0 ? String(totalMonths) : "0"}
                className={`h-8 text-xs bg-muted cursor-not-allowed font-mono font-semibold ${
                  isExceedingMaxMonths || hasUnevenRepayment ? "border-destructive text-destructive" : ""
                }`}
              />
            </div>
          </div>
          {isExceedingMaxMonths && (
            <p className="text-xs text-destructive font-medium">
              Total month ({totalMonths}) cannot exceed 12 months. Please increase Deduction / Month or reduce Loan Amt.
            </p>
          )}
          {!isExceedingMaxMonths && hasUnevenRepayment && (
            <p className="text-xs text-destructive font-medium">
              Deduction / Month × Total Month (₹{totalCalculatedRepayment.toLocaleString("en-IN")}) does not match Loan Amt (₹{loanAmtNum.toLocaleString("en-IN")}). Please enter a Deduction / Month that divides Loan Amt evenly.
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setShowAddForm(false)} className="h-8 text-xs">Cancel</Button>
            <Button size="sm" onClick={handleSaveLoan} className="h-8 text-xs" disabled={loading || isExceedingMaxMonths || hasUnevenRepayment}>
              {loading && <Loader2 className="w-3 h-3 mr-1.5 animate-spin" />} Save Loan
            </Button>
          </div>
        </div>
      )}

      {loans.length > 0 ? (
        <div className="border border-border rounded-lg overflow-hidden">
          <table className="w-full text-xs text-left">
            <thead className="bg-muted/40 border-b border-border text-muted-foreground uppercase font-bold text-[10px]">
              <tr>
                <th className="px-3 py-2.5 w-12 text-center"></th>
                <th className="px-3 py-2.5 w-12 text-center">S.No</th>
                <th className="px-3 py-2.5">Date</th>
                <th className="px-3 py-2.5 text-right">Loan Amt</th>
                <th className="px-3 py-2.5 text-right">Deduction / Month</th>
                <th className="px-3 py-2.5 text-center">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/50 font-mono">
              {(() => {
                const sortedLoans = [...loans].sort((a, b) => new Date(a.date || a.created_at).getTime() - new Date(b.date || b.created_at).getTime());
                let foundActive = false;

                return sortedLoans.map((loan, i) => {
                  const isExpanded = expandedLoan === loan.id;
                  const loanHistory = history.filter(h => h.loan_id === loan.id);
                  const loanAmt = Number(loan.loan_amount) || 0;
                  const rawDeducted = loanHistory.reduce((s, h) => s + (h.is_freeze ? 0 : (Number(h.deduction_amount) || 0)), 0);
                  const loanDeducted = Math.min(loanAmt, Math.max(0, rawDeducted));
                  const loanBalance = Math.max(0, loanAmt - loanDeducted);
                  const isCompleted = loanBalance <= 0 || loan.status === "completed";

                  let effectiveStatus: "completed" | "active" | "waiting" = "completed";
                  if (isCompleted) {
                    effectiveStatus = "completed";
                  } else if (!foundActive) {
                    effectiveStatus = "active";
                    foundActive = true;
                  } else {
                    effectiveStatus = "waiting";
                  }

                  return (
                    <React.Fragment key={loan.id}>
                      <tr className="hover:bg-muted/20 cursor-pointer transition-colors" onClick={() => loanHistory.length > 0 && setExpandedLoan(isExpanded ? null : loan.id)}>
                        <td className="px-3 py-2.5 text-center text-muted-foreground">
                          {loanHistory.length > 0 && (isExpanded ? <ChevronDown className="w-4 h-4 mx-auto" /> : <ChevronRight className="w-4 h-4 mx-auto" />)}
                        </td>
                        <td className="px-3 py-2.5 text-center">{i + 1}</td>
                        <td className="px-3 py-2.5 font-sans">{new Date(loan.date || loan.created_at).toLocaleDateString()}</td>
                        <td className="px-3 py-2.5 text-right text-primary font-semibold">
                          ₹{Number(loan.loan_amount).toLocaleString()}
                        </td>
                        <td className="px-3 py-2.5 text-right text-red-500 font-semibold">
                          ₹{Number(loan.deduction_amount).toLocaleString()}
                        </td>
                        <td className="px-3 py-2.5 text-center flex justify-center">
                          {effectiveStatus === "completed" ? (
                            <Badge variant="outline" className="bg-emerald-500/10 text-emerald-600 border-emerald-500/30 py-0 text-[10px]">Completed</Badge>
                          ) : effectiveStatus === "waiting" ? (
                            <Badge variant="outline" className="bg-purple-500/10 text-purple-600 border-purple-500/30 py-0 text-[10px]">Waiting</Badge>
                          ) : (
                            <Badge variant="outline" className="bg-blue-500/10 text-blue-600 border-blue-500/30 py-0 text-[10px]">Active</Badge>
                          )}
                        </td>
                      </tr>
                    {isExpanded && (
                      <tr className="bg-muted/5">
                        <td colSpan={6} className="p-0 border-b border-border/50">
                          <div className="pl-12 pr-4 py-3 bg-muted/20 inset-shadow-sm">
                            <h5 className="text-[10px] font-bold uppercase text-muted-foreground mb-2 flex items-center gap-2">
                              Loan History & Deductions
                            </h5>
                            {loanHistory.length > 0 ? (
                              <table className="w-full text-xs text-left bg-background border border-border rounded-sm overflow-hidden">
                                <thead className="bg-muted/40 border-b border-border text-muted-foreground uppercase font-bold text-[9px]">
                                  <tr>
                                    <th className="px-2 py-1.5 w-10 text-center">S.No</th>
                                    <th className="px-2 py-1.5">Date</th>
                                    <th className="px-2 py-1.5 text-right">Loan Amt</th>
                                    <th className="px-2 py-1.5 text-right">Deduction</th>
                                    <th className="px-2 py-1.5 text-right">Balance</th>
                                    <th className="px-2 py-1.5 text-center">Skip</th>
                                    <th className="px-2 py-1.5">Reason</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-border/30 font-mono text-[11px]">
                                  {loanHistory.map((h, hi) => (
                                    <tr key={h.id} className="hover:bg-muted/10">
                                      <td className="px-2 py-1.5 text-center text-muted-foreground">{hi + 1}</td>
                                      <td className="px-2 py-1.5 font-sans">{new Date(h.date || h.created_at).toLocaleDateString()}</td>
                                      <td className="px-2 py-1.5 text-right text-primary">{h.loan_amount ? `₹${Number(h.loan_amount).toLocaleString()}` : "-"}</td>
                                      <td className="px-2 py-1.5 text-right text-red-500">{h.deduction_amount ? `₹${Number(h.deduction_amount).toLocaleString()}` : "-"}</td>
                                      <td className="px-2 py-1.5 text-right font-bold">₹{Number(h.balance || 0).toLocaleString()}</td>
                                      <td className="px-2 py-1.5 text-center font-sans">
                                        {h.is_freeze ? <span className="text-[9px] text-amber-600 font-semibold">Active</span> : "-"}
                                      </td>
                                      <td className="px-2 py-1.5 font-sans truncate max-w-[150px]" title={h.reason}>{h.reason || "-"}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            ) : (
                              <div className="text-xs text-muted-foreground py-2 text-center border border-dashed border-border rounded-sm">No history recorded yet</div>
                            )}
                          </div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              });
            })()}
          </tbody>
          </table>
        </div>
      ) : (
        <div className="py-12 text-center border border-dashed border-border rounded-lg bg-muted/10">
          <p className="text-muted-foreground text-sm font-medium mb-2">No loans recorded</p>
          <Button size="sm" variant="outline" onClick={() => setShowAddForm(true)} className="h-8 text-xs">
            <Plus className="w-3.5 h-3.5 mr-1.5" /> Add First Loan
          </Button>
        </div>
      )}
    </div>
  );
}

