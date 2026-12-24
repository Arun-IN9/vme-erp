import { useMemo, useState } from "react";
import {
  Ruler, Sliders, CheckCircle2, RotateCcw,
  Sparkles, Layers, ShieldCheck, Box, ChevronRight, CornerDownRight,
  Plus, Trash2, ArrowRight
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  STANDARD_WALL_PRODUCTS,
  type BaySpec,
  type PanelPiece,
  type StandardProduct,
  type FootingSpec,
  type PostSpec
} from "@/lib/products/wall-catalog";
import type { Inputs } from "@/lib/engine";

export type SideSegment = {
  id: string;
  name: string;
  lengthM: number; // in meters (e.g. 120m, 80m, etc.)
  turnAngle: number; // corner turn angle in degrees (e.g. 90, 0, 45)
  modularSpanM: number; // modular bay span in meters (e.g. 3m, 5m, 6.82m)
};

export type RuleConfig = {
  mode: "sides" | "total";
  totalLengthM: number;
  globalModularSpanM: number;
  sides: SideSegment[];
  footingProductId: string;
  footingDepthBelowGround: number;
  columnProductId: string;
  columnHeight: number;
  includeRetaining: boolean;
  retainingProductId: string;
  retainingHeight: number;
  wallSlabProductId: string;
  wallHeight: number;
  includeCoping: boolean;
  copingProductId: string;
  remainderStrategy: "end_bay" | "even";
};

import { type BoundarySideSpec } from "@/lib/topography-survey-db";

export interface WallRuleEngineProps {
  inputs: Inputs;
  onApplyRules: (
    newBays: BaySpec[],
    meta: {
      totalLength: number;
      spacing: number;
      height: number;
      postHeight: number;
      sides: BoundarySideSpec[];
      rule: RuleConfig;
    }
  ) => void;
  onCancel?: () => void;
}

