import * as XLSX from "xlsx-js-style";
import ExcelJS from "exceljs";
import { getCompanyDisplayName, getCompanyLogoUrl } from "@/lib/company-settings";
import pkg from "file-saver";
const { saveAs } = pkg;
import { format, addDays, isBefore, isSameDay } from "date-fns";
import { requestTableExportPreview } from "@/components/ExportPreviewModal";

export type ExcelColumn<T> = {
  header: string;
  key?: keyof T;
  getValue?: (row: T) => string | number | null | undefined;
};

export function exportRowsToExcel<T extends Record<string, unknown>>(
  rows: T[],
  columns: ExcelColumn<T>[],
  filename: string,
) {
  const finalFilename = filename.endsWith(".xlsx") ? filename : `${filename}.xlsx`;
  const headers = columns.map((c) => c.header);
  const previewRows: (string | number | null | undefined)[][] = rows.map((row) =>
    columns.map((col) => {
      const val = col.getValue ? col.getValue(row) : col.key ? row[col.key] : "";
      if (val == null || val === "") return "";
      return typeof val === "number" ? val : String(val);
    })
  );

  const doDownload = () => {
    const data = rows.map((row) => {
      const obj: Record<string, any> = {};
      for (const col of columns) {
        const val = col.getValue ? col.getValue(row) : col.key ? row[col.key] : "";
        obj[col.header] = val == null || val === "" ? "" : val;
      }
      return obj;
    });

    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Data");
    XLSX.writeFile(wb, finalFilename);
  };

  requestTableExportPreview({
    title: "Excel Export Preview",
    filename: finalFilename,
    sheets: [{ sheetName: "Data", headers, rows: previewRows }],
    onConfirm: doDownload,
  });
}

export function exportTableToExcel(
  data: any[][],
  filename: string,
  sheetName: string = "Data"
) {
  const finalFilename = filename.endsWith(".xlsx") ? filename : `${filename}.xlsx`;
  const headers = (data[0] || []).map((v) => (v == null ? "" : String(v)));
  const previewRows = data.slice(1);

  const doDownload = () => {
    const ws = XLSX.utils.aoa_to_sheet(data);

    // Apply styles and formatting
    const colWidths: { wch: number }[] = [];

    for (let r = 0; r < data.length; r++) {
      for (let c = 0; c < data[r].length; c++) {
        const cellRef = XLSX.utils.encode_cell({ r, c });
        if (!ws[cellRef]) continue;

        const cellVal = data[r][c];
        const valLen = cellVal ? String(cellVal).length : 0;
        if (!colWidths[c] || valLen + 2 > colWidths[c].wch) {
          colWidths[c] = { wch: valLen + 4 };
        }

        const style: any = {
          alignment: { horizontal: "center", vertical: "center", wrapText: true }
        };

        if (r === 0) {
          style.font = { bold: true };
          style.fill = { fgColor: { rgb: "E2E8F0" } }; // Light gray background
        }

        ws[cellRef].s = style;
      }
    }

    ws["!cols"] = colWidths;

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, sheetName.substring(0, 31));
    XLSX.writeFile(wb, finalFilename);
  };

  requestTableExportPreview({
    title: "Excel Export Preview",
    filename: finalFilename,
    sheets: [{ sheetName, headers, rows: previewRows }],
    onConfirm: doDownload,
  });
}

export function exportMultiSheetExcel(
  sheets: { sheetName: string; data: any[][] }[],
  filename: string
) {
  const finalFilename = filename.endsWith(".xlsx") ? filename : `${filename}.xlsx`;
  const nonEmptySheets = sheets.filter((s) => s.data && s.data.length > 0);

  const doDownload = () => {
    const wb = XLSX.utils.book_new();

    nonEmptySheets.forEach(({ sheetName, data }) => {
      const ws = XLSX.utils.aoa_to_sheet(data);
      const colWidths: { wch: number }[] = [];

      for (let r = 0; r < data.length; r++) {
        for (let c = 0; c < data[r].length; c++) {
          const cellRef = XLSX.utils.encode_cell({ r, c });
          if (!ws[cellRef]) continue;

          const cellVal = data[r][c];
          const valLen = cellVal ? String(cellVal).length : 0;
          if (!colWidths[c] || valLen + 2 > colWidths[c].wch) {
            colWidths[c] = { wch: Math.max(valLen + 4, 12) };
          }

          const style: any = {
            alignment: { horizontal: "left", vertical: "center", wrapText: true }
          };

          if (r === 0) {
            style.font = { bold: true };
            style.fill = { fgColor: { rgb: "E2E8F0" } };
            style.alignment = { horizontal: "center", vertical: "center" };
          }

          ws[cellRef].s = style;
        }
      }

      ws["!cols"] = colWidths;
      XLSX.utils.book_append_sheet(wb, ws, sheetName.substring(0, 31));
    });

    XLSX.writeFile(wb, finalFilename);
  };

  requestTableExportPreview({
    title: "Excel Export Preview",
    filename: finalFilename,
    sheets: nonEmptySheets.map((s) => ({
      sheetName: s.sheetName,
      headers: (s.data[0] || []).map((v) => (v == null ? "" : String(v))),
      rows: s.data.slice(1),
    })),
    onConfirm: doDownload,
  });
}

export async function parseExcelToRows(file: File): Promise<Record<string, string>[]> {
  const buffer = await file.arrayBuffer();
  const wb = XLSX.read(buffer, { type: "array" });
  const sheetName = wb.SheetNames[0];
  if (!sheetName) return [];

  const sheet = wb.Sheets[sheetName];
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "" });

  return rows.map((row: any) => {
    const normalized: Record<string, string> = {};
    for (const [key, value] of Object.entries(row)) {
      normalized[normalizeHeader(key)] = String(value ?? "").trim();
    }
    return normalized;
  });
}

function normalizeHeader(header: string): string {
  return header.trim().toLowerCase().replace(/\s+/g, " ");
}

export function pickField(row: Record<string, string>, ...keys: string[]): string {
  for (const key of keys) {
    const val = row[normalizeHeader(key)];
    if (val) return val;
  }
  return "";
}

// ─────────────────────────────────────────────────────────────
// Payroll Export to Excel (styled, bold headers, proper widths)
// ─────────────────────────────────────────────────────────────
export type PayrollExportRow = {
  sno: number;
  employee_id: string;
  employee_name: string;
  designation: string;
  department: string;
  paid_days: number;
  lop_days: number;
  hd?: number;
  cl?: number;
  sl?: number;
  el?: number;
  co?: number;
  od?: number;
  basic: number;
  hra: number;
  medical: number;
  travel: number;
  special: number;
  ot?: number;
  pli?: number;
  gross_salary: number;
  pf: number;
  esi: number;
  professional_tax: number;
  advance: number;
  others: number;
  it?: number;
  total_deductions: number;
  net_salary: number;
  status: string;
};

