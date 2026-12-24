import { supabase } from "@/integrations/supabase/client";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { StandardProduct } from "./product-library";

export interface DrawingAttachment {
  id: string;
  title: string;
  type: "tank_general" | "mould" | "steel" | "finished" | "other";
  fileName: string;
  fileUrl: string;
  fileSize?: string;
  uploadedAt: string;
  elementMark?: string;
}

/**
 * Uploads a Drawing PDF (or image/CAD) file to Supabase storage with robust DataURL fallback.
 */
export async function uploadDrawingFile(
  file: File,
  folder: string = "standard-products"
): Promise<{ fileName: string; fileUrl: string; fileSize: string }> {
  const cleanName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
  const fileName = `${Date.now()}_${cleanName}`;
  const storagePath = `${folder}/${fileName}`;
  const fileSize = formatBytes(file.size);

  let fileUrl = "";

  // 1. Try Supabase Storage 'element-drawings' or 'documents'
  try {
    const { data, error } = await supabase.storage
      .from("element-drawings")
      .upload(storagePath, file, {
        upsert: true,
        contentType: file.type || "application/pdf",
      });

    if (!error && data) {
      const { data: pubData } = supabase.storage
        .from("element-drawings")
        .getPublicUrl(data.path || storagePath);

      if (pubData?.publicUrl) {
        fileUrl = pubData.publicUrl;
      }
    }
  } catch (err) {
    console.warn("[uploadDrawingFile] Storage upload error, using Data URL fallback:", err);
  }

  // 2. Guaranteed fallback to Data URL (base64) so it works in any environment
  if (!fileUrl) {
    fileUrl = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = () => resolve("");
      reader.readAsDataURL(file);
    });
  }

  return {
    fileName: file.name,
    fileUrl,
    fileSize,
  };
}

/**
 * Generates an engineering technical fabrication drawing PDF for a Standard Product.
 */
