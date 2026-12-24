// src/lib/vendor-ledger-types.ts
// Master Vendor Ledger Core Data Models, Accounting Calculation Engine & Storage

import { supabase } from "@/integrations/supabase/client";
import { 
  TaxInvoice, 
  ConsolidatedOrder, 
  OrderItemLine,
  BillPaymentAllocation, 
  CreditDebitNote,
  fetchTaxInvoices,
  fetchConsolidatedOrders,
  fetchBillAllocations,
  fetchCreditDebitNotes,
  computeInvoiceOutstanding,
  isOrderMatch
} from "./purchase-module-types";
import { BankVoucher } from "./bank-voucher-types";
import { Vendor } from "@/routes/vendor-master";

// ==========================================
// 1. DATA MODELS & INTERFACES
// ==========================================

export type LedgerTransactionType = 
  | "OPENING_BALANCE"
  | "VENDOR_BILL"
  | "BANK_PAYMENT"
  | "ADVANCE_PAYMENT"
  | "TDS_DEDUCTION"
  | "DEBIT_NOTE"
  | "CREDIT_NOTE"
  | "SUPPLEMENTARY_BILL"
  | "PAYMENT_ADJUSTMENT"
  | "PURCHASE_RETURN"
  | "OTHER_ADJUSTMENT";

export interface VendorOpeningBalance {
  vendor_id: string;
  vendor_name: string;
  financial_year: string;
  as_on_date: string;
  balance_type: "CREDIT" | "DEBIT"; // CREDIT = We owe vendor (Payable); DEBIT = Vendor owes us (Advance)
  amount: number;
  reference_no?: string;
  remarks?: string;
  updated_at: string;
}

export interface VendorLedgerTransaction {
  id: string;
  date: string; // ISO date YYYY-MM-DD
  transaction_type: LedgerTransactionType;
  type_label: string;
  reference_no: string;
  doc_id?: string;
  po_number?: string;
  po_type?: "Open PO" | "Close PO" | "Labour Order" | "Direct" | "Direct / Regular";
  bill_number?: string;
  payment_voucher_no?: string;
  description: string;
  
  // Accounting Values
  debit: number; // Reduces Payable (Payments, Debit Notes, TDS)
  credit: number; // Increases Payable (Bills, Supplementary Credit Notes)
  running_balance: number; // Balance after this transaction
  balance_nature: "Cr" | "Dr" | "Nil"; // Cr = Payable, Dr = Advance, Nil = 0
  
  // Metadata & Audit
  bank_account?: string;
  payment_mode?: string;
  utr_reference?: string;
  tds_section?: string;
  tds_rate?: number;
  taxable_amount?: number;
  gst_amount?: number;
  project_name?: string;
  status?: string;
  due_date?: string;
  is_overdue?: boolean;
  ageing_days?: number;
}

export interface VendorBillWithAgeing extends TaxInvoice {
  po_type: "Open PO" | "Close PO" | "Labour Order" | "Direct";
  items_summary?: string;
  original_amount: number;
  debit_notes_total: number;
  credit_notes_total: number;
  adjusted_amount: number;
  paid_amount: number;
  tds_amount: number;
  outstanding_balance: number;
  effective_due_date: string;
  ageing_days: number;
  ageing_bucket: "Not Due" | "0-30 Days" | "31-60 Days" | "61-90 Days" | "Above 90 Days";
  is_overdue: boolean;
  payment_status: "Unpaid" | "Partially Paid" | "Fully Paid";
  allocations: BillPaymentAllocation[];
  notes: CreditDebitNote[];
}

export interface VendorPoSummary {
  id: string;
  po_number: string;
  po_date: string;
  po_type: "Open Purchase Order" | "Close Purchase Order" | "Labour Order" | "Service Order";
  order_status: string;
  party_name?: string;
  project_name?: string;
  po_amount: number;
  total_billed_amount: number;
  total_paid_amount: number;
  balance_to_bill: number; // po_amount - total_billed_amount
  outstanding_balance: number; // total_billed_amount - total_paid_amount
  bill_count: number;
  bills: VendorBillWithAgeing[];
  items?: OrderItemLine[];
  items_summary?: string;
}

export interface VendorFinancialSummary {
  vendor: Vendor;
  opening_balance_amount: number;
  opening_balance_nature: "Cr" | "Dr";
  
  // Purchase Order Counts & Values
  total_pos_count: number;
  open_pos_count: number;
  close_pos_count: number;
  total_po_value: number;
  
  // Invoicing & Tax Totals
  total_bills_count: number;
  unpaid_bills_count: number;
  partially_paid_bills_count: number;
  fully_paid_bills_count: number;
  total_billed_gross: number;
  total_taxable_amount: number;
  total_gst_amount: number;
  total_cgst: number;
  total_sgst: number;
  total_igst: number;
  
  // Disbursements, Deductions & Adjustments
  total_amount_paid: number;
  total_tds_deducted: number;
  total_debit_notes_amount: number;
  total_credit_notes_amount: number;
  total_supplementary_amount: number;
  
  // Net Balance & Ageing
  current_outstanding_balance: number;
  running_balance_nature: "Cr" | "Dr" | "Nil";
  overdue_amount: number;
  not_due_amount: number;
  
  // Ageing Buckets
  ageing_0_30: number;
  ageing_31_60: number;
  ageing_61_90: number;
  ageing_above_90: number;
}

// Legacy Local Storage Key (purged)
export const LOCAL_VENDOR_OPENING_BALANCES_KEY = "vme_vendor_opening_balances_v1";

