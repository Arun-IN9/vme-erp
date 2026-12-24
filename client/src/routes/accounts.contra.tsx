import { createFileRoute } from "@tanstack/react-router";
import { useState, useMemo, useRef, useEffect } from "react";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { 
  ArrowDownLeft, ArrowUpRight, Search, 
  Landmark, Wallet, Eye, Edit3, Printer, CheckCircle2, AlertCircle, AlertTriangle,
  FileText, Save, RotateCcw, Building2, UploadCloud, Paperclip,
  ShieldCheck, Check, Hash, ChevronLeft, ChevronRight, Plus, ArrowLeft, Ban,
  Download, Maximize2, Trash2, ExternalLink
} from "lucide-react";
import { 
  BankAccount, 
  LOCAL_BANK_ACCOUNTS_KEY, 
  maskAccountNumber 
} from "@/lib/bank-voucher-types";
import { 
  ContraVoucher, 
  ContraType, 
  DepositMode,
  WithdrawalMode,
  CashDenomination,
  fetchContraVouchers, 
  saveContraVoucher, 
  generateNextContraNo,
  getContraPersonName 
} from "@/lib/contra-types";
import { fetchMergedLedgerAccounts } from "@/lib/ledger-accounts";

export const Route = createFileRoute("/accounts/contra")({
  head: () => ({
    meta: [
      { title: "Contra Vouchers · Precast ERP" },
      { name: "description", content: "Record internal bank deposits and withdrawals with verified double-entry ledgers." }
    ]
  }),
  component: ContraPage,
});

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
    const parts = dateStr.split("-");
    if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
    return dateStr;
  } catch {
    return dateStr;
  }
}

async function readFileAsOptimizedDataUrl(file: File): Promise<{ dataUrl: string; name: string }> {
  return new Promise((resolve, reject) => {
    const isImage = file.type.startsWith("image/") || /\.(jpe?g|png|webp|gif|svg)$/i.test(file.name);
    if (!isImage) {
      // PDF or documents
      const reader = new FileReader();
      reader.onload = (e) => resolve({ dataUrl: e.target?.result as string, name: file.name });
      reader.onerror = reject;
      reader.readAsDataURL(file);
      return;
    }

    // For images: optimize to max 1600px with 0.82 JPEG quality
    const img = new Image();
    const reader = new FileReader();
    reader.onload = (e) => {
      img.src = e.target?.result as string;
    };
    reader.onerror = reject;

    img.onload = () => {
      const maxDim = 1600;
      let width = img.width;
      let height = img.height;
      if (width > maxDim || height > maxDim) {
        if (width > height) {
          height = Math.round((height * maxDim) / width);
          width = maxDim;
        } else {
          width = Math.round((width * maxDim) / height);
          height = maxDim;
        }
      }
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        resolve({ dataUrl: img.src, name: file.name });
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      const compressed = canvas.toDataURL("image/jpeg", 0.82);
      resolve({ dataUrl: compressed, name: file.name });
    };

    img.onerror = () => {
      const rawReader = new FileReader();
      rawReader.onload = (ev) => resolve({ dataUrl: ev.target?.result as string, name: file.name });
      rawReader.onerror = reject;
      rawReader.readAsDataURL(file);
    };

    reader.readAsDataURL(file);
  });
}

