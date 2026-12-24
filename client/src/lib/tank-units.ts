// Tank Division: tracking of every tank PIECE.
// One row per physical piece in the `tank_units` table; order_no = null means stock.
// A tank is a set of pieces: monolithic (up to 12.5 KL) = Tank Body + Cover Slab +
// Manhole Cover; post-tensioned = 2 Long Walls + 2 Short Walls + Base Slab + Cover Slab + Manhole
// Cover. A set counts as one tank only when all its pieces are there.
// All rules (allowed stage moves, allocation, history) are enforced in the
// database: see supabase/migrations/20261209160000_create_tank_units.sql and
// 20261211100000_tank_units_pieces.sql.
import { supabase } from "@/integrations/supabase/client";
import { detectSalesOrderDivision } from "@/lib/division-routing";

export type TankItem = "Tank Body" | "Long Wall" | "Short Wall" | "Base Slab" | "Cover Slab" | "Manhole Cover";

export const MONOLITHIC_PIECES: TankItem[] = ["Tank Body", "Cover Slab", "Manhole Cover"];
/** Post-tensioned set: opposite walls are identical, so 2 Long Walls (PW-02 / PW-04) and 2 Short Walls (PW-01 / PW-03). */
export const PT_PIECES: TankItem[] = ["Long Wall", "Short Wall", "Base Slab", "Cover Slab", "Manhole Cover"];
/** Every piece type, in display order. */
export const ALL_TANK_PIECES: TankItem[] = ["Tank Body", ...PT_PIECES];

/** Monolithic tanks are the sizes up to 12,500 L (6 / 10.5 / 12.5 KL). Same rule as the database. */
export const isMonolithicLitres = (litres: number) => (Number(litres) || 0) <= 12500;

/** Pieces that make one complete tank of this size. */
export const tankSetPieces = (litres: number): TankItem[] =>
  isMonolithicLitres(litres) ? MONOLITHIC_PIECES : PT_PIECES;

export const tankConstruction = (litres: number) =>
  isMonolithicLitres(litres) ? "Monolithic" : "Post-tensioned";

/** How many of a piece one tank needs (walls: 2 each on post-tensioned tanks). Same rule as the database. */
export function piecesPerSet(item: TankItem, litres: number): number {
  if (!tankSetPieces(litres).includes(item)) return 0;
  return item === "Long Wall" || item === "Short Wall" ? 2 : 1;
}

/** Pieces in one complete tank: 3 monolithic, 7 post-tensioned. */
export const piecesPerTank = (litres: number) =>
  tankSetPieces(litres).reduce((s, p) => s + piecesPerSet(p, litres), 0);

/** Labels for piece tables, with the wall marks they cover. */
export const PIECE_SHORT: Record<TankItem, string> = {
  "Tank Body": "Tank Body",
  "Long Wall": "Long Wall (PW-02 / PW-04)",
  "Short Wall": "Short Wall (PW-01 / PW-03)",
  "Base Slab": "Base Slab",
  "Cover Slab": "Cover Slab",
  "Manhole Cover": "Manhole Cover",
};

/**
 * Complete sets from per-piece counts: the fewest sets any piece can cover
 * (5 Long Walls = 2 sets; with 3 Cover Slabs that is still 2).
 */
export function completeSets(litres: number, countOf: (item: TankItem) => number): number {
  return Math.max(
    0,
    Math.min(...tankSetPieces(litres).map((p) => Math.floor(countOf(p) / piecesPerSet(p, litres))))
  );
}

export type TankStage = "Planned" | "Cast" | "Ready" | "Reserved" | "Dispatched" | "Delivered";

/**
 * A casted piece is ready: there is no curing step. In the database a casted piece is
 * stage "Ready" ("Reserved" when free stock was given to an order; "Cast" only in old
 * data); all three are shown as "Casted".
 */
export const TANK_STAGES: TankStage[] = ["Planned", "Ready", "Dispatched", "Delivered"];

/** Stage groups shown in the app. */
export const TANK_STAGE_GROUPS = ["Planned", "Casted", "Dispatched", "Delivered"] as const;
export type TankStageGroup = (typeof TANK_STAGE_GROUPS)[number];

