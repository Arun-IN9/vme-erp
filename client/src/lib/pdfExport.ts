import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { PDFDocument } from "pdf-lib";
import {
  numberToIndianWords,
  getQuotationTypeLabel,
  getDeliveryTermsForQuotationType,
  getScopeOfWorkForQuotationType,
  QuotationScopeType,
} from "./product-library";
import { VME_LOGO_BASE64 } from "./vme-logo-base64";
import {
  getCompanySettings,
  getCompanyDisplayName,
  getCompanyLogoDataUrl,
  getFormattedFactoryAddress,
  getFormattedRegisteredAddress,
} from "./company-settings";
import brochureCoverImg from "@/assets/Quote_images/brochure_cover.png";
import dimensionsDiagramImg from "@/assets/Quote_images/about_dimensions_diagram.png";
import installationStepsImg from "@/assets/Quote_images/installation_steps_material_spec.png";
import galleryBenefitsImg from "@/assets/Quote_images/gallery_benefits.png";

export function generateProductionOrderPDF(
  poData: any,
  elements: any[],
  projects: any[]
) {
  const doc = new jsPDF({ orientation: "landscape" });
  
  const formattedDate = new Date().toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).replace(/\//g, "-");

  const poNo = poData?.po_no || "N/A";
  
  // Group elements by project and element type
  const groupedElements = new Map<string, any[]>();
  elements.forEach(e => {
    const pCode = e.project_code || "UNKNOWN";
    const type = e.type || "Unknown Type";
    const key = `${pCode}::${type}`;
    if (!groupedElements.has(key)) groupedElements.set(key, []);
    groupedElements.get(key)!.push(e);
  });
  
  let pageIndex = 0;
  groupedElements.forEach((typeElements, key) => {
    const [pCode, type] = key.split("::");
    const prj = projects.find(p => p.project_code === pCode);
    const pName = prj ? prj.project_name : pCode;
    
    // Subtitle format: Project Name - Project ID
    const projectTitle = `${pName} - ${pCode}`;

    if (pageIndex > 0) {
      doc.addPage();
    }
    
    // Header for Steel & Strands
    drawHeader(doc, `Daily Production Report (Steel & Strands) - ${type}`, projectTitle, poNo, formattedDate);
    drawSteelStrandsTable(doc, typeElements);
    drawFooter(doc, poData, formattedDate);

    doc.addPage();
    
    // Header for General Concrete
    drawHeader(doc, `Daily Production Report - ${type}`, projectTitle, poNo, formattedDate);
    drawConcreteTable(doc, typeElements);
    drawFooter(doc, poData, formattedDate);
    
    pageIndex++;
  });

  doc.save(`PO_${poNo}_Report.pdf`);
}

function drawHeader(doc: jsPDF, title: string, projectName: string, poNo: string, date: string) {
  // Logo placeholder text (vme precast products)
  doc.setFontSize(20);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(30, 64, 175); // Dark blue
  doc.text("vme", 14, 20);
  doc.setFontSize(8);
  doc.setTextColor(100);
  doc.text("precast products", 14, 25);

  // Title
  doc.setFontSize(16);
  doc.setTextColor(0, 51, 153); // Blue
  doc.setFont("helvetica", "bold");
  doc.text(title, doc.internal.pageSize.width / 2, 22, { align: "center" });

  // PO No and Date boxes
  doc.setFontSize(10);
  doc.setTextColor(0);
  doc.setDrawColor(0);
  doc.setLineWidth(0.2);
  
  const boxX = doc.internal.pageSize.width - 60;
  const boxY = 12;
  const boxW = 46;
  const boxH = 6;
  
  // PO No box
  doc.rect(boxX, boxY, boxW, boxH);
  doc.text(`PO No :`, boxX + 2, boxY + 4);
  doc.setFont("helvetica", "bold");
  doc.text(poNo, boxX + 16, boxY + 4);
  
  // Date box
  doc.setFont("helvetica", "normal");
  doc.rect(boxX, boxY + boxH, boxW, boxH);
  doc.text(`Date :`, boxX + 2, boxY + boxH + 4);
  doc.setFont("helvetica", "bold");
  doc.text(date, boxX + 16, boxY + boxH + 4);

  // Divider Line
  doc.setLineWidth(0.5);
  doc.line(14, 30, doc.internal.pageSize.width - 14, 30);
  
  // Project Name Subtitle
  doc.setFontSize(12);
  doc.setFont("helvetica", "bold");
  doc.text(projectName, 14, 38);
}

function drawFooter(doc: jsPDF, poData: any, date: string) {
  const pageHeight = doc.internal.pageSize.height;
  
  doc.setFontSize(10);
  doc.setFont("helvetica", "normal");
  doc.text("Remarks :", 14, pageHeight - 35);
  
  doc.setFont("helvetica", "bold");
  doc.text("Prepared By", 40, pageHeight - 15);
  doc.text("Checked By", doc.internal.pageSize.width / 2, pageHeight - 15, { align: "center" });
  doc.text("Production Incharge", doc.internal.pageSize.width - 40, pageHeight - 15, { align: "right" });
  
  // Divider
  doc.setLineWidth(0.2);
  doc.line(14, pageHeight - 10, doc.internal.pageSize.width - 14, pageHeight - 10);
  
  doc.setFontSize(8);
  doc.setFont("helvetica", "normal");
  doc.text(`Printed on: ${date} ${new Date().toLocaleTimeString("en-GB", {hour: '2-digit', minute:'2-digit'})}`, doc.internal.pageSize.width - 14, pageHeight - 5, { align: "right" });
}

