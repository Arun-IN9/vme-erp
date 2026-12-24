import jsPDF from "jspdf";
import {
  getCompanySettings,
  getCompanyLogoDataUrl,
  getCompanyLogoUrl,
  getFormattedFactoryAddress,
  getFormattedRegisteredAddress,
} from "@/lib/company-settings";
import autoTable from "jspdf-autotable";
import { isBefore, isSameDay, addDays, format } from "date-fns";
import { MONTHS } from "@/lib/hr-utils";

const fmt = (n: number | null | undefined) =>
  n == null ? "-" : "INR " + Math.round(Number(n)).toLocaleString("en-IN");

function header(doc: jsPDF, title: string, subtitle?: string) {
  doc.setFillColor(15, 23, 42);
  doc.rect(0, 0, 210, 22, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(14);
  doc.setFont("helvetica", "bold");
  doc.text("PRECAST ERP", 14, 10);
  doc.setFontSize(9);
  doc.setFont("helvetica", "normal");
  doc.text("Production & Payroll Management", 14, 16);
  doc.setTextColor(0, 0, 0);
  doc.setFontSize(13);
  doc.setFont("helvetica", "bold");
  doc.text(title, 14, 32);
  if (subtitle) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(80, 80, 80);
    doc.text(subtitle, 14, 38);
    doc.setTextColor(0, 0, 0);
  }
}

function footer(doc: jsPDF) {
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(120, 120, 120);
    doc.text(
      `Generated ${new Date().toLocaleString("en-IN")}  â€¢  Page ${i}/${pages}`,
      14,
      290,
    );
    doc.setTextColor(0, 0, 0);
  }
}

export type PayslipInput = {
  employee: {
    employee_id?: string;
    full_name?: string;
    designation?: string;
    department?: string;
    bank_account?: string;
    ifsc?: string;
    pan?: string;
  };
  period: { month: number; year: number };
  payable_days?: number;
  lop_days?: number;
  earnings: Record<string, number>;
  deductions: Record<string, number>;
  gross_pay: number;
  total_deductions: number;
  net_pay: number;
};

export function downloadPayslipPdf(p: PayslipInput) {
  const doc = new jsPDF();
  const periodLabel = `${MONTHS[p.period.month - 1]} ${p.period.year}`;
  header(doc, "Salary Slip", `Pay period: ${periodLabel}`);

  autoTable(doc, {
    startY: 44,
    theme: "plain",
    styles: { fontSize: 9, cellPadding: 1 },
    body: [
      ["Employee ID", p.employee.employee_id ?? "-", "Designation", p.employee.designation ?? "-"],
      ["Name", p.employee.full_name ?? "-", "Department", typeof p.employee.department === "object" ? ((p.employee.department as any)?.dept_name || (p.employee.department as any)?.name || "-") : (p.employee.department ?? "-")],
      ["PAN", p.employee.pan ?? "-", "Bank A/C", p.employee.bank_account ?? "-"],
      ["IFSC", p.employee.ifsc ?? "-", "Payable / LOP", `${p.payable_days ?? "-"} / ${p.lop_days ?? 0}`],
    ],
    columnStyles: {
      0: { fontStyle: "bold", cellWidth: 32 },
      2: { fontStyle: "bold", cellWidth: 32 },
    },
  });

  const earnRows = Object.entries(p.earnings).map(([k, v]) => [
    k.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()),
    fmt(v),
  ]);
  const dedRows = Object.entries(p.deductions).map(([k, v]) => [
    k.toUpperCase(),
    fmt(v),
  ]);

  // Earnings
  // @ts-ignore
  const startY = (doc as any).lastAutoTable.finalY + 6;
  autoTable(doc, {
    startY,
    head: [["Earnings", "Amount"]],
    body: [...earnRows, [{ content: "Gross Pay", styles: { fontStyle: "bold" } }, { content: fmt(p.gross_pay), styles: { fontStyle: "bold", halign: "right" } }]],
    margin: { left: 14, right: 110 },
    tableWidth: 86,
    styles: { fontSize: 9 },
    headStyles: { fillColor: [234, 88, 12], textColor: 255 },
    columnStyles: { 1: { halign: "right" } },
  });

  autoTable(doc, {
    startY,
    head: [["Deductions", "Amount"]],
    body: [...dedRows, [{ content: "Total Deductions", styles: { fontStyle: "bold" } }, { content: fmt(p.total_deductions), styles: { fontStyle: "bold", halign: "right" } }]],
    margin: { left: 110, right: 14 },
    tableWidth: 86,
    styles: { fontSize: 9 },
    headStyles: { fillColor: [220, 38, 38], textColor: 255 },
    columnStyles: { 1: { halign: "right" } },
  });

  // @ts-ignore
  const y = (doc as any).lastAutoTable.finalY + 10;
  doc.setFillColor(15, 23, 42);
  doc.rect(14, y, 182, 14, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(11);
  doc.setFont("helvetica", "bold");
  doc.text("NET PAY", 18, y + 9);
  doc.text(fmt(p.net_pay), 192, y + 9, { align: "right" });
  doc.setTextColor(0, 0, 0);

  doc.setFontSize(8);
  doc.setFont("helvetica", "italic");
  doc.setTextColor(110, 110, 110);
  doc.text("This is a system-generated payslip and does not require a signature.", 14, y + 26);

  footer(doc);
  doc.save(`payslip-${p.employee.employee_id ?? "emp"}-${periodLabel.replace(" ", "-")}.pdf`);
}

export type WageSummaryInput = {
  contractor: { code?: string; name: string; meta?: string };
  period?: string;
  rates?: { mould?: number; steel?: number; concrete?: number };
  elements?: Array<{ name: string; qty?: number; conc?: number; steel?: number }>;
  labour?: Array<{ name: string; role: string; days: number; ot: number; rate: number; amount: number }>;
  billing: { labour: number; conc: number; steel: number; esi: number; net: number };
  billingRows?: Array<{
    project: string;
    elementId: string;
    workNature: string;
    unit: string;
    qty: number;
    rate: number;
    amount: number;
  }>;
};

export function downloadWageSummaryPdf(w: WageSummaryInput) {
  const doc = new jsPDF();
  header(doc, "Sub-Contractor Wage Summary", `${w.contractor.name}${w.period ? "  â€¢  " + w.period : ""}`);

  autoTable(doc, {
    startY: 44,
    theme: "plain",
    styles: { fontSize: 9, cellPadding: 1 },
    body: [
      ["Contractor", w.contractor.name, "Code", w.contractor.code ?? "-"],
      ["Meta", w.contractor.meta ?? "-", "Period", w.period ?? "-"],
      [
        "Rates",
        `Mould ${w.rates?.mould ?? 0} / Steel ${w.rates?.steel ?? 0} / Conc ${w.rates?.concrete ?? 0}`,
        "",
        "",
      ],
    ],
    columnStyles: {
      0: { fontStyle: "bold", cellWidth: 28 },
      2: { fontStyle: "bold", cellWidth: 28 },
    },
  });

  if (w.billingRows && w.billingRows.length) {
    autoTable(doc, {
      // @ts-ignore
      startY: (doc as any).lastAutoTable.finalY + 4,
      head: [["Project", "Element Id", "Nature of work", "Unit", "Qty", "Rate", "Amount"]],
      body: w.billingRows.map((r) => [
        r.project,
        r.elementId,
        r.workNature,
        r.unit,
        r.qty.toLocaleString("en-IN", { maximumFractionDigits: 3 }),
        `Rs.${r.rate.toLocaleString("en-IN")}`,
        `Rs.${r.amount.toLocaleString("en-IN", { minimumFractionDigits: 2 })}`,
      ]),
      foot: [
        [
          { content: "SUBTOTAL SUMMARY BREAKDOWN", colSpan: 4, styles: { fontStyle: "bold", textColor: [100, 116, 139] } },
          { content: "Mould Prep Total:", colSpan: 2, styles: { halign: "right", fontStyle: "bold", textColor: [100, 116, 139] } },
          { content: `Rs.${w.billingRows.filter(r => r.workNature === "Mould Prep").reduce((s, r) => s + r.amount, 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}`, styles: { halign: "right", fontStyle: "bold" } }
        ],
        [
          { content: "", colSpan: 4 },
          { content: "Steel Tied Total:", colSpan: 2, styles: { halign: "right", fontStyle: "bold", textColor: [100, 116, 139] } },
          { content: `Rs.${w.billingRows.filter(r => r.workNature === "Steel Tied").reduce((s, r) => s + r.amount, 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}`, styles: { halign: "right", fontStyle: "bold" } }
        ],
        [
          { content: "", colSpan: 4 },
          { content: "Concrete Cast Total:", colSpan: 2, styles: { halign: "right", fontStyle: "bold", textColor: [100, 116, 139] } },
          { content: `Rs.${w.billingRows.filter(r => r.workNature === "Concrete Cast").reduce((s, r) => s + r.amount, 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}`, styles: { halign: "right", fontStyle: "bold" } }
        ],
        [
          { content: "TOTAL BILL PAYABLE", colSpan: 4, styles: { fontStyle: "bold", fontSize: 9 } },
          { content: "Grand Total:", colSpan: 2, styles: { halign: "right", fontStyle: "bold", fontSize: 9 } },
          { content: `Rs.${w.billingRows.reduce((s, r) => s + r.amount, 0).toLocaleString("en-IN", { minimumFractionDigits: 2 })}`, styles: { halign: "right", fontStyle: "bold", fontSize: 9, textColor: [30, 41, 59] } }
        ]
      ],
      showFoot: "lastPage",
      styles: { fontSize: 8 },
      headStyles: { fillColor: [30, 41, 59], textColor: 255 },
      footStyles: { fillColor: [248, 250, 252], textColor: [15, 23, 42] },
      columnStyles: { 4: { halign: "right" }, 5: { halign: "right" }, 6: { halign: "right" } },
    });
  } else if (w.elements && w.elements.length) {
    autoTable(doc, {
      // @ts-ignore
      startY: (doc as any).lastAutoTable.finalY + 4,
      head: [["Element", "Qty", "Conc (mÂ³)", "Steel (MT)"]],
      body: w.elements.map((e) => [
        e.name,
        String(e.qty ?? "-"),
        String(e.conc ?? "-"),
        String(e.steel ?? "-"),
      ]),
      styles: { fontSize: 9 },
      headStyles: { fillColor: [234, 88, 12], textColor: 255 },
      columnStyles: { 1: { halign: "right" }, 2: { halign: "right" }, 3: { halign: "right" } },
    });
  }

  if (w.labour && w.labour.length) {
    autoTable(doc, {
      // @ts-ignore
      startY: (doc as any).lastAutoTable.finalY + 4,
      head: [["Worker", "Role", "Days", "OT hrs", "Rate", "Amount"]],
      body: w.labour.map((l) => [
        l.name,
        l.role,
        String(l.days),
        String(l.ot),
        fmt(l.rate),
        fmt(l.amount),
      ]),
      styles: { fontSize: 9 },
      headStyles: { fillColor: [30, 41, 59], textColor: 255 },
      columnStyles: {
        2: { halign: "right" },
        3: { halign: "right" },
        4: { halign: "right" },
        5: { halign: "right" },
      },
    });
  }

  autoTable(doc, {
    // @ts-ignore
    startY: (doc as any).lastAutoTable.finalY + 6,
    head: [["Billing breakdown", "Amount"]],
    body: [
      ["Concrete value", fmt(w.billing.conc)],
      ["Steel value", fmt(w.billing.steel)],
      ["Labour", fmt(w.billing.labour)],
      ["ESI / PF deductions", fmt(w.billing.esi)],
    ],
    foot: [[{ content: "NET PAYABLE", styles: { fontStyle: "bold", fillColor: [15, 23, 42], textColor: 255 } }, { content: fmt(w.billing.net), styles: { fontStyle: "bold", halign: "right", fillColor: [15, 23, 42], textColor: 255 } }]],
    styles: { fontSize: 9 },
    headStyles: { fillColor: [22, 163, 74], textColor: 255 },
    columnStyles: { 1: { halign: "right" } },
  });

  footer(doc);
  doc.save(`wage-summary-${(w.contractor.code ?? w.contractor.name).replace(/\s+/g, "-")}.pdf`);
}

