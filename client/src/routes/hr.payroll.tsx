import { createFileRoute, Link, useRouterState } from "@tanstack/react-router";
import { useState, useMemo, useEffect } from "react";
import { format } from "date-fns";
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card";
import { toast } from "sonner";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader, StatCard } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { StatusBadge } from "@/components/StatusBadge";
import { MasterExcelActions } from "@/components/MasterExcelActions";
import { SubcontractorPayModal } from "@/components/payroll/SubcontractorPayModal";
import { SubcontractorHistoryModal } from "@/components/payroll/SubcontractorHistoryModal";
import { PayslipViewModal } from "@/components/payroll/PayslipViewModal";
import { RecordSalaryModal } from "@/components/payroll/RecordSalaryModal";
import { PayslipHistoryModal } from "@/components/payroll/PayslipHistoryModal";
import { fetchAttendanceBreakdownSummary } from "@/components/payroll/AttendanceBreakdownModal";
import { BulkPayModal } from "@/components/payroll/BulkPayModal";
import { BulkInitialPayModal } from "@/components/payroll/BulkInitialPayModal";
import { BulkMarkPaidModal } from "@/components/payroll/BulkMarkPaidModal";
import { PayrollLoanDetailsModal } from "@/components/payroll/PayrollLoanDetailsModal";
import { LoanMasterTab } from "@/components/payroll/LoanMasterTab";
import { ElGainsTab } from "@/components/payroll/ElGainsTab";
import { fmtINR, MONTHS } from "@/lib/hr-utils";
import { exportPayrollToExcel, type PayrollExportRow } from "@/lib/excel";
import { exportPayrollToPdf } from "@/lib/pdf";
import { fetchVendorEmployees, fetchVendorTransactions } from "@/lib/attendance-api";
import { isDesignatedPunchForEmployee } from "@/lib/attendance-shift-calc";
import { useCompanyHolidays, createHolidayMap } from "@/lib/holidays";
import {
  LayoutDashboard, Calculator, CheckCircle2, FileSpreadsheet,
  Download, Users, HardHat, History, CheckSquare, AlertTriangle,
  RefreshCw, Eye, FileText, BadgeIndianRupee, Play, Loader2,
  IndianRupee, TrendingUp, Clock, Undo2, UserX, ArrowLeft, ChevronRight, ChevronLeft,
} from "lucide-react";
import { BlueCollarOtBillingSection } from "@/components/blue-collar-ot-billing-section";
import { getEmployeeStatusMap } from "@/lib/hr-status";
import { ROLES, useRole } from "@/lib/roles";
import {
  ColumnFilterHeader,
  applyColumnFilters,
  emptyColumnFilterState,
  type ColumnFilterState,
} from "@/components/ui/column-filter";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/hr/payroll")({
  head: () => ({ meta: [{ title: "Payroll Management · HR" }] }),
  component: PayrollManagementPage,
});

const TABS = [
  { id: "vme_employees", label: "VME Employees", icon: Users },
  { id: "rathinam_employees", label: "Blue Collar Employees", icon: Users },
  { id: "el_gains", label: "EL Gains", icon: IndianRupee },
  { id: "loan_master", label: "Loan Master", icon: IndianRupee },
  { id: "audit_logs", label: "Audit & History", icon: History },
];

// ─────────────────────────────────────────────────────────────
// Root Page
// ─────────────────────────────────────────────────────────────
function PayrollManagementPage() {
  const { searchStr } = useRouterState({
    select: (s) => ({ searchStr: s.location.searchStr || "" }),
  });
  const tabFromQuery = useMemo(() => {
    const sp = new URLSearchParams(searchStr);
    const t = sp.get("tab");
    if (t === "rathinam_employees" || t === "el_gains" || t === "loan_master" || t === "audit_logs") return t;
    return "vme_employees";
  }, [searchStr]);

  const [activeTab, setActiveTab] = useState(tabFromQuery);

  useEffect(() => {
    if (tabFromQuery) {
      setActiveTab(tabFromQuery);
    }
  }, [tabFromQuery]);

  const handleTabChange = (tabId: string) => {
    setActiveTab(tabId);
    if (typeof window !== "undefined") {
      const sp = new URLSearchParams(window.location.search);
      sp.set("tab", tabId);
      window.history.replaceState(null, "", `${window.location.pathname}?${sp.toString()}`);
    }
  };

  return (
    <div className="flex h-[calc(100vh-56px)] flex-col bg-background">
      <div className="flex-1 overflow-y-auto bg-background p-6">
        {activeTab === "vme_employees" && <PayrollTab categoryFilter="staff" allowRecordPayment={true} />}
        {activeTab === "rathinam_employees" && <PayrollTab categoryFilter="rathinam" allowRecordPayment={true} />}
        {activeTab === "el_gains" && <ElGainsTab mode="hr" />}
        {activeTab === "loan_master" && <LoanMasterTab />}
        {activeTab === "audit_logs" && <AuditLogsTab />}
      </div>
    </div>
  );
}

function EmployeeNameCell({ emp, onLoanClick, month, year }: { emp: any, onLoanClick?: (emp: any, loanId: string) => void, month?: number, year?: number }) {
  const { data: activeLoanInfo } = useQuery({
    queryKey: ["active_loan_info", emp.id, emp.emp_code, emp.employee_id, month, year],
    queryFn: async () => {
      const empCode = String(emp.emp_code || emp.employee_id || emp.id || "").trim();
      const unpadded = !isNaN(Number(empCode)) ? String(parseInt(empCode, 10)) : empCode;
      const padded = !isNaN(Number(empCode)) ? String(parseInt(empCode, 10)).padStart(5, '0') : empCode;

      const variants = Array.from(new Set([empCode, unpadded, padded].filter(Boolean)));
      if (variants.length === 0) return null;
      const orFilter = variants.map((v) => `emp_code.eq.${v}`).join(",");

      // Fetch all loans for this employee from employee_loans
      const { data: allEmpLoans = [] } = await (supabase as any)
        .from("employee_loans")
        .select("*")
        .or(orFilter)
        .order("created_at", { ascending: false });

      if (!allEmpLoans || allEmpLoans.length === 0) {
        return null;
      }

      // Check if loan has started on or before the selected month/year
      const checkLoanStarted = (l: any) => {
        const loanDateStr = l.date || l.created_at;
        const loanDate = loanDateStr ? new Date(loanDateStr) : null;
        if (!month || !year || !loanDate) return true;
        return (
          year > loanDate.getFullYear() ||
          (year === loanDate.getFullYear() && month >= (loanDate.getMonth() + 1))
        );
      };

      // 1. Check for started completed loans (loans created on or before the selected month/year)
      const startedCompletedLoans = allEmpLoans.filter((l: any) => l.status === "completed" && checkLoanStarted(l));
      const completedLoanInDb = startedCompletedLoans.length > 0 ? startedCompletedLoans[0] : null;
      const hasCompletedLoanInDb = Boolean(completedLoanInDb);

      // 2. Check for active loan that has started on or before this month/year
      const startedActiveLoans = allEmpLoans.filter((l: any) => l.status === "active" && checkLoanStarted(l));
      const activeLoan = startedActiveLoans.length > 0 ? startedActiveLoans[0] : null;

      if (activeLoan) {
        const { data: hist } = await (supabase as any)
          .from("employee_loan_history")
          .select("*")
          .eq("loan_id", activeLoan.id)
          .order("created_at", { ascending: false });

        const latest = hist && hist.length > 0 ? hist[0] : null;
        const deductions = (hist || []).reduce((acc: number, h: any) => {
          if (h.is_freeze || !h.deduction_amount) return acc;
          const amt = Number(h.deduction_amount);
          if (amt > 0) return acc + 1;
          if (amt < 0) return acc - 1;
          return acc;
        }, 0);

        const isBalanceZeroOrNegative = latest ? Number(latest.balance) <= 0 : false;
        const isCompleted = activeLoan.status === "completed" || isBalanceZeroOrNegative;

        return {
          id: activeLoan.id,
          loan_amount: activeLoan.loan_amount,
          balance: isCompleted ? 0 : (latest ? Number(latest.balance) : Number(activeLoan.loan_amount)),
          emi: activeLoan.deduction_amount,
          deductionsCount: deductions,
          isLoanStarted: true,
          status: isCompleted ? "completed" : activeLoan.status,
          hasCompletedLoanInDb: isCompleted,
        };
      }

      // 3. If no active started loan, check if there is a started completed loan
      if (completedLoanInDb) {
        const { data: hist } = await (supabase as any)
          .from("employee_loan_history")
          .select("*")
          .eq("loan_id", completedLoanInDb.id)
          .order("created_at", { ascending: false });

        const deductions = (hist || []).reduce((acc: number, h: any) => {
          if (h.is_freeze || !h.deduction_amount) return acc;
          const amt = Number(h.deduction_amount);
          if (amt > 0) return acc + 1;
          if (amt < 0) return acc - 1;
          return acc;
        }, 0);

        return {
          id: completedLoanInDb.id,
          loan_amount: completedLoanInDb.loan_amount,
          balance: 0,
          emi: completedLoanInDb.deduction_amount,
          deductionsCount: deductions,
          isLoanStarted: true,
          status: "completed",
          hasCompletedLoanInDb: true,
        };
      }

      // 4. Future loan (not yet started in or before selected month/year)
      const futureLoan = allEmpLoans.find((l: any) => l.status === "active" || l.status === "completed");
      if (futureLoan) {
        return {
          id: futureLoan.id,
          loan_amount: futureLoan.loan_amount,
          balance: Number(futureLoan.loan_amount),
          emi: futureLoan.deduction_amount,
          deductionsCount: 0,
          isLoanStarted: false,
          status: futureLoan.status,
          hasCompletedLoanInDb: false, // Never show completed in a month before loan started!
        };
      }

      return null;
    }
  });

  const loanAmount = activeLoanInfo ? Number(activeLoanInfo.loan_amount || 0) : 0;
  const loanBalance = activeLoanInfo ? Number(activeLoanInfo.balance || 0) : 0;
  const emi = activeLoanInfo ? Number(activeLoanInfo.emi || 0) : 0;
  const deductionsCount = activeLoanInfo?.deductionsCount || 0;
  const isLoanStarted = activeLoanInfo?.isLoanStarted !== false;

  const isCompleted = activeLoanInfo?.status === "completed" || (loanAmount > 0 && loanBalance <= 0);
  const hasActiveLoan = !isCompleted && loanAmount > 0 && loanBalance > 0 && isLoanStarted;
  const hasCompletedLoan = !hasActiveLoan && Boolean(activeLoanInfo?.hasCompletedLoanInDb || isCompleted);
  const showHoverCard = hasActiveLoan || hasCompletedLoan;

  let totalMonths = 0;
  if (hasActiveLoan && emi > 0) {
    totalMonths = Math.ceil(loanAmount / emi);
  }

  return (
    <HoverCard>
      <HoverCardTrigger asChild>
        <span 
          className={`inline-flex items-center gap-1.5 ${showHoverCard ? 'cursor-pointer' : ''} ${hasActiveLoan ? 'underline decoration-dashed decoration-amber-500/50 underline-offset-4' : ''}`}
          onClick={() => {
            if (showHoverCard && onLoanClick && activeLoanInfo?.id) {
              onLoanClick(emp, activeLoanInfo.id);
            }
          }}
        >
          <span>{emp.full_name}</span>
          {emp.is_inactive && (
            <span
              title="Inactive / separated employee with recorded attendance or payroll in this month"
              className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-semibold bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-300 dark:border-amber-700"
            >
              Inactive
            </span>
          )}
          {hasCompletedLoan && (
            <span title="Loan Completed" className="inline-flex items-center">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            </span>
          )}
        </span>
      </HoverCardTrigger>
      {showHoverCard && (
        <HoverCardContent className="w-80 z-[9999] bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-800 shadow-2xl rounded-xl p-4 opacity-100">
          <div className="space-y-2">
            <h4 className={`text-sm font-semibold flex items-center gap-2 ${hasCompletedLoan && !hasActiveLoan ? 'text-emerald-600 dark:text-emerald-400' : ''}`}>
              {hasCompletedLoan && !hasActiveLoan ? <CheckCircle2 className="w-4 h-4 text-green-500" /> : <IndianRupee className="w-4 h-4 text-amber-500" />}
              {hasCompletedLoan && !hasActiveLoan ? 'Loan Completed' : 'Loan Details'}
            </h4>
            <div className="grid grid-cols-2 gap-4 text-xs">
              <div>
                <span className="text-muted-foreground block mb-1">Total Loan Amount</span>
                <span className="font-bold text-foreground">₹{loanAmount.toLocaleString()}</span>
              </div>
              <div>
                <span className="text-muted-foreground block mb-1">Outstanding Balance</span>
                <span className={`font-bold ${hasCompletedLoan && !hasActiveLoan ? 'text-green-600' : 'text-amber-600'}`}>₹{loanBalance.toLocaleString()}</span>
              </div>
              {hasActiveLoan && (
                <>
                  <div>
                    <span className="text-muted-foreground block mb-1">Months Completed</span>
                    <span className="font-semibold">{deductionsCount} months</span>
                  </div>
                  <div>
                    <span className="text-muted-foreground block mb-1">Total Month</span>
                    <span className="font-semibold">{totalMonths ? `${totalMonths} months` : "-"}</span>
                  </div>
                </>
              )}
            </div>
            {showHoverCard && (
              <div className="pt-2 border-t border-border mt-2 text-[10px] text-muted-foreground italic">
                Click on employee name to view full loan history.
              </div>
            )}
          </div>
        </HoverCardContent>
      )}
    </HoverCard>
  );
}

