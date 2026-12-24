import { Fragment, useEffect, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import type { DateRange } from "react-day-picker";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DateRangePicker } from "@/components/ui/date-range-picker";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Building2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Layers,
  Search,
  X,
} from "lucide-react";
import {
  type BankAccount,
  type BankVoucher,
  LOCAL_BANK_VOUCHERS_KEY,
  maskAccountNumber,
} from "@/lib/bank-voucher-types";

export const Route = createFileRoute("/accounts/bank-summary")({
  head: () => ({
    meta: [{ title: "Bank Summary · VME Precast ERP" }],
  }),
  component: BankSummaryPage,
});

type PaymentGroupKey = "Vendor" | "Labour / Subcontractor" | "Staff" | "Other Expenses";

const PAYMENT_GROUP_ORDER: PaymentGroupKey[] = [
  "Vendor",
  "Labour / Subcontractor",
  "Staff",
  "Other Expenses",
];

function classifyPaymentGroup(v: BankVoucher): PaymentGroupKey {
  const pType = String(v.party_type || "").toLowerCase();
  const cat = String(v.payment_category || "").toLowerCase();
  const sub = String(v.payment_sub_type || "").toLowerCase();
  const purpose = String(v.purpose || "").toLowerCase();

  if (pType === "subcontractor" || cat.includes("subcontractor") || cat.includes("labour")) {
    return "Labour / Subcontractor";
  }
  if (
    pType === "employee" ||
    cat.includes("staff") ||
    cat.includes("salary") ||
    cat.includes("payroll") ||
    cat.includes("imprest") ||
    sub.includes("imprest") ||
    purpose.includes("imprest")
  ) {
    return "Staff";
  }
  if (
    pType === "vendor" ||
    pType === "transporter" ||
    pType === "service vendor" ||
    cat.includes("vendor") ||
    cat.includes("material") ||
    cat.includes("purchase")
  ) {
    return "Vendor";
  }
  if (sub.includes("labour") || sub.includes("subcontractor")) {
    return "Labour / Subcontractor";
  }
  if (sub.includes("salary") || sub.includes("staff")) {
    return "Staff";
  }
  return "Other Expenses";
}

