import { useEffect, useState, useMemo } from "react";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { ArrowLeft, Download, ExternalLink, FileText, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import type { GoodsReceivedNote } from "@/lib/purchase-module-types";
import { getCompanySettings, getFormattedFactoryAddress, getFormattedRegisteredAddress } from "@/lib/company-settings";

function formatDateDMY(dateStr?: string): string {
  if (!dateStr) return "-";
  const clean = dateStr.slice(0, 10);
  const parts = clean.split("-");
  if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
  return clean;
}

function buildGrnPdf(grn: GoodsReceivedNote): jsPDF {
  const pdf = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
  });

  const pageWidth = 210;
  const margin = 12;
  const contentWidth = pageWidth - margin * 2;
  let currentY = 12;

  const cs = getCompanySettings();
  const companyName = (cs?.company_name || "").toUpperCase();
  const companyAddress = getFormattedFactoryAddress(cs) || getFormattedRegisteredAddress(cs);
  const companyGstin = cs?.gstin || "";

  // 1. Header Box
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(16);
  pdf.setTextColor(15, 42, 90);
  pdf.text(companyName, margin, currentY + 5);

  pdf.setFontSize(8);
  pdf.setFont("helvetica", "normal");
  pdf.setTextColor(80, 80, 80);
  pdf.text(companyAddress, margin, currentY + 9.5);
  pdf.text(`GSTIN: ${companyGstin}`, margin, currentY + 13);

  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(14);
  pdf.setTextColor(15, 42, 90);
  pdf.text("GOODS RECEIVED NOTE", pageWidth - margin, currentY + 5, { align: "right" });

  pdf.setFontSize(9);
  pdf.setTextColor(0, 0, 0);
  pdf.text(`GRN No: ${grn.grn_number || "-"}`, pageWidth - margin, currentY + 9.5, { align: "right" });
  pdf.text(`Receipt Date: ${formatDateDMY(grn.receipt_date || grn.created_at)}`, pageWidth - margin, currentY + 13.5, {
    align: "right",
  });

  currentY += 18;

  // 2. Buyer & Supplier Box
  pdf.setDrawColor(0, 0, 0);
  pdf.setLineWidth(0.3);
  pdf.rect(margin, currentY, contentWidth, 24);
  pdf.line(margin + contentWidth / 2, currentY, margin + contentWidth / 2, currentY + 24);

  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(8.5);
  pdf.text("RECEIVED BY / STORAGE DETAILS:", margin + 2, currentY + 4.5);
  pdf.text("VENDOR / SUPPLIER:", margin + contentWidth / 2 + 2, currentY + 4.5);

  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(8);
  pdf.text(companyName, margin + 2, currentY + 9);
  pdf.text(`Storage Location: ${grn.storage_location || "Main Yard"}`, margin + 2, currentY + 13);
  pdf.text(`Linked PO / WO: ${grn.po_number || "-"}`, margin + 2, currentY + 17);
  pdf.text(`QC Result: ${grn.qc_test_result || "Pass"}  |  Status: ${grn.status || "Accepted"}`, margin + 2, currentY + 21);

  pdf.text(String(grn.vendor_name || "Vendor").slice(0, 48), margin + contentWidth / 2 + 2, currentY + 9);
  pdf.text(String(grn.vendor_address || "-").slice(0, 48), margin + contentWidth / 2 + 2, currentY + 13);
  pdf.text(
    `GSTIN: ${grn.vendor_gst || "-"}  |  PAN: ${grn.vendor_pan || "-"}`,
    margin + contentWidth / 2 + 2,
    currentY + 17
  );
  pdf.text(
    `DC No: ${grn.delivery_challan_no || "-"}  |  Vehicle: ${grn.vehicle_no || "-"}`,
    margin + contentWidth / 2 + 2,
    currentY + 21
  );

  currentY += 28;

  // 3. Optional Weighbridge Info Strip
  if (grn.has_weighbridge || Number(grn.overall_weight || 0) > 0) {
    pdf.setFillColor(245, 247, 250);
    pdf.rect(margin, currentY, contentWidth, 8, "FD");
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(7.5);
    pdf.text(
      `WEIGHBRIDGE  |  Slip: ${grn.weighbridge_slip_no || "-"}  |  Gross Wt: ${Number(grn.overall_weight || 0)} kg  |  Tare Wt: ${Number(grn.truck_weight || 0)} kg  |  Net Wt: ${Number(grn.item_weight || 0)} kg`,
      margin + 2,
      currentY + 5
    );
    currentY += 11;
  }

  // 4. Line Items Table
  const items = Array.isArray(grn.items) ? grn.items : [];
  const rows = items.map((it, idx) => {
    const desc = [it.item_name || it.work_type_name || it.item_code || `Item ${idx + 1}`, it.specification]
      .filter(Boolean)
      .join(" — ");
    const rec = Number(it.received_qty ?? 0);
    const rej = Number(it.rejected_qty ?? 0);
    const acc = it.accepted_qty !== undefined && it.accepted_qty !== null ? Number(it.accepted_qty) : Math.max(0, rec - rej);
    return [
      String(idx + 1),
      desc,
      it.uom || "Nos",
      rec.toLocaleString("en-IN", { maximumFractionDigits: 3 }),
      rej.toLocaleString("en-IN", { maximumFractionDigits: 3 }),
      acc.toLocaleString("en-IN", { maximumFractionDigits: 3 }),
      it.batch_lot_no || "-",
    ];
  });

  const totalRec = items.reduce((s, it) => s + Number(it.received_qty ?? 0), 0);
  const totalRej = items.reduce((s, it) => s + Number(it.rejected_qty ?? 0), 0);
  const totalAcc = items.reduce(
    (s, it) =>
      s +
      (it.accepted_qty !== undefined && it.accepted_qty !== null
        ? Number(it.accepted_qty)
        : Math.max(0, Number(it.received_qty ?? 0) - Number(it.rejected_qty ?? 0))),
    0
  );

  rows.push([
    "",
    "TOTAL",
    "",
    totalRec.toLocaleString("en-IN", { maximumFractionDigits: 3 }),
    totalRej.toLocaleString("en-IN", { maximumFractionDigits: 3 }),
    totalAcc.toLocaleString("en-IN", { maximumFractionDigits: 3 }),
    "",
  ]);

  autoTable(pdf, {
    startY: currentY,
    head: [["S.No", "Item Description & Specification", "UOM", "Received Qty", "Rejected Qty", "Accepted Qty", "Batch / Lot"]],
    body: rows,
    margin: { left: margin, right: margin },
    styles: { font: "helvetica", fontSize: 8, cellPadding: 2, lineColor: [0, 0, 0], lineWidth: 0.2 },
    headStyles: { fillColor: [180, 220, 245], textColor: [0, 0, 0], fontStyle: "bold" },
    columnStyles: {
      0: { cellWidth: 11, halign: "center" },
      2: { cellWidth: 16, halign: "center" },
      3: { cellWidth: 22, halign: "right" },
      4: { cellWidth: 22, halign: "right" },
      5: { cellWidth: 23, halign: "right", fontStyle: "bold" },
      6: { cellWidth: 22, halign: "center" },
    },
    didParseCell: (data) => {
      if (data.row.index === rows.length - 1) {
        data.cell.styles.fontStyle = "bold";
        data.cell.styles.fillColor = [240, 244, 248];
      }
    },
    theme: "grid",
  });

  currentY = (pdf as any).lastAutoTable.finalY + 6;

  // 5. Remarks & QC Inspector
  if (grn.remarks || grn.qc_inspector) {
    pdf.setDrawColor(160, 160, 160);
    pdf.setLineWidth(0.2);
    pdf.rect(margin, currentY, contentWidth, 12);
    pdf.setFont("helvetica", "bold");
    pdf.setFontSize(8);
    pdf.text(`QC Inspector: ${grn.qc_inspector || "QC Engineer"}`, margin + 2, currentY + 4.5);
    pdf.setFont("helvetica", "normal");
    pdf.text(`Remarks: ${grn.remarks || "Material inspected and verified."}`, margin + 2, currentY + 9);
    currentY += 17;
  } else {
    currentY += 8;
  }

  // 6. Signatories
  const sigWidth = (contentWidth - 6) / 3;
  pdf.setDrawColor(0, 0, 0);
  pdf.setLineWidth(0.3);
  pdf.rect(margin, currentY, sigWidth, 18);
  pdf.rect(margin + sigWidth + 3, currentY, sigWidth, 18);
  pdf.rect(margin + (sigWidth + 3) * 2, currentY, sigWidth, 18);

  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(8);
  pdf.text("Store Keeper / Prepared By", margin + sigWidth / 2, currentY + 14.5, { align: "center" });
  pdf.text("QC Engineer", margin + sigWidth + 3 + sigWidth / 2, currentY + 14.5, { align: "center" });
  pdf.text("Authorized Signatory", margin + (sigWidth + 3) * 2 + sigWidth / 2, currentY + 14.5, { align: "center" });

  return pdf;
}

