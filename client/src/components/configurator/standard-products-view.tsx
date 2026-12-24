import React, { useState, useMemo, useEffect, useRef, useCallback } from "react";
import {
  FileText,
  FileCode,
  Search,
  Plus,
  Trash2,
  Pencil,
  Table2,
  Ruler,
  ArrowLeft,
  Box,
  Zap,
  CheckCircle2,
  Eye,
  Maximize2,
  Building2,
  Waves,
  Package,
  Sparkles,
  Wrench,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  getCustomizedItems,
  initCustomProductsDatabase,
  deleteCustomizedItem,
  getProductElementType,
  type CustomizedItem,
  type WallElementType,
  type DrainElementType,
} from "@/lib/customized-db";
import { deleteRevitStandardProduct } from "@/lib/product-library";
import { computeCustomized3D } from "@/lib/customized-3d";
import { Visualizer } from "@/components/model-view";
import { DrawingViewerModal, type DrawingItem } from "@/components/drawings/DrawingViewerModal";
import type { Bar } from "@/lib/engine";
import { toast } from "sonner";

export type StandardProductsViewProps = {
  onBack: () => void;
  onOpenAddNew: (productKey?: "wall" | "drain", mode?: "standard" | "customized") => void;
  onEditItem?: (item: CustomizedItem) => void;
  onSelectAndOpenIn3D: (item: CustomizedItem) => void;
  initialProductKey?: "wall" | "drain";
  initialSelectedId?: string | null;
  onProductKeyChange?: (key: "wall" | "drain") => void;
};

const WALL_ELEMENT_CATEGORIES: { id: WallElementType; label: string; icon: string }[] = [
  { id: "all", label: "All", icon: "🏢" },
  { id: "column", label: "Column", icon: "🏛️" },
  { id: "footing", label: "Footing", icon: "🧱" },
  { id: "retaining", label: "Retaining Wall", icon: "🛡️" },
  { id: "hollow_core", label: "Hollow Core Slab", icon: "🔲" },
  { id: "coping", label: "Wall Coping", icon: "🧢" },
];

const DRAIN_ELEMENT_CATEGORIES: { id: DrainElementType; label: string; icon: string }[] = [
  { id: "all", label: "All", icon: "🌊" },
  { id: "channel", label: "U-Drain", icon: "🥣" },
  { id: "cover", label: "Cover Slab", icon: "🔲" },
  { id: "pit", label: "Collection Pit", icon: "🕳️" },
  { id: "culvert", label: "Box Culvert", icon: "📦" },
];

