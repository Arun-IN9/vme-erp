import React, { useMemo, useState } from "react";
import {
  Layers,
  Plus,
  Trash2,
  Copy,
  ArrowLeft,
  ArrowRight,
  Sparkles,
  Ruler,
  Table2,
  Box,
  CheckCircle2,
  RotateCcw,
  Sliders,
  BookmarkPlus,
  FolderOpen,
  X,
  Eye,
  Info,
  ChevronRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { Inputs } from "@/lib/engine";
import {
  getDefaultDrainPieces,
  type DrainPiece,
} from "@/lib/products/drain";
import {
  getCustomizedItems,
  saveCustomizedItem,
  type CustomizedItem,
} from "@/lib/customized-db";

type Props = {
  inputs: Inputs;
  onChange: (inputs: Inputs) => void;
  productKey?: string;
  className?: string;
  disabled?: boolean;
};

export function PieceBuilder({
  inputs,
  onChange,
  productKey = "drain",
  className,
  disabled = false,
}: Props) {
  // Parse pieces from inputs or initialize default pieces
  const pieces = useMemo<DrainPiece[]>(() => {
    if (inputs["piecesConfig"]) {
      try {
        const parsed =
          typeof inputs["piecesConfig"] === "string"
            ? JSON.parse(inputs["piecesConfig"])
            : inputs["piecesConfig"];
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      } catch {
        // fallback
      }
    }
    return getDefaultDrainPieces(inputs);
  }, [inputs]);

  const [selectedIdx, setSelectedIdx] = useState<number>(0);
  const [libraryModalOpen, setLibraryModalOpen] = useState(false);
  const [libraryAction, setLibraryAction] = useState<"add" | "replace">("add");
  const [saveSuccessMsg, setSaveSuccessMsg] = useState<string | null>(null);

  // Available customized items from DB
  const libraryItems = useMemo(() => {
    return getCustomizedItems(productKey);
  }, [productKey, libraryModalOpen]);

  const activePiece = pieces[selectedIdx] ?? pieces[0];

  // Update pieces in inputs
  const updatePieces = (newPieces: DrainPiece[]) => {
    // Also update run length to match sum of pieces
    const totalRun = newPieces.reduce((sum, p) => sum + (p.length || 1500), 0);
    onChange({
      ...inputs,
      run: totalRun,
      piecesConfig: JSON.stringify(newPieces),
    });
  };

  // Update active piece properties
  const updateActivePiece = (updates: Partial<DrainPiece>) => {
    if (selectedIdx < 0 || selectedIdx >= pieces.length) return;
    const next = [...pieces];
    const current = next[selectedIdx]!;
    next[selectedIdx] = {
      ...current,
      ...updates,
      type:
        updates.pipeHole && updates.pipeHole !== "None"
          ? "custom"
          : updates.siteCut && updates.siteCut !== "None"
          ? "custom"
          : updates.customBBS
          ? "custom"
          : updates.type ?? current.type,
    };
    updatePieces(next);
  };

  // Add standard piece
  const handleAddStandardPiece = () => {
    const Lu = Number(inputs["unitLength"]) || 1500;
    const W = Number(inputs["width"]) || 600;
    const D = Number(inputs["depth"]) || 600;
    const nextIdx = pieces.length + 1;
    const newPiece: DrainPiece = {
      id: `dp-${Date.now()}-${Math.random().toString(36).substring(2, 5)}`,
      mark: `UD-${String(nextIdx).padStart(2, "0")}`,
      type: "standard",
      length: Lu,
      width: W,
      depth: D,
      pipeHole: "None",
      holeFace: "Left wall",
      holeX: Lu / 2,
      holeZ: D / 2,
      siteCut: "None",
    };
    const next = [...pieces, newPiece];
    updatePieces(next);
    setSelectedIdx(next.length - 1);
  };

  // Add or Replace with piece from library
  const handleSelectLibraryItem = (item: CustomizedItem) => {
    const Lu = Number(item.inputs["unitLength"]) || Number(inputs["unitLength"]) || 1500;
    const W = Number(item.inputs["width"]) || Number(inputs["width"]) || 600;
    const D = Number(item.inputs["depth"]) || Number(inputs["depth"]) || 600;
    const nextIdx = libraryAction === "add" ? pieces.length + 1 : selectedIdx + 1;

    const newPiece: DrainPiece = {
      id: `dp-${Date.now()}-${Math.random().toString(36).substring(2, 5)}`,
      mark: `UD-${String(nextIdx).padStart(2, "0")} (${item.name.replace(/^U-Drain\s*/i, "")})`,
      type: "custom",
      customItemId: item.id,
      length: Lu,
      width: W,
      depth: D,
      pipeHole: String(item.inputs["pipeHole"] ?? "None"),
      holeFace: String(item.inputs["holeFace"] ?? "Left wall"),
      holeX: Number(item.inputs["holeX"]) || Lu / 2,
      holeZ: Number(item.inputs["holeZ"]) || D / 2,
      siteCut: String(item.inputs["siteCut"] ?? "None"),
      customBBS: item.customBBS ?? (item.inputs["customBBS"] ? String(item.inputs["customBBS"]) : undefined),
      customNotes: item.features.join(", "),
    };

    if (libraryAction === "add") {
      const next = [...pieces, newPiece];
      updatePieces(next);
      setSelectedIdx(next.length - 1);
    } else {
      const next = [...pieces];
      next[selectedIdx] = newPiece;
      updatePieces(next);
    }
    setLibraryModalOpen(false);
  };

  // Duplicate piece
  const handleDuplicatePiece = () => {
    if (!activePiece) return;
    const clone: DrainPiece = {
      ...activePiece,
      id: `dp-${Date.now()}-${Math.random().toString(36).substring(2, 5)}`,
      mark: `${activePiece.mark} (Copy)`,
    };
    const next = [...pieces];
    next.splice(selectedIdx + 1, 0, clone);
    updatePieces(next);
    setSelectedIdx(selectedIdx + 1);
  };

  // Move piece left / right
  const handleMovePiece = (delta: number) => {
    const targetIdx = selectedIdx + delta;
    if (targetIdx < 0 || targetIdx >= pieces.length) return;
    const next = [...pieces];
    const temp = next[selectedIdx]!;
    next[selectedIdx] = next[targetIdx]!;
    next[targetIdx] = temp;
    updatePieces(next);
    setSelectedIdx(targetIdx);
  };

  // Delete piece
  const handleDeletePiece = (idx: number) => {
    if (pieces.length <= 1) return;
    const next = pieces.filter((_, i) => i !== idx);
    updatePieces(next);
    setSelectedIdx(Math.max(0, Math.min(selectedIdx, next.length - 1)));
  };

  // Save active piece to Library
  const handleSavePieceToLibrary = () => {
    if (!activePiece) return;
    const Lu = activePiece.length || 1500;
    const W = activePiece.width || Number(inputs["width"]) || 600;
    const D = activePiece.depth || Number(inputs["depth"]) || 600;
    const t = activePiece.wallT || Number(inputs["wallT"]) || 75;
    const tb = activePiece.baseT || Number(inputs["baseT"]) || 100;
    const outer = W + 2 * t;

    const hasHole = activePiece.pipeHole && activePiece.pipeHole !== "None";
    const vol = ((outer * tb + 2 * t * D) * Lu) / 1e9;
    const wtTonnes = vol * 2.5;

    const features: string[] = [];
    if (hasHole) {
      features.push(
        `${activePiece.pipeHole} Sleeve (${activePiece.holeFace}) at X=${activePiece.holeX}mm`
      );
    }
    if (activePiece.siteCut && activePiece.siteCut !== "None") {
      features.push(`Site Cut: ${activePiece.siteCut}`);
    }
    if (features.length === 0) {
      features.push("Standard Precast Modular Unit");
    }

    saveCustomizedItem({
      productKey,
      name: activePiece.mark,
      drawingNo: `DWG-${productKey.toUpperCase()}-${Date.now().toString().slice(-4)}`,
      fileName: `custom-piece-${activePiece.mark.toLowerCase().replace(/[^a-z0-9]/g, "-")}.dxf`,
      fileType: "manual",
      inputs: {
        ...inputs,
        unitLength: Lu,
        width: W,
        depth: D,
        pipeHole: activePiece.pipeHole ?? "None",
        holeFace: activePiece.holeFace ?? "Left wall",
        holeX: activePiece.holeX ?? Lu / 2,
        holeZ: activePiece.holeZ ?? D / 2,
        siteCut: activePiece.siteCut ?? "None",
        ...(activePiece.customBBS ? { customBBS: activePiece.customBBS } : {}),
      },
      customBBS: activePiece.customBBS,
      metrics: {
        concrete: Number(vol.toFixed(3)),
        steel: Math.round(vol * 85),
        weight: Number(wtTonnes.toFixed(2)),
        dimensions: `${W} × ${D} × ${Lu} mm`,
      },
      features,
    });

    setSaveSuccessMsg(`Saved "${activePiece.mark}" to Customized Library!`);
    setTimeout(() => setSaveSuccessMsg(null), 3500);
  };

  // Reset to default continuous standard run
  const handleResetRun = () => {
    const defaultList = getDefaultDrainPieces(inputs);
    updatePieces(defaultList);
    setSelectedIdx(0);
  };

  // Total metrics
  const totalLengthMm = pieces.reduce((sum, p) => sum + (p.length || 1500), 0);
  const customCount = pieces.filter(
    p =>
      p.type === "custom" ||
      (p.pipeHole && p.pipeHole !== "None") ||
      (p.siteCut && p.siteCut !== "None") ||
      p.customBBS
  ).length;

  return (
    <div className={cn("flex flex-col gap-4", className)}>
      {/* Top Summary & Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-3.5 shadow-xs">
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-lg bg-primary/10 text-primary">
            <Layers className="size-5" />
          </span>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-foreground">
                3D Piece-by-Piece Model Assembly
              </h3>
              <span className="rounded-full bg-primary/10 px-2 py-0.5 font-mono text-[10px] font-bold text-primary">
                {pieces.length} Pieces ({(totalLengthMm / 1000).toFixed(1)} m)
              </span>
              {customCount > 0 && (
                <span className="rounded-full bg-amber-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-600 dark:text-amber-400">
                  {customCount} Customized
                </span>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              Build runs unit-by-unit with customized core sleeves, miter cuts, or imported drawing pieces.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={disabled}
            onClick={handleAddStandardPiece}
            className="gap-1.5 font-semibold text-xs cursor-pointer"
          >
            <Plus className="size-3.5" /> Add Standard Piece
          </Button>
          <Button
            size="sm"
            disabled={disabled}
            onClick={() => {
              setLibraryAction("add");
              setLibraryModalOpen(true);
            }}
            className="gap-1.5 bg-primary text-xs font-semibold text-primary-foreground hover:bg-primary/90 shadow-sm cursor-pointer"
          >
            <Sparkles className="size-3.5" /> + Insert Customized from Library
          </Button>
          <Button
            size="sm"
            variant="ghost"
            disabled={disabled}
            onClick={handleResetRun}
            title="Reset to standard layout"
            className="gap-1 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
          >
            <RotateCcw className="size-3.5" /> Reset
          </Button>
        </div>
      </div>

      {saveSuccessMsg && (
        <div className="flex items-center gap-2 rounded-lg border border-success/40 bg-success/10 px-3.5 py-2 text-xs font-semibold text-success">
          <CheckCircle2 className="size-4" /> {saveSuccessMsg}
        </div>
      )}

      {/* Interactive Piece Sequence Strip */}
      <div className="rounded-xl border border-border bg-card p-3.5 shadow-xs">
        <div className="mb-2.5 flex items-center justify-between">
          <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            Piece Placement Sequence (X-Axis Alignment)
          </span>
          <span className="font-mono text-[11px] text-muted-foreground">
            Piece {selectedIdx + 1} of {pieces.length} Selected
          </span>
        </div>

        <div className="flex gap-2.5 overflow-x-auto pb-2 pt-1">
          {pieces.map((p, idx) => {
            const isSelected = idx === selectedIdx;
            const isCustom =
              p.type === "custom" ||
              (p.pipeHole && p.pipeHole !== "None") ||
              (p.siteCut && p.siteCut !== "None") ||
              p.customBBS;

            return (
              <button
                key={p.id || idx}
                type="button"
                onClick={() => setSelectedIdx(idx)}
                className={cn(
                  "group relative flex min-w-[170px] max-w-[200px] shrink-0 flex-col rounded-xl border p-3 text-left transition-all duration-150 cursor-pointer",
                  isSelected
                    ? "border-primary bg-primary/5 ring-2 ring-primary/30 shadow-sm"
                    : "border-border bg-muted/20 hover:border-primary/50 hover:bg-muted/40"
                )}
              >
                <div className="flex items-center justify-between">
                  <span
                    className={cn(
                      "font-mono text-[10px] font-bold uppercase",
                      isSelected ? "text-primary" : "text-muted-foreground"
                    )}
                  >
                    Piece #{idx + 1}
                  </span>
                  <span
                    className={cn(
                      "rounded px-1.5 py-0.5 font-mono text-[9px] font-bold",
                      isCustom
                        ? "bg-amber-500/20 text-amber-700 dark:text-amber-300"
                        : "bg-muted text-muted-foreground"
                    )}
                  >
                    {isCustom ? "CUSTOM" : "STD"}
                  </span>
                </div>

                <div className="mt-1 truncate text-xs font-bold text-foreground">
                  {p.mark || `Unit ${idx + 1}`}
                </div>

                <div className="mt-2 flex items-center justify-between text-[11px] font-mono text-muted-foreground">
                  <span>L: {p.length || 1500}mm</span>
                  {p.pipeHole && p.pipeHole !== "None" && (
                    <span className="text-primary font-bold">{p.pipeHole}</span>
                  )}
                  {p.siteCut && p.siteCut !== "None" && (
                    <span className="text-amber-600 font-bold">Cut</span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Selected Piece Inspector & Customizer Grid */}
      {activePiece && (
        <div className="grid gap-4 xl:grid-cols-[1fr_340px]">
          {/* Main Piece Settings */}
          <div className="rounded-xl border border-border bg-card p-4 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
              <div className="flex items-center gap-2">
                <Sliders className="size-4 text-primary" />
                <h4 className="text-xs font-bold uppercase tracking-wider text-foreground">
                  Configure Piece #{selectedIdx + 1} — {activePiece.mark}
                </h4>
              </div>

              {/* Quick Actions for Selected Piece */}
              <div className="flex items-center gap-1.5">
                <Button
                  size="icon"
                  variant="outline"
                  className="size-7 cursor-pointer"
                  disabled={selectedIdx === 0 || disabled}
                  onClick={() => handleMovePiece(-1)}
                  title="Move Piece Left"
                >
                  <ArrowLeft className="size-3.5" />
                </Button>
                <Button
                  size="icon"
                  variant="outline"
                  className="size-7 cursor-pointer"
                  disabled={selectedIdx === pieces.length - 1 || disabled}
                  onClick={() => handleMovePiece(1)}
                  title="Move Piece Right"
                >
                  <ArrowRight className="size-3.5" />
                </Button>
                <Button
                  size="icon"
                  variant="outline"
                  className="size-7 cursor-pointer"
                  disabled={disabled}
                  onClick={handleDuplicatePiece}
                  title="Duplicate Piece"
                >
                  <Copy className="size-3.5" />
                </Button>
                <Button
                  size="icon"
                  variant="outline"
                  className="size-7 text-danger hover:bg-danger/10 hover:text-danger cursor-pointer"
                  disabled={pieces.length <= 1 || disabled}
                  onClick={() => handleDeletePiece(selectedIdx)}
                  title="Delete Piece"
                >
                  <Trash2 className="size-3.5" />
                </Button>
              </div>
            </div>

            {/* Form Controls */}
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              {/* Piece Mark Label */}
              <div>
                <label className="block text-xs font-semibold text-foreground mb-1.5">
                  Piece Mark / Tag
                </label>
                <input
                  type="text"
                  disabled={disabled}
                  value={activePiece.mark || ""}
                  onChange={e => updateActivePiece({ mark: e.target.value })}
                  className="h-9 w-full rounded-md border border-input bg-background px-3 font-mono text-xs focus:ring-1 focus:ring-primary"
                  placeholder="e.g. UD-01, UD-02-CUST"
                />
              </div>

              {/* Piece Casting Length */}
              <div>
                <label className="block text-xs font-semibold text-foreground mb-1.5">
                  Piece Casting Length (mm)
                </label>
                <input
                  type="number"
                  min={400}
                  max={3000}
                  step={25}
                  disabled={disabled}
                  value={activePiece.length || 1500}
                  onChange={e =>
                    updateActivePiece({
                      length: Math.max(300, Number(e.target.value) || 1500),
                    })
                  }
                  className="h-9 w-full rounded-md border border-input bg-background px-3 font-mono text-xs focus:ring-1 focus:ring-primary"
                />
              </div>

              {/* Pipe Core Hole */}
              <div>
                <label className="block text-xs font-semibold text-foreground mb-1.5">
                  Pipe Core Hole Penetration
                </label>
                <select
                  disabled={disabled}
                  value={activePiece.pipeHole || "None"}
                  onChange={e => updateActivePiece({ pipeHole: e.target.value })}
                  className="h-9 w-full rounded-md border border-input bg-background px-2.5 font-mono text-xs focus:ring-1 focus:ring-primary cursor-pointer"
                >
                  <option value="None">None (Solid Wall)</option>
                  <option value="Ø110 mm">Ø110 mm Core Hole</option>
                  <option value="Ø160 mm">Ø160 mm Core Hole</option>
                  <option value="Ø200 mm">Ø200 mm Core Hole</option>
                  <option value="Ø250 mm">Ø250 mm Core Hole</option>
                  <option value="Ø315 mm">Ø315 mm Core Hole</option>
                </select>
              </div>

              {/* Hole Wall Face */}
              <div>
                <label className="block text-xs font-semibold text-foreground mb-1.5">
                  Hole Wall Location
                </label>
                <select
                  disabled={disabled || !activePiece.pipeHole || activePiece.pipeHole === "None"}
                  value={activePiece.holeFace || "Left wall"}
                  onChange={e => updateActivePiece({ holeFace: e.target.value })}
                  className="h-9 w-full rounded-md border border-input bg-background px-2.5 font-mono text-xs focus:ring-1 focus:ring-primary disabled:opacity-50 cursor-pointer"
                >
                  <option value="Left wall">Left Wall</option>
                  <option value="Right wall">Right Wall</option>
                  <option value="Both walls">Both Walls (Opposing)</option>
                  <option value="Base invert">Base Invert (Bottom)</option>
                </select>
              </div>

              {/* Hole Coordinates X & Z if hole is active */}
              {activePiece.pipeHole && activePiece.pipeHole !== "None" && (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-foreground mb-1.5">
                      Hole Position X from Start (mm)
                    </label>
                    <input
                      type="number"
                      min={100}
                      max={activePiece.length - 100}
                      step={25}
                      disabled={disabled}
                      value={activePiece.holeX ?? (activePiece.length || 1500) / 2}
                      onChange={e => updateActivePiece({ holeX: Number(e.target.value) })}
                      className="h-9 w-full rounded-md border border-input bg-background px-3 font-mono text-xs focus:ring-1 focus:ring-primary"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-foreground mb-1.5">
                      Hole Height Z from Invert (mm)
                    </label>
                    <input
                      type="number"
                      min={100}
                      max={1200}
                      step={25}
                      disabled={disabled}
                      value={activePiece.holeZ ?? 250}
                      onChange={e => updateActivePiece({ holeZ: Number(e.target.value) })}
                      className="h-9 w-full rounded-md border border-input bg-background px-3 font-mono text-xs focus:ring-1 focus:ring-primary"
                    />
                  </div>
                </>
              )}

              {/* Site Cut Modification */}
              <div>
                <label className="block text-xs font-semibold text-foreground mb-1.5">
                  Site Cut / Edge Modification
                </label>
                <select
                  disabled={disabled}
                  value={activePiece.siteCut || "None"}
                  onChange={e => updateActivePiece({ siteCut: e.target.value })}
                  className="h-9 w-full rounded-md border border-input bg-background px-2.5 font-mono text-xs focus:ring-1 focus:ring-primary cursor-pointer"
                >
                  <option value="None">None (Square Cut)</option>
                  <option value="45° Miter (End)">45° Miter (End Angle Turn)</option>
                  <option value="Step-down (150mm)">150mm Invert Step-Down</option>
                </select>
              </div>

              {/* Cover Slab */}
              <div>
                <label className="block text-xs font-semibold text-foreground mb-1.5">
                  Cover Slab on this Unit
                </label>
                <select
                  disabled={disabled}
                  value={activePiece.hasCover === false ? "No" : "Yes"}
                  onChange={e => updateActivePiece({ hasCover: e.target.value === "Yes" })}
                  className="h-9 w-full rounded-md border border-input bg-background px-2.5 font-mono text-xs focus:ring-1 focus:ring-primary cursor-pointer"
                >
                  <option value="Yes">Yes (With Cover Slab)</option>
                  <option value="No">No (Open Top)</option>
                </select>
              </div>
            </div>
          </div>

          {/* Library Actions & Piece Details Card */}
          <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 shadow-xs">
            <div className="flex items-center gap-2 border-b border-border pb-2.5">
              <FolderOpen className="size-4 text-primary" />
              <h4 className="text-xs font-bold uppercase tracking-wider text-foreground">
                Library Integration
              </h4>
            </div>

            <p className="text-xs text-muted-foreground">
              Swap this piece with an imported drawing from your Customized Library or save this customized configuration.
            </p>

            <div className="mt-2 space-y-2">
              <Button
                variant="outline"
                size="sm"
                disabled={disabled}
                onClick={() => {
                  setLibraryAction("replace");
                  setLibraryModalOpen(true);
                }}
                className="w-full justify-start gap-2 text-xs font-semibold text-primary hover:bg-primary/5 border-primary/40 cursor-pointer"
              >
                <Sparkles className="size-3.5" /> Swap with Library Product
              </Button>

              <Button
                variant="outline"
                size="sm"
                disabled={disabled}
                onClick={handleSavePieceToLibrary}
                className="w-full justify-start gap-2 text-xs font-semibold text-foreground hover:bg-accent cursor-pointer"
              >
                <BookmarkPlus className="size-3.5" /> Save Piece to Customized Library
              </Button>
            </div>

            {/* Piece Quick Specs */}
            <div className="mt-auto rounded-lg border border-border/80 bg-muted/20 p-3 text-xs font-mono">
              <div className="font-bold text-foreground mb-1">
                {activePiece.mark} Specifications
              </div>
              <div className="text-[11px] text-muted-foreground space-y-0.5">
                <div>Dimensions: {activePiece.width || 600} × {activePiece.depth || 600} × {activePiece.length || 1500} mm</div>
                <div>Status: {activePiece.type === "custom" ? "Customized Piece" : "Standard Unit"}</div>
                {activePiece.pipeHole && activePiece.pipeHole !== "None" && (
                  <div>Sleeve: {activePiece.pipeHole} ({activePiece.holeFace})</div>
                )}
                {activePiece.siteCut && activePiece.siteCut !== "None" && (
                  <div>Cut: {activePiece.siteCut}</div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Select Customized Product from Library */}
      {libraryModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/30 p-4 backdrop-blur-xs">
          <div className="flex max-h-[85vh] w-full max-w-2xl flex-col rounded-2xl border border-border bg-card shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-border bg-muted/40 px-5 py-3.5">
              <div className="flex items-center gap-2.5">
                <span className="grid size-8 place-items-center rounded-lg bg-primary/10 text-primary">
                  <Sparkles className="size-4" />
                </span>
                <div>
                  <h3 className="text-sm font-bold text-foreground">
                    {libraryAction === "add"
                      ? "Insert Customized Product into 3D Run"
                      : `Swap Piece #${selectedIdx + 1} with Library Product`}
                  </h3>
                  <p className="text-[11px] text-muted-foreground">
                    Select a customized precast piece saved from imported PDF / CAD drawings.
                  </p>
                </div>
              </div>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setLibraryModalOpen(false)}
                className="size-7 cursor-pointer"
              >
                <X className="size-4" />
              </Button>
            </div>

            {/* List of library items */}
            <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
              {libraryItems.length === 0 ? (
                <div className="p-8 text-center text-xs text-muted-foreground">
                  No customized items found. Import a CAD/PDF drawing first to add customized items to your library.
                </div>
              ) : (
                libraryItems.map(item => (
                  <div
                    key={item.id}
                    className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 rounded-xl border border-border bg-background p-3.5 hover:border-primary/50 transition-colors"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-xs text-foreground">{item.name}</span>
                        <span className="rounded bg-primary/10 px-2 py-0.5 font-mono text-[9px] font-bold text-primary">
                          {item.drawingNo}
                        </span>
                      </div>
                      <div className="font-mono text-[11px] text-muted-foreground">
                        {item.metrics.dimensions} · Concrete: {item.metrics.concrete} m³ · Steel: {item.metrics.steel} kg
                      </div>
                      <div className="flex flex-wrap gap-1 mt-1">
                        {item.features.map((f, fi) => (
                          <span
                            key={fi}
                            className="rounded bg-muted px-1.5 py-0.5 text-[9px] text-muted-foreground"
                          >
                            {f}
                          </span>
                        ))}
                      </div>
                    </div>

                    <Button
                      size="sm"
                      onClick={() => handleSelectLibraryItem(item)}
                      className="shrink-0 gap-1 bg-primary text-xs font-semibold text-primary-foreground hover:bg-primary/90 cursor-pointer"
                    >
                      {libraryAction === "add" ? "Insert Piece" : "Replace Selected"}
                    </Button>
                  </div>
                ))
              )}
            </div>

            <div className="border-t border-border bg-muted/20 px-5 py-3 flex justify-end">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setLibraryModalOpen(false)}
                className="text-xs cursor-pointer"
              >
                Cancel
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
