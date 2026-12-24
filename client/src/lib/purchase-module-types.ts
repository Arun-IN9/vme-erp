import { supabase } from "@/integrations/supabase/client";
import { EXPRESS_AUTH } from "@/lib/auth-mode";
import { toast } from "sonner";
import { syncGrnToInventory, reverseGrnFromInventory } from "@/lib/inventory-service";

export type OrderType = "Purchase Order" | "Labour Work Order" | "Service Order" | "Sales Order";

export interface OrderItemLine {
  id: string;
  item_code: string;
  item_name?: string;
  work_type_name?: string;
  description?: string;
  specification?: string;
  uom: string;
  quantity?: number; // Optional: 0 or undefined indicates Case 1 (Open Quantity / Weighbridge)
  ordered_qty?: number; // Original ordered quantity from PO (for Case 2)
  has_fixed_qty?: boolean; // false for Case 1 (without quantity), true for Case 2 (with quantity)
  received_qty?: number; // Cumulative received across all GRNs
  remaining_qty?: number; // Remaining to be received (for Case 2)
  rate: number;
  amount?: number;
  sgst_percent?: number;
  cgst_percent?: number;
  igst_percent?: number;
  tax_amount?: number;
  total_amount?: number;
}

export interface ConsolidatedOrder {
  id: string;
  order_number: string;
  voucher_no?: string;
  order_type: OrderType;
  order_date: string;
  party_id?: string;
  party_name: string;
  party_gst?: string;
  party_phone?: string;
  party_address?: string;
  party_pan?: string;
  vendor_pan?: string;
  payment_terms?: string;
  project_id?: string;
  project_name?: string;
  ref_no?: string;
  items: OrderItemLine[];
  subtotal: number;
  tax_total: number;
  grand_total: number;
  status: string;
  remarks?: string;
  created_at: string;
  updated_at?: string;
}

export function formatOrderVoucherNo(order: { voucher_no?: string; order_number?: string; order_type?: string; order_date?: string; created_at?: string }): string {
  if (order.voucher_no && /^(PO|WO)-\d{4}-\d+/i.test(order.voucher_no.trim())) {
    return order.voucher_no.trim().toUpperCase();
  }

  let year = new Date().getFullYear();
  const dateCandidate = order.order_date || order.created_at;
  if (dateCandidate) {
    try {
      const parsed = new Date(dateCandidate);
      if (!isNaN(parsed.getFullYear()) && parsed.getFullYear() >= 2000) {
        year = parsed.getFullYear();
      }
    } catch {}
  }

  const raw = String(order.order_number || "").trim();
  const digits = raw.replace(/[^0-9]/g, "");
  // Strictly Yearly Sequence: PO-YYYY-000001 or WO-YYYY-000001 (matching Bank Receipt BR-YYYY-000001 and Bank Payment BP-YYYY-000001)
  const padded = digits ? digits.padStart(6, "0") : "000001";
  const isLabour = String(order.order_type || "").toLowerCase().includes("labour");
  const prefix = isLabour ? `WO-${year}-` : `PO-${year}-`;
  return `${prefix}${padded}`;
}

export async function ensurePurchaseAuth() {
  if (EXPRESS_AUTH) return; // no automatic login with a built-in password
  try {
    const { data: sessionData } = await supabase.auth.getSession();
    if (!sessionData.session) {
      await supabase.auth.signInWithPassword({
        email: "admin@precast.erp",
        password: "Precast@2026",
      });
    }
  } catch (err) {
    console.warn("Purchase auth check warning:", err);
  }
}

export async function readFileAsOptimizedDataUrl(file: File): Promise<{ dataUrl: string; name: string }> {
  return new Promise((resolve, reject) => {
    const isImage = file.type.startsWith("image/") || /\.(jpe?g|png|webp|gif|svg)$/i.test(file.name);
    if (!isImage) {
      // PDF or documents
      const reader = new FileReader();
      reader.onload = (e) => resolve({ dataUrl: e.target?.result as string, name: file.name });
      reader.onerror = reject;
      reader.readAsDataURL(file);
      return;
    }

    // For images: optimize to max 1600px with 0.82 JPEG quality for compact payload
    const img = new Image();
    const reader = new FileReader();
    reader.onload = (e) => {
      img.src = e.target?.result as string;
    };
    reader.onerror = reject;

    img.onload = () => {
      const maxDim = 1600;
      let width = img.width;
      let height = img.height;
      if (width > maxDim || height > maxDim) {
        if (width > height) {
          height = Math.round((height * maxDim) / width);
          width = maxDim;
        } else {
          width = Math.round((width * maxDim) / height);
          height = maxDim;
        }
      }
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        resolve({ dataUrl: img.src, name: file.name });
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      const compressed = canvas.toDataURL("image/jpeg", 0.82);
      resolve({ dataUrl: compressed, name: file.name });
    };

    img.onerror = () => {
      const rawReader = new FileReader();
      rawReader.onload = (ev) => resolve({ dataUrl: ev.target?.result as string, name: file.name });
      rawReader.onerror = reject;
      rawReader.readAsDataURL(file);
    };

    reader.readAsDataURL(file);
  });
}

export interface GrnItemLine {
  id: string;
  item_code: string;
  item_name?: string;
  work_type_name?: string;
  description?: string;
  specification?: string;
  uom: string;
  ordered_qty?: number; // Ordered quantity from PO (if Case 2)
  previously_received_qty: number; // Previous cumulative receipts
  received_qty: number; // Qty received in this specific GRN
  remaining_qty?: number; // Remaining after this GRN (for Case 2)
  rejected_qty: number;
  accepted_qty: number;
  storage_location: string;
  batch_lot_no?: string;
  remarks?: string;
}

export interface GoodsReceivedNote {
  id: string;
  grn_number: string;
  receipt_date: string;
  po_id: string;
  po_number: string;
  vendor_id?: string;
  vendor_name: string;
  vendor_address?: string;
  vendor_gst?: string;
  vendor_pan?: string;
  payment_terms?: string;
  delivery_challan_no?: string;
  delivery_challan_date?: string;
  vehicle_no?: string;
  transporter_name?: string;
  
  // Weighbridge Section
  truck_weight?: number; // Tare weight (empty truck)
  overall_weight?: number; // Gross weight (truck + material)
  item_weight?: number; // Net material weight (overall_weight - truck_weight)
  weighbridge_slip_no?: string;
  has_weighbridge?: boolean;

  qc_test_result: "Pass" | "Fail" | "Conditional";
  qc_inspector?: string;
  storage_location: string;
  items: GrnItemLine[];
  total_received_qty: number;
  total_accepted_qty: number;
  total_rejected_qty: number;
  remarks?: string;
  status: "Accepted" | "QC Pending" | "Draft" | "Rejected";
  created_at: string;
  updated_at?: string;
}

export interface InvoiceItemLine {
  id: string;
  grn_id?: string;
  grn_number?: string;
  item_code: string;
  item_name?: string;
  work_type_name?: string;
  description?: string;
  specification?: string;
  uom: string;
  invoiced_qty: number;
  unit_rate: number;
  taxable_amount: number;
  cgst_percent: number;
  cgst_amount: number;
  sgst_percent: number;
  sgst_amount: number;
  igst_percent: number;
  igst_amount: number;
  total_amount: number;
}

export interface InvoiceAttachment {
  id: string;
  url: string;
  name: string;
  size?: number;
  type?: string;
  uploaded_at?: string;
}

export interface TaxInvoice {
  id: string;
  invoice_number: string;
  invoice_date: string;
  due_date?: string;
  po_id?: string;
  po_number?: string;
  grn_ids: string[];
  grn_numbers: string[];
  vendor_id?: string;
  vendor_name: string;
  vendor_gst?: string;
  items: InvoiceItemLine[];
  taxable_subtotal: number;
  discount_amount: number;
  extra_charges: number;
  total_cgst: number;
  total_sgst: number;
  total_igst: number;
  total_invoice_value: number;
  payment_terms: string;
  status: "Draft" | "Approved" | "Paid" | "Partially Paid" | "Cancelled";
  
  // External Invoice Document & QR metadata
  invoice_file_url?: string; // Data URL or storage URL of primary uploaded/generated PDF/image
  invoice_file_name?: string;
  invoice_file_size?: number;
  invoice_file_type?: string;
  attachments?: InvoiceAttachment[]; // Multiple bills / supporting attachments
  qr_data?: string; // Raw GST / e-invoice QR payload
  irn_number?: string; // Invoice Reference Number (from QR or manual)
  is_qr_scanned?: boolean;

  remarks?: string;
  created_at: string;
  updated_at?: string;
}

export function getInvoiceAttachments(inv?: Partial<TaxInvoice> | null): InvoiceAttachment[] {
  if (!inv) return [];
  const list: InvoiceAttachment[] = [];
  if (Array.isArray(inv.attachments) && inv.attachments.length > 0) {
    inv.attachments.forEach((att, idx) => {
      if (att && (att.url || att.name)) {
        list.push({
          id: att.id || `att-${idx + 1}-${Date.now()}`,
          url: att.url || "",
          name: att.name || `Bill Document ${idx + 1}`,
          size: att.size,
          type: att.type,
          uploaded_at: att.uploaded_at || inv.created_at || new Date().toISOString()
        });
      }
    });
  }
  // Check if primary invoice_file_url / invoice_file_name needs to be included
  if (inv.invoice_file_url || inv.invoice_file_name) {
    const alreadyExists = list.some(a => a.url === inv.invoice_file_url || (a.name === inv.invoice_file_name && a.url));
    if (!alreadyExists) {
      list.unshift({
        id: `att-primary-${inv.id || "0"}`,
        url: inv.invoice_file_url || "",
        name: inv.invoice_file_name || `Invoice-${inv.invoice_number || "Document"}`,
        size: inv.invoice_file_size,
        type: inv.invoice_file_type,
        uploaded_at: inv.created_at || new Date().toISOString()
      });
    }
  }
  return list;
}

export function calculateDueDate(baseDateStr: string, terms: string): string {
  if (!baseDateStr) return "";
  
  // Parse baseDateStr cleanly without UTC midnight timezone shifting
  let year = 0;
  let month = 0;
  let day = 0;

  const parts = baseDateStr.trim().split(/[-/]/);
  if (parts.length === 3 && parts[0].length === 4) {
    // YYYY-MM-DD
    year = parseInt(parts[0], 10);
    month = parseInt(parts[1], 10) - 1;
    day = parseInt(parts[2], 10);
  } else if (parts.length === 3 && parts[2].length === 4) {
    // DD-MM-YYYY
    day = parseInt(parts[0], 10);
    month = parseInt(parts[1], 10) - 1;
    year = parseInt(parts[2], 10);
  } else {
    const d = new Date(baseDateStr);
    if (isNaN(d.getTime())) return baseDateStr;
    year = d.getFullYear();
    month = d.getMonth();
    day = d.getDate();
  }

  const lower = (terms || "").toLowerCase().trim();
  let daysToAdd = 30; // default 30 days

  if (lower.includes("immediate") || lower.includes("advance") || lower.includes("cash") || /\b0\s*day/.test(lower) || lower === "0") {
    daysToAdd = 0;
  } else {
    const match = lower.match(/(\d+)\s*day/);
    if (match && match[1]) {
      daysToAdd = parseInt(match[1], 10);
    } else {
      const numMatch = lower.match(/\d+/);
      if (numMatch) {
        daysToAdd = parseInt(numMatch[0], 10);
      }
    }
  }

  const targetDate = new Date(year, month, day + daysToAdd);
  const pad = (n: number) => n.toString().padStart(2, "0");
  return `${targetDate.getFullYear()}-${pad(targetDate.getMonth() + 1)}-${pad(targetDate.getDate())}`;
}

