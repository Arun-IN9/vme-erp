// src/routes/accounts.vendor-ledger.tsx
// Master Vendor Ledger & Statement of Accounts Module for VME Precast ERP

import { createFileRoute } from "@tanstack/react-router";
import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Building2,
  Receipt,
  CreditCard,
  FileSpreadsheet,
  Printer,
  Search,
  Scale,
  Calendar,
  Layers,
  ChevronRight,
  TrendingDown,
  TrendingUp,
  Clock,
  Briefcase,
  SlidersHorizontal,
  ChevronLeft,
  X,
  FileText,
  Eye,
  AlertCircle,
  HelpCircle,
  ShoppingCart,
  Percent,
} from "lucide-react";
import { exportRowsToExcel } from "@/lib/excel";
import { DateRangePicker } from "@/components/ui/date-range-picker";
import { DateRange } from "react-day-picker";
import { format } from "date-fns";
import { Vendor } from "@/routes/vendor-master";
import {
  TaxInvoice,
  ConsolidatedOrder,
  BillPaymentAllocation,
  CreditDebitNote,
  fetchTaxInvoices,
  fetchConsolidatedOrders,
  fetchBillAllocations,
  fetchCreditDebitNotes,
} from "@/lib/purchase-module-types";
import { BankVoucher } from "@/lib/bank-voucher-types";
import {
  VendorLedgerTransaction,
  VendorBillWithAgeing,
  VendorPoSummary,
  VendorFinancialSummary,
  VendorOpeningBalance,
  MATERIAL_CATEGORIES,
  computeVendorLedgerData,
  fetchBankPaymentVouchers,
  formatINR,
  formatDateDMY,
  saveVendorOpeningBalance,
  getStoredVendorOpeningBalances,
  isVendorMatch,
  doesOrderMatchItem,
  doesInvoiceMatchItem,
} from "@/lib/vendor-ledger-types";

export const Route = createFileRoute("/accounts/vendor-ledger")({
  head: () => ({
    meta: [
      { title: "Master Vendor Ledger · Precast ERP" },
      {
        name: "description",
        content: "Master Vendor Ledger: Purchase Orders, Vendor Bills, Bank Payments, Running Balance, TDS, and Bill-by-Bill Ageing Tracking.",
      },
    ],
  }),
  component: MasterVendorLedgerPage,
});

