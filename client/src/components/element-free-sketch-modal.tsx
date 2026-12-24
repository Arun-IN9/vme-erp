import React, { useState, useMemo, useRef, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Circle,
  Square,
  Move,
  Trash2,
  Plus,
  Check,
  Table,
  Ruler,
  AlertCircle,
  PenTool,
  Scissors,
  FileCode,
  CheckCircle2,
  Box,
  Copy,
  AlertTriangle,
  RotateCw,
  X,
  Layers,
  Eye,
  FileText,
  Upload,
  Minus,
  Zap,
  ChevronDown,
  Download,
  ExternalLink,
} from "lucide-react";
import {
  type ElementHole,
  type CalculatedElementBBS,
  calculateElementBBSWithHoles,
  PENETRATION_PRESETS,
} from "@/lib/element-sketch-bbs";
import { parseDxfContent, type ExtractedCadData, type CadEntity2D } from "@/lib/importers/dxf-parser";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

// High-visibility crisp Fountain Pen Cursor with hotspot at tip (2, 22)
const PEN_CURSOR_DATA = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='28' height='28' viewBox='0 0 24 24' fill='none' stroke='%23ea580c' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M12 19l7-7 3 3-7 7-3-3z'/%3E%3Cpath d='M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z'/%3E%3Cpath d='M2 2l7.586 7.586'/%3E%3Ccircle cx='11' cy='11' r='2' fill='%23ea580c'/%3E%3C/svg%3E") 2 22, crosshair`;

export interface AvailableElementOption {
  mark: string;
  name: string;
  length: number;    // mm
  height: number;   // mm
  thickness: number; // mm
  category?: string;
}

export interface ElementFreeSketchModalProps {
  isOpen: boolean;
  onClose: () => void;
  element: {
    mark: string;
    name?: string;
    length: number;    // mm (e.g. 2750)
    width?: number;    // mm (e.g. 125 for wall, 2500 for slab)
    height?: number;   // mm (e.g. 3130 for wall, 150 for slab)
    thickness: number; // mm (e.g. 125 for wall, 150 for slab)
    grade?: string;
    category?: string;
  };
  availableElements?: AvailableElementOption[];
  initialHoles?: ElementHole[];
  initialCustomSpecs?: string[];
  initialTab?: "draw" | "cad" | "bbs";
  onApplyHoles: (
    holes: ElementHole[],
    calculatedBBS: CalculatedElementBBS,
    customSpecs?: string[],
    dynamicDims?: {
      length?: number; width?: number; height?: number; thickness?: number;
      /** How much the user changed the piece size in the editor (piece length, piece height/plan width, thickness). */
      deltaLength?: number; deltaHeight?: number; deltaThickness?: number;
    },
    customMeta?: {
      targetGroup?: string;
      isCustom?: boolean;
      cadFileName?: string;
      customBars?: any[];
      customSteelKg?: number;
      customVolumeM3?: number;
    }
  ) => void;
}

export type RuleIssue = {
  id: string | null;
  level: "ok" | "warn" | "error" | "approved";
  msg: string;
};

// VME Product Configuration Rules
const CFG: Record<string, {
  name: string;
  prefix: string;
  minEdge: number;
  minGap: number;
  maxFrac: number;
}> = {
  tank: { name: "Tank", prefix: "TK", minEdge: 150, minGap: 150, maxFrac: 0.25 },
  wall: { name: "Compound Wall", prefix: "CW", minEdge: 75, minGap: 75, maxFrac: 0.40 },
  drain: { name: "Drain", prefix: "DR", minEdge: 100, minGap: 100, maxFrac: 0.30 },
  general: { name: "Precast Unit", prefix: "PC", minEdge: 100, minGap: 100, maxFrac: 0.30 },
};

// Math Helpers from VME Engine
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const fmt = (v: number) => String(Math.round(v * 10) / 10);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// Helper for sticking edge notches and angled corner cuts to borders
function stickHole(o: ElementHole, fw: number, fh: number) {
  const w = o.width || 300;
  const h = o.height || 200;
  if (o.type === "cut") {
    o.x = (o.corner === "tl" || o.corner === "bl") ? 0 : fw - w;
    o.y = (o.corner === "bl" || o.corner === "br") ? 0 : fh - h;
    return;
  }
  if (o.edge === "top") o.y = fh - h;
  else if (o.edge === "bottom") o.y = 0;
  else if (o.edge === "left") o.x = 0;
  else if (o.edge === "right") o.x = fw - w;
}

// Bounding box for any opening type
function holeBounds(o: ElementHole) {
  const w = o.width || (o.dia || 160);
  const h = o.height || (o.dia || 160);
  return {
    x0: o.x,
    y0: o.y,
    x1: o.x + w,
    y1: o.y + h,
    cx: o.x + w / 2,
    cy: o.y + h / 2,
    w,
    h,
  };
}

// Corner Cut Triangle Points in Face Coordinates (origin at bottom-left)
function triPts(o: ElementHole): [number, number][] {
  const c = o.corner || "br";
  const w = o.width || 300;
  const h = o.height || Math.round(w * Math.tan(((o.angle || 65) * Math.PI) / 180));
  const x = o.x;
  const y = o.y;

  if (c === "bl") {
    return [[x, y], [x + w, y], [x, y + h]];
  }
  if (c === "br") {
    return [[x + w, y], [x, y], [x + w, y + h]];
  }
  if (c === "tl") {
    return [[x, y + h], [x + w, y + h], [x, y]];
  }
  // tr
  return [[x + w, y + h], [x, y + h], [x + w, y]];
}

// Minimum edge clearance helper
function edgeClearance(fw: number, fh: number, o: ElementHole) {
  const b = holeBounds(o);
  if (o.type === "cut" || o.edge) {
    const clearances: number[] = [];
    if (!o.edge || o.edge !== "left") clearances.push(b.x0);
    if (!o.edge || o.edge !== "right") clearances.push(fw - b.x1);
    if (!o.edge || o.edge !== "bottom") clearances.push(b.y0);
    if (!o.edge || o.edge !== "top") clearances.push(fh - b.y1);
    return Math.min(...clearances);
  }
  return Math.min(b.x0, fw - b.x1, b.y0, fh - b.y1);
}

// Distance between two holes
function gapBetween(a: ElementHole, b: ElementHole) {
  const ba = holeBounds(a);
  const bb = holeBounds(b);
  const dx = Math.max(0, Math.max(ba.x0, bb.x0) - Math.min(ba.x1, bb.x1));
  const dy = Math.max(0, Math.max(ba.y0, bb.y0) - Math.min(ba.y1, bb.y1));
  return Math.hypot(dx, dy);
}

// Area of hole on face
function areaInFace(fw: number, fh: number, o: ElementHole) {
  const b = holeBounds(o);
  const ix0 = Math.max(0, b.x0);
  const ix1 = Math.min(fw, b.x1);
  const iy0 = Math.max(0, b.y0);
  const iy1 = Math.min(fh, b.y1);
  const iw = Math.max(0, ix1 - ix0);
  const ih = Math.max(0, iy1 - iy0);

  if (o.type === "circle") {
    const r = (o.dia || 160) / 2;
    return Math.PI * r * r;
  }
  if (o.type === "cut") {
    return (iw * ih) / 2;
  }
  return iw * ih;
}

// Rule check engine
function runRuleChecks(productKey: string, fw: number, fh: number, holesList: ElementHole[]) {
  const cfg = CFG[productKey] || CFG.general!;
  const issues: Record<string, RuleIssue[]> = {};
  const faceIssues: RuleIssue[] = [];

  const add = (id: string | null, level: "warn" | "error" | "ok", msg: string) => {
    if (!id) {
      faceIssues.push({ id: null, level, msg });
      return;
    }
    if (!issues[id]) issues[id] = [];
    issues[id]!.push({ id, level, msg });
  };

  holesList.forEach(o => {
    const b = holeBounds(o);

    if (b.x0 < -1 || b.y0 < -1 || b.x1 > fw + 1 || b.y1 > fh + 1) {
      add(o.id, "error", `Cutout extends outside element face boundaries`);
    }

    if (!o.edge && o.type !== "cut") {
      const c = edgeClearance(fw, fh, o);
      if (c < cfg.minEdge) {
        add(o.id, "warn", `Edge distance ${Math.round(c)}mm is below standard ${cfg.minEdge}mm.`);
      }
    }
  });

  // Gap between openings
  for (let i = 0; i < holesList.length; i++) {
    for (let j = i + 1; j < holesList.length; j++) {
      const a = holesList[i]!;
      const b = holesList[j]!;
      const g = gapBetween(a, b);
      if (g <= 0) {
        add(a.id, "error", `Overlaps with cutout ${b.id}`);
        add(b.id, "error", `Overlaps with cutout ${a.id}`);
      } else if (g < cfg.minGap) {
        add(a.id, "warn", `Spacing to ${b.id} is ${Math.round(g)}mm (< ${cfg.minGap}mm standard)`);
        add(b.id, "warn", `Spacing to ${a.id} is ${Math.round(g)}mm (< ${cfg.minGap}mm standard)`);
      }
    }
  }

  // Void ratio
  const faceArea = fw * fh;
  const voidArea = holesList.reduce((s, o) => s + areaInFace(fw, fh, o), 0);
  const frac = faceArea > 0 ? voidArea / faceArea : 0;
  if (frac > cfg.maxFrac) {
    add(null, "warn", `Cutouts occupy ${(frac * 100).toFixed(1)}% of face area (limit ${(cfg.maxFrac * 100).toFixed(0)}%).`);
  }

  return { issues, faceIssues, voidRatio: frac };
}

function getStatusOf(o: ElementHole, issuesList?: RuleIssue[]): "ok" | "warn" | "error" | "approved" {
  if (o.approved) return "approved";
  if (!issuesList || issuesList.length === 0) return "ok";
  if (issuesList.some(i => i.level === "error")) return "error";
  if (issuesList.some(i => i.level === "warn")) return "warn";
  return "ok";
}

