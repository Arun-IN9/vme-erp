import { useMemo, useState, useEffect } from "react";
import { Link } from "@tanstack/react-router";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Search, ExternalLink, ChevronDown, ChevronLeft, ChevronRight, Check, X, MapPin } from "lucide-react";
import { cn } from "@/lib/utils";
import type { GoodsReceivedNote } from "@/lib/purchase-module-types";
import {
  isGrnQcPassed,
  extractGrnItemLabel,
  resolveInventoryMaterial,
  convertQuantityToMaterialUom,
  getPoRateForGrnItem,
  type InventoryRawMaterial,
} from "@/lib/inventory-service";
import {
  ColumnFilterHeader,
  applyColumnFilters,
  emptyColumnFilterState,
  type ColumnFilterState,
} from "@/components/ui/column-filter";

function fmtQty(val: number): string {
  const n = Number(val) || 0;
  if (Math.abs(n) < 0.00001) return "0";
  return n % 1 === 0
    ? n.toLocaleString("en-IN")
    : n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 4 });
}

function fmtDateDMY(dateStr?: string): string {
  if (!dateStr) return "-";
  const clean = dateStr.slice(0, 10);
  const parts = clean.split("-");
  if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
  return clean;
}

export function StockInwardTab({
  grns,
  materials,
  selectedLocation,
  storageLocations = [],
  onSelectLocation,
  openOrders = [],
  selectedMaterialFilter = "All",
  onSelectMaterialFilter,
  onViewGrn,
}: {
  grns: GoodsReceivedNote[];
  materials: InventoryRawMaterial[];
  selectedLocation: string;
  storageLocations?: Array<{ label: string }>;
  onSelectLocation?: (loc: string) => void;
  openOrders?: any[];
  selectedMaterialFilter?: string;
  onSelectMaterialFilter?: (m: string) => void;
  onViewGrn: (grn: GoodsReceivedNote) => void;
}) {
  const [search, setSearch] = useState("");
  const [vendorFilter, setVendorFilter] = useState("All");
  const [materialFilter, setMaterialFilter] = useState(selectedMaterialFilter || "All");
  const [materialSearch, setMaterialSearch] = useState("");
  const [isMaterialPopoverOpen, setIsMaterialPopoverOpen] = useState(false);
  const [locationDropdownOpen, setLocationDropdownOpen] = useState(false);
  const [locationSearch, setLocationSearch] = useState("");

  // Column filtering & pagination
  const [colFilters, setColFilters] = useState<ColumnFilterState>(emptyColumnFilterState);
  const [pageSize, setPageSize] = useState<string>("15");
  const [currentPage, setCurrentPage] = useState<number>(1);

  const filteredLocationOptions = useMemo(() => {
    const q = locationSearch.trim().toLowerCase();
    if (!q) return storageLocations;
    return storageLocations.filter((l) => l.label.toLowerCase().includes(q));
  }, [storageLocations, locationSearch]);

  useEffect(() => {
    if (selectedMaterialFilter) {
      setMaterialFilter(selectedMaterialFilter);
    }
  }, [selectedMaterialFilter]);

  useEffect(() => {
    setCurrentPage(1);
  }, [search, vendorFilter, materialFilter, selectedLocation, colFilters]);

  const inwardRows = useMemo(() => {
    const rows: Array<{
      key: string;
      grn: GoodsReceivedNote;
      receiptDate: string;
      grnNumber: string;
      poNumber: string;
      vendorName: string;
      location: string;
      materialName: string;
      lotNo: string;
      receivedQty: number;
      acceptedQty: number;
      uom: string;
      rate: number;
      value: number;
      qcResult: string;
    }> = [];

    const sorted = [...grns]
      .filter((g) => isGrnQcPassed(g))
      .sort((a, b) => {
        const ta = new Date(a.receipt_date || a.created_at || 0).getTime();
        const tb = new Date(b.receipt_date || b.created_at || 0).getTime();
        if (tb !== ta) return tb - ta;
        return String(b.grn_number || "").localeCompare(String(a.grn_number || ""));
      });

    sorted.forEach((grn) => {
      (grn.items || []).forEach((item, idx) => {
        const accepted =
          item.accepted_qty !== undefined && item.accepted_qty !== null
            ? Number(item.accepted_qty)
            : Math.max(0, (Number(item.received_qty) || 0) - (Number(item.rejected_qty) || 0));
        if (accepted <= 0) return;

        const label = extractGrnItemLabel(item);
        const mat = resolveInventoryMaterial(materials, label);
        const targetUom = mat?.uom || item.uom || "Nos";
        const rawRec = item.received_qty !== undefined && item.received_qty !== null ? Number(item.received_qty) : accepted;
        const convRec = convertQuantityToMaterialUom(rawRec, item.uom, targetUom);
        const convAcc = convertQuantityToMaterialUom(accepted, item.uom, targetUom);

        const loc = item.storage_location || grn.storage_location || "Main Yard";
        if (selectedLocation !== "All") {
          const target = selectedLocation.trim().toLowerCase();
          if (loc.trim().toLowerCase() !== target) return;
        }

        const lotNo =
          item.batch_lot_no ||
          (grn as any).batch_lot_number ||
          grn.delivery_challan_no ||
          "-";

        const rate = getPoRateForGrnItem(grn, item, openOrders) || Number(mat?.unit_rate) || 0;
        const lineValue = Math.round(convAcc * rate * 100) / 100;

        rows.push({
          key: `${grn.id}-${idx}`,
          grn,
          receiptDate: grn.receipt_date || (grn.created_at ? grn.created_at.slice(0, 10) : ""),
          grnNumber: grn.grn_number || "-",
          poNumber: grn.po_number || "-",
          vendorName: grn.vendor_name || "-",
          location: loc,
          materialName: mat?.material_name || label || "Material",
          lotNo,
          receivedQty: convRec,
          acceptedQty: convAcc,
          uom: targetUom,
          rate,
          value: lineValue,
          qcResult: grn.qc_test_result || "Pass",
        });
      });
    });

    return rows;
  }, [grns, materials, openOrders, selectedLocation]);

  const uniqueVendors = useMemo(() => {
    const set = new Set<string>();
    inwardRows.forEach((r) => {
      if (r.vendorName && r.vendorName !== "-") set.add(r.vendorName);
    });
    return Array.from(set).sort();
  }, [inwardRows]);

  const uniqueMaterials = useMemo(() => {
    const set = new Set<string>();
    inwardRows.forEach((r) => {
      if (r.materialName) set.add(r.materialName);
    });
    materials.forEach((m) => {
      if (m.material_name) set.add(m.material_name);
    });
    return Array.from(set).sort();
  }, [inwardRows, materials]);

  const filtered = useMemo(() => {
    return inwardRows.filter((r) => {
      if (vendorFilter !== "All" && r.vendorName !== vendorFilter) return false;
      if (materialFilter !== "All" && r.materialName !== materialFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const hit =
          r.grnNumber.toLowerCase().includes(q) ||
          r.poNumber.toLowerCase().includes(q) ||
          r.vendorName.toLowerCase().includes(q) ||
          r.materialName.toLowerCase().includes(q) ||
          r.lotNo.toLowerCase().includes(q) ||
          r.location.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [inwardRows, vendorFilter, materialFilter, search]);

  const colFiltered = useMemo(() => {
    return applyColumnFilters(filtered, colFilters, (r, key) => {
      if (key === "receiptDate") return fmtDateDMY(r.receiptDate);
      if (key === "grnNumber") return r.grnNumber || "";
      if (key === "poNumber") return r.poNumber || "";
      if (key === "vendorName") return r.vendorName || "";
      if (key === "location") return r.location || "";
      if (key === "materialName") return r.materialName || "";
      if (key === "lotNo") return r.lotNo || "";
      if (key === "receivedQty") return `${fmtQty(r.receivedQty)} ${r.uom}`;
      if (key === "acceptedQty") return `+${fmtQty(r.acceptedQty)} ${r.uom}`;
      if (key === "rate") return r.rate > 0 ? `₹${r.rate.toLocaleString("en-IN")}` : "-";
      if (key === "value") return r.value > 0 ? `₹${Math.round(r.value).toLocaleString("en-IN")}` : "-";
      return String((r as any)[key] ?? "");
    });
  }, [filtered, colFilters]);

  const rowsPerPage = pageSize === "all" ? colFiltered.length : Number(pageSize);
  const totalPages = pageSize === "all" ? 1 : Math.max(1, Math.ceil(colFiltered.length / (rowsPerPage || 1)));
  const startIndex = pageSize === "all" ? 0 : (currentPage - 1) * rowsPerPage;

  const paginatedRows = useMemo(() => {
    if (pageSize === "all") return colFiltered;
    return colFiltered.slice(startIndex, startIndex + rowsPerPage);
  }, [colFiltered, pageSize, startIndex, rowsPerPage]);

  return (
    <div className="space-y-2.5">
      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-muted/20 px-3 py-2 rounded-sm border border-border">
        <div className="flex items-center gap-2.5 flex-wrap flex-1">
          {/* Search field moved to the far left */}
          <div className="relative w-full sm:w-60">
            <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search GRN, PO, lot, vendor..."
              className="h-7 pl-8 text-xs bg-card"
            />
          </div>

          {/* Location Filter embedded in the card above the table */}
          {onSelectLocation && (
            <div className="flex items-center gap-1.5 shrink-0">
              <span className="text-[11px] font-semibold mono uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                <MapPin className="h-3.5 w-3.5 text-primary" /> Location:
              </span>
              <Popover open={locationDropdownOpen} onOpenChange={setLocationDropdownOpen}>
                <PopoverTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className={cn(
                      "h-7 min-w-[140px] max-w-[200px] justify-between text-xs font-mono bg-card px-2.5",
                      selectedLocation !== "All" && "border-primary text-primary bg-primary/5"
                    )}
                  >
                    <span className="truncate">
                      {selectedLocation === "All"
                        ? `All Locations (${storageLocations.length})`
                        : selectedLocation}
                    </span>
                    <ChevronDown className="h-3.5 w-3.5 opacity-60 shrink-0 ml-1.5" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-[260px] p-2" align="start">
                  <div className="relative mb-2">
                    <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-2 top-1/2 -translate-y-1/2" />
                    <Input
                      value={locationSearch}
                      onChange={(e) => setLocationSearch(e.target.value)}
                      placeholder="Search storage location..."
                      className="h-7 pl-7 pr-7 text-xs"
                      autoFocus
                    />
                    {locationSearch && (
                      <button
                        type="button"
                        onClick={() => setLocationSearch("")}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                  <div className="max-h-56 overflow-y-auto space-y-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        onSelectLocation?.("All");
                        setLocationDropdownOpen(false);
                        setLocationSearch("");
                      }}
                      className={cn(
                        "w-full flex items-center justify-between px-2 py-1.5 rounded text-xs text-left hover:bg-accent transition-colors",
                        selectedLocation === "All" && "bg-primary/10 text-primary font-semibold"
                      )}
                    >
                      <span className="truncate">All Locations</span>
                      {selectedLocation === "All" && <Check className="h-3.5 w-3.5 text-primary shrink-0" />}
                    </button>

                    {filteredLocationOptions.length === 0 ? (
                      <div className="px-2 py-4 text-center text-[11px] text-muted-foreground">
                        No storage locations match "{locationSearch}".
                      </div>
                    ) : (
                      filteredLocationOptions.map((loc) => {
                        const isSelected = selectedLocation.toLowerCase() === loc.label.toLowerCase();
                        return (
                          <button
                            key={loc.label}
                            type="button"
                            onClick={() => {
                              onSelectLocation?.(loc.label);
                              setLocationDropdownOpen(false);
                              setLocationSearch("");
                            }}
                            className={cn(
                              "w-full flex items-center justify-between px-2 py-1.5 rounded text-xs text-left hover:bg-accent transition-colors",
                              isSelected && "bg-primary/10 text-primary font-semibold"
                            )}
                          >
                            <span className="truncate pr-2">{loc.label}</span>
                            {isSelected && <Check className="h-3.5 w-3.5 text-primary shrink-0" />}
                          </button>
                        );
                      })
                    )}
                  </div>
                </PopoverContent>
              </Popover>

              {selectedLocation !== "All" && (
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="h-7 w-7 text-muted-foreground hover:text-foreground"
                  onClick={() => onSelectLocation("All")}
                  title="Clear location filter"
                >
                  <X className="h-3.5 w-3.5" />
                </Button>
              )}
            </div>
          )}

          {/* Vendor Filter */}
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-semibold mono uppercase tracking-wider text-muted-foreground">Vendor:</span>
            <select
              value={vendorFilter}
              onChange={(e) => setVendorFilter(e.target.value)}
              className="h-7 px-2 text-xs rounded border border-border bg-card text-foreground font-mono focus:outline-none focus:ring-1 focus:ring-primary max-w-[200px]"
            >
              <option value="All">All Vendors ({uniqueVendors.length})</option>
              {uniqueVendors.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          </div>

          {/* Raw Material Searchable Dropdown Filter */}
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-semibold mono uppercase tracking-wider text-muted-foreground">Raw Material:</span>
            <Popover open={isMaterialPopoverOpen} onOpenChange={setIsMaterialPopoverOpen}>
              <PopoverTrigger asChild>
                <Button
                  variant="outline"
                  size="sm"
                  className={cn(
                    "h-7 text-xs justify-between max-w-[240px] font-normal truncate px-2 border-border bg-card",
                    materialFilter !== "All" && "border-primary/50 text-primary font-medium"
                  )}
                >
                  <span className="truncate">
                    {materialFilter === "All" ? `All Materials (${uniqueMaterials.length})` : materialFilter}
                  </span>
                  <ChevronDown className="h-3.5 w-3.5 opacity-50 shrink-0 ml-1" />
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-72 p-2 text-xs" align="start">
                <div className="relative mb-2">
                  <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-2 top-1/2 -translate-y-1/2" />
                  <Input
                    value={materialSearch}
                    onChange={(e) => setMaterialSearch(e.target.value)}
                    placeholder="Search raw material..."
                    className="h-7 pl-7 text-xs"
                    autoFocus
                  />
                  {materialSearch && (
                    <button
                      type="button"
                      onClick={() => setMaterialSearch("")}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </div>
                <div className="max-h-56 overflow-y-auto space-y-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setMaterialFilter("All");
                      onSelectMaterialFilter?.("All");
                      setIsMaterialPopoverOpen(false);
                      setMaterialSearch("");
                    }}
                    className={cn(
                      "w-full text-left px-2 py-1.5 rounded hover:bg-muted text-xs transition-colors flex items-center justify-between",
                      materialFilter === "All" && "bg-primary/10 text-primary font-semibold"
                    )}
                  >
                    <span>All Raw Materials ({uniqueMaterials.length})</span>
                    {materialFilter === "All" && <Check className="h-3.5 w-3.5" />}
                  </button>
                  {uniqueMaterials
                    .filter((m) => !materialSearch.trim() || m.toLowerCase().includes(materialSearch.toLowerCase()))
                    .map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => {
                          setMaterialFilter(m);
                          onSelectMaterialFilter?.(m);
                          setIsMaterialPopoverOpen(false);
                          setMaterialSearch("");
                        }}
                        className={cn(
                          "w-full text-left px-2 py-1.5 rounded hover:bg-muted text-xs transition-colors flex items-center justify-between truncate",
                          materialFilter === m && "bg-primary/10 text-primary font-semibold"
                        )}
                      >
                        <span className="truncate">{m}</span>
                        {materialFilter === m && <Check className="h-3.5 w-3.5 shrink-0" />}
                      </button>
                    ))}
                </div>
              </PopoverContent>
            </Popover>
            {materialFilter !== "All" && (
              <Button
                variant="ghost"
                size="sm"
                className="h-7 px-1.5 text-xs text-muted-foreground hover:text-foreground"
                onClick={() => {
                  setMaterialFilter("All");
                  onSelectMaterialFilter?.("All");
                }}
                title="Clear raw material filter"
              >
                <X className="h-3 w-3" />
              </Button>
            )}
          </div>

          {(vendorFilter !== "All" || materialFilter !== "All" || search.trim() || selectedLocation !== "All" || Object.keys(colFilters.selected).some((k) => colFilters.selected[k]?.length > 0) || colFilters.sortKey) && (
            <button
              type="button"
              onClick={() => {
                setVendorFilter("All");
                setMaterialFilter("All");
                onSelectMaterialFilter?.("All");
                setSearch("");
                setColFilters(emptyColumnFilterState);
                onSelectLocation?.("All");
                setCurrentPage(1);
              }}
              className="text-[11px] text-muted-foreground hover:text-foreground underline decoration-dotted"
            >
              Reset
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Link to="/accounts/purchases" search={{ tab: "grn" } as any}>
            <Button size="sm" variant="outline" className="h-7 text-xs gap-1.5">
              <ExternalLink className="h-3 w-3" /> Record GRN in Purchases
            </Button>
          </Link>
        </div>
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
                    label="Receipt Date"
                    columnKey="receiptDate"
                    data={filtered}
                    accessor={(r) => fmtDateDMY(r.receiptDate)}
                    state={colFilters}
                    onStateChange={setColFilters}
                    className="text-[10px] uppercase tracking-wider mono text-muted-foreground font-semibold"
                  />
                </th>
                <th className="text-left px-3 py-2">
                  <ColumnFilterHeader
                    label="GRN Number"
                    columnKey="grnNumber"
                    data={filtered}
                    accessor={(r) => r.grnNumber || ""}
                    state={colFilters}
                    onStateChange={setColFilters}
                    className="text-[10px] uppercase tracking-wider mono text-muted-foreground font-semibold"
                  />
                </th>
                <th className="text-left px-3 py-2">
                  <ColumnFilterHeader
                    label="PO / WO"
                    columnKey="poNumber"
                    data={filtered}
                    accessor={(r) => r.poNumber || ""}
                    state={colFilters}
                    onStateChange={setColFilters}
                    className="text-[10px] uppercase tracking-wider mono text-muted-foreground font-semibold"
                  />
                </th>
                <th className="text-left px-3 py-2">
                  <ColumnFilterHeader
                    label="Vendor / Supplier"
                    columnKey="vendorName"
                    data={filtered}
                    accessor={(r) => r.vendorName || ""}
                    state={colFilters}
                    onStateChange={setColFilters}
                    className="text-[10px] uppercase tracking-wider mono text-muted-foreground font-semibold"
                  />
                </th>
                <th className="text-left px-3 py-2">
                  <ColumnFilterHeader
                    label="Storage Location"
                    columnKey="location"
                    data={filtered}
                    accessor={(r) => r.location || ""}
                    state={colFilters}
                    onStateChange={setColFilters}
                    className="text-[10px] uppercase tracking-wider mono text-muted-foreground font-semibold"
                  />
                </th>
                <th className="text-left px-3 py-2">
                  <ColumnFilterHeader
                    label="Raw Material"
                    columnKey="materialName"
                    data={filtered}
                    accessor={(r) => r.materialName || ""}
                    state={colFilters}
                    onStateChange={setColFilters}
                    className="text-[10px] uppercase tracking-wider mono text-muted-foreground font-semibold"
                  />
                </th>
                <th className="text-left px-3 py-2">
                  <ColumnFilterHeader
                    label="LOT"
                    columnKey="lotNo"
                    data={filtered}
                    accessor={(r) => r.lotNo || ""}
                    state={colFilters}
                    onStateChange={setColFilters}
                    className="text-[10px] uppercase tracking-wider mono text-muted-foreground font-semibold"
                  />
                </th>
                <th className="text-right px-3 py-2">
                  <div className="flex justify-end">
                    <ColumnFilterHeader
                      label="Received Qty"
                      columnKey="receivedQty"
                      data={filtered}
                      accessor={(r) => `${fmtQty(r.receivedQty)} ${r.uom}`}
                      state={colFilters}
                      onStateChange={setColFilters}
                      className="text-[10px] uppercase tracking-wider mono text-muted-foreground font-semibold"
                    />
                  </div>
                </th>
                <th className="text-right px-3 py-2">
                  <div className="flex justify-end">
                    <ColumnFilterHeader
                      label="Accepted Qty"
                      columnKey="acceptedQty"
                      data={filtered}
                      accessor={(r) => `+${fmtQty(r.acceptedQty)} ${r.uom}`}
                      state={colFilters}
                      onStateChange={setColFilters}
                      className="text-[10px] uppercase tracking-wider mono text-emerald-700 dark:text-emerald-400 font-semibold"
                    />
                  </div>
                </th>
                <th className="text-right px-3 py-2">
                  <div className="flex justify-end">
                    <ColumnFilterHeader
                      label="Rate (₹)"
                      columnKey="rate"
                      data={filtered}
                      accessor={(r) => r.rate > 0 ? `₹${r.rate.toLocaleString("en-IN")}` : "-"}
                      state={colFilters}
                      onStateChange={setColFilters}
                      className="text-[10px] uppercase tracking-wider mono text-muted-foreground font-semibold"
                    />
                  </div>
                </th>
                <th className="text-right px-3 py-2">
                  <div className="flex justify-end">
                    <ColumnFilterHeader
                      label="Value (₹)"
                      columnKey="value"
                      data={filtered}
                      accessor={(r) => r.value > 0 ? `₹${Math.round(r.value).toLocaleString("en-IN")}` : "-"}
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
                  <td colSpan={12} className="px-4 py-8 text-center text-muted-foreground">
                    No QC-Passed GRN inward receipts found
                    {materialFilter !== "All" ? ` for material "${materialFilter}"` : ""}
                    {selectedLocation !== "All" ? ` at location "${selectedLocation}"` : ""}.
                  </td>
                </tr>
              ) : (
                paginatedRows.map((r, idx) => (
                  <tr
                    key={r.key}
                    className="border-b border-border/60 hover:bg-accent/5 transition-colors whitespace-nowrap"
                  >
                    <td className="px-3 py-2 mono text-muted-foreground">{startIndex + idx + 1}</td>
                    <td className="px-3 py-2 mono text-muted-foreground">{fmtDateDMY(r.receiptDate)}</td>
                    <td className="px-3 py-2 mono font-semibold">
                      <button
                        type="button"
                        onClick={() => onViewGrn(r.grn)}
                        className="text-primary hover:underline cursor-pointer font-mono font-semibold"
                        title="Click to open GRN PDF"
                      >
                        {r.grnNumber}
                      </button>
                    </td>
                    <td className="px-3 py-2 mono text-foreground">{r.poNumber}</td>
                    <td className="px-3 py-2 text-foreground max-w-[180px] truncate" title={r.vendorName}>
                      {r.vendorName}
                    </td>
                    <td className="px-3 py-2 text-muted-foreground">{r.location}</td>
                    <td className="px-3 py-2 font-medium text-foreground max-w-[200px] truncate" title={r.materialName}>
                      {r.materialName}
                    </td>
                    <td className="px-3 py-2 mono text-muted-foreground font-mono text-[11px] max-w-[130px] truncate" title={r.lotNo}>
                      {r.lotNo !== "-" ? (
                        <span className="px-1.5 py-0.5 rounded bg-muted border font-mono text-[11px] text-foreground">
                          {r.lotNo}
                        </span>
                      ) : (
                        "-"
                      )}
                    </td>
                    <td className="px-3 py-2 text-right tabular mono text-muted-foreground">
                      {fmtQty(r.receivedQty)} {r.uom}
                    </td>
                    <td className="px-3 py-2 text-right tabular mono font-bold text-emerald-700 dark:text-emerald-400">
                      +{fmtQty(r.acceptedQty)} {r.uom}
                    </td>
                    <td className="px-3 py-2 text-right tabular mono text-foreground font-medium">
                      {r.rate > 0 ? `₹${r.rate.toLocaleString("en-IN")}` : "-"}
                    </td>
                    <td className="px-3 py-2 text-right tabular mono font-bold text-foreground">
                      {r.value > 0 ? `₹${Math.round(r.value).toLocaleString("en-IN")}` : "-"}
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
    </div>
  );
}
