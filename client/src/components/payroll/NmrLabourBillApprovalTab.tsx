import React, { useState, useMemo, useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { format, startOfDay, endOfDay } from "date-fns";
import { DateRange } from "react-day-picker";
import { DateRangePicker } from "@/components/ui/date-range-picker";
import {
  FileText, CheckCircle2, XCircle, Clock, Search, RefreshCw, Eye, Download,
  Filter, AlertCircle, ShieldCheck, DollarSign, Building2, UserCheck, Lock,
  HardHat, Users, Trash2, Plus, FileSpreadsheet
} from "lucide-react";
import { MultiDeptLabourBillCreator } from "./MultiDeptLabourBillCreator";
import { NmrLabourBillExcelModal } from "@/components/nmr-labour-bill-excel-modal";
import { NmrLabourReportView } from "./NmrLabourBillingReports";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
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
import { Textarea } from "@/components/ui/textarea";
import {
  type NmrLabourBill,
  getNmrLabourBills,
  approveNmrBillByHR,
  approveNmrBillByAccounts,
  rejectNmrBill,
  deleteNmrLabourBill,
} from "@/lib/nmr-billing";
import { supabase } from "@/integrations/supabase/client";
import { BillingDocumentForm } from "@/components/billing-document-form";
import { cn } from "@/lib/utils";
import {
  ColumnFilterHeader,
  applyColumnFilters,
  emptyColumnFilterState,
  type ColumnFilterState,
} from "@/components/ui/column-filter";

interface NmrLabourBillApprovalTabProps {
  module: "HR" | "Accounts";
  userRole?: string;
  scope?: "factory" | "site";
}

const isSiteNmrBill = (b: Partial<NmrLabourBill> | any): boolean => {
  const dept = String(b?.department || "").trim().toLowerCase();
  if (dept === "kpr") return true;
  if (b?.working_location) return true;
  if (Array.isArray(b?.items) && b.items.some((it: any) => Boolean(it?.working_location))) return true;
  return false;
};

const getBillWorkingLocation = (b: Partial<NmrLabourBill> | any): string => {
  if (b?.working_location) return String(b.working_location);
  if (Array.isArray(b?.items)) {
    const found = b.items.find((it: any) => Boolean(it?.working_location));
    if (found?.working_location) return String(found.working_location);
  }
  return String(b?.department || "").trim().toLowerCase() === "kpr" ? "KPR" : "Factory";
};

export function NmrLabourBillApprovalTab({ module, userRole = "Admin", scope = "factory" }: NmrLabourBillApprovalTabProps) {
  const queryClient = useQueryClient();
  const [bills, setBills] = useState<NmrLabourBill[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedBill, setSelectedBill] = useState<NmrLabourBill | null>(null);
  const [excelViewBill, setExcelViewBill] = useState<NmrLabourBill | null>(null);
  const [viewMode, setViewMode] = useState<"list" | "create" | "report">("list");

  // Filters
  const [searchTerm, setSearchTerm] = useState("");
  const [dateRange, setDateRange] = useState<DateRange | undefined>(undefined);
  const [colState, setColState] = useState<ColumnFilterState>(emptyColumnFilterState);

  // Rejection Dialog State
  const [rejectModalOpen, setRejectModalOpen] = useState(false);
  const [rejectingBill, setRejectingBill] = useState<NmrLabourBill | null>(null);
  const [rejectionReason, setRejectionReason] = useState("");
  const [isProcessing, setIsProcessing] = useState(false);

  // Load bills
  const loadBills = async () => {
    setIsLoading(true);
    try {
      const data = await getNmrLabourBills();
      const nmrOnly = (data || []).filter(
        (b) =>
          b.department !== "Labour Billing Rate" &&
          !(b.bill_no && b.bill_no.startsWith("VME/RATE/")) &&
          (scope === "site" ? isSiteNmrBill(b) : !isSiteNmrBill(b))
      );
      setBills(nmrOnly);
    } catch (e) {
      toast.error("Failed to load labour bills");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadBills();

    // Real-time channel: Automatically updates bills and statuses live across all users without refreshing!
    const handleApprovalRealtime = (payload: any) => {
      const raw = (payload.new || payload.old) as any;
      if (raw?.department === "Labour Billing Rate" || (raw?.bill_no && String(raw.bill_no).startsWith("VME/RATE/"))) {
        return;
      }

      if (payload.eventType === "INSERT") {
        const raw = payload.new as any;
        const parsed: NmrLabourBill = {
          ...raw,
          items: typeof raw.items === "string" ? JSON.parse(raw.items) : (Array.isArray(raw.items) ? raw.items : []),
          other_deductions: typeof raw.other_deductions === "string" ? JSON.parse(raw.other_deductions) : (Array.isArray(raw.other_deductions) ? raw.other_deductions : []),
        };
        setBills((prev) => [parsed, ...prev.filter((b) => b.id !== parsed.id)]);
      } else if (payload.eventType === "UPDATE") {
        const raw = payload.new as any;
        const parsed: NmrLabourBill = {
          ...raw,
          items: typeof raw.items === "string" ? JSON.parse(raw.items) : (Array.isArray(raw.items) ? raw.items : []),
          other_deductions: typeof raw.other_deductions === "string" ? JSON.parse(raw.other_deductions) : (Array.isArray(raw.other_deductions) ? raw.other_deductions : []),
        };
        setBills((prev) => prev.map((b) => (b.id === parsed.id ? parsed : b)));
        setSelectedBill((curr) => (curr?.id === parsed.id ? parsed : curr));
      } else if (payload.eventType === "DELETE") {
        const raw = payload.old as any;
        if (raw?.id) {
          setBills((prev) => prev.filter((b) => b.id !== raw.id));
          setSelectedBill((curr) => (curr?.id === raw.id ? null : curr));
        }
      }
    };

    const channel = supabase
      .channel("public:labour_bills_overall_approval_realtime")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "labour_bills_overall" },
        handleApprovalRealtime
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "nmr_labour_bills" },
        handleApprovalRealtime
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  const parseBillDate = (dateStr?: string | null): Date | null => {
    if (!dateStr || dateStr === "—") return null;
    const trimmed = dateStr.trim();
    const parsed = new Date(trimmed);
    if (!isNaN(parsed.getTime())) return parsed;

    const parts = trimmed.split(/[-/]/);
    if (parts.length === 3) {
      const p0 = parseInt(parts[0], 10);
      const p1 = parseInt(parts[1], 10);
      const p2 = parseInt(parts[2], 10);
      if (parts[2].length === 4) {
        const d = new Date(p2, p1 - 1, p0);
        if (!isNaN(d.getTime())) return d;
      }
      if (parts[0].length === 4) {
        const d = new Date(p0, p1 - 1, p2);
        if (!isNaN(d.getTime())) return d;
      }
    }
    return null;
  };

  const billAccessor = (b: NmrLabourBill, key: string): string => {
    if (key === "period") {
      return `${b.billing_period_start} to ${b.billing_period_end}`;
    }
    if (key === "working_location") {
      return getBillWorkingLocation(b);
    }
    if (key === "work_order_no") {
      return b.work_order_no || "—";
    }
    const val = (b as any)[key];
    if (val === null || val === undefined) return "";
    return String(val);
  };

  // Filtered bills
  const filteredBills = useMemo(() => {
    let list = bills.filter(
      (b) =>
        b.department !== "Labour Billing Rate" &&
        !(b.bill_no && b.bill_no.startsWith("VME/RATE/")) &&
        (scope === "site" ? isSiteNmrBill(b) : !isSiteNmrBill(b))
    );

    if (searchTerm.trim()) {
      const term = searchTerm.toLowerCase().trim();
      list = list.filter(
        (b) =>
          b.bill_no.toLowerCase().includes(term) ||
          b.subcontractor_name.toLowerCase().includes(term) ||
          b.department.toLowerCase().includes(term) ||
          (b.work_order_no && b.work_order_no.toLowerCase().includes(term))
      );
    }

    if (dateRange?.from) {
      const from = startOfDay(dateRange.from);
      const to = dateRange.to ? endOfDay(dateRange.to) : endOfDay(dateRange.from);

      list = list.filter((b) => {
        const billDate = parseBillDate(b.bill_date);
        const periodStart = parseBillDate(b.billing_period_start);
        const periodEnd = parseBillDate(b.billing_period_end);
        const createdAt = b.created_at ? new Date(b.created_at) : null;

        const isBillDateMatch = Boolean(billDate && billDate >= from && billDate <= to);
        const isPeriodOverlap = Boolean(
          periodStart && periodEnd
            ? periodStart <= to && periodEnd >= from
            : (periodStart && periodStart >= from && periodStart <= to) ||
              (periodEnd && periodEnd >= from && periodEnd <= to)
        );
        const isCreatedMatch = Boolean(createdAt && !isNaN(createdAt.getTime()) && createdAt >= from && createdAt <= to);

        return isBillDateMatch || isPeriodOverlap || isCreatedMatch;
      });
    }

    return applyColumnFilters(list, colState, billAccessor);
  }, [bills, searchTerm, dateRange, colState, scope]);

  const hasActiveFilters = Boolean(
    searchTerm.trim() ||
    dateRange?.from ||
    colState.sortKey ||
    Object.values(colState.selected).some((vals) => vals && vals.length > 0)
  );

  // Statistics
  const stats = useMemo(() => {
    const list = bills.filter(
      (b) =>
        b.department !== "Labour Billing Rate" &&
        !(b.bill_no && b.bill_no.startsWith("VME/RATE/")) &&
        (scope === "site" ? isSiteNmrBill(b) : !isSiteNmrBill(b))
    );
    const total = list.length;
    const pendingHR = list.filter((b) => b.status === "Pending HR Approval").length;
    const pendingAccounts = list.filter((b) => b.status === "Pending Accounts Approval").length;
    const approved = list.filter((b) => b.status === "Approved" || b.status === "Paid").length;
    const rejected = list.filter((b) => b.status === "Rejected").length;
    const totalValue = list.reduce((acc, b) => acc + (b.grand_total || 0), 0);

    return { total, pendingHR, pendingAccounts, approved, rejected, totalValue };
  }, [bills]);

  // Handle HR Approval
  const handleHRApprove = async (bill: NmrLabourBill) => {
    setIsProcessing(true);
    try {
      const updated = await approveNmrBillByHR(bill.id, `${userRole} (HR)`);
      if (updated) {
        setBills((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
        if (selectedBill?.id === updated.id) setSelectedBill(updated);
      }
      toast.success(`Labour Bill ${bill.bill_no} approved by HR! Sent to Accounts for final verification.`);
    } catch (e: any) {
      toast.error(e.message || "Failed to approve bill");
    } finally {
      setIsProcessing(false);
    }
  };

  // Handle Accounts Approval
  const handleAccountsApprove = async (bill: NmrLabourBill) => {
    setIsProcessing(true);
    try {
      const updated = await approveNmrBillByAccounts(bill.id, `${userRole} (Accounts)`);
      if (updated) {
        setBills((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
        if (selectedBill?.id === updated.id) setSelectedBill(updated);
      }
      toast.success(`Labour Bill ${bill.bill_no} approved by Accounts! Finalized for payment.`);
    } catch (e: any) {
      toast.error(e.message || "Failed to finalize bill");
    } finally {
      setIsProcessing(false);
    }
  };

  // Handle Rejection
  const handleConfirmReject = async () => {
    if (!rejectingBill) return;
    if (!rejectionReason.trim()) {
      toast.error("Please provide a reason for rejection");
      return;
    }

    setIsProcessing(true);
    try {
      const updated = await rejectNmrBill(rejectingBill.id, rejectionReason.trim(), `${userRole} (${module})`);
      if (updated) {
        setBills((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
        if (selectedBill?.id === updated.id) setSelectedBill(updated);
      }
      toast.error(`Labour Bill ${rejectingBill.bill_no} rejected.`);
      setRejectModalOpen(false);
      setRejectingBill(null);
      setRejectionReason("");
    } catch (e: any) {
      toast.error(e.message || "Failed to reject bill");
    } finally {
      setIsProcessing(false);
    }
  };

  // Handle Row Delete
  const handleDeleteBill = async (billId: string, billNo: string) => {
    if (!window.confirm(`Are you sure you want to delete Labour Bill ${billNo}?`)) return;
    try {
      setBills((prev) => prev.filter((b) => b.id !== billId));
      if (selectedBill?.id === billId) setSelectedBill(null);
      await deleteNmrLabourBill(billId);
      toast.success(`Labour Bill ${billNo} deleted.`);
    } catch (e: any) {
      toast.error(e.message || "Failed to delete bill");
      await loadBills();
    }
  };

  if (viewMode === "report") {
    return (
      <NmrLabourReportView
        bills={bills}
        initialStart={dateRange?.from ? format(dateRange.from, "yyyy-MM-dd") : ""}
        initialEnd={dateRange?.to ? format(dateRange.to, "yyyy-MM-dd") : ""}
        onBack={() => setViewMode("list")}
      />
    );
  }

  if (viewMode === "create") {
    return (
      <MultiDeptLabourBillCreator
        existingBills={bills}
        userRole={userRole}
        scope={scope}
        onBack={() => setViewMode("list")}
        onGenerated={(created) => {
          setBills((prev) => [...created, ...prev.filter((b) => !created.some((c) => c.id === b.id))]);
          setViewMode("list");
        }}
      />
    );
  }

  if (selectedBill) {
    return (
      <div className="space-y-4">
        <div className="p-3 bg-muted/40 border border-border rounded-lg flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="bg-primary/10 text-primary border-primary/20 text-xs font-mono">
              {module === "Accounts" ? "Accounts Document Viewer" : `${module} Document Editor & Verification`}
            </Badge>
            <span className="text-xs text-muted-foreground">
              {module === "Accounts"
                ? <>Reviewing Bill <b>{selectedBill.bill_no}</b> in View-Only mode.</>
                : <>Reviewing Bill <b>{selectedBill.bill_no}</b>. All details, line items, and amounts are fully editable.</>}
            </span>
          </div>
          <div className="flex items-center gap-2">
            {module === "HR" && selectedBill.status === "Pending HR Approval" && (
              <Button
                size="sm"
                onClick={() => handleHRApprove(selectedBill)}
                disabled={isProcessing}
                className="bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5 text-xs font-semibold"
              >
                <CheckCircle2 className="w-3.5 h-3.5" /> Approve Bill (HR)
              </Button>
            )}
            {module === "Accounts" && selectedBill.status === "Pending Accounts Approval" && (
              <Button
                size="sm"
                onClick={() => handleAccountsApprove(selectedBill)}
                disabled={isProcessing}
                className="bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5 text-xs font-semibold"
              >
                <ShieldCheck className="w-3.5 h-3.5" /> Approve & Finalize (Accounts)
              </Button>
            )}
          </div>
        </div>

        <BillingDocumentForm
          bill={selectedBill}
          readOnly={module === "Accounts"}
          onBack={() => {
            setSelectedBill(null);
            loadBills();
          }}
          onSave={(saved) => {
            setSelectedBill(saved);
            loadBills();
          }}
        />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Stat Cards */}
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            <Card className="p-3.5 bg-card border-border flex items-center justify-between">
              <div>
                <p className="text-[11px] text-muted-foreground font-medium uppercase">Total Bills</p>
                <p className="text-xl font-bold text-foreground font-mono">{stats.total}</p>
              </div>
              <FileText className="w-5 h-5 text-muted-foreground/60" />
            </Card>

        <Card className={cn(
          "p-3.5 border flex items-center justify-between transition-colors",
          module === "HR" ? "bg-amber-500/5 border-amber-500/30" : "bg-card border-border"
        )}>
          <div>
            <p className="text-[11px] text-amber-600 font-semibold uppercase">Pending HR</p>
            <p className="text-xl font-bold text-amber-600 font-mono">{stats.pendingHR}</p>
          </div>
          <Clock className="w-5 h-5 text-amber-600" />
        </Card>

        <Card className={cn(
          "p-3.5 border flex items-center justify-between transition-colors",
          module === "Accounts" ? "bg-blue-500/5 border-blue-500/30" : "bg-card border-border"
        )}>
          <div>
            <p className="text-[11px] text-blue-600 font-semibold uppercase">Pending Accounts</p>
            <p className="text-xl font-bold text-blue-600 font-mono">{stats.pendingAccounts}</p>
          </div>
          <ShieldCheck className="w-5 h-5 text-blue-600" />
        </Card>

        <Card className="p-3.5 bg-card border-border flex items-center justify-between">
          <div>
            <p className="text-[11px] text-emerald-600 font-semibold uppercase">Approved</p>
            <p className="text-xl font-bold text-emerald-600 font-mono">{stats.approved}</p>
          </div>
          <CheckCircle2 className="w-5 h-5 text-emerald-600" />
        </Card>

        <Card className="p-3.5 bg-card border-border flex items-center justify-between">
          <div>
            <p className="text-[11px] text-muted-foreground font-medium uppercase">Total Value</p>
            <p className="text-xl font-bold text-foreground font-mono">
              ₹ {stats.totalValue.toLocaleString("en-IN")}
            </p>
          </div>
          <DollarSign className="w-5 h-5 text-emerald-600" />
        </Card>
      </div>

      {/* Filters and Search Bar */}
      <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-72 sm:w-80">
            <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              placeholder="Search Bill No, Contractor, Department, WO..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-8 h-9 text-xs"
            />
          </div>

          <div className="flex items-center gap-1">
            <DateRangePicker
              date={dateRange}
              setDate={setDateRange}
              className="w-48 sm:w-60"
              placeholder="Filter by date range..."
            />
            {dateRange && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setDateRange(undefined)}
                className="h-9 px-2 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
                title="Clear date filter"
              >
                Clear Date
              </Button>
            )}
          </div>

          {hasActiveFilters && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setSearchTerm("");
                setDateRange(undefined);
                setColState(emptyColumnFilterState);
              }}
              className="h-9 px-2.5 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
            >
              Reset Filters
            </Button>
          )}
        </div>

        <div className="flex items-center gap-2 self-end md:self-auto">
          <span className="text-xs text-muted-foreground hidden sm:inline">
            Showing <strong className="text-foreground">{filteredBills.length}</strong> of {bills.length} bills
          </span>

          <Button
            variant="outline"
            size="sm"
            disabled={bills.length === 0}
            onClick={() => setViewMode("report")}
            className="h-9 px-3 gap-1.5 text-xs font-semibold cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5 text-primary" />
            Report
          </Button>

          <Button
            size="sm"
            onClick={() => setViewMode("create")}
            className="h-9 px-3 gap-1.5 text-xs font-semibold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Add Bill
          </Button>
        </div>
      </div>

      {/* Bills Approval Table */}
      <div className="border border-border rounded-xl overflow-x-auto bg-card shadow-xs">
        <table className="w-full text-xs text-left">
          <thead className="bg-muted text-black dark:text-white font-bold border-b border-border uppercase tracking-wider">
            <tr>
              <th className="px-3 py-3 w-12 text-center font-bold text-black dark:text-white whitespace-nowrap">
                S.No
              </th>
              <th className="px-4 py-3 font-bold text-black dark:text-white whitespace-nowrap">
                <ColumnFilterHeader
                  label="Bill Number"
                  columnKey="bill_no"
                  data={bills}
                  accessor={billAccessor}
                  state={colState}
                  onStateChange={setColState}
                  className="whitespace-nowrap text-black dark:text-white font-bold"
                />
              </th>
              <th className="px-3 py-3 font-bold text-black dark:text-white whitespace-nowrap">
                <ColumnFilterHeader
                  label="Bill Date"
                  columnKey="bill_date"
                  data={bills}
                  accessor={billAccessor}
                  state={colState}
                  onStateChange={setColState}
                  className="whitespace-nowrap text-black dark:text-white font-bold"
                />
              </th>
              <th className="px-3 py-3 font-bold text-black dark:text-white whitespace-nowrap">
                <ColumnFilterHeader
                  label="Sub-Contractor"
                  columnKey="subcontractor_name"
                  data={bills}
                  accessor={billAccessor}
                  state={colState}
                  onStateChange={setColState}
                  className="whitespace-nowrap text-black dark:text-white font-bold"
                />
              </th>
              <th className="px-3 py-3 font-bold text-black dark:text-white whitespace-nowrap">
                <ColumnFilterHeader
                  label="Work Order"
                  columnKey="work_order_no"
                  data={bills}
                  accessor={billAccessor}
                  state={colState}
                  onStateChange={setColState}
                  className="whitespace-nowrap text-black dark:text-white font-bold"
                />
              </th>
              <th className="px-3 py-3 font-bold text-black dark:text-white whitespace-nowrap">
                <ColumnFilterHeader
                  label="Department"
                  columnKey="department"
                  data={bills}
                  accessor={billAccessor}
                  state={colState}
                  onStateChange={setColState}
                  className="whitespace-nowrap text-black dark:text-white font-bold"
                />
              </th>
              {scope === "site" && (
                <th className="px-3 py-3 font-bold text-black dark:text-white whitespace-nowrap">
                  <ColumnFilterHeader
                    label="Working Location"
                    columnKey="working_location"
                    data={bills}
                    accessor={billAccessor}
                    state={colState}
                    onStateChange={setColState}
                    className="whitespace-nowrap text-black dark:text-white font-bold"
                  />
                </th>
              )}
              <th className="px-3 py-3 font-bold text-black dark:text-white whitespace-nowrap">
                <ColumnFilterHeader
                  label="Period"
                  columnKey="period"
                  data={bills}
                  accessor={billAccessor}
                  state={colState}
                  onStateChange={setColState}
                  className="whitespace-nowrap text-black dark:text-white font-bold"
                />
              </th>
              <th className="px-3 py-3 text-right font-bold text-black dark:text-white whitespace-nowrap">
                <ColumnFilterHeader
                  label="Grand Total (₹)"
                  columnKey="grand_total"
                  data={bills}
                  accessor={billAccessor}
                  state={colState}
                  onStateChange={setColState}
                  className="justify-end whitespace-nowrap text-black dark:text-white font-bold"
                />
              </th>
              <th className="px-3 py-3 text-center font-bold text-black dark:text-white whitespace-nowrap">
                <ColumnFilterHeader
                  label="Status & Audit"
                  columnKey="status"
                  data={bills}
                  accessor={billAccessor}
                  state={colState}
                  onStateChange={setColState}
                  className="justify-center whitespace-nowrap text-black dark:text-white font-bold"
                />
              </th>
              <th className="px-4 py-3 text-right font-bold text-black dark:text-white whitespace-nowrap">
                Approval Actions
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {isLoading ? (
              <tr>
                <td colSpan={10} className="text-center py-10 text-muted-foreground whitespace-nowrap">
                  <div className="flex flex-col items-center gap-2">
                    <RefreshCw className="w-6 h-6 animate-spin text-primary" />
                    <span>Loading labour bills for approval...</span>
                  </div>
                </td>
              </tr>
            ) : filteredBills.length === 0 ? (
              <tr>
                <td colSpan={10} className="text-center py-12 text-muted-foreground">
                  <div className="flex flex-col items-center gap-2">
                    <FileText className="w-8 h-8 text-muted-foreground/40" />
                    <span className="font-semibold text-foreground">No Labour Bills Found</span>
                    <p className="text-xs max-w-sm">
                      {hasActiveFilters
                        ? "No labour bills match the current filters or search terms."
                        : `Bills generated by NMR users will appear here for ${module} verification and approval.`}
                    </p>
                    {hasActiveFilters && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setSearchTerm("");
                          setDateRange(undefined);
                          setColState(emptyColumnFilterState);
                        }}
                        className="mt-2 text-xs h-7 cursor-pointer"
                      >
                        Clear All Filters
                      </Button>
                    )}
                  </div>
                </td>
              </tr>
            ) : (
              filteredBills.map((b, idx) => {
                const canHRApprove = module === "HR" && b.status === "Pending HR Approval";
                const canAccountsApprove = module === "Accounts" && b.status === "Pending Accounts Approval";

                return (
                  <tr key={b.id} className="hover:bg-muted/30 transition-colors">
                    <td className="px-3 py-3 text-center font-mono text-muted-foreground whitespace-nowrap">
                      {idx + 1}
                    </td>

                    <td className="px-4 py-3 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setSelectedBill(b)}
                        className="font-mono font-bold text-primary hover:underline flex items-center gap-1 cursor-pointer"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        {b.bill_no}
                      </button>
                    </td>

                    <td className="px-3 py-3 text-muted-foreground font-mono whitespace-nowrap">
                      {b.bill_date}
                    </td>

                    <td className="px-3 py-3 font-semibold text-foreground whitespace-nowrap">
                      {b.subcontractor_name}
                    </td>

                    <td className="px-3 py-3 font-mono text-muted-foreground whitespace-nowrap">
                      <Badge variant="secondary" className="text-[10px] font-mono">
                        {b.work_order_no || "—"}
                      </Badge>
                    </td>

                    <td className="px-3 py-3 text-muted-foreground whitespace-nowrap">
                      <Badge variant="outline" className="text-[10px]">
                        {b.department}
                      </Badge>
                    </td>
                    {scope === "site" && (
                      <td className="px-3 py-3 text-muted-foreground whitespace-nowrap">
                        <Badge variant="secondary" className="text-[10px]">
                          {getBillWorkingLocation(b)}
                        </Badge>
                      </td>
                    )}

                    <td className="px-3 py-3 font-mono text-muted-foreground text-[11px] whitespace-nowrap">
                      {b.billing_period_start} to {b.billing_period_end}
                    </td>

                    <td className="px-3 py-3 font-mono font-bold text-right text-foreground whitespace-nowrap">
                      ₹ {b.grand_total.toLocaleString("en-IN")}
                    </td>

                    <td className="px-3 py-3 text-center whitespace-nowrap">
                      <div className="flex flex-col items-center gap-1">
                        <Badge
                          className={cn(
                            "text-[10px] font-medium border-0 shadow-none text-white whitespace-nowrap",
                            b.status === "Approved" || b.status === "Paid"
                              ? "bg-emerald-600"
                              : b.status === "Pending Accounts Approval"
                              ? "bg-blue-600"
                              : b.status === "Pending HR Approval"
                              ? "bg-amber-500"
                              : b.status === "Rejected"
                              ? "bg-rose-600"
                              : "bg-slate-500"
                          )}
                        >
                          {b.status}
                        </Badge>
                        {b.hr_approved_by && (
                          <span className="text-[9px] text-muted-foreground whitespace-nowrap">
                            HR: {b.hr_approved_by}
                          </span>
                        )}
                        {b.accounts_approved_by && (
                          <span className="text-[9px] text-emerald-600 font-medium whitespace-nowrap">
                            Accounts: {b.accounts_approved_by}
                          </span>
                        )}
                        {b.rejection_reason && (
                          <span className="text-[9px] text-rose-600 italic max-w-xs truncate" title={b.rejection_reason}>
                            Note: {b.rejection_reason}
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="flex items-center justify-end gap-1.5 whitespace-nowrap">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setSelectedBill(b)}
                          title="Inspect Bill & PDF"
                          className="h-7 px-2 text-xs gap-1 text-primary border-primary/30 hover:bg-primary/5 cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" /> View PDF
                        </Button>

                        <Button
                          variant="outline"
                          size="icon"
                          onClick={() => setExcelViewBill(b)}
                          title="Labour Attendance Excel"
                          className="h-7 w-7 text-emerald-700 border-emerald-300 hover:bg-emerald-50 dark:text-emerald-400 dark:border-emerald-700/50 dark:hover:bg-emerald-950/40 cursor-pointer"
                        >
                          <FileSpreadsheet className="w-3.5 h-3.5" />
                        </Button>

                        {canHRApprove && (
                          <>
                            <Button
                              size="sm"
                              onClick={() => handleHRApprove(b)}
                              disabled={isProcessing}
                              className="h-7 px-2 text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-semibold gap-1 cursor-pointer"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" /> Approve (HR)
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setRejectingBill(b);
                                setRejectModalOpen(true);
                              }}
                              disabled={isProcessing}
                              className="h-7 px-2 text-xs text-rose-600 hover:bg-rose-50 cursor-pointer"
                            >
                              <XCircle className="w-3.5 h-3.5" /> Reject
                            </Button>
                          </>
                        )}

                        {canAccountsApprove && (
                          <>
                            <Button
                              size="sm"
                              onClick={() => handleAccountsApprove(b)}
                              disabled={isProcessing}
                              className="h-7 px-2 text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-semibold gap-1 cursor-pointer"
                            >
                              <ShieldCheck className="w-3.5 h-3.5" /> Approve & Finalize
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setRejectingBill(b);
                                setRejectModalOpen(true);
                              }}
                              disabled={isProcessing}
                              className="h-7 px-2 text-xs text-rose-600 hover:bg-rose-50 cursor-pointer"
                            >
                              <XCircle className="w-3.5 h-3.5" /> Reject
                            </Button>
                          </>
                        )}

                        {module !== "Accounts" && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleDeleteBill(b.id, b.bill_no)}
                            title={`Delete Labour Bill ${b.bill_no}`}
                            className="h-7 w-7 p-0 text-muted-foreground hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5 text-rose-500 hover:text-rose-600" />
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Rejection Modal */}
      <Dialog open={rejectModalOpen} onOpenChange={setRejectModalOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-rose-600 flex items-center gap-2">
              <XCircle className="w-5 h-5" /> Reject Labour Bill
            </DialogTitle>
            <DialogDescription className="text-xs">
              Provide a reason for rejecting Labour Bill <b>{rejectingBill?.bill_no}</b>.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Rejection Reason / Notes *</Label>
              <Textarea
                placeholder="Specify the reason (e.g. Mismatched hours, rate discrepancy, invalid subcontractor work order)..."
                value={rejectionReason}
                onChange={(e) => setRejectionReason(e.target.value)}
                className="h-24 text-xs"
              />
            </div>
          </div>

          <DialogFooter className="pt-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setRejectModalOpen(false);
                setRejectingBill(null);
                setRejectionReason("");
              }}
              className="text-xs cursor-pointer"
            >
              Cancel
            </Button>
            <Button
              variant="destructive"
              size="sm"
              disabled={isProcessing}
              onClick={handleConfirmReject}
              className="text-xs font-semibold cursor-pointer"
            >
              Confirm Rejection
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {/* Detailed Labour Bill Statement Modal (Excel View & Download) */}
      <NmrLabourBillExcelModal
        bill={excelViewBill}
        isOpen={!!excelViewBill}
        onClose={() => setExcelViewBill(null)}
        onUpdateBill={(updated) => {
          setBills((prev) => prev.map((x) => (x.id === updated.id ? updated : x)));
          setExcelViewBill(updated);
        }}
      />
    </div>
  );
}
