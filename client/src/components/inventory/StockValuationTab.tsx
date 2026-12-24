import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Download, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  getEffectiveMaterialStockAtLocation,
  calculateMaterialGrnPoValuation,
  type InventoryRawMaterial,
  type InventoryLocationStock,
  type GrnMaterialSummary,
  type InventoryStockLayer,
  type InventoryStockTransfer,
} from "@/lib/inventory-service";

function fmtQty(val: number): string {
  const n = Number(val) || 0;
  if (Math.abs(n) < 0.00001) return "0";
  return n % 1 === 0
    ? n.toLocaleString("en-IN")
    : n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 4 });
}

export function StockValuationTab({
  materials,
  locationStocks,
  grnSummaryMap,
  selectedLocation,
  grns = [],
  openOrders = [],
  stockLayers = [],
  transfers = [],
}: {
  materials: InventoryRawMaterial[];
  locationStocks: InventoryLocationStock[];
  grnSummaryMap: Map<string, GrnMaterialSummary>;
  selectedLocation: string;
  grns?: any[];
  openOrders?: any[];
  dbRates?: any[];
  stockLayers?: InventoryStockLayer[];
  transfers?: InventoryStockTransfer[];
}) {
  const [categoryFilter, setCategoryFilter] = useState("All");
  const [onlyNonZero, setOnlyNonZero] = useState(false);
  const [search, setSearch] = useState("");

  const valuationRows = useMemo(() => {
    const raw = materials.map((m) => {
      const qty = getEffectiveMaterialStockAtLocation(m, locationStocks, selectedLocation, grnSummaryMap, selectedLocation);
      const { stockValue, effectiveRate } = calculateMaterialGrnPoValuation(
        m,
        materials,
        grns,
        openOrders,
        qty,
        selectedLocation,
        stockLayers,
        transfers
      );

      return {
        id: m.id,
        name: m.material_name,
        category: m.category,
        uom: m.uom,
        qty,
        minLevel: Number(m.min_level) || 0,
        rate: effectiveRate,
        value: stockValue,
      };
    });

    const grandTotal = raw.reduce((s, r) => s + r.value, 0);

    return raw
      .map((r) => ({
        ...r,
        sharePct: grandTotal > 0 ? (r.value / grandTotal) * 100 : 0,
      }))
      .sort((a, b) => b.value - a.value || b.qty - a.qty || a.name.localeCompare(b.name));
  }, [materials, locationStocks, selectedLocation, grnSummaryMap, grns, openOrders]);

  const categorySummary = useMemo(() => {
    let concrete = 0;
    let reinforcement = 0;
    let strands = 0;
    let other = 0;
    valuationRows.forEach((r) => {
      if (r.category === "Concrete") concrete += r.value;
      else if (r.category === "Reinforcement") reinforcement += r.value;
      else if (r.category === "Strands") strands += r.value;
      else other += r.value;
    });
    return { concrete, reinforcement, strands, other, total: concrete + reinforcement + strands + other };
  }, [valuationRows]);

  const categories = useMemo(() => {
    return Array.from(new Set(valuationRows.map((r) => r.category))).sort();
  }, [valuationRows]);

  const filtered = useMemo(() => {
    return valuationRows.filter((r) => {
      if (categoryFilter !== "All" && r.category !== categoryFilter) return false;
      if (onlyNonZero && r.qty <= 0) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        if (!r.name.toLowerCase().includes(q) && !r.category.toLowerCase().includes(q)) return false;
      }
      return true;
    });
  }, [valuationRows, categoryFilter, onlyNonZero, search]);

  const filteredTotalValue = useMemo(() => filtered.reduce((s, r) => s + r.value, 0), [filtered]);

  const handleExportCsv = () => {
    const header = ["S.No", "Raw Material", "Category", "Unit", "Stock Qty", "Stock Value (INR)", "Share %"];
    const lines = [
      header.join(","),
      ...filtered.map((r, idx) =>
        [
          idx + 1,
          `"${r.name.replace(/"/g, '""')}"`,
          `"${r.category}"`,
          r.uom,
          r.qty,
          r.value.toFixed(2),
          r.sharePct.toFixed(2),
        ].join(",")
      ),
      `,"GRAND TOTAL",,,,${filteredTotalValue.toFixed(2)},100.00`,
    ];
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Stock_Valuation_${selectedLocation.replace(/\s+/g, "_")}_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-3">
      {/* Category Value Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
        <div className="p-2.5 rounded-lg border bg-sky-500/5 border-sky-500/20">
          <div className="text-[10px] mono uppercase font-semibold text-sky-700 dark:text-sky-400">Concrete Value</div>
          <div className="text-base font-bold mono mt-1 text-foreground">
            ₹{Math.round(categorySummary.concrete).toLocaleString("en-IN")}
          </div>
        </div>

        <div className="p-2.5 rounded-lg border bg-orange-500/5 border-orange-500/20">
          <div className="text-[10px] mono uppercase font-semibold text-orange-700 dark:text-orange-400">
            Reinforcement Value
          </div>
          <div className="text-base font-bold mono mt-1 text-foreground">
            ₹{Math.round(categorySummary.reinforcement).toLocaleString("en-IN")}
          </div>
        </div>

        <div className="p-2.5 rounded-lg border bg-purple-500/5 border-purple-500/20">
          <div className="text-[10px] mono uppercase font-semibold text-purple-700 dark:text-purple-400">Strands Value</div>
          <div className="text-base font-bold mono mt-1 text-foreground">
            ₹{Math.round(categorySummary.strands).toLocaleString("en-IN")}
          </div>
        </div>

        <div className="p-2.5 rounded-lg border bg-muted/40 border-border">
          <div className="text-[10px] mono uppercase font-semibold text-muted-foreground">Other / Accessories</div>
          <div className="text-base font-bold mono mt-1 text-foreground">
            ₹{Math.round(categorySummary.other).toLocaleString("en-IN")}
          </div>
        </div>

        <div className="p-2.5 rounded-lg border bg-primary/10 border-primary/30 col-span-2 sm:col-span-1">
          <div className="text-[10px] mono uppercase font-semibold text-primary">Total Inventory Value</div>
          <div className="text-base font-bold mono mt-1 text-primary">
            ₹{Math.round(categorySummary.total).toLocaleString("en-IN")}
          </div>
        </div>
      </div>

      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-muted/20 px-3 py-2 rounded-sm border border-border">
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-semibold mono uppercase tracking-wider text-muted-foreground">Category:</span>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="h-7 px-2 text-xs rounded border border-border bg-card text-foreground font-mono focus:outline-none focus:ring-1 focus:ring-primary"
            >
              <option value="All">All Categories</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <label className="inline-flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer select-none">
            <input
              type="checkbox"
              checked={onlyNonZero}
              onChange={(e) => setOnlyNonZero(e.target.checked)}
              className="rounded border-border accent-primary"
            />
            <span>In-Stock Only</span>
          </label>

          <Button size="sm" variant="outline" className="h-7 text-xs gap-1.5" onClick={handleExportCsv}>
            <Download className="h-3.5 w-3.5" /> Export CSV
          </Button>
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
                <th className="text-right px-3 py-2">Stock Qty</th>
                <th className="text-right px-3 py-2">Stock Value (₹)</th>
                <th className="text-right px-3 py-2">% Share</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((r, idx) => (
                <tr
                  key={r.id}
                  className={cn(
                    "border-b border-border/60 hover:bg-accent/5 transition-colors whitespace-nowrap",
                    r.value > 0 && "bg-emerald-500/[0.025]"
                  )}
                >
                  <td className="px-3 py-2 mono text-muted-foreground">{idx + 1}</td>
                  <td className="px-3 py-2 font-medium text-foreground max-w-[320px] truncate" title={r.name}>
                    {r.name}
                  </td>
                  <td className="px-3 py-2 text-muted-foreground">{r.category}</td>
                  <td className="px-3 py-2 mono text-muted-foreground">{r.uom}</td>
                  <td className={cn("px-3 py-2 text-right tabular mono font-semibold", r.qty > 0 ? "text-foreground" : "text-muted-foreground")}>
                    {fmtQty(r.qty)}
                  </td>
                  <td className="px-3 py-2 text-right tabular mono font-bold text-foreground">
                    {r.value > 0 ? `₹${Math.round(r.value).toLocaleString("en-IN")}` : "-"}
                  </td>
                  <td className="px-3 py-2 text-right tabular mono text-muted-foreground">
                    {r.sharePct > 0 ? `${r.sharePct.toFixed(1)}%` : "-"}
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
