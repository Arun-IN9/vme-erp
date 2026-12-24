import { createFileRoute, useRouter, useRouterState } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { PageHeader } from "@/components/PageHeader";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  ColumnFilterHeader,
  applyColumnFilters,
  emptyColumnFilterState,
  type ColumnFilterState,
} from "@/components/ui/column-filter";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { useState, useMemo, useEffect } from "react";
import { 
  ShoppingCart, FileCheck2, Scale, Receipt, Plus, ShieldCheck, 
  Truck, CheckCircle2, FileText, Search, Eye, Edit3, Printer, 
  ArrowRightLeft, AlertCircle, ArrowDownLeft, ArrowUpRight, RotateCcw, 
  Building2, Landmark, Check, Ban, Upload, QrCode, Download, ExternalLink, Paperclip,
  Trash2, ChevronLeft, ChevronRight, ArrowLeft, PackageCheck
} from "lucide-react";
import { NmrLabourBillApprovalTab } from "@/components/payroll/NmrLabourBillApprovalTab";
import { PurchaseDocumentForm, PurchaseDocType, resolveItemName } from "@/components/purchase-document-form";
import { 
  BankAccount, 
  LOCAL_BANK_ACCOUNTS_KEY, 
  maskAccountNumber 
} from "@/lib/bank-voucher-types";
import {
  ConsolidatedOrder,
  GoodsReceivedNote,
  TaxInvoice,
  BillPaymentAllocation,
  CreditDebitNote,
  OrderItemLine,
  GrnItemLine,
  InvoiceItemLine,
  fetchConsolidatedOrders,
  saveConsolidatedOrder,
  fetchGrns,
  saveGrn,
  deleteGrn,
  fetchTaxInvoices,
  saveTaxInvoice,
  deleteTaxInvoice,
  fetchBillAllocations,
  saveBillAllocation,
  fetchCreditDebitNotes,
  saveCreditDebitNote,
  computeInvoiceOutstanding,
  matchGrnItemToOrderItem,
  isOrderMatch,
  generateGrnNumber,
  formatOrderVoucherNo,
  readFileAsOptimizedDataUrl,
  extractInvoiceMetadata,
  getFinancialYearCode,
  InvoiceAttachment,
  getInvoiceAttachments,
  calculateDueDate
} from "@/lib/purchase-module-types";

