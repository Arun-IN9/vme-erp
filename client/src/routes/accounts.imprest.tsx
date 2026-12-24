import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState, useMemo, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  ColumnFilterHeader,
  applyColumnFilters,
  emptyColumnFilterState,
  type ColumnFilterState,
} from "@/components/ui/column-filter";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import ExcelJS from "exceljs";
import pkg from "file-saver";
const { saveAs } = pkg;
import {
  Wallet,
  Landmark,
  Building2,
  User,
  Users,
  Search,
  CheckCircle2,
  Clock,
  Printer,
  Eye,
  Trash2,
  CreditCard,
  Banknote,
  Send,
  Calendar,
  Check,
  ChevronsUpDown,
  AlertCircle,
  Hash,
  IndianRupee,
  Layers,
  ChevronLeft,
  ChevronRight,
  Plus,
  ArrowLeft,
  Receipt,
  FileSpreadsheet,
  Briefcase,
  SlidersHorizontal,
  X,
  PieChart,
  FolderGit2,
  FileText,
  AlertTriangle,
  Download,
} from "lucide-react";
import {
  BankAccount,
  LOCAL_BANK_ACCOUNTS_KEY,
  maskAccountNumber,
} from "@/lib/bank-voucher-types";
import {
  ImprestRecord,
  ImprestPaymentMode,
  ImprestExpenseBill,
  StaffMember,
  fetchImprestRecords,
  saveImprestRecord,
  deleteImprestRecord,
  addExpenseBillToImprest,
  removeExpenseBillFromImprest,
  calculateImprestTotals,
  generateNextImprestNo,
  numberToWordsIndian,
  formatINR,
  formatDateDMY,
  EXPENSE_HEAD_OPTIONS,
} from "@/lib/imprest-types";

export const Route = createFileRoute("/accounts/imprest")({
  head: () => ({
    meta: [
      { title: "Staff Imprest & Expense Master · Precast ERP" },
      {
        name: "description",
        content: "Master management for staff imprest advances, project expense bills, and real-time cash balance tracking.",
      },
    ],
  }),
  component: AccountsImprestPage,
});