export type CostReportInput = {
  subcontractorFilter?: string;
  activityFilter?: string;
  timeRangeFilter?: string;
  items: Array<{
    work_date: string;
    subcontractor_name: string;
    element_id: string;
    activity_type: string;
    displayQty: string;
    cost: number;
  }>;
  totals: {
    mouldTotalCost: number;
    steelTotalCost: number;
    castTotalCost: number;
    grandTotal: number;
  };
};

export function downloadCostReportPdf(w: CostReportInput) {
  const doc = new jsPDF();
  header(
    doc,
    "Cost Analysis Report",
    `Filters - Subcon: ${w.subcontractorFilter || "All"} | Activity: ${w.activityFilter || "All"} | Time: ${w.timeRangeFilter || "All Time"}`
  );

  // Totals Summary Table
  autoTable(doc, {
    startY: 44,
    head: [["Activity Type", "Rate/Basis", "Calculated Cost"]],
    body: [
      ["Mould Prep Done", "Paid at INR 150/unit", fmt(w.totals.mouldTotalCost)],
      ["Steel Tied", "Paid by kg weight", fmt(w.totals.steelTotalCost)],
      ["Concrete Cast Done", "Paid by mÂ³ volume", fmt(w.totals.castTotalCost)],
    ],
    foot: [
      [
        { content: "GRAND TOTAL COST", styles: { fontStyle: "bold", fillColor: [15, 23, 42], textColor: 255 } },
        { content: "" },
        { content: fmt(w.totals.grandTotal), styles: { fontStyle: "bold", halign: "right", fillColor: [15, 23, 42], textColor: 255 } }
      ]
    ],
    styles: { fontSize: 9 },
    headStyles: { fillColor: [79, 70, 229], textColor: 255 }, // Indigo/Accent
    columnStyles: { 2: { halign: "right" } },
  });

  // Detailed Log Table
  if (w.items && w.items.length) {
    const actLabel = (act: string) =>
      act === "Mould_Prep" ? "Mould Done" : act === "Steel_Tied" ? "Steel Tied" : "Cast Done";

    autoTable(doc, {
      // @ts-ignore
      startY: (doc as any).lastAutoTable.finalY + 8,
      head: [["Date", "Subcontractor", "Element ID", "Activity", "Quantity", "Cost"]],
      body: w.items.map((item) => [
        item.work_date,
        item.subcontractor_name,
        item.element_id,
        actLabel(item.activity_type),
        item.displayQty,
        fmt(item.cost),
      ]),
      styles: { fontSize: 9 },
      headStyles: { fillColor: [15, 23, 42], textColor: 255 }, // Dark Slate
      columnStyles: {
        4: { halign: "right" },
        5: { halign: "right" },
      },
    });
  }

  footer(doc);
  doc.save(`cost-report-${new Date().toISOString().split("T")[0]}.pdf`);
}

export type ConsumptionReportInput = {
  projectFilter?: string;
  items: Array<{
    elementType: string;
    designCount: number;
    castedCount: number;
    concreteDesign: number;
    concreteActual: number;
    steelDesign: number;
    steelActual: number;
    genericDesign: number;
    genericActual: number;
  }>;
  totals: {
    designCount: number;
    castedCount: number;
    concreteDesign: number;
    concreteActual: number;
    steelDesign: number;
    steelActual: number;
    genericDesign: number;
    genericActual: number;
  };
};

export function downloadConsumptionReportPdf(w: ConsumptionReportInput) {
  const doc = new jsPDF();
  header(
    doc,
    "Material Consumption Report",
    `Project: ${w.projectFilter || "All Projects"}`
  );

  autoTable(doc, {
    startY: 44,
    head: [
      [
        "Element Type",
        "Design Qty",
        "Casted Qty",
        "Conc Dsg (mÂ³)",
        "Conc Act (mÂ³)",
        "Steel Dsg (kg)",
        "Steel Act (kg)",
        "Generic Dsg",
        "Generic Act",
      ],
    ],
    body: w.items.map((item) => [
      item.elementType,
      String(item.designCount),
      String(item.castedCount),
      item.concreteDesign.toFixed(2),
      item.concreteActual.toFixed(2),
      item.steelDesign.toLocaleString("en-IN"),
      item.steelActual.toLocaleString("en-IN"),
      String(item.genericDesign),
      String(item.genericActual),
    ]),
    foot: [
      [
        { content: "TOTALS", styles: { fontStyle: "bold", fillColor: [15, 23, 42], textColor: 255 } },
        { content: String(w.totals.designCount), styles: { fontStyle: "bold", halign: "right", fillColor: [15, 23, 42], textColor: 255 } },
        { content: String(w.totals.castedCount), styles: { fontStyle: "bold", halign: "right", fillColor: [15, 23, 42], textColor: 255 } },
        { content: w.totals.concreteDesign.toFixed(2), styles: { fontStyle: "bold", halign: "right", fillColor: [15, 23, 42], textColor: 255 } },
        { content: w.totals.concreteActual.toFixed(2), styles: { fontStyle: "bold", halign: "right", fillColor: [15, 23, 42], textColor: 255 } },
        { content: w.totals.steelDesign.toLocaleString("en-IN"), styles: { fontStyle: "bold", halign: "right", fillColor: [15, 23, 42], textColor: 255 } },
        { content: w.totals.steelActual.toLocaleString("en-IN"), styles: { fontStyle: "bold", halign: "right", fillColor: [15, 23, 42], textColor: 255 } },
        { content: String(w.totals.genericDesign), styles: { fontStyle: "bold", halign: "right", fillColor: [15, 23, 42], textColor: 255 } },
        { content: String(w.totals.genericActual), styles: { fontStyle: "bold", halign: "right", fillColor: [15, 23, 42], textColor: 255 } },
      ],
    ],
    styles: { fontSize: 8, cellPadding: 2 },
    headStyles: { fillColor: [15, 23, 42], textColor: 255 },
    columnStyles: {
      1: { halign: "right" },
      2: { halign: "right" },
      3: { halign: "right" },
      4: { halign: "right" },
      5: { halign: "right" },
      6: { halign: "right" },
      7: { halign: "right" },
      8: { halign: "right" },
    },
  });

  footer(doc);
  doc.save(`material-consumption-report-${new Date().toISOString().split("T")[0]}.pdf`);
}

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// Indian Number-to-Words Converter (Lakhs / Crores)
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
const ones = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine",
  "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const tens = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

function twoDigitWords(n: number): string {
  if (n < 20) return ones[n];
  return tens[Math.floor(n / 10)] + (n % 10 ? " " + ones[n % 10] : "");
}

export function numberToWordsINR(amount: number): string {
  if (amount === 0) return "Zero Rupees Only";
  const num = Math.floor(Math.abs(amount));

  let n = num;
  const crore = Math.floor(n / 10000000); n %= 10000000;
  const lakh  = Math.floor(n / 100000);   n %= 100000;
  const thou  = Math.floor(n / 1000);     n %= 1000;
  const hund  = Math.floor(n / 100);      n %= 100;
  const rem   = n;

  const parts: string[] = [];
  if (crore > 0) parts.push(twoDigitWords(crore) + " Crore");
  if (lakh > 0)  parts.push(twoDigitWords(lakh) + " Lakh");
  if (thou > 0)  parts.push(twoDigitWords(thou) + " Thousand");
  if (hund > 0)  parts.push(ones[hund] + " Hundred");
  if (rem > 0)   parts.push(twoDigitWords(rem));

  let result = "Rupees " + parts.join(" ");
  return result + " Only";
}

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// VME Precast Products Payslip (Landscape, Times New Roman)
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
export type VMEPayslipInput = {
  employee: {
    employee_id?: string;
    full_name?: string;
    designation?: string;
    department?: string;
    date_of_joining?: string;
    work_location?: string;
    pan?: string;
    uan?: string;
    pf_account?: string;
    esi_no?: string;
    aadhar?: string;
    bank_account?: string;
    bank_name?: string;
    ifsc?: string;
    category?: string;
  };
  period: { month: number; year: number };
  paid_days: number;
  lop_days: number;
  earnings: { label: string; fixed: number; actual: number }[];
  deductions: { label: string; fixed: number; actual: number }[];
  total_earnings_fixed: number;
  total_earnings_actual: number;
  total_deductions_fixed: number;
  total_deductions_actual: number;
  net_amount: number;
  print?: boolean;
  returnBlobUrl?: boolean;
  loanDetails?: {
    date: string;
    totalAmt: number;
    outstandingBalance: number;
    totalMonth: number;
    monthsCompleted: number;
    reason?: string;
    isSkipped?: boolean;
  };
};

