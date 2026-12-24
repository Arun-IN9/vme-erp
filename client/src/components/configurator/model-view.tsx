import { useMemo, useRef, useState } from "react";
import {
  Box as BoxIcon,
  Check,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Edit3,
  Layers3,
  Minus,
  MoveHorizontal,
  Plus,
  RotateCcw,
  Ruler,
  Sliders,
  X,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { CollapseButton, Rail, usePanel } from "@/components/collapsible";
import { cn } from "@/lib/utils";
import { REBAR_SETS, rodSet, rodShape, type Box, type Inputs, type RebarSet, type Rod } from "@/lib/engine";
import { ShapeSketch } from "@/components/drawing-sheets";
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
};

export function getPieceDimensionInfo(
  box: Box,
  inputs?: Inputs,
  productKey?: string,
  boxes: Box[] = []
): PieceDimensionInfo {
  const relatedBoxes = boxes.filter(
    b => b.group === box.group && (box.item === undefined || b.item === box.item)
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
          return {
            mark: piece.mark || `UD-${String((box.item ?? 0) + 1).padStart(2, "0")}`,
            name: isCustom ? "Customized U-Drain Unit" : "Standard Modular U-Trough",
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
            hasCover: piece.hasCover,
            grade: currentGrade,
          };
        }
      } catch {}
    }
    return {
      mark: box.item !== undefined ? `Unit #${box.item + 1}` : "Standard U-Drain Run",
      name: "Precast Concrete U-Drain Channel",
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
          const isFooting = box.group.toLowerCase().includes("footing") || box.group.startsWith("PF-");
          const isPost = box.group.toLowerCase().includes("post") || box.group.toLowerCase().includes("col");
          const isRetaining = box.group.toLowerCase().includes("retaining") || box.group.includes("RW");
          const isCoping = box.group.toLowerCase().includes("coping") || box.group.includes("CW");

          const bayIndex = isFooting || isPost ? Math.min(bays.length - 1, itemNum) : Math.min(bays.length - 1, Math.floor(itemNum / 20));
          const pieceIndex = itemNum % 20;

          const bay = bays[bayIndex] || bays[0]!;
          let len = bay.length || 6820;
          let h = Number(inputs?.["height"]) || 2400;
          let t = Number(inputs?.["thickness"]) || 120;
          let isCustomPiece = !!box.isCustom || (bay.angle !== undefined && bay.angle !== 0) || (bay.groundDelta !== undefined && bay.groundDelta !== 0);

          if (isFooting) {
            len = bay.footing?.length || 2500;
            t = bay.footing?.width || 1250;
            h = bay.footing?.socketDepth || 500;
          } else if (isPost) {
            len = bay.post?.width || 250;
            t = bay.post?.depth || 350;
          } else {
            const bayPieces = bay.pieces || [];
            const piece = bayPieces[pieceIndex] || bayPieces.find((p: any) =>
              box.group.toLowerCase().includes(p.name?.toLowerCase() || "") ||
              (isRetaining && p.isRetaining)
            ) || bayPieces[0];
            if (piece) {
              len = piece.width || bay.length || 6820;
              h = piece.height || 1200;
              t = piece.thickness || (piece.isRetaining ? 150 : 120);
              isCustomPiece = isCustomPiece || !!piece.isCustom || piece.type === "custom_slab" || (piece.name && piece.name.toLowerCase().includes("custom"));
            }
          }

          return {
            mark: isFooting ? `Footing PF-${String(bayIndex + 1).padStart(2, "0")}` : isPost ? `Column Post #${bayIndex + 1}` : `Bay #${bayIndex + 1} · ${box.group.replace(/^Bay-\d+-/, "")}`,
            name: isFooting
              ? "Precast Pocket Footing"
              : isPost
              ? "Precast H-Column Post"
              : isRetaining
              ? "Precast Retaining Panel (HCRW)"
              : isCoping
              ? "Precast Coping Cap Beam"
              : isCustomPiece
              ? "Customized Wall Panel"
              : "Prestressed HCS Wall Panel",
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
  if (productKey === "tank" || box.group === "Cover Slab" || box.group === "SS-02" || box.group === "SS-01" || box.group === "Tank" || box.group.startsWith("PW-")) {
    if (box.group === "Cover Slab") {
      mark = "Cover Slab";
      name = "Precast Cover Slab";
    } else if (box.group === "SS-02") {
      mark = "SS-02";
      name = "SS-02 Roof Slab";
    } else if (box.group === "SS-01") {
      mark = `SS-01${box.item ? ` #${box.item}` : ""}`;
      name = "Precast Manhole Cover Slab";
    } else if (box.group === "Tank") {
      mark = "TK-BODY-01";
      name = "Monolithic Precast Tank Base";
      const minX = Math.min(...relatedBoxes.map(b => b.x));
      const maxX = Math.max(...relatedBoxes.map(b => b.x + b.w));
      const minY = Math.min(...relatedBoxes.map(b => b.y));
      const maxY = Math.max(...relatedBoxes.map(b => b.y + b.d));
      const minZ = Math.min(...relatedBoxes.map(b => b.z));
      const maxZ = Math.max(...relatedBoxes.map(b => b.z + b.h));
      return {
        mark,
        name,
        group: box.group,
        item: 1,
        length: Math.round(maxX - minX),
        width: Math.round(maxY - minY),
        height: Math.round(maxZ - minZ),
        thickness: 100,
        volumeM3: totalVolumeM3,
        weightTonnes,
        isCustom: false,
        grade: currentGrade,
      };
    } else if (box.group === "Base slab") {
      mark = "Base Slab";
      name = "Cast In-Situ Base Slab";
    } else if (box.group.startsWith("PW-PART")) {
      mark = box.group;
      name = "Partition Wall Panel";
    } else if (box.group.startsWith("PW-")) {
      mark = box.group;
      name = "Precast Wall Panel";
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
        const strokeWidth = (isHov ? 2.5 : isIso && isolatedShape ? 2.0 : 1.2) * rod.dia;
        const opacity = isolatedShape && !isIso ? 0.12 : 1;
        return (
          <polyline
            key={k}
            stroke={stroke}
            strokeWidth={strokeWidth}
            strokeOpacity={opacity}
            points={rod.pts.map(p => `${dot(p, r)},${-dot(p, u)}`).join(" ")}
            className={cn(onHover && "cursor-pointer", "transition-opacity")}
            onPointerEnter={() => onHover?.(rod)}
            onPointerLeave={() => onHover?.(null)}
          />
        );
      })}
    </g>
  );
}