function drawSteelStrandsTable(doc: jsPDF, elements: any[]) {
  let t6 = 0, t8 = 0, t10 = 0, t12 = 0, t16 = 0, t20 = 0, t25 = 0, t32 = 0, t9_5 = 0, t12_9 = 0;

  const body = elements.map((el, i) => {
    const s = el.steel_data?.matValues || {};
    const v6 = parseFloat(s.steel_06 || s["6mm"] || s["6 mm"] || "0");
    const v8 = parseFloat(s.steel_08 || s["8mm"] || s["8 mm"] || "0");
    const v10 = parseFloat(s.steel_10 || s["10mm"] || s["10 mm"] || "0");
    const v12 = parseFloat(s.steel_12 || s["12mm"] || s["12 mm"] || "0");
    const v16 = parseFloat(s.steel_16 || s["16mm"] || s["16 mm"] || "0");
    const v20 = parseFloat(s.steel_20 || s["20mm"] || s["20 mm"] || "0");
    const v25 = parseFloat(s.steel_25 || s["25mm"] || s["25 mm"] || "0");
    const v32 = parseFloat(s.steel_32 || s["32mm"] || s["32 mm"] || "0");
    
    const v9_5 = parseFloat(s.strand_9_5 || s["9.5mm"] || s["9.5 mm"] || "0");
    const v12_9 = parseFloat(s.strand_12_9 || s["12.9mm"] || s["12.9 mm"] || "0");

    t6 += v6; t8 += v8; t10 += v10; t12 += v12; t16 += v16; t20 += v20; t25 += v25; t32 += v32;
    t9_5 += v9_5; t12_9 += v12_9;

    return [
      i + 1,
      el.type || "-",
      el.mark || "-",
      v6 ? v6.toFixed(3) : "-",
      v8 ? v8.toFixed(3) : "-",
      v10 ? v10.toFixed(3) : "-",
      v12 ? v12.toFixed(3) : "-",
      v16 ? v16.toFixed(3) : "-",
      v20 ? v20.toFixed(3) : "-",
      v25 ? v25.toFixed(3) : "-",
      v32 ? v32.toFixed(3) : "-",
      v9_5 ? v9_5.toFixed(3) : "-",
      v12_9 ? v12_9.toFixed(3) : "-"
    ];
  });

  body.push([
    { content: "Project Total", colSpan: 3, styles: { fontStyle: "bold", halign: "center" } },
    t6.toFixed(3), t8.toFixed(3), t10.toFixed(3), t12.toFixed(3), t16.toFixed(3), 
    t20.toFixed(3), t25.toFixed(3), t32.toFixed(3), t9_5.toFixed(3), t12_9.toFixed(3)
  ]);

  autoTable(doc, {
    startY: 42,
    head: [
      [
        { content: "SNo", rowSpan: 2, styles: { halign: 'center', valign: 'middle' } },
        { content: "Element Type", rowSpan: 2, styles: { halign: 'center', valign: 'middle' } },
        { content: "Element ID", rowSpan: 2, styles: { halign: 'center', valign: 'middle' } },
        { content: "Steel", colSpan: 8, styles: { halign: 'center' } },
        { content: "Strands", colSpan: 2, styles: { halign: 'center' } }
      ],
      [
        "6 mm", "8 mm", "10 mm", "12 mm", "16 mm", "20 mm", "25 mm", "32 mm",
        "9.5 mm", "12.9 mm"
      ]
    ],
    body: body,
    theme: 'grid',
    headStyles: { fillColor: [173, 216, 230], textColor: [0, 0, 0], fontStyle: 'bold', fontSize: 9 },
    bodyStyles: { fontSize: 9, textColor: [0, 0, 0] },
    columnStyles: {
      0: { halign: 'center' },
      3: { halign: 'right' }, 4: { halign: 'right' }, 5: { halign: 'right' },
      6: { halign: 'right' }, 7: { halign: 'right' }, 8: { halign: 'right' },
      9: { halign: 'right' }, 10: { halign: 'right' }, 11: { halign: 'right' },
      12: { halign: 'right' }
    },
    margin: { bottom: 40 },
    didDrawPage: function () {
      doc.setFontSize(8);
      doc.text(
        `Page : ${(doc as any).internal.getNumberOfPages()}`,
        doc.internal.pageSize.width / 2,
        doc.internal.pageSize.height - 5,
        { align: 'center' }
      );
    }
  });
}

function drawConcreteTable(doc: jsPDF, elements: any[]) {
  let totalVolume = 0;
  const body = elements.map((el, i) => {
    const vol = el.volume ? parseFloat(el.volume) : 0;
    totalVolume += vol;
    return [
      i + 1,
      el.project_code || "-",
      el.type || "-",
      el.mark || "-",
      el.mould_dwg || "-",
      el.mould_data?.info?.mixDesign || "-",
      vol.toFixed(2),
      "",
      "",
      "",
      "",
      "",
      ""
    ];
  });

  body.push([
    { content: "Project Total", colSpan: 6, styles: { fontStyle: "bold" } },
    totalVolume.toFixed(2), "0", "", "", "", "", ""
  ]);
  
  body.push([
    { content: "Grand Total", colSpan: 6, styles: { fontStyle: "bold" } },
    totalVolume.toFixed(2), "", "", "", "", "", ""
  ]);

  autoTable(doc, {
    startY: 42,
    head: [
      [
        "SNo", "Project\nCode", "Element Type", "Element ID", "Mould", "Mix Design",
        "Theo Conc\nQty", "Actual\nConc Qty", "Start\nTime", "End\nTime",
        "Mould\nContractor", "Steel\nContractor", "Concrete\nContractor"
      ]
    ],
    body: body,
    theme: 'grid',
    headStyles: { fillColor: [173, 216, 230], textColor: [0, 0, 0], fontStyle: 'bold', fontSize: 9, halign: 'center', valign: 'middle' },
    bodyStyles: { fontSize: 9, textColor: [0, 0, 0] },
    columnStyles: {
      0: { halign: 'center' },
      1: { halign: 'center' },
      6: { halign: 'center' },
      7: { halign: 'center' }
    },
    margin: { bottom: 40 },
    didDrawPage: function () {
      doc.setFontSize(8);
      doc.text(
        `Page : ${(doc as any).internal.getNumberOfPages()}`,
        doc.internal.pageSize.width / 2,
        doc.internal.pageSize.height - 5,
        { align: 'center' }
      );
    }
  });
}

