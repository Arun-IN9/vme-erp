import { createFileRoute, useRouterState, useNavigate } from "@tanstack/react-router";
import { useState, useMemo, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  ColumnFilterHeader,
  applyColumnFilters,
  emptyColumnFilterState,
  type ColumnFilterState,
} from "@/components/ui/column-filter";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { 
  Plus, Search, Landmark, Edit3, Trash2, CheckCircle2, XCircle, 
  ArrowUpRight, ArrowDownLeft, Building2, Wallet, RefreshCw, ChevronLeft, ChevronRight, 
  FileSpreadsheet, ArrowLeft, Save, Eye, Printer, Filter, 
  HelpCircle, AlertCircle, FileText, Ban, Check, ArrowRightLeft, 
  BookOpen, ShieldCheck, Clock, RotateCcw, Sparkles
} from "lucide-react";
import { 
  BankAccount, 
  BankVoucher, 
  VoucherType, 
  VoucherStatus, 
  PAYMENT_MODES, 
  PAYMENT_CATEGORY_MAP, 
  LOCAL_BANK_ACCOUNTS_KEY, 
  LOCAL_BANK_VOUCHERS_KEY, 
  generateNextVoucherNo, 
  fetchNextVoucherNoFromDb,
  maskAccountNumber,
  getReconciledClearanceDate,
  sanitizeBankAccountForDb,
  sanitizeBankVoucherForDb
} from "@/lib/bank-voucher-types";
import {
  fetchTaxInvoices,
  fetchBillAllocations,
  saveBillAllocation,
  computeInvoiceOutstanding,
  LOCAL_BILL_ALLOCATIONS_CACHE_KEY,
  type TaxInvoice,
  type BillPaymentAllocation
} from "@/lib/purchase-module-types";
import { saveImprestRecord, type ImprestRecord } from "@/lib/imprest-types";
import { fetchMergedLedgerAccounts, type LedgerAccount } from "@/lib/ledger-accounts";
import { LedgerAccountSelect } from "@/components/LedgerAccountSelect";

export const Route = createFileRoute("/accounts/bank-vouchers")({
  head: () => ({
    meta: [
      { title: "Bank Vouchers · VME Precast ERP" },
      { name: "description", content: "Record Bank Receipts (Credit) and Bank Payments (Debit) with bank balance tracking, approval workflow (Pending to Reconciled), and running bank ledger." }
    ]
  }),
  component: BankVouchersPage,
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

// Render status badge with icon and styling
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
        <span className="inline-flex items-center gap-1 rounded-md text-[10px] px-2 py-0.5 bg-rose-500/15 text-rose-700 dark:text-rose-400 font-normal line-through select-none pointer-events-none transition-none shadow-none">
          <Ban className="h-3 w-3" /> Cancelled
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center rounded-md border border-border text-[10px] px-2 py-0.5 select-none pointer-events-none transition-none shadow-none">
          {status}
        </span>
      );
  }
}

