// Types and helper functions for Sales Delivery Challan / Delivery Note Management
// Modeled strictly after VME Precast Official Delivery Note Format (e.g. DC 809)

export interface DeliveryChallanItem {
  id: string;
  s_no?: number;
  description: string;
  hsn_code: string;
  uom: string; // "m", "Nos", "MT", "Sqm", etc.
  quantity: number;
  rate: number;
  amount: number;
  unit_rate?: number;
  total_value?: number;
  
  // Optional precast element linkage
  element_id?: string;
  element_mark?: string;
  element_type?: string;
  dimensions?: string;
  concrete_grade?: string;
  volume_m3?: number;
  unit_weight_tonnes?: number;
  total_weight_tonnes?: number;
  remarks?: string;
}

export type DeliveryChallanStatus = "Draft" | "Dispatched" | "In-Transit" | "Delivered" | "Cancelled";

export interface DeliveryChallan {
  id: string;
  dc_number: string; // e.g. "809" or "DC-2026-0809"
  dc_date: string; // "YYYY-MM-DD" e.g. "2026-09-22"
  order_no?: string; // e.g. "BBBD/SNU SW & CW"
  order_date?: string; // "YYYY-MM-DD" e.g. "2025-09-01"
  eway_bill_no?: string; // e.g. "1" or "241289456712"
  eway_bill_date?: string;
  eway_bill_valid_until?: string;
  transporter_name?: string; // e.g. "P Selvi Transports"
  vehicle_number: string; // e.g. "TN13M6273"
  vehicle_type?: string;

  // Supplier
  supplier_name?: string;
  supplier_address?: string;
  supplier_gstin?: string;

  // Dispatch From
  dispatch_name?: string;
  dispatch_address?: string;
  dispatch_gstin?: string;

  // Bill To
  bill_to_name: string; // e.g. "B AND B DEVELOPERS AND BUILDERS PVT LIMITED"
  bill_to_address: string; // e.g. "No. 2, 13th East Cross Road, Gandhi Nagar, Vellore, Tamil Nadu - 632006"
  bill_to_contact_person?: string;
  bill_to_contact_no?: string;
  bill_to_email?: string;
  bill_to_gstin?: string; // e.g. "33AADCB4217G1Z6"
  bill_to_pan?: string; // e.g. "AADCB4217G"

  // Place of Supply / Work
  place_of_supply_name: string; // e.g. "B AND B DEVELOPERS AND BUILDERS PRIVATE LIMITED"
  place_of_supply_address: string; // e.g. "Shiv Nadar University, Rajiv Gandhi Salai, Old Mahabalipuram Road..."
  place_of_supply_contact_person?: string;
  place_of_supply_contact_no?: string;
  place_of_supply_email?: string;
  place_of_supply_gstin?: string;
  place_of_supply_pan?: string;

  // Items
  items: DeliveryChallanItem[];

  // Tax & Totals
  sub_total: number;
  sgst_rate?: number; // default 9%
  sgst_amount?: number;
  cgst_rate?: number; // default 9%
  cgst_amount?: number;
  igst_rate?: number; // default 0%
  igst_amount?: number;
  total_amount: number;
  total_amount_in_words?: string;

  // Additional logistics / tracking
  project_id?: string;
  project_code?: string;
  project_name?: string;
  driver_name?: string;
  driver_phone?: string;
  driver_license?: string;
  lr_number?: string;
  lr_date?: string;
  total_elements?: number;
  total_weight_tonnes?: number;
  total_volume_m3?: number;
  total_declared_value?: number;
  status: DeliveryChallanStatus;
  remarks?: string;
  created_by?: string;
  created_at: string;
  updated_at: string;
  dispatched_at?: string;
  delivered_at?: string;
}

export const LOCAL_DELIVERY_CHALLANS_KEY = "vme_sales_delivery_challans_v2";

import { getCompanySettings } from "@/lib/company-settings";

// Dynamic Company Details helper backed by public.company_settings
export function getDeliveryChallanCompanyDetails() {
  const cs = getCompanySettings();
  return {
    supplier: {
      name: cs?.company_name || "",
      line1: cs?.reg_address_line1 || "",
      line2: cs?.reg_address_line2 || "",
      line3: [cs?.reg_city, cs?.reg_pincode].filter(Boolean).join(" - "),
      gstin: cs?.gstin || "",
    },
    dispatchFrom: {
      name: cs?.company_name || "",
      line1: cs?.factory_address_line1 || cs?.reg_address_line1 || "",
      line2: cs?.factory_address_line2 || cs?.reg_address_line2 || "",
      line3: [cs?.factory_city || cs?.reg_city, cs?.factory_pincode || cs?.reg_pincode].filter(Boolean).join(" - "),
      gstin: cs?.gstin || "",
    },
  };
}