export async function downloadVMEPayslipPdf(p: VMEPayslipInput) {
  const doc = new jsPDF({ orientation: "landscape", unit: "in", format: "a4" });
  
  // A4 Landscape is 11.69 x 8.27 inches.
  // 0.4 inch margins on all sides.
  const margin = 0.4;
  const pageWidth = doc.internal.pageSize.getWidth();
  const contentWidth = pageWidth - 2 * margin;

  // Relative widths A=27, B=15, C=13, D=32, E=13, F=13
  const relWidths = [27, 15, 13, 32, 13, 13];
  const totalRel = relWidths.reduce((a, b) => a + b, 0);
  
  // Calculate absolute widths in inches
  const colWidths = relWidths.map(w => (w / totalRel) * contentWidth);

  const fmtR = (n: number | undefined) => (n !== undefined && n !== null) ? (n === 0 ? "0" : Math.round(n).toLocaleString("en-IN")) : "";
  const monthLabel = `${MONTHS[p.period.month - 1]} ${p.period.year}`;

  const body: any[][] = [];

  const cs = getCompanySettings();
  const payslipCompanyName = cs?.company_name || "";
  const payslipAddr1 = [cs?.factory_address_line1 || cs?.reg_address_line1, cs?.factory_address_line2 || cs?.reg_address_line2].filter(Boolean).join(", ");
  const payslipAddr2 = [cs?.factory_city || cs?.reg_city, cs?.factory_pincode || cs?.reg_pincode].filter(Boolean).join(" - ");

  // Row 1 (height 26)
  body.push([
    { content: "", rowSpan: 4, styles: { minCellHeight: 26 / 72 } }, // Logo placeholder
    { content: payslipCompanyName.toUpperCase(), colSpan: 5, styles: { fontStyle: "bold", fontSize: 16, halign: "center", minCellHeight: 26 / 72 } }
  ]);

  // Row 2 (height 22)
  body.push([
    { content: payslipAddr1.toUpperCase(), colSpan: 5, styles: { fontSize: 11, halign: "center", minCellHeight: 22 / 72 } }
  ]);

  // Row 3 (height 22)
  body.push([
    { content: payslipAddr2.toUpperCase(), colSpan: 5, styles: { fontSize: 11, halign: "center", minCellHeight: 22 / 72 } }
  ]);

  // Row 4 (height 22)
  body.push([
    { content: `Pay Slip for the Month of ${monthLabel}`, colSpan: 5, styles: { fontStyle: "bold", fontSize: 12, halign: "center", minCellHeight: 22 / 72 } }
  ]);

  // Rows 5-10
  let deptValue = typeof p.employee.department === "object"
    ? ((p.employee.department as any)?.dept_name || (p.employee.department as any)?.name || "-")
    : (p.employee.department || "-");
  if (typeof deptValue === "string" && deptValue.trim().toLowerCase() === "quality") {
    deptValue = "QC Lab";
  }
  const empLabelsL = ["Employee Name:", "Employee Number:", "Department:", "Designation:", "Date of joining:", "Location:"];
  const empValuesL = [p.employee.full_name, p.employee.employee_id, deptValue, p.employee.designation, p.employee.date_of_joining, p.employee.work_location];
  const empLabelsR = ["Income Tax Number (PAN):", "Universal Account Number (UAN):", "PF Account Number:", "ESI Number:", "Aadhar Number:", "Bank Account Number:"];
  const empValuesR = [p.employee.pan, p.employee.uan, p.employee.pf_account, p.employee.esi_no, p.employee.aadhar, p.employee.bank_account];

  for (let i = 0; i < 6; i++) {
    body.push([
      { content: empLabelsL[i], styles: { fontStyle: "bold", fontSize: 11, halign: "left", minCellHeight: 16 / 72 } },
      { content: empValuesL[i] || "", colSpan: 2, styles: { fontSize: 11, halign: "left", minCellHeight: 16 / 72 } },
      { content: empLabelsR[i], styles: { fontStyle: "bold", fontSize: 11, halign: "left", minCellHeight: 16 / 72 } },
      { content: empValuesR[i] || "", colSpan: 2, styles: { fontSize: 11, halign: "left", minCellHeight: 16 / 72 } },
    ]);
  }

  // Row 11
  body.push([
    { content: "Attendance Details", rowSpan: 2, styles: { fontStyle: "bold", fontSize: 12, halign: "center", valign: "middle", minCellHeight: 20 / 72 } },
    { content: "PAID DAYS", styles: { fontStyle: "bold", fontSize: 11, halign: "center", minCellHeight: 20 / 72 } },
    { content: "LOP", styles: { fontStyle: "bold", fontSize: 11, halign: "center", minCellHeight: 20 / 72 } },
    { content: "Bank Name:", styles: { fontStyle: "bold", fontSize: 11, halign: "left", minCellHeight: 20 / 72 } },
    { content: p.employee.bank_name || "", colSpan: 2, styles: { fontSize: 11, halign: "left", minCellHeight: 20 / 72 } },
  ]);

  // Row 12
  body.push([
    { content: String(p.paid_days), styles: { fontSize: 11, halign: "center", minCellHeight: 20 / 72 } },
    { content: String(p.lop_days), styles: { fontSize: 11, halign: "center", minCellHeight: 20 / 72 } },
    { content: "IFSC Code:", styles: { fontStyle: "bold", fontSize: 11, halign: "left", minCellHeight: 20 / 72 } },
    { content: p.employee.ifsc || "", colSpan: 2, styles: { fontSize: 11, halign: "left", minCellHeight: 20 / 72 } },
  ]);

  // Row 13
  body.push([
    { content: "Earnings", styles: { fontStyle: "bold", fontSize: 12, halign: "center", minCellHeight: 20 / 72 } },
    { content: "Fixed", styles: { fontStyle: "bold", fontSize: 12, halign: "center", minCellHeight: 20 / 72 } },
    { content: "Actual", styles: { fontStyle: "bold", fontSize: 12, halign: "center", minCellHeight: 20 / 72 } },
    { content: "Deductions", styles: { fontStyle: "bold", fontSize: 12, halign: "center", minCellHeight: 20 / 72 } },
    { content: "Fixed", styles: { fontStyle: "bold", fontSize: 12, halign: "center", minCellHeight: 20 / 72 } },
    { content: "Gross", styles: { fontStyle: "bold", fontSize: 12, halign: "center", minCellHeight: 20 / 72 } },
  ]);

  // Rows 14-19
  const earnLabels = ["Basic Salary", "HRA", "Medical Allowance", "Travel Allowance", "Special Allowance", p.employee.category === "rathinam" ? "OT Allowance" : "PLI"];
  const dedLabels = ["Professional Tax", "EPF", "ESI", "Advance", "Other", "IT"];

  for (let i = 0; i < 6; i++) {
    const eLabel = earnLabels[i];
    const dLabel = dedLabels[i];
    const earnObj = p.earnings.find(e => e.label.toLowerCase().includes(eLabel.split(" ")[0].toLowerCase())) || p.earnings[i];
    const dedObj = dLabel ? (p.deductions.find(d => d.label.toLowerCase().includes(dLabel.split(" ")[0].toLowerCase())) || p.deductions[i]) : null;

    body.push([
      { content: eLabel, styles: { fontStyle: "bold", fontSize: 11, halign: "left", minCellHeight: 20 / 72 } },
      { content: earnObj ? fmtR(earnObj.fixed) : "", styles: { fontSize: 11, halign: "right", minCellHeight: 20 / 72 } },
      { content: earnObj ? fmtR(earnObj.actual) : "", styles: { fontSize: 11, halign: "right", minCellHeight: 20 / 72 } },
      { content: dLabel, styles: { fontStyle: "bold", fontSize: 11, halign: "left", minCellHeight: 20 / 72 } },
      { content: dedObj ? fmtR(dedObj.fixed) : "", styles: { fontSize: 11, halign: "right", minCellHeight: 20 / 72 } },
      { content: dedObj ? fmtR(dedObj.actual) : "", styles: { fontSize: 11, halign: "right", minCellHeight: 20 / 72 } },
    ]);
  }

  // Row 20
  body.push([
    { content: "Total Earnings", styles: { fontStyle: "bold", fontSize: 11, halign: "center", minCellHeight: 20 / 72 } },
    { content: fmtR(p.total_earnings_fixed), styles: { fontStyle: "bold", fontSize: 11, halign: "right", minCellHeight: 20 / 72 } },
    { content: fmtR(p.total_earnings_actual), styles: { fontStyle: "bold", fontSize: 11, halign: "right", minCellHeight: 20 / 72 } },
    { content: "Total Deductions", styles: { fontStyle: "bold", fontSize: 11, halign: "center", minCellHeight: 20 / 72 } },
    { content: fmtR(p.total_deductions_fixed), styles: { fontStyle: "bold", fontSize: 11, halign: "right", minCellHeight: 20 / 72 } },
    { content: fmtR(p.total_deductions_actual), styles: { fontStyle: "bold", fontSize: 11, halign: "right", minCellHeight: 20 / 72 } },
  ]);

  // Row 21
  body.push([
    { content: `Amount (in words): ${numberToWordsINR(p.net_amount)}`, colSpan: 4, styles: { fontSize: 11, halign: "left", minCellHeight: 20 / 72 } },
    { content: "Net Amount", styles: { fontStyle: "bold", fontSize: 11, halign: "center", minCellHeight: 20 / 72 } },
    { content: fmtR(p.net_amount), styles: { fontStyle: "bold", fontSize: 11, halign: "right", minCellHeight: 20 / 72 } },
  ]);

  // Row 22
  body.push([
    { 
      content: "This is a computer-generated document. No signature is required.", 
      colSpan: 6, 
      styles: { 
        fontStyle: "italic", 
        fontSize: 10, 
        halign: "left", 
        minCellHeight: 20 / 72,
        lineWidth: 0 // borderless
      } 
    }
  ]);

  autoTable(doc, {
    startY: margin,
    margin: { left: margin, right: margin },
    theme: "plain",
    styles: { 
      font: "times", 
      textColor: 0, 
      lineColor: 0, 
      lineWidth: 0.01, 
      cellPadding: 0.04 
    },
    columnStyles: {
      0: { cellWidth: colWidths[0] },
      1: { cellWidth: colWidths[1] },
      2: { cellWidth: colWidths[2] },
      3: { cellWidth: colWidths[3] },
      4: { cellWidth: colWidths[4] },
      5: { cellWidth: colWidths[5] },
    },
    body: body,
    didParseCell: function (data) {
      // Remove borders for row 22 (index 21)
      if (data.row.index === 21) {
        data.cell.styles.lineWidth = 0;
      }
      // Add vertical line between Earnings and Deductions header
      if (data.row.index === 12 && data.column.index === 3) {
        if (typeof data.cell.styles.lineWidth === 'number') {
           data.cell.styles.lineWidth = { left: 0.01, top: 0.01, bottom: 0.01, right: 0.01 };
        } else {
           (data.cell.styles.lineWidth as any).left = 0.01;
        }
      }
    }
  });

  if (p.loanDetails) {
    const finalY = (doc as any).lastAutoTable.finalY || margin + 3;
    
    doc.setFont("times", "bold");
    doc.setFontSize(11);
    doc.text("Loan Details", margin, finalY + 0.3);


    const headRow = ["S.No", "Date", "Total Amt", "Outstanding Balance", "Total Month", "Months Completed"];
    if (p.loanDetails.isSkipped) {
      headRow.push("Skipped");
    }
    if (p.loanDetails.reason) {
      headRow.push("Reason");
    }

    const bodyRow = [
      "1",
      p.loanDetails.date,
      Math.round(p.loanDetails.totalAmt).toLocaleString("en-IN"),
      Math.round(p.loanDetails.outstandingBalance).toLocaleString("en-IN"),
      String(p.loanDetails.totalMonth),
      String(p.loanDetails.monthsCompleted)
    ];
    if (p.loanDetails.isSkipped) {
      bodyRow.push("Yes");
    }
    if (p.loanDetails.reason) {
      const cleanReason = p.loanDetails.reason.replace(/\.?\s*Reason:\s*/i, " - ").trim();
      bodyRow.push(cleanReason);
    }

    const colStyles: any = {
      0: { halign: "center", cellWidth: 0.5 },
      1: { halign: "center" },
      2: { halign: "right" },
      3: { halign: "right" },
      4: { halign: "center" },
      5: { halign: "center" }
    };
    let currentIdx = 6;
    if (p.loanDetails.isSkipped) {
      colStyles[currentIdx++] = { halign: "center" };
    }
    if (p.loanDetails.reason) {
      colStyles[currentIdx++] = { halign: "left" };
    }

    autoTable(doc, {
      startY: finalY + 0.4,
      margin: { left: margin, right: margin },
      theme: "grid",
      styles: { 
        font: "times", 
        textColor: 0,
        lineColor: 0,
        lineWidth: 0.01,
        fontSize: 10,
        cellPadding: 0.04 
      },
      headStyles: {
        fillColor: [240, 240, 240],
        textColor: 0,
        fontStyle: "bold",
        halign: "center"
      },
      head: [headRow],
      body: [bodyRow],
      columnStyles: colStyles
    });
  }

  // Load and draw logo from Company Settings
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
      const logoW = 1.2;
      const logoH = 0.8;
      const offsetX = margin + (colWidths[0] - logoW) / 2;
      doc.addImage(img, 'PNG', offsetX, margin + 0.2, logoW, logoH);
    }
  } catch (e) {
    console.error("Could not load logo", e);
  }

  if (p.returnBlobUrl) {
    // Generate as blob string URL to embed in iframe
    return doc.output('bloburl');
  } else if (p.print) {
    doc.autoPrint();
    const pdfUrl = doc.output('bloburl');
    window.open(pdfUrl, '_blank');
  } else {
    doc.save(`VME-payslip-${p.employee.employee_id || "emp"}-${monthLabel}.pdf`);
  }
}

