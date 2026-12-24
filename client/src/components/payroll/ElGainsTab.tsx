import React, { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { endOfDay, format, startOfDay } from "date-fns";
import type { DateRange } from "react-day-picker";
import { toast } from "sonner";
import { getCompanyLogoDataUrl, getCompanyLogoUrl } from "@/lib/company-settings";
import {
  BadgeIndianRupee,
  CheckCircle2,
  Clock,
  FileSpreadsheet,
  FileText,
  Search,
  ShieldCheck,
  X,
  XCircle,
} from "lucide-react";
import * as XLSX from "xlsx-js-style";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { DateRangePicker } from "@/components/ui/date-range-picker";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  ColumnFilterHeader,
  applyColumnFilters,
  emptyColumnFilterState,
  type ColumnFilterState,
} from "@/components/ui/column-filter";
import {
  TablePagination,
  paginateRecords,
  type PageSizeOption,
} from "@/components/ui/table-pagination";

export interface ElGainRequest {
  id: string;
  employee_id: string;
  employee_name: string;
  department?: string | null;
  designation?: string | null;
  available_el_at_request: number;
  max_encashable_el: number;
  requested_el_days: number;
  monthly_gross_salary: number;
  one_day_salary: number;
  total_gain_amount: number;
  reason?: string | null;
  status: "pending_hr" | "pending_accounts" | "approved" | "rejected";
  hr_approved_by?: string | null;
  hr_approved_at?: string | null;
  accounts_approved_by?: string | null;
  accounts_approved_at?: string | null;
  rejected_by?: string | null;
  rejection_reason?: string | null;
  created_at: string;
  updated_at?: string;
}

interface ElGainsTabProps {
  mode: "hr" | "accounts";
  reviewerLabel?: string;
}