export interface BillPaymentAllocation {
  id: string;
  payment_voucher_id?: string;
  payment_voucher_no?: string;
  invoice_id: string;
  invoice_number: string;
  vendor_id?: string;
  vendor_name: string;
  allocated_amount: number;
  allocation_date: string;
  reference_no?: string;
  remarks?: string;
  created_at: string;
}

export interface CreditDebitNote {
  id: string;
  note_no: string;
  note_type: "DEBIT_NOTE" | "CREDIT_NOTE";
  note_date: string;
  invoice_id: string;
  invoice_number: string;
  po_number?: string;
  vendor_id?: string;
  vendor_name: string;
  reason: "Purchase Return" | "Rate Difference" | "Short Quantity" | "Discount / Rebate" | "Damaged Material" | "Other";
  taxable_amount: number;
  cgst_amount: number;
  sgst_amount: number;
  igst_amount: number;
  total_amount: number;
  items?: any[];
  remarks?: string;
  status: "Active" | "Cancelled";
  created_at: string;
  updated_at?: string;
}

// Local Storage Keys
export const LOCAL_ORDERS_CACHE_KEY = "vme_consolidated_orders_cache_v1";
export const LOCAL_GRN_CACHE_KEY = "vme_grn_cache_v1";
export const LOCAL_TAX_INVOICES_CACHE_KEY = "vme_tax_invoices_cache_v1";
export const LOCAL_BILL_ALLOCATIONS_CACHE_KEY = "vme_bill_allocations_cache_v1";
export const LOCAL_CREDIT_DEBIT_NOTES_CACHE_KEY = "vme_credit_debit_notes_cache_v1";

// Outstanding Calculation
export function computeInvoiceOutstanding(
  invoice: TaxInvoice,
  allocations: BillPaymentAllocation[],
  notes: CreditDebitNote[]
): {
  originalAmount: number;
  debitNotesTotal: number;
  creditNotesTotal: number;
  adjustedAmount: number;
  amountPaid: number;
  outstandingBalance: number;
  paymentStatus: "Unpaid" | "Partially Paid" | "Fully Paid";
} {
  const invAllocations = allocations.filter(a => a.invoice_id === invoice.id || a.invoice_number === invoice.invoice_number);
  const invNotes = notes.filter(n => (n.invoice_id === invoice.id || n.invoice_number === invoice.invoice_number) && n.status !== "Cancelled");

  const debitNotesTotal = invNotes
    .filter(n => n.note_type === "DEBIT_NOTE")
    .reduce((sum, n) => sum + Number(n.total_amount || 0), 0);

  const creditNotesTotal = invNotes
    .filter(n => n.note_type === "CREDIT_NOTE")
    .reduce((sum, n) => sum + Number(n.total_amount || 0), 0);

  const amountPaid = invAllocations.reduce((sum, a) => sum + Number(a.allocated_amount || 0), 0);

  // Original Amount - Debit Note (vendor liability decreases) + Credit Note (vendor liability increases)
  const adjustedAmount = Math.max(0, invoice.total_invoice_value - debitNotesTotal + creditNotesTotal);
  const outstandingBalance = Math.max(0, adjustedAmount - amountPaid);

  let paymentStatus: "Unpaid" | "Partially Paid" | "Fully Paid" = "Unpaid";
  if (outstandingBalance <= 0 && adjustedAmount > 0) {
    paymentStatus = "Fully Paid";
  } else if (amountPaid > 0) {
    paymentStatus = "Partially Paid";
  }

  return {
    originalAmount: invoice.total_invoice_value,
    debitNotesTotal,
    creditNotesTotal,
    adjustedAmount,
    amountPaid,
    outstandingBalance,
    paymentStatus
  };
}

/**
 * Robustly matches an item from a GRN against an item from a PO/WO
 * Prioritizes distinct item names, specifications, descriptions, and non-generic item codes
 */
export function matchGrnItemToOrderItem(gi: any, it: any): boolean {
  if (!gi || !it) return false;

  const normalize = (val?: any) => String(val || "").trim().toLowerCase();

  const giName = normalize(gi.item_name || gi.work_type_name || gi.specification || gi.description);
  const itName = normalize(it.item_name || it.work_type_name || it.specification || it.description);

  // 1. Strict name / description match
  if (giName && itName && giName === itName) {
    return true;
  }

  // 2. Specific non-generic item_code match
  const genericCodes = new Set([
    "item", "item-001", "material", "direct-inv", "material-supply", 
    "procured supply item", "material supply item", "material / service"
  ]);
  const giCode = normalize(gi.item_code);
  const itCode = normalize(it.item_code);
  if (giCode && itCode && !genericCodes.has(giCode) && !genericCodes.has(itCode) && giCode === itCode) {
    return true;
  }

  // 3. Substring match for distinct names (> 3 chars)
  if (giName && itName && giName.length > 3 && itName.length > 3) {
    if (giName.includes(itName) || itName.includes(giName)) {
      return true;
    }
  }

  return false;
}

/**
 * Flexible order matcher for GRNs, Invoices, and Purchase Orders
 * Matches by UUID id, order_number (e.g., PO-114, WO-114, 114), or pure digits
 */
export function isOrderMatch(
  docPoId?: string,
  docPoNumber?: string,
  targetId?: string,
  targetNumber?: string
): boolean {
  const tId = String(targetId || "").trim().toLowerCase();
  const tNum = String(targetNumber || "").trim().toLowerCase();
  const tDigits = tNum.replace(/\D/g, "");

  const dId = String(docPoId || "").trim().toLowerCase();
  const dNum = String(docPoNumber || "").trim().toLowerCase();
  const dDigits = dNum.replace(/\D/g, "");

  if (tId && (dId === tId || dNum === tId)) return true;
  if (tNum && (dNum === tNum || dId === tNum)) return true;
  if (tDigits && tDigits.length >= 1 && (dDigits === tDigits || dId.replace(/\D/g, "") === tDigits)) return true;
  return false;
}

export async function closeConsolidatedOrder(orderId: string): Promise<void> {
  try {
    await (supabase as any).from("work_orders").update({ status: "Closed" }).eq("id", orderId);
    await (supabase as any).from("purchase_orders").update({ status: "Closed" }).eq("id", orderId);
  } catch (e) {
    console.warn("Could not close order in Supabase:", e);
  }

  if (typeof window !== "undefined") {
    try {
      localStorage.removeItem(LOCAL_ORDERS_CACHE_KEY);
    } catch {}
  }
}

