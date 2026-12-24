import * as XLSX from "xlsx-js-style";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { getCompanyLogoDataUrl, getCompanyLogoUrl } from "@/lib/company-settings";
import { format } from "date-fns";

export interface DeductionExportRecord {
  sno: number;
  emp_code: string;
  emp_name: string;
  designation: string;
  department_name: string;
  paid_days: number;
  lop_days: number;
  gross_salary: number;
  epf_amt: number;
  esi_amt: number;
  ptax_amt: number;
  advance_amt: number;
  others_amt: number;
  it_amt: number;
  total_deductions: number;
  net_salary: number;
  status: string;
}

export type DeductionTypeKey = "epf" | "esi" | "ptax" | "advance" | "it" | "others" | "all";

export interface DeductionCategoryDef {
  key: DeductionTypeKey;
  label: string;
  description: string;
  getValue: (r: any) => number;
}

export const DEDUCTION_CATEGORIES: DeductionCategoryDef[] = [
  {
    key: "epf",
    label: "EPF (Employee Provident Fund)",
    description: "Statutory employee PF deduction (12%)",
    getValue: (r) => Number(r.epf_amt || r.pf_amount || r.deductions_snapshot?.["EPF"] || 0),
  },
  {
    key: "esi",
    label: "ESI (Employee State Insurance)",
    description: "Statutory health insurance deduction",
    getValue: (r) => Number(r.esi_amt || r.deductions_snapshot?.["ESI"] || 0),
  },
  {
    key: "ptax",
    label: "Professional Tax (PT)",
    description: "State professional tax slab deduction",
    getValue: (r) => Number(r.ptax_amt || r.tax_amount || r.deductions_snapshot?.["Professional Tax"] || 0),
  },
  {
    key: "advance",
    label: "Advance / Loan Recovery",
    description: "Monthly loan EMI & salary advance recovery",
    getValue: (r) => Number(r.advance_amt || r.deductions_snapshot?.["Advance"] || 0),
  },
  {
    key: "it",
    label: "Income Tax (TDS / IT)",
    description: "Monthly tax deduction at source",
    getValue: (r) => Number(r.it_amt || r.deductions_snapshot?.["IT"] || 0),
  },
  {
    key: "others",
    label: "Other Deductions",
    description: "Voluntary and miscellaneous company deductions",
    getValue: (r) => Number(r.others_amt || r.other_deductions || r.deductions_snapshot?.["Others"] || 0),
  },
  {
    key: "all",
    label: "All Deductions (Consolidated)",
    description: "Complete deduction register across all heads",
    getValue: (r) => {
      const epf = Number(r.epf_amt || r.pf_amount || r.deductions_snapshot?.["EPF"] || 0);
      const esi = Number(r.esi_amt || r.deductions_snapshot?.["ESI"] || 0);
      const ptax = Number(r.ptax_amt || r.tax_amount || r.deductions_snapshot?.["Professional Tax"] || 0);
      const adv = Number(r.advance_amt || r.deductions_snapshot?.["Advance"] || 0);
      const it = Number(r.it_amt || r.deductions_snapshot?.["IT"] || 0);
      const oth = Number(r.others_amt || r.other_deductions || r.deductions_snapshot?.["Others"] || 0);
      const explicitTotal = Number(r.total_deductions || 0);
      return Math.max(explicitTotal, epf + esi + ptax + adv + it + oth);
    },
  },
];

export function formatReportStatus(status?: string): string {
  if (!status) return "PENDING";
  const s = String(status).toUpperCase();
  if (s === "PAID" || s === "RECORDED" || s === "VALIDATED") return "VALIDATED";
  return s;
}