export function exportPayrollToExcel(
  rows: PayrollExportRow[],
  sheetTitle: string,
  filename: string,
  isStaff: boolean = false,
) {
  // Define headers with dedicated columns for each leave type
  const headers = [
    "S.No",
    "Employee ID",
    "Employee Name",
    "Designation",
    "Department",
    "Paid Days",
    "LOP Days",
    "CL",
    "SL",
    "EL",
    "CO",
    "HD",
    "OD",
    "Basic Salary",
    "HRA",
    "Medical Allowance",
    "Travel Allowance",
    "Special Allowance",
    ...(isStaff ? ["PLI"] : []),
    "Gross Salary",
    "PF (EPF)",
    "ESI",
    "Professional Tax",
    "Advance",
    "Others",
    "IT",
    "Total Deductions",
    "Net Salary",
    "Status",
  ];

  // Build data array (header + rows)
  const data: any[][] = [headers];

  rows.forEach((r) => {
    data.push([
      r.sno,
      r.employee_id,
      r.employee_name,
      r.designation,
      r.department,
      r.paid_days,
      r.lop_days,
      r.cl ?? 0,
      r.sl ?? 0,
      r.el ?? 0,
      r.co ?? 0,
      r.hd ?? 0,
      r.od ?? 0,
      r.basic,
      r.hra,
      r.medical,
      r.travel,
      r.special,
      ...(isStaff ? [r.pli ?? r.ot ?? 0] : []),
      r.gross_salary,
      r.pf,
      r.esi,
      r.professional_tax,
      r.advance,
      r.others,
      r.it ?? 0,
      r.total_deductions,
      r.net_salary,
      r.status,
    ]);
  });

  // Calculate Totals for Summary & Executive Dashboard
  const totalEmployees = rows.length;
  const totalPaidDays = rows.reduce((s, r) => s + (Number(r.paid_days) || 0), 0);
  const totalLopDays = rows.reduce((s, r) => s + (Number(r.lop_days) || 0), 0);
  const totalCL = rows.reduce((s, r) => s + (Number(r.cl) || 0), 0);
  const totalSL = rows.reduce((s, r) => s + (Number(r.sl) || 0), 0);
  const totalEL = rows.reduce((s, r) => s + (Number(r.el) || 0), 0);
  const totalCO = rows.reduce((s, r) => s + (Number(r.co) || 0), 0);
  const totalHD = rows.reduce((s, r) => s + (Number(r.hd) || 0), 0);
  const totalOD = rows.reduce((s, r) => s + (Number(r.od) || 0), 0);
  const totalLeaves = totalCL + totalSL + totalEL + totalCO + totalHD + totalOD;

  const totalBasic = rows.reduce((s, r) => s + (Number(r.basic) || 0), 0);
  const totalHRA = rows.reduce((s, r) => s + (Number(r.hra) || 0), 0);
  const totalMedical = rows.reduce((s, r) => s + (Number(r.medical) || 0), 0);
  const totalTravel = rows.reduce((s, r) => s + (Number(r.travel) || 0), 0);
  const totalSpecial = rows.reduce((s, r) => s + (Number(r.special) || 0), 0);
  const totalOTPLI = rows.reduce((s, r) => s + (Number(isStaff ? (r.pli ?? r.ot ?? 0) : (r.ot ?? 0)) || 0), 0);
  const totalGross = rows.reduce((s, r) => s + (Number(r.gross_salary) || 0), 0);

  const totalPF = rows.reduce((s, r) => s + (Number(r.pf) || 0), 0);
  const totalESI = rows.reduce((s, r) => s + (Number(r.esi) || 0), 0);
  const totalPT = rows.reduce((s, r) => s + (Number(r.professional_tax) || 0), 0);
  const totalAdvance = rows.reduce((s, r) => s + (Number(r.advance) || 0), 0);
  const totalOthers = rows.reduce((s, r) => s + (Number(r.others) || 0), 0);
  const totalIT = rows.reduce((s, r) => s + (Number(r.it) || 0), 0);
  const totalDeductions = rows.reduce((s, r) => s + (Number(r.total_deductions) || 0), 0);
  const totalNet = rows.reduce((s, r) => s + (Number(r.net_salary) || 0), 0);
  const avgNet = totalEmployees > 0 ? Math.round(totalNet / totalEmployees) : 0;

  // Main Table Summary Total Row
  data.push([
    "Total",
    "",
    `${totalEmployees} Employees`,
    "",
    "",
    totalPaidDays,
    totalLopDays,
    totalCL,
    totalSL,
    totalEL,
    totalCO,
    totalHD,
    totalOD,
    totalBasic,
    totalHRA,
    totalMedical,
    totalTravel,
    totalSpecial,
    ...(isStaff ? [totalOTPLI] : []),
    totalGross,
    totalPF,
    totalESI,
    totalPT,
    totalAdvance,
    totalOthers,
    totalIT,
    totalDeductions,
    totalNet,
    "",
  ]);

  // Executive Dashboard Section Below Main Table
  const createEmptyRow = () => new Array(headers.length).fill("");

  // Spacers after table total row
  data.push(createEmptyRow()); // row rows.length + 2
  data.push(createEmptyRow()); // row rows.length + 3

  // Title Banner
  const bannerTitleRow = data.length; // row rows.length + 4
  const bannerTitleArr = createEmptyRow();
  bannerTitleArr[1] = "PAYROLL EXECUTIVE SUMMARY & DISBURSEMENT RECONCILIATION";
  data.push(bannerTitleArr);

  // Subtitle Banner
  const bannerSubtitleRow = data.length; // row rows.length + 5
  const bannerSubtitleArr = createEmptyRow();
  bannerSubtitleArr[1] = `Payroll Period: ${sheetTitle.toUpperCase()}   |   Total Workforce: ${totalEmployees} Staff   |   Disbursement Mode: Direct Bank Transfer (INR ₹)`;
  data.push(bannerSubtitleArr);

  // Spacer between banner and cards
  data.push(createEmptyRow()); // row rows.length + 6

  // Cards Header Row
  const cardsHeaderRow = data.length; // row rows.length + 7
  const cardsHeaderArr = createEmptyRow();
  cardsHeaderArr[1] = "ATTENDANCE & LEAVES BREAKDOWN";
  cardsHeaderArr[7] = "EARNINGS BREAKDOWN";
  cardsHeaderArr[14] = "DEDUCTIONS BREAKDOWN";
  cardsHeaderArr[21] = "NET DISBURSEMENT RECONCILIATION";
  data.push(cardsHeaderArr);

  // Card items definition (10 rows)
  type CardItem = {
    label: string;
    value: string | number;
    isCurr?: boolean;
    isDays?: boolean;
    isCount?: boolean;
    isStatus?: boolean;
    color?: string;
    bg?: string;
    bold?: boolean;
    borderTop?: any;
    borderBottom?: any;
  };

  const card1Items: CardItem[] = [
    { label: "Total Active Staff", value: `${totalEmployees} Employees`, bold: true, bg: "F8FAFC", color: "1E293B" },
    { label: "Total Effective Paid Days", value: totalPaidDays, isDays: true, bold: true, bg: "ECFDF5", color: "065F46" },
    { label: "Total Loss of Pay (LOP Days)", value: totalLopDays, isDays: true, bold: true, bg: "FFE4E6", color: "BE123C" },
    { label: "Casual Leave (CL)", value: totalCL, isDays: true, bold: totalCL > 0, bg: "E0F2FE", color: "0369A1" },
    { label: "Sick Leave (SL)", value: totalSL, isDays: true, bold: totalSL > 0, bg: "FEF3C7", color: "B45309" },
    { label: "Earned Leave (EL)", value: totalEL, isDays: true, bold: totalEL > 0, bg: "E0E7FF", color: "4338CA" },
    { label: "Compensatory Off (CO)", value: totalCO, isDays: true, bold: totalCO > 0, bg: "CCFBF1", color: "0F766E" },
    { label: "Half Day Leave (HD)", value: totalHD, isDays: true, bold: totalHD > 0, bg: "FEF9C3", color: "A16207" },
    { label: "On Duty (OD)", value: totalOD, isDays: true, bold: totalOD > 0, bg: "F3E8FF", color: "7E22CE" },
    {
      label: "TOTAL RECORDED LEAVES",
      value: totalLeaves,
      isDays: true,
      bold: true,
      bg: "F1F5F9",
      color: "0F172A",
      borderTop: { style: "medium", color: { rgb: "0F172A" } },
      borderBottom: { style: "double", color: { rgb: "0F172A" } },
    },
  ];

  const card2Items: CardItem[] = [
    { label: "Basic Salary", value: totalBasic, isCurr: true, bg: "F8FAFC", color: "1E293B" },
    { label: "House Rent Allowance (HRA)", value: totalHRA, isCurr: true, bg: "F1F5F9", color: "1E293B" },
    { label: "Medical Allowance", value: totalMedical, isCurr: true, bg: "F8FAFC", color: "1E293B" },
    { label: "Travel Allowance", value: totalTravel, isCurr: true, bg: "F1F5F9", color: "1E293B" },
    { label: "Special Allowance", value: totalSpecial, isCurr: true, bg: "F8FAFC", color: "1E293B" },
    { label: isStaff ? "Performance Incentive (PLI)" : "Overtime Allowance (OT)", value: totalOTPLI, isCurr: true, bg: "F1F5F9", color: "1E293B" },
    { label: "", value: "", bg: "F8FAFC" },
    { label: "", value: "", bg: "F1F5F9" },
    { label: "", value: "", bg: "F8FAFC" },
    {
      label: "TOTAL GROSS SALARY",
      value: totalGross,
      isCurr: true,
      bold: true,
      bg: "EFF6FF",
      color: "1D4ED8",
      borderTop: { style: "medium", color: { rgb: "1D4ED8" } },
      borderBottom: { style: "double", color: { rgb: "1D4ED8" } },
    },
  ];

  const card3Items: CardItem[] = [
    { label: "Provident Fund (EPF)", value: totalPF, isCurr: true, bg: "FFF7ED", color: "1E293B" },
    { label: "Employee State Insurance (ESI)", value: totalESI, isCurr: true, bg: "FFEDD5", color: "1E293B" },
    { label: "Professional Tax (PT)", value: totalPT, isCurr: true, bg: "FFF7ED", color: "1E293B" },
    {
      label: "Salary Advance (Loan EMI)",
      value: totalAdvance,
      isCurr: true,
      bold: totalAdvance > 0,
      bg: totalAdvance > 0 ? "FEE2E2" : "FFEDD5",
      color: totalAdvance > 0 ? "991B1B" : "1E293B",
    },
    { label: "Income Tax (TDS / IT)", value: totalIT, isCurr: true, bg: "FFF7ED", color: "1E293B" },
    { label: "Other Deductions", value: totalOthers, isCurr: true, bg: "FFEDD5", color: "1E293B" },
    { label: "", value: "", bg: "FFF7ED" },
    { label: "", value: "", bg: "FFEDD5" },
    { label: "", value: "", bg: "FFF7ED" },
    {
      label: "TOTAL DEDUCTIONS",
      value: totalDeductions,
      isCurr: true,
      bold: true,
      bg: "FFF1F2",
      color: "BE123C",
      borderTop: { style: "medium", color: { rgb: "BE123C" } },
      borderBottom: { style: "double", color: { rgb: "BE123C" } },
    },
  ];

  const card4Items: CardItem[] = [
    { label: "Total Active Workforce", value: `${totalEmployees} Employees`, bold: true, bg: "F8FAFC", color: "1E293B" },
    { label: "Total Gross Earnings (+)", value: totalGross, isCurr: true, bold: true, bg: "EFF6FF", color: "1D4ED8" },
    { label: "Total Statutory Deductions (-)", value: totalDeductions, isCurr: true, bold: true, bg: "FFF1F2", color: "BE123C" },
    { label: "Net Disbursable Amount", value: totalNet, isCurr: true, bold: true, bg: "F0FDF4", color: "15803D" },
    { label: "Average Net Pay / Employee", value: avgNet, isCurr: true, bold: true, bg: "F8FAFC", color: "0F172A" },
    { label: "Total Effective Man-Days", value: `${totalPaidDays} Days`, bold: true, bg: "F8FAFC", color: "0F172A" },
    { label: "Disbursement Audit Status", value: "RECONCILED & BALANCED", isStatus: true, bold: true, bg: "CCFBF1", color: "0F766E" },
    { label: "", value: "", bg: "F8FAFC" },
    { label: "", value: "", bg: "F1F5F9" },
    {
      label: "TOTAL NET PAYABLE",
      value: totalNet,
      isCurr: true,
      bold: true,
      bg: "DCFCE7",
      color: "166534",
      borderTop: { style: "medium", color: { rgb: "166534" } },
      borderBottom: { style: "double", color: { rgb: "166534" } },
    },
  ];

  const cardsStartRow = data.length; // row rows.length + 8
  for (let i = 0; i < 10; i++) {
    const rowArr = createEmptyRow();
    rowArr[1] = card1Items[i].label;
    rowArr[4] = card1Items[i].value;

    rowArr[7] = card2Items[i].label;
    rowArr[11] = card2Items[i].value;

    rowArr[14] = card3Items[i].label;
    rowArr[18] = card3Items[i].value;

    rowArr[21] = card4Items[i].label;
    rowArr[25] = card4Items[i].value;

    data.push(rowArr);
  }

  const ws = XLSX.utils.aoa_to_sheet(data);

  // Setup merges
  const merges: any[] = [
    // Banner Title
    { s: { r: bannerTitleRow, c: 1 }, e: { r: bannerTitleRow, c: 27 } },
    // Banner Subtitle
    { s: { r: bannerSubtitleRow, c: 1 }, e: { r: bannerSubtitleRow, c: 27 } },
    // Card Headers
    { s: { r: cardsHeaderRow, c: 1 }, e: { r: cardsHeaderRow, c: 5 } },
    { s: { r: cardsHeaderRow, c: 7 }, e: { r: cardsHeaderRow, c: 12 } },
    { s: { r: cardsHeaderRow, c: 14 }, e: { r: cardsHeaderRow, c: 19 } },
    { s: { r: cardsHeaderRow, c: 21 }, e: { r: cardsHeaderRow, c: 27 } },
  ];

  for (let i = 0; i < 10; i++) {
    const r = cardsStartRow + i;
    // Card 1
    merges.push({ s: { r, c: 1 }, e: { r, c: 3 } });
    merges.push({ s: { r, c: 4 }, e: { r, c: 5 } });
    // Card 2
    merges.push({ s: { r, c: 7 }, e: { r, c: 10 } });
    merges.push({ s: { r, c: 11 }, e: { r, c: 12 } });
    // Card 3
    merges.push({ s: { r, c: 14 }, e: { r, c: 17 } });
    merges.push({ s: { r, c: 18 }, e: { r, c: 19 } });
    // Card 4
    merges.push({ s: { r, c: 21 }, e: { r, c: 24 } });
    merges.push({ s: { r, c: 25 }, e: { r, c: 27 } });
  }

  ws["!merges"] = merges;

  // Apply styles and formatting for Main Table
  // Currency cols: Basic (13) to Net Salary (27 when isStaff, 26 when !isStaff)
  const netColIdx = isStaff ? 27 : 26;
  const currCols = Array.from({ length: netColIdx - 13 + 1 }, (_, i) => 13 + i);
  for (let r = 0; r <= rows.length + 1; r++) {
    for (let c = 0; c < headers.length; c++) {
      const cellRef = XLSX.utils.encode_cell({ r, c });
      if (!ws[cellRef]) continue;

      const style: any = {
        alignment: { horizontal: "center", vertical: "center" },
        border: {
          top: { style: "thin", color: { rgb: "CBD5E1" } },
          bottom: { style: "thin", color: { rgb: "CBD5E1" } },
          left: { style: "thin", color: { rgb: "CBD5E1" } },
          right: { style: "thin", color: { rgb: "CBD5E1" } }
        }
      };

      if (r === 0) {
        // ONE unique color for the entire header row across all columns: Corporate Deep Navy
        style.font = { bold: true, color: { rgb: "FFFFFF" } };
        style.fill = { fgColor: { rgb: "1E3A8A" } };
        style.border = {
          top: { style: "medium", color: { rgb: "0F172A" } },
          bottom: { style: "medium", color: { rgb: "0F172A" } },
          left: { style: "thin", color: { rgb: "334155" } },
          right: { style: "thin", color: { rgb: "334155" } }
        };
      } else if (r === rows.length + 1) {
        // Summary Total Row
        style.font = { bold: true, color: { rgb: "0F172A" } };
        style.fill = { fgColor: { rgb: "F1F5F9" } };
        style.border = {
          top: { style: "medium", color: { rgb: "0F172A" } },
          bottom: { style: "double", color: { rgb: "0F172A" } },
          left: { style: "thin", color: { rgb: "CBD5E1" } },
          right: { style: "thin", color: { rgb: "CBD5E1" } }
        };
      } else {
        const rowData = rows[r - 1];
        // Apply cell colors for Paid days, LOP days, and all leave types on the data cells:
        if (c === 5) {
          // Paid Days (Mint Green)
          style.fill = { fgColor: { rgb: "ECFDF5" } };
          style.font = { color: { rgb: "065F46" }, bold: Number(rowData?.paid_days || 0) > 0 };
        } else if (c === 6) {
          // LOP Days (Rose/Pink)
          style.fill = { fgColor: { rgb: "FFE4E6" } };
          style.font = { color: { rgb: "BE123C" }, bold: Number(rowData?.lop_days || 0) > 0 };
        } else if (c === 7) {
          // CL (Sky Blue)
          style.fill = { fgColor: { rgb: "E0F2FE" } };
          style.font = { color: { rgb: "0369A1" }, bold: Number(rowData?.cl || 0) > 0 };
        } else if (c === 8) {
          // SL (Amber)
          style.fill = { fgColor: { rgb: "FEF3C7" } };
          style.font = { color: { rgb: "B45309" }, bold: Number(rowData?.sl || 0) > 0 };
        } else if (c === 9) {
          // EL (Indigo)
          style.fill = { fgColor: { rgb: "E0E7FF" } };
          style.font = { color: { rgb: "4338CA" }, bold: Number(rowData?.el || 0) > 0 };
        } else if (c === 10) {
          // CO (Teal)
          style.fill = { fgColor: { rgb: "CCFBF1" } };
          style.font = { color: { rgb: "0F766E" }, bold: Number(rowData?.co || 0) > 0 };
        } else if (c === 11) {
          // HD (Yellow)
          style.fill = { fgColor: { rgb: "FEF9C3" } };
          style.font = { color: { rgb: "A16207" }, bold: Number(rowData?.hd || 0) > 0 };
        } else if (c === 12) {
          // OD (Purple)
          style.fill = { fgColor: { rgb: "F3E8FF" } };
          style.font = { color: { rgb: "7E22CE" }, bold: Number(rowData?.od || 0) > 0 };
        } else if (c === 19) {
          // Gross Salary (Soft Blue)
          style.fill = { fgColor: { rgb: "EFF6FF" } };
          style.font = { bold: true };
        } else if (c === 23 && Number(rowData?.advance || 0) > 0) {
          // Advance (Loan EMI)
          style.fill = { fgColor: { rgb: "FEE2E2" } };
          style.font = { color: { rgb: "991B1B" }, bold: true };
        } else if (c >= 20 && c <= 26) {
          // Deductions (Soft Peach)
          style.fill = { fgColor: { rgb: "FFF7ED" } };
        } else if (c === 27) {
          // Net Salary (Emerald)
          style.fill = { fgColor: { rgb: "DCFCE7" } };
          style.font = { color: { rgb: "166534" }, bold: true };
        }

        if (currCols.includes(c)) {
          ws[cellRef].z = "#,##0";
        }
      }

      if (r === rows.length + 1 && currCols.includes(c)) {
        ws[cellRef].z = "#,##0";
      }

      ws[cellRef].s = style;
    }
  }

  // --- STYLE EXECUTIVE SUMMARY DASHBOARD ---
  // Helper to apply styling and borders across a cell span [cStart .. cEnd]
  const applyRangeStyle = (
    r: number,
    cStart: number,
    cEnd: number,
    style: any,
    numFmt?: string
  ) => {
    for (let c = cStart; c <= cEnd; c++) {
      const cellRef = XLSX.utils.encode_cell({ r, c });
      if (!ws[cellRef]) ws[cellRef] = { v: "", t: "s" };

      const cellStyle = {
        ...style,
        border: {
          top: style.border?.top || { style: "thin", color: { rgb: "CBD5E1" } },
          bottom: style.border?.bottom || { style: "thin", color: { rgb: "CBD5E1" } },
          left: c === cStart ? (style.border?.left || { style: "thin", color: { rgb: "CBD5E1" } }) : undefined,
          right: c === cEnd ? (style.border?.right || { style: "thin", color: { rgb: "CBD5E1" } }) : undefined,
        },
      };
      ws[cellRef].s = cellStyle;
      if (numFmt && typeof ws[cellRef].v === "number") {
        ws[cellRef].z = numFmt;
      }
    }
  };

  // 1. Style Banner Title
  applyRangeStyle(bannerTitleRow, 1, 27, {
    font: { name: "Segoe UI", sz: 12, bold: true, color: { rgb: "FFFFFF" } },
    fill: { fgColor: { rgb: "1E3A8A" } },
    alignment: { horizontal: "center", vertical: "center" },
    border: {
      top: { style: "medium", color: { rgb: "0F172A" } },
      bottom: { style: "thin", color: { rgb: "334155" } },
      left: { style: "medium", color: { rgb: "0F172A" } },
      right: { style: "medium", color: { rgb: "0F172A" } },
    },
  });

  // 2. Style Banner Subtitle
  applyRangeStyle(bannerSubtitleRow, 1, 27, {
    font: { name: "Segoe UI", sz: 9.5, italic: true, bold: true, color: { rgb: "475569" } },
    fill: { fgColor: { rgb: "F1F5F9" } },
    alignment: { horizontal: "center", vertical: "center" },
    border: {
      top: { style: "thin", color: { rgb: "CBD5E1" } },
      bottom: { style: "medium", color: { rgb: "0F172A" } },
      left: { style: "medium", color: { rgb: "0F172A" } },
      right: { style: "medium", color: { rgb: "0F172A" } },
    },
  });

  // 3. Style Card Headers
  applyRangeStyle(cardsHeaderRow, 1, 5, {
    font: { name: "Segoe UI", sz: 10.5, bold: true, color: { rgb: "FFFFFF" } },
    fill: { fgColor: { rgb: "1E3A8A" } },
    alignment: { horizontal: "center", vertical: "center" },
    border: {
      top: { style: "medium", color: { rgb: "0F172A" } },
      bottom: { style: "medium", color: { rgb: "0F172A" } },
      left: { style: "medium", color: { rgb: "0F172A" } },
      right: { style: "medium", color: { rgb: "0F172A" } },
    },
  });

  applyRangeStyle(cardsHeaderRow, 7, 12, {
    font: { name: "Segoe UI", sz: 10.5, bold: true, color: { rgb: "FFFFFF" } },
    fill: { fgColor: { rgb: "312E81" } },
    alignment: { horizontal: "center", vertical: "center" },
    border: {
      top: { style: "medium", color: { rgb: "0F172A" } },
      bottom: { style: "medium", color: { rgb: "0F172A" } },
      left: { style: "medium", color: { rgb: "0F172A" } },
      right: { style: "medium", color: { rgb: "0F172A" } },
    },
  });

  applyRangeStyle(cardsHeaderRow, 14, 19, {
    font: { name: "Segoe UI", sz: 10.5, bold: true, color: { rgb: "FFFFFF" } },
    fill: { fgColor: { rgb: "881337" } },
    alignment: { horizontal: "center", vertical: "center" },
    border: {
      top: { style: "medium", color: { rgb: "0F172A" } },
      bottom: { style: "medium", color: { rgb: "0F172A" } },
      left: { style: "medium", color: { rgb: "0F172A" } },
      right: { style: "medium", color: { rgb: "0F172A" } },
    },
  });

  applyRangeStyle(cardsHeaderRow, 21, 27, {
    font: { name: "Segoe UI", sz: 10.5, bold: true, color: { rgb: "FFFFFF" } },
    fill: { fgColor: { rgb: "065F46" } },
    alignment: { horizontal: "center", vertical: "center" },
    border: {
      top: { style: "medium", color: { rgb: "0F172A" } },
      bottom: { style: "medium", color: { rgb: "0F172A" } },
      left: { style: "medium", color: { rgb: "0F172A" } },
      right: { style: "medium", color: { rgb: "0F172A" } },
    },
  });

  // 4. Style Card Items
  for (let i = 0; i < 10; i++) {
    const r = cardsStartRow + i;

    const styleCardRow = (
      cLabelStart: number,
      cLabelEnd: number,
      cValStart: number,
      cValEnd: number,
      item: CardItem
    ) => {
      const topBorder = item.borderTop || { style: "thin", color: { rgb: "CBD5E1" } };
      const bottomBorder = item.borderBottom || { style: "thin", color: { rgb: "CBD5E1" } };

      // Label styling
      applyRangeStyle(r, cLabelStart, cLabelEnd, {
        font: {
          name: "Segoe UI",
          sz: item.bold ? 10 : 9.5,
          bold: !!item.bold,
          color: { rgb: item.color || "334155" },
        },
        fill: { fgColor: { rgb: item.bg || "FFFFFF" } },
        alignment: { horizontal: "left", vertical: "center" },
        border: {
          top: topBorder,
          bottom: bottomBorder,
          left: { style: "thin", color: { rgb: "94A3B8" } },
          right: { style: "thin", color: { rgb: "CBD5E1" } },
        },
      });

      // Value styling
      const numFmt = item.isCurr ? "#,##0" : item.isDays ? "#,##0.##" : undefined;
      applyRangeStyle(r, cValStart, cValEnd, {
        font: {
          name: "Segoe UI",
          sz: item.bold ? 10 : 9.5,
          bold: !!item.bold,
          color: { rgb: item.color || "0F172A" },
        },
        fill: { fgColor: { rgb: item.bg || "FFFFFF" } },
        alignment: {
          horizontal: item.isStatus ? "center" : typeof item.value === "number" || item.isCount ? "right" : "center",
          vertical: "center",
        },
        border: {
          top: topBorder,
          bottom: bottomBorder,
          left: { style: "thin", color: { rgb: "CBD5E1" } },
          right: { style: "thin", color: { rgb: "94A3B8" } },
        },
      }, numFmt);
    };

    styleCardRow(1, 3, 4, 5, card1Items[i]);
    styleCardRow(7, 10, 11, 12, card2Items[i]);
    styleCardRow(14, 17, 18, 19, card3Items[i]);
    styleCardRow(21, 24, 25, 27, card4Items[i]);
  }

  // Row heights setup
  const rowHeights: any[] = [];
  rowHeights[0] = { hpt: 26 };
  for (let r = 1; r <= rows.length; r++) {
    rowHeights[r] = { hpt: 20 };
  }
  rowHeights[rows.length + 1] = { hpt: 22 };
  rowHeights[rows.length + 2] = { hpt: 14 };
  rowHeights[rows.length + 3] = { hpt: 14 };
  rowHeights[bannerTitleRow] = { hpt: 26 };
  rowHeights[bannerSubtitleRow] = { hpt: 20 };
  rowHeights[cardsHeaderRow - 1] = { hpt: 14 };
  rowHeights[cardsHeaderRow] = { hpt: 24 };
  for (let i = 0; i < 9; i++) {
    rowHeights[cardsStartRow + i] = { hpt: 20 };
  }
  rowHeights[cardsStartRow + 9] = { hpt: 24 };
  ws["!rows"] = rowHeights;

  // Set column widths for proper spacing
  ws["!cols"] = [
    { wch: 6 },    // S.No (0)
    { wch: 14 },   // Employee ID (1)
    { wch: 24 },   // Employee Name (2)
    { wch: 18 },   // Designation (3)
    { wch: 18 },   // Department (4)
    { wch: 10 },   // Paid Days (5)
    { wch: 10 },   // LOP Days (6)
    { wch: 9 },    // CL (7)
    { wch: 9 },    // SL (8)
    { wch: 9 },    // EL (9)
    { wch: 9 },    // CO (10)
    { wch: 9 },    // HD (11)
    { wch: 9 },    // OD (12)
    { wch: 14 },   // Basic Salary (13)
    { wch: 12 },   // HRA (14)
    { wch: 16 },   // Medical Allowance (15)
    { wch: 16 },   // Travel Allowance (16)
    { wch: 16 },   // Special Allowance (17)
    ...(isStaff ? [{ wch: 14 }] : []), // PLI (18 when isStaff)
    { wch: 14 },   // Gross Salary
    { wch: 12 },   // PF (20)
    { wch: 10 },   // ESI (21)
    { wch: 16 },   // Professional Tax (22)
    { wch: 12 },   // Advance (23)
    { wch: 12 },   // Others (24)
    { wch: 12 },   // IT (25)
    { wch: 16 },   // Total Deductions (26)
    { wch: 14 },   // Net Salary (27)
    { wch: 12 },   // Status (28)
  ];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetTitle.substring(0, 31));
  XLSX.writeFile(wb, filename.endsWith(".xlsx") ? filename : `${filename}.xlsx`);
}

