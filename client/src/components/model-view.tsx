import { useEffect, useMemo, useRef, useState } from "react";
import {
  Box as BoxIcon,
  Check,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Edit3,
  Eye,
  Focus,
  Layers3,
  Maximize2,
  Minimize2,
  Minus,
  MoveHorizontal,
  Plus,
  RotateCcw,
  Ruler,
  Sliders,
  Sparkles,
  Trash2,
  X,
  Zap,
  Scissors,
  FileCode,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { CollapseButton, Rail, usePanel } from "@/components/collapsible";
import { cn } from "@/lib/utils";
import {
  REBAR_SETS,
  rodSet,
  rodShape,
  type Box,
  type Inputs,
  type RebarSet,
  type Rod,
} from "@/lib/engine";
import { ShapeSketch } from "@/components/drawing-sheets";
import { ElementFreeSketchModal } from "./element-free-sketch-modal";
import type { ElementHole, CalculatedElementBBS } from "@/lib/element-sketch-bbs";
import { getBayPieces, type PanelPiece } from "@/lib/products/wall-catalog";
import { syncSidesFromBays } from "@/lib/topography-survey-db";
import {
  basis,
  bounds,
  chainStops,
  clip,
  dot,
  inRange,
  project,
  toScreen,
  visibleEdges,
  VIEWS,
  type Camera,
  type Poly,
  type Vec,
} from "@/lib/projection";

export const SET_COLOR: Record<RebarSet, string> = {
  Horizontal: "var(--rebar-h)",
  Vertical: "var(--rebar-v)",
  Links: "var(--rebar-link)",
  "Joint bars": "var(--rebar-joint)",
  "Edge bars": "var(--rebar-edge)",
  "Bent bars": "var(--rebar-bent)",
  "U-bars": "var(--rebar-ubar)",
  "L-bars / Dowels": "var(--rebar-dowel)",
  "Lifting bars": "var(--rebar-lift)",
  "PT ducts": "var(--rebar-duct)",
};

export const SHAPE_NAMES: Record<string, string> = {
  M_00: "Straight bar",
  M_17: "U-bar (top rim & perimeter)",
  M_17A: "L-bar (starter dowel)",
  "Shape 10": "Cranked corbel bar",
  "Shape 1": "PT duct anchor trimmer",
  "Shape 12": "Manhole corner diagonal bar",
  M_T1: "Closed corbel link (135°)",
  M_T2: "Closed rectangular link",
  "PT Duct": "30mm Corrugated PT duct",
  "Lifting Anchor": "5t Lifting anchor",
  "Lifting Loop": "Central lifting loop",
  "Lifting Strand": "Roof lifting strand",
};

export type PieceDimensionInfo = {
  mark: string;
  name: string;
  group: string;
  item?: number | undefined;
  length: number;
  width: number;
  height: number;
  thickness: number;
  baseThickness?: number | undefined;
  baseProj?: number | undefined;
  coverThickness?: number | undefined;
  volumeM3: number;
  weightTonnes: number;
  isCustom: boolean;
  pipeHole?: string | undefined;
  holeFace?: string | undefined;
  holeX?: number | undefined;
  holeZ?: number | undefined;
  siteCut?: string | undefined;
  hasCover?: boolean | undefined;
  grade?: string | undefined;
  bayAngle?: number | undefined;
  groundDelta?: number | undefined;
  holes?: ElementHole[] | undefined;
  customSpecs?: string[] | undefined;
  columnType?: "h-col" | "corner-col" | "angle-col" | "end-col" | "t-col" | "gate-col" | "custom";
  grooveWidth?: number | undefined;
  grooveDepth?: number | undefined;
  embedmentDepth?: number | undefined;
  cornerAngle?: number | undefined;
  cornerChamfer?: number | undefined;
  rebateOffset?: number | undefined;
  rebarDia?: number | undefined;
  rebarCount?: number | undefined;
  tieSpacing?: number | undefined;
  socketDepth?: number | undefined;
  footingLength?: number | undefined;
  footingWidth?: number | undefined;
};

/**
 * Robust numerical dimension input that allows free text entry, backspacing to empty,
 * typing e.g. '8000' without prematurely snapping to 100, and auto-selecting on click.
 */
export function DimensionInput({
  value,
  min = 10,
  max = 50000,
  step = 10,
  unit = "mm",
  onChange,
  className,
  allowNegative = false,
}: {
  value: number;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  onChange: (val: number) => void;
  className?: string;
  allowNegative?: boolean;
}) {
  const [localStr, setLocalStr] = useState<string>(String(Math.round(value)));
  const [isFocused, setIsFocused] = useState<boolean>(false);

  useEffect(() => {
    if (!isFocused) {
      setLocalStr(String(Math.round(value)));
    }
  }, [value, isFocused]);

  const commit = (raw: string) => {
    const trimmed = raw.trim();
    if (trimmed === "" || trimmed === "-") {
      setLocalStr(String(Math.round(value)));
      return;
    }
    const num = Number(trimmed);
    if (isNaN(num)) {
      setLocalStr(String(Math.round(value)));
      return;
    }
    const effectiveMin = allowNegative ? min : Math.max(0, min);
    const clamped = Math.min(max, Math.max(effectiveMin, Math.round(num)));
    setLocalStr(String(clamped));
    onChange(clamped);
  };

  return (
    <div className="inline-flex items-center gap-0.5 font-bold text-foreground">
      <input
        type="text"
        inputMode="numeric"
        value={localStr}
        onFocus={(e) => {
          setIsFocused(true);
          e.target.select();
        }}
        onChange={(e) => {
          const val = e.target.value;
          const regex = allowNegative ? /^-?\d*$/ : /^\d*$/;
          if (val === "" || regex.test(val)) {
            setLocalStr(val);
            const num = Number(val);
            if (!isNaN(num) && val !== "" && val !== "-") {
              const effectiveMin = allowNegative ? min : Math.max(0, min);
              if (num >= effectiveMin && num <= max) {
                onChange(Math.round(num));
              }
            }
          }
        }}
        onBlur={(e) => {
          setIsFocused(false);
          commit(e.target.value);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            (e.target as HTMLInputElement).blur();
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            const cur = Number(localStr) || value;
            commit(String(cur + step));
          } else if (e.key === "ArrowDown") {
            e.preventDefault();
            const cur = Number(localStr) || value;
            commit(String(cur - step));
          }
        }}
        className={cn(
          "h-5 w-16 rounded border border-border bg-background px-1 text-right font-bold text-[10px] text-foreground focus:ring-1 focus:ring-primary outline-none transition-colors",
          className,
        )}
      />
      {unit && <span className="text-[9px] text-muted-foreground">{unit}</span>}
    </div>
  );
}

export function getPieceDimensionInfo(
  box: Box,
  inputs?: Inputs,
  productKey?: string,
  boxes: Box[] = [],
): PieceDimensionInfo {
  const relatedBoxes = boxes.filter(
    (b) => b.group === box.group && (box.item === undefined || b.item === box.item),
  );
  const totalVolumeM3 =
    relatedBoxes.length > 0
      ? relatedBoxes.reduce((sum, b) => sum + (b.w * b.d * b.h) / 1e9, 0)
      : (box.w * box.d * box.h) / 1e9;
  const weightTonnes = totalVolumeM3 * 2.4;
  const currentGrade = String(inputs?.["grade"] ?? "M35");

  if (productKey === "drain") {
    const rawPieces = inputs?.["piecesConfig"];
    if (rawPieces) {
      try {
        const pieces = JSON.parse(String(rawPieces));
        if (Array.isArray(pieces) && pieces.length > 0) {
          const piece = pieces[box.item ?? 0] || pieces[0]!;
          const isCustom =
            piece.type === "custom" ||
            (piece.pipeHole && piece.pipeHole !== "None") ||
            (piece.siteCut && piece.siteCut !== "None") ||
            piece.customBBS;
          const isCover = (box.group || "").toLowerCase().includes("cover");
          const isBedding = (box.group || "").toLowerCase().includes("bedding");
          const isCatchpit = (box.group || "").toLowerCase().includes("catchpit");
          const elementName = isCover
            ? "Precast Concrete Cover Slab"
            : isBedding
              ? "Lean Concrete Bedding Layer"
              : isCatchpit
                ? "Precast Inspection Catchpit Chamber"
                : isCustom
                  ? "Customized U-Drain Unit"
                  : "Standard Modular U-Trough";

          return {
            mark:
              piece.mark ||
              (isCover
                ? `UD-${String((box.item ?? 0) + 1).padStart(2, "0")} Cover`
                : `UD-${String((box.item ?? 0) + 1).padStart(2, "0")}`),
            name: elementName,
            group: box.group,
            item: box.item,
            length: piece.length || Number(inputs?.["unitLength"]) || Math.round(box.w),
            width: piece.width || Number(inputs?.["width"]) || 600,
            height: piece.depth || Number(inputs?.["depth"]) || 600,
            thickness: piece.wallT || Number(inputs?.["wallT"]) || 100,
            baseThickness: piece.baseT || Number(inputs?.["baseT"]) || 100,
            coverThickness: piece.coverT || Number(inputs?.["coverT"]) || 100,
            volumeM3: totalVolumeM3,
            weightTonnes,
            isCustom: !!isCustom,
            pipeHole: piece.pipeHole,
            holeFace: piece.holeFace,
            holeX: piece.holeX,
            holeZ: piece.holeZ,
            siteCut: piece.siteCut,
            hasCover: piece.hasCover !== undefined ? piece.hasCover : inputs?.["cover"] !== "No",
            holes: piece.holes || [],
            grade: currentGrade,
          };
        }
      } catch {}
    }
    const isCover = (box.group || "").toLowerCase().includes("cover");
    return {
      mark:
        box.item !== undefined
          ? isCover
            ? `Unit #${box.item + 1} Cover`
            : `Unit #${box.item + 1}`
          : isCover
            ? "Precast Cover Slab"
            : "Standard U-Drain Run",
      name: isCover ? "Precast Concrete Cover Slab" : "Precast Concrete U-Drain Channel",
      group: box.group,
      item: box.item,
      length: Number(inputs?.["length"]) || Number(inputs?.["run"]) || Math.round(box.w),
      width: Number(inputs?.["width"]) || Math.round(box.d),
      height: Number(inputs?.["depth"]) || Math.round(box.h),
      thickness: Number(inputs?.["wallT"]) || 100,
      baseThickness: Number(inputs?.["baseT"]) || 100,
      coverThickness: Number(inputs?.["coverT"]) || 100,
      volumeM3: totalVolumeM3,
      weightTonnes,
      isCustom: false,
      hasCover: inputs?.["cover"] !== "No",
      grade: currentGrade,
    };
  }

  if (productKey === "wall") {
    const rawBays = inputs?.["baysConfig"];
    if (rawBays) {
      try {
        const bays = JSON.parse(String(rawBays));
        if (Array.isArray(bays) && bays.length > 0) {
          const itemNum = box.item ?? 0;
          const isFooting =
            box.group.toLowerCase().includes("footing") || box.group.startsWith("PF-");
          const isPost =
            box.group.toLowerCase().includes("post") || box.group.toLowerCase().includes("col");
          const isRetaining =
            box.group.toLowerCase().includes("retaining") || box.group.includes("RW");
          const isCoping = box.group.toLowerCase().includes("coping") || box.group.includes("CW");

          const bayIndex =
            isFooting || isPost
              ? Math.min(bays.length - 1, itemNum)
              : Math.min(bays.length - 1, Math.floor(itemNum / 20));
          const pieceIndex = itemNum % 20;

          const bay = bays[bayIndex] || bays[0]!;
          let len = bay.length || 6820;
          let h = Number(inputs?.["height"]) || 2400;
          let t = Number(inputs?.["thickness"]) || 120;
          let isCustomPiece =
            !!box.isCustom ||
            (bay.angle !== undefined && bay.angle !== 0) ||
            (bay.groundDelta !== undefined && bay.groundDelta !== 0);

          let piece: any = null;
          let colType:
            "h-col" | "corner-col" | "angle-col" | "end-col" | "t-col" | "gate-col" | "custom" =
            "h-col";
          let postSpec = bay.post;

          if (isFooting) {
            len = bay.footing?.length || 2500;
            t = bay.footing?.width || 1250;
            h = bay.footing?.socketDepth || 500;
          } else if (isPost) {
            const isCornerPost =
              postSpec?.type === "corner-col" ||
              (bay.angle !== undefined && Math.abs(bay.angle) === 90);
            const isAnglePost =
              !isCornerPost &&
              (postSpec?.type === "angle-col" ||
                (bay.angle !== undefined && Math.abs(bay.angle) > 0.5));
            const isGatePost = postSpec?.type === "gate-col" || bay.isGate;
            const isEndPost =
              postSpec?.type === "end-col" || bayIndex === 0 || bayIndex === bays.length - 1;

            colType = isGatePost
              ? "gate-col"
              : isCornerPost
                ? "corner-col"
                : isAnglePost
                  ? "angle-col"
                  : isEndPost && postSpec?.type === "end-col"
                    ? "end-col"
                    : postSpec?.type || "h-col";
            len = postSpec?.width || (isCornerPost ? 350 : 250);
            t = postSpec?.depth || 350;
            h = postSpec?.height || Number(inputs?.["postHeight"]) || Math.round(box.h) || 3400;
          } else {
            const bayPieces = bay.pieces || [];
            piece =
              bayPieces[pieceIndex] ||
              bayPieces.find(
                (p: any) =>
                  box.group.toLowerCase().includes(p.name?.toLowerCase() || "") ||
                  (isRetaining && p.isRetaining),
              ) ||
              bayPieces[0];
            if (piece) {
              len = piece.width || bay.length || 6820;
              h = piece.height || 1200;
              t = piece.thickness || (piece.isRetaining ? 150 : 120);
              isCustomPiece =
                isCustomPiece ||
                !!piece.isCustom ||
                piece.type === "custom_slab" ||
                (piece.name && piece.name.toLowerCase().includes("custom"));
            }
          }

          const isCornerPost = isPost && colType === "corner-col";
          const isAnglePost = isPost && colType === "angle-col";
          const isGatePost = isPost && colType === "gate-col";
          const isEndPost = isPost && colType === "end-col";

          const mark = isFooting
            ? `Footing PF-${String(bayIndex + 1).padStart(2, "0")}`
            : isPost
              ? isCornerPost
                ? `Corner Col C-${String(bayIndex + 1).padStart(2, "0")}`
                : isAnglePost
                  ? `Angle Col A-${String(bayIndex + 1).padStart(2, "0")}`
                  : isGatePost
                    ? `Gate Col G-${String(bayIndex + 1).padStart(2, "0")}`
                    : isEndPost
                      ? `End Col E-${String(bayIndex + 1).padStart(2, "0")}`
                      : `H-Col Post #${bayIndex + 1}`
              : `Bay #${bayIndex + 1} · ${box.group.replace(/^Bay-\d+-/, "")}`;

          const name = isFooting
            ? "Precast Pocket Footing"
            : isPost
              ? isCornerPost
                ? "Precast 90° Corner Column"
                : isAnglePost
                  ? `Precast Angle Column (${bay.angle || 45}°)`
                  : isGatePost
                    ? "Precast Heavy Gate Column"
                    : isEndPost
                      ? "Precast Terminal End Column"
                      : "Prestressed Modular H-Column"
              : isRetaining
                ? "Precast Retaining Panel (HCRW)"
                : isCoping
                  ? "Precast Coping Cap Beam"
                  : isCustomPiece
                    ? "Customized Wall Panel"
                    : "Prestressed HCS Wall Panel";

          return {
            mark,
            name,
            group: box.group,
            item: box.item,
            length: len,
            width: t,
            height: h,
            thickness: t,
            volumeM3: totalVolumeM3,
            weightTonnes,
            isCustom: isCustomPiece,
            bayAngle: bay.angle,
            groundDelta: bay.groundDelta,
            holes:
              (isFooting ? bay.footing?.holes : isPost ? bay.post?.holes : piece?.holes || []) ||
              [],
            columnType: colType,
            grooveWidth: postSpec?.grooveWidth || 130,
            grooveDepth: postSpec?.grooveDepth || 40,
            embedmentDepth: postSpec?.embedmentDepth || bay.footing?.socketDepth || 500,
            cornerAngle: postSpec?.cornerAngle || (bay.angle ? Math.abs(bay.angle) : 90),
            cornerChamfer: postSpec?.cornerChamfer || 20,
            rebateOffset: postSpec?.rebateOffset || 40,
            rebarDia:
              postSpec?.rebarDia || (isGatePost ? 20 : isCornerPost ? 16 : isAnglePost ? 16 : 12),
            rebarCount: postSpec?.rebarCount || 8,
            tieSpacing: postSpec?.tieSpacing || 150,
            socketDepth: bay.footing?.socketDepth || 500,
            footingLength: bay.footing?.length || 2500,
            footingWidth: bay.footing?.width || 1250,
            grade: currentGrade,
          };
        }
      } catch {}
    }
  }

  // Generic / Tank / Toilet
  const w = Math.round(box.w);
  const d = Math.round(box.d);
  const h = Math.round(box.h);
  const t = Math.min(w, d, h) || 100;

  let mark = box.group || "Precast Element";
  let name = box.group || "Standard Element";
  if (
    productKey === "tank" ||
    box.group === "Cover Slab" ||
    box.group === "SS-02" ||
    box.group === "SS-01" ||
    box.group === "Tank" ||
    box.group.startsWith("PW-") ||
    box.group === "Base slab"
  ) {
    const L = Number(inputs?.["length"]) || 2000;
    const W = Number(inputs?.["width"]) || 1500;
    const H = Number(inputs?.["height"]) || 2000;
    const isMono6 = L <= 2150 && W <= 1650;
    const defaultWallT = isMono6 ? 85 : 100;
    const wallT = Number(inputs?.["wallT"]) || defaultWallT;
    const baseT = Number(inputs?.["baseT"]) || 130;
    const baseProj =
      Number(inputs?.["baseProj"]) !== undefined && !isNaN(Number(inputs?.["baseProj"]))
        ? Number(inputs?.["baseProj"])
        : 150;
    const roofT = Number(inputs?.["roofT"]) || 150;

    let tankHoles: ElementHole[] = [];
    let tankSpecs: string[] = [];
    if (inputs?.["tankHolesConfig"]) {
      try {
        const conf = JSON.parse(String(inputs["tankHolesConfig"]));
        if (conf[box.group]) {
          tankHoles = conf[box.group].holes || [];
          tankSpecs = conf[box.group].customSpecs || [];
        }
      } catch {}
    }

    if (box.group === "Cover Slab" || box.group === "SS-02") {
      return {
        mark: box.group === "Cover Slab" ? "Cover Slab" : "SS-02",
        name:
          box.group === "Cover Slab" ? "Precast Monolithic Cover Slab" : "SS-02 Precast Roof Slab",
        group: box.group,
        item: 1,
        length: L + 2 * wallT,
        width: W + 2 * wallT,
        height: roofT,
        thickness: roofT,
        coverThickness: roofT,
        baseThickness: baseT,
        baseProj,
        volumeM3: totalVolumeM3,
        weightTonnes,
        isCustom: false,
        grade: currentGrade,
        holes: tankHoles,
        customSpecs: tankSpecs,
      };
    } else if (box.group === "SS-01") {
      return {
        mark: `SS-01${box.item ? ` #${box.item}` : ""}`,
        name: "Precast Manhole Cover Slab",
        group: box.group,
        item: box.item ?? 1,
        length: Math.round(box.w),
        width: Math.round(box.d),
        height: Math.round(box.h),
        thickness: Math.round(box.h),
        baseThickness: baseT,
        coverThickness: roofT,
        baseProj,
        volumeM3: totalVolumeM3,
        weightTonnes,
        isCustom: false,
        grade: currentGrade,
        holes: tankHoles,
        customSpecs: tankSpecs,
      };
    } else if (box.group === "Tank") {
      return {
        mark: "TK-BODY-01",
        name: "Monolithic Precast Tank Base",
        group: box.group,
        item: 1,
        length: L,
        width: W,
        height: H,
        thickness: wallT,
        baseThickness: baseT,
        baseProj,
        coverThickness: roofT,
        volumeM3: totalVolumeM3,
        weightTonnes,
        isCustom: false,
        grade: currentGrade,
        holes: tankHoles,
        customSpecs: tankSpecs,
      };
    } else if (box.group === "Base slab") {
      return {
        mark: "Base Slab",
        name: "Cast In-Situ Base Slab",
        group: box.group,
        item: 0,
        length: Math.round(box.w),
        width: Math.round(box.d),
        height: baseT,
        thickness: baseT,
        baseThickness: baseT,
        baseProj,
        coverThickness: roofT,
        volumeM3: totalVolumeM3,
        weightTonnes,
        isCustom: false,
        grade: currentGrade,
        holes: tankHoles,
        customSpecs: tankSpecs,
      };
    } else if (box.group.startsWith("PW-PART")) {
      return {
        mark: box.group,
        name: "Partition Wall Panel",
        group: box.group,
        item: box.item,
        length: Math.round(box.w),
        width: Math.round(box.d),
        height: Math.round(box.h),
        thickness: Math.round(box.w),
        baseThickness: baseT,
        baseProj,
        coverThickness: roofT,
        volumeM3: totalVolumeM3,
        weightTonnes,
        isCustom: false,
        grade: currentGrade,
        holes: tankHoles,
        customSpecs: tankSpecs,
      };
    } else if (box.group.startsWith("PW-")) {
      return {
        mark: box.group,
        name: `PT Wall Panel ${box.group}`,
        group: box.group,
        item: box.item ?? 1,
        length: Math.max(Math.round(box.w), Math.round(box.d)),
        width: wallT,
        height: Math.round(box.h),
        thickness: wallT,
        baseThickness: baseT,
        baseProj,
        coverThickness: roofT,
        volumeM3: totalVolumeM3,
        weightTonnes,
        isCustom: false,
        grade: currentGrade,
        holes: tankHoles,
        customSpecs: tankSpecs,
      };
    }
  }

  return {
    mark,
    name,
    group: box.group,
    item: box.item,
    length: Math.max(w, d),
    width: Math.min(w, d),
    height: h,
    thickness: t,
    volumeM3: totalVolumeM3,
    weightTonnes,
    isCustom: false,
    grade: currentGrade,
    holes: [],
    customSpecs: [],
  };
}

/** Bars drawn over the concrete (x-ray), stroke = true bar diameter in model units. */
function Rods({
  rods,
  cam,
  hovered = null,
  onHover,
  isolatedShape = null,
}: {
  rods: Rod[];
  cam: Camera;
  hovered?: Rod | null;
  onHover?: (r: Rod | null) => void;
  isolatedShape?: string | null;
}) {
  const { r, u } = basis(cam);
  return (
    <g fill="none" strokeLinecap="round" strokeLinejoin="round">
      {rods.map((rod, k) => {
        const s = rodSet(rod),
          shape = rodShape(rod);
        const isIso = isolatedShape ? shape === isolatedShape : true;
        const isHov = hovered === rod;
        const stroke = isHov ? "var(--danger)" : SET_COLOR[s];
        const strokeWidth = isHov ? 2.5 : isIso && isolatedShape ? 2.0 : 1.2;
        const opacity = isolatedShape && !isIso ? 0.12 : 1;
        return (
          <polyline
            key={k}
            stroke={stroke}
            strokeWidth={strokeWidth}
            strokeOpacity={opacity}
            vectorEffect="non-scaling-stroke"
            points={rod.pts.map((p) => `${dot(p, r)},${-dot(p, u)}`).join(" ")}
            className={cn(onHover && "cursor-pointer", "transition-opacity")}
            onPointerEnter={() => onHover?.(rod)}
            onPointerLeave={() => onHover?.(null)}
          />
        );
      })}
    </g>
  );
}

function isSameBox(a: Box | null | undefined, b: Box | null | undefined): boolean {
  if (!a || !b) return false;
  if (a === b) return true;
  if (a.group !== b.group) return false;
  if (a.group === "Tank" && b.group === "Tank") return true;
  if (a.item !== undefined && b.item !== undefined) return a.item === b.item;
  return (
    Math.abs(a.x - b.x) < 2 &&
    Math.abs(a.y - b.y) < 2 &&
    Math.abs(a.z - b.z) < 2 &&
    Math.abs(a.w - b.w) < 2 &&
    Math.abs(a.h - b.h) < 2
  );
}

