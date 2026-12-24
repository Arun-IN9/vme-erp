import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Search, MapPin, ChevronLeft, ChevronRight } from "lucide-react";
import {
  ColumnFilterHeader,
  applyColumnFilters,
  emptyColumnFilterState,
  type ColumnFilterState,
} from "@/components/ui/column-filter";
import {
  type InventoryRawMaterial,
  type InventoryLocationStock,
  type InventoryTransaction,
  type GrnMaterialSummary,
  type InventoryStockLayer,
  resolveHistoricalLotAndRateForMaterial,
} from "@/lib/inventory-service";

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

export interface LotBreakdownItem {
  grnNo?: string;
  lotNo: string;
  qty: number;
  rate: number;
  value: number;
}

export function StockOutwardTab({
  materials,
  locationStocks: _locationStocks,
  grnSummaryMap: _grnSummaryMap,
  transactions,
  projectOptions,
  selectedLocation,
  stockLayers,
  grns,
  openOrders,
}: {
  materials: InventoryRawMaterial[];
  locationStocks?: InventoryLocationStock[];
  grnSummaryMap?: Map<string, GrnMaterialSummary>;
  issues?: any[];
  transactions: InventoryTransaction[];
  locationOptions?: string[];
  projectOptions: Array<{ code: string; name: string }>;
  selectedLocation: string;
  onViewVoucher?: (doc: any) => void;
  stockLayers?: InventoryStockLayer[];
  grns?: any[];
  openOrders?: any[];
}) {
  const [projectFilter, setProjectFilter] = useState<string>("All");
  const [search, setSearch] = useState("");
  const [colFilters, setColFilters] = useState<ColumnFilterState>(emptyColumnFilterState);
  const [pageSize, setPageSize] = useState<string>("15");
  const [currentPage, setCurrentPage] = useState<number>(1);

  useEffect(() => {
    setCurrentPage(1);
  }, [search, projectFilter, selectedLocation, colFilters]);

  // Outward rows (Strictly Auto Casting deductions from production orders)
  const outwardRows = useMemo(() => {
    const list: Array<{
      id: string;
      date: string;
      voucherNo: string;
      location: string;
      materialName: string;
      quantity: number;
      uom: string;
      projectCode: string;
      projectName?: string;
      details: string;
      batchLotNo: string;
      rateSum: number;
      totalValue: number;
      breakdown: LotBreakdownItem[];
    }> = [];

    const projectMap = new Map<string, string>();
    projectOptions.forEach((p) => {
      if (p.code) projectMap.set(p.code.toUpperCase(), p.name || p.code);
    });

    transactions
      .filter((t) => t.transaction_type === "CASTING_ISSUE")
      .forEach((tx) => {
        const loc = tx.location_name || "Main Yard";
        if (selectedLocation !== "All" && loc.toLowerCase() !== selectedLocation.toLowerCase()) return;
        const pCode = tx.project_code || "";

        let breakdown: LotBreakdownItem[] = [];
        if (Array.isArray(tx.lot_breakdown)) {
          breakdown = tx.lot_breakdown as LotBreakdownItem[];
        } else if (typeof tx.lot_breakdown === "string") {
          try {
            breakdown = JSON.parse(tx.lot_breakdown);
          } catch {
            breakdown = [];
          }
        }

        const qty = Math.abs(tx.quantity_delta);

        // Fallback / retrospective resolution for records where lot is missing or "—"
        const needsResolution =
          !breakdown ||
          breakdown.length === 0 ||
          breakdown.every((b) => !b.lotNo || b.lotNo === "—" || b.lotNo === "-");

        if (needsResolution) {
          const mat = materials.find((m) => m.id === tx.material_id);
          const resolved = resolveHistoricalLotAndRateForMaterial({
            materialId: tx.material_id,
            materialName: tx.material_name,
            materials,
            stockLayers,
            grns,
            orders: openOrders,
            locationName: loc,
            targetDate: tx.created_at,
          });

          const lot =
            resolved.lotNo && resolved.lotNo !== "—" && resolved.lotNo !== "-"
              ? resolved.lotNo
              : tx.batch_lot_no && tx.batch_lot_no !== "—" && tx.batch_lot_no !== "-"
              ? tx.batch_lot_no
              : "—";

          let rate = resolved.rate > 0 ? resolved.rate : 0;
          if (rate <= 0) {
            rate =
              tx.unit_rate !== undefined && tx.unit_rate !== null
                ? Number(tx.unit_rate)
                : Number(mat?.unit_rate) || 0;
          }

          const val = Math.round(qty * rate * 100) / 100;
          breakdown = [{ grnNo: resolved.grnNo, lotNo: lot, qty, rate, value: val }];
        }

        // USER'S RULE: in rate colm it want to show the total rate, do only SUM of rates (no average)
        const rateSum = breakdown.reduce((s, b) => s + (Number(b.rate) || 0), 0);
        const totalVal = breakdown.reduce((s, b) => s + (Number(b.value) || 0), 0);
        const lotSummary = Array.from(new Set(breakdown.map((b) => b.lotNo).filter(Boolean))).join(", ");

        list.push({
          id: `cast-${tx.id}`,
          date: tx.created_at.slice(0, 10),
          voucherNo: tx.reference_no || "-",
          location: loc,
          materialName: tx.material_name,
          quantity: qty,
          uom: tx.uom,
          projectCode: pCode || "-",
          projectName: pCode ? projectMap.get(pCode.toUpperCase()) : undefined,
          details: tx.notes || "Auto casting deduction",
          batchLotNo: lotSummary || "—",
          rateSum,
          totalValue: totalVal,
          breakdown,
        });
      });

    return list.sort((a, b) => b.date.localeCompare(a.date));
  }, [transactions, selectedLocation, projectOptions, materials, stockLayers, grns, openOrders]);

  const filtered = useMemo(() => {
    return outwardRows.filter((r) => {
      if (projectFilter !== "All" && r.projectCode.toUpperCase() !== projectFilter.toUpperCase()) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const hit =
          r.voucherNo.toLowerCase().includes(q) ||
          r.materialName.toLowerCase().includes(q) ||
          r.location.toLowerCase().includes(q) ||
          r.projectCode.toLowerCase().includes(q) ||
          r.batchLotNo.toLowerCase().includes(q) ||
          (r.projectName && r.projectName.toLowerCase().includes(q)) ||
          r.details.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [outwardRows, projectFilter, search]);

  const colFiltered = useMemo(() => {
    return applyColumnFilters(filtered, colFilters, (r, key) => {
      if (key === "date") return fmtDateDMY(r.date);
      if (key === "voucherNo") return r.voucherNo || "";
      if (key === "location") return r.location || "";
      if (key === "materialName") return r.materialName || "";
      if (key === "batchLotNo") return r.batchLotNo || "";
      if (key === "quantity") return `-${fmtQty(r.quantity)} ${r.uom}`;
      if (key === "rateSum") return r.rateSum > 0 ? `₹${r.rateSum.toLocaleString("en-IN")}` : "-";
      if (key === "totalValue") return r.totalValue > 0 ? `₹${Math.round(r.totalValue).toLocaleString("en-IN")}` : "-";
      if (key === "project") return r.projectCode || "";
      if (key === "details") return r.details || "";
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

  const renderBreakdownCard = (r: (typeof outwardRows)[number]) => (
    <div className="space-y-2 p-1">
      <div className="flex items-center justify-between border-b border-border pb-1.5">
        <div>
          <span className="font-semibold text-xs text-foreground block">{r.materialName}</span>
          <span className="text-[10px] font-mono text-muted-foreground">
            Ref: {r.voucherNo} · Issued: -{fmtQty(r.quantity)} {r.uom}
          </span>
        </div>
        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-primary/10 text-primary font-medium border border-primary/20">
          GRN-Wise FIFO
        </span>
      </div>
      <table className="w-full text-[11px] font-mono">
        <thead>
          <tr className="border-b border-border/60 text-[10px] uppercase text-muted-foreground text-left">
            <th className="py-1">GRN / Lot No</th>
            <th className="py-1 text-right">Qty</th>
            <th className="py-1 text-right">PO Rate (₹)</th>
            <th className="py-1 text-right">Value (₹)</th>
          </tr>
        </thead>
        <tbody>
          {r.breakdown.map((b, i) => (
            <tr key={i} className="border-b border-border/30">
              <td className="py-1 font-semibold text-primary">
                {b.grnNo && b.grnNo !== b.lotNo ? `${b.grnNo} · ${b.lotNo}` : b.lotNo}
              </td>
              <td className="py-1 text-right text-muted-foreground">{fmtQty(b.qty)}</td>
              <td className="py-1 text-right">₹{Number(b.rate).toLocaleString("en-IN")}</td>
              <td className="py-1 text-right font-medium">₹{Math.round(b.value).toLocaleString("en-IN")}</td>
            </tr>
          ))}
          <tr className="font-bold border-t border-border pt-1">
            <td className="py-1 text-foreground">Total (Sum)</td>
            <td className="py-1 text-right text-destructive">-{fmtQty(r.quantity)}</td>
            <td className="py-1 text-right text-emerald-600 dark:text-emerald-400">
              ₹{r.rateSum.toLocaleString("en-IN")}
            </td>
            <td className="py-1 text-right text-emerald-600 dark:text-emerald-400">
              ₹{Math.round(r.totalValue).toLocaleString("en-IN")}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );

  return (
    <div className="space-y-2.5">
      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-muted/20 px-3 py-2 rounded-sm border border-border">
        <div className="flex items-center gap-2.5 flex-wrap flex-1">
          {/* Search field moved to the left */}
          <div className="relative w-full sm:w-64">
            <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search PO ref, lot, material..."
              className="h-7 pl-8 text-xs bg-card"
            />
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-semibold mono uppercase tracking-wider text-muted-foreground">Project:</span>
            <select
              value={projectFilter}
              onChange={(e) => setProjectFilter(e.target.value)}
              className="h-7 px-2 text-xs rounded border border-border bg-card text-foreground font-mono focus:outline-none focus:ring-1 focus:ring-primary max-w-[220px] truncate"
            >
              <option value="All">All Projects</option>
              {projectOptions.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.code} — {p.name}
                </option>
              ))}
            </select>
          </div>

          {(projectFilter !== "All" || search.trim() || Object.keys(colFilters.selected).some((k) => colFilters.selected[k]?.length > 0) || colFilters.sortKey) && (
            <button
              type="button"
              onClick={() => {
                setProjectFilter("All");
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
                    columnKey="date"
                    data={filtered}
                    accessor={(r) => fmtDateDMY(r.date)}
                    state={colFilters}
                    onStateChange={setColFilters}
                    className="text-[10px] uppercase tracking-wider mono text-muted-foreground font-semibold"
                  />
                </th>
                <th className="text-left px-3 py-2">
                  <ColumnFilterHeader
                    label="PO Ref / Element"
                    columnKey="voucherNo"
                    data={filtered}
                    accessor={(r) => r.voucherNo || ""}
                    state={colFilters}
                    onStateChange={setColFilters}
                    className="text-[10px] uppercase tracking-wider mono text-muted-foreground font-semibold"
                  />
                </th>
                <th className="text-left px-3 py-2">
                  <ColumnFilterHeader
                    label="From Location"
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
                    label="LOT NO"
                    columnKey="batchLotNo"
                    data={filtered}
                    accessor={(r) => r.batchLotNo || ""}
                    state={colFilters}
                    onStateChange={setColFilters}
                    className="text-[10px] uppercase tracking-wider mono text-muted-foreground font-semibold"
                  />
                </th>
                <th className="text-right px-3 py-2">
                  <div className="flex justify-end">
                    <ColumnFilterHeader
                      label="Issued Qty"
                      columnKey="quantity"
                      data={filtered}
                      accessor={(r) => `-${fmtQty(r.quantity)} ${r.uom}`}
                      state={colFilters}
                      onStateChange={setColFilters}
                      className="text-[10px] uppercase tracking-wider mono text-destructive font-semibold"
                    />
                  </div>
                </th>
                <th className="text-right px-3 py-2">
                  <div className="flex justify-end">
                    <ColumnFilterHeader
                      label="Rate (₹)"
                      columnKey="rateSum"
                      data={filtered}
                      accessor={(r) => r.rateSum > 0 ? `₹${r.rateSum.toLocaleString("en-IN")}` : "-"}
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
                      columnKey="totalValue"
                      data={filtered}
                      accessor={(r) => r.totalValue > 0 ? `₹${Math.round(r.totalValue).toLocaleString("en-IN")}` : "-"}
                      state={colFilters}
                      onStateChange={setColFilters}
                      className="text-[10px] uppercase tracking-wider mono text-muted-foreground font-semibold"
                    />
                  </div>
                </th>
                <th className="text-left px-3 py-2">
                  <ColumnFilterHeader
                    label="Project"
                    columnKey="project"
                    data={filtered}
                    accessor={(r) => r.projectCode || ""}
                    state={colFilters}
                    onStateChange={setColFilters}
                    className="text-[10px] uppercase tracking-wider mono text-muted-foreground font-semibold"
                  />
                </th>
                <th className="text-left px-3 py-2">
                  <ColumnFilterHeader
                    label="Details / Formula"
                    columnKey="details"
                    data={filtered}
                    accessor={(r) => r.details || ""}
                    state={colFilters}
                    onStateChange={setColFilters}
                    className="text-[10px] uppercase tracking-wider mono text-muted-foreground font-semibold"
                  />
                </th>
              </tr>
            </thead>
            <tbody>
              {colFiltered.length === 0 ? (
                <tr>
                  <td colSpan={11} className="px-4 py-8 text-center text-muted-foreground">
                    No stock outward deductions recorded yet. Cast an element in Production Orders to trigger FIFO outward deductions.
                  </td>
                </tr>
              ) : (
                paginatedRows.map((r, idx) => {
                  const hasMultiLots = r.breakdown.length > 1;

                  return (
                    <tr
                      key={r.id}
                      className="border-b border-border/60 hover:bg-accent/5 transition-colors whitespace-nowrap"
                    >
                      <td className="px-3 py-2 mono text-muted-foreground">{startIndex + idx + 1}</td>
                      <td className="px-3 py-2 mono text-muted-foreground">{fmtDateDMY(r.date)}</td>
                      <td className="px-3 py-2 mono font-semibold text-primary">{r.voucherNo}</td>
                      <td className="px-3 py-2 text-xs font-mono whitespace-nowrap">
                        <span className="inline-flex items-center gap-1 text-foreground font-medium">
                          <MapPin className="h-3 w-3 text-primary/70 shrink-0" />
                          {r.location}
                        </span>
                      </td>
                      <td className="px-3 py-2 font-medium text-foreground">{r.materialName}</td>

                      {/* LOT NO */}
                      <td className="px-3 py-2 mono font-mono text-[11px]">
                        {hasMultiLots ? (
                          <Popover>
                            <PopoverTrigger asChild>
                              <button
                                type="button"
                                className="cursor-pointer inline-flex items-center gap-1 px-1.5 py-0.5 rounded font-mono text-[10px] bg-primary/10 text-primary border border-primary/20 hover:bg-primary/20 font-medium transition-colors"
                                title="Click to view FIFO lot breakdown"
                              >
                                {r.breakdown.length} Lots ℹ️
                              </button>
                            </PopoverTrigger>
                            <PopoverContent className="w-80 p-3 shadow-lg" align="start">
                              {renderBreakdownCard(r)}
                            </PopoverContent>
                          </Popover>
                        ) : (
                          <span className="inline-block px-1.5 py-0.5 rounded bg-muted/60 text-foreground font-mono text-[10px]">
                            {r.breakdown[0]?.lotNo || "—"}
                          </span>
                        )}
                      </td>

                      {/* ISSUED QTY */}
                      <td className="px-3 py-2 text-right tabular mono font-bold text-destructive">
                        {hasMultiLots ? (
                          <Popover>
                            <PopoverTrigger asChild>
                              <button
                                type="button"
                                className="cursor-pointer hover:underline"
                                title="Click to view FIFO lot breakdown"
                              >
                                -{fmtQty(r.quantity)} {r.uom}
                              </button>
                            </PopoverTrigger>
                            <PopoverContent className="w-80 p-3 shadow-lg" align="center">
                              {renderBreakdownCard(r)}
                            </PopoverContent>
                          </Popover>
                        ) : (
                          `-${fmtQty(r.quantity)} ${r.uom}`
                        )}
                      </td>

                      {/* RATE (₹) - Direct SUM of rates (no average) */}
                      <td className="px-3 py-2 text-right tabular mono font-semibold">
                        {hasMultiLots ? (
                          <Popover>
                            <PopoverTrigger asChild>
                              <button
                                type="button"
                                className="cursor-pointer text-foreground hover:underline font-bold"
                                title="Click to view lot-wise rate breakdown (Rate Sum)"
                              >
                                ₹{r.rateSum.toLocaleString("en-IN")}
                              </button>
                            </PopoverTrigger>
                            <PopoverContent className="w-80 p-3 shadow-lg" align="end">
                              {renderBreakdownCard(r)}
                            </PopoverContent>
                          </Popover>
                        ) : (
                          `₹${r.rateSum.toLocaleString("en-IN")}`
                        )}
                      </td>

                      {/* VALUE (₹) */}
                      <td className="px-3 py-2 text-right tabular mono font-bold text-foreground">
                        {hasMultiLots ? (
                          <Popover>
                            <PopoverTrigger asChild>
                              <button
                                type="button"
                                className="cursor-pointer hover:underline text-foreground"
                                title="Click to view lot-wise value breakdown"
                              >
                                ₹{Math.round(r.totalValue).toLocaleString("en-IN")}
                              </button>
                            </PopoverTrigger>
                            <PopoverContent className="w-80 p-3 shadow-lg" align="end">
                              {renderBreakdownCard(r)}
                            </PopoverContent>
                          </Popover>
                        ) : (
                          `₹${Math.round(r.totalValue).toLocaleString("en-IN")}`
                        )}
                      </td>

                      {/* PROJECT */}
                      <td className="px-3 py-2 mono text-xs whitespace-nowrap">
                        <span className="font-semibold text-primary">{r.projectCode}</span>
                        {r.projectName && (
                          <span
                            className="text-[10px] text-muted-foreground block truncate max-w-[170px]"
                            title={r.projectName}
                          >
                            {r.projectName}
                          </span>
                        )}
                      </td>

                      {/* DETAILS / FORMULA */}
                      <td className="px-3 py-2 text-muted-foreground max-w-[280px] truncate" title={r.details}>
                        {r.details}
                      </td>
                    </tr>
                  );
                })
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