// ─────────────────────────────────────────────────────────────
// 2. Unified Payroll Tab (VME Staff + Rathinam)
// ─────────────────────────────────────────────────────────────
export function PayrollTab({ categoryFilter, allowRecordPayment = true, isAccountsView = false }: { categoryFilter: "staff" | "rathinam"; allowRecordPayment?: boolean; isAccountsView?: boolean }) {
  const queryClient = useQueryClient();
  const currentRole = useRole();
  const canWrite = allowRecordPayment && (currentRole === "Admin" || currentRole === "HR Admin" || currentRole === "Management" || currentRole === "Accounts");

  const { data: companyHolidays = [] } = useCompanyHolidays();
  const holidayMap = useMemo(() => createHolidayMap(companyHolidays), [companyHolidays]);

  const now = new Date();
  const [selectedMonth, setSelectedMonth] = useState(
    `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`
  );
  const [selectedStatus, setSelectedStatus] = useState<"all" | "PENDING" | "PAID">("all");
  const [search, setSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const parsedYear = parseInt(selectedMonth.split("-")[0]) || now.getFullYear();
  const parsedMonth = parseInt(selectedMonth.split("-")[1]) || (now.getMonth() + 1);

  // Modal states
  const [recordModal, setRecordModal] = useState<{ employee: any; record: any } | null>(null);
  const [historyModal, setHistoryModal] = useState<any | null>(null);
  const [bulkModal, setBulkModal] = useState(false);
  const [revokeConfirmData, setRevokeConfirmData] = useState<{ empId: string; recordId?: string; empCode?: string; record?: any } | null>(null);
  const [bulkRevokeModalOpen, setBulkRevokeModalOpen] = useState(false);
  const [bulkInitialPayModalOpen, setBulkInitialPayModalOpen] = useState(false);
  const [bulkMarkPaidModalOpen, setBulkMarkPaidModalOpen] = useState(false);
  const [selectedLoanModal, setSelectedLoanModal] = useState<{ employee: any; loanId: string } | null>(null);

  // Real-time synchronization when employee status changes (active <-> inactive) or reactivation occurs
  useEffect(() => {
    const handleStatusUpdate = () => {
      queryClient.invalidateQueries({ queryKey: ["hr_employees_payroll"] });
    };
    window.addEventListener("hr_status_updated_event", handleStatusUpdate);

    const channel = supabase
      .channel(`hr-payroll-emp-status-sync-${categoryFilter}-${Math.random().toString(36).substring(2, 7)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "vme_staff" }, handleStatusUpdate)
      .on("postgres_changes", { event: "*", schema: "public", table: "blue_collar_employees" }, handleStatusUpdate)
      .on("postgres_changes", { event: "*", schema: "public", table: "hr_reactivation_requests" }, handleStatusUpdate)
      .subscribe();

    return () => {
      window.removeEventListener("hr_status_updated_event", handleStatusUpdate);
      supabase.removeChannel(channel);
    };
  }, [queryClient, categoryFilter]);

  // Fetch all genuinely active loans (started on or before selected month/year and outstanding balance > 0)
  const { data: allActiveLoans = [] } = useQuery({
    queryKey: ["all_active_loans_payroll", parsedMonth, parsedYear],
    queryFn: async () => {
      const { data: loans } = await (supabase as any)
        .from("employee_loans")
        .select("*")
        .neq("status", "completed")
        .order("date", { ascending: true });

      if (!loans || loans.length === 0) return [];

      const loanIds = loans.map((l: any) => l.id).filter(Boolean);
      const { data: histories } = await (supabase as any)
        .from("employee_loan_history")
        .select("loan_id, deduction_amount, is_freeze")
        .in("loan_id", loanIds);

      const histByLoan = new Map<string, any[]>();
      (histories || []).forEach((h: any) => {
        if (!histByLoan.has(h.loan_id)) histByLoan.set(h.loan_id, []);
        histByLoan.get(h.loan_id)!.push(h);
      });

      return loans.filter((loan: any) => {
        // 1. Check if loan has started on or before this month/year
        const loanDateStr = loan.date || loan.created_at;
        const loanDate = loanDateStr ? new Date(loanDateStr) : null;
        if (loanDate && !isNaN(loanDate.getTime())) {
          const started =
            parsedYear > loanDate.getFullYear() ||
            (parsedYear === loanDate.getFullYear() && parsedMonth >= (loanDate.getMonth() + 1));
          if (!started) return false;
        }

        // 2. Check outstanding balance
        const loanAmt = Number(loan.loan_amount || 0);
        if (loanAmt <= 0) return false;

        const hist = histByLoan.get(loan.id) || [];
        const rawDeducted = hist.reduce((acc: number, h: any) => acc + (h.is_freeze ? 0 : Number(h.deduction_amount || 0)), 0);
        const totalDeducted = Math.min(loanAmt, Math.max(0, rawDeducted));
        const outstanding = Math.max(0, loanAmt - totalDeducted);

        // If outstanding is 0 or less, loan is COMPLETED! Exclude it.
        return outstanding > 0;
      });
    },
  });

  // Fetch Employees (from vme_staff for Staff, blue_collar_employees for Blue Collar / Rathinam)
  // Supports both Active staff AND Inactive staff who worked or have records in the selected month
  const { data: employees = [], isLoading: loadingEmps } = useQuery({
    queryKey: ["hr_employees_payroll", categoryFilter, parsedMonth, parsedYear],
    queryFn: async () => {
      try {
        const monthStartIso = `${parsedYear}-${String(parsedMonth).padStart(2, "0")}-01`;
        const daysInMonth = new Date(parsedYear, parsedMonth, 0).getDate();
        const monthEndIso = `${parsedYear}-${String(parsedMonth).padStart(2, "0")}-${String(daysInMonth).padStart(2, "0")}`;

        // 1. Fetch any existing salary_records for this month/year to ensure any recorded staff member is always included
        const { data: existingMonthRecords } = await (supabase as any)
          .from("salary_records")
          .select("employee_id")
          .eq("month", parsedMonth)
          .eq("year", parsedYear)
          .eq("employee_type", categoryFilter);

        const recordedEmpIds = new Set<string>();
        (existingMonthRecords || []).forEach((r: any) => {
          const raw = String(r.employee_id || "").trim();
          if (raw) {
            recordedEmpIds.add(raw);
            if (!isNaN(Number(raw))) {
              recordedEmpIds.add(String(parseInt(raw, 10)));
              recordedEmpIds.add(String(parseInt(raw, 10)).padStart(5, "0"));
            }
          }
        });

        // 2. Fetch biometric transactions for this month to detect inactive workers who clocked in during this month
        const activePuncherIds = new Set<string>();
        try {
          const txResp = await fetchVendorTransactions({
            startTime: `${monthStartIso} 00:00:00`,
            endTime: `${monthEndIso} 23:59:59`,
            pageSize: 100000,
          });
          if (txResp && Array.isArray(txResp.data)) {
            txResp.data.forEach((tx: any) => {
              if (tx.emp_code) {
                const code = String(tx.emp_code).trim();
                activePuncherIds.add(code);
                if (!isNaN(Number(code))) {
                  activePuncherIds.add(String(parseInt(code, 10)));
                  activePuncherIds.add(String(parseInt(code, 10)).padStart(5, "0"));
                }
              }
            });
          }
        } catch (e) {
          console.warn("Could not fetch vendor transactions for inactive check:", e);
        }

        // 2b. Fetch HR Attendance Calendar regularizations (hr_attendance_overrides) for this month
        //     so employees regularized to any payable status (excluding Absent/LOP/blank) are included.
        const regularizedEmpIds = new Set<string>();
        try {
          const { data: monthOverrides } = await (supabase as any)
            .from("hr_attendance_overrides")
            .select("employee_id, updated_status")
            .gte("attendance_date", monthStartIso)
            .lte("attendance_date", monthEndIso);
          (monthOverrides || []).forEach((ov: any) => {
            const st = String(ov.updated_status || "").trim().toLowerCase();
            if (!st || st === "absent" || st === "lop") return;
            const raw = String(ov.employee_id || "").trim();
            if (raw) {
              regularizedEmpIds.add(raw);
              if (!isNaN(Number(raw))) {
                regularizedEmpIds.add(String(parseInt(raw, 10)));
                regularizedEmpIds.add(String(parseInt(raw, 10)).padStart(5, "0"));
              }
            }
          });
        } catch (e) {
          console.warn("Could not fetch hr_attendance_overrides for payroll include check:", e);
        }

        // Helper to check if an employee should be included for this month
        const statusMap = getEmployeeStatusMap();
        const shouldIncludeEmployee = (empRecord: any, rawCode: string) => {
          const unpadded = !isNaN(Number(rawCode)) ? String(parseInt(rawCode, 10)) : rawCode;
          const padded = !isNaN(Number(rawCode)) ? String(parseInt(rawCode, 10)).padStart(5, "0") : rawCode;
          const statusMapVal = statusMap[rawCode] || statusMap[padded] || statusMap[unpadded] || statusMap[rawCode.toUpperCase()];
          const isAct = statusMapVal ? statusMapVal === "active" : String(empRecord.status || "").trim().toLowerCase() === "active";

          const hasPunch =
            activePuncherIds.has(rawCode) ||
            activePuncherIds.has(unpadded) ||
            activePuncherIds.has(padded);
          const hasRegularization =
            regularizedEmpIds.has(rawCode) ||
            regularizedEmpIds.has(unpadded) ||
            regularizedEmpIds.has(padded);
          const hasSalaryRecord =
            recordedEmpIds.has(rawCode) ||
            recordedEmpIds.has(unpadded) ||
            recordedEmpIds.has(padded);

          if (isAct) {
            return hasPunch || hasRegularization || hasSalaryRecord;
          }

          // A: Has saved salary record for this month
          if (hasSalaryRecord) {
            return true;
          }

          // B: Punched biometric attendance or regularized in this month
          if (hasPunch || hasRegularization) {
            return true;
          }

          // C: Relieving date falls within or after this month
          const relievingDate = empRecord.date_of_relieving || empRecord.relieving_date;
          if (relievingDate && String(relievingDate).trim() >= monthStartIso) {
            return true;
          }

          return false;
        };

        if (categoryFilter === "staff") {
          const { data, error } = await (supabase as any)
            .from("vme_staff")
            .select("*")
            .order("emp_id", { ascending: true });

          if (error) throw error;

          const eligibleStaff = (data || []).filter((s: any) => {
            const rawId = String(s.emp_id || "").trim();
            return shouldIncludeEmployee(s, rawId);
          });

          return eligibleStaff.map((s: any) => {
            const rawId = String(s.emp_id || "").trim();
            const paddedId = !isNaN(Number(rawId)) ? String(parseInt(rawId, 10)).padStart(5, '0') : rawId;
            const statusMapVal = statusMap[rawId] || statusMap[paddedId] || statusMap[rawId.toUpperCase()] || statusMap[paddedId.toUpperCase()];
            const isInactive = statusMapVal ? statusMapVal === "inactive" : String(s.status || "").trim().toLowerCase() !== "active";
            return {
              id: paddedId,
              employee_id: paddedId,
              emp_code: paddedId,
              full_name: s.name || paddedId,
              designation: s.designation || "Staff",
              department_id: s.department_id || "2",
              department: { name: (s.department && s.department.trim().toLowerCase() === "quality" ? "QC Lab" : s.department) || "Staff" },
              category: "staff", 
              hire_date: s.doj || "",
              area_name: s.location || "Factory",
              location: s.location || "Factory",
              working_location: s.working_location || s.location || "Factory",
              sourceTable: "vme_staff",
              isStaff: true,
              aadhar: s.aadhar_number || "",
              pan: s.pan_number || "",
              bank_name: s.bank_name || "",
              account_number: s.account_number || "",
              ifsc: s.ifsc_code || "",
              is_inactive: isInactive,
              status_in_db: s.status,
              raw: s,
            };
          });
        }

        // Fetch Blue Collar Employees from blue_collar_employees table
        const { data: bcData, error: bcError } = await (supabase as any)
          .from("blue_collar_employees")
          .select("*")
          .order("emp_id", { ascending: true });

        if (bcError) {
          console.warn("Could not fetch from blue_collar_employees, trying vendor API fallback:", bcError);
        }

        if (bcData && bcData.length > 0) {
          const eligibleBC = bcData.filter((emp: any) => {
            const rawId = String(emp.emp_id || "").trim();
            return shouldIncludeEmployee(emp, rawId);
          });

          return eligibleBC.map((emp: any) => {
            const rawId = String(emp.emp_id || "").trim();
            const paddedId = !isNaN(Number(rawId)) ? String(parseInt(rawId, 10)).padStart(5, '0') : rawId;
            const statusMapVal = statusMap[rawId] || statusMap[paddedId] || statusMap[rawId.toUpperCase()] || statusMap[paddedId.toUpperCase()];
            const isInactive = statusMapVal ? statusMapVal === "inactive" : String(emp.status || "").trim().toLowerCase() !== "active";
            return {
              id: rawId,
              employee_id: rawId,
              emp_code: rawId,
              full_name: emp.name || rawId,
              designation: emp.designation || "Operator",
              department_id: emp.department_id || "3",
              department: { name: emp.department || "Blue Collar" },
              category: categoryFilter, 
              hire_date: emp.doj || "",
              area_name: emp.location || "Factory",
              location: emp.location || "Factory",
              working_location: emp.working_location || emp.location || "Factory",
              sourceTable: "blue_collar_employees",
              isStaff: false,
              aadhar: emp.aadhar_number || "",
              pan: emp.pan_number || "",
              bank_name: emp.bank_name || "",
              account_number: emp.account_number || "",
              ifsc: emp.ifsc_code || "",
              is_inactive: isInactive,
              status_in_db: emp.status,
              raw: emp,
            };
          });
        }

        const resp = await fetchVendorEmployees();
        const raw = resp.data || [];
        // Map vendor employee data to the format expected by the payroll table
        const mapped = raw.map((emp: any) => {
          const deptObj = emp.department;
          const deptCode = String(deptObj?.dept_code ?? emp.dept_code ?? deptObj ?? "");
          const deptName = String(deptObj?.dept_name ?? emp.dept_name ?? deptObj ?? "");
          const rawCode = String(emp.emp_code || emp.id || "").trim();
          const paddedCode = !isNaN(Number(rawCode)) ? String(parseInt(rawCode, 10)).padStart(5, '0') : rawCode;
          const statusMapVal = statusMap[rawCode] || statusMap[paddedCode] || statusMap[rawCode.toUpperCase()] || statusMap[paddedCode.toUpperCase()];
          const isInactive = statusMapVal ? statusMapVal === "inactive" : String(emp.status || "").trim().toLowerCase() !== "active";

          return {
            id: rawCode,
            employee_id: rawCode,
            emp_code: rawCode,
            full_name: `${emp.first_name || ""} ${emp.last_name || ""}`.trim() || rawCode,
            designation: emp.designation || "",
            department_id: deptCode || "all",
            department: { name: deptName },
            category: categoryFilter, 
            hire_date: emp.hire_date || emp.date_of_joining || "",
            area_name: (Array.isArray(emp.area) ? emp.area[0]?.area_name : emp.area_name) || "",
            aadhar: emp.aadhaar_no || emp.national_id || emp.aadhar || "",
            is_inactive: isInactive,
            status_in_db: emp.status,
            raw: emp,
          };
        });
        
        return mapped.filter((emp: any) => {
          const deptCode = String(emp.department_id);
          const deptName = String(emp.department?.name).toLowerCase();
          const isCategoryMatch = deptCode === "3" || deptName.includes("rathinam engineering");
          if (!isCategoryMatch) return false;
          return shouldIncludeEmployee(emp, emp.emp_code);
        });
      } catch (err) {
        console.error("Failed to fetch employees for payroll:", err);
        throw err;
      }
    },
  });

  // Employee lookup map
  const employeeMap = useMemo(() => {
    const map: Record<string, any> = {};
    employees.forEach((e: any) => {
      const rawId = String(e.id || e.employee_id || e.emp_code || "").trim();
      const unpadded = !isNaN(Number(rawId)) ? String(parseInt(rawId, 10)) : rawId;
      const padded = !isNaN(Number(rawId)) ? String(parseInt(rawId, 10)).padStart(5, '0') : rawId;
      map[rawId] = e;
      map[unpadded] = e;
      map[padded] = e;
      if (e.id) map[e.id] = e;
    });
    return map;
  }, [employees]);

  // Fetch salary_records for selected month
  const { data: salaryRecordsRaw, isLoading: loadingRecords } = useQuery({
    queryKey: ["salary_records", parsedMonth, parsedYear, categoryFilter],
    retry: false,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("salary_records")
        .select("*")
        .eq("month", parsedMonth)
        .eq("year", parsedYear)
        .eq("employee_type", categoryFilter);
      // Any error here most likely means the table doesn't exist yet.
      // Return a sentinel rather than throwing so React Query doesn't log to console.
      if (error) return { missing: true, rows: [] as any[] };
      return { missing: false, rows: (data || []) as any[] };
    },
  });
  const salaryTableMissing = salaryRecordsRaw?.missing ?? false;
  const salaryRecords: any[] = salaryRecordsRaw?.rows ?? [];

  // Map employee_id → salary record (supports raw, unpadded, and padded IDs)
  const recordMap = useMemo(() => {
    const map: Record<string, any> = {};
    salaryRecords.forEach((r: any) => {
      const rawId = String(r.employee_id || "").trim();
      const unpadded = !isNaN(Number(rawId)) ? String(parseInt(rawId, 10)) : rawId;
      const padded = !isNaN(Number(rawId)) ? String(parseInt(rawId, 10)).padStart(5, '0') : rawId;
      map[rawId] = r;
      map[unpadded] = r;
      map[padded] = r;
      if (r.id) map[r.id] = r;
    });
    return map;
  }, [salaryRecords]);

  // Pending records for BulkPayModal
  const pendingRecords = useMemo(
    () => salaryRecords.filter((r: any) => r.status === "PENDING"),
    [salaryRecords]
  );

  // Filtered employees for table
  const filtered = useMemo(() => {
    return employees.filter((emp: any) => {
      const rawId = String(emp.id || emp.employee_id || emp.emp_code || "").trim();
      const unpadded = !isNaN(Number(rawId)) ? String(parseInt(rawId, 10)) : rawId;
      const padded = !isNaN(Number(rawId)) ? String(parseInt(rawId, 10)).padStart(5, '0') : rawId;
      const rec = recordMap[rawId] || recordMap[unpadded] || recordMap[padded] || recordMap[emp.id];
      if (selectedStatus !== "all") {
        const recStatus = rec?.status ?? "PENDING";
        if (recStatus !== selectedStatus) return false;
      }
      if (search) {
        const s = search.toLowerCase();
        if (!emp.full_name?.toLowerCase().includes(s) && !emp.employee_id?.toLowerCase().includes(s) && !emp.emp_code?.toLowerCase().includes(s)) return false;
      }
      return true;
    });
  }, [employees, recordMap, selectedStatus, search]);

  const [colState, setColState] = useState<ColumnFilterState>(emptyColumnFilterState);
  type LoanFilterMode = "none" | "loan" | "loan_skip" | "no_loan_skip";
  const [loanFilterMode, setLoanFilterMode] = useState<LoanFilterMode>("none");
  const [inactiveFilterOnly, setInactiveFilterOnly] = useState(false);
  const [showOtBilling, setShowOtBilling] = useState(false);
  const [showElGains, setShowElGains] = useState(false);

  // Active loans lookup set (covers raw, unpadded, and 5-digit padded)
  const activeLoanEmpSet = useMemo(() => {
    const set = new Set<string>();
    allActiveLoans.forEach((loan: any) => {
      const code = String(loan.emp_code || loan.employee_id || "").trim();
      if (!code) return;
      set.add(code);
      if (!isNaN(Number(code))) {
        set.add(String(parseInt(code, 10)));
        set.add(String(parseInt(code, 10)).padStart(5, "0"));
      }
    });
    return set;
  }, [allActiveLoans]);

  // Fetch approved leaves and OD requests for the selected month/year (for leave breakdown in exports)
  const monthDaysCount = new Date(parsedYear, parsedMonth, 0).getDate();
  const monthStartIso = `${parsedYear}-${String(parsedMonth).padStart(2, "0")}-01`;
  const monthEndIso = `${parsedYear}-${String(parsedMonth).padStart(2, "0")}-${String(monthDaysCount).padStart(2, "0")}`;

  const { data: monthLeavesData } = useQuery({
    queryKey: ["month_leaves_and_od_payroll", parsedMonth, parsedYear],
    queryFn: async () => {
      const [leavesRes, odRes, overridesRes] = await Promise.all([
        (supabase as any)
          .from("hr_leave_requests")
          .select("employee_id, days, start_date, end_date, reason, type:hr_leave_types(code, name)")
          .eq("status", "approved")
          .lte("start_date", monthEndIso)
          .gte("end_date", monthStartIso),
        (supabase as any)
          .from("hr_od_requests")
          .select("employee_id, od_date, status, purpose")
          .eq("status", "approved")
          .gte("od_date", monthStartIso)
          .lte("od_date", monthEndIso),
        (supabase as any)
          .from("hr_attendance_overrides")
          .select("employee_id, attendance_date, updated_status, updated_total_hours, reason")
          .gte("attendance_date", monthStartIso)
          .lte("attendance_date", monthEndIso),
      ]);
      return {
        leaves: leavesRes.data || [],
        ods: odRes.data || [],
        overrides: overridesRes?.data || [],
      };
    },
  });

  const empLeaveMap = useMemo(() => {
    const map = new Map<string, { cl: number; sl: number; el: number; co: number; hd: number; od: number; lop: number }>();
    const leaves = monthLeavesData?.leaves || [];
    const ods = monthLeavesData?.ods || [];
    const overrides = monthLeavesData?.overrides || [];

    const getEntry = (code: string) => {
      const key = String(code || "").trim();
      if (!map.has(key)) {
        map.set(key, { cl: 0, sl: 0, el: 0, co: 0, hd: 0, od: 0, lop: 0 });
      }
      return map.get(key)!;
    };

    const getVariants = (raw: any) => {
      const empId = String(raw || "").trim();
      const unpadded = !isNaN(Number(empId)) ? String(parseInt(empId, 10)) : empId;
      const padded = !isNaN(Number(empId)) ? String(parseInt(empId, 10)).padStart(5, "0") : empId;
      return Array.from(new Set([empId, unpadded, padded])).filter(Boolean);
    };

    // Track dates that have an explicit HR regularization override so they are not double-counted
    const overriddenEmpDates = new Set<string>();
    overrides.forEach((ov: any) => {
      const dStr = String(ov.attendance_date || "").slice(0, 10);
      const st = String(ov.updated_status || "").trim().toLowerCase();
      if (!dStr || !st) return;

      getVariants(ov.employee_id).forEach((k) => {
        overriddenEmpDates.add(`${k}_${dStr}`);
        const e = getEntry(k);
        if (st === "half day") {
          e.hd += 0.5;
          e.lop += 0.5;
        } else if (st === "absent" || st === "lop") {
          e.lop += 1;
        } else if (st === "comp off") {
          e.co += 1;
        } else if (st === "comp off (half day)") {
          e.co += 0.5;
          e.hd += 0.5;
        } else if (st === "od" || st === "on duty") {
          e.od += 1;
        } else if (st === "sl" || st === "sick leave") {
          e.sl += 1;
        } else if (st === "el") {
          e.el += 1;
        } else if (st === "leave" || st === "cl") {
          e.cl += 1;
        }
      });
    });

    leaves.forEach((l: any) => {
      const sDateStr = String(l.start_date || "").slice(0, 10);
      const eDateStr = String(l.end_date || l.start_date || "").slice(0, 10);
      const variants = getVariants(l.employee_id);
      if (sDateStr && sDateStr === eDateStr && variants.some((k) => overriddenEmpDates.has(`${k}_${sDateStr}`))) {
        return; // Already counted via hr_attendance_overrides
      }

      const typeCode = String(l.type?.code || "").toUpperCase();
      const days = Number(l.days) || 1;
      const isHalf = days === 0.5 || String(l.reason || "").includes("[Half Day]");

      variants.forEach((k) => {
        const e = getEntry(k);
        if (typeCode === "CL") e.cl += days;
        else if (typeCode === "SL") e.sl += days;
        else if (typeCode === "EL") e.el += days;
        else if (typeCode === "CO") e.co += days;
        else if (typeCode === "LOP" || typeCode === "LOSS OF PAY") e.lop += days;
        if (isHalf) e.hd += (days === 0.5 ? 0.5 : 1);
      });
    });

    ods.forEach((od: any) => {
      const dStr = String(od.od_date || "").slice(0, 10);
      const variants = getVariants(od.employee_id);
      if (dStr && variants.some((k) => overriddenEmpDates.has(`${k}_${dStr}`))) {
        return; // Already counted via hr_attendance_overrides
      }

      const isHalf = String(od.purpose || "").includes("[Half Day]");
      const days = isHalf ? 0.5 : 1.0;

      variants.forEach((k) => {
        const e = getEntry(k);
        e.od += days;
        if (isHalf) e.hd += 0.5;
      });
    });

    return map;
  }, [monthLeavesData]);

  const enrichedEmployees = useMemo(() => {
    return filtered.map((emp: any) => {
      const rawId = String(emp.id || emp.employee_id || emp.emp_code || "").trim();
      const unpadded = !isNaN(Number(rawId)) ? String(parseInt(rawId, 10)) : rawId;
      const padded = !isNaN(Number(rawId)) ? String(parseInt(rawId, 10)).padStart(5, '0') : rawId;
      const rec = recordMap[rawId] || recordMap[unpadded] || recordMap[padded] || recordMap[emp.id];
      const gross = rec ? Number(rec.gross_salary) : 0;
      const deductions = rec
        ? Number(rec.pf_amount || 0) + Number(rec.tax_amount || 0) + Number(rec.leave_deduction || 0) + Number(rec.other_deductions || 0)
        : 0;
      const net = rec ? Number(rec.net_salary) : 0;
      const rawStatus = rec ? (rec.status ? String(rec.status).toUpperCase() : "PENDING") : "No record";
      const status = rawStatus === "PAID" || rawStatus === "RECORDED" ? "VALIDATED" : rawStatus;

      const hasActiveLoan =
        activeLoanEmpSet.has(rawId) ||
        activeLoanEmpSet.has(unpadded) ||
        activeLoanEmpSet.has(padded);

      const hasLoanSkipRequest = !!(
        hasActiveLoan && (
          rec?.deductions_snapshot?.skip_loan_status === "requested" ||
          (rec?.deductions_snapshot?.skip_loan_reason && rec?.deductions_snapshot?.skip_loan_status !== "rejected") ||
          rec?.deductions_snapshot?.is_skipped_loan ||
          rec?.deductions_snapshot?.isSkippingLoan
        )
      );

      return {
        ...emp,
        emp_code: emp.emp_code || emp.employee_id,
        gross,
        deductions,
        net,
        status,
        display_status: status,
        has_active_loan: hasActiveLoan,
        has_loan_skip_request: hasLoanSkipRequest,
      };
    });
  }, [filtered, recordMap, activeLoanEmpSet]);

  const loanEmployeesCount = useMemo(() => {
    return enrichedEmployees.filter((e: any) => e.has_active_loan).length;
  }, [enrichedEmployees]);

  const loanSkipRequestCount = useMemo(() => {
    return enrichedEmployees.filter((e: any) => e.has_active_loan && e.has_loan_skip_request).length;
  }, [enrichedEmployees]);

  const loanNoSkipCount = useMemo(() => {
    return enrichedEmployees.filter((e: any) => e.has_active_loan && !e.has_loan_skip_request).length;
  }, [enrichedEmployees]);

  const inactiveEmployeesCount = useMemo(() => {
    return enrichedEmployees.filter((e: any) => !!e.is_inactive).length;
  }, [enrichedEmployees]);

  const tableEmployees = useMemo(() => {
    let rows = applyColumnFilters(enrichedEmployees, colState);
    if (loanFilterMode === "loan") {
      rows = rows.filter((emp: any) => emp.has_active_loan);
    } else if (loanFilterMode === "loan_skip") {
      rows = rows.filter((emp: any) => emp.has_active_loan && emp.has_loan_skip_request);
    } else if (loanFilterMode === "no_loan_skip") {
      rows = rows.filter((emp: any) => emp.has_active_loan && !emp.has_loan_skip_request);
    }
    if (inactiveFilterOnly) {
      rows = rows.filter((emp: any) => !!emp.is_inactive);
    }
    return rows;
  }, [enrichedEmployees, colState, loanFilterMode, inactiveFilterOnly]);

  // HR View: Select "No record" status by default for Initial Pay, or matching status if filtered
  // Accounts View: Select "PENDING" for Mark Paid, "PAID" for Revoke to Pending, or any record when viewing all
  const selectableEmployees = useMemo(() => {
    return tableEmployees.filter((emp: any) => {
      const rawId = String(emp.id || emp.employee_id || emp.emp_code || "").trim();
      const unpadded = !isNaN(Number(rawId)) ? String(parseInt(rawId, 10)) : rawId;
      const padded = !isNaN(Number(rawId)) ? String(parseInt(rawId, 10)).padStart(5, '0') : rawId;
      const rec = recordMap[rawId] || recordMap[unpadded] || recordMap[padded] || recordMap[emp.id];
      if (isAccountsView) {
        if (selectedStatus === "PAID") {
          return !!rec && (rec.status === "PAID" || rec.status === "RECORDED");
        }
        if (selectedStatus === "PENDING") {
          return !!rec && (rec.status === "PENDING" || rec.status === "UNPAID" || rec.status === "HELD");
        }
        // "all" in Accounts View: select any employee with a salary record (either PENDING or PAID)
        return !!rec;
      } else {
        // HR View: HR only records salary for employees who do not have records yet
        return !rec;
      }
    });
  }, [tableEmployees, recordMap, isAccountsView, selectedStatus]);

  const selectedPendingEmployees = useMemo(() => {
    return Array.from(selectedIds)
      .map((id) => {
        const rawId = String(id).trim();
        const unpadded = !isNaN(Number(rawId)) ? String(parseInt(rawId, 10)) : rawId;
        const padded = !isNaN(Number(rawId)) ? String(parseInt(rawId, 10)).padStart(5, "0") : rawId;
        const emp = employeeMap[rawId] || employeeMap[unpadded] || employeeMap[padded] || employeeMap[id];
        const rec = recordMap[rawId] || recordMap[unpadded] || recordMap[padded] || recordMap[id];
        return { id, emp, rec };
      })
      .filter(({ rec }) => !!rec && rec.status === "PENDING");
  }, [selectedIds, employeeMap, recordMap]);

  const selectedUnrecordedEmployees = useMemo(() => {
    return Array.from(selectedIds)
      .map((id) => {
        const rawId = String(id).trim();
        const unpadded = !isNaN(Number(rawId)) ? String(parseInt(rawId, 10)) : rawId;
        const padded = !isNaN(Number(rawId)) ? String(parseInt(rawId, 10)).padStart(5, "0") : rawId;
        const emp = employeeMap[rawId] || employeeMap[unpadded] || employeeMap[padded] || employeeMap[id];
        const rec = recordMap[rawId] || recordMap[unpadded] || recordMap[padded] || recordMap[id];
        return { id, emp, rec };
      })
      .filter(({ rec }) => !rec);
  }, [selectedIds, employeeMap, recordMap]);

  const selectedRevokableEmployees = useMemo(() => {
    if (!isAccountsView) return [];
    return Array.from(selectedIds)
      .map((id) => {
        const rawId = String(id).trim();
        const unpadded = !isNaN(Number(rawId)) ? String(parseInt(rawId, 10)) : rawId;
        const padded = !isNaN(Number(rawId)) ? String(parseInt(rawId, 10)).padStart(5, "0") : rawId;
        const rec = recordMap[rawId] || recordMap[unpadded] || recordMap[padded] || recordMap[id];
        return { id, rec };
      })
      .filter(({ rec }) => !!rec && (rec.status === "PAID" || rec.status === "RECORDED"));
  }, [selectedIds, recordMap, isAccountsView]);

  // Stats (dynamically calculated based on the currently filtered table records)
  const paidCount = tableEmployees.filter((emp: any) => {
    const rawId = String(emp.id || emp.employee_id || emp.emp_code || "").trim();
    const unpadded = !isNaN(Number(rawId)) ? String(parseInt(rawId, 10)) : rawId;
    const padded = !isNaN(Number(rawId)) ? String(parseInt(rawId, 10)).padStart(5, '0') : rawId;
    const rec = recordMap[rawId] || recordMap[unpadded] || recordMap[padded] || recordMap[emp.id];
    return rec?.status === "PAID";
  }).length;
  const pendingCount = tableEmployees.length - paidCount;
  const totalNet = tableEmployees
    .filter((emp: any) => {
      const rawId = String(emp.id || emp.employee_id || emp.emp_code || "").trim();
      const unpadded = !isNaN(Number(rawId)) ? String(parseInt(rawId, 10)) : rawId;
      const padded = !isNaN(Number(rawId)) ? String(parseInt(rawId, 10)).padStart(5, '0') : rawId;
      const rec = recordMap[rawId] || recordMap[unpadded] || recordMap[padded] || recordMap[emp.id];
      return rec?.status === "PAID";
    })
    .reduce((s: number, emp: any) => {
      const rawId = String(emp.id || emp.employee_id || emp.emp_code || "").trim();
      const unpadded = !isNaN(Number(rawId)) ? String(parseInt(rawId, 10)) : rawId;
      const padded = !isNaN(Number(rawId)) ? String(parseInt(rawId, 10)).padStart(5, '0') : rawId;
      const rec = recordMap[rawId] || recordMap[unpadded] || recordMap[padded] || recordMap[emp.id];
      return s + Number(rec?.net_salary || 0);
    }, 0);

  // Initialize month RPC
  const initMonth = useMutation({
    mutationFn: async () => {
      if (selectedIds.size > 0) {
        const rowsToInsert = Array.from(selectedIds)
          .filter((id) => !recordMap[id])
          .map((id) => {
            return {
              employee_id: id,
              employee_type: categoryFilter,
              month: parsedMonth,
              year: parsedYear,
              status: "PENDING",
              basic: 0,
              gross_salary: 0,
              net_salary: 0,
              pf_amount: 0,
              tax_amount: 0,
              leave_deduction: 0,
              other_deductions: 0
            };
          });
        if (rowsToInsert.length === 0) return 0;
        const { error } = await (supabase as any).from("salary_records").insert(rowsToInsert);
        if (error) throw error;
        
        const { data: userData } = await supabase.auth.getUser();
        await (supabase as any).from("hr_payroll_audit_logs").insert({
          entity_type: categoryFilter,
          entity_id: `${categoryFilter}_${parsedMonth}_${parsedYear}`,
          action: "INITIALIZE_MONTH",
          new_value: `${rowsToInsert.length} pending records created for ${parsedMonth}/${parsedYear}`,
          performed_by: userData?.user?.id || null,
          remarks: "System Bulk Init",
        });

        return rowsToInsert.length;
      }
      const { data, error } = await (supabase as any)
        .rpc("initialize_monthly_payroll", { p_month: parsedMonth, p_year: parsedYear });
      if (error) throw error;
      return data as number;
    },
    onSuccess: (count: number) => {
      if (count === 0) {
        toast.info("All selected/active employees already have records.");
      } else {
        toast.success(`Initialized ${count} PENDING salary record${count !== 1 ? "s" : ""} for ${MONTHS[parsedMonth - 1]} ${parsedYear}`);
      }
      queryClient.invalidateQueries({ queryKey: ["salary_records"] });
      queryClient.invalidateQueries({ queryKey: ["salary_records_history"] });
      queryClient.invalidateQueries({ queryKey: ["hr_payroll_audit_logs"] });
    },
    onError: (err: any) => toast.error(err.message ?? "Failed to initialize month."),
  });

  // Mark Paid (Initial Pay) for selected rows - bulk calculations mimicking RecordSalaryModal
  const initialPayMutation = useMutation({
    mutationFn: async (options?: {
      hrSkipRequests?: Record<string, { skip: boolean; reason: string }>;
      accountsDecisions?: Record<string, "accepted" | "rejected">;
      targetEmpIds?: string[];
    }) => {
      const { data: userData } = await supabase.auth.getUser();
      const empIds = options?.targetEmpIds ?? (
        isAccountsView
          ? selectedPendingEmployees.map((e) => e.id)
          : selectedUnrecordedEmployees.map((e) => e.id)
      );
      if (empIds.length === 0) {
        throw new Error(isAccountsView ? "No pending employees selected." : "No unrecorded employees selected.");
      }

      const allEmpIdVariants = Array.from(new Set(empIds.flatMap(id => {
        const raw = String(id).trim();
        const unpadded = !isNaN(Number(raw)) ? String(parseInt(raw, 10)) : raw;
        const padded = !isNaN(Number(raw)) ? String(parseInt(raw, 10)).padStart(5, '0') : raw;
        return [raw, unpadded, padded];
      })));

      // Fetch structures from vme_staff and blue_collar_employees, with fallback to employee_salary_details
      const { data: vmeStaffList } = await (supabase as any)
        .from("vme_staff")
        .select("*");

      const { data: bcList } = await (supabase as any)
        .from("blue_collar_employees")
        .select("*");

      const { data: structures } = await (supabase as any)
        .from("employee_salary_details")
        .select("*")
        .in("emp_code", allEmpIdVariants)
        .eq("is_active", true);

      // Fetch active loans & latest history for advance deductions
      const { data: activeLoans } = await (supabase as any)
        .from("employee_loans")
        .select("*")
        .in("emp_code", allEmpIdVariants)
        .eq("status", "active");

      const { data: loanHistories } = await (supabase as any)
        .from("employee_loan_history")
        .select("*")
        .in("emp_code", allEmpIdVariants)
        .order("created_at", { ascending: false });

      const startDate = `${parsedYear}-${String(parsedMonth).padStart(2, '0')}-01`;
      const endDayCount = new Date(parsedYear, parsedMonth, 0).getDate();
      const endDate = `${parsedYear}-${String(parsedMonth).padStart(2, '0')}-${String(endDayCount).padStart(2, '0')}`;
      const { data: leaves } = await (supabase as any)
        .from("hr_leave_requests")
        .select("employee_id, days, start_date, end_date, reason, type:hr_leave_types(code)")
        .in("employee_id", allEmpIdVariants)
        .eq("status", "approved")
        .lte("start_date", endDate)
        .gte("end_date", startDate);

      const { data: odRequests } = await (supabase as any)
        .from("hr_od_requests")
        .select("employee_id, od_date, status, purpose")
        .in("employee_id", allEmpIdVariants)
        .eq("status", "approved")
        .gte("od_date", startDate)
        .lte("od_date", endDate);

      let txFetchSuccess = false;
      const txsByEmpAndDay = new Map<string, Map<number, { ins: Date[], outs: Date[] }>>();
      try {
        const txResp = await fetchVendorTransactions({
          startTime: `${startDate} 00:00:00`,
          endTime: `${endDate} 23:59:59`,
          pageSize: 100000,
        });
        if (txResp && Array.isArray(txResp.data)) {
          txFetchSuccess = true;
          const empLookupMap = new Map<string, any>();
          employees.forEach((e: any) => {
            const rawId = String(e.employee_id || e.emp_id || "").toUpperCase().trim();
            if (rawId) {
              empLookupMap.set(rawId, e);
              if (!isNaN(Number(rawId))) {
                empLookupMap.set(String(parseInt(rawId, 10)), e);
                empLookupMap.set(String(parseInt(rawId, 10)).padStart(5, "0"), e);
              }
            }
          });

          txResp.data.forEach((tx: any) => {
            if (tx.punch_time && tx.emp_code) {
              const code = String(tx.emp_code).toUpperCase().trim();
              const emp = empLookupMap.get(code) || {
                sourceTable: categoryFilter === "staff" ? "vme_staff" : "blue_collar_employees",
                isStaff: categoryFilter === "staff",
                location: "Factory",
              };
              const designated = isDesignatedPunchForEmployee(tx, emp);
              if (!designated.isEligible) return;

              const dObj = new Date(tx.punch_time);
              const day = dObj.getDate();
              if (!txsByEmpAndDay.has(code)) {
                txsByEmpAndDay.set(code, new Map());
              }
              const empMap = txsByEmpAndDay.get(code)!;
              if (!empMap.has(day)) {
                empMap.set(day, { ins: [], outs: [] });
              }
              const group = empMap.get(day)!;
              if (designated.state === "0") group.ins.push(dObj);
              else group.outs.push(dObj);
            }
          });
        }
      } catch (err) {
        console.error("Error fetching vendor transactions for bulk initial pay:", err);
      }

      const rowsToUpsert: any[] = [];
      const daysInMonth = new Date(parsedYear, parsedMonth, 0).getDate();
      const loansToProcess: { empId: string; loanId: string; loanAmount: number; advance: number; currentBalance: number; isFreeze?: boolean; skipReason?: string }[] = [];

      for (const empId of empIds) {
        const unpadded = !isNaN(Number(empId)) ? String(parseInt(empId, 10)) : empId;
        const padded = !isNaN(Number(empId)) ? String(parseInt(empId, 10)).padStart(5, '0') : empId;
        const emp = employeeMap[empId] || employeeMap[unpadded] || employeeMap[padded];
        const existingRecord = recordMap[empId] || recordMap[unpadded] || recordMap[padded];

        const staff = (vmeStaffList || []).find((s: any) => {
          const sId = String(s.emp_id || "").trim();
          return sId === empId || sId === unpadded || sId === padded;
        });
        const bc = (bcList || []).find((b: any) => {
          const bId = String(b.emp_id || "").trim();
          return bId === empId || bId === unpadded || bId === padded;
        });
        const struct = (structures || []).find((s: any) => s.emp_code === empId || s.emp_code === unpadded || s.emp_code === padded);

        // Calculate or preserve Paid Days and LOP Days
        let lopDays: number;
        let paidDays: number;

        if (existingRecord?.lop_days !== undefined && existingRecord?.lop_days !== null &&
            existingRecord?.paid_days !== undefined && existingRecord?.paid_days !== null) {
          lopDays = Number(existingRecord.lop_days);
          paidDays = Number(existingRecord.paid_days);
        } else {
          let lopFromLeaves = 0;
          const approvedLeaveDays = new Set<number>();
          const halfDayLeaveDays = new Set<number>();

          const empLeaves = (leaves || []).filter((l: any) => {
            const lCode = String(l.employee_id || "").trim();
            return lCode === empId || lCode === unpadded || lCode === padded;
          });

          empLeaves.forEach((d: any) => {
            const isLop = d.type?.code === "LOP";
            const daysNum = Number(d.days) || 1;
            if (isLop) {
              lopFromLeaves += daysNum;
            }
            if (d.start_date && d.end_date) {
              const sD = new Date(d.start_date).getDate();
              const eD = new Date(d.end_date).getDate();
              for (let i = sD; i <= eD; i++) {
                approvedLeaveDays.add(i);
                if (daysNum === 0.5 || String(d.reason || "").includes("[Half Day]")) {
                  halfDayLeaveDays.add(i);
                }
              }
            }
          });

          const empOD = (odRequests || []).filter((o: any) => {
            const oCode = String(o.employee_id || "").trim();
            return oCode === empId || oCode === unpadded || oCode === padded;
          });

          empOD.forEach((od: any) => {
            if (od.od_date) {
              const dayNum = new Date(od.od_date).getDate();
              approvedLeaveDays.add(dayNum);
              if (String(od.purpose || "").includes("[Half Day]")) {
                halfDayLeaveDays.add(dayNum);
              }
            }
          });

          const targetCodes = [
            String(empId).toUpperCase(),
            String(unpadded).toUpperCase(),
            String(padded).toUpperCase(),
            String(emp?.emp_code || "").toUpperCase(),
            String(emp?.employee_id || "").toUpperCase(),
          ].filter(Boolean);

          let empTxsByDay: Map<number, { ins: Date[], outs: Date[] }> | undefined;
          for (const tc of targetCodes) {
            if (txsByEmpAndDay.has(tc)) {
              empTxsByDay = txsByEmpAndDay.get(tc);
              break;
            }
          }
          if (!empTxsByDay) empTxsByDay = new Map();

          let halfDayLop = 0;
          empTxsByDay.forEach((group, day) => {
            if (approvedLeaveDays.has(day)) return;

            group.ins.sort((a, b) => a.getTime() - b.getTime());
            group.outs.sort((a, b) => a.getTime() - b.getTime());

            const firstIn = group.ins.length > 0 ? group.ins[0] : null;
            const lastOut = group.outs.length > 0 ? group.outs[group.outs.length - 1] : null;

            if (firstIn && lastOut && lastOut > firstIn) {
              const hrs = (lastOut.getTime() - firstIn.getTime()) / (1000 * 60 * 60);
              if (hrs >= 1.0 && hrs < 5.0) {
                halfDayLop += 0.5;
              }
            }
          });

          halfDayLeaveDays.forEach((day) => {
            if (!empTxsByDay!.has(day)) {
              lopFromLeaves += 0.5;
            }
          });

          let absentLop = 0;
          if (txFetchSuccess) {
            for (let day = 1; day <= daysInMonth; day++) {
              if (approvedLeaveDays.has(day)) continue;

              const dateStr = `${parsedYear}-${String(parsedMonth).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
              const dateObj = new Date(parsedYear, parsedMonth - 1, day);

              if (dateObj.getDay() === 0) continue;
              if (holidayMap.has(dateStr)) continue;

              const punchGroup = empTxsByDay!.get(day);
              const hasPunches = punchGroup && (punchGroup.ins.length > 0 || punchGroup.outs.length > 0);

              if (!hasPunches) {
                absentLop += 1.0;
              }
            }
          }

          lopDays = Number((lopFromLeaves + halfDayLop + absentLop).toFixed(1));
          paidDays = Math.max(0, daysInMonth - lopDays);
        }

        const fixedBasic = Number(staff?.basic_salary ?? bc?.basic_salary ?? struct?.basic_salary ?? 0);
        const fixedHRA = Number(staff?.hra ?? bc?.hra ?? struct?.hra ?? 0);
        const fixedMedical = Number(staff?.medical_allowance ?? bc?.medical_allowance ?? struct?.medical_allowance ?? 0);
        const fixedTravel = Number(staff?.travelling_allowance ?? staff?.travel_allowance ?? bc?.travelling_allowance ?? struct?.travel_allowance ?? 0);
        const fixedSpecial = Number(staff?.special_allowance ?? bc?.special_allowance ?? struct?.special_allowance ?? 0);
        const fixedOT = Number(staff?.overtime_rate_per_hour ?? bc?.overtime_rate_per_hour ?? struct?.ot ?? 0);
        const fixedProfTax = Math.abs(Number(staff?.professional_tax ?? bc?.professional_tax ?? struct?.professional_tax ?? 0));
        const fixedEPF = Number(staff?.epf_deduction ?? bc?.epf_deduction ?? struct?.epf_deduction ?? 0);
        const fixedESI = Number(staff?.esi_deduction ?? bc?.esi_deduction ?? struct?.esi_deduction ?? 0);

        // Advance deduction from active loan
        let fixedAdvance = 0;
        const activeLoan = (activeLoans || []).find((l: any) => (l.emp_code === empId || l.emp_code === unpadded || l.emp_code === padded) && !l.is_freeze);

        const hrSkipReq = options?.hrSkipRequests?.[empId] || options?.hrSkipRequests?.[unpadded] || options?.hrSkipRequests?.[padded];
        const isSkipRequestedByHR = !!hrSkipReq?.skip;
        const hrSkipReason = isSkipRequestedByHR ? (hrSkipReq?.reason?.trim() || "Requested by HR") : undefined;

        const accountsDecision = options?.accountsDecisions?.[empId] || options?.accountsDecisions?.[unpadded] || options?.accountsDecisions?.[padded];

        let isSkippedByHR = false;
        if (isAccountsView) {
          if (accountsDecision === "accepted") {
            isSkippedByHR = true;
          } else if (accountsDecision === "rejected") {
            isSkippedByHR = false;
          } else {
            isSkippedByHR = !!(
              (existingRecord?.deductions_snapshot?.is_skipped_loan ||
               existingRecord?.deductions_snapshot?.isSkippingLoan ||
               existingRecord?.deductions_snapshot?.skip_loan_status === "accepted" ||
               (existingRecord?.deductions_snapshot && Number(existingRecord.deductions_snapshot.Advance) === 0 && (existingRecord.deductions_snapshot.skip_loan_reason || existingRecord.deductions_snapshot.skipReason))) &&
              existingRecord?.deductions_snapshot?.skip_loan_status !== "requested" &&
              existingRecord?.deductions_snapshot?.skip_loan_status !== "rejected"
            );
          }
        } else {
          isSkippedByHR = isSkipRequestedByHR;
        }

        const loanDateStr = activeLoan?.date || activeLoan?.created_at;
        const loanDate = loanDateStr ? new Date(loanDateStr) : null;
        const isLoanStarted = !loanDate || (
          parsedYear > loanDate.getFullYear() ||
          (parsedYear === loanDate.getFullYear() && parsedMonth >= (loanDate.getMonth() + 1))
        );

        if (activeLoan && isLoanStarted && !isSkippedByHR) {
          const loanHist = (loanHistories || []).filter((h: any) => h.loan_id === activeLoan.id);
          const maxLoanAmt = Number(activeLoan.loan_amount || 0);
          const rawDeducted = loanHist.reduce((s: number, h: any) => s + (h.is_freeze ? 0 : Number(h.deduction_amount || 0)), 0);
          const totalDeducted = Math.min(maxLoanAmt, Math.max(0, rawDeducted));
          const balance = Math.max(0, maxLoanAmt - totalDeducted);
          const monthlyEMI = Number(activeLoan.deduction_amount ?? 0);
          if (balance > 0) {
            fixedAdvance = Math.min(monthlyEMI, balance);
            loansToProcess.push({
              empId,
              loanId: activeLoan.id,
              loanAmount: maxLoanAmt,
              advance: existingRecord && accountsDecision !== "rejected" ? Number(existingRecord.deductions_snapshot?.Advance ?? fixedAdvance) : fixedAdvance,
              currentBalance: balance,
            });
          }
        } else if (activeLoan && isLoanStarted && isSkippedByHR) {
          const loanHist = (loanHistories || []).filter((h: any) => h.loan_id === activeLoan.id);
          const maxLoanAmt = Number(activeLoan.loan_amount || 0);
          const rawDeducted = loanHist.reduce((s: number, h: any) => s + (h.is_freeze ? 0 : Number(h.deduction_amount || 0)), 0);
          const totalDeducted = Math.min(maxLoanAmt, Math.max(0, rawDeducted));
          const balance = Math.max(0, maxLoanAmt - totalDeducted);
          loansToProcess.push({
            empId,
            loanId: activeLoan.id,
            loanAmount: maxLoanAmt,
            advance: 0,
            currentBalance: balance,
            isFreeze: true,
            skipReason: existingRecord?.deductions_snapshot?.skip_loan_reason || existingRecord?.deductions_snapshot?.skipReason || hrSkipReason || "Skipped by HR",
          });
        }

        // If existing record is already recorded by HR, preserve all HR entered amounts, paid_days, and LOP days!
        if (existingRecord && isAccountsView) {
          let updatedDeductions = { ...(existingRecord.deductions_snapshot || {}) };
          let updatedOtherDeductions = Number(existingRecord.other_deductions || 0);
          let updatedNetSalary = Number(existingRecord.net_salary || 0);

          const stdEMI = Number(activeLoan?.deduction_amount || 0);

          if (accountsDecision === "accepted") {
            const currentAdvance = Number(updatedDeductions.Advance || 0);
            updatedDeductions.skip_loan_status = "accepted";
            updatedDeductions.is_skipped_loan = true;
            updatedDeductions.Advance = 0;
            if (currentAdvance > 0) {
              updatedOtherDeductions = Math.max(0, updatedOtherDeductions - currentAdvance);
              updatedNetSalary = updatedNetSalary + currentAdvance;
            }
          } else if (accountsDecision === "rejected") {
            const currentAdvance = Number(updatedDeductions.Advance || 0);
            updatedDeductions.skip_loan_status = "rejected";
            updatedDeductions.is_skipped_loan = false;
            if (currentAdvance === 0 && stdEMI > 0) {
              updatedDeductions.Advance = stdEMI;
              updatedOtherDeductions = updatedOtherDeductions + stdEMI;
              updatedNetSalary = Math.max(0, updatedNetSalary - stdEMI);
            }
          }

          rowsToUpsert.push({
            ...existingRecord,
            status: "PAID",
            deductions_snapshot: updatedDeductions,
            other_deductions: updatedOtherDeductions,
            net_salary: updatedNetSalary,
            paid_by: userData?.user?.id ?? null,
            paid_at: new Date().toISOString(),
          });
          continue;
        }

        const fixedGross = fixedBasic + fixedHRA + fixedMedical + fixedTravel + fixedSpecial;

        const totalDays = paidDays + lopDays;
        const ratio = totalDays > 0 ? paidDays / totalDays : 1;

        const isStaff = (emp?.category ?? categoryFilter) === "staff";
        const existingEarnSnap = existingRecord?.earnings_snapshot || {};
        const existingDedSnap = existingRecord?.deductions_snapshot || {};

        const pli = isStaff ? Number(existingEarnSnap["PLI_fixed"] ?? existingEarnSnap["PLI"] ?? existingEarnSnap["pli"] ?? 0) : 0;
        const actualPLI = pli; // PLI is a fixed entered amount and does not re-prorate

        const others = Number(existingDedSnap["Others"] ?? existingDedSnap["Other"] ?? 0);
        const it = Number(existingDedSnap["IT"] ?? existingDedSnap["Income Tax"] ?? 0);

        const actualBasic   = Math.round(fixedBasic * ratio);
        const actualHRA     = Math.round(fixedHRA * ratio);
        const actualMedical = Math.round(fixedMedical * ratio);
        const actualTravel  = Math.round(fixedTravel * ratio);
        const actualOT      = Math.round(fixedOT * ratio);
        const actualGross   = Math.round(fixedGross * ratio);
        const actualSpecial = Math.max(0, actualGross - actualBasic - actualHRA - actualMedical - actualTravel);
        
        const actualProfTax = fixedProfTax;
        const actualEPF     = fixedEPF;
        const actualESI     = fixedESI;
        const actualAdvance = fixedAdvance;

        const totalEarnings = actualGross + (isStaff ? actualPLI : actualOT);
        const totalDeductions = actualProfTax + actualEPF + actualESI + actualAdvance + others + it;
        const netSalary = Math.max(0, totalEarnings - totalDeductions);

        const earningsSnap = {
          "Basic Salary": actualBasic,
          HRA: actualHRA,
          "Medical Allowance": actualMedical,
          "Travelling Allowance": actualTravel,
          "Special Allowance": actualSpecial,
          ...(isStaff ? { "PLI": actualPLI, "PLI_fixed": pli } : { "OT Allowance": actualOT }),
        };
        const deductionsSnap = {
          "Professional Tax": actualProfTax,
          EPF: actualEPF,
          ESI: actualESI,
          Advance: actualAdvance,
          Others: others,
          IT: it,
          is_skipped_loan: isAccountsView ? isSkippedByHR : false,
          skip_loan_status: isAccountsView
            ? (accountsDecision || existingRecord?.deductions_snapshot?.skip_loan_status)
            : (isSkipRequestedByHR ? "requested" : undefined),
          skip_loan_reason: isAccountsView
            ? (existingRecord?.deductions_snapshot?.skip_loan_reason)
            : hrSkipReason,
        };

        const existingNotes = recordMap[empId]?.notes ?? "";
        const targetStatus = isAccountsView ? "PAID" : "PENDING";

        rowsToUpsert.push({
          employee_id:       empId,
          month:             parsedMonth,
          year:              parsedYear,
          paid_days:         paidDays,
          lop_days:          lopDays,
          gross_salary:      totalEarnings,
          basic:             actualBasic,
          hra:               actualHRA,
          pf_amount:         actualEPF,
          tax_amount:        actualProfTax,
          leave_deduction:   0,
          other_deductions:  actualESI + actualAdvance + others + it,
          net_salary:        netSalary,
          status:            targetStatus,
          employee_type:     emp?.category ?? categoryFilter ?? "staff",
          notes:             existingNotes,
          earnings_snapshot:   earningsSnap,
          deductions_snapshot: deductionsSnap,
          paid_by:           isAccountsView ? (userData?.user?.id ?? null) : null,
          paid_at:           isAccountsView ? new Date().toISOString() : null,
        });
      }

      if (rowsToUpsert.length === 0) return 0;
      const { error } = await (supabase as any).from("salary_records").upsert(rowsToUpsert, { onConflict: "employee_id,month,year" });
      if (error) throw error;

      // In accounts view, apply loan deduction records
      if (isAccountsView && loansToProcess.length > 0) {
        for (const lp of loansToProcess) {
          const newBalance = Math.max(0, lp.currentBalance - lp.advance);
          const { error: histErr } = await (supabase as any).from("employee_loan_history").insert({
            emp_code: lp.empId,
            loan_id: lp.loanId,
            loan_amount: lp.loanAmount,
            deduction_amount: lp.advance,
            repaid_amount: lp.advance,
            balance: newBalance,
            month: parsedMonth,
            year: parsedYear,
            date: new Date().toISOString().split('T')[0],
            reason: lp.isFreeze
              ? (lp.skipReason ? `Skipped EMI for ${MONTHS[parsedMonth - 1]} ${parsedYear} - ${lp.skipReason}` : `Skipped EMI for ${MONTHS[parsedMonth - 1]} ${parsedYear}`)
              : `Monthly EMI deduction for ${MONTHS[parsedMonth - 1]} ${parsedYear}`,
            notes: lp.isFreeze
              ? (lp.skipReason ? `Skipped EMI for ${MONTHS[parsedMonth - 1]} ${parsedYear} - ${lp.skipReason}` : `Skipped EMI for ${MONTHS[parsedMonth - 1]} ${parsedYear}`)
              : `Monthly EMI deduction for ${MONTHS[parsedMonth - 1]} ${parsedYear}`,
            is_freeze: !!lp.isFreeze,
          });
          if (histErr) throw histErr;

          if (!lp.isFreeze && newBalance <= 0) {
            await (supabase as any).from("employee_loans").update({ status: "completed" }).eq("id", lp.loanId);

            // Auto-promote next waiting loan to active
            const { data: nextWaiting } = await (supabase as any)
              .from("employee_loans")
              .select("id")
              .eq("emp_code", lp.empId)
              .eq("status", "waiting")
              .order("created_at", { ascending: true })
              .limit(1)
              .maybeSingle();

            if (nextWaiting?.id) {
              await (supabase as any).from("employee_loans").update({ status: "active" }).eq("id", nextWaiting.id);
            }
          }
        }
      }

      await (supabase as any).from("hr_payroll_audit_logs").insert({
        entity_type: categoryFilter,
        entity_id: `${categoryFilter}_bulk_${parsedMonth}_${parsedYear}`,
        action: isAccountsView ? "MARK_PAID_BULK" : "INITIAL_PAY_BULK",
        new_value: isAccountsView 
          ? `${rowsToUpsert.length} records marked PAID for ${parsedMonth}/${parsedYear}`
          : `${rowsToUpsert.length} records submitted as PENDING to Accounts for ${parsedMonth}/${parsedYear}`,
        performed_by: userData?.user?.id || null,
        remarks: isAccountsView ? "Bulk Mark As Paid by Accounts" : "Bulk Initial Pay by HR",
      });

      return rowsToUpsert.length;
    },
    onSuccess: (count) => {
      if (isAccountsView) {
        toast.success(`Successfully marked ${count} employees as PAID!`);
      } else {
        toast.success(`Initial Pay processed for ${count} employees and sent to Accounts (Pending Approval)!`);
      }
      setSelectedIds(new Set());
      setBulkInitialPayModalOpen(false);
      setBulkMarkPaidModalOpen(false);
      queryClient.invalidateQueries({ queryKey: ["salary_records"] });
      queryClient.invalidateQueries({ queryKey: ["salary_records_history"] });
      queryClient.invalidateQueries({ queryKey: ["hr_payroll_audit_logs"] });
      queryClient.invalidateQueries({ queryKey: ["active_loan_info"] });
      queryClient.invalidateQueries({ queryKey: ["latest_loan"] });
      queryClient.invalidateQueries({ queryKey: ["loan_master_all_loans"] });
      queryClient.invalidateQueries({ queryKey: ["loan_master_all_histories"] });
      queryClient.invalidateQueries({ queryKey: ["loan_history_details"] });
      queryClient.invalidateQueries({ queryKey: ["all_active_loans_payroll"] });
      queryClient.invalidateQueries({ queryKey: ["active_loan"] });
    },
    onError: (err: any) => {
      toast.error(err.message || "Failed to process initial pay");
      setBulkInitialPayModalOpen(false);
      setBulkMarkPaidModalOpen(false);
    },
  });

  // Revoke Salary Record (Single)
  const revokeMutation = useMutation({
    mutationFn: async (target: { empId: string; recordId?: string; empCode?: string; record?: any }) => {
      const rawEmpId = String(target.empId || "").trim();
      const unpadded = !isNaN(Number(rawEmpId)) ? String(parseInt(rawEmpId, 10)) : rawEmpId;
      const padded = !isNaN(Number(rawEmpId)) ? String(parseInt(rawEmpId, 10)).padStart(5, '0') : rawEmpId;
      const empCode = String(target.empCode || rawEmpId).trim();
      const codeUnpadded = !isNaN(Number(empCode)) ? String(parseInt(empCode, 10)) : empCode;
      const codePadded = !isNaN(Number(empCode)) ? String(parseInt(empCode, 10)).padStart(5, '0') : empCode;

      // 1. Find the exact salary record
      let salaryRecord = target.record;
      if (!salaryRecord && target.recordId) {
        const { data } = await (supabase as any)
          .from("salary_records")
          .select("*")
          .eq("id", target.recordId)
          .maybeSingle();
        salaryRecord = data;
      }
      if (!salaryRecord) {
        const { data } = await (supabase as any)
          .from("salary_records")
          .select("*")
          .or(`employee_id.eq.${rawEmpId},employee_id.eq.${unpadded},employee_id.eq.${padded},employee_id.eq.${empCode},employee_id.eq.${codeUnpadded},employee_id.eq.${codePadded}`)
          .eq("month", parsedMonth)
          .eq("year", parsedYear)
          .limit(1)
          .maybeSingle();
        salaryRecord = data;
      }

      const isPaidRecord = salaryRecord?.status === "PAID";

      if (isAccountsView || isPaidRecord) {
        // Revert status from PAID to PENDING (for Accounts View OR PAID status in HR View)
        // If there was a skip loan request from HR, revert skip_loan_status back to "requested" and restore Advance EMI
        const hasSkipRequest = !!(
          salaryRecord?.deductions_snapshot?.skip_loan_reason ||
          salaryRecord?.deductions_snapshot?.skip_loan_status === "accepted" ||
          salaryRecord?.deductions_snapshot?.skip_loan_status === "rejected" ||
          salaryRecord?.deductions_snapshot?.skip_loan_status === "requested"
        );

        let revPaidDays: number | null = null;
        let revLopDays: number | null = null;
        try {
          const breakdown = await fetchAttendanceBreakdownSummary({
            employee: { emp_code: empCode || rawEmpId, id: rawEmpId },
            month: parsedMonth,
            year: parsedYear,
          });
          revPaidDays = breakdown.summary.netPaidDays;
          revLopDays = breakdown.summary.totalLopDays;
        } catch (e) {
          console.error("Failed to fetch attendance breakdown on revoke:", e);
        }

        const updatePayload: Record<string, any> = {
          status: "PENDING",
          paid_by: null,
          paid_at: null,
          paid_days: revPaidDays,
          lop_days: revLopDays,
        };

        if (hasSkipRequest && salaryRecord?.deductions_snapshot) {
          const wasAccepted = salaryRecord.deductions_snapshot.skip_loan_status === "accepted" || salaryRecord.deductions_snapshot.is_skipped_loan === true;

          const { data: actLoan } = await (supabase as any)
            .from("employee_loans")
            .select("deduction_amount")
            .or(`emp_code.eq.${rawEmpId},emp_code.eq.${unpadded},emp_code.eq.${padded},emp_code.eq.${empCode},emp_code.eq.${codeUnpadded},emp_code.eq.${codePadded}`)
            .eq("status", "active")
            .order("date", { ascending: true })
            .limit(1)
            .maybeSingle();

          const stdEMI = Number(actLoan?.deduction_amount || 0);

          const updatedDeductions = {
            ...salaryRecord.deductions_snapshot,
            skip_loan_status: "requested",
            is_skipped_loan: false,
            Advance: stdEMI > 0 ? stdEMI : (salaryRecord.deductions_snapshot.Advance || 0),
          };

          updatePayload.deductions_snapshot = updatedDeductions;

          if (wasAccepted && stdEMI > 0) {
            updatePayload.other_deductions = Number(salaryRecord.other_deductions || 0) + stdEMI;
            updatePayload.net_salary = Math.max(0, Number(salaryRecord.net_salary || 0) - stdEMI);
          }
        }

        if (salaryRecord?.id) {
          const { error } = await (supabase as any)
            .from("salary_records")
            .update(updatePayload)
            .eq("id", salaryRecord.id);
          if (error) throw error;
        } else {
          const { error } = await (supabase as any)
            .from("salary_records")
            .update(updatePayload)
            .or(`employee_id.eq.${rawEmpId},employee_id.eq.${unpadded},employee_id.eq.${padded},employee_id.eq.${empCode}`)
            .eq("month", parsedMonth)
            .eq("year", parsedYear);
          if (error) throw error;
        }
      } else {
        // In HR: Delete the salary record completely ONLY if it was PENDING
        if (salaryRecord?.id) {
          const { error } = await (supabase as any)
            .from("salary_records")
            .delete()
            .eq("id", salaryRecord.id);
          if (error) throw error;
        } else {
          const { error } = await (supabase as any)
            .from("salary_records")
            .delete()
            .or(`employee_id.eq.${rawEmpId},employee_id.eq.${unpadded},employee_id.eq.${padded},employee_id.eq.${empCode}`)
            .eq("month", parsedMonth)
            .eq("year", parsedYear);
          if (error) throw error;
        }
      }

      // Reverse loan deduction ONLY if this record was actually PAID and had an Advance deduction
      const advanceDeduction = Number(salaryRecord?.deductions_snapshot?.Advance || 0);

      if (isPaidRecord && advanceDeduction > 0) {
        const { data: deductionHist } = await (supabase as any)
          .from("employee_loan_history")
          .select("id, loan_id, deduction_amount, emp_code")
          .or(`emp_code.eq.${rawEmpId},emp_code.eq.${unpadded},emp_code.eq.${padded},emp_code.eq.${empCode},emp_code.eq.${codeUnpadded},emp_code.eq.${codePadded}`)
          .gt("deduction_amount", 0)
          .or(`month.eq.${parsedMonth},reason.ilike.%${MONTHS[parsedMonth - 1]} ${parsedYear}%`)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();

        const targetLoanId = deductionHist?.loan_id;
        let targetLoan = null;

        if (targetLoanId) {
          const { data: lRes } = await (supabase as any)
            .from("employee_loans")
            .select("id, loan_amount, status, emp_code")
            .eq("id", targetLoanId)
            .maybeSingle();
          targetLoan = lRes;
        } else {
          const { data: latestL } = await (supabase as any)
            .from("employee_loans")
            .select("id, loan_amount, status, emp_code")
            .or(`emp_code.eq.${rawEmpId},emp_code.eq.${unpadded},emp_code.eq.${padded},emp_code.eq.${empCode},emp_code.eq.${codeUnpadded},emp_code.eq.${codePadded}`)
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle();
          targetLoan = latestL;
        }

        if (targetLoan) {
          const targetEmpCode = targetLoan.emp_code || deductionHist?.emp_code || empCode || rawEmpId;
          const { data: latestHist } = await (supabase as any)
            .from("employee_loan_history")
            .select("balance")
            .eq("loan_id", targetLoan.id)
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle();

          const maxLoanAmount = Number(targetLoan.loan_amount || 0);
          const currentBalance = latestHist ? Number(latestHist.balance || 0) : maxLoanAmount;

          if (currentBalance < maxLoanAmount) {
            const newBalance = Math.min(maxLoanAmount, currentBalance + advanceDeduction);

            const { error: revHistErr } = await (supabase as any).from("employee_loan_history").insert({
              emp_code: targetEmpCode,
              date: new Date().toISOString().split('T')[0],
              loan_amount: targetLoan.loan_amount,
              deduction_amount: -advanceDeduction, 
              balance: newBalance,
              month: parsedMonth,
              year: parsedYear,
              is_freeze: false,
              reason: `Salary Revoked for ${MONTHS[parsedMonth - 1]} ${parsedYear} - Loan Reverted`,
              loan_id: targetLoan.id
            });
            if (revHistErr) throw revHistErr;
            
            if (targetLoan.status === "completed") {
              await (supabase as any).from("employee_loans").update({ status: 'active' }).eq("id", targetLoan.id);
              await (supabase as any)
                .from("employee_loans")
                .update({ status: 'waiting' })
                .eq("emp_code", targetEmpCode)
                .neq("id", targetLoan.id)
                .eq("status", "active");
            }
          }
        }
      }

      if (isPaidRecord) {
        // Also remove any freeze/skip EMI entry created for this month and year if payment is revoked
        await (supabase as any)
          .from("employee_loan_history")
          .delete()
          .or(`emp_code.eq.${rawEmpId},emp_code.eq.${unpadded},emp_code.eq.${padded},emp_code.eq.${empCode},emp_code.eq.${codeUnpadded},emp_code.eq.${codePadded}`)
          .eq("is_freeze", true)
          .eq("month", parsedMonth)
          .eq("year", parsedYear);
      }
      
      const { data: userData } = await supabase.auth.getUser();
      await (supabase as any).from("hr_payroll_audit_logs").insert({
        entity_type: categoryFilter,
        entity_id: String(rawEmpId || empCode || "N/A"),
        action: (isAccountsView || isPaidRecord) ? "REVOKE_PAYMENT_TO_PENDING" : "REVOKE_PAY",
        new_value: (isAccountsView || isPaidRecord) ? `Payment revoked and reverted to Mark As Paid (PENDING) for ${rawEmpId} (${parsedMonth}/${parsedYear})` : `Salary record revoked for ${rawEmpId} (${parsedMonth}/${parsedYear})`,
        performed_by: userData?.user?.id || null,
        remarks: isAccountsView ? "Accounts initiated revoke to Mark As Paid" : (isPaidRecord ? "HR initiated revoke of PAID payment to PENDING" : "User initiated revoke"),
      });
    },
    onSuccess: () => {
      toast.success((isAccountsView || revokeConfirmData?.record?.status === "PAID") ? "Payment revoked and reverted back to Mark As Paid (PENDING)" : "Salary record revoked");
      setRevokeConfirmData(null);
      queryClient.invalidateQueries({ queryKey: ["salary_records"] });
      queryClient.invalidateQueries({ queryKey: ["salary_records_history"] });
      queryClient.invalidateQueries({ queryKey: ["hr_payroll_audit_logs"] });
      queryClient.invalidateQueries({ queryKey: ["active_loan_info"] });
      queryClient.invalidateQueries({ queryKey: ["latest_loan"] });
      queryClient.invalidateQueries({ queryKey: ["active_loan"] });
      queryClient.invalidateQueries({ queryKey: ["loan_master_all_loans"] });
      queryClient.invalidateQueries({ queryKey: ["loan_master_all_histories"] });
      queryClient.invalidateQueries({ queryKey: ["loan_history_details"] });
    },
    onError: (err: any) => {
      toast.error(err.message || "Failed to revoke salary record");
      setRevokeConfirmData(null);
    },
  });

  // Bulk Revoke Salary Records
  const bulkRevokeMutation = useMutation({
    mutationFn: async () => {
      const selectedArr = Array.from(selectedIds);
      const recordsToRevoke: any[] = [];
      const recordDbIds: string[] = [];

      selectedArr.forEach((id) => {
        const rawId = String(id).trim();
        const unpadded = !isNaN(Number(rawId)) ? String(parseInt(rawId, 10)) : rawId;
        const padded = !isNaN(Number(rawId)) ? String(parseInt(rawId, 10)).padStart(5, '0') : rawId;
        const rec = recordMap[rawId] || recordMap[unpadded] || recordMap[padded] || recordMap[id];
        if (rec) {
          recordsToRevoke.push(rec);
          if (rec.id && !recordDbIds.includes(rec.id)) {
            recordDbIds.push(rec.id);
          }
        }
      });

      if (recordsToRevoke.length === 0) throw new Error("No existing salary records found to revoke.");

      // In Accounts, or for any PAID records in HR: Bulk revert status to PENDING
      const recordsToRevertToPending = recordsToRevoke.filter((r) => isAccountsView || r.status === "PAID");
      const recordsToDelete = recordsToRevoke.filter((r) => !isAccountsView && r.status !== "PAID");

      for (const rec of recordsToRevertToPending) {
        const rawEmpId = String(rec.employee_id || "").trim();
        const unpadded = !isNaN(Number(rawEmpId)) ? String(parseInt(rawEmpId, 10)) : rawEmpId;
        const padded = !isNaN(Number(rawEmpId)) ? String(parseInt(rawEmpId, 10)).padStart(5, '0') : rawEmpId;

        const hasSkipRequest = !!(
          rec?.deductions_snapshot?.skip_loan_reason ||
          rec?.deductions_snapshot?.skip_loan_status === "accepted" ||
          rec?.deductions_snapshot?.skip_loan_status === "rejected" ||
          rec?.deductions_snapshot?.skip_loan_status === "requested"
        );

        let revPaidDays: number | null = null;
        let revLopDays: number | null = null;
        try {
          const breakdown = await fetchAttendanceBreakdownSummary({
            employee: { emp_code: rec.employee_id, id: rec.employee_id },
            month: parsedMonth,
            year: parsedYear,
          });
          revPaidDays = breakdown.summary.netPaidDays;
          revLopDays = breakdown.summary.totalLopDays;
        } catch (e) {
          console.error("Failed to fetch attendance breakdown on bulk revoke:", e);
        }

        const updatePayload: Record<string, any> = {
          status: "PENDING",
          paid_by: null,
          paid_at: null,
          paid_days: revPaidDays,
          lop_days: revLopDays,
        };

        if (hasSkipRequest && rec?.deductions_snapshot) {
          const wasAccepted = rec.deductions_snapshot.skip_loan_status === "accepted" || rec.deductions_snapshot.is_skipped_loan === true;

          const { data: actLoan } = await (supabase as any)
            .from("employee_loans")
            .select("deduction_amount")
            .or(`emp_code.eq.${rawEmpId},emp_code.eq.${unpadded},emp_code.eq.${padded}`)
            .eq("status", "active")
            .order("date", { ascending: true })
            .limit(1)
            .maybeSingle();

          const stdEMI = Number(actLoan?.deduction_amount || 0);

          const updatedDeductions = {
            ...rec.deductions_snapshot,
            skip_loan_status: "requested",
            is_skipped_loan: false,
            Advance: stdEMI > 0 ? stdEMI : (rec.deductions_snapshot.Advance || 0),
          };

          updatePayload.deductions_snapshot = updatedDeductions;

          if (wasAccepted && stdEMI > 0) {
            updatePayload.other_deductions = Number(rec.other_deductions || 0) + stdEMI;
            updatePayload.net_salary = Math.max(0, Number(rec.net_salary || 0) - stdEMI);
          }
        }

        if (rec.id) {
          await (supabase as any)
            .from("salary_records")
            .update(updatePayload)
            .eq("id", rec.id);
        }
      }

      if (recordsToDelete.length > 0) {
        const deleteDbIds = recordsToDelete.map((r) => r.id).filter(Boolean);
        if (deleteDbIds.length > 0) {
          const { error } = await (supabase as any)
            .from("salary_records")
            .delete()
            .in("id", deleteDbIds);
          if (error) throw error;
        }
      }

      // Revert advance deductions for revoked records ONLY if they were marked PAID
      for (const rec of recordsToRevoke) {
        const rawEmpId = String(rec.employee_id || "").trim();
        const unpadded = !isNaN(Number(rawEmpId)) ? String(parseInt(rawEmpId, 10)) : rawEmpId;
        const padded = !isNaN(Number(rawEmpId)) ? String(parseInt(rawEmpId, 10)).padStart(5, '0') : rawEmpId;
        const isPaidRecord = rec.status === "PAID";
        const advanceDeduction = Number(rec?.deductions_snapshot?.Advance || 0);

        if (isPaidRecord && advanceDeduction > 0) {
          const { data: deductionHist } = await (supabase as any)
            .from("employee_loan_history")
            .select("id, loan_id, deduction_amount, emp_code")
            .or(`emp_code.eq.${rawEmpId},emp_code.eq.${unpadded},emp_code.eq.${padded}`)
            .gt("deduction_amount", 0)
            .or(`month.eq.${parsedMonth},reason.ilike.%${MONTHS[parsedMonth - 1]} ${parsedYear}%`)
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle();

          const targetLoanId = deductionHist?.loan_id;
          let targetLoan = null;

          if (targetLoanId) {
            const { data: lRes } = await (supabase as any)
              .from("employee_loans")
              .select("id, loan_amount, status, emp_code")
              .eq("id", targetLoanId)
              .maybeSingle();
            targetLoan = lRes;
          } else {
            const { data: latestL } = await (supabase as any)
              .from("employee_loans")
              .select("id, loan_amount, status, emp_code")
              .or(`emp_code.eq.${rawEmpId},emp_code.eq.${unpadded},emp_code.eq.${padded}`)
              .order("created_at", { ascending: false })
              .limit(1)
              .maybeSingle();
            targetLoan = latestL;
          }

          if (targetLoan) {
            const targetEmpCode = targetLoan.emp_code || deductionHist?.emp_code || rawEmpId;
            const { data: latestHist } = await (supabase as any)
              .from("employee_loan_history")
              .select("balance")
              .eq("loan_id", targetLoan.id)
              .order("created_at", { ascending: false })
              .limit(1)
              .maybeSingle();

            const maxLoanAmount = Number(targetLoan.loan_amount || 0);
            const currentBalance = latestHist ? Number(latestHist.balance || 0) : maxLoanAmount;

            if (currentBalance < maxLoanAmount) {
              const newBalance = Math.min(maxLoanAmount, currentBalance + advanceDeduction);

              const { error: bulkRevHistErr } = await (supabase as any).from("employee_loan_history").insert({
                emp_code: targetEmpCode,
                date: new Date().toISOString().split('T')[0],
                loan_amount: targetLoan.loan_amount,
                deduction_amount: -advanceDeduction,
                balance: newBalance,
                month: parsedMonth,
                year: parsedYear,
                is_freeze: false,
                reason: `Bulk Salary Revoked for ${MONTHS[parsedMonth - 1]} ${parsedYear} - Loan Reverted`,
                loan_id: targetLoan.id
              });
              if (bulkRevHistErr) throw bulkRevHistErr;

              if (targetLoan.status === "completed") {
                await (supabase as any).from("employee_loans").update({ status: 'active' }).eq("id", targetLoan.id);
                await (supabase as any)
                  .from("employee_loans")
                  .update({ status: 'waiting' })
                  .eq("emp_code", targetEmpCode)
                  .neq("id", targetLoan.id)
                  .eq("status", "active");
              }
            }
          }
        }

        if (isPaidRecord) {
          // Clean up any freeze record if loan EMI was skipped
          await (supabase as any)
            .from("employee_loan_history")
            .delete()
            .or(`emp_code.eq.${rawEmpId},emp_code.eq.${unpadded},emp_code.eq.${padded}`)
            .eq("is_freeze", true)
            .eq("month", parsedMonth)
            .eq("year", parsedYear);
        }
      }

      const isBulkRevert = isAccountsView || (recordsToRevertToPending.length > 0);
      const { data: userData } = await supabase.auth.getUser();
      await (supabase as any).from("hr_payroll_audit_logs").insert({
        entity_type: categoryFilter,
        entity_id: `${categoryFilter}_bulk_revoke_${parsedMonth}_${parsedYear}`,
        action: isBulkRevert ? "REVOKE_PAYMENT_BULK_TO_PENDING" : "REVOKE_PAY_BULK",
        new_value: isBulkRevert ? `${recordsToRevoke.length} payments revoked back to Mark As Paid (PENDING) for ${parsedMonth}/${parsedYear}` : `${recordsToRevoke.length} salary records revoked for ${parsedMonth}/${parsedYear}`,
        performed_by: userData?.user?.id || null,
        remarks: isAccountsView ? "Accounts initiated bulk revoke to Mark As Paid" : (recordsToRevertToPending.length > 0 ? "HR initiated bulk revoke of PAID payments to PENDING" : "User initiated bulk revoke"),
      });

      return { total: recordsToRevoke.length, revertedToPending: recordsToRevertToPending.length };
    },
    onSuccess: (res: any) => {
      const isBulkRevert = isAccountsView || (res?.revertedToPending > 0);
      toast.success(isBulkRevert ? `Successfully reverted payment for ${res?.total || 0} employee(s) back to Mark As Paid (PENDING)!` : `Successfully revoked salary records for ${res?.total || 0} employees!`);
      setSelectedIds(new Set());
      setBulkRevokeModalOpen(false);
      queryClient.invalidateQueries({ queryKey: ["salary_records"] });
      queryClient.invalidateQueries({ queryKey: ["salary_records_history"] });
      queryClient.invalidateQueries({ queryKey: ["hr_payroll_audit_logs"] });
      queryClient.invalidateQueries({ queryKey: ["active_loan_info"] });
      queryClient.invalidateQueries({ queryKey: ["latest_loan"] });
      queryClient.invalidateQueries({ queryKey: ["active_loan"] });
      queryClient.invalidateQueries({ queryKey: ["loan_master_all_loans"] });
      queryClient.invalidateQueries({ queryKey: ["loan_master_all_histories"] });
      queryClient.invalidateQueries({ queryKey: ["loan_history_details"] });
    },
    onError: (err: any) => {
      toast.error(err.message || "Failed to revoke salary records");
      setBulkRevokeModalOpen(false);
    },
  });

  const buildPayrollExportRows = async (): Promise<PayrollExportRow[]> => {
    const isStaff = categoryFilter === "staff";
    const daysInMonth = new Date(parsedYear, parsedMonth, 0).getDate();

    const getEmpVariants = (raw: any) => {
      const code = String(raw || "").trim();
      const unpadded = code && !isNaN(Number(code)) ? String(parseInt(code, 10)) : code;
      const padded = code && !isNaN(Number(code)) ? String(parseInt(code, 10)).padStart(5, "0") : code;
      return Array.from(new Set([code, unpadded, padded, code.toUpperCase(), unpadded.toUpperCase(), padded.toUpperCase()])).filter(Boolean);
    };

    const groupByEmp = (items: any[], keyField: string) => {
      const map = new Map<string, any[]>();
      for (const item of items) {
        const variants = getEmpVariants(item?.[keyField]);
        for (const v of variants) {
          let arr = map.get(v);
          if (!arr) {
            arr = [];
            map.set(v, arr);
          }
          arr.push(item);
        }
      }
      return map;
    };

    const getForEmp = (map: Map<string, any[]>, rawId: string) => {
      const variants = getEmpVariants(rawId);
      const seen = new Set<any>();
      const out: any[] = [];
      for (const v of variants) {
        const list = map.get(v);
        if (!list) continue;
        for (const item of list) {
          if (!seen.has(item)) {
            seen.add(item);
            out.push(item);
          }
        }
      }
      return out;
    };

    // Fetch ALL biometric transactions for the month in ONE single request (instead of 1 per employee)
    // and reuse already-loaded monthLeavesData (leaves, ODs, hr_attendance_overrides).
    const allMonthTxResp = await fetchVendorTransactions({
      startTime: `${monthStartIso} 00:00:00`,
      endTime: `${monthEndIso} 23:59:59`,
      pageSize: 10000,
    }).catch((err) => {
      console.warn("Bulk biometric fetch failed during payroll export, falling back:", err);
      return { data: [] };
    });

    const leavesByEmp = groupByEmp(monthLeavesData?.leaves || [], "employee_id");
    const odsByEmp = groupByEmp(monthLeavesData?.ods || [], "employee_id");
    const overridesByEmp = groupByEmp(monthLeavesData?.overrides || [], "employee_id");
    const txsByEmp = groupByEmp(allMonthTxResp?.data || [], "emp_code");

    const liveSummaryMap = new Map<
      string,
      { netPaidDays: number; totalLopDays: number; clDays: number; slDays: number; elDays: number; coDays: number; hdDays: number; odDays: number }
    >();

    // Runs purely in memory — takes < 5ms for all employees with zero extra network calls
    await Promise.all(
      tableEmployees.map(async (emp: any) => {
        const rawId = String(emp.id || emp.employee_id || emp.emp_code || "").trim();
        const unpadded = !isNaN(Number(rawId)) ? String(parseInt(rawId, 10)) : rawId;
        const padded = !isNaN(Number(rawId)) ? String(parseInt(rawId, 10)).padStart(5, "0") : rawId;
        const rec = recordMap[rawId] || recordMap[unpadded] || recordMap[padded] || recordMap[emp.id];
        const isLockedPaid = String(rec?.status || "").toUpperCase() === "PAID";
        if (isLockedPaid) return;
        try {
          const res = await fetchAttendanceBreakdownSummary({
            employee: emp,
            month: parsedMonth,
            year: parsedYear,
            companyHolidays,
            prefetchedData: {
              leaves: getForEmp(leavesByEmp, rawId),
              ods: getForEmp(odsByEmp, rawId),
              overrides: getForEmp(overridesByEmp, rawId),
              transactions: getForEmp(txsByEmp, rawId),
            },
          });
          liveSummaryMap.set(rawId, {
            netPaidDays: res.summary.netPaidDays,
            totalLopDays: res.summary.totalLopDays,
            clDays: res.summary.clDays,
            slDays: res.summary.slDays,
            elDays: res.summary.elDays,
            coDays: res.summary.coDays,
            hdDays: res.summary.hdDays,
            odDays: res.summary.odDays,
          });
        } catch (err) {
          console.warn("Live breakdown fallback for export:", rawId, err);
        }
      })
    );

    return tableEmployees.map((emp: any, i: number) => {
      const rawId = String(emp.id || emp.employee_id || emp.emp_code || "").trim();
      const unpadded = !isNaN(Number(rawId)) ? String(parseInt(rawId, 10)) : rawId;
      const padded = !isNaN(Number(rawId)) ? String(parseInt(rawId, 10)).padStart(5, "0") : rawId;
      const rec = recordMap[rawId] || recordMap[unpadded] || recordMap[padded] || recordMap[emp.id];
      const earnSnap = rec?.earnings_snapshot || {};
      const dedSnap = rec?.deductions_snapshot || {};

      const deductions = rec
        ? Number(rec.pf_amount || 0) + Number(rec.tax_amount || 0) + Number(rec.leave_deduction || 0) + Number(rec.other_deductions || 0)
        : 0;

      const pliVal = Number(earnSnap["PLI"] ?? earnSnap["pli"] ?? 0);
      const otVal = Number(earnSnap["OT Allowance"] ?? earnSnap["ot"] ?? 0);
      const itVal = Number(dedSnap["IT"] ?? dedSnap["it"] ?? dedSnap["Income Tax"] ?? dedSnap["income_tax"] ?? 0);
      const othersVal = Number(dedSnap["Others"] ?? dedSnap["Other"] ?? rec?.other_deductions ?? 0);

      const leaveInfo = empLeaveMap.get(rawId) || empLeaveMap.get(unpadded) || empLeaveMap.get(padded) || { cl: 0, sl: 0, el: 0, co: 0, hd: 0, od: 0, lop: 0 };
      const liveSummary = liveSummaryMap.get(rawId);
      const isLockedPaid = String(rec?.status || "").toUpperCase() === "PAID";

      const hasStoredPaid = rec?.paid_days !== undefined && rec?.paid_days !== null;
      const hasStoredLop = rec?.lop_days !== undefined && rec?.lop_days !== null;

      const effectiveLopDays = liveSummary
        ? liveSummary.totalLopDays
        : hasStoredLop
          ? Number(rec.lop_days)
          : Number(leaveInfo.lop || 0);

      const effectivePaidDays = liveSummary
        ? liveSummary.netPaidDays
        : hasStoredPaid
          ? Number(rec.paid_days)
          : Math.max(0, daysInMonth - effectiveLopDays);

      const clVal = !isLockedPaid && liveSummary ? liveSummary.clDays : leaveInfo.cl;
      const slVal = !isLockedPaid && liveSummary ? liveSummary.slDays : leaveInfo.sl;
      const elVal = !isLockedPaid && liveSummary ? liveSummary.elDays : leaveInfo.el;
      const coVal = !isLockedPaid && liveSummary ? liveSummary.coDays : leaveInfo.co;
      const hdVal = !isLockedPaid && liveSummary ? liveSummary.hdDays : leaveInfo.hd;
      const odVal = !isLockedPaid && liveSummary ? liveSummary.odDays : leaveInfo.od;

      return {
        sno: i + 1,
        employee_id: emp.employee_id || emp.emp_code || "-",
        employee_name: emp.full_name || "-",
        designation: emp.designation || "-",
        department: emp.department?.name || "-",
        paid_days: Number(effectivePaidDays.toFixed(1)),
        lop_days: Number(effectiveLopDays.toFixed(1)),
        cl: Number(clVal.toFixed(1)),
        sl: Number(slVal.toFixed(1)),
        el: Number(elVal.toFixed(1)),
        co: Number(coVal.toFixed(1)),
        hd: Number(hdVal.toFixed(1)),
        od: Number(odVal.toFixed(1)),
        basic: Number(earnSnap["Basic Salary"] || rec?.basic || 0),
        hra: Number(earnSnap["HRA"] || rec?.hra || 0),
        medical: Number(earnSnap["Medical Allowance"] || 0),
        travel: Number(earnSnap["Travelling Allowance"] || 0),
        special: Number(earnSnap["Special Allowance"] || 0),
        ot: isStaff ? pliVal : otVal,
        pli: pliVal,
        gross_salary: Number(rec?.gross_salary || 0),
        pf: Number(dedSnap["EPF"] || rec?.pf_amount || 0),
        esi: Number(dedSnap["ESI"] || 0),
        professional_tax: Number(dedSnap["Professional Tax"] || rec?.tax_amount || 0),
        advance: Number(dedSnap["Advance"] || 0),
        others: othersVal,
        it: itVal,
        total_deductions: deductions,
        net_salary: Number(rec?.net_salary || 0),
        status: emp.display_status || (rec?.status ? String(rec.status).toUpperCase() : "No record"),
      };
    });
  };

  const handleExport = async () => {
    if (tableEmployees.length === 0) {
      toast.error("No records to export");
      return;
    }

    const toastId = toast.loading("Preparing Excel export with latest attendance breakdown…");
    try {
      const isStaff = categoryFilter === "staff";
      const rows = await buildPayrollExportRows();
      const monthStr = MONTHS[parsedMonth - 1];
      const catStr = isStaff ? "VME" : "Rathinam";
      exportPayrollToExcel(
        rows,
        `Payroll ${catStr} ${monthStr} ${parsedYear}`,
        `Payroll_${catStr}_${monthStr}_${parsedYear}`,
        isStaff
      );
      toast.success("Excel export downloaded", { id: toastId });
    } catch (err: any) {
      toast.error(err?.message || "Failed to export Excel", { id: toastId });
    }
  };

  const handleExportPdf = async () => {
    if (tableEmployees.length === 0) {
      toast.error("No records to export");
      return;
    }

    const toastId = toast.loading("Preparing PDF export with latest attendance breakdown…");
    try {
      const isStaff = categoryFilter === "staff";
      const rows = await buildPayrollExportRows();
      const monthStr = MONTHS[parsedMonth - 1];
      const catStr = isStaff ? "VME" : "Rathinam";
      exportPayrollToPdf(
        rows,
        `Payroll ${catStr} ${monthStr} ${parsedYear}`,
        `Payroll_${catStr}_${monthStr}_${parsedYear}`,
        isStaff
      );
      toast.success("PDF export downloaded", { id: toastId });
    } catch (err: any) {
      toast.error(err?.message || "Failed to export PDF", { id: toastId });
    }
  };

  const isLoading = loadingEmps || loadingRecords;
  const labelType = categoryFilter === "staff" ? "VME Staff" : "Rathinam Engineering";

  const renderSubViewLayout = (
    backLabel: string,
    onBack: () => void,
    title: string,
    badge: string,
    description: string | undefined,
    content: React.ReactNode
  ) => (
    <div className="space-y-4 animate-in fade-in duration-300">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 bg-card border border-border rounded-xl shadow-xs">
        <div className="flex items-center gap-3">
          <Button
            variant="outline"
            size="sm"
            onClick={onBack}
            className="h-8 gap-2 text-xs font-semibold cursor-pointer hover:bg-muted"
          >
            <ArrowLeft className="w-4 h-4" />
            {backLabel}
          </Button>
          <div className="h-4 w-px bg-border hidden sm:block" />
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-bold text-foreground">{title}</h2>
            <span className="text-[11px] font-medium text-amber-700 dark:text-amber-400 bg-amber-500/10 border border-amber-500/20 px-2 py-0.5 rounded-md">
              {badge}
            </span>
          </div>
        </div>
        {description && <p className="text-xs text-muted-foreground">{description}</p>}
      </div>

      {content}
    </div>
  );

  if (showOtBilling && categoryFilter === "rathinam" && !isAccountsView) {
    return renderSubViewLayout(
      "Back to Blue Collar Payroll",
      () => setShowOtBilling(false),
      "Blue Collar Employee OT Bills",
      "Labour Billing",
      "Manage and verify overtime bills for blue collar workforce",
      <BlueCollarOtBillingSection
        session={{ s_no: 0, department: "All", username: isAccountsView ? "Accounts Admin" : "HR Admin" }}
        isHRorAdmin={true}
        hideAddBill={true}
      />
    );
  }

  if (showElGains && categoryFilter === "staff" && !isAccountsView) {
    return renderSubViewLayout(
      "Back to VME Employees Payroll",
      () => setShowElGains(false),
      "VME Employee EL Gains",
      "EL Encashment",
      undefined,
      <ElGainsTab mode="hr" />
    );
  }

  return (
    <div className="space-y-4 animate-in fade-in duration-300">
      {/* Unified Stats, Search, Filters & Export Container */}
      <div className="bg-card border border-border rounded-lg p-4 shadow-xs space-y-4">
        {/* Top stats */}
        <div data-tour="payroll-summary-cards" className={`grid grid-cols-1 ${!isAccountsView ? "sm:grid-cols-4" : "sm:grid-cols-3"} gap-3`}>
          <div className="bg-muted/40 border border-border rounded-lg p-3 text-center">
            <div className="text-lg font-bold text-foreground">{filtered.length}</div>
            <div className="text-[10px] text-muted-foreground uppercase font-semibold">{labelType}</div>
          </div>
          <div className="bg-amber-500/10 border border-amber-500/30 rounded-lg p-3 text-center">
            <div className="text-lg font-bold text-amber-600 dark:text-amber-400">{pendingCount < 0 ? 0 : pendingCount}</div>
            <div className="text-[10px] text-muted-foreground uppercase font-semibold">Pending This Month</div>
          </div>
          <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-lg p-3 text-center">
            <div className="text-lg font-bold text-emerald-600 dark:text-emerald-400">{fmtINR(totalNet)}</div>
            <div className="text-[10px] text-muted-foreground uppercase font-semibold">Net Validated This Month</div>
          </div>
          {!isAccountsView && (
            <div
              onClick={() => (categoryFilter === "rathinam" ? setShowOtBilling(true) : setShowElGains(true))}
              className="bg-primary/10 hover:bg-primary/20 border border-primary/30 rounded-lg p-3 text-center cursor-pointer transition-all hover:scale-[1.02] flex flex-col justify-center items-center group shadow-xs"
              title={
                categoryFilter === "rathinam"
                  ? "Click to view and manage Blue Collar Employee OT Bills on this page"
                  : "Click to view and manage VME Employee EL Gains on this page"
              }
            >
              <div className="flex items-center gap-1.5 text-primary font-bold text-base">
                {categoryFilter === "rathinam" ? (
                  <>
                    <Clock className="w-4 h-4" />
                    <span>OT Billing</span>
                  </>
                ) : (
                  <>
                    <BadgeIndianRupee className="w-4 h-4" />
                    <span>EL Gains</span>
                  </>
                )}
                <ChevronRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
              </div>
              <div className="text-[10px] text-muted-foreground uppercase font-semibold mt-0.5">
                {categoryFilter === "rathinam" ? "Blue Collar OT Bills" : "VME EL Encashment"}
              </div>
            </div>
          )}
        </div>

        {/* Filters, Search & Action / Export Toolbar */}
        <div className="flex flex-col lg:flex-row items-stretch lg:items-end justify-between gap-3 pt-2 border-t border-border">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 flex-1">
            <div>
              <Label className="text-xs font-semibold text-muted-foreground">Search</Label>
              <Input
                placeholder="Name or ID..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="h-9 text-xs mt-1"
              />
            </div>

            <div data-tour="payroll-month-selector">
              <Label className="text-xs font-semibold text-muted-foreground">Payroll Period</Label>
              <Input
                type="month"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="h-9 text-xs mt-1"
              />
            </div>

            <div>
              <Label className="text-xs font-semibold text-muted-foreground">Status</Label>
              <Select value={selectedStatus} onValueChange={(v) => setSelectedStatus(v as any)}>
                <SelectTrigger className="h-9 text-xs mt-1">
                  <SelectValue placeholder="All Statuses" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Statuses</SelectItem>
                  <SelectItem value="PENDING">Pending</SelectItem>
                  <SelectItem value="PAID">Validated</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="flex items-center gap-2 self-end sm:self-auto flex-wrap">
            {canWrite && (
              <>
                {/* Accounts View: Show Mark As Paid ONLY when recorded salary has arrived from HR (status is PENDING) */}
                {isAccountsView && selectedPendingEmployees.length > 0 && (
                  <Button
                    size="sm"
                    className="h-9 text-xs font-semibold gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white"
                    onClick={() => {
                      if (selectedPendingEmployees.length === 1) {
                        const { emp, rec } = selectedPendingEmployees[0];
                        setRecordModal({ employee: emp, record: rec ?? null });
                      } else {
                        setBulkMarkPaidModalOpen(true);
                      }
                    }}
                    disabled={initialPayMutation.isPending || bulkRevokeMutation.isPending}
                  >
                    {initialPayMutation.isPending && selectedPendingEmployees.length > 1 ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <CheckSquare className="w-3.5 h-3.5" />
                    )}
                    {selectedPendingEmployees.length === 1
                      ? "Mark As Paid"
                      : `Mark Paid (${selectedPendingEmployees.length})`}
                  </Button>
                )}

                {/* HR View: Show Record Salary / Initial Pay for unrecorded employees */}
                {!isAccountsView && selectedUnrecordedEmployees.length > 0 && (
                  <Button
                    size="sm"
                    className="h-9 text-xs font-semibold gap-1.5 bg-green-600 hover:bg-green-700 text-white"
                    onClick={() => {
                      if (selectedUnrecordedEmployees.length === 1) {
                        const { emp, rec } = selectedUnrecordedEmployees[0];
                        setRecordModal({ employee: emp, record: rec ?? null });
                      } else {
                        setBulkInitialPayModalOpen(true);
                      }
                    }}
                    disabled={initialPayMutation.isPending || bulkRevokeMutation.isPending}
                  >
                    {initialPayMutation.isPending && selectedUnrecordedEmployees.length > 1 ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <CheckSquare className="w-3.5 h-3.5" />
                    )}
                    {selectedUnrecordedEmployees.length === 1
                      ? "Record Salary"
                      : `Initial Pay (${selectedUnrecordedEmployees.length})`}
                  </Button>
                )}

                {/* Revoke Button - Accounts only */}
                {isAccountsView && selectedRevokableEmployees.length > 0 && (
                  <Button
                    size="sm"
                    variant="destructive"
                    className="h-9 text-xs font-semibold gap-1.5 bg-red-600 hover:bg-red-700 text-white"
                    onClick={() => setBulkRevokeModalOpen(true)}
                    disabled={bulkRevokeMutation.isPending || initialPayMutation.isPending}
                  >
                    {bulkRevokeMutation.isPending ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Undo2 className="w-3.5 h-3.5" />
                    )}
                    Revoke Selected ({selectedRevokableEmployees.length})
                  </Button>
                )}
              </>
            )}

            <Button
              data-tour="payroll-export-btn"
              variant="outline"
              className="h-9 gap-1.5 text-xs font-medium"
              onClick={handleExport}
              disabled={tableEmployees.length === 0}
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              Export Excel
            </Button>
            <Button
              variant="outline"
              className="h-9 gap-1.5 text-xs font-medium"
              onClick={handleExportPdf}
              disabled={tableEmployees.length === 0}
            >
              <FileText className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
              Download PDF
            </Button>
          </div>
        </div>
      </div>

      {/* Table */}
      <div className="bg-card border border-border rounded-lg overflow-hidden shadow-xs">
        <div className="overflow-auto max-h-[calc(100vh-360px)] overflow-y-auto">
          <table className="w-full text-xs text-left border-collapse">
            <thead className="bg-muted border-b border-border text-[10px] uppercase font-bold text-black dark:text-zinc-100 whitespace-nowrap sticky top-0 z-10">
              <tr>
                <th className="px-3 py-3 w-10 bg-muted">
                  <input
                    type="checkbox"
                    className={`rounded border-gray-300 ${selectableEmployees.length === 0 ? "opacity-30 cursor-not-allowed" : ""}`}
                    disabled={selectableEmployees.length === 0}
                    title={
                      selectableEmployees.length === 0
                        ? (isAccountsView
                            ? (selectedStatus === "PAID" ? "No paid records to revoke" : selectedStatus === "PENDING" ? "No pending records from HR" : "No salary records")
                            : "All employees already have salary records")
                        : (isAccountsView
                            ? (selectedStatus === "PAID" ? "Select all paid records to revoke" : selectedStatus === "PENDING" ? "Select all pending records from HR" : "Select all eligible salary records")
                            : "Select all unrecorded employees")
                    }
                    onChange={(e) => {
                      if (e.target.checked) {
                        if (selectableEmployees.length > 0) {
                          setSelectedIds(new Set(selectableEmployees.map((emp: any) => emp.id)));
                        }
                      } else {
                        setSelectedIds(new Set());
                      }
                    }}
                    checked={
                      selectableEmployees.length > 0 &&
                      selectableEmployees.every((emp: any) => selectedIds.has(emp.id))
                    }
                  />
                </th>
                <th className="px-3 py-3 border-r border-border/40 w-20 text-black dark:text-zinc-100 font-bold whitespace-nowrap"><ColumnFilterHeader columnKey="emp_code" label="Emp Code" state={colState} onStateChange={setColState} data={enrichedEmployees} className="w-20 text-black dark:text-zinc-100 font-bold whitespace-nowrap" /></th>
                <th className="px-3 py-3 border-r border-border/40 text-black dark:text-zinc-100 font-bold whitespace-nowrap">
                  <ColumnFilterHeader
                    columnKey="full_name"
                    label="Employee Name"
                    state={colState}
                    onStateChange={setColState}
                    data={enrichedEmployees}
                    isActive={inactiveFilterOnly || loanFilterMode !== "none"}
                    className="text-black dark:text-zinc-100 font-bold whitespace-nowrap"
                    extraFilterContent={
                      <div className="space-y-1">
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground px-1 mb-1">
                          Filter by Status
                        </div>
                        <button
                          type="button"
                          onClick={() => setInactiveFilterOnly(!inactiveFilterOnly)}
                          className={cn(
                            "flex items-center justify-between w-full px-2 py-1.5 rounded-md text-xs transition-colors cursor-pointer",
                            inactiveFilterOnly
                              ? "bg-rose-500/15 text-rose-700 dark:text-rose-400 font-semibold"
                              : "hover:bg-muted text-foreground"
                          )}
                        >
                          <span className="flex items-center gap-1.5">
                            <UserX className={cn("w-3.5 h-3.5", inactiveFilterOnly ? "text-rose-600" : "text-muted-foreground")} />
                            <span>Inactive</span>
                          </span>
                          <span className={cn(
                            "rounded-full px-1.5 py-0.2 text-[9px] font-bold",
                            inactiveFilterOnly ? "bg-rose-500 text-white" : "bg-muted text-muted-foreground"
                          )}>
                            {inactiveEmployeesCount}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setLoanFilterMode(loanFilterMode === "loan" ? "none" : "loan")}
                          className={cn(
                            "flex items-center justify-between w-full px-2 py-1.5 rounded-md text-xs transition-colors cursor-pointer",
                            loanFilterMode === "loan"
                              ? "bg-amber-500/15 text-amber-700 dark:text-amber-400 font-semibold"
                              : "hover:bg-muted text-foreground"
                          )}
                        >
                          <span className="flex items-center gap-1.5">
                            <BadgeIndianRupee className={cn("w-3.5 h-3.5", loanFilterMode === "loan" ? "text-amber-600" : "text-muted-foreground")} />
                            <span>Loan</span>
                          </span>
                          <span className={cn(
                            "rounded-full px-1.5 py-0.2 text-[9px] font-bold",
                            loanFilterMode === "loan" ? "bg-amber-500 text-white" : "bg-muted text-muted-foreground"
                          )}>
                            {loanEmployeesCount}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setLoanFilterMode(loanFilterMode === "loan_skip" ? "none" : "loan_skip")}
                          className={cn(
                            "flex items-center justify-between w-full px-2 py-1.5 rounded-md text-xs transition-colors cursor-pointer",
                            loanFilterMode === "loan_skip"
                              ? "bg-purple-500/15 text-purple-700 dark:text-purple-400 font-semibold"
                              : "hover:bg-muted text-foreground"
                          )}
                        >
                          <span className="flex items-center gap-1.5">
                            <Clock className={cn("w-3.5 h-3.5", loanFilterMode === "loan_skip" ? "text-purple-600" : "text-muted-foreground")} />
                            <span>Loan Skip</span>
                          </span>
                          <span className={cn(
                            "rounded-full px-1.5 py-0.2 text-[9px] font-bold",
                            loanFilterMode === "loan_skip" ? "bg-purple-500 text-white" : "bg-purple-500/20 text-purple-700 dark:text-purple-300"
                          )}>
                            {loanSkipRequestCount}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setLoanFilterMode(loanFilterMode === "no_loan_skip" ? "none" : "no_loan_skip")}
                          className={cn(
                            "flex items-center justify-between w-full px-2 py-1.5 rounded-md text-xs transition-colors cursor-pointer",
                            loanFilterMode === "no_loan_skip"
                              ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 font-semibold"
                              : "hover:bg-muted text-foreground"
                          )}
                        >
                          <span className="flex items-center gap-1.5">
                            <CheckCircle2 className={cn("w-3.5 h-3.5", loanFilterMode === "no_loan_skip" ? "text-emerald-600" : "text-muted-foreground")} />
                            <span>No Loan Skip</span>
                          </span>
                          <span className={cn(
                            "rounded-full px-1.5 py-0.2 text-[9px] font-bold",
                            loanFilterMode === "no_loan_skip" ? "bg-emerald-500 text-white" : "bg-emerald-500/20 text-emerald-700 dark:text-emerald-300"
                          )}>
                            {loanNoSkipCount}
                          </span>
                        </button>
                      </div>
                    }
                  />
                </th>
                <th className="px-3 py-3 border-r border-border/40 text-right text-black dark:text-zinc-100 font-bold whitespace-nowrap"><ColumnFilterHeader columnKey="gross" label="Gross Salary" state={colState} onStateChange={setColState} data={enrichedEmployees} className="text-right text-black dark:text-zinc-100 font-bold whitespace-nowrap" /></th>
                {categoryFilter === "staff" && (
                  <th className="px-3 py-3 border-r border-border/40 text-right text-black dark:text-zinc-100 font-bold whitespace-nowrap"><ColumnFilterHeader columnKey="deductions" label="Deductions" state={colState} onStateChange={setColState} data={enrichedEmployees} className="text-right text-black dark:text-zinc-100 font-bold whitespace-nowrap" /></th>
                )}
                <th className="px-3 py-3 border-r border-border/40 text-right text-black dark:text-zinc-100 font-bold whitespace-nowrap"><ColumnFilterHeader columnKey="net" label="Net Pay" state={colState} onStateChange={setColState} data={enrichedEmployees} className="text-right text-black dark:text-zinc-100 font-bold whitespace-nowrap" /></th>
                <th className="px-3 py-3 border-r border-border/40 text-center text-black dark:text-zinc-100 font-bold whitespace-nowrap"><ColumnFilterHeader columnKey="display_status" label="Status" state={colState} onStateChange={setColState} data={enrichedEmployees} options={["VALIDATED", "PENDING", "No record"]} className="text-center text-black dark:text-zinc-100 font-bold whitespace-nowrap" /></th>
                <th className="px-3 py-3 text-center bg-muted text-black dark:text-zinc-100 font-bold whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60 bg-card">
              {isLoading ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-muted-foreground font-sans">
                    <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2" />
                    Loading payroll data…
                  </td>
                </tr>
              ) : salaryTableMissing ? (
                <tr>
                  <td colSpan={8} className="py-0 font-sans">
                    <div className="m-4 p-4 bg-amber-500/10 border border-amber-500/40 rounded-lg flex flex-col gap-2 items-start">
                      <div className="flex items-center gap-2 text-amber-600 font-bold text-xs">
                        <AlertTriangle className="w-4 h-4" />
                        Payroll table not set up yet
                      </div>
                      <p className="text-xs text-muted-foreground leading-relaxed">
                        The <code className="font-mono bg-muted px-1 py-0.5 rounded text-foreground">salary_records</code> table doesn't exist
                        in your Supabase project. Apply the migration to enable payroll tracking:
                      </p>
                      <ol className="text-xs text-muted-foreground space-y-1 list-decimal list-inside">
                        <li>Open <strong className="text-foreground">Supabase Dashboard → SQL Editor</strong></li>
                        <li>Paste the contents of <code className="font-mono bg-muted px-1 rounded text-foreground">supabase/migrations/20260722150000_create_salary_records.sql</code></li>
                        <li>Click <strong className="text-foreground">Run</strong> — then refresh this page</li>
                      </ol>
                    </div>
                    <div className="border-t border-border/50">
                      {/* Still show employees without salary data */}
                      {employees.map((emp: any) => (
                        <div key={emp.id} className="px-3 py-2.5 flex items-center justify-between hover:bg-muted/20 transition-colors border-b border-border/40 last:border-0">
                          <div className="font-sans">
                            <div className="font-bold text-xs text-foreground">{emp.full_name}</div>
                            <span className="text-[10px] font-mono text-muted-foreground">{emp.employee_id}</span>
                          </div>
                          <div className="text-xs text-muted-foreground">{emp.designation || "—"}</div>
                          <span className="text-[10px] text-amber-600 font-semibold italic">No salary record</span>
                        </div>
                      ))}
                    </div>
                  </td>
                </tr>
              ) : tableEmployees.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-muted-foreground font-sans">
                    <div className="space-y-1">
                      <p>No employees found for the selected filters.</p>
                      {salaryRecords.length === 0 && (
                        <p className="text-[11px]">
                          Click <strong>Initialize Month</strong> to create salary records for{" "}
                          {MONTHS[parsedMonth - 1]} {parsedYear}.
                        </p>
                      )}
                    </div>
                  </td>
                </tr>
              ) : (
                tableEmployees.map((emp: any) => {
                  const rawId = String(emp.id || emp.employee_id || emp.emp_code || "").trim();
                  const unpadded = !isNaN(Number(rawId)) ? String(parseInt(rawId, 10)) : rawId;
                  const padded = !isNaN(Number(rawId)) ? String(parseInt(rawId, 10)).padStart(5, '0') : rawId;
                  const rec = recordMap[rawId] || recordMap[unpadded] || recordMap[padded] || recordMap[emp.id];
                  const gross = rec ? Number(rec.gross_salary) : 0;
                  const deductions = rec
                    ? Number(rec.pf_amount) + Number(rec.tax_amount) + Number(rec.leave_deduction) + Number(rec.other_deductions)
                    : 0;
                  const net = rec ? Number(rec.net_salary) : 0;
                  const status = rec?.status ? String(rec.status).toUpperCase() : "—";
                  const isPaid = status === "PAID" || status === "RECORDED";
                  const isPending = status === "PENDING" || status === "UNPAID" || status === "HELD";

                  return (
                    <tr
                      key={emp.id}
                      className={`hover:bg-muted/20 transition-colors ${isPaid ? "opacity-80" : ""}`}
                    >
                      {/* Checkbox */}
                      <td className="px-3 py-3">
                        <input
                          type="checkbox"
                          className={`rounded border-gray-300 ${(isAccountsView && !rec) || (!isAccountsView && !!rec) ? "opacity-30 cursor-not-allowed" : ""}`}
                          checked={selectedIds.has(emp.id)}
                          disabled={(isAccountsView && !rec) || (!isAccountsView && !!rec)}
                          title={
                            isAccountsView && !rec
                              ? "Awaiting HR to record salary first"
                              : !isAccountsView && !!rec
                              ? "Salary record already created"
                              : undefined
                          }
                          onChange={(e) => {
                            const newSet = new Set(selectedIds);
                            if (e.target.checked) newSet.add(emp.id);
                            else newSet.delete(emp.id);
                            setSelectedIds(newSet);
                          }}
                        />
                      </td>

                      {/* Emp Code */}
                      <td className="px-3 py-3 font-mono text-[11px] text-muted-foreground">
                        {emp.emp_code || emp.employee_id}
                      </td>

                      {/* Employee Name */}
                      <td className="px-3 py-3 font-sans font-bold text-foreground">
                        <EmployeeNameCell emp={emp} month={parsedMonth} year={parsedYear} onLoanClick={(e, id) => setSelectedLoanModal({ employee: e, loanId: id })} />
                      </td>

                      {/* Gross */}
                      <td className="px-3 py-3 text-right font-mono font-bold text-foreground">
                        {rec ? fmtINR(gross) : <span className="text-muted-foreground text-[10px]">Not initialized</span>}
                      </td>

                      {/* Deductions (VME only) */}
                      {categoryFilter === "staff" && (
                        <td className="px-3 py-3 text-right font-mono text-destructive">
                          {rec && deductions > 0
                            ? fmtINR(deductions)
                            : <span className="text-muted-foreground/40">—</span>}
                        </td>
                      )}

                      {/* Net Pay */}
                      <td className="px-3 py-3 text-right font-mono font-bold text-primary">
                        {rec ? fmtINR(net) : <span className="text-muted-foreground/40">—</span>}
                      </td>

                      {/* Status */}
                      <td className="px-3 py-3 text-center font-sans">
                        {rec ? (
                          isPaid ? (
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded text-xs font-semibold bg-emerald-600 text-white shadow-xs">
                              VALIDATED
                            </span>
                          ) : (
                            <span className="inline-flex items-center px-2.5 py-0.5 rounded text-xs font-semibold bg-amber-500 text-white shadow-xs">
                              {status}
                            </span>
                          )
                        ) : (
                          <span className="text-[10px] text-muted-foreground/50 italic">No record</span>
                        )}
                      </td>

                      {/* Actions */}
                      <td className="px-3 py-3 text-center font-sans">
                        <div className="flex items-center justify-center gap-1.5">
                          {canWrite && (
                            isAccountsView ? (
                              isPaid ? (
                                <Button
                                  size="sm"
                                  variant="destructive"
                                  className="h-7 text-[11px] px-2.5 gap-1 bg-red-100 text-red-600 hover:bg-red-200 dark:bg-red-950/40 dark:text-red-400 dark:hover:bg-red-950/60 border-0"
                                  onClick={() => setRevokeConfirmData({
                                    empId: rawId || emp.id,
                                    recordId: rec?.id,
                                    empCode: emp.emp_code || emp.employee_id || rawId,
                                    record: rec,
                                  })}
                                  disabled={revokeMutation.isPending && revokeConfirmData?.empId === (rawId || emp.id)}
                                >
                                  {revokeMutation.isPending && revokeConfirmData?.empId === (rawId || emp.id) ? <Loader2 className="w-3 h-3 animate-spin" /> : <Undo2 className="w-3 h-3" />}
                                  Revoke
                                </Button>
                              ) : isPending ? (
                                <Button
                                  size="sm"
                                  className="h-7 text-[11px] px-2.5 gap-1 bg-emerald-600 hover:bg-emerald-700 text-white font-medium shadow-xs"
                                  onClick={() => setRecordModal({ employee: emp, record: rec ?? null })}
                                >
                                  <CheckCircle2 className="w-3 h-3" />
                                  Mark As Paid
                                </Button>
                              ) : (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled
                                  className="h-7 text-[11px] px-2.5 gap-1 text-muted-foreground opacity-60"
                                >
                                  Awaiting HR
                                </Button>
                              )
                            ) : (
                              isPaid ? null : (
                                <Button
                                  size="sm"
                                  variant="default"
                                  className="h-7 text-[11px] px-2.5 gap-1"
                                  onClick={() => setRecordModal({ employee: emp, record: rec ?? null })}
                                >
                                  <IndianRupee className="w-3 h-3" />
                                  {isPending ? "Edit Record" : "Record Salary"}
                                </Button>
                              )
                            )
                          )}
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 text-[11px] px-2 gap-1 text-muted-foreground hover:text-foreground"
                            onClick={() => setHistoryModal(emp)}
                          >
                            <Eye className="w-3 h-3" /> History
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modals */}
      <Dialog open={isAccountsView && !!revokeConfirmData} onOpenChange={(open) => { if (!open) setRevokeConfirmData(null) }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Revoke Payment</DialogTitle>
            <DialogDescription>
              Are you sure you want to revoke this payment? The salary record will be reverted back to PENDING (Mark As Paid) status, and any loan EMI deduction for this month will be restored.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRevokeConfirmData(null)}>Cancel</Button>
            <Button 
              variant="destructive" 
              disabled={revokeMutation.isPending}
              onClick={() => {
                if (revokeConfirmData) {
                  revokeMutation.mutate(revokeConfirmData);
                }
              }}
            >
              {revokeMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : null}
              Confirm Revoke Payment
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Bulk Revoke Modal - Accounts only */}
      <Dialog open={isAccountsView && bulkRevokeModalOpen} onOpenChange={setBulkRevokeModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {isAccountsView || selectedRevokableEmployees.some((item) => item.rec?.status === "PAID")
                ? "Revoke Selected Payments"
                : "Revoke Selected Salary Records"}
            </DialogTitle>
            <DialogDescription>
              {isAccountsView || selectedRevokableEmployees.some((item) => item.rec?.status === "PAID") ? (
                <span>Are you sure you want to revoke payments for <strong>{selectedRevokableEmployees.length}</strong> selected employee(s) for <strong>{MONTHS[parsedMonth - 1]} {parsedYear}</strong>? Their status will be reverted back to <strong>PENDING (Mark As Paid)</strong> and any deducted loan EMIs will be restored.</span>
              ) : (
                <span>Are you sure you want to revoke salary records for <strong>{selectedRevokableEmployees.length}</strong> selected employee(s) for <strong>{MONTHS[parsedMonth - 1]} {parsedYear}</strong>? Their salary entries for this period will be completely reverted.</span>
              )}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setBulkRevokeModalOpen(false)} disabled={bulkRevokeMutation.isPending}>
              Cancel
            </Button>
            <Button 
              variant="destructive" 
              disabled={bulkRevokeMutation.isPending}
              onClick={() => bulkRevokeMutation.mutate()}
            >
              {bulkRevokeMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Undo2 className="w-4 h-4 mr-2" />}
              {isAccountsView || Array.from(selectedIds).some((id) => recordMap[id]?.status === "PAID") ? "Confirm Bulk Revoke Payments" : "Confirm Bulk Revoke"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {recordModal && (
        <RecordSalaryModal
          isOpen={!!recordModal}
          onClose={() => setRecordModal(null)}
          employee={recordModal.employee}
          salaryRecord={recordModal.record}
          month={parsedMonth}
          year={parsedYear}
          isAccountsView={isAccountsView}
          onSuccess={() => queryClient.invalidateQueries({ queryKey: ["salary_records"] })}
        />
      )}

      {historyModal && (
        <PayslipHistoryModal
          isOpen={!!historyModal}
          onClose={() => setHistoryModal(null)}
          employee={historyModal}
        />
      )}

      {bulkModal && (
        <BulkPayModal
          isOpen={bulkModal}
          onClose={() => setBulkModal(false)}
          pendingRecords={pendingRecords}
          employeeMap={employeeMap}
          month={parsedMonth}
          year={parsedYear}
          onSuccess={() => queryClient.invalidateQueries({ queryKey: ["salary_records"] })}
        />
      )}

      {selectedLoanModal && (
        <PayrollLoanDetailsModal
          isOpen={!!selectedLoanModal}
          onClose={() => setSelectedLoanModal(null)}
          employee={selectedLoanModal.employee}
          loanId={selectedLoanModal.loanId}
        />
      )}

      <BulkInitialPayModal
        isOpen={bulkInitialPayModalOpen}
        onClose={() => setBulkInitialPayModalOpen(false)}
        selectedIds={new Set(selectedUnrecordedEmployees.map((e) => e.id))}
        employeeMap={employeeMap}
        month={parsedMonth}
        year={parsedYear}
        allActiveLoans={allActiveLoans}
        onConfirm={(skipRequests) => {
          initialPayMutation.mutate({
            hrSkipRequests: skipRequests,
            targetEmpIds: selectedUnrecordedEmployees.map((e) => e.id),
          });
        }}
        isPending={initialPayMutation.isPending}
      />

      <BulkMarkPaidModal
        isOpen={bulkMarkPaidModalOpen}
        onClose={() => setBulkMarkPaidModalOpen(false)}
        selectedIds={new Set(selectedPendingEmployees.map((e) => e.id))}
        recordMap={recordMap}
        employeeMap={employeeMap}
        month={parsedMonth}
        year={parsedYear}
        allActiveLoans={allActiveLoans}
        onConfirm={(decisions) => {
          initialPayMutation.mutate({
            accountsDecisions: decisions,
            targetEmpIds: selectedPendingEmployees.map((e) => e.id),
          });
        }}
        isPending={initialPayMutation.isPending}
      />
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// 3. Subcontractor Payouts Tab (UNCHANGED — preserved as-is)
// ─────────────────────────────────────────────────────────────
function SubcontractorPayoutsTab() {
  const queryClient = useQueryClient();

  const [search, setSearch] = useState("");
  const [payModalData, setPayModalData] = useState<any | null>(null);
  const [historyModalData, setHistoryModalData] = useState<any | null>(null);

  const { data: subcons = [], isLoading: loadingSubcons } = useQuery({
    queryKey: ["subcontractor_master_payroll"],
    queryFn: async () => {
      const { data } = await (supabase as any).from("subcontractor_master").select("*");
      return data || [];
    },
  });

  const { data: payments = [] } = useQuery({
    queryKey: ["subcontractor_payments_live"],
    queryFn: async () => {
      const { data } = await (supabase as any).from("subcontractor_payments").select("*");
      return data || [];
    },
  });

  const paymentMap = useMemo(() => {
    const map: Record<string, any> = {};
    payments.forEach((p: any) => { map[`${p.subcontractor_id}_${p.project_code}`] = p; });
    return map;
  }, [payments]);

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      <div className="bg-card border border-border p-4 rounded-lg flex items-center justify-between flex-wrap gap-2">
        <div>
          <h2 className="text-sm font-bold text-foreground">Subcontractor Labor Payout Ledger</h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Synchronized from Subcontractor Billing. Manage partial disbursements and payment history.
          </p>
        </div>
        <div className="text-xs text-muted-foreground font-mono">
          Last Synced: <strong className="text-foreground">{new Date().toLocaleTimeString()}</strong>
        </div>
      </div>

      <div className="bg-card border border-border p-3 rounded-lg flex gap-4">
        <Input
          placeholder="Search subcontractor by name or code..."
          className="max-w-xs h-9 text-xs"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      <div className="bg-card border border-border rounded-lg overflow-hidden shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-muted/40 border-b border-border text-[10px] uppercase font-bold text-black dark:text-zinc-100 whitespace-nowrap">
              <tr>
                <th className="px-4 py-3 w-24">Contractor ID</th>
                <th className="px-4 py-3">Contractor Name</th>
                <th className="px-4 py-3 text-right">Total Payable</th>
                <th className="px-4 py-3 text-right">Total Paid</th>
                <th className="px-4 py-3 text-right">Remaining Balance</th>
                <th className="px-4 py-3 text-center">Status</th>
                <th className="px-4 py-3 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60 font-mono">
              {loadingSubcons ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-muted-foreground font-sans">
                    Loading subcontractor records…
                  </td>
                </tr>
              ) : subcons.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-muted-foreground font-sans">
                    No active subcontractors found.
                  </td>
                </tr>
              ) : (
                subcons.filter((s: any) => {
                  if (!search) return true;
                  const st = search.toLowerCase();
                  return s.company_name?.toLowerCase().includes(st) || s.code?.toLowerCase().includes(st);
                }).map((s: any) => {
                  const key = `${s.id}_PRJ-01`;
                  const pRec = paymentMap[key];
                  const totalPayable = Number(s.concrete_rate_per_m3 ? 125000 : 85000);
                  const totalPaid = pRec ? Number(pRec.total_paid) : 0;
                  const balance = Math.max(0, totalPayable - totalPaid);
                  let status = "Pending";
                  if (totalPaid >= totalPayable - 1) status = "Paid";
                  else if (totalPaid > 0) status = "Partial";

                  return (
                    <tr key={s.id} className="hover:bg-muted/20 transition-colors">
                      <td className="px-4 py-3 font-mono text-[11px] text-muted-foreground">
                        {s.code ?? "SC"}
                      </td>
                      <td className="px-4 py-3 font-sans font-bold text-foreground">
                        {s.company_name}
                      </td>
                      <td className="px-4 py-3 text-right font-bold">{fmtINR(totalPayable)}</td>
                      <td className="px-4 py-3 text-right font-bold text-green-600 dark:text-green-400">{fmtINR(totalPaid)}</td>
                      <td className="px-4 py-3 text-right font-bold text-primary">{fmtINR(balance)}</td>
                      <td className="px-4 py-3 text-center font-sans">
                        <StatusBadge status={status} />
                      </td>
                      <td className="px-4 py-3 text-center font-sans">
                        <div className="flex items-center justify-center gap-1.5">
                          <Button
                            size="sm"
                            className="h-8 text-xs font-semibold"
                            disabled={balance === 0}
                            onClick={() => setPayModalData({
                              subcontractorId: s.id, subcontractorName: s.company_name,
                              projectCode: "PRJ-01", totalPayable, currentPaid: totalPaid,
                              balance, paymentId: pRec?.id,
                            })}
                          >
                            <BadgeIndianRupee className="w-3.5 h-3.5 mr-1" /> Pay
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-8 w-8 p-0"
                            title="Payment History"
                            onClick={() => setHistoryModalData({
                              subcontractorId: s.id, subcontractorName: s.company_name,
                              projectCode: "PRJ-01", totalPayable, paymentId: pRec?.id,
                            })}
                          >
                            <FileText className="w-4 h-4 text-muted-foreground" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {payModalData && (
        <SubcontractorPayModal
          isOpen={!!payModalData}
          onClose={() => setPayModalData(null)}
          subcontractorId={payModalData.subcontractorId}
          subcontractorName={payModalData.subcontractorName}
          projectCode={payModalData.projectCode}
          totalPayable={payModalData.totalPayable}
          currentPaid={payModalData.currentPaid}
          balance={payModalData.balance}
          paymentId={payModalData.paymentId}
          onSuccess={() => queryClient.invalidateQueries({ queryKey: ["subcontractor_payments_live"] })}
        />
      )}

      {historyModalData && (
        <SubcontractorHistoryModal
          isOpen={!!historyModalData}
          onClose={() => setHistoryModalData(null)}
          subcontractorId={historyModalData.subcontractorId}
          subcontractorName={historyModalData.subcontractorName}
          projectCode={historyModalData.projectCode}
          paymentId={historyModalData.paymentId}
          totalPayable={historyModalData.totalPayable}
          onRefresh={() => queryClient.invalidateQueries({ queryKey: ["subcontractor_payments_live"] })}
        />
      )}
    </div>
  );
}

// ─────────────────────────────────────────────────────────────
// 4. Audit Logs Tab (UNCHANGED)
// ─────────────────────────────────────────────────────────────
function AuditLogsTab() {
  const [colState, setColState] = useState<ColumnFilterState>(emptyColumnFilterState);
  const [pageSize, setPageSize] = useState(1000000);
  const [currentPage, setCurrentPage] = useState(1);

  const { data: auditLogs = [], isLoading } = useQuery({
    queryKey: ["hr_payroll_audit_logs"],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("hr_payroll_audit_logs")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) {
        console.error("Audit Logs Error:", error);
        return [{ id: 'error', created_at: new Date().toISOString(), entity_type: 'System', action: 'ERROR', remarks: error.message || "Failed to fetch audit logs" }];
      }
      return data || [];
    },
  });

  const { data: currentUser } = useQuery({
    queryKey: ["current_auth_user_payroll"],
    queryFn: async () => {
      const { data } = await supabase.auth.getUser();
      return data?.user || null;
    },
    staleTime: 5 * 60 * 1000,
  });

  const mappedLogs = useMemo(() => {
    return auditLogs.map((log: any) => {
      let performedByName = "System";
      if (log.performed_by && currentUser && log.performed_by === currentUser.id) {
        performedByName = currentUser.user_metadata?.full_name || currentUser.email?.split("@")[0] || "HR Admin";
      } else if (log.performed_by && typeof log.performed_by === "string" && log.performed_by.includes("@")) {
        performedByName = log.performed_by.split("@")[0];
      } else if (log.performed_by && typeof log.performed_by === "string" && !log.performed_by.includes("-")) {
        performedByName = log.performed_by;
      } else if (log.remarks?.toLowerCase().includes("accounts") || log.action?.includes("PAID")) {
        performedByName = "Accounts Admin";
      } else if (log.remarks?.toLowerCase().includes("hr") || log.action?.includes("INITIAL")) {
        performedByName = "HR Admin";
      } else if (log.performed_by) {
        performedByName = `Admin (${String(log.performed_by).substring(0, 8)})`;
      } else if (log.entity_type) {
        performedByName = `${log.entity_type === "staff" ? "VME HR" : "HR"} Admin`;
      }

      return {
        ...log,
        timestamp: new Date(log.created_at).toLocaleString(),
        performed_by_name: performedByName,
        remarks_val: log.new_value || log.remarks || "—",
      };
    });
  }, [auditLogs, currentUser]);

  const filteredLogs = useMemo(() => applyColumnFilters(mappedLogs, colState), [mappedLogs, colState]);

  const totalRecords = filteredLogs.length;
  const totalPages = Math.max(1, Math.ceil(totalRecords / pageSize));
  const safeCurrentPage = Math.min(currentPage, totalPages);

  const paginatedLogs = useMemo(() => {
    const start = (safeCurrentPage - 1) * pageSize;
    return filteredLogs.slice(start, start + pageSize);
  }, [filteredLogs, safeCurrentPage, pageSize]);

  return (
    <div className="space-y-4 animate-in fade-in duration-300">
      <div className="bg-card border border-border p-4 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-foreground">System Audit & Status History Trail</h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Immutable audit records tracking payroll status transitions, payslip regenerations, and payment reversals.
          </p>
        </div>
        <div className="text-xs text-muted-foreground bg-muted/50 px-2.5 py-1 rounded-md border border-border w-fit font-mono">
          Total Logs: <strong className="text-foreground font-sans">{totalRecords}</strong>
        </div>
      </div>

      <div className="bg-card border border-border rounded-lg shadow-sm overflow-hidden flex flex-col">
        {/* Scrollable table container */}
        <div className="overflow-x-auto max-h-[560px] overflow-y-auto">
          <table className="w-full text-xs text-left min-w-[750px]">
            <thead className="sticky top-0 z-10 bg-muted/95 backdrop-blur-xs border-b border-border text-[10px] uppercase font-bold text-black dark:text-zinc-100 whitespace-nowrap shadow-xs">
              <tr>
                <th className="px-3 py-2.5 border-r border-border/40 w-44">
                  <ColumnFilterHeader columnKey="timestamp" label="Timestamp" state={colState} onStateChange={setColState} data={mappedLogs} />
                </th>
                <th className="px-3 py-2.5 border-r border-border/40 w-36">
                  <ColumnFilterHeader columnKey="entity_type" label="Entity / Module" state={colState} onStateChange={setColState} data={mappedLogs} />
                </th>
                <th className="px-3 py-2.5 border-r border-border/40 w-44">
                  <ColumnFilterHeader columnKey="action" label="Action" state={colState} onStateChange={setColState} data={mappedLogs} />
                </th>
                <th className="px-3 py-2.5 border-r border-border/40 w-40">
                  <ColumnFilterHeader columnKey="performed_by_name" label="Performed By" state={colState} onStateChange={setColState} data={mappedLogs} />
                </th>
                <th className="px-3 py-2.5">
                  <ColumnFilterHeader columnKey="remarks_val" label="New Value / Remarks" state={colState} onStateChange={setColState} data={mappedLogs} />
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60 font-mono text-[11px]">
              {isLoading ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-muted-foreground font-sans">
                    <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2" />
                    Loading audit logs…
                  </td>
                </tr>
              ) : paginatedLogs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-muted-foreground font-sans">
                    No audit logs recorded yet.
                  </td>
                </tr>
              ) : (
                paginatedLogs.map((log: any) => (
                  <tr key={log.id} className="hover:bg-muted/20 transition-colors">
                    <td className="px-4 py-3 text-muted-foreground font-sans whitespace-nowrap">
                      {log.timestamp}
                    </td>
                    <td className="px-4 py-3 font-bold capitalize whitespace-nowrap">
                      {log.entity_type}
                    </td>
                    <td className="px-4 py-3 text-primary font-bold whitespace-nowrap">
                      <span className="bg-primary/10 border border-primary/20 text-primary px-2 py-0.5 rounded text-[10px]">
                        {log.action}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-foreground font-sans font-medium whitespace-nowrap">
                      {log.performed_by_name}
                    </td>
                    <td className="px-4 py-3 text-foreground font-sans">
                      {log.remarks_val}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Bar */}
        <div style={{ display: "none" }} className="p-3 bg-muted/30 border-t border-border flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2">
            <span className="text-muted-foreground">Rows per page:</span>
            <Select
              value={String(pageSize)}
              onValueChange={(val) => {
                setPageSize(Number(val));
                setCurrentPage(1);
              }}
            >
              <SelectTrigger className="h-7 w-20 text-xs">
                <SelectValue placeholder="15" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="10">10</SelectItem>
                <SelectItem value="15">15</SelectItem>
                <SelectItem value="25">25</SelectItem>
                <SelectItem value="50">50</SelectItem>
                <SelectItem value="100">100</SelectItem>
              </SelectContent>
            </Select>
            <span className="text-muted-foreground ml-2">
              Showing {totalRecords === 0 ? 0 : (safeCurrentPage - 1) * pageSize + 1} to {Math.min(safeCurrentPage * pageSize, totalRecords)} of {totalRecords} records
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={safeCurrentPage <= 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              className="h-7 px-2.5 text-xs gap-1"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              Previous
            </Button>
            <span className="px-2 py-1 text-xs font-semibold text-foreground">
              {safeCurrentPage} / {totalPages}
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={safeCurrentPage >= totalPages}
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              className="h-7 px-2.5 text-xs gap-1"
            >
              Next
              <ChevronRight className="w-3.5 h-3.5" />
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
