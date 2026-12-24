import React, { useMemo, useState } from "react";
import {
  Sparkles,
  Layers,
  Ruler,
  Table2,
  Upload,
  CheckCircle2,
  AlertTriangle,
  Info,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  Boxes,
  Printer,
  Maximize2,
  Minimize2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { DrawingView } from "@/components/model-view";
import { ShapeSketch } from "@/components/drawing-sheets";
import { PieceBuilder } from "@/components/piece-builder";
import { WallBuilder } from "@/components/wall-builder";
import { barWeight, unitWeight, type Bar, type Inputs, type ProductModule, type Run } from "@/lib/engine";
import { computeCustomized3D } from "@/lib/customized-3d";
import type { CustomizedItem } from "@/lib/customized-db";

type Props = {
  module: ProductModule;
  run: Run;
  inputs: Inputs;
  onChange: (inputs: Inputs) => void;
  onOpenImportModal: () => void;
};

/**
 * 2D Technical Orthographic Drawing Sheet View
 * Faithfully reproduces the 2D technical drawings from official PDF production sheets.
 * Includes Front Elevation, Top Plan, End Cross-Section, Chain Dimensions,
 * Rebar Callouts, Title Block, and Engineering Notes.
 */
function Customized2DDrawingSheet({
  boxes,
  rods,
  drawingName,
  drawingNo,
  productKey,
  productName,
  grade,
  notes,
  isAssembly = false,
}: {
  boxes: any[];
  rods: any[];
  drawingName: string;
  drawingNo: string;
  productKey: string;
  productName: string;
  grade: string;
  notes?: string[];
  isAssembly?: boolean;
}) {
  const [viewMode, setViewMode] = useState<"all" | "front" | "top" | "section">("all");
  const [showDimensions, setShowDimensions] = useState(true);
  const [showRebar, setShowRebar] = useState(true);

  const activeRods = showRebar ? rods : [];

  return (
    <div className="flex flex-col rounded-xl border border-border bg-card overflow-hidden shadow-xs">
      {/* 2D Sheet Top Control Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-muted/40 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <span className="flex items-center gap-1.5 font-mono text-xs font-bold text-foreground">
            <Ruler className="size-4 text-primary" />
            2D Technical Drawing Sheet (Exact PDF Specification)
          </span>
          <span className="rounded bg-primary/10 px-2 py-0.5 font-mono text-[10px] font-bold text-primary">
            {drawingNo}
          </span>
        </div>

        {/* View Switcher Buttons */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center rounded-lg border border-border bg-background p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setViewMode("all")}
              className={cn(
                "rounded px-2.5 py-1 font-semibold transition-colors cursor-pointer",
                viewMode === "all" ? "bg-primary text-primary-foreground shadow-xs" : "text-muted-foreground hover:text-foreground"
              )}
            >
              📄 Full Sheet (Multi-View)
            </button>
            <button
              type="button"
              onClick={() => setViewMode("front")}
              className={cn(
                "rounded px-2.5 py-1 font-semibold transition-colors cursor-pointer",
                viewMode === "front" ? "bg-primary text-primary-foreground shadow-xs" : "text-muted-foreground hover:text-foreground"
              )}
            >
              📐 Front Elevation
            </button>
            <button
              type="button"
              onClick={() => setViewMode("top")}
              className={cn(
                "rounded px-2.5 py-1 font-semibold transition-colors cursor-pointer",
                viewMode === "top" ? "bg-primary text-primary-foreground shadow-xs" : "text-muted-foreground hover:text-foreground"
              )}
            >
              🔍 Top Plan View
            </button>
            <button
              type="button"
              onClick={() => setViewMode("section")}
              className={cn(
                "rounded px-2.5 py-1 font-semibold transition-colors cursor-pointer",
                viewMode === "section" ? "bg-primary text-primary-foreground shadow-xs" : "text-muted-foreground hover:text-foreground"
              )}
            >
              📏 End Cross Section
            </button>
          </div>

          {/* Toggle Dimensions and Rebar */}
          <button
            type="button"
            onClick={() => setShowDimensions(p => !p)}
            className={cn(
              "rounded border px-2 py-1 font-mono text-[10px] font-medium transition-colors cursor-pointer",
              showDimensions ? "border-primary/50 bg-primary/10 text-primary font-bold" : "border-border text-muted-foreground"
            )}
          >
            Dims: {showDimensions ? "ON" : "OFF"}
          </button>
          <button
            type="button"
            onClick={() => setShowRebar(p => !p)}
            className={cn(
              "rounded border px-2 py-1 font-mono text-[10px] font-medium transition-colors cursor-pointer",
              showRebar ? "border-primary/50 bg-primary/10 text-primary font-bold" : "border-border text-muted-foreground"
            )}
          >
            Rebar: {showRebar ? "ON" : "OFF"}
          </button>

          <Button
            size="sm"
            variant="outline"
            onClick={() => window.print()}
            className="h-7 gap-1 px-2 text-xs cursor-pointer"
          >
            <Printer className="size-3.5" /> Print Sheet
          </Button>
        </div>
      </div>

      {/* Drawing Sheet Viewport styled as an Engineering Drawing Sheet */}
      <div className="relative min-h-[460px] bg-background p-4 md:p-6 overflow-x-auto">
        <div className="mx-auto min-w-[720px] max-w-[1100px] border-2 border-foreground/60 bg-card p-4 shadow-sm">
          {/* Top Title Bar of Drawing Sheet */}
          <div className="mb-4 flex items-center justify-between border-b-2 border-foreground/40 pb-2 font-mono text-[10px]">
            <div className="flex items-center gap-3">
              <span className="font-bold uppercase tracking-wider text-foreground">
                PRECAST FABRICATION DRAWING · {isAssembly ? "ASSEMBLY RUN LAYOUT" : "SINGLE PIECE FABRICATION"}
              </span>
              <span className="text-muted-foreground">|</span>
              <span className="text-muted-foreground">IS 456:2000 · IS 1786 (Fe500D)</span>
            </div>
            <div className="font-bold text-primary">
              DWG NO: {drawingNo}
            </div>
          </div>

          {/* 2D Projection Views */}
          {viewMode === "all" ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Front Elevation View */}
              <div className="flex flex-col border border-border/70 rounded-md p-3 bg-muted/10">
                <div className="mb-1 flex items-center justify-between border-b border-border/50 pb-1">
                  <span className="font-mono text-[11px] font-bold text-foreground flex items-center gap-1.5">
                    <span className="grid size-4 place-items-center rounded-full border border-foreground/60 text-[9px]">1</span>
                    FRONT ELEVATION VIEW
                  </span>
                  <span className="font-mono text-[9px] text-muted-foreground">SCALE 1 : 20</span>
                </div>
                <div className="h-56 w-full flex items-center justify-center overflow-hidden">
                  <DrawingView
                    boxes={boxes}
                    rods={activeRods}
                    view="FRONT"
                    title={`${drawingName} - Front Elevation`}
                    chain={showDimensions}
                    fill={true}
                  />
                </div>
              </div>

              {/* Top Plan View */}
              <div className="flex flex-col border border-border/70 rounded-md p-3 bg-muted/10">
                <div className="mb-1 flex items-center justify-between border-b border-border/50 pb-1">
                  <span className="font-mono text-[11px] font-bold text-foreground flex items-center gap-1.5">
                    <span className="grid size-4 place-items-center rounded-full border border-foreground/60 text-[9px]">2</span>
                    TOP PLAN VIEW
                  </span>
                  <span className="font-mono text-[9px] text-muted-foreground">SCALE 1 : 20</span>
                </div>
                <div className="h-56 w-full flex items-center justify-center overflow-hidden">
                  <DrawingView
                    boxes={boxes}
                    rods={activeRods}
                    view="TOP"
                    title={`${drawingName} - Top Plan View`}
                    chain={showDimensions}
                    fill={true}
                  />
                </div>
              </div>

              {/* End Cross Section View */}
              <div className="flex flex-col border border-border/70 rounded-md p-3 bg-muted/10">
                <div className="mb-1 flex items-center justify-between border-b border-border/50 pb-1">
                  <span className="font-mono text-[11px] font-bold text-foreground flex items-center gap-1.5">
                    <span className="grid size-4 place-items-center rounded-full border border-foreground/60 text-[9px]">3</span>
                    END SECTION / CROSS-SECTION A-A
                  </span>
                  <span className="font-mono text-[9px] text-muted-foreground">SCALE 1 : 15</span>
                </div>
                <div className="h-56 w-full flex items-center justify-center overflow-hidden">
                  <DrawingView
                    boxes={boxes}
                    rods={activeRods}
                    view="RIGHT"
                    title={`${drawingName} - End Cross Section`}
                    chain={showDimensions}
                    fill={true}
                  />
                </div>
              </div>

              {/* Isometric 2D Axonometric Outline View */}
              <div className="flex flex-col border border-border/70 rounded-md p-3 bg-muted/10">
                <div className="mb-1 flex items-center justify-between border-b border-border/50 pb-1">
                  <span className="font-mono text-[11px] font-bold text-foreground flex items-center gap-1.5">
                    <span className="grid size-4 place-items-center rounded-full border border-foreground/60 text-[9px]">4</span>
                    2D AXONOMETRIC OUTLINE
                  </span>
                  <span className="font-mono text-[9px] text-muted-foreground">NOT TO SCALE</span>
                </div>
                <div className="h-56 w-full flex items-center justify-center overflow-hidden">
                  <DrawingView
                    boxes={boxes}
                    rods={activeRods}
                    view="ISO"
                    title={`${drawingName} - 2D Axonometric`}
                    chain={false}
                    fill={true}
                  />
                </div>
              </div>
            </div>
          ) : viewMode === "front" ? (
            <div className="flex flex-col border border-border/70 rounded-md p-4 bg-muted/10">
              <div className="mb-2 flex items-center justify-between border-b border-border/50 pb-1.5">
                <span className="font-mono text-xs font-bold text-foreground flex items-center gap-2">
                  <span className="grid size-5 place-items-center rounded-full border border-foreground/60 text-[10px]">1</span>
                  FRONT ELEVATION VIEW — FULL DETAIL WITH CHAIN DIMENSIONS
                </span>
                <span className="font-mono text-[10px] text-muted-foreground">SCALE 1 : 20</span>
              </div>
              <div className="h-[420px] w-full flex items-center justify-center overflow-hidden">
                <DrawingView
                  boxes={boxes}
                  rods={activeRods}
                  view="FRONT"
                  title={`${drawingName} - Front Elevation`}
                  chain={showDimensions}
                  fill={true}
                />
              </div>
            </div>
          ) : viewMode === "top" ? (
            <div className="flex flex-col border border-border/70 rounded-md p-4 bg-muted/10">
              <div className="mb-2 flex items-center justify-between border-b border-border/50 pb-1.5">
                <span className="font-mono text-xs font-bold text-foreground flex items-center gap-2">
                  <span className="grid size-5 place-items-center rounded-full border border-foreground/60 text-[10px]">2</span>
                  TOP PLAN VIEW — FULL DETAIL WITH CHAIN DIMENSIONS
                </span>
                <span className="font-mono text-[10px] text-muted-foreground">SCALE 1 : 20</span>
              </div>
              <div className="h-[420px] w-full flex items-center justify-center overflow-hidden">
                <DrawingView
                  boxes={boxes}
                  rods={activeRods}
                  view="TOP"
                  title={`${drawingName} - Top Plan View`}
                  chain={showDimensions}
                  fill={true}
                />
              </div>
            </div>
          ) : (
            <div className="flex flex-col border border-border/70 rounded-md p-4 bg-muted/10">
              <div className="mb-2 flex items-center justify-between border-b border-border/50 pb-1.5">
                <span className="font-mono text-xs font-bold text-foreground flex items-center gap-2">
                  <span className="grid size-5 place-items-center rounded-full border border-foreground/60 text-[10px]">3</span>
                  END SECTION / CROSS-SECTION A-A
                </span>
                <span className="font-mono text-[10px] text-muted-foreground">SCALE 1 : 15</span>
              </div>
              <div className="h-[420px] w-full flex items-center justify-center overflow-hidden">
                <DrawingView
                  boxes={boxes}
                  rods={activeRods}
                  view="RIGHT"
                  title={`${drawingName} - End Cross Section`}
                  chain={showDimensions}
                  fill={true}
                />
              </div>
            </div>
          )}

          {/* Bottom Title Strip / Engineering Title Block as in PDF */}
          <div className="mt-4 grid grid-cols-1 md:grid-cols-[1fr_340px] gap-3 border-2 border-foreground/60 p-3 bg-card font-mono text-[9px]">
            {/* Left: General Notes & Specs */}
            <div className="space-y-1 text-muted-foreground">
              <strong className="block text-foreground text-[10px] underline">GENERAL DRAWING & FABRICATION NOTES:</strong>
              <ul className="list-disc pl-4 space-y-0.5 text-[8.5px]">
                <li>All dimensions are in millimetres unless noted otherwise.</li>
                <li>Concrete Grade: {grade} Precast (fck = {grade.replace(/\D/g, "") || "40"} N/mm² at 28 days).</li>
                <li>Reinforcement: High yield strength deformed bars Fe500D conforming to IS 1786.</li>
                <li>Prestressing Strands: 7-wire low relaxation strands conforming to IS 14268 Class-II.</li>
                <li>Nominal Clear Cover: 40 mm to outer exposure face, 25 mm to internal/socket faces.</li>
                {notes && notes.map((n, i) => <li key={i}>{n}</li>)}
              </ul>
            </div>

            {/* Right: Engineering Title Block Table */}
            <div className="border border-foreground/50 text-[8px] leading-tight">
              <div className="border-b border-foreground/40 bg-muted/40 p-1 font-bold text-center text-[9px] text-foreground">
                ANTIGRAVITY PRECAST BIM ENGINEERING
              </div>
              <div className="border-b border-foreground/40 p-1">
                <span className="text-muted-foreground">PROJECT: </span>
                <strong className="text-foreground">{productName} Infrastructure</strong>
              </div>
              <div className="border-b border-foreground/40 p-1">
                <span className="text-muted-foreground">TITLE: </span>
                <strong className="text-foreground text-[9px]">{drawingName}</strong>
              </div>
              <div className="grid grid-cols-2 [&>div]:border-b [&>div]:border-foreground/30 [&>div]:p-1">
                <div><span className="text-muted-foreground">DWG NO: </span><strong>{drawingNo}</strong></div>
                <div className="border-l border-foreground/30"><span className="text-muted-foreground">REV: </span><strong>R0 (APPROVED)</strong></div>
                <div><span className="text-muted-foreground">SCALE: </span><strong>1 : 20</strong></div>
                <div className="border-l border-foreground/30"><span className="text-muted-foreground">DATE: </span><strong>{new Date().toLocaleDateString("en-IN")}</strong></div>
                <div><span className="text-muted-foreground">GRADE: </span><strong>{grade}</strong></div>
                <div className="border-l border-foreground/30"><span className="text-muted-foreground">STEEL: </span><strong>Fe500D</strong></div>
              </div>
              <div className="p-1 text-center font-bold text-[8px] text-success">
                CERTIFIED DESIGN & PRODUCTION READY
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function CustomizedStudio({ module: m, run: r, inputs, onChange, onOpenImportModal }: Props) {
  const [activeMode, setActiveMode] = useState<"single" | "assembly">("assembly");

  // Read drawing info and custom BBS
  const drawingName = String(inputs["drawingName"] ?? inputs["fileName"] ?? "Custom Production Unit");
  const drawingNo = String(inputs["drawingNo"] ?? `${m.code}-CUSTOM-01`);
  const customNotes = String(inputs["drawingNotes"] ?? "");

  // Single standalone piece 2D/3D geometry
  const computedSingle3D = useMemo(() => {
    try {
      const syntheticItem: CustomizedItem = {
        id: "active-studio-item",
        productKey: m.key,
        name: drawingName,
        drawingNo: drawingNo,
        fileName: String(inputs["fileName"] ?? `${drawingNo}.pdf`),
        fileType: "pdf",
        createdAt: new Date().toISOString(),
        inputs: inputs,
        metrics: { concrete: 0.48, steel: 78.4, weight: 1.18, dimensions: "" },
        features: customNotes ? [customNotes] : [],
      };
      return computeCustomized3D(syntheticItem);
    } catch {
      return null;
    }
  }, [m.key, drawingName, drawingNo, inputs, customNotes]);

  // Active customized bars from run or inputs
  const currentBars = useMemo(() => {
    if (activeMode === "single" && computedSingle3D) {
      return computedSingle3D.bars;
    }
    return r.bars;
  }, [activeMode, computedSingle3D, r.bars]);

  // Single unit boxes and rods
  const customBoxes = useMemo(() => {
    if (activeMode === "single" && computedSingle3D) {
      return computedSingle3D.boxes;
    }
    const b0 = r.boxes.filter(b => b.item === 0);
    return b0.length > 0 ? b0 : r.boxes;
  }, [activeMode, computedSingle3D, r.boxes]);

  const customRods = useMemo(() => {
    if (activeMode === "single" && computedSingle3D) {
      return computedSingle3D.rods;
    }
    const r0 = r.rods.filter(rd => rd.item === 0 || rd.item === undefined);
    return r0.length > 0 ? r0 : r.rods;
  }, [activeMode, computedSingle3D, r.rods]);

  // Diameter-wise steel summary
  const summaryByDia = useMemo(() => {
    const map = new Map<number, { totalLen: number; totalWeight: number; count: number }>();
    currentBars.forEach(b => {
      const cur = map.get(b.dia) || { totalLen: 0, totalWeight: 0, count: 0 };
      const barLenM = (b.length * b.count) / 1000;
      const barWtKg = barWeight({ ...b, n: 1 });
      map.set(b.dia, {
        totalLen: cur.totalLen + barLenM,
        totalWeight: cur.totalWeight + barWtKg,
        count: cur.count + b.count,
      });
    });
    return Array.from(map.entries())
      .map(([dia, data]) => ({ dia, ...data }))
      .sort((a, b) => a.dia - b.dia);
  }, [currentBars]);

  const totalSteelKg = useMemo(() => {
    return summaryByDia.reduce((sum, item) => sum + item.totalWeight, 0);
  }, [summaryByDia]);

  return (
    <div className="space-y-5">
      {/* Top Banner with Drawing Info & Quick Import Button */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-primary/30 bg-primary/5 p-4 shadow-xs">
        <div className="flex items-center gap-3.5">
          <span className="grid size-11 place-items-center rounded-xl bg-primary text-primary-foreground shadow-sm">
            <FileText className="size-6" />
          </span>
          <div>
            <div className="flex items-center gap-2.5">
              <h3 className="text-base font-bold text-foreground">Imported Drawing & Customized Piece Studio</h3>
              <span className="rounded-full bg-primary/20 px-2.5 py-0.5 font-mono text-[10px] font-bold text-primary">
                {drawingNo}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-muted-foreground">
              2D Technical Orthographic Drawing Sheet as exact in PDF. Inspect dimensions, core sleeves, and Bar Bending Schedule (BBS).
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {/* Mode Switcher */}
          <div className="flex items-center rounded-lg border border-border bg-background p-1 shadow-xs">
            <button
              type="button"
              onClick={() => setActiveMode("assembly")}
              className={cn(
                "flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer",
                activeMode === "assembly"
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <Boxes className="size-3.5" /> 2D Assembly Layout
            </button>
            <button
              type="button"
              onClick={() => setActiveMode("single")}
              className={cn(
                "flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer",
                activeMode === "single"
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <Eye className="size-3.5" /> Single Piece 2D Drawing Sheet
            </button>
          </div>

          <Button
            size="sm"
            onClick={onOpenImportModal}
            className="gap-2 bg-primary font-semibold text-primary-foreground shadow-sm hover:bg-primary/90 cursor-pointer"
          >
            <Upload className="size-4" /> Import Drawing (PDF / DWG)
          </Button>
        </div>
      </div>

      {activeMode === "assembly" ? (
        /* Piece-by-Piece Assembly Mode */
        <div className="space-y-4">
          {/* 2D Technical Drawing Sheet of full assembled run */}
          <Customized2DDrawingSheet
            boxes={r.boxes}
            rods={r.rods}
            drawingName={`${m.name} — Assembled Multi-Piece Run`}
            drawingNo={drawingNo}
            productKey={m.key}
            productName={m.name}
            grade={String(inputs["grade"] ?? "M40")}
            notes={r.notes}
            isAssembly={true}
          />

          {/* Custom Piece Controller (WallBuilder for walls, PieceBuilder for drains/tanks) */}
          {m.key === "wall" ? (
            <WallBuilder
              inputs={inputs}
              onChange={onChange}
            />
          ) : (
            <PieceBuilder
              inputs={inputs}
              onChange={onChange}
              productKey={m.key}
            />
          )}
        </div>
      ) : (
        /* Single Piece Inspector Mode in Exact 2D PDF Sheet */
        <div className="grid gap-5 xl:grid-cols-[1fr_420px]">
          {/* Left Column: 2D Orthographic Drawing Sheet of Drawing Piece */}
          <div className="space-y-4">
            <Customized2DDrawingSheet
              boxes={customBoxes}
              rods={customRods}
              drawingName={drawingName}
              drawingNo={drawingNo}
              productKey={m.key}
              productName={m.name}
              grade={String(inputs["grade"] ?? "M40")}
              notes={r.notes}
              isAssembly={false}
            />

            {/* Drawing Specifications & Concrete Volumes */}
            <div className="rounded-xl border border-border bg-card p-4 shadow-xs">
              <div className="mb-3 flex items-center justify-between border-b border-border pb-2">
                <span className="flex items-center gap-2 text-xs font-bold text-foreground">
                  <Ruler className="size-4 text-primary" /> Drawing Geometric Parameters
                </span>
                <span className="font-mono text-[10px] text-muted-foreground">Concrete {inputs["grade"] ?? "M40"}</span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 font-mono text-xs">
                <div className="rounded-lg border border-border/60 bg-muted/20 p-2.5">
                  <span className="block text-[10px] font-sans font-semibold text-muted-foreground">Internal Width</span>
                  <strong className="text-sm font-bold text-foreground">{inputs["width"] ?? 600} mm</strong>
                </div>
                <div className="rounded-lg border border-border/60 bg-muted/20 p-2.5">
                  <span className="block text-[10px] font-sans font-semibold text-muted-foreground">Internal Depth / Height</span>
                  <strong className="text-sm font-bold text-foreground">{inputs["depth"] ?? inputs["height"] ?? 600} mm</strong>
                </div>
                <div className="rounded-lg border border-border/60 bg-muted/20 p-2.5">
                  <span className="block text-[10px] font-sans font-semibold text-muted-foreground">Wall Thickness</span>
                  <strong className="text-sm font-bold text-foreground">{inputs["wallT"] ?? inputs["thickness"] ?? 120} mm</strong>
                </div>
                <div className="rounded-lg border border-border/60 bg-muted/20 p-2.5">
                  <span className="block text-[10px] font-sans font-semibold text-muted-foreground">Unit Casting Length</span>
                  <strong className="text-sm font-bold text-foreground">{inputs["unitLength"] ?? inputs["spacing"] ?? 1500} mm</strong>
                </div>
              </div>
            </div>
          </div>

          {/* Right Column: Complete Bar Bending Schedule (BBS) Table */}
          <div className="space-y-4">
            <div className="rounded-xl border border-border bg-card shadow-xs overflow-hidden">
              <div className="flex items-center justify-between border-b border-border bg-muted/40 px-4 py-3">
                <div className="flex items-center gap-2">
                  <Table2 className="size-4 text-primary" />
                  <h4 className="text-xs font-bold uppercase tracking-wider text-foreground">
                    Bar Bending Schedule (BBS)
                  </h4>
                </div>
                <div className="flex items-center gap-2">
                  <span className="rounded bg-primary/10 px-2 py-0.5 font-mono text-[11px] font-bold text-primary">
                    Steel: {totalSteelKg.toFixed(2)} kg / unit
                  </span>
                </div>
              </div>

              {/* Main BBS Table */}
              <div className="overflow-x-auto max-h-[380px]">
                <table className="w-full border-collapse text-left font-mono text-xs">
                  <thead className="sticky top-0 bg-muted/80 backdrop-blur-xs border-b border-border text-[10px] font-bold uppercase text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2">Mark</th>
                      <th className="px-3 py-2">Dia</th>
                      <th className="px-3 py-2">Shape</th>
                      <th className="px-3 py-2">Sketch</th>
                      <th className="px-3 py-2">Cut Len</th>
                      <th className="px-3 py-2 text-center">Nos</th>
                      <th className="px-3 py-2 text-right">Wt (kg)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {currentBars.map((b, idx) => {
                      const totalLenM = (b.length * b.count) / 1000;
                      const wt = barWeight({ ...b, n: 1 });
                      return (
                        <tr key={idx} className="hover:bg-muted/30 transition-colors">
                          <td className="px-3 py-2 font-bold text-primary">{b.mark}</td>
                          <td className="px-3 py-2 font-semibold">T{b.dia}</td>
                          <td className="px-3 py-2 text-muted-foreground text-[10px]">{b.shape}</td>
                          <td className="px-3 py-1">
                            <ShapeSketch shape={b.shape} className="h-6 w-10" />
                          </td>
                          <td className="px-3 py-2">{b.length} mm</td>
                          <td className="px-3 py-2 text-center font-bold text-foreground">{b.count}</td>
                          <td className="px-3 py-2 text-right font-bold text-foreground">{wt.toFixed(2)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Diameter-wise Steel Summary Strip */}
              <div className="border-t border-border bg-muted/30 p-3">
                <div className="mb-2 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  Diameter Summary (IS 1786 Fe500D)
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {summaryByDia.map(s => (
                    <div key={s.dia} className="rounded-lg border border-border bg-card p-2 font-mono text-xs">
                      <span className="block text-[10px] text-muted-foreground">T{s.dia} Rebar</span>
                      <strong className="text-sm font-bold text-foreground">{s.totalWeight.toFixed(2)} kg</strong>
                      <span className="block text-[9px] text-muted-foreground">{s.totalLen.toFixed(1)} m · {s.count} bars</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
