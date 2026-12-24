import { supabase } from "@/integrations/supabase/client";
import { reportLoadError } from "@/lib/db-errors";
import { detectSalesOrderDivision, parseOrderRemarksMeta } from "@/lib/division-routing";
import { buildTankAssemblyPieces } from "@/lib/product-library";

export interface TankStockCapacityRow {
  capacity: string;
  capacityLitres: number;
  baseInYard: number;
  roofInYard: number;
  completeSetsAvailable: number;
  reservedSets: number;
  freeSets: number;
  status: "In Stock" | "Low Stock" | "Out of Stock" | "Imbalance";
}

export interface TankOrderSummary {
  orderNo: string;
  workOrderId?: string;
  clientName: string;
  capacity: string;
  totalElements: number;
  castedElements: number;
  dispatchedElements: number;
  bodyReadyCount: number;
  coverSlabReadyCount: number;
  orderedSets: number;
  readySets: number;
  status: "Ready for Dispatch" | "In Production" | "Planned" | "Dispatched";
  elements: any[];
  orderDate?: string;
  deliveryDate?: string;
  daysRemaining?: number | null;
  deliveryRisk?: "Overdue" | "At Risk" | "On Track" | "No Date";
  deliveryScope?: string;
}

export interface TanksDivisionOverview {
  activeOrdersCount: number;
  pendingProductionOrdersCount: number;
  inProductionOrdersCount: number;
  overdueOrAtRiskCount: number;
  deliveredLastMonthCount: number;
  deliveredAllTimeCount: number;
  deliveredAllTimeLitres: number;
  totalPhysicalStockSets: number;
  totalFreeStockSets: number;
  capacityMatrix: TankStockCapacityRow[];
  activeOrders: TankOrderSummary[];
  freeStockElements: any[];
  allElements?: any[];
  allDeliveries?: any[];
  recentDeliveries: any[];
}

export const STANDARD_TANK_CAPACITIES = [
  { key: "6KL", label: "6.0 KL", litres: 6000 },
  { key: "10.5KL", label: "10.5 KL", litres: 10500 },
  { key: "12.5KL", label: "12.5 KL", litres: 12500 },
  { key: "15KL", label: "15.0 KL", litres: 15000 },
  { key: "20KL", label: "20.0 KL", litres: 20000 },
  { key: "21KL", label: "21.0 KL", litres: 21000 },
  { key: "25KL", label: "25.0 KL", litres: 25000 },
  { key: "30KL", label: "30.0 KL", litres: 30000 },
  { key: "45KL", label: "45.0 KL", litres: 45000 },
  { key: "50KL", label: "50.0 KL", litres: 50000 },
];

/**
 * Ensures PR-TANKS project exists in Supabase project_master
 */
export async function ensureTanksDivisionProject(): Promise<{ id?: string; project_code: string; project_name: string } | null> {
  try {
    const { data } = await supabase
      .from("project_master")
      .select("id, project_code, project_name")
      .eq("project_code", "PR-TANKS")
      .maybeSingle();

    if (data) return data;

    const { data: inserted } = await supabase
      .from("project_master")
      .insert([
        {
          project_code: "PR-TANKS",
          project_name: "Precast Tanks Division",
          factory_costcentre: "Water Tank-Factory",
          site_costcentre: "Water Tank-Site",
          status: "Active",
        },
      ])
      .select("id, project_code, project_name")
      .maybeSingle();

    return inserted || { project_code: "PR-TANKS", project_name: "Precast Tanks Division" };
  } catch (err) {
    console.warn("Notice ensuring PR-TANKS division:", err);
    return { project_code: "PR-TANKS", project_name: "Precast Tanks Division" };
  }
}

/**
 * Previously linked tank sales orders to PR-TANKS and created tank pieces in
 * project_elements, including hard-coded test orders 93, 94 and 96, every time
 * a page was opened. Removed: tank and cover slab units now live in the
 * tank_units table and are created explicitly (see src/lib/tank-units.ts).
 * Kept as a no-op so existing callers (Sales Orders, Project Master, Planning,
 * Tank Division) keep working without writing anything.
 */
export async function syncTankSalesOrdersToTanksDivision(): Promise<{ updatedCount: number }> {
  return { updatedCount: 0 };
}

/**
 * Generate a unique element mark combining Order No / Stock code
 */