function Faces({
  polys,
  opacity = 1,
  outline = false,
  hoveredBox = null,
  selectedBox = null,
  onHoverBox,
  onSelectBox,
}: {
  polys: Poly[];
  opacity?: number;
  outline?: boolean;
  hoveredBox?: Box | null;
  selectedBox?: Box | null;
  onHoverBox?: (b: Box | null) => void;
  onSelectBox?: (b: Box | null) => void;
}) {
  const edges = useMemo(() => (outline ? visibleEdges(polys) : []), [polys, outline]);

  if (outline)
    return (
      <>
        {polys.map((p, k) =>
          p.box.layer === "water" ? null : (
            <g key={k}>
              <polygon
                points={p.pts.map(q => q.join(",")).join(" ")}
                fill={
                  p.box.cut
                    ? "color-mix(in oklch, var(--muted-foreground) 22%, var(--card))"
                    : "var(--card)"
                }
                stroke="none"
              />
              <path
                d={edges[k]!.map(([a, b]) => `M${a[0]} ${a[1]}L${b[0]} ${b[1]}`).join("")}
                stroke="var(--foreground)"
                strokeOpacity={0.85}
                strokeWidth={1.2}
                vectorEffect="non-scaling-stroke"
                fill="none"
              />
            </g>
          )
        )}
      </>
    );

  return (
    <>
      {polys.map((p, k) => {
        const pts = p.pts.map(q => q.join(",")).join(" ");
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
          selectedBox &&
          (isTankBody && selectedBox.group === "Tank"
            ? true
            : p.box === selectedBox ||
              (p.box.group === selectedBox.group &&
                p.box.item !== undefined &&
                p.box.item === selectedBox.item));

        const isHovered =
          !isSelected &&
          hoveredBox &&
          (isTankBody && hoveredBox.group === "Tank"
            ? true
            : p.box === hoveredBox ||
              (p.box.group === hoveredBox.group &&
                p.box.item !== undefined &&
                p.box.item === hoveredBox.item));

        let fillColor = outline
          ? "var(--card)"
          : p.box.cut
          ? "color-mix(in oklch, var(--danger) 35%, var(--card))"
          : p.box.isCustom
          ? `color-mix(in oklch, #0284c7 ${Math.round(p.shade * 80 + 20)}%, var(--card))`
          : `color-mix(in oklch, var(--primary) ${Math.round(p.shade * 100)}%, var(--card))`;

        if (isSelected) {
          fillColor = p.box.isCustom
            ? `color-mix(in oklch, #0284c7 ${Math.min(95, Math.round(p.shade * 80) + 40)}%, var(--card))`
            : `color-mix(in oklch, var(--primary) ${Math.min(
                90,
                Math.round(p.shade * 100) + 35
              )}%, var(--card))`;
        } else if (isHovered) {
          fillColor = p.box.isCustom
            ? `color-mix(in oklch, #0284c7 ${Math.min(85, Math.round(p.shade * 80) + 30)}%, var(--card))`
            : `color-mix(in oklch, var(--primary) ${Math.min(
                75,
                Math.round(p.shade * 100) + 20
              )}%, var(--card))`;
        }

        const strokeColor = isSelected
          ? (p.box.isCustom ? "#0284c7" : "var(--primary)")
          : isHovered
          ? (p.box.isCustom ? "#38bdf8" : "var(--primary)")
          : p.box.isCustom
          ? "#38bdf8"
          : outline
          ? "var(--foreground)"
          : "var(--foreground)";

        const strokeWidth = isSelected ? 2.5 : isHovered ? 1.8 : outline ? 1.2 : 1;
        const strokeOpacity = isSelected ? 1 : isHovered ? 0.9 : outline ? 0.85 : 0.45;
        const fillOpacity = outline ? 1 : isSelected ? Math.min(1, opacity + 0.35) : opacity;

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
            onPointerEnter={() => onHoverBox?.(p.box)}
            onPointerLeave={() => onHoverBox?.(null)}
            onClick={e => {
              e.stopPropagation();
              onSelectBox?.(p.box);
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
  productKey,
}: {
  boxes: Box[];
  rods: Rod[];
  note?: string | undefined;
  label: string;
  className?: string;
  inputs?: Inputs;
  onChange?: (newInputs: Inputs) => void;
  productKey?: string;
}) {
  const [cam, setCam] = useState<Camera>(VIEWS.ISO);
  const [zoom, setZoom] = useState(1),
    [pan, setPan] = useState({ x: 0, y: 0 });
  const [layers, setLayers] = useState({ concrete: true, rebar: true, water: true });
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [offSets, setOffSets] = useState<Set<RebarSet>>(new Set(["Lifting bars"]));
  const [offShapes, setOffShapes] = useState<Set<string>>(new Set());
  const [isolatedShape, setIsolatedShape] = useState<string | null>(null);
  const [hoveredRod, setHoveredRod] = useState<Rod | null>(null);
  const [activeTab, setActiveTab] = useState<"shapes" | "elements" | "sets" | "tools">("shapes");
  const [searchShape, setSearchShape] = useState("");

  // Touch & Piece Selection State
  const [hoveredBox, setHoveredBox] = useState<Box | null>(null);
  const [selectedBox, setSelectedBox] = useState<Box | null>(null);
  const [editorOpen, setEditorOpen] = useState<boolean>(false);
  const pointerDownRef = useRef<{ x: number; y: number; time: number } | null>(null);

  const sets = useMemo(() => REBAR_SETS.filter(s => rods.some(r => rodSet(r) === s)), [rods]);
  const shapes = useMemo(() => [...new Set(rods.map(r => rodShape(r)))], [rods]);
  const [opacity, setOpacity] = useState(0.4),
    [axes, setAxes] = useState(true);
  const [panelOpen, togglePanel] = usePanel("precast:layers");
  const [cutAxis, setCutAxis] = useState<"" | "x" | "y" | "z">(""),
    [cutAt, setCutAt] = useState(50);
  const [measuring, setMeasuring] = useState(false),
    [picks, setPicks] = useState<Vec[]>([]);
  const drag = useRef<{ x: number; y: number; shift: boolean } | null>(null);
  const groups = useMemo(
    () => [...new Set(boxes.filter(b => b.layer !== "water").map(b => b.group))],
    [boxes]
  );
  const extent = useMemo(() => {
    const c = boxes.filter(b => b.layer === "concrete");
    const targetBoxes = c.length > 0 ? c : boxes;
    
    let minX = Infinity, maxX = -Infinity;
    let minY = Infinity, maxY = -Infinity;
    let minZ = Infinity, maxZ = -Infinity;

    targetBoxes.forEach(b => {
      if (b.corners && b.corners.length > 0) {
        b.corners.forEach(p => {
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
      minX = 0; maxX = 1000;
      minY = 0; maxY = 1000;
      minZ = 0; maxZ = 1000;
    }

    return {
      x: [minX, maxX] as const,
      y: [minY, maxY] as const,
      z: [minZ, maxZ] as const,
    };
  }, [boxes]);
  const plane = cutAxis
    ? extent[cutAxis][0] + ((extent[cutAxis][1] - extent[cutAxis][0]) * cutAt) / 100
    : 0;
  const shown = useMemo(
    () => (cutAxis ? boxes.map(b => clip(b, cutAxis, -Infinity, plane)).filter((b): b is Box => !!b) : boxes),
    [boxes, cutAxis, plane]
  );
  const shownRods = useMemo(
    () =>
      cutAxis
        ? rods.filter(r => inRange(r, ({ x: 0, y: 1, z: 2 } as const)[cutAxis], -Infinity, plane))
        : rods,
    [rods, cutAxis, plane]
  );
  const frame = useMemo(() => bounds(project(boxes, cam)), [boxes, cam]);
  const all = useMemo(() => project(shown, cam), [shown, cam]);
  const corners = useMemo(
    () =>
      shown
        .filter(b => b.layer === "concrete" && !hidden.has(b.group))
        .flatMap(b =>
          b.corners && b.corners.length > 0
            ? b.corners
            : [0, 1].flatMap(i =>
                [0, 1].flatMap(j => [0, 1].map(k => [b.x + i * b.w, b.y + j * b.d, b.z + k * b.h] as Vec))
              )
        ),
    [shown, hidden]
  );
  const polys = all.filter(p => layers[p.box.layer] && !hidden.has(p.box.group));
  const pad = Math.max(frame.w, frame.h) * 0.08,
    vw = (frame.w + 2 * pad) / zoom,
    vh = (frame.h + 2 * pad) / zoom;
  const vb = [frame.x + frame.w / 2 - vw / 2 + pan.x, frame.y + frame.h / 2 - vh / 2 + pan.y, vw, vh];
  const { r, u } = basis(cam),
    axisLen = Math.max(frame.w, frame.h) * 0.12;
  const axis = (v: Vec) => [dot(v, r) * axisLen, -dot(v, u) * axisLen];
  const reset = (c: Camera) => {
    setCam(c);
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setIsolatedShape(null);
  };

  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!drag.current) return;
    const dx = e.clientX - drag.current.x,
      dy = e.clientY - drag.current.y,
      scale = vw / e.currentTarget.clientWidth;
    drag.current = { ...drag.current, x: e.clientX, y: e.clientY };
    if (drag.current.shift) setPan(p => ({ x: p.x - dx * scale, y: p.y - dy * scale }));
    else setCam(c => ({ az: (c.az - dx * 0.5 + 360) % 360, el: Math.min(90, Math.max(0, c.el + dy * 0.5)) }));
  };

  const toggle = (g: string) =>
    setHidden(s => {
      const n = new Set(s);
      if (n.has(g)) n.delete(g);
      else n.add(g);
      return n;
    });

  const isolateElement = (g: string) => {
    if (hidden.size === groups.length - 1 && !hidden.has(g)) {
      setHidden(new Set());
    } else {
      setHidden(new Set(groups.filter(item => item !== g)));
    }
  };

  const activeOpacity = isolatedShape ? 0.12 : opacity;
  const filteredRods = shownRods.filter(
    r => !hidden.has(r.group) && !offSets.has(rodSet(r)) && !offShapes.has(rodShape(r))
  );

  const filteredShapes = useMemo(() => {
    if (!searchShape.trim()) return shapes;
    const q = searchShape.toLowerCase();
    return shapes.filter(
      s => s.toLowerCase().includes(q) || (SHAPE_NAMES[s] || "").toLowerCase().includes(q)
    );
  }, [shapes, searchShape]);

  const maxPanX = useMemo(() => {
    return Math.max(frame.w * 0.9, 1000) / Math.max(0.4, zoom);
  }, [frame.w, zoom]);

  // Dimension details for active touched or selected piece
  const activeBoxForHud = productKey === "tank" ? null : (selectedBox || hoveredBox);
  const activePieceInfo = useMemo(() => {
    if (!activeBoxForHud || productKey === "tank") return null;
    return getPieceDimensionInfo(activeBoxForHud, inputs, productKey, boxes);
  }, [activeBoxForHud, inputs, productKey, boxes]);

  // Handle piece dimension dynamic edit
  const handleUpdateActivePiece = (patch: {
    length?: number;
    width?: number;
    height?: number;
    wallT?: number;
    baseT?: number;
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
              0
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
            const isFooting = activeBoxForHud.group.toLowerCase().includes("footing") || activeBoxForHud.group.startsWith("PF-");
            const isPost = activeBoxForHud.group.toLowerCase().includes("post") || activeBoxForHud.group.toLowerCase().includes("col");

            const bayIndex = isFooting || isPost ? Math.min(bays.length - 1, itemNum) : Math.min(bays.length - 1, Math.floor(itemNum / 20));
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
            } else if (isPost && updatedBay.post) {
              updatedBay.post = {
                ...updatedBay.post,
                ...(patch.length !== undefined ? { width: patch.length } : {}),
                ...(patch.width !== undefined ? { depth: patch.width } : {}),
              };
            } else {
              const currentPieces = updatedBay.pieces && updatedBay.pieces.length > 0
                ? updatedBay.pieces
                : [
                    { id: `p-${Date.now()}-1`, type: "hcs_retaining" as const, name: "HCS Retaining (HCRW)", width: curBay.length, height: 1200, thickness: 150, grade: "M40", isRetaining: true },
                    { id: `p-${Date.now()}-2`, type: "hcs_wall" as const, name: "HCS Wall Panel", width: curBay.length, height: 1200, thickness: 120, grade: "M40", isRetaining: false },
                    { id: `p-${Date.now()}-3`, type: "coping_beam" as const, name: "Coping Cap Beam", width: curBay.length, height: 150, thickness: 300, grade: "M30", isRetaining: false },
                  ];

              const targetIdx = pieceIndex < currentPieces.length ? pieceIndex : 0;
              const updatedPieces = currentPieces.map((p: any, pIdx: number) => {
                if (pIdx === targetIdx || activeBoxForHud.group.toLowerCase().includes(p.name?.toLowerCase() || "")) {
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

            const updatedBays = [...bays];
            updatedBays[bayIndex] = updatedBay;
            const totalLen = updatedBays.reduce(
              (s: number, b: any) => s + (Number(b.length) || 6820),
              0
            );
            onChange({
              ...inputs,
              baysConfig: JSON.stringify(updatedBays),
              length: totalLen,
              spacing: updatedBays[0]?.length || 6820,
              ...(patch.grade !== undefined ? { grade: patch.grade } : {}),
            });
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
      ...(patch.coverT !== undefined ? { roofT: patch.coverT } : {}),
      ...(patch.grade !== undefined ? { grade: patch.grade } : {}),
    });
  };

  return (
    <div
      className={cn(
        "grid min-h-[500px] h-full overflow-hidden rounded-md border border-border bg-card",
        panelOpen ? "lg:grid-cols-[minmax(0,1fr)_310px]" : "lg:grid-cols-[minmax(0,1fr)_44px]",
        className
      )}
    >
      <div className="relative h-full min-h-[460px] bg-muted/30">
        <div className="absolute inset-0 opacity-50 [background-image:linear-gradient(var(--border)_1px,transparent_1px),linear-gradient(90deg,var(--border)_1px,transparent_1px)] [background-size:32px_32px]" />

        {/* Top Floating Control Bar */}
        <div className="absolute left-3 top-3 z-10 flex flex-wrap items-center gap-2">
          {shapes.length > 0 && (
            <div className="flex items-center gap-1.5 rounded-md border border-border bg-background/90 px-2 py-1 shadow-sm backdrop-blur">
              <span className="font-mono text-[10px] text-muted-foreground">Shape:</span>
              <select
                value={isolatedShape || ""}
                onChange={e => setIsolatedShape(e.target.value || null)}
                className="h-6 rounded bg-muted px-1.5 font-mono text-[11px] text-foreground outline-none cursor-pointer focus:ring-1 focus:ring-primary"
              >
                <option value="">All Rebar Shapes ({rods.length} bars)</option>
                {shapes.map(s => (
                  <option key={s} value={s}>
                    {s} · {SHAPE_NAMES[s] || s} ({rods.filter(r => rodShape(r) === s).length})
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
                  hidden.size === groups.length - 1 ? groups.find(g => !hidden.has(g)) || "" : ""
                }
                onChange={e => {
                  if (!e.target.value) setHidden(new Set());
                  else isolateElement(e.target.value);
                }}
                className="h-6 rounded bg-muted px-1.5 font-mono text-[11px] text-foreground outline-none cursor-pointer focus:ring-1 focus:ring-primary"
              >
                <option value="">All Elements ({groups.length})</option>
                {groups.map(g => (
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
        </div>

        {/* 3D SVG Canvas */}
        <svg
          role="img"
          aria-label={`3D model, ${label}`}
          viewBox={vb.join(" ")}
          className="relative h-full w-full cursor-grab touch-none select-none active:cursor-grabbing"
          onPointerDown={e => {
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
                .map(c => {
                  const [sx, sy] = toScreen(c, cam);
                  return { c, d: Math.hypot(sx - q.x, sy - q.y) };
                })
                .sort((a, b) => a.d - b.d)[0];
              if (best && best.d < vw * 0.03)
                setPicks(p => (p.length >= 2 ? [best.c] : [...p, best.c]));
              return;
            }
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = { x: e.clientX, y: e.clientY, shift: e.shiftKey };
          }}
          onPointerMove={onMove}
          onPointerUp={() => {
            drag.current = null;
            pointerDownRef.current = null;
          }}
          onPointerCancel={() => {
            drag.current = null;
            pointerDownRef.current = null;
          }}
          onWheel={e => {
            if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
              const dx = e.deltaX || e.deltaY;
              setPan(p => ({ ...p, x: p.x + dx * (vw / 600) }));
            } else if (e.ctrlKey || e.metaKey) {
              const factor = e.deltaY < 0 ? 1.15 : 0.85;
              setZoom(z => Math.max(0.2, Math.min(8, z * factor)));
            }
          }}
        >
          <Faces
            polys={polys}
            opacity={activeOpacity}
            hoveredBox={productKey === "tank" ? null : hoveredBox}
            selectedBox={selectedBox}
            onHoverBox={box => {
              if (productKey !== "tank") setHoveredBox(box);
            }}
            onSelectBox={box => {
              setSelectedBox(box);
              if (box && inputs && onChange && productKey !== "tank") {
                setEditorOpen(true);
              }
            }}
          />
          {layers.rebar && (
            <Rods
              rods={filteredRods}
              cam={cam}
              hovered={hoveredRod}
              onHover={setHoveredRod}
              isolatedShape={isolatedShape}
            />
          )}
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

        {/* Live Touch / Hover Dimension HUD Badge */}
        {activePieceInfo && !editorOpen && productKey !== "tank" && (
          <div className="absolute left-3 bottom-14 z-20 flex flex-col gap-1 rounded-xl border border-primary/40 bg-background/95 p-3 shadow-xl backdrop-blur-md max-w-xs sm:max-w-sm transition-all duration-150 animate-in fade-in slide-in-from-bottom-2">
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
                      : "bg-primary/10 text-primary"
                  )}
                >
                  {activePieceInfo.isCustom ? "Custom" : "Standard"}
                </span>
              </div>
              <div className="flex items-center gap-1">
                {inputs && onChange && (
                  <Button
                    size="sm"
                    variant="default"
                    className="h-5 px-1.5 text-[9px] gap-1 font-semibold cursor-pointer"
                    onClick={() => {
                      setSelectedBox(activeBoxForHud);
                      setEditorOpen(true);
                    }}
                  >
                    <Edit3 className="size-2.5" /> Edit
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
                >
                  <X className="size-3" />
                </Button>
              </div>
            </div>

            {/* Live Dimensions Display */}
            <div className="grid grid-cols-2 gap-x-3 gap-y-1 font-mono text-[10px] text-muted-foreground pt-0.5">
              <div>
                Length (L): <b className="text-foreground">{Math.round(activePieceInfo.length)} mm</b>
              </div>
              <div>
                Width (W): <b className="text-foreground">{Math.round(activePieceInfo.width)} mm</b>
              </div>
              <div>
                Height (H): <b className="text-foreground">{Math.round(activePieceInfo.height)} mm</b>
              </div>
              <div>
                Thick (t): <b className="text-foreground">{Math.round(activePieceInfo.thickness)} mm</b>
              </div>
              <div>
                Concrete: <b className="text-foreground">{activePieceInfo.volumeM3.toFixed(3)} m³</b>
              </div>
              <div>
                Weight: <b className="text-foreground">{activePieceInfo.weightTonnes.toFixed(2)} t</b>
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
          </div>
        )}

        {/* Dynamic Piece Dimension Quick Editor Panel */}
        {editorOpen && activePieceInfo && inputs && onChange && productKey !== "tank" && (
          <div className="absolute left-3 top-12 z-30 flex w-80 max-h-[calc(100%-80px)] flex-col rounded-2xl border border-primary/50 bg-background/98 p-4 shadow-2xl backdrop-blur-md overflow-hidden animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between border-b border-border pb-2.5 shrink-0">
              <div className="flex items-center gap-2">
                <span className="grid size-7 place-items-center rounded-lg bg-primary/15 text-primary">
                  <Sliders className="size-4" />
                </span>
                <div>
                  <h4 className="text-xs font-bold text-foreground">Edit Piece Dimensions</h4>
                  <p className="font-mono text-[9px] text-primary font-semibold">
                    {activePieceInfo.mark} · Live Dynamic Sync
                  </p>
                </div>
              </div>
              <Button
                size="icon"
                variant="ghost"
                className="size-6 text-muted-foreground hover:text-foreground cursor-pointer"
                onClick={() => setEditorOpen(false)}
              >
                <X className="size-3.5" />
              </Button>
            </div>

            {/* Scrollable Form Body */}
            <div className="flex-1 overflow-y-auto pr-1 py-2.5 space-y-3 font-mono text-[11px]">
              {/* Length Input & Quick Presets */}
              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="text-[10px] font-semibold text-muted-foreground">
                    Length (L)
                  </label>
                  <div className="flex items-center gap-1 font-bold text-foreground">
                    <input
                      type="number"
                      step={25}
                      value={Math.round(activePieceInfo.length)}
                      onChange={e =>
                        handleUpdateActivePiece({ length: Math.max(100, Number(e.target.value)) })
                      }
                      className="h-5 w-16 rounded border border-border bg-background px-1 text-right font-bold"
                    />
                    <span>mm</span>
                  </div>
                </div>
                <input
                  type="range"
                  min={300}
                  max={8000}
                  step={50}
                  value={Math.round(activePieceInfo.length)}
                  onChange={e => handleUpdateActivePiece({ length: Number(e.target.value) })}
                  className="h-1.5 w-full accent-primary cursor-pointer"
                />
                <div className="flex items-center gap-1 text-[8.5px]">
                  {[1000, 1500, 2000, 2400, 3000, 6820].map(v => (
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
                  <div className="flex items-center gap-1 font-bold text-foreground">
                    <input
                      type="number"
                      step={25}
                      value={Math.round(activePieceInfo.width)}
                      onChange={e =>
                        handleUpdateActivePiece({ width: Math.max(100, Number(e.target.value)) })
                      }
                      className="h-5 w-16 rounded border border-border bg-background px-1 text-right font-bold"
                    />
                    <span>mm</span>
                  </div>
                </div>
                <input
                  type="range"
                  min={200}
                  max={3000}
                  step={25}
                  value={Math.round(activePieceInfo.width)}
                  onChange={e => handleUpdateActivePiece({ width: Number(e.target.value) })}
                  className="h-1.5 w-full accent-primary cursor-pointer"
                />
                <div className="flex items-center gap-1 text-[8.5px]">
                  {[450, 600, 750, 900, 1200, 1500].map(v => (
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
                  <div className="flex items-center gap-1 font-bold text-foreground">
                    <input
                      type="number"
                      step={25}
                      value={Math.round(activePieceInfo.height)}
                      onChange={e =>
                        handleUpdateActivePiece({ height: Math.max(100, Number(e.target.value)) })
                      }
                      className="h-5 w-16 rounded border border-border bg-background px-1 text-right font-bold"
                    />
                    <span>mm</span>
                  </div>
                </div>
                <input
                  type="range"
                  min={200}
                  max={4000}
                  step={25}
                  value={Math.round(activePieceInfo.height)}
                  onChange={e => handleUpdateActivePiece({ height: Number(e.target.value) })}
                  className="h-1.5 w-full accent-primary cursor-pointer"
                />
                <div className="flex items-center gap-1 text-[8.5px]">
                  {[450, 600, 750, 900, 1200, 2400].map(v => (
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
                  <div className="flex items-center gap-1 font-bold text-foreground">
                    <input
                      type="number"
                      step={5}
                      value={Math.round(activePieceInfo.thickness)}
                      onChange={e =>
                        handleUpdateActivePiece({ wallT: Math.max(40, Number(e.target.value)) })
                      }
                      className="h-5 w-16 rounded border border-border bg-background px-1 text-right font-bold"
                    />
                    <span>mm</span>
                  </div>
                </div>
                <input
                  type="range"
                  min={50}
                  max={300}
                  step={5}
                  value={Math.round(activePieceInfo.thickness)}
                  onChange={e => handleUpdateActivePiece({ wallT: Number(e.target.value) })}
                  className="h-1.5 w-full accent-primary cursor-pointer"
                />
              </div>

              {/* Base / Invert Slab Thickness */}
              {activePieceInfo.baseThickness !== undefined && (
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label className="text-[10px] font-semibold text-muted-foreground">
                      Base Slab Thickness (tb)
                    </label>
                    <div className="flex items-center gap-1 font-bold text-foreground">
                      <input
                        type="number"
                        step={5}
                        value={Math.round(activePieceInfo.baseThickness)}
                        onChange={e =>
                          handleUpdateActivePiece({ baseT: Math.max(50, Number(e.target.value)) })
                        }
                        className="h-5 w-16 rounded border border-border bg-background px-1 text-right font-bold"
                      />
                      <span>mm</span>
                    </div>
                  </div>
                  <input
                    type="range"
                    min={50}
                    max={300}
                    step={5}
                    value={Math.round(activePieceInfo.baseThickness)}
                    onChange={e => handleUpdateActivePiece({ baseT: Number(e.target.value) })}
                    className="h-1.5 w-full accent-primary cursor-pointer"
                  />
                </div>
              )}

              {/* Drain Custom Features */}
              {productKey === "drain" && (
                <div className="space-y-2 rounded-lg border border-border/70 bg-muted/20 p-2 text-[10px]">
                  <span className="font-bold text-foreground">Pipe Core Sleeve & Cut</span>
                  <div className="grid grid-cols-2 gap-1.5">
                    <div>
                      <label className="block text-[8.5px] text-muted-foreground">Core Sleeve</label>
                      <select
                        value={activePieceInfo.pipeHole || "None"}
                        onChange={e => handleUpdateActivePiece({ pipeHole: e.target.value })}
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
                      <label className="block text-[8.5px] text-muted-foreground">Face</label>
                      <select
                        value={activePieceInfo.holeFace || "Left wall"}
                        onChange={e => handleUpdateActivePiece({ holeFace: e.target.value })}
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
                    <label className="block text-[8.5px] text-muted-foreground">Site Cut Angle / Step</label>
                    <select
                      value={activePieceInfo.siteCut || "None"}
                      onChange={e => handleUpdateActivePiece({ siteCut: e.target.value })}
                      className="h-6 w-full rounded border border-border bg-background px-1 text-[9.5px]"
                    >
                      <option value="None">Straight Joint (None)</option>
                      <option value="45° Miter (End)">45° Miter Angle Cut</option>
                      <option value="Step-down (150mm)">Step-down (150mm)</option>
                    </select>
                  </div>
                </div>
              )}

              {/* Concrete Grade */}
              <div className="space-y-1">
                <label className="text-[10px] font-semibold text-muted-foreground">
                  Concrete Grade
                </label>
                <div className="flex gap-1 text-[9px]">
                  {["M25", "M30", "M35", "M40", "M45", "M50"].map(g => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => handleUpdateActivePiece({ grade: g })}
                      className={cn(
                        "flex-1 rounded py-1 font-bold transition-colors cursor-pointer",
                        activePieceInfo.grade === g
                          ? "bg-primary text-primary-foreground shadow-xs"
                          : "bg-muted text-muted-foreground hover:text-foreground"
                      )}
                    >
                      {g}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Dynamic Sync Active Footer */}
            <div className="border-t border-border pt-2.5 flex items-center justify-between shrink-0">
              <span className="flex items-center gap-1 text-[9.5px] font-bold text-emerald-600 dark:text-emerald-400">
                <Check className="size-3" /> Live Dynamic Engine Sync
              </span>
              <Button
                size="sm"
                onClick={() => setEditorOpen(false)}
                className="h-6 px-3 text-xs font-semibold cursor-pointer"
              >
                Done
              </Button>
            </div>
          </div>
        )}

        {picks.length === 2 &&
          (() => {
            const [a, b] = picks as [Vec, Vec];
            return (
              <div className="absolute left-3 top-12 rounded bg-background/95 px-3 py-2 font-mono text-[11px] shadow-md">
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

        <div className="absolute right-3 top-3 flex gap-1 z-10">
          <Button
            size="sm"
            variant={measuring ? "default" : "outline"}
            aria-pressed={measuring}
            onClick={() => {
              setMeasuring(m => !m);
              setPicks([]);
            }}
          >
            <Ruler className="size-3.5 mr-1" /> {measuring ? "Pick 2" : "Measure"}
          </Button>
          <Button
            size="icon"
            variant="outline"
            aria-label="Zoom in"
            onClick={() => setZoom(z => z * 1.25)}
          >
            <Plus className="size-4" />
          </Button>
          <Button
            size="icon"
            variant="outline"
            aria-label="Zoom out"
            onClick={() => setZoom(z => z / 1.25)}
          >
            <Minus className="size-4" />
          </Button>
          <Button
            size="icon"
            variant="outline"
            aria-label="Reset view"
            onClick={() => reset(VIEWS.ISO)}
          >
            <RotateCcw className="size-4" />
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
                onClick={() => setPan(p => ({ ...p, x: -Math.round(frame.w * 0.45) }))}
                title="Jump to Start (First Bay / Start of Wall)"
              >
                <ChevronsLeft className="size-3" />
              </Button>
              <Button
                size="icon"
                variant="ghost"
                className="h-5 w-5 text-muted-foreground hover:text-foreground"
                onClick={() => setPan(p => ({ ...p, x: p.x - (frame.w * 0.1 || 200) }))}
                title="Pan Left (Shift View Left)"
              >
                <ChevronLeft className="size-3" />
              </Button>
              <Button
                size="sm"
                variant="ghost"
                className="h-5 px-1 font-mono text-[8.5px] text-muted-foreground hover:text-foreground"
                onClick={() => setPan({ x: 0, y: 0 })}
                title="Center Entire Model"
              >
                Center
              </Button>
              <Button
                size="icon"
                variant="ghost"
                className="h-5 w-5 text-muted-foreground hover:text-foreground"
                onClick={() => setPan(p => ({ ...p, x: p.x + (frame.w * 0.1 || 200) }))}
                title="Pan Right (Shift View Right)"
              >
                <ChevronRight className="size-3" />
              </Button>
              <Button
                size="icon"
                variant="ghost"
                className="h-5 w-5 text-primary hover:text-primary font-bold"
                onClick={() => setPan(p => ({ ...p, x: Math.round(frame.w * 0.45) }))}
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
                  Math.max(-Math.round(maxPanX), Math.round(pan.x))
                )}
                onChange={e => setPan(p => ({ ...p, x: Number(e.target.value) }))}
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
                    : "text-muted-foreground hover:text-foreground"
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
                    : "text-muted-foreground hover:text-foreground"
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
                    : "text-muted-foreground hover:text-foreground"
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
                    : "text-muted-foreground hover:text-foreground"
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
                  onChange={e => setSearchShape(e.target.value)}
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
                {filteredShapes.map(s => {
                  const count = rods.filter(r => rodShape(r) === s).length;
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
                          : "hover:border-border/80"
                      )}
                    >
                      <label className="flex flex-1 cursor-pointer items-center gap-2 min-w-0">
                        <input
                          type="checkbox"
                          checked={!isOff}
                          disabled={!layers.rebar}
                          onChange={() =>
                            setOffShapes(o => {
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
                  <button
                    onClick={() => setHidden(new Set(groups))}
                    className="hover:text-primary"
                  >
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
                {groups.map(g => {
                  const isHidden = hidden.has(g);
                  const isOnlyOne = hidden.size === groups.length - 1 && !isHidden;
                  return (
                    <div
                      key={g}
                      className={cn(
                        "flex items-center justify-between gap-2 rounded border border-border p-2 text-xs transition-colors",
                        isOnlyOne ? "border-primary bg-primary/10" : isHidden ? "opacity-40" : ""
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
                {sets.map(s => {
                  const count = rods.filter(r => rodSet(r) === s).length;
                  const isOff = offSets.has(s);
                  return (
                    <label
                      key={s}
                      className={cn(
                        "flex cursor-pointer items-center gap-2 rounded border border-border p-2 text-xs transition-opacity",
                        isOff && "opacity-40"
                      )}
                    >
                      <input
                        type="checkbox"
                        checked={!isOff}
                        disabled={!layers.rebar}
                        onChange={() =>
                          setOffSets(o => {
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
                    .filter(k =>
                      k === "rebar" ? rods.length > 0 : boxes.some(b => b.layer === k)
                    )
                    .map(k => (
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
                          onChange={() => setLayers(p => ({ ...p, [k]: !p[k] }))}
                          className="size-4 accent-primary"
                        />
                      </label>
                    ))}
                </div>
              </div>

              <div>
                <div className="font-mono text-[9px] text-muted-foreground mb-1.5">
                  SECTION CUT
                </div>
                <div className="grid grid-cols-4 gap-1">
                  {(["", "x", "y", "z"] as const).map(a => (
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
                      onChange={e => setCutAt(Number(e.target.value))}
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
                    onChange={e => setOpacity(Number(e.target.value))}
                    className="mt-1 w-full accent-primary"
                  />
                </label>
                <label className="mt-2.5 flex cursor-pointer items-center justify-between text-xs">
                  <span>Origin axes</span>
                  <input
                    type="checkbox"
                    checked={axes}
                    onChange={() => setAxes(a => !a)}
                    className="size-4 accent-primary"
                  />
                </label>
              </div>

              <div>
                <div className="font-mono text-[9px] text-muted-foreground mb-1.5">
                  VIEW PRESETS
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {(Object.keys(VIEWS) as (keyof typeof VIEWS)[]).map(v => (
                    <Button
                      key={v}
                      size="sm"
                      variant={
                        cam.az === VIEWS[v].az && cam.el === VIEWS[v].el
                          ? "secondary"
                          : "outline"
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
    () => project(boxes.filter(b => b.layer !== "water"), VIEWS[view]),
    [boxes, view]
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
        {grids.map(g => {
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
        {tags.map(t => (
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
              {cx.map(x => (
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
              {cy.map(y => (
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
  className,
  productKey,
}: {
  boxes: Box[];
  className?: string;
  productKey?: string;
}) {
  const polys = useMemo(
    () => project(boxes.filter(b => b.layer === "concrete"), VIEWS.ISO),
    [boxes]
  );
  const f = bounds(polys),
    pad = Math.max(f.w, f.h) * 0.06;
  return (
    <svg
      viewBox={`${f.x - pad} ${f.y - pad} ${f.w + 2 * pad} ${f.h + 2 * pad}`}
      className={className}
      aria-hidden="true"
    >
      <Faces polys={polys} opacity={0.95} />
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
    .map(r =>
      r.map(v => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : v)).join(",")
    )
    .join("\n");
