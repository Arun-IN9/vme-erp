import React, { useState, useMemo, useEffect } from "react";
import {
  X,
  Plus,
  Trash2,
  Sliders,
  Ruler,
  Check,
  RotateCcw,
  Sparkles,
  Layers,
  ArrowRight,
  Info,
  CornerDownRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  type CustomRebarShapeDef,
  type CustomSegment,
  type HookType,
  calculateCustomShapeGeometry,
  saveCustomRebarShape,
  DEFAULT_VME_CUSTOM_SHAPES,
} from "@/lib/custom-shapes-db";
import { toast } from "sonner";

export interface CustomRebarShapeEditorProps {
  isOpen: boolean;
  onClose: () => void;
  onShapeSaved?: (shape: CustomRebarShapeDef) => void;
  initialShape?: CustomRebarShapeDef | null;
}

export function CustomRebarShapeEditor({
  isOpen,
  onClose,
  onShapeSaved,
  initialShape,
}: CustomRebarShapeEditorProps) {
  const [code, setCode] = useState<string>("VME-CUSTOM-1");
  const [name, setName] = useState<string>("Custom Multi-Segment Reinforcement");
  const [dia, setDia] = useState<number>(12);
  const [bendRadiusMult, setBendRadiusMult] = useState<number>(2);
  const [startHook, setStartHook] = useState<HookType>("none");
  const [endHook, setEndHook] = useState<HookType>("none");
  const [segments, setSegments] = useState<CustomSegment[]>([
    {
      id: "s1",
      name: "A",
      type: "straight",
      length: 300,
      bendAngleToNextDeg: 90,
      bendDirection: "right",
    },
    {
      id: "s2",
      name: "B",
      type: "straight",
      length: 500,
      bendAngleToNextDeg: 90,
      bendDirection: "right",
    },
    {
      id: "s3",
      name: "C",
      type: "straight",
      length: 300,
      bendAngleToNextDeg: 0,
      bendDirection: "straight",
    },
  ]);

  // Load initial shape if provided
  useEffect(() => {
    if (initialShape) {
      setCode(initialShape.code);
      setName(initialShape.name);
      setDia(initialShape.defaultDia || 12);
      setBendRadiusMult(initialShape.innerBendRadiusMult || 2);
      setStartHook(initialShape.startHook?.type || "none");
      setEndHook(initialShape.endHook?.type || "none");
      if (initialShape.segments && initialShape.segments.length > 0) {
        setSegments(initialShape.segments);
      }
    } else {
      setCode(`VME-CUST-${Math.floor(Math.random() * 900 + 100)}`);
      setName("Custom Multi-Segment Reinforcement");
      setDia(12);
      setStartHook("none");
      setEndHook("none");
      setSegments([
        {
          id: "s1",
          name: "A",
          type: "straight",
          length: 300,
          bendAngleToNextDeg: 90,
          bendDirection: "right",
        },
        {
          id: "s2",
          name: "B",
          type: "straight",
          length: 500,
          bendAngleToNextDeg: 90,
          bendDirection: "right",
        },
        {
          id: "s3",
          name: "C",
          type: "straight",
          length: 300,
          bendAngleToNextDeg: 0,
          bendDirection: "straight",
        },
      ]);
    }
  }, [initialShape, isOpen]);

  // Assemble full shape definition
  const currentShapeDef: CustomRebarShapeDef = useMemo(
    () => ({
      id: initialShape?.id || `cust-shape-${Date.now()}`,
      code: code.trim().toUpperCase() || "CUSTOM",
      name: name.trim() || "Custom Shape",
      defaultDia: dia,
      segments,
      startHook: { type: startHook },
      endHook: { type: endHook },
      innerBendRadiusMult: bendRadiusMult,
      createdAt: initialShape?.createdAt || new Date().toISOString(),
    }),
    [initialShape, code, name, dia, segments, startHook, endHook, bendRadiusMult],
  );

  // Compute live cutting length and center-line geometry
  const calcResult = useMemo(() => {
    return calculateCustomShapeGeometry(currentShapeDef, dia);
  }, [currentShapeDef, dia]);

  // Handle add segment
  const handleAddSegment = () => {
    const nextIdx = segments.length;
    const nextLetter = String.fromCharCode(65 + nextIdx);
    const newSeg: CustomSegment = {
      id: `s-${Date.now()}-${nextIdx}`,
      name: nextLetter,
      type: "straight",
      length: 250,
      bendAngleToNextDeg: 90,
      bendDirection: "right",
    };
    // Make previous last segment turn
    setSegments((prev) => {
      const updated = [...prev];
      if (updated.length > 0) {
        updated[updated.length - 1] = {
          ...updated[updated.length - 1]!,
          bendDirection:
            updated[updated.length - 1]!.bendDirection === "straight"
              ? "right"
              : updated[updated.length - 1]!.bendDirection,
          bendAngleToNextDeg: updated[updated.length - 1]!.bendAngleToNextDeg || 90,
        };
      }
      return [...updated, newSeg];
    });
  };

  // Handle remove segment
  const handleRemoveSegment = (idx: number) => {
    if (segments.length <= 1) {
      toast.warning("A shape must have at least 1 segment.");
      return;
    }
    setSegments((prev) => {
      const updated = prev.filter((_, i) => i !== idx);
      // Re-assign segment names A, B, C...
      return updated.map((s, i) => ({
        ...s,
        name: String.fromCharCode(65 + i),
        bendDirection: i === updated.length - 1 ? "straight" : s.bendDirection,
      }));
    });
  };

  // Handle segment update
  const handleUpdateSegment = (idx: number, updates: Partial<CustomSegment>) => {
    setSegments((prev) => {
      const updated = [...prev];
      updated[idx] = { ...updated[idx]!, ...updates };
      return updated;
    });
  };

  // Apply default template
  const handleApplyTemplate = (tmpl: CustomRebarShapeDef) => {
    setCode(tmpl.code);
    setName(tmpl.name);
    setDia(tmpl.defaultDia || 12);
    setBendRadiusMult(tmpl.innerBendRadiusMult || 2);
    setStartHook(tmpl.startHook?.type || "none");
    setEndHook(tmpl.endHook?.type || "none");
    setSegments(tmpl.segments);
    toast.success(`Loaded "${tmpl.name}" template!`);
  };

  // Save handler
  const handleSave = () => {
    if (!code.trim()) {
      toast.error("Please enter a Shape Code identifier.");
      return;
    }
    saveCustomRebarShape(currentShapeDef);
    toast.success(`Custom shape "${currentShapeDef.code}" saved to library!`);
    onShapeSaved?.(currentShapeDef);
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-70 flex items-center justify-center bg-black/80 p-2 md:p-4 backdrop-blur-md animate-in fade-in duration-150">
      <div className="relative flex max-h-[94vh] w-full max-w-[1100px] flex-col rounded-2xl border border-border bg-card shadow-2xl overflow-hidden">
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-border bg-muted/40 px-6 py-3.5">
          <div className="flex items-center gap-3">
            <span className="grid size-9 place-items-center rounded-xl border border-primary/20 bg-primary/10 text-primary shadow-xs">
              <Sliders className="size-5" />
            </span>
            <div>
              <h3 className="text-base font-bold text-foreground flex items-center gap-2">
                Reinforcement Custom Shape Editor &amp; Center-Line Modeler
              </h3>
              <p className="text-xs text-muted-foreground">
                IS 2502 / BS 8666 compliant multi-segment geometry with automatic elongation
                deductions and hooks.
              </p>
            </div>
          </div>
          <Button
            variant="ghost"
            size="icon"
            onClick={onClose}
            className="size-8 rounded-lg cursor-pointer text-muted-foreground hover:text-foreground"
          >
            <X className="size-4" />
          </Button>
        </div>

        {/* Modal Body: 2 Columns */}
        <div className="flex-1 overflow-y-auto p-5 grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left Column: Shape Configurator (7 Cols) */}
          <div className="lg:col-span-7 space-y-4">
            {/* Shape Code & Name */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-muted/20 p-3 rounded-xl border border-border/70">
              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Shape Code Identifier *
                </label>
                <Input
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                  placeholder="e.g. VME-S51"
                  className="font-mono font-bold text-xs h-8 uppercase bg-background"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Description / Application
                </label>
                <Input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Special Corner Dowel"
                  className="text-xs h-8 bg-background"
                />
              </div>
            </div>

            {/* Bar Parameters: Diameter & Radius */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 bg-muted/20 p-3 rounded-xl border border-border/70">
              <div className="space-y-1">
                <label className="text-[10px] font-bold uppercase text-muted-foreground">
                  Bar Diameter
                </label>
                <select
                  value={dia}
                  onChange={(e) => setDia(Number(e.target.value))}
                  className="h-8 w-full rounded-md border border-input bg-background px-2 font-mono text-xs font-semibold cursor-pointer"
                >
                  {[8, 10, 12, 16, 20, 25, 32].map((d) => (
                    <option key={d} value={d}>
                      Ø{d} mm
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-bold uppercase text-muted-foreground">
                  Bend Radius (r)
                </label>
                <select
                  value={bendRadiusMult}
                  onChange={(e) => setBendRadiusMult(Number(e.target.value))}
                  className="h-8 w-full rounded-md border border-input bg-background px-2 font-mono text-xs cursor-pointer"
                >
                  <option value={2}>2d (Standard)</option>
                  <option value={3}>3d (Heavy Rebar)</option>
                  <option value={4}>4d (IS 456 Main)</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-bold uppercase text-muted-foreground">
                  Start Hook
                </label>
                <select
                  value={startHook}
                  onChange={(e) => setStartHook(e.target.value as HookType)}
                  className="h-8 w-full rounded-md border border-input bg-background px-1.5 font-mono text-[11px] cursor-pointer"
                >
                  <option value="none">None (Plain)</option>
                  <option value="90_bend">90° Bend (10d)</option>
                  <option value="135_hook">135° Hook (10d)</option>
                  <option value="180_hook">180° Loop (11d)</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-bold uppercase text-muted-foreground">
                  End Hook
                </label>
                <select
                  value={endHook}
                  onChange={(e) => setEndHook(e.target.value as HookType)}
                  className="h-8 w-full rounded-md border border-input bg-background px-1.5 font-mono text-[11px] cursor-pointer"
                >
                  <option value="none">None (Plain)</option>
                  <option value="90_bend">90° Bend (10d)</option>
                  <option value="135_hook">135° Hook (10d)</option>
                  <option value="180_hook">180° Loop (11d)</option>
                </select>
              </div>
            </div>

            {/* Segments Builder */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-bold text-foreground flex items-center gap-1.5">
                  <Ruler className="size-3.5 text-primary" /> Segments &amp; Bends Table (
                  {segments.length} legs)
                </label>
                <Button
                  size="sm"
                  type="button"
                  onClick={handleAddSegment}
                  className="h-7 gap-1 text-[11px] font-semibold cursor-pointer"
                >
                  <Plus className="size-3" /> Add Segment
                </Button>
              </div>

              <div className="rounded-xl border border-border overflow-hidden">
                <table className="w-full text-xs text-left">
                  <thead className="bg-muted/70 font-mono text-[10px] text-muted-foreground uppercase border-b border-border">
                    <tr>
                      <th className="py-2 px-2.5 w-12 text-center">Leg</th>
                      <th className="py-2 px-2 w-28">Type</th>
                      <th className="py-2 px-2 w-28">Length (mm)</th>
                      <th className="py-2 px-2">Bend to Next Leg</th>
                      <th className="py-2 px-2 w-28">Direction</th>
                      <th className="py-2 px-1 text-center w-10">Act</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {segments.map((seg, idx) => (
                      <tr key={seg.id} className="hover:bg-muted/20 transition-colors">
                        <td className="py-1.5 px-2.5 text-center font-mono font-bold text-primary">
                          {seg.name}
                        </td>
                        <td className="py-1.5 px-2">
                          <select
                            value={seg.type}
                            onChange={(e) =>
                              handleUpdateSegment(idx, { type: e.target.value as any })
                            }
                            className="h-7 w-26 rounded border border-input bg-background px-1.5 text-[11px] font-medium"
                          >
                            <option value="straight">Straight</option>
                            <option value="arc">Curved Arc</option>
                          </select>
                        </td>
                        <td className="py-1.5 px-2">
                          <Input
                            type="number"
                            value={seg.length}
                            onChange={(e) =>
                              handleUpdateSegment(idx, {
                                length: Math.max(10, Number(e.target.value) || 0),
                              })
                            }
                            className="h-7 w-24 font-mono text-xs font-semibold px-2"
                          />
                        </td>
                        <td className="py-1.5 px-2">
                          {idx < segments.length - 1 ? (
                            <div className="flex items-center gap-1.5">
                              <select
                                value={seg.bendAngleToNextDeg}
                                onChange={(e) =>
                                  handleUpdateSegment(idx, {
                                    bendAngleToNextDeg: Number(e.target.value),
                                  })
                                }
                                className="h-7 rounded border border-input bg-background px-1.5 font-mono text-[11px]"
                              >
                                <option value={90}>90° (Standard)</option>
                                <option value={45}>45° (Cranked)</option>
                                <option value={60}>60° (Sloped)</option>
                                <option value={135}>135° (Seismic)</option>
                                <option value={180}>180° (Hairpin)</option>
                              </select>
                            </div>
                          ) : (
                            <span className="text-[11px] text-muted-foreground italic font-mono">
                              End of bar
                            </span>
                          )}
                        </td>
                        <td className="py-1.5 px-2">
                          {idx < segments.length - 1 ? (
                            <select
                              value={seg.bendDirection}
                              onChange={(e) =>
                                handleUpdateSegment(idx, { bendDirection: e.target.value as any })
                              }
                              className="h-7 w-24 rounded border border-input bg-background px-1.5 text-[11px]"
                            >
                              <option value="right">Turn Right ↷</option>
                              <option value="left">Turn Left ↶</option>
                              <option value="straight">Straight ➔</option>
                            </select>
                          ) : (
                            <span className="text-muted-foreground text-[11px]">—</span>
                          )}
                        </td>
                        <td className="py-1.5 px-1 text-center">
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => handleRemoveSegment(idx)}
                            disabled={segments.length <= 1}
                            className="size-7 text-muted-foreground hover:text-danger cursor-pointer disabled:opacity-30"
                          >
                            <Trash2 className="size-3.5" />
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Quick Templates */}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="text-[11px] text-muted-foreground font-semibold flex items-center gap-1">
                <Sparkles className="size-3 text-primary" /> Templates:
              </span>
              {DEFAULT_VME_CUSTOM_SHAPES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => handleApplyTemplate(t)}
                  className="rounded-md border border-border bg-card px-2.5 py-1 text-[11px] font-semibold text-muted-foreground hover:text-foreground hover:border-primary/50 transition-colors cursor-pointer"
                >
                  {t.name}
                </button>
              ))}
            </div>
          </div>

          {/* Right Column: Live Center-Line Visualizer & Cutting Length Breakdown (5 Cols) */}
          <div className="lg:col-span-5 space-y-4">
            {/* Live Interactive SVG Canvas */}
            <div className="rounded-xl border border-primary/30 bg-card p-4 shadow-xs space-y-3">
              <div className="flex items-center justify-between border-b border-border pb-2">
                <span className="font-mono text-xs font-bold text-primary flex items-center gap-1.5">
                  <Layers className="size-3.5" /> Live Reinforcement Center-Line
                </span>
                <span className="font-mono text-[10px] text-muted-foreground bg-muted/60 px-2 py-0.5 rounded">
                  Ø{dia} mm · Fe500D
                </span>
              </div>

              {/* Dynamic SVG Drawing Box */}
              <div className="relative h-48 w-full rounded-lg border border-border bg-muted/20 flex items-center justify-center p-2 overflow-hidden shadow-inner">
                <svg
                  viewBox="-16 -16 132 96"
                  className="h-full w-full"
                  role="img"
                  aria-label="Custom rebar geometry"
                >
                  {/* Grid Lines */}
                  <line
                    x1="-16"
                    y1="30"
                    x2="116"
                    y2="30"
                    stroke="var(--border)"
                    strokeWidth={0.5}
                    strokeDasharray="3,3"
                    opacity={0.4}
                  />
                  <line
                    x1="50"
                    y1="-16"
                    x2="50"
                    y2="80"
                    stroke="var(--border)"
                    strokeWidth={0.5}
                    strokeDasharray="3,3"
                    opacity={0.4}
                  />

                  {/* Polyline Path */}
                  <polyline
                    points={calcResult.sketchPts.map((p) => p.join(",")).join(" ")}
                    fill="none"
                    stroke="var(--foreground)"
                    strokeWidth={3.8}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />

                  {/* Hooks if configured */}
                  {calcResult.hookLines && calcResult.hookLines.length >= 2 && (
                    <line
                      x1={calcResult.hookLines[0][0]}
                      y1={calcResult.hookLines[0][1]}
                      x2={calcResult.hookLines[1][0]}
                      y2={calcResult.hookLines[1][1]}
                      stroke="var(--primary)"
                      strokeWidth={3.5}
                      strokeLinecap="round"
                    />
                  )}

                  {/* Dimension Annotations on each leg */}
                  {calcResult.sketchLabels.map(([label, x, y], idx) => {
                    const seg = segments.find((s) => s.name === label);
                    const valText = seg ? `${label}: ${seg.length}` : label;
                    return (
                      <g key={idx} transform={`translate(${x}, ${y})`}>
                        <rect
                          x={-(valText.length * 3.3)}
                          y={-6.5}
                          width={valText.length * 6.6}
                          height={13}
                          rx={3}
                          fill="var(--card)"
                          stroke="var(--border)"
                          strokeWidth={0.8}
                          opacity={0.95}
                        />
                        <text
                          x={0}
                          y={0.5}
                          fontSize={9}
                          fontWeight={700}
                          textAnchor="middle"
                          dominantBaseline="middle"
                          fill="var(--primary)"
                          fontFamily="monospace, sans-serif"
                        >
                          {valText}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>

              {/* Cutting Length Engineering Formula Box */}
              <div className="rounded-xl border border-primary/20 bg-primary/5 p-3.5 space-y-2.5 font-mono text-xs">
                <div className="flex items-center justify-between border-b border-primary/15 pb-2">
                  <span className="text-muted-foreground uppercase text-[10px] font-bold">
                    Cutting Length Formula
                  </span>
                  <span className="font-mono text-base font-extrabold text-primary">
                    {calcResult.netCuttingLength.toLocaleString("en-IN")} mm
                  </span>
                </div>

                <div className="space-y-1.5 text-[11px]">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Sum of Segments:</span>
                    <span className="font-semibold text-foreground">
                      {calcResult.grossSegmentsLength} mm
                    </span>
                  </div>
                  {calcResult.hooksLength > 0 && (
                    <div className="flex justify-between text-success">
                      <span>+ Hooks Allowance:</span>
                      <span className="font-semibold">+{calcResult.hooksLength} mm</span>
                    </div>
                  )}
                  <div className="flex justify-between text-amber-600 dark:text-amber-400">
                    <span>− Bend Deductions ({calcResult.bendDetails.length} bends):</span>
                    <span className="font-semibold">−{calcResult.totalBendDeduction} mm</span>
                  </div>
                  <div className="flex justify-between border-t border-border pt-1 font-bold text-foreground">
                    <span>Net Cutting Length:</span>
                    <span className="text-primary">{calcResult.netCuttingLength} mm</span>
                  </div>
                </div>

                {/* Individual Bend Deductions Breakdown */}
                {calcResult.bendDetails.length > 0 && (
                  <div className="pt-1.5 border-t border-border/80 text-[10px] space-y-0.5 text-muted-foreground">
                    <span className="font-semibold text-foreground uppercase block text-[9px]">
                      IS 2502 Bend Deduction Breakdown:
                    </span>
                    {calcResult.bendDetails.map((b, i) => (
                      <div key={i} className="flex justify-between">
                        <span>{b.description}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Unit Weight Card */}
              <div className="grid grid-cols-2 gap-2 text-xs font-mono bg-muted/30 p-2.5 rounded-lg border border-border">
                <div>
                  <span className="text-[10px] text-muted-foreground uppercase block">
                    Unit Weight
                  </span>
                  <span className="font-bold text-foreground">
                    {calcResult.unitWeightKgPerM} kg/m
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-muted-foreground uppercase block">
                    Bar Weight
                  </span>
                  <span className="font-bold text-primary">{calcResult.totalBarWeightKg} kg</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="flex items-center justify-between border-t border-border bg-muted/30 px-6 py-3">
          <Button variant="outline" size="sm" onClick={onClose} className="cursor-pointer">
            Cancel
          </Button>

          <Button
            size="sm"
            onClick={handleSave}
            className="gap-1.5 font-semibold bg-primary text-primary-foreground shadow-xs cursor-pointer"
          >
            <Check className="size-4" /> Save Shape &amp; Apply to Library
          </Button>
        </div>
      </div>
    </div>
  );
}
