import React, { useState, useEffect, useMemo } from "react";
import { format, isValid } from "date-fns";
import { toast } from "sonner";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { getCompanyDisplayName, getCompanyLogoUrl } from "@/lib/company-settings";
import {
  Save, Download, Plus, Trash2, ArrowLeft, RefreshCw,
  Building2, CheckCircle2, FileText, ShoppingCart, Truck, Receipt, Scale,
  Eye, ExternalLink, Paperclip, AlertCircle, UploadCloud, ChevronLeft, ChevronRight
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { numberToWordsINR } from "@/lib/nmr-billing";
import { cn } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";
import { 
  fetchGrns,
  matchGrnItemToOrderItem,
  formatOrderVoucherNo,
  readFileAsOptimizedDataUrl,
  saveTaxInvoice,
  getInvoiceAttachments,
  calculateDueDate,
  type InvoiceAttachment,
  type ConsolidatedOrder, 
  type GoodsReceivedNote, 
  type TaxInvoice,
  type OrderItemLine,
  type GrnItemLine,
  type InvoiceItemLine
} from "@/lib/purchase-module-types";

export type PurchaseDocType = "PO" | "SO" | "WO" | "GRN" | "TI";

export interface PurchaseDocumentFormProps {
  docType: PurchaseDocType;
  initialData: ConsolidatedOrder | GoodsReceivedNote | TaxInvoice;
  onSave?: (savedDoc: any) => void;
  onDelete?: () => void | Promise<void>;
  onBack?: () => void;
  readOnly?: boolean;
}

export function resolveItemName(it: any): string {
  if (!it) return "";
  const candidates = [
    it.work_type_name,
    it.item_name,
    it.specification,
    it.description,
    it.item,
    it.product_name,
    it.work_name,
    it.name,
    it.particulars,
    it.item_code
  ];
  for (const c of candidates) {
    if (typeof c === "string") {
      const trimmed = c.trim();
      if (
        trimmed &&
        trimmed !== "Material / Service" &&
        trimmed !== "Material" &&
        trimmed !== "ITEM-001" &&
        trimmed !== "MATERIAL-SUPPLY" &&
        trimmed !== "Procurement Items" &&
        trimmed !== "Precast Concrete Material / Supply"
      ) {
        return trimmed;
      }
    }
  }
  return it.item_name || it.description || it.work_type_name || it.specification || "";
}

function formatDateDMY(dateStr?: string): string {
  if (!dateStr) return "";
  const trimmed = dateStr.trim();
  if (/^\d{2}-\d{2}-\d{4}$/.test(trimmed)) return trimmed;
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const [y, m, d] = trimmed.split("-");
    return `${d}-${m}-${y}`;
  }
  const parsed = new Date(trimmed);
  return isValid(parsed) ? format(parsed, "dd-MM-yyyy") : trimmed;
}

