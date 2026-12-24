import React, { useState, useMemo } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  ChevronDown,
  ChevronRight,
  Search,
  ChevronsDownUp,
  ChevronsUpDown,
  Layers,
  ListOrdered,
  History,
  FileText,
  Boxes,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type {
  InventoryTransaction,
  InventoryRawMaterial,
  InventoryLocationStock,
  InventoryMaterialIssue,
  InventoryStockTransfer,
  InventoryStockAdjustment,
  InventoryStockReturn,
} from "@/lib/inventory-service";
import type { GoodsReceivedNote } from "@/lib/purchase-module-types";
import type { InventoryVoucherDoc } from "@/components/inventory/InventoryVoucherPdfViewer";

function fmtDateTime(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

function fmtQty(val: number): string {
  const n = Number(val) || 0;
  if (Math.abs(n) < 0.00001) return "0";
  return n % 1 === 0
    ? n.toLocaleString("en-IN")
    : n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 4 });
}

export interface StockLedgerTabProps {
  transactions: InventoryTransaction[];
  materials: InventoryRawMaterial[];
  locationStocks?: InventoryLocationStock[];
  selectedLocation: string;
  loading?: boolean;
  onViewGrn: (grn: GoodsReceivedNote) => void;
  onViewVoucher: (doc: InventoryVoucherDoc) => void;
  purchaseGrns: GoodsReceivedNote[];
  materialIssues: InventoryMaterialIssue[];
  stockTransfers: InventoryStockTransfer[];
  stockAdjustments: InventoryStockAdjustment[];
  stockReturns: InventoryStockReturn[];
  getEffectiveStock?: (m: InventoryRawMaterial) => number;
}

