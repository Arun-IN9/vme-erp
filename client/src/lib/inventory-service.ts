import { supabase } from "@/integrations/supabase/client";
import { STEEL_MATERIAL_REQUIREMENTS } from "@/routes/element-drawings";
import { sanitizeElementSteelMatValues, steelMatValueKg, getElementDesignSteelKg } from "@/lib/steel-units";

// ============================================================================
// TYPES
// ============================================================================

export type InventoryCategory = "Concrete" | "Reinforcement" | "Strands" | string;

export type InventoryTransactionType =
  | "GRN_RECEIPT"
  | "GRN_REVERSAL"
  | "CASTING_ISSUE"
  | "PRODUCTION_ISSUE"
  | "TRANSFER_OUT"
  | "TRANSFER_IN"
  | "ADJUSTMENT_ADD"
  | "ADJUSTMENT_DEDUCT"
  | "RETURN_TO_VENDOR"
  | "RETURN_FROM_PRODUCTION"
  | "MANUAL_ADJUSTMENT"
  | "OPENING_STOCK";

export type InventoryReferenceType =
  | "GRN"
  | "PRODUCTION_CASTING"
  | "MATERIAL_ISSUE"
  | "STOCK_TRANSFER"
  | "STOCK_ADJUSTMENT"
  | "STOCK_RETURN"
  | "MANUAL";

