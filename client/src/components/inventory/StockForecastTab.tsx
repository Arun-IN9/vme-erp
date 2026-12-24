import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Input } from "@/components/ui/input";
import { AlertTriangle, CheckCircle2, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  computeDynamicStockForecast,
  type InventoryRawMaterial,
  type InventoryLocationStock,
  type GrnMaterialSummary,
} from "@/lib/inventory-service";

function fmtQty(val: number): string {
  const n = Number(val) || 0;
  if (Math.abs(n) < 0.00001) return "0";
  return n % 1 === 0
    ? n.toLocaleString("en-IN")
    : n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 3 });
}

function fmtDateDMY(dateStr?: string | null): string {
  if (!dateStr) return "-";
  const clean = dateStr.slice(0, 10);
  const parts = clean.split("-");
  if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
  return clean;
}

export function StockForecastTab({
  materials,
  locationStocks,
  grnSummaryMap,
  selectedLocation,
  uncastedElements,
  openOrders,
}: {
  materials: InventoryRawMaterial[];
  locationStocks: InventoryLocationStock[];
  grnSummaryMap?: Map<string, GrnMaterialSummary>;
  selectedLocation: string;
  uncastedElements: any[];
  openOrders: any[];
}) {
  const [statusFilter, setStatusFilter] = useState<"All" | "Shortage" | "Low Stock" | "Sufficient">("All");
  const [onlyWithDemand, setOnlyWithDemand] = useState(false);
  const [search, setSearch] = useState("");

  const forecastRows = useMemo(() => {
    return computeDynamicStockForecast({
      materials,
      locationStocks,
      selectedLocation,
      grnSummaryMap,
      uncastedElements,
      openOrders,
    });
  }, [materials, locationStocks, selectedLocation, grnSummaryMap, uncastedElements, openOrders]);

  const shortageCount = useMemo(() => forecastRows.filter((r) => r.status === "Shortage").length, [forecastRows]);
  const lowCount = useMemo(() => forecastRows.filter((r) => r.status === "Low Stock").length, [forecastRows]);
  const okCount = useMemo(() => forecastRows.filter((r) => r.status === "Sufficient").length, [forecastRows]);
  const earliestOut = useMemo(() => {
    const dated = forecastRows.filter((r) => r.earliestStockOutDate).sort((a, b) => a.earliestStockOutDate!.localeCompare(b.earliestStockOutDate!));
    return dated[0] || null;
  }, [forecastRows]);

  const filtered = useMemo(() => {
    return forecastRows.filter((r) => {
      if (statusFilter !== "All" && r.status !== statusFilter) return false;
      if (onlyWithDemand && r.requiredDemand <= 0 && r.incomingPoQty <= 0) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        if (!r.materialName.toLowerCase().includes(q) && !r.category.toLowerCase().includes(q)) return false;
      }
      return true;
    });
  }, [forecastRows, statusFilter, onlyWithDemand, search]);

  return (
    <div className="space-y-2.5">
      {/* Summary Strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
        <div className="bg-destructive/5 border border-destructive/20 rounded-sm p-2.5">
          <div className="text-[10px] uppercase font-bold tracking-wider text-destructive">Projected Shortages</div>
          <div className="text-sm font-bold font-mono text-destructive mt-0.5">{shortageCount} Materials</div>
        </div>
        <div className="bg-amber-500/5 border border-amber-500/20 rounded-sm p-2.5">
          <div className="text-[10px] uppercase font-bold tracking-wider text-amber-700 dark:text-amber-400">Earliest Stock-Out (MPS)</div>
          <div className="text-sm font-bold font-mono text-foreground mt-0.5 truncate">
            {earliestOut ? `${fmtDateDMY(earliestOut.earliestStockOutDate)} (${earliestOut.materialName})` : "No Planned Stock-Out"}
          </div>
        </div>
        <div className="bg-muted/40 border border-border rounded-sm p-2.5">
          <div className="text-[10px] uppercase font-bold tracking-wider text-muted-foreground">Low Stock Alerts</div>
          <div className="text-sm font-bold font-mono text-foreground mt-0.5">{lowCount} Materials</div>
        </div>
        <div className="bg-emerald-500/5 border border-emerald-500/20 rounded-sm p-2.5">
          <div className="text-[10px] uppercase font-bold tracking-wider text-emerald-700 dark:text-emerald-400">Sufficient Stock</div>
          <div className="text-sm font-bold font-mono text-emerald-700 dark:text-emerald-400 mt-0.5">{okCount} Materials</div>
        </div>
      </div>

      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-muted/20 px-3 py-2 rounded-sm border border-border">
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-semibold mono uppercase tracking-wider text-muted-foreground">Status:</span>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              className="h-7 px-2 text-xs rounded border border-border bg-card text-foreground font-mono focus:outline-none focus:ring-1 focus:ring-primary"
            >
              <option value="All">All ({forecastRows.length})</option>
              <option value="Shortage">Shortage ({shortageCount})</option>
              <option value="Low Stock">Low Stock ({lowCount})</option>
              <option value="Sufficient">Sufficient ({okCount})</option>
            </select>
          </div>

          <label className="inline-flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer select-none">
            <input
              type="checkbox"
              checked={onlyWithDemand}
              onChange={(e) => setOnlyWithDemand(e.target.checked)}
              className="rounded border-border accent-primary"
            />
            <span>Active Demand / Open POs Only</span>
          </label>
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search material..."
            className="h-7 pl-8 text-xs bg-card"
          />
        </div>
      </div>

      {/* Table */}
      <div className="border border-border rounded-sm bg-card overflow-hidden">
        <div className="overflow-x-auto max-h-[58vh] overflow-y-auto">
          <table className="w-full text-xs">
            <thead className="bg-muted/50 sticky top-0 z-10 border-b border-border">
              <tr className="text-[10px] uppercase tracking-wider mono text-muted-foreground whitespace-nowrap">
                <th className="text-left px-3 py-2 w-12">S.No</th>
                <th className="text-left px-3 py-2">Raw Material</th>
                <th className="text-left px-3 py-2">Category</th>
                <th className="text-left px-3 py-2">Unit</th>
                <th className="text-right px-3 py-2">Current Stock</th>
                <th className="text-right px-3 py-2 text-amber-700 dark:text-amber-400">Required (MRP)</th>
                <th className="text-right px-3 py-2 text-sky-700 dark:text-sky-400">Incoming (Open POs)</th>
                <th className="text-right px-3 py-2">Projected Balance</th>
                <th className="text-left px-3 py-2">Stock-Out Date</th>
                <th className="text-left px-3 py-2">Action</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((f, idx) => (
                <tr
                  key={f.materialId}
                  className={cn(
                    "border-b border-border/60 hover:bg-accent/5 transition-colors whitespace-nowrap",
                    f.status === "Shortage" && "bg-destructive/5"
                  )}
                >
                  <td className="px-3 py-2 mono text-muted-foreground">{idx + 1}</td>
                  <td className="px-3 py-2 font-medium text-foreground max-w-[280px] truncate" title={f.materialName}>
                    {f.materialName}
                  </td>
                  <td className="px-3 py-2 text-muted-foreground">{f.category}</td>
                  <td className="px-3 py-2 mono text-muted-foreground">{f.uom}</td>
                  <td className="px-3 py-2 text-right tabular mono font-semibold">{fmtQty(f.currentStock)}</td>
                  <td className="px-3 py-2 text-right tabular mono text-amber-700 dark:text-amber-400 font-medium">
                    {f.requiredDemand > 0 ? fmtQty(f.requiredDemand) : "-"}
                  </td>
                  <td className="px-3 py-2 text-right tabular mono text-sky-700 dark:text-sky-400 font-medium">
                    {f.incomingPoQty > 0 ? `+${fmtQty(f.incomingPoQty)}` : "-"}
                  </td>
                  <td
                    className={cn(
                      "px-3 py-2 text-right tabular mono font-bold",
                      f.projectedBalance < 0
                        ? "text-destructive"
                        : f.projectedBalance > 0
                        ? "text-emerald-700 dark:text-emerald-400"
                        : "text-muted-foreground"
                    )}
                  >
                    {f.projectedBalance > 0 ? `+${fmtQty(f.projectedBalance)}` : fmtQty(f.projectedBalance)}
                  </td>
                  <td className="px-3 py-2 mono text-muted-foreground">
                    {f.earliestStockOutDate ? (
                      <span className="text-destructive font-semibold">{fmtDateDMY(f.earliestStockOutDate)}</span>
                    ) : (
                      "-"
                    )}
                  </td>
                  <td className="px-3 py-2">
                    {f.status === "Shortage" ? (
                      <Link
                        to="/accounts/purchases"
                        className="inline-flex items-center gap-1 text-xs text-destructive font-semibold hover:underline mono"
                      >
                        <AlertTriangle className="h-3.5 w-3.5" /> Raise PO ({fmtQty(f.shortage)} {f.uom})
                      </Link>
                    ) : f.status === "Low Stock" ? (
                      <Link
                        to="/accounts/purchases"
                        className="inline-flex items-center gap-1 text-xs text-amber-700 dark:text-amber-400 font-semibold hover:underline mono"
                      >
                        <AlertTriangle className="h-3.5 w-3.5" /> Low Stock
                      </Link>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs text-emerald-600 dark:text-emerald-400 mono">
                        <CheckCircle2 className="h-3.5 w-3.5" /> OK
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
