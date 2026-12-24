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
import type { GoodsReceivedNote } from "@/lib/purchase-module-types";
import {
  createStockReturn,
  getEffectiveMaterialStockAtLocation,
  getPassedGrnLinesForMaterial,
  type InventoryRawMaterial,
  type InventoryLocationStock,
  type InventoryStockReturn,
  type GrnMaterialSummary,
} from "@/lib/inventory-service";
import type { InventoryVoucherDoc } from "./InventoryVoucherPdfViewer";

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

export function StockReturnsTab({
  materials,
  locationStocks,
  grnSummaryMap,
  grns,
  returns,
  locationOptions,
  projectOptions,
  selectedLocation,
  onViewVoucher,
  onViewGrn,
}: {
  materials: InventoryRawMaterial[];
  locationStocks: InventoryLocationStock[];
  grnSummaryMap: Map<string, GrnMaterialSummary>;
  grns: GoodsReceivedNote[];
  returns: InventoryStockReturn[];
  locationOptions: string[];
  projectOptions: Array<{ code: string; name: string }>;
  selectedLocation: string;
  onViewVoucher: (doc: InventoryVoucherDoc) => void;
  onViewGrn: (grn: GoodsReceivedNote) => void;
}) {
  const qc = useQueryClient();
  const [typeFilter, setTypeFilter] = useState("All");
  const [search, setSearch] = useState("");

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [returnType, setReturnType] = useState<"Return to Vendor" | "Return from Production">("Return to Vendor");
  const [returnDate, setReturnDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [locationName, setLocationName] = useState("");
  const [materialId, setMaterialId] = useState("");
  const [quantity, setQuantity] = useState("");
  const [linkedGrnNo, setLinkedGrnNo] = useState("");
  const [linkedPoNo, setLinkedPoNo] = useState("");
  const [vendorName, setVendorName] = useState("");
  const [projectCode, setProjectCode] = useState("");
  const [reason, setReason] = useState("");
  const [status, setStatus] = useState<"Completed" | "Pending Credit Note">("Pending Credit Note");

  const createMut = useMutation({
    mutationFn: createStockReturn,
    onSuccess: (created) => {
      const sign = created.return_type === "Return to Vendor" ? "-" : "+";
      toast.success(
        `${created.return_type} recorded (${created.return_no} · ${sign}${fmtQty(created.quantity)} ${created.uom})`
      );
      qc.invalidateQueries({ queryKey: ["inventory_raw_materials"] });
      qc.invalidateQueries({ queryKey: ["inventory_location_stock"] });
      qc.invalidateQueries({ queryKey: ["inventory_stock_returns"] });
      qc.invalidateQueries({ queryKey: ["inventory_transactions"] });
      setIsModalOpen(false);
    },
    onError: (err: any) => toast.error(err?.message || "Failed to record stock return"),
  });

  const selectedMat = useMemo(() => materials.find((m) => m.id === materialId) || null, [materials, materialId]);
  const availAtLoc = useMemo(() => {
    if (!selectedMat || !locationName) return 0;
    return getEffectiveMaterialStockAtLocation(selectedMat, locationStocks, locationName);
  }, [selectedMat, locationStocks, locationName]);

  const matchingGrnsForSelectedMat = useMemo(() => {
    if (!selectedMat) return [];
    return getPassedGrnLinesForMaterial(selectedMat, materials, grns);
  }, [selectedMat, materials, grns]);

  const openModal = () => {
    const defLoc = selectedLocation !== "All" ? selectedLocation : locationOptions[0] || "Main Yard";
    setReturnType("Return to Vendor");
    setReturnDate(new Date().toISOString().slice(0, 10));
    setLocationName(defLoc);
    const first =
      materials.find((m) => getEffectiveMaterialStockAtLocation(m, locationStocks, defLoc) > 0) ||
      materials[0];
    setMaterialId(first?.id || "");
    setQuantity("");
    setLinkedGrnNo("");
    setLinkedPoNo("");
    setVendorName("");
    setProjectCode("");
    setReason("");
    setStatus("Pending Credit Note");
    setIsModalOpen(true);
  };

  const handleSelectLinkedGrn = (grnNo: string) => {
    setLinkedGrnNo(grnNo);
    const found = matchingGrnsForSelectedMat.find((g) => g.grnNumber === grnNo);
    if (found) {
      setVendorName(found.vendorName);
      setLinkedPoNo(found.poNumber);
    }
  };

  const filtered = useMemo(() => {
    return returns.filter((r) => {
      if (selectedLocation !== "All" && r.location_name.toLowerCase() !== selectedLocation.toLowerCase()) return false;
      if (typeFilter !== "All" && r.return_type !== typeFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const hit =
          r.return_no.toLowerCase().includes(q) ||
          r.material_name.toLowerCase().includes(q) ||
          (r.vendor_name || "").toLowerCase().includes(q) ||
          (r.linked_grn_no || "").toLowerCase().includes(q) ||
          (r.project_code || "").toLowerCase().includes(q) ||
          r.reason.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [returns, selectedLocation, typeFilter, search]);

  const handleSubmit = () => {
    if (!materialId) {
      toast.error("Select a raw material.");
      return;
    }
    const q = Number(quantity);
    if (isNaN(q) || q <= 0) {
      toast.error("Enter a valid positive return quantity.");
      return;
    }
    if (!reason.trim()) {
      toast.error("Return reason is required.");
      return;
    }
    createMut.mutate({
      return_date: returnDate,
      return_type: returnType,
      location_name: locationName,
      material_id: materialId,
      quantity: q,
      vendor_name: returnType === "Return to Vendor" ? vendorName || undefined : undefined,
      linked_grn_no: returnType === "Return to Vendor" ? linkedGrnNo || undefined : undefined,
      linked_po_no: returnType === "Return to Vendor" ? linkedPoNo || undefined : undefined,
      project_code: returnType === "Return from Production" ? projectCode || undefined : undefined,
      reason: reason.trim(),
      status: returnType === "Return to Vendor" ? status : "Completed",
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
              <option value="All">All Returns ({filtered.length})</option>
              <option value="Return to Vendor">Return to Vendor (-)</option>
              <option value="Return from Production">Return from Production (+)</option>
            </select>
          </div>
          <Button size="sm" className="h-7 text-xs gap-1.5 font-semibold" onClick={openModal}>
            <Plus className="h-3.5 w-3.5" /> New Stock Return
          </Button>
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search return no, vendor, GRN..."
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
                <th className="text-left px-3 py-2">Return No</th>
                <th className="text-left px-3 py-2">Return Type</th>
                <th className="text-left px-3 py-2">Location</th>
                <th className="text-left px-3 py-2">Raw Material</th>
                <th className="text-right px-3 py-2">Quantity</th>
                <th className="text-left px-3 py-2">Vendor / Project</th>
                <th className="text-left px-3 py-2">Linked GRN</th>
                <th className="text-center px-3 py-2">Status</th>
                <th className="text-left px-3 py-2">Reason</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={11} className="px-4 py-8 text-center text-muted-foreground">
                    {selectedLocation !== "All"
                      ? `No stock returns recorded for "${selectedLocation}". Use "+ New Stock Return" to return materials.`
                      : 'No stock returns recorded yet. Use "+ New Stock Return" for vendor rejections or unused factory material returns.'}
                  </td>
                </tr>
              ) : (
                filtered.map((r, idx) => {
                  const isVendor = r.return_type === "Return to Vendor";
                  const matchedGrn = r.linked_grn_no
                    ? grns.find((g) => g.grn_number === r.linked_grn_no) || null
                    : null;

                  return (
                    <tr
                      key={r.id}
                      className="border-b border-border/60 hover:bg-accent/5 transition-colors whitespace-nowrap"
                    >
                      <td className="px-3 py-2 mono text-muted-foreground">{idx + 1}</td>
                      <td className="px-3 py-2 mono text-muted-foreground">{fmtDateDMY(r.return_date)}</td>
                      <td className="px-3 py-2 mono font-semibold">
                        <button
                          type="button"
                          onClick={() => onViewVoucher({ kind: "RETURN", data: r })}
                          className="text-primary hover:underline cursor-pointer font-mono font-semibold"
                          title="Click to open Return Note PDF"
                        >
                          {r.return_no}
                        </button>
                      </td>
                      <td className="px-3 py-2">
                        <span
                          className={cn(
                            "inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold border",
                            isVendor
                              ? "bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-500/20"
                              : "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20"
                          )}
                        >
                          {r.return_type}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-muted-foreground">{r.location_name}</td>
                      <td className="px-3 py-2 font-medium text-foreground">{r.material_name}</td>
                      <td
                        className={cn(
                          "px-3 py-2 text-right tabular mono font-bold",
                          isVendor ? "text-destructive" : "text-emerald-600 dark:text-emerald-400"
                        )}
                      >
                        {isVendor ? "-" : "+"}
                        {fmtQty(r.quantity)} {r.uom}
                      </td>
                      <td className="px-3 py-2 text-muted-foreground max-w-[180px] truncate">
                        {isVendor ? r.vendor_name || "-" : r.project_code || "Factory Floor"}
                      </td>
                      <td className="px-3 py-2 mono">
                        {matchedGrn ? (
                          <button
                            type="button"
                            onClick={() => onViewGrn(matchedGrn)}
                            className="text-primary hover:underline cursor-pointer font-mono font-semibold"
                            title="Click to open Linked GRN PDF"
                          >
                            {r.linked_grn_no}
                          </button>
                        ) : (
                          <span className="text-muted-foreground">{r.linked_grn_no || "-"}</span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-center">
                        <span
                          className={cn(
                            "inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold",
                            r.status === "Completed"
                              ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                              : "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
                          )}
                        >
                          {r.status}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-muted-foreground max-w-[220px] truncate" title={r.reason}>
                        {r.reason}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* New Return Modal */}
      <Dialog open={isModalOpen} onOpenChange={setIsModalOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-base">New Stock Return</DialogTitle>
            <DialogDescription className="text-xs">
              Return defective goods to vendors (deducts stock) or return unused factory materials back to store (adds stock).
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2">
            {/* Return Type Toggle */}
            <div className="grid grid-cols-2 gap-2">
              {(["Return to Vendor", "Return from Production"] as const).map((rt) => (
                <button
                  key={rt}
                  type="button"
                  onClick={() => {
                    setReturnType(rt);
                    setStatus(rt === "Return to Vendor" ? "Pending Credit Note" : "Completed");
                  }}
                  className={cn(
                    "py-2 px-3 text-xs font-semibold rounded border transition-colors",
                    returnType === rt
                      ? "bg-primary text-primary-foreground border-primary"
                      : "bg-card text-muted-foreground border-border hover:text-foreground"
                  )}
                >
                  {rt === "Return to Vendor" ? "Return to Vendor (- Stock)" : "Return from Production (+ Stock)"}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs">Return Date *</Label>
                <Input type="date" value={returnDate} onChange={(e) => setReturnDate(e.target.value)} className="h-8 text-xs font-mono" />
              </div>

              <div className="space-y-1">
                <Label className="text-xs">
                  {returnType === "Return to Vendor" ? "From Storage Location *" : "To Storage Location *"}
                </Label>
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
                      Available at {locationName}:{" "}
                      <strong className={availAtLoc > 0 ? "text-emerald-600" : "text-destructive"}>
                        {fmtQty(availAtLoc)} {selectedMat.uom}
                      </strong>
                    </span>
                  )}
                </div>
                <select
                  value={materialId}
                  onChange={(e) => {
                    setMaterialId(e.target.value);
                    setLinkedGrnNo("");
                    setVendorName("");
                    setLinkedPoNo("");
                  }}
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

              {returnType === "Return to Vendor" ? (
                <>
                  <div className="space-y-1">
                    <Label className="text-xs">Linked GRN (Optional)</Label>
                    <select
                      value={linkedGrnNo}
                      onChange={(e) => handleSelectLinkedGrn(e.target.value)}
                      className="w-full h-8 px-2 text-xs rounded border border-border bg-card text-foreground font-mono focus:outline-none focus:ring-1 focus:ring-primary"
                    >
                      <option value="">Select GRN (auto-fills vendor)...</option>
                      {matchingGrnsForSelectedMat.map((g) => (
                        <option key={g.grnId} value={g.grnNumber}>
                          {g.grnNumber} — {g.vendorName} ({fmtQty(g.acceptedQty)} {g.uom})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs">Vendor / Supplier</Label>
                    <Input value={vendorName} onChange={(e) => setVendorName(e.target.value)} placeholder="Vendor name" className="h-8 text-xs" />
                  </div>
                </>
              ) : (
                <div className="sm:col-span-2 space-y-1">
                  <Label className="text-xs">Returned From Project (Optional)</Label>
                  <select
                    value={projectCode}
                    onChange={(e) => setProjectCode(e.target.value)}
                    className="w-full h-8 px-2 text-xs rounded border border-border bg-card text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                  >
                    <option value="">General Factory Floor</option>
                    {projectOptions.map((p) => (
                      <option key={p.code} value={p.code}>
                        {p.code} — {p.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="space-y-1">
                <Label className="text-xs">Return Quantity ({selectedMat?.uom || "Unit"}) *</Label>
                <Input
                  type="number"
                  step="any"
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  placeholder="0.00"
                  className="h-8 text-xs font-mono"
                />
              </div>

              {returnType === "Return to Vendor" && (
                <div className="space-y-1">
                  <Label className="text-xs">Return Status</Label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as any)}
                    className="w-full h-8 px-2 text-xs rounded border border-border bg-card text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                  >
                    <option value="Pending Credit Note">Pending Credit Note</option>
                    <option value="Completed">Completed</option>
                  </select>
                </div>
              )}

              <div className="sm:col-span-2 space-y-1">
                <Label className="text-xs">Reason *</Label>
                <Input
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder={
                    returnType === "Return to Vendor"
                      ? "e.g., Damaged / off-spec material rejected on inspection"
                      : "e.g., Surplus material returned after casting completion"
                  }
                  className="h-8 text-xs"
                />
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setIsModalOpen(false)}>
              Cancel
            </Button>
            <Button size="sm" onClick={handleSubmit} disabled={createMut.isPending}>
              {createMut.isPending ? "Saving..." : "Confirm Return"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
