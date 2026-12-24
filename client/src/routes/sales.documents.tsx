import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState, useMemo, useEffect, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";
import { StatCard } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "sonner";
import {
  FileText,
  FileCheck,
  Truck,
  HardHat,
  ShieldCheck,
  Upload,
  Download,
  Eye,
  Search,
  Plus,
  Building2,
  Layers,
  Trash2,
  Phone,
  Mail,
  FolderArchive,
  Paperclip,
  Check,
  Info,
  Loader2,
} from "lucide-react";

export const Route = createFileRoute("/sales/documents")({
  head: () => ({
    meta: [
      { title: "Order Documents & Reports · VME Precast ERP" },
      { name: "description", content: "Store & track Proof of Order Confirmation, Dispatch Reports, and Erection Signoffs linked to Quotations and Client Details." },
    ],
  }),
  component: SalesDocumentsPage,
});

export type DocumentCategory =
  | "ORDER_CONFIRMATION"
  | "DISPATCH_REPORT"
  | "ERECTION_REPORT"
  | "QA_QC_REPORT"
  | "OTHER";

export interface SalesOrderDocument {
  id: string;
  quotation_id?: string;
  quote_no: string;
  customer_name: string;
  contact_person?: string;
  phone?: string;
  email?: string;
  project_title?: string;
  project_code?: string;
  converted_ref_no?: string;
  quoted_amount?: number;

  category: DocumentCategory;
  sub_type: string;
  title: string;
  document_ref_no?: string;

  file_name: string;
  file_size_kb: number;
  file_type: "pdf" | "image" | "spreadsheet" | "document";
  file_data_url?: string;

  status: "Verified" | "Pending Verification" | "Requires Action";
  verified_by?: string;
  verified_at?: string;

  document_date: string;
  uploaded_by: string;
  created_at: string;
  notes?: string;
}

function formatINR(val?: number): string {
  if (val === undefined || isNaN(val)) return "₹0";
  return "₹" + Math.round(val).toLocaleString("en-IN");
}

