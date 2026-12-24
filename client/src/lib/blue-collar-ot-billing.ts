import { supabase } from "@/integrations/supabase/client";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { format } from "date-fns";
import vmeLogoImg from "@/assets/vme-logo.png";
import { getCompanySettings, getCompanyLogoDataUrl, getCompanyLogoUrl } from "@/lib/company-settings";

export interface BlueCollarOtBillItem {
  date: string;
  in_time: string;
  out_time: string;
  dept_in_time?: string;
  dept_out_time?: string;
  work_hours: string;
  ot_hours: number;
  reason?: string;
}

export interface BlueCollarOtBill {
  id?: string;
  bill_number: string;
  bill_date: string;
  emp_code: string;
  emp_name: string;
  contractor: string;
  department: string;
  designation: string;
  in_charge_name: string;
  start_date: string;
  end_date: string;
  total_ot_hours: number;
  items: BlueCollarOtBillItem[];
  status: "Draft" | "Pending HR Approval" | "Approved" | "Rejected";
  created_at?: string;
  updated_at?: string;
}

/**
 * Fetch all Blue Collar OT Bills (from Supabase)
 */
export async function fetchBlueCollarOtBills(department?: string): Promise<BlueCollarOtBill[]> {
  try {
    let query = (supabase as any)
      .from("blue_collar_employees_ot_billing")
      .select("*")
      .order("created_at", { ascending: false });

    if (department && department !== "All") {
      query = query.eq("department", department);
    }

    const { data, error } = await query;
    if (error) {
      console.warn("Could not query blue_collar_employees_ot_billing table:", error.message);
      return [];
    }

    const formatted: BlueCollarOtBill[] = (data || []).map((r: any) => ({
      id: r.id,
      bill_number: r.bill_number,
      bill_date: r.bill_date,
      emp_code: r.emp_code,
      emp_name: r.emp_name,
      contractor: r.contractor || "Rathinam",
      department: r.department,
      designation: r.designation || "—",
      in_charge_name: r.in_charge_name || "—",
      start_date: r.start_date,
      end_date: r.end_date,
      total_ot_hours: Number(r.total_ot_hours || 0),
      items: Array.isArray(r.items) ? r.items : (typeof r.items === "string" ? JSON.parse(r.items) : []),
      status: r.status || "Draft",
      created_at: r.created_at,
      updated_at: r.updated_at,
    }));

    return formatted;
  } catch (err) {
    console.error("Error fetching Blue Collar OT bills:", err);
    return [];
  }
}

/**
 * Save or update a Blue Collar OT Bill
 */
export async function saveBlueCollarOtBill(bill: BlueCollarOtBill): Promise<{ success: boolean; data?: BlueCollarOtBill; error?: string }> {
  try {
    const payload = {
      bill_number: bill.bill_number,
      bill_date: bill.bill_date || format(new Date(), "yyyy-MM-dd"),
      emp_code: bill.emp_code,
      emp_name: bill.emp_name,
      contractor: bill.contractor || "Rathinam",
      department: bill.department,
      designation: bill.designation || "—",
      in_charge_name: bill.in_charge_name || "—",
      start_date: bill.start_date,
      end_date: bill.end_date,
      total_ot_hours: Number(bill.total_ot_hours || 0),
      items: bill.items || [],
      status: bill.status || "Draft",
      updated_at: new Date().toISOString(),
    };

    let resultData: any = null;

    if (bill.id && !bill.id.startsWith("local_")) {
      const { data, error } = await (supabase as any)
        .from("blue_collar_employees_ot_billing")
        .update(payload)
        .eq("id", bill.id)
        .select()
        .maybeSingle();

      if (error) throw error;
      resultData = data;
    } else {
      const { data, error } = await (supabase as any)
        .from("blue_collar_employees_ot_billing")
        .insert({ ...payload, created_at: new Date().toISOString() })
        .select()
        .maybeSingle();

      if (error) throw error;
      resultData = data;
    }

    const savedBill: BlueCollarOtBill = {
      ...bill,
      id: resultData?.id || bill.id,
      created_at: resultData?.created_at || bill.created_at || new Date().toISOString(),
      updated_at: resultData?.updated_at || new Date().toISOString(),
    };

    return { success: true, data: savedBill };
  } catch (err: any) {
    console.error("Error saving OT bill:", err.message);
    return { success: false, error: err.message };
  }
}