function Faces({
  polys,
  opacity = 1,
  outline = false,
  hoveredBox = null,
  selectedBox = null,
  selectedBoxes = [],
  productKey,
  isThumb = false,
  onHoverBox,
  onSelectBox,
  onDoubleClickBox,
  onDownBox,
}: {
  polys: Poly[];
  opacity?: number;
  outline?: boolean;
  hoveredBox?: Box | null;
  selectedBox?: Box | null;
  selectedBoxes?: Box[];
  productKey?: string;
  isThumb?: boolean;
  onHoverBox?: (b: Box | null) => void;
  onSelectBox?: (b: Box | null, shiftKey?: boolean) => void;
  onDoubleClickBox?: (b: Box) => void;
  onDownBox?: (b: Box | null) => void;
}) {
  const edges = useMemo(() => (outline ? visibleEdges(polys) : []), [polys, outline]);

  if (outline)
    return (
      <>
        {polys.map((p, k) =>
          p.box.layer === "water" ? null : (
            <g key={k}>
              <polygon
                points={p.pts.map((q) => q.join(",")).join(" ")}
                fill={
                  p.box.cut
                    ? "color-mix(in oklch, var(--muted-foreground) 22%, var(--card))"
                    : "var(--card)"
                }
                stroke="none"
              />
              {(() => {
                const og = (p.box.group || "").toLowerCase();
                const isTankProduct =
                  productKey === "tank" || Boolean(productKey?.toLowerCase().includes("tank"));
                const isCorner =
                  og.includes("corner-col") || og.includes("angle-col") || og.includes("c-col");
                const isCol =
                  !isCorner &&
                  (og.includes("post") ||
                    og.includes("col") ||
                    og.startsWith("h-col") ||
                    og.startsWith("end-col") ||
                    og.startsWith("gate-col")) &&
                  !og.includes("coping");
                const isCop =
                  og.includes("coping") ||
                  og.includes("cw-") ||
                  og.includes("cap beam") ||
                  og === "cw";
                const isRetain =
                  og.includes("retaining") ||
                  og.includes("hcrw") ||
                  og.includes("rw-") ||
                  og.endsWith("rw");
                const isFoot =
                  og.includes("footing") ||
                  og.startsWith("pf-") ||
                  og.startsWith("pf1") ||
                  og.startsWith("pf2") ||
                  og === "footing";
                const isBed =
                  og.includes("bedding") ||
                  og.includes("lean") ||
                  (og.includes("base slab") && !isTankProduct) ||
                  og.includes("pcc");
                const isPart = og.includes("part") || og.includes("baffle");
                const isCov = og.includes("cover") || og.includes("ss-01") || og.includes("ss-02") || og === "cover slab";
                const isCatch = og.includes("catchpit") || og.includes("chamber");
                const isUChan =
                  og.includes("u channel") ||
                  og.includes("u-channel") ||
                  og.includes("drain channel") ||
                  og.includes("u drain") ||
                  og.includes("trough") ||
                  ((og.includes("wall") || og.includes("base")) &&
                    (productKey === "drain" || og.includes("drain")));
                const isTank =
                  isTankProduct &&
                  !isPart &&
                  !isCov &&
                  (og === "tank" || og.startsWith("pw-"));
                const isWall =
                  !isRetain &&
                  !isCop &&
                  !isCov &&
                  !isPart &&
                  !isTank &&
                  !isUChan &&
                  (og.includes("panel") || og.includes("hcs") || og.includes("closure"));

                const isCustom = Boolean(p.box.isCustom);
                const outlineStroke = isPart
                  ? "#312e81"
                  : isCorner
                    ? "#4338ca"
                    : isCol
                      ? "#2563eb"
                      : isCop
                        ? "#ea580c"
                        : isRetain
                          ? "#b45309"
                          : isWall
                            ? "#64748b"
                            : isFoot
                              ? "#334155"
                              : isBed
                                ? "#1e293b"
                                : isCov
                                  ? "#64748b"
                                  : isCatch
                                    ? "#0f766e"
                                    : isUChan
                                      ? "#0284c7"
                                      : isTank
                                        ? "#0284c7"
                                        : isCustom
                                          ? "#0284c7"
                                          : "var(--foreground)";
                return (
                  <path
                    d={edges[k]!.map(([a, b]) => `M${a[0]} ${a[1]}L${b[0]} ${b[1]}`).join("")}
                    stroke={outlineStroke}
                    strokeOpacity={0.9}
                    strokeWidth={isCorner || isCol || isCop || isRetain || isCov ? 1.5 : 1.2}
                    vectorEffect="non-scaling-stroke"
                    fill="none"
                  />
                );
              })()}
            </g>
          ),
        )}
      </>
    );

  return (
    <>
      {polys.map((p, k) => {
        const pts = p.pts.map((q) => q.join(",")).join(" ");
        if (p.box.layer === "water")
          return (
            <polygon
              key={k}
              points={pts}
              fill="var(--primary)"
              fillOpacity={0.18}
              stroke="var(--primary)"
              strokeOpacity={0.4}
              strokeWidth={1}
              vectorEffect="non-scaling-stroke"
            />
          );

        const isTankBody = p.box.group === "Tank";
        const isSelected =
          isTankBody &&
          (selectedBox?.group === "Tank" ||
            (selectedBoxes && selectedBoxes.some((b) => b.group === "Tank")))
            ? true
            : selectedBoxes && selectedBoxes.length > 0
              ? selectedBoxes.some((b) => isSameBox(b, p.box))
              : isSameBox(selectedBox, p.box);

        const isHovered =
          !isSelected &&
          ((isTankBody && hoveredBox?.group === "Tank") || isSameBox(hoveredBox, p.box));

        const grp = (p.box.group || "").toLowerCase();
        const isTankProduct =
          productKey === "tank" || Boolean(productKey?.toLowerCase().includes("tank"));
        const isPartition =
          grp.includes("part") || grp.includes("baffle") || grp.includes("divider");
        const isCover = grp.includes("cover") || grp === "ss-01" || grp === "ss-02" || grp === "cover slab";
        const isTankWall =
          isTankProduct &&
          !isPartition &&
          !isCover &&
          (grp === "tank" || grp.startsWith("pw-"));
        const isCornerCol =
          grp.includes("corner-col") || grp.includes("angle-col") || grp.includes("c-col");
        const isCol =
          !isCornerCol &&
          (grp.includes("post") ||
            grp.includes("col") ||
            grp.startsWith("h-col") ||
            grp.startsWith("end-col") ||
            grp.startsWith("gate-col")) &&
          !grp.includes("coping");
        const isCoping =
          grp.includes("coping") || grp.includes("cw-") || grp.includes("cap beam") || grp === "cw";
        const isRetaining =
          grp.includes("retaining") ||
          grp.includes("hcrw") ||
          grp.includes("rw-") ||
          grp.endsWith("rw");
        const isFooting =
          grp.includes("footing") ||
          grp.startsWith("pf-") ||
          grp.startsWith("pf1") ||
          grp.startsWith("pf2") ||
          grp === "footing";
        const isBedding =
          grp.includes("bedding") ||
          grp.includes("lean") ||
          (grp.includes("base slab") && !isTankProduct) ||
          grp.includes("pcc");
        const isCatchpit = grp.includes("catchpit") || grp.includes("chamber");
        const isUChannel =
          grp.includes("u channel") ||
          grp.includes("u-channel") ||
          grp.includes("drain channel") ||
          grp.includes("u drain") ||
          grp.includes("trough") ||
          ((grp.includes("wall") || grp.includes("base")) &&
            (productKey === "drain" || grp.includes("drain")));
        const isWallPanel =
          !isRetaining &&
          !isCoping &&
          !isCover &&
          !isTankWall &&
          !isUChannel &&
          (grp.includes("panel") || grp.includes("hcs") || grp.includes("closure"));
        const isGeneralSlab =
          grp.includes("slab") &&
          !isCover &&
          !isBedding &&
          !isFooting &&
          !isTankWall &&
          !isUChannel;

        const isCustomElement = Boolean(p.box.isCustom);

        let strokeTone = isCover
          ? "#64748b"
          : isUChannel
            ? "#0369a1"
            : isCustomElement
              ? "#0284c7"
              : isPartition
                ? "#312e81"
                : isCornerCol
                  ? "#312e81"
                  : isCol
                    ? "#1e40af"
                    : isCoping
                      ? "#9a3412"
                      : isRetaining
                        ? "#78350f"
                        : isWallPanel
                          ? "#334155"
                          : isFooting
                            ? "#0f172a"
                            : isBedding
                              ? "#020617"
                              : isCatchpit
                                ? "#0f766e"
                                : isTankWall
                                  ? "#0284c7"
                                  : "#1d4ed8";

        let hoverStrokeTone = isCover
          ? "#94a3b8"
          : isUChannel
            ? "#38bdf8"
            : isCustomElement
              ? "#38bdf8"
              : isCornerCol
                ? "#6366f1"
                : isCol
                  ? "#60a5fa"
                  : isCoping
                    ? "#fb923c"
                    : isRetaining
                      ? "#f59e0b"
                      : isWallPanel
                        ? "#94a3b8"
                        : isFooting
                          ? "#64748b"
                          : isBedding
                            ? "#475569"
                            : isCatchpit
                              ? "#14b8a6"
                              : "#38bdf8";

        let selectStrokeTone = isCover
          ? "#cbd5e1"
          : isUChannel
            ? "#7dd3fc"
            : isCustomElement
              ? "#7dd3fc"
              : isCornerCol
                ? "#818cf8"
                : isCol
                  ? "#93c5fd"
                  : isCoping
                    ? "#fdba74"
                    : isRetaining
                      ? "#fcd34d"
                      : isWallPanel
                        ? "#cbd5e1"
                        : isFooting
                          ? "#94a3b8"
                          : isBedding
                            ? "#64748b"
                            : isCatchpit
                              ? "#2dd4bf"
                              : "#0284c7";

        let fillColor = outline
          ? "var(--card)"
          : p.box.cut
            ? "color-mix(in oklch, var(--muted-foreground) 22%, var(--card))"
            : isCover
              ? `color-mix(in oklch, #94a3b8 ${Math.round(p.shade * 80 + 20)}%, var(--card))`
              : isUChannel
                ? `color-mix(in oklch, #38bdf8 ${Math.round(p.shade * 80 + 20)}%, var(--card))`
                : isCustomElement
                  ? `color-mix(in oklch, #38bdf8 ${Math.round(p.shade * 80 + 20)}%, var(--card))`
                  : isPartition
                    ? `color-mix(in oklch, #4338ca ${Math.round(p.shade * 85 + 15)}%, var(--card))`
                    : isCornerCol
                      ? `color-mix(in oklch, #4338ca ${Math.round(p.shade * 88 + 12)}%, var(--card))`
                      : isCol
                        ? `color-mix(in oklch, #2563eb ${Math.round(p.shade * 90 + 10)}%, var(--card))`
                        : isCoping
                          ? `color-mix(in oklch, #ea580c ${Math.round(p.shade * 85 + 15)}%, var(--card))`
                          : isRetaining
                            ? `color-mix(in oklch, #b45309 ${Math.round(p.shade * 85 + 15)}%, var(--card))`
                            : isWallPanel
                              ? `color-mix(in oklch, #64748b ${Math.round(p.shade * 75 + 15)}%, var(--card))`
                              : isFooting
                                ? `color-mix(in oklch, #334155 ${Math.round(p.shade * 70 + 20)}%, var(--card))`
                                : isBedding
                                  ? `color-mix(in oklch, #1e293b ${Math.round(p.shade * 70 + 20)}%, var(--card))`
                                  : isCatchpit
                                    ? `color-mix(in oklch, #0d9488 ${Math.round(p.shade * 80 + 20)}%, var(--card))`
                                    : isGeneralSlab
                                      ? `color-mix(in oklch, #94a3b8 ${Math.round(p.shade * 80 + 20)}%, var(--card))`
                                      : isTankWall
                                        ? `color-mix(in oklch, #38bdf8 ${Math.round(p.shade * 75 + 20)}%, var(--card))`
                                        : `color-mix(in oklch, var(--primary) ${Math.round(p.shade * 95 + 5)}%, var(--card))`;

        if (isSelected) {
          fillColor = isCover
            ? `color-mix(in oklch, #cbd5e1 ${Math.min(95, Math.round(p.shade * 75) + 35)}%, var(--card))`
            : isUChannel
              ? `color-mix(in oklch, #7dd3fc ${Math.min(95, Math.round(p.shade * 80) + 40)}%, var(--card))`
              : isCustomElement
                ? `color-mix(in oklch, #7dd3fc ${Math.min(95, Math.round(p.shade * 80) + 40)}%, var(--card))`
                : isCornerCol
                  ? `color-mix(in oklch, #6366f1 ${Math.min(95, Math.round(p.shade * 80) + 40)}%, var(--card))`
                  : isCol
                    ? `color-mix(in oklch, #38bdf8 ${Math.min(95, Math.round(p.shade * 80) + 40)}%, var(--card))`
                    : isCoping
                      ? `color-mix(in oklch, #fb923c ${Math.min(95, Math.round(p.shade * 80) + 40)}%, var(--card))`
                      : isRetaining
                        ? `color-mix(in oklch, #f59e0b ${Math.min(95, Math.round(p.shade * 80) + 40)}%, var(--card))`
                        : isWallPanel
                          ? `color-mix(in oklch, #94a3b8 ${Math.min(95, Math.round(p.shade * 75) + 35)}%, var(--card))`
                          : isFooting
                            ? `color-mix(in oklch, #64748b ${Math.min(95, Math.round(p.shade * 70) + 35)}%, var(--card))`
                            : isBedding
                              ? `color-mix(in oklch, #475569 ${Math.min(95, Math.round(p.shade * 65) + 35)}%, var(--card))`
                              : isCatchpit
                                ? `color-mix(in oklch, #14b8a6 ${Math.min(95, Math.round(p.shade * 80) + 40)}%, var(--card))`
                                : `color-mix(in oklch, var(--primary) ${Math.min(
                                    90,
                                    Math.round(p.shade * 100) + 35,
                                  )}%, var(--card))`;
        } else if (isHovered) {
          fillColor = isCover
            ? `color-mix(in oklch, #cbd5e1 ${Math.min(88, Math.round(p.shade * 75) + 25)}%, var(--card))`
            : isUChannel
              ? `color-mix(in oklch, #60a5fa ${Math.min(88, Math.round(p.shade * 80) + 30)}%, var(--card))`
              : isCustomElement
                ? `color-mix(in oklch, #60a5fa ${Math.min(88, Math.round(p.shade * 80) + 30)}%, var(--card))`
                : isCornerCol
                  ? `color-mix(in oklch, #6366f1 ${Math.min(88, Math.round(p.shade * 80) + 30)}%, var(--card))`
                  : isCol
                    ? `color-mix(in oklch, #60a5fa ${Math.min(88, Math.round(p.shade * 80) + 30)}%, var(--card))`
                    : isCoping
                      ? `color-mix(in oklch, #fb923c ${Math.min(88, Math.round(p.shade * 80) + 30)}%, var(--card))`
                      : isRetaining
                        ? `color-mix(in oklch, #f59e0b ${Math.min(88, Math.round(p.shade * 80) + 30)}%, var(--card))`
                        : isWallPanel
                          ? `color-mix(in oklch, #94a3b8 ${Math.min(85, Math.round(p.shade * 75) + 25)}%, var(--card))`
                          : isFooting
                            ? `color-mix(in oklch, #475569 ${Math.min(85, Math.round(p.shade * 70) + 25)}%, var(--card))`
                            : isBedding
                              ? `color-mix(in oklch, #334155 ${Math.min(85, Math.round(p.shade * 65) + 25)}%, var(--card))`
                              : isCatchpit
                                ? `color-mix(in oklch, #14b8a6 ${Math.min(90, Math.round(p.shade * 80) + 30)}%, var(--card))`
                                : `color-mix(in oklch, var(--primary) ${Math.min(
                                    75,
                                    Math.round(p.shade * 100) + 20,
                                  )}%, var(--card))`;
        }

        const strokeColor = isSelected
          ? selectStrokeTone
          : isHovered
            ? hoverStrokeTone
            : outline
              ? isCornerCol
                ? "#4338ca"
                : isCol
                  ? "#2563eb"
                  : isCoping
                    ? "#ea580c"
                    : isRetaining
                      ? "#b45309"
                      : isWallPanel
                        ? "#64748b"
                        : isFooting
                          ? "#334155"
                          : isBedding
                            ? "#1e293b"
                            : isCover
                              ? "#64748b"
                              : isCatchpit
                                ? "#0f766e"
                                : isUChannel
                                  ? "#0284c7"
                                  : isCustomElement
                                    ? "#0284c7"
                                    : "var(--foreground)"
              : strokeTone;

        const hasSelection = !!(selectedBox || (selectedBoxes && selectedBoxes.length > 0));
        const strokeWidth = isSelected
          ? 3.5
          : isHovered
            ? 2
            : isPartition
              ? 1.8
              : isCover
                ? 1.4
                : outline
                  ? 1.2
                  : 1;
        const strokeOpacity = isSelected
          ? 1
          : isHovered
            ? 0.95
            : outline
              ? 0.85
              : isPartition
                ? 1
                : isCover
                  ? 0.95
                  : 0.85;
        const fillOpacity = outline
          ? 1
          : isSelected
            ? 0.95
            : isCustomElement
              ? 0.92
              : isPartition
                ? 0.95
                : isCover
                  ? 0.95
                  : isUChannel
                    ? 0.92
                    : isTankWall
                      ? (isThumb ? 0.95 : Math.min(0.5, opacity))
                      : opacity;

        return (
          <polygon
            key={k}
            points={pts}
            fill={fillColor}
            fillOpacity={fillOpacity}
            stroke={strokeColor}
            strokeOpacity={strokeOpacity}
            strokeWidth={strokeWidth}
            vectorEffect="non-scaling-stroke"
            className="cursor-pointer transition-colors duration-100"
            onPointerDown={() => onDownBox?.(p.box)}
            onPointerEnter={() => onHoverBox?.(p.box)}
            onPointerLeave={() => onHoverBox?.(null)}
            onClick={(e) => {
              e.stopPropagation();
              onSelectBox?.(p.box, e.shiftKey || e.ctrlKey || e.metaKey);
            }}
            onDoubleClick={(e) => {
              e.stopPropagation();
              onDoubleClickBox?.(p.box);
            }}
          />
        );
      })}
    </>
  );
}