export type SubcontractorBillPdfInput = {
  billNo: string;
  billDate: string;
  billingPeriod: string;
  subcontractor: {
    name: string;
    address: string;
    pan: string;
  };
  rows: Array<{
    sno: number;
    description: string;
    uom: string;
    qty: number;
    rate: number;
    amount: number;
  }>;
  steelTotal: number;
  concreteTotal: number;
  mouldTotal: number;
  subTotal: number;
  tdsPercentage: number;
  retentionPercentage: number;
  tdsAmount: number;
  retentionAmount: number;
  roundOff: number;
  grandTotal: number;
  returnBlobUrl?: boolean;
  print?: boolean;
};

export async function generateSubcontractorBillPdf(p: SubcontractorBillPdfInput) {
  const doc = new jsPDF("p", "mm", "a4");
  
  // Load logo from Company Settings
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
      doc.addImage(img, 'PNG', 14, 10, 40, 20);
    }
  } catch (e) {
    console.error("Could not load logo", e);
  }

  // Title
  doc.setFontSize(22);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(0, 51, 153); // Dark Blue
  doc.text("LABOUR BILL - RATE", 196, 25, { align: "right" });
  
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.5);
  doc.line(14, 32, 196, 32);

  // Address blocks (To / From)
  doc.setFontSize(10);
  doc.setTextColor(0, 0, 0);
  doc.setFont("helvetica", "bold");
  doc.text("To", 14, 38);
  doc.text("From", 105, 38);

  const billCs = getCompanySettings();
  const billAddrBlock = [
    billCs?.company_name || "",
    billCs?.reg_address_line1 || "",
    billCs?.reg_address_line2 || "",
    [billCs?.reg_city, billCs?.reg_pincode].filter(Boolean).join(" "),
    billCs?.reg_state || "",
  ].filter(Boolean).join("\n");

  // Use autotable for To/From section with borders like the template
  autoTable(doc, {
    startY: 40,
    theme: "plain",
    styles: { fontSize: 10, cellPadding: 2, lineColor: [0, 0, 0], lineWidth: 0.3 },
    body: [
      [
        { content: billAddrBlock, styles: { cellWidth: 91, fontStyle: "normal" } },
        { content: `${p.subcontractor.name}\n${p.subcontractor.address}\n\n\n${billCs?.reg_state || ""}`, styles: { cellWidth: 91, fontStyle: "normal" } }
      ],
      [
        { content: `GSTIN              ${billCs?.gstin || ""}`, styles: { cellWidth: 91 } },
        { content: `Pan Number    ${p.subcontractor.pan || "-"}`, styles: { cellWidth: 91 } }
      ]
    ],
  });

  // @ts-ignore
  let currentY = doc.lastAutoTable.finalY;

  // Bill Meta Info
  autoTable(doc, {
    startY: currentY,
    theme: "plain",
    styles: { fontSize: 10, cellPadding: 2, lineColor: [0, 0, 0], lineWidth: 0.3, fontStyle: "bold" },
    body: [
      [
        { content: "Bill No" }, { content: p.billNo, styles: { fontStyle: "normal" } },
        { content: "Bill Date" }, { content: p.billDate, styles: { fontStyle: "normal" } },
        { content: "Billing Period" }, { content: p.billingPeriod, styles: { fontStyle: "normal" } }
      ]
    ],
  });

  // @ts-ignore
  currentY = doc.lastAutoTable.finalY;

  // Main Table
  const tableRows = p.rows.map(r => [
    r.sno,
    r.description,
    r.uom,
    r.qty.toLocaleString(undefined, { maximumFractionDigits: 5 }),
    r.rate.toLocaleString(),
    Math.round(r.amount).toLocaleString()
  ]);

  autoTable(doc, {
    startY: currentY,
    theme: "grid",
    headStyles: { fillColor: [173, 216, 230], textColor: [0, 102, 204], fontStyle: "bold", halign: "center", lineColor: [0, 0, 0], lineWidth: 0.3 },
    styles: { fontSize: 9, cellPadding: 2, lineColor: [0, 0, 0], lineWidth: 0.3 },
    columnStyles: {
      0: { halign: "center", cellWidth: 12 },
      1: { cellWidth: 100 },
      2: { halign: "center", cellWidth: 15 },
      3: { halign: "right", cellWidth: 20 },
      4: { halign: "right", cellWidth: 17 },
      5: { halign: "right", cellWidth: 18 }
    },
    head: [["SNo", "Description", "UOM", "Qty", "Rate", "Amount"]],
    body: tableRows,
  });

  // @ts-ignore
  currentY = doc.lastAutoTable.finalY;

  // Totals Table
  autoTable(doc, {
    startY: currentY,
    theme: "grid",
    styles: { fontSize: 9, cellPadding: 2, lineColor: [0, 0, 0], lineWidth: 0.3 },
    columnStyles: {
      0: { halign: "right", cellWidth: 164 },
      1: { halign: "right", cellWidth: 18 }
    },
    body: [
      [{ content: "Total for Steel only", styles: { halign: "right" } }, Math.round(p.steelTotal).toLocaleString()],
      [{ content: "Total for Concrete only", styles: { halign: "right" } }, Math.round(p.concreteTotal).toLocaleString()],
      [{ content: "Total for Mould only", styles: { halign: "right" } }, Math.round(p.mouldTotal).toLocaleString()],
      [{ content: "Sub Total", styles: { halign: "right", fontStyle: "bold" } }, { content: Math.round(p.subTotal).toLocaleString(), styles: { fontStyle: "bold" } }],
      [{ content: `TDS ${p.tdsPercentage} %`, styles: { halign: "right" } }, Math.round(p.tdsAmount).toLocaleString()],
      [{ content: `Retention ${p.retentionPercentage} %`, styles: { halign: "right" } }, Math.round(p.retentionAmount).toLocaleString()],
      [{ content: "Round off", styles: { halign: "right" } }, p.roundOff.toFixed(2)],
      [{ content: "Grand Total", styles: { halign: "right", fontStyle: "bold" } }, { content: `Rs ${Math.round(p.grandTotal).toLocaleString()}`, styles: { fontStyle: "bold" } }]
    ],
  });

  // @ts-ignore
  currentY = doc.lastAutoTable.finalY;

  // Words row
  autoTable(doc, {
    startY: currentY,
    theme: "grid",
    styles: { fontSize: 10, cellPadding: 2, lineColor: [0, 0, 0], lineWidth: 0.3 },
    body: [
      [
        { content: "Grand Total (in words)", styles: { fontStyle: "bold", cellWidth: 45 } },
        { content: numberToWordsINR(p.grandTotal), styles: { fontStyle: "bold" } }
      ]
    ]
  });

  // @ts-ignore
  currentY = doc.lastAutoTable.finalY;

  // Signatures
  autoTable(doc, {
    startY: currentY,
    theme: "grid",
    styles: { fontSize: 10, cellPadding: 2, lineColor: [0, 0, 0], lineWidth: 0.3, halign: "center", fontStyle: "bold", minCellHeight: 25, valign: "bottom" },
    body: [
      [
        { content: "In Charge Signatory", styles: { cellWidth: 60 } },
        { content: "Sub-Contractor Signatory", styles: { cellWidth: 60 } },
        { content: "Authorized Signatory", styles: { cellWidth: 62 } }
      ]
    ]
  });

  // Footer (Page number and print date)
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFontSize(9);
    doc.text(`Page : ${i} / ${pages}`, 80, 285);
    doc.text(`Printed on: ${new Date().toLocaleString("en-IN", { dateStyle: "short", timeStyle: "short" })}`, 140, 285);
  }

  if (p.returnBlobUrl) {
    return doc.output('bloburl');
  } else if (p.print) {
    doc.autoPrint();
    const pdfUrl = doc.output('bloburl');
    window.open(pdfUrl, '_blank');
  } else {
    doc.save(`Labour_Bill_${p.billNo}.pdf`);
  }
}
// ─────────────────────────────────────────────────────────────────────────────
// VME Precast — Professional PDF Header helper
// ─────────────────────────────────────────────────────────────────────────────
async function drawVMELetterhead(
  doc: jsPDF,
  reportTitle: string,
  subLine?: string
): Promise<number> {
  const lhCs = getCompanySettings();
  const VME_COMPANY = lhCs?.company_name || "";
  const VME_ADDRESS = getFormattedFactoryAddress(lhCs) || getFormattedRegisteredAddress(lhCs);
  const VME_PHONE = lhCs?.phone || "";
  const VME_EMAIL = lhCs?.email || "";
  const pageW = doc.internal.pageSize.getWidth();
  // ── Top accent bar ──
  doc.setFillColor(10, 36, 99);          // deep navy
  doc.rect(0, 0, pageW, 3, "F");

  // ── Logo ──
  let logoLoaded = false;
  try {
    const logoSrc = getCompanyLogoDataUrl() || getCompanyLogoUrl();
    if (logoSrc) {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.src = logoSrc;
      await new Promise((res) => { img.onload = res; img.onerror = res; });
      doc.addImage(img, 'PNG', 10, 6, 42, 18);
      logoLoaded = true;
    }
  } catch (_) {}

  // ── Company name & address block (right of logo) ──
  const textX = logoLoaded ? 58 : 14;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.setTextColor(10, 36, 99);
  doc.text(VME_COMPANY, textX, 12);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(80, 80, 80);
  doc.text(VME_ADDRESS, textX, 17.5);

  doc.setFontSize(7.5);
  doc.text(`Ph: ${VME_PHONE}   |   Email: ${VME_EMAIL}`, textX, 22);

  // ── Horizontal rule ──
  doc.setDrawColor(10, 36, 99);
  doc.setLineWidth(0.5);
  doc.line(10, 27, pageW - 10, 27);

  // ── Report title ──
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.setTextColor(10, 36, 99);
  doc.text(reportTitle, 10, 34);

  let curY = 37;
  if (subLine) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(100, 100, 100);
    doc.text(subLine, 10, curY + 2);
    curY += 6;
  }

  // Reset colours
  doc.setTextColor(0, 0, 0);
  doc.setDrawColor(0, 0, 0);
  return curY + 4;   // return next Y position after header
}

function drawVMEFooter(doc: jsPDF) {
  const pages = doc.getNumberOfPages();
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setDrawColor(10, 36, 99);
    doc.setLineWidth(0.3);
    doc.line(10, pageH - 10, pageW - 10, pageH - 10);
    doc.setFontSize(7);
    doc.setTextColor(120, 120, 120);
    doc.text(`Generated on: ${new Date().toLocaleString("en-IN")}`, 10, pageH - 6);
    doc.text(`Page ${i} of ${pages}`, pageW - 10, pageH - 6, { align: "right" });
    doc.setTextColor(0, 0, 0);
  }
}

