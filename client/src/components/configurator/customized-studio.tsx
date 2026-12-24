import React, { useMemo, useState } from "react";
import {
  Sparkles,
  Layers,
  Ruler,
  Table2,
  FileCode,
  Upload,
  CheckCircle2,
  AlertTriangle,
  Info,
  Download,
  Box,
  Eye,
  Settings2,
  FileSpreadsheet,
  Plus,
  Trash2,
  FileText,
  Boxes,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Visualizer } from "@/components/model-view";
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

export function CustomizedStudio({ module: m, run: r, inputs, onChange, onOpenImportModal }: Props) {
  const [activeMode, setActiveMode] = useState<"single" | "assembly">("assembly");

  // Read drawing info and custom BBS
  const drawingName = String(inputs["drawingName"] ?? inputs["fileName"] ?? "Custom Production Unit");
  const drawingNo = String(inputs["drawingNo"] ?? `${m.code}-CUSTOM-01`);
  const customNotes = String(inputs["drawingNotes"] ?? "");

  // Single standalone piece 3D geometry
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

  // Single unit 3D boxes and rods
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
    <div className="space-y-3">
      {/* Top Banner with Drawing Info & Quick Import Button */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-lg border border-primary/30 bg-primary/5 p-2.5 shadow-2xs">
        <div className="flex items-center gap-2.5">
          <span className="grid size-8 place-items-center rounded-lg bg-primary text-primary-foreground shadow-2xs">
            <FileText className="size-4.5" />
          </span>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-bold text-foreground">Imported Drawing & Customized Piece Studio</h3>
              <span className="rounded bg-primary/20 px-2 py-0.2 font-mono text-[9.5px] font-bold text-primary">
                {drawingNo}
              </span>
            </div>
            <p className="text-[11px] text-muted-foreground">
              Assemble precast runs piece-by-piece in 3D and inspect exact dimensions & Bar Bending Schedule (BBS).
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {/* Mode Switcher */}
          <div className="flex items-center rounded-md border border-border bg-background p-0.5 shadow-2xs">
            <button
              type="button"
              onClick={() => setActiveMode("assembly")}
              className={cn(
                "flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer",
                activeMode === "assembly"
                  ? "bg-primary text-primary-foreground shadow-2xs"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <Boxes className="size-3.5" /> 3D Piece Assembly
            </button>
            <button
              type="button"
              onClick={() => setActiveMode("single")}
              className={cn(
                "flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer",
                activeMode === "single"
                  ? "bg-primary text-primary-foreground shadow-2xs"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <Eye className="size-3.5" /> Single Piece Inspector
            </button>
          </div>

          <Button
            size="sm"
            onClick={onOpenImportModal}
            className="h-7.5 px-2.5 gap-1.5 bg-primary font-semibold text-xs text-primary-foreground shadow-2xs hover:bg-primary/90 cursor-pointer"
          >
            <Upload className="size-3.5" /> Import Drawing (PDF / DWG)
          </Button>
        </div>
      </div>

      {activeMode === "assembly" ? (
        /* Piece-by-Piece Assembly Mode */
        <div className="space-y-2.5">
          {/* 3D Visualizer of full assembled run */}
          <div className="flex flex-col rounded-lg border border-border bg-card overflow-hidden shadow-2xs">
            <div className="flex items-center justify-between border-b border-border bg-muted/40 px-3 py-1.5">
              <span className="flex items-center gap-1.5 text-xs font-bold text-foreground">
                <Box className="size-3.5 text-primary" /> 3D Model of Assembled Multi-Piece Run
              </span>
              <span className="font-mono text-[9.5px] text-muted-foreground">
                {r.boxes.length} 3D solids · {r.rods.length} bars
              </span>
            </div>
            <div className="h-[340px] w-full bg-background">
              <Visualizer
                boxes={r.boxes}
                rods={r.rods}
                note={r.viewNote}
                label={`${m.name} — Assembled Multi-Piece Run`}
                inputs={inputs}
                onChange={onChange}
                productKey={m.key}
                className="h-full"
              />
            </div>
          </div>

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
        /* Single Piece Inspector Mode */
        <div className="grid gap-3 xl:grid-cols-[400px_minmax(0,1fr)]">
          {/* Left Column: 3D Model & Drawing Metadata */}
          <div className="space-y-2.5">
            {/* 3D Visualizer Card */}
            <div className="flex flex-col rounded-lg border border-border bg-card overflow-hidden shadow-2xs">
              <div className="flex items-center justify-between border-b border-border bg-muted/40 px-3 py-1.5">
                <span className="flex items-center gap-1.5 text-xs font-bold text-foreground">
                  <Box className="size-3.5 text-primary" /> 3D Model of Drawing Piece
                </span>
                <span className="font-mono text-[9.5px] text-muted-foreground">
                  Unit 1 of {r.summary[0]?.[1] ?? "1"}
                </span>
              </div>
              <div className="h-[280px] w-full bg-background">
                <Visualizer
                  boxes={customBoxes}
                  rods={customRods}
                  note={r.viewNote}
                  label={`${m.name} — ${drawingNo}`}
                  inputs={inputs}
                  onChange={onChange}
                  productKey={m.key}
                  className="h-full"
                />
              </div>
            </div>

            {/* Drawing Specifications & Concrete Volumes */}
            <div className="rounded-lg border border-border bg-card p-2.5 shadow-2xs">
              <div className="mb-2 flex items-center justify-between border-b border-border pb-1.5">
                <span className="flex items-center gap-1.5 text-xs font-bold text-foreground">
                  <Ruler className="size-3.5 text-primary" /> Drawing Geometric Parameters
                </span>
                <span className="font-mono text-[9.5px] text-muted-foreground">Concrete {inputs["grade"] ?? "M35"}</span>
              </div>

              <div className="grid grid-cols-2 gap-2 font-mono text-xs">
                <div className="rounded-md border border-border/60 bg-muted/20 p-2">
                  <span className="block text-[9.5px] font-sans font-semibold text-muted-foreground">Internal Width</span>
                  <strong className="text-xs font-bold text-foreground">{inputs["width"] ?? 600} mm</strong>
                </div>
                <div className="rounded-md border border-border/60 bg-muted/20 p-2">
                  <span className="block text-[9.5px] font-sans font-semibold text-muted-foreground">Internal Depth / Height</span>
                  <strong className="text-xs font-bold text-foreground">{inputs["depth"] ?? inputs["height"] ?? 600} mm</strong>
                </div>
                <div className="rounded-md border border-border/60 bg-muted/20 p-2">
                  <span className="block text-[9.5px] font-sans font-semibold text-muted-foreground">Wall Thickness</span>
                  <strong className="text-xs font-bold text-foreground">{inputs["wallT"] ?? 75} mm</strong>
                </div>
                <div className="rounded-md border border-border/60 bg-muted/20 p-2">
                  <span className="block text-[9.5px] font-sans font-semibold text-muted-foreground">Unit Casting Length</span>
                  <strong className="text-xs font-bold text-foreground">{inputs["unitLength"] ?? inputs["spacing"] ?? 1500} mm</strong>
                </div>
              </div>

              {/* General Notes from Drawing */}
              <div className="mt-2 rounded-md border border-border/60 bg-muted/10 p-2 text-xs">
                <div className="font-semibold text-foreground text-[11px]">Drawing Engineering Notes:</div>
                <ul className="mt-0.5 list-disc space-y-0.5 pl-3.5 text-[10.5px] text-muted-foreground">
                  {r.notes.slice(0, 4).map((n, i) => (
                    <li key={i}>{n}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>

          {/* Right Column: Complete Bar Bending Schedule (BBS) Table */}
          <div className="space-y-2.5">
            <div className="rounded-lg border border-border bg-card shadow-2xs overflow-hidden">
              <div className="flex items-center justify-between border-b border-border bg-muted/40 px-3 py-2">
                <div className="flex items-center gap-1.5">
                  <Table2 className="size-3.5 text-primary" />
                  <h4 className="text-xs font-bold uppercase tracking-wider text-foreground">
                    Exact BBS — {drawingNo}
                  </h4>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="rounded bg-primary/10 px-1.5 py-0.5 font-mono text-[10px] font-bold text-primary">
                    Total: {totalSteelKg.toFixed(2)} kg / unit
                  </span>
                </div>
              </div>

              {/* Main BBS Table */}
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left font-mono text-xs">
                  <thead>
                    <tr className="border-b border-border bg-muted/20 text-[9.5px] font-bold uppercase text-muted-foreground">
                      <th className="px-2.5 py-1.5">Mark</th>
                      <th className="px-2.5 py-1.5">Dia</th>
                      <th className="px-2.5 py-1.5">Shape Code</th>
                      <th className="px-2.5 py-1.5">Shape Sketch</th>
                      <th className="px-2.5 py-1.5">Cut Length</th>
                      <th className="px-2.5 py-1.5 text-center">Nos</th>
                      <th className="px-2.5 py-1.5">Total Length</th>
                      <th className="px-2.5 py-1.5 text-right">Weight</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {currentBars.map((b, idx) => {
                      const totalLenM = (b.length * b.count) / 1000;
                      const wt = barWeight({ ...b, n: 1 });
                      return (
                        <tr key={idx} className="hover:bg-muted/30 transition-colors">
                          <td className="px-2.5 py-1 font-bold text-primary">{b.mark}</td>
                          <td className="px-2.5 py-1 font-semibold">T{b.dia}</td>
                          <td className="px-2.5 py-1 text-muted-foreground">{b.shape}</td>
                          <td className="px-2.5 py-0.5">
                            <ShapeSketch shape={b.shape} className="h-6 w-11" />
                          </td>
                          <td className="px-2.5 py-1">{b.length} mm</td>
                          <td className="px-2.5 py-1 text-center font-bold text-foreground">{b.count}</td>
                          <td className="px-2.5 py-1 text-muted-foreground">{totalLenM.toFixed(2)} m</td>
                          <td className="px-2.5 py-1 text-right font-bold text-foreground">{wt.toFixed(2)} kg</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Diameter-wise Steel Summary Strip */}
              <div className="border-t border-border bg-muted/30 p-2.5">
                <div className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                  Diameter-wise Steel Summary (IS 1786 Fe500D)
                </div>
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                  {summaryByDia.map(s => (
                    <div key={s.dia} className="rounded-md border border-border bg-card p-2 font-mono text-xs">
                      <span className="block text-[9.5px] text-muted-foreground">Bar Size T{s.dia}</span>
                      <strong className="text-xs font-bold text-foreground">{s.totalWeight.toFixed(2)} kg</strong>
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