export function generateRuleBays(rule: RuleConfig): { bays: BaySpec[]; totalLengthMm: number; totalPieces: number } {
  const footingProd = STANDARD_WALL_PRODUCTS.find(p => p.id === rule.footingProductId) || STANDARD_WALL_PRODUCTS.find(p => p.category === "footing")!;
  const colProd = STANDARD_WALL_PRODUCTS.find(p => p.id === rule.columnProductId) || STANDARD_WALL_PRODUCTS.find(p => p.category === "post")!;
  const slabProd = STANDARD_WALL_PRODUCTS.find(p => p.id === rule.wallSlabProductId) || STANDARD_WALL_PRODUCTS.find(p => p.category === "panel")!;
  const retainingProd = rule.includeRetaining ? (STANDARD_WALL_PRODUCTS.find(p => p.id === rule.retainingProductId) || STANDARD_WALL_PRODUCTS.find(p => p.category === "retaining")) : null;
  const copingProd = rule.includeCoping ? (STANDARD_WALL_PRODUCTS.find(p => p.id === rule.copingProductId) || STANDARD_WALL_PRODUCTS.find(p => p.category === "coping")) : null;

  const footingSpec: FootingSpec = {
    length: footingProd.length || 2500,
    width: footingProd.thickness || 1250,
    thickness: 200,
    socketDepth: 500,
    depthBelowGround: rule.footingDepthBelowGround || 1200,
  };

  const postSpec: PostSpec = {
    type: "h-col",
    width: colProd.thickness || 250,
    depth: colProd.length || 350,
    extraHeight: 0,
    height: rule.columnHeight || 3400,
  };

  const slabCourseH = slabProd.height || 1200;
  const wallH = rule.wallHeight || 2400;
  const numSlabTiers = Math.max(1, Math.round(wallH / slabCourseH));

  const bays: BaySpec[] = [];
  let bayCounter = 0;
  let totalPiecesCount = 0;

  // Process segments
  const segments = rule.mode === "sides" && rule.sides.length > 0
    ? rule.sides
    : [{
        id: "side-all",
        name: "Boundary Run",
        lengthM: Math.max(3, rule.totalLengthM || 50),
        turnAngle: 0,
        modularSpanM: rule.globalModularSpanM || 5.0,
      }];

  segments.forEach((side, sIdx) => {
    const sideLenMm = Math.round(side.lengthM * 1000);
    const spanMm = Math.round((side.modularSpanM || rule.globalModularSpanM || 5.0) * 1000);

    let bayLengths: number[] = [];

    if (rule.remainderStrategy === "even") {
      const numBays = Math.max(1, Math.round(sideLenMm / spanMm));
      const evenLen = Math.round(sideLenMm / numBays);
      bayLengths = Array(numBays).fill(evenLen);
    } else {
      // Standard Modular Bays + End Adjustment Bay
      const fullBays = Math.floor(sideLenMm / spanMm);
      const remainder = sideLenMm - (fullBays * spanMm);
      bayLengths = Array(fullBays).fill(spanMm);
      if (remainder >= 300) {
        bayLengths.push(remainder);
      } else if (bayLengths.length === 0) {
        bayLengths.push(sideLenMm);
      } else if (remainder > 0 && bayLengths.length > 0) {
        // distribute remainder into last bay
        bayLengths[bayLengths.length - 1] += remainder;
      }
    }

    bayLengths.forEach((bayLen, bIdx) => {
      bayCounter++;
      const isLastInSide = bIdx === bayLengths.length - 1;
      const turnAngle = (isLastInSide && sIdx < segments.length - 1) ? side.turnAngle : 0;
      const isAngleJoint = Math.abs(turnAngle) > 0.5;

      const bayPieces: PanelPiece[] = [];
      const timestamp = Date.now() + bayCounter;

      // 1. Retaining panel at bottom if enabled
      if (rule.includeRetaining && retainingProd) {
        bayPieces.push({
          id: `p-${timestamp}-ret`,
          type: "hcs_retaining",
          name: retainingProd.name,
          width: bayLen,
          height: rule.retainingHeight || retainingProd.height || 1200,
          thickness: retainingProd.thickness || 150,
          grade: retainingProd.grade || "M40",
          isRetaining: true,
        });
      }

      // 2. Wall Slabs / Panels
      for (let t = 0; t < numSlabTiers; t++) {
        bayPieces.push({
          id: `p-${timestamp}-slab-${t + 1}`,
          type: slabProd.category === "panel" ? "hcs_wall" : "solid_plank",
          name: slabProd.name,
          width: bayLen,
          height: slabCourseH,
          thickness: slabProd.thickness || 120,
          grade: slabProd.grade || "M40",
          isRetaining: false,
        });
      }

      // 3. Top Coping Beam if enabled
      if (rule.includeCoping && copingProd) {
        bayPieces.push({
          id: `p-${timestamp}-coping`,
          type: "coping_beam",
          name: copingProd.name,
          width: bayLen,
          height: copingProd.height || 150,
          thickness: copingProd.thickness || 300,
          grade: copingProd.grade || "M30",
          isRetaining: false,
        });
      }

      totalPiecesCount += bayPieces.length;

      const bayPostSpec: PostSpec = {
        ...postSpec,
        type: isAngleJoint ? (Math.abs(turnAngle) === 90 ? "corner-col" : "angle-col") : "h-col",
        width: isAngleJoint ? 350 : postSpec.width,
        depth: 350,
      };

      bays.push({
        id: `bay-${bayCounter}`,
        length: bayLen,
        angle: turnAngle,
        groundDelta: 0,
        isGate: false,
        footing: { ...footingSpec },
        post: bayPostSpec,
        pieces: bayPieces,
        hasRetaining: rule.includeRetaining,
        hasCoping: rule.includeCoping,
      });
    });
  });

  const totalLengthMm = bays.reduce((sum, b) => sum + b.length, 0);
  return { bays, totalLengthMm, totalPieces: totalPiecesCount };
}

