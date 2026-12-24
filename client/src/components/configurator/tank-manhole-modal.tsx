import { useState, useEffect, useMemo, useRef } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  CircleDot,
  Plus,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Move,
  RotateCcw,
  Sparkles,
  Maximize2,
  Box,
  Layers,
  Info,
} from "lucide-react";
import { cn } from "@/lib/utils";

export interface ManholeOpening {
  id: string;
  name: string;
  sizeL: number; // Length in mm (along X)
  sizeW: number; // Width in mm (along Y)
  shape: "square" | "circle";
  x: number;     // Absolute X coordinate from rx0 in mm
  y: number;     // Absolute Y coordinate from ry0 in mm
  coverType: "precast" | "cast_iron" | "frp";
}

interface TankManholeModalProps {
  isOpen: boolean;
  onClose: () => void;
  tankL: number;
  tankW: number;
  tankH: number;
  wallT: number;
  /** Short-wall (end) thickness when it differs from wallT — PT 15/21/25 KL: 150 */
  endT?: number;
  roofProjL?: number;
  roofProjW?: number;
  partitionsCount: number;
  partitionThickness?: number;
  manholes: ManholeOpening[];
  onSave: (manholes: ManholeOpening[]) => void;
}

export function TankManholeModal({
  isOpen,
  onClose,
  tankL,
  tankW,
  tankH,
  wallT,
  endT,
  roofProjL = 0,
  roofProjW = 0,
  partitionsCount = 0,
  partitionThickness = 150,
  manholes: initialManholes,
  onSave,
}: TankManholeModalProps) {
  // Dimensions
  const L = tankL || 3500;
  const W = tankW || 2500;
  const H = tankH || 3000;
  const t = wallT || 125;
  const tE = endT || t;
  const Lr = L + 2 * (tE + roofProjL);
  const Wr = W + 2 * (t + roofProjW);
  const rx0 = -tE - roofProjL;
  const ry0 = -t - roofProjW;
  const rx1 = rx0 + Lr;
  const ry1 = ry0 + Wr;

  const [manholes, setManholes] = useState<ManholeOpening[]>([]);
  const [selectedMhId, setSelectedMhId] = useState<string | null>(null);

  // Compute partition wall positions along X
  const partitionPositions = useMemo(() => {
    if (partitionsCount <= 0) return [];
    const positions: { idx: number; x0: number; x1: number }[] = [];
    const chamberWidth = (L - partitionsCount * partitionThickness) / (partitionsCount + 1);
    for (let i = 0; i < partitionsCount; i++) {
      const px = chamberWidth * (i + 1) + i * partitionThickness;
      positions.push({
        idx: i + 1,
        x0: px,
        x1: px + partitionThickness,
      });
    }
    return positions;
  }, [L, partitionsCount, partitionThickness]);

  // Compute chambers
  const chambers = useMemo(() => {
    if (partitionPositions.length === 0) {
      return [{ idx: 1, name: "Chamber 1 (Full Tank)", x0: 0, x1: L }];
    }
    const list = [];
    let prevX = 0;
    partitionPositions.forEach((p, idx) => {
      list.push({
        idx: idx + 1,
        name: `Chamber ${idx + 1}`,
        x0: prevX,
        x1: p.x0,
      });
      prevX = p.x1;
    });
    list.push({
      idx: partitionPositions.length + 1,
      name: `Chamber ${partitionPositions.length + 1}`,
      x0: prevX,
      x1: L,
    });
    return list;
  }, [partitionPositions, L]);

  // Sync state on open
  useEffect(() => {
    if (isOpen) {
      if (initialManholes && initialManholes.length > 0) {
        setManholes(JSON.parse(JSON.stringify(initialManholes)));
        setSelectedMhId(initialManholes[0]?.id || null);
      } else {
        // Generate default single manhole at standard position
        const defaultSize = 600;
        // PT (end walls thicker than the side walls): 350 / 350 as on the client SS-02(M); monolithic keeps 400 / 400
        const setback = endT && endT !== t ? 350 : 400;
        const defaultX = rx1 - setback - defaultSize;
        const defaultY = ry0 + setback;
        const defaultMh: ManholeOpening = {
          id: "MH-01",
          name: "Manhole 1",
          sizeL: defaultSize,
          sizeW: defaultSize,
          shape: "square",
          x: defaultX,
          y: defaultY,
          coverType: "precast",
        };
        setManholes([defaultMh]);
        setSelectedMhId("MH-01");
      }
    }
  }, [isOpen, initialManholes, rx1, ry0]);

  // Helper to determine which chamber an opening sits in
  const getChamberForOpening = (mh: ManholeOpening) => {
    const midX = mh.x + mh.sizeL / 2;
    const match = chambers.find(c => midX >= c.x0 && midX <= c.x1);
    return match ? match.name : "Center / Wall";
  };

  // Helper to check clashes
  const checkClash = (mh: ManholeOpening) => {
    // 1. Check roof boundaries (allow at least 50mm cover from outer roof edge)
    const outOfBounds =
      mh.x < rx0 + 50 ||
      mh.x + mh.sizeL > rx1 - 50 ||
      mh.y < ry0 + 50 ||
      mh.y + mh.sizeW > ry1 - 50;

    // 2. Check collision with partition walls
    const clashesPartition = partitionPositions.some(
      p => mh.x + mh.sizeL > p.x0 && mh.x < p.x1
    );

    return {
      isValid: !outOfBounds && !clashesPartition,
      outOfBounds,
      clashesPartition,
    };
  };

  // Auto-Distribute 1 Manhole per Chamber
  const handleAutoDistributeChambers = () => {
    const defaultSize = 600;
    const newMhs: ManholeOpening[] = chambers.map((ch, idx) => {
      const chW = ch.x1 - ch.x0;
      const posX = ch.x0 + (chW - defaultSize) / 2;
      const posY = (W - defaultSize) / 2;
      return {
        id: `MH-0${idx + 1}`,
        name: `Manhole ${idx + 1} (${ch.name})`,
        sizeL: defaultSize,
        sizeW: defaultSize,
        shape: "square",
        x: Math.round(posX),
        y: Math.round(posY),
        coverType: "precast",
      };
    });
    setManholes(newMhs);
    setSelectedMhId(newMhs[0]?.id || null);
  };

  // Add Manhole
  const handleAddManhole = () => {
    const defaultSize = 600;
    const newIdx = manholes.length + 1;
    // Suggest position
    const nextChamber = chambers[(newIdx - 1) % chambers.length] || chambers[0];
    const chW = nextChamber.x1 - nextChamber.x0;
    const posX = nextChamber.x0 + (chW - defaultSize) / 2;
    const posY = (W - defaultSize) / 2;

    const newMh: ManholeOpening = {
      id: `MH-0${newIdx}`,
      name: `Manhole ${newIdx}`,
      sizeL: defaultSize,
      sizeW: defaultSize,
      shape: "square",
      x: Math.round(posX),
      y: Math.round(posY),
      coverType: "precast",
    };
    setManholes(prev => [...prev, newMh]);
    setSelectedMhId(newMh.id);
  };

  // Delete Manhole
  const handleDeleteManhole = (id: string) => {
    if (manholes.length <= 1) return;
    setManholes(prev => prev.filter(m => m.id !== id));
    if (selectedMhId === id) {
      setSelectedMhId(manholes.find(m => m.id !== id)?.id || null);
    }
  };

  // Update specific field
  const updateManhole = (id: string, patch: Partial<ManholeOpening>) => {
    setManholes(prev =>
      prev.map(m => (m.id === id ? { ...m, ...patch } : m))
    );
  };

  // Save and close
  const handleSave = () => {
    onSave(manholes);
    onClose();
  };

  // SVG Coordinate mapping
  // Map world [rx0, rx1] -> SVG X [padding, svgW - padding]
  // Map world [ry0, ry1] -> SVG Y [padding, svgH - padding]
  const svgPad = 50;
  const svgW = 600;
  const svgH = Math.max(260, Math.round((Wr / Lr) * (svgW - 2 * svgPad) + 2 * svgPad));
  const scale = (svgW - 2 * svgPad) / Lr;

  const toSvgX = (worldX: number) => svgPad + (worldX - rx0) * scale;
  const toSvgY = (worldY: number) => svgH - svgPad - (worldY - ry0) * scale; // invert Y for standard top view

  return (
    <Dialog open={isOpen} onOpenChange={open => !open && onClose()}>
      <DialogContent className="max-w-4xl max-h-[92vh] overflow-y-auto p-0 gap-0 border-border bg-card">
        {/* Header */}
        <div className="border-b border-border p-4 bg-muted/20">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="grid size-9 place-items-center rounded-xl bg-primary/10 text-primary">
                <CircleDot className="size-5" />
              </span>
              <div>
                <DialogTitle className="text-base font-bold text-foreground flex items-center gap-2">
                  <span>Tank Manhole Openings &amp; Placement</span>
                  <Badge variant="outline" className="font-mono text-[10px] border-primary/30 text-primary bg-primary/5">
                    {manholes.length} Opening{manholes.length > 1 ? "s" : ""}
                  </Badge>
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground">
                  Specify exact dimensions (mm) and coordinates for single or multiple roof slab openings.
                </DialogDescription>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleAutoDistributeChambers}
                className="h-7 text-xs font-semibold gap-1.5 border-primary/40 text-primary hover:bg-primary/5 cursor-pointer"
                title="Automatically centers 1 manhole inside each partition chamber"
              >
                <Sparkles className="size-3.5" />
                <span>Auto-Center in Chambers</span>
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={handleAddManhole}
                className="h-7 text-xs font-semibold gap-1 bg-primary text-primary-foreground cursor-pointer"
              >
                <Plus className="size-3.5" />
                <span>Add Opening</span>
              </Button>
            </div>
          </div>

          {/* Quick Context Strip */}
          <div className="mt-3 flex flex-wrap items-center gap-2 text-[10.5px] font-mono text-muted-foreground border-t border-border/60 pt-2">
            <span>Clear Size: <b className="text-foreground">{L} × {W} × {H}mm</b></span>
            <span>·</span>
            <span>Roof Slab: <b className="text-foreground">{Lr} × {Wr}mm</b></span>
            <span>·</span>
            <span>Partitions: <b className="text-foreground">{partitionsCount} ({chambers.length} Chambers)</b></span>
          </div>
        </div>

        {/* Content Body */}
        <div className="p-4 space-y-4">
          {/* 1. 2D Interactive Roof Slab Canvas Preview */}
          <div className="rounded-xl border border-border bg-slate-950 p-3 shadow-inner relative overflow-hidden">
            <div className="flex items-center justify-between mb-1.5 text-xs text-slate-300 font-mono">
              <span className="flex items-center gap-1.5">
                <Box className="size-3.5 text-primary" /> 2D Roof Slab Plan View (Top-Down Projection)
              </span>
              <span className="text-[10px] text-slate-400">
                Click any opening below to inspect and position
              </span>
            </div>

            <svg
              viewBox={`0 0 ${svgW} ${svgH}`}
              className="w-full h-auto max-h-[300px] select-none rounded bg-slate-900 border border-slate-800"
            >
              {/* Grid pattern */}
              <defs>
                <pattern id="tankGrid" width="20" height="20" patternUnits="userSpaceOnUse">
                  <path d="M 20 0 L 0 0 0 20" fill="none" stroke="#334155" strokeWidth="0.5" strokeOpacity="0.4" />
                </pattern>
                <pattern id="manholeHatch" width="8" height="8" patternTransform="rotate(45 0 0)" patternUnits="userSpaceOnUse">
                  <line x1="0" y1="0" x2="0" y2="8" stroke="#10b981" strokeWidth="1.5" />
                </pattern>
              </defs>
              <rect x="0" y="0" width={svgW} height={svgH} fill="url(#tankGrid)" />

              {/* Roof Outer Slab */}
              <rect
                x={toSvgX(rx0)}
                y={toSvgY(ry1)}
                width={Lr * scale}
                height={Wr * scale}
                fill="#1e293b"
                stroke="#64748b"
                strokeWidth="1.5"
                rx="2"
              />
              <text
                x={toSvgX(rx0) + 8}
                y={toSvgY(ry1) + 14}
                fill="#94a3b8"
                fontSize="9"
                fontFamily="monospace"
              >
                Roof Slab {Lr} × {Wr}mm
              </text>

              {/* Tank Inner Wall Clear Area */}
              <rect
                x={toSvgX(0)}
                y={toSvgY(W)}
                width={L * scale}
                height={W * scale}
                fill="#0f172a"
                stroke="#38bdf8"
                strokeWidth="1"
                strokeDasharray="4 2"
              />

              {/* Partition Walls */}
              {partitionPositions.map(p => (
                <g key={p.idx}>
                  <rect
                    x={toSvgX(p.x0)}
                    y={toSvgY(W)}
                    width={partitionThickness * scale}
                    height={W * scale}
                    fill="#475569"
                    stroke="#cbd5e1"
                    strokeWidth="1"
                  />
                  <text
                    x={toSvgX(p.x0) + (partitionThickness * scale) / 2}
                    y={toSvgY(W / 2)}
                    fill="#e2e8f0"
                    fontSize="8"
                    fontFamily="monospace"
                    textAnchor="middle"
                    transform={`rotate(-90 ${toSvgX(p.x0) + (partitionThickness * scale) / 2} ${toSvgY(W / 2)})`}
                  >
                    Partition #{p.idx} ({partitionThickness}mm)
                  </text>
                </g>
              ))}

              {/* Chamber Labels */}
              {chambers.map(ch => {
                const chMidX = toSvgX((ch.x0 + ch.x1) / 2);
                const chMidY = toSvgY(W / 2);
                return (
                  <text
                    key={ch.idx}
                    x={chMidX}
                    y={toSvgY(W) + 20}
                    fill="#64748b"
                    fontSize="10"
                    fontWeight="bold"
                    fontFamily="monospace"
                    textAnchor="middle"
                  >
                    {ch.name}
                  </text>
                );
              })}

              {/* Manhole Openings */}
              {manholes.map((mh, idx) => {
                const isSelected = selectedMhId === mh.id;
                const { isValid, outOfBounds, clashesPartition } = checkClash(mh);
                const svgX = toSvgX(mh.x);
                const svgY = toSvgY(mh.y + mh.sizeW);
                const svgMhW = mh.sizeL * scale;
                const svgMhH = mh.sizeW * scale;

                return (
                  <g
                    key={mh.id}
                    onClick={() => setSelectedMhId(mh.id)}
                    className="cursor-pointer transition-transform hover:opacity-90"
                  >
                    {/* Opening Rectangle */}
                    <rect
                      x={svgX}
                      y={svgY}
                      width={svgMhW}
                      height={svgMhH}
                      fill={isSelected ? "#10b98133" : "#0284c733"}
                      stroke={!isValid ? "#ef4444" : isSelected ? "#10b981" : "#38bdf8"}
                      strokeWidth={isSelected ? "2" : "1.5"}
                      rx={mh.shape === "circle" ? svgMhW / 2 : 2}
                    />
                    {/* Crosshair */}
                    <line
                      x1={svgX}
                      y1={svgY + svgMhH / 2}
                      x2={svgX + svgMhW}
                      y2={svgY + svgMhH / 2}
                      stroke={!isValid ? "#ef4444" : isSelected ? "#10b981" : "#38bdf8"}
                      strokeWidth="0.8"
                      strokeDasharray="2 2"
                    />
                    <line
                      x1={svgX + svgMhW / 2}
                      y1={svgY}
                      x2={svgX + svgMhW / 2}
                      y2={svgY + svgMhH}
                      stroke={!isValid ? "#ef4444" : isSelected ? "#10b981" : "#38bdf8"}
                      strokeWidth="0.8"
                      strokeDasharray="2 2"
                    />

                    {/* Label Badge */}
                    <rect
                      x={svgX + svgMhW / 2 - 18}
                      y={svgY + svgMhH / 2 - 8}
                      width="36"
                      height="16"
                      rx="3"
                      fill="#0f172a"
                      stroke={!isValid ? "#ef4444" : isSelected ? "#10b981" : "#38bdf8"}
                      strokeWidth="0.8"
                    />
                    <text
                      x={svgX + svgMhW / 2}
                      y={svgY + svgMhH / 2 + 3}
                      fill={!isValid ? "#f87171" : isSelected ? "#34d399" : "#7dd3fc"}
                      fontSize="9"
                      fontFamily="monospace"
                      fontWeight="bold"
                      textAnchor="middle"
                    >
                      {mh.id}
                    </text>

                    {/* Dimension Callout */}
                    <text
                      x={svgX + svgMhW / 2}
                      y={svgY + svgMhH + 12}
                      fill="#94a3b8"
                      fontSize="7.5"
                      fontFamily="monospace"
                      textAnchor="middle"
                    >
                      {mh.sizeL}×{mh.sizeW}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>

          {/* 2. Openings Itemized Configuration List */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold text-foreground uppercase tracking-wider flex items-center gap-1.5">
                <Layers className="size-3.5 text-primary" /> Manhole Openings List ({manholes.length})
              </h4>
              <span className="text-[11px] text-muted-foreground">
                All coordinates are in millimeters relative to the roof slab.
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {manholes.map((mh, idx) => {
                const isSelected = selectedMhId === mh.id;
                const { isValid, outOfBounds, clashesPartition } = checkClash(mh);
                const chamberName = getChamberForOpening(mh);

                return (
                  <div
                    key={mh.id}
                    onClick={() => setSelectedMhId(mh.id)}
                    className={cn(
                      "rounded-lg border p-3 space-y-2.5 transition-all cursor-pointer",
                      isSelected
                        ? "border-primary bg-primary/5 shadow-xs"
                        : "border-border bg-card hover:border-border/80"
                    )}
                  >
                    {/* Header of Item */}
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-bold text-primary bg-primary/10 px-1.5 py-0.5 rounded">
                          {mh.id}
                        </span>
                        <input
                          type="text"
                          value={mh.name}
                          onChange={e => updateManhole(mh.id, { name: e.target.value })}
                          className="font-semibold text-xs text-foreground bg-transparent border-b border-dashed border-border focus:border-primary focus:outline-none px-1"
                        />
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Badge variant="outline" className="text-[9.5px] font-mono">
                          {chamberName}
                        </Badge>
                        {manholes.length > 1 && (
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            onClick={e => {
                              e.stopPropagation();
                              handleDeleteManhole(mh.id);
                            }}
                            className="size-6 text-muted-foreground hover:text-danger hover:bg-danger/10"
                            title="Remove Opening"
                          >
                            <Trash2 className="size-3" />
                          </Button>
                        )}
                      </div>
                    </div>

                    {/* Dimension Controls */}
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div>
                        <Label className="text-[10.5px] text-muted-foreground block mb-1">
                          Opening Length (mm)
                        </Label>
                        <Input
                          type="number"
                          step={50}
                          min={300}
                          max={1500}
                          value={mh.sizeL}
                          onChange={e => updateManhole(mh.id, { sizeL: Number(e.target.value) || 600 })}
                          className="h-7 text-xs font-mono"
                        />
                      </div>
                      <div>
                        <Label className="text-[10.5px] text-muted-foreground block mb-1">
                          Opening Width (mm)
                        </Label>
                        <Input
                          type="number"
                          step={50}
                          min={300}
                          max={1500}
                          value={mh.sizeW}
                          onChange={e => updateManhole(mh.id, { sizeW: Number(e.target.value) || 600 })}
                          className="h-7 text-xs font-mono"
                        />
                      </div>
                    </div>

                    {/* Placement Coordinates */}
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div>
                        <Label className="text-[10.5px] text-muted-foreground block mb-1">
                          Offset X (from Left, mm)
                        </Label>
                        <Input
                          type="number"
                          step={50}
                          value={Math.round(mh.x)}
                          onChange={e => updateManhole(mh.id, { x: Number(e.target.value) || 0 })}
                          className="h-7 text-xs font-mono"
                        />
                      </div>
                      <div>
                        <Label className="text-[10.5px] text-muted-foreground block mb-1">
                          Offset Y (from Front, mm)
                        </Label>
                        <Input
                          type="number"
                          step={50}
                          value={Math.round(mh.y)}
                          onChange={e => updateManhole(mh.id, { y: Number(e.target.value) || 0 })}
                          className="h-7 text-xs font-mono"
                        />
                      </div>
                    </div>

                    {/* Shape & Cover Type */}
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div>
                        <Label className="text-[10.5px] text-muted-foreground block mb-1">
                          Shape
                        </Label>
                        <select
                          value={mh.shape}
                          onChange={e => updateManhole(mh.id, { shape: e.target.value as any })}
                          className="h-7 w-full rounded-md border border-input bg-background px-2 font-mono text-[11px]"
                        >
                          <option value="square">Square / Rectangular</option>
                          <option value="circle">Circular / Round</option>
                        </select>
                      </div>
                      <div>
                        <Label className="text-[10.5px] text-muted-foreground block mb-1">
                          Cover Slab Type
                        </Label>
                        <select
                          value={mh.coverType}
                          onChange={e => updateManhole(mh.id, { coverType: e.target.value as any })}
                          className="h-7 w-full rounded-md border border-input bg-background px-2 font-mono text-[11px]"
                        >
                          <option value="precast">Precast Concrete (75mm)</option>
                          <option value="cast_iron">Heavy Duty Cast Iron</option>
                          <option value="frp">FRP Composite</option>
                        </select>
                      </div>
                    </div>

                    {/* Validation Status Indicator */}
                    <div className="pt-1 border-t border-border/50 flex items-center justify-between text-[10.5px]">
                      {isValid ? (
                        <span className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
                          <CheckCircle2 className="size-3" /> Position verified inside roof slab
                        </span>
                      ) : (
                        <span className="flex items-center gap-1 text-danger font-medium">
                          <AlertTriangle className="size-3" />
                          {outOfBounds ? "Clashing: outside roof edges" : "Clashing: overlaps partition wall"}
                        </span>
                      )}
                      <span className="font-mono text-muted-foreground">
                        Pos: ({Math.round(mh.x)}, {Math.round(mh.y)})
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Footer */}
        <DialogFooter className="p-3 border-t border-border bg-muted/20 flex flex-row justify-between items-center sm:justify-between">
          <div className="text-[11px] text-muted-foreground font-mono">
            Total {manholes.length} Opening{manholes.length > 1 ? "s" : ""} on {Lr} × {Wr}mm Roof Slab
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onClose}
              className="h-8 text-xs font-semibold cursor-pointer"
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handleSave}
              className="h-8 text-xs font-bold gap-1.5 bg-primary text-primary-foreground cursor-pointer shadow-xs"
            >
              <CheckCircle2 className="size-3.5" />
              <span>Apply &amp; Save Openings</span>
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
