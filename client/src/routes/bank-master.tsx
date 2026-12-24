import { createFileRoute } from "@tanstack/react-router";
import { useState, useMemo, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import {
  ColumnFilterHeader,
  applyColumnFilters,
  emptyColumnFilterState,
  type ColumnFilterState,
} from "@/components/ui/column-filter";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";

import { 
  Plus, Search, Landmark, Edit3, Trash2, CheckCircle2, XCircle, 
  Eye, EyeOff, ShieldCheck, ArrowUpRight, ArrowDownLeft, Building2,
  Wallet, ChevronLeft, ChevronRight, FileSpreadsheet
} from "lucide-react";
import { 
  BankAccount, 
  BankAccountType, 
  LOCAL_BANK_ACCOUNTS_KEY, 
  LOCAL_BANK_VOUCHERS_KEY, 
  BankVoucher, 
  maskAccountNumber,
  sanitizeBankAccountForDb
} from "@/lib/bank-voucher-types";

export const Route = createFileRoute("/bank-master")({
  head: () => ({
    meta: [
      { title: "Bank Master · VME Precast ERP" },
      { name: "description", content: "Manage company bank accounts, opening balances, IFSC codes, and ledger account linkages." }
    ]
  }),
  component: BankMasterPage,
});

const STANDARD_BANKS = [
  "HDFC Bank",
  "State Bank of India (SBI)",
  "ICICI Bank",
  "Axis Bank",
  "Kotak Mahindra Bank",
  "Bank of Baroda",
  "Punjab National Bank (PNB)",
  "Canara Bank",
  "Union Bank of India",
  "IndusInd Bank",
  "Federal Bank",
  "IDFC FIRST Bank",
  "Indian Bank",
  "Standard Chartered Bank",
  "Other Bank"
];

const ACCOUNT_TYPES: BankAccountType[] = [
  "Current Account",
  "Savings Account",
  "Overdraft Account (OD)",
  "Cash Credit Account (CC)",
  "Escrow / Project Account",
  "Fixed Deposit Account"
];

function BankMasterPage() {
  const queryClient = useQueryClient();

  // Search & Filter
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [unmaskedIds, setUnmaskedIds] = useState<Set<string>>(new Set());
  const [colFilters, setColFilters] = useState<ColumnFilterState>(emptyColumnFilterState);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState<string>("all");

  const handleColFilterChange = (next: ColumnFilterState) => {
    setColFilters(next);
    setCurrentPage(1);
  };

  // Modal Dialogs
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  // Form State
  const [bankName, setBankName] = useState("");
  const [customBankName, setCustomBankName] = useState("");
  const [accountName, setAccountName] = useState("");
  const [accountNumber, setAccountNumber] = useState("");
  const [branch, setBranch] = useState("");
  const [ifsc, setIfsc] = useState("");
  const [accountType, setAccountType] = useState<BankAccountType>("Current Account");
  const [openingBalance, setOpeningBalance] = useState<number>(0);
  const [openingBalanceDate, setOpeningBalanceDate] = useState<string>(() => new Date().toISOString().split("T")[0]);
  const [ledgerAccountId, setLedgerAccountId] = useState<string>("");
  const [status, setStatus] = useState<"Active" | "Inactive">("Active");
  const [remarks, setRemarks] = useState<string>("");

  // 1. Book balance of each bank's linked Chart of Accounts ledger (from the GL)
  const { data: glBalances = [] } = useQuery<any[]>({
    queryKey: ["bank_account_balances"],
    refetchOnMount: "always",
    queryFn: async () => {
      try {
        const { data, error } = await (supabase as any).from("bank_account_balances").select("*");
        if (!error && data) return data;
        if (error) console.warn("bank_account_balances fetch error:", error);
      } catch {}
      return [];
    }
  });

  const glByBank = useMemo(() => {
    const m = new Map<string, any>();
    (glBalances || []).forEach((r: any) => m.set(r.bank_id, r));
    return m;
  }, [glBalances]);

  // 2. Fetch Bank Vouchers to compute Live Running Balances (strictly Supabase)
  const { data: allVouchers = [] } = useQuery<BankVoucher[]>({
    queryKey: ["bank_vouchers_all"],
    refetchOnMount: "always",
    queryFn: async () => {
      try {
        const { data, error } = await (supabase as any)
          .from("bank_vouchers")
          .select("*")
          .order("transaction_date", { ascending: false });
        if (error) {
          console.warn("Supabase bank_vouchers fetch error:", error);
          return [];
        }
        return data || [];
      } catch {
        return [];
      }
    }
  });

  // 3. Fetch Bank Accounts strictly from Supabase bank_master
  const { data: bankAccounts = [], isLoading, refetch } = useQuery<BankAccount[]>({
    queryKey: ["bank_accounts_master"],
    refetchOnMount: "always",
    queryFn: async () => {
      if (typeof window !== "undefined") {
        try {
          localStorage.removeItem(LOCAL_BANK_ACCOUNTS_KEY);
          localStorage.removeItem(LOCAL_BANK_VOUCHERS_KEY);
        } catch {}
      }
      try {
        const { data, error } = await (supabase as any)
          .from("bank_master")
          .select("*")
          .order("created_at", { ascending: false });
        if (error) {
          console.warn("Supabase bank_master fetch error:", error);
          return [];
        }
        return data || [];
      } catch {
        return [];
      }
    }
  });

  // Live balance = book balance of the bank's ledger (opening + every posted
  // bank receipt / payment and contra entry).
  const accountsWithLiveBalances = useMemo(() => {
    return bankAccounts.map(account => {
      const accountVouchers = allVouchers.filter(v => v.bank_account_id === account.id && (v.status === "Reconciled" || v.status === "Pending" || v.status === "Posted"));
      const totalReceipts = accountVouchers
        .filter(v => v.voucher_type === "RECEIPT")
        .reduce((sum, v) => sum + (Number(v.amount) || 0), 0);
      const totalPayments = accountVouchers
        .filter(v => v.voucher_type === "PAYMENT")
        .reduce((sum, v) => sum + (Number(v.amount) || 0), 0);

      const gl = glByBank.get(account.id);
      const liveBalance = gl ? Number(gl.book_balance || 0) : 0;
      return {
        ...account,
        ledger_code: gl?.account_code as string | undefined,
        opening_balance: gl ? Number(gl.opening_balance || 0) : account.opening_balance,
        current_balance: liveBalance,
        total_receipts: totalReceipts,
        total_payments: totalPayments,
        posted_voucher_count: accountVouchers.length
      };
    });
  }, [bankAccounts, allVouchers, glByBank]);

  // KPIs
  const totalOpeningBalance = useMemo(() => {
    return accountsWithLiveBalances.reduce((sum, a) => sum + (Number(a.opening_balance) || 0), 0);
  }, [accountsWithLiveBalances]);

  const totalLiveBalance = useMemo(() => {
    return accountsWithLiveBalances.reduce((sum, a) => sum + (Number(a.current_balance) || 0), 0);
  }, [accountsWithLiveBalances]);

  const activeCount = useMemo(() => {
    return accountsWithLiveBalances.filter(a => a.status === "Active").length;
  }, [accountsWithLiveBalances]);

  const inactiveCount = useMemo(() => {
    return accountsWithLiveBalances.filter(a => a.status === "Inactive").length;
  }, [accountsWithLiveBalances]);

  // Filtered List
  const filteredAccounts = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const base = accountsWithLiveBalances.filter(a => {
      const matchStatus = statusFilter === "all" || a.status === statusFilter;
      const matchSearch = !q || [
        a.bank_name,
        a.account_name,
        a.account_number,
        a.branch,
        a.ifsc,
        a.account_type
      ].some(val => val && val.toLowerCase().includes(q));
      return matchStatus && matchSearch;
    });

    return applyColumnFilters(base, colFilters, (item, key) => {
      switch (key) {
        case "bank_name": return item.bank_name || "";
        case "account_type": return `${item.account_name || ""} ${item.account_type || ""}`;
        case "account_number": return item.account_number || "";
        case "branch": return `${item.branch || ""} ${item.ifsc || ""}`;
        case "opening_balance": return String(item.opening_balance ?? 0);
        case "live_balance": return String(item.current_balance ?? 0);
        case "status": return item.status || "";
        default: return (item as any)[key] ?? "";
      }
    });
  }, [accountsWithLiveBalances, searchTerm, statusFilter, colFilters]);

  // Pagination calculation
  const rowsPerPage = pageSize === "all" ? (filteredAccounts.length || 1) : Number(pageSize);
  const totalPages = pageSize === "all" ? 1 : Math.max(1, Math.ceil(filteredAccounts.length / rowsPerPage));
  const paginatedAccounts = useMemo(() => {
    if (pageSize === "all") return filteredAccounts;
    const start = (currentPage - 1) * rowsPerPage;
    return filteredAccounts.slice(start, start + rowsPerPage);
  }, [filteredAccounts, currentPage, rowsPerPage, pageSize]);

  const startIndex = pageSize === "all" ? 0 : (currentPage - 1) * rowsPerPage;

  useEffect(() => {
    if (currentPage > totalPages && totalPages > 0) {
      setCurrentPage(1);
    }
  }, [currentPage, totalPages]);

  // Toggle mask/unmask account number
  const toggleMask = (id: string) => {
    setUnmaskedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const resetForm = () => {
    setEditingId(null);
    setBankName("");
    setCustomBankName("");
    setAccountName("");
    setAccountNumber("");
    setBranch("");
    setIfsc("");
    setAccountType("Current Account");
    setOpeningBalance(0);
    setOpeningBalanceDate(new Date().toISOString().split("T")[0]);
    setLedgerAccountId("");
    setStatus("Active");
    setRemarks("");
  };

  const handleOpenAdd = () => {
    resetForm();
    setIsFormOpen(true);
  };

  const handleOpenEdit = (account: BankAccount) => {
    setEditingId(account.id);
    if (STANDARD_BANKS.includes(account.bank_name)) {
      setBankName(account.bank_name);
      setCustomBankName("");
    } else {
      setBankName("Other Bank");
      setCustomBankName(account.bank_name);
    }
    setAccountName(account.account_name);
    setAccountNumber(account.account_number);
    setBranch(account.branch);
    setIfsc(account.ifsc);
    setAccountType(account.account_type);
    setOpeningBalance(account.opening_balance || 0);
    setOpeningBalanceDate(account.opening_balance_date || new Date().toISOString().split("T")[0]);
    setLedgerAccountId(account.ledger_account_id || "");
    setStatus(account.status || "Active");
    setRemarks(account.remarks || "");
    setIsFormOpen(true);
  };

  const handleSave = async () => {
    const finalBankName = bankName === "Other Bank" ? customBankName.trim() : bankName.trim();
    if (!finalBankName) {
      toast.error("Please enter or select a Bank Name");
      return;
    }
    if (!accountName.trim()) {
      toast.error("Please enter Account Name / Holder Name");
      return;
    }
    if (!accountNumber.trim()) {
      toast.error("Please enter Bank Account Number");
      return;
    }
    if (!ifsc.trim()) {
      toast.error("Please enter IFSC Code");
      return;
    }

    const payload: BankAccount = {
      id: editingId || `bank-${Date.now()}`,
      bank_name: finalBankName,
      account_name: accountName.trim(),
      account_number: accountNumber.trim(),
      masked_account_number: maskAccountNumber(accountNumber.trim()),
      branch: branch.trim(),
      ifsc: ifsc.trim().toUpperCase(),
      account_type: accountType,
      opening_balance: Number(openingBalance) || 0,
      opening_balance_date: openingBalanceDate,
      // The ledger is created / updated by the save_bank_account database function
      ledger_account_id: ledgerAccountId || undefined,
      status: status,
      remarks: remarks.trim() || undefined,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };

    const cleanDbPayload = sanitizeBankAccountForDb(payload);

    // Duplicate account number check (the database enforces this too)
    const normalizedNo = accountNumber.replace(/\s/g, "").toUpperCase();
    const duplicate = bankAccounts.find(a =>
      a.id !== editingId &&
      String(a.account_number || "").replace(/\s/g, "").toUpperCase() === normalizedNo &&
      String(a.ifsc || "").toUpperCase() === ifsc.trim().toUpperCase()
    );
    if (duplicate) {
      toast.error(`This account number is already registered (${duplicate.bank_name}).`);
      return;
    }

    // Saves the bank row and its Chart of Accounts ledger together in one transaction
    try {
      const { data: saved, error } = await (supabase as any).rpc("save_bank_account", { p: cleanDbPayload });
      if (error) throw error;
      toast.success(
        editingId
          ? "Bank Account updated successfully!"
          : `New Bank Account registered. Ledger "${saved?.ledger_account_name || "bank ledger"}" created in Chart of Accounts.`
      );
      queryClient.invalidateQueries({ queryKey: ["bank_accounts_master"] });
      queryClient.invalidateQueries({ queryKey: ["bank_accounts_for_vouchers"] });
      queryClient.invalidateQueries({ queryKey: ["bank_account_balances"] });
      queryClient.invalidateQueries({ queryKey: ["ledger_accounts"] });
      setIsFormOpen(false);
      resetForm();
    } catch (e: any) {
      console.error("Supabase bank master save error:", e);
      toast.error("Failed to save bank account: " + (e?.message || "Database error"));
    }
  };

  const handleDelete = async (id: string, bankAccountName: string) => {
    // Check if any vouchers are tied to this bank account
    const hasVouchers = allVouchers.some(v => v.bank_account_id === id);
    if (hasVouchers) {
      toast.error("Cannot delete bank account because transaction vouchers are linked to it. You can mark it Inactive instead.");
      return;
    }

    if (!window.confirm(`Are you sure you want to delete bank account "${bankAccountName}"? Its ledger in Chart of Accounts will also be removed.`)) return;

    try {
      // Deletes the bank and its (unused) ledger; refused if any transaction exists
      const { error } = await (supabase as any).rpc("delete_bank_account", { p_id: id });
      if (error) throw error;
      toast.success("Bank Account deleted successfully!");
      queryClient.invalidateQueries({ queryKey: ["bank_accounts_master"] });
      queryClient.invalidateQueries({ queryKey: ["bank_accounts_for_vouchers"] });
      queryClient.invalidateQueries({ queryKey: ["bank_account_balances"] });
      queryClient.invalidateQueries({ queryKey: ["ledger_accounts"] });
    } catch (e: any) {
      console.error("Supabase bank master delete error:", e);
      toast.error("Failed to delete bank account: " + (e?.message || "Database error"));
    }
  };

  return (
    <div className="min-h-screen bg-background pb-6">
      <div className="p-3.5 sm:p-4 space-y-3 w-full">
        
        {/* Unified Top Card Section: 4 KPIs + Actions (Add, Search, Status Filter) */}
        <div className="border border-border rounded-md bg-card shadow-xs p-3 sm:p-3.5 space-y-3">
          {/* 4 KPI Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
            {/* Total Live Balance */}
            <div className="border border-border/70 rounded-md bg-muted/20 dark:bg-muted/10 p-2.5 sm:p-3 flex items-center justify-between">
              <div className="space-y-0.5 min-w-0">
                <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider truncate">Total Live Balance</p>
                <p className="text-base sm:text-lg font-bold font-mono text-foreground truncate">
                  ₹{totalLiveBalance.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                </p>
                <p className="text-[10px] text-muted-foreground truncate">Across {activeCount} active bank accounts</p>
              </div>
              <div className="h-8 w-8 rounded-md bg-primary/10 flex items-center justify-center text-primary shrink-0 ml-2">
                <Landmark className="h-4 w-4" />
              </div>
            </div>

            {/* Total Opening Balance */}
            <div className="border border-border/70 rounded-md bg-muted/20 dark:bg-muted/10 p-2.5 sm:p-3 flex items-center justify-between">
              <div className="space-y-0.5 min-w-0">
                <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider truncate">Total Opening Balance</p>
                <p className="text-base sm:text-lg font-bold font-mono text-foreground truncate">
                  ₹{totalOpeningBalance.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                </p>
                <p className="text-[10px] text-muted-foreground truncate">Initial ledger base</p>
              </div>
              <div className="h-8 w-8 rounded-md bg-blue-500/10 flex items-center justify-center text-blue-600 dark:text-blue-400 shrink-0 ml-2">
                <Wallet className="h-4 w-4" />
              </div>
            </div>

            {/* Active Bank Accounts */}
            <div className="border border-border/70 rounded-md bg-muted/20 dark:bg-muted/10 p-2.5 sm:p-3 flex items-center justify-between">
              <div className="space-y-0.5 min-w-0">
                <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider truncate">Active Bank Accounts</p>
                <p className="text-base sm:text-lg font-bold font-mono text-emerald-600 dark:text-emerald-400 truncate">
                  {activeCount}
                </p>
                <p className="text-[10px] text-muted-foreground truncate">Ready for vouchers</p>
              </div>
              <div className="h-8 w-8 rounded-md bg-emerald-500/10 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0 ml-2">
                <CheckCircle2 className="h-4 w-4" />
              </div>
            </div>

            {/* Inactive Accounts */}
            <div className="border border-border/70 rounded-md bg-muted/20 dark:bg-muted/10 p-2.5 sm:p-3 flex items-center justify-between">
              <div className="space-y-0.5 min-w-0">
                <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider truncate">Inactive Accounts</p>
                <p className="text-base sm:text-lg font-bold font-mono text-zinc-500 truncate">
                  {inactiveCount}
                </p>
                <p className="text-[10px] text-muted-foreground truncate">Dormant or closed accounts</p>
              </div>
              <div className="h-8 w-8 rounded-md bg-zinc-500/10 flex items-center justify-center text-zinc-500 shrink-0 ml-2">
                <XCircle className="h-4 w-4" />
              </div>
            </div>
          </div>

          {/* Search, Filter & Add Button Bar */}
          <div className="border-t border-border/60 pt-2.5 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
            <div className="flex flex-1 flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[200px] max-w-sm">
                <Search className="h-3.5 w-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
                <Input
                  placeholder="Search bank, account #, branch, IFSC..."
                  value={searchTerm}
                  onChange={(e) => {
                    setSearchTerm(e.target.value);
                    setCurrentPage(1);
                  }}
                  className="h-8 pl-8 text-xs bg-background"
                />
              </div>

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
                  <SelectItem value="Active" className="text-xs">Active Only</SelectItem>
                  <SelectItem value="Inactive" className="text-xs">Inactive Only</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <Button
              size="sm"
              onClick={handleOpenAdd}
              className="gap-1.5 bg-primary text-primary-foreground font-semibold h-8 text-xs px-3 shadow-xs shrink-0 self-end sm:self-auto"
            >
              <Plus className="h-3.5 w-3.5" /> Add Bank Account
            </Button>
          </div>
        </div>

        {/* Bank Accounts Table Card */}
        <div className="border border-border rounded-md bg-card overflow-hidden shadow-xs">
          
          

          <div className="overflow-x-auto">
            <Table className="border-collapse border-b border-border">
              <TableHeader className="bg-muted/50 border-b border-border">
                <TableRow className="border-b border-border text-[11px] font-bold uppercase tracking-wider text-black dark:text-zinc-100 [&_th]:text-black dark:[&_th]:text-zinc-100 [&_th]:font-bold">
                  <TableHead className="py-2 px-2.5 border-r border-border text-center w-12 text-black dark:text-zinc-100 font-bold">
                    S.No
                  </TableHead>
                  <TableHead className="py-2 px-3 border-r border-border text-black dark:text-zinc-100 font-bold">
                    <ColumnFilterHeader
                      label="Bank Name"
                      columnKey="bank_name"
                      data={accountsWithLiveBalances}
                      state={colFilters}
                      onStateChange={handleColFilterChange}
                      className="text-black dark:text-zinc-100 font-bold"
                    />
                  </TableHead>
                  <TableHead className="py-2 px-3 border-r border-border text-black dark:text-zinc-100 font-bold">
                    <ColumnFilterHeader
                      label="Account Name & Type"
                      columnKey="account_type"
                      options={Array.from(new Set(accountsWithLiveBalances.map(a => a.account_type || a.account_name).filter(Boolean)))}
                      state={colFilters}
                      onStateChange={handleColFilterChange}
                      className="text-black dark:text-zinc-100 font-bold"
                    />
                  </TableHead>
                  <TableHead className="py-2 px-3 border-r border-border text-black dark:text-zinc-100 font-bold">
                    <ColumnFilterHeader
                      label="Account Number"
                      columnKey="account_number"
                      data={accountsWithLiveBalances}
                      state={colFilters}
                      onStateChange={handleColFilterChange}
                      className="text-black dark:text-zinc-100 font-bold"
                    />
                  </TableHead>
                  <TableHead className="py-2 px-3 border-r border-border text-black dark:text-zinc-100 font-bold">
                    <ColumnFilterHeader
                      label="Branch & IFSC"
                      columnKey="branch"
                      options={Array.from(new Set(accountsWithLiveBalances.map(a => a.branch || a.ifsc).filter(Boolean)))}
                      state={colFilters}
                      onStateChange={handleColFilterChange}
                      className="text-black dark:text-zinc-100 font-bold"
                    />
                  </TableHead>
                  <TableHead className="py-2 px-3 border-r border-border text-right text-black dark:text-zinc-100 font-bold">
                    <div className="flex justify-end">
                      <ColumnFilterHeader
                        label="Opening Balance"
                        columnKey="opening_balance"
                        data={accountsWithLiveBalances}
                        state={colFilters}
                        onStateChange={handleColFilterChange}
                        className="text-black dark:text-zinc-100 font-bold"
                      />
                    </div>
                  </TableHead>
                  <TableHead className="py-2 px-3 border-r border-border text-right text-black dark:text-zinc-100 font-bold">
                    <div className="flex justify-end">
                      <ColumnFilterHeader
                        label="Live Balance"
                        columnKey="live_balance"
                        data={accountsWithLiveBalances}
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
                        options={["Active", "Inactive"]}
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
                    <TableCell colSpan={9} className="text-center py-8 text-muted-foreground text-xs">
                      Loading bank accounts...
                    </TableCell>
                  </TableRow>
                ) : paginatedAccounts.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={9} className="text-center py-10">
                      <div className="max-w-md mx-auto space-y-2.5">
                        <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center text-primary mx-auto">
                          <Landmark className="h-5 w-5" />
                        </div>
                        <h3 className="font-semibold text-sm text-foreground">No Bank Accounts Found</h3>
                        <p className="text-xs text-muted-foreground">
                          {searchTerm || statusFilter !== "all" 
                            ? "No bank accounts match your search filters." 
                            : "No bank accounts registered yet. Register your real company bank accounts (e.g. HDFC, SBI, ICICI) to start logging Bank Receipts and Payments."}
                        </p>
                        {!searchTerm && statusFilter === "all" && (
                          <Button size="sm" onClick={handleOpenAdd} className="gap-1.5 text-xs bg-primary text-primary-foreground font-semibold h-8">
                            <Plus className="h-3.5 w-3.5" /> Add Your First Bank Account
                          </Button>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ) : (
                  paginatedAccounts.map((account, index) => {
                    const isUnmasked = unmaskedIds.has(account.id);
                    return (
                      <TableRow key={account.id} className="hover:bg-muted/10 text-xs border-b border-border">
                        {/* S.No */}
                        <td className="py-2 px-2.5 text-center font-mono text-xs text-muted-foreground border-r border-border">
                          {startIndex + index + 1}
                        </td>

                        {/* Bank Name */}
                        <td className="py-2 px-3 font-semibold text-foreground border-r border-border">
                          <div className="flex items-center gap-2">
                            <div className="h-6 w-6 rounded-sm bg-primary/10 flex items-center justify-center text-primary shrink-0">
                              <Landmark className="h-3 w-3" />
                            </div>
                            <div>
                              <div>{account.bank_name}</div>
                              {account.remarks && (
                                <div className="text-[10px] text-muted-foreground font-normal truncate max-w-[160px]">
                                  {account.remarks}
                                </div>
                              )}
                            </div>
                          </div>
                        </td>

                        {/* Account Name & Type */}
                        <td className="py-2 px-3 border-r border-border">
                          <div className="font-medium text-foreground">{account.account_name}</div>
                          <span className="text-[10px] py-0 px-1.5 font-normal mt-0.5 border border-border bg-muted/30 rounded inline-block text-muted-foreground">
                            {account.account_type}
                          </span>
                          {account.ledger_code && (
                            <span
                              className="ml-1 text-[10px] py-0 px-1.5 font-mono mt-0.5 border border-sky-300/50 bg-sky-500/10 rounded inline-block text-sky-700 dark:text-sky-400"
                              title={`Chart of Accounts ledger: ${account.ledger_account_name || account.ledger_code}`}
                            >
                              Ledger {account.ledger_code}
                            </span>
                          )}
                        </td>

                        {/* Account Number */}
                        <td className="py-2 px-3 font-mono border-r border-border">
                          <div className="flex items-center gap-1.5">
                            <span>{isUnmasked ? account.account_number : maskAccountNumber(account.account_number)}</span>
                            <button
                              type="button"
                              onClick={() => toggleMask(account.id)}
                              className="text-muted-foreground hover:text-foreground transition-colors"
                              title={isUnmasked ? "Mask Account Number" : "Reveal Account Number"}
                            >
                              {isUnmasked ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                            </button>
                          </div>
                        </td>

                        {/* Branch & IFSC */}
                        <td className="py-2 px-3 border-r border-border">
                          <div className="text-foreground">{account.branch || "—"}</div>
                          <div className="text-[10px] font-mono text-muted-foreground">IFSC: {account.ifsc}</div>
                        </td>

                        {/* Opening Balance */}
                        <td className="py-2 px-3 text-right font-mono border-r border-border">
                          <div>₹{Number(account.opening_balance || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</div>
                          <div className="text-[10px] text-muted-foreground">As on {account.opening_balance_date || "—"}</div>
                        </td>

                        {/* Live Current Balance */}
                        <td className="py-2 px-3 text-right font-mono font-semibold border-r border-border">
                          <div className={Number(account.current_balance || 0) >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}>
                            ₹{Number(account.current_balance || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                          </div>
                          <div className="text-[10px] text-muted-foreground font-normal">
                            {account.posted_voucher_count} vouchers posted
                          </div>
                        </td>

                        {/* Status (Hover effect removed completely) */}
                        <td className="py-2 px-3 text-center border-r border-border">
                          <span
                            className={`inline-flex items-center justify-center rounded-md text-[10px] px-2 py-0.5 font-semibold select-none pointer-events-none transition-none shadow-none ${
                              account.status === "Active" 
                                ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400" 
                                : "bg-zinc-500/15 text-zinc-600 dark:text-zinc-400 font-normal"
                            }`}
                          >
                            {account.status}
                          </span>
                        </td>

                        {/* Actions */}
                        <td className="py-2 px-3 text-right">
                          <div className="flex items-center justify-end gap-1">
                            <Button 
                              variant="ghost" 
                              size="icon" 
                              title="Edit Bank Account" 
                              onClick={() => handleOpenEdit(account)} 
                              className="h-7 w-7 text-slate-500 hover:text-primary hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </Button>
                            <Button 
                              variant="ghost" 
                              size="icon" 
                              title="Delete Bank Account" 
                              onClick={() => handleDelete(account.id, account.account_name)} 
                              className="h-7 w-7 text-slate-400 hover:text-destructive hover:bg-destructive/10"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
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
                Showing {filteredAccounts.length === 0 ? 0 : startIndex + 1} to{" "}
                {Math.min(startIndex + rowsPerPage, filteredAccounts.length)} of {filteredAccounts.length} entries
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

      </div>

      {/* Add / Edit Bank Account Dialog */}
      <Dialog open={isFormOpen} onOpenChange={setIsFormOpen}>
        <DialogContent className="max-w-2xl bg-card border-border shadow-xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-bold text-foreground">
              <Landmark className="h-4 w-4 text-primary" />
              {editingId ? "Edit Bank Account" : "Add Company Bank Account"}
            </DialogTitle>
          </DialogHeader>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 py-2">
            
            {/* Bank Name Selector */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Bank Name *</Label>
              <Select value={bankName} onValueChange={setBankName}>
                <SelectTrigger className="h-9 text-xs bg-background">
                  <SelectValue placeholder="Select Bank" />
                </SelectTrigger>
                <SelectContent>
                  {STANDARD_BANKS.map((b) => (
                    <SelectItem key={b} value={b} className="text-xs">{b}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Account Type (Always Visible) */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Account Type *</Label>
              <Select value={accountType} onValueChange={(val) => setAccountType(val as BankAccountType)}>
                <SelectTrigger className="h-9 text-xs bg-background">
                  <SelectValue placeholder="Select Type" />
                </SelectTrigger>
                <SelectContent>
                  {ACCOUNT_TYPES.map((t) => (
                    <SelectItem key={t} value={t} className="text-xs">{t}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Custom Bank Name if "Other Bank" */}
            {bankName === "Other Bank" && (
              <div className="space-y-1.5 md:col-span-2">
                <Label className="text-xs font-semibold">Specify Bank Name *</Label>
                <Input
                  placeholder="e.g. Tamilnad Mercantile Bank"
                  value={customBankName}
                  onChange={(e) => setCustomBankName(e.target.value)}
                  className="h-9 text-xs bg-background"
                  autoFocus
                />
              </div>
            )}

            {/* Account Holder Name */}
            <div className="space-y-1.5 md:col-span-2">
              <Label className="text-xs font-semibold">Account Name / Holder Name *</Label>
              <Input
                placeholder="e.g. VME Precast Products Pvt Ltd"
                value={accountName}
                onChange={(e) => setAccountName(e.target.value)}
                className="h-9 text-xs bg-background"
              />
            </div>

            {/* Account Number */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Account Number *</Label>
              <Input
                placeholder="e.g. 50200012345678"
                value={accountNumber}
                onChange={(e) => setAccountNumber(e.target.value)}
                className="h-9 text-xs font-mono bg-background"
              />
            </div>

            {/* IFSC Code */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">IFSC Code *</Label>
              <Input
                placeholder="e.g. HDFC0001234"
                value={ifsc}
                onChange={(e) => setIfsc(e.target.value.toUpperCase())}
                className="h-9 text-xs font-mono uppercase bg-background"
              />
            </div>

            {/* Branch Name */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Branch Name</Label>
              <Input
                placeholder="e.g. Guindy Industrial Estate, Chennai"
                value={branch}
                onChange={(e) => setBranch(e.target.value)}
                className="h-9 text-xs bg-background"
              />
            </div>

            {/* Status */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Status *</Label>
              <Select value={status} onValueChange={(val: any) => setStatus(val)}>
                <SelectTrigger className="h-9 text-xs bg-background">
                  <SelectValue placeholder="Select Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Active" className="text-xs text-emerald-600 font-medium">Active (Available for Vouchers)</SelectItem>
                  <SelectItem value="Inactive" className="text-xs text-zinc-500 font-medium">Inactive (Hidden from Vouchers)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Opening Balance */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">
                Opening Balance (₹){accountType.includes("(OD)") || accountType.includes("(CC)") ? " – amount owed" : ""}
              </Label>
              <Input
                type="number"
                placeholder="0.00"
                value={openingBalance}
                onChange={(e) => setOpeningBalance(Number(e.target.value))}
                className="h-9 text-xs font-mono bg-background"
              />
            </div>

            {/* Opening Balance Date */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Opening Balance Date</Label>
              <Input
                type="date"
                value={openingBalanceDate}
                onChange={(e) => setOpeningBalanceDate(e.target.value)}
                className="h-9 text-xs bg-background"
              />
            </div>



            <div className="md:col-span-2 text-[11px] text-muted-foreground border border-sky-300/40 bg-sky-500/5 rounded-md px-3 py-2">
              Saving creates or updates this bank's ledger in Chart of Accounts
              ({accountType.includes("(OD)") || accountType.includes("(CC)")
                ? "Liability → Bank OD A/c"
                : "Asset → Bank Accounts"}). The opening balance is stored on that ledger, and every bank
              receipt, payment and contra entry is posted to it automatically.
            </div>

            {/* Remarks */}
            <div className="space-y-1.5 md:col-span-2">
              <Label className="text-xs font-semibold">Remarks / Purpose</Label>
              <Input
                placeholder="e.g. Primary operating account for client collections and vendor payouts"
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                className="h-9 text-xs bg-background"
              />
            </div>

          </div>

          <DialogFooter className="gap-2 pt-3 border-t border-border">
            <Button variant="outline" size="sm" onClick={() => setIsFormOpen(false)} className="h-9 text-xs">
              Cancel
            </Button>
            <Button size="sm" onClick={handleSave} className="gap-1.5 h-9 text-xs bg-primary text-primary-foreground font-semibold">
              {editingId ? "Update Bank Account" : "Save Bank Account"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

    </div>
  );
}