export function generateCustomerQuotationPDF(quote: any) {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const primaryColor: [number, number, number] = [30, 58, 138];

  doc.setFillColor(...primaryColor);
  doc.rect(0, 0, 210, 24, "F");

  doc.setFontSize(16);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(255, 255, 255);
  doc.text(getCompanyDisplayName().toUpperCase(), 14, 11);

  doc.setFontSize(8.5);
  doc.setFont("helvetica", "normal");
  doc.text("COMMERCIAL QUOTATION / PRECAST PROPOSAL", 14, 18);
  doc.text(`Quote Ref: ${quote.quote_no || "QT-2026-001"}`, 196, 11, { align: "right" });
  doc.text(`Date: ${quote.quote_date || new Date().toISOString().split("T")[0]}`, 196, 18, { align: "right" });

  doc.setLineWidth(0.3);
  doc.setDrawColor(200, 200, 200);
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(14, 28, 182, 38, 2, 2, "FD");

  doc.setTextColor(30, 41, 59);
  doc.setFontSize(9.5);
  doc.setFont("helvetica", "bold");
  doc.text("CUSTOMER & PROJECT DETAILS", 18, 34);

  doc.setFontSize(8.5);
  doc.setFont("helvetica", "bold");
  doc.text("Customer:", 18, 40);
  doc.setFont("helvetica", "normal");
  doc.text(quote.client_name || "Valued Client", 42, 40);

  const addr = quote.customer_address;
  const addrStr = addr ? [addr.address_line1, addr.address_line2, addr.city, addr.pincode, addr.state].filter(Boolean).join(", ") : "";
  if (addrStr) {
    doc.setFont("helvetica", "bold");
    doc.text("Address:", 18, 46);
    doc.setFont("helvetica", "normal");
    const splitAddr = doc.splitTextToSize(addrStr, 80);
    doc.text(splitAddr, 42, 46);
  }

  const contact = quote.contact_info;
  if (contact && contact.contact_person) {
    doc.setFont("helvetica", "bold");
    doc.text("Contact:", 18, 56);
    doc.setFont("helvetica", "normal");
    doc.text(`${contact.salutation || "Mr."} ${contact.contact_person} (${contact.mobile || ""}) ${contact.email ? "· " + contact.email : ""}`, 42, 56);
  }

  doc.setFont("helvetica", "bold");
  doc.text("Project Title:", 125, 40);
  doc.setFont("helvetica", "normal");
  doc.text(quote.project_title || "Precast Supply Project", 148, 40);

  doc.setFont("helvetica", "bold");
  doc.text("Site Location:", 125, 46);
  doc.setFont("helvetica", "normal");
  doc.text(quote.site_location || "As per enquiry", 148, 46);

  doc.setFont("helvetica", "bold");
  doc.text("Valid Until:", 125, 52);
  doc.setFont("helvetica", "normal");
  doc.text(quote.valid_until || "30 Days", 148, 52);

  if (quote.enquiry_no) {
    doc.setFont("helvetica", "bold");
    doc.text("Enquiry Ref:", 125, 58);
    doc.setFont("helvetica", "normal");
    doc.text(quote.enquiry_no, 148, 58);
  }

  const tableBody: any[] = [];
  (quote.items || []).forEach((item: any, idx: number) => {
    tableBody.push([
      idx + 1,
      item.product_name || "Precast Element",
      item.category || "Precast",
      item.specs?.dimensions || "Standard Spec",
      `${item.qty} ${item.specs?.unit || "unit"}`,
      `INR ${Number(item.unit_rate || 0).toLocaleString("en-IN")}`,
      `INR ${Number(item.total_amount || 0).toLocaleString("en-IN")}`
    ]);
  });

  autoTable(doc, {
    startY: 70,
    head: [["S.No", "Product / Assembly Name", "Category", "BIM Dimensions / Specs", "Qty", "Unit Rate", "Total (INR)"]],
    body: tableBody,
    theme: "grid",
    headStyles: { fillColor: primaryColor, textColor: [255, 255, 255], fontStyle: "bold", fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5, textColor: [30, 41, 59] },
    columnStyles: {
      0: { halign: "center", cellWidth: 12 },
      4: { halign: "center", cellWidth: 18 },
      5: { halign: "right", cellWidth: 28 },
      6: { halign: "right", cellWidth: 32 }
    }
  });

  const finalY = (doc as any).lastAutoTable.finalY + 6;

  doc.setFillColor(248, 250, 252);
  doc.roundedRect(110, finalY, 86, 46, 2, 2, "FD");

  doc.setFontSize(8.5);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(51, 65, 85);

  doc.text("Subtotal Taxable Value:", 114, finalY + 7);
  doc.text(`INR ${Number(quote.total_taxable || 0).toLocaleString("en-IN")}`, 192, finalY + 7, { align: "right" });

  doc.text(`Transportation & Erection:`, 114, finalY + 14);
  doc.text(`INR ${Number((quote.transport_cost || 0) + (quote.erection_cost || 0)).toLocaleString("en-IN")}`, 192, finalY + 14, { align: "right" });

  doc.text("GST (18%):", 114, finalY + 21);
  doc.text(`INR ${Number(quote.gst_amount || 0).toLocaleString("en-IN")}`, 192, finalY + 21, { align: "right" });

  doc.setFontSize(10.5);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(...primaryColor);
  doc.text("Grand Total (INR):", 114, finalY + 34);
  doc.text(`INR ${Number(quote.grand_total || 0).toLocaleString("en-IN")}`, 192, finalY + 34, { align: "right" });

  doc.setFontSize(9);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(30, 41, 59);
  doc.text("Terms & Payment Conditions:", 14, finalY + 7);

  doc.setFontSize(8);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(71, 85, 105);
  const termsText = quote.terms || "1. 50% advance along with PO.\n2. 40% against dispatch inspection.\n3. 10% post erection.";
  const splitTerms = doc.splitTextToSize(termsText, 90);
  doc.text(splitTerms, 14, finalY + 13);

  doc.setFontSize(8);
  doc.setFont("helvetica", "normal");
  doc.text("Prepared By: Sales & Estimation Team", 14, 280);
  doc.text(`Authorized Signatory: ${getCompanyDisplayName()}`, 196, 280, { align: "right" });

  doc.save(`${quote.quote_no || "Precast_Quotation"}_${quote.client_name || "Customer"}.pdf`);
}

