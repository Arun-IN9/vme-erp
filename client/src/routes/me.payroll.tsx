import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { employeeCodeFromLogin } from "@/lib/login-employee";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/StatusBadge";
import { fmtINR, MONTHS } from "@/lib/hr-utils";
import { downloadPayslipPdf } from "@/lib/pdf";
import { FileDown, TrendingUp, Banknote, CalendarCheck, Clock, History, Eye, Layers } from "lucide-react";
import { useState, useMemo } from "react";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { PayslipViewModal } from "@/components/payroll/PayslipViewModal";

export const Route = createFileRoute("/me/payroll")({
  head: () => ({ meta: [{ title: "My Payroll · ESS" }] }),
  component: PayrollPage,
});

function useMyEmployee() {
  return useQuery({
    queryKey: ["me-employee-payroll"],
    queryFn: async () => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) return null;

      const empCode = employeeCodeFromLogin(u.user);
      if (!empCode) return null;

      let data: any = null;
      if (empCode) {
        const { data: byEmpCode } = await (supabase as any).from("vme_staff").select("*").ilike("emp_id", empCode).maybeSingle();
        if (byEmpCode) data = byEmpCode;
      }

      const finalEmpCode = empCode;

      return {
        ...(data || {}),
        id: data?.id || finalEmpCode,
        employee_id: finalEmpCode,
        emp_code: finalEmpCode,
        full_name: data?.full_name || "Employee",
      };
    },
  });
}

function PayrollPage() {
  const { data: me, isLoading: loadingMe } = useMyEmployee();

  if (loadingMe) return <div className="p-8 text-center text-muted-foreground text-xs">Loading employee profile...</div>;

  // Sub-contractor view: show attendance summary instead of payslips
  if (me?.category === "Sub Contractor" || me?.category === "sub_contractor") {
    return <SubContractorView employeeId={me.id} />;
  }

  return <StaffPayrollView employee={me} />;
}

const isUuid = (str: string | undefined): boolean => {
  if (!str) return false;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str);
};