export const Route = createFileRoute("/accounts/purchases")({
  head: () => ({ 
    meta: [
      { title: "Purchases & Procurement · Precast ERP" },
      { name: "description", content: "Comprehensive Purchase Module: Purchase Orders, Goods Received Notes (GRN), Vendor Bills, Bill-to-Bill Adjustments, and Credit/Debit Notes." }
    ] 
  }),
  component: PurchaseModulePage,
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

export function PurchaseModulePage() {
  const qc = useQueryClient();
  const searchStr = useRouterState({ select: (s) => s.location.searchStr || "" });

  // Tab State with URL query sync (?tab=orders | grn | invoices | adjustments | notes | nmr)
  const initialTab = useMemo(() => {
    if (searchStr.includes("tab=orders")) return "orders";
    if (searchStr.includes("tab=grn")) return "grn";
    if (searchStr.includes("tab=invoices")) return "invoices";
    if (searchStr.includes("tab=adjustments")) return "adjustments";
    if (searchStr.includes("tab=notes")) return "notes";
    if (searchStr.includes("tab=nmr")) return "nmr";
    return "orders";
  }, [searchStr]);

  const [activeTab, setActiveTab] = useState(initialTab);

  useEffect(() => {
    if (searchStr.includes("tab=orders") && activeTab !== "orders") setActiveTab("orders");
    else if (searchStr.includes("tab=grn") && activeTab !== "grn") setActiveTab("grn");
    else if (searchStr.includes("tab=invoices") && activeTab !== "invoices") setActiveTab("invoices");
    else if (searchStr.includes("tab=adjustments") && activeTab !== "adjustments") setActiveTab("adjustments");
    else if (searchStr.includes("tab=notes") && activeTab !== "notes") setActiveTab("notes");
    else if (searchStr.includes("tab=nmr") && activeTab !== "nmr") setActiveTab("nmr");
  }, [searchStr]);

  // Search & Filters
  const [orderSearch, setOrderSearch] = useState("");
  const [orderTypeFilter, setOrderTypeFilter] = useState("ALL");
  const [grnSearch, setGrnSearch] = useState("");
  const [invoiceSearch, setInvoiceSearch] = useState("");
  const [noteSearch, setNoteSearch] = useState("");
  const [orderColFilters, setOrderColFilters] = useState<ColumnFilterState>(emptyColumnFilterState);
  const [grnColFilters, setGrnColFilters] = useState<ColumnFilterState>(emptyColumnFilterState);
  const [invoiceColFilters, setInvoiceColFilters] = useState<ColumnFilterState>(emptyColumnFilterState);
  const [noteColFilters, setNoteColFilters] = useState<ColumnFilterState>(emptyColumnFilterState);

  // Order pagination state
  const [orderPageSize, setOrderPageSize] = useState<string>("all");
  const [orderCurrentPage, setOrderCurrentPage] = useState<number>(1);

  // GRN pagination state & filters
  const [grnPageSize, setGrnPageSize] = useState<string>("all");
  const [grnCurrentPage, setGrnCurrentPage] = useState<number>(1);
  const [grnQcFilter, setGrnQcFilter] = useState<string>("ALL");

  // Invoice pagination state & filters
  const [invoicePageSize, setInvoicePageSize] = useState<string>("all");
  const [invoiceCurrentPage, setInvoiceCurrentPage] = useState<number>(1);
  const [invoiceStatusFilter, setInvoiceStatusFilter] = useState<string>("ALL");


  // Queries
  const { data: orders = [], isLoading: loadingOrders } = useQuery({
    queryKey: ["consolidated_purchase_orders"],
    queryFn: fetchConsolidatedOrders,
  });

  const { data: grns = [], isLoading: loadingGrns } = useQuery({
    queryKey: ["goods_received_notes_list"],
    queryFn: fetchGrns,
  });

  const { data: invoices = [], isLoading: loadingInvoices } = useQuery({
    queryKey: ["tax_invoices_list"],
    queryFn: fetchTaxInvoices,
  });

  const { data: allocations = [] } = useQuery({
    queryKey: ["bill_payment_allocations_list"],
    queryFn: fetchBillAllocations,
  });

  const { data: notes = [] } = useQuery({
    queryKey: ["credit_debit_notes_list"],
    queryFn: fetchCreditDebitNotes,
  });

  const { data: bankAccounts = [] } = useQuery<BankAccount[]>({
    queryKey: ["bank_accounts_for_purchases"],
    queryFn: async () => {
      try {
        const { data, error } = await (supabase as any).from("bank_master").select("*").order("bank_name");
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

  // -------------------------------------------------------------
  // MODALS & FORM STATES
  // -------------------------------------------------------------

  // Full Document View (PO, SO, WO, GRN, TI) - identical layout & full editing to Labour Bill
  const [viewingPurchaseDoc, setViewingPurchaseDoc] = useState<{
    type: PurchaseDocType;
    data: ConsolidatedOrder | GoodsReceivedNote | TaxInvoice;
  } | null>(null);

  const getOrderDocType = (orderType?: string): PurchaseDocType => {
    if (!orderType) return "PO";
    if (orderType === "Sales Order") return "SO";
    if (orderType.includes("Work") || orderType.includes("Labour") || orderType.includes("Service")) return "WO";
    return "PO";
  };

  // View Order Modal
  const [selectedOrderForView, setSelectedOrderForView] = useState<ConsolidatedOrder | null>(null);

  // Queries
  const { data: dbVendors = [] } = useQuery<any[]>({
    queryKey: ["db_site_daily_suppliers_for_purchases"],
    queryFn: async () => {
      try {
        const { data } = await (supabase as any).from("site_daily_suppliers").select("*").order("name");
        return (data || []) as any[];
      } catch {
        return [];
      }
    }
  });

  // Fetch all active Storage Locations from the DB `locations` table
  const { data: dbLocations = [] } = useQuery<Array<{ id: number; location_code: string; location_name: string; status: string | null }>>({
    queryKey: ["locations_master_all"],
    queryFn: async () => {
      try {
        const { data, error } = await (supabase as any)
          .from("locations")
          .select("id, location_code, location_name, status")
          .order("location_name", { ascending: true });
        if (error) return [];
        return (data || []).filter((l: any) => String(l.status || "").toLowerCase() !== "inactive");
      } catch {
        return [];
      }
    },
  });

  const availableVendors = useMemo(() => {
    const map = new Map<string, { id: string; vendorId?: string; companyName: string; name: string; gst?: string }>();
    dbVendors.forEach((v: any) => {
      if (String(v.status || "").toLowerCase() === "inactive") return;
      const company = (v.company_name || v.name || "Supplier").trim();
      const person = (v.vendor_name || v.contact_person || "").trim();
      const displayName = person && person !== company ? `${company} (${person})` : company;
      map.set(v.id || company, {
        id: v.id || company,
        vendorId: v.vendor_id,
        companyName: company,
        name: displayName,
        gst: v.gst_no || v.gst_details,
      });
    });
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [dbVendors]);

  // New GRN Modal
  const [isGrnModalOpen, setIsGrnModalOpen] = useState(false);
  const [editingGrn, setEditingGrn] = useState<GoodsReceivedNote | null>(null);
  const [grnSelectedVendorId, setGrnSelectedVendorId] = useState("");
  const [grnSelectedOrderId, setGrnSelectedOrderId] = useState("");
  const [grnNumberInput, setGrnNumberInput] = useState("");
  const [grnDateInput, setGrnDateInput] = useState(() => new Date().toISOString().slice(0, 10));
  const [grnDcNo, setGrnDcNo] = useState("");
  const [grnVehicleNo, setGrnVehicleNo] = useState("");
  const [grnTransporter, setGrnTransporter] = useState("");
  const [grnQcResult, setGrnQcResult] = useState<"Pass" | "Conditional" | "Fail">("Pass");
  const [grnStorageLoc, setGrnStorageLoc] = useState("Main Yard");

  const grnLocationOptions = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    dbLocations.forEach((l) => {
      const name = String(l.location_name || "").trim();
      if (name && !seen.has(name.toLowerCase())) {
        seen.add(name.toLowerCase());
        list.push(name);
      }
    });
    const curr = String(grnStorageLoc || "").trim();
    if (curr && !seen.has(curr.toLowerCase())) {
      list.push(curr);
    }
    return list;
  }, [dbLocations, grnStorageLoc]);
  const [grnTruckWeight, setGrnTruckWeight] = useState<number | "">("");
  const [grnOverallWeight, setGrnOverallWeight] = useState<number | "">("");
  const [grnItemInputs, setGrnItemInputs] = useState<Record<string, { received: number; rejected: number; batch: string }>>({});
  const [selectedGrnForView, setSelectedGrnForView] = useState<GoodsReceivedNote | null>(null);
  const [grnToDelete, setGrnToDelete] = useState<GoodsReceivedNote | null>(null);
  const [isDeletingGrn, setIsDeletingGrn] = useState(false);
  const [invoiceToDelete, setInvoiceToDelete] = useState<TaxInvoice | null>(null);
  const [isDeletingInvoice, setIsDeletingInvoice] = useState(false);

  // Auto-computed net item weight from weighbridge
  const grnItemWeight = useMemo(() => {
    const gross = Number(grnOverallWeight) || 0;
    const tare = Number(grnTruckWeight) || 0;
    if (gross > 0 && tare > 0) {
      return Math.max(0, gross - tare);
    }
    return 0;
  }, [grnOverallWeight, grnTruckWeight]);

  // Open GRN Modal for recording a NEW GRN with financial year sequential GRN number
  const handleOpenGrnModal = () => {
    setEditingGrn(null);
    setGrnSelectedVendorId("");
    setGrnSelectedOrderId("");
    setGrnNumberInput(generateGrnNumber(grns));
    setGrnDateInput(new Date().toISOString().slice(0, 10));
    setGrnDcNo("");
    setGrnVehicleNo("");
    setGrnTransporter("");
    setGrnQcResult("Pass");
    setGrnStorageLoc(dbLocations[0]?.location_name || "Main Yard");
    setGrnTruckWeight("");
    setGrnOverallWeight("");
    setGrnItemInputs({});
    setIsGrnModalOpen(true);
  };

  // Open GRN Modal in EDIT MODE for an existing GRN
  const handleEditGrn = (grn: GoodsReceivedNote) => {
    setEditingGrn(grn);
    const parentOrder = orders.find(o => 
      o.id === grn.po_id || 
      o.order_number === grn.po_number ||
      (grn.po_number && String(o.order_number || "").replace(/\D/g, "") === String(grn.po_number).replace(/\D/g, ""))
    );
    const vendorId = grn.vendor_id || parentOrder?.party_id || "";
    setGrnSelectedVendorId(vendorId);
    setGrnSelectedOrderId(grn.po_id || parentOrder?.id || "");
    setGrnNumberInput(grn.grn_number);
    setGrnDateInput(grn.receipt_date || new Date().toISOString().slice(0, 10));
    setGrnDcNo(grn.delivery_challan_no || "");
    setGrnVehicleNo(grn.vehicle_no || "");
    setGrnTransporter(grn.transporter_name || "");
    setGrnQcResult(grn.qc_test_result || "Pass");
    setGrnStorageLoc(grn.storage_location || "Main Yard");
    setGrnTruckWeight(grn.truck_weight !== undefined ? grn.truck_weight : "");
    setGrnOverallWeight(grn.overall_weight !== undefined ? grn.overall_weight : "");

    const inputs: Record<string, { received: number; rejected: number; batch: string }> = {};
    if (parentOrder && Array.isArray(parentOrder.items)) {
      parentOrder.items.forEach(it => {
        const itCode = String(it.item_code || "").trim().toLowerCase();
        const itName = String(it.item_name || "").trim().toLowerCase();
        const match = grn.items?.find(gi => {
          const gCode = String(gi.item_code || "").trim().toLowerCase();
          const gName = String(gi.item_name || "").trim().toLowerCase();
          return (gCode && gCode === itCode) || (gName && (gName === itName || gName.includes(itName) || itName.includes(gName)));
        });
        if (match) {
          inputs[it.id] = {
            received: Number(match.received_qty || 0),
            rejected: Number(match.rejected_qty || 0),
            batch: match.batch_lot_no || `LOT-${Date.now().toString().slice(-4)}`
          };
        } else if (parentOrder.items.length === 1 && grn.items && grn.items.length > 0) {
          inputs[it.id] = {
            received: Number(grn.items[0].received_qty || 0),
            rejected: Number(grn.items[0].rejected_qty || 0),
            batch: grn.items[0].batch_lot_no || "LOT-01"
          };
        } else {
          inputs[it.id] = { received: 0, rejected: 0, batch: "LOT-01" };
        }
      });
    } else if (Array.isArray(grn.items)) {
      grn.items.forEach((gi, idx) => {
        inputs[gi.id || `grn-item-${idx}`] = {
          received: Number(gi.received_qty || 0),
          rejected: Number(gi.rejected_qty || 0),
          batch: gi.batch_lot_no || "LOT-01"
        };
      });
    }
    setGrnItemInputs(inputs);
    setIsGrnModalOpen(true);
  };

  // Active POs filtered strictly by selected Vendor, excluding Closed POs
  const posForSelectedVendor = useMemo(() => {
    if (!grnSelectedVendorId) return [];
    const selectedVendor = availableVendors.find(v => v.id === grnSelectedVendorId);
    return orders.filter(o => {
      if (o.status === "Closed" || o.status === "Cancelled") return false;
      return o.party_id === grnSelectedVendorId ||
        (selectedVendor && (
          (selectedVendor.vendorId && o.party_id === selectedVendor.vendorId) ||
          o.party_name?.toLowerCase().includes(selectedVendor.companyName.toLowerCase()) ||
          selectedVendor.companyName.toLowerCase().includes(o.party_name?.toLowerCase()) ||
          o.party_name?.toLowerCase().includes(selectedVendor.name.toLowerCase()) ||
          selectedVendor.name.toLowerCase().includes(o.party_name?.toLowerCase())
        ));
    });
  }, [grnSelectedVendorId, orders, availableVendors]);

  // New Tax Invoice Modal
  const [isInvoiceModalOpen, setIsInvoiceModalOpen] = useState(false);
  const [invUploadMode, setInvUploadMode] = useState<"upload" | "qr">("upload");
  const [invSelectedVendorId, setInvSelectedVendorId] = useState("");
  const [invSelectedOrderId, setInvSelectedOrderId] = useState("");
  const [invSelectedGrnId, setInvSelectedGrnId] = useState("");
  const [invSelectedGrnIds, setInvSelectedGrnIds] = useState<string[]>([]);
  const [invNumberInput, setInvNumberInput] = useState("");
  const [invDateInput, setInvDateInput] = useState(() => new Date().toISOString().slice(0, 10));
  const [invDueDateInput, setInvDueDateInput] = useState(() => new Date(Date.now() + 30*24*60*60*1000).toISOString().slice(0, 10));
  const [invPaymentTerms, setInvPaymentTerms] = useState("30 Days Net");
  const [invItemInputs, setInvItemInputs] = useState<Record<string, { qty: number; rate: number }>>({});
  const [invDiscount, setInvDiscount] = useState<number | "">("");
  const [invExtraCharges, setInvExtraCharges] = useState<number | "">("");
  const [invDirectTaxable, setInvDirectTaxable] = useState<number | "">("");
  const [invFileUrl, setInvFileUrl] = useState<string>("");
  const [invFileName, setInvFileName] = useState<string>("");
  const [invFileSize, setInvFileSize] = useState<number | undefined>(undefined);
  const [invFileType, setInvFileType] = useState<string | undefined>(undefined);
  const [invQrRaw, setInvQrRaw] = useState<string>("");
  const [invIrn, setInvIrn] = useState<string>("");
  const [invExtractedMsg, setInvExtractedMsg] = useState<string>("");
  const [selectedInvoiceForView, setSelectedInvoiceForView] = useState<TaxInvoice | null>(null);

  // Bill preview modal
  const [previewBillOpen, setPreviewBillOpen] = useState(false);
  const [previewBillUrl, setPreviewBillUrl] = useState<string>("");
  const [previewBillName, setPreviewBillName] = useState<string>("");
  const [previewBillInvoice, setPreviewBillInvoice] = useState<TaxInvoice | null>(null);
  const [previewBillAttIndex, setPreviewBillAttIndex] = useState<number>(0);

  // Multiple bill attachments for modal creation
  const [invAttachments, setInvAttachments] = useState<InvoiceAttachment[]>([]);

  const handleOpenInvoiceModal = () => {
    setInvUploadMode("upload");
    setInvSelectedVendorId("");
    setInvSelectedOrderId("");
    setInvSelectedGrnId("");
    setInvSelectedGrnIds([]);
    setInvNumberInput("");
    const todayStr = new Date().toISOString().slice(0, 10);
    setInvDateInput(todayStr);
    setInvPaymentTerms("30 Days Net");
    setInvDueDateInput(calculateDueDate(todayStr, "30 Days Net"));
    setInvDiscount("");
    setInvExtraCharges("");
    setInvDirectTaxable("");
    setInvFileUrl("");
    setInvFileName("");
    setInvFileSize(undefined);
    setInvFileType(undefined);
    setInvAttachments([]);
    setInvQrRaw("");
    setInvIrn("");
    setInvExtractedMsg("");
    setInvItemInputs({});
    setIsInvoiceModalOpen(true);
  };

  const handleInvoiceFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    try {
      const newAtts: InvoiceAttachment[] = [];
      for (const file of files) {
        const res = await readFileAsOptimizedDataUrl(file);
        newAtts.push({
          id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          name: res.name,
          url: res.dataUrl,
          size: file.size,
          type: file.type,
          uploaded_at: new Date().toISOString()
        });
      }

      setInvAttachments(prev => {
        const combined = [...prev, ...newAtts];
        if (combined.length > 0) {
          setInvFileUrl(combined[0].url);
          setInvFileName(combined[0].name);
          setInvFileSize(combined[0].size);
          setInvFileType(combined[0].type);
        }
        return combined;
      });

      // Try auto-extracting invoice number from first file if not already entered
      const firstFile = files[0];
      const meta = extractInvoiceMetadata({ fileName: firstFile.name });
      const genericWords = new Set(["INVOICE", "BILL", "TAX", "TAX-INVOICE", "FACTORY", "PURCHASE-BILL", "PI", "TI"]);

      if (meta.invoiceNumber && !genericWords.has(meta.invoiceNumber.toUpperCase())) {
        if (!invNumberInput) setInvNumberInput(meta.invoiceNumber);
        setInvExtractedMsg(`Auto-extracted invoice number "${meta.invoiceNumber}" from "${firstFile.name}"`);
        toast.success(`Attached ${files.length} file(s). Extracted #${meta.invoiceNumber}`);
      } else {
        setInvExtractedMsg(`Attached ${files.length} bill file(s). Please confirm invoice details.`);
        toast.success(`Attached ${files.length} file(s) to this bill.`);
      }
    } catch {
      toast.error("Failed to process one or more invoice files");
    }

    // Reset input value to allow re-uploading same file if desired
    e.target.value = "";
  };

  const removeInvAttachment = (id: string) => {
    setInvAttachments(prev => {
      const filtered = prev.filter(a => a.id !== id);
      if (filtered.length > 0) {
        setInvFileUrl(filtered[0].url);
        setInvFileName(filtered[0].name);
        setInvFileSize(filtered[0].size);
        setInvFileType(filtered[0].type);
      } else {
        setInvFileUrl("");
        setInvFileName("");
        setInvFileSize(undefined);
        setInvFileType(undefined);
      }
      return filtered;
    });
  };

  const handleInvoiceQrScan = (rawText: string) => {
    setInvQrRaw(rawText);
    const meta = extractInvoiceMetadata({ qrRaw: rawText });
    if (meta.invoiceNumber) {
      setInvNumberInput(meta.invoiceNumber);
    }
    if (meta.invoiceDate) {
      setInvDateInput(meta.invoiceDate);
    }
    if (meta.irnNumber) {
      setInvIrn(meta.irnNumber);
    }
    if (meta.taxableAmount) {
      setInvDirectTaxable(meta.taxableAmount);
    }
    if (meta.vendorGst) {
      const matchVendor = availableVendors.find(v => v.gst?.toUpperCase() === meta.vendorGst?.toUpperCase());
      if (matchVendor) {
        setInvSelectedVendorId(matchVendor.id);
      }
    }
    setInvExtractedMsg(`e-Invoice QR parsed: Doc #${meta.invoiceNumber || "N/A"}${meta.taxableAmount ? ` • ₹${meta.taxableAmount}` : ""}`);
    toast.success("e-Invoice QR decoded successfully!");
  };

  const invPosForSelectedVendor = useMemo(() => {
    if (!invSelectedVendorId) return orders.filter(o => o.status !== "Closed");
    const selectedVendor = availableVendors.find(v => v.id === invSelectedVendorId);
    return orders.filter(o => {
      if (o.status === "Closed" || o.status === "Cancelled") return false;
      return o.party_id === invSelectedVendorId ||
        (selectedVendor && (
          (selectedVendor.vendorId && o.party_id === selectedVendor.vendorId) ||
          o.party_name?.toLowerCase().includes(selectedVendor.companyName.toLowerCase()) ||
          selectedVendor.companyName.toLowerCase().includes(o.party_name?.toLowerCase()) ||
          o.party_name?.toLowerCase().includes(selectedVendor.name.toLowerCase()) ||
          selectedVendor.name.toLowerCase().includes(o.party_name?.toLowerCase())
        ));
    });
  }, [invSelectedVendorId, orders, availableVendors]);

  // Bill-to-Bill Payment Allocation Modal
  const [isPayModalOpen, setIsPayModalOpen] = useState(false);
  const [payVendorName, setPayVendorName] = useState("");
  const [payDate, setPayDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [payBankId, setPayBankId] = useState("");
  const [payMode, setPayMode] = useState("NEFT");
  const [payRefNo, setPayRefNo] = useState("");
  const [totalPaymentAmount, setTotalPaymentAmount] = useState<number | "">("");
  const [billAllocationsInput, setBillAllocationsInput] = useState<Record<string, number>>({});

  // Credit / Debit Note Modal
  const [isNoteModalOpen, setIsNoteModalOpen] = useState(false);
  const [noteType, setNoteType] = useState<"DEBIT_NOTE" | "CREDIT_NOTE">("DEBIT_NOTE");
  const [noteInvoiceId, setNoteInvoiceId] = useState("");
  const [noteNoInput, setNoteNoInput] = useState("");
  const [noteDateInput, setNoteDateInput] = useState(() => new Date().toISOString().slice(0, 10));
  const [noteReason, setNoteReason] = useState<any>("Purchase Return");
  const [noteTaxable, setNoteTaxable] = useState<number | "">("");
  const [noteGstPercent, setNoteGstPercent] = useState<number>(18);
  const [noteRemarks, setNoteRemarks] = useState("");
  const [selectedNoteForView, setSelectedNoteForView] = useState<CreditDebitNote | null>(null);

  // -------------------------------------------------------------
  // HELPER CALCULATIONS
  // -------------------------------------------------------------

  // GRN items pre-population when order selected
  const activeGrnOrder = useMemo(() => {
    return orders.find(o => o.id === grnSelectedOrderId);
  }, [grnSelectedOrderId, orders]);

  // Check if active PO is Case 1 (without quantity / open quantity / weighbridge)
  const isCase1OpenQtyPo = useMemo(() => {
    if (!activeGrnOrder) return false;
    return activeGrnOrder.items.some(it => {
      const origOrdered = Number(it.ordered_qty !== undefined && it.ordered_qty !== null ? it.ordered_qty : (it.quantity || 0));
      return it.has_fixed_qty === false || (it.has_fixed_qty !== true && origOrdered <= 0);
    });
  }, [activeGrnOrder]);

  useEffect(() => {
    if (editingGrn) return; // Do not overwrite user inputs when editing an existing GRN
    if (activeGrnOrder) {
      if (!grnNumberInput) {
        setGrnNumberInput(generateGrnNumber(grns));
      }
      const inputs: Record<string, { received: number; rejected: number; batch: string }> = {};
      activeGrnOrder.items.forEach(it => {
        const prevAccepted = grns
          .filter(g => (g.po_id === activeGrnOrder.id || (activeGrnOrder.order_number && g.po_number === activeGrnOrder.order_number)) && g.status === "Accepted")
          .reduce((sum, g) => {
            const gItems = Array.isArray(g.items) ? g.items : [];
            let match = gItems.find(gi => matchGrnItemToOrderItem(gi, it));
            if (!match && gItems.length === 1 && activeGrnOrder.items.length === 1) {
              match = gItems[0];
            }
            return sum + Number(match?.accepted_qty !== undefined ? match.accepted_qty : (match?.received_qty ?? 0));
          }, 0);
        const origOrdered = Number(it.ordered_qty !== undefined && it.ordered_qty !== null ? it.ordered_qty : (it.quantity || 0));
        const isOpen = it.has_fixed_qty === false || (it.has_fixed_qty !== true && origOrdered <= 0);
        const pending = isOpen ? 0 : Math.max(0, origOrdered - prevAccepted);
        inputs[it.id] = {
          received: pending,
          rejected: 0,
          batch: `LOT-${Date.now().toString().slice(-4)}`
        };
      });
      setGrnItemInputs(inputs);
    }
  }, [activeGrnOrder, grns, editingGrn]);

  // Real-time validation for GRN item quantities (Quantity Limit & Multiple GRN validation)
  const grnValidationErrors = useMemo(() => {
    if (!activeGrnOrder) return [];
    const errors: string[] = [];

    activeGrnOrder.items.forEach(it => {
      const inp = grnItemInputs[it.id];
      if (!inp) return;
      const rec = Number(inp.received) || 0;
      const prevAccepted = grns
        .filter(g => (g.po_id === activeGrnOrder.id || (activeGrnOrder.order_number && g.po_number === activeGrnOrder.order_number)) && g.status === "Accepted" &&
                     (!editingGrn || (g.id !== editingGrn.id && g.grn_number !== editingGrn.grn_number)))
        .reduce((sum, g) => {
          const gItems = Array.isArray(g.items) ? g.items : [];
          let match = gItems.find(gi => matchGrnItemToOrderItem(gi, it));
          if (!match && gItems.length === 1 && activeGrnOrder.items.length === 1) {
            match = gItems[0];
          }
          return sum + Number(match?.accepted_qty !== undefined ? match.accepted_qty : (match?.received_qty ?? 0));
        }, 0);

      // Validation Scope: Only applies to POs with predefined quantities (not Open PO)
      const origOrdered = Number(it.ordered_qty !== undefined && it.ordered_qty !== null ? it.ordered_qty : (it.quantity || 0));
      const isOpen = it.has_fixed_qty === false || (it.has_fixed_qty !== true && origOrdered <= 0);
      if (isOpen) return; // Open POs NEVER restrict receipts and NEVER throw validation errors

      const maxRemaining = Math.max(0, origOrdered - prevAccepted);
      const itemName = it.item_name || it.item_code || "Item";

      if (maxRemaining === 0 && rec > 0) {
        errors.push(`Item "${itemName}": Already fully received (${prevAccepted} of ${origOrdered}). Cannot receive any more quantity.`);
      } else if (origOrdered > 0 && rec > origOrdered) {
        errors.push(`Item "${itemName}": Received quantity (${rec}) exceeds ordered quantity (${origOrdered}).`);
      } else if (rec > maxRemaining) {
        errors.push(`Item "${itemName}": Received quantity (${rec}) exceeds remaining PO quantity (${maxRemaining}). (Ordered: ${origOrdered}, Already Received: ${prevAccepted}).`);
      }
    });

    return errors;
  }, [activeGrnOrder, grnItemInputs, grns, editingGrn]);

  // Tax Invoice items pre-population when order / GRN selected
  const activeInvOrder = useMemo(() => {
    return orders.find(o => o.id === invSelectedOrderId);
  }, [invSelectedOrderId, orders]);

  const invGrnsForSelectedOrder = useMemo(() => {
    if (!activeInvOrder) return [];
    return grns.filter(g => isOrderMatch(g.po_id, g.po_number, activeInvOrder.id, activeInvOrder.order_number));
  }, [activeInvOrder, grns]);



  const activeInvGrn = useMemo(() => {
    if (!invSelectedGrnId) return undefined;
    return invGrnsForSelectedOrder.find(g => g.id === invSelectedGrnId);
  }, [invSelectedGrnId, invGrnsForSelectedOrder]);

  const activeInvItems = useMemo(() => {
    if (!activeInvOrder) return [];
    if (activeInvGrn) {
      const gItems = Array.isArray(activeInvGrn.items) ? activeInvGrn.items : [];
      return gItems.map((gi, idx) => {
        const orderMatch = activeInvOrder.items.find(oi => matchGrnItemToOrderItem(gi, oi));
        return {
          id: gi.id || `grn-item-${idx}`,
          item_code: gi.item_code || orderMatch?.item_code || "",
          item_name: gi.item_name || orderMatch?.item_name || gi.item_code,
          uom: gi.uom || orderMatch?.uom || "Nos",
          rate: Number(orderMatch?.rate ?? (gi as any).rate ?? 0),
          grnAcceptedQty: Number(gi.accepted_qty !== undefined ? gi.accepted_qty : (gi.received_qty ?? 0)),
        };
      });
    }
    return activeInvOrder.items.map(it => ({
      id: it.id,
      item_code: it.item_code,
      item_name: it.item_name || it.item_code,
      uom: it.uom,
      rate: Number(it.rate || 0),
      grnAcceptedQty: undefined as number | undefined,
    }));
  }, [activeInvOrder, activeInvGrn]);

  useEffect(() => {
    if (activeInvOrder) {
      const inputs: Record<string, { qty: number; rate: number }> = {};
      if (activeInvGrn) {
        activeInvItems.forEach(it => {
          const prevInvoicedForGrn = invoices
            .filter(i =>
              i.status !== "Cancelled" &&
              (i.grn_ids?.includes(activeInvGrn.id) || i.grn_numbers?.includes(activeInvGrn.grn_number))
            )
            .reduce((sum, inv) => {
              const match = inv.items?.find(ii => matchGrnItemToOrderItem(ii, it));
              return sum + Number(match?.invoiced_qty || 0);
            }, 0);
          const eligible = Math.max(0, Number(it.grnAcceptedQty || 0) - prevInvoicedForGrn);
          inputs[it.id] = { qty: eligible, rate: it.rate };
        });
      } else {
        activeInvOrder.items.forEach(it => {
          // Previously invoiced
          const prevInvoiced = invoices
            .filter(i => isOrderMatch(i.po_id, i.po_number, activeInvOrder.id, activeInvOrder.order_number) && i.status !== "Cancelled")
            .reduce((sum, inv) => {
              const match = inv.items?.find(ii => matchGrnItemToOrderItem(ii, it));
              return sum + Number(match?.invoiced_qty || 0);
            }, 0);

          // Accepted from GRNs
          const totalReceived = grns
            .filter(g => isOrderMatch(g.po_id, g.po_number, activeInvOrder.id, activeInvOrder.order_number) && g.status === "Accepted")
            .reduce((sum, g) => {
              const gItems = Array.isArray(g.items) ? g.items : [];
              let match = gItems.find(gi => matchGrnItemToOrderItem(gi, it));
              if (!match && gItems.length === 1 && activeInvOrder.items.length === 1) {
                match = gItems[0];
              }
              return sum + Number(match?.accepted_qty !== undefined ? match.accepted_qty : (match?.received_qty ?? 0));
            }, 0);

          const origOrdered = Number(it.ordered_qty !== undefined && it.ordered_qty !== null ? it.ordered_qty : (it.quantity || 0));
          const isOpen = it.has_fixed_qty === false || (it.has_fixed_qty !== true && origOrdered <= 0);
          const baseQty = isOpen ? totalReceived : (totalReceived > 0 ? totalReceived : origOrdered);
          const eligible = Math.max(0, baseQty - prevInvoiced);

          inputs[it.id] = {
            qty: eligible,
            rate: it.rate
          };
        });
      }
      setInvItemInputs(inputs);
    }
  }, [activeInvOrder, activeInvGrn, activeInvItems, invoices, grns]);

  // Outstanding summary for each invoice
  const invoicesWithBalances = useMemo(() => {
    return invoices.map(inv => {
      const balanceInfo = computeInvoiceOutstanding(inv, allocations, notes);
      return {
        ...inv,
        ...balanceInfo
      };
    });
  }, [invoices, allocations, notes]);

  const openGrnDocument = (g: GoodsReceivedNote) => {
    const parentOrder = orders.find(o => o.id === g.po_id || o.order_number === g.po_number);
    const supObj = dbVendors.find((v: any) =>
      v.id === g.vendor_id ||
      v.id === parentOrder?.party_id ||
      v.company_name === g.vendor_name ||
      v.name === g.vendor_name
    ) as any;
    const enrichedGrn: GoodsReceivedNote = {
      ...g,
      vendor_name: supObj?.company_name || supObj?.name || g.vendor_name || parentOrder?.party_name || "Vendor",
      vendor_address: g.vendor_address || supObj?.address || parentOrder?.party_address || "",
      vendor_gst: g.vendor_gst || supObj?.gst_no || supObj?.gst_details || parentOrder?.party_gst || "",
      vendor_pan: g.vendor_pan || supObj?.pan_no || (parentOrder as any)?.party_pan || (parentOrder as any)?.vendor_pan || "",
      payment_terms: g.payment_terms || supObj?.payment_terms || parentOrder?.payment_terms || "100% Advance",
    };
    setViewingPurchaseDoc({
      type: "GRN",
      data: enrichedGrn,
    });
  };

  const invGrnsWithBilling = useMemo(() => {
    if (!activeInvOrder) return [];
    return invGrnsForSelectedOrder
      .map((g) => {
        const gItems = Array.isArray(g.items) ? g.items : [];
        const grnTaxable = gItems.reduce((sum, gi) => {
          const orderMatch = activeInvOrder.items.find((oi) => matchGrnItemToOrderItem(gi, oi));
          const rate = Number(orderMatch?.rate ?? (gi as any).rate ?? 0);
          const qty = Number(gi.accepted_qty !== undefined ? gi.accepted_qty : (gi.received_qty ?? 0));
          return sum + qty * rate;
        }, 0);
        const totalAmount = Math.round(grnTaxable * 1.18 * 100) / 100;

        const hasAnyBill = invoicesWithBalances.some((inv) => {
          if (inv.status === "Cancelled") return false;
          const invItems = Array.isArray(inv.items) ? inv.items : [];
          if (invItems.some((ii) => ii.grn_id === g.id || ii.grn_number === g.grn_number)) {
            return true;
          }
          return (
            (Array.isArray(inv.grn_ids) && inv.grn_ids.includes(g.id)) ||
            (Array.isArray(inv.grn_numbers) && inv.grn_numbers.includes(g.grn_number))
          );
        });

        return {
          grn: g,
          grnTaxable,
          totalAmount,
          hasAnyBill,
        };
      })
      .filter((item) => !item.hasAnyBill);
  }, [activeInvOrder, invGrnsForSelectedOrder, invoicesWithBalances]);

  // Computed Invoice Total Draft
  const calculatedDraftInvoiceTotal = useMemo(() => {
    let taxable = 0;
    if (activeInvOrder && invGrnsForSelectedOrder.length > 0) {
      taxable = invGrnsWithBilling
        .filter((item) => invSelectedGrnIds.includes(item.grn.id))
        .reduce((sum, item) => sum + item.grnTaxable, 0);
    } else if (activeInvOrder && activeInvItems.length > 0) {
      activeInvItems.forEach(it => {
        const data = invItemInputs[it.id];
        if (data) {
          taxable += (Number(data.qty) || 0) * (Number(data.rate) || 0);
        }
      });
    } else {
      taxable = Number(invDirectTaxable) || 0;
    }
    taxable = Math.max(0, taxable - (Number(invDiscount) || 0));
    const cgst = taxable * 0.09;
    const sgst = taxable * 0.09;
    const total = taxable + cgst + sgst + (Number(invExtraCharges) || 0);
    return { taxable, cgst, sgst, igst: 0, total };
  }, [activeInvOrder, invGrnsForSelectedOrder.length, invGrnsWithBilling, invSelectedGrnIds, activeInvItems, invItemInputs, invDirectTaxable, invDiscount, invExtraCharges]);

  // Unique vendors for payment allocation
  const uniqueVendorsWithPendingBills = useMemo(() => {
    const map = new Map<string, { name: string; count: number; totalOutstanding: number }>();
    invoicesWithBalances.forEach(inv => {
      if (inv.outstandingBalance > 0) {
        const existing = map.get(inv.vendor_name) || { name: inv.vendor_name, count: 0, totalOutstanding: 0 };
        existing.count += 1;
        existing.totalOutstanding += inv.outstandingBalance;
        map.set(inv.vendor_name, existing);
      }
    });
    return Array.from(map.values());
  }, [invoicesWithBalances]);

  // Bills available for selected vendor in payment allocation modal
  const billsForSelectedVendor = useMemo(() => {
    if (!payVendorName) return [];
    return invoicesWithBalances.filter(inv => inv.vendor_name === payVendorName && inv.outstandingBalance > 0);
  }, [payVendorName, invoicesWithBalances]);

  // Sum of allocated amounts in payment modal
  const totalAllocatedInModal = useMemo(() => {
    return Object.values(billAllocationsInput).reduce((sum, val) => sum + (Number(val) || 0), 0);
  }, [billAllocationsInput]);

  // -------------------------------------------------------------
  // MUTATIONS
  // -------------------------------------------------------------

  // Save GRN
  const saveGrnMut = useMutation({
    mutationFn: async () => {
      if (!activeGrnOrder) throw new Error("Please select a Purchase Order");
      if (!grnNumberInput.trim()) throw new Error("Please enter GRN Number");
      if (grnValidationErrors.length > 0) {
        throw new Error(grnValidationErrors[0]);
      }

      // Strict enforcement for fixed PO items: cannot exceed remaining quantity
      for (const it of activeGrnOrder.items) {
        const origOrdered = Number(it.ordered_qty !== undefined && it.ordered_qty !== null ? it.ordered_qty : (it.quantity || 0));
        const isOpen = it.has_fixed_qty === false || (it.has_fixed_qty !== true && origOrdered <= 0);
        if (!isOpen) {
          const inp = grnItemInputs[it.id] || { received: 0, rejected: 0, batch: "LOT-01" };
          const rec = Number(inp.received) || 0;
          const prevAccepted = grns
            .filter(g => g.po_id === activeGrnOrder.id && g.status === "Accepted" &&
                         (!editingGrn || (g.id !== editingGrn.id && g.grn_number !== editingGrn.grn_number)))
            .reduce((sum, g) => {
              const match = g.items?.find(gi => gi.item_code === it.item_code);
              return sum + Number(match?.accepted_qty || 0);
            }, 0);
          const maxRemaining = Math.max(0, origOrdered - prevAccepted);
          if (rec > maxRemaining) {
            throw new Error(`Item "${it.item_name || it.item_code}": Received quantity (${rec}) cannot exceed remaining PO quantity (${maxRemaining}).`);
          }
        }
      }

      const grnLines: GrnItemLine[] = activeGrnOrder.items.map(it => {
        const inp = grnItemInputs[it.id] || { received: 0, rejected: 0, batch: "LOT-01" };
        const rec = Number(inp.received) || 0;
        const rej = Number(inp.rejected) || 0;
        const acc = Math.max(0, rec - rej);
        const prevAccepted = grns
          .filter(g => (g.po_id === activeGrnOrder.id || (activeGrnOrder.order_number && g.po_number === activeGrnOrder.order_number)) && g.status === "Accepted" &&
                       (!editingGrn || (g.id !== editingGrn.id && g.grn_number !== editingGrn.grn_number)))
          .reduce((sum, g) => {
            const gItems = Array.isArray(g.items) ? g.items : [];
            let match = gItems.find(gi => matchGrnItemToOrderItem(gi, it));
            if (!match && gItems.length === 1 && activeGrnOrder.items.length === 1) {
              match = gItems[0];
            }
            return sum + Number(match?.accepted_qty !== undefined ? match.accepted_qty : (match?.received_qty ?? 0));
          }, 0);
        return {
          id: `grn-item-${Date.now()}-${it.item_code}`,
          item_code: it.item_code,
          item_name: it.item_name,
          uom: it.uom,
          ordered_qty: it.quantity,
          previously_received_qty: it.received_qty ?? prevAccepted,
          received_qty: rec,
          rejected_qty: rej,
          accepted_qty: acc,
          storage_location: grnStorageLoc,
          batch_lot_no: inp.batch || "LOT-01"
        };
      });

      const totalReceived = grnLines.reduce((s, l) => s + l.received_qty, 0);
      const totalAccepted = grnLines.reduce((s, l) => s + l.accepted_qty, 0);
      const totalRejected = grnLines.reduce((s, l) => s + l.rejected_qty, 0);

      // Find supplier details to store on GRN
      const supObj = dbVendors.find((v: any) => v.id === activeGrnOrder.party_id || v.id === grnSelectedVendorId) as any;
      const supAddress = supObj?.address || activeGrnOrder.party_address || "";
      const supGst = supObj?.gst_no || supObj?.gst_details || (supObj as any)?.gst || activeGrnOrder.party_gst || "";
      const supPan = supObj?.pan_no || (activeGrnOrder as any).party_pan || (activeGrnOrder as any).vendor_pan || "";
      const supTerms = supObj?.payment_terms || activeGrnOrder.payment_terms || "100% Advance";

      const payload: GoodsReceivedNote = {
        id: editingGrn ? editingGrn.id : `grn_${Date.now()}`,
        grn_number: grnNumberInput.trim(),
        receipt_date: grnDateInput,
        po_id: activeGrnOrder.id,
        po_number: activeGrnOrder.order_number,
        vendor_id: activeGrnOrder.party_id,
        vendor_name: supObj?.company_name || supObj?.name || activeGrnOrder.party_name,
        vendor_address: supAddress,
        vendor_gst: supGst,
        vendor_pan: supPan,
        payment_terms: supTerms,
        delivery_challan_no: grnDcNo.trim() || undefined,
        vehicle_no: grnVehicleNo.trim() || undefined,
        transporter_name: grnTransporter.trim() || undefined,
        truck_weight: Number(grnTruckWeight) || undefined,
        overall_weight: Number(grnOverallWeight) || undefined,
        item_weight: Number(grnItemWeight) || undefined,
        has_weighbridge: isCase1OpenQtyPo || !!(grnTruckWeight && grnOverallWeight),
        qc_test_result: grnQcResult,
        storage_location: grnStorageLoc,
        items: grnLines,
        total_received_qty: totalReceived,
        total_accepted_qty: totalAccepted,
        total_rejected_qty: totalRejected,
        status: grnQcResult === "Fail" ? "Rejected" : "Accepted",
        created_at: editingGrn?.created_at || new Date().toISOString()
      };

      return await saveGrn(payload);
    },
    onSuccess: (saved) => {
      qc.invalidateQueries({ queryKey: ["goods_received_notes_list"] });
      qc.invalidateQueries({ queryKey: ["consolidated_purchase_orders"] });
      qc.invalidateQueries({ queryKey: ["work_orders_all"] });
      qc.invalidateQueries({ queryKey: ["inventory_raw_materials"] });
      qc.invalidateQueries({ queryKey: ["inventory_transactions"] });
      const isPassed = saved.qc_test_result === "Pass" && saved.status !== "Rejected";
      toast.success(
        editingGrn
          ? isPassed
            ? `GRN ${saved.grn_number} updated (QC Pass) — PO & Inventory stock resynced!`
            : `GRN ${saved.grn_number} updated (QC: ${saved.qc_test_result}) — Inventory stock held/reversed.`
          : isPassed
            ? `GRN ${saved.grn_number} passed QC & Inventory stock added!`
            : `GRN ${saved.grn_number} saved (QC: ${saved.qc_test_result}) — Stock will add only once QC is Pass.`
      );
      setIsGrnModalOpen(false);
      setEditingGrn(null);
      setGrnSelectedVendorId("");
      setGrnSelectedOrderId("");
    },
    onError: (err: any) => {
      toast.error(err.message || "Failed to save GRN");
    }
  });

  // Save Tax Invoice
  const saveInvoiceMut = useMutation({
    mutationFn: async () => {
      if (!invNumberInput.trim()) throw new Error("Please upload bill, scan QR, or enter Supplier Invoice Number");
      const vendorName = activeInvOrder?.party_name || availableVendors.find(v => v.id === invSelectedVendorId)?.name || "Vendor";

      // Check duplicates
      const cleanInvNum = invNumberInput.trim();
      const dup = invoices.find(i => 
        i.invoice_number.trim().toLowerCase() === cleanInvNum.toLowerCase() && 
        i.vendor_name.trim().toLowerCase() === vendorName.trim().toLowerCase()
      );
      if (dup) throw new Error(`Vendor Bill #${cleanInvNum} already exists for ${vendorName}. Please enter a unique invoice number.`);

      const invLines: InvoiceItemLine[] = [];
      let billedGrns: GoodsReceivedNote[] = [];
      if (activeInvOrder && invGrnsForSelectedOrder.length > 0) {
        const selectedGrns = invGrnsWithBilling.filter((item) => invSelectedGrnIds.includes(item.grn.id));
        if (selectedGrns.length === 0) {
          throw new Error("Please select at least one GRN to create a Vendor Bill.");
        }
        selectedGrns.forEach(({ grn }) => {
          billedGrns.push(grn);
          const gItems = Array.isArray(grn.items) ? grn.items : [];
          gItems.forEach((gi, idx) => {
            const orderMatch = activeInvOrder.items.find((oi) => matchGrnItemToOrderItem(gi, oi));
            const qty = Number(gi.accepted_qty !== undefined ? gi.accepted_qty : (gi.received_qty ?? 0));
            const rate = Number(orderMatch?.rate ?? (gi as any).rate ?? 0);
            if (qty > 0) {
              const taxable = qty * rate;
              const cgst = taxable * 0.09;
              const sgst = taxable * 0.09;
              invLines.push({
                id: `inv-line-${Date.now()}-${grn.grn_number}-${idx}`,
                grn_id: grn.id,
                grn_number: grn.grn_number,
                item_code: gi.item_code || orderMatch?.item_code || grn.grn_number,
                item_name: gi.item_name || orderMatch?.item_name || gi.item_code || `GRN ${grn.grn_number}`,
                uom: gi.uom || orderMatch?.uom || "Nos",
                invoiced_qty: qty,
                unit_rate: rate,
                taxable_amount: taxable,
                cgst_percent: 9,
                cgst_amount: cgst,
                sgst_percent: 9,
                sgst_amount: sgst,
                igst_percent: 0,
                igst_amount: 0,
                total_amount: taxable + cgst + sgst,
              });
            }
          });
        });
      } else if (activeInvOrder) {
        activeInvItems.forEach(it => {
          const inp = invItemInputs[it.id];
          const qty = Number(inp?.qty) || 0;
          const rate = Number(inp?.rate) || it.rate;
          if (qty > 0) {
            const taxable = qty * rate;
            const cgst = taxable * 0.09;
            const sgst = taxable * 0.09;
            invLines.push({
              id: `inv-line-${Date.now()}-${it.item_code}`,
              item_code: it.item_code,
              item_name: it.item_name,
              uom: it.uom,
              invoiced_qty: qty,
              unit_rate: rate,
              taxable_amount: taxable,
              cgst_percent: 9,
              cgst_amount: cgst,
              sgst_percent: 9,
              sgst_amount: sgst,
              igst_percent: 0,
              igst_amount: 0,
              total_amount: taxable + cgst + sgst
            });
          }
        });
      } else {
        const taxable = Number(invDirectTaxable) || 0;
        const cgst = taxable * 0.09;
        const sgst = taxable * 0.09;
        invLines.push({
          id: `inv-line-${Date.now()}-direct`,
          item_code: "DIRECT-INV",
          item_name: invFileName || "Uploaded Invoice Bill",
          uom: "Nos",
          invoiced_qty: 1,
          unit_rate: taxable,
          taxable_amount: taxable,
          cgst_percent: 9,
          cgst_amount: cgst,
          sgst_percent: 9,
          sgst_amount: sgst,
          igst_percent: 0,
          igst_amount: 0,
          total_amount: taxable + cgst + sgst
        });
      }

      if (invLines.length === 0 && (!activeInvOrder || calculatedDraftInvoiceTotal.taxable <= 0)) {
        throw new Error("At least one item must have invoiced quantity or amount greater than 0");
      }

      const linkedGrns = billedGrns.length > 0
        ? billedGrns
        : (activeInvGrn ? [activeInvGrn] : []);

      const invoiceId = (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function")
        ? crypto.randomUUID()
        : `ti_${Date.now()}`;

      const safeFileUrl = invFileUrl || undefined;

      const finalAttachments: InvoiceAttachment[] = invAttachments.length > 0
        ? invAttachments
        : (safeFileUrl ? [{
            id: `att_${Date.now()}`,
            name: invFileName || "Supplier Bill",
            url: safeFileUrl,
            size: invFileSize,
            type: invFileType,
            uploaded_at: new Date().toISOString()
          }] : []);

      const payload: TaxInvoice = {
        id: invoiceId,
        invoice_number: cleanInvNum,
        invoice_date: invDateInput,
        due_date: invDueDateInput,
        po_id: activeInvOrder?.id,
        po_number: activeInvOrder?.order_number,
        grn_ids: linkedGrns.map(g => g.id),
        grn_numbers: linkedGrns.map(g => g.grn_number),
        vendor_id: activeInvOrder?.party_id || invSelectedVendorId,
        vendor_name: vendorName,
        vendor_gst: activeInvOrder?.party_gst || availableVendors.find(v => v.id === invSelectedVendorId)?.gst,
        invoice_file_url: finalAttachments[0]?.url || safeFileUrl,
        invoice_file_name: finalAttachments[0]?.name || invFileName || undefined,
        invoice_file_size: finalAttachments[0]?.size || invFileSize,
        invoice_file_type: finalAttachments[0]?.type || invFileType,
        attachments: finalAttachments,
        qr_data: invQrRaw || undefined,
        irn_number: invIrn || undefined,
        is_qr_scanned: !!invQrRaw,
        items: invLines,
        taxable_subtotal: calculatedDraftInvoiceTotal.taxable,
        discount_amount: Number(invDiscount) || 0,
        extra_charges: Number(invExtraCharges) || 0,
        total_cgst: calculatedDraftInvoiceTotal.cgst,
        total_sgst: calculatedDraftInvoiceTotal.sgst,
        total_igst: 0,
        total_invoice_value: calculatedDraftInvoiceTotal.total,
        payment_terms: invPaymentTerms,
        status: "Approved",
        created_at: new Date().toISOString()
      };

      return await saveTaxInvoice(payload);
    },
    onSuccess: (saved) => {
      qc.invalidateQueries({ queryKey: ["tax_invoices_list"] });
      toast.success(`Vendor Bill ${saved.invoice_number} saved & liability posted!`);
      setIsInvoiceModalOpen(false);
      setInvSelectedOrderId("");
      setInvSelectedGrnId("");
      setInvSelectedGrnIds([]);
      setInvSelectedVendorId("");
      setInvoiceCurrentPage(1);
      setInvoiceSearch("");
      setInvoiceStatusFilter("ALL");
      setInvoiceColFilters(emptyColumnFilterState);
    },
    onError: (err: any) => {
      toast.error(err.message || "Failed to save vendor bill");
    }
  });

  // Save Bill Allocations
  const saveBillAllocationMut = useMutation({
    mutationFn: async () => {
      if (!payVendorName) throw new Error("Please select Vendor");
      const totalPay = Number(totalPaymentAmount) || 0;
      if (totalPay <= 0) throw new Error("Please enter a valid payment amount");
      if (totalAllocatedInModal > totalPay) {
        throw new Error(`Total allocated (₹${totalAllocatedInModal.toLocaleString("en-IN")}) exceeds total payment (₹${totalPay.toLocaleString("en-IN")})`);
      }

      const promises = Object.entries(billAllocationsInput).map(async ([invId, amount]) => {
        const allocAmt = Number(amount) || 0;
        if (allocAmt > 0) {
          const inv = invoicesWithBalances.find(i => i.id === invId);
          if (allocAmt > (inv?.outstandingBalance || 0)) {
            throw new Error(`Allocation for ${inv?.invoice_number} exceeds its outstanding balance`);
          }
          const allocation: BillPaymentAllocation = {
            id: `alloc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            invoice_id: invId,
            invoice_number: inv?.invoice_number || "INV",
            vendor_name: payVendorName,
            allocated_amount: allocAmt,
            allocation_date: payDate,
            reference_no: payRefNo.trim() || undefined,
            remarks: `Payment via ${payMode}`,
            created_at: new Date().toISOString()
          };
          return await saveBillAllocation(allocation);
        }
      });

      await Promise.all(promises);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["bill_payment_allocations_list"] });
      qc.invalidateQueries({ queryKey: ["tax_invoices_list"] });
      toast.success("Payment successfully allocated against selected invoices!");
      setIsPayModalOpen(false);
      setBillAllocationsInput({});
      setTotalPaymentAmount("");
      setPayRefNo("");
    },
    onError: (err: any) => {
      toast.error(err.message || "Failed to allocate payments");
    }
  });

  // Save Credit / Debit Note
  const saveNoteMut = useMutation({
    mutationFn: async () => {
      if (!noteInvoiceId) throw new Error("Please select a target Invoice");
      if (!noteNoInput.trim()) throw new Error("Please enter Note Number");
      const taxable = Number(noteTaxable) || 0;
      if (taxable <= 0) throw new Error("Please enter taxable amount");

      const targetInv = invoicesWithBalances.find(i => i.id === noteInvoiceId);
      if (!targetInv) throw new Error("Target invoice not found");

      const gst = taxable * (noteGstPercent / 100);
      const totalNote = taxable + gst;

      // Debit note validation: cannot exceed invoice outstanding
      if (noteType === "DEBIT_NOTE" && totalNote > targetInv.outstandingBalance) {
        throw new Error(`Debit Note amount (₹${totalNote.toLocaleString("en-IN")}) exceeds invoice outstanding balance (₹${targetInv.outstandingBalance.toLocaleString("en-IN")})`);
      }

      const notePayload: CreditDebitNote = {
        id: `cdn_${Date.now()}`,
        note_no: noteNoInput.trim(),
        note_type: noteType,
        note_date: noteDateInput,
        invoice_id: targetInv.id,
        invoice_number: targetInv.invoice_number,
        po_number: targetInv.po_number,
        vendor_id: targetInv.vendor_id,
        vendor_name: targetInv.vendor_name,
        reason: noteReason,
        taxable_amount: taxable,
        cgst_amount: gst / 2,
        sgst_amount: gst / 2,
        igst_amount: 0,
        total_amount: totalNote,
        remarks: noteRemarks.trim() || undefined,
        status: "Active",
        created_at: new Date().toISOString()
      };

      return await saveCreditDebitNote(notePayload);
    },
    onSuccess: (saved) => {
      qc.invalidateQueries({ queryKey: ["credit_debit_notes_list"] });
      qc.invalidateQueries({ queryKey: ["tax_invoices_list"] });
      toast.success(`${saved.note_type === "DEBIT_NOTE" ? "Debit Note" : "Credit Note"} ${saved.note_no} created & invoice balance adjusted!`);
      setIsNoteModalOpen(false);
      setNoteTaxable("");
      setNoteRemarks("");
    },
    onError: (err: any) => {
      toast.error(err.message || "Failed to save note");
    }
  });

  // Filtered Orders
  const filteredOrders = useMemo(() => {
    const base = orders.filter(o => {
      if (orderTypeFilter !== "ALL" && o.order_type !== orderTypeFilter) return false;
      if (!orderSearch.trim()) return true;
      const q = orderSearch.toLowerCase();
      return (
        o.order_number.toLowerCase().includes(q) ||
        o.party_name.toLowerCase().includes(q) ||
        o.project_name?.toLowerCase().includes(q)
      );
    });

    return applyColumnFilters(base, orderColFilters, (item, key) => {
      switch (key) {
        case "order_date": return item.order_date || "";
        case "voucher_no": return item.voucher_no || formatOrderVoucherNo(item);
        case "order_number": return item.order_number || "";
        case "order_type": return item.order_type || "";
        case "party_name": return item.party_name || "";
        case "project_name": return item.project_name || "Factory General";
        case "items_count": return String(item.items?.length || 0);
        case "grand_total": return String(item.grand_total ?? 0);
        case "status": return item.status || "";
        default: return (item as any)[key] ?? "";
      }
    });
  }, [orders, orderTypeFilter, orderSearch, orderColFilters]);

  // Derived Bill Payment Status & PO Open/Close Status per GRN
  const grnStatusMap = useMemo(() => {
    const map = new Map<string, {
      billStatus: "Fully Paid" | "Partially Paid" | "Unpaid" | "No Bill";
      poStatus: "Open PO" | "Close PO";
    }>();

    grns.forEach(g => {
      const activeBills = invoicesWithBalances.filter(
        inv => inv.status !== "Cancelled" && inv.status !== "Draft"
      );

      // Prefer direct GRN match; fall back to PO-level bills if no GRN-specific bill exists
      let matchedBills = activeBills.filter(
        inv =>
          (Array.isArray(inv.grn_ids) && inv.grn_ids.includes(g.id)) ||
          (Array.isArray(inv.grn_numbers) && inv.grn_numbers.includes(g.grn_number))
      );
      if (matchedBills.length === 0) {
        matchedBills = activeBills.filter(
          inv =>
            (!Array.isArray(inv.grn_ids) || inv.grn_ids.length === 0) &&
            isOrderMatch(inv.po_id, inv.po_number, g.po_id, g.po_number)
        );
      }

      let billStatus: "Fully Paid" | "Partially Paid" | "Unpaid" | "No Bill" = "No Bill";
      if (matchedBills.length > 0) {
        const totalOut = matchedBills.reduce((s, b) => s + Number(b.outstandingBalance || 0), 0);
        const totalSettled = matchedBills.reduce(
          (s, b) => s + Number(b.amountPaid || 0) + Number(b.debitNotesTotal || 0),
          0
        );
        if (totalOut <= 0.01) {
          billStatus = "Fully Paid";
        } else if (totalSettled > 0 || matchedBills.some(b => b.paymentStatus === "Partially Paid")) {
          billStatus = "Partially Paid";
        } else {
          billStatus = "Unpaid";
        }
      }

      const linkedOrder = orders.find(
        o => o.id === g.po_id || o.order_number === g.po_number
      );
      const isClosed =
        linkedOrder?.status === "Closed" || linkedOrder?.status === "Completed";
      const poStatus: "Open PO" | "Close PO" = isClosed ? "Close PO" : "Open PO";

      map.set(g.id, { billStatus, poStatus });
    });

    return map;
  }, [grns, invoicesWithBalances, orders]);

  // Filtered GRNs
  const filteredGrns = useMemo(() => {
    const base = grns.filter(g => {
      if (!grnSearch.trim()) return true;
      const q = grnSearch.toLowerCase();
      return (
        g.grn_number.toLowerCase().includes(q) ||
        g.po_number.toLowerCase().includes(q) ||
        g.vendor_name.toLowerCase().includes(q) ||
        (g.delivery_challan_no && g.delivery_challan_no.toLowerCase().includes(q)) ||
        (g.vehicle_no && g.vehicle_no.toLowerCase().includes(q))
      );
    }).filter(g => {
      if (grnQcFilter === "ALL") return true;
      return g.qc_test_result === grnQcFilter;
    });

    return applyColumnFilters(base, grnColFilters, (item, key) => {
      switch (key) {
        case "receipt_date": return item.receipt_date || "";
        case "grn_number": return item.grn_number || "";
        case "po_number": return item.po_number || "";
        case "vendor_name": return item.vendor_name || "";
        case "challan_vehicle": return `${item.delivery_challan_no || ""} ${item.vehicle_no || ""}`;
        case "received_qty": return String(item.total_received_qty ?? 0);
        case "accepted_qty": return String(item.total_accepted_qty ?? 0);
        case "qc_result": return item.qc_test_result || "";
        case "bill_po_status": {
          const st = grnStatusMap.get(item.id);
          return st ? `${st.billStatus} (${st.poStatus})` : "";
        }
        default: return (item as any)[key] ?? "";
      }
    });
  }, [grns, grnSearch, grnQcFilter, grnColFilters, grnStatusMap]);

  // Filtered Invoices
  const filteredInvoices = useMemo(() => {
    const base = invoicesWithBalances.filter(i => {
      if (!invoiceSearch.trim()) return true;
      const q = invoiceSearch.toLowerCase();
      return (
        i.invoice_number.toLowerCase().includes(q) ||
        i.vendor_name.toLowerCase().includes(q) ||
        i.po_number?.toLowerCase().includes(q)
      );
    }).filter(i => {
      if (invoiceStatusFilter === "ALL") return true;
      return i.paymentStatus === invoiceStatusFilter;
    });

    return applyColumnFilters(base, invoiceColFilters, (item, key) => {
      switch (key) {
        case "invoice_date": return item.invoice_date || "";
        case "invoice_number": return item.invoice_number || "";
        case "po_number": return item.po_number || "Direct";
        case "vendor_name": return item.vendor_name || "";
        case "taxable_subtotal": return String(item.taxable_subtotal ?? 0);
        case "gst": return String((Number(item.total_cgst || 0) + Number(item.total_sgst || 0) + Number(item.total_igst || 0)));
        case "total_invoice_value": return String(item.total_invoice_value ?? 0);
        case "outstandingBalance": return String(item.outstandingBalance ?? 0);
        case "paymentStatus": return item.paymentStatus || "";
        default: return (item as any)[key] ?? "";
      }
    });
  }, [invoicesWithBalances, invoiceSearch, invoiceStatusFilter, invoiceColFilters]);

  // Paginated Orders
  const orderRowsPerPage = orderPageSize === "all" ? Math.max(1, filteredOrders.length) : Number(orderPageSize);
  const orderTotalPages = Math.max(1, Math.ceil(filteredOrders.length / (orderPageSize === "all" ? 1 : orderRowsPerPage)));
  const orderStartIndex = (orderCurrentPage - 1) * orderRowsPerPage;
  const paginatedOrders = useMemo(() => {
    if (orderPageSize === "all") return filteredOrders;
    return filteredOrders.slice(orderStartIndex, orderStartIndex + orderRowsPerPage);
  }, [filteredOrders, orderStartIndex, orderRowsPerPage, orderPageSize]);

  // Paginated GRNs
  const grnRowsPerPage = grnPageSize === "all" ? Math.max(1, filteredGrns.length) : Number(grnPageSize);
  const grnTotalPages = Math.max(1, Math.ceil(filteredGrns.length / (grnPageSize === "all" ? 1 : grnRowsPerPage)));
  const grnStartIndex = (grnCurrentPage - 1) * grnRowsPerPage;
  const paginatedGrns = useMemo(() => {
    if (grnPageSize === "all") return filteredGrns;
    return filteredGrns.slice(grnStartIndex, grnStartIndex + grnRowsPerPage);
  }, [filteredGrns, grnStartIndex, grnRowsPerPage, grnPageSize]);

  // Paginated Invoices
  const invoiceRowsPerPage = invoicePageSize === "all" ? Math.max(1, filteredInvoices.length) : Number(invoicePageSize);
  const invoiceTotalPages = Math.max(1, Math.ceil(filteredInvoices.length / (invoicePageSize === "all" ? 1 : invoiceRowsPerPage)));
  const invoiceStartIndex = (invoiceCurrentPage - 1) * invoiceRowsPerPage;
  const paginatedInvoices = useMemo(() => {
    if (invoicePageSize === "all") return filteredInvoices;
    return filteredInvoices.slice(invoiceStartIndex, invoiceStartIndex + invoiceRowsPerPage);
  }, [filteredInvoices, invoiceStartIndex, invoiceRowsPerPage, invoicePageSize]);
  // Filtered Debit Notes
  const filteredDebitNotes = useMemo(() => {
    const base = notes.filter(n => n.note_type === "DEBIT_NOTE").filter(n => {
      if (!noteSearch.trim()) return true;
      const q = noteSearch.toLowerCase();
      return n.note_no.toLowerCase().includes(q) || n.vendor_name?.toLowerCase().includes(q);
    });

    return applyColumnFilters(base, noteColFilters, (item, key) => {
      switch (key) {
        case "note_date": return item.note_date || "";
        case "note_no": return item.note_no || "";
        case "note_type": return item.note_type || "";
        case "invoice_number": return item.invoice_number || item.invoice_id || "";
        case "vendor_name": return item.vendor_name || "";
        case "reason": return item.reason || "";
        case "taxable_amount": return String(item.taxable_amount ?? 0);
        case "total_amount": return String(item.total_amount ?? 0);
        default: return (item as any)[key] ?? "";
      }
    });
  }, [notes, noteSearch, noteColFilters]);

  // KPI Calculations
  const purchaseKpis = useMemo(() => {
    const totalOrderValue = orders.reduce((s, o) => s + Number(o.grand_total || 0), 0);
    const totalInvoiced = invoicesWithBalances.reduce((s, i) => s + Number(i.originalAmount || 0), 0);
    const totalPaid = invoicesWithBalances.reduce((s, i) => s + Number(i.amountPaid || 0), 0);
    const totalOutstanding = invoicesWithBalances.reduce((s, i) => s + Number(i.outstandingBalance || 0), 0);

    return {
      orderCount: orders.length,
      totalOrderValue,
      totalInvoiced,
      totalPaid,
      totalOutstanding,
      grnCount: grns.length
    };
  }, [orders, invoicesWithBalances, grns]);
  const renderPurchaseKpis = () => (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
      <div className="border border-border/70 rounded-md bg-muted/20 dark:bg-muted/10 p-2.5 sm:p-3 flex items-center justify-between">
        <div className="space-y-0.5 min-w-0">
          <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider truncate">Consolidated Orders</p>
          <p className="text-base sm:text-lg font-bold font-mono text-foreground truncate">
            ₹{purchaseKpis.totalOrderValue.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
          </p>
          <p className="text-[10px] text-muted-foreground truncate">{purchaseKpis.orderCount} POs & Work Orders</p>
        </div>
        <div className="h-8 w-8 rounded-md bg-blue-500/10 flex items-center justify-center text-blue-600 dark:text-blue-400 shrink-0 ml-2">
          <ShoppingCart className="h-4 w-4" />
        </div>
      </div>

      <div className="border border-border/70 rounded-md bg-muted/20 dark:bg-muted/10 p-2.5 sm:p-3 flex items-center justify-between">
        <div className="space-y-0.5 min-w-0">
          <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider truncate">Total Invoiced (Bills)</p>
          <p className="text-base sm:text-lg font-bold font-mono text-foreground truncate">
            ₹{purchaseKpis.totalInvoiced.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
          </p>
          <p className="text-[10px] text-muted-foreground truncate">{invoices.length} Vendor Bills Registered</p>
        </div>
        <div className="h-8 w-8 rounded-md bg-amber-500/10 flex items-center justify-center text-amber-600 dark:text-amber-400 shrink-0 ml-2">
          <Receipt className="h-4 w-4" />
        </div>
      </div>

      <div className="border border-border/70 rounded-md bg-muted/20 dark:bg-muted/10 p-2.5 sm:p-3 flex items-center justify-between">
        <div className="space-y-0.5 min-w-0">
          <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider truncate">Total Amount Paid</p>
          <p className="text-base sm:text-lg font-bold font-mono text-emerald-600 dark:text-emerald-400 truncate">
            ₹{purchaseKpis.totalPaid.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
          </p>
          <p className="text-[10px] text-muted-foreground truncate">Bill-to-Bill Settled</p>
        </div>
        <div className="h-8 w-8 rounded-md bg-emerald-500/10 flex items-center justify-center text-emerald-600 dark:text-emerald-400 shrink-0 ml-2">
          <CheckCircle2 className="h-4 w-4" />
        </div>
      </div>

      <div className="border border-border/70 rounded-md bg-muted/20 dark:bg-muted/10 p-2.5 sm:p-3 flex items-center justify-between">
        <div className="space-y-0.5 min-w-0">
          <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wider truncate">Net Outstanding Payable</p>
          <p className="text-base sm:text-lg font-bold font-mono text-rose-600 dark:text-rose-400 truncate">
            ₹{purchaseKpis.totalOutstanding.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
          </p>
          <p className="text-[10px] text-muted-foreground truncate">Live Vendor Balances</p>
        </div>
        <div className="h-8 w-8 rounded-md bg-rose-500/10 flex items-center justify-center text-rose-600 dark:text-rose-400 shrink-0 ml-2">
          <Scale className="h-4 w-4" />
        </div>
      </div>
    </div>
  );

  if (viewingPurchaseDoc) {
    const isOrderDoc = viewingPurchaseDoc.type === "PO" || viewingPurchaseDoc.type === "WO" || viewingPurchaseDoc.type === "SO";
    return (
      <div className="space-y-4 w-full px-4 sm:px-6 py-6">
        <PurchaseDocumentForm
          docType={viewingPurchaseDoc.type}
          initialData={viewingPurchaseDoc.data}
          onBack={() => setViewingPurchaseDoc(null)}
          readOnly={isOrderDoc}
          onDelete={
            viewingPurchaseDoc.type === "GRN" ? async () => {
              const grnData = viewingPurchaseDoc.data as GoodsReceivedNote;
              const grnNum = grnData.grn_number;
              if (confirm(`Are you sure you want to delete GRN "${grnNum}"? This will also update the received quantities in the associated Purchase Order.`)) {
                await deleteGrn(grnData.id, grnData.grn_number || grnNum);
                toast.success(`GRN ${grnNum} deleted successfully`);
                qc.invalidateQueries({ queryKey: ["goods_received_notes_list"] });
                qc.invalidateQueries({ queryKey: ["consolidated_purchase_orders"] });
                qc.invalidateQueries({ queryKey: ["work_orders_all"] });
                qc.invalidateQueries({ queryKey: ["inventory_raw_materials"] });
                qc.invalidateQueries({ queryKey: ["inventory_transactions"] });
                setViewingPurchaseDoc(null);
              }
            } : viewingPurchaseDoc.type === "TI" ? async () => {
              const invData = viewingPurchaseDoc.data as TaxInvoice;
              const invNum = invData.invoice_number;
              if (confirm(`Are you sure you want to delete Invoice "${invNum}"?`)) {
                await deleteTaxInvoice(invData.id, invData.invoice_number || invNum);
                toast.success(`Invoice ${invNum} deleted successfully`);
                qc.invalidateQueries({ queryKey: ["tax_invoices_list"] });
                qc.invalidateQueries({ queryKey: ["bill_payment_allocations_list"] });
                qc.invalidateQueries({ queryKey: ["consolidated_purchase_orders"] });
                setViewingPurchaseDoc(null);
              }
            } : undefined
          }
          onSave={async (savedDoc) => {
            if (viewingPurchaseDoc.type === "GRN") {
              await saveGrn(savedDoc);
              qc.invalidateQueries({ queryKey: ["goods_received_notes_list"] });
              qc.invalidateQueries({ queryKey: ["consolidated_purchase_orders"] });
              qc.invalidateQueries({ queryKey: ["work_orders_all"] });
              qc.invalidateQueries({ queryKey: ["inventory_raw_materials"] });
              qc.invalidateQueries({ queryKey: ["inventory_transactions"] });
            } else if (viewingPurchaseDoc.type === "TI") {
              await saveTaxInvoice(savedDoc);
              qc.invalidateQueries({ queryKey: ["tax_invoices_list"] });
            } else {
              // PO, SO, WO
              await saveConsolidatedOrder(savedDoc);
              qc.invalidateQueries({ queryKey: ["consolidated_orders"] });
              qc.invalidateQueries({ queryKey: ["consolidated_purchase_orders"] });
              qc.invalidateQueries({ queryKey: ["work_orders_all"] });
            }
            setViewingPurchaseDoc(null);
          }}
        />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background pb-6">
      <div className="p-3.5 sm:p-4 space-y-3 w-full">
        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">


        {/* ========================================================================= */}
        {/* TAB 1: PURCHASE ORDER PAGE (CONSOLIDATED)                                  */}
        {/* ========================================================================= */}
        {/* ========================================================================= */}
        {/* TAB 1: PURCHASE ORDER PAGE (CONSOLIDATED)                                  */}
        {/* ========================================================================= */}
        <TabsContent value="orders" className="space-y-3 mt-0">
          {/* Unified Card Section: 4 KPIs + Search & Filters */}
          <div className="border border-border rounded-md bg-card shadow-xs p-3 sm:p-3.5 space-y-3">
            {renderPurchaseKpis()}
            <div className="border-t border-border/60 pt-2.5 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
              <div className="flex flex-1 flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[200px] max-w-sm">
                  <Search className="h-3.5 w-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
                  <Input
                    placeholder="Search orders, vendors, projects..."
                    value={orderSearch}
                    onChange={(e) => {
                      setOrderSearch(e.target.value);
                      setOrderCurrentPage(1);
                    }}
                    className="h-8 pl-8 text-xs bg-background"
                  />
                </div>
                <Select value={orderTypeFilter} onValueChange={(val) => {
                  setOrderTypeFilter(val);
                  setOrderCurrentPage(1);
                }}>
                  <SelectTrigger className="h-8 text-xs w-44 bg-background">
                    <SelectValue placeholder="All Order Types" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL" className="text-xs">All Order Types</SelectItem>
                    <SelectItem value="Purchase Order" className="text-xs">Purchase Orders</SelectItem>
                    <SelectItem value="Labour Work Order" className="text-xs">Labour Work Orders</SelectItem>
                    <SelectItem value="Service Order" className="text-xs">Service Orders</SelectItem>
                  </SelectContent>
                </Select>
                {(orderSearch || orderTypeFilter !== "ALL") && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-8 text-xs text-muted-foreground hover:text-foreground"
                    onClick={() => {
                      setOrderSearch("");
                      setOrderTypeFilter("ALL");
                      setOrderCurrentPage(1);
                    }}
                  >
                    <RotateCcw className="h-3.5 w-3.5 mr-1" />
                    Reset
                  </Button>
                )}
              </div>
            </div>
          </div>

          {/* Consolidated Orders Table Card */}
          <div className="rounded-md border border-border bg-card overflow-hidden shadow-xs">
            

            <div className="overflow-x-auto overflow-y-auto max-h-[600px]">
              <Table className="border-collapse border-b border-border min-w-[1050px]">
                <TableHeader className="bg-muted/90 backdrop-blur-xs border-b border-border sticky top-0 z-10">
                  <TableRow className="border-b border-border text-[11px] font-bold uppercase tracking-wider text-black dark:text-zinc-100 [&_th]:text-black dark:[&_th]:text-zinc-100 [&_th]:font-bold whitespace-nowrap">
                    <TableHead className="py-2.5 px-2.5 border-r border-border text-center w-12 text-black dark:text-zinc-100 font-bold">
                      S.No
                    </TableHead>
                    <TableHead className="py-2.5 px-3 border-r border-border text-black dark:text-zinc-100 font-bold">
                      <ColumnFilterHeader
                        label="Order Date"
                        columnKey="order_date"
                        options={Array.from(new Set(orders.map(o => o.order_date).filter(Boolean)))}
                        state={orderColFilters}
                        onStateChange={setOrderColFilters}
                        className="text-black dark:text-zinc-100 font-bold"
                      />
                    </TableHead>
                    <TableHead className="py-2.5 px-3 border-r border-border text-black dark:text-zinc-100 font-bold">
                      <ColumnFilterHeader
                        label="Voucher No"
                        columnKey="voucher_no"
                        options={Array.from(new Set(orders.map(o => o.voucher_no || formatOrderVoucherNo(o)).filter(Boolean)))}
                        state={orderColFilters}
                        onStateChange={setOrderColFilters}
                        className="text-black dark:text-zinc-100 font-bold"
                      />
                    </TableHead>
                    <TableHead className="py-2.5 px-3 border-r border-border text-black dark:text-zinc-100 font-bold">
                      <ColumnFilterHeader
                        label="Order No"
                        columnKey="order_number"
                        options={Array.from(new Set(orders.map(o => o.order_number).filter(Boolean)))}
                        state={orderColFilters}
                        onStateChange={setOrderColFilters}
                        className="text-black dark:text-zinc-100 font-bold"
                      />
                    </TableHead>
                    <TableHead className="py-2.5 px-3 border-r border-border text-black dark:text-zinc-100 font-bold">
                      <ColumnFilterHeader
                        label="Type"
                        columnKey="order_type"
                        options={Array.from(new Set(orders.map(o => o.order_type).filter(Boolean)))}
                        state={orderColFilters}
                        onStateChange={setOrderColFilters}
                        className="text-black dark:text-zinc-100 font-bold"
                      />
                    </TableHead>
                    <TableHead className="py-2.5 px-3 border-r border-border text-black dark:text-zinc-100 font-bold">
                      <ColumnFilterHeader
                        label="Vendor / Party"
                        columnKey="party_name"
                        options={Array.from(new Set(orders.map(o => o.party_name).filter(Boolean)))}
                        state={orderColFilters}
                        onStateChange={setOrderColFilters}
                        className="text-black dark:text-zinc-100 font-bold"
                      />
                    </TableHead>
                    <TableHead className="py-2.5 px-3 border-r border-border text-black dark:text-zinc-100 font-bold">
                      <ColumnFilterHeader
                        label="Project"
                        columnKey="project_name"
                        options={Array.from(new Set(orders.map(o => o.project_name || "Factory General").filter(Boolean)))}
                        state={orderColFilters}
                        onStateChange={setOrderColFilters}
                        className="text-black dark:text-zinc-100 font-bold"
                      />
                    </TableHead>
                    <TableHead className="py-2.5 px-3 border-r border-border text-center text-black dark:text-zinc-100 font-bold">
                      <div className="flex justify-center">
                        <ColumnFilterHeader
                          label="Items"
                          columnKey="items_count"
                          state={orderColFilters}
                          onStateChange={setOrderColFilters}
                          className="text-black dark:text-zinc-100 font-bold"
                        />
                      </div>
                    </TableHead>
                    <TableHead className="py-2.5 px-3 border-r border-border text-right text-black dark:text-zinc-100 font-bold">
                      <div className="flex justify-end">
                        <ColumnFilterHeader
                          label="Order Value (₹)"
                          columnKey="grand_total"
                          state={orderColFilters}
                          onStateChange={setOrderColFilters}
                          className="text-black dark:text-zinc-100 font-bold justify-end"
                        />
                      </div>
                    </TableHead>
                    <TableHead className="py-2.5 px-3 border-r border-border text-center text-black dark:text-zinc-100 font-bold">
                      <div className="flex justify-center">
                        <ColumnFilterHeader
                          label="Status"
                          columnKey="status"
                          options={Array.from(new Set(orders.map(o => o.status).filter(Boolean)))}
                          state={orderColFilters}
                          onStateChange={setOrderColFilters}
                          className="text-black dark:text-zinc-100 font-bold"
                        />
                      </div>
                    </TableHead>
                    <TableHead className="py-2.5 px-3 text-right text-black dark:text-zinc-100 font-bold">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {loadingOrders ? (
                    <TableRow>
                      <TableCell colSpan={11} className="text-center py-10 text-muted-foreground text-xs">Loading consolidated orders...</TableCell>
                    </TableRow>
                  ) : filteredOrders.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={11} className="text-center py-10 text-muted-foreground text-xs">No orders found.</TableCell>
                    </TableRow>
                  ) : (
                    paginatedOrders.map((o, index) => (
                      <TableRow key={o.id} className="hover:bg-muted/10 text-xs border-b border-border">
                        <TableCell className="py-2.5 px-2.5 font-mono text-center text-xs text-muted-foreground border-r border-border">
                          {orderStartIndex + index + 1}
                        </TableCell>
                        <TableCell className="p-3 font-mono border-r border-border whitespace-nowrap">{formatDateDMY(o.order_date)}</TableCell>
                        <TableCell className="p-3 font-mono font-bold text-primary border-r border-border whitespace-nowrap">
                          <span className="px-2 py-0.5 rounded bg-primary/10 border border-primary/20 text-primary font-mono text-xs font-semibold">
                            {o.voucher_no || formatOrderVoucherNo(o)}
                          </span>
                        </TableCell>
                        <TableCell className="p-3 font-mono font-bold text-foreground border-r border-border whitespace-nowrap">{o.order_number}</TableCell>
                        <TableCell className="p-3 border-r border-border">
                          <span className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold border pointer-events-none select-none transition-none shadow-none ${
                            o.order_type === "Purchase Order" ? "bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300 border-blue-300" :
                            o.order_type === "Labour Work Order" ? "bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300 border-amber-300" :
                            o.order_type === "Sales Order" ? "bg-purple-50 text-purple-700 dark:bg-purple-950/40 dark:text-purple-300 border-purple-300" :
                            "bg-zinc-50 text-zinc-700 border-zinc-300"
                          }`}>
                            {o.order_type}
                          </span>
                        </TableCell>
                        <TableCell className="p-3 border-r border-border">
                          <div className="font-semibold text-foreground">{o.party_name}</div>
                          {o.party_gst && <div className="text-[10px] text-muted-foreground font-mono">GST: {o.party_gst}</div>}
                        </TableCell>
                        <TableCell className="p-3 border-r border-border text-muted-foreground">{o.project_name || "Factory General"}</TableCell>
                        <TableCell className="p-3 text-center border-r border-border font-mono">{o.items?.length || 0} items</TableCell>
                        <TableCell className="p-3 text-right font-mono font-bold text-foreground border-r border-border">
                          ₹{Number(o.grand_total).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                        </TableCell>
                        <TableCell className="p-3 text-center border-r border-border">
                          <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 pointer-events-none select-none transition-none shadow-none">
                            {o.status}
                          </span>
                        </TableCell>
                        <TableCell className="p-3 text-right">
                          <div className="flex items-center justify-end gap-1">
                            <Button
                              variant="ghost"
                              size="icon"
                              title={`View ${o.order_type} Document (Read-Only)`}
                              onClick={() => {
                                const supObj = dbVendors.find((v: any) => v.id === o.party_id || v.company_name === o.party_name || v.name === o.party_name) as any;
                                const enrichedOrder: ConsolidatedOrder = {
                                  ...o,
                                  party_name: supObj?.company_name || supObj?.name || o.party_name,
                                  party_address: o.party_address || supObj?.address || "",
                                  party_gst: o.party_gst || supObj?.gst_no || supObj?.gst_details || "",
                                  party_pan: (o as any).party_pan || supObj?.pan_no || "",
                                  vendor_pan: (o as any).vendor_pan || supObj?.pan_no || "",
                                  payment_terms: o.payment_terms || supObj?.payment_terms || "100% Advance",
                                };
                                setViewingPurchaseDoc({
                                  type: getOrderDocType(o.order_type),
                                  data: enrichedOrder
                                });
                              }}
                              className="h-7 w-7 text-muted-foreground hover:text-primary cursor-pointer"
                            >
                              <Eye className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              title="Create GRN against this order"
                              onClick={() => {
                                setGrnSelectedOrderId(o.id);
                                setActiveTab("grn");
                                setIsGrnModalOpen(true);
                              }}
                              className="h-7 text-[11px] gap-1 px-2 text-emerald-700 dark:text-emerald-400"
                            >
                              <Truck className="h-3 w-3" /> GRN
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              title="Create Vendor Bill against this order"
                              onClick={() => {
                                setInvSelectedOrderId(o.id);
                                setActiveTab("invoices");
                                setIsInvoiceModalOpen(true);
                              }}
                              className="h-7 text-[11px] gap-1 px-2 text-blue-700 dark:text-blue-400"
                            >
                              <Receipt className="h-3 w-3" /> Vendor Bill
                            </Button>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>

            {/* Pagination Footer */}
            <div style={{ display: "none" }} className="px-3.5 py-2 border-t border-border bg-card flex flex-col sm:flex-row items-center justify-between gap-2.5 text-xs text-muted-foreground">
              <div className="flex items-center gap-2">
                <span className="text-[11px]">Rows per page:</span>
                <Select
                  value={orderPageSize}
                  onValueChange={(val) => {
                    setOrderPageSize(val);
                    setOrderCurrentPage(1);
                  }}
                >
                  <SelectTrigger className="h-7 w-20 text-xs bg-background">
                    <SelectValue placeholder={orderPageSize} />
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
                  Showing {filteredOrders.length === 0 ? 0 : orderStartIndex + 1} to{" "}
                  {Math.min(orderStartIndex + orderRowsPerPage, filteredOrders.length)} of {filteredOrders.length} entries
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={orderCurrentPage <= 1 || orderPageSize === "all"}
                  onClick={() => setOrderCurrentPage((p) => Math.max(1, p - 1))}
                  className="h-7 px-2 text-xs"
                >
                  <ChevronLeft className="h-3.5 w-3.5 mr-1" /> Previous
                </Button>
                <span className="px-2 font-mono text-[11px] font-medium text-foreground">
                  Page {orderCurrentPage} of {orderTotalPages}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={orderCurrentPage >= orderTotalPages || orderPageSize === "all"}
                  onClick={() => setOrderCurrentPage((p) => Math.min(orderTotalPages, p + 1))}
                  className="h-7 px-2 text-xs"
                >
                  Next <ChevronRight className="h-3.5 w-3.5 ml-1" />
                </Button>
              </div>
            </div>
          </div>
        </TabsContent>

        {/* ========================================================================= */}
        {/* TAB 2: GRN (GOODS RECEIVED NOTE)                                           */}
        {/* ========================================================================= */}
        <TabsContent value="grn" className="space-y-3 mt-0">
          {!isGrnModalOpen ? (
            <>
              {/* Unified Card Section: 4 KPIs + Search + QC Filter + Action Button */}
              <div className="border border-border rounded-md bg-card shadow-xs p-3 sm:p-3.5 space-y-3">
                {renderPurchaseKpis()}
                <div className="border-t border-border/60 pt-2.5 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
                  <div className="flex flex-1 flex-wrap items-center gap-2">
                    <div className="relative flex-1 min-w-[200px] max-w-sm">
                      <Search className="h-3.5 w-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
                      <Input
                        placeholder="Search GRN, PO, vendor, DC, vehicle..."
                        value={grnSearch}
                        onChange={(e) => {
                          setGrnSearch(e.target.value);
                          setGrnCurrentPage(1);
                        }}
                        className="h-8 pl-8 text-xs bg-background"
                      />
                    </div>
                    <Select value={grnQcFilter} onValueChange={(val) => {
                      setGrnQcFilter(val);
                      setGrnCurrentPage(1);
                    }}>
                      <SelectTrigger className="h-8 text-xs w-36 bg-background">
                        <SelectValue placeholder="All QC Results" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="ALL" className="text-xs">All QC Results</SelectItem>
                        <SelectItem value="Pass" className="text-xs">Pass</SelectItem>
                        <SelectItem value="Conditional" className="text-xs">Conditional</SelectItem>
                        <SelectItem value="Fail" className="text-xs">Fail</SelectItem>
                      </SelectContent>
                    </Select>
                    {(grnSearch || grnQcFilter !== "ALL") && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-8 text-xs text-muted-foreground hover:text-foreground"
                        onClick={() => {
                          setGrnSearch("");
                          setGrnQcFilter("ALL");
                          setGrnCurrentPage(1);
                        }}
                      >
                        <RotateCcw className="h-3.5 w-3.5 mr-1" />
                        Reset
                      </Button>
                    )}
                  </div>

                  <Button 
                    size="sm" 
                    onClick={handleOpenGrnModal} 
                    className="h-8 text-xs gap-1.5 bg-primary text-primary-foreground font-semibold shadow-xs"
                  >
                    <Plus className="h-3.5 w-3.5" /> New GRN Receipt
                  </Button>
                </div>
              </div>

              {/* GRN Table Card */}
              <div className="rounded-md border border-border bg-card overflow-hidden shadow-xs">
                

                <div className="overflow-x-auto overflow-y-auto max-h-[600px]">
                  <Table className="border-collapse border-b border-border min-w-[1050px]">
                    <TableHeader className="bg-muted/90 backdrop-blur-xs border-b border-border sticky top-0 z-10">
                      <TableRow className="border-b border-border text-[11px] font-bold uppercase tracking-wider text-black dark:text-zinc-100 [&_th]:text-black dark:[&_th]:text-zinc-100 [&_th]:font-bold whitespace-nowrap">
                        <TableHead className="py-2.5 px-2.5 border-r border-border text-center w-12 text-black dark:text-zinc-100 font-bold">
                          S.No
                        </TableHead>
                        <TableHead className="py-2.5 px-3 border-r border-border text-black dark:text-zinc-100 font-bold">
                          <ColumnFilterHeader
                            label="Receipt Date"
                            columnKey="receipt_date"
                            options={Array.from(new Set(grns.map(g => g.receipt_date).filter(Boolean)))}
                            state={grnColFilters}
                            onStateChange={setGrnColFilters}
                            className="text-black dark:text-zinc-100 font-bold"
                          />
                        </TableHead>
                        <TableHead className="py-2.5 px-3 border-r border-border text-black dark:text-zinc-100 font-bold">
                          <ColumnFilterHeader
                            label="GRN Number"
                            columnKey="grn_number"
                            options={Array.from(new Set(grns.map(g => g.grn_number).filter(Boolean)))}
                            state={grnColFilters}
                            onStateChange={setGrnColFilters}
                            className="text-black dark:text-zinc-100 font-bold"
                          />
                        </TableHead>
                        <TableHead className="py-2.5 px-3 border-r border-border text-black dark:text-zinc-100 font-bold">
                          <ColumnFilterHeader
                            label="Linked PO / WO"
                            columnKey="po_number"
                            options={Array.from(new Set(grns.map(g => g.po_number).filter(Boolean)))}
                            state={grnColFilters}
                            onStateChange={setGrnColFilters}
                            className="text-black dark:text-zinc-100 font-bold"
                          />
                        </TableHead>
                        <TableHead className="py-2.5 px-3 border-r border-border text-black dark:text-zinc-100 font-bold">
                          <ColumnFilterHeader
                            label="Vendor / Supplier"
                            columnKey="vendor_name"
                            options={Array.from(new Set(grns.map(g => g.vendor_name).filter(Boolean)))}
                            state={grnColFilters}
                            onStateChange={setGrnColFilters}
                            className="text-black dark:text-zinc-100 font-bold"
                          />
                        </TableHead>
                        <TableHead className="py-2.5 px-3 border-r border-border text-center text-black dark:text-zinc-100 font-bold">
                          <div className="flex justify-center">
                            <ColumnFilterHeader
                              label="Bill & PO Status"
                              columnKey="bill_po_status"
                              data={grns.map(g => {
                                const st = grnStatusMap.get(g.id);
                                return { bill_po_status: st ? `${st.billStatus} (${st.poStatus})` : "" };
                              })}
                              state={grnColFilters}
                              onStateChange={setGrnColFilters}
                              className="text-black dark:text-zinc-100 font-bold"
                            />
                          </div>
                        </TableHead>
                        <TableHead className="py-2.5 px-3 border-r border-border text-right text-black dark:text-zinc-100 font-bold">
                          <div className="flex justify-end">
                            <ColumnFilterHeader
                              label="Received Qty"
                              columnKey="received_qty"
                              state={grnColFilters}
                              onStateChange={setGrnColFilters}
                              className="text-black dark:text-zinc-100 font-bold justify-end"
                            />
                          </div>
                        </TableHead>
                        <TableHead className="py-2.5 px-3 border-r border-border text-right text-black dark:text-zinc-100 font-bold">
                          <div className="flex justify-end">
                            <ColumnFilterHeader
                              label="Accepted Qty"
                              columnKey="accepted_qty"
                              state={grnColFilters}
                              onStateChange={setGrnColFilters}
                              className="text-black dark:text-zinc-100 font-bold justify-end"
                            />
                          </div>
                        </TableHead>
                        <TableHead className="py-2.5 px-3 border-r border-border text-center text-black dark:text-zinc-100 font-bold">
                          <div className="flex justify-center">
                            <ColumnFilterHeader
                              label="QC Result"
                              columnKey="qc_result"
                              options={["Pass", "Conditional", "Fail"]}
                              state={grnColFilters}
                              onStateChange={setGrnColFilters}
                              className="text-black dark:text-zinc-100 font-bold"
                            />
                          </div>
                        </TableHead>
                        <TableHead className="py-2.5 px-3 border-r border-border text-black dark:text-zinc-100 font-bold">
                          <ColumnFilterHeader
                            label="Delivery Challan / Vehicle"
                            columnKey="challan_vehicle"
                            options={Array.from(new Set(grns.map(g => g.delivery_challan_no || g.vehicle_no).filter(Boolean))) as string[]}
                            state={grnColFilters}
                            onStateChange={setGrnColFilters}
                            className="text-black dark:text-zinc-100 font-bold"
                          />
                        </TableHead>
                        <TableHead className="py-2.5 px-3 text-right text-black dark:text-zinc-100 font-bold">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {loadingGrns ? (
                        <TableRow>
                          <TableCell colSpan={11} className="text-center py-10 text-muted-foreground text-xs">Loading GRN records...</TableCell>
                        </TableRow>
                      ) : filteredGrns.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={11} className="text-center py-10 text-muted-foreground text-xs">No GRN records created yet.</TableCell>
                        </TableRow>
                      ) : (
                        paginatedGrns.map((g, index) => (
                          <TableRow key={g.id} className="hover:bg-muted/10 text-xs border-b border-border">
                            <TableCell className="py-2.5 px-2.5 font-mono text-center text-xs text-muted-foreground border-r border-border">
                              {grnStartIndex + index + 1}
                            </TableCell>
                            <TableCell className="p-3 font-mono border-r border-border whitespace-nowrap">{formatDateDMY(g.receipt_date)}</TableCell>
                            <TableCell className="p-3 font-mono font-bold border-r border-border whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => openGrnDocument(g)}
                                className="text-primary hover:underline cursor-pointer font-mono font-bold"
                                title="Click to view GRN details"
                              >
                                {g.grn_number}
                              </button>
                            </TableCell>
                            <TableCell className="p-3 font-mono border-r border-border text-primary">{g.po_number}</TableCell>
                            <TableCell className="p-3 border-r border-border font-semibold text-foreground">{g.vendor_name}</TableCell>
                            <TableCell className="p-3 text-center border-r border-border whitespace-nowrap">
                              {(() => {
                                const st = grnStatusMap.get(g.id) || { billStatus: "No Bill", poStatus: "Open PO" };
                                const billCls =
                                  st.billStatus === "Fully Paid"
                                    ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                                    : st.billStatus === "Partially Paid"
                                      ? "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300"
                                      : st.billStatus === "Unpaid"
                                        ? "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
                                        : "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300";
                                const poCls =
                                  st.poStatus === "Close PO"
                                    ? "bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-300"
                                    : "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300";
                                return (
                                  <div className="flex flex-row items-center justify-center gap-1.5 whitespace-nowrap">
                                    <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold select-none pointer-events-none ${billCls}`}>
                                      {st.billStatus}
                                    </span>
                                    <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-semibold select-none pointer-events-none ${poCls}`}>
                                      {st.poStatus}
                                    </span>
                                  </div>
                                );
                              })()}
                            </TableCell>
                            <TableCell className="p-3 text-right font-mono border-r border-border font-bold">
                              {Number(g.total_received_qty).toLocaleString("en-IN")}
                            </TableCell>
                            <TableCell className="p-3 text-right font-mono border-r border-border font-bold text-emerald-600 dark:text-emerald-400">
                              {Number(g.total_accepted_qty).toLocaleString("en-IN")}
                            </TableCell>
                            <TableCell className="p-3 text-center border-r border-border">
                              <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold select-none pointer-events-none transition-none shadow-none ${
                                g.qc_test_result === "Pass" ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300" :
                                g.qc_test_result === "Conditional" ? "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300" :
                                "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300"
                              }`}>
                                {g.qc_test_result}
                              </span>
                            </TableCell>
                            <TableCell className="p-3 border-r border-border text-[11px] text-muted-foreground font-mono">
                              {g.delivery_challan_no ? `DC: ${g.delivery_challan_no}` : "—"}
                              {g.vehicle_no ? ` • ${g.vehicle_no}` : ""}
                            </TableCell>
                            <TableCell className="p-3 text-right">
                              <div className="flex items-center justify-end gap-1">
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  title="View & Edit GRN Document"
                                  onClick={() => {
                                    const parentOrder = orders.find(o => o.id === g.po_id || o.order_number === g.po_number);
                                    const supObj = dbVendors.find((v: any) => v.id === g.vendor_id || v.id === parentOrder?.party_id || v.company_name === g.vendor_name || v.name === g.vendor_name) as any;
                                    const enrichedGrn: GoodsReceivedNote = {
                                      ...g,
                                      vendor_name: supObj?.company_name || supObj?.name || g.vendor_name || parentOrder?.party_name || "Vendor",
                                      vendor_address: g.vendor_address || supObj?.address || parentOrder?.party_address || "",
                                      vendor_gst: g.vendor_gst || supObj?.gst_no || supObj?.gst_details || parentOrder?.party_gst || "",
                                      vendor_pan: g.vendor_pan || supObj?.pan_no || (parentOrder as any)?.party_pan || (parentOrder as any)?.vendor_pan || "",
                                      payment_terms: g.payment_terms || supObj?.payment_terms || parentOrder?.payment_terms || "100% Advance",
                                    };
                                    setViewingPurchaseDoc({
                                      type: "GRN",
                                      data: enrichedGrn
                                    });
                                  }}
                                  className="h-7 w-7 text-muted-foreground hover:text-primary cursor-pointer"
                                >
                                  <Eye className="h-3.5 w-3.5" />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  title={`Edit GRN ${g.grn_number}`}
                                  onClick={() => handleEditGrn(g)}
                                  className="h-7 w-7 text-amber-600 hover:text-amber-700 hover:bg-amber-50 dark:hover:bg-amber-950/40 cursor-pointer"
                                >
                                  <Edit3 className="h-3.5 w-3.5" />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  title={`Delete GRN ${g.grn_number}`}
                                  onClick={() => setGrnToDelete(g)}
                                  className="h-7 w-7 text-rose-600 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                              </div>
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </div>

                {/* Pagination Footer */}
                <div style={{ display: "none" }} className="px-3.5 py-2 border-t border-border bg-card flex flex-col sm:flex-row items-center justify-between gap-2.5 text-xs text-muted-foreground">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px]">Rows per page:</span>
                    <Select
                      value={grnPageSize}
                      onValueChange={(val) => {
                        setGrnPageSize(val);
                        setGrnCurrentPage(1);
                      }}
                    >
                      <SelectTrigger className="h-7 w-20 text-xs bg-background">
                        <SelectValue placeholder={grnPageSize} />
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
                      Showing {filteredGrns.length === 0 ? 0 : grnStartIndex + 1} to{" "}
                      {Math.min(grnStartIndex + grnRowsPerPage, filteredGrns.length)} of {filteredGrns.length} entries
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={grnCurrentPage <= 1 || grnPageSize === "all"}
                      onClick={() => setGrnCurrentPage((p) => Math.max(1, p - 1))}
                      className="h-7 px-2 text-xs"
                    >
                      <ChevronLeft className="h-3.5 w-3.5 mr-1" /> Previous
                    </Button>
                    <span className="px-2 font-mono text-[11px] font-medium text-foreground">
                      Page {grnCurrentPage} of {grnTotalPages}
                    </span>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={grnCurrentPage >= grnTotalPages || grnPageSize === "all"}
                      onClick={() => setGrnCurrentPage((p) => Math.min(grnTotalPages, p + 1))}
                      className="h-7 px-2 text-xs"
                    >
                      Next <ChevronRight className="h-3.5 w-3.5 ml-1" />
                    </Button>
                  </div>
                </div>
              </div>
            </>
          ) : (
            /* Open GRN Form in the same page with back option */
            <div className="space-y-3">
              {/* Top Back Navigation Bar */}
              <div className="flex items-center justify-between gap-3 p-3 bg-card border border-border rounded-md shadow-xs">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setIsGrnModalOpen(false);
                    setEditingGrn(null);
                  }}
                  className="gap-1.5 h-8 text-xs font-semibold"
                >
                  <ArrowLeft className="h-3.5 w-3.5" /> Back to GRN Records
                </Button>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-emerald-600 flex items-center gap-1">
                    <Truck className="h-4 w-4" />
                    {editingGrn 
                      ? `Edit Goods Received Note (GRN) — ${editingGrn.grn_number}` 
                      : "Record Goods Received Note (GRN) & Weighbridge Entry"}
                  </span>
                </div>
              </div>

              {/* Form Container Card */}
              <div className="rounded-md border border-border bg-card p-4 sm:p-5 shadow-xs space-y-4">
                {/* GRN Form Body */}
          <div className="space-y-4 py-2 text-xs">
            {/* Step 1: Vendor-first Selection & PO Link */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 p-3 rounded-sm border border-border bg-muted/20">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-primary">1. Select Vendor / Supplier *</Label>
                <Select
                  value={grnSelectedVendorId}
                  onValueChange={(val) => {
                    setGrnSelectedVendorId(val);
                    setGrnSelectedOrderId("");
                  }}
                >
                  <SelectTrigger className="h-8 text-xs bg-background font-medium">
                    <SelectValue placeholder="-- Choose Vendor First --" />
                  </SelectTrigger>
                  <SelectContent className="max-h-[260px] overflow-y-auto">
                    {availableVendors.map(v => (
                      <SelectItem key={v.id} value={v.id} className="text-xs">
                        {v.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-primary">2. Select Purchase Order (PO) *</Label>
                <Select
                  value={grnSelectedOrderId}
                  onValueChange={setGrnSelectedOrderId}
                  disabled={!grnSelectedVendorId}
                >
                  <SelectTrigger className="h-8 text-xs bg-background font-medium">
                    <SelectValue placeholder={!grnSelectedVendorId ? "First select a vendor" : (posForSelectedVendor.length === 0 ? "No active POs found" : "-- Choose Active PO --")} />
                  </SelectTrigger>
                  <SelectContent className="max-h-[260px] overflow-y-auto">
                    {posForSelectedVendor.map(o => (
                      <SelectItem key={o.id} value={o.id} className="text-xs">
                        <span className="font-bold">{o.order_number}</span> &bull; {o.order_date ? formatDateDMY(o.order_date) : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {grnSelectedVendorId && posForSelectedVendor.length === 0 && (
                  <p className="text-[10px] text-amber-600 font-medium">No open/active POs found for this vendor (closed POs are excluded).</p>
                )}
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-semibold">GRN Number *</Label>
                  <span className="text-[10px] text-emerald-600 font-mono font-medium">Auto FY Series</span>
                </div>
                <Input
                  value={grnNumberInput}
                  onChange={e => setGrnNumberInput(e.target.value)}
                  className="h-8 bg-background font-mono font-bold text-foreground"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold">Receipt Date *</Label>
                <Input type="date" value={grnDateInput} onChange={e => setGrnDateInput(e.target.value)} className="h-8 bg-background" />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold">Delivery Challan (DC) Ref</Label>
                <Input placeholder="e.g. DC-98421" value={grnDcNo} onChange={e => setGrnDcNo(e.target.value)} className="h-8 bg-background font-mono" />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold">Vehicle Number</Label>
                <Input placeholder="e.g. TN 09 BK 4102" value={grnVehicleNo} onChange={e => setGrnVehicleNo(e.target.value)} className="h-8 bg-background font-mono" />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold">Transporter Name</Label>
                <Input placeholder="e.g. VRL Logistics" value={grnTransporter} onChange={e => setGrnTransporter(e.target.value)} className="h-8 bg-background" />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold">QC Inspection Result *</Label>
                <Select value={grnQcResult} onValueChange={(val: any) => setGrnQcResult(val)}>
                  <SelectTrigger className="h-8 text-xs bg-background">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Pass">Pass (100% Accepted)</SelectItem>
                    <SelectItem value="Conditional">Conditional Acceptance</SelectItem>
                    <SelectItem value="Fail">Fail (Rejected)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold">Storage Location</Label>
                <Select value={grnStorageLoc} onValueChange={setGrnStorageLoc}>
                  <SelectTrigger className="h-8 text-xs bg-background">
                    <SelectValue placeholder="Select storage location..." />
                  </SelectTrigger>
                  <SelectContent>
                    {grnLocationOptions.length === 0 ? (
                      <SelectItem value="Main Yard">Main Yard</SelectItem>
                    ) : (
                      grnLocationOptions.map((loc) => (
                        <SelectItem key={loc} value={loc}>
                          {loc}
                        </SelectItem>
                      ))
                    )}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Weighbridge Section */}
            {activeGrnOrder && (
              <div className={`p-3.5 rounded-sm border ${isCase1OpenQtyPo ? "border-amber-400/60 bg-amber-50/50 dark:bg-amber-950/20" : "border-border bg-muted/10"} space-y-3`}>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-border pb-2">
                  <div className="flex items-center gap-2">
                    <Scale className="h-4 w-4 text-primary" />
                    <span className="font-bold text-xs uppercase tracking-wide text-foreground">
                      Weighbridge Entry Section
                    </span>
                    {isCase1OpenQtyPo ? (
                      <Badge variant="outline" className="text-[10px] bg-amber-100 text-amber-800 border-amber-300">
                        Required for Open Qty PO
                      </Badge>
                    ) : (
                      <span className="text-[10px] text-muted-foreground">(Optional for fixed quantity items)</span>
                    )}
                  </div>
                  {grnItemWeight > 0 && (
                    <Button
                      size="sm"
                      variant="outline"
                      type="button"
                      onClick={() => {
                        // Apply net weight to open quantity line or first item
                        const targetItem = activeGrnOrder.items.find(it => it.has_fixed_qty === false || !it.quantity || it.quantity === 0) || activeGrnOrder.items[0];
                        if (targetItem) {
                          setGrnItemInputs(prev => ({
                            ...prev,
                            [targetItem.id]: {
                              ...(prev[targetItem.id] || { rejected: 0, batch: "LOT-01" }),
                              received: grnItemWeight
                            }
                          }));
                          toast.success(`Applied Net Weight (${grnItemWeight} kg) to "${targetItem.item_name}" received qty`);
                        }
                      }}
                      className="h-7 text-xs gap-1.5 font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border-emerald-300 dark:bg-emerald-950/40 dark:text-emerald-300"
                    >
                      <Check className="h-3.5 w-3.5" /> Apply Net Weight ({grnItemWeight.toLocaleString("en-IN")}) to Item
                    </Button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1">
                    <Label className="text-xs font-semibold">Truck Weight (Tare Weight in kg / MT)</Label>
                    <Input
                      type="number"
                      placeholder="e.g. 14500"
                      value={grnTruckWeight}
                      onChange={e => setGrnTruckWeight(e.target.value === "" ? "" : Number(e.target.value))}
                      className="h-8 bg-background font-mono font-bold"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs font-semibold">Overall Weight (Gross Weight in kg / MT)</Label>
                    <Input
                      type="number"
                      placeholder="e.g. 38200"
                      value={grnOverallWeight}
                      onChange={e => setGrnOverallWeight(e.target.value === "" ? "" : Number(e.target.value))}
                      className="h-8 bg-background font-mono font-bold"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs font-semibold">Item Weight (Net = Gross − Tare)</Label>
                    <div className="h-8 px-3 rounded-md border border-border bg-muted/40 flex items-center justify-between font-mono font-bold text-foreground">
                      <span>{grnItemWeight > 0 ? grnItemWeight.toLocaleString("en-IN") : "0"}</span>
                      <span className="text-[10px] text-muted-foreground font-normal">kg / units</span>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Step 2: Item Quantities Grid & Cumulative Tracking */}
            {activeGrnOrder && (
              <div className="space-y-2">
                <div className="flex justify-between items-center">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-foreground">
                    Items In Order: {activeGrnOrder.order_number} ({activeGrnOrder.party_name})
                  </h4>
                  <span className="text-[11px] text-muted-foreground">Cumulative receipt tracking updated across all GRNs</span>
                </div>

                <div className="border border-border rounded-sm overflow-hidden">
                  <Table>
                    <TableHeader className="bg-muted/40">
                      <TableRow className="text-[11px] font-bold">
                        <TableHead className="py-2 px-3">Item Name</TableHead>
                        <TableHead className="py-2 px-3 text-center">UOM</TableHead>
                        <TableHead className="py-2 px-3 text-right">Ordered Qty</TableHead>
                        <TableHead className="py-2 px-3 text-right">Prev Received</TableHead>
                        <TableHead className="py-2 px-3 text-right">This Receipt Qty *</TableHead>
                        <TableHead className="py-2 px-3 text-right">Rejected Qty</TableHead>
                        <TableHead className="py-2 px-3 text-right">Accepted Net</TableHead>
                        <TableHead className="py-2 px-3 text-right">Remaining Balance</TableHead>
                        <TableHead className="py-2 px-3">Batch / Lot</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {activeGrnOrder.items.map(it => {
                        const inp = grnItemInputs[it.id] || { received: 0, rejected: 0, batch: "LOT-01" };
                        const prevAccepted = grns
                          .filter(g => (g.po_id === activeGrnOrder.id || (activeGrnOrder.order_number && g.po_number === activeGrnOrder.order_number)) && g.status === "Accepted" &&
                                       (!editingGrn || (g.id !== editingGrn.id && g.grn_number !== editingGrn.grn_number)))
                          .reduce((sum, g) => {
                            const gItems = Array.isArray(g.items) ? g.items : [];
                            let match = gItems.find(gi => matchGrnItemToOrderItem(gi, it));
                            if (!match && gItems.length === 1 && activeGrnOrder.items.length === 1) {
                              match = gItems[0];
                            }
                            return sum + Number(match?.accepted_qty !== undefined ? match.accepted_qty : (match?.received_qty ?? 0));
                          }, 0);
                        const origOrdered = Number(it.ordered_qty !== undefined && it.ordered_qty !== null ? it.ordered_qty : (it.quantity || 0));
                        const isOpenQty = it.has_fixed_qty === false || (it.has_fixed_qty !== true && origOrdered <= 0);
                        const maxRemaining = isOpenQty ? 0 : Math.max(0, origOrdered - prevAccepted);
                        const rec = Number(inp.received) || 0;
                        const rej = Number(inp.rejected) || 0;
                        const netAcceptedThisGrn = Math.max(0, rec - rej);
                        const cumulativeTotal = prevAccepted + netAcceptedThisGrn;

                        // Validation checks for predefined POs ONLY (Open PO has no restrictions)
                        const isOverOrdered = !isOpenQty && origOrdered > 0 && rec > origOrdered;
                        const isOverRemaining = !isOpenQty && !isOverOrdered && rec > maxRemaining;
                        const hasQtyError = !isOpenQty && (isOverOrdered || isOverRemaining);
                        const remainingBalance = isOpenQty ? null : Math.max(0, maxRemaining - rec);

                        return (
                          <TableRow key={it.id} className={`text-xs ${hasQtyError ? "bg-rose-50/40 dark:bg-rose-950/20" : ""}`}>
                            <td className="p-2.5 font-medium">{it.item_name || it.item_code}</td>
                            <td className="p-2.5 text-center font-mono">{it.uom}</td>
                            <td className="p-2.5 text-right font-mono">
                              {isOpenQty ? (
                                <Badge variant="outline" className="text-[10px] bg-amber-50 text-amber-700 border-amber-300">
                                  Open Qty
                                </Badge>
                              ) : (
                                <span className="font-semibold text-foreground">{origOrdered}</span>
                              )}
                            </td>
                            <td className="p-2.5 text-right font-mono text-muted-foreground">
                              {prevAccepted.toLocaleString("en-IN")}
                            </td>
                            <td className="p-2.5 text-right">
                              <Input
                                type="number"
                                min={0}
                                max={isOpenQty ? undefined : maxRemaining}
                                disabled={!isOpenQty && maxRemaining === 0}
                                value={inp.received}
                                onChange={e => {
                                  let val = Number(e.target.value);
                                  if (!isOpenQty && val > maxRemaining) {
                                    toast.warning(`Cannot exceed remaining quantity (${maxRemaining}) for ${it.item_name || it.item_code || 'item'}`);
                                    val = maxRemaining;
                                  }
                                  setGrnItemInputs(prev => ({
                                    ...prev,
                                    [it.id]: { ...inp, received: val }
                                  }));
                                }}
                                className={`h-7 w-28 text-right font-mono font-bold text-xs ${
                                  hasQtyError
                                    ? "border-rose-500 bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:border-rose-600 focus-visible:ring-rose-500"
                                    : ""
                                }`}
                              />
                              {hasQtyError && (
                                <span className="text-[10px] text-rose-600 dark:text-rose-400 font-bold block mt-0.5 text-right whitespace-nowrap">
                                  {maxRemaining === 0 ? `Fully received (${origOrdered})` : isOverOrdered ? `Exceeds ordered (${origOrdered})` : `Exceeds remaining (${maxRemaining})`}
                                </span>
                              )}
                            </td>
                            <td className="p-2.5 text-right">
                              <Input
                                type="number"
                                value={inp.rejected}
                                onChange={e => setGrnItemInputs(prev => ({
                                  ...prev,
                                  [it.id]: { ...inp, rejected: Number(e.target.value) }
                                }))}
                                className="h-7 w-20 text-right font-mono text-xs text-rose-600"
                              />
                            </td>
                            <td className="p-2.5 text-right font-mono font-bold text-emerald-600 dark:text-emerald-400">
                              {netAcceptedThisGrn.toLocaleString("en-IN")}
                            </td>
                            <td className="p-2.5 text-right font-mono">
                              {isOpenQty ? (
                                <span className="font-bold text-primary">
                                  {cumulativeTotal.toLocaleString("en-IN")} (Total)
                                </span>
                              ) : maxRemaining === 0 ? (
                                <Badge variant="outline" className="text-[10px] bg-emerald-50 text-emerald-700 border-emerald-300 font-bold">
                                  Fully Received
                                </Badge>
                              ) : hasQtyError ? (
                                <span className="font-bold text-rose-600 bg-rose-50 dark:bg-rose-950/50 px-1.5 py-0.5 rounded text-[11px] border border-rose-200 dark:border-rose-800 inline-block">
                                  Exceeds by {(rec - maxRemaining).toLocaleString("en-IN")}
                                </span>
                              ) : (
                                <span className={remainingBalance === 0 ? "font-bold text-emerald-600" : "font-medium text-amber-600"}>
                                  {remainingBalance?.toLocaleString("en-IN")} rem.
                                </span>
                              )}
                            </td>
                            <td className="p-2.5">
                              <Input
                                value={inp.batch}
                                onChange={e => setGrnItemInputs(prev => ({
                                  ...prev,
                                  [it.id]: { ...inp, batch: e.target.value }
                                }))}
                                className="h-7 w-28 text-xs font-mono"
                              />
                            </td>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>

                {/* Real-time Quantity Validation Error Alert */}
                {grnValidationErrors.length > 0 && (
                  <div className="rounded border border-rose-300 bg-rose-50/90 dark:bg-rose-950/40 p-2.5 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2 font-medium">
                    <AlertCircle className="h-4 w-4 shrink-0 text-rose-600 mt-0.5" />
                    <div className="space-y-0.5">
                      <div className="font-bold text-rose-800 dark:text-rose-200">Quantity Validation Warning:</div>
                      {grnValidationErrors.map((err, idx) => (
                        <div key={idx}>&bull; {err}</div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

                {/* Form Action Footer */}
                <div className="flex items-center justify-end gap-2 pt-3 border-t border-border">
                  <Button variant="outline" size="sm" onClick={() => {
                    setIsGrnModalOpen(false);
                    setEditingGrn(null);
                  }}>Cancel</Button>
                  <Button 
                    size="sm" 
                    onClick={() => saveGrnMut.mutate()} 
                    disabled={saveGrnMut.isPending || !grnSelectedOrderId || grnValidationErrors.length > 0}
                    className="bg-primary text-primary-foreground font-semibold"
                  >
                    {saveGrnMut.isPending 
                      ? (editingGrn ? "Updating GRN..." : "Posting GRN...") 
                      : (editingGrn ? "Update GRN & Resync PO" : "Confirm & Post GRN")}
                  </Button>
                </div>
              </div>
            </div>
          )}
        </TabsContent>

        {/* ========================================================================= */}
        {/* TAB 3: VENDOR BILLS                                                        */}
        {/* ========================================================================= */}
        <TabsContent value="invoices" className="space-y-3 mt-0">
          {!isInvoiceModalOpen ? (
            <>
              {/* Unified Card Section: 4 KPIs + Search + Payment Status Filter + Action Button */}
              <div className="border border-border rounded-md bg-card shadow-xs p-3 sm:p-3.5 space-y-3">
                {renderPurchaseKpis()}
                <div className="border-t border-border/60 pt-2.5 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
                  <div className="flex flex-1 flex-wrap items-center gap-2">
                    <div className="relative flex-1 min-w-[200px] max-w-sm">
                      <Search className="h-3.5 w-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
                      <Input
                        placeholder="Search bill no, vendor, order..."
                        value={invoiceSearch}
                        onChange={(e) => {
                          setInvoiceSearch(e.target.value);
                          setInvoiceCurrentPage(1);
                        }}
                        className="h-8 pl-8 text-xs bg-background"
                      />
                    </div>
                    <Select value={invoiceStatusFilter} onValueChange={(val) => {
                      setInvoiceStatusFilter(val);
                      setInvoiceCurrentPage(1);
                    }}>
                      <SelectTrigger className="h-8 text-xs w-36 bg-background">
                        <SelectValue placeholder="All Statuses" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="ALL" className="text-xs">All Statuses</SelectItem>
                        <SelectItem value="Unpaid" className="text-xs">Unpaid</SelectItem>
                        <SelectItem value="Partially Paid" className="text-xs">Partially Paid</SelectItem>
                        <SelectItem value="Fully Paid" className="text-xs">Fully Paid</SelectItem>
                      </SelectContent>
                    </Select>
                    {(invoiceSearch || invoiceStatusFilter !== "ALL") && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-8 text-xs text-muted-foreground hover:text-foreground"
                        onClick={() => {
                          setInvoiceSearch("");
                          setInvoiceStatusFilter("ALL");
                          setInvoiceCurrentPage(1);
                        }}
                      >
                        <RotateCcw className="h-3.5 w-3.5 mr-1" />
                        Reset
                      </Button>
                    )}
                  </div>

                  <Button 
                    size="sm" 
                    onClick={handleOpenInvoiceModal} 
                    className="h-8 text-xs gap-1.5 bg-primary text-primary-foreground font-semibold shadow-xs"
                  >
                    <Plus className="h-3.5 w-3.5" /> Record Vendor Bill
                  </Button>
                </div>
              </div>

              {/* Vendor Bills Table Card */}
              <div className="rounded-md border border-border bg-card overflow-hidden shadow-xs">
                

                <div className="overflow-x-auto overflow-y-auto max-h-[600px]">
                  <Table className="border-collapse border-b border-border min-w-[1050px]">
                    <TableHeader className="bg-muted/90 backdrop-blur-xs border-b border-border sticky top-0 z-10">
                      <TableRow className="border-b border-border text-[11px] font-bold uppercase tracking-wider text-black dark:text-zinc-100 [&_th]:text-black dark:[&_th]:text-zinc-100 [&_th]:font-bold whitespace-nowrap">
                        <TableHead className="py-2.5 px-2.5 border-r border-border text-center w-12 text-black dark:text-zinc-100 font-bold">
                          S.No
                        </TableHead>
                        <TableHead className="py-2.5 px-3 border-r border-border text-black dark:text-zinc-100 font-bold">
                          <ColumnFilterHeader
                            label="Bill Date"
                            columnKey="invoice_date"
                            options={Array.from(new Set(invoices.map(i => i.invoice_date).filter(Boolean)))}
                            state={invoiceColFilters}
                            onStateChange={setInvoiceColFilters}
                            className="text-black dark:text-zinc-100 font-bold"
                          />
                        </TableHead>
                        <TableHead className="py-2.5 px-3 border-r border-border text-black dark:text-zinc-100 font-bold">
                          <ColumnFilterHeader
                            label="Invoice No"
                            columnKey="invoice_number"
                            options={Array.from(new Set(invoices.map(i => i.invoice_number).filter(Boolean)))}
                            state={invoiceColFilters}
                            onStateChange={setInvoiceColFilters}
                            className="text-black dark:text-zinc-100 font-bold"
                          />
                        </TableHead>
                        <TableHead className="py-2.5 px-3 border-r border-border text-black dark:text-zinc-100 font-bold">
                          <ColumnFilterHeader
                            label="Linked Order"
                            columnKey="po_number"
                            options={Array.from(new Set(invoices.map(i => i.po_number || "Direct").filter(Boolean)))}
                            state={invoiceColFilters}
                            onStateChange={setInvoiceColFilters}
                            className="text-black dark:text-zinc-100 font-bold"
                          />
                        </TableHead>
                        <TableHead className="py-2.5 px-3 border-r border-border text-black dark:text-zinc-100 font-bold">
                          <ColumnFilterHeader
                            label="Supplier / Vendor"
                            columnKey="vendor_name"
                            options={Array.from(new Set(invoices.map(i => i.vendor_name).filter(Boolean)))}
                            state={invoiceColFilters}
                            onStateChange={setInvoiceColFilters}
                            className="text-black dark:text-zinc-100 font-bold"
                          />
                        </TableHead>
                        <TableHead className="py-2.5 px-3 border-r border-border text-right text-black dark:text-zinc-100 font-bold">
                          <div className="flex justify-end">
                            <ColumnFilterHeader
                              label="Taxable (₹)"
                              columnKey="taxable_subtotal"
                              state={invoiceColFilters}
                              onStateChange={setInvoiceColFilters}
                              className="text-black dark:text-zinc-100 font-bold justify-end"
                            />
                          </div>
                        </TableHead>
                        <TableHead className="py-2.5 px-3 border-r border-border text-right text-black dark:text-zinc-100 font-bold">
                          <div className="flex justify-end">
                            <ColumnFilterHeader
                              label="GST (₹)"
                              columnKey="gst"
                              state={invoiceColFilters}
                              onStateChange={setInvoiceColFilters}
                              className="text-black dark:text-zinc-100 font-bold justify-end"
                            />
                          </div>
                        </TableHead>
                        <TableHead className="py-2.5 px-3 border-r border-border text-right text-black dark:text-zinc-100 font-bold">
                          <div className="flex justify-end">
                            <ColumnFilterHeader
                              label="Total Bill (₹)"
                              columnKey="total_invoice_value"
                              state={invoiceColFilters}
                              onStateChange={setInvoiceColFilters}
                              className="text-black dark:text-zinc-100 font-bold justify-end"
                            />
                          </div>
                        </TableHead>
                        <TableHead className="py-2.5 px-3 border-r border-border text-right text-black dark:text-zinc-100 font-bold">
                          <div className="flex justify-end">
                            <ColumnFilterHeader
                              label="Outstanding (₹)"
                              columnKey="outstandingBalance"
                              state={invoiceColFilters}
                              onStateChange={setInvoiceColFilters}
                              className="text-black dark:text-zinc-100 font-bold justify-end"
                            />
                          </div>
                        </TableHead>
                        <TableHead className="py-2.5 px-3 border-r border-border text-center text-black dark:text-zinc-100 font-bold">
                          <div className="flex justify-center">
                            <ColumnFilterHeader
                              label="Status"
                              columnKey="paymentStatus"
                              options={["Fully Paid", "Partially Paid", "Unpaid"]}
                              state={invoiceColFilters}
                              onStateChange={setInvoiceColFilters}
                              className="text-black dark:text-zinc-100 font-bold"
                            />
                          </div>
                        </TableHead>
                        <TableHead className="py-2.5 px-3 text-right text-black dark:text-zinc-100 font-bold">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {loadingInvoices ? (
                        <TableRow>
                          <TableCell colSpan={11} className="text-center py-10 text-muted-foreground text-xs">Loading supplier invoices...</TableCell>
                        </TableRow>
                      ) : filteredInvoices.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={11} className="text-center py-10 text-muted-foreground text-xs">No vendor bills recorded yet.</TableCell>
                        </TableRow>
                      ) : (
                        paginatedInvoices.map((i, index) => (
                          <TableRow key={i.id} className="hover:bg-muted/10 text-xs border-b border-border">
                            <TableCell className="py-2.5 px-2.5 font-mono text-center text-xs text-muted-foreground border-r border-border">
                              {invoiceStartIndex + index + 1}
                            </TableCell>
                            <TableCell className="p-3 font-mono border-r border-border whitespace-nowrap">{formatDateDMY(i.invoice_date)}</TableCell>
                            <TableCell className="p-3 font-mono font-bold text-foreground border-r border-border whitespace-nowrap">
                              <div className="flex items-center gap-1.5">
                                {(() => {
                                  const atts = getInvoiceAttachments(i);
                                  return (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setPreviewBillInvoice(i);
                                          setPreviewBillAttIndex(0);
                                          setPreviewBillUrl(atts[0]?.url || i.invoice_file_url || "");
                                          setPreviewBillName(atts[0]?.name || i.invoice_file_name || `Invoice-${i.invoice_number}`);
                                          setPreviewBillOpen(true);
                                        }}
                                        className="hover:underline hover:text-primary cursor-pointer font-bold text-foreground text-left"
                                        title="Click to view/preview attached bill(s)"
                                      >
                                        {i.invoice_number}
                                      </button>
                                      {i.irn_number && (
                                        <Badge variant="outline" className="text-[9px] px-1 py-0 bg-emerald-50 text-emerald-700 border-emerald-300 pointer-events-none select-none transition-none shadow-none">
                                          e-Inv
                                        </Badge>
                                      )}
                                      {atts.length > 1 ? (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setPreviewBillInvoice(i);
                                            setPreviewBillAttIndex(0);
                                            setPreviewBillUrl(atts[0]?.url || "");
                                            setPreviewBillName(atts[0]?.name || `Invoice-${i.invoice_number}`);
                                            setPreviewBillOpen(true);
                                          }}
                                          title={`${atts.length} attached bills. Click to view all.`}
                                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-blue-50 text-blue-700 hover:bg-blue-100 dark:bg-blue-950/40 dark:text-blue-300 border border-blue-200 cursor-pointer"
                                        >
                                          <Paperclip className="h-3 w-3" />
                                          <span>{atts.length} Bills</span>
                                        </button>
                                      ) : (atts.length === 1 || i.invoice_file_url || i.invoice_file_name) ? (
                                        <button
                                          type="button"
                                          onClick={() => {
                                            setPreviewBillInvoice(i);
                                            setPreviewBillAttIndex(0);
                                            setPreviewBillUrl(atts[0]?.url || i.invoice_file_url || "");
                                            setPreviewBillName(atts[0]?.name || i.invoice_file_name || `Invoice-${i.invoice_number}`);
                                            setPreviewBillOpen(true);
                                          }}
                                          title={i.invoice_file_name ? `Preview ${i.invoice_file_name}` : "Preview attached bill"}
                                          className="inline-flex items-center hover:scale-125 transition-transform cursor-pointer"
                                        >
                                          <Paperclip className="h-3.5 w-3.5 text-blue-500 hover:text-blue-600" />
                                        </button>
                                      ) : null}
                                    </>
                                  );
                                })()}
                              </div>
                            </TableCell>
                            <TableCell className="p-3 font-mono border-r border-border text-primary">{i.po_number || "Direct"}</TableCell>
                            <TableCell className="p-3 border-r border-border">
                              <div className="font-semibold text-foreground">{i.vendor_name}</div>
                              {i.vendor_gst && <div className="text-[10px] text-muted-foreground font-mono">GST: {i.vendor_gst}</div>}
                            </TableCell>
                            <TableCell className="p-3 text-right font-mono border-r border-border">
                              ₹{Number(i.taxable_subtotal).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                            </TableCell>
                            <TableCell className="p-3 text-right font-mono border-r border-border text-muted-foreground">
                              ₹{(Number(i.total_cgst || 0) + Number(i.total_sgst || 0) + Number(i.total_igst || 0)).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                            </TableCell>
                            <TableCell className="p-3 text-right font-mono font-bold text-foreground border-r border-border">
                              ₹{Number(i.total_invoice_value).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                            </TableCell>
                            <TableCell className="p-3 text-right font-mono font-bold text-rose-600 dark:text-rose-400 border-r border-border">
                              ₹{Number(i.outstandingBalance).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                            </TableCell>
                            <TableCell className="p-3 text-center border-r border-border">
                              <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold border pointer-events-none select-none transition-none shadow-none ${
                                i.paymentStatus === "Fully Paid" ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 border-emerald-300" :
                                i.paymentStatus === "Partially Paid" ? "bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300 border-blue-300" :
                                "bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300 border-rose-300"
                              }`}>
                                {i.paymentStatus}
                              </span>
                            </TableCell>
                            <TableCell className="p-3 text-right">
                              <div className="flex items-center justify-end gap-1">
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  title={`View / Preview Uploaded Bill (${(() => {
                                    const atts = getInvoiceAttachments(i);
                                    return atts.length > 1 ? `${atts.length} files attached` : (i.invoice_file_name || i.invoice_number);
                                  })()})`}
                                  onClick={() => {
                                    const atts = getInvoiceAttachments(i);
                                    setPreviewBillInvoice(i);
                                    setPreviewBillAttIndex(0);
                                    setPreviewBillUrl(atts[0]?.url || i.invoice_file_url || "");
                                    setPreviewBillName(atts[0]?.name || i.invoice_file_name || `Invoice-${i.invoice_number}`);
                                    setPreviewBillOpen(true);
                                  }}
                                  className="h-7 w-7 text-blue-600 hover:text-blue-700 hover:bg-blue-50 dark:hover:bg-blue-950 cursor-pointer"
                                >
                                  <Eye className="h-3.5 w-3.5" />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  title="View & Edit ERP Bill Form"
                                  onClick={() => setViewingPurchaseDoc({
                                    type: "TI",
                                    data: i
                                  })}
                                  className="h-7 w-7 text-muted-foreground hover:text-primary cursor-pointer"
                                >
                                  <FileText className="h-3.5 w-3.5" />
                                </Button>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  title="Create Debit/Credit Note against this bill"
                                  onClick={() => { setNoteInvoiceId(i.id); setIsNoteModalOpen(true); }}
                                  className="h-7 text-[11px] px-2 text-rose-700 dark:text-rose-400"
                                >
                                  Note
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  title={`Delete Invoice ${i.invoice_number}`}
                                  onClick={() => setInvoiceToDelete(i)}
                                  className="h-7 w-7 text-rose-600 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                              </div>
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </div>

                {/* Pagination Footer */}
                <div style={{ display: "none" }} className="px-3.5 py-2 border-t border-border bg-card flex flex-col sm:flex-row items-center justify-between gap-2.5 text-xs text-muted-foreground">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px]">Rows per page:</span>
                    <Select
                      value={invoicePageSize}
                      onValueChange={(val) => {
                        setInvoicePageSize(val);
                        setInvoiceCurrentPage(1);
                      }}
                    >
                      <SelectTrigger className="h-7 w-20 text-xs bg-background">
                        <SelectValue placeholder={invoicePageSize} />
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
                      Showing {filteredInvoices.length === 0 ? 0 : invoiceStartIndex + 1} to{" "}
                      {Math.min(invoiceStartIndex + invoiceRowsPerPage, filteredInvoices.length)} of {filteredInvoices.length} entries
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={invoiceCurrentPage <= 1 || invoicePageSize === "all"}
                      onClick={() => setInvoiceCurrentPage((p) => Math.max(1, p - 1))}
                      className="h-7 px-2 text-xs"
                    >
                      <ChevronLeft className="h-3.5 w-3.5 mr-1" /> Previous
                    </Button>
                    <span className="px-2 font-mono text-[11px] font-medium text-foreground">
                      Page {invoiceCurrentPage} of {invoiceTotalPages}
                    </span>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={invoiceCurrentPage >= invoiceTotalPages || invoicePageSize === "all"}
                      onClick={() => setInvoiceCurrentPage((p) => Math.min(invoiceTotalPages, p + 1))}
                      className="h-7 px-2 text-xs"
                    >
                      Next <ChevronRight className="h-3.5 w-3.5 ml-1" />
                    </Button>
                  </div>
                </div>
              </div>
            </>
          ) : (
            /* Open Invoice Form in the same page with back option */
            <div className="space-y-3">
              {/* Top Back Navigation Bar */}
              <div className="flex items-center justify-between gap-3 p-3 bg-card border border-border rounded-md shadow-xs">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setIsInvoiceModalOpen(false)}
                  className="gap-1.5 h-8 text-xs font-semibold"
                >
                  <ArrowLeft className="h-3.5 w-3.5" /> Back to Vendor Bills
                </Button>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-blue-600 flex items-center gap-1">
                    <Receipt className="h-4 w-4" /> Record Vendor Bill / Purchase Bill (Upload / Scan)
                  </span>
                </div>
              </div>

              {/* Form Container Card */}
              <div className="rounded-md border border-border bg-card p-4 sm:p-5 shadow-xs space-y-4">
                {/* Invoice Form Body */}
          <div className="space-y-4 py-2 text-xs">
            {/* Mode Tabs: Upload Bill File OR Scan QR Code */}
            <div className="p-3.5 bg-blue-50/40 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-900 rounded-sm space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-bold text-xs uppercase tracking-wide text-blue-900 dark:text-blue-300">
                  Step 1: Ingest Supplier Bill (Auto-Extracts Invoice Number)
                </span>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant={invUploadMode === "upload" ? "default" : "outline"}
                    onClick={() => setInvUploadMode("upload")}
                    className="h-7 text-xs gap-1.5"
                  >
                    <Upload className="h-3.5 w-3.5" /> Upload File (PDF / Image)
                  </Button>
                  <Button
                    size="sm"
                    variant={invUploadMode === "qr" ? "default" : "outline"}
                    onClick={() => setInvUploadMode("qr")}
                    className="h-7 text-xs gap-1.5"
                  >
                    <QrCode className="h-3.5 w-3.5" /> Scan e-Invoice QR
                  </Button>
                </div>
              </div>

              {invUploadMode === "upload" ? (
                <div className="space-y-3">
                  <div className="flex flex-col sm:flex-row items-center gap-3 p-3 bg-background rounded border border-dashed border-primary/40">
                    <input
                      type="file"
                      id="supplier-invoice-file-input"
                      accept="application/pdf,image/png,image/jpeg,image/webp"
                      className="hidden"
                      multiple
                      onChange={handleInvoiceFileUpload}
                    />
                    <label
                      htmlFor="supplier-invoice-file-input"
                      className="cursor-pointer inline-flex items-center gap-2 px-3 py-2 rounded bg-primary text-primary-foreground font-semibold text-xs hover:bg-primary/90 transition-colors"
                    >
                      <Upload className="h-4 w-4" /> Select Invoice File(s) (PDF / JPG / PNG)
                    </label>
                    <div className="text-xs text-muted-foreground flex-1">
                      {invAttachments.length > 0 ? (
                        <span className="font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                          <CheckCircle2 className="h-4 w-4" />
                          {invAttachments.length} Bill File{invAttachments.length > 1 ? "s" : ""} Attached
                        </span>
                      ) : (
                        "Attach supplier bill(s) — supports multiple files (e.g. Tax Invoice, E-Way Bill, Delivery Challan)"
                      )}
                    </div>
                  </div>

                  {invAttachments.length > 0 && (
                    <div className="space-y-1.5 p-2.5 rounded bg-muted/30 border border-border">
                      <div className="flex items-center justify-between text-[11px] font-semibold text-muted-foreground">
                        <span>Attached Physical Bills ({invAttachments.length}):</span>
                        <label
                          htmlFor="supplier-invoice-file-input"
                          className="cursor-pointer text-primary hover:underline inline-flex items-center gap-1 text-[11px] font-medium"
                        >
                          <Plus className="h-3 w-3" /> Add More Bills
                        </label>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {invAttachments.map((att, idx) => (
                          <div
                            key={att.id || idx}
                            className="flex items-center gap-2 px-2.5 py-1.5 rounded bg-card border border-border shadow-2xs text-xs"
                          >
                            <FileText className="h-3.5 w-3.5 text-blue-600 shrink-0" />
                            <span className="font-medium max-w-[200px] truncate" title={att.name}>
                              {idx + 1}. {att.name}
                            </span>
                            {att.size && (
                              <span className="text-[10px] text-muted-foreground">
                                ({Math.round(att.size / 1024)} KB)
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => removeInvAttachment(att.id)}
                              className="text-muted-foreground hover:text-destructive p-0.5 rounded transition-colors"
                              title="Remove this bill"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-2">
                  <Label className="text-xs font-semibold">Paste Raw Government e-Invoice QR Code Text or Scanner Payload:</Label>
                  <div className="flex gap-2">
                    <Input
                      placeholder="e.g. GST e-invoice QR text containing IRN, DocNo, DocDate, etc."
                      value={invQrRaw}
                      onChange={e => handleInvoiceQrScan(e.target.value)}
                      className="h-8 bg-background font-mono text-xs"
                    />
                    <Button
                      size="sm"
                      variant="outline"
                      type="button"
                      onClick={() => handleInvoiceQrScan(invQrRaw)}
                      className="h-8 text-xs font-semibold"
                    >
                      Parse QR
                    </Button>
                  </div>
                  {invIrn && (
                    <div className="p-2 bg-emerald-50 dark:bg-emerald-950/30 rounded border border-emerald-300 text-[11px] text-emerald-800 dark:text-emerald-300 font-mono break-all">
                      <strong>IRN:</strong> {invIrn}
                    </div>
                  )}
                </div>
              )}

              {invExtractedMsg && (
                <div className="text-[11px] text-emerald-700 dark:text-emerald-400 font-medium flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {invExtractedMsg}
                </div>
              )}
            </div>

            {/* Step 2: Vendor, Linked Order & Invoice Metadata */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3 p-3 rounded-sm border border-border bg-muted/20">
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Vendor / Supplier *</Label>
                <Select
                  value={invSelectedVendorId}
                  onValueChange={(val) => {
                    setInvSelectedVendorId(val);
                    setInvSelectedOrderId("");
                    setInvSelectedGrnId("");
                    setInvSelectedGrnIds([]);
                  }}
                >
                  <SelectTrigger className="h-8 text-xs bg-background">
                    <SelectValue placeholder="-- Choose Vendor --" />
                  </SelectTrigger>
                  <SelectContent className="max-h-[260px] overflow-y-auto">
                    {availableVendors.map(v => (
                      <SelectItem key={v.id} value={v.id} className="text-xs">
                        {v.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold">Linked Order (PO / WO)</Label>
                <Select
                  value={invSelectedOrderId}
                  onValueChange={(val) => {
                    setInvSelectedOrderId(val);
                    setInvSelectedGrnId("");
                    setInvSelectedGrnIds([]);
                  }}
                >
                  <SelectTrigger className="h-8 text-xs bg-background">
                    <SelectValue placeholder="-- Choose Linked PO (Optional) --" />
                  </SelectTrigger>
                  <SelectContent className="max-h-[260px] overflow-y-auto">
                    {invPosForSelectedVendor.map(o => (
                      <SelectItem key={o.id} value={o.id} className="text-xs">
                        {o.order_number} &bull; {o.party_name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-semibold">Supplier Invoice No *</Label>
                  {invNumberInput && (
                    <span className="text-[10px] text-emerald-600 font-medium">Auto-extracted</span>
                  )}
                </div>
                <Input
                  value={invNumberInput}
                  onChange={e => setInvNumberInput(e.target.value)}
                  placeholder="Auto-extracted from bill or enter"
                  className="h-8 bg-background font-mono font-bold text-foreground"
                  required
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold">Invoice Date *</Label>
                <Input
                  type="date"
                  value={invDateInput}
                  onChange={e => {
                    const newD = e.target.value;
                    setInvDateInput(newD);
                    if (newD && invPaymentTerms) {
                      setInvDueDateInput(calculateDueDate(newD, invPaymentTerms));
                    }
                  }}
                  className="h-8 bg-background"
                  required
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-semibold">Payment Terms</Label>
                  <span className="text-[10px] text-blue-600 dark:text-blue-400 font-medium">Auto-sets Due Date</span>
                </div>
                <Select
                  value={invPaymentTerms}
                  onValueChange={(val) => {
                    setInvPaymentTerms(val);
                    if (invDateInput) {
                      setInvDueDateInput(calculateDueDate(invDateInput, val));
                    }
                  }}
                >
                  <SelectTrigger className="h-8 text-xs bg-background">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Immediate">Immediate / Advance (0 Days)</SelectItem>
                    <SelectItem value="7 Days Net">7 Days Net</SelectItem>
                    <SelectItem value="15 Days Net">15 Days Net</SelectItem>
                    <SelectItem value="30 Days Net">30 Days Net</SelectItem>
                    <SelectItem value="45 Days Net">45 Days Net</SelectItem>
                    <SelectItem value="60 Days Net">60 Days Net</SelectItem>
                    <SelectItem value="90 Days Net">90 Days Net</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <Label className="text-xs font-semibold">Due Date</Label>
                  {invDueDateInput && (
                    <span className="text-[10px] text-muted-foreground font-mono">
                      {formatDateDMY(invDueDateInput)}
                    </span>
                  )}
                </div>
                <Input
                  type="date"
                  value={invDueDateInput}
                  onChange={e => setInvDueDateInput(e.target.value)}
                  className="h-8 bg-background font-mono font-medium"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold">Discount (₹)</Label>
                <Input type="number" placeholder="0" value={invDiscount} onChange={e => setInvDiscount(e.target.value === "" ? "" : Number(e.target.value))} className="h-8 bg-background font-mono" />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold">Freight / Extra Charges (₹)</Label>
                <Input type="number" placeholder="0" value={invExtraCharges} onChange={e => setInvExtraCharges(e.target.value === "" ? "" : Number(e.target.value))} className="h-8 bg-background font-mono" />
              </div>
            </div>

            {/* Direct Bill Value if no PO selected */}
            {!activeInvOrder && (
              <div className="p-3 bg-muted/20 rounded-sm border border-border space-y-2">
                <Label className="text-xs font-semibold">Direct Bill Taxable Subtotal (₹) *</Label>
                <Input
                  type="number"
                  placeholder="Enter taxable amount from uploaded bill"
                  value={invDirectTaxable}
                  onChange={e => setInvDirectTaxable(e.target.value === "" ? "" : Number(e.target.value))}
                  className="h-8 bg-background font-mono font-bold max-w-sm"
                />
              </div>
            )}

            {/* Step 3: GRNs Against Order (Multiple Selection via Checkboxes) */}
            {activeInvOrder && invGrnsForSelectedOrder.length > 0 && (
              <div className="space-y-2">
                <div className="flex justify-between items-center">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-foreground">
                    GRNs Against Order: {activeInvOrder.order_number} ({activeInvOrder.party_name})
                  </h4>
                  <span className="text-[11px] text-muted-foreground">Select one or more GRNs to include in this bill</span>
                </div>
                <div className="border border-border rounded-sm overflow-hidden">
                  <Table>
                    <TableHeader className="bg-muted/40">
                      <TableRow className="text-[11px] font-bold">
                        <TableHead className="py-2 px-3 w-10 text-center">
                          <Checkbox
                            checked={
                              invGrnsWithBilling.length > 0 &&
                              invGrnsWithBilling.every((item) => invSelectedGrnIds.includes(item.grn.id))
                            }
                            onCheckedChange={(checked) => {
                              if (checked) {
                                setInvSelectedGrnIds(invGrnsWithBilling.map((item) => item.grn.id));
                              } else {
                                setInvSelectedGrnIds([]);
                              }
                            }}
                            aria-label="Select all GRNs"
                          />
                        </TableHead>
                        <TableHead className="py-2 px-3">GRN Number</TableHead>
                        <TableHead className="py-2 px-3">Receipt Date</TableHead>
                        <TableHead className="py-2 px-3">DC / Vehicle</TableHead>
                        <TableHead className="py-2 px-3 text-right">Accepted Qty</TableHead>
                        <TableHead className="py-2 px-3 text-center">QC</TableHead>
                        <TableHead className="py-2 px-3 text-right">Total Amount</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {invGrnsWithBilling.length === 0 ? (
                        <TableRow>
                          <TableCell colSpan={7} className="text-center py-6 text-xs text-muted-foreground">
                            All GRNs for this order have already been billed.
                          </TableCell>
                        </TableRow>
                      ) : invGrnsWithBilling.map(({ grn: g, totalAmount }) => {
                        const isChecked = invSelectedGrnIds.includes(g.id);
                        return (
                          <TableRow key={g.id} className={`text-xs hover:bg-muted/20 ${isChecked ? "bg-primary/5" : ""}`}>
                            <td className="p-2.5 text-center">
                              <Checkbox
                                checked={isChecked}
                                onCheckedChange={(checked) => {
                                  setInvSelectedGrnIds((prev) =>
                                    checked
                                      ? Array.from(new Set([...prev, g.id]))
                                      : prev.filter((id) => id !== g.id)
                                  );
                                }}
                                aria-label={`Select ${g.grn_number}`}
                              />
                            </td>
                            <td className="p-2.5 font-mono font-bold">
                              <button
                                type="button"
                                onClick={() => openGrnDocument(g)}
                                className="text-primary hover:underline cursor-pointer font-mono font-bold"
                                title="Click to open GRN PDF form"
                              >
                                {g.grn_number}
                              </button>
                            </td>
                            <td className="p-2.5 font-mono">{formatDateDMY(g.receipt_date)}</td>
                            <td className="p-2.5 font-mono text-muted-foreground">
                              {g.delivery_challan_no ? `DC: ${g.delivery_challan_no}` : "—"}
                              {g.vehicle_no ? ` • ${g.vehicle_no}` : ""}
                            </td>
                            <td className="p-2.5 text-right font-mono font-bold text-emerald-600 dark:text-emerald-400">
                              {Number(g.total_accepted_qty).toLocaleString("en-IN")}
                            </td>
                            <td className="p-2.5 text-center">
                              <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                                {g.qc_test_result}
                              </span>
                            </td>
                            <td className="p-2.5 text-right font-mono font-semibold text-foreground">
                              ₹{totalAmount.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                            </td>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              </div>
            )}

            {activeInvOrder && invGrnsForSelectedOrder.length === 0 && (
              <div className="space-y-2">
                <div className="flex justify-between items-center">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-foreground">
                    {activeInvGrn
                      ? `Items In GRN: ${activeInvGrn.grn_number} (Order ${activeInvOrder.order_number})`
                      : `Items In Order: ${activeInvOrder.order_number} (${activeInvOrder.party_name})`}
                  </h4>
                  <div className="flex items-center gap-2">
                    {activeInvGrn && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-6 px-2 text-[11px] text-primary"
                        onClick={() => setInvSelectedGrnId("")}
                      >
                        Change GRN
                      </Button>
                    )}
                    <span className="text-[11px] text-muted-foreground">3-Way Match validation against GRN receipts</span>
                  </div>
                </div>

                <div className="border border-border rounded-sm overflow-hidden">
                  <Table>
                    <TableHeader className="bg-muted/40">
                      <TableRow className="text-[11px] font-bold">
                        <TableHead className="py-2 px-3">Item Name</TableHead>
                        <TableHead className="py-2 px-3 text-center">UOM</TableHead>
                        <TableHead className="py-2 px-3 text-right">Invoiced Qty *</TableHead>
                        <TableHead className="py-2 px-3 text-right">Unit Rate (₹) *</TableHead>
                        <TableHead className="py-2 px-3 text-right">Taxable (₹)</TableHead>
                        <TableHead className="py-2 px-3 text-right">Total with GST (18%)</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {activeInvItems.map(it => {
                        const inp = invItemInputs[it.id] || { qty: 0, rate: it.rate };
                        const lineTaxable = (Number(inp.qty) || 0) * (Number(inp.rate) || 0);
                        const lineTotal = lineTaxable * 1.18;
                        return (
                          <TableRow key={it.id} className="text-xs">
                            <td className="p-2.5 font-medium">{it.item_name || it.item_code}</td>
                            <td className="p-2.5 text-center font-mono">{it.uom}</td>
                            <td className="p-2.5 text-right">
                              <Input
                                type="number"
                                value={inp.qty}
                                onChange={e => setInvItemInputs(prev => ({
                                  ...prev,
                                  [it.id]: { ...inp, qty: Number(e.target.value) }
                                }))}
                                className="h-7 w-24 text-right font-mono font-bold text-xs"
                              />
                            </td>
                            <td className="p-2.5 text-right">
                              <Input
                                type="number"
                                value={inp.rate}
                                onChange={e => setInvItemInputs(prev => ({
                                  ...prev,
                                  [it.id]: { ...inp, rate: Number(e.target.value) }
                                }))}
                                className="h-7 w-24 text-right font-mono text-xs"
                              />
                            </td>
                            <td className="p-2.5 text-right font-mono">
                              ₹{lineTaxable.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                            </td>
                            <td className="p-2.5 text-right font-mono font-bold text-foreground">
                              ₹{lineTotal.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                            </td>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              </div>
            )}


          </div>

                {/* Form Action Footer */}
                <div className="flex items-center justify-end gap-2 pt-3 border-t border-border">
                  <Button variant="outline" size="sm" onClick={() => setIsInvoiceModalOpen(false)}>Cancel</Button>
                  <Button 
                    size="sm" 
                    onClick={() => saveInvoiceMut.mutate()} 
                    disabled={saveInvoiceMut.isPending || !invNumberInput.trim()}
                    className="bg-primary text-primary-foreground font-semibold"
                  >
                    Save & Post Vendor Bill
                  </Button>
                </div>
              </div>
            </div>
          )}
        </TabsContent>
        <TabsContent value="adjustments" className="space-y-6 mt-4">
          <div className="border border-border rounded-sm bg-card overflow-hidden shadow-xs">
            <div className="px-4 py-3 border-b border-border bg-muted/20 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Scale className="h-4 w-4 text-emerald-600" />
                <span className="font-semibold text-sm text-foreground">Vendor Outstanding Ledger & Bill-to-Bill Settlement</span>
              </div>

              <Button 
                size="sm" 
                onClick={() => setIsPayModalOpen(true)} 
                className="h-8 text-xs gap-1.5 bg-primary text-primary-foreground font-semibold"
              >
                <Plus className="h-3.5 w-3.5" /> Record Payment & Settle Bills
              </Button>
            </div>

            {/* Vendor Summary Cards */}
            <div className="p-4 border-b border-border bg-muted/10 grid grid-cols-1 sm:grid-cols-3 gap-3">
              {uniqueVendorsWithPendingBills.length === 0 ? (
                <div className="col-span-3 text-xs text-muted-foreground italic text-center py-2">
                  All supplier invoices are fully settled! No pending outstandings.
                </div>
              ) : (
                uniqueVendorsWithPendingBills.map(v => (
                  <div key={v.name} className="p-3 rounded-sm border border-border bg-card flex justify-between items-center text-xs">
                    <div>
                      <strong className="text-foreground block">{v.name}</strong>
                      <span className="text-muted-foreground text-[11px]">{v.count} unpaid bills</span>
                    </div>
                    <div className="text-right">
                      <span className="font-mono font-bold text-rose-600 dark:text-rose-400 block text-sm">
                        ₹{v.totalOutstanding.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                      </span>
                      <Button 
                        size="sm" 
                        variant="link" 
                        onClick={() => { setPayVendorName(v.name); setIsPayModalOpen(true); }}
                        className="h-5 p-0 text-[11px] text-primary"
                      >
                        Settle Bills &rarr;
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Live Bill-to-Bill Registry */}
            <div className="overflow-x-auto overflow-y-auto max-h-[600px]">
              <Table className="border-collapse min-w-[1050px]">
                <TableHeader className="bg-muted/90 backdrop-blur-xs border-b border-border sticky top-0 z-10">
                  <TableRow className="border-b border-border text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    <TableHead className="py-2.5 px-3 border-r border-border">Invoice Date</TableHead>
                    <TableHead className="py-2.5 px-3 border-r border-border">Invoice No</TableHead>
                    <TableHead className="py-2.5 px-3 border-r border-border">Vendor / Payee</TableHead>
                    <TableHead className="py-2.5 px-3 border-r border-border text-right">Original (₹)</TableHead>
                    <TableHead className="py-2.5 px-3 border-r border-border text-right">Debit Notes (₹)</TableHead>
                    <TableHead className="py-2.5 px-3 border-r border-border text-right">Paid (₹)</TableHead>
                    <TableHead className="py-2.5 px-3 border-r border-border text-right">Outstanding (₹)</TableHead>
                    <TableHead className="py-2.5 px-3 text-center">Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {invoicesWithBalances.map(inv => (
                    <TableRow key={inv.id} className="hover:bg-muted/10 text-xs border-b border-border">
                      <td className="p-3 font-mono border-r border-border">{formatDateDMY(inv.invoice_date)}</td>
                      <td className="p-3 font-mono font-bold text-foreground border-r border-border">{inv.invoice_number}</td>
                      <td className="p-3 border-r border-border font-semibold text-foreground">{inv.vendor_name}</td>
                      <td className="p-3 text-right font-mono border-r border-border">
                        ₹{Number(inv.originalAmount).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                      </td>
                      <td className="p-3 text-right font-mono border-r border-border text-amber-600">
                        {inv.debitNotesTotal > 0 ? `- ₹${inv.debitNotesTotal.toLocaleString("en-IN", { minimumFractionDigits: 2 })}` : "—"}
                      </td>
                      <td className="p-3 text-right font-mono border-r border-border text-emerald-600 dark:text-emerald-400 font-bold">
                        {inv.amountPaid > 0 ? `₹${inv.amountPaid.toLocaleString("en-IN", { minimumFractionDigits: 2 })}` : "—"}
                      </td>
                      <td className="p-3 text-right font-mono font-bold text-rose-600 dark:text-rose-400 border-r border-border">
                        ₹{Number(inv.outstandingBalance).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                      </td>
                      <td className="p-3 text-center">
                        <Badge variant="outline" className={`text-[10px] ${
                          inv.paymentStatus === "Fully Paid" ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 border-emerald-300" :
                          inv.paymentStatus === "Partially Paid" ? "bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300 border-blue-300" :
                          "bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300 border-rose-300"
                        }`}>
                          {inv.paymentStatus}
                        </Badge>
                      </td>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>
        </TabsContent>

        {/* ========================================================================= */}
        {/* TAB 5: DEBIT NOTES ALONE (PURCHASES)                                      */}
        {/* ========================================================================= */}
        <TabsContent value="notes" className="space-y-4 mt-4">
          <div className="border border-border rounded-sm bg-card overflow-hidden shadow-xs">
            <div className="px-4 py-3 border-b border-border bg-muted/20 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-rose-600" />
                <span className="font-semibold text-sm text-foreground">Debit Notes Registry (Purchases)</span>
                <span className="text-xs text-muted-foreground">
                  ({notes.filter((n) => n.note_type === "DEBIT_NOTE").length} records)
                </span>
              </div>

              <div className="flex items-center gap-2 w-full sm:w-auto">
                <div className="relative w-full sm:w-64">
                  <Search className="h-3.5 w-3.5 absolute left-2.5 top-2.5 text-muted-foreground" />
                  <Input
                    placeholder="Search note no, vendor..."
                    value={noteSearch}
                    onChange={(e) => setNoteSearch(e.target.value)}
                    className="h-8 pl-8 text-xs bg-background"
                  />
                </div>
                <Button 
                  size="sm" 
                  onClick={() => {
                    setNoteType("DEBIT_NOTE");
                    setIsNoteModalOpen(true);
                  }} 
                  className="h-8 text-xs gap-1.5 bg-primary text-primary-foreground font-semibold"
                >
                  <Plus className="h-3.5 w-3.5" /> Create Debit Note
                </Button>
              </div>
            </div>

            <div className="overflow-x-auto overflow-y-auto max-h-[600px]">
              <Table className="border-collapse min-w-[1050px]">
                <TableHeader className="bg-muted/90 backdrop-blur-xs border-b border-border sticky top-0 z-10">
                  <TableRow className="border-b border-border text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    <TableHead className="py-2.5 px-3 border-r border-border">
                      <ColumnFilterHeader
                        label="Date"
                        columnKey="note_date"
                        options={Array.from(new Set(notes.filter(n => n.note_type === "DEBIT_NOTE").map(n => n.note_date).filter(Boolean)))}
                        state={noteColFilters}
                        onStateChange={setNoteColFilters}
                      />
                    </TableHead>
                    <TableHead className="py-2.5 px-3 border-r border-border">
                      <ColumnFilterHeader
                        label="Note No"
                        columnKey="note_no"
                        options={Array.from(new Set(notes.filter(n => n.note_type === "DEBIT_NOTE").map(n => n.note_no).filter(Boolean)))}
                        state={noteColFilters}
                        onStateChange={setNoteColFilters}
                      />
                    </TableHead>
                    <TableHead className="py-2.5 px-3 border-r border-border">
                      <ColumnFilterHeader
                        label="Type"
                        columnKey="note_type"
                        options={["DEBIT_NOTE"]}
                        state={noteColFilters}
                        onStateChange={setNoteColFilters}
                      />
                    </TableHead>
                    <TableHead className="py-2.5 px-3 border-r border-border">
                      <ColumnFilterHeader
                        label="Linked Bill No"
                        columnKey="invoice_number"
                        options={Array.from(new Set(notes.filter(n => n.note_type === "DEBIT_NOTE").map(n => n.invoice_number).filter(Boolean))) as string[]}
                        state={noteColFilters}
                        onStateChange={setNoteColFilters}
                      />
                    </TableHead>
                    <TableHead className="py-2.5 px-3 border-r border-border">
                      <ColumnFilterHeader
                        label="Vendor / Supplier"
                        columnKey="vendor_name"
                        options={Array.from(new Set(notes.filter(n => n.note_type === "DEBIT_NOTE").map(n => n.vendor_name).filter(Boolean)))}
                        state={noteColFilters}
                        onStateChange={setNoteColFilters}
                      />
                    </TableHead>
                    <TableHead className="py-2.5 px-3 border-r border-border">
                      <ColumnFilterHeader
                        label="Reason"
                        columnKey="reason"
                        options={Array.from(new Set(notes.filter(n => n.note_type === "DEBIT_NOTE").map(n => n.reason).filter(Boolean)))}
                        state={noteColFilters}
                        onStateChange={setNoteColFilters}
                      />
                    </TableHead>
                    <TableHead className="py-2.5 px-3 border-r border-border text-right">
                      <div className="flex justify-end">
                        <ColumnFilterHeader
                          label="Taxable (₹)"
                          columnKey="taxable_amount"
                          state={noteColFilters}
                          onStateChange={setNoteColFilters}
                        />
                      </div>
                    </TableHead>
                    <TableHead className="py-2.5 px-3 border-r border-border text-right">
                      <div className="flex justify-end">
                        <ColumnFilterHeader
                          label="Adjustment Total (₹)"
                          columnKey="total_amount"
                          state={noteColFilters}
                          onStateChange={setNoteColFilters}
                        />
                      </div>
                    </TableHead>
                    <TableHead className="py-2.5 px-3 text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredDebitNotes.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={9} className="text-center py-10 text-muted-foreground text-xs">
                        No Debit Notes recorded yet.
                      </TableCell>
                    </TableRow>
                  ) : (
                    filteredDebitNotes.map(n => (
                        <TableRow key={n.id} className="hover:bg-muted/10 text-xs border-b border-border">
                          <td className="p-3 font-mono border-r border-border">{formatDateDMY(n.note_date)}</td>
                          <td className="p-3 font-mono font-bold text-foreground border-r border-border">{n.note_no}</td>
                          <td className="p-3 border-r border-border">
                            <Badge variant="outline" className={`text-[10px] ${
                              n.note_type === "DEBIT_NOTE" ? "bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300 border-rose-300" :
                              "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 border-emerald-300"
                            }`}>
                              {n.note_type === "DEBIT_NOTE" ? "Debit Note" : "Credit Note"}
                            </Badge>
                          </td>
                          <td className="p-3 font-mono border-r border-border text-primary">{n.invoice_number}</td>
                          <td className="p-3 border-r border-border font-semibold text-foreground">{n.vendor_name}</td>
                          <td className="p-3 border-r border-border text-muted-foreground">{n.reason}</td>
                          <td className="p-3 text-right font-mono border-r border-border">
                            ₹{Number(n.taxable_amount).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                          </td>
                          <td className="p-3 text-right font-mono font-bold text-foreground border-r border-border">
                            ₹{Number(n.total_amount).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                          </td>
                          <td className="p-3 text-right">
                            <Button
                              variant="ghost"
                              size="icon"
                              title="View Note Details"
                              onClick={() => setSelectedNoteForView(n)}
                              className="h-7 w-7 text-muted-foreground hover:text-primary"
                            >
                              <Eye className="h-3.5 w-3.5" />
                            </Button>
                          </td>
                        </TableRow>
                      ))
                  )}
                </TableBody>
              </Table>
            </div>
          </div>
        </TabsContent>

        {/* ========================================================================= */}
        {/* TAB 6: NMR LABOUR BILL APPROVAL (PRESERVED)                                */}
        {/* ========================================================================= */}
        <TabsContent value="nmr" className="mt-4">
          <NmrLabourBillApprovalTab module="Accounts" userRole="Commercial Admin" />
        </TabsContent>

      </Tabs>

      {/* ------------------------------------------------------------------------- */}
      {/* DIALOG 1: VIEW ORDER DETAILS                                              */}
      {/* ------------------------------------------------------------------------- */}
      <Dialog open={!!selectedOrderForView} onOpenChange={(open) => !open && setSelectedOrderForView(null)}>
        <DialogContent className="max-w-3xl bg-card border-border shadow-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center justify-between text-base font-bold text-foreground border-b border-border pb-2.5">
              <div className="flex items-center gap-2">
                <ShoppingCart className="h-4 w-4 text-primary" />
                <span>Order Summary &bull; {selectedOrderForView?.order_number}</span>
              </div>
              <Badge variant="outline">{selectedOrderForView?.order_type}</Badge>
            </DialogTitle>
          </DialogHeader>

          {selectedOrderForView && (
            <div className="space-y-4 text-xs py-2">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-muted/20 p-3.5 rounded-sm border border-border">
                <div>
                  <span className="text-muted-foreground block text-[11px]">Vendor / Party:</span>
                  <strong className="text-foreground">{selectedOrderForView.party_name}</strong>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px]">Order Date:</span>
                  <span className="font-mono">{formatDateDMY(selectedOrderForView.order_date)}</span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px]">Project:</span>
                  <span>{selectedOrderForView.project_name || "Factory General"}</span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px]">Grand Total:</span>
                  <span className="font-mono font-bold text-sm text-foreground">
                    ₹{Number(selectedOrderForView.grand_total).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                  </span>
                </div>
              </div>

              {/* Items Table */}
              <div className="border border-border rounded-sm overflow-hidden">
                <Table>
                  <TableHeader className="bg-muted/40">
                    <TableRow className="text-[11px] font-bold">
                      <TableHead className="py-2 px-3">Item / Description</TableHead>
                      <TableHead className="py-2 px-3 text-center">UOM</TableHead>
                      <TableHead className="py-2 px-3 text-right">Quantity</TableHead>
                      <TableHead className="py-2 px-3 text-right">Rate (₹)</TableHead>
                      <TableHead className="py-2 px-3 text-right">Amount (₹)</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {selectedOrderForView.items?.map((it, idx) => (
                      <TableRow key={idx} className="text-xs">
                        <td className="p-2.5 font-medium">{resolveItemName(it) || it.item_name || it.item_code}</td>
                        <td className="p-2.5 text-center font-mono">{it.uom}</td>
                        <td className="p-2.5 text-right font-mono font-bold">
                          {it.has_fixed_qty !== false && it.ordered_qty && Number(it.ordered_qty) > 0 ? it.ordered_qty : <span className="text-[10px] text-amber-600 font-normal">Open Qty</span>}
                        </td>
                        <td className="p-2.5 text-right font-mono">₹{it.rate.toLocaleString("en-IN")}</td>
                        <td className="p-2.5 text-right font-mono font-bold">
                          {it.quantity && it.quantity > 0 
                            ? `₹${(it.quantity * it.rate).toLocaleString("en-IN", { minimumFractionDigits: 2 })}` 
                            : `₹${it.rate.toLocaleString("en-IN")} / ${it.uom || 'Unit'}`}
                        </td>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-border">
                <Button size="sm" onClick={() => setSelectedOrderForView(null)} className="h-8 text-xs">
                  Close
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* ------------------------------------------------------------------------- */}
      {/* DIALOG 2: NEW GRN (GOODS RECEIVED NOTE)                                   */}
      {/* ------------------------------------------------------------------------- */}

      {/* ------------------------------------------------------------------------- */}
      {/* DIALOG: VIEW UPLOADED BILL / ATTACHMENT PREVIEW (SUPPORTS MULTIPLE BILLS) */}
      {/* ------------------------------------------------------------------------- */}
      <Dialog open={previewBillOpen} onOpenChange={setPreviewBillOpen}>
        <DialogContent className="max-w-4xl max-h-[92vh] bg-card border-border shadow-2xl flex flex-col p-4 sm:p-6">
          {(() => {
            const billAtts = previewBillInvoice ? getInvoiceAttachments(previewBillInvoice) : [];
            const safeIdx = Math.min(Math.max(0, previewBillAttIndex), Math.max(0, billAtts.length - 1));
            const activeAtt = billAtts[safeIdx];
            const currentUrl = activeAtt?.url || previewBillUrl;
            const currentName = activeAtt?.name || previewBillName;
            const isPdf = currentUrl?.startsWith("data:application/pdf") || currentUrl?.toLowerCase().endsWith(".pdf") || currentUrl?.includes("application/pdf");
            const isValidUrl = currentUrl && !currentUrl.startsWith("local-attachment:") && !currentUrl.startsWith("cached-file:");

            const handleAddMoreBills = async (e: React.ChangeEvent<HTMLInputElement>) => {
              const files = Array.from(e.target.files || []);
              if (files.length === 0 || !previewBillInvoice) return;

              try {
                const newAtts: InvoiceAttachment[] = [];
                for (const file of files) {
                  const res = await readFileAsOptimizedDataUrl(file);
                  newAtts.push({
                    id: `att_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                    name: res.name,
                    url: res.dataUrl,
                    size: file.size,
                    type: file.type,
                    uploaded_at: new Date().toISOString()
                  });
                }

                const existingAtts = getInvoiceAttachments(previewBillInvoice);
                const mergedAtts = [...existingAtts, ...newAtts];
                const updatedInv: TaxInvoice = {
                  ...previewBillInvoice,
                  invoice_file_url: mergedAtts[0].url,
                  invoice_file_name: mergedAtts[0].name,
                  invoice_file_size: mergedAtts[0].size,
                  invoice_file_type: mergedAtts[0].type,
                  attachments: mergedAtts
                };

                await saveTaxInvoice(updatedInv);
                setPreviewBillInvoice(updatedInv);
                setPreviewBillAttIndex(mergedAtts.length - 1);
                setPreviewBillUrl(newAtts[newAtts.length - 1].url);
                setPreviewBillName(newAtts[newAtts.length - 1].name);
                qc.invalidateQueries({ queryKey: ["tax_invoices_list"] });
                toast.success(`Added ${files.length} new bill(s) to Invoice #${previewBillInvoice.invoice_number}`);
              } catch {
                toast.error("Failed to add additional bills");
              }
              e.target.value = "";
            };

            const handleRemoveActiveBill = async () => {
              if (!previewBillInvoice) return;
              const existingAtts = getInvoiceAttachments(previewBillInvoice);
              if (existingAtts.length === 0) return;

              const filtered = existingAtts.filter((_, idx) => idx !== safeIdx);
              const updatedInv: TaxInvoice = {
                ...previewBillInvoice,
                invoice_file_url: filtered[0]?.url || undefined,
                invoice_file_name: filtered[0]?.name || undefined,
                invoice_file_size: filtered[0]?.size || undefined,
                invoice_file_type: filtered[0]?.type || undefined,
                attachments: filtered
              };

              try {
                await saveTaxInvoice(updatedInv);
                setPreviewBillInvoice(updatedInv);
                const nextIdx = Math.max(0, safeIdx - 1);
                setPreviewBillAttIndex(nextIdx);
                setPreviewBillUrl(filtered[nextIdx]?.url || "");
                setPreviewBillName(filtered[nextIdx]?.name || "");
                qc.invalidateQueries({ queryKey: ["tax_invoices_list"] });
                toast.success("Bill removed successfully");
              } catch {
                toast.error("Failed to remove bill");
              }
            };

            return (
              <>
                <DialogHeader className="space-y-2">
                  <DialogTitle className="flex items-center justify-between text-base font-bold border-b border-border pb-2.5">
                    <div className="flex items-center gap-2 min-w-0">
                      <FileText className="h-4 w-4 text-blue-600 shrink-0" />
                      <div className="truncate">
                        <span>Vendor Bill: </span>
                        <strong className="text-foreground">{previewBillInvoice?.invoice_number || "Invoice"}</strong>
                        {billAtts.length > 1 && (
                          <span className="ml-2 text-xs font-normal text-muted-foreground">
                            (Bill {safeIdx + 1} of {billAtts.length})
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {isValidUrl && (
                        <>
                          <a
                            href={currentUrl}
                            download={currentName || `bill-${safeIdx + 1}`}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-semibold bg-primary text-primary-foreground hover:bg-primary/90 transition-colors"
                          >
                            <Download className="h-3.5 w-3.5" /> Download
                          </a>
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-7 text-xs"
                            onClick={() => window.open(currentUrl, "_blank")}
                          >
                            <ExternalLink className="h-3.5 w-3.5 mr-1" /> Open
                          </Button>
                        </>
                      )}

                      {/* Add Another Bill button */}
                      <div>
                        <Label htmlFor="preview-bill-file-add-more" className="cursor-pointer">
                          <div className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded text-xs font-semibold border border-primary/40 bg-primary/10 text-primary hover:bg-primary/20 transition-colors">
                            <Plus className="h-3.5 w-3.5" />
                            <span>Add Bill</span>
                          </div>
                        </Label>
                        <Input
                          id="preview-bill-file-add-more"
                          type="file"
                          accept="image/*,application/pdf"
                          multiple
                          className="hidden"
                          onChange={handleAddMoreBills}
                        />
                      </div>

                      {/* Delete active bill button */}
                      {billAtts.length > 0 && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={handleRemoveActiveBill}
                          className="h-7 px-2 text-xs text-rose-600 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                          title="Remove this bill from invoice"
                        >
                          <Trash2 className="h-3.5 w-3.5 mr-1" /> Delete
                        </Button>
                      )}
                    </div>
                  </DialogTitle>

                  {/* Multi-bill carousel tabs if multiple bills exist */}
                  {billAtts.length > 1 && (
                    <div className="flex items-center justify-between gap-2 p-1.5 bg-muted/40 rounded-md border border-border">
                      <Button
                        variant="ghost"
                        size="icon"
                        disabled={safeIdx <= 0}
                        onClick={() => {
                          const prevIdx = safeIdx - 1;
                          setPreviewBillAttIndex(prevIdx);
                          setPreviewBillUrl(billAtts[prevIdx].url);
                          setPreviewBillName(billAtts[prevIdx].name);
                        }}
                        className="h-7 w-7 shrink-0 cursor-pointer"
                        title="Previous Bill"
                      >
                        <ChevronLeft className="h-4 w-4" />
                      </Button>

                      <div className="flex items-center gap-1.5 overflow-x-auto py-0.5 flex-1 justify-center">
                        {billAtts.map((att, idx) => {
                          const isActive = idx === safeIdx;
                          return (
                            <button
                              key={att.id || idx}
                              type="button"
                              onClick={() => {
                                setPreviewBillAttIndex(idx);
                                setPreviewBillUrl(att.url);
                                setPreviewBillName(att.name);
                              }}
                              className={`flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
                                isActive
                                  ? "bg-primary text-primary-foreground border-primary shadow-xs"
                                  : "bg-background text-muted-foreground hover:text-foreground border-border hover:bg-accent"
                              }`}
                            >
                              <FileText className="h-3 w-3 shrink-0" />
                              <span className="max-w-[140px] truncate" title={att.name}>
                                #{idx + 1} {att.name}
                              </span>
                              {att.size && (
                                <span className={`text-[10px] ${isActive ? "text-primary-foreground/80" : "text-muted-foreground"}`}>
                                  ({Math.round(att.size / 1024)}K)
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>

                      <Button
                        variant="ghost"
                        size="icon"
                        disabled={safeIdx >= billAtts.length - 1}
                        onClick={() => {
                          const nextIdx = safeIdx + 1;
                          setPreviewBillAttIndex(nextIdx);
                          setPreviewBillUrl(billAtts[nextIdx].url);
                          setPreviewBillName(billAtts[nextIdx].name);
                        }}
                        className="h-7 w-7 shrink-0 cursor-pointer"
                        title="Next Bill"
                      >
                        <ChevronRight className="h-4 w-4" />
                      </Button>
                    </div>
                  )}
                </DialogHeader>

                <div className="flex-1 min-h-[60vh] max-h-[72vh] overflow-auto bg-muted/20 p-2 rounded border border-border flex items-center justify-center mt-2">
                  {isValidUrl ? (
                    isPdf ? (
                      <iframe
                        src={currentUrl}
                        title={currentName || "Supplier Bill PDF"}
                        className="w-full h-[68vh] rounded border-0 bg-white"
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center p-2">
                        <img
                          src={currentUrl}
                          alt={currentName || "Supplier Bill"}
                          className="max-h-[66vh] max-w-full object-contain rounded shadow-xs"
                        />
                        <div className="mt-2 text-xs text-muted-foreground font-mono">
                          {currentName} {activeAtt?.size ? `• ${(activeAtt.size / 1024).toFixed(0)} KB` : ""}
                        </div>
                      </div>
                    )
                  ) : (
                    <div className="max-w-md w-full p-6 text-center space-y-4 bg-card rounded-lg border border-border shadow-xs">
                      <div className="h-12 w-12 rounded-full bg-amber-500/10 text-amber-600 flex items-center justify-center mx-auto">
                        <AlertCircle className="h-6 w-6" />
                      </div>
                      <div className="space-y-1">
                        <h3 className="font-semibold text-sm text-foreground">
                          {currentName ? `Reference: ${currentName}` : "No Physical Bill Attached"}
                        </h3>
                        <p className="text-xs text-muted-foreground">
                          {currentName
                            ? "This invoice was previously recorded as a file name reference. Select the bill file (JPG, PNG or PDF) from your device to preview it and permanently link it."
                            : "Upload an image or PDF copy of the supplier invoice to store and view it here."}
                        </p>
                      </div>
                      <div>
                        <Label htmlFor="preview-bill-file-upload-body" className="cursor-pointer">
                          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-primary text-primary-foreground text-xs font-semibold hover:bg-primary/90 transition-colors">
                            <Upload className="h-4 w-4" />
                            <span>Upload Bill File(s)</span>
                          </div>
                        </Label>
                        <Input
                          id="preview-bill-file-upload-body"
                          type="file"
                          accept="image/*,application/pdf"
                          multiple
                          className="hidden"
                          onChange={handleAddMoreBills}
                        />
                      </div>
                    </div>
                  )}
                </div>
              </>
            );
          })()}
        </DialogContent>
      </Dialog>

      {/* ------------------------------------------------------------------------- */}
      {/* DIALOG 4: BILL-TO-BILL PAYMENT ALLOCATION MODAL                           */}
      {/* ------------------------------------------------------------------------- */}
      <Dialog open={isPayModalOpen} onOpenChange={setIsPayModalOpen}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto bg-card border-border shadow-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-bold border-b border-border pb-2.5">
              <Scale className="h-4 w-4 text-emerald-600" />
              <span>Record Payment & Allocate Across Supplier Invoices</span>
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-2 text-xs">
            {/* Payment Details */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 p-3 rounded-sm border border-border bg-muted/20">
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Select Vendor *</Label>
                <Select value={payVendorName} onValueChange={(val) => { setPayVendorName(val); setBillAllocationsInput({}); }}>
                  <SelectTrigger className="h-8 text-xs bg-background">
                    <SelectValue placeholder="Choose Supplier" />
                  </SelectTrigger>
                  <SelectContent>
                    {uniqueVendorsWithPendingBills.map(v => (
                      <SelectItem key={v.name} value={v.name} className="text-xs">
                        {v.name} (₹{v.totalOutstanding.toLocaleString("en-IN")})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold">Total Payment Amount (₹) *</Label>
                <Input
                  type="number"
                  placeholder="e.g. 500000"
                  value={totalPaymentAmount}
                  onChange={e => setTotalPaymentAmount(e.target.value === "" ? "" : Number(e.target.value))}
                  className="h-8 bg-background font-mono font-bold"
                  required
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold">Payment Date *</Label>
                <Input type="date" value={payDate} onChange={e => setPayDate(e.target.value)} className="h-8 bg-background" required />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold">Paying Bank Account *</Label>
                <Select value={payBankId} onValueChange={setPayBankId}>
                  <SelectTrigger className="h-8 text-xs bg-background">
                    <SelectValue placeholder="Select Bank" />
                  </SelectTrigger>
                  <SelectContent>
                    {bankAccounts.map(b => (
                      <SelectItem key={b.id} value={b.id} className="text-xs">
                        {b.bank_name} - {maskAccountNumber(b.account_number)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold">Payment Mode</Label>
                <Select value={payMode} onValueChange={setPayMode}>
                  <SelectTrigger className="h-8 text-xs bg-background">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="NEFT">NEFT</SelectItem>
                    <SelectItem value="RTGS">RTGS</SelectItem>
                    <SelectItem value="IMPS">IMPS</SelectItem>
                    <SelectItem value="Cheque">Cheque</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold">UTR / Cheque Ref No</Label>
                <Input placeholder="e.g. UTR202610129" value={payRefNo} onChange={e => setPayRefNo(e.target.value)} className="h-8 bg-background font-mono" />
              </div>
            </div>

            {/* Bill-to-Bill Allocation Grid */}
            {payVendorName && (
              <div className="space-y-2">
                <div className="flex justify-between items-center">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-foreground">
                    Unpaid Invoices for {payVendorName}
                  </h4>
                  <div className="text-[11px] font-mono">
                    Allocated: <strong className="text-foreground">₹{totalAllocatedInModal.toLocaleString("en-IN")}</strong> / Total: <strong className="text-primary">₹{(Number(totalPaymentAmount) || 0).toLocaleString("en-IN")}</strong>
                  </div>
                </div>

                <div className="border border-border rounded-sm overflow-hidden">
                  <Table>
                    <TableHeader className="bg-muted/40">
                      <TableRow className="text-[11px] font-bold">
                        <TableHead className="py-2 px-3">Invoice No</TableHead>
                        <TableHead className="py-2 px-3">Date</TableHead>
                        <TableHead className="py-2 px-3 text-right">Bill Amount (₹)</TableHead>
                        <TableHead className="py-2 px-3 text-right">Outstanding (₹)</TableHead>
                        <TableHead className="py-2 px-3 text-right">Allocate Amount (₹)</TableHead>
                        <TableHead className="py-2 px-3 text-center">Quick Action</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {billsForSelectedVendor.map(inv => {
                        const currentAlloc = billAllocationsInput[inv.id] || 0;
                        return (
                          <TableRow key={inv.id} className="text-xs">
                            <td className="p-2.5 font-mono font-bold">{inv.invoice_number}</td>
                            <td className="p-2.5 font-mono">{formatDateDMY(inv.invoice_date)}</td>
                            <td className="p-2.5 text-right font-mono">₹{inv.originalAmount.toLocaleString("en-IN")}</td>
                            <td className="p-2.5 text-right font-mono font-bold text-rose-600 dark:text-rose-400">
                              ₹{inv.outstandingBalance.toLocaleString("en-IN")}
                            </td>
                            <td className="p-2.5 text-right">
                              <Input
                                type="number"
                                value={currentAlloc || ""}
                                onChange={e => {
                                  const val = e.target.value === "" ? 0 : Number(e.target.value);
                                  setBillAllocationsInput(prev => ({
                                    ...prev,
                                    [inv.id]: val
                                  }));
                                }}
                                className="h-7 w-28 text-right font-mono font-bold text-xs"
                              />
                            </td>
                            <td className="p-2.5 text-center">
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => {
                                  setBillAllocationsInput(prev => ({
                                    ...prev,
                                    [inv.id]: inv.outstandingBalance
                                  }));
                                }}
                                className="h-6 text-[10px] px-2"
                              >
                                Full Settle
                              </Button>
                            </td>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              </div>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setIsPayModalOpen(false)}>Cancel</Button>
            <Button 
              size="sm" 
              onClick={() => saveBillAllocationMut.mutate()} 
              disabled={saveBillAllocationMut.isPending || totalAllocatedInModal === 0}
              className="bg-primary text-primary-foreground font-semibold"
            >
              Confirm Bill Allocations
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ------------------------------------------------------------------------- */}
      {/* DIALOG 5: CREDIT / DEBIT NOTE CREATION                                    */}
      {/* ------------------------------------------------------------------------- */}
      <Dialog open={isNoteModalOpen} onOpenChange={setIsNoteModalOpen}>
        <DialogContent className="max-w-2xl bg-card border-border shadow-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base font-bold border-b border-border pb-2.5">
              <FileText className="h-4 w-4 text-purple-600" />
              <span>Create Debit Note / Credit Note</span>
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-2 text-xs">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Note Type *</Label>
                <Select value={noteType} onValueChange={(val: any) => setNoteType(val)}>
                  <SelectTrigger className="h-8 text-xs bg-background">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="DEBIT_NOTE">Debit Note (Reduces Supplier Payable / Return)</SelectItem>
                    <SelectItem value="CREDIT_NOTE">Credit Note (Increases Supplier Balance)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold">Note Number *</Label>
                <Input 
                  value={noteNoInput || `${noteType === "DEBIT_NOTE" ? "DN" : "CN"}-${Date.now().toString().slice(-5)}`} 
                  onChange={e => setNoteNoInput(e.target.value)} 
                  className="h-8 bg-background font-mono font-bold" 
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold">Target Supplier Invoice *</Label>
                <Select value={noteInvoiceId} onValueChange={setNoteInvoiceId}>
                  <SelectTrigger className="h-8 text-xs bg-background">
                    <SelectValue placeholder="Select Invoice" />
                  </SelectTrigger>
                  <SelectContent>
                    {invoicesWithBalances.map(inv => (
                      <SelectItem key={inv.id} value={inv.id} className="text-xs">
                        {inv.invoice_number} &bull; {inv.vendor_name} (Bal: ₹{inv.outstandingBalance.toLocaleString("en-IN")})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold">Note Date *</Label>
                <Input type="date" value={noteDateInput} onChange={e => setNoteDateInput(e.target.value)} className="h-8 bg-background" />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold">Reason for Note *</Label>
                <Select value={noteReason} onValueChange={(val: any) => setNoteReason(val)}>
                  <SelectTrigger className="h-8 text-xs bg-background">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Purchase Return">Purchase Return / Goods Rejected</SelectItem>
                    <SelectItem value="Rate Difference">Rate Difference / Price Correction</SelectItem>
                    <SelectItem value="Short Quantity">Short Quantity Received</SelectItem>
                    <SelectItem value="Discount / Rebate">Discount / Rebate Allowed</SelectItem>
                    <SelectItem value="Damaged Material">Damaged Material Allowance</SelectItem>
                    <SelectItem value="Other">Other Adjustment</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold">Taxable Amount (₹) *</Label>
                <Input
                  type="number"
                  placeholder="e.g. 50000"
                  value={noteTaxable}
                  onChange={e => setNoteTaxable(e.target.value === "" ? "" : Number(e.target.value))}
                  className="h-8 bg-background font-mono font-bold"
                  required
                />
              </div>

              <div className="space-y-1 md:col-span-2">
                <Label className="text-xs font-semibold">Remarks / Explanation</Label>
                <Input
                  placeholder="e.g. Rate difference for cement lot #401 or 5 MT rejected at weighbridge"
                  value={noteRemarks}
                  onChange={e => setNoteRemarks(e.target.value)}
                  className="h-8 bg-background"
                />
              </div>

            </div>

            {noteTaxable && Number(noteTaxable) > 0 && (
              <div className="p-3 bg-muted/20 rounded-sm border border-border flex justify-between items-center text-xs">
                <div>
                  <span className="text-muted-foreground">Taxable: </span>
                  <strong className="font-mono">₹{Number(noteTaxable).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</strong>
                  <span className="text-muted-foreground ml-3">GST (18%): </span>
                  <strong className="font-mono">₹{(Number(noteTaxable) * 0.18).toLocaleString("en-IN", { minimumFractionDigits: 2 })}</strong>
                </div>
                <div>
                  <span className="text-muted-foreground mr-2 font-bold">Total Adjustment:</span>
                  <span className="text-sm font-mono font-bold text-foreground">
                    ₹{(Number(noteTaxable) * 1.18).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                  </span>
                </div>
              </div>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setIsNoteModalOpen(false)}>Cancel</Button>
            <Button 
              size="sm" 
              onClick={() => saveNoteMut.mutate()} 
              disabled={saveNoteMut.isPending || !noteInvoiceId || !noteTaxable}
              className="bg-primary text-primary-foreground font-semibold"
            >
              Save & Adjust Invoice
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete GRN Confirmation Dialog */}
      <AlertDialog open={!!grnToDelete} onOpenChange={(open) => !open && setGrnToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2 text-destructive">
              <Trash2 className="h-5 w-5" /> Delete Goods Received Note?
            </AlertDialogTitle>
            <AlertDialogDescription className="space-y-2">
              <p>
                Are you sure you want to delete GRN <strong className="font-mono text-foreground">{grnToDelete?.grn_number}</strong>?
              </p>
              <p className="text-xs text-muted-foreground">
                This will permanently delete this GRN record and automatically update the cumulative received quantity in the linked Purchase Order ({grnToDelete?.po_number}) across all modules.
              </p>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeletingGrn}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={isDeletingGrn}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={async (e) => {
                e.preventDefault();
                if (!grnToDelete) return;
                setIsDeletingGrn(true);
                try {
                  await deleteGrn(grnToDelete.id, grnToDelete.grn_number);
                  toast.success(`GRN ${grnToDelete.grn_number} deleted & Inventory stock reversed`);
                  qc.invalidateQueries({ queryKey: ["goods_received_notes_list"] });
                  qc.invalidateQueries({ queryKey: ["consolidated_purchase_orders"] });
                  qc.invalidateQueries({ queryKey: ["work_orders_all"] });
                  qc.invalidateQueries({ queryKey: ["inventory_raw_materials"] });
                  qc.invalidateQueries({ queryKey: ["inventory_transactions"] });
                  setGrnToDelete(null);
                } catch (err: any) {
                  toast.error(err?.message || "Failed to delete GRN");
                } finally {
                  setIsDeletingGrn(false);
                }
              }}
            >
              {isDeletingGrn ? "Deleting..." : "Delete GRN"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Delete Invoice Confirmation Dialog */}
      <AlertDialog open={Boolean(invoiceToDelete)} onOpenChange={(open) => !open && setInvoiceToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2 text-destructive">
              <Trash2 className="h-5 w-5" /> Delete Supplier Invoice?
            </AlertDialogTitle>
            <AlertDialogDescription className="space-y-2">
              <p>
                Are you sure you want to delete Invoice <strong className="font-mono text-foreground">{invoiceToDelete?.invoice_number}</strong> from vendor <strong className="text-foreground">{invoiceToDelete?.vendor_name}</strong>?
              </p>
              <p className="text-xs text-muted-foreground">
                This will permanently delete this invoice record from both the database and local storage.
              </p>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeletingInvoice}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={isDeletingInvoice}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={async (e) => {
                e.preventDefault();
                if (!invoiceToDelete) return;
                setIsDeletingInvoice(true);
                try {
                  await deleteTaxInvoice(invoiceToDelete.id, invoiceToDelete.invoice_number);
                  toast.success(`Invoice ${invoiceToDelete.invoice_number} deleted successfully`);
                  qc.invalidateQueries({ queryKey: ["tax_invoices_list"] });
                  qc.invalidateQueries({ queryKey: ["bill_payment_allocations_list"] });
                  qc.invalidateQueries({ queryKey: ["consolidated_purchase_orders"] });
                  setInvoiceToDelete(null);
                } catch (err: any) {
                  toast.error(err?.message || "Failed to delete Invoice");
                } finally {
                  setIsDeletingInvoice(false);
                }
              }}
            >
              {isDeletingInvoice ? "Deleting..." : "Delete Invoice"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>


      </div>
    </div>
  );
}

export default PurchaseModulePage;