export async function fetchConsolidatedOrders(): Promise<ConsolidatedOrder[]> {
  const orders: ConsolidatedOrder[] = [];

  // 1. Fetch from work_orders
  try {
    const { data: woData } = await (supabase as any)
      .from("work_orders")
      .select("*, project:project_master(*), contractor:subcontractor_master(*), supplier:site_daily_suppliers(*), lines:work_order_lines(*)")
      .order("created_at", { ascending: false });

    if (Array.isArray(woData)) {
      woData.forEach(wo => {
        // Exclude Sales Orders — they belong strictly to Sales module, not Purchase Orders
        if (
          wo.wo_type === "Sales Order" ||
          wo.wo_type === "sales_order" ||
          (typeof wo.wo_type === "string" && wo.wo_type.toLowerCase().includes("sales"))
        ) {
          return;
        }

        const partyName = 
          wo.contractor?.company_name || 
          wo.supplier?.company_name || 
          wo.supplier?.name || 
          wo.contractor?.name || 
          wo.invoice_to || 
          "Standard Vendor";

        const lines: OrderItemLine[] = Array.isArray(wo.lines) ? wo.lines.map((l: any, idx: number) => {
          // Resolve original name or description properly without falling back to "Material / Service"
          const rawName = l.work_type_name || l.item_name || l.item || l.product_name || "";
          const rawDesc = l.description || l.specification || "";
          const resolvedName = (rawName && rawName !== "Material / Service" && rawName !== "Material")
            ? rawName
            : (rawDesc && rawDesc !== "Material / Service" && rawDesc !== "Material")
            ? rawDesc
            : (l.item_code && l.item_code !== "ITEM-001")
            ? l.item_code
            : (wo.wo_type ? `${wo.wo_type} Scope` : "Procured Supply Item");

          const resolvedSpec = (rawDesc && rawDesc !== resolvedName && rawDesc !== "Material / Service")
            ? rawDesc
            : (rawName && rawName !== resolvedName)
            ? rawName
            : (l.specification || "");

          let rawQty = l.quantity !== undefined && l.quantity !== null 
            ? l.quantity 
            : (l.estimated_qty !== undefined && l.estimated_qty !== null ? l.estimated_qty : 0);

          // Check if parent WO requirement_details marked this item as open quantity
          let isConfiguredOpen = false;
          try {
            const rd = typeof wo.requirement_details === "string" ? JSON.parse(wo.requirement_details) : wo.requirement_details;
            if (rd && Array.isArray(rd.items)) {
              const matchedRd = rd.items.find((item: any) => item.item === resolvedName || item.item_name === resolvedName);
              if (matchedRd && (matchedRd.has_fixed_qty === false || matchedRd.qty === 0)) {
                isConfiguredOpen = true;
              }
            }
          } catch {}

          if (isConfiguredOpen && rawQty === 1) {
            rawQty = 0;
          }

          const numQty = Number(rawQty) || 0;
          const hasFixed = !isConfiguredOpen && numQty > 0;

          return {
            id: l.id || `line-${Math.random()}`,
            item_code: l.item_code || l.work_type_id || `ITEM-${String(idx + 1).padStart(3, '0')}`,
            item_name: resolvedName,
            work_type_name: l.work_type_name || resolvedName,
            specification: resolvedSpec,
            description: rawDesc || resolvedSpec,
            uom: l.uom || "Nos",
            quantity: numQty,
            ordered_qty: hasFixed ? numQty : undefined,
            has_fixed_qty: hasFixed,
            rate: Number(l.unit_price || l.rate || 0),
            sgst_percent: Number(l.sgst || 0),
            cgst_percent: Number(l.cgst || 0),
            igst_percent: Number(l.igst || 0),
            tax_amount: Number(l.tax_amount || 0),
            total_amount: Number(l.total_amount || l.estimated_value || (numQty * Number(l.unit_price || l.rate || 0))),
          };
        }) : [];

        // If lines from work_order_lines were empty, check wo.requirement_details for item lines
        if (lines.length === 0 && wo.requirement_details) {
          try {
            const rd = typeof wo.requirement_details === "string" ? JSON.parse(wo.requirement_details) : wo.requirement_details;
            if (rd && Array.isArray(rd.items)) {
              rd.items.forEach((rit: any, rIdx: number) => {
                const rName = rit.item || rit.item_name || rit.name || "";
                if (rName) {
                  const rQty = Number(rit.qty || rit.ordered_qty || 0);
                  const rRate = Number(rit.rate || rit.unit_price || 0);
                  lines.push({
                    id: rit.id || `rd-line-${wo.id}-${rIdx}`,
                    item_code: rit.item_code || `ITEM-${String(rIdx + 1).padStart(3, '0')}`,
                    item_name: rName,
                    work_type_name: rName,
                    specification: rit.specification || rit.spec || "",
                    description: rit.description || rit.spec || rName,
                    uom: rit.uom || "Nos",
                    quantity: rQty,
                    ordered_qty: rQty > 0 ? rQty : undefined,
                    has_fixed_qty: rit.has_fixed_qty !== false && rQty > 0,
                    rate: rRate,
                    total_amount: Number(rit.total || rit.amount || (rQty * rRate)),
                  });
                }
              });
            }
          } catch {}
        }

        const subtotal = lines.reduce((acc, l) => acc + ((l.quantity || 0) * l.rate), 0);
        const taxTotal = lines.reduce((acc, l) => acc + (((l.quantity || 0) * l.rate) * ((l.sgst_percent || 0) + (l.cgst_percent || 0) + (l.igst_percent || 0)) / 100), 0);

        const woDate = wo.valid_from || wo.created_at?.slice(0, 10);
        const woVchNo = (wo as any).voucher_no || formatOrderVoucherNo({ order_number: wo.wo_number, order_type: wo.wo_type, order_date: woDate });
        orders.push({
          id: wo.id,
          order_number: wo.wo_number || `WO-${wo.id.slice(0, 6)}`,
          voucher_no: woVchNo,
          order_type: (wo.wo_type as OrderType) || "Purchase Order",
          order_date: wo.valid_from || wo.created_at?.slice(0, 10) || new Date().toISOString().slice(0, 10),
          party_id: wo.contractor_id || wo.supplier_id,
          party_name: partyName,
          party_gst: wo.contractor?.gst || wo.supplier?.gst_no || wo.supplier?.gst_details || wo.supplier?.gst || "",
          party_phone: wo.contractor?.mobile || wo.supplier?.mobile || wo.supplier?.phone || "",
          party_address: wo.contractor?.address || wo.supplier?.address || "",
          party_pan: wo.contractor?.pan || wo.supplier?.pan_no || "",
          vendor_pan: wo.contractor?.pan || wo.supplier?.pan_no || "",
          payment_terms: wo.supplier?.payment_terms || wo.payment_terms || "100% Advance",
          project_id: wo.project_id,
          project_name: wo.project?.project_name || "Factory General",
          ref_no: wo.ref_no || wo.work_order_no,
          items: lines,
          subtotal,
          tax_total: taxTotal,
          grand_total: subtotal + taxTotal,
          status: wo.status || "Active",
          remarks: wo.remarks || "",
          created_at: wo.created_at || new Date().toISOString(),
        });
      });
    }
  } catch (e) {
    console.warn("Could not query work_orders for consolidation:", e);
  }

  // 2. Fetch from purchase_orders
  try {
    const { data: poData } = await (supabase as any)
      .from("purchase_orders")
      .select("*, vendor:subcontractor_master(*), lines:purchase_order_lines(*)")
      .order("created_at", { ascending: false });

    if (Array.isArray(poData)) {
      poData.forEach(po => {
        // avoid duplicating if order_number matches
        if (orders.some(o => o.order_number === po.po_number)) return;

        const lines: OrderItemLine[] = Array.isArray(po.lines) ? po.lines.map((l: any) => {
          const rawName = l.specification || l.item_name || l.item_code || "";
          const finalName = (rawName && rawName !== "Material / Service" && rawName !== "Material") 
            ? rawName 
            : (l.item_code || "Material Supply");
          const numQty = Number(l.ordered_quantity || 0);
          return {
            id: l.id,
            item_code: l.item_code,
            item_name: finalName,
            specification: l.specification || "",
            description: l.specification || "",
            work_type_name: finalName,
            uom: l.uom || "MT",
            quantity: numQty,
            ordered_qty: numQty > 0 ? numQty : undefined,
            has_fixed_qty: numQty > 0,
            rate: Number(l.rate || 0),
            sgst_percent: 9,
            cgst_percent: 9,
            igst_percent: 0,
            total_amount: numQty * Number(l.rate || 0),
          };
        }) : [];

        const subtotal = lines.reduce((acc, l) => acc + ((l.quantity || 0) * l.rate), 0);
        const taxTotal = subtotal * 0.18;

        const poDate = po.created_at?.slice(0, 10);
        const poVchNo = (po as any).voucher_no || formatOrderVoucherNo({ order_number: po.po_number, order_type: "Purchase Order", order_date: poDate });
        orders.push({
          id: po.id,
          order_number: po.po_number,
          voucher_no: poVchNo,
          order_type: "Purchase Order",
          order_date: po.created_at?.slice(0, 10) || new Date().toISOString().slice(0, 10),
          party_id: po.vendor_id,
          party_name: po.vendor?.company_name || po.vendor?.name || "Subcontractor Vendor",
          party_gst: po.vendor?.gst || "",
          party_phone: po.vendor?.mobile || "",
          party_address: po.vendor?.address || "",
          project_id: "",
          project_name: "Precast Yard",
          items: lines,
          subtotal,
          tax_total: taxTotal,
          grand_total: subtotal + taxTotal,
          status: po.status || "Approved",
          created_at: po.created_at || new Date().toISOString(),
        });
      });
    }
  } catch (e) {
    console.warn("Could not query purchase_orders for consolidation:", e);
  }

  // Fallback demo sample orders if completely empty
  if (orders.length === 0) {
    orders.push({
      id: "demo-po-101",
      order_number: "PO-2026-101",
      order_type: "Purchase Order",
      order_date: "2026-10-01",
      party_name: "UltraTech Cement Ltd",
      party_gst: "33AAACU1234A1Z5",
      party_address: "Industrial Area, Guindy, Chennai",
      project_name: "Tada High-Rise Project",
      items: [
        { id: "item-1", item_code: "RM-CEMENT-OPC53", item_name: "OPC 53 Grade Cement", uom: "MT", quantity: 100, has_fixed_qty: true, rate: 6400, sgst_percent: 9, cgst_percent: 9, igst_percent: 0 },
        { id: "item-2", item_code: "RM-STEEL-FE500", item_name: "TMT Rebar Fe500 16mm", uom: "MT", quantity: 100, has_fixed_qty: true, rate: 58000, sgst_percent: 9, cgst_percent: 9, igst_percent: 0 },
      ],
      subtotal: 6440000,
      tax_total: 1159200,
      grand_total: 7599200,
      status: "Approved",
      created_at: "2026-10-01T10:00:00.000Z"
    });
    orders.push({
      id: "demo-po-open-102",
      order_number: "PO-OPEN-102",
      order_type: "Purchase Order",
      order_date: "2026-10-08",
      party_name: "Ganga Aggregates & Sand",
      party_gst: "33GANGAS1234A1Z1",
      party_address: "Bargur Quarry Basin",
      project_name: "Precast Factory Yard",
      items: [
        { id: "item-open-1", item_code: "RM-AGG-20MM", item_name: "20mm Blue Metal Aggregates", uom: "MT", quantity: 0, has_fixed_qty: false, rate: 850, sgst_percent: 2.5, cgst_percent: 2.5, igst_percent: 0 },
        { id: "item-open-2", item_code: "RM-M-SAND", item_name: "Manufactured Sand (M-Sand)", uom: "MT", quantity: 0, has_fixed_qty: false, rate: 950, sgst_percent: 2.5, cgst_percent: 2.5, igst_percent: 0 },
      ],
      subtotal: 0,
      tax_total: 0,
      grand_total: 0,
      status: "Active",
      created_at: "2026-10-08T11:00:00.000Z"
    });
  }

  // Purely database-driven: ensure any stale legacy localStorage cache is cleared
  if (typeof window !== "undefined") {
    try {
      localStorage.removeItem(LOCAL_ORDERS_CACHE_KEY);
    } catch {}
  }

  const mergedOrders = orders
    .filter(o => {
      const typeStr = String(o.order_type || "").toLowerCase();
      return !typeStr.includes("sales");
    })
    .sort((a, b) => new Date(b.order_date).getTime() - new Date(a.order_date).getTime());

  // Cross-reference all GRNs to calculate cumulative received quantity and dynamic PO line quantity
  try {
    const allGrns = await fetchGrns();

    const isPoMatch = (grn: GoodsReceivedNote, orderId?: string, orderNum?: string) => {
      const oId = String(orderId || "").trim().toLowerCase();
      const oNum = String(orderNum || "").trim().toLowerCase();
      const oDigits = oNum.replace(/\D/g, "");

      const gId = String(grn.po_id || "").trim().toLowerCase();
      const gNum = String(grn.po_number || "").trim().toLowerCase();
      const gDigits = gNum.replace(/\D/g, "");

      if (oId && (gId === oId || gNum === oId)) return true;
      if (oNum && (gNum === oNum || gId === oNum)) return true;
      if (oDigits && (gDigits === oDigits || gId.replace(/\D/g, "") === oDigits)) return true;
      return false;
    };

    mergedOrders.forEach(order => {
      const orderGrns = allGrns.filter(g => 
        isPoMatch(g, order.id, order.order_number) && 
        g.status !== "Rejected"
      );

      const isPoOrder = String(order.order_type || "").toLowerCase().includes("purchase") || 
                        String(order.id || "").toLowerCase().includes("po") || 
                        String(order.order_number || "").toLowerCase().includes("po");

      let reqDetails: any = null;
      try {
        if (typeof (order as any).requirement_details === "string") {
          reqDetails = JSON.parse((order as any).requirement_details);
        } else if (typeof (order as any).requirement_details === "object") {
          reqDetails = (order as any).requirement_details;
        }
      } catch {}

      if (Array.isArray(order.items)) {
        order.items.forEach(line => {
          const lCode = String(line.item_code || "").trim().toLowerCase();
          const lName = String(line.item_name || line.work_type_name || line.specification || line.description || "").trim().toLowerCase();

          // Safely preserve original ordered quantity
          let origOrdered = line.ordered_qty;
          if (!origOrdered && reqDetails && Array.isArray(reqDetails.items)) {
            const rdMatch = reqDetails.items.find((ri: any) => 
              (ri.item && ri.item.trim().toLowerCase() === lName) ||
              (ri.item_name && ri.item_name.trim().toLowerCase() === lName)
            );
            if (rdMatch) {
              if (rdMatch.ordered_qty !== undefined && Number(rdMatch.ordered_qty) > 0) {
                origOrdered = Number(rdMatch.ordered_qty);
              } else if (Number(rdMatch.qty) > 0 && rdMatch.has_fixed_qty !== false) {
                origOrdered = Number(rdMatch.qty);
              }
            }
          }
          if (!origOrdered && (line as any).estimated_qty !== undefined && Number((line as any).estimated_qty) > 0) {
            origOrdered = Number((line as any).estimated_qty);
          }
          if (!origOrdered && line.has_fixed_qty && Number(line.quantity || 0) > 0) {
            origOrdered = Number(line.quantity);
          }

          const itemReceipts = orderGrns.reduce((sum, grn) => {
            const grnItems = Array.isArray(grn.items) ? grn.items : [];
            let match = grnItems.find(gi => matchGrnItemToOrderItem(gi, line));

            // If order has single line and grn has single line, any item received belongs to it
            if (!match && order.items.length === 1 && grnItems.length > 0) {
              match = grnItems[0];
            }

            const q = match 
              ? Number(match.accepted_qty !== undefined ? match.accepted_qty : (match.received_qty ?? 0))
              : (order.items.length === 1 ? Number(grn.total_accepted_qty || grn.total_received_qty || 0) : 0);

            return sum + (Number.isNaN(q) ? 0 : q);
          }, 0);

          line.received_qty = itemReceipts;

          // Determine if this line is an Open PO item (Case 1) or Predefined Quantity PO (Case 2)
          const isOpenPoItem = line.has_fixed_qty === false || 
                               !origOrdered || 
                               Number(origOrdered) <= 0 ||
                               (!line.has_fixed_qty && (line.quantity === 0 || (isPoOrder && line.quantity === 1 && !line.ordered_qty)));

          if (isOpenPoItem) {
            // Case 1: Open PO (without quantity)
            // Users can enter received quantity without an ordered-quantity limit.
            // For open PO, quantity shows what has been received so far across GRNs (0 if no GRNs).
            line.has_fixed_qty = false;
            line.ordered_qty = undefined;
            line.quantity = itemReceipts;
            line.remaining_qty = undefined; // unlimited
            line.amount = Math.round(itemReceipts * Number(line.rate || 0) * 100) / 100;
            line.total_amount = line.amount;
          } else {
            // Case 2: Predefined Quantity PO (with quantity, e.g. 50 or 100)
            const baseOrdered = Number(origOrdered);
            line.ordered_qty = baseOrdered;
            line.has_fixed_qty = true;
            // Remaining quantity automatically updates whenever GRNs are added, modified, or deleted
            // If all GRNs are deleted, itemReceipts = 0, so remaining = baseOrdered (restoring full PO quantity!)
            const remaining = Math.max(0, baseOrdered - itemReceipts);
            line.remaining_qty = remaining;
            line.quantity = baseOrdered;
            line.amount = Math.round(baseOrdered * Number(line.rate || 0) * 100) / 100;
            line.total_amount = line.amount;
          }
        });

        // Recalculate order subtotal, tax, and grand total based on current dynamic quantities
        const newSubtotal = order.items.reduce((s, it) => s + (Number(it.quantity || 0) * Number(it.rate || 0)), 0);
        const newTax = order.items.reduce((s, it) => {
          const lAmt = Number(it.quantity || 0) * Number(it.rate || 0);
          const taxPct = Number(it.sgst_percent || 0) + Number(it.cgst_percent || 0) + Number(it.igst_percent || 0);
          return s + (lAmt * (taxPct / 100));
        }, 0);
        order.subtotal = Math.round(newSubtotal * 100) / 100;
        order.tax_total = Math.round(newTax * 100) / 100;
        order.grand_total = Math.round((newSubtotal + newTax) * 100) / 100;
      }
    });
  } catch (err) {
    console.warn("Could not compute GRN receipts across orders:", err);
  }

  return mergedOrders;
}

