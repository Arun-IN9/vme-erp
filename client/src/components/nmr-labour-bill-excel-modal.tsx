import React, { useState, useEffect, useMemo } from "react";
import { format, isValid } from "date-fns";
import { toast } from "sonner";
import * as XLSX from "xlsx-js-style";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { getCompanyDisplayName, getCompanyLogoDataUrl, getCompanyLogoUrl } from "@/lib/company-settings";
import {
  FileSpreadsheet,
  FileText,
  Download,
  Search,
  RefreshCw,
  X,
  HardHat,
  Calendar,
  Users,
  Clock,
  DollarSign,
  Building2,
  CheckCircle2,
} from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  type NmrLabourBill,
  type NmrLabourBillItem,
  normalizeEmpCode,
  saveNmrLabourBill,
} from "@/lib/nmr-billing";
import { fetchVendorTransactions } from "@/lib/attendance-api";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";

interface NmrLabourBillExcelModalProps {
  bill: NmrLabourBill | null;
  isOpen: boolean;
  onClose: () => void;
  onUpdateBill?: (updated: NmrLabourBill) => void;
}

export function parseDateString(dStr?: string): Date | null {
  if (!dStr) return null;
  const trimmed = dStr.trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
    const parts = trimmed.split("-").map(Number);
    return new Date(parts[0], parts[1] - 1, parts[2]);
  }
  if (/^\d{2}-\d{2}-\d{4}/.test(trimmed)) {
    const parts = trimmed.split("-").map(Number);
    return new Date(parts[2], parts[1] - 1, parts[0]);
  }
  const dt = new Date(trimmed);
  return isNaN(dt.getTime()) ? null : dt;
}

export function formatDateDMY(dStr?: string): string {
  if (!dStr) return "";
  const dt = parseDateString(dStr);
  return dt && isValid(dt) ? format(dt, "dd-MM-yyyy") : dStr;
}

export function getDatesBetween(startDateStr?: string, endDateStr?: string): string[] {
  const start = parseDateString(startDateStr);
  const end = parseDateString(endDateStr);
  if (!start || !end || start > end) return [];

  const dates: string[] = [];
  const curr = new Date(start);
  while (curr <= end) {
    dates.push(format(curr, "yyyy-MM-dd"));
    curr.setDate(curr.getDate() + 1);
  }
  return dates;
}

/**
 * Build a styled Attendance Breakup & Labour Bill worksheet for one bill
 */
export function buildLabourBillWorksheet(
  bill: NmrLabourBill,
  resolvedHoursMap?: Map<string, Record<string, number>>
): XLSX.WorkSheet | null {
  if (!bill) return null;
  const dates = getDatesBetween(bill.billing_period_start, bill.billing_period_end);

  // Headers: SI.NO, EMP ID, Name, [dates...], Total hours, Amount per hours, Total amount
  const dateHeaders = dates.map((d) => {
    const parsed = parseDateString(d);
    return parsed ? format(parsed, "dd-MM-yyyy") : d;
  });

  const headers = [
    "SI.NO",
    "EMP ID",
    "Name",
    ...dateHeaders,
    "Total hours",
    "Amount per hours",
    "Total amount",
  ];

  const data: any[][] = [];

  // Title rows
  data.push([`${getCompanyDisplayName().toUpperCase()} - SUBCONTRACTOR LABOUR BILL STATEMENT`]);
  data.push([
    `Bill Number: ${bill.bill_no}   |   Sub Contractor: ${bill.subcontractor_name}   |   Department: ${bill.department}   |   Period: ${formatDateDMY(bill.billing_period_start)} to ${formatDateDMY(bill.billing_period_end)}   |   Work Order: ${bill.work_order_no || "—"}`
  ]);
  data.push([]); // blank row

  // Table Header row (index 3)
  data.push(headers);

  // Totals accumulators
  const dateTotals: number[] = new Array(dates.length).fill(0);
  let grandTotalHours = 0;
  let grandTotalAmount = 0;

  // Rows for each employee item
  (bill.items || []).forEach((item, idx) => {
    const sNo = idx + 1;
    const empId = item.emp_code || (item.description ? item.description.split(" - ")[0] : "");
    const empName = item.emp_name || (item.description ? item.description.split(" - ")[0] : "");

    const norm = normalizeEmpCode(item.emp_code);
    const hoursRecord = item.daily_hours || (resolvedHoursMap ? resolvedHoursMap.get(norm) : undefined) || {};

    let rowTotalHours = 0;
    const dateHoursCols = dates.map((d, dIdx) => {
      const h = Number(hoursRecord[d]) || 0;
      rowTotalHours += h;
      dateTotals[dIdx] += h;
      return h > 0 ? Math.round(h * 100) / 100 : 0;
    });

    const finalTotalHours = rowTotalHours > 0 ? Math.round(rowTotalHours * 100) / 100 : (Number(item.qty) || 0);
    grandTotalHours += finalTotalHours;

    const rate = Number(item.rate || item.per_hour_salary || 0);
    const amount = Number(item.amount) || Math.round(finalTotalHours * rate * 100) / 100;
    grandTotalAmount += amount;

    data.push([
      sNo,
      empId,
      empName,
      ...dateHoursCols,
      finalTotalHours,
      rate,
      amount,
    ]);
  });

  // Summary Total Row
  data.push([
    "TOTAL",
    "",
    `${(bill.items || []).length} Labourers`,
    ...dateTotals.map((t) => Math.round(t * 100) / 100),
    Math.round(grandTotalHours * 100) / 100,
    "",
    Math.round(grandTotalAmount * 100) / 100,
  ]);

  // Convert to worksheet
  const ws = XLSX.utils.aoa_to_sheet(data);

  // Column width calculations
  const colWidths: { wch: number }[] = [
    { wch: 8 },  // SI.NO
    { wch: 14 }, // EMP ID
    { wch: 26 }, // Name
    ...dates.map(() => ({ wch: 10 })), // each date column
    { wch: 14 }, // Total hours
    { wch: 18 }, // Amount per hours
    { wch: 18 }, // Total amount
  ];
  ws["!cols"] = colWidths;

  const headerRowIdx = 3;
  const totalRowIdx = data.length - 1;

  for (let r = 0; r < data.length; r++) {
    for (let c = 0; c < headers.length; c++) {
      const cellRef = XLSX.utils.encode_cell({ r, c });
      if (!ws[cellRef]) continue;

      if (r === 0) {
        // Title row
        ws[cellRef].s = {
          font: { bold: true, sz: 14, color: { rgb: "0F172A" } },
          alignment: { horizontal: "left", vertical: "center" },
        };
      } else if (r === 1) {
        // Subtitle row
        ws[cellRef].s = {
          font: { italic: true, sz: 10, color: { rgb: "475569" } },
          alignment: { horizontal: "left", vertical: "center" },
        };
      } else if (r === headerRowIdx) {
        // Table Header
        ws[cellRef].s = {
          font: { bold: true, color: { rgb: "FFFFFF" } },
          fill: { fgColor: { rgb: "0F766E" } }, // Emerald / Teal header
          alignment: { horizontal: "center", vertical: "center" },
          border: {
            top: { style: "thin", color: { rgb: "042F2E" } },
            bottom: { style: "thin", color: { rgb: "042F2E" } },
            left: { style: "thin", color: { rgb: "042F2E" } },
            right: { style: "thin", color: { rgb: "042F2E" } },
          },
        };
      } else if (r === totalRowIdx) {
        // Total row
        ws[cellRef].s = {
          font: { bold: true, color: { rgb: "0F172A" } },
          fill: { fgColor: { rgb: "E2E8F0" } },
          alignment: {
            horizontal: c === 0 || c === 2 ? "left" : (c === 1 ? "center" : "right"),
            vertical: "center",
          },
          border: {
            top: { style: "thin", color: { rgb: "94A3B8" } },
            bottom: { style: "double", color: { rgb: "0F172A" } },
          },
        };
      } else if (r > headerRowIdx && r < totalRowIdx) {
        // Data row
        ws[cellRef].s = {
          alignment: {
            horizontal: c === 0 ? "center" : (c === 1 ? "center" : (c === 2 ? "left" : "right")),
            vertical: "center",
          },
          border: {
            top: { style: "thin", color: { rgb: "E2E8F0" } },
            bottom: { style: "thin", color: { rgb: "E2E8F0" } },
            left: { style: "thin", color: { rgb: "E2E8F0" } },
            right: { style: "thin", color: { rgb: "E2E8F0" } },
          },
        };
      }
    }
  }

  return ws;
}