export interface InventoryRawMaterial {
  id: string;
  material_code: string;
  material_name: string;
  category: InventoryCategory;
  uom: string;
  current_stock: number;
  min_level: number;
  unit_rate: number;
  mix_key: string | null;
  steel_key: string | null;
  aliases: string[];
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface InventoryLotBreakdownItem {
  grnNo?: string;
  lotNo: string;
  qty: number;
  rate: number;
  value: number;
}

export interface InventoryTransaction {
  id: string;
  material_id: string;
  material_name: string;
  transaction_type: InventoryTransactionType;
  quantity_delta: number;
  balance_after: number;
  uom: string;
  location_name?: string | null;
  reference_type: InventoryReferenceType;
  reference_id: string | null;
  reference_no: string | null;
  project_code: string | null;
  notes: string | null;
  batch_lot_no?: string | null;
  unit_rate?: number | null;
  total_value?: number | null;
  lot_breakdown?: InventoryLotBreakdownItem[] | string | null;
  created_at: string;
}

export interface InventoryLocationStock {
  id: string;
  material_id: string;
  location_name: string;
  current_stock: number;
  updated_at: string;
}

export interface InventoryMaterialIssue {
  id: string;
  issue_no: string;
  issue_date: string;
  location_name: string;
  project_code: string | null;
  production_order_no: string | null;
  material_id: string;
  material_name: string;
  quantity: number;
  uom: string;
  issued_to: string | null;
  purpose: string | null;
  remarks: string | null;
  created_at: string;
}

export interface InventoryStockTransfer {
  id: string;
  transfer_no: string;
  transfer_date: string;
  from_location: string;
  to_location: string;
  material_id: string;
  material_name: string;
  batch_lot_no?: string | null;
  quantity: number;
  uom: string;
  vehicle_no: string | null;
  driver_name: string | null;
  requested_by: string | null;
  status: "Completed" | "In Transit" | "Cancelled";
  remarks: string | null;
  created_at: string;
}

export interface InventoryStockAdjustment {
  id: string;
  adjustment_no: string;
  adjustment_date: string;
  location_name: string;
  material_id: string;
  material_name: string;
  adjustment_type: "Shortage" | "Excess" | "Damage" | "Wastage" | "Audit Correction";
  previous_stock: number;
  quantity_delta: number;
  new_stock: number;
  uom: string;
  unit_rate: number;
  value_impact: number;
  reason: string;
  approved_by: string | null;
  created_at: string;
}

export interface InventoryStockReturn {
  id: string;
  return_no: string;
  return_date: string;
  return_type: "Return to Vendor" | "Return from Production";
  location_name: string;
  material_id: string;
  material_name: string;
  quantity: number;
  uom: string;
  vendor_name: string | null;
  linked_grn_no: string | null;
  linked_po_no: string | null;
  project_code: string | null;
  reason: string;
  status: "Completed" | "Pending Credit Note";
  remarks: string | null;
  created_at: string;
}

export type StockLayerType = "GRN_RECEIPT" | "STOCK_TRANSFER_IN" | "OPENING_STOCK";

export interface InventoryStockLayer {
  id: string;
  material_id: string;
  material_name: string;
  location_name: string;
  layer_type: StockLayerType;
  receipt_date: string;
  received_qty: number;
  remaining_qty: number;
  uom: string;
  unit_rate: number;
  reference_no: string;
  reference_id?: string | null;
  source_location?: string | null;
  original_grn_no?: string | null;
  created_at: string;
  updated_at?: string;
}

export interface StockForecastRow {
  materialId: string;
  materialName: string;
  category: string;
  uom: string;
  currentStock: number;
  minLevel: number;
  requiredDemand: number;
  incomingPoQty: number;
  projectedBalance: number;
  shortage: number;
  earliestStockOutDate: string | null;
  status: "Shortage" | "Low Stock" | "Sufficient";
}

export interface StockShortfall {
  materialId: string;
  materialName: string;
  category: string;
  uom: string;
  required: number;
  available: number;
  shortage: number;
}

export interface CastingDeductionResult {
  ok: boolean;
  shortfalls: StockShortfall[];
  deductedMaterialsCount: number;
  totalConcreteVol: number;
  totalSteelMT: number;
  message: string;
}

export interface GrnSyncResult {
  matchedCount: number;
  autoCreatedCount: number;
  unmatchedItems: string[];
  updatedCount: number;
}

export interface GrnMaterialSummary {
  materialId: string;
  lastGrnNumber: string;
  lastPoNumber: string;
  lastVendorName: string;
  lastReceiptDate: string;
  lastReceiptTs: number;
  totalGrnAccepted: number;
  grnCount: number;
}

export interface GrnLikeRecord {
  id: string;
  grn_number: string;
  receipt_date?: string;
  po_id?: string;
  po_number?: string;
  vendor_name?: string;
  storage_location?: string;
  delivery_challan_no?: string;
  batch_lot_number?: string;
  qc_test_result?: string;
  status?: string;
  created_at?: string;
  items?: Array<{
    item_code?: string;
    item_name?: string;
    work_type_name?: string;
    description?: string;
    specification?: string;
    storage_location?: string;
    uom?: string;
    received_qty?: number;
    rejected_qty?: number;
    accepted_qty?: number;
    batch_lot_no?: string;
    rate?: number;
    unit_rate?: number;
  }>;
}

// ============================================================================
// OPTION B: HARDCODED CONCRETE MIX DESIGNS (from mrp.tsx, per 1 m³)
// ============================================================================

export const MRP_MIX_DESIGNS: Record<
  string,
  { agg12: number; agg20: number; admix: number; cement: number; flyash: number; msand: number }
> = {
  M30: { agg12: 0.40, agg20: 0.50, admix: 2.00, cement: 0.35, flyash: 0, msand: 0.80 },
  M40: { agg12: 0.45, agg20: 0.50, admix: 1.50, cement: 0.35, flyash: 0.23, msand: 0.85 },
  M50: { agg12: 0.50, agg20: 0.53, admix: 3.00, cement: 0.30, flyash: 0.23, msand: 0.82 },
  "M50-HCS": { agg12: 0.92, agg20: 0, admix: 3.00, cement: 0.40, flyash: 0.23, msand: 0.98 },
  M60: { agg12: 1.10, agg20: 0, admix: 3.00, cement: 0.45, flyash: 0.20, msand: 0.90 },
};

// ============================================================================
// DEFAULT 47 RAW MATERIALS SEED LIST (FROM USER SHEET)
// ============================================================================

export const DEFAULT_RAW_MATERIALS: Array<
  Omit<InventoryRawMaterial, "id" | "is_active" | "created_at" | "updated_at">
> = [
  // Concrete (30)
  { material_code: "RM-CON-001", material_name: "12mm Aggregate", category: "Concrete", uom: "Tn", current_stock: 0, min_level: 10, unit_rate: 1250, mix_key: "agg12", steel_key: null, aliases: ["12.5mm Aggregate", "12mm Agg", "Aggregate 12mm", "Aggregate 12.5mm"] },
  { material_code: "RM-CON-002", material_name: "20mm Aggregate", category: "Concrete", uom: "Tn", current_stock: 0, min_level: 10, unit_rate: 1250, mix_key: "agg20", steel_key: null, aliases: ["Aggregate 20mm", "20mm Agg"] },
  { material_code: "RM-CON-003", material_name: "40mm Blue Metal", category: "Concrete", uom: "Tn", current_stock: 0, min_level: 5, unit_rate: 1100, mix_key: null, steel_key: null, aliases: ["40mm Aggregate", "Blue Metal 40mm"] },
  { material_code: "RM-CON-004", material_name: "Admixture", category: "Concrete", uom: "Ltrs", current_stock: 0, min_level: 100, unit_rate: 130, mix_key: "admix", steel_key: null, aliases: ["Chemical Admixture", "Superplasticizer"] },
  { material_code: "RM-CON-005", material_name: "Aluminium Powder-PY-ALU. POWDER  - CO66", category: "Concrete", uom: "Kg", current_stock: 0, min_level: 5, unit_rate: 0, mix_key: null, steel_key: null, aliases: ["Aluminium Powder", "PY-ALU POWDER CO66"] },
  { material_code: "RM-CON-006", material_name: "Bindonite", category: "Concrete", uom: "Kg", current_stock: 0, min_level: 25, unit_rate: 0, mix_key: null, steel_key: null, aliases: ["Bentonite"] },
  { material_code: "RM-CON-007", material_name: "Calsium Formate", category: "Concrete", uom: "Kg", current_stock: 0, min_level: 25, unit_rate: 0, mix_key: null, steel_key: null, aliases: ["Calcium Formate"] },
  { material_code: "RM-CON-008", material_name: "Cement Bag-50Kg OPC", category: "Concrete", uom: "Bags", current_stock: 0, min_level: 50, unit_rate: 420, mix_key: null, steel_key: null, aliases: ["Cement OPC 53", "Cement OPC 50Kg", "OPC 53 Cement Bag"] },
  { material_code: "RM-CON-009", material_name: "Cement Bags - 50 Kgs PPC", category: "Concrete", uom: "Bags", current_stock: 0, min_level: 50, unit_rate: 390, mix_key: null, steel_key: null, aliases: ["Cement PPC 50Kg", "PPC Cement Bag"] },
  { material_code: "RM-CON-010", material_name: "Cement Bulker OPC 53G", category: "Concrete", uom: "Tn", current_stock: 0, min_level: 15, unit_rate: 5650, mix_key: "cement", steel_key: null, aliases: ["Cement", "Cement Bulker", "OPC 53G Bulker", "OPC 53 Cement", "Bulk Cement"] },
  { material_code: "RM-CON-011", material_name: "Concria Dry-shake- Red-25Kg", category: "Concrete", uom: "Bags", current_stock: 0, min_level: 10, unit_rate: 0, mix_key: null, steel_key: null, aliases: ["Concria Dry Shake Red"] },
  { material_code: "RM-CON-012", material_name: "Concria Nano Silicate", category: "Concrete", uom: "Ltrs", current_stock: 0, min_level: 20, unit_rate: 0, mix_key: null, steel_key: null, aliases: [] },
  { material_code: "RM-CON-013", material_name: "Concria Shield Sealer", category: "Concrete", uom: "Ltrs", current_stock: 0, min_level: 20, unit_rate: 0, mix_key: null, steel_key: null, aliases: [] },
  { material_code: "RM-CON-014", material_name: "Copper coted Steel Fibre Dia0.30mm-Lengt-13mm", category: "Concrete", uom: "Kg", current_stock: 0, min_level: 25, unit_rate: 0, mix_key: null, steel_key: null, aliases: ["Copper Coated Steel Fibre", "Steel Fibre 0.30mm"] },
  { material_code: "RM-CON-015", material_name: "Fiber- Cem Fil Anti-Crak HP 67/36 S48", category: "Concrete", uom: "Kg", current_stock: 0, min_level: 20, unit_rate: 0, mix_key: null, steel_key: null, aliases: ["Cem Fil Anti-Crak HP"] },
  { material_code: "RM-CON-016", material_name: "Fiber- PP Fibre-12mm", category: "Concrete", uom: "Kg", current_stock: 0, min_level: 20, unit_rate: 0, mix_key: null, steel_key: null, aliases: ["PP Fibre 12mm", "Polypropylene Fiber"] },
  { material_code: "RM-CON-017", material_name: "Fiber-Cem-FIL Anti-Crak(R) HD 12mm", category: "Concrete", uom: "Kg", current_stock: 0, min_level: 20, unit_rate: 0, mix_key: null, steel_key: null, aliases: ["Cem Fil Anti-Crak HD 12mm"] },
  { material_code: "RM-CON-018", material_name: "Flyash", category: "Concrete", uom: "Tn", current_stock: 0, min_level: 5, unit_rate: 1000, mix_key: "flyash", steel_key: null, aliases: ["Fly Ash", "Fly-Ash"] },
  { material_code: "RM-CON-019", material_name: "GGBS-JSW Brand-50Kg bag", category: "Concrete", uom: "Bags", current_stock: 0, min_level: 20, unit_rate: 0, mix_key: null, steel_key: null, aliases: ["GGBS", "GGBS 50Kg"] },
  { material_code: "RM-CON-020", material_name: "MA.P.E./C-C 8008", category: "Concrete", uom: "Kg", current_stock: 0, min_level: 10, unit_rate: 0, mix_key: null, steel_key: null, aliases: ["MAPE C-C 8008"] },
  { material_code: "RM-CON-021", material_name: "Metal Sand", category: "Concrete", uom: "Tn", current_stock: 0, min_level: 15, unit_rate: 1250, mix_key: "msand", steel_key: null, aliases: ["M-Sand", "M Sand", "Manufactured Sand", "River Sand"] },
  { material_code: "RM-CON-022", material_name: "PVA Fiber", category: "Concrete", uom: "Kg", current_stock: 0, min_level: 10, unit_rate: 0, mix_key: null, steel_key: null, aliases: ["PVA Fibre"] },
  { material_code: "RM-CON-023", material_name: "RMC-M 7.5", category: "Concrete", uom: "m³", current_stock: 0, min_level: 0, unit_rate: 0, mix_key: null, steel_key: null, aliases: ["RMC M7.5", "RMC-M7.5"] },
  { material_code: "RM-CON-024", material_name: "RMC-M10", category: "Concrete", uom: "m³", current_stock: 0, min_level: 0, unit_rate: 0, mix_key: null, steel_key: null, aliases: ["RMC M10"] },
  { material_code: "RM-CON-025", material_name: "RMC-M20", category: "Concrete", uom: "m³", current_stock: 0, min_level: 0, unit_rate: 0, mix_key: null, steel_key: null, aliases: ["RMC M20"] },
  { material_code: "RM-CON-026", material_name: "RMC-M25", category: "Concrete", uom: "m³", current_stock: 0, min_level: 0, unit_rate: 0, mix_key: null, steel_key: null, aliases: ["RMC M25"] },
  { material_code: "RM-CON-027", material_name: "RMC-M30", category: "Concrete", uom: "m³", current_stock: 0, min_level: 0, unit_rate: 0, mix_key: null, steel_key: null, aliases: ["RMC M30"] },
  { material_code: "RM-CON-028", material_name: "RMC-M35", category: "Concrete", uom: "m³", current_stock: 0, min_level: 0, unit_rate: 0, mix_key: null, steel_key: null, aliases: ["RMC M35"] },
  { material_code: "RM-CON-029", material_name: "RMC-M40", category: "Concrete", uom: "m³", current_stock: 0, min_level: 0, unit_rate: 0, mix_key: null, steel_key: null, aliases: ["RMC M40"] },
  { material_code: "RM-CON-030", material_name: "RMC-M50", category: "Concrete", uom: "m³", current_stock: 0, min_level: 0, unit_rate: 0, mix_key: null, steel_key: null, aliases: ["RMC M50"] },

  // Reinforcement (13)
  { material_code: "RM-REINF-001", material_name: "GI Weld Mesh 12*12*0.8mm", category: "Reinforcement", uom: "Sqm", current_stock: 0, min_level: 50, unit_rate: 0, mix_key: null, steel_key: "gi_weld_mesh_12_12_0_8", aliases: ["GI Weld Mesh 12x12x0.8mm"] },
  { material_code: "RM-REINF-002", material_name: "GI Weld Mesh 18*18*1.2mm", category: "Reinforcement", uom: "Sqm", current_stock: 0, min_level: 50, unit_rate: 0, mix_key: null, steel_key: "gi_weld_mesh_18_18_1_2", aliases: ["GI Weld Mesh 18x18x1.2mm"] },
  { material_code: "RM-REINF-003", material_name: "MS Weld Mesh 100*100*4mm", category: "Reinforcement", uom: "Sqm", current_stock: 0, min_level: 50, unit_rate: 0, mix_key: null, steel_key: "ms_weld_mesh_100_100_4", aliases: ["MS Weld Mesh 100x100x4mm"] },
  { material_code: "RM-REINF-004", material_name: "MS Weld Mesh 100*100*5mm", category: "Reinforcement", uom: "Sqm", current_stock: 0, min_level: 50, unit_rate: 0, mix_key: null, steel_key: "ms_weld_mesh_100_100_5", aliases: ["MS Weld Mesh 100x100x5mm"] },
  { material_code: "RM-REINF-005", material_name: "MS Weld Mesh 75*75*2.5mm", category: "Reinforcement", uom: "Sqm", current_stock: 0, min_level: 50, unit_rate: 0, mix_key: null, steel_key: "ms_weld_mesh_75_75_2_5", aliases: ["MS Weld Mesh 75x75x2.5mm"] },
  { material_code: "RM-REINF-006", material_name: "Steel - 06mm", category: "Reinforcement", uom: "MT", current_stock: 0, min_level: 2, unit_rate: 61000, mix_key: null, steel_key: "steel_06", aliases: ["Steel 6mm", "Steel 06mm", "TMT 6mm", "TMT 06mm", "Fe500 6mm"] },
  { material_code: "RM-REINF-007", material_name: "Steel - 08mm", category: "Reinforcement", uom: "MT", current_stock: 0, min_level: 2, unit_rate: 61000, mix_key: null, steel_key: "steel_08", aliases: ["Steel 8mm", "Steel 08mm", "TMT 8mm", "TMT 08mm", "Fe500 8mm"] },
  { material_code: "RM-REINF-008", material_name: "Steel - 10mm", category: "Reinforcement", uom: "MT", current_stock: 0, min_level: 2, unit_rate: 61000, mix_key: null, steel_key: "steel_10", aliases: ["Steel 10mm", "TMT 10mm", "Fe500 10mm"] },
  { material_code: "RM-REINF-009", material_name: "Steel - 12mm", category: "Reinforcement", uom: "MT", current_stock: 0, min_level: 5, unit_rate: 61000, mix_key: null, steel_key: "steel_12", aliases: ["Steel 12mm", "TMT 12mm", "Steel Fe500 12mm", "TMT Rebar Fe500D 12mm"] },
  { material_code: "RM-REINF-010", material_name: "Steel - 16mm", category: "Reinforcement", uom: "MT", current_stock: 0, min_level: 5, unit_rate: 61000, mix_key: null, steel_key: "steel_16", aliases: ["Steel 16mm", "TMT 16mm", "Steel Fe500 16mm", "TMT Rebar Fe500D 16mm"] },
  { material_code: "RM-REINF-011", material_name: "Steel - 20mm", category: "Reinforcement", uom: "MT", current_stock: 0, min_level: 2, unit_rate: 61000, mix_key: null, steel_key: "steel_20", aliases: ["Steel 20mm", "TMT 20mm", "Steel Fe500 20mm"] },
  { material_code: "RM-REINF-012", material_name: "Steel - 25mm", category: "Reinforcement", uom: "MT", current_stock: 0, min_level: 2, unit_rate: 61000, mix_key: null, steel_key: "steel_25", aliases: ["Steel 25mm", "TMT 25mm", "Steel Fe500 25mm"] },
  { material_code: "RM-REINF-013", material_name: "Steel - 32mm", category: "Reinforcement", uom: "MT", current_stock: 0, min_level: 2, unit_rate: 61000, mix_key: null, steel_key: "steel_32", aliases: ["Steel 32mm", "TMT 32mm", "Steel Fe500 32mm"] },

  // Strands (4)
  { material_code: "RM-STR-001", material_name: "3mm 3ply wire", category: "Strands", uom: "MT", current_stock: 0, min_level: 1, unit_rate: 70000, mix_key: null, steel_key: "3mm_3ply_wire", aliases: ["3mm 3 ply wire", "3 ply wire"] },
  { material_code: "RM-STR-002", material_name: "Strands 15.9mm Unoiled (HTS-LRPC)", category: "Strands", uom: "MT", current_stock: 0, min_level: 2, unit_rate: 70000, mix_key: null, steel_key: "strands_15_2", aliases: ["Strands 15.2mm Unoiled (HTS-LRPC)", "Strands 15.9mm", "Strands 15.2mm", "HTS-LRPC 15.9mm"] },
  { material_code: "RM-STR-003", material_name: "Strands 12.9mm Unoiled (HTS-LRPC)", category: "Strands", uom: "MT", current_stock: 0, min_level: 2, unit_rate: 70000, mix_key: null, steel_key: "strands_12_9", aliases: ["Strands 12.9mm", "HTS-LRPC 12.9mm"] },
  { material_code: "RM-STR-004", material_name: "Strands 9.5mm Unoiled (HTS-LRPC)", category: "Strands", uom: "MT", current_stock: 0, min_level: 2, unit_rate: 70000, mix_key: null, steel_key: "strands_9_5", aliases: ["Strands 9.5mm", "HTS-LRPC 9.5mm"] },
];

// ============================================================================
// LOCAL STORAGE FALLBACK KEYS & HELPERS
// ============================================================================

const LOCAL_MATERIALS_KEY = "precast:inventory_raw_materials_v1";
const LOCAL_TRANSACTIONS_KEY = "precast:inventory_transactions_v1";

let cachedDbMode: "unknown" | "supabase" | "local_fallback" = "unknown";

function round4(n: number): number {
  return Math.round((Number(n) || 0) * 10000) / 10000;
}

function makeUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function isMissingTableError(error: any): boolean {
  if (!error) return false;
  const code = String(error.code || "");
  const msg = String(error.message || "").toLowerCase();
  return (
    code === "42P01" ||
    code === "PGRST205" ||
    msg.includes("does not exist") ||
    msg.includes("could not find the table") ||
    msg.includes("schema cache")
  );
}

const inMemoryInventory: Record<string, any[]> = {};

function readLocalMaterials(): InventoryRawMaterial[] {
  if (inMemoryInventory[LOCAL_MATERIALS_KEY]?.length) {
    return inMemoryInventory[LOCAL_MATERIALS_KEY];
  }
  const now = new Date().toISOString();
  const seeded: InventoryRawMaterial[] = DEFAULT_RAW_MATERIALS.map((m) => ({
    ...m,
    id: makeUuid(),
    is_active: true,
    created_at: now,
    updated_at: now,
  }));
  inMemoryInventory[LOCAL_MATERIALS_KEY] = seeded;
  return seeded;
}

function writeLocalMaterials(list: InventoryRawMaterial[]) {
  inMemoryInventory[LOCAL_MATERIALS_KEY] = list;
}

function readLocalTransactions(): InventoryTransaction[] {
  return inMemoryInventory[LOCAL_TRANSACTIONS_KEY] || [];
}

function writeLocalTransactions(list: InventoryTransaction[]) {
  inMemoryInventory[LOCAL_TRANSACTIONS_KEY] = list;
}

export function getInventoryStorageMode(): "unknown" | "supabase" | "local_fallback" {
  return cachedDbMode;
}

export function resetInventoryStorageModeCache() {
  cachedDbMode = "unknown";
}

// ============================================================================
// CRUD: INVENTORY RAW MATERIALS & TRANSACTIONS
// ============================================================================

export async function fetchInventoryMaterials(): Promise<InventoryRawMaterial[]> {
  try {
    const { data, error } = await (supabase as any)
      .from("inventory_raw_materials")
      .select("*")
      .eq("is_active", true)
      .order("category", { ascending: true })
      .order("material_code", { ascending: true });

    if (error) {
      if (isMissingTableError(error)) {
        cachedDbMode = "local_fallback";
        return readLocalMaterials().filter((m) => m.is_active !== false);
      }
      throw error;
    }

    cachedDbMode = "supabase";
    const rows = (data || []) as InventoryRawMaterial[];

    // Auto-seed Supabase Cloud table on first run if empty
    if (rows.length === 0) {
      await syncDefaultRawMaterialsToDb();
      const { data: seededData } = await (supabase as any)
        .from("inventory_raw_materials")
        .select("*")
        .eq("is_active", true)
        .order("category", { ascending: true })
        .order("material_code", { ascending: true });
      return (seededData || []) as InventoryRawMaterial[];
    }

    return rows.map((r) => ({
      ...r,
      current_stock: Number(r.current_stock) || 0,
      min_level: Number(r.min_level) || 0,
      unit_rate: Number(r.unit_rate) || 0,
      aliases: Array.isArray(r.aliases) ? r.aliases : [],
    }));
  } catch (err) {
    console.warn("[Inventory] Falling back to local storage:", err);
    cachedDbMode = "local_fallback";
    return readLocalMaterials().filter((m) => m.is_active !== false);
  }
}

export async function syncDefaultRawMaterialsToDb(): Promise<{ added: number; mode: string }> {
  try {
    const { data: existing, error } = await (supabase as any)
      .from("inventory_raw_materials")
      .select("material_name, material_code");

    if (error) {
      if (isMissingTableError(error)) {
        cachedDbMode = "local_fallback";
        const local = readLocalMaterials();
        const existingNames = new Set(local.map((m) => m.material_name.toLowerCase()));
        const now = new Date().toISOString();
        let added = 0;
        DEFAULT_RAW_MATERIALS.forEach((def) => {
          if (!existingNames.has(def.material_name.toLowerCase())) {
            local.push({ ...def, id: makeUuid(), is_active: true, created_at: now, updated_at: now });
            added++;
          }
        });
        writeLocalMaterials(local);
        return { added, mode: "local_fallback" };
      }
      throw error;
    }

    cachedDbMode = "supabase";
    const existingNames = new Set((existing || []).map((e: any) => String(e.material_name || "").toLowerCase()));
    const existingCodes = new Set((existing || []).map((e: any) => String(e.material_code || "").toLowerCase()));

    const missing = DEFAULT_RAW_MATERIALS.filter(
      (def) =>
        !existingNames.has(def.material_name.toLowerCase()) &&
        !existingCodes.has(def.material_code.toLowerCase())
    );

    if (missing.length > 0) {
      const { error: insertErr } = await (supabase as any)
        .from("inventory_raw_materials")
        .insert(missing);
      if (insertErr) throw insertErr;
    }

    return { added: missing.length, mode: "supabase" };
  } catch (err) {
    console.warn("[Inventory] syncDefaultRawMaterialsToDb error:", err);
    return { added: 0, mode: cachedDbMode };
  }
}

export async function fetchInventoryTransactions(limit = 300): Promise<InventoryTransaction[]> {
  try {
    const { data, error } = await (supabase as any)
      .from("inventory_transactions")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(limit);

    if (error) {
      if (isMissingTableError(error)) {
        cachedDbMode = "local_fallback";
        return readLocalTransactions().slice(0, limit);
      }
      throw error;
    }

    cachedDbMode = "supabase";
    return (data || []).map((t: any) => ({
      ...t,
      quantity_delta: Number(t.quantity_delta) || 0,
      balance_after: Number(t.balance_after) || 0,
      batch_lot_no: t.batch_lot_no || null,
      unit_rate: t.unit_rate !== undefined && t.unit_rate !== null ? Number(t.unit_rate) : null,
      total_value: t.total_value !== undefined && t.total_value !== null ? Number(t.total_value) : null,
      lot_breakdown: t.lot_breakdown || null,
    }));
  } catch {
    cachedDbMode = "local_fallback";
    return readLocalTransactions().slice(0, limit);
  }
}

export function generateNextMaterialCode(existing: InventoryRawMaterial[], category: string): string {
  const catLower = category.toLowerCase();
  const prefix = catLower.includes("conc")
    ? "RM-CON"
    : catLower.includes("reinf") || catLower.includes("steel")
    ? "RM-REINF"
    : catLower.includes("strand")
    ? "RM-STR"
    : "RM-OTH";

  let maxNum = 0;
  existing.forEach((m) => {
    if (m.material_code?.startsWith(prefix + "-")) {
      const num = parseInt(m.material_code.split("-").pop() || "0", 10);
      if (!isNaN(num) && num > maxNum) maxNum = num;
    }
  });

  return `${prefix}-${String(maxNum + 1).padStart(3, "0")}`;
}

export async function createInventoryMaterial(input: {
  material_code?: string;
  material_name: string;
  category: string;
  uom: string;
  current_stock: number;
  min_level: number;
  unit_rate: number;
  aliases?: string[];
  mix_key?: string | null;
  steel_key?: string | null;
}): Promise<InventoryRawMaterial> {
  const existing = await fetchInventoryMaterials();
  const cleanName = input.material_name.trim();
  if (!cleanName) throw new Error("Material name is required");

  if (existing.some((m) => m.material_name.toLowerCase() === cleanName.toLowerCase())) {
    throw new Error(`Material "${cleanName}" already exists in Inventory.`);
  }

  const code = input.material_code?.trim() || generateNextMaterialCode(existing, input.category);
  const openingStock = round4(Number(input.current_stock) || 0);
  const payload = {
    material_code: code,
    material_name: cleanName,
    category: input.category.trim() || "Concrete",
    uom: input.uom.trim() || "Tn",
    current_stock: openingStock,
    min_level: round4(Number(input.min_level) || 0),
    unit_rate: Number(input.unit_rate) || 0,
    aliases: input.aliases || [],
    mix_key: input.mix_key ?? null,
    steel_key: input.steel_key ?? null,
    is_active: true,
  };

  if (cachedDbMode === "local_fallback") {
    const now = new Date().toISOString();
    const created: InventoryRawMaterial = { ...payload, id: makeUuid(), created_at: now, updated_at: now };
    const list = readLocalMaterials();
    list.push(created);
    writeLocalMaterials(list);

    if (openingStock !== 0) {
      const txs = readLocalTransactions();
      txs.unshift({
        id: makeUuid(),
        material_id: created.id,
        material_name: created.material_name,
        transaction_type: "OPENING_STOCK",
        quantity_delta: openingStock,
        balance_after: openingStock,
        uom: created.uom,
        reference_type: "MANUAL",
        reference_id: created.id,
        reference_no: "OPENING",
        project_code: null,
        notes: "Initial opening stock on creation",
        created_at: now,
      });
      writeLocalTransactions(txs);
    }
    return created;
  }

  const { data, error } = await (supabase as any)
    .from("inventory_raw_materials")
    .insert(payload)
    .select("*")
    .single();
  if (error) throw error;

  const created = data as InventoryRawMaterial;
  if (openingStock !== 0) {
    await (supabase as any).from("inventory_transactions").insert({
      material_id: created.id,
      material_name: created.material_name,
      transaction_type: "OPENING_STOCK",
      quantity_delta: openingStock,
      balance_after: openingStock,
      uom: created.uom,
      reference_type: "MANUAL",
      reference_id: created.id,
      reference_no: "OPENING",
      project_code: null,
      notes: "Initial opening stock on creation",
    });
  }

  return created;
}

export async function updateInventoryMaterial(
  id: string,
  updates: Partial<{
    material_code: string;
    material_name: string;
    category: string;
    uom: string;
    min_level: number;
    unit_rate: number;
    aliases: string[];
    mix_key: string | null;
    steel_key: string | null;
  }>
): Promise<void> {
  const cleanUpdates = {
    ...updates,
    updated_at: new Date().toISOString(),
  };

  if (cachedDbMode === "local_fallback") {
    const list = readLocalMaterials();
    const idx = list.findIndex((m) => m.id === id);
    if (idx >= 0) {
      list[idx] = { ...list[idx], ...cleanUpdates };
      writeLocalMaterials(list);
    }
    return;
  }

  const { error } = await (supabase as any)
    .from("inventory_raw_materials")
    .update(cleanUpdates)
    .eq("id", id);
  if (error) throw error;
}

export async function deleteInventoryMaterial(id: string): Promise<void> {
  if (cachedDbMode === "local_fallback") {
    const list = readLocalMaterials().map((m) => (m.id === id ? { ...m, is_active: false } : m));
    writeLocalMaterials(list);
    return;
  }

  const { error } = await (supabase as any)
    .from("inventory_raw_materials")
    .update({ is_active: false, updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) throw error;
}

export async function adjustInventoryStock(params: {
  materialId: string;
  mode: "add" | "deduct" | "set";
  amount: number;
  notes?: string;
  referenceNo?: string;
}): Promise<{ newBalance: number; delta: number }> {
  const materials = await fetchInventoryMaterials();
  const mat = materials.find((m) => m.id === params.materialId);
  if (!mat) throw new Error("Material not found");

  const current = round4(mat.current_stock);
  const val = round4(Math.max(0, Number(params.amount) || 0));

  let newBalance = current;
  if (params.mode === "add") newBalance = round4(current + val);
  else if (params.mode === "deduct") newBalance = round4(Math.max(0, current - val));
  else newBalance = val;

  const delta = round4(newBalance - current);
  if (Math.abs(delta) < 0.00001) {
    return { newBalance, delta: 0 };
  }

  const now = new Date().toISOString();
  const txRow = {
    material_id: mat.id,
    material_name: mat.material_name,
    transaction_type: "MANUAL_ADJUSTMENT" as InventoryTransactionType,
    quantity_delta: delta,
    balance_after: newBalance,
    uom: mat.uom,
    reference_type: "MANUAL" as const,
    reference_id: mat.id,
    reference_no: params.referenceNo?.trim() || "MANUAL-ADJ",
    project_code: null,
    notes: params.notes?.trim() || `Manual stock ${params.mode} (${current} → ${newBalance} ${mat.uom})`,
  };

  if (cachedDbMode === "local_fallback") {
    const list = readLocalMaterials();
    const idx = list.findIndex((m) => m.id === mat.id);
    if (idx >= 0) {
      list[idx] = { ...list[idx], current_stock: newBalance, updated_at: now };
      writeLocalMaterials(list);
    }
    const txs = readLocalTransactions();
    txs.unshift({ ...txRow, id: makeUuid(), created_at: now });
    writeLocalTransactions(txs);
    return { newBalance, delta };
  }

  const { error: updErr } = await (supabase as any)
    .from("inventory_raw_materials")
    .update({ current_stock: newBalance, updated_at: now })
    .eq("id", mat.id);
  if (updErr) throw updErr;

  const { error: txErr } = await (supabase as any)
    .from("inventory_transactions")
    .insert(txRow);
  if (txErr) throw txErr;

  return { newBalance, delta };
}

// ============================================================================
// SMART MATERIAL MATCHING & UNIT CONVERSION
// ============================================================================

function normalizeText(s: string): string {
  return String(s || "")
    .toLowerCase()
    .replace(/[^a-z0-9.]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function resolveInventoryMaterial(
  materials: InventoryRawMaterial[],
  queryNameOrCode: string
): InventoryRawMaterial | null {
  const raw = String(queryNameOrCode || "").trim();
  if (!raw) return null;
  const lower = raw.toLowerCase();
  const norm = normalizeText(raw);

  // 1. Exact match on name or code
  const exact = materials.find(
    (m) => m.material_name.toLowerCase() === lower || m.material_code.toLowerCase() === lower
  );
  if (exact) return exact;

  // 2. Exact match on aliases
  const aliasExact = materials.find((m) =>
    (m.aliases || []).some((a) => a.toLowerCase() === lower || normalizeText(a) === norm)
  );
  if (aliasExact) return aliasExact;

  // 3. Normalized match on material_name
  const normMatch = materials.find((m) => normalizeText(m.material_name) === norm);
  if (normMatch) return normMatch;

  // 4. Smart keyword rules for common Purchase/GRN naming conventions
  // Steel diameters (e.g., "TMT Rebar Fe500D 16mm", "Steel Fe500 12mm", "8mm TMT")
  if (norm.includes("steel") || norm.includes("tmt") || norm.includes("rebar") || norm.includes("fe500")) {
    const diaMatch = norm.match(/\b0?(6|8|10|12|16|20|25|32)\s*mm\b/);
    if (diaMatch) {
      const padded = diaMatch[1].padStart(2, "0");
      const steelMat = materials.find((m) => m.steel_key === `steel_${padded}`);
      if (steelMat) return steelMat;
    }
  }

  // Strands (9.5, 12.9, 15.2/15.9, 3mm 3ply)
  if (norm.includes("strand") || norm.includes("hts") || norm.includes("lrpc")) {
    if (norm.includes("15.9") || norm.includes("15.2")) {
      return materials.find((m) => m.steel_key === "strands_15_2") || null;
    }
    if (norm.includes("12.9")) {
      return materials.find((m) => m.steel_key === "strands_12_9") || null;
    }
    if (norm.includes("9.5")) {
      return materials.find((m) => m.steel_key === "strands_9_5") || null;
    }
  }
  if (norm.includes("3ply") || (norm.includes("3mm") && norm.includes("wire"))) {
    return materials.find((m) => m.steel_key === "3mm_3ply_wire") || null;
  }

  // Concrete batching ingredients
  if (norm.includes("12.5mm") || (norm.includes("12mm") && norm.includes("agg"))) {
    return materials.find((m) => m.mix_key === "agg12") || null;
  }
  if (norm.includes("20mm") && norm.includes("agg")) {
    return materials.find((m) => m.mix_key === "agg20") || null;
  }
  if (norm.includes("40mm") && (norm.includes("blue") || norm.includes("metal") || norm.includes("agg"))) {
    return materials.find((m) => normalizeText(m.material_name).includes("40mm")) || null;
  }
  if (norm.includes("m sand") || norm.includes("msand") || norm.includes("metal sand")) {
    return materials.find((m) => m.mix_key === "msand") || null;
  }
  if (norm.includes("flyash") || norm.includes("fly ash")) {
    return materials.find((m) => m.mix_key === "flyash") || null;
  }
  if (norm.includes("admix") || norm.includes("superplasticizer")) {
    return materials.find((m) => m.mix_key === "admix") || null;
  }
  if (norm.includes("cement")) {
    if (norm.includes("ppc")) {
      return materials.find((m) => m.material_name === "Cement Bags - 50 Kgs PPC") || null;
    }
    if (norm.includes("bag") || norm.includes("50kg") || norm.includes("50 kg")) {
      return materials.find((m) => m.material_name === "Cement Bag-50Kg OPC") || null;
    }
    return materials.find((m) => m.mix_key === "cement") || null;
  }

  // 5. Partial substring containment (longest material name first to avoid false hits)
  const sortedByLen = [...materials].sort((a, b) => b.material_name.length - a.material_name.length);
  const partial = sortedByLen.find((m) => {
    const mn = normalizeText(m.material_name);
    return mn.length >= 4 && (norm.includes(mn) || mn.includes(norm));
  });
  return partial || null;
}

export function convertQuantityToMaterialUom(qty: number, sourceUom?: string, targetUom?: string): number {
  const q = Number(qty) || 0;
  if (!sourceUom || !targetUom) return round4(q);

  const src = sourceUom.trim().toLowerCase();
  const tgt = targetUom.trim().toLowerCase();
  if (src === tgt) return round4(q);

  const isKg = (u: string) => u === "kg" || u === "kgs" || u === "kilogram" || u === "kilograms";
  const isTon = (u: string) => u === "tn" || u === "mt" || u === "ton" || u === "tons" || u === "tonne" || u === "tonnes";
  const isBag = (u: string) => u === "bag" || u === "bags";

  if (isKg(src) && isTon(tgt)) return round4(q / 1000);
  if (isTon(src) && isKg(tgt)) return round4(q * 1000);
  if (isBag(src) && isTon(tgt)) return round4(q * 0.05); // 50kg bag = 0.05 Tn
  if (isTon(src) && isBag(tgt)) return round4(q * 20);

  return round4(q);
}

// ============================================================================
// TRIGGER 1: PURCHASE GRN -> INVENTORY STOCK ADDITION (IDEMPOTENT DELTA SYNC)
// ============================================================================

async function fetchTransactionsByReference(
  referenceType: "GRN" | "PRODUCTION_CASTING",
  referenceIds: string[]
): Promise<InventoryTransaction[]> {
  const cleanIds = referenceIds.filter(Boolean);
  if (cleanIds.length === 0) return [];

  if (cachedDbMode === "local_fallback") {
    return readLocalTransactions().filter(
      (t) => t.reference_type === referenceType && t.reference_id && cleanIds.includes(t.reference_id)
    );
  }

  const { data, error } = await (supabase as any)
    .from("inventory_transactions")
    .select("*")
    .eq("reference_type", referenceType)
    .in("reference_id", cleanIds);

  if (error) {
    if (isMissingTableError(error)) {
      cachedDbMode = "local_fallback";
      return readLocalTransactions().filter(
        (t) => t.reference_type === referenceType && t.reference_id && cleanIds.includes(t.reference_id)
      );
    }
    throw error;
  }
  return (data || []) as InventoryTransaction[];
}

const LOCAL_LOC_STOCK_KEY = "precast:inventory_location_stock_v1";
const LOCAL_ISSUES_KEY = "precast:inventory_material_issues_v1";
const LOCAL_TRANSFERS_KEY = "precast:inventory_stock_transfers_v1";
const LOCAL_ADJUSTMENTS_KEY = "precast:inventory_stock_adjustments_v1";
const LOCAL_RETURNS_KEY = "precast:inventory_stock_returns_v1";
const LOCAL_STOCK_LAYERS_KEY = "precast:inventory_stock_layers_v1";

let cachedOpsDbMode: "unknown" | "supabase" | "local_fallback" = "unknown";

export function getInventoryOpsDbMode(): "unknown" | "supabase" | "local_fallback" {
  return cachedOpsDbMode;
}

export function resetInventoryOpsDbModeCache() {
  cachedOpsDbMode = "unknown";
}

function readLocalJson<T>(key: string): T[] {
  return (inMemoryInventory[key] as T[]) || [];
}

function writeLocalJson<T>(key: string, list: T[]) {
  inMemoryInventory[key] = list;
}

/**
 * FETCH ACTIVE FIFO STOCK LAYERS
 * Supports filtering by storage location and/or raw material.
 */
export async function fetchStockLayers(locationName?: string, materialId?: string): Promise<InventoryStockLayer[]> {
  const cleanLoc = locationName && locationName !== "All" ? locationName.trim().toLowerCase() : undefined;
  if (cachedOpsDbMode === "local_fallback" || cachedDbMode === "local_fallback") {
    let list = readLocalJson<InventoryStockLayer>(LOCAL_STOCK_LAYERS_KEY);
    if (cleanLoc) {
      list = list.filter((l) => String(l.location_name || "").trim().toLowerCase() === cleanLoc);
    }
    if (materialId) {
      list = list.filter((l) => l.material_id === materialId);
    }
    return list;
  }
  try {
    let query = (supabase as any)
      .from("inventory_stock_layers")
      .select("*")
      .order("receipt_date", { ascending: true })
      .order("created_at", { ascending: true });

    if (locationName && locationName !== "All") {
      query = query.eq("location_name", locationName.trim());
    }
    if (materialId) {
      query = query.eq("material_id", materialId);
    }
    const { data, error } = await query;
    if (error) {
      if (isMissingTableError(error)) {
        cachedOpsDbMode = "local_fallback";
        let list = readLocalJson<InventoryStockLayer>(LOCAL_STOCK_LAYERS_KEY);
        if (cleanLoc) {
          list = list.filter((l) => String(l.location_name || "").trim().toLowerCase() === cleanLoc);
        }
        if (materialId) {
          list = list.filter((l) => l.material_id === materialId);
        }
        return list;
      }
      throw error;
    }
    cachedOpsDbMode = "supabase";
    return (data || []).map((r: any) => ({
      ...r,
      received_qty: Number(r.received_qty) || 0,
      remaining_qty: Number(r.remaining_qty) || 0,
      unit_rate: Number(r.unit_rate) || 0,
    }));
  } catch {
    cachedOpsDbMode = "local_fallback";
    let list = readLocalJson<InventoryStockLayer>(LOCAL_STOCK_LAYERS_KEY);
    if (cleanLoc) {
      list = list.filter((l) => String(l.location_name || "").trim().toLowerCase() === cleanLoc);
    }
    if (materialId) {
      list = list.filter((l) => l.material_id === materialId);
    }
    return list;
  }
}

/**
 * RECORD INWARD STOCK LAYER (FROM GRN RECEIPT OR STOCK TRANSFER IN)
 */
export async function recordInwardStockLayer(input: {
  material_id: string;
  material_name: string;
  location_name: string;
  layer_type: StockLayerType;
  receipt_date: string;
  received_qty: number;
  remaining_qty: number;
  uom: string;
  unit_rate: number;
  reference_no: string;
  reference_id?: string | null;
  source_location?: string | null;
  original_grn_no?: string | null;
}): Promise<InventoryStockLayer> {
  const now = new Date().toISOString();
  const payload = {
    ...input,
    location_name: String(input.location_name || "Factory").trim() || "Factory",
    received_qty: round4(input.received_qty),
    remaining_qty: round4(input.remaining_qty),
    unit_rate: Number(input.unit_rate) || 0,
    created_at: now,
    updated_at: now,
  };

  if (cachedOpsDbMode === "local_fallback" || cachedDbMode === "local_fallback") {
    const created: InventoryStockLayer = { ...payload, id: makeUuid() };
    const list = readLocalJson<InventoryStockLayer>(LOCAL_STOCK_LAYERS_KEY);
    list.push(created);
    writeLocalJson(LOCAL_STOCK_LAYERS_KEY, list);
    return created;
  }

  try {
    const { data, error } = await (supabase as any)
      .from("inventory_stock_layers")
      .insert(payload)
      .select("*")
      .single();
    if (error) {
      if (isMissingTableError(error)) {
        cachedOpsDbMode = "local_fallback";
        const created: InventoryStockLayer = { ...payload, id: makeUuid() };
        const list = readLocalJson<InventoryStockLayer>(LOCAL_STOCK_LAYERS_KEY);
        list.push(created);
        writeLocalJson(LOCAL_STOCK_LAYERS_KEY, list);
        return created;
      }
      throw error;
    }
    return {
      ...data,
      received_qty: Number(data.received_qty) || 0,
      remaining_qty: Number(data.remaining_qty) || 0,
      unit_rate: Number(data.unit_rate) || 0,
    };
  } catch {
    cachedOpsDbMode = "local_fallback";
    const created: InventoryStockLayer = { ...payload, id: makeUuid() };
    const list = readLocalJson<InventoryStockLayer>(LOCAL_STOCK_LAYERS_KEY);
    list.push(created);
    writeLocalJson(LOCAL_STOCK_LAYERS_KEY, list);
    return created;
  }
}

/**
 * UPDATE REMAINING QUANTITY IN A STOCK LAYER
 */
export async function updateStockLayerRemaining(layerId: string, newRemaining: number): Promise<void> {
  const remaining = Math.max(0, round4(newRemaining));
  const now = new Date().toISOString();

  if (cachedOpsDbMode !== "local_fallback" && cachedDbMode !== "local_fallback") {
    try {
      await (supabase as any)
        .from("inventory_stock_layers")
        .update({ remaining_qty: remaining, updated_at: now })
        .eq("id", layerId);
    } catch {}
  }

  const list = readLocalJson<InventoryStockLayer>(LOCAL_STOCK_LAYERS_KEY);
  const idx = list.findIndex((l) => l.id === layerId);
  if (idx >= 0) {
    list[idx].remaining_qty = remaining;
    list[idx].updated_at = now;
    writeLocalJson(LOCAL_STOCK_LAYERS_KEY, list);
  }
}

/**
 * UPDATE DETAILS (ORIGINAL GRN / LOT NO, UNIT RATE) IN A STOCK LAYER
 */
export async function updateStockLayerDetails(
  layerId: string,
  updates: { original_grn_no?: string; unit_rate?: number }
): Promise<void> {
  const now = new Date().toISOString();
  const dbUpdates: any = { updated_at: now };
  if (updates.original_grn_no) dbUpdates.original_grn_no = updates.original_grn_no;
  if (updates.unit_rate !== undefined && updates.unit_rate > 0) dbUpdates.unit_rate = updates.unit_rate;

  if (cachedOpsDbMode !== "local_fallback" && cachedDbMode !== "local_fallback") {
    try {
      await (supabase as any)
        .from("inventory_stock_layers")
        .update(dbUpdates)
        .eq("id", layerId);
    } catch {}
  }

  const list = readLocalJson<InventoryStockLayer>(LOCAL_STOCK_LAYERS_KEY);
  const idx = list.findIndex((l) => l.id === layerId);
  if (idx >= 0) {
    if (updates.original_grn_no) list[idx].original_grn_no = updates.original_grn_no;
    if (updates.unit_rate !== undefined && updates.unit_rate > 0) list[idx].unit_rate = updates.unit_rate;
    list[idx].updated_at = now;
    writeLocalJson(LOCAL_STOCK_LAYERS_KEY, list);
  }
}

/**
 * FIFO DEPLETION ENGINE:
 * Automatically exhausts oldest inward stock layers first (by receipt_date, then created_at).
 * Preserves quality traceability (original GRN number) and cost heritage.
 */
export async function consumeStockFifo(params: {
  materialId: string;
  locationName: string;
  quantity: number;
  referenceType: string;
  referenceNo: string;
}): Promise<{
  consumedLayers: Array<{
    layerId: string;
    consumedQty: number;
    unitRate: number;
    referenceNo: string;
    originalGrnNo?: string;
  }>;
  totalConsumed: number;
}> {
  const reqQty = round4(params.quantity);
  if (reqQty <= 0) return { consumedLayers: [], totalConsumed: 0 };

  const allLayers = await fetchStockLayers(params.locationName, params.materialId);
  const activeLayers = allLayers
    .filter((l) => Number(l.remaining_qty) > 0)
    .sort((a, b) => {
      const dateCmp = (a.receipt_date || "").localeCompare(b.receipt_date || "");
      if (dateCmp !== 0) return dateCmp;
      // GRN-WISE FIFO: Sort chronologically by GRN reference number ascending (0001 before 0002 before 0004...)
      const refCmp = (a.reference_no || "").localeCompare(b.reference_no || "", undefined, { numeric: true });
      if (refCmp !== 0) return refCmp;
      return (a.created_at || "").localeCompare(b.created_at || "");
    });

  let remainingToDeduct = reqQty;
  const consumedLayers: Array<{
    layerId: string;
    consumedQty: number;
    unitRate: number;
    referenceNo: string;
    originalGrnNo?: string;
  }> = [];

  for (const layer of activeLayers) {
    if (remainingToDeduct <= 0.00001) break;
    const availInLayer = Number(layer.remaining_qty) || 0;
    const take = Math.min(availInLayer, remainingToDeduct);
    const updatedRemaining = round4(availInLayer - take);

    await updateStockLayerRemaining(layer.id, updatedRemaining);

    consumedLayers.push({
      layerId: layer.id,
      consumedQty: take,
      unitRate: Number(layer.unit_rate) || 0,
      referenceNo: layer.reference_no,
      originalGrnNo: layer.original_grn_no || layer.reference_no,
    });

    remainingToDeduct = round4(remainingToDeduct - take);
  }

  const totalConsumed = round4(reqQty - Math.max(0, remainingToDeduct));
  return { consumedLayers, totalConsumed };
}

async function upsertLocationStockDelta(
  materialId: string,
  locationName: string,
  delta: number
): Promise<number> {
  const cleanLoc = String(locationName || "Main Yard").trim() || "Main Yard";
  const now = new Date().toISOString();

  // Try Supabase inventory_location_stock first
  if (cachedDbMode !== "local_fallback" && cachedOpsDbMode !== "local_fallback") {
    try {
      const { data: existing, error: selErr } = await (supabase as any)
        .from("inventory_location_stock")
        .select("id, current_stock")
        .eq("material_id", materialId)
        .eq("location_name", cleanLoc)
        .maybeSingle();

      if (selErr) {
        if (isMissingTableError(selErr)) {
          cachedOpsDbMode = "local_fallback";
        } else {
          throw selErr;
        }
      } else {
        cachedOpsDbMode = "supabase";
        const prev = Number(existing?.current_stock || 0);
        const next = Math.max(0, round4(prev + delta));
        if (existing?.id) {
          await (supabase as any)
            .from("inventory_location_stock")
            .update({ current_stock: next, updated_at: now })
            .eq("id", existing.id);
        } else {
          await (supabase as any)
            .from("inventory_location_stock")
            .insert({ material_id: materialId, location_name: cleanLoc, current_stock: next, updated_at: now });
        }
        return next;
      }
    } catch {
      cachedOpsDbMode = "local_fallback";
    }
  }

  // Local fallback
  const list = readLocalJson<InventoryLocationStock>(LOCAL_LOC_STOCK_KEY);
  const idx = list.findIndex(
    (r) => r.material_id === materialId && r.location_name.toLowerCase() === cleanLoc.toLowerCase()
  );
  const prev = idx >= 0 ? Number(list[idx].current_stock || 0) : 0;
  const next = Math.max(0, round4(prev + delta));
  if (idx >= 0) {
    list[idx] = { ...list[idx], current_stock: next, updated_at: now };
  } else {
    list.push({ id: makeUuid(), material_id: materialId, location_name: cleanLoc, current_stock: next, updated_at: now });
  }
  writeLocalJson(LOCAL_LOC_STOCK_KEY, list);
  return next;
}

async function applyStockDelta(params: {
  material: InventoryRawMaterial;
  delta: number;
  transactionType: InventoryTransactionType;
  referenceType: InventoryReferenceType;
  referenceId: string;
  referenceNo: string;
  locationName?: string | null;
  projectCode?: string | null;
  notes?: string;
  skipMasterStockUpdate?: boolean;
  batchLotNo?: string | null;
  unitRate?: number | null;
  totalValue?: number | null;
  lotBreakdown?: InventoryLotBreakdownItem[] | null;
}): Promise<number> {
  const delta = round4(params.delta);
  if (Math.abs(delta) < 0.00001) return params.material.current_stock;

  const locName = String(params.locationName || "Main Yard").trim() || "Main Yard";
  const newBalance = params.skipMasterStockUpdate
    ? round4(Number(params.material.current_stock) || 0)
    : round4((Number(params.material.current_stock) || 0) + delta);
  const now = new Date().toISOString();

  // Always update per-location stock balance
  await upsertLocationStockDelta(params.material.id, locName, delta);

  const txRow = {
    material_id: params.material.id,
    material_name: params.material.material_name,
    transaction_type: params.transactionType,
    quantity_delta: delta,
    balance_after: newBalance,
    uom: params.material.uom,
    location_name: locName,
    reference_type: params.referenceType,
    reference_id: params.referenceId,
    reference_no: params.referenceNo,
    project_code: params.projectCode || null,
    notes: params.notes || null,
    batch_lot_no: params.batchLotNo || null,
    unit_rate: params.unitRate ?? null,
    total_value: params.totalValue ?? null,
    lot_breakdown: params.lotBreakdown ? JSON.stringify(params.lotBreakdown) : null,
  };

  if (cachedDbMode === "local_fallback") {
    if (!params.skipMasterStockUpdate) {
      const list = readLocalMaterials();
      const idx = list.findIndex((m) => m.id === params.material.id);
      if (idx >= 0) {
        list[idx] = { ...list[idx], current_stock: newBalance, updated_at: now };
        writeLocalMaterials(list);
      }
      params.material.current_stock = newBalance;
    }
    const txs = readLocalTransactions();
    txs.unshift({ ...txRow, id: makeUuid(), created_at: now });
    writeLocalTransactions(txs);
    return newBalance;
  }

  if (!params.skipMasterStockUpdate) {
    const { error: updErr } = await (supabase as any)
      .from("inventory_raw_materials")
      .update({ current_stock: newBalance, updated_at: now })
      .eq("id", params.material.id);
    if (updErr) throw updErr;
    params.material.current_stock = newBalance;
  }

  const { error: txErr } = await (supabase as any)
    .from("inventory_transactions")
    .insert(txRow);

  if (txErr) {
    // Graceful compatibility if DB migration hasn't been applied yet
    const legacyType: InventoryTransactionType =
      params.transactionType === "GRN_RECEIPT" ||
      params.transactionType === "GRN_REVERSAL" ||
      params.transactionType === "CASTING_ISSUE" ||
      params.transactionType === "OPENING_STOCK"
        ? params.transactionType
        : "MANUAL_ADJUSTMENT";
    const {
      location_name: _ignored,
      batch_lot_no: _b,
      unit_rate: _u,
      total_value: _tv,
      lot_breakdown: _lb,
      ...withoutNewCols
    } = txRow;
    const { error: retryErr } = await (supabase as any)
      .from("inventory_transactions")
      .insert({
        ...withoutNewCols,
        transaction_type: legacyType,
        notes: `[${params.transactionType} @ ${locName}] ${params.notes || ""}`.trim(),
      });
    if (retryErr) {
      console.warn("[Inventory] Ledger insert fallback notice:", retryErr);
    }
  }

  return newBalance;
}

export function isGrnQcPassed(grn: { qc_test_result?: string; status?: string }): boolean {
  const qc = String(grn.qc_test_result || "").trim().toLowerCase();
  const st = String(grn.status || "").trim().toLowerCase();
  return qc === "pass" && st !== "rejected";
}

export function extractGrnItemLabel(item: any): string {
  const candidates = [
    item?.item_name,
    item?.work_type_name,
    item?.specification,
    item?.description,
    item?.item_code,
  ];
  for (const c of candidates) {
    const s = String(c || "").trim();
    if (s && s.toLowerCase() !== "material-supply" && s.toLowerCase() !== "general") {
      return s;
    }
  }
  return String(item?.item_name || item?.item_code || "").trim();
}

function inferCategoryFromLabel(label: string): string {
  const n = normalizeText(label);
  if (n.includes("strand") || n.includes("3ply") || n.includes("hts") || n.includes("lrpc")) {
    return "Strands";
  }
  if (n.includes("steel") || n.includes("tmt") || n.includes("rebar") || n.includes("fe500") || n.includes("mesh")) {
    return "Reinforcement";
  }
  if (
    n.includes("cement") ||
    n.includes("agg") ||
    n.includes("sand") ||
    n.includes("rmc") ||
    n.includes("concrete") ||
    n.includes("admix") ||
    n.includes("flyash") ||
    n.includes("fly ash") ||
    n.includes("ggbs") ||
    n.includes("fiber") ||
    n.includes("fibre") ||
    n.includes("blue metal")
  ) {
    return "Concrete";
  }
  if (
    n.includes("bolt") ||
    n.includes("nut") ||
    n.includes("fastener") ||
    n.includes("anchor") ||
    n.includes("insert") ||
    n.includes("hardware") ||
    n.includes("coupler") ||
    n.includes("pipe") ||
    n.includes("clutch") ||
    n.includes("socket")
  ) {
    return "Accessories";
  }
  return "Other";
}

export async function syncGrnToInventory(grn: GrnLikeRecord): Promise<GrnSyncResult> {
  const materials = await fetchInventoryMaterials();
  const refId = grn.id || grn.grn_number;
  const existingTxs = await fetchTransactionsByReference("GRN", [refId, grn.grn_number].filter(Boolean));

  // Sum previously posted net quantity per (material_id, location) for this GRN
  const prevPostedByMatLoc = new Map<string, number>();
  existingTxs.forEach((tx) => {
    const loc = String(tx.location_name || grn.storage_location || "Main Yard").trim();
    const key = `${tx.material_id}::${loc.toLowerCase()}`;
    prevPostedByMatLoc.set(
      key,
      round4((prevPostedByMatLoc.get(key) || 0) + Number(tx.quantity_delta || 0))
    );
  });

  // Strict QC === "Pass" rule: ONLY Pass GRNs add stock.
  // If a previously Pass GRN is changed to Conditional / Fail / Rejected, targetByMatLoc stays empty -> reverses stock!
  const targetByMatLoc = new Map<
    string,
    { mat: InventoryRawMaterial; loc: string; qty: number; noteDetails: string[] }
  >();
  const unmatchedItems: string[] = [];
  let matchedCount = 0;
  let autoCreatedCount = 0;

  if (isGrnQcPassed(grn)) {
    for (const item of grn.items || []) {
      const accepted =
        item.accepted_qty !== undefined && item.accepted_qty !== null
          ? Number(item.accepted_qty)
          : Math.max(0, (Number(item.received_qty) || 0) - (Number(item.rejected_qty) || 0));

      if (accepted <= 0) continue;

      const label = extractGrnItemLabel(item);
      if (!label) continue;

      let mat = resolveInventoryMaterial(materials, label);

      // Option A: Auto-create unmatched Pass GRN item in inventory_raw_materials
      if (!mat) {
        try {
          const created = await createInventoryMaterial({
            material_name: label,
            category: inferCategoryFromLabel(label),
            uom: item.uom?.trim() || "Nos",
            current_stock: 0,
            min_level: 0,
            unit_rate: 0,
          });
          materials.push(created);
          mat = created;
          autoCreatedCount++;
        } catch {
          // Concurrent creation race -> re-fetch and resolve
          const fresh = await fetchInventoryMaterials();
          mat = resolveInventoryMaterial(fresh, label);
          if (mat) materials.push(mat);
        }
      }

      if (!mat) {
        unmatchedItems.push(label);
        continue;
      }

      matchedCount++;
      const loc = String(item.storage_location || grn.storage_location || "Main Yard").trim() || "Main Yard";
      const convertedQty = convertQuantityToMaterialUom(accepted, item.uom, mat.uom);
      const key = `${mat.id}::${loc.toLowerCase()}`;
      const entry = targetByMatLoc.get(key) || { mat, loc, qty: 0, noteDetails: [] };
      entry.qty = round4(entry.qty + convertedQty);
      if (item.uom && item.uom.toLowerCase() !== mat.uom.toLowerCase()) {
        entry.noteDetails.push(`${accepted} ${item.uom} → ${convertedQty} ${mat.uom}`);
      } else {
        entry.noteDetails.push(`${convertedQty} ${mat.uom}`);
      }
      targetByMatLoc.set(key, entry);
    }
  }

  // Apply net deltas across all affected (material, location) combinations
  const allAffectedKeys = new Set<string>([...prevPostedByMatLoc.keys(), ...targetByMatLoc.keys()]);
  let updatedCount = 0;

  for (const key of allAffectedKeys) {
    const [matId] = key.split("::");
    const mat = materials.find((m) => m.id === matId);
    if (!mat) continue;

    const prevQty = prevPostedByMatLoc.get(key) || 0;
    const targetInfo = targetByMatLoc.get(key);
    const targetQty = targetInfo ? targetInfo.qty : 0;
    const delta = round4(targetQty - prevQty);

    if (Math.abs(delta) < 0.00001) continue;

    const isReceipt = delta > 0;
    const locName = targetInfo?.loc || grn.storage_location || "Main Yard";
    const noteParts = [
      grn.vendor_name ? `Vendor: ${grn.vendor_name}` : "",
      grn.po_number ? `PO: ${grn.po_number}` : "",
      !isGrnQcPassed(grn) && prevQty > 0 ? `Reversed (QC: ${grn.qc_test_result || grn.status})` : "",
      isGrnQcPassed(grn) && prevQty > 0 ? `GRN Updated (${prevQty} → ${targetQty} ${mat.uom})` : "",
      targetInfo?.noteDetails.length ? targetInfo.noteDetails.join(", ") : "",
    ].filter(Boolean);

    await applyStockDelta({
      material: mat,
      delta,
      transactionType: isReceipt ? "GRN_RECEIPT" : "GRN_REVERSAL",
      referenceType: "GRN",
      referenceId: refId,
      referenceNo: grn.grn_number,
      locationName: locName,
      notes: noteParts.join(" · "),
    });
    updatedCount++;
  }

  return { matchedCount, autoCreatedCount, unmatchedItems, updatedCount };
}

let activeReconcilePromise: Promise<{ syncedGrnsCount: number; autoCreatedCount: number }> | null = null;

/**
 * Idempotently reconciles all Pass GRNs from Purchases into Inventory.
 * - Backfills any historical Pass GRNs created before Inventory tables existed.
 * - Reverses any GRN that was changed from Pass to Conditional/Fail.
 * - Safe against concurrent calls and never double-counts (tracked via reference_id).
 */
export async function reconcilePassedGrnsToInventory(
  grns: GrnLikeRecord[]
): Promise<{ syncedGrnsCount: number; autoCreatedCount: number }> {
  if (!grns || grns.length === 0) return { syncedGrnsCount: 0, autoCreatedCount: 0 };
  if (activeReconcilePromise) return activeReconcilePromise;

  activeReconcilePromise = (async () => {
    try {
      const allRefIds = Array.from(
        new Set(grns.flatMap((g) => [g.id, g.grn_number]).filter(Boolean) as string[])
      );
      const existingGrnTxs = await fetchTransactionsByReference("GRN", allRefIds);

      // Map posted total qty per GRN reference
      const postedByRef = new Map<string, number>();
      existingGrnTxs.forEach((tx) => {
        if (tx.reference_id) {
          postedByRef.set(tx.reference_id, round4((postedByRef.get(tx.reference_id) || 0) + Number(tx.quantity_delta || 0)));
        }
        if (tx.reference_no && tx.reference_no !== tx.reference_id) {
          postedByRef.set(tx.reference_no, round4((postedByRef.get(tx.reference_no) || 0) + Number(tx.quantity_delta || 0)));
        }
      });

      let syncedGrnsCount = 0;
      let autoCreatedCount = 0;

      // Process oldest first so ledger running balance builds chronologically
      const chronological = [...grns].sort((a, b) => {
        const ta = new Date(a.receipt_date || a.created_at || 0).getTime();
        const tb = new Date(b.receipt_date || b.created_at || 0).getTime();
        return ta - tb;
      });

      for (const grn of chronological) {
        const passed = isGrnQcPassed(grn);
        const totalAccepted = (grn.items || []).reduce((sum, item) => {
          const acc =
            item.accepted_qty !== undefined && item.accepted_qty !== null
              ? Number(item.accepted_qty)
              : Math.max(0, (Number(item.received_qty) || 0) - (Number(item.rejected_qty) || 0));
          return sum + Math.max(0, acc);
        }, 0);

        const prevPosted = postedByRef.get(grn.id) ?? postedByRef.get(grn.grn_number) ?? 0;

        // Skip if Pass GRN with 0 accepted and nothing posted, OR non-Pass GRN with nothing posted
        if (!passed && Math.abs(prevPosted) < 0.00001) continue;
        if (passed && totalAccepted <= 0 && Math.abs(prevPosted) < 0.00001) continue;

        // If Pass GRN already has non-zero posted entries and matches, still verify via syncGrnToInventory only if needed
        if (passed && prevPosted > 0) {
          // Already synced; skip fast unless edited (edits trigger syncGrnToInventory directly via saveGrn)
          continue;
        }

        const res = await syncGrnToInventory(grn);
        if (res.updatedCount > 0) syncedGrnsCount++;
        autoCreatedCount += res.autoCreatedCount;
      }

      return { syncedGrnsCount, autoCreatedCount };
    } finally {
      activeReconcilePromise = null;
    }
  })();

  return activeReconcilePromise;
}

/**
 * Builds a live GRN metadata lookup per material_id from all QC-Passed GRNs,
 * used to sort and display GRN details directly in the Inventory Current Stock table.
 */
export function buildGrnSummaryByMaterial(
  materials: InventoryRawMaterial[],
  grns: GrnLikeRecord[],
  locationFilter?: string
): Map<string, GrnMaterialSummary> {
  const map = new Map<string, GrnMaterialSummary>();
  if (!materials.length || !grns.length) return map;

  // Sort newest first so first hit per material captures the latest GRN / PO / Vendor / Date
  const sortedNewest = [...grns]
    .filter((g) => isGrnQcPassed(g))
    .sort((a, b) => {
      const ta = new Date(a.receipt_date || a.created_at || 0).getTime();
      const tb = new Date(b.receipt_date || b.created_at || 0).getTime();
      if (tb !== ta) return tb - ta;
      return String(b.grn_number || "").localeCompare(String(a.grn_number || ""));
    });

  for (const grn of sortedNewest) {
    const grnTs = new Date(grn.receipt_date || grn.created_at || 0).getTime() || 0;
    const receiptDate = grn.receipt_date || (grn.created_at ? grn.created_at.slice(0, 10) : "");
    const seenInThisGrn = new Set<string>();

    for (const item of grn.items || []) {
      if (locationFilter && locationFilter !== "All") {
        const itemLoc = String(item.storage_location || grn.storage_location || "Main Yard").trim().toLowerCase();
        if (itemLoc !== locationFilter.trim().toLowerCase()) continue;
      }

      const accepted =
        item.accepted_qty !== undefined && item.accepted_qty !== null
          ? Number(item.accepted_qty)
          : Math.max(0, (Number(item.received_qty) || 0) - (Number(item.rejected_qty) || 0));
      if (accepted <= 0) continue;

      const label = extractGrnItemLabel(item);
      if (!label) continue;

      const mat = resolveInventoryMaterial(materials, label);
      if (!mat) continue;

      const qtyInMatUom = convertQuantityToMaterialUom(accepted, item.uom, mat.uom);
      const existing = map.get(mat.id);

      if (!existing) {
        map.set(mat.id, {
          materialId: mat.id,
          lastGrnNumber: grn.grn_number || "-",
          lastPoNumber: grn.po_number || "-",
          lastVendorName: grn.vendor_name || "-",
          lastReceiptDate: receiptDate,
          lastReceiptTs: grnTs,
          totalGrnAccepted: round4(qtyInMatUom),
          grnCount: 1,
        });
        seenInThisGrn.add(mat.id);
      } else {
        existing.totalGrnAccepted = round4(existing.totalGrnAccepted + qtyInMatUom);
        if (!seenInThisGrn.has(mat.id)) {
          existing.grnCount += 1;
          seenInThisGrn.add(mat.id);
        }
      }
    }
  }

  return map;
}

export interface MaterialGrnDetailRow<TGrn extends GrnLikeRecord = GrnLikeRecord> {
  grn: TGrn;
  grnId: string;
  grnNumber: string;
  receiptDate: string;
  poNumber: string;
  vendorName: string;
  dcVehicle: string;
  receivedQty: number;
  acceptedQty: number;
  uom: string;
  qcResult: string;
  lotNo: string;
  locationName: string;
  unitRate: number;
}

export function getPassedGrnLinesForMaterial<TGrn extends GrnLikeRecord>(
  material: InventoryRawMaterial,
  allMaterials: InventoryRawMaterial[],
  grns: TGrn[],
  locationFilter?: string,
  orders?: any[]
): Array<MaterialGrnDetailRow<TGrn>> {
  const rows: Array<MaterialGrnDetailRow<TGrn>> = [];
  if (!material || !grns?.length) return rows;

  // GRN-WISE FIFO ORDER: Sort chronologically ascending (oldest receipt date first, then GRN number ascending)
  const sortedFifo = [...grns]
    .filter((g) => isGrnQcPassed(g))
    .sort((a, b) => {
      const ta = new Date(a.receipt_date || a.created_at || 0).getTime();
      const tb = new Date(b.receipt_date || b.created_at || 0).getTime();
      if (ta !== tb) return ta - tb;
      return String(a.grn_number || "").localeCompare(String(b.grn_number || ""), undefined, { numeric: true });
    });

  for (const grn of sortedFifo) {
    let recTotal = 0;
    let accTotal = 0;
    let matchedLot = "";
    let matchedLoc = "";
    let matchedRate = 0;

    for (const item of grn.items || []) {
      if (locationFilter && locationFilter !== "All") {
        const itemLoc = String(item.storage_location || grn.storage_location || "Main Yard").trim().toLowerCase();
        if (itemLoc !== locationFilter.trim().toLowerCase()) continue;
      }

      const accepted =
        item.accepted_qty !== undefined && item.accepted_qty !== null
          ? Number(item.accepted_qty)
          : Math.max(0, (Number(item.received_qty) || 0) - (Number(item.rejected_qty) || 0));
      if (accepted <= 0) continue;

      const label = extractGrnItemLabel(item);
      if (!label) continue;

      const resolved = resolveInventoryMaterial(allMaterials, label);
      if (!resolved || resolved.id !== material.id) continue;

      const rawReceived =
        item.received_qty !== undefined && item.received_qty !== null ? Number(item.received_qty) : accepted;
      recTotal = round4(recTotal + convertQuantityToMaterialUom(rawReceived, item.uom, material.uom));
      accTotal = round4(accTotal + convertQuantityToMaterialUom(accepted, item.uom, material.uom));

      if (!matchedLot) {
        matchedLot = String(
          item.batch_lot_no ||
          (grn as any).batch_lot_number ||
          grn.delivery_challan_no ||
          (grn as any).dc_number ||
          "—"
        ).trim();
      }
      if (!matchedLoc) {
        matchedLoc = String(item.storage_location || grn.storage_location || "Main Yard").trim();
      }
      if (matchedRate <= 0) {
        const poR = orders && orders.length > 0 ? getPoRateForGrnItem(grn, item, orders) : 0;
        matchedRate = poR > 0 ? poR : Number(item.rate || item.unit_rate || (item as any).unit_price) || 0;
      }
    }

    if (accTotal > 0) {
      const anyGrn = grn as any;
      const dcParts = [anyGrn.delivery_challan_no, anyGrn.vehicle_no].filter(Boolean);
      const effectiveRate = matchedRate > 0 ? matchedRate : Number(material.unit_rate) || 0;
      rows.push({
        grn,
        grnId: grn.id,
        grnNumber: grn.grn_number || "-",
        receiptDate: grn.receipt_date || (grn.created_at ? grn.created_at.slice(0, 10) : ""),
        poNumber: grn.po_number || "-",
        vendorName: grn.vendor_name || "-",
        dcVehicle: dcParts.length > 0 ? dcParts.join(" / ") : "-",
        receivedQty: recTotal,
        acceptedQty: accTotal,
        uom: material.uom,
        qcResult: grn.qc_test_result || "Pass",
        lotNo: matchedLot || "—",
        locationName: matchedLoc || "Main Yard",
        unitRate: effectiveRate,
      });
    }
  }

  return rows;
}

/**
 * Looks up the agreed unit purchase rate for a GRN item line from its respective Purchase Order.
 */
export function getPoRateForGrnItem(
  grn: GrnLikeRecord,
  item: any,
  orders: any[] = []
): number {
  if (item && item.rate && Number(item.rate) > 0) return Number(item.rate);
  if (item && item.unit_rate && Number(item.unit_rate) > 0) return Number(item.unit_rate);
  if (item && item.unit_price && Number(item.unit_price) > 0) return Number(item.unit_price);

  const po = (orders || []).find((o: any) => {
    if (grn.po_id && (o.id === grn.po_id || String(o.id) === String(grn.po_id))) return true;
    if (grn.po_number && o.order_number === grn.po_number) return true;
    if (grn.po_number && o.order_number) {
      const cleanPo = String(grn.po_number).replace(/\D/g, "");
      const cleanO = String(o.order_number).replace(/\D/g, "");
      if (cleanPo && cleanO && cleanPo === cleanO) return true;
    }
    return false;
  });

  if (po && Array.isArray(po.items)) {
    const itemCode = String(item.item_code || "").toLowerCase().trim();
    const itemName = String(item.item_name || "").toLowerCase().trim();
    const workName = String(item.work_type_name || "").toLowerCase().trim();
    const spec = String(item.specification || "").toLowerCase().trim();

    const matchedLine = po.items.find((l: any) => {
      const lCode = String(l.item_code || "").toLowerCase().trim();
      const lName = String(l.item_name || "").toLowerCase().trim();
      const lWork = String(l.work_type_name || "").toLowerCase().trim();
      const lSpec = String(l.specification || "").toLowerCase().trim();

      if (itemCode && lCode && itemCode === lCode) return true;
      if (itemName && lName && (itemName === lName || itemName.includes(lName) || lName.includes(itemName))) return true;
      if (workName && lWork && (workName === lWork || workName.includes(lWork) || lWork.includes(workName))) return true;
      if (spec && lSpec && (spec === lSpec || spec.includes(lSpec) || lSpec.includes(spec))) return true;
      return false;
    });

    if (matchedLine && Number(matchedLine.rate) > 0) {
      return Number(matchedLine.rate);
    }
  }

  return 0;
}

/**
 * Calculates the total valuation of a raw material by summing the values of its respective GRN receipts
 * valued against their Purchase Order rates.
 */
export function calculateMaterialGrnPoValuation(
  material: InventoryRawMaterial,
  allMaterials: InventoryRawMaterial[],
  grns: GrnLikeRecord[],
  orders: any[],
  currentStockQty: number,
  locationFilter?: string,
  stockLayers?: InventoryStockLayer[],
  transfers?: InventoryStockTransfer[]
): { totalGrnValue: number; stockValue: number; effectiveRate: number } {
  // If active stock layers are available, use them to calculate the exact location-scoped stock value
  // which seamlessly incorporates direct GRNs, Stock Transfers IN (with inherited PO rates & lots),
  // and subtracts Stock Transfers OUT and casting outward deductions via FIFO.
  if (stockLayers && stockLayers.length > 0) {
    const cleanLoc = locationFilter && locationFilter !== "All" ? locationFilter.trim().toLowerCase() : undefined;
    const activeLayers = stockLayers.filter((l) => {
      if (l.material_id !== material.id) return false;
      if (cleanLoc && String(l.location_name || "").trim().toLowerCase() !== cleanLoc) return false;
      return Number(l.remaining_qty) > 0.00001;
    });

    if (activeLayers.length > 0) {
      let resolvedFallbackRate = 0;
      const layerVal = activeLayers.reduce((s, l) => {
        let r = Number(l.unit_rate || 0);
        if (r <= 0) {
          if (resolvedFallbackRate <= 0) {
            const resolved = resolveHistoricalLotAndRateForMaterial({
              materialId: material.id,
              materialName: material.material_name,
              materials: allMaterials,
              stockLayers,
              grns,
              orders,
              locationName: cleanLoc,
            });
            resolvedFallbackRate = resolved.rate > 0 ? resolved.rate : Number(material.unit_rate) || 0;
          }
          r = resolvedFallbackRate;
        }
        return s + Number(l.remaining_qty) * r;
      }, 0);
      const layerQty = activeLayers.reduce((s, l) => s + Number(l.remaining_qty), 0);
      const effRate = layerQty > 0 ? layerVal / layerQty : (resolvedFallbackRate > 0 ? resolvedFallbackRate : Number(material.unit_rate) || 0);
      return {
        totalGrnValue: Math.round(layerVal * 100) / 100,
        stockValue: Math.round(layerVal * 100) / 100,
        effectiveRate: Math.round(effRate * 100) / 100,
      };
    }
  }

  let totalGrnAccepted = 0;
  let totalGrnValue = 0;

  const passedGrns = (grns || []).filter((g) => isGrnQcPassed(g));

  for (const grn of passedGrns) {
    for (const item of grn.items || []) {
      if (locationFilter && locationFilter !== "All") {
        const itemLoc = String(item.storage_location || grn.storage_location || "Main Yard").trim().toLowerCase();
        if (itemLoc !== locationFilter.trim().toLowerCase()) continue;
      }

      const accepted =
        item.accepted_qty !== undefined && item.accepted_qty !== null
          ? Number(item.accepted_qty)
          : Math.max(0, (Number(item.received_qty) || 0) - (Number(item.rejected_qty) || 0));
      if (accepted <= 0) continue;

      const label = extractGrnItemLabel(item);
      if (!label) continue;

      const resolved = resolveInventoryMaterial(allMaterials, label);
      if (!resolved || resolved.id !== material.id) continue;

      const qtyInMatUom = convertQuantityToMaterialUom(accepted, item.uom, material.uom);
      const lineRate = getPoRateForGrnItem(grn, item, orders) || Number(material.unit_rate) || 0;

      totalGrnAccepted += qtyInMatUom;
      totalGrnValue += qtyInMatUom * lineRate;
    }
  }

  // Adjust for Stock Transfers if transfers list is passed and location filter is active
  if (transfers && transfers.length > 0 && locationFilter && locationFilter !== "All") {
    const locLower = locationFilter.trim().toLowerCase();
    for (const trf of transfers) {
      if (trf.material_id !== material.id) continue;
      const trfQty = Number(trf.quantity) || 0;
      const trfRate = Number(material.unit_rate) || 0;
      if (trf.to_location.trim().toLowerCase() === locLower) {
        totalGrnValue += trfQty * trfRate;
        totalGrnAccepted += trfQty;
      } else if (trf.from_location.trim().toLowerCase() === locLower) {
        totalGrnValue = Math.max(0, totalGrnValue - trfQty * trfRate);
        totalGrnAccepted = Math.max(0, totalGrnAccepted - trfQty);
      }
    }
  }

  const effectiveRate =
    totalGrnAccepted > 0
      ? totalGrnValue / totalGrnAccepted
      : Number(material.unit_rate) || 0;

  // Option A: When material has inward GRNs, stock value directly equals the sum of its respective GRN receipts
  const stockValue =
    totalGrnValue > 0
      ? Math.round(totalGrnValue * 100) / 100
      : currentStockQty > 0
      ? Math.round(currentStockQty * (Number(material.unit_rate) || 0) * 100) / 100
      : 0;

  return {
    totalGrnValue: Math.round(totalGrnValue * 100) / 100,
    stockValue,
    effectiveRate: Math.round(effectiveRate * 100) / 100,
  };
}

/**
 * RESOLVE HISTORICAL LOT NUMBER AND PO UNIT RATE FOR RAW MATERIAL
 * Used by Stock Outward and Stock Transfer to retrospectively resolve
 * actual vendor lot/heat numbers and agreed PO rates for legacy and current records.
 */
export function resolveHistoricalLotAndRateForMaterial(params: {
  materialId?: string | null;
  materialName?: string | null;
  materials?: InventoryRawMaterial[];
  stockLayers?: InventoryStockLayer[];
  grns?: any[];
  orders?: any[];
  locationName?: string | null;
  targetDate?: string | null;
}): {
  grnNo?: string;
  lotNo: string;
  rate: number;
  source: "layer" | "grn" | "material_master" | "none";
  lots?: Array<{ grnNo?: string; lotNo: string; rate: number; location?: string }>;
} {
  const matList = params.materials || [];
  const targetId = params.materialId || "";
  const targetName = (params.materialName || "").trim().toLowerCase();
  const targetLoc = (params.locationName || "").trim().toLowerCase();

  let mat: InventoryRawMaterial | undefined = undefined;
  if (targetId) {
    mat = matList.find((m) => m.id === targetId);
  }
  if (!mat && targetName) {
    mat = matList.find((m) => {
      if (m.material_name.trim().toLowerCase() === targetName) return true;
      if (Array.isArray(m.aliases) && m.aliases.some((a) => a.trim().toLowerCase() === targetName)) return true;
      return false;
    });
  }

  // 1. Search in stockLayers (sorted strictly GRN-wise FIFO)
  const layers = params.stockLayers || [];
  if (layers.length > 0) {
    const matchingLayers = layers.filter((l) => {
      if (mat && l.material_id === mat.id) return true;
      if (targetId && l.material_id === targetId) return true;
      const lName = (l.material_name || "").trim().toLowerCase();
      if (targetName && lName === targetName) return true;
      if (mat && lName === mat.material_name.trim().toLowerCase()) return true;
      return false;
    });

    if (matchingLayers.length > 0) {
      matchingLayers.sort((a, b) => {
        const aLocMatch = targetLoc && (a.location_name || "").trim().toLowerCase() === targetLoc ? 1 : 0;
        const bLocMatch = targetLoc && (b.location_name || "").trim().toLowerCase() === targetLoc ? 1 : 0;
        if (aLocMatch !== bLocMatch) return bLocMatch - aLocMatch;

        const aHasLot = Boolean(a.original_grn_no && a.original_grn_no !== "—" && a.original_grn_no !== "-") ? 1 : 0;
        const bHasLot = Boolean(b.original_grn_no && b.original_grn_no !== "—" && b.original_grn_no !== "-") ? 1 : 0;
        if (aHasLot !== bHasLot) return bHasLot - aHasLot;

        const da = (a.receipt_date || a.created_at || "").slice(0, 10);
        const db = (b.receipt_date || b.created_at || "").slice(0, 10);
        const dCmp = da.localeCompare(db);
        if (dCmp !== 0) return dCmp;
        return (a.reference_no || "").localeCompare(b.reference_no || "", undefined, { numeric: true });
      });

      const topLayer = matchingLayers[0];
      const layerLot = (topLayer.original_grn_no || topLayer.reference_no || "").trim();
      const layerRate = Number(topLayer.unit_rate) || 0;

      if (layerLot && layerLot !== "—" && layerLot !== "-" && layerRate > 0) {
        return {
          grnNo: topLayer.reference_no,
          lotNo: layerLot,
          rate: layerRate,
          source: "layer",
          lots: matchingLayers
            .filter((l) => l.original_grn_no && l.original_grn_no !== "—" && l.original_grn_no !== "-")
            .map((l) => ({
              grnNo: l.reference_no,
              lotNo: (l.original_grn_no || l.reference_no).trim(),
              rate: Number(l.unit_rate) || 0,
              location: l.location_name,
            })),
        };
      }
    }
  }

  // 2. Search in QC-passed GRNs (sorted strictly GRN-wise FIFO)
  const grns = params.grns || [];
  if (grns.length > 0) {
    const passedGrns = grns.filter((g) => isGrnQcPassed(g));
    passedGrns.sort((a, b) => {
      const da = (a.receipt_date || a.grn_date || a.created_at || "").slice(0, 10);
      const db = (b.receipt_date || b.grn_date || b.created_at || "").slice(0, 10);
      const dCmp = da.localeCompare(db);
      if (dCmp !== 0) return dCmp;
      return String(a.grn_number || "").localeCompare(String(b.grn_number || ""), undefined, { numeric: true });
    });

    const candidates: Array<{
      grnNo: string;
      lotNo: string;
      rate: number;
      locMatch: boolean;
      grnDate: string;
      location: string;
    }> = [];

    for (const g of passedGrns) {
      for (const item of g.items || []) {
        const accepted =
          item.accepted_qty !== undefined && item.accepted_qty !== null
            ? Number(item.accepted_qty)
            : Math.max(0, (Number(item.received_qty) || 0) - (Number(item.rejected_qty) || 0));
        if (accepted <= 0) continue;

        const label = extractGrnItemLabel(item);
        if (!label) continue;

        let isMatch = false;
        if (matList.length > 0) {
          const resolved = resolveInventoryMaterial(matList, label);
          if (resolved && mat && resolved.id === mat.id) isMatch = true;
          if (resolved && targetId && resolved.id === targetId) isMatch = true;
        }

        if (!isMatch) {
          const cleanLabel = label.trim().toLowerCase();
          const cleanMat = (targetName || mat?.material_name || "").trim().toLowerCase();
          if (cleanMat && (cleanLabel === cleanMat || cleanLabel.includes(cleanMat) || cleanMat.includes(cleanLabel))) {
            isMatch = true;
          } else if (mat && Array.isArray(mat.aliases)) {
            isMatch = mat.aliases.some((a) => {
              const ca = a.trim().toLowerCase();
              return ca && (cleanLabel === ca || cleanLabel.includes(ca) || ca.includes(cleanLabel));
            });
          }
        }

        if (isMatch) {
          const lot = (
            item.batch_lot_no ||
            (g as any).batch_lot_number ||
            g.delivery_challan_no ||
            (g as any).dc_number ||
            g.grn_number ||
            ""
          ).trim();

          const poRate = getPoRateForGrnItem(g, item, params.orders || []);
          const rate = poRate > 0 ? poRate : Number(item.rate || item.unit_rate || item.unit_price) || 0;
          const itemLoc = String(item.storage_location || g.storage_location || "").trim().toLowerCase();
          const locMatch = Boolean(targetLoc && itemLoc && itemLoc === targetLoc);
          const grnDate = (g.receipt_date || g.grn_date || g.created_at || "").slice(0, 10);

          if (lot && lot !== "—" && lot !== "-") {
            candidates.push({
              grnNo: g.grn_number || "",
              lotNo: lot,
              rate,
              locMatch,
              grnDate,
              location: item.storage_location || g.storage_location || "",
            });
          }
        }
      }
    }

    if (candidates.length > 0) {
      candidates.sort((a, b) => {
        const aLoc = a.locMatch ? 1 : 0;
        const bLoc = b.locMatch ? 1 : 0;
        if (aLoc !== bLoc) return bLoc - aLoc;

        const aRate = a.rate > 0 ? 1 : 0;
        const bRate = b.rate > 0 ? 1 : 0;
        if (aRate !== bRate) return bRate - aRate;

        const dCmp = a.grnDate.localeCompare(b.grnDate);
        if (dCmp !== 0) return dCmp;
        return (a.grnNo || "").localeCompare(b.grnNo || "", undefined, { numeric: true });
      });

      const best = candidates[0];
      const effectiveRate = best.rate > 0 ? best.rate : (Number(mat?.unit_rate) || 0);
      return {
        grnNo: best.grnNo,
        lotNo: best.lotNo,
        rate: effectiveRate,
        source: "grn",
        lots: candidates.map((c) => ({
          grnNo: c.grnNo,
          lotNo: c.lotNo,
          rate: c.rate > 0 ? c.rate : (Number(mat?.unit_rate) || 0),
          location: c.location,
        })),
      };
    }
  }

  // 3. Fallback to material master unit rate
  const fallbackRate = Number(mat?.unit_rate) || 0;
  return {
    lotNo: "—",
    rate: fallbackRate,
    source: mat ? "material_master" : "none",
  };
}

export async function reverseGrnFromInventory(grnIdOrNumber: string, grnNumber?: string): Promise<number> {
  const materials = await fetchInventoryMaterials();
  const lookupIds = Array.from(new Set([grnIdOrNumber, grnNumber || ""].filter(Boolean)));
  const existingTxs = await fetchTransactionsByReference("GRN", lookupIds);
  if (existingTxs.length === 0) return 0;

  const prevPostedByMat = new Map<string, number>();
  existingTxs.forEach((tx) => {
    prevPostedByMat.set(tx.material_id, round4((prevPostedByMat.get(tx.material_id) || 0) + Number(tx.quantity_delta || 0)));
  });

  let reversedCount = 0;
  for (const [matId, postedQty] of prevPostedByMat.entries()) {
    if (Math.abs(postedQty) < 0.00001) continue;
    const mat = materials.find((m) => m.id === matId);
    if (!mat) continue;

    await applyStockDelta({
      material: mat,
      delta: round4(-postedQty),
      transactionType: "GRN_REVERSAL",
      referenceType: "GRN",
      referenceId: existingTxs[0].reference_id || grnIdOrNumber,
      referenceNo: grnNumber || existingTxs[0].reference_no || grnIdOrNumber,
      notes: `Reversed due to GRN deletion (${postedQty} ${mat.uom})`,
    });
    reversedCount++;
  }
  return reversedCount;
}

// ============================================================================
// TRIGGER 2: PRODUCTION ORDER CASTING -> STRICT STOCK CHECK & AUTO DEDUCTION
// ============================================================================

interface MaterialRequirementLine {
  material: InventoryRawMaterial;
  quantity: number;
  note: string;
}

function parseElementVolume(el: any): number {
  const mouldData = typeof el.mould_data === "string" ? safeJsonParse(el.mould_data) : (el.mould_data || {});
  const actVal = Number(mouldData?.actuals?.Concrete);
  if (!isNaN(actVal) && actVal > 0) return actVal;

  const direct = Number(
    el.concrete_volume ??
      el.volume ??
      el.volume_m3 ??
      mouldData?.info?.volume ??
      mouldData?.dims?.vol ??
      mouldData?.volume ??
      mouldData?.paramValues?.volume ??
      mouldData?.matValues?.concrete_volume ??
      0
  );
  if (!isNaN(direct) && direct > 0) return direct;

  const l = Number(el.length || mouldData?.info?.length || mouldData?.dims?.l || 0);
  const w = Number(el.width || mouldData?.info?.width || mouldData?.dims?.w || 200);
  const h = Number(el.height || mouldData?.info?.height || mouldData?.dims?.h || 0);
  if (l > 0 && h > 0) {
    const computed = Math.round(((l * w * h) / 1e9) * 1000) / 1000;
    if (computed > 0) return computed;
  }
  return 0;
}

function safeJsonParse(raw: string): any {
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

function resolveMixDesignForElement(
  el: any,
  projectDesignMixList?: any[]
): { grade: string; mix: { agg12: number; agg20: number; admix: number; cement: number; flyash: number; msand: number } } {
  const mouldData = typeof el.mould_data === "string" ? safeJsonParse(el.mould_data) : (el.mould_data || {});
  const rawGrade = String(
    mouldData?.info?.mixDesign ?? mouldData?.paramValues?.mixDesign ?? el.grade ?? "M40"
  )
    .toUpperCase()
    .trim();

  // Check if project has custom mix design proportions in DB
  if (projectDesignMixList && projectDesignMixList.length > 0 && el.project_code) {
    const projRows = projectDesignMixList.filter(
      (r: any) =>
        String(r.project_code || "").trim().toUpperCase() === String(el.project_code || "").trim().toUpperCase()
    );
    if (projRows.length > 0) {
      const base = MRP_MIX_DESIGNS[rawGrade] || MRP_MIX_DESIGNS["M40"];
      const custom = { ...base };
      projRows.forEach((row: any) => {
        const itemLower = String(row.item || "").toLowerCase();
        const gradesObj = typeof row.grades === "string" ? safeJsonParse(row.grades) : (row.grades || {});
        const val = Number(gradesObj[rawGrade]);
        if (isNaN(val)) return;
        if (itemLower.includes("cement")) custom.cement = val;
        else if (itemLower.includes("12.5") || itemLower.includes("12mm")) custom.agg12 = val;
        else if (itemLower.includes("20mm")) custom.agg20 = val;
        else if (itemLower.includes("sand")) custom.msand = val;
        else if (itemLower.includes("flyash") || itemLower.includes("fly ash")) custom.flyash = val;
        else if (itemLower.includes("admix")) custom.admix = val;
      });
      return { grade: rawGrade, mix: custom };
    }
  }

  // Option B: Hardcoded standard MRP_MIX_DESIGNS
  const normalizedGrade = rawGrade in MRP_MIX_DESIGNS ? rawGrade : "M40";
  return { grade: normalizedGrade, mix: MRP_MIX_DESIGNS[normalizedGrade] };
}

// Welded-mesh clean-up lives with the other steel unit rules in @/lib/steel-units (re-exported for existing imports).
export { sanitizeElementSteelMatValues };

/**
 * Converts a steel_data.matValues entry into metric tonnes (MT), handling `(kgs)` keys accurately
 * and excluding labour/charge items like `weld_mesh_making_charge`.
 */
export function getSteelMatValueInMT(key: string, rawVal: any): number {
  // Unit comes from the field definition only; keys that are not steel weights count as 0
  return steelMatValueKg(key, rawVal) / 1000;
}

/**
 * Detects legacy corrupted `mould_data.actuals.Reinforcement` saved with un-divided kg welded_mesh_tmt.
 */
export function isCorruptedActualReinMT(actualReinMT: any, plannedSteelMT: number): boolean {
  const v = Number(actualReinMT);
  if (isNaN(v) || v <= 0) return false;
  if (plannedSteelMT > 0 && v > plannedSteelMT * 20 && v > 10) return true;
  return false;
}

export function computeElementRawMaterialRequirements(
  el: any,
  materials: InventoryRawMaterial[],
  projectDesignMixList?: any[]
): { lines: MaterialRequirementLine[]; concreteVol: number; steelMT: number; grade: string } {
  const lines: MaterialRequirementLine[] = [];
  const vol = parseElementVolume(el);
  const { grade, mix } = resolveMixDesignForElement(el, projectDesignMixList);

  // 1. Concrete Mix Design ingredients (Option B + Cement Bulker OPC 53G)
  if (vol > 0) {
    const mixEntries: Array<{ key: keyof typeof mix; mixKey: string; label: string }> = [
      { key: "cement", mixKey: "cement", label: "Cement Bulker OPC 53G" },
      { key: "agg12", mixKey: "agg12", label: "12mm Aggregate" },
      { key: "agg20", mixKey: "agg20", label: "20mm Aggregate" },
      { key: "msand", mixKey: "msand", label: "Metal Sand" },
      { key: "flyash", mixKey: "flyash", label: "Flyash" },
      { key: "admix", mixKey: "admix", label: "Admixture" },
    ];

    mixEntries.forEach(({ key, mixKey, label }) => {
      const coeff = Number(mix[key]) || 0;
      const qty = round4(vol * coeff);
      if (qty <= 0) return;

      const mat =
        materials.find((m) => m.mix_key === mixKey) ||
        resolveInventoryMaterial(materials, label);
      if (!mat) return;

      lines.push({
        material: mat,
        quantity: qty,
        note: `Concrete ${grade} · ${vol.toFixed(2)} m³ × ${coeff} ${mat.uom}/m³`,
      });
    });
  }

  // 2. Steel, Reinforcement, Weldmesh, and Strands
  const steelData = typeof el.steel_data === "string" ? safeJsonParse(el.steel_data) : (el.steel_data || {});
  let totalSteelMT = 0;
  const cleanMatValues = sanitizeElementSteelMatValues(steelData?.matValues, steelData, el);

  if (Object.keys(cleanMatValues).length > 0) {
    Object.entries(cleanMatValues).forEach(([k, val]) => {
      const rawVal = Number(val);
      if (isNaN(rawVal) || rawVal <= 0) return;

      const reqDef = STEEL_MATERIAL_REQUIREMENTS.find((r) => r.id === k);
      const mat =
        materials.find((m) => m.steel_key === k) ||
        (reqDef ? resolveInventoryMaterial(materials, reqDef.name.replace(/\s*\([^)]*\)\s*$/, "")) : null);
      if (!mat) return;

      // Steel weights: unit from the field definition (tonnes or kg), converted to the stock item's unit.
      // Other entries (e.g. weld mesh in Sqm) are already in their item's unit.
      const steelKg = steelMatValueKg(k, rawVal);
      const matIsTonnes = mat.uom === "MT" || mat.uom === "Tn";
      const matIsKg = /^kgs?$/i.test(String(mat.uom || ""));
      let qtyInMatUom: number;
      if (steelKg > 0 && matIsTonnes) qtyInMatUom = round4(steelKg / 1000);
      else if (steelKg > 0 && matIsKg) qtyInMatUom = round4(steelKg);
      else qtyInMatUom = round4(rawVal);

      if (steelKg > 0) {
        totalSteelMT = round4(totalSteelMT + steelKg / 1000);
      }

      lines.push({
        material: mat,
        quantity: qtyInMatUom,
        note: `Reinforcement/Strands · ${el.mark || "Element"} (${k})`,
      });
    });
  } else {
    // Fallback: the element's declared total steel (kg fields / summary text with its unit written)
    const fallbackMT = round4(getElementDesignSteelKg(el) / 1000);

    if (fallbackMT > 0) {
      const defaultRebar =
        materials.find((m) => m.steel_key === "steel_12") ||
        resolveInventoryMaterial(materials, "Steel - 12mm");
      if (defaultRebar) {
        totalSteelMT = fallbackMT;
        lines.push({
          material: defaultRebar,
          quantity: /^kgs?$/i.test(String(defaultRebar.uom || "")) ? round4(fallbackMT * 1000) : fallbackMT,
          note: `Steel (total weight fallback) · ${el.mark || "Element"}`,
        });
      }
    }
  }

  // Adjust with actuals from Raw Material Consumption card if explicitly entered
  const mouldData = typeof el.mould_data === "string" ? safeJsonParse(el.mould_data) : (el.mould_data || {});
  const actReinMT = Number(mouldData?.actuals?.Reinforcement);
  const actStrandsMT = Number(mouldData?.actuals?.Strands);

  // Actual consumption entered per bar diameter (mould_data.actuals.steelByDia, MT per steel_XX key):
  // issue exactly those sizes instead of scaling the design split.
  const byDia: Record<string, any> = mouldData?.actuals?.steelByDia || {};
  const diaEntries = Object.entries(byDia)
    .map(([k, v]) => [k, Number(v)] as const)
    .filter(([k, v]) => /^steel_\d+$/.test(k) && !isNaN(v) && v >= 0);
  const diaTotalMT = diaEntries.reduce((s, [, v]) => s + v, 0);

  if (diaEntries.length > 0 && diaTotalMT > 0) {
    for (let i = lines.length - 1; i >= 0; i--) {
      if (lines[i].material.category === "Reinforcement") lines.splice(i, 1);
    }
    totalSteelMT = 0;
    diaEntries.forEach(([k, mt]) => {
      if (mt <= 0) return;
      const reqDef = STEEL_MATERIAL_REQUIREMENTS.find((r) => r.id === k);
      const mat =
        materials.find((m) => m.steel_key === k) ||
        (reqDef ? resolveInventoryMaterial(materials, reqDef.name.replace(/\s*\([^)]*\)\s*$/, "")) : null);
      if (!mat) return;
      const qty = mat.uom === "MT" || mat.uom === "Tn" ? round4(mt) : round4(mt * 1000);
      totalSteelMT = round4(totalSteelMT + mt);
      lines.push({
        material: mat,
        quantity: qty,
        note: `Reinforcement ${k.replace("steel_", "")}mm (Actual consumption) · ${el.mark || "Element"}`,
      });
    });
  } else if (!isNaN(actReinMT) && actReinMT > 0 && !isCorruptedActualReinMT(actReinMT, totalSteelMT)) {
    const reinLines = lines.filter((l) => l.material.category === "Reinforcement");
    const currentReinSum = reinLines.reduce(
      (sum, l) => sum + (l.material.uom === "MT" || l.material.uom === "Tn" ? l.quantity : l.quantity / 1000),
      0
    );
    if (currentReinSum > 0) {
      const scale = actReinMT / currentReinSum;
      reinLines.forEach((l) => {
        l.quantity = round4(l.quantity * scale);
        l.note = `Reinforcement (Actual consumption) · ${el.mark || "Element"}`;
      });
      totalSteelMT = actReinMT;
    } else {
      const defaultRebar =
        materials.find((m) => m.steel_key === "steel_08") ||
        materials.find((m) => m.steel_key === "steel_12") ||
        resolveInventoryMaterial(materials, "Steel - 08mm");
      if (defaultRebar) {
        lines.push({
          material: defaultRebar,
          quantity: actReinMT,
          note: `Reinforcement (Actual consumption) · ${el.mark || "Element"}`,
        });
        totalSteelMT = round4(totalSteelMT + actReinMT);
      }
    }
  }

  if (!isNaN(actStrandsMT) && actStrandsMT > 0) {
    const strandLines = lines.filter((l) => l.material.category === "Strands");
    if (strandLines.length > 0) {
      const curStrandSum = strandLines.reduce(
        (sum, l) => sum + (l.material.uom === "MT" || l.material.uom === "Tn" ? l.quantity : l.quantity / 1000),
        0
      );
      if (curStrandSum > 0) {
        const scale = actStrandsMT / curStrandSum;
        strandLines.forEach((l) => {
          l.quantity = round4(l.quantity * scale);
          l.note = `Strands (Actual consumption) · ${el.mark || "Element"}`;
        });
      }
    } else {
      const defaultStrands =
        materials.find((m) => m.steel_key === "strand_12_7") ||
        resolveInventoryMaterial(materials, "Strands - 12.7mm");
      if (defaultStrands) {
        lines.push({
          material: defaultStrands,
          quantity: actStrandsMT,
          note: `Strands (Actual consumption) · ${el.mark || "Element"}`,
        });
      }
    }
  }

  return { lines, concreteVol: round4(vol), steelMT: round4(totalSteelMT), grade };
}

/**
 * STRICT BLOCKING CHECK + AUTOMATIC DEDUCTION FOR CASTING
 * 1. Skips elements already deducted (idempotent by element.id).
 * 2. Aggregates total Concrete Mix + Steel requirements across all elements in the batch.
 * 3. If ANY material has insufficient stock (current_stock < required), BLOCKS casting
 *    and returns `{ ok: false, shortfalls, message }` without modifying stock!
 * 4. If all stock is available, deducts every required ingredient and logs CASTING_ISSUE rows.
 */
export async function validateAndDeductCastingStock(
  elements: any[],
  poNo?: string,
  projectDesignMixList?: any[],
  targetLocationName?: string
): Promise<CastingDeductionResult> {
  if (!elements || elements.length === 0) {
    return {
      ok: true,
      shortfalls: [],
      deductedMaterialsCount: 0,
      totalConcreteVol: 0,
      totalSteelMT: 0,
      message: "No elements to deduct.",
    };
  }

  const materials = await fetchInventoryMaterials();
  const locationStocks = await fetchLocationStocks();
  const elementIds = elements.map((e) => String(e.id || "")).filter(Boolean);
  const existingCastingTxs = await fetchTransactionsByReference("PRODUCTION_CASTING", elementIds);
  const alreadyDeductedElementIds = new Set(existingCastingTxs.map((t) => t.reference_id));

  const pendingElements = elements.filter((el) => !alreadyDeductedElementIds.has(String(el.id)));
  if (pendingElements.length === 0) {
    return {
      ok: true,
      shortfalls: [],
      deductedMaterialsCount: 0,
      totalConcreteVol: 0,
      totalSteelMT: 0,
      message: "Inventory already deducted for these element(s).",
    };
  }

  // Resolve deduction location from project master or override
  let projectLocationMap = new Map<string, string>();
  try {
    const projectCodes = Array.from(new Set(pendingElements.map((e) => e.project_code).filter(Boolean)));
    if (projectCodes.length > 0) {
      const { data: pmRows } = await (supabase as any)
        .from("project_master")
        .select("project_code, factory_costcentre, location")
        .in("project_code", projectCodes);
      (pmRows || []).forEach((r: any) => {
        if (r.project_code) {
          const loc = r.location;
          if (loc) {
            projectLocationMap.set(String(r.project_code).toUpperCase(), String(loc));
          }
        }
      });
    }
  } catch {}

  const firstProjCode = pendingElements[0]?.project_code;
  const assignedLoc = firstProjCode ? projectLocationMap.get(String(firstProjCode).toUpperCase()) : undefined;
  const targetLoc = targetLocationName || assignedLoc || "Factory";

  // Step 1: Compute per-element lines & aggregate total required per material across the whole batch
  const perElementBreakdown: Array<{ el: any; lines: MaterialRequirementLine[]; vol: number; steelMT: number }> = [];
  const totalRequiredByMat = new Map<string, { material: InventoryRawMaterial; required: number }>();
  let totalConcreteVol = 0;
  let totalSteelMT = 0;

  for (const el of pendingElements) {
    const calc = computeElementRawMaterialRequirements(el, materials, projectDesignMixList);
    totalConcreteVol = round4(totalConcreteVol + calc.concreteVol);
    totalSteelMT = round4(totalSteelMT + calc.steelMT);
    perElementBreakdown.push({ el, lines: calc.lines, vol: calc.concreteVol, steelMT: calc.steelMT });

    for (const line of calc.lines) {
      const existing = totalRequiredByMat.get(line.material.id);
      if (existing) {
        existing.required = round4(existing.required + line.quantity);
      } else {
        totalRequiredByMat.set(line.material.id, {
          material: line.material,
          required: round4(line.quantity),
        });
      }
    }
  }

  // Step 2: STRICT STOCK AVAILABILITY CHECK AT THE TARGET LOCATION (Block casting if ANY material is short!)
  const shortfalls: StockShortfall[] = [];
  for (const { material, required } of totalRequiredByMat.values()) {
    // Check available stock specifically at the assigned location (e.g. Factory)
    const locAvail = getEffectiveMaterialStockAtLocation(material, locationStocks, targetLoc);
    const globalAvail = round4(material.current_stock);
    const available = Math.min(locAvail, globalAvail);

    if (available + 0.00001 < required) {
      shortfalls.push({
        materialId: material.id,
        materialName: material.material_name,
        category: material.category,
        uom: material.uom,
        required,
        available,
        shortage: round4(required - available),
      });
    }
  }

  if (shortfalls.length > 0) {
    const summaryText = shortfalls
      .slice(0, 4)
      .map((s) => `${s.materialName} (Need ${s.required} ${s.uom}, Avail ${s.available} ${s.uom} at ${targetLoc})`)
      .join("; ");
    const moreText = shortfalls.length > 4 ? ` +${shortfalls.length - 4} more` : "";
    return {
      ok: false,
      shortfalls,
      deductedMaterialsCount: 0,
      totalConcreteVol,
      totalSteelMT,
      message: `Casting blocked: Insufficient raw material stock at location "${targetLoc}". Deficient: ${summaryText}${moreText}. Inward stock via GRN at "${targetLoc}" before casting.`,
    };
  }

  // Step 3: All stock sufficient -> Deduct from target location
  const touchedMaterialIds = new Set<string>();
  // Each material is deducted in its own chain of calls. Different materials touch
  // different rows, so they run side by side; lines of the same material stay in order.
  const jobsByMaterial = new Map<string, Array<{ el: any; line: MaterialRequirementLine }>>();
  for (const { el, lines } of perElementBreakdown) {
    for (const line of lines) {
      const key = String(line.material.id);
      if (!jobsByMaterial.has(key)) jobsByMaterial.set(key, []);
      jobsByMaterial.get(key)!.push({ el, line });
    }
  }
  const deductLine = async (el: any, line: MaterialRequirementLine) => {
    const refNo = poNo ? `${poNo} · ${el.mark || el.id}` : String(el.mark || el.id);
    {
      // Deduct raw materials from the resolved target location (e.g. Factory)
      const deductionLoc = targetLoc;

      // FIFO depletion at production facility first to capture exact lots, PO rates, and values
      let consumedLotSummary: string | null = null;
      let consumedRateSum = Number(line.material.unit_rate) || 0;
      let consumedTotalVal = round4(line.quantity * (Number(line.material.unit_rate) || 0));
      let lotBreakdown: InventoryLotBreakdownItem[] = [];

      try {
        const fifoOut = await consumeStockFifo({
          materialId: line.material.id,
          locationName: targetLoc,
          quantity: line.quantity,
          referenceType: "PRODUCTION_CASTING",
          referenceNo: refNo,
        });
        if (fifoOut.consumedLayers.length > 0) {
          lotBreakdown = fifoOut.consumedLayers.map((c) => ({
            grnNo: c.referenceNo,
            lotNo: c.originalGrnNo || c.referenceNo,
            qty: c.consumedQty,
            rate: c.unitRate,
            value: round4(c.consumedQty * c.unitRate),
          }));
          const lots = Array.from(new Set(lotBreakdown.map((b) => b.lotNo).filter(Boolean)));
          consumedLotSummary = lots.join(", ") || null;
          // USER'S RULE: in rate colm it want to show the total rate, do only SUM of rates (no average)
          consumedRateSum = round4(fifoOut.consumedLayers.reduce((s, c) => s + c.unitRate, 0));
          consumedTotalVal = round4(fifoOut.consumedLayers.reduce((s, c) => s + c.consumedQty * c.unitRate, 0));
        } else {
          // If 0 layers consumed at targetLoc (e.g. casting physically deducted at GBL, but inward was at Factory/Main Yard):
          // Check plant-wide active stock layers sorted GRN-wise FIFO
          const allLayers = await fetchStockLayers(undefined, line.material.id);
          const activeOtherLayers = allLayers
            .filter((l) => Number(l.remaining_qty) > 0.00001)
            .sort((a, b) => {
              const d = (a.receipt_date || "").localeCompare(b.receipt_date || "");
              if (d !== 0) return d;
              return (a.reference_no || "").localeCompare(b.reference_no || "", undefined, { numeric: true });
            });

          if (activeOtherLayers.length > 0) {
            let rem = line.quantity;
            for (const layer of activeOtherLayers) {
              if (rem <= 0.00001) break;
              const avail = Number(layer.remaining_qty) || 0;
              const take = Math.min(avail, rem);
              await updateStockLayerRemaining(layer.id, round4(avail - take));
              const uRate = Number(layer.unit_rate) || Number(line.material.unit_rate) || 0;
              lotBreakdown.push({
                grnNo: layer.reference_no,
                lotNo: layer.original_grn_no || layer.reference_no,
                qty: take,
                rate: uRate,
                value: round4(take * uRate),
              });
              rem = round4(rem - take);
            }
            if (lotBreakdown.length > 0) {
              const lots = Array.from(new Set(lotBreakdown.map((b) => b.lotNo).filter(Boolean)));
              consumedLotSummary = lots.join(", ") || null;
              consumedRateSum = round4(lotBreakdown.reduce((s, b) => s + b.rate, 0));
              consumedTotalVal = round4(lotBreakdown.reduce((s, b) => s + b.value, 0));
            }
          } else {
            // Still no layers: use resolveHistoricalLotAndRateForMaterial fallback
            const res = resolveHistoricalLotAndRateForMaterial({
              materialId: line.material.id,
              materialName: line.material.material_name,
              materials,
              stockLayers: allLayers,
              locationName: targetLoc,
            });
            if (res.lotNo && res.lotNo !== "—") {
              consumedLotSummary = res.lotNo;
              if (res.rate > 0) {
                consumedRateSum = res.rate;
                consumedTotalVal = round4(line.quantity * res.rate);
              }
              lotBreakdown = [
                {
                  grnNo: res.grnNo,
                  lotNo: res.lotNo,
                  qty: line.quantity,
                  rate: consumedRateSum,
                  value: consumedTotalVal,
                },
              ];
            }
          }
        }
      } catch (fifoErr) {
        console.warn("[Inventory] Casting FIFO consume notice:", fifoErr);
      }

      await applyStockDelta({
        material: line.material,
        delta: round4(-line.quantity),
        transactionType: "CASTING_ISSUE",
        referenceType: "PRODUCTION_CASTING",
        referenceId: String(el.id),
        referenceNo: refNo,
        locationName: targetLoc,
        projectCode: el.project_code || null,
        notes: line.note,
        batchLotNo: consumedLotSummary,
        unitRate: consumedRateSum,
        totalValue: consumedTotalVal,
        lotBreakdown: lotBreakdown.length > 0 ? lotBreakdown : null,
      });
      touchedMaterialIds.add(line.material.id);
    }
  };
  await Promise.all(
    Array.from(jobsByMaterial.values()).map(async (jobs) => {
      for (const { el, line } of jobs) await deductLine(el, line);
    })
  );

  return {
    ok: true,
    shortfalls: [],
    deductedMaterialsCount: touchedMaterialIds.size,
    totalConcreteVol,
    totalSteelMT,
    message: `Inventory deducted for ${pendingElements.length} element(s): ${totalConcreteVol.toFixed(2)} m³ concrete mix + ${totalSteelMT.toFixed(3)} MT steel.`,
  };
}

/**
 * RECONCILE CASTING STOCK CONSUMPTION
 * Called when a supervisor saves updated Raw Material Consumption on an already-casted element.
 * Computes difference vs previously deducted quantities and updates inventory_location_stock
 * and inventory_transactions at the project's assigned location.
 */
export async function reconcileCastingStockDeltaForElement(
  element: any,
  poNo?: string,
  projectDesignMixList?: any[]
): Promise<{ ok: boolean; message: string }> {
  try {
    const elementId = String(element?.id || "");
    if (!elementId) return { ok: false, message: "Missing element id" };

    const materials = await fetchInventoryMaterials();
    const existingTxs = await fetchTransactionsByReference("PRODUCTION_CASTING", [elementId]);
    if (!existingTxs || existingTxs.length === 0) {
      // Element has not been casted yet, so no previous deduction to adjust
      return { ok: true, message: "No previous casting transactions to adjust." };
    }

    // Previous deduction per material
    const previousDeductedByMat = new Map<string, number>();
    let prevLoc = existingTxs[0]?.location_name || "Main Yard";
    existingTxs.forEach((t) => {
      if (t.location_name) prevLoc = t.location_name;
      const prev = previousDeductedByMat.get(t.material_id) || 0;
      previousDeductedByMat.set(t.material_id, round4(prev + Math.abs(Number(t.quantity_delta) || 0)));
    });

    // Recompute current requirements with updated consumption actuals
    const calc = computeElementRawMaterialRequirements(element, materials, projectDesignMixList);
    const newRequiredByMat = new Map<string, { material: InventoryRawMaterial; quantity: number }>();
    calc.lines.forEach((l) => {
      const ex = newRequiredByMat.get(l.material.id);
      if (ex) {
        ex.quantity = round4(ex.quantity + l.quantity);
      } else {
        newRequiredByMat.set(l.material.id, { material: l.material, quantity: round4(l.quantity) });
      }
    });

    const allMatIds = Array.from(new Set([...previousDeductedByMat.keys(), ...newRequiredByMat.keys()]));
    let adjustmentsCount = 0;

    // One adjustment per material (each its own rows), so they run side by side
    await Promise.all(allMatIds.map(async (matId) => {
      const oldQty = previousDeductedByMat.get(matId) || 0;
      const newEntry = newRequiredByMat.get(matId);
      const newQty = newEntry?.quantity || 0;
      const diff = round4(newQty - oldQty); // positive = need to deduct more, negative = refund

      if (Math.abs(diff) < 0.0001) return;

      const mat = newEntry?.material || materials.find((m) => m.id === matId);
      if (!mat) return;

      const refNo = poNo ? `${poNo} · ${element.mark || elementId}` : String(element.mark || elementId);
      await applyStockDelta({
        material: mat,
        delta: round4(-diff),
        transactionType: "CASTING_ISSUE",
        referenceType: "PRODUCTION_CASTING",
        referenceId: elementId,
        referenceNo: refNo,
        locationName: prevLoc,
        projectCode: element.project_code || null,
        notes: `Consumption adjustment · ${element.mark || "Element"} (${diff > 0 ? "+" : ""}${diff} ${mat.uom})`,
      });
      adjustmentsCount++;
    }));

    return {
      ok: true,
      message:
        adjustmentsCount > 0
          ? `Inventory updated with adjusted consumption (${adjustmentsCount} items).`
          : "No change in stock consumption.",
    };
  } catch (err: any) {
    console.error("[Inventory] Failed to reconcile casting consumption:", err);
    return { ok: false, message: err?.message || "Failed to reconcile consumption." };
  }
}

// ============================================================================
// MULTI-LOCATION STOCK MATRIX & SEQUENTIAL VOUCHER NUMBERS
// ============================================================================

function getFyShort(): string {
  const now = new Date();
  const y = now.getFullYear() % 100;
  const m = now.getMonth() + 1;
  return m >= 4 ? `${y}-${y + 1}` : `${y - 1}-${y}`;
}

function generateVoucherNo(prefix: string, existingNos: string[]): string {
  const fy = getFyShort();
  let maxSeq = 0;
  existingNos.forEach((no) => {
    const parts = String(no || "").split("/");
    const tail = parseInt(parts[parts.length - 1] || "0", 10);
    if (!isNaN(tail) && tail > maxSeq) maxSeq = tail;
  });
  return `${prefix}/${fy}/${String(maxSeq + 1).padStart(4, "0")}`;
}

export async function fetchLocationStocks(): Promise<InventoryLocationStock[]> {
  if (cachedDbMode === "local_fallback") {
    return readLocalJson<InventoryLocationStock>(LOCAL_LOC_STOCK_KEY);
  }
  try {
    const { data, error } = await (supabase as any)
      .from("inventory_location_stock")
      .select("*")
      .order("location_name", { ascending: true });
    if (error) {
      if (isMissingTableError(error)) {
        cachedOpsDbMode = "local_fallback";
        return readLocalJson<InventoryLocationStock>(LOCAL_LOC_STOCK_KEY);
      }
      throw error;
    }
    cachedOpsDbMode = "supabase";
    return (data || []).map((r: any) => ({
      ...r,
      current_stock: Number(r.current_stock) || 0,
    }));
  } catch {
    cachedOpsDbMode = "local_fallback";
    return readLocalJson<InventoryLocationStock>(LOCAL_LOC_STOCK_KEY);
  }
}

export function getEffectiveMaterialStockAtLocation(
  material: InventoryRawMaterial,
  locationStocks: InventoryLocationStock[],
  selectedLocation: string,
  grnSummaryMap?: Map<string, GrnMaterialSummary>,
  scopedLocation?: string
): number {
  if (!selectedLocation || selectedLocation === "All") {
    return round4(Number(material.current_stock) || 0);
  }
  const targetLower = selectedLocation.trim().toLowerCase();
  const locRow = (locationStocks || []).find(
    (ls) => ls.material_id === material.id && String(ls.location_name || "").trim().toLowerCase() === targetLower
  );
  if (locRow) {
    return round4(Number(locRow.current_stock) || 0);
  }
  // If no locRow exists in locationStocks, check if there is GRN stock explicitly scoped to THIS location
  if (grnSummaryMap && (!scopedLocation || scopedLocation.trim().toLowerCase() === targetLower)) {
    const grnInfo = grnSummaryMap.get(material.id);
    if (grnInfo && grnInfo.totalGrnAccepted > 0) {
      return round4(grnInfo.totalGrnAccepted);
    }
  }
  return 0;
}

export async function reconcileLocationStocksFromGrns(
  materials: InventoryRawMaterial[],
  grns: GrnLikeRecord[],
  orders?: any[]
): Promise<boolean> {
  if (!materials.length || !grns.length) return false;
  const existing = await fetchLocationStocks();

  // Map existing records by `${material_id}::${location_name.toLowerCase()}`
  const existingMap = new Map<string, InventoryLocationStock>();
  for (const ls of existing) {
    const k = `${ls.material_id}::${String(ls.location_name || "").trim().toLowerCase()}`;
    existingMap.set(k, ls);
  }

  // Aggregate accepted quantities from all QC-Passed GRNs
  const locTotals = new Map<string, { material_id: string; location_name: string; qty: number }>();
  for (const grn of grns) {
    if (!isGrnQcPassed(grn)) continue;
    for (const item of grn.items || []) {
      const accepted =
        item.accepted_qty !== undefined && item.accepted_qty !== null
          ? Number(item.accepted_qty)
          : Math.max(0, (Number(item.received_qty) || 0) - (Number(item.rejected_qty) || 0));
      if (accepted <= 0) continue;
      const label = extractGrnItemLabel(item);
      if (!label) continue;
      const mat = resolveInventoryMaterial(materials, label);
      if (!mat) continue;
      const loc = String(item.storage_location || grn.storage_location || "Main Yard").trim() || "Main Yard";
      const qty = convertQuantityToMaterialUom(accepted, item.uom, mat.uom);
      const key = `${mat.id}::${loc.toLowerCase()}`;
      const curr = locTotals.get(key) || { material_id: mat.id, location_name: loc, qty: 0 };
      curr.qty = round4(curr.qty + qty);
      locTotals.set(key, curr);
    }
  }

  if (locTotals.size === 0) return false;

  // Determine which location stock rows need to be seeded or updated:
  // 1. If row does NOT exist in inventory_location_stock, create it with the GRN received qty.
  // 2. If row exists with 0 stock while GRN has positive stock, update it with the GRN stock.
  const rowsToUpsert: Array<{ material_id: string; location_name: string; qty: number }> = [];
  for (const [key, item] of locTotals.entries()) {
    const existingRow = existingMap.get(key);
    if (!existingRow) {
      rowsToUpsert.push(item);
    } else if (Number(existingRow.current_stock || 0) === 0 && item.qty > 0) {
      rowsToUpsert.push(item);
    }
  }

  if (rowsToUpsert.length === 0) return false;
  const now = new Date().toISOString();

  if (cachedOpsDbMode === "supabase" && cachedDbMode === "supabase") {
    const rows = rowsToUpsert.map((r) => ({
      material_id: r.material_id,
      location_name: r.location_name,
      current_stock: r.qty,
      updated_at: now,
    }));
    await (supabase as any)
      .from("inventory_location_stock")
      .upsert(rows, { onConflict: "material_id,location_name" });
  } else {
    const localRows = readLocalJson<InventoryLocationStock>(LOCAL_LOC_STOCK_KEY);
    for (const r of rowsToUpsert) {
      const idx = localRows.findIndex(
        (ls) =>
          ls.material_id === r.material_id &&
          ls.location_name.toLowerCase() === r.location_name.toLowerCase()
      );
      if (idx >= 0) {
        localRows[idx].current_stock = r.qty;
        localRows[idx].updated_at = now;
      } else {
        localRows.push({
          id: makeUuid(),
          material_id: r.material_id,
          location_name: r.location_name,
          current_stock: r.qty,
          updated_at: now,
        });
      }
    }
    writeLocalJson(LOCAL_LOC_STOCK_KEY, localRows);
  }

  // Also seed/reconcile inventory_stock_layers so FIFO layers exist for all QC-passed GRNs
  try {
    const existingLayers = await fetchStockLayers();
    const existingRefKeys = new Set(
      existingLayers.map((l) => `${l.material_id}::${l.reference_no}::${String(l.location_name).toLowerCase()}`)
    );
    for (const grn of grns) {
      if (!isGrnQcPassed(grn)) continue;
      const grnDate = (grn as any).grn_date || (grn as any).created_at?.slice(0, 10) || now.slice(0, 10);
      const grnNo = grn.grn_number || "GRN";
      for (const item of grn.items || []) {
        const accepted =
          item.accepted_qty !== undefined && item.accepted_qty !== null
            ? Number(item.accepted_qty)
            : Math.max(0, (Number(item.received_qty) || 0) - (Number(item.rejected_qty) || 0));
        if (accepted <= 0) continue;
        const label = extractGrnItemLabel(item);
        if (!label) continue;
        const mat = resolveInventoryMaterial(materials, label);
        if (!mat) continue;
        const loc = String(item.storage_location || grn.storage_location || "Factory").trim() || "Factory";
        const qty = convertQuantityToMaterialUom(accepted, item.uom, mat.uom);
        const lot =
          (item as any).batch_lot_no ||
          (grn as any).batch_lot_number ||
          grn.delivery_challan_no ||
          grnNo;
        const poRate = orders && orders.length > 0 ? getPoRateForGrnItem(grn, item, orders) : 0;
        const effectiveRate =
          poRate > 0
            ? poRate
            : Number((item as any).unit_rate || (item as any).rate || mat.unit_rate) || 0;

        const existingLayer = existingLayers.find(
          (l) =>
            l.material_id === mat.id &&
            l.reference_no === grnNo &&
            String(l.location_name).trim().toLowerCase() === loc.toLowerCase()
        );

        const refKey = `${mat.id}::${grnNo}::${loc.toLowerCase()}`;
        if (!existingLayer) {
          existingRefKeys.add(refKey);
          await recordInwardStockLayer({
            material_id: mat.id,
            material_name: mat.material_name,
            location_name: loc,
            layer_type: "GRN_RECEIPT",
            receipt_date: grnDate,
            received_qty: qty,
            remaining_qty: qty,
            uom: mat.uom,
            unit_rate: effectiveRate,
            reference_no: grnNo,
            reference_id: grn.id,
            original_grn_no: lot,
          });
        } else {
          // If layer already exists but lacks the vendor lot or has outdated rate, update it!
          const needsLotUpd = !existingLayer.original_grn_no || existingLayer.original_grn_no === grnNo;
          const needsRateUpd = poRate > 0 && Math.abs(Number(existingLayer.unit_rate || 0) - poRate) > 0.01;
          if (needsLotUpd || needsRateUpd) {
            await updateStockLayerDetails(existingLayer.id, {
              original_grn_no: lot,
              unit_rate: poRate > 0 ? poRate : undefined,
            });
          }
        }
      }
    }

    // Also heal any transferred inward stock layers that currently have zero unit_rate or missing vendor lot
    const zeroRateTransfers = existingLayers.filter(
      (l) => l.layer_type === "STOCK_TRANSFER_IN" && (!l.unit_rate || Number(l.unit_rate) <= 0)
    );
    for (const zt of zeroRateTransfers) {
      const zMat = materials.find((m) => m.id === zt.material_id);
      if (!zMat) continue;
      const resolved = resolveHistoricalLotAndRateForMaterial({
        materialId: zMat.id,
        materialName: zMat.material_name,
        materials,
        stockLayers: existingLayers,
        grns,
        orders,
        locationName: zt.source_location || undefined,
      });
      if (resolved.rate > 0) {
        await updateStockLayerDetails(zt.id, {
          unit_rate: resolved.rate,
          original_grn_no: zt.original_grn_no || (resolved.lotNo !== "—" ? resolved.lotNo : undefined),
        });
      }
    }
  } catch (err) {
    console.warn("[Inventory] Stock layers reconcile notice:", err);
  }

  return true;
}

export const seedLocationStockFromGrnsIfEmpty = reconcileLocationStocksFromGrns;

// ============================================================================
// TAB 3: STOCK OUTWARD (MANUAL MATERIAL ISSUE SLIPS)
// ============================================================================

export async function fetchMaterialIssues(): Promise<InventoryMaterialIssue[]> {
  if (cachedDbMode === "local_fallback" || cachedOpsDbMode === "local_fallback") {
    return readLocalJson<InventoryMaterialIssue>(LOCAL_ISSUES_KEY);
  }
  try {
    const { data, error } = await (supabase as any)
      .from("inventory_material_issues")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) {
      if (isMissingTableError(error)) {
        cachedOpsDbMode = "local_fallback";
        return readLocalJson<InventoryMaterialIssue>(LOCAL_ISSUES_KEY);
      }
      throw error;
    }
    cachedOpsDbMode = "supabase";
    return (data || []).map((r: any) => ({ ...r, quantity: Number(r.quantity) || 0 }));
  } catch {
    cachedOpsDbMode = "local_fallback";
    return readLocalJson<InventoryMaterialIssue>(LOCAL_ISSUES_KEY);
  }
}

export async function createMaterialIssue(input: {
  issue_date: string;
  location_name: string;
  project_code?: string;
  production_order_no?: string;
  material_id: string;
  quantity: number;
  issued_to?: string;
  purpose?: string;
  remarks?: string;
}): Promise<InventoryMaterialIssue> {
  const materials = await fetchInventoryMaterials();
  const mat = materials.find((m) => m.id === input.material_id);
  if (!mat) throw new Error("Raw material not found.");

  const qty = round4(Number(input.quantity) || 0);
  if (qty <= 0) throw new Error("Issue quantity must be greater than zero.");

  const locationStocks = await fetchLocationStocks();
  const locAvail = getEffectiveMaterialStockAtLocation(mat, locationStocks, input.location_name);
  const avail = Math.min(round4(mat.current_stock), locAvail > 0 ? locAvail : round4(mat.current_stock));
  if (locAvail + 0.00001 < qty || avail + 0.00001 < qty) {
    throw new Error(
      `Insufficient stock for ${mat.material_name} at "${input.location_name}". Available: ${locAvail} ${mat.uom}, Requested: ${qty} ${mat.uom}.`
    );
  }

  const existing = await fetchMaterialIssues();
  const issueNo = generateVoucherNo("ISS", existing.map((i) => i.issue_no));
  const now = new Date().toISOString();

  const payload = {
    issue_no: issueNo,
    issue_date: input.issue_date || now.slice(0, 10),
    location_name: input.location_name,
    project_code: input.project_code?.trim() || null,
    production_order_no: input.production_order_no?.trim() || null,
    material_id: mat.id,
    material_name: mat.material_name,
    quantity: qty,
    uom: mat.uom,
    issued_to: input.issued_to?.trim() || null,
    purpose: input.purpose?.trim() || null,
    remarks: input.remarks?.trim() || null,
  };

  let created: InventoryMaterialIssue;
  if (cachedDbMode === "local_fallback" || cachedOpsDbMode === "local_fallback") {
    created = { ...payload, id: makeUuid(), created_at: now };
    const list = readLocalJson<InventoryMaterialIssue>(LOCAL_ISSUES_KEY);
    list.unshift(created);
    writeLocalJson(LOCAL_ISSUES_KEY, list);
  } else {
    const { data, error } = await (supabase as any)
      .from("inventory_material_issues")
      .insert(payload)
      .select("*")
      .single();
    if (error) {
      if (isMissingTableError(error)) {
        cachedOpsDbMode = "local_fallback";
        created = { ...payload, id: makeUuid(), created_at: now };
        const list = readLocalJson<InventoryMaterialIssue>(LOCAL_ISSUES_KEY);
        list.unshift(created);
        writeLocalJson(LOCAL_ISSUES_KEY, list);
      } else {
        throw error;
      }
    } else {
      created = { ...data, quantity: Number(data.quantity) || 0 };
    }
  }

  const noteParts = [
    payload.issued_to ? `Issued To: ${payload.issued_to}` : "",
    payload.production_order_no ? `PO: ${payload.production_order_no}` : "",
    payload.purpose || "",
    payload.remarks || "",
  ].filter(Boolean);

  await applyStockDelta({
    material: mat,
    delta: round4(-qty),
    transactionType: "PRODUCTION_ISSUE",
    referenceType: "MATERIAL_ISSUE",
    referenceId: created.id,
    referenceNo: created.issue_no,
    locationName: payload.location_name,
    projectCode: payload.project_code,
    notes: noteParts.join(" · ") || `Material issued from ${payload.location_name}`,
  });

  // Consume from issuing location FIFO layers
  try {
    await consumeStockFifo({
      materialId: mat.id,
      locationName: payload.location_name,
      quantity: qty,
      referenceType: "MATERIAL_ISSUE",
      referenceNo: created.issue_no,
    });
  } catch (fifoErr) {
    console.warn("[Inventory] Issue FIFO consume notice:", fifoErr);
  }

  return created;
}

// ============================================================================
// TAB 4: STOCK TRANSFER (INTER-LOCATION / PLANT TRANSFERS)
// ============================================================================

export async function fetchStockTransfers(): Promise<InventoryStockTransfer[]> {
  if (cachedDbMode === "local_fallback" || cachedOpsDbMode === "local_fallback") {
    return readLocalJson<InventoryStockTransfer>(LOCAL_TRANSFERS_KEY);
  }
  try {
    const { data, error } = await (supabase as any)
      .from("inventory_stock_transfers")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) {
      if (isMissingTableError(error)) {
        cachedOpsDbMode = "local_fallback";
        return readLocalJson<InventoryStockTransfer>(LOCAL_TRANSFERS_KEY);
      }
      throw error;
    }
    cachedOpsDbMode = "supabase";
    return (data || []).map((r: any) => ({
      ...r,
      quantity: Number(r.quantity) || 0,
      batch_lot_no: r.batch_lot_no || null,
    }));
  } catch {
    cachedOpsDbMode = "local_fallback";
    return readLocalJson<InventoryStockTransfer>(LOCAL_TRANSFERS_KEY);
  }
}

export async function createStockTransfer(input: {
  transfer_date: string;
  from_location: string;
  to_location: string;
  material_id: string;
  quantity: number;
  vehicle_no?: string;
  driver_name?: string;
  requested_by?: string;
  remarks?: string;
}): Promise<InventoryStockTransfer> {
  if (!input.from_location || !input.to_location) {
    throw new Error("Both From Location and To Location are required.");
  }
  if (input.from_location.trim().toLowerCase() === input.to_location.trim().toLowerCase()) {
    throw new Error("From Location and To Location must be different.");
  }

  const materials = await fetchInventoryMaterials();
  const mat = materials.find((m) => m.id === input.material_id);
  if (!mat) throw new Error("Raw material not found.");

  const qty = round4(Number(input.quantity) || 0);
  if (qty <= 0) throw new Error("Transfer quantity must be greater than zero.");

  const locationStocks = await fetchLocationStocks();
  const availFrom = getEffectiveMaterialStockAtLocation(mat, locationStocks, input.from_location);
  if (availFrom + 0.00001 < qty) {
    throw new Error(
      `Insufficient stock at "${input.from_location}". Available: ${availFrom} ${mat.uom}, Requested: ${qty} ${mat.uom}.`
    );
  }

  const existing = await fetchStockTransfers();
  const transferNo = generateVoucherNo("TRF", existing.map((t) => t.transfer_no));
  const now = new Date().toISOString();

  // Step A: FIFO deduction at from_location to inherit the oldest active lot number and unit rate
  let consumedOriginalGrn: string | null = null;
  let consumedRate = Number(mat.unit_rate) || 0;
  try {
    const fifoOut = await consumeStockFifo({
      materialId: mat.id,
      locationName: input.from_location.trim(),
      quantity: qty,
      referenceType: "STOCK_TRANSFER",
      referenceNo: transferNo,
    });
    if (fifoOut.consumedLayers.length > 0) {
      const lots = Array.from(
        new Set(
          fifoOut.consumedLayers
            .map((c) => c.originalGrnNo || c.referenceNo)
            .filter((x): x is string => Boolean(x && x.trim()))
        )
      );
      consumedOriginalGrn = lots.join(", ") || null;
      const totalCost = fifoOut.consumedLayers.reduce((s, c) => s + c.consumedQty * c.unitRate, 0);
      if (fifoOut.totalConsumed > 0) {
        consumedRate = round4(totalCost / fifoOut.totalConsumed);
      }
    }
    
    // Fallback: inherit lot and rate from plant-wide stock layers if missing or rate is 0
    if (consumedRate <= 0 || !consumedOriginalGrn) {
      const allLayers = await fetchStockLayers();
      const resolved = resolveHistoricalLotAndRateForMaterial({
        materialId: mat.id,
        materialName: mat.material_name,
        materials,
        stockLayers: allLayers,
        locationName: input.from_location.trim(),
      });
      if (!consumedOriginalGrn && resolved.lotNo && resolved.lotNo !== "—" && resolved.lotNo !== "-") {
        consumedOriginalGrn = resolved.lotNo;
      }
      if (consumedRate <= 0 && resolved.rate > 0) {
        consumedRate = resolved.rate;
      } else if (consumedRate <= 0) {
        const plantWide = resolveHistoricalLotAndRateForMaterial({
          materialId: mat.id,
          materialName: mat.material_name,
          materials,
          stockLayers: allLayers,
        });
        if (plantWide.rate > 0) {
          consumedRate = plantWide.rate;
        }
      }
    }
  } catch (fifoErr) {
    console.warn("[Inventory] Transfer FIFO out notice:", fifoErr);
  }

  const payload = {
    transfer_no: transferNo,
    transfer_date: input.transfer_date || now.slice(0, 10),
    from_location: input.from_location.trim(),
    to_location: input.to_location.trim(),
    material_id: mat.id,
    material_name: mat.material_name,
    batch_lot_no: consumedOriginalGrn || null,
    quantity: qty,
    uom: mat.uom,
    vehicle_no: input.vehicle_no?.trim() || null,
    driver_name: input.driver_name?.trim() || null,
    requested_by: input.requested_by?.trim() || null,
    status: "Completed" as const,
    remarks: input.remarks?.trim() || null,
  };

  let created: InventoryStockTransfer;
  if (cachedDbMode === "local_fallback" || cachedOpsDbMode === "local_fallback") {
    created = { ...payload, id: makeUuid(), created_at: now };
    const list = readLocalJson<InventoryStockTransfer>(LOCAL_TRANSFERS_KEY);
    list.unshift(created);
    writeLocalJson(LOCAL_TRANSFERS_KEY, list);
  } else {
    const { data, error } = await (supabase as any)
      .from("inventory_stock_transfers")
      .insert(payload)
      .select("*")
      .single();
    if (error) {
      if (isMissingTableError(error)) {
        cachedOpsDbMode = "local_fallback";
        created = { ...payload, id: makeUuid(), created_at: now };
        const list = readLocalJson<InventoryStockTransfer>(LOCAL_TRANSFERS_KEY);
        list.unshift(created);
        writeLocalJson(LOCAL_TRANSFERS_KEY, list);
      } else if (error.message?.includes("batch_lot_no") || error.code === "42703") {
        // Fallback gracefully if database column not yet migrated
        const fallbackPayload = { ...payload };
        delete (fallbackPayload as any).batch_lot_no;
        const retry = await (supabase as any)
          .from("inventory_stock_transfers")
          .insert(fallbackPayload)
          .select("*")
          .single();
        if (retry.error) throw retry.error;
        created = {
          ...retry.data,
          quantity: Number(retry.data.quantity) || 0,
          batch_lot_no: payload.batch_lot_no,
        };
      } else {
        throw error;
      }
    } else {
      created = {
        ...data,
        quantity: Number(data.quantity) || 0,
        batch_lot_no: data.batch_lot_no ?? payload.batch_lot_no ?? null,
      };
    }
  }

  const vehicleNote = payload.vehicle_no ? ` · Vehicle: ${payload.vehicle_no}` : "";

  // Step B: Record FIFO inward layer at to_location (inheriting original vendor GRN/Lot & unit rate)
  try {
    await recordInwardStockLayer({
      material_id: mat.id,
      material_name: mat.material_name,
      location_name: payload.to_location,
      layer_type: "STOCK_TRANSFER_IN",
      receipt_date: payload.transfer_date,
      received_qty: qty,
      remaining_qty: qty,
      uom: mat.uom,
      unit_rate: consumedRate,
      reference_no: created.transfer_no,
      reference_id: created.id,
      source_location: payload.from_location,
      original_grn_no: consumedOriginalGrn || created.transfer_no,
    });
  } catch (fifoInErr) {
    console.warn("[Inventory] Transfer FIFO in notice:", fifoInErr);
  }

  // Leg 1: Deduct from source location (skip master total change since transfer is net 0 company-wide)
  await applyStockDelta({
    material: mat,
    delta: round4(-qty),
    transactionType: "TRANSFER_OUT",
    referenceType: "STOCK_TRANSFER",
    referenceId: created.id,
    referenceNo: created.transfer_no,
    locationName: payload.from_location,
    notes: `Transferred OUT to ${payload.to_location}${vehicleNote}`,
    skipMasterStockUpdate: true,
  });

  // Leg 2: Add to destination location
  await applyStockDelta({
    material: mat,
    delta: qty,
    transactionType: "TRANSFER_IN",
    referenceType: "STOCK_TRANSFER",
    referenceId: created.id,
    referenceNo: created.transfer_no,
    locationName: payload.to_location,
    notes: `Transferred IN from ${payload.from_location}${vehicleNote}`,
    skipMasterStockUpdate: true,
  });

  return created;
}

// ============================================================================
// TAB 5: STOCK ADJUSTMENT (SHORTAGE, EXCESS, DAMAGE, WASTAGE, AUDIT)
// ============================================================================

export async function fetchStockAdjustments(): Promise<InventoryStockAdjustment[]> {
  if (cachedDbMode === "local_fallback" || cachedOpsDbMode === "local_fallback") {
    return readLocalJson<InventoryStockAdjustment>(LOCAL_ADJUSTMENTS_KEY);
  }
  try {
    const { data, error } = await (supabase as any)
      .from("inventory_stock_adjustments")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) {
      if (isMissingTableError(error)) {
        cachedOpsDbMode = "local_fallback";
        return readLocalJson<InventoryStockAdjustment>(LOCAL_ADJUSTMENTS_KEY);
      }
      throw error;
    }
    cachedOpsDbMode = "supabase";
    return (data || []).map((r: any) => ({
      ...r,
      previous_stock: Number(r.previous_stock) || 0,
      quantity_delta: Number(r.quantity_delta) || 0,
      new_stock: Number(r.new_stock) || 0,
      unit_rate: Number(r.unit_rate) || 0,
      value_impact: Number(r.value_impact) || 0,
    }));
  } catch {
    cachedOpsDbMode = "local_fallback";
    return readLocalJson<InventoryStockAdjustment>(LOCAL_ADJUSTMENTS_KEY);
  }
}