// CAD 2D Vector ModelSpace Viewport Component
export function CadViewport({
  entities = [],
  bounds,
  elementWidth = 2750,
  elementHeight = 3130,
}: {
  entities: CadEntity2D[];
  bounds?: { minX: number; minY: number; maxX: number; maxY: number };
  elementWidth?: number;
  elementHeight?: number;
}) {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState(false);
  const startPanRef = useRef({ x: 0, y: 0, startPanX: 0, startPanY: 0 });

  const computedBounds = useMemo(() => {
    if (bounds && Number.isFinite(bounds.minX) && Number.isFinite(bounds.maxX) && bounds.maxX > bounds.minX) {
      return bounds;
    }
    if (!entities || entities.length === 0) {
      return { minX: 0, minY: 0, maxX: elementWidth, maxY: elementHeight };
    }
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const e of entities) {
      if (e.type === "line") {
        minX = Math.min(minX, e.x1, e.x2);
        maxX = Math.max(maxX, e.x1, e.x2);
        minY = Math.min(minY, e.y1, e.y2);
        maxY = Math.max(maxY, e.y1, e.y2);
      } else if (e.type === "circle" || e.type === "arc") {
        minX = Math.min(minX, e.cx - e.r);
        maxX = Math.max(maxX, e.cx + e.r);
        minY = Math.min(minY, e.cy - e.r);
        maxY = Math.max(maxY, e.cy + e.r);
      } else if (e.type === "lwpolyline") {
        for (const [px, py] of e.pts) {
          minX = Math.min(minX, px);
          maxX = Math.max(maxX, px);
          minY = Math.min(minY, py);
          maxY = Math.max(maxY, py);
        }
      }
    }
    if (!Number.isFinite(minX)) {
      return { minX: 0, minY: 0, maxX: elementWidth, maxY: elementHeight };
    }
    return { minX, minY, maxX, maxY };
  }, [entities, bounds, elementWidth, elementHeight]);

  const bW = Math.max(100, computedBounds.maxX - computedBounds.minX);
  const bH = Math.max(100, computedBounds.maxY - computedBounds.minY);
  const pad = Math.max(bW, bH) * 0.12;

  const vbX = computedBounds.minX - pad;
  const vbY = -computedBounds.maxY - pad;
  const vbW = bW + 2 * pad;
  const vbH = bH + 2 * pad;

  return (
    <div className="relative w-full h-[400px] rounded-xl border border-border bg-[#090d16] overflow-hidden select-none flex flex-col shadow-inner">
      {/* CAD Toolbar */}
      <div className="absolute top-2 left-2 z-10 flex items-center gap-1.5 bg-background/90 backdrop-blur-md px-2 py-1 rounded-md border border-border text-[10px] font-mono shadow-md">
        <span className="flex items-center gap-1 text-emerald-400 font-bold">
          <span className="size-2 rounded-full bg-emerald-500 animate-pulse" />
          AutoCAD ModelSpace 2D
        </span>
        <span className="text-muted-foreground">·</span>
        <span className="text-muted-foreground">{entities.length} CAD Entities</span>
        <span className="text-muted-foreground">·</span>
        <span className="text-foreground font-semibold">{Math.round(bW)} × {Math.round(bH)} mm</span>
      </div>

      <div className="absolute top-2 right-2 z-10 flex items-center gap-1 bg-background/90 backdrop-blur-md p-1 rounded-md border border-border shadow-md">
        <Button
          size="icon"
          variant="ghost"
          className="size-6 text-muted-foreground hover:text-foreground cursor-pointer"
          onClick={() => setZoom(z => Math.min(10, z * 1.25))}
          title="Zoom In"
        >
          <Plus className="size-3.5" />
        </Button>
        <span className="font-mono text-[10px] px-1 font-bold text-muted-foreground min-w-10 text-center">
          {Math.round(zoom * 100)}%
        </span>
        <Button
          size="icon"
          variant="ghost"
          className="size-6 text-muted-foreground hover:text-foreground cursor-pointer"
          onClick={() => setZoom(z => Math.max(0.1, z / 1.25))}
          title="Zoom Out"
        >
          <Minus className="size-3.5" />
        </Button>
        <Button
          size="sm"
          variant="ghost"
          className="h-6 px-1.5 text-[9.5px] font-mono font-bold text-primary hover:text-primary cursor-pointer"
          onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); }}
          title="Reset to Fit View"
        >
          Fit
        </Button>
      </div>

      {/* SVG Canvas */}
      <svg
        className="w-full h-full cursor-grab active:cursor-grabbing"
        viewBox={`${vbX} ${vbY} ${vbW} ${vbH}`}
        style={{
          transform: `scale(${zoom}) translate(${pan.x / zoom}px, ${pan.y / zoom}px)`,
          transformOrigin: "center center",
          transition: isPanning ? "none" : "transform 0.15s ease-out",
        }}
        onPointerDown={e => {
          setIsPanning(true);
          startPanRef.current = { x: e.clientX, y: e.clientY, startPanX: pan.x, startPanY: pan.y };
          try { (e.target as SVGElement).setPointerCapture(e.pointerId); } catch {}
        }}
        onPointerMove={e => {
          if (!isPanning) return;
          const dx = e.clientX - startPanRef.current.x;
          const dy = e.clientY - startPanRef.current.y;
          setPan({ x: startPanRef.current.startPanX + dx, y: startPanRef.current.startPanY + dy });
        }}
        onPointerUp={e => {
          setIsPanning(false);
          try { (e.target as SVGElement).releasePointerCapture(e.pointerId); } catch {}
        }}
      >
        <defs>
          <pattern id="cadGridPattern" width="200" height="200" patternUnits="userSpaceOnUse">
            <path d="M 200 0 L 0 0 0 200" fill="none" stroke="#1e293b" strokeWidth="0.8" opacity="0.6" />
          </pattern>
        </defs>
        <rect x={vbX} y={vbY} width={vbW} height={vbH} fill="url(#cadGridPattern)" />

        {/* Outer Bounding Envelope */}
        <rect
          x={computedBounds.minX}
          y={-computedBounds.maxY}
          width={bW}
          height={bH}
          fill="none"
          stroke="#38bdf8"
          strokeWidth="1.5"
          strokeDasharray="8 4"
          opacity="0.4"
        />

        {/* Render CAD Primitives with inverted Y for CAD coords */}
        {entities.map((ent, idx) => {
          if (ent.type === "line") {
            return (
              <line
                key={idx}
                x1={ent.x1}
                y1={-ent.y1}
                x2={ent.x2}
                y2={-ent.y2}
                stroke="#10b981"
                strokeWidth="1.8"
                vectorEffect="non-scaling-stroke"
                strokeLinecap="round"
              />
            );
          }
          if (ent.type === "circle") {
            return (
              <circle
                key={idx}
                cx={ent.cx}
                cy={-ent.cy}
                r={ent.r}
                fill="none"
                stroke="#06b6d4"
                strokeWidth="2"
                vectorEffect="non-scaling-stroke"
              />
            );
          }
          if (ent.type === "lwpolyline") {
            return (
              <polyline
                key={idx}
                points={ent.pts.map(p => `${p[0]},${-p[1]}`).join(" ")}
                fill="none"
                stroke="#f59e0b"
                strokeWidth="2.2"
                strokeLinejoin="round"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              />
            );
          }
          if (ent.type === "arc") {
            const r = ent.r;
            const startRad = (ent.startAngle * Math.PI) / 180;
            const endRad = (ent.endAngle * Math.PI) / 180;
            const x1 = ent.cx + r * Math.cos(startRad);
            const y1 = ent.cy + r * Math.sin(startRad);
            const x2 = ent.cx + r * Math.cos(endRad);
            const y2 = ent.cy + r * Math.sin(endRad);
            const largeArc = (ent.endAngle - ent.startAngle + 360) % 360 > 180 ? 1 : 0;
            return (
              <path
                key={idx}
                d={`M ${x1} ${-y1} A ${r} ${r} 0 ${largeArc} 0 ${x2} ${-y2}`}
                fill="none"
                stroke="#06b6d4"
                strokeWidth="1.8"
                vectorEffect="non-scaling-stroke"
              />
            );
          }
          if (ent.type === "text") {
            return (
              <text
                key={idx}
                x={ent.x}
                y={-ent.y}
                fill="#94a3b8"
                fontSize={Math.max(14, ent.height || 18)}
                fontFamily="monospace"
              >
                {ent.text}
              </text>
            );
          }
          return null;
        })}

        {/* Dimension Annotations */}
        {(() => {
          const dimColor = "#facc15";
          const dimStroke = Math.max(bW, bH) * 0.004;
          const arrowSize = Math.max(bW, bH) * 0.018;
          const fontSize = Math.max(bW, bH) * 0.032;
          const dimOffset = Math.max(bW, bH) * 0.1;

          // Width dimension line (below the drawing)
          const wY = -computedBounds.minY + dimOffset * 0.9;
          const wX1 = computedBounds.minX;
          const wX2 = computedBounds.maxX;
          const wMid = (wX1 + wX2) / 2;

          // Height dimension line (left of the drawing)
          const hX = computedBounds.minX - dimOffset * 0.9;
          const hY1 = -computedBounds.maxY;
          const hY2 = -computedBounds.minY;
          const hMid = (hY1 + hY2) / 2;

          return (
            <g opacity="0.92">
              {/* Width dimension */}
              <line x1={wX1} y1={-computedBounds.minY + dimOffset * 0.15} x2={wX1} y2={wY + arrowSize} stroke={dimColor} strokeWidth={dimStroke} vectorEffect="non-scaling-stroke" />
              <line x1={wX2} y1={-computedBounds.minY + dimOffset * 0.15} x2={wX2} y2={wY + arrowSize} stroke={dimColor} strokeWidth={dimStroke} vectorEffect="non-scaling-stroke" />
              <line x1={wX1} y1={wY} x2={wX2} y2={wY} stroke={dimColor} strokeWidth={dimStroke * 1.5} vectorEffect="non-scaling-stroke" />
              <polygon points={`${wX1},${wY} ${wX1 + arrowSize},${wY - arrowSize * 0.4} ${wX1 + arrowSize},${wY + arrowSize * 0.4}`} fill={dimColor} />
              <polygon points={`${wX2},${wY} ${wX2 - arrowSize},${wY - arrowSize * 0.4} ${wX2 - arrowSize},${wY + arrowSize * 0.4}`} fill={dimColor} />
              <rect x={wMid - fontSize * 2.2} y={wY - fontSize * 0.85} width={fontSize * 4.4} height={fontSize * 1.3} fill="#090d16" rx={fontSize * 0.2} />
              <text x={wMid} y={wY + fontSize * 0.3} textAnchor="middle" fill={dimColor} fontSize={fontSize} fontFamily="monospace" fontWeight="bold">
                {Math.round(bW)} mm
              </text>

              {/* Height dimension */}
              <line x1={computedBounds.minX - dimOffset * 0.15} y1={hY1} x2={hX - arrowSize} y2={hY1} stroke={dimColor} strokeWidth={dimStroke} vectorEffect="non-scaling-stroke" />
              <line x1={computedBounds.minX - dimOffset * 0.15} y1={hY2} x2={hX - arrowSize} y2={hY2} stroke={dimColor} strokeWidth={dimStroke} vectorEffect="non-scaling-stroke" />
              <line x1={hX} y1={hY1} x2={hX} y2={hY2} stroke={dimColor} strokeWidth={dimStroke * 1.5} vectorEffect="non-scaling-stroke" />
              <polygon points={`${hX},${hY1} ${hX - arrowSize * 0.4},${hY1 + arrowSize} ${hX + arrowSize * 0.4},${hY1 + arrowSize}`} fill={dimColor} />
              <polygon points={`${hX},${hY2} ${hX - arrowSize * 0.4},${hY2 - arrowSize} ${hX + arrowSize * 0.4},${hY2 - arrowSize}`} fill={dimColor} />
              <rect x={hX - fontSize * 0.85} y={hMid - fontSize * 2.2} width={fontSize * 1.3} height={fontSize * 4.4} fill="#090d16" rx={fontSize * 0.2} transform={`rotate(-90, ${hX}, ${hMid})`} />
              <text x={hX} y={hMid} textAnchor="middle" fill={dimColor} fontSize={fontSize} fontFamily="monospace" fontWeight="bold" transform={`rotate(-90, ${hX}, ${hMid})`}>
                {Math.round(bH)} mm
              </text>
            </g>
          );
        })()}
      </svg>
    </div>
  );
}