export const VME_COMPANY_DETAILS = getDeliveryChallanCompanyDetails();

export const VEHICLE_TYPES = [
  "Trailer / Flatbed (40ft)",
  "Multi-Axle Trailer (Low Bed)",
  "Semi-Low Bed Trailer",
  "Standard Truck (16T)",
  "Heavy Multi-Axle Truck (25T)",
  "Hydraulic Multi-Axle Modular",
  "Other Carrier"
] as const;

export const UOM_OPTIONS = [
  "m",
  "Nos",
  "MT",
  "Sqm",
  "Cu.m",
  "Kg",
  "Set"
] as const;

export const ELEMENT_TYPE_WEIGHTS: Record<string, { weightTonnes: number; volumeM3: number; defaultDimensions: string }> = {
  "Drain": { weightTonnes: 1.5, volumeM3: 0.60, defaultDimensions: "600 x 600 x 2000 mm" },
  "Drain Base": { weightTonnes: 1.8, volumeM3: 0.75, defaultDimensions: "800 x 300 x 2400 mm" },
  "Drain Cover": { weightTonnes: 0.8, volumeM3: 0.32, defaultDimensions: "600 x 100 x 1200 mm" },
  "Drain Wall": { weightTonnes: 2.2, volumeM3: 0.90, defaultDimensions: "200 x 1500 x 2400 mm" },
  "Column": { weightTonnes: 2.4, volumeM3: 0.96, defaultDimensions: "400 x 400 x 6000 mm" },
  "Beam": { weightTonnes: 3.2, volumeM3: 1.28, defaultDimensions: "300 x 600 x 7100 mm" },
  "Slab": { weightTonnes: 1.8, volumeM3: 0.72, defaultDimensions: "150 x 1200 x 4000 mm" },
  "Wall Panel": { weightTonnes: 3.5, volumeM3: 1.40, defaultDimensions: "200 x 2400 x 3000 mm" },
  "Staircase": { weightTonnes: 2.6, volumeM3: 1.04, defaultDimensions: "1200 x 1500 x 2800 mm" },
  "Box Culvert": { weightTonnes: 5.5, volumeM3: 2.20, defaultDimensions: "2000 x 2000 x 1500 mm" },
  "Other": { weightTonnes: 2.0, volumeM3: 0.80, defaultDimensions: "Standard Element" }
};

export function numberToWordsIndian(num: number): string {
  if (!num || num === 0) return "Rupees Zero Only";
  const single = [
    "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten",
    "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"
  ];
  const double = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
  
  const formatGroup = (n: number) => {
    let s = "";
    if (n >= 100) {
      s += single[Math.floor(n / 100)] + " Hundred ";
      n %= 100;
    }
    if (n >= 20) {
      s += double[Math.floor(n / 10)] + " ";
      n %= 10;
    }
    if (n > 0) {
      s += single[n] + " ";
    }
    return s.trim();
  };

  let n = Math.round(num);
  let word = "";
  if (n >= 10000000) {
    word += formatGroup(Math.floor(n / 10000000)) + " Crore ";
    n %= 10000000;
  }
  if (n >= 100000) {
    word += formatGroup(Math.floor(n / 100000)) + " Lakh ";
    n %= 100000;
  }
  if (n >= 1000) {
    word += formatGroup(Math.floor(n / 1000)) + " Thousand ";
    n %= 1000;
  }
  if (n > 0) {
    word += formatGroup(n) + " ";
  }
  
  return word.trim();
}

export function generateNextDCNumber(existingDCs: DeliveryChallan[]): string {
  let maxSeq = 800;

  existingDCs.forEach(dc => {
    if (dc.dc_number) {
      const parsed = parseInt(dc.dc_number.replace(/\D/g, ""), 10);
      if (!isNaN(parsed) && parsed > maxSeq) {
        maxSeq = parsed;
      }
    }
  });

  return String(maxSeq + 1);
}