export async function createStockAdjustment(input: {
  adjustment_date: string;
  location_name: string;
  material_id: string;
  adjustment_type: "Shortage" | "Excess" | "Damage" | "Wastage" | "Audit Correction";
  quantity: number; // For Shortage/Damage/Wastage/Excess: delta amount; for Audit Correction: actual physical stock
  reason: string;
  approved_by?: string;
}): Promise<InventoryStockAdjustment> {
  if (!input.reason?.trim()) throw new Error("Reason is required for audit accountability.");

  const materials = await fetchInventoryMaterials();
  const mat = materials.find((m) => m.id === input.material_id);
  if (!mat) throw new Error("Raw material not found.");

  const locationStocks = await fetchLocationStocks();
  const prevLocStock = getEffectiveMaterialStockAtLocation(mat, locationStocks, input.location_name);
  const inputVal = round4(Number(input.quantity) || 0);

  let delta = 0;
  let newLocStock = prevLocStock;

  if (input.adjustment_type === "Audit Correction") {
    if (inputVal < 0) throw new Error("Physical stock count cannot be negative.");
    newLocStock = inputVal;
    delta = round4(newLocStock - prevLocStock);
  } else if (input.adjustment_type === "Excess") {
    if (inputVal <= 0) throw new Error("Excess quantity must be greater than zero.");
    delta = inputVal;
    newLocStock = round4(prevLocStock + delta);
  } else {
    // Shortage, Damage, Wastage -> Deduction
    if (inputVal <= 0) throw new Error(`${input.adjustment_type} quantity must be greater than zero.`);
    if (prevLocStock + 0.00001 < inputVal) {
      throw new Error(
        `Cannot deduct ${inputVal} ${mat.uom} (${input.adjustment_type}) — only ${prevLocStock} ${mat.uom} available at "${input.location_name}".`
      );
    }
    delta = round4(-inputVal);
    newLocStock = round4(prevLocStock + delta);
  }

  if (Math.abs(delta) < 0.00001) {
    throw new Error("Adjustment results in zero change to stock.");
  }

  // Also guard overall master stock against going negative
  if (delta < 0 && round4(mat.current_stock + delta) < -0.00001) {
    throw new Error(`Insufficient overall stock (${mat.current_stock} ${mat.uom}) for this deduction.`);
  }

  const existing = await fetchStockAdjustments();
  const adjNo = generateVoucherNo("ADJ", existing.map((a) => a.adjustment_no));
  const now = new Date().toISOString();
  const rate = Number(mat.unit_rate) || 0;
  const valueImpact = Math.round(delta * rate * 100) / 100;

  const payload = {
    adjustment_no: adjNo,
    adjustment_date: input.adjustment_date || now.slice(0, 10),
    location_name: input.location_name,
    material_id: mat.id,
    material_name: mat.material_name,
    adjustment_type: input.adjustment_type,
    previous_stock: prevLocStock,
    quantity_delta: delta,
    new_stock: newLocStock,
    uom: mat.uom,
    unit_rate: rate,
    value_impact: valueImpact,
    reason: input.reason.trim(),
    approved_by: input.approved_by?.trim() || null,
  };

  let created: InventoryStockAdjustment;
  if (cachedDbMode === "local_fallback" || cachedOpsDbMode === "local_fallback") {
    created = { ...payload, id: makeUuid(), created_at: now };
    const list = readLocalJson<InventoryStockAdjustment>(LOCAL_ADJUSTMENTS_KEY);
    list.unshift(created);
    writeLocalJson(LOCAL_ADJUSTMENTS_KEY, list);
  } else {
    const { data, error } = await (supabase as any)
      .from("inventory_stock_adjustments")
      .insert(payload)
      .select("*")
      .single();
    if (error) {
      if (isMissingTableError(error)) {
        cachedOpsDbMode = "local_fallback";
        created = { ...payload, id: makeUuid(), created_at: now };
        const list = readLocalJson<InventoryStockAdjustment>(LOCAL_ADJUSTMENTS_KEY);
        list.unshift(created);
        writeLocalJson(LOCAL_ADJUSTMENTS_KEY, list);
      } else {
        throw error;
      }
    } else {
      created = {
        ...data,
        previous_stock: Number(data.previous_stock) || 0,
        quantity_delta: Number(data.quantity_delta) || 0,
        new_stock: Number(data.new_stock) || 0,
        unit_rate: Number(data.unit_rate) || 0,
        value_impact: Number(data.value_impact) || 0,
      };
    }
  }

  await applyStockDelta({
    material: mat,
    delta,
    transactionType: delta > 0 ? "ADJUSTMENT_ADD" : "ADJUSTMENT_DEDUCT",
    referenceType: "STOCK_ADJUSTMENT",
    referenceId: created.id,
    referenceNo: created.adjustment_no,
    locationName: payload.location_name,
    notes: `${payload.adjustment_type}: ${payload.reason}${payload.approved_by ? ` · Approved: ${payload.approved_by}` : ""}`,
  });

  return created;
}