export function PurchaseDocumentForm({
  docType,
  initialData,
  onSave,
  onDelete,
  onBack,
  readOnly = false,
}: PurchaseDocumentFormProps) {
  const [doc, setDoc] = useState<any>(initialData);
  const [isSaving, setIsSaving] = useState(false);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [previewModalOpen, setPreviewModalOpen] = useState(false);
  const [previewAttIndex, setPreviewAttIndex] = useState(0);
  const [itemMasterItems, setItemMasterItems] = useState<Array<{ id: string; item_name: string; item_category: string | null; item_uom: string | null }>>([]);

  useEffect(() => {
    setDoc(initialData);
  }, [initialData]);

  useEffect(() => {
    supabase
      .from("item_master")
      .select("id, item_name, item_category, item_uom")
      .order("item_name", { ascending: true })
      .then(({ data }) => setItemMasterItems(data || []));
  }, []);

  // Document Title
  const docTitle = useMemo(() => {
    switch (docType) {
      case "PO": return "PURCHASE ORDER";
      case "SO": return "SALES ORDER";
      case "WO": return "WORK ORDER";
      case "GRN": return "GOODS RECEIVED NOTE";
      case "TI": return "VENDOR BILL";
      default: return "COMMERCIAL BILLING DOCUMENT";
    }
  }, [docType]);

  const docNumber = useMemo(() => {
    return doc.order_number || doc.grn_number || doc.invoice_number || "DOC-0001";
  }, [doc]);

  // Normalized editable fields
  const companyName = doc.company_name || getCompanyDisplayName();
  const companyAddress = doc.company_address || "Plot No. 42-45, SIPCOT Industrial Park, Sriperumbudur, Tamil Nadu - 602105";
  const companyGstin = doc.company_gstin || "33AABCV1234F1Z9";

  const vendorName = doc.vendor_name || doc.party_name || doc.contractor?.company_name || doc.supplier?.company_name || doc.supplier?.name || "";
  const vendorAddress = doc.vendor_address || doc.party_address || doc.supplier?.address || doc.contractor?.address || "";
  const vendorGstin = doc.vendor_gst || doc.party_gst || doc.vendor_gstin || doc.supplier?.gst_no || doc.supplier?.gst_details || doc.contractor?.gst || "";
  const vendorPan = doc.vendor_pan || doc.party_pan || doc.supplier?.pan_no || doc.contractor?.pan || "";
  const vendorPaymentTerms = doc.payment_terms || doc.supplier?.payment_terms || (docType === "PO" ? "100% Advance" : "30 Days Net");

  const docDate = doc.order_date || doc.receipt_date || doc.invoice_date || new Date().toISOString().slice(0, 10);
  const refNumber = doc.po_number || doc.delivery_challan_no || doc.work_order_no || "";

  // Line Items normalization
  const items: any[] = useMemo(() => {
    if (Array.isArray(doc?.items) && doc.items.length > 0) {
      return doc.items.map((it: any, idx: number) => {
        const resolved = resolveItemName(it);
        const nameCandidate = resolved || (it.item_name && it.item_name !== "Material / Service" && it.item_name !== "Material" ? it.item_name : "");
        const finalName = nameCandidate || it.work_type_name || it.specification || it.description || "";
        return {
          ...it,
          id: it.id || `item_${idx + 1}`,
          item_name: finalName || (it.item_name && it.item_name !== "Material / Service" ? it.item_name : ""),
          work_type_name: finalName || it.work_type_name || "",
          specification: it.specification || finalName || "",
          description: it.description || finalName || "",
        };
      });
    }
    return [{
      id: "item_1",
      item_code: "MAT-001",
      item_name: "Precast Concrete Material / Supply",
      specification: "Grade 50 High Strength",
      uom: "MT",
      quantity: 10,
      ordered_qty: 10,
      received_qty: 10,
      accepted_qty: 10,
      rejected_qty: 0,
      invoiced_qty: 10,
      rate: 4500,
      unit_rate: 4500,
      amount: 45000,
      taxable_amount: 45000,
      cgst_percent: 9,
      sgst_percent: 9,
      igst_percent: 0,
      cgst_amount: 4050,
      sgst_amount: 4050,
      total_amount: 53100
    }];
  }, [doc?.items]);

  // Proactively fetch original item names from Supabase if lines currently have placeholder or generic names
  useEffect(() => {
    let isCancelled = false;
    const fetchOriginalItemDetails = async () => {
      const currentItems = Array.isArray(doc?.items) ? doc.items : [];
      const needsLookup = currentItems.some((it: any) => {
        const name = (it.item_name || "").trim();
        return !name || name === "Material / Service" || name === "Material" || name === "Procurement Items";
      });

      if (!needsLookup && currentItems.length > 0) return;

      const orderId = doc?.id || doc?.po_id;
      const orderNum = doc?.order_number || doc?.po_number || doc?.work_order_no;

      let fetchedLines: any[] = [];

      // 1. Try work_order_lines by orderId or work_orders wo_number
      if (orderId) {
        try {
          const { data: wol } = await (supabase as any)
            .from("work_order_lines")
            .select("id, work_type_name, description, rate, estimated_qty, uom")
            .eq("wo_id", orderId);
          if (wol && wol.length > 0) fetchedLines = wol;
        } catch {}
      }

      // If not found by ID, try looking up work_orders by wo_number
      if ((!fetchedLines || fetchedLines.length === 0) && orderNum) {
        try {
          const { data: woData } = await (supabase as any)
            .from("work_orders")
            .select("id, lines:work_order_lines(id, work_type_name, description, rate, estimated_qty, uom)")
            .eq("wo_number", orderNum)
            .maybeSingle();
          if (woData?.lines && woData.lines.length > 0) fetchedLines = woData.lines;
        } catch {}
      }

      // 2. Try purchase_order_lines by orderId or po_number
      if (!fetchedLines || fetchedLines.length === 0) {
        if (orderId) {
          try {
            const { data: pol } = await (supabase as any)
              .from("purchase_order_lines")
              .select("id, item_code, specification, rate, ordered_quantity, uom")
              .eq("po_id", orderId);
            if (pol && pol.length > 0) fetchedLines = pol;
          } catch {}
        }
        if ((!fetchedLines || fetchedLines.length === 0) && orderNum) {
          try {
            const { data: poData } = await (supabase as any)
              .from("purchase_orders")
              .select("id, lines:purchase_order_lines(id, item_code, specification, rate, ordered_quantity, uom)")
              .eq("po_number", orderNum)
              .maybeSingle();
            if (poData?.lines && poData.lines.length > 0) fetchedLines = poData.lines;
          } catch {}
        }
      }

      // 3. If doc is a GRN or Tax Invoice with linked po_number or po_id, query the parent PO
      if ((!fetchedLines || fetchedLines.length === 0) && (doc?.po_number || doc?.po_id)) {
        if (doc.po_id) {
          try {
            const { data: pol } = await (supabase as any)
              .from("purchase_order_lines")
              .select("id, item_code, specification, rate, ordered_quantity, uom")
              .eq("po_id", doc.po_id);
            if (pol && pol.length > 0) fetchedLines = pol;
          } catch {}
        }
        if ((!fetchedLines || fetchedLines.length === 0) && doc.po_number) {
          try {
            const { data: poData } = await (supabase as any)
              .from("purchase_orders")
              .select("id, lines:purchase_order_lines(id, item_code, specification, rate, ordered_quantity, uom)")
              .eq("po_number", doc.po_number)
              .maybeSingle();
            if (poData?.lines && poData.lines.length > 0) fetchedLines = poData.lines;
          } catch {}
        }
      }

      if (isCancelled || !fetchedLines || fetchedLines.length === 0) return;

      // Merge fetched lines into doc.items
      setDoc((prev: any) => {
        const prevItems = Array.isArray(prev?.items) ? prev.items : [];
        const merged = prevItems.map((item: any, idx: number) => {
          const matched = fetchedLines[idx] || fetchedLines.find((fl: any) => fl.id === item.id);
          if (!matched) return item;

          const originalName = 
            matched.work_type_name || 
            matched.specification || 
            matched.description || 
            matched.item_name || 
            item.item_name;

          const cleanOrig = originalName && originalName !== "Material / Service" && originalName !== "Material" ? originalName : item.item_name;

          const rawQ = matched.estimated_qty !== undefined && matched.estimated_qty !== null
            ? Number(matched.estimated_qty)
            : (matched.ordered_quantity !== undefined && matched.ordered_quantity !== null
              ? Number(matched.ordered_quantity)
              : item.quantity);
          const r = Number(matched.rate ?? item.rate ?? 0);
          const finalQ = rawQ !== undefined && rawQ !== null ? Number(rawQ) : item.quantity;

          return {
            ...item,
            item_name: cleanOrig,
            work_type_name: matched.work_type_name || cleanOrig,
            specification: matched.specification || item.specification || cleanOrig,
            description: matched.description || item.description || cleanOrig,
            uom: matched.uom || item.uom,
            rate: r,
            quantity: finalQ,
            amount: finalQ !== undefined && finalQ !== null ? finalQ * r : item.amount,
          };
        });

        return { ...prev, items: merged };
      });
    };

    fetchOriginalItemDetails();
    return () => {
      isCancelled = true;
    };
  }, [doc?.id, doc?.order_number, doc?.po_number, doc?.po_id]);

  // Automatically sync PO item quantities from Goods Received Notes (GRN)
  useEffect(() => {
    let isCancelled = false;
    const isPoDoc = docType === "PO" || doc?.order_type === "Purchase Order" || doc?.wo_type === "Purchase Order";
    if (!isPoDoc) return;

    const syncPoQuantitiesFromGrns = async () => {
      try {
        const allGrns = await fetchGrns();
        const oId = String(doc?.id || doc?.po_id || "").trim().toLowerCase();
        const oNum = String(doc?.order_number || doc?.po_number || doc?.work_order_no || "").trim().toLowerCase();
        const oDigits = oNum.replace(/\D/g, "");

        const matchingGrns = allGrns.filter(g => {
          if (g.status === "Rejected") return false;
          const gPoId = String(g.po_id || "").trim().toLowerCase();
          const gPoNum = String(g.po_number || "").trim().toLowerCase();
          const gDigits = gPoNum.replace(/\D/g, "");
          if (oId && (gPoId === oId || gPoNum === oId)) return true;
          if (oNum && (gPoNum === oNum || gPoId === oNum)) return true;
          if (oDigits && (gDigits === oDigits || gPoId.replace(/\D/g, "") === oDigits)) return true;
          return false;
        });

        if (isCancelled) return;

        setDoc((prev: any) => {
          if (!prev || !Array.isArray(prev.items) || prev.items.length === 0) return prev;

          let hasChanges = false;
          const updatedItems = prev.items.map((it: any) => {
            const lCode = String(it.item_code || "").trim().toLowerCase();
            const lName = String(it.item_name || it.work_type_name || it.specification || it.description || "").trim().toLowerCase();

            const totalReceived = matchingGrns.reduce((sum, grn) => {
              const grnItems = Array.isArray(grn.items) ? grn.items : [];
              let m = grnItems.find((gi: any) => matchGrnItemToOrderItem(gi, it));

              if (!m && prev.items.length === 1 && grnItems.length > 0) {
                m = grnItems[0];
              }

              const q = m 
                ? Number(m.accepted_qty !== undefined ? m.accepted_qty : (m.received_qty ?? 0))
                : (prev.items.length === 1 ? Number(grn.total_accepted_qty || grn.total_received_qty || 0) : 0);

              return sum + (Number.isNaN(q) ? 0 : q);
            }, 0);

            const rate = Number(it.rate ?? it.unit_rate ?? 0);
            
            // Determine if Open PO item (Case 1) or Predefined Quantity PO (Case 2)
            const isPoDoc = docType === "PO" || docType === "WO";
            const origOrdered = it.ordered_qty !== undefined ? Number(it.ordered_qty) : (it.has_fixed_qty && (it.quantity || 0) > 0 ? Number(it.quantity) : undefined);
            const isOpen = it.has_fixed_qty === false || (!origOrdered && (it.quantity === 0 || (isPoDoc && it.quantity === 1)));

            let finalQ: number;
            if (isOpen) {
              // Open PO: dynamic quantity is what has been received so far
              finalQ = totalReceived;
            } else {
              // Predefined PO: preserve entered ordered quantity, track received and remaining!
              const baseOrdered = origOrdered !== undefined ? origOrdered : Number(it.quantity || 0);
              finalQ = baseOrdered;
              it.ordered_qty = baseOrdered;
              it.remaining_qty = Math.max(0, baseOrdered - totalReceived);
              it.received_qty = totalReceived;
            }

            const finalAmt = Math.round(finalQ * rate * 100) / 100;

            if (it.quantity !== finalQ || it.amount !== finalAmt || it.received_qty !== totalReceived) {
              hasChanges = true;
              return {
                ...it,
                quantity: finalQ,
                ordered_qty: it.ordered_qty,
                remaining_qty: it.remaining_qty,
                received_qty: totalReceived,
                accepted_qty: totalReceived,
                has_fixed_qty: !isOpen,
                amount: finalAmt,
                total_amount: finalAmt
              };
            }
            return it;
          });

          if (!hasChanges) return prev;
          return { ...prev, items: updatedItems };
        });
      } catch (err) {
        console.warn("Could not sync PO quantities from GRNs in PurchaseDocumentForm:", err);
      }
    };

    syncPoQuantitiesFromGrns();
    return () => {
      isCancelled = true;
    };
  }, [doc?.id, doc?.order_number, doc?.po_number, doc?.work_order_no, docType]);

  // Proactively fetch real vendor/supplier details from site_daily_suppliers and parent PO
  useEffect(() => {
    let isCancelled = false;
    const fetchSupplierDetails = async () => {
      const vendorId = doc?.vendor_id || doc?.party_id || doc?.supplier_id || doc?.supplier?.id;
      const vendorNameStr = (doc?.vendor_name || doc?.party_name || doc?.supplier?.name || "").trim();

      // Look up parent PO if this document is a GRN or Tax Invoice
      let parentPo: any = null;
      if (doc?.po_id || doc?.po_number) {
        try {
          const poId = doc.po_id;
          const poNum = doc.po_number;
          let query = (supabase as any)
            .from("work_orders")
            .select("*, supplier:site_daily_suppliers(*), contractor:subcontractor_master(*)");
          
          if (poId && poNum) {
            query = query.or(`id.eq.${poId},wo_number.eq.${poNum}`);
          } else if (poId) {
            query = query.eq("id", poId);
          } else if (poNum) {
            query = query.eq("wo_number", poNum);
          }
          
          const { data } = await query.maybeSingle();
          if (data) parentPo = data;
        } catch {}
      }

      let supData: any = null;
      if (vendorId) {
        try {
          const { data } = await supabase
            .from("site_daily_suppliers")
            .select("*")
            .eq("id", vendorId)
            .maybeSingle();
          if (data) supData = data;
        } catch {}
      }

      if (!supData && vendorNameStr) {
        try {
          const { data } = await supabase
            .from("site_daily_suppliers")
            .select("*")
            .or(`company_name.eq."${vendorNameStr}",name.eq."${vendorNameStr}",vendor_name.eq."${vendorNameStr}"`)
            .maybeSingle();
          if (data) supData = data;
        } catch {}
      }

      if (!supData && parentPo?.supplier) {
        supData = parentPo.supplier;
      }

      if (isCancelled) return;

      if (supData) {
        const company = supData.company_name || supData.name || supData.vendor_name;
        const addr = supData.address || parentPo?.contractor?.address || "";
        const gst = supData.gst_no || supData.gst_details || parentPo?.contractor?.gst || "";
        const pan = supData.pan_no || parentPo?.contractor?.pan || "";
        const terms = supData.payment_terms || parentPo?.payment_terms || "100% Advance";

        setDoc((prev: any) => ({
          ...prev,
          vendor_name: prev.vendor_name && prev.vendor_name !== "Vendor / Supplier" ? prev.vendor_name : company,
          party_name: prev.party_name && prev.party_name !== "Vendor / Supplier" ? prev.party_name : company,
          vendor_address: prev.vendor_address && !prev.vendor_address.includes("Industrial Area, Chennai") ? prev.vendor_address : addr,
          party_address: prev.party_address && !prev.party_address.includes("Industrial Area, Chennai") ? prev.party_address : addr,
          vendor_gst: prev.vendor_gst && prev.vendor_gst !== "33AAAAA0000A1Z5" ? prev.vendor_gst : gst,
          party_gst: prev.party_gst && prev.party_gst !== "33AAAAA0000A1Z5" ? prev.party_gst : gst,
          vendor_pan: prev.vendor_pan && prev.vendor_pan !== "AAAAA0000A" ? prev.vendor_pan : pan,
          payment_terms: prev.payment_terms && prev.payment_terms !== "30 Days Net" ? prev.payment_terms : terms,
        }));
      } else if (parentPo) {
        const c = parentPo.contractor;
        if (c) {
          setDoc((prev: any) => ({
            ...prev,
            vendor_name: prev.vendor_name || c.company_name || c.name,
            party_name: prev.party_name || c.company_name || c.name,
            vendor_address: prev.vendor_address && !prev.vendor_address.includes("Industrial Area, Chennai") ? prev.vendor_address : (c.address || ""),
            party_address: prev.party_address && !prev.party_address.includes("Industrial Area, Chennai") ? prev.party_address : (c.address || ""),
            vendor_gst: prev.vendor_gst && prev.vendor_gst !== "33AAAAA0000A1Z5" ? prev.vendor_gst : (c.gst || ""),
            party_gst: prev.party_gst && prev.party_gst !== "33AAAAA0000A1Z5" ? prev.party_gst : (c.gst || ""),
            vendor_pan: prev.vendor_pan && prev.vendor_pan !== "AAAAA0000A" ? prev.vendor_pan : (c.pan || ""),
          }));
        }
      }
    };

    fetchSupplierDetails();
    return () => {
      isCancelled = true;
    };
  }, [doc?.id, doc?.vendor_id, doc?.party_id, doc?.po_id, doc?.po_number, doc?.vendor_name, doc?.party_name]);

  // Calculations
  const calculations = useMemo(() => {
    let subTotal = 0;
    let cgstTotal = 0;
    let sgstTotal = 0;
    let igstTotal = 0;

    items.forEach((it) => {
      const q = (it.quantity !== undefined && it.quantity !== null)
        ? Number(it.quantity)
        : (it.received_qty !== undefined ? Number(it.received_qty) : (it.invoiced_qty !== undefined ? Number(it.invoiced_qty) : 0));
      const r = Number(it.rate ?? it.unit_rate ?? 0);
      const lineAmt = Number(it.amount ?? it.taxable_amount ?? (q * r));
      subTotal += lineAmt;

      const cgstPct = Number(it.cgst_percent || 9);
      const sgstPct = Number(it.sgst_percent || 9);
      const igstPct = Number(it.igst_percent || 0);

      cgstTotal += (lineAmt * cgstPct) / 100;
      sgstTotal += (lineAmt * sgstPct) / 100;
      igstTotal += (lineAmt * igstPct) / 100;
    });

    const totalTax = cgstTotal + sgstTotal + igstTotal;
    const roundOff = Number(doc.round_off || 0);
    const grandTotal = Math.max(0, Math.round(subTotal + totalTax + roundOff));
    const grandTotalWords = numberToWordsINR(grandTotal);

    return {
      subTotal: Math.round(subTotal * 100) / 100,
      cgstTotal: Math.round(cgstTotal * 100) / 100,
      sgstTotal: Math.round(sgstTotal * 100) / 100,
      igstTotal: Math.round(igstTotal * 100) / 100,
      totalTax: Math.round(totalTax * 100) / 100,
      roundOff,
      grandTotal,
      grandTotalWords,
    };
  }, [items, doc.round_off]);

  // Handle Item Row Editing
  const handleItemChange = (index: number, field: string, value: any) => {
    const updatedItems = [...items];
    const target = { ...updatedItems[index], [field]: value };

    // Keep all naming fields synchronized
    if (field === "item_name") {
      target.item_name = value;
      target.work_type_name = value;
      target.specification = value;
      target.description = value;
    }

    // Auto-calculate amount when qty or rate changes
    if (field === "quantity" || field === "ordered_qty" || field === "received_qty" || field === "invoiced_qty" || field === "rate" || field === "unit_rate") {
      const q = parseFloat(value) || 0;
      const r = parseFloat(target.rate || target.unit_rate || 0);
      target.amount = Math.round(q * r * 100) / 100;
      target.taxable_amount = target.amount;
      target.total_amount = Math.round(target.amount * 1.18 * 100) / 100;
    }

    updatedItems[index] = target;
    setDoc((prev: any) => ({ ...prev, items: updatedItems }));
  };

  const handleAddItem = () => {
    const nextIdx = items.length + 1;
    const newItem = {
      id: `line_${Date.now()}_${nextIdx}`,
      item_code: `ITEM-00${nextIdx}`,
      item_name: "TMT Rebar Fe500D 16mm",
      work_type_name: "TMT Rebar Fe500D 16mm",
      specification: "Fe500D Grade High Tensile",
      description: "TMT Rebar Fe500D 16mm",
      uom: "kg",
      quantity: 100,
      ordered_qty: 100,
      received_qty: 100,
      accepted_qty: 100,
      rejected_qty: 0,
      invoiced_qty: 100,
      rate: 65,
      unit_rate: 65,
      amount: 6500,
      taxable_amount: 6500,
      cgst_percent: 9,
      sgst_percent: 9,
      igst_percent: 0,
      total_amount: 7670,
    };
    setDoc((prev: any) => ({ ...prev, items: [...items, newItem] }));
  };

  const handleRemoveItem = (index: number) => {
    if (items.length <= 1) return;
    const filtered = items.filter((_, i) => i !== index);
    setDoc((prev: any) => ({ ...prev, items: filtered }));
  };

  // Handle Save with direct database persistence
  const handleSave = async () => {
    setIsSaving(true);
    try {
      const cleanItems = items.map((it, idx) => {
        const finalName = (it.item_name || it.work_type_name || it.specification || it.description || "").trim() || `Item ${idx + 1}`;
        return {
          ...it,
          item_name: finalName,
          work_type_name: it.work_type_name?.trim() || finalName,
          specification: it.specification?.trim() || finalName,
          description: it.description?.trim() || finalName,
          ...(docType === "GRN" ? {
            received_qty: Number(it.received_qty ?? it.quantity ?? 0),
            accepted_qty: Number(it.accepted_qty ?? it.received_qty ?? it.quantity ?? 0),
            rejected_qty: Number(it.rejected_qty ?? 0),
          } : {})
        };
      });

      const updatedDoc = {
        ...doc,
        company_name: doc.company_name ?? companyName,
        company_address: doc.company_address ?? companyAddress,
        company_gstin: doc.company_gstin ?? companyGstin,
        vendor_name: doc.vendor_name ?? vendorName,
        party_name: doc.vendor_name ?? doc.party_name ?? vendorName,
        vendor_address: doc.vendor_address ?? vendorAddress,
        party_address: doc.vendor_address ?? doc.party_address ?? vendorAddress,
        vendor_gst: doc.vendor_gst ?? vendorGstin,
        party_gst: doc.vendor_gst ?? doc.party_gst ?? vendorGstin,
        vendor_pan: doc.vendor_pan ?? vendorPan,
        items: cleanItems,
        ...(docType === "GRN" ? {
          total_received_qty: cleanItems.reduce((s: number, it: any) => s + Number(it.received_qty ?? it.quantity ?? 0), 0),
          total_accepted_qty: cleanItems.reduce((s: number, it: any) => s + Number(it.accepted_qty ?? it.received_qty ?? it.quantity ?? 0), 0),
          total_rejected_qty: cleanItems.reduce((s: number, it: any) => s + Number(it.rejected_qty ?? 0), 0),
        } : {}),
        subtotal: calculations.subTotal,
        taxable_subtotal: calculations.subTotal,
        total_cgst: calculations.cgstTotal,
        total_sgst: calculations.sgstTotal,
        total_igst: calculations.igstTotal,
        total_tax: calculations.totalTax,
        grand_total: calculations.grandTotal,
        total_invoice_value: calculations.grandTotal,
        round_off: calculations.roundOff,
      };

      // Persist line updates directly to Supabase tables for PO/WO/SO (skip for GRN to prevent overwriting ordered quantities)
      const docId = doc?.id;
      if (docId && docType !== "GRN") {
        try {
          for (const item of cleanItems) {
            if (item.id && !item.id.toString().startsWith("line_") && !item.id.toString().startsWith("item_")) {
              const isFixed = item.has_fixed_qty !== false && (item.ordered_qty !== undefined ? Number(item.ordered_qty) > 0 : Number(item.quantity || 0) > 0);
              const targetQty = isFixed ? Number(item.ordered_qty || item.quantity || 0) : 0;
              // 1. Try work_order_lines
              await (supabase as any)
                .from("work_order_lines")
                .update({
                  work_type_name: item.item_name,
                  description: item.description || item.item_name,
                  rate: Number(item.rate || 0),
                  uom: item.uom || "Nos",
                  estimated_qty: targetQty,
                  estimated_value: targetQty * Number(item.rate || 0),
                })
                .eq("id", item.id);

              // 2. Try purchase_order_lines
              await (supabase as any)
                .from("purchase_order_lines")
                .update({
                  specification: item.item_name,
                  rate: Number(item.rate || 0),
                  uom: item.uom || "Nos",
                  ordered_quantity: targetQty,
                })
                .eq("id", item.id);
            }
          }
        } catch (dbErr) {
          console.warn("Direct line update warning:", dbErr);
        }
      }

      if (onSave) {
        await onSave(updatedDoc);
      }
      toast.success(`${docTitle} (${docNumber}) saved successfully!`);
    } catch (err: any) {
      toast.error(err?.message || "Failed to save document");
    } finally {
      setIsSaving(false);
    }
  };

  // Download PDF matching Labour Bill format
  const handleDownloadPdf = async () => {
    setIsGeneratingPdf(true);
    try {
      const pdf = new jsPDF({
        orientation: "portrait",
        unit: "mm",
        format: "a4",
      });

      const pageWidth = 210;
      const margin = 12;
      const contentWidth = pageWidth - margin * 2;
      let currentY = 12;

      // 1. Header Box
      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(16);
      pdf.setTextColor(15, 42, 90);
      pdf.text((companyName || "").toUpperCase(), margin, currentY + 5);
      pdf.setFontSize(8);
      pdf.setFont("helvetica", "normal");
      pdf.setTextColor(80, 80, 80);
      pdf.text(companyAddress, margin, currentY + 9);
      pdf.text(`GSTIN: ${companyGstin}`, margin, currentY + 12);

      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(14);
      pdf.setTextColor(15, 42, 90);
      pdf.text(docTitle, pageWidth - margin, currentY + 5, { align: "right" });
      pdf.setFontSize(9);
      pdf.setTextColor(0, 0, 0);
      pdf.text(`Doc No: ${docNumber}`, pageWidth - margin, currentY + 9, { align: "right" });
      pdf.text(`${docType === "PO" ? "PO Creation Date" : "Date"}: ${formatDateDMY(docDate)}`, pageWidth - margin, currentY + 13, { align: "right" });

      currentY += 18;

      // 2. To & From Box
      pdf.setDrawColor(0, 0, 0);
      pdf.setLineWidth(0.3);
      pdf.rect(margin, currentY, contentWidth, 24);
      pdf.line(margin + contentWidth / 2, currentY, margin + contentWidth / 2, currentY + 24);

      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(8.5);
      pdf.text("BILL TO / BUYER:", margin + 2, currentY + 4);
      pdf.text("VENDOR / SUPPLIER:", margin + contentWidth / 2 + 2, currentY + 4);

      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(8);
      pdf.text(companyName, margin + 2, currentY + 8);
      pdf.text(companyAddress.slice(0, 50), margin + 2, currentY + 12);
      pdf.text(`GSTIN: ${companyGstin}`, margin + 2, currentY + 16);

      pdf.text(vendorName, margin + contentWidth / 2 + 2, currentY + 8);
      pdf.text(vendorAddress.slice(0, 50), margin + contentWidth / 2 + 2, currentY + 12);
      pdf.text(`GSTIN: ${vendorGstin} | PAN: ${vendorPan}`, margin + contentWidth / 2 + 2, currentY + 16);

      currentY += 28;

      // 3. Line Items Table
      const isPoDoc = docType === "PO" || docType === "WO";
      const headers = docType === "GRN" 
        ? ["SNo", "Item Description & Specification", "UOM", "Recv Qty"]
        : isPoDoc
        ? ["SNo", "Item Description", "UOM", "Ordered Qty", "Recv Qty", "Rem Qty", "Rate (₹)", "Amount (₹)"]
        : ["SNo", "Item Description", "UOM", "Qty", "Rate (₹)", "Tax %", "Amount (₹)"];

      const rows = items.map((it, idx) => {
        const q = (it.quantity !== undefined && it.quantity !== null)
          ? Number(it.quantity)
          : (it.received_qty !== undefined ? Number(it.received_qty) : (it.invoiced_qty !== undefined ? Number(it.invoiced_qty) : 0));
        
        if (docType === "GRN") {
          return [
            (idx + 1).toString(),
            `${it.item_name || it.item_code} ${it.specification ? `(${it.specification})` : ""}`,
            it.uom || "Nos",
            q.toString(),
          ];
        }

        const r = it.rate ?? it.unit_rate ?? 0;
        const amt = it.amount ?? it.taxable_amount ?? (q * r);

        if (isPoDoc) {
          const ordStr = it.has_fixed_qty === false ? "Open" : (it.ordered_qty ?? q).toString();
          const recvStr = Number(it.received_qty || 0).toLocaleString("en-IN");
          const remStr = it.has_fixed_qty === false 
            ? "Open" 
            : Number(it.remaining_qty !== undefined ? it.remaining_qty : Math.max(0, Number(it.ordered_qty ?? q) - Number(it.received_qty || 0))).toLocaleString("en-IN");
          return [
            (idx + 1).toString(),
            `${it.item_name || it.item_code} ${it.specification ? `(${it.specification})` : ""}`,
            it.uom || "Nos",
            ordStr,
            recvStr,
            remStr,
            Number(r).toLocaleString("en-IN"),
            Number(amt).toLocaleString("en-IN"),
          ];
        }

        return [
          (idx + 1).toString(),
          `${it.item_name || it.item_code} ${it.specification ? `(${it.specification})` : ""}`,
          it.uom || "Nos",
          q.toString(),
          Number(r).toLocaleString("en-IN"),
          `${(Number(it.cgst_percent || 9) + Number(it.sgst_percent || 9))}%`,
          Number(amt).toLocaleString("en-IN"),
        ];
      });

      autoTable(pdf, {
        startY: currentY,
        head: [headers],
        body: rows,
        margin: { left: margin, right: margin },
        styles: { font: "helvetica", fontSize: 8, cellPadding: 1.8, lineColor: [0, 0, 0], lineWidth: 0.2 },
        headStyles: { fillColor: [180, 220, 245], textColor: [0, 0, 0], fontStyle: "bold" },
        theme: "grid",
      });

      currentY = (pdf as any).lastAutoTable.finalY;

      // 4. Calculations Summary (Only for commercial docs: PO, SO, WO, TI)
      if (docType !== "GRN") {
        const summaryRows = [
          ["Taxable Subtotal", `₹${calculations.subTotal.toLocaleString("en-IN")}`],
          ["CGST (9%)", `₹${calculations.cgstTotal.toLocaleString("en-IN")}`],
          ["SGST (9%)", `₹${calculations.sgstTotal.toLocaleString("en-IN")}`],
          ["Round Off", `₹${calculations.roundOff.toFixed(2)}`],
          ["Grand Total", `₹${calculations.grandTotal.toLocaleString("en-IN")}`],
        ];

        autoTable(pdf, {
          startY: currentY,
          body: summaryRows,
          margin: { left: margin, right: margin },
          styles: { font: "helvetica", fontSize: 8.5, cellPadding: 1.5, lineColor: [0, 0, 0], lineWidth: 0.2 },
          columnStyles: {
            0: { cellWidth: contentWidth - 35, halign: "right", fontStyle: "bold" },
            1: { cellWidth: 35, halign: "right", fontStyle: "bold" },
          },
          theme: "grid",
        });

        currentY = (pdf as any).lastAutoTable.finalY + 4;

        // 5. Total in words
        pdf.setDrawColor(0, 0, 0);
        pdf.setLineWidth(0.3);
        pdf.rect(margin, currentY, contentWidth, 7);
        pdf.setFont("helvetica", "bold");
        pdf.setFontSize(8);
        pdf.text("Total in words:", margin + 2, currentY + 4.5);
        pdf.setFont("helvetica", "normal");
        pdf.text(calculations.grandTotalWords, margin + 28, currentY + 4.5);

        currentY += 16;
      } else {
        currentY += 12;
      }

      // 6. Signatories
      const sigWidth = (contentWidth - 6) / 3;
      pdf.rect(margin, currentY, sigWidth, 16);
      pdf.rect(margin + sigWidth + 3, currentY, sigWidth, 16);
      pdf.rect(margin + (sigWidth + 3) * 2, currentY, sigWidth, 16);

      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(8);
      pdf.text("Prepared By", margin + sigWidth / 2, currentY + 13, { align: "center" });
      pdf.text("Supplier / Contractor", margin + sigWidth + 3 + sigWidth / 2, currentY + 13, { align: "center" });
      pdf.text("Authorized Signatory", margin + (sigWidth + 3) * 2 + sigWidth / 2, currentY + 13, { align: "center" });

      const fileName = `${docType}_${docNumber.replace(/[^a-zA-Z0-9]/g, "_")}.pdf`;
      pdf.save(fileName);
      toast.success("PDF exported successfully!");
    } catch (e: any) {
      toast.error(e?.message || "Failed to generate PDF");
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-12 animate-in fade-in duration-200">
      
      {/* 1. TOP ACTION BAR */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-card border border-border p-4 rounded-xl shadow-xs">
        <div className="flex items-center gap-3">
          {onBack && (
            <Button
              variant="outline"
              size="sm"
              onClick={onBack}
              className="h-9 px-3 gap-1.5 cursor-pointer text-xs"
            >
              <ArrowLeft className="w-4 h-4" /> Back to List
            </Button>
          )}
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-bold tracking-tight text-foreground font-mono">
                {docNumber}
              </h2>
              <Badge variant="outline" className="bg-primary/5 text-primary border-primary/20 text-xs font-semibold">
                {docTitle}
              </Badge>
              <Badge variant="secondary" className="text-xs">
                {doc.status || "Active"}
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              {docType === "PO" ? "PO Creation Date: " : "Document Date: "}
              <span className="font-semibold text-foreground">{formatDateDMY(docDate)}</span>
              {refNumber && <span> · Ref: <span className="font-mono text-primary">{refNumber}</span></span>}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          <Button
            variant="outline"
            size="sm"
            onClick={handleDownloadPdf}
            disabled={isGeneratingPdf}
            className="cursor-pointer text-xs h-9 gap-1.5 border-primary/20 text-primary hover:bg-primary/5"
          >
            {isGeneratingPdf ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Download className="w-3.5 h-3.5" />
            )}
            Download PDF
          </Button>

          {onDelete && (
            <Button
              variant="outline"
              size="sm"
              onClick={onDelete}
              className="cursor-pointer text-xs h-9 gap-1.5 border-rose-300 text-rose-600 hover:bg-rose-50 hover:text-rose-700 dark:border-rose-800 dark:text-rose-400 dark:hover:bg-rose-950/40"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete Document
            </Button>
          )}

          {!readOnly && (
            <Button
              variant="default"
              size="sm"
              onClick={handleSave}
              disabled={isSaving}
              className="cursor-pointer text-xs h-9 gap-1.5 bg-primary font-semibold shadow-xs"
            >
              {isSaving ? (
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              Save Changes
            </Button>
          )}
        </div>
      </div>

      {/* ATTACHMENT CARD FOR VENDOR BILL / SUPPORTING DOCUMENT */}
      {(docType === "TI" || doc.invoice_file_url || doc.invoice_file_name || (doc.attachments && doc.attachments.length > 0)) && (() => {
        const docAtts = getInvoiceAttachments(doc as TaxInvoice);
        const hasFiles = docAtts.length > 0 && docAtts.some(a => a.url && !a.url.startsWith("local-attachment:") && !a.url.startsWith("cached-file:"));
        return (
          <div className="border border-border rounded-lg bg-card p-3 sm:p-4 shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="h-9 w-9 rounded-md bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                <Paperclip className="h-4 w-4" />
              </div>
              <div className="space-y-0.5 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-foreground">Attached Physical Bill / Invoice</span>
                  {hasFiles ? (
                    <Badge variant="outline" className="text-[10px] bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 border-emerald-300">
                      {docAtts.length > 1 ? `${docAtts.length} Files Attached` : "File Available"}
                    </Badge>
                  ) : doc.invoice_file_name ? (
                    <Badge variant="outline" className="text-[10px] bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300 border-amber-300">
                      File Reference Only
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="text-[10px] bg-muted text-muted-foreground border-border">
                      Not Attached
                    </Badge>
                  )}
                </div>
                <p className="text-xs text-muted-foreground truncate">
                  {docAtts.length > 0 ? docAtts.map(a => a.name).join(", ") : (doc.invoice_file_name || "No physical bill attached yet")}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              {hasFiles && (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 text-xs gap-1.5 cursor-pointer"
                    onClick={() => {
                      setPreviewAttIndex(0);
                      setPreviewModalOpen(true);
                    }}
                  >
                    <Eye className="h-3.5 w-3.5 text-blue-600" />
                    Preview {docAtts.length > 1 ? `Bills (${docAtts.length})` : "Bill"}
                  </Button>
                  <a
                    href={docAtts[0].url}
                    download={docAtts[0].name || "supplier-bill"}
                    className="inline-flex items-center gap-1.5 px-3 h-8 rounded-md border border-input bg-background hover:bg-accent text-xs font-medium cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download
                  </a>
                </>
              )}

              {!readOnly && (
                <div>
                  <Label htmlFor="action-doc-upload-bill" className="cursor-pointer">
                    <div className="inline-flex items-center gap-1.5 px-3 h-8 rounded-md bg-secondary text-secondary-foreground hover:bg-secondary/80 text-xs font-medium">
                      <UploadCloud className="h-3.5 w-3.5" />
                      <span>{hasFiles ? "Add / Replace Bill" : "Upload Bill"}</span>
                    </div>
                  </Label>
                  <Input
                    id="action-doc-upload-bill"
                    type="file"
                    accept="image/*,application/pdf"
                    multiple
                    className="hidden"
                    onChange={async (e) => {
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
                        const existingAtts = getInvoiceAttachments(doc as TaxInvoice);
                        const merged = [...existingAtts, ...newAtts];
                        const updated = {
                          ...doc,
                          invoice_file_url: merged[0].url,
                          invoice_file_name: merged[0].name,
                          invoice_file_size: merged[0].size,
                          invoice_file_type: merged[0].type,
                          attachments: merged
                        };
                        setDoc(updated);
                        if (docType === "TI") {
                          await saveTaxInvoice(updated);
                          toast.success(`Attached ${files.length} file(s) and saved to database.`);
                        } else {
                          toast.success(`Attached ${files.length} file(s). Click "Save Changes" to persist.`);
                        }
                      } catch {
                        toast.error("Failed to read bill file(s)");
                      }
                      e.target.value = "";
                    }}
                  />
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* 2. THE DOCUMENT PAPER CANVAS (EXACT 1:1 LABOUR BILL FORM LAYOUT) */}
      <div className="bg-white text-slate-900 border border-slate-300 rounded-xl p-8 sm:p-10 shadow-lg print:shadow-none print:border-none print:p-0">
        
        {/* Header: Logo & Title */}
        <div className="flex items-start justify-between border-b-2 border-slate-800 pb-4 mb-4">
          <div className="flex items-center gap-3">
            {getCompanyLogoUrl() ? (
            <img src={getCompanyLogoUrl()} alt={getCompanyDisplayName() || "Logo"} className="h-12 w-auto object-contain" />
          ) : null}
            <div>
              <div className="text-2xl font-black tracking-tight text-[#0f2a5a] leading-none">VME</div>
              <div className="text-xs font-semibold text-slate-600 uppercase tracking-widest mt-0.5">precast products</div>
            </div>
          </div>

          <div className="text-right">
            <h1 className="text-2xl sm:text-3xl font-black text-[#0f2a5a] tracking-tight uppercase">
              {docTitle}
            </h1>
          </div>
        </div>

        {/* Two-Column Info Box (To & From) */}
        <div className="border border-slate-800 rounded-sm overflow-hidden mb-3 text-xs">
          
          {/* Top Header Labels */}
          <div className="grid grid-cols-2 bg-slate-100 border-b border-slate-800 font-bold px-3 py-1 text-slate-800">
            <div>Bill To / Buyer</div>
            <div className="border-l border-slate-800 pl-3">Vendor / Supplier / Contractor</div>
          </div>

          {/* Body Content */}
          <div className="grid grid-cols-2 p-3 gap-4">
            {/* Left: To (Company) */}
            <div className="space-y-1">
              <Input
                value={doc.company_name ?? companyName}
                onChange={(e) => setDoc({ ...doc, company_name: e.target.value })}
                className="font-bold text-xs h-7 border-slate-200 text-slate-900"
                placeholder="Company Name"
                disabled={readOnly}
              />
              <textarea
                value={doc.company_address ?? companyAddress}
                onChange={(e) => setDoc({ ...doc, company_address: e.target.value })}
                rows={3}
                className="w-full text-[11px] p-1.5 rounded border border-slate-200 resize-none text-slate-700 bg-transparent leading-relaxed"
                placeholder="Company Address"
                disabled={readOnly}
              />
            </div>

            {/* Right: From (Vendor) */}
            <div className="space-y-1 border-l border-slate-800 pl-3">
              <Input
                value={doc.vendor_name ?? vendorName}
                onChange={(e) => setDoc({ ...doc, vendor_name: e.target.value })}
                className="font-bold text-xs h-7 border-slate-200 text-slate-900"
                placeholder="Vendor / Supplier Name"
                disabled={readOnly}
              />
              <textarea
                value={doc.vendor_address ?? vendorAddress}
                onChange={(e) => setDoc({ ...doc, vendor_address: e.target.value })}
                rows={3}
                className="w-full text-[11px] p-1.5 rounded border border-slate-200 resize-none text-slate-700 bg-transparent leading-relaxed"
                placeholder="Vendor Address"
                disabled={readOnly}
              />
            </div>
          </div>

          {/* GSTIN & PAN Row */}
          <div className="grid grid-cols-2 border-t border-slate-800 bg-slate-50/50 text-[11px] divide-x divide-slate-800">
            <div className="flex items-center">
              <span className="font-bold text-slate-800 px-2.5 py-1.5 w-20 border-r border-slate-800 shrink-0">GSTIN</span>
              <div className="p-1 flex-1">
                <Input
                  value={doc.company_gstin ?? companyGstin}
                  onChange={(e) => setDoc({ ...doc, company_gstin: e.target.value })}
                  className="h-6 text-[11px] font-mono border-slate-200"
                  disabled={readOnly}
                />
              </div>
            </div>
            <div className="flex items-center divide-x divide-slate-800">
              <div className="flex items-center flex-1">
                <span className="font-bold text-slate-800 px-2.5 py-1.5 w-16 border-r border-slate-800 shrink-0">GSTIN</span>
                <div className="p-1 flex-1">
                  <Input
                    value={doc.vendor_gst ?? vendorGstin}
                    onChange={(e) => setDoc({ ...doc, vendor_gst: e.target.value })}
                    className="h-6 text-[11px] font-mono border-slate-200"
                    placeholder="Supplier GSTIN"
                    disabled={readOnly}
                  />
                </div>
              </div>
              <div className="flex items-center w-36 shrink-0">
                <span className="font-bold text-slate-800 px-2 py-1.5 border-r border-slate-800 shrink-0">PAN</span>
                <div className="p-1 flex-1">
                  <Input
                    value={doc.vendor_pan ?? vendorPan}
                    onChange={(e) => setDoc({ ...doc, vendor_pan: e.target.value })}
                    className="h-6 text-[11px] font-mono border-slate-200"
                    placeholder="Supplier PAN"
                    disabled={readOnly}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Meta Row: Document Number, Date, Reference */}
          <div className="grid grid-cols-2 border-t border-slate-800 bg-slate-50 text-[11px] divide-x divide-slate-800">
            <div className="flex items-center divide-x divide-slate-800">
              <div className="flex items-center flex-1 min-w-0">
                <span className="font-bold text-slate-800 px-2 py-1.5 w-20 border-r border-slate-800 shrink-0">Doc No</span>
                <div className="p-1 flex-1 min-w-0">
                  <Input
                    value={docNumber}
                    onChange={(e) => {
                      if (docType === "PO" || docType === "SO" || docType === "WO") setDoc({ ...doc, order_number: e.target.value });
                      else if (docType === "GRN") setDoc({ ...doc, grn_number: e.target.value });
                      else setDoc({ ...doc, invoice_number: e.target.value });
                    }}
                    className="h-6 text-[11px] font-mono font-bold text-primary border-slate-200"
                    disabled={readOnly}
                  />
                </div>
              </div>
              {(docType === "PO" || docType === "WO") && (
                <div className="flex items-center px-2 py-1 bg-primary/5 text-primary">
                  <span className="font-bold text-slate-800 mr-2 text-[10px] uppercase tracking-wider">Voucher No:</span>
                  <span className="font-mono text-[11px] font-bold">
                    {doc.voucher_no || formatOrderVoucherNo(doc)}
                  </span>
                </div>
              )}
              <div className="flex items-center w-36 shrink-0">
                <span className="font-bold text-slate-800 px-2 py-1.5 border-r border-slate-800 shrink-0">{docType === "PO" ? "PO Date" : "Date"}</span>
                <div className="p-1 flex-1 min-w-0">
                  <Input
                    type="date"
                    value={docDate}
                    onChange={(e) => {
                      const newDate = e.target.value;
                      if (docType === "PO" || docType === "SO" || docType === "WO") setDoc({ ...doc, order_date: newDate });
                      else if (docType === "GRN") setDoc({ ...doc, receipt_date: newDate });
                      else {
                        const currentTerms = doc.payment_terms ?? vendorPaymentTerms;
                        const newDueDate = currentTerms ? calculateDueDate(newDate, currentTerms) : doc.due_date;
                        setDoc({ ...doc, invoice_date: newDate, ...(newDueDate ? { due_date: newDueDate } : {}) });
                      }
                    }}
                    className="h-6 text-[11px] font-mono border-slate-200"
                    disabled={readOnly}
                  />
                </div>
              </div>
            </div>

            <div className="flex items-center divide-x divide-slate-800 min-w-0">
              <div className="flex items-center flex-1 min-w-0">
                <span className="font-bold text-slate-800 px-2.5 py-1.5 w-20 border-r border-slate-800 shrink-0">Reference</span>
                <div className="p-1 flex-1 min-w-0">
                  <Input
                    value={refNumber}
                    onChange={(e) => setDoc({ ...doc, po_number: e.target.value, delivery_challan_no: e.target.value })}
                    placeholder="PO # / Challan # / WO #"
                    className="h-6 text-[11px] font-mono border-slate-200"
                    disabled={readOnly}
                  />
                </div>
              </div>
              <div className="flex items-center w-36 shrink-0">
                <span className="font-bold text-slate-800 px-2 py-1.5 border-r border-slate-800 shrink-0">Payment Terms</span>
                <div className="p-1 flex-1 min-w-0">
                  <Input
                    value={doc.payment_terms ?? vendorPaymentTerms}
                    onChange={(e) => {
                      const newTerms = e.target.value;
                      const dateVal = doc.invoice_date || doc.order_date || "";
                      const newDueDate = dateVal ? calculateDueDate(dateVal, newTerms) : doc.due_date;
                      setDoc({ ...doc, payment_terms: newTerms, ...(newDueDate ? { due_date: newDueDate } : {}) });
                    }}
                    className="h-6 text-[11px] border-slate-200"
                    placeholder="Payment Terms"
                    disabled={readOnly}
                  />
                </div>
              </div>
            </div>
          </div>

        </div>

        {/* Banner: Department / Project / Storage / Vehicle */}
        <div className="bg-[#f5f5af] border border-slate-800 font-bold text-xs text-slate-900 px-3 py-1.5 mb-0.5 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span>Project / Dept:</span>
            <Input
              value={doc.project?.name || doc.department || "VME Plant & Project Operations"}
              onChange={(e) => setDoc({ ...doc, department: e.target.value })}
              className="h-6 font-bold text-xs bg-transparent border-slate-400 w-56 text-slate-900"
              disabled={readOnly}
            />
          </div>
          <div className="flex items-center gap-2 text-xs font-normal">
            <span className="font-bold">Vehicle / Location:</span>
            <Input
              value={doc.vehicle_no || doc.storage_location || "Yard / Central Store"}
              onChange={(e) => setDoc({ ...doc, vehicle_no: e.target.value, storage_location: e.target.value })}
              className="h-6 text-xs bg-transparent border-slate-400 w-44 font-mono text-slate-900"
              placeholder="e.g. TN 01 AB 1234"
              disabled={readOnly}
            />
          </div>
        </div>

        {/* Weighbridge Slip Details for GRN */}
        {docType === "GRN" && (doc.has_weighbridge || doc.truck_weight || doc.overall_weight || doc.item_weight) && (
          <div className="bg-slate-100 border border-slate-800 text-[11px] px-3 py-1.5 mb-0.5 flex items-center justify-between">
            <div className="flex items-center gap-1.5 font-bold text-slate-800">
              <Scale className="h-3.5 w-3.5 text-primary" />
              <span>Weighbridge Measurement:</span>
            </div>
            <div className="flex items-center gap-4 font-mono text-slate-700">
              <span>Truck (Tare): <strong className="text-slate-900">{doc.truck_weight ? `${Number(doc.truck_weight).toLocaleString("en-IN")} kg` : "—"}</strong></span>
              <span>Overall (Gross): <strong className="text-slate-900">{doc.overall_weight ? `${Number(doc.overall_weight).toLocaleString("en-IN")} kg` : "—"}</strong></span>
              <span>Net Item Weight: <strong className="text-emerald-700">{doc.item_weight ? `${Number(doc.item_weight).toLocaleString("en-IN")} kg` : "—"}</strong></span>
            </div>
          </div>
        )}

        {/* GST e-Invoice IRN for Tax Invoice */}
        {docType === "TI" && doc.irn_number && (
          <div className="bg-emerald-50 border border-emerald-400 text-[11px] px-3 py-1 mb-0.5 flex items-center justify-between text-emerald-900">
            <span className="font-bold">GST e-Invoice IRN:</span>
            <span className="font-mono text-[10px] break-all">{doc.irn_number}</span>
          </div>
        )}

        {/* Line Items Table */}
        <div className="border border-slate-800 overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-[#b4dcf5] text-slate-900 font-bold border-b border-slate-800">
              <tr>
                <th className="px-2 py-2 w-10 text-center border-r border-slate-800">SNo</th>
                <th className="px-3 py-2 border-r border-slate-800">Item Description & Specification</th>
                <th className="px-2 py-2 w-16 text-center border-r border-slate-800">UOM</th>
                <th className="px-2 py-2 w-24 text-right border-r border-slate-800">
                  {docType === "GRN" ? "Recv Qty" : (docType === "PO" || docType === "WO") ? "Ordered Qty" : "Qty"}
                </th>
                {(docType === "PO" || docType === "WO") && (
                  <>
                    <th className="px-2 py-2 w-24 text-right border-r border-slate-800 text-emerald-950 bg-[#9ad0f0]">Recv Qty</th>
                    <th className="px-2 py-2 w-24 text-right border-r border-slate-800 text-amber-950 bg-[#9ad0f0]">Rem Qty</th>
                  </>
                )}
                {docType !== "GRN" && (
                  <>
                    <th className="px-2 py-2 w-24 text-right border-r border-slate-800">Rate (₹)</th>
                    <th className="px-3 py-2 w-28 text-right border-r border-slate-800">Amount (₹)</th>
                  </>
                )}
                {!readOnly && <th className="px-2 py-2 w-10 text-center"></th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {items.map((it, idx) => {
                const qtyVal = (it.quantity !== undefined && it.quantity !== null)
                  ? Number(it.quantity)
                  : (it.received_qty !== undefined ? Number(it.received_qty) : (it.invoiced_qty !== undefined ? Number(it.invoiced_qty) : 0));
                const rateVal = it.rate ?? it.unit_rate ?? 0;
                const amtVal = it.amount ?? it.taxable_amount ?? (qtyVal * rateVal);

                return (
                  <tr key={it.id || idx} className="hover:bg-slate-50 transition-colors">
                    <td className="px-2 py-1.5 text-center font-mono border-r border-slate-800">
                      {idx + 1}
                    </td>
                    <td className="px-2 py-1 border-r border-slate-800">
                      <Input
                        list="common-item-descriptions"
                        value={it.item_name || it.work_type_name || it.specification || it.description || ""}
                        onChange={(e) => handleItemChange(idx, "item_name", e.target.value)}
                        className="h-7 text-xs border-slate-200 text-slate-800 font-medium focus:border-amber-500"
                        placeholder="Item Description & Specification"
                        disabled={readOnly}
                      />
                    </td>
                    <td className="px-2 py-1 text-center border-r border-slate-800">
                      <Input
                        value={it.uom || "Nos"}
                        onChange={(e) => handleItemChange(idx, "uom", e.target.value)}
                        className="h-7 text-xs text-center border-slate-200 text-slate-800"
                        disabled={readOnly}
                      />
                    </td>
                    <td className="px-2 py-1 text-right border-r border-slate-800 font-mono">
                      {readOnly ? (
                        <span className="font-semibold text-slate-900">
                          {it.has_fixed_qty === false ? "Open" : qtyVal}
                        </span>
                      ) : (
                        <Input
                          type="number"
                          step="0.01"
                          value={qtyVal}
                          onChange={(e) => handleItemChange(idx, "quantity", e.target.value)}
                          className="h-7 text-xs text-right font-mono border-slate-200 text-slate-800"
                          disabled={readOnly}
                        />
                      )}
                    </td>
                    {(docType === "PO" || docType === "WO") && (
                      <>
                        <td className="px-2 py-1 text-right border-r border-slate-800 font-mono font-bold text-emerald-700 bg-emerald-50/40">
                          {Number(it.received_qty || 0).toLocaleString("en-IN")}
                        </td>
                        <td className="px-2 py-1 text-right border-r border-slate-800 font-mono font-medium text-amber-700 bg-amber-50/40">
                          {it.has_fixed_qty === false 
                            ? "Open" 
                            : Number(it.remaining_qty !== undefined ? it.remaining_qty : Math.max(0, qtyVal - Number(it.received_qty || 0))).toLocaleString("en-IN")}
                        </td>
                      </>
                    )}
                    {docType !== "GRN" && (
                      <>
                        <td className="px-2 py-1 text-right border-r border-slate-800">
                          <Input
                            type="number"
                            step="0.01"
                            value={rateVal}
                            onChange={(e) => handleItemChange(idx, "rate", e.target.value)}
                            className="h-7 text-xs text-right font-mono border-slate-200 text-slate-800"
                            disabled={readOnly}
                          />
                        </td>
                        <td className="px-3 py-1.5 text-right font-mono font-bold text-slate-900 border-r border-slate-800">
                          ₹{Number(amtVal).toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                        </td>
                      </>
                    )}
                    {!readOnly && (
                      <td className="px-1 py-1 text-center">
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => handleRemoveItem(idx)}
                          disabled={items.length <= 1}
                          className="h-6 w-6 text-rose-500 hover:bg-rose-50 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5 text-red-600" />
                        </Button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Add Line Button */}
        {!readOnly && (
          <div className="pt-2 pb-1">
            <Button
              variant="outline"
              size="sm"
              onClick={handleAddItem}
              className="text-xs h-7 gap-1 border-dashed border-slate-400 hover:border-slate-800 cursor-pointer text-slate-700"
            >
              <Plus className="w-3 h-3" /> Add Item Line
            </Button>
          </div>
        )}

        {/* Summary / Calculations Rows (Only for commercial docs: PO, SO, WO, TI - removed from GRN) */}
        {docType !== "GRN" && (
          <>
            <div className="border border-slate-800 text-xs mt-2 divide-y divide-slate-800">
              <div className="flex justify-end divide-x divide-slate-800">
                <div className="px-4 py-1.5 font-bold text-slate-800 w-44 text-right">Sub Total</div>
                <div className="px-4 py-1.5 font-bold font-mono text-slate-900 w-36 text-right">
                  ₹ {calculations.subTotal.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                </div>
              </div>

              <div className="flex justify-end divide-x divide-slate-800 items-center">
                <div className="px-4 py-1.5 font-bold text-slate-800 w-44 text-right">CGST (9%)</div>
                <div className="px-4 py-1.5 font-mono text-slate-700 w-36 text-right">
                  ₹ {calculations.cgstTotal.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                </div>
              </div>

              <div className="flex justify-end divide-x divide-slate-800 items-center">
                <div className="px-4 py-1.5 font-bold text-slate-800 w-44 text-right">SGST (9%)</div>
                <div className="px-4 py-1.5 font-mono text-slate-700 w-36 text-right">
                  ₹ {calculations.sgstTotal.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                </div>
              </div>

              <div className="flex justify-end divide-x divide-slate-800 items-center">
                <div className="px-4 py-1 font-bold text-slate-800 w-44 text-right flex items-center justify-end gap-1.5">
                  <span>Round off</span>
                  <Input
                    type="number"
                    step="0.01"
                    value={doc.round_off || 0}
                    onChange={(e) => setDoc({ ...doc, round_off: parseFloat(e.target.value) || 0 })}
                    className="h-5 w-16 text-center text-[10px] font-mono border-slate-300"
                    disabled={readOnly}
                  />
                </div>
                <div className="px-4 py-1.5 font-mono text-slate-700 w-36 text-right">
                  {calculations.roundOff !== 0 ? calculations.roundOff.toFixed(2) : "0.00"}
                </div>
              </div>

              {/* Grand Total */}
              <div className="flex justify-end divide-x divide-slate-800 bg-[#f5f5af]/60">
                <div className="px-4 py-2 font-black text-slate-900 text-sm w-44 text-right uppercase">
                  Grand Total
                </div>
                <div className="px-4 py-2 font-black font-mono text-slate-900 text-sm w-36 text-right">
                  ₹ {calculations.grandTotal.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                </div>
              </div>
            </div>

            {/* Total in Words */}
            <div className="border border-slate-800 border-t-0 p-2.5 text-xs bg-slate-50 flex items-center gap-3">
              <span className="font-bold text-slate-800 whitespace-nowrap">Total (in words):</span>
              <span className="font-semibold text-slate-900 text-xs italic">
                {calculations.grandTotalWords}
              </span>
            </div>
          </>
        )}

        {/* 3 Signatory Boxes */}
        <div className="grid grid-cols-3 gap-4 pt-16 mt-6">
          <div className="border border-slate-800 h-20 rounded-xs flex flex-col justify-end p-2 text-center bg-slate-50/30">
            <div className="border-t border-dashed border-slate-400 pt-1 text-[11px] font-bold text-slate-800">
              Prepared By
            </div>
          </div>

          <div className="border border-slate-800 h-20 rounded-xs flex flex-col justify-end p-2 text-center bg-slate-50/30">
            <div className="border-t border-dashed border-slate-400 pt-1 text-[11px] font-bold text-slate-800">
              Supplier / Contractor Signatory
            </div>
          </div>

          <div className="border border-slate-800 h-20 rounded-xs flex flex-col justify-end p-2 text-center bg-slate-50/30">
            <div className="border-t border-dashed border-slate-400 pt-1 text-[11px] font-bold text-slate-800">
              Authorized Signatory
            </div>
          </div>
        </div>

        {/* Page Footer */}
        <div className="flex justify-between items-center text-[10px] text-slate-500 pt-6 mt-6 border-t border-slate-200">
          <span>Page : 1 / 1</span>
          <span>Printed on: {format(new Date(), "dd-MM-yy HH:mm")}</span>
        </div>

      </div>

      {/* Datalist for fast selection and auto-complete (Item Master) */}
      <datalist id="common-item-descriptions">
        {itemMasterItems.map((m) => (
          <option key={m.id} value={m.item_name}>
            {[m.item_category, m.item_uom].filter(Boolean).join(" · ")}
          </option>
        ))}
        <option value="TMT Rebar Fe500D 16mm" />
        <option value="TMT Rebar Fe500D 12mm" />
        <option value="TMT Rebar Fe500D 20mm" />
        <option value="TMT Rebar Fe500D 10mm" />
        <option value="TMT Rebar Fe500D 8mm" />
        <option value="TMT Rebar Fe500D 25mm" />
        <option value="OPC 53 Grade High Strength Cement" />
        <option value="PPC Cement (Portland Pozzolana)" />
        <option value="Crushed Stone Aggregates 20mm" />
        <option value="Crushed Stone Aggregates 10mm" />
        <option value="Manufactured Sand (M-Sand)" />
        <option value="Plastering Sand (P-Sand)" />
        <option value="Precast Concrete Wall Panel 150mm" />
        <option value="Precast Hollow Core Slab 200mm" />
        <option value="Precast Beam & Column Elements" />
        <option value="Precast Box Culvert / Drainage Trench" />
        <option value="Reinforcement Tying & Fabrication Labour" />
        <option value="Shuttering & Formwork Erection Labour" />
        <option value="Concrete Pouring & Curing Labour" />
        <option value="Admixture & Mould Release Oil" />
      </datalist>

      {/* Lightbox / Preview Dialog for Attached Supplier Bill (Supports Multiple Bills) */}
      <Dialog open={previewModalOpen} onOpenChange={setPreviewModalOpen}>
        <DialogContent className="max-w-4xl max-h-[92vh] bg-card border-border shadow-2xl flex flex-col p-4 sm:p-6">
          {(() => {
            const formAtts = getInvoiceAttachments(doc as TaxInvoice);
            const safeIdx = Math.min(Math.max(0, previewAttIndex), Math.max(0, formAtts.length - 1));
            const activeAtt = formAtts[safeIdx];
            const currentUrl = activeAtt?.url || doc.invoice_file_url;
            const currentName = activeAtt?.name || doc.invoice_file_name || "Document";
            const isPdf = currentUrl?.startsWith("data:application/pdf") || currentUrl?.toLowerCase().endsWith(".pdf") || currentUrl?.includes("application/pdf");
            const isValidUrl = currentUrl && !currentUrl.startsWith("local-attachment:") && !currentUrl.startsWith("cached-file:");

            const handleAddMoreBillsForm = async (e: React.ChangeEvent<HTMLInputElement>) => {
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

                const existingAtts = getInvoiceAttachments(doc as TaxInvoice);
                const mergedAtts = [...existingAtts, ...newAtts];
                const updated = {
                  ...doc,
                  invoice_file_url: mergedAtts[0].url,
                  invoice_file_name: mergedAtts[0].name,
                  invoice_file_size: mergedAtts[0].size,
                  invoice_file_type: mergedAtts[0].type,
                  attachments: mergedAtts
                };

                setDoc(updated);
                setPreviewAttIndex(mergedAtts.length - 1);
                if (docType === "TI") {
                  await saveTaxInvoice(updated);
                  toast.success(`Attached ${files.length} file(s) and saved.`);
                } else {
                  toast.success(`Attached ${files.length} file(s).`);
                }
              } catch {
                toast.error("Failed to add bill files");
              }
              e.target.value = "";
            };

            const handleRemoveBillForm = async () => {
              const existingAtts = getInvoiceAttachments(doc as TaxInvoice);
              if (existingAtts.length === 0) return;

              const filtered = existingAtts.filter((_, idx) => idx !== safeIdx);
              const updated = {
                ...doc,
                invoice_file_url: filtered[0]?.url || undefined,
                invoice_file_name: filtered[0]?.name || undefined,
                invoice_file_size: filtered[0]?.size || undefined,
                invoice_file_type: filtered[0]?.type || undefined,
                attachments: filtered
              };

              setDoc(updated);
              const nextIdx = Math.max(0, safeIdx - 1);
              setPreviewAttIndex(nextIdx);
              if (docType === "TI") {
                await saveTaxInvoice(updated);
                toast.success("Bill removed successfully");
              } else {
                toast.success("Bill removed.");
              }
            };

            return (
              <>
                <DialogHeader className="space-y-2">
                  <DialogTitle className="flex items-center justify-between text-base font-bold border-b border-border pb-2.5">
                    <div className="flex items-center gap-2 min-w-0">
                      <FileText className="h-4 w-4 text-blue-600 shrink-0" />
                      <div className="truncate">
                        <span>Attached Supplier Bill &bull; </span>
                        <strong className="text-foreground">{currentName}</strong>
                        {formAtts.length > 1 && (
                          <span className="ml-2 text-xs font-normal text-muted-foreground">
                            (Bill {safeIdx + 1} of {formAtts.length})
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

                      {!readOnly && (
                        <div>
                          <Label htmlFor="preview-bill-modal-add-form" className="cursor-pointer">
                            <div className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded text-xs font-semibold border border-primary/40 bg-primary/10 text-primary hover:bg-primary/20 transition-colors">
                              <Plus className="h-3.5 w-3.5" />
                              <span>Add Bill</span>
                            </div>
                          </Label>
                          <Input
                            id="preview-bill-modal-add-form"
                            type="file"
                            accept="image/*,application/pdf"
                            multiple
                            className="hidden"
                            onChange={handleAddMoreBillsForm}
                          />
                        </div>
                      )}

                      {!readOnly && formAtts.length > 0 && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={handleRemoveBillForm}
                          className="h-7 px-2 text-xs text-rose-600 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                          title="Remove this bill"
                        >
                          <Trash2 className="h-3.5 w-3.5 mr-1" /> Delete
                        </Button>
                      )}
                    </div>
                  </DialogTitle>

                  {/* Multi-bill carousel tabs if multiple bills exist */}
                  {formAtts.length > 1 && (
                    <div className="flex items-center justify-between gap-2 p-1.5 bg-muted/40 rounded-md border border-border">
                      <Button
                        variant="ghost"
                        size="icon"
                        disabled={safeIdx <= 0}
                        onClick={() => setPreviewAttIndex(safeIdx - 1)}
                        className="h-7 w-7 shrink-0 cursor-pointer"
                        title="Previous Bill"
                      >
                        <ChevronLeft className="h-4 w-4" />
                      </Button>

                      <div className="flex items-center gap-1.5 overflow-x-auto py-0.5 flex-1 justify-center">
                        {formAtts.map((att, idx) => {
                          const isActive = idx === safeIdx;
                          return (
                            <button
                              key={att.id || idx}
                              type="button"
                              onClick={() => setPreviewAttIndex(idx)}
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
                        disabled={safeIdx >= formAtts.length - 1}
                        onClick={() => setPreviewAttIndex(safeIdx + 1)}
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
                          Please upload the supplier bill using the &quot;Upload Bill&quot; button in the attachment bar.
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              </>
            );
          })()}
        </DialogContent>
      </Dialog>

    </div>
  );
}

export default PurchaseDocumentForm;