export async function saveConsolidatedOrder(order: ConsolidatedOrder): Promise<ConsolidatedOrder> {
  const cleanOrder = { ...order, updated_at: new Date().toISOString() };

  // 1. Try synchronizing line item updates back to Supabase database
  try {
    if (cleanOrder.id && Array.isArray(cleanOrder.items)) {
      for (const it of cleanOrder.items) {
        const updatedName = it.item_name || it.work_type_name || it.description || it.specification;
        if (it.id && !it.id.startsWith("line-") && !it.id.startsWith("item_")) {
          const isFixed = it.has_fixed_qty !== false && (it.ordered_qty !== undefined ? Number(it.ordered_qty) > 0 : Number(it.quantity || 0) > 0);
          const lineEstimatedQty = isFixed ? Number(it.ordered_qty || it.quantity || 0) : 0;
          // Attempt update on work_order_lines
          await (supabase as any)
            .from("work_order_lines")
            .update({
              work_type_name: updatedName,
              description: it.specification || it.description || updatedName,
              rate: Number(it.rate || 0),
              estimated_qty: lineEstimatedQty,
              estimated_value: lineEstimatedQty * Number(it.rate || 0),
              uom: it.uom || "Nos"
            })
            .eq("id", it.id);

          // Attempt update on purchase_order_lines
          await (supabase as any)
            .from("purchase_order_lines")
            .update({
              specification: updatedName,
              rate: Number(it.rate || 0),
              ordered_quantity: lineEstimatedQty,
              uom: it.uom || "Nos"
            })
            .eq("id", it.id);
        }
      }
    }
  } catch (e) {
    console.warn("Could not sync line updates to Supabase:", e);
  }

  if (typeof window !== "undefined") {
    try {
      localStorage.removeItem(LOCAL_ORDERS_CACHE_KEY);
    } catch {}
  }
  return cleanOrder;
}

// -----------------------------------------------------------------------
// GRN Operations (With Weighbridge Support)
// -----------------------------------------------------------------------

export async function fetchGrns(): Promise<GoodsReceivedNote[]> {
  let dbGrns: GoodsReceivedNote[] = [];
  let dbSuccess = false;
  try {
    // Direct select on goods_receipt_notes (avoids PGRST200 on unlinked vendor foreign keys)
    const { data, error } = await (supabase as any)
      .from("goods_receipt_notes")
      .select("*")
      .order("created_at", { ascending: false });

    if (!error && Array.isArray(data)) {
      dbSuccess = true;
      dbGrns = data.map((g: any) => ({
        id: g.id,
        grn_number: g.grn_number,
        receipt_date: g.created_at?.slice(0, 10) || new Date().toISOString().slice(0, 10),
        po_id: g.po_id,
        po_number: g.po_number || "PO-REF",
        vendor_id: g.vendor_id,
        vendor_name: g.vendor_name || g.vendor?.company_name || g.vendor?.name || g.contractor?.company_name || g.contractor?.name || "Vendor",
        vendor_address: g.vendor_address || g.vendor?.address || g.contractor?.address || "",
        vendor_gst: g.vendor_gst || g.vendor?.gst_no || g.vendor?.gst_details || g.contractor?.gst || "",
        vendor_pan: g.vendor_pan || g.vendor?.pan_no || g.contractor?.pan || "",
        payment_terms: g.payment_terms || g.vendor?.payment_terms || "100% Advance",
        delivery_challan_no: g.delivery_challan_no || g.test_certificate_ref || "",
        delivery_challan_date: g.delivery_challan_date || "",
        vehicle_no: g.vehicle_no || "",
        transporter_name: g.transporter_name || "",

        // Weighbridge mapping
        truck_weight: Number(g.truck_weight || g.tare_weight || 0),
        overall_weight: Number(g.overall_weight || g.gross_weight || 0),
        item_weight: Number(g.item_weight || g.net_weight_received || (Number(g.overall_weight || g.gross_weight || 0) - Number(g.truck_weight || g.tare_weight || 0))),
        weighbridge_slip_no: g.weighbridge_slip_no || "",
        has_weighbridge: Boolean(g.has_weighbridge || (Number(g.overall_weight || g.gross_weight || 0) > 0)),

        qc_test_result: g.quality_test_result || "Pass",
        qc_inspector: g.qc_approved_by || "QC Engineer",
        storage_location: g.storage_location || "Silo / Yard",
        items: Array.isArray(g.items) && g.items.length > 0 ? g.items.map((it: any) => ({
          ...it,
          item_name: (it.item_name && it.item_name !== "Material" && it.item_name !== "Material / Service")
            ? it.item_name
            : (it.work_type_name && it.work_type_name !== "Material / Service")
            ? it.work_type_name
            : (it.specification && it.specification !== "Material / Service")
            ? it.specification
            : (it.description && it.description !== "Material / Service")
            ? it.description
            : (it.item_code && it.item_code !== "ITEM")
            ? it.item_code
            : "Material Supply",
          work_type_name: it.work_type_name || it.item_name,
          specification: it.specification || it.description || "",
          description: it.description || it.specification || "",
        })) : [{
          id: `item-${g.id}`,
          item_code: g.item_code || "ITEM",
          item_name: (g.item_code && g.item_code !== "ITEM" && g.item_code !== "MATERIAL") ? g.item_code : "Material Supply Item",
          uom: "MT",
          ordered_qty: 100,
          previously_received_qty: 0,
          received_qty: Number(g.accepted_quantity || 0) + Number(g.rejected_quantity || 0),
          rejected_qty: Number(g.rejected_quantity || 0),
          accepted_qty: Number(g.accepted_quantity || 0),
          storage_location: g.storage_location || "Yard",
          batch_lot_no: g.batch_lot_number
        }],
        total_received_qty: Number(g.accepted_quantity || 0) + Number(g.rejected_quantity || 0),
        total_accepted_qty: Number(g.accepted_quantity || 0),
        total_rejected_qty: Number(g.rejected_quantity || 0),
        remarks: g.remarks || "",
        status: g.status || "Accepted",
        created_at: g.created_at || new Date().toISOString()
      }));
    }
  } catch (e) {
    console.warn("fetchGrns error:", e);
  }

  if (typeof window !== "undefined") {
    try {
      localStorage.removeItem(LOCAL_GRN_CACHE_KEY);
    } catch {}
  }

  return dbGrns.sort((a, b) => new Date(b.receipt_date).getTime() - new Date(a.receipt_date).getTime());
}