export function AccountsImprestPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();

  // Active view tab: "list" (Master Dashboard) or "create" (New Advance)
  const [activeTab, setActiveTab] = useState<"list" | "create">("list");

  // Master Dashboard view modes:
  // "vouchers": All individual transactions
  // "staff_master": Consolidated summary grouped by Person / Staff
  // "project_master": Consolidated summary grouped by Project / Order
  const [viewMode, setViewMode] = useState<"vouchers" | "staff_master" | "project_master">("vouchers");

  // Multi-angle master filters
  const [globalSearch, setGlobalSearch] = useState("");
  const [filterStaff, setFilterStaff] = useState<string>("all");
  const [filterProject, setFilterProject] = useState<string>("all");
  const [filterStatus, setFilterStatus] = useState<string>("all"); // "all" | "unspent" | "partial" | "settled" | "excess"

  // Table pagination & column filter states
  const [colState, setColState] = useState<ColumnFilterState>(emptyColumnFilterState);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState<string>("all");

  const handleColFilterChange = (next: ColumnFilterState) => {
    setColState(next);
    setCurrentPage(1);
  };

  // Modals
  const [selectedForView, setSelectedForView] = useState<ImprestRecord | null>(null);
  const [settlingRecord, setSettlingRecord] = useState<ImprestRecord | null>(null);
  const [settleDate, setSettleDate] = useState(new Date().toISOString().split("T")[0]);
  const [settleRemarks, setSettleRemarks] = useState("");

  // Multi-Member Selection for Imprest Report Export
  const [selectedStaffKeys, setSelectedStaffKeys] = useState<string[]>([]);
  const [selectedVoucherIds, setSelectedVoucherIds] = useState<string[]>([]);
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);

  // Expense Bills Dialog
  const [activeBillsRecord, setActiveBillsRecord] = useState<ImprestRecord | null>(null);
  const [billDate, setBillDate] = useState(new Date().toISOString().split("T")[0]);
  const [billNo, setBillNo] = useState("");
  const [expenseHead, setExpenseHead] = useState(EXPENSE_HEAD_OPTIONS[0]);
  const [billDescription, setBillDescription] = useState("");
  const [billAmount, setBillAmount] = useState("");
  const [isSavingBill, setIsSavingBill] = useState(false);

  // ==========================================
  // 1. Fetch Staff from vme_staff & bank details
  // ==========================================
  const { data: staffList = [], isLoading: isLoadingStaff } = useQuery<StaffMember[]>({
    queryKey: ["vme_staff_for_imprest"],
    queryFn: async () => {
      let rawStaff: any[] = [];
      try {
        const { data, error } = await (supabase as any)
          .from("vme_staff")
          .select("*")
          .order("emp_id", { ascending: true });
        if (!error && Array.isArray(data)) {
          rawStaff = data;
        }
      } catch (err) {
        console.warn("Could not query vme_staff:", err);
      }

      // Fallback employee_bank_details
      let bankDetailsMap = new Map<string, any>();
      try {
        const { data: bData } = await (supabase as any)
          .from("employee_bank_details")
          .select("*");
        if (Array.isArray(bData)) {
          bData.forEach((b) => {
            if (b.emp_code) {
              bankDetailsMap.set(String(b.emp_code).trim().toLowerCase(), b);
            }
          });
        }
      } catch {}

      const list = rawStaff.map((s: any): StaffMember => {
        const empCode = String(s.emp_id || "").trim();
        const b = bankDetailsMap.get(empCode.toLowerCase()) || {};

        return {
          id: s.id || empCode,
          emp_id: empCode,
          name: s.name || s.emp_id || "Unknown Staff",
          department: s.department || "General",
          designation: s.designation || "Staff",
          phone: s.mobile || s.phone || "",
          mobile: s.mobile || s.phone || "",
          email: s.email || "",
          location: s.location || s.working_location || "",
          bank_name: s.bank_name || b.bank_name || "",
          account_number: s.account_number || s.account_no || b.account_number || "",
          branch: s.branch || b.branch || "",
          ifsc_code: s.ifsc_code || b.ifsc_code || "",
          upi_id: s.upi_id || b.upi_id || "",
          pan_number: s.pan_number || b.pan_number || "",
        };
      });

      // Ensure Arun Kumar is in staff list if not present
      if (!list.some((s) => s.emp_id === "EMP-104" || s.name.toLowerCase().includes("arun"))) {
        list.unshift({
          id: "staff-arun",
          emp_id: "EMP-104",
          name: "Arun Kumar",
          department: "Site Execution",
          designation: "Site Engineer",
          bank_name: "State Bank of India (SBI)",
          account_number: "XXXX-XXXX-4921",
          branch: "Kovilambakkam",
          ifsc_code: "SBIN0007812",
          upi_id: "arunkumar@oksbi",
        });
      }

      return list;
    },
  });

  // ==========================================
  // 2. Fetch Projects / Work Orders
  // ==========================================
  const { data: projectList = [] } = useQuery<{ id: string; project_code: string; project_name: string }[]>({
    queryKey: ["projects_for_imprest"],
    queryFn: async () => {
      let list: { id: string; project_code: string; project_name: string }[] = [];
      try {
        const { data, error } = await supabase
          .from("project_master")
          .select("id, project_code, project_name")
          .order("project_name");
        if (!error && Array.isArray(data) && data.length > 0) {
          list = data.map((p: any) => ({
            id: p.id || p.project_code,
            project_code: p.project_code || p.id,
            project_name: p.project_name || p.project_code || "Unnamed Project",
          }));
        }
      } catch {}

      // Fallback standard precast projects
      const defaults = [
        { id: "PR-2024-001", project_code: "PR-2024-001", project_name: "Metro Depot Package 3" },
        { id: "PR-2024-002", project_code: "PR-2024-002", project_name: "Water Tank & Sump Installation" },
        { id: "PR-2024-003", project_code: "PR-2024-003", project_name: "Precast Stormwater Drain Line" },
        { id: "PR-2024-004", project_code: "PR-2024-004", project_name: "Commercial IT Park Tower B" },
        { id: "PR-2024-005", project_code: "PR-2024-005", project_name: "Precast Compound Wall Project" },
        { id: "HO-GEN", project_code: "HO-GEN", project_name: "Head Office & Yard Overhead" },
      ];
      defaults.forEach((dp) => {
        if (!list.some((p) => p.project_code === dp.project_code)) {
          list.push(dp);
        }
      });

      return list;
    },
  });

  // ==========================================
  // 3. Fetch Company Bank Accounts
  // ==========================================
  const { data: companyBanks = [] } = useQuery<BankAccount[], Error>({
    queryKey: ["company_banks_for_imprest"],
    queryFn: async (): Promise<BankAccount[]> => {
      try {
        const { data, error } = await (supabase as any)
          .from("bank_master")
          .select("*")
          .order("bank_name");
        if (!error && Array.isArray(data) && data.length > 0) {
          return data.filter((b: any) => b.status !== "Inactive");
        }
      } catch {}

      return [];
    },
  });

  // ==========================================
  // 4. Fetch Imprest Records
  // ==========================================
  const {
    data: imprestRecords = [],
    isLoading: isLoadingImprest,
    refetch: refetchImprest,
  } = useQuery<ImprestRecord[]>({
    queryKey: ["accounts_imprest_all"],
    queryFn: fetchImprestRecords,
  });

  // Sync activeBillsRecord if records refetched
  useEffect(() => {
    if (activeBillsRecord) {
      const match = imprestRecords.find((r) => r.id === activeBillsRecord.id || r.imprest_no === activeBillsRecord.imprest_no);
      if (match) {
        setActiveBillsRecord(match);
      }
    }
  }, [imprestRecords]);

  // ==========================================
  // CREATE IMPREST FORM STATE
  // ==========================================
  const [selectedStaff, setSelectedStaff] = useState<StaffMember | null>(null);
  const [staffSearchQuery, setStaffSearchQuery] = useState("");
  const [isStaffDropdownOpen, setIsStaffDropdownOpen] = useState(false);

  // Project / Allocation Selection
  const [allocationTab, setAllocationTab] = useState<"project" | "non_project">("project");
  const [selectedProjectCode, setSelectedProjectCode] = useState<string>("");
  const [nonProjectNarration, setNonProjectNarration] = useState<string>("");

  // Form Fields
  const [txnDate, setTxnDate] = useState(new Date().toISOString().split("T")[0]);
  const [amount, setAmount] = useState<string>("");
  const [companyBankId, setCompanyBankId] = useState<string>("");
  const [paymentMode, setPaymentMode] = useState<ImprestPaymentMode>("NEFT");
  const [purpose, setPurpose] = useState<string>("");
  const [remarks, setRemarks] = useState<string>("");

  // Mode Specific Fields
  const [refNo, setRefNo] = useState<string>("");
  const [chequeNo, setChequeNo] = useState<string>("");
  const [chequeDate, setChequeDate] = useState<string>(new Date().toISOString().split("T")[0]);
  const [chequeType, setChequeType] = useState<string>("A/C PAYEE");
  const [cashVoucherNo, setCashVoucherNo] = useState<string>("");
  const [handedOverBy, setHandedOverBy] = useState<string>("Accounts Dept");
  const [handedOverTo, setHandedOverTo] = useState<string>("");

  // Editable staff payment target fields
  const [targetBankName, setTargetBankName] = useState("");
  const [targetAccountNo, setTargetAccountNo] = useState("");
  const [targetIfsc, setTargetIfsc] = useState("");
  const [targetBranch, setTargetBranch] = useState("");
  const [targetUpiId, setTargetUpiId] = useState("");

  const handleSelectStaff = (staff: StaffMember) => {
    setSelectedStaff(staff);
    setTargetBankName(staff.bank_name || "");
    setTargetAccountNo(staff.account_number || "");
    setTargetIfsc(staff.ifsc_code || "");
    setTargetBranch(staff.branch || "");
    setTargetUpiId(staff.upi_id || "");
    setHandedOverTo(staff.name);
    setIsStaffDropdownOpen(false);
    setStaffSearchQuery("");
  };

  const filteredStaffList = useMemo(() => {
    if (!staffSearchQuery.trim()) return staffList.slice(0, 30);
    const q = staffSearchQuery.toLowerCase().trim();
    return staffList
      .filter(
        (s) =>
          s.name.toLowerCase().includes(q) ||
          s.emp_id.toLowerCase().includes(q) ||
          (s.department && s.department.toLowerCase().includes(q))
      )
      .slice(0, 50);
  }, [staffList, staffSearchQuery]);

  const selectedCompanyBank = useMemo(() => {
    return companyBanks.find((b) => b.id === companyBankId);
  }, [companyBanks, companyBankId]);

  const parsedAmount = parseFloat(amount) || 0;
  const amountWordsPreview = useMemo(() => {
    if (!parsedAmount || parsedAmount <= 0) return "";
    return numberToWordsIndian(parsedAmount);
  }, [parsedAmount]);

  const handleResetForm = () => {
    setSelectedStaff(null);
    setAllocationTab("project");
    setSelectedProjectCode("");
    setNonProjectNarration("");
    setAmount("");
    setPurpose("");
    setRemarks("");
    setRefNo("");
    setChequeNo("");
    setCashVoucherNo("");
    setTargetBankName("");
    setTargetAccountNo("");
    setTargetIfsc("");
    setTargetBranch("");
    setTargetUpiId("");
  };

  // ==========================================
  // MUTATION: Save New Imprest Advance
  // ==========================================
  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!selectedStaff) {
        throw new Error("Please select a staff member from the employee list.");
      }
      if (!parsedAmount || parsedAmount <= 0) {
        throw new Error("Please enter a valid imprest amount greater than zero.");
      }
      if (!txnDate) {
        throw new Error("Please specify the disbursement date.");
      }
      if (paymentMode !== "CASH" && !companyBankId && companyBanks.length > 0) {
        throw new Error("Please select the Company Bank account used for disbursement.");
      }

      if ((paymentMode === "NEFT" || paymentMode === "RTGS") && !refNo.trim()) {
        throw new Error("Please enter the UTR / Transfer Reference Number for NEFT/RTGS.");
      }
      if (paymentMode === "UPI" && !refNo.trim()) {
        throw new Error("Please enter the UPI Transaction Reference / ID.");
      }
      if (paymentMode === "CHEQUE" && !chequeNo.trim()) {
        throw new Error("Please enter the Cheque Number.");
      }

      // Allocation validation & resolution
      let projId = "NON_PROJECT";
      let projCode = "NON_PROJECT";
      let projName = "Non-Project / General";
      let finalPurpose = purpose.trim();

      if (allocationTab === "project") {
        if (!selectedProjectCode) {
          throw new Error("Please select a Precast Project / Work Order from the list.");
        }
        const found = projectList.find((p) => p.project_code === selectedProjectCode);
        if (found) {
          projId = found.id;
          projCode = found.project_code;
          projName = found.project_name;
          if (!finalPurpose) {
            finalPurpose = `Imprest for ${found.project_name}`;
          }
        }
      } else {
        if (!nonProjectNarration.trim()) {
          throw new Error("Please enter a short description or purpose for this non-project imprest.");
        }
        finalPurpose = nonProjectNarration.trim();
      }

      const imprestNo = generateNextImprestNo(imprestRecords);
      const id = "imp-" + Date.now() + "-" + Math.random().toString(36).substring(2, 8);

      const record: ImprestRecord = {
        id,
        imprest_no: imprestNo,
        transaction_date: txnDate,
        staff_id: selectedStaff.id,
        staff_name: selectedStaff.name,
        emp_code: selectedStaff.emp_id,
        department: selectedStaff.department || "General",
        designation: selectedStaff.designation || "Staff",
        project_id: projId,
        project_code: projCode,
        project_name: projName,
        cost_centre_id: projCode,
        cost_centre_name: projName,
        staff_bank_name: targetBankName || selectedStaff.bank_name || "",
        staff_account_no: targetAccountNo || selectedStaff.account_number || "",
        staff_ifsc: targetIfsc || selectedStaff.ifsc_code || "",
        staff_branch: targetBranch || selectedStaff.branch || "",
        staff_upi_id: targetUpiId || selectedStaff.upi_id || "",
        staff_pan: selectedStaff.pan_number || "",
        amount: parsedAmount,
        amount_in_words: numberToWordsIndian(parsedAmount),
        payment_mode: paymentMode,
        company_bank_id: selectedCompanyBank?.id || "",
        company_bank_name: selectedCompanyBank?.bank_name || (paymentMode === "CASH" ? "Cash In Hand" : "Company Bank"),
        company_account_no: selectedCompanyBank?.account_number || "",
        company_ifsc: selectedCompanyBank?.ifsc || "",
        company_branch: selectedCompanyBank?.branch || "",
        reference_no: refNo.trim(),
        utr_no: paymentMode === "NEFT" || paymentMode === "RTGS" ? refNo.trim() : undefined,
        cheque_no: paymentMode === "CHEQUE" ? chequeNo.trim() : undefined,
        cheque_date: paymentMode === "CHEQUE" ? chequeDate : undefined,
        cheque_type: paymentMode === "CHEQUE" ? chequeType : undefined,
        cash_voucher_no: paymentMode === "CASH" ? cashVoucherNo.trim() : undefined,
        handed_over_by: handedOverBy.trim(),
        handed_over_to: handedOverTo.trim() || selectedStaff.name,
        purpose: finalPurpose,
        remarks: remarks.trim(),
        status: "Pending",
        expense_bills: [],
        total_expensed: 0,
        remaining_amount: parsedAmount,
        outstanding_amount: parsedAmount,
        created_at: new Date().toISOString(),
      };

      return await saveImprestRecord(record);
    },
    onSuccess: (saved) => {
      toast.success(`Imprest Voucher ${saved.imprest_no} created successfully!`, {
        description: `Advance of ${formatINR(saved.amount)} recorded for ${saved.staff_name} (${saved.project_name}).`,
      });
      qc.invalidateQueries({ queryKey: ["accounts_imprest_all"] });
      handleResetForm();
      setActiveTab("list");
      setViewMode("vouchers");
    },
    onError: (err: any) => {
      toast.error(err.message || "Failed to record imprest voucher.");
    },
  });

  // ==========================================
  // MUTATION: Delete Imprest
  // ==========================================
  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      await deleteImprestRecord(id);
    },
    onSuccess: () => {
      toast.success("Imprest record deleted.");
      qc.invalidateQueries({ queryKey: ["accounts_imprest_all"] });
      if (selectedForView) setSelectedForView(null);
      if (activeBillsRecord) setActiveBillsRecord(null);
    },
    onError: (err: any) => {
      toast.error(err.message || "Failed to delete record.");
    },
  });

  // ==========================================
  // MUTATION: Settle Imprest
  // ==========================================
  const settleMutation = useMutation({
    mutationFn: async ({
      record,
      settledDate,
      notes,
    }: {
      record: ImprestRecord;
      settledDate: string;
      notes: string;
    }) => {
      const updated: ImprestRecord = {
        ...record,
        status: "Settled",
        remaining_amount: 0,
        outstanding_amount: 0,
        settled_date: settledDate,
        remarks: notes ? `${record.remarks ? record.remarks + " | " : ""}Settled: ${notes}` : record.remarks,
      };
      return await saveImprestRecord(updated);
    },
    onSuccess: (updated) => {
      toast.success(`Imprest ${updated.imprest_no} marked as Settled.`);
      qc.invalidateQueries({ queryKey: ["accounts_imprest_all"] });
      setSettlingRecord(null);
      setSettleRemarks("");
    },
    onError: (err: any) => {
      toast.error(err.message || "Failed to settle imprest record.");
    },
  });

  // ==========================================
  // EXPENSE BILL HANDLERS
  // ==========================================
  const handleAddBill = async () => {
    if (!activeBillsRecord) return;
    const parsedAmt = parseFloat(billAmount);
    if (isNaN(parsedAmt) || parsedAmt <= 0) {
      toast.error("Please enter a valid bill amount greater than zero.");
      return;
    }

    setIsSavingBill(true);
    try {
      const updated = await addExpenseBillToImprest(activeBillsRecord.id, {
        bill_date: billDate || new Date().toISOString().split("T")[0],
        expense_head: expenseHead,
        description: billDescription.trim() || "—",
        amount: parsedAmt,
      });
      if (updated) {
        toast.success(`Expense bill of ${formatINR(parsedAmt)} recorded!`, {
          description: `Current remaining balance: ${formatINR(updated.remaining_amount || 0)}`,
        });
        setActiveBillsRecord(updated);
        qc.invalidateQueries({ queryKey: ["accounts_imprest_all"] });
        // Reset bill inputs
        setBillNo("");
        setBillDescription("");
        setBillAmount("");
        setBillDate(new Date().toISOString().split("T")[0]);
      }
    } catch (err: any) {
      toast.error(err.message || "Failed to record expense bill.");
    } finally {
      setIsSavingBill(false);
    }
  };

  const handleDeleteBill = async (billId: string) => {
    if (!activeBillsRecord) return;
    if (!confirm("Are you sure you want to remove this expense bill?")) return;
    try {
      const updated = await removeExpenseBillFromImprest(activeBillsRecord.id, billId);
      if (updated) {
        toast.success("Expense bill removed.");
        setActiveBillsRecord(updated);
        qc.invalidateQueries({ queryKey: ["accounts_imprest_all"] });
      }
    } catch (err: any) {
      toast.error(err.message || "Failed to delete bill.");
    }
  };

  // ==========================================
  // MASTER KPI METRICS
  // ==========================================
  const kpiMetrics = useMemo(() => {
    let totalDisbursed = 0;
    let totalRealExpensed = 0;
    let totalInHandBalance = 0;
    let totalExcessExpensed = 0;
    let excessVouchersCount = 0;
    const staffHoldingCash = new Set<string>();
    const staffWithExcess = new Set<string>();

    imprestRecords.forEach((r) => {
      const { totalExpensed, remainingAmount } = calculateImprestTotals(r);
      const amt = Number(r.amount || 0);
      totalDisbursed += amt;
      totalRealExpensed += totalExpensed;
      if (remainingAmount > 0) {
        totalInHandBalance += remainingAmount;
        if (r.emp_code) staffHoldingCash.add(r.emp_code);
      } else if (remainingAmount < 0) {
        const excess = Math.abs(remainingAmount);
        totalExcessExpensed += excess;
        excessVouchersCount++;
        if (r.emp_code) staffWithExcess.add(r.emp_code);
      }
    });

    return {
      totalDisbursed,
      totalRealExpensed,
      totalInHandBalance,
      totalExcessExpensed,
      excessVouchersCount,
      staffWithExcessCount: staffWithExcess.size,
      totalCount: imprestRecords.length,
      staffWithCashCount: staffHoldingCash.size,
    };
  }, [imprestRecords]);

  // ==========================================
  // STAFF MASTER SUMMARY (Person-wise Consolidation)
  // ==========================================
  const staffMasterSummary = useMemo(() => {
    const map = new Map<
      string,
      {
        staff_name: string;
        emp_code: string;
        department: string;
        vouchers: ImprestRecord[];
        projects: Set<string>;
        totalDisbursed: number;
        totalExpensed: number;
        remainingBalance: number;
      }
    >();

    imprestRecords.forEach((r) => {
      const key = r.emp_code || r.staff_name;
      const { totalExpensed, remainingAmount } = calculateImprestTotals(r);
      const amt = Number(r.amount || 0);

      if (!map.has(key)) {
        map.set(key, {
          staff_name: r.staff_name,
          emp_code: r.emp_code,
          department: r.department || "General",
          vouchers: [],
          projects: new Set<string>(),
          totalDisbursed: 0,
          totalExpensed: 0,
          remainingBalance: 0,
        });
      }

      const item = map.get(key)!;
      item.vouchers.push(r);
      if (r.project_name) item.projects.add(r.project_name);
      item.totalDisbursed += amt;
      item.totalExpensed += totalExpensed;
      item.remainingBalance += remainingAmount;
    });

    let res = Array.from(map.values());
    if (globalSearch.trim()) {
      const q = globalSearch.toLowerCase().trim();
      res = res.filter(
        (s) =>
          s.staff_name.toLowerCase().includes(q) ||
          s.emp_code.toLowerCase().includes(q) ||
          s.department.toLowerCase().includes(q)
      );
    }
    return res.sort((a, b) => b.totalDisbursed - a.totalDisbursed);
  }, [imprestRecords, globalSearch]);

  // Multi-Member Selection & Report Export Handlers
  const handleToggleStaff = (key: string) => {
    const cleanKey = (key || "").trim();
    if (!cleanKey) return;
    setSelectedStaffKeys(prev => {
      const exists = prev.some(k => k.toLowerCase() === cleanKey.toLowerCase());
      return exists
        ? prev.filter(k => k.toLowerCase() !== cleanKey.toLowerCase())
        : [...prev, cleanKey];
    });
  };

  const handleToggleSelectAllStaff = () => {
    if (staffMasterSummary.length === 0) return;
    const allKeys = staffMasterSummary.map(s => (s.emp_code || s.staff_name || "").trim()).filter(Boolean);
    const allSelected = allKeys.every(k => selectedStaffKeys.some(sk => sk.toLowerCase() === k.toLowerCase()));
    if (allSelected) {
      setSelectedStaffKeys([]);
      toast.info("Cleared member selection");
    } else {
      setSelectedStaffKeys(allKeys);
      toast.info(`Selected all ${allKeys.length} staff members for report export`);
    }
  };

  const reportTargetStaff = useMemo(() => {
    if (selectedStaffKeys.length > 0) {
      const lowerKeys = selectedStaffKeys.map(k => k.toLowerCase());
      return staffMasterSummary.filter(s => {
        const code = (s.emp_code || "").trim().toLowerCase();
        const name = (s.staff_name || "").trim().toLowerCase();
        return (code && lowerKeys.includes(code)) || (name && lowerKeys.includes(name));
      });
    }
    return staffMasterSummary;
  }, [staffMasterSummary, selectedStaffKeys]);

  const handleExportExcelReport = async () => {
    if (reportTargetStaff.length === 0) {
      toast.error("No staff members available to export.");
      return;
    }

    try {
      const wb = new ExcelJS.Workbook();
      wb.creator = "VME Precast ERP - Accounts & Ledger";
      wb.created = new Date();

      // SHEET 1: Consolidated Member Master Summary
      const wsSummary = wb.addWorksheet("Member Imprest Summary", {
        views: [{ state: "frozen", ySplit: 4, showGridLines: true }]
      });

      wsSummary.mergeCells("A1:I1");
      const titleCell = wsSummary.getCell("A1");
      titleCell.value = "VME PRECAST PRIVATE LIMITED — IMPREST PETTY CASH STATEMENT";
      titleCell.font = { name: "Calibri", size: 14, bold: true, color: { argb: "FFFFFFFF" } };
      titleCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E3A8A" } };
      titleCell.alignment = { vertical: "middle", horizontal: "center" };
      wsSummary.getRow(1).height = 30;

      wsSummary.mergeCells("A2:I2");
      const subCell = wsSummary.getCell("A2");
      subCell.value = `Report Scope: ${selectedStaffKeys.length > 0 ? `${selectedStaffKeys.length} Selected Member(s)` : `All ${reportTargetStaff.length} Members`} | Generated: ${new Date().toLocaleString("en-IN")}`;
      subCell.font = { name: "Calibri", size: 10, italic: true, color: { argb: "FF475569" } };
      subCell.alignment = { vertical: "middle", horizontal: "center" };
      wsSummary.getRow(2).height = 20;

      wsSummary.getRow(3).height = 8;

      const summaryHeaders = [
        "S.No",
        "Staff Name",
        "Employee Code",
        "Department",
        "Active Projects",
        "Advance Vouchers",
        "Total Advances Given (₹)",
        "Real Expenses Incurred (₹)",
        "In-Hand Cash / Balance (₹)"
      ];

      wsSummary.columns = [
        { key: "sno", width: 8 },
        { key: "name", width: 28 },
        { key: "code", width: 16 },
        { key: "dept", width: 22 },
        { key: "projects", width: 32 },
        { key: "vouchers", width: 18 },
        { key: "given", width: 25 },
        { key: "expensed", width: 25 },
        { key: "balance", width: 25 },
      ];

      const hRow = wsSummary.getRow(4);
      hRow.values = summaryHeaders;
      hRow.height = 24;
      hRow.eachCell((cell) => {
        cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF334155" } };
        cell.alignment = { vertical: "middle", horizontal: "center" };
        cell.border = {
          top: { style: "thin", color: { argb: "FFCBD5E1" } },
          bottom: { style: "thin", color: { argb: "FFCBD5E1" } },
        };
      });

      let totGiven = 0;
      let totExpensed = 0;
      let totBal = 0;

      reportTargetStaff.forEach((s, idx) => {
        totGiven += s.totalDisbursed;
        totExpensed += s.totalExpensed;
        totBal += s.remainingBalance;

        const row = wsSummary.addRow([
          idx + 1,
          s.staff_name,
          s.emp_code,
          s.department,
          Array.from(s.projects).join(", ") || "General",
          `${s.vouchers.length} Advance(s)`,
          s.totalDisbursed,
          s.totalExpensed,
          s.remainingBalance
        ]);
        row.height = 20;
        row.getCell(1).alignment = { horizontal: "center", vertical: "middle" };
        row.getCell(2).alignment = { horizontal: "left", vertical: "middle" };
        row.getCell(3).alignment = { horizontal: "center", vertical: "middle" };
        row.getCell(4).alignment = { horizontal: "left", vertical: "middle" };
        row.getCell(5).alignment = { horizontal: "left", vertical: "middle" };
        row.getCell(6).alignment = { horizontal: "center", vertical: "middle" };
        
        row.getCell(7).numFmt = "#,##0.00";
        row.getCell(7).alignment = { horizontal: "right", vertical: "middle" };
        row.getCell(8).numFmt = "#,##0.00";
        row.getCell(8).alignment = { horizontal: "right", vertical: "middle" };
        row.getCell(9).numFmt = "#,##0.00";
        row.getCell(9).alignment = { horizontal: "right", vertical: "middle" };
        if (s.remainingBalance < 0) {
          row.getCell(9).font = { color: { argb: "FFE11D48" }, bold: true };
        }
      });

      // Grand Totals Row
      const sumTotalRow = wsSummary.addRow([
        "",
        "GRAND TOTAL",
        "",
        "",
        "",
        "",
        totGiven,
        totExpensed,
        totBal
      ]);
      sumTotalRow.height = 24;
      sumTotalRow.eachCell((cell, colNum) => {
        cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FF0F172A" } };
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1F5F9" } };
        cell.border = {
          top: { style: "thin", color: { argb: "FF0F172A" } },
          bottom: { style: "double", color: { argb: "FF0F172A" } },
        };
        if (colNum >= 7) {
          cell.numFmt = "#,##0.00";
          cell.alignment = { horizontal: "right", vertical: "middle" };
        }
      });

      // SHEET 2: Individual Advances & Vouchers Breakdown
      const wsVouchers = wb.addWorksheet("Advance Vouchers", {
        views: [{ state: "frozen", ySplit: 2, showGridLines: true }]
      });

      wsVouchers.columns = [
        { key: "vno", width: 18 },
        { key: "date", width: 14 },
        { key: "staff", width: 24 },
        { key: "code", width: 14 },
        { key: "project", width: 28 },
        { key: "mode", width: 14 },
        { key: "bank", width: 24 },
        { key: "purpose", width: 30 },
        { key: "amount", width: 18 },
        { key: "expensed", width: 18 },
        { key: "balance", width: 18 },
        { key: "status", width: 14 },
      ];

      const vHeaders = [
        "Voucher No",
        "Disbursement Date",
        "Staff Name",
        "Emp Code",
        "Project / Cost Centre",
        "Payment Mode",
        "Company Bank",
        "Purpose / Remarks",
        "Advance Amount (₹)",
        "Real Expensed (₹)",
        "Remaining Balance (₹)",
        "Status"
      ];

      const vhRow = wsVouchers.getRow(1);
      vhRow.values = vHeaders;
      vhRow.height = 24;
      vhRow.eachCell((cell) => {
        cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1E3A8A" } };
        cell.alignment = { vertical: "middle", horizontal: "center" };
      });

      const allTargetVouchers = reportTargetStaff.flatMap(s => s.vouchers);
      allTargetVouchers.forEach(v => {
        const { totalExpensed, remainingAmount } = calculateImprestTotals(v);
        const vr = wsVouchers.addRow([
          v.imprest_no,
          formatDateDMY(v.transaction_date),
          v.staff_name,
          v.emp_code,
          v.project_name || v.cost_centre_name || "General",
          v.payment_mode,
          v.company_bank_name,
          v.purpose,
          Number(v.amount || 0),
          totalExpensed,
          remainingAmount,
          v.status || "Open"
        ]);
        vr.height = 18;
        vr.getCell(9).numFmt = "#,##0.00";
        vr.getCell(10).numFmt = "#,##0.00";
        vr.getCell(11).numFmt = "#,##0.00";
      });

      // SHEET 3: Itemized Expense Bills Breakdown
      const wsBills = wb.addWorksheet("Itemized Expense Bills", {
        views: [{ state: "frozen", ySplit: 2, showGridLines: true }]
      });

      wsBills.columns = [
        { key: "sno", width: 8 },
        { key: "vno", width: 18 },
        { key: "bno", width: 18 },
        { key: "bdate", width: 14 },
        { key: "staff", width: 24 },
        { key: "head", width: 26 },
        { key: "desc", width: 36 },
        { key: "amount", width: 18 },
      ];

      const bHeaders = [
        "S.No",
        "Voucher Ref",
        "Bill / Cash Memo No",
        "Bill Date",
        "Staff Incurred",
        "Expense Head",
        "Description / Particulars",
        "Bill Amount (₹)"
      ];

      const bhRow = wsBills.getRow(1);
      bhRow.values = bHeaders;
      bhRow.height = 24;
      bhRow.eachCell((cell) => {
        cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FFFFFFFF" } };
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF047857" } };
        cell.alignment = { vertical: "middle", horizontal: "center" };
      });

      let billIdx = 0;
      allTargetVouchers.forEach(v => {
        (v.expense_bills || []).forEach(b => {
          billIdx++;
          const br = wsBills.addRow([
            billIdx,
            v.imprest_no,
            b.bill_no || "—",
            b.bill_date ? formatDateDMY(b.bill_date) : "—",
            v.staff_name,
            b.expense_head,
            b.description,
            Number(b.amount || 0)
          ]);
          br.height = 18;
          br.getCell(8).numFmt = "#,##0.00";
        });
      });

      const buffer = await wb.xlsx.writeBuffer();
      const blob = new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
      const memberTag = selectedStaffKeys.length > 0 ? `${selectedStaffKeys.length}_Members` : "All_Members";
      saveAs(blob, `Imprest_Report_${memberTag}_${new Date().toISOString().slice(0, 10)}.xlsx`);
      toast.success(`Imprest Report exported for ${reportTargetStaff.length} member(s)!`);
    } catch (err: any) {
      console.error("Export error:", err);
      toast.error(err?.message || "Failed to generate Excel report");
    }
  };

  // ==========================================
  // PROJECT MASTER SUMMARY (Project-wise Consolidation)
  // ==========================================
  const projectMasterSummary = useMemo(() => {
    const map = new Map<
      string,
      {
        project_code: string;
        project_name: string;
        vouchers: ImprestRecord[];
        staffMembers: Set<string>;
        totalDisbursed: number;
        totalExpensed: number;
        remainingBalance: number;
      }
    >();

    imprestRecords.forEach((r) => {
      const isNonProject =
        r.project_code === "NON_PROJECT" ||
        r.project_code === "GEN" ||
        r.project_code === "HO-GEN" ||
        r.project_name === "Non-Project / General" ||
        r.project_name === "General / Non-Project Imprest" ||
        r.project_name === "General / Overhead" ||
        !projectList.some((p) => p.project_name === r.project_name);

      const pName = isNonProject ? "Non-Project / General" : (r.project_name || "Non-Project / General");
      const pCode = isNonProject ? "NON_PROJECT" : (r.project_code || "NON_PROJECT");
      const { totalExpensed, remainingAmount } = calculateImprestTotals(r);
      const amt = Number(r.amount || 0);

      if (!map.has(pName)) {
        map.set(pName, {
          project_code: pCode,
          project_name: pName,
          vouchers: [],
          staffMembers: new Set<string>(),
          totalDisbursed: 0,
          totalExpensed: 0,
          remainingBalance: 0,
        });
      }

      const item = map.get(pName)!;
      item.vouchers.push(r);
      if (r.staff_name) item.staffMembers.add(r.staff_name);
      item.totalDisbursed += amt;
      item.totalExpensed += totalExpensed;
      item.remainingBalance += remainingAmount;
    });

    let res = Array.from(map.values());
    if (globalSearch.trim()) {
      const q = globalSearch.toLowerCase().trim();
      res = res.filter(
        (p) =>
          p.project_name.toLowerCase().includes(q) ||
          p.project_code.toLowerCase().includes(q)
      );
    }
    return res.sort((a, b) => b.totalDisbursed - a.totalDisbursed);
  }, [imprestRecords, projectList, globalSearch]);

  // Distinct Staff & Project lists for filters
  const distinctStaffOptions = useMemo(() => {
    const map = new Map<string, string>();
    imprestRecords.forEach((r) => {
      if (r.emp_code && r.staff_name) {
        map.set(r.emp_code, `${r.staff_name} (${r.emp_code})`);
      }
    });
    return Array.from(map.entries());
  }, [imprestRecords]);

  const distinctProjectOptions = useMemo(() => {
    // Only real projects from precast catalog + "Non-Project / General"
    const names = projectList.map((p) => p.project_name);
    const hasNonProject = imprestRecords.some(
      (r) =>
        r.project_code === "NON_PROJECT" ||
        r.project_code === "GEN" ||
        r.project_code === "HO-GEN" ||
        r.project_name === "Non-Project / General" ||
        r.project_name === "General / Non-Project Imprest" ||
        r.project_name === "General / Overhead" ||
        !projectList.some((p) => p.project_name === r.project_name)
    );
    if (hasNonProject && !names.includes("Non-Project / General")) {
      names.push("Non-Project / General");
    }
    return names.sort();
  }, [projectList, imprestRecords]);

  // ==========================================
  // TABLE FILTERING & COLUMN ACCESSOR
  // ==========================================
  const imprestAccessor = (row: ImprestRecord, key: string): string => {
    const { totalExpensed, remainingAmount, computedStatus } = calculateImprestTotals(row);
    switch (key) {
      case "imprest_no":
        return row.imprest_no || "";
      case "transaction_date":
        return row.transaction_date || "";
      case "staff_name":
        return row.staff_name || "";
      case "emp_code":
        return row.emp_code || "";
      case "department":
        return row.department || "General";
      case "project_name":
        return row.project_name || "General";
      case "company_bank_name":
        return row.company_bank_name || "—";
      case "payment_mode":
        return row.payment_mode || "";
      case "amount":
        return String(row.amount || 0);
      case "expensed":
        return String(totalExpensed || 0);
      case "outstanding":
        return String(remainingAmount || 0);
      case "status":
        return computedStatus;
      default:
        return String((row as any)[key] || "");
    }
  };

  // Filter pipeline for detailed vouchers
  const filteredRecords = useMemo(() => {
    let list = imprestRecords;

    // Filter by Staff
    if (filterStaff !== "all") {
      list = list.filter((r) => r.emp_code === filterStaff || r.staff_name === filterStaff);
    }

    // Filter by Project
    if (filterProject !== "all") {
      if (filterProject === "Non-Project / General") {
        list = list.filter(
          (r) =>
            r.project_code === "NON_PROJECT" ||
            r.project_code === "GEN" ||
            r.project_code === "HO-GEN" ||
            r.project_name === "Non-Project / General" ||
            r.project_name === "General / Non-Project Imprest" ||
            r.project_name === "General / Overhead" ||
            !projectList.some((p) => p.project_name === r.project_name)
        );
      } else {
        list = list.filter(
          (r) =>
            r.project_name === filterProject ||
            r.project_code === filterProject ||
            r.cost_centre_name === filterProject
        );
      }
    }

    // Filter by Status
    if (filterStatus !== "all") {
      list = list.filter((r) => {
        const { computedStatus } = calculateImprestTotals(r);
        if (filterStatus === "unspent") return computedStatus === "Pending";
        if (filterStatus === "partial") return computedStatus === "Partially Expensed";
        if (filterStatus === "settled") return computedStatus === "Settled";
        if (filterStatus === "excess") return computedStatus === "Excess";
        return true;
      });
    }

    // Global Search
    if (globalSearch.trim()) {
      const q = globalSearch.toLowerCase().trim();
      list = list.filter(
        (r) =>
          r.imprest_no.toLowerCase().includes(q) ||
          r.staff_name.toLowerCase().includes(q) ||
          r.emp_code.toLowerCase().includes(q) ||
          (r.project_name && r.project_name.toLowerCase().includes(q)) ||
          (r.department && r.department.toLowerCase().includes(q)) ||
          (r.company_bank_name && r.company_bank_name.toLowerCase().includes(q)) ||
          r.payment_mode.toLowerCase().includes(q) ||
          (r.reference_no && r.reference_no.toLowerCase().includes(q)) ||
          (r.purpose && r.purpose.toLowerCase().includes(q)) ||
          (r.expense_bills &&
            r.expense_bills.some(
              (b) =>
                b.description.toLowerCase().includes(q) ||
                (b.bill_no && b.bill_no.toLowerCase().includes(q)) ||
                b.expense_head.toLowerCase().includes(q)
            )) ||
          String(r.amount).includes(q)
      );
    }

    return applyColumnFilters(list, colState, imprestAccessor);
  }, [imprestRecords, filterStaff, filterProject, filterStatus, globalSearch, colState]);

  // Pagination calculation
  const rowsPerPage = pageSize === "all" ? filteredRecords.length || 1 : Number(pageSize);
  const totalPages = pageSize === "all" ? 1 : Math.max(1, Math.ceil(filteredRecords.length / rowsPerPage));
  const paginatedRecords = useMemo(() => {
    if (pageSize === "all") return filteredRecords;
    const start = (currentPage - 1) * rowsPerPage;
    return filteredRecords.slice(start, start + rowsPerPage);
  }, [filteredRecords, currentPage, rowsPerPage, pageSize]);

  const startIndex = pageSize === "all" ? 0 : (currentPage - 1) * rowsPerPage;

  useEffect(() => {
    if (currentPage > totalPages && totalPages > 0) {
      setCurrentPage(1);
    }
  }, [currentPage, totalPages]);

  const handleToggleVoucher = (voucherId: string) => {
    if (!voucherId) return;
    setSelectedVoucherIds(prev =>
      prev.includes(voucherId)
        ? prev.filter(id => id !== voucherId)
        : [...prev, voucherId]
    );
  };

  const isAllDetailedVouchersSelected = useMemo(() => {
    if (paginatedRecords.length === 0) return false;
    return paginatedRecords.every(r => selectedVoucherIds.includes(r.id));
  }, [paginatedRecords, selectedVoucherIds]);

  const handleToggleSelectAllDetailedVouchers = () => {
    const idsInView = paginatedRecords.map(r => r.id).filter(Boolean);
    if (idsInView.length === 0) return;
    const allSelected = idsInView.every(id => selectedVoucherIds.includes(id));
    if (allSelected) {
      setSelectedVoucherIds(prev => prev.filter(id => !idsInView.includes(id)));
      toast.info("Unselected vouchers in view");
    } else {
      setSelectedVoucherIds(prev => Array.from(new Set([...prev, ...idsInView])));
      toast.info(`Selected ${idsInView.length} vouchers in view`);
    }
  };

  // Print voucher helper
  const handlePrintVoucher = (record: ImprestRecord) => {
    setSelectedForView(record);
    setTimeout(() => {
      window.print();
    }, 300);
  };

  // Pay excess reimbursement helper - deep-links to Bank Payment modal
  const handlePayExcessReimbursement = (record: ImprestRecord) => {
    const { remainingAmount } = calculateImprestTotals(record);
    const excessAmt = Math.abs(remainingAmount);
    
    // Find staff bank details
    const staff = staffList.find(s => s.emp_id === record.emp_code || s.name.toLowerCase() === record.staff_name.toLowerCase());

    // Resolve project details accurately from projectList
    const rawProjId = record.project_id || record.cost_centre_id || "";
    const rawProjCode = record.project_code || record.cost_centre_id || "";
    const rawProjName = record.project_name || record.cost_centre_name || "";

    const foundProj = projectList.find(p => 
      (rawProjId && p.id === rawProjId) ||
      (rawProjCode && p.project_code === rawProjCode) ||
      (rawProjName && p.project_name && p.project_name.toLowerCase() === rawProjName.toLowerCase()) ||
      (rawProjName && p.project_name && (p.project_name.toLowerCase().includes(rawProjName.toLowerCase()) || rawProjName.toLowerCase().includes(p.project_name.toLowerCase())))
    );

    const finalProjectId = foundProj?.id || (rawProjId !== "NON_PROJECT" ? rawProjId : "");
    const finalProjectCode = foundProj?.project_code || (rawProjCode !== "NON_PROJECT" ? rawProjCode : "");
    const finalProjectName = foundProj?.project_name || (rawProjName !== "Non-Project / General" ? rawProjName : "");
    
    const params = new URLSearchParams({
      tab: "payment",
      action: "settle_imprest",
      imprest_id: record.id,
      imprest_no: record.imprest_no,
      staff_name: record.staff_name,
      emp_code: record.emp_code || staff?.emp_id || "",
      amount: String(excessAmt),
      project_id: finalProjectId,
      project_code: finalProjectCode,
      project_name: finalProjectName,
      bank_name: record.staff_bank_name || staff?.bank_name || "",
      account_no: record.staff_account_no || staff?.account_number || "",
      ifsc: record.staff_ifsc || staff?.ifsc_code || "",
      branch: record.staff_branch || staff?.branch || "",
      upi: record.staff_upi_id || staff?.upi_id || "",
    });

    window.location.href = `/accounts/bank-vouchers?${params.toString()}`;
  };

  const hasActiveFilters =
    filterStaff !== "all" ||
    filterProject !== "all" ||
    filterStatus !== "all" ||
    globalSearch.trim() !== "" ||
    Object.keys(colState.selected).length > 0;

  const resetAllFilters = () => {
    setFilterStaff("all");
    setFilterProject("all");
    setFilterStatus("all");
    setGlobalSearch("");
    setColState(emptyColumnFilterState);
    setCurrentPage(1);
  };

  return (
    <div className="min-h-screen bg-background pb-8">
      <div className="p-3.5 sm:p-4 space-y-3.5 w-full">
        {activeTab === "list" ? (
          <>
            {/* Top Unified Section Card: 5 Master KPIs + Navigation + Filters */}
            <div className="border border-border rounded-lg bg-card shadow-xs p-3.5 space-y-3.5">
              {/* 5 Master KPI Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
                {/* 1. Total Disbursed */}
                <div
                  onClick={() => {
                    setFilterStatus("all");
                    setViewMode("vouchers");
                  }}
                  className="border border-border/80 rounded-md bg-muted/20 dark:bg-muted/10 p-3 flex items-center justify-between cursor-pointer hover:border-primary/50 transition-colors"
                  title="Click to view all imprest vouchers"
                >
                  <div className="space-y-0.5 min-w-0">
                    <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider truncate">
                      Total Advance Disbursed
                    </p>
                    <p className="text-lg sm:text-xl font-bold font-mono text-primary truncate">
                      {formatINR(kpiMetrics.totalDisbursed)}
                    </p>
                    <p className="text-[11px] text-muted-foreground truncate">
                      Across {kpiMetrics.totalCount} vouchers
                    </p>
                  </div>
                  <div className="h-9 w-9 rounded-md bg-primary/10 flex items-center justify-center text-primary shrink-0 ml-2">
                    <IndianRupee className="h-4.5 w-4.5" />
                  </div>
                </div>

                {/* 2. Total Real Expensed */}
                <div className="border border-border/80 rounded-md bg-muted/20 dark:bg-muted/10 p-3 flex items-center justify-between">
                  <div className="space-y-0.5 min-w-0">
                    <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider truncate">
                      Total Real Expensed (Bills)
                    </p>
                    <p className="text-lg sm:text-xl font-bold font-mono text-emerald-600 dark:text-emerald-400 truncate">
                      {formatINR(kpiMetrics.totalRealExpensed)}
                    </p>
                    <p className="text-[11px] text-muted-foreground truncate">
                      Submitted bills & vouchers
                    </p>
                  </div>
                  <div className="h-9 w-9 rounded-md bg-emerald-500/10 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0 ml-2">
                    <Receipt className="h-4.5 w-4.5" />
                  </div>
                </div>

                {/* 3. In-Hand Balance With Staff */}
                <div
                  onClick={() => {
                    setFilterStatus("partial");
                    setViewMode("vouchers");
                  }}
                  className="border border-border/80 rounded-md bg-muted/20 dark:bg-muted/10 p-3 flex items-center justify-between cursor-pointer hover:border-amber-400 transition-colors"
                  title="Click to view vouchers with remaining in-hand cash"
                >
                  <div className="space-y-0.5 min-w-0">
                    <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider truncate">
                      Current In-Hand Balance
                    </p>
                    <p className="text-lg sm:text-xl font-bold font-mono text-amber-600 dark:text-amber-400 truncate">
                      {formatINR(kpiMetrics.totalInHandBalance)}
                    </p>
                    <p className="text-[11px] text-muted-foreground truncate">
                      Cash held with staff
                    </p>
                  </div>
                  <div className="h-9 w-9 rounded-md bg-amber-500/10 flex items-center justify-center text-amber-600 dark:text-amber-400 shrink-0 ml-2">
                    <Wallet className="h-4.5 w-4.5" />
                  </div>
                </div>

                {/* 4. Excess Expensed / Overspent (Company Reimbursement Due) */}
                <div
                  onClick={() => {
                    setFilterStatus("excess");
                    setViewMode("vouchers");
                  }}
                  className={`border rounded-md p-3 flex items-center justify-between cursor-pointer transition-all hover:border-rose-400 ${
                    kpiMetrics.totalExcessExpensed > 0
                      ? "border-rose-300 dark:border-rose-800 bg-rose-50/60 dark:bg-rose-950/25"
                      : "border-border/80 bg-muted/20 dark:bg-muted/10"
                  }`}
                  title="Click to view all overspent vouchers where staff spent excess amount"
                >
                  <div className="space-y-0.5 min-w-0">
                    <p className="text-[10px] font-semibold text-rose-600 dark:text-rose-400 uppercase tracking-wider truncate flex items-center gap-1">
                      <AlertTriangle className="h-3 w-3 shrink-0" />
                      Excess Expensed (Overspent)
                    </p>
                    <p className="text-lg sm:text-xl font-bold font-mono text-rose-600 dark:text-rose-400 truncate">
                      {formatINR(kpiMetrics.totalExcessExpensed)}
                    </p>
                    <p className="text-[11px] text-muted-foreground truncate">
                      {kpiMetrics.excessVouchersCount > 0
                        ? `${kpiMetrics.excessVouchersCount} voucher${kpiMetrics.excessVouchersCount > 1 ? "s" : ""} • ${kpiMetrics.staffWithExcessCount} staff overspent`
                        : "Reimbursement due: ₹0"}
                    </p>
                  </div>
                  <div className="h-9 w-9 rounded-md bg-rose-500/10 flex items-center justify-center text-rose-600 dark:text-rose-400 shrink-0 ml-2">
                    <AlertTriangle className="h-4.5 w-4.5" />
                  </div>
                </div>

                {/* 5. Active Imprest Staff */}
                <div
                  onClick={() => setViewMode("staff_master")}
                  className="border border-border/80 rounded-md bg-muted/20 dark:bg-muted/10 p-3 flex items-center justify-between cursor-pointer hover:border-blue-400 transition-colors"
                  title="Click to view staff-wise breakdown"
                >
                  <div className="space-y-0.5 min-w-0">
                    <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider truncate">
                      Staff With Cash Balance
                    </p>
                    <p className="text-lg sm:text-xl font-bold font-mono text-foreground truncate">
                      {kpiMetrics.staffWithCashCount} Staff
                    </p>
                    <p className="text-[11px] text-muted-foreground truncate">
                      {kpiMetrics.staffWithExcessCount > 0
                        ? `${kpiMetrics.staffWithExcessCount} staff due reimbursement`
                        : "Holding active funds"}
                    </p>
                  </div>
                  <div className="h-9 w-9 rounded-md bg-blue-500/10 flex items-center justify-center text-blue-600 dark:text-blue-400 shrink-0 ml-2">
                    <Users className="h-4.5 w-4.5" />
                  </div>
                </div>
              </div>

              {/* Master View Mode Switcher + Action Toolbar */}
              <div className="border-t border-border/70 pt-3 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
                {/* 3 Master View Mode Tabs */}
                <div className="inline-flex items-center p-1 bg-muted/60 rounded-lg border border-border/80 self-start">
                  <button
                    type="button"
                    onClick={() => setViewMode("vouchers")}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-all cursor-pointer ${
                      viewMode === "vouchers"
                        ? "bg-background text-primary shadow-xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <FileText className="h-3.5 w-3.5" />
                    Detailed Vouchers ({imprestRecords.length})
                  </button>

                  <button
                    type="button"
                    onClick={() => setViewMode("staff_master")}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-all cursor-pointer ${
                      viewMode === "staff_master"
                        ? "bg-background text-primary shadow-xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <Users className="h-3.5 w-3.5" />
                    Staff Master Summary ({staffMasterSummary.length})
                  </button>

                  <button
                    type="button"
                    onClick={() => setViewMode("project_master")}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-all cursor-pointer ${
                      viewMode === "project_master"
                        ? "bg-background text-primary shadow-xs"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <FolderGit2 className="h-3.5 w-3.5" />
                    Project Master Summary ({projectMasterSummary.length})
                  </button>
                </div>

                {/* Action Buttons: Export & New Advance */}
                <div className="flex items-center gap-2 self-end md:self-auto">
                  {viewMode !== "staff_master" && (
                    <>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={handleExportExcelReport}
                        className="gap-1.5 h-8.5 text-xs px-3 shadow-2xs font-medium border-border hover:bg-muted"
                        title="Export Imprest Statement Report to Excel (.xlsx)"
                      >
                        <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
                        <span>Export Excel</span>
                      </Button>

                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setIsReportModalOpen(true)}
                        className="gap-1.5 h-8.5 text-xs px-3 shadow-2xs font-medium border-border hover:bg-muted"
                        title="View & Print Imprest Statement Report"
                      >
                        <Printer className="h-3.5 w-3.5 text-primary" />
                        <span>View & Print Report</span>
                      </Button>
                    </>
                  )}

                  <Button
                    size="sm"
                    onClick={() => {
                      handleResetForm();
                      setActiveTab("create");
                    }}
                    className="gap-1.5 bg-primary text-primary-foreground font-semibold h-8.5 text-xs px-3.5 shadow-xs shrink-0"
                  >
                    <Plus className="h-3.5 w-3.5" /> New Imprest Advance
                  </Button>
                </div>
              </div>

              {/* Multi-Angle Filter Toolbar (Visible in Detailed Vouchers View) */}
              {viewMode === "vouchers" && (
                <div className="border-t border-border/60 pt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 items-center">
                  {/* Search */}
                  <div className="relative lg:col-span-2">
                    <Search className="h-3.5 w-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
                    <Input
                      placeholder="Search voucher, staff, project, bill details..."
                      value={globalSearch}
                      onChange={(e) => {
                        setGlobalSearch(e.target.value);
                        setCurrentPage(1);
                      }}
                      className="h-8.5 pl-8 text-xs bg-background"
                    />
                  </div>

                  {/* Filter by Staff */}
                  <div className="w-full">
                    <Select
                      value={filterStaff}
                      onValueChange={(val) => {
                        setFilterStaff(val);
                        setCurrentPage(1);
                      }}
                    >
                      <SelectTrigger className="h-8.5 text-xs bg-background">
                        <SelectValue placeholder="All Staff Members" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all" className="text-xs font-semibold">
                          All Staff Members ({distinctStaffOptions.length})
                        </SelectItem>
                        {distinctStaffOptions.map(([code, label]) => (
                          <SelectItem key={code} value={code} className="text-xs">
                            {label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  {/* Filter by Project */}
                  <div className="w-full">
                    <Select
                      value={filterProject}
                      onValueChange={(val) => {
                        setFilterProject(val);
                        setCurrentPage(1);
                      }}
                    >
                      <SelectTrigger className="h-8.5 text-xs bg-background">
                        <SelectValue placeholder="All Projects / Orders" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all" className="text-xs font-semibold">
                          All Projects ({distinctProjectOptions.length})
                        </SelectItem>
                        {distinctProjectOptions.map((p) => (
                          <SelectItem key={p} value={p} className="text-xs">
                            {p}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  {/* Filter by Status & Reset */}
                  <div className="flex items-center gap-1.5">
                    <Select
                      value={filterStatus}
                      onValueChange={(val) => {
                        setFilterStatus(val);
                        setCurrentPage(1);
                      }}
                    >
                      <SelectTrigger className="h-8.5 text-xs bg-background flex-1">
                        <SelectValue placeholder="All Statuses" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all" className="text-xs font-semibold">All Statuses</SelectItem>
                        <SelectItem value="unspent" className="text-xs">Unspent (Full In-Hand)</SelectItem>
                        <SelectItem value="partial" className="text-xs">Partially Expensed</SelectItem>
                        <SelectItem value="settled" className="text-xs">Fully Settled</SelectItem>
                        <SelectItem value="excess" className="text-xs">Excess Expensed</SelectItem>
                      </SelectContent>
                    </Select>

                    {hasActiveFilters && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={resetAllFilters}
                        className="h-8.5 px-2 text-xs text-muted-foreground hover:text-foreground shrink-0"
                        title="Reset Filters"
                      >
                        <X className="h-3.5 w-3.5 mr-1" /> Clear
                      </Button>
                    )}
                  </div>

                  {/* Active Selection Banner in Detailed Vouchers */}
                  {selectedVoucherIds.length > 0 && (
                    <div className="lg:col-span-5 flex items-center justify-between bg-primary/10 border border-primary/20 px-3 py-1.5 rounded-md text-xs">
                      <div className="flex items-center gap-2">
                        <Badge className="bg-primary text-primary-foreground font-mono text-xs px-2 py-0.5">
                          {selectedVoucherIds.length} Voucher{selectedVoucherIds.length > 1 ? "s" : ""} Selected
                        </Badge>
                        <span className="text-muted-foreground text-[11px]">
                          Individual voucher selection active.
                        </span>
                      </div>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setSelectedVoucherIds([])}
                        className="h-6 text-xs text-muted-foreground hover:text-foreground px-2"
                      >
                        Clear Selection
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* ========================================================= */}
            {/* VIEW 1: DETAILED VOUCHERS TABLE                           */}
            {/* ========================================================= */}
            {viewMode === "vouchers" && (
              <div className="border border-border rounded-lg bg-card overflow-hidden shadow-xs">
                <div className="overflow-x-auto overflow-y-auto max-h-[620px]">
                  <Table className="border-collapse border-b border-border min-w-[1150px]">
                    <TableHeader className="bg-muted/90 backdrop-blur-xs border-b border-border sticky top-0 z-10">
                      <TableRow className="border-b border-border text-[11px] font-bold uppercase tracking-wider text-black dark:text-zinc-100 [&_th]:text-black dark:[&_th]:text-zinc-100 [&_th]:font-bold whitespace-nowrap">
                        <TableHead className="w-14 py-2.5 px-3 [&:has([role=checkbox])]:pr-3 border-r border-border text-center align-middle font-bold">
                          <div className="flex items-center justify-center">
                            <Checkbox
                              checked={isAllDetailedVouchersSelected}
                              onCheckedChange={handleToggleSelectAllDetailedVouchers}
                              aria-label="Select all vouchers in view"
                            />
                          </div>
                        </TableHead>
                        <TableHead className="py-2.5 px-2.5 border-r border-border text-center w-12 font-bold">
                          S.No
                        </TableHead>
                        <TableHead className="py-2.5 px-3 border-r border-border font-bold w-[130px]">
                          <ColumnFilterHeader
                            label="Voucher No"
                            columnKey="imprest_no"
                            data={imprestRecords}
                            accessor={imprestAccessor}
                            state={colState}
                            onStateChange={handleColFilterChange}
                          />
                        </TableHead>
                        <TableHead className="py-2.5 px-3 border-r border-border font-bold w-[100px]">
                          <ColumnFilterHeader
                            label="Date"
                            columnKey="transaction_date"
                            data={imprestRecords}
                            accessor={imprestAccessor}
                            state={colState}
                            onStateChange={handleColFilterChange}
                          />
                        </TableHead>
                        <TableHead className="py-2.5 px-3 border-r border-border font-bold min-w-[150px]">
                          <ColumnFilterHeader
                            label="Staff Member"
                            columnKey="staff_name"
                            data={imprestRecords}
                            accessor={imprestAccessor}
                            state={colState}
                            onStateChange={handleColFilterChange}
                          />
                        </TableHead>
                        <TableHead className="py-2.5 px-3 border-r border-border font-bold min-w-[170px]">
                          <ColumnFilterHeader
                            label="Project / Order"
                            columnKey="project_name"
                            data={imprestRecords}
                            accessor={imprestAccessor}
                            state={colState}
                            onStateChange={handleColFilterChange}
                          />
                        </TableHead>
                        <TableHead className="py-2.5 px-3 border-r border-border font-bold w-[90px]">
                          <ColumnFilterHeader
                            label="Mode"
                            columnKey="payment_mode"
                            data={imprestRecords}
                            accessor={imprestAccessor}
                            state={colState}
                            onStateChange={handleColFilterChange}
                          />
                        </TableHead>
                        <TableHead className="py-2.5 px-3 border-r border-border text-right font-bold w-[120px]">
                          <div className="flex justify-end">
                            <ColumnFilterHeader
                              label="Advance Given"
                              columnKey="amount"
                              data={imprestRecords}
                              accessor={imprestAccessor}
                              state={colState}
                              onStateChange={handleColFilterChange}
                              className="justify-end"
                            />
                          </div>
                        </TableHead>
                        <TableHead className="py-2.5 px-3 border-r border-border text-right font-bold w-[130px]">
                          <div className="flex justify-end">
                            <ColumnFilterHeader
                              label="Real Expensed"
                              columnKey="expensed"
                              data={imprestRecords}
                              accessor={imprestAccessor}
                              state={colState}
                              onStateChange={handleColFilterChange}
                              className="justify-end"
                            />
                          </div>
                        </TableHead>
                        <TableHead className="py-2.5 px-3 border-r border-border text-right font-bold w-[130px]">
                          <div className="flex justify-end">
                            <ColumnFilterHeader
                              label="Remaining In-Hand"
                              columnKey="outstanding"
                              data={imprestRecords}
                              accessor={imprestAccessor}
                              state={colState}
                              onStateChange={handleColFilterChange}
                              className="justify-end"
                            />
                          </div>
                        </TableHead>
                        <TableHead className="py-2.5 px-3 border-r border-border text-center font-bold w-[110px]">
                          <div className="flex justify-center">
                            <ColumnFilterHeader
                              label="Status"
                              columnKey="status"
                              data={imprestRecords}
                              accessor={imprestAccessor}
                              state={colState}
                              onStateChange={handleColFilterChange}
                            />
                          </div>
                        </TableHead>
                        <TableHead className="py-2.5 px-3 text-center w-[130px] font-bold">
                          Actions
                        </TableHead>
                      </TableRow>
                    </TableHeader>

                    <TableBody>
                      {isLoadingImprest ? (
                        <TableRow>
                          <TableCell colSpan={12} className="h-32 text-center text-muted-foreground text-xs">
                            Loading imprest records...
                          </TableCell>
                        </TableRow>
                      ) : paginatedRecords.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={12} className="h-44 text-center">
                            <div className="flex flex-col items-center justify-center space-y-2 text-muted-foreground max-w-sm mx-auto">
                              <Wallet className="h-8 w-8 text-muted-foreground/60" />
                              <p className="text-sm font-medium">No matching imprest entries found</p>
                              <p className="text-xs">
                                {hasActiveFilters
                                  ? "No records match your selected filters."
                                  : "Click '+ New Imprest Advance' to record the first disbursement."}
                              </p>
                              {hasActiveFilters && (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={resetAllFilters}
                                  className="mt-2 text-xs h-7.5"
                                >
                                  Reset All Filters
                                </Button>
                              )}
                            </div>
                          </TableCell>
                        </TableRow>
                      ) : (
                        paginatedRecords.map((row, index) => {
                          const { totalExpensed, remainingAmount, computedStatus } = calculateImprestTotals(row);
                          const billsCount = (row.expense_bills || []).length;
                          const isChecked = selectedVoucherIds.includes(row.id);

                          const modeBadgeColor =
                            row.payment_mode === "UPI"
                              ? "bg-purple-500/10 text-purple-600 dark:text-purple-400 border-purple-200"
                              : row.payment_mode === "NEFT" || row.payment_mode === "RTGS"
                              ? "bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-200"
                              : row.payment_mode === "CHEQUE"
                              ? "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-200"
                              : "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-200";

                          return (
                            <TableRow 
                              key={row.id} 
                              className={`border-b border-border/70 hover:bg-muted/15 text-xs transition-colors cursor-pointer ${
                                isChecked ? "bg-primary/5 dark:bg-primary/10" : ""
                              }`}
                              onClick={() => handleToggleVoucher(row.id)}
                            >
                              {/* Checkbox Column */}
                              <TableCell 
                                className="w-14 py-2.5 px-3 [&:has([role=checkbox])]:pr-3 border-r border-border text-center align-middle cursor-pointer"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleToggleVoucher(row.id);
                                }}
                              >
                                <div className="flex items-center justify-center">
                                  <Checkbox
                                    checked={isChecked}
                                    onCheckedChange={() => handleToggleVoucher(row.id)}
                                    onClick={(e) => e.stopPropagation()}
                                    aria-label={`Select ${row.imprest_no}`}
                                  />
                                </div>
                              </TableCell>

                              {/* S.No */}
                              <TableCell className="py-2.5 px-2.5 text-center font-mono text-xs text-muted-foreground border-r border-border">
                                {startIndex + index + 1}
                              </TableCell>

                              {/* Voucher No */}
                              <TableCell className="py-2.5 px-3 border-r border-border font-mono text-xs font-semibold text-primary whitespace-nowrap">
                                {row.imprest_no}
                              </TableCell>

                              {/* Date */}
                              <TableCell className="py-2.5 px-3 border-r border-border text-xs text-muted-foreground whitespace-nowrap">
                                {formatDateDMY(row.transaction_date)}
                              </TableCell>

                              {/* Staff Member */}
                              <TableCell className="py-2.5 px-3 border-r border-border">
                                <div className="space-y-0.5">
                                  <div className="flex items-center gap-1.5">
                                    <p className="font-semibold text-xs text-foreground">{row.staff_name}</p>
                                    <Badge variant="outline" className="font-mono text-[10px] px-1 py-0 font-normal">
                                      {row.emp_code}
                                    </Badge>
                                  </div>
                                  <p className="text-[11px] text-muted-foreground">
                                    {row.department || "General"}
                                  </p>
                                </div>
                              </TableCell>

                              {/* Project / Work Order */}
                              <TableCell className="py-2.5 px-3 border-r border-border">
                                <div className="space-y-0.5">
                                  {row.project_code === "NON_PROJECT" ||
                                  row.project_name === "Non-Project / General" ||
                                  row.project_name === "General / Non-Project Imprest" ? (
                                    <div className="inline-flex items-center gap-1 rounded bg-amber-500/10 dark:bg-amber-500/20 px-2 py-0.5 border border-amber-300 dark:border-amber-700 font-medium text-xs text-amber-800 dark:text-amber-300">
                                      <Wallet className="h-3 w-3 shrink-0" />
                                      <span>Non-Project / General</span>
                                    </div>
                                  ) : (
                                    <div className="inline-flex items-center gap-1 rounded bg-slate-100 dark:bg-slate-800/80 px-2 py-0.5 border border-slate-200 dark:border-slate-700 font-medium text-xs text-foreground">
                                      <Briefcase className="h-3 w-3 text-primary shrink-0" />
                                      <span className="truncate max-w-[190px]">{row.project_name || "General"}</span>
                                    </div>
                                  )}
                                  {row.purpose && (
                                    <p className="text-[10px] text-muted-foreground truncate max-w-[200px]" title={row.purpose}>
                                      {row.purpose}
                                    </p>
                                  )}
                                </div>
                              </TableCell>

                              {/* Mode */}
                              <TableCell className="py-2.5 px-3 border-r border-border">
                                <Badge variant="outline" className={`text-[10px] font-semibold ${modeBadgeColor}`}>
                                  {row.payment_mode}
                                </Badge>
                              </TableCell>

                              {/* Advance Given */}
                              <TableCell className="py-2.5 px-3 border-r border-border text-right font-bold text-xs text-foreground whitespace-nowrap">
                                {formatINR(row.amount)}
                              </TableCell>

                              {/* Real Expensed (Sum of Bills) */}
                              <TableCell className="py-2.5 px-3 border-r border-border text-right whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => setActiveBillsRecord(row)}
                                  className="inline-flex flex-col items-end group cursor-pointer"
                                  title="Click to view/add bills"
                                >
                                  <span className="font-bold text-xs text-emerald-600 dark:text-emerald-400 group-hover:underline">
                                    {formatINR(totalExpensed)}
                                  </span>
                                  <span className="text-[10px] text-muted-foreground flex items-center gap-0.5">
                                    <Receipt className="h-2.5 w-2.5" />
                                    {billsCount} {billsCount === 1 ? "bill" : "bills"}
                                  </span>
                                </button>
                              </TableCell>

                              {/* Remaining In-Hand */}
                              <TableCell className="py-2.5 px-3 border-r border-border text-right font-bold text-xs whitespace-nowrap">
                                <span
                                  className={
                                    remainingAmount > 0
                                      ? "text-amber-600 dark:text-amber-400"
                                      : remainingAmount === 0
                                      ? "text-muted-foreground"
                                      : "text-rose-600 dark:text-rose-400"
                                  }
                                >
                                  {formatINR(remainingAmount)}
                                </span>
                              </TableCell>

                              {/* Status */}
                              <TableCell className="py-2.5 px-3 border-r border-border text-center">
                                <span
                                  className={`inline-flex items-center justify-center gap-1 rounded-md text-[10px] px-2 py-0.5 font-semibold ${
                                    computedStatus === "Settled"
                                      ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30"
                                      : computedStatus === "Partially Expensed"
                                      ? "bg-amber-500/15 text-amber-700 dark:text-amber-400 border border-amber-500/30"
                                      : computedStatus === "Excess"
                                      ? "bg-rose-500/15 text-rose-700 dark:text-rose-400 border border-rose-500/30"
                                      : "bg-blue-500/15 text-blue-700 dark:text-blue-400 border border-blue-500/30"
                                  }`}
                                >
                                  {computedStatus === "Settled" ? (
                                    <CheckCircle2 className="h-3 w-3" />
                                  ) : computedStatus === "Excess" ? (
                                    <AlertTriangle className="h-3 w-3" />
                                  ) : (
                                    <Clock className="h-3 w-3" />
                                  )}
                                  {computedStatus === "Pending" ? "Unspent" : computedStatus}
                                </span>
                              </TableCell>

                              {/* Actions */}
                              <TableCell className="py-2.5 px-3 text-center">
                                <div className="flex items-center justify-center gap-1">
                                  {/* Pay Excess Reimbursement button */}
                                  {remainingAmount < 0 && (
                                    <Button
                                      variant="default"
                                      size="sm"
                                      className="h-7 px-2 text-[11px] gap-1 bg-rose-600 hover:bg-rose-700 text-white font-medium shadow-xs"
                                      onClick={() => handlePayExcessReimbursement(row)}
                                      title={`Reimburse excess expense of ${formatINR(Math.abs(remainingAmount))} via Bank Payment`}
                                    >
                                      <CreditCard className="h-3.5 w-3.5" />
                                      Pay Excess
                                    </Button>
                                  )}

                                  {/* Add / View Bills Button */}
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    className="h-7 px-2 text-[11px] gap-1 text-primary hover:bg-primary/10 border-primary/30"
                                    onClick={() => setActiveBillsRecord(row)}
                                    title="Record / View Submitted Bills"
                                  >
                                    <Receipt className="h-3.5 w-3.5" />
                                    Bills
                                  </Button>

                                  {/* View Voucher */}
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    className="h-7 w-7 p-0 text-slate-500 hover:text-primary"
                                    onClick={() => setSelectedForView(row)}
                                    title="View Voucher"
                                  >
                                    <Eye className="h-3.5 w-3.5" />
                                  </Button>

                                  {/* Print Voucher */}
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    className="h-7 w-7 p-0 text-slate-500 hover:text-primary"
                                    onClick={() => handlePrintVoucher(row)}
                                    title="Print Voucher"
                                  >
                                    <Printer className="h-3.5 w-3.5" />
                                  </Button>

                                  {/* Delete Voucher */}
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    className="h-7 w-7 p-0 text-destructive hover:bg-destructive/10"
                                    onClick={() => {
                                      if (confirm(`Are you sure you want to delete imprest voucher ${row.imprest_no}?`)) {
                                        deleteMutation.mutate(row.id);
                                      }
                                    }}
                                    title="Delete Voucher"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </Button>
                                </div>
                              </TableCell>
                            </TableRow>
                          );
                        })
                      )}
                    </TableBody>
                  </Table>
                </div>

                {/* Pagination Footer */}
                <div style={{ display: "none" }} className="px-3.5 py-2.5 border-t border-border bg-card flex flex-col sm:flex-row items-center justify-between gap-2.5 text-xs text-muted-foreground">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px]">Rows per page:</span>
                    <Select
                      value={pageSize}
                      onValueChange={(val) => {
                        setPageSize(val);
                        setCurrentPage(1);
                      }}
                    >
                      <SelectTrigger className="h-7.5 w-20 text-xs bg-background">
                        <SelectValue placeholder={pageSize} />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="10" className="text-xs">10</SelectItem>
                        <SelectItem value="20" className="text-xs">20</SelectItem>
                        <SelectItem value="50" className="text-xs">50</SelectItem>
                        <SelectItem value="all" className="text-xs">All</SelectItem>
                      </SelectContent>
                    </Select>
                    <span className="text-[11px] text-muted-foreground">
                      Showing {filteredRecords.length === 0 ? 0 : startIndex + 1} to{" "}
                      {Math.min(startIndex + rowsPerPage, filteredRecords.length)} of {filteredRecords.length} entries
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={currentPage <= 1 || pageSize === "all"}
                      onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                      className="h-7.5 px-2.5 text-xs"
                    >
                      <ChevronLeft className="h-3.5 w-3.5 mr-1" /> Previous
                    </Button>
                    <span className="px-2 font-mono text-[11px] font-medium text-foreground">
                      Page {currentPage} of {totalPages}
                    </span>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={currentPage >= totalPages || pageSize === "all"}
                      onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                      className="h-7.5 px-2.5 text-xs"
                    >
                      Next <ChevronRight className="h-3.5 w-3.5 ml-1" />
                    </Button>
                  </div>
                </div>
              </div>
            )}

            {/* ========================================================= */}
            {/* VIEW 2: STAFF MASTER SUMMARY (Person-wise Consolidation)  */}
            {/* ========================================================= */}
            {viewMode === "staff_master" && (
              <div className="border border-border rounded-lg bg-card overflow-hidden shadow-xs">
                <div className="p-3 bg-muted/30 border-b border-border flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold flex items-center gap-2">
                      <Users className="h-4 w-4 text-primary" />
                      Person-wise Imprest Master Summary
                    </h3>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Consolidated advance balances, real expenses incurred, and in-hand cash status by staff member.
                    </p>
                  </div>

                  {/* Export & Selection Action Buttons */}
                  <div className="flex flex-wrap items-center gap-2 self-end sm:self-auto">
                    {selectedStaffKeys.length > 0 && (
                      <div className="flex items-center gap-1.5">
                        <Badge className="bg-emerald-600 hover:bg-emerald-700 text-white font-mono text-xs px-2 py-0.5 shadow-2xs">
                          {selectedStaffKeys.length} Member{selectedStaffKeys.length > 1 ? "s" : ""} Selected
                        </Badge>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setSelectedStaffKeys([])}
                          className="h-7 text-xs text-muted-foreground hover:text-foreground px-2"
                        >
                          Clear Selection
                        </Button>
                      </div>
                    )}

                    <Button
                      size="sm"
                      variant="outline"
                      onClick={handleExportExcelReport}
                      className="h-8 text-xs gap-1.5 border-border bg-background hover:bg-muted font-medium text-foreground shadow-2xs"
                      title={selectedStaffKeys.length > 0 ? `Export Excel for ${selectedStaffKeys.length} selected member(s)` : "Export Excel for all staff members"}
                    >
                      <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
                      <span>Export Excel</span>
                      {selectedStaffKeys.length > 0 && (
                        <span className="ml-0.5 px-1.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold leading-none">
                          {selectedStaffKeys.length}
                        </span>
                      )}
                    </Button>

                    <Button
                      size="sm"
                      onClick={() => setIsReportModalOpen(true)}
                      className="h-8 text-xs gap-1.5 bg-primary text-primary-foreground font-semibold shadow-xs"
                      title="Preview and print formal Imprest Statement"
                    >
                      <Printer className="h-3.5 w-3.5" />
                      <span>View & Print Report</span>
                      {selectedStaffKeys.length > 0 && (
                        <span className="ml-0.5 px-1.5 py-0.5 rounded-full bg-white/25 text-primary-foreground text-[10px] font-bold leading-none">
                          {selectedStaffKeys.length}
                        </span>
                      )}
                    </Button>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <Table className="min-w-[950px]">
                    <TableHeader className="bg-muted/80">
                      <TableRow className="text-[11px] font-bold uppercase tracking-wider text-black dark:text-zinc-100 [&_th]:font-bold">
                        <TableHead className="w-14 px-3 py-2.5 [&:has([role=checkbox])]:pr-3 text-center align-middle font-bold">
                          <div className="flex items-center justify-center">
                            <Checkbox
                              checked={
                                staffMasterSummary.length > 0 &&
                                staffMasterSummary.every(s =>
                                  selectedStaffKeys.some(k => k.toLowerCase() === (s.emp_code || s.staff_name || "").trim().toLowerCase())
                                )
                              }
                              onCheckedChange={handleToggleSelectAllStaff}
                              aria-label="Select all staff members"
                            />
                          </div>
                        </TableHead>
                        <TableHead className="py-2.5 px-3 w-12 text-center">S.No</TableHead>
                        <TableHead className="py-2.5 px-3 min-w-[180px]">Staff Name</TableHead>
                        <TableHead className="py-2.5 px-3 w-[100px]">Emp Code</TableHead>
                        <TableHead className="py-2.5 px-3 w-[120px]">Department</TableHead>
                        <TableHead className="py-2.5 px-3 min-w-[200px]">Active Projects</TableHead>
                        <TableHead className="py-2.5 px-3 text-center w-[90px]">Vouchers</TableHead>
                        <TableHead className="py-2.5 px-3 text-right w-[120px]">Total Given</TableHead>
                        <TableHead className="py-2.5 px-3 text-right w-[120px]">Real Expensed</TableHead>
                        <TableHead className="py-2.5 px-3 text-right w-[130px]">In-Hand Cash</TableHead>
                        <TableHead className="py-2.5 px-3 text-center w-[120px]">Action</TableHead>
                      </TableRow>
                    </TableHeader>

                    <TableBody>
                      {staffMasterSummary.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={11} className="h-32 text-center text-xs text-muted-foreground">
                            No staff imprest records found.
                          </TableCell>
                        </TableRow>
                      ) : (
                        staffMasterSummary.map((staff, idx) => {
                          const projectBadges = Array.from(staff.projects);
                          const staffKey = (staff.emp_code || staff.staff_name || "").trim();
                          const isChecked = selectedStaffKeys.some(k => 
                            k.toLowerCase() === staffKey.toLowerCase() || 
                            k.toLowerCase() === (staff.staff_name || "").trim().toLowerCase()
                          );
                          return (
                            <TableRow 
                              key={staffKey || idx} 
                              className={`hover:bg-muted/15 text-xs border-b border-border/70 cursor-pointer transition-colors ${isChecked ? "bg-primary/5 dark:bg-primary/10" : ""}`}
                              onClick={() => handleToggleStaff(staffKey)}
                            >
                              <TableCell 
                                className="w-14 px-3 py-3 [&:has([role=checkbox])]:pr-3 text-center align-middle cursor-pointer" 
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleToggleStaff(staffKey);
                                }}
                              >
                                <div className="flex items-center justify-center">
                                  <Checkbox
                                    checked={isChecked}
                                    onCheckedChange={() => handleToggleStaff(staffKey)}
                                    onClick={(e) => e.stopPropagation()}
                                    aria-label={`Select ${staff.staff_name}`}
                                  />
                                </div>
                              </TableCell>
                              <TableCell className="py-3 px-3 text-center font-mono text-muted-foreground">
                                {idx + 1}
                              </TableCell>
                              <TableCell className="py-3 px-3 font-semibold text-foreground">
                                {staff.staff_name}
                              </TableCell>
                              <TableCell className="py-3 px-3 font-mono">
                                <Badge variant="outline" className="text-[10px] font-normal">
                                  {staff.emp_code}
                                </Badge>
                              </TableCell>
                              <TableCell className="py-3 px-3 text-muted-foreground">
                                {staff.department}
                              </TableCell>
                              <TableCell className="py-3 px-3">
                                <div className="flex flex-wrap gap-1">
                                  {projectBadges.map((p) => (
                                    <Badge key={p} variant="secondary" className="text-[10px] px-1.5 py-0 font-normal">
                                      {p}
                                    </Badge>
                                  ))}
                                </div>
                              </TableCell>
                              <TableCell className="py-3 px-3 text-center font-semibold">
                                <Badge variant="outline" className="text-[11px]">
                                  {staff.vouchers.length} {staff.vouchers.length === 1 ? "Advance" : "Advances"}
                                </Badge>
                              </TableCell>
                              <TableCell className="py-3 px-3 text-right font-bold text-foreground">
                                {formatINR(staff.totalDisbursed)}
                              </TableCell>
                              <TableCell className="py-3 px-3 text-right font-bold text-emerald-600 dark:text-emerald-400">
                                {formatINR(staff.totalExpensed)}
                              </TableCell>
                              <TableCell className="py-3 px-3 text-right font-bold">
                                <span
                                  className={
                                    staff.remainingBalance > 0
                                      ? "text-amber-600 dark:text-amber-400"
                                      : staff.remainingBalance === 0
                                      ? "text-muted-foreground"
                                      : "text-rose-600 dark:text-rose-400"
                                  }
                                >
                                  {formatINR(staff.remainingBalance)}
                                </span>
                              </TableCell>
                              <TableCell className="py-3 px-3 text-center">
                                <div className="flex items-center justify-center gap-1.5">
                                  {staff.remainingBalance < 0 && (
                                    <Button
                                      variant="default"
                                      size="sm"
                                      className="h-7 text-[11px] gap-1 bg-rose-600 hover:bg-rose-700 text-white font-medium shadow-xs"
                                      onClick={() => {
                                        const excessVoucher = imprestRecords.find(
                                          (r) => (r.emp_code === staff.emp_code || r.staff_name === staff.staff_name) &&
                                                 calculateImprestTotals(r).remainingAmount < 0
                                        );
                                        if (excessVoucher) {
                                          handlePayExcessReimbursement(excessVoucher);
                                        } else {
                                          setFilterStaff(staff.emp_code);
                                          setViewMode("vouchers");
                                        }
                                      }}
                                      title={`Reimburse excess expense of ${formatINR(Math.abs(staff.remainingBalance))} via Bank Payment`}
                                    >
                                      <CreditCard className="h-3 w-3" /> Pay Excess
                                    </Button>
                                  )}
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    className="h-7 text-[11px] gap-1 text-primary hover:bg-primary/10"
                                    onClick={() => {
                                      setFilterStaff(staff.emp_code);
                                      setViewMode("vouchers");
                                    }}
                                  >
                                    <FileText className="h-3 w-3" /> View Entries
                                  </Button>
                                </div>
                              </TableCell>
                            </TableRow>
                          );
                        })
                      )}
                    </TableBody>
                  </Table>
                </div>
              </div>
            )}

            {/* ========================================================= */}
            {/* VIEW 3: PROJECT MASTER SUMMARY (Project-wise Consolidation)*/}
            {/* ========================================================= */}
            {viewMode === "project_master" && (
              <div className="border border-border rounded-lg bg-card overflow-hidden shadow-xs">
                <div className="p-3 bg-muted/30 border-b border-border flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-bold flex items-center gap-2">
                      <FolderGit2 className="h-4 w-4 text-primary" />
                      Project & Work Order Imprest Master Summary
                    </h3>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Monitor overall site imprest allocations, actual bill expenses, and remaining unspent cash per project.
                    </p>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <Table className="min-w-[950px]">
                    <TableHeader className="bg-muted/80">
                      <TableRow className="text-[11px] font-bold uppercase tracking-wider text-black dark:text-zinc-100 [&_th]:font-bold">
                        <TableHead className="py-2.5 px-3 w-12 text-center">S.No</TableHead>
                        <TableHead className="py-2.5 px-3 min-w-[220px]">Project / Work Order</TableHead>
                        <TableHead className="py-2.5 px-3 min-w-[180px]">Site Staff Involved</TableHead>
                        <TableHead className="py-2.5 px-3 text-center w-[100px]">Vouchers</TableHead>
                        <TableHead className="py-2.5 px-3 text-right w-[130px]">Total Allocated</TableHead>
                        <TableHead className="py-2.5 px-3 text-right w-[130px]">Real Expensed</TableHead>
                        <TableHead className="py-2.5 px-3 text-right w-[140px]">Unspent Balance</TableHead>
                        <TableHead className="py-2.5 px-3 text-center w-[120px]">Action</TableHead>
                      </TableRow>
                    </TableHeader>

                    <TableBody>
                      {projectMasterSummary.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={8} className="h-32 text-center text-xs text-muted-foreground">
                            No project imprest records found.
                          </TableCell>
                        </TableRow>
                      ) : (
                        projectMasterSummary.map((proj, idx) => {
                          const staffArray = Array.from(proj.staffMembers);
                          return (
                            <TableRow key={proj.project_name} className="hover:bg-muted/15 text-xs border-b border-border/70">
                              <TableCell className="py-3 px-3 text-center font-mono text-muted-foreground">
                                {idx + 1}
                              </TableCell>
                              <TableCell className="py-3 px-3 font-semibold text-foreground">
                                <div className="flex items-center gap-1.5">
                                  <Briefcase className="h-3.5 w-3.5 text-primary shrink-0" />
                                  <span>{proj.project_name}</span>
                                </div>
                              </TableCell>
                              <TableCell className="py-3 px-3">
                                <div className="flex flex-wrap gap-1">
                                  {staffArray.map((st) => (
                                    <Badge key={st} variant="secondary" className="text-[10px] px-1.5 py-0">
                                      {st}
                                    </Badge>
                                  ))}
                                </div>
                              </TableCell>
                              <TableCell className="py-3 px-3 text-center font-semibold">
                                <Badge variant="outline" className="text-[11px]">
                                  {proj.vouchers.length} {proj.vouchers.length === 1 ? "Voucher" : "Vouchers"}
                                </Badge>
                              </TableCell>
                              <TableCell className="py-3 px-3 text-right font-bold text-foreground">
                                {formatINR(proj.totalDisbursed)}
                              </TableCell>
                              <TableCell className="py-3 px-3 text-right font-bold text-emerald-600 dark:text-emerald-400">
                                {formatINR(proj.totalExpensed)}
                              </TableCell>
                              <TableCell className="py-3 px-3 text-right font-bold">
                                <span
                                  className={
                                    proj.remainingBalance > 0
                                      ? "text-amber-600 dark:text-amber-400"
                                      : proj.remainingBalance === 0
                                      ? "text-muted-foreground"
                                      : "text-rose-600 dark:text-rose-400"
                                  }
                                >
                                  {formatINR(proj.remainingBalance)}
                                </span>
                              </TableCell>
                              <TableCell className="py-3 px-3 text-center">
                                <Button
                                  variant="outline"
                                  size="sm"
                                  className="h-7 text-[11px] gap-1 text-primary hover:bg-primary/10"
                                  onClick={() => {
                                    setFilterProject(proj.project_name);
                                    setViewMode("vouchers");
                                  }}
                                >
                                  <FileText className="h-3 w-3" /> View Entries
                                </Button>
                              </TableCell>
                            </TableRow>
                          );
                        })
                      )}
                    </TableBody>
                  </Table>
                </div>
              </div>
            )}
          </>
        ) : (
          /* ========================================================= */
          /* CREATE IMPREST ADVANCE VIEW                               */
          /* ========================================================= */
          <div className="space-y-3.5">
            {/* Top Back Navigation Bar */}
            <div className="flex items-center justify-between gap-3 p-3 bg-card border border-border rounded-lg shadow-xs">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  handleResetForm();
                  setActiveTab("list");
                }}
                className="gap-1.5 h-8 text-xs font-semibold cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Back to Imprest Master
              </Button>
              <Badge variant="outline" className="font-mono text-xs">
                Next Voucher: {generateNextImprestNo(imprestRecords)}
              </Badge>
            </div>

            <Card className="border shadow-sm">
              <CardHeader className="bg-muted/30 border-b pb-4">
                <div className="flex items-center justify-between">
                  <div>
                    <CardTitle className="text-base sm:text-lg flex items-center gap-2">
                      <Wallet className="h-5 w-5 text-primary" />
                      Record New Imprest Advance
                    </CardTitle>
                    <CardDescription className="text-xs mt-1">
                      Disburse a separate, tracked petty cash advance to staff for a specific project or order.
                    </CardDescription>
                  </div>
                  <Badge variant="outline" className="font-mono text-xs">
                    Next: {generateNextImprestNo(imprestRecords)}
                  </Badge>
                </div>
              </CardHeader>

              <CardContent className="p-5 sm:p-6 space-y-6">
                {/* Step 1: Staff Selection */}
                <div className="space-y-3">
                  <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                    <User className="h-3.5 w-3.5 text-primary" />
                    1. Select Staff Member <span className="text-destructive">*</span>
                  </Label>

                  <div className="relative">
                    <div
                      className="flex items-center justify-between w-full border rounded-md px-3 py-2 bg-background cursor-pointer hover:border-primary transition-colors text-xs"
                      onClick={() => setIsStaffDropdownOpen(!isStaffDropdownOpen)}
                    >
                      {selectedStaff ? (
                        <div className="flex items-center gap-2">
                          <Badge variant="secondary" className="font-mono text-xs">
                            {selectedStaff.emp_id}
                          </Badge>
                          <span className="font-semibold text-foreground">{selectedStaff.name}</span>
                          <span className="text-muted-foreground">({selectedStaff.department || "General"})</span>
                        </div>
                      ) : (
                        <span className="text-muted-foreground">
                          Click to search and select staff member...
                        </span>
                      )}
                      <ChevronsUpDown className="h-4 w-4 text-muted-foreground" />
                    </div>

                    {isStaffDropdownOpen && (
                      <div className="absolute z-50 left-0 right-0 mt-1 bg-popover text-popover-foreground border rounded-md shadow-lg max-h-80 overflow-hidden flex flex-col">
                        <div className="p-2 border-b bg-muted/40 sticky top-0 flex items-center gap-2">
                          <Search className="h-4 w-4 text-muted-foreground" />
                          <Input
                            autoFocus
                            placeholder="Type staff name or employee code..."
                            value={staffSearchQuery}
                            onChange={(e) => setStaffSearchQuery(e.target.value)}
                            className="h-8 text-xs bg-background"
                          />
                        </div>

                        <div className="overflow-y-auto max-h-60 p-1 divide-y divide-border/40">
                          {isLoadingStaff ? (
                            <div className="p-4 text-center text-xs text-muted-foreground">
                              Loading staff records...
                            </div>
                          ) : filteredStaffList.length === 0 ? (
                            <div className="p-4 text-center text-xs text-muted-foreground">
                              No staff found matching "{staffSearchQuery}"
                            </div>
                          ) : (
                            filteredStaffList.map((s) => {
                              const isSelected = selectedStaff?.emp_id === s.emp_id;
                              return (
                                <div
                                  key={s.emp_id}
                                  onClick={() => handleSelectStaff(s)}
                                  className={`p-2 flex items-center justify-between text-xs cursor-pointer rounded-sm hover:bg-accent hover:text-accent-foreground ${
                                    isSelected ? "bg-accent/80 font-medium" : ""
                                  }`}
                                >
                                  <div className="flex items-center gap-2">
                                    <Badge variant="outline" className="font-mono text-[10px]">
                                      {s.emp_id}
                                    </Badge>
                                    <span className="font-medium">{s.name}</span>
                                    {s.department && (
                                      <Badge variant="secondary" className="text-[10px] px-1 py-0">
                                        {s.department}
                                      </Badge>
                                    )}
                                  </div>
                                  <div className="text-[11px] text-muted-foreground">
                                    {s.bank_name ? `${s.bank_name}` : "No Bank"}
                                  </div>
                                </div>
                              );
                            })
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Selected Staff Profile Card */}
                  {selectedStaff && (
                    <div className="p-3.5 rounded-md border bg-accent/20 space-y-2.5 mt-2 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2">
                        <div className="flex items-center gap-2">
                          <div className="h-7 w-7 rounded-full bg-primary/20 text-primary flex items-center justify-center font-bold text-xs">
                            {selectedStaff.name.charAt(0).toUpperCase()}
                          </div>
                          <div>
                            <p className="font-semibold text-foreground">{selectedStaff.name}</p>
                            <p className="text-[11px] text-muted-foreground">
                              Emp Code: <span className="font-mono font-medium">{selectedStaff.emp_id}</span>
                              {selectedStaff.designation && ` • ${selectedStaff.designation}`}
                            </p>
                          </div>
                        </div>
                        <Badge variant="outline" className="bg-background text-[11px]">
                          Dept: {selectedStaff.department || "General"}
                        </Badge>
                      </div>

                      {/* Staff Bank fields */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
                        <div className="space-y-1">
                          <span className="text-muted-foreground text-[11px]">Staff Bank:</span>
                          <Input
                            value={targetBankName}
                            onChange={(e) => setTargetBankName(e.target.value)}
                            placeholder="Bank Name"
                            className="h-8 text-xs bg-background"
                          />
                        </div>
                        <div className="space-y-1">
                          <span className="text-muted-foreground text-[11px]">Account Number:</span>
                          <Input
                            value={targetAccountNo}
                            onChange={(e) => setTargetAccountNo(e.target.value)}
                            placeholder="Account Number"
                            className="h-8 text-xs font-mono bg-background"
                          />
                        </div>
                        <div className="space-y-1">
                          <span className="text-muted-foreground text-[11px]">IFSC Code:</span>
                          <Input
                            value={targetIfsc}
                            onChange={(e) => setTargetIfsc(e.target.value.toUpperCase())}
                            placeholder="IFSC Code"
                            className="h-8 text-xs font-mono uppercase bg-background"
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Step 2: Project vs Non-Project Allocation (Separate Tabs) */}
                <div className="border-t pt-5 space-y-3.5">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                      <Briefcase className="h-3.5 w-3.5 text-primary" />
                      2. Allocation Mode <span className="text-destructive">*</span>
                    </Label>
                  </div>

                  {/* Separate Tabs Segmented Control */}
                  <div className="inline-flex items-center p-1 bg-muted/70 rounded-lg border border-border/80">
                    <button
                      type="button"
                      onClick={() => setAllocationTab("project")}
                      className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-semibold transition-all cursor-pointer ${
                        allocationTab === "project"
                          ? "bg-background text-primary shadow-xs"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      <Building2 className="h-3.5 w-3.5" />
                      Precast Project Related
                    </button>

                    <button
                      type="button"
                      onClick={() => setAllocationTab("non_project")}
                      className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-semibold transition-all cursor-pointer ${
                        allocationTab === "non_project"
                          ? "bg-background text-primary shadow-xs"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      <Wallet className="h-3.5 w-3.5" />
                      Non-Project / General Expense
                    </button>
                  </div>

                  {/* TAB 1: Precast Project Related */}
                  {allocationTab === "project" ? (
                    <div className="p-3.5 rounded-lg border bg-muted/20 space-y-2 max-w-xl">
                      <Label className="text-xs font-medium">
                        Select Precast Project / Work Order <span className="text-destructive">*</span>
                      </Label>
                      <Select
                        value={selectedProjectCode}
                        onValueChange={(val) => setSelectedProjectCode(val)}
                      >
                        <SelectTrigger className="h-9 text-xs bg-background">
                          <SelectValue placeholder="-- Choose Project from Precast Catalog --" />
                        </SelectTrigger>
                        <SelectContent>
                          {projectList.map((p) => (
                            <SelectItem key={p.project_code} value={p.project_code} className="text-xs">
                              {p.project_name} ({p.project_code})
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <p className="text-[11px] text-muted-foreground">
                        This advance will be tracked and accounted under the selected precast project.
                      </p>
                    </div>
                  ) : (
                    /* TAB 2: Non-Project / General Expense */
                    <div className="p-3.5 rounded-lg border border-amber-500/20 bg-amber-500/5 space-y-2 max-w-xl">
                      <Label className="text-xs font-medium">
                        Expense Purpose / Description (Not Related to Project) <span className="text-destructive">*</span>
                      </Label>
                      <Input
                        placeholder="e.g. Office pantry expenses, Vehicle emergency repair, Staff site mess advance..."
                        value={nonProjectNarration}
                        onChange={(e) => setNonProjectNarration(e.target.value)}
                        className="h-9 text-xs bg-background"
                        autoFocus
                      />
                      <p className="text-[11px] text-muted-foreground">
                        This advance will be recorded under <strong>Non-Project / General</strong>. This text will <strong>not</strong> be added to the project dropdown list.
                      </p>
                    </div>
                  )}
                </div>

                {/* Step 3: Transaction & Payment Details */}
                <div className="border-t pt-5 space-y-4">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                    <CreditCard className="h-3.5 w-3.5 text-primary" />
                    3. Disbursement & Payment Details
                  </h3>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                    {/* Date */}
                    <div className="space-y-1.5">
                      <Label className="text-xs font-medium">
                        Disbursement Date <span className="text-destructive">*</span>
                      </Label>
                      <Input
                        type="date"
                        value={txnDate}
                        onChange={(e) => setTxnDate(e.target.value)}
                        className="h-9 text-xs"
                      />
                    </div>

                    {/* Amount */}
                    <div className="space-y-1.5">
                      <Label className="text-xs font-medium">
                        Imprest Advance Amount (₹) <span className="text-destructive">*</span>
                      </Label>
                      <div className="relative">
                        <span className="absolute left-3 top-2.5 text-muted-foreground text-xs font-bold">
                          ₹
                        </span>
                        <Input
                          type="number"
                          min="1"
                          step="any"
                          placeholder="e.g. 5000"
                          value={amount}
                          onChange={(e) => setAmount(e.target.value)}
                          className="h-9 pl-7 text-xs font-bold"
                        />
                      </div>
                      {amountWordsPreview && (
                        <p className="text-[11px] text-primary font-medium italic mt-0.5">
                          {amountWordsPreview}
                        </p>
                      )}
                    </div>

                    {/* Mode */}
                    <div className="space-y-1.5">
                      <Label className="text-xs font-medium">
                        Payment Mode <span className="text-destructive">*</span>
                      </Label>
                      <Select
                        value={paymentMode}
                        onValueChange={(v) => setPaymentMode(v as ImprestPaymentMode)}
                      >
                        <SelectTrigger className="h-9 text-xs">
                          <SelectValue placeholder="Select Mode" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="NEFT">NEFT (Electronic Transfer)</SelectItem>
                          <SelectItem value="RTGS">RTGS (Electronic Transfer)</SelectItem>
                          <SelectItem value="UPI">UPI (Unified Payments Interface)</SelectItem>
                          <SelectItem value="CHEQUE">Cheque</SelectItem>
                          <SelectItem value="CASH">Cash (Petty Cash Counter)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  {/* Company Bank & Purpose */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                    <div className="space-y-1.5">
                      <Label className="text-xs font-medium flex items-center gap-1">
                        <Landmark className="h-3.5 w-3.5 text-muted-foreground" />
                        Company Source Bank {paymentMode !== "CASH" && <span className="text-destructive">*</span>}
                      </Label>
                      <Select
                        value={companyBankId}
                        onValueChange={(v) => setCompanyBankId(v)}
                        disabled={paymentMode === "CASH"}
                      >
                        <SelectTrigger className="h-9 text-xs">
                          <SelectValue
                            placeholder={
                              paymentMode === "CASH"
                                ? "Cash In Hand (Company Safe)"
                                : "Select Company Source Bank"
                            }
                          />
                        </SelectTrigger>
                        <SelectContent>
                          {companyBanks.map((b) => (
                            <SelectItem key={b.id} value={b.id}>
                              <div className="flex items-center gap-2 text-xs">
                                <span className="font-semibold">{b.bank_name}</span>
                                <span className="text-muted-foreground">
                                  (A/C: {maskAccountNumber(b.account_number)})
                                </span>
                              </div>
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    <div className="space-y-1.5">
                      <Label className="text-xs font-medium">Purpose / Advance Narration</Label>
                      <Input
                        placeholder="e.g. Site Travel & Consumables advance for foundation work"
                        value={purpose}
                        onChange={(e) => setPurpose(e.target.value)}
                        className="h-9 text-xs"
                      />
                    </div>
                  </div>

                  {/* Mode-Specific Input Details */}
                  <div className="p-3.5 rounded-md border bg-muted/20 space-y-3">
                    <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
                      {paymentMode} Transaction Details
                    </p>

                    {(paymentMode === "NEFT" || paymentMode === "RTGS") && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1">
                          <Label className="text-xs font-medium">
                            UTR / Transfer Ref No <span className="text-destructive">*</span>
                          </Label>
                          <Input
                            placeholder="e.g. UTR123456789012"
                            value={refNo}
                            onChange={(e) => setRefNo(e.target.value)}
                            className="h-8 text-xs font-mono uppercase bg-background"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-xs font-medium">Beneficiary Staff Name</Label>
                          <Input
                            value={selectedStaff ? selectedStaff.name : ""}
                            readOnly
                            className="h-8 text-xs bg-muted"
                          />
                        </div>
                      </div>
                    )}

                    {paymentMode === "UPI" && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1">
                          <Label className="text-xs font-medium">
                            UPI Ref / Tx ID <span className="text-destructive">*</span>
                          </Label>
                          <Input
                            placeholder="e.g. UPI32984920492"
                            value={refNo}
                            onChange={(e) => setRefNo(e.target.value)}
                            className="h-8 text-xs font-mono bg-background"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-xs font-medium">Staff Payee UPI ID</Label>
                          <Input
                            placeholder="staff@upi"
                            value={targetUpiId}
                            onChange={(e) => setTargetUpiId(e.target.value)}
                            className="h-8 text-xs font-mono bg-background"
                          />
                        </div>
                      </div>
                    )}

                    {paymentMode === "CHEQUE" && (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div className="space-y-1">
                          <Label className="text-xs font-medium">
                            Cheque Number <span className="text-destructive">*</span>
                          </Label>
                          <Input
                            placeholder="e.g. 000452"
                            value={chequeNo}
                            onChange={(e) => setChequeNo(e.target.value)}
                            className="h-8 text-xs font-mono bg-background"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-xs font-medium">Cheque Date</Label>
                          <Input
                            type="date"
                            value={chequeDate}
                            onChange={(e) => setChequeDate(e.target.value)}
                            className="h-8 text-xs bg-background"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-xs font-medium">Crossing Type</Label>
                          <Select value={chequeType} onValueChange={setChequeType}>
                            <SelectTrigger className="h-8 text-xs bg-background">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="A/C PAYEE">A/C Payee</SelectItem>
                              <SelectItem value="BEARER">Bearer</SelectItem>
                              <SelectItem value="ORDER">Order</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                      </div>
                    )}

                    {paymentMode === "CASH" && (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div className="space-y-1">
                          <Label className="text-xs font-medium">Cash Voucher Slip No</Label>
                          <Input
                            placeholder="e.g. CV-2026-001"
                            value={cashVoucherNo}
                            onChange={(e) => setCashVoucherNo(e.target.value)}
                            className="h-8 text-xs font-mono bg-background"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-xs font-medium">Handed Over By</Label>
                          <Input
                            value={handedOverBy}
                            onChange={(e) => setHandedOverBy(e.target.value)}
                            className="h-8 text-xs bg-background"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-xs font-medium">Handed Over To</Label>
                          <Input
                            value={handedOverTo}
                            onChange={(e) => setHandedOverTo(e.target.value)}
                            className="h-8 text-xs bg-background"
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Remarks */}
                  <div className="space-y-1.5">
                    <Label className="text-xs font-medium">Internal Notes / Remarks</Label>
                    <Textarea
                      placeholder="Add any internal accounting notes, site manager approvals..."
                      value={remarks}
                      onChange={(e) => setRemarks(e.target.value)}
                      className="text-xs min-h-[50px]"
                    />
                  </div>
                </div>

                {/* Form Buttons */}
                <div className="flex items-center justify-end gap-3 pt-4 border-t">
                  <Button
                    variant="outline"
                    onClick={handleResetForm}
                    disabled={saveMutation.isPending}
                    className="h-8.5 text-xs"
                  >
                    Reset
                  </Button>
                  <Button
                    onClick={() => saveMutation.mutate()}
                    disabled={saveMutation.isPending}
                    className="gap-2 px-6 h-8.5 text-xs font-semibold bg-primary text-primary-foreground"
                  >
                    {saveMutation.isPending ? (
                      <>Saving Advance...</>
                    ) : (
                      <>
                        <CheckCircle2 className="h-4 w-4" />
                        Confirm & Record Imprest Advance
                      </>
                    )}
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>
        )}
      </div>

      {/* ========================================================= */}
      {/* EXPENSE BILLS / EXPENSE ENTRY DIALOG                      */}
      {/* ========================================================= */}
      {activeBillsRecord && (
        <Dialog
          open={!!activeBillsRecord}
          onOpenChange={(open) => {
            if (!open) {
              setActiveBillsRecord(null);
            }
          }}
        >
          <DialogContent className="max-w-3xl max-h-[92vh] overflow-y-auto">
            <DialogHeader className="border-b pb-3">
              <DialogTitle className="flex items-center justify-between text-base font-bold">
                <span className="flex items-center gap-2">
                  <Receipt className="h-5 w-5 text-primary" />
                  Imprest Expense Bills & Real Expenses
                </span>
                <Badge variant="outline" className="font-mono text-xs">
                  {activeBillsRecord.imprest_no}
                </Badge>
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground pt-1">
                Enter and track submitted expense vouchers & bills against this advance to monitor remaining in-hand cash.
              </DialogDescription>
            </DialogHeader>

            {/* Live Financial Summary Banner */}
            {(() => {
              const { totalExpensed, remainingAmount, computedStatus } = calculateImprestTotals(activeBillsRecord);
              return (
                <div className="space-y-4 py-2 text-xs">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 p-3 rounded-lg bg-muted/40 border border-border">
                    <div className="space-y-0.5">
                      <span className="text-[10px] text-muted-foreground uppercase font-semibold">Staff Member</span>
                      <p className="font-bold text-foreground text-xs truncate">{activeBillsRecord.staff_name}</p>
                      <p className="font-mono text-[10px] text-muted-foreground">{activeBillsRecord.emp_code}</p>
                    </div>

                    <div className="space-y-0.5">
                      <span className="text-[10px] text-muted-foreground uppercase font-semibold">Project / Order</span>
                      <p className="font-bold text-primary text-xs truncate">
                        {activeBillsRecord.project_name || "General"}
                      </p>
                      <p className="text-[10px] text-muted-foreground">{formatDateDMY(activeBillsRecord.transaction_date)}</p>
                    </div>

                    <div className="space-y-0.5">
                      <span className="text-[10px] text-muted-foreground uppercase font-semibold">Advance Given</span>
                      <p className="font-bold text-foreground text-sm font-mono">
                        {formatINR(activeBillsRecord.amount)}
                      </p>
                      <p className="text-[10px] text-emerald-600 font-medium">
                        Spent: {formatINR(totalExpensed)}
                      </p>
                    </div>

                    <div className="space-y-0.5">
                      <span className="text-[10px] text-muted-foreground uppercase font-semibold">Remaining In-Hand</span>
                      <p
                        className={`font-bold text-sm font-mono ${
                          remainingAmount > 0
                            ? "text-amber-600 dark:text-amber-400"
                            : remainingAmount === 0
                            ? "text-muted-foreground"
                            : "text-rose-600 dark:text-rose-400"
                        }`}
                      >
                        {formatINR(remainingAmount)}
                      </p>
                      <Badge
                        variant="outline"
                        className={`text-[9px] px-1 py-0 ${
                          computedStatus === "Settled"
                            ? "bg-emerald-500/10 text-emerald-700 border-emerald-300"
                            : computedStatus === "Partially Expensed"
                            ? "bg-amber-500/10 text-amber-700 border-amber-300"
                            : computedStatus === "Excess"
                            ? "bg-rose-500/10 text-rose-700 border-rose-300"
                            : "bg-blue-500/10 text-blue-700 border-blue-300"
                        }`}
                      >
                        {computedStatus === "Pending" ? "Unspent" : computedStatus}
                      </Badge>
                    </div>
                  </div>

                  {/* Excess Expensed Alert & Direct Bank Payment Reimbursement */}
                  {remainingAmount < 0 && (
                    <div className="p-3 rounded-lg border border-rose-300 dark:border-rose-900 bg-rose-500/10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-xs">
                      <div className="flex items-center gap-2">
                        <AlertTriangle className="h-4 w-4 text-rose-600 dark:text-rose-400 shrink-0" />
                        <div>
                          <p className="text-xs font-bold text-rose-700 dark:text-rose-300">
                            Staff Spent Excess of {formatINR(Math.abs(remainingAmount))}
                          </p>
                          <p className="text-[11px] text-muted-foreground">
                            Reimburse this excess balance to {activeBillsRecord.staff_name} via Bank Payment. Once paid, the negative excess is automatically settled.
                          </p>
                        </div>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        className="h-7 px-3 text-xs bg-rose-600 hover:bg-rose-700 text-white font-medium gap-1.5 shrink-0 shadow-sm"
                        onClick={() => handlePayExcessReimbursement(activeBillsRecord)}
                      >
                        <CreditCard className="h-3.5 w-3.5" />
                        Pay Reimbursement
                      </Button>
                    </div>
                  )}

                  {/* Add New Expense Bill Form Card */}
                  <div className="p-3.5 rounded-lg border border-primary/20 bg-primary/5 space-y-3">
                    <p className="text-xs font-bold flex items-center gap-1.5 text-primary">
                      <Plus className="h-3.5 w-3.5" />
                      Add Submitted Expense Bill / Voucher
                    </p>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      {/* Bill Date */}
                      <div className="space-y-1 sm:col-span-1">
                        <Label className="text-[11px] font-medium">Bill Date *</Label>
                        <Input
                          type="date"
                          value={billDate}
                          onChange={(e) => setBillDate(e.target.value)}
                          className="h-8 text-xs bg-background"
                        />
                      </div>

                      {/* Expense Head */}
                      <div className="space-y-1 sm:col-span-2">
                        <Label className="text-[11px] font-medium">Expense Category / Head *</Label>
                        <Select value={expenseHead} onValueChange={setExpenseHead}>
                          <SelectTrigger className="h-8 text-xs bg-background">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {EXPENSE_HEAD_OPTIONS.map((head) => (
                              <SelectItem key={head} value={head} className="text-xs">
                                {head}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 items-end">
                      {/* Description */}
                      <div className="space-y-1 sm:col-span-3">
                        <Label className="text-[11px] font-medium">
                          Bill Description / Narration / Vendor{" "}
                          <span className="text-muted-foreground font-normal">(Optional)</span>
                        </Label>
                        <Input
                          placeholder="e.g. Crane diesel for slab erection, travel bus ticket, site hardware (optional)..."
                          value={billDescription}
                          onChange={(e) => setBillDescription(e.target.value)}
                          className="h-8 text-xs bg-background"
                        />
                      </div>

                      {/* Amount & Add Button */}
                      <div className="space-y-1">
                        <Label className="text-[11px] font-medium">Bill Amount (₹) *</Label>
                        <Input
                          type="number"
                          min="1"
                          step="any"
                          placeholder="e.g. 1500"
                          value={billAmount}
                          onChange={(e) => setBillAmount(e.target.value)}
                          className="h-8 text-xs font-bold bg-background"
                          onKeyDown={(e) => {
                            if (e.key === "Enter") handleAddBill();
                          }}
                        />
                      </div>
                    </div>

                    <div className="flex justify-end pt-1">
                      <Button
                        size="sm"
                        onClick={handleAddBill}
                        disabled={isSavingBill}
                        className="h-8 px-4 text-xs font-semibold bg-primary text-primary-foreground gap-1.5"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        {isSavingBill ? "Saving Bill..." : "Add Expense Bill"}
                      </Button>
                    </div>
                  </div>

                  {/* Submitted Bills Table */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-bold text-foreground flex items-center gap-1.5">
                        <FileSpreadsheet className="h-3.5 w-3.5 text-muted-foreground" />
                        Submitted Bills Log ({(activeBillsRecord.expense_bills || []).length})
                      </h4>
                      <span className="text-[11px] text-muted-foreground">
                        Total Expensed: <strong className="text-foreground">{formatINR(totalExpensed)}</strong>
                      </span>
                    </div>

                    <div className="border border-border rounded-md overflow-hidden">
                      <Table>
                        <TableHeader className="bg-muted/70">
                          <TableRow className="text-[11px] font-bold uppercase tracking-wider [&_th]:font-bold">
                            <TableHead className="py-2 px-2.5 w-10 text-center">#</TableHead>
                            <TableHead className="py-2 px-2.5 w-24">Date</TableHead>
                            <TableHead className="py-2 px-2.5 min-w-[140px]">Expense Head</TableHead>
                            <TableHead className="py-2 px-2.5 min-w-[180px]">Description</TableHead>
                            <TableHead className="py-2 px-2.5 text-right w-28">Amount (₹)</TableHead>
                            <TableHead className="py-2 px-2 text-center w-12"></TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {(activeBillsRecord.expense_bills || []).length === 0 ? (
                            <TableRow>
                              <TableCell colSpan={6} className="h-24 text-center text-xs text-muted-foreground">
                                No expense bills submitted yet. Use the form above to record submitted bills.
                              </TableCell>
                            </TableRow>
                          ) : (
                            (activeBillsRecord.expense_bills || []).map((bill, bIdx) => (
                              <TableRow key={bill.id} className="text-xs hover:bg-muted/10 border-b border-border/70">
                                <TableCell className="py-2 px-2.5 text-center font-mono text-muted-foreground">
                                  {bIdx + 1}
                                </TableCell>
                                <TableCell className="py-2 px-2.5 text-muted-foreground whitespace-nowrap">
                                  {formatDateDMY(bill.bill_date)}
                                </TableCell>
                                <TableCell className="py-2 px-2.5 font-medium text-foreground">
                                  {bill.expense_head}
                                </TableCell>
                                <TableCell className="py-2 px-2.5 text-foreground truncate max-w-[200px]" title={bill.description}>
                                  {bill.description || "—"}
                                </TableCell>
                                <TableCell className="py-2 px-2.5 text-right font-bold text-foreground whitespace-nowrap">
                                  {formatINR(bill.amount)}
                                </TableCell>
                                <TableCell className="py-2 px-2 text-center">
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    className="h-6 w-6 p-0 text-destructive hover:bg-destructive/10"
                                    onClick={() => handleDeleteBill(bill.id)}
                                    title="Delete Bill"
                                  >
                                    <Trash2 className="h-3 w-3" />
                                  </Button>
                                </TableCell>
                              </TableRow>
                            ))
                          )}
                        </TableBody>
                      </Table>
                    </div>
                  </div>
                </div>
              );
            })()}

            <DialogFooter className="gap-2 sm:gap-0 border-t pt-3">
              <Button variant="outline" size="sm" onClick={() => setActiveBillsRecord(null)} className="h-8 text-xs">
                Close
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* ========================================================= */}
      {/* VIEW / PRINT VOUCHER MODAL                                */}
      {/* ========================================================= */}
      {selectedForView && (
        <Dialog open={!!selectedForView} onOpenChange={(open) => !open && setSelectedForView(null)}>
          <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="flex items-center justify-between border-b pb-3 text-sm">
                <span className="flex items-center gap-2">
                  <Wallet className="h-5 w-5 text-primary" />
                  Staff Imprest Payment Voucher
                </span>
                <Badge variant="outline" className="font-mono text-xs">
                  {selectedForView.imprest_no}
                </Badge>
              </DialogTitle>
            </DialogHeader>

            <div id="imprest-print-voucher" className="space-y-4 p-4 border rounded-md bg-card text-card-foreground text-xs">
              <div className="flex justify-between items-start border-b pb-3">
                <div>
                  <h2 className="text-base font-bold tracking-tight">PRECAST INDIA PVT LTD</h2>
                  <p className="text-xs text-muted-foreground">Accounts & Finance Department</p>
                  <p className="text-xs text-muted-foreground">Imprest / Petty Cash Disbursement Voucher</p>
                </div>
                <div className="text-right space-y-0.5">
                  <p className="text-xs text-muted-foreground">Voucher No:</p>
                  <p className="font-mono text-xs font-bold text-primary">{selectedForView.imprest_no}</p>
                  <p className="text-xs text-muted-foreground">
                    Date: <span className="font-medium text-foreground">{formatDateDMY(selectedForView.transaction_date)}</span>
                  </p>
                </div>
              </div>

              {/* Staff & Project */}
              <div className="grid grid-cols-2 gap-4 border-b pb-3">
                <div className="space-y-1">
                  <span className="text-muted-foreground uppercase tracking-wider font-semibold text-[10px]">
                    Beneficiary Staff
                  </span>
                  <p className="font-bold text-xs text-foreground">{selectedForView.staff_name}</p>
                  <p className="text-muted-foreground">
                    Emp Code: <span className="font-mono font-medium text-foreground">{selectedForView.emp_code}</span>
                  </p>
                  <p className="text-muted-foreground">
                    Department: <span className="font-medium text-foreground">{selectedForView.department || "General"}</span>
                  </p>
                </div>

                <div className="space-y-1">
                  <span className="text-muted-foreground uppercase tracking-wider font-semibold text-[10px]">
                    Allocated Project / Work Order
                  </span>
                  <p className="font-bold text-xs text-primary">{selectedForView.project_name || "General / Overhead"}</p>
                  <p className="text-muted-foreground">
                    Mode: <span className="font-semibold text-foreground">{selectedForView.payment_mode}</span>
                  </p>
                  {selectedForView.reference_no && (
                    <p className="text-muted-foreground">
                      Ref / UTR: <span className="font-mono">{selectedForView.reference_no}</span>
                    </p>
                  )}
                </div>
              </div>

              {/* Bills Breakdown if any */}
              {(selectedForView.expense_bills || []).length > 0 && (
                <div className="border-b pb-3 space-y-2">
                  <span className="text-muted-foreground uppercase tracking-wider font-semibold text-[10px]">
                    Real Expenses Submitted ({(selectedForView.expense_bills || []).length} Bills)
                  </span>
                  <div className="space-y-1">
                    {selectedForView.expense_bills?.map((b) => (
                      <div key={b.id} className="flex justify-between text-[11px]">
                        <span>• {b.bill_date} - {b.description} ({b.expense_head})</span>
                        <span className="font-mono font-semibold">{formatINR(b.amount)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Amount Disbursed */}
              <div className="p-3 bg-muted/40 rounded-lg flex items-center justify-between">
                <div>
                  <span className="text-[10px] text-muted-foreground uppercase tracking-wider">Advance Disbursed</span>
                  <p className="text-[11px] font-semibold text-primary italic mt-0.5">
                    {selectedForView.amount_in_words || numberToWordsIndian(selectedForView.amount)}
                  </p>
                </div>
                <div className="text-right">
                  <span className="text-lg font-bold text-foreground">
                    {formatINR(selectedForView.amount)}
                  </span>
                </div>
              </div>

              {/* Signatures */}
              <div className="grid grid-cols-3 gap-4 pt-8 text-center text-xs text-muted-foreground border-t">
                <div className="border-t border-dashed pt-2">
                  <p className="font-medium text-foreground">Prepared By</p>
                  <p className="text-[10px]">Accounts Executive</p>
                </div>
                <div className="border-t border-dashed pt-2">
                  <p className="font-medium text-foreground">Authorized Signatory</p>
                  <p className="text-[10px]">Finance Manager</p>
                </div>
                <div className="border-t border-dashed pt-2">
                  <p className="font-medium text-foreground">Receiver's Signature</p>
                  <p className="text-[10px]">{selectedForView.staff_name}</p>
                </div>
              </div>
            </div>

            <DialogFooter className="gap-2 sm:gap-0">
              <Button variant="outline" size="sm" onClick={() => setSelectedForView(null)}>
                Close
              </Button>
              <Button size="sm" onClick={() => window.print()} className="gap-1.5">
                <Printer className="h-4 w-4" />
                Print Voucher
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* ========================================================= */}
      {/* QUICK SETTLEMENT MODAL                                    */}
      {/* ========================================================= */}
      {settlingRecord && (
        <Dialog open={!!settlingRecord} onOpenChange={(open) => !open && setSettlingRecord(null)}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-sm font-bold">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                Settle Imprest Advance
              </DialogTitle>
              <DialogDescription className="text-xs">
                Mark {settlingRecord.imprest_no} ({formatINR(settlingRecord.amount)} for {settlingRecord.staff_name}) as fully settled.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-3 py-2 text-xs">
              <div className="space-y-1">
                <Label className="text-xs font-medium">Settlement Date</Label>
                <Input
                  type="date"
                  value={settleDate}
                  onChange={(e) => setSettleDate(e.target.value)}
                  className="h-8.5 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-medium">Settlement Notes / Cash Returned</Label>
                <Textarea
                  placeholder="e.g. Balance cash returned to company safe or bills verified..."
                  value={settleRemarks}
                  onChange={(e) => setSettleRemarks(e.target.value)}
                  className="min-h-[60px] text-xs"
                />
              </div>
            </div>

            <DialogFooter className="gap-2 sm:gap-0">
              <Button variant="outline" size="sm" onClick={() => setSettlingRecord(null)}>
                Cancel
              </Button>
              <Button
                size="sm"
                onClick={() =>
                  settleMutation.mutate({
                    record: settlingRecord,
                    settledDate: settleDate,
                    notes: settleRemarks,
                  })
                }
                disabled={settleMutation.isPending}
                className="bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5"
              >
                <Check className="h-4 w-4" />
                Confirm Settlement
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* ========================================================= */}
      {/* IMPREST PETTY CASH STATEMENT & AUDIT REPORT MODAL         */}
      {/* ========================================================= */}
      <Dialog open={isReportModalOpen} onOpenChange={setIsReportModalOpen}>
        <DialogContent className="max-w-5xl max-h-[92vh] flex flex-col p-6 bg-card border-border shadow-2xl">
          <DialogHeader className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-border pb-3 gap-2">
            <div>
              <DialogTitle className="text-base font-bold flex items-center gap-2">
                <FileSpreadsheet className="h-5 w-5 text-primary" />
                <span>Imprest Statement & Audit Report</span>
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground pt-0.5">
                {selectedStaffKeys.length > 0
                  ? `Detailed audit statement for ${selectedStaffKeys.length} selected member(s)`
                  : `Consolidated statement for all ${reportTargetStaff.length} active staff member(s)`}
              </DialogDescription>
            </div>
            <div className="flex items-center gap-2 pr-6">
              <Button
                size="sm"
                variant="outline"
                onClick={handleExportExcelReport}
                className="h-8 text-xs gap-1.5 border-border bg-background hover:bg-muted font-medium text-foreground shadow-2xs"
              >
                <Download className="h-3.5 w-3.5 text-emerald-600" /> Download Excel (.xlsx)
              </Button>
              <Button
                size="sm"
                onClick={() => window.print()}
                className="h-8 text-xs gap-1.5 bg-primary text-primary-foreground font-semibold shadow-xs"
              >
                <Printer className="h-3.5 w-3.5" /> Print / Save PDF
              </Button>
            </div>
          </DialogHeader>

          {/* Printable Report Content */}
          <div className="flex-1 overflow-y-auto space-y-6 py-4 text-xs pr-1">
            {/* Report Header Card */}
            <div className="p-4 bg-muted/20 border border-border rounded-lg space-y-2">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-border pb-2.5">
                <div>
                  <h2 className="text-sm font-extrabold uppercase tracking-wide text-foreground">
                    VME Precast Private Limited
                  </h2>
                  <p className="text-[11px] text-muted-foreground">
                    Accounts & Ledger Division · Imprest & Petty Cash Expenditure Statement
                  </p>
                </div>
                <div className="text-right text-[11px] font-mono text-muted-foreground">
                  <div>Date: {new Date().toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}</div>
                  <div>Report Scope: {reportTargetStaff.length} Staff Member(s)</div>
                </div>
              </div>

              {/* KPI Summary Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                <div className="p-2.5 rounded bg-background border border-border">
                  <span className="text-[10px] text-muted-foreground uppercase font-bold block">Total Advances Given</span>
                  <span className="text-sm font-bold font-mono text-foreground">
                    {formatINR(reportTargetStaff.reduce((acc, s) => acc + s.totalDisbursed, 0))}
                  </span>
                </div>
                <div className="p-2.5 rounded bg-background border border-border">
                  <span className="text-[10px] text-muted-foreground uppercase font-bold block">Total Real Expensed</span>
                  <span className="text-sm font-bold font-mono text-emerald-600 dark:text-emerald-400">
                    {formatINR(reportTargetStaff.reduce((acc, s) => acc + s.totalExpensed, 0))}
                  </span>
                </div>
                <div className="p-2.5 rounded bg-background border border-border">
                  <span className="text-[10px] text-muted-foreground uppercase font-bold block">Net In-Hand Balance</span>
                  <span className={`text-sm font-bold font-mono ${
                    reportTargetStaff.reduce((acc, s) => acc + s.remainingBalance, 0) < 0
                      ? "text-rose-600"
                      : "text-amber-600"
                  }`}>
                    {formatINR(reportTargetStaff.reduce((acc, s) => acc + s.remainingBalance, 0))}
                  </span>
                </div>
              </div>
            </div>

            {/* Consolidated Members Table */}
            <div className="space-y-2">
              <h3 className="font-bold text-xs uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                <Users className="h-3.5 w-3.5 text-primary" /> Member Summary Statement
              </h3>
              <div className="border border-border rounded-md overflow-hidden">
                <Table className="text-xs">
                  <TableHeader className="bg-muted/70">
                    <TableRow className="h-8 text-[11px] font-bold">
                      <TableHead className="py-1 px-2.5 w-10 text-center">S.No</TableHead>
                      <TableHead className="py-1 px-2.5 font-bold">Staff Name</TableHead>
                      <TableHead className="py-1 px-2.5 font-bold">Emp Code</TableHead>
                      <TableHead className="py-1 px-2.5 font-bold">Department</TableHead>
                      <TableHead className="py-1 px-2.5 font-bold">Projects</TableHead>
                      <TableHead className="py-1 px-2.5 text-center font-bold">Advances</TableHead>
                      <TableHead className="py-1 px-2.5 text-right font-bold">Total Given</TableHead>
                      <TableHead className="py-1 px-2.5 text-right font-bold">Real Expensed</TableHead>
                      <TableHead className="py-1 px-2.5 text-right font-bold">In-Hand Cash</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {reportTargetStaff.map((s, idx) => (
                      <TableRow key={s.emp_code} className="h-8 border-b border-border/70 hover:bg-muted/20">
                        <TableCell className="py-1 px-2.5 text-center text-muted-foreground font-mono">{idx + 1}</TableCell>
                        <TableCell className="py-1 px-2.5 font-semibold text-foreground">{s.staff_name}</TableCell>
                        <TableCell className="py-1 px-2.5 font-mono">{s.emp_code}</TableCell>
                        <TableCell className="py-1 px-2.5 text-muted-foreground">{s.department}</TableCell>
                        <TableCell className="py-1 px-2.5 text-muted-foreground">{Array.from(s.projects).join(", ") || "General"}</TableCell>
                        <TableCell className="py-1 px-2.5 text-center">{s.vouchers.length}</TableCell>
                        <TableCell className="py-1 px-2.5 text-right font-mono font-medium">{formatINR(s.totalDisbursed)}</TableCell>
                        <TableCell className="py-1 px-2.5 text-right font-mono font-medium text-emerald-600">{formatINR(s.totalExpensed)}</TableCell>
                        <TableCell className={`py-1 px-2.5 text-right font-mono font-bold ${s.remainingBalance < 0 ? "text-rose-600" : "text-amber-600"}`}>
                          {formatINR(s.remainingBalance)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </div>

            {/* Itemized Vouchers & Bills Breakdown Per Member */}
            <div className="space-y-4 pt-2">
              <h3 className="font-bold text-xs uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                <Receipt className="h-3.5 w-3.5 text-primary" /> Itemized Vouchers & Expense Bills Breakdown
              </h3>
              
              {reportTargetStaff.map((staff) => (
                <div key={staff.emp_code} className="border border-border rounded-lg bg-card overflow-hidden shadow-2xs">
                  <div className="bg-muted/30 px-3 py-2 border-b border-border flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-xs text-foreground">{staff.staff_name}</span>
                      <Badge variant="outline" className="font-mono text-[10px]">{staff.emp_code}</Badge>
                      <span className="text-[11px] text-muted-foreground">({staff.department})</span>
                    </div>
                    <div className="flex items-center gap-3 text-xs font-mono">
                      <span>Given: <strong>{formatINR(staff.totalDisbursed)}</strong></span>
                      <span>Expensed: <strong className="text-emerald-600">{formatINR(staff.totalExpensed)}</strong></span>
                      <span>Balance: <strong className={staff.remainingBalance < 0 ? "text-rose-600" : "text-amber-600"}>{formatINR(staff.remainingBalance)}</strong></span>
                    </div>
                  </div>

                  <div className="p-3 space-y-3">
                    {staff.vouchers.map((v) => {
                      const { totalExpensed, remainingAmount } = calculateImprestTotals(v);
                      return (
                        <div key={v.id} className="border border-border/80 rounded bg-background p-2.5 space-y-2">
                          <div className="flex flex-wrap items-center justify-between text-[11px] gap-2 border-b border-border/60 pb-1.5">
                            <div className="flex items-center gap-2">
                              <span className="font-mono font-bold text-primary">{v.imprest_no}</span>
                              <span className="text-muted-foreground">· Date: {formatDateDMY(v.transaction_date)}</span>
                              <Badge variant="secondary" className="text-[9px] font-normal">{v.project_name || v.cost_centre_name || "General"}</Badge>
                            </div>
                            <div className="flex items-center gap-2 font-mono text-[11px]">
                              <span>Advance: <strong>{formatINR(Number(v.amount))}</strong></span>
                              <span>Expensed: <strong className="text-emerald-600">{formatINR(totalExpensed)}</strong></span>
                              <span>In-Hand: <strong className={remainingAmount < 0 ? "text-rose-600" : "text-amber-600"}>{formatINR(remainingAmount)}</strong></span>
                            </div>
                          </div>

                          {/* Expense Bills */}
                          {v.expense_bills && v.expense_bills.length > 0 ? (
                            <Table className="text-[11px]">
                              <TableHeader className="bg-muted/40">
                                <TableRow className="h-6">
                                  <TableHead className="py-0.5 px-2">Bill No</TableHead>
                                  <TableHead className="py-0.5 px-2">Date</TableHead>
                                  <TableHead className="py-0.5 px-2">Expense Head</TableHead>
                                  <TableHead className="py-0.5 px-2">Particulars / Description</TableHead>
                                  <TableHead className="py-0.5 px-2 text-right">Amount (₹)</TableHead>
                                </TableRow>
                              </TableHeader>
                              <TableBody>
                                {v.expense_bills.map((b, bIdx) => (
                                  <TableRow key={b.id || bIdx} className="h-6 border-b border-border/40">
                                    <TableCell className="py-0.5 px-2 font-mono font-medium">{b.bill_no || "—"}</TableCell>
                                    <TableCell className="py-0.5 px-2 text-muted-foreground">{b.bill_date ? formatDateDMY(b.bill_date) : "—"}</TableCell>
                                    <TableCell className="py-0.5 px-2 font-medium">{b.expense_head}</TableCell>
                                    <TableCell className="py-0.5 px-2 text-muted-foreground truncate max-w-xs">{b.description || "—"}</TableCell>
                                    <TableCell className="py-0.5 px-2 text-right font-mono font-medium text-emerald-600">{formatINR(Number(b.amount))}</TableCell>
                                  </TableRow>
                                ))}
                              </TableBody>
                            </Table>
                          ) : (
                            <p className="text-[10px] text-muted-foreground italic px-1">
                              No expense bills submitted yet against this advance.
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            {/* Signature & Audit Sign-off Block */}
            <div className="pt-6 border-t border-border grid grid-cols-3 gap-6 text-center text-xs">
              <div className="space-y-10">
                <div className="h-10 border-b border-dashed border-border" />
                <span className="font-semibold text-muted-foreground block text-[11px]">Prepared By (Accounts Head)</span>
              </div>
              <div className="space-y-10">
                <div className="h-10 border-b border-dashed border-border" />
                <span className="font-semibold text-muted-foreground block text-[11px]">Verified By (Finance Controller)</span>
              </div>
              <div className="space-y-10">
                <div className="h-10 border-b border-dashed border-border" />
                <span className="font-semibold text-muted-foreground block text-[11px]">Member Acknowledgment</span>
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
