import { useEffect, useState } from "react";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { ArrowLeft, Download, ExternalLink, FileText, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import type {
  InventoryMaterialIssue,
  InventoryStockTransfer,
  InventoryStockAdjustment,
  InventoryStockReturn,
} from "@/lib/inventory-service";
import { getCompanySettings, getFormattedFactoryAddress, getFormattedRegisteredAddress } from "@/lib/company-settings";

export type InventoryVoucherDoc =
  | { kind: "ISSUE"; data: InventoryMaterialIssue }
  | { kind: "TRANSFER"; data: InventoryStockTransfer }
  | { kind: "ADJUSTMENT"; data: InventoryStockAdjustment }
  | { kind: "RETURN"; data: InventoryStockReturn };

function fmtDateDMY(dateStr?: string | null): string {
  if (!dateStr) return "-";
  const clean = dateStr.slice(0, 10);
  const parts = clean.split("-");
  if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
  return clean;
}

function buildVoucherPdf(doc: InventoryVoucherDoc): { pdf: jsPDF; title: string; docNo: string } {
  const pdf = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageWidth = 210;
  const margin = 12;
  const contentWidth = pageWidth - margin * 2;
  let currentY = 12;

  const title =
    doc.kind === "ISSUE"
      ? "MATERIAL ISSUE SLIP"
      : doc.kind === "TRANSFER"
      ? "STOCK TRANSFER NOTE"
      : doc.kind === "ADJUSTMENT"
      ? "STOCK ADJUSTMENT VOUCHER"
      : "STOCK RETURN NOTE";

  const docNo =
    doc.kind === "ISSUE"
      ? doc.data.issue_no
      : doc.kind === "TRANSFER"
      ? doc.data.transfer_no
      : doc.kind === "ADJUSTMENT"
      ? doc.data.adjustment_no
      : doc.data.return_no;

  const docDate =
    doc.kind === "ISSUE"
      ? doc.data.issue_date
      : doc.kind === "TRANSFER"
      ? doc.data.transfer_date
      : doc.kind === "ADJUSTMENT"
      ? doc.data.adjustment_date
      : doc.data.return_date;

  const cs = getCompanySettings();
  const invCompanyName = (cs?.company_name || "").toUpperCase();
  const invCompanyAddress = getFormattedFactoryAddress(cs) || getFormattedRegisteredAddress(cs);

  // Header
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(16);
  pdf.setTextColor(15, 42, 90);
  pdf.text(invCompanyName, margin, currentY + 5);

  pdf.setFontSize(8);
  pdf.setFont("helvetica", "normal");
  pdf.setTextColor(80, 80, 80);
  pdf.text(invCompanyAddress, margin, currentY + 9.5);
  pdf.text("Inventory & Stores Management Department", margin, currentY + 13);

  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(13);
  pdf.setTextColor(15, 42, 90);
  pdf.text(title, pageWidth - margin, currentY + 5, { align: "right" });

  pdf.setFontSize(9);
  pdf.setTextColor(0, 0, 0);
  pdf.text(`Voucher No: ${docNo}`, pageWidth - margin, currentY + 9.5, { align: "right" });
  pdf.text(`Date: ${fmtDateDMY(docDate)}`, pageWidth - margin, currentY + 13.5, { align: "right" });

  currentY += 19;

  // Metadata Box
  let metaRows: Array<[string, string]> = [];
  let tableHeaders: string[] = [];
  let tableBody: string[][] = [];
  let sigLabels: [string, string, string] = ["Store Keeper", "Verified By", "Authorized Signatory"];

  if (doc.kind === "ISSUE") {
    const d = doc.data;
    metaRows = [
      ["Source Storage Location", d.location_name || "-"],
      ["Project Code", d.project_code || "-"],
      ["Production Order", d.production_order_no || "-"],
      ["Issued To", d.issued_to || "-"],
      ["Purpose / Remarks", [d.purpose, d.remarks].filter(Boolean).join(" — ") || "-"],
    ];
    tableHeaders = ["S.No", "Raw Material", "From Location", "Issued Qty", "Unit"];
    tableBody = [["1", d.material_name, d.location_name, d.quantity.toLocaleString("en-IN", { maximumFractionDigits: 4 }), d.uom]];
    sigLabels = ["Store Keeper", "Production Supervisor", "Authorized Signatory"];
  } else if (doc.kind === "TRANSFER") {
    const d = doc.data;
    metaRows = [
      ["From Storage Location", d.from_location],
      ["To Storage Location", d.to_location],
      ["Lot / Heat No", d.batch_lot_no || "-"],
      ["Vehicle / Driver", [d.vehicle_no, d.driver_name].filter(Boolean).join(" / ") || "-"],
      ["Requested By", d.requested_by || "-"],
      ["Status / Remarks", `${d.status}${d.remarks ? ` — ${d.remarks}` : ""}`],
    ];
    tableHeaders = ["S.No", "Raw Material", "Lot / GRN", "From Location", "To Location", "Transfer Qty", "Unit"];
    tableBody = [
      ["1", d.material_name, d.batch_lot_no || "-", d.from_location, d.to_location, d.quantity.toLocaleString("en-IN", { maximumFractionDigits: 4 }), d.uom],
    ];
    sigLabels = ["Dispatched By (From Yard)", "Driver / Carrier", "Received By (To Yard)"];
  } else if (doc.kind === "ADJUSTMENT") {
    const d = doc.data;
    metaRows = [
      ["Storage Location", d.location_name],
      ["Adjustment Type", d.adjustment_type],
      ["Approved By", d.approved_by || "-"],
      ["Reason / Audit Note", d.reason || "-"],
    ];
    tableHeaders = ["S.No", "Raw Material", "Prev Stock", "Adjustment (+/-)", "New Stock", "Unit", "Value Impact (₹)"];
    const sign = d.quantity_delta >= 0 ? "+" : "";
    tableBody = [
      [
        "1",
        d.material_name,
        d.previous_stock.toLocaleString("en-IN", { maximumFractionDigits: 4 }),
        `${sign}${d.quantity_delta.toLocaleString("en-IN", { maximumFractionDigits: 4 })}`,
        d.new_stock.toLocaleString("en-IN", { maximumFractionDigits: 4 }),
        d.uom,
        `₹${Math.round(d.value_impact).toLocaleString("en-IN")}`,
      ],
    ];
    sigLabels = ["Store Keeper", "Audit / Accounts", "Plant Head"];
  } else {
    const d = doc.data;
    metaRows = [
      ["Return Type", d.return_type],
      ["Storage Location", d.location_name],
      ["Vendor / Project", d.return_type === "Return to Vendor" ? d.vendor_name || "-" : d.project_code || "-"],
      ["Linked GRN / PO", [d.linked_grn_no, d.linked_po_no ? `PO ${d.linked_po_no}` : ""].filter(Boolean).join(" · ") || "-"],
      ["Status / Reason", `${d.status} — ${d.reason}`],
    ];
    tableHeaders = ["S.No", "Raw Material", "Return Type", "Location", "Returned Qty", "Unit"];
    tableBody = [
      ["1", d.material_name, d.return_type, d.location_name, d.quantity.toLocaleString("en-IN", { maximumFractionDigits: 4 }), d.uom],
    ];
    sigLabels = ["Store Keeper", d.return_type === "Return to Vendor" ? "Vendor Representative" : "Production In-Charge", "Authorized Signatory"];
  }

  autoTable(pdf, {
    startY: currentY,
    body: metaRows,
    margin: { left: margin, right: margin },
    styles: { font: "helvetica", fontSize: 8.5, cellPadding: 2, lineColor: [180, 180, 180], lineWidth: 0.2 },
    columnStyles: {
      0: { cellWidth: 48, fontStyle: "bold", fillColor: [245, 247, 250] },
      1: { cellWidth: contentWidth - 48 },
    },
    theme: "grid",
  });

  currentY = (pdf as any).lastAutoTable.finalY + 6;

  autoTable(pdf, {
    startY: currentY,
    head: [tableHeaders],
    body: tableBody,
    margin: { left: margin, right: margin },
    styles: { font: "helvetica", fontSize: 8.5, cellPadding: 2.2, lineColor: [0, 0, 0], lineWidth: 0.2 },
    headStyles: { fillColor: [180, 220, 245], textColor: [0, 0, 0], fontStyle: "bold" },
    theme: "grid",
  });

  currentY = (pdf as any).lastAutoTable.finalY + 14;

  // Signatories
  const sigWidth = (contentWidth - 6) / 3;
  pdf.setDrawColor(0, 0, 0);
  pdf.setLineWidth(0.3);
  pdf.rect(margin, currentY, sigWidth, 18);
  pdf.rect(margin + sigWidth + 3, currentY, sigWidth, 18);
  pdf.rect(margin + (sigWidth + 3) * 2, currentY, sigWidth, 18);

  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(8);
  pdf.text(sigLabels[0], margin + sigWidth / 2, currentY + 14.5, { align: "center" });
  pdf.text(sigLabels[1], margin + sigWidth + 3 + sigWidth / 2, currentY + 14.5, { align: "center" });
  pdf.text(sigLabels[2], margin + (sigWidth + 3) * 2 + sigWidth / 2, currentY + 14.5, { align: "center" });

  return { pdf, title, docNo };
}

export function InventoryVoucherPdfViewer({
  doc,
  onBack,
  backLabel = "Back",
}: {
  doc: InventoryVoucherDoc;
  onBack: () => void;
  backLabel?: string;
}) {
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [meta, setMeta] = useState<{ title: string; docNo: string }>({ title: "", docNo: "" });

  useEffect(() => {
    let url: string | null = null;
    try {
      const { pdf, title, docNo } = buildVoucherPdf(doc);
      setMeta({ title, docNo });
      const blob = pdf.output("blob");
      url = URL.createObjectURL(blob);
      setPdfUrl(url);
    } catch (err: any) {
      toast.error(err?.message || "Failed to generate voucher PDF");
    }
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [doc]);

  const handleDownload = () => {
    try {
      const { pdf, docNo } = buildVoucherPdf(doc);
      const fileName = `${doc.kind}_${docNo.replace(/[^a-zA-Z0-9]/g, "_")}.pdf`;
      pdf.save(fileName);
      toast.success(`Downloaded ${fileName}`);
    } catch (err: any) {
      toast.error(err?.message || "Failed to download PDF");
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-card border border-border px-3 py-2.5 rounded-sm">
        <div className="flex items-center gap-2.5 flex-wrap">
          <Button size="sm" variant="outline" className="h-7 text-xs gap-1.5" onClick={onBack}>
            <ArrowLeft className="h-3.5 w-3.5" /> {backLabel}
          </Button>
          <div className="h-4 w-px bg-border hidden sm:block" />
          <FileText className="h-4 w-4 text-primary shrink-0" />
          <span className="font-mono font-bold text-sm text-foreground">{meta.docNo}</span>
          <Badge variant="outline" className="text-[10px] bg-primary/5 text-primary border-primary/20">
            {meta.title} (PDF)
          </Badge>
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

      <div className="border border-border rounded-sm bg-muted/30 overflow-hidden">
        {pdfUrl ? (
          <iframe src={pdfUrl} title={meta.docNo} className="w-full h-[78vh] bg-white" />
        ) : (
          <div className="h-[60vh] flex flex-col items-center justify-center gap-2 text-muted-foreground text-xs">
            <Loader2 className="h-5 w-5 animate-spin text-primary" />
            <span>Rendering PDF preview...</span>
          </div>
        )}
      </div>
    </div>
  );
}