export function ContraPage() {
  const qc = useQueryClient();
  const [activeTab, setActiveTab] = useState<string>("list");
  const [contraSearch, setContraSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<string>("ALL");
  const [colFilters, setColFilters] = useState<ColumnFilterState>(emptyColumnFilterState);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState<string>("all");

  const handleColFilterChange = (next: ColumnFilterState) => {
    setColFilters(next);
    setCurrentPage(1);
  };

  // View & Edit Modals
  const [selectedForView, setSelectedForView] = useState<ContraVoucher | null>(null);
  const [editingVoucher, setEditingVoucher] = useState<ContraVoucher | null>(null);
  const [previewAttachment, setPreviewAttachment] = useState<{ url: string; title: string; type?: string } | null>(null);

  // File Attachment inputs
  const depFileInputRef = useRef<HTMLInputElement>(null);
  const wdlFileInputRef = useRef<HTMLInputElement>(null);

  // 1. Fetch Bank Accounts from DB or local
  const { data: bankAccounts = [] } = useQuery<BankAccount[]>({
    queryKey: ["bank_accounts_for_contra"],
    queryFn: async () => {
      try {
        const { data, error } = await (supabase as any)
          .from("bank_master")
          .select("*")
          .order("bank_name");
        if (error) {
          console.warn("bank_master fetch error:", error);
          return [];
        }
        return (data || []).filter((b: any) => b.status === "Active");
      } catch {
        return [];
      }
    }
  });

  // 2. Fetch Contra Vouchers
  const { data: contraList = [], isLoading } = useQuery({
    queryKey: ["contra_vouchers_all"],
    queryFn: fetchContraVouchers,
  });

  // 3. Fetch Cash-in-Hand Accounts from COA
  const { data: cashAccounts = [] } = useQuery({
    queryKey: ["cash_in_hand_accounts"],
    queryFn: async () => {
      const list = await fetchMergedLedgerAccounts();
      return list.filter((a) => a.is_active && a.sub_group === "Cash-in-Hand");
    },
  });

  // -----------------------------------------------------------
  // A. DEPOSIT FORM STATE
  // -----------------------------------------------------------
  const [depTxDate, setDepTxDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [depValueDate, setDepValueDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [depAmount, setDepAmount] = useState<number | "">("");
  const [depositedBy, setDepositedBy] = useState("");
  const [depBankId, setDepBankId] = useState("");
  const [depCashLedgerId, setDepCashLedgerId] = useState("");
  const [depositMode, setDepositMode] = useState<DepositMode | "">("");
  const [depRefNo, setDepRefNo] = useState("");
  const [depRemarks, setDepRemarks] = useState("");
  const [depAttachmentName, setDepAttachmentName] = useState("");
  const [depAttachmentUrl, setDepAttachmentUrl] = useState("");

  const handleDepFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setDepAttachmentName(f.name);
    try {
      const res = await readFileAsOptimizedDataUrl(f);
      setDepAttachmentName(res.name);
      setDepAttachmentUrl(res.dataUrl);
    } catch {
      toast.error("Failed to read attachment file");
    }
  };

  // Mode 1: Cash Deposit
  const [depSlipNo, setDepSlipNo] = useState("");
  const [depChannel, setDepChannel] = useState<"COUNTER" | "CDM" | "">("");
  const [depBranch, setDepBranch] = useState("");
  const [depPurpose, setDepPurpose] = useState("");
  const [denom500, setDenom500] = useState<number | "">("");
  const [denom200, setDenom200] = useState<number | "">("");
  const [denom100, setDenom100] = useState<number | "">("");
  const [denom50, setDenom50] = useState<number | "">("");
  const [denom20, setDenom20] = useState<number | "">("");
  const [denom10, setDenom10] = useState<number | "">("");
  const [denom5, setDenom5] = useState<number | "">("");

  // Mode 2: Cheque
  const [chequeNo, setChequeNo] = useState("");
  const [chequeDate, setChequeDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [drawerName, setDrawerName] = useState("");
  const [drawerBank, setDrawerBank] = useState("");
  const [drawerBranch, setDrawerBranch] = useState("");
  const [realizationDate, setRealizationDate] = useState("");

  // Mode 3: Electronic (NEFT / RTGS / IMPS)
  const [electronicMode, setElectronicMode] = useState<"NEFT" | "RTGS" | "IMPS" | "">("");
  const [utrNo, setUtrNo] = useState("");
  const [remitterName, setRemitterName] = useState("");
  const [remitterBank, setRemitterBank] = useState("");
  const [remitterAccountNo, setRemitterAccountNo] = useState("");
  const [remitterIfsc, setRemitterIfsc] = useState("");
  const [depBankCharges, setDepBankCharges] = useState<number | "">("");

  // Mode 4: Demand Draft (DD)
  const [ddNo, setDdNo] = useState("");
  const [ddDate, setDdDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [ddIssuingBank, setDdIssuingBank] = useState("");
  const [ddIssuingBranch, setDdIssuingBranch] = useState("");
  const [ddPayableAt, setDdPayableAt] = useState("");
  const [ddPayeeName, setDdPayeeName] = useState("");

  // -----------------------------------------------------------
  // B. WITHDRAWAL FORM STATE
  // -----------------------------------------------------------
  const [wdlTxDate, setWdlTxDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [wdlValueDate, setWdlValueDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [wdlAmount, setWdlAmount] = useState<number | "">("");
  const [withdrawnBy, setWithdrawnBy] = useState("");
  const [wdlBankId, setWdlBankId] = useState("");
  const [wdlCashLedgerId, setWdlCashLedgerId] = useState("");
  const [withdrawalMode, setWithdrawalMode] = useState<WithdrawalMode | "">("");
  const [wdlRefNo, setWdlRefNo] = useState("");
  const [wdlBankCharges, setWdlBankCharges] = useState<number | "">("");
  const [wdlRemarks, setWdlRemarks] = useState("");
  const [wdlAttachmentName, setWdlAttachmentName] = useState("");
  const [wdlAttachmentUrl, setWdlAttachmentUrl] = useState("");

  const handleWdlFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setWdlAttachmentName(f.name);
    try {
      const res = await readFileAsOptimizedDataUrl(f);
      setWdlAttachmentName(res.name);
      setWdlAttachmentUrl(res.dataUrl);
    } catch {
      toast.error("Failed to read attachment file");
    }
  };

  // WDL Mode 1: ATM
  const [atmTxnRef, setAtmTxnRef] = useState("");
  const [atmWithdrawalDate, setAtmWithdrawalDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [atmLocation, setAtmLocation] = useState("");
  const [atmTerminalId, setAtmTerminalId] = useState("");
  const [cardLastFour, setCardLastFour] = useState("");

  // WDL Mode 2: Cheque
  const [wdlChequeNo, setWdlChequeNo] = useState("");
  const [wdlChequeDate, setWdlChequeDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [wdlPayeeName, setWdlPayeeName] = useState("Self");
  const [chequeType, setChequeType] = useState<"SELF" | "BEARER" | "ORDER" | "">("");
  const [wdlChequeStatus, setWdlChequeStatus] = useState<"Issued" | "Cleared" | "Cancelled" | "">("");

  // WDL Mode 3: Demand Draft (DD) Issue
  const [wdlDdNo, setWdlDdNo] = useState("");
  const [wdlDdDate, setWdlDdDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [wdlBeneficiary, setWdlBeneficiary] = useState("");
  const [wdlDdPayableAt, setWdlDdPayableAt] = useState("");
  const [wdlDdIssuingBranch, setWdlDdIssuingBranch] = useState("");

  // WDL Mode 4: Cash Counter
  const [counterSlipNo, setCounterSlipNo] = useState("");
  const [recipientName, setRecipientName] = useState("");
  const [authorizedPerson, setAuthorizedPerson] = useState("");
  const [bankRefNo, setBankRefNo] = useState("");

  // WDL Mode 5: Bank Transfer (Internal)
  const [wdlTransferType, setWdlTransferType] = useState<"NEFT" | "RTGS" | "IMPS" | "">("");
  const [wdlBeneficiaryName, setWdlBeneficiaryName] = useState("");
  const [wdlBeneficiaryAccountNo, setWdlBeneficiaryAccountNo] = useState("");
  const [wdlBeneficiaryIfsc, setWdlBeneficiaryIfsc] = useState("");
  const [wdlUtrNo, setWdlUtrNo] = useState("");
  // Own bank account receiving the transfer (Contra: Bank -> Bank)
  const [wdlToBankId, setWdlToBankId] = useState("");

  // WDL Mode 6: Other
  const [modeDescription, setModeDescription] = useState("");

  // Selected Target Bank Details Helpers
  const selectedDepBank = useMemo(() => {
    return bankAccounts.find(b => b.id === depBankId);
  }, [depBankId, bankAccounts]);

  const selectedWdlBank = useMemo(() => {
    return bankAccounts.find(b => b.id === wdlBankId);
  }, [wdlBankId, bankAccounts]);

  const selectedDepCashAccount = useMemo(() => {
    return cashAccounts.find(a => a.id === depCashLedgerId);
  }, [depCashLedgerId, cashAccounts]);

  const selectedWdlCashAccount = useMemo(() => {
    return cashAccounts.find(a => a.id === wdlCashLedgerId);
  }, [wdlCashLedgerId, cashAccounts]);

  const getContraAccounts = (c: ContraVoucher) => {
    const isDeposit = c.contra_type === "DEPOSIT" || c.contra_type === "CASH_DEPOSIT";
    if (isDeposit) {
      return {
        fromName: c.cash_ledger_name || "Cash in Hand",
        fromSub: "COA Cash-in-Hand",
        toName: c.destination_bank_name || "—",
        toSub: c.destination_account_no ? `A/C: ${maskAccountNumber(c.destination_account_no)}` : "",
      };
    }
    const isBankTransfer = c.withdrawal_mode === "BANK_TRANSFER" && Boolean(c.destination_bank_name);
    return {
      fromName: c.source_bank_name || "—",
      fromSub: c.source_account_no ? `A/C: ${maskAccountNumber(c.source_account_no)}` : "",
      toName: isBankTransfer ? (c.destination_bank_name || "—") : (c.cash_ledger_name || "Cash in Hand"),
      toSub: isBankTransfer
        ? (c.destination_account_no ? `A/C: ${maskAccountNumber(c.destination_account_no)}` : "")
        : "COA Cash-in-Hand",
    };
  };

  // Denominations Total
  const calculatedDenomTotal = useMemo(() => {
    const d500 = (Number(denom500) || 0) * 500;
    const d200 = (Number(denom200) || 0) * 200;
    const d100 = (Number(denom100) || 0) * 100;
    const d50 = (Number(denom50) || 0) * 50;
    const d20 = (Number(denom20) || 0) * 20;
    const d10 = (Number(denom10) || 0) * 10;
    const d5 = (Number(denom5) || 0) * 5;
    return d500 + d200 + d100 + d50 + d20 + d10 + d5;
  }, [denom500, denom200, denom100, denom50, denom20, denom10, denom5]);

  // KPIs
  const kpiStats = useMemo(() => {
    let deposits = 0;
    let withdrawals = 0;

    contraList.forEach(c => {
      if (c.status === "Cancelled") return;
      if (c.contra_type === "DEPOSIT" || c.contra_type === "CASH_DEPOSIT") deposits += Number(c.amount || 0);
      else if (c.contra_type === "WITHDRAWAL" || c.contra_type === "CASH_WITHDRAWAL") withdrawals += Number(c.amount || 0);
    });

    return {
      deposits,
      withdrawals,
      totalCount: contraList.length
    };
  }, [contraList]);

  // Filtered List (expanded into paired Deposit + Withdrawal rows per contra voucher)
  const filteredContraList = useMemo(() => {
    const base = contraList.filter(c => {
      if (typeFilter === "DEPOSIT" && c.contra_type !== "DEPOSIT" && c.contra_type !== "CASH_DEPOSIT") return false;
      if (typeFilter === "WITHDRAWAL" && c.contra_type !== "WITHDRAWAL" && c.contra_type !== "CASH_WITHDRAWAL") return false;
      if (statusFilter !== "ALL" && (c.status || "Confirmed") !== statusFilter) return false;
      if (!contraSearch.trim()) return true;
      const q = contraSearch.toLowerCase();
      const accts = getContraAccounts(c);
      return (
        c.contra_no?.toLowerCase().includes(q) ||
        getContraPersonName(c).toLowerCase().includes(q) ||
        accts.fromName.toLowerCase().includes(q) ||
        accts.toName.toLowerCase().includes(q) ||
        c.destination_bank_name?.toLowerCase().includes(q) ||
        c.source_bank_name?.toLowerCase().includes(q) ||
        c.cash_ledger_name?.toLowerCase().includes(q) ||
        c.deposited_by?.toLowerCase().includes(q) ||
        c.depositor_name?.toLowerCase().includes(q) ||
        c.withdrawn_by?.toLowerCase().includes(q) ||
        c.deposit_ref_no?.toLowerCase().includes(q) ||
        c.withdrawal_ref_no?.toLowerCase().includes(q) ||
        c.cheque_no?.toLowerCase().includes(q) ||
        c.utr_no?.toLowerCase().includes(q) ||
        c.remarks?.toLowerCase().includes(q) ||
        c.purpose?.toLowerCase().includes(q)
      );
    });

    const pairedRows = base.flatMap((c) => {
      const isDep = c.contra_type === "DEPOSIT" || c.contra_type === "CASH_DEPOSIT";
      return isDep
        ? [
            { voucher: c, leg: "DEPOSIT" as const },
            { voucher: c, leg: "WITHDRAWAL" as const },
          ]
        : [
            { voucher: c, leg: "WITHDRAWAL" as const },
            { voucher: c, leg: "DEPOSIT" as const },
          ];
    });

    return applyColumnFilters(pairedRows, colFilters, (row, key) => {
      const item = row.voucher;
      const isPrimaryDeposit = item.contra_type === "DEPOSIT" || item.contra_type === "CASH_DEPOSIT";
      const accts = getContraAccounts(item);
      switch (key) {
        case "transaction_date": return item.transaction_date || "";
        case "contra_no": return item.contra_no || "";
        case "person_name": return getContraPersonName(item);
        case "type": return row.leg === "DEPOSIT" ? "Deposit" : "Withdrawal";
        case "from_account": return accts.fromName;
        case "to_account": return accts.toName;
        case "mode": return (isPrimaryDeposit ? item.deposit_mode : item.withdrawal_mode) || "";
        case "amount": return String(item.amount ?? 0);
        case "status": return item.status || "Confirmed";
        default: return (item as any)[key] ?? "";
      }
    });
  }, [contraList, typeFilter, statusFilter, contraSearch, colFilters]);

  // Pagination calculation
  const rowsPerPage = pageSize === "all" ? (filteredContraList.length || 1) : Number(pageSize);
  const totalPages = pageSize === "all" ? 1 : Math.max(1, Math.ceil(filteredContraList.length / rowsPerPage));
  const paginatedContraList = useMemo(() => {
    if (pageSize === "all") return filteredContraList;
    const start = (currentPage - 1) * rowsPerPage;
    return filteredContraList.slice(start, start + rowsPerPage);
  }, [filteredContraList, currentPage, rowsPerPage, pageSize]);

  const startIndex = pageSize === "all" ? 0 : (currentPage - 1) * rowsPerPage;

  useEffect(() => {
    if (currentPage > totalPages && totalPages > 0) {
      setCurrentPage(1);
    }
  }, [currentPage, totalPages]);

  // -----------------------------------------------------------
  // SAVE MUTATION
  // -----------------------------------------------------------
  const saveContraMut = useMutation({
    mutationFn: async (payload: ContraVoucher) => {
      return await saveContraVoucher(payload);
    },
    onSuccess: (saved) => {
      qc.invalidateQueries({ queryKey: ["contra_vouchers_all"] });
      toast.success(`Contra Voucher ${saved.contra_no} saved successfully!`);
      setActiveTab("list");
      setEditingVoucher(null);
      resetForms();
      setIsFormOpen(false);
    },
    onError: (err: any) => {
      toast.error(err.message || "Failed to save contra voucher");
    }
  });

  const resetForms = () => {
    setDepAmount("");
    setDepositedBy("");
    setDepBankId("");
    setDepCashLedgerId("");
    setDepositMode("");
    setDepRefNo("");
    setDepRemarks("");
    setDepAttachmentName("");
    setDepAttachmentUrl("");
    if (depFileInputRef.current) depFileInputRef.current.value = "";
    setDepSlipNo("");
    setDepChannel("");
    setDepBranch("");
    setDepPurpose("");
    setDenom500("");
    setDenom200("");
    setDenom100("");
    setDenom50("");
    setDenom20("");
    setDenom10("");
    setDenom5("");
    setChequeNo("");
    setDrawerName("");
    setDrawerBank("");
    setDrawerBranch("");
    setRealizationDate("");
    setElectronicMode("");
    setUtrNo("");
    setRemitterName("");
    setRemitterBank("");
    setRemitterAccountNo("");
    setRemitterIfsc("");
    setDepBankCharges("");
    setDdNo("");
    setDdIssuingBank("");
    setDdIssuingBranch("");
    setDdPayableAt("");
    setDdPayeeName("");

    setWdlAmount("");
    setWithdrawnBy("");
    setWdlBankId("");
    setWdlCashLedgerId("");
    setWithdrawalMode("");
    setWdlRefNo("");
    setWdlBankCharges("");
    setWdlRemarks("");
    setWdlAttachmentName("");
    setWdlAttachmentUrl("");
    if (wdlFileInputRef.current) wdlFileInputRef.current.value = "";
    setAtmTxnRef("");
    setAtmLocation("");
    setAtmTerminalId("");
    setCardLastFour("");
    setWdlChequeNo("");
    setWdlPayeeName("Self");
    setChequeType("");
    setWdlChequeStatus("");
    setWdlDdNo("");
    setWdlBeneficiary("");
    setWdlDdPayableAt("");
    setWdlDdIssuingBranch("");
    setCounterSlipNo("");
    setRecipientName("");
    setAuthorizedPerson("");
    setBankRefNo("");
    setWdlTransferType("");
    setWdlBeneficiaryName("");
    setWdlBeneficiaryAccountNo("");
    setWdlBeneficiaryIfsc("");
    setWdlUtrNo("");
    setWdlToBankId("");
    setModeDescription("");
  };

  // -----------------------------------------------------------
  // HANDLE SUBMIT DEPOSIT
  // -----------------------------------------------------------
  const handleSubmitDeposit = (e: React.FormEvent) => {
    e.preventDefault();

    if (!depAmount || Number(depAmount) <= 0) {
      toast.error("Please enter a valid positive deposit amount greater than zero.");
      return;
    }
    if (!depositedBy.trim()) {
      toast.error("Please enter the name of the person who deposited.");
      return;
    }
    if (!depBankId || !selectedDepBank) {
      toast.error("Please select a destination Bank Account from the configured bank list.");
      return;
    }
    if (!depCashLedgerId || !selectedDepCashAccount) {
      toast.error("Please select a Cash Account from the Chart of Accounts.");
      return;
    }
    if (!depositMode) {
      toast.error("Please select a Deposit Mode / Type.");
      return;
    }

    // Mode-specific validations & duplicate prevention
    if (depositMode === "CASH" && !depChannel) {
      toast.error("Please select a Deposit Channel.");
      return;
    }
    if (depositMode === "CHEQUE") {
      if (!chequeNo.trim()) {
        toast.error("Cheque Number is mandatory for Cheque Deposit.");
        return;
      }
      if (!drawerName.trim()) {
        toast.error("Drawer Name is mandatory for Cheque Deposit.");
        return;
      }
      // Check duplicate cheque
      const dup = contraList.find(c => c.cheque_no === chequeNo.trim() && c.id !== editingVoucher?.id && c.status !== "Cancelled");
      if (dup) {
        toast.error(`Cheque number ${chequeNo} has already been registered in voucher ${dup.contra_no}.`);
        return;
      }
    }

    if (depositMode === "ELECTRONIC") {
      if (!electronicMode) {
        toast.error("Please select a Transfer Mode.");
        return;
      }
      if (!utrNo.trim()) {
        toast.error("UTR / Reference number is mandatory for electronic transfer deposit.");
        return;
      }
      if (!remitterName.trim()) {
        toast.error("Remitter Name is mandatory for electronic transfer deposit.");
        return;
      }
      // Check duplicate UTR
      const dup = contraList.find(c => (c.utr_no === utrNo.trim() || c.deposit_ref_no === utrNo.trim()) && c.id !== editingVoucher?.id && c.status !== "Cancelled");
      if (dup) {
        toast.error(`UTR reference ${utrNo} has already been registered in voucher ${dup.contra_no}.`);
        return;
      }
    }

    if (depositMode === "DEMAND_DRAFT") {
      if (!ddNo.trim()) {
        toast.error("Demand Draft (DD) number is mandatory.");
        return;
      }
      if (!ddIssuingBank.trim()) {
        toast.error("DD Issuing Bank name is mandatory.");
        return;
      }
    }

    const nextNo = editingVoucher ? editingVoucher.contra_no : generateNextContraNo("DEPOSIT", contraList);
    const voucherId = editingVoucher ? editingVoucher.id : `contra-dep-${Date.now()}`;

    // Denominations validation: for Cash Deposit, denomination total must match deposit amount exactly
    if (depositMode === "CASH") {
      const depAmt = Number(depAmount) || 0;
      if (depAmt > 0 && calculatedDenomTotal !== depAmt) {
        toast.error(`Denomination total (₹${calculatedDenomTotal.toLocaleString("en-IN")}) does not match Deposit Amount (₹${depAmt.toLocaleString("en-IN")}). The entry cannot be saved until denominations match exactly.`);
        return;
      }
    }

    const denominations: CashDenomination[] = [];
    if (depositMode === "CASH") {
      if (Number(denom500) > 0) denominations.push({ note: 500, count: Number(denom500) });
      if (Number(denom200) > 0) denominations.push({ note: 200, count: Number(denom200) });
      if (Number(denom100) > 0) denominations.push({ note: 100, count: Number(denom100) });
      if (Number(denom50) > 0) denominations.push({ note: 50, count: Number(denom50) });
      if (Number(denom20) > 0) denominations.push({ note: 20, count: Number(denom20) });
      if (Number(denom10) > 0) denominations.push({ note: 10, count: Number(denom10) });
      if (Number(denom5) > 0) denominations.push({ note: 5, count: Number(denom5) });
    }

    const voucherPayload: ContraVoucher = {
      id: voucherId,
      contra_no: nextNo,
      contra_type: "DEPOSIT",
      transaction_date: depTxDate,
      value_date: depValueDate,
      amount: Number(depAmount),
      status: "Pending",
      remarks: depRemarks,
      attachment_name: depAttachmentName || editingVoucher?.attachment_name,
      attachment_url: depAttachmentUrl || editingVoucher?.attachment_url,

      // Common Deposit fields
      deposit_mode: depositMode as DepositMode,
      deposited_by: depositedBy.trim(),
      deposit_ref_no: editingVoucher?.deposit_ref_no,

      // Auto-filled destination bank details
      destination_bank_id: selectedDepBank.id,
      destination_bank_name: selectedDepBank.bank_name,
      destination_account_no: selectedDepBank.account_number,
      destination_account_holder: selectedDepBank.account_name || "VME Precast Pvt Ltd",
      destination_ifsc: selectedDepBank.ifsc,
      destination_branch: selectedDepBank.branch,

      // Cash Deposit
      deposit_channel: (depChannel || undefined) as "COUNTER" | "CDM" | undefined,
      deposit_branch: depBranch.trim() || undefined,
      depositor_name: depositedBy.trim(),
      purpose: depPurpose.trim() || depRemarks.trim(),
      cash_denominations: denominations.length > 0 ? denominations : undefined,

      // Cheque
      cheque_no: depositMode === "CHEQUE" ? chequeNo.trim() : undefined,
      cheque_date: depositMode === "CHEQUE" ? chequeDate : undefined,
      drawer_name: depositMode === "CHEQUE" ? drawerName.trim() : undefined,
      drawer_bank: depositMode === "CHEQUE" ? drawerBank.trim() : undefined,
      drawer_branch: depositMode === "CHEQUE" ? drawerBranch.trim() : undefined,
      realization_date: depositMode === "CHEQUE" ? (realizationDate || undefined) : undefined,

      // Electronic
      transfer_mode: depositMode === "ELECTRONIC" ? (electronicMode || undefined) as "NEFT" | "RTGS" | "IMPS" | undefined : undefined,
      utr_no: depositMode === "ELECTRONIC" ? utrNo.trim() : undefined,
      remitter_name: depositMode === "ELECTRONIC" ? remitterName.trim() : undefined,
      remitter_bank: depositMode === "ELECTRONIC" ? remitterBank.trim() : undefined,
      remitter_account_no: depositMode === "ELECTRONIC" ? remitterAccountNo.trim() : undefined,
      remitter_ifsc: depositMode === "ELECTRONIC" ? remitterIfsc.trim() : undefined,
      bank_charges: depositMode === "ELECTRONIC" ? (Number(depBankCharges) || 0) : undefined,

      // DD
      dd_no: depositMode === "DEMAND_DRAFT" ? ddNo.trim() : undefined,
      dd_date: depositMode === "DEMAND_DRAFT" ? ddDate : undefined,
      dd_issuing_bank: depositMode === "DEMAND_DRAFT" ? ddIssuingBank.trim() : undefined,
      dd_issuing_branch: depositMode === "DEMAND_DRAFT" ? ddIssuingBranch.trim() : undefined,
      dd_payable_at: depositMode === "DEMAND_DRAFT" ? ddPayableAt.trim() : undefined,
      payee_name: depositMode === "DEMAND_DRAFT" ? ddPayeeName.trim() : undefined,

      // Double-entry ledgers
      cash_ledger_id: selectedDepCashAccount.id,
      cash_ledger_name: selectedDepCashAccount.account_name,
      ledger_debit: `${selectedDepBank.bank_name} - ${maskAccountNumber(selectedDepBank.account_number)}`,
      ledger_credit: depositMode === "CASH" || depositMode === "CHALLAN" 
        ? selectedDepCashAccount.account_name 
        : (depositMode === "CHEQUE" ? "Cheque Inward Clearing A/c" : "Bank Inward Electronic Clearing A/c"),

      audit_trail: [
        ...(editingVoucher?.audit_trail || []),
        {
          timestamp: new Date().toISOString(),
          action: editingVoucher ? "UPDATED" : "CONFIRMED",
          user: "Accounts Officer",
          details: `Deposit of ₹${Number(depAmount).toLocaleString("en-IN")} into ${selectedDepBank.bank_name}`
        }
      ],

      created_at: editingVoucher?.created_at || new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    saveContraMut.mutate(voucherPayload);
  };

  // -----------------------------------------------------------
  // HANDLE SUBMIT WITHDRAWAL
  // -----------------------------------------------------------
  const handleSubmitWithdrawal = (e: React.FormEvent) => {
    e.preventDefault();

    if (!wdlAmount || Number(wdlAmount) <= 0) {
      toast.error("Please enter a valid positive withdrawal amount greater than zero.");
      return;
    }
    if (!withdrawnBy.trim()) {
      toast.error("Withdrawn By (person name) is mandatory.");
      return;
    }
    if (!wdlBankId || !selectedWdlBank) {
      toast.error("Please select a source Bank Account from the configured bank list.");
      return;
    }
    if (!withdrawalMode) {
      toast.error("Please select a Withdrawal Mode.");
      return;
    }
    if (withdrawalMode !== "BANK_TRANSFER" && (!wdlCashLedgerId || !selectedWdlCashAccount)) {
      toast.error("Please select a Cash Account from the Chart of Accounts.");
      return;
    }

    // Mode validations
    if (withdrawalMode === "ATM") {
      if (!atmTxnRef.trim()) {
        toast.error("ATM Transaction Reference / RRN is mandatory.");
        return;
      }
      if (!atmLocation.trim()) {
        toast.error("ATM Location is mandatory.");
        return;
      }
      if (cardLastFour.trim() && cardLastFour.trim().length !== 4) {
        toast.error("Card last four digits must be exactly 4 digits.");
        return;
      }
    }

    if (withdrawalMode === "CHEQUE") {
      if (!wdlChequeNo.trim()) {
        toast.error("Cheque Number is mandatory for Cheque Withdrawal.");
        return;
      }
      if (!chequeType) {
        toast.error("Please select a Cheque Type.");
        return;
      }
      if (!wdlChequeStatus) {
        toast.error("Please select a Cheque Status.");
        return;
      }
      // Check duplicate cheque
      const dup = contraList.find(c => c.cheque_no === wdlChequeNo.trim() && c.id !== editingVoucher?.id && c.status !== "Cancelled");
      if (dup) {
        toast.error(`Cheque number ${wdlChequeNo} has already been recorded in voucher ${dup.contra_no}.`);
        return;
      }
    }

    if (withdrawalMode === "DEMAND_DRAFT") {
      if (!wdlDdNo.trim()) {
        toast.error("Demand Draft number is mandatory.");
        return;
      }
      if (!wdlBeneficiary.trim()) {
        toast.error("DD Beneficiary name is mandatory.");
        return;
      }
    }

    if (withdrawalMode === "CASH_COUNTER") {
      if (!counterSlipNo.trim()) {
        toast.error("Withdrawal Slip / Token Number is mandatory.");
        return;
      }
      if (!recipientName.trim()) {
        toast.error("Recipient Name is mandatory.");
        return;
      }
      if (!authorizedPerson.trim()) {
        toast.error("Authorized Person Name is mandatory.");
        return;
      }
    }

    if (withdrawalMode === "BANK_TRANSFER") {
      if (!wdlTransferType) {
        toast.error("Please select a Transfer Type.");
        return;
      }
      if (!wdlToBankId) {
        toast.error("Select the bank account receiving the transfer.");
        return;
      }
      if (wdlToBankId === wdlBankId) {
        toast.error("From and To bank accounts must be different.");
        return;
      }
      if (!wdlUtrNo.trim()) {
        toast.error("UTR / Reference number is mandatory.");
        return;
      }
    }

    const toBank = withdrawalMode === "BANK_TRANSFER" ? bankAccounts.find((b) => b.id === wdlToBankId) : undefined;
    const nextNo = editingVoucher ? editingVoucher.contra_no : generateNextContraNo("WITHDRAWAL", contraList);
    const voucherId = editingVoucher ? editingVoucher.id : `contra-wdl-${Date.now()}`;

    const voucherPayload: ContraVoucher = {
      id: voucherId,
      contra_no: nextNo,
      contra_type: "WITHDRAWAL",
      transaction_date: wdlTxDate,
      value_date: wdlValueDate,
      amount: Number(wdlAmount),
      status: "Pending",
      remarks: wdlRemarks,
      attachment_name: wdlAttachmentName || editingVoucher?.attachment_name,
      attachment_url: wdlAttachmentUrl || editingVoucher?.attachment_url,

      // Common Withdrawal fields
      withdrawal_mode: withdrawalMode as WithdrawalMode,
      withdrawn_by: withdrawnBy.trim(),
      withdrawal_ref_no: wdlRefNo.trim() || undefined,
      bank_charges: Number(wdlBankCharges) || 0,

      // Auto-filled source bank details
      source_bank_id: selectedWdlBank.id,
      source_bank_name: selectedWdlBank.bank_name,
      source_account_no: selectedWdlBank.account_number,
      source_account_holder: selectedWdlBank.account_name || "VME Precast Pvt Ltd",
      source_ifsc: selectedWdlBank.ifsc,
      source_branch: selectedWdlBank.branch,

      // Transfer to own bank account: receiving bank (Contra Bank -> Bank)
      ...(withdrawalMode === "BANK_TRANSFER" && toBank
        ? {
            destination_bank_id: toBank.id,
            destination_bank_name: toBank.bank_name,
            destination_account_no: toBank.account_number,
            destination_account_holder: toBank.account_name || "VME Precast Pvt Ltd",
            destination_ifsc: toBank.ifsc,
            destination_branch: toBank.branch,
          }
        : {}),

      // Mode 1: ATM
      atm_txn_ref: withdrawalMode === "ATM" ? atmTxnRef.trim() : undefined,
      withdrawal_date: withdrawalMode === "ATM" ? atmWithdrawalDate : undefined,
      atm_location: withdrawalMode === "ATM" ? atmLocation.trim() : undefined,
      terminal_id: withdrawalMode === "ATM" ? (atmTerminalId.trim() || undefined) : undefined,
      card_last_four: withdrawalMode === "ATM" ? (cardLastFour.trim() || undefined) : undefined,

      // Mode 2: Cheque
      cheque_no: withdrawalMode === "CHEQUE" ? wdlChequeNo.trim() : undefined,
      cheque_date: withdrawalMode === "CHEQUE" ? wdlChequeDate : undefined,
      payee_name: withdrawalMode === "CHEQUE" ? wdlPayeeName.trim() : undefined,
      cheque_type: withdrawalMode === "CHEQUE" ? (chequeType || undefined) as "SELF" | "BEARER" | "ORDER" | undefined : undefined,
      cheque_status: withdrawalMode === "CHEQUE" ? (wdlChequeStatus || undefined) as "Issued" | "Cleared" | "Cancelled" | undefined : undefined,

      // Mode 3: DD
      dd_no: withdrawalMode === "DEMAND_DRAFT" ? wdlDdNo.trim() : undefined,
      dd_date: withdrawalMode === "DEMAND_DRAFT" ? wdlDdDate : undefined,
      dd_beneficiary: withdrawalMode === "DEMAND_DRAFT" ? wdlBeneficiary.trim() : undefined,
      dd_payable_at: withdrawalMode === "DEMAND_DRAFT" ? wdlDdPayableAt.trim() : undefined,
      dd_issuing_branch: withdrawalMode === "DEMAND_DRAFT" ? wdlDdIssuingBranch.trim() : undefined,

      // Mode 4: Cash Counter
      counter_slip_no: withdrawalMode === "CASH_COUNTER" ? counterSlipNo.trim() : undefined,
      recipient_name: withdrawalMode === "CASH_COUNTER" ? recipientName.trim() : undefined,
      authorized_person: withdrawalMode === "CASH_COUNTER" ? authorizedPerson.trim() : undefined,
      bank_ref_no: withdrawalMode === "CASH_COUNTER" ? (bankRefNo.trim() || undefined) : undefined,

      // Mode 5: Bank Transfer
      transfer_mode: withdrawalMode === "BANK_TRANSFER" ? (wdlTransferType || undefined) as "NEFT" | "RTGS" | "IMPS" | undefined : undefined,
      beneficiary_name: withdrawalMode === "BANK_TRANSFER" ? wdlBeneficiaryName.trim() : undefined,
      beneficiary_account_no: withdrawalMode === "BANK_TRANSFER" ? wdlBeneficiaryAccountNo.trim() : undefined,
      beneficiary_ifsc: withdrawalMode === "BANK_TRANSFER" ? wdlBeneficiaryIfsc.trim() : undefined,
      utr_no: withdrawalMode === "BANK_TRANSFER" ? wdlUtrNo.trim() : undefined,

      // Mode 6: Other
      mode_description: withdrawalMode === "OTHER" ? modeDescription.trim() : undefined,

      // Double-entry ledgers
      cash_ledger_id: withdrawalMode !== "BANK_TRANSFER" ? selectedWdlCashAccount?.id : undefined,
      cash_ledger_name: withdrawalMode !== "BANK_TRANSFER" ? selectedWdlCashAccount?.account_name : undefined,
      ledger_debit: withdrawalMode === "BANK_TRANSFER" && toBank
        ? `${toBank.bank_name} - ${maskAccountNumber(toBank.account_number)}`
        : (selectedWdlCashAccount?.account_name || "Cash in Hand"),
      ledger_credit: `${selectedWdlBank.bank_name} - ${maskAccountNumber(selectedWdlBank.account_number)}`,

      audit_trail: [
        ...(editingVoucher?.audit_trail || []),
        {
          timestamp: new Date().toISOString(),
          action: editingVoucher ? "UPDATED" : "CONFIRMED",
          user: "Accounts Officer",
          details: `Withdrawal of ₹${Number(wdlAmount).toLocaleString("en-IN")} via ${withdrawalMode} from ${selectedWdlBank.bank_name}`
        }
      ],

      created_at: editingVoucher?.created_at || new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    saveContraMut.mutate(voucherPayload);
  };

  // Start Editing
  const handleStartEdit = (voucher: ContraVoucher) => {
    setEditingVoucher(voucher);
    setIsFormOpen(true);
    const isDeposit = voucher.contra_type === "DEPOSIT" || voucher.contra_type === "CASH_DEPOSIT";

    if (isDeposit) {
      setDepAmount(voucher.amount);
      setDepTxDate(voucher.transaction_date);
      setDepValueDate(voucher.value_date || voucher.transaction_date);
      setDepositedBy(voucher.deposited_by || voucher.depositor_name || "");
      setDepBankId(voucher.destination_bank_id || "");
      setDepCashLedgerId(voucher.cash_ledger_id || cashAccounts[0]?.id || "");
      setDepositMode((voucher.deposit_mode as DepositMode) || "CASH");
      setDepRefNo(voucher.deposit_ref_no || "");
      setDepRemarks(voucher.remarks || voucher.purpose || "");
      setDepAttachmentName(voucher.attachment_name || "");
      setDepAttachmentUrl(voucher.attachment_url || "");
      setDepSlipNo(voucher.deposit_slip_no || "");
      setDepChannel(voucher.deposit_channel || "COUNTER");
      setDepBranch(voucher.deposit_branch || "");
      setDepPurpose(voucher.purpose || "");
      setChequeNo(voucher.cheque_no || "");
      setChequeDate(voucher.cheque_date || voucher.transaction_date);
      setDrawerName(voucher.drawer_name || "");
      setDrawerBank(voucher.drawer_bank || "");
      setDrawerBranch(voucher.drawer_branch || "");
      setRealizationDate(voucher.realization_date || "");
      if (voucher.cash_denominations && voucher.cash_denominations.length > 0) {
        voucher.cash_denominations.forEach((d) => {
          if (d.note === 500) setDenom500(d.count);
          if (d.note === 200) setDenom200(d.count);
          if (d.note === 100) setDenom100(d.count);
          if (d.note === 50) setDenom50(d.count);
          if (d.note === 20) setDenom20(d.count);
          if (d.note === 10) setDenom10(d.count);
          if (d.note === 5) setDenom5(d.count);
        });
      }
      setElectronicMode((voucher.transfer_mode as any) || "NEFT");
      setUtrNo(voucher.utr_no || voucher.deposit_ref_no || "");
      setRemitterName(voucher.remitter_name || "");
      setRemitterBank(voucher.remitter_bank || "");
      setRemitterAccountNo(voucher.remitter_account_no || "");
      setRemitterIfsc(voucher.remitter_ifsc || "");
      setDepBankCharges(voucher.bank_charges || "");
      setDdNo(voucher.dd_no || "");
      setDdDate(voucher.dd_date || voucher.transaction_date);
      setDdIssuingBank(voucher.dd_issuing_bank || "");
      setDdIssuingBranch(voucher.dd_issuing_branch || "");
      setDdPayableAt(voucher.dd_payable_at || "");
      setDdPayeeName(voucher.payee_name || "");
      setActiveTab("deposit");
    } else {
      setWdlAmount(voucher.amount);
      setWithdrawnBy(voucher.withdrawn_by || voucher.recipient_name || voucher.authorized_person || "");
      setWdlTxDate(voucher.transaction_date);
      setWdlValueDate(voucher.value_date || voucher.transaction_date);
      setWdlBankId(voucher.source_bank_id || "");
      setWdlCashLedgerId(voucher.cash_ledger_id || cashAccounts[0]?.id || "");
      setWithdrawalMode((voucher.withdrawal_mode as WithdrawalMode) || "CHEQUE");
      setWdlRefNo(voucher.withdrawal_ref_no || "");
      setWdlBankCharges(voucher.bank_charges || "");
      setWdlRemarks(voucher.remarks || voucher.purpose || "");
      setWdlAttachmentName(voucher.attachment_name || "");
      setWdlAttachmentUrl(voucher.attachment_url || "");
      setAtmTxnRef(voucher.atm_txn_ref || "");
      setAtmWithdrawalDate(voucher.withdrawal_date || voucher.transaction_date);
      setAtmLocation(voucher.atm_location || "");
      setAtmTerminalId(voucher.terminal_id || "");
      setCardLastFour(voucher.card_last_four || "");
      setWdlChequeNo(voucher.cheque_no || "");
      setWdlChequeDate(voucher.cheque_date || voucher.transaction_date);
      setWdlPayeeName(voucher.payee_name || "Self");
      setChequeType(voucher.cheque_type || "SELF");
      setWdlChequeStatus(voucher.cheque_status as any || "Issued");
      setWdlDdNo(voucher.dd_no || "");
      setWdlDdDate(voucher.dd_date || voucher.transaction_date);
      setWdlBeneficiary(voucher.dd_beneficiary || "");
      setWdlDdPayableAt(voucher.dd_payable_at || "");
      setWdlDdIssuingBranch(voucher.dd_issuing_branch || "");
      setCounterSlipNo(voucher.counter_slip_no || "");
      setRecipientName(voucher.recipient_name || "");
      setAuthorizedPerson(voucher.authorized_person || "");
      setBankRefNo(voucher.bank_ref_no || "");
      setWdlTransferType((voucher.transfer_mode as any) || "NEFT");
      setWdlBeneficiaryName(voucher.beneficiary_name || "");
      setWdlBeneficiaryAccountNo(voucher.beneficiary_account_no || "");
      setWdlBeneficiaryIfsc(voucher.beneficiary_ifsc || "");
      setWdlUtrNo(voucher.utr_no || "");
      setWdlToBankId(voucher.destination_bank_id || "");
      setModeDescription(voucher.mode_description || "");
      setActiveTab("withdrawal");
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <div className="min-h-screen bg-background pb-6">
      <div className="p-3.5 sm:p-4 space-y-3 w-full">

        {!isFormOpen ? (
          <>
            {/* Top Unified Section Card: 3 KPIs + Search + Type & Status Filters + Add Contra Button */}
            <div className="border border-border rounded-md bg-card shadow-xs p-3 sm:p-3.5 space-y-3">
              {/* 3 KPI Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {/* Total Deposits */}
                <div className="border border-border/70 rounded-md bg-muted/20 dark:bg-muted/10 p-2.5 sm:p-3 flex items-center justify-between">
                  <div className="space-y-0.5 min-w-0">
                    <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider truncate">Total Deposits</p>
                    <p className="text-base sm:text-lg font-bold font-mono text-emerald-600 dark:text-emerald-400 truncate">
                      ₹{kpiStats.deposits.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                    </p>
                    <p className="text-[10px] text-muted-foreground truncate">Cash, Cheque & Transfers into Bank</p>
                  </div>
                  <div className="h-8 w-8 rounded-md bg-emerald-500/10 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0 ml-2">
                    <ArrowDownLeft className="h-4 w-4" />
                  </div>
                </div>

                {/* Total Withdrawals */}
                <div className="border border-border/70 rounded-md bg-muted/20 dark:bg-muted/10 p-2.5 sm:p-3 flex items-center justify-between">
                  <div className="space-y-0.5 min-w-0">
                    <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider truncate">Total Withdrawals</p>
                    <p className="text-base sm:text-lg font-bold font-mono text-rose-600 dark:text-rose-400 truncate">
                      ₹{kpiStats.withdrawals.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                    </p>
                    <p className="text-[10px] text-muted-foreground truncate">ATM, Cheque, DD & Counter Withdrawals</p>
                  </div>
                  <div className="h-8 w-8 rounded-md bg-rose-500/10 flex items-center justify-center text-rose-600 dark:text-rose-400 shrink-0 ml-2">
                    <ArrowUpRight className="h-4 w-4" />
                  </div>
                </div>

                {/* Configured Bank Accounts */}
                <div className="border border-border/70 rounded-md bg-muted/20 dark:bg-muted/10 p-2.5 sm:p-3 flex items-center justify-between">
                  <div className="space-y-0.5 min-w-0">
                    <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider truncate">Configured Bank Accounts</p>
                    <p className="text-base sm:text-lg font-bold font-mono text-foreground truncate">{bankAccounts.length}</p>
                    <p className="text-[10px] text-muted-foreground truncate">{kpiStats.totalCount} Confirmed Contra Records</p>
                  </div>
                  <div className="h-8 w-8 rounded-md bg-primary/10 flex items-center justify-center text-primary shrink-0 ml-2">
                    <Building2 className="h-4 w-4" />
                  </div>
                </div>
              </div>

              {/* Action Toolbar: Search, Type filter, Status filter, Add Contra button */}
              <div className="border-t border-border/60 pt-2.5 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
                <div className="flex flex-1 flex-wrap items-center gap-2">
                  <div className="relative flex-1 min-w-[200px] max-w-sm">
                    <Search className="h-3.5 w-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
                    <Input
                      placeholder="Search contra entries..."
                      value={contraSearch}
                      onChange={(e) => {
                        setContraSearch(e.target.value);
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
                    <SelectTrigger className="h-8 w-36 text-xs bg-background">
                      <SelectValue placeholder="All Types" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ALL" className="text-xs">All Types</SelectItem>
                      <SelectItem value="DEPOSIT" className="text-xs">Deposits</SelectItem>
                      <SelectItem value="WITHDRAWAL" className="text-xs">Withdrawals</SelectItem>
                    </SelectContent>
                  </Select>

                  <Select
                    value={statusFilter}
                    onValueChange={(val) => {
                      setStatusFilter(val);
                      setCurrentPage(1);
                    }}
                  >
                    <SelectTrigger className="h-8 w-36 text-xs bg-background">
                      <SelectValue placeholder="All Statuses" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ALL" className="text-xs">All Statuses</SelectItem>
                      <SelectItem value="Confirmed" className="text-xs">Confirmed</SelectItem>
                      <SelectItem value="Cancelled" className="text-xs">Cancelled</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <Button
                  size="sm"
                  onClick={() => {
                    setEditingVoucher(null);
                    resetForms();
                    setActiveTab("deposit");
                    setIsFormOpen(true);
                  }}
                  className="gap-1.5 bg-primary text-primary-foreground font-semibold h-8 text-xs px-3 shadow-xs shrink-0 self-end sm:self-auto"
                >
                  <Plus className="h-3.5 w-3.5" /> Add Contra
                </Button>
              </div>
            </div>

            {/* Contra Records Table Card */}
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
                          options={Array.from(new Set(contraList.map(c => c.transaction_date).filter(Boolean)))}
                          state={colFilters}
                          onStateChange={handleColFilterChange}
                          className="text-black dark:text-zinc-100 font-bold"
                        />
                      </TableHead>
                      <TableHead className="py-2 px-3 border-r border-border text-black dark:text-zinc-100 font-bold">
                        <ColumnFilterHeader
                          label="Voucher No"
                          columnKey="contra_no"
                          options={Array.from(new Set(contraList.map(c => c.contra_no).filter(Boolean)))}
                          state={colFilters}
                          onStateChange={handleColFilterChange}
                          className="text-black dark:text-zinc-100 font-bold"
                        />
                      </TableHead>
                      <TableHead className="py-2 px-3 border-r border-border text-black dark:text-zinc-100 font-bold">
                        <ColumnFilterHeader
                          label="Person Name"
                          columnKey="person_name"
                          options={Array.from(new Set(contraList.map(c => getContraPersonName(c)).filter(p => p && p !== "—")))}
                          state={colFilters}
                          onStateChange={handleColFilterChange}
                          className="text-black dark:text-zinc-100 font-bold"
                        />
                      </TableHead>
                      <TableHead className="py-2 px-3 border-r border-border text-center w-28 text-black dark:text-zinc-100 font-bold">
                        <ColumnFilterHeader
                          label="Type"
                          columnKey="type"
                          options={["Deposit", "Withdrawal"]}
                          state={colFilters}
                          onStateChange={handleColFilterChange}
                          className="text-black dark:text-zinc-100 font-bold"
                        />
                      </TableHead>
                      <TableHead className="py-2 px-3 border-r border-border text-black dark:text-zinc-100 font-bold">
                        <ColumnFilterHeader
                          label="From Account"
                          columnKey="from_account"
                          options={Array.from(new Set(contraList.map(c => getContraAccounts(c).fromName).filter(Boolean)))}
                          state={colFilters}
                          onStateChange={handleColFilterChange}
                          className="text-black dark:text-zinc-100 font-bold"
                        />
                      </TableHead>
                      <TableHead className="py-2 px-3 border-r border-border text-black dark:text-zinc-100 font-bold">
                        <ColumnFilterHeader
                          label="To Account"
                          columnKey="to_account"
                          options={Array.from(new Set(contraList.map(c => getContraAccounts(c).toName).filter(Boolean)))}
                          state={colFilters}
                          onStateChange={handleColFilterChange}
                          className="text-black dark:text-zinc-100 font-bold"
                        />
                      </TableHead>
                      <TableHead className="py-2 px-3 border-r border-border text-black dark:text-zinc-100 font-bold">
                        <ColumnFilterHeader
                          label="Mode & Reference"
                          columnKey="mode"
                          options={Array.from(new Set(contraList.map(c => (c.contra_type === "DEPOSIT" || c.contra_type === "CASH_DEPOSIT" ? c.deposit_mode : c.withdrawal_mode)).filter(Boolean))) as string[]}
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
                            options={["Confirmed", "Cancelled"]}
                            state={colFilters}
                            onStateChange={handleColFilterChange}
                            className="text-black dark:text-zinc-100 font-bold"
                          />
                        </div>
                      </TableHead>
                      <TableHead className="py-2 px-3 text-right w-24 text-black dark:text-zinc-100 font-bold">
                        Actions
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {isLoading ? (
                      <TableRow>
                        <TableCell colSpan={11} className="text-center py-8 text-muted-foreground text-xs">
                          Loading contra vouchers...
                        </TableCell>
                      </TableRow>
                    ) : paginatedContraList.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={11} className="text-center py-10">
                          <div className="max-w-md mx-auto space-y-2.5">
                            <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center text-primary mx-auto">
                              <Landmark className="h-5 w-5" />
                            </div>
                            <h3 className="font-semibold text-sm text-foreground">No Contra Transactions Found</h3>
                            <p className="text-xs text-muted-foreground">
                              {contraSearch || typeFilter !== "ALL" || statusFilter !== "ALL"
                                ? "No contra records match your search filters."
                                : "No contra transactions recorded yet. Click 'Add Contra' to record internal cash or bank contra entries."}
                            </p>
                            <Button
                              size="sm"
                              onClick={() => {
                                setEditingVoucher(null);
                                resetForms();
                                setActiveTab("deposit");
                                setIsFormOpen(true);
                              }}
                              className="gap-1.5 text-xs bg-primary text-primary-foreground font-semibold h-8"
                            >
                              <Plus className="h-3.5 w-3.5" /> Add Your First Contra
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ) : (
                      paginatedContraList.map(({ voucher: c, leg }, index) => {
                        const isPrimaryDeposit = c.contra_type === "DEPOSIT" || c.contra_type === "CASH_DEPOSIT";
                        const isDeposit = leg === "DEPOSIT";
                        const accts = getContraAccounts(c);
                        return (
                          <TableRow key={`${c.id}-${leg}`} className="border-b border-border/70 hover:bg-muted/10 text-xs">
                            {/* S.No */}
                            <TableCell className="py-2 px-2.5 text-center font-mono text-xs text-muted-foreground border-r border-border">
                              {startIndex + index + 1}
                            </TableCell>

                            {/* Date */}
                            <TableCell className="py-2 px-3 border-r border-border font-mono whitespace-nowrap">
                              {formatDateDMY(c.transaction_date)}
                            </TableCell>

                            {/* Voucher No */}
                            <TableCell className="py-2 px-3 border-r border-border font-mono font-bold text-foreground whitespace-nowrap">
                              {c.contra_no}
                            </TableCell>

                            {/* Person Name */}
                            <TableCell className="py-2 px-3 border-r border-border font-medium text-foreground whitespace-nowrap">
                              {getContraPersonName(c)}
                            </TableCell>

                            {/* Type */}
                            <TableCell className="py-2 px-3 border-r border-border text-center">
                              <span
                                className={`inline-flex items-center justify-center gap-1 rounded-md text-[10px] px-2 py-0.5 font-medium select-none pointer-events-none transition-none shadow-none ${
                                  isDeposit
                                    ? "text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 bg-emerald-500/10"
                                    : "text-rose-700 dark:text-rose-300 border border-rose-500/30 bg-rose-500/10"
                                }`}
                              >
                                {isDeposit ? <ArrowDownLeft className="h-3 w-3" /> : <ArrowUpRight className="h-3 w-3" />}
                                {isDeposit ? "Deposit" : "Withdrawal"}
                              </span>
                            </TableCell>

                            {/* From Account */}
                            <TableCell className="py-2 px-3 border-r border-border font-medium">
                              <div className="font-semibold text-foreground">
                                {accts.fromName}
                              </div>
                              {accts.fromSub && (
                                <div className="text-[10px] text-muted-foreground font-mono">
                                  {accts.fromSub}
                                </div>
                              )}
                            </TableCell>

                            {/* To Account */}
                            <TableCell className="py-2 px-3 border-r border-border font-medium">
                              <div className="font-semibold text-foreground">
                                {accts.toName}
                              </div>
                              {accts.toSub && (
                                <div className="text-[10px] text-muted-foreground font-mono">
                                  {accts.toSub}
                                </div>
                              )}
                            </TableCell>

                            {/* Mode & Reference */}
                            <TableCell className="py-2 px-3 border-r border-border">
                              <div className="font-medium text-foreground">
                                {isPrimaryDeposit ? (c.deposit_mode || "Cash") : (c.withdrawal_mode || "Cheque")}
                              </div>
                              <div className="text-[10px] text-muted-foreground font-mono">
                                {c.cheque_no ? `Chq: ${c.cheque_no}` : c.utr_no ? `UTR: ${c.utr_no}` : c.deposit_ref_no || c.withdrawal_ref_no || "—"}
                              </div>
                            </TableCell>

                            {/* Amount */}
                            <TableCell className="py-2 px-3 border-r border-border text-right font-mono font-bold whitespace-nowrap">
                              <span className={isDeposit ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}>
                                {isDeposit ? "+" : "-"} ₹{Number(c.amount).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                              </span>
                            </TableCell>

                            {/* Status */}
                            <TableCell className="py-2 px-3 border-r border-border text-center">
                              <span
                                className={`inline-flex items-center justify-center gap-1 rounded-md text-[10px] px-2 py-0.5 font-semibold select-none pointer-events-none transition-none shadow-none ${
                                  c.status === "Cancelled"
                                    ? "bg-rose-500/15 text-rose-700 dark:text-rose-400"
                                    : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                                }`}
                              >
                                {c.status === "Cancelled" ? <Ban className="h-3 w-3" /> : <CheckCircle2 className="h-3 w-3" />}
                                {c.status || "Confirmed"}
                              </span>
                            </TableCell>

                            {/* Actions */}
                            <TableCell className="py-2 px-3 text-right">
                              <div className="flex items-center justify-end gap-1">
                                {(c.attachment_url || c.attachment_name) && (
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => {
                                      setPreviewAttachment({
                                        url: c.attachment_url || "",
                                        title: c.attachment_name || `Voucher ${c.contra_no} Attachment`
                                      });
                                    }}
                                    className="h-7 w-7 p-0 text-amber-600 hover:text-amber-700 hover:bg-amber-50 dark:hover:bg-amber-950/40"
                                    title={`View Supporting Attachment: ${c.attachment_name || "Attachment Slip"}`}
                                  >
                                    <Paperclip className="h-3.5 w-3.5" />
                                  </Button>
                                )}
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => setSelectedForView(c)}
                                  className="h-7 w-7 p-0 text-slate-500 hover:text-primary hover:bg-slate-100 dark:hover:bg-slate-800"
                                  title="View Voucher Details"
                                >
                                  <Eye className="h-3.5 w-3.5" />
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => handleStartEdit(c)}
                                  className="h-7 w-7 p-0 text-slate-500 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40"
                                  title="Edit Voucher"
                                >
                                  <Edit3 className="h-3.5 w-3.5" />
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
                    Showing {filteredContraList.length === 0 ? 0 : startIndex + 1} to{" "}
                    {Math.min(startIndex + rowsPerPage, filteredContraList.length)} of {filteredContraList.length} entries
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
          /* Form View: Two tabs for Record Deposit and Record Withdrawal with Back option */
          <div className="space-y-3">
            {/* Top Back Navigation Bar */}
            <div className="flex items-center justify-between gap-3 p-3 bg-card border border-border rounded-md shadow-xs">
              <div className="flex items-center gap-2.5">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setIsFormOpen(false);
                    setEditingVoucher(null);
                    resetForms();
                    setActiveTab("list");
                  }}
                  className="gap-1.5 h-8 text-xs font-semibold"
                >
                  <ArrowLeft className="h-3.5 w-3.5" /> Back to Contra Records
                </Button>
                <div className="h-5 w-px bg-border" />
                <span className="font-bold text-sm text-foreground">
                  {editingVoucher
                    ? `Edit Contra Voucher (${editingVoucher.contra_no})`
                    : "Record Contra Voucher"}
                </span>
              </div>
            </div>

            {/* Editing Mode Banner */}
            {editingVoucher && (
              <div className="p-3 rounded-md border border-blue-400 bg-blue-50 dark:bg-blue-950/40 text-blue-900 dark:text-blue-100 flex items-center justify-between text-xs shadow-xs">
                <div className="flex items-center gap-2">
                  <Edit3 className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                  <span>
                    Editing Contra Voucher: <strong className="font-mono font-bold">{editingVoucher.contra_no}</strong> &bull; Note: <strong>Voucher Number is immutable</strong>.
                  </span>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setEditingVoucher(null);
                    resetForms();
                    setIsFormOpen(false);
                    setActiveTab("list");
                  }}
                  className="h-7 text-xs bg-background"
                >
                  Cancel Editing
                </Button>
              </div>
            )}

            <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
              <TabsList className="bg-muted/40 p-1 border border-border rounded-md h-10 w-full sm:w-auto">
                <TabsTrigger value="deposit" className="text-xs px-4 gap-1.5 data-[state=active]:bg-primary data-[state=active]:text-primary-foreground font-semibold">
                  <ArrowDownLeft className="h-3.5 w-3.5 text-emerald-500" /> Record Deposit
                </TabsTrigger>
                <TabsTrigger value="withdrawal" className="text-xs px-4 gap-1.5 data-[state=active]:bg-primary data-[state=active]:text-primary-foreground font-semibold">
                  <ArrowUpRight className="h-3.5 w-3.5 text-rose-500" /> Record Withdrawal
                </TabsTrigger>
              </TabsList>

              <TabsContent value="deposit" className="space-y-6 mt-4">
          <Card className="border border-border rounded-sm overflow-hidden shadow-xs">
            <div className="bg-muted px-6 py-3 border-b border-border flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ArrowDownLeft className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                <h3 className="font-bold text-[13px] font-mono uppercase tracking-[0.15em] text-foreground">
                  {editingVoucher ? `Edit Deposit Voucher (${editingVoucher.contra_no})` : "Record Deposit Contra Voucher"}
                </h3>
              </div>
              <Badge variant="outline" className="border-border text-foreground text-[10px] font-mono">
                Auto Voucher No: {editingVoucher ? editingVoucher.contra_no : generateNextContraNo("DEPOSIT", contraList)}
              </Badge>
            </div>

            <CardContent className="p-6 space-y-6 bg-card">
              <form onSubmit={handleSubmitDeposit} className="space-y-6">

                {/* SECTION 1: COMMON DEPOSIT FIELDS */}
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground border-b border-border pb-1.5 mb-4 flex items-center gap-1.5">
                    <Landmark className="h-3.5 w-3.5 text-primary" /> 1. Common Deposit Information
                  </h4>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">

                    {/* Voucher Number (Immutable) */}
                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold">Contra Voucher Number (Immutable) *</Label>
                      <Input
                        value={editingVoucher ? editingVoucher.contra_no : generateNextContraNo("DEPOSIT", contraList)}
                        disabled
                        className="h-9 font-mono font-bold bg-muted/50 cursor-not-allowed"
                      />
                    </div>

                    {/* Transaction Date */}
                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold">Transaction Date *</Label>
                      <Input
                        type="date"
                        value={depTxDate}
                        onChange={(e) => setDepTxDate(e.target.value)}
                        className="h-9 bg-background"
                        required
                      />
                    </div>

                    {/* Value Date */}
                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold">Value Date *</Label>
                      <Input
                        type="date"
                        value={depValueDate}
                        min={depTxDate || undefined}
                        onChange={(e) => {
                          const val = e.target.value;
                          if (val && depTxDate && val < depTxDate) {
                            toast.error(`Value Date cannot be earlier than Transaction Date (${depTxDate})`);
                            setDepValueDate(depTxDate);
                            return;
                          }
                          setDepValueDate(val);
                        }}
                        className="h-9 bg-background"
                        required
                      />
                      {depTxDate && (
                        <p className="text-[10px] text-muted-foreground">
                          Cannot be earlier than Transaction Date ({depTxDate})
                        </p>
                      )}
                    </div>

                    {/* Deposit Amount */}
                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold">Deposit Amount (₹) *</Label>
                      <Input
                        type="number"
                        placeholder="e.g. 250000"
                        value={depAmount}
                        onChange={(e) => setDepAmount(e.target.value === "" ? "" : Number(e.target.value))}
                        className="h-9 font-mono font-bold text-sm bg-background"
                        required
                        min={1}
                        step="0.01"
                      />
                    </div>

                    {/* Deposited By */}
                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold">Deposited By (Person Name) *</Label>
                      <Input
                        placeholder="e.g. R. Subramanian / Cashier"
                        value={depositedBy}
                        onChange={(e) => setDepositedBy(e.target.value)}
                        className="h-9 bg-background"
                        required
                      />
                    </div>

                    {/* Deposit To (Configured Bank Accounts Only) */}
                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold">Deposit To (Configured Bank Account) *</Label>
                      <Select value={depBankId} onValueChange={(val) => setDepBankId(val === "__UNSELECT__" ? "" : val)}>
                        <SelectTrigger className="h-9 text-xs bg-background">
                          <SelectValue placeholder="Select" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="__UNSELECT__" className="text-xs text-muted-foreground">Select (Unselect)</SelectItem>
                          {bankAccounts.map((b) => (
                            <SelectItem key={b.id} value={b.id} className="text-xs">
                              {b.bank_name} - {maskAccountNumber(b.account_number || "")} ({b.branch})
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    {/* Deposit Mode */}
                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold">Deposit Mode / Type *</Label>
                      <Select value={depositMode} onValueChange={(val) => setDepositMode(val === "__UNSELECT__" ? "" : (val as DepositMode))}>
                        <SelectTrigger className="h-9 text-xs bg-background">
                          <SelectValue placeholder="Select" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="__UNSELECT__" className="text-xs text-muted-foreground">Select (Unselect)</SelectItem>
                          <SelectItem value="CASH">Cash Deposit (Cash in Hand → Bank)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    {/* Select Cash Account (COA Cash-in-Hand) */}
                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold">Select Cash Account *</Label>
                      <Select value={depCashLedgerId} onValueChange={(val) => setDepCashLedgerId(val === "__UNSELECT__" ? "" : val)}>
                        <SelectTrigger className="h-9 text-xs bg-background">
                          <SelectValue placeholder="Select" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="__UNSELECT__" className="text-xs text-muted-foreground">Select (Unselect)</SelectItem>
                          {cashAccounts.map((a) => (
                            <SelectItem key={a.id} value={a.id} className="text-xs">
                              [{a.account_code}] {a.account_name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    {/* Attachment Upload */}
                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold">Supporting Attachment (Slip / Cheque / Receipt)</Label>
                      <div className="flex items-center gap-2">
                        <Input
                          type="file"
                          ref={depFileInputRef}
                          accept="image/*,.pdf,.doc,.docx"
                          onChange={handleDepFileChange}
                          className="h-9 text-xs bg-background file:mr-2 file:py-1 file:px-2 file:rounded-xs file:border-0 file:text-xs file:bg-muted"
                        />
                      </div>
                      {(depAttachmentName || depAttachmentUrl) && (
                        <div className="mt-1.5 p-2 rounded-md border border-border bg-muted/30 flex items-center justify-between gap-3 shadow-2xs">
                          <div className="flex items-center gap-2.5 min-w-0">
                            {depAttachmentUrl && (depAttachmentUrl.startsWith("data:image/") || depAttachmentUrl.match(/\.(jpeg|jpg|gif|png|webp)($|\?)/i)) ? (
                              <img
                                src={depAttachmentUrl}
                                alt="Slip thumbnail"
                                className="h-9 w-9 object-cover rounded border border-border shrink-0 cursor-pointer hover:opacity-80 transition-opacity"
                                onClick={() => setPreviewAttachment({ url: depAttachmentUrl, title: depAttachmentName || "Deposit Slip" })}
                              />
                            ) : (
                              <div className="h-9 w-9 rounded bg-primary/10 flex items-center justify-center shrink-0 text-primary">
                                <FileText className="h-5 w-5" />
                              </div>
                            )}
                            <div className="min-w-0">
                              <p className="text-xs font-semibold truncate text-foreground flex items-center gap-1 font-mono">
                                <Paperclip className="h-3 w-3 text-primary shrink-0" />
                                <span className="truncate">{depAttachmentName || "Attached Slip"}</span>
                              </p>
                              <p className="text-[10px] text-muted-foreground">Click preview to inspect full size</p>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {depAttachmentUrl && (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-7 px-2 text-xs gap-1 text-primary hover:bg-primary/10 border-primary/30"
                                onClick={() => setPreviewAttachment({ url: depAttachmentUrl, title: depAttachmentName || "Deposit Slip" })}
                              >
                                <Eye className="h-3.5 w-3.5" /> Preview
                              </Button>
                            )}
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              className="h-7 w-7 p-0 text-red-500 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950/40"
                              onClick={() => {
                                setDepAttachmentName("");
                                setDepAttachmentUrl("");
                                if (depFileInputRef.current) depFileInputRef.current.value = "";
                              }}
                              title="Remove attachment"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </div>
                      )}
                    </div>

                  </div>

                  {/* Real-time Amount in Words */}
                  {Number(depAmount) > 0 && (
                    <div className="mt-3 p-2.5 rounded-sm bg-muted/40 border border-border text-xs">
                      <span className="font-semibold text-muted-foreground block text-[10px] uppercase tracking-wider">Amount in Words:</span>
                      <span className="font-semibold text-foreground italic">{numberToWordsIndian(Number(depAmount))}</span>
                    </div>
                  )}

                  {/* Auto-filled Selected Bank Details Card */}
                  {selectedDepBank && (
                    <div className="mt-4 p-3.5 rounded-sm border border-border bg-muted/20 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                      <div>
                        <span className="text-muted-foreground block text-[10px] uppercase font-bold">Account Holder</span>
                        <span className="font-semibold text-foreground">{selectedDepBank.account_name || "VME Precast Pvt Ltd"}</span>
                      </div>
                      <div>
                        <span className="text-muted-foreground block text-[10px] uppercase font-bold">Account Number</span>
                        <span className="font-mono font-bold text-foreground">{selectedDepBank.account_number}</span>
                      </div>
                      <div>
                        <span className="text-muted-foreground block text-[10px] uppercase font-bold">Bank & Branch</span>
                        <span className="font-medium text-foreground">{selectedDepBank.bank_name} &bull; {selectedDepBank.branch}</span>
                      </div>
                      <div>
                        <span className="text-muted-foreground block text-[10px] uppercase font-bold">IFSC Code</span>
                        <span className="font-mono font-semibold text-foreground">{selectedDepBank.ifsc}</span>
                      </div>
                    </div>
                  )}
                </div>

                {/* SECTION 2: DYNAMIC MODE-SPECIFIC FIELDS */}
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground border-b border-border pb-1.5 mb-4 flex items-center gap-1.5">
                    <Hash className="h-3.5 w-3.5 text-primary" /> 2. {depositMode === "CHEQUE" ? "Cheque Deposit Particulars" : depositMode === "ELECTRONIC" ? "NEFT / RTGS / IMPS Electronic Details" : depositMode === "DEMAND_DRAFT" ? "Demand Draft (DD) Particulars" : "Cash Deposit Particulars"}
                  </h4>

                  {/* 1. Cash Deposit */}
                  {depositMode === "CASH" && (
                    <div className="space-y-4">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                          <Label className="text-xs font-semibold">Deposit Channel *</Label>
                          <Select value={depChannel} onValueChange={(val) => setDepChannel(val === "__UNSELECT__" ? "" : (val as "COUNTER" | "CDM"))}>
                            <SelectTrigger className="h-9 text-xs bg-background">
                              <SelectValue placeholder="Select" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="__UNSELECT__" className="text-xs text-muted-foreground">Select (Unselect)</SelectItem>
                              <SelectItem value="COUNTER">Bank Counter</SelectItem>
                              <SelectItem value="CDM">Cash Deposit Machine (CDM)</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <div className="space-y-1.5">
                          <Label className="text-xs font-semibold">Bank Branch Deposited At</Label>
                          <Input
                            placeholder="e.g. T. Nagar Branch / CDM Location"
                            value={depBranch}
                            onChange={(e) => setDepBranch(e.target.value)}
                            className="h-9 bg-background"
                          />
                        </div>
                      </div>

                      {/* Cash Denominations Table */}
                      <div className="border border-border rounded-sm p-4 bg-muted/10 space-y-3">
                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
                          <span className="text-xs font-bold text-foreground">Cash Denominations Breakdown</span>
                          <span className="text-xs font-mono font-bold text-foreground">
                            Calculated Total: ₹{calculatedDenomTotal.toLocaleString("en-IN")}
                          </span>
                        </div>

                        {/* Denomination Match / Caution Alert */}
                        {Number(depAmount) > 0 && (
                          calculatedDenomTotal === Number(depAmount) ? (
                            <div className="flex items-center gap-2 p-2 rounded bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-400 text-xs font-medium">
                              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                              <span>Denominations match Deposit Amount (₹{Number(depAmount).toLocaleString("en-IN")})</span>
                            </div>
                          ) : (
                            <div className="flex items-center gap-2 p-2 rounded bg-amber-500/10 border border-amber-500/30 text-amber-700 dark:text-amber-400 text-xs font-medium">
                              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                              <span>
                                Caution: Denominations total (₹{calculatedDenomTotal.toLocaleString("en-IN")}) does not match Deposit Amount (₹{Number(depAmount).toLocaleString("en-IN")}). Difference: ₹{Math.abs(calculatedDenomTotal - Number(depAmount)).toLocaleString("en-IN")}
                              </span>
                            </div>
                          )
                        )}

                        <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2.5">
                          <div className="space-y-1">
                            <Label className="text-[11px] font-semibold text-muted-foreground">₹500 Notes</Label>
                            <Input
                              type="number"
                              placeholder="0"
                              value={denom500}
                              onChange={(e) => setDenom500(e.target.value === "" ? "" : Number(e.target.value))}
                              className="h-8 font-mono text-xs bg-background"
                            />
                            <span className="text-[10px] text-muted-foreground block font-mono">
                              = ₹{((Number(denom500) || 0) * 500).toLocaleString("en-IN")}
                            </span>
                          </div>
                          <div className="space-y-1">
                            <Label className="text-[11px] font-semibold text-muted-foreground">₹200 Notes</Label>
                            <Input
                              type="number"
                              placeholder="0"
                              value={denom200}
                              onChange={(e) => setDenom200(e.target.value === "" ? "" : Number(e.target.value))}
                              className="h-8 font-mono text-xs bg-background"
                            />
                            <span className="text-[10px] text-muted-foreground block font-mono">
                              = ₹{((Number(denom200) || 0) * 200).toLocaleString("en-IN")}
                            </span>
                          </div>
                          <div className="space-y-1">
                            <Label className="text-[11px] font-semibold text-muted-foreground">₹100 Notes</Label>
                            <Input
                              type="number"
                              placeholder="0"
                              value={denom100}
                              onChange={(e) => setDenom100(e.target.value === "" ? "" : Number(e.target.value))}
                              className="h-8 font-mono text-xs bg-background"
                            />
                            <span className="text-[10px] text-muted-foreground block font-mono">
                              = ₹{((Number(denom100) || 0) * 100).toLocaleString("en-IN")}
                            </span>
                          </div>
                          <div className="space-y-1">
                            <Label className="text-[11px] font-semibold text-muted-foreground">₹50 Notes</Label>
                            <Input
                              type="number"
                              placeholder="0"
                              value={denom50}
                              onChange={(e) => setDenom50(e.target.value === "" ? "" : Number(e.target.value))}
                              className="h-8 font-mono text-xs bg-background"
                            />
                            <span className="text-[10px] text-muted-foreground block font-mono">
                              = ₹{((Number(denom50) || 0) * 50).toLocaleString("en-IN")}
                            </span>
                          </div>
                          <div className="space-y-1">
                            <Label className="text-[11px] font-semibold text-muted-foreground">₹20 Notes</Label>
                            <Input
                              type="number"
                              placeholder="0"
                              value={denom20}
                              onChange={(e) => setDenom20(e.target.value === "" ? "" : Number(e.target.value))}
                              className="h-8 font-mono text-xs bg-background"
                            />
                            <span className="text-[10px] text-muted-foreground block font-mono">
                              = ₹{((Number(denom20) || 0) * 20).toLocaleString("en-IN")}
                            </span>
                          </div>
                          <div className="space-y-1">
                            <Label className="text-[11px] font-semibold text-muted-foreground">₹10 Notes</Label>
                            <Input
                              type="number"
                              placeholder="0"
                              value={denom10}
                              onChange={(e) => setDenom10(e.target.value === "" ? "" : Number(e.target.value))}
                              className="h-8 font-mono text-xs bg-background"
                            />
                            <span className="text-[10px] text-muted-foreground block font-mono">
                              = ₹{((Number(denom10) || 0) * 10).toLocaleString("en-IN")}
                            </span>
                          </div>
                          <div className="space-y-1">
                            <Label className="text-[11px] font-semibold text-muted-foreground">₹5 Notes</Label>
                            <Input
                              type="number"
                              placeholder="0"
                              value={denom5}
                              onChange={(e) => setDenom5(e.target.value === "" ? "" : Number(e.target.value))}
                              className="h-8 font-mono text-xs bg-background"
                            />
                            <span className="text-[10px] text-muted-foreground block font-mono">
                              = ₹{((Number(denom5) || 0) * 5).toLocaleString("en-IN")}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* 2. Cheque Deposit */}
                  {depositMode === "CHEQUE" && (
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      <div className="space-y-1.5">
                        <Label className="text-xs font-semibold">Cheque Number *</Label>
                        <Input
                          placeholder="e.g. 004821"
                          value={chequeNo}
                          onChange={(e) => setChequeNo(e.target.value)}
                          className="h-9 bg-background font-mono"
                          required
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-xs font-semibold">Cheque Date *</Label>
                        <Input
                          type="date"
                          value={chequeDate}
                          onChange={(e) => setChequeDate(e.target.value)}
                          className="h-9 bg-background"
                          required
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-xs font-semibold">Drawer Name (Account Holder) *</Label>
                        <Input
                          placeholder="e.g. Sri Krishna Enterprises"
                          value={drawerName}
                          onChange={(e) => setDrawerName(e.target.value)}
                          className="h-9 bg-background"
                          required
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-xs font-semibold">Drawer Bank Name *</Label>
                        <Input
                          placeholder="e.g. State Bank of India"
                          value={drawerBank}
                          onChange={(e) => setDrawerBank(e.target.value)}
                          className="h-9 bg-background"
                          required
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-xs font-semibold">Drawer Bank Branch</Label>
                        <Input
                          placeholder="e.g. Anna Nagar Branch"
                          value={drawerBranch}
                          onChange={(e) => setDrawerBranch(e.target.value)}
                          className="h-9 bg-background"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-xs font-semibold">Clearing / Realization Date</Label>
                        <Input
                          type="date"
                          value={realizationDate}
                          onChange={(e) => setRealizationDate(e.target.value)}
                          className="h-9 bg-background"
                        />
                      </div>
                    </div>
                  )}

                  {/* 3. NEFT / RTGS / IMPS */}
                  {depositMode === "ELECTRONIC" && (
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      <div className="space-y-1.5">
                        <Label className="text-xs font-semibold">Transfer Mode *</Label>
                        <Select value={electronicMode} onValueChange={(val) => setElectronicMode(val === "__UNSELECT__" ? "" : (val as any))}>
                          <SelectTrigger className="h-9 text-xs bg-background">
                            <SelectValue placeholder="Select" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="__UNSELECT__" className="text-xs text-muted-foreground">Select (Unselect)</SelectItem>
                            <SelectItem value="NEFT">NEFT (National Electronic Fund Transfer)</SelectItem>
                            <SelectItem value="RTGS">RTGS (Real Time Gross Settlement)</SelectItem>
                            <SelectItem value="IMPS">IMPS (Immediate Payment Service)</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-xs font-semibold">UTR / Transaction Reference *</Label>
                        <Input
                          placeholder="e.g. UTR202610130094"
                          value={utrNo}
                          onChange={(e) => setUtrNo(e.target.value)}
                          className="h-9 bg-background font-mono"
                          required
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-xs font-semibold">Remitter Name *</Label>
                        <Input
                          placeholder="e.g. VME Central Pool / Precast Division"
                          value={remitterName}
                          onChange={(e) => setRemitterName(e.target.value)}
                          className="h-9 bg-background"
                          required
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-xs font-semibold">Remitter Bank Name</Label>
                        <Input
                          placeholder="e.g. HDFC Bank"
                          value={remitterBank}
                          onChange={(e) => setRemitterBank(e.target.value)}
                          className="h-9 bg-background"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-xs font-semibold">Remitter Account Number (if available)</Label>
                        <Input
                          placeholder="e.g. 5010029482910"
                          value={remitterAccountNo}
                          onChange={(e) => setRemitterAccountNo(e.target.value)}
                          className="h-9 bg-background font-mono"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-xs font-semibold">Remitter IFSC (if available)</Label>
                        <Input
                          placeholder="e.g. HDFC0001234"
                          value={remitterIfsc}
                          onChange={(e) => setRemitterIfsc(e.target.value)}
                          className="h-9 bg-background font-mono"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-xs font-semibold">Bank Charges (₹, if any)</Label>
                        <Input
                          type="number"
                          placeholder="0.00"
                          value={depBankCharges}
                          onChange={(e) => setDepBankCharges(e.target.value === "" ? "" : Number(e.target.value))}
                          className="h-9 bg-background font-mono"
                        />
                      </div>
                    </div>
                  )}

                  {/* 4. Demand Draft (DD) Deposit */}
                  {depositMode === "DEMAND_DRAFT" && (
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      <div className="space-y-1.5">
                        <Label className="text-xs font-semibold">DD Number *</Label>
                        <Input
                          placeholder="e.g. DD-904821"
                          value={ddNo}
                          onChange={(e) => setDdNo(e.target.value)}
                          className="h-9 bg-background font-mono"
                          required
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-xs font-semibold">DD Date *</Label>
                        <Input
                          type="date"
                          value={ddDate}
                          onChange={(e) => setDdDate(e.target.value)}
                          className="h-9 bg-background"
                          required
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-xs font-semibold">Issuing Bank *</Label>
                        <Input
                          placeholder="e.g. Canara Bank"
                          value={ddIssuingBank}
                          onChange={(e) => setDdIssuingBank(e.target.value)}
                          className="h-9 bg-background"
                          required
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-xs font-semibold">Issuing Branch</Label>
                        <Input
                          placeholder="e.g. Mount Road Branch"
                          value={ddIssuingBranch}
                          onChange={(e) => setDdIssuingBranch(e.target.value)}
                          className="h-9 bg-background"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-xs font-semibold">Payable-At Location</Label>
                        <Input
                          placeholder="e.g. Chennai"
                          value={ddPayableAt}
                          onChange={(e) => setDdPayableAt(e.target.value)}
                          className="h-9 bg-background"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-xs font-semibold">Beneficiary Name</Label>
                        <Input
                          placeholder="e.g. VME Precast Pvt Ltd"
                          value={ddPayeeName}
                          onChange={(e) => setDdPayeeName(e.target.value)}
                          className="h-9 bg-background"
                        />
                      </div>
                    </div>
                  )}

                </div>

                {/* Remarks */}
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">Remarks & Transaction Notes</Label>
                  <Textarea
                    placeholder="Enter relevant internal accounting remarks..."
                    value={depRemarks}
                    onChange={(e) => setDepRemarks(e.target.value)}
                    className="min-h-16 text-xs bg-background"
                  />
                </div>

                {/* SECTION 3: AUTOMATED DOUBLE-ENTRY LEDGER PREVIEW */}
                <div className="border border-border rounded-sm p-4 bg-muted/20 space-y-2">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                    <span className="text-xs font-bold text-foreground uppercase tracking-wide">Automated Double-Entry Ledger Postings</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div className="p-2.5 rounded-sm bg-card border border-border">
                      <span className="text-[10px] text-muted-foreground uppercase font-bold block">Debited Ledger (Inflow)</span>
                      <p className="font-semibold text-foreground">
                        {selectedDepBank ? `${selectedDepBank.bank_name} - ${maskAccountNumber(selectedDepBank.account_number || "")}` : "Select Target Bank Account"}
                      </p>
                      <span className="text-[11px] font-mono font-bold text-emerald-600 dark:text-emerald-400">
                        Dr. ₹{Number(depAmount || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                      </span>
                    </div>
                    <div className="p-2.5 rounded-sm bg-card border border-border">
                      <span className="text-[10px] text-muted-foreground uppercase font-bold block">Credited Ledger (Outflow / Source)</span>
                      <p className="font-semibold text-foreground">
                        {depositMode === "CASH" || depositMode === "CHALLAN" 
                          ? "Cash in Hand Account" 
                          : (depositMode === "CHEQUE" ? "Cheque Inward Clearing A/c" : "Bank Inward Electronic Clearing A/c")}
                      </p>
                      <span className="text-[11px] font-mono font-bold text-rose-600 dark:text-rose-400">
                        Cr. ₹{Number(depAmount || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Form Buttons */}
                <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-4 border-t border-border">
                  <div>
                    {depositMode === "CASH" && Number(depAmount) > 0 && calculatedDenomTotal !== Number(depAmount) && (
                      <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-sm bg-amber-500/10 border border-amber-500/30 text-amber-600 dark:text-amber-400 text-xs font-semibold">
                        <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                        <span>Caution: Denominations total (₹{calculatedDenomTotal.toLocaleString("en-IN")}) does not match Deposit Amount (₹{Number(depAmount).toLocaleString("en-IN")})</span>
                      </div>
                    )}
                  </div>
                  <div className="flex items-center justify-end gap-2 w-full sm:w-auto">
                    <Button type="button" variant="outline" size="sm" onClick={resetForms} className="h-9 text-xs">
                      Clear Form
                    </Button>
                    <Button 
                      type="submit" 
                      size="sm" 
                      disabled={saveContraMut.isPending || (depositMode === "CASH" && Number(depAmount) > 0 && calculatedDenomTotal !== Number(depAmount))} 
                      className="h-9 text-xs gap-1.5 bg-primary text-primary-foreground font-semibold"
                    >
                      {depositMode === "CASH" && Number(depAmount) > 0 && calculatedDenomTotal !== Number(depAmount) && (
                        <AlertTriangle className="h-4 w-4 text-amber-300" />
                      )}
                      <Save className="h-4 w-4" />
                      {editingVoucher ? "Update Deposit Voucher" : "Confirm & Save Deposit"}
                    </Button>
                  </div>
                </div>

              </form>
            </CardContent>
          </Card>
        </TabsContent>

              <TabsContent value="withdrawal" className="space-y-6 mt-4">
          <Card className="border border-border rounded-sm overflow-hidden shadow-xs">
            <div className="bg-muted px-6 py-3 border-b border-border flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ArrowUpRight className="h-4 w-4 text-rose-600 dark:text-rose-400" />
                <h3 className="font-bold text-[13px] font-mono uppercase tracking-[0.15em] text-foreground">
                  {editingVoucher ? `Edit Withdrawal Voucher (${editingVoucher.contra_no})` : "Record Withdrawal Contra Voucher"}
                </h3>
              </div>
              <Badge variant="outline" className="border-border text-foreground text-[10px] font-mono">
                Auto Voucher No: {editingVoucher ? editingVoucher.contra_no : generateNextContraNo("WITHDRAWAL", contraList)}
              </Badge>
            </div>

            <CardContent className="p-6 space-y-6 bg-card">
              <form onSubmit={handleSubmitWithdrawal} className="space-y-6">

                {/* SECTION 1: COMMON WITHDRAWAL FIELDS */}
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground border-b border-border pb-1.5 mb-4 flex items-center gap-1.5">
                    <Building2 className="h-3.5 w-3.5 text-primary" /> 1. Common Withdrawal Information
                  </h4>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">

                    {/* Voucher Number (Immutable) */}
                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold">Contra Voucher Number (Immutable) *</Label>
                      <Input
                        value={editingVoucher ? editingVoucher.contra_no : generateNextContraNo("WITHDRAWAL", contraList)}
                        disabled
                        className="h-9 font-mono font-bold bg-muted/50 cursor-not-allowed"
                      />
                    </div>

                    {/* Transaction Date */}
                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold">Transaction Date *</Label>
                      <Input
                        type="date"
                        value={wdlTxDate}
                        onChange={(e) => setWdlTxDate(e.target.value)}
                        className="h-9 bg-background"
                        required
                      />
                    </div>

                    {/* Value Date */}
                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold">Value Date *</Label>
                      <Input
                        type="date"
                        value={wdlValueDate}
                        min={wdlTxDate || undefined}
                        onChange={(e) => {
                          const val = e.target.value;
                          if (val && wdlTxDate && val < wdlTxDate) {
                            toast.error(`Value Date cannot be earlier than Transaction Date (${wdlTxDate})`);
                            setWdlValueDate(wdlTxDate);
                            return;
                          }
                          setWdlValueDate(val);
                        }}
                        className="h-9 bg-background"
                        required
                      />
                      {wdlTxDate && (
                        <p className="text-[10px] text-muted-foreground">
                          Cannot be earlier than Transaction Date ({wdlTxDate})
                        </p>
                      )}
                    </div>

                    {/* Withdrawal Amount */}
                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold">Withdrawal Amount (₹) *</Label>
                      <Input
                        type="number"
                        placeholder="e.g. 100000"
                        value={wdlAmount}
                        onChange={(e) => setWdlAmount(e.target.value === "" ? "" : Number(e.target.value))}
                        className="h-9 font-mono font-bold text-sm bg-background"
                        required
                        min={1}
                        step="0.01"
                      />
                    </div>

                    {/* Withdrawn By */}
                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold">Withdrawn By (Person Name) *</Label>
                      <Input
                        placeholder="e.g. S. Murugan / Cashier"
                        value={withdrawnBy}
                        onChange={(e) => setWithdrawnBy(e.target.value)}
                        className="h-9 bg-background"
                        required
                      />
                    </div>

                    {/* Withdrawn From (Configured Bank Accounts Only) */}
                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold">Withdrawn From (Configured Bank Account) *</Label>
                      <Select value={wdlBankId} onValueChange={(val) => setWdlBankId(val === "__UNSELECT__" ? "" : val)}>
                        <SelectTrigger className="h-9 text-xs bg-background">
                          <SelectValue placeholder="Select" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="__UNSELECT__" className="text-xs text-muted-foreground">Select (Unselect)</SelectItem>
                          {bankAccounts.map((b) => (
                            <SelectItem key={b.id} value={b.id} className="text-xs">
                              {b.bank_name} - {maskAccountNumber(b.account_number || "")} ({b.branch})
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    {/* Withdrawal Mode */}
                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold">Withdrawal Mode *</Label>
                      <Select value={withdrawalMode} onValueChange={(val) => setWithdrawalMode(val === "__UNSELECT__" ? "" : (val as WithdrawalMode))}>
                        <SelectTrigger className="h-9 text-xs bg-background">
                          <SelectValue placeholder="Select" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="__UNSELECT__" className="text-xs text-muted-foreground">Select (Unselect)</SelectItem>
                          <SelectItem value="ATM">1. ATM Withdrawal (Bank → Cash)</SelectItem>
                          <SelectItem value="CHEQUE">2. Self Cheque Withdrawal (Bank → Cash)</SelectItem>
                          <SelectItem value="CASH_COUNTER">3. Bank Cash Counter (Bank → Cash)</SelectItem>
                          <SelectItem value="BANK_TRANSFER">4. Transfer to Own Bank Account (Bank → Bank)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    {/* Select Cash Account (COA Cash-in-Hand) for Cash Withdrawal Modes */}
                    {(withdrawalMode === "ATM" || withdrawalMode === "CHEQUE" || withdrawalMode === "CASH_COUNTER") && (
                      <div className="space-y-1.5">
                        <Label className="text-xs font-semibold">Select Cash Account *</Label>
                        <Select value={wdlCashLedgerId} onValueChange={(val) => setWdlCashLedgerId(val === "__UNSELECT__" ? "" : val)}>
                          <SelectTrigger className="h-9 text-xs bg-background">
                            <SelectValue placeholder="Select" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="__UNSELECT__" className="text-xs text-muted-foreground">Select (Unselect)</SelectItem>
                            {cashAccounts.map((a) => (
                              <SelectItem key={a.id} value={a.id} className="text-xs">
                                [{a.account_code}] {a.account_name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    )}

                    {/* Reference Number */}
                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold">Reference Number</Label>
                      <Input
                        placeholder="e.g. WDL-REF-8910"
                        value={wdlRefNo}
                        onChange={(e) => setWdlRefNo(e.target.value)}
                        className="h-9 bg-background font-mono"
                      />
                    </div>

                    {/* Bank Charges */}
                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold">Bank Charges (₹, if applicable)</Label>
                      <Input
                        type="number"
                        placeholder="0.00"
                        value={wdlBankCharges}
                        onChange={(e) => setWdlBankCharges(e.target.value === "" ? "" : Number(e.target.value))}
                        className="h-9 bg-background font-mono"
                      />
                    </div>

                    {/* Attachment */}
                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold">Supporting Attachment (Slip / Statement)</Label>
                      <div className="flex items-center gap-2">
                        <Input
                          type="file"
                          ref={wdlFileInputRef}
                          accept="image/*,.pdf,.doc,.docx"
                          onChange={handleWdlFileChange}
                          className="h-9 text-xs bg-background file:mr-2 file:py-1 file:px-2 file:rounded-xs file:border-0 file:text-xs file:bg-muted"
                        />
                      </div>
                      {(wdlAttachmentName || wdlAttachmentUrl) && (
                        <div className="mt-1.5 p-2 rounded-md border border-border bg-muted/30 flex items-center justify-between gap-3 shadow-2xs">
                          <div className="flex items-center gap-2.5 min-w-0">
                            {wdlAttachmentUrl && (wdlAttachmentUrl.startsWith("data:image/") || wdlAttachmentUrl.match(/\.(jpeg|jpg|gif|png|webp)($|\?)/i)) ? (
                              <img
                                src={wdlAttachmentUrl}
                                alt="Withdrawal slip thumbnail"
                                className="h-9 w-9 object-cover rounded border border-border shrink-0 cursor-pointer hover:opacity-80 transition-opacity"
                                onClick={() => setPreviewAttachment({ url: wdlAttachmentUrl, title: wdlAttachmentName || "Withdrawal Slip" })}
                              />
                            ) : (
                              <div className="h-9 w-9 rounded bg-primary/10 flex items-center justify-center shrink-0 text-primary">
                                <FileText className="h-5 w-5" />
                              </div>
                            )}
                            <div className="min-w-0">
                              <p className="text-xs font-semibold truncate text-foreground flex items-center gap-1 font-mono">
                                <Paperclip className="h-3 w-3 text-primary shrink-0" />
                                <span className="truncate">{wdlAttachmentName || "Attached Slip"}</span>
                              </p>
                              <p className="text-[10px] text-muted-foreground">Click preview to inspect full size</p>
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {wdlAttachmentUrl && (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-7 px-2 text-xs gap-1 text-primary hover:bg-primary/10 border-primary/30"
                                onClick={() => setPreviewAttachment({ url: wdlAttachmentUrl, title: wdlAttachmentName || "Withdrawal Slip" })}
                              >
                                <Eye className="h-3.5 w-3.5" /> Preview
                              </Button>
                            )}
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              className="h-7 w-7 p-0 text-red-500 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950/40"
                              onClick={() => {
                                setWdlAttachmentName("");
                                setWdlAttachmentUrl("");
                                if (wdlFileInputRef.current) wdlFileInputRef.current.value = "";
                              }}
                              title="Remove attachment"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        </div>
                      )}
                    </div>

                  </div>

                  {/* Real-time Amount in Words */}
                  {Number(wdlAmount) > 0 && (
                    <div className="mt-3 p-2.5 rounded-sm bg-muted/40 border border-border text-xs">
                      <span className="font-semibold text-muted-foreground block text-[10px] uppercase tracking-wider">Amount in Words:</span>
                      <span className="font-semibold text-foreground italic">{numberToWordsIndian(Number(wdlAmount))}</span>
                    </div>
                  )}

                  {/* Auto-filled Selected Bank Details Card */}
                  {selectedWdlBank && (
                    <div className="mt-4 p-3.5 rounded-sm border border-border bg-muted/20 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                      <div>
                        <span className="text-muted-foreground block text-[10px] uppercase font-bold">Account Holder</span>
                        <span className="font-semibold text-foreground">{selectedWdlBank.account_name || "VME Precast Pvt Ltd"}</span>
                      </div>
                      <div>
                        <span className="text-muted-foreground block text-[10px] uppercase font-bold">Account Number</span>
                        <span className="font-mono font-bold text-foreground">{selectedWdlBank.account_number}</span>
                      </div>
                      <div>
                        <span className="text-muted-foreground block text-[10px] uppercase font-bold">Bank & Branch</span>
                        <span className="font-medium text-foreground">{selectedWdlBank.bank_name} &bull; {selectedWdlBank.branch}</span>
                      </div>
                      <div>
                        <span className="text-muted-foreground block text-[10px] uppercase font-bold">IFSC Code</span>
                        <span className="font-mono font-semibold text-foreground">{selectedWdlBank.ifsc}</span>
                      </div>
                    </div>
                  )}
                </div>

                {/* SECTION 2: DYNAMIC MODE-SPECIFIC FIELDS */}
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground border-b border-border pb-1.5 mb-4 flex items-center gap-1.5">
                    <Hash className="h-3.5 w-3.5 text-primary" /> 2. {withdrawalMode === "ATM" ? "ATM Transaction Details" : withdrawalMode === "CHEQUE" ? "Cheque Withdrawal Details" : withdrawalMode === "DEMAND_DRAFT" ? "Demand Draft (DD) Issue Details" : withdrawalMode === "CASH_COUNTER" ? "Bank Counter Withdrawal Details" : withdrawalMode === "BANK_TRANSFER" ? "Internal Transfer Beneficiary Particulars" : "Other Mode Details"}
                  </h4>

                  {/* 1. ATM */}
                  {withdrawalMode === "ATM" && (
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      <div className="space-y-1.5">
                        <Label className="text-xs font-semibold">ATM Txn ID / RRN *</Label>
                        <Input
                          placeholder="e.g. RRN-40291048"
                          value={atmTxnRef}
                          onChange={(e) => setAtmTxnRef(e.target.value)}
                          className="h-9 bg-background font-mono"
                          required
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-xs font-semibold">Withdrawal Date *</Label>
                        <Input
                          type="date"
                          value={atmWithdrawalDate}
                          onChange={(e) => setAtmWithdrawalDate(e.target.value)}
                          className="h-9 bg-background"
                          required
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-xs font-semibold">ATM Location *</Label>
                        <Input
                          placeholder="e.g. SBI ATM, Guindy Industrial Estate"
                          value={atmLocation}
                          onChange={(e) => setAtmLocation(e.target.value)}
                          className="h-9 bg-background"
                          required
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-xs font-semibold">Terminal ID (if available)</Label>
                        <Input
                          placeholder="e.g. S1NB0049"
                          value={atmTerminalId}
                          onChange={(e) => setAtmTerminalId(e.target.value)}
                          className="h-9 bg-background font-mono"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-xs font-semibold">Debit Card Last 4 Digits</Label>
                        <Input
                          placeholder="e.g. 4821"
                          maxLength={4}
                          value={cardLastFour}
                          onChange={(e) => setCardLastFour(e.target.value.replace(/\D/g, ""))}
                          className="h-9 bg-background font-mono"
                        />
                      </div>
                    </div>
                  )}

                  {/* 2. Cheque Withdrawal */}
                  {withdrawalMode === "CHEQUE" && (
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      <div className="space-y-1.5">
                        <Label className="text-xs font-semibold">Cheque Number *</Label>
                        <Input
                          placeholder="e.g. 009412"
                          value={wdlChequeNo}
                          onChange={(e) => setWdlChequeNo(e.target.value)}
                          className="h-9 bg-background font-mono"
                          required
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-xs font-semibold">Cheque Date *</Label>
                        <Input
                          type="date"
                          value={wdlChequeDate}
                          onChange={(e) => setWdlChequeDate(e.target.value)}
                          className="h-9 bg-background"
                          required
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-xs font-semibold">Payee Name *</Label>
                        <Input
                          placeholder="e.g. Self / Bearer / Petty Cash Custodian"
                          value={wdlPayeeName}
                          onChange={(e) => setWdlPayeeName(e.target.value)}
                          className="h-9 bg-background"
                          required
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-xs font-semibold">Cheque Type *</Label>
                        <Select value={chequeType} onValueChange={(val) => setChequeType(val === "__UNSELECT__" ? "" : (val as any))}>
                          <SelectTrigger className="h-9 text-xs bg-background">
                            <SelectValue placeholder="Select" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="__UNSELECT__" className="text-xs text-muted-foreground">Select (Unselect)</SelectItem>
                            <SelectItem value="SELF">Self Cheque</SelectItem>
                            <SelectItem value="BEARER">Bearer Cheque</SelectItem>
                            <SelectItem value="ORDER">Order Cheque</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-xs font-semibold">Cheque Status *</Label>
                        <Select value={wdlChequeStatus} onValueChange={(val) => setWdlChequeStatus(val === "__UNSELECT__" ? "" : (val as any))}>
                          <SelectTrigger className="h-9 text-xs bg-background">
                            <SelectValue placeholder="Select" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="__UNSELECT__" className="text-xs text-muted-foreground">Select (Unselect)</SelectItem>
                            <SelectItem value="Issued">Issued (Active)</SelectItem>
                            <SelectItem value="Cleared">Cleared by Bank</SelectItem>
                            <SelectItem value="Cancelled">Cancelled</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                  )}

                  {/* 3. Demand Draft (DD) Issue */}
                  {withdrawalMode === "DEMAND_DRAFT" && (
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      <div className="space-y-1.5">
                        <Label className="text-xs font-semibold">DD Number *</Label>
                        <Input
                          placeholder="e.g. DD-84021"
                          value={wdlDdNo}
                          onChange={(e) => setWdlDdNo(e.target.value)}
                          className="h-9 bg-background font-mono"
                          required
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-xs font-semibold">Issue Date *</Label>
                        <Input
                          type="date"
                          value={wdlDdDate}
                          onChange={(e) => setWdlDdDate(e.target.value)}
                          className="h-9 bg-background"
                          required
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-xs font-semibold">Beneficiary Name *</Label>
                        <Input
                          placeholder="e.g. Regional Transport Officer / Electricity Board"
                          value={wdlBeneficiary}
                          onChange={(e) => setWdlBeneficiary(e.target.value)}
                          className="h-9 bg-background"
                          required
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-xs font-semibold">Payable-At Location *</Label>
                        <Input
                          placeholder="e.g. Chennai"
                          value={wdlDdPayableAt}
                          onChange={(e) => setWdlDdPayableAt(e.target.value)}
                          className="h-9 bg-background"
                          required
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-xs font-semibold">Issuing Branch</Label>
                        <Input
                          placeholder="e.g. HDFC Mount Road"
                          value={wdlDdIssuingBranch}
                          onChange={(e) => setWdlDdIssuingBranch(e.target.value)}
                          className="h-9 bg-background"
                        />
                      </div>
                    </div>
                  )}

                  {/* 4. Cash Counter */}
                  {withdrawalMode === "CASH_COUNTER" && (
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      <div className="space-y-1.5">
                        <Label className="text-xs font-semibold">Withdrawal Slip / Token Number *</Label>
                        <Input
                          placeholder="e.g. TOKEN-48 / SLIP-201"
                          value={counterSlipNo}
                          onChange={(e) => setCounterSlipNo(e.target.value)}
                          className="h-9 bg-background font-mono"
                          required
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-xs font-semibold">Recipient Name *</Label>
                        <Input
                          placeholder="e.g. S. Murugan"
                          value={recipientName}
                          onChange={(e) => setRecipientName(e.target.value)}
                          className="h-9 bg-background"
                          required
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-xs font-semibold">Authorized Person *</Label>
                        <Input
                          placeholder="e.g. Plant Finance Manager"
                          value={authorizedPerson}
                          onChange={(e) => setAuthorizedPerson(e.target.value)}
                          className="h-9 bg-background"
                          required
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-xs font-semibold">Bank Reference Number</Label>
                        <Input
                          placeholder="e.g. BREF-9281"
                          value={bankRefNo}
                          onChange={(e) => setBankRefNo(e.target.value)}
                          className="h-9 bg-background font-mono"
                        />
                      </div>
                    </div>
                  )}

                  {/* 5. Bank Transfer (Internal) */}
                  {withdrawalMode === "BANK_TRANSFER" && (
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      <div className="space-y-1.5">
                        <Label className="text-xs font-semibold">Transfer Type *</Label>
                        <Select value={wdlTransferType} onValueChange={(val) => setWdlTransferType(val === "__UNSELECT__" ? "" : (val as any))}>
                          <SelectTrigger className="h-9 text-xs bg-background">
                            <SelectValue placeholder="Select" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="__UNSELECT__" className="text-xs text-muted-foreground">Select (Unselect)</SelectItem>
                            <SelectItem value="NEFT">NEFT</SelectItem>
                            <SelectItem value="RTGS">RTGS</SelectItem>
                            <SelectItem value="IMPS">IMPS</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-1.5 md:col-span-2">
                        <Label className="text-xs font-semibold">To Bank Account (own) *</Label>
                        <Select value={wdlToBankId} onValueChange={(val) => setWdlToBankId(val === "__UNSELECT__" ? "" : val)}>
                          <SelectTrigger className="h-9 text-xs bg-background">
                            <SelectValue placeholder="Select" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="__UNSELECT__" className="text-xs text-muted-foreground">Select (Unselect)</SelectItem>
                            {bankAccounts.filter((b) => b.id !== wdlBankId).map((b) => (
                              <SelectItem key={b.id} value={b.id} className="text-xs">
                                {b.bank_name} - {maskAccountNumber(b.account_number || "")} ({b.branch})
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <p className="text-[11px] text-muted-foreground">
                          Payments to vendors or other parties are Bank Payments, not Contra.
                        </p>
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-xs font-semibold">UTR / Reference Number *</Label>
                        <Input
                          placeholder="e.g. UTR-202610134821"
                          value={wdlUtrNo}
                          onChange={(e) => setWdlUtrNo(e.target.value)}
                          className="h-9 bg-background font-mono"
                          required
                        />
                      </div>
                    </div>
                  )}

                  {/* 6. Other Mode */}
                  {withdrawalMode === "OTHER" && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <Label className="text-xs font-semibold">Mode Description *</Label>
                        <Input
                          placeholder="e.g. Letter of Instructions / Manager Cheque"
                          value={modeDescription}
                          onChange={(e) => setModeDescription(e.target.value)}
                          className="h-9 bg-background"
                          required
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label className="text-xs font-semibold">Bank Reference Number</Label>
                        <Input
                          placeholder="e.g. BREF-4821"
                          value={bankRefNo}
                          onChange={(e) => setBankRefNo(e.target.value)}
                          className="h-9 bg-background font-mono"
                        />
                      </div>
                    </div>
                  )}

                </div>

                {/* Remarks */}
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">Remarks & Purpose</Label>
                  <Textarea
                    placeholder="Enter relevant accounting remarks..."
                    value={wdlRemarks}
                    onChange={(e) => setWdlRemarks(e.target.value)}
                    className="min-h-16 text-xs bg-background"
                  />
                </div>

                {/* SECTION 3: AUTOMATED DOUBLE-ENTRY LEDGER PREVIEW */}
                <div className="border border-border rounded-sm p-4 bg-muted/20 space-y-2">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4 text-rose-600 dark:text-rose-400" />
                    <span className="text-xs font-bold text-foreground uppercase tracking-wide">Automated Double-Entry Ledger Postings</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div className="p-2.5 rounded-sm bg-card border border-border">
                      <span className="text-[10px] text-muted-foreground uppercase font-bold block">Debited Ledger (Destination / Inflow)</span>
                      <p className="font-semibold text-foreground">
                        {withdrawalMode === "ATM" || withdrawalMode === "CASH_COUNTER" 
                          ? "Cash in Hand Account" 
                          : (withdrawalMode === "CHEQUE" ? "Petty Cash / Bearer Disbursal" : "Internal Bank Transfer In-Transit")}
                      </p>
                      <span className="text-[11px] font-mono font-bold text-emerald-600 dark:text-emerald-400">
                        Dr. ₹{Number(wdlAmount || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                      </span>
                      {Number(wdlBankCharges) > 0 && (
                        <div className="text-[10px] text-muted-foreground mt-1">
                          + Dr. Bank Charges A/c: ₹{Number(wdlBankCharges).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                        </div>
                      )}
                    </div>
                    <div className="p-2.5 rounded-sm bg-card border border-border">
                      <span className="text-[10px] text-muted-foreground uppercase font-bold block">Credited Ledger (Source Bank)</span>
                      <p className="font-semibold text-foreground">
                        {selectedWdlBank ? `${selectedWdlBank.bank_name} - ${maskAccountNumber(selectedWdlBank.account_number || "")}` : "Select Source Bank Account"}
                      </p>
                      <span className="text-[11px] font-mono font-bold text-rose-600 dark:text-rose-400">
                        Cr. ₹{(Number(wdlAmount || 0) + Number(wdlBankCharges || 0)).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Form Buttons */}
                <div className="flex items-center justify-end gap-2 pt-4 border-t border-border">
                  <Button type="button" variant="outline" size="sm" onClick={resetForms} className="h-9 text-xs">
                    Clear Form
                  </Button>
                  <Button type="submit" size="sm" disabled={saveContraMut.isPending} className="h-9 text-xs gap-1.5 bg-primary text-primary-foreground font-semibold">
                    <Save className="h-4 w-4" />
                    {editingVoucher ? "Update Withdrawal Voucher" : "Confirm & Save Withdrawal"}
                  </Button>
                </div>

              </form>
            </CardContent>
          </Card>
        </TabsContent>
            </Tabs>
          </div>
        )}

      </div>

      {/* 4. VIEW VOUCHER DETAILS & PRINT MODAL */}
      <Dialog open={!!selectedForView} onOpenChange={(open) => !open && setSelectedForView(null)}>
        <DialogContent className="max-w-2xl bg-card border-border shadow-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center justify-between text-base font-bold text-foreground border-b border-border pb-2.5">
              <div className="flex items-center gap-2">
                <Landmark className="h-4 w-4 text-primary" />
                <span>Contra Voucher Slip &bull; {selectedForView?.contra_no}</span>
              </div>
              <Badge variant="outline" className="font-mono text-xs bg-emerald-500/10 text-emerald-600 border-emerald-500/20">
                {selectedForView?.status || "Confirmed"}
              </Badge>
            </DialogTitle>
          </DialogHeader>

          {selectedForView && (
            <div className="space-y-4 text-xs py-2 print:p-0">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-muted/20 p-3.5 rounded-sm border border-border">
                <div>
                  <span className="text-muted-foreground block text-[11px]">Voucher Type:</span>
                  <span className="font-semibold text-foreground">
                    {selectedForView.contra_type === "DEPOSIT" || selectedForView.contra_type === "CASH_DEPOSIT" ? "Bank Deposit" : "Bank Withdrawal"}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px]">Transaction Date:</span>
                  <span className="font-mono font-semibold text-foreground">{formatDateDMY(selectedForView.transaction_date)}</span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px]">Value Date:</span>
                  <span className="font-mono font-semibold text-foreground">{formatDateDMY(selectedForView.value_date)}</span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px]">Amount:</span>
                  <span className="font-mono font-bold text-sm text-foreground">
                    ₹{Number(selectedForView.amount).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                  </span>
                </div>
              </div>

              {/* Amount In Words */}
              <div className="p-2.5 rounded-sm bg-muted/40 border border-border">
                <span className="text-[10px] uppercase font-bold text-muted-foreground block">Amount In Words</span>
                <p className="font-semibold text-foreground italic">{numberToWordsIndian(selectedForView.amount)}</p>
              </div>

              {/* Mode Particulars */}
              <div className="space-y-2 border-t border-border pt-3">
                {(selectedForView.contra_type === "DEPOSIT" || selectedForView.contra_type === "CASH_DEPOSIT") ? (
                  <>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Deposit Mode:</span>
                      <span className="font-semibold">{selectedForView.deposit_mode || "Cash"}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Deposited By:</span>
                      <span className="font-semibold">{selectedForView.deposited_by || selectedForView.depositor_name || "—"}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Deposit To Bank:</span>
                      <span className="font-semibold">{selectedForView.destination_bank_name}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Account Holder:</span>
                      <span>{selectedForView.destination_account_holder || "VME Precast Pvt Ltd"}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Account No:</span>
                      <span className="font-mono">{selectedForView.destination_account_no}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">IFSC & Branch:</span>
                      <span>{selectedForView.destination_ifsc} &bull; {selectedForView.destination_branch}</span>
                    </div>
                    {selectedForView.deposit_slip_no && (
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Slip / Challan No:</span>
                        <span className="font-mono">{selectedForView.deposit_slip_no} ({selectedForView.deposit_channel || "Counter"})</span>
                      </div>
                    )}
                    {selectedForView.cheque_no && (
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Cheque Particulars:</span>
                        <span className="font-mono">Chq #{selectedForView.cheque_no} &bull; Drawer: {selectedForView.drawer_name} ({selectedForView.drawer_bank})</span>
                      </div>
                    )}
                    {selectedForView.utr_no && (
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">UTR / Electronic Ref:</span>
                        <span className="font-mono">{selectedForView.transfer_mode || "NEFT"} &bull; {selectedForView.utr_no} (Remitter: {selectedForView.remitter_name})</span>
                      </div>
                    )}
                    {selectedForView.dd_no && (
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Demand Draft:</span>
                        <span className="font-mono">DD #{selectedForView.dd_no} &bull; {selectedForView.dd_issuing_bank}</span>
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Withdrawal Mode:</span>
                      <span className="font-semibold">{selectedForView.withdrawal_mode || "Cheque"}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Withdrawn By:</span>
                      <span className="font-semibold">{selectedForView.withdrawn_by || selectedForView.recipient_name || selectedForView.authorized_person || "—"}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Source Bank:</span>
                      <span className="font-semibold">{selectedForView.source_bank_name}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Account Holder:</span>
                      <span>{selectedForView.source_account_holder || "VME Precast Pvt Ltd"}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Account No:</span>
                      <span className="font-mono">{selectedForView.source_account_no}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">IFSC & Branch:</span>
                      <span>{selectedForView.source_ifsc} &bull; {selectedForView.source_branch}</span>
                    </div>
                    {selectedForView.atm_txn_ref && (
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">ATM Transaction Ref:</span>
                        <span className="font-mono">{selectedForView.atm_txn_ref} ({selectedForView.atm_location}) &bull; Card: ****{selectedForView.card_last_four}</span>
                      </div>
                    )}
                    {selectedForView.cheque_no && (
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Cheque No & Payee:</span>
                        <span className="font-mono">Chq #{selectedForView.cheque_no} &bull; Payee: {selectedForView.payee_name} ({selectedForView.cheque_type})</span>
                      </div>
                    )}
                    {selectedForView.dd_no && (
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">DD Issue No:</span>
                        <span className="font-mono">DD #{selectedForView.dd_no} &bull; Beneficiary: {selectedForView.beneficiary_name}</span>
                      </div>
                    )}
                    {selectedForView.counter_slip_no && (
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Slip No & Recipient:</span>
                        <span className="font-mono">Slip #{selectedForView.counter_slip_no} &bull; Recipient: {selectedForView.recipient_name}</span>
                      </div>
                    )}
                    {selectedForView.bank_charges ? (
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Bank Charges:</span>
                        <span className="font-mono font-bold">₹{Number(selectedForView.bank_charges).toFixed(2)}</span>
                      </div>
                    ) : null}
                  </>
                )}

                {selectedForView.remarks && (
                  <div className="flex justify-between border-t border-border pt-2">
                    <span className="text-muted-foreground">Remarks:</span>
                    <span className="italic">{selectedForView.remarks}</span>
                  </div>
                )}
                {(selectedForView.attachment_name || selectedForView.attachment_url) && (
                  <div className="border-t border-border pt-3 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-muted-foreground font-semibold">Supporting Attachment:</span>
                      <span className="font-mono text-primary flex items-center gap-1.5 text-xs font-bold">
                        <Paperclip className="h-3.5 w-3.5" /> {selectedForView.attachment_name || "Attachment Slip"}
                      </span>
                    </div>

                    {selectedForView.attachment_url ? (
                      <div className="rounded-md border border-border bg-muted/20 p-2.5 space-y-2">
                        {selectedForView.attachment_url.startsWith("data:image/") ||
                        selectedForView.attachment_url.match(/\.(jpeg|jpg|gif|png|webp|svg)($|\?)/i) ? (
                          <div className="flex flex-col sm:flex-row items-center gap-3">
                            <img
                              src={selectedForView.attachment_url}
                              alt={selectedForView.attachment_name || "Attachment"}
                              className="h-28 w-auto max-w-xs object-contain rounded border border-border bg-background cursor-pointer hover:opacity-90 transition-opacity shadow-xs"
                              onClick={() => setPreviewAttachment({
                                url: selectedForView.attachment_url!,
                                title: selectedForView.attachment_name || `Voucher ${selectedForView.contra_no} Slip`
                              })}
                            />
                            <div className="space-y-1.5 text-center sm:text-left">
                              <p className="text-xs font-semibold text-foreground">Click image or button below to inspect full view</p>
                              <div className="flex items-center gap-2">
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  className="h-7 text-xs gap-1.5 text-primary border-primary/30 hover:bg-primary/10"
                                  onClick={() => setPreviewAttachment({
                                    url: selectedForView.attachment_url!,
                                    title: selectedForView.attachment_name || `Voucher ${selectedForView.contra_no} Slip`
                                  })}
                                >
                                  <Maximize2 className="h-3.5 w-3.5" /> Full Screen Preview
                                </Button>
                                <a
                                  href={selectedForView.attachment_url}
                                  download={selectedForView.attachment_name || "contra-attachment"}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded border border-border hover:bg-muted font-medium transition-colors"
                                >
                                  <Download className="h-3.5 w-3.5" /> Download
                                </a>
                              </div>
                            </div>
                          </div>
                        ) : (
                          <div className="flex items-center justify-between">
                            <span className="text-xs text-muted-foreground font-mono">{selectedForView.attachment_name}</span>
                            <div className="flex items-center gap-2">
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-7 text-xs gap-1"
                                onClick={() => setPreviewAttachment({
                                  url: selectedForView.attachment_url!,
                                  title: selectedForView.attachment_name || "Attachment"
                                })}
                              >
                                <Eye className="h-3.5 w-3.5" /> Full Preview
                              </Button>
                              <a
                                href={selectedForView.attachment_url}
                                download={selectedForView.attachment_name || "attachment"}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded border border-border hover:bg-muted font-medium transition-colors"
                              >
                                <Download className="h-3.5 w-3.5" /> Download
                              </a>
                            </div>
                          </div>
                        )}
                      </div>
                    ) : (
                      <p className="text-[11px] text-muted-foreground italic">
                        Document reference saved as {selectedForView.attachment_name}.
                      </p>
                    )}
                  </div>
                )}
              </div>

              {/* Double Entry Ledger */}
              <div className="p-3 rounded-sm bg-muted/20 border border-border space-y-1.5 text-xs">
                <span className="text-[10px] uppercase font-bold text-muted-foreground block">Accounting Ledger Postings</span>
                <div className="flex justify-between text-muted-foreground">
                  <span>Debited: <strong className="text-foreground">{selectedForView.ledger_debit || "Bank / Cash A/c"}</strong></span>
                  <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">Dr. ₹{Number(selectedForView.amount).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</span>
                </div>
                <div className="flex justify-between text-muted-foreground">
                  <span>Credited: <strong className="text-foreground">{selectedForView.ledger_credit || "Cash / Bank A/c"}</strong></span>
                  <span className="font-mono font-bold text-rose-600 dark:text-rose-400">Cr. ₹{Number(selectedForView.amount).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</span>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-border">
                <Button variant="outline" size="sm" onClick={() => window.print()} className="h-8 text-xs gap-1.5">
                  <Printer className="h-3.5 w-3.5" /> Print Voucher Slip
                </Button>
                <Button size="sm" onClick={() => setSelectedForView(null)} className="h-8 text-xs">
                  Close
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* 5. ATTACHMENT FULL PREVIEW LIGHTBOX DIALOG */}
      <Dialog open={!!previewAttachment} onOpenChange={(open) => !open && setPreviewAttachment(null)}>
        <DialogContent className="max-w-4xl max-h-[92vh] flex flex-col p-4 bg-card border-border shadow-2xl">
          <DialogHeader className="flex flex-row items-center justify-between border-b border-border pb-2.5">
            <DialogTitle className="text-sm font-bold flex items-center gap-2">
              <Paperclip className="h-4 w-4 text-primary" />
              <span className="truncate max-w-md">{previewAttachment?.title || "Attachment Full Preview"}</span>
            </DialogTitle>
            <div className="flex items-center gap-2 pr-6">
              {previewAttachment?.url && (
                <a
                  href={previewAttachment.url}
                  download={previewAttachment.title || "contra-attachment"}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-md border border-border bg-background hover:bg-muted font-medium transition-colors text-foreground shadow-2xs"
                >
                  <Download className="h-3.5 w-3.5 text-primary" /> Download / Open
                </a>
              )}
            </div>
          </DialogHeader>

          <div className="flex-1 overflow-auto flex items-center justify-center p-3 min-h-[350px] max-h-[75vh] bg-muted/20 rounded-md border border-border/60">
            {previewAttachment?.url ? (
              previewAttachment.url.startsWith("data:image/") ||
              previewAttachment.url.match(/\.(jpeg|jpg|gif|png|webp|svg)($|\?)/i) ? (
                <img
                  src={previewAttachment.url}
                  alt={previewAttachment.title}
                  className="max-h-full max-w-full object-contain rounded-md shadow-md"
                />
              ) : (
                <iframe
                  src={previewAttachment.url}
                  title={previewAttachment.title}
                  className="w-full h-[70vh] rounded-md border-0 bg-white"
                />
              )
            ) : (
              <div className="text-center p-8 text-muted-foreground text-xs space-y-3 max-w-md">
                <AlertCircle className="h-10 w-10 mx-auto text-amber-500" />
                <div>
                  <p className="font-semibold text-foreground text-sm">Attachment File Reference</p>
                  <p className="text-xs text-muted-foreground mt-1">
                    Recorded file name: <strong className="font-mono text-foreground">{previewAttachment?.title}</strong>
                  </p>
                  <p className="text-[11px] text-muted-foreground mt-1">
                    The original image binary wasn't embedded in this legacy entry. You can upload and attach the file below to save it permanently to the database.
                  </p>
                </div>
                <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-2">
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-primary text-primary-foreground text-xs font-semibold cursor-pointer hover:bg-primary/90 shadow-xs">
                    <UploadCloud className="h-3.5 w-3.5" />
                    <span>Attach / Upload Image File</span>
                    <input
                      type="file"
                      accept="image/*,application/pdf"
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        try {
                          const res = await readFileAsOptimizedDataUrl(file);
                          setPreviewAttachment({
                            url: res.dataUrl,
                            title: res.name,
                          });
                          if (selectedForView) {
                            const updated = {
                              ...selectedForView,
                              attachment_name: res.name,
                              attachment_url: res.dataUrl,
                            };
                            await saveContraVoucher(updated);
                            setSelectedForView(updated);
                            qc.invalidateQueries({ queryKey: ["contra_vouchers_all"] });
                            toast.success(`Attachment ${res.name} uploaded and saved to voucher!`);
                          }
                        } catch {
                          toast.error("Failed to upload attachment");
                        }
                      }}
                    />
                  </label>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 text-xs"
                    onClick={() => setPreviewAttachment(null)}
                  >
                    Close
                  </Button>
                </div>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

    </div>
  );
}

export default ContraPage;
