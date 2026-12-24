import { useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Plus, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  createStockAdjustment,
  getEffectiveMaterialStockAtLocation,
  type InventoryRawMaterial,
  type InventoryLocationStock,
  type InventoryStockAdjustment,
  type GrnMaterialSummary,
} from "@/lib/inventory-service";
import type { InventoryVoucherDoc } from "./InventoryVoucherPdfViewer";

const ADJUSTMENT_TYPES: Array<InventoryStockAdjustment["adjustment_type"]> = [
  "Shortage",
  "Excess",
  "Damage",
  "Wastage",
  "Audit Correction",
];

function fmtQty(val: number): string {
  const n = Number(val) || 0;
  if (Math.abs(n) < 0.00001) return "0";
  return n % 1 === 0
    ? n.toLocaleString("en-IN")
    : n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 4 });
}

function fmtDateDMY(dateStr?: string | null): string {
  if (!dateStr) return "-";
  const clean = dateStr.slice(0, 10);
  const parts = clean.split("-");
  if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
  return clean;
}

export function StockAdjustmentTab({
  materials,
  locationStocks,
  grnSummaryMap,
  adjustments,
  locationOptions,
  selectedLocation,
  onViewVoucher,
}: {
  materials: InventoryRawMaterial[];
  locationStocks: InventoryLocationStock[];
  grnSummaryMap: Map<string, GrnMaterialSummary>;
  adjustments: InventoryStockAdjustment[];
  locationOptions: string[];
  selectedLocation: string;
  onViewVoucher: (doc: InventoryVoucherDoc) => void;
}) {
  const qc = useQueryClient();
  const [typeFilter, setTypeFilter] = useState("All");
  const [search, setSearch] = useState("");

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [adjDate, setAdjDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [locationName, setLocationName] = useState("");
  const [materialId, setMaterialId] = useState("");
  const [adjType, setAdjType] = useState<InventoryStockAdjustment["adjustment_type"]>("Shortage");
  const [quantity, setQuantity] = useState("");
  const [reason, setReason] = useState("");
  const [approvedBy, setApprovedBy] = useState("");

  const createMut = useMutation({
    mutationFn: createStockAdjustment,
    onSuccess: (created) => {
      const sign = created.quantity_delta >= 0 ? "+" : "";
      toast.success(
        `Adjustment ${created.adjustment_no} posted (${sign}${fmtQty(created.quantity_delta)} ${created.uom} → ${fmtQty(created.new_stock)} ${created.uom})`
      );
      qc.invalidateQueries({ queryKey: ["inventory_raw_materials"] });
      qc.invalidateQueries({ queryKey: ["inventory_location_stock"] });
      qc.invalidateQueries({ queryKey: ["inventory_stock_adjustments"] });
      qc.invalidateQueries({ queryKey: ["inventory_transactions"] });
      setIsModalOpen(false);
    },
    onError: (err: any) => toast.error(err?.message || "Failed to post stock adjustment"),
  });

  const selectedMat = useMemo(() => materials.find((m) => m.id === materialId) || null, [materials, materialId]);
  const prevStock = useMemo(() => {
    if (!selectedMat || !locationName) return 0;
    return getEffectiveMaterialStockAtLocation(selectedMat, locationStocks, locationName);
  }, [selectedMat, locationStocks, locationName]);

  const previewCalc = useMemo(() => {
    const q = Number(quantity) || 0;
    let delta = 0;
    let next = prevStock;
    if (adjType === "Audit Correction") {
      next = Math.max(0, q);
      delta = next - prevStock;
    } else if (adjType === "Excess") {
      delta = Math.max(0, q);
      next = prevStock + delta;
    } else {
      delta = -Math.max(0, q);
      next = prevStock + delta;
    }
    const rate = Number(selectedMat?.unit_rate) || 0;
    return { delta, next, valueImpact: delta * rate };
  }, [quantity, adjType, prevStock, selectedMat]);

  const openModal = () => {
    const defLoc = selectedLocation !== "All" ? selectedLocation : locationOptions[0] || "Main Yard";
    setAdjDate(new Date().toISOString().slice(0, 10));
    setLocationName(defLoc);
    const first =
      materials.find((m) => getEffectiveMaterialStockAtLocation(m, locationStocks, defLoc) > 0) ||
      materials[0];
    setMaterialId(first?.id || "");
    setAdjType("Shortage");
    setQuantity("");
    setReason("");
    setApprovedBy("");
    setIsModalOpen(true);
  };

  const filtered = useMemo(() => {
    return adjustments.filter((a) => {
      if (selectedLocation !== "All" && a.location_name.toLowerCase() !== selectedLocation.toLowerCase()) return false;
      if (typeFilter !== "All" && a.adjustment_type !== typeFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const hit =
          a.adjustment_no.toLowerCase().includes(q) ||
          a.material_name.toLowerCase().includes(q) ||
          a.location_name.toLowerCase().includes(q) ||
          a.reason.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [adjustments, selectedLocation, typeFilter, search]);

  const handleSubmit = () => {
    if (!materialId) {
      toast.error("Select a raw material.");
      return;
    }
    if (!reason.trim()) {
      toast.error("Reason is mandatory for stock adjustments.");
      return;
    }
    const q = Number(quantity);
    if (isNaN(q) || (adjType !== "Audit Correction" && q <= 0) || (adjType === "Audit Correction" && q < 0)) {
      toast.error("Enter a valid quantity.");
      return;
    }
    createMut.mutate({
      adjustment_date: adjDate,
      location_name: locationName,
      material_id: materialId,
      adjustment_type: adjType,
      quantity: q,
      reason: reason.trim(),
      approved_by: approvedBy.trim() || undefined,
    });
  };

  return (
    <div className="space-y-2.5">
      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-muted/20 px-3 py-2 rounded-sm border border-border">
        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-semibold mono uppercase tracking-wider text-muted-foreground">Type:</span>
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="h-7 px-2 text-xs rounded border border-border bg-card text-foreground font-mono focus:outline-none focus:ring-1 focus:ring-primary"
            >
              <option value="All">All Types ({filtered.length})</option>
              {ADJUSTMENT_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
          <Button size="sm" className="h-7 text-xs gap-1.5 font-semibold" onClick={openModal}>
            <Plus className="h-3.5 w-3.5" /> New Stock Adjustment
          </Button>
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search adj no, material, reason..."
            className="h-7 pl-8 text-xs bg-card"
          />
        </div>
      </div>

      {/* Table */}
      <div className="border border-border rounded-sm bg-card overflow-hidden">
        <div className="overflow-x-auto max-h-[62vh] overflow-y-auto">
          <table className="w-full text-xs">
            <thead className="bg-muted/50 sticky top-0 z-10 border-b border-border">
              <tr className="text-[10px] uppercase tracking-wider mono text-muted-foreground whitespace-nowrap">
                <th className="text-left px-3 py-2 w-12">S.No</th>
                <th className="text-left px-3 py-2">Date</th>
                <th className="text-left px-3 py-2">Adj No</th>
                <th className="text-left px-3 py-2">Location</th>
                <th className="text-left px-3 py-2">Raw Material</th>
                <th className="text-left px-3 py-2">Type</th>
                <th className="text-right px-3 py-2">Prev Stock</th>
                <th className="text-right px-3 py-2">Adjustment</th>
                <th className="text-right px-3 py-2">New Stock</th>
                <th className="text-right px-3 py-2">Value Impact</th>
                <th className="text-left px-3 py-2">Reason</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={11} className="px-4 py-8 text-center text-muted-foreground">
                    {selectedLocation !== "All"
                      ? `No stock adjustments recorded for "${selectedLocation}". Use "+ New Stock Adjustment" to record shortages or audits.`
                      : 'No stock adjustments recorded yet. Use "+ New Stock Adjustment" for shortages, damage, wastage, excess, or physical audits.'}
                  </td>
                </tr>
              ) : (
                filtered.map((a, idx) => {
                  const isPos = a.quantity_delta >= 0;
                  return (
                    <tr
                      key={a.id}
                      className="border-b border-border/60 hover:bg-accent/5 transition-colors whitespace-nowrap"
                    >
                      <td className="px-3 py-2 mono text-muted-foreground">{idx + 1}</td>
                      <td className="px-3 py-2 mono text-muted-foreground">{fmtDateDMY(a.adjustment_date)}</td>
                      <td className="px-3 py-2 mono font-semibold">
                        <button
                          type="button"
                          onClick={() => onViewVoucher({ kind: "ADJUSTMENT", data: a })}
                          className="text-primary hover:underline cursor-pointer font-mono font-semibold"
                          title="Click to open Adjustment Voucher PDF"
                        >
                          {a.adjustment_no}
                        </button>
                      </td>
                      <td className="px-3 py-2 text-muted-foreground">{a.location_name}</td>
                      <td className="px-3 py-2 font-medium text-foreground">{a.material_name}</td>
                      <td className="px-3 py-2">
                        <span
                          className={cn(
                            "inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold border",
                            isPos
                              ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20"
                              : "bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-500/20"
                          )}
                        >
                          {a.adjustment_type}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-right tabular mono text-muted-foreground">
                        {fmtQty(a.previous_stock)} {a.uom}
                      </td>
                      <td
                        className={cn(
                          "px-3 py-2 text-right tabular mono font-bold",
                          isPos ? "text-emerald-600 dark:text-emerald-400" : "text-destructive"
                        )}
                      >
                        {isPos ? "+" : ""}
                        {fmtQty(a.quantity_delta)} {a.uom}
                      </td>
                      <td className="px-3 py-2 text-right tabular mono font-semibold text-foreground">
                        {fmtQty(a.new_stock)} {a.uom}
                      </td>
                      <td
                        className={cn(
                          "px-3 py-2 text-right tabular mono",
                          a.value_impact >= 0 ? "text-emerald-600" : "text-destructive"
                        )}
                      >
                        {a.value_impact !== 0
                          ? `${a.value_impact > 0 ? "+" : "-"}₹${Math.abs(Math.round(a.value_impact)).toLocaleString("en-IN")}`
                          : "-"}
                      </td>
                      <td className="px-3 py-2 text-muted-foreground max-w-[240px] truncate" title={a.reason}>
                        {a.reason}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* New Adjustment Modal */}
      <Dialog open={isModalOpen} onOpenChange={setIsModalOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-base">New Stock Adjustment</DialogTitle>
            <DialogDescription className="text-xs">
              Record shortage, excess, damage, wastage, or physical audit corrections with full ledger traceability.
            </DialogDescription>
          </DialogHeader>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 py-2">
            <div className="space-y-1">
              <Label className="text-xs">Date *</Label>
              <Input type="date" value={adjDate} onChange={(e) => setAdjDate(e.target.value)} className="h-8 text-xs font-mono" />
            </div>

            <div className="space-y-1">
              <Label className="text-xs">Storage Location *</Label>
              <select
                value={locationName}
                onChange={(e) => setLocationName(e.target.value)}
                className="w-full h-8 px-2 text-xs rounded border border-border bg-card text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
              >
                {locationOptions.map((loc) => (
                  <option key={loc} value={loc}>
                    {loc}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2 space-y-1">
              <div className="flex items-center justify-between">
                <Label className="text-xs">Raw Material *</Label>
                {selectedMat && (
                  <span className="text-[11px] font-mono text-muted-foreground">
                    System Stock ({locationName}):{" "}
                    <strong className="text-foreground">
                      {fmtQty(prevStock)} {selectedMat.uom}
                    </strong>
                  </span>
                )}
              </div>
              <select
                value={materialId}
                onChange={(e) => setMaterialId(e.target.value)}
                className="w-full h-8 px-2 text-xs rounded border border-border bg-card text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
              >
                <option value="">Select raw material...</option>
                {materials.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.material_name} ({m.category} · {m.uom})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <Label className="text-xs">Adjustment Type *</Label>
              <select
                value={adjType}
                onChange={(e) => setAdjType(e.target.value as any)}
                className="w-full h-8 px-2 text-xs rounded border border-border bg-card text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
              >
                {ADJUSTMENT_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <Label className="text-xs">
                {adjType === "Audit Correction"
                  ? `Actual Physical Count (${selectedMat?.uom || "Unit"}) *`
                  : `${adjType} Quantity (${selectedMat?.uom || "Unit"}) *`}
              </Label>
              <Input
                type="number"
                step="any"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                placeholder="0.00"
                className="h-8 text-xs font-mono"
              />
            </div>

            {selectedMat && quantity !== "" && (
              <div className="sm:col-span-2 px-3 py-2 rounded border border-border bg-muted/30 flex items-center justify-between text-xs font-mono">
                <span>
                  Stock: {fmtQty(prevStock)} →{" "}
                  <strong className={previewCalc.next < 0 ? "text-destructive" : "text-foreground"}>
                    {fmtQty(previewCalc.next)} {selectedMat.uom}
                  </strong>{" "}
                  ({previewCalc.delta >= 0 ? "+" : ""}
                  {fmtQty(previewCalc.delta)})
                </span>
                {previewCalc.valueImpact !== 0 && (
                  <span className={previewCalc.valueImpact >= 0 ? "text-emerald-600 font-semibold" : "text-destructive font-semibold"}>
                    Impact: {previewCalc.valueImpact >= 0 ? "+" : "-"}₹
                    {Math.abs(Math.round(previewCalc.valueImpact)).toLocaleString("en-IN")}
                  </span>
                )}
              </div>
            )}

            <div className="space-y-1">
              <Label className="text-xs">Approved By (Optional)</Label>
              <Input value={approvedBy} onChange={(e) => setApprovedBy(e.target.value)} placeholder="e.g., Plant Manager" className="h-8 text-xs" />
            </div>

            <div className="space-y-1">
              <Label className="text-xs">Reason / Audit Remark *</Label>
              <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g., Damaged bags due to rain" className="h-8 text-xs" />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setIsModalOpen(false)}>
              Cancel
            </Button>
            <Button size="sm" onClick={handleSubmit} disabled={createMut.isPending}>
              {createMut.isPending ? "Posting..." : "Confirm Adjustment"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