export function generateTankElementMark({
  orderNo,
  capacity,
  component,
  index = 1,
}: {
  orderNo?: string;
  capacity?: string;
  component: "BASE" | "ROOF" | "WALL" | "MHCOVER";
  index?: number;
}): string {
  const isStock = !orderNo || orderNo.trim().toUpperCase() === "STOCK";
  const cleanOrder = (orderNo || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
  const cleanCap = (capacity || "6KL").toUpperCase().replace(/[^A-Z0-9.]/g, "");
  const seqStr = String(index).padStart(2, "0");

  if (isStock) {
    return `TNK-STK-${cleanCap}-${component}-${seqStr}`;
  }
  return `TNK-${cleanOrder}-${component}-${seqStr}`;
}

/**
 * Detect capacity string from element data
 */
export function extractTankCapacity(el: any): string {
  const mark = String(el.mark || "").toUpperCase();
  const subType = String(el.sub_type || "").toUpperCase();
  const name = String(el.name || "").toUpperCase();
  const mouldData = el.mould_data || {};
  const explicitCap = mouldData.capacity || mouldData.info?.capacity || "";
  if (explicitCap) return String(explicitCap).toUpperCase();

  for (const cap of STANDARD_TANK_CAPACITIES) {
    if (mark.includes(cap.key) || subType.includes(cap.key) || name.includes(cap.key) || name.includes(cap.label.toUpperCase())) {
      return cap.label;
    }
  }

  // Fallback estimation by volume (water tank body volume)
  const vol = Number(el.volume || mouldData.info?.volume || 0);
  if (vol >= 3.5) return "50.0 KL";
  if (vol >= 3.0) return "45.0 KL";
  if (vol >= 2.4) return "30.0 KL";
  if (vol >= 2.0) return "25.0 KL";
  if (vol >= 1.6) return "20.0 KL";
  if (vol >= 1.3) return "15.0 KL";
  if (vol >= 1.1) return "12.5 KL";
  if (vol >= 0.9) return "10.5 KL";
  if (vol > 0) return "6.0 KL";

  return "6.0 KL";
}

/**
 * Classify whether an element is Base, Cover Slab, Wall, or Manhole Cover
 */
export function extractTankComponentType(el: any): "Base" | "Cover Slab" | "Wall" | "Manhole Cover" {
  const mark = String(el.mark || "").toUpperCase();
  const type = String(el.type || "").toUpperCase();
  const name = String(el.name || "").toUpperCase();
  const subType = String(el.sub_type || "").toUpperCase();

  if (
    mark.includes("MHCOVER") ||
    mark.includes("TK-MH") ||
    mark.includes("SS-01") ||
    mark.includes("SS01") ||
    type.includes("MANHOLE") ||
    name.includes("MANHOLE COVER") ||
    subType.includes("MANHOLE")
  ) {
    return "Manhole Cover";
  }
  if (mark.includes("ROOF") || mark.includes("COVER") || mark.includes("SS-02") || type.includes("COVER") || name.includes("COVER")) {
    return "Cover Slab";
  }
  if (mark.includes("WALL") || mark.includes("PW0") || mark.includes("PW-0") || type.includes("WALL")) {
    return "Wall";
  }
  return "Base";
}

/**
 * Comprehensive Overview calculation for Tanks Division
 */
export async function fetchTanksDivisionOverview(): Promise<TanksDivisionOverview> {

  // 1. Fetch all elements associated with PR-TANKS or tank identifiers
  let elementsList: any[] = [];
  try {
    const { data, error } = await supabase
      .from("project_elements" as any)
      .select("*")
      .or("project_code.eq.PR-TANKS,project_code.ilike.%TANK%,mark.ilike.TNK%,type.ilike.%Tank%,sub_type.ilike.%Tank%")
      .order("created_at", { ascending: false });

    if (!error && data) {
      elementsList = data;
    }
  } catch (err) {
    console.warn("fetchTanksDivisionOverview error:", err);
  }

  // 2. Fetch delivery challans for tanks to calculate last month and all-time deliveries
  let deliveries: any[] = [];
  try {
    const { data: dcData } = await supabase
      .from("delivery_challans" as any)
      .select("*")
      .or("project_code.eq.PR-TANKS,project_code.ilike.%TANK%,project_name.ilike.%Tank%")
      .order("dc_date", { ascending: false });

    if (dcData) deliveries = dcData;
  } catch {}

  // Date boundaries for Last Month calculation
  const now = new Date();
  const firstDayThisMonth = new Date(now.getFullYear(), now.getMonth(), 1);
  const firstDayLastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const lastDayLastMonth = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59);

  let deliveredLastMonthCount = 0;
  let deliveredAllTimeCount = 0;
  let deliveredAllTimeLitres = 0;

  deliveries.forEach((dc) => {
    const dcDate = new Date(dc.dc_date || dc.created_at);
    const isLastMonth = dcDate >= firstDayLastMonth && dcDate <= lastDayLastMonth;
    const isCompleted = String(dc.status || "").toLowerCase().includes("deliver") || String(dc.status || "").toLowerCase().includes("dispatch");

    if (isCompleted) {
      const items = Array.isArray(dc.items) ? dc.items : [];
      let tankUnitsInDc = items.filter((it: any) => {
        const desc = String(it.description || it.mark || "").toUpperCase();
        return desc.includes("BASE") || desc.includes("TANK") || desc.includes("TNK");
      }).length;
      if (tankUnitsInDc === 0) tankUnitsInDc = dc.total_elements ? Math.max(1, Math.floor(dc.total_elements / 2)) : 1;

      deliveredAllTimeCount += tankUnitsInDc;
      if (isLastMonth) deliveredLastMonthCount += tankUnitsInDc;
    }
  });

  // Also include elements whose status is "Dispatched" or "Delivered"
  const dispatchedElements = elementsList.filter((e) => {
    const st = String(e.status || "").toLowerCase();
    return st === "dispatched" || st === "delivered";
  });
  const dispatchedBaseCount = dispatchedElements.filter((e) => extractTankComponentType(e) === "Base").length;
  deliveredAllTimeCount = Math.max(deliveredAllTimeCount, dispatchedBaseCount);

  // 3. Build Capacity Matrix (Stock in Hand)
  const capacityMap: Record<string, { bases: number; roofs: number; reservedBases: number; reservedRoofs: number }> = {};
  STANDARD_TANK_CAPACITIES.forEach((c) => {
    capacityMap[c.label] = { bases: 0, roofs: 0, reservedBases: 0, reservedRoofs: 0 };
  });

  // Group active orders & free stock
  const ordersMap: Record<string, TankOrderSummary> = {};
  const freeStockElements: any[] = [];

  elementsList.forEach((el) => {
    const capLabel = extractTankCapacity(el);
    if (!capacityMap[capLabel]) {
      capacityMap[capLabel] = { bases: 0, roofs: 0, reservedBases: 0, reservedRoofs: 0 };
    }

    const comp = extractTankComponentType(el);
    const st = String(el.status || "").toLowerCase();
    const isDispatched = st === "dispatched" || st === "delivered";
    const isReadyInYard = st === "casted" || st === "yard" || st === "demoulded";
    const isInYard = !isDispatched;
    const orderNo = (el.wo || "").trim();
    const isStock = !orderNo || orderNo.toUpperCase() === "STOCK" || orderNo.toUpperCase() === "FREE_STOCK";

    if (isInYard) {
      if (comp === "Base") {
        capacityMap[capLabel].bases += 1;
        if (!isStock) capacityMap[capLabel].reservedBases += 1;
      } else if (comp === "Cover Slab") {
        capacityMap[capLabel].roofs += 1;
        if (!isStock) capacityMap[capLabel].reservedRoofs += 1;
      }
    }

    if (isStock && !isDispatched) {
      freeStockElements.push(el);
    }

    // Build Order Summary (if orderNo exists and not generic stock)
    if (!isStock) {
      if (!ordersMap[orderNo]) {
        const clientName = el.mould_data?.client_name || el.mould_data?.info?.client || el.project_name || `Customer Order`;
        ordersMap[orderNo] = {
          orderNo,
          clientName,
          capacity: capLabel,
          totalElements: 0,
          castedElements: 0,
          dispatchedElements: 0,
          bodyReadyCount: 0,
          coverSlabReadyCount: 0,
          orderedSets: 0,
          readySets: 0,
          status: "Planned",
          elements: [],
          orderDate: el.created_at,
        };
      }
      ordersMap[orderNo].elements.push(el);
      ordersMap[orderNo].totalElements += 1;
      if (isReadyInYard) {
        ordersMap[orderNo].castedElements += 1;
        if (comp === "Base") ordersMap[orderNo].bodyReadyCount += 1;
        if (comp === "Cover Slab") ordersMap[orderNo].coverSlabReadyCount += 1;
      }
      if (isDispatched) {
        ordersMap[orderNo].dispatchedElements += 1;
      }
    }
  });

  // Also fetch live Tank Sales Orders from work_orders to enrich client names, delivery dates & active order list
  try {
    // Read only: opening the page must not create or change anything
    const { data: prTanksProj } = await (supabase as any)
      .from("project_master")
      .select("id, project_code, project_name")
      .eq("project_code", "PR-TANKS")
      .maybeSingle();
    const { data: dbTankOrders, error: tankOrdersError } = await (supabase as any)
      .from("work_orders")
      .select("id, wo_number, project_id, valid_from, valid_to, status, created_at, remarks, invoice_to, client:contractor_id(company_name), lines:work_order_lines(work_type_name, description, estimated_qty)")
      .or("wo_type.eq.Sales Order,wo_type.eq.sales_order,wo_type.ilike.%sales%");

    if (tankOrdersError) reportLoadError("tank sales orders", tankOrdersError);
    if (Array.isArray(dbTankOrders)) {
      dbTankOrders.forEach((order: any) => {
        const woNo = String(order.wo_number || "").trim();
        if (!woNo) return;
        const meta: any = parseOrderRemarksMeta(order.remarks);
        const det = detectSalesOrderDivision({
          elements: meta.elements,
          items: meta.items,
          lines: order.lines,
          remarks: meta.userRemarks,
        });
        const isTank =
          det.divisionCode === "PR-TANKS" ||
          (prTanksProj?.id && order.project_id === prTanksProj.id);
        if (!isTank) return;

        const foundKey = Object.keys(ordersMap).find((k) => k === woNo || k === `SO-${woNo}`);
        const clientName = meta.clientName || order.client?.company_name || "Customer";
        const deliveryDate = order.valid_to || meta.delivery_date || meta.expected_delivery_date || undefined;
        const deliveryScope = meta.quotation_type || meta.delivery_scope || undefined;
        if (foundKey) {
          ordersMap[foundKey].workOrderId = order.id;
          ordersMap[foundKey].clientName = clientName;
          if (order.valid_from) ordersMap[foundKey].orderDate = order.valid_from;
          if (deliveryDate) ordersMap[foundKey].deliveryDate = deliveryDate;
          if (deliveryScope) ordersMap[foundKey].deliveryScope = deliveryScope;
        } else {
          const lineQty = Array.isArray(order.lines)
            ? order.lines.reduce((s: number, l: any) => s + Math.max(1, Number(l.estimated_qty || 1)), 0)
            : 1;
          ordersMap[woNo] = {
            orderNo: woNo,
            workOrderId: order.id,
            clientName,
            capacity: extractTankCapacity({ name: meta.elements?.[0]?.product_name || order.lines?.[0]?.work_type_name || "" }),
            totalElements: lineQty * 2,
            castedElements: 0,
            dispatchedElements: 0,
            bodyReadyCount: 0,
            coverSlabReadyCount: 0,
            orderedSets: lineQty,
            readySets: 0,
            status: "Planned",
            elements: [],
            orderDate: order.valid_from || order.created_at?.slice(0, 10),
            deliveryDate,
            deliveryScope,
          };
        }
      });
    }
  } catch {}

  // Finalize order statuses & delivery risk
  const todayMid = new Date();
  todayMid.setHours(0, 0, 0, 0);

  const activeOrders: TankOrderSummary[] = Object.values(ordersMap)
    .map((ord) => {
      const hasInProd = ord.elements.some((e: any) => String(e.status || "").toLowerCase() === "in production");
      let status: TankOrderSummary["status"] = "Planned";
      if (ord.dispatchedElements === ord.totalElements && ord.totalElements > 0) {
        status = "Dispatched";
      } else if (ord.castedElements === ord.totalElements && ord.totalElements > 0) {
        status = "Ready for Dispatch";
      } else if (ord.castedElements > 0 || hasInProd) {
        status = "In Production";
      }

      const orderedSets = ord.orderedSets > 0 ? ord.orderedSets : Math.max(1, Math.round((ord.totalElements || 2) / 2));
      const readySets = Math.min(ord.bodyReadyCount || 0, ord.coverSlabReadyCount || 0);

      let daysRemaining: number | null = null;
      let deliveryRisk: TankOrderSummary["deliveryRisk"] = "No Date";
      if (ord.deliveryDate) {
        const dDate = new Date(ord.deliveryDate);
        if (!isNaN(dDate.getTime())) {
          dDate.setHours(0, 0, 0, 0);
          daysRemaining = Math.round((dDate.getTime() - todayMid.getTime()) / 86400000);
          if (status === "Dispatched") {
            deliveryRisk = "On Track";
          } else if (daysRemaining < 0) {
            deliveryRisk = "Overdue";
          } else if (daysRemaining <= 3 && status !== "Ready for Dispatch") {
            deliveryRisk = "At Risk";
          } else {
            deliveryRisk = "On Track";
          }
        }
      }

      return { ...ord, status, orderedSets, readySets, daysRemaining, deliveryRisk };
    })
    .filter((ord) => ord.status !== "Dispatched"); // Active orders only

  const pendingProductionOrdersCount = activeOrders.filter((o) => o.status === "Planned").length;
  const inProductionOrdersCount = activeOrders.filter((o) => o.status === "In Production").length;
  const overdueOrAtRiskCount = activeOrders.filter((o) => o.deliveryRisk === "Overdue" || o.deliveryRisk === "At Risk").length;

  // Build matrix rows
  let totalPhysicalStockSets = 0;
  let totalFreeStockSets = 0;

  const capacityMatrix: TankStockCapacityRow[] = STANDARD_TANK_CAPACITIES.map((c) => {
    const stats = capacityMap[c.label] || { bases: 0, roofs: 0, reservedBases: 0, reservedRoofs: 0 };
    const completeSets = Math.min(stats.bases, stats.roofs);
    const reservedSets = Math.min(stats.reservedBases, stats.reservedRoofs);
    const freeSets = Math.max(0, completeSets - reservedSets);

    totalPhysicalStockSets += completeSets;
    totalFreeStockSets += freeSets;

    let status: TankStockCapacityRow["status"] = "In Stock";
    if (completeSets === 0) {
      status = "Out of Stock";
    } else if (stats.bases !== stats.roofs) {
      status = "Imbalance";
    } else if (freeSets === 0) {
      status = "Low Stock";
    }

    return {
      capacity: c.label,
      capacityLitres: c.litres,
      baseInYard: stats.bases,
      roofInYard: stats.roofs,
      completeSetsAvailable: completeSets,
      reservedSets,
      freeSets,
      status,
    };
  });

  return {
    activeOrdersCount: activeOrders.length,
    pendingProductionOrdersCount,
    inProductionOrdersCount,
    overdueOrAtRiskCount,
    deliveredLastMonthCount,
    deliveredAllTimeCount,
    deliveredAllTimeLitres,
    totalPhysicalStockSets,
    totalFreeStockSets,
    capacityMatrix,
    activeOrders,
    freeStockElements,
    allElements: elementsList,
    allDeliveries: deliveries,
    recentDeliveries: deliveries.slice(0, 10),
  };
}

