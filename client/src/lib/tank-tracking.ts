// Read-only tank order tracking. Nothing in this file writes to the database.
import { supabase } from "@/integrations/supabase/client";
import { parseOrderRemarksMeta, detectSalesOrderDivision } from "@/lib/division-routing";
import { buildTankAssemblyPieces } from "@/lib/product-library";
import { extractTankComponentType } from "@/lib/tanks-management";

export interface TankGridRow {
  key: string;
  orderNo: string;
  customer: string;
  capacity: string;
  item: string; // "Full tank" or a single piece name
  ordered: number;
  toStart: number;
  inProduction: number;
  ready: number;
  delivered: number;
  orderDate: string | null;
  dueDate: string | null;
  daysLeft: number | null;
  freeStock: number;
  alert: string;
  level: "red" | "amber" | "green" | "grey";
}

type Counts = Record<string, number>;
type Stage = "planned" | "wip" | "ready" | "delivered" | "ignore";

export function stageOf(status: unknown): Stage {
  const s = String(status || "").trim().toLowerCase();
  if (!s || s === "planned") return "planned";
  if (["casted", "demoulded", "yard"].includes(s)) return "ready";
  if (["dispatched", "delivered"].includes(s)) return "delivered";
  if (/cancel|reject|scrap/.test(s)) return "ignore";
  return "wip";
}

/** Returns null when the text has no readable capacity (never guesses 6 KL). */
export function readCapacity(...texts: unknown[]): string | null {
  for (const t of texts) {
    const s = String(t || "");
    const kl = s.match(/(\d+(?:\.\d+)?)\s*KLD?/i);
    if (kl) return `${Number(kl[1]).toFixed(1)} KL`;
    const ltr = s.match(/(\d+(?:\.\d+)?)\s*(?:L|Litres?|Ltrs?)\b/i);
    if (ltr && Number(ltr[1]) >= 1000) return `${(Number(ltr[1]) / 1000).toFixed(1)} KL`;
  }
  return null;
}

function pieceKey(el: any): string {
  const wall = `${el.mark || ""} ${el.name || ""} ${el.type || ""}`.toUpperCase().match(/PW-?0\d/);
  if (wall) return wall[0].replace("PW0", "PW-0");
  return extractTankComponentType(el);
}

/** Pieces needed to make one full tank of this capacity. */
function assemblyFor(capacity: string): Counts {
  const need: Counts = {};
  for (const pc of buildTankAssemblyPieces(Math.round(parseFloat(capacity) * 1000), 0)) {
    const k = pieceKey({ mark: pc.pieceCode, name: pc.name, type: pc.type });
    need[k] = (need[k] || 0) + 1;
  }
  return need;
}

function singlePieceKey(name: string): string | null {
  const n = name.toUpperCase();
  const wall = n.match(/PW-?0\d/);
  if (wall) return wall[0].replace("PW0", "PW-0");
  if (/SHORT WALL|LONG WALL/.test(n)) return "Wall";
  if (/MANHOLE/.test(n)) return "Manhole Cover";
  if (/COVER ?SLAB|ROOF SLAB|SS-02/.test(n)) return "Cover Slab";
  if (/TANK BASE|BASE SLAB|RAFT BASE/.test(n)) return "Base";
  return null;
}

/** Number of whole units that can be formed from the available pieces. */
function completeUnits(have: Counts, need: Counts): number {
  const keys = Object.keys(need);
  if (!keys.length) return 0;
  return Math.min(...keys.map((k) => Math.floor((have[k] || 0) / need[k])));
}

/** Number of units on which at least one piece has been started. */
function startedUnits(have: Counts, need: Counts): number {
  return Math.max(0, ...Object.keys(need).map((k) => Math.ceil((have[k] || 0) / need[k])));
}