export const isCastedStage = (stage: TankStage) => stage === "Ready" || stage === "Reserved" || stage === "Cast";

export function tankStageGroup(stage: TankStage): TankStageGroup {
  return isCastedStage(stage) ? "Casted" : (stage as TankStageGroup);
}

/** Name shown for each stage. */
export const TANK_STAGE_LABEL: Record<TankStage, string> = {
  Planned: "Planned",
  Cast: "Casted",
  Ready: "Casted",
  Reserved: "Casted",
  Dispatched: "Dispatched",
  Delivered: "Delivered",
};

/** What each stage means, for tooltips and help text. */
export const TANK_STAGE_HELP: Record<TankStage, string> = {
  Planned: "Unit exists for an order or the stock plan; not cast yet",
  Cast: "Casted; ready to dispatch",
  Ready: "Casted; ready to dispatch",
  Reserved: "Casted stock piece given to an order; ready to dispatch",
  Dispatched: "Loaded on a delivery challan",
  Delivered: "Received by the customer",
};

/** Next stage for the usual forward move (used by "move to next stage" buttons). */
export const NEXT_TANK_STAGE: Partial<Record<TankStage, TankStage>> = {
  Planned: "Ready",
  Cast: "Ready",
  Ready: "Dispatched",
  Reserved: "Dispatched",
  Dispatched: "Delivered",
};

