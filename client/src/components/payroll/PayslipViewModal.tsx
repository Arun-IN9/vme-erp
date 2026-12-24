import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { downloadVMEPayslipPdf, VMEPayslipInput } from "@/lib/pdf";
import { Loader2, FileDown, Printer } from "lucide-react";
import { useState, useEffect, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { fetchVendorEmployeeByCode } from "@/lib/attendance-api";
import { supabase } from "@/integrations/supabase/client"; // ← fixes line 26, adjust path to match your project

interface PayslipViewModalProps {
  isOpen: boolean;
  onClose: () => void;
  payslip: any;
  employee: any;
}

export function PayslipViewModal({
  isOpen,
  onClose,
  payslip,
  employee,
}: PayslipViewModalProps) {
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);

  const { data: salaryStructure } = useQuery({
    queryKey: ["payslip_salary_structure_vme_staff", employee?.employee_id || employee?.id],
    enabled: !!(employee?.employee_id || employee?.id) && isOpen,
    queryFn: async () => {
      const empCode = String(employee?.employee_id || employee?.id || "").trim();
      const unpadded = !isNaN(Number(empCode)) ? String(parseInt(empCode, 10)) : empCode;
      const padded = !isNaN(Number(empCode)) ? String(parseInt(empCode, 10)).padStart(5, '0') : empCode;

      const { data: staffData } = await (supabase as any)
        .from("vme_staff")
        .select("*")
        .or(`emp_id.eq.${empCode},emp_id.eq.${unpadded},emp_id.eq.${padded}`)
        .maybeSingle();

      if (staffData && (staffData.fixed_salary !== null || staffData.basic_salary !== null)) {
        return {
          fixed_salary: Number(staffData.fixed_salary) || 0,
          basic_salary: Number(staffData.basic_salary) || 0,
          hra: Number(staffData.hra) || 0,
          medical_allowance: Number(staffData.medical_allowance) || 0,
          travel_allowance: Number(staffData.travel_allowance ?? staffData.travelling_allowance) || 0,
          special_allowance: Number(staffData.special_allowance) || 0,
          epf_deduction: Number(staffData.epf_deduction) || 0,
          esi_deduction: Number(staffData.esi_deduction) || 0,
          professional_tax: Math.abs(Number(staffData.professional_tax || 0)),
          final_salary: Number(staffData.final_salary) || 0,
        };
      }

      const { data: bcData } = await (supabase as any)
        .from("blue_collar_employees")
        .select("*")
        .or(`emp_id.eq.${empCode},emp_id.eq.${unpadded},emp_id.eq.${padded}`)
        .maybeSingle();

      if (bcData && (bcData.fixed_salary !== null || bcData.basic_salary !== null)) {
        return {
          fixed_salary: Number(bcData.fixed_salary) || 0,
          basic_salary: Number(bcData.basic_salary) || 0,
          hra: Number(bcData.hra) || 0,
          medical_allowance: Number(bcData.medical_allowance) || 0,
          travel_allowance: Number(bcData.travel_allowance ?? bcData.travelling_allowance) || 0,
          special_allowance: Number(bcData.special_allowance) || 0,
          epf_deduction: Number(bcData.epf_deduction) || 0,
          esi_deduction: Number(bcData.esi_deduction) || 0,
          overtime_rate_per_hour: Number(bcData.overtime_rate_per_hour) || 0,
          professional_tax: Math.abs(Number(bcData.professional_tax || 0)),
          final_salary: Number(bcData.gross_salary ?? bcData.fixed_salary) || 0,
        };
      }

      const { data } = await (supabase as any)
        .from("employee_salary_details")
        .select("*")
        .eq("emp_code", empCode)
        .eq("is_active", true)
        .limit(1)
        .maybeSingle();
      return data || null;
    }
  });

  const { data: bankDetails } = useQuery({
    queryKey: ["payslip_bank_details_vme_staff", employee?.employee_id || employee?.id],
    enabled: !!(employee?.employee_id || employee?.id) && isOpen,
    queryFn: async () => {
      const empCode = String(employee?.employee_id || employee?.id || "").trim();
      const unpadded = !isNaN(Number(empCode)) ? String(parseInt(empCode, 10)) : empCode;
      const padded = !isNaN(Number(empCode)) ? String(parseInt(empCode, 10)).padStart(5, '0') : empCode;

      const { data: staffData } = await (supabase as any)
        .from("vme_staff")
        .select("*")
        .or(`emp_id.eq.${empCode},emp_id.eq.${unpadded},emp_id.eq.${padded}`)
        .maybeSingle();

      if (staffData?.bank_name || staffData?.account_number || staffData?.ifsc_code) {
        return {
          bank_name: staffData.bank_name,
          account_number: staffData.account_number,
          branch: staffData.branch,
          ifsc_code: staffData.ifsc_code,
          pan_number: staffData.pan_number,
          uan_number: staffData.uan_number,
          esi_number: staffData.esi_number,
          epf_number: staffData.epf_number,
        };
      }

      const { data: bcData } = await (supabase as any)
        .from("blue_collar_employees")
        .select("*")
        .or(`emp_id.eq.${empCode},emp_id.eq.${unpadded},emp_id.eq.${padded}`)
        .maybeSingle();

      if (bcData?.bank_name || bcData?.account_number || bcData?.ifsc_code) {
        return {
          bank_name: bcData.bank_name,
          account_number: bcData.account_number,
          branch: bcData.branch,
          ifsc_code: bcData.ifsc_code,
          pan_number: bcData.pan_number,
          uan_number: bcData.uan_number,
          esi_number: bcData.esi_number,
          epf_number: bcData.epf_number,
        };
      }

      const { data } = await (supabase as any)
        .from("employee_bank_details")
        .select("*")
        .eq("emp_code", empCode)
        .maybeSingle();
      return data || null;
    }
  });

  const { data: apiEmployee } = useQuery({
    queryKey: ["payslip_api_employee", employee?.employee_id || employee?.id],
    enabled: !!(employee?.employee_id || employee?.id) && isOpen,
    queryFn: async () => fetchVendorEmployeeByCode(String(employee?.employee_id || employee?.id)),
  });

  const { data: dbStaff } = useQuery({
    queryKey: ["payslip_db_staff_record", employee?.employee_id || employee?.id],
    enabled: !!(employee?.employee_id || employee?.id) && isOpen,
    queryFn: async () => {
      const empCode = String(employee?.employee_id || employee?.id || "").trim();
      const unpadded = !isNaN(Number(empCode)) ? String(parseInt(empCode, 10)) : empCode;
      const padded = !isNaN(Number(empCode)) ? String(parseInt(empCode, 10)).padStart(5, '0') : empCode;

      const { data: staffData } = await (supabase as any)
        .from("vme_staff")
        .select("*")
        .or(`emp_id.eq.${empCode},emp_id.eq.${unpadded},emp_id.eq.${padded}`)
        .maybeSingle();

      if (staffData) return staffData;

      const { data: bcData } = await (supabase as any)
        .from("blue_collar_employees")
        .select("*")
        .or(`emp_id.eq.${empCode},emp_id.eq.${unpadded},emp_id.eq.${padded}`)
        .maybeSingle();

      return bcData || null;
    },
  });

  const { data: loanData } = useQuery({
    queryKey: ["payslip_loan_data", employee?.employee_id || employee?.id, payslip?.run?.run_month || payslip?.month, payslip?.run?.run_year || payslip?.year],
    enabled: !!(employee?.employee_id || employee?.id) && !!payslip && isOpen,
    queryFn: async () => {
      const empCode = String(employee?.employee_id || employee?.id || "").trim();
      const unpadded = !isNaN(Number(empCode)) ? String(parseInt(empCode, 10)) : empCode;
      const padded = !isNaN(Number(empCode)) ? String(parseInt(empCode, 10)).padStart(5, '0') : empCode;
      const month = Number(payslip?.run?.run_month || payslip?.month || 1);
      const year = Number(payslip?.run?.run_year || payslip?.year || 2026);
      
      const { data: loanHistories } = await (supabase as any)
        .from("employee_loan_history")
        .select("loan_id, balance, created_at, reason, is_freeze, deduction_amount, date, month, year, loan_amount")
        .or(`emp_code.eq.${empCode},emp_code.eq.${unpadded},emp_code.eq.${padded}`)
        .order("created_at", { ascending: false });

      const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
      const targetMonthName = MONTHS[month - 1] || "";
      
      let deductionHist = (loanHistories || []).find((h: any) => {
        if (Number(h.month) === month && Number(h.year) === year) return true;
        const reason = String(h.reason || "").toLowerCase();
        if (targetMonthName && reason.includes(targetMonthName.toLowerCase()) && reason.includes(String(year))) return true;
        return false;
      });
      
      if (!deductionHist) {
        const payslipDateStr = payslip.created_at ? new Date(payslip.created_at).toISOString().split('T')[0] : "";
        deductionHist = (loanHistories || []).find((h: any) => (payslipDateStr && (h.date === payslipDateStr || h.created_at?.startsWith(payslipDateStr))));
      }

      // If still not matched by month/date, but payslip has Advance deduction > 0 or loan was skipped
      const advDeduction = Number(payslip?.deductions_snapshot?.Advance ?? payslip?.advance_deduction ?? 0);

      const targetLoanId = deductionHist?.loan_id || (loanHistories || [])[0]?.loan_id;

      let loan = null;
      if (targetLoanId) {
        const { data } = await (supabase as any)
          .from("employee_loans")
          .select("*")
          .eq("id", targetLoanId)
          .maybeSingle();
        loan = data;
      }

      if (!loan) {
        const { data: activeLoan } = await (supabase as any)
          .from("employee_loans")
          .select("*")
          .or(`emp_code.eq.${empCode},emp_code.eq.${unpadded},emp_code.eq.${padded}`)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        loan = activeLoan;
      }

      if (loan && (deductionHist || advDeduction > 0)) {
        const { data: allHist } = await (supabase as any)
          .from("employee_loan_history")
          .select("deduction_amount, is_freeze, created_at")
          .eq("loan_id", loan.id);

        const relevantHist = deductionHist?.created_at
          ? (allHist || []).filter((h: any) => new Date(h.created_at).getTime() <= new Date(deductionHist.created_at).getTime())
          : (allHist || []);

        const totalLoanAmt = Number(loan.loan_amount || 0);
        const monthlyEMI = Number(loan.deduction_amount || 0);
        const outstandingBal = deductionHist?.balance !== undefined && deductionHist?.balance !== null
          ? Number(deductionHist.balance)
          : Math.max(0, totalLoanAmt - (relevantHist || []).reduce((acc: number, h: any) => acc + (Number(h.deduction_amount) || 0), 0));

        const monthsCompleted = (relevantHist || []).reduce((acc: number, h: any) => {
          if (h.is_freeze || !h.deduction_amount) return acc;
          const amt = Number(h.deduction_amount);
          if (amt > 0) return acc + 1;
          if (amt < 0) return acc - 1;
          return acc;
        }, 0);

        return {
          date: deductionHist?.date || (payslip.created_at ? new Date(payslip.created_at).toLocaleDateString() : new Date().toLocaleDateString()),
          totalAmt: totalLoanAmt,
          outstandingBalance: Math.max(0, outstandingBal),
          totalMonth: monthlyEMI > 0 ? Math.ceil(totalLoanAmt / monthlyEMI) : 1,
          monthsCompleted: Math.max(0, monthsCompleted),
          emi: monthlyEMI,
          isSkipped: !!deductionHist?.is_freeze,
          reason: deductionHist?.is_freeze 
            ? (deductionHist.reason || "").replace(/\.?\s*Reason:\s*/i, " - ").trim() 
            : undefined
        };
      }
      return null;
    }
  });

  const pdfInput = useMemo<VMEPayslipInput | null>(() => {
    if (!payslip || !employee) return null;
    const grossPay = payslip.gross_pay || payslip.gross_salary || 0;
    const netPay = payslip.net_pay || payslip.net_salary || 0;
    const payableDays = payslip.payable_days || payslip.paid_days || 30;

    const rawEarnings = { ...((payslip.earnings_snapshot || payslip.earnings_json || payslip.earnings || { Basic: grossPay * 0.5, HRA: grossPay * 0.3, Conveyance: grossPay * 0.2 }) as Record<string, number>) };
    
    // For VME staff, if it's an old record with "OT Allowance", rename it to "PLI"
    if ((payslip.employee_type || employee?.category) === "staff" && rawEarnings["OT Allowance"] !== undefined && rawEarnings["PLI"] === undefined) {
      rawEarnings["PLI"] = rawEarnings["OT Allowance"];
      delete rawEarnings["OT Allowance"];
    }
    const rawDeductions = (payslip.deductions_snapshot || payslip.deductions_json || payslip.deductions || {}) as Record<string, any>;

    const metaKeys = new Set(["is_skipped_loan", "skip_loan_reason", "isSkippingLoan", "skipReason", "skip_loan_status"]);

    const getFixedEarning = (label: string) => {
      if (!salaryStructure) return Number(rawEarnings[label] || 0);
      switch (label) {
        case "Basic Salary": return Number(salaryStructure.basic_salary || 0);
        case "HRA": return Number(salaryStructure.hra || 0);
        case "Medical Allowance": return Number(salaryStructure.medical_allowance || 0);
        case "Travelling Allowance": return Number(salaryStructure.travel_allowance || 0);
        case "Special Allowance": return Number(salaryStructure.special_allowance || 0);
        default: return Number(rawEarnings[label] || 0);
      }
    };

    const getFixedDeduction = (label: string) => {
      if (label === "Advance" && loanData?.emi) {
        return loanData.isSkipped ? 0 : loanData.emi;
      }
      if (!salaryStructure) return Number(rawDeductions[label] || 0);
      switch (label) {
        case "Professional Tax": return Number(salaryStructure.professional_tax || 0);
        case "EPF": return Number(salaryStructure.epf_deduction || 0);
        case "ESI": return Number(salaryStructure.esi_deduction || 0);
        case "Advance": return Number(salaryStructure.advance_deduction || 0);
        default: return Number(rawDeductions[label] || 0);
      }
    };

    const earningsRows = Object.entries(rawEarnings)
      .filter(([label]) => !metaKeys.has(label))
      .map(([label, val]) => ({
        label,
        fixed: getFixedEarning(label),
        actual: Number(val) || 0,
      }));

    const deductionRows = Object.entries(rawDeductions)
      .filter(([label, val]) => !metaKeys.has(label) && typeof val !== "boolean" && typeof val !== "object")
      .map(([label, val]) => ({
        label,
        fixed: getFixedDeduction(label),
        actual: Number(val) || 0,
      }));

    const totalEarningsFixed = earningsRows.reduce((s, r) => s + r.fixed, 0);
    const totalDeductionsFixed = deductionRows.reduce((s, r) => s + r.fixed, 0);
    const totalEarningsActual = earningsRows.reduce((s, r) => s + r.actual, 0);
    const totalDeductionsActual = deductionRows.reduce((s, r) => s + r.actual, 0);

    const empFullName =
      dbStaff?.name ||
      employee?.raw?.name ||
      apiEmployee?.first_name ||
      apiEmployee?.full_name ||
      employee?.full_name ||
      "Employee Name";

    const empDesignation =
      dbStaff?.designation ||
      employee?.raw?.designation ||
      employee?.designation ||
      apiEmployee?.designation ||
      "Staff";

    const rawDept =
      dbStaff?.department ||
      employee?.raw?.department ||
      (typeof employee?.department === "object"
        ? (employee?.department?.dept_name || employee?.department?.name)
        : employee?.department) ||
      (typeof apiEmployee?.department === "object"
        ? (apiEmployee?.department?.dept_name || apiEmployee?.department?.name)
        : apiEmployee?.department) ||
      apiEmployee?.dept_name ||
      "-";
    let empDepartment = (typeof rawDept === "string" ? rawDept.trim() : String(rawDept || "")).trim() || "-";
    if (empDepartment.toLowerCase() === "quality") {
      empDepartment = "QC Lab";
    }

    const empHireDate =
      dbStaff?.doj ||
      employee?.raw?.doj ||
      apiEmployee?.hire_date ||
      employee?.hire_date ||
      employee?.date_of_joining ||
      "-";

    const empLocation =
      dbStaff?.location ||
      employee?.raw?.location ||
      apiEmployee?.area_name ||
      employee?.area_name ||
      employee?.work_location ||
      "-";

    return {
      employee: {
        employee_id: employee?.employee_id || "EMP-101",
        full_name: empFullName,
        designation: empDesignation,
        department: empDepartment,
        date_of_joining: empHireDate,
        work_location: empLocation,
        pan: bankDetails?.pan_number || dbStaff?.pan_number || employee?.raw?.pan_number || apiEmployee?.pan || employee?.pan || "-",
        uan: bankDetails?.uan_number || dbStaff?.uan_number || employee?.raw?.uan_number || apiEmployee?.uan || "-",
        pf_account: bankDetails?.epf_number || dbStaff?.epf_number || "-",
        esi_no: bankDetails?.esi_number || dbStaff?.esi_number || "-",
        aadhar: bankDetails?.aadhar_number || dbStaff?.aadhar_number || employee?.raw?.aadhar_number || apiEmployee?.aadhar || employee?.aadhar || "-",
        bank_account: bankDetails?.account_number || dbStaff?.account_number || employee?.raw?.account_number || apiEmployee?.bank_account || employee?.bank_account || "-",
        bank_name: bankDetails?.bank_name || dbStaff?.bank_name || employee?.raw?.bank_name || apiEmployee?.bank_name || "-",
        ifsc: bankDetails?.ifsc_code || dbStaff?.ifsc_code || employee?.raw?.ifsc_code || apiEmployee?.ifsc || employee?.ifsc || "-",
        category: payslip.employee_type || employee?.category || "staff",
      },
      period: {
        month: payslip.run?.run_month || payslip.month || 6,
        year: payslip.run?.run_year || payslip.year || 2026,
      },
      paid_days: payableDays,
      lop_days: payslip.lop_days || 0,
      earnings: earningsRows,
      deductions: deductionRows,
      total_earnings_fixed: totalEarningsFixed,
      total_earnings_actual: totalEarningsActual,
      total_deductions_fixed: totalDeductionsFixed,
      total_deductions_actual: totalDeductionsActual,
      net_amount: netPay,
      loanDetails: loanData || undefined,
    };
  }, [payslip, employee, salaryStructure, bankDetails, loanData, dbStaff, apiEmployee]);

  useEffect(() => {
    if (isOpen && pdfInput) {
      const generate = async () => {
        const url = await downloadVMEPayslipPdf({ ...pdfInput, returnBlobUrl: true });
        setPdfUrl(url as unknown as string);
      };
      generate();
    }
  }, [isOpen, pdfInput]);

  const handleDownloadPdf = () => {
    if (pdfInput) {
      downloadVMEPayslipPdf(pdfInput);
    }
  };

  const handlePrintPdf = () => {
    if (pdfInput) {
      downloadVMEPayslipPdf({ ...pdfInput, print: true });
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-5xl bg-card border-border p-0 h-[90vh] flex flex-col overflow-hidden">
        <DialogHeader className="p-4 border-b border-border sr-only">
          <DialogTitle>View Payslip PDF</DialogTitle>
          <DialogDescription>Preview the original PDF payslip</DialogDescription>
        </DialogHeader>

        <div className="flex-1 bg-muted/20 relative">
          {pdfUrl ? (
            <iframe src={pdfUrl} className="w-full h-full border-0" title="Payslip Preview" />
          ) : (
            <div className="absolute inset-0 flex flex-col items-center justify-center text-muted-foreground gap-3">
              <Loader2 className="w-8 h-8 animate-spin" />
              <p className="text-sm font-medium">Generating payslip preview...</p>
            </div>
          )}
        </div>
        <div className="p-3 border-t border-border flex justify-end gap-2">
          <Button variant="outline" onClick={handlePrintPdf} className="gap-1.5 h-9">
            <Printer className="w-4 h-4" /> Print
          </Button>
          <Button onClick={handleDownloadPdf} className="gap-1.5 h-9">
            <FileDown className="w-4 h-4" /> Download PDF
          </Button>
          <Button variant="outline" onClick={onClose} className="h-9">Close</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