/**
 * Generate and download Excel sheet for an NMR Labour Bill
 */
export function exportLabourBillToExcel(
  bill: NmrLabourBill,
  resolvedHoursMap?: Map<string, Record<string, number>>
) {
  const ws = buildLabourBillWorksheet(bill, resolvedHoursMap);
  if (!ws) return;

  const wb = XLSX.utils.book_new();
  const safeBillNo = bill.bill_no.replace(/[\/\\?%*:|"<>]/g, "_");
  XLSX.utils.book_append_sheet(wb, ws, "Labour Bill Statement");
  XLSX.writeFile(wb, `Labour_Bill_${safeBillNo}.xlsx`);
  toast.success(`Exported Labour Bill ${bill.bill_no} to Excel (.xlsx)!`);
}

/**
 * Download one Excel workbook per Sub-Contractor with separate sheets for every Department
 */
export function exportSubcontractorBillsToExcel(
  subcontractorName: string,
  bills: NmrLabourBill[],
  periodStart: string,
  periodEnd: string
) {
  if (!bills || bills.length === 0) return;
  const wb = XLSX.utils.book_new();
  const usedSheetNames = new Set<string>();

  bills.forEach((bill) => {
    const ws = buildLabourBillWorksheet(bill);
    if (!ws) return;
    const rawName = (bill.department || "Department").replace(/[\\/?*[\]:]/g, "-").trim() || "Department";
    let sheetName = rawName.slice(0, 31);
    let idx = 2;
    while (usedSheetNames.has(sheetName.toLowerCase())) {
      const suffix = `_${idx++}`;
      sheetName = `${rawName.slice(0, 31 - suffix.length)}${suffix}`;
    }
    usedSheetNames.add(sheetName.toLowerCase());
    XLSX.utils.book_append_sheet(wb, ws, sheetName);
  });

  if (wb.SheetNames.length === 0) return;
  const safeSub = subcontractorName.replace(/[\/\\?%*:|"<>]/g, "_").replace(/\s+/g, "_");
  XLSX.writeFile(wb, `${safeSub}_${periodStart}_to_${periodEnd}.xlsx`);
}

/**
 * Generate and download professional PDF for an NMR Labour Bill
 */
export async function exportLabourBillToPdf(
  bill: NmrLabourBill,
  resolvedHoursMap?: Map<string, Record<string, number>>,
  returnBytes = false
): Promise<Uint8Array | void> {
  if (!bill) return;
  const dates = getDatesBetween(bill.billing_period_start, bill.billing_period_end);

  const doc = new jsPDF({
    orientation: "landscape",
    unit: "mm",
    format: dates.length > 20 ? "a3" : "a4",
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 10;
  let currentY = 10;

  // 1. Company Logo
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
        doc.addImage(img, "PNG", margin, currentY - 2, 34, 13);
      }
    }
  } catch (e) {
    console.warn("Could not load logo for PDF", e);
  }

  // 2. Official Header Titles
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.setTextColor(15, 42, 90);
  doc.text(getCompanyDisplayName().toUpperCase(), pageWidth / 2, currentY + 3, { align: "center" });

  doc.setFontSize(10.5);
  doc.setTextColor(16, 124, 65); // #107c41
  doc.text("SUBCONTRACTOR LABOUR BILL DETAILED STATEMENT", pageWidth / 2, currentY + 8.5, { align: "center" });

  currentY += 15;

  // 3. Metadata info bar
  doc.setFillColor(241, 245, 249);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.3);
  doc.rect(margin, currentY, pageWidth - 2 * margin, 12, "FD");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(51, 65, 85);

  doc.text("Bill Number:", margin + 3, currentY + 4.5);
  doc.setFont("helvetica", "normal");
  doc.text(`${bill.bill_no}`, margin + 22, currentY + 4.5);

  doc.setFont("helvetica", "bold");
  doc.text("Sub Contractor:", margin + 65, currentY + 4.5);
  doc.setFont("helvetica", "normal");
  doc.text(`${bill.subcontractor_name}`, margin + 90, currentY + 4.5);

  doc.setFont("helvetica", "bold");
  doc.text("Department:", margin + 175, currentY + 4.5);
  doc.setFont("helvetica", "normal");
  doc.text(`${bill.department}`, margin + 197, currentY + 4.5);

  doc.setFont("helvetica", "bold");
  doc.text("Billing Period:", margin + 3, currentY + 9.5);
  doc.setFont("helvetica", "normal");
  doc.text(`${formatDateDMY(bill.billing_period_start)} to ${formatDateDMY(bill.billing_period_end)}`, margin + 25, currentY + 9.5);

  doc.setFont("helvetica", "bold");
  doc.text("Work Order:", margin + 95, currentY + 9.5);
  doc.setFont("helvetica", "normal");
  doc.text(`${bill.work_order_no || "—"}`, margin + 115, currentY + 9.5);

  doc.setFont("helvetica", "bold");
  doc.text("Total Labourers:", margin + 175, currentY + 9.5);
  doc.setFont("helvetica", "normal");
  doc.text(`${bill.items?.length || 0}`, margin + 202, currentY + 9.5);

  currentY += 15;

  // 4. Headers for autoTable
  const dateHeaders = dates.map((d) => {
    const parsed = parseDateString(d);
    return parsed ? format(parsed, "dd-MM") : d;
  });

  const tableHeaders = [
    "S.No",
    "Emp ID",
    "Name",
    ...dateHeaders,
    "Total Hrs",
    "Rate / Hr (Rs)",
    "Total Amount (Rs)",
  ];

  const dateTotals: number[] = new Array(dates.length).fill(0);
  let grandTotalHours = 0;
  let grandTotalAmount = 0;

  const tableRows = (bill.items || []).map((item, idx) => {
    const sNo = idx + 1;
    const empId = item.emp_code || (item.description ? item.description.split(" - ")[0] : "");
    const empName = item.emp_name || (item.description ? item.description.split(" - ")[0] : "");

    const norm = normalizeEmpCode(item.emp_code);
    const hoursRecord = item.daily_hours || (resolvedHoursMap ? resolvedHoursMap.get(norm) : undefined) || {};

    let rowTotalHours = 0;
    const dateHours = dates.map((d, dIdx) => {
      const h = Number(hoursRecord[d]) || 0;
      rowTotalHours += h;
      dateTotals[dIdx] += h;
      return h > 0 ? (h % 1 === 0 ? String(h) : h.toFixed(1)) : "—";
    });

    const finalTotalHours = rowTotalHours > 0 ? Math.round(rowTotalHours * 100) / 100 : (Number(item.qty) || 0);
    grandTotalHours += finalTotalHours;

    const rate = Number(item.rate || item.per_hour_salary || 0);
    const amount = Number(item.amount) || Math.round(finalTotalHours * rate * 100) / 100;
    grandTotalAmount += amount;

    return [
      String(sNo),
      String(empId),
      String(empName),
      ...dateHours,
      String(finalTotalHours),
      rate > 0 ? `Rs. ${rate}` : "—",
      `Rs. ${Math.round(amount).toLocaleString("en-IN")}`,
    ];
  });

  // Table Totals Footer Row (colSpan 3 for TOTAL to prevent line wrapping)
  const footRow: any[] = [
    { content: `TOTAL (${bill.items?.length || 0} Labourers)`, colSpan: 3, styles: { halign: "center", fontStyle: "bold" } },
    ...dateTotals.map((dt) => dt > 0 ? (dt % 1 === 0 ? String(dt) : dt.toFixed(1)) : "—"),
    String(Math.round(grandTotalHours * 10) / 10),
    "—",
    `Rs. ${Math.round(grandTotalAmount).toLocaleString("en-IN")}`,
  ];

  autoTable(doc, {
    startY: currentY,
    margin: { left: margin, right: margin },
    head: [tableHeaders],
    body: tableRows,
    foot: [footRow],
    theme: "grid",
    headStyles: {
      fillColor: [16, 124, 65], // #107c41
      textColor: [255, 255, 255],
      fontSize: 7,
      fontStyle: "bold",
      halign: "center",
      cellPadding: 1.5,
    },
    footStyles: {
      fillColor: [241, 245, 249],
      textColor: [15, 23, 42],
      fontSize: 7,
      fontStyle: "bold",
      halign: "center",
      cellPadding: 1.5,
    },
    bodyStyles: {
      fontSize: 6.5,
      cellPadding: 1.2,
      textColor: [30, 41, 59],
    },
    columnStyles: {
      0: { halign: "center", cellWidth: 10 },
      1: { halign: "center", cellWidth: 16 },
      2: { halign: "left", cellWidth: 28 },
      [tableHeaders.length - 3]: { halign: "right", fontStyle: "bold" },
      [tableHeaders.length - 2]: { halign: "right" },
      [tableHeaders.length - 1]: { halign: "right", fontStyle: "bold", textColor: [16, 124, 65] },
    },
    didDrawPage: () => {
      const str = `Page ${doc.internal.pages.length - 1}`;
      doc.setFont("helvetica", "normal");
      doc.setFontSize(7);
      doc.setTextColor(148, 163, 184);
      doc.text(str, pageWidth / 2, pageHeight - 4, { align: "center" });
      doc.text(`Printed on: ${format(new Date(), "dd-MM-yyyy HH:mm")}`, pageWidth - margin, pageHeight - 4, { align: "right" });
    },
  });

  // 5. Signatory Boxes Pinned Always to Bottom Footer
  const sigBoxHeight = 18;
  const bottomMargin = 12;
  let signY = pageHeight - bottomMargin - sigBoxHeight;
  const tableFinalY = (doc as any).lastAutoTable?.finalY || currentY;

  // If table content reaches too close to footer, add new page and pin to footer of last page
  if (tableFinalY > signY - 4) {
    doc.addPage();
    signY = pageHeight - bottomMargin - sigBoxHeight;
  }

  const sigBoxWidth = (pageWidth - 2 * margin - 16) / 3;

  [0, 1, 2].forEach((i) => {
    const boxX = margin + i * (sigBoxWidth + 8);
    doc.setDrawColor(71, 85, 105);
    doc.setLineWidth(0.3);
    doc.setFillColor(248, 250, 252);
    doc.rect(boxX, signY, sigBoxWidth, sigBoxHeight, "FD");

    // Dotted line inside box for signature
    doc.setDrawColor(148, 163, 184);
    doc.setLineDashPattern([1.5, 1.5], 0);
    doc.line(boxX + 6, signY + sigBoxHeight - 6, boxX + sigBoxWidth - 6, signY + sigBoxHeight - 6);
    doc.setLineDashPattern([], 0);
  });

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(30, 41, 59);
  doc.text("In Charge Signatory", margin + sigBoxWidth / 2, signY + sigBoxHeight - 2, { align: "center" });
  doc.text("Sub-Contractor Signatory", margin + sigBoxWidth + 8 + sigBoxWidth / 2, signY + sigBoxHeight - 2, { align: "center" });
  doc.text("Authorized Signatory", margin + (sigBoxWidth + 8) * 2 + sigBoxWidth / 2, signY + sigBoxHeight - 2, { align: "center" });

  if (returnBytes) {
    return new Uint8Array(doc.output("arraybuffer"));
  }
  const safePdfBillNo = bill.bill_no.replace(/[\/\\?%*:|"<>]/g, "_");
  doc.save(`Labour_Bill_Statement_${safePdfBillNo}.pdf`);
  toast.success(`Exported Labour Bill ${bill.bill_no} to PDF!`);
}

export function NmrLabourBillExcelModal({
  bill,
  isOpen,
  onClose,
  onUpdateBill,
}: NmrLabourBillExcelModalProps) {
  const [searchTerm, setSearchTerm] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [resolvedHoursMap, setResolvedHoursMap] = useState<Map<string, Record<string, number>>>(
    new Map()
  );

  // Compute all dates in range
  const dates = useMemo(() => {
    if (!bill) return [];
    return getDatesBetween(bill.billing_period_start, bill.billing_period_end);
  }, [bill?.billing_period_start, bill?.billing_period_end]);

  // Resolve daily hours (fetch punches/attendance if missing on legacy items)
  useEffect(() => {
    if (!bill || !isOpen) return;

    let isMounted = true;
    const initialMap = new Map<string, Record<string, number>>();

    let missingAny = false;
    (bill.items || []).forEach((item) => {
      const norm = normalizeEmpCode(item.emp_code);
      if (item.daily_hours && Object.keys(item.daily_hours).length > 0) {
        initialMap.set(norm, item.daily_hours);
      } else {
        missingAny = true;
      }
    });

    setResolvedHoursMap(initialMap);

    if (!missingAny) {
      setIsLoading(false);
      return;
    }

    // Resolve missing daily hours from biometric punches & nmr_attendance
    const resolveMissingHours = async () => {
      setIsLoading(true);
      try {
        const qStartDT = `${bill.billing_period_start} 00:00:00`;
        const qEndDT = `${bill.billing_period_end} 23:59:59`;

        // 1. Fetch biometric transactions
        let txList: any[] = [];
        try {
          const resp = await fetchVendorTransactions({
            startTime: qStartDT,
            endTime: qEndDT,
            pageSize: 5000,
          });
          txList = resp?.data || [];
        } catch (e) {}

        // 2. Fetch nmr_attendance
        let dbAtt: any[] = [];
        try {
          const { data } = await (supabase as any)
            .from("nmr_attendance")
            .select("*")
            .gte("attendance_date", bill.billing_period_start)
            .lte("attendance_date", bill.billing_period_end);
          if (data) dbAtt = data;
        } catch (e) {}

        // Group punches by employee
        const groupedPunches = new Map<string, Date[]>();
        txList.forEach((tx: any) => {
          const code = String(tx.emp_code || "").trim().toUpperCase();
          if (!code || !tx.punch_time) return;
          const dt = new Date(tx.punch_time);
          if (isNaN(dt.getTime())) return;
          if (!groupedPunches.has(code)) groupedPunches.set(code, []);
          groupedPunches.get(code)!.push(dt);
        });

        const updatedMap = new Map<string, Record<string, number>>(initialMap);
        const updatedItems = [...bill.items];
        let hasChanges = false;

        bill.items.forEach((item, idx) => {
          const norm = normalizeEmpCode(item.emp_code);
          if (updatedMap.has(norm) && Object.keys(updatedMap.get(norm)!).length > 0) {
            return;
          }

          const cleanCode = String(item.emp_code || "").trim();
          const unpadded = !isNaN(Number(cleanCode)) ? String(parseInt(cleanCode, 10)) : cleanCode;
          const padded5 = !isNaN(Number(cleanCode)) ? String(parseInt(cleanCode, 10)).padStart(5, "0") : cleanCode;

          // Check DB attendance rows
          const matchingDbRows = dbAtt.filter(
            (r) => normalizeEmpCode(r.emp_code) === norm
          );

          const hoursByDate: Record<string, number> = {};

          if (matchingDbRows.length > 0) {
            matchingDbRows.forEach((r) => {
              if (r.attendance_date) {
                hoursByDate[r.attendance_date] = Number(r.total_hrs || r.work_hours || 0);
              }
            });
          } else {
            // Biometric punches
            const punches = (
              groupedPunches.get(cleanCode.toUpperCase()) ||
              groupedPunches.get(norm) ||
              groupedPunches.get(unpadded.toUpperCase()) ||
              groupedPunches.get(padded5.toUpperCase()) ||
              []
            ).slice();
            punches.sort((a, b) => a.getTime() - b.getTime());

            const punchesByDate = new Map<string, Date[]>();
            punches.forEach((dt) => {
              const dStr = format(dt, "yyyy-MM-dd");
              if (!punchesByDate.has(dStr)) punchesByDate.set(dStr, []);
              punchesByDate.get(dStr)!.push(dt);
            });

            punchesByDate.forEach((times, dStr) => {
              if (times.length >= 2) {
                const firstIn = times[0];
                const lastOut = times[times.length - 1];
                if (lastOut.getTime() > firstIn.getTime()) {
                  const ms = lastOut.getTime() - firstIn.getTime();
                  const hrs = Math.round((ms / (1000 * 60 * 60)) * 100) / 100;
                  hoursByDate[dStr] = hrs;
                }
              }
            });
          }

          // Fallback if no punches found in date range
          const totalFound = Object.values(hoursByDate).reduce((a, b) => a + b, 0);
          if (totalFound === 0 && item.qty > 0) {
            if (item.billed_dates && item.billed_dates.length > 0) {
              const avg = Math.round((item.qty / item.billed_dates.length) * 100) / 100;
              let running = 0;
              item.billed_dates.forEach((dStr, dIdx) => {
                const h = dIdx === item.billed_dates!.length - 1 ? Math.round((item.qty - running) * 100) / 100 : avg;
                running += h;
                hoursByDate[dStr] = h;
              });
            } else if (dates.length > 0) {
              const daysCount = Math.min(dates.length, Math.ceil(item.qty / 8));
              const perDay = Math.round((item.qty / daysCount) * 100) / 100;
              let running = 0;
              for (let i = 0; i < daysCount; i++) {
                const dStr = dates[i];
                const h = i === daysCount - 1 ? Math.round((item.qty - running) * 100) / 100 : perDay;
                running += h;
                hoursByDate[dStr] = h;
              }
            }
          }

          updatedMap.set(norm, hoursByDate);
          updatedItems[idx] = { ...item, daily_hours: hoursByDate };
          hasChanges = true;
        });

        if (isMounted) {
          setResolvedHoursMap(updatedMap);
        }

        // Silently persist the resolved daily hours so future views are instant
        if (hasChanges && onUpdateBill) {
          const updatedBill = { ...bill, items: updatedItems };
          saveNmrLabourBill(updatedBill)
            .then((saved) => {
              if (isMounted && onUpdateBill) onUpdateBill(saved);
            })
            .catch(() => {});
        }
      } catch (err) {
        console.error("Error resolving missing labour hours:", err);
      } finally {
        if (isMounted) setIsLoading(false);
      }
    };

    resolveMissingHours();

    return () => {
      isMounted = false;
    };
  }, [bill, isOpen, dates]);

  // Filtered Items
  const filteredItems = useMemo(() => {
    if (!bill?.items) return [];
    if (!searchTerm.trim()) return bill.items;
    const term = searchTerm.toLowerCase().trim();
    return bill.items.filter(
      (item) =>
        (item.emp_code || "").toLowerCase().includes(term) ||
        (item.emp_name || "").toLowerCase().includes(term) ||
        (item.description || "").toLowerCase().includes(term)
    );
  }, [bill?.items, searchTerm]);

  // Calculated totals across all items
  const totals = useMemo(() => {
    if (!bill?.items) {
      return { dateTotals: [], totalHours: 0, totalAmount: 0 };
    }

    const dateTotals: number[] = new Array(dates.length).fill(0);
    let totalHours = 0;
    let totalAmount = 0;

    bill.items.forEach((item) => {
      const norm = normalizeEmpCode(item.emp_code);
      const hoursRecord = item.daily_hours || resolvedHoursMap.get(norm) || {};

      let rowHours = 0;
      dates.forEach((d, idx) => {
        const h = Number(hoursRecord[d]) || 0;
        rowHours += h;
        dateTotals[idx] += h;
      });

      const finalRowHours = rowHours > 0 ? rowHours : Number(item.qty) || 0;
      totalHours += finalRowHours;

      const rate = Number(item.rate || item.per_hour_salary || 0);
      const amt = Number(item.amount) || Math.round(finalRowHours * rate * 100) / 100;
      totalAmount += amt;
    });

    return {
      dateTotals: dateTotals.map((t) => Math.round(t * 100) / 100),
      totalHours: Math.round(totalHours * 100) / 100,
      totalAmount: Math.round(totalAmount * 100) / 100,
    };
  }, [bill?.items, dates, resolvedHoursMap]);

  if (!bill) return null;

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-[96vw] xl:max-w-[1520px] max-h-[94vh] flex flex-col p-0 overflow-hidden bg-background border border-border shadow-2xl rounded-xl">
        {/* Authentic Excel Ribbon Header */}
        <div className="bg-[#107c41] text-white px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#0d6535] shadow-xs select-none">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded bg-white/20 text-white flex items-center justify-center border border-white/30 shrink-0">
              <FileSpreadsheet className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <DialogTitle className="text-sm font-bold text-white tracking-tight">
                  Labour Bill Detailed Statement (Excel Sheet View)
                </DialogTitle>
                <Badge className="bg-white/20 text-white border-white/30 text-[10px] font-mono h-4.5 px-1.5">
                  {bill.bill_no}
                </Badge>
                <Badge className="bg-white/10 text-emerald-100 border-white/20 text-[10px] h-4.5 px-1.5">
                  {bill.department}
                </Badge>
              </div>
              <p className="text-[11px] text-emerald-100/90 mt-0.5">
                Subcontractor: <span className="font-semibold text-white">{bill.subcontractor_name}</span>
                {" • "}
                Period: <span className="font-mono font-medium text-white">{formatDateDMY(bill.billing_period_start)} to {formatDateDMY(bill.billing_period_end)}</span>
                {bill.work_order_no && ` • Work Order: ${bill.work_order_no}`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Button
              onClick={() => exportLabourBillToPdf(bill, resolvedHoursMap)}
              className="gap-1.5 text-xs font-semibold bg-white text-rose-700 hover:bg-slate-100 shadow-xs h-7.5 px-2.5 cursor-pointer border border-white/40"
            >
              <FileText className="w-3.5 h-3.5 text-rose-700" />
              Download PDF
            </Button>
            <Button
              onClick={() => exportLabourBillToExcel(bill, resolvedHoursMap)}
              className="gap-1.5 text-xs font-semibold bg-white text-[#107c41] hover:bg-slate-100 shadow-xs h-7.5 px-2.5 cursor-pointer border border-white/40"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-[#107c41]" />
              Download Excel (.xlsx)
            </Button>
            <Button
              variant="ghost"
              size="icon"
              onClick={onClose}
              className="h-7.5 w-7.5 text-white hover:bg-white/20 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </Button>
          </div>
        </div>

        {/* Excel Formula / Toolbar Row */}
        <div className="bg-slate-100 dark:bg-slate-800 border-b border-slate-300 dark:border-slate-700 px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="relative w-64">
            <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              placeholder="Search labour ID or Name..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-8 h-7 text-xs bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-600 rounded"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <div className="flex items-center gap-1 px-2 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700">
              <Users className="w-3 h-3 text-primary" />
              <span className="text-muted-foreground">Labourers:</span>
              <span className="font-bold font-mono text-foreground">{bill.items?.length || 0}</span>
            </div>

            <div className="flex items-center gap-1 px-2 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700">
              <Calendar className="w-3 h-3 text-blue-500" />
              <span className="text-muted-foreground">Dates:</span>
              <span className="font-bold font-mono text-foreground">{dates.length} Days</span>
            </div>

            <div className="flex items-center gap-1 px-2 py-0.5 rounded bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700">
              <Clock className="w-3 h-3 text-amber-500" />
              <span className="text-muted-foreground">Total Hours:</span>
              <span className="font-bold font-mono text-foreground">{totals.totalHours.toLocaleString("en-IN")} Hrs</span>
            </div>

            <div className="flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-700">
              <DollarSign className="w-3 h-3 text-emerald-700 dark:text-emerald-400" />
              <span className="text-emerald-800 dark:text-emerald-300 font-semibold">Total Amount:</span>
              <span className="font-bold font-mono text-emerald-800 dark:text-emerald-300">
                ₹ {totals.totalAmount.toLocaleString("en-IN")}
              </span>
            </div>

            {isLoading && (
              <Badge variant="outline" className="gap-1 text-[10px] h-5 bg-amber-500/10 text-amber-600 border-amber-500/30">
                <RefreshCw className="w-2.5 h-2.5 animate-spin" />
                Syncing hours...
              </Badge>
            )}
          </div>
        </div>

        {/* Real Excel Grid Sheet */}
        <div className="flex-1 overflow-auto p-2.5 bg-slate-100/70 dark:bg-slate-950/50">
          <div className="border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-900 shadow-xs overflow-auto max-h-[calc(94vh-160px)]">
            <table className="text-xs border-collapse w-full border border-slate-300 dark:border-slate-700 select-text">
              {/* Excel Table Header */}
              <thead className="sticky top-0 z-20 bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-100 select-none shadow-xs">
                <tr className="h-8">
                  {/* Frozen Columns on Left */}
                  <th className="sticky left-0 z-30 bg-slate-200 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 px-1 py-1 text-center font-bold w-10 min-w-[40px] text-[11px]">
                    SI.NO
                  </th>
                  <th className="sticky left-[40px] z-30 bg-slate-200 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 px-1.5 py-1 text-center font-bold w-16 min-w-[64px] text-[11px]">
                    EMP ID
                  </th>
                  <th className="sticky left-[104px] z-30 bg-slate-200 dark:bg-slate-800 border-t border-b border-l border-slate-300 dark:border-slate-600 border-r-2 border-r-slate-400 dark:border-r-slate-500 shadow-[2px_0_4px_-1px_rgba(0,0,0,0.1)] px-2 py-1 text-left font-bold min-w-[150px] max-w-[200px] text-[11px]">
                    Name
                  </th>

                  {/* Date Columns */}
                  {dates.map((d) => {
                    const parsed = parseDateString(d);
                    const dateFormatted = parsed ? format(parsed, "dd-MM") : d;
                    const dayName = parsed ? format(parsed, "EEE") : "";
                    const isSunday = dayName.toLowerCase() === "sun";

                    return (
                      <th
                        key={d}
                        className={cn(
                          "border border-slate-300 dark:border-slate-600 px-0.5 py-0.5 text-center font-bold w-11 min-w-[44px] max-w-[48px]",
                          isSunday ? "bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-200" : "bg-slate-200 dark:bg-slate-800"
                        )}
                        title={parsed ? format(parsed, "dd-MM-yyyy (EEEE)") : d}
                      >
                        <div className="text-[10px] font-mono leading-tight">{dateFormatted}</div>
                        <div className={cn("text-[9px] font-semibold uppercase leading-tight", isSunday ? "text-rose-600 dark:text-rose-400" : "text-slate-500 dark:text-slate-400")}>
                          {dayName}
                        </div>
                      </th>
                    );
                  })}

                  {/* Metric Columns */}
                  <th className="border border-slate-300 dark:border-slate-600 px-2 py-1 text-right font-bold w-20 min-w-[70px] text-[11px] bg-slate-200/90 dark:bg-slate-800">
                    Total hours
                  </th>
                  <th className="border border-slate-300 dark:border-slate-600 px-2 py-1 text-right font-bold w-20 min-w-[75px] text-[11px] bg-slate-200/90 dark:bg-slate-800">
                    Amount / hr
                  </th>
                  <th className="border border-slate-300 dark:border-slate-600 px-2 py-1 text-right font-bold text-emerald-800 dark:text-emerald-300 w-24 min-w-[95px] text-[11px] bg-emerald-100/60 dark:bg-emerald-950/40">
                    Total amount
                  </th>
                </tr>
              </thead>

              {/* Excel Table Body */}
              <tbody className="divide-y-0">
                {filteredItems.length === 0 ? (
                  <tr>
                    <td colSpan={dates.length + 6} className="text-center py-10 text-muted-foreground border border-slate-300 dark:border-slate-700">
                      No labour records found matching "{searchTerm}"
                    </td>
                  </tr>
                ) : (
                  filteredItems.map((item, idx) => {
                    const sNo = idx + 1;
                    const empId = item.emp_code || (item.description ? item.description.split(" - ")[0] : "—");
                    const empName = item.emp_name || (item.description ? item.description.split(" - ")[0] : "Labour");

                    const norm = normalizeEmpCode(item.emp_code);
                    const hoursRecord = item.daily_hours || resolvedHoursMap.get(norm) || {};

                    let rowTotalHours = 0;
                    dates.forEach((d) => {
                      rowTotalHours += Number(hoursRecord[d]) || 0;
                    });

                    const finalTotalHours = rowTotalHours > 0 ? Math.round(rowTotalHours * 100) / 100 : (Number(item.qty) || 0);
                    const rate = Number(item.rate || item.per_hour_salary || 0);
                    const amount = Number(item.amount) || Math.round(finalTotalHours * rate * 100) / 100;

                    const isEven = idx % 2 === 0;

                    return (
                      <tr
                        key={item.id || idx}
                        className={cn(
                          "h-7 max-h-7 transition-colors group",
                          isEven ? "bg-white dark:bg-slate-900" : "bg-slate-50/60 dark:bg-slate-850",
                          "hover:bg-blue-50/70 dark:hover:bg-blue-950/40"
                        )}
                      >
                        {/* Frozen SI.NO */}
                        <td className="sticky left-0 z-10 bg-inherit group-hover:bg-blue-50/70 dark:group-hover:bg-blue-950/40 border border-slate-300 dark:border-slate-700 px-1 py-1 text-center text-slate-500 font-mono text-[10px]">
                          {sNo}
                        </td>

                        {/* Frozen EMP ID */}
                        <td className="sticky left-[40px] z-10 bg-inherit group-hover:bg-blue-50/70 dark:group-hover:bg-blue-950/40 border border-slate-300 dark:border-slate-700 px-1.5 py-1 text-center font-mono font-semibold text-slate-700 dark:text-slate-300 text-[11px]">
                          {empId}
                        </td>

                        {/* Frozen Name */}
                        <td className="sticky left-[104px] z-10 bg-inherit group-hover:bg-blue-50/70 dark:group-hover:bg-blue-950/40 border-t border-b border-l border-slate-300 dark:border-slate-700 border-r-2 border-r-slate-400 dark:border-r-slate-500 shadow-[2px_0_4px_-1px_rgba(0,0,0,0.08)] px-2 py-1 text-[11px] truncate">
                          <div className="flex items-center justify-between gap-1 truncate" title={item.designation ? `${empName} (${item.designation})` : empName}>
                            <span className="font-semibold text-slate-800 dark:text-slate-100 truncate">{empName}</span>
                            {item.designation && (
                              <span className="text-[10px] text-slate-500 dark:text-slate-400 shrink-0 font-normal">
                                ({item.designation})
                              </span>
                            )}
                          </div>
                        </td>

                        {/* Daily Date Hours */}
                        {dates.map((d) => {
                          const hrs = Number(hoursRecord[d]) || 0;
                          const hasHours = hrs > 0;
                          const parsed = parseDateString(d);
                          const isSunday = parsed ? format(parsed, "EEE").toLowerCase() === "sun" : false;

                          return (
                            <td
                              key={d}
                              className={cn(
                                "border border-slate-300 dark:border-slate-700 px-0.5 py-1 text-center font-mono text-[11px]",
                                hasHours
                                  ? "bg-emerald-50/60 text-emerald-800 dark:text-emerald-300 font-semibold"
                                  : isSunday
                                  ? "bg-rose-50/40 text-slate-300 dark:bg-rose-950/10 dark:text-slate-600"
                                  : "text-slate-300 dark:text-slate-600"
                              )}
                            >
                              {hasHours ? hrs.toFixed(hrs % 1 === 0 ? 0 : 1) : "—"}
                            </td>
                          );
                        })}

                        {/* Total Hours */}
                        <td className="border border-slate-300 dark:border-slate-700 px-2 py-1 text-right font-mono font-bold text-slate-900 dark:text-slate-100 text-[11px] bg-slate-50/80 dark:bg-slate-800/60">
                          {finalTotalHours.toFixed(finalTotalHours % 1 === 0 ? 0 : 2)}
                        </td>

                        {/* Amount per hours */}
                        <td className="border border-slate-300 dark:border-slate-700 px-2 py-1 text-right font-mono text-slate-600 dark:text-slate-300 text-[11px] bg-slate-50/80 dark:bg-slate-800/60">
                          ₹ {rate.toLocaleString("en-IN")}
                        </td>

                        {/* Total Amount */}
                        <td className="border border-slate-300 dark:border-slate-700 px-2 py-1 text-right font-mono font-bold text-emerald-700 dark:text-emerald-400 text-[11px] bg-emerald-50/40 dark:bg-emerald-950/30">
                          ₹ {amount.toLocaleString("en-IN")}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>

              {/* Table Footer: Totals Row */}
              <tfoot className="sticky bottom-0 z-20 bg-slate-100 dark:bg-slate-800 border-t-2 border-t-slate-400 border-b-2 border-b-slate-900 dark:border-b-slate-100 shadow-md">
                <tr className="h-8 font-bold">
                  <td className="sticky left-0 z-30 bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 px-1 py-1 text-center font-bold text-[10px] text-slate-700 dark:text-slate-200">
                    TOTAL
                  </td>
                  <td className="sticky left-[40px] z-30 bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 px-1.5 py-1 text-center font-mono text-[11px] text-slate-500">
                    —
                  </td>
                  <td className="sticky left-[104px] z-30 bg-slate-100 dark:bg-slate-800 border-t border-b border-l border-slate-300 dark:border-slate-600 border-r-2 border-r-slate-400 dark:border-r-slate-500 shadow-[2px_0_4px_-1px_rgba(0,0,0,0.1)] px-2 py-1 text-[11px] text-slate-800 dark:text-slate-100">
                    {filteredItems.length} Labourers
                  </td>

                  {/* Date column totals */}
                  {dates.map((d, dIdx) => {
                    const dateSum = totals.dateTotals[dIdx] || 0;
                    return (
                      <td
                        key={d}
                        className={cn(
                          "border border-slate-300 dark:border-slate-600 px-0.5 py-1 text-center font-mono text-[11px]",
                          dateSum > 0 ? "text-slate-900 dark:text-slate-100 font-bold" : "text-slate-400 dark:text-slate-500 font-normal"
                        )}
                      >
                        {dateSum > 0 ? dateSum.toFixed(dateSum % 1 === 0 ? 0 : 1) : "—"}
                      </td>
                    );
                  })}

                  <td className="border border-slate-300 dark:border-slate-600 px-2 py-1 text-right font-mono text-[11px] font-bold text-slate-900 dark:text-slate-100 bg-slate-200/70 dark:bg-slate-700">
                    {totals.totalHours.toLocaleString("en-IN")}
                  </td>

                  <td className="border border-slate-300 dark:border-slate-600 px-2 py-1 text-center font-mono text-[11px] text-slate-500 bg-slate-200/70 dark:bg-slate-700">
                    —
                  </td>

                  <td className="border border-slate-300 dark:border-slate-600 px-2 py-1 text-right font-mono text-xs font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-100/60 dark:bg-emerald-950/50">
                    ₹ {totals.totalAmount.toLocaleString("en-IN")}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>

        {/* Footer Status Bar */}
        <div className="bg-slate-100 dark:bg-slate-900 border-t border-slate-300 dark:border-slate-700 px-3 py-2 flex items-center justify-between text-xs">
          <div className="text-[11px] text-muted-foreground flex items-center gap-1.5">
            <span>Showing <b className="text-foreground">{filteredItems.length}</b> of <b className="text-foreground">{bill.items?.length || 0}</b> labourers</span>
            <span>•</span>
            <span><b className="text-foreground">{dates.length}</b> calendar dates ({formatDateDMY(bill.billing_period_start)} to {formatDateDMY(bill.billing_period_end)})</span>
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={onClose}
              className="text-xs h-7 px-3 cursor-pointer"
            >
              Close
            </Button>
            <Button
              size="sm"
              onClick={() => exportLabourBillToPdf(bill, resolvedHoursMap)}
              className="gap-1.5 text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white shadow-xs h-7 px-3 cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" />
              Download PDF
            </Button>
            <Button
              size="sm"
              onClick={() => exportLabourBillToExcel(bill, resolvedHoursMap)}
              className="gap-1.5 text-xs font-semibold bg-[#107c41] hover:bg-[#0d6535] text-white shadow-xs h-7 px-3 cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Download Excel (.xlsx)
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