/**
 * Update the status of an OT Bill (e.g. "Pending HR Approval", "Approved", "Rejected")
 */
export async function updateBlueCollarOtBillStatus(
  id: string,
  status: "Draft" | "Pending HR Approval" | "Approved" | "Rejected"
): Promise<{ success: boolean; error?: string }> {
  try {
    const { error } = await (supabase as any)
      .from("blue_collar_employees_ot_billing")
      .update({ status, updated_at: new Date().toISOString() })
      .eq("id", id);
    if (error) throw error;
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

/**
 * Delete a Blue Collar OT Bill
 */
export async function deleteBlueCollarOtBill(id: string): Promise<{ success: boolean; error?: string }> {
  try {
    const { error } = await (supabase as any)
      .from("blue_collar_employees_ot_billing")
      .delete()
      .eq("id", id);
    if (error) throw error;
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message };
  }
}

/**
 * Generate formatted next OT Bill Number: OTB-[DEPT]-[YYYYMM]-[SEQ]
 */
export function generateNextOtBillNumber(department: string): string {
  const deptCode = department
    .replace(/[^a-zA-Z0-9]/g, "")
    .slice(0, 4)
    .toUpperCase() || "GEN";
  const now = new Date();
  const yearMonth = format(now, "yyyyMM");
  const randomSeq = Math.floor(100 + Math.random() * 900);
  return `OTB-${deptCode}-${yearMonth}-${randomSeq}`;
}

/**
 * Helper to load the logo image element for jsPDF
 */
function loadLogoImage(): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    try {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => resolve(img);
      img.onerror = () => {
        const fbImg = new Image();
        fbImg.crossOrigin = "anonymous";
        fbImg.onload = () => resolve(fbImg);
        fbImg.onerror = () => resolve(null);
        const fbSrc = getCompanyLogoDataUrl() || getCompanyLogoUrl();
      if (fbSrc) {
        fbImg.crossOrigin = "anonymous";
        fbImg.src = fbSrc;
      }
      };
      img.src = vmeLogoImg;
    } catch (e) {
      resolve(null);
    }
  });
}

/**
 * Export Over Time Request Form as PDF (matching the official tabular template)
 */