export function exportDeductionToExcel({
  rows,
  category,
  monthName,
  year,
}: {
  rows: any[];
  category: DeductionCategoryDef;
  monthName: string;
  year: number;
}) {
  const isAll = category.key === "all";

  // Filter records to only those who have deduction > 0 for this category
  const filteredRows = rows.filter((r) => category.getValue(r) > 0);

  const headers = isAll
    ? [
        "S.No",
        "Employee ID",
        "Employee Name",
        "Designation",
        "Department",
        "Paid Days",
        "Gross Salary",
        "EPF (PF)",
        "ESI",
        "Professional Tax",
        "Advance / Loan",
        "Income Tax (IT)",
        "Other Deductions",
        "Net Salary",
        "Status",
      ]
    : [
        "S.No",
        "Employee ID",
        "Employee Name",
        "Designation",
        "Department",
        "Paid Days",
        "Gross Salary",
        `${category.label} (₹)`,
        "Net Salary",
        "Status",
      ];

  const data: any[][] = [headers];

  filteredRows.forEach((r, idx) => {
    const gross = Number(r.gross_salary_num || r.gross_salary || 0);
    const net = Number(r.net_salary_num || r.net_salary || 0);
    const epf = Number(r.epf_amt || r.pf_amount || r.deductions_snapshot?.["EPF"] || 0);
    const esi = Number(r.esi_amt || r.deductions_snapshot?.["ESI"] || 0);
    const ptax = Number(r.ptax_amt || r.tax_amount || r.deductions_snapshot?.["Professional Tax"] || 0);
    const adv = Number(r.advance_amt || r.deductions_snapshot?.["Advance"] || 0);
    const it = Number(r.it_amt || r.deductions_snapshot?.["IT"] || 0);
    const oth = Number(r.others_amt || r.other_deductions || r.deductions_snapshot?.["Others"] || 0);
    const totalDed = Number(r.total_deductions || epf + esi + ptax + adv + it + oth);
    const specificVal = category.getValue(r);

    if (isAll) {
      data.push([
        idx + 1,
        r.emp_code || r.employee_id || "—",
        r.emp_name || r.employee?.full_name || "—",
        r.designation || r.employee?.designation || "—",
        r.department_name || r.employee?.department?.name || "—",
        r.paid_days ?? 0,
        gross,
        epf,
        esi,
        ptax,
        adv,
        it,
        oth,
        net,
        formatReportStatus(r.status_val || r.status),
      ]);
    } else {
      data.push([
        idx + 1,
        r.emp_code || r.employee_id || "—",
        r.emp_name || r.employee?.full_name || "—",
        r.designation || r.employee?.designation || "—",
        r.department_name || r.employee?.department?.name || "—",
        r.paid_days ?? 0,
        gross,
        specificVal,
        net,
        formatReportStatus(r.status_val || r.status),
      ]);
    }
  });

  // Calculate totals
  const totalEmployees = filteredRows.length;
  const totalGross = filteredRows.reduce((s, r) => s + Number(r.gross_salary_num || r.gross_salary || 0), 0);
  const totalNet = filteredRows.reduce((s, r) => s + Number(r.net_salary_num || r.net_salary || 0), 0);
  const totalSpecific = filteredRows.reduce((s, r) => s + category.getValue(r), 0);

  if (isAll) {
    const totalEPF = filteredRows.reduce((s, r) => s + Number(r.epf_amt || r.pf_amount || r.deductions_snapshot?.["EPF"] || 0), 0);
    const totalESI = filteredRows.reduce((s, r) => s + Number(r.esi_amt || r.deductions_snapshot?.["ESI"] || 0), 0);
    const totalPT = filteredRows.reduce((s, r) => s + Number(r.ptax_amt || r.tax_amount || r.deductions_snapshot?.["Professional Tax"] || 0), 0);
    const totalAdv = filteredRows.reduce((s, r) => s + Number(r.advance_amt || r.deductions_snapshot?.["Advance"] || 0), 0);
    const totalIT = filteredRows.reduce((s, r) => s + Number(r.it_amt || r.deductions_snapshot?.["IT"] || 0), 0);
    const totalOth = filteredRows.reduce((s, r) => s + Number(r.others_amt || r.other_deductions || r.deductions_snapshot?.["Others"] || 0), 0);
    const totalAllDed = filteredRows.reduce((s, r) => s + Number(r.total_deductions || 0), 0);

    data.push([
      "Total",
      "",
      `${totalEmployees} Employees`,
      "",
      "",
      "",
      totalGross,
      totalEPF,
      totalESI,
      totalPT,
      totalAdv,
      totalIT,
      totalOth,
      totalNet,
      "",
    ]);
  } else {
    data.push([
      "Total",
      "",
      `${totalEmployees} Employees`,
      "",
      "",
      "",
      totalGross,
      totalSpecific,
      totalNet,
      "",
    ]);
  }

  // Create sheet
  const ws = XLSX.utils.aoa_to_sheet(data);

  // Column widths
  const colWidths = headers.map((h, i) => {
    let max = h.length;
    for (let r = 0; r < data.length; r++) {
      const val = data[r][i] ? String(data[r][i]) : "";
      if (val.length > max) max = val.length;
    }
    return { wch: Math.min(35, Math.max(10, max + 3)) };
  });
  ws["!cols"] = colWidths;

  // Header styles (corporate navy `#1E3A8A`)
  for (let c = 0; c < headers.length; c++) {
    const ref = XLSX.utils.encode_cell({ r: 0, c });
    if (ws[ref]) {
      ws[ref].s = {
        font: { bold: true, color: { rgb: "FFFFFF" }, sz: 10, name: "Calibri" },
        fill: { fgColor: { rgb: "1E3A8A" } },
        alignment: { horizontal: "center", vertical: "center", wrapText: true },
        border: {
          top: { style: "thin", color: { rgb: "CBD5E1" } },
          bottom: { style: "medium", color: { rgb: "0F172A" } },
          left: { style: "thin", color: { rgb: "CBD5E1" } },
          right: { style: "thin", color: { rgb: "CBD5E1" } },
        },
      };
    }
  }

  // Data rows styles
  for (let r = 1; r < data.length - 1; r++) {
    const isEven = r % 2 === 0;
    const bgRgb = isEven ? "F8FAFC" : "FFFFFF";

    for (let c = 0; c < headers.length; c++) {
      const ref = XLSX.utils.encode_cell({ r, c });
      if (!ws[ref]) continue;

      const isNum = typeof data[r][c] === "number";
      const isCenter = c === 0 || c === 1 || c === 5 || c === headers.length - 1;

      ws[ref].s = {
        font: { sz: 9, name: "Calibri" },
        fill: { fgColor: { rgb: bgRgb } },
        alignment: {
          horizontal: isCenter ? "center" : isNum ? "right" : "left",
          vertical: "center",
        },
        border: {
          top: { style: "thin", color: { rgb: "E2E8F0" } },
          bottom: { style: "thin", color: { rgb: "E2E8F0" } },
          left: { style: "thin", color: { rgb: "E2E8F0" } },
          right: { style: "thin", color: { rgb: "E2E8F0" } },
        },
      };

      if (isNum && c >= 6) {
        ws[ref].z = "#,##0.00";
      }
    }
  }

  // Total row styling
  const lastRowIdx = data.length - 1;
  for (let c = 0; c < headers.length; c++) {
    const ref = XLSX.utils.encode_cell({ r: lastRowIdx, c });
    if (!ws[ref]) continue;

    const isNum = typeof data[lastRowIdx][c] === "number";

    ws[ref].s = {
      font: { bold: true, sz: 10, color: { rgb: "0F172A" }, name: "Calibri" },
      fill: { fgColor: { rgb: "F1F5F9" } },
      alignment: {
        horizontal: c === 0 || c === 2 ? "left" : isNum ? "right" : "center",
        vertical: "center",
      },
      border: {
        top: { style: "medium", color: { rgb: "0F172A" } },
        bottom: { style: "double", color: { rgb: "0F172A" } },
        left: { style: "thin", color: { rgb: "CBD5E1" } },
        right: { style: "thin", color: { rgb: "CBD5E1" } },
      },
    };

    if (isNum) {
      ws[ref].z = "#,##0.00";
    }
  }

  const wb = XLSX.utils.book_new();
  const safeSheetName = category.label.substring(0, 31).replace(/[\/\\?*[\]]/g, "_");
  XLSX.utils.book_append_sheet(wb, ws, safeSheetName);

  const filePrefix = category.key === "all" ? "All_Deductions" : category.key.toUpperCase();
  const fileName = `${filePrefix}_Deduction_Report_${monthName}_${year}.xlsx`;
  XLSX.writeFile(wb, fileName);
}

