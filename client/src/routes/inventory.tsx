import { createFileRoute } from "@tanstack/react-router";
import { StatCard } from "@/components/PageHeader";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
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
import { useState, useMemo, useEffect, useRef, useCallback } from "react";
import {
  ArrowLeft,
  Pencil,
  Plus,
  Trash2,
  Search,
  RefreshCw,
  Database,
  Copy,
  CheckCircle2,
  Package,
  History,
  MapPin,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Check,
  X,
  ArrowDownToLine,
  ArrowUpFromLine,
  ArrowLeftRight,
  SlidersHorizontal,
  Undo2,
  IndianRupee,
  TrendingUp,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";
import {
  fetchGrns,
  fetchConsolidatedOrders,
  type GoodsReceivedNote,
} from "@/lib/purchase-module-types";
import { GrnPdfViewer } from "@/components/grn-pdf-viewer";
import {
  ColumnFilterHeader,
  applyColumnFilters,
  emptyColumnFilterState,
  type ColumnFilterState,
} from "@/components/ui/column-filter";
import {
  InventoryVoucherPdfViewer,
  type InventoryVoucherDoc,
} from "@/components/inventory/InventoryVoucherPdfViewer";
import { StockInwardTab } from "@/components/inventory/StockInwardTab";
import { StockOutwardTab } from "@/components/inventory/StockOutwardTab";
import { StockTransferTab } from "@/components/inventory/StockTransferTab";
import { StockAdjustmentTab } from "@/components/inventory/StockAdjustmentTab";
import { StockReturnsTab } from "@/components/inventory/StockReturnsTab";
import { StockValuationTab } from "@/components/inventory/StockValuationTab";
import { StockForecastTab } from "@/components/inventory/StockForecastTab";
import { StockLedgerTab } from "@/components/inventory/StockLedgerTab";
import {
  fetchInventoryMaterials,
  fetchInventoryTransactions,
  fetchLocationStocks,
  seedLocationStockFromGrnsIfEmpty,
  reconcileLocationStocksFromGrns,
  getEffectiveMaterialStockAtLocation,
  fetchMaterialIssues,
  fetchStockTransfers,
  fetchStockAdjustments,
  fetchStockReturns,
  fetchStockLayers,
  type InventoryStockLayer,
  createInventoryMaterial,
  updateInventoryMaterial,
  deleteInventoryMaterial,
  reconcilePassedGrnsToInventory,
  buildGrnSummaryByMaterial,
  getPassedGrnLinesForMaterial,
  calculateMaterialGrnPoValuation,
  getInventoryStorageMode,
  resetInventoryStorageModeCache,
  getInventoryOpsDbMode,
  resetInventoryOpsDbModeCache,
  type InventoryRawMaterial,
  type InventoryTransaction,
  isGrnQcPassed,
  extractGrnItemLabel,
  resolveInventoryMaterial,
  getPoRateForGrnItem,
  resolveHistoricalLotAndRateForMaterial,
} from "@/lib/inventory-service";

export const Route = createFileRoute("/inventory")({
  head: () => ({ meta: [{ title: "Inventory · Precast ERP" }] }),
  component: InventoryPage,
});

type InventoryTabKey =
  | "stock"
  | "inward"
  | "outward"
  | "transfer"
  | "adjustment"
  | "returns"
  | "ledger"
  | "valuation"
  | "forecast";

const CATEGORY_OPTIONS = ["Concrete", "Reinforcement", "Strands", "Accessories", "Consumables", "Other"];
const UOM_OPTIONS = ["Tn", "MT", "Kg", "Bags", "Ltrs", "m³", "Sqm", "Nos", "Mtr"];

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

function grnMatchesLocation(grn: GoodsReceivedNote, location: string): boolean {
  const target = location.trim().toLowerCase();
  if (!target || target === "all") return true;
  if (String(grn.storage_location || "").trim().toLowerCase() === target) return true;
  return (grn.items || []).some(
    (it) => String(it.storage_location || "").trim().toLowerCase() === target
  );
}

function InventoryPage() {
  const qc = useQueryClient();

  // Active tab & in-page drill-down views
  const [activeTab, setActiveTab] = useState<InventoryTabKey>("stock");
  const [inspectingMaterial, setInspectingMaterial] = useState<InventoryRawMaterial | null>(null);
  const [viewingGrn, setViewingGrn] = useState<GoodsReceivedNote | null>(null);
  const [viewingVoucher, setViewingVoucher] = useState<InventoryVoucherDoc | null>(null);

  // Storage Location searchable dropdown filter
  const [selectedLocation, setSelectedLocation] = useState<string>("All");
  const [locationDropdownOpen, setLocationDropdownOpen] = useState(false);
  const [locationSearch, setLocationSearch] = useState("");

  // Filters
  const [selectedCategory, setSelectedCategory] = useState<string>("All");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [showLowStockOnly, setShowLowStockOnly] = useState<boolean>(false);
  const [onlyInStockAtLocation, setOnlyInStockAtLocation] = useState<boolean>(false);
  const [inwardMaterialFilter, setInwardMaterialFilter] = useState<string>("All");

  // Column filters & Pagination for Current Stock table
  const [colFilters, setColFilters] = useState<ColumnFilterState>(emptyColumnFilterState);
  const [pageSize, setPageSize] = useState<string>("15");
  const [currentPage, setCurrentPage] = useState<number>(1);

  useEffect(() => {
    setCurrentPage(1);
  }, [selectedLocation, selectedCategory, searchQuery, showLowStockOnly, onlyInStockAtLocation, colFilters]);

  // Add / Edit Material Dialog State
  const [isMaterialModalOpen, setIsMaterialModalOpen] = useState(false);
  const [editingMaterial, setEditingMaterial] = useState<InventoryRawMaterial | null>(null);
  const [formName, setFormName] = useState("");
  const [formCategory, setFormCategory] = useState("Concrete");
  const [formCustomCategory, setFormCustomCategory] = useState("");
  const [formUom, setFormUom] = useState("Tn");
  const [formOpeningStock, setFormOpeningStock] = useState("0");
  const [formMinLevel, setFormMinLevel] = useState("0");
  const [formUnitRate, setFormUnitRate] = useState("0");
  const [formAliases, setFormAliases] = useState("");

  // Custom Category addition state
  const [customCategories, setCustomCategories] = useState<string[]>([]);
  const [isAddingCategory, setIsAddingCategory] = useState(false);
  const [newCategoryInput, setNewCategoryInput] = useState("");

  // Core Inventory Queries
  const {
    data: materials = [],
    isLoading,
    refetch: refetchMaterials,
  } = useQuery({
    queryKey: ["inventory_raw_materials"],
    queryFn: fetchInventoryMaterials,
    staleTime: 3 * 60 * 1000,
  });

  const {
    data: locationStocks = [],
    refetch: refetchLocationStocks,
  } = useQuery({
    queryKey: ["inventory_location_stock"],
    queryFn: fetchLocationStocks,
    staleTime: 3 * 60 * 1000,
  });

  const {
    data: transactions = [],
    isLoading: loadingTx,
    refetch: refetchTx,
  } = useQuery({
    queryKey: ["inventory_transactions"],
    queryFn: () => fetchInventoryTransactions(300),
    staleTime: 3 * 60 * 1000,
  });

  // Operational Tabs Queries
  const { data: materialIssues = [], refetch: refetchIssues } = useQuery({
    queryKey: ["inventory_material_issues"],
    queryFn: fetchMaterialIssues,
    staleTime: 3 * 60 * 1000,
  });

  const { data: stockTransfers = [], refetch: refetchTransfers } = useQuery({
    queryKey: ["inventory_stock_transfers"],
    queryFn: fetchStockTransfers,
    staleTime: 3 * 60 * 1000,
  });

  const { data: stockAdjustments = [], refetch: refetchAdjustments } = useQuery({
    queryKey: ["inventory_stock_adjustments"],
    queryFn: fetchStockAdjustments,
    staleTime: 3 * 60 * 1000,
  });

  const { data: stockReturns = [], refetch: refetchReturns } = useQuery({
    queryKey: ["inventory_stock_returns"],
    queryFn: fetchStockReturns,
    staleTime: 3 * 60 * 1000,
  });

  // Cross-Module Queries (GRNs, POs, Locations, Projects, Rates, Un-casted Elements)
  const { data: purchaseGrns = [] } = useQuery({
    queryKey: ["goods_received_notes_list"],
    queryFn: fetchGrns,
    staleTime: 3 * 60 * 1000,
  });

  const { data: openOrders = [] } = useQuery({
    queryKey: ["consolidated_purchase_orders"],
    queryFn: fetchConsolidatedOrders,
    staleTime: 3 * 60 * 1000,
  });

  const { data: dbLocations = [] } = useQuery<
    Array<{ id: number; location_code: string; location_name: string; status: string | null }>
  >({
    queryKey: ["locations_master_all"],
    queryFn: async () => {
      try {
        const { data, error } = await (supabase as any)
          .from("locations")
          .select("id, location_code, location_name, status")
          .order("location_name", { ascending: true });
        if (error) return [];
        return (data || []).filter((l: any) => String(l.status || "").toLowerCase() !== "inactive");
      } catch {
        return [];
      }
    },
  });

  const { data: projectOptions = [] } = useQuery<Array<{ code: string; name: string }>>({
    queryKey: ["project_master_inventory_lookup"],
    queryFn: async () => {
      try {
        const { data } = await supabase
          .from("project_master")
          .select("project_code, project_name")
          .order("project_code", { ascending: true });
        return (data || []).map((p: any) => ({
          code: p.project_code,
          name: p.project_name || p.project_code,
        }));
      } catch {
        return [];
      }
    },
  });

  const { data: uncastedElements = [] } = useQuery({
    queryKey: ["uncasted_elements_for_forecast"],
    queryFn: async () => {
      try {
        const { data } = await (supabase as any)
          .from("project_elements")
          .select("id, mark, mould_data, steel_data, status, project_code, planned_cast_date")
          .neq("mark", "__LAYOUT_3D__");
        return (data || []).filter(
          (e: any) => !["Casted", "Demoulded", "Yard", "Dispatched", "Erected"].includes(String(e.status || ""))
        );
      } catch {
        return [];
      }
    },
    staleTime: 3 * 60 * 1000,
  });

  const { data: allStockLayers = [] } = useQuery<InventoryStockLayer[]>({
    queryKey: ["inventory_stock_layers"],
    queryFn: () => fetchStockLayers(),
    staleTime: 3 * 60 * 1000,
  });

  // Automatically sync any unposted QC-Passed GRNs & backfill inventory_location_stock once
  const lastGrnFingerprintRef = useRef<string>("");
  useEffect(() => {
    if (!purchaseGrns || purchaseGrns.length === 0) return;
    const fp = purchaseGrns
      .map((g) => `${g.id}:${g.qc_test_result}:${g.status}:${g.total_accepted_qty}:${g.updated_at || ""}`)
      .join("|");
    if (fp === lastGrnFingerprintRef.current) return;
    lastGrnFingerprintRef.current = fp;

    reconcilePassedGrnsToInventory(purchaseGrns)
      .then((res) => {
        if (res.syncedGrnsCount > 0 || res.autoCreatedCount > 0) {
          qc.invalidateQueries({ queryKey: ["inventory_raw_materials"] });
          qc.invalidateQueries({ queryKey: ["inventory_location_stock"] });
          qc.invalidateQueries({ queryKey: ["inventory_transactions"] });
        }
      })
      .catch((err) => {
        console.warn("[Inventory] GRN auto-reconcile notice:", err);
      });
  }, [purchaseGrns, qc]);

  const reconciledLocRef = useRef(false);
  useEffect(() => {
    if (reconciledLocRef.current || materials.length === 0 || purchaseGrns.length === 0) return;
    reconciledLocRef.current = true;
    reconcileLocationStocksFromGrns(materials, purchaseGrns, openOrders).then((didSeed) => {
      if (didSeed) {
        qc.invalidateQueries({ queryKey: ["inventory_location_stock"] });
        qc.invalidateQueries({ queryKey: ["inventory_stock_layers"] });
      }
    });
  }, [materials, purchaseGrns, openOrders, qc]);

  const storageMode = getInventoryStorageMode();
  const opsDbMode = getInventoryOpsDbMode();

  // Use active DB `locations` (matching GRN Storage Location dropdown)
  const storageLocations = useMemo(() => {
    const locMap = new Map<string, string>();

    dbLocations.forEach((l) => {
      const name = String(l.location_name || "").trim();
      if (name && !locMap.has(name.toLowerCase())) {
        locMap.set(name.toLowerCase(), name);
      }
    });

    return Array.from(locMap.values())
      .map((label) => ({ label }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [dbLocations]);

  const allLocationNames = useMemo(() => storageLocations.map((l) => l.label), [storageLocations]);

  const filteredLocationOptions = useMemo(() => {
    const q = locationSearch.trim().toLowerCase();
    if (!q) return storageLocations;
    return storageLocations.filter((l) => l.label.toLowerCase().includes(q));
  }, [storageLocations, locationSearch]);

  // GRNs scoped to selected Storage Location
  const locationScopedGrns = useMemo(() => {
    if (selectedLocation === "All") return purchaseGrns;
    return purchaseGrns.filter((g) => grnMatchesLocation(g, selectedLocation));
  }, [purchaseGrns, selectedLocation]);

  const locationGrnRefSet = useMemo(() => {
    const set = new Set<string>();
    locationScopedGrns.forEach((g) => {
      if (g.id) set.add(g.id);
      if (g.grn_number) set.add(g.grn_number);
    });
    return set;
  }, [locationScopedGrns]);

  const grnSummaryMap = useMemo(() => {
    return buildGrnSummaryByMaterial(materials, locationScopedGrns, selectedLocation);
  }, [materials, locationScopedGrns, selectedLocation]);

  const getEffectiveStock = (m: InventoryRawMaterial): number => {
    return getEffectiveMaterialStockAtLocation(m, locationStocks, selectedLocation, grnSummaryMap, selectedLocation);
  };

  // All materials across all categories stay visible when a location is selected
  const locationScopedMaterials = materials;

  const inStockAtLocationCount = useMemo(() => {
    return locationScopedMaterials.filter((m) => getEffectiveStock(m) > 0).length;
  }, [locationScopedMaterials, selectedLocation, locationStocks, grnSummaryMap]);

  // Mutations
  const createMut = useMutation({
    mutationFn: createInventoryMaterial,
    onSuccess: (created) => {
      toast.success(`Added "${created.material_name}" to Inventory`);
      qc.invalidateQueries({ queryKey: ["inventory_raw_materials"] });
      qc.invalidateQueries({ queryKey: ["inventory_location_stock"] });
      qc.invalidateQueries({ queryKey: ["inventory_transactions"] });
      setIsMaterialModalOpen(false);
    },
    onError: (err: any) => toast.error(err?.message || "Failed to add raw material"),
  });

  const updateMut = useMutation({
    mutationFn: async ({ id, updates }: { id: string; updates: any }) => {
      await updateInventoryMaterial(id, updates);
    },
    onSuccess: () => {
      toast.success("Raw material updated successfully");
      qc.invalidateQueries({ queryKey: ["inventory_raw_materials"] });
      setIsMaterialModalOpen(false);
      setEditingMaterial(null);
    },
    onError: (err: any) => toast.error(err?.message || "Failed to update raw material"),
  });

  const deleteMut = useMutation({
    mutationFn: deleteInventoryMaterial,
    onSuccess: () => {
      toast.success("Raw material removed from active list");
      qc.invalidateQueries({ queryKey: ["inventory_raw_materials"] });
    },
    onError: (err: any) => toast.error(err?.message || "Failed to remove material"),
  });

  const categoryCounts = useMemo(() => {
    const map: Record<string, number> = {};
    locationScopedMaterials.forEach((m) => {
      if (selectedLocation !== "All" && getEffectiveStock(m) <= 0) return;
      const c = m.category || "Other";
      map[c] = (map[c] || 0) + 1;
    });
    return map;
  }, [locationScopedMaterials, selectedLocation, locationStocks, grnSummaryMap]);

  const allCategoryOptions = useMemo(() => {
    const set = new Set<string>(CATEGORY_OPTIONS);
    materials.forEach((m) => {
      if (m.category && m.category.trim()) set.add(m.category.trim());
    });
    customCategories.forEach((c) => {
      if (c && c.trim()) set.add(c.trim());
    });
    const list = Array.from(set).filter((c) => c !== "Other");
    list.sort((a, b) => a.localeCompare(b));
    return [...list, "Other"];
  }, [materials, customCategories]);

  const filteredMaterials = useMemo(() => {
    const matched = locationScopedMaterials.filter((m) => {
      const effStock = getEffectiveStock(m);
      if (selectedLocation !== "All" && onlyInStockAtLocation && effStock <= 0) return false;
      if (selectedCategory !== "All" && m.category !== selectedCategory) return false;
      if (showLowStockOnly && !(effStock <= m.min_level)) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const hit =
          m.material_name.toLowerCase().includes(q) ||
          m.category.toLowerCase().includes(q) ||
          (m.uom || "").toLowerCase().includes(q) ||
          (m.aliases || []).some((a) => a.toLowerCase().includes(q));
        if (!hit) return false;
      }
      return true;
    });

    return [...matched].sort((a, b) => {
      const stockA = getEffectiveStock(a);
      const stockB = getEffectiveStock(b);
      const grnA = grnSummaryMap.get(a.id);
      const grnB = grnSummaryMap.get(b.id);
      const hasStockA = stockA > 0;
      const hasStockB = stockB > 0;

      if (hasStockA !== hasStockB) return hasStockA ? -1 : 1;
      if (hasStockA && hasStockB) {
        if ((grnB?.lastReceiptTs || 0) !== (grnA?.lastReceiptTs || 0)) {
          return (grnB?.lastReceiptTs || 0) - (grnA?.lastReceiptTs || 0);
        }
        if (stockB !== stockA) return stockB - stockA;
      }

      const catCmp = (a.category || "").localeCompare(b.category || "");
      if (catCmp !== 0) return catCmp;
      return (a.material_name || "").localeCompare(b.material_name || "");
    });
  }, [locationScopedMaterials, selectedCategory, showLowStockOnly, searchQuery, grnSummaryMap, locationStocks, selectedLocation]);

  // Apply per-column filtering & sorting for Current Stock tab
  const colFilteredMaterials = useMemo(() => {
    return applyColumnFilters(filteredMaterials, colFilters, (m, key) => {
      if (key === "material_name") return m.material_name || "";
      if (key === "category") return m.category || "";
      if (key === "uom") return m.uom || "";
      if (key === "currentStock") return fmtQty(getEffectiveStock(m));
      if (key === "min_level") return fmtQty(m.min_level || 0);
      if (key === "stockValue") {
        const { stockValue } = calculateMaterialGrnPoValuation(
          m,
          materials,
          purchaseGrns,
          openOrders,
          getEffectiveStock(m),
          selectedLocation,
          allStockLayers,
          stockTransfers
        );
        return stockValue > 0 ? `₹${Math.round(stockValue).toLocaleString("en-IN")}` : "-";
      }
      return String((m as any)[key] ?? "");
    });
  }, [filteredMaterials, colFilters, materials, purchaseGrns, openOrders, selectedLocation, allStockLayers, stockTransfers, locationStocks, grnSummaryMap]);

  // Pagination for Current Stock tab
  const rowsPerPage = pageSize === "all" ? colFilteredMaterials.length : Number(pageSize);
  const totalPages = pageSize === "all" ? 1 : Math.max(1, Math.ceil(colFilteredMaterials.length / (rowsPerPage || 1)));
  const startIndex = pageSize === "all" ? 0 : (currentPage - 1) * rowsPerPage;

  const paginatedMaterials = useMemo(() => {
    if (pageSize === "all") return colFilteredMaterials;
    return colFilteredMaterials.slice(startIndex, startIndex + rowsPerPage);
  }, [colFilteredMaterials, pageSize, startIndex, rowsPerPage]);

  // Location-scoped Stock Ledger Transactions
  const locationScopedTransactions = useMemo(() => {
    if (selectedLocation === "All") return transactions;
    return transactions.filter((t) => {
      const locMatch =
        t.location_name && t.location_name.toLowerCase() === selectedLocation.toLowerCase();
      const refMatch =
        (t.reference_id && locationGrnRefSet.has(t.reference_id)) ||
        (t.reference_no && locationGrnRefSet.has(t.reference_no));
      return locMatch || refMatch;
    });
  }, [transactions, selectedLocation, locationGrnRefSet]);

  // KPI Metrics (Calculated using respective GRN against Purchase Order rates and Stock Transfers)
  const totalValue = useMemo(() => {
    return locationScopedMaterials.reduce((sum, m) => {
      const stock = getEffectiveStock(m);
      const { stockValue } = calculateMaterialGrnPoValuation(
        m,
        materials,
        purchaseGrns,
        openOrders,
        stock,
        selectedLocation,
        allStockLayers,
        stockTransfers
      );
      return sum + stockValue;
    }, 0);
  }, [locationScopedMaterials, materials, purchaseGrns, openOrders, selectedLocation, locationStocks, grnSummaryMap, allStockLayers, stockTransfers]);

  const lowStockCount = useMemo(() => {
    return locationScopedMaterials.filter((m) => getEffectiveStock(m) <= (Number(m.min_level) || 0)).length;
  }, [locationScopedMaterials, selectedLocation, locationStocks, grnSummaryMap]);

  const passedGrnsCount = useMemo(() => {
    return locationScopedGrns.filter(
      (g) => String(g.qc_test_result || "").toLowerCase() === "pass" && String(g.status || "").toLowerCase() !== "rejected"
    ).length;
  }, [locationScopedGrns]);

  const inwardItemsCount = useMemo(() => {
    let count = 0;
    locationScopedGrns.forEach((g) => {
      const isPass =
        String(g.qc_test_result || "").toLowerCase() === "pass" &&
        String(g.status || "").toLowerCase() !== "rejected";
      if (!isPass) return;
      (g.items || []).forEach((item) => {
        const accepted =
          item.accepted_qty !== undefined && item.accepted_qty !== null
            ? Number(item.accepted_qty)
            : Math.max(0, (Number(item.received_qty) || 0) - (Number(item.rejected_qty) || 0));
        if (accepted <= 0) return;
        if (selectedLocation !== "All") {
          const loc = String(item.storage_location || g.storage_location || "Main Yard").trim().toLowerCase();
          if (loc !== selectedLocation.trim().toLowerCase()) return;
        }
        count++;
      });
    });
    return count;
  }, [locationScopedGrns, selectedLocation]);

  const outwardCount = useMemo(() => {
    const manualCount = materialIssues.filter(
      (i) => selectedLocation === "All" || i.location_name.toLowerCase() === selectedLocation.toLowerCase()
    ).length;
    const castCount = transactions.filter(
      (t) =>
        t.transaction_type === "CASTING_ISSUE" &&
        (selectedLocation === "All" || (t.location_name || "Main Yard").toLowerCase() === selectedLocation.toLowerCase())
    ).length;
    return manualCount + castCount;
  }, [materialIssues, transactions, selectedLocation]);

  const locationScopedTransfers = useMemo(() => {
    if (selectedLocation === "All") return stockTransfers;
    const target = selectedLocation.trim().toLowerCase();
    return stockTransfers.filter(
      (t) =>
        String(t.from_location || "").trim().toLowerCase() === target ||
        String(t.to_location || "").trim().toLowerCase() === target
    );
  }, [stockTransfers, selectedLocation]);

  const locationScopedAdjustments = useMemo(() => {
    if (selectedLocation === "All") return stockAdjustments;
    const target = selectedLocation.trim().toLowerCase();
    return stockAdjustments.filter(
      (a) => String(a.location_name || "").trim().toLowerCase() === target
    );
  }, [stockAdjustments, selectedLocation]);

  const locationScopedReturns = useMemo(() => {
    if (selectedLocation === "All") return stockReturns;
    const target = selectedLocation.trim().toLowerCase();
    return stockReturns.filter(
      (r) => String(r.location_name || "").trim().toLowerCase() === target
    );
  }, [stockReturns, selectedLocation]);

  // Find matching GRN or Voucher document for a Stock Ledger transaction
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

  // Handlers
  const handleAddNewCategory = () => {
    const trimmed = newCategoryInput.trim();
    if (!trimmed) {
      toast.error("Please enter a category name");
      return;
    }
    if (!customCategories.includes(trimmed)) {
      setCustomCategories([...customCategories, trimmed]);
    }
    setFormCategory(trimmed);
    setFormCustomCategory("");
    setIsAddingCategory(false);
    setNewCategoryInput("");
    toast.success(`Category "${trimmed}" added and selected`);
  };

  const openAddModal = () => {
    setEditingMaterial(null);
    setFormName("");
    setFormCategory(selectedCategory !== "All" ? selectedCategory : "Concrete");
    setFormCustomCategory("");
    setIsAddingCategory(false);
    setNewCategoryInput("");
    setFormUom("Tn");
    setFormOpeningStock("0");
    setFormMinLevel("0");
    setFormUnitRate("0");
    setFormAliases("");
    setIsMaterialModalOpen(true);
  };

  const openEditModal = (m: InventoryRawMaterial) => {
    setEditingMaterial(m);
    setFormName(m.material_name);
    setIsAddingCategory(false);
    setNewCategoryInput("");
    if (allCategoryOptions.includes(m.category) || CATEGORY_OPTIONS.includes(m.category)) {
      setFormCategory(m.category);
      setFormCustomCategory("");
    } else {
      setFormCategory("Other");
      setFormCustomCategory(m.category);
    }
    setFormUom(m.uom || "Tn");
    setFormOpeningStock(String(m.current_stock ?? 0));
    setFormMinLevel(String(m.min_level ?? 0));
    setFormUnitRate(String(m.unit_rate ?? 0));
    setFormAliases((m.aliases || []).join(", "));
    setIsMaterialModalOpen(true);
  };

  const handleSaveMaterial = () => {
    const resolvedCategory =
      formCategory === "Other" && formCustomCategory.trim() ? formCustomCategory.trim() : formCategory;
    if (resolvedCategory && !CATEGORY_OPTIONS.includes(resolvedCategory) && !customCategories.includes(resolvedCategory)) {
      setCustomCategories([...customCategories, resolvedCategory]);
    }
    const aliasesArr = formAliases
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    if (!formName.trim()) {
      toast.error("Material name is required.");
      return;
    }

    if (editingMaterial) {
      updateMut.mutate({
        id: editingMaterial.id,
        updates: {
          material_name: formName.trim(),
          category: resolvedCategory,
          uom: formUom.trim() || "Tn",
          min_level: Number(formMinLevel) || 0,
          unit_rate: Number(formUnitRate) || 0,
          aliases: aliasesArr,
        },
      });
    } else {
      createMut.mutate({
        material_name: formName.trim(),
        category: resolvedCategory,
        uom: formUom.trim() || "Tn",
        current_stock: Number(formOpeningStock) || 0,
        min_level: Number(formMinLevel) || 0,
        unit_rate: Number(formUnitRate) || 0,
        aliases: aliasesArr,
      });
    }
  };

  const handleCopyOpsSqlPath = () => {
    navigator.clipboard?.writeText("supabase/migrations/20261118170000_create_inventory_operations.sql");
    toast.success("Operations migration path copied! Run it in Supabase SQL Editor to persist Transfers/Issues/Adjustments/Returns to Cloud.");
  };

  const handleRecheckDb = async () => {
    resetInventoryStorageModeCache();
    resetInventoryOpsDbModeCache();
    await Promise.all([
      refetchMaterials(),
      refetchLocationStocks(),
      refetchTx(),
      refetchIssues(),
      refetchTransfers(),
      refetchAdjustments(),
      refetchReturns(),
    ]);
    if (getInventoryStorageMode() === "supabase" && getInventoryOpsDbMode() === "supabase") {
      toast.success("All Inventory Cloud tables connected!");
    } else {
      toast.warning("New operations tables not detected yet. Execute 20261118170000_create_inventory_operations.sql in Supabase SQL Editor.");
    }
  };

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

  // Level 3A: In-page View-Only GRN PDF Viewer
  if (viewingGrn) {
    return (
      <div className="p-3 sm:p-4">
        <GrnPdfViewer
          grn={viewingGrn}
          onBack={() => setViewingGrn(null)}
          backLabel={inspectingMaterial ? `Back to ${inspectingMaterial.material_name}` : "Back"}
        />
      </div>
    );
  }

  // Level 3B: In-page View-Only Operational Voucher PDF Viewer (Issue / Transfer / Adjustment / Return)
  if (viewingVoucher) {
    return (
      <div className="p-3 sm:p-4">
        <InventoryVoucherPdfViewer
          doc={viewingVoucher}
          onBack={() => setViewingVoucher(null)}
          backLabel="Back to Inventory"
        />
      </div>
    );
  }

  // Level 2: In-page Material Details & FIFO Batch Table (opened by clicking Current Stock count)
  if (inspectingMaterial) {
    const liveMaterial = materials.find((m) => m.id === inspectingMaterial.id) || inspectingMaterial;
    const targetLoc = selectedLocation.trim().toLowerCase();

    // Query GRNs strictly sorted in chronological FIFO order with linked PO rates
    const grnRows = getPassedGrnLinesForMaterial(
      liveMaterial,
      materials,
      locationScopedGrns,
      selectedLocation,
      openOrders
    );

    // Map existing stock layers by reference_no
    const layersByRef = new Map<string, InventoryStockLayer>();
    (allStockLayers || []).forEach((l) => {
      if (l.material_id !== liveMaterial.id) return;
      if (selectedLocation !== "All" && String(l.location_name || "").trim().toLowerCase() !== targetLoc) return;
      layersByRef.set(l.reference_no, l);
    });

    interface UnifiedInwardRow {
      id: string;
      receiptDate: string;
      referenceNo: string;
      layerType: "GRN_RECEIPT" | "STOCK_TRANSFER_IN";
      poNumber: string;
      vendorOrSource: string;
      locationName: string;
      lotNo: string;
      dcVehicle: string;
      receivedQty: number;
      remainingQty: number;
      unitRate: number;
      remainingValue: number;
      uom: string;
      status: "Active" | "Partially Consumed" | "Exhausted";
      rawGrn?: any;
      rawTransfer?: any;
    }

    const unifiedRows: UnifiedInwardRow[] = [];

    // 1. Add all QC-Passed GRN Receipts
    for (const r of grnRows) {
      const layer = layersByRef.get(r.grnNumber);
      const remQty = layer !== undefined ? Number(layer.remaining_qty) : r.acceptedQty;
      const rate =
        layer && Number(layer.unit_rate) > 0
          ? Number(layer.unit_rate)
          : Number(r.unitRate) > 0
          ? Number(r.unitRate)
          : Number(liveMaterial.unit_rate) || 0;
      const lot =
        (layer?.original_grn_no && layer.original_grn_no !== r.grnNumber ? layer.original_grn_no : r.lotNo) || "—";
      const val = Math.round(remQty * rate);

      let status: "Active" | "Partially Consumed" | "Exhausted" = "Active";
      if (remQty <= 0.00001) {
        status = "Exhausted";
      } else if (remQty < r.acceptedQty - 0.00001) {
        status = "Partially Consumed";
      }

      unifiedRows.push({
        id: `grn-${r.grnId || r.grnNumber}`,
        receiptDate: r.receiptDate,
        referenceNo: r.grnNumber,
        layerType: "GRN_RECEIPT",
        poNumber: r.poNumber,
        vendorOrSource: r.vendorName,
        locationName: r.locationName || (layer?.location_name || "Main Yard"),
        lotNo: lot,
        dcVehicle: r.dcVehicle,
        receivedQty: r.acceptedQty,
        remainingQty: remQty,
        unitRate: rate,
        remainingValue: val,
        uom: liveMaterial.uom,
        status,
        rawGrn: r.grn,
      });
    }

    // 2. Add Stock Transfers IN
    (allStockLayers || [])
      .filter((l) => {
        if (l.material_id !== liveMaterial.id) return false;
        if (l.layer_type !== "STOCK_TRANSFER_IN") return false;
        if (selectedLocation !== "All" && String(l.location_name || "").trim().toLowerCase() !== targetLoc) return false;
        return true;
      })
      .forEach((tl) => {
        const recQty = Number(tl.received_qty) || 0;
        const remQty = Number(tl.remaining_qty) || 0;

        // Match transfer record for vehicle and transfer details
        const transferRecord = (stockTransfers || []).find(
          (t) => t.transfer_no === tl.reference_no || t.id === tl.reference_id
        );

        // Filter all passed GRNs for this raw material
        const matchingGrnsForMat = (purchaseGrns || []).filter((g) => {
          if (!isGrnQcPassed(g)) return false;
          return (g.items || []).some((it: any) => {
            const lbl = extractGrnItemLabel(it);
            if (!lbl) return false;
            const res = resolveInventoryMaterial(materials, lbl);
            return res?.id === liveMaterial.id;
          });
        });

        // Best match for source GRN:
        // 1. By original_grn_no matching grn_number or lot/dc
        // 2. By transferRecord.batch_lot_no
        // 3. By source_location
        // 4. Fallback to any GRN for this material
        const targetLot = String(tl.original_grn_no || transferRecord?.batch_lot_no || "").trim().toLowerCase();
        const sourceLoc = String(tl.source_location || transferRecord?.from_location || "").trim().toLowerCase();

        let matchedGrn: GoodsReceivedNote | undefined = undefined;
        let matchedItem: any = undefined;

        if (targetLot && targetLot !== "—" && targetLot !== "-") {
          for (const g of matchingGrnsForMat) {
            const gNo = String(g.grn_number || "").toLowerCase();
            const gLot = String((g as any).batch_lot_number || g.delivery_challan_no || "").toLowerCase();
            if (gNo === targetLot || gLot === targetLot || targetLot.includes(gNo) || (gLot && targetLot.includes(gLot))) {
              matchedGrn = g;
              matchedItem = (g.items || []).find((it: any) => {
                const res = resolveInventoryMaterial(materials, extractGrnItemLabel(it));
                return res?.id === liveMaterial.id;
              });
              break;
            }
            const itMatch = (g.items || []).find((it: any) => {
              const res = resolveInventoryMaterial(materials, extractGrnItemLabel(it));
              if (res?.id !== liveMaterial.id) return false;
              const itLot = String(it.batch_lot_no || it.lot_number || "").toLowerCase();
              return itLot && (itLot === targetLot || targetLot.includes(itLot));
            });
            if (itMatch) {
              matchedGrn = g;
              matchedItem = itMatch;
              break;
            }
          }
        }

        if (!matchedGrn && sourceLoc) {
          for (const g of matchingGrnsForMat) {
            const gLoc = String(g.storage_location || "").trim().toLowerCase();
            const itMatch = (g.items || []).find((it: any) => {
              const res = resolveInventoryMaterial(materials, extractGrnItemLabel(it));
              if (res?.id !== liveMaterial.id) return false;
              const itLoc = String(it.storage_location || gLoc).trim().toLowerCase();
              return itLoc === sourceLoc;
            });
            if (itMatch) {
              matchedGrn = g;
              matchedItem = itMatch;
              break;
            }
          }
        }

        if (!matchedGrn && matchingGrnsForMat.length > 0) {
          matchedGrn = matchingGrnsForMat[0];
          matchedItem = (matchedGrn.items || []).find((it: any) => {
            const res = resolveInventoryMaterial(materials, extractGrnItemLabel(it));
            return res?.id === liveMaterial.id;
          });
        }

        // Linked PO
        const poNumber = matchedGrn?.po_number || "—";

        // DC / Vehicle: include Vendor DC and Transfer Vehicle
        const vendorDc = matchedGrn?.delivery_challan_no || (matchedGrn as any)?.dc_number || "";
        const transVehicle = transferRecord?.vehicle_no || (matchedGrn as any)?.vehicle_no || "";
        const dcParts = [vendorDc, transVehicle].filter(Boolean);
        const dcVehicle = dcParts.length > 0 ? dcParts.join(" / ") : "—";

        // Inherit PO rate if layer rate is 0
        let rate = Number(tl.unit_rate) || 0;
        if (rate <= 0 && matchedGrn && matchedItem) {
          const poR = getPoRateForGrnItem(matchedGrn, matchedItem, openOrders);
          rate = poR > 0 ? poR : Number(matchedItem.rate || matchedItem.unit_rate || (matchedItem as any).unit_price) || 0;
        }
        if (rate <= 0) {
          const resolved = resolveHistoricalLotAndRateForMaterial({
            materialId: liveMaterial.id,
            materialName: liveMaterial.material_name,
            materials,
            stockLayers: allStockLayers,
            grns: purchaseGrns,
            orders: openOrders,
            locationName: tl.source_location || undefined,
          });
          if (resolved.rate > 0) rate = resolved.rate;
        }
        if (rate <= 0) {
          rate = Number(liveMaterial.unit_rate) || 0;
        }

        const val = Math.round(remQty * rate);

        let status: "Active" | "Partially Consumed" | "Exhausted" = "Active";
        if (remQty <= 0.00001) {
          status = "Exhausted";
        } else if (remQty < recQty - 0.00001) {
          status = "Partially Consumed";
        }

        unifiedRows.push({
          id: `trf-${tl.id}`,
          receiptDate: tl.receipt_date,
          referenceNo: tl.reference_no,
          layerType: "STOCK_TRANSFER_IN",
          poNumber,
          vendorOrSource: tl.source_location ? `From: ${tl.source_location}` : "Stock Transfer",
          locationName: tl.location_name,
          lotNo: tl.original_grn_no || transferRecord?.batch_lot_no || "—",
          dcVehicle,
          receivedQty: recQty,
          remainingQty: remQty,
          unitRate: rate,
          remainingValue: val,
          uom: liveMaterial.uom,
          status,
          rawGrn: matchedGrn,
          rawTransfer: transferRecord,
        });
      });

    // GRN-WISE FIFO ORDER: Oldest date first, then reference_no ascending
    unifiedRows.sort((a, b) => {
      const dCmp = (a.receiptDate || "").localeCompare(b.receiptDate || "");
      if (dCmp !== 0) return dCmp;
      return a.referenceNo.localeCompare(b.referenceNo, undefined, { numeric: true });
    });

    const activeRows = unifiedRows.filter((r) => r.remainingQty > 0.00001);
    const totalReceivedQty = unifiedRows.reduce((s, r) => s + r.receivedQty, 0);
    const totalRemainingFifo = activeRows.reduce((s, r) => s + r.remainingQty, 0);
    const totalFifoVal = activeRows.reduce((s, r) => s + r.remainingValue, 0);
    const effStock = getEffectiveStock(liveMaterial);

    return (
      <div className="p-3 sm:p-4 space-y-3">
        {/* Header Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-card px-3 py-2.5 rounded-sm border border-border">
          <div className="flex items-center gap-2.5 flex-wrap">
            <Button
              size="sm"
              variant="outline"
              className="h-7 text-xs gap-1.5"
              onClick={() => setInspectingMaterial(null)}
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Back
            </Button>
            <div className="h-4 w-px bg-border hidden sm:block" />
            <h2 className="text-sm font-bold text-foreground">{liveMaterial.material_name}</h2>
            <span
              className={cn(
                "inline-flex items-center px-2 py-0.5 rounded text-[10px] font-medium border whitespace-nowrap",
                liveMaterial.category === "Concrete"
                  ? "bg-sky-500/10 text-sky-700 dark:text-sky-400 border-sky-500/20"
                  : liveMaterial.category === "Reinforcement"
                    ? "bg-orange-500/10 text-orange-700 dark:text-orange-400 border-orange-500/20"
                    : liveMaterial.category === "Strands"
                      ? "bg-purple-500/10 text-purple-700 dark:text-purple-400 border-purple-500/20"
                      : "bg-muted text-muted-foreground border-border"
              )}
            >
              {liveMaterial.category}
            </span>
            {selectedLocation !== "All" && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono font-semibold bg-primary/10 text-primary border border-primary/20">
                <MapPin className="h-3 w-3" /> {selectedLocation}
              </span>
            )}
          </div>
        </div>

        {/* UNIFIED SINGLE TABLE VIEW: Stock details */}
        <div className="border border-border rounded-sm bg-card overflow-hidden">
          <div className="px-3 py-2 bg-muted/40 border-b border-border flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-xs text-foreground">
                Stock details
              </span>
            </div>
            <div className="text-[11px] font-mono text-muted-foreground flex items-center gap-3">
              <span>
                Available:{" "}
                <strong className="text-emerald-700 dark:text-emerald-400">
                  {fmtQty(totalRemainingFifo)} {liveMaterial.uom}
                </strong>
              </span>
            </div>
          </div>

          <div className="overflow-x-auto max-h-[70vh] overflow-y-auto">
            <table className="w-full text-xs">
              <thead className="bg-muted sticky top-0 z-10 border-b border-border">
                <tr className="text-[10px] uppercase tracking-wider mono text-muted-foreground whitespace-nowrap">
                  <th className="text-left px-3 py-2 w-10">#</th>
                  <th className="text-left px-3 py-2">Receipt Date</th>
                  <th className="text-left px-3 py-2">GRN / Ref No</th>
                  <th className="text-left px-3 py-2">Type</th>
                  <th className="text-left px-3 py-2">Linked PO</th>
                  <th className="text-left px-3 py-2">Supplier / Source</th>
                  <th className="text-left px-3 py-2">Location</th>
                  <th className="text-left px-3 py-2">Lot / Heat No</th>
                  <th className="text-left px-3 py-2">DC / Vehicle</th>
                  <th className="text-right px-3 py-2">Received Qty</th>
                  <th className="text-right px-3 py-2 text-primary font-bold">Remaining Qty</th>
                  <th className="text-right px-3 py-2">PO Rate (₹)</th>
                  <th className="text-right px-3 py-2">Remaining Value</th>
                  <th className="text-center px-3 py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {unifiedRows.length === 0 ? (
                  <tr>
                    <td colSpan={14} className="px-4 py-8 text-center text-muted-foreground">
                      No inward GRN receipts or stock transfers recorded for {liveMaterial.material_name}
                      {selectedLocation !== "All" ? ` in "${selectedLocation}"` : ""}.
                    </td>
                  </tr>
                ) : (
                  <>
                    {unifiedRows.map((row, idx) => {
                      const isExhausted = row.status === "Exhausted";
                      return (
                        <tr
                          key={row.id}
                          className={cn(
                            "hover:bg-accent/5 transition-colors whitespace-nowrap",
                            isExhausted ? "opacity-60 bg-muted/20" : "bg-emerald-500/[0.02]"
                          )}
                        >
                          <td className="px-3 py-2 mono text-muted-foreground">{idx + 1}</td>
                          <td className="px-3 py-2 mono text-muted-foreground">
                            {fmtDateDMY(row.receiptDate)}
                          </td>
                          <td className="px-3 py-2 mono font-semibold">
                            {row.layerType === "GRN_RECEIPT" && row.rawGrn ? (
                              <button
                                type="button"
                                onClick={() => setViewingGrn(row.rawGrn)}
                                className="text-primary hover:underline cursor-pointer font-mono font-semibold"
                                title="Click to open GRN PDF voucher"
                              >
                                {row.referenceNo}
                              </button>
                            ) : row.rawTransfer ? (
                              <button
                                type="button"
                                onClick={() => setViewingVoucher({ kind: "TRANSFER", data: row.rawTransfer })}
                                className="text-primary hover:underline cursor-pointer font-mono font-semibold"
                                title="Click to open Stock Transfer Note PDF voucher"
                              >
                                {row.referenceNo}
                              </button>
                            ) : (
                              <span className="font-mono font-semibold text-primary">
                                {row.referenceNo}
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap">
                            <span
                              className={cn(
                                "inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium border",
                                row.layerType === "GRN_RECEIPT"
                                  ? "bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300 border-blue-200"
                                  : "bg-purple-50 text-purple-700 dark:bg-purple-950/40 dark:text-purple-300 border-purple-200"
                              )}
                            >
                              {row.layerType === "GRN_RECEIPT" ? "GRN Receipt" : "Stock Transfer IN"}
                            </span>
                          </td>
                          <td className="px-3 py-2 mono text-foreground">{row.poNumber}</td>
                          <td
                            className="px-3 py-2 text-foreground max-w-[200px] truncate"
                            title={row.vendorOrSource}
                          >
                            {row.vendorOrSource}
                          </td>
                          <td className="px-3 py-2 mono text-muted-foreground">{row.locationName}</td>
                          <td className="px-3 py-2 mono">
                            {row.lotNo && row.lotNo !== "—" && row.lotNo !== "-" ? (
                              <span className="inline-block px-1.5 py-0.5 rounded bg-muted/60 text-foreground font-mono text-[10px]">
                                {row.lotNo}
                              </span>
                            ) : (
                              <span className="text-muted-foreground">—</span>
                            )}
                          </td>
                          <td className="px-3 py-2 mono text-muted-foreground">{row.dcVehicle}</td>
                          <td className="px-3 py-2 text-right tabular mono text-muted-foreground">
                            {fmtQty(row.receivedQty)} {row.uom}
                          </td>
                          <td className="px-3 py-2 text-right tabular mono font-bold">
                            <span
                              className={cn(
                                isExhausted
                                  ? "line-through text-muted-foreground"
                                  : row.status === "Partially Consumed"
                                  ? "text-amber-600 dark:text-amber-400 font-bold"
                                  : "text-emerald-700 dark:text-emerald-400 font-bold"
                              )}
                            >
                              {fmtQty(row.remainingQty)} {row.uom}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-right tabular mono text-muted-foreground">
                            ₹{Number(row.unitRate).toLocaleString("en-IN")}
                          </td>
                          <td className="px-3 py-2 text-right tabular mono font-medium text-foreground">
                            ₹{Math.round(row.remainingValue).toLocaleString("en-IN")}
                          </td>
                          <td className="px-3 py-2 text-center">
                            <span
                              className={cn(
                                "inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold",
                                row.status === "Exhausted"
                                  ? "bg-muted text-muted-foreground"
                                  : row.status === "Partially Consumed"
                                  ? "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
                                  : "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                              )}
                            >
                              {row.status}
                            </span>
                          </td>
                        </tr>
                      );
                    })}

                    <tr className="bg-muted/40 font-bold border-t border-border whitespace-nowrap">
                      <td
                        colSpan={9}
                        className="px-3 py-2 text-left text-[11px] uppercase tracking-wider mono text-muted-foreground"
                      >
                        Total ({unifiedRows.length} Batches · {activeRows.length} Active in FIFO)
                      </td>
                      <td className="px-3 py-2 text-right tabular mono text-foreground">
                        {fmtQty(totalReceivedQty)} {liveMaterial.uom}
                      </td>
                      <td className="px-3 py-2 text-right tabular mono text-emerald-700 dark:text-emerald-400">
                        {fmtQty(totalRemainingFifo)} {liveMaterial.uom}
                      </td>
                      <td />
                      <td className="px-3 py-2 text-right tabular mono text-foreground">
                        ₹{Math.round(totalFifoVal).toLocaleString("en-IN")}
                      </td>
                      <td />
                    </tr>
                  </>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="p-3 sm:p-4 space-y-3">
      {/* Supabase Operations Migration Banner (shown only until 20261118170000 migration is executed in Cloud) */}
      {(storageMode === "local_fallback" || opsDbMode === "local_fallback") && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3 py-2 rounded-md border border-amber-500/40 bg-amber-500/10 text-xs">
          <div className="flex items-center gap-2 text-amber-800 dark:text-amber-300">
            <Database className="h-4 w-4 shrink-0" />
            <span>
              <strong>New Inventory Operations tables pending in Supabase Cloud:</strong> Run{" "}
              <code className="px-1 py-0.5 rounded bg-background/80 font-mono text-[11px]">
                supabase/migrations/20261118170000_create_inventory_operations.sql
              </code>{" "}
              in Supabase SQL Editor (local sync fallback active meantime).
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <Button size="sm" variant="outline" className="h-7 text-xs gap-1" onClick={handleCopyOpsSqlPath}>
              <Copy className="h-3 w-3" /> Copy Path
            </Button>
            <Button size="sm" variant="default" className="h-7 text-xs gap-1" onClick={handleRecheckDb}>
              <RefreshCw className="h-3 w-3" /> Re-check DB
            </Button>
          </div>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
        <StatCard
          label="Raw Materials Tracked"
          value={selectedLocation === "All" ? locationScopedMaterials.length : inStockAtLocationCount}
        />
        <StatCard
          label="Total Stock Value"
          value={`₹${Math.round(totalValue).toLocaleString("en-IN")}`}
          accent="accent"
        />
        <StatCard
          label="Low / Zero Stock"
          value={lowStockCount}
          accent={lowStockCount > 0 ? "destructive" : "green"}
        />
        <StatCard
          label="GRNs Synced (QC Pass)"
          value={passedGrnsCount}
          accent="green"
        />
      </div>

      {/* Global Controls Row: Searchable Location Filter + Add Raw Material (only on Current Stock tab) */}
      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as InventoryTabKey)} className="space-y-2.5">
        {/* Horizontally scrollable 9-Tab Bar */}
        <div className="overflow-x-auto pb-0.5">
          <TabsList className="h-8 inline-flex w-max">
            <TabsTrigger value="stock" className="text-[11px] gap-1 h-7 px-2.5">
              <Package className="h-3.5 w-3.5" /> Current Stock ({selectedLocation === "All" ? locationScopedMaterials.length : inStockAtLocationCount})
            </TabsTrigger>
            <TabsTrigger value="inward" className="text-[11px] gap-1 h-7 px-2.5">
              <ArrowDownToLine className="h-3.5 w-3.5" /> Stock Inward ({inwardItemsCount})
            </TabsTrigger>
            <TabsTrigger value="outward" className="text-[11px] gap-1 h-7 px-2.5">
              <ArrowUpFromLine className="h-3.5 w-3.5" /> Stock Outward ({outwardCount})
            </TabsTrigger>
            <TabsTrigger value="transfer" className="text-[11px] gap-1 h-7 px-2.5">
              <ArrowLeftRight className="h-3.5 w-3.5" /> Stock Transfer ({locationScopedTransfers.length})
            </TabsTrigger>
            <TabsTrigger value="adjustment" className="text-[11px] gap-1 h-7 px-2.5">
              <SlidersHorizontal className="h-3.5 w-3.5" /> Stock Adjustment ({locationScopedAdjustments.length})
            </TabsTrigger>
            <TabsTrigger value="returns" className="text-[11px] gap-1 h-7 px-2.5">
              <Undo2 className="h-3.5 w-3.5" /> Stock Returns ({locationScopedReturns.length})
            </TabsTrigger>
            <TabsTrigger value="ledger" className="text-[11px] gap-1 h-7 px-2.5">
              <History className="h-3.5 w-3.5" /> Stock Ledger ({locationScopedTransactions.length})
            </TabsTrigger>
            <TabsTrigger value="valuation" className="text-[11px] gap-1 h-7 px-2.5">
              <IndianRupee className="h-3.5 w-3.5" /> Stock Valuation
            </TabsTrigger>
            <TabsTrigger value="forecast" className="text-[11px] gap-1 h-7 px-2.5">
              <TrendingUp className="h-3.5 w-3.5" /> Stock Forecast
            </TabsTrigger>
          </TabsList>
        </div>

        {/* ================================================================ */}
        {/* TAB 1: CURRENT STOCK                                             */}
        {/* ================================================================ */}
        <TabsContent value="stock" className="space-y-2.5 mt-0">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-muted/20 px-3 py-2 rounded-sm border border-border">
            <div className="flex items-center gap-3 flex-wrap flex-1">
              {/* Search field moved to the left */}
              <div className="relative w-full sm:w-60">
                <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
                <Input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search material or category..."
                  className="h-7 pl-8 text-xs bg-card"
                />
              </div>

              {/* Location filter moved into the card above the table */}
              <div className="flex items-center gap-1.5 shrink-0">
                <Label className="text-[11px] font-semibold mono uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                  <MapPin className="h-3.5 w-3.5 text-primary" /> Location:
                </Label>
                <Popover open={locationDropdownOpen} onOpenChange={setLocationDropdownOpen}>
                  <PopoverTrigger asChild>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className={cn(
                        "h-7 min-w-[150px] max-w-[210px] justify-between text-xs font-mono bg-card px-2.5",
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
                          setSelectedLocation("All");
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
                                setSelectedLocation(loc.label);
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
                    onClick={() => setSelectedLocation("All")}
                    title="Clear location filter"
                  >
                    <X className="h-3.5 w-3.5" />
                  </Button>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <Label className="text-[11px] font-semibold mono uppercase tracking-wider text-muted-foreground">
                  Category:
                </Label>
                <select
                  value={selectedCategory}
                  onChange={(e) => setSelectedCategory(e.target.value)}
                  className="h-7 px-2 text-xs rounded border border-border bg-card text-foreground font-mono focus:outline-none focus:ring-1 focus:ring-primary"
                >
                  <option value="All">All Categories ({locationScopedMaterials.length})</option>
                  {Object.entries(categoryCounts)
                    .sort(([a], [b]) => a.localeCompare(b))
                    .map(([cat, count]) => (
                      <option key={cat} value={cat}>
                        {cat} ({count})
                      </option>
                    ))}
                </select>
              </div>

              <label className="inline-flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={showLowStockOnly}
                  onChange={(e) => setShowLowStockOnly(e.target.checked)}
                  className="rounded border-border accent-primary"
                />
                <span>Low / Zero Stock Only</span>
              </label>

              {selectedLocation !== "All" && (
                <label className="inline-flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={onlyInStockAtLocation}
                    onChange={(e) => setOnlyInStockAtLocation(e.target.checked)}
                    className="rounded border-border accent-primary"
                  />
                  <span>In-Stock at {selectedLocation} Only ({inStockAtLocationCount})</span>
                </label>
              )}

              {(selectedCategory !== "All" || showLowStockOnly || onlyInStockAtLocation || searchQuery.trim() || selectedLocation !== "All" || Object.keys(colFilters.selected).some((k) => colFilters.selected[k]?.length > 0) || colFilters.sortKey) && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedLocation("All");
                    setSelectedCategory("All");
                    setShowLowStockOnly(false);
                    setOnlyInStockAtLocation(false);
                    setSearchQuery("");
                    setColFilters(emptyColumnFilterState);
                    setCurrentPage(1);
                  }}
                  className="text-[11px] text-muted-foreground hover:text-foreground underline decoration-dotted"
                >
                  Reset
                </button>
              )}
            </div>

            <Button size="sm" className="h-7 text-xs gap-1.5 font-semibold shrink-0" onClick={openAddModal}>
              <Plus className="h-3.5 w-3.5" /> Add Raw Material
            </Button>
          </div>

          <div className="border border-border rounded-sm bg-card overflow-hidden">
            <div className="overflow-x-auto max-h-[62vh] overflow-y-auto">
              <table className="w-full text-xs">
                <thead className="bg-muted sticky top-0 z-10 border-b border-border shadow-xs">
                  <tr className="text-[10px] uppercase tracking-wider mono text-muted-foreground whitespace-nowrap">
                    <th className="text-left px-3 py-2 w-12">S.No</th>
                    <th className="text-left px-3 py-2">
                      <ColumnFilterHeader
                        label="Raw Material"
                        columnKey="material_name"
                        data={filteredMaterials}
                        accessor={(m) => m.material_name || ""}
                        state={colFilters}
                        onStateChange={setColFilters}
                        className="text-[10px] uppercase tracking-wider mono text-muted-foreground font-semibold"
                      />
                    </th>
                    <th className="text-left px-3 py-2">
                      <ColumnFilterHeader
                        label="Category"
                        columnKey="category"
                        data={filteredMaterials}
                        accessor={(m) => m.category || ""}
                        state={colFilters}
                        onStateChange={setColFilters}
                        className="text-[10px] uppercase tracking-wider mono text-muted-foreground font-semibold"
                      />
                    </th>
                    <th className="text-left px-3 py-2">
                      <ColumnFilterHeader
                        label="Unit"
                        columnKey="uom"
                        data={filteredMaterials}
                        accessor={(m) => m.uom || ""}
                        state={colFilters}
                        onStateChange={setColFilters}
                        className="text-[10px] uppercase tracking-wider mono text-muted-foreground font-semibold"
                      />
                    </th>
                    <th className="text-right px-3 py-2">
                      <div className="flex justify-end">
                        <ColumnFilterHeader
                          label={selectedLocation === "All" ? "Current Stock" : "Location Stock"}
                          columnKey="currentStock"
                          data={filteredMaterials}
                          accessor={(m) => fmtQty(getEffectiveStock(m))}
                          state={colFilters}
                          onStateChange={setColFilters}
                          className="text-[10px] uppercase tracking-wider mono text-muted-foreground font-semibold"
                        />
                      </div>
                    </th>
                    <th className="text-right px-3 py-2">
                      <div className="flex justify-end">
                        <ColumnFilterHeader
                          label="Min Level"
                          columnKey="min_level"
                          data={filteredMaterials}
                          accessor={(m) => fmtQty(m.min_level || 0)}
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
                          columnKey="stockValue"
                          data={filteredMaterials}
                          accessor={(m) => {
                            const stock = getEffectiveStock(m);
                            const { stockValue } = calculateMaterialGrnPoValuation(
                              m,
                              materials,
                              purchaseGrns,
                              openOrders,
                              stock,
                              selectedLocation,
                              allStockLayers,
                              stockTransfers
                            );
                            return stockValue > 0 ? `₹${Math.round(stockValue).toLocaleString("en-IN")}` : "-";
                          }}
                          state={colFilters}
                          onStateChange={setColFilters}
                          className="text-[10px] uppercase tracking-wider mono text-muted-foreground font-semibold"
                        />
                      </div>
                    </th>
                    <th className="text-right px-3 py-2 text-[10px] uppercase tracking-wider mono text-muted-foreground font-semibold">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {isLoading ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-8 text-center text-muted-foreground">
                        Loading raw materials inventory...
                      </td>
                    </tr>
                  ) : colFilteredMaterials.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="px-4 py-8 text-center text-muted-foreground">
                        {selectedLocation !== "All" && onlyInStockAtLocation
                          ? `No raw materials currently in stock at "${selectedLocation}".`
                          : "No raw materials match the current filter."}
                      </td>
                    </tr>
                  ) : (
                    paginatedMaterials.map((m, idx) => {
                      const stock = getEffectiveStock(m);
                      const min = Number(m.min_level) || 0;
                      const low = stock <= min;
                      const { stockValue: stockVal } = calculateMaterialGrnPoValuation(
                        m,
                        materials,
                        purchaseGrns,
                        openOrders,
                        stock,
                        selectedLocation,
                        allStockLayers,
                        stockTransfers
                      );
                      const grnInfo = grnSummaryMap.get(m.id);

                      return (
                        <tr
                          key={m.id}
                          className={cn(
                            "border-b border-border/60 hover:bg-accent/5 transition-colors whitespace-nowrap",
                            stock > 0 ? "bg-emerald-500/[0.03]" : low && "bg-destructive/[0.025]"
                          )}
                        >
                          <td className="px-3 py-2 mono text-muted-foreground whitespace-nowrap">{startIndex + idx + 1}</td>
                          <td
                            className="px-3 py-2 font-medium text-foreground whitespace-nowrap max-w-[360px] truncate"
                            title={m.material_name}
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setInwardMaterialFilter(m.material_name);
                                setActiveTab("inward");
                              }}
                              className="font-medium text-foreground hover:text-primary hover:underline cursor-pointer text-left truncate"
                              title={`Click to view Inward GRNs for ${m.material_name}`}
                            >
                              {m.material_name}
                            </button>
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap">
                            <span
                              className={cn(
                                "inline-flex items-center px-2 py-0.5 rounded text-[10px] font-medium border whitespace-nowrap",
                                m.category === "Concrete"
                                  ? "bg-sky-500/10 text-sky-700 dark:text-sky-400 border-sky-500/20"
                                  : m.category === "Reinforcement"
                                    ? "bg-orange-500/10 text-orange-700 dark:text-orange-400 border-orange-500/20"
                                    : m.category === "Strands"
                                      ? "bg-purple-500/10 text-purple-700 dark:text-purple-400 border-purple-500/20"
                                      : "bg-muted text-muted-foreground border-border"
                              )}
                            >
                              {m.category}
                            </span>
                          </td>
                          <td className="px-3 py-2 mono text-muted-foreground whitespace-nowrap">{m.uom}</td>
                          <td
                            className={cn(
                              "px-3 py-2 text-right tabular mono font-bold whitespace-nowrap",
                              low ? "text-destructive" : "text-emerald-700 dark:text-emerald-400"
                            )}
                          >
                            <button
                              type="button"
                              onClick={() => setInspectingMaterial(m)}
                              className="hover:underline cursor-pointer font-mono font-bold"
                              title={`Click to inspect stock details for ${m.material_name}`}
                            >
                              {fmtQty(stock)}
                            </button>
                          </td>
                          <td className="px-3 py-2 text-right tabular mono text-muted-foreground whitespace-nowrap">
                            {fmtQty(min)}
                          </td>
                          <td className="px-3 py-2 text-right tabular mono font-bold text-foreground whitespace-nowrap">
                            {stockVal > 0 ? `₹${Math.round(stockVal).toLocaleString("en-IN")}` : "-"}
                          </td>
                          <td className="px-3 py-2 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <Button
                                size="icon"
                                variant="ghost"
                                className="h-6 w-6"
                                onClick={() => openEditModal(m)}
                                title="Edit Material Details"
                              >
                                <Pencil className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                              </Button>
                              <Button
                                size="icon"
                                variant="ghost"
                                className="h-6 w-6 text-destructive hover:text-destructive"
                                onClick={() => {
                                  if (confirm(`Remove "${m.material_name}" from active inventory?`)) {
                                    deleteMut.mutate(m.id);
                                  }
                                }}
                                title="Remove Material"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </Button>
                            </div>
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
                  Showing {colFilteredMaterials.length === 0 ? 0 : startIndex + 1} to{" "}
                  {Math.min(startIndex + rowsPerPage, colFilteredMaterials.length)} of {colFilteredMaterials.length} entries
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
        </TabsContent>

        {/* ================================================================ */}
        {/* TAB 2: STOCK INWARD (GRN RECEIPTS)                               */}
        {/* ================================================================ */}
        <TabsContent value="inward" className="mt-0">
          <StockInwardTab
            grns={locationScopedGrns}
            materials={locationScopedMaterials}
            selectedLocation={selectedLocation}
            storageLocations={storageLocations}
            onSelectLocation={setSelectedLocation}
            openOrders={openOrders}
            selectedMaterialFilter={inwardMaterialFilter}
            onSelectMaterialFilter={setInwardMaterialFilter}
            onViewGrn={(grn) => setViewingGrn(grn)}
          />
        </TabsContent>

        {/* ================================================================ */}
        {/* TAB 3: STOCK OUTWARD (AUTO CASTING FIFO DEDUCTIONS)              */}
        {/* ================================================================ */}
        <TabsContent value="outward" className="mt-0">
          <StockOutwardTab
            materials={locationScopedMaterials}
            locationStocks={locationStocks}
            grnSummaryMap={grnSummaryMap}
            transactions={transactions}
            locationOptions={allLocationNames}
            projectOptions={projectOptions}
            selectedLocation={selectedLocation}
            stockLayers={allStockLayers}
            grns={purchaseGrns}
            openOrders={openOrders}
          />
        </TabsContent>

        {/* ================================================================ */}
        {/* TAB 4: STOCK TRANSFER                                            */}
        {/* ================================================================ */}
        <TabsContent value="transfer" className="mt-0">
          <StockTransferTab
            materials={locationScopedMaterials}
            locationStocks={locationStocks}
            grnSummaryMap={grnSummaryMap}
            transfers={locationScopedTransfers}
            locationOptions={allLocationNames}
            selectedLocation={selectedLocation}
            onViewVoucher={(doc) => setViewingVoucher(doc)}
            stockLayers={allStockLayers}
            grns={purchaseGrns}
            openOrders={openOrders}
          />
        </TabsContent>

        {/* ================================================================ */}
        {/* TAB 5: STOCK ADJUSTMENT                                          */}
        {/* ================================================================ */}
        <TabsContent value="adjustment" className="mt-0">
          <StockAdjustmentTab
            materials={locationScopedMaterials}
            locationStocks={locationStocks}
            grnSummaryMap={grnSummaryMap}
            adjustments={locationScopedAdjustments}
            locationOptions={allLocationNames}
            selectedLocation={selectedLocation}
            onViewVoucher={(doc) => setViewingVoucher(doc)}
          />
        </TabsContent>

        {/* ================================================================ */}
        {/* TAB 6: STOCK RETURNS                                             */}
        {/* ================================================================ */}
        <TabsContent value="returns" className="mt-0">
          <StockReturnsTab
            materials={locationScopedMaterials}
            locationStocks={locationStocks}
            grnSummaryMap={grnSummaryMap}
            grns={locationScopedGrns}
            returns={locationScopedReturns}
            locationOptions={allLocationNames}
            projectOptions={projectOptions}
            selectedLocation={selectedLocation}
            onViewVoucher={(doc) => setViewingVoucher(doc)}
            onViewGrn={(grn) => setViewingGrn(grn)}
          />
        </TabsContent>

        {/* ================================================================ */}
        {/* TAB 7: STOCK LEDGER (GROUPED BY MATERIAL / REAL-TIME MOVEMENTS)  */}
        {/* ================================================================ */}
        <TabsContent value="ledger" className="space-y-2.5 mt-0">
          <StockLedgerTab
            transactions={locationScopedTransactions}
            materials={locationScopedMaterials}
            locationStocks={locationStocks}
            selectedLocation={selectedLocation}
            loading={loadingTx}
            onViewGrn={(grn) => setViewingGrn(grn)}
            onViewVoucher={(doc) => setViewingVoucher(doc)}
            purchaseGrns={purchaseGrns}
            materialIssues={materialIssues}
            stockTransfers={stockTransfers}
            stockAdjustments={stockAdjustments}
            stockReturns={stockReturns}
            getEffectiveStock={getEffectiveStock}
          />
        </TabsContent>

        {/* ================================================================ */}
        {/* TAB 8: STOCK VALUATION                                           */}
        {/* ================================================================ */}
        <TabsContent value="valuation" className="mt-0">
          <StockValuationTab
            materials={locationScopedMaterials}
            locationStocks={locationStocks}
            grnSummaryMap={grnSummaryMap}
            selectedLocation={selectedLocation}
            grns={purchaseGrns}
            openOrders={openOrders}
            stockLayers={allStockLayers}
            transfers={stockTransfers}
          />
        </TabsContent>

        {/* ================================================================ */}
        {/* TAB 9: STOCK FORECAST                                            */}
        {/* ================================================================ */}
        <TabsContent value="forecast" className="mt-0">
          <StockForecastTab
            materials={locationScopedMaterials}
            locationStocks={locationStocks}
            grnSummaryMap={grnSummaryMap}
            selectedLocation={selectedLocation}
            uncastedElements={uncastedElements}
            openOrders={openOrders}
          />
        </TabsContent>
      </Tabs>

      {/* ================================================================== */}
      {/* MODAL: ADD / EDIT RAW MATERIAL                                     */}
      {/* ================================================================== */}
      <Dialog open={isMaterialModalOpen} onOpenChange={setIsMaterialModalOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-base">
              {editingMaterial ? `Update Raw Material — ${editingMaterial.material_name}` : "Add New Raw Material"}
            </DialogTitle>
            <DialogDescription className="text-xs">
              {editingMaterial
                ? "Modify raw material name, category, unit, or reorder threshold."
                : "Add an additional raw material to Inventory. It will also become selectable in Purchase Orders & GRNs."}
            </DialogDescription>
          </DialogHeader>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 py-2">
            <div className="sm:col-span-2 space-y-1">
              <Label className="text-xs">Material Name *</Label>
              <Input
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                placeholder="e.g., Micro Silica 25Kg Bag"
                className="h-8 text-xs"
              />
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <Label className="text-xs">Category *</Label>
                <button
                  type="button"
                  onClick={() => {
                    setIsAddingCategory(!isAddingCategory);
                    setNewCategoryInput("");
                  }}
                  className="text-[11px] text-primary hover:underline flex items-center gap-0.5 font-medium cursor-pointer"
                >
                  <Plus className="h-3 w-3" /> Add Category
                </button>
              </div>

              {isAddingCategory ? (
                <div className="flex items-center gap-1.5 mt-1">
                  <Input
                    value={newCategoryInput}
                    onChange={(e) => setNewCategoryInput(e.target.value)}
                    placeholder="New category name..."
                    className="h-8 text-xs flex-1"
                    autoFocus
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleAddNewCategory();
                      }
                    }}
                  />
                  <Button
                    type="button"
                    size="sm"
                    onClick={handleAddNewCategory}
                    className="h-8 px-2.5 text-xs bg-primary text-primary-foreground font-semibold"
                  >
                    Add
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      setIsAddingCategory(false);
                      setNewCategoryInput("");
                    }}
                    className="h-8 px-2 text-xs"
                  >
                    Cancel
                  </Button>
                </div>
              ) : (
                <select
                  value={formCategory}
                  onChange={(e) => {
                    if (e.target.value === "__ADD_NEW__") {
                      setIsAddingCategory(true);
                      setNewCategoryInput("");
                    } else {
                      setFormCategory(e.target.value);
                    }
                  }}
                  className="w-full h-8 px-2 text-xs rounded border border-border bg-card text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                >
                  {allCategoryOptions.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                  <option value="__ADD_NEW__">+ Add New Category...</option>
                </select>
              )}
            </div>

            <div className="space-y-1">
              <Label className="text-xs">Unit of Measure (UOM) *</Label>
              <select
                value={formUom}
                onChange={(e) => setFormUom(e.target.value)}
                className="w-full h-8 px-2 text-xs rounded border border-border bg-card text-foreground font-mono focus:outline-none focus:ring-1 focus:ring-primary"
              >
                {UOM_OPTIONS.map((u) => (
                  <option key={u} value={u}>
                    {u}
                  </option>
                ))}
              </select>
            </div>

            {formCategory === "Other" && (
              <div className="sm:col-span-2 space-y-1">
                <Label className="text-xs">Custom Category Name</Label>
                <Input
                  value={formCustomCategory}
                  onChange={(e) => setFormCustomCategory(e.target.value)}
                  placeholder="e.g., Chemicals / Embeds"
                  className="h-8 text-xs"
                />
              </div>
            )}

            {!editingMaterial && (
              <div className="space-y-1">
                <Label className="text-xs">Opening Stock</Label>
                <Input
                  type="number"
                  step="any"
                  value={formOpeningStock}
                  onChange={(e) => setFormOpeningStock(e.target.value)}
                  className="h-8 text-xs font-mono"
                />
              </div>
            )}

            <div className="space-y-1">
              <Label className="text-xs">Min Reorder Level</Label>
              <Input
                type="number"
                step="any"
                value={formMinLevel}
                onChange={(e) => setFormMinLevel(e.target.value)}
                className="h-8 text-xs font-mono"
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setIsMaterialModalOpen(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={handleSaveMaterial}
              disabled={createMut.isPending || updateMut.isPending}
            >
              {editingMaterial ? "Update Material" : "Add Material"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