export async function exportOtRequestFormPdf(bill: BlueCollarOtBill) {
  const doc = new jsPDF({
    orientation: "portrait",
    unit: "pt",
    format: "a4",
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 36;
  const contentWidth = pageWidth - margin * 2;
  let currentY = 28;

  // Load logo image
  const logoImg = await loadLogoImage();
  const logoW = 55;
  const logoH = 45;

  if (logoImg) {
    try {
      doc.addImage(logoImg, "PNG", margin, currentY, logoW, logoH);
    } catch (e) {
      console.warn("Could not draw logo in PDF:", e);
    }
  }

  // Company Name and Details (aligned to left next to logo)
  const headerTextX = logoImg ? margin + logoW + 10 : margin;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11.5);
  const otCs = getCompanySettings();
  doc.text((otCs?.company_name || "").toUpperCase(), headerTextX, currentY + 12);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.text([otCs?.reg_address_line1, otCs?.reg_address_line2].filter(Boolean).join(", "), headerTextX, currentY + 23);
  doc.text("Mugappair East, Chennai 600037, Tamil Nadu.", headerTextX, currentY + 33);

  // Document Title & Bill No (Right aligned)
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.text("OVER TIME REQUEST FORM", pageWidth - margin, currentY + 15, { align: "right" });
  doc.setFontSize(8.5);
  doc.setFont("courier", "bold");
  doc.text(bill.bill_number || "—", pageWidth - margin, currentY + 28, { align: "right" });

  currentY += 46;

  // Header Box details
  const headerDetails = [
    [
      { content: "Employee Name:", styles: { fontStyle: "bold" as const, fillColor: [245, 245, 245] as [number, number, number] } },
      { content: bill.emp_name || "—" },
      { content: "Employee ID:", styles: { fontStyle: "bold" as const, fillColor: [245, 245, 245] as [number, number, number] } },
      { content: bill.emp_code || "—", styles: { fontStyle: "bold" as const } },
    ],
    [
      { content: "Department:", styles: { fontStyle: "bold" as const, fillColor: [245, 245, 245] as [number, number, number] } },
      { content: bill.department || "—" },
      { content: "Designation:", styles: { fontStyle: "bold" as const, fillColor: [245, 245, 245] as [number, number, number] } },
      { content: bill.designation || "—" },
    ],
    [
      { content: "Department In-Charge:", styles: { fontStyle: "bold" as const, fillColor: [245, 245, 245] as [number, number, number] } },
      { content: bill.in_charge_name || "—" },
      { content: "Bill Range:", styles: { fontStyle: "bold" as const, fillColor: [245, 245, 245] as [number, number, number] } },
      { content: `${bill.start_date || "—"} to ${bill.end_date || "—"}` },
    ],
  ];

  autoTable(doc, {
    startY: currentY,
    margin: { left: margin, right: margin },
    body: headerDetails,
    theme: "grid",
    styles: {
      fontSize: 8.5,
      cellPadding: 3.5,
      textColor: [0, 0, 0],
      lineColor: [0, 0, 0],
      lineWidth: 0.75,
    },
    columnStyles: {
      0: { cellWidth: 130 },
      1: { cellWidth: 135 },
      2: { cellWidth: 105 },
      3: { cellWidth: 153 },
    },
  });

  currentY = (doc as any).lastAutoTable.finalY + 4;

  // Items table
  const tableRows = (bill.items || []).map((item) => [
    item.date,
    item.in_time || "—",
    item.out_time || "—",
    item.work_hours || "—",
    item.dept_in_time || "—",
    item.dept_out_time || "—",
    item.ot_hours ? String(Math.floor(Number(item.ot_hours))) : "0",
    item.reason || "—",
  ]);

  // If fewer than 20 rows, fill blank rows to match standard physical form length
  const MIN_ROWS = 20;
  const blankRowsNeeded = Math.max(0, MIN_ROWS - tableRows.length);
  for (let i = 0; i < blankRowsNeeded; i++) {
    tableRows.push(["", "", "", "", "", "", "", ""]);
  }

  // Total row
  tableRows.push([
    { content: "Total", colSpan: 6, styles: { halign: "center" as const, fontStyle: "bold" as const } } as any,
    { content: String(Math.floor(Number(bill.total_ot_hours || 0))), styles: { halign: "center" as const, fontStyle: "bold" as const } } as any,
    { content: "", styles: { fontStyle: "bold" as const } } as any,
  ]);

  autoTable(doc, {
    startY: currentY,
    margin: { left: margin, right: margin },
    head: [["Date", "In Time", "Out Time", "W. Hours", "OT Start", "OT End", "OT Hours", "Reason for OT"]],
    body: tableRows,
    theme: "grid",
    headStyles: {
      fillColor: [255, 255, 255],
      textColor: [0, 0, 0],
      fontStyle: "bold",
      halign: "center",
      lineColor: [0, 0, 0],
      lineWidth: 0.75,
      fontSize: 8,
    },
    styles: {
      fontSize: 7.5,
      cellPadding: 2.5,
      textColor: [0, 0, 0],
      lineColor: [0, 0, 0],
      lineWidth: 0.75,
      halign: "center",
    },
    columnStyles: {
      0: { cellWidth: 55 },
      1: { cellWidth: 55 },
      2: { cellWidth: 55 },
      3: { cellWidth: 50 },
      4: { cellWidth: 50 },
      5: { cellWidth: 45 },
      6: { cellWidth: 45 },
      7: { cellWidth: 165, halign: "left" },
    },
  });

  currentY = (doc as any).lastAutoTable.finalY + 28;

  // Signatures section
  autoTable(doc, {
    startY: currentY,
    margin: { left: margin, right: margin },
    body: [
      [
        { content: "Employee Signature", styles: { halign: "center" as const, fontStyle: "bold" as const } },
        { content: "In-Charge Signature", styles: { halign: "center" as const, fontStyle: "bold" as const } },
        { content: "HR Signature", styles: { halign: "center" as const, fontStyle: "bold" as const } },
      ],
    ],
    theme: "plain",
    styles: {
      fontSize: 9,
      cellPadding: 6,
      textColor: [0, 0, 0],
    },
  });

  const fileName = `OT_Request_Form_${bill.emp_code}_${bill.bill_number}.pdf`;
  doc.save(fileName);
}
