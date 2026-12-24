import React, { useState, useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Loader2, Save, ExternalLink } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { throwIfSaveFailed } from "@/lib/db-errors";
import { saveSalaryDetails } from "@/lib/employee-financials";
import { toast } from "sonner";
import { BankDetailsForm, BankDetailsData } from "./BankDetailsForm";
import { SalaryDetailsForm, SalaryDetailsData } from "./SalaryDetailsForm";
import { LoanDetailsTab } from "./LoanDetailsTab";
import bcrypt from 'bcryptjs';

interface EmployeeFinancialsModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  empCode: string;
  empName: string;
}

const defaultBankData: BankDetailsData = {
  pan_number: "", uan_number: "", epf_number: "", esi_number: "", 
  bank_name: "", account_number: "", branch: "", ifsc_code: ""
};

const defaultSalaryData: SalaryDetailsData = {
  fixed_salary: 0, basic_salary: 0, hra: 0, medical_allowance: 0, 
  travel_allowance: 0, special_allowance: 0, epf_deduction: 0, 
  esi_deduction: 0, professional_tax: 0, advance_deduction: 0, final_salary: 0
};

export function EmployeeFinancialsModal({ open, onOpenChange, empCode, empName }: EmployeeFinancialsModalProps) {
  const queryClient = useQueryClient();
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  
  const [bankData, setBankData] = useState<BankDetailsData>(defaultBankData);
  const [salaryData, setSalaryData] = useState<SalaryDetailsData>(defaultSalaryData);
  const [salaryHistory, setSalaryHistory] = useState<any[]>([]);
  const [isIncrementing, setIsIncrementing] = useState(false);
  const [isEditingSalary, setIsEditingSalary] = useState(false);

  useEffect(() => {
    if (open && empCode) {
      loadData();
    }
  }, [open, empCode]);

  const loadData = async () => {
    setLoading(true);
    try {
      // Ensure employee_code entry exists without overwriting passwords
      await supabase.from("employee_code" as any).upsert({ emp_code: empCode }, { onConflict: "emp_code", ignoreDuplicates: true });

      // Load Bank & Salary from vme_staff first, or blue_collar_employees / vme_management
      const unpadded = !isNaN(Number(empCode)) ? String(parseInt(empCode, 10)) : empCode;
      const padded = !isNaN(Number(empCode)) ? String(parseInt(empCode, 10)).padStart(5, '0') : empCode;

      const { data: vmeStaffData, error: staffErr } = await supabase
        .from("vme_staff" as any)
        .select("*")
        .or(`emp_id.eq.${empCode},emp_id.eq.${unpadded},emp_id.eq.${padded}`)
        .maybeSingle();

      const { data: bcData, error: bcErr } = !vmeStaffData ? await supabase
        .from("blue_collar_employees" as any)
        .select("*")
        .or(`emp_id.eq.${empCode},emp_id.eq.${unpadded},emp_id.eq.${padded}`)
        .maybeSingle() : { data: null, error: null };

      const { data: mgmtData, error: mgmtErr } = !vmeStaffData && !bcData ? await supabase
        .from("vme_management" as any)
        .select("*")
        .or(`emp_id.eq.${empCode},emp_id.eq.${unpadded},emp_id.eq.${padded}`)
        .maybeSingle() : { data: null, error: null };

      if (staffErr || bcErr || mgmtErr) throw staffErr || bcErr || mgmtErr;

      const directEmp = (vmeStaffData || bcData || mgmtData) as any;

      // Load Bank from employee_bank_details
      const { data: bData, error: bankErr } = await supabase
        .from("employee_bank_details" as any)
        .select("*")
        .eq("emp_code", empCode)
        .maybeSingle();
      
      if (bankErr) throw bankErr;
      const staff = vmeStaffData as any;
      
      if (directEmp && (directEmp.bank_name || directEmp.account_number || directEmp.ifsc_code || directEmp.pan_number)) {
        setBankData({
          pan_number: directEmp.pan_number || (bData as any)?.pan_number || "",
          uan_number: directEmp.uan_number || (bData as any)?.uan_number || "",
          epf_number: directEmp.epf_number || (bData as any)?.epf_number || "",
          esi_number: directEmp.esi_number || (bData as any)?.esi_number || "",
          bank_name: directEmp.bank_name || (bData as any)?.bank_name || "",
          account_number: directEmp.account_number || (bData as any)?.account_number || "",
          branch: directEmp.branch || (bData as any)?.branch || "",
          ifsc_code: directEmp.ifsc_code || (bData as any)?.ifsc_code || "",
        });
      } else if (bData) {
        setBankData(bData as unknown as BankDetailsData);
      } else {
        setBankData(defaultBankData);
      }

      // Load active loan deduction
      let activeLoanDeduction = 0;
      const { data: loanData, error: loanErr } = await supabase
        .from("employee_loans" as any)
        .select("deduction_amount, is_freeze")
        .eq("emp_code", empCode)
        .eq("status", "active")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (loanErr) throw loanErr;
      if (loanData && !(loanData as any).is_freeze) {
        activeLoanDeduction = Number((loanData as any).deduction_amount) || 0;
      }

      // Load Legacy Salary (for history)
      const { data: sData, error: salaryErr } = await supabase
        .from("employee_salary_details" as any)
        .select("*")
        .eq("emp_code", empCode)
        .eq("is_active", true)
        .maybeSingle();
      
      if (salaryErr) throw salaryErr;
      const s = sData as any;
      
      if (staff && (staff.fixed_salary !== null || staff.basic_salary !== null)) {
        setSalaryData({
          id: s?.id,
          effective_from: staff.effective_from || s?.effective_from || new Date().toISOString().split('T')[0],
          fixed_salary: Number(staff.fixed_salary) || 0,
          basic_salary: Number(staff.basic_salary) || 0,
          hra: Number(staff.hra) || 0,
          medical_allowance: Number(staff.medical_allowance) || 0,
          travel_allowance: Number(staff.travelling_allowance ?? staff.travel_allowance) || 0,
          special_allowance: Number(staff.special_allowance) || 0,
          epf_deduction: Number(staff.epf_deduction ?? s?.epf_deduction) || 0,
          esi_deduction: Number(staff.esi_deduction ?? s?.esi_deduction) || 0,
          professional_tax: Math.abs(Number(staff.professional_tax ?? s?.professional_tax)) || 0,
          advance_deduction: activeLoanDeduction,
          final_salary: Number(staff.final_salary ?? s?.final_salary) || 0,
        });
        setIsEditingSalary(false);
      } else if (sData) {
        (sData as any).advance_deduction = activeLoanDeduction;
        setSalaryData(sData as unknown as SalaryDetailsData);
        setIsEditingSalary(false);
      } else {
        const d = { ...defaultSalaryData, advance_deduction: activeLoanDeduction };
        setSalaryData(d);
        setIsEditingSalary(true);
      }
      
      // Load All Salary History
      const { data: historyData, error: historyErr } = await supabase
        .from("employee_salary_details" as any)
        .select("*")
        .eq("emp_code", empCode)
        .order("created_at", { ascending: false });
        
      if (historyErr) throw historyErr;
      setSalaryHistory(historyData || []);
      setIsIncrementing(false);

    } catch (err: any) {
      console.error("Error loading financials:", err);
      toast.error("Failed to load employee details.");
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      // Ensure employee_code entry exists without modifying passwords
      throwIfSaveFailed(
        await supabase
          .from("employee_code" as any)
          .upsert({ emp_code: empCode }, { onConflict: "emp_code", ignoreDuplicates: true }),
        "the employee code"
      );

      // Upsert into vme_staff table (Primary master for salary & financials)
      const unpadded = !isNaN(Number(empCode)) ? String(parseInt(empCode, 10)) : empCode;
      const padded = !isNaN(Number(empCode)) ? String(parseInt(empCode, 10)).padStart(5, '0') : empCode;

      const vmeStaffPayload: any = {
        fixed_salary: Number(salaryData.fixed_salary) || 0,
        basic_salary: Number(salaryData.basic_salary) || 0,
        hra: Number(salaryData.hra) || 0,
        medical_allowance: Number(salaryData.medical_allowance) || 0,
        travelling_allowance: Number(salaryData.travel_allowance) || 0,
        special_allowance: Number(salaryData.special_allowance) || 0,
        epf_deduction: Number(salaryData.epf_deduction) || 0,
        esi_deduction: Number(salaryData.esi_deduction) || 0,
        professional_tax: Number(salaryData.professional_tax) || 0,
        final_salary: Number(salaryData.final_salary) || 0,
        gross_salary: Number(salaryData.fixed_salary) || 0,
        effective_from: salaryData.effective_from || new Date().toISOString().split('T')[0],
        
        // Bank details
        bank_name: bankData.bank_name || null,
        account_number: bankData.account_number || null,
        branch: bankData.branch || null,
        ifsc_code: bankData.ifsc_code || null,
        pan_number: bankData.pan_number || null,
        uan_number: bankData.uan_number || null,
        esi_number: bankData.esi_number || null,
      };

      const { data: vmeStaffRow, error: staffRowErr } = await supabase
        .from("vme_staff" as any)
        .select("id, emp_id")
        .or(`emp_id.eq.${empCode},emp_id.eq.${unpadded},emp_id.eq.${padded}`)
        .maybeSingle();

      const { data: bcRow, error: bcRowErr } = !vmeStaffRow ? await supabase
        .from("blue_collar_employees" as any)
        .select("id, emp_id")
        .or(`emp_id.eq.${empCode},emp_id.eq.${unpadded},emp_id.eq.${padded}`)
        .maybeSingle() : { data: null, error: null };

      const { data: mgmtRow, error: mgmtRowErr } = !vmeStaffRow && !bcRow ? await supabase
        .from("vme_management" as any)
        .select("id, emp_id")
        .or(`emp_id.eq.${empCode},emp_id.eq.${unpadded},emp_id.eq.${padded}`)
        .maybeSingle() : { data: null, error: null };

      // A failed lookup must stop here, or the employee would be added again as staff
      throwIfSaveFailed({ error: staffRowErr || bcRowErr || mgmtRowErr }, "the employee details");

      const staffRow = vmeStaffRow as any;
      let saved: { error: any } = { error: null };
      if (staffRow?.id) {
        saved = await supabase
          .from("vme_staff" as any)
          .update(vmeStaffPayload)
          .eq("id", staffRow.id);
      } else if ((bcRow as any)?.id) {
        saved = await supabase
          .from("blue_collar_employees" as any)
          .update({
            bank_name: bankData.bank_name || null,
            account_number: bankData.account_number || null,
            branch: bankData.branch || null,
            ifsc_code: bankData.ifsc_code || null,
            pan_number: bankData.pan_number || null,
          })
          .eq("id", (bcRow as any).id);
      } else if ((mgmtRow as any)?.id) {
        // Bank details of management are saved only in employee_bank_details (below):
        // every signed-in user can read vme_management.
      } else {
        saved = await supabase
          .from("vme_staff" as any)
          .insert({
            emp_id: padded,
            name: empName,
            status: 'Active',
            ...vmeStaffPayload,
          });
      }

      throwIfSaveFailed(saved, "the employee details");

      // Bank details (readable only by HR Admin, Admin and the employee)
      throwIfSaveFailed(
        await supabase
          .from("employee_bank_details" as any)
          .upsert({ ...bankData, emp_code: empCode }),
        "the bank details"
      );

      // This dialog edits bank and loan details, so never create an all-zero salary record
      if ((salaryData as any).id || Number(salaryData.fixed_salary) > 0) {
        await saveSalaryDetails(empCode, salaryData as any, isIncrementing);
      }

      toast.success("Details saved successfully!");
      setIsEditingSalary(false);
      setIsIncrementing(false);
      queryClient.invalidateQueries({ queryKey: ["latest_loan"] });
      queryClient.invalidateQueries({ queryKey: ["salary_structure"] });
      queryClient.invalidateQueries({ queryKey: ["salary_structure_vme_staff"] });
      queryClient.invalidateQueries({ queryKey: ["vme_staff"] });
      queryClient.invalidateQueries({ queryKey: ["blue_collar_employees"] });
      queryClient.invalidateQueries({ queryKey: ["vme_management"] });
      queryClient.invalidateQueries({ queryKey: ["db_employees"] });
      queryClient.invalidateQueries({ queryKey: ["employees"] });
      await loadData();
    } catch (err: any) {
      console.error("Error saving financials:", err);
      toast.error(err.message || "Failed to save details.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center justify-between pr-6">
            <DialogTitle>Financials - {empName} ({empCode})</DialogTitle>
            <Link
              to="/hr/salary-master"
              className="text-xs text-primary hover:underline flex items-center gap-1 font-medium"
              onClick={() => onOpenChange(false)}
            >
              Open in Salary Master
              <ExternalLink className="w-3 h-3" />
            </Link>
          </div>
        </DialogHeader>

        {loading ? (
          <div className="py-12 flex justify-center items-center flex-col text-muted-foreground">
            <Loader2 className="w-8 h-8 animate-spin mb-2" />
            <p>Loading details...</p>
          </div>
        ) : (
          <Tabs defaultValue="bank" className="w-full mt-4">
            <TabsList className="w-full grid grid-cols-2">
              <TabsTrigger value="bank">Bank Details</TabsTrigger>
              <TabsTrigger value="loan">Loan Details</TabsTrigger>
            </TabsList>
            
            <div className="py-4 border-t mt-4">
              <TabsContent value="bank" className="m-0 focus-visible:outline-none">
                <BankDetailsForm data={bankData} onChange={setBankData} />
              </TabsContent>

              <TabsContent value="loan" className="m-0 focus-visible:outline-none">
                <LoanDetailsTab empCode={empCode} />
              </TabsContent>
            </div>
          </Tabs>
        )}

        <DialogFooter className="mt-6 gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            Close
          </Button>
          <Button onClick={handleSave} disabled={saving || loading} className="gap-2">
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            Save Details
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