function countPieces(elements: any[], stages: Stage[]): Counts {
  const out: Counts = {};
  for (const el of elements) {
    if (!stages.includes(stageOf(el.status))) continue;
    const k = pieceKey(el);
    out[k] = (out[k] || 0) + 1;
    // A line ordered as just "Wall" accepts any wall piece.
    if (k.startsWith("PW-")) out["Wall"] = (out["Wall"] || 0) + 1;
  }
  return out;
}

const normWo = (v: unknown) => String(v || "").trim().toUpperCase().replace(/^SO-/, "");
const isStock = (v: unknown) => ["", "STOCK", "FREE_STOCK"].includes(normWo(v));
const elementCapacity = (el: any) =>
  readCapacity(el.mould_data?.capacity, el.mould_data?.info?.capacity, el.type, el.sub_type, el.mark);

function daysUntil(due: string, today: Date): number {
  const [y, m, d] = due.slice(0, 10).split("-").map(Number);
  const now = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((Date.UTC(y, m - 1, d) - now) / 86400000);
}

function alertFor(r: Omit<TankGridRow, "alert" | "level">): Pick<TankGridRow, "alert" | "level"> {
  if (r.delivered >= r.ordered) return { alert: "Completed", level: "green" };
  const d = r.daysLeft;
  if (d === null) return { alert: "No delivery date", level: "amber" };
  if (d < 0) return { alert: `${-d} day(s) late`, level: "red" };
  const allReady = r.ready >= r.ordered - r.delivered;
  const when = d === 0 ? "Due today" : `${d} day(s) left`;
  if (allReady && d <= 14) return { alert: `${when}: arrange dispatch`, level: "amber" };
  if (d <= 3) return { alert: `${when}: urgent`, level: "red" };
  if (d <= 14) return { alert: when, level: "amber" };
  return { alert: "On track", level: "grey" };
}