export function generateCustomerWorkOrderPDF(wo: any) {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const primaryColor: [number, number, number] = [15, 118, 110];

  doc.setFillColor(...primaryColor);
  doc.rect(0, 0, 210, 24, "F");

  doc.setFontSize(16);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(255, 255, 255);
  doc.text(getCompanyDisplayName().toUpperCase(), 14, 11);

  doc.setFontSize(8.5);
  doc.setFont("helvetica", "normal");
  doc.text("CONFIRMED CLIENT WORK ORDER / SALES CONTRACT", 14, 18);
  doc.text(`WO No: ${wo.work_order_no || "PWO-2026-001"}`, 196, 11, { align: "right" });
  doc.text(`Client PO: ${wo.customer_po_no || "N/A"} (${wo.customer_po_date || ""})`, 196, 18, { align: "right" });

  doc.setLineWidth(0.3);
  doc.setDrawColor(200, 200, 200);
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(14, 28, 182, 38, 2, 2, "FD");

  doc.setTextColor(30, 41, 59);
  doc.setFontSize(9.5);
  doc.setFont("helvetica", "bold");
  doc.text("COMMERCIAL WORK ORDER DETAILS", 18, 34);

  doc.setFontSize(8.5);
  doc.setFont("helvetica", "bold");
  doc.text("Client Name:", 18, 40);
  doc.setFont("helvetica", "normal");
  doc.text(wo.customer_name || "Valued Client", 42, 40);

  const addr = wo.customer_address;
  const addrStr = addr ? [addr.address_line1, addr.address_line2, addr.city, addr.pincode, addr.state].filter(Boolean).join(", ") : "";
  if (addrStr) {
    doc.setFont("helvetica", "bold");
    doc.text("Billing Addr:", 18, 46);
    doc.setFont("helvetica", "normal");
    const splitAddr = doc.splitTextToSize(addrStr, 80);
    doc.text(splitAddr, 42, 46);
  }

  const contact = wo.contact_info;
  if (contact && contact.contact_person) {
    doc.setFont("helvetica", "bold");
    doc.text("Contact:", 18, 56);
    doc.setFont("helvetica", "normal");
    doc.text(`${contact.salutation || "Mr."} ${contact.contact_person} (${contact.mobile || ""})`, 42, 56);
  }

  doc.setFont("helvetica", "bold");
  doc.text("Project Title:", 125, 40);
  doc.setFont("helvetica", "normal");
  doc.text(wo.project_name || "Precast Supply", 148, 40);

  doc.setFont("helvetica", "bold");
  doc.text("Site Location:", 125, 46);
  doc.setFont("helvetica", "normal");
  doc.text(wo.site_location || "Site Location", 148, 46);

  doc.setFont("helvetica", "bold");
  doc.text("Delivery Target:", 125, 52);
  doc.setFont("helvetica", "normal");
  doc.text(wo.delivery_deadline || "As per schedule", 148, 52);

  doc.setFont("helvetica", "bold");
  doc.text("Quote Ref:", 125, 58);
  doc.setFont("helvetica", "normal");
  doc.text(wo.quotation_no || "QT-2026", 148, 58);

  const tableBody: any[] = [];
  (wo.items || []).forEach((item: any, idx: number) => {
    tableBody.push([
      idx + 1,
      item.product_name || "Precast Element",
      item.category || "Precast",
      item.specs?.dimensions || "Standard Spec",
      `${item.qty} ${item.specs?.unit || "unit"}`,
      `INR ${Number(item.unit_rate || 0).toLocaleString("en-IN")}`,
      `INR ${Number(item.total_amount || 0).toLocaleString("en-IN")}`
    ]);
  });

  autoTable(doc, {
    startY: 70,
    head: [["S.No", "Product Name", "Category", "BIM Dimensions / Concrete Grade", "Qty", "Unit Rate", "Total (INR)"]],
    body: tableBody,
    theme: "grid",
    headStyles: { fillColor: primaryColor, textColor: [255, 255, 255], fontStyle: "bold", fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5, textColor: [30, 41, 59] },
    columnStyles: {
      0: { halign: "center", cellWidth: 12 },
      4: { halign: "center", cellWidth: 18 },
      5: { halign: "right", cellWidth: 28 },
      6: { halign: "right", cellWidth: 32 }
    }
  });

  const finalY = (doc as any).lastAutoTable.finalY + 6;

  doc.setFillColor(248, 250, 252);
  doc.roundedRect(110, finalY, 86, 46, 2, 2, "FD");

  doc.setFontSize(8.5);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(51, 65, 85);

  doc.text("Total Contract Value:", 114, finalY + 7);
  doc.text(`INR ${Number(wo.contract_value || 0).toLocaleString("en-IN")}`, 192, finalY + 7, { align: "right" });

  doc.text("Advance Received:", 114, finalY + 14);
  doc.text(`INR ${Number(wo.advance_amount || 0).toLocaleString("en-IN")}`, 192, finalY + 14, { align: "right" });

  doc.text("Advance Status:", 114, finalY + 21);
  doc.text(wo.advance_status || "Received", 192, finalY + 21, { align: "right" });

  doc.setFontSize(10.5);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(...primaryColor);
  doc.text("Balance Receivable:", 114, finalY + 34);
  doc.text(`INR ${Number((wo.contract_value || 0) - (wo.advance_amount || 0)).toLocaleString("en-IN")}`, 192, finalY + 34, { align: "right" });

  doc.setFontSize(9);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(30, 41, 59);
  doc.text("Scope of Work & Milestones:", 14, finalY + 7);

  doc.setFontSize(8);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(71, 85, 105);
  const scopeText = wo.scope_of_work || "Precast concrete manufacturing, quality testing, and site delivery.";
  const splitScope = doc.splitTextToSize(scopeText, 90);
  doc.text(splitScope, 14, finalY + 13);

  doc.setFontSize(8);
  doc.setFont("helvetica", "normal");
  doc.text("Client Authorized Signatory", 14, 280);
  doc.text(`${getCompanyDisplayName()} Authorized Signatory`, 196, 280, { align: "right" });

  doc.save(`${wo.work_order_no || "Work_Order"}_${wo.customer_name || "Client"}.pdf`);
}