export function sanitizeDeliveryChallanForDb(dc: any): Record<string, any> {
  const items = Array.isArray(dc.items) ? dc.items : [];
  const subTotal = items.reduce((sum: number, item: any) => sum + (Number(item.amount) || (Number(item.quantity || 0) * Number(item.rate || 0))), 0);
  const isInterstate = dc.bill_to_gstin && !dc.bill_to_gstin.startsWith("33");
  const sgstRate = isInterstate ? 0 : (dc.sgst_rate ?? 9);
  const cgstRate = isInterstate ? 0 : (dc.cgst_rate ?? 9);
  const igstRate = isInterstate ? (dc.igst_rate ?? 18) : 0;
  const sgstAmount = Math.round((subTotal * sgstRate) / 100);
  const cgstAmount = Math.round((subTotal * cgstRate) / 100);
  const igstAmount = Math.round((subTotal * igstRate) / 100);
  const totalAmount = subTotal + sgstAmount + cgstAmount + igstAmount;

  return {
    id: String(dc.id),
    dc_number: String(dc.dc_number || ""),
    dc_date: dc.dc_date || new Date().toISOString().split("T")[0],
    order_no: dc.order_no || null,
    order_date: dc.order_date || null,
    project_id: dc.project_id || null,
    project_code: dc.project_code || "VME-GEN",
    project_name: String(dc.project_name || dc.bill_to_name || "General Project"),
    client_id: dc.client_id || null,
    client_name: String(dc.bill_to_name || dc.client_name || "Direct Client"),
    client_gstin: dc.bill_to_gstin || dc.client_gstin || null,
    site_address: String(dc.place_of_supply_address || dc.site_address || "Project Site"),
    site_state_code: dc.site_state_code || "33",
    site_pincode: dc.site_pincode || null,
    bill_to_name: String(dc.bill_to_name || dc.client_name || ""),
    bill_to_address: String(dc.bill_to_address || dc.site_address || ""),
    bill_to_contact_person: dc.bill_to_contact_person || null,
    bill_to_contact_no: dc.bill_to_contact_no || null,
    bill_to_email: dc.bill_to_email || null,
    bill_to_gstin: dc.bill_to_gstin || dc.client_gstin || null,
    bill_to_pan: dc.bill_to_pan || (dc.bill_to_gstin ? dc.bill_to_gstin.substring(2, 12) : null),
    place_of_supply_name: String(dc.place_of_supply_name || dc.bill_to_name || ""),
    place_of_supply_address: String(dc.place_of_supply_address || dc.site_address || ""),
    place_of_supply_contact_person: dc.place_of_supply_contact_person || null,
    place_of_supply_contact_no: dc.place_of_supply_contact_no || null,
    place_of_supply_email: dc.place_of_supply_email || null,
    place_of_supply_gstin: dc.place_of_supply_gstin || dc.bill_to_gstin || null,
    place_of_supply_pan: dc.place_of_supply_pan || (dc.place_of_supply_gstin ? dc.place_of_supply_gstin.substring(2, 12) : null),
    transporter_name: dc.transporter_name || null,
    transporter_gstin: dc.transporter_gstin || null,
    vehicle_number: String(dc.vehicle_number || "").toUpperCase(),
    vehicle_type: dc.vehicle_type || "Trailer / Flatbed (40ft)",
    driver_name: dc.driver_name || "",
    driver_phone: dc.driver_phone || "",
    driver_license: dc.driver_license || null,
    lr_number: dc.lr_number || null,
    lr_date: dc.lr_date || null,
    eway_bill_no: dc.eway_bill_no || null,
    eway_bill_date: dc.eway_bill_date || null,
    eway_bill_valid_until: dc.eway_bill_valid_until || null,
    items: items,
    sub_total: subTotal,
    sgst_rate: sgstRate,
    sgst_amount: sgstAmount,
    cgst_rate: cgstRate,
    cgst_amount: cgstAmount,
    igst_rate: igstRate,
    igst_amount: igstAmount,
    total_amount: totalAmount,
    total_amount_in_words: dc.total_amount_in_words || numberToWordsIndian(totalAmount),
    total_elements: items.reduce((sum: number, i: any) => sum + Number(i.quantity || 0), 0),
    total_weight_tonnes: Number(dc.total_weight_tonnes) || 0,
    total_volume_m3: Number(dc.total_volume_m3) || 0,
    total_declared_value: totalAmount,
    status: dc.status || "Dispatched",
    remarks: dc.remarks || null,
    created_by: dc.created_by || "Sales / Dispatch Desk",
    created_at: dc.created_at || new Date().toISOString(),
    updated_at: new Date().toISOString(),
    dispatched_at: dc.dispatched_at || null,
    delivered_at: dc.delivered_at || null
  };
}

// Strictly NO mock sample data as requested by user
export const INITIAL_SAMPLE_DCS: DeliveryChallan[] = [];
