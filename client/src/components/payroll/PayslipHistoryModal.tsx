import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/StatusBadge";
import { downloadVMEPayslipPdf } from "@/lib/pdf";
import { fmtINR, MONTHS } from "@/lib/hr-utils";
import { FileDown, History, Loader2, FileText, Eye } from "lucide-react";
import { PayslipViewModal } from "./PayslipViewModal";
import { useState } from "react";
import { fetchAttendanceBreakdownSummary } from "./AttendanceBreakdownModal";

interface PayslipHistoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  employee: any;
}

export function PayslipHistoryModal({ isOpen, onClose, employee }: PayslipHistoryModalProps) {
  const [viewRecord, setViewRecord] = useState<any | null>(null);
  const isVME = employee?.category === "staff";

  const { data: records = [], isLoading } = useQuery({
    queryKey: ["salary_records_history", employee?.id, employee?.emp_code, employee?.employee_id],
    enabled: !!(employee?.id || employee?.emp_code || employee?.employee_id) && isOpen,
    staleTime: 0,
    refetchOnMount: "always",
    gcTime: 15 * 60 * 1000,
    queryFn: async () => {
      const rawId = String(employee?.emp_code || employee?.employee_id || employee?.id || "").trim();
      const unpadded = !isNaN(Number(rawId)) ? String(parseInt(rawId, 10)) : rawId;
      const padded = !isNaN(Number(rawId)) ? String(parseInt(rawId, 10)).padStart(5, '0') : rawId;

      const [recordsRes, leavesRes] = await Promise.all([
        (supabase as any)
          .from("salary_records")
          .select("*")
          .or(`employee_id.eq.${rawId},employee_id.eq.${unpadded},employee_id.eq.${padded}`)
          .order("year",  { ascending: false })
          .order("month", { ascending: false }),
        (supabase as any)
          .from("hr_leave_requests")
          .select("start_date, end_date, days, reason, status, type:hr_leave_types(code)")
          .or(`employee_id.eq.${rawId},employee_id.eq.${unpadded},employee_id.eq.${padded}`)
          .eq("status", "approved"),
      ]);

      if (recordsRes.error) throw recordsRes.error;
      const rawRecords = (recordsRes.data ?? []) as any[];
      const approvedLeaves = (leavesRes.data ?? []) as any[];

      const recordsWithAttendance = await Promise.all(
        rawRecords.map(async (rec: any) => {
          const daysCount = new Date(rec.year, rec.month, 0).getDate();
          const hasStoredPaid = rec.paid_days !== undefined && rec.paid_days !== null;
          const hasStoredLop = rec.lop_days !== undefined && rec.lop_days !== null;

          let pDays: number;
          let lDays: number;

          if (hasStoredPaid && hasStoredLop) {
            pDays = Number(rec.paid_days);
            lDays = Number(rec.lop_days);
          } else if (hasStoredPaid) {
            pDays = Number(rec.paid_days);
            lDays = Math.max(0, daysCount - pDays);
          } else if (hasStoredLop) {
            lDays = Number(rec.lop_days);
            pDays = Math.max(0, daysCount - lDays);
          } else {
            try {
              const breakdown = await fetchAttendanceBreakdownSummary({
                employee,
                month: rec.month,
                year: rec.year,
              });
              pDays = breakdown.summary.netPaidDays;
              lDays = breakdown.summary.totalLopDays;
            } catch (e) {
              const monthLop = approvedLeaves
                .filter((l: any) => {
                  if (String(l.type?.code || "").toUpperCase() !== "LOP") return false;
                  if (!l.start_date) return false;
                  const d = new Date(l.start_date);
                  return (d.getMonth() + 1) === rec.month && d.getFullYear() === rec.year;
                })
                .reduce((sum: number, l: any) => sum + (Number(l.days) || 0), 0);
              lDays = monthLop;
              pDays = Math.max(0, daysCount - lDays);
            }
          }

          return {
            ...rec,
            paid_days: pDays,
            lop_days: lDays,
          };
        })
      );

      return recordsWithAttendance;
    },
  });

  const handleDownload = (rec: any) => {
    setViewRecord(rec);
  };

  const totalPaid = records
    .filter((r: any) => r.status === "PAID")
    .reduce((s: number, r: any) => s + Number(r.net_salary), 0);

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-6xl bg-card border-border max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base font-bold">
            <History className="w-4 h-4 text-primary" />
            Payslip History — {employee?.full_name}
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            Employee ID:{" "}
            <span className="font-mono text-foreground">{employee?.employee_id || employee?.id}</span>
            {" · "}{employee?.designation ?? "Staff"}
            {" · "}
            Total YTD Paid:{" "}
            <strong className="text-primary">{fmtINR(totalPaid)}</strong>
          </DialogDescription>
        </DialogHeader>

        {isLoading ? (
          <div className="py-10 flex items-center justify-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="w-4 h-4 animate-spin" /> Loading payslip history…
          </div>
        ) : records.length === 0 ? (
          <div className="py-10 text-center text-muted-foreground text-sm flex flex-col items-center gap-2">
            <FileText className="w-8 h-8 text-muted-foreground/40" />
            No salary records found for this employee.
            <p className="text-xs">Use "Initialize Month" on the payroll page to create records.</p>
          </div>
        ) : (
          <div className="border border-border rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left whitespace-nowrap">
                <thead className="bg-muted/40 border-b border-border text-[10px] uppercase font-bold text-muted-foreground">
                  <tr>
                    <th className="px-2 py-3 sticky left-0 bg-muted/40 z-10">Month</th>
                    <th className="px-2 py-3 text-center">Paid Days</th>
                    <th className="px-2 py-3 text-center">LOP</th>
                    <th className="px-2 py-3 text-right">Basic</th>
                    <th className="px-2 py-3 text-right">HRA</th>
                    <th className="px-2 py-3 text-right">Medical</th>
                    <th className="px-2 py-3 text-right">Travel</th>
                    <th className="px-2 py-3 text-right">Special</th>
                    {isVME ? (
                      <th className="px-2 py-3 text-right">PLI</th>
                    ) : (
                      <th className="px-2 py-3 text-right">OT</th>
                    )}
                    <th className="px-2 py-3 text-right font-extrabold">Gross</th>
                    <th className="px-2 py-3 text-right text-destructive">EPF</th>
                    <th className="px-2 py-3 text-right text-destructive">ESI</th>
                    <th className="px-2 py-3 text-right text-destructive">Prof. Tax</th>
                    <th className="px-2 py-3 text-right text-destructive">Advance</th>
                    <th className="px-2 py-3 text-right text-destructive">Others</th>
                    <th className="px-2 py-3 text-right text-destructive">IT</th>
                    <th className="px-2 py-3 text-right font-extrabold">Net Pay</th>
                    <th className="px-2 py-3 text-center">Status</th>
                    <th className="px-2 py-3 text-center">View</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60 font-mono">
                  {records.map((rec: any) => {
                    const earn = rec.earnings_snapshot || {};
                    const ded = rec.deductions_snapshot || {};
                    return (
                    <tr key={rec.id} className="hover:bg-muted/20 transition-colors">
                      <td className="px-2 py-2.5 font-sans font-semibold text-foreground sticky left-0 bg-card z-10">
                        {MONTHS[rec.month - 1]} {rec.year}
                      </td>
                      <td className="px-2 py-2.5 text-center font-semibold">{rec.paid_days ?? 0}</td>
                      <td className="px-2 py-2.5 text-center font-semibold text-destructive">{rec.lop_days > 0 ? rec.lop_days : 0}</td>
                      <td className="px-2 py-2.5 text-right">{fmtINR(Number(earn["Basic Salary"] || rec.basic || 0))}</td>
                      <td className="px-2 py-2.5 text-right">{fmtINR(Number(earn["HRA"] || rec.hra || 0))}</td>
                      <td className="px-2 py-2.5 text-right">{fmtINR(Number(earn["Medical Allowance"] || 0))}</td>
                      <td className="px-2 py-2.5 text-right">{fmtINR(Number(earn["Travelling Allowance"] || 0))}</td>
                      <td className="px-2 py-2.5 text-right">{fmtINR(Number(earn["Special Allowance"] || 0))}</td>
                      {isVME ? (
                        <td className="px-2 py-2.5 text-right">{fmtINR(Number(earn["PLI"] ?? earn["pli"] ?? earn["OT Allowance"] ?? 0))}</td>
                      ) : (
                        <td className="px-2 py-2.5 text-right">{fmtINR(Number(earn["OT Allowance"] || 0))}</td>
                      )}
                      <td className="px-2 py-2.5 text-right font-bold">{fmtINR(rec.gross_salary)}</td>
                      <td className="px-2 py-2.5 text-right text-destructive">{fmtINR(Number(ded["EPF"] || rec.pf_amount || 0))}</td>
                      <td className="px-2 py-2.5 text-right text-destructive">{fmtINR(Number(ded["ESI"] || 0))}</td>
                      <td className="px-2 py-2.5 text-right text-destructive">{fmtINR(Number(ded["Professional Tax"] || rec.tax_amount || 0))}</td>
                      <td className="px-2 py-2.5 text-right text-destructive">{fmtINR(Number(ded["Advance"] || 0))}</td>
                      <td className="px-2 py-2.5 text-right text-destructive">{fmtINR(Number(ded["Others"] ?? ded["Other"] ?? rec.other_deductions ?? 0))}</td>
                      <td className="px-2 py-2.5 text-right text-destructive">{fmtINR(Number(ded["IT"] ?? ded["it"] ?? ded["Income Tax"] ?? 0))}</td>
                      <td className="px-2 py-2.5 text-right font-bold text-primary text-sm">
                        {fmtINR(rec.net_salary)}
                      </td>
                      <td className="px-2 py-2.5 text-center font-sans">
                        <StatusBadge status={rec.status} />
                      </td>
                      <td className="px-2 py-2.5 text-center font-sans">
                        <Button
                          size="sm"
                          variant="ghost"
                          className="h-7 w-7 p-0"
                          disabled={rec.status !== "PAID"}
                          title="View Payslip"
                          onClick={() => handleDownload(rec)}
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </Button>
                      </td>
                    </tr>
                  );
                  })}
                </tbody>
                {/* Footer totals */}
                <tfoot className="bg-muted/30 border-t-2 border-border text-xs font-bold">
                  <tr>
                    <td className="px-2 py-2.5 font-sans sticky left-0 bg-muted/30 z-10">Total</td>
                    <td className="px-2 py-2.5 text-center">{records.reduce((s: number, r: any) => s + Number(r.paid_days || 0), 0)}</td>
                    <td className="px-2 py-2.5 text-center text-destructive">{records.reduce((s: number, r: any) => s + Number(r.lop_days || 0), 0)}</td>
                    <td className="px-2 py-2.5 text-right font-mono">
                      {fmtINR(records.reduce((s: number, r: any) => { const e = r.earnings_snapshot || {}; return s + Number(e["Basic Salary"] || r.basic || 0); }, 0))}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono">
                      {fmtINR(records.reduce((s: number, r: any) => { const e = r.earnings_snapshot || {}; return s + Number(e["HRA"] || r.hra || 0); }, 0))}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono">
                      {fmtINR(records.reduce((s: number, r: any) => { const e = r.earnings_snapshot || {}; return s + Number(e["Medical Allowance"] || 0); }, 0))}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono">
                      {fmtINR(records.reduce((s: number, r: any) => { const e = r.earnings_snapshot || {}; return s + Number(e["Travelling Allowance"] || 0); }, 0))}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono">
                      {fmtINR(records.reduce((s: number, r: any) => { const e = r.earnings_snapshot || {}; return s + Number(e["Special Allowance"] || 0); }, 0))}
                    </td>
                    {isVME ? (
                      <td className="px-2 py-2.5 text-right font-mono">
                        {fmtINR(records.reduce((s: number, r: any) => { const e = r.earnings_snapshot || {}; return s + Number(e["PLI"] || e["OT Allowance"] || 0); }, 0))}
                      </td>
                    ) : (
                      <td className="px-2 py-2.5 text-right font-mono">
                        {fmtINR(records.reduce((s: number, r: any) => { const e = r.earnings_snapshot || {}; return s + Number(e["OT Allowance"] || 0); }, 0))}
                      </td>
                    )}
                    <td className="px-2 py-2.5 text-right font-mono">
                      {fmtINR(records.reduce((s: number, r: any) => s + Number(r.gross_salary), 0))}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-destructive">
                      {fmtINR(records.reduce((s: number, r: any) => { const d = r.deductions_snapshot || {}; return s + Number(d["EPF"] || r.pf_amount || 0); }, 0))}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-destructive">
                      {fmtINR(records.reduce((s: number, r: any) => { const d = r.deductions_snapshot || {}; return s + Number(d["ESI"] || 0); }, 0))}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-destructive">
                      {fmtINR(records.reduce((s: number, r: any) => { const d = r.deductions_snapshot || {}; return s + Number(d["Professional Tax"] || r.tax_amount || 0); }, 0))}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-destructive">
                      {fmtINR(records.reduce((s: number, r: any) => { const d = r.deductions_snapshot || {}; return s + Number(d["Advance"] || 0); }, 0))}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-destructive">
                      {fmtINR(records.reduce((s: number, r: any) => { const d = r.deductions_snapshot || {}; return s + Number(d["Others"] || d["Other"] || 0); }, 0))}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-destructive">
                      {fmtINR(records.reduce((s: number, r: any) => { const d = r.deductions_snapshot || {}; return s + Number(d["IT"] || 0); }, 0))}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-primary">
                      {fmtINR(records.reduce((s: number, r: any) => s + Number(r.net_salary), 0))}
                    </td>
                    <td colSpan={2} />
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        )}
      </DialogContent>
      {viewRecord && (
        <PayslipViewModal
          isOpen={!!viewRecord}
          onClose={() => setViewRecord(null)}
          payslip={viewRecord}
          employee={employee}
        />
      )}
    </Dialog>
  );
}