export async function syncGrnToSupabase(cleanGrn: GoodsReceivedNote): Promise<void> {
  const isUuid = (str?: string) => Boolean(str && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str));

  const dbPayload: any = {
    grn_number: cleanGrn.grn_number,
    po_number: cleanGrn.po_number,
    vendor_name: cleanGrn.vendor_name,
    item_code: cleanGrn.items?.[0]?.item_code || "MATERIAL",
    accepted_quantity: cleanGrn.total_accepted_qty,
    rejected_quantity: cleanGrn.total_rejected_qty,
    gross_weight: cleanGrn.overall_weight || 0,
    tare_weight: cleanGrn.truck_weight || 0,
    truck_weight: cleanGrn.truck_weight || 0,
    overall_weight: cleanGrn.overall_weight || 0,
    item_weight: cleanGrn.item_weight || ((cleanGrn.overall_weight || 0) - (cleanGrn.truck_weight || 0)),
    delivery_challan_no: cleanGrn.delivery_challan_no || "",
    vehicle_no: cleanGrn.vehicle_no || "",
    transporter_name: cleanGrn.transporter_name || "",
    items: cleanGrn.items || [],
    batch_lot_number: cleanGrn.items?.[0]?.batch_lot_no || `LOT-${Date.now().toString().slice(-6)}`,
    storage_location: cleanGrn.storage_location || "Yard",
    quality_test_result: cleanGrn.qc_test_result || "Pass",
    status: cleanGrn.status || "Accepted",
  };
  if (isUuid(cleanGrn.id)) {
    dbPayload.id = cleanGrn.id;
  }
  if (isUuid(cleanGrn.po_id)) {
    dbPayload.po_id = cleanGrn.po_id;
  }
  if (isUuid(cleanGrn.vendor_id)) {
    dbPayload.vendor_id = cleanGrn.vendor_id;
  }

  const { error } = await (supabase as any).from("goods_receipt_notes").upsert(dbPayload, { onConflict: "grn_number" });
  if (error) {
    console.warn("syncGrnToSupabase upsert warning:", error);
  }
}

export async function saveGrn(grn: GoodsReceivedNote): Promise<GoodsReceivedNote> {
  const cleanGrn = { ...grn, updated_at: new Date().toISOString() };

  // -----------------------------------------------------------------
  // PO QUANTITY VALIDATION (Predefined Quantity POs only):
  // 1. Quantity Limit Validation: received_qty cannot exceed ordered_qty
  // 2. Multiple GRN Validation: received_qty cannot exceed remaining unreceived qty
  // (Applies only to POs with predefined quantities. Open POs have no limit.)
  // -----------------------------------------------------------------
  if (cleanGrn.status !== "Rejected" && (cleanGrn.po_id || cleanGrn.po_number)) {
    try {
      let parentOrder: any = null;
      let q = (supabase as any).from("work_orders").select("*, lines:work_order_lines(*)");
      if (cleanGrn.po_id && cleanGrn.po_number) {
        q = q.or(`id.eq.${cleanGrn.po_id},wo_number.eq.${cleanGrn.po_number}`);
      } else if (cleanGrn.po_id) {
        q = q.eq("id", cleanGrn.po_id);
      } else {
        q = q.eq("wo_number", cleanGrn.po_number);
      }
      const { data } = await q.maybeSingle();
      if (data) parentOrder = data;

      if (parentOrder) {
        // Check existing accepted GRNs for this PO from DB to validate remaining balance
        let existingGrns: GoodsReceivedNote[] = await fetchGrns();
        existingGrns = existingGrns.filter(g => 
          (g.po_id === cleanGrn.po_id || (cleanGrn.po_number && g.po_number === cleanGrn.po_number)) &&
          g.id !== cleanGrn.id && 
          g.grn_number !== cleanGrn.grn_number &&
          g.status === "Accepted"
        );

        let reqDetails: any = null;
        try {
          if (typeof parentOrder.requirement_details === "string") {
            reqDetails = JSON.parse(parentOrder.requirement_details);
          } else if (typeof parentOrder.requirement_details === "object") {
            reqDetails = parentOrder.requirement_details;
          }
        } catch {}

        for (const it of cleanGrn.items) {
          const lKey = (it.item_name || it.item_code || "").trim().toLowerCase();
          let parentItem: any = null;
          if (Array.isArray(parentOrder.items)) {
            parentItem = parentOrder.items.find((pi: any) => (pi.item_name || pi.item_code || "").trim().toLowerCase() === lKey);
          }
          if (!parentItem && reqDetails && Array.isArray(reqDetails.items)) {
            parentItem = reqDetails.items.find((ri: any) => (ri.item || ri.item_name || "").trim().toLowerCase() === lKey);
          }
          if (!parentItem && Array.isArray(parentOrder.lines)) {
            parentItem = parentOrder.lines.find((pl: any) => (pl.work_type_name || pl.description || "").trim().toLowerCase() === lKey);
          }

          // Fallback if single line
          if (!parentItem && Array.isArray(parentOrder.items) && parentOrder.items.length === 1) {
            parentItem = parentOrder.items[0];
          } else if (!parentItem && reqDetails && Array.isArray(reqDetails.items) && reqDetails.items.length === 1) {
            parentItem = reqDetails.items[0];
          } else if (!parentItem && Array.isArray(parentOrder.lines) && parentOrder.lines.length === 1) {
            parentItem = parentOrder.lines[0];
          }

          // Validation Scope: only applies to POs with predefined quantities
          const isOpen = parentItem
            ? (parentItem.has_fixed_qty === false || (!parentItem.ordered_qty && (parentItem.quantity === 0 || parentItem.qty === 0 || parentItem.estimated_qty === 0)))
            : false;

          if (!isOpen && parentItem) {
            const origOrdered = Number(parentItem.ordered_qty !== undefined ? parentItem.ordered_qty : (parentItem.quantity || parentItem.qty || parentItem.estimated_qty || 0));
            if (origOrdered > 0) {
              const prevAccepted = existingGrns.reduce((sum, g) => {
                const gItems = Array.isArray(g.items) ? g.items : [];
                let match = gItems.find((gi: any) => matchGrnItemToOrderItem(gi, it));
                if (!match && gItems.length === 1 && (!parentOrder || parentOrder.items.length === 1)) {
                  match = gItems[0];
                }
                return sum + Number(match?.accepted_qty !== undefined ? match.accepted_qty : (match?.received_qty ?? 0));
              }, 0);

              const rec = Number(it.received_qty ?? it.accepted_qty ?? 0);
              const maxRemaining = Math.max(0, origOrdered - prevAccepted);

              if (rec > origOrdered) {
                throw new Error(`Quantity Limit Error: Item "${it.item_name || it.item_code}" received quantity (${rec}) exceeds ordered quantity (${origOrdered}).`);
              }
              if (rec > maxRemaining) {
                throw new Error(`Multiple GRN Error: Item "${it.item_name || it.item_code}" received quantity (${rec}) exceeds remaining PO quantity (${maxRemaining}). (Ordered: ${origOrdered}, Already Received: ${prevAccepted}).`);
              }
            }
          }
        }
      }
    } catch (valErr: any) {
      if (valErr.message?.includes("Quantity Limit Error") || valErr.message?.includes("Multiple GRN Error")) {
        throw valErr;
      }
      console.warn("Validation guard warning in saveGrn:", valErr);
    }
  }

  // Try DB
  try {
    await syncGrnToSupabase(cleanGrn);
  } catch (e) {
    console.warn("saveGrn DB catch:", e);
  }

  // Purge any residual local storage
  if (typeof window !== "undefined") {
    try {
      localStorage.removeItem(LOCAL_GRN_CACHE_KEY);
    } catch {}
  }

  // -----------------------------------------------------------------
  // AUTOMATIC PO QUANTITY UPDATE:
  // Reflect received GRN quantities directly into the Parent Purchase Order
  // Non-blocking background call ensures saveGrn UI returns in <200ms
  // -----------------------------------------------------------------
  if (cleanGrn.po_id || cleanGrn.po_number) {
    syncParentOrderFromRemainingGrns(cleanGrn.po_id, cleanGrn.po_number).catch(err => {
      console.warn("Background parent order sync error:", err);
    });
  }

  // -----------------------------------------------------------------
  // AUTOMATIC INVENTORY STOCK SYNC:
  // Adds accepted GRN quantities (or delta on edit / reversal on reject)
  // directly into inventory_raw_materials & inventory_transactions
  // -----------------------------------------------------------------
  try {
    await syncGrnToInventory(cleanGrn);
  } catch (invErr) {
    console.warn("Inventory GRN stock sync warning:", invErr);
  }

  return cleanGrn;
}