export async function exportDeductionToPdf({
  rows,
  category,
  monthName,
  year,
}: {
  rows: any[];
  category: DeductionCategoryDef;
  monthName: string;
  year: number;
}) {
  const isAll = category.key === "all";

  // Filter records to only those who have deduction > 0 for this category
  const filteredRows = rows.filter((r) => category.getValue(r) > 0);

  // Landscape A4 (or A3 for All Deductions with many columns)
  const doc = new jsPDF({ orientation: "landscape", format: isAll ? "a3" : "a4" });

  const headers = isAll
    ? [
        "S.No",
        "Emp ID",
        "Name",
        "Designation",
        "Department",
        "Paid",
        "Gross",
        "EPF",
        "ESI",
        "Prof Tax",
        "Advance",
        "IT",
        "Others",
        "Net Salary",
        "Status",
      ]
    : [
        "S.No",
        "Emp ID",
        "Name",
        "Designation",
        "Department",
        "Paid",
        "Gross Salary",
        `${category.label} (INR)`,
        "Net Salary",
        "Status",
      ];

  const tableData = filteredRows.map((r, idx) => {
    const gross = Math.round(Number(r.gross_salary_num || r.gross_salary || 0)).toLocaleString("en-IN");
    const net = Math.round(Number(r.net_salary_num || r.net_salary || 0)).toLocaleString("en-IN");
    const epf = Math.round(Number(r.epf_amt || r.pf_amount || r.deductions_snapshot?.["EPF"] || 0)).toLocaleString("en-IN");
    const esi = Math.round(Number(r.esi_amt || r.deductions_snapshot?.["ESI"] || 0)).toLocaleString("en-IN");
    const ptax = Math.round(Number(r.ptax_amt || r.tax_amount || r.deductions_snapshot?.["Professional Tax"] || 0)).toLocaleString("en-IN");
    const adv = Math.round(Number(r.advance_amt || r.deductions_snapshot?.["Advance"] || 0)).toLocaleString("en-IN");
    const it = Math.round(Number(r.it_amt || r.deductions_snapshot?.["IT"] || 0)).toLocaleString("en-IN");
    const oth = Math.round(Number(r.others_amt || r.other_deductions || r.deductions_snapshot?.["Others"] || 0)).toLocaleString("en-IN");
    const specificVal = Math.round(category.getValue(r)).toLocaleString("en-IN");

    if (isAll) {
      return [
        idx + 1,
        r.emp_code || r.employee_id || "—",
        r.emp_name || r.employee?.full_name || "—",
        r.designation || r.employee?.designation || "—",
        r.department_name || r.employee?.department?.name || "—",
        r.paid_days ?? 0,
        gross,
        epf,
        esi,
        ptax,
        adv,
        it,
        oth,
        net,
        formatReportStatus(r.status_val || r.status),
      ];
    } else {
      return [
        idx + 1,
        r.emp_code || r.employee_id || "—",
        r.emp_name || r.employee?.full_name || "—",
        r.designation || r.employee?.designation || "—",
        r.department_name || r.employee?.department?.name || "—",
        r.paid_days ?? 0,
        gross,
        specificVal,
        net,
        formatReportStatus(r.status_val || r.status),
      ];
    }
  });

  const pageWidth = doc.internal.pageSize.getWidth();

  // Top Accent Bar (Corporate Navy rgb(30, 58, 138))
  doc.setFillColor(30, 58, 138);
  doc.rect(0, 0, pageWidth, 2.5, "F");

  // Load Logo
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
      doc.addImage(img, "PNG", 14, 6, 40, 15);
    }
  } catch (e) {
    // ignore if logo fails
  }

  // Header Titles
  doc.setFontSize(14);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(15, 23, 42);
  doc.text(`${category.label} — Deduction Statement`, 58, 13);

  doc.setFontSize(8.5);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(100, 116, 139);
  doc.text(`Payroll Period: ${monthName} ${year} • Total Deducted Employees: ${filteredRows.length}`, 58, 18.5);

  // Meta Info
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text("Confidential Statutory & Company Deduction Report", pageWidth - 14, 13, { align: "right" });
  doc.text(`Generated: ${format(new Date(), "dd-MMM-yyyy hh:mm a")}`, pageWidth - 14, 18.5, { align: "right" });

  // AutoTable
  autoTable(doc, {
    startY: 25,
    head: [headers],
    body: tableData,
    theme: "striped",
    headStyles: {
      fillColor: [30, 58, 138],
      textColor: [255, 255, 255],
      fontSize: 8,
      fontStyle: "bold",
      halign: "center",
      cellPadding: 2.5,
    },
    bodyStyles: {
      fontSize: 7.5,
      textColor: [30, 41, 59],
      cellPadding: 2,
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      0: { halign: "center", cellWidth: 10 },
      1: { halign: "center", fontStyle: "bold" },
      2: { fontStyle: "bold" },
      5: { halign: "center" },
      6: { halign: "right" },
      7: { halign: "right", fontStyle: "bold" },
      ...(isAll
        ? {
            8: { halign: "right" },
            9: { halign: "right" },
            10: { halign: "right" },
            11: { halign: "right" },
            12: { halign: "right" },
            13: { halign: "right", fontStyle: "bold" },
            14: { halign: "center" },
          }
        : {
            8: { halign: "right", fontStyle: "bold" },
            9: { halign: "center" },
          }),
    },
    margin: { left: 14, right: 14 },
  });

  const finalY = (doc as any).lastAutoTable ? (doc as any).lastAutoTable.finalY + 8 : 180;

  // Totals & KPI Summary Box
  const totalGrossNum = filteredRows.reduce((s, r) => s + Number(r.gross_salary_num || r.gross_salary || 0), 0);
  const totalSpecificNum = filteredRows.reduce((s, r) => s + category.getValue(r), 0);
  const totalNetNum = filteredRows.reduce((s, r) => s + Number(r.net_salary_num || r.net_salary || 0), 0);

  if (finalY < doc.internal.pageSize.getHeight() - 40) {
    doc.setFillColor(241, 245, 249);
    doc.roundedRect(14, finalY, pageWidth - 28, 16, 2, 2, "F");

    doc.setFontSize(8.5);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(30, 58, 138);
    doc.text(`SUMMARY TOTALS (${filteredRows.length} Deducted Employees):`, 20, finalY + 10);

    doc.setFontSize(8);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(51, 65, 85);
    doc.text(
      `Total Gross: INR ${Math.round(totalGrossNum).toLocaleString("en-IN")}   |   Total ${category.label}: INR ${Math.round(totalSpecificNum).toLocaleString("en-IN")}   |   Total Net Payable: INR ${Math.round(totalNetNum).toLocaleString("en-IN")}`,
      115,
      finalY + 10
    );

    // Sign-off line
    const signY = finalY + 28;
    if (signY < doc.internal.pageSize.getHeight() - 15) {
      doc.setFontSize(7.5);
      doc.setFont("helvetica", "bold");
      doc.setTextColor(100, 116, 139);
      doc.text("Prepared by: HR Department", 20, signY);
      doc.text("Verified by: Finance & Accounts", pageWidth / 2, signY, { align: "center" });
      doc.text("Authorized Signatory", pageWidth - 20, signY, { align: "right" });
    }
  }

  const filePrefix = category.key === "all" ? "All_Deductions" : category.key.toUpperCase();
  const fileName = `${filePrefix}_Deduction_Report_${monthName}_${year}.pdf`;
  doc.save(fileName);
}