// ==========================================
// 2. OPENING BALANCE STORAGE & RETRIEVAL (In-Memory Session Cache)
// ==========================================

const IN_MEMORY_VENDOR_OPENING_BALANCES: Record<string, VendorOpeningBalance> = {};

export function getStoredVendorOpeningBalances(): Record<string, VendorOpeningBalance> {
  if (typeof window !== "undefined") {
    try {
      localStorage.removeItem(LOCAL_VENDOR_OPENING_BALANCES_KEY);
    } catch {}
  }
  return { ...IN_MEMORY_VENDOR_OPENING_BALANCES };
}

export function saveVendorOpeningBalance(ob: VendorOpeningBalance): void {
  IN_MEMORY_VENDOR_OPENING_BALANCES[ob.vendor_id] = ob;
  if (typeof window !== "undefined") {
    try {
      localStorage.removeItem(LOCAL_VENDOR_OPENING_BALANCES_KEY);
    } catch {}
  }
}

// ==========================================
// 3. UTILITY FUNCTIONS
// ==========================================

export function formatINR(val?: number | null): string {
  if (val === undefined || val === null || isNaN(val)) return "₹0.00";
  return "₹" + Number(val).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function formatDateDMY(dateStr?: string | null): string {
  if (!dateStr) return "—";
  try {
    const parts = dateStr.split("T")[0].split("-");
    if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
    return dateStr;
  } catch {
    return dateStr || "—";
  }
}

export function calculateDaysBetween(startDateStr: string, endDateStr: string): number {
  try {
    const d1 = new Date(startDateStr).getTime();
    const d2 = new Date(endDateStr).getTime();
    const diff = Math.floor((d2 - d1) / (1000 * 60 * 60 * 24));
    return isNaN(diff) ? 0 : diff;
  } catch {
    return 0;
  }
}

/**
 * Calculates due date based on payment terms if due_date is missing
 */
export function resolveEffectiveDueDate(billDate: string, paymentTerms?: string, explicitDueDate?: string): string {
  if (explicitDueDate && explicitDueDate.trim() !== "") {
    return explicitDueDate;
  }
  const base = new Date(billDate || new Date().toISOString().split("T")[0]);
  let daysToAdd = 30; // standard default
  
  const terms = (paymentTerms || "").toLowerCase();
  if (terms.includes("advance") || terms.includes("immediate")) {
    daysToAdd = 0;
  } else if (terms.includes("15")) {
    daysToAdd = 15;
  } else if (terms.includes("45")) {
    daysToAdd = 45;
  } else if (terms.includes("60")) {
    daysToAdd = 60;
  } else if (terms.includes("90")) {
    daysToAdd = 90;
  } else if (terms.includes("dispatch") || terms.includes("delivery")) {
    daysToAdd = 7;
  }

  base.setDate(base.getDate() + daysToAdd);
  return base.toISOString().split("T")[0];
}

// ==========================================
// 4. MAIN AGGREGATOR & CALCULATION ENGINE
// ==========================================

export interface VendorLedgerResult {
  vendor: Vendor;
  summary: VendorFinancialSummary;
  transactions: VendorLedgerTransaction[];
  bills: VendorBillWithAgeing[];
  purchase_orders: VendorPoSummary[];
  payments: BankVoucher[];
}

export async function fetchBankPaymentVouchers(): Promise<BankVoucher[]> {
  try {
    const { data, error } = await (supabase as any)
      .from("bank_vouchers")
      .select("*")
      .eq("voucher_type", "PAYMENT")
      .order("transaction_date", { ascending: false });
    if (!error && Array.isArray(data)) {
      return data as BankVoucher[];
    }
  } catch (err) {
    console.warn("Could not fetch bank_vouchers from Supabase:", err);
  }
  return [];
}

/**
 * Normalizes vendor name for reliable fuzzy matching across modules
 */
/**
 * Material / Item Categories for filtering
 */
export interface MaterialCategoryOption {
  id: string;
  label: string;
  keywords: string[];
}

export const MATERIAL_CATEGORIES: MaterialCategoryOption[] = [
  { id: "ALL", label: "All Materials & Items", keywords: [] },
  { id: "STEEL", label: "Steel & Rebar (TMT / Wire / Mesh)", keywords: ["steel", "tmt", "rebar", "fe500", "fe550", "binding wire", "strand", "reinforcement", "wire rod", "welded mesh", "iron"] },
  { id: "CEMENT", label: "Cement & Binders (OPC / PPC / Fly Ash)", keywords: ["cement", "opc", "ppc", "slag", "micro silica", "fly ash", "silica fume", "binder", "dalmia", "ultratech", "ramco"] },
  { id: "AGGREGATE", label: "Aggregates & Sand (10mm / 20mm / M-Sand)", keywords: ["aggregate", "sand", "m-sand", "p-sand", "gravel", "10mm", "20mm", "40mm", "blue metal", "quarry", "grit", "coarse", "fine"] },
  { id: "ADMIXTURE", label: "Admixtures & Chemicals (Plast / Retarder)", keywords: ["admixture", "chemical", "retarder", "plasticizer", "superplasticizer", "curing compound", "silica", "shuttering oil", "waterproof", "sika", "fosroc", "pidilite"] },
  { id: "HARDWARE", label: "Hardware, Inserts & Consumables", keywords: ["hardware", "welding", "plate", "insert", "lifting hook", "anchor", "bearing", "bolt", "nut", "consumable", "grout", "fastener", "pipe", "tube"] },
  { id: "TRANSPORT", label: "Transport, Crane & Freight", keywords: ["transport", "freight", "crane", "diesel", "vehicle", "cartage", "haulage", "loading", "unloading", "hire"] },
];

/**
 * Derives robust matching keywords for a selected filter.
 * Supports category IDs, category names, or custom item names.
 */
export function getItemMatchKeywords(filter?: string): string[] {
  if (!filter || filter === "ALL") return [];
  const normalized = filter.trim().toLowerCase();

  // 1. Direct or partial category match
  const category = MATERIAL_CATEGORIES.find(c => 
    c.id.toLowerCase() === normalized || 
    c.label.toLowerCase() === normalized ||
    c.keywords.some(k => k === normalized)
  );

  if (category) {
    return Array.from(new Set([normalized, ...category.keywords]));
  }

  // 2. Custom material / item tokenization
  const tokens = normalized.split(/[\s,+/_-]+/).filter(t => t.length > 1);
  return Array.from(new Set([normalized, ...tokens]));
}

/**
 * Summarizes the items in a Purchase Order into a clear human-readable string
 */
export function getOrderItemsSummary(order?: ConsolidatedOrder | null): string {
  if (!order || !order.items || order.items.length === 0) {
    return order?.remarks || "Material Supply";
  }

  const names = order.items
    .map(it => it.item_name || it.work_type_name || it.specification || it.description || it.item_code)
    .filter(name => {
      if (!name) return false;
      const lower = name.toLowerCase().trim();
      return (
        lower.length > 1 &&
        !lower.includes("procured supply") &&
        !lower.includes("material / service") &&
        lower !== "item" &&
        lower !== "item-001"
      );
    })
    .map(n => n!.trim());

  const unique = Array.from(new Set(names));
  if (unique.length === 0) {
    return order.remarks || "Material Supply";
  }
  if (unique.length <= 2) {
    return unique.join(", ");
  }
  return `${unique.slice(0, 2).join(", ")} (+${unique.length - 2} more)`;
}

export function doesOrderMatchItem(order: ConsolidatedOrder, filter?: string): boolean {
  if (!filter || filter === "ALL") return true;
  const keywords = getItemMatchKeywords(filter);
  if (keywords.length === 0) return true;

  const textSources: (string | undefined)[] = [
    order.order_number,
    order.remarks,
    order.project_name,
    order.ref_no,
  ];

  (order.items || []).forEach(it => {
    textSources.push(
      it.item_name,
      it.description,
      it.item_code,
      it.specification,
      it.work_type_name
    );
  });

  const fullText = textSources.filter(Boolean).join(" ").toLowerCase();

  if (keywords.some(kw => fullText.includes(kw))) {
    return true;
  }

  // Fallback: if order items list is empty or generic, check party_name
  if (!order.items || order.items.length === 0) {
    if (order.party_name && keywords.some(kw => order.party_name.toLowerCase().includes(kw))) {
      return true;
    }
  }

  return false;
}

export function doesInvoiceMatchItem(
  inv: TaxInvoice,
  filter?: string,
  linkedOrder?: ConsolidatedOrder
): boolean {
  if (!filter || filter === "ALL") return true;
  const keywords = getItemMatchKeywords(filter);
  if (keywords.length === 0) return true;

  const textSources: (string | undefined)[] = [
    inv.invoice_number,
    inv.po_number,
    inv.remarks,
  ];

  // 1. From invoice items
  (inv.items || []).forEach(it => {
    textSources.push(
      it.item_name,
      it.description,
      it.item_code,
      it.specification,
      it.work_type_name
    );
  });

  // 2. CRITICAL: Inspect the linked Purchase Order from the Purchase Order table
  if (linkedOrder) {
    textSources.push(
      linkedOrder.order_number,
      linkedOrder.remarks,
      linkedOrder.project_name
    );
    (linkedOrder.items || []).forEach(it => {
      textSources.push(
        it.item_name,
        it.description,
        it.item_code,
        it.specification,
        it.work_type_name
      );
    });
  }

  const fullText = textSources.filter(Boolean).join(" ").toLowerCase();

  if (keywords.some(kw => fullText.includes(kw))) {
    return true;
  }

  // Fallback: check vendor name only if no items were found
  const hasSpecificItems = (inv.items && inv.items.some(i => i.item_name && !i.item_name.toLowerCase().includes("procured supply"))) ||
    (linkedOrder?.items && linkedOrder.items.length > 0);

  if (!hasSpecificItems) {
    if (inv.vendor_name && keywords.some(kw => inv.vendor_name.toLowerCase().includes(kw))) {
      return true;
    }
  }

  return false;
}

export function doesNoteMatchItem(
  note: CreditDebitNote,
  filter?: string,
  linkedOrder?: ConsolidatedOrder
): boolean {
  if (!filter || filter === "ALL") return true;
  const keywords = getItemMatchKeywords(filter);
  if (keywords.length === 0) return true;

  const textSources: (string | undefined)[] = [
    note.note_no,
    note.reason,
    note.remarks,
    note.invoice_number,
    note.po_number,
  ];

  if (linkedOrder) {
    (linkedOrder.items || []).forEach(it => {
      textSources.push(
        it.item_name,
        it.description,
        it.specification,
        it.work_type_name,
        it.item_code
      );
    });
  }

  const text = textSources.filter(Boolean).join(" ").toLowerCase();
  return keywords.some(kw => text.includes(kw));
}

export function doesPaymentMatchItem(
  pay: BankVoucher,
  matchingInvoiceIds: Set<string>,
  matchingInvoiceNumbers: Set<string>,
  filter?: string
): boolean {
  if (!filter || filter === "ALL") return true;
  if (pay.invoice_id && matchingInvoiceIds.has(pay.invoice_id)) return true;
  if (pay.invoice_reference && matchingInvoiceNumbers.has(pay.invoice_reference)) return true;
  if (pay.reference_no && matchingInvoiceNumbers.has(pay.reference_no)) return true;

  const category = MATERIAL_CATEGORIES.find(c => c.id === filter);
  const keywords = category ? category.keywords : [filter.toLowerCase()];
  const text = [
    pay.payment_category,
    pay.payment_sub_type,
    pay.purpose,
    pay.party_name,
  ].filter(Boolean).join(" ").toLowerCase();
  return keywords.some(kw => text.includes(kw));
}

export function normalizePartyName(name?: string | null): string {
  if (!name) return "";
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .trim();
}

export function isVendorMatch(
  vendor: Vendor,
  candidateName?: string | null,
  candidateId?: string | null,
  candidateGst?: string | null
): boolean {
  if (!candidateName && !candidateId && !candidateGst) return false;
  
  // 1. Direct ID match
  if (candidateId && (candidateId === vendor.id || candidateId === vendor.vendor_id)) {
    return true;
  }

  // 2. GSTIN match
  if (vendor.gst_no && candidateGst && vendor.gst_no.trim().toUpperCase() === candidateGst.trim().toUpperCase()) {
    return true;
  }

  // 3. Normalized Name matching
  const targetCompany = normalizePartyName(vendor.company_name);
  const targetVendor = normalizePartyName(vendor.vendor_name);
  const cand = normalizePartyName(candidateName);

  if (!cand) return false;

  if (targetCompany && (cand === targetCompany || cand.includes(targetCompany) || targetCompany.includes(cand))) {
    return true;
  }
  if (targetVendor && (cand === targetVendor || cand.includes(targetVendor) || targetVendor.includes(cand))) {
    return true;
  }

  return false;
}

/**
 * Builds the complete Master Vendor Ledger for a specific vendor, or across all vendors if vendor is null
 */
export function computeVendorLedgerData(
  vendor: Vendor | null,
  allOrders: ConsolidatedOrder[],
  allInvoices: TaxInvoice[],
  allAllocations: BillPaymentAllocation[],
  allNotes: CreditDebitNote[],
  allBankPayments: BankVoucher[],
  options?: {
    startDate?: string;
    endDate?: string;
    asOnDate?: string;
    poTypeFilter?: "ALL" | "OPEN" | "CLOSE";
    itemFilter?: string;
  }
): VendorLedgerResult {
  const today = options?.asOnDate || new Date().toISOString().split("T")[0];

  const displayVendor: Vendor = vendor || {
    id: "ALL",
    vendor_id: "ALL-VENDORS",
    company_name: options?.itemFilter && options.itemFilter !== "ALL"
      ? `All Vendors (${options.itemFilter})`
      : "All Vendors & Suppliers",
    vendor_name: "Consolidated Master",
    vendor_type: "Business",
    mobile: "",
    email: null,
    address: null,
    city: null,
    state: null,
    pincode: null,
    gst_no: null,
    credit_limit: 0,
    payment_terms: "100% After Delivery",
    bank_name: null,
    account_number: null,
    ifsc_code: null,
    branch: null,
    status: "Active",
    created_at: new Date().toISOString(),
  };

  // 1. Retrieve Stored Opening Balance
  let initialOpeningBalanceAmount = 0;
  let initialOpeningNature: "CREDIT" | "DEBIT" = "CREDIT";
  let vendorOB: any = null;

  if (vendor) {
    const storedOBs = getStoredVendorOpeningBalances();
    vendorOB = storedOBs[vendor.id] || {
      vendor_id: vendor.id,
      vendor_name: vendor.company_name || vendor.vendor_name,
      financial_year: "2026-2027",
      as_on_date: "2026-04-01",
      balance_type: "CREDIT",
      amount: 0,
      reference_no: "OB-START",
      remarks: "Initial Opening Balance",
      updated_at: new Date().toISOString()
    };
    initialOpeningBalanceAmount = Number(vendorOB.amount || 0);
    initialOpeningNature = vendorOB.balance_type;
  }

  // 2. Filter records related to this vendor (or all records if no vendor selected)
  let vendorOrders: ConsolidatedOrder[];
  let vendorInvoices: TaxInvoice[];

  if (vendor) {
    vendorOrders = allOrders.filter(o => 
      isVendorMatch(vendor, o.party_name, o.party_id, o.party_gst) ||
      isVendorMatch(vendor, o.party_name, undefined, o.vendor_pan)
    );

    vendorInvoices = allInvoices.filter(inv =>
      isVendorMatch(vendor, inv.vendor_name, inv.vendor_id, inv.vendor_gst)
    );

    // Also include invoices that reference one of the vendor's orders by po_number or po_id
    allInvoices.forEach(inv => {
      if (!vendorInvoices.some(vi => vi.id === inv.id)) {
        const match = vendorOrders.some(o => isOrderMatch(inv.po_id, inv.po_number, o.id, o.order_number));
        if (match) {
          vendorInvoices.push(inv);
        }
      }
    });
  } else {
    vendorOrders = [...allOrders];
    vendorInvoices = [...allInvoices];
  }

  // Apply Material / Item Filter
  if (options?.itemFilter && options.itemFilter !== "ALL") {
    // 1. Filter vendor orders
    vendorOrders = vendorOrders.filter(o => doesOrderMatchItem(o, options.itemFilter));

    // 2. Filter vendor invoices: check invoice items AND linked order items from allOrders!
    vendorInvoices = vendorInvoices.filter(inv => {
      const matchingOrder = allOrders.find(o => isOrderMatch(inv.po_id, inv.po_number, o.id, o.order_number));
      return doesInvoiceMatchItem(inv, options.itemFilter, matchingOrder);
    });
  }

  const matchingInvoiceIds = new Set(vendorInvoices.map(inv => inv.id));
  const matchingInvoiceNumbers = new Set(vendorInvoices.map(inv => inv.invoice_number));

  const vendorNotes = allNotes.filter(n => {
    if (vendor) {
      const isVendor = isVendorMatch(vendor, n.vendor_name, n.vendor_id) ||
        vendorInvoices.some(inv => inv.id === n.invoice_id || inv.invoice_number === n.invoice_number);
      if (!isVendor) return false;
    } else {
      if (!matchingInvoiceIds.has(n.invoice_id) && !matchingInvoiceNumbers.has(n.invoice_number)) {
        return false;
      }
    }
    if (options?.itemFilter && options.itemFilter !== "ALL") {
      const matchingOrder = allOrders.find(o => isOrderMatch(undefined, n.po_number, o.id, o.order_number));
      return matchingInvoiceIds.has(n.invoice_id) || matchingInvoiceNumbers.has(n.invoice_number) || doesNoteMatchItem(n, options.itemFilter, matchingOrder);
    }
    return true;
  });

  const vendorAllocations = allAllocations.filter(a => {
    if (vendor) {
      const isVendor = isVendorMatch(vendor, a.vendor_name, a.vendor_id) ||
        vendorInvoices.some(inv => inv.id === a.invoice_id || inv.invoice_number === a.invoice_number);
      if (!isVendor) return false;
    } else {
      if (!matchingInvoiceIds.has(a.invoice_id) && !matchingInvoiceNumbers.has(a.invoice_number)) {
        return false;
      }
    }
    if (options?.itemFilter && options.itemFilter !== "ALL") {
      return matchingInvoiceIds.has(a.invoice_id) || matchingInvoiceNumbers.has(a.invoice_number);
    }
    return true;
  });

  const vendorBankPayments = allBankPayments.filter(p => {
    if (vendor) {
      const isVendor = isVendorMatch(vendor, p.party_name, p.party_id) ||
        vendorInvoices.some(inv => inv.invoice_number === p.reference_no || inv.id === p.invoice_id);
      if (!isVendor) return false;
    } else {
      const isLinked = vendorInvoices.some(inv => inv.invoice_number === p.reference_no || inv.id === p.invoice_id);
      if (!isLinked && (!p.invoice_id || !matchingInvoiceIds.has(p.invoice_id))) {
        return false;
      }
    }
    if (options?.itemFilter && options.itemFilter !== "ALL") {
      return doesPaymentMatchItem(p, matchingInvoiceIds, matchingInvoiceNumbers, options.itemFilter);
    }
    return true;
  });

  // 3. Process Invoices with Ageing & Outstanding
  const processedBills: VendorBillWithAgeing[] = vendorInvoices.map((inv) => {
    // Find matching order from vendorOrders or allOrders
    const matchingOrder = vendorOrders.find(o => isOrderMatch(inv.po_id, inv.po_number, o.id, o.order_number)) ||
                          allOrders.find(o => isOrderMatch(inv.po_id, inv.po_number, o.id, o.order_number));
    
    let po_type: "Open PO" | "Close PO" | "Labour Order" | "Direct" = "Direct";
    if (matchingOrder) {
      if (matchingOrder.order_type === "Labour Work Order") {
        po_type = "Labour Order";
      } else {
        // In Case 1: items without fixed quantity = Open PO
        const hasOpenQty = matchingOrder.items?.some(it => it.has_fixed_qty === false || !it.quantity || it.quantity <= 0);
        po_type = hasOpenQty ? "Open PO" : "Close PO";
      }
    }

    const {
      debitNotesTotal,
      creditNotesTotal,
      adjustedAmount,
      amountPaid,
      outstandingBalance,
      paymentStatus
    } = computeInvoiceOutstanding(inv, vendorAllocations, vendorNotes);

    const effectiveDueDate = resolveEffectiveDueDate(inv.invoice_date, inv.payment_terms || vendor?.payment_terms || "30 Days", inv.due_date);
    
    // Ageing: days from effective due date to today
    const daysFromDueDate = calculateDaysBetween(effectiveDueDate, today);
    const isOverdue = outstandingBalance > 0 && daysFromDueDate > 0;

    let ageingBucket: "Not Due" | "0-30 Days" | "31-60 Days" | "61-90 Days" | "Above 90 Days" = "Not Due";
    if (outstandingBalance > 0) {
      if (daysFromDueDate <= 0) ageingBucket = "Not Due";
      else if (daysFromDueDate <= 30) ageingBucket = "0-30 Days";
      else if (daysFromDueDate <= 60) ageingBucket = "31-60 Days";
      else if (daysFromDueDate <= 90) ageingBucket = "61-90 Days";
      else ageingBucket = "Above 90 Days";
    }

    // TDS estimate (default 0.1% for goods > 50L or 1%/2% if specified)
    let tds_amount = 0;
    if (inv.remarks && inv.remarks.toLowerCase().includes("tds")) {
      tds_amount = Math.round(inv.taxable_subtotal * 0.001); // 194Q 0.1%
    }

    // Resolve human-readable item summary from Purchase Order or bill line
    const poItemSummary = getOrderItemsSummary(matchingOrder);
    const billFirstItemName = inv.items?.[0]?.item_name;
    const items_summary = (billFirstItemName && !billFirstItemName.toLowerCase().includes("procured supply") && !billFirstItemName.toLowerCase().includes("material"))
      ? billFirstItemName
      : (matchingOrder ? poItemSummary : (inv.remarks || "Material Supply"));

    return {
      ...inv,
      po_type,
      items_summary,
      original_amount: inv.total_invoice_value,
      debit_notes_total: debitNotesTotal,
      credit_notes_total: creditNotesTotal,
      adjusted_amount: adjustedAmount,
      paid_amount: amountPaid,
      tds_amount,
      outstanding_balance: outstandingBalance,
      effective_due_date: effectiveDueDate,
      ageing_days: Math.max(0, daysFromDueDate),
      ageing_bucket: ageingBucket,
      is_overdue: isOverdue,
      payment_status: paymentStatus,
      allocations: vendorAllocations.filter(a => a.invoice_id === inv.id || a.invoice_number === inv.invoice_number),
      notes: vendorNotes.filter(n => n.invoice_id === inv.id || n.invoice_number === inv.invoice_number),
    };
  });

  // 4. Process Purchase Orders Summary
  const poSummaries: VendorPoSummary[] = vendorOrders.map((o) => {
    const hasOpenQty = o.items?.some(it => it.has_fixed_qty === false || !it.quantity || it.quantity <= 0);
    const poTypeLabel: "Open Purchase Order" | "Close Purchase Order" | "Labour Order" | "Service Order" = 
      o.order_type === "Labour Work Order" 
        ? "Labour Order" 
        : hasOpenQty 
          ? "Open Purchase Order" 
          : "Close Purchase Order";

    const relatedBills = processedBills.filter(b => isOrderMatch(b.po_id, b.po_number, o.id, o.order_number));
    const totalBilled = relatedBills.reduce((sum, b) => sum + (b.total_invoice_value || 0), 0);
    const totalPaid = relatedBills.reduce((sum, b) => sum + (b.paid_amount || 0), 0);
    const poAmount = o.grand_total || o.subtotal || 0;
    const itemsSummary = getOrderItemsSummary(o);

    return {
      id: o.id,
      po_number: o.order_number,
      po_date: o.order_date,
      po_type: poTypeLabel,
      order_status: o.status || "Active",
      party_name: o.party_name,
      project_name: o.project_name,
      po_amount: poAmount,
      total_billed_amount: totalBilled,
      total_paid_amount: totalPaid,
      balance_to_bill: Math.max(0, poAmount - totalBilled),
      outstanding_balance: Math.max(0, totalBilled - totalPaid),
      bill_count: relatedBills.length,
      bills: relatedBills,
      items: o.items || [],
      items_summary: itemsSummary,
    };
  });

  // 5. Build Chronological Running Ledger Transactions
  const rawTransactions: Omit<VendorLedgerTransaction, "running_balance" | "balance_nature">[] = [];

  // (a) Opening Balance Entry
  if (initialOpeningBalanceAmount > 0) {
    const isCredit = initialOpeningNature === "CREDIT";
    rawTransactions.push({
      id: `ob-${vendor?.id || "ALL"}`,
      date: vendorOB?.as_on_date || "2026-04-01",
      transaction_type: "OPENING_BALANCE",
      type_label: "Opening Balance",
      reference_no: vendorOB?.reference_no || "OB-FWD",
      description: vendorOB?.remarks || (isCredit ? "Opening Balance Payable" : "Opening Advance Balance"),
      debit: isCredit ? 0 : initialOpeningBalanceAmount,
      credit: isCredit ? initialOpeningBalanceAmount : 0,
      due_date: vendorOB?.as_on_date,
    });
  }

  // (b) Vendor Bills (Credit to Vendor)
  processedBills.forEach((bill) => {
    const itemDesc = bill.items_summary || "Material Supply";
    const vPrefix = !vendor && bill.vendor_name ? `[${bill.vendor_name}] ` : "";
    const particulars = bill.po_number && bill.po_number !== "Direct"
      ? `${vPrefix}Tax Invoice: ${itemDesc} (PO #${bill.po_number})`
      : `${vPrefix}Tax Invoice: ${itemDesc} (Direct Bill)`;

    rawTransactions.push({
      id: `bill-${bill.id}`,
      date: bill.invoice_date,
      transaction_type: "VENDOR_BILL",
      type_label: "Vendor Bill",
      reference_no: bill.invoice_number,
      doc_id: bill.id,
      bill_number: bill.invoice_number,
      po_number: bill.po_number,
      po_type: bill.po_type,
      description: particulars,
      debit: 0,
      credit: bill.total_invoice_value,
      taxable_amount: bill.taxable_subtotal,
      gst_amount: (bill.total_cgst || 0) + (bill.total_sgst || 0) + (bill.total_igst || 0),
      due_date: bill.effective_due_date,
      is_overdue: bill.is_overdue,
      ageing_days: bill.ageing_days,
      status: bill.payment_status,
    });
  });

  // (c) Debit Notes (Debit to Vendor)
  vendorNotes
    .filter(n => n.note_type === "DEBIT_NOTE" && n.status !== "Cancelled")
    .forEach((dn) => {
      const vPrefix = !vendor && dn.vendor_name ? `[${dn.vendor_name}] ` : "";
      rawTransactions.push({
        id: `dn-${dn.id}`,
        date: dn.note_date,
        transaction_type: "DEBIT_NOTE",
        type_label: "Debit Note",
        reference_no: dn.note_no,
        doc_id: dn.id,
        bill_number: dn.invoice_number,
        po_number: dn.po_number,
        description: `${vPrefix}Debit Note: ${dn.reason || "Rejection / Shortage / Rate adjustment"} (Agst Bill ${dn.invoice_number})`,
        debit: dn.total_amount,
        credit: 0,
        taxable_amount: dn.taxable_amount,
        gst_amount: (dn.cgst_amount || 0) + (dn.sgst_amount || 0) + (dn.igst_amount || 0),
      });
    });

  // (d) Credit Notes / Supplementary Bills (Credit to Vendor)
  vendorNotes
    .filter(n => n.note_type === "CREDIT_NOTE" && n.status !== "Cancelled")
    .forEach((cn) => {
      rawTransactions.push({
        id: `cn-${cn.id}`,
        date: dnDate(cn.note_date),
        transaction_type: "CREDIT_NOTE",
        type_label: "Credit Note / Supplementary",
        reference_no: cn.note_no,
        doc_id: cn.id,
        bill_number: cn.invoice_number,
        po_number: cn.po_number,
        description: `Credit Note / Supplementary: ${cn.reason || "Price variance / Additional charge"} (Agst Bill ${cn.invoice_number})`,
        debit: 0,
        credit: cn.total_amount,
        taxable_amount: cn.taxable_amount,
        gst_amount: (cn.cgst_amount || 0) + (cn.sgst_amount || 0) + (cn.igst_amount || 0),
      });
    });

  function dnDate(d: string) {
    return d || new Date().toISOString().split("T")[0];
  }

  // (e) Bank Payments (Debit to Vendor)
  // Track allocated payment IDs to avoid duplicate representation
  const representedVoucherNos = new Set<string>();

  vendorBankPayments
    .filter(p => p.status !== "Cancelled")
    .forEach((pay) => {
      representedVoucherNos.add(pay.voucher_no);
      rawTransactions.push({
        id: `pay-${pay.id}`,
        date: pay.transaction_date,
        transaction_type: "BANK_PAYMENT",
        type_label: "Bank Payment",
        reference_no: pay.voucher_no,
        payment_voucher_no: pay.voucher_no,
        bill_number: pay.invoice_reference,
        description: `Bank Payment via ${pay.payment_mode || "NEFT"} | Ref/UTR: ${pay.reference_no || "—"} (${pay.purpose || "Vendor Settlement"})`,
        debit: pay.amount,
        credit: 0,
        bank_account: pay.bank_name,
        payment_mode: pay.payment_mode,
        utr_reference: pay.reference_no,
        project_name: pay.project_name,
        status: pay.status,
      });
    });

  // Also include Bill Allocations that don't already have a matching Bank Voucher entry
  vendorAllocations.forEach((alloc) => {
    if (alloc.payment_voucher_no && representedVoucherNos.has(alloc.payment_voucher_no)) {
      // already accounted via bank_vouchers
      return;
    }
    rawTransactions.push({
      id: `alloc-${alloc.id}`,
      date: alloc.allocation_date,
      transaction_type: "PAYMENT_ADJUSTMENT",
      type_label: "Payment Allocation",
      reference_no: alloc.payment_voucher_no || alloc.reference_no || `ALLOC-${alloc.id.slice(0, 6)}`,
      bill_number: alloc.invoice_number,
      description: `Payment Allocation against Bill #${alloc.invoice_number} ${alloc.remarks ? `(${alloc.remarks})` : ""}`,
      debit: alloc.allocated_amount,
      credit: 0,
    });
  });

  // (f) Sort chronologically (oldest to newest)
  rawTransactions.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

  // (g) Date Filtering with Period Opening Balance Rollup:
  let periodTransactions = rawTransactions;
  if (options?.startDate) {
    const sDate = options.startDate;
    const priorTransactions = rawTransactions.filter(t => t.date < sDate);
    const inRangeTransactions = rawTransactions.filter(t => t.date >= sDate && (!options?.endDate || t.date <= options.endDate));

    const priorNet = priorTransactions.reduce((acc, t) => acc + t.credit - t.debit, 0);
    const priorCr = priorNet > 0 ? priorNet : 0;
    const priorDr = priorNet < 0 ? Math.abs(priorNet) : 0;

    const periodObEntry: Omit<VendorLedgerTransaction, "running_balance" | "balance_nature"> = {
      id: `period-ob-${vendor?.id || "ALL"}`,
      date: sDate,
      transaction_type: "OPENING_BALANCE",
      type_label: "Opening Balance",
      reference_no: "OB-BROUGHT-FWD",
      description: `Opening Balance brought forward as on ${formatDateDMY(sDate)} (${priorNet >= 0 ? "Payable" : "Advance"})`,
      debit: priorDr,
      credit: priorCr,
      due_date: sDate,
    };

    periodTransactions = [periodObEntry, ...inRangeTransactions];
  } else if (options?.endDate) {
    periodTransactions = rawTransactions.filter(t => t.date <= options.endDate!);
  }

  // Calculate Running Balance:
  let currentBalance = 0;
  const computedTransactions: VendorLedgerTransaction[] = periodTransactions.map((tx) => {
    currentBalance = currentBalance + tx.credit - tx.debit;
    
    let nature: "Cr" | "Dr" | "Nil" = "Nil";
    if (Math.abs(currentBalance) < 0.01) {
      nature = "Nil";
    } else if (currentBalance > 0) {
      nature = "Cr";
    } else {
      nature = "Dr";
    }

    return {
      ...tx,
      running_balance: Math.abs(currentBalance),
      balance_nature: nature,
    };
  });

  // 6. Compute Financial KPI Totals
  const totalBilledGross = processedBills.reduce((sum, b) => sum + (b.total_invoice_value || 0), 0);
  const totalTaxable = processedBills.reduce((sum, b) => sum + (b.taxable_subtotal || 0), 0);
  const totalCgst = processedBills.reduce((sum, b) => sum + (b.total_cgst || 0), 0);
  const totalSgst = processedBills.reduce((sum, b) => sum + (b.total_sgst || 0), 0);
  const totalIgst = processedBills.reduce((sum, b) => sum + (b.total_igst || 0), 0);
  const totalGst = totalCgst + totalSgst + totalIgst;

  const totalPaid = computedTransactions
    .filter(t => t.transaction_type === "BANK_PAYMENT" || t.transaction_type === "PAYMENT_ADJUSTMENT" || t.transaction_type === "ADVANCE_PAYMENT")
    .reduce((sum, t) => sum + t.debit, 0);

  const totalDebitNotes = vendorNotes
    .filter(n => n.note_type === "DEBIT_NOTE" && n.status !== "Cancelled")
    .reduce((sum, n) => sum + (n.total_amount || 0), 0);

  const totalCreditNotes = vendorNotes
    .filter(n => n.note_type === "CREDIT_NOTE" && n.status !== "Cancelled")
    .reduce((sum, n) => sum + (n.total_amount || 0), 0);

  const totalTdsDeducted = processedBills.reduce((sum, b) => sum + (b.tds_amount || 0), 0);

  const unpaidCount = processedBills.filter(b => b.payment_status === "Unpaid").length;
  const partialCount = processedBills.filter(b => b.payment_status === "Partially Paid").length;
  const fullyPaidCount = processedBills.filter(b => b.payment_status === "Fully Paid").length;

  const openPoCount = poSummaries.filter(p => p.po_type === "Open Purchase Order").length;
  const closePoCount = poSummaries.filter(p => p.po_type === "Close Purchase Order").length;
  const totalPoValue = poSummaries.reduce((sum, p) => sum + (p.po_amount || 0), 0);

  const overdueAmount = processedBills
    .filter(b => b.is_overdue)
    .reduce((sum, b) => sum + b.outstanding_balance, 0);

  const notDueAmount = processedBills
    .filter(b => !b.is_overdue && b.outstanding_balance > 0)
    .reduce((sum, b) => sum + b.outstanding_balance, 0);

  const finalNetBalance = currentBalance;
  const finalNature: "Cr" | "Dr" | "Nil" = 
    Math.abs(finalNetBalance) < 0.01 
      ? "Nil" 
      : finalNetBalance > 0 
        ? "Cr" 
        : "Dr";

  const summary: VendorFinancialSummary = {
    vendor: displayVendor,
    opening_balance_amount: initialOpeningBalanceAmount,
    opening_balance_nature: initialOpeningNature === "CREDIT" ? "Cr" : "Dr",
    total_pos_count: poSummaries.length,
    open_pos_count: openPoCount,
    close_pos_count: closePoCount,
    total_po_value: totalPoValue,
    total_bills_count: processedBills.length,
    unpaid_bills_count: unpaidCount,
    partially_paid_bills_count: partialCount,
    fully_paid_bills_count: fullyPaidCount,
    total_billed_gross: totalBilledGross,
    total_taxable_amount: totalTaxable,
    total_gst_amount: totalGst,
    total_cgst: totalCgst,
    total_sgst: totalSgst,
    total_igst: totalIgst,
    total_amount_paid: totalPaid,
    total_tds_deducted: totalTdsDeducted,
    total_debit_notes_amount: totalDebitNotes,
    total_credit_notes_amount: totalCreditNotes,
    total_supplementary_amount: totalCreditNotes,
    current_outstanding_balance: Math.abs(finalNetBalance),
    running_balance_nature: finalNature,
    overdue_amount: overdueAmount,
    not_due_amount: notDueAmount,
    ageing_0_30: processedBills.filter(b => b.ageing_bucket === "0-30 Days").reduce((s, b) => s + b.outstanding_balance, 0),
    ageing_31_60: processedBills.filter(b => b.ageing_bucket === "31-60 Days").reduce((s, b) => s + b.outstanding_balance, 0),
    ageing_61_90: processedBills.filter(b => b.ageing_bucket === "61-90 Days").reduce((s, b) => s + b.outstanding_balance, 0),
    ageing_above_90: processedBills.filter(b => b.ageing_bucket === "Above 90 Days").reduce((s, b) => s + b.outstanding_balance, 0),
  };

  return {
    vendor: displayVendor,
    summary,
    transactions: computedTransactions,
    bills: processedBills,
    purchase_orders: poSummaries,
    payments: vendorBankPayments,
  };
}