export async function syncParentOrderFromRemainingGrns(
  poId?: string,
  poNumber?: string,
  excludeGrnIdOrNumber?: string,
  excludeGrnNumber?: string
): Promise<void> {
  if (!poId && !poNumber) return;

  try {
    // 1. Fetch all accepted GRNs for this parent PO to calculate true cumulative received qty
    let allPoGrns: any[] = [];
    try {
      let q = (supabase as any).from("goods_receipt_notes").select("*");
      if (poId && poNumber) {
        q = q.or(`po_id.eq.${poId},po_number.eq.${poNumber}`);
      } else if (poId) {
        q = q.eq("po_id", poId);
      } else if (poNumber) {
        q = q.eq("po_number", poNumber);
      }
      const { data } = await q;
      if (Array.isArray(data)) allPoGrns = data;
    } catch {}

    // Exclude target deleted GRN if specified (by id or grn_number)
    allPoGrns = allPoGrns.filter(g => {
      if (excludeGrnIdOrNumber && (g.id === excludeGrnIdOrNumber || g.grn_number === excludeGrnIdOrNumber)) return false;
      if (excludeGrnNumber && (g.grn_number === excludeGrnNumber || g.id === excludeGrnNumber)) return false;
      return true;
    });

    // 2. Sum cumulative accepted quantities by item key
    const cumulativeQtyMap = new Map<string, number>();
    allPoGrns.forEach(g => {
      if (g.status === "Rejected") return;
      const items = Array.isArray(g.items) ? g.items : [];
      items.forEach((it: any) => {
        const key = (it.item_name || it.item_code || "").trim().toLowerCase();
        const prev = cumulativeQtyMap.get(key) || 0;
        const q = Number(it.accepted_qty !== undefined ? it.accepted_qty : (it.received_qty ?? 0));
        cumulativeQtyMap.set(key, prev + q);
      });
    });

    // 3. Find matching work_orders record
    const isUuid = (str?: string) => Boolean(str && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str));
    let woQuery = (supabase as any).from("work_orders").select("*, lines:work_order_lines(*)");
    if (isUuid(poId) && poNumber) {
      woQuery = woQuery.or(`id.eq.${poId},wo_number.eq.${poNumber}`);
    } else if (isUuid(poId)) {
      woQuery = woQuery.eq("id", poId);
    } else if (poNumber) {
      woQuery = woQuery.eq("wo_number", poNumber);
    } else if (poId) {
      woQuery = woQuery.eq("wo_number", poId);
    }
    const { data: parentWo } = await woQuery.maybeSingle();

    if (parentWo && Array.isArray(parentWo.lines) && parentWo.lines.length > 0) {
      let updatedTotalValue = 0;

      // Extract requirement_details JSON
      let reqDetails: any = null;
      try {
        if (typeof parentWo.requirement_details === "string") {
          reqDetails = JSON.parse(parentWo.requirement_details);
        } else if (typeof parentWo.requirement_details === "object") {
          reqDetails = parentWo.requirement_details;
        }
      } catch {}

      for (let i = 0; i < parentWo.lines.length; i++) {
        const line = parentWo.lines[i];
        const lineName = (line.work_type_name || line.description || "").trim().toLowerCase();

        // Match item in cumulativeQtyMap
        let cumQty: number | undefined = cumulativeQtyMap.get(lineName);
        if (cumQty === undefined) {
          for (const [k, v] of cumulativeQtyMap.entries()) {
            if (lineName.includes(k) || k.includes(lineName)) {
              cumQty = v;
              break;
            }
          }
        }
        // Fallback if PO has a single line
        if (cumQty === undefined && parentWo.lines.length === 1 && cumulativeQtyMap.size > 0) {
          cumQty = Array.from(cumulativeQtyMap.values())[0];
        }

        const totalReceived = cumQty !== undefined ? cumQty : 0;
        const rate = Number(line.rate || 0);

        // Determine if Case 1 Open PO or Case 2 Predefined Quantity PO
        let isLineOpen = false;
        let origOrderedQty: number | undefined;

        if (reqDetails && Array.isArray(reqDetails.items)) {
          const matchRd = reqDetails.items.find((it: any) => 
            (it.item && it.item.trim().toLowerCase() === lineName) ||
            (it.item_name && it.item_name.trim().toLowerCase() === lineName)
          );
          if (matchRd) {
            if (matchRd.has_fixed_qty === false || (matchRd.qty === 0 && !matchRd.ordered_qty)) {
              isLineOpen = true;
            }
            if (matchRd.ordered_qty !== undefined && Number(matchRd.ordered_qty) > 0) {
              origOrderedQty = Number(matchRd.ordered_qty);
            } else if (matchRd.qty > 0 && matchRd.has_fixed_qty !== false) {
              origOrderedQty = Number(matchRd.qty);
              matchRd.ordered_qty = origOrderedQty; // persist original ordered quantity
            }
          }
        }


        const rawLineQty = Number(line.estimated_qty || line.qty || 0);
        if (!origOrderedQty && !isLineOpen && rawLineQty > 0) {
          origOrderedQty = rawLineQty;
        }

        // For Open PO: quantity shows what has been received
        // For Predefined Quantity PO: remaining quantity automatically updates
        let remainingQty = 0;
        if (!isLineOpen && origOrderedQty !== undefined && origOrderedQty > 0) {
          remainingQty = Math.max(0, origOrderedQty - totalReceived);
        }

        const lineVal = Math.round((isLineOpen ? totalReceived : (origOrderedQty || 0)) * rate * 100) / 100;
        updatedTotalValue += lineVal;
      }

      // Update work_order_lines in parallel via Promise.all
      const woLinePromises = parentWo.lines.map((line: any) => {
        const lineName = (line.work_type_name || line.description || "").trim().toLowerCase();
        let cumQty: number | undefined = cumulativeQtyMap.get(lineName);
        if (cumQty === undefined) {
          for (const [k, v] of cumulativeQtyMap.entries()) {
            if (lineName.includes(k) || k.includes(lineName)) {
              cumQty = v;
              break;
            }
          }
        }
        if (cumQty === undefined && parentWo.lines.length === 1 && cumulativeQtyMap.size > 0) {
          cumQty = Array.from(cumulativeQtyMap.values())[0];
        }
        const totalReceived = cumQty !== undefined ? cumQty : 0;
        const rate = Number(line.rate || 0);

        let isLineOpen = false;
        let origOrderedQty: number | undefined;

        if (reqDetails && Array.isArray(reqDetails.items)) {
          const matchRd = reqDetails.items.find((it: any) => 
            (it.item && it.item.trim().toLowerCase() === lineName) ||
            (it.item_name && it.item_name.trim().toLowerCase() === lineName)
          );
          if (matchRd) {
            if (matchRd.has_fixed_qty === false || (matchRd.qty === 0 && !matchRd.ordered_qty)) {
              isLineOpen = true;
            }
            if (matchRd.ordered_qty !== undefined && Number(matchRd.ordered_qty) > 0) {
              origOrderedQty = Number(matchRd.ordered_qty);
            } else if (matchRd.qty > 0 && matchRd.has_fixed_qty !== false) {
              origOrderedQty = Number(matchRd.qty);
            }
          }
        }

        const rawLineQty = Number(line.estimated_qty || line.qty || 0);
        if (!origOrderedQty && !isLineOpen && rawLineQty > 0) {
          origOrderedQty = rawLineQty;
        }

        let remainingQty = 0;
        if (!isLineOpen && origOrderedQty !== undefined && origOrderedQty > 0) {
          remainingQty = Math.max(0, origOrderedQty - totalReceived);
        }

        return (supabase as any)
          .from("work_order_lines")
          .update({
            estimated_qty: isLineOpen ? 0 : (origOrderedQty || 0),
            remaining_qty: isLineOpen ? null : remainingQty,
            estimated_value: Math.round((isLineOpen ? totalReceived : (origOrderedQty || 0)) * rate * 100) / 100,
          })
          .eq("id", line.id);
      });

      await Promise.all(woLinePromises);

      if (reqDetails && Array.isArray(reqDetails.items)) {
        reqDetails.items = reqDetails.items.map((it: any) => {
          const itName = (it.item || it.item_name || "").trim().toLowerCase();
          let cumQty = cumulativeQtyMap.get(itName);
          if (cumQty === undefined && reqDetails.items.length === 1 && cumulativeQtyMap.size > 0) {
            cumQty = Array.from(cumulativeQtyMap.values())[0];
          }
          const totalReceived = cumQty !== undefined ? cumQty : 0;
          const r = Number(it.rate || 0);
          const orig = it.ordered_qty !== undefined ? Number(it.ordered_qty) : (it.qty > 0 && it.has_fixed_qty !== false ? Number(it.qty) : undefined);
          const isOpen = it.has_fixed_qty === false || !orig;
          const remaining = isOpen ? undefined : Math.max(0, (orig || 0) - totalReceived);

          return {
            ...it,
            ordered_qty: orig,
            qty: isOpen ? totalReceived : (orig || 0),
            received_qty: totalReceived,
            remaining_qty: remaining,
            total: Math.round((isOpen ? totalReceived : (orig || 0)) * r * 100) / 100,
            has_fixed_qty: !isOpen,
          };
        });
      }

      // Update work_orders header in Supabase
      await (supabase as any)
        .from("work_orders")
        .update({
          total_estimated_value: updatedTotalValue,
        })
        .eq("id", parentWo.id);
    }

    // 4. Also update legacy purchase_orders and purchase_order_lines if present
    try {
      const isPoUuid = isUuid(poId);
      let poTblQuery = (supabase as any).from("purchase_orders").select("id, lines:purchase_order_lines(*)");
      if (isPoUuid && poNumber) {
        poTblQuery = poTblQuery.or(`id.eq.${poId},po_number.eq.${poNumber}`);
      } else if (isPoUuid) {
        poTblQuery = poTblQuery.eq("id", poId);
      } else if (poNumber) {
        poTblQuery = poTblQuery.eq("po_number", poNumber);
      } else if (poId) {
        poTblQuery = poTblQuery.eq("po_number", poId);
      }
      const { data: poTbl, error: poTblErr } = await poTblQuery.maybeSingle();
      if (poTblErr) throw poTblErr;

      if (poTbl && Array.isArray(poTbl.lines)) {
        const poLinePromises = poTbl.lines.map((pl: any) => {
          const plName = (pl.specification || pl.item_code || "").trim().toLowerCase();
          let cumQty = cumulativeQtyMap.get(plName);
          if (cumQty === undefined && poTbl.lines.length === 1 && cumulativeQtyMap.size > 0) {
            cumQty = Array.from(cumulativeQtyMap.values())[0];
          }
          const totalReceived = cumQty !== undefined ? cumQty : 0;

          return (supabase as any)
            .from("purchase_order_lines")
            .update({
              received_quantity: totalReceived,
            })
            .eq("id", pl.id);
        });

        const lineResults: any[] = await Promise.all(poLinePromises);
        const failedLine = lineResults.find((r) => r?.error);
        if (failedLine) throw failedLine.error;
        // purchase_orders.total_amount is not written yet: which amount it should hold is still to
        // be decided (docs/section-c-pending-amounts.md, P1). No screen reads it.
      }
    } catch (poErr: any) {
      console.error("Could not update purchase_orders table:", poErr);
      toast.error(`The received quantity was not updated on the purchase order: ${poErr?.message || "database error"}`);
    }


  } catch (syncErr) {
    console.warn("Error during automatic PO quantity sync:", syncErr);
  }
}

export async function deleteGrn(grnIdOrNumber: string, grnNumber?: string): Promise<boolean> {
  const isUuid = (str?: string) => Boolean(str && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str));

  let targetPoId: string | undefined;
  let targetPoNumber: string | undefined;
  let targetGrnNumber: string = grnNumber || (grnIdOrNumber.includes("/") || grnIdOrNumber.includes("GRN") ? grnIdOrNumber : "");

  // 1. Purge from local storage cache
  if (typeof window !== "undefined") {
    try {
      localStorage.removeItem(LOCAL_GRN_CACHE_KEY);
    } catch {}
  }

  // 2. Fetch PO linkage from Supabase before deleting if needed
  try {
    if (!targetPoId && !targetPoNumber) {
      let query = (supabase as any).from("goods_receipt_notes").select("id, grn_number, po_id, po_number");
      if (targetGrnNumber) {
        query = query.eq("grn_number", targetGrnNumber);
      } else if (isUuid(grnIdOrNumber)) {
        query = query.eq("id", grnIdOrNumber);
      } else {
        query = query.eq("grn_number", grnIdOrNumber);
      }
      const { data: dbMatch } = await query.maybeSingle();
      if (dbMatch) {
        targetPoId = dbMatch.po_id || targetPoId;
        targetPoNumber = dbMatch.po_number || targetPoNumber;
        if (dbMatch.grn_number) targetGrnNumber = dbMatch.grn_number;
      }
    }

    // Delete record from Supabase by unique grn_number (text) and UUID id
    if (targetGrnNumber) {
      await (supabase as any)
        .from("goods_receipt_notes")
        .delete()
        .eq("grn_number", targetGrnNumber);
    }
    if (isUuid(grnIdOrNumber)) {
      await (supabase as any)
        .from("goods_receipt_notes")
        .delete()
        .eq("id", grnIdOrNumber);
    } else if (grnIdOrNumber && grnIdOrNumber !== targetGrnNumber) {
      await (supabase as any)
        .from("goods_receipt_notes")
        .delete()
        .eq("grn_number", grnIdOrNumber);
    }
  } catch (err) {
    console.warn("Error deleting GRN from database:", err);
  }

  // 3. Resync parent PO with remaining GRNs
  if (targetPoId || targetPoNumber) {
    await syncParentOrderFromRemainingGrns(targetPoId, targetPoNumber, grnIdOrNumber, targetGrnNumber);
  }

  // 4. Reverse any previously posted Inventory stock receipts for this GRN
  try {
    await reverseGrnFromInventory(grnIdOrNumber, targetGrnNumber);
  } catch (invErr) {
    console.warn("Inventory GRN reversal warning:", invErr);
  }

  return true;
}

// -----------------------------------------------------------------------
// Tax Invoices Operations (With File Attachment & QR Metadata Support)
// -----------------------------------------------------------------------

const IN_MEMORY_TAX_INVOICES = new Map<string, TaxInvoice>();