/**
 * Create standard Make-to-Stock tank sets (Tank Body + Cover Slab) without an enquiry/order
 */
export async function createStandardTankStock({
  capacity,
  setsCount,
  initialStatus = "Yard",
}: {
  capacity: string;
  setsCount: number;
  initialStatus?: "Planned" | "In Production" | "Yard";
}): Promise<{ createdCount: number }> {
  const proj = await ensureTanksDivisionProject();
  const count = Math.max(1, Math.min(50, Math.round(setsCount)));
  const capCode = capacity.replace(/\s+/g, "").toUpperCase();
  const stamp = Date.now().toString().slice(-4);
  const rows: any[] = [];

  for (let i = 1; i <= count; i++) {
    const seq = `${stamp}${i}`;
    rows.push({
      project_id: proj?.id || null,
      project_code: "PR-TANKS",
      project_name: proj?.project_name || "Precast Tanks Division",
      mark: `TNK-${capCode}-STK-B${seq}`,
      type: `Precast Water Tank (${capacity}) - Body`,
      sub_type: "Tank Body",
      wo: "FREE_STOCK",
      status: initialStatus,
      mould_data: {
        capacity,
        component: "Base",
        stock_type: "FREE_STOCK",
      },
    });
    rows.push({
      project_id: proj?.id || null,
      project_code: "PR-TANKS",
      project_name: proj?.project_name || "Precast Tanks Division",
      mark: `TNK-${capCode}-STK-C${seq}`,
      type: `Precast Water Tank (${capacity}) - Cover Slab`,
      sub_type: "Cover Slab",
      wo: "FREE_STOCK",
      status: initialStatus,
      mould_data: {
        capacity,
        component: "Cover Slab",
        stock_type: "FREE_STOCK",
      },
    });
  }

  const { error } = await supabase.from("project_elements" as any).insert(rows);
  if (error) throw error;
  return { createdCount: rows.length };
}

