// Tank Division page. Reads only the tank_units tables (see src/lib/tank-units.ts),
// tank sales orders and tank quotations. Every tank piece is one unit; a tank is a
// set of pieces (monolithic 3, post-tensioned 7) and counts as one tank only when
// all its pieces are there.
import React, { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  AlertCircle,
  Boxes,
  CheckCircle,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Download,
  Factory,
  FileText,
  History,
  PackageCheck,
  RefreshCw,
  Truck,
  Undo2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { STANDARD_TANK_CAPACITIES } from "@/lib/tanks-management";
import { exportRowsToExcel } from "@/lib/excel";
import {
  ALL_TANK_PIECES,
  MONOLITHIC_PIECES,
  PIECE_SHORT,
  PT_PIECES,
  TANK_STAGE_GROUPS,
  TANK_STAGE_HELP,
  TANK_STAGE_LABEL,
  isCastedStage,
  tankStageGroup,
  allocateTankStock,
  castForStock,
  completeSets,
  countByStage,
  demandPieceQty,
  demandPieceTotal,
  ensureOrderUnits,
  fetchTankQuotations,
  fetchTankSalesOrders,
  fetchTankUnitHistory,
  fetchTankUnits,
  isMonolithicLitres,
  moveTankStage,
  piecesPerSet,
  piecesPerTank,
  pieceSlotLabel,
  tankNoLabel,
  tankConstruction,
  tankOrderProgress,
  tankSetPieces,
  unallocateTankUnits,
  assignStockUnits,
  type TankItem,
  type TankOrderDemand,
  type TankOrderProgress,
  type TankQuotation,
  type TankSalesOrder,
  type TankStage,
  type TankStageLogRow,
  type TankUnit,
} from "@/lib/tank-units";

type Tab = "overview" | "orders" | "stock" | "units";

const STAGE_STYLE: Record<TankStage, string> = {
  Planned: "bg-slate-500/10 text-slate-700 dark:text-slate-300 border-slate-500/30",
  Cast: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30",
  Ready: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30",
  Reserved: "bg-teal-500/10 text-teal-700 dark:text-teal-400 border-teal-500/30",
  Dispatched: "bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/30",
  Delivered: "bg-violet-500/10 text-violet-700 dark:text-violet-400 border-violet-500/30",
};

const PROGRESS_STYLE: Record<TankOrderProgress, string> = {
  "No tank items": "bg-muted text-muted-foreground border-border",
  "Units to update": "bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-500/30",
  "Not started": "bg-slate-500/10 text-slate-700 dark:text-slate-300 border-slate-500/30",
  "In production": "bg-blue-500/10 text-blue-700 dark:text-blue-400 border-blue-500/30",
  "Ready to dispatch": "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30",
  "Part dispatched": "bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/30",
  Dispatched: "bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/30",
  Delivered: "bg-violet-500/10 text-violet-700 dark:text-violet-400 border-violet-500/30",
  Cancelled: "bg-muted text-muted-foreground border-border line-through",
};

/** Forward / back moves offered for units that are all in one stage. */
const STAGE_ACTIONS: Record<TankStage, { to: Exclude<TankStage, "Reserved">; label: string; back?: boolean }[]> = {
  // A casted piece is ready: no curing step ("Ready" is shown as Casted)
  Planned: [{ to: "Ready", label: "Mark Casted" }],
  Cast: [
    { to: "Dispatched", label: "Dispatch" },
    { to: "Planned", label: "Back to Planned", back: true },
  ],
  Ready: [
    { to: "Dispatched", label: "Dispatch" },
    { to: "Planned", label: "Back to Planned", back: true },
  ],
  Reserved: [{ to: "Dispatched", label: "Dispatch" }],
  Dispatched: [
    { to: "Delivered", label: "Mark Delivered" },
    { to: "Ready", label: "Back to Casted (returned)", back: true },
  ],
  Delivered: [{ to: "Dispatched", label: "Back to Dispatched", back: true }],
};

const todayIso = () => new Date().toISOString().slice(0, 10);
const fmtDate = (d?: string | null) => (d ? new Date(d).toLocaleDateString("en-IN") : "—");

/** "12 pcs" with the per-piece split as a tooltip. */
function PiecesLine({ units }: { units: Pick<TankUnit, "item">[] }) {
  const by = new Map<TankItem, number>();
  units.forEach((u) => by.set(u.item, (by.get(u.item) || 0) + 1));
  const title = ALL_TANK_PIECES.filter((p) => by.get(p))
    .map((p) => `${p}: ${by.get(p)}`)
    .join("\n");
  return (
    <span className="font-mono" title={title || undefined}>
      <strong>{units.length}</strong> pcs
    </span>
  );
}

function demandText(demand: TankOrderDemand[]) {
  if (!demand.length) return "—";
  return demand
    .map((d) => {
      const loose = ALL_TANK_PIECES.filter((p) => (d.extra[p] || 0) > 0).map((p) => `${d.extra[p]} ${PIECE_SHORT[p]}`);
      return `${d.size_label}: ${[d.sets > 0 ? `${d.sets} tank${d.sets > 1 ? "s" : ""}` : "", ...loose].filter(Boolean).join(" + ")}`;
    })
    .join(", ");
}

/**
 * Stock of one size, from what is physically in the yard: pieces Ready (free, or
 * already booked for an order but not dispatched). Dispatching a piece takes it
 * out, so the stock goes down at once.
 */
interface SizeStock {
  size: string;
  litres: number;
  pieces: TankItem[];
  /** Ready pieces in the yard (free stock + booked for orders), per piece. */
  readyYard: Record<string, number>;
  /** Complete tanks in the yard: every piece of the set Ready. */
  setsReady: number;
  /** Unassigned complete tanks ready for immediate allocation. */
  setsFree: number;
  /** Of those, booked for orders (not free stock). */
  setsBooked: number;
}

function deliveryRisk(deliveryDate: string | null, progress: TankOrderProgress) {
  if (!deliveryDate || ["Dispatched", "Delivered", "Cancelled", "No tank items"].includes(progress)) return null;
  const due = new Date(deliveryDate);
  const today = new Date(todayIso());
  const days = Math.round((due.getTime() - today.getTime()) / 86400000);
  if (days < 0) return { label: `Overdue ${-days}d`, cls: "bg-rose-600 text-white" };
  if (days <= 3) return { label: `Due in ${days}d`, cls: "bg-amber-500 text-white" };
  return { label: `${days}d left`, cls: "bg-transparent text-emerald-600 border-0 px-0" };
}

function StageBadge({ stage }: { stage: TankStage }) {
  return (
    <Badge variant="outline" className={`text-[10px] ${STAGE_STYLE[stage]}`} title={TANK_STAGE_HELP[stage]}>
      {TANK_STAGE_LABEL[stage]}
    </Badge>
  );
}

// ---------------------------------------------------------------------------

export function TanksDivisionHub() {
  const qc = useQueryClient();
  const [tab, setTab] = useState<Tab>("overview");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  // Orders tab
  const [orderSearch, setOrderSearch] = useState("");
  const [orderProgressFilter, setOrderProgressFilter] = useState<string>("open");
  const [expandedOrder, setExpandedOrder] = useState<string | null>(null);
  const [orderView, setOrderView] = useState<"board" | "details">("board");
  const [busy, setBusy] = useState(false);
  const [allocFor, setAllocFor] = useState<{
    order: TankSalesOrder;
    size: string;
    pieces: TankItem[];
    max: Partial<Record<TankItem, number>>;
  } | null>(null);
  const [allocQty, setAllocQty] = useState<Partial<Record<TankItem, number>>>({});

  // Stock tab
  const [castOpen, setCastOpen] = useState(false);
  const [castSize, setCastSize] = useState(STANDARD_TANK_CAPACITIES[0].label);
  const [castSets, setCastSets] = useState("0");
  const [castExtra, setCastExtra] = useState<Partial<Record<TankItem, string>>>({});
  const [castRemarks, setCastRemarks] = useState("");

  // Units tab
  const [unitStage, setUnitStage] = useState<string>("active");
  const [unitItem, setUnitItem] = useState<string>("all");
  const [unitSize, setUnitSize] = useState<string>("all");
  const [unitOwner, setUnitOwner] = useState<string>("all");
  const [unitSearch, setUnitSearch] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [moveTo, setMoveTo] = useState<Exclude<TankStage, "Reserved"> | null>(null);
  const [moveNote, setMoveNote] = useState("");
  const [moveDc, setMoveDc] = useState("");
  const [moveYard, setMoveYard] = useState("");
  const [historyUnit, setHistoryUnit] = useState<TankUnit | null>(null);

  // ----- Data --------------------------------------------------------------
  const unitsQ = useQuery({ queryKey: ["tank-units"], queryFn: () => fetchTankUnits(), refetchOnMount: "always" });
  const ordersQ = useQuery({ queryKey: ["tank-sales-orders"], queryFn: fetchTankSalesOrders, refetchOnMount: "always" });
  const quotesQ = useQuery({ queryKey: ["tank-quotations"], queryFn: fetchTankQuotations, refetchOnMount: "always" });
  const historyQ = useQuery<TankStageLogRow[]>({
    queryKey: ["tank-unit-history", historyUnit?.id],
    queryFn: () => fetchTankUnitHistory(historyUnit!.id),
    enabled: !!historyUnit,
  });

  const units: TankUnit[] = unitsQ.data || [];
  const orders: TankSalesOrder[] = ordersQ.data || [];
  const quotes: TankQuotation[] = quotesQ.data || [];
  const loading = unitsQ.isLoading || ordersQ.isLoading;
  const loadError = unitsQ.error || ordersQ.error || quotesQ.error;

  const reloadUnits = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ["tank-units"] }),
      qc.invalidateQueries({ queryKey: ["tank-stock-summary"] }),
      qc.invalidateQueries({ queryKey: ["tank-stock-plan"] }),
    ]);

  const refreshAll = async () => {
    await Promise.all([
      reloadUnits(),
      qc.invalidateQueries({ queryKey: ["tank-sales-orders"] }),
      qc.invalidateQueries({ queryKey: ["tank-quotations"] }),
    ]);
    toast.success("Tank Division updated");
  };

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try {
      await fn();
      toast.success(ok);
      await reloadUnits();
    } catch (err: any) {
      toast.error(err?.message || "Something went wrong");
    } finally {
      setBusy(false);
    }
  };

  // ----- Date range -------------------------------------------------------
  const inRange = (raw?: string | null) => {
    if (!dateFrom && !dateTo) return true;
    if (!raw) return false;
    const iso = String(raw).slice(0, 10);
    if (dateFrom && iso < dateFrom) return false;
    if (dateTo && iso > dateTo) return false;
    return true;
  };
  const preset = (p: "all" | "month" | 30 | 7) => {
    if (p === "all") {
      setDateFrom("");
      setDateTo("");
      return;
    }
    const end = new Date();
    const start = new Date();
    if (p === "month") start.setDate(1);
    else start.setDate(end.getDate() - (p - 1));
    setDateFrom(start.toISOString().slice(0, 10));
    setDateTo(end.toISOString().slice(0, 10));
  };
  const periodLabel = !dateFrom && !dateTo ? "all time" : `${fmtDate(dateFrom) || "start"} – ${fmtDate(dateTo) || "today"}`;

  // ----- Derived ----------------------------------------------------------
  const unitsByOrder = useMemo(() => {
    const m = new Map<string, TankUnit[]>();
    for (const u of units) {
      if (!u.order_no) continue;
      const key = u.order_no.toUpperCase();
      const list = m.get(key) || [];
      list.push(u);
      m.set(key, list);
    }
    return m;
  }, [units]);

  const orderRows = useMemo(
    () =>
      orders.map((o) => {
        const ou = unitsByOrder.get(o.orderNo.toUpperCase()) || [];
        const progress = tankOrderProgress(o.demand, ou, o.status);
        return { order: o, units: ou, progress, risk: deliveryRisk(o.deliveryDate, progress) };
      }),
    [orders, unitsByOrder]
  );

  /** Free casted stock pieces per size and piece. */
  const freeReady = useMemo(() => {
    const m = new Map<string, Partial<Record<TankItem, number>>>();
    for (const u of units) {
      if (u.order_no || !isCastedStage(u.stage)) continue;
      const r = m.get(u.size_label) || {};
      r[u.item] = (r[u.item] || 0) + 1;
      m.set(u.size_label, r);
    }
    return m;
  }, [units]);

  const orderUnits = units.filter((u) => !!u.order_no);
  const stockUnits = units.filter((u) => !u.order_no);

  const pipeline = {
    quotes: quotes.filter((q) => inRange(q.quoteDate)),
    ordersIn: orderRows.filter((r) => r.order.status !== "Cancelled" && inRange(r.order.orderDate)),
    planned: orderUnits.filter((u) => u.stage === "Planned"),
    // In production: loaded into a production order, not casted yet
    cast: units.filter((u) => u.stage === "Planned" && !!u.element_id),
    castInPeriod: units.filter((u) => u.cast_date && inRange(u.cast_date)),
    readyOrders: orderUnits.filter((u) => isCastedStage(u.stage)),
    readyStock: stockUnits.filter((u) => isCastedStage(u.stage)),
    dispatched: units.filter((u) => (u.stage === "Dispatched" || u.stage === "Delivered") && u.dispatched_at && inRange(u.dispatched_at)),
    delivered: units.filter((u) => u.stage === "Delivered" && u.delivered_at && inRange(u.delivered_at)),
  };
  const orderedTotals = pipeline.ordersIn.reduce(
    (s, r) => {
      for (const d of r.order.demand) {
        s.sets += d.sets;
        s.pieces += demandPieceTotal(d);
      }
      return s;
    },
    { sets: 0, pieces: 0 }
  );
  const quoteCount = (o: string) => pipeline.quotes.filter((q) => q.outcome === o).length;

  const sizeOptions = useMemo(() => {
    const set = new Map<string, number>();
    STANDARD_TANK_CAPACITIES.forEach((c) => set.set(c.label, c.litres));
    units.forEach((u) => set.set(u.size_label, u.capacity_litres));
    return [...set.entries()].sort((a, b) => a[1] - b[1]).map(([label, litres]) => ({ label, litres }));
  }, [units]);
  const litresOf = (label: string) => sizeOptions.find((s) => s.label === label)?.litres || 0;

  /** Stock per size from the yard (Ready + Reserved pieces, any owner); dispatch removes pieces from it. */
  const sizeStock: SizeStock[] = useMemo(
    () =>
      sizeOptions.map(({ label, litres }) => {
        const readyYard: Record<string, number> = {};
        const readyFree: Record<string, number> = {};
        for (const u of units) {
          if (u.size_label !== label || !isCastedStage(u.stage)) continue;
          readyYard[u.item] = (readyYard[u.item] || 0) + 1;
          if (!u.order_no) readyFree[u.item] = (readyFree[u.item] || 0) + 1;
        }
        const setsReady = completeSets(litres, (p) => readyYard[p] || 0);
        const setsFree = completeSets(litres, (p) => readyFree[p] || 0);
        return { size: label, litres, pieces: tankSetPieces(litres), readyYard, setsReady, setsFree, setsBooked: Math.max(0, setsReady - setsFree) };
      }),
    [sizeOptions, units]
  );

  /** Standard sizes, plus any other size that has pieces. */
  const stockRows = sizeStock.filter(
    (s) => STANDARD_TANK_CAPACITIES.some((c) => c.label === s.size) || units.some((u) => u.size_label === s.size)
  );

  const missingUnitOrders = orderRows.filter((r) => r.progress === "Units to update");
  const overdueOrders = orderRows.filter((r) => r.risk?.label.startsWith("Overdue"));

  // ----- Actions ----------------------------------------------------------
  const createUnitsFor = (rows: { order: TankSalesOrder }[]) =>
    run(async () => {
      for (const r of rows) {
        await ensureOrderUnits(r.order.orderNo, r.order.customer, r.order.status === "Cancelled" ? [] : r.order.demand);
      }
    }, rows.length === 1 ? `Units updated for order ${rows[0].order.orderNo}` : `Units updated for ${rows.length} orders`);

  /** Give Ready stock pieces to an order: per piece, up to min(free Ready, order's Planned). */
  const openAlloc = (order: TankSalesOrder, size: string) => {
    const ou = unitsByOrder.get(order.orderNo.toUpperCase()) || [];
    const free = freeReady.get(size) || {};
    const pieces = tankSetPieces(litresOf(size) || ou.find((u) => u.size_label === size)?.capacity_litres || 0);
    const max: Partial<Record<TankItem, number>> = {};
    for (const p of pieces) {
      const planned = ou.filter((u) => u.size_label === size && u.item === p && u.stage === "Planned" && !u.element_id).length;
      max[p] = Math.min(free[p] || 0, planned);
    }
    setAllocQty({ ...max });
    setAllocFor({ order, size, pieces, max });
  };

  const confirmAlloc = async () => {
    if (!allocFor) return;
    const a = allocFor;
    const total = Object.values(allocQty).reduce((s, n) => s + (n || 0), 0);
    await run(
      () =>
        allocateTankStock({
          orderNo: a.order.orderNo,
          customer: a.order.customer,
          sizeLabel: a.size,
          pieces: allocQty,
        }),
      `Gave ${total} piece(s) of ${a.size} from stock to order ${a.order.orderNo}`
    );
    setAllocFor(null);
  };

  const openCast = (size?: string) => {
    const s = size || castSize;
    setCastSize(s);
    setCastSets("0");
    setCastExtra({});
    setCastRemarks("");
    setCastOpen(true);
  };

  const confirmCast = async () => {
    const sets = Math.max(0, parseInt(castSets, 10) || 0);
    const extra: Partial<Record<TankItem, number>> = {};
    for (const p of tankSetPieces(litresOf(castSize))) {
      const n = Math.max(0, parseInt(castExtra[p] || "0", 10) || 0);
      if (n > 0) extra[p] = n;
    }
    const loose = Object.values(extra).reduce((a, b) => a + (b || 0), 0);
    if (sets + loose === 0) return toast.error("Enter how many tanks (sets) and / or loose pieces to make.");
    await run(
      () => castForStock({ sizeLabel: castSize, litres: litresOf(castSize), sets, extra, remarks: castRemarks || undefined }),
      `Planned ${sets} tank set(s)${loose ? ` and ${loose} loose piece(s)` : ""} of ${castSize} for stock`
    );
    setCastOpen(false);
  };

  // ----- Units tab --------------------------------------------------------
  const filteredUnits = useMemo(() => {
    const q = unitSearch.trim().toLowerCase();
    return units.filter((u) => {
      if (unitStage === "active" && (u.stage === "Delivered" || u.stage === "Dispatched")) return false;
      if (unitStage !== "active" && unitStage !== "all" && tankStageGroup(u.stage) !== unitStage) return false;
      if (unitItem !== "all" && u.item !== unitItem) return false;
      if (unitSize !== "all" && u.size_label !== unitSize) return false;
      if (unitOwner === "stock" && u.order_no) return false;
      if (unitOwner === "orders" && !u.order_no) return false;
      if (q && !`${u.serial_no} ${u.order_no || ""} ${u.customer_name || ""} ${u.dc_no || ""}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [units, unitStage, unitItem, unitSize, unitOwner, unitSearch]);

  const shownUnits = filteredUnits.slice(0, 300);
  const selectedUnits = units.filter((u) => selected.has(u.id));
  const selectedStages = [...new Set(selectedUnits.map((u) => u.stage))];
  const commonStage = selectedStages.length === 1 ? selectedStages[0] : null;
  const selectionHasStock = selectedUnits.some((u) => !u.order_no);

  // ----- Assign chosen free stock pieces (e.g. cast in the Free Stock project) to a sales order
  const [assignOpen, setAssignOpen] = useState(false);
  const [assignOrderNo, setAssignOrderNo] = useState("");
  const canAssignSelected =
    selectedUnits.length > 0 && selectedUnits.every((u) => !u.order_no && (u.stage === "Planned" || u.stage === "Cast" || u.stage === "Ready"));
  /** Orders that still need at least one of the selected pieces (same size and piece, not yet in production). */
  const assignableOrders = orderRows.filter(
    (r) =>
      r.order.status !== "Cancelled" &&
      r.units.some((u) => u.stage === "Planned" && !u.element_id && selectedUnits.some((x) => x.size_label === u.size_label && x.item === u.item))
  );
  const confirmAssign = () => {
    const orderNo = assignOrderNo.trim().toUpperCase();
    if (!orderNo) return toast.error("Choose the sales order.");
    const row = orderRows.find((r) => r.order.orderNo.toUpperCase() === orderNo);
    return run(
      () => assignStockUnits({ orderNo, customer: row?.order.customer || null, unitIds: [...selected] }),
      `${selected.size} piece(s) assigned to order ${orderNo} and renamed to its IDs`
    ).then(() => {
      setAssignOpen(false);
      setSelected(new Set());
    });
  };

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  const toggleAllShown = () =>
    setSelected((prev) => (shownUnits.every((u) => prev.has(u.id)) ? new Set() : new Set(shownUnits.map((u) => u.id))));

  const openMove = (to: Exclude<TankStage, "Reserved">) => {
    if (to === "Dispatched" && selectionHasStock) {
      return toast.error("Stock units must be given to an order before dispatch (Orders tab → Give from stock).");
    }
    setMoveNote("");
    setMoveDc("");
    setMoveYard("");
    setMoveTo(to);
  };

  const confirmMove = async () => {
    if (!moveTo) return;
    if (moveTo === "Dispatched" && !moveDc.trim()) return toast.error("Enter the delivery challan number.");
    const ids = [...selected];
    await run(
      () => moveTankStage(ids, moveTo, { note: moveNote || undefined, dcNo: moveDc || undefined, yardLocation: moveYard || undefined }),
      `${ids.length} unit(s) moved to ${moveTo}`
    );
    setMoveTo(null);
    setSelected(new Set());
  };

  const returnToStock = () =>
    run(() => unallocateTankUnits([...selected]), `${selected.size} unit(s) returned to stock`).then(() => setSelected(new Set()));

  const goUnits = (stage: string, owner = "all", search = "") => {
    setUnitStage(stage);
    setUnitOwner(owner);
    setUnitSearch(search);
    setUnitItem("all");
    setUnitSize("all");
    setSelected(new Set());
    setTab("units");
  };

  // ----- Render -----------------------------------------------------------
  const filteredOrders = orderRows.filter((r) => {
    if (orderProgressFilter === "open" && ["Delivered", "Cancelled", "No tank items"].includes(r.progress)) return false;
    if (orderProgressFilter !== "open" && orderProgressFilter !== "all" && r.progress !== orderProgressFilter) return false;
    if (!inRange(r.order.orderDate)) return false;
    const q = orderSearch.trim().toLowerCase();
    if (q && !`${r.order.orderNo} ${r.order.customer} ${demandText(r.order.demand)}`.toLowerCase().includes(q)) return false;
    return true;
  });

  const selectCls = "h-8 rounded-md border border-border bg-background px-2 text-xs";
  const th = "px-3 py-2 font-semibold";
  const td = "px-3 py-2";

  return (
    <div className="space-y-4">
      {/* Tabs + toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              ["overview", "Overview"],
              ["orders", `Orders (${orderRows.filter((r) => !["Delivered", "Cancelled", "No tank items"].includes(r.progress)).length})`],
              ["stock", "Stock"],
              ["units", "Production & Yard"],
            ] as [Tab, string][]
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                tab === key ? "bg-primary text-primary-foreground" : "bg-muted/50 text-muted-foreground hover:bg-muted hover:text-foreground"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={refreshAll} disabled={unitsQ.isFetching} className="gap-1.5 text-xs h-8">
            <RefreshCw className={`h-3.5 w-3.5 ${unitsQ.isFetching ? "animate-spin" : ""}`} />
            Refresh
          </Button>
          <Button size="sm" variant="secondary" className="gap-1.5 text-xs h-8 border border-border" onClick={() => openCast()}>
            <Factory className="h-3.5 w-3.5 text-emerald-600" />
            Cast for stock
          </Button>
        </div>
      </div>

      {!!loadError && (
        <div className="rounded-md border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-400">
          Could not load Tank Division data: {(loadError as Error).message}. If the tank_units tables are missing, run the
          migrations 20261209160000_create_tank_units.sql, 20261209170000_tank_units_order_fixes.sql and 20261211100000_tank_units_pieces.sql.
        </div>
      )}

      {/* Date filter (Overview and Orders) */}
      {(tab === "overview" || tab === "orders") && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold">Period:</span>
          {(
            [
              ["all", "All time"],
              ["month", "This month"],
              [30, "Last 30 days"],
              [7, "Last 7 days"],
            ] as const
          ).map(([p, label]) => (
            <Button key={String(p)} type="button" size="sm" variant="outline" className="h-7 text-[11px] px-2.5" onClick={() => preset(p)}>
              {label}
            </Button>
          ))}
          <span className="text-muted-foreground ml-2">From</span>
          <Input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="h-7 w-[140px] text-xs" />
          <span className="text-muted-foreground">To</span>
          <Input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="h-7 w-[140px] text-xs" />
          <span className="text-muted-foreground">Showing {periodLabel}</span>
        </div>
      )}

      {/* ================= OVERVIEW ================= */}
      {tab === "overview" && (
        <>
          <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-7 gap-3">
            <PipelineCard
              title="Quotations"
              icon={<FileText className="h-4 w-4 text-sky-600" />}
              value={pipeline.quotes.length}
              sub={`Pending ${quoteCount("Pending")} · Won ${quoteCount("Won")} · Lost ${quoteCount("Lost")}`}
              note="in period"
            />
            <PipelineCard
              title="Orders received"
              icon={<ClipboardList className="h-4 w-4 text-primary" />}
              value={pipeline.ordersIn.length}
              sub={
                <span className="font-mono">
                  Tanks <strong>{orderedTotals.sets}</strong> · <strong>{orderedTotals.pieces}</strong> pcs
                </span>
              }
              note="in period"
              onClick={() => setTab("orders")}
            />
            <PipelineCard
              title="Not started"
              icon={<ClipboardList className="h-4 w-4 text-slate-500" />}
              value={pipeline.planned.length}
              sub={<PiecesLine units={pipeline.planned} />}
              note="order units, now"
              onClick={() => goUnits("Planned", "orders")}
            />
            <PipelineCard
              title="In production"
              icon={<Factory className="h-4 w-4 text-blue-600" />}
              value={pipeline.cast.length}
              sub={<PiecesLine units={pipeline.cast} />}
              note={`now · ${pipeline.castInPeriod.length} cast in period`}
              onClick={() => goUnits("Planned")}
            />
            <PipelineCard
              title="Casted"
              icon={<PackageCheck className="h-4 w-4 text-emerald-600" />}
              value={pipeline.readyOrders.length}
              sub={<PiecesLine units={pipeline.readyOrders} />}
              note={`for orders, ready to dispatch · free stock ${pipeline.readyStock.length}`}
              onClick={() => goUnits("Casted", "all")}
            />
            <PipelineCard
              title="Dispatched"
              icon={<Truck className="h-4 w-4 text-amber-600" />}
              value={pipeline.dispatched.length}
              sub={<PiecesLine units={pipeline.dispatched} />}
              note="in period"
              onClick={() => goUnits("Dispatched")}
            />
            <PipelineCard
              title="Delivered"
              icon={<CheckCircle className="h-4 w-4 text-violet-600" />}
              value={pipeline.delivered.length}
              sub={<PiecesLine units={pipeline.delivered} />}
              note="in period"
              onClick={() => goUnits("Delivered")}
            />
          </div>

          <div className="bg-card border border-border rounded-lg p-4 space-y-2">
            <h3 className="text-sm font-bold flex items-center gap-2">
              <AlertCircle className="h-4 w-4 text-rose-600" />
              Needs attention
            </h3>
            {loading ? (
              <p className="text-xs text-muted-foreground">Loading…</p>
            ) : missingUnitOrders.length + overdueOrders.length === 0 ? (
              <p className="text-xs text-muted-foreground">Nothing pending.</p>
            ) : (
              <ul className="text-xs space-y-1.5">
                {missingUnitOrders.length > 0 && (
                  <li className="flex flex-wrap items-center gap-2">
                    <span>
                      <strong>{missingUnitOrders.length}</strong> order(s) whose units do not match the order:{" "}
                      {missingUnitOrders.slice(0, 6).map((r) => r.order.orderNo).join(", ")}
                      {missingUnitOrders.length > 6 ? "…" : ""}
                    </span>
                    <Button size="sm" variant="outline" className="h-6 text-[11px]" disabled={busy} onClick={() => createUnitsFor(missingUnitOrders)}>
                      Update units
                    </Button>
                  </li>
                )}
                {overdueOrders.length > 0 && (
                  <li>
                    <strong>{overdueOrders.length}</strong> order(s) past the delivery date:{" "}
                    {overdueOrders.slice(0, 6).map((r) => `${r.order.orderNo} (${r.order.customer})`).join(", ")}
                  </li>
                )}
              </ul>
            )}
          </div>

          <SizeBoard units={units} stock={sizeStock} orderRows={orderRows} />
        </>
      )}

      {/* ================= ORDERS ================= */}
      {tab === "orders" && (
        <div className="flex items-center gap-1.5">
          {(
            [
              ["board", "Balance to delivery"],
              ["details", "Order details"],
            ] as const
          ).map(([key, label]) => (
            <Button
              key={key}
              size="sm"
              variant={orderView === key ? "default" : "outline"}
              className="h-7 text-[11px]"
              onClick={() => setOrderView(key)}
            >
              {label}
            </Button>
          ))}
        </div>
      )}

      {tab === "orders" && orderView === "board" && (
        <BalanceBoard
          rows={orderRows.filter((r) => inRange(r.order.orderDate))}
          loading={loading}
          periodLabel={periodLabel}
          onOpenOrder={(orderNo) => {
            setOrderView("details");
            setOrderProgressFilter("all");
            setOrderSearch(orderNo);
            setExpandedOrder(orderNo);
          }}
        />
      )}

      {tab === "orders" && orderView === "details" && (
        <div className="bg-card border border-border rounded-lg overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 p-3 border-b border-border bg-muted/20">
            <div className="flex flex-wrap items-center gap-2">
              <Input placeholder="Search order, customer, size…" value={orderSearch} onChange={(e) => setOrderSearch(e.target.value)} className="h-8 w-[220px] text-xs" />
              <select value={orderProgressFilter} onChange={(e) => setOrderProgressFilter(e.target.value)} className={selectCls}>
                <option value="open">Open orders</option>
                <option value="all">All orders</option>
                {(Object.keys(PROGRESS_STYLE) as TankOrderProgress[]).map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
            {missingUnitOrders.length > 0 && (
              <Button size="sm" variant="outline" className="h-8 text-xs" disabled={busy} onClick={() => createUnitsFor(missingUnitOrders)}>
                Update units ({missingUnitOrders.length} orders)
              </Button>
            )}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-muted/40 border-b border-border text-[10.5px] uppercase tracking-wider text-muted-foreground text-left">
                <tr>
                  <th className={th} />
                  <th className={th}>Order</th>
                  <th className={th}>Customer</th>
                  <th className={th}>Ordered</th>
                  <th className={th}>Delivery</th>
                  <th className={`${th} text-center`}>Planned / Casted / Dispatched / Delivered</th>
                  <th className={th}>Progress</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {loading ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-6 text-center text-muted-foreground">
                      Loading orders…
                    </td>
                  </tr>
                ) : filteredOrders.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-muted-foreground">
                      No tank sales orders match.
                    </td>
                  </tr>
                ) : (
                  filteredOrders.map((r) => {
                    const c = countByStage(r.units);
                    const open = expandedOrder === r.order.orderNo;
                    return (
                      <React.Fragment key={r.order.id}>
                        <tr className="hover:bg-accent/5 cursor-pointer" onClick={() => setExpandedOrder(open ? null : r.order.orderNo)}>
                          <td className={td}>{open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}</td>
                          <td className={`${td} font-mono`}>
                            <div className="font-bold text-primary">{r.order.orderNo}</div>
                            <div className="text-[10px] text-muted-foreground">{fmtDate(r.order.orderDate)}</div>
                          </td>
                          <td className={`${td} font-medium`}>{r.order.customer}</td>
                          <td className={`${td} font-mono text-[11px]`}>{demandText(r.order.demand)}</td>
                          <td className={`${td} font-mono`}>
                            <div>{fmtDate(r.order.deliveryDate)}</div>
                            {r.risk && <Badge className={`text-[10px] ${r.risk.cls}`}>{r.risk.label}</Badge>}
                          </td>
                          <td className={`${td} text-center font-mono`}>
                            {c.planned} / {c.ready} / {c.dispatched} / {c.delivered}
                          </td>
                          <td className={td}>
                            <Badge variant="outline" className={`text-[10px] ${PROGRESS_STYLE[r.progress]}`}>
                              {r.progress}
                            </Badge>
                          </td>
                        </tr>
                        {open && (
                          <tr className="bg-muted/20">
                            <td colSpan={7} className="px-4 py-3">
                              <OrderDetail
                                row={r}
                                freeReady={freeReady}
                                busy={busy}
                                onCreateUnits={() => createUnitsFor([r])}
                                onAllocate={(size) => openAlloc(r.order, size)}
                                onOpenUnits={() => goUnits("all", "orders", r.order.orderNo)}
                              />
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ================= STOCK ================= */}
      {tab === "stock" && (
        <div className="space-y-4">
          {/* --- Complete tanks per capacity --- */}
          <div className="bg-card border border-border rounded-lg overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-border bg-muted/20">
              <h3 className="text-sm font-bold flex items-center gap-2">
                <Boxes className="h-4 w-4 text-primary" />
                Complete tanks ready
              </h3>
              <span className="text-[11px] text-muted-foreground">
                In the yard now · goes down when pieces are dispatched
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead className="bg-muted/40 text-[10.5px] uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="border border-border px-3 py-2 text-left">Capacity</th>
                    <th className="border border-border px-3 py-2 text-left">Type</th>
                    <th className="border border-border px-3 py-2 text-center">Pieces / tank</th>
                    <th className="border border-border px-3 py-2 text-center">Complete tanks ready</th>
                    <th className="border border-border px-3 py-2 text-center text-emerald-700 dark:text-emerald-400">Free stock</th>
                  </tr>
                </thead>
                <tbody className="font-mono">
                  {unitsQ.isLoading ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-6 text-center text-muted-foreground font-sans">
                        Loading stock…
                      </td>
                    </tr>
                  ) : (
                    stockRows.map((s) => (
                      <tr key={s.size} className="hover:bg-accent/5">
                        <td className="border border-border px-3 py-1.5 font-bold">{s.size}</td>
                        <td className="border border-border px-3 py-1.5 font-sans">{tankConstruction(s.litres)}</td>
                        <td className="border border-border px-3 py-1.5 text-center">{piecesPerTank(s.litres)}</td>
                        <td className="border border-border px-3 py-1.5 text-center">
                          <span className={`text-sm font-bold ${s.setsReady > 0 ? "text-emerald-600" : "text-muted-foreground"}`}>
                            {s.setsReady}
                          </span>
                          {s.setsBooked > 0 && (
                            <span className="ml-2 font-sans text-[10.5px] text-muted-foreground">
                              ({s.setsBooked} booked for orders)
                            </span>
                          )}
                        </td>
                        <td className="border border-border px-3 py-1.5 text-center">
                          <span className={`text-sm font-bold ${s.setsFree > 0 ? "text-emerald-600" : "text-muted-foreground"}`}>
                            {s.setsFree}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* --- Pieces ready, by capacity --- */}
          <PieceBreakdown
            title="Monolithic tanks · pieces ready"
            pieces={MONOLITHIC_PIECES}
            rows={stockRows.filter((s) => isMonolithicLitres(s.litres))}
          />
          <PieceBreakdown
            title="Post-tensioned tanks · pieces ready"
            pieces={PT_PIECES}
            rows={stockRows.filter((s) => !isMonolithicLitres(s.litres))}
          />
        </div>
      )}

      {/* ================= UNITS (production board / yard) ================= */}
      {tab === "units" && (
        <div className="bg-card border border-border rounded-lg overflow-hidden">
          <div className="flex flex-wrap items-center gap-2 p-3 border-b border-border bg-muted/20">
            <select value={unitStage} onChange={(e) => setUnitStage(e.target.value)} className={selectCls}>
              <option value="active">Not dispatched</option>
              <option value="all">All stages</option>
              {TANK_STAGE_GROUPS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <select value={unitItem} onChange={(e) => setUnitItem(e.target.value)} className={selectCls}>
              <option value="all">All pieces</option>
              {ALL_TANK_PIECES.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
            <select value={unitSize} onChange={(e) => setUnitSize(e.target.value)} className={selectCls}>
              <option value="all">All sizes</option>
              {[...new Set(units.map((u) => u.size_label))].map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
            <select value={unitOwner} onChange={(e) => setUnitOwner(e.target.value)} className={selectCls}>
              <option value="all">Orders + stock</option>
              <option value="orders">Orders only</option>
              <option value="stock">Stock only</option>
            </select>
            <Input placeholder="Serial, order, customer, DC…" value={unitSearch} onChange={(e) => setUnitSearch(e.target.value)} className="h-8 w-[200px] text-xs" />
            <span className="text-xs text-muted-foreground ml-auto">
              {filteredUnits.length} unit(s){filteredUnits.length > shownUnits.length ? `, first ${shownUnits.length} shown` : ""}
            </span>
          </div>

          {selected.size > 0 && (
            <div className="flex flex-wrap items-center gap-2 px-3 py-2 border-b border-border bg-primary/5 text-xs">
              <strong>{selected.size} selected</strong>
              <span className="text-muted-foreground">
                (<PiecesLine units={selectedUnits} />)
              </span>
              {commonStage ? (
                <>
                  {STAGE_ACTIONS[commonStage].map((a) => (
                    <Button
                      key={a.to}
                      size="sm"
                      variant={a.back ? "ghost" : "default"}
                      className="h-7 text-[11px] gap-1"
                      disabled={busy}
                      onClick={() => openMove(a.to)}
                    >
                      {a.back && <Undo2 className="h-3 w-3" />}
                      {a.label}
                    </Button>
                  ))}
                  {canAssignSelected && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-[11px] gap-1"
                      disabled={busy}
                      onClick={() => {
                        setAssignOrderNo(assignableOrders[0]?.order.orderNo || "");
                        setAssignOpen(true);
                      }}
                    >
                      Assign to sales order
                    </Button>
                  )}
                  {commonStage === "Reserved" && (
                    <Button size="sm" variant="ghost" className="h-7 text-[11px] gap-1" disabled={busy} onClick={returnToStock}>
                      <Undo2 className="h-3 w-3" />
                      Return to stock
                    </Button>
                  )}
                </>
              ) : (
                <span className="text-muted-foreground">Select units in one stage to move them.</span>
              )}
              <Button size="sm" variant="ghost" className="h-7 text-[11px] ml-auto" onClick={() => setSelected(new Set())}>
                Clear
              </Button>
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-muted/40 border-b border-border text-[10.5px] uppercase tracking-wider text-muted-foreground text-left">
                <tr>
                  <th className={th}>
                    <input type="checkbox" checked={shownUnits.length > 0 && shownUnits.every((u) => selected.has(u.id))} onChange={toggleAllShown} />
                  </th>
                  <th className={th}>Serial</th>
                  <th className={th}>Item</th>
                  <th className={th}>Size</th>
                  <th className={th}>Stage</th>
                  <th className={th}>Order / Customer</th>
                  <th className={th}>Cast</th>
                  <th className={th}>Ready</th>
                  <th className={th}>Yard</th>
                  <th className={th}>DC</th>
                  <th className={th} />
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {unitsQ.isLoading ? (
                  <tr>
                    <td colSpan={11} className="px-4 py-6 text-center text-muted-foreground">
                      Loading units…
                    </td>
                  </tr>
                ) : shownUnits.length === 0 ? (
                  <tr>
                    <td colSpan={11} className="px-4 py-8 text-center text-muted-foreground">
                      No units match. Units are created when a tank sales order is saved, or with "Cast for stock".
                    </td>
                  </tr>
                ) : (
                  shownUnits.map((u) => (
                    <tr key={u.id} className={`hover:bg-accent/5 ${selected.has(u.id) ? "bg-primary/5" : ""}`}>
                      <td className={td}>
                        <input type="checkbox" checked={selected.has(u.id)} onChange={() => toggle(u.id)} />
                      </td>
                      <td className={`${td} font-mono font-semibold`}>
                        {u.serial_no}
                        {u.previous_serial && (
                          <div className="text-[10px] font-normal text-muted-foreground">was {u.previous_serial}</div>
                        )}
                        {u.element_id && <div className="text-[10px] font-normal text-sky-700">in production</div>}
                      </td>
                      <td className={td}>{u.item}</td>
                      <td className={`${td} font-mono`}>{u.size_label}</td>
                      <td className={td}>
                        <StageBadge stage={u.stage} />
                      </td>
                      <td className={td}>
                        {u.order_no ? (
                          <>
                            <span className="font-mono font-semibold text-primary">{u.order_no}</span>
                            <span className="text-muted-foreground"> · {u.customer_name || "—"}</span>
                          </>
                        ) : (
                          <span className="text-emerald-600 font-semibold">Stock</span>
                        )}
                      </td>
                      <td className={`${td} font-mono`}>{fmtDate(u.cast_date)}</td>
                      <td className={`${td} font-mono`}>{fmtDate(u.ready_date)}</td>
                      <td className={td}>{u.yard_location || "—"}</td>
                      <td className={`${td} font-mono`}>{u.dc_no || "—"}</td>
                      <td className={`${td} text-right`}>
                        <Button variant="ghost" size="sm" className="h-6 px-1.5" title="History" onClick={() => setHistoryUnit(u)}>
                          <History className="h-3.5 w-3.5" />
                        </Button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ================= Dialogs ================= */}
      <Dialog open={!!allocFor} onOpenChange={(o) => !o && setAllocFor(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-sm">Give Ready stock to order {allocFor?.order.orderNo}</DialogTitle>
            <DialogDescription className="text-xs">
              Ready stock pieces of {allocFor?.size} replace the same number of this order's pieces that are not cast yet.
            </DialogDescription>
          </DialogHeader>
          <table className="w-full text-xs border-collapse">
            <thead className="bg-muted/40 text-[10.5px] uppercase tracking-wider text-muted-foreground">
              <tr>
                <th className="border border-border px-2 py-1.5 text-left">Piece</th>
                <th className="border border-border px-2 py-1.5 text-center">Can give</th>
                <th className="border border-border px-2 py-1.5 text-center w-24">Give</th>
              </tr>
            </thead>
            <tbody>
              {(allocFor?.pieces || []).map((p) => {
                const max = allocFor?.max[p] ?? 0;
                return (
                  <tr key={p}>
                    <td className="border border-border px-2 py-1">{p}</td>
                    <td className="border border-border px-2 py-1 text-center font-mono">{max}</td>
                    <td className="border border-border p-0.5">
                      <Input
                        type="number"
                        min={0}
                        max={max}
                        disabled={max === 0}
                        value={allocQty[p] ?? 0}
                        onChange={(e) =>
                          setAllocQty((q) => ({ ...q, [p]: Math.max(0, Math.min(max, parseInt(e.target.value, 10) || 0)) }))
                        }
                        className="h-7 text-right font-mono"
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setAllocFor(null)}>
              Cancel
            </Button>
            <Button
              size="sm"
              disabled={busy || Object.values(allocQty).reduce((a, b) => a + (b || 0), 0) === 0}
              onClick={confirmAlloc}
            >
              Give from stock
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={castOpen} onOpenChange={setCastOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-sm">Cast for stock</DialogTitle>
            <DialogDescription className="text-xs">
              Creates Planned stock pieces (no order). Mark each piece Cast and Ready on "Production & Yard" as the work is done.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-xs">
            <label className="block space-y-1">
              <span className="font-semibold">Size</span>
              <select value={castSize} onChange={(e) => openCast(e.target.value)} className={`${selectCls} w-full h-9`}>
                {sizeOptions.map((s) => (
                  <option key={s.label} value={s.label}>
                    {s.label} ({s.litres.toLocaleString("en-IN")} L)
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="font-semibold">
                Complete tanks (sets) · {tankConstruction(litresOf(castSize))}, {piecesPerTank(litresOf(castSize))} pieces each
              </span>
              <Input type="number" min={0} value={castSets} onChange={(e) => setCastSets(e.target.value)} className="h-8" />
            </label>
            <div className="space-y-1">
              <span className="font-semibold">Loose pieces (optional, on top of the sets)</span>
              <div className="grid grid-cols-2 gap-x-3 gap-y-1.5">
                {tankSetPieces(litresOf(castSize)).map((p) => (
                  <label key={p} className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">{p}</span>
                    <Input
                      type="number"
                      min={0}
                      value={castExtra[p] ?? ""}
                      placeholder="0"
                      onChange={(e) => setCastExtra((x) => ({ ...x, [p]: e.target.value }))}
                      className="h-7 w-20 text-right font-mono"
                    />
                  </label>
                ))}
              </div>
            </div>
            <label className="block space-y-1">
              <span className="font-semibold">Remarks</span>
              <Input value={castRemarks} onChange={(e) => setCastRemarks(e.target.value)} className="h-8" />
            </label>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setCastOpen(false)}>
              Cancel
            </Button>
            <Button size="sm" disabled={busy} onClick={confirmCast}>
              Create stock pieces
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={assignOpen} onOpenChange={setAssignOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-sm">Assign {selected.size} stock piece(s) to a sales order</DialogTitle>
            <DialogDescription className="text-xs">
              Each piece takes the ID of one of the order's pieces still to make (lowest tank first), e.g. STK-25KL-LW-0003 becomes
              99-25KL-T01-LW1. Its casting, labour and cost history moves with it.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 text-xs">
            <div className="text-muted-foreground">
              <PiecesLine units={selectedUnits} />
            </div>
            <label className="block">
              <span className="font-semibold">Sales order</span>
              <select value={assignOrderNo} onChange={(e) => setAssignOrderNo(e.target.value)} className={`${selectCls} w-full h-9 mt-1`}>
                <option value="">Select…</option>
                {assignableOrders.map((r) => (
                  <option key={r.order.orderNo} value={r.order.orderNo}>
                    SO #{r.order.orderNo} · {r.order.customer || "—"}
                    {r.order.deliveryDate ? ` · delivery ${r.order.deliveryDate.slice(0, 10)}` : ""}
                  </option>
                ))}
              </select>
            </label>
            {assignableOrders.length === 0 && (
              <p className="text-amber-700">
                No sales order still needs these pieces. Save the sales order (its tanks are created then), or use "Update pieces" on the order.
              </p>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setAssignOpen(false)}>
              Cancel
            </Button>
            <Button size="sm" disabled={busy || !assignOrderNo} onClick={confirmAssign}>
              Assign
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!moveTo} onOpenChange={(o) => !o && setMoveTo(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-sm">
              Move {selected.size} unit(s) to {moveTo ? TANK_STAGE_LABEL[moveTo] : ""}
            </DialogTitle>
            <DialogDescription className="text-xs">{moveTo ? TANK_STAGE_HELP[moveTo] : ""}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-xs">
            {moveTo === "Dispatched" && (
              <label className="block space-y-1">
                <span className="font-semibold">Delivery challan no.</span>
                <Input value={moveDc} onChange={(e) => setMoveDc(e.target.value)} className="h-8" />
              </label>
            )}
            {moveTo === "Ready" && (
              <label className="block space-y-1">
                <span className="font-semibold">Yard location (optional)</span>
                <Input value={moveYard} onChange={(e) => setMoveYard(e.target.value)} className="h-8" placeholder="e.g. Bay 3, Row B" />
              </label>
            )}
            <label className="block space-y-1">
              <span className="font-semibold">Note (optional)</span>
              <Input value={moveNote} onChange={(e) => setMoveNote(e.target.value)} className="h-8" />
            </label>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setMoveTo(null)}>
              Cancel
            </Button>
            <Button size="sm" disabled={busy} onClick={confirmMove}>
              Confirm
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!historyUnit} onOpenChange={(o) => !o && setHistoryUnit(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-sm">History of {historyUnit?.serial_no}</DialogTitle>
            <DialogDescription className="text-xs">
              {historyUnit?.item} · {historyUnit?.size_label}
              {historyUnit?.remarks ? ` · ${historyUnit.remarks}` : ""}
            </DialogDescription>
          </DialogHeader>
          {historyQ.isLoading ? (
            <p className="text-xs text-muted-foreground">Loading…</p>
          ) : (
            <table className="w-full text-xs">
              <thead className="text-[10.5px] uppercase text-muted-foreground text-left">
                <tr>
                  <th className="py-1">When</th>
                  <th className="py-1">Stage</th>
                  <th className="py-1">Order</th>
                  <th className="py-1">Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {(historyQ.data || []).map((h) => (
                  <tr key={h.id}>
                    <td className="py-1 font-mono">{new Date(h.changed_at).toLocaleString("en-IN")}</td>
                    <td className="py-1">
                      {h.from_stage ? `${h.from_stage} → ` : ""}
                      <strong>{h.to_stage}</strong>
                    </td>
                    <td className="py-1 font-mono">{h.order_no || "Stock"}</td>
                    <td className="py-1">{h.note || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ---------------------------------------------------------------------------

function PipelineCard(props: {
  title: string;
  icon: React.ReactNode;
  value: number;
  sub: React.ReactNode;
  note: string;
  onClick?: () => void;
}) {
  const Comp: any = props.onClick ? "button" : "div";
  return (
    <Comp
      type={props.onClick ? "button" : undefined}
      onClick={props.onClick}
      className={`text-left bg-card border border-border rounded-lg p-3 space-y-1.5 ${props.onClick ? "hover:bg-accent/10 cursor-pointer" : ""}`}
    >
      <div className="flex items-center justify-between text-muted-foreground">
        <span className="text-[11px] font-semibold uppercase tracking-wider">{props.title}</span>
        {props.icon}
      </div>
      <div className="text-2xl font-bold font-mono">{props.value}</div>
      <div className="text-[11px]">{props.sub}</div>
      <div className="text-[10px] text-muted-foreground">{props.note}</div>
    </Comp>
  );
}

/** Sizes shown as columns on the balance board (same as the yard whiteboard). */
const BOARD_SIZES = ["6.0 KL", "10.5 KL", "12.5 KL", "15.0 KL", "21.0 KL", "25.0 KL", "30.0 KL", "45.0 KL", "50.0 KL"];
const shortSize = (label: string) => label.replace(/\.0 KL$/, " KL");
const litresOfLabel = (label: string) => Math.round(parseFloat(label) * 1000) || 0;

interface BoardCell {
  balance: number; // tanks still to deliver
  ordered: number; // tanks ordered
  dispatched: number; // complete tanks dispatched or delivered
  ready: number; // tanks whose remaining pieces are all Ready / Reserved / already sent
  toCast: number; // this size's pieces not cast yet
}

/** Per-size figures of one order: tanks (sets) and loose pieces, from its pieces. */
function orderSizeFigures(d: TankOrderDemand | undefined, units: TankUnit[], size: string, litres: number) {
  const of = (item: TankItem) => units.filter((u) => u.size_label === size && u.item === item);
  const gone = (item: TankItem) => of(item).filter((u) => u.stage === "Dispatched" || u.stage === "Delivered").length;
  const ready = (item: TankItem) => of(item).filter((u) => isCastedStage(u.stage)).length;
  const sets = d?.sets ?? 0;
  const setsGone = Math.min(sets, completeSets(litres, gone));
  const setBalance = sets - setsGone;
  const setsReady = Math.min(setBalance, completeSets(litres, (p) => ready(p) + Math.max(0, gone(p) - setsGone)));
  let loose = 0;
  let looseReady = 0;
  for (const p of ALL_TANK_PIECES) {
    const ordered = d?.extra[p] || 0;
    if (!ordered) continue;
    const bal = Math.max(0, ordered - Math.max(0, gone(p) - sets));
    loose += bal;
    looseReady += Math.min(bal, Math.max(0, ready(p) - Math.max(0, sets - gone(p))));
  }
  const toCast = units.filter((u) => u.size_label === size && u.stage === "Planned").length;
  return { sets, setsGone, setBalance, setsReady, loose, looseReady, toCast };
}

/**
 * "Tank order balance to delivery" board: one row per order with something
 * still to deliver, one column per tank size (complete tanks still to deliver),
 * Loose = pieces ordered on their own still to deliver, To cast = the order's
 * pieces not cast yet.
 */
function BalanceBoard(props: {
  rows: { order: TankSalesOrder; units: TankUnit[]; progress: TankOrderProgress; risk: { label: string; cls: string } | null }[];
  loading: boolean;
  periodLabel: string;
  onOpenOrder: (orderNo: string) => void;
}) {
  const board = useMemo(() => {
    const lines = props.rows
      .filter((r) => r.order.status !== "Cancelled")
      .map((r) => {
        const cells = new Map<string, BoardCell>();
        let loose = 0;
        let looseReady = 0;
        let toCast = 0;
        for (const d of r.order.demand) {
          const f = orderSizeFigures(d, r.units, d.size_label, d.capacity_litres);
          if (f.sets > 0)
            cells.set(d.size_label, { balance: f.setBalance, ordered: f.sets, dispatched: f.setsGone, ready: f.setsReady, toCast: f.toCast });
          loose += f.loose;
          looseReady += f.looseReady;
          toCast += f.toCast;
        }
        const tankBal = [...cells.values()].reduce((a, c) => a + c.balance, 0);
        return { ...r, cells, loose, looseReady, toCast, total: tankBal + loose };
      })
      .filter((l) => l.total > 0)
      .sort((a, b) => String(a.order.orderDate || "").localeCompare(String(b.order.orderDate || "")) || a.order.orderNo.localeCompare(b.order.orderNo, undefined, { numeric: true }));

    const extraSizes = new Set<string>();
    lines.forEach((l) => l.cells.forEach((c, size) => c.balance > 0 && !BOARD_SIZES.includes(size) && extraSizes.add(size)));
    const sizes = [...BOARD_SIZES, ...extraSizes].sort((a, b) => litresOfLabel(a) - litresOfLabel(b));

    const colTotal = (size: string) => lines.reduce((a, l) => a + (l.cells.get(size)?.balance || 0), 0);
    return {
      lines,
      sizes,
      colTotal,
      looseTotal: lines.reduce((a, l) => a + l.loose, 0),
      toCastTotal: lines.reduce((a, l) => a + l.toCast, 0),
      grandTotal: lines.reduce((a, l) => a + l.total, 0),
    };
  }, [props.rows]);

  const exportExcel = () => {
    const rows = board.lines.map((l, i) => {
      const row: Record<string, string | number> = {
        sl: i + 1,
        po_date: l.order.orderDate || "",
        client: l.order.customer,
        order_no: l.order.orderNo,
        scope: l.order.scope || "",
        loose: l.loose || "",
        to_cast: l.toCast || "",
        total: l.total,
        delivery: l.order.deliveryDate || "",
      };
      board.sizes.forEach((s) => (row[s] = l.cells.get(s)?.balance || ""));
      return row;
    });
    const totals: Record<string, string | number> = {
      sl: "",
      client: "TOTAL",
      loose: board.looseTotal,
      to_cast: board.toCastTotal,
      total: board.grandTotal,
    };
    board.sizes.forEach((s) => (totals[s] = board.colTotal(s) || ""));
    rows.push(totals);
    exportRowsToExcel(
      rows,
      [
        { header: "Sl No", key: "sl" },
        { header: "PO Date", key: "po_date" },
        { header: "Client Name", key: "client" },
        { header: "Order No", key: "order_no" },
        { header: "Scope of Work", key: "scope" },
        ...board.sizes.map((s) => ({ header: shortSize(s), key: s })),
        { header: "Loose pieces", key: "loose" },
        { header: "Total Nos", key: "total" },
        { header: "Pieces to cast", key: "to_cast" },
        { header: "Delivery Date", key: "delivery" },
      ],
      `tank_order_balance_${todayIso()}.xlsx`
    );
  };

  const head = "px-2 py-2 font-semibold border-r border-border/60";
  const cell = "px-2 py-1.5 border-r border-border/60";

  return (
    <div className="bg-card border border-border rounded-lg overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 p-3 border-b border-border bg-muted/20">
        <div>
          <h3 className="text-sm font-bold">Precast tank order balance to delivery</h3>
          <p className="text-[11px] text-muted-foreground">
            Complete tanks still to deliver per size. Green = that many have every remaining piece Ready. Orders dated{" "}
            {props.periodLabel}.
          </p>
        </div>
        <Button size="sm" variant="outline" className="h-8 text-xs gap-1.5" onClick={exportExcel} disabled={board.lines.length === 0}>
          <Download className="h-3.5 w-3.5" />
          Excel
        </Button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs border-collapse">
          <thead className="bg-muted/40 border-b border-border text-[10.5px] uppercase tracking-wider text-muted-foreground">
            <tr>
              <th rowSpan={2} className={`${head} text-center w-10`}>Sl No</th>
              <th rowSpan={2} className={`${head} text-left`}>PO Date</th>
              <th rowSpan={2} className={`${head} text-left`}>Client Name</th>
              <th rowSpan={2} className={`${head} text-left`}>Scope of Work</th>
              <th colSpan={board.sizes.length} className={`${head} text-center border-b`}>Tank Type</th>
              <th rowSpan={2} className={`${head} text-center`}>Loose pcs</th>
              <th rowSpan={2} className={`${head} text-center`}>Total Nos</th>
              <th rowSpan={2} className={`${head} text-center`}>Pcs to cast</th>
              <th rowSpan={2} className="px-2 py-2 font-semibold text-left">Delivery</th>
            </tr>
            <tr>
              {board.sizes.map((s) => (
                <th key={s} className={`${head} text-center normal-case whitespace-nowrap`}>
                  {shortSize(s)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border/60">
            {props.loading ? (
              <tr>
                <td colSpan={board.sizes.length + 8} className="px-4 py-6 text-center text-muted-foreground">
                  Loading orders…
                </td>
              </tr>
            ) : board.lines.length === 0 ? (
              <tr>
                <td colSpan={board.sizes.length + 8} className="px-4 py-8 text-center text-muted-foreground">
                  Nothing left to deliver for orders in this period.
                </td>
              </tr>
            ) : (
              board.lines.map((l, i) => (
                <tr key={l.order.id} className="hover:bg-accent/5 cursor-pointer" onClick={() => props.onOpenOrder(l.order.orderNo)} title="Open order details">
                  <td className={`${cell} text-center font-mono`}>{i + 1}</td>
                  <td className={`${cell} font-mono whitespace-nowrap`}>{fmtDate(l.order.orderDate)}</td>
                  <td className={cell}>
                    <div className="font-semibold">{l.order.customer}</div>
                    <div className="text-[10px] text-muted-foreground font-mono">
                      SO {l.order.orderNo}
                      {l.progress === "Units to update" ? " · pieces to update" : ""}
                    </div>
                  </td>
                  <td className={`${cell} whitespace-nowrap`}>{l.order.scope || "—"}</td>
                  {board.sizes.map((s) => {
                    const c = l.cells.get(s);
                    const allReady = !!c && c.balance > 0 && c.ready >= c.balance;
                    return (
                      <td
                        key={s}
                        className={`${cell} text-center font-mono text-sm ${allReady ? "bg-emerald-500/15" : c && c.ready > 0 ? "bg-emerald-500/5" : ""}`}
                        title={
                          c
                            ? `Ordered ${c.ordered} · Dispatched ${c.dispatched} · Ready ${c.ready} · Balance ${c.balance} · Pieces to cast ${c.toCast}`
                            : ""
                        }
                      >
                        {c && c.balance > 0 ? (
                          <>
                            <span className="font-bold">{c.balance}</span>
                            {c.ready > 0 && <div className="text-[9px] text-emerald-600 leading-none">{Math.min(c.ready, c.balance)} ready</div>}
                          </>
                        ) : (
                          ""
                        )}
                      </td>
                    );
                  })}
                  <td className={`${cell} text-center font-mono text-sm`}>
                    {l.loose > 0 ? (
                      <>
                        <span className="font-bold">{l.loose}</span>
                        {l.looseReady > 0 && <div className="text-[9px] text-emerald-600 leading-none">{l.looseReady} ready</div>}
                      </>
                    ) : (
                      ""
                    )}
                  </td>
                  <td className={`${cell} text-center font-mono text-sm font-bold`}>{l.total}</td>
                  <td className={`${cell} text-center font-mono text-sm`}>{l.toCast || ""}</td>
                  <td className="px-2 py-1.5 font-mono whitespace-nowrap">
                    <div>{fmtDate(l.order.deliveryDate)}</div>
                    {l.risk && <Badge className={`text-[10px] ${l.risk.cls}`}>{l.risk.label}</Badge>}
                  </td>
                </tr>
              ))
            )}
          </tbody>
          {board.lines.length > 0 && (
            <tfoot className="bg-muted/40 border-t-2 border-border font-mono font-bold">
              <tr>
                <td colSpan={4} className={`${cell} text-right font-sans uppercase tracking-wider text-[11px]`}>
                  Total
                </td>
                {board.sizes.map((s) => (
                  <td key={s} className={`${cell} text-center text-sm`}>
                    {board.colTotal(s) || ""}
                  </td>
                ))}
                <td className={`${cell} text-center text-sm`}>{board.looseTotal || ""}</td>
                <td className={`${cell} text-center text-sm text-primary`}>{board.grandTotal} Nos</td>
                <td className={`${cell} text-center text-sm`}>{board.toCastTotal || ""}</td>
                <td />
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  );
}

/** Current position per size: pieces by stage, and complete tanks ready in the yard. */
function SizeBoard({
  units,
  stock,
  orderRows,
}: {
  units: TankUnit[];
  stock: SizeStock[];
  orderRows: { order: TankSalesOrder; progress: TankOrderProgress }[];
}) {
  /** Open orders only (not cancelled, fully dispatched or delivered): tanks and loose pieces per size. */
  const orderedBySize = useMemo(() => {
    const map = new Map<string, { sets: number; loose: number }>();
    for (const r of orderRows) {
      if (r.order.status === "Cancelled" || ["Cancelled", "Dispatched", "Delivered", "No tank items"].includes(r.progress)) continue;
      for (const d of r.order.demand) {
        const loose = Object.values(d.extra).reduce((a, b) => a + (b || 0), 0);
        if (d.sets + loose <= 0) continue;
        const cur = map.get(d.size_label) || { sets: 0, loose: 0 };
        map.set(d.size_label, { sets: cur.sets + d.sets, loose: cur.loose + loose });
      }
    }
    return map;
  }, [orderRows]);

  const sizes = stock.filter(
    (s) => units.some((u) => u.size_label === s.size) || orderedBySize.has(s.size),
  );

  if (sizes.length === 0) {
    return (
      <div className="bg-card border border-border rounded-lg p-6 text-center text-xs text-muted-foreground">
        No tank orders or pieces yet. Save a tank sales order or use "Cast for stock" to start.
      </div>
    );
  }

  const cols: { label: string; pred: (u: TankUnit) => boolean; cls?: string }[] = [
    { label: "Planned", pred: (u) => u.stage === "Planned" },
    { label: "Casted", pred: (u) => isCastedStage(u.stage), cls: "text-emerald-600 font-bold" },
    { label: "Dispatched", pred: (u) => u.stage === "Dispatched" },
    { label: "Delivered", pred: (u) => u.stage === "Delivered" },
  ];

  return (
    <div className="bg-card border border-border rounded-lg overflow-hidden">
      <div className="p-3 border-b border-border bg-muted/20">
        <h3 className="text-sm font-bold">By size (now)</h3>
        <p className="text-[11px] text-muted-foreground">
          Sizes with open orders or pieces. Ordered = tanks on open orders (+ loose pieces); other cells = pieces; Casted = cast and ready to dispatch; Complete tanks = every piece casted and in the yard.
        </p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-muted/40 border-b border-border text-[10.5px] uppercase tracking-wider text-muted-foreground text-left">
            <tr>
              <th className="px-3 py-2">Size</th>
              <th className="px-3 py-2 text-center">Ordered</th>
              {cols.map((c) => (
                <th key={c.label} className="px-3 py-2 text-center">
                  {c.label}
                </th>
              ))}
              <th className="px-3 py-2 text-center">Complete tanks</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/60 font-mono">
            {sizes.map((s) => (
              <tr key={s.size}>
                <td className="px-3 py-2 font-bold">
                  {s.size}
                  <span className="ml-1.5 font-sans text-[10px] font-normal text-muted-foreground">{tankConstruction(s.litres)}</span>
                </td>
                <td className="px-3 py-2 text-center font-bold text-primary">
                  {(() => {
                    const o = orderedBySize.get(s.size);
                    if (!o) return "·";
                    return (
                      <>
                        {o.sets || (o.loose ? "" : "·")}
                        {o.loose > 0 && <span className="ml-1 text-[10px] font-normal text-muted-foreground">+{o.loose} pcs</span>}
                      </>
                    );
                  })()}
                </td>
                {cols.map((c) => (
                  <td key={c.label} className={`px-3 py-2 text-center ${c.cls || ""}`}>
                    {units.filter((u) => u.size_label === s.size && c.pred(u)).length || "·"}
                  </td>
                ))}
                <td className="px-3 py-2 text-center font-bold text-emerald-600">{s.setsReady}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Ready pieces in the yard: one row per piece, one column per capacity, complete tanks at the bottom. */
function PieceBreakdown({ title, pieces, rows }: { title: string; pieces: TankItem[]; rows: SizeStock[] }) {
  const b = "border border-border";
  if (rows.length === 0) return null;
  return (
    <div className="bg-card border border-border rounded-lg overflow-hidden">
      <div className="px-3 py-2 border-b border-border bg-muted/20">
        <h3 className="text-sm font-bold">{title}</h3>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs border-collapse">
          <thead className="bg-muted/40 text-[10.5px] uppercase tracking-wider text-muted-foreground">
            <tr>
              <th className={`${b} px-3 py-2 text-left`}>Piece</th>
              <th className={`${b} px-3 py-2 text-center`}>Per tank</th>
              {rows.map((s) => (
                <th key={s.size} className={`${b} px-3 py-2 text-center normal-case whitespace-nowrap`}>
                  {s.size}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="font-mono">
            {pieces.map((p) => (
              <tr key={p} className="hover:bg-accent/5">
                <td className={`${b} px-3 py-1.5 font-sans font-medium`}>{PIECE_SHORT[p]}</td>
                <td className={`${b} px-3 py-1.5 text-center text-muted-foreground`}>{piecesPerSet(p, rows[0].litres)}</td>
                {rows.map((s) => {
                  const n = s.readyYard[p] || 0;
                  return (
                    <td key={s.size} className={`${b} px-3 py-1.5 text-center ${n > 0 ? "font-bold" : "text-muted-foreground"}`}>
                      {n}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
          <tfoot className="bg-muted/30 font-mono font-bold">
            <tr>
              <td colSpan={2} className={`${b} px-3 py-1.5 text-right font-sans`}>
                Complete tanks
              </td>
              {rows.map((s) => (
                <td key={s.size} className={`${b} px-3 py-1.5 text-center text-sm ${s.setsReady > 0 ? "text-emerald-600" : "text-muted-foreground"}`}>
                  {s.setsReady}
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}

function OrderDetail(props: {
  row: { order: TankSalesOrder; units: TankUnit[]; progress: TankOrderProgress };
  freeReady: Map<string, Partial<Record<TankItem, number>>>;
  busy: boolean;
  onCreateUnits: () => void;
  onAllocate: (size: string) => void;
  onOpenUnits: () => void;
}) {
  const { order, units, progress } = props.row;
  const sizes = [...new Set([...order.demand.map((d) => d.size_label), ...units.map((u) => u.size_label)])];
  const b = "border border-border";

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-x-4 text-xs">
        <span>
          Order received <strong className="font-mono">{order.orderDate ? order.orderDate.slice(0, 10) : "—"}</strong>
        </span>
        <span>
          Delivery date <strong className="font-mono">{order.deliveryDate ? order.deliveryDate.slice(0, 10) : "—"}</strong>
        </span>
        <span className="text-muted-foreground">Customer {order.customer || "—"}</span>
      </div>
      {order.demand.length === 0 && (
        <p className="text-xs text-muted-foreground">
          No tank lines were found on this sales order. Check that its items are Water Tank products with a capacity (e.g. "25 KL").
        </p>
      )}
      {sizes.map((size) => {
        const d = order.demand.find((x) => x.size_label === size);
        const litres = d?.capacity_litres || units.find((u) => u.size_label === size)?.capacity_litres || litresOfLabel(size);
        const f = orderSizeFigures(d, units, size, litres);
        const free = props.freeReady.get(size) || {};
        const pieces = [...new Set([...tankSetPieces(litres), ...units.filter((u) => u.size_label === size).map((u) => u.item)])];
        const plannedOf = (p: TankItem) =>
          units.filter((u) => u.size_label === size && u.item === p && u.stage === "Planned" && !u.element_id).length;
        const canGive = pieces.some((p) => (free[p] || 0) > 0 && plannedOf(p) > 0);
        return (
          <div key={size} className="bg-card border border-border rounded-md overflow-hidden">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-1.5 border-b border-border bg-muted/30 text-xs">
              <strong className="font-mono">{size}</strong>
              <span className="text-muted-foreground">
                {tankConstruction(litres)} · {piecesPerTank(litres)} pieces per tank
              </span>
              <span>
                Tanks ordered <strong className="font-mono">{f.sets}</strong>
              </span>
              <span>
                Dispatched <strong className="font-mono">{f.setsGone}</strong>
              </span>
              <span className="text-emerald-600">
                Ready to send <strong className="font-mono">{f.setsReady}</strong>
              </span>
              <span className={f.toCast > 0 ? "text-rose-600" : "text-muted-foreground"}>
                Pieces to cast <strong className="font-mono">{f.toCast}</strong>
              </span>
              {canGive && (
                <Button size="sm" variant="outline" className="ml-auto h-6 text-[11px]" disabled={props.busy} onClick={() => props.onAllocate(size)}>
                  Give from stock
                </Button>
              )}
            </div>
            <table className="w-full text-xs border-collapse">
              <thead className="text-[10.5px] uppercase tracking-wider text-muted-foreground bg-muted/10">
                <tr>
                  <th className={`${b} px-2 py-1 text-left`}>Piece</th>
                  <th className={`${b} px-2 py-1 text-center`}>Ordered</th>
                  {TANK_STAGE_GROUPS.map((s) => (
                    <th key={s} className={`${b} px-2 py-1 text-center`}>
                      {s}
                    </th>
                  ))}
                  <th className={`${b} px-2 py-1 text-center`}>Pending</th>
                  <th className={`${b} px-2 py-1 text-center`}>Free stock</th>
                </tr>
              </thead>
              <tbody className="font-mono">
                {pieces.map((p) => {
                  const list = units.filter((u) => u.size_label === size && u.item === p);
                  const sent = list.filter((u) => u.stage === "Dispatched" || u.stage === "Delivered").length;
                  const pending = Math.max(0, demandPieceQty(d, p) - sent);
                  return (
                    <tr key={p}>
                      <td className={`${b} px-2 py-1 font-sans`}>{p}</td>
                      <td className={`${b} px-2 py-1 text-center font-bold`}>{demandPieceQty(d, p)}</td>
                      {TANK_STAGE_GROUPS.map((s) => (
                        <td key={s} className={`${b} px-2 py-1 text-center`}>
                          {list.filter((u) => tankStageGroup(u.stage) === s).length || "·"}
                        </td>
                      ))}
                      <td className={`${b} px-2 py-1 text-center font-bold ${pending > 0 ? "text-rose-600" : "text-muted-foreground"}`}>
                        {pending || "—"}
                      </td>
                      <td className={`${b} px-2 py-1 text-center text-emerald-600`}>{free[p] || "·"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <TankByTank units={units.filter((u) => u.size_label === size)} litres={litres} />
          </div>
        );
      })}
      <div className="flex flex-wrap gap-2">
        {(progress === "Units to update" || (progress === "Cancelled" && units.length > 0)) && (
          <Button size="sm" variant="outline" className="h-7 text-[11px]" disabled={props.busy} onClick={props.onCreateUnits}>
            {progress === "Cancelled" ? "Release pieces (order cancelled)" : "Update pieces"}
          </Button>
        )}
        {units.length > 0 && (
          <Button size="sm" variant="ghost" className="h-7 text-[11px]" onClick={props.onOpenUnits}>
            Open pieces on Production & Yard
          </Button>
        )}
        <span className="text-[11px] text-muted-foreground self-center">
          Pending = ordered and not dispatched yet. Pieces follow the sales order: saving the order creates or releases them.
        </span>
      </div>
    </div>
  );
}

/** One row per tank of the order (T01, T02 …) and per slot (LW1 … MH1): the piece ID and where it is. */
function TankByTank({ units, litres }: { units: TankUnit[]; litres: number }) {
  const b = "border border-border";
  if (units.length === 0) return null;
  const order = tankSetPieces(litres);
  const slotKey = (u: TankUnit) => `${order.indexOf(u.item)}-${u.piece_no || 1}`;
  const slots = [...new Map(units.map((u) => [slotKey(u), { item: u.item, piece: u.piece_no || 1 }])).values()].sort(
    (a, z) => order.indexOf(a.item) - order.indexOf(z.item) || a.piece - z.piece
  );
  const rows = [...new Set(units.map((u) => u.tank_no || 0))].sort((a, z) => (a || 9999) - (z || 9999));
  const cell = (u: TankUnit) => {
    const fromStock = u.previous_serial?.startsWith("STK-");
    const st =
      u.stage === "Dispatched" || u.stage === "Delivered"
        ? "bg-slate-700 text-white"
        : isCastedStage(u.stage)
          ? "bg-emerald-600 text-white"
          : u.element_id
              ? "bg-sky-100 text-sky-800"
              : "text-muted-foreground";
    const label = u.stage === "Planned" ? (u.element_id ? "In prod." : "To load") : TANK_STAGE_LABEL[u.stage];
    return (
      <span
        title={`${u.serial_no}${fromStock ? ` (from stock ${u.previous_serial})` : ""}`}
        className={`inline-block min-w-14 px-1 py-0.5 rounded text-[10px] ${st}`}
      >
        {label}
        {fromStock ? " ·S" : ""}
      </span>
    );
  };
  return (
    <div className="border-t border-border">
      <div className="px-3 py-1 text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground bg-muted/10">
        Tank by tank · hover a cell for the piece ID · S = given from stock
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-xs border-collapse">
          <thead className="text-[10.5px] text-muted-foreground">
            <tr>
              <th className={`${b} px-2 py-1 text-left`}>Tank</th>
              {slots.map((sl) => (
                <th key={`${sl.item}-${sl.piece}`} className={`${b} px-2 py-1 text-center font-mono`}>
                  {pieceSlotLabel(sl.item, sl.piece)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((t) => (
              <tr key={t}>
                <td className={`${b} px-2 py-1 font-mono font-bold`}>{tankNoLabel(t || null)}</td>
                {slots.map((sl) => {
                  const list = units.filter((u) => (u.tank_no || 0) === t && u.item === sl.item && (u.piece_no || 1) === sl.piece);
                  return (
                    <td key={`${sl.item}-${sl.piece}`} className={`${b} px-1 py-1 text-center`}>
                      {list.length ? list.map((u) => <div key={u.id}>{cell(u)}</div>) : <span className="text-muted-foreground">·</span>}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
