import { createFileRoute, Link, useRouterState } from "@tanstack/react-router";
import { useState, useMemo, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { PageHeader } from "@/components/PageHeader";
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
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { 
  FileText, Plus, Search, Filter, ArrowDownLeft, ArrowUpRight, 
  Printer, CheckCircle2, AlertCircle, ShoppingCart, Eye, 
  FileCheck2, RotateCcw, Building2, Calendar, Receipt, Scale, ChevronLeft, ChevronRight, ArrowLeft
} from "lucide-react";
import { 
  CreditDebitNote, 
  TaxInvoice,
  fetchCreditDebitNotes, 
  saveCreditDebitNote, 
  fetchTaxInvoices,
  fetchBillAllocations
} from "@/lib/purchase-module-types";

export const Route = createFileRoute("/accounts/credit-debit-notes")({
  head: () => ({
    meta: [
      { title: "Credit & Debit Notes · Accounts · VME Precast ERP" },
      { name: "description", content: "Create and manage supplier credit notes and debit notes linked to purchase invoices." }
    ]
  }),
  component: CreditDebitNotesPage,
});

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

export function CreditDebitNotesPage() {
  const queryClient = useQueryClient();
  const searchStr = useRouterState({ select: (s) => s.location.searchStr || "" });

  const isDebitOnly = useMemo(() => {
    const s = searchStr.toLowerCase();
    return s.includes("type=debit_note") || s.includes("type=debit");
  }, [searchStr]);

  const isCreditOnly = useMemo(() => {
    const s = searchStr.toLowerCase();
    return s.includes("type=credit_note") || s.includes("type=credit");
  }, [searchStr]);

  // Search & Filter State
  const [searchQuery, setSearchQuery] = useState("");
  const [filterType, setFilterType] = useState<"ALL" | "DEBIT_NOTE" | "CREDIT_NOTE">(() => {
    if (typeof window !== "undefined") {
      const s = window.location.search.toLowerCase();
      if (s.includes("type=debit_note") || s.includes("type=debit")) return "DEBIT_NOTE";
      if (s.includes("type=credit_note") || s.includes("type=credit")) return "CREDIT_NOTE";
    }
    return "ALL";
  });

  useEffect(() => {
    if (isDebitOnly) setFilterType("DEBIT_NOTE");
    else if (isCreditOnly) setFilterType("CREDIT_NOTE");
  }, [isDebitOnly, isCreditOnly]);

  const [filterStatus, setFilterStatus] = useState<"ALL" | "Active" | "Cancelled">("ALL");
  const [colFilters, setColFilters] = useState<ColumnFilterState>(emptyColumnFilterState);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState<string>("all");

  const handleColFilterChange = (next: ColumnFilterState) => {
    setColFilters(next);
    setCurrentPage(1);
  };

  // Dialog State
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [selectedNoteForView, setSelectedNoteForView] = useState<CreditDebitNote | null>(null);

  // Form State
  const [noteType, setNoteType] = useState<"DEBIT_NOTE" | "CREDIT_NOTE">(() => {
    if (typeof window !== "undefined" && window.location.search.toLowerCase().includes("type=credit")) {
      return "CREDIT_NOTE";
    }
    return "DEBIT_NOTE";
  });
  const [noteDate, setNoteDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [selectedInvoiceId, setSelectedInvoiceId] = useState("");
  const [reason, setReason] = useState<CreditDebitNote["reason"]>("Purchase Return");
  const [taxableAmount, setTaxableAmount] = useState<number>(0);
  const [gstRate, setGstRate] = useState<number>(18);
  const [remarks, setRemarks] = useState("");
  const [refDocNumber, setRefDocNumber] = useState("");

  // Queries
  const { data: notes = [], isLoading: isNotesLoading } = useQuery({
    queryKey: ["credit-debit-notes-page"],
    queryFn: fetchCreditDebitNotes,
  });

  const { data: invoices = [] } = useQuery({
    queryKey: ["tax-invoices-for-notes"],
    queryFn: fetchTaxInvoices,
  });

  const { data: allocations = [] } = useQuery({
    queryKey: ["allocations-for-notes"],
    queryFn: fetchBillAllocations,
  });

  // Selected Invoice Object
  const selectedInvoice = useMemo(() => {
    return invoices.find(inv => inv.id === selectedInvoiceId || inv.invoice_number === selectedInvoiceId);
  }, [invoices, selectedInvoiceId]);

  // Derived Tax Calculations
  const cgstAmount = useMemo(() => Number(((taxableAmount * (gstRate / 2)) / 100).toFixed(2)), [taxableAmount, gstRate]);
  const sgstAmount = useMemo(() => Number(((taxableAmount * (gstRate / 2)) / 100).toFixed(2)), [taxableAmount, gstRate]);
  const totalNoteAmount = useMemo(() => Number((taxableAmount + cgstAmount + sgstAmount).toFixed(2)), [taxableAmount, cgstAmount, sgstAmount]);

  // Summary KPIs
  const summaryStats = useMemo(() => {
    const activeNotes = notes.filter(n => n.status !== "Cancelled");
    const totalDebit = activeNotes
      .filter(n => n.note_type === "DEBIT_NOTE")
      .reduce((acc, curr) => acc + Number(curr.total_amount || 0), 0);
    const totalCredit = activeNotes
      .filter(n => n.note_type === "CREDIT_NOTE")
      .reduce((acc, curr) => acc + Number(curr.total_amount || 0), 0);

    return {
      totalDebit,
      totalCredit,
      netAdjustments: totalDebit - totalCredit,
      count: notes.length,
      activeCount: activeNotes.length
    };
  }, [notes]);

  // Filtered Notes List
  const filteredNotes = useMemo(() => {
    const base = notes.filter(n => {
      if (filterType !== "ALL" && n.note_type !== filterType) return false;
      if (filterStatus !== "ALL" && n.status !== filterStatus) return false;

      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return (
        n.note_no?.toLowerCase().includes(q) ||
        n.invoice_number?.toLowerCase().includes(q) ||
        n.vendor_name?.toLowerCase().includes(q) ||
        n.reason?.toLowerCase().includes(q) ||
        n.remarks?.toLowerCase().includes(q)
      );
    });

    return applyColumnFilters(base, colFilters, (item, key) => {
      switch (key) {
        case "note_no": return item.note_no || "";
        case "note_type": return item.note_type === "DEBIT_NOTE" ? "Debit Note" : "Credit Note";
        case "note_date": return item.note_date || "";
        case "invoice_number": return item.invoice_number || "";
        case "vendor_name": return item.vendor_name || "";
        case "reason": return item.reason || "";
        case "taxable_amount": return String(item.taxable_amount ?? 0);
        case "gst_amount": return String((item.cgst_amount ?? 0) + (item.sgst_amount ?? 0) + (item.igst_amount ?? 0));
        case "total_amount": return String(item.total_amount ?? 0);
        case "status": return item.status || "Active";
        default: return (item as any)[key] ?? "";
      }
    });
  }, [notes, filterType, filterStatus, searchQuery, colFilters]);

  // Pagination calculation
  const rowsPerPage = pageSize === "all" ? (filteredNotes.length || 1) : Number(pageSize);
  const totalPages = pageSize === "all" ? 1 : Math.max(1, Math.ceil(filteredNotes.length / rowsPerPage));
  const paginatedNotes = useMemo(() => {
    if (pageSize === "all") return filteredNotes;
    const start = (currentPage - 1) * rowsPerPage;
    return filteredNotes.slice(start, start + rowsPerPage);
  }, [filteredNotes, currentPage, rowsPerPage, pageSize]);

  const startIndex = pageSize === "all" ? 0 : (currentPage - 1) * rowsPerPage;

  useEffect(() => {
    if (currentPage > totalPages && totalPages > 0) {
      setCurrentPage(1);
    }
  }, [currentPage, totalPages]);

  // Reset Form
  const resetForm = () => {
    setNoteType("DEBIT_NOTE");
    setNoteDate(new Date().toISOString().slice(0, 10));
    setSelectedInvoiceId("");
    setReason("Purchase Return");
    setTaxableAmount(0);
    setGstRate(18);
    setRemarks("");
    setRefDocNumber("");
  };

  // Mutation: Save Note
  const saveMutation = useMutation({
    mutationFn: async (note: CreditDebitNote) => saveCreditDebitNote(note),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["credit-debit-notes-page"] });
      queryClient.invalidateQueries({ queryKey: ["credit-debit-notes"] });
      queryClient.invalidateQueries({ queryKey: ["tax-invoices-procurement"] });
      toast.success(`${noteType === "DEBIT_NOTE" ? "Debit Note" : "Credit Note"} created successfully!`);
      setIsCreateOpen(false);
      resetForm();
    },
    onError: (err: any) => {
      toast.error(`Failed to create note: ${err?.message || "Unknown error"}`);
    }
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedInvoice) {
      toast.error("Please select a linked Tax Invoice");
      return;
    }
    if (taxableAmount <= 0) {
      toast.error("Please enter a valid taxable amount greater than 0");
      return;
    }

    const prefix = noteType === "DEBIT_NOTE" ? "DBN" : "CRN";
    const yearMonth = new Date().toISOString().slice(0, 7).replace("-", "");
    const randomSuffix = Math.floor(1000 + Math.random() * 9000);
    const generatedNo = `${prefix}-${yearMonth}-${randomSuffix}`;

    const newNote: CreditDebitNote = {
      id: `cdn-${Date.now()}`,
      note_no: generatedNo,
      note_type: noteType,
      note_date: noteDate,
      invoice_id: selectedInvoice.id,
      invoice_number: selectedInvoice.invoice_number,
      po_number: selectedInvoice.po_number,
      vendor_id: selectedInvoice.vendor_id,
      vendor_name: selectedInvoice.vendor_name,
      reason,
      taxable_amount: taxableAmount,
      cgst_amount: cgstAmount,
      sgst_amount: sgstAmount,
      igst_amount: 0,
      total_amount: totalNoteAmount,
      remarks: remarks ? `${remarks} ${refDocNumber ? `(Ref: ${refDocNumber})` : ""}` : (refDocNumber ? `Ref Doc: ${refDocNumber}` : ""),
      status: "Active",
      created_at: new Date().toISOString()
    };

    saveMutation.mutate(newNote);
  };

  // Handle Cancel/Void Note
  const handleCancelNote = async (note: CreditDebitNote) => {
    if (!window.confirm(`Are you sure you want to cancel ${note.note_no}? This will reverse the adjustment to invoice ${note.invoice_number}.`)) {
      return;
    }
    try {
      await saveCreditDebitNote({ ...note, status: "Cancelled" });
      queryClient.invalidateQueries({ queryKey: ["credit-debit-notes-page"] });
      queryClient.invalidateQueries({ queryKey: ["credit-debit-notes"] });
      queryClient.invalidateQueries({ queryKey: ["tax-invoices-procurement"] });
      toast.success(`${note.note_no} marked as Cancelled`);
    } catch (e: any) {
      toast.error(`Failed to cancel note: ${e?.message}`);
    }
  };

  return (
    <div className="min-h-screen bg-background pb-6">
      <div className="p-3.5 sm:p-4 space-y-3 w-full">

        {!isCreateOpen ? (
          <>
            {/* Unified Card Section: 4 KPIs + Search + Filters + Action Buttons */}
            <div className="border border-border rounded-md bg-card shadow-xs p-3 sm:p-3.5 space-y-3">
              {/* 4 KPI Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                {/* Debit Notes */}
                <div className="border border-border/70 rounded-md bg-muted/20 dark:bg-muted/10 p-2.5 sm:p-3 flex items-center justify-between">
                  <div className="space-y-0.5 min-w-0">
                    <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider truncate">Debit Notes (Deduction)</p>
                    <p className="text-base sm:text-lg font-bold font-mono text-red-600 dark:text-red-400 truncate">
                      ₹{summaryStats.totalDebit.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                    </p>
                    <p className="text-[10px] text-muted-foreground truncate">Reduces vendor liability</p>
                  </div>
                  <div className="h-8 w-8 rounded-md bg-red-500/10 flex items-center justify-center text-red-600 shrink-0 ml-2">
                    <ArrowDownLeft className="h-4 w-4" />
                  </div>
                </div>

                {/* Credit Notes */}
                <div className="border border-border/70 rounded-md bg-muted/20 dark:bg-muted/10 p-2.5 sm:p-3 flex items-center justify-between">
                  <div className="space-y-0.5 min-w-0">
                    <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider truncate">Credit Notes (Addition)</p>
                    <p className="text-base sm:text-lg font-bold font-mono text-emerald-600 dark:text-emerald-400 truncate">
                      ₹{summaryStats.totalCredit.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                    </p>
                    <p className="text-[10px] text-muted-foreground truncate">Increases vendor liability</p>
                  </div>
                  <div className="h-8 w-8 rounded-md bg-emerald-500/10 flex items-center justify-center text-emerald-600 shrink-0 ml-2">
                    <ArrowUpRight className="h-4 w-4" />
                  </div>
                </div>

                {/* Net Liability */}
                <div className="border border-border/70 rounded-md bg-muted/20 dark:bg-muted/10 p-2.5 sm:p-3 flex items-center justify-between">
                  <div className="space-y-0.5 min-w-0">
                    <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider truncate">Net Liability Adjustment</p>
                    <p className={`text-base sm:text-lg font-bold font-mono truncate ${summaryStats.netAdjustments >= 0 ? 'text-primary' : 'text-amber-600'}`}>
                      ₹{Math.abs(summaryStats.netAdjustments).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                    </p>
                    <p className="text-[10px] text-muted-foreground truncate">
                      {summaryStats.netAdjustments >= 0 ? "Net deduction from bills" : "Net addition to bills"}
                    </p>
                  </div>
                  <div className="h-8 w-8 rounded-md bg-primary/10 flex items-center justify-center text-primary shrink-0 ml-2">
                    <Scale className="h-4 w-4" />
                  </div>
                </div>

                {/* Total Active Notes */}
                <div className="border border-border/70 rounded-md bg-muted/20 dark:bg-muted/10 p-2.5 sm:p-3 flex items-center justify-between">
                  <div className="space-y-0.5 min-w-0">
                    <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider truncate">Total Active Notes</p>
                    <p className="text-base sm:text-lg font-bold font-mono text-foreground truncate">{summaryStats.activeCount}</p>
                    <p className="text-[10px] text-muted-foreground truncate">{summaryStats.count} total records tracked</p>
                  </div>
                  <div className="h-8 w-8 rounded-md bg-muted flex items-center justify-center text-muted-foreground shrink-0 ml-2">
                    <FileText className="h-4 w-4" />
                  </div>
                </div>
              </div>

              {/* Action Toolbar: Search + Dropdown filters + Action Buttons */}
              <div className="border-t border-border/60 pt-2.5 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
                <div className="flex flex-1 flex-wrap items-center gap-2">
                  <div className="relative flex-1 min-w-[200px] max-w-sm">
                    <Search className="h-3.5 w-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
                    <Input 
                      placeholder="Search Note #, Invoice #, Vendor, Reason..."
                      className="pl-8 text-xs bg-background h-8"
                      value={searchQuery}
                      onChange={(e) => {
                        setSearchQuery(e.target.value);
                        setCurrentPage(1);
                      }}
                    />
                  </div>

                  {/* Filter by Type (shown when not locked by URL) */}
                  {!isDebitOnly && !isCreditOnly && (
                    <Select value={filterType} onValueChange={(val: any) => { setFilterType(val); setCurrentPage(1); }}>
                      <SelectTrigger className="w-[140px] h-8 text-xs bg-background">
                        <SelectValue placeholder="All Note Types" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="ALL" className="text-xs">All Note Types</SelectItem>
                        <SelectItem value="DEBIT_NOTE" className="text-xs">Debit Notes Only</SelectItem>
                        <SelectItem value="CREDIT_NOTE" className="text-xs">Credit Notes Only</SelectItem>
                      </SelectContent>
                    </Select>
                  )}

                  {/* Filter by Status */}
                  <Select value={filterStatus} onValueChange={(val: any) => { setFilterStatus(val); setCurrentPage(1); }}>
                    <SelectTrigger className="w-[120px] h-8 text-xs bg-background">
                      <SelectValue placeholder="All Status" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ALL" className="text-xs">All Status</SelectItem>
                      <SelectItem value="Active" className="text-xs">Active</SelectItem>
                      <SelectItem value="Cancelled" className="text-xs">Cancelled</SelectItem>
                    </SelectContent>
                  </Select>

                  {(searchQuery || filterType !== (isDebitOnly ? "DEBIT_NOTE" : isCreditOnly ? "CREDIT_NOTE" : "ALL") || filterStatus !== "ALL") && (
                    <Button 
                      variant="ghost" 
                      size="sm" 
                      className="h-8 text-xs text-muted-foreground hover:text-foreground"
                      onClick={() => {
                        setSearchQuery("");
                        if (!isDebitOnly && !isCreditOnly) setFilterType("ALL");
                        setFilterStatus("ALL");
                        setCurrentPage(1);
                      }}
                    >
                      <RotateCcw className="h-3.5 w-3.5 mr-1" />
                      Reset
                    </Button>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
                  {!isCreditOnly && (
                    <Button 
                      size="sm" 
                      variant="outline" 
                      className="h-8 text-xs border-red-300 text-red-700 hover:bg-red-50 dark:border-red-900 dark:text-red-300 font-semibold gap-1.5 shadow-xs"
                      onClick={() => {
                        resetForm();
                        setNoteType("DEBIT_NOTE");
                        setIsCreateOpen(true);
                      }}
                    >
                      <ArrowDownLeft className="h-3.5 w-3.5 text-red-600" />
                      New Debit Note
                    </Button>
                  )}
                  {!isDebitOnly && (
                    <Button 
                      size="sm" 
                      className="h-8 text-xs bg-primary text-primary-foreground shadow-xs font-semibold gap-1.5"
                      onClick={() => {
                        resetForm();
                        setNoteType("CREDIT_NOTE");
                        setIsCreateOpen(true);
                      }}
                    >
                      <ArrowUpRight className="h-3.5 w-3.5 text-emerald-400" />
                      New Credit Note
                    </Button>
                  )}
                </div>
              </div>
            </div>

            {/* Notes Data Table Card */}
            <div className="rounded-md border border-border bg-card overflow-hidden shadow-xs">
              

              <div className="overflow-x-auto overflow-y-auto max-h-[600px]">
                <Table className="border-collapse border-b border-border min-w-[1050px]">
                  <TableHeader className="bg-muted/90 backdrop-blur-xs border-b border-border sticky top-0 z-10">
                    <TableRow className="border-b border-border text-[11px] font-bold uppercase tracking-wider text-black dark:text-zinc-100 [&_th]:text-black dark:[&_th]:text-zinc-100 [&_th]:font-bold whitespace-nowrap">
                      <TableHead className="py-2 px-2.5 border-r border-border text-center w-12 text-black dark:text-zinc-100 font-bold">
                        S.No
                      </TableHead>
                      <TableHead className="py-2 px-3 border-r border-border text-black dark:text-zinc-100 font-bold w-[140px]">
                        <ColumnFilterHeader
                          label="Note Number"
                          columnKey="note_no"
                          options={Array.from(new Set(notes.map(n => n.note_no).filter(Boolean)))}
                          state={colFilters}
                          onStateChange={handleColFilterChange}
                          className="text-black dark:text-zinc-100 font-bold"
                        />
                      </TableHead>
                      <TableHead className="py-2 px-3 border-r border-border text-black dark:text-zinc-100 font-bold w-[110px]">
                        <ColumnFilterHeader
                          label="Type"
                          columnKey="note_type"
                          options={["Debit Note", "Credit Note"]}
                          state={colFilters}
                          onStateChange={handleColFilterChange}
                          className="text-black dark:text-zinc-100 font-bold"
                        />
                      </TableHead>
                      <TableHead className="py-2 px-3 border-r border-border text-black dark:text-zinc-100 font-bold w-[100px]">
                        <ColumnFilterHeader
                          label="Date"
                          columnKey="note_date"
                          options={Array.from(new Set(notes.map(n => n.note_date).filter(Boolean)))}
                          state={colFilters}
                          onStateChange={handleColFilterChange}
                          className="text-black dark:text-zinc-100 font-bold"
                        />
                      </TableHead>
                      <TableHead className="py-2 px-3 border-r border-border text-black dark:text-zinc-100 font-bold w-[130px]">
                        <ColumnFilterHeader
                          label="Linked Invoice"
                          columnKey="invoice_number"
                          options={Array.from(new Set(notes.map(n => n.invoice_number).filter(Boolean)))}
                          state={colFilters}
                          onStateChange={handleColFilterChange}
                          className="text-black dark:text-zinc-100 font-bold"
                        />
                      </TableHead>
                      <TableHead className="py-2 px-3 border-r border-border text-black dark:text-zinc-100 font-bold">
                        <ColumnFilterHeader
                          label="Vendor / Supplier"
                          columnKey="vendor_name"
                          options={Array.from(new Set(notes.map(n => n.vendor_name).filter(Boolean)))}
                          state={colFilters}
                          onStateChange={handleColFilterChange}
                          className="text-black dark:text-zinc-100 font-bold"
                        />
                      </TableHead>
                      <TableHead className="py-2 px-3 border-r border-border text-black dark:text-zinc-100 font-bold">
                        <ColumnFilterHeader
                          label="Reason"
                          columnKey="reason"
                          options={Array.from(new Set(notes.map(n => n.reason).filter(Boolean)))}
                          state={colFilters}
                          onStateChange={handleColFilterChange}
                          className="text-black dark:text-zinc-100 font-bold"
                        />
                      </TableHead>
                      <TableHead className="py-2 px-3 border-r border-border text-right text-black dark:text-zinc-100 font-bold">
                        <div className="flex justify-end">
                          <ColumnFilterHeader
                            label="Taxable (₹)"
                            columnKey="taxable_amount"
                            state={colFilters}
                            onStateChange={handleColFilterChange}
                            className="text-black dark:text-zinc-100 font-bold justify-end"
                          />
                        </div>
                      </TableHead>
                      <TableHead className="py-2 px-3 border-r border-border text-right text-black dark:text-zinc-100 font-bold">
                        <div className="flex justify-end">
                          <ColumnFilterHeader
                            label="GST (₹)"
                            columnKey="gst_amount"
                            state={colFilters}
                            onStateChange={handleColFilterChange}
                            className="text-black dark:text-zinc-100 font-bold justify-end"
                          />
                        </div>
                      </TableHead>
                      <TableHead className="py-2 px-3 border-r border-border text-right text-black dark:text-zinc-100 font-bold">
                        <div className="flex justify-end">
                          <ColumnFilterHeader
                            label="Total (₹)"
                            columnKey="total_amount"
                            state={colFilters}
                            onStateChange={handleColFilterChange}
                            className="text-black dark:text-zinc-100 font-bold justify-end"
                          />
                        </div>
                      </TableHead>
                      <TableHead className="py-2 px-3 border-r border-border text-center w-[100px] text-black dark:text-zinc-100 font-bold">
                        <div className="flex justify-center">
                          <ColumnFilterHeader
                            label="Status"
                            columnKey="status"
                            options={["Active", "Cancelled"]}
                            state={colFilters}
                            onStateChange={handleColFilterChange}
                            className="text-black dark:text-zinc-100 font-bold"
                          />
                        </div>
                      </TableHead>
                      <TableHead className="py-2 px-3 text-right w-[90px] text-black dark:text-zinc-100 font-bold">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {isNotesLoading ? (
                      <TableRow>
                        <TableCell colSpan={12} className="h-32 text-center text-xs text-muted-foreground">
                          Loading notes records...
                        </TableCell>
                      </TableRow>
                    ) : paginatedNotes.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={12} className="h-32 text-center text-xs text-muted-foreground">
                          No credit or debit notes found matching criteria.
                        </TableCell>
                      </TableRow>
                    ) : (
                      paginatedNotes.map((note, index) => {
                        const isDebit = note.note_type === "DEBIT_NOTE";
                        const isCancelled = note.status === "Cancelled";

                        return (
                          <TableRow key={note.id || note.note_no} className={`border-b border-border/70 hover:bg-muted/10 text-xs ${isCancelled ? 'opacity-60 bg-muted/10' : ''}`}>
                            {/* S.No */}
                            <TableCell className="py-2 px-2.5 text-center font-mono text-xs text-muted-foreground border-r border-border">
                              {startIndex + index + 1}
                            </TableCell>

                            <TableCell className="py-2 px-3 border-r border-border font-mono font-medium text-foreground whitespace-nowrap">
                              {note.note_no}
                            </TableCell>

                            <TableCell className="py-2 px-3 border-r border-border">
                              <span
                                className={`inline-flex items-center justify-center gap-1 rounded-md text-[10px] px-2 py-0.5 font-semibold select-none pointer-events-none transition-none shadow-none ${
                                  isDebit 
                                    ? "bg-red-500/10 text-red-700 border border-red-200 dark:border-red-900 dark:text-red-400" 
                                    : "bg-emerald-500/10 text-emerald-700 border border-emerald-200 dark:border-emerald-900 dark:text-emerald-400"
                                }`}
                              >
                                {isDebit ? "Debit Note" : "Credit Note"}
                              </span>
                            </TableCell>

                            <TableCell className="py-2 px-3 border-r border-border text-muted-foreground whitespace-nowrap">
                              {formatDateDMY(note.note_date)}
                            </TableCell>

                            <TableCell className="py-2 px-3 border-r border-border">
                              <span className="font-mono text-primary font-medium">{note.invoice_number}</span>
                              {note.po_number && (
                                <span className="block text-[10px] text-muted-foreground font-mono">PO: {note.po_number}</span>
                              )}
                            </TableCell>

                            <TableCell className="py-2 px-3 border-r border-border">
                              <p className="font-medium text-foreground truncate max-w-[200px]">{note.vendor_name}</p>
                            </TableCell>

                            <TableCell className="py-2 px-3 border-r border-border">
                              <span className="inline-block px-1.5 py-0.5 rounded-xs bg-muted text-[11px] font-medium text-foreground pointer-events-none select-none">
                                {note.reason}
                              </span>
                            </TableCell>

                            <TableCell className="py-2 px-3 border-r border-border text-right font-mono">
                              ₹{Number(note.taxable_amount || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                            </TableCell>

                            <TableCell className="py-2 px-3 border-r border-border text-right font-mono text-muted-foreground">
                              ₹{(Number(note.cgst_amount || 0) + Number(note.sgst_amount || 0)).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                            </TableCell>

                            <TableCell className="py-2 px-3 border-r border-border text-right font-mono font-semibold whitespace-nowrap">
                              <span className={isDebit ? "text-red-600 dark:text-red-400" : "text-emerald-600 dark:text-emerald-400"}>
                                {isDebit ? "-" : "+"}₹{Number(note.total_amount || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                              </span>
                            </TableCell>

                            <TableCell className="py-2 px-3 border-r border-border text-center">
                              <span
                                className={`inline-flex items-center justify-center gap-1 rounded-md text-[10px] px-2 py-0.5 font-semibold select-none pointer-events-none transition-none shadow-none ${
                                  isCancelled
                                    ? "bg-muted text-muted-foreground border border-border"
                                    : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30"
                                }`}
                              >
                                {note.status || "Active"}
                              </span>
                            </TableCell>

                            <TableCell className="py-2 px-3 text-right">
                              <div className="flex items-center justify-end gap-1">
                                <Button 
                                  variant="ghost" 
                                  size="sm"
                                  className="h-7 w-7 p-0 text-slate-500 hover:text-primary hover:bg-slate-100 dark:hover:bg-slate-800"
                                  title="View Note Slip"
                                  onClick={() => setSelectedNoteForView(note)}
                                >
                                  <Eye className="h-3.5 w-3.5" />
                                </Button>
                                {!isCancelled && (
                                  <Button 
                                    variant="ghost" 
                                    size="sm"
                                    className="h-7 w-7 p-0 text-red-500 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950/30"
                                    title="Cancel / Void Note"
                                    onClick={() => handleCancelNote(note)}
                                  >
                                    <RotateCcw className="h-3.5 w-3.5" />
                                  </Button>
                                )}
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
                    Showing {filteredNotes.length === 0 ? 0 : startIndex + 1} to{" "}
                    {Math.min(startIndex + rowsPerPage, filteredNotes.length)} of {filteredNotes.length} entries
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
          /* Create Form View on the Same Page with Back Option */
          <div className="space-y-3">
            {/* Top Back Navigation Bar */}
            <div className="flex items-center justify-between gap-3 p-3 bg-card border border-border rounded-md shadow-xs">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setIsCreateOpen(false);
                  resetForm();
                }}
                className="gap-1.5 h-8 text-xs font-semibold"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Back to Notes Registry
              </Button>
              <div className="flex items-center gap-2">
                {noteType === "DEBIT_NOTE" ? (
                  <span className="text-xs font-semibold text-red-600 flex items-center gap-1">
                    <ArrowDownLeft className="h-4 w-4" /> Issue Supplier Debit Note
                  </span>
                ) : (
                  <span className="text-xs font-semibold text-emerald-600 flex items-center gap-1">
                    <ArrowUpRight className="h-4 w-4" /> Record Supplier Credit Note
                  </span>
                )}
              </div>
            </div>

            {/* Form Card */}
            <Card className="border border-border rounded-md bg-card shadow-xs">
              <CardContent className="p-4 sm:p-5">
                <form onSubmit={handleSubmit} className="space-y-4 pt-2 text-xs">
            
            {/* Note Type Switcher */}
            <div className="grid grid-cols-2 gap-3 p-1 bg-muted/40 rounded-md border border-border/60">
              <button
                type="button"
                className={`py-2 px-3 text-xs font-semibold rounded-sm transition-all text-center flex items-center justify-center gap-1.5 ${
                  noteType === "DEBIT_NOTE"
                    ? "bg-card text-red-700 shadow-xs border border-red-200 dark:border-red-900"
                    : "text-muted-foreground hover:text-foreground"
                }`}
                onClick={() => setNoteType("DEBIT_NOTE")}
              >
                <ArrowDownLeft className="h-4 w-4 text-red-600" />
                Debit Note (Reduces Supplier Payable)
              </button>
              <button
                type="button"
                className={`py-2 px-3 text-xs font-semibold rounded-sm transition-all text-center flex items-center justify-center gap-1.5 ${
                  noteType === "CREDIT_NOTE"
                    ? "bg-card text-emerald-700 shadow-xs border border-emerald-200 dark:border-emerald-900"
                    : "text-muted-foreground hover:text-foreground"
                }`}
                onClick={() => setNoteType("CREDIT_NOTE")}
              >
                <ArrowUpRight className="h-4 w-4 text-emerald-600" />
                Credit Note (Increases Supplier Payable)
              </button>
            </div>

            {/* Row 1: Note Date & Linked Invoice */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label className="text-xs font-medium">Note Date *</Label>
                <Input 
                  type="date" 
                  value={noteDate} 
                  onChange={(e) => setNoteDate(e.target.value)} 
                  required 
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-medium">Linked Tax Invoice *</Label>
                <Select value={selectedInvoiceId} onValueChange={setSelectedInvoiceId} required>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue placeholder="Select Purchase Invoice..." />
                  </SelectTrigger>
                  <SelectContent className="max-h-60">
                    {invoices.map((inv) => (
                      <SelectItem key={inv.id || inv.invoice_number} value={inv.id || inv.invoice_number}>
                        {inv.invoice_number} — {inv.vendor_name} (₹{inv.total_invoice_value.toLocaleString("en-IN")})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Linked Invoice Info Card */}
            {selectedInvoice && (
              <div className="p-3 bg-muted/40 rounded-md border border-border/70 space-y-2 text-xs">
                <div className="flex items-center justify-between font-medium">
                  <span>Vendor: <strong className="text-foreground">{selectedInvoice.vendor_name}</strong></span>
                  <span>Invoice Total: <strong className="font-mono text-foreground">₹{selectedInvoice.total_invoice_value.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</strong></span>
                </div>
                <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                  <span>Invoice Date: {selectedInvoice.invoice_date}</span>
                  <span>PO Reference: {selectedInvoice.po_number || "None"}</span>
                </div>
              </div>
            )}

            {/* Row 2: Reason & Reference Document */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label className="text-xs font-medium">Reason for Note *</Label>
                <Select value={reason} onValueChange={(val: any) => setReason(val)}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Purchase Return">Purchase Return / Goods Rejected</SelectItem>
                    <SelectItem value="Rate Difference">Rate Difference / Price Correction</SelectItem>
                    <SelectItem value="Short Quantity">Short Quantity / Delivery Discrepancy</SelectItem>
                    <SelectItem value="Discount / Rebate">Post-Sale Discount / Volume Rebate</SelectItem>
                    <SelectItem value="Damaged Material">Damaged Material Settlement</SelectItem>
                    <SelectItem value="Other">Other Operational Adjustment</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-medium">Supporting Ref / Supplier Ref Doc</Label>
                <Input 
                  placeholder="e.g. Return Challan #, Vendor Ack #"
                  value={refDocNumber}
                  onChange={(e) => setRefDocNumber(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>
            </div>

            {/* Row 3: Taxable Amount & GST Rate */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <Label className="text-xs font-medium">Taxable Amount (₹) *</Label>
                <Input 
                  type="number"
                  step="0.01"
                  min="0.01"
                  placeholder="0.00"
                  value={taxableAmount || ""}
                  onChange={(e) => setTaxableAmount(parseFloat(e.target.value) || 0)}
                  required
                  className="h-9 text-xs font-mono font-semibold"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-medium">GST Rate</Label>
                <Select value={String(gstRate)} onValueChange={(val) => setGstRate(Number(val))}>
                  <SelectTrigger className="h-9 text-xs font-mono">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="0">0% (Exempt)</SelectItem>
                    <SelectItem value="5">5% (2.5% CGST + 2.5% SGST)</SelectItem>
                    <SelectItem value="12">12% (6% CGST + 6% SGST)</SelectItem>
                    <SelectItem value="18">18% (9% CGST + 9% SGST)</SelectItem>
                    <SelectItem value="28">28% (14% CGST + 14% SGST)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-medium">Total Note Amount (₹)</Label>
                <div className="h-9 px-3 rounded-md border border-border bg-muted/60 flex items-center justify-end font-mono font-bold text-sm text-foreground">
                  ₹{totalNoteAmount.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                </div>
              </div>
            </div>

            {/* GST Tax Breakdown Preview */}
            <div className="p-2.5 rounded-md bg-muted/30 border border-border/60 flex items-center justify-between text-[11px] font-mono">
              <span className="text-muted-foreground">CGST: ₹{cgstAmount.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</span>
              <span className="text-muted-foreground">SGST: ₹{sgstAmount.toLocaleString("en-IN", { minimumFractionDigits: 2 })}</span>
              <span className="font-semibold text-foreground">Total Tax: ₹{(cgstAmount + sgstAmount).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</span>
            </div>

            {/* Remarks */}
            <div className="space-y-1.5">
              <Label className="text-xs font-medium">Remarks / Description</Label>
              <Textarea 
                placeholder="Enter detailed reason and audit notes..."
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                rows={2}
                className="text-xs"
              />
            </div>

            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setIsCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={saveMutation.isPending} className="bg-primary text-primary-foreground">
                {saveMutation.isPending ? "Saving Note..." : "Save & Post Note"}
              </Button>
            </DialogFooter>

          </form>
              </CardContent>
            </Card>
          </div>
        )}

      </div>

      {/* 7. VIEW NOTE SLIP MODAL */}
      <Dialog open={!!selectedNoteForView} onOpenChange={(open) => !open && setSelectedNoteForView(null)}>
        <DialogContent className="max-w-xl bg-card border-border">
          {selectedNoteForView && (
            <div className="space-y-4 pt-1">
              <div className="border-b border-border pb-3 flex items-start justify-between">
                <div>
                  <h3 className="text-base font-bold text-foreground">
                    {selectedNoteForView.note_type === "DEBIT_NOTE" ? "DEBIT NOTE" : "CREDIT NOTE"}
                  </h3>
                  <p className="text-xs font-mono text-muted-foreground">{selectedNoteForView.note_no}</p>
                </div>
                <Badge 
                  variant="outline"
                  className={selectedNoteForView.note_type === "DEBIT_NOTE" ? "bg-red-50 text-red-700 border-red-300" : "bg-emerald-50 text-emerald-700 border-emerald-300"}
                >
                  {selectedNoteForView.note_type === "DEBIT_NOTE" ? "DEBIT NOTE" : "CREDIT NOTE"}
                </Badge>
              </div>

              {/* Note Details Grid */}
              <div className="grid grid-cols-2 gap-3 text-xs bg-muted/30 p-3 rounded-md border border-border/60">
                <div>
                  <span className="text-muted-foreground block text-[11px]">Note Date:</span>
                  <span className="font-medium text-foreground">{selectedNoteForView.note_date}</span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px]">Reason:</span>
                  <span className="font-semibold text-foreground">{selectedNoteForView.reason}</span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px]">Vendor / Supplier:</span>
                  <span className="font-medium text-foreground">{selectedNoteForView.vendor_name}</span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px]">Linked Invoice #:</span>
                  <span className="font-mono font-medium text-primary">{selectedNoteForView.invoice_number}</span>
                </div>
                {selectedNoteForView.po_number && (
                  <div>
                    <span className="text-muted-foreground block text-[11px]">PO Reference:</span>
                    <span className="font-mono text-foreground">{selectedNoteForView.po_number}</span>
                  </div>
                )}
                <div>
                  <span className="text-muted-foreground block text-[11px]">Status:</span>
                  <span className="font-medium text-foreground">{selectedNoteForView.status}</span>
                </div>
              </div>

              {/* Financial Breakdown Table */}
              <div className="border border-border/80 rounded-sm overflow-hidden text-xs">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/50 text-[11px]">
                      <TableHead>Description</TableHead>
                      <TableHead className="text-right">Amount (₹)</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    <TableRow>
                      <TableCell>Taxable Base Amount</TableCell>
                      <TableCell className="text-right font-mono">
                        ₹{Number(selectedNoteForView.taxable_amount || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                      </TableCell>
                    </TableRow>
                    <TableRow>
                      <TableCell>CGST Amount</TableCell>
                      <TableCell className="text-right font-mono">
                        ₹{Number(selectedNoteForView.cgst_amount || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                      </TableCell>
                    </TableRow>
                    <TableRow>
                      <TableCell>SGST Amount</TableCell>
                      <TableCell className="text-right font-mono">
                        ₹{Number(selectedNoteForView.sgst_amount || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                      </TableCell>
                    </TableRow>
                    <TableRow className="bg-muted/40 font-bold">
                      <TableCell>Total Note Value</TableCell>
                      <TableCell className="text-right font-mono text-sm">
                        ₹{Number(selectedNoteForView.total_amount || 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                      </TableCell>
                    </TableRow>
                  </TableBody>
                </Table>
              </div>

              {selectedNoteForView.remarks && (
                <div className="text-xs p-2.5 bg-muted/20 rounded-md border border-border/50">
                  <span className="font-semibold text-muted-foreground block text-[11px]">Narration / Remarks:</span>
                  <p className="mt-0.5 text-foreground">{selectedNoteForView.remarks}</p>
                </div>
              )}

              {/* Signatory Footnote */}
              <div className="pt-6 grid grid-cols-2 text-center text-[10px] text-muted-foreground border-t border-border">
                <div>
                  <p className="h-8"></p>
                  <p className="border-t border-border/60 pt-1 font-medium">Prepared By</p>
                </div>
                <div>
                  <p className="h-8"></p>
                  <p className="border-t border-border/60 pt-1 font-medium">Authorized Signatory</p>
                </div>
              </div>

              <DialogFooter className="pt-2">
                <Button variant="outline" size="sm" onClick={() => window.print()} className="gap-1.5">
                  <Printer className="h-3.5 w-3.5" />
                  Print Note Slip
                </Button>
                <Button size="sm" onClick={() => setSelectedNoteForView(null)}>
                  Close
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

    </div>
  );
}

export default CreditDebitNotesPage;
