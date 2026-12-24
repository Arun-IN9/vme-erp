import React, { useState, useMemo, useEffect, useRef } from "react";
import {
  Layers,
  Sparkles,
  Search,
  Upload,
  Box,
  Trash2,
  Table2,
  Ruler,
  Calendar,
  X,
  FileCode,
  FileText,
  CheckCircle2,
  ArrowRight,
  ArrowLeft,
  Filter,
  Maximize2,
  Minimize2,
  Plus,
  Eye,
  Download,
  Info,
  Save,
  FileSpreadsheet,
  Edit3,
  AlertCircle,
  Copy,
  Database,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  getCustomizedItems,
  deleteCustomizedItem,
  updateCustomizedItem,
  INDEXED_DB_NAME,
  type CustomizedItem,
} from "@/lib/customized-db";
import { barWeight, type Inputs, type Bar } from "@/lib/engine";
import { computeCustomized3D, type Customized3DResult } from "@/lib/customized-3d";
import { Visualizer } from "@/components/model-view";
import { ShapeSketch } from "@/components/drawing-sheets";
import { toast } from "sonner";

type Props = {
  isOpen?: boolean;
  isInline?: boolean;
  onClose?: () => void;
  activeProductKey: string;
  onSelectProduct: (productKey: string, inputs: Inputs, name: string) => void;
  onInsertAsPiece?: (item: CustomizedItem) => void;
  onOpenImport: () => void;
};

/**
 * Parses BBS rows from CSV, TSV, or plain text tables
 */