export async function exportTableToPdf(
  headers: string[],
  data: any[][],
  title: string,
  filename: string,
  opts?: {
    reportLabel?: string;   // e.g. "Sub-Contractors" / "Staff" / "Blue Collar Employees"
    siteName?: string;      // e.g. "KPR Site"
    dateLabel?: string;     // e.g. "25 Aug 2026"
    presentCount?: number;
    absentCount?: number;
    totalCount?: number;
    format?: "a4" | "a3";
    margin?: { left?: number; right?: number; top?: number; bottom?: number };
    fontSize?: number;
    headFontSize?: number;
    cellPadding?: number | { top: number; right: number; bottom: number; left: number };
    headCellPadding?: number | { top: number; right: number; bottom: number; left: number };
    columnStyles?: Record<number, any>;
  }
) {
  const doc = new jsPDF({ orientation: "landscape", format: opts?.format || "a4" });

  const subParts: string[] = [];
  if (opts?.siteName)    subParts.push(opts.siteName);
  if (opts?.reportLabel) subParts.push(opts.reportLabel);
  if (opts?.dateLabel)   subParts.push(opts.dateLabel);
  const subLine = subParts.join("  •  ") || undefined;

  let startY = await drawVMELetterhead(doc, title, subLine);

  // ── Summary stats bar (Auto-detect for attendance reports or when counts provided) ──
  const isAttendance = Boolean(
    opts?.presentCount !== undefined ||
    opts?.absentCount !== undefined ||
    title.toLowerCase().includes("attendance") ||
    headers.some(h => String(h).toUpperCase().includes("CHECK IN") || String(h).toUpperCase().includes("CHECKIN"))
  );

  if (isAttendance) {
    let pCount = opts?.presentCount;
    let aCount = opts?.absentCount;

    // Auto-detect present count from CHECK IN column if not supplied
    if (pCount === undefined) {
      const checkInColIdx = headers.findIndex(h =>
        String(h).toUpperCase().includes("CHECK IN") || String(h).toUpperCase().includes("CHECKIN")
      );
      if (checkInColIdx !== -1) {
        pCount = data.filter(row => {
          const val = row[checkInColIdx];
          if (val === null || val === undefined) return false;
          const s = String(val).trim();
          return s !== "" && s !== "—" && s !== "-" && s !== "–";
        }).length;
      } else {
        pCount = data.length;
      }
    }

    if (aCount === undefined) {
      aCount = Math.max(0, data.length - pCount);
    }

    const total = opts?.totalCount ? opts.totalCount : (pCount + aCount);

    const pageW = doc.internal.pageSize.getWidth();
    // Background fill
    doc.setFillColor(235, 242, 255);
    doc.rect(10, startY, pageW - 20, 13, "F");
    // Border
    doc.setDrawColor(10, 36, 99);
    doc.setLineWidth(0.3);
    doc.rect(10, startY, pageW - 20, 13, "S");
    // Left accent bar
    doc.setFillColor(10, 36, 99);
    doc.rect(10, startY, 3, 13, "F");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    // Present indicator & text
    doc.setFillColor(22, 101, 52);
    doc.rect(18, startY + 3, 3, 7, "F");
    doc.setTextColor(22, 101, 52);
    doc.text(`Present: ${pCount}`, 23, startY + 9);
    // Absent indicator & text
    doc.setFillColor(185, 28, 28);
    doc.rect(82, startY + 3, 3, 7, "F");
    doc.setTextColor(185, 28, 28);
    doc.text(`Absent: ${aCount}`, 87, startY + 9);
    // Total
    doc.setTextColor(30, 64, 175);
    doc.text(`Total: ${total}`, 150, startY + 9);
    doc.setTextColor(0, 0, 0);
    startY += 17;
  }

  autoTable(doc, {
    startY,
    head: [headers],
    body: data,
    margin: opts?.margin,
    styles: {
      fontSize: opts?.fontSize ?? 8,
      cellPadding: opts?.cellPadding ?? 2.5,
      lineColor: [220, 220, 220],
      lineWidth: 0.2,
      valign: "middle",
    },
    headStyles: {
      fillColor: [10, 36, 99],
      textColor: 255,
      fontStyle: "bold",
      fontSize: opts?.headFontSize ?? opts?.fontSize ?? 8,
      cellPadding: opts?.headCellPadding ?? 3,
      valign: "middle",
    },
    alternateRowStyles: { fillColor: [245, 247, 252] },
    columnStyles: opts?.columnStyles ?? { 0: { cellWidth: 10, halign: "center" } },
  });

  drawVMEFooter(doc);
  doc.save(filename);
}

export async function exportAttendanceToPdf(
  data: Record<string, any>[],
  keys: string[],
  headers: string[],
  dateRange: { from?: Date; to?: Date },
  filename: string,
  filterName: string = "",
  opts?: {
    reportLabel?: string;   // "Sub-Contractors" | "Staff" | "Blue Collar Employees"
    siteName?: string;      // "KPR" | "Factory" etc.
  }
) {
  const doc = new jsPDF({ orientation: "landscape" });

  // Create dates list
  const dates: Date[] = [];
  const start = dateRange.from ? new Date(dateRange.from) : new Date();
  const end   = dateRange.to   ? new Date(dateRange.to)   : new Date(start);
  start.setHours(0, 0, 0, 0);
  end.setHours(0, 0, 0, 0);

  let current = new Date(start);
  while (isBefore(current, end) || isSameDay(current, end)) {
    dates.push(new Date(current));
    current = addDays(current, 1);
  }

  // Group data by date (or single group if filterName provided)
  const groupedData: Record<string, any[][]> = {};

  if (filterName) {
    const startStr = format(start, "dd-MMM");
    const endStr   = format(end,   "dd-MMM");
    const safeFilter = filterName.replace(/[\[\]\*:\?\/\\\|]/g, "").trim();
    const groupName = (startStr === endStr
      ? `${startStr} ${safeFilter}`
      : `${startStr} to ${endStr} ${safeFilter}`
    ).trim() || "Filtered Data";

    groupedData[groupName] = [];
    data.forEach((row, idx) => {
      const rowValues = keys.map(k => {
        const val = row[k];
        if (typeof val === "boolean") return val ? "Yes" : "No";
        if (val === null || val === undefined) return "—";
        return String(val);
      });
      groupedData[groupName].push([idx + 1, ...rowValues]);
    });
  } else {
    dates.forEach(d => { groupedData[format(d, "dd-MM-yyyy")] = []; });
    data.forEach((row) => {
      const checkInStr = row._check_in_full || row._dates || row.check_in;
      let groupName = "Unknown Date";
      if (checkInStr && checkInStr !== "—") {
        const parts = checkInStr.split(" ");
        if (parts.length >= 1) groupName = parts[0].replace(/[\/:\\]/g, "-");
      }
      if (!groupedData[groupName]) groupedData[groupName] = [];
      const rowValues = keys.map(k => {
        const val = row[k];
        if (typeof val === "boolean") return val ? "Yes" : "No";
        if (val === null || val === undefined) return "—";
        return String(val);
      });
      groupedData[groupName].push([groupedData[groupName].length + 1, ...rowValues]);
    });
  }

  const finalHeaders = ["S.No", ...headers];
  const groups = Object.keys(groupedData);

  // Determine employee-type label (Rathinam → Blue Collar Employees)
  const getEmployeeTypeLabel = () => {
    if (opts?.reportLabel) return opts.reportLabel;
    const fl = filterName.toLowerCase();
    if (fl.includes("staff")) return "Staff";
    if (fl.includes("rathinam") || fl.includes("blue collar")) return "Blue Collar Employees";
    if (fl.includes("subcon") || fl.includes("sub-con") || fl.includes("contractor")) return "Sub-Contractors";
    return filterName || "All Employees";
  };
  const employeeTypeLabel = getEmployeeTypeLabel();
  const siteLabel = opts?.siteName ? `${opts.siteName} Site` : "";
  const dateLabel = dates.length === 1
    ? format(start, "dd MMM yyyy")
    : `${format(start, "dd MMM yyyy")} to ${format(end, "dd MMM yyyy")}`;

  // Count present / absent across ALL rows
  // check_in is "dd/MM/yyyy hh:mm a" when present, or "—" / "-" / null when absent
  const isAbsentValue = (v: any): boolean => {
    if (v === null || v === undefined) return true;
    const s = String(v).trim();
    return s === "" || s === "\u2014" || s === "-" || s === "\u2013";
  };
  const presentCount = data.filter(r => !isAbsentValue(r.check_in)).length;
  const absentCount  = data.length - presentCount;

  if (groups.length === 0) {
    await drawVMELetterhead(doc, "Attendance Report");
    doc.setFontSize(12);
    doc.text("No data available", 14, 55);
    drawVMEFooter(doc);
    doc.save(filename.endsWith(".pdf") ? filename : `${filename}.pdf`);
    return;
  }

  for (let i = 0; i < groups.length; i++) {
    const groupName  = groups[i];
    const groupData  = groupedData[groupName];

    if (i > 0) doc.addPage();

    // Build report title & sub-line
    const reportTitle = siteLabel
      ? `${siteLabel} — Attendance Report`
      : "Attendance Report";
    const subLineParts: string[] = [];
    if (employeeTypeLabel) subLineParts.push(`Type: ${employeeTypeLabel}`);
    subLineParts.push(`Period: ${dateLabel}`);
    if (groups.length > 1) subLineParts.push(`Date: ${groupName}`);
    const subLine = subLineParts.join("   •   ");

    let curY = await drawVMELetterhead(doc, reportTitle, subLine);

    // ── Summary stats bar ──
    const pageW = doc.internal.pageSize.getWidth();
    // Background fill
    doc.setFillColor(235, 242, 255);
    doc.rect(10, curY, pageW - 20, 13, "F");
    // Border
    doc.setDrawColor(10, 36, 99);
    doc.setLineWidth(0.3);
    doc.rect(10, curY, pageW - 20, 13, "S");
    // Left accent bar
    doc.setFillColor(10, 36, 99);
    doc.rect(10, curY, 3, 13, "F");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    // Present
    doc.setFillColor(22, 101, 52);
    doc.rect(18, curY + 3, 3, 7, "F");
    doc.setTextColor(22, 101, 52);
    doc.text(`Present: ${presentCount}`, 23, curY + 9);
    // Absent
    doc.setFillColor(185, 28, 28);
    doc.rect(82, curY + 3, 3, 7, "F");
    doc.setTextColor(185, 28, 28);
    doc.text(`Absent: ${absentCount}`, 87, curY + 9);
    // Total
    doc.setTextColor(30, 64, 175);
    doc.text(`Total: ${data.length}`, 150, curY + 9);
    doc.setTextColor(0, 0, 0);
    curY += 17;

    if (groupData.length > 0) {
      autoTable(doc, {
        startY: curY,
        head: [finalHeaders],
        body: groupData,
        styles: {
          fontSize: 8,
          cellPadding: 2.5,
          lineColor: [220, 220, 220],
          lineWidth: 0.2,
        },
        headStyles: {
          fillColor: [10, 36, 99],
          textColor: 255,
          fontStyle: "bold",
          fontSize: 8,
          cellPadding: 3,
        },
        alternateRowStyles: { fillColor: [245, 247, 252] },
        columnStyles: { 0: { cellWidth: 12, halign: "center" } },
      });
    } else {
      doc.setFont("helvetica", "italic");
      doc.setFontSize(10);
      doc.setTextColor(160, 160, 160);
      doc.text("No records for this date.", 14, curY + 8);
    }
  }

  drawVMEFooter(doc);
  doc.save(filename.endsWith(".pdf") ? filename : `${filename}.pdf`);
}