export function GrnPdfViewer({
  grn,
  onBack,
  backLabel = "Back",
}: {
  grn: GoodsReceivedNote;
  onBack: () => void;
  backLabel?: string;
}) {
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);

  const fileName = useMemo(() => {
    return `GRN_${(grn.grn_number || "Document").replace(/[^a-zA-Z0-9]/g, "_")}.pdf`;
  }, [grn.grn_number]);

  useEffect(() => {
    let url: string | null = null;
    try {
      const pdf = buildGrnPdf(grn);
      const blob = pdf.output("blob");
      url = URL.createObjectURL(blob);
      setPdfUrl(url);
    } catch (err: any) {
      toast.error(err?.message || "Failed to generate GRN PDF preview");
    }
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [grn]);

  const handleDownload = () => {
    try {
      const pdf = buildGrnPdf(grn);
      pdf.save(fileName);
      toast.success(`Downloaded ${fileName}`);
    } catch (err: any) {
      toast.error(err?.message || "Failed to download PDF");
    }
  };

  return (
    <div className="space-y-3">
      {/* Top Action Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-card border border-border px-3 py-2.5 rounded-sm">
        <div className="flex items-center gap-2.5 flex-wrap">
          <Button size="sm" variant="outline" className="h-7 text-xs gap-1.5" onClick={onBack}>
            <ArrowLeft className="h-3.5 w-3.5" /> {backLabel}
          </Button>
          <div className="h-4 w-px bg-border hidden sm:block" />
          <FileText className="h-4 w-4 text-primary shrink-0" />
          <span className="font-mono font-bold text-sm text-foreground">{grn.grn_number}</span>
          <Badge variant="outline" className="text-[10px] bg-primary/5 text-primary border-primary/20">
            GRN PDF (View Only)
          </Badge>
          {grn.storage_location && (
            <Badge variant="secondary" className="text-[10px] font-mono">
              Location: {grn.storage_location}
            </Badge>
          )}
        </div>

        <div className="flex items-center gap-2">
          {pdfUrl && (
            <Button
              size="sm"
              variant="outline"
              className="h-7 text-xs gap-1.5"
              onClick={() => window.open(pdfUrl, "_blank", "noopener,noreferrer")}
            >
              <ExternalLink className="h-3.5 w-3.5" /> Open in New Tab
            </Button>
          )}
          <Button size="sm" className="h-7 text-xs gap-1.5 font-semibold" onClick={handleDownload}>
            <Download className="h-3.5 w-3.5" /> Download PDF
          </Button>
        </div>
      </div>

      {/* Embedded Live PDF Viewer */}
      <div className="border border-border rounded-sm bg-muted/30 overflow-hidden">
        {pdfUrl ? (
          <iframe
            src={pdfUrl}
            title={`GRN PDF — ${grn.grn_number}`}
            className="w-full h-[78vh] bg-white"
          />
        ) : (
          <div className="h-[60vh] flex flex-col items-center justify-center gap-2 text-muted-foreground text-xs">
            <Loader2 className="h-5 w-5 animate-spin text-primary" />
            <span>Rendering GRN PDF preview...</span>
          </div>
        )}
      </div>
    </div>
  );
}
