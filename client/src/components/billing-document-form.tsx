import React, { useState, useEffect, useMemo } from "react";
import { format, parse, isValid } from "date-fns";
import { toast } from "sonner";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { getCompanyLogoDataUrl, getCompanyLogoUrl, getCompanyDisplayName } from "@/lib/company-settings";
import {
  Save, Download, Plus, Trash2, ArrowLeft, Printer,
  FileText, Building2, CheckCircle2, RefreshCw, Calculator,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import {
  type NmrLabourBill,
  type NmrLabourBillItem,
  numberToWordsINR,
  saveNmrLabourBill,
} from "@/lib/nmr-billing";
import { cn } from "@/lib/utils";

interface BillingDocumentFormProps {
  bill: NmrLabourBill;
  onSave?: (savedBill: NmrLabourBill) => void;
  onBack?: () => void;
  title?: string;
  readOnly?: boolean;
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

export function cleanBillDescription(desc?: string): string {
  if (!desc) return "";
  // If it has " - Mould", " - Steel", or " - Concrete", keep element id and work category, strip out definitions like (Rebar Tying & Cage Prep)
  const match = desc.match(/^(.*?\b(?:Mould|Steel|Concrete|Non-Standard))/i);
  if (match) return match[1].trim();
  // Otherwise remove anything from the first '(' to the end
  const parenIdx = desc.indexOf("(");
  if (parenIdx !== -1) return desc.substring(0, parenIdx).trim();
  return desc.trim();
}

export function formatCleanQty(qty: number | string): string {
  const num = typeof qty === "string" ? parseFloat(qty) : qty;
  if (num === undefined || num === null || isNaN(num)) return "0";
  const rounded = Math.round(num * 100) / 100;
  return rounded.toLocaleString("en-US", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
    useGrouping: false,
  });
}

function sanitizeBillItems(items: NmrLabourBillItem[]): NmrLabourBillItem[] {
  return (items || []).map((it) => {
    const q = Math.round((Number(it.qty) || 0) * 100) / 100;
    const r = Math.round((Number(it.rate) || 0) * 100) / 100;
    const a = Math.round((Number(it.amount) || (q * r)) * 100) / 100;
    return {
      ...it,
      description: cleanBillDescription(it.description),
      qty: q,
      rate: r,
      amount: a,
    };
  });
}

export function computeBillCalculations(bill: NmrLabourBill) {
  const items = sanitizeBillItems(bill.items);
  const subTotal = items.reduce((acc, item) => acc + (Number(item.amount) || 0), 0);
  const total = subTotal;
  const tdsAmount = Math.round((subTotal * (bill.tds_pct || 1)) / 100);
  const retentionPct = Number(bill.retention_pct) || 0;
  const retentionAmount = Math.round((subTotal * retentionPct) / 100);
  const totalOtherDeductions = (bill.other_deductions || []).reduce(
    (acc, d) => acc + (Number(d.total_amount) || 0),
    0
  );
  const roundOff = Number(bill.round_off) || 0;
  const rawGrandTotal = subTotal - tdsAmount - retentionAmount - totalOtherDeductions + roundOff;
  const grandTotal = Math.max(0, Math.round(rawGrandTotal));
  const grandTotalWords = numberToWordsINR(grandTotal);
  return {
    subTotal,
    total,
    tdsAmount,
    retentionAmount,
    totalOtherDeductions,
    roundOff,
    grandTotal,
    grandTotalWords,
  };
}

export async function buildLabourBillPdfDoc(
  rawBill: NmrLabourBill,
  title = "LABOUR BILL - NMR"
): Promise<jsPDF> {
  const bill: NmrLabourBill = {
    ...rawBill,
    items: sanitizeBillItems(rawBill.items),
  };
  const calculations = computeBillCalculations(bill);
  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;
  let currentY = 14;

  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.4);
  doc.rect(7, 7, pageWidth - 14, pageHeight - 14);

  try {
    const logoSrc = getCompanyLogoDataUrl() || getCompanyLogoUrl();
    if (logoSrc) {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.src = logoSrc;
      await new Promise((resolve) => {
        img.onload = resolve;
        img.onerror = resolve;
      });
      if (img.complete && img.naturalWidth > 0) {
        doc.addImage(img, "PNG", margin, currentY - 2, 40, 15);
      }
    } else if (getCompanyDisplayName()) {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(14);
      doc.setTextColor(15, 42, 90);
      doc.text(getCompanyDisplayName(), margin, currentY + 6);
    }
  } catch {
    if (getCompanyDisplayName()) {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(14);
      doc.setTextColor(15, 42, 90);
      doc.text(getCompanyDisplayName(), margin, currentY + 6);
    }
  }

  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.setTextColor(15, 42, 90);
  doc.text(title, pageWidth - margin, currentY + 8, { align: "right" });

  currentY += 15;
  doc.setDrawColor(20, 35, 60);
  doc.setLineWidth(0.5);
  doc.line(margin, currentY, pageWidth - margin, currentY);
  currentY += 3;

  const boxTop = currentY;
  const boxWidth = contentWidth;
  const colWidth = boxWidth / 2;
  const headerRowHeight = 5.5;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(0, 0, 0);
  doc.text("To", margin + 2, currentY + 4);
  doc.text("From", margin + colWidth + 2, currentY + 4);
  currentY += headerRowHeight;

  const toLines = [
    bill.company_name || getCompanyDisplayName(),
    ...(bill.company_address
      ? bill.company_address.split("\n").map((s) => s.trim()).filter(Boolean)
      : ["No 114, Shop No 5", "TS Krishna Nagar, Mugappair East,", "Chennai - 600037", "Tamil Nadu"]),
  ];
  const fromLines = [
    bill.subcontractor_name || "Subcontractor",
    ...(bill.subcontractor_so ? [bill.subcontractor_so] : []),
    ...(bill.subcontractor_address
      ? bill.subcontractor_address.split("\n").map((s) => s.trim()).filter(Boolean)
      : ["No.3/34, Samandhi Poo Street, Pondur,", "Kancheepuram 600037", "Tamil Nadu"]),
  ];

  const maxLines = Math.max(toLines.length, fromLines.length, 4);
  const lineHeight = 3.8;
  const addressBlockHeight = maxLines * lineHeight + 2;

  for (let i = 0; i < toLines.length; i++) {
    doc.setFont("helvetica", i === 0 ? "bold" : "normal");
    doc.setFontSize(i === 0 ? 8.5 : 8);
    doc.text(toLines[i], margin + 2, currentY + 3 + i * lineHeight);
  }
  for (let i = 0; i < fromLines.length; i++) {
    doc.setFont("helvetica", i === 0 ? "bold" : "normal");
    doc.setFontSize(i === 0 ? 8.5 : 8);
    doc.text(fromLines[i], margin + colWidth + 2, currentY + 3 + i * lineHeight);
  }
  currentY += addressBlockHeight;

  const firstDividerWidth = 18;
  const secondDividerOffset = 26;
  const billNoSectionWidth = 54;
  const billDateLabelWidth = 16;

  const gstinPanHeight = 6.0;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.text("GSTIN", margin + 2, currentY + 4.2);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.text(bill.company_gstin || "33AATFV6546M1ZB", margin + firstDividerWidth + 2, currentY + 4.2);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.text("Pan Number", margin + colWidth + 2, currentY + 4.2);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.text(bill.subcontractor_pan || "AOFPV8386K", margin + colWidth + secondDividerOffset + 2, currentY + 4.2);
  currentY += gstinPanHeight;

  const metaRowHeight = 6.0;
  const formattedBillDate = formatDateDMY(bill.bill_date);
  const formattedPeriodStart = formatDateDMY(bill.billing_period_start);
  const formattedPeriodEnd = formatDateDMY(bill.billing_period_end);
  const periodRangeText =
    formattedPeriodStart && formattedPeriodEnd
      ? `${formattedPeriodStart} to ${formattedPeriodEnd}`
      : bill.billing_period_start || "";

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.text("Bill No", margin + 2, currentY + 4.2);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.text(bill.bill_no, margin + firstDividerWidth + 2, currentY + 4.2);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.text("Bill Date", margin + billNoSectionWidth + 2, currentY + 4.2);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.text(formattedBillDate, margin + billNoSectionWidth + billDateLabelWidth + 2, currentY + 4.2);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.text("Billing Period", margin + colWidth + 2, currentY + 4.2);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.text(periodRangeText, margin + colWidth + secondDividerOffset + 2, currentY + 4.2);
  currentY += metaRowHeight;

  const boxTotalHeight = currentY - boxTop;
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.35);
  doc.rect(margin, boxTop, boxWidth, boxTotalHeight);
  doc.line(margin, boxTop + headerRowHeight, margin + boxWidth, boxTop + headerRowHeight);
  doc.line(margin + colWidth, boxTop, margin + colWidth, boxTop + headerRowHeight + addressBlockHeight);
  doc.line(margin, currentY - metaRowHeight - gstinPanHeight, margin + boxWidth, currentY - metaRowHeight - gstinPanHeight);
  doc.line(margin + colWidth, currentY - metaRowHeight - gstinPanHeight, margin + colWidth, currentY - metaRowHeight);
  doc.line(margin + firstDividerWidth, currentY - metaRowHeight - gstinPanHeight, margin + firstDividerWidth, currentY - metaRowHeight);
  doc.line(margin + colWidth + secondDividerOffset, currentY - metaRowHeight - gstinPanHeight, margin + colWidth + secondDividerOffset, currentY - metaRowHeight);
  doc.line(margin, currentY - metaRowHeight, margin + boxWidth, currentY - metaRowHeight);
  doc.line(margin + firstDividerWidth, currentY - metaRowHeight, margin + firstDividerWidth, currentY);
  doc.line(margin + billNoSectionWidth, currentY - metaRowHeight, margin + billNoSectionWidth, currentY);
  doc.line(margin + billNoSectionWidth + billDateLabelWidth, currentY - metaRowHeight, margin + billNoSectionWidth + billDateLabelWidth, currentY);
  doc.line(margin + colWidth, currentY - metaRowHeight, margin + colWidth, currentY);
  doc.line(margin + colWidth + secondDividerOffset, currentY - metaRowHeight, margin + colWidth + secondDividerOffset, currentY);
  currentY += 1;

  const deptBannerHeight = 6.0;
  doc.setFillColor(245, 245, 175);
  doc.rect(margin, currentY, boxWidth, deptBannerHeight, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(0, 0, 0);
  doc.text(bill.department || "Maintenance", margin + 3, currentY + 4.2);
  currentY += deptBannerHeight;

  const tableBody = bill.items.map((item) => [
    item.s_no.toString(),
    cleanBillDescription(item.description),
    item.uom,
    formatCleanQty(item.qty),
    item.rate.toLocaleString("en-IN"),
    item.amount.toLocaleString("en-IN"),
  ]);

  autoTable(doc, {
    startY: currentY,
    head: [["SNo", "Description", "UOM", "Qty", "Rate", "Amount"]],
    body: tableBody,
    margin: { left: margin, right: margin },
    styles: {
      font: "helvetica",
      fontSize: 8.5,
      lineColor: [0, 0, 0],
      lineWidth: 0.3,
      textColor: [0, 0, 0],
      cellPadding: 1.8,
    },
    headStyles: {
      fillColor: [180, 220, 245],
      textColor: [0, 0, 0],
      fontStyle: "bold",
      halign: "left",
    },
    columnStyles: {
      0: { cellWidth: 10, halign: "center" },
      1: { cellWidth: "auto", halign: "left" },
      2: { cellWidth: 16, halign: "center" },
      3: { cellWidth: 26, halign: "right" },
      4: { cellWidth: 22, halign: "right" },
      5: { cellWidth: 28, halign: "right" },
    },
    theme: "grid",
  });

  currentY = (doc as any).lastAutoTable.finalY;

  const otherDeductionPdfRows = (bill.other_deductions || []).map((d) => [
    `Less: ${d.reason || "Other Deduction"}`,
    `-${Number(d.total_amount || 0).toLocaleString("en-IN")}`,
  ]);

  const summaryRows = [
    ["Sub Total", calculations.subTotal.toLocaleString("en-IN")],
    [`TDS ${bill.tds_pct || 1} %`, `-${calculations.tdsAmount.toLocaleString("en-IN")}`],
    ...(calculations.retentionAmount > 0
      ? [[`Retention ${bill.retention_pct || 0} %`, `-${calculations.retentionAmount.toLocaleString("en-IN")}`]]
      : []),
    ...otherDeductionPdfRows,
    ...(bill.other_deductions && bill.other_deductions.length > 1
      ? [["Total Other Deductions", `-${calculations.totalOtherDeductions.toLocaleString("en-IN")}`]]
      : []),
    [
      "Round off",
      calculations.roundOff !== 0
        ? calculations.roundOff > 0
          ? `+${calculations.roundOff}`
          : `${calculations.roundOff}`
        : "0.00",
    ],
    ["Grand Total / Net Payable", calculations.grandTotal.toLocaleString("en-IN")],
  ];

  autoTable(doc, {
    startY: currentY,
    body: summaryRows,
    margin: { left: margin, right: margin },
    styles: {
      font: "helvetica",
      fontSize: 8.5,
      lineColor: [0, 0, 0],
      lineWidth: 0.3,
      textColor: [0, 0, 0],
      cellPadding: 1.6,
    },
    columnStyles: {
      0: { cellWidth: contentWidth - 24, halign: "right", fontStyle: "bold" },
      1: { cellWidth: 24, halign: "right", fontStyle: "bold" },
    },
    theme: "grid",
  });

  currentY = (doc as any).lastAutoTable.finalY;

  const wordsBoxHeight = 7.5;
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.35);
  doc.rect(margin, currentY, boxWidth, wordsBoxHeight);
  doc.line(margin + 30, currentY, margin + 30, currentY + wordsBoxHeight);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.text("Total (in words)", margin + 2, currentY + 4.8);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.text(calculations.grandTotalWords, margin + 32, currentY + 4.8);
  currentY += wordsBoxHeight + 20;

  const sigBoxWidth = (boxWidth - 8) / 3;
  const sigBoxHeight = 18;
  doc.rect(margin, currentY, sigBoxWidth, sigBoxHeight);
  doc.rect(margin + sigBoxWidth + 4, currentY, sigBoxWidth, sigBoxHeight);
  doc.rect(margin + (sigBoxWidth + 4) * 2, currentY, sigBoxWidth, sigBoxHeight);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.text("In Charge Signatory", margin + sigBoxWidth / 2, currentY + sigBoxHeight - 2.5, { align: "center" });
  doc.text("Sub-Contractor Signatory", margin + sigBoxWidth + 4 + sigBoxWidth / 2, currentY + sigBoxHeight - 2.5, { align: "center" });
  doc.text("Authorized Signatory", margin + (sigBoxWidth + 4) * 2 + sigBoxWidth / 2, currentY + sigBoxHeight - 2.5, { align: "center" });
  currentY += sigBoxHeight + 6;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(80, 80, 80);
  doc.text("Page : 1 / 1", pageWidth / 2, currentY, { align: "center" });
  doc.text(`Printed on: ${format(new Date(), "dd-MM-yy HH:mm")}`, pageWidth - margin, currentY, { align: "right" });

  return doc;
}

