import { useEffect, useMemo, useState } from "react";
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
import { ArrowRight, Plus, Search, ChevronLeft, ChevronRight } from "lucide-react";
import {
  ColumnFilterHeader,
  applyColumnFilters,
  emptyColumnFilterState,
  type ColumnFilterState,
} from "@/components/ui/column-filter";
import {
  createStockTransfer,
  getEffectiveMaterialStockAtLocation,
  type InventoryRawMaterial,
  type InventoryLocationStock,
  type InventoryStockTransfer,
  type GrnMaterialSummary,
  type InventoryStockLayer,
  resolveHistoricalLotAndRateForMaterial,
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

export function StockTransferTab({
  materials,
  locationStocks,
  grnSummaryMap,
  transfers,
  locationOptions,
  selectedLocation,
  onViewVoucher,
  stockLayers,
  grns,
  openOrders,
}: {
  materials: InventoryRawMaterial[];
  locationStocks: InventoryLocationStock[];
  grnSummaryMap: Map<string, GrnMaterialSummary>;
  transfers: InventoryStockTransfer[];
  locationOptions: string[];
  selectedLocation: string;
  onViewVoucher: (doc: InventoryVoucherDoc) => void;
  stockLayers?: InventoryStockLayer[];
  grns?: any[];
  openOrders?: any[];
}) {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [colFilters, setColFilters] = useState<ColumnFilterState>(emptyColumnFilterState);
  const [pageSize, setPageSize] = useState<string>("15");
  const [currentPage, setCurrentPage] = useState<number>(1);

  useEffect(() => {
    setCurrentPage(1);
  }, [search, selectedLocation, colFilters]);

  // Modal state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [transferDate, setTransferDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [fromLocation, setFromLocation] = useState("");
  const [toLocation, setToLocation] = useState("");
  const [materialId, setMaterialId] = useState("");
  const [quantity, setQuantity] = useState("");
  const [vehicleNo, setVehicleNo] = useState("");
  const [driverName, setDriverName] = useState("");
  const [requestedBy, setRequestedBy] = useState("");
  const [remarks, setRemarks] = useState("");

  const createMut = useMutation({
    mutationFn: createStockTransfer,
    onSuccess: (created) => {
      toast.success(
        `Transferred ${fmtQty(created.quantity)} ${created.uom} of ${created.material_name}: ${created.from_location} → ${created.to_location} (${created.transfer_no})`
      );
      qc.invalidateQueries({ queryKey: ["inventory_raw_materials"] });
      qc.invalidateQueries({ queryKey: ["inventory_location_stock"] });
      qc.invalidateQueries({ queryKey: ["inventory_stock_transfers"] });
      qc.invalidateQueries({ queryKey: ["inventory_transactions"] });
      setIsModalOpen(false);
    },
    onError: (err: any) => toast.error(err?.message || "Failed to transfer stock"),
  });

  const selectedMat = useMemo(() => materials.find((m) => m.id === materialId) || null, [materials, materialId]);
  const availFrom = useMemo(() => {
    if (!selectedMat || !fromLocation) return 0;
    return getEffectiveMaterialStockAtLocation(selectedMat, locationStocks, fromLocation);
  }, [selectedMat, locationStocks, fromLocation]);

  const openModal = () => {
    const defFrom = selectedLocation !== "All" ? selectedLocation : locationOptions[0] || "Main Yard";
    const defTo = locationOptions.find((l) => l.toLowerCase() !== defFrom.toLowerCase()) || "";
    setTransferDate(new Date().toISOString().slice(0, 10));
    setFromLocation(defFrom);
    setToLocation(defTo);
    const firstWithStock =
      materials.find((m) => getEffectiveMaterialStockAtLocation(m, locationStocks, defFrom) > 0) ||
      materials[0];
    setMaterialId(firstWithStock?.id || "");
    setQuantity("");
    setVehicleNo("");
    setDriverName("");
    setRequestedBy("");
    setRemarks("");
    setIsModalOpen(true);
  };

  const transfersWithResolvedLots = useMemo(() => {
    return transfers.map((t) => {
      let lotNo = t.batch_lot_no;
      if (!lotNo || lotNo === "—" || lotNo === "-") {
        const resolved = resolveHistoricalLotAndRateForMaterial({
          materialId: t.material_id,
          materialName: t.material_name,
          materials,
          stockLayers,
          grns,
          orders: openOrders,
          locationName: t.from_location,
          targetDate: t.transfer_date,
        });
        if (resolved.lotNo && resolved.lotNo !== "—" && resolved.lotNo !== "-") {
          lotNo = resolved.lotNo;
        }
      }
      return {
        ...t,
        resolvedLotNo: lotNo && lotNo !== "—" && lotNo !== "-" ? lotNo : null,
      };
    });
  }, [transfers, materials, stockLayers, grns, openOrders]);

  const filtered = useMemo(() => {
    return transfersWithResolvedLots.filter((t) => {
      if (selectedLocation !== "All") {
        const locLower = selectedLocation.toLowerCase();
        if (t.from_location.toLowerCase() !== locLower && t.to_location.toLowerCase() !== locLower) {
          return false;
        }
      }
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const hit =
          t.transfer_no.toLowerCase().includes(q) ||
          t.material_name.toLowerCase().includes(q) ||
          (t.resolvedLotNo || t.batch_lot_no || "").toLowerCase().includes(q) ||
          t.from_location.toLowerCase().includes(q) ||
          t.to_location.toLowerCase().includes(q) ||
          (t.vehicle_no || "").toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [transfersWithResolvedLots, selectedLocation, search]);

  const colFiltered = useMemo(() => {
    return applyColumnFilters(filtered, colFilters, (t, key) => {
      if (key === "transfer_date") return fmtDateDMY(t.transfer_date);
      if (key === "transfer_no") return t.transfer_no || "";
      if (key === "material_name") return t.material_name || "";
      if (key === "lot_no") return t.resolvedLotNo || t.batch_lot_no || "";
      if (key === "from_location") return t.from_location || "";
      if (key === "to_location") return t.to_location || "";
      if (key === "quantity") return `${fmtQty(t.quantity)} ${t.uom}`;
      if (key === "vehicle_no") return t.vehicle_no || "";
      if (key === "status") return t.status || "";
      return String((t as any)[key] ?? "");
    });
  }, [filtered, colFilters]);

  const rowsPerPage = pageSize === "all" ? colFiltered.length : Number(pageSize);
  const totalPages = pageSize === "all" ? 1 : Math.max(1, Math.ceil(colFiltered.length / (rowsPerPage || 1)));
  const startIndex = pageSize === "all" ? 0 : (currentPage - 1) * rowsPerPage;

  const paginatedRows = useMemo(() => {
    if (pageSize === "all") return colFiltered;
    return colFiltered.slice(startIndex, startIndex + rowsPerPage);
  }, [colFiltered, pageSize, startIndex, rowsPerPage]);

  const handleSubmit = () => {
    if (!fromLocation || !toLocation) {
      toast.error("Select both From Location and To Location.");
      return;
    }
    if (fromLocation.toLowerCase() === toLocation.toLowerCase()) {
      toast.error("From Location and To Location cannot be the same.");
      return;
    }
    if (!materialId) {
      toast.error("Select a raw material.");
      return;
    }
    const q = Number(quantity);
    if (isNaN(q) || q <= 0) {
      toast.error("Enter a valid transfer quantity.");
      return;
    }
    createMut.mutate({
      transfer_date: transferDate,
      from_location: fromLocation,
      to_location: toLocation,
      material_id: materialId,
      quantity: q,
      vehicle_no: vehicleNo || undefined,
      driver_name: driverName || undefined,
      requested_by: requestedBy || undefined,
      remarks: remarks || undefined,
    });
  };

  return (
    <div className="space-y-2.5">
      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-muted/20 px-3 py-2 rounded-sm border border-border">
        <div className="flex items-center gap-2.5 flex-wrap flex-1">
          {/* Search moved to the left */}
          <div className="relative w-full sm:w-64">
            <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search transfer no, location, material..."
              className="h-7 pl-8 text-xs bg-card"
            />
          </div>

          {(search.trim() || Object.keys(colFilters.selected).some((k) => colFilters.selected[k]?.length > 0) || colFilters.sortKey) && (
            <button
              type="button"
              onClick={() => {
                setSearch("");
                setColFilters(emptyColumnFilterState);
                setCurrentPage(1);
              }}
              className="text-[11px] text-muted-foreground hover:text-foreground underline decoration-dotted"
            >
              Reset
            </button>
          )}
        </div>

        <Button size="sm" className="h-7 text-xs gap-1.5 font-semibold shrink-0" onClick={openModal}>
          <Plus className="h-3.5 w-3.5" /> New Stock Transfer
        </Button>
      </div>

      {/* Table */}
      <div className="border border-border rounded-sm bg-card overflow-hidden">
        <div className="overflow-x-auto max-h-[62vh] overflow-y-auto">
          <table className="w-full text-xs">
            <thead className="bg-muted sticky top-0 z-10 border-b border-border shadow-xs">
              <tr className="text-[10px] uppercase tracking-wider mono text-muted-foreground whitespace-nowrap">
                <th className="text-left px-3 py-2 w-12">S.No</th>
                <th className="text-left px-3 py-2">
                  <ColumnFilterHeader
                    label="Date"
                    columnKey="transfer_date"
                    data={filtered}
                    accessor={(t) => fmtDateDMY(t.transfer_date)}
                    state={colFilters}
                    onStateChange={setColFilters}
                    className="text-[10px] uppercase tracking-wider mono text-muted-foreground font-semibold"
                  />
                </th>
                <th className="text-left px-3 py-2">
                  <ColumnFilterHeader
                    label="Transfer No"
                    columnKey="transfer_no"
                    data={filtered}
                    accessor={(t) => t.transfer_no || ""}
                    state={colFilters}
                    onStateChange={setColFilters}
                    className="text-[10px] uppercase tracking-wider mono text-muted-foreground font-semibold"
                  />
                </th>
                <th className="text-left px-3 py-2">
                  <ColumnFilterHeader
                    label="Raw Material"
                    columnKey="material_name"
                    data={filtered}
                    accessor={(t) => t.material_name || ""}
                    state={colFilters}
                    onStateChange={setColFilters}
                    className="text-[10px] uppercase tracking-wider mono text-muted-foreground font-semibold"
                  />
                </th>
                <th className="text-left px-3 py-2">
                  <ColumnFilterHeader
                    label="LOT NO"
                    columnKey="lot_no"
                    data={filtered}
                    accessor={(t) => t.resolvedLotNo || t.batch_lot_no || ""}
                    state={colFilters}
                    onStateChange={setColFilters}
                    className="text-[10px] uppercase tracking-wider mono text-muted-foreground font-semibold"
                  />
                </th>
                <th className="text-left px-3 py-2">
                  <ColumnFilterHeader
                    label="From Location"
                    columnKey="from_location"
                    data={filtered}
                    accessor={(t) => t.from_location || ""}
                    state={colFilters}
                    onStateChange={setColFilters}
                    className="text-[10px] uppercase tracking-wider mono text-muted-foreground font-semibold"
                  />
                </th>
                <th className="text-center px-2 py-2 w-8"></th>
                <th className="text-left px-3 py-2">
                  <ColumnFilterHeader
                    label="To Location"
                    columnKey="to_location"
                    data={filtered}
                    accessor={(t) => t.to_location || ""}
                    state={colFilters}
                    onStateChange={setColFilters}
                    className="text-[10px] uppercase tracking-wider mono text-muted-foreground font-semibold"
                  />
                </th>
                <th className="text-right px-3 py-2">
                  <div className="flex justify-end">
                    <ColumnFilterHeader
                      label="Quantity"
                      columnKey="quantity"
                      data={filtered}
                      accessor={(t) => `${fmtQty(t.quantity)} ${t.uom}`}
                      state={colFilters}
                      onStateChange={setColFilters}
                      className="text-[10px] uppercase tracking-wider mono text-muted-foreground font-semibold"
                    />
                  </div>
                </th>
                <th className="text-left px-3 py-2">
                  <ColumnFilterHeader
                    label="Vehicle"
                    columnKey="vehicle_no"
                    data={filtered}
                    accessor={(t) => t.vehicle_no || ""}
                    state={colFilters}
                    onStateChange={setColFilters}
                    className="text-[10px] uppercase tracking-wider mono text-muted-foreground font-semibold"
                  />
                </th>
                <th className="text-center px-3 py-2">
                  <div className="flex justify-center">
                    <ColumnFilterHeader
                      label="Status"
                      columnKey="status"
                      data={filtered}
                      accessor={(t) => t.status || ""}
                      state={colFilters}
                      onStateChange={setColFilters}
                      className="text-[10px] uppercase tracking-wider mono text-muted-foreground font-semibold"
                    />
                  </div>
                </th>
              </tr>
            </thead>
            <tbody>
              {colFiltered.length === 0 ? (
                <tr>
                  <td colSpan={11} className="px-4 py-8 text-center text-muted-foreground">
                    {selectedLocation !== "All"
                      ? `No inter-location stock transfers recorded for "${selectedLocation}". Click "+ New Stock Transfer" to transfer materials.`
                      : 'No inter-location stock transfers recorded yet. Click "+ New Stock Transfer" to transfer materials between yards or plants.'}
                  </td>
                </tr>
              ) : (
                paginatedRows.map((t, idx) => (
                  <tr
                    key={t.id}
                    className="border-b border-border/60 hover:bg-accent/5 transition-colors whitespace-nowrap"
                  >
                    <td className="px-3 py-2 mono text-muted-foreground">{startIndex + idx + 1}</td>
                    <td className="px-3 py-2 mono text-muted-foreground">{fmtDateDMY(t.transfer_date)}</td>
                    <td className="px-3 py-2 mono font-semibold">
                      <button
                        type="button"
                        onClick={() =>
                          onViewVoucher({
                            kind: "TRANSFER",
                            data: { ...t, batch_lot_no: t.resolvedLotNo || t.batch_lot_no },
                          })
                        }
                        className="text-primary hover:underline cursor-pointer font-mono font-semibold"
                        title="Click to open Stock Transfer Note PDF"
                      >
                        {t.transfer_no}
                      </button>
                    </td>
                    <td className="px-3 py-2 font-medium text-foreground">{t.material_name}</td>
                    <td className="px-3 py-2 mono font-mono text-[11px]">
                      {t.resolvedLotNo || t.batch_lot_no ? (
                        <span className="inline-block px-1.5 py-0.5 rounded bg-muted/60 text-foreground font-mono text-[10px]">
                          {t.resolvedLotNo || t.batch_lot_no}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-rose-700 dark:text-rose-400 font-medium">{t.from_location}</td>
                    <td className="px-2 py-2 text-center text-muted-foreground">
                      <ArrowRight className="h-3.5 w-3.5 inline" />
                    </td>
                    <td className="px-3 py-2 text-emerald-700 dark:text-emerald-400 font-medium">{t.to_location}</td>
                    <td className="px-3 py-2 text-right tabular mono font-bold text-foreground">
                      {fmtQty(t.quantity)} {t.uom}
                    </td>
                    <td className="px-3 py-2 mono text-muted-foreground">{t.vehicle_no || "-"}</td>
                    <td className="px-3 py-2 text-center">
                      <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
                        {t.status}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Controls */}
        <div className="px-3 py-2 border-t border-border bg-card flex flex-col sm:flex-row items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span>Rows per page:</span>
              <select
                value={pageSize}
                onChange={(e) => {
                  setPageSize(e.target.value);
                  setCurrentPage(1);
                }}
                className="h-7 text-xs rounded border border-border bg-card px-2 text-foreground focus:outline-none focus:ring-1 focus:ring-primary font-mono"
              >
                <option value="15">15</option>
                <option value="25">25</option>
                <option value="50">50</option>
                <option value="100">100</option>
                <option value="all">All</option>
              </select>
            </div>
            <span className="text-[11px] text-muted-foreground font-mono">
              Showing {colFiltered.length === 0 ? 0 : startIndex + 1} to{" "}
              {Math.min(startIndex + rowsPerPage, colFiltered.length)} of {colFiltered.length} entries
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <Button
              variant="outline"
              size="sm"
              disabled={currentPage <= 1 || pageSize === "all"}
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              className="h-7 px-2 text-xs"
            >
              <ChevronLeft className="h-3.5 w-3.5 mr-0.5" /> Previous
            </Button>
            <span className="px-2 font-mono text-[11px] font-medium text-foreground">
              Page {currentPage} of {totalPages}
            </span>
            <Button
              variant="outline"
              size="sm"
              disabled={currentPage >= totalPages || pageSize === "all"}
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              className="h-7 px-2 text-xs"
            >
              Next <ChevronRight className="h-3.5 w-3.5 ml-0.5" />
            </Button>
          </div>
        </div>
      </div>

      {/* New Transfer Modal */}
      <Dialog open={isModalOpen} onOpenChange={setIsModalOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-base">New Inter-Location Stock Transfer</DialogTitle>
            <DialogDescription className="text-xs">
              Transfer stock from one warehouse/yard/plant to another. Deducts from source location and adds to destination atomically.
            </DialogDescription>
          </DialogHeader>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 py-2">
            <div className="space-y-1">
              <Label className="text-xs">Transfer Date *</Label>
              <Input type="date" value={transferDate} onChange={(e) => setTransferDate(e.target.value)} className="h-8 text-xs font-mono" />
            </div>

            <div className="space-y-1">
              <Label className="text-xs">Vehicle Number</Label>
              <Input value={vehicleNo} onChange={(e) => setVehicleNo(e.target.value)} placeholder="e.g., TN 09 BK 4102" className="h-8 text-xs font-mono" />
            </div>

            <div className="space-y-1">
              <Label className="text-xs">From Storage Location *</Label>
              <select
                value={fromLocation}
                onChange={(e) => setFromLocation(e.target.value)}
                className="w-full h-8 px-2 text-xs rounded border border-border bg-card text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
              >
                {locationOptions.map((loc) => (
                  <option key={loc} value={loc}>
                    {loc}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <Label className="text-xs">To Storage Location *</Label>
              <select
                value={toLocation}
                onChange={(e) => setToLocation(e.target.value)}
                className="w-full h-8 px-2 text-xs rounded border border-border bg-card text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
              >
                <option value="">Select destination...</option>
                {locationOptions
                  .filter((l) => l.toLowerCase() !== fromLocation.toLowerCase())
                  .map((loc) => (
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
                    Available at {fromLocation}:{" "}
                    <strong className={availFrom > 0 ? "text-emerald-600" : "text-destructive"}>
                      {fmtQty(availFrom)} {selectedMat.uom}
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
              <Label className="text-xs">Transfer Quantity ({selectedMat?.uom || "Unit"}) *</Label>
              <Input
                type="number"
                step="any"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                placeholder="0.00"
                className="h-8 text-xs font-mono"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs">Driver / Requested By</Label>
              <Input value={requestedBy} onChange={(e) => setRequestedBy(e.target.value)} placeholder="e.g., Site Store In-Charge" className="h-8 text-xs" />
            </div>

            <div className="sm:col-span-2 space-y-1">
              <Label className="text-xs">Remarks</Label>
              <Input value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="e.g., Urgent requirement for casting bed #2" className="h-8 text-xs" />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setIsModalOpen(false)}>
              Cancel
            </Button>
            <Button size="sm" onClick={handleSubmit} disabled={createMut.isPending}>
              {createMut.isPending ? "Transferring..." : "Confirm Transfer"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
