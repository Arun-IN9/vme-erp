import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, useMemo, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { reportLoadError } from "@/lib/db-errors";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { DateRangePicker } from "@/components/ui/date-range-picker";
import { DateRange } from "react-day-picker";
import { format } from "date-fns";
import ExcelJS from "exceljs";
import pkg from "file-saver";
const { saveAs } = pkg;
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import {
  ChevronLeft, ChevronRight, Landmark, Search, RefreshCw, FileSpreadsheet, FileText, Printer,
  ArrowDownLeft, ArrowUpRight, ShieldCheck, Clock, CheckCircle2,
  RotateCcw, Eye, ArrowRightLeft, Check, Ban, AlertCircle, X,
  Building2, Wallet, Plus, ExternalLink, Calendar, Edit3, Save
} from "lucide-react";
import {
  BankAccount,
  BankVoucher,
  VoucherStatus,
  VoucherType,
  LOCAL_BANK_ACCOUNTS_KEY,
  LOCAL_BANK_VOUCHERS_KEY,
  maskAccountNumber,
  sanitizeBankAccountForDb,
  sanitizeBankVoucherForDb
} from "@/lib/bank-voucher-types";
import {
  ColumnFilterHeader,
  applyColumnFilters,
  emptyColumnFilterState,
  type ColumnFilterState,
} from "@/components/ui/column-filter";

export const Route = createFileRoute("/accounts/bank-reconciliation")({
  head: () => ({
    meta: [
      { title: "Bank Reconciliation & Approvals · VME Precast ERP" },
      { name: "description", content: "Dedicated screen to review, approve, and reconcile Bank Receipts and Bank Payments with bank clearance dates and audit trails." }
    ]
  }),
  component: BankReconciliationPage,
});

// Helper for Indian numbers to words
function numberToWordsIndian(num: number): string {
  if (num === 0) return "Rupees Zero Only";
  const single = [
    "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten",
    "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"
  ];
  const double = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

  const formatGroup = (n: number) => {
    let s = "";
    if (n >= 100) {
      s += single[Math.floor(n / 100)] + " Hundred ";
      n %= 100;
    }
    if (n >= 20) {
      s += double[Math.floor(n / 10)] + " ";
      n %= 10;
    }
    if (n > 0) {
      s += single[n] + " ";
    }
    return s.trim();
  };

  let word = "";
  let n = Math.floor(num);

  if (n >= 10000000) {
    word += formatGroup(Math.floor(n / 10000000)) + " Crore ";
    n %= 10000000;
  }
  if (n >= 100000) {
    word += formatGroup(Math.floor(n / 100000)) + " Lakh ";
    n %= 100000;
  }
  if (n >= 1000) {
    word += formatGroup(Math.floor(n / 1000)) + " Thousand ";
    n %= 1000;
  }
  if (n > 0) {
    word += formatGroup(n) + " ";
  }

  return ("Rupees " + word.trim() + " Only").replace(/\s+/g, " ");
}

function formatDateDMY(dateStr: string) {
  if (!dateStr) return "—";
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const day = String(d.getDate()).padStart(2, '0');
    const month = months[d.getMonth()];
    const year = d.getFullYear();
    return `${day}-${month}-${year}`;
  } catch {
    return dateStr;
  }
}

export function getReconciledClearanceDate(v?: BankVoucher | null): string {
  if (!v) return "";
  const isReconciled = v.status === "Reconciled" || v.status === "Posted" || v.reconciliation_status === "Reconciled";
  if (!isReconciled) {
    return v.bank_statement_date ? formatDateDMY(v.bank_statement_date) : "";
  }

  // 1. Explicit reconciliation timestamp/date
  if (v.reconciled_date) {
    return formatDateDMY(v.reconciled_date);
  }
  // 2. Explicit approval timestamp
  if (v.approved_at) {
    return formatDateDMY(v.approved_at);
  }
  // 3. User entered bank clearance date different from transaction date
  if (v.bank_statement_date && v.bank_statement_date !== v.transaction_date) {
    return formatDateDMY(v.bank_statement_date);
  }
  // 4. Fallback for reconciled entries to updated_at or created_at
  const fallback = v.updated_at || v.created_at;
  if (fallback) {
    return formatDateDMY(fallback);
  }
  return v.bank_statement_date ? formatDateDMY(v.bank_statement_date) : "—";
}

function renderStatusBadge(status: VoucherStatus) {
  switch (status) {
    case "Reconciled":
    case "Posted":
      return (
        <span className="inline-flex items-center gap-1 rounded-md text-[10px] px-2 py-0.5 bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 font-semibold select-none pointer-events-none transition-none shadow-none">
          <ShieldCheck className="h-3 w-3" /> Reconciled
        </span>
      );
    case "Pending":
      return (
        <span className="inline-flex items-center gap-1 rounded-md text-[10px] px-2 py-0.5 bg-amber-500/15 text-amber-700 dark:text-amber-400 font-semibold select-none pointer-events-none transition-none shadow-none">
          <Clock className="h-3 w-3" /> Pending Approval
        </span>
      );
    case "Draft":
      return (
        <span className="inline-flex items-center gap-1 rounded-md text-[10px] px-2 py-0.5 bg-blue-500/15 text-blue-700 dark:text-blue-400 font-semibold select-none pointer-events-none transition-none shadow-none">
          <FileText className="h-3 w-3" /> Draft
        </span>
      );
    case "Cancelled":
      return (
        <span className="inline-flex items-center gap-1 rounded-md text-[10px] px-2 py-0.5 bg-rose-500/15 text-rose-700 dark:text-rose-400 font-normal line-through gap-1 select-none pointer-events-none transition-none shadow-none">
          <Ban className="h-3 w-3" /> Cancelled
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1 rounded-md text-[10px] px-2 py-0.5 border border-border select-none pointer-events-none transition-none shadow-none">
          {status}
        </span>
      );
  }
}