export function ElementFreeSketchModal({
  isOpen,
  onClose,
  element,
  availableElements = [],
  initialHoles = [],
  initialCustomSpecs = [],
  initialTab = "draw",
  onApplyHoles,
}: ElementFreeSketchModalProps) {
  // Target Element to Replace in 3D & BOQ
  const [selectedTargetMark, setSelectedTargetMark] = useState<string>(element.mark);

  // Detect precast element category
  const isWall = Boolean(
    element.category === "Wall" ||
    element.mark?.startsWith("PW") ||
    element.name?.toLowerCase().includes("wall") ||
    element.name?.toLowerCase().includes("panel") ||
    ((element.height || 0) > 600 && element.thickness <= 350)
  );

  const isSlab = !isWall && Boolean(
    element.name?.toLowerCase().includes("slab") ||
    element.mark?.startsWith("SS") ||
    element.category === "Slab" ||
    ((element.height || 0) <= 350)
  );

  const productKey = useMemo(() => {
    const low = `${element.name || ""} ${element.mark || ""} ${element.category || ""}`.toLowerCase();
    if (low.includes("tank") || low.includes("ss-") || low.includes("pw-") || low.includes("cover")) return "tank";
    if (low.includes("wall") || low.includes("bay") || low.includes("post") || low.includes("col")) return "wall";
    if (low.includes("drain") || low.includes("trough") || low.includes("ud-")) return "drain";
    return "tank";
  }, [element]);

  // Dimension tracking:
  // For Wall: dynLength is horizontal length (e.g. 2750), dynHeight is vertical height (e.g. 3130), dynThickness is wall thickness (e.g. 125)
  // For Slab: dynLength is plan length (e.g. 3500), dynHeight is plan width (e.g. 2500), dynThickness is slab thickness (e.g. 150)
  const initialL = Math.max(100, Math.round(element.length || 2750));
  const initialH = isWall
    ? Math.max(100, Math.round(element.height || 3000))
    : Math.max(100, Math.round(element.width || 2500));
  const initialT = Math.max(40, Math.round(element.thickness || 125));

  const [dynLength, setDynLength] = useState<number>(initialL);
  const [dynHeight, setDynHeight] = useState<number>(initialH);
  const [dynThickness, setDynThickness] = useState<number>(initialT);
  // Size of the piece when the editor opened (or when the target piece was switched) — used to tell real resizes from plain cutout edits
  const [baseDims, setBaseDims] = useState<{ l: number; h: number; t: number }>({ l: initialL, h: initialH, t: initialT });

  // Precision Snap Grid (1, 5, 10, 25 mm)
  const [snap, setSnap] = useState<number>(10);

  // Multi-View state:
  // For Wall: "front" (Elevation, dynLength × dynHeight) is primary!
  // For Slab: "top" (Plan, dynLength × dynHeight) is primary!
  const [viewMode, setViewMode] = useState<"top" | "front" | "side" | "all">(isWall ? "front" : "top");

  // Main Tabs: 1. Draw Cutouts, 2. AutoCAD & PDF Import, 3. BBS Rebars
  const [mainTab, setMainTab] = useState<"draw" | "cad" | "bbs">(initialTab);
  const [holes, setHoles] = useState<ElementHole[]>(initialHoles);
  const [customSpecs, setCustomSpecs] = useState<string[]>(initialCustomSpecs);
  const [selectedHoleId, setSelectedHoleId] = useState<string | null>(null);

  // Draw Tools
  const [activeTool, setActiveTool] = useState<"pen" | "select" | "circle" | "rect" | "notch" | "cut">("select");
  const [selectedPresetIdx, setSelectedPresetIdx] = useState<number>(3);

  // Dragging & Interaction State
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [dragInfo, setDragInfo] = useState<{ id: string; dx: number; dy: number } | null>(null);
  const [cursorPos, setCursorPos] = useState<{ x: number; y: number } | null>(null);

  // Freehand Pen Drawing state
  const [isDrawing, setIsDrawing] = useState<boolean>(false);
  const [currentPathPts, setCurrentPathPts] = useState<[number, number][]>([]);

  // CAD / PDF Import Tab State
  const [importedCadData, setImportedCadData] = useState<ExtractedCadData | null>(null);
  const [cadFileName, setCadFileName] = useState<string>("");
  const [cadSpecInput, setCadSpecInput] = useState<string>("");
  const [isParsingCad, setIsParsingCad] = useState<boolean>(false);
  const [pdfBlobUrl, setPdfBlobUrl] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Editable BBS Rebar Schedule State (Tab 3)
  const [customBars, setCustomBars] = useState<any[]>([]);
  const [isBbsOverridden, setIsBbsOverridden] = useState<boolean>(false);

  // Keyboard shortcut listener (Escape to exit)
  useEffect(() => {
    if (!isOpen) return;
    const handleGlobalKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleGlobalKey);
    return () => window.removeEventListener("keydown", handleGlobalKey);
  }, [isOpen, onClose]);

  // Synchronize state when element or modal opens
  useEffect(() => {
    const l = Math.max(100, Math.round(element.length || 2750));
    const h = isWall
      ? Math.max(100, Math.round(element.height || 3000))
      : Math.max(100, Math.round(element.width || 2500));
    const t = Math.max(40, Math.round(element.thickness || 125));

    setDynLength(l);
    setDynHeight(h);
    setDynThickness(t);
    setBaseDims({ l, h, t });
    setViewMode(isWall ? "front" : "top");
    setHoles(initialHoles);
    setCustomSpecs(initialCustomSpecs);
    setMainTab(initialTab);
    setActiveTool("select");
    if (initialHoles.length > 0) {
      setSelectedHoleId(initialHoles[0]!.id);
    } else {
      setSelectedHoleId(null);
    }
    setIsDrawing(false);
    setCurrentPathPts([]);
  }, [isOpen, element, initialHoles, initialCustomSpecs, initialTab, isWall]);

  // A fresh opening must not inherit an AutoCAD import or BBS override from the last piece edited,
  // otherwise drawing a plain cutout silently replaces the piece's whole bar schedule.
  useEffect(() => {
    if (!isOpen) return;
    setIsBbsOverridden(false);
    setCadFileName("");
    setImportedCadData(null);
    setPdfBlobUrl(null);
    setCustomBars([]);
  }, [isOpen]);

  // Active Viewport Canvas Dimensions based on view mode
  const canvasW = isWall
    ? (viewMode === "side" ? dynThickness : dynLength)
    : (viewMode === "side" ? dynHeight : dynLength);

  const canvasH = isWall
    ? (viewMode === "top" ? dynThickness : dynHeight)
    : (viewMode === "front" ? dynThickness : dynHeight);

  // Run Rule Checks in real-time
  const ruleResults = useMemo(() => {
    return runRuleChecks(productKey, canvasW, canvasH, holes);
  }, [productKey, canvasW, canvasH, holes]);

  // Real-time calculated BBS with all holes, dynamic dimensions, and structural trimmers
  const dynamicElement = useMemo(() => ({
    ...element,
    length: dynLength,
    width: isWall ? dynThickness : dynHeight,
    height: isWall ? dynHeight : dynThickness,
    thickness: dynThickness,
  }), [element, dynLength, dynHeight, dynThickness, isWall]);

  const calculatedBBS = useMemo(() => {
    return calculateElementBBSWithHoles(dynamicElement, holes);
  }, [dynamicElement, holes]);

  const selectedHole = useMemo(() => {
    return holes.find(h => h.id === selectedHoleId) || null;
  }, [holes, selectedHoleId]);

  // Sequential Opening Mark generator (e.g. TK-1, TK-2, TK-3 as shown in CAD drawings)
  const getNextOpeningId = (prefix: string) => {
    const existingNums = holes
      .map(h => {
        const match = h.id.match(new RegExp(`^${prefix}-(\\d+)`, "i"));
        return match ? parseInt(match[1], 10) : 0;
      })
      .filter(n => n > 0);
    const nextNum = existingNums.length > 0 ? Math.max(...existingNums) + 1 : holes.length + 1;
    return `${prefix}-${nextNum}`;
  };

  // SVG Coordinate setup with room for dimension lines (matching CAD drafting standard in Image 2)
  const bigDim = Math.max(canvasW, canvasH);

  // Font sizes:
  // fs for overall dimension numbers (e.g. 2400, 1800): easily readable, ~3.8% of dimension
  const fs = Math.max(48, Math.round(bigDim * 0.038));
  // labelFs for hole labels (e.g. TK-1, TK-2): crisp and legible
  const labelFs = Math.max(38, Math.round(bigDim * 0.032));
  // guideFs for selected opening edge distance callouts
  const guideFs = Math.max(32, Math.round(bigDim * 0.026));

  // Stroke widths (proportional to millimeter canvas scale)
  const borderStrokeWidth = Math.max(3.5, Math.round(bigDim * 0.0028)); // solid outer boundary
  const dimStrokeWidth = Math.max(2, Math.round(bigDim * 0.0016));      // dimension & extension lines
  const holeStrokeWidth = Math.max(2.5, Math.round(bigDim * 0.0022));   // opening outlines
  const selStrokeWidth = Math.max(4.5, Math.round(bigDim * 0.0038));    // selected opening highlight

  // CAD Dimension Line offsets & extension distances (identical to Image 2)
  const dimOffsetLeft = Math.max(160, Math.round(bigDim * 0.085));
  const dimOffsetBottom = Math.max(160, Math.round(bigDim * 0.085));
  const dimExt = Math.max(35, Math.round(bigDim * 0.02));
  const dimGap = Math.max(15, Math.round(bigDim * 0.008));
  const ext = bigDim * 0.005;

  // ViewBox Margins ensuring zero clipping of dimensions on all sides
  const marginL = dimOffsetLeft + fs * 2.2 + Math.round(bigDim * 0.025);
  const marginB = dimOffsetBottom + fs * 2.2 + Math.round(bigDim * 0.025);
  const marginT = Math.max(80, Math.round(bigDim * 0.06));
  const marginR = Math.max(80, Math.round(bigDim * 0.06));

  const vbX = -marginL;
  const vbY = -marginT;
  const vbW = canvasW + marginL + marginR;
  const vbH = canvasH + marginT + marginB;

  // Convert client pointer to SVG element coordinates (in mm)
  const getSvgCoordinates = (e: React.MouseEvent<SVGSVGElement> | React.PointerEvent<SVGSVGElement>) => {
    if (!svgRef.current) return { x: 0, y: 0 };
    const pt = svgRef.current.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const mat = svgRef.current.getScreenCTM();
    if (!mat) return { x: 0, y: 0 };
    const trans = pt.matrixTransform(mat.inverse());
    const engX = Math.round(clamp(trans.x, 0, canvasW));
    const engY = Math.round(clamp(canvasH - trans.y, 0, canvasH));
    return { x: engX, y: engY };
  };

  const snapVal = (v: number) => Math.round(v / snap) * snap;

  // Auto-Placement Algorithm
  const autoPlaceOpening = (pr: typeof PENETRATION_PRESETS[0]): ElementHole => {
    const prefix = CFG[productKey]?.prefix || (isWall ? "PW" : "TK");
    const id = getNextOpeningId(prefix);
    const w = pr.width || (pr.dia || 160);
    const h = pr.height || (pr.dia || 160);

    const newO: ElementHole = {
      id,
      name: pr.label,
      type: pr.type,
      x: 0,
      y: 0,
      dia: pr.dia,
      width: w,
      height: h,
      edge: pr.edge || null,
      corner: pr.corner || null,
      angle: pr.angle || (pr.type === "cut" ? 65 : undefined),
      approved: false,
      notes: pr.desc,
      trimmers: {
        barDia: 12,
        topCount: 2,
        botCount: 2,
        sideCount: 2,
        diagonalCount: pr.type === "cut" ? 2 : pr.type === "rect" ? 4 : 0,
        anchorageLen: 450,
      },
    };

    if (pr.type === "cut") {
      newO.angle = pr.angle || 65;
      newO.height = Math.round(w * Math.tan((newO.angle * Math.PI) / 180));
      stickHole(newO, canvasW, canvasH);
      return newO;
    }

    const cands: [number, number][] = [];
    const step = 50;
    if (!newO.edge) {
      for (let x = 50; x <= canvasW - w - 50; x += step) {
        for (let y = 50; y <= canvasH - h - 50; y += step) {
          cands.push([x, y]);
        }
      }
    } else if (newO.edge === "top" || newO.edge === "bottom") {
      for (let x = 50; x <= canvasW - w - 50; x += step) cands.push([x, 0]);
    } else {
      for (let y = 50; y <= canvasH - h - 50; y += step) cands.push([0, y]);
    }

    const cx = (canvasW - w) / 2;
    const cy = (canvasH - h) / 2;
    cands.sort((a, b) => Math.hypot(a[0] - cx, a[1] - cy) - Math.hypot(b[0] - cx, b[1] - cy));

    for (let i = 0; i < cands.length; i++) {
      newO.x = cands[i]![0];
      newO.y = cands[i]![1];
      stickHole(newO, canvasW, canvasH);
      const testList = [...holes, newO];
      const res = runRuleChecks(productKey, canvasW, canvasH, testList);
      if (!(res.issues[newO.id] || []).length) return newO;
    }

    newO.x = Math.round(cx);
    newO.y = Math.round(cy);
    stickHole(newO, canvasW, canvasH);
    return newO;
  };

  // Group presets by category for structured dropdown selection
  const groupedPresets = useMemo(() => {
    const groups: { category: string; items: { preset: typeof PENETRATION_PRESETS[0]; index: number }[] }[] = [];
    const catMap = new Map<string, { preset: typeof PENETRATION_PRESETS[0]; index: number }[]>();
    PENETRATION_PRESETS.forEach((preset, index) => {
      const cat = preset.category || "General Openings";
      if (!catMap.has(cat)) {
        const list: { preset: typeof PENETRATION_PRESETS[0]; index: number }[] = [];
        catMap.set(cat, list);
        groups.push({ category: cat, items: list });
      }
      catMap.get(cat)!.push({ preset, index });
    });
    return groups;
  }, []);

  const handleAddPreset = (idx: number) => {
    setSelectedPresetIdx(idx);
    const pr = PENETRATION_PRESETS[idx];
    if (!pr) return;
    const newHole = autoPlaceOpening(pr);
    setHoles(prev => [...prev, newHole]);
    setSelectedHoleId(newHole.id);
    setActiveTool("select");
    toast.success(`Placed ${newHole.name} on element!`);
  };

  const handleAddPresetById = (id: string) => {
    const idx = PENETRATION_PRESETS.findIndex(p => p.id === id);
    if (idx !== -1) handleAddPreset(idx);
  };

  // SVG Pointer Dragging
  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    const target = e.target as SVGElement;
    const opGroup = target.closest(".op") as SVGGraphicsElement | null;

    if (!opGroup) {
      if (activeTool === "pen") {
        const { x, y } = getSvgCoordinates(e);
        setIsDrawing(true);
        setCurrentPathPts([[x, y]]);
        setSelectedHoleId(null);
        return;
      }
      setSelectedHoleId(null);
      return;
    }

    const holeId = opGroup.getAttribute("data-id");
    const h = holes.find(q => q.id === holeId);
    if (!h) return;

    const { x, y } = getSvgCoordinates(e);
    setDragInfo({ id: h.id, dx: x - h.x, dy: y - h.y });
    setSelectedHoleId(h.id);

    try {
      svgRef.current?.setPointerCapture(e.pointerId);
    } catch {}
    e.preventDefault();
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const { x, y } = getSvgCoordinates(e);
    setCursorPos({ x, y });

    if (activeTool === "pen" && isDrawing) {
      setCurrentPathPts(prev => {
        const last = prev[prev.length - 1];
        if (last && Math.hypot(last[0] - x, last[1] - y) < 4) return prev;
        return [...prev, [x, y]];
      });
      return;
    }

    if (!dragInfo) return;
    const h = holes.find(q => q.id === dragInfo.id);
    if (!h) return;

    const w = h.width || (h.dia || 160);
    const hei = h.height || (h.dia || 160);
    let nx = snapVal(x - dragInfo.dx);
    let ny = snapVal(y - dragInfo.dy);

    nx = clamp(nx, 0, canvasW - w);
    ny = clamp(ny, 0, canvasH - hei);

    setHoles(prev =>
      prev.map(q => {
        if (q.id === dragInfo.id) {
          const updated = { ...q, x: nx, y: ny };
          stickHole(updated, canvasW, canvasH);
          return updated;
        }
        return q;
      })
    );
  };

  const handlePointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (activeTool === "pen" && isDrawing) {
      setIsDrawing(false);
      if (currentPathPts.length >= 3) {
        const xs = currentPathPts.map(p => p[0]);
        const ys = currentPathPts.map(p => p[1]);
        const minX = Math.min(...xs);
        const maxX = Math.max(...xs);
        const minY = Math.min(...ys);
        const maxY = Math.max(...ys);
        const w = Math.max(50, Math.round(maxX - minX));
        const hei = Math.max(50, Math.round(maxY - minY));
        const cx = Math.round((minX + maxX) / 2);
        const cy = Math.round((minY + maxY) / 2);

        const prefix = CFG[productKey]?.prefix || (isWall ? "PW" : "TK");
        const newHole: ElementHole = {
          id: getNextOpeningId(prefix),
          type: "polygon",
          name: `Hand Cutout ${w}×${hei}mm`,
          x: cx,
          y: cy,
          width: w,
          height: hei,
          points: currentPathPts,
          approved: false,
          notes: `Custom hand-sketched cutout (${currentPathPts.length} vertices)`,
          trimmers: {
            barDia: 12,
            topCount: 2,
            botCount: 2,
            sideCount: 2,
            diagonalCount: 4,
            anchorageLen: 450,
          },
        };
        setHoles(prev => [...prev, newHole]);
        setSelectedHoleId(newHole.id);
        setCurrentPathPts([]);
        toast.success(`Hand sketch cutout captured: ${w}×${hei}mm!`);
      } else {
        setCurrentPathPts([]);
      }
      return;
    }

    if (dragInfo) {
      setDragInfo(null);
      try {
        svgRef.current?.releasePointerCapture(e.pointerId);
      } catch {}
    }
  };

  // Keyboard Arrow Nudge
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!selectedHole) return;
    const dirs: Record<string, [number, number]> = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, 1],
      ArrowDown: [0, -1],
    };
    const d = dirs[e.key];
    if (d) {
      const step = snap * (e.shiftKey ? 5 : 1);
      const w = selectedHole.width || (selectedHole.dia || 160);
      const hei = selectedHole.height || (selectedHole.dia || 160);
      const nx = clamp(selectedHole.x + d[0] * step, 0, canvasW - w);
      const ny = clamp(selectedHole.y + d[1] * step, 0, canvasH - hei);

      setHoles(prev =>
        prev.map(q => {
          if (q.id === selectedHole.id) {
            const updated = { ...q, x: nx, y: ny };
            stickHole(updated, canvasW, canvasH);
            return updated;
          }
          return q;
        })
      );
      e.preventDefault();
    }
  };

  const handleUpdateSelectedHole = (patch: Partial<ElementHole>) => {
    if (!selectedHoleId) return;
    setHoles(prev =>
      prev.map(h => {
        if (h.id === selectedHoleId) {
          const updated = { ...h, ...patch };
          if (patch.angle !== undefined && updated.width) {
            updated.height = Math.round(updated.width * Math.tan((patch.angle * Math.PI) / 180));
          }
          stickHole(updated, canvasW, canvasH);
          return updated;
        }
        return h;
      })
    );
  };

  const handleDeleteHole = (id: string) => {
    setHoles(prev => prev.filter(h => h.id !== id));
    if (selectedHoleId === id) setSelectedHoleId(null);
    toast.info("Removed cutout");
  };

  // Copy Opening Schedule Text Table
  const handleCopySchedule = () => {
    const lines: string[] = [];
    lines.push(`========================================================================`);
    lines.push(`PRECAST OPENING SCHEDULE - ${CFG[productKey]?.name || "Precast Unit"} (${element.mark})`);
    lines.push(`Face: ${canvasW} × ${canvasH} × ${dynThickness} mm · Grade ${element.grade || "M40"}`);
    lines.push(`Coordinates: X from Left Edge, Y from Bottom Edge (Invert). All sizes in mm.`);
    lines.push(`------------------------------------------------------------------------`);
    lines.push(`ID       Opening Description       Size (mm)                X       Y       Status`);
    lines.push(`------------------------------------------------------------------------`);

    holes.forEach((o, i) => {
      const issues = ruleResults.issues[o.id] || [];
      const st = getStatusOf(o, issues);
      const sizeStr = o.type === "circle"
        ? `Ø${o.dia || 160}`
        : o.type === "cut"
        ? `${o.width}×${o.height} @ ${o.angle || 65}° ${o.corner?.toUpperCase() || "BR"}`
        : `${o.width || 300}×${o.height || 300}${o.edge ? ` (${o.edge} notch)` : ""}`;
      const statusStr = st === "ok" ? "OK" : st === "approved" ? "Approved" : issues.map(iss => iss.msg).join("; ");

      lines.push(
        `${o.id.padEnd(8)} ${(o.name || `Cutout #${i + 1}`).slice(0, 24).padEnd(25)} ${sizeStr.padEnd(24)} ${String(o.x).padEnd(7)} ${String(o.y).padEnd(7)} ${statusStr}`
      );
    });

    lines.push(`------------------------------------------------------------------------`);
    const grossV = (canvasW * canvasH * dynThickness) / 1e9;
    const voidV = holes.reduce((s, o) => s + areaInFace(canvasW, canvasH, o), 0) * (dynThickness / 1e9);
    const netV = Math.max(0, grossV - voidV);
    const weightKg = Math.round(netV * 2400);

    lines.push(`Full Face Concrete:       ${grossV.toFixed(3)} m³`);
    lines.push(`Removed by Openings:     -${voidV.toFixed(3)} m³`);
    lines.push(`Net Concrete After Voids:  ${netV.toFixed(3)} m³`);
    lines.push(`Total Precast Weight:      ${weightKg.toLocaleString("en-IN")} kg (@ 2400 kg/m³)`);
    lines.push(`Total Mould Block-Outs:    ${holes.length}`);
    lines.push(`========================================================================`);

    const fullText = lines.join("\n");
    navigator.clipboard.writeText(fullText).then(() => {
      toast.success("Opening schedule copied to clipboard!");
    }).catch(() => {
      toast.error("Failed to copy schedule to clipboard");
    });
  };

  useEffect(() => {
    if (!isBbsOverridden && calculatedBBS?.bars) {
      setCustomBars(calculatedBBS.bars.map((b, i) => ({ ...b, id: (b as any).id || `bar-${i}` })));
    }
  }, [calculatedBBS, isBbsOverridden]);

  const activeBars = isBbsOverridden ? customBars : calculatedBBS.bars;

  const activeSteelWeightKg = useMemo(() => {
    return activeBars.reduce((sum, b) => {
      const dia = Number(b.dia) || 10;
      const count = Number(b.count) || 1;
      const cutLen = Number(b.cutLengthMm || b.length) || 1000;
      return sum + count * (cutLen / 1000) * ((dia * dia) / 162);
    }, 0);
  }, [activeBars]);

  const handleAddCustomBar = () => {
    setIsBbsOverridden(true);
    const newBar = {
      id: `custom-bar-${Date.now()}`,
      mark: `B-${customBars.length + 1}`,
      desc: "AutoCAD Custom Reinforcement Bar",
      dia: 12,
      shape: "M_00",
      count: 4,
      cutLengthMm: dynLength - 50,
      totalLengthM: (4 * (dynLength - 50)) / 1000,
      totalWeightKg: 4 * ((dynLength - 50) / 1000) * ((12 * 12) / 162),
    };
    setCustomBars(prev => [...prev, newBar]);
    toast.success("Added new rebar row to schedule");
  };

  const handleUpdateCustomBar = (idx: number, patch: Partial<any>) => {
    setIsBbsOverridden(true);
    setCustomBars(prev => prev.map((bar, i) => {
      if (i !== idx) return bar;
      const updated = { ...bar, ...patch };
      const dia = Number(updated.dia) || 10;
      const count = Number(updated.count) || 1;
      const cutLen = Number(updated.cutLengthMm || updated.length) || 1000;
      updated.totalLengthM = Number(((count * cutLen) / 1000).toFixed(2));
      updated.totalWeightKg = Number((count * (cutLen / 1000) * ((dia * dia) / 162)).toFixed(2));
      return updated;
    }));
  };

  const handleDeleteCustomBar = (idx: number) => {
    setIsBbsOverridden(true);
    setCustomBars(prev => prev.filter((_, i) => i !== idx));
    toast.info("Removed rebar row");
  };

  const handleResetBBS = () => {
    setIsBbsOverridden(false);
    setCustomBars(calculatedBBS.bars);
    toast.info("Reset to auto-calculated BBS from 3D geometry");
  };

  const handleSaveAndApply = () => {
    const isCustomPiece = Boolean(isBbsOverridden || cadFileName || importedCadData || pdfBlobUrl);
    const netVolM3 = Math.max(0.01, (canvasW * canvasH * dynThickness) / 1e9 * (1 - ruleResults.voidRatio));

    const deltaLength = dynLength - baseDims.l;
    const deltaHeight = dynHeight - baseDims.h;
    const deltaThickness = dynThickness - baseDims.t;
    const sizeChanged = deltaLength !== 0 || deltaHeight !== 0 || deltaThickness !== 0;

    onApplyHoles(
      holes,
      calculatedBBS,
      customSpecs,
      // Only send a size when the user actually resized the piece; a cutout alone must never resize the product
      sizeChanged
        ? {
            length: dynLength,
            width: isWall ? dynThickness : dynHeight,
            height: isWall ? dynHeight : dynThickness,
            thickness: dynThickness,
            deltaLength,
            deltaHeight,
            deltaThickness,
          }
        : undefined,
      {
        targetGroup: selectedTargetMark,
        isCustom: isCustomPiece,
        cadFileName: cadFileName || (pdfBlobUrl ? "PDF Technical Spec" : undefined),
        customBars: isBbsOverridden ? customBars : (importedCadData?.bbsRows?.length ? customBars : calculatedBBS.bars),
        customSteelKg: activeSteelWeightKg,
        customVolumeM3: Number(netVolM3.toFixed(3)),
      }
    );
    toast.success(`Applied to ${selectedTargetMark}! Fully substituted in 3D & BOQ.`);
    onClose();
  };

  // Total attention issues count
  const attentionCount = useMemo(() => {
    let count = 0;
    holes.forEach(o => {
      const st = getStatusOf(o, ruleResults.issues[o.id]);
      if (st === "warn" || st === "error") count++;
    });
    count += ruleResults.faceIssues.length;
    return count;
  }, [holes, ruleResults]);

  // Concrete calculations for side inspector
  const grossConcM3 = (canvasW * canvasH * dynThickness) / 1e9;
  const voidConcM3 = holes.reduce((s, o) => s + areaInFace(canvasW, canvasH, o), 0) * (dynThickness / 1e9);
  const netConcM3 = Math.max(0, grossConcM3 - voidConcM3);
  const weightKg = Math.round(netConcM3 * 2400);

  // If not open, render nothing
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col h-screen w-screen bg-background text-foreground overflow-hidden select-none animate-in fade-in duration-150"
      onKeyDown={handleKeyDown}
      tabIndex={0}
    >
      {/* 1. ULTRA-PREMIUM FULL SCREEN HEADER */}
      <header className="h-12 border-b border-border bg-card/95 backdrop-blur px-4 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex items-center justify-center size-8 rounded-lg bg-primary/10 text-primary border border-primary/20 shrink-0">
            <Scissors className="size-4.5" />
          </div>
          <div className="flex items-center gap-2 min-w-0 flex-wrap">
            <h2 className="text-sm font-bold text-foreground tracking-tight">
              Precast Cutout & Opening Studio
            </h2>
            <Badge variant="outline" className="font-mono text-xs px-2 py-0.5 font-bold border-primary/40 text-primary bg-primary/10">
              {selectedTargetMark || element.mark}
            </Badge>
            <span className="text-xs text-muted-foreground font-mono">
              {dynLength} × {dynHeight} × {dynThickness} mm · {element.grade || "M35"}
            </span>
          </div>
        </div>

        {/* Dynamic Target Element to Replace Selector */}
        <div className="flex items-center gap-1.5 bg-amber-500/10 border border-amber-500/30 rounded-lg px-2.5 py-1">
          <span className="text-[10px] font-bold text-amber-700 dark:text-amber-300 font-mono flex items-center gap-1">
            <Zap className="size-3 text-amber-500 animate-pulse" />
            <span>Target to Replace:</span>
          </span>
          <select
            value={selectedTargetMark}
            onChange={e => {
              const val = e.target.value;
              setSelectedTargetMark(val);
              const found = availableElements?.find(a => a.mark === val);
              if (found) {
                setDynLength(Math.round(found.length));
                setDynHeight(Math.round(found.height));
                setDynThickness(Math.round(found.thickness));
                setBaseDims({ l: Math.round(found.length), h: Math.round(found.height), t: Math.round(found.thickness) });
              }
              toast.info(`Target element set to ${val}. Will be substituted in 3D & BOQ.`);
            }}
            className="h-6 rounded bg-background border border-amber-500/40 px-1.5 text-[11px] font-bold font-mono text-foreground focus:outline-none cursor-pointer"
          >
            {availableElements && availableElements.length > 0 ? (
              availableElements.map(el => {
                const label = el.name && el.name !== el.mark && !el.name.startsWith(el.mark)
                  ? `${el.mark} · ${el.name}`
                  : el.name || el.mark;
                return (
                  <option key={el.mark} value={el.mark}>
                    {label} ({el.length}×{el.height}×{el.thickness}mm)
                  </option>
                );
              })
            ) : (
              <>
                <option value={element.mark}>{element.mark} (Active Panel)</option>
                <option value="PW-01">PW-01 Wall Panel</option>
                <option value="PW-02">PW-02 Wall Panel</option>
                <option value="PW-03">PW-03 Wall Panel</option>
                <option value="PW-04">PW-04 Wall Panel</option>
                <option value="Base slab">Base Slab</option>
                <option value="SS-02">Cover Slab (SS-02)</option>
              </>
            )}
          </select>
        </div>

        {/* 3 Main Studio Tabs */}
        <div className="flex items-center gap-1 rounded-lg bg-muted/60 p-0.5 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setMainTab("draw")}
            className={cn(
              "rounded-md px-3 py-1.5 transition-all flex items-center gap-1.5 cursor-pointer",
              mainTab === "draw"
                ? "bg-background text-foreground shadow-xs font-bold"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            <PenTool className="size-3.5 text-amber-500" />
            <span>Draw & Cutouts</span>
            <span className="rounded-full bg-amber-500/20 text-amber-700 dark:text-amber-300 px-1.5 py-0.2 text-[9px] font-mono">
              {holes.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setMainTab("cad")}
            className={cn(
              "rounded-md px-3 py-1.5 transition-all flex items-center gap-1.5 cursor-pointer",
              mainTab === "cad"
                ? "bg-background text-foreground shadow-xs font-bold"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            <FileCode className="size-3.5 text-blue-500" />
            <span>AutoCAD & PDF Specs</span>
            {customSpecs.length > 0 && (
              <span className="rounded-full bg-blue-500/20 text-blue-700 dark:text-blue-300 px-1.5 py-0.2 text-[9px] font-mono">
                {customSpecs.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setMainTab("bbs")}
            className={cn(
              "rounded-md px-3 py-1.5 transition-all flex items-center gap-1.5 cursor-pointer",
              mainTab === "bbs"
                ? "bg-background text-foreground shadow-xs font-bold"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            <Table className="size-3.5 text-emerald-500" />
            <span>BBS Rebar Schedule</span>
          </button>
        </div>

        {/* Full Screen Close Button */}
        <div className="flex items-center gap-2 shrink-0">
          <Button
            size="sm"
            variant="ghost"
            onClick={onClose}
            className="h-8 px-2 text-xs font-semibold gap-1.5 text-muted-foreground hover:text-foreground cursor-pointer"
            title="Exit Full Screen (Esc)"
          >
            <span className="font-mono text-[10px] bg-muted px-1 py-0.5 rounded border border-border">Esc</span>
            <X className="size-4" />
            <span className="hidden sm:inline">Exit Full Screen</span>
          </Button>
        </div>
      </header>

      {/* 2. DYNAMIC DIMENSIONS, SNAP SELECTOR & VIEW SWITCHER BAR (Only visible on Draw & Cutouts tab) */}
      {mainTab === "draw" && (
        <div className="flex items-center justify-between px-4 py-2 bg-muted/20 border-b border-border/80 flex-wrap gap-2 text-xs select-none shrink-0">
        {/* View Switcher Tabs */}
        <div className="flex items-center gap-1 bg-muted p-0.5 rounded-lg border border-border text-[11px] font-bold">
          {isWall ? (
            <>
              <button
                type="button"
                onClick={() => setViewMode("front")}
                className={cn(
                  "px-2.5 py-1 rounded transition-colors cursor-pointer flex items-center gap-1",
                  viewMode === "front"
                    ? "bg-background text-foreground shadow-xs font-extrabold"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <span>👁️ Front (Elevation)</span>
                <span className="text-[9px] font-mono opacity-70">({dynLength}×{dynHeight})</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode("top")}
                className={cn(
                  "px-2.5 py-1 rounded transition-colors cursor-pointer flex items-center gap-1",
                  viewMode === "top"
                    ? "bg-background text-foreground shadow-xs font-extrabold"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <span>🔝 Top (Plan)</span>
                <span className="text-[9px] font-mono opacity-70">({dynLength}×{dynThickness})</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode("side")}
                className={cn(
                  "px-2.5 py-1 rounded transition-colors cursor-pointer flex items-center gap-1",
                  viewMode === "side"
                    ? "bg-background text-foreground shadow-xs font-extrabold"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <span>📐 Side (Profile)</span>
                <span className="text-[9px] font-mono opacity-70">({dynThickness}×{dynHeight})</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setViewMode("top")}
                className={cn(
                  "px-2.5 py-1 rounded transition-colors cursor-pointer flex items-center gap-1",
                  viewMode === "top"
                    ? "bg-background text-foreground shadow-xs font-extrabold"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <span>🔝 Top (Plan)</span>
                <span className="text-[9px] font-mono opacity-70">({dynLength}×{dynHeight})</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode("front")}
                className={cn(
                  "px-2.5 py-1 rounded transition-colors cursor-pointer flex items-center gap-1",
                  viewMode === "front"
                    ? "bg-background text-foreground shadow-xs font-extrabold"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <span>👁️ Front</span>
                <span className="text-[9px] font-mono opacity-70">({dynLength}×{dynThickness})</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode("side")}
                className={cn(
                  "px-2.5 py-1 rounded transition-colors cursor-pointer flex items-center gap-1",
                  viewMode === "side"
                    ? "bg-background text-foreground shadow-xs font-extrabold"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <span>📐 Side</span>
                <span className="text-[9px] font-mono opacity-70">({dynHeight}×{dynThickness})</span>
              </button>
            </>
          )}

      </div>
        </div>
      )}

      {/* 3. MAIN WORKSPACE BODY */}
      <div className="flex-1 overflow-hidden flex flex-col min-h-0 bg-background">
        {mainTab === "draw" && (
          <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 min-h-0 overflow-hidden">
            {/* LEFT 8 COLS: Large High-Resolution Drawing Canvas */}
            <div className="lg:col-span-8 flex flex-col relative h-full bg-slate-100 dark:bg-slate-950/70 border-r border-border overflow-hidden p-3 sm:p-5">
              <div className="w-full h-full rounded-2xl border border-slate-300 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-sm flex items-center justify-center p-3 relative overflow-hidden">
                <svg
                  ref={svgRef}
                  viewBox={`${vbX} ${vbY} ${vbW} ${vbH}`}
                  className="w-full h-full max-h-[calc(100vh-160px)] select-none touch-none"
                  style={{
                    cursor: activeTool === "pen" ? PEN_CURSOR_DATA : dragInfo ? "grabbing" : "default",
                  }}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerLeave={handlePointerUp}
                >
                  {/* Precast Concrete Element Face (Solid architectural concrete fill matching Image 2) */}
                  <rect
                    x={0}
                    y={0}
                    width={canvasW}
                    height={canvasH}
                    fill="#cbd5e1"
                    stroke="#1e293b"
                    strokeWidth={borderStrokeWidth}
                  />


                  {/* Render Openings (White voids with dark borders matching Image 2) */}
                  {holes.map((o) => {
                    const issues = ruleResults.issues[o.id] || [];
                    const isSel = selectedHoleId === o.id;
                    const ow = o.width || (o.dia || 160);
                    const oh = o.height || (o.dia || 160);
                    const sy = canvasH - o.y - oh;
                    const markText = o.id || o.name;

                    return (
                      <g key={o.id} className="op cursor-pointer" data-id={o.id}>
                        {o.type === "cut" ? (
                          /* Angled Corner Cut (Triangle) */
                          (() => {
                            const T = triPts(o).map(q => [q[0], canvasH - q[1]] as [number, number]);
                            const C = T[0]!;
                            const A = T[1]!;
                            const B = T[2]!;
                            const sxn = A[0] > C[0] ? 1 : -1;
                            const syn = B[1] > C[1] ? 1 : -1;
                            const ptsStr = `${C[0] - sxn * ext},${C[1] - syn * ext} ${A[0]},${C[1] - syn * ext} ${A[0]},${A[1]} ${B[0]},${B[1]} ${C[0] - sxn * ext},${B[1]}`;
                            const mx = (A[0] + B[0]) / 2;
                            const my = (A[1] + B[1]) / 2;

                            return (
                              <g>
                                <polygon
                                  points={ptsStr}
                                  fill="#ffffff"
                                  stroke={isSel ? "#2563eb" : "#1e293b"}
                                  strokeWidth={isSel ? selStrokeWidth : holeStrokeWidth}
                                />
                                <line
                                  x1={A[0]}
                                  y1={A[1]}
                                  x2={B[0]}
                                  y2={B[1]}
                                  stroke="#1e293b"
                                  strokeWidth={holeStrokeWidth}
                                  strokeDasharray="4 3"
                                />
                                <text
                                  x={mx}
                                  y={my + labelFs * 0.35}
                                  textAnchor="middle"
                                  fill="#0f172a"
                                  fontSize={labelFs}
                                  fontWeight="bold"
                                  fontFamily="sans-serif"
                                >
                                  {markText} ({fmt(o.angle || 65)}°)
                                </text>
                              </g>
                            );
                          })()
                        ) : o.type === "circle" ? (
                          /* Circular Hole Sleeve (Matching TK-1 and TK-2 in Image 2) */
                          (() => {
                            const rr = ow / 2;
                            const cx = o.x + rr;
                            const cy = sy + oh / 2;
                            const isInside = rr >= labelFs * 0.85;

                            return (
                              <g>
                                <circle
                                  cx={cx}
                                  cy={cy}
                                  r={rr}
                                  fill="#ffffff"
                                  stroke={isSel ? "#2563eb" : "#1e293b"}
                                  strokeWidth={isSel ? selStrokeWidth : holeStrokeWidth}
                                />
                                {isSel && (
                                  <circle
                                    cx={cx}
                                    cy={cy}
                                    r={rr + Math.max(12, bigDim * 0.007)}
                                    fill="none"
                                    stroke="#2563eb"
                                    strokeWidth={Math.max(1.5, bigDim * 0.001)}
                                    strokeDasharray="4 4"
                                    opacity="0.8"
                                  />
                                )}
                                {/* Label inside large circle (like TK-1), or above small circle (like TK-2) */}
                                <text
                                  x={cx}
                                  y={isInside ? cy + labelFs * 0.35 : cy - rr - labelFs * 0.35}
                                  textAnchor="middle"
                                  fill="#0f172a"
                                  fontSize={labelFs}
                                  fontWeight="bold"
                                  fontFamily="sans-serif"
                                  pointerEvents="none"
                                >
                                  {markText}
                                </text>
                              </g>
                            );
                          })()
                        ) : o.edge ? (
                          /* Edge Notch Cutout */
                          (() => {
                            const x0 = o.x - (o.x <= 0 ? ext : 0);
                            const x1 = o.x + ow + (o.x + ow >= canvasW ? ext : 0);
                            const y0 = sy - (sy <= 0 ? ext : 0);
                            const y1 = sy + oh + (sy + oh >= canvasH ? ext : 0);

                            return (
                              <g>
                                <rect
                                  x={x0}
                                  y={y0}
                                  width={x1 - x0}
                                  height={y1 - y0}
                                  fill="#ffffff"
                                  stroke={isSel ? "#2563eb" : "#1e293b"}
                                  strokeWidth={isSel ? selStrokeWidth : holeStrokeWidth}
                                />
                                <text
                                  x={o.x + ow / 2}
                                  y={sy + oh / 2 + labelFs * 0.35}
                                  textAnchor="middle"
                                  fill="#0f172a"
                                  fontSize={labelFs}
                                  fontWeight="bold"
                                  fontFamily="sans-serif"
                                  pointerEvents="none"
                                >
                                  {markText}
                                </text>
                              </g>
                            );
                          })()
                        ) : o.type === "polygon" && o.points ? (
                          /* Hand Sketched Custom Polygon Cutout */
                          (() => {
                            const ptsStr = o.points.map(p => `${p[0]},${canvasH - p[1]}`).join(" ");
                            return (
                              <g>
                                <polygon
                                  points={ptsStr}
                                  fill="#ffffff"
                                  stroke={isSel ? "#2563eb" : "#1e293b"}
                                  strokeWidth={isSel ? selStrokeWidth : holeStrokeWidth}
                                />
                                <text
                                  x={o.x}
                                  y={canvasH - o.y + labelFs * 0.35}
                                  textAnchor="middle"
                                  fill="#0f172a"
                                  fontSize={labelFs}
                                  fontWeight="bold"
                                  fontFamily="sans-serif"
                                  pointerEvents="none"
                                >
                                  {markText}
                                </text>
                              </g>
                            );
                          })()
                        ) : (
                          /* Standard Rectangular Opening */
                          (() => {
                            const isInside = oh >= labelFs * 1.2 && ow >= labelFs * 1.8;
                            return (
                              <g>
                                <rect
                                  x={o.x}
                                  y={sy}
                                  width={ow}
                                  height={oh}
                                  fill="#ffffff"
                                  stroke={isSel ? "#2563eb" : "#1e293b"}
                                  strokeWidth={isSel ? selStrokeWidth : holeStrokeWidth}
                                />
                                <text
                                  x={o.x + ow / 2}
                                  y={isInside ? sy + oh / 2 + labelFs * 0.35 : sy - labelFs * 0.35}
                                  textAnchor="middle"
                                  fill="#0f172a"
                                  fontSize={labelFs}
                                  fontWeight="bold"
                                  fontFamily="sans-serif"
                                  pointerEvents="none"
                                >
                                  {markText}
                                </text>
                              </g>
                            );
                          })()
                        )}
                      </g>
                    );
                  })}

                  {/* Selected Cutout Dynamic Edge Dimension Guides (seldim) */}
                  {selectedHole && (() => {
                    const ow = selectedHole.width || (selectedHole.dia || 160);
                    const oh = selectedHole.height || (selectedHole.dia || 160);
                    const sy = canvasH - selectedHole.y - oh;
                    const cx2 = selectedHole.x + ow / 2;
                    const cy2 = sy + oh / 2;
                    const guideStroke = Math.max(1.8, Math.round(bigDim * 0.0014));

                    return (
                      <g pointerEvents="none" className="select-none">
                        {/* Guide to Bottom Invert (Y coordinate) */}
                        <line
                          x1={cx2}
                          y1={sy + oh}
                          x2={cx2}
                          y2={canvasH}
                          stroke="#2563eb"
                          strokeWidth={guideStroke}
                          strokeDasharray="5 4"
                        />
                        <text
                          x={cx2 + 10}
                          y={(sy + oh + canvasH) / 2}
                          fill="#1d4ed8"
                          fontSize={guideFs}
                          fontWeight="bold"
                          fontFamily="sans-serif"
                        >
                          Y: {Math.round(selectedHole.y)}
                        </text>

                        {/* Guide to Left Face (X coordinate) */}
                        <line
                          x1={0}
                          y1={cy2}
                          x2={selectedHole.x}
                          y2={cy2}
                          stroke="#2563eb"
                          strokeWidth={guideStroke}
                          strokeDasharray="5 4"
                        />
                        <text
                          x={selectedHole.x / 2}
                          y={cy2 - 8}
                          textAnchor="middle"
                          fill="#1d4ed8"
                          fontSize={guideFs}
                          fontWeight="bold"
                          fontFamily="sans-serif"
                        >
                          X: {Math.round(selectedHole.x)}
                        </text>

                        {/* Guide to Right Edge */}
                        <line
                          x1={selectedHole.x + ow}
                          y1={cy2}
                          x2={canvasW}
                          y2={cy2}
                          stroke="#2563eb"
                          strokeWidth={guideStroke}
                          strokeDasharray="5 4"
                          opacity="0.6"
                        />
                        <text
                          x={(selectedHole.x + ow + canvasW) / 2}
                          y={cy2 - 8}
                          textAnchor="middle"
                          fill="#1d4ed8"
                          fontSize={guideFs * 0.9}
                          fontWeight="bold"
                          fontFamily="sans-serif"
                          opacity="0.8"
                        >
                          {Math.round(canvasW - selectedHole.x - ow)}
                        </text>

                        {/* Guide to Top Edge */}
                        <line
                          x1={cx2}
                          y1={0}
                          x2={cx2}
                          y2={sy}
                          stroke="#2563eb"
                          strokeWidth={guideStroke}
                          strokeDasharray="5 4"
                          opacity="0.6"
                        />
                        <text
                          x={cx2 + 10}
                          y={sy / 2}
                          fill="#1d4ed8"
                          fontSize={guideFs * 0.9}
                          fontWeight="bold"
                          fontFamily="sans-serif"
                          opacity="0.8"
                        >
                          {Math.round(canvasH - selectedHole.y - oh)}
                        </text>
                      </g>
                    );
                  })()}

                  {/* Active Freehand Pen Sketch Path */}
                  {activeTool === "pen" && currentPathPts.length > 1 && (
                    <polyline
                      points={currentPathPts.map(p => `${p[0]},${canvasH - p[1]}`).join(" ")}
                      fill="none"
                      stroke="#ea580c"
                      strokeWidth={Math.max(3.5, Math.round(bigDim * 0.003))}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  )}
                </svg>

                {/* Live Floating Cursor Coordinates */}
                {cursorPos && (
                  <div className="absolute left-6 bottom-6 rounded-md bg-background/95 border border-border/80 px-2.5 py-1 text-[11px] font-mono shadow-md backdrop-blur flex items-center gap-2">
                    <span className="text-muted-foreground font-semibold">Position:</span>
                    <span className="text-foreground font-bold">X: {cursorPos.x} mm</span>
                    <span>·</span>
                    <span className="text-foreground font-bold">Y: {cursorPos.y} mm</span>
                  </div>
                )}
              </div>
            </div>

            {/* RIGHT 4 COLS: Clean Properties Inspector & Concrete Summary */}
            <div className="lg:col-span-4 flex flex-col p-4 border-l border-border bg-card/40 backdrop-blur min-h-0 overflow-y-auto space-y-4 font-mono text-xs">
              {/* Card 1: Add Openings Presets */}
              <div className="rounded-xl border border-border/80 bg-background/90 p-3.5 shadow-sm space-y-2.5">
                <span className="font-bold text-foreground text-xs block">Standard Precast Openings</span>
                <div className="flex gap-2">
                  <select
                    className="flex-1 h-8 rounded-lg border border-border bg-muted/30 px-2 text-xs font-mono font-semibold"
                    value={selectedPresetIdx}
                    onChange={e => setSelectedPresetIdx(Number(e.target.value))}
                  >
                    {groupedPresets.map(group => (
                      <optgroup key={group.category} label={group.category}>
                        {group.items.map(({ preset, index }) => (
                          <option key={preset.id} value={index}>
                            {preset.label}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                  <Button
                    size="sm"
                    className="h-8 font-bold gap-1 cursor-pointer bg-primary text-primary-foreground"
                    onClick={() => handleAddPreset(selectedPresetIdx)}
                  >
                    <Plus className="size-3.5" /> Add
                  </Button>
                </div>
              </div>

              {/* Card 2: Selected Opening Fine-Tuning Inspector */}
              {selectedHole ? (
                <div className="rounded-xl border border-primary/40 bg-background/95 p-3.5 shadow-md space-y-3 animate-in fade-in">
                  <div className="flex items-center justify-between border-b border-border/80 pb-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="font-bold text-xs text-foreground truncate">{selectedHole.name}</span>
                      <Badge variant="outline" className="text-[10px] font-mono px-1 py-0 uppercase">{selectedHole.type}</Badge>
                    </div>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="size-7 text-red-500 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                      onClick={() => handleDeleteHole(selectedHole.id)}
                      title="Delete this cutout"
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </div>
                  {/* Mark / ID & Description */}
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div>
                      <label className="block text-muted-foreground text-[10px] uppercase font-bold mb-1">Mark / ID</label>
                      <Input
                        value={selectedHole.id}
                        onChange={e => handleUpdateSelectedHole({ id: e.target.value })}
                        className="h-8 text-xs font-mono font-bold"
                      />
                    </div>
                    <div>
                      <label className="block text-muted-foreground text-[10px] uppercase font-bold mb-1">Description</label>
                      <Input
                        value={selectedHole.name || ""}
                        onChange={e => handleUpdateSelectedHole({ name: e.target.value })}
                        className="h-8 text-xs font-mono"
                      />
                    </div>
                  </div>

                  {/* Dimensions Input */}
                  {selectedHole.type === "circle" ? (
                    <div>
                      <label className="block text-muted-foreground text-[10px] uppercase font-bold mb-1">Diameter Ø (mm)</label>
                      <Input
                        type="number"
                        step={10}
                        value={selectedHole.dia || 160}
                        onChange={e => handleUpdateSelectedHole({ dia: Number(e.target.value), width: Number(e.target.value), height: Number(e.target.value) })}
                        className="h-8 text-xs font-mono font-bold"
                      />
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div>
                        <label className="block text-muted-foreground text-[10px] uppercase font-bold mb-1">Width (mm)</label>
                        <Input
                          type="number"
                          step={25}
                          value={selectedHole.width || 300}
                          onChange={e => handleUpdateSelectedHole({ width: Number(e.target.value) })}
                          className="h-8 text-xs font-mono font-bold"
                        />
                      </div>
                      <div>
                        <label className="block text-muted-foreground text-[10px] uppercase font-bold mb-1">Height (mm)</label>
                        <Input
                          type="number"
                          step={25}
                          value={selectedHole.height || 300}
                          onChange={e => handleUpdateSelectedHole({ height: Number(e.target.value) })}
                          className="h-8 text-xs font-mono font-bold"
                        />
                      </div>
                    </div>
                  )}

                  {/* Position Coordinates (X from Left, Y from Bottom) */}
                  <div className="grid grid-cols-2 gap-2 text-xs pt-1">
                    <div>
                      <label className="block text-muted-foreground text-[10px] uppercase font-bold mb-1">X From Left (mm)</label>
                      <Input
                        type="number"
                        step={snap}
                        value={Math.round(selectedHole.x)}
                        onChange={e => handleUpdateSelectedHole({ x: Number(e.target.value) })}
                        className="h-8 text-xs font-mono font-bold"
                      />
                    </div>
                    <div>
                      <label className="block text-muted-foreground text-[10px] uppercase font-bold mb-1">Y From Invert (mm)</label>
                      <Input
                        type="number"
                        step={snap}
                        value={Math.round(selectedHole.y)}
                        onChange={e => handleUpdateSelectedHole({ y: Number(e.target.value) })}
                        className="h-8 text-xs font-mono font-bold"
                      />
                    </div>
                  </div>

                  {/* Notch Edge Selector if notch */}
                  {selectedHole.edge !== undefined && (
                    <div className="pt-1">
                      <label className="block text-muted-foreground text-[10px] uppercase font-bold mb-1">Notch Cut Edge</label>
                      <select
                        value={selectedHole.edge || "top"}
                        onChange={e => handleUpdateSelectedHole({ edge: e.target.value as any })}
                        className="w-full h-8 rounded-lg border border-border bg-background px-2 text-xs font-mono"
                      >
                        <option value="top">Top Edge</option>
                        <option value="bottom">Bottom Edge</option>
                        <option value="left">Left Edge</option>
                        <option value="right">Right Edge</option>
                      </select>
                    </div>
                  )}

                  {/* Angled Corner Selector if cut */}
                  {selectedHole.type === "cut" && (
                    <div className="grid grid-cols-2 gap-2 text-xs pt-1">
                      <div>
                        <label className="block text-muted-foreground text-[10px] uppercase font-bold mb-1">Corner</label>
                        <select
                          value={selectedHole.corner || "br"}
                          onChange={e => handleUpdateSelectedHole({ corner: e.target.value as any })}
                          className="w-full h-8 rounded-lg border border-border bg-background px-2 text-xs font-mono"
                        >
                          <option value="bl">Bottom-Left (BL)</option>
                          <option value="br">Bottom-Right (BR)</option>
                          <option value="tl">Top-Left (TL)</option>
                          <option value="tr">Top-Right (TR)</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-muted-foreground text-[10px] uppercase font-bold mb-1">Angle (°)</label>
                        <Input
                          type="number"
                          step={5}
                          min={15}
                          max={75}
                          value={selectedHole.angle || 65}
                          onChange={e => handleUpdateSelectedHole({ angle: Number(e.target.value) })}
                          className="h-8 text-xs font-mono font-bold"
                        />
                      </div>
                    </div>
                  )}
                </div>
              ) : null}

              {/* Card 3: Concrete & Mould Summary */}
              <div className="rounded-xl bg-muted/40 p-3.5 space-y-1.5 text-xs text-muted-foreground border border-border/70">
                <div className="font-bold text-foreground text-xs mb-2">Concrete & Mould Take-Off</div>
                <div className="flex justify-between">
                  <span>Gross Face Concrete:</span>
                  <span className="font-bold text-foreground">{grossConcM3.toFixed(3)} m³</span>
                </div>
                <div className="flex justify-between text-red-500 font-semibold">
                  <span>Deduction from Cutouts:</span>
                  <span>-{voidConcM3.toFixed(3)} m³</span>
                </div>
                <div className="flex justify-between border-t border-border/80 pt-1.5 font-bold text-foreground">
                  <span>Net Precast Concrete:</span>
                  <span className="text-primary text-xs font-extrabold">{netConcM3.toFixed(3)} m³</span>
                </div>
                <div className="flex justify-between">
                  <span>Net Weight (@ 2400 kg/m³):</span>
                  <span className="font-bold text-foreground">{(netConcM3 * 2.4).toFixed(2)} tonnes</span>
                </div>
                <div className="flex justify-between text-blue-600 dark:text-blue-400 font-semibold">
                  <span>Mould Block-Outs:</span>
                  <span className="font-bold">{holes.length} units</span>
                </div>

              </div>
            </div>
          </div>
        )}

        {/* TAB 2: AUTOCAD & PDF SPECIFICATIONS IMPORT */}
        {mainTab === "cad" && (
          <div className="flex-1 p-6 overflow-y-auto space-y-6 font-mono text-xs max-w-5xl mx-auto w-full">
            {/* Header & Target Element Action Bar */}
            <div className="rounded-xl border border-border/80 bg-card p-3 shadow-2xs flex items-center justify-between flex-wrap gap-2.5">
              <div className="flex items-center gap-2">
                <span className="size-2 rounded-full bg-amber-500 animate-pulse" />
                <span className="text-xs font-bold text-foreground">
                  AutoCAD & PDF Specifications
                </span>
                <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                  Target: {selectedTargetMark}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".dxf,.dwg,.pdf,.txt"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    setCadFileName(file.name);
                    setIsParsingCad(true);
                    try {
                      const isPdf = file.name.toLowerCase().endsWith(".pdf") || file.type === "application/pdf";
                      if (isPdf) {
                        const url = URL.createObjectURL(file);
                        setPdfBlobUrl(url);
                        setCustomSpecs(prev => Array.from(new Set([...prev, `PDF Technical Drawing: ${file.name}`])));
                        toast.success(`Loaded PDF drawing: ${file.name}`);
                      } else {
                        const text = await file.text();
                        const extracted = parseDxfContent(text, file.name);
                        setImportedCadData(extracted);
                        if (extracted.bbsRows && extracted.bbsRows.length > 0) {
                          setCustomBars(extracted.bbsRows.map((r, i) => ({
                            id: `cad-bar-${i}`,
                            mark: r.mark || `C-${i + 1}`,
                            desc: `CAD Bar T${r.dia}`,
                            dia: r.dia,
                            shape: r.shape || "M_00",
                            count: r.qty || 1,
                            cutLengthMm: r.length || dynLength - 50,
                            totalLengthM: Number((((r.qty || 1) * (r.length || dynLength - 50)) / 1000).toFixed(2)),
                            totalWeightKg: Number((((r.qty || 1) * ((r.length || dynLength - 50) / 1000) * ((r.dia * r.dia) / 162))).toFixed(2)),
                          })));
                          setIsBbsOverridden(true);
                          toast.success(`Extracted ${extracted.bbsRows.length} rebar marks from AutoCAD!`);
                        }
                        const newSpecs: string[] = [`AutoCAD DWG/DXF: ${file.name}`];
                        if (extracted.drawingNo) newSpecs.push(`Drawing No: ${extracted.drawingNo}`);
                        if (extracted.drawingTitle) newSpecs.push(`Drawing Title: ${extracted.drawingTitle}`);
                        if (extracted.grade) newSpecs.push(`Concrete Grade: ${extracted.grade}`);
                        if (extracted.features) extracted.features.forEach(f => newSpecs.push(`CAD Feature: ${f}`));
                        if (extracted.rawNotes) extracted.rawNotes.slice(0, 8).forEach(n => newSpecs.push(`CAD Note: ${n}`));
                        setCustomSpecs(prev => Array.from(new Set([...prev, ...newSpecs])));
                        toast.success(`Loaded AutoCAD DXF: ${file.name} (${extracted.entities2D?.length || 0} entities)!`);
                      }
                    } catch (err: any) {
                      toast.error(`Error reading ${file.name}: ${err?.message || "Invalid file"}`);
                    } finally {
                      setIsParsingCad(false);
                    }
                  }}
                />
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={isParsingCad}
                  className="h-8 gap-1.5 font-bold cursor-pointer text-xs"
                >
                  <Upload className="size-3.5" />
                  <span>{isParsingCad ? "Reading File..." : "Choose CAD (.dxf) / PDF File"}</span>
                </Button>
              </div>
            </div>

            {/* Visual Viewport: CAD 2D Canvas OR PDF Embed */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="font-bold text-foreground text-xs uppercase tracking-wide flex items-center gap-1.5">
                  <Eye className="size-4 text-primary" />
                  <span>Drawing Visual Viewport</span>
                </h4>
                {cadFileName && (
                  <span className="font-mono text-xs text-muted-foreground">
                    Loaded: <b className="text-foreground">{cadFileName}</b>
                  </span>
                )}
              </div>

              {importedCadData?.entities2D && importedCadData.entities2D.length > 0 ? (
                <CadViewport
                  entities={importedCadData.entities2D}
                  bounds={importedCadData.bounds}
                  elementWidth={dynLength}
                  elementHeight={dynHeight}
                />
              ) : pdfBlobUrl ? (
                <div className="relative w-full h-[460px] rounded-xl border border-border overflow-hidden bg-card shadow-inner">
                  <iframe src={pdfBlobUrl} className="w-full h-full border-0" title="PDF Drawing Viewer" />
                </div>
              ) : (
                /* Sleek Empty State with Quick Sample CAD Loader */
                <div className="rounded-xl border border-dashed border-border bg-card p-8 text-center space-y-4">
                  <div className="size-12 rounded-xl bg-primary/10 text-primary border border-primary/20 grid place-items-center mx-auto">
                    <FileCode className="size-6" />
                  </div>
                  <div className="space-y-0.5">
                    <p className="font-bold text-foreground text-xs">No Drawing Loaded</p>
                    <p className="text-xs text-muted-foreground max-w-md mx-auto">
                      Upload an AutoCAD DXF or structural PDF drawing to view blueprint and extract BBS.
                    </p>
                  </div>
                  <div className="flex items-center justify-center gap-2 pt-2">
                    <Button
                      size="sm"
                      variant="outline"
                      className="cursor-pointer gap-1.5 font-bold text-xs"
                      onClick={() => {
                        // Generate sample CAD drawing entities for demonstration
                        const sampleW = dynLength || 2750;
                        const sampleH = dynHeight || 3130;
                        const sampleEntities: CadEntity2D[] = [
                          // Outer perimeter
                          { type: "line", x1: 0, y1: 0, x2: sampleW, y2: 0, layer: "WALL_OUTLINE" },
                          { type: "line", x1: sampleW, y1: 0, x2: sampleW, y2: sampleH, layer: "WALL_OUTLINE" },
                          { type: "line", x1: sampleW, y1: sampleH, x2: 0, y2: sampleH, layer: "WALL_OUTLINE" },
                          { type: "line", x1: 0, y1: sampleH, x2: 0, y2: 0, layer: "WALL_OUTLINE" },
                          // Top bearing shelf / corbel line
                          { type: "line", x1: 0, y1: sampleH - 200, x2: sampleW, y2: sampleH - 200, layer: "CORBEL_NIB" },
                          // Pipe Sleeve Opening (Ø160)
                          { type: "circle", cx: sampleW / 2, cy: sampleH / 2, r: 80, layer: "PIPE_PENETRATION" },
                          { type: "circle", cx: sampleW / 2, cy: sampleH / 2, r: 88, layer: "SLEEVE_RING" },
                          // Top Notch Overflow (300×150)
                          { type: "line", x1: sampleW / 2 - 150, y1: sampleH, x2: sampleW / 2 - 150, y2: sampleH - 150, layer: "TOP_NOTCH" },
                          { type: "line", x1: sampleW / 2 - 150, y1: sampleH - 150, x2: sampleW / 2 + 150, y2: sampleH - 150, layer: "TOP_NOTCH" },
                          { type: "line", x1: sampleW / 2 + 150, y1: sampleH - 150, x2: sampleW / 2 + 150, y2: sampleH, layer: "TOP_NOTCH" },
                          // Rebar mesh indications
                          { type: "line", x1: 50, y1: 50, x2: sampleW - 50, y2: 50, layer: "REBAR_GRID" },
                          { type: "line", x1: 50, y1: 250, x2: sampleW - 50, y2: 250, layer: "REBAR_GRID" },
                          { type: "line", x1: 50, y1: 50, x2: 50, y2: sampleH - 50, layer: "REBAR_GRID" },
                          { type: "line", x1: 250, y1: 50, x2: 250, y2: sampleH - 50, layer: "REBAR_GRID" },
                          { type: "line", x1: sampleW - 50, y1: 50, x2: sampleW - 50, y2: sampleH - 50, layer: "REBAR_GRID" },
                          // Text labels
                          { type: "text", x: sampleW / 2 - 120, y: sampleH / 2 + 105, text: "Ø160 INLET SLEEVE", height: 28 },
                          { type: "text", x: sampleW / 2 - 100, y: sampleH - 180, text: "300×150 NOTCH", height: 28 },
                          { type: "text", x: 60, y: 80, text: `${selectedTargetMark} PRECAST PANEL · ${sampleW}×${sampleH}mm`, height: 32 },
                        ];
                        setImportedCadData({
                          fileName: `Sample_${selectedTargetMark}_Drawing.dxf`,
                          productType: "tank",
                          elementType: "panel",
                          dimensions: { width: sampleW, height: sampleH, thickness: dynThickness },
                          features: ["Ø160 Core Inlet Sleeve", "300×150 Top Notch Overflow", "IS 456 Trimmer Cage"],
                          bbsRows: [
                            { mark: "V1", dia: 12, shape: "M_17A", length: sampleH + 150, qty: 16 },
                            { mark: "H1", dia: 10, shape: "M_00", length: sampleW - 50, qty: 22 },
                            { mark: "U1", dia: 8, shape: "M_17", length: 450, qty: 18 },
                            { mark: "TR-T1", dia: 12, shape: "M_00", length: 1200, qty: 4 },
                            { mark: "TR-S1", dia: 12, shape: "M_00", length: 1200, qty: 4 },
                          ],
                          confidence: 1,
                          rawNotes: [
                            `Sample AutoCAD drawing loaded for ${selectedTargetMark}`,
                            `Dimensions: ${sampleW} × ${sampleH} × ${dynThickness} mm`,
                            "Reinforcement Fe500D per IS 1786",
                          ],
                          entities2D: sampleEntities,
                          bounds: { minX: 0, minY: 0, maxX: sampleW, maxY: sampleH },
                        });
                        setCadFileName(`Sample_${selectedTargetMark}_Drawing.dxf`);
                        setCustomSpecs(prev => Array.from(new Set([
                          ...prev,
                          `AutoCAD Drawing: Sample_${selectedTargetMark}_Drawing.dxf`,
                          `Target Element: ${selectedTargetMark} (${sampleW}×${sampleH}mm)`,
                          "Penetration: Ø160 Core Inlet Sleeve",
                          "Cutout: 300×150 Top Notch Overflow",
                        ])));
                        toast.success(`Loaded Sample ${selectedTargetMark} AutoCAD drawing with 2D ModelSpace preview!`);
                      }}
                    >
                      <Zap className="size-3.5 text-amber-500" />
                      <span>Load Sample {selectedTargetMark} CAD Preview</span>
                    </Button>
                    <Button
                      size="sm"
                      className="cursor-pointer gap-1.5 font-bold text-xs"
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <Upload className="size-3.5" />
                      <span>Browse Local DXF / PDF File</span>
                    </Button>
                  </div>
                </div>
              )}
            </div>


          </div>
        )}

        {/* TAB 3: BBS REBAR SCHEDULE WITH MANUAL OVERRIDE */}
        {mainTab === "bbs" && (
          <div className="flex-1 p-6 overflow-y-auto space-y-4 font-mono text-xs max-w-5xl mx-auto w-full">
            <div className="flex items-center justify-between border-b border-border pb-3 flex-wrap gap-2">
              <div>
                <h3 className="text-base font-bold text-foreground flex items-center gap-2">
                  <Table className="size-5 text-emerald-500" />
                  <span>Bar Bending Schedule (BBS) · Fully Editable</span>
                </h3>
              </div>

              <div className="flex items-center gap-3">
                <div className="text-right">
                  <span className="text-[10px] text-muted-foreground block">Net Steel Weight ({activeBars.length} marks)</span>
                  <span className="text-sm font-extrabold text-primary">{activeSteelWeightKg.toFixed(2)} kg</span>
                </div>
              </div>
            </div>

            {/* Mode Banner & Quick Action Buttons */}
            <div className="flex items-center justify-between rounded-xl border border-border bg-card p-3 flex-wrap gap-2">
              <div className="flex items-center gap-2">
                {isBbsOverridden ? (
                  <Badge variant="outline" className="border-amber-500 text-amber-600 bg-amber-500/10 font-bold gap-1 py-1">
                    <Zap className="size-3 text-amber-500" />
                    <span>Manual Custom BBS Override Active</span>
                  </Badge>
                ) : (
                  <Badge variant="outline" className="border-emerald-500 text-emerald-600 bg-emerald-500/10 font-bold gap-1 py-1">
                    <CheckCircle2 className="size-3 text-emerald-500" />
                    <span>Live Calculated from 3D Model Cutouts & IS Standards</span>
                  </Badge>
                )}
                <span className="text-[11px] text-muted-foreground">
                  {isBbsOverridden
                    ? "Will substitute standard wall reinforcement in Configurator & BOQ."
                    : "Edit any cell below to switch to manual custom schedule."}
                </span>
              </div>

              <div className="flex items-center gap-2">
                {isBbsOverridden && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={handleResetBBS}
                    className="h-7 text-xs font-semibold cursor-pointer text-muted-foreground hover:text-foreground"
                  >
                    Reset to Auto
                  </Button>
                )}
                <Button
                  size="sm"
                  onClick={handleAddCustomBar}
                  className="h-7 text-xs font-bold gap-1 cursor-pointer bg-primary text-primary-foreground"
                >
                  <Plus className="size-3.5" />
                  <span>+ Add Bar Row</span>
                </Button>
              </div>
            </div>

            {/* Editable BBS Schedule Table */}
            <div className="rounded-xl border border-border overflow-hidden bg-card shadow-sm">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-muted/50 border-b border-border text-[11px] text-muted-foreground uppercase font-semibold">
                  <tr>
                    <th className="p-2 w-24">Mark</th>
                    <th className="p-2">Description</th>
                    <th className="p-2 w-20 text-center">Dia</th>
                    <th className="p-2 w-24 text-center">Shape</th>
                    <th className="p-2 w-20 text-right">Count</th>
                    <th className="p-2 w-28 text-right">Cut Length (mm)</th>
                    <th className="p-2 w-24 text-right">Total (m)</th>
                    <th className="p-2 w-24 text-right">Weight (kg)</th>
                    <th className="p-2 w-10 text-center"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {activeBars.map((bar, bIdx) => (
                    <tr key={bIdx} className="hover:bg-muted/20">
                      <td className="p-2">
                        <Input
                          value={bar.mark}
                          onChange={e => handleUpdateCustomBar(bIdx, { mark: e.target.value })}
                          className="h-7 text-xs font-bold font-mono px-1.5"
                        />
                      </td>
                      <td className="p-2">
                        <Input
                          value={bar.desc || ""}
                          onChange={e => handleUpdateCustomBar(bIdx, { desc: e.target.value })}
                          className="h-7 text-xs px-1.5"
                        />
                      </td>
                      <td className="p-2 text-center">
                        <select
                          value={bar.dia}
                          onChange={e => handleUpdateCustomBar(bIdx, { dia: Number(e.target.value) })}
                          className="h-7 w-full rounded border border-border bg-background px-1 text-xs font-bold text-center font-mono cursor-pointer"
                        >
                          {[8, 10, 12, 16, 20, 25, 32].map(d => (
                            <option key={d} value={d}>T{d}</option>
                          ))}
                        </select>
                      </td>
                      <td className="p-2 text-center">
                        <select
                          value={bar.shape || "M_00"}
                          onChange={e => handleUpdateCustomBar(bIdx, { shape: e.target.value })}
                          className="h-7 w-full rounded border border-border bg-background px-1 text-xs text-center font-mono cursor-pointer"
                        >
                          {["M_00", "M_17", "M_17A", "Shape 10", "Shape 12", "M_T1", "M_T2", "Lifting Loop"].map(s => (
                            <option key={s} value={s}>{s}</option>
                          ))}
                        </select>
                      </td>
                      <td className="p-2 text-right">
                        <Input
                          type="number"
                          min={1}
                          value={bar.count}
                          onChange={e => handleUpdateCustomBar(bIdx, { count: Math.max(1, Number(e.target.value)) })}
                          className="h-7 text-xs text-right font-bold font-mono px-1.5"
                        />
                      </td>
                      <td className="p-2 text-right">
                        <Input
                          type="number"
                          step={25}
                          min={50}
                          value={bar.cutLengthMm || bar.length || 1000}
                          onChange={e => handleUpdateCustomBar(bIdx, { cutLengthMm: Math.max(50, Number(e.target.value)), length: Math.max(50, Number(e.target.value)) })}
                          className="h-7 text-xs text-right font-bold font-mono px-1.5"
                        />
                      </td>
                      <td className="p-2 text-right font-mono text-muted-foreground">
                        {(((bar.count || 1) * (bar.cutLengthMm || bar.length || 1000)) / 1000).toFixed(2)}
                      </td>
                      <td className="p-2 text-right font-bold text-foreground font-mono">
                        {((bar.count || 1) * ((bar.cutLengthMm || bar.length || 1000) / 1000) * (((bar.dia || 10) * (bar.dia || 10)) / 162)).toFixed(2)}
                      </td>
                      <td className="p-2 text-center">
                        <Button
                          size="icon"
                          variant="ghost"
                          className="size-6 text-muted-foreground hover:text-red-500 cursor-pointer"
                          onClick={() => handleDeleteCustomBar(bIdx)}
                          title="Delete Bar Row"
                        >
                          <Trash2 className="size-3" />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Total Steel Summary Strip */}
            <div className="flex items-center justify-between rounded-xl bg-muted/40 p-3 border border-border text-xs">
              <span className="font-semibold text-muted-foreground">
                Total Rebar Marks: <b className="text-foreground">{activeBars.length}</b> · Total Bars Count: <b className="text-foreground">{activeBars.reduce((s, b) => s + (Number(b.count) || 0), 0)} Nos</b>
              </span>
              <span className="font-bold text-foreground">
                Total Steel Weight: <span className="text-primary text-sm font-extrabold">{activeSteelWeightKg.toFixed(2)} kg</span>
              </span>
            </div>
          </div>
        )}
      </div>

      {/* 4. STUDIO BOTTOM ACTION DOCK */}
      <footer className="h-12 border-t border-border bg-card/95 px-4 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <span className="text-xs font-mono text-muted-foreground">
            {holes.length} cutouts on element
          </span>
          <span className="text-muted-foreground">·</span>
          {attentionCount === 0 ? (
            <span className="flex items-center gap-1.5 text-emerald-600 font-bold text-xs">
              <CheckCircle2 className="size-4" />
              <span>Compliant with IS Standards</span>
            </span>
          ) : (
            <span className="flex items-center gap-1.5 text-amber-600 font-bold text-xs">
              <AlertTriangle className="size-4" />
              <span>{attentionCount} Review Notice(s)</span>
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onClose}
            className="cursor-pointer h-8 text-xs font-semibold"
          >
            Cancel
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={handleSaveAndApply}
            className="gap-1.5 font-bold cursor-pointer bg-primary text-primary-foreground shadow-xs h-8 text-xs"
          >
            <Check className="size-4" />
            <span>Apply & Synchronize 3D Model</span>
          </Button>
        </div>
      </footer>
    </div>
  );
}