function SalesDocumentsPage() {
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategoryTab, setSelectedCategoryTab] = useState<string>("ALL");
  const [selectedQuoteFilter, setSelectedQuoteFilter] = useState<string>("all");
  const [selectedStatusFilter, setSelectedStatusFilter] = useState<string>("all");

  // Modal States
  const [uploadDialogOpen, setUploadDialogOpen] = useState(false);
  const [previewDoc, setPreviewDoc] = useState<SalesOrderDocument | null>(null);

  // Upload Form State
  const [formQuoteNo, setFormQuoteNo] = useState("");
  const [formCustomerName, setFormCustomerName] = useState("");
  const [formContactPerson, setFormContactPerson] = useState("");
  const [formPhone, setFormPhone] = useState("");
  const [formEmail, setFormEmail] = useState("");
  const [formProjectTitle, setFormProjectTitle] = useState("");
  const [formQuotedAmount, setFormQuotedAmount] = useState<number>(0);
  const [formCategory, setFormCategory] = useState<DocumentCategory>("ORDER_CONFIRMATION");
  const [formSubType, setFormSubType] = useState("Customer Purchase Order");
  const [formTitle, setFormTitle] = useState("");
  const [formRefNo, setFormRefNo] = useState("");
  const [formDate, setFormDate] = useState(new Date().toISOString().split("T")[0]);
  const [formUploadedBy, setFormUploadedBy] = useState("Sales Coordinator");
  const [formStatus, setFormStatus] = useState<"Verified" | "Pending Verification">("Verified");
  const [formNotes, setFormNotes] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [selectedFile, setSelectedFile] = useState<{
    name: string;
    sizeKb: number;
    type: "pdf" | "image" | "spreadsheet" | "document";
    dataUrl?: string;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Fetch Sales Quotes from Supabase
  const salesQuotesQuery = useQuery({
    queryKey: ["sales_quotes_for_documents"],
    queryFn: async () => {
      try {
        const { data, error } = await (supabase as any)
          .from("sales_quotes")
          .select("*")
          .order("quote_date", { ascending: false });
        if (error || !data) return [];
        return (data as any[]).map((q) => {
          let meta: any = {};
          if (q.notes && typeof q.notes === "string" && q.notes.trim().startsWith("{")) {
            try {
              meta = JSON.parse(q.notes);
            } catch {}
          }
          return {
            ...q,
            customer_name: q.customer_name || meta.customer_name || "Client Company",
            contact_person: meta.contact_person || "",
            phone: meta.phone || "",
            email: meta.email || "",
            product_name: meta.product_name || meta.project_title || q.product_name || "Precast Structure",
            total_amount: Number(q.total_amount || q.quote_amount || 0),
            meta,
          };
        });
      } catch {
        return [];
      }
    },
  });

  const quotesList = salesQuotesQuery.data || [];

  // Combined quotes list dynamically fetched from database
  const allAvailableQuotes = useMemo(() => {
    const quoteMap = new Map<string, any>();

    // Merge fetched quotes from database
    quotesList.forEach((q: any) => {
      const qNo = q.quote_no || (q.id ? `QUO-${q.id.slice(0, 6)}` : "");
      if (!qNo) return;
      quoteMap.set(qNo, {
        quote_no: qNo,
        customer_name: q.customer_name || "Client Company",
        contact_person: q.contact_person || "",
        phone: q.phone || "",
        email: q.email || "",
        product_name: q.product_name || "Precast Product",
        total_amount: Number(q.total_amount || 0),
        project_code: q.project_code || "",
        converted_ref_no: q.converted_ref_no || "",
        quotation_type: q.quotation_type || "EX_FACTORY",
      });
    });

    return Array.from(quoteMap.values());
  }, [quotesList]);

  // Fetch Sales Order Documents from Supabase Database
  const documentsQuery = useQuery({
    queryKey: ["sales_order_documents_list"],
    queryFn: async () => {
      try {
        const { data, error } = await (supabase as any)
          .from("sales_order_documents")
          .select("*")
          .order("created_at", { ascending: false });

        if (!error && data) {
          return data as SalesOrderDocument[];
        }
      } catch (e) {
        console.warn("Supabase fetch sales_order_documents warning:", e);
      }
      return [];
    },
  });

  const documents = documentsQuery.data || [];

  // Selected Quotation Profile Info
  const selectedQuoteInfo = useMemo(() => {
    if (selectedQuoteFilter === "all") return null;
    return allAvailableQuotes.find((q) => q.quote_no === selectedQuoteFilter) || null;
  }, [selectedQuoteFilter, allAvailableQuotes]);

  // Document Counts & Stats
  const stats = useMemo(() => {
    const total = documents.length;
    const orderConf = documents.filter((d) => d.category === "ORDER_CONFIRMATION").length;
    const dispatch = documents.filter((d) => d.category === "DISPATCH_REPORT").length;
    const erection = documents.filter((d) => d.category === "ERECTION_REPORT").length;
    const verified = documents.filter((d) => d.status === "Verified").length;
    const pending = documents.filter((d) => d.status !== "Verified").length;

    return { total, orderConf, dispatch, erection, verified, pending };
  }, [documents]);

  // Filtered Documents
  const filteredDocuments = useMemo(() => {
    return documents.filter((doc) => {
      // 1. Quote Filter
      if (selectedQuoteFilter !== "all" && doc.quote_no !== selectedQuoteFilter) {
        return false;
      }

      // 2. Category Tab Filter
      if (selectedCategoryTab !== "ALL" && doc.category !== selectedCategoryTab) {
        return false;
      }

      // 3. Status Filter
      if (selectedStatusFilter !== "all" && doc.status !== selectedStatusFilter) {
        return false;
      }

      // 4. Search Query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchTitle = doc.title.toLowerCase().includes(q);
        const matchRef = (doc.document_ref_no || "").toLowerCase().includes(q);
        const matchQuote = doc.quote_no.toLowerCase().includes(q);
        const matchCust = doc.customer_name.toLowerCase().includes(q);
        const matchFile = doc.file_name.toLowerCase().includes(q);
        const matchSub = doc.sub_type.toLowerCase().includes(q);
        if (!matchTitle && !matchRef && !matchQuote && !matchCust && !matchFile && !matchSub) {
          return false;
        }
      }

      return true;
    });
  }, [documents, selectedQuoteFilter, selectedCategoryTab, selectedStatusFilter, searchQuery]);

  // Handle Quotation Selection in Upload Form
  const handleFormQuoteChange = (qNo: string) => {
    setFormQuoteNo(qNo);
    const matched = allAvailableQuotes.find((q) => q.quote_no === qNo);
    if (matched) {
      setFormCustomerName(matched.customer_name || "");
      setFormContactPerson(matched.contact_person || "");
      setFormPhone(matched.phone || "");
      setFormEmail(matched.email || "");
      setFormProjectTitle(matched.product_name || "");
      setFormQuotedAmount(matched.total_amount || 0);
    }
  };

  // Pre-fill modal with active quote if one is selected
  const openUploadModal = () => {
    if (selectedQuoteFilter !== "all" && selectedQuoteInfo) {
      handleFormQuoteChange(selectedQuoteInfo.quote_no);
    } else if (allAvailableQuotes.length > 0) {
      handleFormQuoteChange(allAvailableQuotes[0].quote_no);
    } else {
      setFormQuoteNo("");
      setFormCustomerName("");
      setFormContactPerson("");
      setFormPhone("");
      setFormEmail("");
      setFormProjectTitle("");
      setFormQuotedAmount(0);
    }
    setFormTitle("");
    setFormRefNo("");
    setFormNotes("");
    setSelectedFile(null);
    setUploadDialogOpen(true);
  };

  const MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024; // 25 MB

  // Handle File Input Selection
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > MAX_FILE_SIZE_BYTES) {
      toast.error(`File size (${(file.size / (1024 * 1024)).toFixed(1)} MB) exceeds maximum allowed limit of 25 MB.`);
      if (fileInputRef.current) fileInputRef.current.value = "";
      return;
    }

    const ext = file.name.split(".").pop()?.toLowerCase() || "";
    let type: "pdf" | "image" | "spreadsheet" | "document" = "document";
    if (ext === "pdf") type = "pdf";
    else if (["jpg", "jpeg", "png", "webp"].includes(ext)) type = "image";
    else if (["xls", "xlsx", "csv"].includes(ext)) type = "spreadsheet";

    const sizeKb = Math.round(file.size / 1024);

    const reader = new FileReader();
    reader.onload = () => {
      setSelectedFile({
        name: file.name,
        sizeKb,
        type,
        dataUrl: reader.result as string,
      });
      if (!formTitle) {
        setFormTitle(file.name.replace(/\.[^/.]+$/, "").replace(/[-_]/g, " "));
      }
    };
    reader.readAsDataURL(file);
  };

  // Submit Upload Form (Saves to Supabase Database)
  const handleSaveDocument = async () => {
    if (!formQuoteNo) {
      toast.error("Please select a Quotation ID.");
      return;
    }
    if (!formCustomerName) {
      toast.error("Please provide Client / Company Name.");
      return;
    }
    if (!formTitle) {
      toast.error("Please enter a Document Title.");
      return;
    }

    setIsSaving(true);
    const matchedQuote = allAvailableQuotes.find((q) => q.quote_no === formQuoteNo);
    const docId = typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : undefined;

    const newDoc: any = {
      quote_no: formQuoteNo,
      customer_name: formCustomerName,
      contact_person: formContactPerson,
      phone: formPhone,
      email: formEmail,
      project_title: formProjectTitle,
      project_code: matchedQuote?.project_code || "",
      converted_ref_no: matchedQuote?.converted_ref_no || "",
      quoted_amount: formQuotedAmount,
      category: formCategory,
      sub_type: formSubType,
      title: formTitle,
      document_ref_no: formRefNo || `REF-${Math.floor(1000 + Math.random() * 9000)}`,
      file_name: selectedFile?.name || `${formTitle.replace(/\s+/g, "_")}.pdf`,
      file_size_kb: selectedFile?.sizeKb || 1250,
      file_type: selectedFile?.type || "pdf",
      file_data_url: selectedFile?.dataUrl,
      status: formStatus,
      verified_by: formStatus === "Verified" ? formUploadedBy : undefined,
      verified_at: formStatus === "Verified" ? new Date().toISOString() : undefined,
      document_date: formDate,
      uploaded_by: formUploadedBy,
      notes: formNotes,
    };

    if (docId) {
      newDoc.id = docId;
    }

    try {
      const { data, error } = await (supabase as any)
        .from("sales_order_documents")
        .insert([newDoc])
        .select();

      if (error) {
        console.error("Supabase insert error:", error);
        toast.error(`Database error: ${error.message || "Could not save document"}`);
      } else {
        await documentsQuery.refetch();
        toast.success(`Document "${newDoc.title}" stored in database & linked to ${newDoc.quote_no}!`);
        setUploadDialogOpen(false);
      }
    } catch (e: any) {
      console.error("Supabase insert exception:", e);
      toast.error(`Save exception: ${e?.message || "Unknown error"}`);
    } finally {
      setIsSaving(false);
    }
  };

  // Toggle Verification Status (Updates Supabase Database)
  const handleToggleVerification = async (docId: string) => {
    const targetDoc = documents.find((d) => d.id === docId);
    if (!targetDoc) return;

    const nextStatus = targetDoc.status === "Verified" ? "Pending Verification" : "Verified";
    const verifiedBy = nextStatus === "Verified" ? "Quality & Billing Officer" : undefined;
    const verifiedAt = nextStatus === "Verified" ? new Date().toISOString().replace("T", " ").slice(0, 16) : undefined;

    try {
      await (supabase as any)
        .from("sales_order_documents")
        .update({
          status: nextStatus,
          verified_by: verifiedBy,
          verified_at: verifiedAt,
        })
        .eq("id", docId);
    } catch (e) {
      console.warn("Supabase update exception:", e);
    }

    documentsQuery.refetch();
    toast.success("Document verification status updated in database.");
    if (previewDoc && previewDoc.id === docId) {
      setPreviewDoc((prev) => (prev ? { ...prev, status: nextStatus as any, verified_by: verifiedBy, verified_at: verifiedAt } : null));
    }
  };

  // Delete Document (Deletes from Supabase Database)
  const handleDeleteDocument = async (docId: string, title: string) => {
    if (confirm(`Are you sure you want to delete "${title}"?`)) {
      try {
        await (supabase as any)
          .from("sales_order_documents")
          .delete()
          .eq("id", docId);
      } catch (e) {
        console.warn("Supabase delete exception:", e);
      }

      documentsQuery.refetch();
      toast.info(`Document "${title}" removed from database.`);
      if (previewDoc?.id === docId) setPreviewDoc(null);
    }
  };

  // Download Document Helper
  const handleDownload = (doc: SalesOrderDocument) => {
    if (doc.file_data_url) {
      const a = document.createElement("a");
      a.href = doc.file_data_url;
      a.download = doc.file_name;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      toast.success(`Downloading ${doc.file_name}`);
    } else {
      // Simulate file download
      const blob = new Blob([
        `--- OFFICIAL PRECAST EXECUTION RECORD ---\nDocument Title: ${doc.title}\nQuotation ID: ${doc.quote_no}\nClient: ${doc.customer_name}\nProject: ${doc.project_title || "Precast Element"}\nDocument Category: ${doc.category}\nSub-Type: ${doc.sub_type}\nRef No: ${doc.document_ref_no || "-"}\nDate: ${doc.document_date}\nVerification Status: ${doc.status}\nNotes: ${doc.notes || "-"}`
      ], { type: "text/plain" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${doc.file_name.replace(/\.[^/.]+$/, "")}.txt`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast.success(`Exported document summary for ${doc.title}`);
    }
  };

  // Category Icon and Badge helper
  const getCategoryMeta = (cat: DocumentCategory) => {
    switch (cat) {
      case "ORDER_CONFIRMATION":
        return {
          label: "Proof of Order Confirmation",
          badgeClass: "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300 border-blue-300 dark:border-blue-800",
          icon: FileCheck,
          color: "text-blue-600"
        };
      case "DISPATCH_REPORT":
        return {
          label: "Dispatch Report & Logistics",
          badgeClass: "bg-purple-100 text-purple-800 dark:bg-purple-950 dark:text-purple-300 border-purple-300 dark:border-purple-800",
          icon: Truck,
          color: "text-purple-600"
        };
      case "ERECTION_REPORT":
        return {
          label: "Erection Report & Site Handover",
          badgeClass: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 border-amber-300 dark:border-amber-800",
          icon: HardHat,
          color: "text-amber-600"
        };
      case "QA_QC_REPORT":
        return {
          label: "QC & Testing Report",
          badgeClass: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800",
          icon: ShieldCheck,
          color: "text-emerald-600"
        };
      default:
        return {
          label: "Other Document",
          badgeClass: "bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-300 border-slate-300 dark:border-slate-700",
          icon: FileText,
          color: "text-slate-600"
        };
    }
  };

  return (
    <div className="space-y-6 pb-12">
      {/* 1. Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-border pb-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 rounded-lg bg-primary/10 text-primary">
              <FolderArchive className="h-6 w-6" />
            </span>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-foreground flex items-center gap-2">
                Order & Execution Documents
                <Badge variant="outline" className="text-[10px] font-mono font-semibold bg-primary/5 text-primary border-primary/20">
                  Sales Module
                </Badge>
              </h1>
              <p className="text-xs text-muted-foreground mt-0.5">
                Centralized vault for Proof of Order Confirmations, Client POs, Dispatch Reports, and Site Erection Signoffs linked to Quotation IDs.
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <Button
            size="sm"
            onClick={openUploadModal}
            className="h-9 px-4 font-mono text-xs font-semibold uppercase tracking-wider bg-primary hover:bg-primary/90 text-primary-foreground shadow-sm flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" /> Upload Document
          </Button>
        </div>
      </div>

      {/* 2. Top Metric Stat Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        <StatCard label="Total Documents" value={stats.total} accent="primary" />
        <StatCard label="Order Confirmations" value={stats.orderConf} accent="accent" />
        <StatCard label="Dispatch Proofs" value={stats.dispatch} accent="primary" />
        <StatCard label="Erection Reports" value={stats.erection} accent="accent" />
        <StatCard label="Verified Ratio" value={`${stats.total > 0 ? Math.round((stats.verified / stats.total) * 100) : 100}%`} accent="green" />
      </div>

      {/* 3. Quotation Selector & Client Company Card */}
      <div className="bg-card border border-border rounded-lg shadow-sm p-4 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-border/60 pb-3">
          <div className="flex items-center gap-2">
            <Building2 className="w-4 h-4 text-primary" />
            <span className="text-xs font-bold uppercase tracking-wider text-foreground font-mono">
              Quotation & Client Profile Linkage
            </span>
          </div>

          <div className="flex items-center gap-2 w-full md:w-auto">
            <Label className="text-xs text-muted-foreground whitespace-nowrap">Filter by Quotation:</Label>
            <Select value={selectedQuoteFilter} onValueChange={setSelectedQuoteFilter}>
              <SelectTrigger className="h-8 text-xs font-mono w-full md:w-[320px]">
                <SelectValue placeholder="All Quotations" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Quotations & Projects ({documents.length} Docs)</SelectItem>
                {allAvailableQuotes.map((q) => {
                  const docCount = documents.filter((d) => d.quote_no === q.quote_no).length;
                  return (
                    <SelectItem key={q.quote_no} value={q.quote_no}>
                      <span className="font-bold text-primary mr-1">{q.quote_no}</span> · {q.customer_name} ({docCount} docs)
                    </SelectItem>
                  );
                })}
              </SelectContent>
            </Select>

            {selectedQuoteFilter !== "all" && (
              <Button
                variant="ghost"
                size="sm"
                className="h-8 text-xs text-muted-foreground hover:text-foreground"
                onClick={() => setSelectedQuoteFilter("all")}
              >
                Clear
              </Button>
            )}
          </div>
        </div>

        {/* Client Detail Summary Card (when a specific quote is filtered or selected) */}
        {selectedQuoteInfo ? (
          <div className="bg-muted/30 border border-primary/20 rounded-md p-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs font-mono">
            <div>
              <span className="text-[10px] text-muted-foreground uppercase font-semibold block font-sans">Client / Company</span>
              <span className="text-sm font-bold text-foreground block truncate">{selectedQuoteInfo.customer_name}</span>
              <span className="text-[11px] text-muted-foreground flex items-center gap-1 mt-0.5">
                <Mail className="w-3 h-3 text-primary/60" /> {selectedQuoteInfo.email || "No email on file"}
              </span>
            </div>

            <div>
              <span className="text-[10px] text-muted-foreground uppercase font-semibold block font-sans">Contact Person & Phone</span>
              <span className="text-sm font-medium text-foreground block">{selectedQuoteInfo.contact_person || "Procurement Officer"}</span>
              <span className="text-[11px] text-muted-foreground flex items-center gap-1 mt-0.5">
                <Phone className="w-3 h-3 text-emerald-600" /> {selectedQuoteInfo.phone || "No phone listed"}
              </span>
            </div>

            <div>
              <span className="text-[10px] text-muted-foreground uppercase font-semibold block font-sans">Quotation & Scope</span>
              <div className="flex items-center gap-1.5 mt-0.5">
                <span className="font-bold text-primary">{selectedQuoteInfo.quote_no}</span>
                <Badge variant="outline" className="text-[9px] font-mono py-0 px-1 bg-primary/10 text-primary border-primary/30">
                  {selectedQuoteInfo.quotation_type || "EX_FACTORY"}
                </Badge>
              </div>
              <span className="text-[11px] text-muted-foreground block truncate mt-0.5">
                {selectedQuoteInfo.product_name}
              </span>
            </div>

            <div>
              <span className="text-[10px] text-muted-foreground uppercase font-semibold block font-sans">Quoted Value & Status</span>
              <span className="text-sm font-bold text-emerald-700 dark:text-emerald-300 block">
                {formatINR(selectedQuoteInfo.total_amount)}
              </span>
              <span className="text-[10px] text-muted-foreground block mt-0.5">
                Ref: <strong className="text-foreground">{selectedQuoteInfo.converted_ref_no || selectedQuoteInfo.project_code || "Active Lead"}</strong>
              </span>
            </div>
          </div>
        ) : (
          <div className="bg-muted/15 rounded-md p-2.5 text-xs text-muted-foreground flex items-center justify-between flex-wrap gap-2">
            <span className="flex items-center gap-1.5">
              <Info className="w-4 h-4 text-primary" />
              Showing documents across all sales quotations. Select a quotation above to inspect client company details and linked orders.
            </span>
            <span className="font-mono text-[11px]">
              {documents.length} Total Registered Records
            </span>
          </div>
        )}
      </div>

      {/* 4. Document Category Filter Tabs, Search & Status Bar */}
      <div className="space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <Tabs value={selectedCategoryTab} onValueChange={setSelectedCategoryTab} className="w-full lg:w-auto">
            <TabsList className="bg-muted/60 p-1 rounded-md h-auto flex-wrap">
              <TabsTrigger value="ALL" className="text-xs font-mono py-1.5">
                All Documents ({documents.filter(d => selectedQuoteFilter === "all" || d.quote_no === selectedQuoteFilter).length})
              </TabsTrigger>
              <TabsTrigger value="ORDER_CONFIRMATION" className="text-xs font-mono py-1.5 flex items-center gap-1.5">
                <FileCheck className="w-3.5 h-3.5 text-blue-600" /> Order Proofs ({documents.filter(d => d.category === "ORDER_CONFIRMATION" && (selectedQuoteFilter === "all" || d.quote_no === selectedQuoteFilter)).length})
              </TabsTrigger>
              <TabsTrigger value="DISPATCH_REPORT" className="text-xs font-mono py-1.5 flex items-center gap-1.5">
                <Truck className="w-3.5 h-3.5 text-purple-600" /> Dispatch ({documents.filter(d => d.category === "DISPATCH_REPORT" && (selectedQuoteFilter === "all" || d.quote_no === selectedQuoteFilter)).length})
              </TabsTrigger>
              <TabsTrigger value="ERECTION_REPORT" className="text-xs font-mono py-1.5 flex items-center gap-1.5">
                <HardHat className="w-3.5 h-3.5 text-amber-600" /> Erection ({documents.filter(d => d.category === "ERECTION_REPORT" && (selectedQuoteFilter === "all" || d.quote_no === selectedQuoteFilter)).length})
              </TabsTrigger>
              <TabsTrigger value="QA_QC_REPORT" className="text-xs font-mono py-1.5 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" /> QC & Other
              </TabsTrigger>
            </TabsList>
          </Tabs>

          <div className="flex items-center gap-2 w-full lg:w-auto">
            <div className="relative flex-1 lg:w-72">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search title, ref no, quote, client..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-8 h-9 text-xs"
              />
            </div>

            <Select value={selectedStatusFilter} onValueChange={setSelectedStatusFilter}>
              <SelectTrigger className="h-9 text-xs font-mono w-[160px]">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Statuses</SelectItem>
                <SelectItem value="Verified">Verified Only</SelectItem>
                <SelectItem value="Pending Verification">Pending Only</SelectItem>
                <SelectItem value="Requires Action">Action Required</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* 5. Documents Table & Cards */}
        <div className="bg-card border border-border rounded-lg shadow-sm overflow-hidden">
          <div className="p-3 bg-muted/20 border-b border-border flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-primary" />
              <span className="text-xs font-bold uppercase tracking-wider text-foreground font-mono">
                Document Ledger ({filteredDocuments.length} Records)
              </span>
            </div>
            <span className="text-[11px] text-muted-foreground font-mono">
              Click eye icon to preview / view client details & download file
            </span>
          </div>

          {filteredDocuments.length === 0 ? (
            <div className="p-12 text-center space-y-3">
              <FolderArchive className="w-10 h-10 text-muted-foreground/40 mx-auto" />
              <div className="text-sm font-semibold text-foreground">No documents found matching filters.</div>
              <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                No proof of confirmation or dispatch/erection reports found for this quotation or search query. Click "Upload Document" to add one.
              </p>
              <Button size="sm" onClick={openUploadModal} className="mt-2 text-xs">
                <Plus className="w-3.5 h-3.5 mr-1" /> Upload First Document
              </Button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left whitespace-nowrap">
                <thead className="bg-muted/40 border-b border-border uppercase tracking-wider font-mono text-[10px] text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3">Document Title & Scope</th>
                    <th className="px-4 py-3">Category</th>
                    <th className="px-4 py-3">Quotation ID</th>
                    <th className="px-4 py-3">Client / Company Detail</th>
                    <th className="px-4 py-3">File Info</th>
                    <th className="px-4 py-3 text-center">Status</th>
                    <th className="px-4 py-3">Date & Uploaded By</th>
                    <th className="px-4 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {filteredDocuments.map((doc) => {
                    const catMeta = getCategoryMeta(doc.category);
                    const CatIcon = catMeta.icon;

                    return (
                      <tr key={doc.id} className="hover:bg-muted/20 font-mono text-[11px] transition-colors">
                        {/* Title & Subtype */}
                        <td className="px-4 py-3">
                          <div className="flex items-start gap-2.5">
                            <span className={`p-1.5 rounded-md bg-muted/60 ${catMeta.color} shrink-0 mt-0.5`}>
                              <CatIcon className="w-4 h-4" />
                            </span>
                            <div>
                              <span className="font-bold text-foreground font-sans block text-xs hover:text-primary cursor-pointer" onClick={() => setPreviewDoc(doc)}>
                                {doc.title}
                              </span>
                              <div className="flex items-center gap-1.5 mt-0.5">
                                <span className="text-[10px] text-muted-foreground font-sans">
                                  {doc.sub_type}
                                </span>
                                {doc.document_ref_no && (
                                  <span className="px-1.5 py-0.2 rounded text-[9px] bg-muted border border-border text-foreground font-semibold">
                                    {doc.document_ref_no}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        </td>

                        {/* Category */}
                        <td className="px-4 py-3">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-semibold border ${catMeta.badgeClass} flex items-center gap-1 w-fit`}>
                            <CatIcon className="w-3 h-3" />
                            {doc.category === "ORDER_CONFIRMATION" ? "Order Proof" : doc.category === "DISPATCH_REPORT" ? "Dispatch" : doc.category === "ERECTION_REPORT" ? "Erection" : "QC / Other"}
                          </span>
                        </td>

                        {/* Quotation ID */}
                        <td className="px-4 py-3">
                          <span
                            className="font-bold text-primary bg-primary/5 px-2 py-0.5 rounded border border-primary/20 hover:bg-primary/10 cursor-pointer"
                            onClick={() => setSelectedQuoteFilter(doc.quote_no)}
                            title="Filter by this quotation"
                          >
                            {doc.quote_no}
                          </span>
                          {doc.project_code && (
                            <span className="text-[9px] text-muted-foreground block mt-0.5">
                              Proj: {doc.project_code}
                            </span>
                          )}
                        </td>

                        {/* Client Company Detail */}
                        <td className="px-4 py-3">
                          <div className="max-w-[200px] truncate">
                            <span className="font-bold text-foreground block truncate font-sans text-xs">
                              {doc.customer_name}
                            </span>
                            <span className="text-[10px] text-muted-foreground block truncate font-sans">
                              {doc.contact_person ? `${doc.contact_person} ` : ""}{doc.phone ? `(${doc.phone})` : ""}
                            </span>
                          </div>
                        </td>

                        {/* File Info */}
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1.5">
                            <Paperclip className="w-3.5 h-3.5 text-muted-foreground" />
                            <span className="text-[11px] text-foreground font-sans truncate max-w-[130px]" title={doc.file_name}>
                              {doc.file_name}
                            </span>
                          </div>
                          <span className="text-[9px] text-muted-foreground block pl-5">
                            {(doc.file_size_kb / 1024).toFixed(2)} MB · {doc.file_type.toUpperCase()}
                          </span>
                        </td>

                        {/* Status */}
                        <td className="px-4 py-3 text-center">
                          <span
                            onClick={() => handleToggleVerification(doc.id)}
                            className={`px-2 py-0.5 rounded text-[10px] font-semibold border cursor-pointer select-none transition-colors ${
                              doc.status === "Verified"
                                ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800 hover:bg-emerald-200"
                                : "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 border-amber-300 dark:border-amber-800 hover:bg-amber-200"
                            }`}
                            title="Click to toggle verification status"
                          >
                            {doc.status === "Verified" ? "✓ Verified" : "⏳ Pending"}
                          </span>
                        </td>

                        {/* Date & Uploaded By */}
                        <td className="px-4 py-3">
                          <span className="text-foreground block">{doc.document_date}</span>
                          <span className="text-[10px] text-muted-foreground block font-sans truncate max-w-[110px]">
                            {doc.uploaded_by}
                          </span>
                        </td>

                        {/* Actions */}
                        <td className="px-4 py-3 text-right">
                          <div className="flex items-center justify-end gap-1">
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-7 w-7 p-0 text-blue-600 hover:text-blue-800 hover:bg-blue-50 dark:hover:bg-blue-950"
                              onClick={() => setPreviewDoc(doc)}
                              title="Preview Document Details"
                            >
                              <Eye className="w-3.5 h-3.5" />
                            </Button>

                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-7 w-7 p-0 text-emerald-600 hover:text-emerald-800 hover:bg-emerald-50 dark:hover:bg-emerald-950"
                              onClick={() => handleDownload(doc)}
                              title="Download File"
                            >
                              <Download className="w-3.5 h-3.5" />
                            </Button>

                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-7 w-7 p-0 text-destructive hover:bg-destructive/10"
                              onClick={() => handleDeleteDocument(doc.id, doc.title)}
                              title="Delete Record"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* 6. Upload / Add Document Modal */}
      <Dialog open={uploadDialogOpen} onOpenChange={setUploadDialogOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base flex items-center gap-2">
              <Upload className="w-5 h-5 text-primary" />
              <span>Store Order Proof or Execution Document</span>
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 pt-2">
            {/* Quotation Selection */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label className="text-xs font-semibold">1. Linked Quotation ID *</Label>
                <Select value={formQuoteNo} onValueChange={handleFormQuoteChange}>
                  <SelectTrigger className="h-9 text-xs font-mono mt-1">
                    <SelectValue placeholder="Select Quotation ID" />
                  </SelectTrigger>
                  <SelectContent>
                    {allAvailableQuotes.map((q) => (
                      <SelectItem key={q.quote_no} value={q.quote_no}>
                        <span className="font-bold text-primary">{q.quote_no}</span> · {q.customer_name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label className="text-xs font-semibold">Client / Company Name *</Label>
                <Input
                  value={formCustomerName}
                  onChange={(e) => setFormCustomerName(e.target.value)}
                  className="h-9 text-xs mt-1"
                />
              </div>
            </div>

            {/* Client Contact Details */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <Label className="text-xs">Contact Person</Label>
                <Input
                  value={formContactPerson}
                  onChange={(e) => setFormContactPerson(e.target.value)}
                  className="h-8 text-xs mt-1"
                />
              </div>
              <div>
                <Label className="text-xs">Phone Number</Label>
                <Input
                  value={formPhone}
                  onChange={(e) => setFormPhone(e.target.value)}
                  className="h-8 text-xs mt-1 font-mono"
                />
              </div>
              <div>
                <Label className="text-xs">Project / Product</Label>
                <Input
                  value={formProjectTitle}
                  onChange={(e) => setFormProjectTitle(e.target.value)}
                  className="h-8 text-xs mt-1"
                />
              </div>
            </div>

            {/* Document Category & Sub-Type */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 border-t border-border">
              <div>
                <Label className="text-xs font-semibold">2. Document Category *</Label>
                <Select
                  value={formCategory}
                  onValueChange={(val: DocumentCategory) => {
                    setFormCategory(val);
                    if (val === "ORDER_CONFIRMATION") setFormSubType("Customer Purchase Order");
                    else if (val === "DISPATCH_REPORT") setFormSubType("Delivery Challan & Gate Pass");
                    else if (val === "ERECTION_REPORT") setFormSubType("Site Handover & Crane Setup");
                    else if (val === "QA_QC_REPORT") setFormSubType("Cube Strength Test Certificate");
                    else setFormSubType("General Document");
                  }}
                >
                  <SelectTrigger className="h-9 text-xs mt-1">
                    <SelectValue placeholder="Select Category" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ORDER_CONFIRMATION">Proof of Confirmation of Order</SelectItem>
                    <SelectItem value="DISPATCH_REPORT">Dispatch Report & Logistics</SelectItem>
                    <SelectItem value="ERECTION_REPORT">Erection Report & Site Handover</SelectItem>
                    <SelectItem value="QA_QC_REPORT">QA/QC Testing Certificate</SelectItem>
                    <SelectItem value="OTHER">Other Agreement / Report</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label className="text-xs font-semibold">Document Sub-Type</Label>
                <Select value={formSubType} onValueChange={setFormSubType}>
                  <SelectTrigger className="h-9 text-xs mt-1">
                    <SelectValue placeholder="Select Sub-Type" />
                  </SelectTrigger>
                  <SelectContent>
                    {formCategory === "ORDER_CONFIRMATION" && (
                      <>
                        <SelectItem value="Customer Purchase Order">Customer Purchase Order (PO)</SelectItem>
                        <SelectItem value="Signed Quotation Acceptance">Signed Quotation Acceptance Copy</SelectItem>
                        <SelectItem value="Advance Payment UTR Proof">Advance Payment UTR / Cheque Proof</SelectItem>
                        <SelectItem value="Work Order Agreement">Formal Work Order Agreement</SelectItem>
                        <SelectItem value="Email Confirmation">Email Order Confirmation Copy</SelectItem>
                      </>
                    )}
                    {formCategory === "DISPATCH_REPORT" && (
                      <>
                        <SelectItem value="Delivery Challan & Gate Pass">Delivery Challan & Gate Pass</SelectItem>
                        <SelectItem value="Transport Bilty / Lorry Receipt (LR)">Transport Bilty / Lorry Receipt (LR)</SelectItem>
                        <SelectItem value="Weighbridge Tare & Gross Slip">Weighbridge Tare & Gross Slip</SelectItem>
                        <SelectItem value="Loading & Lashing Inspection Photo">Loading & Lashing Inspection Photo</SelectItem>
                        <SelectItem value="Transit Insurance Certificate">Transit Insurance Certificate</SelectItem>
                      </>
                    )}
                    {formCategory === "ERECTION_REPORT" && (
                      <>
                        <SelectItem value="Site Handover & Crane Setup">Site Handover & Crane Readiness</SelectItem>
                        <SelectItem value="Alignment, Joint Grouting & Completion Checklist">Alignment & Grouting Checklist</SelectItem>
                        <SelectItem value="Hydrostatic Water Tightness Certificate">Hydrostatic Water Tightness Certificate</SelectItem>
                        <SelectItem value="Site Completion & Handover Certificate">Client Final Handover Certificate</SelectItem>
                      </>
                    )}
                    {formCategory === "QA_QC_REPORT" && (
                      <>
                        <SelectItem value="Cube Strength Test Certificate">Concrete Cube Compressive Strength</SelectItem>
                        <SelectItem value="Mill Test Certificate (Steel MTC)">Steel Mill Test Certificate (MTC)</SelectItem>
                        <SelectItem value="Pre-Pour Inspection Signoff">Pre-Pour QC Signoff</SelectItem>
                      </>
                    )}
                    {formCategory === "OTHER" && (
                      <>
                        <SelectItem value="General Document">General Correspondence</SelectItem>
                        <SelectItem value="Minutes of Meeting (MOM)">Minutes of Meeting (MOM)</SelectItem>
                        <SelectItem value="Warranty Certificate">Warranty Certificate</SelectItem>
                      </>
                    )}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Title & Ref No */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <Label className="text-xs font-semibold">Document Title / Description *</Label>
                <Input
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  className="h-9 text-xs mt-1"
                />
              </div>
              <div>
                <Label className="text-xs">Document Ref No / PO No</Label>
                <Input
                  value={formRefNo}
                  onChange={(e) => setFormRefNo(e.target.value)}
                  className="h-9 text-xs mt-1 font-mono"
                />
              </div>
            </div>

            {/* File Upload Box */}
            <div>
              <Label className="text-xs font-semibold">Attach File / Scanned Document (PDF, Image, Excel)</Label>
              <input
                type="file"
                ref={fileInputRef}
                onChange={handleFileChange}
                accept=".pdf,.png,.jpg,.jpeg,.webp,.xlsx,.xls,.docx"
                className="hidden"
              />

              <div
                onClick={() => fileInputRef.current?.click()}
                className="mt-1.5 border-2 border-dashed border-border hover:border-primary/60 rounded-lg p-5 text-center cursor-pointer transition-colors bg-muted/10 hover:bg-primary/5"
              >
                {selectedFile ? (
                  <div className="flex items-center justify-center gap-3">
                    <Paperclip className="w-5 h-5 text-primary" />
                    <div className="text-left">
                      <span className="text-xs font-bold text-foreground block font-mono">{selectedFile.name}</span>
                      <span className="text-[10px] text-muted-foreground block">
                        {(selectedFile.sizeKb / 1024).toFixed(2)} MB · {selectedFile.type.toUpperCase()} · Click to change file
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-1">
                    <Upload className="w-6 h-6 text-muted-foreground/60 mx-auto" />
                    <div className="text-xs font-medium text-foreground">
                      Click to browse or drop document proof here
                    </div>
                    <p className="text-[10px] text-muted-foreground">
                      Supports PDF, PNG, JPG, JPEG, WEBP, DOCX, XLSX (up to 25 MB)
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* Metadata (Date, Uploaded By, Verification Status) */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <Label className="text-xs">Document Date</Label>
                <Input
                  type="date"
                  value={formDate}
                  onChange={(e) => setFormDate(e.target.value)}
                  className="h-8 text-xs mt-1 font-mono"
                />
              </div>
              <div>
                <Label className="text-xs">Uploaded By</Label>
                <Input
                  value={formUploadedBy}
                  onChange={(e) => setFormUploadedBy(e.target.value)}
                  className="h-8 text-xs mt-1"
                />
              </div>
              <div>
                <Label className="text-xs">Initial Verification</Label>
                <Select value={formStatus} onValueChange={(val: any) => setFormStatus(val)}>
                  <SelectTrigger className="h-8 text-xs mt-1">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Verified">Mark as Verified</SelectItem>
                    <SelectItem value="Pending Verification">Pending Verification</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Notes */}
            <div>
              <Label className="text-xs">Notes / Special Remarks</Label>
              <Textarea
                rows={2}
                value={formNotes}
                onChange={(e) => setFormNotes(e.target.value)}
                placeholder="Add any verification details, payment milestone confirmation, site notes, etc."
                className="text-xs mt-1 resize-none"
              />
            </div>
          </div>

          <DialogFooter className="pt-2 border-t border-border mt-3">
            <Button variant="outline" size="sm" onClick={() => setUploadDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={handleSaveDocument}
              disabled={isSaving}
              className="bg-primary hover:bg-primary/90 min-w-[170px]"
            >
              {isSaving ? (
                <>
                  <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                  Saving Document...
                </>
              ) : (
                <>
                  <Check className="w-4 h-4 mr-1" />
                  Save & Link Document
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 7. Document Preview & Detail Modal */}
      {previewDoc && (
        <Dialog open={!!previewDoc} onOpenChange={(open) => !open && setPreviewDoc(null)}>
          <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="text-base flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  <FileText className="w-5 h-5 text-primary" />
                  <span className="truncate max-w-md">{previewDoc.title}</span>
                </div>
                <Badge variant="outline" className={`text-xs font-mono ${getCategoryMeta(previewDoc.category).badgeClass}`}>
                  {getCategoryMeta(previewDoc.category).label}
                </Badge>
              </DialogTitle>
            </DialogHeader>

            <div className="space-y-4 pt-1">
              {/* Client & Quotation Metadata Box */}
              <div className="bg-muted/30 border border-border rounded-lg p-3.5 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono">
                <div>
                  <span className="text-[10px] text-muted-foreground uppercase block font-sans">Quotation ID</span>
                  <span className="text-sm font-bold text-primary block">{previewDoc.quote_no}</span>
                  {previewDoc.project_code && (
                    <span className="text-[10px] text-muted-foreground">Proj: {previewDoc.project_code}</span>
                  )}
                </div>

                <div>
                  <span className="text-[10px] text-muted-foreground uppercase block font-sans">Client / Company</span>
                  <span className="text-xs font-bold text-foreground block truncate font-sans">{previewDoc.customer_name}</span>
                  {previewDoc.phone && (
                    <span className="text-[10px] text-muted-foreground">{previewDoc.phone}</span>
                  )}
                </div>

                <div>
                  <span className="text-[10px] text-muted-foreground uppercase block font-sans">Ref / PO Number</span>
                  <span className="text-xs font-bold text-foreground block">{previewDoc.document_ref_no || "-"}</span>
                  <span className="text-[10px] text-muted-foreground">{previewDoc.sub_type}</span>
                </div>

                <div>
                  <span className="text-[10px] text-muted-foreground uppercase block font-sans">Verification</span>
                  <span className={`px-2 py-0.5 rounded text-[10px] font-bold border inline-block mt-0.5 ${
                    previewDoc.status === "Verified"
                      ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 border-emerald-300"
                      : "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 border-amber-300"
                  }`}>
                    {previewDoc.status}
                  </span>
                  {previewDoc.verified_by && (
                    <span className="text-[9px] text-muted-foreground block truncate mt-0.5">By: {previewDoc.verified_by}</span>
                  )}
                </div>
              </div>

              {/* Visual Preview / File Box */}
              <div className="border border-border rounded-lg p-6 bg-card text-center space-y-3">
                {previewDoc.file_data_url && previewDoc.file_type === "image" ? (
                  <div className="max-h-[350px] overflow-hidden rounded border border-border bg-black/5 flex items-center justify-center">
                    <img src={previewDoc.file_data_url} alt={previewDoc.title} className="max-h-[350px] object-contain" />
                  </div>
                ) : (
                  <div className="p-8 border border-dashed border-border rounded-lg bg-muted/10 flex flex-col items-center justify-center gap-2">
                    <Paperclip className="w-10 h-10 text-primary/60" />
                    <span className="text-sm font-bold font-mono text-foreground">{previewDoc.file_name}</span>
                    <span className="text-xs text-muted-foreground font-mono">
                      {(previewDoc.file_size_kb / 1024).toFixed(2)} MB · {previewDoc.file_type.toUpperCase()} File Attachment
                    </span>
                    <Button size="sm" onClick={() => handleDownload(previewDoc)} className="mt-2 text-xs">
                      <Download className="w-3.5 h-3.5 mr-1" /> Download & View Original
                    </Button>
                  </div>
                )}
              </div>

              {/* Notes & Audit Info */}
              {previewDoc.notes && (
                <div className="bg-muted/20 border border-border rounded-md p-3">
                  <span className="text-[10px] text-muted-foreground uppercase font-bold tracking-wider block font-mono">
                    Notes & Verification Remarks:
                  </span>
                  <p className="text-xs text-foreground mt-1 font-sans leading-relaxed">
                    {previewDoc.notes}
                  </p>
                </div>
              )}

              <div className="flex items-center justify-between text-[11px] text-muted-foreground font-mono pt-1">
                <span>Document Date: {previewDoc.document_date}</span>
                <span>Uploaded By: {previewDoc.uploaded_by}</span>
              </div>
            </div>

            <DialogFooter className="pt-2 border-t border-border mt-3 flex justify-between items-center sm:justify-between w-full">
              <Button
                variant="outline"
                size="sm"
                onClick={() => handleToggleVerification(previewDoc.id)}
                className="text-xs"
              >
                {previewDoc.status === "Verified" ? "Mark as Pending" : "✓ Verify Document"}
              </Button>

              <div className="flex items-center gap-2">
                <Button size="sm" onClick={() => handleDownload(previewDoc)} className="text-xs bg-emerald-600 hover:bg-emerald-700 text-white">
                  <Download className="w-3.5 h-3.5 mr-1" /> Download
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setPreviewDoc(null)}>
                  Close
                </Button>
              </div>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