function BankVouchersPage() {
  const queryClient = useQueryClient();
  const searchStr = useRouterState({ select: (s) => s.location.searchStr || "" });
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState<"receipt" | "payment">(() => {
    if (typeof window !== "undefined") {
      const sp = new URLSearchParams(window.location.search);
      const t = sp.get("tab");
      if (t === "payment") return "payment";
    }
    return "receipt";
  });
  const [isFormOpen, setIsFormOpen] = useState(false);

  // Unified table search & filters
  const [searchTerm, setSearchTerm] = useState("");
  const [typeFilter, setTypeFilter] = useState<string>(() => {
    if (typeof window !== "undefined") {
      const sp = new URLSearchParams(window.location.search);
      const t = sp.get("tab");
      if (t === "receipt") return "RECEIPT";
      if (t === "payment") return "PAYMENT";
    }
    return "all";
  });
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [colFilters, setColFilters] = useState<ColumnFilterState>(emptyColumnFilterState);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState<string>("all");

  useEffect(() => {
    if (searchStr.includes("tab=receipt")) {
      setActiveTab("receipt");
      setTypeFilter("RECEIPT");
      setCurrentPage(1);
    } else if (searchStr.includes("tab=payment")) {
      setActiveTab("payment");
      setTypeFilter("PAYMENT");
      setCurrentPage(1);
    }
  }, [searchStr]);

  const handleColFilterChange = (next: ColumnFilterState) => {
    setColFilters(next);
    setCurrentPage(1);
  };

  // View / Print / Cancel Modals
  const [selectedVoucherForView, setSelectedVoucherForView] = useState<BankVoucher | null>(null);
  const [selectedVoucherForPrint, setSelectedVoucherForPrint] = useState<BankVoucher | null>(null);
  const [cancelModalVoucher, setCancelModalVoucher] = useState<BankVoucher | null>(null);
  const [cancellationReason, setCancellationReason] = useState("");

  // Edit States
  const [editingReceiptVoucher, setEditingReceiptVoucher] = useState<BankVoucher | null>(null);
  const [editingPaymentVoucher, setEditingPaymentVoucher] = useState<BankVoucher | null>(null);

  // In-tab search filters for recent tables
  const [receiptListSearch, setReceiptListSearch] = useState("");
  const [paymentListSearch, setPaymentListSearch] = useState("");
  const [receiptColFilters, setReceiptColFilters] = useState<ColumnFilterState>(emptyColumnFilterState);
  const [paymentColFilters, setPaymentColFilters] = useState<ColumnFilterState>(emptyColumnFilterState);

  // ----------------------------------------------------
  // MASTER QUERIES
  // ----------------------------------------------------

  // 1. Bank Accounts Master (strictly Supabase Cloud)
  const { data: bankAccounts = [], refetch: refetchBanks } = useQuery<BankAccount[]>({
    queryKey: ["bank_accounts_master"],
    queryFn: async () => {
      try {
        const { data, error } = await (supabase as any)
          .from("bank_master")
          .select("*")
          .order("created_at", { ascending: false });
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

  // Chart of Accounts ledgers for the non-bank side of each voucher
  const { data: coaLedgers = [] } = useQuery<LedgerAccount[]>({
    queryKey: ["ledger_accounts"],
    queryFn: () => fetchMergedLedgerAccounts(),
    refetchOnMount: "always",
  });
  // Ledger picked on the voucher ("" = use the party's own ledger)
  const [paymentLedgerId, setPaymentLedgerId] = useState<string>("");
  const [receiptLedgerId, setReceiptLedgerId] = useState<string>("");
  // When editing: keep a picked ledger, but not the party's own ledger (that one is automatic)
  const pickedLedgerOf = (v: BankVoucher): string => {
    const led = coaLedgers.find((l) => l.id === v.accounting_ledger_id);
    return led && !led.is_party_ledger ? led.id : "";
  };
  const ledgerNameOf = (id: string) => coaLedgers.find((l) => l.id === id)?.account_name;

  // Only active accounts for voucher selectors
  const activeBankAccounts = useMemo(() => {
    return bankAccounts.filter(b => b.status === "Active");
  }, [bankAccounts]);

  // 2. Bank Vouchers (strictly Supabase Cloud)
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
        const { data, error } = await (supabase as any)
          .from("bank_vouchers")
          .select("*")
          .order("transaction_date", { ascending: false });
        if (error) {
          console.warn("bank_vouchers query error:", error);
          return [];
        }
        const getVoucherSortKey = (vNo?: string) => {
          const m = String(vNo || "").match(/(\d{4})-(\d+)$/);
          if (m) return Number(m[1]) * 1_000_000 + Number(m[2]);
          const tail = String(vNo || "").match(/(\d+)$/);
          return tail ? Number(tail[1]) : 0;
        };
        return (data || []).sort((a: any, b: any) => {
          const seqDiff = getVoucherSortKey(b.voucher_no) - getVoucherSortKey(a.voucher_no);
          if (seqDiff !== 0) return seqDiff;
          const dateDiff = new Date(b.transaction_date).getTime() - new Date(a.transaction_date).getTime();
          if (dateDiff !== 0) return dateDiff;
          return new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime();
        });
      } catch {
        return [];
      }
    }
  });

  // 3. Projects Master
  const { data: dbProjects = [] } = useQuery({
    queryKey: ["db_projects_for_vouchers"],
    queryFn: async () => {
      try {
        const { data } = await (supabase as any).from("project_master").select("*").order("project_name");
        if (data && data.length > 0) return data;
      } catch {}
      return [
        { id: "proj-101", project_name: "VME Precast Yard - Chennai", project_code: "PROJ-101" },
        { id: "proj-102", project_name: "Bangalore Metro Depot", project_code: "PROJ-102" },
        { id: "proj-103", project_name: "Kattupalli Marine Yard", project_code: "PROJ-103" }
      ];
    }
  });

  // 4. Cost Centres Master
  const { data: dbCostCentres = [] } = useQuery({
    queryKey: ["db_cost_centres_for_vouchers"],
    queryFn: async () => {
      try {
        const { data } = await (supabase as any).from("cost_centre_master").select("*").order("cost_centre");
        if (data && data.length > 0) return data;
      } catch {}
      return [
        { id: "cc-gen-01", cost_centre: "General / Corporate Overhead", cost_centre_id: "CC-CORP" },
        { id: "cc-vme-01", cost_centre: "Factory Casting Operations", cost_centre_id: "CC-VME-01" },
        { id: "cc-site-01", cost_centre: "Site Mobilisation & Rigging", cost_centre_id: "CC-SITE-01" }
      ];
    }
  });

  // 5. Subcontractors Master (Only for Labour Payments)
  const { data: dbSubcontractors = [] } = useQuery({
    queryKey: ["db_subcontractors_for_vouchers"],
    queryFn: async () => {
      try {
        const { data } = await (supabase as any).from("subcontractor_master").select("*").order("company_name");
        if (data && data.length > 0) return data;
      } catch {}
      return [
        { id: "sub-001", company_name: "Sri Balaji Constructions", code: "SUB-001", gst: "33AABCS4985J1Z1" },
        { id: "sub-002", company_name: "Kovai Precast Erectors", code: "SUB-002", gst: "33AAACU1234F1Z5" },
        { id: "sub-003", company_name: "Royal Concrete Fabricators", code: "SUB-003", gst: "33AAACT5678G1Z2" }
      ];
    }
  });

  // 5b. Vendors Master (from site_daily_suppliers)
  const { data: dbVendors = [] } = useQuery<any[]>({
    queryKey: ["db_vendors_for_bank_vouchers"],
    queryFn: async () => {
      try {
        const { data, error } = await (supabase as any)
          .from("site_daily_suppliers")
          .select("*")
          .order("name", { ascending: true });
        if (!error && Array.isArray(data) && data.length > 0) return data;
      } catch (err) {
        console.warn("Could not query site_daily_suppliers:", err);
      }
      return [];
    }
  });

  // 5c. Staff List & Bank Details (for Imprest & Staff Reimbursements)
  const { data: dbStaff = [] } = useQuery<any[]>({
    queryKey: ["db_staff_for_bank_vouchers"],
    queryFn: async () => {
      try {
        const { data, error } = await (supabase as any)
          .from("vme_staff")
          .select("*")
          .order("name", { ascending: true });
        if (!error && Array.isArray(data) && data.length > 0) return data;
      } catch (err) {}
      return [];
    }
  });

  const { data: dbStaffBankDetails = [] } = useQuery<any[]>({
    queryKey: ["db_staff_bank_details_for_bank_vouchers"],
    queryFn: async () => {
      try {
        const { data, error } = await (supabase as any)
          .from("employee_bank_details")
          .select("*");
        if (!error && Array.isArray(data) && data.length > 0) return data;
      } catch (err) {}
      return [];
    }
  });

  // 5d. Purchase Invoices & Bill Allocations (for Unpaid Invoices Listing)
  const { data: taxInvoices = [] } = useQuery<TaxInvoice[]>({
    queryKey: ["purchase_tax_invoices_for_vouchers"],
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
    queryFn: () => fetchTaxInvoices()
  });

  const { data: billAllocations = [] } = useQuery<BillPaymentAllocation[]>({
    queryKey: ["purchase_bill_allocations_for_vouchers"],
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
    queryFn: () => fetchBillAllocations()
  });

  const { data: salesInvoices = [] } = useQuery<any[]>({
    queryKey: ["sales_invoices_for_vouchers"],
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("sales_invoices")
        .select("*")
        .order("invoice_date", { ascending: false });
      if (error) return [];
      return data || [];
    },
  });

  // 6. Customers / Clients from Generated Sales Invoices (with Quotation info), Enquiries & Projects
  const { data: dbEnquiryCustomers = [] } = useQuery({
    queryKey: ["db_enquiry_customers_for_vouchers"],
    queryFn: async () => {
      const customerMap = new Map<string, { id: string; name: string; info?: string }>();

      try {
        // 1. Prioritize customers & quotation names from generated Sales Tax Invoices
        const [{ data: invData }, { data: quoteData }] = await Promise.all([
          (supabase as any)
            .from("sales_invoices")
            .select("id, invoice_no, customer_name, quote_id, notes")
            .not("customer_name", "is", null)
            .order("invoice_date", { ascending: false }),
          (supabase as any)
            .from("sales_quotes")
            .select("id, quote_no, customer_name, notes"),
        ]);

        const quoteById = new Map<string, any>();
        (quoteData || []).forEach((q: any) => {
          if (q?.id) quoteById.set(q.id, q);
        });

        (invData || []).forEach((inv: any) => {
          let meta: any = {};
          const rawNotes = inv.notes || "";
          if (typeof rawNotes === "string" && rawNotes.trim().startsWith("{")) {
            try {
              meta = JSON.parse(rawNotes);
            } catch {}
          }
          const resolvedType = String(meta.invoice_type || "").toLowerCase();
          const invNo = String(inv.invoice_no || "").toUpperCase();
          const isProforma =
            resolvedType.includes("proforma") ||
            invNo.startsWith("PI-") ||
            invNo.startsWith("PI/") ||
            invNo.includes("/PI");
          if (isProforma) return;

          const name = (inv.customer_name || "").trim();
          if (!name) return;

          const linkedQuote = quoteById.get(meta.quote_id || inv.quote_id);
          let quoteMeta: any = {};
          if (linkedQuote?.notes && typeof linkedQuote.notes === "string" && linkedQuote.notes.trim().startsWith("{")) {
            try {
              quoteMeta = JSON.parse(linkedQuote.notes);
            } catch {}
          }

          const quoteNo = (meta.quote_no || linkedQuote?.quote_no || "").trim();
          const projectTitle = (meta.project_title || quoteMeta.project_title || "").trim();
          const infoParts: string[] = [];
          if (projectTitle) infoParts.push(projectTitle);
          if (quoteNo) infoParts.push(`Quote: ${quoteNo}`);
          if (infoParts.length === 0 && inv.invoice_no) infoParts.push(`Inv: ${inv.invoice_no}`);

          if (!customerMap.has(name.toLowerCase())) {
            customerMap.set(name.toLowerCase(), {
              id: `inv-${inv.id}`,
              name,
              info: infoParts.join(" · ") || undefined,
            });
          }
        });
      } catch (err) {
        console.warn("Error fetching invoice customers:", err);
      }

      return Array.from(customerMap.values()).sort((a, b) => a.name.localeCompare(b.name));
    }
  });

  // ----------------------------------------------------
  // LIVE BALANCES & SUMMARY KPIS
  // ----------------------------------------------------
  const bankAccountsWithLiveBalances = useMemo(() => {
    return bankAccounts.map(account => {
      const activeVouchers = allVouchers.filter(v => v.bank_account_id === account.id && (v.status === "Reconciled" || v.status === "Pending" || v.status === "Posted"));
      const receipts = activeVouchers.filter(v => v.voucher_type === "RECEIPT").reduce((sum, v) => sum + (Number(v.amount) || 0), 0);
      const payments = activeVouchers.filter(v => v.voucher_type === "PAYMENT").reduce((sum, v) => sum + (Number(v.amount) || 0), 0);
      const balance = Number(account.opening_balance || 0) + receipts - payments;
      return {
        ...account,
        current_balance: balance,
        total_receipts: receipts,
        total_payments: payments,
        active_count: activeVouchers.length
      };
    });
  }, [bankAccounts, allVouchers]);

  // ----------------------------------------------------
  // FORM 1: BANK RECEIPT / CREDIT VOUCHER STATE
  // ----------------------------------------------------
  const [receiptVoucherNo, setReceiptVoucherNo] = useState("");
  const [receiptTxDate, setReceiptTxDate] = useState(() => new Date().toISOString().split("T")[0]);
  const [receiptValueDate, setReceiptValueDate] = useState(() => new Date().toISOString().split("T")[0]);
  const [receiptBankId, setReceiptBankId] = useState("");
  const [receiptPartyId, setReceiptPartyId] = useState("");
  const [receiptPartyName, setReceiptPartyName] = useState("");
  const [receiptInvoiceAmounts, setReceiptInvoiceAmounts] = useState<Record<string, string>>({});
  const [receiptAmount, setReceiptAmount] = useState<number | "">("");
  const [receiptMode, setReceiptMode] = useState<string>("NEFT");
  const [receiptReference, setReceiptReference] = useState("");
  const [receiptCostCentreId, setReceiptCostCentreId] = useState("");
  const [receiptProjectId, setReceiptProjectId] = useState("");
  const [receiptPurpose, setReceiptPurpose] = useState("");

  // Auto-generate next Receipt Voucher No if not editing (wait for allVouchers to load)
  useEffect(() => {
    if (activeTab === "receipt" && !editingReceiptVoucher && !vouchersLoading) {
      const year = receiptTxDate ? new Date(receiptTxDate).getFullYear() : new Date().getFullYear();
      setReceiptVoucherNo(generateNextVoucherNo("RECEIPT", allVouchers, year));
    }
  }, [activeTab, allVouchers, vouchersLoading, editingReceiptVoucher, receiptTxDate]);

  const handleReceiptTxDateChange = (val: string) => {
    setReceiptTxDate(val);
    // Value date must be earlier than or on the transaction date
    if (!receiptValueDate || (val && receiptValueDate > val)) {
      setReceiptValueDate(val);
    }
  };

  const handleReceiptValueDateChange = (val: string) => {
    if (val && receiptTxDate && val > receiptTxDate) {
      toast.error(`Value Date cannot be later than Transaction Date (${formatDateDMY(receiptTxDate)}) - it must be on or earlier than Transaction Date`);
      setReceiptValueDate(receiptTxDate);
      return;
    }
    setReceiptValueDate(val);
  };

  const resetReceiptForm = (savedVoucher?: BankVoucher) => {
    setEditingReceiptVoucher(null);
    const nextList = savedVoucher
      ? [...allVouchers.filter((v) => v.id !== savedVoucher.id), savedVoucher]
      : allVouchers;
    setReceiptVoucherNo(generateNextVoucherNo("RECEIPT", nextList));
    setReceiptTxDate(new Date().toISOString().split("T")[0]);
    setReceiptValueDate(new Date().toISOString().split("T")[0]);
    setReceiptBankId("");
    setReceiptPartyId("");
    setReceiptPartyName("");
    setReceiptInvoiceAmounts({});
    setReceiptAmount("");
    setReceiptMode("NEFT");
    setReceiptReference("");
    setReceiptCostCentreId("");
    setReceiptProjectId("");
    setReceiptPurpose("");
    setReceiptLedgerId("");
  };

  const handleStartEditReceipt = (voucher: BankVoucher) => {
    if (voucher.status === "Reconciled" || voucher.status === "Posted") {
      toast.error("Reconciled vouchers cannot be edited.");
      return;
    }
    setActiveTab("receipt");
    setIsFormOpen(true);
    setEditingReceiptVoucher(voucher);
    setReceiptVoucherNo(voucher.voucher_no);
    setReceiptTxDate(voucher.transaction_date);
    setReceiptValueDate(voucher.valid_date || voucher.transaction_date);
    setReceiptBankId(voucher.bank_account_id);
    setReceiptPartyId(voucher.party_id || "");
    setReceiptPartyName(voucher.party_name || "");
    setReceiptAmount(voucher.amount);
    setReceiptMode(voucher.payment_mode || "NEFT");
    setReceiptReference(voucher.reference_no || "");
    setReceiptCostCentreId(voucher.cost_centre_id || "");
    setReceiptProjectId(voucher.project_id || "");
    setReceiptPurpose(voucher.purpose || "");
    setReceiptLedgerId(pickedLedgerOf(voucher));
    setActiveTab("receipt");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // ----------------------------------------------------
  // FORM 2: BANK PAYMENT / DEBIT VOUCHER STATE
  // ----------------------------------------------------
  const [paymentVoucherNo, setPaymentVoucherNo] = useState("");
  const [paymentTxDate, setPaymentTxDate] = useState(() => new Date().toISOString().split("T")[0]);
  const [paymentValueDate, setPaymentValueDate] = useState(() => new Date().toISOString().split("T")[0]);
  const [paymentBankId, setPaymentBankId] = useState("");
  const [paymentCategory, setPaymentCategory] = useState<string>("");
  const [paymentSubType, setPaymentSubType] = useState<string>("");
  const [paymentPartyId, setPaymentPartyId] = useState("");
  const [paymentPartyName, setPaymentPartyName] = useState("");
  const [paymentInvoiceRef, setPaymentInvoiceRef] = useState("");
  const [paymentInvoiceId, setPaymentInvoiceId] = useState("");
  const [invoicePayAmounts, setInvoicePayAmounts] = useState<Record<string, string>>({});
  const [paidHistoryInvoice, setPaidHistoryInvoice] = useState<any | null>(null);
  const [pendingUrlProject, setPendingUrlProject] = useState<{ id?: string; code?: string; name?: string } | null>(null);
  const [linkedImprestId, setLinkedImprestId] = useState("");
  const [recipientFilterType, setRecipientFilterType] = useState<"all" | "vendor" | "subcontractor" | "staff">("all");
  const [beneficiaryBankName, setBeneficiaryBankName] = useState("");
  const [beneficiaryAccountNo, setBeneficiaryAccountNo] = useState("");
  const [beneficiaryIfsc, setBeneficiaryIfsc] = useState("");
  const [paymentAmount, setPaymentAmount] = useState<number | "">("");
  const [paymentMode, setPaymentMode] = useState<string>("NEFT");
  const [paymentReference, setPaymentReference] = useState("");
  const [paymentCostCentreId, setPaymentCostCentreId] = useState("");
  const [paymentProjectId, setPaymentProjectId] = useState("");
  const [paymentPurpose, setPaymentPurpose] = useState("");

  const handlePaymentTxDateChange = (val: string) => {
    setPaymentTxDate(val);
    // Value date must be earlier than or on the transaction date
    if (!paymentValueDate || (val && paymentValueDate > val)) {
      setPaymentValueDate(val);
    }
    if (!editingPaymentVoucher && val) {
      const year = new Date(val).getFullYear();
      if (!isNaN(year)) {
        setPaymentVoucherNo(generateNextVoucherNo("PAYMENT", allVouchers, year));
      }
    }
  };

  const handlePaymentValueDateChange = (val: string) => {
    if (val && paymentTxDate && val > paymentTxDate) {
      toast.error(`Value Date cannot be later than Transaction Date (${formatDateDMY(paymentTxDate)}) - it must be on or earlier than Transaction Date`);
      setPaymentValueDate(paymentTxDate);
      return;
    }
    setPaymentValueDate(val);
  };

  // Auto-generate next Payment Voucher No if not editing (strictly yearly sequence, wait for allVouchers to load)
  useEffect(() => {
    if (activeTab === "payment" && !editingPaymentVoucher && !vouchersLoading) {
      const year = paymentTxDate ? new Date(paymentTxDate).getFullYear() : new Date().getFullYear();
      setPaymentVoucherNo(generateNextVoucherNo("PAYMENT", allVouchers, year));
    }
  }, [activeTab, allVouchers, vouchersLoading, editingPaymentVoucher, paymentTxDate]);

  // Listen for Deep-Link from Imprest Settlement (?action=settle_imprest)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    const action = sp.get("action");
    if (action === "settle_imprest") {
      setActiveTab("payment");
      setTypeFilter("PAYMENT");
      setIsFormOpen(true);
      
      const staffName = sp.get("staff_name") || "";
      const empCode = sp.get("emp_code") || "";
      const amt = sp.get("amount") || "";
      const imprestId = sp.get("imprest_id") || "";
      const imprestNo = sp.get("imprest_no") || "";
      const projectId = sp.get("project_id") || "";
      const projectCode = sp.get("project_code") || "";
      const projectName = sp.get("project_name") || "";
      const bankName = sp.get("bank_name") || "";
      const accountNo = sp.get("account_no") || "";
      const ifsc = sp.get("ifsc") || "";

      setPaymentPartyName(staffName);
      setPaymentPartyId(empCode || imprestId);
      setPaymentCategory("Staff Payment");
      setPaymentSubType("Imprest Reimbursement");
      if (amt) setPaymentAmount(parseFloat(amt));
      setPaymentInvoiceRef(imprestNo);
      setLinkedImprestId(imprestId);
      
      if (projectId || projectCode || projectName) {
        setPendingUrlProject({ id: projectId, code: projectCode, name: projectName });
      }
      if (projectId && projectId !== "NON_PROJECT") {
        setPaymentProjectId(projectId);
      }
      
      setPaymentPurpose(`Imprest Excess Reimbursement for ${staffName} (${empCode}) - Voucher ${imprestNo}`);
      setBeneficiaryBankName(bankName);
      setBeneficiaryAccountNo(accountNo);
      setBeneficiaryIfsc(ifsc);

      toast.info(`Ready to settle excess reimbursement for ${staffName}!`, {
        description: `Amount ₹${Number(amt).toLocaleString("en-IN")} pre-filled for Imprest ${imprestNo}.`
      });
    }
  }, []);

  // Resolve Project Selection for Deep-Linked Imprest Settlements
  useEffect(() => {
    if (!pendingUrlProject || dbProjects.length === 0) return;
    const match = dbProjects.find((p: any) => 
      (pendingUrlProject.id && (String(p.id) === pendingUrlProject.id || p.project_code === pendingUrlProject.id)) ||
      (pendingUrlProject.code && (p.project_code === pendingUrlProject.code || String(p.id) === pendingUrlProject.code)) ||
      (pendingUrlProject.name && p.project_name && p.project_name.toLowerCase() === pendingUrlProject.name.toLowerCase()) ||
      (pendingUrlProject.name && p.project_name && (p.project_name.toLowerCase().includes(pendingUrlProject.name.toLowerCase()) || pendingUrlProject.name.toLowerCase().includes(p.project_name.toLowerCase())))
    );
    if (match) {
      setPaymentProjectId(String(match.id));
    }
  }, [dbProjects, pendingUrlProject]);

  // Dynamic categories and sub-types initialized from default PAYMENT_CATEGORY_MAP
  const [customCategoryMap, setCustomCategoryMap] = useState<Record<string, string[]>>(() => {
    if (typeof window !== "undefined") {
      try {
        localStorage.removeItem("precast:custom_payment_categories_map");
      } catch {}
    }
    return { ...PAYMENT_CATEGORY_MAP };
  });

  const [addCategoryDialogOpen, setAddCategoryDialogOpen] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState("");
  const [addSubTypeDialogOpen, setAddSubTypeDialogOpen] = useState(false);
  const [newSubTypeName, setNewSubTypeName] = useState("");

  const handleCreateCategory = () => {
    const trimmed = newCategoryName.trim();
    if (!trimmed) {
      toast.error("Please enter a category name");
      return;
    }
    if (customCategoryMap[trimmed]) {
      setPaymentCategory(trimmed);
      setAddCategoryDialogOpen(false);
      setNewCategoryName("");
      toast.info(`Category "${trimmed}" already exists and has been selected`);
      return;
    }
    const updated = { ...customCategoryMap, [trimmed]: ["General " + trimmed] };
    setCustomCategoryMap(updated);
    setPaymentCategory(trimmed);
    setPaymentSubType("General " + trimmed);
    setAddCategoryDialogOpen(false);
    setNewCategoryName("");
    toast.success(`Category "${trimmed}" created and selected!`);
  };

  const handleCreateSubType = () => {
    const trimmed = newSubTypeName.trim();
    if (!trimmed) {
      toast.error("Please enter a sub type name");
      return;
    }
    if (!paymentCategory) {
      toast.error("Please select a Payment Category first");
      return;
    }
    const currentList = customCategoryMap[paymentCategory] || [];
    if (currentList.includes(trimmed)) {
      setPaymentSubType(trimmed);
      setAddSubTypeDialogOpen(false);
      setNewSubTypeName("");
      toast.info(`Sub type "${trimmed}" already exists and has been selected`);
      return;
    }
    const updatedList = [...currentList, trimmed];
    const updatedMap = { ...customCategoryMap, [paymentCategory]: updatedList };
    setCustomCategoryMap(updatedMap);
    setPaymentSubType(trimmed);
    setAddSubTypeDialogOpen(false);
    setNewSubTypeName("");
    toast.success(`Sub type "${trimmed}" added to "${paymentCategory}"!`);
  };

  // Dynamic Sub-Types for Selected Category
  const currentSubTypes = useMemo(() => {
    if (!paymentCategory) return [];
    return customCategoryMap[paymentCategory] || [];
  }, [paymentCategory, customCategoryMap]);

  const handlePaymentCategoryChange = (category: string) => {
    setPaymentCategory(category);
    setPaymentSubType("");
    setPaymentLedgerId("");
  };

  // Who is being paid: vendor / subcontractor / employee get their own ledger automatically
  const paymentPartyType =
    paymentCategory === "Vendor Payment" ? "Vendor"
    : paymentCategory === "Labour Payment" ? "Subcontractor"
    : (paymentCategory === "Staff Payment" || paymentCategory === "Staff Salary") ? "Employee"
    : "Other";
  const paymentHasPartyLedger = paymentPartyType !== "Other" && Boolean(paymentPartyName.trim());

  // Recipient selection handler - auto-classifies category & sub-type
  const handleSelectRecipient = (type: "vendor" | "subcontractor" | "staff", item: any) => {
    setInvoicePayAmounts({});
    setPaymentInvoiceRef("");
    setPaymentInvoiceId("");
    setPaymentAmount("");
    queryClient.invalidateQueries({ queryKey: ["purchase_tax_invoices_for_vouchers"] });
    queryClient.invalidateQueries({ queryKey: ["purchase_bill_allocations_for_vouchers"] });
    if (type === "vendor") {
      const vName = item.name || item.vendor_name || item.company_name || "";
      setPaymentPartyName(vName);
      setPaymentPartyId(item.id || item.vendor_id || "");
      setPaymentCategory("Vendor Payment");
      
      // Attempt to intelligently match sub-type based on vendor master category/materials
      const vCat = String(item.category || item.materials || item.vendor_type || "").toLowerCase();
      const subTypes = customCategoryMap["Vendor Payment"] || [];
      const matched = subTypes.find(st => vCat && st.toLowerCase().includes(vCat));
      setPaymentSubType(matched || "Raw Material Purchase");

      setBeneficiaryBankName(item.bank_name || "");
      setBeneficiaryAccountNo(item.account_number || "");
      setBeneficiaryIfsc(item.ifsc_code || "");
      toast.info(`Selected Vendor: ${vName}. Category auto-filled to "Vendor Payment"!`);
    } else if (type === "subcontractor") {
      const sName = item.company_name || item.name || "";
      setPaymentPartyName(sName);
      setPaymentPartyId(item.id || item.code || "");
      setPaymentCategory("Labour Payment");
      setPaymentSubType("Subcontractor Payment");

      setBeneficiaryBankName(item.bank_name || "");
      setBeneficiaryAccountNo(item.account_number || "");
      setBeneficiaryIfsc(item.ifsc_code || "");
      toast.info(`Selected Subcontractor: ${sName}. Category auto-filled to "Labour Payment"!`);
    } else if (type === "staff") {
      const stName = item.name || "";
      setPaymentPartyName(stName);
      setPaymentPartyId(item.emp_id || item.id || "");
      setPaymentCategory("Staff Payment");
      setPaymentSubType("Staff Reimbursement");

      const bankInfo = dbStaffBankDetails.find((b: any) => 
        (b.emp_code && item.emp_id && String(b.emp_code).toLowerCase() === String(item.emp_id).toLowerCase())
      );
      setBeneficiaryBankName(item.bank_name || bankInfo?.bank_name || "");
      setBeneficiaryAccountNo(item.account_number || item.account_no || bankInfo?.account_number || "");
      setBeneficiaryIfsc(item.ifsc_code || bankInfo?.ifsc_code || "");
      toast.info(`Selected Staff: ${stName}. Category auto-filled to "Staff Payment"!`);
    }
  };

  // Unpaid / Partially Paid Sales Tax Invoices for the Selected Customer (Bank Receipt)
  const customerUnpaidInvoices = useMemo(() => {
    const queryLower = receiptPartyName.trim().toLowerCase();
    if (!queryLower) return [];
    return (salesInvoices || [])
      .filter((inv: any) => {
        const custName = String(inv.customer_name || "").trim().toLowerCase();
        if (!custName || !(custName.includes(queryLower) || queryLower.includes(custName))) {
          return false;
        }
        let metaType = "";
        const rawNotes = inv.notes || "";
        if (typeof rawNotes === "string" && rawNotes.trim().startsWith("{")) {
          try {
            const parsed = JSON.parse(rawNotes);
            metaType = String(parsed?.invoice_type || "");
          } catch {}
        }
        const resolvedType = (metaType || String(inv.invoice_type || "")).toLowerCase();
        const invNo = String(inv.invoice_no || "").toUpperCase();
        const isProforma =
          resolvedType.includes("proforma") ||
          invNo.startsWith("PI-") ||
          invNo.startsWith("PI/") ||
          invNo.includes("/PI");
        return !isProforma;
      })
      .map((inv: any) => {
        const total = Number(inv.total_amount || 0);
        const received = Number(inv.amount_received || 0);
        const balanceDue = Math.max(0, total - received);
        return {
          ...inv,
          totalAmount: total,
          alreadyReceived: received,
          balanceDue,
        };
      })
      .filter((inv: any) => inv.balanceDue > 0);
  }, [salesInvoices, receiptPartyName]);

  const handleReceiptInvoiceAmountChange = (inv: any, rawValue: string) => {
    const invKey = inv.id || inv.invoice_no;
    const maxAllowed = Number(inv.balanceDue) || 0;

    let cleanVal = rawValue;
    if (cleanVal !== "") {
      const parsed = Number(cleanVal);
      if (!isFinite(parsed) || parsed < 0) {
        cleanVal = "";
      } else if (parsed > maxAllowed) {
        cleanVal = String(maxAllowed);
        toast.warning(`Amount for ${inv.invoice_no} cannot exceed Balance Due (₹${maxAllowed.toLocaleString("en-IN", { minimumFractionDigits: 2 })})`);
      }
    }

    const nextAmounts = { ...receiptInvoiceAmounts };
    if (cleanVal === "") {
      delete nextAmounts[invKey];
    } else {
      nextAmounts[invKey] = cleanVal;
    }
    setReceiptInvoiceAmounts(nextAmounts);

    const activeInvoices = customerUnpaidInvoices.filter((i: any) => {
      const k = i.id || i.invoice_no;
      return Number(nextAmounts[k] || 0) > 0;
    });
    const totalSum = customerUnpaidInvoices.reduce((sum: number, i: any) => {
      const k = i.id || i.invoice_no;
      return sum + (Number(nextAmounts[k]) || 0);
    }, 0);

    setReceiptAmount(totalSum > 0 ? Number(totalSum.toFixed(2)) : "");

    const invoiceRefs = activeInvoices.map((i: any) => i.invoice_no).filter(Boolean).join(", ");
    if (activeInvoices.length > 0) {
      if (!receiptPurpose || receiptPurpose.startsWith("Receipt against Invoice")) {
        setReceiptPurpose(
          `Receipt against Invoice${activeInvoices.length > 1 ? "s" : ""} ${invoiceRefs}`
        );
      }
    } else if (receiptPurpose.startsWith("Receipt against Invoice")) {
      setReceiptPurpose("");
    }
  };

  // Unpaid Invoices for the Selected Vendor
  const vendorUnpaidInvoices = useMemo(() => {
    if (!paymentPartyName.trim()) return [];
    const queryLower = paymentPartyName.trim().toLowerCase();

    return taxInvoices
      .filter((inv) => {
        const invVendorName = (inv.vendor_name || "").toLowerCase();
        const matchName = invVendorName.includes(queryLower) || queryLower.includes(invVendorName);
        const matchId = paymentPartyId && inv.vendor_id === paymentPartyId;
        return matchName || matchId;
      })
      .map((inv) => {
        const { originalAmount, amountPaid, outstandingBalance, paymentStatus } = computeInvoiceOutstanding(
          inv,
          billAllocations,
          []
        );
        return {
          ...inv,
          originalAmount,
          amountPaid,
          outstandingBalance,
          paymentStatus,
        };
      })
      .filter((inv) => inv.outstandingBalance > 0);
  }, [taxInvoices, billAllocations, paymentPartyName, paymentPartyId]);

  // Writable Amount Column Handler & Auto-Sum into Amount (₹)
  const handleInvoicePayAmountChange = (inv: any, rawValue: string) => {
    const invKey = inv.id || inv.invoice_number;
    const maxAllowed = Number(inv.outstandingBalance) || 0;

    let cleanVal = rawValue;
    if (cleanVal !== "") {
      const parsed = Number(cleanVal);
      if (!isFinite(parsed) || parsed < 0) {
        cleanVal = "";
      } else if (parsed > maxAllowed) {
        cleanVal = String(maxAllowed);
        toast.warning(`Amount for ${inv.invoice_number} cannot exceed Unpaid Balance (₹${maxAllowed.toLocaleString("en-IN", { minimumFractionDigits: 2 })})`);
      }
    }

    const nextAmounts = { ...invoicePayAmounts };
    if (cleanVal === "") {
      delete nextAmounts[invKey];
    } else {
      nextAmounts[invKey] = cleanVal;
    }
    setInvoicePayAmounts(nextAmounts);

    const activeInvoices = vendorUnpaidInvoices.filter((i) => {
      const k = i.id || i.invoice_number;
      return Number(nextAmounts[k] || 0) > 0;
    });
    const totalSum = vendorUnpaidInvoices.reduce((sum, i) => {
      const k = i.id || i.invoice_number;
      return sum + (Number(nextAmounts[k]) || 0);
    }, 0);
    const invoiceRefs = activeInvoices.map((i) => i.invoice_number).filter(Boolean).join(", ");

    setPaymentAmount(totalSum > 0 ? Number(totalSum.toFixed(2)) : "");
    setPaymentInvoiceRef(invoiceRefs);
    setPaymentInvoiceId(activeInvoices.length === 1 ? (activeInvoices[0]?.id || "") : "");

    if (activeInvoices.length > 0) {
      if (!paymentPurpose || paymentPurpose.startsWith("Payment against Invoice")) {
        setPaymentPurpose(
          `Payment against Invoice${activeInvoices.length > 1 ? "s" : ""} ${invoiceRefs}`
        );
      }
    } else if (paymentPurpose.startsWith("Payment against Invoice")) {
      setPaymentPurpose("");
    }
  };

  const resetPaymentForm = (savedVoucher?: BankVoucher) => {
    setEditingPaymentVoucher(null);
    const year = new Date().getFullYear();
    const nextList = savedVoucher
      ? [...allVouchers.filter((v) => v.id !== savedVoucher.id), savedVoucher]
      : allVouchers;
    setPaymentVoucherNo(generateNextVoucherNo("PAYMENT", nextList, year));
    setPaymentTxDate(new Date().toISOString().split("T")[0]);
    setPaymentValueDate(new Date().toISOString().split("T")[0]);
    setPaymentBankId("");
    setPaymentCategory("");
    setPaymentSubType("");
    setPaymentPartyId("");
    setPaymentPartyName("");
    setPaymentInvoiceRef("");
    setPaymentInvoiceId("");
    setInvoicePayAmounts({});
    setLinkedImprestId("");
    setBeneficiaryBankName("");
    setBeneficiaryAccountNo("");
    setBeneficiaryIfsc("");
    setPaymentAmount("");
    setPaymentMode("NEFT");
    setPaymentReference("");
    setPaymentCostCentreId("");
    setPaymentProjectId("");
    setPaymentPurpose("");
    setPaymentLedgerId("");
  };

  const handleStartEditPayment = (voucher: BankVoucher) => {
    if (voucher.status === "Reconciled" || voucher.status === "Posted") {
      toast.error("Reconciled vouchers cannot be edited.");
      return;
    }
    setActiveTab("payment");
    setIsFormOpen(true);
    setEditingPaymentVoucher(voucher);
    setPaymentVoucherNo(voucher.voucher_no);
    setPaymentTxDate(voucher.transaction_date);
    setPaymentValueDate(voucher.valid_date || voucher.transaction_date);
    setPaymentBankId(voucher.bank_account_id);
    setPaymentCategory(voucher.payment_category || "");
    setPaymentSubType(voucher.payment_sub_type || "");
    setPaymentLedgerId(pickedLedgerOf(voucher));
    setPaymentPartyId(voucher.party_id || "");
    setPaymentPartyName(voucher.party_name || "");
    setPaymentInvoiceRef(voucher.invoice_reference || "");
    setPaymentInvoiceId(voucher.invoice_id || "");
    if (voucher.invoice_id) {
      setInvoicePayAmounts({ [voucher.invoice_id]: String(voucher.amount || "") });
    } else {
      setInvoicePayAmounts({});
    }
    setPaymentAmount(voucher.amount);
    setPaymentMode(voucher.payment_mode || "NEFT");
    setPaymentReference(voucher.reference_no || "");
    setPaymentCostCentreId(voucher.cost_centre_id || "");
    setPaymentProjectId(voucher.project_id || "");
    setPaymentPurpose(voucher.purpose || "");
    setActiveTab("payment");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const getReferencePlaceholder = (mode: string) => {
    switch (mode) {
      case "NEFT":
      case "RTGS":
        return "Enter UTR Number (e.g. UTR123456789)";
      case "UPI":
        return "Enter UPI Transaction ID / Ref No";
      case "Cheque":
        return "Enter 6-Digit Cheque Number";
      case "Demand Draft":
        return "Enter DD Number & Issuing Bank";
      case "Bank Transfer":
      case "IMPS":
        return "Enter Transfer Reference / RRN";
      case "Card":
        return "Enter Card Tx Auth Code / Last 4 Digits";
      case "Cash Deposit":
        return "Enter Cash Deposit Slip / Challan No";
      default:
        return "Enter Bank Transaction / Reference Number";
    }
  };

  // ----------------------------------------------------
  // PERSIST & UPDATE VOUCHER HELPER
  // ----------------------------------------------------
  const persistVoucher = async (voucher: BankVoucher) => {
    const cleanDbVoucher = sanitizeBankVoucherForDb(voucher);

    // Save strictly to Supabase Cloud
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

  // ----------------------------------------------------
  // SAVE / UPDATE VOUCHER HANDLER
  // ----------------------------------------------------
  const handleSaveVoucher = async (voucherType: VoucherType, targetStatus: VoucherStatus) => {
    if (voucherType === "RECEIPT") {
      if (receiptValueDate && receiptTxDate && receiptValueDate > receiptTxDate) {
        toast.error(`Value Date (${formatDateDMY(receiptValueDate)}) cannot be later than Transaction Date (${formatDateDMY(receiptTxDate)}) - it must be on or earlier than Transaction Date`);
        return;
      }
      if (!receiptBankId) {
        toast.error("Please select the receiving Bank Account");
        return;
      }
      if (!receiptPartyName.trim()) {
        toast.error("Please specify 'Received From' party/customer");
        return;
      }
      // Credit side: the ledger picked, otherwise the customer's own ledger (created automatically)
      if (!receiptAmount || Number(receiptAmount) <= 0) {
        toast.error("Please enter a valid amount greater than 0");
        return;
      }
      if (!receiptPurpose.trim()) {
        toast.error("Please enter Purpose / Description for the receipt");
        return;
      }

      const selectedBank = bankAccounts.find(b => b.id === receiptBankId);
      const selectedProject = dbProjects.find((p: any) => p.id === receiptProjectId);
      const selectedCC = dbCostCentres.find((c: any) => c.id === receiptCostCentreId);

      const isEditing = Boolean(editingReceiptVoucher);
      const voucherId = editingReceiptVoucher?.id || `br-${Date.now()}`;
      const rxYear = receiptTxDate ? new Date(receiptTxDate).getFullYear() : new Date().getFullYear();
      const finalVoucherNo = editingReceiptVoucher?.voucher_no
        || await fetchNextVoucherNoFromDb("RECEIPT", allVouchers, rxYear);

      const activeReceiptInvoices = customerUnpaidInvoices.filter((inv: any) => {
        const k = inv.id || inv.invoice_no;
        return Number(receiptInvoiceAmounts[k] || 0) > 0;
      });
      const receiptInvoiceRefStr = activeReceiptInvoices
        .map((inv: any) => {
          const k = inv.id || inv.invoice_no;
          const amt = Number(receiptInvoiceAmounts[k] || 0);
          return `${inv.invoice_no} (₹${amt})`;
        })
        .join(", ");

      const voucherPayload: BankVoucher = {
        id: voucherId,
        voucher_no: finalVoucherNo,
        voucher_type: "RECEIPT",
        transaction_date: receiptTxDate,
        valid_date: receiptValueDate || receiptTxDate,
        bank_account_id: receiptBankId,
        bank_name: selectedBank?.bank_name || "Company Bank",
        account_number: selectedBank?.account_number,
        party_id: receiptPartyId || undefined,
        party_name: receiptPartyName.trim(),
        party_type: "Customer",
        invoice_id: activeReceiptInvoices.length === 1 ? activeReceiptInvoices[0].id : undefined,
        invoice_reference: receiptInvoiceRefStr || undefined,
        amount: Number(receiptAmount),
        payment_mode: receiptMode,
        reference_no: receiptReference.trim() || "N/A",
        cost_centre_id: receiptCostCentreId && receiptCostCentreId !== "none" ? receiptCostCentreId : undefined,
        cost_centre_name: selectedCC?.cost_centre || undefined,
        project_id: receiptProjectId && receiptProjectId !== "none" ? receiptProjectId : undefined,
        project_name: selectedProject?.project_name || undefined,
        purpose: receiptPurpose.trim(),
        // Picked ledger; when empty the database uses the customer's own ledger
        accounting_ledger_id: receiptLedgerId || undefined,
        accounting_ledger_name: receiptLedgerId ? ledgerNameOf(receiptLedgerId) : undefined,
        status: isEditing ? (editingReceiptVoucher?.status || targetStatus) : targetStatus,
        reconciliation_status: targetStatus === "Reconciled" ? "Reconciled" : (isEditing ? editingReceiptVoucher?.reconciliation_status || "Unreconciled" : "Unreconciled"),
        reconciled_by: targetStatus === "Reconciled" ? "Accounting Head" : (isEditing ? editingReceiptVoucher?.reconciled_by : undefined),
        reconciled_date: targetStatus === "Reconciled" ? new Date().toISOString() : (isEditing ? editingReceiptVoucher?.reconciled_date : undefined),
        approved_by: targetStatus === "Reconciled" ? "Accounting Head" : (isEditing ? editingReceiptVoucher?.approved_by : undefined),
        approved_at: targetStatus === "Reconciled" ? new Date().toISOString() : (isEditing ? editingReceiptVoucher?.approved_at : undefined),
        created_by: editingReceiptVoucher?.created_by || "Accounts User",
        created_at: editingReceiptVoucher?.created_at || new Date().toISOString(),
        updated_by: isEditing ? "Accounts User" : undefined,
        updated_at: isEditing ? new Date().toISOString() : undefined,
      };

      await persistVoucher(voucherPayload);

      // Update Sales Invoices amount_received & payment_status when receipt amounts were entered
      if (activeReceiptInvoices.length > 0) {
        try {
          for (const inv of activeReceiptInvoices) {
            const k = inv.id || inv.invoice_no;
            const addAmt = Number(receiptInvoiceAmounts[k] || 0);
            if (addAmt <= 0) continue;
            const totalAmt = Number(inv.total_amount || 0);
            const newReceived = Math.min(totalAmt, Number(inv.amount_received || 0) + addAmt);
            const newStatus = newReceived <= 0 ? "Unpaid" : (newReceived >= totalAmt ? "Paid" : "Partially Paid");
            await (supabase as any)
              .from("sales_invoices")
              .update({
                amount_received: newReceived,
                payment_status: newStatus,
                paid_on: newStatus === "Paid" ? receiptTxDate : (inv.paid_on || null),
              })
              .eq("id", inv.id);
          }
          queryClient.invalidateQueries({ queryKey: ["sales_invoices"] });
          queryClient.invalidateQueries({ queryKey: ["sales_invoices_for_vouchers"] });
        } catch (err) {
          console.warn("Sales invoice update note:", err);
        }
      }
      
      if (isEditing) {
        toast.success(`Bank Receipt ${voucherPayload.voucher_no} Updated Successfully!`);
      } else if (targetStatus === "Reconciled") {
        toast.success(`Bank Receipt ${voucherPayload.voucher_no} Saved Successfully!`);
      } else if (targetStatus === "Pending") {
        toast.success(`Bank Receipt ${voucherPayload.voucher_no} Submitted (Pending Approval)!`);
      } else {
        toast.success(`Bank Receipt ${voucherPayload.voucher_no} Saved as Draft.`);
      }

      resetReceiptForm(voucherPayload);
      setActiveTab("receipt");

    } else {
      // Bank Payment
      if (!paymentTxDate) {
        toast.error("Please select Transaction Date");
        return;
      }
      if (!paymentValueDate) {
        toast.error("Please select Value Date");
        return;
      }
      if (paymentValueDate > paymentTxDate) {
        toast.error(`Value Date (${formatDateDMY(paymentValueDate)}) cannot be later than Transaction Date (${formatDateDMY(paymentTxDate)}) - it must be on or earlier than Transaction Date`);
        return;
      }
      if (!paymentBankId) {
        toast.error("Please select the paying Bank Account");
        return;
      }
      if (!paymentPartyName.trim()) {
        toast.error("Please specify 'Paid To' vendor/party/employee");
        return;
      }
      if (!paymentCategory) {
        toast.error("Please select Payment Category");
        return;
      }
      if (!paymentSubType) {
        toast.error("Please select Payment Sub Type");
        return;
      }
      if (!paymentLedgerId && !paymentHasPartyLedger) {
        toast.error("Please select the Debit Ledger (the expense or account this payment is for)");
        return;
      }
      if (!paymentAmount || Number(paymentAmount) <= 0) {
        toast.error("Please enter a valid amount greater than 0");
        return;
      }
      if (!paymentMode) {
        toast.error("Please select Payment Mode");
        return;
      }
      if (!paymentReference.trim()) {
        toast.error("Please enter Reference / UTR / Cheque No");
        return;
      }

      const selectedBank = bankAccounts.find(b => b.id === paymentBankId);
      const selectedProject = dbProjects.find((p: any) => p.id === paymentProjectId);
      const selectedCC = dbCostCentres.find((c: any) => c.id === paymentCostCentreId);

      const isEditing = Boolean(editingPaymentVoucher);
      const voucherId = editingPaymentVoucher?.id || `bp-${Date.now()}`;
      const payTxYear = paymentTxDate ? new Date(paymentTxDate).getFullYear() : new Date().getFullYear();
      const finalVoucherNo = editingPaymentVoucher?.voucher_no
        || await fetchNextVoucherNoFromDb("PAYMENT", allVouchers, payTxYear);

      const finalNarration = paymentPurpose.trim() || 
        `${paymentCategory || "Bank Payment"} to ${paymentPartyName.trim() || "Payee"}${paymentInvoiceRef ? ` (Ref: ${paymentInvoiceRef})` : ""}`;

      const voucherPayload: BankVoucher = {
        id: voucherId,
        voucher_no: finalVoucherNo,
        voucher_type: "PAYMENT",
        transaction_date: paymentTxDate,
        valid_date: paymentValueDate || paymentTxDate,
        bank_account_id: paymentBankId,
        bank_name: selectedBank?.bank_name || "Company Bank",
        account_number: selectedBank?.account_number,
        party_id: paymentPartyId || undefined,
        party_name: paymentPartyName.trim(),
        party_type: paymentPartyType,
        amount: Number(paymentAmount),
        payment_mode: paymentMode,
        reference_no: paymentReference.trim() || "N/A",
        cost_centre_id: paymentCostCentreId && paymentCostCentreId !== "none" ? paymentCostCentreId : undefined,
        cost_centre_name: selectedCC?.cost_centre || undefined,
        project_id: paymentProjectId && paymentProjectId !== "none" ? paymentProjectId : undefined,
        project_name: selectedProject?.project_name || undefined,
        payment_category: paymentCategory,
        payment_sub_type: paymentSubType,
        invoice_id: paymentInvoiceId || undefined,
        invoice_reference: paymentInvoiceRef.trim() || undefined,
        purpose: finalNarration,
        // Picked ledger; when empty the database uses the party's own ledger
        accounting_ledger_id: paymentLedgerId || undefined,
        accounting_ledger_name: paymentLedgerId ? ledgerNameOf(paymentLedgerId) : undefined,
        status: isEditing ? (editingPaymentVoucher?.status || targetStatus) : targetStatus,
        reconciliation_status: targetStatus === "Reconciled" ? "Reconciled" : (isEditing ? editingPaymentVoucher?.reconciliation_status || "Unreconciled" : "Unreconciled"),
        reconciled_by: targetStatus === "Reconciled" ? "Accounting Head" : (isEditing ? editingPaymentVoucher?.reconciled_by : undefined),
        reconciled_date: targetStatus === "Reconciled" ? new Date().toISOString() : (isEditing ? editingPaymentVoucher?.reconciled_date : undefined),
        approved_by: targetStatus === "Reconciled" ? "Accounting Head" : (isEditing ? editingPaymentVoucher?.approved_by : undefined),
        approved_at: targetStatus === "Reconciled" ? new Date().toISOString() : (isEditing ? editingPaymentVoucher?.approved_at : undefined),
        created_by: editingPaymentVoucher?.created_by || "Accounts User",
        created_at: editingPaymentVoucher?.created_at || new Date().toISOString(),
        updated_by: isEditing ? "Accounts User" : undefined,
        updated_at: isEditing ? new Date().toISOString() : undefined,
      };

      await persistVoucher(voucherPayload);

      // 1. If paying against unpaid purchase invoices, record allocation for each invoice with an entered amount
      const enteredInvoiceKeys = Object.keys(invoicePayAmounts).filter(
        (k) => Number(invoicePayAmounts[k] || 0) > 0
      );
      if (paymentInvoiceRef || paymentInvoiceId || enteredInvoiceKeys.length > 0) {
        try {
          const refTokens = (paymentInvoiceRef || "").split(",").map(s => s.trim().toLowerCase()).filter(Boolean);
          const targetInvoices = taxInvoices.filter(i => {
            const invKey = i.id || i.invoice_number;
            if (enteredInvoiceKeys.length > 0) {
              return enteredInvoiceKeys.includes(invKey) || enteredInvoiceKeys.includes(i.id) || enteredInvoiceKeys.includes(i.invoice_number);
            }
            return (
              (paymentInvoiceId && i.id === paymentInvoiceId) ||
              (i.invoice_number && refTokens.includes(i.invoice_number.toLowerCase()))
            );
          });

          if (targetInvoices.length > 0) {
            for (const inv of targetInvoices) {
              const invKey = inv.id || inv.invoice_number;
              const enteredAmt = Number(invoicePayAmounts[invKey] ?? invoicePayAmounts[inv.id] ?? invoicePayAmounts[inv.invoice_number] ?? 0);
              const { outstandingBalance } = computeInvoiceOutstanding(inv, billAllocations, []);
              const allocAmt = enteredAmt > 0
                ? enteredAmt
                : (outstandingBalance > 0 ? Math.min(outstandingBalance, Number(paymentAmount) || outstandingBalance) : inv.total_invoice_value);
              await saveBillAllocation({
                id: `alloc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                invoice_id: inv.id,
                invoice_number: inv.invoice_number,
                vendor_id: inv.vendor_id || paymentPartyId || undefined,
                vendor_name: inv.vendor_name || paymentPartyName,
                payment_voucher_id: voucherPayload.id,
                payment_voucher_no: voucherPayload.voucher_no,
                allocated_amount: Number(allocAmt),
                allocation_date: paymentTxDate,
                created_at: new Date().toISOString(),
              });
            }
            queryClient.invalidateQueries({ queryKey: ["purchase_bill_allocations_for_vouchers"] });
            queryClient.invalidateQueries({ queryKey: ["purchase_tax_invoices_for_vouchers"] });
          }
        } catch (err) {
          console.warn("Bill allocation note:", err);
        }
      }

      // 2. If settling an Imprest Excess Reimbursement, update the Imprest record to clear the negative balance
      if (linkedImprestId) {
        try {
          let targetRec: ImprestRecord | null = null;
          const { data: dbImp } = await (supabase as any)
            .from("accounts_imprest")
            .select("*")
            .eq("id", linkedImprestId)
            .maybeSingle();

          if (dbImp) {
            let bills = [];
            if (dbImp.attachment_name) {
              try {
                const p = JSON.parse(dbImp.attachment_name);
                bills = p?.bills || [];
              } catch {}
            }
            targetRec = { ...dbImp, expense_bills: bills };
          }



          if (targetRec) {
            const currentAmt = Number(targetRec.amount || 0);
            const reimbursedAmt = Number(paymentAmount);
            const updatedRemarks = `${targetRec.remarks ? targetRec.remarks + " | " : ""}Reimbursed excess ₹${reimbursedAmt.toLocaleString("en-IN")} via Bank Payment ${voucherPayload.voucher_no}`;
            
            const updatedRec: ImprestRecord = {
              ...targetRec,
              amount: currentAmt + reimbursedAmt,
              status: "Settled",
              settled_date: paymentTxDate,
              remarks: updatedRemarks,
            };

            await saveImprestRecord(updatedRec);
            queryClient.invalidateQueries({ queryKey: ["accounts_imprest_all"] });
            toast.success(`Imprest voucher ${targetRec.imprest_no} excess settled & balanced to ₹0.00!`);
          }
        } catch (err) {
          console.warn("Auto-settle imprest error:", err);
        }
      }

      if (isEditing) {
        toast.success(`Bank Payment ${voucherPayload.voucher_no} Updated Successfully!`);
      } else if (targetStatus === "Reconciled") {
        toast.success(`Bank Payment ${voucherPayload.voucher_no} Saved Successfully!`);
      } else if (targetStatus === "Pending") {
        toast.success(`Bank Payment ${voucherPayload.voucher_no} Submitted (Pending Approval)!`);
      } else {
        toast.success(`Bank Payment ${voucherPayload.voucher_no} Saved as Draft.`);
      }

      resetPaymentForm(voucherPayload);
      setActiveTab("payment");
    }
  };


  // Cancel Voucher
  const handleConfirmCancel = async () => {
    if (!cancelModalVoucher) return;
    if (!cancellationReason.trim()) {
      toast.error("Please enter the reason for cancellation");
      return;
    }

    const updated: BankVoucher = {
      ...cancelModalVoucher,
      status: "Cancelled",
      cancelled_at: new Date().toISOString(),
      cancelled_by: "Accounting Head",
      cancellation_reason: cancellationReason.trim()
    };

    await persistVoucher(updated);

    // Revert any purchase invoice bill allocations linked to this cancelled payment voucher
    if (cancelModalVoucher.voucher_type === "PAYMENT") {
      try {
        const orFilters = [
          cancelModalVoucher.id ? `payment_voucher_id.eq.${cancelModalVoucher.id}` : "",
          cancelModalVoucher.voucher_no ? `payment_voucher_no.eq.${cancelModalVoucher.voucher_no}` : "",
        ].filter(Boolean).join(",");

        if (orFilters) {
          const { error: delAllocErr } = await (supabase as any)
            .from("purchase_bill_allocations")
            .delete()
            .or(orFilters);
          if (delAllocErr) {
            console.warn("Failed to delete bill allocations on voucher cancel:", delAllocErr);
          }
        }
        try {
          localStorage.removeItem(LOCAL_BILL_ALLOCATIONS_CACHE_KEY);
        } catch {}
        queryClient.invalidateQueries({ queryKey: ["purchase_bill_allocations_for_vouchers"] });
        queryClient.invalidateQueries({ queryKey: ["purchase_tax_invoices_for_vouchers"] });
        queryClient.invalidateQueries({ queryKey: ["purchase_bill_allocations"] });
        queryClient.invalidateQueries({ queryKey: ["purchase_tax_invoices"] });
      } catch (err) {
        console.warn("Error reverting invoice allocations on cancel:", err);
      }
    }

    // Revert linked Sales Invoices when cancelling a Bank Receipt voucher
    if (cancelModalVoucher.voucher_type === "RECEIPT" && (cancelModalVoucher.invoice_reference || cancelModalVoucher.invoice_id)) {
      try {
        const parsedAllocs: Array<{ invoiceNo: string; amount: number }> = [];
        if (cancelModalVoucher.invoice_reference) {
          const regex = /([^,]+?)\s*\(₹([\d.,]+)\)/g;
          let match: RegExpExecArray | null;
          while ((match = regex.exec(cancelModalVoucher.invoice_reference)) !== null) {
            const invNo = match[1].trim();
            const amt = Number(match[2].replace(/,/g, ""));
            if (invNo && isFinite(amt) && amt > 0) {
              parsedAllocs.push({ invoiceNo: invNo, amount: amt });
            }
          }
        }

        if (parsedAllocs.length > 0) {
          for (const alloc of parsedAllocs) {
            const inv = (salesInvoices || []).find((s: any) => s.invoice_no === alloc.invoiceNo);
            if (!inv) continue;
            const totalAmt = Number(inv.total_amount || 0);
            const revertedReceived = Math.max(0, Number(inv.amount_received || 0) - alloc.amount);
            const revertedStatus = revertedReceived <= 0 ? "Unpaid" : (revertedReceived >= totalAmt ? "Paid" : "Partially Paid");
            await (supabase as any)
              .from("sales_invoices")
              .update({
                amount_received: revertedReceived,
                payment_status: revertedStatus,
                paid_on: revertedStatus === "Paid" ? inv.paid_on : null,
              })
              .eq("id", inv.id);
          }
        } else if (cancelModalVoucher.invoice_id) {
          const inv = (salesInvoices || []).find((s: any) => s.id === cancelModalVoucher.invoice_id);
          if (inv) {
            const totalAmt = Number(inv.total_amount || 0);
            const revertedReceived = Math.max(0, Number(inv.amount_received || 0) - Number(cancelModalVoucher.amount || 0));
            const revertedStatus = revertedReceived <= 0 ? "Unpaid" : (revertedReceived >= totalAmt ? "Paid" : "Partially Paid");
            await (supabase as any)
              .from("sales_invoices")
              .update({
                amount_received: revertedReceived,
                payment_status: revertedStatus,
                paid_on: revertedStatus === "Paid" ? inv.paid_on : null,
              })
              .eq("id", inv.id);
          }
        }
        queryClient.invalidateQueries({ queryKey: ["sales_invoices"] });
        queryClient.invalidateQueries({ queryKey: ["sales_invoices_for_vouchers"] });
      } catch (err) {
        console.warn("Error reverting sales invoices on receipt cancel:", err);
      }
    }

    toast.success(`Voucher ${cancelModalVoucher.voucher_no} cancelled.`);
    setCancelModalVoucher(null);
    setCancellationReason("");
  };

  // Filtered Receipts for Tab 1
  const recentReceipts = useMemo(() => {
    const base = allVouchers
      .filter(v => v.voucher_type === "RECEIPT")
      .filter(v => {
        if (!receiptListSearch.trim()) return true;
        const q = receiptListSearch.toLowerCase();
        return [v.voucher_no, v.party_name, v.bank_name, v.reference_no, v.purpose, v.status].some(val => val && val.toLowerCase().includes(q));
      });

    return applyColumnFilters(base, receiptColFilters, (item, key) => {
      switch (key) {
        case "transaction_date": return item.transaction_date || "";
        case "voucher_no": return item.voucher_no || "";
        case "bank_name": return item.bank_name || "";
        case "party_name": return item.party_name || "";
        case "mode_ref": return `${item.reference_no || ""} ${item.payment_mode || ""}`;
        case "amount": return String(item.amount ?? 0);
        case "status": return item.status || "";
        default: return (item as any)[key] ?? "";
      }
    });
  }, [allVouchers, receiptListSearch, receiptColFilters]);

  // Filtered Payments for Tab 2
  const recentPayments = useMemo(() => {
    const base = allVouchers
      .filter(v => v.voucher_type === "PAYMENT")
      .filter(v => {
        if (!paymentListSearch.trim()) return true;
        const q = paymentListSearch.toLowerCase();
        return [v.voucher_no, v.party_name, v.bank_name, v.payment_category, v.payment_sub_type, v.reference_no, v.purpose, v.status].some(val => val && val.toLowerCase().includes(q));
      });

    return applyColumnFilters(base, paymentColFilters, (item, key) => {
      switch (key) {
        case "transaction_date": return item.transaction_date || "";
        case "voucher_no": return item.voucher_no || "";
        case "bank_name": return item.bank_name || "";
        case "party_name": return item.party_name || "";
        case "category": return `${item.payment_category || ""} ${item.payment_sub_type || ""}`;
        case "amount": return String(item.amount ?? 0);
        case "status": return item.status || "";
        default: return (item as any)[key] ?? "";
      }
    });
  }, [allVouchers, paymentListSearch, paymentColFilters]);

  // Filtered Vouchers for Unified Table
  const filteredVouchers = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const base = allVouchers.filter((v) => {
      const matchType = typeFilter === "all" || v.voucher_type === typeFilter;
      const matchStatus =
        statusFilter === "all" ||
        (statusFilter === "Reconciled"
          ? v.status === "Reconciled" || v.status === "Posted"
          : v.status === statusFilter);
      const matchSearch =
        !q ||
        [
          v.voucher_no,
          v.party_name,
          v.bank_name,
          v.payment_category,
          v.payment_sub_type,
          v.reference_no,
          v.purpose,
          v.status,
          v.voucher_type,
          String(v.amount ?? "")
        ].some((val) => val && String(val).toLowerCase().includes(q));
      return matchType && matchStatus && matchSearch;
    });

    return applyColumnFilters(base, colFilters, (item, key) => {
      switch (key) {
        case "transaction_date":
          return item.transaction_date || "";
        case "voucher_no":
          return item.voucher_no || "";
        case "voucher_type":
          return item.voucher_type || "";
        case "bank_name":
          return item.bank_name || "";
        case "party_name":
          return item.party_name || "";
        case "mode_ref":
          return `${item.payment_mode || ""} ${item.reference_no || ""}`;
        case "amount":
          return String(item.amount ?? 0);
        case "status":
          return item.status || "";
        default:
          return (item as any)[key] ?? "";
      }
    });
  }, [allVouchers, searchTerm, typeFilter, statusFilter, colFilters]);

  const summaryKPIs = useMemo(() => {
    const activeVouchers = filteredVouchers.filter(
      (v) => v.status === "Reconciled" || v.status === "Pending" || v.status === "Posted"
    );
    const totalReceiptsAmt = activeVouchers
      .filter((v) => v.voucher_type === "RECEIPT")
      .reduce((sum, v) => sum + (Number(v.amount) || 0), 0);
    const totalPaymentsAmt = activeVouchers
      .filter((v) => v.voucher_type === "PAYMENT")
      .reduce((sum, v) => sum + (Number(v.amount) || 0), 0);
    const totalReceiptsCount = activeVouchers.filter((v) => v.voucher_type === "RECEIPT").length;
    const totalPaymentsCount = activeVouchers.filter((v) => v.voucher_type === "PAYMENT").length;

    // Pending Approval Counts & Value (respecting active filters)
    const pendingVouchers = filteredVouchers.filter((v) => v.status === "Pending");
    const pendingCount = pendingVouchers.length;
    const pendingAmount = pendingVouchers.reduce((sum, v) => sum + (Number(v.amount) || 0), 0);

    // Reconciled Counts & Value (respecting active filters)
    const reconciledVouchers = filteredVouchers.filter(
      (v) => v.status === "Reconciled" || v.status === "Posted"
    );
    const reconciledCount = reconciledVouchers.length;

    const netCashFlow = totalReceiptsAmt - totalPaymentsAmt;

    const selectedBankNames = colFilters?.selected?.bank_name;
    const matchingActiveBanks = bankAccountsWithLiveBalances.filter((a) => {
      if (a.status !== "Active") return false;
      if (selectedBankNames && selectedBankNames.length > 0) {
        return selectedBankNames.includes(a.bank_name || "");
      }
      return true;
    });
    const totalBankBalance = matchingActiveBanks.reduce((sum, a) => sum + a.current_balance, 0);

    return {
      totalReceiptsAmt,
      totalPaymentsAmt,
      totalReceiptsCount,
      totalPaymentsCount,
      pendingCount,
      pendingAmount,
      reconciledCount,
      netCashFlow,
      totalBankBalance,
      activeBankCount: matchingActiveBanks.length,
    };
  }, [filteredVouchers, bankAccountsWithLiveBalances, colFilters]);

  const rowsPerPage = pageSize === "all" ? (filteredVouchers.length || 1) : Number(pageSize);
  const totalPages = pageSize === "all" ? 1 : Math.max(1, Math.ceil(filteredVouchers.length / rowsPerPage));
  const paginatedVouchers = useMemo(() => {
    if (pageSize === "all") return filteredVouchers;
    const start = (currentPage - 1) * rowsPerPage;
    return filteredVouchers.slice(start, start + rowsPerPage);
  }, [filteredVouchers, currentPage, rowsPerPage, pageSize]);

  const startIndex = pageSize === "all" ? 0 : (currentPage - 1) * rowsPerPage;

  useEffect(() => {
    if (currentPage > totalPages && totalPages > 0) {
      setCurrentPage(1);
    }
  }, [currentPage, totalPages]);

  return (
    <div className="min-h-screen bg-background pb-6">
      <div className="p-3.5 sm:p-4 space-y-3 w-full">

        {!isFormOpen ? (
          <>
            {/* Top Unified Section Card: 4 KPIs + Actions (Search, Type, Status, Add Voucher) */}
            <div className="border border-border rounded-md bg-card shadow-xs p-3 sm:p-3.5 space-y-3">
              {/* 4 KPI Cards */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
                {/* Total Bank Balance */}
                <div className="border border-border/70 rounded-md bg-muted/20 dark:bg-muted/10 p-2.5 sm:p-3 flex items-center justify-between">
                  <div className="space-y-0.5 min-w-0">
                    <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider truncate">Total Bank Balance</p>
                    <p className="text-base sm:text-lg font-bold font-mono text-foreground truncate">
                      ₹{summaryKPIs.totalBankBalance.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                    </p>
                    <p className="text-[10px] text-muted-foreground truncate">Across {summaryKPIs.activeBankCount} active bank accounts</p>
                  </div>
                  <div className="h-8 w-8 rounded-md bg-primary/10 flex items-center justify-center text-primary shrink-0 ml-2">
                    <Landmark className="h-4 w-4" />
                  </div>
                </div>

                {/* Pending Approvals */}
                <div className="border border-border/70 rounded-md bg-muted/20 dark:bg-muted/10 p-2.5 sm:p-3 flex items-center justify-between">
                  <div className="space-y-0.5 min-w-0">
                    <p className="text-[10px] font-semibold text-amber-600 dark:text-amber-400 uppercase tracking-wider flex items-center gap-1 truncate">
                      <Clock className="h-3 w-3 shrink-0" /> Pending Approvals
                    </p>
                    <p className="text-base sm:text-lg font-bold font-mono text-amber-600 dark:text-amber-400 truncate">
                      {summaryKPIs.pendingCount} <span className="text-xs font-normal text-muted-foreground">({summaryKPIs.pendingAmount > 0 ? `₹${summaryKPIs.pendingAmount.toLocaleString("en-IN")}` : "None"})</span>
                    </p>
                    <p className="text-[10px] text-muted-foreground truncate">Awaiting review</p>
                  </div>
                  <div className="h-8 w-8 rounded-md bg-amber-500/10 flex items-center justify-center text-amber-600 dark:text-amber-400 shrink-0 ml-2">
                    <Clock className="h-4 w-4" />
                  </div>
                </div>

                {/* Reconciled Vouchers */}
                <div className="border border-border/70 rounded-md bg-muted/20 dark:bg-muted/10 p-2.5 sm:p-3 flex items-center justify-between">
                  <div className="space-y-0.5 min-w-0">
                    <p className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 uppercase tracking-wider flex items-center gap-1 truncate">
                      <ShieldCheck className="h-3 w-3 shrink-0" /> Reconciled Vouchers
                    </p>
                    <p className="text-base sm:text-lg font-bold font-mono text-emerald-600 dark:text-emerald-400 truncate">
                      {summaryKPIs.reconciledCount}
                    </p>
                    <p className="text-[10px] text-muted-foreground truncate">Approved & verified with bank</p>
                  </div>
                  <div className="h-8 w-8 rounded-md bg-emerald-500/10 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0 ml-2">
                    <ShieldCheck className="h-4 w-4" />
                  </div>
                </div>

                {/* Net Cash Flow */}
                <div className="border border-border/70 rounded-md bg-muted/20 dark:bg-muted/10 p-2.5 sm:p-3 flex items-center justify-between">
                  <div className="space-y-0.5 min-w-0">
                    <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider truncate">Net Cash Flow</p>
                    <p className={`text-base sm:text-lg font-bold font-mono truncate ${summaryKPIs.netCashFlow >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                      ₹{summaryKPIs.netCashFlow.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                    </p>
                    <p className="text-[10px] text-muted-foreground truncate">{filteredVouchers.length} matching vouchers</p>
                  </div>
                  <div className="h-8 w-8 rounded-md bg-blue-500/10 flex items-center justify-center text-blue-600 dark:text-blue-400 shrink-0 ml-2">
                    <Wallet className="h-4 w-4" />
                  </div>
                </div>
              </div>

              {/* Search, Filter & Add Voucher Bar */}
              <div className="border-t border-border/60 pt-2.5 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
                <div className="flex flex-1 flex-wrap items-center gap-2">
                  <div className="relative flex-1 min-w-[200px] max-w-sm">
                    <Search className="h-3.5 w-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
                    <Input
                      placeholder="Search voucher #, party, bank, ref, amount..."
                      value={searchTerm}
                      onChange={(e) => {
                        setSearchTerm(e.target.value);
                        setCurrentPage(1);
                      }}
                      className="h-8 pl-8 text-xs bg-background"
                    />
                  </div>

                  <Select
                    value={typeFilter}
                    onValueChange={(val) => {
                      setTypeFilter(val);
                      setCurrentPage(1);
                    }}
                  >
                    <SelectTrigger className="h-8 w-32 text-xs bg-background">
                      <SelectValue placeholder="All Types" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all" className="text-xs">All Types</SelectItem>
                      <SelectItem value="RECEIPT" className="text-xs">Receipts (Credit)</SelectItem>
                      <SelectItem value="PAYMENT" className="text-xs">Payments (Debit)</SelectItem>
                    </SelectContent>
                  </Select>

                  <Select
                    value={statusFilter}
                    onValueChange={(val) => {
                      setStatusFilter(val);
                      setCurrentPage(1);
                    }}
                  >
                    <SelectTrigger className="h-8 w-32 text-xs bg-background">
                      <SelectValue placeholder="All Statuses" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all" className="text-xs">All Statuses</SelectItem>
                      <SelectItem value="Pending" className="text-xs">Pending Approval</SelectItem>
                      <SelectItem value="Reconciled" className="text-xs">Reconciled / Posted</SelectItem>
                      <SelectItem value="Draft" className="text-xs">Draft</SelectItem>
                      <SelectItem value="Cancelled" className="text-xs">Cancelled</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <Button
                  size="sm"
                  onClick={() => {
                    setEditingReceiptVoucher(null);
                    setEditingPaymentVoucher(null);
                    if (typeFilter === "PAYMENT") setActiveTab("payment");
                    else if (typeFilter === "RECEIPT") setActiveTab("receipt");
                    setIsFormOpen(true);
                  }}
                  className="gap-1.5 bg-primary text-primary-foreground font-semibold h-8 text-xs px-3 shadow-xs shrink-0 self-end sm:self-auto"
                >
                  <Plus className="h-3.5 w-3.5" /> Add {typeFilter === "PAYMENT" ? "Payment" : typeFilter === "RECEIPT" ? "Receipt" : "Voucher"}
                </Button>
              </div>
            </div>

            {/* Bank Vouchers Table Card */}
            <div className="border border-border rounded-md bg-card overflow-hidden shadow-xs">
              <div className="overflow-x-auto overflow-y-auto max-h-[600px]">
                <Table className="border-collapse border-b border-border min-w-[1050px]">
                  <TableHeader className="bg-muted/90 backdrop-blur-xs border-b border-border sticky top-0 z-10">
                    <TableRow className="border-b border-border text-[11px] font-bold uppercase tracking-wider text-black dark:text-zinc-100 [&_th]:text-black dark:[&_th]:text-zinc-100 [&_th]:font-bold whitespace-nowrap">
                      <TableHead className="py-2 px-2.5 border-r border-border text-center w-12 text-black dark:text-zinc-100 font-bold">
                        S.No
                      </TableHead>
                      <TableHead className="py-2 px-3 border-r border-border text-black dark:text-zinc-100 font-bold">
                        <ColumnFilterHeader
                          label="Date"
                          columnKey="transaction_date"
                          options={Array.from(new Set(allVouchers.map(v => v.transaction_date).filter(Boolean)))}
                          state={colFilters}
                          onStateChange={handleColFilterChange}
                          className="text-black dark:text-zinc-100 font-bold"
                        />
                      </TableHead>
                      <TableHead className="py-2 px-3 border-r border-border text-black dark:text-zinc-100 font-bold">
                        <ColumnFilterHeader
                          label="Voucher No"
                          columnKey="voucher_no"
                          options={Array.from(new Set(allVouchers.map(v => v.voucher_no).filter(Boolean)))}
                          state={colFilters}
                          onStateChange={handleColFilterChange}
                          className="text-black dark:text-zinc-100 font-bold"
                        />
                      </TableHead>
                      <TableHead className="py-2 px-3 border-r border-border text-center w-24 text-black dark:text-zinc-100 font-bold">
                        <ColumnFilterHeader
                          label="Type"
                          columnKey="voucher_type"
                          options={["RECEIPT", "PAYMENT"]}
                          state={colFilters}
                          onStateChange={handleColFilterChange}
                          className="text-black dark:text-zinc-100 font-bold"
                        />
                      </TableHead>
                      <TableHead className="py-2 px-3 border-r border-border text-black dark:text-zinc-100 font-bold">
                        <ColumnFilterHeader
                          label="Bank Account"
                          columnKey="bank_name"
                          options={Array.from(new Set(allVouchers.map(v => v.bank_name).filter(Boolean)))}
                          state={colFilters}
                          onStateChange={handleColFilterChange}
                          className="text-black dark:text-zinc-100 font-bold"
                        />
                      </TableHead>
                      <TableHead className="py-2 px-3 border-r border-border text-black dark:text-zinc-100 font-bold">
                        <ColumnFilterHeader
                          label="Party / Beneficiary"
                          columnKey="party_name"
                          options={Array.from(new Set(allVouchers.map(v => v.party_name).filter(Boolean)))}
                          state={colFilters}
                          onStateChange={handleColFilterChange}
                          className="text-black dark:text-zinc-100 font-bold"
                        />
                      </TableHead>
                      <TableHead className="py-2 px-3 border-r border-border text-black dark:text-zinc-100 font-bold">
                        <ColumnFilterHeader
                          label="Mode & Ref"
                          columnKey="mode_ref"
                          options={Array.from(new Set(allVouchers.map(v => v.payment_mode).filter(Boolean)))}
                          state={colFilters}
                          onStateChange={handleColFilterChange}
                          className="text-black dark:text-zinc-100 font-bold"
                        />
                      </TableHead>
                      <TableHead className="py-2 px-3 border-r border-border text-right text-black dark:text-zinc-100 font-bold">
                        <div className="flex justify-end">
                          <ColumnFilterHeader
                            label="Amount (₹)"
                            columnKey="amount"
                            data={allVouchers}
                            state={colFilters}
                            onStateChange={handleColFilterChange}
                            className="text-black dark:text-zinc-100 font-bold"
                          />
                        </div>
                      </TableHead>
                      <TableHead className="py-2 px-3 border-r border-border text-center w-28 text-black dark:text-zinc-100 font-bold">
                        <div className="flex justify-center">
                          <ColumnFilterHeader
                            label="Status"
                            columnKey="status"
                            options={["Pending", "Reconciled", "Posted", "Draft", "Cancelled"]}
                            state={colFilters}
                            onStateChange={handleColFilterChange}
                            className="text-black dark:text-zinc-100 font-bold"
                          />
                        </div>
                      </TableHead>
                      <TableHead className="py-2 px-3 text-right w-28 text-black dark:text-zinc-100 font-bold">
                        Actions
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {vouchersLoading ? (
                      <TableRow>
                        <TableCell colSpan={10} className="text-center py-8 text-muted-foreground text-xs">
                          Loading bank vouchers...
                        </TableCell>
                      </TableRow>
                    ) : paginatedVouchers.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={10} className="text-center py-10">
                          <div className="max-w-md mx-auto space-y-2.5">
                            <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center text-primary mx-auto">
                              <Landmark className="h-5 w-5" />
                            </div>
                            <h3 className="font-semibold text-sm text-foreground">No Bank Vouchers Found</h3>
                            <p className="text-xs text-muted-foreground">
                              {searchTerm || typeFilter !== "all" || statusFilter !== "all"
                                ? "No vouchers match your current filters."
                                : "No bank vouchers recorded yet. Click 'Add Voucher' to create Bank Receipts or Bank Payments."}
                            </p>
                            <Button
                              size="sm"
                              onClick={() => {
                                setEditingReceiptVoucher(null);
                                setEditingPaymentVoucher(null);
                                setIsFormOpen(true);
                              }}
                              className="gap-1.5 text-xs bg-primary text-primary-foreground font-semibold h-8"
                            >
                              <Plus className="h-3.5 w-3.5" /> Add Your First Voucher
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ) : (
                      paginatedVouchers.map((voucher, index) => {
                        const isReceipt = voucher.voucher_type === "RECEIPT";
                        return (
                          <TableRow key={voucher.id} className="hover:bg-muted/10 text-xs border-b border-border">
                            {/* S.No */}
                            <td className="py-2 px-2.5 text-center font-mono text-xs text-muted-foreground border-r border-border">
                              {startIndex + index + 1}
                            </td>

                            {/* Date */}
                            <td className="py-2 px-3 font-mono border-r border-border whitespace-nowrap">
                              <div>{formatDateDMY(voucher.transaction_date)}</div>
                              {voucher.valid_date && voucher.valid_date !== voucher.transaction_date && (
                                <div className="text-[10px] text-muted-foreground">Val: {formatDateDMY(voucher.valid_date)}</div>
                              )}
                            </td>

                            {/* Voucher No */}
                            <td className="py-2 px-3 font-mono font-bold text-foreground border-r border-border whitespace-nowrap">
                              {voucher.voucher_no}
                            </td>

                            {/* Type */}
                            <td className="py-2 px-3 text-center border-r border-border">
                              <span
                                className={`inline-flex items-center gap-1 rounded-md text-[10px] px-2 py-0.5 font-semibold select-none pointer-events-none transition-none shadow-none ${
                                  isReceipt
                                    ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                                    : "bg-rose-500/15 text-rose-700 dark:text-rose-400"
                                }`}
                              >
                                {isReceipt ? <ArrowDownLeft className="h-3 w-3" /> : <ArrowUpRight className="h-3 w-3" />}
                                {isReceipt ? "Receipt" : "Payment"}
                              </span>
                            </td>

                            {/* Bank Account */}
                            <td className="py-2 px-3 border-r border-border font-medium text-foreground">
                              <div>{voucher.bank_name}</div>
                              {voucher.account_number && (
                                <div className="text-[10px] text-muted-foreground font-mono">
                                  {maskAccountNumber(voucher.account_number)}
                                </div>
                              )}
                            </td>

                            {/* Party / Beneficiary */}
                            <td className="py-2 px-3 border-r border-border">
                              <div className="font-semibold text-foreground">{voucher.party_name}</div>
                              {voucher.purpose && (
                                <div className="text-[10px] text-muted-foreground truncate max-w-[180px]">
                                  {voucher.purpose}
                                </div>
                              )}
                            </td>

                            {/* Mode & Ref */}
                            <td className="py-2 px-3 border-r border-border font-mono text-muted-foreground">
                              <div className="font-semibold text-foreground">{voucher.payment_mode}</div>
                              <div className="text-[10px] truncate max-w-[130px]">{voucher.reference_no || "—"}</div>
                            </td>

                            {/* Amount */}
                            <td className="py-2 px-3 text-right font-mono font-bold border-r border-border whitespace-nowrap">
                              <span className={isReceipt ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}>
                                {isReceipt ? "+" : "-"} ₹{Number(voucher.amount).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                              </span>
                            </td>

                            {/* Status */}
                            <td className="py-2 px-3 text-center border-r border-border">
                              {renderStatusBadge(voucher.status)}
                            </td>

                            {/* Actions */}
                            <td className="py-2 px-3 text-right">
                              <div className="flex items-center justify-end gap-1">
                                {/* View */}
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  title="View Voucher"
                                  onClick={() => setSelectedVoucherForView(voucher)}
                                  className="h-7 w-7 text-slate-500 hover:text-primary hover:bg-slate-100 dark:hover:bg-slate-800"
                                >
                                  <Eye className="h-3.5 w-3.5" />
                                </Button>

                                {/* Edit (locked after Reconciled) */}
                                {voucher.status !== "Reconciled" && voucher.status !== "Posted" && (
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    title="Edit Voucher"
                                    onClick={() => {
                                      if (isReceipt) {
                                        handleStartEditReceipt(voucher);
                                      } else {
                                        handleStartEditPayment(voucher);
                                      }
                                    }}
                                    className="h-7 w-7 text-slate-500 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40"
                                  >
                                    <Edit3 className="h-3.5 w-3.5" />
                                  </Button>
                                )}

                                {/* Print */}
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  title="Print Slip"
                                  onClick={() => setSelectedVoucherForPrint(voucher)}
                                  className="h-7 w-7 text-slate-500 hover:text-primary hover:bg-slate-100 dark:hover:bg-slate-800"
                                >
                                  <Printer className="h-3.5 w-3.5" />
                                </Button>

                                {/* Cancel */}
                                {voucher.status !== "Cancelled" && (
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    title="Cancel Voucher"
                                    onClick={() => {
                                      setCancelModalVoucher(voucher);
                                      setCancellationReason("");
                                    }}
                                    className="h-7 w-7 text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                                  >
                                    <Ban className="h-3.5 w-3.5" />
                                  </Button>
                                )}
                              </div>
                            </td>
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
                    Showing {filteredVouchers.length === 0 ? 0 : startIndex + 1} to{" "}
                    {Math.min(startIndex + rowsPerPage, filteredVouchers.length)} of {filteredVouchers.length} entries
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
          </>
        ) : (
          /* Form View: Two tabs for Bank Receipt & Bank Payment with Back option */
          <div className="space-y-3">
            {/* Top Back Navigation Bar */}
            <div className="flex items-center justify-between gap-3 p-3 bg-card border border-border rounded-md shadow-xs">
              <div className="flex items-center gap-2.5">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setIsFormOpen(false);
                    resetReceiptForm();
                    resetPaymentForm();
                  }}
                  className="gap-1.5 h-8 text-xs font-semibold"
                >
                  <ArrowLeft className="h-3.5 w-3.5" /> Back to Vouchers List
                </Button>
                <div className="h-5 w-px bg-border" />
                <span className="font-bold text-sm text-foreground">
                  {editingReceiptVoucher
                    ? `Edit Bank Receipt (${editingReceiptVoucher.voucher_no})`
                    : editingPaymentVoucher
                    ? `Edit Bank Payment (${editingPaymentVoucher.voucher_no})`
                    : "Create Bank Voucher"}
                </span>
              </div>
            </div>

            <Tabs value={activeTab} onValueChange={(val: any) => setActiveTab(val)} className="w-full">
              <TabsList className="bg-muted/40 p-1 border border-border rounded-md h-10 w-full sm:w-auto">
                <TabsTrigger value="receipt" className="text-xs px-4 gap-1.5 data-[state=active]:bg-primary data-[state=active]:text-primary-foreground font-semibold">
                  <ArrowDownLeft className="h-3.5 w-3.5 text-emerald-400" /> Bank Receipt (Credit Voucher)
                </TabsTrigger>
                <TabsTrigger value="payment" className="text-xs px-4 gap-1.5 data-[state=active]:bg-primary data-[state=active]:text-primary-foreground font-semibold">
                  <ArrowUpRight className="h-3.5 w-3.5 text-rose-400" /> Bank Payment (Debit Voucher)
                </TabsTrigger>
              </TabsList>

              {/* Tab 1: Bank Receipt Form */}
              <TabsContent value="receipt" className="space-y-4 mt-3">
                {activeBankAccounts.length === 0 && (
                  <div className="p-3.5 rounded-md border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-200 flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <AlertCircle className="h-4 w-4 shrink-0 text-amber-600" />
                      <span>No active bank accounts found. Please configure bank accounts in Bank Master before creating vouchers.</span>
                    </div>
                    <a href="/bank-master" className="font-semibold underline hover:text-amber-900">
                      Open Bank Master &rarr;
                    </a>
                  </div>
                )}

                {editingReceiptVoucher && (
                  <div className="p-3 rounded-md border border-blue-400 bg-blue-50 dark:bg-blue-950/40 text-blue-900 dark:text-blue-100 flex items-center justify-between text-xs shadow-xs">
                    <div className="flex items-center gap-2">
                      <Edit3 className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                      <span>
                        Editing Bank Receipt: <strong className="font-mono font-bold">{editingReceiptVoucher.voucher_no}</strong> &bull; Current Status: <strong>{editingReceiptVoucher.status}</strong>
                      </span>
                    </div>
                    <Button size="sm" variant="outline" onClick={() => { resetReceiptForm(); setIsFormOpen(false); }} className="h-7 text-xs bg-background">
                      Cancel Editing
                    </Button>
                  </div>
                )}

                <Card className="border border-border rounded-sm overflow-hidden shadow-xs">
              <div className="bg-primary text-primary-foreground px-6 py-3 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <ArrowDownLeft className="h-4 w-4 text-emerald-400" />
                  <h3 className="font-bold text-[13px] font-mono uppercase tracking-[0.15em]">
                    {editingReceiptVoucher ? `Edit Bank Receipt (${editingReceiptVoucher.voucher_no})` : "Bank Receipt / Credit Voucher"}
                  </h3>
                </div>
                <Badge className="bg-primary-foreground/10 text-primary-foreground uppercase text-[10px] tracking-wide border-0 font-mono">
                  Dr. Bank A/c &nbsp;|&nbsp; Cr. Customer / Income
                </Badge>
              </div>

              <CardContent className="p-6 space-y-6 bg-card">
                
                {/* SECTION 1: VOUCHER INFORMATION */}
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground border-b border-border pb-1.5 mb-4 flex items-center gap-1.5">
                    <FileText className="h-3.5 w-3.5 text-primary" /> 1. Voucher Information
                  </h4>
                  <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                    
                    {/* Voucher No */}
                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold">Voucher No</Label>
                      <Input 
                        value={receiptVoucherNo} 
                        readOnly 
                        className="h-9 bg-muted/30 font-mono font-bold text-primary cursor-not-allowed" 
                      />
                    </div>

                    {/* Transaction Date */}
                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold">Transaction Date *</Label>
                      <Input 
                        type="date" 
                        value={receiptTxDate} 
                        onChange={e => handleReceiptTxDateChange(e.target.value)} 
                        className="h-9 bg-background" 
                      />
                    </div>

                    {/* Value Date */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <Label className="text-xs font-semibold">Value Date * (Bank Credit Date)</Label>
                        <TooltipProvider>
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <HelpCircle className="h-3 w-3 text-muted-foreground cursor-pointer" />
                            </TooltipTrigger>
                            <TooltipContent className="text-xs max-w-xs">
                              Accounting value date (Bank Credit Date). Must be on or earlier than Transaction Date.
                            </TooltipContent>
                          </Tooltip>
                        </TooltipProvider>
                      </div>
                      <Input 
                        type="date" 
                        value={receiptValueDate} 
                        max={receiptTxDate || undefined}
                        onChange={e => handleReceiptValueDateChange(e.target.value)} 
                        className="h-9 bg-background" 
                      />
                      {receiptTxDate && (
                        <p className="text-[10px] text-muted-foreground">
                          Must be on or earlier than Transaction Date ({formatDateDMY(receiptTxDate)})
                        </p>
                      )}
                    </div>

                    {/* Bank Account Selector */}
                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold">Credited To Bank *</Label>
                      <Select value={receiptBankId} onValueChange={setReceiptBankId}>
                        <SelectTrigger className="h-9 text-xs bg-background">
                          <SelectValue placeholder="Select Bank Account" />
                        </SelectTrigger>
                        <SelectContent>
                          {activeBankAccounts.map((b) => (
                            <SelectItem key={b.id} value={b.id} className="text-xs">
                              {b.bank_name} - {maskAccountNumber(b.account_number)} ({b.branch || "Main Branch"})
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                  </div>
                </div>

                {/* SECTION 2: RECEIPT DETAILS */}
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground border-b border-border pb-1.5 mb-4 flex items-center gap-1.5">
                    <ArrowDownLeft className="h-3.5 w-3.5 text-emerald-600" /> 2. Receipt Details
                  </h4>
                  <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                    
                    {/* Received From (Customer / Client from Sales Enquiries & Projects) */}
                    <div className="space-y-1.5 md:col-span-2">
                      <Label className="text-xs font-semibold">Received From (Customer / Client) *</Label>
                      <div className="flex gap-2">
                        <Select 
                          value={receiptPartyId} 
                          onValueChange={(val) => {
                            if (val === "__UNSELECT__") {
                              setReceiptPartyId("");
                              setReceiptPartyName("");
                              setReceiptInvoiceAmounts({});
                              setReceiptAmount("");
                              return;
                            }
                            setReceiptPartyId(val);
                            setReceiptInvoiceAmounts({});
                            setReceiptAmount("");
                            queryClient.invalidateQueries({ queryKey: ["sales_invoices_for_vouchers"] });
                            const p = dbEnquiryCustomers.find((item: any) => item.id === val);
                            if (p) setReceiptPartyName(p.name);
                          }}
                        >
                          <SelectTrigger className="h-9 text-xs bg-background flex-1">
                            <SelectValue placeholder="Select Customer / Client" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="__UNSELECT__" className="text-xs text-muted-foreground">Select (Unselect)</SelectItem>
                            {dbEnquiryCustomers.map((p: any) => (
                              <SelectItem key={p.id} value={p.id} className="text-xs">
                                {p.name} {p.info ? `(${p.info})` : ""}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>

                        <Input 
                          placeholder="Or type manual customer name" 
                          value={receiptPartyName} 
                          onChange={e => {
                            setReceiptPartyName(e.target.value);
                            setReceiptInvoiceAmounts({});
                            setReceiptAmount("");
                          }} 
                          className="h-9 text-xs bg-background flex-1" 
                        />
                      </div>
                    </div>

                    {/* Amount */}
                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold">Amount (₹) *</Label>
                      <Input 
                        type="number" 
                        placeholder="0.00" 
                        value={receiptAmount} 
                        readOnly={customerUnpaidInvoices.length > 0}
                        onChange={e => {
                          if (customerUnpaidInvoices.length > 0) return;
                          setReceiptAmount(e.target.value === "" ? "" : Number(e.target.value));
                        }} 
                        className={`h-9 font-mono font-bold text-foreground text-sm ${
                          customerUnpaidInvoices.length > 0 ? "bg-muted cursor-not-allowed" : "bg-background"
                        }`}
                      />
                      {customerUnpaidInvoices.length > 0 && (
                        <p className="text-[10px] text-muted-foreground">
                          Sum of amounts entered in the invoices table below.
                        </p>
                      )}
                      {typeof receiptAmount === "number" && receiptAmount > 0 && (
                        <p className="text-[10px] text-muted-foreground font-mono truncate">
                          {numberToWordsIndian(receiptAmount)}
                        </p>
                      )}
                    </div>

                    {/* Mode */}
                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold">Payment / Receipt Mode *</Label>
                      <Select value={receiptMode} onValueChange={setReceiptMode}>
                        <SelectTrigger className="h-9 text-xs bg-background">
                          <SelectValue placeholder="Select Mode" />
                        </SelectTrigger>
                        <SelectContent>
                          {PAYMENT_MODES.map((m) => (
                            <SelectItem key={m} value={m} className="text-xs">{m}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    {/* Reference No */}
                    <div className="space-y-1.5 md:col-span-2">
                      <Label className="text-xs font-semibold">Reference / UTR / Cheque / Tx ID <span className="text-[11px] text-muted-foreground font-normal">(Optional)</span></Label>
                      <Input 
                        placeholder={getReferencePlaceholder(receiptMode) + " (Optional)"} 
                        value={receiptReference} 
                        onChange={e => setReceiptReference(e.target.value)} 
                        className="h-9 text-xs font-mono bg-background" 
                      />
                    </div>

                    {/* Project Allocation */}
                    <div className="space-y-1.5 md:col-span-2">
                      <Label className="text-xs font-semibold">Project Allocation</Label>
                      <Select 
                        value={receiptProjectId || "none"} 
                        onValueChange={(val) => setReceiptProjectId(val === "none" ? "" : val)}
                      >
                        <SelectTrigger className="h-9 text-xs bg-background">
                          <SelectValue placeholder="Select Project" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none" className="text-xs text-muted-foreground">— General / Non-Project —</SelectItem>
                          {dbProjects
                            .filter((p: any) => p && p.id && String(p.id).trim() !== "")
                            .map((p: any) => (
                              <SelectItem key={String(p.id)} value={String(p.id)} className="text-xs">
                                {p.project_code ? `${p.project_code} - ` : ""}{p.project_name}
                              </SelectItem>
                            ))}
                        </SelectContent>
                      </Select>
                    </div>

                    {/* Unpaid / Partially Paid Sales Invoices for Selected Customer */}
                    {customerUnpaidInvoices.length > 0 && (() => {
                      const enteredCount = customerUnpaidInvoices.filter((inv: any) => Number(receiptInvoiceAmounts[inv.id || inv.invoice_no] || 0) > 0).length;
                      const enteredTotal = customerUnpaidInvoices.reduce((sum: number, inv: any) => sum + (Number(receiptInvoiceAmounts[inv.id || inv.invoice_no]) || 0), 0);
                      return (
                        <div className="md:col-span-4 mt-1 border rounded-md border-emerald-300 dark:border-emerald-800/80 bg-emerald-50/40 dark:bg-emerald-950/20 p-3 space-y-2.5">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div className="flex items-center gap-2 flex-wrap">
                              <FileText className="h-4 w-4 text-emerald-600 shrink-0" />
                              <span className="text-xs font-bold text-emerald-900 dark:text-emerald-300">
                                Unpaid Invoices for {receiptPartyName} ({customerUnpaidInvoices.length} Pending)
                              </span>
                              {enteredCount > 0 && (
                                <Badge className="bg-emerald-600 hover:bg-emerald-700 text-white font-mono text-[11px] px-2 py-0.5">
                                  {enteredCount} Invoice{enteredCount > 1 ? "s" : ""} • ₹{enteredTotal.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                                </Badge>
                              )}
                            </div>
                            <span className="text-[11px] text-muted-foreground">
                              Enter amount per invoice to auto-sum into Amount (₹)
                            </span>
                          </div>

                          <div className="max-h-56 overflow-y-auto rounded border border-border bg-card shadow-xs">
                            <Table className="text-xs">
                              <TableHeader className="bg-muted/60 sticky top-0 z-10">
                                <TableRow className="h-7 text-[11px] text-muted-foreground">
                                  <TableHead className="py-1 px-2 font-semibold">Invoice # & Type</TableHead>
                                  <TableHead className="py-1 px-2 font-semibold">Date</TableHead>
                                  <TableHead className="py-1 px-2 text-right font-semibold">Invoice Total</TableHead>
                                  <TableHead className="py-1 px-2 text-right font-semibold w-36">Amount (₹)</TableHead>
                                  <TableHead className="py-1 px-2 text-right font-semibold">Already Received</TableHead>
                                  <TableHead className="py-1 px-2 text-right font-bold text-rose-600">Balance Due</TableHead>
                                </TableRow>
                              </TableHeader>
                              <TableBody>
                                {customerUnpaidInvoices.map((inv: any) => {
                                  const invKey = inv.id || inv.invoice_no;
                                  const enteredStr = receiptInvoiceAmounts[invKey] ?? "";
                                  const hasEntered = Number(enteredStr || 0) > 0;
                                  return (
                                    <TableRow
                                      key={invKey}
                                      className={`h-9 hover:bg-muted/50 transition-colors ${hasEntered ? "bg-emerald-50/60 dark:bg-emerald-950/20 font-medium" : ""}`}
                                    >
                                      <TableCell className="py-1 px-2">
                                        <div className="font-mono font-semibold text-primary">{inv.invoice_no}</div>
                                        <div className="text-[10px] text-muted-foreground">
                                          {inv.invoice_type === "PROFORMA" ? "Proforma" : "Tax Invoice"}
                                        </div>
                                      </TableCell>
                                      <TableCell className="py-1 px-2">{inv.invoice_date || "—"}</TableCell>
                                      <TableCell className="py-1 px-2 text-right font-mono">
                                        ₹{Number(inv.totalAmount || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                                      </TableCell>
                                      <TableCell className="py-1 px-2 text-right">
                                        <Input
                                          type="number"
                                          min={0}
                                          max={inv.balanceDue}
                                          step="0.01"
                                          placeholder="0.00"
                                          value={enteredStr}
                                          onChange={(e) => handleReceiptInvoiceAmountChange(inv, e.target.value)}
                                          className="h-7 w-32 ml-auto text-right font-mono text-xs bg-background"
                                        />
                                      </TableCell>
                                      <TableCell className="py-1 px-2 text-right font-mono text-emerald-600">
                                        ₹{Number(inv.alreadyReceived || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                                      </TableCell>
                                      <TableCell className="py-1 px-2 text-right font-mono font-bold text-rose-600 dark:text-rose-400">
                                        ₹{Number(inv.balanceDue || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                                      </TableCell>
                                    </TableRow>
                                  );
                                })}
                              </TableBody>
                            </Table>
                          </div>
                        </div>
                      );
                    })()}

                  </div>
                </div>

                {/* SECTION 3: PURPOSE */}
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground border-b border-border pb-1.5 mb-4 flex items-center gap-1.5">
                    <FileSpreadsheet className="h-3.5 w-3.5 text-primary" /> 3. Accounting Narration / Purpose
                  </h4>
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold">Purpose / Description (Narration) *</Label>
                    <Textarea 
                      rows={2} 
                      placeholder="e.g. Advance payment received against Sales Order SO-93 for precast elements supply" 
                      value={receiptPurpose} 
                      onChange={e => setReceiptPurpose(e.target.value)} 
                      className="text-xs bg-background" 
                    />
                  </div>
                  <div className="mt-3 max-w-xl">
                    <LedgerAccountSelect
                      ledgers={coaLedgers}
                      value={receiptLedgerId}
                      onChange={setReceiptLedgerId}
                      partyType="Customer"
                      partyName={receiptPartyName.trim() || undefined}
                      label="Credit Ledger (Particulars)"
                    />
                  </div>
                </div>

                {/* Action Buttons */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-border">
                  <div className="flex items-center gap-2">
                    <Button variant="outline" size="sm" onClick={() => resetReceiptForm()} className="h-9 text-xs">
                      {editingReceiptVoucher ? "Cancel Edit" : "Clear Form"}
                    </Button>
                  </div>

                  <div className="flex items-center gap-2">
                    <Button 
                      size="sm" 
                      onClick={() => handleSaveVoucher("RECEIPT", "Pending")} 
                      className="gap-1.5 h-9 text-xs bg-primary text-primary-foreground font-semibold shadow-xs"
                    >
                      <Save className="h-4 w-4" />
                      {editingReceiptVoucher ? "Update Receipt" : "Save Receipt"}
                    </Button>
                  </div>
                </div>

              </CardContent>
            </Card>
              </TabsContent>

              {/* Tab 2: Bank Payment Form */}
              <TabsContent value="payment" className="space-y-4 mt-3">
                {activeBankAccounts.length === 0 && (
                  <div className="p-3.5 rounded-md border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-200 flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2">
                      <AlertCircle className="h-4 w-4 shrink-0 text-amber-600" />
                      <span>No active bank accounts found. Please configure bank accounts in Bank Master before creating vouchers.</span>
                    </div>
                    <a href="/bank-master" className="font-semibold underline hover:text-amber-900">
                      Open Bank Master &rarr;
                    </a>
                  </div>
                )}

                {editingPaymentVoucher && (
                  <div className="p-3 rounded-md border border-blue-400 bg-blue-50 dark:bg-blue-950/40 text-blue-900 dark:text-blue-100 flex items-center justify-between text-xs shadow-xs">
                    <div className="flex items-center gap-2">
                      <Edit3 className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                      <span>
                        Editing Bank Payment: <strong className="font-mono font-bold">{editingPaymentVoucher.voucher_no}</strong> &bull; Current Status: <strong>{editingPaymentVoucher.status}</strong>
                      </span>
                    </div>
                    <Button size="sm" variant="outline" onClick={() => { resetPaymentForm(); setIsFormOpen(false); }} className="h-7 text-xs bg-background">
                      Cancel Editing
                    </Button>
                  </div>
                )}

                <Card className="border border-border rounded-sm overflow-hidden shadow-xs">
              <div className="bg-primary text-primary-foreground px-6 py-3 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <ArrowUpRight className="h-4 w-4 text-rose-400" />
                  <h3 className="font-bold text-[13px] font-mono uppercase tracking-[0.15em]">
                    {editingPaymentVoucher ? `Edit Bank Payment (${editingPaymentVoucher.voucher_no})` : "Bank Payment / Debit Voucher"}
                  </h3>
                </div>
                <Badge className="bg-primary-foreground/10 text-primary-foreground uppercase text-[10px] tracking-wide border-0 font-mono">
                  Dr. Expense / Vendor &nbsp;|&nbsp; Cr. Bank A/c
                </Badge>
              </div>

              <CardContent className="p-6 space-y-6 bg-card">
                
                {/* SECTION 1: VOUCHER INFORMATION */}
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground border-b border-border pb-1.5 mb-4 flex items-center gap-1.5">
                    <FileText className="h-3.5 w-3.5 text-primary" /> 1. Voucher Information
                  </h4>
                  <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                    
                    {/* Voucher No */}
                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold">Voucher No</Label>
                      <Input 
                        value={paymentVoucherNo} 
                        readOnly 
                        className="h-9 bg-muted/30 font-mono font-bold text-primary cursor-not-allowed" 
                      />
                    </div>

                    {/* Transaction Date */}
                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold">Transaction Date *</Label>
                      <Input 
                        type="date" 
                        value={paymentTxDate} 
                        onChange={e => handlePaymentTxDateChange(e.target.value)} 
                        className="h-9 bg-background" 
                      />
                    </div>

                    {/* Value Date */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <Label className="text-xs font-semibold">Value Date * (Bank Debit Date)</Label>
                        <TooltipProvider>
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <HelpCircle className="h-3 w-3 text-muted-foreground cursor-pointer" />
                            </TooltipTrigger>
                            <TooltipContent className="text-xs max-w-xs">
                              Accounting value date (Bank Debit Date). Must be on or earlier than Transaction Date.
                            </TooltipContent>
                          </Tooltip>
                        </TooltipProvider>
                      </div>
                      <Input 
                        type="date" 
                        value={paymentValueDate} 
                        max={paymentTxDate || undefined}
                        onChange={e => handlePaymentValueDateChange(e.target.value)} 
                        className="h-9 bg-background" 
                      />
                      {paymentTxDate && (
                        <p className="text-[10px] text-muted-foreground">
                          Must be on or earlier than Transaction Date ({formatDateDMY(paymentTxDate)})
                        </p>
                      )}
                    </div>

                    {/* Debited Bank Account */}
                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold">Paid From Bank *</Label>
                      <Select value={paymentBankId} onValueChange={setPaymentBankId}>
                        <SelectTrigger className="h-9 text-xs bg-background">
                          <SelectValue placeholder="Select Bank Account" />
                        </SelectTrigger>
                        <SelectContent>
                          {activeBankAccounts.map((b) => (
                            <SelectItem key={b.id} value={b.id} className="text-xs">
                              {b.bank_name} - {maskAccountNumber(b.account_number)} ({b.branch || "Main Branch"})
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                  </div>
                </div>

                {/* SECTION 2: PAYMENT CLASSIFICATION & RECIPIENT */}
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground border-b border-border pb-1.5 mb-4 flex items-center gap-1.5">
                    <Building2 className="h-3.5 w-3.5 text-primary" /> 2. Payment Classification & Recipient
                  </h4>

                  <div className="space-y-4">
                    {/* 2.1: FIRST FIELD - Paid To (Vendor / Subcontractor / Payee) */}
                    <div className="space-y-2 p-3 rounded-lg border border-border/80 bg-muted/20">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <Label className="text-xs font-bold text-foreground flex items-center gap-1.5">
                          Paid To (Vendor / Subcontractor / Payee) *
                        </Label>
                        
                        {/* Quick filter pills */}
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setRecipientFilterType("all")}
                            className={`px-2 py-0.5 text-[10px] font-semibold rounded ${
                              recipientFilterType === "all" ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:bg-muted/80"
                            }`}
                          >
                            All
                          </button>
                          <button
                            type="button"
                            onClick={() => setRecipientFilterType("vendor")}
                            className={`px-2 py-0.5 text-[10px] font-semibold rounded flex items-center gap-1 ${
                              recipientFilterType === "vendor" ? "bg-blue-600 text-white" : "bg-muted text-muted-foreground hover:bg-muted/80"
                            }`}
                          >
                            🏢 Vendors ({dbVendors.length})
                          </button>
                          <button
                            type="button"
                            onClick={() => setRecipientFilterType("subcontractor")}
                            className={`px-2 py-0.5 text-[10px] font-semibold rounded flex items-center gap-1 ${
                              recipientFilterType === "subcontractor" ? "bg-amber-600 text-white" : "bg-muted text-muted-foreground hover:bg-muted/80"
                            }`}
                          >
                            👷 Subcontractors ({dbSubcontractors.length})
                          </button>
                          <button
                            type="button"
                            onClick={() => setRecipientFilterType("staff")}
                            className={`px-2 py-0.5 text-[10px] font-semibold rounded flex items-center gap-1 ${
                              recipientFilterType === "staff" ? "bg-emerald-600 text-white" : "bg-muted text-muted-foreground hover:bg-muted/80"
                            }`}
                          >
                            👤 Staff ({dbStaff.length})
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {/* Recipient Dropdown from Master */}
                        <div className="space-y-1">
                          <span className="text-[10px] font-medium text-muted-foreground">Select from Master Directory:</span>
                          <Select
                            value={paymentPartyId ? `${paymentCategory === "Vendor Payment" ? "vendor" : paymentCategory === "Labour Payment" ? "sub" : "staff"}:${paymentPartyId}` : ""}
                            onValueChange={(val) => {
                              if (!val) return;
                              const [pType, pId] = val.split(":");
                              if (pType === "vendor") {
                                const found = dbVendors.find((v: any) => String(v.id) === pId || String(v.vendor_id) === pId);
                                if (found) handleSelectRecipient("vendor", found);
                              } else if (pType === "sub") {
                                const found = dbSubcontractors.find((s: any) => String(s.id) === pId);
                                if (found) handleSelectRecipient("subcontractor", found);
                              } else if (pType === "staff") {
                                const found = dbStaff.find((st: any) => String(st.emp_id || st.id) === pId);
                                if (found) handleSelectRecipient("staff", found);
                              }
                            }}
                          >
                            <SelectTrigger className="h-9 text-xs bg-background">
                              <SelectValue placeholder="-- Select Vendor / Subcontractor / Staff --" />
                            </SelectTrigger>
                            <SelectContent className="max-h-[300px] overflow-y-auto">
                              {(recipientFilterType === "all" || recipientFilterType === "vendor") && dbVendors.length > 0 && (
                                <>
                                  <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-blue-600 bg-blue-50/50 dark:bg-blue-950/20">
                                    🏢 Suppliers & Vendors
                                  </div>
                                  {dbVendors.map((v: any) => {
                                    const vName = v.name || v.vendor_name || v.company_name;
                                    return (
                                      <SelectItem key={`vendor-${v.id}`} value={`vendor:${v.id}`} className="text-xs">
                                        {vName} {v.vendor_id ? `(${v.vendor_id})` : v.category ? `• ${v.category}` : ""}
                                      </SelectItem>
                                    );
                                  })}
                                </>
                              )}

                              {(recipientFilterType === "all" || recipientFilterType === "subcontractor") && dbSubcontractors.length > 0 && (
                                <>
                                  <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-amber-600 bg-amber-50/50 dark:bg-amber-950/20">
                                    👷 Subcontractors
                                  </div>
                                  {dbSubcontractors.map((s: any) => (
                                    <SelectItem key={`sub-${s.id}`} value={`sub:${s.id}`} className="text-xs">
                                      {s.company_name || s.name} {s.code ? `(${s.code})` : s.gst ? `(${s.gst})` : ""}
                                    </SelectItem>
                                  ))}
                                </>
                              )}

                              {(recipientFilterType === "all" || recipientFilterType === "staff") && dbStaff.length > 0 && (
                                <>
                                  <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-emerald-600 bg-emerald-50/50 dark:bg-emerald-950/20">
                                    👤 Staff & Employees
                                  </div>
                                  {dbStaff.map((st: any) => (
                                    <SelectItem key={`staff-${st.emp_id || st.id}`} value={`staff:${st.emp_id || st.id}`} className="text-xs">
                                      {st.name} {st.emp_id ? `(${st.emp_id})` : ""} {st.designation ? `• ${st.designation}` : ""}
                                    </SelectItem>
                                  ))}
                                </>
                              )}
                            </SelectContent>
                          </Select>
                        </div>

                        {/* Payee Name text / manual override */}
                        <div className="space-y-1">
                          <span className="text-[10px] font-medium text-muted-foreground">Payee Name (as per Bank / Invoice):</span>
                          <Input 
                            placeholder="Enter / confirm payee name" 
                            value={paymentPartyName} 
                            onChange={e => setPaymentPartyName(e.target.value)} 
                            className="h-9 text-xs bg-background font-semibold" 
                          />
                        </div>
                      </div>

                      {/* Beneficiary Bank Account Preview if available */}
                      {(beneficiaryBankName || beneficiaryAccountNo || beneficiaryIfsc) && (
                        <div className="mt-1 pt-1.5 border-t border-border/60 flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
                          <span className="font-semibold text-primary flex items-center gap-1">
                            <Landmark className="h-3 w-3" /> Beneficiary Bank:
                          </span>
                          {beneficiaryBankName && <span>Bank: <strong className="text-foreground">{beneficiaryBankName}</strong></span>}
                          {beneficiaryAccountNo && <span>A/C: <strong className="text-foreground font-mono">{maskAccountNumber(beneficiaryAccountNo)}</strong></span>}
                          {beneficiaryIfsc && <span>IFSC: <strong className="text-foreground font-mono uppercase">{beneficiaryIfsc}</strong></span>}
                        </div>
                      )}
                    </div>

                    {/* 2.2: Category and Sub Type */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {/* Payment Category */}
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <Label className="text-xs font-semibold">Payment Category *</Label>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => { setNewCategoryName(""); setAddCategoryDialogOpen(true); }}
                            className="h-5 px-1.5 text-[11px] font-semibold text-primary hover:bg-primary/10 gap-1"
                          >
                            <Plus className="h-3 w-3" /> Add
                          </Button>
                        </div>
                        <Select 
                          value={paymentCategory} 
                          onValueChange={(val) => {
                            if (val === "__ADD_NEW_CATEGORY__") {
                              setNewCategoryName("");
                              setAddCategoryDialogOpen(true);
                            } else {
                              handlePaymentCategoryChange(val);
                            }
                          }}
                        >
                          <SelectTrigger className="h-9 text-xs bg-background">
                            <SelectValue placeholder="Select Main Category" />
                          </SelectTrigger>
                          <SelectContent className="max-h-[260px] overflow-y-auto">
                            {Object.keys(customCategoryMap).map((cat) => (
                              <SelectItem key={cat} value={cat} className="text-xs font-medium">{cat}</SelectItem>
                            ))}
                            <div className="p-1 border-t border-border mt-1">
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => { setNewCategoryName(""); setAddCategoryDialogOpen(true); }}
                                className="w-full justify-start h-7 text-xs text-primary font-semibold gap-1.5"
                              >
                                <Plus className="h-3.5 w-3.5" /> + Add New Category...
                              </Button>
                            </div>
                          </SelectContent>
                        </Select>
                      </div>

                      {/* Payment Sub Type */}
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <Label className="text-xs font-semibold">Payment Sub Type *</Label>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={!paymentCategory}
                            onClick={() => { setNewSubTypeName(""); setAddSubTypeDialogOpen(true); }}
                            className="h-5 px-1.5 text-[11px] font-semibold text-primary hover:bg-primary/10 gap-1 disabled:opacity-40"
                          >
                            <Plus className="h-3 w-3" /> Add
                          </Button>
                        </div>
                        <Select 
                          value={paymentSubType} 
                          onValueChange={(val) => {
                            if (val === "__ADD_NEW_SUB_TYPE__") {
                              setNewSubTypeName("");
                              setAddSubTypeDialogOpen(true);
                            } else {
                              setPaymentSubType(val);
                              setPaymentLedgerId("");
                            }
                          }}
                          disabled={!paymentCategory}
                        >
                          <SelectTrigger className="h-9 text-xs bg-background">
                            <SelectValue placeholder={paymentCategory ? "Select Sub Type" : "Select Category First"} />
                          </SelectTrigger>
                          <SelectContent className="max-h-[260px] overflow-y-auto">
                            {currentSubTypes.map((st) => (
                              <SelectItem key={st} value={st} className="text-xs">{st}</SelectItem>
                            ))}
                            {paymentCategory && (
                              <div className="p-1 border-t border-border mt-1">
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => { setNewSubTypeName(""); setAddSubTypeDialogOpen(true); }}
                                  className="w-full justify-start h-7 text-xs text-primary font-semibold gap-1.5"
                                >
                                  <Plus className="h-3.5 w-3.5" /> + Add New Sub Type...
                                </Button>
                              </div>
                            )}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>

                    {/* Accounting ledger (Chart of Accounts) for the non-bank side */}
                    {paymentCategory && (
                      <div className="mt-3 max-w-xl">
                        <LedgerAccountSelect
                          ledgers={coaLedgers}
                          value={paymentLedgerId}
                          onChange={setPaymentLedgerId}
                          partyType={paymentPartyType}
                          partyName={paymentHasPartyLedger ? paymentPartyName : undefined}
                          label="Debit Ledger (Particulars)"
                        />
                      </div>
                    )}

                    {/* 2.3: UNPAID INVOICES LISTING (For Selected Vendor) */}
                    {vendorUnpaidInvoices.length > 0 && (() => {
                      const enteredCount = vendorUnpaidInvoices.filter((inv) => Number(invoicePayAmounts[inv.id || inv.invoice_number] || 0) > 0).length;
                      const enteredTotal = vendorUnpaidInvoices.reduce((sum, inv) => sum + (Number(invoicePayAmounts[inv.id || inv.invoice_number]) || 0), 0);
                      return (
                      <div className="mt-2 border rounded-md border-amber-300 dark:border-amber-800/80 bg-amber-50/50 dark:bg-amber-950/20 p-3 space-y-2.5">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div className="flex items-center gap-2 flex-wrap">
                            <FileText className="h-4 w-4 text-amber-600 shrink-0" />
                            <span className="text-xs font-bold text-amber-900 dark:text-amber-300">
                              Unpaid Invoices for {paymentPartyName} ({vendorUnpaidInvoices.length} Pending)
                            </span>
                            {enteredCount > 0 && (
                              <Badge className="bg-emerald-600 hover:bg-emerald-700 text-white font-mono text-[11px] px-2 py-0.5">
                                {enteredCount} Invoice{enteredCount > 1 ? "s" : ""} • ₹{enteredTotal.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                              </Badge>
                            )}
                          </div>
                          <span className="text-[11px] text-muted-foreground">
                            Enter amount in the Amount column to auto-sum below
                          </span>
                        </div>

                        <div className="max-h-56 overflow-y-auto rounded border border-border bg-card shadow-xs">
                          <Table className="text-xs">
                            <TableHeader className="bg-muted/60 sticky top-0 z-10">
                              <TableRow className="h-7 text-[11px] text-muted-foreground">
                                <TableHead className="py-1 px-2 font-semibold">Invoice No</TableHead>
                                <TableHead className="py-1 px-2 font-semibold">Date</TableHead>
                                <TableHead className="py-1 px-2 text-right font-semibold">Invoice Total</TableHead>
                                <TableHead className="py-1 px-2 text-right font-semibold w-36">Amount (₹)</TableHead>
                                <TableHead className="py-1 px-2 text-right font-semibold">Already Paid</TableHead>
                                <TableHead className="py-1 px-2 text-right font-bold text-rose-600">Unpaid Balance</TableHead>
                              </TableRow>
                            </TableHeader>
                            <TableBody>
                              {vendorUnpaidInvoices.map((inv) => {
                                const invKey = inv.id || inv.invoice_number;
                                const enteredStr = invoicePayAmounts[invKey] ?? "";
                                const hasEntered = Number(enteredStr || 0) > 0;
                                const hasPaidBefore = Number(inv.amountPaid || 0) > 0;
                                return (
                                  <TableRow 
                                    key={invKey} 
                                    className={`h-9 hover:bg-muted/50 transition-colors ${hasEntered ? "bg-emerald-50/60 dark:bg-emerald-950/20 font-medium" : ""}`}
                                  >
                                    <TableCell className="py-1 px-2 font-mono font-semibold text-primary">{inv.invoice_number}</TableCell>
                                    <TableCell className="py-1 px-2">{inv.invoice_date}</TableCell>
                                    <TableCell className="py-1 px-2 text-right font-mono">₹{Number(inv.originalAmount).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</TableCell>
                                    <TableCell className="py-1 px-2 text-right">
                                      <Input
                                        type="number"
                                        min={0}
                                        max={inv.outstandingBalance}
                                        step="0.01"
                                        placeholder="0.00"
                                        value={enteredStr}
                                        onChange={(e) => handleInvoicePayAmountChange(inv, e.target.value)}
                                        className="h-7 w-32 ml-auto text-right font-mono text-xs bg-background"
                                      />
                                    </TableCell>
                                    <TableCell className="py-1 px-2 text-right font-mono text-emerald-600">
                                      {hasPaidBefore ? (
                                        <button
                                          type="button"
                                          onClick={() => setPaidHistoryInvoice(inv)}
                                          className="underline decoration-dotted underline-offset-2 font-semibold text-emerald-600 hover:text-emerald-700 cursor-pointer"
                                          title="Click to view payment details"
                                        >
                                          ₹{Number(inv.amountPaid).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                                        </button>
                                      ) : (
                                        <span>₹0.00</span>
                                      )}
                                    </TableCell>
                                    <TableCell className="py-1 px-2 text-right font-mono font-bold text-rose-600 dark:text-rose-400">
                                      ₹{Number(inv.outstandingBalance).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                                    </TableCell>
                                  </TableRow>
                                );
                              })}
                            </TableBody>
                          </Table>
                        </div>
                      </div>
                      );
                    })()}

                  </div>
                </div>

                {/* SECTION 3: AMOUNT & PAYMENT MODE */}
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground border-b border-border pb-1.5 mb-4 flex items-center gap-1.5">
                    <ArrowUpRight className="h-3.5 w-3.5 text-rose-600" /> 3. Amount & Banking Reference
                  </h4>
                  <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                    
                    {/* Amount */}
                    <div className="space-y-1.5 md:col-span-2">
                      <Label className="text-xs font-semibold">Amount (₹) *</Label>
                      <Input 
                        type="number" 
                        placeholder="0.00" 
                        value={paymentAmount} 
                        readOnly={vendorUnpaidInvoices.length > 0}
                        onChange={e => {
                          if (vendorUnpaidInvoices.length > 0) return;
                          setPaymentAmount(e.target.value === "" ? "" : Number(e.target.value));
                        }} 
                        className={`h-9 font-mono font-bold text-foreground text-sm ${
                          vendorUnpaidInvoices.length > 0 ? "bg-muted cursor-not-allowed" : "bg-background"
                        }`}
                      />
                      {vendorUnpaidInvoices.length > 0 && (
                        <p className="text-[10px] text-muted-foreground">
                          Sum of amounts entered in the Unpaid Invoices table above.
                        </p>
                      )}
                      {typeof paymentAmount === "number" && paymentAmount > 0 && (
                        <p className="text-[10px] text-muted-foreground font-mono truncate">
                          {numberToWordsIndian(paymentAmount)}
                        </p>
                      )}
                    </div>

                    {/* Payment Mode */}
                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold">Payment Mode *</Label>
                      <Select value={paymentMode} onValueChange={setPaymentMode}>
                        <SelectTrigger className="h-9 text-xs bg-background">
                          <SelectValue placeholder="Select Mode" />
                        </SelectTrigger>
                        <SelectContent>
                          {PAYMENT_MODES.map((m) => (
                            <SelectItem key={m} value={m} className="text-xs">{m}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    {/* Reference No */}
                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold">Reference / UTR / Cheque No *</Label>
                      <Input 
                        placeholder={getReferencePlaceholder(paymentMode)} 
                        value={paymentReference} 
                        onChange={e => setPaymentReference(e.target.value)} 
                        className="h-9 text-xs font-mono bg-background" 
                      />
                    </div>

                    {/* Project Allocation */}
                    <div className="space-y-1.5 md:col-span-4">
                      <Label className="text-xs font-semibold">Project Allocation (For Project P&L Actual Cost)</Label>
                      <Select 
                        value={paymentProjectId || "none"} 
                        onValueChange={(val) => setPaymentProjectId(val === "none" ? "" : val)}
                      >
                        <SelectTrigger className="h-9 text-xs bg-background">
                          <SelectValue placeholder="Select Project" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none" className="text-xs text-muted-foreground">— General / Administrative Expense —</SelectItem>
                          {dbProjects
                            .filter((p: any) => p && p.id && String(p.id).trim() !== "")
                            .map((p: any) => (
                              <SelectItem key={String(p.id)} value={String(p.id)} className="text-xs">
                                {p.project_code ? `${p.project_code} - ` : ""}{p.project_name}
                              </SelectItem>
                            ))}
                        </SelectContent>
                      </Select>
                    </div>

                  </div>
                </div>

                {/* SECTION 4: PURPOSE */}
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground border-b border-border pb-1.5 mb-4 flex items-center gap-1.5">
                    <FileSpreadsheet className="h-3.5 w-3.5 text-primary" /> 4. Accounting Narration / Purpose
                  </h4>
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold">
                      Purpose / Description (Narration) <span className="text-muted-foreground font-normal">(Optional)</span>
                    </Label>
                    <Textarea 
                      rows={2} 
                      placeholder="e.g. Payment against ABC Steel Suppliers Invoice INV-4582 for reinforcement steel supplied for Project XYZ (Optional)" 
                      value={paymentPurpose} 
                      onChange={e => setPaymentPurpose(e.target.value)} 
                      className="text-xs bg-background" 
                    />
                  </div>
                </div>

                {/* Action Buttons */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-border">
                  <div className="flex items-center gap-2">
                    <Button variant="outline" size="sm" onClick={() => resetPaymentForm()} className="h-9 text-xs">
                      {editingPaymentVoucher ? "Cancel Edit" : "Clear Form"}
                    </Button>
                  </div>

                  <div className="flex items-center gap-2">
                    <Button 
                      size="sm" 
                      onClick={() => handleSaveVoucher("PAYMENT", "Pending")} 
                      className="gap-1.5 h-9 text-xs bg-primary text-primary-foreground font-semibold shadow-xs"
                    >
                      <Save className="h-4 w-4" />
                      {editingPaymentVoucher ? "Update Payment" : "Save Payment"}
                    </Button>
                  </div>
                </div>

              </CardContent>
            </Card>
              </TabsContent>
            </Tabs>
          </div>
        )}

      </div>

      {/* 3. DIALOG: VIEW VOUCHER DETAILS */}
      <Dialog open={!!selectedVoucherForView} onOpenChange={(open) => !open && setSelectedVoucherForView(null)}>
        <DialogContent className="max-w-2xl bg-card border-border shadow-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center justify-between text-base font-bold text-foreground border-b border-border pb-2.5">
              <div className="flex items-center gap-2">
                <Landmark className="h-4 w-4 text-primary" />
                <span>Bank Voucher Details &bull; {selectedVoucherForView?.voucher_no}</span>
              </div>
              {selectedVoucherForView && renderStatusBadge(selectedVoucherForView.status)}
            </DialogTitle>
          </DialogHeader>

          {selectedVoucherForView && (
            <div className="space-y-4 text-xs py-2">
              
              {/* Top Banner */}
              <div className="p-4 rounded-md border border-border bg-muted/20 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                <div>
                  <span className="text-xs text-muted-foreground block">
                    {selectedVoucherForView.voucher_type === "RECEIPT" ? "Bank Receipt (Customer Inflow)" : "Bank Payment (Vendor/Cost Outflow)"}
                  </span>
                  <p className="text-lg font-bold font-mono text-foreground">
                    ₹ {Number(selectedVoucherForView.amount || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                  </p>
                  <p className="text-[11px] italic text-muted-foreground">{numberToWordsIndian(selectedVoucherForView.amount || 0)}</p>
                </div>

                <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3 sm:gap-6 text-left sm:text-right">
                  <div>
                    <span className="text-xs text-muted-foreground block">Transaction Date</span>
                    <span className="font-semibold text-foreground">{formatDateDMY(selectedVoucherForView.transaction_date)}</span>
                  </div>
                  <div className="sm:border-l sm:border-border sm:pl-6">
                    <span className="text-xs text-muted-foreground block">Value Date</span>
                    <span className="font-semibold text-primary font-mono">{formatDateDMY(selectedVoucherForView.valid_date || selectedVoucherForView.transaction_date)}</span>
                  </div>
                </div>
              </div>

              {/* Grid Metadata */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-md border border-border">
                <div>
                  <span className="text-muted-foreground block text-[11px]">Bank Account:</span>
                  <span className="font-bold text-foreground">
                    {selectedVoucherForView.bank_name} {selectedVoucherForView.account_number ? `(${maskAccountNumber(selectedVoucherForView.account_number)})` : ""}
                  </span>
                </div>

                <div>
                  <span className="text-muted-foreground block text-[11px]">
                    {selectedVoucherForView.voucher_type === "RECEIPT" ? "Received From (Party):" : "Paid To (Vendor / Beneficiary):"}
                  </span>
                  <span className="font-bold text-foreground">{selectedVoucherForView.party_name}</span>
                </div>

                <div>
                  <span className="text-muted-foreground block text-[11px]">Payment Mode & Reference:</span>
                  <span className="font-mono text-foreground font-semibold">{selectedVoucherForView.payment_mode} • {selectedVoucherForView.reference_no || "—"}</span>
                </div>

                <div>
                  <span className="text-muted-foreground block text-[11px]">Project / Cost Centre:</span>
                  <span className="font-medium text-foreground">{selectedVoucherForView.project_name || selectedVoucherForView.cost_centre_name || "General / Corporate"}</span>
                </div>

                <div>
                  <span className="text-muted-foreground block text-[11px]">Accounting Ledger:</span>
                  <span className="font-medium text-foreground">{selectedVoucherForView.accounting_ledger_name || selectedVoucherForView.bank_name}</span>
                </div>

                {(selectedVoucherForView.payment_category || selectedVoucherForView.payment_sub_type) && (
                  <div className="col-span-1 sm:col-span-2">
                    <span className="text-muted-foreground block text-[11px]">Category & Sub Type:</span>
                    <span className="font-medium text-foreground">{selectedVoucherForView.payment_category} &bull; {selectedVoucherForView.payment_sub_type}</span>
                  </div>
                )}

                {selectedVoucherForView.invoice_reference && (
                  <div className="col-span-1 sm:col-span-2">
                    <span className="text-muted-foreground block text-[11px]">Invoice Reference:</span>
                    <span className="font-mono text-foreground">{selectedVoucherForView.invoice_reference}</span>
                  </div>
                )}

                <div className="col-span-1 sm:col-span-2">
                  <span className="text-muted-foreground block text-[11px]">Purpose / Narration:</span>
                  <p className="font-medium text-foreground bg-background p-2 rounded-sm border border-border/70 mt-0.5">
                    {selectedVoucherForView.purpose || "—"}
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
                      {getReconciledClearanceDate(selectedVoucherForView) || "Pending"}
                    </span>
                  </div>
                  <div>
                    <span className="text-muted-foreground block">Approved / Reconciled By:</span>
                    <span className="font-semibold text-foreground">{selectedVoucherForView.approved_by || selectedVoucherForView.reconciled_by || "Pending"}</span>
                  </div>
                  <div>
                    <span className="text-muted-foreground block">Created At:</span>
                    <span className="text-foreground">{formatDateDMY(selectedVoucherForView.created_at)}</span>
                  </div>
                </div>
                {selectedVoucherForView.approval_notes && (
                  <p className="text-[11px] mt-1 italic text-emerald-800 dark:text-emerald-300">
                    Notes: "{selectedVoucherForView.approval_notes}"
                  </p>
                )}
              </div>

              {selectedVoucherForView.cancellation_reason && (
                <div className="p-2.5 bg-rose-500/10 border border-rose-500/20 text-rose-700 dark:text-rose-400 rounded-sm text-xs">
                  <span className="font-bold">Cancellation Reason:</span> {selectedVoucherForView.cancellation_reason}
                </div>
              )}

            </div>
          )}

          <DialogFooter className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
            <div className="flex items-center gap-2">
              {/* Edit Button (locked after Reconciled) */}
              {selectedVoucherForView && selectedVoucherForView.status !== "Reconciled" && selectedVoucherForView.status !== "Posted" && (
                <Button 
                  size="sm" 
                  variant="outline" 
                  onClick={() => {
                    const v = selectedVoucherForView;
                    setSelectedVoucherForView(null);
                    if (v.voucher_type === "RECEIPT") {
                      handleStartEditReceipt(v);
                    } else {
                      handleStartEditPayment(v);
                    }
                  }} 
                  className="gap-1.5 h-9 text-xs"
                >
                  <Edit3 className="h-3.5 w-3.5" /> Edit Voucher
                </Button>
              )}

              {/* Print Slip Button */}
              {selectedVoucherForView && (
                <Button 
                  size="sm" 
                  variant="outline" 
                  onClick={() => {
                    const v = selectedVoucherForView;
                    setSelectedVoucherForView(null);
                    setSelectedVoucherForPrint(v);
                  }} 
                  className="gap-1.5 h-9 text-xs"
                >
                  <Printer className="h-3.5 w-3.5" /> Print Slip
                </Button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <Button size="sm" variant="ghost" onClick={() => setSelectedVoucherForView(null)} className="h-9 text-xs">
                Close
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 4. DIALOG: PRINT VOUCHER SLIP */}
      <Dialog open={!!selectedVoucherForPrint} onOpenChange={(open) => !open && setSelectedVoucherForPrint(null)}>
        <DialogContent className="max-w-2xl bg-card border-border shadow-2xl print:p-0">
          <DialogHeader>
            <DialogTitle className="flex items-center justify-between text-base font-bold text-foreground">
              <span>Bank Voucher Slip</span>
              <Button size="sm" onClick={() => window.print()} className="gap-1.5 h-8 text-xs bg-primary text-primary-foreground">
                <Printer className="h-3.5 w-3.5" /> Print
              </Button>
            </DialogTitle>
          </DialogHeader>

          {selectedVoucherForPrint && (
            <div className="p-6 border border-zinc-900 bg-white text-zinc-900 font-sans space-y-4 rounded-sm">
              
              {/* Slip Header */}
              <div className="border-b-2 border-zinc-900 pb-3 flex justify-between items-start">
                <div>
                  <h2 className="text-lg font-bold tracking-tight">VME PRECAST PRODUCTS</h2>
                  <p className="text-[11px] text-zinc-600">Plot No: 104 & 105, SIDCO Women Industrial Park, Kattur, Thirumullaivoyal, Chennai - 600062</p>
                  <p className="text-[11px] text-zinc-600 font-mono">GSTIN: 33AAECV0001Z1Z5 &bull; PAN: AAECV0001Z</p>
                </div>
                <div className="text-right">
                  <span className="inline-block px-3 py-1 bg-zinc-900 text-white font-mono font-bold text-xs uppercase tracking-wider rounded-xs">
                    {selectedVoucherForPrint.voucher_type === "RECEIPT" ? "BANK RECEIPT VOUCHER" : "BANK PAYMENT VOUCHER"}
                  </span>
                  <div className="mt-1 font-mono font-bold text-sm">{selectedVoucherForPrint.voucher_no}</div>
                  <div className="text-[11px] text-zinc-600">Date: {formatDateDMY(selectedVoucherForPrint.transaction_date)}</div>
                  <div className="mt-0.5 text-[10px] font-semibold uppercase text-emerald-800">
                    Status: {selectedVoucherForPrint.status}
                  </div>
                </div>
              </div>

              {/* Bank & Party Info Grid */}
              <table className="w-full text-xs border-collapse border border-zinc-900">
                <tbody>
                  <tr className="border-b border-zinc-900">
                    <td className="w-1/3 p-2 font-bold bg-zinc-100 border-r border-zinc-900">Bank Account</td>
                    <td className="p-2 font-medium">{selectedVoucherForPrint.bank_name} {selectedVoucherForPrint.account_number ? `(${maskAccountNumber(selectedVoucherForPrint.account_number)})` : ""}</td>
                  </tr>
                  <tr className="border-b border-zinc-900">
                    <td className="p-2 font-bold bg-zinc-100 border-r border-zinc-900">
                      {selectedVoucherForPrint.voucher_type === "RECEIPT" ? "Received From (Party)" : "Paid To (Payee)"}
                    </td>
                    <td className="p-2 font-bold">{selectedVoucherForPrint.party_name}</td>
                  </tr>
                  <tr className="border-b border-zinc-900">
                    <td className="p-2 font-bold bg-zinc-100 border-r border-zinc-900">Mode & Reference No</td>
                    <td className="p-2 font-mono">{selectedVoucherForPrint.payment_mode} &bull; Ref: {selectedVoucherForPrint.reference_no}</td>
                  </tr>
                  {selectedVoucherForPrint.payment_category && (
                    <tr className="border-b border-zinc-900">
                      <td className="p-2 font-bold bg-zinc-100 border-r border-zinc-900">Payment Category & Sub-Type</td>
                      <td className="p-2">{selectedVoucherForPrint.payment_category} &bull; {selectedVoucherForPrint.payment_sub_type}</td>
                    </tr>
                  )}
                  {selectedVoucherForPrint.accounting_ledger_name && (
                    <tr className="border-b border-zinc-900">
                      <td className="p-2 font-bold bg-zinc-100 border-r border-zinc-900">Debit / Credit Ledger</td>
                      <td className="p-2 font-semibold">{selectedVoucherForPrint.accounting_ledger_name}</td>
                    </tr>
                  )}
                  {selectedVoucherForPrint.project_name && (
                    <tr className="border-b border-zinc-900">
                      <td className="p-2 font-bold bg-zinc-100 border-r border-zinc-900">Cost Centre / Project</td>
                      <td className="p-2">{selectedVoucherForPrint.project_name} {selectedVoucherForPrint.cost_centre_name ? `(${selectedVoucherForPrint.cost_centre_name})` : ""}</td>
                    </tr>
                  )}
                  <tr className="border-b border-zinc-900 bg-zinc-50">
                    <td className="p-2 font-bold text-sm border-r border-zinc-900">Voucher Amount</td>
                    <td className="p-2 font-mono font-bold text-base">
                      ₹ {Number(selectedVoucherForPrint.amount).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                    </td>
                  </tr>
                  <tr className="border-b border-zinc-900">
                    <td className="p-2 font-bold bg-zinc-100 border-r border-zinc-900">Amount in Words</td>
                    <td className="p-2 font-medium italic">{numberToWordsIndian(selectedVoucherForPrint.amount)}</td>
                  </tr>
                  <tr>
                    <td className="p-2 font-bold bg-zinc-100 border-r border-zinc-900">Narration / Purpose</td>
                    <td className="p-2">{selectedVoucherForPrint.purpose}</td>
                  </tr>
                </tbody>
              </table>

              {/* Signatures */}
              <div className="grid grid-cols-3 gap-4 pt-12 text-center text-xs border-t border-zinc-900 mt-8">
                <div>
                  <div className="border-t border-zinc-400 pt-1 font-semibold">Prepared By</div>
                  <div className="text-[10px] text-zinc-500">{selectedVoucherForPrint.created_by || "Accounts Clerk"}</div>
                </div>
                <div>
                  <div className="border-t border-zinc-400 pt-1 font-semibold">Verified / Approved By</div>
                  <div className="text-[10px] text-zinc-500">{selectedVoucherForPrint.approved_by || selectedVoucherForPrint.reconciled_by || "Accounting Head"}</div>
                </div>
                <div>
                  <div className="border-t border-zinc-400 pt-1 font-semibold">Authorized Signatory</div>
                  <div className="text-[10px] text-zinc-500">For VME Precast Products</div>
                </div>
              </div>

            </div>
          )}

          <DialogFooter className="border-t border-border pt-3 print:hidden">
            <Button size="sm" variant="outline" onClick={() => setSelectedVoucherForPrint(null)} className="h-9 text-xs">
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 5. DIALOG: CANCEL VOUCHER CONFIRMATION */}
      <Dialog open={!!cancelModalVoucher} onOpenChange={(open) => !open && setCancelModalVoucher(null)}>
        <DialogContent className="max-w-md bg-card border-border shadow-xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-bold text-destructive">
              <Ban className="h-4 w-4" /> Cancel Voucher &bull; {cancelModalVoucher?.voucher_no}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            <p className="text-muted-foreground">
              Cancelling this voucher will reverse its effect on live bank balances and project actual costs. The voucher will remain in audit history with status <strong className="text-destructive">Cancelled</strong>.
            </p>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Reason for Cancellation *</Label>
              <Textarea 
                placeholder="e.g. Cheque bounced / incorrect payee selected / duplicate voucher entry" 
                value={cancellationReason} 
                onChange={e => setCancellationReason(e.target.value)} 
                className="text-xs bg-background" 
                rows={3} 
              />
            </div>
          </div>

          <DialogFooter className="gap-2 border-t border-border pt-3">
            <Button size="sm" variant="outline" onClick={() => setCancelModalVoucher(null)} className="h-9 text-xs">
              Back
            </Button>
            <Button size="sm" variant="destructive" onClick={handleConfirmCancel} className="gap-1.5 h-9 text-xs font-semibold">
              <Ban className="h-3.5 w-3.5" /> Confirm Cancellation
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ADD CUSTOM PAYMENT CATEGORY DIALOG */}
      <Dialog open={addCategoryDialogOpen} onOpenChange={setAddCategoryDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold flex items-center gap-2">
              <Plus className="h-4 w-4 text-primary" /> Add New Payment Category
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2 text-xs">
            <p className="text-xs text-muted-foreground">
              Add a custom category name to the payment classification dropdown list.
            </p>
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">New Category Name *</Label>
              <Input
                placeholder="e.g. Legal & Statutory, Marketing Expense, Insurance"
                value={newCategoryName}
                onChange={e => setNewCategoryName(e.target.value)}
                onKeyDown={e => { if (e.key === "Enter") handleCreateCategory(); }}
                className="h-9 text-xs bg-background"
                autoFocus
              />
            </div>
          </div>
          <DialogFooter className="gap-2 border-t border-border pt-3">
            <Button size="sm" variant="outline" onClick={() => setAddCategoryDialogOpen(false)} className="h-9 text-xs">
              Cancel
            </Button>
            <Button size="sm" onClick={handleCreateCategory} className="gap-1.5 h-9 text-xs font-semibold bg-primary text-primary-foreground">
              <Plus className="h-3.5 w-3.5" /> Save Category
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ADD CUSTOM PAYMENT SUB-TYPE DIALOG */}
      {/* Already Paid Invoice Payment History Dialog */}
      <Dialog open={!!paidHistoryInvoice} onOpenChange={(open) => !open && setPaidHistoryInvoice(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold flex items-center gap-2">
              <FileText className="h-4 w-4 text-emerald-600" />
              Payment History — {paidHistoryInvoice?.invoice_number}
            </DialogTitle>
          </DialogHeader>
          {paidHistoryInvoice && (() => {
            const invoiceAllocs = billAllocations.filter(
              (a) =>
                (paidHistoryInvoice.id && a.invoice_id === paidHistoryInvoice.id) ||
                (paidHistoryInvoice.invoice_number && a.invoice_number === paidHistoryInvoice.invoice_number)
            );
            return (
              <div className="space-y-3 py-1 text-xs">
                <div className="grid grid-cols-3 gap-2 rounded-md border border-border bg-muted/40 p-2.5">
                  <div>
                    <div className="text-[10px] text-muted-foreground">Invoice Total</div>
                    <div className="font-mono font-bold">
                      ₹{Number(paidHistoryInvoice.originalAmount || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-muted-foreground">Already Paid</div>
                    <div className="font-mono font-bold text-emerald-600">
                      ₹{Number(paidHistoryInvoice.amountPaid || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                    </div>
                  </div>
                  <div>
                    <div className="text-[10px] text-muted-foreground">Unpaid Balance</div>
                    <div className="font-mono font-bold text-rose-600">
                      ₹{Number(paidHistoryInvoice.outstandingBalance || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                    </div>
                  </div>
                </div>

                {invoiceAllocs.length > 0 ? (
                  <div className="max-h-60 overflow-y-auto rounded border border-border">
                    <Table className="text-xs">
                      <TableHeader className="bg-muted/60">
                        <TableRow className="h-7 text-[11px] text-muted-foreground">
                          <TableHead className="py-1 px-2 w-10 text-center">S.No</TableHead>
                          <TableHead className="py-1 px-2">Voucher No</TableHead>
                          <TableHead className="py-1 px-2">Date</TableHead>
                          <TableHead className="py-1 px-2 text-right">Paid Amount (₹)</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {invoiceAllocs.map((alloc, idx) => (
                          <TableRow key={alloc.id || idx} className="h-8">
                            <TableCell className="py-1 px-2 text-center font-mono">{idx + 1}</TableCell>
                            <TableCell className="py-1 px-2 font-mono font-semibold text-primary">
                              {alloc.payment_voucher_no || alloc.payment_voucher_id || "—"}
                            </TableCell>
                            <TableCell className="py-1 px-2">{alloc.allocation_date || "—"}</TableCell>
                            <TableCell className="py-1 px-2 text-right font-mono font-semibold text-emerald-600">
                              ₹{Number(alloc.allocated_amount || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                ) : (
                  <p className="text-center text-muted-foreground py-4">No individual payment allocation records found.</p>
                )}
              </div>
            );
          })()}
          <DialogFooter className="border-t border-border pt-3">
            <Button size="sm" variant="outline" onClick={() => setPaidHistoryInvoice(null)} className="h-8 text-xs">
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={addSubTypeDialogOpen} onOpenChange={setAddSubTypeDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold flex items-center gap-2">
              <Plus className="h-4 w-4 text-primary" /> Add Sub-Type under {paymentCategory || "Category"}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2 text-xs">
            <p className="text-xs text-muted-foreground">
              Add a specialized sub-type specifically under <strong className="text-foreground">{paymentCategory}</strong>.
            </p>
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">New Sub-Type Name *</Label>
              <Input
                placeholder="e.g. Factory License Fee, Court Documentation, Site Survey"
                value={newSubTypeName}
                onChange={e => setNewSubTypeName(e.target.value)}
                onKeyDown={e => { if (e.key === "Enter") handleCreateSubType(); }}
                className="h-9 text-xs bg-background"
                autoFocus
              />
            </div>
          </div>
          <DialogFooter className="gap-2 border-t border-border pt-3">
            <Button size="sm" variant="outline" onClick={() => setAddSubTypeDialogOpen(false)} className="h-9 text-xs">
              Cancel
            </Button>
            <Button size="sm" onClick={handleCreateSubType} className="gap-1.5 h-9 text-xs font-semibold bg-primary text-primary-foreground">
              <Plus className="h-3.5 w-3.5" /> Save Sub-Type
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

    </div>
  );
}