export async function exportDetailedAttendanceToPdf(
  processedEmployees: any[],
  dateRange: { from: Date; to: Date },
  filename: string,
  opts?: {
    reportLabel?: string;  // "Sub-Contractors" | "Staff" | "Blue Collar Employees"
    siteName?: string;
    viewMode?: "attendance" | "working_hours";
  }
) {
  const isWorkingHours = opts?.viewMode === "working_hours";
  const doc = new jsPDF({ orientation: "landscape" });

  const dates: Date[] = [];
  let current = new Date(dateRange.from);
  while (isBefore(current, dateRange.to) || isSameDay(current, dateRange.to)) {
    dates.push(new Date(current));
    current = addDays(current, 1);
  }

  const siteLabel = opts?.siteName ? `${opts.siteName} Site` : "";
  const typeLabel  = opts?.reportLabel || "";
  const dateLabel  = dates.length === 1
    ? format(dateRange.from, "dd MMM yyyy")
    : `${format(dateRange.from, "dd MMM yyyy")} to ${format(dateRange.to, "dd MMM yyyy")}`;

  const reportTitle = siteLabel
    ? `${siteLabel} — ${isWorkingHours ? "Detailed Working Calendar Report" : "Detailed Attendance Report"}`
    : (isWorkingHours ? "Detailed Working Calendar Report" : "Detailed Attendance Report");
  const subLineParts: string[] = [];
  if (typeLabel) subLineParts.push(`Type: ${typeLabel}`);
  subLineParts.push(`Period: ${dateLabel}`);
  const subLine = subLineParts.join("   •   ");

  const getEmpStatus = (emp: any, dStr: string): string => {
    if (emp?.events && emp.events[dStr]) {
      return String(emp.events[dStr].status || "").trim();
    }
    if (emp?.attendance && emp.attendance[dStr]) {
      return String(emp.attendance[dStr] || "").trim();
    }
    return "";
  };

  function getSymbolicStatus(status: string): { symbol: string; fill?: [number, number, number]; textColor: [number, number, number] } {
    const s = String(status || "").trim();
    if (s.includes("Present & Permission") || s === "P+Perm") {
      return { symbol: "P+Perm", fill: [209, 250, 229], textColor: [5, 150, 105] };
    }
    if (s.includes("Present & OD") || s === "P+OD") {
      return { symbol: "P+OD", fill: [209, 250, 229], textColor: [5, 150, 105] };
    }
    if (s.includes("Missed Punch") || s === "MP") {
      return { symbol: "MP", fill: [255, 237, 213], textColor: [234, 88, 12] };
    }
    if (s.includes("Comp Off (Half Day)") || s === "HD(CO)" || s.includes("Half Day (CO)")) {
      return { symbol: "HD(CO)", fill: [254, 243, 199], textColor: [180, 83, 9] };
    }
    if (s.includes("Comp Off") || s.includes("Present (CO)") || s === "CO" || s === "P(CO)") {
      return { symbol: "P(CO)", fill: [209, 250, 229], textColor: [5, 150, 105] };
    }
    if (s.includes("Half Day (OD)") || s === "HD(OD)" || s.includes("HD (OD)")) {
      return { symbol: "HD(OD)", fill: [224, 231, 255], textColor: [67, 56, 202] };
    }
    if (s.startsWith("Half Day (") || s.includes("HD (") || s.includes("HD(CL)") || s.includes("HD(EL)") || s.includes("HD(SL)") || s.includes("HD(L)") || s === "HD(P)") {
      const match = s.match(/Half Day \(([^)]+)\)/i) || s.match(/HD \(([^)]+)\)/i) || s.match(/HD\(([^)]+)\)/i);
      const code = match ? match[1] : "L";
      return { symbol: `HD(${code})`, fill: [243, 232, 255], textColor: [126, 34, 206] };
    }
    if (s.includes("Present (Holiday)") || s.includes("Holiday (Present)") || s === "P(H)" || s === "H(P)") {
      return { symbol: "P(H)", fill: [209, 250, 229], textColor: [5, 150, 105] };
    }
    if (s.includes("Holiday") || s === "H") {
      return { symbol: "H", fill: [243, 232, 255], textColor: [126, 34, 206] };
    }
    if (s.includes("Half Day") || s === "HD" || s === "partial") {
      return { symbol: "HD", fill: [254, 243, 199], textColor: [180, 83, 9] };
    }
    if (s.includes("Present") || s === "P" || s === "present") {
      return { symbol: "P", fill: [220, 252, 231], textColor: [22, 101, 52] };
    }
    if (s.includes("Week Off") || s === "WO") {
      return { symbol: "WO", fill: [241, 245, 249], textColor: [71, 85, 105] };
    }
    if (s.includes("LOP") || s === "lop") {
      return { symbol: "LOP", fill: [255, 228, 230], textColor: [190, 18, 60] };
    }
    if (s.includes("OD") || s === "od" || s.includes("On Duty")) {
      return { symbol: "OD", fill: [238, 242, 255], textColor: [79, 70, 229] };
    }
    if (s.includes("Permission") || s === "PRM" || s === "Perm") {
      return { symbol: "PRM", fill: [207, 250, 254], textColor: [8, 145, 178] };
    }
    if (s.includes("Leave") || s === "L" || s.includes("CL") || s.includes("SL") || s.includes("EL")) {
      const match = s.match(/(?:Leave \(([^)]+)\)|(?:CL|SL|EL|PL))/i);
      const code = match ? match[1] || match[0] : "L";
      return { symbol: code.toUpperCase(), fill: [239, 246, 255], textColor: [29, 78, 216] };
    }
    if (s.includes("Absent") || s === "A" || s === "missing") {
      return { symbol: "A", fill: [254, 226, 226], textColor: [220, 38, 38] };
    }
    if (!s || s === "—") {
      return { symbol: "—", textColor: [148, 163, 184] };
    }
    return { symbol: s, textColor: [100, 116, 139] };
  }

  // Compute present / absent per day or total work hours per day
  const presentPerDay: Record<string, number> = {};
  const absentPerDay:  Record<string, number> = {};
  const workHrsPerDay: Record<string, number> = {};

  dates.forEach(d => {
    const dStr = format(d, "yyyy-MM-dd");
    let p = 0, a = 0, wh = 0;
    processedEmployees.forEach(emp => {
      const s = getEmpStatus(emp, dStr);
      const cellWh = Number(emp.events?.[dStr]?.workHrs) || 0;
      wh += cellWh;

      if (s.includes("Present") || s === "P" || s === "present" || s === "P+Perm" || s === "P+OD" || s.includes("OD") || s === "od") {
        p++;
      } else if (s.includes("Half Day") || s === "HD" || s.includes("HD (") || s === "partial") {
        p += 0.5;
        a += 0.5;
      } else if (s.includes("Absent") || s === "A" || s === "missing" || s.includes("LOP") || s === "lop") {
        a++;
      }
    });
    presentPerDay[dStr] = p;
    absentPerDay[dStr]  = a;
    workHrsPerDay[dStr] = wh;
  });
  const totalPresent = Object.values(presentPerDay).reduce((s, v) => s + v, 0);
  const totalAbsent  = Object.values(absentPerDay).reduce((s, v) => s + v, 0);
  const grandTotalWorkHrs = Object.values(workHrsPerDay).reduce((s, v) => s + v, 0);

  const headers: any[] = [
    { content: "Emp Code" },
    { content: "Name" },
    { content: "Department" },
    ...dates.map(d => ({ content: " \n \n \n \n ", rawDate: format(d, "dd-MMM") })),
    ...(isWorkingHours ? [{ content: "Total\nHrs" }] : [])
  ];
  const tableData: any[][] = [];

  processedEmployees.forEach((emp) => {
    const code = emp.empCode || emp.emp_code || emp.employee_id || emp.id || "—";
    const name = emp.empName || emp.name || "—";
    const dept = emp.deptName && emp.deptName !== "—" ? emp.deptName : (emp.department && emp.department !== "—" ? emp.department : (emp.contractorName || emp.contractor || "Staff"));
    const row: any[] = [code, name, dept];
    let rowWorkHrs = 0;

    dates.forEach(d => {
      const dStr = format(d, "yyyy-MM-dd");
      const rawStatus = getEmpStatus(emp, dStr);

      if (isWorkingHours) {
        const cellWh = Number(emp.events?.[dStr]?.workHrs) || 0;
        rowWorkHrs += cellWh;
        if (cellWh > 0) {
          const symbol = cellWh % 1 === 0 ? String(cellWh) : cellWh.toFixed(1);
          row.push({ content: "", sym: { symbol, fill: [220, 252, 231], textColor: [22, 101, 52] } });
        } else if (rawStatus.includes("Week Off") || rawStatus === "WO") {
          row.push({ content: "", sym: { symbol: "WO", fill: [241, 245, 249], textColor: [71, 85, 105] } });
        } else if (rawStatus.includes("Holiday") || rawStatus === "H") {
          row.push({ content: "", sym: { symbol: "H", fill: [243, 232, 255], textColor: [126, 34, 206] } });
        } else {
          row.push({ content: "", sym: { symbol: "—", textColor: [148, 163, 184] } });
        }
      } else {
        const sym = getSymbolicStatus(rawStatus);
        row.push({ content: "", sym });
      }
    });

    if (isWorkingHours) {
      row.push({
        content: String(Math.round(rowWorkHrs * 10) / 10),
        styles: { fontStyle: "bold", halign: "right", textColor: [15, 23, 42] }
      });
    }

    tableData.push(row);
  });

  let curY = await drawVMELetterhead(doc, reportTitle, subLine);

  // ── Summary stats bar ──
  const pageW = doc.internal.pageSize.getWidth();
  doc.setFillColor(235, 242, 255);
  doc.rect(10, curY, pageW - 20, 13, "F");
  doc.setDrawColor(10, 36, 99);
  doc.setLineWidth(0.3);
  doc.rect(10, curY, pageW - 20, 13, "S");
  doc.setFillColor(10, 36, 99);
  doc.rect(10, curY, 3, 13, "F");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  if (isWorkingHours) {
    doc.setFillColor(22, 101, 52);
    doc.rect(18, curY + 3, 3, 7, "F");
    doc.setTextColor(22, 101, 52);
    doc.text(`Total Work Hours: ${Math.round(grandTotalWorkHrs * 10) / 10} Hrs`, 23, curY + 9);
    doc.setTextColor(30, 64, 175);
    doc.text(`Employees: ${processedEmployees.length}`, 190, curY + 9);
  } else {
    doc.setFillColor(22, 101, 52);
    doc.rect(18, curY + 3, 3, 7, "F");
    doc.setTextColor(22, 101, 52);
    doc.text(`Present (total): ${totalPresent}`, 23, curY + 9);
    doc.setFillColor(185, 28, 28);
    doc.rect(105, curY + 3, 3, 7, "F");
    doc.setTextColor(185, 28, 28);
    doc.text(`Absent (total): ${totalAbsent}`, 110, curY + 9);
    doc.setTextColor(30, 64, 175);
    doc.text(`Employees: ${processedEmployees.length}`, 190, curY + 9);
  }
  doc.setTextColor(0, 0, 0);
  curY += 17;

  // ── Legend Bar ──
  const legendItems = isWorkingHours
    ? [
        { label: "8.0", name: "Work Hours", color: [22, 101, 52] as [number, number, number], bg: [220, 252, 231] as [number, number, number] },
        { label: "WO", name: "Week Off", color: [71, 85, 105] as [number, number, number], bg: [241, 245, 249] as [number, number, number] },
        { label: "H", name: "Holiday", color: [126, 34, 206] as [number, number, number], bg: [243, 232, 255] as [number, number, number] },
        { label: "—", name: "No Punch / 0 Hrs", color: [100, 116, 139] as [number, number, number], bg: [241, 245, 249] as [number, number, number] },
      ]
    : [
        { label: "P", name: "Present", color: [22, 101, 52] as [number, number, number], bg: [220, 252, 231] as [number, number, number] },
        { label: "A", name: "Absent", color: [220, 38, 38] as [number, number, number], bg: [254, 226, 226] as [number, number, number] },
        { label: "HD", name: "Half Day", color: [180, 83, 9] as [number, number, number], bg: [254, 243, 199] as [number, number, number] },
        { label: "HD(L)", name: "HD Leave", color: [126, 34, 206] as [number, number, number], bg: [243, 232, 255] as [number, number, number] },
        { label: "L/CL/SL", name: "Leave", color: [29, 78, 216] as [number, number, number], bg: [239, 246, 255] as [number, number, number] },
        { label: "OD", name: "On Duty", color: [79, 70, 229] as [number, number, number], bg: [238, 242, 255] as [number, number, number] },
        { label: "MP", name: "Missed Punch", color: [234, 88, 12] as [number, number, number], bg: [255, 237, 213] as [number, number, number] },
        { label: "WO", name: "Week Off", color: [71, 85, 105] as [number, number, number], bg: [241, 245, 249] as [number, number, number] },
        { label: "H", name: "Holiday", color: [126, 34, 206] as [number, number, number], bg: [243, 232, 255] as [number, number, number] },
        { label: "CO", name: "Comp Off", color: [5, 150, 105] as [number, number, number], bg: [209, 250, 229] as [number, number, number] },
      ];

  doc.setFont("helvetica", "normal");
  doc.setFontSize(6.5);
  let legX = 10;
  legendItems.forEach(item => {
    doc.setFillColor(item.bg[0], item.bg[1], item.bg[2]);
    doc.roundedRect(legX, curY, 8, 4, 0.5, 0.5, "F");
    doc.setFont("helvetica", "bold");
    doc.setTextColor(item.color[0], item.color[1], item.color[2]);
    doc.text(item.label, legX + 4, curY + 3, { align: "center" });

    doc.setFont("helvetica", "normal");
    doc.setTextColor(70, 70, 70);
    doc.text(`= ${item.name}`, legX + 9, curY + 3);
    legX += doc.getTextWidth(`= ${item.name}`) + 12;
  });
  doc.setTextColor(0, 0, 0);
  curY += 7;

  autoTable(doc, {
    startY: curY,
    head: [headers],
    body: tableData,
    styles: {
      fontSize: 6.5,
      cellPadding: 0.8,
      halign: "center",
      valign: "middle",
      lineColor: [220, 220, 220],
      lineWidth: 0.2,
    },
    headStyles: {
      fillColor: [10, 36, 99],
      textColor: 255,
      fontStyle: "bold",
    },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      0: { halign: "left", cellWidth: 15 },
      1: { halign: "left", cellWidth: 28 },
      2: { halign: "left", cellWidth: 20 },
      ...(isWorkingHours ? { [headers.length - 1]: { halign: "right", fontStyle: "bold", cellWidth: 13 } } : {}),
    },
    didDrawCell: (data) => {
      if (data.section === "head" && data.column.index >= 3) {
        const raw: any = data.cell.raw;
        if (raw && raw.rawDate) {
          const { x, y, width, height } = data.cell;
          doc.setTextColor(255);
          doc.setFontSize(6.5);
          doc.text(raw.rawDate, x + width / 2 + 1, y + height - 2, { angle: 90 });
        }
      } else if (data.section === "body" && data.column.index >= 3) {
        const raw: any = data.cell.raw;
        if (raw && typeof raw === "object" && raw.sym) {
          const { x, y, width, height } = data.cell;
          const { symbol, fill, textColor } = raw.sym;

          if (fill) {
            doc.setFillColor(fill[0], fill[1], fill[2]);
            doc.roundedRect(x + 0.3, y + 0.3, width - 0.6, height - 0.6, 0.4, 0.4, "F");
          }

          doc.setFont("helvetica", "bold");
          const len = symbol.length;
          const fontSize = len >= 7 ? 4 : len >= 5 ? 4.6 : len >= 3 ? 5.2 : 6.2;
          doc.setFontSize(fontSize);
          doc.setTextColor(textColor[0], textColor[1], textColor[2]);
          doc.text(symbol, x + width / 2, y + height / 2 + fontSize * 0.32, { align: "center" });
        }
      }
    },
  });

  drawVMEFooter(doc);
  doc.save(filename.endsWith(".pdf") ? filename : `${filename}.pdf`);
}