function BankReconciliationPage() {
  const queryClient = useQueryClient();

  // Tab State
  const [activeTab, setActiveTab] = useState<"pending" | "all" | "receipts" | "payments" | "reconciled">("all");

  // Filters
  const [selectedBankId, setSelectedBankId] = useState<string>("all");
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [dateRange, setDateRange] = useState<DateRange | undefined>(undefined);
  const [searchTerm, setSearchTerm] = useState("");
  const [colFilters, setColFilters] = useState<ColumnFilterState>(emptyColumnFilterState);

  // Pagination State
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<string>("all");

  // Selection for Batch Approval
  const [selectedVoucherIds, setSelectedVoucherIds] = useState<string[]>([]);

  // Modals State
  const [reconcileModalVoucher, setReconcileModalVoucher] = useState<BankVoucher | null>(null);
  const [clearanceDate, setClearanceDate] = useState<string>(new Date().toISOString().split("T")[0]);
  const [bankStatementRef, setBankStatementRef] = useState<string>("");
  const [reconciliationNotes, setReconciliationNotes] = useState<string>("");

  // Post-Reconciliation Editable Fields: Customer, Bank Account (Bank Ledger), Project Allocation, Narration
  const [editPartyName, setEditPartyName] = useState<string>("");
  const [editBankAccountId, setEditBankAccountId] = useState<string>("");
  const [editProjectName, setEditProjectName] = useState<string>("");
  const [editNarration, setEditNarration] = useState<string>("");

  const [batchApproveOpen, setBatchApproveOpen] = useState(false);
  const [batchClearanceDate, setBatchClearanceDate] = useState<string>(new Date().toISOString().split("T")[0]);
  const [batchNotes, setBatchNotes] = useState<string>("");

  const [viewVoucher, setViewVoucher] = useState<BankVoucher | null>(null);
  const [printVoucher, setPrintVoucher] = useState<BankVoucher | null>(null);

  const [cancelModalVoucher, setCancelModalVoucher] = useState<BankVoucher | null>(null);
  const [cancellationReason, setCancellationReason] = useState("");

  // ----------------------------------------------------
  // MASTER QUERIES
  // ----------------------------------------------------
  const { data: bankAccounts = [], refetch: refetchBanks } = useQuery<BankAccount[]>({
    queryKey: ["bank_accounts_master"],
    queryFn: async () => {
      try {
        const { data, error } = await (supabase as any).from("bank_master").select("*").order("created_at", { ascending: false });
        if (error) {
          console.warn("bank_master query error:", error);
          return [];
        }
        return data || [];
      } catch {
        return [];
      }
    }
  });

  const { data: allVouchers = [], isLoading: vouchersLoading, refetch: refetchVouchers } = useQuery<BankVoucher[]>({
    queryKey: ["bank_vouchers_all"],
    queryFn: async () => {
      if (typeof window !== "undefined") {
        try {
          localStorage.removeItem(LOCAL_BANK_VOUCHERS_KEY);
          localStorage.removeItem(LOCAL_BANK_ACCOUNTS_KEY);
        } catch {}
      }
      try {
        const { data, error } = await (supabase as any).from("bank_vouchers").select("*").order("transaction_date", { ascending: false });
        if (error) {
          console.warn("bank_vouchers query error:", error);
          return [];
        }
        return (data || []).sort((a: any, b: any) => {
          return new Date(b.transaction_date).getTime() - new Date(a.transaction_date).getTime();
        });
      } catch {
        return [];
      }
    }
  });

  // 3. Customers Master (for Customer dropdown & auto-complete)
  const { data: dbCustomers = [] } = useQuery({
    queryKey: ["db_customers_for_reconciliation"],
    queryFn: async () => {
      const customerMap = new Map<string, { id: string; name: string; info?: string }>();

      try {
        const { data: enqData, error: enqError } = await (supabase as any)
          .from("sales_enquiries")
          .select("id, customer_name, contact_person, enquiry_no")
          .not("customer_name", "is", null);

        if (enqError) reportLoadError("customers from enquiries", enqError);
        if (enqData && enqData.length > 0) {
          enqData.forEach((item: any) => {
            const name = (item.customer_name || "").trim();
            if (name && !customerMap.has(name.toLowerCase())) {
              customerMap.set(name.toLowerCase(), {
                id: item.id,
                name: name,
                info: item.contact_person ? `Contact: ${item.contact_person}` : item.enquiry_no ? `Enq: ${item.enquiry_no}` : undefined
              });
            }
          });
        }
      } catch (err) {
        console.warn("Error fetching enquiry customers for reconciliation:", err);
      }

      // project_master has no customer column: take the other names from invoices and quotations
      for (const [table, label] of [["sales_invoices", "invoices"], ["sales_quotes", "quotations"]]) {
        const { data: rows, error } = await (supabase as any).from(table).select("id, customer_name");
        if (error) reportLoadError(`customers from ${label}`, error);
        (rows || []).forEach((item: any) => {
          const name = (item.customer_name || "").trim();
          if (name && !customerMap.has(name.toLowerCase())) {
            customerMap.set(name.toLowerCase(), { id: `client-${item.id}`, name });
          }
        });
      }

      if (customerMap.size > 0) {
        return Array.from(customerMap.values()).sort((a, b) => a.name.localeCompare(b.name));
      }

      return [
        { id: "cust-1", name: "L&T Construction", info: "Metro Phase 2" },
        { id: "cust-2", name: "Shapoorji Pallonji", info: "Commercial Hub" },
        { id: "cust-3", name: "Casagrand Builders", info: "Residential Tower" },
        { id: "cust-4", name: "Tata Projects Limited", info: "Industrial Hub" },
        { id: "cust-5", name: "Prestige Group", info: "Tech Park" }
      ];
    }
  });

  // 4. Projects Master (for Project Allocation single dropdown)
  const { data: dbProjects = [] } = useQuery({
    queryKey: ["db_projects_for_reconciliation"],
    queryFn: async () => {
      try {
        const { data } = await (supabase as any).from("project_master").select("*").order("project_name");
        if (data && data.length > 0) return data;
      } catch { }
      return [
        { id: "proj-101", project_name: "VME Precast Yard - Chennai", project_code: "PROJ-101" },
        { id: "proj-102", project_name: "Bangalore Metro Depot", project_code: "PROJ-102" },
        { id: "proj-103", project_name: "Kattupalli Marine Yard", project_code: "PROJ-103" }
      ];
    }
  });

  // Selected Bank Profile
  const selectedBankProfile = useMemo(() => {
    if (selectedBankId === "all") return null;
    return bankAccounts.find(b => b.id === selectedBankId) || null;
  }, [selectedBankId, bankAccounts]);

  // ----------------------------------------------------
  // PERSISTENCE HELPER (strictly Supabase Cloud)
  // ----------------------------------------------------
  const persistVoucher = async (voucher: BankVoucher) => {
    const cleanDbVoucher = sanitizeBankVoucherForDb(voucher);

    try {
      const { error } = await (supabase as any).from("bank_vouchers").upsert(cleanDbVoucher, { onConflict: "id" });
      if (error) {
        console.error("Supabase bank voucher persist error:", error);
        throw error;
      }
    } catch (e: any) {
      console.error("Supabase bank voucher persist error:", e);
      throw e;
    }

    queryClient.invalidateQueries({ queryKey: ["bank_vouchers_all"] });
    queryClient.invalidateQueries({ queryKey: ["bank_accounts_master"] });
  };

  const persistMultipleVouchers = async (vouchersList: BankVoucher[]) => {
    for (const v of vouchersList) {
      const cleanDbVoucher = sanitizeBankVoucherForDb(v);
      try {
        const { error } = await (supabase as any).from("bank_vouchers").upsert(cleanDbVoucher, { onConflict: "id" });
        if (error) console.error("Supabase bank voucher batch error:", error);
      } catch (e) {
        console.error("Supabase bank voucher batch error:", e);
      }
    }

    queryClient.invalidateQueries({ queryKey: ["bank_vouchers_all"] });
    queryClient.invalidateQueries({ queryKey: ["bank_accounts_master"] });
  };

  // ----------------------------------------------------
  // FILTERING LOGIC
  // ----------------------------------------------------
  const filteredVouchers = useMemo(() => {
    return allVouchers.filter(v => {
      // 1. Tab filter
      if (activeTab === "pending" && v.status !== "Pending") return false;
      if (activeTab === "receipts" && v.voucher_type !== "RECEIPT") return false;
      if (activeTab === "payments" && v.voucher_type !== "PAYMENT") return false;
      if (activeTab === "reconciled" && v.status !== "Reconciled" && v.status !== "Posted") return false;

      // 2. Bank Account Filter
      if (selectedBankId !== "all" && v.bank_account_id !== selectedBankId) return false;

      // 3. Voucher Type Filter (if not already restricted by tab)
      if (typeFilter !== "all" && v.voucher_type !== typeFilter) return false;

      // 4. Status Filter (if not on a specific tab)
      if (statusFilter !== "all" && v.status !== statusFilter) return false;

      // 5. Date Range Filter
      if (dateRange?.from || dateRange?.to) {
        if (!v.transaction_date) return false;
        const txDate = new Date(v.transaction_date);
        txDate.setHours(0, 0, 0, 0);

        if (dateRange.from) {
          const from = new Date(dateRange.from);
          from.setHours(0, 0, 0, 0);
          if (txDate < from) return false;
        }
        if (dateRange.to) {
          const to = new Date(dateRange.to);
          to.setHours(23, 59, 59, 999);
          if (txDate > to) return false;
        }
      }

      // 6. Search Query
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        const searchFields = [
          v.voucher_no,
          v.party_name,
          v.bank_name,
          v.reference_no,
          v.payment_mode,
          v.purpose,
          v.payment_category,
          v.payment_sub_type,
          v.project_name,
          v.cost_centre_name,
          v.status,
          v.approved_by,
          v.reconciled_by
        ];
        if (!searchFields.some(val => val && val.toLowerCase().includes(q))) {
          return false;
        }
      }

      return true;
    });
  }, [allVouchers, activeTab, selectedBankId, typeFilter, statusFilter, dateRange, searchTerm]);

  const displayedVouchers = useMemo(() => {
    return applyColumnFilters(filteredVouchers, colFilters, (v, key) => {
      switch (key) {
        case "transaction_date":
          return v.transaction_date ? formatDateDMY(v.transaction_date) : "";
        case "voucher_no":
          return v.voucher_no || "";
        case "voucher_type":
          return v.voucher_type === "RECEIPT" ? "Receipt" : "Payment";
        case "bank_name":
          return `${v.bank_name || ""} ${v.account_number ? maskAccountNumber(v.account_number) : ""}`.trim();
        case "party_name":
          return `${v.party_name || ""} ${v.purpose || ""}`.trim();
        case "reference_no":
          return `${v.reference_no || ""} ${v.payment_mode || ""}`.trim();
        case "amount":
          return String(v.amount ?? 0);
        case "status":
          return v.status || "";
        case "bank_statement_date":
          return getReconciledClearanceDate(v) || "Pending";
        default:
          return "";
      }
    });
  }, [filteredVouchers, colFilters]);

  // Reset page when filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [activeTab, selectedBankId, typeFilter, statusFilter, dateRange, searchTerm, colFilters]);

  // Pagination calculations
  const rowsPerPage = pageSize === "all" ? displayedVouchers.length : Number(pageSize);
  const totalPages = pageSize === "all" ? 1 : Math.max(1, Math.ceil(displayedVouchers.length / (rowsPerPage || 1)));
  const startIndex = pageSize === "all" ? 0 : (currentPage - 1) * rowsPerPage;
  const paginatedVouchers = useMemo(() => {
    if (pageSize === "all") return displayedVouchers;
    return displayedVouchers.slice(startIndex, startIndex + rowsPerPage);
  }, [displayedVouchers, pageSize, startIndex, rowsPerPage]);

  // ----------------------------------------------------
  // KPI CALCULATIONS
  // ----------------------------------------------------
  const kpiSummary = useMemo(() => {
    const pendingList = allVouchers.filter(v => v.status === "Pending");
    const pendingReceipts = pendingList.filter(v => v.voucher_type === "RECEIPT");
    const pendingPayments = pendingList.filter(v => v.voucher_type === "PAYMENT");
    const reconciledList = allVouchers.filter(v => v.status === "Reconciled" || v.status === "Posted");

    const pendingReceiptsAmt = pendingReceipts.reduce((sum, v) => sum + (Number(v.amount) || 0), 0);
    const pendingPaymentsAmt = pendingPayments.reduce((sum, v) => sum + (Number(v.amount) || 0), 0);
    const totalPendingAmt = pendingReceiptsAmt + pendingPaymentsAmt;

    const reconciledReceiptsAmt = reconciledList.filter(v => v.voucher_type === "RECEIPT").reduce((sum, v) => sum + (Number(v.amount) || 0), 0);
    const reconciledPaymentsAmt = reconciledList.filter(v => v.voucher_type === "PAYMENT").reduce((sum, v) => sum + (Number(v.amount) || 0), 0);

    return {
      pendingCount: pendingList.length,
      pendingTotalAmount: totalPendingAmt,
      pendingReceiptsCount: pendingReceipts.length,
      pendingReceiptsAmount: pendingReceiptsAmt,
      pendingPaymentsCount: pendingPayments.length,
      pendingPaymentsAmount: pendingPaymentsAmt,
      reconciledCount: reconciledList.length,
      reconciledReceiptsAmount: reconciledReceiptsAmt,
      reconciledPaymentsAmount: reconciledPaymentsAmt,
      totalVouchers: allVouchers.length,
    };
  }, [allVouchers]);

  // ----------------------------------------------------
  // SELECTION HANDLERS
  // ----------------------------------------------------
  const handleSelectAll = (checked: boolean) => {
    if (checked) {
      setSelectedVoucherIds(displayedVouchers.map(v => v.id));
    } else {
      setSelectedVoucherIds([]);
    }
  };

  const handleToggleSelectRow = (id: string) => {
    setSelectedVoucherIds(prev =>
      prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]
    );
  };

  const selectedVouchersList = useMemo(() => {
    return allVouchers.filter(v => selectedVoucherIds.includes(v.id));
  }, [allVouchers, selectedVoucherIds]);

  const selectedTotalAmount = useMemo(() => {
    return selectedVouchersList.reduce((sum, v) => sum + (Number(v.amount) || 0), 0);
  }, [selectedVouchersList]);

  // ----------------------------------------------------
  // APPROVAL / RECONCILIATION ACTIONS
  // ----------------------------------------------------
  const handleOpenReconcileModal = (voucher: BankVoucher) => {
    setReconcileModalVoucher(voucher);
    const todayStr = new Date().toISOString().split("T")[0];
    const initialClearance = voucher.reconciled_date
      ? voucher.reconciled_date.split("T")[0]
      : (voucher.bank_statement_date && voucher.bank_statement_date !== voucher.transaction_date
        ? voucher.bank_statement_date
        : todayStr);
    setClearanceDate(initialClearance);
    setBankStatementRef(voucher.bank_statement_reference || voucher.reference_no || "");
    setReconciliationNotes(voucher.reconciled_notes || voucher.approval_notes || "");

    // 4 Editable Details: Customer, Bank Account (Bank Ledger), Project Allocation, Narration
    setEditPartyName(voucher.party_name || "");
    setEditBankAccountId(voucher.bank_account_id || "");
    setEditProjectName(voucher.project_name || "");
    setEditNarration(voucher.purpose || "");
  };

  const handleConfirmSingleReconcile = async () => {
    if (!reconcileModalVoucher) return;

    if (!editPartyName.trim()) {
      toast.error("Please enter or select a Customer / Party name");
      return;
    }

    const selectedBank = bankAccounts.find(b => b.id === editBankAccountId);
    const isAlreadyReconciled = reconcileModalVoucher.status === "Reconciled" || reconcileModalVoucher.status === "Posted";
    const matchedProject = dbProjects.find((p: any) => p && (p.project_name === editProjectName || p.id === editProjectName));
    const finalProjectName = !editProjectName || editProjectName === "none" ? undefined : (matchedProject?.project_name || editProjectName.trim());
    const finalProjectId = !editProjectName || editProjectName === "none" ? undefined : (matchedProject?.id || reconcileModalVoucher.project_id);

    const nowStr = new Date().toISOString();
    const updated: BankVoucher = {
      ...reconcileModalVoucher,
      // 1) Customer / Party
      party_name: editPartyName.trim(),
      // 2) Bank Account (Bank Ledger)
      bank_account_id: selectedBank ? selectedBank.id : reconcileModalVoucher.bank_account_id,
      bank_name: selectedBank ? selectedBank.bank_name : reconcileModalVoucher.bank_name,
      account_number: selectedBank ? selectedBank.account_number : reconcileModalVoucher.account_number,
      // Keep the voucher's own counter ledger (expense / party). The bank side is
      // identified by bank_account_id and posted to the bank's ledger automatically.
      accounting_ledger_name: reconcileModalVoucher.accounting_ledger_name,
      accounting_ledger_id: reconcileModalVoucher.accounting_ledger_id,
      // 3) Project Allocation (Project Name & ID)
      project_name: finalProjectName,
      project_id: finalProjectId,
      // 4) Narration
      purpose: editNarration.trim(),
      // Clearance & Audit Details
      status: isAlreadyReconciled ? reconcileModalVoucher.status : "Reconciled",
      reconciliation_status: "Reconciled",
      bank_statement_date: clearanceDate,
      bank_statement_reference: bankStatementRef.trim() || reconcileModalVoucher.reference_no,
      reconciled_date: clearanceDate ? `${clearanceDate}T12:00:00.000Z` : (reconcileModalVoucher.reconciled_date || nowStr),
      reconciled_by: reconcileModalVoucher.reconciled_by || "Accounting Manager",
      reconciled_notes: reconciliationNotes.trim() || undefined,
      approved_by: reconcileModalVoucher.approved_by || "Accounting Manager",
      approved_at: clearanceDate ? `${clearanceDate}T12:00:00.000Z` : (reconcileModalVoucher.approved_at || nowStr),
      approval_notes: reconciliationNotes.trim() || undefined,
      updated_at: nowStr,
      updated_by: "Accounting Manager"
    };

    await persistVoucher(updated);
    toast.success(
      isAlreadyReconciled
        ? `Voucher ${updated.voucher_no} Updated Successfully!`
        : `Voucher ${updated.voucher_no} (${updated.voucher_type === "RECEIPT" ? "Receipt" : "Payment"}) Approved & Reconciled!`
    );
    setReconcileModalVoucher(null);
    setSelectedVoucherIds(prev => prev.filter(id => id !== updated.id));
    if (viewVoucher?.id === updated.id) setViewVoucher(updated);
  };


  const handleRevertToPending = async (voucher: BankVoucher) => {
    const updated: BankVoucher = {
      ...voucher,
      status: "Pending",
      reconciliation_status: "Unreconciled",
      bank_statement_date: undefined,
      bank_statement_reference: undefined,
      reconciled_by: undefined,
      reconciled_date: undefined,
      approved_by: undefined,
      approved_at: undefined
    };

    await persistVoucher(updated);
    toast.info(`Voucher ${voucher.voucher_no} reverted back to Pending Approval.`);
    if (viewVoucher?.id === voucher.id) setViewVoucher(updated);
  };

  const handleConfirmCancel = async () => {
    if (!cancelModalVoucher) return;
    if (!cancellationReason.trim()) {
      toast.error("Please enter a reason for cancellation");
      return;
    }

    const updated: BankVoucher = {
      ...cancelModalVoucher,
      status: "Cancelled",
      cancelled_at: new Date().toISOString(),
      cancelled_by: "Accounting Manager",
      cancellation_reason: cancellationReason.trim()
    };

    await persistVoucher(updated);
    toast.success(`Voucher ${cancelModalVoucher.voucher_no} marked as Cancelled.`);
    setCancelModalVoucher(null);
    setCancellationReason("");
    if (reconcileModalVoucher?.id === cancelModalVoucher.id) setReconcileModalVoucher(null);
    if (viewVoucher?.id === cancelModalVoucher.id) setViewVoucher(updated);
  };

  const handleConfirmBatchReconcile = async () => {
    if (selectedVouchersList.length === 0) return;

    const nowStr = new Date().toISOString();
    const updatedList: BankVoucher[] = selectedVouchersList.map(v => ({
      ...v,
      status: "Reconciled",
      reconciliation_status: "Reconciled",
      bank_statement_date: batchClearanceDate,
      bank_statement_reference: v.reference_no,
      reconciled_date: batchClearanceDate ? `${batchClearanceDate}T12:00:00.000Z` : nowStr,
      reconciled_by: "Accounting Manager",
      reconciled_notes: batchNotes.trim() || undefined,
      approved_by: "Accounting Manager",
      approved_at: batchClearanceDate ? `${batchClearanceDate}T12:00:00.000Z` : nowStr,
      approval_notes: batchNotes.trim() || undefined,
      updated_at: nowStr
    }));

    await persistMultipleVouchers(updatedList);
    toast.success(`Batch Approved & Reconciled ${updatedList.length} vouchers successfully!`);
    setSelectedVoucherIds([]);
    setBatchApproveOpen(false);
    setBatchNotes("");
  };

  // ----------------------------------------------------
  // EXPORT EXCEL (Simple Table Format)
  // ----------------------------------------------------
  const handleDownloadExcel = async () => {
    if (filteredVouchers.length === 0) {
      toast.error("No vouchers to export");
      return;
    }

    const wb = new ExcelJS.Workbook();
    wb.creator = "Precast Flow Forge";
    const ws = wb.addWorksheet("Reconciliation Report", {
      views: [{ state: "frozen", ySplit: 1, showGridLines: true }]
    });

    ws.columns = [
      { key: "sno", width: 8 },
      { key: "date", width: 14 },
      { key: "voucher_no", width: 18 },
      { key: "type", width: 12 },
      { key: "bank_name", width: 24 },
      { key: "party_name", width: 28 },
      { key: "ref_no", width: 18 },
      { key: "mode", width: 14 },
      { key: "amount", width: 16 },
      { key: "status", width: 14 },
      { key: "clearance_date", width: 16 },
      { key: "approved_by", width: 20 },
      { key: "purpose", width: 30 },
    ];

    const headers = [
      "S.No",
      "Date",
      "Voucher No",
      "Type",
      "Bank Account",
      "Particulars / Party",
      "Reference / UTR",
      "Payment Mode",
      "Amount",
      "Status",
      "Clearance Date",
      "Approved By",
      "Narration"
    ];

    const headerRow = ws.getRow(1);
    headerRow.values = headers;
    headerRow.height = 24;

    headerRow.eachCell((cell) => {
      cell.font = { name: "Calibri", size: 11, bold: true, color: { argb: "FF000000" } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFD9EAD3" } };
      cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
      cell.border = {
        top: { style: "thin", color: { argb: "FF000000" } },
        left: { style: "thin", color: { argb: "FF000000" } },
        bottom: { style: "thin", color: { argb: "FF000000" } },
        right: { style: "thin", color: { argb: "FF000000" } },
      };
    });

    let currentIdx = 2;
    filteredVouchers.forEach((v, idx) => {
      const dataRow = ws.getRow(currentIdx);
      dataRow.values = [
        idx + 1,
        v.transaction_date ? format(new Date(v.transaction_date), "dd-MM-yyyy") : "-",
        v.voucher_no,
        v.voucher_type === "RECEIPT" ? "Receipt" : "Payment",
        v.bank_name,
        v.party_name,
        v.reference_no || "-",
        v.payment_mode || "-",
        Number(v.amount || 0),
        v.status,
        getReconciledClearanceDate(v) || "-",
        v.approved_by || v.reconciled_by || "-",
        v.purpose || "-"
      ];
      dataRow.height = 20;

      dataRow.eachCell((cell, colNum) => {
        cell.font = { name: "Calibri", size: 10, color: { argb: "FF000000" } };
        cell.border = {
          top: { style: "thin", color: { argb: "FF000000" } },
          left: { style: "thin", color: { argb: "FF000000" } },
          bottom: { style: "thin", color: { argb: "FF000000" } },
          right: { style: "thin", color: { argb: "FF000000" } },
        };

        if (colNum === 1 || colNum === 2 || colNum === 3 || colNum === 4 || colNum === 7 || colNum === 8 || colNum === 10 || colNum === 11) {
          cell.alignment = { vertical: "middle", horizontal: "center" };
        } else if (colNum === 9) {
          cell.alignment = { vertical: "middle", horizontal: "right" };
          cell.numFmt = "#,##0.00";
        } else {
          cell.alignment = { vertical: "middle", horizontal: "left" };
        }
      });

      currentIdx++;
    });

    // Total Row
    const totalAmount = filteredVouchers.reduce((sum, v) => sum + (Number(v.amount) || 0), 0);
    const totalRow = ws.getRow(currentIdx);
    totalRow.values = ["", "", "", "", "", "", "", "Total", totalAmount, "", "", "", ""];
    totalRow.height = 22;

    totalRow.eachCell((cell, colNum) => {
      cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FF000000" } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFD9EAD3" } };
      cell.border = {
        top: { style: "thin", color: { argb: "FF000000" } },
        left: { style: "thin", color: { argb: "FF000000" } },
        bottom: { style: "double", color: { argb: "FF000000" } },
        right: { style: "thin", color: { argb: "FF000000" } },
      };
      if (colNum === 9) {
        cell.numFmt = "#,##0.00";
        cell.alignment = { vertical: "middle", horizontal: "right" };
      } else {
        cell.alignment = { vertical: "middle", horizontal: colNum === 8 ? "center" : "left" };
      }
    });

    ws.autoFilter = { from: "A1", to: `M${currentIdx}` };

    const buffer = await wb.xlsx.writeBuffer();
    const blob = new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
    saveAs(blob, `Bank_Reconciliation_${format(new Date(), "yyyyMMdd")}.xlsx`);
    toast.success("Reconciliation Excel report downloaded!");
  };

  // ----------------------------------------------------
  // EXPORT PDF (Matching Executive UI)
  // ----------------------------------------------------
  const handleDownloadPDF = () => {
    if (filteredVouchers.length === 0) {
      toast.error("No vouchers to export");
      return;
    }

    const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });

    // Bank Profile Details
    const bankName = selectedBankProfile
      ? `${selectedBankProfile.bank_name} • A/c ${maskAccountNumber(selectedBankProfile.account_number)} • ${selectedBankProfile.branch || 'Main branch'}`
      : "All Registered Company Bank Accounts (Consolidated)";

    let dateRangeStr = "Period: All Dates";
    if (dateRange?.from && dateRange?.to) {
      dateRangeStr = `Period: ${format(dateRange.from, "dd-MMM-yyyy")} to ${format(dateRange.to, "dd-MMM-yyyy")}`;
    } else if (dateRange?.from) {
      dateRangeStr = `Period: From ${format(dateRange.from, "dd-MMM-yyyy")}`;
    } else if (dateRange?.to) {
      dateRangeStr = `Period: Up to ${format(dateRange.to, "dd-MMM-yyyy")}`;
    }

    const typeStr = typeFilter === "all" ? "All Types" : typeFilter === "RECEIPT" ? "Receipts Only" : "Payments Only";
    const statusStr = statusFilter === "all" ? "All Statuses" : statusFilter;

    // --- 1. TOP HEADER BANNER (Navy #0B132B / #0F172A) ---
    doc.setFillColor(11, 19, 43); // Dark Navy
    doc.rect(0, 0, 297, 25, "F");

    // Vibrant Blue bottom stripe
    doc.setFillColor(37, 99, 235); // Blue 600
    doc.rect(0, 25, 297, 1.2, "F");

    // Header Left Text
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(13);
    doc.setFont("helvetica", "bold");
    doc.text("PRECAST ERP", 12, 8);

    doc.setFontSize(9.5);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(226, 232, 240);
    doc.text("Bank Reconciliation & Approvals Statement", 12, 14);

    doc.setFontSize(7.5);
    doc.setTextColor(203, 213, 225);
    doc.text(bankName, 12, 20);

    // Header Right Text
    doc.setFontSize(7.5);
    doc.setTextColor(203, 213, 225);
    doc.text(dateRangeStr, 285, 8, { align: "right" });
    doc.text(`Type: ${typeStr}   |   Status: ${statusStr}`, 285, 14, { align: "right" });
    doc.text(`Generated: ${format(new Date(), "dd-MMM-yyyy, hh:mm a")}`, 285, 20, { align: "right" });

    // --- 2. KPI SUMMARY CARDS (4 Cards Row) ---
    const cardY = 29.5;
    const cardH = 17;
    const cardW = 64.5;
    const cardGap = 5;

    const cards = [
      {
        x: 12,
        accentColor: [245, 158, 11], // Amber
        title: "PENDING APPROVALS",
        value: `₹${kpiSummary.pendingTotalAmount.toLocaleString("en-IN", { minimumFractionDigits: 2 })}`,
        valueColor: [180, 83, 9],
        subtitle: `${kpiSummary.pendingCount} pending vouchers`
      },
      {
        x: 12 + cardW + cardGap,
        accentColor: [22, 163, 74], // Green
        title: "PENDING RECEIPTS (CREDIT)",
        value: `₹${kpiSummary.pendingReceiptsAmount.toLocaleString("en-IN", { minimumFractionDigits: 2 })}`,
        valueColor: [22, 163, 74],
        subtitle: `${kpiSummary.pendingReceiptsCount} vouchers`
      },
      {
        x: 12 + (cardW + cardGap) * 2,
        accentColor: [220, 38, 38], // Red
        title: "PENDING PAYMENTS (DEBIT)",
        value: `₹${kpiSummary.pendingPaymentsAmount.toLocaleString("en-IN", { minimumFractionDigits: 2 })}`,
        valueColor: [220, 38, 38],
        subtitle: `${kpiSummary.pendingPaymentsCount} vouchers`
      },
      {
        x: 12 + (cardW + cardGap) * 3,
        accentColor: [37, 99, 235], // Blue
        title: "TOTAL RECONCILED",
        value: `${kpiSummary.reconciledCount} Vouchers`,
        valueColor: [37, 99, 235],
        subtitle: `${kpiSummary.totalVouchers > 0 ? Math.round((kpiSummary.reconciledCount / kpiSummary.totalVouchers) * 100) : 100}% reconciled`
      }
    ];

    cards.forEach(card => {
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(226, 232, 240);
      doc.rect(card.x, cardY, cardW, cardH, "FD");

      doc.setFillColor(card.accentColor[0], card.accentColor[1], card.accentColor[2]);
      doc.rect(card.x, cardY, 1.2, cardH, "F");

      doc.setFontSize(6.5);
      doc.setFont("helvetica", "bold");
      doc.setTextColor(100, 116, 139);
      doc.text(card.title, card.x + 4, cardY + 4.5);

      doc.setFontSize(10.5);
      doc.setFont("helvetica", "bold");
      doc.setTextColor(card.valueColor[0], card.valueColor[1], card.valueColor[2]);
      doc.text(card.value, card.x + 4, cardY + 10.5);

      doc.setFontSize(6);
      doc.setFont("helvetica", "normal");
      doc.setTextColor(148, 163, 184);
      doc.text(card.subtitle, card.x + 4, cardY + 14.5);
    });

    // --- 3. TRANSACTIONS TABLE ---
    const headers = [
      ["DATE", "VOUCHER NO", "TYPE", "BANK ACCOUNT", "PARTICULARS / PARTY", "REF / MODE", "AMOUNT (₹)", "STATUS", "CLEARANCE DATE"]
    ];

    const totalAmount = filteredVouchers.reduce((sum, v) => sum + (Number(v.amount) || 0), 0);

    const tableBody: any[][] = [
      ...filteredVouchers.map(v => [
        formatDateDMY(v.transaction_date),
        v.voucher_no,
        v.voucher_type === "RECEIPT" ? "● Receipt" : "● Payment",
        v.bank_name,
        v.party_name,
        v.reference_no || v.payment_mode || "-",
        Number(v.amount || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 }),
        v.status,
        getReconciledClearanceDate(v) || "-"
      ]),
      [
        "TOTAL",
        "",
        "",
        "",
        "",
        "",
        totalAmount.toLocaleString("en-IN", { minimumFractionDigits: 2 }),
        "",
        ""
      ]
    ];

    const totalRowIndex = tableBody.length - 1;

    autoTable(doc, {
      startY: 50,
      margin: { left: 12, right: 12 },
      head: headers,
      body: tableBody,
      theme: "plain",
      headStyles: {
        fillColor: [11, 19, 43],
        textColor: [255, 255, 255],
        fontSize: 7.5,
        fontStyle: "bold",
        cellPadding: 2.2,
      },
      styles: {
        fontSize: 7.5,
        cellPadding: 2,
        textColor: [15, 23, 42],
        lineColor: [241, 245, 249],
        lineWidth: 0.2,
      },
      columnStyles: {
        0: { cellWidth: 24, halign: "left" },
        1: { cellWidth: 32, halign: "left", fontStyle: "bold" },
        2: { cellWidth: 24, halign: "left" },
        3: { cellWidth: 36, halign: "left" },
        4: { cellWidth: 50, halign: "left" },
        5: { cellWidth: 30, halign: "left" },
        6: { cellWidth: 28, halign: "right", fontStyle: "bold" },
        7: { cellWidth: 24, halign: "center" },
        8: { cellWidth: 25, halign: "center" },
      },
      didParseCell: (data) => {
        if (data.section === "body") {
          const rowIndex = data.row.index;
          if (rowIndex === totalRowIndex) {
            data.cell.styles.fillColor = [241, 245, 249];
            data.cell.styles.fontStyle = "bold";
            if (data.column.index === 6) {
              data.cell.styles.textColor = [15, 23, 42];
            }
          } else {
            if (rowIndex % 2 === 0) {
              data.cell.styles.fillColor = [255, 255, 255];
            } else {
              data.cell.styles.fillColor = [248, 250, 252];
            }

            if (data.column.index === 2) {
              const val = String(data.cell.raw || "");
              if (val.includes("Payment")) {
                data.cell.styles.textColor = [220, 38, 38];
                data.cell.styles.fontStyle = "bold";
              } else if (val.includes("Receipt")) {
                data.cell.styles.textColor = [22, 163, 74];
                data.cell.styles.fontStyle = "bold";
              }
            }

            if (data.column.index === 6) {
              data.cell.styles.textColor = [15, 23, 42];
              data.cell.styles.fontStyle = "bold";
            }
          }
        }
      },
      didDrawCell: (data) => {
        if (data.section === "body" && data.column.index === 7 && data.row.index < totalRowIndex) {
          const status = String(data.cell.raw || "").trim();
          if (status && status !== "-") {
            const { x, y, width, height } = data.cell;
            const badgeW = 18;
            const badgeH = 5;
            const badgeX = x + (width - badgeW) / 2;
            const badgeY = y + (height - badgeH) / 2;

            let bgColor: [number, number, number] = [241, 245, 249];
            let textColor: [number, number, number] = [71, 85, 105];

            if (status === "Posted" || status === "Reconciled") {
              bgColor = [220, 252, 231];
              textColor = [21, 128, 61];
            } else if (status === "Pending") {
              bgColor = [254, 243, 199];
              textColor = [180, 83, 9];
            } else if (status === "Draft") {
              bgColor = [219, 234, 254];
              textColor = [29, 78, 216];
            } else if (status === "Cancelled") {
              bgColor = [255, 228, 230];
              textColor = [190, 18, 60];
            }

            doc.setFillColor(bgColor[0], bgColor[1], bgColor[2]);
            doc.roundedRect(badgeX, badgeY, badgeW, badgeH, 1.2, 1.2, "F");

            doc.setFontSize(6.5);
            doc.setFont("helvetica", "bold");
            doc.setTextColor(textColor[0], textColor[1], textColor[2]);
            doc.text(status, badgeX + badgeW / 2, badgeY + 3.5, { align: "center" });
          }
        }
      },
      didDrawPage: (data) => {
        const pageCount = (doc as any).internal.getNumberOfPages();
        doc.setFontSize(7.5);
        doc.setTextColor(148, 163, 184);
        doc.text(
          `Generated on ${format(new Date(), "dd-MMM-yyyy, hh:mm a")}  •  Page ${data.pageNumber} of ${pageCount}`,
          12,
          doc.internal.pageSize.height - 6
        );
      }
    });

    doc.save(`Bank_Reconciliation_${format(new Date(), "yyyyMMdd")}.pdf`);
    toast.success("Bank Reconciliation PDF downloaded!");
  };

  const handleResetFilters = () => {
    setSelectedBankId("all");
    setTypeFilter("all");
    setStatusFilter("all");
    setDateRange(undefined);
    setSearchTerm("");
    setSelectedVoucherIds([]);
    setColFilters(emptyColumnFilterState);
    setCurrentPage(1);
  };

  return (
    <div className="p-4 sm:p-5 w-full space-y-4">
      {/* 1. UNIFIED CARD SECTION: KPIs + FILTERS + ACTION BUTTONS */}
      <div className="bg-card border border-border rounded-xl p-4 sm:p-5 shadow-xs space-y-4">

        {/* KPI Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {/* Total Pending Approvals */}
          <Card className="border border-border/80 rounded-lg bg-background/50 shadow-none">
            <CardContent className="p-3.5 flex items-center justify-between">
              <div className="space-y-0.5">
                <p className="text-[11px] font-semibold text-amber-600 dark:text-amber-400 uppercase tracking-wider flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5" /> Pending Approvals
                </p>
                <p className="text-xl font-bold font-mono text-amber-600 dark:text-amber-400">
                  {kpiSummary.pendingCount} <span className="text-xs font-normal text-muted-foreground">({kpiSummary.pendingTotalAmount > 0 ? `₹${kpiSummary.pendingTotalAmount.toLocaleString("en-IN")}` : "₹ 0"})</span>
                </p>
                <p className="text-[10px] text-muted-foreground">Needs verification & clearance</p>
              </div>
              <div className="h-9 w-9 rounded-md bg-amber-500/10 flex items-center justify-center text-amber-600 dark:text-amber-400">
                <Clock className="h-4 w-4" />
              </div>
            </CardContent>
          </Card>

          {/* Pending Receipts (Credits) */}
          <Card className="border border-border/80 rounded-lg bg-background/50 shadow-none">
            <CardContent className="p-3.5 flex items-center justify-between">
              <div className="space-y-0.5">
                <p className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 uppercase tracking-wider flex items-center gap-1">
                  <ArrowDownLeft className="h-3.5 w-3.5" /> Pending Receipts (Cr)
                </p>
                <p className="text-xl font-bold font-mono text-emerald-600 dark:text-emerald-400">
                  {kpiSummary.pendingReceiptsCount} <span className="text-xs font-normal text-muted-foreground">({kpiSummary.pendingReceiptsAmount > 0 ? `₹${kpiSummary.pendingReceiptsAmount.toLocaleString("en-IN")}` : "₹ 0"})</span>
                </p>
                <p className="text-[10px] text-muted-foreground">Unreconciled bank inflows</p>
              </div>
              <div className="h-9 w-9 rounded-md bg-emerald-500/10 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
                <ArrowDownLeft className="h-4 w-4" />
              </div>
            </CardContent>
          </Card>

          {/* Pending Payments (Debits) */}
          <Card className="border border-border/80 rounded-lg bg-background/50 shadow-none">
            <CardContent className="p-3.5 flex items-center justify-between">
              <div className="space-y-0.5">
                <p className="text-[11px] font-semibold text-rose-600 dark:text-rose-400 uppercase tracking-wider flex items-center gap-1">
                  <ArrowUpRight className="h-3.5 w-3.5" /> Pending Payments (Dr)
                </p>
                <p className="text-xl font-bold font-mono text-rose-600 dark:text-rose-400">
                  {kpiSummary.pendingPaymentsCount} <span className="text-xs font-normal text-muted-foreground">({kpiSummary.pendingPaymentsAmount > 0 ? `₹${kpiSummary.pendingPaymentsAmount.toLocaleString("en-IN")}` : "₹ 0"})</span>
                </p>
                <p className="text-[10px] text-muted-foreground">Unreconciled bank outflows</p>
              </div>
              <div className="h-9 w-9 rounded-md bg-rose-500/10 flex items-center justify-center text-rose-600 dark:text-rose-400">
                <ArrowUpRight className="h-4 w-4" />
              </div>
            </CardContent>
          </Card>

          {/* Reconciled Vouchers */}
          <Card className="border border-border/80 rounded-lg bg-background/50 shadow-none">
            <CardContent className="p-3.5 flex items-center justify-between">
              <div className="space-y-0.5">
                <p className="text-[11px] font-semibold text-primary uppercase tracking-wider flex items-center gap-1">
                  <ShieldCheck className="h-3.5 w-3.5" /> Reconciled Vouchers
                </p>
                <p className="text-xl font-bold font-mono text-foreground">
                  {kpiSummary.reconciledCount} <span className="text-xs font-normal text-muted-foreground">({kpiSummary.totalVouchers > 0 ? `${Math.round((kpiSummary.reconciledCount / kpiSummary.totalVouchers) * 100)}%` : "100%"})</span>
                </p>
                <p className="text-[10px] text-muted-foreground">Audited bank transactions</p>
              </div>
              <div className="h-9 w-9 rounded-md bg-primary/10 flex items-center justify-center text-primary">
                <ShieldCheck className="h-4 w-4" />
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Filter Controls Bar & Action Buttons */}
        <div className="pt-3 border-t border-border space-y-3">
          {/* Row 1: Dropdown Filters */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {/* Date Range Picker */}
            <div className="space-y-1">
              <span className="font-semibold text-foreground block text-xs">Date Range:</span>
              <DateRangePicker date={dateRange} setDate={setDateRange} className="w-full" placeholder="All Dates (Pick range)" />
            </div>

            {/* Bank Account Selection */}
            <div className="space-y-1">
              <span className="font-semibold text-foreground flex items-center gap-1 text-xs">
                <Landmark className="w-3.5 h-3.5 text-primary" /> Bank Account:
              </span>
              <Select value={selectedBankId} onValueChange={setSelectedBankId}>
                <SelectTrigger className="w-full h-8 text-xs font-medium bg-background">
                  <SelectValue placeholder="All Bank Accounts" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all" className="font-semibold text-xs">
                    All Bank Accounts (Consolidated)
                  </SelectItem>
                  {bankAccounts.map((b) => (
                    <SelectItem key={b.id} value={b.id} className="text-xs">
                      {b.bank_name} • {maskAccountNumber(b.account_number)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Transaction Type */}
            <div className="space-y-1">
              <span className="font-semibold text-foreground flex items-center gap-1 text-xs">
                <ArrowRightLeft className="w-3.5 h-3.5 text-primary" /> Voucher Type:
              </span>
              <Select value={typeFilter} onValueChange={setTypeFilter}>
                <SelectTrigger className="w-full h-8 text-xs bg-background">
                  <SelectValue placeholder="All Types" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all" className="text-xs">All Voucher Types</SelectItem>
                  <SelectItem value="RECEIPT" className="text-xs">Receipts Only (Credit)</SelectItem>
                  <SelectItem value="PAYMENT" className="text-xs">Payments Only (Debit)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Status */}
            <div className="space-y-1">
              <span className="font-semibold text-foreground flex items-center gap-1 text-xs">
                <ShieldCheck className="w-3.5 h-3.5 text-primary" /> Status:
              </span>
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="w-full h-8 text-xs bg-background">
                  <SelectValue placeholder="All Statuses" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all" className="text-xs">All Statuses</SelectItem>
                  <SelectItem value="Pending" className="text-xs">Pending Approval Only</SelectItem>
                  <SelectItem value="Reconciled" className="text-xs">Reconciled Only</SelectItem>
                  <SelectItem value="Draft" className="text-xs">Draft Only</SelectItem>
                  <SelectItem value="Cancelled" className="text-xs">Cancelled Only</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Row 2: Search, Bank info, Reset filters, and Action Buttons (Download Excel, PDF, New Voucher) */}
          <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 pt-2 border-t border-border/60">
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative w-full md:w-72">
                <Search className="h-3.5 w-3.5 absolute left-2.5 top-2.5 text-muted-foreground" />
                <Input
                  placeholder="Search voucher #, party, UTR/ref..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="h-8 pl-8 text-xs bg-background"
                />
              </div>

              {selectedBankProfile && (
                <div style={{ display: "none" }} className="sm:flex items-center gap-2 text-xs pl-2 border-l border-border">
                  <span className="text-muted-foreground text-[11px]">Type:</span>
                  <Badge variant="outline" className="font-medium text-[10px] h-5 px-1.5">{selectedBankProfile.account_type}</Badge>
                  <span className="text-muted-foreground text-[11px] ml-1">IFSC:</span>
                  <span className="font-mono font-semibold text-foreground text-[11px]">{selectedBankProfile.ifsc}</span>
                </div>
              )}

              {(selectedBankId !== "all" || typeFilter !== "all" || statusFilter !== "all" || (dateRange && (dateRange.from || dateRange.to)) || searchTerm || Object.keys(colFilters.selected).length > 0 || colFilters.sortKey !== null) && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={handleResetFilters}
                  className="h-8 text-xs gap-1"
                >
                  <RotateCcw className="h-3 w-3" /> Reset Filters
                </Button>
              )}
            </div>

            {/* Action Buttons: Download Excel, PDF, New Voucher */}
            <div className="flex items-center gap-2 justify-end shrink-0">
              <Button
                size="sm"
                variant="outline"
                onClick={handleDownloadExcel}
                className="gap-1.5 h-8 text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 border-emerald-300 dark:border-emerald-800"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" /> Download Excel
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={handleDownloadPDF}
                className="gap-1.5 h-8 text-xs font-medium text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 border-rose-300 dark:border-rose-800"
              >
                <FileText className="h-3.5 w-3.5 text-rose-600" /> Download PDF
              </Button>
              <Link to="/accounts/bank-vouchers">
                <Button size="sm" variant="default" className="gap-1.5 h-8 text-xs font-semibold">
                  <Plus className="h-3.5 w-3.5" /> New Voucher
                </Button>
              </Link>
            </div>
          </div>
        </div>
      </div>

      {/* 2. TABS & TABLE CONTAINER */}
      <div className="border border-border rounded-lg bg-card overflow-hidden shadow-xs">

        {/* Bulk Selection Actions Bar */}
        {selectedVoucherIds.length > 0 && (
          <div className="p-2.5 sm:p-3 border-b border-border bg-muted/20 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 bg-amber-500/10 border border-amber-500/30 px-2.5 py-1 rounded-md">
              <span className="text-xs font-semibold text-amber-900 dark:text-amber-300">
                {selectedVoucherIds.length} Selected (₹ {selectedTotalAmount.toLocaleString("en-IN", { minimumFractionDigits: 2 })})
              </span>
              <Button
                size="sm"
                onClick={() => {
                  setBatchClearanceDate(new Date().toISOString().split("T")[0]);
                  setBatchApproveOpen(true);
                }}
                className="h-7 text-xs bg-emerald-600 hover:bg-emerald-700 text-white gap-1 font-semibold"
              >
                <CheckCircle2 className="h-3.5 w-3.5" /> Batch Approve ({selectedVoucherIds.length})
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setSelectedVoucherIds([])}
                className="h-7 text-xs text-muted-foreground hover:text-foreground"
              >
                Deselect
              </Button>
            </div>
          </div>
        )}

        {/* Vouchers Table */}
        <div className="overflow-x-auto overflow-y-auto max-h-[600px]">
        <Table className="border-collapse min-w-[1200px]">
          <TableHeader className="bg-muted/90 backdrop-blur-xs border-b border-border sticky top-0 z-10">
            <TableRow className="border-b border-border text-[11px] font-bold uppercase tracking-wider text-black dark:text-zinc-100 whitespace-nowrap">
              <TableHead className="w-14 min-w-[56px] !px-4 py-2 border-r border-border text-center align-middle">
                <div className="flex items-center justify-center">
                  <Checkbox
                    checked={paginatedVouchers.length > 0 && paginatedVouchers.every(v => selectedVoucherIds.includes(v.id))}
                    onCheckedChange={handleSelectAll}
                    aria-label="Select all vouchers"
                  />
                </div>
              </TableHead>
              <TableHead className="py-2.5 px-3 border-r border-border text-center w-12 text-black dark:text-zinc-100 font-bold whitespace-nowrap">
                S.NO
              </TableHead>
              <TableHead className="py-2.5 px-3 border-r border-border text-black dark:text-zinc-100 font-bold whitespace-nowrap">
                <ColumnFilterHeader
                  label="Date"
                  columnKey="transaction_date"
                  data={filteredVouchers}
                  accessor={(v: BankVoucher) => v.transaction_date ? formatDateDMY(v.transaction_date) : ""}
                  state={colFilters}
                  onStateChange={setColFilters}
                  className="text-black dark:text-zinc-100 font-bold whitespace-nowrap"
                />
              </TableHead>
              <TableHead className="py-2.5 px-3 border-r border-border text-black dark:text-zinc-100 font-bold whitespace-nowrap">
                <ColumnFilterHeader
                  label="Voucher No"
                  columnKey="voucher_no"
                  data={filteredVouchers}
                  accessor={(v: BankVoucher) => v.voucher_no || ""}
                  state={colFilters}
                  onStateChange={setColFilters}
                  className="text-black dark:text-zinc-100 font-bold whitespace-nowrap"
                />
              </TableHead>
              <TableHead className="py-2.5 px-3 border-r border-border text-black dark:text-zinc-100 font-bold whitespace-nowrap">
                <ColumnFilterHeader
                  label="Type"
                  columnKey="voucher_type"
                  options={["Receipt", "Payment"]}
                  state={colFilters}
                  onStateChange={setColFilters}
                  className="text-black dark:text-zinc-100 font-bold whitespace-nowrap"
                />
              </TableHead>
              <TableHead className="py-2.5 px-3 border-r border-border text-black dark:text-zinc-100 font-bold whitespace-nowrap">
                <ColumnFilterHeader
                  label="Bank Account"
                  columnKey="bank_name"
                  data={filteredVouchers}
                  accessor={(v: BankVoucher) => `${v.bank_name || ""} ${v.account_number ? maskAccountNumber(v.account_number) : ""}`.trim()}
                  state={colFilters}
                  onStateChange={setColFilters}
                  className="text-black dark:text-zinc-100 font-bold whitespace-nowrap"
                />
              </TableHead>
              <TableHead className="py-2.5 px-3 border-r border-border text-black dark:text-zinc-100 font-bold whitespace-nowrap">
                <ColumnFilterHeader
                  label="Particulars / Party"
                  columnKey="party_name"
                  data={filteredVouchers}
                  accessor={(v: BankVoucher) => v.party_name || ""}
                  state={colFilters}
                  onStateChange={setColFilters}
                  className="text-black dark:text-zinc-100 font-bold whitespace-nowrap"
                />
              </TableHead>
              <TableHead className="py-2.5 px-3 border-r border-border text-black dark:text-zinc-100 font-bold whitespace-nowrap">
                <ColumnFilterHeader
                  label="Reference / Mode"
                  columnKey="reference_no"
                  data={filteredVouchers}
                  accessor={(v: BankVoucher) => `${v.reference_no || ""} ${v.payment_mode || ""}`.trim()}
                  state={colFilters}
                  onStateChange={setColFilters}
                  className="text-black dark:text-zinc-100 font-bold whitespace-nowrap"
                />
              </TableHead>
              <TableHead className="py-2.5 px-3 border-r border-border text-black dark:text-zinc-100 font-bold whitespace-nowrap">
                <ColumnFilterHeader
                  label="Amount (₹)"
                  columnKey="amount"
                  state={colFilters}
                  onStateChange={setColFilters}
                  className="text-black dark:text-zinc-100 font-bold whitespace-nowrap"
                />
              </TableHead>
              <TableHead className="py-2.5 px-3 border-r border-border text-black dark:text-zinc-100 font-bold whitespace-nowrap">
                <ColumnFilterHeader
                  label="Status"
                  columnKey="status"
                  data={filteredVouchers}
                  accessor={(v: BankVoucher) => v.status || ""}
                  state={colFilters}
                  onStateChange={setColFilters}
                  className="text-black dark:text-zinc-100 font-bold whitespace-nowrap"
                />
              </TableHead>
              <TableHead className="py-2.5 px-3 border-r border-border text-black dark:text-zinc-100 font-bold whitespace-nowrap">
                <ColumnFilterHeader
                  label="Clearance Date"
                  columnKey="bank_statement_date"
                  data={filteredVouchers}
                  accessor={(v: BankVoucher) => getReconciledClearanceDate(v) || "Pending"}
                  state={colFilters}
                  onStateChange={setColFilters}
                  className="text-black dark:text-zinc-100 font-bold whitespace-nowrap"
                />
              </TableHead>
              <TableHead className="py-2.5 px-3 text-center w-36 text-black dark:text-zinc-100 font-bold whitespace-nowrap">
                Actions
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {vouchersLoading ? (
              <TableRow>
                <TableCell colSpan={12} className="text-center py-12 text-muted-foreground text-xs">
                  Loading bank vouchers...
                </TableCell>
              </TableRow>
            ) : paginatedVouchers.length === 0 ? (
              <TableRow>
                <TableCell colSpan={12} className="text-center py-12 space-y-2">
                  <ShieldCheck className="h-8 w-8 mx-auto text-muted-foreground/50" />
                  <p className="text-sm font-medium text-foreground">No vouchers match the selected filters</p>
                  <p className="text-xs text-muted-foreground">Try resetting the filters or check another bank account</p>
                </TableCell>
              </TableRow>
            ) : (
              paginatedVouchers.map((v, idx) => {
                const isReceipt = v.voucher_type === "RECEIPT";
                const isSelected = selectedVoucherIds.includes(v.id);
                const isPending = v.status === "Pending";
                const isReconciled = v.status === "Reconciled" || v.status === "Posted";
                const serialNumber = startIndex + idx + 1;

                return (
                  <TableRow
                    key={v.id}
                    className={`text-xs border-b border-border/70 hover:bg-muted/30 transition-colors ${isSelected ? "bg-amber-50/40 dark:bg-amber-950/20" : ""}`}
                  >
                    {/* Checkbox */}
                    <TableCell className="w-14 min-w-[56px] !px-4 py-2 border-r border-border text-center align-middle">
                      <div className="flex items-center justify-center">
                        <Checkbox
                          checked={isSelected}
                          onCheckedChange={() => handleToggleSelectRow(v.id)}
                          aria-label={`Select voucher ${v.voucher_no}`}
                        />
                      </div>
                    </TableCell>

                    {/* S.No */}
                    <TableCell className="py-2 px-3 border-r border-border text-center font-mono text-[11px] text-muted-foreground whitespace-nowrap">
                      {serialNumber}
                    </TableCell>

                    {/* Date */}
                    <TableCell className="py-2 px-3 border-r border-border font-medium text-foreground whitespace-nowrap">
                      <div className="font-semibold">{formatDateDMY(v.transaction_date)}</div>
                      <div className="text-[10px] text-muted-foreground font-mono" title="Value Date">
                        Val: {formatDateDMY(v.valid_date || v.transaction_date)}
                      </div>
                    </TableCell>

                    {/* Voucher No */}
                    <TableCell className="py-2 px-3 border-r border-border font-mono font-bold text-foreground whitespace-nowrap">
                      {v.voucher_no}
                    </TableCell>

                    {/* Type */}
                    <TableCell className="py-2 px-3 border-r border-border text-center whitespace-nowrap">
                      {isReceipt ? (
                        <span className="inline-flex items-center gap-1 rounded-md text-[10px] px-2 py-0.5 bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 font-semibold select-none pointer-events-none transition-none shadow-none">
                          <ArrowDownLeft className="h-3 w-3" /> Receipt
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-md text-[10px] px-2 py-0.5 bg-rose-500/15 text-rose-700 dark:text-rose-400 font-semibold select-none pointer-events-none transition-none shadow-none">
                          <ArrowUpRight className="h-3 w-3" /> Payment
                        </span>
                      )}
                    </TableCell>

                    {/* Bank Account */}
                    <TableCell className="py-2 px-3 border-r border-border">
                      <div className="font-semibold text-foreground whitespace-nowrap">{v.bank_name}</div>
                      {v.account_number && (
                        <div className="text-[10px] font-mono text-muted-foreground whitespace-nowrap">{maskAccountNumber(v.account_number)}</div>
                      )}
                    </TableCell>

                    {/* Particulars / Party */}
                    <TableCell className="py-2 px-3 border-r border-border">
                      <div className="font-bold text-foreground">{v.party_name}</div>
                      <div className="text-[11px] text-muted-foreground line-clamp-1">
                        {v.purpose || v.payment_category || "—"}
                      </div>
                      {(v.project_name || v.cost_centre_name) && (
                        <div className="text-[10px] text-primary/80 mt-0.5">
                          {v.project_name || v.cost_centre_name}
                        </div>
                      )}
                    </TableCell>

                    {/* Reference / Mode */}
                    <TableCell className="py-2 px-3 border-r border-border font-mono text-[11px] whitespace-nowrap">
                      <div className="text-foreground">{v.reference_no || "—"}</div>
                      <div className="text-[10px] text-muted-foreground uppercase">{v.payment_mode || "NEFT"}</div>
                    </TableCell>

                    {/* Amount */}
                    <TableCell className="py-2 px-3 border-r border-border text-right font-mono font-bold whitespace-nowrap">
                      <span className={isReceipt ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}>
                        {isReceipt ? "+ " : "- "}₹ {Number(v.amount || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                      </span>
                    </TableCell>

                    {/* Status */}
                    <TableCell className="py-2 px-3 border-r border-border text-center whitespace-nowrap">
                      {renderStatusBadge(v.status)}
                    </TableCell>

                    {/* Clearance Date */}
                    <TableCell className="py-2 px-3 border-r border-border text-center font-medium whitespace-nowrap">
                      {(() => {
                        const clearDate = getReconciledClearanceDate(v);
                        return clearDate && clearDate !== "—" ? (
                          <span className="text-emerald-700 dark:text-emerald-400 font-mono font-semibold">
                            {clearDate}
                          </span>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        );
                      })()}
                    </TableCell>

                    {/* Actions */}
                    <TableCell className="py-2 px-3 text-center whitespace-nowrap">
                      <div className="flex items-center justify-center gap-1.5">
                        {isPending ? (
                          <Button
                            size="sm"
                            onClick={() => handleOpenReconcileModal(v)}
                            className="h-7 text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-semibold gap-1 px-2.5 shadow-2xs"
                          >
                            <ShieldCheck className="h-3.5 w-3.5" /> Reconcile
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleOpenReconcileModal(v)}
                            className="h-7 text-xs text-muted-foreground hover:text-foreground px-2"
                          >
                            Edit
                          </Button>
                        )}

                        {/* View Full Modal */}
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setViewVoucher(v)}
                          className="h-7 w-7 p-0 text-muted-foreground hover:text-primary"
                          title="View Full Details"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </Button>

                        {/* Print Slip */}
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => setPrintVoucher(v)}
                          className="h-7 w-7 p-0 text-muted-foreground hover:text-foreground"
                          title="Print Slip"
                        >
                          <Printer className="h-3.5 w-3.5" />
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
      <div style={{ display: "none" }} className="px-3.5 py-2 border-t border-border bg-card flex flex-col sm:flex-row items-center justify-between gap-2.5 text-xs text-muted-foreground">
        <div className="flex items-center gap-2">
          <span className="text-[11px]">Rows per page:</span>
          <Select
            value={pageSize}
            onValueChange={(val) => {
              setPageSize(val);
              setCurrentPage(1);
            }}
          >
            <SelectTrigger className="h-7 w-20 text-xs bg-background">
              <SelectValue placeholder={pageSize} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="10" className="text-xs">10</SelectItem>
              <SelectItem value="20" className="text-xs">20</SelectItem>
              <SelectItem value="50" className="text-xs">50</SelectItem>
              <SelectItem value="100" className="text-xs">100</SelectItem>
              <SelectItem value="all" className="text-xs">All</SelectItem>
            </SelectContent>
          </Select>
          <span className="text-[11px] text-muted-foreground">
            Showing {displayedVouchers.length === 0 ? 0 : startIndex + 1} to{" "}
            {Math.min(startIndex + rowsPerPage, displayedVouchers.length)} of {displayedVouchers.length} entries
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <Button
            variant="outline"
            size="sm"
            disabled={currentPage <= 1 || pageSize === "all"}
            onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
            className="h-7 px-2 text-xs"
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
            className="h-7 px-2 text-xs"
          >
            Next <ChevronRight className="h-3.5 w-3.5 ml-1" />
          </Button>
        </div>
      </div>

    </div>

              {/* ---------------------------------------------------- */ }
  {/* 4. RECONCILE & APPROVE MODAL                         */ }
  {/* ---------------------------------------------------- */ }
  {/* ---------------------------------------------------- */ }
  {/* 4. RECONCILE & EDIT MODAL (CUSTOMER, LEDGER, PROJ, NARRATION) */ }
  {/* ---------------------------------------------------- */ }
  <Dialog open={Boolean(reconcileModalVoucher)} onOpenChange={(open) => !open && setReconcileModalVoucher(null)}>
    <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2 text-base">
          {reconcileModalVoucher && (reconcileModalVoucher.status === "Reconciled" || reconcileModalVoucher.status === "Posted") ? (
            <>
              <Edit3 className="h-5 w-5 text-blue-600" />
              Edit Reconciled Voucher: <span className="font-mono">{reconcileModalVoucher.voucher_no}</span>
            </>
          ) : (
            <>
              <ShieldCheck className="h-5 w-5 text-emerald-600" />
              Approve & Reconcile Bank Voucher: <span className="font-mono">{reconcileModalVoucher?.voucher_no}</span>
            </>
          )}
        </DialogTitle>
      </DialogHeader>

      {reconcileModalVoucher && (
        <div className="space-y-4 py-1 text-xs">

          {/* Voucher Overview Capsule */}
          <div className="p-3.5 rounded-md border border-border bg-muted/30 space-y-2">
            <div className="flex items-center justify-between">
              <div>
                <span className="font-mono font-bold text-sm text-foreground">{reconcileModalVoucher.voucher_no}</span>
                <span className="text-muted-foreground ml-2 text-xs font-sans">
                  (Tx: {formatDateDMY(reconcileModalVoucher.transaction_date)} • Value Date: {formatDateDMY(reconcileModalVoucher.valid_date || reconcileModalVoucher.transaction_date)})
                </span>
              </div>
              {reconcileModalVoucher.voucher_type === "RECEIPT" ? (
                <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-0 text-xs font-semibold">
                  Bank Receipt (Credit)
                </Badge>
              ) : (
                <Badge className="bg-rose-500/15 text-rose-700 dark:text-rose-400 border-0 text-xs font-semibold">
                  Bank Payment (Debit)
                </Badge>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1 border-t border-border/60">
              <div>
                <span className="text-muted-foreground block text-[11px]">Bank Account:</span>
                <span className="font-semibold text-foreground">
                  {bankAccounts.find(b => b.id === editBankAccountId)?.bank_name || reconcileModalVoucher.bank_name}
                </span>
              </div>
              <div>
                <span className="text-muted-foreground block text-[11px]">Payment Mode / Ref:</span>
                <span className="font-mono font-semibold text-foreground">{reconcileModalVoucher.payment_mode} • {reconcileModalVoucher.reference_no || "—"}</span>
              </div>
            </div>

            <div className="p-2 bg-background rounded-sm border border-border/80 flex items-center justify-between">
              <span className="text-muted-foreground font-medium">Voucher Amount:</span>
              <span className="text-base font-bold font-mono text-foreground">
                ₹ {Number(reconcileModalVoucher.amount || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
              </span>
            </div>
            <p className="text-[11px] italic text-muted-foreground">
              {numberToWordsIndian(reconcileModalVoucher.amount || 0)}
            </p>
          </div>

          {/* SECTION 1: EDITABLE ACCOUNTING DETAILS */}
          <div className="p-3.5 rounded-md border border-border bg-card space-y-3 shadow-2xs">
            <h4 className="font-bold text-foreground text-xs uppercase tracking-wider flex items-center gap-1.5 border-b border-border pb-1.5">
              <FileText className="h-3.5 w-3.5 text-primary" />
              1. Voucher Accounting Details
            </h4>

            {/* 1. Customer / Party */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-foreground flex items-center justify-between">
                <span>
                  {reconcileModalVoucher.voucher_type === "RECEIPT" ? "Customer (Received From) *" : "Party / Vendor (Paid To) *"}
                </span>
                <span className="text-[10px] text-muted-foreground font-normal">Select from master or type manually</span>
              </Label>
              <div className="flex flex-col sm:flex-row gap-2">
                <Select
                  value={dbCustomers.some((c: any) => c.name.toLowerCase() === editPartyName.trim().toLowerCase()) ? editPartyName : "custom"}
                  onValueChange={(val) => {
                    if (val !== "custom") setEditPartyName(val);
                  }}
                >
                  <SelectTrigger className="w-full sm:w-1/2 h-9 text-xs bg-background">
                    <SelectValue placeholder="Select Customer from Master" />
                  </SelectTrigger>
                  <SelectContent className="max-h-56">
                    <SelectItem value="custom" className="text-xs text-muted-foreground">— Custom / Manual Entry —</SelectItem>
                    {dbCustomers.map((c: any) => (
                      <SelectItem key={c.id || c.name} value={c.name} className="text-xs">
                        {c.name} {c.info ? `(${c.info})` : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Input
                  value={editPartyName}
                  onChange={(e) => setEditPartyName(e.target.value)}
                  placeholder="Or enter Customer/Party name manually"
                  className="w-full sm:w-1/2 h-9 text-xs bg-background font-medium"
                />
              </div>
            </div>

            {/* 2. Bank Account / Ledger */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-foreground flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <Landmark className="h-3.5 w-3.5 text-primary" />
                  Bank Account (Bank Ledger) *
                </span>
                <span className="text-[10px] text-muted-foreground font-normal">Select company bank account</span>
              </Label>
              <Select
                value={editBankAccountId}
                onValueChange={setEditBankAccountId}
              >
                <SelectTrigger className="w-full h-9 text-xs bg-background">
                  <SelectValue placeholder="Select Bank Account" />
                </SelectTrigger>
                <SelectContent className="max-h-60">
                  {bankAccounts.map((b) => (
                    <SelectItem key={b.id} value={b.id} className="text-xs">
                      <div className="flex items-center justify-between gap-3 w-full">
                        <span className="font-semibold text-foreground">{b.bank_name}</span>
                        <span className="text-muted-foreground text-[11px]">
                          {b.account_type || "Account"} &bull; {b.account_number ? maskAccountNumber(b.account_number) : ""}
                        </span>
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {(() => {
                const b = bankAccounts.find(acc => acc.id === editBankAccountId);
                if (!b) return null;
                return (
                  <p className="text-[11px] text-muted-foreground pl-0.5">
                    {b.account_name && <span className="font-medium text-foreground">{b.account_name} &bull; </span>}
                    A/C: <span className="font-mono">{maskAccountNumber(b.account_number)}</span>
                    {b.branch ? ` &bull; ${b.branch}` : ""}
                    {b.ifsc ? ` (${b.ifsc})` : ""}
                  </p>
                );
              })()}
            </div>

            {/* 3. Project Allocation (Only Project Name) */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-foreground flex items-center justify-between">
                <span>Project Allocation</span>
                <span className="text-[10px] text-muted-foreground font-normal">Assign to project or corporate overhead</span>
              </Label>
              <Select
                value={!editProjectName || editProjectName === "none" ? "none" : editProjectName}
                onValueChange={(val) => setEditProjectName(val === "none" ? "" : val)}
              >
                <SelectTrigger className="w-full h-9 text-xs bg-background">
                  <SelectValue placeholder="Select Project (or General / Non-Project)" />
                </SelectTrigger>
                <SelectContent className="max-h-56">
                  <SelectItem value="none" className="text-xs text-muted-foreground">— General / Non-Project —</SelectItem>
                  {dbProjects
                    .filter((p: any) => p && p.project_name)
                    .map((p: any) => (
                      <SelectItem key={p.id || p.project_name} value={p.project_name} className="text-xs">
                        {p.project_code ? `${p.project_code} - ` : ""}{p.project_name}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>

            {/* 4. Narration */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-foreground">
                Narration / Purpose (Description) *
              </Label>
              <Textarea
                value={editNarration}
                onChange={(e) => setEditNarration(e.target.value)}
                placeholder="Enter transaction narration / description / remarks..."
                rows={2}
                className="text-xs bg-background"
              />
            </div>
          </div>

          {/* SECTION 2: BANK CLEARANCE DETAILS */}
          <div className="p-3.5 rounded-md border border-border bg-card space-y-3 shadow-2xs">
            <h4 className="font-bold text-foreground text-xs uppercase tracking-wider flex items-center gap-1.5 border-b border-border pb-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
              2. Bank Clearance & Audit Trail
            </h4>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label className="text-xs font-semibold text-foreground">Bank Clearance Date *</Label>
                <Input
                  type="date"
                  value={clearanceDate}
                  onChange={(e) => setClearanceDate(e.target.value)}
                  className="h-9 text-xs mt-1"
                />
                <span className="text-[10px] text-muted-foreground">Date funds credited/debited in bank statement</span>
              </div>

              <div>
                <Label className="text-xs font-semibold text-foreground">Bank Statement / UTR Reference</Label>
                <Input
                  value={bankStatementRef}
                  onChange={(e) => setBankStatementRef(e.target.value)}
                  placeholder="e.g. UTR12345678 or Bank Ref"
                  className="h-9 text-xs mt-1 font-mono"
                />
              </div>
            </div>

            <div>
              <Label className="text-xs font-semibold text-foreground">Approval & Reconciliation Notes</Label>
              <Textarea
                value={reconciliationNotes}
                onChange={(e) => setReconciliationNotes(e.target.value)}
                placeholder="e.g. Verified with HDFC Bank Statement line item #42."
                rows={2}
                className="text-xs mt-1"
              />
            </div>
          </div>

        </div>
      )}

      <DialogFooter className="flex flex-col sm:flex-row items-center justify-between gap-2 border-t border-border pt-3">
        <div className="flex items-center gap-2 w-full sm:w-auto">
          {reconcileModalVoucher && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setCancelModalVoucher(reconcileModalVoucher);
                setReconcileModalVoucher(null);
              }}
              className="h-8 text-xs text-rose-700 dark:text-rose-400 hover:bg-rose-50"
            >
              Cancel Voucher
            </Button>
          )}
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
          <Button size="sm" variant="ghost" onClick={() => setReconcileModalVoucher(null)} className="h-8 text-xs">
            Close
          </Button>
          <Button
            size="sm"
            onClick={handleConfirmSingleReconcile}
            className={`h-8 text-xs font-semibold gap-1.5 shadow-xs text-white ${reconcileModalVoucher && (reconcileModalVoucher.status === "Reconciled" || reconcileModalVoucher.status === "Posted")
              ? "bg-blue-600 hover:bg-blue-700"
              : "bg-emerald-600 hover:bg-emerald-700"
              }`}
          >
            {reconcileModalVoucher && (reconcileModalVoucher.status === "Reconciled" || reconcileModalVoucher.status === "Posted") ? (
              <>
                <Save className="h-3.5 w-3.5" /> Save Voucher Changes
              </>
            ) : (
              <>
                <ShieldCheck className="h-3.5 w-3.5" /> Approve & Reconcile
              </>
            )}
          </Button>
        </div>
      </DialogFooter>
    </DialogContent>
  </Dialog>

  {/* ---------------------------------------------------- */ }
  {/* 5. BATCH APPROVE MODAL                               */ }
  {/* ---------------------------------------------------- */ }
  <Dialog open={batchApproveOpen} onOpenChange={setBatchApproveOpen}>
    <DialogContent className="max-w-md">
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2 text-base text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="h-5 w-5" />
          Batch Reconcile ({selectedVouchersList.length} Vouchers)
        </DialogTitle>
      </DialogHeader>

      <div className="space-y-3 py-2 text-xs">
        <p className="text-muted-foreground">
          You are about to mark <b>{selectedVouchersList.length} vouchers</b> with total value of{" "}
          <b className="text-foreground">₹ {selectedTotalAmount.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</b> as{" "}
          <span className="text-emerald-600 font-semibold">Reconciled</span>.
        </p>

        <div>
          <Label className="text-xs font-semibold text-foreground">Bank Clearance Date</Label>
          <Input
            type="date"
            value={batchClearanceDate}
            onChange={(e) => setBatchClearanceDate(e.target.value)}
            className="h-9 text-xs mt-1"
          />
        </div>

        <div>
          <Label className="text-xs font-semibold text-foreground">Batch Reconciliation Remarks</Label>
          <Textarea
            value={batchNotes}
            onChange={(e) => setBatchNotes(e.target.value)}
            placeholder="e.g. Batch cleared via monthly Bank Statement review."
            rows={2}
            className="text-xs mt-1"
          />
        </div>
      </div>

      <DialogFooter className="gap-2">
        <Button size="sm" variant="outline" onClick={() => setBatchApproveOpen(false)} className="h-8 text-xs">
          Cancel
        </Button>
        <Button size="sm" onClick={handleConfirmBatchReconcile} className="h-8 text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-semibold gap-1">
          <ShieldCheck className="h-3.5 w-3.5" /> Confirm Batch Reconciliation
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>

  {/* ---------------------------------------------------- */ }
  {/* 6. VIEW FULL VOUCHER DETAILS MODAL                   */ }
  {/* ---------------------------------------------------- */ }
  <Dialog open={Boolean(viewVoucher)} onOpenChange={(open) => !open && setViewVoucher(null)}>
    <DialogContent className="max-w-2xl">
      <DialogHeader>
        <DialogTitle className="flex items-center justify-between text-base">
          <span className="flex items-center gap-2">
            <Landmark className="h-5 w-5 text-primary" />
            Voucher Details: {viewVoucher?.voucher_no}
          </span>
          {viewVoucher && renderStatusBadge(viewVoucher.status)}
        </DialogTitle>
      </DialogHeader>

      {viewVoucher && (
        <div className="space-y-4 py-2 text-xs">

          {/* Top Banner */}
          <div className="p-4 rounded-md border border-border bg-muted/20 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div>
              <span className="text-xs text-muted-foreground block">
                {viewVoucher.voucher_type === "RECEIPT" ? "Bank Receipt (Customer Inflow)" : "Bank Payment (Vendor/Cost Outflow)"}
              </span>
              <p className="text-lg font-bold font-mono text-foreground">
                ₹ {Number(viewVoucher.amount || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
              </p>
              <p className="text-[11px] italic text-muted-foreground">{numberToWordsIndian(viewVoucher.amount || 0)}</p>
            </div>

            <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3 sm:gap-6 text-left sm:text-right">
              <div>
                <span className="text-xs text-muted-foreground block">Transaction Date</span>
                <span className="font-semibold text-foreground">{formatDateDMY(viewVoucher.transaction_date)}</span>
              </div>
              <div className="sm:border-l sm:border-border sm:pl-6">
                <span className="text-xs text-muted-foreground block">Value Date</span>
                <span className="font-semibold text-primary font-mono">{formatDateDMY(viewVoucher.valid_date || viewVoucher.transaction_date)}</span>
              </div>
            </div>
          </div>

          {/* Grid Metadata */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-md border border-border">
            <div>
              <span className="text-muted-foreground block text-[11px]">Bank Account:</span>
              <span className="font-bold text-foreground">
                {viewVoucher.bank_name} {viewVoucher.account_number ? `(${maskAccountNumber(viewVoucher.account_number)})` : ""}
              </span>
            </div>

            <div>
              <span className="text-muted-foreground block text-[11px]">
                {viewVoucher.voucher_type === "RECEIPT" ? "Received From (Party):" : "Paid To (Vendor / Beneficiary):"}
              </span>
              <span className="font-bold text-foreground">{viewVoucher.party_name}</span>
            </div>

            <div>
              <span className="text-muted-foreground block text-[11px]">Payment Mode & Reference:</span>
              <span className="font-mono text-foreground font-semibold">{viewVoucher.payment_mode} • {viewVoucher.reference_no || "—"}</span>
            </div>

            <div>
              <span className="text-muted-foreground block text-[11px]">Project / Cost Centre:</span>
              <span className="font-medium text-foreground">{viewVoucher.project_name || viewVoucher.cost_centre_name || "General / Corporate"}</span>
            </div>

            <div>
              <span className="text-muted-foreground block text-[11px]">Accounting Ledger:</span>
              <span className="font-medium text-foreground">{viewVoucher.accounting_ledger_name || viewVoucher.bank_name}</span>
            </div>

            {(viewVoucher.payment_category || viewVoucher.payment_sub_type) && (
              <div className="col-span-1 sm:col-span-2">
                <span className="text-muted-foreground block text-[11px]">Category & Sub Type:</span>
                <span className="font-medium text-foreground">{viewVoucher.payment_category} &bull; {viewVoucher.payment_sub_type}</span>
              </div>
            )}

            {viewVoucher.invoice_reference && (
              <div className="col-span-1 sm:col-span-2">
                <span className="text-muted-foreground block text-[11px]">Invoice Reference:</span>
                <span className="font-mono text-foreground">{viewVoucher.invoice_reference}</span>
              </div>
            )}

            <div className="col-span-1 sm:col-span-2">
              <span className="text-muted-foreground block text-[11px]">Purpose / Narration:</span>
              <p className="font-medium text-foreground bg-background p-2 rounded-sm border border-border/70 mt-0.5">
                {viewVoucher.purpose || "—"}
              </p>
            </div>
          </div>

          {/* Audit / Reconciliation Trail */}
          <div className="p-3 rounded-md border border-border/80 bg-muted/10 space-y-1.5">
            <span className="font-bold text-foreground block text-[11px] uppercase tracking-wider flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
              Audit & Reconciliation Trail
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[11px]">
              <div>
                <span className="text-muted-foreground block">Bank Clearance Date:</span>
                <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                  {getReconciledClearanceDate(viewVoucher) || "Pending"}
                </span>
              </div>
              <div>
                <span className="text-muted-foreground block">Approved / Reconciled By:</span>
                <span className="font-semibold text-foreground">{viewVoucher.approved_by || viewVoucher.reconciled_by || "Pending"}</span>
              </div>
              <div>
                <span className="text-muted-foreground block">Created At:</span>
                <span className="text-foreground">{formatDateDMY(viewVoucher.created_at)}</span>
              </div>
            </div>
            {viewVoucher.approval_notes && (
              <p className="text-[11px] mt-1 italic text-emerald-800 dark:text-emerald-300">
                Notes: "{viewVoucher.approval_notes}"
              </p>
            )}
          </div>

          {viewVoucher.cancellation_reason && (
            <div className="p-2.5 bg-rose-500/10 border border-rose-500/20 text-rose-700 dark:text-rose-400 rounded-sm text-xs">
              <span className="font-bold">Cancellation Reason:</span> {viewVoucher.cancellation_reason}
            </div>
          )}

        </div>
      )}

      <DialogFooter className="flex items-center justify-between gap-2 border-t border-border pt-3">
        <div>
          {viewVoucher && (viewVoucher.status === "Reconciled" || viewVoucher.status === "Posted") && (
            <Button size="sm" variant="outline" onClick={() => handleRevertToPending(viewVoucher)} className="h-8 text-xs text-amber-700 dark:text-amber-400">
              Revert to Pending
            </Button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" onClick={() => setViewVoucher(null)} className="h-8 text-xs">
            Close
          </Button>
          {viewVoucher && (
            <>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  const v = viewVoucher;
                  setViewVoucher(null);
                  handleOpenReconcileModal(v);
                }}
                className="h-8 text-xs gap-1 text-primary border-primary/40 hover:bg-primary/5"
              >
                <Edit3 className="h-3.5 w-3.5" /> Edit Voucher
              </Button>
              <Button size="sm" onClick={() => { setPrintVoucher(viewVoucher); setViewVoucher(null); }} className="h-8 text-xs gap-1">
                <Printer className="h-3.5 w-3.5" /> Print Voucher Slip
              </Button>
            </>
          )}
        </div>
      </DialogFooter>
    </DialogContent>
  </Dialog>

  {/* ---------------------------------------------------- */ }
  {/* 7. PRINT SLIP MODAL                                  */ }
  {/* ---------------------------------------------------- */ }
  <Dialog open={Boolean(printVoucher)} onOpenChange={(open) => !open && setPrintVoucher(null)}>
    <DialogContent className="max-w-2xl">
      <DialogHeader>
        <DialogTitle className="flex items-center justify-between text-base">
          <span>Official Voucher Slip</span>
          <Button size="sm" onClick={() => window.print()} className="h-8 text-xs gap-1">
            <Printer className="h-3.5 w-3.5" /> Print
          </Button>
        </DialogTitle>
      </DialogHeader>

      {printVoucher && (
        <div className="p-6 border border-border bg-white text-slate-900 rounded-sm space-y-4 text-xs font-sans">

          {/* Slip Header */}
          <div className="text-center border-b pb-3 border-slate-300">
            <h2 className="text-base font-bold uppercase tracking-wider text-slate-900">VME PRECAST PRODUCTS PRIVATE LIMITED</h2>
            <p className="text-[11px] text-slate-600">No. 27, Guindy Industrial Estate, Chennai - 600032</p>
            <div className="mt-2 inline-block px-3 py-0.5 bg-slate-900 text-white font-bold text-xs uppercase tracking-wider rounded-xs">
              {printVoucher.voucher_type === "RECEIPT" ? "BANK RECEIPT VOUCHER" : "BANK PAYMENT VOUCHER"}
            </div>
          </div>

          {/* Top Details */}
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <p><span className="text-slate-500 font-semibold">Voucher No:</span> <b className="font-mono">{printVoucher.voucher_no}</b></p>
              <p><span className="text-slate-500 font-semibold">Bank Name:</span> <b>{printVoucher.bank_name}</b></p>
              <p><span className="text-slate-500 font-semibold">Payment Mode:</span> {printVoucher.payment_mode}</p>
            </div>
            <div className="text-right">
              <p><span className="text-slate-500 font-semibold">Tx Date:</span> <b>{formatDateDMY(printVoucher.transaction_date)}</b></p>
              <p><span className="text-slate-500 font-semibold">Value Date:</span> <b>{formatDateDMY(printVoucher.valid_date || printVoucher.transaction_date)}</b></p>
              {(printVoucher.status === "Reconciled" || printVoucher.status === "Posted") && (
                <p><span className="text-slate-500 font-semibold">Clearance Date:</span> <b className="text-emerald-700 font-mono">{getReconciledClearanceDate(printVoucher)}</b></p>
              )}
              <p><span className="text-slate-500 font-semibold">Reference / UTR:</span> <b className="font-mono">{printVoucher.reference_no || "—"}</b></p>
              <p><span className="text-slate-500 font-semibold">Status:</span> <b>{printVoucher.status}</b></p>
            </div>
          </div>

          {/* Party & Purpose */}
          <div className="p-3 border border-slate-300 rounded-xs bg-slate-50 space-y-1.5">
            <div className="flex justify-between">
              <span className="text-slate-600 font-semibold">
                {printVoucher.voucher_type === "RECEIPT" ? "Received From:" : "Paid To:"}
              </span>
              <span className="font-bold text-slate-900">{printVoucher.party_name}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600 font-semibold">Amount:</span>
              <span className="text-sm font-bold font-mono text-slate-900">
                INR {Number(printVoucher.amount || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
              </span>
            </div>
            <div className="text-[11px] italic text-slate-600 border-t border-slate-200 pt-1">
              Amount in words: <b>{numberToWordsIndian(printVoucher.amount || 0)}</b>
            </div>
            <div className="text-[11px] text-slate-700 pt-1">
              <span className="font-semibold">Narration:</span> {printVoucher.purpose || "—"}
            </div>
          </div>

          {/* Signatures */}
          <div className="grid grid-cols-3 gap-4 pt-8 text-center text-[11px] border-t border-slate-200">
            <div className="border-t border-slate-400 pt-1">
              <p className="font-semibold">{printVoucher.created_by || "Prepared By"}</p>
              <p className="text-slate-500 text-[10px]">Accounts Executive</p>
            </div>
            <div className="border-t border-slate-400 pt-1">
              <p className="font-semibold">{printVoucher.approved_by || "Checked By"}</p>
              <p className="text-slate-500 text-[10px]">Accounts Manager</p>
            </div>
            <div className="border-t border-slate-400 pt-1">
              <p className="font-semibold">Authorised Signatory</p>
              <p className="text-slate-500 text-[10px]">Managing Director / CFO</p>
            </div>
          </div>

        </div>
      )}
    </DialogContent>
  </Dialog>

  {/* ---------------------------------------------------- */ }
  {/* 8. CANCELLATION MODAL                                */ }
  {/* ---------------------------------------------------- */ }
  <Dialog open={Boolean(cancelModalVoucher)} onOpenChange={(open) => !open && setCancelModalVoucher(null)}>
    <DialogContent className="max-w-md">
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2 text-base text-rose-600">
          <Ban className="h-5 w-5" />
          Cancel Voucher: {cancelModalVoucher?.voucher_no}
        </DialogTitle>
      </DialogHeader>

      <div className="space-y-3 py-2 text-xs">
        <p className="text-muted-foreground">
          Are you sure you want to cancel this voucher? This action will mark the voucher as Cancelled and remove it from live balance totals.
        </p>

        <div>
          <Label className="text-xs font-semibold text-foreground">Reason for Cancellation *</Label>
          <Textarea
            value={cancellationReason}
            onChange={(e) => setCancellationReason(e.target.value)}
            placeholder="e.g. Cheque returned / duplicate entry / wrong party selected."
            rows={3}
            className="text-xs mt-1"
          />
        </div>
      </div>

      <DialogFooter className="gap-2">
        <Button size="sm" variant="outline" onClick={() => setCancelModalVoucher(null)} className="h-8 text-xs">
          Back
        </Button>
        <Button size="sm" variant="destructive" onClick={handleConfirmCancel} className="h-8 text-xs font-semibold">
          Confirm Cancellation
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>

            </div >
            );
}