function parseBbsFromText(text: string, sourceName: string): Bar[] {
  const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const bars: Bar[] = [];

  for (const line of lines) {
    const lower = line.toLowerCase();
    if (
      (lower.includes("mark") && lower.includes("dia")) ||
      (lower.includes("bar") && lower.includes("shape")) ||
      lower.startsWith("#") ||
      lower.startsWith("//")
    ) {
      continue;
    }

    const parts = line.split(/[,\t|]+/).map(p => p.trim()).filter(Boolean);
    if (parts.length < 2) continue;

    const rawMark = parts[0] || `B-${bars.length + 1}`;
    let dia = 12;
    let shape = "M_00";
    let length = 1000;
    let count = 1;
    let notes = `From ${sourceName}`;

    const numMatches = parts.map(p => {
      const clean = p.replace(/[^\d.]/g, "");
      return clean ? parseFloat(clean) : NaN;
    });

    const diaCandidate = numMatches[1];
    if (!isNaN(diaCandidate) && diaCandidate >= 6 && diaCandidate <= 50) {
      dia = Math.round(diaCandidate);
    } else {
      const diaRegex = /(?:T|Y|Ø|DIA|#)?\s*(6|8|10|12|16|20|25|28|32|36|40)\b/i;
      const m = line.match(diaRegex);
      if (m && m[1]) dia = parseInt(m[1], 10);
    }

    const shapeCandidate = parts.find(
      p =>
        p.toUpperCase().startsWith("M_") ||
        p.toLowerCase().includes("straight") ||
        p.toLowerCase().includes("link") ||
        p.toLowerCase().includes("stirrup") ||
        p.toLowerCase().includes("u-")
    );
    if (shapeCandidate) {
      if (shapeCandidate.toUpperCase().startsWith("M_")) shape = shapeCandidate.toUpperCase();
      else if (shapeCandidate.toLowerCase().includes("link") || shapeCandidate.toLowerCase().includes("stirrup")) shape = "M_51";
      else if (shapeCandidate.toLowerCase().includes("u-")) shape = "M_21";
      else if (shapeCandidate.toLowerCase().includes("l-")) shape = "M_11";
    }

    const lenCandidate = numMatches.find((n, idx) => idx > 1 && !isNaN(n) && n >= 100 && n <= 24000);
    if (lenCandidate) {
      length = Math.round(lenCandidate);
    }

    const qtyCandidates = numMatches.filter((n, idx) => idx > 1 && !isNaN(n) && n !== lenCandidate && n >= 1 && n <= 5000);
    if (qtyCandidates.length > 0) {
      count = Math.round(qtyCandidates[0]);
    }

    if (parts.length >= 6) {
      notes = parts.slice(5).join(" ");
    }

    bars.push({
      element: sourceName,
      mark: rawMark,
      dia,
      shape,
      length,
      count: Math.max(1, count),
      n: 1,
      dims: { B: length },
      notes,
    });
  }

  return bars;
}

export function CustomizedManagerModal({
  isOpen = false,
  isInline = false,
  onClose = () => {},
  activeProductKey,
  onSelectProduct,
  onInsertAsPiece,
  onOpenImport,
}: Props) {
  const [items, setItems] = useState<CustomizedItem[]>([]);
  const [filterProduct, setFilterProduct] = useState<string>("all");
  const [search, setSearch] = useState<string>("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(true);
  const [detailTab, setDetailTab] = useState<"specs" | "bbs">("specs");

  // Local editing states
  const [editInputs, setEditInputs] = useState<Inputs>({});
  const [editName, setEditName] = useState<string>("");
  const [editDrawingNo, setEditDrawingNo] = useState<string>("");
  const [editBars, setEditBars] = useState<Bar[]>([]);
  const [isDirty, setIsDirty] = useState<boolean>(false);
  const [showPasteModal, setShowPasteModal] = useState<boolean>(false);
  const [pasteText, setPasteText] = useState<string>("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const refreshItems = () => {
    const all = getCustomizedItems();
    setItems(all);
    if (all.length > 0) {
      setSelectedId(prev =>
        prev && all.some(it => it.id === prev)
          ? prev
          : (all.find(it => it.productKey === activeProductKey) || all[0])?.id ?? null
      );
    } else {
      setSelectedId(null);
    }
  };

  useEffect(() => {
    if (isOpen || isInline) {
      refreshItems();
      const handleStorage = () => refreshItems();
      window.addEventListener("storage", handleStorage);
      return () => window.removeEventListener("storage", handleStorage);
    }
  }, [isOpen, isInline, activeProductKey]);

  const filteredItems = useMemo(() => {
    return items.filter(item => {
      const matchProduct = filterProduct === "all" || item.productKey === filterProduct;
      const q = search.toLowerCase();
      const matchSearch =
        !search ||
        item.name.toLowerCase().includes(q) ||
        item.drawingNo.toLowerCase().includes(q) ||
        item.fileName.toLowerCase().includes(q) ||
        (item.features && item.features.some(f => f.toLowerCase().includes(q)));
      return matchProduct && matchSearch;
    });
  }, [items, filterProduct, search]);

  const activeItem = useMemo(() => {
    if (!selectedId) return filteredItems[0] || null;
    return items.find(it => it.id === selectedId) || filteredItems[0] || null;
  }, [items, selectedId, filteredItems]);

  // Synchronize local edit state when activeItem changes
  useEffect(() => {
    if (activeItem) {
      setEditInputs({ ...activeItem.inputs });
      setEditName(activeItem.name);
      setEditDrawingNo(activeItem.drawingNo);

      let initialBars: Bar[] = [];
      if (activeItem.customBBS) {
        try {
          const parsed =
            typeof activeItem.customBBS === "string"
              ? JSON.parse(activeItem.customBBS)
              : activeItem.customBBS;
          if (Array.isArray(parsed) && parsed.length > 0) {
            initialBars = parsed.map((b: any, idx: number) => ({
              element: activeItem.name,
              mark: b.mark || `B${idx + 1}`,
              dia: Number(b.dia) || 10,
              shape: b.shape || "M_00",
              count: Number(b.qty ?? b.count) || 1,
              length: Number(b.length) || 1000,
              n: 1,
              dims: b.dims || { B: Number(b.length) || 1000 },
              notes: b.notes || "",
            }));
          }
        } catch {}
      }

      if (initialBars.length === 0) {
        try {
          const res = computeCustomized3D(activeItem);
          initialBars = res?.bars || [];
        } catch {}
      }

      setEditBars(initialBars);
      setIsDirty(false);
    }
  }, [activeItem?.id]);

  // Live item with user edits merged in
  const liveCustomizedItem = useMemo<CustomizedItem | null>(() => {
    if (!activeItem) return null;
    return {
      ...activeItem,
      name: editName || activeItem.name,
      drawingNo: editDrawingNo || activeItem.drawingNo,
      inputs: { ...activeItem.inputs, ...editInputs },
      customBBS: JSON.stringify(editBars),
    };
  }, [activeItem, editName, editDrawingNo, editInputs, editBars]);

  // Compute live 3D model & reinforcement using user-modified inputs
  const computedPiece3D = useMemo<Customized3DResult | null>(() => {
    if (!liveCustomizedItem) return null;
    try {
      return computeCustomized3D(liveCustomizedItem);
    } catch {
      return null;
    }
  }, [liveCustomizedItem]);

  // Calculate live total steel weight from editBars
  const totalSteelWeight = useMemo(() => {
    return editBars.reduce((sum, b) => {
      const dia = Number(b.dia) || 10;
      const len = Number(b.length) || 1000;
      const count = Number(b.count) || 1;
      return sum + ((dia * dia) / 162) * (len / 1000) * count;
    }, 0);
  }, [editBars]);

  const totalBarLengthM = useMemo(() => {
    return editBars.reduce((sum, b) => sum + (Number(b.length || 0) * Number(b.count || 1)) / 1000, 0);
  }, [editBars]);

  const totalBarCount = useMemo(() => {
    return editBars.reduce((sum, b) => sum + Number(b.count || 1), 0);
  }, [editBars]);

  // Summary by diameter
  const diaSummary = useMemo(() => {
    const map = new Map<number, { length: number; weight: number; count: number }>();
    editBars.forEach(b => {
      const dia = Number(b.dia) || 10;
      const len = (Number(b.length || 0) * Number(b.count || 1)) / 1000;
      const wt = ((dia * dia) / 162) * (Number(b.length || 0) / 1000) * Number(b.count || 1);
      const cur = map.get(dia) || { length: 0, weight: 0, count: 0 };
      map.set(dia, {
        length: cur.length + len,
        weight: cur.weight + wt,
        count: cur.count + Number(b.count || 1),
      });
    });
    return Array.from(map.entries())
      .map(([dia, data]) => ({ dia, ...data }))
      .sort((a, b) => a.dia - b.dia);
  }, [editBars]);

  if (!isInline && !isOpen) return null;

  const handleDelete = (id: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (confirm("Are you sure you want to delete this customized item?")) {
      deleteCustomizedItem(id);
      const updated = getCustomizedItems();
      setItems(updated);
      if (selectedId === id) {
        setSelectedId(updated[0]?.id ?? null);
      }
      toast.success("Customized item removed from library.");
    }
  };

  const handleOpenInStudio = (item: CustomizedItem) => {
    onSelectProduct(item.productKey, item.inputs, item.name);
    if (!isInline) onClose();
  };

  const handleInsert = (item: CustomizedItem, e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (onInsertAsPiece) {
      onInsertAsPiece(item);
      if (!isInline) onClose();
    }
  };

  // Dimension edit change handler
  const handleDimensionChange = (key: string, val: any) => {
    setEditInputs(prev => ({ ...prev, [key]: val }));
    setIsDirty(true);
  };

  // Add a new BBS row
  const handleAddBarRow = () => {
    const newBar: Bar = {
      element: editName || "Custom Precast Unit",
      mark: `B${editBars.length + 1}`,
      dia: 12,
      shape: "M_00",
      count: 4,
      length: Number(editInputs["unitLength"] || editInputs["length"] || editInputs["height"] || 2000),
      n: 1,
      dims: { B: Number(editInputs["unitLength"] || editInputs["length"] || editInputs["height"] || 2000) },
      notes: "Reinforcement bar",
    };
    setEditBars(prev => [...prev, newBar]);
    setIsDirty(true);
    toast.success("Added new rebar row. You can edit the values below.");
  };

  // Remove a BBS row
  const handleDeleteBarRow = (index: number) => {
    setEditBars(prev => prev.filter((_, i) => i !== index));
    setIsDirty(true);
  };

  // Update a single BBS bar field
  const handleUpdateBarField = (index: number, field: keyof Bar, value: any) => {
    setEditBars(prev =>
      prev.map((b, i) => {
        if (i !== index) return b;
        const updated = { ...b, [field]: value };
        if (field === "length") {
          updated.dims = { ...b.dims, B: Number(value) || 1000 };
        }
        return updated;
      })
    );
    setIsDirty(true);
  };

  // Handle uploading multiple BBS files (PDF / CSV / Excel / TXT)
  const handleBbsFilesUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const parsedBars: Bar[] = [];
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      try {
        const text = await f.text();
        const extracted = parseBbsFromText(text, f.name.replace(/\.[^/.]+$/, ""));
        if (extracted.length > 0) {
          parsedBars.push(...extracted);
        } else {
          // If no lines could be matched (binary PDF or non-standard format), generate initial structured bar row for this file
          parsedBars.push({
            element: editName || "Custom Precast Unit",
            mark: `S-${editBars.length + parsedBars.length + 1}`,
            dia: 12,
            shape: "M_00",
            length: Number(editInputs["unitLength"] || editInputs["length"] || editInputs["height"] || 2400),
            count: 4,
            n: 1,
            dims: { B: Number(editInputs["unitLength"] || editInputs["length"] || editInputs["height"] || 2400) },
            notes: `Schedule from file: ${f.name}`,
          });
        }
      } catch (err) {
        console.error("Error reading BBS file:", err);
      }
    }

    if (parsedBars.length > 0) {
      setEditBars(prev => [...prev, ...parsedBars]);
      setIsDirty(true);
      toast.success(`Imported and appended ${parsedBars.length} rebar rows from ${files.length} client BBS file(s)!`);
    } else {
      toast.error("Could not extract BBS data from uploaded files.");
    }

    if (e.target) e.target.value = "";
  };

  // Handle pasting BBS tabular data from clipboard
  const handleApplyPastedBbs = () => {
    if (!pasteText.trim()) return;
    const parsed = parseBbsFromText(pasteText, "Client BBS Table");
    if (parsed.length > 0) {
      setEditBars(prev => [...prev, ...parsed]);
      setIsDirty(true);
      toast.success(`Appended ${parsed.length} rebar items from pasted schedule!`);
      setShowPasteModal(false);
      setPasteText("");
    } else {
      toast.error("Could not parse rebar rows. Make sure each line has: Mark, Dia, Shape, Length, Qty");
    }
  };

  // Save the custom drawing changes permanently
  const handleSaveCustomDrawing = () => {
    if (!activeItem || !liveCustomizedItem) return;

    const type = computedPiece3D?.elementType || "general";
    let concVol = computedPiece3D?.concrete || activeItem.metrics.concrete;
    if (!concVol || concVol <= 0) {
      const w = Number(editInputs["width"]) || 600;
      const d = Number(editInputs["depth"]) || 600;
      const h = Number(editInputs["height"]) || 1000;
      concVol = Math.round(((w * d * h) / 1e9) * 100) / 100;
    }

    const calcSteel = Math.round(totalSteelWeight * 10) / 10;

    let dimStr = activeItem.metrics.dimensions;
    if (type === "drain") {
      const w = (Number(editInputs["clearWidth"] ?? activeItem.inputs["clearWidth"]) || 600) + 2 * (Number(editInputs["wallT"] ?? activeItem.inputs["wallT"]) || 100);
      const d = (Number(editInputs["clearDepth"] ?? activeItem.inputs["clearDepth"]) || 450) + (Number(editInputs["baseT"] ?? activeItem.inputs["baseT"]) || 100);
      const l = Number(editInputs["unitLength"] ?? activeItem.inputs["unitLength"]) || 3000;
      dimStr = `${w} × ${d} × ${l} mm`;
    } else if (type === "column") {
      const w = editInputs["width"] ?? activeItem.inputs["width"] ?? 350;
      const d = editInputs["depth"] ?? activeItem.inputs["depth"] ?? 450;
      const h = editInputs["height"] ?? activeItem.inputs["height"] ?? 3400;
      dimStr = `${w} × ${d} × ${h} mm`;
    } else if (type === "footing") {
      const bl = editInputs["baseLength"] ?? activeItem.inputs["baseLength"] ?? 2500;
      const bw = editInputs["baseWidth"] ?? activeItem.inputs["baseWidth"] ?? 1250;
      const bt = Number(editInputs["baseThickness"] ?? activeItem.inputs["baseThickness"] ?? 200);
      const ph = Number(editInputs["pedestalHeight"] ?? activeItem.inputs["pedestalHeight"] ?? 500);
      dimStr = `${bl} × ${bw} × ${bt + ph} mm`;
    } else if (type === "panel") {
      const l = editInputs["unitLength"] ?? editInputs["length"] ?? editInputs["width"] ?? activeItem.inputs["unitLength"] ?? activeItem.inputs["width"] ?? 6820;
      const h = editInputs["height"] ?? activeItem.inputs["height"] ?? 1200;
      const t = editInputs["thickness"] ?? activeItem.inputs["thickness"] ?? 120;
      dimStr = `${l} × ${h} × ${t} mm`;
    } else if (editInputs["width"] && editInputs["depth"] && editInputs["height"]) {
      dimStr = `${editInputs["width"]} × ${editInputs["depth"]} × ${editInputs["height"]} mm`;
    }

    const updated: CustomizedItem = {
      ...activeItem,
      name: editName.trim() || activeItem.name,
      drawingNo: editDrawingNo.trim() || activeItem.drawingNo,
      inputs: { ...activeItem.inputs, ...editInputs },
      customBBS: JSON.stringify(editBars),
      metrics: {
        concrete: concVol,
        steel: calcSteel,
        weight: Math.round(concVol * 2.4 * 100) / 100,
        dimensions: dimStr,
      },
      isUserEdited: true,
    };

    updateCustomizedItem(updated);
    refreshItems();
    setIsDirty(false);
    toast.success(`Custom drawing "${updated.name}" saved and updated in library!`);
  };

  const mainContent = (
    <div
      className={cn(
        "relative flex flex-col border border-border bg-card shadow-xs transition-all duration-200 overflow-hidden",
        isInline
          ? "w-full rounded-xl"
          : isFullscreen
          ? "fixed inset-2 z-50 rounded-xl"
          : "max-h-[92vh] w-full max-w-7xl rounded-xl"
      )}
    >
      {/* Top Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-muted/40 p-3 sm:px-4 shrink-0">
        <div className="flex items-center gap-2.5">
          {isInline && (
            <Button
              variant="outline"
              size="sm"
              onClick={onClose}
              className="h-7.5 gap-1.5 px-2.5 text-xs font-semibold cursor-pointer border-border hover:bg-muted"
            >
              <ArrowLeft className="size-3.5" /> Back to Configurator
            </Button>
          )}
          <div className="grid size-8 place-items-center rounded-lg bg-primary/10 text-primary shrink-0">
            <Sparkles className="size-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm sm:text-base font-bold text-foreground">
                Customized Precast Library & 3D Studio
              </h2>
              <span className="rounded-full bg-primary/15 border border-primary/30 px-2 py-0.5 font-mono text-[10px] font-bold text-primary">
                {items.length} Saved Units
              </span>
              <div className="hidden sm:inline-flex items-center gap-1 rounded-full bg-emerald-500/10 border border-emerald-500/25 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                <Database className="size-3" />
                <span>DB: {INDEXED_DB_NAME} (Active)</span>
              </div>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {/* Save Button in Header */}
          {activeItem && (
            <Button
              size="sm"
              onClick={handleSaveCustomDrawing}
              disabled={!isDirty}
              className={cn(
                "h-7.5 gap-1.5 px-3 text-xs font-semibold cursor-pointer shadow-xs transition-all",
                isDirty
                  ? "bg-emerald-600 hover:bg-emerald-700 text-white animate-pulse"
                  : "bg-muted text-muted-foreground border border-border hover:bg-muted"
              )}
            >
              <Save className="size-3.5" />
              {isDirty ? "Save Custom Drawing *" : "Saved"}
            </Button>
          )}

          <Button
            size="sm"
            onClick={() => {
              if (!isInline) onClose();
              onOpenImport();
            }}
            className="h-7.5 px-2.5 gap-1.5 bg-primary text-xs font-semibold text-primary-foreground shadow-2xs hover:bg-primary/90 cursor-pointer"
          >
            <Upload className="size-3.5" /> Import Drawing (PDF / DWG)
          </Button>

          {!isInline && (
            <>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setIsFullscreen(!isFullscreen)}
                title={isFullscreen ? "Restore Window" : "Full Screen"}
                className="size-7.5 cursor-pointer text-muted-foreground hover:text-foreground"
              >
                {isFullscreen ? <Minimize2 className="size-3.5" /> : <Maximize2 className="size-3.5" />}
              </Button>
              <Button
                variant="ghost"
                size="icon"
                onClick={onClose}
                aria-label="Close"
                className="size-7.5 cursor-pointer"
              >
                <X className="size-3.5" />
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Main 2-Pane Content Workspace */}
      <div className="flex flex-1 min-h-0 overflow-hidden flex-col md:flex-row">
        {/* Left Panel: Library List & Filters */}
        <div className="flex flex-col w-full md:w-[360px] lg:w-[400px] border-b md:border-b-0 md:border-r border-border bg-muted/10 shrink-0">
          {/* Toolbar (Filters & Search) */}
          <div className="p-2.5 border-b border-border space-y-2 bg-card/60 shrink-0">
            {/* Product category tabs */}
            <div className="flex flex-wrap gap-1">
              {[
                { id: "all", label: "All" },
                { id: "drain", label: "U-Drains" },
                { id: "wall", label: "Walls" },
                { id: "tank", label: "Tanks" },
              ].map(tab => (
                <button
                  key={tab.id}
                  onClick={() => setFilterProduct(tab.id)}
                  className={cn(
                    "rounded-md px-2.5 py-1 text-[11px] font-semibold transition-all cursor-pointer",
                    filterProduct === tab.id
                      ? "bg-primary text-primary-foreground shadow-xs"
                      : "bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground"
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Search box */}
            <div className="relative">
              <Search className="absolute left-2.5 top-2 size-3.5 text-muted-foreground" />
              <input
                type="text"
                placeholder="Search drawings, marks, features..."
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="h-7 w-full rounded-md border border-input bg-background pl-8 pr-2.5 text-xs focus:border-primary focus:outline-none"
              />
            </div>
          </div>

          {/* Scrollable list of items */}
          <div className="flex-1 overflow-y-auto p-2.5 space-y-2">
            {filteredItems.length === 0 ? (
              <div className="flex flex-col items-center justify-center p-8 text-center text-muted-foreground">
                <Box className="size-8 stroke-1 text-muted-foreground/60 mb-2" />
                <p className="text-xs font-semibold">No customized products found</p>
                <p className="text-[11px] mt-0.5">
                  {search ? "No items matching your search." : "Import your first customized CAD or PDF drawing."}
                </p>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    if (!isInline) onClose();
                    onOpenImport();
                  }}
                  className="mt-3 gap-1.5 text-xs"
                >
                  <Upload className="size-3.5" /> Import Drawing
                </Button>
              </div>
            ) : (
              filteredItems.map(item => {
                const isSelected = activeItem?.id === item.id;
                return (
                  <div
                    key={item.id}
                    onClick={() => setSelectedId(item.id)}
                    className={cn(
                      "group relative rounded-xl border p-2.5 transition-all cursor-pointer",
                      isSelected
                        ? "border-primary bg-primary/5 shadow-sm ring-1 ring-primary/40"
                        : "border-border bg-card hover:border-primary/50 hover:bg-muted/20"
                    )}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-foreground">
                          {item.productKey === "drain" ? "U-DRAIN" : item.productKey === "wall" ? "WALL" : "TANK"}
                        </span>
                        <span className="rounded bg-primary/10 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-primary">
                          .{item.fileType.toUpperCase()}
                        </span>
                      </div>
                      <span className="font-mono text-[9px] text-muted-foreground">
                        {new Date(item.createdAt).toLocaleDateString("en-IN", { month: "short", day: "numeric" })}
                      </span>
                    </div>

                    <h4 className="mt-1 text-xs font-bold text-foreground group-hover:text-primary transition-colors truncate">
                      {isSelected ? editName || item.name : item.name}
                    </h4>
                    <p className="font-mono text-[10px] text-muted-foreground truncate">
                      {isSelected ? editDrawingNo || item.drawingNo : item.drawingNo}
                    </p>

                    {/* Dimensions metric strip */}
                    <div className="mt-1.5 grid grid-cols-3 gap-1 rounded bg-muted/30 p-1.5 font-mono text-[10px]">
                      <div>
                        <span className="block text-[8px] text-muted-foreground uppercase">Size</span>
                        <strong className="text-foreground truncate block">{item.metrics.dimensions}</strong>
                      </div>
                      <div>
                        <span className="block text-[8px] text-muted-foreground uppercase">Concrete</span>
                        <strong className="text-foreground">{item.metrics.concrete} m³</strong>
                      </div>
                      <div>
                        <span className="block text-[8px] text-muted-foreground uppercase">Steel</span>
                        <strong className="text-primary">{item.metrics.steel} kg</strong>
                      </div>
                    </div>

                    {/* Action buttons on card */}
                    <div className="mt-2 flex items-center justify-between border-t border-border/50 pt-1.5 text-[11px]">
                      <span className="flex items-center gap-1 text-[10px] font-semibold text-primary">
                        <Eye className="size-3" /> View 3D & Specs
                      </span>
                      <div className="flex items-center gap-1">
                        {onInsertAsPiece && (
                          <button
                            type="button"
                            onClick={e => handleInsert(item, e)}
                            className="rounded bg-primary/10 px-2 py-0.5 font-semibold text-[10px] text-primary hover:bg-primary/20 transition-colors"
                            title="Insert into active 3D model run"
                          >
                            + Insert
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={e => handleDelete(item.id, e)}
                          className="rounded p-1 text-muted-foreground hover:bg-danger/10 hover:text-danger"
                          title="Delete"
                        >
                          <Trash2 className="size-3" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right Panel: Live 3D Interactive Viewer, Dimensions & BBS */}
        <div className="flex-1 flex flex-col min-h-0 bg-background overflow-y-auto">
          {activeItem && computedPiece3D ? (
            <div className="flex-1 flex flex-col p-3 sm:p-4 space-y-3">
              {/* Active Item Title & Quick Action Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-border bg-card p-3 shadow-xs">
                <div className="flex-1 min-w-[260px] space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-primary/10 px-2 py-0.5 font-mono text-[9.5px] font-bold text-primary uppercase">
                      {computedPiece3D.elementType === "column"
                        ? "Precast Corner Column"
                        : computedPiece3D.elementType === "footing"
                        ? "Precast Pocket Footing"
                        : computedPiece3D.elementType === "drain"
                        ? "Precast U-Drain Unit"
                        : computedPiece3D.elementType === "panel"
                        ? "Precast Wall Panel"
                        : "Precast Customized Unit"}
                    </span>
                    {isDirty ? (
                      <span className="rounded bg-amber-500/15 border border-amber-500/30 text-amber-600 px-1.5 py-0.2 font-mono text-[9.5px] font-semibold flex items-center gap-1">
                        <AlertCircle className="size-3" /> Unsaved Edits
                      </span>
                    ) : (
                      <span className="rounded bg-emerald-500/10 border border-emerald-500/30 text-emerald-600 px-1.5 py-0.2 font-mono text-[9.5px] font-semibold flex items-center gap-1">
                        <CheckCircle2 className="size-3" /> Saved in Library
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={editName}
                      onChange={e => {
                        setEditName(e.target.value);
                        setIsDirty(true);
                      }}
                      placeholder="Drawing Title / Name"
                      className="font-bold text-sm sm:text-base text-foreground bg-transparent border-b border-dashed border-input hover:border-primary focus:border-primary focus:outline-none min-w-[240px] px-0.5"
                    />
                    <span className="text-muted-foreground text-xs">·</span>
                    <input
                      type="text"
                      value={editDrawingNo}
                      onChange={e => {
                        setEditDrawingNo(e.target.value);
                        setIsDirty(true);
                      }}
                      placeholder="Drawing No"
                      className="font-mono text-xs text-muted-foreground bg-transparent border-b border-dashed border-input hover:border-primary focus:border-primary focus:outline-none w-36 px-0.5"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  <Button
                    size="sm"
                    onClick={handleSaveCustomDrawing}
                    disabled={!isDirty}
                    className={cn(
                      "h-7.5 gap-1.5 px-3 text-xs font-semibold cursor-pointer shadow-xs",
                      isDirty ? "bg-emerald-600 hover:bg-emerald-700 text-white" : "bg-muted text-muted-foreground"
                    )}
                  >
                    <Save className="size-3.5" /> Save Changes
                  </Button>
                  {onInsertAsPiece && (
                    <Button
                      size="sm"
                      onClick={() => handleInsert(liveCustomizedItem || activeItem)}
                      className="h-7.5 gap-1.5 bg-primary text-xs font-semibold text-primary-foreground shadow-xs hover:bg-primary/90 cursor-pointer"
                    >
                      <Plus className="size-3.5" /> Insert into 3D Model Run
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handleOpenInStudio(liveCustomizedItem || activeItem)}
                    className="h-7.5 gap-1.5 text-xs font-semibold cursor-pointer border-border hover:bg-muted"
                  >
                    <Sparkles className="size-3.5 text-primary" /> Open in Studio
                  </Button>
                </div>
              </div>

              {/* 3D Visualizer Viewport */}
              <div className="flex flex-col rounded-xl border border-border bg-card overflow-hidden shadow-xs shrink-0">
                <div className="flex items-center justify-between border-b border-border bg-muted/40 px-3.5 py-2">
                  <span className="flex items-center gap-2 text-xs font-bold text-foreground">
                    <Box className="size-3.5 text-primary" /> Interactive 3D Model Viewer — {computedPiece3D.elementLabel}
                  </span>
                  <div className="flex items-center gap-2 font-mono text-[10px] text-muted-foreground">
                    <span>{computedPiece3D.boxes.length} 3D solids</span>
                    <span>·</span>
                    <span>{computedPiece3D.rods.length} rebar rods</span>
                  </div>
                </div>

                <div className="h-[340px] sm:h-[400px] w-full bg-background relative">
                  <Visualizer
                    boxes={computedPiece3D.boxes}
                    rods={computedPiece3D.rods}
                    note={computedPiece3D.viewNote}
                    label={editName || activeItem.name}
                    inputs={editInputs}
                    productKey={activeItem.productKey}
                    className="h-full"
                  />
                </div>
              </div>

              {/* Lower Detail Tabs: Geometric Dimensions & Bar Bending Schedule (BBS) */}
              <div className="rounded-xl border border-border bg-card shadow-xs overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/30 px-3 py-2">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setDetailTab("specs")}
                      className={cn(
                        "flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer",
                        detailTab === "specs"
                          ? "bg-background text-foreground shadow-xs border border-border/60"
                          : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      <Ruler className="size-3.5 text-primary" /> Geometric Dimensions & Specs (Editable)
                    </button>
                    <button
                      type="button"
                      onClick={() => setDetailTab("bbs")}
                      className={cn(
                        "flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer",
                        detailTab === "bbs"
                          ? "bg-background text-foreground shadow-xs border border-border/60"
                          : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      <Table2 className="size-3.5 text-primary" /> Bar Bending Schedule (BBS)
                      <span className="rounded bg-primary/20 px-1.5 py-0.2 font-mono text-[10px] font-bold text-primary">
                        {editBars.length} Bars
                      </span>
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-bold text-primary">
                      Total Steel: {totalSteelWeight.toFixed(1)} kg · Concrete: {computedPiece3D.concrete.toFixed(2)} m³
                    </span>
                    <Button
                      size="sm"
                      onClick={handleSaveCustomDrawing}
                      disabled={!isDirty}
                      className={cn(
                        "h-7 gap-1 px-2.5 text-xs font-semibold cursor-pointer",
                        isDirty ? "bg-emerald-600 hover:bg-emerald-700 text-white" : "bg-muted text-muted-foreground"
                      )}
                    >
                      <Save className="size-3" /> Save Drawing
                    </Button>
                  </div>
                </div>

                <div className="p-3">
                  {detailTab === "specs" ? (
                    <div className="space-y-3">
                      {/* Product-Specific Editable Dimensions Grid */}
                      {computedPiece3D.elementType === "column" ? (
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono text-xs">
                          <div className="rounded-lg border border-border bg-background p-2">
                            <span className="block text-[9.5px] font-sans font-semibold text-muted-foreground mb-1">
                              Column Width (mm)
                            </span>
                            <Input
                              type="number"
                              value={editInputs["width"] ?? 350}
                              onChange={e => handleDimensionChange("width", Number(e.target.value) || 0)}
                              className="h-7 font-mono font-bold text-xs"
                            />
                          </div>
                          <div className="rounded-lg border border-border bg-background p-2">
                            <span className="block text-[9.5px] font-sans font-semibold text-muted-foreground mb-1">
                              Column Depth / Thickness (mm)
                            </span>
                            <Input
                              type="number"
                              value={editInputs["depth"] ?? editInputs["thickness"] ?? 450}
                              onChange={e => {
                                const v = Number(e.target.value) || 0;
                                handleDimensionChange("depth", v);
                                handleDimensionChange("thickness", v);
                              }}
                              className="h-7 font-mono font-bold text-xs"
                            />
                          </div>
                          <div className="rounded-lg border border-border bg-background p-2">
                            <span className="block text-[9.5px] font-sans font-semibold text-muted-foreground mb-1">
                              Total Height (mm)
                            </span>
                            <Input
                              type="number"
                              value={editInputs["height"] ?? 3400}
                              onChange={e => handleDimensionChange("height", Number(e.target.value) || 0)}
                              className="h-7 font-mono font-bold text-xs"
                            />
                          </div>
                          <div className="rounded-lg border border-border bg-background p-2">
                            <span className="block text-[9.5px] font-sans font-semibold text-muted-foreground mb-1">
                              Concrete Grade
                            </span>
                            <select
                              value={String(editInputs["grade"] || "M50")}
                              onChange={e => handleDimensionChange("grade", e.target.value)}
                              className="h-7 w-full rounded-md border border-input bg-background px-2 font-mono text-xs font-bold"
                            >
                              <option value="M30">M30</option>
                              <option value="M40">M40</option>
                              <option value="M45">M45</option>
                              <option value="M50">M50</option>
                              <option value="M60">M60</option>
                            </select>
                          </div>
                          <div className="rounded-lg border border-border bg-background p-2">
                            <span className="block text-[9.5px] font-sans font-semibold text-muted-foreground mb-1">
                              Side Groove Width (mm)
                            </span>
                            <Input
                              type="number"
                              value={editInputs["grooveWidth"] ?? 150}
                              onChange={e => handleDimensionChange("grooveWidth", Number(e.target.value) || 0)}
                              className="h-7 font-mono text-xs"
                            />
                          </div>
                          <div className="rounded-lg border border-border bg-background p-2">
                            <span className="block text-[9.5px] font-sans font-semibold text-muted-foreground mb-1">
                              Side Groove Depth (mm)
                            </span>
                            <Input
                              type="number"
                              value={editInputs["grooveDepth"] ?? 115}
                              onChange={e => handleDimensionChange("grooveDepth", Number(e.target.value) || 0)}
                              className="h-7 font-mono text-xs"
                            />
                          </div>
                          <div className="rounded-lg border border-border bg-background p-2">
                            <span className="block text-[9.5px] font-sans font-semibold text-muted-foreground mb-1">
                              Base Socket Embed (mm)
                            </span>
                            <Input
                              type="number"
                              value={editInputs["socketEmbed"] ?? 1150}
                              onChange={e => handleDimensionChange("socketEmbed", Number(e.target.value) || 0)}
                              className="h-7 font-mono text-xs"
                            />
                          </div>
                          <div className="rounded-lg border border-border bg-background p-2">
                            <span className="block text-[9.5px] font-sans font-semibold text-muted-foreground mb-1">
                              Top Sleeve Dia (mm)
                            </span>
                            <Input
                              type="number"
                              value={editInputs["topSleeveDia"] ?? 75}
                              onChange={e => handleDimensionChange("topSleeveDia", Number(e.target.value) || 0)}
                              className="h-7 font-mono text-xs"
                            />
                          </div>
                        </div>
                      ) : computedPiece3D.elementType === "footing" ? (
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono text-xs">
                          <div className="rounded-lg border border-border bg-background p-2">
                            <span className="block text-[9.5px] font-sans font-semibold text-muted-foreground mb-1">
                              Base Pad Length (mm)
                            </span>
                            <Input
                              type="number"
                              value={editInputs["baseLength"] ?? 2500}
                              onChange={e => handleDimensionChange("baseLength", Number(e.target.value) || 0)}
                              className="h-7 font-mono font-bold text-xs"
                            />
                          </div>
                          <div className="rounded-lg border border-border bg-background p-2">
                            <span className="block text-[9.5px] font-sans font-semibold text-muted-foreground mb-1">
                              Base Pad Width (mm)
                            </span>
                            <Input
                              type="number"
                              value={editInputs["baseWidth"] ?? 1250}
                              onChange={e => handleDimensionChange("baseWidth", Number(e.target.value) || 0)}
                              className="h-7 font-mono font-bold text-xs"
                            />
                          </div>
                          <div className="rounded-lg border border-border bg-background p-2">
                            <span className="block text-[9.5px] font-sans font-semibold text-muted-foreground mb-1">
                              Base Pad Thickness (mm)
                            </span>
                            <Input
                              type="number"
                              value={editInputs["baseThickness"] ?? 200}
                              onChange={e => handleDimensionChange("baseThickness", Number(e.target.value) || 0)}
                              className="h-7 font-mono text-xs"
                            />
                          </div>
                          <div className="rounded-lg border border-border bg-background p-2">
                            <span className="block text-[9.5px] font-sans font-semibold text-muted-foreground mb-1">
                              Concrete Grade
                            </span>
                            <select
                              value={String(editInputs["grade"] || "M40")}
                              onChange={e => handleDimensionChange("grade", e.target.value)}
                              className="h-7 w-full rounded-md border border-input bg-background px-2 font-mono text-xs font-bold"
                            >
                              <option value="M30">M30</option>
                              <option value="M35">M35</option>
                              <option value="M40">M40</option>
                              <option value="M50">M50</option>
                            </select>
                          </div>
                          <div className="rounded-lg border border-border bg-background p-2">
                            <span className="block text-[9.5px] font-sans font-semibold text-muted-foreground mb-1">
                              Socket Pocket (L×W×D mm)
                            </span>
                            <div className="grid grid-cols-3 gap-1">
                              <Input
                                type="number"
                                placeholder="L"
                                value={editInputs["pocketLength"] ?? 500}
                                onChange={e => handleDimensionChange("pocketLength", Number(e.target.value) || 0)}
                                className="h-7 font-mono text-[11px] p-1"
                              />
                              <Input
                                type="number"
                                placeholder="W"
                                value={editInputs["pocketWidth"] ?? 400}
                                onChange={e => handleDimensionChange("pocketWidth", Number(e.target.value) || 0)}
                                className="h-7 font-mono text-[11px] p-1"
                              />
                              <Input
                                type="number"
                                placeholder="D"
                                value={editInputs["pocketDepth"] ?? 500}
                                onChange={e => handleDimensionChange("pocketDepth", Number(e.target.value) || 0)}
                                className="h-7 font-mono text-[11px] p-1"
                              />
                            </div>
                          </div>
                          <div className="rounded-lg border border-border bg-background p-2">
                            <span className="block text-[9.5px] font-sans font-semibold text-muted-foreground mb-1">
                              Pedestal Height (mm)
                            </span>
                            <Input
                              type="number"
                              value={editInputs["pedestalHeight"] ?? 500}
                              onChange={e => handleDimensionChange("pedestalHeight", Number(e.target.value) || 0)}
                              className="h-7 font-mono text-xs"
                            />
                          </div>
                          <div className="rounded-lg border border-border bg-background p-2">
                            <span className="block text-[9.5px] font-sans font-semibold text-muted-foreground mb-1">
                              Pedestal Wall Thickness (mm)
                            </span>
                            <Input
                              type="number"
                              value={editInputs["pedestalWallT"] ?? 150}
                              onChange={e => handleDimensionChange("pedestalWallT", Number(e.target.value) || 0)}
                              className="h-7 font-mono text-xs"
                            />
                          </div>
                          <div className="rounded-lg border border-border bg-background p-2">
                            <span className="block text-[9.5px] font-sans font-semibold text-muted-foreground mb-1">
                              Cantilever Toe Offset (mm)
                            </span>
                            <Input
                              type="number"
                              value={editInputs["toeOffset"] ?? 1700}
                              onChange={e => handleDimensionChange("toeOffset", Number(e.target.value) || 0)}
                              className="h-7 font-mono text-xs"
                            />
                          </div>
                        </div>
                      ) : computedPiece3D.elementType === "drain" ? (
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono text-xs">
                          <div className="rounded-lg border border-border bg-background p-2">
                            <span className="block text-[9.5px] font-sans font-semibold text-muted-foreground mb-1">
                              Internal Clear Width (mm)
                            </span>
                            <Input
                              type="number"
                              value={editInputs["clearWidth"] ?? 600}
                              onChange={e => {
                                const cw = Number(e.target.value) || 0;
                                handleDimensionChange("clearWidth", cw);
                                const wt = Number(editInputs["wallT"] ?? 100);
                                handleDimensionChange("width", cw + 2 * wt);
                              }}
                              className="h-7 font-mono font-bold text-xs"
                            />
                          </div>
                          <div className="rounded-lg border border-border bg-background p-2">
                            <span className="block text-[9.5px] font-sans font-semibold text-muted-foreground mb-1">
                              Internal Clear Depth (mm)
                            </span>
                            <Input
                              type="number"
                              value={editInputs["clearDepth"] ?? 450}
                              onChange={e => {
                                const cd = Number(e.target.value) || 0;
                                handleDimensionChange("clearDepth", cd);
                                const bt = Number(editInputs["baseT"] ?? 100);
                                handleDimensionChange("depth", cd + bt);
                              }}
                              className="h-7 font-mono font-bold text-xs"
                            />
                          </div>
                          <div className="rounded-lg border border-border bg-background p-2">
                            <span className="block text-[9.5px] font-sans font-semibold text-muted-foreground mb-1">
                              Unit Bed Length (mm)
                            </span>
                            <Input
                              type="number"
                              value={editInputs["unitLength"] ?? 3000}
                              onChange={e => handleDimensionChange("unitLength", Number(e.target.value) || 0)}
                              className="h-7 font-mono font-bold text-xs"
                            />
                          </div>
                          <div className="rounded-lg border border-border bg-background p-2">
                            <span className="block text-[9.5px] font-sans font-semibold text-muted-foreground mb-1">
                              Concrete Grade
                            </span>
                            <select
                              value={String(editInputs["grade"] || "M40")}
                              onChange={e => handleDimensionChange("grade", e.target.value)}
                              className="h-7 w-full rounded-md border border-input bg-background px-2 font-mono text-xs font-bold"
                            >
                              <option value="M30">M30</option>
                              <option value="M35">M35</option>
                              <option value="M40">M40</option>
                              <option value="M45">M45</option>
                              <option value="M50">M50</option>
                            </select>
                          </div>
                          <div className="rounded-lg border border-border bg-background p-2">
                            <span className="block text-[9.5px] font-sans font-semibold text-muted-foreground mb-1">
                              Wall Thickness (mm)
                            </span>
                            <Input
                              type="number"
                              value={editInputs["wallT"] ?? 100}
                              onChange={e => {
                                const wt = Number(e.target.value) || 0;
                                handleDimensionChange("wallT", wt);
                                const cw = Number(editInputs["clearWidth"] ?? 600);
                                handleDimensionChange("width", cw + 2 * wt);
                              }}
                              className="h-7 font-mono text-xs"
                            />
                          </div>
                          <div className="rounded-lg border border-border bg-background p-2">
                            <span className="block text-[9.5px] font-sans font-semibold text-muted-foreground mb-1">
                              Base Slab Thickness (mm)
                            </span>
                            <Input
                              type="number"
                              value={editInputs["baseT"] ?? 100}
                              onChange={e => {
                                const bt = Number(e.target.value) || 0;
                                handleDimensionChange("baseT", bt);
                                const cd = Number(editInputs["clearDepth"] ?? 450);
                                handleDimensionChange("depth", cd + bt);
                              }}
                              className="h-7 font-mono text-xs"
                            />
                          </div>
                          <div className="rounded-lg border border-border bg-background p-2">
                            <span className="block text-[9.5px] font-sans font-semibold text-muted-foreground mb-1">
                              Cover Slab Thickness (mm)
                            </span>
                            <Input
                              type="number"
                              value={editInputs["coverT"] ?? 150}
                              onChange={e => handleDimensionChange("coverT", Number(e.target.value) || 0)}
                              className="h-7 font-mono text-xs"
                            />
                          </div>
                          <div className="rounded-lg border border-border bg-background p-2">
                            <span className="block text-[9.5px] font-sans font-semibold text-muted-foreground mb-1">
                              Pipe Penetration Hole
                            </span>
                            <select
                              value={String(editInputs["pipeHole"] || "None")}
                              onChange={e => handleDimensionChange("pipeHole", e.target.value)}
                              className="h-7 w-full rounded-md border border-input bg-background px-2 font-mono text-xs"
                            >
                              <option value="None">None</option>
                              <option value="Ø100mm">Ø100mm Sleeve</option>
                              <option value="Ø150mm">Ø150mm Core</option>
                              <option value="Ø200mm">Ø200mm Core</option>
                              <option value="Ø300mm">Ø300mm Core</option>
                            </select>
                          </div>
                        </div>
                      ) : computedPiece3D.elementType === "panel" ? (
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono text-xs">
                          <div className="rounded-lg border border-border bg-background p-2">
                            <span className="block text-[9.5px] font-sans font-semibold text-muted-foreground mb-1">
                              Panel Length / Width (mm)
                            </span>
                            <Input
                              type="number"
                              value={editInputs["unitLength"] ?? editInputs["length"] ?? editInputs["width"] ?? 6820}
                              onChange={e => {
                                const v = Number(e.target.value) || 0;
                                handleDimensionChange("unitLength", v);
                                handleDimensionChange("length", v);
                                handleDimensionChange("width", v);
                              }}
                              className="h-7 font-mono font-bold text-xs"
                            />
                          </div>
                          <div className="rounded-lg border border-border bg-background p-2">
                            <span className="block text-[9.5px] font-sans font-semibold text-muted-foreground mb-1">
                              Panel Height (mm)
                            </span>
                            <Input
                              type="number"
                              value={editInputs["height"] ?? 1200}
                              onChange={e => handleDimensionChange("height", Number(e.target.value) || 0)}
                              className="h-7 font-mono font-bold text-xs"
                            />
                          </div>
                          <div className="rounded-lg border border-border bg-background p-2">
                            <span className="block text-[9.5px] font-sans font-semibold text-muted-foreground mb-1">
                              Panel Thickness (mm)
                            </span>
                            <Input
                              type="number"
                              value={editInputs["thickness"] ?? editInputs["wallT"] ?? 120}
                              onChange={e => {
                                const v = Number(e.target.value) || 0;
                                handleDimensionChange("thickness", v);
                                handleDimensionChange("wallT", v);
                              }}
                              className="h-7 font-mono text-xs"
                            />
                          </div>
                          <div className="rounded-lg border border-border bg-background p-2">
                            <span className="block text-[9.5px] font-sans font-semibold text-muted-foreground mb-1">
                              Concrete Grade
                            </span>
                            <select
                              value={String(editInputs["grade"] || "M40")}
                              onChange={e => handleDimensionChange("grade", e.target.value)}
                              className="h-7 w-full rounded-md border border-input bg-background px-2 font-mono text-xs font-bold"
                            >
                              <option value="M30">M30</option>
                              <option value="M40">M40</option>
                              <option value="M45">M45</option>
                              <option value="M50">M50</option>
                            </select>
                          </div>
                        </div>
                      ) : (
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono text-xs">
                          <div className="rounded-lg border border-border bg-background p-2">
                            <span className="block text-[9.5px] font-sans font-semibold text-muted-foreground mb-1">
                              Width / Span (mm)
                            </span>
                            <Input
                              type="number"
                              value={editInputs["width"] ?? editInputs["spacing"] ?? 600}
                              onChange={e => handleDimensionChange("width", Number(e.target.value) || 0)}
                              className="h-7 font-mono font-bold text-xs"
                            />
                          </div>
                          <div className="rounded-lg border border-border bg-background p-2">
                            <span className="block text-[9.5px] font-sans font-semibold text-muted-foreground mb-1">
                              Depth / Height (mm)
                            </span>
                            <Input
                              type="number"
                              value={editInputs["depth"] ?? editInputs["height"] ?? 600}
                              onChange={e => handleDimensionChange("depth", Number(e.target.value) || 0)}
                              className="h-7 font-mono font-bold text-xs"
                            />
                          </div>
                          <div className="rounded-lg border border-border bg-background p-2">
                            <span className="block text-[9.5px] font-sans font-semibold text-muted-foreground mb-1">
                              Thickness / Wall (mm)
                            </span>
                            <Input
                              type="number"
                              value={editInputs["thickness"] ?? editInputs["wallT"] ?? 100}
                              onChange={e => handleDimensionChange("thickness", Number(e.target.value) || 0)}
                              className="h-7 font-mono text-xs"
                            />
                          </div>
                          <div className="rounded-lg border border-border bg-background p-2">
                            <span className="block text-[9.5px] font-sans font-semibold text-muted-foreground mb-1">
                              Concrete Grade
                            </span>
                            <select
                              value={String(editInputs["grade"] || "M40")}
                              onChange={e => handleDimensionChange("grade", e.target.value)}
                              className="h-7 w-full rounded-md border border-input bg-background px-2 font-mono text-xs font-bold"
                            >
                              <option value="M30">M30</option>
                              <option value="M35">M35</option>
                              <option value="M40">M40</option>
                              <option value="M50">M50</option>
                            </select>
                          </div>
                        </div>
                      )}

                      {/* Customized Features List */}
                      {activeItem.features && activeItem.features.length > 0 && (
                        <div className="rounded-lg border border-border/60 bg-muted/10 p-2.5">
                          <div className="text-[11px] font-bold text-foreground mb-1">
                            Features & Annotations extracted from Drawing:
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {activeItem.features.map((feat, fi) => (
                              <span
                                key={fi}
                                className="rounded-md border border-primary/20 bg-primary/5 px-2 py-0.5 text-[10.5px] font-mono text-foreground"
                              >
                                • {feat}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    /* Editable Bar Bending Schedule (BBS) View */
                    <div className="space-y-2.5">
                      {/* BBS Toolbar */}
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 pb-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={handleAddBarRow}
                            className="h-7 gap-1 px-2.5 text-xs font-semibold cursor-pointer border-primary/40 text-primary hover:bg-primary/10"
                          >
                            <Plus className="size-3.5" /> Add Bar Row
                          </Button>

                          <input
                            type="file"
                            multiple
                            accept=".pdf,.csv,.xlsx,.xls,.txt"
                            ref={fileInputRef}
                            onChange={handleBbsFilesUpload}
                            className="hidden"
                          />
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => fileInputRef.current?.click()}
                            className="h-7 gap-1 px-2.5 text-xs font-semibold cursor-pointer bg-background hover:bg-muted"
                            title="Upload one or multiple PDF, Excel or CSV files to extract client BBS"
                          >
                            <Upload className="size-3.5 text-primary" /> Upload BBS File(s) (PDF / Excel / CSV)
                          </Button>

                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setShowPasteModal(true)}
                            className="h-7 gap-1 px-2.5 text-xs font-semibold cursor-pointer bg-background hover:bg-muted"
                          >
                            <FileSpreadsheet className="size-3.5 text-emerald-600" /> Paste Schedule
                          </Button>

                          {editBars.length > 0 && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => {
                                if (confirm("Clear all bars from this schedule?")) {
                                  setEditBars([]);
                                  setIsDirty(true);
                                }
                              }}
                              className="h-7 px-2 text-xs text-danger hover:bg-danger/10 cursor-pointer"
                            >
                              Clear All
                            </Button>
                          )}
                        </div>

                        <div className="flex items-center gap-2 font-mono text-xs">
                          <span className="text-muted-foreground font-sans">Total Cut Length:</span>
                          <strong className="text-foreground">{totalBarLengthM.toFixed(1)} m</strong>
                          <span className="text-muted-foreground font-sans ml-2">Total Steel:</span>
                          <strong className="text-primary font-bold">{totalSteelWeight.toFixed(1)} kg</strong>
                        </div>
                      </div>

                      {/* Editable BBS Table */}
                      <div className="overflow-x-auto rounded-lg border border-border">
                        <table className="w-full border-collapse text-left font-mono text-xs min-w-[850px]">
                          <thead>
                            <tr className="border-b border-border bg-muted/40 text-[9.5px] font-bold uppercase text-muted-foreground">
                              <th className="px-2.5 py-1.5 w-20">Mark</th>
                              <th className="px-2 py-1.5 w-16">Dia</th>
                              <th className="px-2 py-1.5 w-20">Shape</th>
                              <th className="px-2 py-1.5 w-14">Sketch</th>
                              <th className="px-2 py-1.5 w-24">Cut Length</th>
                              <th className="px-2 py-1.5 w-16 text-center">Qty / Nos</th>
                              <th className="px-2 py-1.5 w-20">Total (m)</th>
                              <th className="px-2 py-1.5 w-20 text-right">Wt (kg)</th>
                              <th className="px-2.5 py-1.5">Placement Zone & Notes</th>
                              <th className="px-2 py-1.5 w-10 text-center">Del</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border/60">
                            {editBars.length === 0 ? (
                              <tr>
                                <td colSpan={10} className="px-3 py-6 text-center text-muted-foreground text-xs font-sans">
                                  No rebar rows yet. Click <strong className="text-primary font-semibold">"Add Bar Row"</strong> or <strong className="text-primary font-semibold">"Upload BBS File(s)"</strong> to add client rebar data.
                                </td>
                              </tr>
                            ) : (
                              editBars.map((b, idx) => {
                                const dia = Number(b.dia) || 10;
                                const len = Number(b.length) || 1000;
                                const count = Number(b.count) || 1;
                                const totalM = (len * count) / 1000;
                                const wt = ((dia * dia) / 162) * (len / 1000) * count;

                                return (
                                  <tr key={idx} className="hover:bg-muted/20 transition-colors">
                                    {/* Mark */}
                                    <td className="px-1.5 py-1">
                                      <Input
                                        value={b.mark}
                                        onChange={e => handleUpdateBarField(idx, "mark", e.target.value)}
                                        className="h-6.5 text-xs font-mono font-bold text-primary p-1"
                                      />
                                    </td>

                                    {/* Diameter */}
                                    <td className="px-1.5 py-1">
                                      <select
                                        value={b.dia}
                                        onChange={e => handleUpdateBarField(idx, "dia", Number(e.target.value) || 10)}
                                        className="h-6.5 w-full rounded border border-input bg-background font-mono text-xs font-semibold px-1"
                                      >
                                        {[6, 8, 10, 12, 16, 20, 25, 28, 32, 36, 40].map(d => (
                                          <option key={d} value={d}>
                                            T{d}
                                          </option>
                                        ))}
                                      </select>
                                    </td>

                                    {/* Shape Code */}
                                    <td className="px-1.5 py-1">
                                      <select
                                        value={b.shape}
                                        onChange={e => handleUpdateBarField(idx, "shape", e.target.value)}
                                        className="h-6.5 w-full rounded border border-input bg-background font-mono text-xs text-muted-foreground px-1"
                                      >
                                        <option value="M_00">M_00 (Str)</option>
                                        <option value="M_11">M_11 (L-bar)</option>
                                        <option value="M_21">M_21 (U-bar)</option>
                                        <option value="M_51">M_51 (Link)</option>
                                        <option value="M_61">M_61 (Spiral)</option>
                                        <option value="M_99">M_99 (Custom)</option>
                                      </select>
                                    </td>

                                    {/* Sketch */}
                                    <td className="px-1 py-1">
                                      <ShapeSketch shape={b.shape} className="h-5.5 w-10" />
                                    </td>

                                    {/* Cut Length (mm) */}
                                    <td className="px-1.5 py-1">
                                      <div className="flex items-center gap-1">
                                        <Input
                                          type="number"
                                          value={b.length}
                                          onChange={e => handleUpdateBarField(idx, "length", Number(e.target.value) || 0)}
                                          className="h-6.5 font-mono text-xs p-1"
                                        />
                                        <span className="text-[10px] text-muted-foreground">mm</span>
                                      </div>
                                    </td>

                                    {/* Qty / Nos */}
                                    <td className="px-1.5 py-1">
                                      <Input
                                        type="number"
                                        value={b.count}
                                        onChange={e => handleUpdateBarField(idx, "count", Number(e.target.value) || 1)}
                                        className="h-6.5 font-mono text-xs text-center font-bold text-foreground p-1"
                                      />
                                    </td>

                                    {/* Total Length (m) */}
                                    <td className="px-2 py-1 text-muted-foreground font-mono text-xs">
                                      {totalM.toFixed(2)}m
                                    </td>

                                    {/* Weight (kg) */}
                                    <td className="px-2 py-1 text-right font-bold text-foreground font-mono text-xs">
                                      {wt.toFixed(2)}
                                    </td>

                                    {/* Placement Zone / Structural Notes */}
                                    <td className="px-1.5 py-1">
                                      <Input
                                        value={b.notes || ""}
                                        placeholder="e.g. Main bottom rebar"
                                        onChange={e => handleUpdateBarField(idx, "notes", e.target.value)}
                                        className="h-6.5 text-[11px] font-sans p-1"
                                      />
                                    </td>

                                    {/* Delete Row */}
                                    <td className="px-1 py-1 text-center">
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteBarRow(idx)}
                                        className="p-1 rounded text-muted-foreground hover:bg-danger/10 hover:text-danger cursor-pointer"
                                        title="Delete bar row"
                                      >
                                        <Trash2 className="size-3.5" />
                                      </button>
                                    </td>
                                  </tr>
                                );
                              })
                            )}
                          </tbody>
                          {editBars.length > 0 && (
                            <tfoot>
                              <tr className="border-t-2 border-primary bg-primary/5 font-mono text-xs">
                                <td colSpan={5} className="px-3 py-1.5 font-semibold font-sans uppercase">
                                  Total Scheduled Reinforcement
                                </td>
                                <td className="px-2 py-1.5 text-center font-bold text-foreground">
                                  {totalBarCount}
                                </td>
                                <td className="px-2 py-1.5 font-bold text-foreground">
                                  {totalBarLengthM.toFixed(1)}m
                                </td>
                                <td className="px-2 py-1.5 text-right font-bold text-primary">
                                  {totalSteelWeight.toFixed(1)} kg
                                </td>
                                <td colSpan={2} />
                              </tr>
                            </tfoot>
                          )}
                        </table>
                      </div>

                      {/* Diameter Breakdown Strip */}
                      {diaSummary.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                          <span className="text-[10px] font-bold uppercase text-muted-foreground font-mono">
                            Rebar by Diameter:
                          </span>
                          {diaSummary.map(d => (
                            <span
                              key={d.dia}
                              className="rounded border border-border bg-muted/40 px-2 py-0.5 font-mono text-[10.5px] text-foreground font-semibold"
                            >
                              T{d.dia}: <strong className="text-primary">{d.weight.toFixed(1)} kg</strong> ({d.count} nos · {d.length.toFixed(1)}m)
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center p-12 text-center text-muted-foreground">
              <Box className="size-12 stroke-1 text-muted-foreground/50 mb-3" />
              <h4 className="text-sm font-bold text-foreground">Select a Customized Product</h4>
              <p className="text-xs text-muted-foreground mt-1 max-w-sm">
                Click any customized element on the left panel to inspect its live 3D model, edit its dimensions, and update its Bar Bending Schedule.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Paste BBS Table Modal */}
      {showPasteModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-xl rounded-xl border border-border bg-card p-4 shadow-xl space-y-3">
            <div className="flex items-center justify-between border-b border-border pb-2">
              <h3 className="text-sm font-bold text-foreground flex items-center gap-1.5">
                <FileSpreadsheet className="size-4 text-emerald-600" /> Paste BBS Schedule from Excel / Sheet
              </h3>
              <button
                type="button"
                onClick={() => setShowPasteModal(false)}
                className="text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <X className="size-4" />
              </button>
            </div>
            <p className="text-xs text-muted-foreground">
              Copy rows from client Excel or PDF schedule (Ctrl+C) and paste below. Format: <code className="font-mono text-foreground font-bold">Mark, Dia, Shape, Cut Length, Qty, Notes</code>
            </p>
            <textarea
              rows={6}
              value={pasteText}
              onChange={e => setPasteText(e.target.value)}
              placeholder={`B1\t12\tM_00\t2400\t4\tBottom main\nB2\t10\tM_51\t1150\t12\tTransverse ties\nB3\t16\tM_11\t3200\t2\tCorner starters`}
              className="w-full rounded-md border border-input bg-background p-2 font-mono text-xs focus:border-primary focus:outline-none"
            />
            <div className="flex items-center justify-end gap-2 pt-1 border-t border-border">
              <Button size="sm" variant="outline" onClick={() => setShowPasteModal(false)} className="h-7 text-xs">
                Cancel
              </Button>
              <Button size="sm" onClick={handleApplyPastedBbs} className="h-7 text-xs bg-primary text-primary-foreground font-semibold">
                Append Rows to BBS
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Footer */}
      <div className="flex items-center justify-between border-t border-border bg-muted/20 px-4 py-1.5 text-xs text-muted-foreground shrink-0">
        <span className="text-[10.5px]">
          All customized designs and client BBS schedules are permanently saved in your project library.
        </span>
        {!isInline && (
          <Button variant="outline" size="sm" onClick={onClose} className="h-6.5 text-xs px-2.5 cursor-pointer">
            Close
          </Button>
        )}
      </div>
    </div>
  );

  if (isInline) {
    return mainContent;
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-2 sm:p-4 backdrop-blur-xs">
      {mainContent}
    </div>
  );
}