/** `orders` must already be limited to tank sales orders. */
export function buildTankGrid(orders: any[], elements: any[], today = new Date()): TankGridRow[] {
  // Ready, complete, unassigned tanks per capacity
  const freeByCap: Record<string, number> = {};
  const stock = elements.filter((e) => isStock(e.wo));
  for (const cap of new Set(stock.map(elementCapacity))) {
    if (!cap) continue;
    const have = countPieces(stock.filter((e) => elementCapacity(e) === cap), ["ready"]);
    freeByCap[cap] = completeUnits(have, assemblyFor(cap));
  }

  const rows: TankGridRow[] = [];
  for (const order of orders) {
    if (/cancel|reject|void/i.test(String(order.status || ""))) continue;
    const orderNo = String(order.wo_number || "").trim();
    if (!orderNo) continue;
    const meta: any = parseOrderRemarksMeta(order.remarks) || {};
    const items: any[] = meta.elements?.length ? meta.elements : order.lines || [];
    const due: string | null =
      meta.delivery_date || meta.expected_delivery_date || order.valid_to || null;

    // Group each order as a single "Full tank" row per capacity (never split Base and Cover Slab)
    const fallbackCap = readCapacity(
      ...(order.lines || []).map((l: any) => `${l.work_type_name || ""} ${l.description || ""}`),
      meta.userRemarks,
    );
    const demand = new Map<string, { capacity: string; piece: string | null; qty: number }>();
    const perCapPieces = new Map<string, Record<string, number>>();

    for (const it of items) {
      const name = String(it.product_name || it.work_type_name || it.item || "");
      const capacity = readCapacity(name, it.capacity, it.capacity_litres ? `${it.capacity_litres} L` : "", it.description, it.dimensions) || fallbackCap || "Unknown";
      const piece = singlePieceKey(name);
      const qty = Number(it.capacity_qty || it.qty || it.estimated_qty || 1);

      if (piece) {
        const counts = perCapPieces.get(capacity) || {};
        counts[piece] = (counts[piece] || 0) + qty;
        perCapPieces.set(capacity, counts);
      } else {
        const prev = demand.get(capacity);
        demand.set(capacity, { capacity, piece: null, qty: (prev?.qty || 0) + qty });
      }
    }

    for (const [capacity, counts] of perCapPieces) {
      if (demand.has(capacity)) continue;
      // Use Base count (1 Base = 1 Full Tank), or max piece count if Base isn't explicitly named
      const tankQty = counts["Base"] || Math.max(...Object.values(counts), 1);
      demand.set(capacity, { capacity, piece: null, qty: tankQty });
    }
    if (!demand.size) demand.set("Unknown", { capacity: "Unknown", piece: null, qty: 0 });

    const orderEls = elements.filter((e) => !isStock(e.wo) && normWo(e.wo) === normWo(orderNo));

    for (const [k, d] of demand) {
      const known = d.capacity !== "Unknown";
      const need: Counts = d.piece ? { [d.piece]: 1 } : known ? assemblyFor(d.capacity) : {};
      const els = orderEls.filter((e) => elementCapacity(e) === d.capacity);
      const cap = (n: number) => Math.min(n, d.qty);

      const delivered = cap(completeUnits(countPieces(els, ["delivered"]), need));
      const done = cap(completeUnits(countPieces(els, ["ready", "delivered"]), need));
      const started = Math.max(done, cap(startedUnits(countPieces(els, ["wip", "ready", "delivered"]), need)));

      const base = {
        key: `${order.id || orderNo}|${k}`,
        orderNo,
        customer: meta.clientName || order.client?.company_name || "Customer",
        capacity: d.capacity,
        item: d.piece || "Full tank",
        ordered: d.qty,
        toStart: d.qty - started,
        inProduction: started - done,
        ready: done - delivered,
        delivered,
        orderDate: order.valid_from || order.created_at || null,
        dueDate: due,
        daysLeft: due ? daysUntil(due, today) : null,
        freeStock: d.piece ? 0 : freeByCap[d.capacity] || 0,
      };
      const mixed = [...demand.values()].some((o) => o !== d && o.capacity === d.capacity && !o.piece !== !d.piece);
      rows.push({
        ...base,
        ...(!known || !d.qty || !Object.keys(need).length || mixed
          ? { alert: "Check order lines", level: "red" as const }
          : alertFor(base)),
      });
    }
  }

  // Most urgent first; completed rows last
  const rank = (r: TankGridRow) => (r.alert === "Completed" ? 1 : 0);
  return rows.sort((a, b) => rank(a) - rank(b) || (a.daysLeft ?? 9999) - (b.daysLeft ?? 9999));
}

/** Supabase returns at most 1000 rows per request by default, so read in pages. */
async function fetchAll(query: () => any): Promise<any[]> {
  const all: any[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await query().order("id").range(from, from + 999);
    if (error) throw error;
    all.push(...(data || []));
    if (!data || data.length < 1000) return all;
  }
}

export async function fetchTankGrid(): Promise<TankGridRow[]> {
  const db = supabase as any;
  const { data: project, error } = await db
    .from("project_master").select("id").eq("project_code", "PR-TANKS").maybeSingle();
  if (error) throw error;

  const [orders, elements] = await Promise.all([
    fetchAll(() =>
      db.from("work_orders")
        .select("id, wo_number, project_id, status, valid_from, valid_to, created_at, remarks, invoice_to, client:contractor_id(company_name), lines:work_order_lines(work_type_name, description, estimated_qty)")
        .ilike("wo_type", "%sales%"),
    ),
    fetchAll(() => db.from("project_elements").select("*").eq("project_code", "PR-TANKS")),
  ]);

  const tankOrders = orders.filter((o) => {
    if (project?.id && o.project_id === project.id) return true;
    const meta: any = parseOrderRemarksMeta(o.remarks) || {};
    return detectSalesOrderDivision({
      elements: meta.elements, items: meta.items, lines: o.lines, remarks: meta.userRemarks,
    }).divisionCode === "PR-TANKS";
  });

  return buildTankGrid(tankOrders, elements);
}