export function ElGainsTab({ mode, reviewerLabel }: ElGainsTabProps) {
  const qc = useQueryClient();
  const [searchTerm, setSearchTerm] = useState("");
  const [dateRange, setDateRange] = useState<DateRange | undefined>(undefined);
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [colState, setColState] = useState<ColumnFilterState>(emptyColumnFilterState);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState<PageSizeOption>("15");
  const [isProcessingId, setIsProcessingId] = useState<string | null>(null);
  const [rejectTarget, setRejectTarget] = useState<ElGainRequest | null>(null);
  const [rejectionReason, setRejectionReason] = useState("");
  const [reasonViewTarget, setReasonViewTarget] = useState<ElGainRequest | null>(null);

  const { data: allRequests = [], isLoading } = useQuery({
    queryKey: ["hr_el_gain_requests"],
    staleTime: 0,
    gcTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
    refetchInterval: 5000,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("hr_el_gain_requests")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data || []) as ElGainRequest[];
    },
  });

  useEffect(() => {
    const channel = supabase
      .channel(`hr_el_gain_requests_${mode}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "hr_el_gain_requests" },
        () => {
          qc.invalidateQueries({ queryKey: ["hr_el_gain_requests"] });
          qc.invalidateQueries({ queryKey: ["me-el-gain-requests"] });
          qc.invalidateQueries({ queryKey: ["me-el-gain-active"] });
          qc.invalidateQueries({ queryKey: ["me-el-gain-history"] });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [qc, mode]);

  // In Accounts module, show HR-approved requests (pending_accounts and approved)
  const visibleBase = useMemo(() => {
    if (mode === "accounts") {
      return allRequests.filter(
        (r) => r.status === "pending_accounts" || r.status === "approved"
      );
    }
    return allRequests;
  }, [allRequests, mode]);

  const stats = useMemo(() => {
    const total = visibleBase.length;
    const pendingHR = visibleBase.filter((r) => r.status === "pending_hr").length;
    const pendingAccounts = visibleBase.filter((r) => r.status === "pending_accounts").length;
    const approved = visibleBase.filter((r) => r.status === "approved").length;
    const totalAmount = visibleBase
      .filter((r) => r.status !== "rejected")
      .reduce((sum, r) => sum + Number(r.total_gain_amount || 0), 0);
    return { total, pendingHR, pendingAccounts, approved, totalAmount };
  }, [visibleBase]);

  const getStatusLabel = (status: ElGainRequest["status"]) => {
    if (status === "approved") return "Approved";
    if (status === "pending_accounts") return "Pending Accounts Approval";
    if (status === "rejected") return "Rejected";
    return "Pending HR Approval";
  };

  const getReasonText = (r: ElGainRequest) => {
    if (r.status === "rejected" && r.rejection_reason?.trim()) {
      return r.rejection_reason.trim();
    }
    return "-";
  };

  const elGainAccessor = (r: ElGainRequest, key: string): string => {
    if (key === "designation") return r.designation || "—";
    if (key === "department") return r.department || "—";
    if (key === "requested_date") return r.created_at ? format(new Date(r.created_at), "dd-MM-yyyy") : "—";
    if (key === "status_label") return getStatusLabel(r.status);
    if (key === "reason_display") return getReasonText(r);
    if (key === "one_day_salary") return String(Math.round(Number(r.one_day_salary || 0)));
    if (key === "total_gain_amount") return String(Math.round(Number(r.total_gain_amount || 0)));
    return String((r as any)[key] ?? "");
  };

  const filteredRequests = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const base = visibleBase.filter((r) => {
      if (statusFilter !== "all" && r.status !== statusFilter) return false;
      if (dateRange?.from) {
        const created = r.created_at ? new Date(r.created_at) : null;
        if (!created || Number.isNaN(created.getTime())) return false;
        const from = startOfDay(dateRange.from);
        const to = endOfDay(dateRange.to || dateRange.from);
        if (created < from || created > to) return false;
      }
      if (!q) return true;
      const reqDate = r.created_at ? format(new Date(r.created_at), "dd-MM-yyyy") : "";
      return (
        String(r.employee_id || "").toLowerCase().includes(q) ||
        String(r.employee_name || "").toLowerCase().includes(q) ||
        String(r.department || "").toLowerCase().includes(q) ||
        String(r.designation || "").toLowerCase().includes(q) ||
        getStatusLabel(r.status).toLowerCase().includes(q) ||
        getReasonText(r).toLowerCase().includes(q) ||
        reqDate.toLowerCase().includes(q)
      );
    });
    return applyColumnFilters(base, colState, elGainAccessor);
  }, [visibleBase, searchTerm, dateRange, statusFilter, colState]);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, dateRange, statusFilter, colState, pageSize, mode]);

  const pagination = useMemo(
    () => paginateRecords(filteredRequests, currentPage, pageSize),
    [filteredRequests, currentPage, pageSize]
  );

  const handleHRApprove = async (req: ElGainRequest) => {
    setIsProcessingId(req.id);
    try {
      const { error } = await (supabase as any)
        .from("hr_el_gain_requests")
        .update({
          status: "pending_accounts",
          hr_approved_by: reviewerLabel || "HR Admin",
          hr_approved_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq("id", req.id);
      if (error) throw error;
      toast.success(`EL Gain for ${req.employee_name} approved by HR and sent to Accounts.`);
      qc.invalidateQueries({ queryKey: ["hr_el_gain_requests"] });
      qc.invalidateQueries({ queryKey: ["me-el-gain-requests"] });
      qc.invalidateQueries({ queryKey: ["me-el-gain-active"] });
      qc.invalidateQueries({ queryKey: ["me-el-gain-history"] });
    } catch (err: any) {
      toast.error(err?.message || "Failed to approve EL Gain request");
    } finally {
      setIsProcessingId(null);
    }
  };

  const handleAccountsApprove = async (req: ElGainRequest) => {
    setIsProcessingId(req.id);
    try {
      const { error } = await (supabase as any)
        .from("hr_el_gain_requests")
        .update({
          status: "approved",
          accounts_approved_by: reviewerLabel || "Accounts",
          accounts_approved_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq("id", req.id);
      if (error) throw error;
      toast.success(`EL Gain for ${req.employee_name} marked Approved.`);
      qc.invalidateQueries({ queryKey: ["hr_el_gain_requests"] });
      qc.invalidateQueries({ queryKey: ["me-el-gain-requests"] });
      qc.invalidateQueries({ queryKey: ["me-el-gain-active"] });
      qc.invalidateQueries({ queryKey: ["me-el-gain-history"] });
    } catch (err: any) {
      toast.error(err?.message || "Failed to finalize EL Gain request");
    } finally {
      setIsProcessingId(null);
    }
  };

  const handleConfirmReject = async () => {
    if (!rejectTarget) return;
    if (!rejectionReason.trim()) {
      toast.error("Please enter a rejection reason");
      return;
    }
    setIsProcessingId(rejectTarget.id);
    try {
      const { error } = await (supabase as any)
        .from("hr_el_gain_requests")
        .update({
          status: "rejected",
          rejected_by: reviewerLabel || (mode === "accounts" ? "Accounts" : "HR Admin"),
          rejection_reason: rejectionReason.trim(),
          updated_at: new Date().toISOString(),
        })
        .eq("id", rejectTarget.id);
      if (error) throw error;
      toast.success(`EL Gain request rejected.`);
      setRejectTarget(null);
      setRejectionReason("");
      qc.invalidateQueries({ queryKey: ["hr_el_gain_requests"] });
      qc.invalidateQueries({ queryKey: ["me-el-gain-requests"] });
      qc.invalidateQueries({ queryKey: ["me-el-gain-active"] });
      qc.invalidateQueries({ queryKey: ["me-el-gain-history"] });
    } catch (err: any) {
      toast.error(err?.message || "Failed to reject EL Gain request");
    } finally {
      setIsProcessingId(null);
    }
  };

  const renderStatusText = (status: ElGainRequest["status"]) => {
    const statusStyles: Record<ElGainRequest["status"], { label: string; className: string }> = {
      approved: {
        label: "Approved",
        className: "border-emerald-500/40 text-emerald-700 dark:text-emerald-400",
      },
      pending_accounts: {
        label: "Pending Accounts Approval",
        className: "border-blue-500/40 text-blue-700 dark:text-blue-400",
      },
      rejected: {
        label: "Rejected",
        className: "border-rose-500/40 text-rose-700 dark:text-rose-400",
      },
      pending_hr: {
        label: "Pending HR Approval",
        className: "border-amber-500/40 text-amber-700 dark:text-amber-400",
      },
    };
    const cfg = statusStyles[status];
    return (
      <span
        className={`inline-flex items-center rounded-md border bg-transparent px-2.5 py-0.5 text-[10px] font-semibold whitespace-nowrap ${cfg.className}`}
      >
        {cfg.label}
      </span>
    );
  };

  const handleExportExcel = () => {
    if (filteredRequests.length === 0) return;

    const headers = [
      "S.No",
      "Emp Code",
      "Employee Name",
      "Designation",
      "Department",
      "Avail EL",
      "Encashed Days",
      "1-Day Salary (₹)",
      "Gain Amount (₹)",
      "Requested Date",
      "Status",
      "Reason",
    ];

    const bodyRows = filteredRequests.map((r, idx) => [
      idx + 1,
      r.employee_id || "-",
      r.employee_name || "-",
      r.designation || "-",
      r.department || "-",
      Number(r.available_el_at_request ?? 0),
      Number(r.requested_el_days ?? 0),
      Math.round(Number(r.one_day_salary || 0)),
      Math.round(Number(r.total_gain_amount || 0)),
      r.created_at ? format(new Date(r.created_at), "dd-MM-yyyy") : "-",
      getStatusLabel(r.status),
      getReasonText(r),
    ]);

    const aoa: any[][] = [headers, ...bodyRows];
    const ws = XLSX.utils.aoa_to_sheet(aoa);

    const minColWidths = [8, 13, 24, 22, 18, 11, 15, 18, 18, 16, 26, 24];
    const colWidths: { wch: number }[] = headers.map((h, c) => {
      let maxLen = h.length;
      bodyRows.forEach((row) => {
        const len = row[c] !== null && row[c] !== undefined ? String(row[c]).length : 0;
        if (len > maxLen) maxLen = len;
      });
      return { wch: Math.max(maxLen + 5, minColWidths[c] || 14) };
    });

    const thinBorder = {
      top: { style: "thin", color: { rgb: "CBD5E1" } },
      bottom: { style: "thin", color: { rgb: "CBD5E1" } },
      left: { style: "thin", color: { rgb: "CBD5E1" } },
      right: { style: "thin", color: { rgb: "CBD5E1" } },
    };

    const centerCols = new Set([0, 1, 5, 6, 9, 10]);
    const rightCols = new Set([7, 8]);

    for (let r = 0; r < aoa.length; r++) {
      for (let c = 0; c < headers.length; c++) {
        const cellRef = XLSX.utils.encode_cell({ r, c });
        if (!ws[cellRef]) continue;

        if (r === 0) {
          ws[cellRef].s = {
            font: { bold: true, sz: 11, color: { rgb: "0F172A" } },
            fill: { fgColor: { rgb: "DBEAFE" } },
            alignment: { horizontal: "center", vertical: "center" },
            border: thinBorder,
          };
        } else {
          const horizontal = centerCols.has(c)
            ? "center"
            : rightCols.has(c)
              ? "right"
              : "left";
          ws[cellRef].s = {
            font: { sz: 10, color: { rgb: "1E293B" } },
            fill: r % 2 === 0 ? { fgColor: { rgb: "F8FAFC" } } : undefined,
            alignment: { horizontal, vertical: "center" },
            border: thinBorder,
          };
          if (rightCols.has(c)) {
            ws[cellRef].z = "#,##0";
          }
        }
      }
    }

    ws["!cols"] = colWidths;
    ws["!rows"] = aoa.map((_, idx) => ({ hpt: idx === 0 ? 26 : 20 }));

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "EL Gains");
    XLSX.writeFile(wb, `EL_Gains_${format(new Date(), "yyyy-MM-dd")}.xlsx`);
    toast.success("EL Gains exported to Excel");
  };

  const handleExportPdf = async () => {
    if (filteredRequests.length === 0) return;
    const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
    const pageWidth = doc.internal.pageSize.getWidth();

    let titleX = 14;
    try {
      const logoSrc = getCompanyLogoDataUrl() || getCompanyLogoUrl();
      if (logoSrc) {
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.src = logoSrc;
        await new Promise((res) => {
          img.onload = res;
          img.onerror = res;
        });
        if (img.naturalWidth > 0 && img.naturalHeight > 0) {
          const logoH = 11;
          const logoW = (img.naturalWidth / img.naturalHeight) * logoH;
          doc.addImage(img, "PNG", 14, 10, logoW, logoH);
          titleX = 14 + logoW + 4;
        }
      }
    } catch (_) {}

    doc.setFont("helvetica", "bold");
    doc.setFontSize(14);
    doc.setTextColor(15, 23, 42);
    doc.text("Employee EL Gains", titleX, 17.5);

    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.3);
    doc.line(14, 23, pageWidth - 14, 23);

    autoTable(doc, {
      startY: 27,
      theme: "grid",
      head: [[
        "S.No",
        "Emp Code",
        "Employee Name",
        "Designation",
        "Department",
        "Avail EL",
        "Encashed Days",
        "1-Day Salary (INR)",
        "Gain Amount (INR)",
        "Requested Date",
        "Status",
        "Reason",
      ]],
      body: filteredRequests.map((r, idx) => [
        String(idx + 1),
        r.employee_id || "-",
        r.employee_name || "-",
        r.designation || "-",
        r.department || "-",
        String(r.available_el_at_request ?? 0),
        String(r.requested_el_days ?? 0),
        `INR ${Math.round(Number(r.one_day_salary || 0)).toLocaleString("en-IN")}`,
        `INR ${Math.round(Number(r.total_gain_amount || 0)).toLocaleString("en-IN")}`,
        r.created_at ? format(new Date(r.created_at), "dd-MM-yyyy") : "-",
        getStatusLabel(r.status),
        getReasonText(r),
      ]),
      styles: {
        fontSize: 7.5,
        cellPadding: 2.5,
        lineColor: [203, 213, 225],
        lineWidth: 0.25,
        textColor: [30, 41, 59],
        valign: "middle",
      },
      headStyles: {
        fillColor: [241, 245, 249],
        textColor: [15, 23, 42],
        fontStyle: "bold",
        lineColor: [203, 213, 225],
        lineWidth: 0.3,
        halign: "center",
      },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles: {
        0: { halign: "center", cellWidth: 11 },
        1: { halign: "center" },
        5: { halign: "center" },
        6: { halign: "center" },
        7: { halign: "center" },
        8: { halign: "center" },
        9: { halign: "center" },
        10: { halign: "center" },
      },
    });

    const pages = doc.getNumberOfPages();
    const pageHeight = doc.internal.pageSize.getHeight();
    for (let i = 1; i <= pages; i++) {
      doc.setPage(i);
      doc.setFontSize(8);
      doc.setTextColor(120, 120, 120);
      doc.text(`Page ${i}/${pages}`, pageWidth - 26, pageHeight - 8);
    }

    doc.save(`EL_Gains_${format(new Date(), "yyyy-MM-dd")}.pdf`);
    toast.success("EL Gains PDF downloaded");
  };

  return (
    <div className="space-y-4">
      {/* Unified Stat Cards, Search, Filters & Export Container */}
      <div className="bg-card border border-border rounded-lg p-4 shadow-xs space-y-4">
        {/* Stat Cards */}
        <div className={`grid grid-cols-2 ${mode === "hr" ? "md:grid-cols-5" : "md:grid-cols-4"} gap-3`}>
          <Card className="p-3.5 bg-muted/40 border-border flex items-center justify-between shadow-none">
            <div>
              <p className="text-[11px] text-muted-foreground font-medium uppercase">Total Requests</p>
              <p className="text-xl font-bold text-foreground font-mono">{stats.total}</p>
            </div>
            <BadgeIndianRupee className="w-5 h-5 text-primary/70" />
          </Card>
          {mode === "hr" && (
            <Card className="p-3.5 bg-amber-500/5 border-amber-500/20 flex items-center justify-between shadow-none">
              <div>
                <p className="text-[11px] text-amber-600 font-semibold uppercase">Pending HR</p>
                <p className="text-xl font-bold text-amber-600 font-mono">{stats.pendingHR}</p>
              </div>
              <Clock className="w-5 h-5 text-amber-500/70" />
            </Card>
          )}
          <Card className="p-3.5 bg-blue-500/5 border-blue-500/20 flex items-center justify-between shadow-none">
            <div>
              <p className="text-[11px] text-blue-600 font-semibold uppercase">Pending Accounts</p>
              <p className="text-xl font-bold text-blue-600 font-mono">{stats.pendingAccounts}</p>
            </div>
            <ShieldCheck className="w-5 h-5 text-blue-500/70" />
          </Card>
          <Card className="p-3.5 bg-emerald-500/5 border-emerald-500/20 flex items-center justify-between shadow-none">
            <div>
              <p className="text-[11px] text-emerald-600 font-semibold uppercase">Approved</p>
              <p className="text-xl font-bold text-emerald-600 font-mono">{stats.approved}</p>
            </div>
            <CheckCircle2 className="w-5 h-5 text-emerald-500/70" />
          </Card>
          <Card className="p-3.5 bg-muted/40 border-border flex items-center justify-between shadow-none">
            <div>
              <p className="text-[11px] text-muted-foreground font-medium uppercase">Total Gain Value</p>
              <p className="text-xl font-bold text-foreground font-mono">
                ₹{Math.round(stats.totalAmount).toLocaleString("en-IN")}
              </p>
            </div>
            <BadgeIndianRupee className="w-5 h-5 text-emerald-600/70" />
          </Card>
        </div>

        {/* Filters & Export Toolbar */}
        <div className="flex flex-col lg:flex-row items-stretch lg:items-end justify-between gap-3 pt-2 border-t border-border">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 flex-1">
            <div>
              <Label className="text-xs font-semibold text-muted-foreground">Search</Label>
              <div className="relative mt-1">
                <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
                <Input
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Search emp code, name, designation, dept, status..."
                  className="h-9 pl-8 text-xs"
                />
              </div>
            </div>

            <div>
              <Label className="text-xs font-semibold text-muted-foreground">Date Range</Label>
              <div className="flex items-center gap-1 mt-1">
                <DateRangePicker
                  date={dateRange}
                  setDate={setDateRange}
                  placeholder="Pick a date range"
                  className="flex-1"
                />
                {dateRange?.from && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-9 w-8 shrink-0 text-muted-foreground hover:text-foreground"
                    onClick={() => setDateRange(undefined)}
                    title="Clear date range"
                  >
                    <X className="h-3.5 w-3.5" />
                  </Button>
                )}
              </div>
            </div>

            <div>
              <Label className="text-xs font-semibold text-muted-foreground">Status</Label>
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="h-9 text-xs mt-1">
                  <SelectValue placeholder="All Statuses" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Statuses</SelectItem>
                  {mode === "hr" && <SelectItem value="pending_hr">Pending HR Approval</SelectItem>}
                  <SelectItem value="pending_accounts">Pending Accounts Approval</SelectItem>
                  <SelectItem value="approved">Approved</SelectItem>
                  {mode === "hr" && <SelectItem value="rejected">Rejected</SelectItem>}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="flex items-center gap-2 self-end sm:self-auto flex-wrap">
            <Button
              variant="outline"
              className="h-9 gap-1.5 text-xs font-medium"
              onClick={handleExportExcel}
              disabled={filteredRequests.length === 0}
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              Export Excel
            </Button>
            <Button
              variant="outline"
              className="h-9 gap-1.5 text-xs font-medium"
              onClick={handleExportPdf}
              disabled={filteredRequests.length === 0}
            >
              <FileText className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
              Download PDF
            </Button>
          </div>
        </div>
      </div>

      {/* Table */}
      <div className="border border-border rounded-xl overflow-hidden bg-card shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-muted text-foreground font-bold border-b border-border uppercase tracking-wider text-[11px] whitespace-nowrap">
              <tr>
                <th className="px-3 py-2.5 whitespace-nowrap">S.No</th>
                {[
                  { label: "Emp Code", key: "employee_id", centered: false },
                  { label: "Employee Name", key: "employee_name", centered: false },
                  { label: "Designation", key: "designation", centered: false },
                  { label: "Department", key: "department", centered: false },
                  { label: "Avail EL", key: "available_el_at_request", centered: true },
                  { label: "Encashed Days", key: "requested_el_days", centered: true },
                  { label: "1-Day Salary (₹)", key: "one_day_salary", centered: true },
                  { label: "Gain Amount (₹)", key: "total_gain_amount", centered: true },
                  { label: "Requested Date", key: "requested_date", centered: true },
                  { label: "Status", key: "status_label", centered: false },
                  { label: "Reason", key: "reason_display", centered: false },
                ].map((col) => (
                  <th
                    key={col.key}
                    className={`px-3 py-2.5 whitespace-nowrap ${col.centered ? "text-center" : ""}`}
                  >
                    <ColumnFilterHeader
                      label={col.label}
                      columnKey={col.key}
                      data={visibleBase}
                      accessor={elGainAccessor}
                      state={colState}
                      onStateChange={setColState}
                      alwaysShowSearch
                      className={`whitespace-nowrap ${col.centered ? "justify-center" : ""}`}
                    />
                  </th>
                ))}
                <th className="px-3 py-2.5 text-right whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {isLoading ? (
                <tr>
                  <td colSpan={13} className="text-center py-8 text-muted-foreground">
                    Loading EL Gain requests...
                  </td>
                </tr>
              ) : pagination.rows.length === 0 ? (
                <tr>
                  <td colSpan={13} className="text-center py-8 text-muted-foreground">
                    No EL Gain requests found.
                  </td>
                </tr>
              ) : (
                pagination.rows.map((r, idx) => (
                  <tr key={r.id} className="hover:bg-muted/20">
                    <td className="px-3 py-2.5 font-mono text-muted-foreground">{pagination.startIndex + idx + 1}</td>
                  <td className="px-3 py-2.5 font-mono font-semibold text-primary whitespace-nowrap">{r.employee_id}</td>
                  <td className="px-3 py-2.5 font-medium whitespace-nowrap">{r.employee_name}</td>
                  <td className="px-3 py-2.5 text-muted-foreground whitespace-nowrap">{r.designation || "—"}</td>
                  <td className="px-3 py-2.5 whitespace-nowrap">{r.department || "—"}</td>
                  <td className="px-3 py-2.5 text-center font-mono">{r.available_el_at_request}</td>
                  <td className="px-3 py-2.5 text-center font-mono font-bold text-primary">
                    {r.requested_el_days}
                  </td>
                  <td className="px-3 py-2.5 text-center font-mono">
                    ₹{Math.round(Number(r.one_day_salary || 0)).toLocaleString("en-IN")}
                  </td>
                  <td className="px-3 py-2.5 text-center font-mono font-bold text-emerald-700 dark:text-emerald-400">
                    ₹{Math.round(Number(r.total_gain_amount || 0)).toLocaleString("en-IN")}
                  </td>
                  <td className="px-3 py-2.5 text-center font-mono text-muted-foreground whitespace-nowrap">
                    {r.created_at ? format(new Date(r.created_at), "dd-MM-yyyy") : "—"}
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap">
                    {renderStatusText(r.status)}
                  </td>
                  <td className="px-3 py-2.5 text-xs">
                    {r.status === "rejected" && r.rejection_reason?.trim() ? (
                      <button
                        type="button"
                        onClick={() => setReasonViewTarget(r)}
                        className="text-left text-rose-600 dark:text-rose-400 hover:underline cursor-pointer max-w-[220px] truncate block"
                        title={r.rejection_reason.trim()}
                      >
                        {r.rejection_reason.trim()}
                      </button>
                    ) : (
                      <span className="text-muted-foreground">-</span>
                    )}
                  </td>
                  <td className="px-3 py-2.5 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      {mode === "hr" && r.status === "pending_hr" && (
                        <>
                          <Button
                            size="sm"
                            onClick={() => handleHRApprove(r)}
                            disabled={isProcessingId === r.id}
                            className="h-7 px-2 text-xs bg-emerald-600 hover:bg-emerald-700 text-white gap-1 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setRejectTarget(r);
                              setRejectionReason("");
                            }}
                            disabled={isProcessingId === r.id}
                            className="h-7 px-2 text-xs text-rose-600 hover:bg-rose-50 cursor-pointer"
                          >
                            <XCircle className="w-3.5 h-3.5" /> Reject
                          </Button>
                        </>
                      )}
                      {mode === "accounts" && r.status === "pending_accounts" && (
                        <Button
                          size="sm"
                          onClick={() => handleAccountsApprove(r)}
                          disabled={isProcessingId === r.id}
                          className="h-7 px-2.5 text-xs bg-emerald-600 hover:bg-emerald-700 text-white gap-1 cursor-pointer"
                        >
                          <ShieldCheck className="w-3.5 h-3.5" /> Approve
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
            </tbody>
          </table>
        </div>
        <TablePagination
          total={pagination.total}
          startIndex={pagination.startIndex}
          endIndex={pagination.endIndex}
          safePage={pagination.safePage}
          totalPages={pagination.totalPages}
          pageSize={pageSize}
          onPageChange={setCurrentPage}
          onPageSizeChange={setPageSize}
        />
      </div>

      {/* Rejection Reason View Dialog */}
      <Dialog open={!!reasonViewTarget} onOpenChange={(o) => !o && setReasonViewTarget(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-rose-600 flex items-center gap-2">
              <XCircle className="w-5 h-5" /> Rejection Reason
            </DialogTitle>
            <DialogDescription className="text-xs">
              Details for rejected EL Gain request of <b>{reasonViewTarget?.employee_name}</b> ({reasonViewTarget?.employee_id}).
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2 text-xs">
            {reasonViewTarget?.rejected_by && (
              <div>
                <span className="font-semibold text-muted-foreground">Rejected By: </span>
                <span className="font-medium text-foreground">{reasonViewTarget.rejected_by}</span>
              </div>
            )}
            <div className="rounded-md border border-rose-500/20 bg-rose-500/5 p-3 text-foreground leading-relaxed">
              {reasonViewTarget?.rejection_reason?.trim() || "No rejection reason provided."}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setReasonViewTarget(null)} className="text-xs">
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Reject Dialog */}
      <Dialog open={!!rejectTarget} onOpenChange={(o) => !o && setRejectTarget(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-rose-600 flex items-center gap-2">
              <XCircle className="w-5 h-5" /> Reject EL Gain Request
            </DialogTitle>
            <DialogDescription className="text-xs">
              Provide a reason for rejecting EL Gain request for <b>{rejectTarget?.employee_name}</b>.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-2">
            <Label className="text-xs font-semibold">Rejection Reason *</Label>
            <Textarea
              value={rejectionReason}
              onChange={(e) => setRejectionReason(e.target.value)}
              placeholder="Enter reason..."
              className="h-24 text-xs"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setRejectTarget(null)} className="text-xs">
              Cancel
            </Button>
            <Button
              variant="destructive"
              size="sm"
              onClick={handleConfirmReject}
              disabled={isProcessingId === rejectTarget?.id}
              className="text-xs"
            >
              Confirm Rejection
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