export function StandardProductsView({
  onBack,
  onOpenAddNew,
  onEditItem,
  onSelectAndOpenIn3D,
  initialProductKey = "wall",
  initialSelectedId,
  onProductKeyChange,
}: StandardProductsViewProps) {
  const [items, setItems] = useState<CustomizedItem[]>([]);
  const [productKey, setProductKey] = useState<"wall" | "drain">(initialProductKey);
  const [wallCategory, setWallCategory] = useState<WallElementType>("all");
  const [drainCategory, setDrainCategory] = useState<DrainElementType>("all");
  const [search, setSearch] = useState<string>("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"3d" | "drawing" | "bbs" | "specs">("3d");
  const [drawingViewerOpen, setDrawingViewerOpen] = useState<boolean>(false);

  const handledInitialIdRef = useRef<string | null | undefined>(undefined);

  const refreshItems = useCallback(() => {
    const all = getCustomizedItems();
    setItems(all);
  }, []);

  useEffect(() => {
    refreshItems();
    const handleStorage = (e?: any) => {
      refreshItems();
      const newId = e?.detail?.id;
      if (newId) {
        setSelectedId(newId);
        if (e.detail?.productKey === "wall" || e.detail?.productKey === "drain") {
          setProductKey(e.detail.productKey);
          onProductKeyChange?.(e.detail.productKey);
        }
      }
    };
    window.addEventListener("storage", handleStorage);
    window.addEventListener("precast:customized_updated", handleStorage);
    initCustomProductsDatabase().then(() => {
      refreshItems();
    });
    return () => {
      window.removeEventListener("storage", handleStorage);
      window.removeEventListener("precast:customized_updated", handleStorage);
    };
  }, [refreshItems, onProductKeyChange]);

  // Handle initialSelectedId once per unique prop value
  useEffect(() => {
    if (initialSelectedId && handledInitialIdRef.current !== initialSelectedId) {
      handledInitialIdRef.current = initialSelectedId;
      const all = getCustomizedItems();
      const match = all.find((i) => i.id === initialSelectedId);
      if (match) {
        setSelectedId(match.id);
        if (match.productKey === "wall" || match.productKey === "drain") {
          setProductKey(match.productKey);
          onProductKeyChange?.(match.productKey);
          setWallCategory("all");
          setDrainCategory("all");
        }
      }
    }
  }, [initialSelectedId, onProductKeyChange]);

  // Synchronize initialProductKey if it changes from parent and no specific item was locked
  useEffect(() => {
    if (initialProductKey && initialProductKey !== productKey && !initialSelectedId) {
      setProductKey(initialProductKey);
    }
  }, [initialProductKey, initialSelectedId]);

  // Keep selectedId valid for the currently active productKey
  useEffect(() => {
    if (items.length > 0) {
      const currentItem = items.find((i) => i.id === selectedId);
      if (!currentItem || currentItem.productKey !== productKey) {
        const firstMatch = items.find((i) => i.productKey === productKey);
        setSelectedId(firstMatch?.id ?? null);
      }
    } else {
      setSelectedId(null);
    }
  }, [items, productKey, selectedId]);

  const handleSwitchProductKey = (newKey: "wall" | "drain") => {
    if (newKey === productKey) return;
    setProductKey(newKey);
    onProductKeyChange?.(newKey);
    setWallCategory("all");
    setDrainCategory("all");
    setSearch("");
    const firstMatch = items.find((i) => i.productKey === newKey);
    setSelectedId(firstMatch?.id ?? null);
  };

  // Counts by main category
  const wallItemsCount = useMemo(
    () => items.filter((i) => i.productKey === "wall").length,
    [items],
  );
  const drainItemsCount = useMemo(
    () => items.filter((i) => i.productKey === "drain").length,
    [items],
  );

  // Filtered elements
  const filteredItems = useMemo(() => {
    return items.filter((it) => {
      if (it.productKey !== productKey) return false;

      const elType = getProductElementType(it);
      if (productKey === "wall" && wallCategory !== "all" && elType !== wallCategory) {
        return false;
      }
      if (productKey === "drain" && drainCategory !== "all" && elType !== drainCategory) {
        return false;
      }

      if (search.trim()) {
        const q = search.toLowerCase();
        const matchSearch =
          it.name.toLowerCase().includes(q) ||
          it.drawingNo.toLowerCase().includes(q) ||
          it.fileName.toLowerCase().includes(q) ||
          (it.features && it.features.some((f) => f.toLowerCase().includes(q)));
        if (!matchSearch) return false;
      }

      return true;
    });
  }, [items, productKey, wallCategory, drainCategory, search]);

  const activeItem = useMemo(() => {
    if (!selectedId) return filteredItems[0] || null;
    return filteredItems.find((it) => it.id === selectedId) || filteredItems[0] || null;
  }, [selectedId, filteredItems]);

  const parsedBbs = useMemo<Bar[]>(() => {
    if (!activeItem?.customBBS) return [];
    try {
      const parsed =
        typeof activeItem.customBBS === "string"
          ? JSON.parse(activeItem.customBBS)
          : activeItem.customBBS;
      if (Array.isArray(parsed)) {
        return parsed.map((b: any, idx: number) => ({
          element: activeItem.name,
          mark: b.mark || `B${idx + 1}`,
          dia: Number(b.dia) || 12,
          shape: (b.shape as any) || "M_00",
          count: Number(b.qty ?? b.count ?? b.n) || 1,
          n: Number(b.qty ?? b.count ?? b.n) || 1,
          length: Number(b.length) || 1000,
          notes: b.notes || b.description || "Rebar schedule",
        }));
      }
    } catch {
      return [];
    }
    return [];
  }, [activeItem]);

  const model3D = useMemo(() => {
    if (!activeItem) return { boxes: [], rods: [] };
    try {
      return computeCustomized3D(activeItem);
    } catch {
      return { boxes: [], rods: [] };
    }
  }, [activeItem]);

  const handleDelete = (id: string, name: string) => {
    if (window.confirm(`Are you sure you want to permanently delete "${name}"?`)) {
      deleteCustomizedItem(id);
      deleteRevitStandardProduct(id).catch(() => {});
      setItems((prev) => {
        const next = prev.filter((i) => i.id !== id);
        if (selectedId === id) {
          const nextSelect = next.find((i) => i.productKey === productKey) || next[0];
          setSelectedId(nextSelect?.id ?? null);
        }
        return next;
      });
      toast.success(`Deleted "${name}"`);
    }
  };

  const drawingListForViewer = useMemo<DrawingItem[]>(() => {
    if (!activeItem) return [];
    const fileUrl = activeItem.inputs?.["drawing_file_url"]
      ? String(activeItem.inputs["drawing_file_url"])
      : (activeItem as any).drawing_file_url || "";

    return [
      {
        id: activeItem.id,
        title: activeItem.name,
        fileName: activeItem.fileName || `${activeItem.drawingNo || "Drawing"}.pdf`,
        fileUrl,
        drawingNo: activeItem.drawingNo,
        type: activeItem.fileType || "pdf",
      },
    ];
  }, [activeItem]);

  // Compute counts for sub-categories
  const subCategoryCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    items
      .filter((i) => i.productKey === productKey)
      .forEach((i) => {
        const t = getProductElementType(i);
        counts[t] = (counts[t] || 0) + 1;
      });
    return counts;
  }, [items, productKey]);

  return (
    <div className="flex h-[calc(100vh-3.5rem)] w-full flex-col bg-background text-foreground overflow-hidden">
      {/* 1. COMPACT TOP HEADER */}
      <header className="flex h-11 items-center justify-between border-b border-border bg-card px-3 shrink-0 shadow-2xs gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <Button
            variant="ghost"
            size="sm"
            onClick={onBack}
            className="h-7 gap-1 px-2 text-xs font-semibold text-muted-foreground hover:text-foreground cursor-pointer"
          >
            <ArrowLeft className="size-3.5" /> Back
          </Button>
          <span className="h-3.5 w-px bg-border" />
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="flex size-6 items-center justify-center rounded bg-primary/10 text-primary shrink-0">
              <Package className="size-3.5" />
            </span>
            <h1 className="text-xs font-bold text-foreground truncate">Standard Precast Library</h1>
          </div>
        </div>

        {/* Center: Category Toggle */}
        <div className="flex items-center rounded-md border border-border bg-muted/40 p-0.5 text-xs">
          <button
            type="button"
            onClick={() => handleSwitchProductKey("wall")}
            className={cn(
              "flex items-center gap-1.5 rounded px-3 py-1 font-bold text-xs transition-all cursor-pointer",
              productKey === "wall"
                ? "bg-primary text-primary-foreground shadow-2xs"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Building2 className="size-3" /> Compound Wall
            <span
              className={cn(
                "rounded-full px-1 text-[9.5px] font-mono",
                productKey === "wall"
                  ? "bg-primary-foreground/20 text-primary-foreground"
                  : "bg-muted text-muted-foreground",
              )}
            >
              {wallItemsCount}
            </span>
          </button>
          <button
            type="button"
            onClick={() => handleSwitchProductKey("drain")}
            className={cn(
              "flex items-center gap-1.5 rounded px-3 py-1 font-bold text-xs transition-all cursor-pointer",
              productKey === "drain"
                ? "bg-primary text-primary-foreground shadow-2xs"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Waves className="size-3" /> Drainage
            <span
              className={cn(
                "rounded-full px-1 text-[9.5px] font-mono",
                productKey === "drain"
                  ? "bg-primary-foreground/20 text-primary-foreground"
                  : "bg-muted text-muted-foreground",
              )}
            >
              {drainItemsCount}
            </span>
          </button>
        </div>

        {/* Right Action */}
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            onClick={() => onOpenAddNew(productKey, "standard")}
            className="h-7 gap-1 bg-primary px-2.5 text-xs font-bold text-primary-foreground shadow-2xs hover:bg-primary/90 cursor-pointer"
          >
            <Plus className="size-3" /> Add Standard Product
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => onOpenAddNew(productKey, "customized")}
            className="h-7 gap-1 px-2.5 text-xs font-bold border-sky-500/40 text-sky-700 dark:text-sky-400 hover:bg-sky-500/10 cursor-pointer"
          >
            <Wrench className="size-3 text-sky-500" /> Add Customized Element
          </Button>
        </div>
      </header>

      {/* 2. SUB-BAR: SEARCH & ELEMENT TYPE DROPDOWN ON LEFT */}
      <div className="flex items-center justify-between border-b border-border bg-muted/15 px-3 py-1.5 shrink-0 gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          {/* Search element tab on left */}
          <div className="relative w-56 sm:w-64 shrink-0">
            <Search className="absolute left-2.5 top-2 size-3 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search elements..."
              className="h-7 pl-7 text-xs bg-card"
            />
          </div>

          {/* Element Type in Dropdown */}
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="font-mono text-[10px] font-bold text-muted-foreground uppercase shrink-0">
              Element Type:
            </span>
            <select
              value={productKey === "wall" ? wallCategory : drainCategory}
              onChange={(e) => {
                if (productKey === "wall") {
                  setWallCategory(e.target.value as WallElementType);
                } else {
                  setDrainCategory(e.target.value as DrainElementType);
                }
              }}
              className="h-7 rounded-md border border-border bg-card px-2.5 text-xs font-semibold text-foreground focus:outline-none focus:ring-1 focus:ring-primary cursor-pointer shadow-2xs"
            >
              {(productKey === "wall" ? WALL_ELEMENT_CATEGORIES : DRAIN_ELEMENT_CATEGORIES).map(
                (cat) => {
                  const count =
                    cat.id === "all"
                      ? productKey === "wall"
                        ? wallItemsCount
                        : drainItemsCount
                      : subCategoryCounts[cat.id] || 0;
                  return (
                    <option key={cat.id} value={cat.id}>
                      {cat.label} ({count})
                    </option>
                  );
                },
              )}
            </select>
          </div>
        </div>

        {/* Right side info */}
        <div className="font-mono text-[10px] text-muted-foreground shrink-0">
          {filteredItems.length} {filteredItems.length === 1 ? "element" : "elements"}
        </div>
      </div>

      {/* 3. MAIN SINGLE-SCREEN WORKSPACE */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        {/* Left Column: Small, Compact Element Cards (NO DEFINITIONS) */}
        <aside className="w-72 sm:w-80 flex flex-col border-r border-border bg-card/40 shrink-0">
          <div className="border-b border-border/80 px-2.5 py-1 bg-muted/20 flex items-center justify-between">
            <span className="font-mono text-[9px] font-bold text-muted-foreground uppercase">
              {filteredItems.length} Elements
            </span>
            <span className="font-mono text-[9px] text-primary">
              {productKey === "wall" ? wallCategory.toUpperCase() : drainCategory.toUpperCase()}
            </span>
          </div>

          <div className="flex-1 overflow-y-auto p-1.5 space-y-1.5">
            {filteredItems.length === 0 ? (
              <div className="p-6 text-center text-xs text-muted-foreground">
                <Box className="size-6 mx-auto text-muted-foreground/30 mb-1.5" />
                No elements found.
                <div className="mt-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => onOpenAddNew(productKey)}
                    className="h-6 text-[11px] gap-1 cursor-pointer"
                  >
                    <Plus className="size-3" /> Add Element
                  </Button>
                </div>
              </div>
            ) : (
              filteredItems.map((it) => {
                const isSelected = activeItem?.id === it.id;
                const elType = getProductElementType(it);
                return (
                  <div
                    key={it.id}
                    onClick={() => setSelectedId(it.id)}
                    className={cn(
                      "rounded-lg p-2 text-left transition-all cursor-pointer border group relative",
                      isSelected
                        ? "border-sky-500 bg-sky-500/10 shadow-2xs ring-1 ring-sky-500/30 text-sky-900 dark:text-sky-200"
                        : "border-border/70 bg-card hover:border-sky-400/50 hover:bg-slate-50 dark:hover:bg-slate-900/40",
                    )}
                  >
                    {/* Header Row: Drawing Mark + Type Badge + Action Icons (Edit & Delete) */}
                    <div className="flex items-center justify-between gap-1">
                      <div className="flex items-center gap-1 min-w-0">
                        <span className="font-mono text-[9px] font-bold text-sky-700 dark:text-sky-400 bg-sky-500/15 px-1.5 py-0.2 rounded border border-sky-500/25 shrink-0">
                          {it.drawingNo}
                        </span>
                        <span className="rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 px-1 py-0.2 font-mono text-[8.5px] font-bold uppercase border border-slate-200 dark:border-slate-700 truncate">
                          {elType.replace("_", " ")}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (onEditItem) {
                              onEditItem(it);
                            }
                          }}
                          className="text-muted-foreground hover:text-primary hover:bg-primary/10 p-0.5 rounded transition-colors cursor-pointer"
                          title="Edit Product"
                        >
                          <Pencil className="size-3" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDelete(it.id, it.name);
                          }}
                          className="text-red-500 hover:text-red-600 hover:bg-red-500/10 p-0.5 rounded transition-colors cursor-pointer"
                          title="Delete Product"
                        >
                          <Trash2 className="size-3 text-red-500" />
                        </button>
                      </div>
                    </div>

                    {/* Title Row */}
                    <h4 className="mt-1 text-xs font-semibold text-foreground truncate leading-snug">
                      {it.name}
                    </h4>

                    {/* Metrics Row (Compact, No Definitions) */}
                    <div className="mt-1 flex items-center gap-1.5 font-mono text-[9px] text-muted-foreground truncate">
                      <span className="font-medium text-foreground">{it.metrics.dimensions}</span>
                      <span>·</span>
                      <span>{it.metrics.concrete}m³</span>
                      <span>·</span>
                      <span>{it.metrics.steel}kg</span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </aside>

        {/* Right Column: Full-Height Studio Workspace */}
        <main className="flex-1 flex flex-col min-w-0 overflow-hidden bg-background">
          {activeItem ? (
            <>
              {/* Compact Element Header */}
              <div className="flex items-center justify-between border-b border-border bg-card/60 px-4 py-2 shrink-0 gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="rounded border border-primary/30 bg-primary/10 px-1.5 py-0.2 font-mono text-[9px] font-bold text-primary uppercase shrink-0">
                      {getProductElementType(activeItem).replace("_", " ")}
                    </span>
                    <span className="text-xs text-muted-foreground">·</span>
                    <span className="font-mono text-[10px] font-bold text-muted-foreground shrink-0">
                      {activeItem.drawingNo}
                    </span>
                    <span className="text-xs text-muted-foreground">·</span>
                    <span className="font-mono text-[10px] text-muted-foreground truncate">
                      {activeItem.metrics.dimensions}
                    </span>
                  </div>
                  <h2 className="text-sm font-bold text-foreground truncate leading-tight mt-0.5">
                    {activeItem.name}
                  </h2>
                </div>

                {/* Header actions: Removed Delete and Open in 3D Editor as requested */}
              </div>

              {/* Sub-Tabs Selector */}
              <div className="flex items-center border-b border-border bg-muted/15 px-4 shrink-0">
                <button
                  type="button"
                  onClick={() => setActiveTab("3d")}
                  className={cn(
                    "flex items-center gap-1.5 border-b-2 py-2 px-3 text-xs font-bold transition-all cursor-pointer",
                    activeTab === "3d"
                      ? "border-primary text-primary"
                      : "border-transparent text-muted-foreground hover:text-foreground",
                  )}
                >
                  <Box className="size-3.5" /> 1. Interactive 3D Model
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("drawing")}
                  className={cn(
                    "flex items-center gap-1.5 border-b-2 py-2 px-3 text-xs font-bold transition-all cursor-pointer",
                    activeTab === "drawing"
                      ? "border-primary text-primary"
                      : "border-transparent text-muted-foreground hover:text-foreground",
                  )}
                >
                  <FileCode className="size-3.5" /> 2. 2D Engineering Sheet
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("bbs")}
                  className={cn(
                    "flex items-center gap-1.5 border-b-2 py-2 px-3 text-xs font-bold transition-all cursor-pointer",
                    activeTab === "bbs"
                      ? "border-primary text-primary"
                      : "border-transparent text-muted-foreground hover:text-foreground",
                  )}
                >
                  <Table2 className="size-3.5" /> 3. BBS Schedule ({parsedBbs.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab("specs")}
                  className={cn(
                    "flex items-center gap-1.5 border-b-2 py-2 px-3 text-xs font-bold transition-all cursor-pointer",
                    activeTab === "specs"
                      ? "border-primary text-primary"
                      : "border-transparent text-muted-foreground hover:text-foreground",
                  )}
                >
                  <Ruler className="size-3.5" /> 4. Dimensions & Specs
                </button>
              </div>

              {/* Tab Content Panes (Fills Remaining Space Without Window Scroll) */}
              <div className="flex-1 min-h-0 overflow-y-auto p-3">
                {/* 1. 3D MODEL VIEW */}
                {activeTab === "3d" && (
                  <div className="h-full min-h-[350px] flex flex-col">
                    <div className="relative flex-1 min-h-[340px] rounded-xl border border-border bg-card overflow-hidden shadow-2xs">
                      {model3D.boxes.length > 0 ? (
                        <Visualizer
                          boxes={model3D.boxes}
                          rods={model3D.rods || []}
                          label={`${activeItem.name} — Interactive 3D Element View`}
                          className="h-full w-full"
                        />
                      ) : (
                        <div className="grid h-full place-items-center text-xs text-muted-foreground">
                          No 3D geometric mesh compiled for this element.
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* 2. 2D ENGINEERING DRAWING & SHEET */}
                {activeTab === "drawing" && (
                  <div className="space-y-3 max-w-4xl">
                    <div className="rounded-lg border border-border bg-card p-3 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <span className="grid size-10 place-items-center rounded-lg bg-primary/10 text-primary border border-primary/20">
                          <FileText className="size-5" />
                        </span>
                        <div>
                          <span className="text-[9px] font-bold text-muted-foreground font-mono uppercase">
                            Drawing File ({activeItem.fileType.toUpperCase()})
                          </span>
                          <h4 className="text-xs font-bold text-foreground">
                            {activeItem.fileName}
                          </h4>
                          <p className="text-[10px] text-muted-foreground font-mono">
                            Mark: {activeItem.drawingNo} · {activeItem.metrics.dimensions}
                          </p>
                        </div>
                      </div>

                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setDrawingViewerOpen(true)}
                        className="h-7 gap-1 text-xs font-semibold cursor-pointer"
                      >
                        <Maximize2 className="size-3" /> Open CAD Viewer
                      </Button>
                    </div>

                    <div className="rounded-lg border border-border bg-card p-6 flex flex-col items-center justify-center min-h-[280px] text-center">
                      <FileCode className="size-10 stroke-[1.4] text-primary mb-2" />
                      <h4 className="text-sm font-bold text-foreground">{activeItem.fileName}</h4>
                      <div className="mt-3">
                        <Button
                          size="sm"
                          onClick={() => setDrawingViewerOpen(true)}
                          className="h-7 gap-1.5 bg-primary text-primary-foreground font-bold cursor-pointer text-xs"
                        >
                          <Eye className="size-3.5" /> View Engineering Drawing Canvas
                        </Button>
                      </div>
                    </div>
                  </div>
                )}

                {/* 3. BBS REBAR SCHEDULE */}
                {activeTab === "bbs" && (
                  <div className="space-y-3 max-w-4xl">
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-bold text-foreground">Bar Bending Schedule</h4>
                      <span className="font-mono text-xs font-bold text-primary bg-primary/10 border border-primary/20 px-2 py-0.5 rounded">
                        Total Steel: {activeItem.metrics.steel} kg
                      </span>
                    </div>

                    {parsedBbs.length > 0 ? (
                      <div className="rounded-lg border border-border bg-card overflow-hidden">
                        <table className="w-full text-xs">
                          <thead className="bg-muted/60 font-mono text-[10px] text-muted-foreground border-b border-border">
                            <tr>
                              <th className="px-2.5 py-1.5 text-left">Bar Mark</th>
                              <th className="px-2.5 py-1.5 text-center">Dia</th>
                              <th className="px-2.5 py-1.5 text-center">Shape</th>
                              <th className="px-2.5 py-1.5 text-center">Qty</th>
                              <th className="px-2.5 py-1.5 text-right">Length (mm)</th>
                              <th className="px-2.5 py-1.5 text-right">Weight (kg)</th>
                              <th className="px-2.5 py-1.5 text-left">Notes</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border/60">
                            {parsedBbs.map((bar, idx) => {
                              const dia = bar.dia;
                              const len = bar.length;
                              const qty = bar.count || bar.n || 1;
                              const unitWt = (dia * dia) / 162;
                              const rowWt = (unitWt * (len / 1000) * qty).toFixed(2);
                              return (
                                <tr key={idx} className="hover:bg-muted/30">
                                  <td className="px-2.5 py-1.5 font-mono font-bold text-primary">
                                    {bar.mark}
                                  </td>
                                  <td className="px-2.5 py-1.5 text-center font-mono">
                                    Ø{bar.dia}
                                  </td>
                                  <td className="px-2.5 py-1.5 text-center font-mono text-muted-foreground">
                                    {bar.shape}
                                  </td>
                                  <td className="px-2.5 py-1.5 text-center font-mono font-semibold">
                                    {qty}
                                  </td>
                                  <td className="px-2.5 py-1.5 text-right font-mono">
                                    {len.toLocaleString("en-IN")}
                                  </td>
                                  <td className="px-2.5 py-1.5 text-right font-mono font-bold text-foreground">
                                    {rowWt}
                                  </td>
                                  <td className="px-2.5 py-1.5 text-muted-foreground text-[11px]">
                                    {bar.notes || "—"}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <div className="rounded-lg border border-dashed border-border p-6 text-center text-xs text-muted-foreground bg-card">
                        No itemized BBS rebar table found.
                      </div>
                    )}
                  </div>
                )}

                {/* 4. DIMENSIONS & ENGINEERING SPECS */}
                {activeTab === "specs" && (
                  <div className="space-y-4 max-w-4xl">
                    <div className="grid gap-2.5 grid-cols-2 sm:grid-cols-4">
                      <div className="rounded-lg border border-border bg-card p-2.5">
                        <span className="text-[9px] font-bold uppercase font-mono text-muted-foreground">
                          Volume
                        </span>
                        <div className="mt-0.5 font-mono text-base font-bold text-foreground">
                          {activeItem.metrics.concrete} m³
                        </div>
                      </div>
                      <div className="rounded-lg border border-border bg-card p-2.5">
                        <span className="text-[9px] font-bold uppercase font-mono text-muted-foreground">
                          Steel
                        </span>
                        <div className="mt-0.5 font-mono text-base font-bold text-foreground">
                          {activeItem.metrics.steel} kg
                        </div>
                      </div>
                      <div className="rounded-lg border border-border bg-card p-2.5">
                        <span className="text-[9px] font-bold uppercase font-mono text-muted-foreground">
                          Weight
                        </span>
                        <div className="mt-0.5 font-mono text-base font-bold text-foreground">
                          {activeItem.metrics.weight} t
                        </div>
                      </div>
                      <div className="rounded-lg border border-border bg-card p-2.5">
                        <span className="text-[9px] font-bold uppercase font-mono text-muted-foreground">
                          Grade
                        </span>
                        <div className="mt-0.5 font-mono text-base font-bold text-primary">
                          {String(activeItem.inputs["grade"] || "M40")}
                        </div>
                      </div>
                    </div>

                    {/* Parametric Inputs matrix */}
                    <div className="rounded-lg border border-border bg-card p-3">
                      <h4 className="text-[10px] font-bold uppercase font-mono text-muted-foreground mb-2">
                        Parametric Inputs
                      </h4>
                      <div className="grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
                        {Object.entries(activeItem.inputs)
                          .filter(
                            ([k]) =>
                              k !== "customBBS" && k !== "baysConfig" && k !== "piecesConfig",
                          )
                          .map(([key, val]) => (
                            <div
                              key={key}
                              className="rounded border border-border/70 bg-muted/20 px-2 py-1 flex items-center justify-between text-xs"
                            >
                              <span className="font-mono text-muted-foreground text-[10px]">
                                {key}
                              </span>
                              <span className="font-mono font-bold text-foreground text-[11px]">
                                {String(val)}
                              </span>
                            </div>
                          ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="grid h-full place-items-center text-center p-6 text-muted-foreground">
              <div>
                <Box className="size-8 mx-auto text-muted-foreground/30 mb-2" />
                <h3 className="text-sm font-bold text-foreground">No Element Selected</h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Choose a standard precast element from the left list.
                </p>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Embedded Drawing Viewer Modal */}
      {drawingViewerOpen && drawingListForViewer.length > 0 && (
        <DrawingViewerModal
          open={drawingViewerOpen}
          onOpenChange={setDrawingViewerOpen}
          drawings={drawingListForViewer}
          productName={activeItem?.name}
          productCode={activeItem?.drawingNo}
          initialActiveIndex={0}
        />
      )}
    </div>
  );
}
