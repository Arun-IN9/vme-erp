import { createFileRoute } from "@tanstack/react-router";
import { useState, useMemo, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { DateRangePicker } from "@/components/ui/date-range-picker";
import { DateRange } from "react-day-picker";
import { format } from "date-fns";
import { exportRowsToExcel, ExcelColumn, exportBankLedgerToExcelJS } from "@/lib/excel";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import {
  ChevronLeft, ChevronRight, Landmark, BookOpen, Search, Filter, FileSpreadsheet, Printer,
  ArrowDownLeft, ArrowUpRight, ShieldCheck, Clock, FileText, Ban,
  Check, RefreshCw, Plus, Eye, ArrowRightLeft, Wallet, Building2,
  Calendar, RotateCcw, ExternalLink, CheckCircle2, Download
} from "lucide-react";
import {
  BankAccount,
  BankVoucher,
  VoucherStatus,
  LOCAL_BANK_ACCOUNTS_KEY,
  LOCAL_BANK_VOUCHERS_KEY,
  maskAccountNumber,
  getReconciledClearanceDate,
  sanitizeBankAccountForDb,
  sanitizeBankVoucherForDb
} from "@/lib/bank-voucher-types";
import {
  ColumnFilterHeader,
  applyColumnFilters,
  emptyColumnFilterState,
  type ColumnFilterState,
} from "@/components/ui/column-filter";

export const Route = createFileRoute("/ledger-master")({
  head: () => ({
    meta: [
      { title: "Bank Ledger · VME Precast ERP" },
      { name: "description", content: "Dynamic Bank Ledger & Cash Book powered by real company bank accounts and vouchers with live running balances and reconciliation." }
    ]
  }),
  component: DynamicBankLedgerPage,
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
function DynamicBankLedgerPage() {
  const queryClient = useQueryClient();

  // Filters State
  const [selectedBankId, setSelectedBankId] = useState<string>("all");
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [dateRange, setDateRange] = useState<DateRange | undefined>(undefined);
  const [searchTerm, setSearchTerm] = useState<string>("");
  const [colFilters, setColFilters] = useState<ColumnFilterState>(emptyColumnFilterState);

  // Pagination State
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<string>("all");

  // Modals
  const [viewVoucher, setViewVoucher] = useState<BankVoucher | null>(null);
  const [printVoucher, setPrintVoucher] = useState<BankVoucher | null>(null);
  const [printStatementOpen, setPrintStatementOpen] = useState(false);

  // 1. Fetch Dynamic Bank Accounts (strictly Supabase)
  const { data: bankAccounts = [], isLoading: banksLoading, refetch: refetchBanks } = useQuery<BankAccount[]>({
    queryKey: ["bank_accounts_master"],
    queryFn: async () => {
      try {
        const { data, error } = await (supabase as any).from("bank_master").select("*").order("created_at", { ascending: false });
        if (error) {
          console.warn("bank_master fetch error:", error);
          return [];
        }
        return data || [];
      } catch {
        return [];
      }
    }
  });

  // 2. Fetch Dynamic Bank Vouchers (strictly Supabase)
  const { data: allVouchers = [], isLoading: vouchersLoading, refetch: refetchVouchers } = useQuery<BankVoucher[]>({
    queryKey: ["bank_vouchers_all"],
    queryFn: async () => {
      if (typeof window !== "undefined") {
        try {
          localStorage.removeItem(LOCAL_BANK_VOUCHERS_KEY);
          localStorage.removeItem(LOCAL_BANK_ACCOUNTS_KEY);
        } catch { }
      }
      try {
        const { data, error } = await (supabase as any).from("bank_vouchers").select("*").order("transaction_date", { ascending: false });
        if (error) {
          console.warn("bank_vouchers fetch error:", error);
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

  // Selected Bank Profile
  const selectedBankProfile = useMemo(() => {
    if (selectedBankId === "all") return null;
    return bankAccounts.find(b => b.id === selectedBankId) || null;
  }, [selectedBankId, bankAccounts]);

  // Compute Live Bank Account Balances
  const bankAccountsWithBalances = useMemo(() => {
    return bankAccounts.map(account => {
      const accountVouchers = allVouchers.filter(v => v.bank_account_id === account.id && (v.status === "Reconciled" || v.status === "Pending" || v.status === "Posted"));
      const receipts = accountVouchers.filter(v => v.voucher_type === "RECEIPT").reduce((sum, v) => sum + (Number(v.amount) || 0), 0);
      const payments = accountVouchers.filter(v => v.voucher_type === "PAYMENT").reduce((sum, v) => sum + (Number(v.amount) || 0), 0);
      const currentBalance = Number(account.opening_balance || 0) + receipts - payments;

      const pendingCount = allVouchers.filter(v => v.bank_account_id === account.id && v.status === "Pending").length;
      const pendingAmount = allVouchers.filter(v => v.bank_account_id === account.id && v.status === "Pending").reduce((sum, v) => sum + (Number(v.amount) || 0), 0);

      return {
        ...account,
        current_balance: currentBalance,
        total_receipts: receipts,
        total_payments: payments,
        pending_count: pendingCount,
        pending_amount: pendingAmount,
        voucher_count: accountVouchers.length
      };
    });
  }, [bankAccounts, allVouchers]);

  // Consolidated & Selected Bank Summary KPIs
  const currentSummary = useMemo(() => {
    let relevantAccounts = bankAccountsWithBalances;
    let relevantVouchers = allVouchers;

    if (selectedBankId !== "all") {
      relevantAccounts = bankAccountsWithBalances.filter(b => b.id === selectedBankId);
      relevantVouchers = allVouchers.filter(v => v.bank_account_id === selectedBankId);
    }

    const totalOpening = relevantAccounts.reduce((sum, a) => sum + Number(a.opening_balance || 0), 0);
    const activeVouchers = relevantVouchers.filter(v => v.status === "Reconciled" || v.status === "Pending" || v.status === "Posted");
    const totalReceipts = activeVouchers.filter(v => v.voucher_type === "RECEIPT").reduce((sum, v) => sum + Number(v.amount || 0), 0);
    const totalPayments = activeVouchers.filter(v => v.voucher_type === "PAYMENT").reduce((sum, v) => sum + Number(v.amount || 0), 0);
    const closingBalance = totalOpening + totalReceipts - totalPayments;

    const pendingVouchers = relevantVouchers.filter(v => v.status === "Pending");
    const pendingCount = pendingVouchers.length;
    const pendingAmount = pendingVouchers.reduce((sum, v) => sum + Number(v.amount || 0), 0);

    const reconciledCount = relevantVouchers.filter(v => v.status === "Reconciled" || v.status === "Posted").length;

    return {
      totalOpening,
      totalReceipts,
      totalPayments,
      closingBalance,
      pendingCount,
      pendingAmount,
      reconciledCount,
      totalVouchers: relevantVouchers.length
    };
  }, [selectedBankId, bankAccountsWithBalances, allVouchers]);

  // ----------------------------------------------------
  // RUNNING CHRONOLOGICAL LEDGER COMPUTATION
  // ----------------------------------------------------
  const computedLedgerEntries = useMemo(() => {
    // 1. Sort ascending for running balance calculation
    const sortedAsc = [...allVouchers].sort((a, b) => {
      const dateDiff = new Date(a.transaction_date).getTime() - new Date(b.transaction_date).getTime();
      if (dateDiff !== 0) return dateDiff;
      return a.voucher_no.localeCompare(b.voucher_no);
    });

    // 2. Track balance per bank account
    const bankBalances: Record<string, number> = {};
    bankAccounts.forEach(b => {
      bankBalances[b.id] = Number(b.opening_balance || 0);
    });

    // 3. Map running balance
    const mapped = sortedAsc.map(v => {
      const bankId = v.bank_account_id;
      const currentAccBal = bankBalances[bankId] !== undefined ? bankBalances[bankId] : 0;

      let debit = 0;
      let credit = 0;
      let newBal = currentAccBal;

      if (v.status === "Reconciled" || v.status === "Posted" || v.status === "Pending") {
        if (v.voucher_type === "RECEIPT") {
          credit = Number(v.amount || 0);
          newBal = currentAccBal + credit;
        } else {
          debit = Number(v.amount || 0);
          newBal = currentAccBal - debit;
        }
        bankBalances[bankId] = newBal;
      }

      return {
        ...v,
        debit,
        credit,
        running_balance: newBal
      };
    });

    // 4. Return in reverse chronological order (newest first)
    return mapped.reverse();
  }, [allVouchers, bankAccounts]);

  // Filtered Ledger Rows
  const filteredLedgerRows = useMemo(() => {
    return computedLedgerEntries.filter(row => {
      const matchBank = selectedBankId === "all" || row.bank_account_id === selectedBankId;
      const matchType = typeFilter === "all" || row.voucher_type === typeFilter;
      const matchStatus = statusFilter === "all" || row.status === statusFilter || (statusFilter === "Reconciled" && row.status === "Posted");

      const q = searchTerm.trim().toLowerCase();
      const matchSearch = !q || [
        row.voucher_no,
        row.party_name,
        row.bank_name,
        row.reference_no,
        row.purpose,
        row.payment_category,
        row.payment_sub_type,
        row.project_name,
        row.cost_centre_name,
        row.accounting_ledger_name,
        row.approved_by,
        row.reconciled_by
      ].some(val => val && val.toLowerCase().includes(q));

      // Date range filtering from HR attendance DateRangePicker
      let matchDate = true;
      if (dateRange?.from || dateRange?.to) {
        if (!row.transaction_date) {
          matchDate = false;
        } else {
          const txDate = row.transaction_date.slice(0, 10);
          if (dateRange.from && dateRange.to) {
            const fromStr = format(dateRange.from, "yyyy-MM-dd");
            const toStr = format(dateRange.to, "yyyy-MM-dd");
            matchDate = txDate >= fromStr && txDate <= toStr;
          } else if (dateRange.from) {
            const fromStr = format(dateRange.from, "yyyy-MM-dd");
            matchDate = txDate >= fromStr;
          } else if (dateRange.to) {
            const toStr = format(dateRange.to, "yyyy-MM-dd");
            matchDate = txDate <= toStr;
          }
        }
      }

      return matchBank && matchType && matchStatus && matchSearch && matchDate;
    });
  }, [computedLedgerEntries, selectedBankId, typeFilter, statusFilter, searchTerm, dateRange]);

  const displayedLedgerRows = useMemo(() => {
    return applyColumnFilters(filteredLedgerRows, colFilters, (r, key) => {
      switch (key) {
        case "transaction_date":
          return r.transaction_date ? formatDateDMY(r.transaction_date) : "";
        case "voucher_no":
          return r.voucher_no || "";
        case "voucher_type":
          return r.voucher_type === "RECEIPT" ? "Receipt" : "Payment";
        case "bank_name":
          return `${r.bank_name || ""} ${r.account_number ? maskAccountNumber(r.account_number) : ""}`.trim();
        case "party_name":
          return `${r.party_name || r.payment_category || ""} ${r.purpose || ""}`.trim();
        case "reference_no":
          return `${r.reference_no || ""} ${r.payment_mode || ""}`.trim();
        case "debit":
          return String(r.debit ?? 0);
        case "credit":
          return String(r.credit ?? 0);
        case "running_balance":
          return String(r.running_balance ?? 0);
        case "status":
          return r.status || "";
        default:
          return "";
      }
    });
  }, [filteredLedgerRows, colFilters]);

  // Reset page when filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [selectedBankId, typeFilter, statusFilter, dateRange, searchTerm, colFilters]);

  // Pagination calculations
  const rowsPerPage = pageSize === "all" ? displayedLedgerRows.length : Number(pageSize);
  const totalPages = pageSize === "all" ? 1 : Math.max(1, Math.ceil(displayedLedgerRows.length / (rowsPerPage || 1)));
  const startIndex = pageSize === "all" ? 0 : (currentPage - 1) * rowsPerPage;
  const paginatedLedgerRows = useMemo(() => {
    if (pageSize === "all") return displayedLedgerRows;
    return displayedLedgerRows.slice(startIndex, startIndex + rowsPerPage);
  }, [displayedLedgerRows, pageSize, startIndex, rowsPerPage]);


  // ----------------------------------------------------
  // DOWNLOAD REPORTS (EXCEL, PDF, CSV)
  // ----------------------------------------------------

  // 1. Export to Excel (.xlsx) with Executive Styling
  const downloadExcelReport = async () => {
    if (filteredLedgerRows.length === 0) {
      toast.error("No transactions to export for the selected filters.");
      return;
    }

    const bankLabel = selectedBankId !== "all" ? (selectedBankProfile?.bank_name.replace(/[^a-zA-Z0-9]/g, '_') || 'Bank') : 'Consolidated';
    const dateLabel = dateRange?.from ? `_${format(dateRange.from, 'yyyyMMdd')}` : '';
    const fileName = `Bank_Ledger_${bankLabel}${dateLabel}_${format(new Date(), "yyyyMMdd")}.xlsx`;

    try {
      await exportBankLedgerToExcelJS({
        rows: filteredLedgerRows,
        bankProfile: selectedBankProfile,
        dateRange: dateRange,
        typeFilter: typeFilter,
        statusFilter: statusFilter,
        summary: currentSummary,
        filename: fileName
      });
      toast.success(`Executive Excel report downloaded successfully (${filteredLedgerRows.length} transactions)!`);
    } catch (err: any) {
      toast.error("Failed to generate Excel: " + (err?.message || "Unknown error"));
    }
  };

  // 2. Download PDF (.pdf) matching Executive UI
  const downloadPdfReport = () => {
    if (filteredLedgerRows.length === 0) {
      toast.error("No transactions to export for the selected filters.");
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
    doc.text("Bank Ledger Statement", 12, 14);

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

    const receiptsCount = filteredLedgerRows.filter(r => r.voucher_type === "RECEIPT").length;
    const paymentsCount = filteredLedgerRows.filter(r => r.voucher_type === "PAYMENT").length;

    const pendingReceiptsAmount = filteredLedgerRows
      .filter(r => r.voucher_type === "RECEIPT" && (r.status === "Pending" || r.status === "Draft"))
      .reduce((sum, r) => sum + (r.credit || 0), 0);

    const pendingPaymentsAmount = filteredLedgerRows
      .filter(r => r.voucher_type === "PAYMENT" && (r.status === "Pending" || r.status === "Draft"))
      .reduce((sum, r) => sum + (r.debit || 0), 0);

    const reconciledClosingBalance = currentSummary.closingBalance - pendingReceiptsAmount + pendingPaymentsAmount;

    const cards = [
      {
        x: 12,
        accentColor: [71, 85, 105], // Slate
        title: "OPENING BALANCE",
        value: `₹${currentSummary.totalOpening.toLocaleString("en-IN", { minimumFractionDigits: 2 })}`,
        valueColor: [15, 23, 42],
        subtitle: "Derived from running balance"
      },
      {
        x: 12 + cardW + cardGap,
        accentColor: [22, 163, 74], // Green
        title: "TOTAL RECEIPTS (CREDIT)",
        value: `₹${currentSummary.totalReceipts.toLocaleString("en-IN", { minimumFractionDigits: 2 })}`,
        valueColor: [22, 163, 74],
        subtitle: `${receiptsCount} voucher${receiptsCount === 1 ? '' : 's'}`
      },
      {
        x: 12 + (cardW + cardGap) * 2,
        accentColor: [220, 38, 38], // Red
        title: "TOTAL PAYMENTS (DEBIT)",
        value: `₹${currentSummary.totalPayments.toLocaleString("en-IN", { minimumFractionDigits: 2 })}`,
        valueColor: [220, 38, 38],
        subtitle: `${paymentsCount} voucher${paymentsCount === 1 ? '' : 's'}`
      },
      {
        x: 12 + (cardW + cardGap) * 3,
        accentColor: [37, 99, 235], // Blue
        title: "CLOSING BALANCE",
        value: `₹${currentSummary.closingBalance.toLocaleString("en-IN", { minimumFractionDigits: 2 })}`,
        valueColor: [37, 99, 235],
        subtitle: `Posted only: ₹${reconciledClosingBalance.toLocaleString("en-IN", { minimumFractionDigits: 2 })}`
      }
    ];

    cards.forEach(card => {
      // White Card Box with Border
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(226, 232, 240);
      doc.rect(card.x, cardY, cardW, cardH, "FD");

      // Left Accent Stripe
      doc.setFillColor(card.accentColor[0], card.accentColor[1], card.accentColor[2]);
      doc.rect(card.x, cardY, 1.2, cardH, "F");

      // Title
      doc.setFontSize(6.5);
      doc.setFont("helvetica", "bold");
      doc.setTextColor(100, 116, 139);
      doc.text(card.title, card.x + 4, cardY + 4.5);

      // Amount Value
      doc.setFontSize(11);
      doc.setFont("helvetica", "bold");
      doc.setTextColor(card.valueColor[0], card.valueColor[1], card.valueColor[2]);
      doc.text(card.value, card.x + 4, cardY + 10.5);

      // Subtitle
      doc.setFontSize(6);
      doc.setFont("helvetica", "normal");
      doc.setTextColor(148, 163, 184);
      doc.text(card.subtitle, card.x + 4, cardY + 14.5);
    });

    // --- 3. TRANSACTIONS TABLE (9 Columns) ---
    const headers = [
      ["DATE", "VOUCHER NO", "TYPE", "PARTICULARS / PARTY", "REF / MODE", "DEBIT (₹)", "CREDIT (₹)", "BALANCE (₹)", "STATUS"]
    ];

    const totalDebits = filteredLedgerRows.reduce((sum, r) => sum + (r.debit || 0), 0);
    const totalCredits = filteredLedgerRows.reduce((sum, r) => sum + (r.credit || 0), 0);

    // Opening Balance Row + Transaction Rows + Total Row
    const tableBody: any[][] = [
      ["", "", "", "Opening balance", "", "", "", currentSummary.totalOpening.toLocaleString("en-IN", { minimumFractionDigits: 2 }), ""],
      ...filteredLedgerRows.map(r => [
        formatDateDMY(r.transaction_date),
        r.voucher_no,
        r.voucher_type === "RECEIPT" ? "● Receipt" : "● Payment",
        r.party_name || r.payment_category || "-",
        r.reference_no || r.payment_mode || "-",
        r.debit > 0 ? r.debit.toLocaleString("en-IN", { minimumFractionDigits: 2 }) : "-",
        r.credit > 0 ? r.credit.toLocaleString("en-IN", { minimumFractionDigits: 2 }) : "-",
        r.running_balance.toLocaleString("en-IN", { minimumFractionDigits: 2 }),
        r.status
      ]),
      [
        "TOTAL",
        "",
        "",
        "",
        "",
        totalDebits > 0 ? totalDebits.toLocaleString("en-IN", { minimumFractionDigits: 2 }) : "-",
        totalCredits > 0 ? totalCredits.toLocaleString("en-IN", { minimumFractionDigits: 2 }) : "-",
        currentSummary.closingBalance.toLocaleString("en-IN", { minimumFractionDigits: 2 }),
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
        fillColor: [11, 19, 43], // Dark Navy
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
        0: { cellWidth: 24, halign: "left" }, // Date
        1: { cellWidth: 32, halign: "left", fontStyle: "bold" }, // Voucher #
        2: { cellWidth: 24, halign: "left" }, // Type (with bullet)
        3: { cellWidth: 54, halign: "left" }, // Party
        4: { cellWidth: 34, halign: "left" }, // Ref / Mode
        5: { cellWidth: 26, halign: "right" }, // Debit
        6: { cellWidth: 26, halign: "right" }, // Credit
        7: { cellWidth: 30, halign: "right", fontStyle: "bold" }, // Balance
        8: { cellWidth: 23, halign: "center" }, // Status
      },
      didParseCell: (data) => {
        if (data.section === "body") {
          const rowIndex = data.row.index;

          // Row 0: Opening Balance Row
          if (rowIndex === 0) {
            data.cell.styles.fillColor = [248, 250, 252];
            if (data.column.index === 3) {
              data.cell.styles.fontStyle = "italic";
              data.cell.styles.textColor = [100, 116, 139];
            }
            if (data.column.index === 7) {
              data.cell.styles.fontStyle = "bold";
              data.cell.styles.textColor = [15, 23, 42];
            }
          }
          // Last Row: TOTAL
          else if (rowIndex === totalRowIndex) {
            data.cell.styles.fillColor = [241, 245, 249];
            data.cell.styles.fontStyle = "bold";
            if (data.column.index === 0) {
              data.cell.styles.textColor = [15, 23, 42];
            }
            if (data.column.index === 5) {
              data.cell.styles.textColor = [220, 38, 38]; // Red Debit
            }
            if (data.column.index === 6) {
              data.cell.styles.textColor = [22, 163, 74]; // Green Credit
            }
            if (data.column.index === 7) {
              data.cell.styles.textColor = [15, 23, 42]; // Navy Balance
            }
          }
          // Normal Data Rows
          else {
            // Alternating rows
            if (rowIndex % 2 === 0) {
              data.cell.styles.fillColor = [255, 255, 255];
            } else {
              data.cell.styles.fillColor = [248, 250, 252];
            }

            // Type Column Bullet Color
            if (data.column.index === 2) {
              const val = String(data.cell.raw || "");
              if (val.includes("Payment")) {
                data.cell.styles.textColor = [220, 38, 38]; // Red
                data.cell.styles.fontStyle = "bold";
              } else if (val.includes("Receipt")) {
                data.cell.styles.textColor = [22, 163, 74]; // Green
                data.cell.styles.fontStyle = "bold";
              }
            }

            // Debit Column Color
            if (data.column.index === 5 && data.cell.raw !== "-" && data.cell.raw !== "") {
              data.cell.styles.textColor = [220, 38, 38];
              data.cell.styles.fontStyle = "bold";
            }

            // Credit Column Color
            if (data.column.index === 6 && data.cell.raw !== "-" && data.cell.raw !== "") {
              data.cell.styles.textColor = [22, 163, 74];
              data.cell.styles.fontStyle = "bold";
            }

            // Balance Column Bold
            if (data.column.index === 7) {
              data.cell.styles.textColor = [15, 23, 42];
              data.cell.styles.fontStyle = "bold";
            }
          }
        }
      },
      didDrawCell: (data) => {
        // Custom Pill Badge for Status in Data Rows (Column 8)
        if (data.section === "body" && data.column.index === 8 && data.row.index > 0 && data.row.index < totalRowIndex) {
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
              bgColor = [220, 252, 231]; // Emerald 100
              textColor = [21, 128, 61]; // Emerald 700
            } else if (status === "Pending") {
              bgColor = [254, 243, 199]; // Amber 100
              textColor = [180, 83, 9]; // Amber 700
            } else if (status === "Draft") {
              bgColor = [219, 234, 254]; // Blue 100
              textColor = [29, 78, 216]; // Blue 700
            } else if (status === "Cancelled") {
              bgColor = [255, 228, 230]; // Rose 100
              textColor = [190, 18, 60]; // Rose 700
            }

            // Draw Pill
            doc.setFillColor(bgColor[0], bgColor[1], bgColor[2]);
            doc.roundedRect(badgeX, badgeY, badgeW, badgeH, 1.2, 1.2, "F");

            // Draw Text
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

    // --- 4. NOTE BELOW TABLE ---
    const finalY = (doc as any).lastAutoTable.finalY + 4.5;
    if (finalY < 200) {
      doc.setFontSize(7);
      doc.setFont("helvetica", "normal");
      doc.setTextColor(71, 85, 105);
      doc.text(
        `Note: Closing balance includes ₹${pendingReceiptsAmount.toLocaleString("en-IN", { minimumFractionDigits: 2 })} of receipts in Pending status. Balance considering only Posted vouchers: ₹${reconciledClosingBalance.toLocaleString("en-IN", { minimumFractionDigits: 2 })}.`,
        12,
        finalY
      );
    }

    const bankLabel = selectedBankId !== "all" ? (selectedBankProfile?.bank_name.replace(/[^a-zA-Z0-9]/g, '_') || 'Bank') : 'Consolidated';
    const fileName = `Bank_Ledger_${bankLabel}_${format(new Date(), "yyyyMMdd")}.pdf`;
    doc.save(fileName);
    toast.success("Bank Ledger PDF statement downloaded successfully!");
  };

  // 3. Export to CSV (.csv)
  const exportToCSV = () => {
    if (filteredLedgerRows.length === 0) {
      toast.error("No transactions to export");
      return;
    }

    const headers = ["Date", "Voucher No", "Type", "Bank", "Particulars / Party", "Reference", "Cost Centre / Project", "Debit (₹)", "Credit (₹)", "Running Balance (₹)", "Status", "Approved By", "Narration"];
    const rows = filteredLedgerRows.map(r => [
      r.transaction_date,
      r.voucher_no,
      r.voucher_type,
      `"${r.bank_name}"`,
      `"${r.party_name || r.payment_category || ''}"`,
      `"${r.reference_no || ''}"`,
      `"${r.project_name || r.cost_centre_name || ''}"`,
      r.debit || 0,
      r.credit || 0,
      r.running_balance || 0,
      r.status,
      `"${r.approved_by || r.reconciled_by || ''}"`,
      `"${(r.purpose || '').replace(/"/g, '""')}"`
    ]);

    const csvContent = [headers.join(","), ...rows.map(e => e.join(","))].join("\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `Bank_Ledger_${selectedBankId !== "all" ? (selectedBankProfile?.bank_name || 'Bank') : 'Consolidated'}_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    toast.success("Bank Ledger exported to CSV!");
  };

  const handleResetFilters = () => {
    setSelectedBankId("all");
    setTypeFilter("all");
    setStatusFilter("all");
    setDateRange(undefined);
    setSearchTerm("");
    setColFilters(emptyColumnFilterState);
    setCurrentPage(1);
  };

  return (
    <div className="p-4 sm:p-5 w-full space-y-4">
      {/* 1. UNIFIED CARD SECTION: KPIs + FILTERS + ACTION BUTTONS */}
      <div className="bg-card border border-border rounded-xl p-4 sm:p-5 shadow-xs space-y-4">

        {/* KPI Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {/* Live Closing Balance */}
          <Card className="border border-border/80 rounded-lg bg-background/50 shadow-none">
            <CardContent className="p-3.5 flex items-center justify-between">
              <div className="space-y-0.5">
                <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">Live Bank Balance</p>
                <p className="text-xl font-bold font-mono text-foreground">
                  ₹{currentSummary.closingBalance.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                </p>
                <p className="text-[10px] text-muted-foreground">
                  Opening: ₹{currentSummary.totalOpening.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                </p>
              </div>
              <div className="h-9 w-9 rounded-md bg-primary/10 flex items-center justify-center text-primary">
                <Wallet className="h-4 w-4" />
              </div>
            </CardContent>
          </Card>

          {/* Total Receipts (Credit) */}
          <Card className="border border-border/80 rounded-lg bg-background/50 shadow-none">
            <CardContent className="p-3.5 flex items-center justify-between">
              <div className="space-y-0.5">
                <p className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 uppercase tracking-wider flex items-center gap-1">
                  <ArrowDownLeft className="h-3.5 w-3.5" /> Total Receipts (Cr)
                </p>
                <p className="text-xl font-bold font-mono text-emerald-600 dark:text-emerald-400">
                  ₹{currentSummary.totalReceipts.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                </p>
                <p className="text-[10px] text-muted-foreground">Inflows credited to bank</p>
              </div>
              <div className="h-9 w-9 rounded-md bg-emerald-500/10 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
                <ArrowDownLeft className="h-4 w-4" />
              </div>
            </CardContent>
          </Card>

          {/* Total Payments (Debit) */}
          <Card className="border border-border/80 rounded-lg bg-background/50 shadow-none">
            <CardContent className="p-3.5 flex items-center justify-between">
              <div className="space-y-0.5">
                <p className="text-[11px] font-semibold text-rose-600 dark:text-rose-400 uppercase tracking-wider flex items-center gap-1">
                  <ArrowUpRight className="h-3.5 w-3.5" /> Total Payments (Dr)
                </p>
                <p className="text-xl font-bold font-mono text-rose-600 dark:text-rose-400">
                  ₹{currentSummary.totalPayments.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                </p>
                <p className="text-[10px] text-muted-foreground">Outflows debited from bank</p>
              </div>
              <div className="h-9 w-9 rounded-md bg-rose-500/10 flex items-center justify-center text-rose-600 dark:text-rose-400">
                <ArrowUpRight className="h-4 w-4" />
              </div>
            </CardContent>
          </Card>

          {/* Pending Approvals */}
          <Card className="border border-border/80 rounded-lg bg-background/50 shadow-none">
            <CardContent className="p-3.5 flex items-center justify-between">
              <div className="space-y-0.5">
                <p className="text-[11px] font-semibold text-amber-600 dark:text-amber-400 uppercase tracking-wider flex items-center gap-1">
                  <Clock className="h-3.5 w-3.5" /> Pending Approvals
                </p>
                <p className="text-xl font-bold font-mono text-amber-600 dark:text-amber-400">
                  {currentSummary.pendingCount} <span className="text-xs font-normal text-muted-foreground">({currentSummary.pendingAmount > 0 ? `₹${currentSummary.pendingAmount.toLocaleString("en-IN")}` : "None"})</span>
                </p>
                <p className="text-[10px] text-muted-foreground">{currentSummary.reconciledCount} Reconciled Vouchers</p>
              </div>
              <div className="h-9 w-9 rounded-md bg-amber-500/10 flex items-center justify-center text-amber-600 dark:text-amber-400">
                <Clock className="h-4 w-4" />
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
                <ArrowRightLeft className="w-3.5 h-3.5 text-primary" /> Transaction Type:
              </span>
              <Select value={typeFilter} onValueChange={setTypeFilter}>
                <SelectTrigger className="w-full h-8 text-xs bg-background">
                  <SelectValue placeholder="All Types" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all" className="text-xs">All Transaction Types</SelectItem>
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
                  <SelectItem value="Reconciled" className="text-xs">Reconciled Only</SelectItem>
                  <SelectItem value="Pending" className="text-xs">Pending Approval Only</SelectItem>
                  <SelectItem value="Draft" className="text-xs">Draft Only</SelectItem>
                  <SelectItem value="Cancelled" className="text-xs">Cancelled Only</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Row 2: Search, Bank info, Reset filters, and Action Buttons (Download Excel, PDF, Print Statement) */}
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

            {/* Action Buttons: Download Excel, PDF, Print Statement */}
            <div className="flex items-center gap-2 justify-end shrink-0">
              <Button
                size="sm"
                variant="outline"
                onClick={downloadExcelReport}
                className="gap-1.5 h-8 text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 border-emerald-300 dark:border-emerald-800"
              >
                <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" /> Download Excel
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={downloadPdfReport}
                className="gap-1.5 h-8 text-xs font-medium text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 border-rose-300 dark:border-rose-800"
              >
                <FileText className="h-3.5 w-3.5 text-rose-600" /> Download PDF
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setPrintStatementOpen(true)}
                className="gap-1.5 h-8 text-xs font-medium"
              >
                <Printer className="h-3.5 w-3.5 text-primary" /> Print Statement
              </Button>
            </div>
          </div>
        </div>
      </div>

      {/* 2. DYNAMIC TRANSACTIONS LEDGER */}
      <div className="border border-border rounded-lg bg-card overflow-hidden shadow-xs">



        {/* Ledger Table */}
        <div className="overflow-x-auto">
          <Table className="border-collapse">
            <TableHeader className="bg-muted/50 border-b border-border">
              <TableRow className="border-b border-border text-[11px] font-bold uppercase tracking-wider text-black dark:text-zinc-100 whitespace-nowrap">
                <TableHead className="py-2.5 px-3 border-r border-border text-center w-12 text-black dark:text-zinc-100 font-bold whitespace-nowrap">
                  S.NO
                </TableHead>
                <TableHead className="py-2.5 px-3 border-r border-border text-black dark:text-zinc-100 font-bold whitespace-nowrap">
                  <ColumnFilterHeader
                    label="Date"
                    columnKey="transaction_date"
                    data={filteredLedgerRows}
                    accessor={(r: any) => r.transaction_date ? formatDateDMY(r.transaction_date) : ""}
                    state={colFilters}
                    onStateChange={setColFilters}
                    className="text-black dark:text-zinc-100 font-bold whitespace-nowrap"
                  />
                </TableHead>
                <TableHead className="py-2.5 px-3 border-r border-border text-black dark:text-zinc-100 font-bold whitespace-nowrap">
                  <ColumnFilterHeader
                    label="Voucher No"
                    columnKey="voucher_no"
                    data={filteredLedgerRows}
                    accessor={(r: any) => r.voucher_no || ""}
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
                    data={filteredLedgerRows}
                    accessor={(r: any) => `${r.bank_name || ""} ${r.account_number ? maskAccountNumber(r.account_number) : ""}`.trim()}
                    state={colFilters}
                    onStateChange={setColFilters}
                    className="text-black dark:text-zinc-100 font-bold whitespace-nowrap"
                  />
                </TableHead>
                <TableHead className="py-2.5 px-3 border-r border-border text-black dark:text-zinc-100 font-bold whitespace-nowrap">
                  <ColumnFilterHeader
                    label="Particulars / Party / Category"
                    columnKey="party_name"
                    data={filteredLedgerRows}
                    accessor={(r: any) => `${r.party_name || r.payment_category || ""} ${r.purpose || ""}`.trim()}
                    state={colFilters}
                    onStateChange={setColFilters}
                    className="text-black dark:text-zinc-100 font-bold whitespace-nowrap"
                  />
                </TableHead>
                <TableHead className="py-2.5 px-3 border-r border-border text-black dark:text-zinc-100 font-bold whitespace-nowrap">
                  <ColumnFilterHeader
                    label="Reference / Mode"
                    columnKey="reference_no"
                    data={filteredLedgerRows}
                    accessor={(r: any) => `${r.reference_no || ""} ${r.payment_mode || ""}`.trim()}
                    state={colFilters}
                    onStateChange={setColFilters}
                    className="text-black dark:text-zinc-100 font-bold whitespace-nowrap"
                  />
                </TableHead>
                <TableHead className="py-2.5 px-3 border-r border-border text-black dark:text-zinc-100 font-bold whitespace-nowrap">
                  <ColumnFilterHeader
                    label="Debit (₹)"
                    columnKey="debit"
                    state={colFilters}
                    onStateChange={setColFilters}
                    className="text-black dark:text-zinc-100 font-bold whitespace-nowrap"
                  />
                </TableHead>
                <TableHead className="py-2.5 px-3 border-r border-border text-black dark:text-zinc-100 font-bold whitespace-nowrap">
                  <ColumnFilterHeader
                    label="Credit (₹)"
                    columnKey="credit"
                    state={colFilters}
                    onStateChange={setColFilters}
                    className="text-black dark:text-zinc-100 font-bold whitespace-nowrap"
                  />
                </TableHead>
                <TableHead className="py-2.5 px-3 border-r border-border text-black dark:text-zinc-100 font-bold whitespace-nowrap">
                  <ColumnFilterHeader
                    label="Running Balance"
                    columnKey="running_balance"
                    state={colFilters}
                    onStateChange={setColFilters}
                    className="text-black dark:text-zinc-100 font-bold whitespace-nowrap"
                  />
                </TableHead>
                <TableHead className="py-2.5 px-3 border-r border-border text-black dark:text-zinc-100 font-bold whitespace-nowrap">
                  <ColumnFilterHeader
                    label="Status"
                    columnKey="status"
                    data={filteredLedgerRows}
                    accessor={(r: any) => r.status || ""}
                    state={colFilters}
                    onStateChange={setColFilters}
                    className="text-black dark:text-zinc-100 font-bold whitespace-nowrap"
                  />
                </TableHead>
                <TableHead className="py-2.5 px-3 text-right w-28 text-black dark:text-zinc-100 font-bold whitespace-nowrap">
                  Actions
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {vouchersLoading || banksLoading ? (
                <TableRow>
                  <TableCell colSpan={12} className="text-center py-12 text-muted-foreground text-xs">
                    Loading dynamic bank ledger...
                  </TableCell>
                </TableRow>
              ) : paginatedLedgerRows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={12} className="text-center py-16">
                    <div className="max-w-md mx-auto space-y-3">
                      <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center text-primary mx-auto">
                        <BookOpen className="h-5 w-5" />
                      </div>
                      <h3 className="font-semibold text-sm text-foreground">No Bank Ledger Entries Found</h3>
                      <p className="text-xs text-muted-foreground">
                        {allVouchers.length === 0
                          ? "No bank transactions recorded yet. Create Bank Receipts and Bank Payments in Bank Vouchers to dynamically build your Bank Ledger."
                          : "No transactions match your current bank selection and filter criteria."}
                      </p>
                      {allVouchers.length === 0 && (
                        <div className="flex justify-center gap-2 pt-2">
                          <a href="/accounts/bank-vouchers">
                            <Button size="sm" variant="default" className="text-xs gap-1.5 font-semibold">
                              <Plus className="h-3.5 w-3.5" /> Go to Bank Vouchers
                            </Button>
                          </a>
                        </div>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ) : (
                paginatedLedgerRows.map((row, idx) => {
                  const serialNumber = startIndex + idx + 1;
                  return (
                    <TableRow key={row.id} className="hover:bg-muted/10 text-xs border-b border-border">
                      {/* S.No */}
                      <TableCell className="py-2.5 px-3 border-r border-border text-center font-mono text-[11px] text-muted-foreground whitespace-nowrap">
                        {serialNumber}
                      </TableCell>

                      {/* Date */}
                      <TableCell className="py-2.5 px-3 font-mono border-r border-border whitespace-nowrap">
                        {formatDateDMY(row.transaction_date)}
                      </TableCell>

                      {/* Voucher No */}
                      <TableCell className="py-2.5 px-3 font-mono font-bold text-foreground border-r border-border whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setViewVoucher(row)}
                          className="hover:underline text-primary text-left"
                        >
                          {row.voucher_no}
                        </button>
                      </TableCell>

                      {/* Type */}
                      <TableCell className="py-2.5 px-3 text-center border-r border-border whitespace-nowrap">
                        <span className={`inline-flex items-center rounded-md text-[10px] px-2 py-0.5 select-none pointer-events-none transition-none shadow-none font-semibold ${row.voucher_type === "RECEIPT"
                            ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                            : "bg-rose-500/15 text-rose-700 dark:text-rose-400"
                          }`}>
                          {row.voucher_type === "RECEIPT" ? "Receipt" : "Payment"}
                        </span>
                      </TableCell>

                      {/* Bank Account */}
                      <TableCell className="py-2.5 px-3 border-r border-border">
                        <div className="font-medium text-foreground whitespace-nowrap">{row.bank_name}</div>
                        {row.account_number && (
                          <div className="text-[10px] font-mono text-muted-foreground whitespace-nowrap">{maskAccountNumber(row.account_number)}</div>
                        )}
                      </TableCell>

                      {/* Particulars */}
                      <TableCell className="py-2.5 px-3 border-r border-border max-w-xs">
                        <div className="font-semibold text-foreground truncate">{row.party_name}</div>
                        {row.payment_category && (
                          <div className="text-[10px] text-muted-foreground truncate">
                            {row.payment_category} &bull; {row.payment_sub_type}
                          </div>
                        )}
                        {row.project_name && (
                          <div className="text-[10px] text-primary font-medium truncate">
                            Project: {row.project_name}
                          </div>
                        )}
                      </TableCell>

                      {/* Reference */}
                      <TableCell className="py-2.5 px-3 font-mono border-r border-border whitespace-nowrap">
                        <div>{row.reference_no}</div>
                        <div className="text-[10px] text-muted-foreground">{row.payment_mode}</div>
                      </TableCell>

                      {/* Debit (Payment) */}
                      <TableCell className="py-2.5 px-3 text-right font-mono border-r border-border text-rose-600 dark:text-rose-400 font-semibold whitespace-nowrap">
                        {row.debit > 0 ? `₹${row.debit.toLocaleString("en-IN", { minimumFractionDigits: 2 })}` : "—"}
                      </TableCell>

                      {/* Credit (Receipt) */}
                      <TableCell className="py-2.5 px-3 text-right font-mono border-r border-border text-emerald-600 dark:text-emerald-400 font-semibold whitespace-nowrap">
                        {row.credit > 0 ? `₹${row.credit.toLocaleString("en-IN", { minimumFractionDigits: 2 })}` : "—"}
                      </TableCell>

                      {/* Running Balance */}
                      <TableCell className="py-2.5 px-3 text-right font-mono font-bold border-r border-border whitespace-nowrap">
                        {row.status === "Reconciled" || row.status === "Posted" || row.status === "Pending" ? (
                          <span className={row.running_balance >= 0 ? "text-foreground" : "text-rose-600"}>
                            ₹{row.running_balance.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                          </span>
                        ) : (
                          <span className="text-muted-foreground italic text-[11px]">—</span>
                        )}
                      </TableCell>

                      {/* Status */}
                      <TableCell className="py-2.5 px-3 text-center border-r border-border whitespace-nowrap">
                        {renderStatusBadge(row.status)}
                      </TableCell>

                      {/* Actions */}
                      <TableCell className="py-2.5 px-3 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1">
                          {/* View Details */}
                          <Button
                            variant="ghost"
                            size="icon"
                            title="View Voucher Details"
                            onClick={() => setViewVoucher(row)}
                            className="h-7 w-7 text-slate-500 hover:text-primary hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </Button>

                          {/* Print Slip */}
                          <Button
                            variant="ghost"
                            size="icon"
                            title="Print Voucher Slip"
                            onClick={() => setPrintVoucher(row)}
                            className="h-7 w-7 text-slate-500 hover:text-primary"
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
              Showing {displayedLedgerRows.length === 0 ? 0 : startIndex + 1} to{" "}
              {Math.min(startIndex + rowsPerPage, displayedLedgerRows.length)} of {displayedLedgerRows.length} entries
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

      {/* 4. DIALOG: VIEW VOUCHER DETAILS */}
      <Dialog open={!!viewVoucher} onOpenChange={(open) => !open && setViewVoucher(null)}>
        <DialogContent className="max-w-2xl bg-card border-border shadow-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center justify-between text-base font-bold text-foreground border-b border-border pb-2.5">
              <div className="flex items-center gap-2">
                <Landmark className="h-4 w-4 text-primary" />
                <span>Bank Voucher Details &bull; {viewVoucher?.voucher_no}</span>
              </div>
              {viewVoucher && renderStatusBadge(viewVoucher.status)}
            </DialogTitle>
          </DialogHeader>

          {viewVoucher && (
            <div className="space-y-4 text-xs py-2">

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

          <DialogFooter className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
            <div className="flex items-center gap-2">
              {viewVoucher && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    const v = viewVoucher;
                    setViewVoucher(null);
                    setPrintVoucher(v);
                  }}
                  className="gap-1.5 h-9 text-xs"
                >
                  <Printer className="h-3.5 w-3.5" /> Print Slip
                </Button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <Button size="sm" variant="ghost" onClick={() => setViewVoucher(null)} className="h-9 text-xs">
                Close
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 5. DIALOG: PRINT VOUCHER SLIP */}
      <Dialog open={!!printVoucher} onOpenChange={(open) => !open && setPrintVoucher(null)}>
        <DialogContent className="max-w-2xl bg-card border-border shadow-2xl print:p-0">
          <DialogHeader>
            <DialogTitle className="flex items-center justify-between text-base font-bold text-foreground">
              <span>Bank Voucher Slip</span>
              <Button size="sm" onClick={() => window.print()} className="gap-1.5 h-8 text-xs bg-primary text-primary-foreground">
                <Printer className="h-3.5 w-3.5" /> Print
              </Button>
            </DialogTitle>
          </DialogHeader>

          {printVoucher && (
            <div className="p-6 border border-zinc-900 bg-white text-zinc-900 font-sans space-y-4 rounded-sm">
              <div className="border-b-2 border-zinc-900 pb-3 flex justify-between items-start">
                <div>
                  <h2 className="text-lg font-bold tracking-tight">VME PRECAST PRODUCTS</h2>
                  <p className="text-[11px] text-zinc-600">Plot No: 104 & 105, SIDCO Women Industrial Park, Kattur, Thirumullaivoyal, Chennai - 600062</p>
                  <p className="text-[11px] text-zinc-600 font-mono">GSTIN: 33AAECV0001Z1Z5 &bull; PAN: AAECV0001Z</p>
                </div>
                <div className="text-right">
                  <span className="inline-block px-3 py-1 bg-zinc-900 text-white font-mono font-bold text-xs uppercase tracking-wider rounded-xs">
                    {printVoucher.voucher_type === "RECEIPT" ? "BANK RECEIPT VOUCHER" : "BANK PAYMENT VOUCHER"}
                  </span>
                  <div className="mt-1 font-mono font-bold text-sm">{printVoucher.voucher_no}</div>
                  <div className="text-[11px] text-zinc-600">Date: {formatDateDMY(printVoucher.transaction_date)}</div>
                  <div className="mt-0.5 text-[10px] font-semibold uppercase text-emerald-800">
                    Status: {printVoucher.status}
                  </div>
                </div>
              </div>

              <table className="w-full text-xs border-collapse border border-zinc-900">
                <tbody>
                  <tr className="border-b border-zinc-900">
                    <td className="w-1/3 p-2 font-bold bg-zinc-100 border-r border-zinc-900">Bank Account</td>
                    <td className="p-2 font-medium">{printVoucher.bank_name} {printVoucher.account_number ? `(${maskAccountNumber(printVoucher.account_number)})` : ""}</td>
                  </tr>
                  <tr className="border-b border-zinc-900">
                    <td className="p-2 font-bold bg-zinc-100 border-r border-zinc-900">
                      {printVoucher.voucher_type === "RECEIPT" ? "Received From (Party)" : "Paid To (Payee)"}
                    </td>
                    <td className="p-2 font-bold">{printVoucher.party_name}</td>
                  </tr>
                  <tr className="border-b border-zinc-900">
                    <td className="p-2 font-bold bg-zinc-100 border-r border-zinc-900">Mode & Reference No</td>
                    <td className="p-2 font-mono">{printVoucher.payment_mode} &bull; Ref: {printVoucher.reference_no}</td>
                  </tr>
                  {printVoucher.payment_category && (
                    <tr className="border-b border-zinc-900">
                      <td className="p-2 font-bold bg-zinc-100 border-r border-zinc-900">Payment Category & Sub-Type</td>
                      <td className="p-2">{printVoucher.payment_category} &bull; {printVoucher.payment_sub_type}</td>
                    </tr>
                  )}
                  {printVoucher.accounting_ledger_name && (
                    <tr className="border-b border-zinc-900">
                      <td className="p-2 font-bold bg-zinc-100 border-r border-zinc-900">Debit / Credit Ledger</td>
                      <td className="p-2 font-semibold">{printVoucher.accounting_ledger_name}</td>
                    </tr>
                  )}
                  {printVoucher.project_name && (
                    <tr className="border-b border-zinc-900">
                      <td className="p-2 font-bold bg-zinc-100 border-r border-zinc-900">Cost Centre / Project</td>
                      <td className="p-2">{printVoucher.project_name} {printVoucher.cost_centre_name ? `(${printVoucher.cost_centre_name})` : ""}</td>
                    </tr>
                  )}
                  <tr className="border-b border-zinc-900 bg-zinc-50">
                    <td className="p-2 font-bold text-sm border-r border-zinc-900">Voucher Amount</td>
                    <td className="p-2 font-mono font-bold text-base">
                      ₹ {Number(printVoucher.amount).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                    </td>
                  </tr>
                  <tr className="border-b border-zinc-900">
                    <td className="p-2 font-bold bg-zinc-100 border-r border-zinc-900">Amount in Words</td>
                    <td className="p-2 font-medium italic">{numberToWordsIndian(printVoucher.amount)}</td>
                  </tr>
                  <tr>
                    <td className="p-2 font-bold bg-zinc-100 border-r border-zinc-900">Narration / Purpose</td>
                    <td className="p-2">{printVoucher.purpose}</td>
                  </tr>
                </tbody>
              </table>

              <div className="grid grid-cols-3 gap-4 pt-12 text-center text-xs border-t border-zinc-900 mt-8">
                <div>
                  <div className="border-t border-zinc-400 pt-1 font-semibold">Prepared By</div>
                  <div className="text-[10px] text-zinc-500">{printVoucher.created_by || "Accounts Clerk"}</div>
                </div>
                <div>
                  <div className="border-t border-zinc-400 pt-1 font-semibold">Verified / Approved By</div>
                  <div className="text-[10px] text-zinc-500">{printVoucher.approved_by || printVoucher.reconciled_by || "Accounting Head"}</div>
                </div>
                <div>
                  <div className="border-t border-zinc-400 pt-1 font-semibold">Authorized Signatory</div>
                  <div className="text-[10px] text-zinc-500">For VME Precast Products</div>
                </div>
              </div>
            </div>
          )}

          <DialogFooter className="border-t border-border pt-3 print:hidden">
            <Button size="sm" variant="outline" onClick={() => setPrintVoucher(null)} className="h-9 text-xs">
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 6. DIALOG: PRINT BANK STATEMENT / LEDGER */}
      <Dialog open={printStatementOpen} onOpenChange={setPrintStatementOpen}>
        <DialogContent className="max-w-4xl bg-card border-border shadow-2xl print:p-0">
          <DialogHeader>
            <DialogTitle className="flex items-center justify-between text-base font-bold text-foreground">
              <span>Bank Statement / Ledger Report</span>
              <Button size="sm" onClick={() => window.print()} className="gap-1.5 h-8 text-xs bg-primary text-primary-foreground">
                <Printer className="h-3.5 w-3.5" /> Print Statement
              </Button>
            </DialogTitle>
          </DialogHeader>

          <div className="p-6 border border-zinc-900 bg-white text-zinc-900 font-sans space-y-4 rounded-sm">
            <div className="border-b-2 border-zinc-900 pb-3 flex justify-between items-start">
              <div>
                <h2 className="text-xl font-bold tracking-tight">VME PRECAST PRODUCTS PRIVATE LIMITED</h2>
                <p className="text-xs text-zinc-600">Plot No: 104 & 105, SIDCO Women Industrial Park, Kattur, Thirumullaivoyal, Chennai - 600062</p>
                <p className="text-xs text-zinc-600 font-mono">GSTIN: 33AAECV0001Z1Z5 &bull; PAN: AAECV0001Z</p>
              </div>
              <div className="text-right">
                <span className="inline-block px-3 py-1 bg-zinc-900 text-white font-mono font-bold text-xs uppercase tracking-wider rounded-xs">
                  BANK LEDGER STATEMENT
                </span>
                <div className="mt-1 font-semibold text-xs">Generated: {formatDateDMY(new Date().toISOString())}</div>
                {selectedBankProfile && (
                  <div className="text-xs font-mono font-bold text-zinc-800">{selectedBankProfile.bank_name}</div>
                )}
              </div>
            </div>

            {/* Statement Parameters */}
            <div className="grid grid-cols-4 gap-2 text-xs p-2.5 bg-zinc-100 border border-zinc-900">
              <div>
                <span className="text-zinc-500 block text-[10px]">Bank Account:</span>
                <span className="font-bold">{selectedBankProfile ? `${selectedBankProfile.bank_name} (${selectedBankProfile.account_number})` : "All Bank Accounts"}</span>
              </div>
              <div>
                <span className="text-zinc-500 block text-[10px]">Opening Balance:</span>
                <span className="font-bold font-mono">₹ {currentSummary.totalOpening.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</span>
              </div>
              <div>
                <span className="text-zinc-500 block text-[10px]">Net Movement (Receipts - Payments):</span>
                <span className="font-bold font-mono">₹ {(currentSummary.totalReceipts - currentSummary.totalPayments).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</span>
              </div>
              <div>
                <span className="text-zinc-500 block text-[10px]">Closing Live Balance:</span>
                <span className="font-bold font-mono text-sm">₹ {currentSummary.closingBalance.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</span>
              </div>
            </div>

            {/* Table */}
            <table className="w-full text-xs border-collapse border border-zinc-900">
              <thead>
                <tr className="bg-zinc-200 border-b border-zinc-900 text-left text-[11px] font-bold uppercase">
                  <th className="p-2 border-r border-zinc-900">Date</th>
                  <th className="p-2 border-r border-zinc-900">Voucher No</th>
                  <th className="p-2 border-r border-zinc-900">Bank</th>
                  <th className="p-2 border-r border-zinc-900">Particulars / Party</th>
                  <th className="p-2 border-r border-zinc-900">Ref / Mode</th>
                  <th className="p-2 border-r border-zinc-900 text-right">Debit (₹)</th>
                  <th className="p-2 border-r border-zinc-900 text-right">Credit (₹)</th>
                  <th className="p-2 text-right">Balance (₹)</th>
                </tr>
              </thead>
              <tbody>
                {filteredLedgerRows.map(r => (
                  <tr key={r.id} className="border-b border-zinc-300">
                    <td className="p-2 font-mono border-r border-zinc-300">{formatDateDMY(r.transaction_date)}</td>
                    <td className="p-2 font-mono font-bold border-r border-zinc-300">{r.voucher_no}</td>
                    <td className="p-2 border-r border-zinc-300">{r.bank_name}</td>
                    <td className="p-2 border-r border-zinc-300 font-semibold">{r.party_name}</td>
                    <td className="p-2 font-mono border-r border-zinc-300">{r.reference_no}</td>
                    <td className="p-2 text-right font-mono border-r border-zinc-300">{r.debit > 0 ? r.debit.toLocaleString("en-IN", { minimumFractionDigits: 2 }) : "—"}</td>
                    <td className="p-2 text-right font-mono border-r border-zinc-300">{r.credit > 0 ? r.credit.toLocaleString("en-IN", { minimumFractionDigits: 2 }) : "—"}</td>
                    <td className="p-2 text-right font-mono font-bold">{r.running_balance.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="grid grid-cols-2 gap-4 pt-8 text-center text-xs border-t border-zinc-900 mt-6">
              <div>
                <div className="border-t border-zinc-400 pt-1 font-semibold">Prepared & Verified By</div>
                <div className="text-[10px] text-zinc-500">Accounts Department</div>
              </div>
              <div>
                <div className="border-t border-zinc-400 pt-1 font-semibold">Authorized Signatory</div>
                <div className="text-[10px] text-zinc-500">For VME Precast Products Private Limited</div>
              </div>
            </div>
          </div>

          <DialogFooter className="border-t border-border pt-3 print:hidden">
            <Button size="sm" variant="outline" onClick={() => setPrintStatementOpen(false)} className="h-9 text-xs">
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

    </div>
  );
}
