import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { exportRowsToExcel, ExcelColumn } from "@/lib/excel";
import { ReportTransaction } from "./types";
import { format } from "date-fns";
import { getCompanyDisplayName } from "@/lib/company-settings";

export function exportTransactionsToExcel(transactions: ReportTransaction[], filename: string) {
  const columns: ExcelColumn<ReportTransaction>[] = [
    { header: "Date", key: "date" },
    { header: "Document No.", key: "docNumber" },
    { header: "Type", key: "docType" },
    { header: "Party / Entity", key: "partyName" },
    { header: "Category", key: "category" },
    { header: "Taxable Value (₹)", getValue: (r) => Math.round(r.taxableAmount) },
    { header: "Tax Value (₹)", getValue: (r) => Math.round(r.taxAmount) },
    { header: "Total Value (₹)", getValue: (r) => Math.round(r.totalAmount) },
    { header: "Status", key: "status" },
    { header: "Payment Status", key: "paymentStatus" },
  ];

  exportRowsToExcel(transactions as any, columns as any, filename);
}

export function exportAccountsReportPDF({
  title,
  subtitle,
  dateRangeStr,
  kpiCards,
  tables,
}: {
  title: string;
  subtitle: string;
  dateRangeStr: string;
  kpiCards: { label: string; value: string; subtext?: string }[];
  tables: { title: string; headers: string[]; rows: (string | number)[][] }[];
}) {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();

  // 1. Header Banner
  doc.setFillColor(15, 23, 42); // slate-900
  doc.rect(0, 0, pageWidth, 28, "F");

  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  const companyTitle = getCompanyDisplayName().toUpperCase();
  doc.text(companyTitle ? `${companyTitle} · FINANCIAL REPORT` : "FINANCIAL REPORT", 14, 11);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(203, 213, 225); // slate-300
  doc.text(`Report: ${title} | Period: ${dateRangeStr}`, 14, 18);
  doc.text(`Generated: ${format(new Date(), "dd MMM yyyy, hh:mm a")}`, 14, 23);

  // 2. Subtitle Section
  let curY = 36;
  doc.setTextColor(30, 41, 59);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.text(title, 14, curY);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(100, 116, 139);
  doc.text(subtitle, 14, curY + 5);
  curY += 12;

  // 3. KPI Summary Boxes
  if (kpiCards && kpiCards.length > 0) {
    const cardWidth = (pageWidth - 28 - (kpiCards.length - 1) * 4) / kpiCards.length;
    kpiCards.forEach((kpi, idx) => {
      const cardX = 14 + idx * (cardWidth + 4);
      doc.setFillColor(248, 250, 252);
      doc.setDrawColor(226, 232, 240);
      doc.roundedRect(cardX, curY, cardWidth, 18, 1.5, 1.5, "FD");

      doc.setFont("helvetica", "bold");
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text(kpi.label.toUpperCase(), cardX + 3, curY + 5);

      doc.setFont("helvetica", "bold");
      doc.setFontSize(10.5);
      doc.setTextColor(15, 23, 42);
      doc.text(kpi.value, cardX + 3, curY + 11);

      if (kpi.subtext) {
        doc.setFont("helvetica", "normal");
        doc.setFontSize(7);
        doc.setTextColor(148, 163, 184);
        doc.text(kpi.subtext, cardX + 3, curY + 15);
      }
    });
    curY += 24;
  }

  // 4. Data Tables
  tables.forEach((tbl) => {
    if (curY > 250) {
      doc.addPage();
      curY = 20;
    }

    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.setTextColor(30, 41, 59);
    doc.text(tbl.title, 14, curY);
    curY += 4;

    autoTable(doc, {
      startY: curY,
      head: [tbl.headers],
      body: tbl.rows,
      theme: "grid",
      headStyles: {
        fillColor: [30, 41, 59],
        textColor: [255, 255, 255],
        fontSize: 8,
        fontStyle: "bold",
      },
      bodyStyles: {
        fontSize: 7.5,
        textColor: [51, 65, 85],
      },
      alternateRowStyles: {
        fillColor: [248, 250, 252],
      },
      margin: { left: 14, right: 14 },
    });

    curY = (doc as any).lastAutoTable.finalY + 10;
  });

  // 5. Page Numbers in Footer
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(148, 163, 184);
    doc.text(
      `Precast Flow Forge Accounting System  ·  Page ${i} of ${totalPages}`,
      pageWidth / 2,
      290,
      { align: "center" }
    );
  }

  doc.save(`${title.toLowerCase().replace(/[^a-z0-9]/g, "_")}_${format(new Date(), "yyyyMMdd")}.pdf`);
}