function fmtINR(val: number): string {
  return `₹${Number(val || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatDateDMY(val?: string): string {
  if (!val) return "—";
  const d = new Date(val);
  if (isNaN(d.getTime())) return val;
  return format(d, "dd-MMM-yyyy");
}

function getLatestDate(vouchers: BankVoucher[]): string {
  let latest = "";
  for (const v of vouchers) {
    if (v.transaction_date && v.transaction_date > latest) {
      latest = v.transaction_date;
    }
  }
  return latest;
}

function BankSummaryPage() {
  const [summaryType, setSummaryType] = useState<"receipt" | "payment">("receipt");
  const [bankFilter, setBankFilter] = useState<string>("all");
  const [dateRange, setDateRange] = useState<DateRange | undefined>(undefined);
  const [searchTerm, setSearchTerm] = useState<string>("");

  const [expandedClient, setExpandedClient] = useState<string | null>(null);
  const [expandedPayGroup, setExpandedPayGroup] = useState<string | null>(null);
  const [expandedPayee, setExpandedPayee] = useState<string | null>(null);

  const [pageSize, setPageSize] = useState<"15" | "30" | "50" | "all">("all");
  const [currentPage, setCurrentPage] = useState<number>(1);

  const { data: bankAccounts = [] } = useQuery<BankAccount[]>({
    queryKey: ["bank_accounts_master"],
    queryFn: async () => {
      try {
        const { data, error } = await (supabase as any)
          .from("bank_master")
          .select("*")
          .order("bank_name", { ascending: true });
        if (error) return [];
        return (data || []) as BankAccount[];
      } catch {
        return [];
      }
    },
  });

  const { data: allVouchers = [], isLoading } = useQuery<BankVoucher[]>({
    queryKey: ["bank_vouchers_all"],
    staleTime: 0,
    refetchOnMount: "always",
    queryFn: async () => {
      try {
        localStorage.removeItem(LOCAL_BANK_VOUCHERS_KEY);
      } catch {}
      try {
        const { data, error } = await (supabase as any)
          .from("bank_vouchers")
          .select("*")
          .order("transaction_date", { ascending: false });
        if (error) return [];
        return (data || []) as BankVoucher[];
      } catch {
        return [];
      }
    },
  });

  const fromDateStr = dateRange?.from ? format(dateRange.from, "yyyy-MM-dd") : "";
  const toDateStr = dateRange?.to ? format(dateRange.to, "yyyy-MM-dd") : fromDateStr;

  const filteredVouchers = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return allVouchers.filter((v) => {
      if (v.status !== "Reconciled") return false;
      if (bankFilter !== "all" && v.bank_account_id !== bankFilter) return false;
      if (fromDateStr && v.transaction_date < fromDateStr) return false;
      if (toDateStr && v.transaction_date > toDateStr) return false;
      if (q) {
        const haystack = [
          v.voucher_no,
          v.party_name,
          v.bank_name,
          v.payment_category,
          v.payment_sub_type,
          v.purpose,
          v.reference_no,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [allVouchers, bankFilter, fromDateStr, toDateStr, searchTerm]);

  const receiptVouchers = useMemo(
    () => (summaryType === "receipt" ? filteredVouchers.filter((v) => v.voucher_type === "RECEIPT") : []),
    [filteredVouchers, summaryType]
  );

  const paymentVouchers = useMemo(
    () => (summaryType === "payment" ? filteredVouchers.filter((v) => v.voucher_type === "PAYMENT") : []),
    [filteredVouchers, summaryType]
  );

  const totalReceiptAmount = useMemo(
    () => receiptVouchers.reduce((sum, v) => sum + (Number(v.amount) || 0), 0),
    [receiptVouchers]
  );

  const totalPaymentAmount = useMemo(
    () => paymentVouchers.reduce((sum, v) => sum + (Number(v.amount) || 0), 0),
    [paymentVouchers]
  );

  // Group Receipts by Client / Customer
  const receiptClientGroups = useMemo(() => {
    const map = new Map<string, { clientName: string; total: number; vouchers: BankVoucher[] }>();
    for (const v of receiptVouchers) {
      const name = String(v.party_name || "Unassigned Client").trim() || "Unassigned Client";
      const key = name.toLowerCase();
      const existing = map.get(key);
      if (existing) {
        existing.total += Number(v.amount) || 0;
        existing.vouchers.push(v);
      } else {
        map.set(key, { clientName: name, total: Number(v.amount) || 0, vouchers: [v] });
      }
    }
    return Array.from(map.values())
      .map((grp) => ({
        ...grp,
        lastDate: getLatestDate(grp.vouchers),
        modes: Array.from(new Set(grp.vouchers.map((v) => v.payment_mode).filter(Boolean))).join(", "),
      }))
      .sort((a, b) => b.total - a.total);
  }, [receiptVouchers]);

  // Group Payments by Category Group -> Payee -> Vouchers
  const paymentCategoryGroups = useMemo(() => {
    const groupMap = new Map<
      PaymentGroupKey,
      {
        group: PaymentGroupKey;
        total: number;
        voucherCount: number;
        lastDate: string;
        payeesMap: Map<string, { payeeName: string; total: number; vouchers: BankVoucher[] }>;
      }
    >();

    for (const g of PAYMENT_GROUP_ORDER) {
      groupMap.set(g, { group: g, total: 0, voucherCount: 0, lastDate: "", payeesMap: new Map() });
    }

    for (const v of paymentVouchers) {
      const grpKey = classifyPaymentGroup(v);
      const grp = groupMap.get(grpKey)!;
      const amt = Number(v.amount) || 0;
      grp.total += amt;
      grp.voucherCount += 1;
      if (v.transaction_date && v.transaction_date > grp.lastDate) {
        grp.lastDate = v.transaction_date;
      }

      const payeeName = String(v.party_name || "Unassigned Payee").trim() || "Unassigned Payee";
      const pKey = payeeName.toLowerCase();
      const existingPayee = grp.payeesMap.get(pKey);
      if (existingPayee) {
        existingPayee.total += amt;
        existingPayee.vouchers.push(v);
      } else {
        grp.payeesMap.set(pKey, { payeeName, total: amt, vouchers: [v] });
      }
    }

    return PAYMENT_GROUP_ORDER.map((g) => {
      const entry = groupMap.get(g)!;
      const payees = Array.from(entry.payeesMap.values())
        .map((p) => ({
          ...p,
          lastDate: getLatestDate(p.vouchers),
        }))
        .sort((a, b) => b.total - a.total);
      return {
        group: entry.group,
        total: entry.total,
        voucherCount: entry.voucherCount,
        lastDate: entry.lastDate,
        payees,
      };
    }).filter((g) => g.voucherCount > 0);
  }, [paymentVouchers]);

  // Reset pagination & expanded rows when filters or summary type change
  useEffect(() => {
    setCurrentPage(1);
    setExpandedClient(null);
    setExpandedPayGroup(null);
    setExpandedPayee(null);
  }, [summaryType, bankFilter, fromDateStr, toDateStr, searchTerm, pageSize]);

  const activeTotalRows = summaryType === "receipt" ? receiptClientGroups.length : paymentCategoryGroups.length;
  const rowsPerPage = pageSize === "all" ? (activeTotalRows || 1) : Number(pageSize);
  const totalPages = pageSize === "all" ? 1 : Math.max(1, Math.ceil(activeTotalRows / rowsPerPage));
  const startIndex = pageSize === "all" ? 0 : (currentPage - 1) * rowsPerPage;

  const paginatedReceiptGroups = useMemo(() => {
    if (pageSize === "all") return receiptClientGroups;
    return receiptClientGroups.slice(startIndex, startIndex + rowsPerPage);
  }, [receiptClientGroups, startIndex, rowsPerPage, pageSize]);

  const paginatedPaymentGroups = useMemo(() => {
    if (pageSize === "all") return paymentCategoryGroups;
    return paymentCategoryGroups.slice(startIndex, startIndex + rowsPerPage);
  }, [paymentCategoryGroups, startIndex, rowsPerPage, pageSize]);

  const toggleClient = (name: string) =>
    setExpandedClient((prev) => (prev === name ? null : name));

  const togglePayGroup = (group: string) => {
    setExpandedPayee(null);
    setExpandedPayGroup((prev) => (prev === group ? null : group));
  };

  const togglePayee = (key: string) =>
    setExpandedPayee((prev) => (prev === key ? null : key));

  return (
    <div className="p-2.5 sm:p-3 space-y-2.5">
      {/* Compact Single-Select & Filter Bar */}
      <Card className="border-border shadow-none">
        <CardContent className="p-2.5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {/* Single-Select Summary Switch */}
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mr-0.5">
                Include Summary:
              </span>
              <button
                type="button"
                onClick={() => setSummaryType("receipt")}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md border text-xs font-semibold transition-colors cursor-pointer ${
                  summaryType === "receipt"
                    ? "border-emerald-600 bg-emerald-600 text-white shadow-xs"
                    : "border-border bg-background text-muted-foreground hover:text-foreground"
                }`}
              >
                <ArrowDownLeft className="h-3.5 w-3.5" />
                Bank Receipt
              </button>

              <button
                type="button"
                onClick={() => setSummaryType("payment")}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md border text-xs font-semibold transition-colors cursor-pointer ${
                  summaryType === "payment"
                    ? "border-rose-600 bg-rose-600 text-white shadow-xs"
                    : "border-border bg-background text-muted-foreground hover:text-foreground"
                }`}
              >
                <ArrowUpRight className="h-3.5 w-3.5" />
                Bank Payment
              </button>
            </div>

            {/* Active Reconciled Total Chip */}
            <div className="flex items-center gap-2 text-xs">
              {summaryType === "receipt" ? (
                <div className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-emerald-500/10 border border-emerald-500/30">
                  <span className="text-muted-foreground">Reconciled Receipts ({receiptVouchers.length}):</span>
                  <span className="font-mono font-bold text-emerald-600">{fmtINR(totalReceiptAmount)}</span>
                </div>
              ) : (
                <div className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-rose-500/10 border border-rose-500/30">
                  <span className="text-muted-foreground">Reconciled Payments ({paymentVouchers.length}):</span>
                  <span className="font-mono font-bold text-rose-600">{fmtINR(totalPaymentAmount)}</span>
                </div>
              )}
            </div>
          </div>

          {/* Inline Filters */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-border/60">
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-2.5" />
              <Input
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search client, payee, voucher..."
                className="h-8 pl-8 text-xs"
              />
            </div>

            <Select value={bankFilter} onValueChange={setBankFilter}>
              <SelectTrigger className="h-8 text-xs">
                <SelectValue placeholder="All Bank Accounts" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all" className="text-xs">All Bank Accounts</SelectItem>
                {bankAccounts.map((b) => (
                  <SelectItem key={b.id} value={b.id} className="text-xs">
                    {b.bank_name} ({maskAccountNumber(b.account_number)})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <div className="flex items-center gap-1">
              <DateRangePicker
                date={dateRange}
                setDate={setDateRange}
                placeholder="Pick date range"
                className="flex-1"
              />
              {dateRange?.from && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => setDateRange(undefined)}
                  className="h-8 w-8 shrink-0"
                  title="Clear date range"
                >
                  <X className="h-3.5 w-3.5" />
                </Button>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* BANK RECEIPT SUMMARY (GROUPED BY CLIENT) */}
      {summaryType === "receipt" ? (
        <Card className="border-border overflow-hidden shadow-none">
          <CardHeader className="px-3 py-2 bg-emerald-500/10 border-b border-border flex flex-row items-center justify-between space-y-0">
            <div className="flex items-center gap-2">
              <ArrowDownLeft className="h-4 w-4 text-emerald-600" />
              <CardTitle className="text-xs font-bold uppercase tracking-wide">
                Bank Receipt Summary — Client Wise ({receiptClientGroups.length})
              </CardTitle>
            </div>
            <Badge variant="outline" className="font-mono text-[11px] bg-background">
              {fmtINR(totalReceiptAmount)}
            </Badge>
          </CardHeader>

          <CardContent className="p-0">
            {isLoading ? (
              <div className="p-4 text-center text-xs text-muted-foreground">Loading receipts...</div>
            ) : receiptClientGroups.length === 0 ? (
              <div className="p-4 text-center text-xs text-muted-foreground">No reconciled bank receipts match the selected filters.</div>
            ) : (
              <Table className="text-xs table-fixed w-full">
                <TableHeader className="bg-muted/50">
                  <TableRow className="h-8 text-[11px]">
                    <TableHead className="py-1.5 px-3 text-center font-semibold w-14">S.No</TableHead>
                    <TableHead className="py-1.5 px-3 text-left font-semibold">Client / Customer</TableHead>
                    <TableHead className="py-1.5 px-3 text-center font-semibold w-32">Last Receipt</TableHead>
                    <TableHead className="py-1.5 px-3 text-left font-semibold w-44">Payment Modes</TableHead>
                    <TableHead className="py-1.5 px-3 text-center font-semibold w-20">Count</TableHead>
                    <TableHead className="py-1.5 px-3 text-right font-semibold w-36">Total Received</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {paginatedReceiptGroups.map((grp, idx) => {
                    const isOpen = expandedClient === grp.clientName;
                    return (
                      <Fragment key={grp.clientName}>
                        <TableRow
                          onClick={() => toggleClient(grp.clientName)}
                          className="h-9 cursor-pointer hover:bg-muted/40"
                        >
                          <TableCell className="py-1.5 px-3 text-center font-mono text-muted-foreground">
                            {startIndex + idx + 1}
                          </TableCell>
                          <TableCell className="py-1.5 px-3 font-semibold">
                            <div className="flex items-center gap-1.5">
                              {isOpen ? (
                                <ChevronDown className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                              ) : (
                                <ChevronRight className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                              )}
                              <Building2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                              <span className="truncate">{grp.clientName}</span>
                            </div>
                          </TableCell>
                          <TableCell className="py-1.5 px-3 text-center whitespace-nowrap text-muted-foreground">
                            {formatDateDMY(grp.lastDate)}
                          </TableCell>
                          <TableCell className="py-1.5 px-3 text-left text-muted-foreground truncate">
                            {grp.modes || "—"}
                          </TableCell>
                          <TableCell className="py-1.5 px-3 text-center font-mono">{grp.vouchers.length}</TableCell>
                          <TableCell className="py-1.5 px-3 text-right font-mono font-bold text-emerald-600">
                            {fmtINR(grp.total)}
                          </TableCell>
                        </TableRow>

                        {isOpen && (
                          <TableRow className="bg-muted/20 hover:bg-muted/20">
                            <TableCell colSpan={6} className="p-0">
                              <div className="pl-10 pr-2 py-1.5 border-t border-border/60">
                                <Table className="text-[11px]">
                                  <TableHeader>
                                    <TableRow className="h-6 text-[10px] text-muted-foreground border-b border-border/60">
                                      <TableHead className="py-0.5 px-2 w-10 text-center">S.No</TableHead>
                                      <TableHead className="py-0.5 px-2">Date</TableHead>
                                      <TableHead className="py-0.5 px-2">Voucher No</TableHead>
                                      <TableHead className="py-0.5 px-2">Bank / Mode</TableHead>
                                      <TableHead className="py-0.5 px-2">Status</TableHead>
                                      <TableHead className="py-0.5 px-2 text-right">Amount</TableHead>
                                    </TableRow>
                                  </TableHeader>
                                  <TableBody>
                                    {grp.vouchers.map((v, vIdx) => (
                                      <TableRow key={v.id} className="h-6 border-b last:border-b-0 border-border/40">
                                        <TableCell className="py-0.5 px-2 text-center font-mono text-muted-foreground">{vIdx + 1}</TableCell>
                                        <TableCell className="py-0.5 px-2 whitespace-nowrap">{formatDateDMY(v.transaction_date)}</TableCell>
                                        <TableCell className="py-0.5 px-2 font-mono font-semibold text-primary whitespace-nowrap">{v.voucher_no}</TableCell>
                                        <TableCell className="py-0.5 px-2 truncate max-w-[220px]" title={`${v.bank_name} • ${v.payment_mode}`}>
                                          {v.bank_name} · {v.payment_mode}
                                        </TableCell>
                                        <TableCell className="py-0.5 px-2">{v.status}</TableCell>
                                        <TableCell className="py-0.5 px-2 text-right font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                                          {fmtINR(v.amount)}
                                        </TableCell>
                                      </TableRow>
                                    ))}
                                  </TableBody>
                                </Table>
                              </div>
                            </TableCell>
                          </TableRow>
                        )}
                      </Fragment>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      ) : (
        /* BANK PAYMENT SUMMARY (GROUPED BY VENDOR, LABOUR, STAFF, OTHER) */
        <Card className="border-border overflow-hidden shadow-none">
          <CardHeader className="px-3 py-2 bg-rose-500/10 border-b border-border flex flex-row items-center justify-between space-y-0">
            <div className="flex items-center gap-2">
              <ArrowUpRight className="h-4 w-4 text-rose-600" />
              <CardTitle className="text-xs font-bold uppercase tracking-wide">
                Bank Payment Summary — Group Wise ({paymentCategoryGroups.length})
              </CardTitle>
            </div>
            <Badge variant="outline" className="font-mono text-[11px] bg-background">
              {fmtINR(totalPaymentAmount)}
            </Badge>
          </CardHeader>

          <CardContent className="p-0">
            {isLoading ? (
              <div className="p-4 text-center text-xs text-muted-foreground">Loading payments...</div>
            ) : paymentCategoryGroups.length === 0 ? (
              <div className="p-4 text-center text-xs text-muted-foreground">No reconciled bank payments match the selected filters.</div>
            ) : (
              <Table className="text-xs table-fixed w-full">
                <TableHeader className="bg-muted/50">
                  <TableRow className="h-8 text-[11px]">
                    <TableHead className="py-1.5 px-3 text-center font-semibold w-14">S.No</TableHead>
                    <TableHead className="py-1.5 px-3 text-left font-semibold">Payment Group / Payee</TableHead>
                    <TableHead className="py-1.5 px-3 text-center font-semibold w-24">Payees</TableHead>
                    <TableHead className="py-1.5 px-3 text-center font-semibold w-32">Last Payment</TableHead>
                    <TableHead className="py-1.5 px-3 text-center font-semibold w-20">Count</TableHead>
                    <TableHead className="py-1.5 px-3 text-right font-semibold w-36">Total Paid</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {paginatedPaymentGroups.map((grp, idx) => {
                    const isGroupOpen = expandedPayGroup === grp.group;
                    return (
                      <Fragment key={grp.group}>
                        <TableRow
                          onClick={() => togglePayGroup(grp.group)}
                          className="h-9 cursor-pointer bg-muted/30 hover:bg-muted/50 font-semibold"
                        >
                          <TableCell className="py-1.5 px-3 text-center font-mono text-muted-foreground">
                            {startIndex + idx + 1}
                          </TableCell>
                          <TableCell className="py-1.5 px-3">
                            <div className="flex items-center gap-1.5">
                              {isGroupOpen ? (
                                <ChevronDown className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                              ) : (
                                <ChevronRight className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                              )}
                              <Layers className="h-3.5 w-3.5 text-rose-600 shrink-0" />
                              <span>{grp.group}</span>
                            </div>
                          </TableCell>
                          <TableCell className="py-1.5 px-3 text-center font-mono text-muted-foreground">
                            {grp.payees.length}
                          </TableCell>
                          <TableCell className="py-1.5 px-3 text-center whitespace-nowrap font-normal text-muted-foreground">
                            {formatDateDMY(grp.lastDate)}
                          </TableCell>
                          <TableCell className="py-1.5 px-3 text-center font-mono">{grp.voucherCount}</TableCell>
                          <TableCell className="py-1.5 px-3 text-right font-mono font-bold text-rose-600">
                            {fmtINR(grp.total)}
                          </TableCell>
                        </TableRow>

                        {isGroupOpen &&
                          grp.payees.map((payee, pIdx) => {
                            const pKey = `${grp.group}::${payee.payeeName}`;
                            const isPayeeOpen = expandedPayee === pKey;
                            return (
                              <Fragment key={pKey}>
                                <TableRow
                                  onClick={() => togglePayee(pKey)}
                                  className="h-8 cursor-pointer hover:bg-muted/30"
                                >
                                  <TableCell className="py-1.5 px-3 text-center font-mono text-[11px] text-muted-foreground">
                                    {pIdx + 1}
                                  </TableCell>
                                  <TableCell className="py-1.5 pl-7 pr-3">
                                    <div className="flex items-center gap-1.5">
                                      {isPayeeOpen ? (
                                        <ChevronDown className="h-3 w-3 text-muted-foreground shrink-0" />
                                      ) : (
                                        <ChevronRight className="h-3 w-3 text-muted-foreground shrink-0" />
                                      )}
                                      <span className="truncate font-medium">{payee.payeeName}</span>
                                    </div>
                                  </TableCell>
                                  <TableCell className="py-1.5 px-3 text-center text-muted-foreground">—</TableCell>
                                  <TableCell className="py-1.5 px-3 text-center whitespace-nowrap text-muted-foreground">
                                    {formatDateDMY(payee.lastDate)}
                                  </TableCell>
                                  <TableCell className="py-1.5 px-3 text-center font-mono text-muted-foreground">
                                    {payee.vouchers.length}
                                  </TableCell>
                                  <TableCell className="py-1.5 px-3 text-right font-mono font-semibold text-foreground">
                                    {fmtINR(payee.total)}
                                  </TableCell>
                                </TableRow>

                                {isPayeeOpen && (
                                  <TableRow className="bg-muted/15 hover:bg-muted/15">
                                    <TableCell colSpan={6} className="p-0">
                                      <div className="pl-10 pr-2 py-1 border-t border-border/50">
                                        <Table className="text-[11px]">
                                          <TableHeader>
                                            <TableRow className="h-6 text-[10px] text-muted-foreground border-b border-border/60">
                                              <TableHead className="py-0.5 px-2 w-10 text-center">S.No</TableHead>
                                              <TableHead className="py-0.5 px-2">Date</TableHead>
                                              <TableHead className="py-0.5 px-2">Voucher No</TableHead>
                                              <TableHead className="py-0.5 px-2">Category / Sub-Type</TableHead>
                                              <TableHead className="py-0.5 px-2">Status</TableHead>
                                              <TableHead className="py-0.5 px-2 text-right">Amount</TableHead>
                                            </TableRow>
                                          </TableHeader>
                                          <TableBody>
                                            {payee.vouchers.map((v, vIdx) => (
                                              <TableRow key={v.id} className="h-6 border-b last:border-b-0 border-border/40">
                                                <TableCell className="py-0.5 px-2 text-center font-mono text-muted-foreground">{vIdx + 1}</TableCell>
                                                <TableCell className="py-0.5 px-2 whitespace-nowrap">{formatDateDMY(v.transaction_date)}</TableCell>
                                                <TableCell className="py-0.5 px-2 font-mono font-semibold text-primary whitespace-nowrap">{v.voucher_no}</TableCell>
                                                <TableCell className="py-0.5 px-2 truncate max-w-[220px]" title={`${v.payment_category || ""} ${v.payment_sub_type || ""}`}>
                                                  {[v.payment_category, v.payment_sub_type].filter(Boolean).join(" · ") || v.purpose || "—"}
                                                </TableCell>
                                                <TableCell className="py-0.5 px-2">{v.status}</TableCell>
                                                <TableCell className="py-0.5 px-2 text-right font-mono font-semibold text-rose-600">
                                                  {fmtINR(v.amount)}
                                                </TableCell>
                                              </TableRow>
                                            ))}
                                          </TableBody>
                                        </Table>
                                      </div>
                                    </TableCell>
                                  </TableRow>
                                )}
                              </Fragment>
                            );
                          })}
                      </Fragment>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      )}

      {/* Compact Pagination Footer */}
      {!isLoading && activeTotalRows > 0 && (
        <div style={{ display: "none" }} className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-muted-foreground">
          <div className="flex items-center gap-2">
            <span>Rows per page:</span>
            <Select value={pageSize} onValueChange={(v) => setPageSize(v as "15" | "30" | "50" | "all")}>
              <SelectTrigger className="h-7 w-20 text-xs bg-background">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="15" className="text-xs">15</SelectItem>
                <SelectItem value="30" className="text-xs">30</SelectItem>
                <SelectItem value="50" className="text-xs">50</SelectItem>
                <SelectItem value="all" className="text-xs">All</SelectItem>
              </SelectContent>
            </Select>
            <span>
              Showing {startIndex + 1} to {Math.min(startIndex + rowsPerPage, activeTotalRows)} of {activeTotalRows} entries
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 px-2 text-xs"
              disabled={currentPage <= 1}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
            >
              <ChevronLeft className="h-3.5 w-3.5 mr-0.5" /> Previous
            </Button>
            <span className="px-2 font-mono text-[11px] text-foreground">
              Page {currentPage} of {totalPages}
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 px-2 text-xs"
              disabled={currentPage >= totalPages}
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
            >
              Next <ChevronRight className="h-3.5 w-3.5 ml-0.5" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