/**
 * Partial or full merge of Free Standard Stock sets (Body + Cover Slab) into a customer Sales Order
 */
export async function mergeFreeStockToOrder({
  orderNo,
  capacity,
  setsToMerge,
  freeStockElements,
  existingOrderElements = [],
}: {
  orderNo: string;
  capacity: string;
  setsToMerge: number;
  freeStockElements: any[];
  existingOrderElements?: any[];
}): Promise<{ mergedSets: number }> {
  const matching = freeStockElements.filter((el) => {
    const cap = extractTankCapacity(el);
    const st = String(el.status || "").toLowerCase();
    return cap === capacity && ["casted", "yard", "demoulded"].includes(st);
  });

  const bases = matching.filter((el) => extractTankComponentType(el) === "Base");
  const roofs = matching.filter((el) => extractTankComponentType(el) === "Cover Slab");
  const availableSets = Math.min(bases.length, roofs.length);
  const actualMerge = Math.min(Math.max(1, setsToMerge), availableSets);

  if (actualMerge <= 0) {
    throw new Error(`No ready Free Stock sets available for ${capacity}`);
  }

  const idsToAllocate = [
    ...bases.slice(0, actualMerge).map((b) => b.id),
    ...roofs.slice(0, actualMerge).map((r) => r.id),
  ];

  const { error } = await supabase
    .from("project_elements" as any)
    .update({
      wo: orderNo,
      project_code: "PR-TANKS",
      status: "Yard",
    })
    .in("id", idsToAllocate);
  if (error) throw error;

  // Remove matching number of Planned placeholder elements from this order so total ordered qty stays accurate
  const plannedBases = existingOrderElements.filter(
    (e) => extractTankComponentType(e) === "Base" && String(e.status || "").toLowerCase() === "planned",
  );
  const plannedRoofs = existingOrderElements.filter(
    (e) => extractTankComponentType(e) === "Cover Slab" && String(e.status || "").toLowerCase() === "planned",
  );
  const placeholderIdsToRemove = [
    ...plannedBases.slice(0, actualMerge).map((b) => b.id),
    ...plannedRoofs.slice(0, actualMerge).map((r) => r.id),
  ].filter(Boolean);

  if (placeholderIdsToRemove.length > 0) {
    await supabase.from("project_elements" as any).delete().in("id", placeholderIdsToRemove);
  }

  return { mergedSets: actualMerge };
}