export async function buildCustomerEnquiryPDFBlob(enq: any): Promise<{ blob: Blob; blobUrl: string; fileName: string }> {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  
  // Compute financial totals accurately from all line items
  const rawItems = (enq.items_requested && enq.items_requested.length > 0)
    ? enq.items_requested
    : (enq.items && enq.items.length > 0)
    ? enq.items
    : (enq.meta?.items_requested && enq.meta.items_requested.length > 0)
    ? enq.meta.items_requested
    : (enq.meta?.items && enq.meta.items.length > 0)
    ? enq.meta.items
    : [];

  const computedItems = rawItems.length > 0
    ? rawItems
    : [
        {
          product_name: "10500 Ltrs Precast Water Tank (10.5 KL)",
          tank_capacity: "10.5 KL",
          capacity_litres: 10500,
          description: "10500 Ltrs/Water Tank/Rectangular/Heavy Duty/With Cover\n10.5 KL Tank size LX W X H = 3 m X 1.8 m X 2 m ( Inner size )",
          hsn_sac: "68109100",
          qty: 1,
          unit: "Litres",
          rate_per_unit: 15,
          taxable_amount: 157500,
        }
      ];

  const subTotal = computedItems.reduce((acc: number, item: any) => {
    const priceNum = Number(item.rate_per_unit || item.target_rate || 15);
    let itemTaxable = Number(item.taxable_amount);
    if (!itemTaxable || isNaN(itemTaxable)) {
      if (item.capacity_litres && item.capacity_litres > 0) {
        itemTaxable = (item.qty || 1) * item.capacity_litres * priceNum;
      } else {
        itemTaxable = (item.qty || 1) * priceNum;
      }
    }
    return acc + itemTaxable;
  }, 0);

  const quoteScopeType = enq.quotation_type || "EX_FACTORY";
  const isExFactory = quoteScopeType === "EX_FACTORY";
  const isTurnkey = quoteScopeType === "INCLUDING_ERECTION";

  // All-inclusive rate per litre (Configurator preference): supply + erection are inside the item rate, so no
  // separate transportation / erection rows; the scope of work still lists them.
  const ratesAllInclusive = enq.rates_all_inclusive === true;
  const transport = isExFactory || ratesAllInclusive ? 0 : Number(enq.transport_charges || enq.transport_cost || 0);
  const erectionCrane = Number(enq.erection_crane_cost || enq.meta?.erection_crane_cost || 0);
  const erectionManpower = Number(enq.erection_manpower_cost || enq.meta?.erection_manpower_cost || 0);
  const erectionOther = Number(enq.erection_other_cost || enq.meta?.erection_other_cost || 0);
  const totalBreakdownErection = erectionCrane + erectionManpower + erectionOther;
  const rawErection = Number(enq.erection_charges || enq.erection_cost || 0);
  const erection = ratesAllInclusive
    ? 0
    : isTurnkey ? (rawErection > 0 ? rawErection : (totalBreakdownErection > 0 ? totalBreakdownErection : 32000)) : (rawErection > 0 ? rawErection : 0);
  const taxableTotal = subTotal + transport + erection;
  const gstAmount = Math.round(taxableTotal * 0.18);
  const grandTotal = taxableTotal + gstAmount;

  const quoteNo = enq.quote_no || `QUO/26-27/${(enq.enquiry_no || "00229").replace("ENQ-", "").replace("2026-", "")}/1`;
  const quoteDate = enq.enquiry_date ? enq.enquiry_date.split("-").reverse().join("-") : new Date().toLocaleDateString("en-GB").replace(/\//g, "-");

  function drawVmeHeader(pdfDoc: jsPDF) {
    try {
      if (VME_LOGO_BASE64) {
        pdfDoc.addImage(VME_LOGO_BASE64, "PNG", 14, 8, 38, 14);
      }
    } catch {
      // Fallback vector logo
      pdfDoc.setFont("helvetica", "bold");
      pdfDoc.setFontSize(20);
      pdfDoc.setTextColor(0, 0, 0);
      pdfDoc.text("VME", 14, 16);

      pdfDoc.setFillColor(245, 158, 11);
      pdfDoc.triangle(37, 8, 41, 8, 39, 12, "F");
      pdfDoc.setFillColor(239, 68, 68);
      pdfDoc.triangle(41, 8, 44, 11, 40, 12, "F");
      pdfDoc.setFillColor(59, 130, 246);
      pdfDoc.triangle(40, 12, 44, 11, 42, 15, "F");
      pdfDoc.setFillColor(16, 185, 129);
      pdfDoc.triangle(37, 13, 40, 12, 38, 16, "F");

      pdfDoc.setFontSize(7.5);
      pdfDoc.setFont("helvetica", "normal");
      pdfDoc.setTextColor(0, 0, 0);
      pdfDoc.text("precast products", 14, 21);
    }

    const qCs = getCompanySettings();
    const qAddr = getFormattedFactoryAddress(qCs) || getFormattedRegisteredAddress(qCs);
    const qContact = [
      qCs?.phone ? `Tel: ${qCs.phone}` : "",
      qCs?.email ? `Email: ${qCs.email}` : "",
      qCs?.gstin ? `GSTIN: ${qCs.gstin}` : "",
    ].filter(Boolean).join(" | ");

    // Company Title & Address next to logo
    pdfDoc.setFont("helvetica", "bold");
    pdfDoc.setFontSize(13);
    pdfDoc.setTextColor(21, 62, 117);
    pdfDoc.text((qCs?.company_name || "").toUpperCase(), 54, 12);

    pdfDoc.setFont("helvetica", "normal");
    pdfDoc.setFontSize(6.5);
    pdfDoc.setTextColor(60, 60, 60);
    pdfDoc.text(qAddr, 54, 16);
    pdfDoc.text(qContact, 54, 19.5);

    // Right Header - "QUOTATION"
    pdfDoc.setFont("helvetica", "bold");
    pdfDoc.setFontSize(16);
    pdfDoc.setTextColor(21, 62, 117);
    pdfDoc.text("QUOTATION", 196, 14, { align: "right" });

    // Divider line
    pdfDoc.setDrawColor(30, 41, 59);
    pdfDoc.setLineWidth(0.3);
    pdfDoc.line(14, 23, 196, 23);
  }

  function drawOfficialFooter(pdfDoc: jsPDF) {
    pdfDoc.setDrawColor(0, 0, 0);
    pdfDoc.setLineWidth(0.3);
    pdfDoc.line(14, 276, 196, 276);

    pdfDoc.setFontSize(6.8);
    pdfDoc.setFont("helvetica", "normal");
    pdfDoc.setTextColor(0, 0, 0);
    pdfDoc.text(
      "124, Eraiyur Road, Vallam (A) Village, Sriperumbudur, Kanchipuram - 602105, Tamil Nadu, India",
      105,
      280,
      { align: "center" }
    );
    pdfDoc.text(
      "Tel: +91 94443 94325  |  E-mail: marketing@vmeprecast.co.in  |  Website: www.vmeprecast.co.in",
      105,
      283.5,
      { align: "center" }
    );
    pdfDoc.text(
      "This is a system generated quote hence signature is not required.",
      105,
      287,
      { align: "center" }
    );
  }

  // ==========================================
  // PAGE 1: COMMERCIAL QUOTATION
  // ==========================================
  drawVmeHeader(doc);

  // Quote To & Meta Box
  doc.setFontSize(8.5);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(0, 0, 0);
  doc.text("Quote to", 14, 30);

  doc.setFontSize(9.5);
  doc.text((enq.customer_name || "CASAGRAND").toUpperCase(), 14, 35);

  doc.setFontSize(8);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(0, 0, 0);
  let curY = 39.5;
  if (enq.address_line1) {
    doc.text(enq.address_line1, 14, curY);
    curY += 4;
  }
  if (enq.address_line2) {
    doc.text(enq.address_line2, 14, curY);
    curY += 4;
  }
  const cityState = [enq.city || "Chennai", enq.pincode, enq.state || "Tamil Nadu"].filter(Boolean).join(", ");
  doc.text(cityState, 14, curY);
  curY += 5;

  if (enq.contact_person) {
    doc.text(`Dear ${enq.contact_salutation || "Mr."} ${enq.contact_person}`, 14, curY);
  } else {
    doc.text(`Dear Sir / Madam`, 14, curY);
  }

  // Right Meta Details
  doc.setFont("helvetica", "normal");
  doc.setTextColor(0, 0, 0);
  doc.text("Quote No :", 130, 35);
  doc.setFont("helvetica", "bold");
  doc.text(quoteNo, 155, 35);

  doc.setFont("helvetica", "normal");
  doc.text("Quote Date :", 130, 40);
  doc.text(quoteDate, 155, 40);

  // Items Table
  const tableBody: any[] = [];
  computedItems.forEach((item: any, idx: number) => {
    const baseDesc = item.description || 
      `${item.product_name || 'Precast Water Tank'}\n${item.dimensions ? item.dimensions : ''}`;
    const isLitreItem = Number(item.capacity_litres) > 0 || String(item.unit || "").toLowerCase().includes("litre");
    const inclusionNote = ratesAllInclusive && enq.rate_inclusion_note && (isLitreItem || computedItems.length === 1)
      ? `\n(${enq.rate_inclusion_note})`
      : "";
    const desc = `${baseDesc}${inclusionNote}`;
    
    const cleanUnit = (item.unit || "Litres").replace(/[₹/]/g, "").trim() || "Litres";
    const priceNum = Number(item.rate_per_unit || item.target_rate || 15);
    let taxableNum = Number(item.taxable_amount);
    if (!taxableNum || isNaN(taxableNum)) {
      if (item.capacity_litres && item.capacity_litres > 0) {
        taxableNum = (item.qty || 1) * item.capacity_litres * priceNum;
      } else {
        taxableNum = (item.qty || 1) * priceNum;
      }
    }

    tableBody.push([
      idx + 1,
      desc,
      item.hsn_sac || "68109100",
      cleanUnit,
      item.qty || 1,
      priceNum.toFixed(2),
      taxableNum.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    ]);
  });

  autoTable(doc, {
    startY: Math.max(curY + 5, 48),
    margin: { left: 14, right: 14 },
    head: [["SNo", "Description of Goods", "HSN/SAC", "UOM", "Qty", "Price", "Taxable Amount"]],
    body: tableBody,
    theme: "grid",
    headStyles: {
      fillColor: [180, 227, 248], // Exact quotation cyan
      textColor: [0, 0, 0],
      fontStyle: "bold",
      fontSize: 8.5,
      halign: "center",
      valign: "middle",
      lineColor: [0, 0, 0],
      lineWidth: 0.2
    },
    bodyStyles: {
      fontSize: 8,
      textColor: [0, 0, 0],
      valign: "middle",
      lineColor: [0, 0, 0],
      lineWidth: 0.2
    },
    columnStyles: {
      0: { halign: "center", cellWidth: 10 },
      1: { cellWidth: 80 },
      2: { halign: "center", cellWidth: 20 },
      3: { halign: "center", cellWidth: 14 },
      4: { halign: "center", cellWidth: 14 },
      5: { halign: "right", cellWidth: 16 },
      6: { halign: "right", cellWidth: 28 }
    }
  });

  const tableFinalY = (doc as any).lastAutoTable.finalY;

  // Build summary rows conditionally based on quotation scope
  const summaryRows: any[] = [
    [ratesAllInclusive ? "Sub Total (All-Inclusive)" : "Sub Total (Ex-Factory Value)", subTotal.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })]
  ];

  if (transport > 0) {
    const transportDesc = enq.transport_desc
      ? `Transportation Freight (${enq.transport_desc})`
      : enq.transport_km_range
      ? `Transportation Freight (${enq.transport_km_range} km • ${enq.transport_vehicle_count || 1} Vehicle(s))`
      : "Transportation Charges (Delivered to Site)";
    summaryRows.push([transportDesc, transport.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })]);
  }

  if (erection > 0) {
    const erectionDesc = (enq.erection_crane_cost || enq.erection_manpower_cost)
      ? `Erection & Installation Charges (Crane: INR ${Number(enq.erection_crane_cost || 0).toLocaleString("en-IN")}, Riggers: INR ${Number(enq.erection_manpower_cost || 0).toLocaleString("en-IN")})`
      : "Erection, Crane & Installation Charges";
    summaryRows.push([erectionDesc, erection.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })]);
  }

  summaryRows.push(
    ["Taxable Subtotal", taxableTotal.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })],
    ["GST @ 18%", gstAmount.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })],
    ["Total Amount (INR)", grandTotal.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })]
  );

  autoTable(doc, {
    startY: tableFinalY,
    margin: { left: 14, right: 14 },
    body: summaryRows,
    theme: "grid",
    styles: {
      fontSize: 8,
      textColor: [0, 0, 0],
      lineColor: [0, 0, 0],
      lineWidth: 0.2
    },
    columnStyles: {
      0: { halign: "right", fontStyle: "bold", cellWidth: 154 },
      1: { halign: "right", fontStyle: "bold", cellWidth: 28 }
    }
  });

  const summaryFinalY = (doc as any).lastAutoTable.finalY;

  // Total in Words Box
  const wordsStr = numberToIndianWords(grandTotal);
  autoTable(doc, {
    startY: summaryFinalY,
    margin: { left: 14, right: 14 },
    body: [
      ["Total (in words)", `${wordsStr} Only`]
    ],
    theme: "grid",
    styles: {
      fontSize: 8,
      textColor: [0, 0, 0],
      lineColor: [0, 0, 0],
      lineWidth: 0.2
    },
    columnStyles: {
      0: { fontStyle: "bold", cellWidth: 34, fillColor: [248, 250, 252] },
      1: { fontStyle: "bold", cellWidth: 148 }
    }
  });

  const wordsFinalY = (doc as any).lastAutoTable.finalY + 6;

  // Terms Greeting & Sign-off
  doc.setFontSize(8.5);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(0, 0, 0);
  doc.text("Terms & Conditions", 14, wordsFinalY);

  doc.setFontSize(8);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(0, 0, 0);
  doc.text("Thanks for your valuable enquiry,", 14, wordsFinalY + 4.5);
  doc.text("With regards,", 14, wordsFinalY + 8.5);

  doc.setFont("helvetica", "bold");
  doc.setTextColor(0, 0, 0);
  doc.text(enq.signatory_name || "M Somasekar", 14, wordsFinalY + 15);
  doc.setTextColor(21, 62, 117);
  doc.text(enq.signatory_company || getCompanyDisplayName().toUpperCase(), 14, wordsFinalY + 19);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(0, 0, 0);
  doc.text(`Phone: ${enq.signatory_phone || "94443 94325"}`, 14, wordsFinalY + 23);

  // Commercial Terms Box
  doc.setFont("helvetica", "bold");
  doc.setTextColor(0, 0, 0);
  doc.text("Terms and Conditions", 14, wordsFinalY + 31);
  doc.setFont("helvetica", "normal");
  doc.text(`Quote Validity - ${enq.terms_validity || "21 Working Days"}`, 14, wordsFinalY + 36);
  doc.text(
    `Delivery time - ${enq.terms_delivery || getDeliveryTermsForQuotationType(quoteScopeType)}`,
    14,
    wordsFinalY + 41
  );
  if (enq.special_notes && String(enq.special_notes).trim()) {
    const splitNotes = doc.splitTextToSize(`Special Notes - ${String(enq.special_notes).trim()}`, 180);
    doc.text(splitNotes, 14, wordsFinalY + 46);
  }

  drawOfficialFooter(doc);

  // ==========================================
  // PAGE 2: GENERAL MATERIAL SPEC & SCOPE
  // ==========================================
  doc.addPage();
  drawVmeHeader(doc);

  let p2Y = 32;

  // Taxes
  doc.setFontSize(8);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(0, 0, 0);
  doc.text("Taxes - ", 14, p2Y);
  doc.setFont("helvetica", "normal");
  const taxText = "GST % is as per the current government norms. If there is any increase in tax or levies proposed by the state or central government subsequent to the date of our quote and during the contract period and extended period if any the same shall be paid to as per the actual.";
  const splitTax = doc.splitTextToSize(taxText, 170);
  doc.text(splitTax, 25, p2Y);
  p2Y += (splitTax.length * 4) + 4;

  // General Material Specification
  doc.setFont("helvetica", "bold");
  doc.setTextColor(0, 0, 0);
  doc.text("General Material Specification", 14, p2Y);
  p2Y += 4.5;
  doc.setFont("helvetica", "normal");
  doc.text(`•  ${enq.material_concrete_grade || "Concrete – M40 to M60 Grade (High durability watertight mix)"}`, 20, p2Y);
  p2Y += 4;
  doc.text(`•  ${enq.material_steel_grade || "Steel – Fe500 / Fe550 Grade thermo-mechanically treated rebar"}`, 20, p2Y);
  p2Y += 6;

  // Payment Terms
  doc.setFont("helvetica", "bold");
  doc.text("Payment Terms", 14, p2Y);
  p2Y += 4.5;
  doc.setFont("helvetica", "normal");
  doc.text(enq.payment_terms_advance || "a.  75% advance along with work order.", 20, p2Y);
  p2Y += 4;
  doc.text(enq.payment_terms_balance || "b.  Balance 25% amount to be released on the readiness of goods.", 20, p2Y);
  p2Y += 6;

  // Specifications
  doc.setFont("helvetica", "bold");
  doc.text("Specifications – ", 14, p2Y);
  doc.setFont("helvetica", "normal");
  doc.text('refer the "Tank Brochure" attached along with this quote.', 40, p2Y);
  p2Y += 6;

  // Scope of Work Table
  doc.setFont("helvetica", "bold");
  doc.text("Scope of Work:", 14, p2Y);
  doc.setFontSize(7.5);
  doc.setTextColor(21, 62, 117);
  doc.text(`[ Scope Tier: ${getQuotationTypeLabel(quoteScopeType)} ]`, 50, p2Y);
  p2Y += 4.5;
  doc.setFontSize(8);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(0, 0, 0);
  doc.text("Scope of work will be as per the inclusion and exclusion sheet, signed by the client and our engineer:", 14, p2Y);
  p2Y += 4;

  const scopeList = (enq.scope_of_work && enq.scope_of_work.length > 0)
    ? enq.scope_of_work
    : getScopeOfWorkForQuotationType(quoteScopeType);

  const scopeRows = scopeList.map((row: any) => [
    row.item || (Array.isArray(row) ? row[0] : ""),
    row.inclusion ? "Yes" : (Array.isArray(row) ? row[1] || "" : ""),
    row.exclusion ? "Yes" : (Array.isArray(row) ? row[2] || "" : "")
  ]);

  autoTable(doc, {
    startY: p2Y,
    margin: { left: 14, right: 14 },
    head: [["Items", "Inclusion", "Exclusion"]],
    body: scopeRows,
    theme: "grid",
    headStyles: {
      fillColor: [248, 250, 252],
      textColor: [0, 0, 0],
      fontStyle: "bold",
      fontSize: 7.5,
      lineColor: [0, 0, 0],
      lineWidth: 0.2
    },
    bodyStyles: {
      fontSize: 7,
      textColor: [0, 0, 0],
      lineColor: [0, 0, 0],
      lineWidth: 0.2
    },
    columnStyles: {
      0: { cellWidth: 130 },
      1: { halign: "center", cellWidth: 26, fontStyle: "bold" },
      2: { halign: "center", cellWidth: 26, fontStyle: "bold" }
    }
  });

  const scopeFinalY = (doc as any).lastAutoTable.finalY + 4;

  // Note
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.setTextColor(0, 0, 0);
  doc.text("Note:", 14, scopeFinalY);
  doc.setFont("helvetica", "normal");
  doc.text("a.  Apart from the above points, production will commence upon signing the drawing and spec sheet.", 20, scopeFinalY + 3.5);
  doc.text("b.  If there are any special requirements, the same has to be mentioned in the spec sheet.", 20, scopeFinalY + 7);
  doc.text("c.  Any additions subsequent to the signing of the spec sheet and commencement of production will not be entertained.", 20, scopeFinalY + 10.5);

  // Terms and conditions when VME does transport & erection
  doc.setFont("helvetica", "bold");
  doc.text("Terms and conditions when VME does the transport and erection:", 14, scopeFinalY + 16);
  doc.setFont("helvetica", "normal");
  doc.text("a.  If the truck idles at site on account of the client, actual idling charges claimed by the transporter will be passed on.", 20, scopeFinalY + 20);
  doc.text("b.  Erection of all the Tanks have to be done at one time, to avoid high crane costs.", 20, scopeFinalY + 24);
  doc.text("c.  If any delay on account of the client, then additional shift charges claimed by crane vendor shall be paid by client.", 20, scopeFinalY + 28);
  doc.text("d.  Quoted rate is based on considering two 20 tonne capacity crane for one shift. Extra charges borne by client.", 20, scopeFinalY + 32);

  drawOfficialFooter(doc);

  // ==========================================
  // PAGE 3: ADDITIONAL TERMS & CONDITIONS
  // ==========================================
  doc.addPage();
  drawVmeHeader(doc);

  let p3Y = 32;
  doc.setFontSize(8);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(0, 0, 0);
  doc.text("e.  Some of the anticipated delays are:", 20, p3Y);
  p3Y += 4.5;
  doc.text("     a.  Sliding of the excavated soil.", 25, p3Y);
  p3Y += 4;
  doc.text("     b.  Delays due to site clearance or due to police / traffic issues.", 25, p3Y);
  p3Y += 4;
  doc.text("     c.  Force Majeure Clause - In no event we shall be responsible or liable for any failure due to acts of God.", 25, p3Y);
  p3Y += 6;

  doc.text("a.  Motorable road for movement of trucks and cranes up to the erection spot should be provided by client.", 20, p3Y);
  p3Y += 4.5;
  doc.text("b.  If damage occurs during transport/unloading, VME will rectify. Beyond repair elements will be replaced free of cost.", 20, p3Y);
  p3Y += 4.5;
  doc.text("c.  If site is not ready, client has to give place for unloading and further rehandling will be at client's cost.", 20, p3Y);
  p3Y += 4.5;
  doc.text("d.  If additional safety norms to be followed as per site policy, client has to issue material free of cost.", 20, p3Y);
  p3Y += 7;

  doc.setFont("helvetica", "bold");
  doc.text("Conditions when the client organizes their transport and crane:", 14, p3Y);
  p3Y += 4.5;
  doc.setFont("helvetica", "normal");
  doc.text("a.  Client has to arrange their truck and VME will load it in factory with necessary dunnages.", 20, p3Y);
  p3Y += 4;
  doc.text("b.  If damage occurs due to mishandling, VME will not be responsible for losses. Please follow instructions.", 20, p3Y);
  p3Y += 7;

  doc.setFont("helvetica", "bold");
  doc.text("Other Terms and Conditions:", 14, p3Y);
  p3Y += 4.5;
  doc.setFont("helvetica", "normal");
  doc.text("e.  Any disputes shall be resolved by mutual discussions or referred to arbitrators in Chennai jurisdiction.", 20, p3Y);
  p3Y += 4.5;
  doc.text("f.  We will hold materials for maximum 7 days from readiness date, after which reconfirmation is needed.", 20, p3Y);

  drawOfficialFooter(doc);

  const safeFileName = `${quoteNo.replace(/\//g, "_")}_${(enq.customer_name || "Quotation").replace(/\s+/g, "_")}.pdf`;

  // =========================================================================
  // MERGE BROCHURE PAGES & IMAGES (Pages 4, 5, 6, 7) USING PDF-LIB
  // =========================================================================
  try {
    const generatedPdfBytes = doc.output("arraybuffer");
    const generatedDoc = await PDFDocument.load(generatedPdfBytes);
    const mergedDoc = await PDFDocument.create();

    // Copy the 3 customized dynamic quotation pages
    const genPages = await mergedDoc.copyPages(generatedDoc, [0, 1, 2]);
    genPages.forEach((p) => mergedDoc.addPage(p));

    // Multi-strategy image loader supporting Vite asset URLs, public fallback, and DOM canvas
    const loadBrochureBytes = async (src: string, fallbackFile: string): Promise<Uint8Array | null> => {
      // Strategy 1: Fetch Vite direct import URL
      try {
        const res = await fetch(src);
        if (res.ok) {
          const buf = await res.arrayBuffer();
          const uint8 = new Uint8Array(buf);
          if (
            (uint8[0] === 0x89 && uint8[1] === 0x50 && uint8[2] === 0x4e && uint8[3] === 0x47) ||
            (uint8[0] === 0xff && uint8[1] === 0xd8 && uint8[2] === 0xff)
          ) {
            return uint8;
          }
        }
      } catch (e) {
        console.warn(`Direct fetch failed for ${fallbackFile}:`, e);
      }

      // Strategy 2: Fetch public assets fallback
      try {
        const res = await fetch(`/assets/Quote_images/${fallbackFile}`);
        if (res.ok) {
          const buf = await res.arrayBuffer();
          const uint8 = new Uint8Array(buf);
          if (
            (uint8[0] === 0x89 && uint8[1] === 0x50 && uint8[2] === 0x4e && uint8[3] === 0x47) ||
            (uint8[0] === 0xff && uint8[1] === 0xd8 && uint8[2] === 0xff)
          ) {
            return uint8;
          }
        }
      } catch (e) {
        console.warn(`Public fallback fetch failed for ${fallbackFile}:`, e);
      }

      // Strategy 3: Browser DOM Image + Canvas (works across all Vite bundling environments)
      if (typeof window !== "undefined" && typeof document !== "undefined") {
        try {
          const uint8 = await new Promise<Uint8Array | null>((resolve) => {
            const img = new Image();
            img.crossOrigin = "anonymous";
            img.onload = () => {
              try {
                const canvas = document.createElement("canvas");
                canvas.width = img.naturalWidth || img.width;
                canvas.height = img.naturalHeight || img.height;
                const ctx = canvas.getContext("2d");
                if (!ctx) return resolve(null);
                ctx.drawImage(img, 0, 0);
                canvas.toBlob((blob) => {
                  if (!blob) return resolve(null);
                  blob.arrayBuffer().then((b) => resolve(new Uint8Array(b))).catch(() => resolve(null));
                }, "image/png");
              } catch {
                resolve(null);
              }
            };
            img.onerror = () => resolve(null);
            img.src = src;
          });
          if (uint8 && uint8.length > 0) return uint8;
        } catch (e) {
          console.warn(`Canvas fallback failed for ${fallbackFile}:`, e);
        }
      }

      return null;
    };

    // Embed all 4 brochure PNG images directly into the merged document
    const brochureImages = [
      { src: brochureCoverImg, file: "brochure_cover.png", title: "Page 4 (Poster)" },
      { src: dimensionsDiagramImg, file: "about_dimensions_diagram.png", title: "Page 5 (Dimensions & Diagram)" },
      { src: installationStepsImg, file: "installation_steps_material_spec.png", title: "Page 6 (Installation Steps & Specs)" },
      { src: galleryBenefitsImg, file: "gallery_benefits.png", title: "Page 7 (Gallery & Benefits)" }
    ];

    for (const item of brochureImages) {
      try {
        const imgBytes = await loadBrochureBytes(item.src, item.file);
        if (imgBytes && imgBytes.length > 0) {
          let embeddedImg;
          try {
            embeddedImg = await mergedDoc.embedPng(imgBytes);
          } catch {
            embeddedImg = await mergedDoc.embedJpg(imgBytes);
          }
          // A4 standard points: 595.28 x 841.89
          const page = mergedDoc.addPage([595.28, 841.89]);
          page.drawImage(embeddedImg, {
            x: 0,
            y: 0,
            width: 595.28,
            height: 841.89,
          });
        }
      } catch (e) {
        console.warn(`Could not embed brochure page ${item.title}:`, e);
      }
    }

    const finalPdfBytes = await mergedDoc.save();
    const blob = new Blob([finalPdfBytes as any], { type: "application/pdf" });
    const blobUrl = URL.createObjectURL(blob);
    return { blob, blobUrl, fileName: safeFileName };
  } catch (mergeErr) {
    console.warn("pdf-lib merge failed, falling back to direct jsPDF export.", mergeErr);
    const blob = doc.output("blob");
    const blobUrl = URL.createObjectURL(blob);
    return { blob, blobUrl, fileName: safeFileName };
  }
}

export async function generateCustomerEnquiryPDF(enq: any) {
  const result = await buildCustomerEnquiryPDFBlob(enq);
  if (result && result.blobUrl) {
    const link = document.createElement("a");
    link.href = result.blobUrl;
    link.download = result.fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }
}