// ============================================================================
// TAB 6: STOCK RETURNS (RETURN TO VENDOR & RETURN FROM PRODUCTION)
// ============================================================================

export async function fetchStockReturns(): Promise<InventoryStockReturn[]> {
  if (cachedDbMode === "local_fallback" || cachedOpsDbMode === "local_fallback") {
    return readLocalJson<InventoryStockReturn>(LOCAL_RETURNS_KEY);
  }
  try {
    const { data, error } = await (supabase as any)
      .from("inventory_stock_returns")
      .select("*")
      .order("created_at", { ascending: false });
    if (error) {
      if (isMissingTableError(error)) {
        cachedOpsDbMode = "local_fallback";
        return readLocalJson<InventoryStockReturn>(LOCAL_RETURNS_KEY);
      }
      throw error;
    }
    cachedOpsDbMode = "supabase";
    return (data || []).map((r: any) => ({ ...r, quantity: Number(r.quantity) || 0 }));
  } catch {
    cachedOpsDbMode = "local_fallback";
    return readLocalJson<InventoryStockReturn>(LOCAL_RETURNS_KEY);
  }
}

export async function createStockReturn(input: {
  return_date: string;
  return_type: "Return to Vendor" | "Return from Production";
  location_name: string;
  material_id: string;
  quantity: number;
  vendor_name?: string;
  linked_grn_no?: string;
  linked_po_no?: string;
  project_code?: string;
  reason: string;
  status?: "Completed" | "Pending Credit Note";
  remarks?: string;
}): Promise<InventoryStockReturn> {
  if (!input.reason?.trim()) throw new Error("Return reason is required.");

  const materials = await fetchInventoryMaterials();
  const mat = materials.find((m) => m.id === input.material_id);
  if (!mat) throw new Error("Raw material not found.");

  const qty = round4(Number(input.quantity) || 0);
  if (qty <= 0) throw new Error("Return quantity must be greater than zero.");

  const isVendorReturn = input.return_type === "Return to Vendor";
  if (isVendorReturn) {
    const locationStocks = await fetchLocationStocks();
    const availLoc = getEffectiveMaterialStockAtLocation(mat, locationStocks, input.location_name);
    if (availLoc + 0.00001 < qty || round4(mat.current_stock) + 0.00001 < qty) {
      throw new Error(
        `Insufficient stock at "${input.location_name}" to return to vendor. Available: ${availLoc} ${mat.uom}, Requested: ${qty} ${mat.uom}.`
      );
    }
  }

  const existing = await fetchStockReturns();
  const returnNo = generateVoucherNo("RET", existing.map((r) => r.return_no));
  const now = new Date().toISOString();

  const payload = {
    return_no: returnNo,
    return_date: input.return_date || now.slice(0, 10),
    return_type: input.return_type,
    location_name: input.location_name,
    material_id: mat.id,
    material_name: mat.material_name,
    quantity: qty,
    uom: mat.uom,
    vendor_name: input.vendor_name?.trim() || null,
    linked_grn_no: input.linked_grn_no?.trim() || null,
    linked_po_no: input.linked_po_no?.trim() || null,
    project_code: input.project_code?.trim() || null,
    reason: input.reason.trim(),
    status: (input.status || (isVendorReturn ? "Pending Credit Note" : "Completed")) as
      | "Completed"
      | "Pending Credit Note",
    remarks: input.remarks?.trim() || null,
  };

  let created: InventoryStockReturn;
  if (cachedDbMode === "local_fallback" || cachedOpsDbMode === "local_fallback") {
    created = { ...payload, id: makeUuid(), created_at: now };
    const list = readLocalJson<InventoryStockReturn>(LOCAL_RETURNS_KEY);
    list.unshift(created);
    writeLocalJson(LOCAL_RETURNS_KEY, list);
  } else {
    const { data, error } = await (supabase as any)
      .from("inventory_stock_returns")
      .insert(payload)
      .select("*")
      .single();
    if (error) {
      if (isMissingTableError(error)) {
        cachedOpsDbMode = "local_fallback";
        created = { ...payload, id: makeUuid(), created_at: now };
        const list = readLocalJson<InventoryStockReturn>(LOCAL_RETURNS_KEY);
        list.unshift(created);
        writeLocalJson(LOCAL_RETURNS_KEY, list);
      } else {
        throw error;
      }
    } else {
      created = { ...data, quantity: Number(data.quantity) || 0 };
    }
  }

  const delta = isVendorReturn ? round4(-qty) : qty;
  const noteParts = [
    payload.return_type,
    payload.vendor_name ? `Vendor: ${payload.vendor_name}` : "",
    payload.linked_grn_no ? `GRN: ${payload.linked_grn_no}` : "",
    payload.project_code ? `Project: ${payload.project_code}` : "",
    payload.reason,
  ].filter(Boolean);

  await applyStockDelta({
    material: mat,
    delta,
    transactionType: isVendorReturn ? "RETURN_TO_VENDOR" : "RETURN_FROM_PRODUCTION",
    referenceType: "STOCK_RETURN",
    referenceId: created.id,
    referenceNo: created.return_no,
    locationName: payload.location_name,
    projectCode: payload.project_code,
    notes: noteParts.join(" · "),
  });

  return created;
}