/**
 * Update Tank Body / Cover Slab / Whole Set stage and auto-sync Sales Order status on Dispatch/Delivery
 */
export async function updateTankOrderElementsStage({
  elementIds,
  newStatus,
  orderNo,
  workOrderId,
}: {
  elementIds: string[];
  newStatus: "Planned" | "In Production" | "Yard" | "Dispatched" | "Delivered";
  orderNo?: string;
  workOrderId?: string;
}): Promise<{ success: boolean }> {
  if (!elementIds || elementIds.length === 0) return { success: true };

  const { error } = await supabase
    .from("project_elements" as any)
    .update({ status: newStatus })
    .in("id", elementIds);
  if (error) throw error;

  // Auto-update Sales Order status if all elements for this order are Dispatched/Delivered
  if (orderNo && (newStatus === "Dispatched" || newStatus === "Delivered")) {
    const { data: remaining } = await supabase
      .from("project_elements" as any)
      .select("id, status")
      .eq("wo", orderNo);

    if (Array.isArray(remaining) && remaining.length > 0) {
      const allDone = remaining.every((el: any) =>
        ["dispatched", "delivered"].includes(String(el.status || "").toLowerCase()),
      );
      if (allDone) {
        if (workOrderId) {
          await (supabase as any).from("work_orders").update({ status: newStatus }).eq("id", workOrderId);
        } else {
          await (supabase as any).from("work_orders").update({ status: newStatus }).eq("wo_number", orderNo);
        }
      }
    }
  }

  return { success: true };
}

/**
 * Allocate stock element(s) to a customer sales order
 */
export async function allocateStockToOrder({
  elementIds,
  orderNo,
  clientName,
}: {
  elementIds: string[];
  orderNo: string;
  clientName?: string;
}): Promise<{ success: boolean }> {
  if (!elementIds || elementIds.length === 0) {
    throw new Error("No elements selected for allocation");
  }

  for (const id of elementIds) {
    const { error } = await supabase
      .from("project_elements" as any)
      .update({
        wo: orderNo,
        project_code: "PR-TANKS",
      })
      .eq("id", id);

    if (error) throw error;
  }

  return { success: true };
}