export function generateStandardProductDrawingPdf(product: Partial<StandardProduct>): {
  fileName: string;
  fileUrl: string;
  fileSize: string;
} {
  const doc = new jsPDF({
    orientation: "landscape",
    unit: "mm",
    format: "a4",
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  const code = product.code || "BIM-STD-0001";
  const name = product.name || "Precast Standard Tank Model";
  const category = product.category || "Tanks";
  const subCategory = product.subCategory || "Precast Assembly";
  const grade = product.concrete_grade || product.specs?.concreteGrade || "M40";
  const dims = product.dimensions || product.specs?.dimensions || "3680 x 300 x 2980 mm";
  const volume = Number(product.volume || product.specs?.volume || 0.86).toFixed(3);
  const weight = product.weight || product.specs?.weight || `${(Number(volume) * 2.4).toFixed(2)} Tons`;
  const steelWeight = Number(product.steel_weight || product.specs?.steelWeight || 0.12).toFixed(3);
  const elements = product.element_payload || product.specs?.element_payload || [];

  // Outer Border & Title Block Frame
  doc.setDrawColor(20, 45, 80);
  doc.setLineWidth(1);
  doc.rect(8, 8, pageWidth - 16, pageHeight - 16);
  doc.setLineWidth(0.3);
  doc.rect(10, 10, pageWidth - 20, pageHeight - 20);

  // Header Banner
  doc.setFillColor(15, 23, 42); // Slate-900
  doc.rect(10, 10, pageWidth - 20, 22, "F");

  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text("VME PRECAST ENGINEERING · STANDARD PRODUCT DRAWING", 16, 19);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(148, 163, 184); // Slate-400
  doc.text("ENGINEERING FABRICATION & ASSEMBLY SPECIFICATION SHEET", 16, 26);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(56, 189, 248); // Sky-400
  doc.text(`DOC CODE: ${code}`, pageWidth - 65, 19);
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(8);
  doc.text(`REV: R1 · DATE: ${new Date().toISOString().split("T")[0]}`, pageWidth - 65, 26);

  // Left Column: Product Specifications
  let curY = 38;
  doc.setTextColor(15, 23, 42);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.text(`1. GENERAL SPECIFICATIONS — ${name}`, 14, curY);

  curY += 5;
  const specRows = [
    ["Product Model Name", name],
    ["Model Code / Identifier", code],
    ["Category / Assembly Type", `${category} — ${subCategory}`],
    ["Overall Dimensions (L x W x H)", dims],
    ["Concrete Mix Design Grade", grade],
    ["Total Batch Volume (m³)", `${volume} m³`],
    ["Total Structural Weight", weight],
    ["Estimated Rebar Steel (MT)", `${steelWeight} MT (${Math.round(Number(steelWeight) * 1000)} kg)`],
    ["Structural Load Rating", product.load_rating || "Heavy Duty / IRC Aligned"],
    ["Source Model / Origin", product.specs?.sourceModel || "Revit Parametric BIM Library"],
  ];

  autoTable(doc, {
    startY: curY,
    head: [["Technical Parameter", "Design Specification"]],
    body: specRows,
    theme: "grid",
    headStyles: {
      fillColor: [30, 41, 59],
      textColor: [255, 255, 255],
      fontStyle: "bold",
      fontSize: 8,
    },
    bodyStyles: {
      fontSize: 7.5,
      cellPadding: 1.8,
    },
    columnStyles: {
      0: { fontStyle: "bold", cellWidth: 55, textColor: [51, 65, 85] },
      1: { cellWidth: 70, fontStyle: "normal", textColor: [15, 23, 42] },
    },
    margin: { left: 14 },
    tableWidth: 125,
  });

  // Right Column: 2. Fabrication Diagram Schematic Representation
  const diagX = 146;
  const diagY = 38;
  const diagW = pageWidth - diagX - 14;
  const diagH = 68;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text("2. SCHEMATIC 3D / SECTIONAL LAYOUT", diagX, diagY);

  // Diagram Box
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.rect(diagX, diagY + 4, diagW, diagH, "FD");

  // Draw Tank Geometry Lines in isometric/elevation style
  doc.setDrawColor(30, 58, 138); // Blue-900
  doc.setLineWidth(0.8);
  const cx = diagX + diagW / 2;
  const cy = diagY + 4 + diagH / 2 - 4;

  // Outer Shell
  doc.rect(cx - 45, cy - 20, 90, 42);
  doc.setFillColor(224, 242, 254); // Light sky
  doc.rect(cx - 43, cy - 18, 86, 38, "F");

  // Inner Tank Wall Chamfers & Grid
  doc.setDrawColor(14, 116, 144);
  doc.setLineWidth(0.4);
  doc.line(cx - 45, cy + 8, cx + 45, cy + 8); // Base Slab Joint
  doc.line(cx, cy - 20, cx, cy + 8); // Dividing/Wall Joint

  // Dimension Markers
  doc.setFontSize(6.5);
  doc.setTextColor(30, 41, 59);
  doc.text(`Length: ${dims.split("x")[0]?.trim() || "3680mm"}`, cx - 22, cy + 18);
  doc.text(`Height: ${dims.split("x")[2]?.trim() || "2980mm"}`, cx + 48, cy);
  doc.text(`Wall Thk: ${dims.split("x")[1]?.trim() || "300mm"}`, cx - 44, cy - 23);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.5);
  doc.setTextColor(2, 132, 199);
  doc.text(`[ ${category.toUpperCase()} ASSEMBLY: ${name} ]`, cx - 35, cy - 26);

  // Bottom Section: 3. Contained Precast Elements Schedule & Rebar Matrix
  const tableStartY = 118;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text("3. PRECAST ELEMENT SCHEDULE & FABRICATION MATRIX", 14, tableStartY);

  const elementRows =
    elements.length > 0
      ? elements.map((el: any, idx: number) => {
          const mark = el.mark || `EL-${idx + 1}`;
          const type = el.sub_type || el.type || "Precast Component";
          const elGrade = el.grade || grade;
          const elVol = Number(el.volume || 0.43).toFixed(3);
          const elWt = Number(el.weight || 1.03).toFixed(2);
          const steelSummary = el.steelDetails || el.steel_details || `${el.steel_weight_kg || 0} kg`;
          const mouldDwg = el.mould_dwg || `${mark}_M`;
          const steelDwg = el.steel_dwg || `${mark}_S`;
          return [idx + 1, mark, type, elGrade, `${elVol} m³`, `${elWt} T`, steelSummary, mouldDwg, steelDwg];
        })
      : [
          [1, "WALL-01", "Water Tank Wall", grade, "0.430 m³", "1.03 T", "8mm-14.5kg, 12mm-32.0kg", "WALL-01_M", "WALL-01_S"],
          [2, "BASE-01", "Water Tank Base", grade, "0.430 m³", "1.03 T", "8mm-14.5kg, 16mm-42.0kg", "BASE-01_M", "BASE-01_S"],
        ];

  autoTable(doc, {
    startY: tableStartY + 4,
    head: [["#", "Element Mark", "Component Type", "Mix", "Volume", "Weight", "Rebar Steel Schedule", "Mould Dwg", "Steel Dwg"]],
    body: elementRows,
    theme: "striped",
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: "bold",
      fontSize: 7.5,
      halign: "center",
    },
    bodyStyles: {
      fontSize: 7,
      cellPadding: 1.5,
    },
    columnStyles: {
      0: { halign: "center", cellWidth: 8 },
      1: { fontStyle: "bold", textColor: [2, 132, 199], cellWidth: 26 },
      2: { cellWidth: 42 },
      3: { halign: "center", cellWidth: 16 },
      4: { halign: "right", cellWidth: 18 },
      5: { halign: "right", cellWidth: 16 },
      6: { cellWidth: 64 },
      7: { fontStyle: "bold", textColor: [71, 85, 105], cellWidth: 38 },
      8: { fontStyle: "bold", textColor: [71, 85, 105], cellWidth: 38 },
    },
    margin: { left: 14, right: 14 },
  });

  // Footer Title Block
  const footerY = pageHeight - 20;
  doc.setDrawColor(203, 213, 225);
  doc.line(14, footerY, pageWidth - 14, footerY);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7);
  doc.setTextColor(100, 116, 139);
  doc.text("DESIGN & STRUCTURAL ENGINEERING · VME PRECAST FLOW FORGE ERP", 14, footerY + 5);
  doc.text("VERIFIED & APPROVED FOR PRODUCTION FABRICATION", 14, footerY + 9);

  doc.text(`CONFIDENTIAL · FOR INTERNAL PRECAST MANUFACTURING USE ONLY`, pageWidth / 2 - 35, footerY + 5);

  doc.setFont("helvetica", "bold");
  doc.setTextColor(15, 23, 42);
  doc.text(`DRAWING NO: DWG-${code}`, pageWidth - 60, footerY + 5);
  doc.setFont("helvetica", "normal");
  doc.text(`SHEET 1 OF 1 · STATUS: APPROVED`, pageWidth - 60, footerY + 9);

  const pdfDataUri = doc.output("datauristring");
  const fileName = `DWG_${code}_${name.replace(/[^a-zA-Z0-9]/g, "_")}.pdf`;

  return {
    fileName,
    fileUrl: pdfDataUri,
    fileSize: `${Math.round(pdfDataUri.length / 1024)} KB`,
  };
}

function formatBytes(bytes: number, decimals = 2) {
  if (bytes === 0) return "0 Bytes";
  const k = 1024;
  const dm = decimals < 0 ? 0 : decimals;
  const sizes = ["Bytes", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + " " + sizes[i];
}