export async function fetchTaxInvoices(): Promise<TaxInvoice[]> {
  await ensurePurchaseAuth();
  let dbInvoices: TaxInvoice[] = [];
  try {
    const { data, error } = await (supabase as any)
      .from("purchase_invoices")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      console.warn("fetchTaxInvoices DB warning:", error);
    } else if (Array.isArray(data)) {
      dbInvoices = data.map((d: any) => ({
        id: d.id,
        invoice_number: d.invoice_number,
        invoice_date: d.invoice_date || d.created_at?.slice(0, 10) || new Date().toISOString().slice(0, 10),
        due_date: d.due_date || new Date(Date.now() + 30*24*60*60*1000).toISOString().slice(0, 10),
        po_id: d.po_id,
        po_number: d.po_number || "PO-REF",
        grn_ids: Array.isArray(d.grn_ids) ? d.grn_ids : [],
        grn_numbers: [],
        vendor_id: d.vendor_id,
        vendor_name: d.vendor_name || d.vendor?.company_name || d.vendor?.name || "Vendor",
        vendor_gst: d.vendor_gst || d.vendor?.gst || "",
        items: Array.isArray(d.items) && d.items.length > 0 ? d.items : [{
          id: `item-${d.id}`,
          item_code: "MATERIAL-SUPPLY",
          item_name: "Procured Supply Item",
          uom: "MT",
          invoiced_qty: Number(d.invoice_quantity || 1),
          unit_rate: Number(d.invoice_rate || d.invoice_amount || 0),
          taxable_amount: Number(d.invoice_amount || 0),
          cgst_percent: 9,
          cgst_amount: Number(d.invoice_amount || 0) * 0.09,
          sgst_percent: 9,
          sgst_amount: Number(d.invoice_amount || 0) * 0.09,
          igst_percent: 0,
          igst_amount: 0,
          total_amount: Number(d.invoice_amount || 0) * 1.18,
        }],
        taxable_subtotal: Number(d.taxable_subtotal || d.invoice_amount || 0),
        discount_amount: 0,
        extra_charges: 0,
        total_cgst: Number(d.total_cgst || (Number(d.invoice_amount || 0) * 0.09)),
        total_sgst: Number(d.total_sgst || (Number(d.invoice_amount || 0) * 0.09)),
        total_igst: Number(d.total_igst || 0),
        total_invoice_value: Number(d.total_invoice_value || d.invoice_amount || 0),
        payment_terms: d.payment_terms || "30 Days Net",
        status: d.status || "Approved",
        invoice_file_url: d.invoice_file_url || "",
        invoice_file_name: d.invoice_file_name || "",
        attachments: Array.isArray(d.attachments) ? d.attachments : [],
        qr_data: d.qr_data || "",
        irn_number: d.irn_number || "",
        is_qr_scanned: Boolean(d.qr_data),
        created_at: d.created_at || new Date().toISOString()
      }));
    }
  } catch (e) {
    console.warn("fetchTaxInvoices error:", e);
  }

  let localInvoices: TaxInvoice[] = [];
  if (typeof window !== "undefined") {
    try {
      localStorage.removeItem(LOCAL_TAX_INVOICES_CACHE_KEY);
    } catch {}
  }

  const map = new Map<string, TaxInvoice>();

  // 1. Session in-memory cache (highest precedence for newly recorded bills)
  IN_MEMORY_TAX_INVOICES.forEach(inv => {
    const key = inv.id || inv.invoice_number;
    if (key) map.set(key, inv);
  });

  // 2. Merge Supabase DB entries
  dbInvoices.forEach(dbInv => {
    const key = dbInv.id || dbInv.invoice_number;
    if (!key) return;
    const existing = map.get(key) || map.get(dbInv.invoice_number);
    if (existing) {
      const hasLocalRealFile = existing.invoice_file_url &&
        !existing.invoice_file_url.startsWith("local-attachment:") &&
        !existing.invoice_file_url.startsWith("cached-file:");
      const hasDbRealFile = dbInv.invoice_file_url &&
        !dbInv.invoice_file_url.startsWith("local-attachment:") &&
        !dbInv.invoice_file_url.startsWith("cached-file:");

      const mergedAttachments = (Array.isArray(dbInv.attachments) && dbInv.attachments.length > 0)
        ? dbInv.attachments
        : (Array.isArray(existing.attachments) && existing.attachments.length > 0 ? existing.attachments : []);

      map.set(key, {
        ...existing,
        ...dbInv,
        invoice_date: existing.invoice_date || dbInv.invoice_date,
        due_date: existing.due_date || dbInv.due_date,
        payment_terms: existing.payment_terms || dbInv.payment_terms,
        attachments: mergedAttachments,
        invoice_file_url: hasDbRealFile ? dbInv.invoice_file_url : (hasLocalRealFile ? existing.invoice_file_url : dbInv.invoice_file_url),
        invoice_file_name: dbInv.invoice_file_name || existing.invoice_file_name,
      });
    } else {
      map.set(key, dbInv);
    }
  });

  const parseSafeDate = (d?: string) => {
    if (!d) return 0;
    const s = String(d).trim();
    const parts = s.split(/[-/]/);
    if (parts.length === 3 && parts[0].length === 4) {
      return new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10)).getTime();
    }
    if (parts.length === 3 && parts[2].length === 4) {
      return new Date(parseInt(parts[2], 10), parseInt(parts[1], 10) - 1, parseInt(parts[0], 10)).getTime();
    }
    const t = new Date(s).getTime();
    return isNaN(t) ? 0 : t;
  };

  return Array.from(map.values()).sort((a, b) => parseSafeDate(b.invoice_date) - parseSafeDate(a.invoice_date));
}

export async function saveTaxInvoice(inv: TaxInvoice): Promise<TaxInvoice> {
  await ensurePurchaseAuth();
  const allAtts = inv.attachments && inv.attachments.length > 0 ? inv.attachments : getInvoiceAttachments(inv);
  const cleanInv: TaxInvoice = { 
    ...inv, 
    attachments: allAtts,
    invoice_file_url: inv.invoice_file_url || allAtts[0]?.url || "",
    invoice_file_name: inv.invoice_file_name || allAtts[0]?.name || "",
    updated_at: new Date().toISOString() 
  };
  const isUuid = (str?: string) => Boolean(str && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str));

  // Store immediately into session memory cache so it is instantly visible in the UI
  if (cleanInv.id) IN_MEMORY_TAX_INVOICES.set(cleanInv.id, cleanInv);
  if (cleanInv.invoice_number) IN_MEMORY_TAX_INVOICES.set(cleanInv.invoice_number, cleanInv);

  // Try DB
  try {
    const dbPayload: any = {
      invoice_number: cleanInv.invoice_number,
      vendor_name: cleanInv.vendor_name,
      vendor_gst: cleanInv.vendor_gst,
      po_number: cleanInv.po_number,
      invoice_quantity: cleanInv.items.reduce((s, it) => s + Number(it.invoiced_qty || 0), 0),
      invoice_rate: cleanInv.items[0]?.unit_rate || 0,
      invoice_amount: cleanInv.total_invoice_value,
      taxable_subtotal: cleanInv.taxable_subtotal,
      total_cgst: cleanInv.total_cgst,
      total_sgst: cleanInv.total_sgst,
      total_igst: cleanInv.total_igst,
      payment_terms: cleanInv.payment_terms,
      due_date: cleanInv.due_date,
      items: cleanInv.items,
      invoice_file_url: cleanInv.invoice_file_url,
      invoice_file_name: cleanInv.invoice_file_name,
      attachments: cleanInv.attachments,
      qr_data: cleanInv.qr_data,
      irn_number: cleanInv.irn_number,
      tolerance_check: "Pass",
      status: cleanInv.status || "Approved",
    };

    if (isUuid(cleanInv.id)) {
      dbPayload.id = cleanInv.id;
    }
    if (isUuid(cleanInv.vendor_id)) {
      dbPayload.vendor_id = cleanInv.vendor_id;
    }
    if (isUuid(cleanInv.po_id)) {
      dbPayload.po_id = cleanInv.po_id;
    }
    const validGrnUuids = Array.isArray(cleanInv.grn_ids) ? cleanInv.grn_ids.filter(id => isUuid(id)) : [];
    dbPayload.grn_ids = validGrnUuids;

    let { error: upsertErr } = await (supabase as any)
      .from("purchase_invoices")
      .upsert(dbPayload, { onConflict: "invoice_number" });

    // Fallback 1: If attachments column does not exist in Supabase Cloud yet, retry without attachments
    if (upsertErr && (upsertErr.message?.includes("attachments") || upsertErr.code === "42703")) {
      const payloadWithoutAtts = { ...dbPayload };
      delete payloadWithoutAtts.attachments;
      const retryRes = await (supabase as any)
        .from("purchase_invoices")
        .upsert(payloadWithoutAtts, { onConflict: "invoice_number" });
      upsertErr = retryRes.error;
    }

    // Fallback 2: If ON CONFLICT fails because invoice_number has no unique constraint
    if (upsertErr && (upsertErr.code === "42P10" || upsertErr.message?.includes("ON CONFLICT"))) {
      const { data: existing } = await (supabase as any)
        .from("purchase_invoices")
        .select("id")
        .eq("invoice_number", cleanInv.invoice_number)
        .maybeSingle();

      const safePayload = { ...dbPayload };
      delete safePayload.attachments;

      if (existing?.id) {
        delete safePayload.id;
        const updRes = await (supabase as any)
          .from("purchase_invoices")
          .update(safePayload)
          .eq("id", existing.id);
        upsertErr = updRes.error;
      } else {
        const insRes = await (supabase as any)
          .from("purchase_invoices")
          .insert(safePayload);
        upsertErr = insRes.error;
      }
    }

    if (upsertErr) {
      console.warn("saveTaxInvoice upsert warning:", upsertErr);
      if (upsertErr.code === "23505" || upsertErr.message?.includes("duplicate")) {
        throw new Error(`Vendor Bill #${cleanInv.invoice_number} already exists. Please enter a unique invoice number.`);
      }
      throw new Error(`Failed to save Vendor Bill: ${upsertErr.message || "Database error"}`);
    }
  } catch (e: any) {
    if (e.message?.includes("already exists")) throw e;
    console.error("saveTaxInvoice DB error:", e);
    throw e;
  }

  // Purge any stale local cache to ensure single source of truth in Supabase
  if (typeof window !== "undefined") {
    try {
      localStorage.removeItem(LOCAL_TAX_INVOICES_CACHE_KEY);
    } catch {}
  }

  return cleanInv;
}