export interface TankUnit {
  id: string;
  serial_no: string;
  item: TankItem;
  size_label: string;
  capacity_litres: number;
  stage: TankStage;
  order_no: string | null;
  customer_name: string | null;
  cast_date: string | null;
  ready_date: string | null;
  yard_location: string | null;
  dc_no: string | null;
  dispatched_at: string | null;
  delivered_at: string | null;
  remarks: string | null;
  /** Tank number within the order (T01 = 1); null for stock and loose pieces. */
  tank_no: number | null;
  /** LW1 / LW2, MH1 / MH2 … (1 for single pieces). */
  piece_no: number | null;
  /** The ID before the last rename, e.g. the STK number of a piece given from stock. */
  previous_serial: string | null;
  /** project_elements.id of the production element for this piece. */
  element_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface TankStageLogRow {
  id: string;
  unit_id: string;
  from_stage: TankStage | null;
  to_stage: TankStage;
  order_no: string | null;
  note: string | null;
  changed_by: string | null;
  changed_at: string;
}

export interface TankStockSummaryRow {
  size_label: string;
  item: TankItem;
  capacity_litres: number;
  planned: number;
  in_production: number;
  ready_free: number;
  ready_for_orders: number;
  reserved: number;
  cast_free: number;
  stock_in_pipeline: number;
  dispatched: number;
  delivered: number;
}

/** Minimum / target stock of one size, in complete sets. */
export interface TankStockPlanRow {
  size_label: string;
  item: "Set";
  capacity_litres: number;
  min_qty: number;
  target_qty: number;
}

/** One size on an order: complete tanks (sets) plus loose pieces ordered on their own. */
export interface TankOrderDemand {
  size_label: string;
  capacity_litres: number;
  sets: number;
  /** Manhole covers per tank (1 normally, 2-3 on customised tanks). */
  manholes: number;
  extra: Partial<Record<TankItem, number>>;
}

/** Pieces of one item a demand line needs: per set (2 for walls) + loose ones. */
export function demandPieceQty(d: TankOrderDemand | undefined, item: TankItem): number {
  if (!d) return 0;
  const perTank = item === "Manhole Cover" ? Math.max(1, d.manholes || 1) : piecesPerSet(item, d.capacity_litres);
  return d.sets * perTank + (d.extra[item] || 0);
}

/** Total pieces in a demand line. */
export const demandPieceTotal = (d: TankOrderDemand) =>
  ALL_TANK_PIECES.reduce((s, item) => s + demandPieceQty(d, item), 0);

/** "25.0 KL" for 25000 litres, matching the size labels used on the Tank Division page. */
export function tankSizeLabel(litres: number): string {
  return `${(litres / 1000).toFixed(1)} KL`;
}

const db = () => supabase as any;

function fail(error: any, fallback: string): never {
  throw new Error(error?.message || fallback);
}

/** Supabase returns at most 1000 rows per request, so read in pages. */
async function fetchAllRows<T>(build: () => any): Promise<T[]> {
  const all: T[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await build().range(from, from + 999);
    if (error) fail(error, "Failed to read tank units");
    all.push(...((data || []) as T[]));
    if (!data || data.length < 1000) return all;
  }
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

export async function fetchTankUnits(filter: {
  orderNo?: string;
  stockOnly?: boolean;
  sizeLabel?: string;
  item?: TankItem;
  stages?: TankStage[];
} = {}): Promise<TankUnit[]> {
  return fetchAllRows<TankUnit>(() => {
    let q = db().from("tank_units").select("*").order("serial_no");
    if (filter.orderNo) q = q.eq("order_no", filter.orderNo);
    if (filter.stockOnly) q = q.is("order_no", null);
    if (filter.sizeLabel) q = q.eq("size_label", filter.sizeLabel);
    if (filter.item) q = q.eq("item", filter.item);
    if (filter.stages?.length) q = q.in("stage", filter.stages);
    return q;
  });
}

export async function fetchTankStockSummary(): Promise<TankStockSummaryRow[]> {
  const { data, error } = await db().from("tank_stock_summary").select("*");
  if (error) fail(error, "Failed to read tank stock");
  return ((data || []) as TankStockSummaryRow[]).sort(
    (a, b) =>
      a.capacity_litres - b.capacity_litres ||
      ALL_TANK_PIECES.indexOf(a.item) - ALL_TANK_PIECES.indexOf(b.item)
  );
}

export async function fetchTankStockPlan(): Promise<TankStockPlanRow[]> {
  const { data, error } = await db().from("tank_stock_plan").select("*").eq("item", "Set").order("capacity_litres");
  if (error) fail(error, "Failed to read the stock plan");
  return (data || []) as TankStockPlanRow[];
}

export async function fetchTankUnitHistory(unitId: string): Promise<TankStageLogRow[]> {
  const { data, error } = await db()
    .from("tank_unit_stage_log")
    .select("*")
    .eq("unit_id", unitId)
    .order("changed_at");
  if (error) fail(error, "Failed to read unit history");
  return (data || []) as TankStageLogRow[];
}

// ---------------------------------------------------------------------------
// Writes (each is one database function call, checked there)
// ---------------------------------------------------------------------------

/** Min / target stock for one size, in complete sets. */
export async function saveTankStockPlan(row: TankStockPlanRow): Promise<void> {
  if (row.target_qty < row.min_qty) throw new Error("Target stock cannot be less than the minimum.");
  const { error } = await db()
    .from("tank_stock_plan")
    .upsert({ ...row, updated_at: new Date().toISOString() }, { onConflict: "size_label,item" });
  if (error) fail(error, "Failed to save the stock plan");
}

/** Create Planned stock pieces: N complete sets of one size, plus optional loose pieces. */
export async function castForStock(args: {
  sizeLabel: string;
  litres: number;
  sets: number;
  extra?: Partial<Record<TankItem, number>>;
  remarks?: string;
}): Promise<{ pieces_created: number }> {
  const { data, error } = await db().rpc("cast_for_stock", {
    p_size_label: args.sizeLabel,
    p_litres: args.litres,
    p_sets: args.sets,
    p_pieces: args.extra ?? {},
    p_remarks: args.remarks ?? null,
  });
  if (error) fail(error, "Failed to create stock pieces");
  return data;
}

/**
 * Make an order's units match its demand. Missing units are created as
 * Planned; extra Planned units are removed and extra cast units go back to
 * stock (dispatched / delivered units are never taken back). Pass an empty
 * demand for a cancelled or deleted order. Safe to call again.
 */
export async function ensureOrderUnits(
  orderNo: string,
  customer: string | null,
  demand: TankOrderDemand[]
): Promise<{ created: number; released_to_stock: number; removed?: number }> {
  const { data, error } = await db().rpc("ensure_order_units", {
    p_order_no: orderNo,
    p_customer: customer,
    p_demand: demand.map((d) => ({
      size_label: d.size_label,
      capacity_litres: d.capacity_litres,
      tanks: d.sets,
      manholes: Math.max(1, d.manholes || 1),
      extra: d.extra,
    })),
  });
  if (error) fail(error, "Failed to update the order's tank units");
  return data;
}

/** Move units to a stage. Use allocateTankStock for Reserved. */
export async function moveTankStage(
  unitIds: string[],
  stage: Exclude<TankStage, "Reserved">,
  opts: { note?: string; dcNo?: string; yardLocation?: string } = {}
): Promise<number> {
  if (!unitIds.length) return 0;
  const { data, error } = await db().rpc("move_tank_stage", {
    p_unit_ids: unitIds,
    p_stage: stage,
    p_note: opts.note ?? null,
    p_dc_no: opts.dcNo ?? null,
    p_yard_location: opts.yardLocation ?? null,
  });
  if (error) fail(error, "Failed to update the stage");
  return data as number;
}

/**
 * Give the oldest Ready stock pieces of a size to an order. The stock replaces
 * the order's own Planned pieces. Fails if not enough is Ready, or if the order
 * does not have that many pieces still to cast.
 */
export async function allocateTankStock(args: {
  orderNo: string;
  customer?: string | null;
  sizeLabel: string;
  pieces: Partial<Record<TankItem, number>>;
}): Promise<Partial<Record<TankItem, string[]>>> {
  const { data, error } = await db().rpc("allocate_tank_stock", {
    p_order_no: args.orderNo,
    p_customer: args.customer ?? null,
    p_size_label: args.sizeLabel,
    p_pieces: args.pieces,
  });
  if (error) fail(error, "Failed to allocate stock");
  return data || {};
}

/** Add tanks (all their pieces, Planned) to an order for one size; returns the new tank numbers. */
export async function addOrderTanks(args: {
  orderNo: string;
  customer?: string | null;
  sizeLabel: string;
  litres: number;
  count: number;
  manholes?: number;
}): Promise<number[]> {
  const { data, error } = await db().rpc("add_order_tanks", {
    p_order_no: args.orderNo,
    p_customer: args.customer ?? null,
    p_size_label: args.sizeLabel,
    p_litres: args.litres,
    p_count: args.count,
    p_manholes: Math.max(1, args.manholes || 1),
  });
  if (error) fail(error, "Failed to add tanks to the order");
  return (data || []) as number[];
}

/** Create free stock pieces {"Long Wall": 2, …}; returns the new pieces with their STK IDs. */
export async function createStockPieces(args: {
  sizeLabel: string;
  litres: number;
  pieces: Partial<Record<TankItem, number>>;
  remarks?: string;
}): Promise<{ id: string; serial_no: string; item: TankItem }[]> {
  const { data, error } = await db().rpc("create_stock_pieces", {
    p_size_label: args.sizeLabel,
    p_litres: args.litres,
    p_pieces: args.pieces,
    p_remarks: args.remarks ?? null,
  });
  if (error) fail(error, "Failed to create stock pieces");
  return (data || []) as { id: string; serial_no: string; item: TankItem }[];
}

/**
 * Give chosen free stock pieces (Planned, Cast or Ready) to a sales order: each
 * takes the ID of one of the order's pieces still to make; its labour and cost
 * history follows. Returns the renames.
 */
export async function assignStockUnits(args: {
  orderNo: string;
  customer?: string | null;
  unitIds: string[];
}): Promise<{ from: string; to: string }[]> {
  const { data, error } = await db().rpc("assign_stock_units", {
    p_order_no: args.orderNo,
    p_customer: args.customer ?? null,
    p_unit_ids: args.unitIds,
  });
  if (error) fail(error, "Failed to assign stock to the order");
  return (data || []) as { from: string; to: string }[];
}

/** Record which production element (project_elements.id) makes each piece. */
export async function linkTankElements(links: { unit_id: string; element_id: string }[]): Promise<number> {
  if (!links.length) return 0;
  const { data, error } = await db().rpc("link_tank_elements", { p_links: links });
  if (error) fail(error, "Failed to link pieces to production elements");
  return data as number;
}

/** "T01" for tank 1; "Loose" for pieces ordered on their own. */
export const tankNoLabel = (n: number | null | undefined) => (n ? `T${String(n).padStart(2, "0")}` : "Loose");

/** Short slot label of a piece inside its tank: LW1, SW2, BS, CS, TB, MH1. */
export function pieceSlotLabel(item: TankItem, pieceNo: number | null | undefined): string {
  const code: Record<TankItem, string> = {
    "Tank Body": "TB",
    "Long Wall": "LW",
    "Short Wall": "SW",
    "Base Slab": "BS",
    "Cover Slab": "CS",
    "Manhole Cover": "MH",
  };
  const numbered = item === "Long Wall" || item === "Short Wall" || item === "Manhole Cover";
  return code[item] + (numbered ? String(pieceNo || 1) : "");
}

/**
 * The stock piece a Configurator schedule element stands for, or null when it
 * cannot come from stock (AutoCAD custom pieces, unknown elements).
 */
export function tankItemForScheduleElement(
  el: { mark?: string; name?: string; category?: string; subType?: string },
  litres: number,
  opts: { forStock?: boolean } = {}
): TankItem | null {
  const forStock = opts.forStock ?? true;
  const mark = String(el.mark || "").toUpperCase();
  const name = String(el.name || "").toUpperCase();
  const cat = String(el.category || "").toUpperCase();
  if (forStock && (cat === "CUSTOM" || mark.includes("CUSTOM") || String(el.subType || "").toUpperCase().includes("CUSTOM"))) return null;
  if (/TK-PART/.test(mark)) return null; // partition walls are not stock pieces
  const mono = isMonolithicLitres(litres);
  if (/TK-MH|MHCOVER|SS-?01/.test(mark) || cat.includes("MANHOLE") || name.includes("MANHOLE COVER")) return "Manhole Cover";
  if (/TK-ROOF|SS-?02|COVER/.test(mark) || cat.includes("COVER")) return "Cover Slab";
  const pw = mark.match(/PW-?0?([1-4])/);
  if (pw) return mono ? null : pw[1] === "1" || pw[1] === "3" ? "Short Wall" : "Long Wall";
  if (/TK-BODY/.test(mark)) return mono ? "Tank Body" : null;
  if (/TK-BASE/.test(mark)) return mono ? null : "Base Slab";
  return null;
}

/** Undo an allocation: Reserved units go back to Ready stock. */
export async function unallocateTankUnits(unitIds: string[]): Promise<number> {
  if (!unitIds.length) return 0;
  const { data, error } = await db().rpc("unallocate_tank_units", { p_unit_ids: unitIds });
  if (error) fail(error, "Failed to return units to stock");
  return data as number;
}

// ---------------------------------------------------------------------------
// Counting helpers for the pipeline strip and order rows
// ---------------------------------------------------------------------------

export interface TankStageCounts {
  planned: number;
  inProduction: number; // always 0: casted pieces are ready (kept for callers)
  ready: number; // casted: Ready + Reserved (+ old Cast)
  dispatched: number;
  delivered: number;
  total: number;
}

export function countByStage(units: Pick<TankUnit, "stage">[]): TankStageCounts {
  const c: TankStageCounts = { planned: 0, inProduction: 0, ready: 0, dispatched: 0, delivered: 0, total: 0 };
  for (const u of units) {
    switch (u.stage) {
      case "Planned": c.planned++; break;
      case "Cast":
      case "Ready":
      case "Reserved": c.ready++; break;
      case "Dispatched": c.dispatched++; break;
      case "Delivered": c.delivered++; break;
    }
    c.total++;
  }
  return c;
}


// ---------------------------------------------------------------------------
// Sales orders and quotations (read only)
// ---------------------------------------------------------------------------

/** Litres from a product name / description: "25 KL", "10.5KL", "25,000 Litres". */
export function parseTankLitres(text: string): number {
  const t = String(text || "");
  const kl = t.match(/(\d+(?:\.\d+)?)\s*(?:KL|KLD)\b/i);
  if (kl) return Math.round(parseFloat(kl[1]) * 1000);
  const l = t.match(/(\d[\d,]*)\s*(?:Ltrs?|Litres?|Liters?|L)\b/i);
  if (l) return parseInt(l[1].replace(/,/g, ""), 10);
  return 0;
}

/**
 * Number of pieces on a line. Tank lines priced per litre store qty in litres
 * (2 x 25 KL = qty 50,000, uom "Litres"), so qty is divided by the capacity.
 */
function tankPieceCount(rawQty: unknown, uom: unknown, litres: number): number {
  const qty = Number(rawQty) || 0;
  const perLitre = /^(lit|ltr|l$)/i.test(String(uom || "").trim());
  if (litres > 0 && qty >= litres && (perLitre || qty % litres === 0)) {
    return Math.max(1, Math.round(qty / litres));
  }
  return Math.max(1, Math.round(qty || 1));
}

/** "set" = a whole tank; "base" = Tank Body (monolithic) or Base Slab (post-tensioned). */
type PieceKind = TankItem | "set" | "base" | null;

/** What one sales order line is, for the Tank Division. */
function tankPieceKind(code: string, name: string, isTankContext: boolean): PieceKind {
  const c = String(code || "").toUpperCase();
  if (c === "COVER" || c === "SS-02" || c.endsWith("-COVER") || c.endsWith("-SS-02")) return "Cover Slab";
  if (c === "SS-01" || c.endsWith("-SS-01") || c.includes("MANHOLE")) return "Manhole Cover";
  if (c === "BASE" || c.endsWith("-BASE")) return "base";
  const pw = c.match(/(?:^|-)PW-0?([1-4])$/);
  if (pw) return pw[1] === "1" || pw[1] === "3" ? "Short Wall" : "Long Wall";
  if (/^(.*-)?WALL.*$/.test(c)) return null; // a wall with no PW number cannot be placed

  const n = String(name || "").toLowerCase();
  const tankish = isTankContext || /\btank|\bkl\b|\d\s*kl\b|septic|sump/.test(n);
  if (!tankish) return null;
  if (/man\s*hole|manhole/.test(n)) return "Manhole Cover";
  if (/cover\s*slab|coverslab|\bcover\b|top\s*slab|roof/.test(n)) return "Cover Slab";
  const pwn = n.match(/\bpw-?0?([1-4])\b/);
  if (pwn) return pwn[1] === "1" || pwn[1] === "3" ? "Short Wall" : "Long Wall";
  if (/\blong(er)?\s*wall/.test(n)) return "Long Wall";
  if (/\bshort(er)?\s*wall/.test(n)) return "Short Wall";
  if (/\bwall/.test(n)) return null;
  if (/\bbase\b|\braft\b/.test(n)) return "base";
  return "set"; // a whole tank: every piece of the set
}

/**
 * Tanks a sales order needs, per size: complete sets, plus pieces ordered on
 * their own (e.g. a spare cover slab). Reads the order's items (or its product
 * rows when it has no items).
 */
export function tankDemandFromSalesOrder(order: { items?: any[]; elements?: any[] }): TankOrderDemand[] {
  const bySize = new Map<string, TankOrderDemand>();
  const row = (litres: number) => {
    const size_label = tankSizeLabel(litres);
    const r = bySize.get(size_label) || { size_label, capacity_litres: litres, sets: 0, manholes: 1, extra: {} };
    bySize.set(size_label, r);
    return r;
  };
  const count = (kind: PieceKind, litres: number, qty: number, manholes = 1) => {
    if (!kind || !(litres > 0) || qty <= 0) return;
    if (kind === "set") {
      const r = row(litres);
      r.sets += qty;
      r.manholes = Math.max(r.manholes, Math.min(5, Math.max(1, Math.round(manholes) || 1)));
      return;
    }
    const item: TankItem = kind === "base" ? (isMonolithicLitres(litres) ? "Tank Body" : "Base Slab") : kind;
    if (!tankSetPieces(litres).includes(item)) return; // e.g. PT walls on a monolithic size
    const r = row(litres);
    r.extra[item] = (r.extra[item] || 0) + qty;
  };

  for (const it of Array.isArray(order.items) ? order.items : []) {
    const name = `${it?.item || ""} ${it?.desc || ""}`;
    const isTankContext = it?.standardCategory === "Water Tank" || !!it?.isTankAssembly || !!it?.pieceCode;
    const kind = tankPieceKind(it?.pieceCode || "", name, isTankContext);
    if (!kind) continue;
    const litres = Number(it?.capacity) > 1 ? Math.round(Number(it.capacity)) : parseTankLitres(name);
    const manholes = Number(it?.manholesCount ?? it?.manholes ?? it?.inputs?.manholesCount ?? it?.config?.manholesCount) || 1;
    count(kind, litres, tankPieceCount(it?.qty, it?.uom, litres), manholes);
  }

  if (bySize.size === 0) {
    for (const el of Array.isArray(order.elements) ? order.elements : []) {
      const type = String(el?.product_type || "");
      const name = `${el?.product_name || ""} ${el?.dimensions || ""}`;
      const isTankContext = /tank|cover slab/i.test(type);
      let kind = tankPieceKind(String(el?.product_id || ""), name, isTankContext);
      if (/cover slab/i.test(type) && kind) kind = "Cover Slab";
      if (!kind) continue;
      const litres = parseTankLitres(name);
      count(kind, litres, tankPieceCount(el?.capacity_qty, el?.uom, litres));
    }
  }

  return [...bySize.values()].sort((a, b) => a.capacity_litres - b.capacity_litres);
}

export interface TankSalesOrder {
  id: string;
  orderNo: string;
  customer: string;
  orderDate: string | null;
  deliveryDate: string | null;
  status: string;
  /** Order type of the tank lines: Inclusive, Exclusive, Supply Only, Supply & Erection… */
  scope: string;
  demand: TankOrderDemand[];
}

function parseJson(raw: unknown): any {
  if (typeof raw !== "string" || !raw.trim().startsWith("{")) return {};
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

/** Tank sales orders (orders whose products are tanks, or linked to PR-TANKS). */
export async function fetchTankSalesOrders(): Promise<TankSalesOrder[]> {
  const { data: proj } = await db()
    .from("project_master")
    .select("id")
    .eq("project_code", "PR-TANKS")
    .maybeSingle();

  const rows = await fetchAllRows<any>(() =>
    db()
      .from("work_orders")
      .select("*, client:contractor_id(company_name), lines:work_order_lines(work_type_name, description, estimated_qty)")
      .or("wo_type.eq.Sales Order,wo_type.eq.sales_order,wo_type.ilike.%sales%")
      .order("created_at", { ascending: false })
  );

  const out: TankSalesOrder[] = [];
  for (const o of rows) {
    const orderNo = String(o.wo_number || "").trim();
    if (!orderNo) continue;
    const meta = parseJson(o.remarks);
    const items = Array.isArray(meta.items) ? meta.items : [];
    const elements = Array.isArray(meta.elements) ? meta.elements : [];
    const det = detectSalesOrderDivision({ elements, items, lines: o.lines, remarks: meta.user_remarks || "" });
    const isTank = det.divisionCode === "PR-TANKS" || (!!proj?.id && o.project_id === proj.id);
    if (!isTank) continue;
    out.push({
      id: o.id,
      orderNo,
      customer: meta.client_name_override || o.client?.company_name || o.invoice_to || "Customer",
      orderDate: o.valid_from || (o.created_at ? String(o.created_at).slice(0, 10) : null),
      deliveryDate: meta.delivery_date || o.valid_to || o.valid_until || null,
      status: o.status || "Active",
      scope: [...new Set(items.map((it: any) => String(it?.order_type || "").trim()).filter(Boolean))].join(" / "),
      demand: tankDemandFromSalesOrder({ items, elements }),
    });
  }
  return out;
}

export type TankQuoteOutcome = "Pending" | "Won" | "Lost";

export interface TankQuotation {
  id: string;
  quoteNo: string;
  customer: string;
  quoteDate: string | null;
  status: string;
  outcome: TankQuoteOutcome;
  convertedRef: string | null;
  tanks: number;
  amount: number;
}

function baseQuoteNo(q: string): string {
  const t = (q || "").trim();
  const slash = t.match(/^(QUO\/[^/]+\/\d+)\/\d+$/i);
  if (slash) return slash[1];
  return t.replace(/-R\d+$/i, "").trim();
}

function quoteRevNo(q: string): number {
  const t = (q || "").trim();
  const slash = t.match(/^QUO\/[^/]+\/\d+\/(\d+)$/i);
  if (slash) return parseInt(slash[1], 10);
  const r = t.match(/-R(\d+)$/i);
  return r ? parseInt(r[1], 10) : 0;
}

/**
 * Tank quotations, latest revision of each only. Outcome: Accepted or
 * converted = Won; Rejected / Expired = Lost; Draft / Sent = Pending.
 */
export async function fetchTankQuotations(): Promise<TankQuotation[]> {
  const rows = await fetchAllRows<any>(() =>
    db()
      .from("sales_quotes")
      .select("id, quote_no, customer_name, quote_date, status, notes, conversion_type, converted_ref_no, total_amount")
      .order("quote_date", { ascending: false })
  );

  const latest = new Map<string, any>();
  for (const r of rows) {
    const base = baseQuoteNo(r.quote_no);
    const prev = latest.get(base);
    if (!prev || quoteRevNo(r.quote_no) > quoteRevNo(prev.quote_no)) latest.set(base, r);
  }

  const out: TankQuotation[] = [];
  for (const r of latest.values()) {
    const meta = parseJson(r.notes);
    if (meta.requirement_type === "Project") continue;
    const items: any[] = Array.isArray(meta.items) && meta.items.length ? meta.items : [meta];
    const tankItems = items.filter((it) => it?.product_category === "Water Tank");
    if (!tankItems.length) continue;

    const converted = !!r.conversion_type && r.conversion_type !== "Not Converted";
    const status = String(r.status || "Draft");
    const outcome: TankQuoteOutcome =
      status === "Accepted" || converted ? "Won" : status === "Rejected" || status === "Expired" ? "Lost" : "Pending";

    out.push({
      id: r.id,
      quoteNo: r.quote_no,
      customer: r.customer_name || "Customer",
      quoteDate: r.quote_date || null,
      status,
      outcome,
      convertedRef: r.converted_ref_no || null,
      tanks: tankItems.reduce((s, it) => s + Math.max(1, Math.round(Number(it?.qty) || 1)), 0),
      amount: Number(r.total_amount || 0),
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Order progress (units of one order compared with its demand)
// ---------------------------------------------------------------------------

export type TankOrderProgress =
  | "No tank items"
  | "Units to update"
  | "Not started"
  | "In production"
  | "Ready to dispatch"
  | "Part dispatched"
  | "Dispatched"
  | "Delivered"
  | "Cancelled";

export function tankOrderProgress(
  demand: TankOrderDemand[],
  units: Pick<TankUnit, "stage" | "size_label" | "item">[],
  orderStatus?: string
): TankOrderProgress {
  const wanted = demand.reduce((s, d) => s + demandPieceTotal(d), 0);
  if (orderStatus === "Cancelled") return "Cancelled";
  if (wanted === 0 && units.length === 0) return "No tank items";

  // Pieces must match the order: fewer than ordered, or extra pieces that could
  // still be released (not dispatched / delivered), means they need updating.
  const keys = new Set([...demand.map((d) => d.size_label), ...units.map((u) => u.size_label)]);
  for (const size of keys) {
    const d = demand.find((x) => x.size_label === size);
    for (const item of ALL_TANK_PIECES) {
      const want = demandPieceQty(d, item);
      const list = units.filter((u) => u.size_label === size && u.item === item);
      const releasable = list.filter((u) => u.stage !== "Dispatched" && u.stage !== "Delivered").length;
      if (list.length < want || (list.length > want && releasable > 0)) return "Units to update";
    }
  }

  const c = countByStage(units);
  if (c.total === 0) return "Units to update";
  if (c.delivered === c.total) return "Delivered";
  if (c.dispatched + c.delivered === c.total) return "Dispatched";
  if (c.dispatched + c.delivered > 0) return "Part dispatched";
  if (c.ready === c.total) return "Ready to dispatch";
  if (c.inProduction + c.ready > 0) return "In production";
  return "Not started";
}