function StaffPayrollView({ employee }: { employee: any }) {
  const [showArchive, setShowArchive] = useState<boolean>(false);
  const [viewingSlip, setViewingSlip] = useState<any>(null);

  const { data: slips = [], isLoading } = useQuery({
    queryKey: ["me-payslips", employee?.id, employee?.employee_id, employee?.emp_code],
    enabled: !!employee,
    queryFn: async () => {
      const empCode = String(employee?.employee_id || employee?.emp_code || employee?.id || "").trim();
      const empCodeUpper = empCode.toUpperCase();
      const empCodePadded = empCodeUpper.padStart(5, '0');
      const empCodeClean = empCodeUpper.replace(/^0+/, '');

      let salaryRecs: any[] = [];
      const { data: allPaidSalaryRecs, error: sErr } = await (supabase as any)
        .from("salary_records")
        .select("*")
        .eq("status", "PAID");

      if (sErr) console.error("Error fetching salary_records:", sErr);

      if (allPaidSalaryRecs && allPaidSalaryRecs.length > 0) {
        salaryRecs = allPaidSalaryRecs.filter((s: any) => {
          const sEmpId = String(s.employee_id || "").trim().toUpperCase();
          return (
            sEmpId === empCodeUpper ||
            sEmpId === empCodePadded ||
            sEmpId === empCodeClean ||
            (employee?.id && sEmpId === String(employee.id).toUpperCase())
          );
        });
      }

      let payslipsData: any[] = [];
      if (employee?.id && isUuid(employee.id)) {
        const { data: payslips } = await (supabase as any)
          .from("hr_payslips")
          .select("*, run:payroll_run_id(run_month, run_year, status)")
          .eq("employee_id", employee.id)
          .order("created_at", { ascending: false });
        payslipsData = payslips || [];
      }

      const mappedSalaryRecs = (salaryRecs || []).map((s: any) => {
        const earningsSnap = s.earnings_snapshot || { "Basic Salary": s.basic || 0, HRA: s.hra || 0 };
        const deductionsSnap = s.deductions_snapshot || { PF: s.pf_amount || 0, Tax: s.tax_amount || 0, Other: s.other_deductions || 0 };
        const grossPay = s.gross_salary || (Number(s.basic || 0) + Number(s.hra || 0));
        const totalDeductions = (Number(s.pf_amount || 0) + Number(s.tax_amount || 0) + Number(s.other_deductions || 0));

        return {
          id: s.id || `sr_${s.month}_${s.year}`,
          payable_days: s.paid_days || 30,
          lop_days: s.lop_days || 0,
          gross_pay: Number(grossPay),
          total_deductions: Number(totalDeductions),
          net_pay: Number(s.net_salary || 0),
          role_snapshot: employee?.designation || "Staff Engineer",
          run: { run_month: s.month, run_year: s.year, status: "Paid" },
          earnings_json: earningsSnap,
          deductions_json: deductionsSnap,
          other_deduction: Number(deductionsSnap.Others || deductionsSnap.Other || 0),
          reason: s.notes || "",
        };
      });

      const combined = [...mappedSalaryRecs, ...payslipsData];
      return combined as any[];
    },
  });

  // Display default: Recent 3 Months
  const recentSlips = useMemo(() => slips.slice(0, 3), [slips]);

  // Calculate summary stats
  const stats = useMemo(() => {
    if (slips.length === 0) return { latest: 0, ytdGross: 0, ytdDeductions: 0, ytdNet: 0 };
    const latest = slips[0]?.net_pay || 0;
    const currentYear = new Date().getFullYear();
    const ytdSlips = slips.filter((s: any) => (s.run?.run_year || currentYear) === currentYear);
    return {
      latest,
      ytdGross: ytdSlips.reduce((a: number, s: any) => a + (s.gross_pay || 0), 0),
      ytdDeductions: ytdSlips.reduce((a: number, s: any) => a + (s.total_deductions || 0), 0),
      ytdNet: ytdSlips.reduce((a: number, s: any) => a + (s.net_pay || 0), 0),
    };
  }, [slips]);

  return (
    <div className="space-y-6">
      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardContent className="p-4 flex items-center gap-4">
            <div className="p-2.5 rounded-lg bg-green-50 dark:bg-green-950/30 shrink-0"><Banknote className="w-5 h-5 text-green-500 dark:text-green-400" /></div>
            <div className="min-w-0">
              <div className="text-xs text-muted-foreground font-medium mb-0.5 truncate">Latest Net Pay</div>
              <div className="text-lg sm:text-xl font-bold tabular font-mono truncate">{fmtINR(stats.latest)}</div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 flex items-center gap-4">
            <div className="p-2.5 rounded-lg bg-primary/10 shrink-0"><TrendingUp className="w-5 h-5 text-primary" /></div>
            <div className="min-w-0">
              <div className="text-xs text-muted-foreground font-medium mb-0.5 truncate">YTD Gross Salary</div>
              <div className="text-lg sm:text-xl font-bold tabular font-mono truncate">{fmtINR(stats.ytdGross)}</div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 flex items-center gap-4">
            <div className="p-2.5 rounded-lg bg-red-50 dark:bg-red-950/30 shrink-0"><Banknote className="w-5 h-5 text-red-500 dark:text-red-400" /></div>
            <div className="min-w-0">
              <div className="text-xs text-muted-foreground font-medium mb-0.5 truncate">YTD Deductions</div>
              <div className="text-lg sm:text-xl font-bold tabular font-mono text-red-500 dark:text-red-400 truncate">{fmtINR(stats.ytdDeductions)}</div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-4 flex items-center gap-4">
            <div className="p-2.5 rounded-lg bg-blue-50 dark:bg-blue-950/30 shrink-0"><Banknote className="w-5 h-5 text-blue-500 dark:text-blue-400" /></div>
            <div className="min-w-0">
              <div className="text-xs text-muted-foreground font-medium mb-0.5 truncate">YTD Net Credit</div>
              <div className="text-lg sm:text-xl font-bold tabular font-mono text-blue-600 dark:text-blue-400 truncate">{fmtINR(stats.ytdNet)}</div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Recent Payslips Section */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle className="text-sm flex items-center gap-2">
              <FileDown className="w-4 h-4 text-primary" /> Recent Payslips (Last 3 Months)
            </CardTitle>
          </div>
          {slips.length > 3 && (
            <Button
              variant="outline"
              size="sm"
              className="text-xs gap-1.5 font-semibold"
              onClick={() => setShowArchive(true)}
            >
              <History className="w-3.5 h-3.5" /> View All Payslips ({slips.length})
            </Button>
          )}
        </CardHeader>

        <CardContent>
          {isLoading ? (
            <div className="text-center py-8 text-xs text-muted-foreground">Loading payslip records...</div>
          ) : recentSlips.length === 0 ? (
            <div className="text-center py-8 text-sm text-muted-foreground bg-muted/20 border border-border border-dashed rounded-lg">
              No payslips generated yet for this account.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {recentSlips.map((s: any) => (
                <div key={s.id} className="bg-card border border-border rounded-lg p-4 hover:border-primary/40 transition-all shadow-sm">
                  <div className="flex justify-between items-baseline mb-3">
                    <div className="font-bold text-sm">
                      {s.run ? `${MONTHS[(s.run.run_month || 1) - 1]} ${s.run.run_year}` : "Payroll Period"}
                    </div>
                    <StatusBadge status={s.run?.status || "Paid"} />
                  </div>

                  <div className="text-2xl font-extrabold font-mono text-foreground">{fmtINR(s.net_pay)}</div>

                  <div className="mt-3 grid grid-cols-2 text-xs gap-y-1.5 font-mono">
                    <div className="text-muted-foreground font-sans">Payable days</div>
                    <div className="text-right font-semibold">{s.payable_days} Days</div>
                    <div className="text-muted-foreground font-sans">LOP days</div>
                    <div className="text-right font-semibold text-red-500 dark:text-red-400">{s.lop_days} Days</div>
                    <div className="text-muted-foreground font-sans">Gross Pay</div>
                    <div className="text-right font-semibold">{fmtINR(s.gross_pay)}</div>
                    <div className="text-muted-foreground font-sans">Deductions</div>
                    <div className="text-right font-semibold text-red-500 dark:text-red-400">{fmtINR(s.total_deductions)}</div>
                    {s.other_deduction > 0 && (
                      <>
                        <div className="text-muted-foreground font-sans">Other Deduction</div>
                        <div className="text-right font-semibold text-red-500 dark:text-red-400">{fmtINR(s.other_deduction)}</div>
                        <div className="text-muted-foreground font-sans">Reason</div>
                        <div className="text-right font-semibold text-xs col-span-1 truncate" title={s.reason}>{s.reason || "—"}</div>
                      </>
                    )}
                  </div>

                  <div className="mt-4 flex justify-end">
                    <Button
                      size="sm"
                      variant="outline"
                      className="gap-1.5 text-xs font-semibold"
                      onClick={() => setViewingSlip(s)}
                    >
                      <Eye className="h-3.5 w-3.5" /> View Payslip
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Historical Payslips Archive Modal */}
      {showArchive && (
        <Dialog open={showArchive} onOpenChange={setShowArchive}>
          <DialogContent className="max-w-3xl bg-card border-border">
            <DialogHeader>
              <DialogTitle className="text-base font-bold flex items-center gap-2">
                <History className="w-4 h-4 text-primary" /> Full Historical Payslip Archive
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">
                Employee: <strong className="text-foreground">{employee?.full_name}</strong> ({employee?.employee_id})
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-3 py-2 max-h-[60vh] overflow-y-auto">
              <div className="border border-border rounded-lg overflow-hidden">
                <table className="w-full text-xs text-left">
                  <thead className="bg-muted/40 border-b border-border text-[10px] uppercase font-bold text-muted-foreground">
                    <tr>
                      <th className="px-4 py-3">Payroll Period</th>
                      <th className="px-4 py-3">Role Snapshot</th>
                      <th className="px-4 py-3 text-right">Gross Pay</th>
                      <th className="px-4 py-3 text-right">Deductions</th>
                      <th className="px-4 py-3 text-right">Others</th>
                      <th className="px-4 py-3 text-right">Net Credit</th>
                      <th className="px-4 py-3 text-center">Payslip</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60 font-mono">
                    {slips.map((s: any) => (
                      <tr key={s.id} className="hover:bg-muted/20 transition-colors">
                        <td className="px-4 py-3 font-sans font-bold">
                          {s.run ? `${MONTHS[(s.run.run_month || 1) - 1]} ${s.run.run_year}` : "Period"}
                        </td>
                        <td className="px-4 py-3 font-sans text-muted-foreground">
                          {s.role_snapshot || employee?.designation || "Staff"}
                        </td>
                        <td className="px-4 py-3 text-right">{fmtINR(s.gross_pay)}</td>
                        <td className="px-4 py-3 text-right text-red-500 dark:text-red-400">{fmtINR(s.total_deductions)}</td>
                        <td className="px-4 py-3 text-right text-red-500 dark:text-red-400">{fmtINR(s.other_deduction)}</td>
                        <td className="px-4 py-3 text-right font-bold text-green-600 dark:text-green-400">{fmtINR(s.net_pay)}</td>
                        <td className="px-4 py-3 text-center font-sans">
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 text-xs font-semibold gap-1"
                            onClick={() => setViewingSlip(s)}
                          >
                            <Eye className="w-3.5 h-3.5" /> View
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      )}

      {/* Payslip View Modal */}
      <PayslipViewModal
        isOpen={!!viewingSlip}
        onClose={() => setViewingSlip(null)}
        payslip={viewingSlip}
        employee={employee}
      />
    </div>
  );
}

function SubContractorView({ employeeId }: { employeeId: string }) {
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const daysInMonth = new Date(parseInt(month.split("-")[0]), parseInt(month.split("-")[1]), 0).getDate();

  const { data: logs = [], isLoading } = useQuery({
    queryKey: ["me-sc-attendance", employeeId, month],
    enabled: !!employeeId,
    queryFn: async () => {
      const start = `${month}-01`;
      const end = `${month}-${String(daysInMonth).padStart(2, "0")}`;
      const { data, error } = await (supabase as any)
        .from("hr_attendance_logs")
        .select("*")
        .eq("employee_id", employeeId)
        .gte("log_date", start)
        .lte("log_date", end)
        .order("log_date", { ascending: false });
      if (error) throw error;
      return (data || []) as any[];
    },
  });

  const stats = useMemo(() => {
    const s = { present: 0, totalHours: 0, overtime: 0 };
    logs.forEach((l: any) => {
      if (l.status === "present" || l.status === "half_day") s.present++;
      s.totalHours += l.total_hours || 0;
      s.overtime += Math.max(0, (l.total_hours || 0) - 8);
    });
    return s;
  }, [logs]);

  return (
    <div className="space-y-6">
      <Card className="bg-amber-500/5 border-amber-500/20">
        <CardContent className="p-4">
          <p className="text-xs text-amber-600 font-medium">
            Sub-contractor personnel payouts are disbursed through contractor billing — individual employee payslips are managed under Subcontractor Payouts.
            Below is your working attendance log summary.
          </p>
        </CardContent>
      </Card>

      <div className="flex gap-3 bg-card p-3 rounded-md border border-border shadow-sm items-center">
        <Input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="w-48 text-xs" />
      </div>

      <div className="grid grid-cols-3 gap-4">
        <Card>
          <CardContent className="p-4 flex items-center gap-4">
            <div className="p-2.5 rounded-lg bg-green-50 dark:bg-green-950/300/10"><CalendarCheck className="w-5 h-5 text-green-500 dark:text-green-400" /></div>
            <div>
              <div className="text-xs text-muted-foreground font-medium mb-0.5">Days Present</div>
              <div className="text-2xl font-bold tabular font-mono">{stats.present}</div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-center gap-4">
            <div className="p-2.5 rounded-lg bg-primary/10"><Clock className="w-5 h-5 text-primary" /></div>
            <div>
              <div className="text-xs text-muted-foreground font-medium mb-0.5">Total Hours</div>
              <div className="text-2xl font-bold tabular font-mono">{stats.totalHours.toFixed(1)}</div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-4 flex items-center gap-4">
            <div className="p-2.5 rounded-lg bg-blue-50 dark:bg-blue-950/300/10"><Clock className="w-5 h-5 text-blue-500 dark:text-blue-400" /></div>
            <div>
              <div className="text-xs text-muted-foreground font-medium mb-0.5">Overtime</div>
              <div className="text-2xl font-bold tabular font-mono text-blue-600 dark:text-blue-400">{stats.overtime.toFixed(1)} hrs</div>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Attendance Log</CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="text-center py-4 text-xs text-muted-foreground">Loading attendance logs...</div>
          ) : logs.length === 0 ? (
            <div className="text-center py-6 text-xs text-muted-foreground bg-muted/20 border border-border border-dashed rounded-lg">
              No records for {month}.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-muted/30 border-b border-border text-[10px] uppercase font-bold text-muted-foreground text-left">
                  <tr>
                    <th className="px-4 py-2.5">Date</th>
                    <th className="px-4 py-2.5 text-right">In</th>
                    <th className="px-4 py-2.5 text-right">Out</th>
                    <th className="px-4 py-2.5 text-right">Hours</th>
                    <th className="px-4 py-2.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60 font-mono">
                  {logs.map((l: any) => (
                    <tr key={l.id} className="hover:bg-muted/30 transition-colors">
                      <td className="px-4 py-2.5 font-medium">{l.log_date}</td>
                      <td className="px-4 py-2.5 text-right">{l.in_time ? new Date(l.in_time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "--:--"}</td>
                      <td className="px-4 py-2.5 text-right">{l.out_time ? new Date(l.out_time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "--:--"}</td>
                      <td className="px-4 py-2.5 text-right font-semibold">{l.total_hours?.toFixed(2) || "—"}</td>
                      <td className="px-4 py-2.5 font-sans"><StatusBadge status={l.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