export async function deleteTaxInvoice(invoiceIdOrNumber: string, invoiceNumber?: string): Promise<boolean> {
  const isUuid = (str?: string) => Boolean(str && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(str));

  let targetInvoiceNumber: string = invoiceNumber || (invoiceIdOrNumber.includes("/") || invoiceIdOrNumber.includes("INV") ? invoiceIdOrNumber : "");

  // Remove from session memory cache
  IN_MEMORY_TAX_INVOICES.delete(invoiceIdOrNumber);
  if (invoiceNumber) IN_MEMORY_TAX_INVOICES.delete(invoiceNumber);
  if (targetInvoiceNumber) IN_MEMORY_TAX_INVOICES.delete(targetInvoiceNumber);

  // 1. Purge from local storage cache
  if (typeof window !== "undefined") {
    try {
      localStorage.removeItem(LOCAL_TAX_INVOICES_CACHE_KEY);
    } catch {}
  }

  // 2. Fetch invoice number from Supabase before deleting if needed
  try {
    if (!targetInvoiceNumber && isUuid(invoiceIdOrNumber)) {
      const { data: dbMatch } = await (supabase as any)
        .from("purchase_invoices")
        .select("id, invoice_number")
        .eq("id", invoiceIdOrNumber)
        .maybeSingle();
      if (dbMatch && dbMatch.invoice_number) {
        targetInvoiceNumber = dbMatch.invoice_number;
      }
    }

    // Delete record from Supabase by unique invoice_number or UUID id
    if (targetInvoiceNumber) {
      await (supabase as any)
        .from("purchase_invoices")
        .delete()
        .eq("invoice_number", targetInvoiceNumber);
    }
    if (isUuid(invoiceIdOrNumber)) {
      await (supabase as any)
        .from("purchase_invoices")
        .delete()
        .eq("id", invoiceIdOrNumber);
    } else if (!targetInvoiceNumber) {
      await (supabase as any)
        .from("purchase_invoices")
        .delete()
        .eq("invoice_number", invoiceIdOrNumber);
    }
  } catch (err) {
    console.warn("Error deleting invoice from database:", err);
  }

  return true;
}

// -----------------------------------------------------------------------
// Bill-to-Bill Payment Allocations Operations
// -----------------------------------------------------------------------

export async function fetchBillAllocations(): Promise<BillPaymentAllocation[]> {
  let dbList: BillPaymentAllocation[] = [];
  try {
    const { data, error } = await (supabase as any).from("purchase_bill_allocations").select("*").order("created_at", { ascending: false });
    if (!error && Array.isArray(data)) dbList = data;
  } catch (e) {}

  if (typeof window !== "undefined") {
    try {
      localStorage.removeItem(LOCAL_BILL_ALLOCATIONS_CACHE_KEY);
    } catch {}
  }

  const map = new Map<string, BillPaymentAllocation>();
  dbList.forEach(a => map.set(a.id, a));

  return Array.from(map.values()).sort((a, b) => new Date(b.allocation_date).getTime() - new Date(a.allocation_date).getTime());
}

export async function saveBillAllocation(allocation: BillPaymentAllocation): Promise<BillPaymentAllocation> {
  const { error } = await (supabase as any).from("purchase_bill_allocations").upsert(allocation, { onConflict: "id" });
  if (error) {
    console.error("saveBillAllocation Supabase error:", error);
    throw error;
  }

  if (typeof window !== "undefined") {
    try {
      localStorage.removeItem(LOCAL_BILL_ALLOCATIONS_CACHE_KEY);
    } catch {}
  }

  return allocation;
}

// -----------------------------------------------------------------------
// Credit & Debit Notes Operations
// -----------------------------------------------------------------------

export async function fetchCreditDebitNotes(): Promise<CreditDebitNote[]> {
  let dbList: CreditDebitNote[] = [];
  try {
    const { data, error } = await (supabase as any).from("purchase_credit_debit_notes").select("*").order("created_at", { ascending: false });
    if (!error && Array.isArray(data)) dbList = data;
  } catch (e) {}

  if (typeof window !== "undefined") {
    try {
      localStorage.removeItem(LOCAL_CREDIT_DEBIT_NOTES_CACHE_KEY);
    } catch {}
  }

  const map = new Map<string, CreditDebitNote>();
  dbList.forEach(n => map.set(n.id || n.note_no, n));

  return Array.from(map.values()).sort((a, b) => new Date(b.note_date).getTime() - new Date(a.note_date).getTime());
}

export async function saveCreditDebitNote(note: CreditDebitNote): Promise<CreditDebitNote> {
  const cleanNote = { ...note, updated_at: new Date().toISOString() };

  const { error } = await (supabase as any).from("purchase_credit_debit_notes").upsert(cleanNote, { onConflict: "note_no" });
  if (error) {
    console.error("saveCreditDebitNote Supabase error:", error);
    throw error;
  }

  if (typeof window !== "undefined") {
    try {
      localStorage.removeItem(LOCAL_CREDIT_DEBIT_NOTES_CACHE_KEY);
    } catch {}
  }

  return cleanNote;
}

// -----------------------------------------------------------------------
// GRN Auto-Numbering (VME/GRN/2627/0001 - Dynamic Financial Year)
// -----------------------------------------------------------------------

/**
 * Returns Indian Financial Year 4-digit code (e.g., '2627' for FY 2026-27).
 * Indian FY starts on April 1 and ends on March 31.
 * When April comes, it automatically transitions (e.g., April 2027 becomes '2728').
 */
export function getFinancialYearCode(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = date.getMonth(); // 0-indexed: 0 = Jan, 3 = April

  let startYear = year;
  let endYear = year + 1;

  if (month < 3) {
    // January, February, March belong to the previous year's FY
    startYear = year - 1;
    endYear = year;
  }

  const startYY = String(startYear).slice(-2);
  const endYY = String(endYear).slice(-2);
  return `${startYY}${endYY}`;
}

/**
 * Generates sequential GRN number: VME/GRN/{FY}/{0001}
 */
export function generateGrnNumber(existingGrns: GoodsReceivedNote[], date: Date = new Date()): string {
  const fyCode = getFinancialYearCode(date);
  const prefix = `VME/GRN/${fyCode}/`;

  let maxSeq = 0;
  existingGrns.forEach(g => {
    if (g.grn_number && g.grn_number.startsWith(prefix)) {
      const parts = g.grn_number.split("/");
      const seqStr = parts[parts.length - 1];
      const seqNum = parseInt(seqStr, 10);
      if (!isNaN(seqNum) && seqNum > maxSeq) {
        maxSeq = seqNum;
      }
    }
  });

  const nextSeq = String(maxSeq + 1).padStart(4, "0");
  return `${prefix}${nextSeq}`;
}

// -----------------------------------------------------------------------
// Invoice Number Auto-Extraction & Generation from Upload / QR
// -----------------------------------------------------------------------

export interface ExtractedInvoiceInfo {
  invoiceNumber: string;
  invoiceDate?: string;
  vendorGst?: string;
  totalAmount?: number;
  taxableAmount?: number;
  irn?: string;
  irnNumber?: string;
  source: "QR_SCAN" | "FILE_UPLOAD";
}

export function extractInvoiceMetadata(
  input: { qrRaw?: string; fileName?: string; fileType?: string }
): ExtractedInvoiceInfo {
  const today = new Date().toISOString().slice(0, 10);

  // 1. Try parsing QR Code if provided
  if (input.qrRaw && input.qrRaw.trim()) {
    const raw = input.qrRaw.trim();
    try {
      // Check if raw is JSON or contains JSON
      let jsonObj: any = null;
      if (raw.startsWith("{") && raw.endsWith("}")) {
        jsonObj = JSON.parse(raw);
      } else {
        const jsonMatch = raw.match(/\{[\s\S]*\}/);
        if (jsonMatch) jsonObj = JSON.parse(jsonMatch[0]);
      }

      if (jsonObj) {
        const docNo = jsonObj.DocNo || jsonObj.docNo || jsonObj.invoice_no || jsonObj.invNo || jsonObj.InvoiceNumber || "";
        const docDt = jsonObj.DocDt || jsonObj.docDate || jsonObj.InvoiceDate || today;
        const gstin = jsonObj.SellerGstin || jsonObj.sellerGstin || jsonObj.SupplierGSTIN || jsonObj.gstin || "";
        const totVal = Number(jsonObj.TotInvVal || jsonObj.totalAmount || jsonObj.TotalInvoiceValue || 0);
        const irn = jsonObj.Irn || jsonObj.irn || jsonObj.IRN || "";

        if (docNo) {
          return {
            invoiceNumber: String(docNo).trim(),
            invoiceDate: docDt,
            vendorGst: gstin,
            totalAmount: totVal > 0 ? totVal : undefined,
            taxableAmount: totVal > 0 ? Number((totVal / 1.18).toFixed(2)) : undefined,
            irn: irn,
            irnNumber: irn,
            source: "QR_SCAN"
          };
        }
      }
    } catch {}

    // Regex fallback on raw text in QR (GST e-Invoice format)
    const docNoMatch = raw.match(/(?:DocNo|InvoiceNo|BillNo|InvNo)[\s:="']+([A-Za-z0-9\-\/]+)/i);
    const irnMatch = raw.match(/(?:Irn|IRN)[\s:="']+([a-fA-F0-9]{64})/i);
    const gstinMatch = raw.match(/[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}/);
    const valMatch = raw.match(/(?:TotInvVal|Total)[\s:="']+([0-9]+(?:\.[0-9]+)?)/i);

    if (docNoMatch && docNoMatch[1]) {
      return {
        invoiceNumber: docNoMatch[1].trim(),
        invoiceDate: today,
        vendorGst: gstinMatch ? gstinMatch[0] : undefined,
        totalAmount: valMatch ? Number(valMatch[1]) : undefined,
        irn: irnMatch ? irnMatch[1] : undefined,
        source: "QR_SCAN"
      };
    }
  }

  // 2. Parse uploaded file name
  const name = input.fileName || "";
  const cleanName = name.replace(/\.[^/.]+$/, ""); // strip extension

  const genericWords = new Set(["INVOICE", "BILL", "TAX", "TAX-INVOICE", "FACTORY", "PURCHASE-BILL", "PI", "TI", "ATTACHMENT", "PDF", "SCAN"]);

  // Specific invoice pattern with digits/code: e.g. INV-2026-902, BILL_49102, 2026/INV/884, VME-TI-0102
  const prefixMatch = cleanName.match(/(?:INV|BILL|TAX[-_]?INV|PI|TI|INVOICE)[-_ /#:.]*([A-Za-z0-9\-\/]*\d+[A-Za-z0-9\-\/]*)/i);
  if (prefixMatch && prefixMatch[0]) {
    const matched = prefixMatch[0].toUpperCase().replace(/[\s_]+/g, "-");
    if (!genericWords.has(matched) && /\d/.test(matched)) {
      return {
        invoiceNumber: matched,
        invoiceDate: today,
        source: "FILE_UPLOAD"
      };
    }
  }

  // Standalone number pattern in filename (4 to 10 digits): e.g. "UltraTech_Cement_49210_Signed" -> "INV-49210"
  const digitsMatch = cleanName.match(/\b([0-9]{4,10})\b/);
  if (digitsMatch && digitsMatch[1]) {
    return {
      invoiceNumber: `INV-${digitsMatch[1]}`,
      invoiceDate: today,
      source: "FILE_UPLOAD"
    };
  }

  // Generic filename without a discernible invoice code: prompt user to enter real invoice number
  return {
    invoiceNumber: "",
    invoiceDate: today,
    source: "FILE_UPLOAD"
  };
}