export function BillingDocumentForm({
  bill: initialBill,
  onSave,
  onBack,
  title = "LABOUR BILL - NMR",
  readOnly = false,
}: BillingDocumentFormProps) {
  const [bill, setBill] = useState<NmrLabourBill>(() => ({
    ...initialBill,
    items: sanitizeBillItems(initialBill.items)
  }));
  const [isSaving, setIsSaving] = useState(false);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);

  useEffect(() => {
    setBill({
      ...initialBill,
      items: sanitizeBillItems(initialBill.items)
    });
  }, [initialBill]);

  // Recalculate Totals whenever items, TDS, Retention, or Round off change
  const calculations = useMemo(() => {
    const subTotal = bill.items.reduce((acc, item) => acc + (Number(item.amount) || 0), 0);
    const total = subTotal;
    
    // TDS 1%
    const tdsAmount = Math.round((subTotal * (bill.tds_pct || 1)) / 100);
    
    // Retention %
    const retentionPct = Number(bill.retention_pct) || 0;
    const retentionAmount = Math.round((subTotal * retentionPct) / 100);

    // Other Deductions
    const totalOtherDeductions = (bill.other_deductions || []).reduce(
      (acc, d) => acc + (Number(d.total_amount) || 0),
      0
    );

    // Round Off
    const roundOff = Number(bill.round_off) || 0;

    // Grand Total
    const rawGrandTotal = subTotal - tdsAmount - retentionAmount - totalOtherDeductions + roundOff;
    const grandTotal = Math.max(0, Math.round(rawGrandTotal));
    const grandTotalWords = numberToWordsINR(grandTotal);

    return {
      subTotal,
      total,
      tdsAmount,
      retentionAmount,
      totalOtherDeductions,
      roundOff,
      grandTotal,
      grandTotalWords,
    };
  }, [bill.items, bill.tds_pct, bill.retention_pct, bill.round_off, bill.other_deductions]);

  // Keep bill state synchronized with calculations
  const currentBillState: NmrLabourBill = useMemo(() => ({
    ...bill,
    sub_total: calculations.subTotal,
    total: calculations.total,
    tds_amount: calculations.tdsAmount,
    retention_amount: calculations.retentionAmount,
    grand_total: calculations.grandTotal,
    grand_total_words: calculations.grandTotalWords,
  }), [bill, calculations]);

  // Dynamic column widths to ensure large 5-6 digit values (e.g. 1854624) or floating point values never clip
  const dynamicQtyWidth = useMemo(() => {
    let maxLen = 4;
    for (const it of bill.items) {
      const len = formatCleanQty(it.qty).length;
      if (len > maxLen) maxLen = len;
    }
    return Math.max(115, maxLen * 11 + 35);
  }, [bill.items]);

  const dynamicRateWidth = useMemo(() => {
    let maxLen = 4;
    for (const it of bill.items) {
      const len = String(it.rate || "").length;
      if (len > maxLen) maxLen = len;
    }
    return Math.max(105, maxLen * 11 + 35);
  }, [bill.items]);

  const dynamicAmountWidth = useMemo(() => {
    let maxLen = 5;
    for (const it of bill.items) {
      const len = (it.amount || 0).toLocaleString("en-IN").length;
      if (len > maxLen) maxLen = len;
    }
    return Math.max(125, maxLen * 10 + 35);
  }, [bill.items]);

  // Handle Item Changes
  const handleItemChange = (index: number, field: keyof NmrLabourBillItem, value: any) => {
    const newItems = [...bill.items];
    const item = { ...newItems[index], [field]: value };
    
    if (field === "qty" || field === "rate") {
      const q = field === "qty" ? Math.round((parseFloat(value) || 0) * 100) / 100 : Number(item.qty) || 0;
      const r = field === "rate" ? parseFloat(value) || 0 : Number(item.rate) || 0;
      item.qty = field === "qty" ? q : item.qty;
      item.amount = Math.round(q * r * 100) / 100;
    }
    
    newItems[index] = item;
    setBill((prev) => ({ ...prev, items: newItems }));
  };

  const handleAddItem = () => {
    const nextSNo = bill.items.length + 1;
    const newItem: NmrLabourBillItem = {
      id: `item_${Date.now()}_${nextSNo}`,
      s_no: nextSNo,
      description: `${bill.subcontractor_name || "Worker"} - Welder - 1000`,
      uom: "Hrs",
      qty: 8.0,
      rate: 125,
      amount: 1000,
      designation: "Welder",
      per_day_salary: 1000,
      per_hour_salary: 125,
      labor_type: "Welder - 1000",
    };
    setBill((prev) => ({ ...prev, items: [...prev.items, newItem] }));
  };

  const handleRemoveItem = (index: number) => {
    const newItems = bill.items.filter((_, i) => i !== index).map((item, idx) => ({
      ...item,
      s_no: idx + 1,
    }));
    setBill((prev) => ({ ...prev, items: newItems }));
  };

  const handleSave = async () => {
    setIsSaving(true);
    try {
      const saved = await saveNmrLabourBill(currentBillState);
      toast.success(`Labour Bill ${saved.bill_no} saved successfully!`);
      if (onSave) onSave(saved);
    } catch (err: any) {
      toast.error(err.message || "Failed to save labour bill");
    } finally {
      setIsSaving(false);
    }
  };

  const handleDownloadPdf = async () => {
    setIsGeneratingPdf(true);
    try {
      const doc = await buildLabourBillPdfDoc(bill, title);
      const filename = `Labour_Bill_${bill.bill_no.replace(/[^a-zA-Z0-9]/g, "_")}.pdf`;
      doc.save(filename);
      toast.success("Labour bill PDF exported successfully");
    } catch (err: any) {
      toast.error(err.message || "Failed to generate PDF");
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-12">
      {/* Top Action Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-card border border-border p-4 rounded-xl shadow-xs">
        <div className="flex items-center gap-3">
          {onBack && (
            <Button
              variant="outline"
              size="sm"
              onClick={onBack}
              className="h-9 px-3 gap-1.5 cursor-pointer text-xs"
            >
              <ArrowLeft className="w-4 h-4" /> Back to Bills
            </Button>
          )}
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-bold tracking-tight text-foreground">
                {bill.bill_no}
              </h2>
              <Badge variant="outline" className="bg-primary/5 text-primary border-primary/20 text-xs font-semibold">
                {bill.department} NMR
              </Badge>
              <Badge variant="secondary" className="text-xs">
                {bill.status}
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground">
              Billing Period: <span className="font-semibold text-foreground">{formatDateDMY(bill.billing_period_start)} to {formatDateDMY(bill.billing_period_end)}</span>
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
              <FileText className="w-3.5 h-3.5 text-red-600 dark:text-red-400" />
            )}
            Download PDF
          </Button>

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

      {/* ── Document Container (Exact Layout Reproduction) ──────────────────── */}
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
            <h1 className="text-2xl sm:text-3xl font-black display font-display text-[#0f2a5a] tracking-tight uppercase">
              {title}
            </h1>
          </div>
        </div>

        {/* Two-Column Info Box (To & From) */}
        <div className="border border-slate-800 rounded-sm overflow-hidden mb-3 text-xs">
          {/* Top Header Labels */}
          <div className="grid grid-cols-2 bg-slate-100 border-b border-slate-800 font-bold px-3 py-1 text-slate-800">
            <div>To</div>
            <div className="border-l border-slate-800 pl-3">From</div>
          </div>

          {/* Body Content */}
          <div className="grid grid-cols-2 p-3 gap-4">
            {/* Left: To (Company) */}
            <div className="space-y-1">
              <Input
                value={bill.company_name}
                onChange={(e) => setBill({ ...bill, company_name: e.target.value })}
                className="font-bold text-xs h-7 border-slate-200 text-slate-900"
                placeholder="Company Name"
                disabled={readOnly}
              />
              <textarea
                value={bill.company_address}
                onChange={(e) => setBill({ ...bill, company_address: e.target.value })}
                rows={3}
                className="w-full text-[11px] p-1.5 rounded border border-slate-200 resize-none text-slate-700 bg-transparent leading-relaxed"
                placeholder="Company Address"
                disabled={readOnly}
              />
            </div>

            {/* Right: From (Subcontractor) */}
            <div className="space-y-1 border-l border-slate-800 pl-3">
              <Input
                value={bill.subcontractor_name}
                onChange={(e) => setBill({ ...bill, subcontractor_name: e.target.value })}
                className="font-bold text-xs h-7 border-slate-200 text-slate-900"
                placeholder="Subcontractor Name"
                disabled={readOnly}
              />
              <Input
                value={bill.subcontractor_so}
                onChange={(e) => setBill({ ...bill, subcontractor_so: e.target.value })}
                className="text-[11px] h-6 border-slate-200 text-slate-700"
                placeholder="S/O Name"
                disabled={readOnly}
              />
              <textarea
                value={bill.subcontractor_address}
                onChange={(e) => setBill({ ...bill, subcontractor_address: e.target.value })}
                rows={2}
                className="w-full text-[11px] p-1.5 rounded border border-slate-200 resize-none text-slate-700 bg-transparent leading-relaxed"
                placeholder="Subcontractor Address"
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
                  value={bill.company_gstin}
                  onChange={(e) => setBill({ ...bill, company_gstin: e.target.value })}
                  className="h-6 text-[11px] font-mono border-slate-200"
                  disabled={readOnly}
                />
              </div>
            </div>
            <div className="flex items-center">
              <span className="font-bold text-slate-800 px-2.5 py-1.5 w-28 border-r border-slate-800 shrink-0">Pan Number</span>
              <div className="p-1 flex-1">
                <Input
                  value={bill.subcontractor_pan}
                  onChange={(e) => setBill({ ...bill, subcontractor_pan: e.target.value })}
                  className="h-6 text-[11px] font-mono border-slate-200"
                  disabled={readOnly}
                />
              </div>
            </div>
          </div>

          {/* Meta Row: Bill No, Date, Period */}
          <div className="grid grid-cols-2 border-t border-slate-800 bg-slate-50 text-[11px] divide-x divide-slate-800">
            {/* Left Half: Bill No & Bill Date */}
            <div className="flex items-center divide-x divide-slate-800">
              <div className="flex items-center flex-1 min-w-0">
                <span className="font-bold text-slate-800 px-2 py-1.5 w-20 border-r border-slate-800 shrink-0">Bill No</span>
                <div className="p-1 flex-1 min-w-0">
                  <Input
                    value={bill.bill_no}
                    onChange={(e) => setBill({ ...bill, bill_no: e.target.value })}
                    className="h-6 text-[11px] font-mono font-bold text-primary border-slate-200"
                    disabled={readOnly}
                  />
                </div>
              </div>
              <div className="flex items-center w-36 shrink-0">
                <span className="font-bold text-slate-800 px-2 py-1.5 border-r border-slate-800 shrink-0">Bill Date</span>
                <div className="p-1 flex-1 min-w-0">
                  <Input
                    type="date"
                    value={bill.bill_date}
                    onChange={(e) => setBill({ ...bill, bill_date: e.target.value })}
                    className="h-6 text-[11px] font-mono border-slate-200"
                    disabled={readOnly}
                  />
                </div>
              </div>
            </div>

            {/* Right Half: Billing Period */}
            <div className="flex items-center min-w-0">
              <span className="font-bold text-slate-800 px-2.5 py-1.5 w-28 border-r border-slate-800 shrink-0">Billing Period</span>
              <div className="p-1 flex items-center gap-1.5 flex-1 min-w-0">
                <Input
                  type="date"
                  value={bill.billing_period_start || ""}
                  onChange={(e) => setBill({ ...bill, billing_period_start: e.target.value })}
                  className="h-6 text-[11px] font-mono border-slate-200"
                  disabled={readOnly}
                />
                <span className="text-[10px] text-slate-500 font-bold shrink-0">to</span>
                <Input
                  type="date"
                  value={bill.billing_period_end || ""}
                  onChange={(e) => setBill({ ...bill, billing_period_end: e.target.value })}
                  className="h-6 text-[11px] font-mono border-slate-200"
                  disabled={readOnly}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Department Banner (Light Yellow / Olive) */}
        <div className="bg-[#f5f5af] border border-slate-800 font-bold text-xs text-slate-900 px-3 py-1.5 mb-0.5 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span>Department:</span>
            <Input
              value={bill.department}
              onChange={(e) => setBill({ ...bill, department: e.target.value })}
              className="h-6 font-bold text-xs bg-transparent border-slate-400 w-48 text-slate-900"
              disabled={readOnly}
            />
          </div>
          <div className="flex items-center gap-2 text-xs font-normal">
            <span className="font-bold">Work Order:</span>
            <Input
              value={bill.work_order_no}
              onChange={(e) => setBill({ ...bill, work_order_no: e.target.value })}
              className="h-6 text-xs bg-transparent border-slate-400 w-36 font-mono text-slate-900"
              placeholder="e.g. WO/2026/042"
              disabled={readOnly}
            />
          </div>
        </div>

        {/* Line Items Table */}
        <div className="border border-slate-800 overflow-x-auto">
          <table className="w-full text-xs text-left min-w-[750px]">
            <thead className="bg-[#b4dcf5] text-slate-900 font-bold border-b border-slate-800 select-none">
              <tr>
                <th className="px-2 py-2 w-12 text-center border-r border-slate-800 shrink-0">SNo</th>
                <th className="px-3 py-2 border-r border-slate-800 min-w-[200px]">Description</th>
                <th className="px-2 py-2 w-20 min-w-[75px] text-center border-r border-slate-800 shrink-0">UOM</th>
                <th 
                  className="px-2 py-2 text-right border-r border-slate-800 shrink-0"
                  style={{ width: `${dynamicQtyWidth}px`, minWidth: `${dynamicQtyWidth}px` }}
                >
                  Qty
                </th>
                <th 
                  className="px-2 py-2 text-right border-r border-slate-800 shrink-0"
                  style={{ width: `${dynamicRateWidth}px`, minWidth: `${dynamicRateWidth}px` }}
                >
                  Rate
                </th>
                <th 
                  className="px-3 py-2 text-right border-r border-slate-800 shrink-0 whitespace-nowrap"
                  style={{ width: `${dynamicAmountWidth}px`, minWidth: `${dynamicAmountWidth}px` }}
                >
                  Amount
                </th>
                {!readOnly && <th className="px-2 py-2 w-10 text-center shrink-0"></th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {bill.items.map((item, idx) => (
                <tr key={item.id || idx} className="hover:bg-slate-50 transition-colors">
                  <td className="px-2 py-1.5 text-center font-mono border-r border-slate-800 shrink-0">
                    {item.s_no}
                  </td>
                  <td className="px-2 py-1 border-r border-slate-800">
                    <Input
                      value={cleanBillDescription(item.description)}
                      onChange={(e) => handleItemChange(idx, "description", e.target.value)}
                      className="h-7 text-xs border-slate-200 text-slate-800 w-full"
                      disabled={readOnly}
                    />
                  </td>
                  <td className="px-1.5 py-1 text-center border-r border-slate-800 w-20 min-w-[75px] shrink-0">
                    <Input
                      value={item.uom}
                      onChange={(e) => handleItemChange(idx, "uom", e.target.value)}
                      className="h-7 text-xs text-center border-slate-200 text-slate-800 px-1 w-full"
                      disabled={readOnly}
                    />
                  </td>
                  <td 
                    className="px-1.5 py-1 text-right border-r border-slate-800 shrink-0"
                    style={{ width: `${dynamicQtyWidth}px`, minWidth: `${dynamicQtyWidth}px` }}
                  >
                    <Input
                      type="number"
                      step="any"
                      value={item.qty === 0 ? "0" : formatCleanQty(item.qty)}
                      onChange={(e) => handleItemChange(idx, "qty", e.target.value)}
                      className="h-7 text-xs text-right font-mono tabular-nums border-slate-200 text-slate-800 px-2 w-full [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                      disabled={readOnly}
                    />
                  </td>
                  <td 
                    className="px-1.5 py-1 text-right border-r border-slate-800 shrink-0"
                    style={{ width: `${dynamicRateWidth}px`, minWidth: `${dynamicRateWidth}px` }}
                  >
                    <Input
                      type="number"
                      step="1"
                      value={item.rate}
                      onChange={(e) => handleItemChange(idx, "rate", e.target.value)}
                      className="h-7 text-xs text-right font-mono tabular-nums border-slate-200 text-slate-800 px-2 w-full [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                      disabled={readOnly}
                    />
                  </td>
                  <td 
                    className="px-3 py-1.5 text-right font-mono font-bold text-slate-900 border-r border-slate-800 whitespace-nowrap tabular-nums shrink-0"
                    style={{ width: `${dynamicAmountWidth}px`, minWidth: `${dynamicAmountWidth}px` }}
                  >
                    {item.amount.toLocaleString("en-IN")}
                  </td>
                  {!readOnly && (
                    <td className="px-1 py-1 text-center">
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => handleRemoveItem(idx)}
                        disabled={bill.items.length <= 1}
                        className="h-6 w-6 text-rose-500 hover:bg-rose-50 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5 text-red-600 dark:text-red-400" />
                      </Button>
                    </td>
                  )}
                </tr>
              ))}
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

        {/* Summary / Calculations Rows */}
        <div className="border border-slate-800 text-xs mt-2 divide-y divide-slate-800">
          {/* Sub Total */}
          <div className="flex justify-end divide-x divide-slate-800">
            <div className="px-4 py-1.5 font-bold text-slate-800 w-44 text-right">Sub Total</div>
            <div className="px-4 py-1.5 font-bold font-mono tabular-nums text-slate-900 w-32 text-right">
              {calculations.subTotal.toLocaleString("en-IN")}
            </div>
          </div>

          {/* TDS 1% */}
          <div className="flex justify-end divide-x divide-slate-800 items-center">
            <div className="px-4 py-1 font-bold text-slate-800 w-44 text-right flex items-center justify-end gap-1.5">
              <span>TDS</span>
              <Input
                type="number"
                value={bill.tds_pct}
                onChange={(e) => setBill({ ...bill, tds_pct: parseFloat(e.target.value) || 0 })}
                className="h-5 w-12 text-center text-[10px] font-mono tabular-nums border-slate-300"
                disabled={readOnly}
              />
              <span>%</span>
            </div>
            <div className="px-4 py-1.5 font-mono tabular-nums text-rose-600 font-semibold w-32 text-right">
              -{calculations.tdsAmount.toLocaleString("en-IN")}
            </div>
          </div>

          {/* Retention % */}
          <div className="flex justify-end divide-x divide-slate-800 items-center">
            <div className="px-4 py-1 font-bold text-slate-800 w-44 text-right flex items-center justify-end gap-1.5">
              <span>Retention</span>
              <Input
                type="number"
                step="1"
                min="0"
                max="100"
                value={bill.retention_pct}
                onChange={(e) => setBill({ ...bill, retention_pct: parseFloat(e.target.value) || 0 })}
                className="h-5 w-12 text-center text-[10px] font-mono tabular-nums border-slate-300"
                placeholder="0"
                disabled={readOnly}
              />
              <span>%</span>
            </div>
            <div className="px-4 py-1.5 font-mono tabular-nums text-rose-600 font-semibold w-32 text-right">
              {calculations.retentionAmount > 0 ? `-${calculations.retentionAmount.toLocaleString("en-IN")}` : "—"}
            </div>
          </div>

          {/* Other Deductions Breakdown */}
          {(bill.other_deductions || []).map((d, dIdx) => (
            <div key={d.id || dIdx} className="flex justify-end divide-x divide-slate-800 items-center bg-slate-50/50">
              <div className="px-4 py-1 font-bold text-slate-800 w-44 text-right flex items-center justify-end gap-1.5 text-[11px]">
                <span className="truncate max-w-[160px] text-slate-700" title={d.reason}>
                  Less: {d.reason || `Deduction #${dIdx + 1}`}
                </span>
              </div>
              <div className="px-4 py-1.5 font-mono tabular-nums text-rose-600 font-semibold w-32 text-right">
                -{Number(d.total_amount || 0).toLocaleString("en-IN")}
              </div>
            </div>
          ))}

          {bill.other_deductions && bill.other_deductions.length > 1 && (
            <div className="flex justify-end divide-x divide-slate-800 items-center bg-slate-100/70 font-semibold">
              <div className="px-4 py-1 font-bold text-slate-900 w-44 text-right text-[11px]">
                Total Other Deductions
              </div>
              <div className="px-4 py-1.5 font-mono tabular-nums text-rose-700 font-bold w-32 text-right">
                -{calculations.totalOtherDeductions.toLocaleString("en-IN")}
              </div>
            </div>
          )}

          {/* Round off */}
          <div className="flex justify-end divide-x divide-slate-800 items-center">
            <div className="px-4 py-1 font-bold text-slate-800 w-44 text-right flex items-center justify-end gap-1.5">
              <span>Round off</span>
              <Input
                type="number"
                step="0.01"
                value={bill.round_off}
                onChange={(e) => setBill({ ...bill, round_off: parseFloat(e.target.value) || 0 })}
                className="h-5 w-16 text-center text-[10px] font-mono tabular-nums border-slate-300"
                disabled={readOnly}
              />
            </div>
            <div className="px-4 py-1.5 font-mono tabular-nums text-slate-700 w-32 text-right">
              {calculations.roundOff !== 0 ? calculations.roundOff : "0.00"}
            </div>
          </div>

          {/* Grand Total */}
          <div className="flex justify-end divide-x divide-slate-800 bg-[#f5f5af]/60">
            <div className="px-4 py-2 font-black text-slate-900 text-sm w-44 text-right uppercase">
              Grand Total
            </div>
            <div className="px-4 py-2 font-black font-mono tabular-nums text-slate-900 text-sm w-32 text-right">
              ₹ {calculations.grandTotal.toLocaleString("en-IN")}
            </div>
          </div>
        </div>

        {/* Total in Words */}
        <div className="border border-slate-800 border-t-0 p-2.5 text-xs bg-slate-50 flex items-center gap-3">
          <span className="font-bold text-slate-800 whitespace-nowrap">Total (in words)</span>
          <span className="font-semibold text-slate-900 text-xs italic">
            {calculations.grandTotalWords}
          </span>
        </div>

        {/* 3 Signatory Boxes */}
        <div className="grid grid-cols-3 gap-4 pt-16 mt-6">
          <div className="border border-slate-800 h-20 rounded-xs flex flex-col justify-end p-2 text-center bg-slate-50/30">
            <div className="border-t border-dashed border-slate-400 pt-1 text-[11px] font-bold text-slate-800">
              In Charge Signatory
            </div>
          </div>

          <div className="border border-slate-800 h-20 rounded-xs flex flex-col justify-end p-2 text-center bg-slate-50/30">
            <div className="border-t border-dashed border-slate-400 pt-1 text-[11px] font-bold text-slate-800">
              Sub-Contractor Signatory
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
    </div>
  );
}
