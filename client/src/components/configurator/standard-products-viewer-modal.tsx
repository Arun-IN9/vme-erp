import React, { useState, useMemo, useEffect } from "react";
import {
  FileText,
  FileCode,
  Sparkles,
  Search,
  Plus,
  Trash2,
  Table2,
  Ruler,
  X,
  ExternalLink,
  Download,
  Box,
  Layers,
  Zap,
  CheckCircle2,
  Calendar,
  Eye,
  Filter,
  Maximize2,
  Cuboid,
  FileSpreadsheet,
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
} from "@/lib/customized-db";
import { computeCustomized3D } from "@/lib/customized-3d";
import { Visualizer } from "@/components/model-view";
import { DrawingViewerModal, type DrawingItem } from "@/components/drawings/DrawingViewerModal";
import type { Bar } from "@/lib/engine";
import { toast } from "sonner";

export type StandardProductsViewerModalProps = {
  isOpen: boolean;
  onClose: () => void;
  onOpenAddNew: () => void;
  onSelectAndOpenIn3D: (item: CustomizedItem) => void;
  initialSelectedId?: string | null;
};

export function StandardProductsViewerModal({
  isOpen,
  onClose,
  onOpenAddNew,
  onSelectAndOpenIn3D,
  initialSelectedId,
}: StandardProductsViewerModalProps) {
  const [items, setItems] = useState<CustomizedItem[]>([]);
  const [search, setSearch] = useState<string>("");
  const [filterType, setFilterType] = useState<"all" | "wall" | "drain">("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"drawing" | "specs" | "bbs" | "3d">("drawing");
  const [drawingViewerOpen, setDrawingViewerOpen] = useState<boolean>(false);

  const refreshItems = () => {
    const all = getCustomizedItems();
    setItems(all);
    if (all.length > 0) {
      if (initialSelectedId && all.some((i) => i.id === initialSelectedId)) {
        setSelectedId(initialSelectedId);
      } else if (!selectedId || !all.some((i) => i.id === selectedId)) {
        setSelectedId(all[0]?.id ?? null);
      }
    } else {
      setSelectedId(null);
    }
  };

  useEffect(() => {
    if (isOpen) {
      refreshItems();
      const handleStorage = (e?: any) => {
        refreshItems();
        const newId = e?.detail?.id;
        if (newId) {
          setSelectedId(newId);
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
    }
  }, [isOpen, initialSelectedId]);

  const filteredItems = useMemo(() => {
    return items.filter((it) => {
      const matchType = filterType === "all" || it.productKey === filterType;
      const q = search.toLowerCase();
      const matchSearch =
        !search ||
        it.name.toLowerCase().includes(q) ||
        it.drawingNo.toLowerCase().includes(q) ||
        it.fileName.toLowerCase().includes(q) ||
        (it.features && it.features.some((f) => f.toLowerCase().includes(q)));
      return matchType && matchSearch;
    });
  }, [items, filterType, search]);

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
    } catch {}
    return [];
  }, [activeItem]);

  const active3D = useMemo(() => {
    if (!activeItem) return { boxes: [], rods: [] };
    try {
      return computeCustomized3D(activeItem);
    } catch {
      return { boxes: [], rods: [] };
    }
  }, [activeItem]);

  const handleDelete = (id: string, name: string) => {
    if (window.confirm(`Are you sure you want to delete standard product "${name}"?`)) {
      deleteCustomizedItem(id);
      setItems((prev) => {
        const next = prev.filter((i) => i.id !== id);
        if (selectedId === id) {
          setSelectedId(next[0]?.id ?? null);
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

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 md:p-6 backdrop-blur-md animate-in fade-in duration-200">
      <div className="relative flex h-[94vh] w-full max-w-6xl flex-col rounded-2xl border border-border bg-card shadow-2xl overflow-hidden">
        {/* Top Header */}
        <div className="flex flex-wrap items-center justify-between border-b border-border bg-muted/40 px-6 py-4 gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <span className="grid size-11 place-items-center rounded-xl bg-primary/10 text-primary border border-primary/20 shadow-xs">
              <Layers className="size-6" />
            </span>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-bold text-foreground">
                  Standard Products & Component Library
                </h2>
                <span className="rounded bg-primary/15 text-primary border border-primary/30 px-2 py-0.5 font-mono text-[10px] font-bold">
                  {items.length} Products
                </span>
              </div>
              <p className="text-xs text-muted-foreground mt-0.5">
                Inspect client drawings, bar bending schedules, dimensions, and live 3D models.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button
              size="sm"
              onClick={() => {
                onClose();
                onOpenAddNew();
              }}
              className="gap-1.5 bg-primary text-primary-foreground text-xs font-bold shadow-xs hover:bg-primary/90 cursor-pointer"
            >
              <Plus className="size-3.5" /> Add Standard Product
            </Button>
            <Button
              variant="ghost"
              size="icon"
              onClick={onClose}
              className="size-8 rounded-lg cursor-pointer text-muted-foreground hover:text-foreground"
              aria-label="Close"
            >
              <X className="size-4" />
            </Button>
          </div>
        </div>

        {/* Modal Body: Left Sidebar + Right Detail Workspace */}
        <div className="flex flex-1 min-h-0 overflow-hidden">
          {/* Left Sidebar: Product List */}
          <aside className="w-80 border-r border-border bg-muted/20 flex flex-col shrink-0">
            {/* Search & Filter */}
            <div className="p-3 border-b border-border space-y-2 shrink-0">
              <div className="relative">
                <Search className="absolute left-2.5 top-2.5 size-3.5 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search products or drawings…"
                  className="h-8 pl-8 text-xs font-medium bg-background"
                />
              </div>
              <div className="flex items-center rounded-lg border border-border bg-background p-0.5 text-[11px] font-mono">
                <button
                  type="button"
                  onClick={() => setFilterType("all")}
                  className={cn(
                    "flex-1 rounded py-1 font-semibold transition-colors cursor-pointer text-center",
                    filterType === "all"
                      ? "bg-primary text-primary-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  All ({items.length})
                </button>
                <button
                  type="button"
                  onClick={() => setFilterType("wall")}
                  className={cn(
                    "flex-1 rounded py-1 font-semibold transition-colors cursor-pointer text-center",
                    filterType === "wall"
                      ? "bg-primary text-primary-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  Wall ({items.filter((i) => i.productKey === "wall").length})
                </button>
                <button
                  type="button"
                  onClick={() => setFilterType("drain")}
                  className={cn(
                    "flex-1 rounded py-1 font-semibold transition-colors cursor-pointer text-center",
                    filterType === "drain"
                      ? "bg-primary text-primary-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  Drain ({items.filter((i) => i.productKey === "drain").length})
                </button>
              </div>
            </div>

            {/* List */}
            <div className="flex-1 overflow-y-auto p-2 space-y-1.5 divide-y divide-transparent">
              {filteredItems.length === 0 ? (
                <div className="p-6 text-center text-xs text-muted-foreground">
                  No standard products found.
                </div>
              ) : (
                filteredItems.map((it) => {
                  const isSelected = activeItem?.id === it.id;
                  return (
                    <div
                      key={it.id}
                      onClick={() => setSelectedId(it.id)}
                      className={cn(
                        "rounded-lg p-2.5 text-left transition-all cursor-pointer border",
                        isSelected
                          ? "border-sky-500 bg-sky-500/10 shadow-xs ring-1 ring-sky-500/30"
                          : "border-border/60 bg-card hover:border-sky-400/40 hover:bg-slate-50 dark:hover:bg-slate-900/40",
                      )}
                    >
                      <div className="flex items-start justify-between gap-1.5">
                        <span className="font-mono text-[9px] font-bold text-sky-700 dark:text-sky-400 bg-sky-500/15 px-1.5 py-0.2 rounded border border-sky-500/25">
                          {it.drawingNo}
                        </span>
                        <div className="flex items-center gap-1">
                          <span className="font-mono text-[9px] text-slate-600 dark:text-slate-400 uppercase bg-slate-100 dark:bg-slate-800 px-1 py-0.2 rounded border border-slate-200 dark:border-slate-700">
                            {it.productKey === "wall" ? "Wall" : "Drain"}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDelete(it.id, it.name);
                            }}
                            className="text-muted-foreground hover:text-danger p-0.5 rounded transition-colors cursor-pointer"
                            title="Delete Product"
                          >
                            <Trash2 className="size-3" />
                          </button>
                        </div>
                      </div>
                      <h4 className="mt-1 text-xs font-bold text-foreground line-clamp-1 leading-snug">
                        {it.name}
                      </h4>
                      <div className="mt-1.5 flex flex-wrap gap-1 font-mono text-[9px] text-muted-foreground">
                        <span className="rounded bg-muted px-1.5 py-0.2">
                          {it.metrics.dimensions}
                        </span>
                        <span className="rounded bg-muted px-1.5 py-0.2">
                          St: {it.metrics.steel}kg
                        </span>
                        <span className="rounded bg-muted px-1.5 py-0.2">{it.metrics.weight}t</span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </aside>

          {/* Right Main Details Area */}
          <main className="flex-1 flex flex-col min-w-0 overflow-hidden bg-background">
            {activeItem ? (
              <>
                {/* Active Item Hero Header */}
                <div className="border-b border-border bg-card p-4 flex flex-wrap items-center justify-between gap-3 shrink-0">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-primary bg-primary/10 border border-primary/25 px-2 py-0.5 rounded">
                        {activeItem.drawingNo}
                      </span>
                      <span className="rounded border border-border bg-muted/50 px-2 py-0.5 font-mono text-[10px] font-semibold text-muted-foreground uppercase">
                        {activeItem.productKey === "wall"
                          ? "Precast Compound Wall"
                          : "Precast Drainage Unit"}
                      </span>
                      <span className="text-xs text-muted-foreground">·</span>
                      <span className="font-mono text-[10px] text-muted-foreground">
                        Added: {new Date(activeItem.createdAt).toLocaleDateString("en-IN")}
                      </span>
                    </div>
                    <h3 className="mt-1 text-base font-bold text-foreground">{activeItem.name}</h3>
                  </div>

                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleDelete(activeItem.id, activeItem.name)}
                      className="h-8 gap-1 text-xs text-muted-foreground hover:text-danger cursor-pointer"
                      title="Delete Product"
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                    <Button
                      size="sm"
                      onClick={() => {
                        onClose();
                        onSelectAndOpenIn3D(activeItem);
                      }}
                      className="h-8 gap-1.5 bg-primary text-primary-foreground font-bold shadow-xs hover:bg-primary/90 cursor-pointer"
                    >
                      <Zap className="size-3.5" /> Open in 3D Editor
                    </Button>
                  </div>
                </div>

                {/* Sub-Tabs */}
                <div className="flex items-center border-b border-border bg-muted/20 px-4 shrink-0">
                  <button
                    type="button"
                    onClick={() => setActiveTab("drawing")}
                    className={cn(
                      "flex items-center gap-1.5 border-b-2 py-2.5 px-3 text-xs font-bold transition-colors cursor-pointer",
                      activeTab === "drawing"
                        ? "border-primary text-primary"
                        : "border-transparent text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <FileCode className="size-3.5" /> 1. Drawing & Sheet
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab("specs")}
                    className={cn(
                      "flex items-center gap-1.5 border-b-2 py-2.5 px-3 text-xs font-bold transition-colors cursor-pointer",
                      activeTab === "specs"
                        ? "border-primary text-primary"
                        : "border-transparent text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <Ruler className="size-3.5" /> 2. Dimensions & Specs
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab("bbs")}
                    className={cn(
                      "flex items-center gap-1.5 border-b-2 py-2.5 px-3 text-xs font-bold transition-colors cursor-pointer",
                      activeTab === "bbs"
                        ? "border-primary text-primary"
                        : "border-transparent text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <Table2 className="size-3.5" /> 3. BBS Rebar Schedule ({parsedBbs.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab("3d")}
                    className={cn(
                      "flex items-center gap-1.5 border-b-2 py-2.5 px-3 text-xs font-bold transition-colors cursor-pointer",
                      activeTab === "3d"
                        ? "border-primary text-primary"
                        : "border-transparent text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <Box className="size-3.5" /> 4. 3D Model View
                  </button>
                </div>

                {/* Tab Content */}
                <div className="flex-1 overflow-y-auto p-5">
                  {/* TAB 1: DRAWING & SHEET */}
                  {activeTab === "drawing" && (
                    <div className="space-y-4">
                      {/* Drawing File Card */}
                      <div className="rounded-xl border border-border bg-card p-4 flex flex-wrap items-center justify-between gap-4">
                        <div className="flex items-center gap-3">
                          <span className="grid size-12 place-items-center rounded-xl bg-primary/10 text-primary border border-primary/20">
                            <FileText className="size-6" />
                          </span>
                          <div>
                            <span className="text-[10px] font-bold text-muted-foreground font-mono uppercase">
                              Attached Drawing File ({activeItem.fileType.toUpperCase()})
                            </span>
                            <h4 className="text-sm font-bold text-foreground">
                              {activeItem.fileName}
                            </h4>
                            <p className="text-xs text-muted-foreground font-mono mt-0.5">
                              Mark: {activeItem.drawingNo} · Dimensions:{" "}
                              {activeItem.metrics.dimensions}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setDrawingViewerOpen(true)}
                            className="gap-1.5 text-xs font-semibold cursor-pointer"
                          >
                            <Maximize2 className="size-3.5" /> Open Fullscreen Viewer
                          </Button>
                        </div>
                      </div>

                      {/* Embedded Drawing Canvas Preview Card */}
                      <div className="rounded-xl border border-border bg-muted/20 p-6 flex flex-col items-center justify-center min-h-[300px] text-center">
                        <div className="grid size-16 place-items-center rounded-2xl bg-card border border-border shadow-xs text-primary mb-3">
                          <FileCode className="size-8 stroke-[1.4]" />
                        </div>
                        <h4 className="text-sm font-bold text-foreground">{activeItem.fileName}</h4>
                        <p className="text-xs text-muted-foreground max-w-md mt-1">
                          Standard Production CAD Drawing for {activeItem.name}. Click &quot;Open
                          Fullscreen Viewer&quot; to inspect full vector CAD sheet, zoom, and print.
                        </p>
                        <div className="mt-4 flex items-center gap-2">
                          <Button
                            size="sm"
                            onClick={() => setDrawingViewerOpen(true)}
                            className="gap-1.5 bg-primary text-primary-foreground font-semibold shadow-xs cursor-pointer"
                          >
                            <Eye className="size-3.5" /> View Drawing Document
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              onClose();
                              onSelectAndOpenIn3D(activeItem);
                            }}
                            className="gap-1.5 text-xs font-semibold cursor-pointer"
                          >
                            <Box className="size-3.5" /> Open in 3D Editor
                          </Button>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* TAB 2: DIMENSIONS & SPECS */}
                  {activeTab === "specs" && (
                    <div className="space-y-4">
                      {/* Key Metrics Strip */}
                      <div className="grid gap-3 sm:grid-cols-4 rounded-xl border border-border bg-card p-4 font-mono text-xs">
                        <div>
                          <span className="text-[10px] text-muted-foreground uppercase block">
                            Outer Dimensions
                          </span>
                          <span className="text-sm font-bold text-foreground">
                            {activeItem.metrics.dimensions}
                          </span>
                        </div>
                        <div>
                          <span className="text-[10px] text-muted-foreground uppercase block">
                            Concrete Volume
                          </span>
                          <span className="text-sm font-bold text-foreground">
                            {activeItem.metrics.concrete} m³
                          </span>
                        </div>
                        <div>
                          <span className="text-[10px] text-muted-foreground uppercase block">
                            Steel Weight
                          </span>
                          <span className="text-sm font-bold text-primary">
                            {activeItem.metrics.steel} kg
                          </span>
                        </div>
                        <div>
                          <span className="text-[10px] text-muted-foreground uppercase block">
                            Total Unit Weight
                          </span>
                          <span className="text-sm font-bold text-foreground">
                            {activeItem.metrics.weight} t
                          </span>
                        </div>
                      </div>

                      {/* Engineering Features List */}
                      <div className="rounded-xl border border-border bg-card p-4 space-y-2">
                        <h4 className="text-xs font-bold text-foreground flex items-center gap-1.5 uppercase font-mono">
                          <CheckCircle2 className="size-3.5 text-success" /> Engineering & Mould
                          Specifications
                        </h4>
                        <ul className="space-y-1.5 text-xs text-muted-foreground">
                          {activeItem.features.map((f, i) => (
                            <li key={i} className="flex items-start gap-2">
                              <span className="size-1.5 rounded-full bg-primary mt-1.5 shrink-0" />
                              <span>{f}</span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      {/* Raw Inputs Dump */}
                      <div className="rounded-xl border border-border bg-muted/20 p-4 space-y-2 font-mono text-xs">
                        <span className="text-[10px] font-bold text-muted-foreground uppercase block">
                          Component Parameters ({Object.keys(activeItem.inputs).length} parameters)
                        </span>
                        <div className="grid gap-2 sm:grid-cols-3 text-[11px]">
                          {Object.entries(activeItem.inputs)
                            .filter(
                              ([k]) =>
                                k !== "customBBS" && k !== "baysConfig" && k !== "piecesConfig",
                            )
                            .map(([k, v]) => (
                              <div
                                key={k}
                                className="rounded bg-card border border-border px-2.5 py-1.5"
                              >
                                <span className="text-muted-foreground block text-[10px]">{k}</span>
                                <span className="font-bold text-foreground">{String(v)}</span>
                              </div>
                            ))}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* TAB 3: BBS REBAR SCHEDULE */}
                  {activeTab === "bbs" && (
                    <div className="space-y-4">
                      <div className="flex items-center justify-between">
                        <div>
                          <h4 className="text-sm font-bold text-foreground flex items-center gap-2">
                            <Table2 className="size-4 text-primary" /> Itemized Bar Bending Schedule
                            (BBS)
                          </h4>
                          <p className="text-xs text-muted-foreground">
                            Extracted and configured reinforcement schedule for {activeItem.name}.
                          </p>
                        </div>
                        <span className="font-mono text-xs font-bold text-primary bg-primary/10 px-2.5 py-1 rounded border border-primary/20">
                          Total Steel: {activeItem.metrics.steel} kg
                        </span>
                      </div>

                      {parsedBbs.length === 0 ? (
                        <div className="rounded-xl border border-border bg-muted/20 p-8 text-center text-xs text-muted-foreground">
                          No itemized rebar schedule found for this product.
                        </div>
                      ) : (
                        <div className="overflow-x-auto rounded-xl border border-border">
                          <table className="w-full text-left text-xs">
                            <thead className="border-b border-border bg-muted/60 font-mono text-[11px] text-muted-foreground uppercase">
                              <tr>
                                <th className="py-2.5 px-3">Mark</th>
                                <th className="py-2.5 px-3">Dia (mm)</th>
                                <th className="py-2.5 px-3">Shape Code</th>
                                <th className="py-2.5 px-3">Count (Nos)</th>
                                <th className="py-2.5 px-3">Length (mm)</th>
                                <th className="py-2.5 px-3">Total Weight (kg)</th>
                                <th className="py-2.5 px-3">Function / Notes</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-border">
                              {parsedBbs.map((b, i) => {
                                const w =
                                  Math.round(
                                    ((b.dia * b.dia) / 162) * (b.length / 1000) * b.count * 10,
                                  ) / 10;
                                return (
                                  <tr key={i} className="hover:bg-muted/20">
                                    <td className="py-2 px-3 font-mono font-bold text-foreground">
                                      {b.mark}
                                    </td>
                                    <td className="py-2 px-3 font-mono">Ø{b.dia}</td>
                                    <td className="py-2 px-3 font-mono text-muted-foreground">
                                      {b.shape}
                                    </td>
                                    <td className="py-2 px-3 font-mono">{b.count}</td>
                                    <td className="py-2 px-3 font-mono">{b.length} mm</td>
                                    <td className="py-2 px-3 font-mono font-bold text-primary">
                                      {w} kg
                                    </td>
                                    <td className="py-2 px-3 text-muted-foreground">{b.notes}</td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  )}

                  {/* TAB 4: 3D MODEL VIEW */}
                  {activeTab === "3d" && (
                    <div className="h-[460px] rounded-xl border border-border overflow-hidden bg-muted/30">
                      <Visualizer
                        boxes={active3D.boxes}
                        rods={active3D.rods}
                        label={`${activeItem.name} (${activeItem.drawingNo})`}
                        note="Interactive 3D model: orbit, pan, and zoom"
                        className="h-full"
                      />
                    </div>
                  )}
                </div>
              </>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-muted-foreground">
                <Box className="size-12 stroke-[1.2] text-muted-foreground/50 mb-2" />
                <p className="text-sm font-semibold">Select a standard product from the list</p>
                <p className="text-xs text-muted-foreground">
                  Or click &quot;Add Standard Product&quot; to create a new component.
                </p>
              </div>
            )}
          </main>
        </div>
      </div>

      {/* Fullscreen Drawing Viewer Modal */}
      {drawingViewerOpen && (
        <DrawingViewerModal
          open={drawingViewerOpen}
          onOpenChange={setDrawingViewerOpen}
          title={activeItem?.name}
          productCode={activeItem?.drawingNo}
          productName={activeItem?.name}
          drawings={drawingListForViewer}
        />
      )}
    </div>
  );
}