// ============================================================================
// TAB 9: DYNAMIC STOCK FORECAST ENGINE (LIVE STOCK + MRP DEMAND + OPEN POs)
// ============================================================================

export function computeDynamicStockForecast(params: {
  materials: InventoryRawMaterial[];
  locationStocks: InventoryLocationStock[];
  selectedLocation: string;
  grnSummaryMap?: Map<string, GrnMaterialSummary>;
  uncastedElements: any[];
  openOrders: Array<{
    order_type?: string;
    status?: string;
    items?: Array<{
      item_name?: string;
      work_type_name?: string;
      specification?: string;
      description?: string;
      item_code?: string;
      uom?: string;
      quantity?: number;
      ordered_qty?: number;
      received_qty?: number;
      remaining_qty?: number;
      has_fixed_qty?: boolean;
    }>;
  }>;
}): StockForecastRow[] {
  const { materials, locationStocks, selectedLocation, grnSummaryMap, uncastedElements, openOrders } = params;

  // 1. Compute required future demand from all un-casted elements (Option B Concrete Mix + Steel)
  //    AND track chronological demand by planned_cast_date to determine Earliest Stock-Out Date!
  const requiredByMat = new Map<string, number>();
  const datedDemandByMat = new Map<string, Map<string, number>>();

  for (const el of uncastedElements || []) {
    const status = String(el.status || "");
    if (["Casted", "Demoulded", "Yard", "Dispatched", "Erected"].includes(status)) continue;

    const { lines } = computeElementRawMaterialRequirements(el, materials);
    const md = typeof el.mould_data === "string" ? safeJsonParse(el.mould_data) : (el.mould_data || {});
    const plannedDate = String(md?.planned_cast_date || el.planned_cast_date || "").slice(0, 10);

    for (const line of lines) {
      requiredByMat.set(line.material.id, round4((requiredByMat.get(line.material.id) || 0) + line.quantity));
      if (plannedDate && /^\d{4}-\d{2}-\d{2}$/.test(plannedDate)) {
        const dateMap = datedDemandByMat.get(line.material.id) || new Map<string, number>();
        dateMap.set(plannedDate, round4((dateMap.get(plannedDate) || 0) + line.quantity));
        datedDemandByMat.set(line.material.id, dateMap);
      }
    }
  }

  // 2. Compute incoming supply from Open Purchase Orders (remaining unreceived qty)
  const incomingByMat = new Map<string, number>();
  for (const ord of openOrders || []) {
    const st = String(ord.status || "").toLowerCase();
    if (st === "cancelled" || st === "closed" || st === "completed") continue;
    const oType = String(ord.order_type || "Purchase Order").toLowerCase();
    if (oType.includes("sales") || oType.includes("labour")) continue;

    for (const it of ord.items || []) {
      let rem = 0;
      if (it.remaining_qty !== undefined && it.remaining_qty !== null) {
        rem = Math.max(0, Number(it.remaining_qty) || 0);
      } else if (it.has_fixed_qty !== false) {
        const ordQty = Number(it.ordered_qty ?? it.quantity ?? 0);
        const recQty = Number(it.received_qty ?? 0);
        rem = Math.max(0, ordQty - recQty);
      }
      if (rem <= 0) continue;

      const label = extractGrnItemLabel(it);
      if (!label) continue;
      const mat = resolveInventoryMaterial(materials, label);
      if (!mat) continue;

      const remInUom = convertQuantityToMaterialUom(rem, it.uom, mat.uom);
      incomingByMat.set(mat.id, round4((incomingByMat.get(mat.id) || 0) + remInUom));
    }
  }

  // 3. Build forecast rows
  const rows: StockForecastRow[] = materials.map((m) => {
    const currentStock = getEffectiveMaterialStockAtLocation(m, locationStocks, selectedLocation, grnSummaryMap, selectedLocation);
    const requiredDemand = round4(requiredByMat.get(m.id) || 0);
    const incomingPoQty = round4(incomingByMat.get(m.id) || 0);
    const projectedBalance = round4(currentStock + incomingPoQty - requiredDemand);
    const shortage = projectedBalance < 0 ? round4(Math.abs(projectedBalance)) : 0;

    // Determine earliest stock-out date from MPS schedule
    let earliestStockOutDate: string | null = null;
    const dateMap = datedDemandByMat.get(m.id);
    if (dateMap && dateMap.size > 0) {
      let running = currentStock;
      const sortedDates = Array.from(dateMap.entries()).sort(([a], [b]) => a.localeCompare(b));
      for (const [dt, demand] of sortedDates) {
        running = round4(running - demand);
        if (running < -0.00001) {
          earliestStockOutDate = dt;
          break;
        }
      }
    }

    const status: StockForecastRow["status"] =
      projectedBalance < -0.00001
        ? "Shortage"
        : currentStock <= (Number(m.min_level) || 0)
        ? "Low Stock"
        : "Sufficient";

    return {
      materialId: m.id,
      materialName: m.material_name,
      category: m.category,
      uom: m.uom,
      currentStock,
      minLevel: Number(m.min_level) || 0,
      requiredDemand,
      incomingPoQty,
      projectedBalance,
      shortage,
      earliestStockOutDate,
      status,
    };
  });

  // Sort: Shortages first (biggest shortage on top), then Low Stock with demand, then Sufficient
  return rows.sort((a, b) => {
    const rank = (s: StockForecastRow["status"]) => (s === "Shortage" ? 0 : s === "Low Stock" ? 1 : 2);
    if (rank(a.status) !== rank(b.status)) return rank(a.status) - rank(b.status);
    if (b.shortage !== a.shortage) return b.shortage - a.shortage;
    if (b.requiredDemand !== a.requiredDemand) return b.requiredDemand - a.requiredDemand;
    return a.materialName.localeCompare(b.materialName);
  });
}