export function WallRuleEngine({ inputs, onApplyRules, onCancel }: WallRuleEngineProps) {
  // Initial parsing from current inputs
  const initialTotalLengthM = Math.max(10, Math.round((Number(inputs["length"]) || 489000) / 1000));
  const initialModularM = Number(inputs["spacing"]) ? Math.round(Number(inputs["spacing"]) / 1000 * 100) / 100 : 5.0;

  const [rule, setRule] = useState<RuleConfig>(() => ({
    mode: "total",
    totalLengthM: initialTotalLengthM,
    globalModularSpanM: [3.0, 5.0, 6.82].includes(initialModularM) ? initialModularM : 5.0,
    sides: [
      { id: "s-1", name: "Side A (Front)", lengthM: 150, turnAngle: 90, modularSpanM: 5.0 },
      { id: "s-2", name: "Side B (Right)", lengthM: 100, turnAngle: 90, modularSpanM: 5.0 },
      { id: "s-3", name: "Side C (Rear)", lengthM: 150, turnAngle: 90, modularSpanM: 5.0 },
      { id: "s-4", name: "Side D (Left)", lengthM: 89, turnAngle: 0, modularSpanM: 5.0 },
    ],
    footingProductId: "pf-2500",
    footingDepthBelowGround: 1200,
    columnProductId: "h-col-350",
    columnHeight: Number(inputs["postHeight"]) || 3400,
    includeRetaining: false,
    retainingProductId: "hcrw-5000",
    retainingHeight: 1200,
    wallSlabProductId: "hcw-5000",
    wallHeight: Number(inputs["height"]) || 2400,
    includeCoping: true,
    copingProductId: "cw-5000",
    remainderStrategy: "end_bay",
  }));

  // Synchronize wall slab & coping product when modular span changes
  const handleSpanChange = (spanM: number) => {
    let nextSlab = rule.wallSlabProductId;
    let nextRetain = rule.retainingProductId;
    let nextCoping = rule.copingProductId;

    if (spanM === 3.0) {
      nextSlab = "plk-3000";
      nextCoping = "cw-3000";
    } else if (spanM === 5.0) {
      nextSlab = "hcw-5000";
      nextRetain = "hcrw-5000";
      nextCoping = "cw-5000";
    } else if (spanM === 6.82) {
      nextSlab = "hcw-6820";
      nextRetain = "hcrw-6820";
      nextCoping = "cw-6820";
    }

    setRule(prev => ({
      ...prev,
      globalModularSpanM: spanM,
      wallSlabProductId: nextSlab,
      retainingProductId: nextRetain,
      copingProductId: nextCoping,
      sides: prev.sides.map(s => ({ ...s, modularSpanM: spanM })),
    }));
  };

  // Preview generated assembly
  const preview = useMemo(() => {
    return generateRuleBays(rule);
  }, [rule]);

  // Derived element counts
  const totalBays = preview.bays.length;
  const totalPosts = totalBays + 1;
  const totalFootings = totalBays + 1;
  const totalRetainingPanels = rule.includeRetaining ? totalBays : 0;
  const slabCourseH = STANDARD_WALL_PRODUCTS.find(p => p.id === rule.wallSlabProductId)?.height || 1200;
  const tiersPerBay = Math.max(1, Math.round(rule.wallHeight / slabCourseH));
  const totalWallSlabs = totalBays * tiersPerBay;
  const totalCopings = rule.includeCoping ? totalBays : 0;

  // Approximate weight calculation
  const totalWeightTonnes = useMemo(() => {
    const footingW = (STANDARD_WALL_PRODUCTS.find(p => p.id === rule.footingProductId)?.weightTonnes || 1.85) * totalFootings;
    const postW = (STANDARD_WALL_PRODUCTS.find(p => p.id === rule.columnProductId)?.weightTonnes || 0.74) * totalPosts;
    const slabW = (STANDARD_WALL_PRODUCTS.find(p => p.id === rule.wallSlabProductId)?.weightTonnes || 1.80) * totalWallSlabs;
    const retainW = rule.includeRetaining ? (STANDARD_WALL_PRODUCTS.find(p => p.id === rule.retainingProductId)?.weightTonnes || 2.25) * totalRetainingPanels : 0;
    const copingW = rule.includeCoping ? (STANDARD_WALL_PRODUCTS.find(p => p.id === rule.copingProductId)?.weightTonnes || 0.56) * totalCopings : 0;
    return (footingW + postW + slabW + retainW + copingW).toFixed(1);
  }, [rule, totalFootings, totalPosts, totalWallSlabs, totalRetainingPanels, totalCopings]);

  const handleApply = () => {
    const segments = rule.mode === "sides" && rule.sides.length > 0
      ? rule.sides
      : [{
          id: "side-all",
          name: "Boundary Run",
          lengthM: Math.max(3, rule.totalLengthM || 50),
          turnAngle: 0,
          modularSpanM: rule.globalModularSpanM || 5.0,
        }];

    const boundarySides: BoundarySideSpec[] = segments.map((s, idx) => ({
      id: s.id || `side-${idx + 1}`,
      name: s.name || `Side ${idx + 1}`,
      lengthM: s.lengthM,
      standardSlabM: s.modularSpanM || rule.globalModularSpanM || 5.0,
      customPlacement: "end",
      startRLM: 100.0,
      groundDeltaMm: 0,
      turnAngleDeg: s.turnAngle || 0,
      isCorner: Math.abs(s.turnAngle || 0) > 25,
      notes: `Rule Engine (${s.modularSpanM || rule.globalModularSpanM || 5.0}m modular bay rule)`,
    }));

    onApplyRules(preview.bays, {
      totalLength: preview.totalLengthMm,
      spacing: Math.round(rule.globalModularSpanM * 1000),
      height: rule.wallHeight,
      postHeight: rule.columnHeight,
      sides: boundarySides,
      rule,
    });
  };

  return (
    <div className="flex flex-col h-full overflow-hidden bg-card text-foreground font-sans">
      {/* Rule Engine Header Banner */}
      <div className="p-3 border-b border-border bg-muted/40 shrink-0">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="grid size-7 place-items-center rounded-lg bg-primary/20 text-primary font-bold text-sm">
              ⚖️
            </span>
            <div>
              <h4 className="text-xs font-bold text-foreground flex items-center gap-1.5">
                Rule-Based Bay & Element Allocator
                <span className="rounded bg-primary/10 text-primary font-mono text-[8px] font-bold px-1.5 py-0.2">
                  AUTO-CALCULATE
                </span>
              </h4>
              <p className="text-[10px] text-muted-foreground">
                Divide boundary into standard 3m or 5m bays, pick standard elements, and update 3D
              </p>
            </div>
          </div>
        </div>

        {/* Mode Switcher: Total Perimeter vs Multi-Side Plot */}
        <div className="grid grid-cols-2 gap-1.5 mt-2.5 bg-muted/70 p-1 rounded-md text-[10px]">
          <button
            type="button"
            onClick={() => setRule(r => ({ ...r, mode: "total" }))}
            className={cn(
              "py-1 font-semibold rounded transition-colors cursor-pointer text-center",
              rule.mode === "total"
                ? "bg-background text-primary shadow-xs font-bold"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            Total Boundary Length ({rule.totalLengthM}m)
          </button>
          <button
            type="button"
            onClick={() => setRule(r => ({ ...r, mode: "sides" }))}
            className={cn(
              "py-1 font-semibold rounded transition-colors cursor-pointer text-center",
              rule.mode === "sides"
                ? "bg-background text-primary shadow-xs font-bold"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            Multi-Side Perimeter ({rule.sides.length} Sides)
          </button>
        </div>
      </div>

      {/* Main Configuration Scroll Body */}
      <div className="flex-1 overflow-y-auto p-3 space-y-3.5 text-xs">
        {/* Section 1: Length & Modular Bay Span Rule */}
        <div className="rounded-lg border border-border p-2.5 bg-background space-y-2">
          <div className="flex items-center justify-between text-primary font-bold text-[11px]">
            <span className="flex items-center gap-1.5">
              <Ruler className="size-3.5" /> 1. Boundary & Modular Bay Rule
            </span>
            <span className="font-mono text-[9px] text-muted-foreground">
              {rule.mode === "total" ? `${rule.totalLengthM}m Total` : `${rule.sides.reduce((s, x) => s + x.lengthM, 0)}m Sides`}
            </span>
          </div>

          {/* If Mode is Total Perimeter */}
          {rule.mode === "total" && (
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-[10px] text-muted-foreground font-semibold block mb-0.5">
                  Total Perimeter (m)
                </label>
                <div className="flex items-center gap-1">
                  <input
                    type="number"
                    min={5}
                    max={2000}
                    step={1}
                    value={rule.totalLengthM}
                    onChange={e => setRule(r => ({ ...r, totalLengthM: Math.max(3, Number(e.target.value)) }))}
                    className="h-7 w-full rounded border border-input bg-background px-2 font-mono text-xs font-bold"
                  />
                  <span className="font-mono text-[10px] text-muted-foreground">m</span>
                </div>
              </div>

              <div>
                <label className="text-[10px] text-muted-foreground font-semibold block mb-0.5">
                  Subdivision Strategy
                </label>
                <select
                  value={rule.remainderStrategy}
                  onChange={e => setRule(r => ({ ...r, remainderStrategy: e.target.value as any }))}
                  className="h-7 w-full rounded border border-input bg-background px-1 text-[10px] font-mono"
                >
                  <option value="end_bay">Modular + End Makeup Bay</option>
                  <option value="even">Evenly Distributed Bays</option>
                </select>
              </div>
            </div>
          )}

          {/* If Mode is Multi-Side Plot Breakdown */}
          {rule.mode === "sides" && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[9px] font-mono text-muted-foreground">
                <span>Side / Segment</span>
                <span>Length (m) · Turn Angle</span>
              </div>
              {rule.sides.map((side, idx) => (
                <div key={side.id} className="flex items-center gap-1.5 bg-muted/40 p-1.5 rounded border border-border/70 text-[10px]">
                  <span className="w-5 text-center font-mono font-bold text-muted-foreground">{idx + 1}</span>
                  <input
                    type="text"
                    value={side.name}
                    onChange={e => {
                      const updated = [...rule.sides];
                      updated[idx]!.name = e.target.value;
                      setRule(r => ({ ...r, sides: updated }));
                    }}
                    className="h-6 w-24 rounded border border-input bg-background px-1.5 font-medium text-[10px]"
                  />
                  <div className="flex items-center gap-0.5">
                    <input
                      type="number"
                      min={1}
                      max={1000}
                      value={side.lengthM}
                      onChange={e => {
                        const updated = [...rule.sides];
                        updated[idx]!.lengthM = Math.max(1, Number(e.target.value));
                        setRule(r => ({ ...r, sides: updated }));
                      }}
                      className="h-6 w-14 rounded border border-input bg-background px-1 text-center font-mono font-bold text-[10px]"
                    />
                    <span className="font-mono text-[8.5px] text-muted-foreground">m</span>
                  </div>
                  <div className="flex items-center gap-0.5" title="Turn Angle to Next Side (e.g. 90° corner)">
                    <CornerDownRight className="size-3 text-muted-foreground shrink-0" />
                    <select
                      value={side.turnAngle}
                      onChange={e => {
                        const updated = [...rule.sides];
                        updated[idx]!.turnAngle = Number(e.target.value);
                        setRule(r => ({ ...r, sides: updated }));
                      }}
                      className="h-6 rounded border border-input bg-background px-1 text-[9px] font-mono"
                    >
                      <option value={0}>0° (Straight)</option>
                      <option value={90}>+90° (Corner)</option>
                      <option value={-90}>-90° (Corner)</option>
                      <option value={45}>+45°</option>
                      <option value={17}>+17°</option>
                      <option value={80}>+80°</option>
                    </select>
                  </div>
                  {rule.sides.length > 1 && (
                    <Button
                      size="icon"
                      variant="ghost"
                      className="size-6 text-muted-foreground hover:text-red-500 cursor-pointer ml-auto"
                      onClick={() => {
                        setRule(r => ({ ...r, sides: r.sides.filter((_, i) => i !== idx) }));
                      }}
                      title="Delete Side"
                    >
                      <Trash2 className="size-3" />
                    </Button>
                  )}
                </div>
              ))}

              <Button
                size="sm"
                variant="outline"
                className="h-6 text-[9.5px] gap-1 font-semibold w-full border-dashed"
                onClick={() => {
                  const nextNum = rule.sides.length + 1;
                  const nextSide: SideSegment = {
                    id: `s-${Date.now()}`,
                    name: `Side ${String.fromCharCode(64 + nextNum)}`,
                    lengthM: 80,
                    turnAngle: 90,
                    modularSpanM: rule.globalModularSpanM,
                  };
                  setRule(r => ({ ...r, sides: [...r.sides, nextSide] }));
                }}
              >
                <Plus className="size-3" /> Add Plot Side
              </Button>
            </div>
          )}

          {/* Modular Bay Rule Selector (3m vs 5m vs 6.82m) */}
          <div className="pt-2 border-t border-border/70 space-y-1.5">
            <label className="text-[10px] text-muted-foreground font-semibold flex items-center justify-between">
              <span>Standard Slab Modular Span Rule:</span>
              <span className="font-mono text-primary font-bold">{rule.globalModularSpanM}m Bays</span>
            </label>
            <div className="grid grid-cols-3 gap-1 text-[10px]">
              {[
                { label: "3.0m Slabs", val: 3.0, desc: "Solid Modular Planks" },
                { label: "5.0m Slabs", val: 5.0, desc: "Modular HCS Panels" },
                { label: "6.82m Slabs", val: 6.82, desc: "VME Long Span HCS" },
              ].map(opt => (
                <button
                  key={opt.val}
                  type="button"
                  onClick={() => handleSpanChange(opt.val)}
                  className={cn(
                    "flex flex-col items-center justify-center p-1.5 rounded border text-center transition-all cursor-pointer",
                    rule.globalModularSpanM === opt.val
                      ? "border-primary bg-primary/10 text-primary font-bold shadow-xs"
                      : "border-border bg-background text-muted-foreground hover:border-primary/40 hover:text-foreground"
                  )}
                >
                  <span className="text-[10.5px]">{opt.label}</span>
                  <span className="text-[7.5px] text-muted-foreground opacity-80">{opt.desc}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Section 2: Standard Product Type Allocators */}
        <div className="rounded-lg border border-border p-2.5 bg-background space-y-2.5">
          <div className="flex items-center justify-between text-primary font-bold text-[11px]">
            <span className="flex items-center gap-1.5">
              <Box className="size-3.5" /> 2. Component Standard Products Selection
            </span>
          </div>

          {/* 1. Footing Type */}
          <div className="space-y-1">
            <div className="flex items-center justify-between text-[10px]">
              <label className="font-semibold text-foreground">Footing / Foundation Type</label>
              <span className="font-mono text-[8px] text-primary">PF-2500 Standard</span>
            </div>
            <select
              value={rule.footingProductId}
              onChange={e => setRule(r => ({ ...r, footingProductId: e.target.value }))}
              className="h-7 w-full rounded border border-input bg-background px-1.5 text-[10px] font-mono text-foreground"
            >
              {STANDARD_WALL_PRODUCTS.filter(p => p.category === "footing").map(p => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.length}×{p.thickness}×{p.height}mm, {p.grade})
                </option>
              ))}
            </select>
          </div>

          {/* 2. Column / Post Type & Height */}
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[10px] font-semibold text-foreground block mb-0.5">
                Column / Post Type
              </label>
              <select
                value={rule.columnProductId}
                onChange={e => setRule(r => ({ ...r, columnProductId: e.target.value }))}
                className="h-7 w-full rounded border border-input bg-background px-1 text-[9.5px] font-mono"
              >
                {STANDARD_WALL_PRODUCTS.filter(p => p.category === "post" || p.category === "corner").map(p => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.thickness}×{p.length}mm)
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-[10px] font-semibold text-foreground block mb-0.5">
                Column Height (mm)
              </label>
              <input
                type="number"
                step={50}
                min={1800}
                max={7000}
                value={rule.columnHeight}
                onChange={e => setRule(r => ({ ...r, columnHeight: Number(e.target.value) }))}
                className="h-7 w-full rounded border border-input bg-background px-2 font-mono text-xs font-bold"
              />
            </div>
          </div>

          {/* 3. Retaining Wall Option & Course */}
          <div className="rounded border border-border/80 bg-muted/20 p-2 space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-[10px] font-semibold text-foreground flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={rule.includeRetaining}
                  onChange={e => setRule(r => ({ ...r, includeRetaining: e.target.checked }))}
                  className="size-3.5 accent-primary"
                />
                <span>Include Sub-Grade Earth Retaining Wall</span>
              </label>
              <span className="font-mono text-[8px] text-muted-foreground">
                {rule.includeRetaining ? "ACTIVE" : "NONE"}
              </span>
            </div>

            {rule.includeRetaining && (
              <div className="grid grid-cols-2 gap-2 pt-1">
                <div>
                  <label className="text-[9px] text-muted-foreground block mb-0.5">Standard Retaining Unit</label>
                  <select
                    value={rule.retainingProductId}
                    onChange={e => setRule(r => ({ ...r, retainingProductId: e.target.value }))}
                    className="h-6 w-full rounded border border-input bg-background px-1 text-[9px] font-mono"
                  >
                    {STANDARD_WALL_PRODUCTS.filter(p => p.category === "retaining").map(p => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[9px] text-muted-foreground block mb-0.5">Retaining Height (mm)</label>
                  <select
                    value={rule.retainingHeight}
                    onChange={e => setRule(r => ({ ...r, retainingHeight: Number(e.target.value) }))}
                    className="h-6 w-full rounded border border-input bg-background px-1 text-[9px] font-mono"
                  >
                    <option value={1200}>1200 mm (1 Tier)</option>
                    <option value={2400}>2400 mm (2 Tiers)</option>
                  </select>
                </div>
              </div>
            )}
          </div>

          {/* 4. Wall Slabs / Panels Course & Height */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[10px]">
              <label className="font-semibold text-foreground">Standard Wall Slab Product</label>
              <span className="font-mono text-[9px] text-primary">
                {tiersPerBay} Tiers ({rule.wallHeight}mm H)
              </span>
            </div>
            <select
              value={rule.wallSlabProductId}
              onChange={e => setRule(r => ({ ...r, wallSlabProductId: e.target.value }))}
              className="h-7 w-full rounded border border-input bg-background px-1.5 text-[10px] font-mono"
            >
              {STANDARD_WALL_PRODUCTS.filter(p => p.category === "panel").map(p => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.length}×{p.height}×{p.thickness}mm)
                </option>
              ))}
            </select>
            <div className="flex items-center gap-2">
              <span className="text-[9.5px] text-muted-foreground">Wall Height:</span>
              {[1800, 2400, 3000, 3600].map(h => (
                <button
                  key={h}
                  type="button"
                  onClick={() => setRule(r => ({ ...r, wallHeight: h }))}
                  className={cn(
                    "px-2 py-0.5 rounded text-[9px] font-mono font-bold transition-colors cursor-pointer",
                    rule.wallHeight === h
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted text-muted-foreground hover:text-foreground"
                  )}
                >
                  {h}mm
                </button>
              ))}
            </div>
          </div>

          {/* 5. Coping Cap Beam Option */}
          <div className="rounded border border-border/80 bg-muted/20 p-2 space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-[10px] font-semibold text-foreground flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={rule.includeCoping}
                  onChange={e => setRule(r => ({ ...r, includeCoping: e.target.checked }))}
                  className="size-3.5 accent-primary"
                />
                <span>Include Top Weather Coping Cap Beam</span>
              </label>
              <span className="font-mono text-[8px] text-muted-foreground">
                {rule.includeCoping ? "CW CAP" : "NONE"}
              </span>
            </div>

            {rule.includeCoping && (
              <div className="pt-1">
                <select
                  value={rule.copingProductId}
                  onChange={e => setRule(r => ({ ...r, copingProductId: e.target.value }))}
                  className="h-6 w-full rounded border border-input bg-background px-1 text-[9px] font-mono"
                >
                  {STANDARD_WALL_PRODUCTS.filter(p => p.category === "coping").map(p => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.length}×{p.height}×{p.thickness}mm)
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        </div>

        {/* Section 3: Live Itemized Elements Bill Calculation */}
        <div className="rounded-lg border border-primary/40 bg-primary/[0.03] p-2.5 space-y-2">
          <div className="flex items-center justify-between text-primary font-bold text-[11px]">
            <span className="flex items-center gap-1.5">
              <Layers className="size-3.5" /> 3. Live Total Element Quantities
            </span>
            <span className="font-mono text-[9px] font-bold text-foreground">
              Total Weight: ~{totalWeightTonnes} t
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 text-[9.5px] font-mono">
            <div className="bg-background/90 p-1.5 rounded border border-border flex flex-col justify-between">
              <span className="text-muted-foreground">Total Bays:</span>
              <b className="text-foreground text-xs">{totalBays} Bays</b>
            </div>
            <div className="bg-background/90 p-1.5 rounded border border-border flex flex-col justify-between">
              <span className="text-muted-foreground">Total Footings:</span>
              <b className="text-foreground text-xs">{totalFootings} Units</b>
            </div>
            <div className="bg-background/90 p-1.5 rounded border border-border flex flex-col justify-between">
              <span className="text-muted-foreground">Total Columns:</span>
              <b className="text-foreground text-xs">{totalPosts} Posts</b>
            </div>
            <div className="bg-background/90 p-1.5 rounded border border-border flex flex-col justify-between">
              <span className="text-muted-foreground">Total Wall Slabs:</span>
              <b className="text-foreground text-xs">{totalWallSlabs} Units</b>
            </div>
            <div className="bg-background/90 p-1.5 rounded border border-border flex flex-col justify-between">
              <span className="text-muted-foreground">Retaining Panels:</span>
              <b className="text-foreground text-xs">{totalRetainingPanels} Units</b>
            </div>
            <div className="bg-background/90 p-1.5 rounded border border-border flex flex-col justify-between">
              <span className="text-muted-foreground">Coping Beams:</span>
              <b className="text-foreground text-xs">{totalCopings} Units</b>
            </div>
          </div>
        </div>
      </div>

      {/* Footer Action Bar */}
      <div className="p-2.5 border-t border-border bg-muted/40 shrink-0 flex items-center justify-between gap-2">
        <span className="text-[9px] font-mono text-muted-foreground truncate hidden sm:inline">
          Ready to generate {totalBays} bays · {(preview.totalLengthMm / 1000).toFixed(1)}m
        </span>
        <div className="flex items-center gap-1.5 ml-auto">
          {onCancel && (
            <Button size="sm" variant="outline" className="h-7 text-xs font-semibold cursor-pointer" onClick={onCancel}>
              Cancel
            </Button>
          )}
          <Button
            size="sm"
            variant="default"
            onClick={handleApply}
            className="h-7 px-3 text-xs font-bold gap-1.5 bg-primary text-primary-foreground shadow-xs cursor-pointer hover:bg-primary/90"
          >
            <Sparkles className="size-3.5" />
            <span>Finalize &amp; Update 3D Model</span>
            <ArrowRight className="size-3" />
          </Button>
        </div>
      </div>
    </div>
  );
}