export function StockLedgerTab({
  transactions,
  materials,
  selectedLocation,
  loading = false,
  onViewGrn,
  onViewVoucher,
  purchaseGrns,
  materialIssues,
  stockTransfers,
  stockAdjustments,
  stockReturns,
  getEffectiveStock,
}: StockLedgerTabProps) {
  // View mode: "grouped" (default) or "flat"
  const [viewMode, setViewMode] = useState<"grouped" | "flat">("grouped");

  // Filters
  const [typeFilter, setTypeFilter] = useState<string>("All");
  const [materialFilter, setMaterialFilter] = useState<string>("All");
  const [search, setSearch] = useState<string>("");

  // Collapsed state per material group (key: materialId or materialName)
  const [collapsedMap, setCollapsedMap] = useState<Record<string, boolean>>({});

  // Helper to resolve GRN document
  const findGrnForTransaction = (t: InventoryTransaction): GoodsReceivedNote | null => {
    if (t.reference_type !== "GRN") return null;
    const refId = (t.reference_id || "").trim();
    const refNo = (t.reference_no || "").trim();
    return (
      purchaseGrns.find(
        (g) =>
          (refId && (g.id === refId || g.grn_number === refId)) ||
          (refNo && (g.grn_number === refNo || g.id === refNo))
      ) || null
    );
  };

  // Helper to resolve operational voucher document
  const findVoucherForTransaction = (t: InventoryTransaction): InventoryVoucherDoc | null => {
    const refNo = (t.reference_no || "").trim();
    const refId = (t.reference_id || "").trim();
    if (t.reference_type === "MATERIAL_ISSUE" || refNo.startsWith("ISS/")) {
      const m = materialIssues.find((x) => x.id === refId || x.issue_no === refNo);
      return m ? { kind: "ISSUE", data: m } : null;
    }
    if (t.reference_type === "STOCK_TRANSFER" || refNo.startsWith("TRF/")) {
      const m = stockTransfers.find((x) => x.id === refId || x.transfer_no === refNo);
      return m ? { kind: "TRANSFER", data: m } : null;
    }
    if (t.reference_type === "STOCK_ADJUSTMENT" || refNo.startsWith("ADJ/")) {
      const m = stockAdjustments.find((x) => x.id === refId || x.adjustment_no === refNo);
      return m ? { kind: "ADJUSTMENT", data: m } : null;
    }
    if (t.reference_type === "STOCK_RETURN" || refNo.startsWith("RET/")) {
      const m = stockReturns.find((x) => x.id === refId || x.return_no === refNo);
      return m ? { kind: "RETURN", data: m } : null;
    }
    return null;
  };

  // Transaction badge renderer
  const renderTxBadge = (type: InventoryTransaction["transaction_type"]) => {
    switch (type) {
      case "GRN_RECEIPT":
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold mono uppercase tracking-wider bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30">
            GRN Pass Receipt
          </span>
        );
      case "GRN_REVERSAL":
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold mono uppercase tracking-wider bg-rose-500/10 text-rose-700 dark:text-rose-400 border border-rose-500/30">
            GRN Reversal
          </span>
        );
      case "CASTING_ISSUE":
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold mono uppercase tracking-wider bg-amber-500/10 text-amber-700 dark:text-amber-400 border border-amber-500/30">
            Casting Issue
          </span>
        );
      case "PRODUCTION_ISSUE":
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold mono uppercase tracking-wider bg-orange-500/10 text-orange-700 dark:text-orange-400 border border-orange-500/30">
            Production Issue
          </span>
        );
      case "TRANSFER_OUT":
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold mono uppercase tracking-wider bg-purple-500/10 text-purple-700 dark:text-purple-400 border border-purple-500/30">
            Transfer Out
          </span>
        );
      case "TRANSFER_IN":
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold mono uppercase tracking-wider bg-indigo-500/10 text-indigo-700 dark:text-indigo-400 border border-indigo-500/30">
            Transfer In
          </span>
        );
      case "ADJUSTMENT_ADD":
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold mono uppercase tracking-wider bg-teal-500/10 text-teal-700 dark:text-teal-400 border border-teal-500/30">
            Adjustment (+)
          </span>
        );
      case "ADJUSTMENT_DEDUCT":
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold mono uppercase tracking-wider bg-rose-500/10 text-rose-700 dark:text-rose-400 border border-rose-500/30">
            Adjustment (-)
          </span>
        );
      case "RETURN_TO_VENDOR":
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold mono uppercase tracking-wider bg-red-500/10 text-red-700 dark:text-red-400 border border-red-500/30">
            Vendor Return
          </span>
        );
      case "RETURN_FROM_PRODUCTION":
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold mono uppercase tracking-wider bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30">
            Prod Return
          </span>
        );
      case "OPENING_STOCK":
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold mono uppercase tracking-wider bg-slate-500/10 text-slate-700 dark:text-slate-300 border border-slate-500/30">
            Opening Stock
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold mono uppercase tracking-wider bg-blue-500/10 text-blue-700 dark:text-blue-400 border border-blue-500/30">
            Manual Adj
          </span>
        );
    }
  };

  // Distinct materials that appear in the transactions list
  const availableMaterialNames = useMemo(() => {
    const set = new Set<string>();
    transactions.forEach((t) => {
      if (t.material_name && t.material_name.trim()) set.add(t.material_name.trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [transactions]);

  // Filter transactions
  const filteredList = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions.filter((t) => {
      if (typeFilter !== "All" && t.transaction_type !== typeFilter) return false;
      if (materialFilter !== "All" && t.material_name !== materialFilter) return false;
      if (q) {
        const hit =
          (t.material_name || "").toLowerCase().includes(q) ||
          (t.reference_no || "").toLowerCase().includes(q) ||
          (t.location_name || "").toLowerCase().includes(q) ||
          (t.notes || "").toLowerCase().includes(q) ||
          (t.project_code || "").toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [transactions, typeFilter, materialFilter, search]);

  // Group filtered transactions by material
  const materialGroups = useMemo(() => {
    const map = new Map<
      string,
      {
        materialId: string;
        materialName: string;
        category: string;
        uom: string;
        currentStock: number;
        totalInward: number;
        totalOutward: number;
        netDelta: number;
        latestTs: number;
        transactions: InventoryTransaction[];
      }
    >();

    filteredList.forEach((t) => {
      const mat =
        materials.find((m) => m.id === t.material_id) ||
        materials.find((m) => m.material_name.toLowerCase() === (t.material_name || "").toLowerCase());

      const groupKey = mat?.id || t.material_id || t.material_name || "Unknown";
      const existing = map.get(groupKey);

      const delta = Number(t.quantity_delta) || 0;
      const ts = new Date(t.created_at || 0).getTime() || 0;

      if (!existing) {
        const effStock = mat
          ? getEffectiveStock
            ? getEffectiveStock(mat)
            : Number(mat.current_stock) || 0
          : Number(t.balance_after) || 0;

        map.set(groupKey, {
          materialId: mat?.id || t.material_id || groupKey,
          materialName: mat?.material_name || t.material_name || "Material",
          category: mat?.category || "Other",
          uom: mat?.uom || t.uom || "Nos",
          currentStock: effStock,
          totalInward: delta > 0 ? delta : 0,
          totalOutward: delta < 0 ? Math.abs(delta) : 0,
          netDelta: delta,
          latestTs: ts,
          transactions: [t],
        });
      } else {
        if (delta > 0) existing.totalInward += delta;
        if (delta < 0) existing.totalOutward += Math.abs(delta);
        existing.netDelta += delta;
        if (ts > existing.latestTs) existing.latestTs = ts;
        existing.transactions.push(t);
      }
    });

    // Sort groups by latest transaction timestamp descending (most recently active materials on top)
    const list = Array.from(map.values());
    list.sort((a, b) => b.latestTs - a.latestTs);

    // Ensure each group's transactions are ordered newest first
    list.forEach((g) => {
      g.transactions.sort((ta, tb) => {
        const da = new Date(ta.created_at || 0).getTime();
        const db = new Date(tb.created_at || 0).getTime();
        return db - da;
      });
    });

    return list;
  }, [filteredList, materials, getEffectiveStock]);

  // Expand / Collapse all controls
  const toggleGroup = (key: string) => {
    setCollapsedMap((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const expandAll = () => setCollapsedMap({});
  const collapseAll = () => {
    const all: Record<string, boolean> = {};
    materialGroups.forEach((g) => {
      all[g.materialId] = true;
    });
    setCollapsedMap(all);
  };

  return (
    <div className="space-y-3">
      {/* TOOLBAR */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 bg-muted/20 px-3 py-2.5 rounded-sm border border-border">
        <div className="flex items-center gap-2 flex-wrap">
          {/* Movement Type Filter */}
          <div className="flex items-center gap-1.5">
            <Label className="text-[11px] font-semibold mono uppercase tracking-wider text-muted-foreground whitespace-nowrap">
              Type:
            </Label>
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="h-7 px-2 text-xs rounded border border-border bg-card text-foreground font-mono focus:outline-none focus:ring-1 focus:ring-primary"
            >
              <option value="All">All Movements ({transactions.length})</option>
              <option value="GRN_RECEIPT">GRN Pass Receipt (+)</option>
              <option value="GRN_REVERSAL">GRN Reversal (-)</option>
              <option value="CASTING_ISSUE">Casting Issue (-)</option>
              <option value="PRODUCTION_ISSUE">Production Issue (-)</option>
              <option value="TRANSFER_OUT">Transfer Out (-)</option>
              <option value="TRANSFER_IN">Transfer In (+)</option>
              <option value="ADJUSTMENT_ADD">Adjustment (+)</option>
              <option value="ADJUSTMENT_DEDUCT">Adjustment (-)</option>
              <option value="RETURN_TO_VENDOR">Return to Vendor (-)</option>
              <option value="RETURN_FROM_PRODUCTION">Return from Production (+)</option>
              <option value="OPENING_STOCK">Opening Stock</option>
            </select>
          </div>

          {/* Material Filter */}
          <div className="flex items-center gap-1.5">
            <Label className="text-[11px] font-semibold mono uppercase tracking-wider text-muted-foreground whitespace-nowrap">
              Material:
            </Label>
            <select
              value={materialFilter}
              onChange={(e) => setMaterialFilter(e.target.value)}
              className="h-7 px-2 text-xs rounded border border-border bg-card text-foreground font-mono focus:outline-none focus:ring-1 focus:ring-primary max-w-[200px]"
            >
              <option value="All">All Materials ({availableMaterialNames.length})</option>
              {availableMaterialNames.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </div>

          {/* View Toggle */}
          <div className="inline-flex rounded-sm border border-border bg-card p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setViewMode("grouped")}
              className={cn(
                "inline-flex items-center gap-1 px-2.5 py-1 rounded-xs font-medium text-[11px] transition-colors",
                viewMode === "grouped"
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              )}
              title="Group movements by Material"
            >
              <Layers className="h-3 w-3" />
              Grouped by Material
            </button>
            <button
              type="button"
              onClick={() => setViewMode("flat")}
              className={cn(
                "inline-flex items-center gap-1 px-2.5 py-1 rounded-xs font-medium text-[11px] transition-colors",
                viewMode === "flat"
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              )}
              title="View all movements in a single flat chronological table"
            >
              <ListOrdered className="h-3 w-3" />
              Flat Timeline
            </button>
          </div>

          {/* Expand / Collapse All (Grouped mode only) */}
          {viewMode === "grouped" && materialGroups.length > 0 && (
            <div className="flex items-center gap-1">
              <Button
                variant="ghost"
                size="sm"
                onClick={expandAll}
                className="h-7 text-[11px] px-2 text-muted-foreground hover:text-foreground gap-1"
                title="Expand all material groups"
              >
                <ChevronsUpDown className="h-3.5 w-3.5" /> Expand All
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={collapseAll}
                className="h-7 text-[11px] px-2 text-muted-foreground hover:text-foreground gap-1"
                title="Collapse all material groups"
              >
                <ChevronsDownUp className="h-3.5 w-3.5" /> Collapse All
              </Button>
            </div>
          )}
        </div>

        {/* Search Input */}
        <div className="relative w-full sm:w-64">
          <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search material, ref, location..."
            className="h-7 pl-8 text-xs bg-card"
          />
        </div>
      </div>

      {/* SUMMARY BANNER */}
      <div className="flex items-center justify-between text-xs text-muted-foreground px-1">
        <span>
          Showing <strong className="text-foreground">{filteredList.length}</strong> movements across{" "}
          <strong className="text-foreground">{materialGroups.length}</strong> materials
          {selectedLocation !== "All" && (
            <>
              {" "}
              at location <strong className="text-primary">"{selectedLocation}"</strong>
            </>
          )}
        </span>
      </div>

      {/* CONTENT AREA */}
      {loading ? (
        <div className="border border-border rounded-sm bg-card p-12 text-center text-xs text-muted-foreground">
          Loading stock ledger...
        </div>
      ) : filteredList.length === 0 ? (
        <div className="border border-border rounded-sm bg-card p-12 text-center text-xs text-muted-foreground">
          {selectedLocation !== "All"
            ? `No stock movements recorded for "${selectedLocation}".`
            : "No stock movements recorded yet."}
        </div>
      ) : viewMode === "grouped" ? (
        /* ================================================================ */
        /* GROUPED BY MATERIAL VIEW                                         */
        /* ================================================================ */
        <div className="space-y-3">
          {materialGroups.map((group) => {
            const isCollapsed = Boolean(collapsedMap[group.materialId]);
            return (
              <div
                key={group.materialId}
                className="border border-border rounded-sm bg-card overflow-hidden shadow-xs transition-shadow hover:shadow-sm"
              >
                {/* Group Header Bar */}
                <div
                  onClick={() => toggleGroup(group.materialId)}
                  className="bg-muted/40 hover:bg-muted/60 transition-colors cursor-pointer px-3 py-2 flex flex-col md:flex-row md:items-center justify-between gap-2 border-b border-border select-none"
                >
                  <div className="flex items-center gap-2 flex-wrap min-w-0">
                    <button
                      type="button"
                      className="p-0.5 text-muted-foreground hover:text-foreground rounded transition-transform"
                      title={isCollapsed ? "Expand" : "Collapse"}
                    >
                      {isCollapsed ? (
                        <ChevronRight className="h-4 w-4 shrink-0" />
                      ) : (
                        <ChevronDown className="h-4 w-4 shrink-0" />
                      )}
                    </button>

                    <div className="flex items-center gap-1.5 font-semibold text-xs text-foreground truncate">
                      <Boxes className="h-3.5 w-3.5 text-primary shrink-0" />
                      <span className="truncate">{group.materialName}</span>
                    </div>

                    <Badge variant="outline" className="text-[10px] font-mono uppercase px-1.5 py-0 h-4 shrink-0">
                      {group.category}
                    </Badge>

                    <span className="text-[10px] mono text-muted-foreground bg-background/80 px-1.5 py-0.5 rounded border border-border/80 shrink-0">
                      {group.transactions.length} movement{group.transactions.length === 1 ? "" : "s"}
                    </span>
                  </div>

                  {/* Summary Metric Chips */}
                  <div className="flex items-center gap-3 text-xs shrink-0 self-end md:self-auto flex-wrap">
                    <span className="text-[11px] mono text-emerald-700 dark:text-emerald-400 font-semibold">
                      IN: +{fmtQty(group.totalInward)} {group.uom}
                    </span>
                    <span className="text-muted-foreground/40">|</span>
                    <span className="text-[11px] mono text-rose-700 dark:text-rose-400 font-semibold">
                      OUT: -{fmtQty(group.totalOutward)} {group.uom}
                    </span>
                    <span className="text-muted-foreground/40">|</span>
                    <span className="text-[11px] text-muted-foreground">
                      {selectedLocation !== "All" ? "Location Stock:" : "Live Stock:"}{" "}
                      <strong className="text-primary font-mono">{fmtQty(group.currentStock)} {group.uom}</strong>
                    </span>
                  </div>
                </div>

                {/* Expanded Group Table */}
                {!isCollapsed && (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead className="bg-muted/30 border-b border-border text-[10px] uppercase tracking-wider mono text-muted-foreground whitespace-nowrap">
                        <tr>
                          <th className="text-left px-3 py-1.5 w-40">Date / Time</th>
                          <th className="text-left px-3 py-1.5 w-36">Type</th>
                          <th className="text-left px-3 py-1.5 w-28">Location</th>
                          <th className="text-right px-3 py-1.5 w-28">Qty Change</th>
                          <th className="text-right px-3 py-1.5 w-28">Balance After</th>
                          <th className="text-left px-3 py-1.5 w-36">Reference</th>
                          <th className="text-left px-3 py-1.5">Notes / Details</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/50">
                        {group.transactions.map((t) => {
                          const isPos = t.quantity_delta >= 0;
                          const matchedGrn = findGrnForTransaction(t);
                          const matchedVoucher = !matchedGrn ? findVoucherForTransaction(t) : null;
                          return (
                            <tr
                              key={t.id}
                              className="hover:bg-accent/5 transition-colors whitespace-nowrap text-xs"
                            >
                              <td className="px-3 py-1.5 mono text-muted-foreground whitespace-nowrap">
                                {fmtDateTime(t.created_at)}
                              </td>
                              <td className="px-3 py-1.5 whitespace-nowrap">{renderTxBadge(t.transaction_type)}</td>
                              <td className="px-3 py-1.5 text-muted-foreground whitespace-nowrap">
                                {t.location_name || "Main Yard"}
                              </td>
                              <td
                                className={cn(
                                  "px-3 py-1.5 text-right tabular font-bold mono whitespace-nowrap",
                                  isPos ? "text-emerald-600 dark:text-emerald-400" : "text-destructive"
                                )}
                              >
                                {isPos ? "+" : ""}
                                {fmtQty(t.quantity_delta)} {t.uom}
                              </td>
                              <td className="px-3 py-1.5 text-right tabular mono text-foreground whitespace-nowrap font-medium">
                                {fmtQty(t.balance_after)} {t.uom}
                              </td>
                              <td className="px-3 py-1.5 mono font-semibold whitespace-nowrap">
                                {matchedGrn ? (
                                  <button
                                    type="button"
                                    onClick={() => onViewGrn(matchedGrn)}
                                    className="text-primary hover:underline cursor-pointer font-mono font-semibold"
                                    title="Click to view GRN details"
                                  >
                                    {t.reference_no || matchedGrn.grn_number}
                                  </button>
                                ) : matchedVoucher ? (
                                  <button
                                    type="button"
                                    onClick={() => onViewVoucher(matchedVoucher)}
                                    className="text-primary hover:underline cursor-pointer font-mono font-semibold"
                                    title="Click to view voucher document"
                                  >
                                    {t.reference_no}
                                  </button>
                                ) : (
                                  <span className="text-primary">{t.reference_no || "-"}</span>
                                )}
                              </td>
                              <td
                                className="px-3 py-1.5 text-muted-foreground max-w-[340px] truncate"
                                title={t.notes || ""}
                              >
                                {t.notes || "-"}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        /* ================================================================ */
        /* FLAT CHRONOLOGICAL TIMELINE VIEW                                 */
        /* ================================================================ */
        <div className="border border-border rounded-sm bg-card overflow-hidden">
          <div className="overflow-x-auto max-h-[62vh] overflow-y-auto">
            <table className="w-full text-xs">
              <thead className="bg-muted/50 sticky top-0 z-10 border-b border-border">
                <tr className="text-[10px] uppercase tracking-wider mono text-muted-foreground whitespace-nowrap">
                  <th className="text-left px-3 py-2">Date / Time</th>
                  <th className="text-left px-3 py-2">Type</th>
                  <th className="text-left px-3 py-2">Location</th>
                  <th className="text-left px-3 py-2">Material</th>
                  <th className="text-right px-3 py-2">Qty Change</th>
                  <th className="text-right px-3 py-2">Balance After</th>
                  <th className="text-left px-3 py-2">Reference</th>
                  <th className="text-left px-3 py-2">Notes / Details</th>
                </tr>
              </thead>
              <tbody>
                {filteredList.map((t) => {
                  const isPos = t.quantity_delta >= 0;
                  const matchedGrn = findGrnForTransaction(t);
                  const matchedVoucher = !matchedGrn ? findVoucherForTransaction(t) : null;
                  return (
                    <tr
                      key={t.id}
                      className="border-b border-border/60 hover:bg-accent/5 transition-colors whitespace-nowrap"
                    >
                      <td className="px-3 py-2 mono text-muted-foreground whitespace-nowrap">
                        {fmtDateTime(t.created_at)}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">{renderTxBadge(t.transaction_type)}</td>
                      <td className="px-3 py-2 text-muted-foreground whitespace-nowrap">
                        {t.location_name || "Main Yard"}
                      </td>
                      <td className="px-3 py-2 font-medium text-foreground whitespace-nowrap">{t.material_name}</td>
                      <td
                        className={cn(
                          "px-3 py-2 text-right tabular font-bold mono whitespace-nowrap",
                          isPos ? "text-emerald-600 dark:text-emerald-400" : "text-destructive"
                        )}
                      >
                        {isPos ? "+" : ""}
                        {fmtQty(t.quantity_delta)} {t.uom}
                      </td>
                      <td className="px-3 py-2 text-right tabular mono text-foreground whitespace-nowrap font-medium">
                        {fmtQty(t.balance_after)} {t.uom}
                      </td>
                      <td className="px-3 py-2 mono font-semibold whitespace-nowrap">
                        {matchedGrn ? (
                          <button
                            type="button"
                            onClick={() => onViewGrn(matchedGrn)}
                            className="text-primary hover:underline cursor-pointer font-mono font-semibold"
                            title="Click to view GRN details"
                          >
                            {t.reference_no || matchedGrn.grn_number}
                          </button>
                        ) : matchedVoucher ? (
                          <button
                            type="button"
                            onClick={() => onViewVoucher(matchedVoucher)}
                            className="text-primary hover:underline cursor-pointer font-mono font-semibold"
                            title="Click to view voucher document"
                          >
                            {t.reference_no}
                          </button>
                        ) : (
                          <span className="text-primary">{t.reference_no || "-"}</span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-muted-foreground max-w-[320px] truncate" title={t.notes || ""}>
                        {t.notes || "-"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