// ─────────────────────────────────────────────────────────────
// Attendance Export to Excel (styled, date-grouped sheets)
// ─────────────────────────────────────────────────────────────
export function exportAttendanceToExcel(
  data: Record<string, any>[],
  keys: string[],
  headers: string[],
  dateRange: { from?: Date; to?: Date },
  filename: string,
  filterName: string = ""
) {
  const wb = XLSX.utils.book_new();

  // 1. Generate all dates in the range
  const dates: Date[] = [];
  const start = dateRange.from ? new Date(dateRange.from) : new Date();
  const end = dateRange.to ? new Date(dateRange.to) : new Date(start);
  start.setHours(0, 0, 0, 0);
  end.setHours(0, 0, 0, 0);

  let current = new Date(start);
  while (isBefore(current, end) || isSameDay(current, end)) {
    dates.push(new Date(current));
    current = addDays(current, 1);
  }

  // 2. Group data by date or single sheet if filtered
  const groupedData: Record<string, any[][]> = {};
  
  if (filterName) {
    const safeFilter = filterName.replace(/[\[\]\*:\?\/\\\|]/g, "-").replace(/\s+/g, " ").trim();
    const sheetName = safeFilter.substring(0, 31).trim() || "Attendance";

    groupedData[sheetName] = [];
    data.forEach((row, idx) => {
      const rowValues = keys.map(k => {
        let val = row[k];
        if (typeof val === "boolean") return val ? "Yes" : "No";
        if (val === null || val === undefined) return "—";
        return String(val);
      });
      groupedData[sheetName].push([idx + 1, ...rowValues]);
    });
  } else {
    dates.forEach(d => {
      groupedData[format(d, "dd-MM-yyyy")] = [];
    });

    data.forEach((row) => {
      const checkInStr = row._check_in_full || row._dates || row.check_in;
      let sheetName = "Unknown Date";
      if (checkInStr && checkInStr !== "—") {
        const parts = checkInStr.split(" ");
        if (parts.length >= 1) {
          sheetName = parts[0].replace(/[\/:\\]/g, "-");
        }
      }
      if (!groupedData[sheetName]) {
        groupedData[sheetName] = [];
      }
      
      const rowValues = keys.map(k => {
        let val = row[k];
        if (typeof val === "boolean") return val ? "Yes" : "No";
        if (val === null || val === undefined) return "—";
        return String(val);
      });
      groupedData[sheetName].push([groupedData[sheetName].length + 1, ...rowValues]);
    });
  }

  const finalHeaders = ["S.No", ...headers];

  // 3. Create sheets
  Object.keys(groupedData).forEach(dateStr => {
    const safeSheetName = dateStr.replace(/[\[\]\*:\?\/\\\|]/g, "-").substring(0, 31).trim() || "Data";
    const sheetData = [finalHeaders, ...groupedData[dateStr]];
    const ws = XLSX.utils.aoa_to_sheet(sheetData);

    const colWidths = finalHeaders.map(h => ({ wch: h.length + 5 }));

    for (let r = 0; r < sheetData.length; r++) {
      for (let c = 0; c < finalHeaders.length; c++) {
        const cellRef = XLSX.utils.encode_cell({ r, c });
        if (!ws[cellRef]) continue;

        const cellVal = sheetData[r][c];
        const valLen = cellVal ? String(cellVal).length : 0;
        if (valLen + 2 > colWidths[c].wch) {
          colWidths[c].wch = valLen + 2;
        }

        const style: any = {
          alignment: { horizontal: "center", vertical: "center" }
        };

        if (r === 0) {
          style.font = { bold: true };
          style.fill = { fgColor: { rgb: "F6B26B" } }; // Orange background
        } else {
          const headerName = finalHeaders[c].toLowerCase();
          if (headerName === "check in" || headerName === "check_in") {
            style.font = { color: { rgb: "00B050" } }; // Green
          } else if (headerName === "check out" || headerName === "check_out") {
            style.font = { color: { rgb: "FF0000" } }; // Red
          } else if (headerName === "work hrs") {
            style.font = { color: { rgb: "00B050" } }; // Green
          } else if (headerName === "total hrs") {
            style.font = { color: { rgb: "0070C0" } }; // Blue
          }
        }

        ws[cellRef].s = style;
      }
    }

    ws["!cols"] = colWidths;
    XLSX.utils.book_append_sheet(wb, ws, safeSheetName);
  });

  if (wb.SheetNames.length === 0) {
    const ws = XLSX.utils.aoa_to_sheet([finalHeaders]);
    XLSX.utils.book_append_sheet(wb, ws, "No Data");
  }

  XLSX.writeFile(wb, filename.endsWith(".xlsx") ? filename : `${filename}.xlsx`);
}