export function MasterVendorLedgerPage() {
  // ==========================================
  // 1. DATA QUERIES (ZERO MOCKS - LIVE DATABASE)
  // ==========================================

  // (a) Vendors from site_daily_suppliers
  const { data: vendors = [], isLoading: isLoadingVendors } = useQuery<Vendor[]>({
    queryKey: ["site_daily_suppliers_for_ledger"],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("site_daily_suppliers")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) {
        toast.error(`Failed to load vendors: ${error.message}`);
        return [];
      }
      return (data || []).map((row: any) => ({
        ...row,
        vendor_id: row.vendor_id || (row.id ? `VND-${row.id.substring(0, 4).toUpperCase()}` : "VND-0000"),
        vendor_name: row.vendor_name || row.contact_person || row.name || "Vendor",
        company_name: row.company_name || row.name || "Vendor",
        vendor_type: row.vendor_type || "Business",
        mobile: row.mobile || row.phone || "",
        email: row.email || "",
        address: row.address || "",
        city: row.city || "",
        state: row.state || "",
        pincode: row.pincode || "",
        gst_no: row.gst_no || row.gst_details || "",
        pan_no: row.pan_no || "",
        credit_limit: Number(row.credit_limit || 0),
        payment_terms: row.payment_terms || "100% After Delivery",
        status: row.status || "Active",
      }));
    },
  });

  // (b) Purchase Orders (Open & Close POs)
  const { data: allOrders = [], isLoading: isLoadingOrders } = useQuery<ConsolidatedOrder[]>({
    queryKey: ["vme_orders_for_vendor_ledger"],
    queryFn: fetchConsolidatedOrders,
  });

  // (c) Vendor Bills / Tax Invoices
  const { data: allInvoices = [], isLoading: isLoadingInvoices } = useQuery<TaxInvoice[]>({
    queryKey: ["vme_tax_invoices_for_vendor_ledger"],
    queryFn: fetchTaxInvoices,
  });

  // (d) Bill Payment Allocations
  const { data: allAllocations = [] } = useQuery<BillPaymentAllocation[]>({
    queryKey: ["vme_bill_allocations_for_vendor_ledger"],
    queryFn: fetchBillAllocations,
  });

  // (e) Credit & Debit Notes
  const { data: allNotes = [] } = useQuery<CreditDebitNote[]>({
    queryKey: ["vme_notes_for_vendor_ledger"],
    queryFn: fetchCreditDebitNotes,
  });

  // (f) Bank Payment Vouchers
  const { data: allBankPayments = [] } = useQuery<BankVoucher[]>({
    queryKey: ["vme_bank_payments_for_vendor_ledger"],
    queryFn: fetchBankPaymentVouchers,
  });

  // ==========================================
  // 2. STATE MANAGEMENT & FILTERS
  // ==========================================

  const [selectedVendorId, setSelectedVendorId] = useState<string>("SELECT_VENDOR");
  const [vendorSearchQuery, setVendorSearchQuery] = useState("");
  
  // Date Range filter (Unified single picker as used in HR modules)
  const [dateRange, setDateRange] = useState<DateRange | undefined>(undefined);

  // Material / Item Filter
  const [itemFilter, setItemFilter] = useState<string>("ALL");

  const startDate = useMemo(() => {
    return dateRange?.from ? format(dateRange.from, "yyyy-MM-dd") : undefined;
  }, [dateRange]);

  const endDate = useMemo(() => {
    return dateRange?.to ? format(dateRange.to, "yyyy-MM-dd") : undefined;
  }, [dateRange]);

  // Tab & Transaction Type filters
  const [activeTab, setActiveTab] = useState<"statement" | "bills" | "pos" | "payments" | "tds">("statement");
  const [txTypeFilter, setTxTypeFilter] = useState<string>("ALL");
  const [billStatusFilter, setBillStatusFilter] = useState<string>("ALL");
  const [poTypeFilter, setPoTypeFilter] = useState<"ALL" | "OPEN" | "CLOSE">("ALL");
  const [ageingBucketFilter, setAgeingBucketFilter] = useState<string>("ALL");

  // Modals
  const [isOpeningBalanceModalOpen, setIsOpeningBalanceModalOpen] = useState(false);
  const [obFormAmount, setObFormAmount] = useState<string>("");
  const [obFormNature, setObFormNature] = useState<"CREDIT" | "DEBIT">("CREDIT");
  const [obFormDate, setObFormDate] = useState<string>("2026-04-01");
  const [obFormFy, setObFormFy] = useState<string>("2026-2027");
  const [obFormRemarks, setObFormRemarks] = useState<string>("");

  const [viewTxModal, setViewTxModal] = useState<VendorLedgerTransaction | null>(null);
  const [selectedPoForView, setSelectedPoForView] = useState<VendorPoSummary | null>(null);
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);

  // Active vendor resolution: null when SELECT_VENDOR or ALL_VENDORS
  const activeVendor = useMemo(() => {
    if (!vendors || vendors.length === 0) return null;
    if (!selectedVendorId || selectedVendorId === "SELECT_VENDOR" || selectedVendorId === "ALL_VENDORS") {
      return null;
    }
    return vendors.find((v) => v.id === selectedVendorId || v.vendor_id === selectedVendorId) || null;
  }, [vendors, selectedVendorId]);

  // Compute Master Ledger Data:
  // - If a specific vendor is selected: computes for that vendor.
  // - If ALL_VENDORS is selected: computes across all vendors.
  // - If SELECT_VENDOR is selected and itemFilter !== "ALL": computes for matching items across all vendors!
  // - If SELECT_VENDOR and itemFilter === "ALL": returns null to prompt vendor/item selection.
  const ledgerResult = useMemo(() => {
    const shouldCompute = Boolean(activeVendor) || selectedVendorId === "ALL_VENDORS" || itemFilter !== "ALL";
    if (!shouldCompute) return null;

    return computeVendorLedgerData(
      activeVendor,
      allOrders,
      allInvoices,
      allAllocations,
      allNotes,
      allBankPayments,
      {
        startDate,
        endDate,
        poTypeFilter,
        itemFilter,
      }
    );
  }, [activeVendor, selectedVendorId, allOrders, allInvoices, allAllocations, allNotes, allBankPayments, startDate, endDate, poTypeFilter, itemFilter]);

  // Identify which vendors match the currently active item filter
  const vendorsMatchingItem = useMemo(() => {
    if (itemFilter === "ALL" || !vendors || vendors.length === 0) return [];
    return vendors.filter((v) => {
      const hasOrder = allOrders.some(
        (o) =>
          (isVendorMatch(v, o.party_name, o.party_id, o.party_gst) ||
           isVendorMatch(v, o.party_name, undefined, o.vendor_pan)) &&
          doesOrderMatchItem(o, itemFilter)
      );
      const hasBill = allInvoices.some(
        (inv) =>
          isVendorMatch(v, inv.vendor_name, inv.vendor_id, inv.vendor_gst) &&
          doesInvoiceMatchItem(inv, itemFilter)
      );
      return hasOrder || hasBill;
    });
  }, [vendors, allOrders, allInvoices, itemFilter]);

  // Extract distinct item names for the active vendor from both Purchase Orders and Bills
  // When no vendor is active, extracts from all orders & bills in the system
  const distinctVendorItemNames = useMemo(() => {
    const set = new Set<string>();

    // 1. Primary: Extract from Purchase Orders table
    const ordersToScan = activeVendor
      ? allOrders.filter((o) =>
          isVendorMatch(activeVendor, o.party_name, o.party_id, o.party_gst) ||
          isVendorMatch(activeVendor, o.party_name, undefined, o.vendor_pan)
        )
      : allOrders;

    ordersToScan.forEach((o) => {
      o.items?.forEach((it) => {
        const name = (it.item_name || it.work_type_name || it.specification || it.description || "").trim();
        if (
          name &&
          name.length > 2 &&
          !name.toLowerCase().includes("procured supply") &&
          !name.toLowerCase().includes("material / service") &&
          !name.toLowerCase().includes("material supply")
        ) {
          set.add(name);
        }
      });
    });

    // 2. Also extract from all Bills
    const billsToScan = activeVendor
      ? allInvoices.filter((inv) =>
          isVendorMatch(activeVendor, inv.vendor_name, inv.vendor_id, inv.vendor_gst)
        )
      : allInvoices;

    billsToScan.forEach((b) => {
      b.items?.forEach((it) => {
        const name = (it.item_name || it.description || it.specification || "").trim();
        if (
          name &&
          name.length > 2 &&
          !name.toLowerCase().includes("procured supply") &&
          !name.toLowerCase().includes("material / service") &&
          !name.toLowerCase().includes("material supply")
        ) {
          set.add(name);
        }
      });
    });

    return Array.from(set);
  }, [activeVendor, allOrders, allInvoices]);

  // Filtered transactions for Tab 1
  const filteredTransactions = useMemo(() => {
    if (!ledgerResult) return [];
    let list = ledgerResult.transactions;

    // Transaction type filter
    if (txTypeFilter !== "ALL") {
      list = list.filter((tx) => tx.transaction_type === txTypeFilter);
    }

    return list;
  }, [ledgerResult, txTypeFilter]);

  // Filtered Bills for Tab 2
  const filteredBills = useMemo(() => {
    if (!ledgerResult) return [];
    let list = ledgerResult.bills;

    if (billStatusFilter !== "ALL") {
      list = list.filter((b) => b.payment_status === billStatusFilter);
    }

    if (ageingBucketFilter !== "ALL") {
      if (ageingBucketFilter === "OVERDUE") {
        list = list.filter((b) => b.is_overdue);
      } else {
        list = list.filter((b) => b.ageing_bucket === ageingBucketFilter);
      }
    }

    if (poTypeFilter === "OPEN") {
      list = list.filter((b) => b.po_type === "Open PO");
    } else if (poTypeFilter === "CLOSE") {
      list = list.filter((b) => b.po_type === "Close PO");
    }

    return list;
  }, [ledgerResult, billStatusFilter, ageingBucketFilter, poTypeFilter]);

  // Grand totals across all tables in Vendor Ledger
  const billsTotals = useMemo(() => {
    return filteredBills.reduce(
      (acc, b) => {
        const taxable = b.taxable_subtotal || 0;
        const gst = (b.total_cgst || 0) + (b.total_sgst || 0) + (b.total_igst || 0);
        const total = b.total_invoice_value || 0;
        const debitNotes = b.debit_notes_total || 0;
        const paid = b.paid_amount || 0;
        const balance = b.outstanding_balance || 0;
        return {
          taxable: acc.taxable + taxable,
          gst: acc.gst + gst,
          total: acc.total + total,
          debitNotes: acc.debitNotes + debitNotes,
          paid: acc.paid + paid,
          balance: acc.balance + balance,
        };
      },
      { taxable: 0, gst: 0, total: 0, debitNotes: 0, paid: 0, balance: 0 }
    );
  }, [filteredBills]);

  const txTotals = useMemo(() => {
    return filteredTransactions.reduce(
      (acc, tx) => ({
        debit: acc.debit + (tx.debit || 0),
        credit: acc.credit + (tx.credit || 0),
      }),
      { debit: 0, credit: 0 }
    );
  }, [filteredTransactions]);

  const closingTx = filteredTransactions.length > 0 ? filteredTransactions[filteredTransactions.length - 1] : null;
  const closingBalance = closingTx ? closingTx.running_balance : (ledgerResult?.summary.current_outstanding_balance ?? 0);
  const closingNature = closingTx ? closingTx.balance_nature : (ledgerResult?.summary.running_balance_nature ?? "Nil");

  const poTotals = useMemo(() => {
    if (!ledgerResult?.purchase_orders) {
      return { poAmount: 0, billed: 0, paid: 0, unbilled: 0, outstanding: 0 };
    }
    return ledgerResult.purchase_orders.reduce(
      (acc, po) => ({
        poAmount: acc.poAmount + (po.po_amount || 0),
        billed: acc.billed + (po.total_billed_amount || 0),
        paid: acc.paid + (po.total_paid_amount || 0),
        unbilled: acc.unbilled + (po.balance_to_bill || 0),
        outstanding: acc.outstanding + (po.outstanding_balance || 0),
      }),
      { poAmount: 0, billed: 0, paid: 0, unbilled: 0, outstanding: 0 }
    );
  }, [ledgerResult?.purchase_orders]);

  const paymentTotals = useMemo(() => {
    if (!ledgerResult?.payments) return 0;
    return ledgerResult.payments.reduce((sum, p) => sum + (p.amount || 0), 0);
  }, [ledgerResult?.payments]);

  // ==========================================
  // 3. HANDLERS & EXPORTS
  // ==========================================

  const handleOpenObModal = () => {
    if (!activeVendor) {
      toast.info("Please select a specific vendor / supplier first to configure Opening Balance.");
      return;
    }
    const stored = getStoredVendorOpeningBalances();
    const curr = stored[activeVendor.id];
    if (curr) {
      setObFormAmount(String(curr.amount || 0));
      setObFormNature(curr.balance_type);
      setObFormDate(curr.as_on_date || "2026-04-01");
      setObFormFy(curr.financial_year || "2026-2027");
      setObFormRemarks(curr.remarks || "");
    } else {
      setObFormAmount("0");
      setObFormNature("CREDIT");
      setObFormDate("2026-04-01");
      setObFormFy("2026-2027");
      setObFormRemarks("");
    }
    setIsOpeningBalanceModalOpen(true);
  };

  const handleSaveOpeningBalance = () => {
    if (!activeVendor) return;
    const num = parseFloat(obFormAmount);
    if (isNaN(num) || num < 0) {
      toast.error("Please enter a valid opening balance amount.");
      return;
    }

    const ob: VendorOpeningBalance = {
      vendor_id: activeVendor.id,
      vendor_name: activeVendor.company_name || activeVendor.vendor_name,
      financial_year: obFormFy,
      as_on_date: obFormDate,
      balance_type: obFormNature,
      amount: num,
      remarks: obFormRemarks || `Opening Balance (${obFormNature === "CREDIT" ? "Payable" : "Advance"})`,
      updated_at: new Date().toISOString(),
    };

    saveVendorOpeningBalance(ob);
    toast.success(`Opening balance of ${formatINR(num)} (${obFormNature}) updated!`);
    setIsOpeningBalanceModalOpen(false);
  };

  const handleExportStatementExcel = () => {
    if (!ledgerResult) return;

    const vendorFileLabel = activeVendor
      ? (activeVendor.company_name || activeVendor.vendor_name).replace(/[^a-zA-Z0-9]/g, "_")
      : "Consolidated_Vendors";
    const dateStr = new Date().toISOString().split("T")[0];

    if (activeTab === "bills") {
      const excelColumns = [
        { header: "S.No", key: "sno" },
        { header: "Bill Date", key: "bill_date" },
        { header: "Bill Number", key: "bill_no" },
        { header: "PO Reference", key: "po_ref" },
        { header: "PO Type", key: "po_type" },
        { header: "Item / Scope", key: "items" },
        { header: "Taxable (₹)", key: "taxable" },
        { header: "GST (₹)", key: "gst" },
        { header: "Bill Total (₹)", key: "total" },
        { header: "Debit Note (₹)", key: "debit_note" },
        { header: "Paid Amount (₹)", key: "paid" },
        { header: "Balance Due (₹)", key: "balance" },
        { header: "Due Date", key: "due_date" },
        { header: "Ageing (Days)", key: "ageing" },
        { header: "Status", key: "status" },
      ];

      const rows: any[] = filteredBills.map((b, idx) => ({
        sno: idx + 1,
        bill_date: formatDateDMY(b.invoice_date),
        bill_no: b.invoice_number,
        po_ref: b.po_number || "Direct",
        po_type: b.po_type,
        items: b.items_summary || "Material Supply",
        taxable: b.taxable_subtotal,
        gst: (b.total_cgst || 0) + (b.total_sgst || 0) + (b.total_igst || 0),
        total: b.total_invoice_value,
        debit_note: b.debit_notes_total || 0,
        paid: b.paid_amount || 0,
        balance: b.outstanding_balance,
        due_date: formatDateDMY(b.effective_due_date),
        ageing: b.ageing_days,
        status: b.payment_status,
      }));

      // Append Grand Total Row
      rows.push({
        sno: "TOTAL",
        bill_date: "",
        bill_no: "",
        po_ref: "",
        po_type: "",
        items: `Grand Total (${filteredBills.length} Bills)`,
        taxable: billsTotals.taxable,
        gst: billsTotals.gst,
        total: billsTotals.total,
        debit_note: billsTotals.debitNotes,
        paid: billsTotals.paid,
        balance: billsTotals.balance,
        due_date: "",
        ageing: "",
        status: "",
      });

      exportRowsToExcel(
        rows,
        excelColumns as any,
        `Vendor_Bill_Ageing_${vendorFileLabel}_${dateStr}`
      );
      toast.success("Bill-wise ageing and outstanding exported to Excel!");
      return;
    }

    if (activeTab === "pos") {
      const excelColumns = [
        { header: "S.No", key: "sno" },
        { header: "PO Number", key: "po_no" },
        { header: "Date", key: "date" },
        { header: "PO Type", key: "po_type" },
        { header: "Items / Scope", key: "items" },
        { header: "Project", key: "project" },
        { header: "PO Value (₹)", key: "po_amount" },
        { header: "Billed (₹)", key: "billed" },
        { header: "Paid (₹)", key: "paid" },
        { header: "Unbilled (₹)", key: "unbilled" },
        { header: "Outstanding (₹)", key: "outstanding" },
        { header: "Status", key: "status" },
      ];

      const rows: any[] = ledgerResult.purchase_orders.map((po, idx) => ({
        sno: idx + 1,
        po_no: po.po_number,
        date: formatDateDMY(po.po_date),
        po_type: po.po_type,
        items: po.items_summary || "Material Supply",
        project: po.project_name || "Factory General",
        po_amount: po.po_amount,
        billed: po.total_billed_amount,
        paid: po.total_paid_amount,
        unbilled: po.balance_to_bill,
        outstanding: po.outstanding_balance,
        status: po.order_status,
      }));

      rows.push({
        sno: "TOTAL",
        po_no: "",
        date: "",
        po_type: "",
        items: `Grand Total (${ledgerResult.purchase_orders.length} Orders)`,
        project: "",
        po_amount: poTotals.poAmount,
        billed: poTotals.billed,
        paid: poTotals.paid,
        unbilled: poTotals.unbilled,
        outstanding: poTotals.outstanding,
        status: "",
      });

      exportRowsToExcel(
        rows,
        excelColumns as any,
        `Vendor_POs_${vendorFileLabel}_${dateStr}`
      );
      toast.success("Purchase orders summary exported to Excel!");
      return;
    }

    if (activeTab === "payments") {
      const excelColumns = [
        { header: "S.No", key: "sno" },
        { header: "Voucher No", key: "voucher_no" },
        { header: "Date", key: "date" },
        { header: "Bank Account", key: "bank" },
        { header: "Mode", key: "mode" },
        { header: "UTR / Cheque Ref", key: "ref" },
        { header: "Purpose", key: "purpose" },
        { header: "Amount (₹)", key: "amount" },
        { header: "Status", key: "status" },
      ];

      const rows: any[] = ledgerResult.payments.map((p, idx) => ({
        sno: idx + 1,
        voucher_no: p.voucher_no,
        date: formatDateDMY(p.transaction_date),
        bank: p.bank_name,
        mode: p.payment_mode || "NEFT",
        ref: p.reference_no || "—",
        purpose: p.purpose || "Vendor settlement",
        amount: p.amount,
        status: p.status || "Posted",
      }));

      rows.push({
        sno: "TOTAL",
        voucher_no: "",
        date: "",
        bank: "",
        mode: "",
        ref: "",
        purpose: `Grand Total (${ledgerResult.payments.length} Payments)`,
        amount: paymentTotals,
        status: "",
      });

      exportRowsToExcel(
        rows,
        excelColumns as any,
        `Vendor_Payments_${vendorFileLabel}_${dateStr}`
      );
      toast.success("Payment history exported to Excel!");
      return;
    }

    // Default: Statement of Account (Running Ledger)
    const excelColumns = [
      { header: "S.No", key: "sno" },
      { header: "Date", key: "date" },
      { header: "Transaction Type", key: "type" },
      { header: "Reference No", key: "ref" },
      { header: "PO Number", key: "po" },
      { header: "PO Type", key: "po_type" },
      { header: "Bill Reference", key: "bill" },
      { header: "Description", key: "desc" },
      { header: "Debit Amount (₹)", key: "debit" },
      { header: "Credit Amount (₹)", key: "credit" },
      { header: "Running Balance (₹)", key: "balance" },
      { header: "Balance Nature", key: "nature" },
    ];

    const rows: any[] = filteredTransactions.map((tx, idx) => ({
      sno: idx + 1,
      date: formatDateDMY(tx.date),
      type: tx.type_label,
      ref: tx.reference_no,
      po: tx.po_number || "—",
      po_type: tx.po_type || "—",
      bill: tx.bill_number || "—",
      desc: tx.description,
      debit: tx.debit,
      credit: tx.credit,
      balance: tx.running_balance,
      nature: tx.balance_nature,
    }));

    rows.push({
      sno: "TOTAL",
      date: "",
      type: "",
      ref: "",
      po: "",
      po_type: "",
      bill: "",
      desc: `Grand Total (${filteredTransactions.length} Transactions)`,
      debit: txTotals.debit,
      credit: txTotals.credit,
      balance: closingBalance,
      nature: closingNature,
    });

    exportRowsToExcel(
      rows,
      excelColumns as any,
      `Vendor_Ledger_${vendorFileLabel}_${dateStr}`
    );
    toast.success("Vendor ledger statement exported to Excel!");
  };

  const isLoadingAll = isLoadingVendors || isLoadingOrders || isLoadingInvoices;

  return (
    <div className="space-y-2.5 w-full p-4 pb-8">
      {/* ── VENDOR SELECTION & FILTER ACTION TOOLBAR ── */}
      <div className="bg-card border border-border p-2 sm:p-2.5 rounded-sm shadow-2xs flex flex-wrap items-center gap-2 text-xs">
        {/* Vendor Selector */}
        <div className="w-72 sm:w-80 shrink-0">
          <Select
            value={selectedVendorId}
            onValueChange={(val) => setSelectedVendorId(val)}
          >
            <SelectTrigger className="h-8 text-xs bg-background font-medium">
              <div className="flex items-center gap-1.5 truncate">
                <Building2 className="h-3.5 w-3.5 text-primary shrink-0" />
                <SelectValue placeholder="-- Select Vendor / Supplier --" />
              </div>
            </SelectTrigger>
            <SelectContent className="max-h-72">
              <SelectItem value="SELECT_VENDOR" className="text-xs font-semibold text-muted-foreground border-b pb-1.5 mb-1">
                -- Select Vendor / Supplier --
              </SelectItem>
              <SelectItem value="ALL_VENDORS" className="text-xs font-semibold text-primary border-b pb-1.5 mb-1">
                📊 All Vendors & Suppliers (Consolidated Ledger)
              </SelectItem>
              {vendors.map((v) => (
                <SelectItem key={v.id} value={v.id} className="text-xs">
                  <div className="flex items-center justify-between gap-3 w-full">
                    <span className="font-semibold text-foreground truncate max-w-[280px]">
                      {v.company_name || v.vendor_name}
                    </span>
                    <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground font-mono">
                      {v.gst_no ? <span>GST: {v.gst_no.slice(0, 10)}...</span> : null}
                      <Badge variant="outline" className="text-[9px] py-0 px-1">
                        {v.vendor_type}
                      </Badge>
                    </div>
                  </div>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* Date Range Picker */}
        <div className="w-56 shrink-0">
          <DateRangePicker
            date={dateRange}
            setDate={setDateRange}
            placeholder="All Dates (Pick range)"
            className="w-full [&>button]:h-8 [&>button]:text-xs [&>button]:font-normal"
          />
        </div>

        {/* Filter by Item / Material */}
        <div className="w-52 shrink-0">
          <Select value={itemFilter} onValueChange={setItemFilter}>
            <SelectTrigger className="h-8 text-xs bg-background font-medium">
              <div className="flex items-center gap-1.5 truncate">
                <Layers className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                <SelectValue placeholder="All Materials & Items" />
              </div>
            </SelectTrigger>
            <SelectContent className="max-h-72">
              <SelectItem value="ALL" className="text-xs font-semibold">
                All Materials & Items (Show All)
              </SelectItem>
              <div className="px-2 py-1 text-[10px] uppercase font-bold text-muted-foreground border-t mt-1">
                Standard Categories
              </div>
              {MATERIAL_CATEGORIES.filter((c) => c.id !== "ALL").map((cat) => (
                <SelectItem key={cat.id} value={cat.id} className="text-xs">
                  {cat.label}
                </SelectItem>
              ))}
              {distinctVendorItemNames.length > 0 && (
                <>
                  <div className="px-2 py-1 text-[10px] uppercase font-bold text-muted-foreground border-t mt-1">
                    Items in Purchase Orders
                  </div>
                  {distinctVendorItemNames.map((name) => (
                    <SelectItem key={name} value={name} className="text-xs">
                      📦 {name}
                    </SelectItem>
                  ))}
                </>
              )}
            </SelectContent>
          </Select>
        </div>

        {/* Reset button */}
        {(dateRange || itemFilter !== "ALL" || selectedVendorId !== "SELECT_VENDOR") && (
          <Button
            variant="ghost"
            size="sm"
            className="h-8 text-xs font-semibold uppercase tracking-wider text-muted-foreground px-2 hover:bg-muted"
            onClick={() => {
              setDateRange(undefined);
              setItemFilter("ALL");
              setSelectedVendorId("SELECT_VENDOR");
            }}
            title="Reset filters"
          >
            Reset
          </Button>
        )}

        {/* Active Item Filter Badge / Matches */}
        {itemFilter !== "ALL" && (
          <div className="flex items-center gap-1.5 text-xs">
            <Badge
              variant="secondary"
              className="text-[10px] font-medium py-0 px-1.5 bg-primary/10 text-primary border-primary/20 gap-1 h-7"
            >
              <span>{MATERIAL_CATEGORIES.find((c) => c.id === itemFilter)?.label || itemFilter}</span>
              <button
                type="button"
                onClick={() => setItemFilter("ALL")}
                className="hover:text-destructive cursor-pointer inline-flex items-center"
                title="Remove item filter"
              >
                <X className="h-2.5 w-2.5" />
              </button>
            </Badge>

            {!activeVendor && vendorsMatchingItem.length > 0 && (
              <div className="flex items-center gap-1 text-xs">
                <span className="text-muted-foreground text-[10px]">Match:</span>
                {vendorsMatchingItem.slice(0, 2).map((v) => (
                  <Button
                    key={v.id}
                    size="sm"
                    variant="outline"
                    className="h-7 text-[10px] px-1.5 py-0 border-primary/40 text-primary font-semibold hover:bg-primary hover:text-primary-foreground gap-0.5"
                    onClick={() => setSelectedVendorId(v.id)}
                  >
                    <Building2 className="h-2.5 w-2.5" />
                    {v.company_name || v.vendor_name}
                  </Button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Right Action Buttons */}
        <div className="ml-auto flex items-center gap-1.5 shrink-0">
          <Button
            variant="outline"
            size="sm"
            onClick={handleOpenObModal}
            className="h-8 text-xs gap-1.5 border-dashed"
            title="Configure Opening Balance for selected vendor"
          >
            <Scale className="h-3.5 w-3.5 text-muted-foreground" />
            Opening Balance
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={handleExportStatementExcel}
            className="h-8 text-xs gap-1.5"
            disabled={
              !ledgerResult ||
              (activeTab === "statement" && filteredTransactions.length === 0) ||
              (activeTab === "bills" && filteredBills.length === 0) ||
              (activeTab === "pos" && ledgerResult.purchase_orders.length === 0) ||
              (activeTab === "payments" && ledgerResult.payments.length === 0)
            }
            title="Export to Excel"
          >
            <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
            Export Excel
          </Button>

          <Button
            size="sm"
            onClick={() => setIsPrintModalOpen(true)}
            className="h-8 text-xs gap-1.5 bg-primary text-primary-foreground font-semibold px-3"
            disabled={!ledgerResult}
            title="Print Statement PDF"
          >
            <Printer className="h-3.5 w-3.5" />
            Print Statement
          </Button>
        </div>
      </div>

      {/* ========================================== */}
      {/* 3. FINANCIAL KPI SUMMARY CARDS             */}
      {/* ========================================== */}
      {ledgerResult ? (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
          {/* Card 1: Net Running Balance (Payable / Advance) */}
          <Card className={`border shadow-2xs transition-all ${
            ledgerResult.summary.running_balance_nature === "Cr"
              ? "border-amber-300 dark:border-amber-900 bg-amber-50/40 dark:bg-amber-950/20"
              : ledgerResult.summary.running_balance_nature === "Dr"
              ? "border-emerald-300 dark:border-emerald-900 bg-emerald-50/40 dark:bg-emerald-950/20"
              : "border-border bg-card"
          }`}>
            <CardContent className="p-2 sm:p-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  Current Net Balance
                </span>
                <Badge className={`text-[9px] font-mono px-1 py-0 ${
                  ledgerResult.summary.running_balance_nature === "Cr"
                    ? "bg-amber-600 text-white"
                    : ledgerResult.summary.running_balance_nature === "Dr"
                    ? "bg-emerald-600 text-white"
                    : "bg-muted text-muted-foreground"
                }`}>
                  {ledgerResult.summary.running_balance_nature === "Cr" 
                    ? "Payable (Cr)" 
                    : ledgerResult.summary.running_balance_nature === "Dr"
                    ? "Advance (Dr)"
                    : "Settled (Nil)"}
                </Badge>
              </div>
              <p className={`text-base sm:text-lg font-bold font-mono mt-0.5 ${
                ledgerResult.summary.running_balance_nature === "Cr"
                  ? "text-amber-700 dark:text-amber-400"
                  : ledgerResult.summary.running_balance_nature === "Dr"
                  ? "text-emerald-700 dark:text-emerald-400"
                  : "text-foreground"
              }`}>
                {formatINR(ledgerResult.summary.current_outstanding_balance)}
              </p>
              <p className="text-[10px] text-muted-foreground truncate">
                Opening: {formatINR(ledgerResult.summary.opening_balance_amount)} ({ledgerResult.summary.opening_balance_nature})
              </p>
            </CardContent>
          </Card>

          {/* Card 2: Total Gross Billed */}
          <Card className="border border-border/80 shadow-2xs bg-card">
            <CardContent className="p-2 sm:p-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  Total Billed (Bills)
                </span>
                <Receipt className="h-3.5 w-3.5 text-primary" />
              </div>
              <p className="text-base sm:text-lg font-bold font-mono text-foreground mt-0.5">
                {formatINR(ledgerResult.summary.total_billed_gross)}
              </p>
              <p className="text-[10px] text-muted-foreground truncate">
                Across {ledgerResult.summary.total_bills_count} bills (Tax: {formatINR(ledgerResult.summary.total_gst_amount)})
              </p>
            </CardContent>
          </Card>

          {/* Card 3: Total Paid */}
          <Card className="border border-border/80 shadow-2xs bg-card">
            <CardContent className="p-2 sm:p-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  Total Disbursed (Paid)
                </span>
                <CreditCard className="h-3.5 w-3.5 text-emerald-600" />
              </div>
              <p className="text-base sm:text-lg font-bold font-mono text-emerald-600 dark:text-emerald-400 mt-0.5">
                {formatINR(ledgerResult.summary.total_amount_paid)}
              </p>
              <p className="text-[10px] text-muted-foreground truncate">
                {ledgerResult.payments.length} Bank Payment Vouchers
              </p>
            </CardContent>
          </Card>

          {/* Card 4: Adjustments & Notes */}
          <Card className="border border-border/80 shadow-2xs bg-card">
            <CardContent className="p-2 sm:p-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  Notes & Deductions
                </span>
                <Scale className="h-3.5 w-3.5 text-sky-600" />
              </div>
              <p className="text-base sm:text-lg font-bold font-mono text-foreground mt-0.5">
                {formatINR(ledgerResult.summary.total_debit_notes_amount + ledgerResult.summary.total_tds_deducted)}
              </p>
              <p className="text-[10px] text-muted-foreground truncate">
                Dr Notes: {formatINR(ledgerResult.summary.total_debit_notes_amount)} | TDS: {formatINR(ledgerResult.summary.total_tds_deducted)}
              </p>
            </CardContent>
          </Card>

          {/* Card 5: Overdue Analysis */}
          <Card className={`border shadow-2xs ${
            ledgerResult.summary.overdue_amount > 0
              ? "border-rose-300 dark:border-rose-900 bg-rose-50/40 dark:bg-rose-950/20"
              : "border-border bg-card"
          }`}>
            <CardContent className="p-2 sm:p-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  Overdue Amount
                </span>
                <Clock className="h-3.5 w-3.5 text-rose-600" />
              </div>
              <p className={`text-base sm:text-lg font-bold font-mono mt-0.5 ${
                ledgerResult.summary.overdue_amount > 0 ? "text-destructive" : "text-emerald-600"
              }`}>
                {formatINR(ledgerResult.summary.overdue_amount)}
              </p>
              <p className="text-[10px] text-muted-foreground truncate">
                Not Due: {formatINR(ledgerResult.summary.not_due_amount)}
              </p>
            </CardContent>
          </Card>
        </div>

      {/* ========================================== */}
      {/* 4. MAIN INTERACTIVE TABS                   */}
      {/* ========================================== */}
      <Tabs value={activeTab} onValueChange={(val: any) => setActiveTab(val)} className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-1">
          <TabsList className="bg-muted/70 p-0.5 h-8">
            <TabsTrigger value="statement" className="text-xs h-7 px-2.5 gap-1.5 font-medium">
              <FileText className="h-3.5 w-3.5" />
              Statement of Account (Running Ledger)
              {ledgerResult && (
                <Badge variant="secondary" className="ml-1 text-[10px] py-0 px-1.5">
                  {filteredTransactions.length}
                </Badge>
              )}
            </TabsTrigger>

            <TabsTrigger value="bills" className="text-xs h-7 px-2.5 gap-1.5 font-medium">
              <Receipt className="h-3.5 w-3.5" />
              Bill-wise Ageing & Outstanding
              {ledgerResult && (
                <Badge variant="secondary" className="ml-1 text-[10px] py-0 px-1.5">
                  {ledgerResult.bills.length}
                </Badge>
              )}
            </TabsTrigger>

            <TabsTrigger value="pos" className="text-xs h-7 px-2.5 gap-1.5 font-medium">
              <ShoppingCart className="h-3.5 w-3.5" />
              Purchase Orders Tracking
              {ledgerResult && (
                <Badge variant="secondary" className="ml-1 text-[10px] py-0 px-1.5">
                  {ledgerResult.purchase_orders.length}
                </Badge>
              )}
            </TabsTrigger>

            <TabsTrigger value="payments" className="text-xs h-7 px-2.5 gap-1.5 font-medium">
              <CreditCard className="h-3.5 w-3.5" />
              Payment History
              {ledgerResult && (
                <Badge variant="secondary" className="ml-1 text-[10px] py-0 px-1.5">
                  {ledgerResult.payments.length}
                </Badge>
              )}
            </TabsTrigger>

            <TabsTrigger value="tds" className="text-xs h-7 px-2.5 gap-1.5 font-medium">
              <Percent className="h-3.5 w-3.5" />
              TDS & GST Summary
            </TabsTrigger>
          </TabsList>
        </div>

        {/* ---------------------------------------------------- */}
        {/* TAB 1: STATEMENT OF ACCOUNT (RUNNING LEDGER)         */}
        {/* ---------------------------------------------------- */}
        <TabsContent value="statement" className="space-y-2 mt-0">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs py-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-muted-foreground flex items-center gap-1">
                <SlidersHorizontal className="h-3.5 w-3.5" /> Filter Type:
              </span>
              <Select value={txTypeFilter} onValueChange={setTxTypeFilter}>
                <SelectTrigger className="h-7 text-xs w-48 bg-background">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">All Transaction Types</SelectItem>
                  <SelectItem value="VENDOR_BILL">Vendor Bills Only</SelectItem>
                  <SelectItem value="BANK_PAYMENT">Bank Payments Only</SelectItem>
                  <SelectItem value="DEBIT_NOTE">Debit Notes</SelectItem>
                  <SelectItem value="CREDIT_NOTE">Credit Notes / Supplementary</SelectItem>
                  <SelectItem value="OPENING_BALANCE">Opening Balance</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="text-muted-foreground">
              Showing <strong>{filteredTransactions.length}</strong> ledger entries | Accounting convention:{" "}
              <span className="font-mono text-foreground font-semibold">Cr = Payable, Dr = Advance/Paid</span>
            </div>
          </div>

          <div className="border border-border rounded-md overflow-hidden bg-card shadow-sm">
            <Table>
              <TableHeader className="bg-muted/70">
                <TableRow className="text-[10px] font-bold uppercase tracking-wider [&_th]:font-bold whitespace-nowrap">
                  <TableHead className="py-1.5 px-2 w-8 text-center">#</TableHead>
                  <TableHead className="py-1.5 px-2 min-w-[85px]">Date</TableHead>
                  <TableHead className="py-1.5 px-2 min-w-[120px]">Type</TableHead>
                  <TableHead className="py-1.5 px-2 min-w-[120px]">Ref / Voucher No</TableHead>
                  <TableHead className="py-1.5 px-2 min-w-[90px]">PO Ref</TableHead>
                  <TableHead className="py-1.5 px-2 min-w-[180px]">Particulars / Narration</TableHead>
                  <TableHead className="py-1.5 px-2 text-right min-w-[95px] text-rose-600 dark:text-rose-400">Debit (₹)</TableHead>
                  <TableHead className="py-1.5 px-2 text-right min-w-[95px] text-emerald-600 dark:text-emerald-400">Credit (₹)</TableHead>
                  <TableHead className="py-1.5 px-2 text-right min-w-[135px]">Running Balance (₹)</TableHead>
                  <TableHead className="py-1.5 px-1.5 text-center w-10"></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredTransactions.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={10} className="h-28 text-center text-xs text-muted-foreground">
                      No ledger transactions found for this period. Try expanding the date range.
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredTransactions.map((tx, idx) => (
                    <TableRow key={tx.id} className="text-xs hover:bg-muted/30 border-b border-border/70">
                      <TableCell className="py-1.5 px-2 text-center font-mono text-muted-foreground">
                        {idx + 1}
                      </TableCell>
                      <TableCell className="py-1.5 px-2 text-muted-foreground whitespace-nowrap font-mono text-[11px]">
                        {formatDateDMY(tx.date)}
                      </TableCell>
                      <TableCell className="py-1.5 px-2">
                        <Badge
                          variant="outline"
                          className={`text-[10px] font-normal py-0 px-1.5 ${
                            tx.transaction_type === "VENDOR_BILL"
                              ? "border-primary/40 text-primary bg-primary/5"
                              : tx.transaction_type === "BANK_PAYMENT"
                              ? "border-emerald-500/40 text-emerald-600 bg-emerald-50/50 dark:bg-emerald-950/20"
                              : tx.transaction_type === "DEBIT_NOTE"
                              ? "border-rose-500/40 text-rose-600 bg-rose-50/50 dark:bg-rose-950/20"
                              : tx.transaction_type === "CREDIT_NOTE"
                              ? "border-amber-500/40 text-amber-600 bg-amber-50/50 dark:bg-amber-950/20"
                              : "border-border text-muted-foreground"
                          }`}
                        >
                          {tx.type_label}
                        </Badge>
                      </TableCell>
                      <TableCell className="py-1.5 px-2 font-mono font-medium text-foreground whitespace-nowrap">
                        {tx.reference_no}
                      </TableCell>
                      <TableCell className="py-1.5 px-2 text-[11px] text-muted-foreground whitespace-nowrap">
                        {tx.po_number ? (
                          <span className="font-mono">{tx.po_number}</span>
                        ) : (
                          <span>—</span>
                        )}
                      </TableCell>
                      <TableCell className="py-1.5 px-2 text-foreground max-w-[280px] truncate" title={tx.description}>
                        {tx.description}
                      </TableCell>
                      <TableCell className="py-1.5 px-2 text-right font-mono font-medium text-rose-600 dark:text-rose-400 whitespace-nowrap">
                        {tx.debit > 0 ? formatINR(tx.debit) : "—"}
                      </TableCell>
                      <TableCell className="py-1.5 px-2 text-right font-mono font-medium text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                        {tx.credit > 0 ? formatINR(tx.credit) : "—"}
                      </TableCell>
                      <TableCell className="py-1.5 px-2 text-right font-mono font-bold whitespace-nowrap">
                        <span>{formatINR(tx.running_balance)}</span>{" "}
                        <span className={`text-[10px] font-normal ml-0.5 ${
                          tx.balance_nature === "Cr" ? "text-amber-600" : tx.balance_nature === "Dr" ? "text-emerald-600" : "text-muted-foreground"
                        }`}>
                          {tx.balance_nature}
                        </span>
                      </TableCell>
                      <TableCell className="py-1.5 px-1.5 text-center">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-6 w-6 p-0 text-muted-foreground hover:text-foreground"
                          onClick={() => setViewTxModal(tx)}
                          title="View Transaction Details"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
              {filteredTransactions.length > 0 && (
                <TableFooter className="bg-muted/80 font-bold border-t-2 border-border text-xs">
                  <TableRow className="hover:bg-muted/90">
                    <TableCell colSpan={6} className="py-2 px-2 text-left font-bold uppercase tracking-wider text-[11px] text-foreground">
                      Grand Total ({filteredTransactions.length} Entr{filteredTransactions.length === 1 ? "y" : "ies"})
                    </TableCell>
                    <TableCell className="py-2 px-2 text-right font-mono font-bold text-rose-600 dark:text-rose-400 whitespace-nowrap">
                      {formatINR(txTotals.debit)}
                    </TableCell>
                    <TableCell className="py-2 px-2 text-right font-mono font-bold text-emerald-600 dark:text-emerald-400 whitespace-nowrap">
                      {formatINR(txTotals.credit)}
                    </TableCell>
                    <TableCell className="py-2 px-2 text-right font-mono font-bold text-foreground text-xs whitespace-nowrap">
                      <span>{formatINR(closingBalance)}</span>{" "}
                      <span className={`text-[10px] font-semibold ml-0.5 ${
                        closingNature === "Cr" ? "text-amber-600" : closingNature === "Dr" ? "text-emerald-600" : "text-muted-foreground"
                      }`}>
                        {closingNature}
                      </span>
                    </TableCell>
                    <TableCell className="py-2 px-1.5 text-center"></TableCell>
                  </TableRow>
                </TableFooter>
              )}
            </Table>
          </div>
        </TabsContent>

        {/* ---------------------------------------------------- */}
        {/* TAB 2: BILL-WISE AGEING & OUTSTANDING                */}
        {/* ---------------------------------------------------- */}
        <TabsContent value="bills" className="space-y-3 mt-0">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-1.5">
                <span className="font-semibold text-muted-foreground">Payment Status:</span>
                <Select value={billStatusFilter} onValueChange={setBillStatusFilter}>
                  <SelectTrigger className="h-7 text-xs w-36 bg-background">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">All Statuses</SelectItem>
                    <SelectItem value="Unpaid">Unpaid Only</SelectItem>
                    <SelectItem value="Partially Paid">Partially Paid</SelectItem>
                    <SelectItem value="Fully Paid">Fully Paid</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="flex items-center gap-1.5">
                <span className="font-semibold text-muted-foreground">Ageing Bucket:</span>
                <Select value={ageingBucketFilter} onValueChange={setAgeingBucketFilter}>
                  <SelectTrigger className="h-7 text-xs w-36 bg-background">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">All Buckets</SelectItem>
                    <SelectItem value="OVERDUE">Overdue Only</SelectItem>
                    <SelectItem value="Not Due">Not Due</SelectItem>
                    <SelectItem value="0-30 Days">0–30 Days</SelectItem>
                    <SelectItem value="31-60 Days">31–60 Days</SelectItem>
                    <SelectItem value="61-90 Days">61–90 Days</SelectItem>
                    <SelectItem value="Above 90 Days">&gt; 90 Days</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="flex items-center gap-1.5">
                <span className="font-semibold text-muted-foreground">PO Type:</span>
                <Select value={poTypeFilter} onValueChange={(val: any) => setPoTypeFilter(val)}>
                  <SelectTrigger className="h-7 text-xs w-32 bg-background">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">All PO Types</SelectItem>
                    <SelectItem value="OPEN">Open POs</SelectItem>
                    <SelectItem value="CLOSE">Close POs</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="text-muted-foreground">
              Showing <strong>{filteredBills.length}</strong> Vendor Bills
            </div>
          </div>

          <div className="border border-border rounded-md overflow-hidden bg-card shadow-sm">
            <Table>
              <TableHeader className="bg-muted/70">
                <TableRow className="text-[10px] font-bold uppercase tracking-wider [&_th]:font-bold whitespace-nowrap">
                  <TableHead className="py-1.5 px-2 w-8 text-center">#</TableHead>
                  <TableHead className="py-1.5 px-2 min-w-[85px]">Bill Date</TableHead>
                  <TableHead className="py-1.5 px-2 min-w-[110px]">Bill No</TableHead>
                  <TableHead className="py-1.5 px-2 min-w-[100px]">PO Reference</TableHead>
                  <TableHead className="py-1.5 px-2 min-w-[150px]">Item / Scope</TableHead>
                  <TableHead className="py-1.5 px-2 text-right min-w-[95px]">Taxable (₹)</TableHead>
                  <TableHead className="py-1.5 px-2 text-right min-w-[85px]">GST (₹)</TableHead>
                  <TableHead className="py-1.5 px-2 text-right min-w-[105px]">Bill Total (₹)</TableHead>
                  <TableHead className="py-1.5 px-2 text-right min-w-[95px] text-amber-600 dark:text-amber-400">Debit Note (₹)</TableHead>
                  <TableHead className="py-1.5 px-2 text-right min-w-[95px] text-emerald-600">Paid (₹)</TableHead>
                  <TableHead className="py-1.5 px-2 text-right min-w-[115px] font-bold">Balance Due (₹)</TableHead>
                  <TableHead className="py-1.5 px-2 min-w-[85px]">Due Date</TableHead>
                  <TableHead className="py-1.5 px-2 min-w-[80px] text-center">Ageing</TableHead>
                  <TableHead className="py-1.5 px-2 min-w-[80px] text-center">Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredBills.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={14} className="h-28 text-center text-xs text-muted-foreground">
                      No vendor bills matching the selected criteria.
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredBills.map((b, idx) => (
                    <TableRow key={b.id} className="text-xs hover:bg-muted/30 border-b border-border/70">
                      <TableCell className="py-1.5 px-2 text-center font-mono text-muted-foreground">
                        {idx + 1}
                      </TableCell>
                      <TableCell className="py-1.5 px-2 font-mono text-[11px] text-muted-foreground whitespace-nowrap">
                        {formatDateDMY(b.invoice_date)}
                      </TableCell>
                      <TableCell className="py-1.5 px-2 font-mono font-semibold text-foreground whitespace-nowrap">
                        {b.invoice_number}
                      </TableCell>
                      <TableCell className="py-1.5 px-2 text-[11px]">
                        <span className="font-mono text-muted-foreground">{b.po_number || "Direct"}</span>
                        <span className="block text-[9px] text-muted-foreground/80">{b.po_type}</span>
                      </TableCell>
                      <TableCell className="py-1.5 px-2 text-xs">
                        <div className="font-semibold text-foreground max-w-[200px] truncate" title={b.items_summary}>
                          {b.items_summary || "Material Supply"}
                        </div>
                        {!activeVendor && b.vendor_name ? (
                          <div className="text-[10px] text-primary/80 font-medium truncate" title={b.vendor_name}>
                            🏢 {b.vendor_name}
                          </div>
                        ) : b.items && b.items.length > 0 && b.items[0]?.invoiced_qty ? (
                          <div className="text-[10px] text-muted-foreground">
                            {b.items[0].invoiced_qty} {b.items[0].uom || "MT"}
                          </div>
                        ) : null}
                      </TableCell>
                      <TableCell className="py-1.5 px-2 text-right font-mono text-muted-foreground">
                        {formatINR(b.taxable_subtotal)}
                      </TableCell>
                      <TableCell className="py-1.5 px-2 text-right font-mono text-muted-foreground">
                        {formatINR((b.total_cgst || 0) + (b.total_sgst || 0) + (b.total_igst || 0))}
                      </TableCell>
                      <TableCell className="py-1.5 px-2 text-right font-mono font-medium text-foreground">
                        {formatINR(b.total_invoice_value)}
                      </TableCell>
                      <TableCell className="py-1.5 px-2 text-right font-mono font-medium text-amber-600 dark:text-amber-400">
                        {b.debit_notes_total > 0 ? (
                          <span
                            title={
                              b.notes && b.notes.length > 0
                                ? b.notes.map((n) => `${n.note_no}: ${formatINR(n.total_amount)}`).join(", ")
                                : `Debit Note: ${formatINR(b.debit_notes_total)}`
                            }
                            className="underline decoration-dotted cursor-help font-semibold"
                          >
                            {formatINR(b.debit_notes_total)}
                          </span>
                        ) : (
                          "—"
                        )}
                      </TableCell>
                      <TableCell className="py-1.5 px-2 text-right font-mono text-emerald-600 dark:text-emerald-400 font-medium">
                        {b.paid_amount > 0 ? formatINR(b.paid_amount) : "—"}
                      </TableCell>
                      <TableCell className="py-1.5 px-2 text-right font-mono font-bold text-foreground">
                        {formatINR(b.outstanding_balance)}
                      </TableCell>
                      <TableCell className="py-1.5 px-2 font-mono text-[11px] text-muted-foreground whitespace-nowrap">
                        {formatDateDMY(b.effective_due_date)}
                      </TableCell>
                      <TableCell className="py-1.5 px-2 text-center">
                        {b.outstanding_balance <= 0 ? (
                          <span className="text-[10px] text-muted-foreground font-mono">Cleared</span>
                        ) : b.is_overdue ? (
                          <Badge variant="destructive" className="text-[9px] py-0 px-1 font-mono">
                            {b.ageing_days}d Overdue
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="text-[9px] py-0 px-1 text-emerald-600 border-emerald-500/40">
                            Not Due
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell className="py-1.5 px-2 text-center">
                        <Badge
                          variant="outline"
                          className={`text-[10px] font-normal py-0 px-1.5 ${
                            b.payment_status === "Fully Paid"
                              ? "border-emerald-500/40 text-emerald-600 bg-emerald-50/50"
                              : b.payment_status === "Partially Paid"
                              ? "border-amber-500/40 text-amber-600 bg-amber-50/50"
                              : "border-rose-500/40 text-rose-600 bg-rose-50/50"
                          }`}
                        >
                          {b.payment_status}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
              {filteredBills.length > 0 && (
                <TableFooter className="bg-muted/80 font-bold border-t-2 border-border text-xs">
                  <TableRow className="hover:bg-muted/90">
                    <TableCell colSpan={5} className="py-2 px-2 text-left font-bold uppercase tracking-wider text-[11px] text-foreground">
                      Grand Total ({filteredBills.length} Bill{filteredBills.length === 1 ? "" : "s"})
                    </TableCell>
                    <TableCell className="py-2 px-2 text-right font-mono font-bold text-foreground">
                      {formatINR(billsTotals.taxable)}
                    </TableCell>
                    <TableCell className="py-2 px-2 text-right font-mono font-bold text-foreground">
                      {formatINR(billsTotals.gst)}
                    </TableCell>
                    <TableCell className="py-2 px-2 text-right font-mono font-bold text-foreground">
                      {formatINR(billsTotals.total)}
                    </TableCell>
                    <TableCell className="py-2 px-2 text-right font-mono font-bold text-amber-600 dark:text-amber-400">
                      {billsTotals.debitNotes > 0 ? formatINR(billsTotals.debitNotes) : "—"}
                    </TableCell>
                    <TableCell className="py-2 px-2 text-right font-mono font-bold text-emerald-600 dark:text-emerald-400">
                      {billsTotals.paid > 0 ? formatINR(billsTotals.paid) : "—"}
                    </TableCell>
                    <TableCell className="py-2 px-2 text-right font-mono font-bold text-foreground text-xs whitespace-nowrap">
                      {formatINR(billsTotals.balance)}
                    </TableCell>
                    <TableCell colSpan={3} className="py-2 px-2 text-center text-[10px] text-muted-foreground font-normal">
                      {filteredBills.filter((b) => b.is_overdue).length > 0 ? (
                        <span className="text-rose-600 dark:text-rose-400 font-semibold">
                          {filteredBills.filter((b) => b.is_overdue).length} Overdue
                        </span>
                      ) : (
                        "—"
                      )}
                    </TableCell>
                  </TableRow>
                </TableFooter>
              )}
            </Table>
          </div>
        </TabsContent>

        {/* ---------------------------------------------------- */}
        {/* TAB 3: PURCHASE ORDERS TRACKING                      */}
        {/* ---------------------------------------------------- */}
        <TabsContent value="pos" className="space-y-3 mt-0">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>
              Tracking <strong>{ledgerResult?.purchase_orders.length || 0}</strong> Purchase Orders (Open & Close contracts)
            </span>
            <div className="flex items-center gap-3">
              <span>Open POs: <strong>{ledgerResult?.summary.open_pos_count}</strong></span>
              <span>•</span>
              <span>Close POs: <strong>{ledgerResult?.summary.close_pos_count}</strong></span>
            </div>
          </div>

          <div className="border border-border rounded-md overflow-hidden bg-card shadow-sm">
            <Table>
              <TableHeader className="bg-muted/70">
                <TableRow className="text-[10px] font-bold uppercase tracking-wider [&_th]:font-bold whitespace-nowrap">
                  <TableHead className="py-1.5 px-2 w-8 text-center">#</TableHead>
                  <TableHead className="py-1.5 px-2 min-w-[95px]">PO Number</TableHead>
                  <TableHead className="py-1.5 px-2 min-w-[85px]">Date</TableHead>
                  <TableHead className="py-1.5 px-2 min-w-[130px]">PO Type</TableHead>
                  <TableHead className="py-1.5 px-2 min-w-[180px]">Items / Scope</TableHead>
                  <TableHead className="py-1.5 px-2 min-w-[150px]">Project</TableHead>
                  <TableHead className="py-1.5 px-2 text-right min-w-[110px]">PO Value (₹)</TableHead>
                  <TableHead className="py-1.5 px-2 text-right min-w-[100px]">Billed (₹)</TableHead>
                  <TableHead className="py-1.5 px-2 text-right min-w-[95px] text-emerald-600">Paid (₹)</TableHead>
                  <TableHead className="py-1.5 px-2 text-right min-w-[105px]">Unbilled (₹)</TableHead>
                  <TableHead className="py-1.5 px-2 text-right min-w-[125px] font-bold">Outstanding (₹)</TableHead>
                  <TableHead className="py-1.5 px-2 w-20 text-center">Status</TableHead>
                  <TableHead className="py-1.5 px-1.5 w-12 text-center">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {!ledgerResult || ledgerResult.purchase_orders.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={13} className="h-28 text-center text-xs text-muted-foreground">
                      No Purchase Orders found for this vendor.
                    </TableCell>
                  </TableRow>
                ) : (
                  ledgerResult.purchase_orders.map((po, idx) => (
                    <TableRow key={po.id} className="text-xs hover:bg-muted/30 border-b border-border/70">
                      <TableCell className="py-1.5 px-2 text-center font-mono text-muted-foreground">
                        {idx + 1}
                      </TableCell>
                      <TableCell className="py-1.5 px-2 font-mono font-bold text-foreground">
                        {po.po_number}
                      </TableCell>
                      <TableCell className="py-1.5 px-2 font-mono text-[11px] text-muted-foreground whitespace-nowrap">
                        {formatDateDMY(po.po_date)}
                      </TableCell>
                      <TableCell className="py-1.5 px-2">
                        <Badge
                          variant="outline"
                          className={`text-[10px] font-normal py-0 px-1.5 ${
                            po.po_type === "Open Purchase Order"
                              ? "border-sky-500/40 text-sky-600 bg-sky-50/50"
                              : "border-purple-500/40 text-purple-600 bg-purple-50/50"
                          }`}
                        >
                          {po.po_type}
                        </Badge>
                      </TableCell>
                      <TableCell className="py-1.5 px-2">
                        <div className="font-semibold text-foreground max-w-[240px] truncate" title={po.items_summary}>
                          {po.items_summary || "Material Supply"}
                        </div>
                        {!activeVendor && po.party_name ? (
                          <div className="text-[10px] text-primary/80 font-medium truncate mb-0.5" title={po.party_name}>
                            🏢 {po.party_name}
                          </div>
                        ) : null}
                        {po.items && po.items.length > 0 && (
                          <div className="text-[10px] text-muted-foreground flex items-center gap-1.5 mt-0.5">
                            <Badge variant="secondary" className="text-[9px] py-0 px-1 font-normal">
                              {po.items.length} line{po.items.length > 1 ? "s" : ""}
                            </Badge>
                            {po.items[0]?.quantity !== undefined && po.items[0]?.quantity > 0 && (
                              <span>{po.items[0].quantity} {po.items[0].uom || "MT"}</span>
                            )}
                            {po.items[0]?.rate ? (
                              <span>@ ₹{Number(po.items[0].rate).toLocaleString("en-IN")}/{po.items[0].uom || "MT"}</span>
                            ) : null}
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="py-1.5 px-2 text-muted-foreground truncate max-w-[180px]">
                        {po.project_name || "Factory General"}
                      </TableCell>
                      <TableCell className="py-1.5 px-2 text-right font-mono font-medium text-foreground">
                        {formatINR(po.po_amount)}
                      </TableCell>
                      <TableCell className="py-1.5 px-2 text-right font-mono font-medium text-primary">
                        {formatINR(po.total_billed_amount)}
                      </TableCell>
                      <TableCell className="py-1.5 px-2 text-right font-mono text-emerald-600 dark:text-emerald-400">
                        {formatINR(po.total_paid_amount)}
                      </TableCell>
                      <TableCell className="py-1.5 px-2 text-right font-mono text-muted-foreground">
                        {formatINR(po.balance_to_bill)}
                      </TableCell>
                      <TableCell className="py-1.5 px-2 text-right font-mono font-bold text-foreground">
                        {formatINR(po.outstanding_balance)}
                      </TableCell>
                      <TableCell className="py-1.5 px-2 text-center">
                        <Badge variant="outline" className="text-[10px] py-0 px-1.5 font-normal">
                          {po.order_status}
                        </Badge>
                      </TableCell>
                      <TableCell className="py-1.5 px-1.5 text-center">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-6 w-6 p-0 text-muted-foreground hover:text-foreground"
                          title="View PO Details & Line Items"
                          onClick={() => setSelectedPoForView(po)}
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
              {ledgerResult && ledgerResult.purchase_orders.length > 0 && (
                <TableFooter className="bg-muted/80 font-bold border-t-2 border-border text-xs">
                  <TableRow className="hover:bg-muted/90">
                    <TableCell colSpan={6} className="py-2 px-2 text-left font-bold uppercase tracking-wider text-[11px] text-foreground">
                      Grand Total ({ledgerResult.purchase_orders.length} Order{ledgerResult.purchase_orders.length === 1 ? "" : "s"})
                    </TableCell>
                    <TableCell className="py-2 px-2 text-right font-mono font-bold text-foreground">
                      {formatINR(poTotals.poAmount)}
                    </TableCell>
                    <TableCell className="py-2 px-2 text-right font-mono font-bold text-primary">
                      {formatINR(poTotals.billed)}
                    </TableCell>
                    <TableCell className="py-2 px-2 text-right font-mono font-bold text-emerald-600 dark:text-emerald-400">
                      {formatINR(poTotals.paid)}
                    </TableCell>
                    <TableCell className="py-2 px-2 text-right font-mono font-bold text-muted-foreground">
                      {formatINR(poTotals.unbilled)}
                    </TableCell>
                    <TableCell className="py-2 px-2 text-right font-mono font-bold text-foreground text-xs whitespace-nowrap">
                      {formatINR(poTotals.outstanding)}
                    </TableCell>
                    <TableCell colSpan={2} className="py-2 px-2 text-center"></TableCell>
                  </TableRow>
                </TableFooter>
              )}
            </Table>
          </div>
        </TabsContent>

        {/* ---------------------------------------------------- */}
        {/* TAB 4: PAYMENT HISTORY AUDIT LOG                    */}
        {/* ---------------------------------------------------- */}
        <TabsContent value="payments" className="space-y-3 mt-0">
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span>
              Audit of all bank payment vouchers cleared for <strong>{activeVendor?.company_name}</strong>
            </span>
            <span>
              Total Disbursed: <strong className="text-foreground">{formatINR(ledgerResult?.summary.total_amount_paid)}</strong>
            </span>
          </div>

          <div className="border border-border rounded-md overflow-hidden bg-card shadow-sm">
            <Table>
              <TableHeader className="bg-muted/70">
                <TableRow className="text-[10px] font-bold uppercase tracking-wider [&_th]:font-bold whitespace-nowrap">
                  <TableHead className="py-1.5 px-2 w-8 text-center">#</TableHead>
                  <TableHead className="py-1.5 px-2 min-w-[110px]">Voucher No</TableHead>
                  <TableHead className="py-1.5 px-2 min-w-[85px]">Date</TableHead>
                  <TableHead className="py-1.5 px-2 min-w-[130px]">Bank Account</TableHead>
                  <TableHead className="py-1.5 px-2 min-w-[70px]">Mode</TableHead>
                  <TableHead className="py-1.5 px-2 min-w-[120px]">UTR / Cheque Ref</TableHead>
                  <TableHead className="py-1.5 px-2 min-w-[180px]">Purpose / Narration</TableHead>
                  <TableHead className="py-1.5 px-2 text-right min-w-[110px] font-bold text-emerald-600">Amount (₹)</TableHead>
                  <TableHead className="py-1.5 px-2 min-w-[80px] text-center">Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {!ledgerResult || ledgerResult.payments.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={9} className="h-28 text-center text-xs text-muted-foreground">
                      No direct bank payment vouchers found for this vendor.
                    </TableCell>
                  </TableRow>
                ) : (
                  ledgerResult.payments.map((p, idx) => (
                    <TableRow key={p.id} className="text-xs hover:bg-muted/30 border-b border-border/70">
                      <TableCell className="py-1.5 px-2 text-center font-mono text-muted-foreground">
                        {idx + 1}
                      </TableCell>
                      <TableCell className="py-1.5 px-2 font-mono font-bold text-foreground">
                        {p.voucher_no}
                      </TableCell>
                      <TableCell className="py-1.5 px-2 font-mono text-[11px] text-muted-foreground whitespace-nowrap">
                        {formatDateDMY(p.transaction_date)}
                      </TableCell>
                      <TableCell className="py-1.5 px-2 text-foreground font-medium">
                        {p.bank_name}
                      </TableCell>
                      <TableCell className="py-1.5 px-2">
                        <Badge variant="outline" className="text-[10px] font-normal py-0 px-1.5">
                          {p.payment_mode || "NEFT"}
                        </Badge>
                      </TableCell>
                      <TableCell className="py-1.5 px-2 font-mono text-[11px] text-muted-foreground">
                        {p.reference_no || "—"}
                      </TableCell>
                      <TableCell className="py-1.5 px-2 text-muted-foreground truncate max-w-[220px]" title={p.purpose}>
                        {!activeVendor && p.party_name ? (
                          <span className="text-foreground font-medium mr-1.5">[{p.party_name}]</span>
                        ) : null}
                        {p.purpose || "Vendor settlement"}
                      </TableCell>
                      <TableCell className="py-1.5 px-2 text-right font-mono font-bold text-emerald-600 dark:text-emerald-400">
                        {formatINR(p.amount)}
                      </TableCell>
                      <TableCell className="py-1.5 px-2 text-center">
                        <Badge
                          variant="outline"
                          className="text-[10px] py-0 px-1.5 border-emerald-500/40 text-emerald-600 bg-emerald-50/50"
                        >
                          {p.status || "Posted"}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
              {ledgerResult && ledgerResult.payments.length > 0 && (
                <TableFooter className="bg-muted/80 font-bold border-t-2 border-border text-xs">
                  <TableRow className="hover:bg-muted/90">
                    <TableCell colSpan={7} className="py-2 px-2 text-left font-bold uppercase tracking-wider text-[11px] text-foreground">
                      Grand Total ({ledgerResult.payments.length} Payment{ledgerResult.payments.length === 1 ? "" : "s"})
                    </TableCell>
                    <TableCell className="py-2 px-2 text-right font-mono font-bold text-emerald-600 dark:text-emerald-400 text-xs whitespace-nowrap">
                      {formatINR(paymentTotals)}
                    </TableCell>
                    <TableCell className="py-2 px-2 text-center"></TableCell>
                  </TableRow>
                </TableFooter>
              )}
            </Table>
          </div>
        </TabsContent>

        {/* ---------------------------------------------------- */}
        {/* TAB 5: TDS & STATUTORY TAX SUMMARY                   */}
        {/* ---------------------------------------------------- */}
        <TabsContent value="tds" className="space-y-4 mt-0">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* GST Split Summary */}
            <Card className="border border-border/80 shadow-sm bg-card">
              <CardContent className="p-4 space-y-3">
                <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                  <Receipt className="h-4 w-4 text-primary" />
                  GST Breakdown across all Vendor Bills
                </h4>

                <div className="space-y-2 text-xs">
                  <div className="flex justify-between py-1 border-b border-border/60">
                    <span className="text-muted-foreground">Total Taxable Value</span>
                    <span className="font-mono font-semibold text-foreground">
                      {formatINR(ledgerResult?.summary.total_taxable_amount)}
                    </span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-border/60">
                    <span className="text-muted-foreground">Central GST (CGST)</span>
                    <span className="font-mono text-foreground">
                      {formatINR(ledgerResult?.summary.total_cgst)}
                    </span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-border/60">
                    <span className="text-muted-foreground">State GST (SGST)</span>
                    <span className="font-mono text-foreground">
                      {formatINR(ledgerResult?.summary.total_sgst)}
                    </span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-border/60">
                    <span className="text-muted-foreground">Integrated GST (IGST)</span>
                    <span className="font-mono text-foreground">
                      {formatINR(ledgerResult?.summary.total_igst)}
                    </span>
                  </div>
                  <div className="flex justify-between py-1.5 font-bold bg-muted/30 px-2 rounded">
                    <span>Total GST Amount</span>
                    <span className="font-mono text-primary">
                      {formatINR(ledgerResult?.summary.total_gst_amount)}
                    </span>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* TDS Statutory Summary */}
            <Card className="border border-border/80 shadow-sm bg-card">
              <CardContent className="p-4 space-y-3">
                <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                  <Percent className="h-4 w-4 text-sky-600" />
                  TDS Summary (Form 26AS Reconciliation)
                </h4>

                <div className="space-y-2 text-xs">
                  <div className="flex justify-between py-1 border-b border-border/60">
                    <span className="text-muted-foreground">Applicable Section</span>
                    <span className="font-mono font-semibold text-foreground">
                      Sec 194Q / 194C
                    </span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-border/60">
                    <span className="text-muted-foreground">Vendor PAN Number</span>
                    <span className="font-mono uppercase text-foreground">
                      {activeVendor?.pan_no || "PAN NOT SPECIFIED"}
                    </span>
                  </div>
                  <div className="flex justify-between py-1 border-b border-border/60">
                    <span className="text-muted-foreground">Estimated TDS Deducted</span>
                    <span className="font-mono font-semibold text-sky-600">
                      {formatINR(ledgerResult?.summary.total_tds_deducted)}
                    </span>
                  </div>
                  <div className="p-2.5 bg-muted/40 rounded-md text-[11px] text-muted-foreground flex items-start gap-2">
                    <HelpCircle className="h-4 w-4 shrink-0 text-muted-foreground mt-0.5" />
                    <span>
                      TDS deducted from vendor bills or payments is retained by VME Precast and remitted directly to the Income Tax Department under Form 26AS.
                    </span>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>
      </Tabs>
    </>
  ) : (
    <Card className="border border-dashed border-border/80 bg-card p-10 text-center my-4">
      <div className="max-w-md mx-auto space-y-3.5">
        <div className="h-12 w-12 rounded-full bg-primary/10 text-primary flex items-center justify-center mx-auto">
          <Building2 className="h-6 w-6" />
        </div>
        <h3 className="text-base font-semibold text-foreground">
          Select a Vendor / Supplier to Begin
        </h3>
        <p className="text-xs text-muted-foreground leading-relaxed">
          Choose a specific vendor from the <strong>Select Vendor / Supplier</strong> dropdown above to view their financial ledger, or select an <strong>Item / Material</strong> filter (e.g. Steel, Cement) to inspect transactions across suppliers.
        </p>
        {vendors.length > 0 && (
          <div className="pt-2">
            <p className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider mb-2">
              Quick Select Vendor:
            </p>
            <div className="flex flex-wrap justify-center gap-1.5">
              {vendors.slice(0, 6).map((v) => (
                <Button
                  key={v.id}
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs font-medium bg-background hover:bg-muted"
                  onClick={() => setSelectedVendorId(v.id)}
                >
                  {v.company_name || v.vendor_name}
                </Button>
              ))}
            </div>
          </div>
        )}
      </div>
    </Card>
  )}

      {/* ========================================== */}
      {/* 5. MODAL: CONFIGURE OPENING BALANCE        */}
      {/* ========================================== */}
      {isOpeningBalanceModalOpen && activeVendor && (
        <Dialog open={isOpeningBalanceModalOpen} onOpenChange={setIsOpeningBalanceModalOpen}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-sm font-bold">
                <Scale className="h-4 w-4 text-primary" />
                Configure Opening Balance
              </DialogTitle>
              <DialogDescription className="text-xs">
                Set opening accounting balance for <strong>{activeVendor.company_name}</strong>.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-3 py-2 text-xs">
              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <Label className="text-xs font-medium">Financial Year</Label>
                  <Input
                    value={obFormFy}
                    onChange={(e) => setObFormFy(e.target.value)}
                    placeholder="2026-2027"
                    className="h-8.5 text-xs font-mono"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-medium">As on Date</Label>
                  <Input
                    type="date"
                    value={obFormDate}
                    onChange={(e) => setObFormDate(e.target.value)}
                    className="h-8.5 text-xs"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-medium">Balance Nature</Label>
                <Select value={obFormNature} onValueChange={(val: any) => setObFormNature(val)}>
                  <SelectTrigger className="h-8.5 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="CREDIT">Credit (Cr) - Amount Payable to Vendor</SelectItem>
                    <SelectItem value="DEBIT">Debit (Dr) - Advance Paid to Vendor</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-medium">Opening Balance Amount (₹) *</Label>
                <Input
                  type="number"
                  min="0"
                  step="any"
                  value={obFormAmount}
                  onChange={(e) => setObFormAmount(e.target.value)}
                  placeholder="0.00"
                  className="h-8.5 text-xs font-mono font-bold"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-medium">Remarks / Reference</Label>
                <Input
                  value={obFormRemarks}
                  onChange={(e) => setObFormRemarks(e.target.value)}
                  placeholder="e.g. Audited balance brought forward from FY25-26"
                  className="h-8.5 text-xs"
                />
              </div>
            </div>

            <DialogFooter className="gap-2 sm:gap-0">
              <Button variant="outline" size="sm" onClick={() => setIsOpeningBalanceModalOpen(false)}>
                Cancel
              </Button>
              <Button size="sm" onClick={handleSaveOpeningBalance} className="font-semibold">
                Save Opening Balance
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* ========================================== */}
      {/* 6. MODAL: TRANSACTION DETAILS INSPECT      */}
      {/* ========================================== */}
      {viewTxModal && (
        <Dialog open={!!viewTxModal} onOpenChange={(open) => !open && setViewTxModal(null)}>
          <DialogContent className="max-w-lg">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-sm font-bold">
                <FileText className="h-4 w-4 text-primary" />
                Transaction Voucher Details
              </DialogTitle>
              <DialogDescription className="text-xs">
                Ref: {viewTxModal.reference_no} | Date: {formatDateDMY(viewTxModal.date)}
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-3 py-2 text-xs">
              <div className="grid grid-cols-2 gap-2 bg-muted/40 p-3 rounded-md">
                <div>
                  <span className="text-[10px] text-muted-foreground uppercase">Transaction Type</span>
                  <p className="font-semibold text-foreground">{viewTxModal.type_label}</p>
                </div>
                <div>
                  <span className="text-[10px] text-muted-foreground uppercase">Reference Number</span>
                  <p className="font-mono font-bold text-foreground">{viewTxModal.reference_no}</p>
                </div>
                {viewTxModal.po_number && (
                  <div>
                    <span className="text-[10px] text-muted-foreground uppercase">PO Reference</span>
                    <p className="font-mono text-foreground">{viewTxModal.po_number}</p>
                  </div>
                )}
                {viewTxModal.bill_number && (
                  <div>
                    <span className="text-[10px] text-muted-foreground uppercase">Bill Reference</span>
                    <p className="font-mono text-foreground">{viewTxModal.bill_number}</p>
                  </div>
                )}
              </div>

              <div>
                <span className="text-[10px] text-muted-foreground uppercase">Description</span>
                <p className="p-2 bg-muted/20 border border-border/70 rounded mt-0.5 text-foreground">
                  {viewTxModal.description}
                </p>
              </div>

              <div className="grid grid-cols-3 gap-2 border-t pt-2">
                <div>
                  <span className="text-[10px] text-muted-foreground uppercase">Debit (Dr)</span>
                  <p className="font-mono font-bold text-rose-600">
                    {viewTxModal.debit > 0 ? formatINR(viewTxModal.debit) : "—"}
                  </p>
                </div>
                <div>
                  <span className="text-[10px] text-muted-foreground uppercase">Credit (Cr)</span>
                  <p className="font-mono font-bold text-emerald-600">
                    {viewTxModal.credit > 0 ? formatINR(viewTxModal.credit) : "—"}
                  </p>
                </div>
                <div>
                  <span className="text-[10px] text-muted-foreground uppercase">Balance After Tx</span>
                  <p className="font-mono font-bold text-foreground">
                    {formatINR(viewTxModal.running_balance)} {viewTxModal.balance_nature}
                  </p>
                </div>
              </div>
            </div>

            <DialogFooter>
              <Button size="sm" onClick={() => setViewTxModal(null)}>
                Close
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* ========================================== */}
      {/* 6B. MODAL: PURCHASE ORDER DETAILS & ITEMS  */}
      {/* ========================================== */}
      {selectedPoForView && (
        <Dialog open={!!selectedPoForView} onOpenChange={(open) => !open && setSelectedPoForView(null)}>
          <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-sm font-bold">
                <ShoppingCart className="h-4 w-4 text-primary" />
                Purchase Order Details: {selectedPoForView.po_number}
              </DialogTitle>
              <DialogDescription className="text-xs">
                {selectedPoForView.po_type} • Date: {formatDateDMY(selectedPoForView.po_date)} • Project: {selectedPoForView.project_name || "Factory General"}
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-2 text-xs">
              {/* Financial KPI bar for this PO */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-muted/40 p-3 rounded-md border border-border">
                <div>
                  <span className="text-[10px] text-muted-foreground uppercase font-semibold">PO Value</span>
                  <p className="font-mono font-bold text-foreground">{formatINR(selectedPoForView.po_amount)}</p>
                </div>
                <div>
                  <span className="text-[10px] text-muted-foreground uppercase font-semibold">Total Billed</span>
                  <p className="font-mono font-bold text-primary">{formatINR(selectedPoForView.total_billed_amount)}</p>
                </div>
                <div>
                  <span className="text-[10px] text-muted-foreground uppercase font-semibold">Total Paid</span>
                  <p className="font-mono font-bold text-emerald-600">{formatINR(selectedPoForView.total_paid_amount)}</p>
                </div>
                <div>
                  <span className="text-[10px] text-muted-foreground uppercase font-semibold">Outstanding Due</span>
                  <p className="font-mono font-bold text-foreground">{formatINR(selectedPoForView.outstanding_balance)}</p>
                </div>
              </div>

              {/* Line items from Purchase Order table */}
              <div>
                <h4 className="font-bold text-xs mb-2 flex items-center gap-1.5">
                  <Layers className="h-3.5 w-3.5 text-primary" />
                  Purchase Order Line Items ({selectedPoForView.items?.length || 0})
                </h4>
                {selectedPoForView.items && selectedPoForView.items.length > 0 ? (
                  <div className="border border-border rounded-md overflow-hidden">
                    <Table>
                      <TableHeader className="bg-muted/70">
                        <TableRow className="text-[10px] font-bold uppercase [&_th]:font-bold">
                          <TableHead className="py-2 px-2 w-8 text-center">#</TableHead>
                          <TableHead className="py-2 px-3">Item / Description</TableHead>
                          <TableHead className="py-2 px-3">Specification</TableHead>
                          <TableHead className="py-2 px-3 text-right">Qty</TableHead>
                          <TableHead className="py-2 px-3 text-right">Unit Rate (₹)</TableHead>
                          <TableHead className="py-2 px-3 text-right">Total (₹)</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {selectedPoForView.items.map((it, idx) => (
                          <TableRow key={it.id || idx} className="text-xs hover:bg-muted/20">
                            <TableCell className="py-2 px-2 text-center font-mono text-muted-foreground">{idx + 1}</TableCell>
                            <TableCell className="py-2 px-3 font-semibold text-foreground">
                              {it.item_name || it.work_type_name || "Procured Supply Item"}
                              {it.item_code && <span className="block font-mono text-[9px] text-muted-foreground">{it.item_code}</span>}
                            </TableCell>
                            <TableCell className="py-2 px-3 text-muted-foreground text-[11px]">{it.specification || it.description || "—"}</TableCell>
                            <TableCell className="py-2 px-3 text-right font-mono">
                              {it.quantity !== undefined && it.quantity > 0 ? `${it.quantity} ${it.uom || "MT"}` : "Open Qty"}
                            </TableCell>
                            <TableCell className="py-2 px-3 text-right font-mono text-muted-foreground">
                              {it.rate > 0 ? formatINR(it.rate) : "—"}
                            </TableCell>
                            <TableCell className="py-2 px-3 text-right font-mono font-bold text-foreground">
                              {formatINR(it.total_amount || ((it.quantity || 0) * (it.rate || 0)))}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                ) : (
                  <div className="p-4 text-center text-xs text-muted-foreground border border-dashed rounded-md">
                    No line items breakdown available for this purchase contract.
                  </div>
                )}
              </div>

              {/* Linked Vendor Bills */}
              <div>
                <h4 className="font-bold text-xs mb-2 flex items-center gap-1.5">
                  <Receipt className="h-3.5 w-3.5 text-primary" />
                  Related Vendor Bills ({selectedPoForView.bills.length})
                </h4>
                {selectedPoForView.bills.length > 0 ? (
                  <div className="border border-border rounded-md overflow-hidden">
                    <Table>
                      <TableHeader className="bg-muted/70">
                        <TableRow className="text-[10px] font-bold uppercase [&_th]:font-bold">
                          <TableHead className="py-2 px-2 w-8 text-center">#</TableHead>
                          <TableHead className="py-2 px-3">Bill Date</TableHead>
                          <TableHead className="py-2 px-3">Bill Number</TableHead>
                          <TableHead className="py-2 px-3 text-right">Taxable (₹)</TableHead>
                          <TableHead className="py-2 px-3 text-right">Bill Value (₹)</TableHead>
                          <TableHead className="py-2 px-3 text-right text-amber-600 dark:text-amber-400">Debit Note (₹)</TableHead>
                          <TableHead className="py-2 px-3 text-right">Paid (₹)</TableHead>
                          <TableHead className="py-2 px-3 text-right">Balance Due (₹)</TableHead>
                          <TableHead className="py-2 px-3 text-center">Status</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {selectedPoForView.bills.map((b, idx) => (
                          <TableRow key={b.id || idx} className="text-xs hover:bg-muted/20">
                            <TableCell className="py-2 px-2 text-center font-mono text-muted-foreground">{idx + 1}</TableCell>
                            <TableCell className="py-2 px-3 font-mono text-[11px] text-muted-foreground">{formatDateDMY(b.invoice_date)}</TableCell>
                            <TableCell className="py-2 px-3 font-mono font-bold text-foreground">{b.invoice_number}</TableCell>
                            <TableCell className="py-2 px-3 text-right font-mono text-muted-foreground">{formatINR(b.taxable_subtotal)}</TableCell>
                            <TableCell className="py-2 px-3 text-right font-mono font-bold text-foreground">{formatINR(b.total_invoice_value)}</TableCell>
                            <TableCell className="py-2 px-3 text-right font-mono text-amber-600 dark:text-amber-400 font-medium">
                              {b.debit_notes_total > 0 ? formatINR(b.debit_notes_total) : "—"}
                            </TableCell>
                            <TableCell className="py-2 px-3 text-right font-mono text-emerald-600">{b.paid_amount > 0 ? formatINR(b.paid_amount) : "—"}</TableCell>
                            <TableCell className="py-2 px-3 text-right font-mono font-bold">{formatINR(b.outstanding_balance)}</TableCell>
                            <TableCell className="py-2 px-3 text-center">
                              <Badge variant="outline" className="text-[9px] py-0 px-1 font-normal">
                                {b.payment_status}
                              </Badge>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                ) : (
                  <div className="p-3 text-center text-xs text-muted-foreground border border-dashed rounded-md">
                    No vendor bills have been submitted against this Purchase Order yet.
                  </div>
                )}
              </div>
            </div>

            <DialogFooter>
              <Button size="sm" onClick={() => setSelectedPoForView(null)}>
                Close
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* ========================================== */}
      {/* 7. MODAL: PRINT PARTY STATEMENT OF ACCOUNT */}
      {/* ========================================== */}
      {isPrintModalOpen && ledgerResult && (
        <Dialog open={isPrintModalOpen} onOpenChange={setIsPrintModalOpen}>
          <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-sm font-bold">
                <Printer className="h-4 w-4 text-primary" />
                Party Statement of Account Preview
              </DialogTitle>
              <DialogDescription className="text-xs">
                Official statement formatted for {activeVendor?.company_name || "All Suppliers"}
              </DialogDescription>
            </DialogHeader>

            {/* Printable Paper Canvas */}
            <div className="p-6 bg-white text-zinc-900 border border-zinc-200 rounded-lg space-y-4 print:p-0 print:border-none print:shadow-none font-sans text-xs">
              {/* Header */}
              <div className="flex justify-between items-start border-b border-zinc-300 pb-4">
                <div>
                  <h2 className="text-lg font-bold uppercase tracking-wider text-zinc-900">
                    VME PRECAST PRIVATE LIMITED
                  </h2>
                  <p className="text-[11px] text-zinc-600">
                    Factory & Precast Yard, State Highway Road, Tamil Nadu, India
                  </p>
                  <p className="text-[11px] text-zinc-600">
                    GSTIN: 33AAACV1234M1Z5 | PAN: AAACV1234M | Phone: +91 44 2828 0000
                  </p>
                </div>
                <div className="text-right">
                  <span className="inline-block px-2.5 py-1 bg-zinc-100 font-bold uppercase tracking-wider text-xs border border-zinc-300 rounded">
                    VENDOR STATEMENT OF ACCOUNT
                  </span>
                  <p className="text-[11px] text-zinc-500 mt-1 font-mono">
                    Date: {formatDateDMY(new Date().toISOString().split("T")[0])}
                  </p>
                </div>
              </div>

              {/* Party & Period Strip */}
              <div className="grid grid-cols-2 gap-4 p-3 bg-zinc-50 border border-zinc-200 rounded text-xs">
                <div>
                  <span className="text-[10px] uppercase font-bold text-zinc-500">Party Name & Address</span>
                  <p className="font-bold text-sm text-zinc-900">{activeVendor?.company_name || "Consolidated Vendors Statement"}</p>
                  <p className="text-zinc-600">{activeVendor?.address || "All Registered Suppliers"}</p>
                  <p className="text-zinc-600 font-mono mt-0.5">
                    GSTIN: {activeVendor?.gst_no || "—"} | PAN: {activeVendor?.pan_no || "—"}
                  </p>
                </div>
                <div className="text-right space-y-1">
                  <span className="text-[10px] uppercase font-bold text-zinc-500">Statement Period</span>
                  <p className="font-semibold text-zinc-900">
                    {startDate ? formatDateDMY(startDate) : "Beginning of Records"} &nbsp;to&nbsp;{" "}
                    {endDate ? formatDateDMY(endDate) : "Present Date"}
                  </p>
                  {itemFilter !== "ALL" && (
                    <p className="text-zinc-600">
                      Material: <strong>{MATERIAL_CATEGORIES.find(c => c.id === itemFilter)?.label || itemFilter}</strong>
                    </p>
                  )}
                  <p className="text-zinc-600">
                    Payment Terms: <strong>{activeVendor?.payment_terms || "30 Days"}</strong>
                  </p>
                </div>
              </div>

              {/* Statement Table */}
              <div className="border border-zinc-300 rounded overflow-hidden">
                <table className="w-full text-left border-collapse text-[11px]">
                  <thead>
                    <tr className="bg-zinc-100 border-b border-zinc-300 font-bold uppercase text-[10px] text-zinc-700">
                      <th className="p-2 w-8 text-center">#</th>
                      <th className="p-2 w-20">Date</th>
                      <th className="p-2 w-28">Voucher / Ref</th>
                      <th className="p-2 w-24">Type</th>
                      <th className="p-2">Particulars / Description</th>
                      <th className="p-2 text-right w-24">Debit (₹)</th>
                      <th className="p-2 text-right w-24">Credit (₹)</th>
                      <th className="p-2 text-right w-28">Balance (₹)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredTransactions.map((tx, idx) => (
                      <tr key={tx.id} className="border-b border-zinc-200 hover:bg-zinc-50">
                        <td className="p-2 text-center text-zinc-500 font-mono">{idx + 1}</td>
                        <td className="p-2 font-mono whitespace-nowrap">{formatDateDMY(tx.date)}</td>
                        <td className="p-2 font-mono font-semibold">{tx.reference_no}</td>
                        <td className="p-2">{tx.type_label}</td>
                        <td className="p-2 text-zinc-700 truncate max-w-[220px]">{tx.description}</td>
                        <td className="p-2 text-right font-mono">{tx.debit > 0 ? formatINR(tx.debit) : "—"}</td>
                        <td className="p-2 text-right font-mono">{tx.credit > 0 ? formatINR(tx.credit) : "—"}</td>
                        <td className="p-2 text-right font-mono font-bold">
                          {formatINR(tx.running_balance)} {tx.balance_nature}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  {filteredTransactions.length > 0 && (
                    <tfoot>
                      <tr className="bg-zinc-100 border-t-2 border-zinc-400 font-bold text-[11px] text-zinc-900">
                        <td colSpan={5} className="p-2 uppercase tracking-wider font-bold">
                          Grand Total ({filteredTransactions.length} Entries)
                        </td>
                        <td className="p-2 text-right font-mono font-bold text-zinc-900">
                          {formatINR(txTotals.debit)}
                        </td>
                        <td className="p-2 text-right font-mono font-bold text-zinc-900">
                          {formatINR(txTotals.credit)}
                        </td>
                        <td className="p-2 text-right font-mono font-bold text-zinc-900">
                          {formatINR(closingBalance)} {closingNature}
                        </td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>

              {/* Closing Summary */}
              <div className="p-3 bg-zinc-100 rounded border border-zinc-300 flex justify-between items-center text-xs">
                <div>
                  <span className="text-[10px] uppercase font-bold text-zinc-500">Net Closing Balance</span>
                  <p className="font-bold text-sm text-zinc-900 mt-0.5">
                    {formatINR(ledgerResult.summary.current_outstanding_balance)} ({ledgerResult.summary.running_balance_nature === "Cr" ? "Amount Payable to Party" : "Advance Paid"})
                  </p>
                </div>
                <div className="text-right">
                  <span className="text-[10px] uppercase font-bold text-zinc-500">Total Transactions</span>
                  <p className="font-mono font-semibold text-zinc-900">{filteredTransactions.length} Entries</p>
                </div>
              </div>

              {/* Signatures */}
              <div className="grid grid-cols-3 gap-6 pt-8 text-center text-zinc-600 border-t border-zinc-300">
                <div className="border-t border-dashed border-zinc-400 pt-2">
                  <p className="font-semibold text-zinc-900">Prepared By</p>
                  <p className="text-[10px]">Accounts Executive</p>
                </div>
                <div className="border-t border-dashed border-zinc-400 pt-2">
                  <p className="font-semibold text-zinc-900">Verified By</p>
                  <p className="text-[10px]">Finance Manager</p>
                </div>
                <div className="border-t border-dashed border-zinc-400 pt-2">
                  <p className="font-semibold text-zinc-900">Authorized Signatory</p>
                  <p className="text-[10px]">For VME Precast Pvt Ltd</p>
                </div>
              </div>
            </div>

            <DialogFooter className="gap-2 sm:gap-0">
              <Button variant="outline" size="sm" onClick={() => setIsPrintModalOpen(false)}>
                Close
              </Button>
              <Button size="sm" onClick={() => window.print()} className="gap-1.5 font-semibold">
                <Printer className="h-4 w-4" />
                Print Now
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