export async function exportPayrollToPdf(
  rows: any[],
  title: string,
  filename: string,
  isStaff: boolean = false,
) {
  const doc = new jsPDF({ orientation: "landscape", format: "a3" });

  const headers = [
    "S.No", "Emp ID", "Name", "Designation", "Department",
    "Paid", "LOP", "CL", "SL", "EL", "CO", "HD", "OD",
    "Basic", "HRA", "Medical", "Travel",
    "Special", ...(isStaff ? ["PLI"] : []), "Gross", "PF", "ESI", "Prof Tax", "Advance",
    "Others", "IT", "Total Ded", "Net Salary", "Status"
  ];

  const data = rows.map(r => [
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
    Math.round(r.basic || 0).toLocaleString("en-IN"),
    Math.round(r.hra || 0).toLocaleString("en-IN"),
    Math.round(r.medical || 0).toLocaleString("en-IN"),
    Math.round(r.travel || 0).toLocaleString("en-IN"),
    Math.round(r.special || 0).toLocaleString("en-IN"),
    ...(isStaff ? [Math.round((r as any).pli ?? (r as any).ot ?? 0).toLocaleString("en-IN")] : []),
    Math.round(r.gross_salary || 0).toLocaleString("en-IN"),
    Math.round(r.pf || 0).toLocaleString("en-IN"),
    Math.round(r.esi || 0).toLocaleString("en-IN"),
    Math.round(r.professional_tax || 0).toLocaleString("en-IN"),
    Math.round(r.advance || 0).toLocaleString("en-IN"),
    Math.round(r.others || 0).toLocaleString("en-IN"),
    Math.round((r as any).it || 0).toLocaleString("en-IN"),
    Math.round(r.total_deductions || 0).toLocaleString("en-IN"),
    Math.round(r.net_salary || 0).toLocaleString("en-IN"),
    r.status
  ]);

  // Top Accent Bar
  doc.setFillColor(30, 58, 138);
  doc.rect(0, 0, 420, 2.5, "F");

  // Load Logo from Company Settings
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
      doc.addImage(img, 'PNG', 14, 6, 44, 17);
    }
  } catch (e) {
    console.error("Could not load logo", e);
  }

  // Header Titles
  doc.setFontSize(15);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(15, 23, 42);
  doc.text(title, 62, 13);

  doc.setFontSize(8);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(100, 116, 139);
  doc.text("Monthly Salary Statement • Detailed Attendance, Leave & Deduction Breakdown", 62, 18.5);

  // Meta Info
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text("Confidential Payroll Document", 406, 13, { align: "right" });
  doc.text(`Generated: ${format(new Date(), "dd-MMM-yyyy hh:mm a")}`, 406, 18.5, { align: "right" });

  // Calculate Metrics
  const totalEmployees = rows.length;
  const totalPaidDays = rows.reduce((s, r) => s + (Number(r.paid_days) || 0), 0);
  const totalLopDays = rows.reduce((s, r) => s + (Number(r.lop_days) || 0), 0);
  const totalCL = rows.reduce((s, r) => s + (Number(r.cl) || 0), 0);
  const totalSL = rows.reduce((s, r) => s + (Number(r.sl) || 0), 0);
  const totalEL = rows.reduce((s, r) => s + (Number(r.el) || 0), 0);
  const totalCO = rows.reduce((s, r) => s + (Number(r.co) || 0), 0);
  const totalHD = rows.reduce((s, r) => s + (Number(r.hd) || 0), 0);
  const totalOD = rows.reduce((s, r) => s + (Number(r.od) || 0), 0);
  const totalGross = rows.reduce((s, r) => s + (Number(r.gross_salary) || 0), 0);
  const totalDeductions = rows.reduce((s, r) => s + (Number(r.total_deductions) || 0), 0);
  const totalNet = rows.reduce((s, r) => s + (Number(r.net_salary) || 0), 0);
  const totalBasic = rows.reduce((s, r) => s + (Number(r.basic) || 0), 0);
  const totalHRA = rows.reduce((s, r) => s + (Number(r.hra) || 0), 0);
  const totalMedical = rows.reduce((s, r) => s + (Number(r.medical) || 0), 0);
  const totalTravel = rows.reduce((s, r) => s + (Number(r.travel) || 0), 0);
  const totalSpecial = rows.reduce((s, r) => s + (Number(r.special) || 0), 0);
  const totalOTPLI = rows.reduce((s, r) => s + (Number(isStaff ? (r.pli ?? r.ot ?? 0) : (r.ot ?? 0)) || 0), 0);
  const totalPF = rows.reduce((s, r) => s + (Number(r.pf) || 0), 0);
  const totalESI = rows.reduce((s, r) => s + (Number(r.esi) || 0), 0);
  const totalPT = rows.reduce((s, r) => s + (Number(r.professional_tax) || 0), 0);
  const totalAdvance = rows.reduce((s, r) => s + (Number(r.advance) || 0), 0);
  const totalOthers = rows.reduce((s, r) => s + (Number(r.others) || 0), 0);
  const totalIT = rows.reduce((s, r) => s + (Number((r as any).it) || 0), 0);

  // Helper to draw clean metric cards
  const drawMetricCard = (
    x: number,
    y: number,
    w: number,
    h: number,
    bg: [number, number, number],
    border: [number, number, number],
    label: string,
    labelColor: [number, number, number],
    value: string,
    valueColor: [number, number, number],
    valSize: number = 9.5,
    subValue?: string,
    subColor?: [number, number, number]
  ) => {
    doc.setFillColor(bg[0], bg[1], bg[2]);
    doc.setDrawColor(border[0], border[1], border[2]);
    doc.setLineWidth(0.3);
    doc.roundedRect(x, y, w, h, 2, 2, "FD");

    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.5);
    doc.setTextColor(labelColor[0], labelColor[1], labelColor[2]);
    doc.text(label, x + 3.5, y + 4.8);

    doc.setFontSize(valSize);
    doc.setTextColor(valueColor[0], valueColor[1], valueColor[2]);
    doc.text(value, x + 3.5, y + 11.5);

    if (subValue) {
      doc.setFontSize(6.2);
      doc.setFont("helvetica", "normal");
      const sc = subColor || labelColor;
      doc.setTextColor(sc[0], sc[1], sc[2]);
      doc.text(subValue, x + 3.5, y + 16);
    }
  };

  // Metric Cards (6 cards spanning 14mm to 406mm)
  // 1. Employees Card
  drawMetricCard(
    14, 24, 38, 18,
    [248, 250, 252], [203, 213, 225],
    "TOTAL EMPLOYEES", [71, 85, 105],
    `${totalEmployees}`, [15, 23, 42], 11,
    "Active Staff / Workers"
  );

  // 2. Attendance Days Card
  drawMetricCard(
    55, 24, 52, 18,
    [240, 253, 244], [187, 247, 208],
    "ATTENDANCE DAYS", [22, 101, 52],
    `Paid: ${totalPaidDays.toFixed(1)}  |  LOP: ${totalLopDays.toFixed(1)}`, [22, 101, 52], 9,
    "Total Paid Days / LOP Days"
  );

  // 3. Leave Types (All Counts) Card
  drawMetricCard(
    110, 24, 125, 18,
    [240, 249, 255], [186, 230, 253],
    "LEAVE TYPES ALL COUNTS", [3, 105, 161],
    `CL: ${totalCL.toFixed(1)}   SL: ${totalSL.toFixed(1)}   EL: ${totalEL.toFixed(1)}   CO: ${totalCO.toFixed(1)}`, [3, 105, 161], 8,
    `HD (Half Day): ${totalHD.toFixed(1)}   •   OD (On Duty): ${totalOD.toFixed(1)}   •   Total: ${(totalCL + totalSL + totalEL + totalCO + totalHD + totalOD).toFixed(1)}`
  );

  // 4. Gross Salary Card
  drawMetricCard(
    238, 24, 53, 18,
    [239, 246, 255], [191, 219, 254],
    "TOTAL GROSS SALARY", [29, 78, 216],
    `INR ${Math.round(totalGross).toLocaleString("en-IN")}`, [29, 78, 216], 9.5,
    "Gross Before Deductions"
  );

  // 5. Total Deductions Card
  drawMetricCard(
    294, 24, 53, 18,
    [255, 241, 242], [254, 205, 211],
    "TOTAL DEDUCTIONS", [190, 18, 60],
    `INR ${Math.round(totalDeductions).toLocaleString("en-IN")}`, [190, 18, 60], 9.5,
    "PF, ESI, PT, Advance, Tax"
  );

  // 6. Net Salary Card
  drawMetricCard(
    350, 24, 56, 18,
    [236, 253, 245], [167, 243, 208],
    "TOTAL NET SALARY", [21, 128, 61],
    `INR ${Math.round(totalNet).toLocaleString("en-IN")}`, [21, 128, 61], 10,
    "Net Salary Disbursement"
  );

  // AutoTable
  autoTable(doc, {
    startY: 46,
    head: [headers],
    body: data,
    foot: [[
      "Total",
      "",
      `${totalEmployees} Emps`,
      "",
      "",
      totalPaidDays.toFixed(1),
      totalLopDays.toFixed(1),
      totalCL.toFixed(1),
      totalSL.toFixed(1),
      totalEL.toFixed(1),
      totalCO.toFixed(1),
      totalHD.toFixed(1),
      totalOD.toFixed(1),
      Math.round(totalBasic).toLocaleString("en-IN"),
      Math.round(totalHRA).toLocaleString("en-IN"),
      Math.round(totalMedical).toLocaleString("en-IN"),
      Math.round(totalTravel).toLocaleString("en-IN"),
      Math.round(totalSpecial).toLocaleString("en-IN"),
      ...(isStaff ? [Math.round(totalOTPLI).toLocaleString("en-IN")] : []),
      Math.round(totalGross).toLocaleString("en-IN"),
      Math.round(totalPF).toLocaleString("en-IN"),
      Math.round(totalESI).toLocaleString("en-IN"),
      Math.round(totalPT).toLocaleString("en-IN"),
      Math.round(totalAdvance).toLocaleString("en-IN"),
      Math.round(totalOthers).toLocaleString("en-IN"),
      Math.round(totalIT).toLocaleString("en-IN"),
      Math.round(totalDeductions).toLocaleString("en-IN"),
      Math.round(totalNet).toLocaleString("en-IN"),
      "",
    ]],
    styles: { fontSize: 7, cellPadding: 1.5, valign: 'middle' },
    // ONE unique color for the entire header row across all columns: Corporate Deep Navy
    headStyles: { fillColor: [30, 58, 138], textColor: [255, 255, 255], halign: 'center', fontStyle: 'bold', fontSize: 7 },
    footStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], halign: 'center', fontStyle: 'bold', fontSize: 7 },
    showFoot: 'lastPage',
    alternateRowStyles: { fillColor: [248, 250, 252] },
    didParseCell: (hookData) => {
      const c = hookData.column.index;
      // Keep entire header row uniformly Corporate Deep Navy
      if (hookData.section === 'head') {
        return;
      }
      
      if (hookData.section === 'body') {
        const rawStr = String(hookData.cell.raw ?? "0").replace(/,/g, '');
        const rawVal = Number(rawStr) || 0;

        // Apply respective pastel colors on cells for Paid days, LOP days, and all leave types:
        if (c === 5) {
          // Paid Days (Mint)
          hookData.cell.styles.fillColor = [236, 253, 245];
          hookData.cell.styles.textColor = [6, 95, 70];
          if (rawVal > 0) hookData.cell.styles.fontStyle = 'bold';
        } else if (c === 6) {
          // LOP Days (Rose/Pink)
          hookData.cell.styles.fillColor = [255, 228, 230];
          hookData.cell.styles.textColor = [190, 18, 60];
          if (rawVal > 0) hookData.cell.styles.fontStyle = 'bold';
        } else if (c === 7) {
          // CL (Sky Blue)
          hookData.cell.styles.fillColor = [224, 242, 254];
          hookData.cell.styles.textColor = [3, 105, 161];
          if (rawVal > 0) hookData.cell.styles.fontStyle = 'bold';
        } else if (c === 8) {
          // SL (Amber)
          hookData.cell.styles.fillColor = [254, 243, 199];
          hookData.cell.styles.textColor = [180, 83, 9];
          if (rawVal > 0) hookData.cell.styles.fontStyle = 'bold';
        } else if (c === 9) {
          // EL (Indigo)
          hookData.cell.styles.fillColor = [224, 231, 255];
          hookData.cell.styles.textColor = [67, 56, 202];
          if (rawVal > 0) hookData.cell.styles.fontStyle = 'bold';
        } else if (c === 10) {
          // CO (Teal)
          hookData.cell.styles.fillColor = [204, 251, 241];
          hookData.cell.styles.textColor = [15, 118, 110];
          if (rawVal > 0) hookData.cell.styles.fontStyle = 'bold';
        } else if (c === 11) {
          // HD (Yellow)
          hookData.cell.styles.fillColor = [254, 249, 195];
          hookData.cell.styles.textColor = [161, 98, 7];
          if (rawVal > 0) hookData.cell.styles.fontStyle = 'bold';
        } else if (c === 12) {
          // OD (Purple)
          hookData.cell.styles.fillColor = [243, 232, 255];
          hookData.cell.styles.textColor = [126, 34, 206];
          if (rawVal > 0) hookData.cell.styles.fontStyle = 'bold';
        } else if (c === (isStaff ? 19 : 18)) {
          // Gross (Soft Blue)
          hookData.cell.styles.fillColor = [239, 246, 255];
          hookData.cell.styles.fontStyle = 'bold';
        } else if (c === (isStaff ? 23 : 22) && rawVal > 0) {
          // Advance (Loan EMI)
          hookData.cell.styles.fillColor = [254, 226, 226];
          hookData.cell.styles.textColor = [153, 27, 27];
          hookData.cell.styles.fontStyle = 'bold';
        } else if (c === (isStaff ? 26 : 25)) {
          // Total Ded
          hookData.cell.styles.fillColor = [255, 241, 242];
          hookData.cell.styles.fontStyle = 'bold';
        } else if (c >= (isStaff ? 20 : 19) && c <= (isStaff ? 25 : 24)) {
          // Deductions (Soft Peach)
          hookData.cell.styles.fillColor = [255, 247, 237];
        } else if (c === (isStaff ? 27 : 26)) {
          // Net Salary (Emerald)
          hookData.cell.styles.fillColor = [220, 252, 231];
          hookData.cell.styles.textColor = [22, 101, 52];
          hookData.cell.styles.fontStyle = 'bold';
        }
      } else if (hookData.section === 'foot') {
        if (c === 5) {
          hookData.cell.styles.fillColor = [236, 253, 245];
          hookData.cell.styles.textColor = [6, 95, 70];
        } else if (c === 6) {
          hookData.cell.styles.fillColor = [255, 228, 230];
          hookData.cell.styles.textColor = [190, 18, 60];
        } else if (c === 7) {
          hookData.cell.styles.fillColor = [224, 242, 254];
          hookData.cell.styles.textColor = [3, 105, 161];
        } else if (c === 8) {
          hookData.cell.styles.fillColor = [254, 243, 199];
          hookData.cell.styles.textColor = [180, 83, 9];
        } else if (c === 9) {
          hookData.cell.styles.fillColor = [224, 231, 255];
          hookData.cell.styles.textColor = [67, 56, 202];
        } else if (c === 10) {
          hookData.cell.styles.fillColor = [204, 251, 241];
          hookData.cell.styles.textColor = [15, 118, 110];
        } else if (c === 11) {
          hookData.cell.styles.fillColor = [254, 249, 195];
          hookData.cell.styles.textColor = [161, 98, 7];
        } else if (c === 12) {
          hookData.cell.styles.fillColor = [243, 232, 255];
          hookData.cell.styles.textColor = [126, 34, 206];
        } else if (c === (isStaff ? 19 : 18)) {
          hookData.cell.styles.fillColor = [239, 246, 255];
          hookData.cell.styles.textColor = [29, 78, 216];
        } else if (c === (isStaff ? 26 : 25)) {
          hookData.cell.styles.fillColor = [255, 241, 242];
          hookData.cell.styles.textColor = [190, 18, 60];
        } else if (c === (isStaff ? 27 : 26)) {
          hookData.cell.styles.fillColor = [220, 252, 231];
          hookData.cell.styles.textColor = [22, 101, 52];
        }
      }
    },
    columnStyles: {
      0: { halign: 'center', cellWidth: 9 },   // S.No
      1: { halign: 'center', cellWidth: 15 },  // Emp ID
      2: { halign: 'left', cellWidth: 26 },    // Name
      3: { halign: 'left', cellWidth: 19 },    // Designation
      4: { halign: 'left', cellWidth: 19 },    // Department
      5: { halign: 'center', cellWidth: 11 },  // Paid Days
      6: { halign: 'center', cellWidth: 11 },  // LOP Days
      7: { halign: 'center', cellWidth: 9 },   // CL
      8: { halign: 'center', cellWidth: 9 },   // SL
      9: { halign: 'center', cellWidth: 9 },   // EL
      10: { halign: 'center', cellWidth: 9 },  // CO
      11: { halign: 'center', cellWidth: 9 },  // HD
      12: { halign: 'center', cellWidth: 9 },  // OD
      13: { halign: 'right', cellWidth: 15 },  // Basic
      14: { halign: 'right', cellWidth: 13 },  // HRA
      15: { halign: 'right', cellWidth: 13 },  // Medical
      16: { halign: 'right', cellWidth: 13 },  // Travel
      17: { halign: 'right', cellWidth: 13 },  // Special
      18: { halign: 'right', cellWidth: 13 },  // PLI / OT
      19: { halign: 'right', cellWidth: 15, fontStyle: 'bold' }, // Gross
      20: { halign: 'right', cellWidth: 13 },  // PF
      21: { halign: 'right', cellWidth: 12 },  // ESI
      22: { halign: 'right', cellWidth: 13 },  // Prof Tax
      23: { halign: 'right', cellWidth: 13 },  // Advance
      24: { halign: 'right', cellWidth: 12 },  // Others
      25: { halign: 'right', cellWidth: 12 },  // IT
      26: { halign: 'right', cellWidth: 14, fontStyle: 'bold' }, // Total Ded
      27: { halign: 'right', cellWidth: 16, fontStyle: 'bold' }, // Net Salary
      28: { halign: 'center', cellWidth: 14 }, // Status
    } as any,
    didDrawPage: (pageData) => {
      const pageCount = (doc as any).internal.getNumberOfPages();
      doc.setFontSize(7);
      doc.setFont("helvetica", "normal");
      doc.setTextColor(148, 163, 184);
      doc.text(
        `Generated on ${format(new Date(), "dd-MMM-yyyy hh:mm a")}  •  Page ${pageData.pageNumber} of ${pageCount}${getCompanySettings()?.company_name ? `  •  ${getCompanySettings()!.company_name}` : ""}`,
        14,
        292
      );
    }
  });

  doc.save(filename.endsWith(".pdf") ? filename : `${filename}.pdf`);
}