// ─────────────────────────────────────────────────────────────
// Detailed Attendance Export (Custom Formatted)
// ─────────────────────────────────────────────────────────────
// ─────────────────────────────────────────────────────────────
const logoBufferCache = new Map<string, ArrayBuffer>();

export async function exportDetailedAttendanceToExcelJS(
  processedEmployees: any[],
  dateRange: { from?: Date; to?: Date },
  filename: string,
  opts?: {
    viewMode?: "attendance" | "working_hours";
  }
) {
  const isWorkingHours = opts?.viewMode === "working_hours";
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(isWorkingHours ? "Working Calendar" : "Attendance Calendar", {
    views: [{ showGridLines: true }],
  });

  const dates: Date[] = [];
  const start = dateRange.from ? new Date(dateRange.from) : new Date();
  const end = dateRange.to ? new Date(dateRange.to) : new Date(start);
  start.setHours(0, 0, 0, 0);
  end.setHours(0, 0, 0, 0);

  let current = new Date(start);
  while (isBefore(current, end) || isSameDay(current, end)) {
    dates.push(new Date(current));
    current = addDays(current, 1);
  }

  // Summary column definitions
  const summaryCols = isWorkingHours
    ? [
        { header: "Total Work Hours", key: "tot_work_hrs", width: 16, headerColor: "FF0F766E", headerBg: "FFCCFBF1", textColor: "FF0F766E", cellBg: "FFF0FDFA" },
      ]
    : [
        { header: "Total Present", key: "tot_present", width: 14, headerColor: "FF15803D", headerBg: "FFDCFCE7", textColor: "FF15803D", cellBg: "FFF0FDF4" },
        { header: "Total Absent", key: "tot_absent", width: 14, headerColor: "FFBE123C", headerBg: "FFFFE4E6", textColor: "FFBE123C", cellBg: "FFFFF1F2" },
        { header: "Total OD", key: "tot_od", width: 12, headerColor: "FF6D28D9", headerBg: "FFEDE9FE", textColor: "FF6D28D9", cellBg: "FFF5F3FF" },
        { header: "Total MP", key: "tot_mp", width: 12, headerColor: "FFC2410C", headerBg: "FFFFEDD5", textColor: "FFC2410C", cellBg: "FFFFF7ED" },
        { header: "Total PERM", key: "tot_perm", width: 13, headerColor: "FF0F766E", headerBg: "FFCCFBF1", textColor: "FF0F766E", cellBg: "FFF0FDFA" },
        { header: "Total HD", key: "tot_hd", width: 12, headerColor: "FFB45309", headerBg: "FFFEF3C7", textColor: "FFB45309", cellBg: "FFFFFBEB" },
        { header: "Other Leaves", key: "tot_leaves", width: 14, headerColor: "FF1D4ED8", headerBg: "FFDBEAFE", textColor: "FF1D4ED8", cellBg: "FFEFF6FF" },
        { header: "Paid Days", key: "paid_days", width: 12, headerColor: "FF065F46", headerBg: "FFD1FAE5", textColor: "FF065F46", cellBg: "FFECFDF5" },
        { header: "LOP Days", key: "lop_days", width: 12, headerColor: "FF9F1239", headerBg: "FFFFE4E6", textColor: "FF9F1239", cellBg: "FFFFF1F2" },
      ];

  // Define columns
  const dateColumns = dates.map((d) => ({
    header: format(d, "dd MMM").toUpperCase(),
    key: format(d, "yyyy-MM-dd"),
    width: 8,
  }));

  const columns = [
    { header: "S.No", key: "sno", width: 6 },
    { header: "Employee Code", key: "emp_code", width: 16 },
    { header: "Employee Name", key: "name", width: 26 },
    { header: "Contractor", key: "contractor", width: 18 },
    { header: "Department", key: "department", width: 20 },
    ...dateColumns,
    ...summaryCols,
  ];
  ws.columns = columns;

  // Insert Logo & Title Row (Row 1)
  ws.spliceRows(1, 1, new Array(columns.length).fill("")); // Empty row 1
  ws.getRow(1).height = 50;

  // Merge cells for logo (Columns A to E)
  ws.mergeCells(1, 1, 1, 5);
  const logoBoxCell = ws.getCell(1, 1);
  logoBoxCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFFFFF" } };
  logoBoxCell.border = {
    top: { style: "thin", color: { argb: "FFCBD5E1" } },
    bottom: { style: "thin", color: { argb: "FFCBD5E1" } },
    left: { style: "thin", color: { argb: "FFCBD5E1" } },
    right: { style: "thin", color: { argb: "FFCBD5E1" } },
  };

  try {
    const logoUrl = getCompanyLogoUrl();
    if (!logoUrl) throw new Error("No company logo uploaded");
    let imageBuffer = logoBufferCache.get(logoUrl);
    if (!imageBuffer) {
      const response = await fetch(logoUrl);
      imageBuffer = await response.arrayBuffer();
      logoBufferCache.set(logoUrl, imageBuffer);
    }
    const logoId = wb.addImage({
      buffer: imageBuffer,
      extension: "png",
    });
    ws.addImage(logoId, {
      tl: { col: 0.15, row: 0.1 },
      ext: { width: 140, height: 42 },
    });
  } catch {
    logoBoxCell.value = getCompanyDisplayName();
    logoBoxCell.font = { name: "Segoe UI", bold: true, size: 16, color: { argb: "FF0A2540" } };
    logoBoxCell.alignment = { horizontal: "center", vertical: "middle" };
  }

  // Merge cells for title (Column F to Last column)
  const totalCols = columns.length;
  if (totalCols >= 6) {
    ws.mergeCells(1, 6, 1, totalCols);
    const titleCell = ws.getCell(1, 6);
    titleCell.value = isWorkingHours
      ? `WORKING CALENDAR REPORT (DAILY WORK HOURS) — ${format(start, "MMMM yyyy").toUpperCase()}`
      : `ATTENDANCE CALENDAR REPORT — ${format(start, "MMMM yyyy").toUpperCase()}`;
    titleCell.font = { name: "Segoe UI", bold: true, size: 13, color: { argb: "FF0F172A" } };
    titleCell.alignment = { horizontal: "center", vertical: "middle" };
    titleCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1F5F9" } };
    titleCell.border = {
      top: { style: "thin", color: { argb: "FFCBD5E1" } },
      bottom: { style: "thin", color: { argb: "FFCBD5E1" } },
      left: { style: "thin", color: { argb: "FFCBD5E1" } },
      right: { style: "thin", color: { argb: "FFCBD5E1" } },
    };
  }

  // Row 2: Headers
  const headerRow = ws.getRow(2);
  headerRow.height = 32;
  headerRow.values = columns.map((c) => c.header);

  headerRow.eachCell((cell, colNumber) => {
    cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    cell.border = {
      top: { style: "thin", color: { argb: "FF94A3B8" } },
      bottom: { style: "medium", color: { argb: "FF64748B" } },
      left: { style: "thin", color: { argb: "FF94A3B8" } },
      right: { style: "thin", color: { argb: "FF94A3B8" } },
    };

    if (colNumber <= 5) {
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE2E8F0" } };
      cell.font = { name: "Segoe UI", size: 10, bold: true, color: { argb: "FF1E293B" } };
    } else if (colNumber <= 5 + dates.length) {
      const dateIdx = colNumber - 6;
      const isSun = dates[dateIdx] && dates[dateIdx].getDay() === 0;
      if (isSun) {
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFEE2E2" } }; // Light red
        cell.font = { name: "Segoe UI", size: 10, bold: true, color: { argb: "FFDC2626" } }; // Red text
      } else {
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } };
        cell.font = { name: "Segoe UI", size: 10, bold: true, color: { argb: "FF334155" } };
      }
    } else {
      const sumIdx = colNumber - 6 - dates.length;
      const sCol = summaryCols[sumIdx];
      if (sCol) {
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: sCol.headerBg } };
        cell.font = { name: "Segoe UI", size: 10, bold: true, color: { argb: sCol.headerColor } };
      }
    }
  });

  // Sort employees by Employee Code numerically or alphabetically
  const sortedEmployees = [...processedEmployees].sort((a, b) => {
    const codeA = String(a.empCode || a.emp_code || a.employee_id || "").trim();
    const codeB = String(b.empCode || b.emp_code || b.employee_id || "").trim();
    const numA = Number(codeA);
    const numB = Number(codeB);
    if (!isNaN(numA) && !isNaN(numB)) {
      return numA - numB;
    }
    return codeA.localeCompare(codeB, undefined, { numeric: true, sensitivity: "base" });
  });

  // Add Data Rows
  let sno = 1;
  sortedEmployees.forEach((emp) => {
    let totPresent = 0;
    let totAbsent = 0;
    let totOD = 0;
    let totMP = 0;
    let totPerm = 0;
    let totHD = 0;
    let totLeaves = 0;
    let lopDays = 0;
    let countedDays = 0;
    let totWorkHrs = 0;

    const rowValues: any = {
      sno: sno++,
      emp_code: emp.empCode || emp.emp_code || emp.employee_id || emp.id || "",
      name: emp.empName || emp.name || "",
      contractor: emp.contractorName || emp.contractor || "Staff",
      department: emp.deptName && emp.deptName !== "—" ? emp.deptName : (emp.department && emp.department !== "—" ? emp.department : "Staff"),
    };

    dates.forEach((d) => {
      const dateStr = format(d, "yyyy-MM-dd");
      let rawStatus = "";
      let cellWorkHrs = 0;

      if (emp.events && emp.events[dateStr]) {
        rawStatus = emp.events[dateStr].status || "";
        cellWorkHrs = Number(emp.events[dateStr].workHrs) || 0;
      } else if (emp.attendance && emp.attendance[dateStr]) {
        rawStatus = emp.attendance[dateStr];
      }

      if (isWorkingHours) {
        totWorkHrs += cellWorkHrs;
        if (cellWorkHrs > 0) {
          rowValues[dateStr] = Math.round(cellWorkHrs * 100) / 100;
        } else if (rawStatus.includes("Week Off") || rawStatus === "WO") {
          rowValues[dateStr] = "WO";
        } else if (rawStatus.includes("Holiday") || rawStatus === "H") {
          rowValues[dateStr] = "H";
        } else {
          rowValues[dateStr] = "—";
        }
      } else {
        let code = "";
        if (rawStatus) {
          const s = String(rawStatus).trim();
          countedDays++;
          if (s.includes("Present & Permission") || s === "P+Perm" || s === "PERM") {
            code = "P+Perm";
            totPresent++;
            totPerm++;
          } else if (s.includes("Present & OD") || s === "P+OD") {
            code = "P+OD";
            totPresent++;
            totOD++;
          } else if (s.includes("Missed Punch") || s === "MP") {
            code = "MP";
            totMP++;
            lopDays += 1;
          } else if (s.includes("Half Day (CO)") || s.includes("Comp Off (Half Day)")) {
            code = "HD(CO)";
            totHD++;
            totLeaves++;
          } else if (s.includes("Half Day (OD)") || s.includes("HD(OD)")) {
            code = "HD(OD)";
            totHD++;
            totOD++;
          } else if (s.startsWith("Half Day (") || s.includes("HD (")) {
            const match = s.match(/Half Day \(([^)]+)\)|HD \(([^)]+)\)/i);
            const subCode = match ? (match[1] || match[2] || "L").toUpperCase() : "L";
            code = `HD(${subCode})`;
            totHD++;
            totLeaves++;
          } else if (s.includes("Half Day") || s === "HD" || s === "partial") {
            code = "HD";
            totHD++;
            lopDays += 0.5;
          } else if (s.includes("Present") || s === "P" || s === "present") {
            code = "P";
            totPresent++;
          } else if (s.includes("Absent") || s === "A" || s === "missing") {
            code = "A";
            totAbsent++;
            lopDays += 1;
          } else if (s.includes("Leave") || s === "L" || s === "CL" || s === "EL" || s === "SL") {
            const match = s.match(/(?:Leave \(([^)]+)\)|(?:CL|SL|EL|PL))/i);
            code = match ? (match[1] || match[0]).toUpperCase() : "L";
            totLeaves++;
          } else if (s.includes("OD") || s === "od") {
            code = "OD";
            totOD++;
          } else if (s.includes("LOP") || s === "lop") {
            code = "LOP";
            totAbsent++;
            lopDays += 1;
          } else {
            code = s;
          }
        }
        rowValues[dateStr] = code;
      }
    });

    if (isWorkingHours) {
      rowValues.tot_work_hrs = Math.round(totWorkHrs * 100) / 100;
    } else {
      rowValues.tot_present = totPresent;
      rowValues.tot_absent = totAbsent;
      rowValues.tot_od = totOD;
      rowValues.tot_mp = totMP;
      rowValues.tot_perm = totPerm;
      rowValues.tot_hd = totHD;
      rowValues.tot_leaves = totLeaves;
      rowValues.paid_days = Math.max(0, Number((countedDays - lopDays).toFixed(1)));
      rowValues.lop_days = Number(lopDays.toFixed(1));
    }

    const row = ws.addRow(rowValues);
    row.height = 22;

    row.eachCell((cell, colNumber) => {
      cell.border = {
        top: { style: "thin", color: { argb: "FFCBD5E1" } },
        bottom: { style: "thin", color: { argb: "FFCBD5E1" } },
        left: { style: "thin", color: { argb: "FFCBD5E1" } },
        right: { style: "thin", color: { argb: "FFCBD5E1" } },
      };

      if (colNumber === 1 || colNumber === 2) {
        cell.alignment = { horizontal: "center", vertical: "middle" };
        cell.font = { name: "Segoe UI", size: 10, bold: colNumber === 2, color: { argb: colNumber === 2 ? "FF0284C7" : "FF64748B" } };
      } else if (colNumber === 3 || colNumber === 4 || colNumber === 5) {
        cell.alignment = { horizontal: "left", vertical: "middle" };
        cell.font = { name: "Segoe UI", size: 10, color: { argb: "FF0F172A" } };
      } else if (colNumber <= 5 + dates.length) {
        const dateIdx = colNumber - 6;
        const isSun = dates[dateIdx] && dates[dateIdx].getDay() === 0;
        cell.alignment = { horizontal: "center", vertical: "middle" };

        if (isWorkingHours) {
          const val = cell.value;
          if (typeof val === "number" && val > 0) {
            cell.font = { name: "Segoe UI", size: 10, bold: true, color: { argb: "FF047857" } };
            cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF0FDF4" } };
          } else if (val === "WO") {
            cell.font = { name: "Segoe UI", size: 9, bold: false, color: { argb: "FF64748B" } };
            cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1F5F9" } };
          } else if (val === "H") {
            cell.font = { name: "Segoe UI", size: 9, bold: true, color: { argb: "FF7C3AED" } };
            cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF5F3FF" } };
          } else {
            cell.font = { name: "Segoe UI", size: 9, color: { argb: "FF94A3B8" } };
            if (isSun) {
              cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFF5F5" } };
            }
          }
        } else {
          const val = String(cell.value || "").trim();
          if (val === "P") {
            cell.font = { name: "Segoe UI", size: 10, bold: true, color: { argb: "FF16A34A" } };
            cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF0FDF4" } };
          } else if (val === "A") {
            cell.font = { name: "Segoe UI", size: 10, bold: true, color: { argb: "FFE11D48" } };
            cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFE4E6" } };
          } else if (val === "HD") {
            cell.font = { name: "Segoe UI", size: 10, bold: true, color: { argb: "FFB45309" } };
            cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFEF3C7" } };
          } else if (val === "P+Perm" || val === "PERM") {
            cell.font = { name: "Segoe UI", size: 9, bold: true, color: { argb: "FF059669" } };
            cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFD1FAE5" } };
          } else if (val === "P+OD") {
            cell.font = { name: "Segoe UI", size: 9, bold: true, color: { argb: "FF7C3AED" } };
            cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEDE9FE" } };
          } else if (val === "MP") {
            cell.font = { name: "Segoe UI", size: 9, bold: true, color: { argb: "FFEA580C" } };
            cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFEDD5" } };
          } else if (val === "L" || val === "CL" || val === "EL" || val === "SL") {
            cell.font = { name: "Segoe UI", size: 10, bold: true, color: { argb: "FF2563EB" } };
            cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFDBEAFE" } };
          } else if (val === "OD") {
            cell.font = { name: "Segoe UI", size: 10, bold: true, color: { argb: "FF7C3AED" } };
            cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEDE9FE" } };
          } else if (val === "LOP") {
            cell.font = { name: "Segoe UI", size: 9, bold: true, color: { argb: "FFBE123C" } };
            cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFE4E6" } };
          } else {
            if (isSun) {
              cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFF5F5" } };
            }
          }
        }
      } else {
        const sumIdx = colNumber - 6 - dates.length;
        const sCol = summaryCols[sumIdx];
        if (sCol) {
          cell.alignment = { horizontal: "center", vertical: "middle" };
          cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: sCol.cellBg } };
          cell.font = { name: "Segoe UI", size: 10, bold: true, color: { argb: sCol.textColor } };
        }
      }
    });
  });

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  saveAs(blob, filename.endsWith(".xlsx") ? filename : `${filename}.xlsx`);
}
export function exportStyledTableToExcel(
  data: any[][],
  filename: string,
  sheetName: string = "Data"
) {
  const ws = XLSX.utils.aoa_to_sheet(data);
  const colWidths: { wch: number }[] = [];
  
  const headers = data.length > 0 ? data[0] : [];

  for (let r = 0; r < data.length; r++) {
    for (let c = 0; c < data[r].length; c++) {
      const cellRef = XLSX.utils.encode_cell({ r, c });
      if (!ws[cellRef]) continue;

      const cellVal = data[r][c];
      const valLen = cellVal ? String(cellVal).length : 0;
      if (!colWidths[c] || valLen + 2 > colWidths[c].wch) {
        colWidths[c] = { wch: valLen + 4 };
      }

      const style: any = {
        alignment: { horizontal: "center", vertical: "center", wrapText: true }
      };

      if (r === 0) {
        style.font = { bold: true };
        style.fill = { fgColor: { rgb: "F6B26B" } }; // Orange background
      } else {
        const headerName = String(headers[c]).toLowerCase();
        if (headerName === "check in" || headerName === "check_in") {
          style.font = { color: { rgb: "00B050" } }; // Green
        } else if (headerName === "check out" || headerName === "check_out") {
          style.font = { color: { rgb: "FF0000" } }; // Red
        } else if (headerName === "work hrs") {
          style.font = { color: { rgb: "00B050" } }; // Green
        } else if (headerName === "total hrs") {
          style.font = { color: { rgb: "0070C0" } }; // Blue
        }
      }

      ws[cellRef].s = style;
    }
  }

  ws["!cols"] = colWidths;

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName.substring(0, 31));
  XLSX.writeFile(wb, filename.endsWith(".xlsx") ? filename : `${filename}.xlsx`);
}

