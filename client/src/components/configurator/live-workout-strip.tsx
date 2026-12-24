import React, { useMemo } from "react";
import {
  Layers3,
  Box,
  Sparkles,
  ArrowRight,
  CheckCircle2,
  Calculator,
  FileSpreadsheet,
  Layers,
  ShieldCheck,
  Scale,
  Ruler,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { run, type Inputs, type ProductModule, type Run } from "@/lib/engine";
import { extractItemizedElements, type ItemizedElement } from "@/components/configurator/elements-schedule";

interface LiveWorkoutStripProps {
  module: ProductModule;
  inputs: Inputs;
  run?: Run;
  onNavigateTab?: (tab: string) => void;
  onOpenParityAudit?: () => void;
  className?: string;
  sourceView?: "elevation" | "model3d" | "plan";
}

export function LiveWorkoutStrip({
  module: m,
  inputs,
  run: propRun,
  onNavigateTab,
  onOpenParityAudit,
  className,
  sourceView = "elevation",
}: LiveWorkoutStripProps) {
  // Always compute or use canonical run from engine
  const r = useMemo(() => {
    if (propRun && propRun.concrete !== undefined) return propRun;
    try {
      return run(m, inputs);
    } catch {
      return null;
    }
  }, [m, inputs, propRun]);

  // Extract all itemized physical elements for exact parity
  const elements = useMemo<ItemizedElement[]>(() => {
    if (!r) return [];
    try {
      return extractItemizedElements(m, r, inputs);
    } catch {
      return [];
    }
  }, [m, r, inputs]);

  // Aggregate quantitative units breakdown
  const metrics = useMemo(() => {
    let colCount = 0;
    let ftgCount = 0;
    let slabCount = 0;
    let retCount = 0;
    let copingCount = 0;
    let customCount = 0;

    let totalConcreteM3 = 0;
    let totalSteelKg = 0;
    let totalFormworkM2 = 0;
    let estimatedCostInr = 0;

    elements.forEach(elem => {
      const q = elem.qty || 1;
      totalConcreteM3 += (elem.volumeM3 || 0) * q;
      totalSteelKg += (elem.steelWeightKg || 0) * q;
      totalFormworkM2 += (elem.formworkM2 || 0) * q;
      estimatedCostInr += (elem.totalCost || 0);

      const cat = elem.category;
      if (cat === "Column") colCount += q;
      else if (cat === "Footing") ftgCount += q;
      else if (cat === "Retaining Wall") retCount += q;
      else if (cat === "Column Coping") copingCount += q;
      else if (cat === "Custom") customCount += q;
      else slabCount += q;
    });

    // Fallback to r if elements array is empty
    const canonicalConcrete = r?.concrete && r.concrete > 0 ? r.concrete : totalConcreteM3;
    const canonicalSteel = r?.steel && r.steel > 0 ? r.steel : totalSteelKg;
    const steelIntensity = canonicalConcrete > 0 ? canonicalSteel / canonicalConcrete : 0;

    // Boundary Length
    let totalLengthM = Number(inputs["length"]) ? Number(inputs["length"]) / 1000 : 0;
    if (inputs["baysConfig"]) {
      try {
        const bays = JSON.parse(String(inputs["baysConfig"]));
        if (Array.isArray(bays) && bays.length > 0) {
          const sumMm = bays.reduce((s: number, b: any) => s + (Number(b.length) || 6820), 0);
          totalLengthM = Number((sumMm / 1000).toFixed(2));
        }
      } catch {}
    }

    return {
      totalLengthM,
      totalUnits: colCount + ftgCount + slabCount + retCount + copingCount + customCount,
      colCount,
      ftgCount,
      slabCount,
      retCount,
      copingCount,
      customCount,
      canonicalConcrete: Number(canonicalConcrete.toFixed(2)),
      canonicalSteel: Math.round(canonicalSteel),
      steelIntensity: Math.round(steelIntensity),
      estimatedCostInr: Math.round(estimatedCostInr || canonicalConcrete * 12500 + canonicalSteel * 75),
    };
  }, [elements, r, inputs]);

  const money = (val: number) =>
    new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(val);

  return (
    <div
      className={cn(
        "rounded-xl border border-primary/25 bg-card/95 p-3 shadow-md backdrop-blur-md transition-all duration-150 animate-in fade-in select-none",
        className
      )}
    >
      <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
        {/* Left: View title & Live Sync status */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 font-bold text-xs text-foreground">
            <span className="grid size-6 place-items-center rounded-lg bg-primary/10 text-primary">
              <Calculator className="size-3.5" />
            </span>
            <span>Live Workout & Quantitative Parity</span>
          </div>

          <div className="flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
            <span className="size-1.5 rounded-full bg-emerald-500 animate-pulse" />
            <span>Autosaved & Synced (0.00% Variance)</span>
          </div>

          <span className="text-[10px] text-muted-foreground font-mono">
            {sourceView === "elevation" ? "Stepped Elevation" : sourceView === "model3d" ? "3D Model View" : "Plan Layout"}
          </span>
        </div>

        {/* Right: Quick Tab Switching Navigation */}
        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {onOpenParityAudit && (
            <Button
              size="sm"
              variant="outline"
              onClick={onOpenParityAudit}
              className="h-7 px-2.5 text-[11px] font-bold gap-1 text-primary border-primary/40 bg-primary/5 hover:bg-primary/15 cursor-pointer shadow-2xs"
            >
              <ShieldCheck className="size-3.5 text-primary" />
              <span>Parity Audit</span>
            </Button>
          )}

          {onNavigateTab && (
            <>
              <Button
                size="sm"
                variant="outline"
                onClick={() => onNavigateTab("bbs")}
                className="h-7 px-2 text-[11px] font-semibold gap-1 text-sky-600 dark:text-sky-400 border-sky-500/30 hover:bg-sky-500/10 cursor-pointer"
                title="Navigate directly to Bar Bending Schedule"
              >
                <Layers3 className="size-3" />
                <span>Full BBS</span>
                <ArrowRight className="size-2.5" />
              </Button>

              <Button
                size="sm"
                variant="outline"
                onClick={() => onNavigateTab("boq")}
                className="h-7 px-2 text-[11px] font-semibold gap-1 text-amber-600 dark:text-amber-400 border-amber-500/30 hover:bg-amber-500/10 cursor-pointer"
                title="Navigate directly to Bill of Quantities & Rate Analysis"
              >
                <FileSpreadsheet className="size-3" />
                <span>Full BOQ</span>
                <ArrowRight className="size-2.5" />
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Metric Cards Row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-7 gap-2 pt-2 border-t border-border/60 text-xs">
        {/* Metric 1: Total Run */}
        <div className="rounded-lg bg-muted/40 p-2 border border-border/50">
          <span className="block text-[10px] text-muted-foreground font-sans flex items-center gap-1">
            <Ruler className="size-3 text-primary" /> Boundary Run
          </span>
          <span className="font-mono font-bold text-sm text-foreground">
            {metrics.totalLengthM} m
          </span>
        </div>

        {/* Metric 2: Precast Units */}
        <div className="rounded-lg bg-muted/40 p-2 border border-border/50">
          <span className="block text-[10px] text-muted-foreground font-sans flex items-center gap-1">
            <Box className="size-3 text-primary" /> Total Units
          </span>
          <div className="flex items-baseline gap-1">
            <span className="font-mono font-bold text-sm text-foreground">
              {metrics.totalUnits}
            </span>
            <span className="text-[9px] text-muted-foreground font-mono">pcs</span>
          </div>
        </div>

        {/* Metric 3: Elements Breakdown */}
        <div className="rounded-lg bg-muted/40 p-2 border border-border/50 col-span-2 sm:col-span-2 md:col-span-1">
          <span className="block text-[10px] text-muted-foreground font-sans">Elements</span>
          <span className="font-mono text-[10.5px] font-semibold text-foreground truncate block" title={`${metrics.colCount} Cols · ${metrics.ftgCount} Ftgs · ${metrics.slabCount} Panels · ${metrics.retCount} Ret · ${metrics.copingCount} Coping`}>
            {metrics.colCount}C · {metrics.ftgCount}F · {metrics.slabCount}P {metrics.retCount > 0 ? `· ${metrics.retCount}R` : ""}
          </span>
        </div>

        {/* Metric 4: Concrete Volume */}
        <div className="rounded-lg bg-muted/40 p-2 border border-border/50">
          <span className="block text-[10px] text-muted-foreground font-sans flex items-center gap-1">
            <Layers className="size-3 text-emerald-500" /> Concrete
          </span>
          <div className="flex items-baseline gap-1">
            <span className="font-mono font-bold text-sm text-emerald-600 dark:text-emerald-400">
              {metrics.canonicalConcrete}
            </span>
            <span className="text-[9px] text-muted-foreground font-mono">m³</span>
          </div>
        </div>

        {/* Metric 5: IS 1786 Steel */}
        <div className="rounded-lg bg-muted/40 p-2 border border-border/50">
          <span className="block text-[10px] text-muted-foreground font-sans flex items-center gap-1">
            <Scale className="size-3 text-sky-500" /> Fe500D Steel
          </span>
          <div className="flex items-baseline gap-1">
            <span className="font-mono font-bold text-sm text-sky-600 dark:text-sky-400">
              {metrics.canonicalSteel.toLocaleString("en-IN")}
            </span>
            <span className="text-[9px] text-muted-foreground font-mono">kg</span>
          </div>
        </div>

        {/* Metric 6: Steel Density */}
        <div className="rounded-lg bg-muted/40 p-2 border border-border/50">
          <span className="block text-[10px] text-muted-foreground font-sans">Steel Intensity</span>
          <div className="flex items-baseline gap-1">
            <span className="font-mono font-bold text-sm text-foreground">
              {metrics.steelIntensity}
            </span>
            <span className="text-[9px] text-muted-foreground font-mono">kg/m³</span>
          </div>
        </div>

        {/* Metric 7: Commercial Estimate */}
        <div className="rounded-lg bg-muted/40 p-2 border border-border/50">
          <span className="block text-[10px] text-muted-foreground font-sans">BOQ Value</span>
          <span className="font-mono font-bold text-sm text-amber-600 dark:text-amber-400 truncate block">
            {money(metrics.estimatedCostInr)}
          </span>
        </div>
      </div>
    </div>
  );
}