/** Interactive viewer: orbit by drag, touch-to-inspect dimensions, dynamic live piece editor. */
export function Visualizer({
  boxes,
  rods,
  note,
  label,
  className,
  inputs,
  onChange,
  onPersistDatabase,
  productKey,
}: {
  boxes: Box[];
  rods: Rod[];
  note?: string | undefined;
  label: string;
  className?: string;
  inputs?: Inputs;
  onChange?: (newInputs: Inputs) => void;
  onPersistDatabase?: (newInputs?: Inputs) => Promise<void> | void;
  productKey?: string;
}) {
  const [cam, setCam] = useState<Camera>(VIEWS.ISO);
  const [zoom, setZoom] = useState(1),
    [pan, setPan] = useState({ x: 0, y: 0 });
  const [isInteracting, setIsInteracting] = useState<boolean>(false);
  const rafRef = useRef<number | null>(null);
  const isInteractingRef = useRef<boolean>(false);
  const [layers, setLayers] = useState({ concrete: true, rebar: true, water: true });
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [offSets, setOffSets] = useState<Set<RebarSet>>(new Set(["Lifting bars"]));
  const [offShapes, setOffShapes] = useState<Set<string>>(new Set());
  const [isolatedShape, setIsolatedShape] = useState<string | null>(null);
  const [hoveredRod, setHoveredRod] = useState<Rod | null>(null);
  const [activeTab, setActiveTab] = useState<"shapes" | "elements" | "sets" | "tools">("shapes");
  const [searchShape, setSearchShape] = useState("");
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isFullscreen) {
        setIsFullscreen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isFullscreen]);

  // Touch & Piece Selection State
  const [hoveredBox, setHoveredBox] = useState<Box | null>(null);
  const [selectedBox, setSelectedBox] = useState<Box | null>(null);
  const [selectedBoxes, setSelectedBoxes] = useState<Box[]>([]);
  const [isMultiSelectMode, setIsMultiSelectMode] = useState<boolean>(false);
  const [marquee, setMarquee] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(
    null,
  );
  const marqueeStartRef = useRef<{
    svgX: number;
    svgY: number;
    clientX: number;
    clientY: number;
  } | null>(null);

  const handleBoxSelect = (box: Box | null, shiftKey = false) => {
    if (!box) {
      if (!isMultiSelectMode && !shiftKey) {
        setSelectedBox(null);
        setSelectedBoxes([]);
      }
      return;
    }
    const isMulti = isMultiSelectMode || shiftKey;
    if (isMulti) {
      setSelectedBoxes((prev) => {
        const exists = prev.some((b) => isSameBox(b, box));
        if (exists) {
          const next = prev.filter((b) => !isSameBox(b, box));
          if (next.length === 0) setSelectedBox(null);
          else setSelectedBox(next[next.length - 1]!);
          return next;
        } else {
          setSelectedBox(box);
          return [...prev, box];
        }
      });
    } else {
      const isTankBox =
        productKey === "tank" ||
        Boolean(productKey?.toLowerCase().includes("tank")) ||
        box.group === "Tank" ||
        box.group === "Cover Slab" ||
        box.group === "SS-02" ||
        box.group === "SS-01" ||
        Boolean(box.group?.startsWith("PW-")) ||
        box.group === "Base slab";

      if (box.group === "Tank" || box.group === "Cover Slab" || box.group === "SS-02") {
        const groupBoxes = boxes.filter((b) => b.group === box.group);
        setSelectedBox(box);
        setSelectedBoxes(groupBoxes);
      } else {
        setSelectedBox(box);
        setSelectedBoxes([box]);
      }
      if (inputs && onChange && !isTankBox) {
        setEditorOpen(true);
      }
    }
  };
  const [editorOpen, setEditorOpen] = useState<boolean>(false);
  const [isolateMode, setIsolateMode] = useState<"none" | "selected" | "category">("none");
  const [sketchModalOpen, setSketchModalOpen] = useState<boolean>(false);
  const [sketchModalTab, setSketchModalTab] = useState<"draw" | "cad" | "bbs">("draw");
  const pointerDownRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const lastDownBoxRef = useRef<Box | null>(null);
  const lastClickHandledRef = useRef<number>(0);

  const sets = useMemo(() => REBAR_SETS.filter((s) => rods.some((r) => rodSet(r) === s)), [rods]);
  const shapes = useMemo(() => [...new Set(rods.map((r) => rodShape(r)))], [rods]);
  const [opacity, setOpacity] = useState(0.55),
    [axes, setAxes] = useState(true);
  const [panelOpen, togglePanel] = usePanel("precast:layers");
  const [cutAxis, setCutAxis] = useState<"" | "x" | "y" | "z">(""),
    [cutAt, setCutAt] = useState(50);
  const [measuring, setMeasuring] = useState(false),
    [picks, setPicks] = useState<Vec[]>([]);
  const drag = useRef<{
    startX: number;
    startY: number;
    x: number;
    y: number;
    shift: boolean;
    moved: boolean;
    pointerId: number;
  } | null>(null);
  const groups = useMemo(
    () => [...new Set(boxes.filter((b) => b.layer !== "water").map((b) => b.group))],
    [boxes],
  );
  const extent = useMemo(() => {
    const c = boxes.filter((b) => b.layer === "concrete");
    const targetBoxes = c.length > 0 ? c : boxes;

    let minX = Infinity,
      maxX = -Infinity;
    let minY = Infinity,
      maxY = -Infinity;
    let minZ = Infinity,
      maxZ = -Infinity;

    targetBoxes.forEach((b) => {
      if (b.corners && b.corners.length > 0) {
        b.corners.forEach((p) => {
          if (p[0] < minX) minX = p[0];
          if (p[0] > maxX) maxX = p[0];
          if (p[1] < minY) minY = p[1];
          if (p[1] > maxY) maxY = p[1];
          if (p[2] < minZ) minZ = p[2];
          if (p[2] > maxZ) maxZ = p[2];
        });
      } else {
        if (b.x < minX) minX = b.x;
        if (b.x + b.w > maxX) maxX = b.x + b.w;
        if (b.y < minY) minY = b.y;
        if (b.y + b.d > maxY) maxY = b.y + b.d;
        if (b.z < minZ) minZ = b.z;
        if (b.z + b.h > maxZ) maxZ = b.z + b.h;
      }
    });

    if (minX === Infinity) {
      minX = 0;
      maxX = 1000;
      minY = 0;
      maxY = 1000;
      minZ = 0;
      maxZ = 1000;
    }

    return {
      x: [minX, maxX] as const,
      y: [minY, maxY] as const,
      z: [minZ, maxZ] as const,
    };
  }, [boxes]);

  // Centroid of the model in world space for stable pivot orbit
  const modelCenter = useMemo((): [number, number, number] => {
    return [
      (extent.x[0] + extent.x[1]) / 2,
      (extent.y[0] + extent.y[1]) / 2,
      (extent.z[0] + extent.z[1]) / 2,
    ];
  }, [extent]);

  // 2D screen coordinate of model centroid for current camera angle
  const screenCenter = useMemo(() => toScreen(modelCenter, cam), [modelCenter, cam]);

  const plane = cutAxis
    ? extent[cutAxis][0] + ((extent[cutAxis][1] - extent[cutAxis][0]) * cutAt) / 100
    : 0;
  const shown = useMemo(
    () =>
      cutAxis
        ? boxes.map((b) => clip(b, cutAxis, -Infinity, plane)).filter((b): b is Box => !!b)
        : boxes,
    [boxes, cutAxis, plane],
  );
  const shownRods = useMemo(
    () =>
      cutAxis
        ? rods.filter((r) => inRange(r, ({ x: 0, y: 1, z: 2 } as const)[cutAxis], -Infinity, plane))
        : rods,
    [rods, cutAxis, plane],
  );
  const displayBoxes = useMemo(() => {
    if (!selectedBox || isolateMode === "none") return shown;
    if (isolateMode === "selected") {
      if (selectedBox.group === "Tank") {
        return shown.filter((b) => b.group === "Tank");
      }
      if (selectedBoxes.length > 1) {
        return shown.filter((b) => selectedBoxes.some((sb) => isSameBox(sb, b)));
      }
      if (selectedBox.item !== undefined) {
        const itemBoxes = shown.filter(
          (b) => b.item === selectedBox.item && b.group === selectedBox.group,
        );
        if (itemBoxes.length > 0) return itemBoxes;
      }
      return shown.filter((b) => isSameBox(b, selectedBox));
    }
    if (isolateMode === "category") {
      const grp = (selectedBox.group || "").toLowerCase();
      const isFooting = grp.includes("footing") || grp.startsWith("pf");
      const isCol = grp.includes("post") || grp.includes("col");
      const isSlab =
        grp.includes("panel") ||
        grp.includes("slab") ||
        grp.includes("cover") ||
        grp.includes("hcs");
      const isCop = grp.includes("coping") || grp.includes("cw");

      return shown.filter((b) => {
        const bg = (b.group || "").toLowerCase();
        if (isFooting) return bg.includes("footing") || bg.startsWith("pf");
        if (isCol) return bg.includes("post") || bg.includes("col");
        if (isCop) return bg.includes("coping") || bg.includes("cw");
        if (isSlab)
          return (
            bg.includes("panel") ||
            bg.includes("slab") ||
            bg.includes("cover") ||
            bg.includes("hcs")
          );
        return b.group === selectedBox.group;
      });
    }
    return shown;
  }, [shown, selectedBox, selectedBoxes, isolateMode]);

  const isTankProduct =
    productKey === "tank" ||
    Boolean(productKey?.toLowerCase().includes("tank")) ||
    boxes.some((b) => b.group?.startsWith("PW-") || b.group === "Base slab" || b.group === "Tank");

  const availableElementsList = useMemo(() => {
    const list: {
      mark: string;
      name: string;
      length: number;
      height: number;
      thickness: number;
      category?: string;
    }[] = [];

    if (isTankProduct) {
      // The tank strictly consists of 6 primary structural precast elements:
      // 1. PW-01 Wall Panel
      // 2. PW-02 Wall Panel
      // 3. PW-03 Wall Panel
      // 4. PW-04 Wall Panel
      // 5. Base slab
      // 6. Cover slab (SS-02)
      const wallMarks = ["PW-01", "PW-02", "PW-03", "PW-04"];
      for (const wm of wallMarks) {
        const wallBox =
          boxes.find((b) => b.group === wm && b.layer === "concrete" && b.h > 350) ||
          boxes.find((b) => b.group === wm && b.layer === "concrete");
        if (wallBox) {
          list.push({
            mark: wm,
            name: `${wm} Wall Panel`,
            length: Math.max(Math.round(wallBox.w), Math.round(wallBox.d)),
            height: Math.round(wallBox.h),
            thickness: Math.min(Math.round(wallBox.w), Math.round(wallBox.d)),
            category: "Wall",
          });
        }
      }

      // 5. Base slab
      const baseBox = boxes.find((b) => b.group === "Base slab" && b.layer === "concrete");
      if (baseBox) {
        list.push({
          mark: baseBox.group,
          name: "Base Slab",
          length: Math.round(baseBox.w),
          height: Math.round(baseBox.d),
          thickness: Math.round(baseBox.h),
          category: "Slab",
        });
      }

      // 6. Cover slab (SS-02 in precast, Cover Slab in monolithic)
      const coverBox = boxes.find(
        (b) =>
          (b.group === "SS-02" ||
            b.group === "Cover Slab" ||
            b.group?.toLowerCase().includes("cover")) &&
          b.group !== "SS-01" &&
          b.layer === "concrete",
      );
      if (coverBox) {
        list.push({
          mark: coverBox.group,
          name: "Cover Slab",
          length: Math.round(coverBox.w),
          height: Math.round(coverBox.d),
          thickness: Math.round(coverBox.h),
          category: "Slab",
        });
      }

      if (list.length > 0) return list;
    }

    const seen = new Set<string>();
    boxes.forEach((b) => {
      if (b.group && b.group !== "Water" && !seen.has(b.group)) {
        seen.add(b.group);
        const isHoriz = b.h <= 350;
        const len = isHoriz ? Math.round(b.w) : Math.round(Math.max(b.w, b.d));
        const thk = isHoriz ? Math.round(b.h) : Math.round(Math.min(b.w, b.d));
        const ht = isHoriz ? Math.round(b.d) : Math.round(b.h);
        list.push({
          mark: b.group,
          name: b.group,
          length: len,
          height: ht,
          thickness: thk,
          category: isHoriz ? "Slab" : "Wall",
        });
      }
    });
    return list;
  }, [boxes, isTankProduct]);

  const frame = useMemo(
    () => bounds(project(shown.length ? shown : boxes, cam)),
    [shown, boxes, cam],
  );
  const all = useMemo(() => project(displayBoxes, cam), [displayBoxes, cam]);
  const corners = useMemo(
    () =>
      displayBoxes
        .filter((b) => b.layer === "concrete" && !hidden.has(b.group))
        .flatMap((b) =>
          b.corners && b.corners.length > 0
            ? b.corners
            : [0, 1].flatMap((i) =>
                [0, 1].flatMap((j) =>
                  [0, 1].map((k) => [b.x + i * b.w, b.y + j * b.d, b.z + k * b.h] as Vec),
                ),
              ),
        ),
    [displayBoxes, hidden],
  );
  const polys = all.filter((p) => layers[p.box.layer] && !hidden.has(p.box.group));

  // Anchor viewBox symmetrically around the 3D model visual center to eliminate rotation drifting and disappearance at deep zoom!
  const modelCenterX = frame.x + frame.w / 2;
  const modelCenterY = frame.y + frame.h / 2;
  const pad = Math.max(frame.w, frame.h) * 0.08;
  const baseW = Math.max(frame.w + 2 * pad, 100);
  const baseH = Math.max(frame.h + 2 * pad, 100);
  const vw = Math.max(baseW / zoom, 15);
  const vh = Math.max(baseH / zoom, 15);
  const vb = [modelCenterX - vw / 2 + pan.x, modelCenterY - vh / 2 + pan.y, vw, vh];
  const { r, u } = basis(cam),
    axisLen = Math.max(frame.w, frame.h) * 0.12;
  const axis = (v: Vec) => [dot(v, r) * axisLen, -dot(v, u) * axisLen];

  const centerOnBox = (box: Box | null) => {
    if (!box) return;
    const { r: cr, u: cu } = basis(cam);
    const bx = box.x + box.w / 2;
    const by = box.y + box.d / 2;
    const bz = box.z + box.h / 2;
    const px = dot([bx, by, bz], cr);
    const py = -dot([bx, by, bz], cu);
    setPan({ x: px - modelCenterX, y: py - modelCenterY });
  };

  const reset = (c: Camera = VIEWS.ISO) => {
    setCam(c);
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setIsolatedShape(null);
  };

  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    // If in Marquee Selection Mode (Multi-Select button active or Shift held)
    if (marqueeStartRef.current) {
      const dist = Math.hypot(
        e.clientX - marqueeStartRef.current.clientX,
        e.clientY - marqueeStartRef.current.clientY,
      );
      if (dist > 4) {
        const svg = e.currentTarget;
        const pt = svg.createSVGPoint();
        pt.x = e.clientX;
        pt.y = e.clientY;
        const m = svg.getScreenCTM();
        if (m) {
          const q = pt.matrixTransform(m.inverse());
          setMarquee({
            x1: marqueeStartRef.current.svgX,
            y1: marqueeStartRef.current.svgY,
            x2: q.x,
            y2: q.y,
          });
        }
      }
      return;
    }

    if (!drag.current) return;
    const dist = Math.hypot(e.clientX - drag.current.startX, e.clientY - drag.current.startY);
    if (dist > 4) {
      if (!drag.current.moved) {
        drag.current.moved = true;
        try {
          e.currentTarget.setPointerCapture(drag.current.pointerId);
        } catch {}
      }
      if (!isInteractingRef.current) {
        isInteractingRef.current = true;
        setIsInteracting(true);
      }
      const dx = e.clientX - drag.current.x,
        dy = e.clientY - drag.current.y,
        scale = vw / e.currentTarget.clientWidth;
      const isShift = drag.current.shift;
      drag.current = { ...drag.current, x: e.clientX, y: e.clientY };

      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      rafRef.current = requestAnimationFrame(() => {
        if (isShift) {
          setPan((p) => ({ x: p.x - dx * scale, y: p.y - dy * scale }));
        } else {
          setCam((c) => ({
            az: (c.az - dx * 0.4 + 360) % 360,
            el: Math.min(89, Math.max(1, c.el + dy * 0.4)),
          }));
        }
      });
    }
  };

  const toggle = (g: string) =>
    setHidden((s) => {
      const n = new Set(s);
      if (n.has(g)) n.delete(g);
      else n.add(g);
      return n;
    });

  const isolateElement = (g: string) => {
    if (hidden.size === groups.length - 1 && !hidden.has(g)) {
      setHidden(new Set());
    } else {
      setHidden(new Set(groups.filter((item) => item !== g)));
    }
  };

  const activeOpacity = isolatedShape ? 0.12 : opacity;
  const filteredRods = shownRods.filter(
    (r) => !hidden.has(r.group) && !offSets.has(rodSet(r)) && !offShapes.has(rodShape(r)),
  );

  const filteredShapes = useMemo(() => {
    if (!searchShape.trim()) return shapes;
    const q = searchShape.toLowerCase();
    return shapes.filter(
      (s) => s.toLowerCase().includes(q) || (SHAPE_NAMES[s] || "").toLowerCase().includes(q),
    );
  }, [shapes, searchShape]);

  const maxPanX = useMemo(() => {
    return Math.max(frame.w * 0.75, 500);
  }, [frame.w]);

  // Dimension details for active selected piece (ONLY visible on click/selection, never on hover)
  const activeBoxForHud = selectedBox;
  const activePieceInfo = useMemo(() => {
    if (!activeBoxForHud) return null;
    return getPieceDimensionInfo(activeBoxForHud, inputs, productKey, boxes);
  }, [activeBoxForHud, inputs, productKey, boxes]);

  const isTank =
    productKey === "tank" ||
    Boolean(productKey?.toLowerCase().includes("tank")) ||
    selectedBox?.group === "Tank" ||
    selectedBox?.group === "Cover Slab" ||
    selectedBox?.group === "SS-02" ||
    selectedBox?.group === "SS-01" ||
    Boolean(selectedBox?.group?.startsWith("PW-")) ||
    selectedBox?.group === "Base slab" ||
    Boolean(activePieceInfo?.group?.toLowerCase().includes("tank")) ||
    Boolean(activePieceInfo?.mark?.startsWith("PW-")) ||
    Boolean(activePieceInfo?.mark?.startsWith("SS-"));

  // Preview mode for isolated element inspector
  const [previewMode, setPreviewMode] = useState<"iso" | "section" | "plan">("iso");
  const [previewAz, setPreviewAz] = useState<number>(VIEWS.ISO.az);
  const [previewEl, setPreviewEl] = useState<number>(VIEWS.ISO.el);

  const selectedItemBoxes = useMemo(() => {
    if (!activePieceInfo) return [];
    if (activePieceInfo.item !== undefined) {
      const matched = boxes.filter((b) => b.item === activePieceInfo.item);
      if (matched.length > 0) return matched;
    }
    if (selectedBox) return [selectedBox];
    return [];
  }, [boxes, activePieceInfo, selectedBox]);

  const normalizedPieceBoxes = useMemo(() => {
    if (!selectedItemBoxes.length) return [];
    const minX = Math.min(...selectedItemBoxes.map((b) => b.x));
    const maxX = Math.max(...selectedItemBoxes.map((b) => b.x + b.w));
    const minY = Math.min(...selectedItemBoxes.map((b) => b.y));
    const maxY = Math.max(...selectedItemBoxes.map((b) => b.y + b.d));
    const minZ = Math.min(...selectedItemBoxes.map((b) => b.z));
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    const cz = minZ;
    return selectedItemBoxes.map((b) => ({
      ...b,
      x: b.x - cx,
      y: b.y - cy,
      z: b.z - cz,
    }));
  }, [selectedItemBoxes]);

  const previewCam = useMemo<Camera>(() => {
    if (previewMode === "section") return VIEWS.FRONT;
    if (previewMode === "plan") return VIEWS.TOP;
    return { az: previewAz, el: previewEl };
  }, [previewMode, previewAz, previewEl]);

  const previewPolys = useMemo(() => {
    if (!normalizedPieceBoxes.length) return [];
    return project(normalizedPieceBoxes, previewCam);
  }, [normalizedPieceBoxes, previewCam]);

  const previewBounds = useMemo(() => {
    return bounds(previewPolys);
  }, [previewPolys]);

  const previewVb = useMemo(() => {
    const padX = Math.max(previewBounds.w * 0.16, 50);
    const padY = Math.max(previewBounds.h * 0.16, 50);
    return [
      previewBounds.x - padX,
      previewBounds.y - padY,
      Math.max(previewBounds.w + 2 * padX, 220),
      Math.max(previewBounds.h + 2 * padY, 160),
    ];
  }, [previewBounds]);

  // Handle piece dimension dynamic edit
  const handleUpdateActivePiece = (patch: {
    length?: number;
    width?: number;
    height?: number;
    wallT?: number;
    baseT?: number;
    baseProj?: number;
    coverT?: number;
    hasCover?: boolean;
    grade?: string;
    pipeHole?: string;
    holeFace?: string;
    holeX?: number;
    holeZ?: number;
    siteCut?: string;
    bayAngle?: number;
    groundDelta?: number;
    applyToAllPosts?: boolean;
    colType?: "h-col" | "corner-col" | "angle-col" | "end-col" | "t-col" | "gate-col" | "custom";
    grooveWidth?: number;
    grooveDepth?: number;
    embedmentDepth?: number;
    cornerAngle?: number;
    cornerChamfer?: number;
    rebarDia?: number;
    rebarCount?: number;
    tieSpacing?: number;
  }) => {
    if (!activeBoxForHud || !inputs || !onChange) return;

    if (productKey === "drain") {
      const rawPieces = inputs["piecesConfig"];
      if (rawPieces) {
        try {
          const pieces = JSON.parse(String(rawPieces));
          if (Array.isArray(pieces) && pieces.length > 0) {
            const idx =
              activeBoxForHud.item !== undefined &&
              activeBoxForHud.item >= 0 &&
              activeBoxForHud.item < pieces.length
                ? activeBoxForHud.item
                : 0;
            const cur = pieces[idx]!;
            const updatedPiece = {
              ...cur,
              ...(patch.length !== undefined ? { length: patch.length } : {}),
              ...(patch.width !== undefined ? { width: patch.width } : {}),
              ...(patch.height !== undefined ? { depth: patch.height } : {}),
              ...(patch.wallT !== undefined ? { wallT: patch.wallT } : {}),
              ...(patch.baseT !== undefined ? { baseT: patch.baseT } : {}),
              ...(patch.coverT !== undefined ? { coverT: patch.coverT } : {}),
              ...(patch.hasCover !== undefined ? { hasCover: patch.hasCover } : {}),
              ...(patch.pipeHole !== undefined ? { pipeHole: patch.pipeHole } : {}),
              ...(patch.holeFace !== undefined ? { holeFace: patch.holeFace } : {}),
              ...(patch.holeX !== undefined ? { holeX: patch.holeX } : {}),
              ...(patch.holeZ !== undefined ? { holeZ: patch.holeZ } : {}),
              ...(patch.siteCut !== undefined ? { siteCut: patch.siteCut } : {}),
            };
            const updatedPieces = [...pieces];
            updatedPieces[idx] = updatedPiece;
            const totalLen = updatedPieces.reduce(
              (s: number, p: any) => s + (Number(p.length) || 1500),
              0,
            );
            onChange({
              ...inputs,
              piecesConfig: JSON.stringify(updatedPieces),
              length: totalLen,
              run: totalLen,
              ...(patch.grade !== undefined ? { grade: patch.grade } : {}),
            });
            return;
          }
        } catch {}
      }

      onChange({
        ...inputs,
        ...(patch.length !== undefined ? { length: patch.length, run: patch.length } : {}),
        ...(patch.width !== undefined ? { width: patch.width } : {}),
        ...(patch.height !== undefined ? { depth: patch.height } : {}),
        ...(patch.wallT !== undefined ? { wallT: patch.wallT } : {}),
        ...(patch.baseT !== undefined ? { baseT: patch.baseT } : {}),
        ...(patch.coverT !== undefined ? { coverT: patch.coverT } : {}),
        ...(patch.hasCover !== undefined ? { cover: patch.hasCover ? "Yes" : "No" } : {}),
        ...(patch.grade !== undefined ? { grade: patch.grade } : {}),
      });
      return;
    }

    if (productKey === "wall") {
      const rawBays = inputs["baysConfig"];
      if (rawBays) {
        try {
          const bays = JSON.parse(String(rawBays));
          if (Array.isArray(bays) && bays.length > 0) {
            const itemNum = activeBoxForHud.item ?? 0;
            const isFooting =
              activeBoxForHud.group.toLowerCase().includes("footing") ||
              activeBoxForHud.group.startsWith("PF-");
            const isPost =
              activeBoxForHud.group.toLowerCase().includes("post") ||
              activeBoxForHud.group.toLowerCase().includes("col");

            const bayIndex =
              isFooting || isPost
                ? Math.min(bays.length - 1, itemNum)
                : Math.min(bays.length - 1, Math.floor(itemNum / 20));
            const pieceIndex = itemNum % 20;

            const curBay = bays[bayIndex]!;
            let updatedBay = { ...curBay };
            if (patch.bayAngle !== undefined) updatedBay.angle = patch.bayAngle;
            if (patch.groundDelta !== undefined) updatedBay.groundDelta = patch.groundDelta;
            if (patch.length !== undefined) updatedBay.length = patch.length;

            if (isFooting && updatedBay.footing) {
              updatedBay.footing = {
                ...updatedBay.footing,
                ...(patch.length !== undefined ? { length: patch.length } : {}),
                ...(patch.width !== undefined ? { width: patch.width } : {}),
                ...(patch.height !== undefined ? { socketDepth: patch.height } : {}),
              };
            } else if (isPost) {
              const currentPost = updatedBay.post || {
                type: "h-col" as const,
                width: 250,
                depth: 350,
                extraHeight: 0,
              };
              updatedBay.post = {
                ...currentPost,
                ...(patch.colType !== undefined ? { type: patch.colType } : {}),
                ...(patch.length !== undefined ? { width: patch.length } : {}),
                ...(patch.width !== undefined ? { depth: patch.width } : {}),
                ...(patch.height !== undefined ? { height: patch.height } : {}),
                ...(patch.grooveWidth !== undefined ? { grooveWidth: patch.grooveWidth } : {}),
                ...(patch.grooveDepth !== undefined ? { grooveDepth: patch.grooveDepth } : {}),
                ...(patch.embedmentDepth !== undefined
                  ? { embedmentDepth: patch.embedmentDepth }
                  : {}),
                ...(patch.cornerAngle !== undefined ? { cornerAngle: patch.cornerAngle } : {}),
                ...(patch.cornerChamfer !== undefined
                  ? { cornerChamfer: patch.cornerChamfer }
                  : {}),
                ...(patch.rebarDia !== undefined ? { rebarDia: patch.rebarDia } : {}),
                ...(patch.rebarCount !== undefined ? { rebarCount: patch.rebarCount } : {}),
                ...(patch.tieSpacing !== undefined ? { tieSpacing: patch.tieSpacing } : {}),
              };
              if (
                patch.colType === "corner-col" &&
                (updatedBay.angle === undefined || updatedBay.angle === 0)
              ) {
                updatedBay.angle = 90;
              }
            } else {
              const currentPieces =
                updatedBay.pieces && updatedBay.pieces.length > 0
                  ? updatedBay.pieces
                  : [
                      {
                        id: `p-${Date.now()}-1`,
                        type: "hcs_retaining" as const,
                        name: "HCS Retaining (HCRW)",
                        width: curBay.length,
                        height: 1200,
                        thickness: 150,
                        grade: "M40",
                        isRetaining: true,
                      },
                      {
                        id: `p-${Date.now()}-2`,
                        type: "hcs_wall" as const,
                        name: "HCS Wall Panel",
                        width: curBay.length,
                        height: 1200,
                        thickness: 120,
                        grade: "M40",
                        isRetaining: false,
                      },
                      {
                        id: `p-${Date.now()}-3`,
                        type: "coping_beam" as const,
                        name: "Coping Cap Beam",
                        width: curBay.length,
                        height: 150,
                        thickness: 300,
                        grade: "M30",
                        isRetaining: false,
                      },
                    ];

              const targetIdx = pieceIndex < currentPieces.length ? pieceIndex : 0;
              const updatedPieces = currentPieces.map((p: any, pIdx: number) => {
                if (
                  pIdx === targetIdx ||
                  activeBoxForHud.group.toLowerCase().includes(p.name?.toLowerCase() || "")
                ) {
                  return {
                    ...p,
                    ...(patch.length !== undefined ? { width: patch.length } : {}),
                    ...(patch.height !== undefined ? { height: patch.height } : {}),
                    ...(patch.wallT !== undefined || patch.width !== undefined
                      ? { thickness: patch.wallT || patch.width }
                      : {}),
                  };
                }
                return p;
              });
              updatedBay.pieces = updatedPieces;
            }

            let updatedBays = [...bays];
            if (isPost && patch.applyToAllPosts) {
              updatedBays = updatedBays.map((b) => ({
                ...b,
                post: {
                  ...(b.post || { type: "h-col" as const, width: 250, depth: 350, extraHeight: 0 }),
                  ...(patch.colType !== undefined ? { type: patch.colType } : {}),
                  ...(patch.length !== undefined ? { width: patch.length } : {}),
                  ...(patch.width !== undefined ? { depth: patch.width } : {}),
                  ...(patch.height !== undefined ? { height: patch.height } : {}),
                  ...(patch.grooveWidth !== undefined ? { grooveWidth: patch.grooveWidth } : {}),
                  ...(patch.grooveDepth !== undefined ? { grooveDepth: patch.grooveDepth } : {}),
                  ...(patch.embedmentDepth !== undefined
                    ? { embedmentDepth: patch.embedmentDepth }
                    : {}),
                  ...(patch.rebarDia !== undefined ? { rebarDia: patch.rebarDia } : {}),
                  ...(patch.rebarCount !== undefined ? { rebarCount: patch.rebarCount } : {}),
                  ...(patch.tieSpacing !== undefined ? { tieSpacing: patch.tieSpacing } : {}),
                },
              }));
              toast.success(`Applied column settings to all ${updatedBays.length} bays!`);
            } else {
              updatedBays[bayIndex] = updatedBay;
            }
            const { sidesConfig, totalLengthMm } = syncSidesFromBays(
              updatedBays,
              inputs["sidesConfig"] ? String(inputs["sidesConfig"]) : null,
            );
            onChange({
              ...inputs,
              baysConfig: JSON.stringify(updatedBays),
              sidesConfig,
              length: totalLengthMm,
              spacing: updatedBays[0]?.length || 6820,
              ...(isPost && patch.height !== undefined ? { postHeight: patch.height } : {}),
              ...(patch.grade !== undefined ? { grade: patch.grade } : {}),
            });
            toast.success(`Autosaved & synchronized 3D Model with Stepped Elevation!`);
            return;
          }
        } catch {}
      }

      onChange({
        ...inputs,
        ...(patch.length !== undefined ? { length: patch.length } : {}),
        ...(patch.height !== undefined ? { height: patch.height } : {}),
        ...(patch.width !== undefined ? { spacing: patch.width } : {}),
        ...(patch.wallT !== undefined ? { thickness: patch.wallT } : {}),
        ...(patch.grade !== undefined ? { grade: patch.grade } : {}),
      });
      return;
    }

    // Generic / Tank / Toilet
    onChange({
      ...inputs,
      ...(patch.length !== undefined ? { length: patch.length } : {}),
      ...(patch.width !== undefined ? { width: patch.width } : {}),
      ...(patch.height !== undefined ? { height: patch.height } : {}),
      ...(patch.wallT !== undefined ? { wallT: patch.wallT } : {}),
      ...(patch.baseT !== undefined ? { baseT: patch.baseT } : {}),
      ...(patch.baseProj !== undefined ? { baseProj: patch.baseProj } : {}),
      ...(patch.coverT !== undefined ? { roofT: patch.coverT } : {}),
      ...(patch.grade !== undefined ? { grade: patch.grade } : {}),
    });
  };

  const handleApplyHolesToActivePiece = (
    holes: ElementHole[],
    calculatedBBS: CalculatedElementBBS,
    customSpecs?: string[],
    dynamicDims?: {
      length?: number; width?: number; height?: number; thickness?: number;
      deltaLength?: number; deltaHeight?: number; deltaThickness?: number;
    },
    customMeta?: {
      targetGroup?: string;
      isCustom?: boolean;
      cadFileName?: string;
      customBars?: any[];
      customSteelKg?: number;
      customVolumeM3?: number;
    },
  ) => {
    if (!activeBoxForHud || !inputs || !onChange) return;

    if (productKey === "drain") {
      const rawPieces = inputs["piecesConfig"];
      if (rawPieces) {
        try {
          const pieces = JSON.parse(String(rawPieces));
          if (Array.isArray(pieces) && pieces.length > 0) {
            const idx =
              activeBoxForHud.item !== undefined &&
              activeBoxForHud.item >= 0 &&
              activeBoxForHud.item < pieces.length
                ? activeBoxForHud.item
                : 0;
            const cur = pieces[idx]!;
            const updatedPiece = {
              ...cur,
              holes,
              customSpecs: customSpecs || cur.customSpecs || [],
              customBBS: JSON.stringify(calculatedBBS.bars),
              steelWeightKg: calculatedBBS.netSteelKg,
              volumeM3: calculatedBBS.netVolumeM3,
              ...(dynamicDims?.length ? { length: dynamicDims.length } : {}),
              ...(dynamicDims?.width ? { width: dynamicDims.width } : {}),
              ...(dynamicDims?.thickness ? { depth: dynamicDims.thickness } : {}),
            };
            const updatedPieces = [...pieces];
            updatedPieces[idx] = updatedPiece;
            const totalLen = updatedPieces.reduce(
              (s: number, p: any) => s + (Number(p.length) || 1500),
              0,
            );
            onChange({
              ...inputs,
              piecesConfig: JSON.stringify(updatedPieces),
              length: totalLen,
              run: totalLen,
            });
            toast.success(
              `Updated cutouts & dimensions for ${updatedPiece.mark || `Unit #${idx + 1}`}!`,
            );
            return;
          }
        } catch {}
      }
    }

    if (productKey === "wall") {
      const rawBays = inputs["baysConfig"];
      if (rawBays) {
        try {
          const bays = JSON.parse(String(rawBays));
          if (Array.isArray(bays) && bays.length > 0) {
            const itemNum = activeBoxForHud.item ?? 0;
            const isFooting =
              activeBoxForHud.group.toLowerCase().includes("footing") ||
              activeBoxForHud.group.startsWith("PF-");
            const isPost =
              activeBoxForHud.group.toLowerCase().includes("post") ||
              activeBoxForHud.group.toLowerCase().includes("col");
            const bayIndex =
              isFooting || isPost
                ? Math.min(bays.length - 1, itemNum)
                : Math.min(bays.length - 1, Math.floor(itemNum / 20));
            const pieceIndex = itemNum % 20;
            const curBay = bays[bayIndex]!;
            let updatedBay = { ...curBay };

            if (isFooting) {
              updatedBay.footing = {
                ...(updatedBay.footing || { length: 2500, width: 1250, socketDepth: 500 }),
                holes,
                customSpecs: customSpecs || updatedBay.footing?.customSpecs || [],
                customBBS: JSON.stringify(calculatedBBS.bars),
                steelWeightKg: calculatedBBS.netSteelKg,
                volumeM3: calculatedBBS.netVolumeM3,
                ...(dynamicDims?.length ? { length: dynamicDims.length } : {}),
                ...(dynamicDims?.width ? { width: dynamicDims.width } : {}),
                ...(dynamicDims?.thickness ? { socketDepth: dynamicDims.thickness } : {}),
              };
            } else if (isPost) {
              updatedBay.post = {
                ...(updatedBay.post || {
                  type: "h-col" as const,
                  width: 250,
                  depth: 350,
                  extraHeight: 0,
                }),
                holes,
                customSpecs: customSpecs || updatedBay.post?.customSpecs || [],
                customBBS: JSON.stringify(calculatedBBS.bars),
                steelWeightKg: calculatedBBS.netSteelKg,
                volumeM3: calculatedBBS.netVolumeM3,
                ...(dynamicDims?.length ? { depth: dynamicDims.length } : {}),
                ...(dynamicDims?.width ? { width: dynamicDims.width } : {}),
                ...(dynamicDims?.thickness ? { extraHeight: dynamicDims.thickness } : {}),
              };
            } else {
              const currentPieces =
                updatedBay.pieces && updatedBay.pieces.length > 0
                  ? updatedBay.pieces
                  : [
                      {
                        id: `p-${Date.now()}-1`,
                        type: "hcs_retaining" as const,
                        name: "HCS Retaining (HCRW)",
                        width: curBay.length,
                        height: 1200,
                        thickness: 150,
                        grade: "M40",
                        isRetaining: true,
                      },
                      {
                        id: `p-${Date.now()}-2`,
                        type: "hcs_wall" as const,
                        name: "HCS Wall Panel",
                        width: curBay.length,
                        height: 1200,
                        thickness: 120,
                        grade: "M40",
                        isRetaining: false,
                      },
                      {
                        id: `p-${Date.now()}-3`,
                        type: "coping_beam" as const,
                        name: "Coping Cap Beam",
                        width: curBay.length,
                        height: 150,
                        thickness: 300,
                        grade: "M30",
                        isRetaining: false,
                      },
                    ];
              const targetIdx = pieceIndex < currentPieces.length ? pieceIndex : 0;
              const updatedPieces = currentPieces.map((p: any, pIdx: number) => {
                if (
                  pIdx === targetIdx ||
                  activeBoxForHud.group.toLowerCase().includes(p.name?.toLowerCase() || "")
                ) {
                  return {
                    ...p,
                    holes,
                    customSpecs: customSpecs || p.customSpecs || [],
                    customBBS: JSON.stringify(calculatedBBS.bars),
                    steelWeightKg: calculatedBBS.netSteelKg,
                    volumeM3: calculatedBBS.netVolumeM3,
                    ...(dynamicDims?.length ? { width: dynamicDims.length } : {}),
                    ...(dynamicDims?.width ? { thickness: dynamicDims.width } : {}),
                    ...(dynamicDims?.thickness ? { height: dynamicDims.thickness } : {}),
                  };
                }
                return p;
              });
              updatedBay.pieces = updatedPieces;
            }

            const updatedBays = [...bays];
            updatedBays[bayIndex] = updatedBay;
            const { sidesConfig, totalLengthMm } = syncSidesFromBays(
              updatedBays,
              inputs["sidesConfig"] ? String(inputs["sidesConfig"]) : null,
            );
            onChange({
              ...inputs,
              baysConfig: JSON.stringify(updatedBays),
              sidesConfig,
              length: totalLengthMm,
            });
            toast.success(`Updated openings & specs for ${activePieceInfo?.mark || "element"}!`);
            return;
          }
        } catch {}
      }
    }

    // Tank and Generic Elements persistence
    let existingConfig: Record<string, any> = {};
    if (inputs["tankHolesConfig"]) {
      try {
        existingConfig = JSON.parse(String(inputs["tankHolesConfig"]));
      } catch {
        existingConfig = {};
      }
    }
    const groupKey =
      customMeta?.targetGroup || activeBoxForHud.group || activePieceInfo?.mark || "Element";
    // Only a real AutoCAD/PDF import or a hand-edited BBS replaces the piece's bar schedule.
    // The editor always sends its own auto bar list, so "has bars" must not count — otherwise a
    // plain cutout swaps the ES schedule for the editor's rough one.
    const isCustomPiece = Boolean(customMeta?.isCustom || customMeta?.cadFileName);

    existingConfig[groupKey] = {
      holes,
      customSpecs: customSpecs || [],
      steelWeightKg: Number(Number(customMeta?.customSteelKg ?? calculatedBBS.netSteelKg).toFixed(2)),
      volumeM3: customMeta?.customVolumeM3 ?? calculatedBBS.netVolumeM3,
      ...(isCustomPiece
        ? {
            isCustom: true,
            cadFileName: customMeta?.cadFileName || "AutoCAD_Piece",
            customBBS: customMeta?.customBars || calculatedBBS.bars,
          }
        : {}),
      ...(dynamicDims ? { dynamicDims } : {}),
    };

    const isCoverSlab =
      groupKey === "Cover Slab" || groupKey === "SS-02" || groupKey.toLowerCase().includes("cover");
    const dynamicPatch: Record<string, any> = {};

    // A piece's own size (e.g. PW-03 = 2750 × 3130 × 125) is NOT the tank's clear size (3500 × 2500 × 3000),
    // so never copy it across. When the user really resized a piece, move the tank by the same amount.
    if (dynamicDims && productKey === "tank") {
      const dL = Number(dynamicDims.deltaLength) || 0;
      const dH = Number(dynamicDims.deltaHeight) || 0;
      const dT = Number(dynamicDims.deltaThickness) || 0;
      const cur = (k: string, fb: number) => Number(inputs?.[k]) || fb;
      const isShortWall = groupKey === "PW-01" || groupKey === "PW-03";
      const isLongWall = groupKey === "PW-02" || groupKey === "PW-04";
      if (isCoverSlab) {
        if (dL) dynamicPatch.length = Math.max(500, cur("length", 3500) + dL);
        if (dH) dynamicPatch.width = Math.max(500, cur("width", 2500) + dH);
        if (dT) dynamicPatch.roofT = dynamicDims.thickness;
      } else if (isShortWall || isLongWall) {
        if (dL) {
          if (isShortWall) dynamicPatch.width = Math.max(500, cur("width", 2500) + dL);
          else dynamicPatch.length = Math.max(500, cur("length", 3500) + dL);
        }
        if (dH) dynamicPatch.height = Math.max(500, cur("height", 3000) + dH);
        if (dT) dynamicPatch.wallT = dynamicDims.thickness;
      } else if (groupKey === "Base slab") {
        if (dL) dynamicPatch.length = Math.max(500, cur("length", 3500) + dL);
        if (dH) dynamicPatch.width = Math.max(500, cur("width", 2500) + dH);
        if (dT) dynamicPatch.baseT = dynamicDims.thickness;
      }
    }

    onChange({
      ...inputs,
      tankHolesConfig: JSON.stringify(existingConfig),
      ...dynamicPatch,
    });
    toast.success(
      isCustomPiece
        ? `Replaced ${groupKey} with Custom AutoCAD panel & substituted BBS/BOQ!`
        : `Updated ${holes.length} cutouts & dynamic dimensions for ${activePieceInfo?.mark || groupKey}!`,
    );
  };

  // Batch update all currently selected boxes simultaneously
  const handleBatchUpdateSelected = (patch: {
    height?: number;
    thickness?: number;
    length?: number;
    grade?: string;
  }) => {
    if (!inputs || !onChange || selectedBoxes.length === 0) return;

    if (productKey === "wall") {
      const rawBays = inputs["baysConfig"];
      if (!rawBays) return;
      try {
        const bays = JSON.parse(String(rawBays));
        if (!Array.isArray(bays)) return;
        let countUpdated = 0;

        selectedBoxes.forEach((box) => {
          const itemNum = box.item ?? 0;
          const isFooting =
            box.group.toLowerCase().includes("footing") || box.group.startsWith("PF-");
          const isPost =
            box.group.toLowerCase().includes("post") || box.group.toLowerCase().includes("col");

          if (isPost) {
            const bayIndex = Math.min(bays.length - 1, itemNum);
            const b = bays[bayIndex];
            if (b) {
              b.post = {
                ...(b.post || { type: "h-col" as const, width: 250, depth: 350, extraHeight: 0 }),
                ...(patch.height !== undefined && { height: patch.height }),
                ...(patch.thickness !== undefined && { depth: patch.thickness }),
                ...(patch.length !== undefined && { width: patch.length }),
              };
              countUpdated++;
            }
          } else if (isFooting) {
            const bayIndex = Math.min(bays.length - 1, itemNum);
            const b = bays[bayIndex];
            if (b) {
              b.footing = {
                ...(b.footing || {
                  length: 2500,
                  width: 1250,
                  thickness: 200,
                  socketDepth: 500,
                  depthBelowGround: 1200,
                }),
                ...(patch.length !== undefined && { length: patch.length }),
                ...(patch.thickness !== undefined && { width: patch.thickness }),
                ...(patch.height !== undefined && { socketDepth: patch.height }),
              };
              countUpdated++;
            }
          } else {
            // Wall Panel / Retaining / Coping piece
            const bayIndex = Math.min(bays.length - 1, Math.floor(itemNum / 20));
            const pieceIndex = itemNum % 20;
            const b = bays[bayIndex];
            if (b && b.pieces && b.pieces[pieceIndex]) {
              const p = b.pieces[pieceIndex];
              if (patch.height !== undefined) p.height = patch.height;
              if (patch.thickness !== undefined) p.thickness = patch.thickness;
              if (patch.length !== undefined) {
                p.width = patch.length;
                b.length = Math.max(b.length, patch.length);
              }
              if (patch.grade !== undefined) p.grade = patch.grade;
              countUpdated++;
            }
          }
        });

        const totalLengthMm = bays.reduce(
          (sum: number, b: any) => sum + (Number(b.length) || 6820),
          0,
        );
        const nextInputs: Inputs = {
          ...inputs,
          length: totalLengthMm > 0 ? totalLengthMm : Number(inputs.length) || 0,
          baysConfig: JSON.stringify(bays),
        };
        onChange(nextInputs);
        if (onPersistDatabase) {
          onPersistDatabase(nextInputs);
        }
        toast.success(
          `Updated ${countUpdated} elements & synchronized 3D Model with Stepped Elevation!`,
        );
      } catch (err) {
        console.error(err);
      }
      return;
    }

    if (productKey === "drain") {
      const rawPieces = inputs["piecesConfig"];
      if (!rawPieces) return;
      try {
        const pieces = JSON.parse(String(rawPieces));
        if (!Array.isArray(pieces)) return;
        let countUpdated = 0;

        selectedBoxes.forEach((box) => {
          const idx = box.item ?? 0;
          if (pieces[idx]) {
            const p = pieces[idx];
            if (patch.height !== undefined) p.depth = patch.height;
            if (patch.thickness !== undefined) p.wallT = patch.thickness;
            if (patch.length !== undefined) p.length = patch.length;
            countUpdated++;
          }
        });

        const totalLen = pieces.reduce(
          (sum: number, p: any) => sum + (Number(p.length) || 1500),
          0,
        );
        onChange({
          ...inputs,
          length: totalLen,
          run: totalLen,
          piecesConfig: JSON.stringify(pieces),
          ...(patch.grade !== undefined ? { grade: patch.grade } : {}),
        });
        toast.success(`Updated ${countUpdated} selected units simultaneously!`);
      } catch (err) {
        console.error(err);
      }
    }
  };

  const handleSelectAllOfType = (type: "panel" | "post" | "footing") => {
    let matched: Box[] = [];
    if (type === "panel") {
      matched = boxes.filter(
        (b) =>
          b.layer === "concrete" &&
          !b.group.toLowerCase().includes("post") &&
          !b.group.toLowerCase().includes("col") &&
          !b.group.toLowerCase().includes("footing") &&
          !b.group.startsWith("PF-"),
      );
    } else if (type === "post") {
      matched = boxes.filter(
        (b) =>
          b.layer === "concrete" &&
          (b.group.toLowerCase().includes("post") || b.group.toLowerCase().includes("col")),
      );
    } else if (type === "footing") {
      matched = boxes.filter(
        (b) =>
          b.layer === "concrete" &&
          (b.group.toLowerCase().includes("footing") || b.group.startsWith("PF-")),
      );
    }
    setSelectedBoxes(matched);
    setIsMultiSelectMode(true);
    if (matched.length > 0) setSelectedBox(matched[0]!);
    toast.info(`Selected ${matched.length} ${type} elements.`);
  };

  const handleDeleteActivePiece = () => {
    if (!activeBoxForHud || !inputs || !onChange) return;

    if (productKey === "drain") {
      const rawPieces = inputs["piecesConfig"];
      if (rawPieces) {
        try {
          const pieces = JSON.parse(String(rawPieces));
          if (Array.isArray(pieces) && pieces.length > 1) {
            const idx =
              activeBoxForHud.item !== undefined &&
              activeBoxForHud.item >= 0 &&
              activeBoxForHud.item < pieces.length
                ? activeBoxForHud.item
                : 0;
            const pieceName = pieces[idx]?.mark || `Unit #${idx + 1}`;
            const updated = pieces.filter((_, i) => i !== idx);
            const totalLen = updated.reduce(
              (s: number, p: any) => s + (Number(p.length) || 1500),
              0,
            );
            onChange({
              ...inputs,
              piecesConfig: JSON.stringify(updated),
              length: totalLen,
              run: totalLen,
            });
            setSelectedBox(null);
            setHoveredBox(null);
            setEditorOpen(false);
            toast.success(`Deleted ${pieceName} (${updated.length} units remaining)`);
            return;
          } else {
            toast.error(
              "Cannot delete the only remaining drain unit. At least 1 unit is required.",
            );
            return;
          }
        } catch {}
      }
    }

    if (productKey === "wall") {
      const rawBays = inputs["baysConfig"];
      if (rawBays) {
        try {
          const bays = JSON.parse(String(rawBays));
          if (Array.isArray(bays) && bays.length > 0) {
            const itemNum = activeBoxForHud.item ?? 0;
            const isFooting =
              activeBoxForHud.group.toLowerCase().includes("footing") ||
              activeBoxForHud.group.startsWith("PF-");
            const isPost =
              activeBoxForHud.group.toLowerCase().includes("post") ||
              activeBoxForHud.group.toLowerCase().includes("col");

            const bayIndex =
              isFooting || isPost
                ? Math.min(bays.length - 1, itemNum)
                : Math.min(bays.length - 1, Math.floor(itemNum / 20));
            const pieceIndex = itemNum % 20;

            if (isFooting || isPost) {
              if (bays.length > 1) {
                const updatedBays = bays.filter((_, i) => i !== bayIndex);
                const totalLengthMm = updatedBays.reduce(
                  (sum: number, b: any) => sum + (Number(b.length) || 6820),
                  0,
                );
                const nextInputs: Inputs = {
                  ...inputs,
                  baysConfig: JSON.stringify(updatedBays),
                  length: totalLengthMm > 0 ? totalLengthMm : Number(inputs.length) || 0,
                };
                onChange(nextInputs);
                if (onPersistDatabase) {
                  onPersistDatabase(nextInputs);
                }
                setSelectedBox(null);
                setHoveredBox(null);
                setEditorOpen(false);
                toast.success(
                  `Deleted Bay #${bayIndex + 1} (${updatedBays.length} bays remaining). Saved to database.`,
                );
                return;
              } else {
                toast.error("Cannot delete the only bay in the compound wall.");
                return;
              }
            } else {
              const curBay = bays[bayIndex]!;
              const pieces =
                curBay.pieces && curBay.pieces.length > 0
                  ? curBay.pieces
                  : [
                      {
                        id: `p-1`,
                        type: "hcs_retaining",
                        name: "HCS Retaining (HCRW)",
                        width: curBay.length,
                        height: 1200,
                        thickness: 150,
                        grade: "M40",
                        isRetaining: true,
                      },
                      {
                        id: `p-2`,
                        type: "hcs_wall",
                        name: "HCS Wall Panel",
                        width: curBay.length,
                        height: 1200,
                        thickness: 120,
                        grade: "M40",
                        isRetaining: false,
                      },
                      {
                        id: `p-3`,
                        type: "coping_beam",
                        name: "Coping Cap Beam",
                        width: curBay.length,
                        height: 150,
                        thickness: 300,
                        grade: "M30",
                        isRetaining: false,
                      },
                    ];
              const targetIdx = pieceIndex < pieces.length ? pieceIndex : 0;
              const deletedPieceName = pieces[targetIdx]?.name || `Piece #${targetIdx + 1}`;

              if (pieces.length > 1) {
                const updatedPieces = pieces.filter((_: any, i: number) => i !== targetIdx);
                const updatedBay = { ...curBay, pieces: updatedPieces };
                const updatedBays = [...bays];
                updatedBays[bayIndex] = updatedBay;

                const totalLengthMm = updatedBays.reduce(
                  (sum: number, b: any) => sum + (Number(b.length) || 6820),
                  0,
                );
                const nextInputs: Inputs = {
                  ...inputs,
                  baysConfig: JSON.stringify(updatedBays),
                  length: totalLengthMm > 0 ? totalLengthMm : Number(inputs.length) || 0,
                };
                onChange(nextInputs);
                if (onPersistDatabase) {
                  onPersistDatabase(nextInputs);
                }
                setSelectedBox(null);
                setHoveredBox(null);
                setEditorOpen(false);
                toast.success(
                  `Deleted ${deletedPieceName} from Bay #${bayIndex + 1}. Saved to database.`,
                );
                return;
              } else if (bays.length > 1) {
                const updatedBays = bays.filter((_, i) => i !== bayIndex);
                const totalLengthMm = updatedBays.reduce(
                  (sum: number, b: any) => sum + (Number(b.length) || 6820),
                  0,
                );
                const nextInputs: Inputs = {
                  ...inputs,
                  baysConfig: JSON.stringify(updatedBays),
                  length: totalLengthMm > 0 ? totalLengthMm : Number(inputs.length) || 0,
                };
                onChange(nextInputs);
                if (onPersistDatabase) {
                  onPersistDatabase(nextInputs);
                }
                setSelectedBox(null);
                setHoveredBox(null);
                setEditorOpen(false);
                toast.success(
                  `Deleted Bay #${bayIndex + 1} (${updatedBays.length} bays remaining). Saved to database.`,
                );
                return;
              } else {
                toast.error("Cannot delete the only panel in the wall.");
                return;
              }
            }
          }
        } catch {}
      }
    }

    toast.error("Unable to delete this element.");
  };

  const handleDoneEditing = () => {
    setEditorOpen(false);
    setSelectedBox(null);
    setSelectedBoxes([]);
    setHoveredBox(null);
    setIsolateMode("none");
    if (onPersistDatabase) {
      onPersistDatabase();
    }
    toast.success("3D Model changes saved to database.");
  };

  const handleAddBayPiece = (type: "hcs_wall" | "hcs_retaining") => {
    if (!onChange || !inputs || productKey !== "wall") return;
    const rawBays = inputs["baysConfig"];
    if (!rawBays) return;
    try {
      const bays = JSON.parse(String(rawBays));
      if (!Array.isArray(bays) || bays.length === 0) return;
      const itemNum = activeBoxForHud?.item ?? 0;
      const isFooting =
        activeBoxForHud?.group.toLowerCase().includes("footing") ||
        activeBoxForHud?.group.startsWith("PF-");
      const isPost =
        activeBoxForHud?.group.toLowerCase().includes("post") ||
        activeBoxForHud?.group.toLowerCase().includes("col");
      const bayIndex =
        isFooting || isPost
          ? Math.min(bays.length - 1, Math.max(0, itemNum))
          : Math.min(bays.length - 1, Math.max(0, Math.floor(itemNum / 20)));

      const curBay = bays[bayIndex]!;
      const existingPieces: PanelPiece[] =
        curBay.pieces && curBay.pieces.length > 0
          ? [...curBay.pieces]
          : getBayPieces(curBay, Number(inputs.height) || 2400);

      const bayW = curBay.length || 6820;
      const nextPieceId = `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

      let newPiece: PanelPiece;
      if (type === "hcs_retaining") {
        newPiece = {
          id: nextPieceId,
          type: "hcs_retaining",
          name: "HCS Retaining Panel (HCRW)",
          width: bayW,
          height: 1200,
          thickness: 150,
          grade: "M40",
          isRetaining: true,
        };
        // Place retaining wall at the bottom of the stack (before regular wall panels)
        const firstNonRetainingIdx = existingPieces.findIndex((p) => !p.isRetaining);
        if (firstNonRetainingIdx >= 0) {
          existingPieces.splice(firstNonRetainingIdx, 0, newPiece);
        } else {
          existingPieces.unshift(newPiece);
        }
      } else {
        const wallTiersCount = existingPieces.filter(
          (p) => !p.isRetaining && p.type !== "coping_beam",
        ).length;
        newPiece = {
          id: nextPieceId,
          type: "hcs_wall",
          name: `HCS Wall Panel Tier ${wallTiersCount + 1}`,
          width: bayW,
          height: 1200,
          thickness: 120,
          grade: "M40",
          isRetaining: false,
        };
        // If coping beam exists at the end, insert right before coping beam
        const copingIdx = existingPieces.findIndex(
          (p) => p.type === "coping_beam" || p.name.toLowerCase().includes("coping"),
        );
        if (copingIdx >= 0) {
          existingPieces.splice(copingIdx, 0, newPiece);
        } else {
          existingPieces.push(newPiece);
        }
      }

      const updatedBay = { ...curBay, pieces: existingPieces };
      const updatedBays = [...bays];
      updatedBays[bayIndex] = updatedBay;

      const totalLengthMm = updatedBays.reduce(
        (sum: number, b: any) => sum + (Number(b.length) || 6820),
        0,
      );

      const nextInputs: Inputs = {
        ...inputs,
        baysConfig: JSON.stringify(updatedBays),
        length: totalLengthMm > 0 ? totalLengthMm : Number(inputs.length) || 0,
      };

      onChange(nextInputs);
      if (onPersistDatabase) {
        onPersistDatabase(nextInputs);
      }
      toast.success(`Added ${newPiece.name} to Bay #${bayIndex + 1}! Saved to database.`);
    } catch {
      toast.error("Failed to add course piece to bay.");
    }
  };

  const handleRemoveBayPiece = (targetIdx: number) => {
    if (!onChange || !inputs || productKey !== "wall") return;
    const rawBays = inputs["baysConfig"];
    if (!rawBays) return;
    try {
      const bays = JSON.parse(String(rawBays));
      if (!Array.isArray(bays) || bays.length === 0) return;
      const itemNum = activeBoxForHud?.item ?? 0;
      const isFooting =
        activeBoxForHud?.group.toLowerCase().includes("footing") ||
        activeBoxForHud?.group.startsWith("PF-");
      const isPost =
        activeBoxForHud?.group.toLowerCase().includes("post") ||
        activeBoxForHud?.group.toLowerCase().includes("col");
      const bayIndex =
        isFooting || isPost
          ? Math.min(bays.length - 1, Math.max(0, itemNum))
          : Math.min(bays.length - 1, Math.max(0, Math.floor(itemNum / 20)));

      const curBay = bays[bayIndex]!;
      const existingPieces: PanelPiece[] =
        curBay.pieces && curBay.pieces.length > 0
          ? [...curBay.pieces]
          : getBayPieces(curBay, Number(inputs.height) || 2400);

      if (existingPieces.length <= 1) {
        toast.error("Cannot remove the only remaining course piece in this bay.");
        return;
      }

      const deleted = existingPieces[targetIdx];
      const updatedPieces = existingPieces.filter((_, i) => i !== targetIdx);
      const updatedBay = { ...curBay, pieces: updatedPieces };
      const updatedBays = [...bays];
      updatedBays[bayIndex] = updatedBay;

      const totalLengthMm = updatedBays.reduce(
        (sum: number, b: any) => sum + (Number(b.length) || 6820),
        0,
      );

      const nextInputs: Inputs = {
        ...inputs,
        baysConfig: JSON.stringify(updatedBays),
        length: totalLengthMm > 0 ? totalLengthMm : Number(inputs.length) || 0,
      };

      onChange(nextInputs);
      if (onPersistDatabase) {
        onPersistDatabase(nextInputs);
      }
      toast.success(
        `Removed ${deleted?.name || "piece"} from Bay #${bayIndex + 1}. Saved to database.`,
      );
    } catch {
      toast.error("Failed to remove course piece.");
    }
  };

  return (
    <div
      className={cn(
        "grid overflow-hidden rounded-md border border-border bg-card transition-all",
        isFullscreen
          ? "fixed inset-0 z-50 h-screen w-screen rounded-none border-0 p-2 shadow-2xl"
          : "min-h-[500px] h-full",
        panelOpen ? "lg:grid-cols-[minmax(0,1fr)_310px]" : "lg:grid-cols-[minmax(0,1fr)_44px]",
        className,
      )}
    >
      <div className="relative h-full min-h-[460px] bg-muted/30">
        <div className="absolute inset-0 opacity-50 [background-image:linear-gradient(var(--border)_1px,transparent_1px),linear-gradient(90deg,var(--border)_1px,transparent_1px)] [background-size:32px_32px]" />

        {/* Top-Left Control Bar & Selection Edit HUD */}
        {/* Sits in its own row below the right-hand toolbar (Multi-Select … fullscreen, ~600px wide, wraps on narrow
            screens) so the two never overlap; the viewer sits beside the parameter panel, so window breakpoints
            cannot tell whether both would fit on one line. */}
        <div className="absolute left-3 top-24 md:top-14 z-20 flex flex-col gap-2 max-w-[calc(100%-1.5rem)] pointer-events-none">
          {/* Row 1: Top Floating Control Bar */}
          <div className="flex flex-wrap items-center gap-2 pointer-events-auto">
            {shapes.length > 0 && (
              <div className="flex items-center gap-1.5 rounded-md border border-border bg-background/90 px-2 py-1 shadow-sm backdrop-blur">
                <span className="font-mono text-[10px] text-muted-foreground">Shape:</span>
                <select
                  value={isolatedShape || ""}
                  onChange={(e) => setIsolatedShape(e.target.value || null)}
                  className="h-6 rounded bg-muted px-1.5 font-mono text-[11px] text-foreground outline-none cursor-pointer focus:ring-1 focus:ring-primary"
                >
                  <option value="">All Rebar Shapes ({rods.length} bars)</option>
                  {shapes.map((s) => (
                    <option key={s} value={s}>
                      {s} · {SHAPE_NAMES[s] || s} ({rods.filter((r) => rodShape(r) === s).length})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {groups.length > 1 && (
              <div className="flex items-center gap-1.5 rounded-md border border-border bg-background/90 px-2 py-1 shadow-sm backdrop-blur">
                <span className="font-mono text-[10px] text-muted-foreground">Element:</span>
                <select
                  value={
                    hidden.size === groups.length - 1
                      ? groups.find((g) => !hidden.has(g)) || ""
                      : ""
                  }
                  onChange={(e) => {
                    if (!e.target.value) setHidden(new Set());
                    else isolateElement(e.target.value);
                  }}
                  className="h-6 rounded bg-muted px-1.5 font-mono text-[11px] text-foreground outline-none cursor-pointer focus:ring-1 focus:ring-primary"
                >
                  <option value="">All Elements ({groups.length})</option>
                  {groups.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Quick Dynamic Badge */}
            {inputs && (
              <div className="hidden sm:flex items-center gap-1 rounded-md border border-primary/30 bg-primary/10 px-2 py-1 font-mono text-[9.5px] font-bold text-primary shadow-xs">
                <Zap className="size-3 text-primary animate-pulse" />
                <span>3D Live Interactive Engine Active</span>
              </div>
            )}

            {/* Compound Wall Distinct Color Legend */}
            {productKey === "wall" && (
              <div className="flex items-center gap-2 flex-wrap rounded-md border border-border bg-background/95 px-2.5 py-1 shadow-sm backdrop-blur text-[9.5px] font-mono">
                <span className="font-bold text-foreground text-[10px] mr-0.5">Colors:</span>
                <span
                  className="flex items-center gap-1 font-semibold text-blue-700 dark:text-blue-400"
                  title="Precast H-Column (Cobalt Blue #2563eb)"
                >
                  <span className="size-2 rounded-full bg-[#2563eb] inline-block shadow-xs" />{" "}
                  Column
                </span>
                <span
                  className="flex items-center gap-1 font-semibold text-indigo-700 dark:text-indigo-400"
                  title="Corner / Turn Column (Indigo #4338ca)"
                >
                  <span className="size-2 rounded-full bg-[#4338ca] inline-block shadow-xs" />{" "}
                  Corner Col
                </span>
                <span
                  className="flex items-center gap-1 font-semibold text-orange-700 dark:text-orange-400"
                  title="Coping Cap Beam (Terracotta #ea580c)"
                >
                  <span className="size-2 rounded-full bg-[#ea580c] inline-block shadow-xs" />{" "}
                  Coping
                </span>
                <span
                  className="flex items-center gap-1 font-semibold text-amber-700 dark:text-amber-400"
                  title="Retaining Wall Panel HCRW (Earth Ochre #b45309)"
                >
                  <span className="size-2 rounded-full bg-[#b45309] inline-block shadow-xs" />{" "}
                  Retaining HCRW
                </span>
                <span
                  className="flex items-center gap-1 font-semibold text-slate-600 dark:text-slate-300"
                  title="Precast Wall Panel HCS (Slate Grey #64748b)"
                >
                  <span className="size-2 rounded-full bg-[#64748b] inline-block shadow-xs" /> Wall
                  Panel
                </span>
                <span
                  className="flex items-center gap-1 font-semibold text-slate-800 dark:text-slate-400"
                  title="Pocket Footing (Dark Charcoal #334155)"
                >
                  <span className="size-2 rounded-full bg-[#334155] inline-block shadow-xs" />{" "}
                  Footing
                </span>
                <span
                  className="flex items-center gap-1 font-semibold text-slate-900 dark:text-slate-500"
                  title="Base Bedding / PCC (Deep Basalt #1e293b)"
                >
                  <span className="size-2 rounded-full bg-[#1e293b] inline-block shadow-xs" />{" "}
                  Bedding
                </span>
              </div>
            )}

            {/* Precast U-Drain Distinct Color Legend */}
            {productKey === "drain" && (
              <div className="flex items-center gap-2 flex-wrap rounded-md border border-border bg-background/95 px-2.5 py-1 shadow-sm backdrop-blur text-[9.5px] font-mono">
                <span className="font-bold text-foreground text-[10px] mr-0.5">Colors:</span>
                <span
                  className="flex items-center gap-1 font-semibold text-sky-700 dark:text-sky-400"
                  title="Precast U-Drain Channel (Light Blue #0284c7)"
                >
                  <span className="size-2 rounded-full bg-[#0284c7] inline-block shadow-xs" />{" "}
                  U-Drain Channel (Light Blue)
                </span>
                <span
                  className="flex items-center gap-1 font-semibold text-slate-700 dark:text-slate-300"
                  title="Precast Cover Slab (Ash Concrete #64748b)"
                >
                  <span className="size-2 rounded-full bg-[#64748b] inline-block shadow-xs" /> Cover
                  Slab (Ash)
                </span>
                <span
                  className="flex items-center gap-1 font-semibold text-slate-800 dark:text-slate-400"
                  title="Lean Concrete Bedding (Deep Basalt #1e293b)"
                >
                  <span className="size-2 rounded-full bg-[#1e293b] inline-block shadow-xs" />{" "}
                  Bedding
                </span>
                <span
                  className="flex items-center gap-1 font-semibold text-teal-700 dark:text-teal-400"
                  title="Catchpit Chamber (Teal #0d9488)"
                >
                  <span className="size-2 rounded-full bg-[#0d9488] inline-block shadow-xs" />{" "}
                  Catchpit
                </span>
              </div>
            )}

            {/* Active Element Selection 3D Focus Pill */}
            {selectedBox && (
              <div className="flex items-center gap-1.5 rounded-md border border-primary/50 bg-background/95 px-2 py-1 shadow-md backdrop-blur animate-in fade-in">
                <span className="flex items-center gap-1 font-mono text-[10px] font-bold text-foreground">
                  <Eye className="size-3 text-primary" />
                  <span className="text-muted-foreground">3D View:</span>
                  <span className="text-primary truncate max-w-[130px]">
                    {activePieceInfo?.mark || selectedBox.group}
                  </span>
                </span>
                <div className="flex items-center gap-0.5 rounded bg-muted/60 p-0.5 text-[9px] font-mono">
                  <button
                    type="button"
                    onClick={() => setIsolateMode("selected")}
                    className={cn(
                      "rounded px-1.5 py-0.5 font-bold transition-colors cursor-pointer",
                      isolateMode === "selected"
                        ? "bg-primary text-primary-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                    title="Show ONLY this element in 3D (Hides everything else)"
                  >
                    Only This
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsolateMode("category")}
                    className={cn(
                      "rounded px-1.5 py-0.5 font-bold transition-colors cursor-pointer",
                      isolateMode === "category"
                        ? "bg-primary text-primary-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                    title="Show all elements of this type (e.g. all Footers or all Columns)"
                  >
                    All{" "}
                    {activePieceInfo?.name?.toLowerCase().includes("footing") ||
                    activePieceInfo?.group?.toLowerCase().includes("footing") ||
                    activePieceInfo?.group?.startsWith("PF")
                      ? "Footings"
                      : activePieceInfo?.name?.toLowerCase().includes("col") ||
                          activePieceInfo?.group?.toLowerCase().includes("post") ||
                          activePieceInfo?.group?.toLowerCase().includes("col")
                        ? "Columns"
                        : "Type"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsolateMode("none")}
                    className={cn(
                      "rounded px-1.5 py-0.5 font-bold transition-colors cursor-pointer",
                      isolateMode === "none"
                        ? "bg-primary text-primary-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                    title="Show entire model (with this element highlighted)"
                  >
                    Show All
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Row 2: Selection Dimension & Edit HUD Badge (Shows at the TOP ONLY when clicked/selected) */}
          {selectedBox && activePieceInfo && !editorOpen && (
            <div className="flex flex-col gap-1 rounded-xl border border-primary/40 bg-background/95 p-3 shadow-xl backdrop-blur-md max-w-sm sm:max-w-md transition-all duration-150 animate-in fade-in slide-in-from-top-2 pointer-events-auto">
              <div className="flex items-center justify-between gap-2 border-b border-border/80 pb-1.5">
                <div className="flex items-center gap-1.5 min-w-0">
                  <BoxIcon className="size-4 text-primary shrink-0" />
                  <span className="font-bold text-xs text-foreground truncate">
                    {activePieceInfo.mark}
                  </span>
                  <span
                    className={cn(
                      "rounded px-1.5 py-0.2 font-mono text-[8px] font-bold uppercase",
                      activePieceInfo.isCustom
                        ? "bg-amber-500/20 text-amber-600 dark:text-amber-400"
                        : "bg-primary/10 text-primary",
                    )}
                  >
                    {activePieceInfo.isCustom ? "Custom" : "Standard"}
                  </span>
                </div>
                <div className="flex items-center gap-1 flex-wrap">
                  {/* Option to separate element & draw cutouts (hole, notch, opening, pen) */}
                  <Button
                    size="sm"
                    variant="default"
                    className="h-5 px-1.5 text-[9px] gap-1 font-bold cursor-pointer bg-amber-500 hover:bg-amber-600 text-white shadow-xs"
                    onClick={() => {
                      setSketchModalTab("draw");
                      setSketchModalOpen(true);
                    }}
                    title="Separate Element: Draw Holes, Notches & Cutouts"
                  >
                    <Scissors className="size-2.5" /> Separate & Draw Cutouts
                  </Button>

                  {/* Option to apply Custom Specifications from AutoCAD DWG or PDF */}
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-5 px-1.5 text-[9px] gap-1 font-bold cursor-pointer text-blue-600 border-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/40"
                    onClick={() => {
                      setSketchModalTab("cad");
                      setSketchModalOpen(true);
                    }}
                    title="Import Custom Specifications from AutoCAD (DWG/DXF) or PDF"
                  >
                    <FileCode className="size-2.5" /> AutoCAD / PDF Specs
                  </Button>

                  {inputs && onChange && !isTank && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-5 px-1.5 text-[9px] gap-1 font-semibold cursor-pointer text-muted-foreground hover:text-foreground"
                      onClick={() => {
                        setSelectedBox(activeBoxForHud);
                        setEditorOpen(true);
                      }}
                      title="Edit Dimensions"
                    >
                      <Edit3 className="size-2.5" /> Edit
                    </Button>
                  )}

                  {inputs && onChange && (
                    <Button
                      size="sm"
                      variant="destructive"
                      className="h-5 px-1.5 text-[9px] gap-1 font-semibold cursor-pointer bg-red-600/90 hover:bg-red-600 text-white"
                      onClick={() => {
                        handleDeleteActivePiece();
                      }}
                      title="Delete Piece"
                    >
                      <Trash2 className="size-2.5" /> Delete
                    </Button>
                  )}
                  <Button
                    size="icon"
                    variant="ghost"
                    className="size-5 text-muted-foreground hover:text-foreground cursor-pointer"
                    onClick={() => {
                      setSelectedBox(null);
                      setHoveredBox(null);
                    }}
                    title="Close HUD"
                  >
                    <X className="size-3" />
                  </Button>
                </div>
              </div>

              {/* Live Dimensions Display */}
              <div className="grid grid-cols-2 gap-x-3 gap-y-1 font-mono text-[10px] text-muted-foreground pt-0.5">
                <div>
                  Length (L):{" "}
                  <b className="text-foreground">{Math.round(activePieceInfo.length)} mm</b>
                </div>
                <div>
                  Width (W):{" "}
                  <b className="text-foreground">{Math.round(activePieceInfo.width)} mm</b>
                </div>
                <div>
                  Height (H):{" "}
                  <b className="text-foreground">{Math.round(activePieceInfo.height)} mm</b>
                </div>
                <div>
                  Thick (t):{" "}
                  <b className="text-foreground">{Math.round(activePieceInfo.thickness)} mm</b>
                </div>
                <div>
                  Concrete:{" "}
                  <b className="text-foreground">{activePieceInfo.volumeM3.toFixed(3)} m³</b>
                </div>
                <div>
                  Weight:{" "}
                  <b className="text-foreground">{activePieceInfo.weightTonnes.toFixed(2)} t</b>
                </div>
              </div>

              {/* Custom Attributes / Accessories */}
              {(activePieceInfo.pipeHole ||
                activePieceInfo.siteCut ||
                activePieceInfo.bayAngle !== undefined) && (
                <div className="flex flex-wrap gap-1 border-t border-border/60 pt-1 text-[9px]">
                  {activePieceInfo.pipeHole && activePieceInfo.pipeHole !== "None" && (
                    <span className="rounded bg-primary/10 px-1 font-mono font-semibold text-primary">
                      Core: {activePieceInfo.pipeHole} ({activePieceInfo.holeFace || "Left"})
                    </span>
                  )}
                  {activePieceInfo.siteCut && activePieceInfo.siteCut !== "None" && (
                    <span className="rounded bg-amber-500/15 px-1 font-mono font-semibold text-amber-600">
                      Cut: {activePieceInfo.siteCut}
                    </span>
                  )}
                  {activePieceInfo.bayAngle !== undefined && activePieceInfo.bayAngle !== 0 && (
                    <span className="rounded bg-blue-500/15 px-1 font-mono font-semibold text-blue-600">
                      Turn: {activePieceInfo.bayAngle}°
                    </span>
                  )}
                </div>
              )}

              {/* Cutouts & CAD Specifications Applied Status Badges */}
              {((activePieceInfo.holes && activePieceInfo.holes.length > 0) ||
                (activePieceInfo.customSpecs && activePieceInfo.customSpecs.length > 0)) && (
                <div className="flex flex-wrap items-center gap-1.5 border-t border-border/60 pt-1 text-[9px]">
                  {activePieceInfo.holes && activePieceInfo.holes.length > 0 && (
                    <span className="rounded bg-amber-500/15 px-1.5 py-0.2 font-mono font-bold text-amber-700 dark:text-amber-300 flex items-center gap-1">
                      <Scissors className="size-2.5" />
                      {activePieceInfo.holes.length} Cutouts (
                      {activePieceInfo.holes.filter((h) => h.isNotch).length} Notches,{" "}
                      {activePieceInfo.holes.filter((h) => !h.isNotch).length} Holes)
                    </span>
                  )}
                  {activePieceInfo.customSpecs && activePieceInfo.customSpecs.length > 0 && (
                    <span className="rounded bg-blue-500/15 px-1.5 py-0.2 font-mono font-bold text-blue-700 dark:text-blue-300 flex items-center gap-1">
                      <FileCode className="size-2.5" />
                      {activePieceInfo.customSpecs.length} CAD Specs
                    </span>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Row 3: Multi-Select Batch Edit Card */}
          {selectedBoxes.length > 1 && (
            <div className="flex flex-col gap-1.5 rounded-xl border border-primary/50 bg-background/95 p-3 shadow-xl backdrop-blur-md max-w-sm animate-in fade-in slide-in-from-top-2 pointer-events-auto">
              <div className="flex items-center justify-between gap-3 border-b border-border/80 pb-1.5">
                <div className="flex items-center gap-1.5">
                  <Layers3 className="size-4 text-primary shrink-0" />
                  <span className="font-bold text-xs text-foreground">
                    {selectedBoxes.length} Elements Selected
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  {!isTank && (
                    <Button
                      size="sm"
                      variant="default"
                      className="h-5.5 px-2 text-[9.5px] font-bold gap-1 cursor-pointer"
                      onClick={() => {
                        setSelectedBox(selectedBoxes[selectedBoxes.length - 1]!);
                        setEditorOpen(true);
                      }}
                      title="Edit Selected Elements"
                    >
                      <Sliders className="size-2.5" /> Batch Edit
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-5.5 px-1.5 text-[9px] cursor-pointer"
                    onClick={() => {
                      setSelectedBoxes([]);
                      setSelectedBox(null);
                    }}
                    title="Clear Selection"
                  >
                    Clear
                  </Button>
                </div>
              </div>
              <div className="flex flex-wrap gap-1 max-h-20 overflow-y-auto text-[8.5px] font-mono">
                {selectedBoxes.map((b, idx) => (
                  <span
                    key={idx}
                    className="rounded bg-primary/10 text-primary border border-primary/20 px-1.5 py-0.2"
                  >
                    {b.group}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* 3D SVG Canvas */}
        <svg
          role="img"
          aria-label={`3D model, ${label}`}
          viewBox={vb.join(" ")}
          onDoubleClick={() => setPan({ x: 0, y: 0 })}
          className="relative h-full w-full cursor-grab touch-none select-none active:cursor-grabbing"
          onPointerDown={(e) => {
            pointerDownRef.current = { x: e.clientX, y: e.clientY, time: Date.now() };
            if (measuring) {
              const svg = e.currentTarget,
                pt = svg.createSVGPoint();
              pt.x = e.clientX;
              pt.y = e.clientY;
              const m = svg.getScreenCTM();
              if (!m) return;
              const q = pt.matrixTransform(m.inverse());
              const best = corners
                .map((c) => {
                  const [sx, sy] = toScreen(c, cam);
                  return { c, d: Math.hypot(sx - q.x, sy - q.y) };
                })
                .sort((a, b) => a.d - b.d)[0];
              if (best && best.d < vw * 0.03)
                setPicks((p) => (p.length >= 2 ? [best.c] : [...p, best.c]));
              return;
            }

            // Marquee Mode activation: when in Multi-Select mode or Shift key is held down
            if (isMultiSelectMode || e.shiftKey) {
              const svg = e.currentTarget;
              const pt = svg.createSVGPoint();
              pt.x = e.clientX;
              pt.y = e.clientY;
              const m = svg.getScreenCTM();
              if (m) {
                const q = pt.matrixTransform(m.inverse());
                marqueeStartRef.current = {
                  svgX: q.x,
                  svgY: q.y,
                  clientX: e.clientX,
                  clientY: e.clientY,
                };
              }
              try {
                svg.setPointerCapture(e.pointerId);
              } catch {}
              return;
            }

            drag.current = {
              startX: e.clientX,
              startY: e.clientY,
              x: e.clientX,
              y: e.clientY,
              shift: e.shiftKey,
              moved: false,
              pointerId: e.pointerId,
            };
          }}
          onPointerMove={onMove}
          onPointerUp={(e) => {
            // Check if marquee selection just finished
            if (marqueeStartRef.current) {
              try {
                if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                }
              } catch {}

              const mStart = marqueeStartRef.current;
              marqueeStartRef.current = null;
              const wasMarqueeDrag =
                Math.hypot(e.clientX - mStart.clientX, e.clientY - mStart.clientY) > 6;

              if (wasMarqueeDrag && marquee) {
                const minX = Math.min(marquee.x1, marquee.x2);
                const maxX = Math.max(marquee.x1, marquee.x2);
                const minY = Math.min(marquee.y1, marquee.y2);
                const maxY = Math.max(marquee.y1, marquee.y2);

                const hitBoxes: Box[] = [];
                for (const p of polys) {
                  const pts = p.pts;
                  const inside = pts.some(
                    (pt) => pt[0] >= minX && pt[0] <= maxX && pt[1] >= minY && pt[1] <= maxY,
                  );
                  if (inside && !hitBoxes.some((b) => isSameBox(b, p.box))) {
                    hitBoxes.push(p.box);
                  }
                }

                if (hitBoxes.length > 0) {
                  setSelectedBoxes((prev) => {
                    const combined = [...prev];
                    for (const hb of hitBoxes) {
                      if (!combined.some((b) => isSameBox(b, hb))) {
                        combined.push(hb);
                      }
                    }
                    return combined;
                  });
                  setSelectedBox(hitBoxes[0]!);
                  toast.success(`Selected ${hitBoxes.length} elements within blue selection area`);
                }
                setMarquee(null);
                lastDownBoxRef.current = null;
                return;
              }
              setMarquee(null);
            }

            const wasDrag = drag.current?.moved;
            const isModifier = e.shiftKey || e.ctrlKey || e.metaKey;
            const targetBox = lastDownBoxRef.current;

            if (rafRef.current) {
              cancelAnimationFrame(rafRef.current);
              rafRef.current = null;
            }
            if (isInteractingRef.current) {
              isInteractingRef.current = false;
              setIsInteracting(false);
            }

            if (drag.current) {
              try {
                if (e.currentTarget.hasPointerCapture(drag.current.pointerId)) {
                  e.currentTarget.releasePointerCapture(drag.current.pointerId);
                }
              } catch {}
            }
            drag.current = null;
            pointerDownRef.current = null;

            if (!wasDrag) {
              const now = Date.now();
              if (now - lastClickHandledRef.current > 80) {
                lastClickHandledRef.current = now;
                if (targetBox) {
                  handleBoxSelect(targetBox, isModifier);
                } else if (!isMultiSelectMode && !isModifier) {
                  handleBoxSelect(null, false);
                }
              }
            }
            lastDownBoxRef.current = null;
          }}
          onPointerCancel={(e) => {
            if (rafRef.current) {
              cancelAnimationFrame(rafRef.current);
              rafRef.current = null;
            }
            if (isInteractingRef.current) {
              isInteractingRef.current = false;
              setIsInteracting(false);
            }
            if (marqueeStartRef.current) {
              try {
                if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                }
              } catch {}
              marqueeStartRef.current = null;
              setMarquee(null);
            }
            if (drag.current) {
              try {
                if (e.currentTarget.hasPointerCapture(drag.current.pointerId)) {
                  e.currentTarget.releasePointerCapture(drag.current.pointerId);
                }
              } catch {}
            }
            drag.current = null;
            pointerDownRef.current = null;
            lastDownBoxRef.current = null;
          }}
          onWheel={(e) => {
            if (e.shiftKey) {
              const dx = e.deltaX || e.deltaY;
              setPan((p) => ({ ...p, x: p.x + dx * (vw / 600) }));
            } else {
              const factor = e.deltaY < 0 ? 1.2 : 0.833;
              const rect = e.currentTarget.getBoundingClientRect();
              const fx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
              const fy = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
              const newZoom = Math.max(0.05, Math.min(300, zoom * factor));
              if (newZoom !== zoom) {
                const actualFactor = newZoom / zoom;
                setPan((p) => ({
                  x: p.x + (fx - 0.5) * vw * (1 - 1 / actualFactor),
                  y: p.y + (fy - 0.5) * vh * (1 - 1 / actualFactor),
                }));
                setZoom(newZoom);
              }
            }
          }}
          onClick={(e) => {
            if (
              e.target === e.currentTarget &&
              !isMultiSelectMode &&
              !e.shiftKey &&
              !e.ctrlKey &&
              !e.metaKey
            ) {
              handleBoxSelect(null, false);
            }
          }}
        >
          <Faces
            polys={polys}
            opacity={activeOpacity}
            hoveredBox={hoveredBox}
            selectedBox={selectedBox}
            selectedBoxes={selectedBoxes}
            productKey={productKey}
            onHoverBox={(box) => {
              setHoveredBox(box);
            }}
            onDownBox={(box) => {
              lastDownBoxRef.current = box;
            }}
            onSelectBox={(box, shiftKey) => {
              const now = Date.now();
              if (now - lastClickHandledRef.current > 180) {
                lastClickHandledRef.current = now;
                handleBoxSelect(box, shiftKey);
              }
            }}
            onDoubleClickBox={(box) => {
              centerOnBox(box);
              handleBoxSelect(box, false);
              const isTankBox =
                productKey === "tank" ||
                Boolean(productKey?.toLowerCase().includes("tank")) ||
                box.group === "Tank" ||
                box.group === "Cover Slab" ||
                box.group === "SS-02" ||
                box.group === "SS-01" ||
                Boolean(box.group?.startsWith("PW-")) ||
                box.group === "Base slab";
              if (!isTankBox) {
                setEditorOpen(true);
              }
            }}
          />
          {/* Render 3D Hole Cutouts & Trimmers for ALL elements in the model */}
          <g pointerEvents="none">
            {boxes.flatMap((b) => {
              // Gather holes for this box: from b.holes, tankHolesConfig, piecesConfig, baysConfig, or activePieceInfo
              let bHoles: ElementHole[] = (b as any).holes || [];
              if (bHoles.length === 0 && inputs) {
                if (inputs["tankHolesConfig"]) {
                  try {
                    const conf =
                      typeof inputs["tankHolesConfig"] === "string"
                        ? JSON.parse(inputs["tankHolesConfig"])
                        : inputs["tankHolesConfig"];
                    if (conf[b.group]?.holes) bHoles = conf[b.group].holes;
                  } catch {}
                }
              }
              if (
                bHoles.length === 0 &&
                selectedBox &&
                isSameBox(selectedBox, b) &&
                activePieceInfo?.holes
              ) {
                bHoles = activePieceInfo.holes;
              }
              if (!bHoles || bHoles.length === 0) return [];

              // For elements composed of multiple concrete boxes (e.g., wall panels with top bearing corbels),
              // ONLY project holes/cutouts onto the primary main element box (largest volume).
              // Never project wall penetrations onto corbels (prevents phantom floating cutout in mid-air!).
              const sameGroupBoxes = boxes.filter(
                (bx) => bx.group === b.group && bx.layer === "concrete",
              );
              if (sameGroupBoxes.length > 1) {
                const maxBox = sameGroupBoxes.reduce(
                  (max, curr) => (curr.w * curr.d * curr.h > max.w * max.d * max.h ? curr : max),
                  sameGroupBoxes[0]!,
                );
                if (b !== maxBox) return [];
              }
              if (b.h <= 250 && (b.w <= 250 || b.d <= 250)) return [];

              const isSelected = selectedBox && isSameBox(selectedBox, b);
              const isHoriz =
                b.h <= 350 ||
                b.group.toLowerCase().includes("slab") ||
                b.group.toLowerCase().includes("cover") ||
                b.group.toLowerCase().includes("base");
              const isXWall = !isHoriz && b.w >= b.d;
              const isYWall = !isHoriz && b.d > b.w;

              const faceW = isHoriz ? b.w : isXWall ? b.w : b.d;
              const faceH = isHoriz ? b.d : b.h;
              const thick = isHoriz ? b.h : isXWall ? b.d : b.w;

              const pL = isHoriz ? b.w : isXWall ? b.w : b.d;
              const pH = isHoriz ? b.d : b.h;

              // Local 3D coordinate system for this face
              let origin: Vec = [b.x, b.y, b.z];
              let uVec: Vec = [1, 0, 0];
              let vVec: Vec = [0, 1, 0];
              let nVec: Vec = [0, 0, 1];

              if (isHoriz) {
                origin = [b.x, b.y, b.z + b.h + 0.5]; // top face
                uVec = [1, 0, 0]; // X
                vVec = [0, 1, 0]; // Y
                nVec = [0, 0, 1];
              } else if (isXWall) {
                origin = [b.x, b.y + b.d + 0.5, b.z]; // front face
                uVec = [1, 0, 0]; // X
                vVec = [0, 0, 1]; // Z
                nVec = [0, 1, 0];
              } else {
                origin = [b.x + b.w + 0.5, b.y, b.z]; // side face
                uVec = [0, 1, 0]; // Y
                vVec = [0, 0, 1]; // Z
                nVec = [1, 0, 0];
              }

              return bHoles.map((hole: ElementHole, hIdx: number) => {
                const isCircle = hole.type === "circle";
                const isCut = hole.type === "cut";
                const isNotch = !!hole.isNotch || !!hole.edge;
                const dia = hole.dia || 160;
                const rad = dia / 2;
                const hw = hole.width || dia;
                const hh = hole.height || dia;

                // Scale factor if 2D sketch canvas dimensions differed slightly from 3D box
                const scaleX = pL > 0 ? faceW / pL : 1;
                const scaleY = pH > 0 ? faceH / pH : 1;

                let hx0 = (hole.x || 0) * scaleX;
                let hx1 = ((hole.x || 0) + hw) * scaleX;
                let hy0 = (hole.y || 0) * scaleY;
                let hy1 = ((hole.y || 0) + hh) * scaleY;

                // Edge snapping / flushing for notches so they cleanly carve the outer edge with no hairline artifacts
                if (hole.edge === "top" || (isNotch && hy1 >= faceH - 25)) {
                  hy1 = faceH + 2; // exceed top slightly to ensure clean rim cut
                  hy0 = Math.max(0, faceH - hh);
                } else if (hole.edge === "bottom" || (isNotch && hy0 <= 25)) {
                  hy0 = -2;
                  hy1 = Math.min(faceH, hh);
                }
                if (hole.edge === "left" || (isNotch && hx0 <= 25)) {
                  hx0 = -2;
                  hx1 = Math.min(faceW, hw);
                } else if (hole.edge === "right" || (isNotch && hx1 >= faceW - 25)) {
                  hx1 = faceW + 2;
                  hx0 = Math.max(0, faceW - hw);
                }

                // Center position in 3D for labels and circles
                const cx = isCircle ? ((hole.x || 0) + rad) * scaleX : (hx0 + hx1) / 2;
                const cy = isCircle ? ((hole.y || 0) + rad) * scaleY : (hy0 + hy1) / 2;

                const c3d: Vec = [
                  origin[0] + cx * uVec[0] + cy * vVec[0],
                  origin[1] + cx * uVec[1] + cy * vVec[1],
                  origin[2] + cx * uVec[2] + cy * vVec[2],
                ];

                const [scx, scy] = toScreen(c3d, cam);

                if (isCircle) {
                  // Sample 24 points around the 3D planar circle
                  const ptsOuter: [number, number][] = [];
                  const ptsInner: [number, number][] = [];
                  const ptsTrimmer: [number, number][] = [];
                  const stepsCount = 24;

                  for (let s = 0; s < stepsCount; s++) {
                    const theta = (2 * Math.PI * s) / stepsCount;
                    const cosT = Math.cos(theta);
                    const sinT = Math.sin(theta);

                    // Outer face point
                    const pOut: Vec = [
                      c3d[0] + rad * (cosT * uVec[0] + sinT * vVec[0]),
                      c3d[1] + rad * (cosT * uVec[1] + sinT * vVec[1]),
                      c3d[2] + rad * (cosT * uVec[2] + sinT * vVec[2]),
                    ];
                    ptsOuter.push(toScreen(pOut, cam));

                    // Inner depth bore point
                    const pIn: Vec = [
                      pOut[0] - (thick + 1) * nVec[0],
                      pOut[1] - (thick + 1) * nVec[1],
                      pOut[2] - (thick + 1) * nVec[2],
                    ];
                    ptsInner.push(toScreen(pIn, cam));

                    // Trimmer rebar ring point
                    const pTrim: Vec = [
                      c3d[0] + (rad + 35) * (cosT * uVec[0] + sinT * vVec[0]),
                      c3d[1] + (rad + 35) * (cosT * uVec[1] + sinT * vVec[1]),
                      c3d[2] + (rad + 35) * (cosT * uVec[2] + sinT * vVec[2]),
                    ];
                    ptsTrimmer.push(toScreen(pTrim, cam));
                  }

                  const polyOuterStr = ptsOuter
                    .map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`)
                    .join(" ");
                  const polyInnerStr = ptsInner
                    .map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`)
                    .join(" ");
                  const polyTrimStr = ptsTrimmer
                    .map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`)
                    .join(" ");

                  return (
                    <g key={`hole-${b.group}-${hole.id || hIdx}`}>
                      {/* Inner Depth Bore */}
                      <polygon
                        points={polyInnerStr}
                        fill="#030712"
                        fillOpacity="0.85"
                        stroke="#78350f"
                        strokeWidth="1"
                        strokeDasharray="3 2"
                      />
                      {/* Outer Penetration Face */}
                      <polygon
                        points={polyOuterStr}
                        fill="#090d16"
                        stroke={isSelected ? "#f59e0b" : "#d97706"}
                        strokeWidth={isSelected ? 2.5 : 1.8}
                      />
                      {/* Trimmer Rebar Ring Outline */}
                      {isSelected && (
                        <polygon
                          points={polyTrimStr}
                          fill="none"
                          stroke="#eab308"
                          strokeWidth={1.2}
                          strokeDasharray="3 3"
                        />
                      )}
                      {/* Callout Label */}
                      <text
                        x={scx}
                        y={scy - 12}
                        textAnchor="middle"
                        fill={isSelected ? "#f59e0b" : "#d97706"}
                        fontSize={isSelected ? 11 : 9.5}
                        fontWeight="bold"
                        fontFamily="monospace"
                        className="drop-shadow-sm select-none"
                      >
                        #{hIdx + 1} Ø{dia}mm
                      </text>
                    </g>
                  );
                } else if (isCut) {
                  // Angled corner cut 3D vertices
                  const wHalf = hw / 2;
                  const hHalf = hh / 2;
                  const v1: Vec = [
                    c3d[0] - wHalf * uVec[0] - hHalf * vVec[0],
                    c3d[1] - wHalf * uVec[1] - hHalf * vVec[1],
                    c3d[2] - wHalf * uVec[2] - hHalf * vVec[2],
                  ];
                  const v2: Vec = [
                    c3d[0] + wHalf * uVec[0] - hHalf * vVec[0],
                    c3d[1] + wHalf * uVec[1] - hHalf * vVec[1],
                    c3d[2] + wHalf * uVec[2] - hHalf * vVec[2],
                  ];
                  const v3: Vec = [
                    c3d[0] - wHalf * uVec[0] + hHalf * vVec[0],
                    c3d[1] - wHalf * uVec[1] + hHalf * vVec[1],
                    c3d[2] - wHalf * uVec[2] + hHalf * vVec[2],
                  ];

                  const sv1 = toScreen(v1, cam);
                  const sv2 = toScreen(v2, cam);
                  const sv3 = toScreen(v3, cam);

                  return (
                    <g key={`hole-${b.group}-${hole.id || hIdx}`}>
                      <polygon
                        points={`${sv1[0]},${sv1[1]} ${sv2[0]},${sv2[1]} ${sv3[0]},${sv3[1]}`}
                        fill="#ea580c"
                        fillOpacity="0.4"
                        stroke="#ea580c"
                        strokeWidth={isSelected ? 2.5 : 1.8}
                        strokeDasharray="4 2"
                      />
                      <text
                        x={scx}
                        y={scy - 10}
                        textAnchor="middle"
                        fill="#ea580c"
                        fontSize={isSelected ? 11 : 9.5}
                        fontWeight="bold"
                        fontFamily="monospace"
                      >
                        #{hIdx + 1} 📐 Cut {hole.angle || 65}°
                      </text>
                    </g>
                  );
                } else {
                  // Rectangular opening or Edge notch (rendered with full 3D void faces: outer, inner, sill, and jambs)
                  const p1: Vec = [
                    origin[0] + hx0 * uVec[0] + hy0 * vVec[0],
                    origin[1] + hx0 * uVec[1] + hy0 * vVec[1],
                    origin[2] + hx0 * uVec[2] + hy0 * vVec[2],
                  ];
                  const p2: Vec = [
                    origin[0] + hx1 * uVec[0] + hy0 * vVec[0],
                    origin[1] + hx1 * uVec[1] + hy0 * vVec[1],
                    origin[2] + hx1 * uVec[2] + hy0 * vVec[2],
                  ];
                  const p3: Vec = [
                    origin[0] + hx1 * uVec[0] + hy1 * vVec[0],
                    origin[1] + hx1 * uVec[1] + hy1 * vVec[0],
                    origin[2] + hx1 * uVec[2] + hy1 * vVec[2],
                  ];
                  const p4: Vec = [
                    origin[0] + hx0 * uVec[0] + hy1 * vVec[0],
                    origin[1] + hx0 * uVec[1] + hy1 * vVec[0],
                    origin[2] + hx0 * uVec[2] + hy1 * vVec[2],
                  ];

                  const p1In: Vec = [
                    p1[0] - (thick + 1) * nVec[0],
                    p1[1] - (thick + 1) * nVec[1],
                    p1[2] - (thick + 1) * nVec[2],
                  ];
                  const p2In: Vec = [
                    p2[0] - (thick + 1) * nVec[0],
                    p2[1] - (thick + 1) * nVec[1],
                    p2[2] - (thick + 1) * nVec[2],
                  ];
                  const p3In: Vec = [
                    p3[0] - (thick + 1) * nVec[0],
                    p3[1] - (thick + 1) * nVec[1],
                    p3[2] - (thick + 1) * nVec[2],
                  ];
                  const p4In: Vec = [
                    p4[0] - (thick + 1) * nVec[0],
                    p4[1] - (thick + 1) * nVec[1],
                    p4[2] - (thick + 1) * nVec[2],
                  ];

                  const sp1 = toScreen(p1, cam);
                  const sp2 = toScreen(p2, cam);
                  const sp3 = toScreen(p3, cam);
                  const sp4 = toScreen(p4, cam);

                  const sp1In = toScreen(p1In, cam);
                  const sp2In = toScreen(p2In, cam);
                  const sp3In = toScreen(p3In, cam);
                  const sp4In = toScreen(p4In, cam);

                  const outerPolyStr = `${sp1[0].toFixed(1)},${sp1[1].toFixed(1)} ${sp2[0].toFixed(1)},${sp2[1].toFixed(1)} ${sp3[0].toFixed(1)},${sp3[1].toFixed(1)} ${sp4[0].toFixed(1)},${sp4[1].toFixed(1)}`;
                  const innerPolyStr = `${sp1In[0].toFixed(1)},${sp1In[1].toFixed(1)} ${sp2In[0].toFixed(1)},${sp2In[1].toFixed(1)} ${sp3In[0].toFixed(1)},${sp3In[1].toFixed(1)} ${sp4In[0].toFixed(1)},${sp4In[1].toFixed(1)}`;
                  const sillPolyStr = `${sp1[0].toFixed(1)},${sp1[1].toFixed(1)} ${sp2[0].toFixed(1)},${sp2[1].toFixed(1)} ${sp2In[0].toFixed(1)},${sp2In[1].toFixed(1)} ${sp1In[0].toFixed(1)},${sp1In[1].toFixed(1)}`;
                  const leftJambStr = `${sp4[0].toFixed(1)},${sp4[1].toFixed(1)} ${sp1[0].toFixed(1)},${sp1[1].toFixed(1)} ${sp1In[0].toFixed(1)},${sp1In[1].toFixed(1)} ${sp4In[0].toFixed(1)},${sp4In[1].toFixed(1)}`;
                  const rightJambStr = `${sp2[0].toFixed(1)},${sp2[1].toFixed(1)} ${sp3[0].toFixed(1)},${sp3[1].toFixed(1)} ${sp3In[0].toFixed(1)},${sp3In[1].toFixed(1)} ${sp2In[0].toFixed(1)},${sp2In[1].toFixed(1)}`;
                  const topLintelStr = `${sp3[0].toFixed(1)},${sp3[1].toFixed(1)} ${sp4[0].toFixed(1)},${sp4[1].toFixed(1)} ${sp4In[0].toFixed(1)},${sp4In[1].toFixed(1)} ${sp3In[0].toFixed(1)},${sp3In[1].toFixed(1)}`;

                  const isTopNotch = hole.edge === "top" || (isNotch && hy1 >= faceH);

                  return (
                    <g key={`hole-${b.group}-${hole.id || hIdx}`}>
                      {/* Depth Bore / Inner Face */}
                      <polygon
                        points={innerPolyStr}
                        fill="#030712"
                        fillOpacity="0.8"
                        stroke="#78350f"
                        strokeWidth="1"
                        strokeDasharray="3 2"
                      />
                      {/* 3D Cutout Volumetric Reveal Faces (Bottom Sill & Side Jambs) */}
                      <polygon
                        points={sillPolyStr}
                        fill="#090d16"
                        fillOpacity="0.85"
                        stroke="#78350f"
                        strokeWidth="1"
                      />
                      <polygon
                        points={leftJambStr}
                        fill="#0f172a"
                        fillOpacity="0.85"
                        stroke="#78350f"
                        strokeWidth="1"
                      />
                      <polygon
                        points={rightJambStr}
                        fill="#0f172a"
                        fillOpacity="0.85"
                        stroke="#78350f"
                        strokeWidth="1"
                      />
                      {!isTopNotch && (
                        <polygon
                          points={topLintelStr}
                          fill="#090d16"
                          fillOpacity="0.85"
                          stroke="#78350f"
                          strokeWidth="1"
                        />
                      )}
                      {/* Outer Face Outline */}
                      <polygon
                        points={outerPolyStr}
                        fill={isNotch ? "#ea580c" : "#090d16"}
                        fillOpacity={isNotch ? 0.35 : 0.9}
                        stroke={isNotch ? "#ea580c" : isSelected ? "#f59e0b" : "#d97706"}
                        strokeWidth={isSelected ? 2.5 : 1.8}
                        strokeDasharray={isNotch ? "4 2" : undefined}
                      />
                      {isSelected && !isNotch && (
                        <polygon
                          points={[p1, p2, p3, p4]
                            .map((p) => {
                              const pTr: Vec = [
                                p[0] +
                                  (p[0] > c3d[0] ? 20 : -20) * uVec[0] +
                                  (p[1] > c3d[1] ? 20 : -20) * vVec[0],
                                p[1] +
                                  (p[0] > c3d[0] ? 20 : -20) * uVec[1] +
                                  (p[1] > c3d[1] ? 20 : -20) * vVec[1],
                                p[2] + (p[2] > c3d[2] ? 20 : -20) * vVec[2],
                              ];
                              const sp = toScreen(pTr, cam);
                              return `${sp[0].toFixed(1)},${sp[1].toFixed(1)}`;
                            })
                            .join(" ")}
                          fill="none"
                          stroke="#eab308"
                          strokeWidth={1.2}
                          strokeDasharray="3 3"
                        />
                      )}
                      {/* Callout Label */}
                      <text
                        x={scx}
                        y={scy - 12}
                        textAnchor="middle"
                        fill={isNotch ? "#ea580c" : isSelected ? "#f59e0b" : "#d97706"}
                        fontSize={isSelected ? 11 : 9.5}
                        fontWeight="bold"
                        fontFamily="monospace"
                        className="drop-shadow-sm select-none"
                      >
                        #{hIdx + 1} {isNotch ? `✂ ${hw}×${hh}` : `${hw}×${hh}`}
                      </text>
                    </g>
                  );
                }
              });
            })}
          </g>
          {layers.rebar && (!isInteracting || filteredRods.length <= 150) && (
            <Rods
              rods={filteredRods}
              cam={cam}
              hovered={hoveredRod}
              onHover={setHoveredRod}
              isolatedShape={isolatedShape}
            />
          )}
          {/* Marquee Selection Screen Box with Blue Line */}
          {marquee &&
            (() => {
              const minX = Math.min(marquee.x1, marquee.x2);
              const maxX = Math.max(marquee.x1, marquee.x2);
              const minY = Math.min(marquee.y1, marquee.y2);
              const maxY = Math.max(marquee.y1, marquee.y2);
              const w = Math.max(1, maxX - minX);
              const h = Math.max(1, maxY - minY);
              return (
                <g pointerEvents="none">
                  <rect
                    x={minX}
                    y={minY}
                    width={w}
                    height={h}
                    fill="#0284c7"
                    fillOpacity={0.16}
                    stroke="#0284c7"
                    strokeWidth={2}
                    strokeDasharray="4 2"
                    vectorEffect="non-scaling-stroke"
                  />
                  <rect
                    x={minX}
                    y={minY}
                    width={w}
                    height={h}
                    fill="none"
                    stroke="#38bdf8"
                    strokeWidth={1}
                    vectorEffect="non-scaling-stroke"
                    opacity={0.8}
                  />
                </g>
              );
            })()}
          {picks.map((p, k) => {
            const [x, y] = toScreen(p, cam);
            return <circle key={k} cx={x} cy={y} r={vw * 0.006} fill="var(--danger)" />;
          })}
          {picks.length === 2 &&
            (() => {
              const [a, b] = picks as [Vec, Vec],
                [x1, y1] = toScreen(a, cam),
                [x2, y2] = toScreen(b, cam),
                dist = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
              return (
                <g>
                  <line
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke="var(--danger)"
                    strokeWidth={2}
                    vectorEffect="non-scaling-stroke"
                  />
                  <text
                    x={(x1 + x2) / 2}
                    y={(y1 + y2) / 2}
                    fontSize={vw * 0.022}
                    fill="var(--danger)"
                    fontFamily="monospace"
                    paintOrder="stroke"
                    stroke="var(--card)"
                    strokeWidth={vw * 0.004}
                  >
                    {Math.round(dist)} mm
                  </text>
                </g>
              );
            })()}
          {axes &&
            (
              [
                [[1, 0, 0], "var(--danger)", "X"],
                [[0, 1, 0], "var(--success)", "Y"],
                [[0, 0, 1], "var(--primary)", "Z"],
              ] as const
            ).map(([v, color, name]) => {
              const [x, y] = axis(v as unknown as Vec);
              return (
                <g key={name}>
                  <line
                    x1={0}
                    y1={0}
                    x2={x}
                    y2={y}
                    stroke={color}
                    strokeWidth={2}
                    vectorEffect="non-scaling-stroke"
                  />
                  <text x={x} y={y} fill={color} fontSize={axisLen * 0.18} fontFamily="monospace">
                    {name}
                  </text>
                </g>
              );
            })}
        </svg>

        {/* Dimension & Edit HUD moved to top-left control area above */}

        {/* Dynamic Piece Dimension Quick Editor & Dedicated Right-Side Screen */}
        {editorOpen &&
          activePieceInfo &&
          !isTank &&
          (() => {
            const isCol =
              activePieceInfo.name.toLowerCase().includes("col") ||
              activePieceInfo.group.toLowerCase().includes("post") ||
              activePieceInfo.group.toLowerCase().includes("col");
            const isFooting =
              activePieceInfo.name.toLowerCase().includes("footing") ||
              activePieceInfo.group.toLowerCase().includes("footing") ||
              activePieceInfo.group.startsWith("PF");
            const isCornerCol = isCol && activePieceInfo.columnType === "corner-col";
            const isEndCol = isCol && activePieceInfo.columnType === "end-col";
            const isAngleCol = isCol && activePieceInfo.columnType === "angle-col";
            const isGateCol = isCol && activePieceInfo.columnType === "gate-col";

            return (
              <div className="absolute right-0 top-0 bottom-0 z-30 flex w-full sm:w-[720px] md:w-[820px] lg:w-[920px] xl:w-[980px] max-w-[96vw] flex-col border-l border-border bg-background/98 backdrop-blur-md shadow-2xl overflow-hidden animate-in slide-in-from-right duration-200">
                <div className="flex items-center justify-between border-b border-border px-3.5 py-2.5 shrink-0 bg-muted/20">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={cn(
                        "grid size-8 place-items-center rounded-lg shrink-0",
                        isCol
                          ? "bg-blue-500/15 text-blue-600 dark:text-blue-400"
                          : isFooting
                            ? "bg-slate-500/15 text-slate-600 dark:text-slate-400"
                            : activePieceInfo.group?.toLowerCase().includes("cover")
                              ? "bg-amber-500/15 text-amber-600 dark:text-amber-400"
                              : "bg-primary/15 text-primary",
                      )}
                    >
                      <BoxIcon className="size-4.5" />
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <h4 className="text-xs font-bold text-foreground truncate">
                          {activePieceInfo.mark}
                        </h4>
                        <span
                          className={cn(
                            "rounded px-1.5 py-0.2 font-mono text-[8px] font-bold uppercase",
                            isCol
                              ? "bg-blue-500/20 text-blue-700 dark:text-blue-300"
                              : isFooting
                                ? "bg-slate-500/20 text-slate-700 dark:text-slate-300"
                                : activePieceInfo.group?.toLowerCase().includes("cover")
                                  ? "bg-amber-500/20 text-amber-600 dark:text-amber-400"
                                  : "bg-primary/15 text-primary",
                          )}
                        >
                          {isCornerCol
                            ? "Corner Column"
                            : isCol
                              ? "Column Post"
                              : isFooting
                                ? "Pocket Footing"
                                : activePieceInfo.group?.toLowerCase().includes("cover")
                                  ? "Cover Slab"
                                  : activePieceInfo.group || "Drain"}
                        </span>
                      </div>
                      <p className="font-mono text-[9px] text-muted-foreground truncate">
                        {activePieceInfo.name}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <Button
                      size="icon"
                      variant="outline"
                      className="size-6 text-primary hover:text-primary hover:bg-primary/10 cursor-pointer"
                      onClick={() => centerOnBox(selectedBox || activeBoxForHud)}
                      title="Focus & Zoom in on this piece in the 3D model"
                    >
                      <Focus className="size-3.5" />
                    </Button>
                    {inputs && onChange && (
                      <Button
                        size="icon"
                        variant="ghost"
                        className="size-6 text-red-500 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-950/40 cursor-pointer"
                        onClick={() => handleDeleteActivePiece()}
                        title="Delete this piece"
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    )}
                    <Button
                      size="icon"
                      variant="ghost"
                      className="size-6 text-muted-foreground hover:text-foreground cursor-pointer"
                      onClick={handleDoneEditing}
                      title="Close Inspector & Return to 3D View"
                    >
                      <X className="size-3.5" />
                    </Button>
                  </div>
                </div>

                {/* Dual-Pane Body: Persistent Visual Diagram Screen (Left) + Dedicated Dimension Editor (Right) */}
                <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden divide-y md:divide-y-0 md:divide-x divide-border">
                  {/* PANE 1: SEPARATE VISUAL DIAGRAM SCREEN (Fixed, Persistent, Never Scrolls Away!) */}
                  <div className="w-full md:w-[46%] lg:w-[48%] shrink-0 flex flex-col bg-muted/10 p-3 space-y-2 overflow-hidden">
                    <div className="flex items-center justify-between shrink-0">
                      <div className="flex items-center gap-1.5 text-[10px] font-bold text-foreground">
                        <Eye className="size-3.5 text-primary" />
                        <span>Visual Diagram</span>
                        <span className="text-[8.5px] text-emerald-600 dark:text-emerald-400 font-semibold">
                          ● Live
                        </span>
                      </div>

                      {/* Preview View Mode Tabs */}
                      <div className="flex items-center gap-0.5 rounded-md bg-background/90 p-0.5 border border-border/60 text-[9px] font-mono">
                        <button
                          type="button"
                          onClick={() => setPreviewMode("iso")}
                          className={cn(
                            "rounded px-1.5 py-0.5 transition-colors cursor-pointer",
                            previewMode === "iso"
                              ? "bg-primary text-primary-foreground font-bold shadow-xs"
                              : "text-muted-foreground hover:text-foreground",
                          )}
                        >
                          3D Iso
                        </button>
                        <button
                          type="button"
                          onClick={() => setPreviewMode("section")}
                          className={cn(
                            "rounded px-1.5 py-0.5 transition-colors cursor-pointer",
                            previewMode === "section"
                              ? "bg-primary text-primary-foreground font-bold shadow-xs"
                              : "text-muted-foreground hover:text-foreground",
                          )}
                        >
                          Section
                        </button>
                        <button
                          type="button"
                          onClick={() => setPreviewMode("plan")}
                          className={cn(
                            "rounded px-1.5 py-0.5 transition-colors cursor-pointer",
                            previewMode === "plan"
                              ? "bg-primary text-primary-foreground font-bold shadow-xs"
                              : "text-muted-foreground hover:text-foreground",
                          )}
                        >
                          Plan
                        </button>
                        <button
                          type="button"
                          onClick={() => setSketchModalOpen(true)}
                          className="rounded px-1.5 py-0.5 transition-colors cursor-pointer text-amber-600 dark:text-amber-400 font-bold hover:bg-amber-500/10 flex items-center gap-0.5"
                          title="Open Free Sketch to draw holes, pipe penetrations & live update BBS"
                        >
                          <Sparkles className="size-2.5" />
                          <span>Free Sketch</span>
                        </button>
                      </div>
                    </div>

                    {/* SVG Canvas for Isolated Element */}
                    <div className="relative flex-1 min-h-[220px] md:min-h-0 w-full rounded-xl bg-card border border-border/70 shadow-inner overflow-hidden flex items-center justify-center select-none">
                      {previewMode === "plan" && isCol ? (
                        /* High-Precision 2D Column Cross-Section Technical Plan */
                        (() => {
                          const W = Math.max(150, Math.round(activePieceInfo.length)); // width B along wall run (e.g. 250)
                          const D = Math.max(150, Math.round(activePieceInfo.width)); // depth D across wall (e.g. 350)
                          const gw = Math.max(
                            30,
                            Math.min(D - 40, activePieceInfo.grooveWidth || 130),
                          );
                          const gd = Math.max(
                            20,
                            Math.min(W / 2 - 10, activePieceInfo.grooveDepth || 40),
                          );
                          const flangeT = (D - gw) / 2;
                          const webW = W - 2 * gd;

                          const pad = Math.max(W, D) * 0.35;
                          const vbW = W + 2 * pad;
                          const vbH = D + 2 * pad;
                          const vbX = -pad;
                          const vbY = -pad;

                          return (
                            <svg
                              className="w-full h-full p-2"
                              viewBox={`${vbX} ${vbY} ${vbW} ${vbH}`}
                            >
                              {/* Grid / Center axes */}
                              <line
                                x1={-pad * 0.5}
                                y1={D / 2}
                                x2={W + pad * 0.5}
                                y2={D / 2}
                                stroke="#3b82f6"
                                strokeWidth={0.7}
                                strokeDasharray="6 3 2 3"
                                opacity={0.6}
                              />
                              <line
                                x1={W / 2}
                                y1={-pad * 0.5}
                                x2={W / 2}
                                y2={D + pad * 0.5}
                                stroke="#3b82f6"
                                strokeWidth={0.7}
                                strokeDasharray="6 3 2 3"
                                opacity={0.6}
                              />

                              {isCornerCol ? (
                                /* L-Shape Corner Column Cross Section with 2 orthogonal slots */
                                <g>
                                  <path
                                    d={`M 0 0 L ${W} 0 L ${W} ${D - gd} L ${W - flangeT} ${D - gd} L ${W - flangeT} ${flangeT} L ${flangeT} ${flangeT} L ${flangeT} ${D} L 0 ${D} Z`}
                                    fill="color-mix(in oklch, #2563eb 25%, var(--card))"
                                    stroke="#1d4ed8"
                                    strokeWidth={1.8}
                                  />
                                  {/* 90° Turn Arrow Indicator */}
                                  <path
                                    d={`M ${W / 2} -10 L ${W / 2} -4 M ${W / 2 - 3} -7 L ${W / 2} -4 L ${W / 2 + 3} -7`}
                                    stroke="#ea580c"
                                    strokeWidth={1.5}
                                  />
                                  <text
                                    x={W / 2}
                                    y={-14}
                                    textAnchor="middle"
                                    fill="#ea580c"
                                    fontSize={Math.max(8, W * 0.05)}
                                    fontWeight="bold"
                                  >
                                    Incoming Wall
                                  </text>

                                  <path
                                    d={`M ${W + 10} ${D / 2} L ${W + 4} ${D / 2} M ${W + 7} ${D / 2 - 3} L ${W + 4} ${D / 2} L ${W + 7} ${D / 2 + 3}`}
                                    stroke="#ea580c"
                                    strokeWidth={1.5}
                                  />
                                  <text
                                    x={W + 14}
                                    y={D / 2 + 3}
                                    textAnchor="start"
                                    fill="#ea580c"
                                    fontSize={Math.max(8, W * 0.05)}
                                    fontWeight="bold"
                                  >
                                    90° Wall Turn
                                  </text>

                                  {/* 90° Corner Arc badge */}
                                  <path
                                    d={`M ${flangeT + 12} ${flangeT} A 12 12 0 0 0 ${flangeT} ${flangeT + 12}`}
                                    fill="none"
                                    stroke="#ea580c"
                                    strokeWidth={1.5}
                                  />
                                  <text
                                    x={flangeT + 18}
                                    y={flangeT + 18}
                                    fill="#ea580c"
                                    fontSize={Math.max(9, W * 0.06)}
                                    fontWeight="bold"
                                  >
                                    90°
                                  </text>
                                </g>
                              ) : isEndCol ? (
                                /* End Column (1 slot, 1 flat end) */
                                <g>
                                  <path
                                    d={`M 0 0 L ${W} 0 L ${W} ${D} L 0 ${D} L 0 ${D - flangeT} L ${gd} ${D - flangeT} L ${gd} ${flangeT} L 0 ${flangeT} Z`}
                                    fill="color-mix(in oklch, #2563eb 25%, var(--card))"
                                    stroke="#1d4ed8"
                                    strokeWidth={1.8}
                                  />
                                  <text
                                    x={W + 8}
                                    y={D / 2}
                                    textAnchor="start"
                                    fill="var(--muted-foreground)"
                                    fontSize={Math.max(8, W * 0.045)}
                                  >
                                    Flat Terminal Face
                                  </text>
                                </g>
                              ) : (
                                /* Standard H-Column Section (2 opposing slots) */
                                <g>
                                  <path
                                    d={`M 0 0 L ${W} 0 L ${W} ${flangeT} L ${W - gd} ${flangeT} L ${W - gd} ${flangeT + gw} L ${W} ${flangeT + gw} L ${W} ${D} L 0 ${D} L 0 ${flangeT + gw} L ${gd} ${flangeT + gw} L ${gd} ${flangeT} L 0 ${flangeT} Z`}
                                    fill="color-mix(in oklch, #2563eb 25%, var(--card))"
                                    stroke="#1d4ed8"
                                    strokeWidth={1.8}
                                  />
                                  {/* Wall Panels Insertion Arrows */}
                                  <path
                                    d={`M -14 ${D / 2} L -5 ${D / 2} M -9 ${D / 2 - 3} L -5 ${D / 2} L -9 ${D / 2 + 3}`}
                                    stroke="#2563eb"
                                    strokeWidth={1.4}
                                  />
                                  <path
                                    d={`M ${W + 14} ${D / 2} L ${W + 5} ${D / 2} M ${W + 9} ${D / 2 - 3} L ${W + 5} ${D / 2} L ${W + 9} ${D / 2 + 3}`}
                                    stroke="#2563eb"
                                    strokeWidth={1.4}
                                  />
                                  <text
                                    x={W / 2}
                                    y={D / 2 + 3}
                                    textAnchor="middle"
                                    fill="var(--foreground)"
                                    fontSize={Math.max(9, W * 0.055)}
                                    fontWeight="bold"
                                  >
                                    Web: {webW}mm
                                  </text>
                                </g>
                              )}

                              {/* Prestressing Rebar Strands / Main Bars */}
                              {[
                                [18, 18],
                                [W - 18, 18],
                                [18, D - 18],
                                [W - 18, D - 18],
                                [W / 2, 18],
                                [W / 2, D - 18],
                                [18, D / 2],
                                [W - 18, D / 2],
                              ].map(([rx, ry], sIdx) => (
                                <circle
                                  key={sIdx}
                                  cx={rx}
                                  cy={ry}
                                  r={Math.max(2.5, W * 0.016)}
                                  fill="#ef4444"
                                  stroke="#b91c1c"
                                  strokeWidth={0.8}
                                />
                              ))}

                              {/* Dimension Callouts */}
                              {/* Width B */}
                              <line
                                x1={0}
                                y1={D + 12}
                                x2={W}
                                y2={D + 12}
                                stroke="var(--foreground)"
                                strokeWidth={1}
                              />
                              <line
                                x1={0}
                                y1={D + 7}
                                x2={0}
                                y2={D + 17}
                                stroke="var(--foreground)"
                                strokeWidth={1}
                              />
                              <line
                                x1={W}
                                y1={D + 7}
                                x2={W}
                                y2={D + 17}
                                stroke="var(--foreground)"
                                strokeWidth={1}
                              />
                              <text
                                x={W / 2}
                                y={D + 24}
                                textAnchor="middle"
                                fill="var(--foreground)"
                                fontSize={Math.max(9, W * 0.05)}
                                fontWeight="bold"
                              >
                                B: {W} mm
                              </text>

                              {/* Depth D */}
                              <line
                                x1={-12}
                                y1={0}
                                x2={-12}
                                y2={D}
                                stroke="var(--foreground)"
                                strokeWidth={1}
                              />
                              <line
                                x1={-17}
                                y1={0}
                                x2={-7}
                                y2={0}
                                stroke="var(--foreground)"
                                strokeWidth={1}
                              />
                              <line
                                x1={-17}
                                y1={D}
                                x2={-7}
                                y2={D}
                                stroke="var(--foreground)"
                                strokeWidth={1}
                              />
                              <text
                                x={-20}
                                y={D / 2}
                                textAnchor="middle"
                                fill="var(--foreground)"
                                fontSize={Math.max(9, W * 0.05)}
                                fontWeight="bold"
                                transform={`rotate(-90 -20 ${D / 2})`}
                              >
                                D: {D} mm
                              </text>

                              {/* Groove Width & Depth */}
                              <text
                                x={W / 2}
                                y={D - 6}
                                textAnchor="middle"
                                fill="var(--primary)"
                                fontSize={Math.max(7.5, W * 0.04)}
                              >
                                Slot: {gw}w × {gd}d mm
                              </text>
                            </svg>
                          );
                        })()
                      ) : previewMode === "plan" &&
                        (productKey === "tank" ||
                          activePieceInfo.group?.toLowerCase().includes("tank") ||
                          activePieceInfo.group === "Cover Slab" ||
                          activePieceInfo.group === "SS-02" ||
                          activePieceInfo.group === "Base slab") ? (
                        /* High-Precision 2D Water Tank Plan View */
                        (() => {
                          const L = Math.max(
                            800,
                            Math.round(
                              Number(inputs?.["length"]) || activePieceInfo.length || 2000,
                            ),
                          );
                          const W = Math.max(
                            800,
                            Math.round(Number(inputs?.["width"]) || activePieceInfo.width || 1500),
                          );
                          const t = Math.max(
                            50,
                            Math.round(
                              Number(inputs?.["wallT"]) || activePieceInfo.thickness || 85,
                            ),
                          );
                          const proj = Math.max(
                            0,
                            Math.round(
                              Number(inputs?.["baseProj"]) ?? activePieceInfo.baseProj ?? 150,
                            ),
                          );
                          const mhSize = Math.min(600, Math.min(L, W) - 100);

                          const outerL = L + 2 * t;
                          const outerW = W + 2 * t;
                          const baseL = outerL + 2 * proj;
                          const baseW = outerW + 2 * proj;

                          const pad = Math.max(baseL, baseW) * 0.25;
                          const vbX = -proj - pad;
                          const vbY = -proj - pad;
                          const vbW = baseL + 2 * pad;
                          const vbH = baseW + 2 * pad;

                          const mhX = (outerL - mhSize) / 2;
                          const mhY = (outerW - mhSize) / 2;

                          return (
                            <svg
                              className="w-full h-full p-2"
                              viewBox={`${vbX} ${vbY} ${vbW} ${vbH}`}
                            >
                              {/* Base Projection Outline */}
                              {proj > 0 && (
                                <rect
                                  x={-proj}
                                  y={-proj}
                                  width={baseL}
                                  height={baseW}
                                  fill="none"
                                  stroke="#3b82f6"
                                  strokeWidth={1.5}
                                  strokeDasharray="6 3"
                                />
                              )}
                              {/* Outer Walls */}
                              <rect
                                x={0}
                                y={0}
                                width={outerL}
                                height={outerW}
                                fill="color-mix(in oklch, #2563eb 20%, var(--card))"
                                stroke="#1d4ed8"
                                strokeWidth={2}
                              />
                              {/* Inner Chamber Void */}
                              <rect
                                x={t}
                                y={t}
                                width={L}
                                height={W}
                                fill="var(--background)"
                                stroke="#1d4ed8"
                                strokeWidth={1.5}
                              />
                              {/* 600x600 Manhole Opening */}
                              <rect
                                x={mhX}
                                y={mhY}
                                width={mhSize}
                                height={mhSize}
                                fill="color-mix(in oklch, #d97706 20%, var(--card))"
                                stroke="#ea580c"
                                strokeWidth={2}
                              />
                              <line
                                x1={mhX}
                                y1={mhY}
                                x2={mhX + mhSize}
                                y2={mhY + mhSize}
                                stroke="#ea580c"
                                strokeWidth={1}
                                strokeDasharray="3 2"
                              />
                              <line
                                x1={mhX + mhSize}
                                y1={mhY}
                                x2={mhX}
                                y2={mhY + mhSize}
                                stroke="#ea580c"
                                strokeWidth={1}
                                strokeDasharray="3 2"
                              />
                              <text
                                x={outerL / 2}
                                y={outerW / 2 + 4}
                                textAnchor="middle"
                                fill="#ea580c"
                                fontSize={Math.max(9, outerL * 0.03)}
                                fontWeight="bold"
                              >
                                {mhSize}×{mhSize} Manhole
                              </text>

                              {/* Dimensions */}
                              <line
                                x1={0}
                                y1={outerW + 16}
                                x2={outerL}
                                y2={outerW + 16}
                                stroke="var(--foreground)"
                                strokeWidth={1.2}
                              />
                              <line
                                x1={0}
                                y1={outerW + 10}
                                x2={0}
                                y2={outerW + 22}
                                stroke="var(--foreground)"
                                strokeWidth={1}
                              />
                              <line
                                x1={outerL}
                                y1={outerW + 10}
                                x2={outerL}
                                y2={outerW + 22}
                                stroke="var(--foreground)"
                                strokeWidth={1}
                              />
                              <text
                                x={outerL / 2}
                                y={outerW + 28}
                                textAnchor="middle"
                                fill="var(--foreground)"
                                fontSize={Math.max(9, outerL * 0.032)}
                                fontWeight="bold"
                              >
                                Outer L: {outerL} mm (Inner: {L} mm)
                              </text>

                              <line
                                x1={-proj - 16}
                                y1={0}
                                x2={-proj - 16}
                                y2={outerW}
                                stroke="var(--foreground)"
                                strokeWidth={1.2}
                              />
                              <line
                                x1={-proj - 22}
                                y1={0}
                                x2={-proj - 10}
                                y2={0}
                                stroke="var(--foreground)"
                                strokeWidth={1}
                              />
                              <line
                                x1={-proj - 22}
                                y1={outerW}
                                x2={-proj - 10}
                                y2={outerW}
                                stroke="var(--foreground)"
                                strokeWidth={1}
                              />
                              <text
                                x={-proj - 26}
                                y={outerW / 2}
                                textAnchor="middle"
                                fill="var(--foreground)"
                                fontSize={Math.max(9, outerL * 0.032)}
                                fontWeight="bold"
                                transform={`rotate(-90 ${-proj - 26} ${outerW / 2})`}
                              >
                                Outer W: {outerW} mm (Inner: {W} mm)
                              </text>
                            </svg>
                          );
                        })()
                      ) : previewMode === "section" && isCol ? (
                        /* High-Precision Column Elevation with Socket Embedment & Ground Line */
                        (() => {
                          const totalH = Math.max(1000, Math.round(activePieceInfo.height));
                          const embedD =
                            activePieceInfo.embedmentDepth || activePieceInfo.socketDepth || 500;
                          const aboveGroundH = Math.max(500, totalH - embedD);
                          const colW = Math.max(150, Math.round(activePieceInfo.length));

                          const padY = totalH * 0.15;
                          const padX = colW * 1.5;
                          const vbW = colW + 2 * padX;
                          const vbH = totalH + 2 * padY;
                          const vbX = -padX;
                          const vbY = -padY;

                          return (
                            <svg
                              className="w-full h-full p-2"
                              viewBox={`${vbX} ${vbY} ${vbW} ${vbH}`}
                            >
                              {/* Ground Level Line (GL) */}
                              <line
                                x1={-padX}
                                y1={aboveGroundH}
                                x2={colW + padX}
                                y2={aboveGroundH}
                                stroke="#16a34a"
                                strokeWidth={2}
                                strokeDasharray="6 3"
                              />
                              <text
                                x={-padX + 8}
                                y={aboveGroundH - 6}
                                fill="#16a34a"
                                fontSize={Math.max(9, totalH * 0.035)}
                                fontWeight="bold"
                              >
                                GL ±0.00 (Ground)
                              </text>

                              {/* Footing Socket Pocket Contour */}
                              <rect
                                x={-colW * 0.4}
                                y={aboveGroundH}
                                width={colW * 1.8}
                                height={embedD + 80}
                                fill="color-mix(in oklch, #64748b 20%, var(--card))"
                                stroke="#64748b"
                                strokeWidth={1.2}
                                strokeDasharray="4 2"
                              />
                              <text
                                x={colW * 1.5}
                                y={aboveGroundH + embedD / 2}
                                fill="#64748b"
                                fontSize={Math.max(8, totalH * 0.03)}
                              >
                                Pocket Footing
                              </text>

                              {/* Column Body in Elevation */}
                              <rect
                                x={0}
                                y={0}
                                width={colW}
                                height={totalH}
                                fill="color-mix(in oklch, #2563eb 25%, var(--card))"
                                stroke="#1d4ed8"
                                strokeWidth={1.8}
                              />

                              {/* Lateral Links in Elevation */}
                              {[0.2, 0.4, 0.6, 0.8].map((ratio) => (
                                <line
                                  key={ratio}
                                  x1={4}
                                  y1={totalH * ratio}
                                  x2={colW - 4}
                                  y2={totalH * ratio}
                                  stroke="#ef4444"
                                  strokeWidth={1}
                                  strokeDasharray="3 2"
                                />
                              ))}

                              {/* Dimension Callouts */}
                              {/* Total Height H */}
                              <line
                                x1={colW + 18}
                                y1={0}
                                x2={colW + 18}
                                y2={totalH}
                                stroke="var(--foreground)"
                                strokeWidth={1}
                              />
                              <text
                                x={colW + 28}
                                y={totalH / 2}
                                textAnchor="middle"
                                fill="var(--foreground)"
                                fontSize={Math.max(9, totalH * 0.035)}
                                fontWeight="bold"
                                transform={`rotate(90 ${colW + 28} ${totalH / 2})`}
                              >
                                Total H: {totalH} mm
                              </text>

                              {/* Socket Embedment Depth */}
                              <line
                                x1={-14}
                                y1={aboveGroundH}
                                x2={-14}
                                y2={totalH}
                                stroke="#2563eb"
                                strokeWidth={1.2}
                              />
                              <text
                                x={-22}
                                y={aboveGroundH + embedD / 2}
                                textAnchor="middle"
                                fill="#2563eb"
                                fontSize={Math.max(8, totalH * 0.03)}
                                fontWeight="bold"
                                transform={`rotate(-90 -22 ${aboveGroundH + embedD / 2})`}
                              >
                                De: {embedD}mm
                              </text>
                            </svg>
                          );
                        })()
                      ) : previewMode === "section" && productKey === "drain" ? (
                        /* High-Precision 2D Engineering Cross Section Diagram */
                        (() => {
                          const W = Math.max(100, Math.round(activePieceInfo.width));
                          const D = Math.max(100, Math.round(activePieceInfo.height));
                          const t = Math.max(20, Math.round(activePieceInfo.thickness));
                          const tb = Math.max(20, Math.round(activePieceInfo.baseThickness ?? 100));
                          const tc = Math.max(
                            20,
                            Math.round(activePieceInfo.coverThickness ?? 100),
                          );
                          const hasCov = activePieceInfo.hasCover !== false;
                          const outerW = W + 2 * t;
                          const outerH = tb + D + (hasCov ? tc : 0);
                          const padX = outerW * 0.28;
                          const padY = outerH * 0.28;
                          const vbW = outerW + 2 * padX;
                          const vbH = outerH + 2 * padY;
                          const vbX = -padX;
                          const vbY = -padY;

                          return (
                            <svg
                              className="w-full h-full p-2"
                              viewBox={`${vbX} ${vbY} ${vbW} ${vbH}`}
                            >
                              {/* Channel Outer Profile & Invert Void */}
                              <path
                                d={`M 0 0 L ${outerW} 0 L ${outerW} ${tb + D} L ${t + W} ${tb + D} L ${t + W} ${tb} L ${t} ${tb} L ${t} ${tb + D} L 0 ${tb + D} Z`}
                                fill="color-mix(in oklch, #2563eb 25%, var(--card))"
                                stroke="#1d4ed8"
                                strokeWidth={Math.max(1.5, outerW * 0.004)}
                              />
                              {/* Water Level */}
                              <rect
                                x={t + 4}
                                y={tb}
                                width={W - 8}
                                height={Math.max(10, D * 0.35)}
                                fill="color-mix(in oklch, #0284c7 35%, var(--card))"
                                stroke="#0284c7"
                                strokeWidth={1}
                                strokeDasharray="4 2"
                                opacity={0.7}
                              />
                              {/* Cover Slab */}
                              {hasCov && (
                                <rect
                                  x={t / 2}
                                  y={tb + D}
                                  width={W + t}
                                  height={tc}
                                  fill="color-mix(in oklch, #d97706 35%, var(--card))"
                                  stroke="#b45309"
                                  strokeWidth={Math.max(1.5, outerW * 0.004)}
                                />
                              )}

                              {/* Dimensions Annotations */}
                              <text
                                x={outerW / 2}
                                y={tb + D / 2}
                                textAnchor="middle"
                                fill="var(--foreground)"
                                fontSize={Math.max(11, outerW * 0.05)}
                                fontWeight="bold"
                              >
                                W: {W} × D: {D} mm
                              </text>
                              {hasCov && (
                                <text
                                  x={outerW / 2}
                                  y={tb + D + tc / 2 + 4}
                                  textAnchor="middle"
                                  fill="#b45309"
                                  fontSize={Math.max(9, outerW * 0.04)}
                                  fontWeight="bold"
                                >
                                  Slab tc: {tc}mm
                                </text>
                              )}
                              <text
                                x={outerW / 2}
                                y={-6}
                                textAnchor="middle"
                                fill="var(--muted-foreground)"
                                fontSize={Math.max(9, outerW * 0.038)}
                              >
                                Outer: {outerW} mm · Wall: {t} mm
                              </text>
                            </svg>
                          );
                        })()
                      ) : previewMode === "section" &&
                        (productKey === "tank" ||
                          activePieceInfo.group?.toLowerCase().includes("tank") ||
                          activePieceInfo.group === "Cover Slab" ||
                          activePieceInfo.group === "SS-02" ||
                          activePieceInfo.group === "Base slab") ? (
                        /* High-Precision 2D Water Tank Cross Section Diagram */
                        (() => {
                          const W = Math.max(
                            800,
                            Math.round(Number(inputs?.["width"]) || activePieceInfo.width || 1500),
                          );
                          const H = Math.max(
                            800,
                            Math.round(
                              Number(inputs?.["height"]) || activePieceInfo.height || 2000,
                            ),
                          );
                          const t = Math.max(
                            50,
                            Math.round(
                              Number(inputs?.["wallT"]) || activePieceInfo.thickness || 85,
                            ),
                          );
                          const tb = Math.max(
                            50,
                            Math.round(
                              Number(inputs?.["baseT"]) || activePieceInfo.baseThickness || 130,
                            ),
                          );
                          const tc = Math.max(
                            50,
                            Math.round(
                              Number(inputs?.["roofT"]) || activePieceInfo.coverThickness || 150,
                            ),
                          );
                          const proj = Math.max(
                            0,
                            Math.round(
                              Number(inputs?.["baseProj"]) ?? activePieceInfo.baseProj ?? 150,
                            ),
                          );
                          const mhW = Math.min(600, W - 100);

                          const outerW = W + 2 * t;
                          const baseW = outerW + 2 * proj;
                          const totalH = tb + H + tc;

                          const padX = Math.max(baseW * 0.22, 160);
                          const padY = Math.max(totalH * 0.2, 140);
                          const vbX = -proj - padX;
                          const vbY = -padY;
                          const vbW = baseW + 2 * padX;
                          const vbH = totalH + 2 * padY;

                          const mhLeft = (outerW - mhW) / 2;
                          const mhRight = (outerW + mhW) / 2;

                          return (
                            <svg
                              className="w-full h-full p-2"
                              viewBox={`${vbX} ${vbY} ${vbW} ${vbH}`}
                            >
                              {/* Base Slab with Projection */}
                              <rect
                                x={-proj}
                                y={tc + H}
                                width={baseW}
                                height={tb}
                                fill="color-mix(in oklch, #2563eb 25%, var(--card))"
                                stroke="#1d4ed8"
                                strokeWidth={Math.max(1.5, baseW * 0.0035)}
                              />
                              {/* Tank Left Wall */}
                              <rect
                                x={0}
                                y={tc}
                                width={t}
                                height={H}
                                fill="color-mix(in oklch, #2563eb 30%, var(--card))"
                                stroke="#1d4ed8"
                                strokeWidth={Math.max(1.5, baseW * 0.0035)}
                              />
                              {/* Tank Right Wall */}
                              <rect
                                x={t + W}
                                y={tc}
                                width={t}
                                height={H}
                                fill="color-mix(in oklch, #2563eb 30%, var(--card))"
                                stroke="#1d4ed8"
                                strokeWidth={Math.max(1.5, baseW * 0.0035)}
                              />
                              {/* Water Level inside chamber */}
                              <rect
                                x={t + 4}
                                y={tc + H * 0.25}
                                width={W - 8}
                                height={H * 0.75}
                                fill="color-mix(in oklch, #0284c7 25%, var(--card))"
                                stroke="#0284c7"
                                strokeWidth={1}
                                strokeDasharray="5 3"
                                opacity={0.6}
                              />
                              <text
                                x={outerW / 2}
                                y={tc + H * 0.55}
                                textAnchor="middle"
                                fill="#0284c7"
                                fontSize={Math.max(10, baseW * 0.032)}
                                fontWeight="bold"
                              >
                                Water Chamber: {W} mm Clear Width
                              </text>

                              {/* Cover Slab Left Segment */}
                              <rect
                                x={0}
                                y={0}
                                width={mhLeft}
                                height={tc}
                                fill="color-mix(in oklch, #d97706 35%, var(--card))"
                                stroke="#b45309"
                                strokeWidth={Math.max(1.5, baseW * 0.0035)}
                              />
                              {/* Cover Slab Right Segment */}
                              <rect
                                x={mhRight}
                                y={0}
                                width={outerW - mhRight}
                                height={tc}
                                fill="color-mix(in oklch, #d97706 35%, var(--card))"
                                stroke="#b45309"
                                strokeWidth={Math.max(1.5, baseW * 0.0035)}
                              />
                              {/* Manhole Opening Aperture Void */}
                              <rect
                                x={mhLeft}
                                y={0}
                                width={mhW}
                                height={tc}
                                fill="none"
                                stroke="#ea580c"
                                strokeWidth={1.5}
                                strokeDasharray="4 2"
                              />
                              <text
                                x={outerW / 2}
                                y={-8}
                                textAnchor="middle"
                                fill="#b45309"
                                fontSize={Math.max(9, baseW * 0.028)}
                                fontWeight="bold"
                              >
                                600×600 Manhole Opening (Cover Slab tc={tc}mm)
                              </text>

                              {/* Base Slab Projection Annotations */}
                              {proj > 0 && (
                                <>
                                  <line
                                    x1={-proj}
                                    y1={tc + H + tb + 14}
                                    x2={0}
                                    y2={tc + H + tb + 14}
                                    stroke="#1d4ed8"
                                    strokeWidth={1.2}
                                  />
                                  <line
                                    x1={-proj}
                                    y1={tc + H + tb + 8}
                                    x2={-proj}
                                    y2={tc + H + tb + 20}
                                    stroke="#1d4ed8"
                                    strokeWidth={1}
                                  />
                                  <line
                                    x1={0}
                                    y1={tc + H + tb + 8}
                                    x2={0}
                                    y2={tc + H + tb + 20}
                                    stroke="#1d4ed8"
                                    strokeWidth={1}
                                  />
                                  <text
                                    x={-proj / 2}
                                    y={tc + H + tb + 26}
                                    textAnchor="middle"
                                    fill="#1d4ed8"
                                    fontSize={Math.max(8.5, baseW * 0.025)}
                                    fontWeight="bold"
                                  >
                                    Proj: {proj}mm
                                  </text>
                                </>
                              )}

                              {/* Base Slab Thickness Annotation */}
                              <line
                                x1={outerW + proj + 16}
                                y1={tc + H}
                                x2={outerW + proj + 16}
                                y2={tc + H + tb}
                                stroke="#1d4ed8"
                                strokeWidth={1.2}
                              />
                              <line
                                x1={outerW + proj + 10}
                                y1={tc + H}
                                x2={outerW + proj + 22}
                                y2={tc + H}
                                stroke="#1d4ed8"
                                strokeWidth={1}
                              />
                              <line
                                x1={outerW + proj + 10}
                                y1={tc + H + tb}
                                x2={outerW + proj + 22}
                                y2={tc + H + tb}
                                stroke="#1d4ed8"
                                strokeWidth={1}
                              />
                              <text
                                x={outerW + proj + 28}
                                y={tc + H + tb / 2 + 3}
                                textAnchor="start"
                                fill="#1d4ed8"
                                fontSize={Math.max(8.5, baseW * 0.025)}
                                fontWeight="bold"
                              >
                                Base tb: {tb}mm
                              </text>

                              {/* Wall Thickness Annotation */}
                              <text
                                x={t / 2}
                                y={tc + H + 18}
                                textAnchor="middle"
                                fill="var(--muted-foreground)"
                                fontSize={Math.max(8.5, baseW * 0.025)}
                              >
                                t: {t}mm
                              </text>

                              {/* Total Height Dimension */}
                              <line
                                x1={-proj - 18}
                                y1={0}
                                x2={-proj - 18}
                                y2={totalH}
                                stroke="var(--foreground)"
                                strokeWidth={1.2}
                              />
                              <line
                                x1={-proj - 24}
                                y1={0}
                                x2={-proj - 12}
                                y2={0}
                                stroke="var(--foreground)"
                                strokeWidth={1}
                              />
                              <line
                                x1={-proj - 24}
                                y1={totalH}
                                x2={-proj - 12}
                                y2={totalH}
                                stroke="var(--foreground)"
                                strokeWidth={1}
                              />
                              <text
                                x={-proj - 28}
                                y={totalH / 2}
                                textAnchor="middle"
                                fill="var(--foreground)"
                                fontSize={Math.max(9, baseW * 0.028)}
                                fontWeight="bold"
                                transform={`rotate(-90 ${-proj - 28} ${totalH / 2})`}
                              >
                                Total H: {totalH} mm
                              </text>
                            </svg>
                          );
                        })()
                      ) : (
                        /* 3D Isometric / Ortho projection of just this element */
                        <svg className="w-full h-full" viewBox={previewVb.join(" ")}>
                          <Faces
                            polys={previewPolys}
                            opacity={1}
                            selectedBox={selectedBox}
                            productKey={productKey}
                          />
                        </svg>
                      )}

                      {/* Rotation controls for 3D preview */}
                      {previewMode === "iso" && (
                        <div className="absolute right-1 bottom-1 flex items-center gap-0.5 rounded bg-background/90 px-1 py-0.5 text-[8.5px] border border-border/60 shadow-xs">
                          <button
                            type="button"
                            onClick={() => setPreviewAz((a) => (a - 30 + 360) % 360)}
                            className="px-1 text-muted-foreground hover:text-foreground cursor-pointer"
                            title="Rotate Left"
                          >
                            ↺
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setPreviewAz(VIEWS.ISO.az);
                              setPreviewEl(VIEWS.ISO.el);
                            }}
                            className="px-1 text-muted-foreground hover:text-foreground cursor-pointer font-mono"
                            title="Reset Preview Angle"
                          >
                            ISO
                          </button>
                          <button
                            type="button"
                            onClick={() => setPreviewAz((a) => (a + 30) % 360)}
                            className="px-1 text-muted-foreground hover:text-foreground cursor-pointer"
                            title="Rotate Right"
                          >
                            ↻
                          </button>
                        </div>
                      )}

                      {/* Dimension Quick Pill Badges */}
                      <div className="absolute left-1 bottom-1 flex flex-wrap gap-1 text-[8px] font-mono">
                        <span className="rounded bg-background/90 px-1 py-0.5 border border-border/60 font-semibold text-foreground">
                          {isCol
                            ? `B: ${Math.round(activePieceInfo.length)}`
                            : `L: ${Math.round(activePieceInfo.length)}`}
                          mm
                        </span>
                        <span className="rounded bg-background/90 px-1 py-0.5 border border-border/60 font-semibold text-foreground">
                          {isCol
                            ? `D: ${Math.round(activePieceInfo.width)}`
                            : `W: ${Math.round(activePieceInfo.width)}`}
                          mm
                        </span>
                        <span className="rounded bg-background/90 px-1 py-0.5 border border-border/60 font-semibold text-foreground">
                          H: {Math.round(activePieceInfo.height)}mm
                        </span>
                      </div>
                    </div>

                    {/* Color Legend indicator */}
                    <div className="flex items-center justify-between text-[8px] text-muted-foreground font-mono px-0.5">
                      <div className="flex items-center gap-2">
                        {isCol ? (
                          <span className="flex items-center gap-0.5 text-blue-600 dark:text-blue-400 font-bold">
                            <span className="size-2 rounded-xs bg-[#2563eb]" />{" "}
                            {isCornerCol ? "Corner 90° Post" : "Column Post"}
                          </span>
                        ) : isFooting ? (
                          <span className="flex items-center gap-0.5 text-slate-600 dark:text-slate-400 font-bold">
                            <span className="size-2 rounded-xs bg-[#64748b]" /> Pocket Footing
                          </span>
                        ) : (
                          <>
                            <span className="flex items-center gap-0.5">
                              <span className="size-2 rounded-xs bg-[#0284c7]" /> U-Channel
                            </span>
                            <span className="flex items-center gap-0.5">
                              <span className="size-2 rounded-xs bg-[#64748b]" /> Cover Slab
                            </span>
                          </>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => centerOnBox(selectedBox || activeBoxForHud)}
                        className="text-primary hover:underline font-bold flex items-center gap-0.5 cursor-pointer"
                        title="Focus main 3D camera directly onto this element"
                      >
                        <Focus className="size-2.5" /> Focus 3D
                      </button>
                    </div>

                    {/* Live Dimensions Quick Summary */}
                    <div className="grid grid-cols-2 gap-1 rounded-lg border border-border/60 bg-background/70 p-2 text-[9px] font-mono shrink-0">
                      <div>
                        Length:{" "}
                        <b className="text-foreground">{Math.round(activePieceInfo.length)}mm</b>
                      </div>
                      <div>
                        Width:{" "}
                        <b className="text-foreground">{Math.round(activePieceInfo.width)}mm</b>
                      </div>
                      <div>
                        Height:{" "}
                        <b className="text-foreground">{Math.round(activePieceInfo.height)}mm</b>
                      </div>
                      <div>
                        Thick:{" "}
                        <b className="text-foreground">{Math.round(activePieceInfo.thickness)}mm</b>
                      </div>
                      {activePieceInfo.coverThickness !== undefined && (
                        <div className="col-span-2 flex items-center justify-between text-amber-700 dark:text-amber-400 font-bold border-t border-border/40 pt-1 mt-0.5">
                          <span>Cover Slab:</span>
                          <span>
                            {activePieceInfo.hasCover !== false
                              ? `${Math.round(activePieceInfo.coverThickness)}mm (ON)`
                              : "OFF"}
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Free Sketch Openings & BBS Live Action Button */}
                    <Button
                      size="sm"
                      type="button"
                      variant="default"
                      onClick={() => setSketchModalOpen(true)}
                      className="w-full h-7 text-[10px] font-bold gap-1.5 cursor-pointer bg-amber-500 hover:bg-amber-600 text-white shadow-xs shrink-0"
                    >
                      <Sparkles className="size-3.5" />
                      <span>Free Sketch Openings & Holes (BBS Live)</span>
                      {activePieceInfo?.holes && activePieceInfo.holes.length > 0 && (
                        <span className="ml-auto rounded-full bg-white/30 px-1.5 py-0.2 text-[8.5px]">
                          {activePieceInfo.holes.length} holes
                        </span>
                      )}
                    </Button>
                  </div>

                  {/* PANE 2: SEPARATE DIMENSION & SPECIFICATION EDITOR (Scrollable) */}
                  <div className="flex-1 min-w-0 flex flex-col bg-background/50 overflow-hidden">
                    <div className="px-3.5 py-2 border-b border-border/60 bg-muted/20 flex items-center justify-between shrink-0">
                      <span className="text-[10px] font-bold text-foreground flex items-center gap-1.5">
                        <Sliders className="size-3 text-primary" />
                        <span>Dimensions & Specifications</span>
                      </span>
                      <span className="text-[8.5px] font-mono text-muted-foreground">
                        Scrollable · Live Synced
                      </span>
                    </div>

                    <div className="flex-1 overflow-y-auto p-3.5 space-y-3 font-mono text-[11px]">
                      {isCol ? (
                        /* COLUMN SPECIFIC CONTROLS & DYNAMIC DIMENSIONS */
                        <div className="space-y-3">
                          {/* Column Section / Profile Type */}
                          <div className="space-y-1.5 rounded-lg border border-blue-500/30 bg-blue-500/5 p-2">
                            <div className="flex items-center justify-between">
                              <label className="text-[10px] font-bold text-blue-700 dark:text-blue-400">
                                Column Profile Type
                              </label>
                              <span className="text-[9px] font-mono text-muted-foreground uppercase">
                                {activePieceInfo.columnType || "h-col"}
                              </span>
                            </div>
                            <div className="grid grid-cols-3 gap-1 text-[9px]">
                              {[
                                { id: "h-col", label: "H-Col (180°)" },
                                { id: "corner-col", label: "Corner (90°)" },
                                { id: "angle-col", label: "Angle Turn" },
                                { id: "end-col", label: "End Post" },
                                { id: "gate-col", label: "Gate Post" },
                                { id: "custom", label: "Custom" },
                              ].map((item) => (
                                <button
                                  key={item.id}
                                  type="button"
                                  onClick={() =>
                                    handleUpdateActivePiece({ colType: item.id as any })
                                  }
                                  className={cn(
                                    "rounded py-1 px-1 font-semibold text-center truncate transition-colors cursor-pointer",
                                    (activePieceInfo.columnType || "h-col") === item.id
                                      ? "bg-blue-600 text-white font-bold shadow-xs"
                                      : "bg-muted/80 text-muted-foreground hover:text-foreground",
                                  )}
                                >
                                  {item.label}
                                </button>
                              ))}
                            </div>
                          </div>

                          {/* Post Width (B) & Depth (D) */}
                          <div className="grid grid-cols-2 gap-2">
                            {/* Width B */}
                            <div className="space-y-1">
                              <div className="flex items-center justify-between">
                                <label className="text-[10px] font-semibold text-muted-foreground">
                                  Width (B)
                                </label>
                                <DimensionInput
                                  value={Math.round(activePieceInfo.width)}
                                  min={100}
                                  max={1000}
                                  step={10}
                                  className="w-14"
                                  onChange={(val) => handleUpdateActivePiece({ width: val })}
                                />
                              </div>
                              <div className="flex items-center gap-1 text-[8.5px]">
                                {[150, 175, 200, 250, 300].map((v) => (
                                  <button
                                    key={v}
                                    type="button"
                                    onClick={() => handleUpdateActivePiece({ width: v })}
                                    className="flex-1 rounded bg-muted py-0.5 text-center hover:bg-primary/20 hover:text-primary transition-colors cursor-pointer"
                                  >
                                    {v}
                                  </button>
                                ))}
                              </div>
                            </div>

                            {/* Depth D */}
                            <div className="space-y-1">
                              <div className="flex items-center justify-between">
                                <label className="text-[10px] font-semibold text-muted-foreground">
                                  Depth (D)
                                </label>
                                <DimensionInput
                                  value={Math.round(activePieceInfo.length)}
                                  min={100}
                                  max={1000}
                                  step={10}
                                  className="w-14"
                                  onChange={(val) => handleUpdateActivePiece({ length: val })}
                                />
                              </div>
                              <div className="flex items-center gap-1 text-[8.5px]">
                                {[150, 175, 200, 250, 300].map((v) => (
                                  <button
                                    key={v}
                                    type="button"
                                    onClick={() => handleUpdateActivePiece({ length: v })}
                                    className="flex-1 rounded bg-muted py-0.5 text-center hover:bg-primary/20 hover:text-primary transition-colors cursor-pointer"
                                  >
                                    {v}
                                  </button>
                                ))}
                              </div>
                            </div>
                          </div>

                          {/* Total Height (H) */}
                          <div className="space-y-1">
                            <div className="flex items-center justify-between">
                              <label className="text-[10px] font-semibold text-muted-foreground">
                                Total Height (H)
                              </label>
                              <DimensionInput
                                value={Math.round(activePieceInfo.height)}
                                min={500}
                                max={8000}
                                step={50}
                                className="w-16"
                                onChange={(val) => handleUpdateActivePiece({ height: val })}
                              />
                            </div>
                            <input
                              type="range"
                              min={1200}
                              max={6000}
                              step={50}
                              value={Math.round(activePieceInfo.height)}
                              onChange={(e) =>
                                handleUpdateActivePiece({ height: Number(e.target.value) })
                              }
                              className="h-1.5 w-full accent-primary cursor-pointer"
                            />
                            <div className="flex items-center justify-between gap-1 text-[8.5px]">
                              <div className="flex items-center gap-1">
                                {[2400, 3000, 3400, 3600, 4200, 5000].map((v) => (
                                  <button
                                    key={v}
                                    type="button"
                                    onClick={() => handleUpdateActivePiece({ height: v })}
                                    className="rounded bg-muted px-1.5 py-0.5 hover:bg-primary/20 hover:text-primary transition-colors cursor-pointer"
                                  >
                                    {v}
                                  </button>
                                ))}
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  handleUpdateActivePiece({
                                    height: activePieceInfo.height,
                                    applyToAllPosts: true,
                                  })
                                }
                                className="text-[8px] font-bold text-primary hover:underline cursor-pointer font-mono"
                                title="Apply this height to all columns across the entire wall"
                              >
                                ⚡ All Cols
                              </button>
                            </div>
                          </div>

                          {/* Ground Socket Embedment (De) */}
                          <div className="space-y-1 rounded-lg border border-border/80 bg-muted/15 p-2">
                            <div className="flex items-center justify-between">
                              <label className="text-[10px] font-semibold text-foreground flex items-center gap-1">
                                <span>Socket Embedment (De)</span>
                                <span className="text-[8.5px] text-muted-foreground font-normal">
                                  (Above ground:{" "}
                                  {Math.max(
                                    0,
                                    Math.round(
                                      activePieceInfo.height -
                                        (activePieceInfo.embedmentDepth || 600),
                                    ),
                                  )}
                                  mm)
                                </span>
                              </label>
                              <div className="flex items-center gap-0.5 font-bold text-foreground">
                                <input
                                  type="number"
                                  step={25}
                                  value={Math.round(activePieceInfo.embedmentDepth || 600)}
                                  onChange={(e) =>
                                    handleUpdateActivePiece({
                                      embedmentDepth: Math.max(200, Number(e.target.value)),
                                    })
                                  }
                                  className="h-5 w-14 rounded border border-border bg-background px-1 text-right font-bold text-[10px]"
                                />
                                <span className="text-[9px]">mm</span>
                              </div>
                            </div>
                            <input
                              type="range"
                              min={300}
                              max={1200}
                              step={25}
                              value={Math.round(activePieceInfo.embedmentDepth || 600)}
                              onChange={(e) =>
                                handleUpdateActivePiece({ embedmentDepth: Number(e.target.value) })
                              }
                              className="h-1.5 w-full accent-blue-600 cursor-pointer"
                            />
                            <div className="flex items-center gap-1 text-[8.5px]">
                              {[450, 500, 600, 750, 900, 1000].map((v) => (
                                <button
                                  key={v}
                                  type="button"
                                  onClick={() => handleUpdateActivePiece({ embedmentDepth: v })}
                                  className="flex-1 rounded bg-muted py-0.5 text-center hover:bg-blue-500/20 hover:text-blue-600 transition-colors cursor-pointer"
                                >
                                  {v}
                                </button>
                              ))}
                            </div>
                          </div>

                          {/* Groove (Panel Slot) Dimensions */}
                          <div className="grid grid-cols-2 gap-2 rounded-lg border border-border/80 bg-muted/15 p-2">
                            {/* Groove Width wg */}
                            <div className="space-y-1">
                              <div className="flex items-center justify-between">
                                <label className="text-[9.5px] font-semibold text-muted-foreground">
                                  Groove Width (wg)
                                </label>
                                <DimensionInput
                                  value={Math.round(activePieceInfo.grooveWidth || 40)}
                                  min={20}
                                  max={200}
                                  step={5}
                                  className="w-14"
                                  onChange={(val) => handleUpdateActivePiece({ grooveWidth: val })}
                                />
                              </div>
                              <div className="flex items-center gap-1 text-[8px]">
                                {[35, 40, 50, 60].map((v) => (
                                  <button
                                    key={v}
                                    type="button"
                                    onClick={() => handleUpdateActivePiece({ grooveWidth: v })}
                                    className="flex-1 rounded bg-muted py-0.5 text-center hover:bg-primary/20 hover:text-primary transition-colors cursor-pointer"
                                  >
                                    {v}
                                  </button>
                                ))}
                              </div>
                            </div>

                            {/* Groove Depth dg */}
                            <div className="space-y-1">
                              <div className="flex items-center justify-between">
                                <label className="text-[9.5px] font-semibold text-muted-foreground">
                                  Groove Depth (dg)
                                </label>
                                <DimensionInput
                                  value={Math.round(activePieceInfo.grooveDepth || 30)}
                                  min={15}
                                  max={150}
                                  step={5}
                                  className="w-14"
                                  onChange={(val) => handleUpdateActivePiece({ grooveDepth: val })}
                                />
                              </div>
                              <div className="flex items-center gap-1 text-[8px]">
                                {[25, 30, 35, 40].map((v) => (
                                  <button
                                    key={v}
                                    type="button"
                                    onClick={() => handleUpdateActivePiece({ grooveDepth: v })}
                                    className="flex-1 rounded bg-muted py-0.5 text-center hover:bg-primary/20 hover:text-primary transition-colors cursor-pointer"
                                  >
                                    {v}
                                  </button>
                                ))}
                              </div>
                            </div>
                          </div>

                          {/* Corner Column Specific Turn Controls */}
                          {(isCornerCol || isAngleCol) && (
                            <div className="space-y-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 p-2">
                              <div className="flex items-center justify-between">
                                <label className="text-[10px] font-bold text-amber-700 dark:text-amber-400">
                                  Corner Turn Angle & Chamfer
                                </label>
                                <DimensionInput
                                  value={Math.round(activePieceInfo.cornerAngle || 90)}
                                  min={15}
                                  max={165}
                                  step={5}
                                  unit="°"
                                  className="w-14"
                                  onChange={(val) =>
                                    handleUpdateActivePiece({ cornerAngle: val, bayAngle: val })
                                  }
                                />
                              </div>
                              <div className="flex items-center gap-1 text-[8.5px]">
                                {[45, 60, 90, 120, 135].map((deg) => (
                                  <button
                                    key={deg}
                                    type="button"
                                    onClick={() =>
                                      handleUpdateActivePiece({ cornerAngle: deg, bayAngle: deg })
                                    }
                                    className={cn(
                                      "flex-1 rounded py-0.5 text-center transition-colors cursor-pointer",
                                      (activePieceInfo.cornerAngle || 90) === deg
                                        ? "bg-amber-500 text-white font-bold"
                                        : "bg-muted hover:bg-amber-500/20 text-muted-foreground hover:text-foreground",
                                    )}
                                  >
                                    {deg}°
                                  </button>
                                ))}
                              </div>

                              {/* Chamfer */}
                              <div className="flex items-center justify-between pt-1">
                                <label className="text-[9.5px] font-semibold text-muted-foreground">
                                  Outer Corner Chamfer
                                </label>
                                <DimensionInput
                                  value={Math.round(activePieceInfo.cornerChamfer || 20)}
                                  min={0}
                                  max={100}
                                  step={5}
                                  className="w-14"
                                  onChange={(val) =>
                                    handleUpdateActivePiece({ cornerChamfer: val })
                                  }
                                />
                              </div>
                            </div>
                          )}

                          {/* Reinforcement / Prestressing Strands BBS */}
                          <div className="space-y-1.5 rounded-lg border border-border/80 bg-muted/15 p-2">
                            <div className="flex items-center justify-between">
                              <label className="text-[10px] font-bold text-foreground">
                                Reinforcement & Strands
                              </label>
                              <span className="text-[8.5px] font-mono text-muted-foreground">
                                Prestress / RCC
                              </span>
                            </div>
                            <div className="grid grid-cols-2 gap-2 text-[9px]">
                              <div>
                                <label className="text-[8.5px] text-muted-foreground">
                                  Vertical Strands
                                </label>
                                <div className="flex items-center gap-1 mt-0.5">
                                  <select
                                    value={activePieceInfo.rebarDia || 4}
                                    onChange={(e) =>
                                      handleUpdateActivePiece({ rebarDia: Number(e.target.value) })
                                    }
                                    className="h-5 rounded border border-border bg-background px-1 font-bold text-[9.5px]"
                                  >
                                    {[4, 5, 8, 10, 12, 16].map((d) => (
                                      <option key={d} value={d}>
                                        Ø{d}mm
                                      </option>
                                    ))}
                                  </select>
                                  <select
                                    value={activePieceInfo.rebarCount || 4}
                                    onChange={(e) =>
                                      handleUpdateActivePiece({
                                        rebarCount: Number(e.target.value),
                                      })
                                    }
                                    className="h-5 rounded border border-border bg-background px-1 font-bold text-[9.5px]"
                                  >
                                    {[4, 6, 8, 10, 12].map((c) => (
                                      <option key={c} value={c}>
                                        {c} Nos
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              </div>

                              <div>
                                <label className="text-[8.5px] text-muted-foreground">
                                  Ties / Stirrup Pitch
                                </label>
                                <div className="flex items-center gap-1 mt-0.5">
                                  <select
                                    value={activePieceInfo.tieSpacing || 150}
                                    onChange={(e) =>
                                      handleUpdateActivePiece({
                                        tieSpacing: Number(e.target.value),
                                      })
                                    }
                                    className="h-5 w-full rounded border border-border bg-background px-1 font-bold text-[9.5px]"
                                  >
                                    {[100, 150, 200, 250].map((s) => (
                                      <option key={s} value={s}>
                                        @ {s}mm c/c
                                      </option>
                                    ))}
                                  </select>
                                </div>
                              </div>
                            </div>
                          </div>

                          {/* Batch Sync Button for Column */}
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              handleUpdateActivePiece({
                                colType: activePieceInfo.columnType,
                                width: activePieceInfo.width,
                                length: activePieceInfo.length,
                                height: activePieceInfo.height,
                                grooveWidth: activePieceInfo.grooveWidth,
                                grooveDepth: activePieceInfo.grooveDepth,
                                embedmentDepth: activePieceInfo.embedmentDepth,
                                applyToAllPosts: true,
                              })
                            }
                            className="w-full h-6 text-[9.5px] font-bold text-blue-600 border-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/40 cursor-pointer"
                          >
                            ⚡ Apply Profile & Size to All Wall Columns
                          </Button>
                        </div>
                      ) : isFooting ? (
                        /* FOOTING SPECIFIC CONTROLS */
                        <div className="space-y-3">
                          <div className="space-y-1.5 rounded-lg border border-slate-500/30 bg-slate-500/5 p-2">
                            <div className="flex items-center justify-between">
                              <label className="text-[10px] font-bold text-slate-700 dark:text-slate-300">
                                Precast Pocket Footing Pad
                              </label>
                              <span className="text-[9px] font-mono text-muted-foreground">
                                Socket Base
                              </span>
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                              <div className="space-y-1">
                                <label className="text-[9.5px] text-muted-foreground">
                                  Pad Length (Lf)
                                </label>
                                <DimensionInput
                                  value={Math.round(activePieceInfo.length)}
                                  min={500}
                                  max={6000}
                                  step={25}
                                  className="w-full"
                                  onChange={(val) => handleUpdateActivePiece({ length: val })}
                                />
                              </div>
                              <div className="space-y-1">
                                <label className="text-[9.5px] text-muted-foreground">
                                  Pad Width (Wf)
                                </label>
                                <DimensionInput
                                  value={Math.round(activePieceInfo.width)}
                                  min={500}
                                  max={4000}
                                  step={25}
                                  className="w-full"
                                  onChange={(val) => handleUpdateActivePiece({ width: val })}
                                />
                              </div>
                            </div>
                            <div className="space-y-1 pt-1">
                              <label className="text-[9.5px] text-muted-foreground">
                                Socket Pocket Depth (sh)
                              </label>
                              <DimensionInput
                                value={Math.round(activePieceInfo.height)}
                                min={100}
                                max={2000}
                                step={25}
                                className="w-full"
                                onChange={(val) => handleUpdateActivePiece({ height: val })}
                              />
                            </div>
                          </div>
                        </div>
                      ) : (
                        /* STANDARD WALL PANEL & DRAIN CONTROLS */
                        <div className="space-y-3">
                          {/* Length Input & Quick Presets */}
                          <div className="space-y-1">
                            <div className="flex items-center justify-between">
                              <label className="text-[10px] font-semibold text-muted-foreground">
                                Length (L)
                              </label>
                              <DimensionInput
                                value={Math.round(activePieceInfo.length)}
                                min={100}
                                max={15000}
                                step={25}
                                onChange={(val) => handleUpdateActivePiece({ length: val })}
                              />
                            </div>
                            <input
                              type="range"
                              min={300}
                              max={8000}
                              step={50}
                              value={Math.round(activePieceInfo.length)}
                              onChange={(e) =>
                                handleUpdateActivePiece({ length: Number(e.target.value) })
                              }
                              className="h-1.5 w-full accent-primary cursor-pointer"
                            />
                            <div className="flex items-center gap-1 text-[8.5px]">
                              {[1000, 1500, 2000, 2400, 3000, 6820].map((v) => (
                                <button
                                  key={v}
                                  type="button"
                                  onClick={() => handleUpdateActivePiece({ length: v })}
                                  className="rounded bg-muted px-1.5 py-0.5 hover:bg-primary/20 hover:text-primary transition-colors cursor-pointer"
                                >
                                  {v}
                                </button>
                              ))}
                            </div>
                          </div>

                          {/* Width / Span Input */}
                          <div className="space-y-1">
                            <div className="flex items-center justify-between">
                              <label className="text-[10px] font-semibold text-muted-foreground">
                                Width / Span (W)
                              </label>
                              <DimensionInput
                                value={Math.round(activePieceInfo.width)}
                                min={100}
                                max={6000}
                                step={25}
                                onChange={(val) => handleUpdateActivePiece({ width: val })}
                              />
                            </div>
                            <input
                              type="range"
                              min={200}
                              max={3000}
                              step={25}
                              value={Math.round(activePieceInfo.width)}
                              onChange={(e) =>
                                handleUpdateActivePiece({ width: Number(e.target.value) })
                              }
                              className="h-1.5 w-full accent-primary cursor-pointer"
                            />
                            <div className="flex items-center gap-1 text-[8.5px]">
                              {[450, 600, 750, 900, 1200, 1500].map((v) => (
                                <button
                                  key={v}
                                  type="button"
                                  onClick={() => handleUpdateActivePiece({ width: v })}
                                  className="rounded bg-muted px-1.5 py-0.5 hover:bg-primary/20 hover:text-primary transition-colors cursor-pointer"
                                >
                                  {v}
                                </button>
                              ))}
                            </div>
                          </div>

                          {/* Height / Depth Input */}
                          <div className="space-y-1">
                            <div className="flex items-center justify-between">
                              <label className="text-[10px] font-semibold text-muted-foreground">
                                Height / Depth (H)
                              </label>
                              <DimensionInput
                                value={Math.round(activePieceInfo.height)}
                                min={50}
                                max={7000}
                                step={25}
                                onChange={(val) => handleUpdateActivePiece({ height: val })}
                              />
                            </div>
                            <input
                              type="range"
                              min={200}
                              max={4000}
                              step={25}
                              value={Math.round(activePieceInfo.height)}
                              onChange={(e) =>
                                handleUpdateActivePiece({ height: Number(e.target.value) })
                              }
                              className="h-1.5 w-full accent-primary cursor-pointer"
                            />
                            <div className="flex items-center gap-1 text-[8.5px]">
                              {[450, 600, 750, 900, 1200, 2400].map((v) => (
                                <button
                                  key={v}
                                  type="button"
                                  onClick={() => handleUpdateActivePiece({ height: v })}
                                  className="rounded bg-muted px-1.5 py-0.5 hover:bg-primary/20 hover:text-primary transition-colors cursor-pointer"
                                >
                                  {v}
                                </button>
                              ))}
                            </div>
                          </div>

                          {/* Wall Thickness */}
                          <div className="space-y-1">
                            <div className="flex items-center justify-between">
                              <label className="text-[10px] font-semibold text-muted-foreground">
                                Wall Thickness (t)
                              </label>
                              <DimensionInput
                                value={Math.round(activePieceInfo.thickness)}
                                min={40}
                                max={500}
                                step={5}
                                onChange={(val) => handleUpdateActivePiece({ wallT: val })}
                              />
                            </div>
                            <input
                              type="range"
                              min={50}
                              max={300}
                              step={5}
                              value={Math.round(activePieceInfo.thickness)}
                              onChange={(e) =>
                                handleUpdateActivePiece({ wallT: Number(e.target.value) })
                              }
                              className="h-1.5 w-full accent-primary cursor-pointer"
                            />
                            <div className="flex items-center gap-1 text-[8.5px]">
                              {[65, 85, 100, 125, 150, 200].map((v) => (
                                <button
                                  key={v}
                                  type="button"
                                  onClick={() => handleUpdateActivePiece({ wallT: v })}
                                  className="flex-1 rounded bg-muted py-0.5 text-center font-semibold hover:bg-primary/20 hover:text-primary transition-colors cursor-pointer"
                                >
                                  {v}
                                </button>
                              ))}
                            </div>
                          </div>

                          {/* Base / Invert Slab Thickness */}
                          {activePieceInfo.baseThickness !== undefined && (
                            <div className="space-y-1">
                              <div className="flex items-center justify-between">
                                <label className="text-[10px] font-semibold text-muted-foreground">
                                  Base Slab Thickness (tb)
                                </label>
                                <DimensionInput
                                  value={Math.round(activePieceInfo.baseThickness)}
                                  min={40}
                                  max={500}
                                  step={5}
                                  onChange={(val) => handleUpdateActivePiece({ baseT: val })}
                                />
                              </div>
                              <input
                                type="range"
                                min={50}
                                max={300}
                                step={5}
                                value={Math.round(activePieceInfo.baseThickness)}
                                onChange={(e) =>
                                  handleUpdateActivePiece({ baseT: Number(e.target.value) })
                                }
                                className="h-1.5 w-full accent-primary cursor-pointer"
                              />
                              <div className="flex items-center gap-1 text-[8.5px]">
                                {[100, 120, 130, 150, 175, 200].map((v) => (
                                  <button
                                    key={v}
                                    type="button"
                                    onClick={() => handleUpdateActivePiece({ baseT: v })}
                                    className="flex-1 rounded bg-muted py-0.5 text-center font-semibold hover:bg-primary/20 hover:text-primary transition-colors cursor-pointer"
                                  >
                                    {v}
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}

                          {/* Base Slab Projection (P) */}
                          {activePieceInfo.baseProj !== undefined && (
                            <div className="space-y-1">
                              <div className="flex items-center justify-between">
                                <label className="text-[10px] font-semibold text-muted-foreground">
                                  Base Slab Projection (P)
                                </label>
                                <DimensionInput
                                  value={Math.round(activePieceInfo.baseProj)}
                                  min={0}
                                  max={500}
                                  step={25}
                                  onChange={(val) => handleUpdateActivePiece({ baseProj: val })}
                                />
                              </div>
                              <input
                                type="range"
                                min={0}
                                max={400}
                                step={25}
                                value={Math.round(activePieceInfo.baseProj)}
                                onChange={(e) =>
                                  handleUpdateActivePiece({ baseProj: Number(e.target.value) })
                                }
                                className="h-1.5 w-full accent-primary cursor-pointer"
                              />
                              <div className="flex items-center gap-1 text-[8.5px]">
                                {[0, 50, 100, 150, 200, 300].map((v) => (
                                  <button
                                    key={v}
                                    type="button"
                                    onClick={() => handleUpdateActivePiece({ baseProj: v })}
                                    className="flex-1 rounded bg-muted py-0.5 text-center font-semibold hover:bg-primary/20 hover:text-primary transition-colors cursor-pointer"
                                  >
                                    {v}
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}

                          {/* Cover Slab Thickness & Toggle */}
                          {activePieceInfo.coverThickness !== undefined && (
                            <div className="space-y-2 rounded-xl border-2 border-amber-500/40 bg-amber-500/10 p-2.5 shadow-xs">
                              <div className="flex items-center justify-between">
                                <label className="text-[10.5px] font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                                  <span className="size-2.5 rounded-xs bg-amber-500 inline-block shadow-xs" />
                                  <span>Precast Cover Slab (tc)</span>
                                </label>
                                <div className="flex items-center gap-1.5 font-bold text-foreground">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleUpdateActivePiece({
                                        hasCover: !(activePieceInfo.hasCover !== false),
                                      })
                                    }
                                    className={cn(
                                      "rounded px-2 py-0.5 text-[9px] font-bold transition-all cursor-pointer shadow-xs",
                                      activePieceInfo.hasCover !== false
                                        ? "bg-amber-500 text-white hover:bg-amber-600 shadow-amber-500/20"
                                        : "bg-muted text-muted-foreground hover:text-foreground",
                                    )}
                                    title="Toggle Cover Slab on/off for this piece"
                                  >
                                    {activePieceInfo.hasCover !== false
                                      ? "✓ Cover ON"
                                      : "✕ Cover OFF"}
                                  </button>
                                  <DimensionInput
                                    value={Math.round(activePieceInfo.coverThickness)}
                                    min={30}
                                    max={300}
                                    step={5}
                                    onChange={(val) => handleUpdateActivePiece({ coverT: val })}
                                  />
                                </div>
                              </div>
                              <input
                                type="range"
                                min={40}
                                max={250}
                                step={5}
                                value={Math.round(activePieceInfo.coverThickness)}
                                onChange={(e) =>
                                  handleUpdateActivePiece({ coverT: Number(e.target.value) })
                                }
                                className="h-1.5 w-full accent-amber-500 cursor-pointer"
                              />
                              <div className="flex items-center gap-1 text-[8.5px]">
                                {[50, 65, 75, 100, 125, 150].map((v) => (
                                  <button
                                    key={v}
                                    type="button"
                                    onClick={() => handleUpdateActivePiece({ coverT: v })}
                                    className="flex-1 rounded bg-muted/80 py-0.5 text-center font-semibold hover:bg-amber-500/20 hover:text-amber-700 dark:hover:text-amber-300 transition-colors cursor-pointer"
                                  >
                                    {v}mm
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}

                          {/* Drain Custom Features */}
                          {productKey === "drain" && (
                            <div className="space-y-2 rounded-lg border border-border/70 bg-muted/20 p-2 text-[10px]">
                              <span className="font-bold text-foreground">
                                Pipe Core Sleeve & Cut
                              </span>
                              <div className="grid grid-cols-2 gap-1.5">
                                <div>
                                  <label className="block text-[8.5px] text-muted-foreground">
                                    Core Sleeve
                                  </label>
                                  <select
                                    value={activePieceInfo.pipeHole || "None"}
                                    onChange={(e) =>
                                      handleUpdateActivePiece({ pipeHole: e.target.value })
                                    }
                                    className="h-6 w-full rounded border border-border bg-background px-1 text-[9.5px]"
                                  >
                                    <option value="None">None</option>
                                    <option value="Ø110mm">Ø110 mm</option>
                                    <option value="Ø160mm">Ø160 mm</option>
                                    <option value="Ø200mm">Ø200 mm</option>
                                    <option value="Ø250mm">Ø250 mm</option>
                                    <option value="Ø315mm">Ø315 mm</option>
                                  </select>
                                </div>

                                <div>
                                  <label className="block text-[8.5px] text-muted-foreground">
                                    Face
                                  </label>
                                  <select
                                    value={activePieceInfo.holeFace || "Left wall"}
                                    onChange={(e) =>
                                      handleUpdateActivePiece({ holeFace: e.target.value })
                                    }
                                    className="h-6 w-full rounded border border-border bg-background px-1 text-[9.5px]"
                                  >
                                    <option value="Left wall">Left Wall</option>
                                    <option value="Right wall">Right Wall</option>
                                    <option value="Both walls">Both Walls</option>
                                    <option value="Base invert">Base Invert</option>
                                  </select>
                                </div>
                              </div>

                              <div>
                                <label className="block text-[8.5px] text-muted-foreground">
                                  Site Cut Angle / Step
                                </label>
                                <select
                                  value={activePieceInfo.siteCut || "None"}
                                  onChange={(e) =>
                                    handleUpdateActivePiece({ siteCut: e.target.value })
                                  }
                                  className="h-6 w-full rounded border border-border bg-background px-1 text-[9.5px]"
                                >
                                  <option value="None">Straight Joint (None)</option>
                                  <option value="45° Miter (End)">45° Miter Angle Cut</option>
                                  <option value="Step-down (150mm)">Step-down (150mm)</option>
                                </select>
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Stepped Elevation & Ground Step (ΔRL) Editor */}
                      {productKey === "wall" && (
                        <div className="space-y-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-2.5 shadow-xs">
                          <div className="flex items-center justify-between">
                            <label className="text-[10px] font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                              <span className="size-2 rounded-full bg-amber-500 inline-block" />
                              <span>Stepped Elevation · Ground Level Step (ΔRL)</span>
                            </label>
                            <DimensionInput
                              value={Math.round(activePieceInfo.groundDelta || 0)}
                              min={-3000}
                              max={3000}
                              step={25}
                              allowNegative={true}
                              className="w-16 border-amber-500/50"
                              onChange={(val) => handleUpdateActivePiece({ groundDelta: val })}
                            />
                          </div>
                          <input
                            type="range"
                            min={-1500}
                            max={1500}
                            step={25}
                            value={Math.round(activePieceInfo.groundDelta || 0)}
                            onChange={(e) =>
                              handleUpdateActivePiece({ groundDelta: Number(e.target.value) })
                            }
                            className="h-1.5 w-full accent-amber-600 cursor-pointer"
                          />
                          <div className="flex items-center gap-1 text-[8.5px]">
                            {[
                              { v: 0, label: "0 Flat" },
                              { v: -150, label: "-150" },
                              { v: -300, label: "-300" },
                              { v: 150, label: "+150" },
                              { v: 300, label: "+300" },
                              { v: 600, label: "+600" },
                            ].map((item) => (
                              <button
                                key={item.label}
                                type="button"
                                onClick={() => handleUpdateActivePiece({ groundDelta: item.v })}
                                className={cn(
                                  "flex-1 rounded py-0.5 text-center font-semibold transition-colors cursor-pointer",
                                  Math.round(activePieceInfo.groundDelta || 0) === item.v
                                    ? "bg-amber-500 text-white font-bold"
                                    : "bg-muted/80 text-muted-foreground hover:bg-amber-500/20 hover:text-amber-800 dark:hover:text-amber-300",
                                )}
                              >
                                {item.label}
                              </button>
                            ))}
                          </div>
                          <div className="flex items-center justify-between text-[8.5px] text-muted-foreground pt-0.5">
                            <span>Profile Status:</span>
                            <span className="font-bold text-amber-700 dark:text-amber-400">
                              {(activePieceInfo.groundDelta || 0) === 0
                                ? "Level / Flat Ground (0 mm)"
                                : (activePieceInfo.groundDelta || 0) > 0
                                  ? `Step Up (+${Math.round(activePieceInfo.groundDelta || 0)} mm)`
                                  : `Step Down (${Math.round(activePieceInfo.groundDelta || 0)} mm)`}
                            </span>
                          </div>
                        </div>
                      )}

                      {/* Concrete Grade */}
                      <div className="space-y-1">
                        <label className="text-[10px] font-semibold text-muted-foreground">
                          Concrete Grade
                        </label>
                        <div className="flex gap-1 text-[9px]">
                          {["M25", "M30", "M35", "M40", "M45", "M50"].map((g) => (
                            <button
                              key={g}
                              type="button"
                              onClick={() => handleUpdateActivePiece({ grade: g })}
                              className={cn(
                                "flex-1 rounded py-1 font-bold transition-colors cursor-pointer",
                                activePieceInfo.grade === g
                                  ? "bg-primary text-primary-foreground shadow-xs"
                                  : "bg-muted text-muted-foreground hover:text-foreground",
                              )}
                            >
                              {g}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Bay Course Stacking Manager (Add Slab / Retaining Wall to this Bay) */}
                      {productKey === "wall" &&
                        inputs?.["baysConfig"] &&
                        (() => {
                          let bays: any[] = [];
                          try {
                            bays = JSON.parse(String(inputs["baysConfig"]));
                          } catch {
                            bays = [];
                          }
                          if (!Array.isArray(bays) || bays.length === 0) return null;

                          const itemNum = activeBoxForHud?.item ?? 0;
                          const isFooting =
                            activeBoxForHud?.group.toLowerCase().includes("footing") ||
                            activeBoxForHud?.group.startsWith("PF-");
                          const isPost =
                            activeBoxForHud?.group.toLowerCase().includes("post") ||
                            activeBoxForHud?.group.toLowerCase().includes("col");
                          const bayIdx =
                            isFooting || isPost
                              ? Math.min(bays.length - 1, Math.max(0, itemNum))
                              : Math.min(bays.length - 1, Math.max(0, Math.floor(itemNum / 20)));

                          const curBay = bays[bayIdx];
                          if (!curBay) return null;
                          const bayPieces: PanelPiece[] =
                            curBay.pieces && curBay.pieces.length > 0
                              ? curBay.pieces
                              : getBayPieces(curBay, Number(inputs?.height) || 2400);

                          return (
                            <div className="space-y-2 rounded-xl border-2 border-primary/30 bg-primary/5 p-2.5 shadow-xs">
                              <div className="flex items-center justify-between">
                                <div className="flex items-center gap-1.5">
                                  <Layers3 className="size-3.5 text-primary" />
                                  <span className="text-[10.5px] font-bold text-foreground">
                                    Bay #{bayIdx + 1} Course Stacking
                                  </span>
                                  <span className="rounded bg-primary/20 px-1.5 py-0.2 text-[9px] font-mono font-bold text-primary">
                                    {bayPieces.length} Courses
                                  </span>
                                </div>
                                <span className="text-[9px] text-muted-foreground font-mono">
                                  Span: {curBay.length || 6820}mm
                                </span>
                              </div>

                              <div className="text-[9px] text-muted-foreground">
                                Add, remove, or customize stacked courses (Retaining Wall HCRW, HCS
                                Wall Panel slabs, Coping beam) for this particular bay:
                              </div>

                              {/* Quick Add Buttons */}
                              <div className="grid grid-cols-2 gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => handleAddBayPiece("hcs_wall")}
                                  className="flex items-center justify-center gap-1 rounded border border-border bg-background px-2 py-1 text-[9.5px] font-bold text-foreground shadow-xs hover:bg-muted hover:border-primary/50 transition-all cursor-pointer"
                                  title="Add a 1200mm high Prestressed HCS Wall Panel slab to this bay"
                                >
                                  <Plus className="size-3 text-primary" />
                                  <span>+ Add Wall Panel (HCS)</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleAddBayPiece("hcs_retaining")}
                                  className="flex items-center justify-center gap-1 rounded border border-amber-500/40 bg-amber-500/10 px-2 py-1 text-[9.5px] font-bold text-amber-900 dark:text-amber-200 shadow-xs hover:bg-amber-500/20 transition-all cursor-pointer"
                                  title="Add a 1200mm high sub-grade Earth Retaining Panel (HCRW) to this bay"
                                >
                                  <Plus className="size-3 text-amber-600 dark:text-amber-400" />
                                  <span>+ Add Retaining (HCRW)</span>
                                </button>
                              </div>

                              {/* Stacked Pieces List */}
                              <div className="space-y-1 pt-1 max-h-48 overflow-y-auto pr-0.5">
                                {bayPieces.map((p, pIdx) => {
                                  const isRetaining =
                                    p.isRetaining ||
                                    p.type === "hcs_retaining" ||
                                    p.name.toLowerCase().includes("retaining");
                                  const isCoping =
                                    p.type === "coping_beam" ||
                                    p.name.toLowerCase().includes("coping");
                                  return (
                                    <div
                                      key={p.id || pIdx}
                                      className={cn(
                                        "flex items-center justify-between rounded border px-2 py-1 text-[9px] transition-colors",
                                        isRetaining
                                          ? "border-amber-500/40 bg-amber-500/10 text-amber-950 dark:text-amber-200"
                                          : isCoping
                                            ? "border-orange-500/40 bg-orange-500/10 text-orange-950 dark:text-orange-200"
                                            : "border-border bg-card text-foreground",
                                      )}
                                    >
                                      <div className="flex items-center gap-1.5 truncate mr-2">
                                        <span
                                          className={cn(
                                            "size-2 rounded-full shrink-0",
                                            isRetaining
                                              ? "bg-[#b45309]"
                                              : isCoping
                                                ? "bg-[#ea580c]"
                                                : "bg-[#64748b]",
                                          )}
                                        />
                                        <span className="font-bold truncate">
                                          {p.name || `Course #${pIdx + 1}`}
                                        </span>
                                        <span className="font-mono text-muted-foreground text-[8.5px]">
                                          ({p.height}×{p.thickness}mm)
                                        </span>
                                      </div>
                                      <button
                                        type="button"
                                        onClick={() => handleRemoveBayPiece(pIdx)}
                                        className="size-5 shrink-0 rounded flex items-center justify-center text-muted-foreground hover:bg-rose-500/20 hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer"
                                        title={`Remove ${p.name || "course"}`}
                                      >
                                        <Trash2 className="size-3" />
                                      </button>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          );
                        })()}
                    </div>
                  </div>
                </div>

                {/* Dynamic Sync Active Footer */}
                <div className="border-t border-border px-3.5 py-2.5 flex items-center justify-between shrink-0 bg-muted/20">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handleDeleteActivePiece()}
                    className="h-6 px-2 text-[10px] font-semibold text-red-500 border-red-200 hover:bg-red-50 hover:text-red-600 dark:border-red-900/50 dark:hover:bg-red-950/50 cursor-pointer gap-1"
                  >
                    <Trash2 className="size-2.5" /> Delete
                  </Button>
                  <div className="flex items-center gap-2">
                    <span className="hidden sm:flex items-center gap-1 text-[9.5px] font-bold text-emerald-600 dark:text-emerald-400">
                      <Check className="size-3" /> Live Synced
                    </span>
                    <Button
                      size="sm"
                      onClick={handleDoneEditing}
                      className="h-6 px-3 text-xs font-semibold cursor-pointer"
                    >
                      Done
                    </Button>
                  </div>
                </div>
              </div>
            );
          })()}

        {picks.length === 2 &&
          (() => {
            const [a, b] = picks as [Vec, Vec];
            return (
              <div className="absolute right-3 bottom-20 z-20 rounded bg-background/95 px-3 py-2 font-mono text-[11px] shadow-md">
                <b className="text-danger">
                  {Math.round(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]))} mm
                </b>{" "}
                · ΔX {Math.round(Math.abs(b[0] - a[0]))} · ΔY {Math.round(Math.abs(b[1] - a[1]))} ·
                ΔZ {Math.round(Math.abs(b[2] - a[2]))}
              </div>
            );
          })()}

        {hoveredRod && (
          <div className="absolute left-3 bottom-20 z-20 flex items-center gap-2.5 rounded-md border border-primary/40 bg-background/95 p-2.5 shadow-lg backdrop-blur">
            <ShapeSketch shape={rodShape(hoveredRod)} className="h-8 w-12 shrink-0" />
            <div className="text-xs">
              <div className="font-semibold text-primary">
                {hoveredRod.group} · {hoveredRod.mark ? `Mark ${hoveredRod.mark}` : ""} (
                {rodShape(hoveredRod)})
              </div>
              <div className="font-mono text-[11px] text-foreground">
                T{hoveredRod.dia} · {hoveredRod.desc || rodSet(hoveredRod)}
              </div>
            </div>
          </div>
        )}

        {isolatedShape && (
          <div className="absolute left-3 bottom-20 z-20 flex items-center gap-2 rounded-md bg-primary px-3 py-1.5 text-xs text-primary-foreground shadow-md">
            <span>
              Isolated: <b>{isolatedShape}</b> ({SHAPE_NAMES[isolatedShape] || isolatedShape})
            </span>
            <Button
              size="sm"
              variant="secondary"
              className="h-6 px-2 text-[10px]"
              onClick={() => setIsolatedShape(null)}
            >
              Show all
            </Button>
          </div>
        )}

        {/* Multi-select batch edit card moved to top-left control area */}

        <div className="absolute right-3 top-3 flex flex-wrap justify-end gap-1 z-10 max-w-[calc(100%-1.5rem)]">
          <Button
            size="sm"
            variant={isMultiSelectMode ? "default" : "outline"}
            className={cn(
              "text-xs font-semibold gap-1",
              isMultiSelectMode ? "bg-primary text-primary-foreground font-bold shadow-xs" : "",
            )}
            onClick={() => {
              setIsMultiSelectMode((m) => !m);
              if (!isMultiSelectMode && selectedBox && selectedBoxes.length === 0) {
                setSelectedBoxes([selectedBox]);
              }
            }}
            title="Toggle Multi-Select mode (or hold Shift / Ctrl key while clicking elements in 3D)"
          >
            <Layers3 className="size-3.5" />
            <span>Multi-Select{selectedBoxes.length > 0 ? ` (${selectedBoxes.length})` : ""}</span>
          </Button>
          <Button
            size="sm"
            variant={measuring ? "default" : "outline"}
            aria-pressed={measuring}
            onClick={() => {
              setMeasuring((m) => !m);
              setPicks([]);
            }}
          >
            <Ruler className="size-3.5 mr-1" /> {measuring ? "Pick 2" : "Measure"}
          </Button>
          <Button
            size="icon"
            variant="outline"
            aria-label="Focus and center view"
            title="Focus & Center 3D Model (Reset Pan)"
            onClick={() => setPan({ x: 0, y: 0 })}
          >
            <Focus className="size-4 text-primary" />
          </Button>
          <Button
            size="icon"
            variant="outline"
            aria-label="Zoom in"
            title="Deep Zoom In (Scroll up or click, up to 300x)"
            onClick={() => setZoom((z) => Math.min(300, z * 1.35))}
          >
            <Plus className="size-4" />
          </Button>
          <div
            className="flex items-center justify-center px-1.5 min-w-11 rounded border border-border/70 bg-background/85 text-[10px] font-mono font-bold text-muted-foreground select-none cursor-pointer hover:text-foreground hover:border-primary/50 transition-colors"
            title="Current Zoom Level. Click to cycle presets: 100% -> 200% -> 300% -> 600% -> 1000% -> 3000% -> Fit"
            onClick={() => {
              if (zoom < 1.2) setZoom(1.5);
              else if (zoom < 1.8) setZoom(2);
              else if (zoom < 2.5) setZoom(3);
              else if (zoom < 4.5) setZoom(6);
              else if (zoom < 8) setZoom(10);
              else if (zoom < 25) setZoom(30);
              else setZoom(1);
            }}
          >
            {Math.round(zoom * 100)}%
          </div>
          <Button
            size="icon"
            variant="outline"
            aria-label="Zoom out"
            title="Zoom Out (Scroll down or click)"
            onClick={() => setZoom((z) => Math.max(0.05, z / 1.35))}
          >
            <Minus className="size-4" />
          </Button>
          <Button
            size="icon"
            variant="outline"
            aria-label="Reset view"
            title="Reset Camera Angles and Zoom"
            onClick={() => reset(VIEWS.ISO)}
          >
            <RotateCcw className="size-4" />
          </Button>
          <Button
            size="icon"
            variant={isFullscreen ? "default" : "outline"}
            aria-label={isFullscreen ? "Exit Fullscreen" : "Fullscreen 3D View"}
            title={isFullscreen ? "Exit Fullscreen (Esc)" : "Full Screen 3D View"}
            onClick={() => setIsFullscreen((f) => !f)}
          >
            {isFullscreen ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
          </Button>
        </div>

        {/* Bottom Horizontal Pan & Navigation Control Bar */}
        <div className="absolute inset-x-2 bottom-2 z-10 flex flex-col gap-1 rounded-md border border-border/80 bg-background/95 p-1.5 shadow-md backdrop-blur">
          <div className="flex items-center justify-between gap-1.5">
            <div className="flex items-center gap-0.5 shrink-0">
              <Button
                size="icon"
                variant="ghost"
                className="h-5 w-5 text-muted-foreground hover:text-foreground"
                onClick={() => {
                  const firstBox = boxes.find((b) => b.item === 0) || boxes[0];
                  if (firstBox) centerOnBox(firstBox);
                  else setPan((p) => ({ ...p, x: -frame.w * 0.35 }));
                }}
                title="Jump to Start (First Bay / Start of Wall / First Unit)"
              >
                <ChevronsLeft className="size-3" />
              </Button>
              <Button
                size="icon"
                variant="ghost"
                className="h-5 w-5 text-muted-foreground hover:text-foreground"
                onClick={() => setPan((p) => ({ ...p, x: p.x - Math.max(vw * 0.25, 20) }))}
                title="Pan Left (Shift View Left smoothly at any zoom level)"
              >
                <ChevronLeft className="size-3" />
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="h-5 px-1.5 font-mono text-[8.5px] text-muted-foreground hover:text-foreground"
                onClick={() => {
                  if (selectedBox) centerOnBox(selectedBox);
                  else setPan({ x: 0, y: 0 });
                }}
                title="Center Selected Element or Entire Model"
              >
                Center
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="h-5 px-1 font-mono text-[8.5px] text-muted-foreground hover:text-foreground"
                onClick={() => {
                  setPan({ x: 0, y: 0 });
                  setZoom(1);
                }}
                title="Fit Entire Model into View (Zoom 100%)"
              >
                Fit All
              </Button>
              <Button
                size="icon"
                variant="ghost"
                className="h-5 w-5 text-muted-foreground hover:text-foreground"
                onClick={() => setPan((p) => ({ ...p, x: p.x + Math.max(vw * 0.25, 20) }))}
                title="Pan Right (Shift View Right smoothly at any zoom level)"
              >
                <ChevronRight className="size-3" />
              </Button>
              <Button
                size="icon"
                variant="ghost"
                className="h-5 w-5 text-primary hover:text-primary font-bold"
                onClick={() => {
                  const lastBox =
                    boxes
                      .slice()
                      .reverse()
                      .find((b) => b.item !== undefined) || boxes[boxes.length - 1];
                  if (lastBox) centerOnBox(lastBox);
                  else setPan((p) => ({ ...p, x: frame.w * 0.35 }));
                }}
                title="Jump to End / Last Added Element"
              >
                <ChevronsRight className="size-3" />
              </Button>
            </div>

            {/* Horizontal Scrollbar Slider */}
            <div className="flex flex-1 items-center gap-1.5 px-1 min-w-0">
              <span className="font-mono text-[8.5px] text-muted-foreground shrink-0 flex items-center gap-0.5">
                <MoveHorizontal className="size-2.5 text-primary" />
                <span className="hidden sm:inline">Pan:</span>
              </span>
              <input
                type="range"
                min={-Math.round(maxPanX)}
                max={Math.round(maxPanX)}
                step={10}
                value={Math.min(
                  Math.round(maxPanX),
                  Math.max(-Math.round(maxPanX), Math.round(pan.x)),
                )}
                onChange={(e) => setPan((p) => ({ ...p, x: Number(e.target.value) }))}
                className="h-1.5 w-full accent-primary cursor-pointer bg-muted rounded"
                title="Move scrollbar to inspect entire 3D run from start to last added element"
              />
            </div>

            {/* Coordinates & Info Tag */}
            <div className="font-mono text-[8.5px] text-muted-foreground shrink-0 hidden md:block">
              {label} mm · az {Math.round(cam.az)}° el {Math.round(cam.el)}°
              {note ? ` · ${note}` : ""}
            </div>
          </div>
        </div>
      </div>

      {!panelOpen ? (
        <div className="border-t border-border lg:border-l lg:border-t-0">
          <Rail label="Layers" side="right" bp="lg" onOpen={togglePanel} />
        </div>
      ) : (
        <div className="flex h-[480px] lg:h-[620px] flex-col border-t border-border lg:border-l lg:border-t-0 bg-card">
          {/* Sidebar Header & Tab Navigation */}
          <div className="border-b border-border p-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-bold text-foreground">
                <Layers3 className="size-4 text-primary" />
                <span>3D INSPECTOR</span>
              </div>
              <CollapseButton label="layers" side="right" onClick={togglePanel} />
            </div>

            {/* 4 Clean Navigation Tabs */}
            <div className="mt-2.5 grid grid-cols-4 gap-1 rounded bg-muted p-1 text-[10px] font-medium">
              <button
                onClick={() => setActiveTab("shapes")}
                className={cn(
                  "rounded py-1 transition-all",
                  activeTab === "shapes"
                    ? "bg-background font-semibold text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                Shapes
              </button>
              <button
                onClick={() => setActiveTab("elements")}
                className={cn(
                  "rounded py-1 transition-all",
                  activeTab === "elements"
                    ? "bg-background font-semibold text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                Parts ({groups.length})
              </button>
              <button
                onClick={() => setActiveTab("sets")}
                className={cn(
                  "rounded py-1 transition-all",
                  activeTab === "sets"
                    ? "bg-background font-semibold text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                Groups
              </button>
              <button
                onClick={() => setActiveTab("tools")}
                className={cn(
                  "rounded py-1 transition-all",
                  activeTab === "tools"
                    ? "bg-background font-semibold text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                Tools
              </button>
            </div>
          </div>

          {/* Tab 1: Rebar Shapes */}
          {activeTab === "shapes" && (
            <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-1">
                <input
                  type="text"
                  placeholder="Search shapes..."
                  value={searchShape}
                  onChange={(e) => setSearchShape(e.target.value)}
                  className="h-7 w-full rounded border border-border bg-background px-2 text-xs placeholder:text-muted-foreground/60 focus:border-primary focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-between font-mono text-[9px] text-muted-foreground">
                <div className="flex gap-2">
                  <button onClick={() => setOffShapes(new Set())} className="hover:text-primary">
                    Show all
                  </button>
                  <span>·</span>
                  <button
                    onClick={() => setOffShapes(new Set(shapes))}
                    className="hover:text-primary"
                  >
                    Hide all
                  </button>
                </div>
                {isolatedShape && (
                  <button
                    onClick={() => setIsolatedShape(null)}
                    className="font-semibold text-primary hover:underline"
                  >
                    Clear isolation
                  </button>
                )}
              </div>

              <div className="space-y-1.5">
                {filteredShapes.map((s) => {
                  const count = rods.filter((r) => rodShape(r) === s).length;
                  const isIsolated = isolatedShape === s;
                  const isOff = offShapes.has(s);
                  return (
                    <div
                      key={s}
                      className={cn(
                        "flex items-center justify-between gap-1.5 rounded border border-border p-1.5 text-xs transition-colors",
                        isIsolated
                          ? "border-primary bg-primary/10 shadow-sm"
                          : isOff
                            ? "opacity-50"
                            : "hover:border-border/80",
                      )}
                    >
                      <label className="flex flex-1 cursor-pointer items-center gap-2 min-w-0">
                        <input
                          type="checkbox"
                          checked={!isOff}
                          disabled={!layers.rebar}
                          onChange={() =>
                            setOffShapes((o) => {
                              const n = new Set(o);
                              if (n.has(s)) n.delete(s);
                              else n.add(s);
                              return n;
                            })
                          }
                          className="size-3.5 accent-primary"
                        />
                        <ShapeSketch shape={s} className="h-6 w-8 shrink-0" />
                        <div className="min-w-0 flex-1">
                          <div className="font-semibold truncate text-[11px]">{s}</div>
                          <div className="text-[9px] text-muted-foreground truncate">
                            {SHAPE_NAMES[s] || s}
                          </div>
                        </div>
                      </label>
                      <span className="font-mono text-[10px] text-muted-foreground">{count}</span>
                      <Button
                        size="sm"
                        variant={isIsolated ? "default" : "outline"}
                        className="h-6 px-1.5 text-[9px]"
                        onClick={() => setIsolatedShape(isIsolated ? null : s)}
                      >
                        {isIsolated ? "Active" : "Isolate"}
                      </Button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Tab 2: Elements / Parts */}
          {activeTab === "elements" && (
            <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
              <div className="flex items-center justify-between font-mono text-[9px] text-muted-foreground">
                <div className="flex gap-2">
                  <button onClick={() => setHidden(new Set())} className="hover:text-primary">
                    Show all
                  </button>
                  <span>·</span>
                  <button onClick={() => setHidden(new Set(groups))} className="hover:text-primary">
                    Hide all
                  </button>
                </div>
                {hidden.size > 0 && (
                  <button
                    onClick={() => setHidden(new Set())}
                    className="text-primary hover:underline"
                  >
                    Reset
                  </button>
                )}
              </div>

              <div className="space-y-1.5">
                {groups.map((g) => {
                  const isHidden = hidden.has(g);
                  const isOnlyOne = hidden.size === groups.length - 1 && !isHidden;
                  return (
                    <div
                      key={g}
                      className={cn(
                        "flex items-center justify-between gap-2 rounded border border-border p-2 text-xs transition-colors",
                        isOnlyOne ? "border-primary bg-primary/10" : isHidden ? "opacity-40" : "",
                      )}
                    >
                      <label className="flex flex-1 cursor-pointer items-center justify-between min-w-0">
                        <span className="truncate font-medium">{g}</span>
                        <input
                          type="checkbox"
                          checked={!isHidden}
                          onChange={() => toggle(g)}
                          className="size-4 accent-primary ml-2"
                        />
                      </label>
                      <Button
                        size="sm"
                        variant={isOnlyOne ? "default" : "outline"}
                        className="h-6 px-1.5 text-[9px]"
                        onClick={() => isolateElement(g)}
                      >
                        {isOnlyOne ? "Only" : "Isolate"}
                      </Button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Tab 3: Rebar Functional Groups */}
          {activeTab === "sets" && (
            <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
              <div className="flex items-center justify-between font-mono text-[9px] text-muted-foreground">
                <span>FUNCTIONAL REBAR SETS</span>
                <div className="flex gap-2">
                  <button onClick={() => setOffSets(new Set())} className="hover:text-primary">
                    All on
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                {sets.map((s) => {
                  const count = rods.filter((r) => rodSet(r) === s).length;
                  const isOff = offSets.has(s);
                  return (
                    <label
                      key={s}
                      className={cn(
                        "flex cursor-pointer items-center gap-2 rounded border border-border p-2 text-xs transition-opacity",
                        isOff && "opacity-40",
                      )}
                    >
                      <input
                        type="checkbox"
                        checked={!isOff}
                        disabled={!layers.rebar}
                        onChange={() =>
                          setOffSets((o) => {
                            const n = new Set(o);
                            if (n.has(s)) n.delete(s);
                            else n.add(s);
                            return n;
                          })
                        }
                        className="size-4 accent-primary"
                      />
                      <span
                        className="size-3 rounded-sm shrink-0"
                        style={{ background: SET_COLOR[s] }}
                      />
                      <span className="flex-1 truncate">{s}</span>
                      <span className="font-mono text-[10px] text-muted-foreground">{count}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          {/* Tab 4: Section Cut, Opacity & View Presets */}
          {activeTab === "tools" && (
            <div className="flex-1 overflow-y-auto p-3 space-y-4">
              <div>
                <div className="font-mono text-[9px] text-muted-foreground mb-1.5">
                  MODEL LAYERS
                </div>
                <div className="space-y-1.5">
                  {(Object.keys(layers) as (keyof typeof layers)[])
                    .filter((k) =>
                      k === "rebar" ? rods.length > 0 : boxes.some((b) => b.layer === k),
                    )
                    .map((k) => (
                      <label
                        key={k}
                        className="flex cursor-pointer items-center justify-between rounded border border-border p-2 text-xs"
                      >
                        <span>
                          {k === "concrete"
                            ? "Concrete"
                            : k === "rebar"
                              ? `Reinforcement (${rods.length} bars)`
                              : "Water level"}
                        </span>
                        <input
                          type="checkbox"
                          checked={layers[k]}
                          onChange={() => setLayers((p) => ({ ...p, [k]: !p[k] }))}
                          className="size-4 accent-primary"
                        />
                      </label>
                    ))}
                </div>
              </div>

              <div>
                <div className="font-mono text-[9px] text-muted-foreground mb-1.5">SECTION CUT</div>
                <div className="grid grid-cols-4 gap-1">
                  {(["", "x", "y", "z"] as const).map((a) => (
                    <Button
                      key={a || "off"}
                      size="sm"
                      variant={cutAxis === a ? "secondary" : "outline"}
                      onClick={() => setCutAxis(a)}
                    >
                      {a ? a.toUpperCase() : "Off"}
                    </Button>
                  ))}
                </div>
                {cutAxis && (
                  <label className="mt-2 block text-xs">
                    <span className="font-mono text-[9px] text-muted-foreground">
                      PLANE {cutAxis.toUpperCase()} = {Math.round(plane)} mm
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={cutAt}
                      onChange={(e) => setCutAt(Number(e.target.value))}
                      className="mt-1 w-full accent-primary"
                    />
                  </label>
                )}
              </div>

              <div>
                <label className="block text-xs">
                  <span className="font-mono text-[9px] text-muted-foreground">
                    CONCRETE OPACITY {Math.round(opacity * 100)}%
                  </span>
                  <input
                    type="range"
                    min={0.1}
                    max={1}
                    step={0.05}
                    value={opacity}
                    onChange={(e) => setOpacity(Number(e.target.value))}
                    className="mt-1 w-full accent-primary"
                  />
                </label>
                <label className="mt-2.5 flex cursor-pointer items-center justify-between text-xs">
                  <span>Origin axes</span>
                  <input
                    type="checkbox"
                    checked={axes}
                    onChange={() => setAxes((a) => !a)}
                    className="size-4 accent-primary"
                  />
                </label>
              </div>

              <div>
                <div className="font-mono text-[9px] text-muted-foreground mb-1.5">
                  VIEW PRESETS
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {(Object.keys(VIEWS) as (keyof typeof VIEWS)[]).map((v) => (
                    <Button
                      key={v}
                      size="sm"
                      variant={
                        cam.az === VIEWS[v].az && cam.el === VIEWS[v].el ? "secondary" : "outline"
                      }
                      onClick={() => reset(VIEWS[v])}
                    >
                      {v}
                    </Button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Free Sketch Penetrations & Live BBS Modal */}
      {activePieceInfo && (
        <ElementFreeSketchModal
          isOpen={sketchModalOpen}
          onClose={() => setSketchModalOpen(false)}
          element={{
            mark: activePieceInfo.mark,
            name: activePieceInfo.name,
            length: activePieceInfo.length,
            width: activePieceInfo.width || 125,
            height: activePieceInfo.height || 2400,
            thickness: activePieceInfo.thickness || 125,
            grade: activePieceInfo.grade,
            category:
              activePieceInfo.mark?.startsWith("PW") ||
              activePieceInfo.name?.toLowerCase().includes("wall")
                ? "Wall"
                : activePieceInfo.name?.toLowerCase().includes("footing")
                  ? "Footing"
                  : activePieceInfo.name?.toLowerCase().includes("col") ||
                      activePieceInfo.name?.toLowerCase().includes("post")
                    ? "Column"
                    : activePieceInfo.name?.toLowerCase().includes("drain")
                      ? "Drain Trough"
                      : "Slab",
          }}
          availableElements={availableElementsList}
          initialHoles={activePieceInfo.holes || []}
          initialCustomSpecs={activePieceInfo.customSpecs || []}
          initialTab={sketchModalTab}
          onApplyHoles={handleApplyHolesToActivePiece}
        />
      )}
    </div>
  );
}

/** Orthographic drawing view with hidden lines removed by painter fill, overall dimensions and (optionally) chain dimensions. */
type Grid = { axis: 0 | 1; at: number; label: string };
export function DrawingView({
  boxes,
  rods = [],
  view,
  title,
  chain = false,
  fill = false,
  grids = [],
  tags = [],
  rows = [],
}: {
  boxes: Box[];
  rods?: Rod[];
  view: "TOP" | "FRONT" | "RIGHT" | "ISO";
  title: string;
  chain?: boolean;
  fill?: boolean;
  grids?: Grid[];
  tags?: { x: number; y: number; text: string }[];
  rows?: number[];
}) {
  const polys = useMemo(
    () =>
      project(
        boxes.filter((b) => b.layer !== "water"),
        VIEWS[view],
      ),
    [boxes, view],
  );
  const f = bounds(polys),
    pad = Math.max(f.w, f.h) * 0.2,
    fs = Math.max(f.w, f.h) * 0.04;
  const cx = chain ? chainStops(polys, 0) : [],
    cy = chain ? chainStops(polys, 1, rows) : [];
  const tick = fs * 0.35;
  return (
    <figure className={cn("min-w-0", fill && "flex h-full flex-col")}>
      <svg
        viewBox={`${f.x - pad} ${f.y - pad * 0.5} ${f.w + 1.5 * pad} ${f.h + 1.5 * pad}`}
        className={fill ? "min-h-0 w-full flex-1" : "h-56 w-full"}
        role="img"
        aria-label={title}
      >
        <Faces polys={polys} outline />
        <Rods rods={rods} cam={VIEWS[view]} />
        {/* Orthographic Cutouts & Centerline Dimension Markings */}
        {boxes.flatMap((b) => {
          const bHoles: ElementHole[] = (b as any).holes || [];
          if (!bHoles || bHoles.length === 0) return [];

          const isHoriz =
            b.h <= 350 ||
            b.group.toLowerCase().includes("slab") ||
            b.group.toLowerCase().includes("cover");
          const isXWall = !isHoriz && b.w >= b.d;
          const pL = isHoriz ? b.w : isXWall ? b.w : b.d;
          const pH = isHoriz ? b.d : b.h;

          let origin: Vec = [b.x, b.y, b.z];
          let uVec: Vec = [1, 0, 0];
          let vVec: Vec = [0, 1, 0];

          if (isHoriz) {
            origin = [b.x, b.y, b.z + b.h + 0.5];
            uVec = [1, 0, 0];
            vVec = [0, 1, 0];
          } else if (isXWall) {
            origin = [b.x, b.y + b.d + 0.5, b.z];
            uVec = [1, 0, 0];
            vVec = [0, 0, 1];
          } else {
            origin = [b.x + b.w + 0.5, b.y, b.z];
            uVec = [0, 1, 0];
            vVec = [0, 0, 1];
          }

          return bHoles.map((h, hIdx) => {
            const dia = h.dia || 160;
            const rad = dia / 2;
            const hw = h.width || dia;
            const hh = h.height || dia;
            const cx = (h.x / (pL || 1000)) * (isHoriz ? b.w : isXWall ? b.w : b.d);
            const cy = (h.y / (pH || 1000)) * (isHoriz ? b.d : b.h);

            const c3d: Vec = [
              origin[0] + cx * uVec[0] + cy * vVec[0],
              origin[1] + cx * uVec[1] + cy * vVec[1],
              origin[2] + cx * uVec[2] + cy * vVec[2],
            ];

            const [scx, scy] = toScreen(c3d, VIEWS[view]);

            if (h.type === "circle") {
              const pts: [number, number][] = [];
              for (let s = 0; s < 20; s++) {
                const theta = (2 * Math.PI * s) / 20;
                const p: Vec = [
                  c3d[0] + rad * (Math.cos(theta) * uVec[0] + Math.sin(theta) * vVec[0]),
                  c3d[1] + rad * (Math.cos(theta) * uVec[1] + Math.sin(theta) * vVec[1]),
                  c3d[2] + rad * (Math.cos(theta) * uVec[2] + Math.sin(theta) * vVec[2]),
                ];
                pts.push(toScreen(p, VIEWS[view]));
              }
              const polyStr = pts.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");
              return (
                <g key={`dv-hole-${b.group}-${hIdx}`}>
                  <polygon points={polyStr} fill="#f1f5f9" stroke="#0f172a" strokeWidth={1.5} />
                  {/* Centerline Cross */}
                  <line
                    x1={scx - rad * 1.3}
                    y1={scy}
                    x2={scx + rad * 1.3}
                    y2={scy}
                    stroke="#64748b"
                    strokeWidth={0.7}
                    strokeDasharray="6 3 2 3"
                  />
                  <line
                    x1={scx}
                    y1={scy - rad * 1.3}
                    x2={scx}
                    y2={scy + rad * 1.3}
                    stroke="#64748b"
                    strokeWidth={0.7}
                    strokeDasharray="6 3 2 3"
                  />
                  <text
                    x={scx}
                    y={scy - rad - 4}
                    fontSize={fs * 0.75}
                    textAnchor="middle"
                    fill="#0f172a"
                    fontWeight="bold"
                  >
                    Ø{dia}
                  </text>
                </g>
              );
            } else {
              const wHalf = hw / 2;
              const hHalf = hh / 2;
              const corners3D: Vec[] = [
                [
                  c3d[0] - wHalf * uVec[0] - hHalf * vVec[0],
                  c3d[1] - wHalf * uVec[1] - hHalf * vVec[1],
                  c3d[2] - wHalf * uVec[2] - hHalf * vVec[2],
                ],
                [
                  c3d[0] + wHalf * uVec[0] - hHalf * vVec[0],
                  c3d[1] + wHalf * uVec[1] - hHalf * vVec[1],
                  c3d[2] + wHalf * uVec[2] - hHalf * vVec[2],
                ],
                [
                  c3d[0] + wHalf * uVec[0] + hHalf * vVec[0],
                  c3d[1] + wHalf * uVec[1] + hHalf * vVec[1],
                  c3d[2] + wHalf * uVec[2] + hHalf * vVec[2],
                ],
                [
                  c3d[0] - wHalf * uVec[0] + hHalf * vVec[0],
                  c3d[1] - wHalf * uVec[1] + hHalf * vVec[1],
                  c3d[2] - wHalf * uVec[2] + hHalf * vVec[2],
                ],
              ];
              const scrPts = corners3D.map((p) => toScreen(p, VIEWS[view]));
              const polyStr = scrPts.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");
              return (
                <g key={`dv-hole-${b.group}-${hIdx}`}>
                  <polygon points={polyStr} fill="#f1f5f9" stroke="#0f172a" strokeWidth={1.5} />
                  <text
                    x={scx}
                    y={scy - hHalf - 4}
                    fontSize={fs * 0.75}
                    textAnchor="middle"
                    fill="#0f172a"
                    fontWeight="bold"
                  >
                    {hw}×{hh}
                  </text>
                </g>
              );
            }
          });
        })}
        {grids.map((g) => {
          const r0 = fs * 0.9,
            [x1, y1, x2, y2] =
              g.axis === 0
                ? [g.at, f.y - pad * 0.35, g.at, f.y + f.h + pad * 0.1]
                : [f.x - pad * 0.1, g.at, f.x + f.w + pad * 0.35, g.at];
          const [bx, by] = g.axis === 0 ? [x1, y1 - r0] : [x2 + r0, y2];
          return (
            <g key={g.label + g.at} stroke="var(--muted-foreground)" fill="none">
              <line
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                strokeDasharray="12 4 2 4"
                strokeWidth={0.6}
                vectorEffect="non-scaling-stroke"
              />
              <circle cx={bx} cy={by} r={r0} strokeWidth={0.8} vectorEffect="non-scaling-stroke" />
              <text
                x={bx}
                y={by}
                fontSize={fs * 1.1}
                textAnchor="middle"
                dominantBaseline="central"
                fill="var(--foreground)"
                stroke="none"
                fontFamily="sans-serif"
              >
                {g.label}
              </text>
            </g>
          );
        })}
        {tags.map((t) => (
          <text
            key={t.text}
            x={t.x}
            y={t.y}
            fontSize={fs * 0.9}
            textAnchor="middle"
            dominantBaseline="central"
            fill="var(--foreground)"
            fontFamily="sans-serif"
            transform={
              Math.abs(t.x - f.x) < f.w * 0.1 || Math.abs(t.x - f.x - f.w) < f.w * 0.1
                ? `rotate(-90 ${t.x} ${t.y})`
                : undefined
            }
          >
            {t.text}
          </text>
        ))}
        <g
          stroke="var(--foreground)"
          strokeWidth={0.8}
          fill="var(--foreground)"
          fontSize={fs}
          fontFamily="monospace"
        >
          {cx.length > 2 && (
            <g>
              <line
                x1={cx[0]}
                y1={f.y + f.h + pad * 0.3}
                x2={cx[cx.length - 1]}
                y2={f.y + f.h + pad * 0.3}
                vectorEffect="non-scaling-stroke"
              />
              {cx.map((x) => (
                <line
                  key={x}
                  x1={x - tick}
                  y1={f.y + f.h + pad * 0.3 + tick}
                  x2={x + tick}
                  y2={f.y + f.h + pad * 0.3 - tick}
                  vectorEffect="non-scaling-stroke"
                />
              ))}
              {cx.slice(1).map((x, k) => (
                <text
                  key={x}
                  x={(x + cx[k]!) / 2}
                  y={f.y + f.h + pad * 0.3 - tick * 1.4}
                  textAnchor="middle"
                  stroke="none"
                >
                  {Math.round(x - cx[k]!)}
                </text>
              ))}
            </g>
          )}
          <line
            x1={f.x}
            y1={f.y + f.h + pad * 0.62}
            x2={f.x + f.w}
            y2={f.y + f.h + pad * 0.62}
            vectorEffect="non-scaling-stroke"
          />
          <text
            x={f.x + f.w / 2}
            y={f.y + f.h + pad * 0.62 - tick * 1.4}
            textAnchor="middle"
            stroke="none"
          >
            {Math.round(f.w)}
          </text>
          {cy.length > 2 && (
            <g>
              <line
                x1={f.x - pad * 0.3}
                y1={cy[0]}
                x2={f.x - pad * 0.3}
                y2={cy[cy.length - 1]}
                vectorEffect="non-scaling-stroke"
              />
              {cy.map((y) => (
                <line
                  key={y}
                  x1={f.x - pad * 0.3 - tick}
                  y1={y + tick}
                  x2={f.x - pad * 0.3 + tick}
                  y2={y - tick}
                  vectorEffect="non-scaling-stroke"
                />
              ))}
              {cy.slice(1).map((y, k) => {
                const ty = (y + cy[k]!) / 2,
                  tx = f.x - pad * 0.3 - tick * 1.4;
                return (
                  <text
                    key={y}
                    x={tx}
                    y={ty}
                    textAnchor="middle"
                    stroke="none"
                    transform={`rotate(-90 ${tx} ${ty})`}
                  >
                    {Math.round(y - cy[k]!)}
                  </text>
                );
              })}
            </g>
          )}
          <line
            x1={f.x - pad * 0.62}
            y1={f.y}
            x2={f.x - pad * 0.62}
            y2={f.y + f.h}
            vectorEffect="non-scaling-stroke"
          />
          <text
            x={f.x - pad * 0.62 - tick * 1.4}
            y={f.y + f.h / 2}
            textAnchor="middle"
            stroke="none"
            transform={`rotate(-90 ${f.x - pad * 0.62 - tick * 1.4} ${f.y + f.h / 2})`}
          >
            {Math.round(f.h)}
          </text>
        </g>
      </svg>
      {title && (
        <figcaption className="text-center font-mono text-[10px] font-bold">{title}</figcaption>
      )}
    </figure>
  );
}

/** Static ISO render of a product's concrete, used as the catalog image. */
export function ModelThumb({
  boxes,
  productKey,
  className,
}: {
  boxes: Box[];
  productKey?: string;
  className?: string;
}) {
  const polys = useMemo(
    () =>
      project(
        boxes.filter((b) => b.layer === "concrete"),
        VIEWS.ISO,
      ),
    [boxes],
  );
  const f = bounds(polys),
    pad = Math.max(f.w, f.h) * 0.06;
  return (
    <svg
      viewBox={`${f.x - pad} ${f.y - pad} ${f.w + 2 * pad} ${f.h + 2 * pad}`}
      className={className}
      aria-hidden="true"
    >
      <Faces polys={polys} opacity={0.95} productKey={productKey} isThumb={true} />
    </svg>
  );
}

export function download(name: string, content: string | Uint8Array, type: string) {
  const url = URL.createObjectURL(new Blob([content as BlobPart], { type }));
  Object.assign(document.createElement("a"), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export const toCsv = (rows: (string | number)[][]) =>
  rows
    .map((r) =>
      r.map((v) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : v)).join(","),
    )
    .join("\n");