export async function exportBankLedgerToExcelJS(params: {
  rows: any[];
  bankProfile: any | null;
  dateRange?: { from?: Date; to?: Date };
  typeFilter: string;
  statusFilter: string;
  summary: {
    totalOpening: number;
    totalReceipts: number;
    totalPayments: number;
    closingBalance: number;
    reconciledCount?: number;
    pendingCount?: number;
    pendingAmount?: number;
  };
  filename: string;
}) {
  const { rows, bankProfile, summary, filename } = params;
  const wb = new ExcelJS.Workbook();
  wb.creator = "Precast Flow Forge";
  wb.created = new Date();

  const sheetName = bankProfile ? `${bankProfile.bank_name.slice(0, 25)} Ledger` : "Bank Ledger";
  const ws = wb.addWorksheet(sheetName, {
    views: [{ state: "frozen", ySplit: 1, showGridLines: true }],
  });

  // Table Columns with clear widths
  ws.columns = [
    { key: "sno", width: 8 },
    { key: "date", width: 14 },
    { key: "voucher_no", width: 18 },
    { key: "voucher_type", width: 12 },
    { key: "bank_name", width: 24 },
    { key: "party_name", width: 28 },
    { key: "reference_no", width: 18 },
    { key: "payment_mode", width: 14 },
    { key: "project_name", width: 22 },
    { key: "debit", width: 16 },
    { key: "credit", width: 16 },
    { key: "running_balance", width: 18 },
    { key: "status", width: 14 },
    { key: "approved_by", width: 20 },
    { key: "purpose", width: 30 },
  ];

  // --- ROW 1: HEADERS (Soft Pastel Green Background, Bold Black Text, Thin Black Borders) ---
  const headers = [
    "S.No",
    "Date",
    "Voucher No",
    "Type",
    "Bank Account",
    "Particulars / Party",
    "Reference / UTR",
    "Payment Mode",
    "Project / Cost Centre",
    "Debit",
    "Credit",
    "Running Balance",
    "Status",
    "Approved By",
    "Narration",
  ];

  const headerRow = ws.getRow(1);
  headerRow.values = headers;
  headerRow.height = 24;

  headerRow.eachCell((cell) => {
    cell.font = { name: "Calibri", size: 11, bold: true, color: { argb: "FF000000" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFD9EAD3" } }; // Soft light green (#D9EAD3)
    cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
    cell.border = {
      top: { style: "thin", color: { argb: "FF000000" } },
      left: { style: "thin", color: { argb: "FF000000" } },
      bottom: { style: "thin", color: { argb: "FF000000" } },
      right: { style: "thin", color: { argb: "FF000000" } },
    };
  });

  // --- DATA ROWS (ROW 2 ONWARDS) ---
  let currentRowIdx = 2;
  rows.forEach((r, idx) => {
    const dataRow = ws.getRow(currentRowIdx);
    dataRow.values = [
      idx + 1,
      r.transaction_date ? format(new Date(r.transaction_date), "dd-MM-yyyy") : "-",
      r.voucher_no || "-",
      r.voucher_type === "RECEIPT" ? "Receipt" : "Payment",
      r.bank_name || "-",
      r.party_name || r.payment_category || "-",
      r.reference_no || "-",
      r.payment_mode || "-",
      r.project_name || r.cost_centre_name || "-",
      r.debit > 0 ? Number(r.debit) : 0,
      r.credit > 0 ? Number(r.credit) : 0,
      Number(r.running_balance || 0),
      r.status || "-",
      r.approved_by || r.reconciled_by || "-",
      r.purpose || "-",
    ];

    dataRow.height = 20;

    dataRow.eachCell((cell, colNum) => {
      cell.font = { name: "Calibri", size: 10, color: { argb: "FF000000" } };
      cell.border = {
        top: { style: "thin", color: { argb: "FF000000" } },
        left: { style: "thin", color: { argb: "FF000000" } },
        bottom: { style: "thin", color: { argb: "FF000000" } },
        right: { style: "thin", color: { argb: "FF000000" } },
      };

      // Alignments
      if (colNum === 1 || colNum === 2 || colNum === 3 || colNum === 4 || colNum === 7 || colNum === 8 || colNum === 13) {
        cell.alignment = { vertical: "middle", horizontal: "center" };
      } else if (colNum >= 10 && colNum <= 12) {
        cell.alignment = { vertical: "middle", horizontal: "right" };
        cell.numFmt = "#,##0.00";
      } else {
        cell.alignment = { vertical: "middle", horizontal: "left" };
      }
    });

    currentRowIdx++;
  });

  // --- SUMMARY / TOTALS ROW ---
  const totalDebits = rows.reduce((sum, r) => sum + (Number(r.debit) || 0), 0);
  const totalCredits = rows.reduce((sum, r) => sum + (Number(r.credit) || 0), 0);

  const totalRow = ws.getRow(currentRowIdx);
  totalRow.values = [
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    "",
    "Total",
    totalDebits,
    totalCredits,
    summary.closingBalance,
    "",
    "",
    "",
  ];
  totalRow.height = 22;

  totalRow.eachCell((cell, colNum) => {
    cell.font = { name: "Calibri", size: 10, bold: true, color: { argb: "FF000000" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFD9EAD3" } };
    cell.border = {
      top: { style: "thin", color: { argb: "FF000000" } },
      left: { style: "thin", color: { argb: "FF000000" } },
      bottom: { style: "double", color: { argb: "FF000000" } },
      right: { style: "thin", color: { argb: "FF000000" } },
    };

    if (colNum >= 10 && colNum <= 12) {
      cell.numFmt = "#,##0.00";
      cell.alignment = { vertical: "middle", horizontal: "right" };
    } else {
      cell.alignment = { vertical: "middle", horizontal: colNum === 9 ? "center" : "left" };
    }
  });

  // Enable AutoFilter on Row 1
  ws.autoFilter = {
    from: "A1",
    to: `O${currentRowIdx}`,
  };

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  saveAs(blob, filename.endsWith(".xlsx") ? filename : `${filename}.xlsx`);
}

