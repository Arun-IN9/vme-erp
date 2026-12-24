import React, { useState, useMemo, useRef, useEffect } from "react";
import {
  Upload,
  FileCode,
  FileText,
  CheckCircle2,
  AlertCircle,
  ArrowRight,
  ArrowLeft,
  Sparkles,
  Layers,
  Table2,
  X,
  FileSpreadsheet,
  Plus,
  Minus,
  Trash2,
  Copy,
  Box,
  Zap,
  Check,
  RotateCcw,
  Ruler,
  Cuboid,
  Eye,
  FileUp,
  Settings2,
  Sliders,
  Shield,
  Building2,
  Waves,
  Compass,
  Wrench,
  Scissors,
  CheckCheck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  saveCustomizedItem,
  getProductElementType,
  type CustomizedItem,
} from "@/lib/customized-db";
import { saveRevitStandardProduct } from "@/lib/product-library";
import { uploadDrawingFile } from "@/lib/drawing-storage";
import { parseDxfContent, type ExtractedCadData } from "@/lib/importers/dxf-parser";
import type { Inputs, Bar } from "@/lib/engine";
import { toast } from "sonner";
import { SHAPES, cutLength, type ShapeCode, type Dim, type ShapeDef } from "@/lib/shapes";
import {
  getCustomRebarShapes,
  CUSTOM_SHAPES_UPDATED_EVENT,
  calculateCustomShapeGeometry,
  type CustomRebarShapeDef,
} from "@/lib/custom-shapes-db";
import { CustomRebarShapeEditor } from "./custom-rebar-shape-editor";

export interface BbsRow {
  id: string;
  mark: string;
  dia: number;
  shape: string;
  qty: number;
  length: number;
  weight: number;
  notes?: string;
  dims?: Record<string, number | undefined>;
}

export type CreationMode = "standard" | "customized";

export type WallElementTypeId =
  "column" | "footing" | "retaining" | "hollow_core" | "coping" | string;
export type DrainElementTypeId = "channel" | "cover" | "pit" | "culvert" | string;

export type AddStandardProductModalProps = {
  isOpen: boolean;
  onClose: () => void;
  initialProductKey?: "wall" | "drain";
  initialCreationMode?: CreationMode;
  initialItem?: CustomizedItem | null;
  onAddAndOpenIn3D: (item: CustomizedItem) => void;
};

/**
 * Dynamic Shape Sketch with real-time dimension annotations
 */
export function DynamicShapeSketch({
  shape,
  dims,
  dia,
  className,
  size = "md",
  showValues = true,
}: {
  shape: string;
  dims?: Record<string, number | undefined>;
  dia?: number;
  className?: string;
  size?: "sm" | "md" | "lg";
  showValues?: boolean;
}) {
  let def: ShapeDef | undefined = SHAPES[shape as ShapeCode];
  const customShapes = typeof window !== "undefined" ? getCustomRebarShapes() : [];
  const customDef = !def
    ? customShapes.find(
        (s) =>
          s.code.toLowerCase() === shape.toLowerCase() ||
          s.name.toLowerCase() === shape.toLowerCase(),
      )
    : undefined;

  if (!def && !customDef) {
    const s = shape.toLowerCase();
    if (s.includes("rect")) def = SHAPES["M_T2"];
    else if (s.includes("l-bar") || s.includes("l bar") || s.includes("l-bend"))
      def = SHAPES["M_17A"];
    else if (s.includes("u-bar") || s.includes("u bar") || s.includes("u-bend"))
      def = SHAPES["M_17"];
    else if (s.includes("kink") || s.includes("bent-up")) def = SHAPES["Shape 12"];
    else if (s.includes("straight")) def = SHAPES["M_00"];
    else if (s.includes("stirrup") || s.includes("closed link") || s.includes("tie"))
      def = SHAPES["M_T1"];
  }

  let pts: [number, number][];
  let hook: [number, number][] | undefined;
  let labels: [string, number, number][];

  if (def?.sketch) {
    pts = def.sketch.pts;
    hook = def.sketch.hook;
    labels = def.sketch.labels as [string, number, number][];
  } else if (customDef) {
    const geo = calculateCustomShapeGeometry(customDef, dia || 12, dims);
    pts = geo.sketchPts;
    hook = geo.hookLines;
    labels = geo.sketchLabels;
  } else {
    const entered = dims ? Object.entries(dims).filter(([_, v]) => Number(v) > 0) : [];
    if (entered.length === 2) {
      pts = [
        [15, 10],
        [15, 52],
        [85, 52],
      ];
      labels = [
        ["A", 6, 30],
        ["B", 50, 64],
      ];
    } else if (entered.length >= 3) {
      pts = [
        [85, 12],
        [18, 12],
        [18, 52],
        [85, 52],
      ];
      labels = [
        ["A", 50, 4],
        ["B", 8, 32],
        ["C", 50, 64],
      ];
    } else {
      pts = [
        [10, 32],
        [90, 32],
      ];
      labels = [["A", 50, 20]];
    }
  }

  const getLegText = (labelDim: string): string => {
    if (!dims || !showValues) return labelDim;
    const s = shape.toLowerCase();
    if (s === "m_17" || s.includes("u-bar")) {
      if (dims.A !== undefined && dims.A > 0) {
        if (labelDim === "B") return `A: ${dims.A}`;
        if (labelDim === "C") return `B: ${dims.B || 0}`;
        if (labelDim === "D") return `C: ${dims.C || 0}`;
      }
      if (dims[labelDim] !== undefined && dims[labelDim]! > 0) {
        return `${labelDim}: ${dims[labelDim]}`;
      }
    } else if (s === "m_17a" || s.includes("l-bend") || s.includes("l-bar")) {
      if (dims.A !== undefined && dims.A > 0) {
        if (labelDim === "B") return `A: ${dims.A}`;
        if (labelDim === "C") return `B: ${dims.B || 0}`;
      }
      if (dims[labelDim] !== undefined && dims[labelDim]! > 0) {
        return `${labelDim}: ${dims[labelDim]}`;
      }
    } else if (s === "m_00" || s.includes("straight")) {
      const v = dims.A || dims.B || 0;
      return v > 0 ? `L: ${v}` : "L";
    } else {
      if (dims[labelDim] !== undefined && dims[labelDim]! > 0) {
        return `${labelDim}: ${dims[labelDim]}`;
      }
    }
    return labelDim;
  };

  const isSmall = size === "sm";

  return (
    <svg
      viewBox="-16 -16 132 96"
      className={cn(isSmall ? "h-6 w-9" : "h-16 w-28", className)}
      role="img"
      aria-label={`${shape} rebar shape diagram`}
    >
      <polyline
        points={pts.map((p) => p.join(",")).join(" ")}
        fill="none"
        stroke="var(--foreground)"
        strokeWidth={isSmall ? 2.5 : 3.5}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      {hook &&
        [0, 2].map((i) => (
          <line
            key={i}
            x1={hook[i]![0]}
            y1={hook[i]![1]}
            x2={hook[i + 1]![0]}
            y2={hook[i + 1]![1]}
            stroke="var(--foreground)"
            strokeWidth={isSmall ? 2.5 : 3.5}
            strokeLinecap="round"
          />
        ))}
      {labels.map(([d, x, y], idx) => {
        const text = getLegText(d);
        const hasVal = text.includes(":");
        return (
          <g key={idx} transform={`translate(${x}, ${y})`}>
            {hasVal && !isSmall && (
              <rect
                x={-(text.length * 3.3)}
                y={-6.5}
                width={text.length * 6.6}
                height={13}
                rx={3}
                fill="var(--card)"
                stroke="var(--border)"
                strokeWidth={0.8}
                opacity={0.95}
              />
            )}
            <text
              x={0}
              y={0.5}
              fontSize={isSmall ? (hasVal ? 8 : 9) : hasVal ? 9 : 12}
              fontWeight={hasVal ? 700 : 600}
              textAnchor="middle"
              dominantBaseline="middle"
              fill="var(--primary)"
              fontFamily="monospace, sans-serif"
            >
              {text}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export function AddStandardProductModal({
  isOpen,
  onClose,
  initialProductKey = "wall",
  initialCreationMode = "standard",
  initialItem = null,
  onAddAndOpenIn3D,
}: AddStandardProductModalProps) {
  // Modal Mode: Standard Product vs Customized Element
  const [creationMode, setCreationMode] = useState<CreationMode>(initialCreationMode);

  // Category Switcher
  const [productKey, setProductKey] = useState<"wall" | "drain">(initialProductKey);

  // Wizard Tabs: 1. Element Type & Drawing -> 2. Dimensions & Specs -> 3. Bar Bending Schedule
  const [activeTab, setActiveTab] = useState<"drawing" | "dimensions" | "bbs">("drawing");

  // Subtype Selections
  const [wallSubtype, setWallSubtype] = useState<WallElementTypeId>("column");
  const [drainSubtype, setDrainSubtype] = useState<DrainElementTypeId>("channel");

  // Custom Element Types state
  const [customElementTypes, setCustomElementTypes] = useState<string[]>([]);
  const [showAddCustomType, setShowAddCustomType] = useState(false);
  const [newCustomTypeName, setNewCustomTypeName] = useState("");

  // Custom Shape Codes state
  const [customShapeCodes, setCustomShapeCodes] = useState<string[]>([]);
  const [newShapeModalOpen, setNewShapeModalOpen] = useState(false);
  const [newShapeCodeName, setNewShapeCodeName] = useState("");
  const [targetRowForNewShape, setTargetRowForNewShape] = useState<string | null>(null);
  const [customEditorOpen, setCustomEditorOpen] = useState(false);
  const [customShapesList, setCustomShapesList] = useState<CustomRebarShapeDef[]>([]);

  useEffect(() => {
    setCustomShapesList(getCustomRebarShapes());
    const handler = () => {
      setCustomShapesList(getCustomRebarShapes());
    };
    window.addEventListener(CUSTOM_SHAPES_UPDATED_EVENT, handler);
    return () => window.removeEventListener(CUSTOM_SHAPES_UPDATED_EVENT, handler);
  }, []);

  // Standard default legs (A through E)
  const DEFAULT_LEGS = useMemo(() => ["A", "B", "C", "D", "E"], []);
  const [legColumns, setLegColumns] = useState<string[]>(["A", "B", "C", "D", "E"]);
  const [activeRowId, setActiveRowId] = useState<string | null>(null);

  // Sync state on open
  useEffect(() => {
    if (isOpen) {
      if (initialItem) {
        const itemMode =
          (initialItem.inputs?.creationMode as CreationMode) ||
          (initialItem.id.startsWith("cust-") ? "customized" : "standard");
        setCreationMode(itemMode);
        setProductKey(initialItem.productKey === "drain" ? "drain" : "wall");
        setActiveTab("drawing");
        setProductName(initialItem.name);
        setDrawingNo(initialItem.drawingNo);
        setConcreteGrade((initialItem.inputs?.grade as string) || "M40");
        setFileName(initialItem.fileName || "");
        setDrawingFileUrl(
          initialItem.inputs?.["drawing_file_url"]
            ? String(initialItem.inputs["drawing_file_url"])
            : (initialItem as any).drawing_file_url || "",
        );
        setFileType((initialItem.fileType as any) || "manual");

        const elType = getProductElementType(initialItem);
        const inp = initialItem.inputs || {};
        if (initialItem.productKey === "wall") {
          setWallSubtype((elType as WallElementTypeId) || "column");
          setWallH(
            inp.height !== undefined && inp.height !== null && inp.height !== ""
              ? Number(inp.height)
              : "",
          );
          setWallW(
            inp.width !== undefined && inp.width !== null && inp.width !== ""
              ? Number(inp.width)
              : "",
          );
          setWallD(
            inp.depth !== undefined && inp.depth !== null && inp.depth !== ""
              ? Number(inp.depth)
              : "",
          );
          setWallT(
            inp.thickness !== undefined && inp.thickness !== null && inp.thickness !== ""
              ? Number(inp.thickness)
              : "",
          );
          setGrooveW(
            inp.grooveWidth !== undefined && inp.grooveWidth !== null && inp.grooveWidth !== ""
              ? Number(inp.grooveWidth)
              : "",
          );
          setGrooveD(
            inp.grooveDepth !== undefined && inp.grooveDepth !== null && inp.grooveDepth !== ""
              ? Number(inp.grooveDepth)
              : "",
          );
          setSocketEmbed(
            inp.socketEmbed !== undefined && inp.socketEmbed !== null && inp.socketEmbed !== ""
              ? Number(inp.socketEmbed)
              : "",
          );
          setTopSleeveDia(
            inp.topSleeveDia !== undefined && inp.topSleeveDia !== null && inp.topSleeveDia !== ""
              ? Number(inp.topSleeveDia)
              : "",
          );
          setIsPT(Boolean(inp.isPT));
        } else {
          setDrainSubtype((elType as DrainElementTypeId) || "channel");
          setClearW(
            inp.clearWidth !== undefined && inp.clearWidth !== null && inp.clearWidth !== ""
              ? Number(inp.clearWidth)
              : "",
          );
          setClearD(
            inp.clearDepth !== undefined && inp.clearDepth !== null && inp.clearDepth !== ""
              ? Number(inp.clearDepth)
              : "",
          );
          setUnitLength(
            inp.unitLength !== undefined && inp.unitLength !== null && inp.unitLength !== ""
              ? Number(inp.unitLength)
              : "",
          );
          setWallThick(
            inp.wallT !== undefined && inp.wallT !== null && inp.wallT !== ""
              ? Number(inp.wallT)
              : "",
          );
          setBaseThick(
            inp.baseT !== undefined && inp.baseT !== null && inp.baseT !== ""
              ? Number(inp.baseT)
              : "",
          );
          setCoverThick(
            inp.coverT !== undefined && inp.coverT !== null && inp.coverT !== ""
              ? Number(inp.coverT)
              : "",
          );
          setHasCover(Boolean(inp.hasCover || inp.cover === "Yes"));
          setDrainDuty((inp.load as any) || "Heavy duty");
        }

        // Customized attributes
        setHasBlockout(Boolean(inp.blockoutDiameter));
        setBlockoutDia(inp.blockoutDiameter ? Number(inp.blockoutDiameter) : 100);
        setBlockoutFace((inp.blockoutFace as any) || "left");
        setBlockoutX(
          inp.blockoutX !== undefined && inp.blockoutX !== null && inp.blockoutX !== ""
            ? Number(inp.blockoutX)
            : "",
        );
        setBlockoutZ(
          inp.blockoutZ !== undefined && inp.blockoutZ !== null && inp.blockoutZ !== ""
            ? Number(inp.blockoutZ)
            : "",
        );
        setSiteCutType((inp.siteCutType as any) || "square");
        setSiteCutAngle(inp.siteCutAngle ? Number(inp.siteCutAngle) : 45);
        setCustomLifting((inp.customLifting as any) || "lifting_loop");
        setCustomRemark((inp.customRemark as string) || "");

        // BBS rows
        if (initialItem.customBBS) {
          try {
            const parsed =
              typeof initialItem.customBBS === "string"
                ? JSON.parse(initialItem.customBBS)
                : initialItem.customBBS;
            if (Array.isArray(parsed)) {
              setBbsRows(
                parsed.map((r: any, idx: number) => ({
                  id: r.id || `bbs-${idx}`,
                  mark: r.mark || `B${idx + 1}`,
                  dia: Number(r.dia) || 12,
                  shape: r.shape || "M_00",
                  dims: r.dims || { A: Number(r.length) || 1000 },
                  qty: Number(r.qty ?? r.count ?? r.n) || 1,
                  length: Number(r.length) || 1000,
                  weight:
                    Number(r.weight) ||
                    calcRowWeight(
                      Number(r.dia) || 12,
                      Number(r.length) || 1000,
                      Number(r.qty ?? r.count ?? r.n) || 1,
                    ),
                  notes: r.notes || "",
                })),
              );
            } else {
              setBbsRows([]);
            }
          } catch {
            setBbsRows([]);
          }
        } else {
          setBbsRows([]);
        }
      } else {
        setProductKey(initialProductKey);
        setCreationMode(initialCreationMode);
        setActiveTab("drawing");
        setProductName(initialProductKey === "wall" ? "Precast Column" : "Precast U-Drain");
        setDrawingNo(initialProductKey === "wall" ? "CW-COL-01" : "USD-01");
        setConcreteGrade("M40");
        setFileName("");
        setDrawingFileUrl("");
        setFile(null);
        setWallH("");
        setWallW("");
        setWallD("");
        setWallT("");
        setGrooveW("");
        setGrooveD("");
        setSocketEmbed("");
        setTopSleeveDia("");
        setIsPT(false);
        setClearW("");
        setClearD("");
        setUnitLength("");
        setWallThick("");
        setBaseThick("");
        setCoverThick("");
        setHasCover(false);
        setBbsRows([]);
      }
    }
  }, [isOpen, initialProductKey, initialCreationMode, initialItem]);

  // Drawing Upload state
  const [file, setFile] = useState<File | null>(null);
  const [fileName, setFileName] = useState<string>("");
  const [drawingFileUrl, setDrawingFileUrl] = useState<string>("");
  const [fileSize, setFileSize] = useState<string>("");
  const [fileType, setFileType] = useState<"pdf" | "dwg" | "dxf" | "png" | "jpg" | "manual">(
    "manual",
  );
  const [dragActive, setDragActive] = useState<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Metadata - Initialized clean
  const [productName, setProductName] = useState<string>("Precast Column");
  const [drawingNo, setDrawingNo] = useState<string>("CW-COL-01");
  const [concreteGrade, setConcreteGrade] = useState<string>("M40");

  // Wall Dimensions (mm) - Empty by default
  const [wallH, setWallH] = useState<number | "">(3400);
  const [wallW, setWallW] = useState<number | "">(350);
  const [wallD, setWallD] = useState<number | "">(450);
  const [wallT, setWallT] = useState<number | "">(120);

  // Retaining Wall Specific Dimensions (mm)
  const [retStemH, setRetStemH] = useState<number | "">(2400);
  const [retLength, setRetLength] = useState<number | "">(3000);
  const [retStemT, setRetStemT] = useState<number | "">(150);
  const [retBaseW, setRetBaseW] = useState<number | "">(1200);
  const [retBaseT, setRetBaseT] = useState<number | "">(200);
  const [retHasWeep, setRetHasWeep] = useState<boolean>(true);
  const [retWeepDia, setRetWeepDia] = useState<number | "">(75);
  const [retWeepSpacing, setRetWeepSpacing] = useState<number | "">(1000);
  const [retProfile, setRetProfile] = useState<"L-Shape (Boundary)" | "T-Shape (Inverted-T)">("L-Shape (Boundary)");

  // Hollow Core / Wall Panel Dimensions (mm)
  const [panH, setPanH] = useState<number | "">(1200);
  const [panL, setPanL] = useState<number | "">(3000);
  const [panT, setPanT] = useState<number | "">(120);
  const [panHasTongueGroove, setPanHasTongueGroove] = useState<boolean>(true);
  const [panHasLiftingSockets, setPanHasLiftingSockets] = useState<boolean>(true);
  const [panStrands, setPanStrands] = useState<number>(10);

  // Coping Beam Dimensions (mm)
  const [copL, setCopL] = useState<number | "">(3000);
  const [copW, setCopW] = useState<number | "">(250);
  const [copH, setCopH] = useState<number | "">(150);
  const [copHasDrip, setCopHasDrip] = useState<boolean>(true);
  const [copHasChamfer, setCopHasChamfer] = useState<boolean>(true);

  // Footing / Pocket Base Dimensions (mm)
  const [ftgL, setFtgL] = useState<number | "">(1500);
  const [ftgW, setFtgW] = useState<number | "">(1000);
  const [ftgH, setFtgH] = useState<number | "">(650);
  const [ftgBaseT, setFtgBaseT] = useState<number | "">(250);
  const [ftgPocketL, setFtgPocketL] = useState<number | "">(450);
  const [ftgPocketW, setFtgPocketW] = useState<number | "">(350);
  const [ftgPocketD, setFtgPocketD] = useState<number | "">(400);

  // Drain Cover Slab Dimensions (mm)
  const [coverSlabL, setCoverSlabL] = useState<number | "">(1000);
  const [coverSlabW, setCoverSlabW] = useState<number | "">(800);
  const [coverSlabT, setCoverSlabT] = useState<number | "">(150);
  const [coverHasHandHoles, setCoverHasHandHoles] = useState<boolean>(true);

  // Box Culvert Dimensions (mm)
  const [culvertSpan, setCulvertSpan] = useState<number | "">(1200);
  const [culvertRise, setCulvertRise] = useState<number | "">(1200);
  const [culvertL, setCulvertL] = useState<number | "">(2000);
  const [culvertSlabT, setCulvertSlabT] = useState<number | "">(150);
  const [culvertWallT, setCulvertWallT] = useState<number | "">(150);
  const [culvertHaunch, setCulvertHaunch] = useState<number | "">(100);

  // Collection Pit / Sump Dimensions (mm)
  const [pitClearL, setPitClearL] = useState<number | "">(1800);
  const [pitClearW, setPitClearW] = useState<number | "">(1200);
  const [pitClearD, setPitClearD] = useState<number | "">(1500);
  const [pitWallT, setPitWallT] = useState<number | "">(150);
  const [pitBaseT, setPitBaseT] = useState<number | "">(200);
  const [grooveW, setGrooveW] = useState<number | "">("");
  const [grooveD, setGrooveD] = useState<number | "">("");
  const [socketEmbed, setSocketEmbed] = useState<number | "">("");
  const [topSleeveDia, setTopSleeveDia] = useState<number | "">("");
  const [isPT, setIsPT] = useState<boolean>(false);

  // Drain Dimensions (mm) - Empty by default
  const [clearW, setClearW] = useState<number | "">("");
  const [clearD, setClearD] = useState<number | "">("");
  const [unitLength, setUnitLength] = useState<number | "">("");
  const [wallThick, setWallThick] = useState<number | "">("");
  const [baseThick, setBaseThick] = useState<number | "">("");
  const [coverThick, setCoverThick] = useState<number | "">("");
  const [hasCover, setHasCover] = useState<boolean>(false);
  const [drainDuty, setDrainDuty] = useState<"Medium duty" | "Heavy duty">("Heavy duty");

  // Customized Engineering Fields (When creationMode === "customized")
  const [hasBlockout, setHasBlockout] = useState<boolean>(false);
  const [blockoutDia, setBlockoutDia] = useState<number>(100);
  const [blockoutFace, setBlockoutFace] = useState<"left" | "right" | "bottom" | "top">("left");
  const [blockoutX, setBlockoutX] = useState<number | "">("");
  const [blockoutZ, setBlockoutZ] = useState<number | "">("");

  const [siteCutType, setSiteCutType] = useState<
    "square" | "miter_45" | "skew_angle" | "corner_notch"
  >("square");
  const [siteCutAngle, setSiteCutAngle] = useState<number>(45);
  const [customLifting, setCustomLifting] = useState<"lifting_loop" | "rd20_socket" | "pt_wedge">(
    "lifting_loop",
  );
  const [customRemark, setCustomRemark] = useState<string>("");

  // BBS state - Starts EMPTY with ZERO mock rows
  const [bbsRows, setBbsRows] = useState<BbsRow[]>([]);
  const [bbsPasteModalOpen, setBbsPasteModalOpen] = useState<boolean>(false);
  const [bbsPasteText, setBbsPasteText] = useState<string>("");

  // Re-calculate row weight on change
  const calcRowWeight = (dia: number, length: number, qty: number): number => {
    if (dia <= 0 || length <= 0 || qty <= 0) return 0;
    const w = ((dia * dia) / 162) * (length / 1000) * qty;
    return Math.round(w * 10) / 10;
  };

  /**
   * Civil Engineering IS 2502 / BS 8666 Standard Bend Elongation Deduction:
   * • 45° bend  = 1 × d
   * • 90° bend  = 2 × d
   * • 135° bend = 3 × d
   * • 180° hook = 4 × d
   *
   * Example (Client specification):
   * 10 mm diameter U-bar with A=100, B=500, C=500:
   * Gross sum = 1,100 mm. Two 90° bends = 2 × 2d = 4d = 40 mm deduction.
   * Cutting length = 1,100 − 40 = 1,060 mm.
   */
  const calculateElongationDeduction = (
    shape: string,
    dia: number,
    dims?: Record<string, number | undefined>,
    activeLegs: string[] = legColumns,
  ) => {
    const entered: { leg: string; val: number }[] = [];
    for (const leg of activeLegs) {
      const val = Number(dims?.[leg]);
      if (!isNaN(val) && val > 0) {
        entered.push({ leg, val });
      }
    }

    // Fallback if dimensions were stored under legacy B, C, D keys
    if (entered.length === 0 && dims) {
      for (const [k, v] of Object.entries(dims)) {
        const num = Number(v);
        if (!isNaN(num) && num > 0) entered.push({ leg: k, val: num });
      }
    }

    const grossSum = entered.reduce((acc, x) => acc + x.val, 0);
    const shapeDef = SHAPES[shape as ShapeCode];
    if (shapeDef && grossSum > 0) {
      const dMap: Record<Dim, number> = {
        A: dims?.A || 0,
        B: dims?.B || 0,
        C: dims?.C || 0,
        D: dims?.D || 0,
        E: dims?.E || 0,
        F: dims?.F || 0,
        G: dims?.G || 0,
        H: dims?.H || 0,
        R: dims?.R || 0,
      };
      const netLength = Math.max(0, shapeDef.length(dMap, dia));
      const deduction = Math.max(0, grossSum - netLength);
      return {
        grossSum,
        deduction,
        netLength,
        bendCount: Math.round(deduction / Math.max(1, 2 * dia)),
        description: shapeDef.description || `${shape} (IS 2502)`,
      };
    }
    const customShapes = typeof window !== "undefined" ? getCustomRebarShapes() : [];
    const customDef = customShapes.find(
      (cs) =>
        cs.code.toLowerCase() === shape.toLowerCase() ||
        cs.name.toLowerCase() === shape.toLowerCase(),
    );
    if (customDef && grossSum > 0) {
      const geo = calculateCustomShapeGeometry(customDef, dia, dims);
      return {
        grossSum: geo.totalGrossLength,
        deduction: geo.totalBendDeduction,
        netLength: geo.netCuttingLength,
        bendCount: geo.bendDetails.length,
        description: `${customDef.name} (${geo.bendDetails.length} bends)`,
      };
    }
    if (grossSum === 0) {
      return {
        grossSum: 0,
        deduction: 0,
        netLength: 0,
        bendCount: 0,
        description: "No dimensions",
      };
    }

    const s = shape.trim().toLowerCase();
    let bendCount = 0;
    let deduction = 0;
    let description = "";

    if (s === "m_00" || s.includes("straight")) {
      bendCount = 0;
      deduction = 0;
      description = "Straight bar (0 bends, 0 deduction)";
    } else if (s === "m_17" || s.includes("u-bar") || s.includes("u bar") || s.includes("u-bend")) {
      // U-bar has two 90° bends = 2 × 2d = 4d
      bendCount = 2;
      deduction = 4 * dia;
      description = `2 × 90° bends = 4d (${deduction} mm)`;
    } else if (
      s === "m_17a" ||
      s.includes("l-bend") ||
      s.includes("l-bar") ||
      s.includes("l bar")
    ) {
      // L-bend has one 90° bend = 1 × 2d = 2d
      bendCount = 1;
      deduction = 2 * dia;
      description = `1 × 90° bend = 2d (${deduction} mm)`;
    } else if (s === "m_t1" || s.includes("closed link") || s.includes("stirrup")) {
      // Closed link with two 135° hooks: 3 × 90° (6d) + 2 × 135° (6d) = 12d
      bendCount = 5;
      deduction = 12 * dia;
      description = `3 × 90° + 2 × 135° bends = 12d (${deduction} mm)`;
    } else if (s === "m_t2" || s.includes("column tie") || s.includes("tie")) {
      // Column tie: 4 × 90° bends = 8d
      bendCount = 4;
      deduction = 8 * dia;
      description = `4 × 90° bends = 8d (${deduction} mm)`;
    } else if (
      s === "shape 1" ||
      s.includes("hanger") ||
      s.includes("rebar shape 1") ||
      s.includes("rebar shape 6") ||
      s.includes("rebar shape 7")
    ) {
      // 4 × 90° bends = 8d
      bendCount = 4;
      deduction = 8 * dia;
      description = `4 × 90° bends = 8d (${deduction} mm)`;
    } else if (s === "shape 10" || s.includes("cranked")) {
      // 2 × 90° (4d) + 2 × 45° (2d) = 6d
      bendCount = 4;
      deduction = 6 * dia;
      description = `2 × 90° + 2 × 45° bends = 6d (${deduction} mm)`;
    } else if (s === "shape 12" || s.includes("bent-up")) {
      // 2 × 45° bends = 2d
      bendCount = 2;
      deduction = 2 * dia;
      description = `2 × 45° bends = 2d (${deduction} mm)`;
    } else if (s.includes("rebar shape 8")) {
      // 3 × 90° bends = 6d
      bendCount = 3;
      deduction = 6 * dia;
      description = `3 × 90° bends = 6d (${deduction} mm)`;
    } else if (s.includes("rebar shape 21")) {
      // 5 × 90° bends = 10d
      bendCount = 5;
      deduction = 10 * dia;
      description = `5 × 90° bends = 10d (${deduction} mm)`;
    } else if (s.includes("rebar shape 27")) {
      // 2 × 45° bends = 2d
      bendCount = 2;
      deduction = 2 * dia;
      description = `2 × 45° bends = 2d (${deduction} mm)`;
    } else {
      // Generalized fallback for custom shapes based on number of active legs N
      const n = entered.length;
      if (n > 1) {
        bendCount = n - 1;
        deduction = bendCount * 2 * dia;
        description = `${bendCount} × 90° bends = ${bendCount * 2}d (${deduction} mm)`;
      } else {
        bendCount = 0;
        deduction = 0;
        description = "Single straight leg (0 bends)";
      }
    }

    const netLength = Math.max(0, Math.round(grossSum - deduction));
    return { grossSum, deduction, netLength, bendCount, description };
  };

  const calcCutLengthFromDims = (
    shape: string,
    dia: number,
    dims?: Record<string, number | undefined>,
    fallbackLen?: number,
    activeLegs?: string[],
  ): number => {
    const calc = calculateElongationDeduction(shape, dia, dims, activeLegs || legColumns);
    return calc.grossSum > 0 ? calc.netLength : fallbackLen || 0;
  };

  const handleAddLegColumn = () => {
    const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
    const lastCol = legColumns[legColumns.length - 1] || "E";
    const nextIndex = ALPHABET.indexOf(lastCol) + 1;
    if (nextIndex < ALPHABET.length) {
      const nextLetter = ALPHABET[nextIndex];
      setLegColumns((prev) => [...prev, nextLetter]);
      toast.success(`Added Leg ${nextLetter} column`);
    } else {
      toast.warning("Maximum leg columns reached.");
    }
  };

  const handleRemoveLastLegColumn = () => {
    if (legColumns.length <= 2) {
      toast.warning("At least 2 leg dimensions (A and B) are required.");
      return;
    }
    const removedLeg = legColumns[legColumns.length - 1];
    const newCols = legColumns.slice(0, -1);
    setLegColumns(newCols);
    setBbsRows((prev) =>
      prev.map((r) => {
        const newDims = { ...(r.dims || {}) };
        delete newDims[removedLeg];
        const newLen = calcCutLengthFromDims(r.shape, r.dia, newDims, r.length, newCols);
        const newWeight = calcRowWeight(r.dia, newLen, r.qty);
        return {
          ...r,
          dims: newDims,
          length: newLen,
          weight: newWeight,
        };
      }),
    );
    toast.info(`Removed Leg ${removedLeg}`);
  };

  const handleRevertLegs = () => {
    setLegColumns(DEFAULT_LEGS);
    setBbsRows((prev) =>
      prev.map((r) => {
        const newDims: Record<string, number | undefined> = {};
        for (const k of DEFAULT_LEGS) {
          if (r.dims?.[k] !== undefined) newDims[k] = r.dims[k];
        }
        const newLen = calcCutLengthFromDims(r.shape, r.dia, newDims, r.length, DEFAULT_LEGS);
        const newWeight = calcRowWeight(r.dia, newLen, r.qty);
        return {
          ...r,
          dims: newDims,
          length: newLen,
          weight: newWeight,
        };
      }),
    );
    toast.success("Reverted leg dimensions to standard A, B, C, D, E");
  };

  // Helper to get formatted element type label
  const getElementTypeName = (typeId: string): string => {
    switch (typeId) {
      case "column":
        return "Column / Posts";
      case "footing":
        return "Footing / Pocket Base";
      case "retaining":
        return "Retaining Wall";
      case "hollow_core":
        return "Hollow Core / Wall Panel";
      case "coping":
        return "Wall Coping Beam";
      case "channel":
        return "U-Drain Channel";
      case "cover":
        return "Drain Cover Slab";
      case "pit":
        return "Collection Pit / Sump";
      case "culvert":
        return "Box Culvert Cell";
      default:
        return typeId.replace(/[_-]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
    }
  };

  // Helper to apply element-type names and marks
  const applyElementType = (sys: "wall" | "drain", typeId: string) => {
    const isCustom = creationMode === "customized";
    const prefix = isCustom ? "Custom " : "";

    if (sys === "wall") {
      setWallSubtype(typeId as WallElementTypeId);
      switch (typeId) {
        case "column":
          setProductName(`${prefix}Precast Column`);
          setDrawingNo(isCustom ? "CW-COL-CUST-01" : "CW-COL-01");
          setWallH(3400);
          setWallW(350);
          setWallD(450);
          break;
        case "footing":
          setProductName(`${prefix}Precast Footing`);
          setDrawingNo(isCustom ? "CW-FTG-CUST-01" : "CW-FTG-01");
          setFtgL(1500);
          setFtgW(1000);
          setFtgH(650);
          setFtgBaseT(250);
          setFtgPocketL(450);
          setFtgPocketW(350);
          setFtgPocketD(400);
          break;
        case "retaining":
          setProductName(`${prefix}Precast Retaining Wall`);
          setDrawingNo(isCustom ? "CW-RW-CUST-01" : "CW-RW-01");
          setRetStemH(2400);
          setRetLength(3000);
          setRetStemT(150);
          setRetBaseW(1200);
          setRetBaseT(200);
          setRetHasWeep(true);
          setRetWeepDia(75);
          setRetWeepSpacing(1000);
          break;
        case "hollow_core":
          setProductName(`${prefix}Precast Wall Panel`);
          setDrawingNo(isCustom ? "CW-HCS-CUST-01" : "CW-HCS-01");
          setPanH(1200);
          setPanL(3000);
          setPanT(120);
          setPanHasTongueGroove(true);
          setPanHasLiftingSockets(true);
          setPanStrands(10);
          break;
        case "coping":
          setProductName(`${prefix}Precast Wall Coping Beam`);
          setDrawingNo(isCustom ? "CW-COP-CUST-01" : "CW-COP-01");
          setCopL(3000);
          setCopW(250);
          setCopH(150);
          setCopHasDrip(true);
          setCopHasChamfer(true);
          break;
        default: {
          const formatted = typeId.replace(/[_-]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
          setProductName(`${prefix}Precast ${formatted}`);
          const codePrefix =
            typeId
              .replace(/[^a-zA-Z0-9]/g, "")
              .slice(0, 4)
              .toUpperCase() || "EL";
          setDrawingNo(isCustom ? `CW-${codePrefix}-CUST-01` : `CW-${codePrefix}-01`);
          break;
        }
      }
    } else {
      setDrainSubtype(typeId as DrainElementTypeId);
      switch (typeId) {
        case "channel":
          setProductName(`${prefix}Precast U-Drain`);
          setDrawingNo(isCustom ? "USD-CH-CUST-01" : "USD-CH-01");
          break;
        case "cover":
          setProductName(`${prefix}Precast Drain Cover Slab`);
          setDrawingNo(isCustom ? "USD-CV-CUST-01" : "USD-CV-01");
          break;
        case "pit":
          setProductName(`${prefix}Precast Collection Pit`);
          setDrawingNo(isCustom ? "USD-PIT-CUST-01" : "USD-PIT-01");
          break;
        case "culvert":
          setProductName(`${prefix}Precast Box Culvert`);
          setDrawingNo(isCustom ? "USD-BOX-CUST-01" : "USD-BOX-01");
          break;
        default: {
          const formatted = typeId.replace(/[_-]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
          setProductName(`${prefix}Precast ${formatted}`);
          const codePrefix =
            typeId
              .replace(/[^a-zA-Z0-9]/g, "")
              .slice(0, 4)
              .toUpperCase() || "DR";
          setDrawingNo(isCustom ? `USD-${codePrefix}-CUST-01` : `USD-${codePrefix}-01`);
          break;
        }
      }
    }
  };

  const handleAddCustomElementType = () => {
    const trimmed = newCustomTypeName.trim();
    if (!trimmed) return;
    const normalizedId = trimmed.toLowerCase().replace(/\s+/g, "_");
    if (!customElementTypes.includes(normalizedId)) {
      setCustomElementTypes([...customElementTypes, normalizedId]);
    }
    applyElementType(productKey, normalizedId);
    setNewCustomTypeName("");
    setShowAddCustomType(false);
    toast.success(`Added "${trimmed}" as new precast element type!`);
  };

  // Switch category
  const handleProductKeyChange = (key: "wall" | "drain") => {
    setProductKey(key);
    if (key === "wall") {
      applyElementType("wall", wallSubtype);
    } else {
      applyElementType("drain", drainSubtype);
    }
  };

  // Switch creation mode
  const handleModeChange = (mode: CreationMode) => {
    setCreationMode(mode);
    const activeSub = productKey === "wall" ? wallSubtype : drainSubtype;
    applyElementType(productKey, activeSub);
    if (mode === "customized") {
      setHasBlockout(true);
    }
  };

  const updateBbsRow = (id: string, updates: Partial<BbsRow>) => {
    setBbsRows((prev) =>
      prev.map((r) => {
        if (r.id !== id) return r;
        const newDia = updates.dia !== undefined ? updates.dia : r.dia;
        const newShape = updates.shape !== undefined ? updates.shape : r.shape;
        const newDims =
          updates.dims !== undefined ? { ...(r.dims || {}), ...updates.dims } : r.dims || {};
        let newLen = updates.length !== undefined ? updates.length : r.length;

        // Recalculate cutting length with elongation deduction when dims, shape, or dia change
        if (
          updates.dims !== undefined ||
          updates.shape !== undefined ||
          updates.dia !== undefined
        ) {
          const calcInfo = calculateElongationDeduction(newShape, newDia, newDims, legColumns);
          if (calcInfo.grossSum > 0) {
            newLen = calcInfo.netLength;
          }
        }

        const newQty = updates.qty !== undefined ? updates.qty : r.qty;
        const newWeight = calcRowWeight(newDia, newLen, newQty);
        return {
          ...r,
          ...updates,
          dia: newDia,
          shape: newShape,
          dims: newDims,
          length: newLen,
          qty: newQty,
          weight: newWeight,
        };
      }),
    );
  };

  const addBbsRow = () => {
    const newId = `b-${Date.now()}-${Math.random().toString(36).substring(2, 5)}`;
    const initialDims: Record<string, number> = { A: 1000 };
    legColumns.forEach((c) => {
      if (c !== "A") initialDims[c] = 0;
    });
    const newRow: BbsRow = {
      id: newId,
      mark: `M${bbsRows.length + 1}`,
      dia: 12,
      shape: "M_00",
      dims: initialDims,
      qty: 1,
      length: 1000,
      weight: calcRowWeight(12, 1000, 1),
      notes: "",
    };
    setBbsRows((prev) => [...prev, newRow]);
  };

  const removeBbsRow = (id: string) => {
    setBbsRows((prev) => prev.filter((r) => r.id !== id));
  };

  const handleAddCustomShape = () => {
    const trimmed = newShapeCodeName.trim().toUpperCase();
    if (!trimmed) return;
    if (!customShapeCodes.includes(trimmed)) {
      setCustomShapeCodes([...customShapeCodes, trimmed]);
    }
    if (targetRowForNewShape) {
      updateBbsRow(targetRowForNewShape, { shape: trimmed });
    }
    setNewShapeCodeName("");
    setTargetRowForNewShape(null);
    setNewShapeModalOpen(false);
    toast.success(`Added custom shape code "${trimmed}"!`);
  };

  // Parse pasted CSV/TSV BBS text
  const handleApplyPastedBbs = () => {
    if (!bbsPasteText.trim()) return;
    const lines = bbsPasteText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const parsed: BbsRow[] = [];

    lines.forEach((line, idx) => {
      const lower = line.toLowerCase();
      if (lower.includes("mark") || lower.includes("shape") || lower.startsWith("#")) return;
      const parts = line.split(/[,\t|]+/).map((p) => p.trim());
      if (parts.length < 2) return;

      const mark = parts[0] || `B${idx + 1}`;
      let dia = 12;
      let qty = 1;
      let length = 1000;
      let shape = "M_00";
      let notes = parts[parts.length - 1] || "";

      const diaCandidate = parseFloat(parts[1]?.replace(/[^\d.]/g, "") || "");
      if (!isNaN(diaCandidate) && diaCandidate >= 6 && diaCandidate <= 50) {
        dia = Math.round(diaCandidate);
      }

      if (parts[2]) {
        const qCandidate = parseInt(parts[2].replace(/[^\d]/g, ""), 10);
        if (!isNaN(qCandidate) && qCandidate > 0) qty = qCandidate;
      }
      if (parts[3]) {
        const lenCandidate = parseFloat(parts[3].replace(/[^\d.]/g, ""));
        if (!isNaN(lenCandidate) && lenCandidate > 0) length = lenCandidate;
      }

      parsed.push({
        id: `p-${Date.now()}-${idx}`,
        mark,
        dia,
        shape,
        qty,
        length,
        weight: calcRowWeight(dia, length, qty),
        notes,
      });
    });

    if (parsed.length > 0) {
      setBbsRows((prev) => [...prev, ...parsed]);
      toast.success(`Imported ${parsed.length} rebar schedule lines!`);
      setBbsPasteModalOpen(false);
      setBbsPasteText("");
    } else {
      toast.error("Could not parse valid rebar rows. Please check format.");
    }
  };

  // Handle uploaded file
  const handleFileProcess = async (uploadedFile: File) => {
    setFile(uploadedFile);
    setFileName(uploadedFile.name);
    const szMb = (uploadedFile.size / (1024 * 1024)).toFixed(2);
    setFileSize(`${szMb} MB`);

    // Attach drawing file via storage upload or high-fidelity base64 data-url
    try {
      const uploadToast = toast.loading(`Attaching drawing "${uploadedFile.name}"...`);
      const res = await uploadDrawingFile(uploadedFile, "standard-products");
      if (res?.fileUrl) {
        setDrawingFileUrl(res.fileUrl);
        toast.success(`✓ Technical drawing attached!`, { id: uploadToast });
      } else {
        toast.dismiss(uploadToast);
      }
    } catch (uploadErr) {
      console.warn("Upload drawing error:", uploadErr);
    }

    const ext = uploadedFile.name.split(".").pop()?.toLowerCase();
    if (ext === "pdf") setFileType("pdf");
    else if (ext === "dwg") setFileType("dwg");
    else if (ext === "dxf") setFileType("dxf");
    else if (ext === "png") setFileType("png");
    else if (ext === "jpg" || ext === "jpeg") setFileType("jpg");
    else setFileType("manual");

    const cleanBase = uploadedFile.name.replace(/\.[^/.]+$/, "");
    setDrawingNo(cleanBase.toUpperCase());

    const upper = cleanBase.toUpperCase();
    if (upper.includes("COL") || upper.includes("POST")) {
      setProductKey("wall");
      applyElementType("wall", "column");
    } else if (upper.includes("FOOTING") || upper.includes("PF-")) {
      setProductKey("wall");
      applyElementType("wall", "footing");
    } else if (upper.includes("HCS") || upper.includes("PANEL")) {
      setProductKey("wall");
      applyElementType("wall", "hollow_core");
    } else if (upper.includes("COPING") || upper.includes("CAP")) {
      setProductKey("wall");
      applyElementType("wall", "coping");
    } else if (upper.includes("CULVERT") || upper.includes("BOX")) {
      setProductKey("drain");
      applyElementType("drain", "culvert");
    } else if (upper.includes("PIT") || upper.includes("SUMP")) {
      setProductKey("drain");
      applyElementType("drain", "pit");
    } else if (upper.includes("COVER") || upper.includes("SLAB")) {
      setProductKey("drain");
      applyElementType("drain", "cover");
    } else if (upper.includes("DRAIN") || upper.includes("USD") || upper.includes("CHANNEL")) {
      setProductKey("drain");
      applyElementType("drain", "channel");
    }

    if (ext === "dxf") {
      try {
        const text = await uploadedFile.text();
        const data = parseDxfContent(text, uploadedFile.name);
        if (data.drawingTitle) setProductName(data.drawingTitle);
        if (data.dimensions) {
          if (data.dimensions.height) setWallH(data.dimensions.height);
          if (data.dimensions.width) setWallW(data.dimensions.width);
          if (data.dimensions.depth) setWallD(data.dimensions.depth);
          if (data.dimensions.clearWidth) setClearW(data.dimensions.clearWidth);
          if (data.dimensions.clearDepth) setClearD(data.dimensions.clearDepth);
        }
        if (data.bbsRows && data.bbsRows.length > 0) {
          setBbsRows(
            data.bbsRows.map((r, i) => ({
              id: `dxf-${i}`,
              mark: r.mark,
              dia: r.dia,
              shape: r.shape,
              qty: r.qty,
              length: r.length,
              weight: r.weight ?? calcRowWeight(r.dia, r.length, r.qty),
            })),
          );
        }
        toast.success("Auto-extracted drawing dimensions & rebar schedule from DXF!");
      } catch {}
    } else {
      toast.info(`Uploaded ${uploadedFile.name}.`);
    }
  };

  // Live Metric Calculations - Only compute when actual measurements are entered
  const metrics = useMemo(() => {
    let concVol = 0;
    let dimStr = "";

    const numWallW = typeof wallW === "number" ? wallW : 0;
    const numWallD = typeof wallD === "number" ? wallD : 0;
    const numWallH = typeof wallH === "number" ? wallH : 0;
    const numWallT = typeof wallT === "number" ? wallT : 0;

    const numClearW = typeof clearW === "number" ? clearW : 0;
    const numClearD = typeof clearD === "number" ? clearD : 0;
    const numUnitLength = typeof unitLength === "number" ? unitLength : 0;
    const numWallThick = typeof wallThick === "number" ? wallThick : 0;
    const numBaseThick = typeof baseThick === "number" ? baseThick : 0;
    const numCoverThick = typeof coverThick === "number" ? coverThick : 0;

    const hasWallDims = numWallW > 0 && numWallH > 0;
    const hasDrainDims = numClearW > 0 && numClearD > 0 && numUnitLength > 0;

    if (productKey === "wall") {
      if (wallSubtype === "retaining") {
        const sH = typeof retStemH === "number" ? retStemH : 2400;
        const sL = typeof retLength === "number" ? retLength : 3000;
        const sT = typeof retStemT === "number" ? retStemT : 150;
        const bW = typeof retBaseW === "number" ? retBaseW : 1200;
        const bT = typeof retBaseT === "number" ? retBaseT : 200;
        concVol = Math.round(((sL * sT * sH + sL * bW * bT) / 1e9) * 100) / 100;
        dimStr = `${sL} × ${sH} × ${sT} mm (Base: ${bW} × ${bT} mm)`;
      } else if (wallSubtype === "hollow_core") {
        const pH = typeof panH === "number" ? panH : 1200;
        const pL = typeof panL === "number" ? panL : 3000;
        const pT = typeof panT === "number" ? panT : 120;
        concVol = Math.round(((pL * pT * pH * 0.85) / 1e9) * 100) / 100;
        dimStr = `${pL} × ${pH} × ${pT} mm`;
      } else if (wallSubtype === "coping") {
        const cL = typeof copL === "number" ? copL : 3000;
        const cW = typeof copW === "number" ? copW : 250;
        const cH = typeof copH === "number" ? copH : 150;
        concVol = Math.round(((cL * cW * cH) / 1e9) * 100) / 100;
        dimStr = `${cL} × ${cW} × ${cH} mm`;
      } else if (wallSubtype === "footing") {
        const fL = typeof ftgL === "number" ? ftgL : 1500;
        const fW = typeof ftgW === "number" ? ftgW : 1000;
        const fH = typeof ftgH === "number" ? ftgH : 650;
        const bT = typeof ftgBaseT === "number" ? ftgBaseT : 250;
        const basePadVol = (fL * fW * bT) / 1e9;
        const pedVol = ((fL * 0.4) * (fW * 0.4) * Math.max(100, fH - bT)) / 1e9;
        concVol = Math.round((basePadVol + pedVol) * 100) / 100;
        dimStr = `${fL} × ${fW} × ${fH} mm`;
      } else {
        const numWallW = typeof wallW === "number" ? wallW : 350;
        const numWallH = typeof wallH === "number" ? wallH : 3400;
        const numWallD = typeof wallD === "number" ? wallD : 450;
        concVol = Math.round(((numWallW * numWallD * numWallH) / 1e9) * 0.92 * 100) / 100;
        dimStr = `${numWallW} × ${numWallD} × ${numWallH} mm`;
      }
    } else {
      if (drainSubtype === "cover") {
        const cL = typeof coverSlabL === "number" ? coverSlabL : 1000;
        const cW = typeof coverSlabW === "number" ? coverSlabW : 800;
        const cT = typeof coverSlabT === "number" ? coverSlabT : 150;
        concVol = Math.round(((cL * cW * cT) / 1e9) * 100) / 100;
        dimStr = `${cL} × ${cW} × ${cT} mm`;
      } else if (drainSubtype === "culvert") {
        const span = typeof culvertSpan === "number" ? culvertSpan : 1200;
        const rise = typeof culvertRise === "number" ? culvertRise : 1200;
        const cL = typeof culvertL === "number" ? culvertL : 2000;
        const sT = typeof culvertSlabT === "number" ? culvertSlabT : 150;
        const wT = typeof culvertWallT === "number" ? culvertWallT : 150;
        const outW = span + 2 * wT;
        const outH = rise + 2 * sT;
        const gross = (outW * outH * cL) / 1e9;
        const hollow = (span * rise * cL) / 1e9;
        concVol = Math.round((gross - hollow) * 100) / 100;
        dimStr = `${span} × ${rise} × ${cL} mm (Outer: ${outW} × ${outH} mm)`;
      } else if (drainSubtype === "pit") {
        const pL = typeof pitClearL === "number" ? pitClearL : 1800;
        const pW = typeof pitClearW === "number" ? pitClearW : 1200;
        const pD = typeof pitClearD === "number" ? pitClearD : 1500;
        const wT = typeof pitWallT === "number" ? pitWallT : 150;
        const bT = typeof pitBaseT === "number" ? pitBaseT : 200;
        const outL = pL + 2 * wT;
        const outW = pW + 2 * wT;
        const outH = pD + bT;
        const gross = (outL * outW * outH) / 1e9;
        const hollow = (pL * pW * pD) / 1e9;
        concVol = Math.round((gross - hollow) * 100) / 100;
        dimStr = `${pL} × ${pW} × ${pD} mm (Clear)`;
      } else {
        const numClearW = typeof clearW === "number" ? clearW : 600;
        const numClearD = typeof clearD === "number" ? clearD : 450;
        const numUnitLength = typeof unitLength === "number" ? unitLength : 1500;
        const numWallThick = typeof wallThick === "number" ? wallThick : 100;
        const numBaseThick = typeof baseThick === "number" ? baseThick : 100;
        const numCoverThick = typeof coverThick === "number" ? coverThick : 150;
        const outerW = numClearW + 2 * numWallThick;
        const outerD = numClearD + numBaseThick;
        const gross = (outerW * outerD * numUnitLength) / 1e9;
        const inner = (numClearW * numClearD * numUnitLength) / 1e9;
        const coverVol = hasCover ? (outerW * numCoverThick * numUnitLength) / 1e9 : 0;
        concVol = Math.round((gross - inner + coverVol) * 100) / 100;
        dimStr = `${outerW} × ${outerD} × ${numUnitLength} mm`;
      }
    }

    const totalSteelKg = Math.round(bbsRows.reduce((sum, r) => sum + (r.weight || 0), 0) * 10) / 10;
    const totalWeightTons =
      concVol > 0 ? Math.round((concVol * 2.4 + totalSteelKg / 1000) * 100) / 100 : 0;
    const steelDensity = concVol > 0 ? Math.round(totalSteelKg / concVol) : 0;

    return {
      concreteVol: concVol,
      totalSteelKg,
      totalWeightTons,
      steelDensity,
      dimensions: dimStr,
      hasDimensions: productKey === "wall" ? hasWallDims : hasDrainDims,
    };
  }, [
    productKey,
    wallSubtype,
    drainSubtype,
    wallW,
    wallD,
    wallH,
    wallT,
    clearW,
    clearD,
    unitLength,
    wallThick,
    baseThick,
    coverThick,
    hasCover,
    bbsRows,
  ]);

  // Save handler
  const handleSaveAndOpen = async (openIn3D: boolean = true) => {
    if (!productName.trim()) {
      toast.error("Please enter a valid product name.");
      return;
    }

    const compiledInputs: Inputs = {};
    const compiledFeatures: string[] = [];
    const isCustom = creationMode === "customized";

    compiledInputs["creationMode"] = creationMode;
    compiledInputs["isCustom"] = isCustom ? 1 : 0;

    const finalWallW = typeof wallW === "number" ? wallW : 350;
    const finalWallH = typeof wallH === "number" ? wallH : 3000;
    const finalWallD = typeof wallD === "number" ? wallD : 450;
    const finalWallT = typeof wallT === "number" ? wallT : 150;

    if (productKey === "wall") {
      compiledInputs["elementType"] = wallSubtype;
      compiledInputs["drawingName"] = productName;
      compiledInputs["drawingNo"] = drawingNo || "CW-CUSTOM-01";
      compiledInputs["grade"] = concreteGrade;

      if (wallSubtype === "retaining") {
        const sH = typeof retStemH === "number" ? retStemH : 2400;
        const sL = typeof retLength === "number" ? retLength : 3000;
        const sT = typeof retStemT === "number" ? retStemT : 150;
        const bW = typeof retBaseW === "number" ? retBaseW : 1200;
        const bT = typeof retBaseT === "number" ? retBaseT : 200;
        compiledInputs["stemHeight"] = sH;
        compiledInputs["height"] = sH;
        compiledInputs["length"] = sL;
        compiledInputs["unitLength"] = sL;
        compiledInputs["width"] = sL;
        compiledInputs["stemT"] = sT;
        compiledInputs["thickness"] = sT;
        compiledInputs["baseWidth"] = bW;
        compiledInputs["baseLength"] = sL;
        compiledInputs["baseThickness"] = bT;
        compiledInputs["hasWeepholes"] = retHasWeep ? 1 : 0;
        compiledInputs["weepholeDia"] = retWeepDia || 75;
        compiledInputs["weepholeSpacing"] = retWeepSpacing || 1000;
        compiledInputs["profile"] = retProfile;
        compiledFeatures.push(
          `Precast Cantilever Retaining Wall (${sL}x${sH}x${sT}mm stem)`,
          `Monolithic Base Footing Pad (${bW}mm wide x ${bT}mm thick)`,
          retHasWeep ? `${retWeepDia || 75}mm Drainage Weepholes @ ${retWeepSpacing || 1000}mm C/C` : "Solid Stem (No Weepholes)",
          `${concreteGrade} High Strength Precast Concrete`,
        );
      } else if (wallSubtype === "hollow_core") {
        const pH = typeof panH === "number" ? panH : 1200;
        const pL = typeof panL === "number" ? panL : 3000;
        const pT = typeof panT === "number" ? panT : 120;
        compiledInputs["height"] = pH;
        compiledInputs["length"] = pL;
        compiledInputs["unitLength"] = pL;
        compiledInputs["width"] = pL;
        compiledInputs["thickness"] = pT;
        compiledInputs["hasTongueGroove"] = panHasTongueGroove ? 1 : 0;
        compiledInputs["hasLiftingSockets"] = panHasLiftingSockets ? 1 : 0;
        compiledInputs["numStrands"] = panStrands || 10;
        compiledFeatures.push(
          `Prestressed Precast Wall Panel (${pL}x${pH}x${pT}mm)`,
          panHasTongueGroove ? "Interlocking Tongue & Groove Joint" : "Square Joint Edge",
          panHasLiftingSockets ? "2 Nos RD20 Cast-in Lifting Sockets" : "Standard Lifting Points",
          `${panStrands || 10} Nos High-Tensile Strands`,
          `${concreteGrade} Concrete Grade`,
        );
      } else if (wallSubtype === "coping") {
        const cL = typeof copL === "number" ? copL : 3000;
        const cW = typeof copW === "number" ? copW : 250;
        const cH = typeof copH === "number" ? copH : 150;
        compiledInputs["length"] = cL;
        compiledInputs["unitLength"] = cL;
        compiledInputs["width"] = cW;
        compiledInputs["height"] = cH;
        compiledInputs["thickness"] = cH;
        compiledInputs["hasDripGroove"] = copHasDrip ? 1 : 0;
        compiledInputs["hasChamfer"] = copHasChamfer ? 1 : 0;
        compiledFeatures.push(
          `Precast Wall Coping Cap Beam (${cL}x${cW}x${cH}mm)`,
          copHasChamfer ? "Apex Watershed Chamfer Profile" : "Flat Cap",
          copHasDrip ? "Continuous Underside Drip Throat Grooves" : "Plain Underside",
          `${concreteGrade} Concrete Grade`,
        );
      } else if (wallSubtype === "footing") {
        const fL = typeof ftgL === "number" ? ftgL : 1500;
        const fW = typeof ftgW === "number" ? ftgW : 1000;
        const fH = typeof ftgH === "number" ? ftgH : 650;
        const bT = typeof ftgBaseT === "number" ? ftgBaseT : 250;
        const pL = typeof ftgPocketL === "number" ? ftgPocketL : 450;
        const pW = typeof ftgPocketW === "number" ? ftgPocketW : 350;
        const pD = typeof ftgPocketD === "number" ? ftgPocketD : 400;
        compiledInputs["baseLength"] = fL;
        compiledInputs["baseWidth"] = fW;
        compiledInputs["height"] = fH;
        compiledInputs["baseThickness"] = bT;
        compiledInputs["pocketLength"] = pL;
        compiledInputs["pocketWidth"] = pW;
        compiledInputs["pocketDepth"] = pD;
        compiledInputs["pedestalWallT"] = 125;
        compiledFeatures.push(
          `Precast Stepped Pocket Footing (${fL}x${fW}x${fH}mm)`,
          `Column Socket Cavity (${pL}x${pW}x${pD}mm)`,
          `${bT}mm Monolithic Base Footing Pad`,
          `${concreteGrade} Concrete Grade`,
        );
      } else {
        compiledInputs["height"] = finalWallH;
        compiledInputs["width"] = finalWallW;
        compiledInputs["depth"] = finalWallD;
        compiledInputs["thickness"] = finalWallD;
        compiledInputs["grooveWidth"] = typeof grooveW === "number" ? grooveW : 150;
        compiledInputs["grooveDepth"] = typeof grooveD === "number" ? grooveD : 115;
        compiledInputs["socketEmbed"] = typeof socketEmbed === "number" ? socketEmbed : 1150;
        compiledInputs["topSleeveDia"] = typeof topSleeveDia === "number" ? topSleeveDia : 75;
        compiledInputs["isPT"] = isPT ? 1 : 0;
        compiledFeatures.push(
          `${finalWallW}x${finalWallD}mm Precast Column Profile`,
          `${grooveW || 150}x${grooveD || 115}mm Side Grooves`,
          isPT ? "Post-Tensioned (PT) Strands Column" : "Standard Reinforced Column",
          `${concreteGrade} Concrete Grade`,
        );
      }
    } else {
      // Drain
      compiledInputs["elementType"] = drainSubtype;
      compiledInputs["drawingName"] = productName;
      compiledInputs["drawingNo"] = drawingNo || "USD-CUSTOM-01";
      compiledInputs["grade"] = concreteGrade;

      if (drainSubtype === "cover") {
        const cL = typeof coverSlabL === "number" ? coverSlabL : 1000;
        const cW = typeof coverSlabW === "number" ? coverSlabW : 800;
        const cT = typeof coverSlabT === "number" ? coverSlabT : 150;
        compiledInputs["unitLength"] = cL;
        compiledInputs["length"] = cL;
        compiledInputs["clearWidth"] = cW;
        compiledInputs["width"] = cW;
        compiledInputs["coverT"] = cT;
        compiledInputs["thickness"] = cT;
        compiledInputs["hasHandHoles"] = coverHasHandHoles ? 1 : 0;
        compiledFeatures.push(
          `Heavy-Duty Drain Cover Slab (${cL}x${cW}x${cT}mm)`,
          coverHasHandHoles ? "2 Nos Recessed Lifting Hand-holes" : "Plain Top Surface",
          `${concreteGrade} Concrete Grade`,
        );
      } else if (drainSubtype === "culvert") {
        const span = typeof culvertSpan === "number" ? culvertSpan : 1200;
        const rise = typeof culvertRise === "number" ? culvertRise : 1200;
        const cL = typeof culvertL === "number" ? culvertL : 2000;
        const sT = typeof culvertSlabT === "number" ? culvertSlabT : 150;
        const wT = typeof culvertWallT === "number" ? culvertWallT : 150;
        compiledInputs["clearWidth"] = span;
        compiledInputs["span"] = span;
        compiledInputs["clearDepth"] = rise;
        compiledInputs["rise"] = rise;
        compiledInputs["unitLength"] = cL;
        compiledInputs["baseT"] = sT;
        compiledInputs["coverT"] = sT;
        compiledInputs["wallT"] = wT;
        compiledInputs["haunch"] = culvertHaunch || 100;
        compiledFeatures.push(
          `Monolithic Precast Box Culvert ${span}x${rise}mm (${cL}mm Length)`,
          `${wT}mm Walls & ${sT}mm Slabs with ${culvertHaunch || 100}mm Corner Haunches`,
          `${concreteGrade} Concrete Grade`,
        );
      } else if (drainSubtype === "pit") {
        const pL = typeof pitClearL === "number" ? pitClearL : 1800;
        const pW = typeof pitClearW === "number" ? pitClearW : 1200;
        const pD = typeof pitClearD === "number" ? pitClearD : 1500;
        const wT = typeof pitWallT === "number" ? pitWallT : 150;
        const bT = typeof pitBaseT === "number" ? pitBaseT : 200;
        compiledInputs["unitLength"] = pL;
        compiledInputs["length"] = pL;
        compiledInputs["clearWidth"] = pW;
        compiledInputs["width"] = pW;
        compiledInputs["clearDepth"] = pD;
        compiledInputs["wallT"] = wT;
        compiledInputs["baseT"] = bT;
        compiledFeatures.push(
          `Precast Collection Pit / Sump Chamber (${pL}x${pW}x${pD}mm Clear)`,
          `${wT}mm Monolithic Walls & ${bT}mm Bottom Slab`,
          `${concreteGrade} Concrete Grade`,
        );
      } else {
        const finalClearW = typeof clearW === "number" ? clearW : 600;
        const finalClearD = typeof clearD === "number" ? clearD : 450;
        const finalUnitL = typeof unitLength === "number" ? unitLength : 1500;
        const finalWallThick = typeof wallThick === "number" ? wallThick : 100;
        const finalBaseThick = typeof baseThick === "number" ? baseThick : 100;
        const finalCoverThick = typeof coverThick === "number" ? coverThick : 150;
        compiledInputs["clearWidth"] = finalClearW;
        compiledInputs["clearDepth"] = finalClearD;
        compiledInputs["unitLength"] = finalUnitL;
        compiledInputs["wallT"] = finalWallThick;
        compiledInputs["baseT"] = finalBaseThick;
        compiledInputs["coverT"] = finalCoverThick;
        compiledInputs["cover"] = hasCover ? "Yes" : "No";
        compiledInputs["hasCover"] = hasCover ? 1 : 0;
        compiledFeatures.push(
          `Precast U-Drain ${finalClearW}x${finalClearD}mm Clear (${finalUnitL}mm length)`,
          hasCover ? `Includes ${finalCoverThick}mm Precast Cover Slab` : "Open Channel",
          `${concreteGrade} Concrete Grade`,
        );
        compiledInputs["load"] = drainDuty;
        compiledInputs["width"] = finalClearW + 2 * finalWallThick;
        compiledInputs["depth"] = finalClearD + finalBaseThick;
        compiledInputs["height"] = finalClearD + finalBaseThick;
      }
    }

    // Customized engineering attributes
    if (isCustom) {
      if (hasBlockout) {
        compiledInputs["blockoutDiameter"] = blockoutDia;
        compiledInputs["blockoutFace"] = blockoutFace;
        compiledInputs["blockoutX"] = typeof blockoutX === "number" ? blockoutX : 0;
        compiledInputs["blockoutZ"] = typeof blockoutZ === "number" ? blockoutZ : 0;
        compiledFeatures.push(`Bespoke Ø${blockoutDia}mm Pipe Blockout (${blockoutFace} face)`);
      }

      if (siteCutType !== "square") {
        compiledInputs["siteCutType"] = siteCutType;
        compiledInputs["siteCutAngle"] = siteCutAngle;
        compiledFeatures.push(
          `Site Adaptation Cut: ${siteCutType.replace("_", " ").toUpperCase()}`,
        );
      }

      compiledInputs["customLifting"] = customLifting;
      if (customRemark.trim()) {
        compiledInputs["customRemark"] = customRemark.trim();
        compiledFeatures.push(`Note: ${customRemark.trim()}`);
      }
    }

    const customBbsJson = JSON.stringify(bbsRows);
    compiledInputs["customBBS"] = customBbsJson;

    const finalDwgUrl =
      drawingFileUrl ||
      (initialItem?.inputs?.["drawing_file_url"]
        ? String(initialItem.inputs["drawing_file_url"])
        : (initialItem as any)?.drawing_file_url || "");
    if (finalDwgUrl) {
      compiledInputs["drawing_file_url"] = finalDwgUrl;
    }

    const savedItem: CustomizedItem = {
      id: initialItem?.id || `${isCustom ? "cust" : "std"}-${productKey}-${Date.now()}`,
      productKey,
      name: productName,
      drawingNo: drawingNo || `DWG-${Date.now().toString().slice(-4)}`,
      fileName: fileName || `${productName}.pdf`,
      fileType: fileType === "manual" ? "pdf" : (fileType as any),
      createdAt: initialItem?.createdAt || new Date().toISOString(),
      inputs: compiledInputs,
      customBBS: customBbsJson,
      metrics: {
        concrete: metrics.concreteVol,
        steel: metrics.totalSteelKg,
        weight: metrics.totalWeightTons,
        dimensions: metrics.dimensions || "-",
      },
      features: compiledFeatures,
      isUserEdited: true,
    };

    // 1. Save to customized database
    saveCustomizedItem(savedItem);

    // 2. Also save to standard product catalog
    try {
      await saveRevitStandardProduct({
        id: savedItem.id,
        code: savedItem.drawingNo,
        name: savedItem.name,
        category: productKey === "wall" ? "Compound Walls" : "Drains",
        subCategory: productKey === "wall" ? wallSubtype : drainSubtype,
        price: productKey === "wall" ? 4200 : 3800,
        unit: "unit",
        concrete_grade: concreteGrade,
        volume: metrics.concreteVol,
        steel_weight: metrics.totalSteelKg,
        weight: `${metrics.totalWeightTons} Tons`,
        drawing_number: savedItem.drawingNo,
        drawing_title: productName,
        drawing_file_name: fileName || `${productName}.pdf`,
        drawing_file_url: finalDwgUrl,
        specs: {
          dimensions: metrics.dimensions || "-",
          concreteGrade: concreteGrade,
          volume: metrics.concreteVol,
          steelWeight: metrics.totalSteelKg,
          weight: `${metrics.totalWeightTons} Tons`,
          rebarSummary: `${bbsRows.length} bar marks, ${metrics.totalSteelKg} kg steel`,
          drawing_file_name: fileName || `${productName}.pdf`,
          drawing_file_url: finalDwgUrl,
          features: compiledFeatures.join(" · "),
          inputs: compiledInputs,
          customBBS: customBbsJson,
        } as any,
        steel_data: {
          rows: bbsRows,
          totalWeightKg: metrics.totalSteelKg,
        },
      });
    } catch (saveErr) {
      console.warn("Standard product save note:", saveErr);
    }

    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("revit-sync-updated"));
      window.dispatchEvent(new CustomEvent("precast:customized_updated", { detail: savedItem }));
      window.dispatchEvent(new Event("storage"));
    }

    toast.success(
      isCustom
        ? `Customized Element "${productName}" saved successfully!`
        : `Standard Product "${productName}" saved successfully!`,
    );

    if (openIn3D) {
      onAddAndOpenIn3D(savedItem);
    }

    onClose();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-2 md:p-3 backdrop-blur-md animate-in fade-in duration-200">
      <div className="relative flex max-h-[90vh] w-full max-w-[92vw] lg:max-w-[1040px] xl:max-w-[1160px] 2xl:max-w-[1220px] flex-col rounded-2xl border border-border bg-card shadow-2xl overflow-hidden">
        {/* Top Header Bar */}
        <div className="flex flex-wrap items-center justify-between border-b border-border bg-muted/40 px-6 py-3.5 gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <span
              className={cn(
                "grid size-10 place-items-center rounded-xl border shadow-xs transition-colors",
                creationMode === "customized"
                  ? "bg-amber-500/10 text-amber-500 border-amber-500/30"
                  : "bg-primary/10 text-primary border-primary/20",
              )}
            >
              {creationMode === "customized" ? (
                <Wrench className="size-5" />
              ) : (
                <FileUp className="size-5" />
              )}
            </span>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-foreground">
                  {initialItem
                    ? creationMode === "customized"
                      ? "Edit Customized Element"
                      : "Edit Standard Product"
                    : creationMode === "customized"
                      ? "Add Customized Element"
                      : "Add Standard Product"}
                </h2>
                <span className="rounded bg-muted px-2 py-0.5 font-mono text-[10px] text-muted-foreground uppercase border border-border">
                  {productKey === "wall" ? "Compound Wall" : "Drain System"}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {/* Dual-Mode Switcher Tab: Standard vs Customized */}
            <div className="flex items-center rounded-lg border border-border bg-background p-1 text-xs">
              <button
                type="button"
                onClick={() => handleModeChange("standard")}
                className={cn(
                  "flex items-center gap-1.5 rounded-md px-3 py-1 font-semibold transition-all cursor-pointer",
                  creationMode === "standard"
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Box className="size-3.5" /> Standard Product
              </button>
              <button
                type="button"
                onClick={() => handleModeChange("customized")}
                className={cn(
                  "flex items-center gap-1.5 rounded-md px-3 py-1 font-semibold transition-all cursor-pointer",
                  creationMode === "customized"
                    ? "bg-amber-500 text-white shadow-xs font-bold"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Wrench className="size-3.5" /> Customized Element
              </button>
            </div>

            {/* Product System Toggle */}
            <div className="flex items-center rounded-lg border border-border bg-background p-1 text-xs">
              <button
                type="button"
                onClick={() => handleProductKeyChange("wall")}
                className={cn(
                  "rounded-md px-2.5 py-1 font-semibold transition-colors cursor-pointer",
                  productKey === "wall"
                    ? "bg-muted font-bold text-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                🧱 Wall
              </button>
              <button
                type="button"
                onClick={() => handleProductKeyChange("drain")}
                className={cn(
                  "rounded-md px-2.5 py-1 font-semibold transition-colors cursor-pointer",
                  productKey === "drain"
                    ? "bg-muted font-bold text-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                🌊 Drain
              </button>
            </div>

            <Button
              variant="ghost"
              size="icon"
              onClick={onClose}
              className="size-8 rounded-lg cursor-pointer text-muted-foreground hover:text-foreground"
              aria-label="Close"
            >
              <X className="size-4" />
            </Button>
          </div>
        </div>

        {/* Wizard Steps Navigation Bar */}
        <div className="flex items-center border-b border-border bg-card px-6 shrink-0 overflow-x-auto">
          <button
            type="button"
            onClick={() => setActiveTab("drawing")}
            className={cn(
              "flex items-center gap-2 border-b-2 py-3 px-4 text-xs font-bold transition-colors cursor-pointer shrink-0",
              activeTab === "drawing"
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            <FileCode className="size-4" /> 1. Element Type & Drawing
            {file && <Check className="size-3.5 text-success" />}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("dimensions")}
            className={cn(
              "flex items-center gap-2 border-b-2 py-3 px-4 text-xs font-bold transition-colors cursor-pointer shrink-0",
              activeTab === "dimensions"
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            <Ruler className="size-4" /> 2. Dimensions{" "}
            {creationMode === "customized" ? "& Customization" : "& Specs"}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("bbs")}
            className={cn(
              "flex items-center gap-2 border-b-2 py-3 px-4 text-xs font-bold transition-colors cursor-pointer shrink-0",
              activeTab === "bbs"
                ? "border-primary text-primary"
                : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            <Table2 className="size-4" /> 3. Bar Bending Schedule (BBS)
            {bbsRows.length > 0 && (
              <span className="rounded bg-muted px-1.5 py-0.2 font-mono text-[9px] text-muted-foreground">
                {bbsRows.length} bars
              </span>
            )}
          </button>
        </div>

        {/* Tab Content Body */}
        <div className="flex-1 overflow-y-auto p-6 min-h-[400px]">
          {/* STEP 1: ELEMENT TYPE DROPDOWN + DRAWING & METADATA */}
          {activeTab === "drawing" && (
            <div className="space-y-5 animate-in fade-in duration-150">
              {/* Precast Element Type Dropdown with Add Custom Option */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-foreground">
                    Precast Element Type *
                  </label>
                  {!showAddCustomType && (
                    <button
                      type="button"
                      onClick={() => setShowAddCustomType(true)}
                      className="text-[11px] font-semibold text-primary hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="size-3" /> Add Custom Element Type
                    </button>
                  )}
                </div>

                {showAddCustomType ? (
                  <div className="flex items-center gap-2 p-2 rounded-lg border border-primary/30 bg-primary/5">
                    <Input
                      type="text"
                      placeholder="Enter custom element type (e.g. Staircase, Fencing Pole, Sunshade)..."
                      value={newCustomTypeName}
                      onChange={(e) => setNewCustomTypeName(e.target.value)}
                      className="h-8 text-xs font-medium bg-background"
                      autoFocus
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleAddCustomElementType();
                        }
                      }}
                    />
                    <Button
                      size="sm"
                      type="button"
                      onClick={handleAddCustomElementType}
                      className="h-8 px-3 text-xs font-semibold cursor-pointer shrink-0"
                    >
                      Save
                    </Button>
                    <Button
                      size="sm"
                      type="button"
                      variant="ghost"
                      onClick={() => {
                        setShowAddCustomType(false);
                        setNewCustomTypeName("");
                      }}
                      className="h-8 px-2 text-xs cursor-pointer shrink-0"
                    >
                      Cancel
                    </Button>
                  </div>
                ) : (
                  <select
                    value={productKey === "wall" ? wallSubtype : drainSubtype}
                    onChange={(e) => {
                      if (e.target.value === "__add_new_type__") {
                        setShowAddCustomType(true);
                      } else {
                        applyElementType(productKey, e.target.value);
                      }
                    }}
                    className="h-10 w-full rounded-lg border border-input bg-card px-3.5 py-2 text-xs font-semibold text-foreground shadow-2xs focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none cursor-pointer"
                  >
                    {productKey === "wall" ? (
                      <>
                        <optgroup label="Standard Compound Wall Types">
                          <option value="column">Column / Posts</option>
                          <option value="footing">Footing / Pocket Base</option>
                          <option value="retaining">Retaining Wall</option>
                          <option value="hollow_core">Hollow Core / Wall Panel</option>
                          <option value="coping">Wall Coping Beam</option>
                        </optgroup>
                        {customElementTypes.length > 0 && (
                          <optgroup label="Custom Added Element Types">
                            {customElementTypes.map((ct) => (
                              <option key={ct} value={ct}>
                                {getElementTypeName(ct)}
                              </option>
                            ))}
                          </optgroup>
                        )}
                        <option value="__add_new_type__">+ Add Custom Element Type...</option>
                      </>
                    ) : (
                      <>
                        <optgroup label="Standard Drain Types">
                          <option value="channel">U-Drain Channel</option>
                          <option value="cover">Drain Cover Slab</option>
                          <option value="pit">Collection Pit / Sump</option>
                          <option value="culvert">Box Culvert Cell</option>
                        </optgroup>
                        {customElementTypes.length > 0 && (
                          <optgroup label="Custom Added Element Types">
                            {customElementTypes.map((ct) => (
                              <option key={ct} value={ct}>
                                {getElementTypeName(ct)}
                              </option>
                            ))}
                          </optgroup>
                        )}
                        <option value="__add_new_type__">+ Add Custom Element Type...</option>
                      </>
                    )}
                  </select>
                )}
              </div>

              {/* Dropzone */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragActive(false);
                  if (e.dataTransfer.files?.[0]) handleFileProcess(e.dataTransfer.files[0]);
                }}
                onClick={() => fileInputRef.current?.click()}
                className={cn(
                  "relative flex flex-col items-center justify-center rounded-xl border-2 border-dashed p-6 text-center transition-all cursor-pointer",
                  dragActive
                    ? "border-primary bg-primary/10"
                    : file
                      ? "border-success/60 bg-success/5"
                      : "border-border hover:border-primary/50 hover:bg-muted/30",
                )}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,.dwg,.dxf,.png,.jpg,.jpeg"
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files?.[0]) handleFileProcess(e.target.files[0]);
                  }}
                />

                <div className="grid size-12 place-items-center rounded-2xl bg-primary/10 text-primary mb-2.5">
                  <Upload className="size-6" />
                </div>

                {file ? (
                  <div className="space-y-1">
                    <div className="flex items-center justify-center gap-2">
                      <CheckCircle2 className="size-4 text-success" />
                      <span className="font-bold text-sm text-foreground">{fileName}</span>
                      <span className="rounded bg-muted px-2 py-0.5 font-mono text-[10px] text-muted-foreground">
                        {fileSize}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Click or drag another file to replace (PDF, DWG, DXF, PNG, JPG)
                    </p>
                  </div>
                ) : (
                  <div className="space-y-1">
                    <p className="font-bold text-xs text-foreground">
                      Drag & Drop client structural drawing here, or{" "}
                      <span className="text-primary underline">browse</span>
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      Supports AutoCAD Drawings (.dwg, .dxf), Client Shop Drawings (.pdf), and
                      Layout Sheets (.png, .jpg)
                    </p>
                  </div>
                )}
              </div>

              {/* Product Info Fields - Drawing Title field removed */}
              <div className="grid gap-4 md:grid-cols-3">
                <div className="space-y-1.5 md:col-span-2">
                  <label className="text-xs font-bold text-foreground">
                    Product Title / Piece Name *
                  </label>
                  <Input
                    value={productName}
                    onChange={(e) => setProductName(e.target.value)}
                    placeholder="e.g. Precast H-Column 350x450"
                    className="font-medium"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-foreground">
                    Drawing Number / Element Mark *
                  </label>
                  <Input
                    value={drawingNo}
                    onChange={(e) => setDrawingNo(e.target.value.toUpperCase())}
                    placeholder="e.g. CW-COL-01"
                    className="font-mono uppercase font-bold"
                  />
                </div>

                <div className="space-y-1.5 md:col-span-3">
                  <label className="text-xs font-bold text-foreground">Concrete Design Grade</label>
                  <select
                    value={concreteGrade}
                    onChange={(e) => setConcreteGrade(e.target.value)}
                    className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs font-mono font-semibold"
                  >
                    <option value="M30">M30 Grade Precast</option>
                    <option value="M35">M35 Grade Precast</option>
                    <option value="M40">M40 Self-Compacting Precast</option>
                    <option value="M50">M50 High Strength Precast</option>
                  </select>
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <Button
                  onClick={() => setActiveTab("dimensions")}
                  className="gap-1.5 cursor-pointer font-semibold shadow-xs"
                  size="sm"
                >
                  Next: Configure Dimensions & Specs <ArrowRight className="size-3.5" />
                </Button>
              </div>
            </div>
          )}

          {/* STEP 2: DIMENSIONS & SPECS - EMPTY TEXTBOXES BY DEFAULT */}
          {activeTab === "dimensions" && (
            <div className="space-y-5 animate-in fade-in duration-150">
              {/* Active Element Display - LOCKED / UNSELECTABLE */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-muted/20 px-3.5 py-2.5">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-muted-foreground">Active Element:</span>
                  <div className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-3 py-1 text-xs font-bold text-foreground shadow-2xs select-none">
                    <span className="size-2 rounded-full bg-emerald-500"></span>
                    <span>
                      {getElementTypeName(productKey === "wall" ? wallSubtype : drainSubtype)}
                    </span>
                    <span className="text-[10px] font-normal text-muted-foreground font-mono">
                      (Locked from Step 1)
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 text-xs font-mono text-muted-foreground">
                  <span>
                    Mark: <strong className="text-foreground">{drawingNo}</strong>
                  </span>
                  <span>·</span>
                  <span>
                    Grade: <strong className="text-foreground">{concreteGrade}</strong>
                  </span>
                </div>
              </div>

              {productKey === "wall" ? (
                /* COMPOUND WALL ELEMENT SPECIFICATIONS */
                <div className="space-y-4">
                  {wallSubtype === "retaining" ? (
                    /* 1. RETAINING WALL SPECIFICATIONS */
                    <div className="space-y-4">
                      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-foreground">
                            Retaining Stem Height (mm)
                          </label>
                          <Input
                            type="number"
                            value={retStemH}
                            onChange={(e) =>
                              setRetStemH(e.target.value === "" ? "" : Number(e.target.value))
                            }
                            placeholder="e.g. 2400"
                            className="font-mono"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-foreground">
                            Wall Panel Length / Span (mm)
                          </label>
                          <Input
                            type="number"
                            value={retLength}
                            onChange={(e) =>
                              setRetLength(e.target.value === "" ? "" : Number(e.target.value))
                            }
                            placeholder="e.g. 3000"
                            className="font-mono"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-foreground">
                            Stem Thickness (mm)
                          </label>
                          <Input
                            type="number"
                            value={retStemT}
                            onChange={(e) =>
                              setRetStemT(e.target.value === "" ? "" : Number(e.target.value))
                            }
                            placeholder="e.g. 150"
                            className="font-mono"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-foreground">
                            Base Footing Width (Toe + Heel) (mm)
                          </label>
                          <Input
                            type="number"
                            value={retBaseW}
                            onChange={(e) =>
                              setRetBaseW(e.target.value === "" ? "" : Number(e.target.value))
                            }
                            placeholder="e.g. 1200"
                            className="font-mono"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-foreground">
                            Base Slab Thickness (mm)
                          </label>
                          <Input
                            type="number"
                            value={retBaseT}
                            onChange={(e) =>
                              setRetBaseT(e.target.value === "" ? "" : Number(e.target.value))
                            }
                            placeholder="e.g. 200"
                            className="font-mono"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-foreground">
                            Retaining Wall Profile Type
                          </label>
                          <select
                            value={retProfile}
                            onChange={(e) => setRetProfile(e.target.value as any)}
                            className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs font-mono font-semibold"
                          >
                            <option value="L-Shape (Boundary)">L-Shape Cantilever (Boundary Wall)</option>
                            <option value="T-Shape (Inverted-T)">Inverted T-Shape (Centric Pad)</option>
                          </select>
                        </div>
                      </div>

                      {/* Weephole Options */}
                      <div className="rounded-lg border border-border bg-card/50 p-3 space-y-3">
                        <div className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            id="retWeepCheck"
                            checked={retHasWeep}
                            onChange={(e) => setRetHasWeep(e.target.checked)}
                            className="size-4 rounded accent-primary cursor-pointer"
                          />
                          <label htmlFor="retWeepCheck" className="text-xs font-bold text-foreground cursor-pointer">
                            Provide Subsoil Drainage Weepholes (Relieves Hydrostatic Pressure)
                          </label>
                        </div>
                        {retHasWeep && (
                          <div className="grid gap-3 sm:grid-cols-2 pt-1">
                            <div className="space-y-1">
                              <label className="text-[11px] font-semibold text-muted-foreground">
                                Weephole Diameter (mm)
                              </label>
                              <Input
                                type="number"
                                value={retWeepDia}
                                onChange={(e) =>
                                  setRetWeepDia(e.target.value === "" ? "" : Number(e.target.value))
                                }
                                placeholder="e.g. 75"
                                className="font-mono h-8 text-xs"
                              />
                            </div>
                            <div className="space-y-1">
                              <label className="text-[11px] font-semibold text-muted-foreground">
                                Center-to-Center Spacing (mm)
                              </label>
                              <Input
                                type="number"
                                value={retWeepSpacing}
                                onChange={(e) =>
                                  setRetWeepSpacing(e.target.value === "" ? "" : Number(e.target.value))
                                }
                                placeholder="e.g. 1000"
                                className="font-mono h-8 text-xs"
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  ) : wallSubtype === "hollow_core" ? (
                    /* 2. HOLLOW CORE / WALL PANEL SPECIFICATIONS */
                    <div className="space-y-4">
                      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-foreground">
                            Panel Course Height (mm)
                          </label>
                          <Input
                            type="number"
                            value={panH}
                            onChange={(e) =>
                              setPanH(e.target.value === "" ? "" : Number(e.target.value))
                            }
                            placeholder="e.g. 1200"
                            className="font-mono"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-foreground">
                            Panel Bay Span / Length (mm)
                          </label>
                          <Input
                            type="number"
                            value={panL}
                            onChange={(e) =>
                              setPanL(e.target.value === "" ? "" : Number(e.target.value))
                            }
                            placeholder="e.g. 3000"
                            className="font-mono"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-foreground">
                            Panel Thickness (mm)
                          </label>
                          <Input
                            type="number"
                            value={panT}
                            onChange={(e) =>
                              setPanT(e.target.value === "" ? "" : Number(e.target.value))
                            }
                            placeholder="e.g. 120"
                            className="font-mono"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-foreground">
                            Prestressing HTS Strands
                          </label>
                          <Input
                            type="number"
                            value={panStrands}
                            onChange={(e) =>
                              setPanStrands(e.target.value === "" ? 10 : Number(e.target.value))
                            }
                            placeholder="e.g. 10"
                            className="font-mono"
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-6 pt-2">
                        <div className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            id="panTongue"
                            checked={panHasTongueGroove}
                            onChange={(e) => setPanHasTongueGroove(e.target.checked)}
                            className="size-4 rounded accent-primary cursor-pointer"
                          />
                          <label htmlFor="panTongue" className="text-xs font-bold text-foreground cursor-pointer">
                            Interlocking Tongue & Groove Joint
                          </label>
                        </div>
                        <div className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            id="panLift"
                            checked={panHasLiftingSockets}
                            onChange={(e) => setPanHasLiftingSockets(e.target.checked)}
                            className="size-4 rounded accent-primary cursor-pointer"
                          />
                          <label htmlFor="panLift" className="text-xs font-bold text-foreground cursor-pointer">
                            Cast-in RD20 Lifting Sockets
                          </label>
                        </div>
                      </div>
                    </div>
                  ) : wallSubtype === "coping" ? (
                    /* 3. WALL COPING BEAM SPECIFICATIONS */
                    <div className="space-y-4">
                      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-foreground">
                            Coping Beam Length (mm)
                          </label>
                          <Input
                            type="number"
                            value={copL}
                            onChange={(e) =>
                              setCopL(e.target.value === "" ? "" : Number(e.target.value))
                            }
                            placeholder="e.g. 3000"
                            className="font-mono"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-foreground">
                            Coping Cap Width (mm)
                          </label>
                          <Input
                            type="number"
                            value={copW}
                            onChange={(e) =>
                              setCopW(e.target.value === "" ? "" : Number(e.target.value))
                            }
                            placeholder="e.g. 250"
                            className="font-mono"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-foreground">
                            Coping Height / Thickness (mm)
                          </label>
                          <Input
                            type="number"
                            value={copH}
                            onChange={(e) =>
                              setCopH(e.target.value === "" ? "" : Number(e.target.value))
                            }
                            placeholder="e.g. 150"
                            className="font-mono"
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-6 pt-2">
                        <div className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            id="copDrip"
                            checked={copHasDrip}
                            onChange={(e) => setCopHasDrip(e.target.checked)}
                            className="size-4 rounded accent-primary cursor-pointer"
                          />
                          <label htmlFor="copDrip" className="text-xs font-bold text-foreground cursor-pointer">
                            Continuous Bottom Drip Grooves (Prevents Staining)
                          </label>
                        </div>
                        <div className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            id="copChamfer"
                            checked={copHasChamfer}
                            onChange={(e) => setCopHasChamfer(e.target.checked)}
                            className="size-4 rounded accent-primary cursor-pointer"
                          />
                          <label htmlFor="copChamfer" className="text-xs font-bold text-foreground cursor-pointer">
                            Apex Watershed Chamfer Profile (Sheds Rainwater)
                          </label>
                        </div>
                      </div>
                    </div>
                  ) : wallSubtype === "footing" ? (
                    /* 4. FOOTING / POCKET BASE SPECIFICATIONS */
                    <div className="space-y-4">
                      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-foreground">
                            Footing Base Length (mm)
                          </label>
                          <Input
                            type="number"
                            value={ftgL}
                            onChange={(e) =>
                              setFtgL(e.target.value === "" ? "" : Number(e.target.value))
                            }
                            placeholder="e.g. 1500"
                            className="font-mono"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-foreground">
                            Footing Base Width (mm)
                          </label>
                          <Input
                            type="number"
                            value={ftgW}
                            onChange={(e) =>
                              setFtgW(e.target.value === "" ? "" : Number(e.target.value))
                            }
                            placeholder="e.g. 1000"
                            className="font-mono"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-foreground">
                            Total Footing Height (mm)
                          </label>
                          <Input
                            type="number"
                            value={ftgH}
                            onChange={(e) =>
                              setFtgH(e.target.value === "" ? "" : Number(e.target.value))
                            }
                            placeholder="e.g. 650"
                            className="font-mono"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-foreground">
                            Base Slab Thickness (mm)
                          </label>
                          <Input
                            type="number"
                            value={ftgBaseT}
                            onChange={(e) =>
                              setFtgBaseT(e.target.value === "" ? "" : Number(e.target.value))
                            }
                            placeholder="e.g. 250"
                            className="font-mono"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-foreground">
                            Column Pocket Socket Length (mm)
                          </label>
                          <Input
                            type="number"
                            value={ftgPocketL}
                            onChange={(e) =>
                              setFtgPocketL(e.target.value === "" ? "" : Number(e.target.value))
                            }
                            placeholder="e.g. 450"
                            className="font-mono"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-foreground">
                            Column Pocket Socket Width (mm)
                          </label>
                          <Input
                            type="number"
                            value={ftgPocketW}
                            onChange={(e) =>
                              setFtgPocketW(e.target.value === "" ? "" : Number(e.target.value))
                            }
                            placeholder="e.g. 350"
                            className="font-mono"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-foreground">
                            Pocket Cavity Depth (mm)
                          </label>
                          <Input
                            type="number"
                            value={ftgPocketD}
                            onChange={(e) =>
                              setFtgPocketD(e.target.value === "" ? "" : Number(e.target.value))
                            }
                            placeholder="e.g. 400"
                            className="font-mono"
                          />
                        </div>
                      </div>
                    </div>
                  ) : (
                    /* 5. COLUMN / POSTS SPECIFICATIONS (DEFAULT) */
                    <div className="space-y-4">
                      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-foreground">
                            Total Column Height (mm)
                          </label>
                          <Input
                            type="number"
                            value={wallH}
                            onChange={(e) =>
                              setWallH(e.target.value === "" ? "" : Number(e.target.value))
                            }
                            placeholder="e.g. 3400"
                            className="font-mono"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-foreground">
                            Column Width / Face (mm)
                          </label>
                          <Input
                            type="number"
                            value={wallW}
                            onChange={(e) =>
                              setWallW(e.target.value === "" ? "" : Number(e.target.value))
                            }
                            placeholder="e.g. 350"
                            className="font-mono"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-foreground">
                            Column Depth (mm)
                          </label>
                          <Input
                            type="number"
                            value={wallD}
                            onChange={(e) =>
                              setWallD(e.target.value === "" ? "" : Number(e.target.value))
                            }
                            placeholder="e.g. 450"
                            className="font-mono"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-foreground">
                            Groove Width (mm)
                          </label>
                          <Input
                            type="number"
                            value={grooveW}
                            onChange={(e) =>
                              setGrooveW(e.target.value === "" ? "" : Number(e.target.value))
                            }
                            placeholder="e.g. 150"
                            className="font-mono"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-foreground">
                            Groove Depth (mm)
                          </label>
                          <Input
                            type="number"
                            value={grooveD}
                            onChange={(e) =>
                              setGrooveD(e.target.value === "" ? "" : Number(e.target.value))
                            }
                            placeholder="e.g. 115"
                            className="font-mono"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-foreground">
                            Socket Embedment Depth (mm)
                          </label>
                          <Input
                            type="number"
                            value={socketEmbed}
                            onChange={(e) =>
                              setSocketEmbed(e.target.value === "" ? "" : Number(e.target.value))
                            }
                            placeholder="e.g. 1150"
                            className="font-mono"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-foreground">
                            Top Sleeve Hole Dia (mm)
                          </label>
                          <Input
                            type="number"
                            value={topSleeveDia}
                            onChange={(e) =>
                              setTopSleeveDia(e.target.value === "" ? "" : Number(e.target.value))
                            }
                            placeholder="e.g. 75"
                            className="font-mono"
                          />
                        </div>

                        <div className="flex items-center gap-2 pt-6">
                          <input
                            type="checkbox"
                            id="ptCheck"
                            checked={isPT}
                            onChange={(e) => setIsPT(e.target.checked)}
                            className="size-4 rounded accent-primary cursor-pointer"
                          />
                          <label
                            htmlFor="ptCheck"
                            className="text-xs font-bold text-foreground cursor-pointer"
                          >
                            Post-Tensioned (PT) Strands Column
                          </label>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                /* DRAIN ELEMENT SPECIFICATIONS */
                <div className="space-y-4">
                  {drainSubtype === "cover" ? (
                    /* 1. DRAIN COVER SLAB SPECIFICATIONS */
                    <div className="space-y-4">
                      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-foreground">
                            Cover Slab Length (mm)
                          </label>
                          <Input
                            type="number"
                            value={coverSlabL}
                            onChange={(e) =>
                              setCoverSlabL(e.target.value === "" ? "" : Number(e.target.value))
                            }
                            placeholder="e.g. 1000"
                            className="font-mono"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-foreground">
                            Cover Slab Width (mm)
                          </label>
                          <Input
                            type="number"
                            value={coverSlabW}
                            onChange={(e) =>
                              setCoverSlabW(e.target.value === "" ? "" : Number(e.target.value))
                            }
                            placeholder="e.g. 800"
                            className="font-mono"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-foreground">
                            Slab Thickness (mm)
                          </label>
                          <Input
                            type="number"
                            value={coverSlabT}
                            onChange={(e) =>
                              setCoverSlabT(e.target.value === "" ? "" : Number(e.target.value))
                            }
                            placeholder="e.g. 150"
                            className="font-mono"
                          />
                        </div>
                      </div>

                      <div className="flex items-center gap-2 pt-2">
                        <input
                          type="checkbox"
                          id="coverHoles"
                          checked={coverHasHandHoles}
                          onChange={(e) => setCoverHasHandHoles(e.target.checked)}
                          className="size-4 rounded accent-primary cursor-pointer"
                        />
                        <label htmlFor="coverHoles" className="text-xs font-bold text-foreground cursor-pointer">
                          Include Cast-in Recessed Lifting Hand-holes
                        </label>
                      </div>
                    </div>
                  ) : drainSubtype === "culvert" ? (
                    /* 2. BOX CULVERT CELL SPECIFICATIONS */
                    <div className="space-y-4">
                      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-foreground">
                            Internal Clear Span (mm)
                          </label>
                          <Input
                            type="number"
                            value={culvertSpan}
                            onChange={(e) =>
                              setCulvertSpan(e.target.value === "" ? "" : Number(e.target.value))
                            }
                            placeholder="e.g. 1200"
                            className="font-mono"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-foreground">
                            Internal Clear Rise (mm)
                          </label>
                          <Input
                            type="number"
                            value={culvertRise}
                            onChange={(e) =>
                              setCulvertRise(e.target.value === "" ? "" : Number(e.target.value))
                            }
                            placeholder="e.g. 1200"
                            className="font-mono"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-foreground">
                            Culvert Unit Length (mm)
                          </label>
                          <Input
                            type="number"
                            value={culvertL}
                            onChange={(e) =>
                              setCulvertL(e.target.value === "" ? "" : Number(e.target.value))
                            }
                            placeholder="e.g. 2000"
                            className="font-mono"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-foreground">
                            Top & Bottom Slab Thickness (mm)
                          </label>
                          <Input
                            type="number"
                            value={culvertSlabT}
                            onChange={(e) =>
                              setCulvertSlabT(e.target.value === "" ? "" : Number(e.target.value))
                            }
                            placeholder="e.g. 150"
                            className="font-mono"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-foreground">
                            Side Wall Thickness (mm)
                          </label>
                          <Input
                            type="number"
                            value={culvertWallT}
                            onChange={(e) =>
                              setCulvertWallT(e.target.value === "" ? "" : Number(e.target.value))
                            }
                            placeholder="e.g. 150"
                            className="font-mono"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-foreground">
                            Corner Haunch Size (mm)
                          </label>
                          <Input
                            type="number"
                            value={culvertHaunch}
                            onChange={(e) =>
                              setCulvertHaunch(e.target.value === "" ? "" : Number(e.target.value))
                            }
                            placeholder="e.g. 100"
                            className="font-mono"
                          />
                        </div>
                      </div>
                    </div>
                  ) : drainSubtype === "pit" ? (
                    /* 3. COLLECTION PIT / SUMP SPECIFICATIONS */
                    <div className="space-y-4">
                      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-foreground">
                            Internal Clear Length (mm)
                          </label>
                          <Input
                            type="number"
                            value={pitClearL}
                            onChange={(e) =>
                              setPitClearL(e.target.value === "" ? "" : Number(e.target.value))
                            }
                            placeholder="e.g. 1800"
                            className="font-mono"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-foreground">
                            Internal Clear Width (mm)
                          </label>
                          <Input
                            type="number"
                            value={pitClearW}
                            onChange={(e) =>
                              setPitClearW(e.target.value === "" ? "" : Number(e.target.value))
                            }
                            placeholder="e.g. 1200"
                            className="font-mono"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-foreground">
                            Internal Clear Depth (mm)
                          </label>
                          <Input
                            type="number"
                            value={pitClearD}
                            onChange={(e) =>
                              setPitClearD(e.target.value === "" ? "" : Number(e.target.value))
                            }
                            placeholder="e.g. 1500"
                            className="font-mono"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-foreground">
                            Chamber Wall Thickness (mm)
                          </label>
                          <Input
                            type="number"
                            value={pitWallT}
                            onChange={(e) =>
                              setPitWallT(e.target.value === "" ? "" : Number(e.target.value))
                            }
                            placeholder="e.g. 150"
                            className="font-mono"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-foreground">
                            Base Slab Thickness (mm)
                          </label>
                          <Input
                            type="number"
                            value={pitBaseT}
                            onChange={(e) =>
                              setPitBaseT(e.target.value === "" ? "" : Number(e.target.value))
                            }
                            placeholder="e.g. 200"
                            className="font-mono"
                          />
                        </div>
                      </div>
                    </div>
                  ) : (
                    /* 4. U-DRAIN CHANNEL SPECIFICATIONS (DEFAULT) */
                    <div className="space-y-4">
                      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-foreground">
                            Internal Clear Width (mm)
                          </label>
                          <Input
                            type="number"
                            value={clearW}
                            onChange={(e) =>
                              setClearW(e.target.value === "" ? "" : Number(e.target.value))
                            }
                            placeholder="e.g. 600"
                            className="font-mono"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-foreground">
                            Internal Clear Depth (mm)
                          </label>
                          <Input
                            type="number"
                            value={clearD}
                            onChange={(e) =>
                              setClearD(e.target.value === "" ? "" : Number(e.target.value))
                            }
                            placeholder="e.g. 450"
                            className="font-mono"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-foreground">
                            Modular Unit Length (mm)
                          </label>
                          <Input
                            type="number"
                            value={unitLength}
                            onChange={(e) =>
                              setUnitLength(e.target.value === "" ? "" : Number(e.target.value))
                            }
                            placeholder="e.g. 1500"
                            className="font-mono"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-foreground">
                            Wall Thickness (mm)
                          </label>
                          <Input
                            type="number"
                            value={wallThick}
                            onChange={(e) =>
                              setWallThick(e.target.value === "" ? "" : Number(e.target.value))
                            }
                            placeholder="e.g. 100"
                            className="font-mono"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-foreground">
                            Base Invert Thickness (mm)
                          </label>
                          <Input
                            type="number"
                            value={baseThick}
                            onChange={(e) =>
                              setBaseThick(e.target.value === "" ? "" : Number(e.target.value))
                            }
                            placeholder="e.g. 100"
                            className="font-mono"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-foreground">
                            Duty Classification
                          </label>
                          <select
                            value={drainDuty}
                            onChange={(e) => setDrainDuty(e.target.value as any)}
                            className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs font-mono font-semibold"
                          >
                            <option value="Medium duty">Medium Duty (10 kN/m² surcharge)</option>
                            <option value="Heavy duty">Heavy Duty (IRC Class A / 57 kN wheel)</option>
                          </select>
                        </div>

                        <div className="flex items-center gap-2 pt-6">
                          <input
                            type="checkbox"
                            id="drainCover"
                            checked={hasCover}
                            onChange={(e) => setHasCover(e.target.checked)}
                            className="size-4 rounded accent-primary cursor-pointer"
                          />
                          <label
                            htmlFor="drainCover"
                            className="text-xs font-bold text-foreground cursor-pointer"
                          >
                            Include Precast Top Cover Slab
                          </label>
                        </div>

                        {hasCover && (
                          <div className="space-y-1.5">
                            <label className="text-xs font-bold text-foreground">
                              Cover Slab Thickness (mm)
                            </label>
                            <Input
                              type="number"
                              value={coverThick}
                              onChange={(e) =>
                                setCoverThick(e.target.value === "" ? "" : Number(e.target.value))
                              }
                              placeholder="e.g. 150"
                              className="font-mono"
                            />
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* BESPOKE CUSTOMIZATION SECTION (Exposed when creationMode === "customized") */}
              {creationMode === "customized" && (
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 space-y-4">
                  <div className="flex items-center justify-between border-b border-amber-500/20 pb-2.5">
                    <div className="flex items-center gap-2">
                      <span className="grid size-7 place-items-center rounded-lg bg-amber-500/15 text-amber-500">
                        <Wrench className="size-3.5" />
                      </span>
                      <h4 className="text-xs font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
                        Bespoke Engineering & Customization Controls
                      </h4>
                    </div>
                  </div>

                  {/* Blockout settings */}
                  <div className="space-y-3">
                    <div className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        id="blockoutToggle"
                        checked={hasBlockout}
                        onChange={(e) => setHasBlockout(e.target.checked)}
                        className="size-4 rounded accent-amber-500 cursor-pointer"
                      />
                      <label
                        htmlFor="blockoutToggle"
                        className="text-xs font-bold text-foreground cursor-pointer"
                      >
                        Add Pipe Sleeve Penetration / Core Blockout
                      </label>
                    </div>

                    {hasBlockout && (
                      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 pl-6 pt-1">
                        <div className="space-y-1">
                          <label className="text-[11px] font-semibold text-muted-foreground">
                            Sleeve Hole Dia
                          </label>
                          <select
                            value={blockoutDia}
                            onChange={(e) => setBlockoutDia(Number(e.target.value))}
                            className="w-full rounded border border-input bg-background px-2 py-1.5 text-xs font-mono"
                          >
                            <option value={50}>Ø50mm (2")</option>
                            <option value={75}>Ø75mm (3")</option>
                            <option value={100}>Ø100mm (4")</option>
                            <option value={150}>Ø150mm (6")</option>
                            <option value={200}>Ø200mm (8")</option>
                          </select>
                        </div>

                        <div className="space-y-1">
                          <label className="text-[11px] font-semibold text-muted-foreground">
                            Face Location
                          </label>
                          <select
                            value={blockoutFace}
                            onChange={(e) => setBlockoutFace(e.target.value as any)}
                            className="w-full rounded border border-input bg-background px-2 py-1.5 text-xs font-mono"
                          >
                            <option value="left">Left Side Wall</option>
                            <option value="right">Right Side Wall</option>
                            <option value="bottom">Bottom Invert</option>
                            <option value="top">Top Flange</option>
                          </select>
                        </div>

                        <div className="space-y-1">
                          <label className="text-[11px] font-semibold text-muted-foreground">
                            X-Offset from Edge (mm)
                          </label>
                          <Input
                            type="number"
                            value={blockoutX}
                            onChange={(e) =>
                              setBlockoutX(e.target.value === "" ? "" : Number(e.target.value))
                            }
                            placeholder="e.g. 500"
                            className="h-8 font-mono text-xs"
                          />
                        </div>

                        <div className="space-y-1">
                          <label className="text-[11px] font-semibold text-muted-foreground">
                            Z-Height from Invert (mm)
                          </label>
                          <Input
                            type="number"
                            value={blockoutZ}
                            onChange={(e) =>
                              setBlockoutZ(e.target.value === "" ? "" : Number(e.target.value))
                            }
                            placeholder="e.g. 300"
                            className="h-8 font-mono text-xs"
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Site cut & hardware */}
                  <div className="grid gap-3 sm:grid-cols-3 pt-2">
                    <div className="space-y-1">
                      <label className="text-[11px] font-semibold text-muted-foreground">
                        Site Adaptation Cut
                      </label>
                      <select
                        value={siteCutType}
                        onChange={(e) => setSiteCutType(e.target.value as any)}
                        className="w-full rounded border border-input bg-background px-2 py-1.5 text-xs font-mono"
                      >
                        <option value="square">Square 90° (Standard Cut)</option>
                        <option value="miter_45">45° Miter Corner Cut</option>
                        <option value="skew_angle">Skew Angle Cut</option>
                        <option value="corner_notch">Corner Notch Blockout</option>
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-semibold text-muted-foreground">
                        Lifting Hardware Socket
                      </label>
                      <select
                        value={customLifting}
                        onChange={(e) => setCustomLifting(e.target.value as any)}
                        className="w-full rounded border border-input bg-background px-2 py-1.5 text-xs font-mono"
                      >
                        <option value="lifting_loop">Rebar Lifting Wire Loop</option>
                        <option value="rd20_socket">Cast-in Rd20 Threaded Socket</option>
                        <option value="pt_wedge">PT Wedge Anchor Grip</option>
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label className="text-[11px] font-semibold text-muted-foreground">
                        Bespoke Fabrication Remarks
                      </label>
                      <Input
                        value={customRemark}
                        onChange={(e) => setCustomRemark(e.target.value)}
                        placeholder="e.g. Provide 20mm chamfer"
                        className="h-8 text-xs"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Calculated Geometry Summary - Only show when dimensions entered */}
              {metrics.hasDimensions && (
                <div className="rounded-xl border border-primary/20 bg-primary/5 p-4 flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <span className="grid size-9 place-items-center rounded-lg bg-primary/10 text-primary">
                      <Cuboid className="size-5" />
                    </span>
                    <div>
                      <span className="text-[10px] font-bold text-muted-foreground uppercase font-mono">
                        Calculated Outer Geometry
                      </span>
                      <p className="font-mono text-sm font-bold text-foreground">
                        {metrics.dimensions}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-6 font-mono text-xs">
                    <div>
                      <span className="text-muted-foreground text-[10px] block">
                        Concrete Volume
                      </span>
                      <span className="font-bold text-foreground">{metrics.concreteVol} m³</span>
                    </div>
                    <div>
                      <span className="text-muted-foreground text-[10px] block">Piece Weight</span>
                      <span className="font-bold text-foreground">{metrics.totalWeightTons} t</span>
                    </div>
                  </div>
                </div>
              )}

              <div className="flex justify-between pt-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setActiveTab("drawing")}
                  className="gap-1.5 cursor-pointer"
                >
                  <ArrowLeft className="size-3.5" /> Back: Drawing & Metadata
                </Button>
                <Button
                  onClick={() => setActiveTab("bbs")}
                  className="gap-1.5 cursor-pointer font-semibold"
                  size="sm"
                >
                  Next: Configure BBS Rebar <ArrowRight className="size-3.5" />
                </Button>
              </div>
            </div>
          )}

          {/* STEP 3: BAR BENDING SCHEDULE (BBS) - ZERO MOCK DATA */}
          {activeTab === "bbs" && (
            <div className="space-y-4 pt-1 animate-in fade-in duration-150">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                    <Table2 className="size-4 text-primary" /> Bar Bending Schedule (BBS) Table
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Add rebar rows manually or import via Excel/CSV. Elongation bend deductions
                    apply per IS 2502.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {/* Revert / Reset Button */}
                  {JSON.stringify(legColumns) !== JSON.stringify(DEFAULT_LEGS) && (
                    <Button
                      variant="outline"
                      size="sm"
                      type="button"
                      onClick={handleRevertLegs}
                      className="gap-1.5 text-xs font-semibold cursor-pointer border-amber-500/40 text-amber-600 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/20"
                      title="Revert leg columns to standard A–E"
                    >
                      <RotateCcw className="size-3.5" /> Revert (A–E)
                    </Button>
                  )}
                  {/* Remove Last Leg */}
                  {legColumns.length > 2 && (
                    <Button
                      variant="outline"
                      size="sm"
                      type="button"
                      onClick={handleRemoveLastLegColumn}
                      className="gap-1.5 text-xs font-medium cursor-pointer text-muted-foreground hover:text-danger hover:border-danger/30"
                      title={`Remove Leg ${legColumns[legColumns.length - 1]}`}
                    >
                      <Minus className="size-3.5" /> Remove ({legColumns[legColumns.length - 1]})
                    </Button>
                  )}
                  <Button
                    variant="outline"
                    size="sm"
                    type="button"
                    onClick={() => setCustomEditorOpen(true)}
                    className="gap-1.5 text-xs font-semibold cursor-pointer border-purple-500/40 text-purple-600 dark:text-purple-400 hover:bg-purple-50 dark:hover:bg-purple-950/20"
                    title="Open Visual Custom Rebar Shape Editor"
                  >
                    <Sparkles className="size-3.5 text-purple-500" /> Custom Shape Editor
                  </Button>
                  {/* Add Next Leg */}
                  <Button
                    variant="outline"
                    size="sm"
                    type="button"
                    onClick={handleAddLegColumn}
                    className="gap-1.5 text-xs font-semibold cursor-pointer border-dashed border-primary/40 text-primary hover:bg-primary/5"
                    title="Add an additional leg dimension column"
                  >
                    <Plus className="size-3.5" /> Add Leg (
                    {String.fromCharCode(65 + legColumns.length)})
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setBbsPasteModalOpen(true)}
                    className="gap-1.5 text-xs font-semibold cursor-pointer"
                  >
                    <FileSpreadsheet className="size-3.5" /> Paste CSV / Excel
                  </Button>
                  <Button
                    size="sm"
                    onClick={addBbsRow}
                    className="gap-1.5 text-xs font-semibold cursor-pointer"
                  >
                    <Plus className="size-3.5" /> Add Bar
                  </Button>
                </div>
              </div>

              {/* Dynamic Shape Code & Elongation Deduction Inspector */}
              {(() => {
                const active = bbsRows.find((r) => r.id === activeRowId) || bbsRows[0] || null;
                if (!active) return null;
                const calc = calculateElongationDeduction(
                  active.shape,
                  active.dia,
                  active.dims,
                  legColumns,
                );
                return (
                  <div className="rounded-xl border border-primary/30 bg-primary/5 p-3.5 shadow-2xs animate-in fade-in duration-150">
                    <div className="flex flex-col lg:flex-row items-center justify-between gap-4">
                      {/* Left: Dynamic SVG Diagram + metadata */}
                      <div className="flex items-center gap-3.5 w-full lg:w-auto">
                        <div className="h-20 w-32 shrink-0 rounded-lg border border-border bg-card p-1 flex items-center justify-center shadow-xs">
                          <DynamicShapeSketch
                            shape={active.shape}
                            dims={active.dims}
                            dia={active.dia}
                            size="md"
                            className="h-16 w-28"
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono text-xs font-bold text-primary bg-primary/10 px-2 py-0.5 rounded border border-primary/20">
                              Active: {active.mark}
                            </span>
                            <span className="font-mono text-xs font-bold text-foreground">
                              Ø{active.dia} mm
                            </span>
                            <span className="rounded bg-muted px-2 py-0.5 font-mono text-[11px] text-muted-foreground uppercase border border-border">
                              {active.shape}
                            </span>
                            <span className="rounded bg-success/10 text-success text-[10px] font-semibold px-2 py-0.5 border border-success/20">
                              IS 2502 Compliant
                            </span>
                          </div>
                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 font-mono text-xs">
                            <span className="text-muted-foreground text-[11px]">Dimensions:</span>
                            {Object.entries(active.dims || {})
                              .filter(([_, v]) => Number(v) > 0)
                              .map(([leg, v]) => (
                                <span
                                  key={leg}
                                  className="rounded bg-card px-2 py-0.5 border border-border text-foreground font-bold shadow-2xs"
                                >
                                  {leg}: {v} mm
                                </span>
                              ))}
                          </div>
                        </div>
                      </div>

                      {/* Right: Elongation Deduction Breakdown */}
                      <div className="flex flex-wrap items-center justify-between lg:justify-end gap-3 w-full lg:w-auto bg-card px-4 py-2.5 rounded-lg border border-border font-mono text-xs shadow-2xs">
                        <div>
                          <span className="text-[10px] text-muted-foreground uppercase block font-semibold">
                            Gross Sum of Legs
                          </span>
                          <span className="text-sm font-bold text-foreground">
                            {calc.grossSum} mm
                          </span>
                        </div>
                        <div className="text-muted-foreground font-bold text-sm">−</div>
                        <div>
                          <span className="text-[10px] text-amber-600 dark:text-amber-400 uppercase block font-semibold">
                            Bend Deduction ({calc.description})
                          </span>
                          <span className="text-sm font-bold text-amber-600 dark:text-amber-400">
                            {calc.deduction} mm
                          </span>
                        </div>
                        <div className="text-muted-foreground font-bold text-sm">=</div>
                        <div className="bg-primary/10 border border-primary/30 px-3 py-1 rounded-md">
                          <span className="text-[10px] text-primary uppercase block font-bold">
                            Cutting Length
                          </span>
                          <span className="text-base font-extrabold text-primary">
                            {calc.netLength} mm
                          </span>
                        </div>
                        <div className="border-l border-border pl-3 hidden sm:block">
                          <span className="text-[10px] text-muted-foreground uppercase block font-semibold">
                            Weight
                          </span>
                          <span className="text-sm font-bold text-foreground">
                            {active.weight} kg
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* BBS Empty State or Table */}
              {bbsRows.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border bg-muted/15 p-8 text-center text-xs text-muted-foreground space-y-2.5">
                  <p className="font-semibold text-foreground text-sm">No Rebar Marks Added Yet</p>
                  <p className="max-w-md mx-auto text-xs">
                    Click &quot;+ Add Bar&quot; to type rebar bars manually, or click &quot;Paste
                    CSV / Excel&quot; to import schedule from a spreadsheet.
                  </p>
                  <div className="pt-2 flex justify-center gap-2">
                    <Button
                      size="sm"
                      onClick={addBbsRow}
                      className="gap-1.5 text-xs font-semibold cursor-pointer"
                    >
                      <Plus className="size-3.5" /> Add Bar
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setBbsPasteModalOpen(true)}
                      className="gap-1.5 text-xs font-semibold cursor-pointer"
                    >
                      <FileSpreadsheet className="size-3.5" /> Paste CSV / Excel
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-border">
                  <table className="w-full text-left text-xs min-w-[780px]">
                    <thead className="border-b border-border bg-muted/70 font-mono text-xs text-muted-foreground uppercase">
                      <tr>
                        <th className="py-2 px-2 w-16">Mark</th>
                        <th className="py-2 px-1.5 w-16">Dia</th>
                        <th className="py-2 px-2 w-32">Shape</th>
                        {legColumns.map((col) => (
                          <th
                            key={col}
                            className="py-2 px-1 text-center w-14 font-mono text-[11px]"
                          >
                            {col} (mm)
                          </th>
                        ))}
                        <th className="py-2 px-2 w-22 text-center bg-primary/15 text-primary font-bold text-xs border-x border-primary/20">
                          Cut Len (mm)
                        </th>
                        <th className="py-2 px-1 w-14 text-center">Qty</th>
                        <th className="py-2 px-2 w-20 text-right font-bold">Weight</th>
                        <th className="py-2 px-2 text-center w-36 min-w-[130px] font-mono text-[11px]">
                          Shape Diagram
                        </th>
                        <th className="py-2 px-1 text-center w-10">Act</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {bbsRows.map((r) => (
                        <tr
                          key={r.id}
                          onClick={() => setActiveRowId(r.id)}
                          className={cn(
                            "hover:bg-muted/20 transition-colors cursor-pointer",
                            activeRowId === r.id && "bg-primary/5",
                          )}
                        >
                          <td className="py-1.5 px-2">
                            <Input
                              value={r.mark}
                              onChange={(e) => updateBbsRow(r.id, { mark: e.target.value })}
                              className="h-7.5 w-16 font-mono font-bold text-xs px-1.5"
                            />
                          </td>
                          <td className="py-1.5 px-1.5">
                            <select
                              value={r.dia}
                              onChange={(e) => updateBbsRow(r.id, { dia: Number(e.target.value) })}
                              className="h-7.5 w-16 rounded-md border border-input bg-background px-1 font-mono text-xs font-semibold cursor-pointer"
                            >
                              {[8, 10, 12, 16, 20, 25, 32].map((d) => (
                                <option key={d} value={d}>
                                  Ø{d}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-1.5 px-2">
                            <select
                              value={r.shape}
                              onChange={(e) => {
                                setActiveRowId(r.id);
                                if (e.target.value === "__open_custom_editor__") {
                                  setTargetRowForNewShape(r.id);
                                  setCustomEditorOpen(true);
                                } else if (e.target.value === "__add_custom_shape__") {
                                  setTargetRowForNewShape(r.id);
                                  setNewShapeModalOpen(true);
                                } else {
                                  updateBbsRow(r.id, { shape: e.target.value });
                                }
                              }}
                              className="h-7.5 w-36 rounded-md border border-input bg-background px-1.5 font-mono text-[11px] cursor-pointer"
                            >
                              <optgroup label="Consultant Schedule Marks">
                                <option value="M_00">M_00 (Straight)</option>
                                <option value="M_17">M_17 (U-Bar 90°)</option>
                                <option value="M_17A">M_17A (L-Bend 90°)</option>
                                <option value="M_T1">M_T1 (Closed Link)</option>
                                <option value="M_T2">M_T2 (Column Tie)</option>
                                <option value="Shape 1">Shape 1 (Hanger)</option>
                                <option value="Shape 10">Shape 10 (Cranked)</option>
                                <option value="Shape 12">Shape 12 (Bent-Up)</option>
                                <option value="Shape 21">Shape 21 (Offset Link)</option>
                              </optgroup>
                              <optgroup label="Standard Reinforcement Shapes (IS 2502 / BS 8666)">
                                <option value="Straight Bar">Straight Bar</option>
                                <option value="L-Bar (90°)">L-Bar (90°)</option>
                                <option value="L-Bar (Angle)">L-Bar (Angle)</option>
                                <option value="U-Bar">U-Bar</option>
                                <option value="Z-Bar">Z-Bar</option>
                                <option value="Cranked Bar">Cranked Bar</option>
                                <option value="Bent-Up Bar">Bent-Up Bar</option>
                                <option value="Hairpin Bar">Hairpin Bar</option>
                                <option value="Hanger Bar">Hanger Bar</option>
                                <option value="Rectangular Closed Link">
                                  Rectangular Closed Link
                                </option>
                                <option value="Circular Link">Circular Link</option>
                                <option value="Column Tie">Column Tie</option>
                                <option value="Beam Stirrup with 135° Hooks">
                                  Beam Stirrup with 135° Hooks
                                </option>
                                <option value="Chair Bar">Chair Bar</option>
                                <option value="Spiral / Helical Bar">Spiral / Helical Bar</option>
                                <option value="Multiple-Bend Bar">Multiple-Bend Bar</option>
                                <option value="Custom Multi-Segment Bar">
                                  Custom Multi-Segment Bar
                                </option>
                              </optgroup>
                              {customShapeCodes.length > 0 && (
                                <optgroup label="Custom Shape Codes">
                                  {customShapeCodes.map((sc) => (
                                    <option key={sc} value={sc}>
                                      {sc} (Custom)
                                    </option>
                                  ))}
                                </optgroup>
                              )}
                              {customShapesList.length > 0 && (
                                <optgroup label="Custom Saved Shapes">
                                  {customShapesList.map((s) => (
                                    <option key={s.id} value={s.code}>
                                      {s.code} - {s.name}
                                    </option>
                                  ))}
                                </optgroup>
                              )}
                              <optgroup label="Shape Actions">
                                <option value="__open_custom_editor__">
                                  ✨ Custom Shape Editor...
                                </option>
                                <option value="__add_custom_shape__">
                                  + Quick Add Shape Code...
                                </option>
                              </optgroup>
                            </select>
                          </td>
                          {/* Dynamic Leg Dimension Inputs (A, B, C, D, E...) */}
                          {legColumns.map((col) => (
                            <td key={col} className="py-1.5 px-1 text-center">
                              <Input
                                type="number"
                                placeholder="0"
                                value={r.dims?.[col] ? r.dims[col] : ""}
                                onChange={(e) => {
                                  const val = e.target.value === "" ? 0 : Number(e.target.value);
                                  updateBbsRow(r.id, { dims: { ...(r.dims || {}), [col]: val } });
                                }}
                                className="h-7.5 w-13 min-w-[50px] font-mono text-xs text-center px-1"
                              />
                            </td>
                          ))}
                          {/* Calculated Cutting Length (editable) */}
                          <td className="py-1.5 px-1.5 bg-primary/5 border-x border-primary/20 text-center">
                            <Input
                              type="number"
                              value={r.length}
                              onChange={(e) =>
                                updateBbsRow(r.id, { length: Number(e.target.value) || 0 })
                              }
                              className="h-7.5 w-20 min-w-[76px] font-mono text-xs font-bold text-center bg-background border-primary/40 text-primary shadow-2xs px-1 mx-auto"
                            />
                          </td>
                          {/* Qty */}
                          <td className="py-1.5 px-1 text-center">
                            <Input
                              type="number"
                              value={r.qty}
                              onChange={(e) =>
                                updateBbsRow(r.id, { qty: Number(e.target.value) || 0 })
                              }
                              className="h-7.5 w-14 font-mono text-xs text-center px-1 mx-auto"
                            />
                          </td>
                          {/* Weight */}
                          <td className="py-1.5 px-2 font-mono font-bold text-primary text-right whitespace-nowrap text-xs">
                            {r.weight} kg
                          </td>
                          {/* Dynamic Shape Diagram (Replacing Function / Location) */}
                          <td className="py-1 px-2 text-center">
                            <div
                              onClick={() => setActiveRowId(r.id)}
                              className={cn(
                                "h-11 w-32 mx-auto rounded-md border bg-card/90 p-0.5 flex items-center justify-center transition-all shadow-2xs hover:border-primary cursor-pointer",
                                activeRowId === r.id
                                  ? "border-primary bg-primary/10 ring-1 ring-primary/40 shadow-xs"
                                  : "border-border/80",
                              )}
                              title={`Shape: ${r.shape} · Click to inspect elongation details`}
                            >
                              <DynamicShapeSketch
                                shape={r.shape}
                                dims={r.dims}
                                dia={r.dia}
                                size="md"
                                className="h-9.5 w-28"
                              />
                            </div>
                          </td>
                          {/* Action */}
                          <td className="py-1.5 px-1 text-center">
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => removeBbsRow(r.id)}
                              className="size-7.5 text-muted-foreground hover:text-danger cursor-pointer"
                            >
                              <Trash2 className="size-3.5" />
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* BBS Summary Banner - Only if bars exist */}
              {bbsRows.length > 0 && (
                <div className="grid gap-4 sm:grid-cols-3 rounded-xl border border-border bg-muted/30 p-5 font-mono text-xs">
                  <div>
                    <span className="text-xs text-muted-foreground uppercase block font-semibold">
                      Total Steel Weight
                    </span>
                    <span className="text-xl font-bold text-foreground">
                      {metrics.totalSteelKg} kg
                    </span>
                  </div>
                  <div>
                    <span className="text-xs text-muted-foreground uppercase block font-semibold">
                      Steel-to-Concrete Ratio
                    </span>
                    <span className="text-xl font-bold text-primary">
                      {metrics.steelDensity} kg/m³
                    </span>
                  </div>
                  <div>
                    <span className="text-xs text-muted-foreground uppercase block font-semibold">
                      Total Unit Weight
                    </span>
                    <span className="text-xl font-bold text-foreground">
                      {metrics.totalWeightTons} t
                    </span>
                  </div>
                </div>
              )}

              {/* Back button only - Save buttons removed from here to eliminate duplicates */}
              <div className="flex justify-start pt-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setActiveTab("dimensions")}
                  className="gap-1.5 cursor-pointer"
                >
                  <ArrowLeft className="size-3.5" /> Back: Dimensions & Specs
                </Button>
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer / Action Bar - Single place for Save actions */}
        <div className="flex flex-wrap items-center justify-between border-t border-border bg-card px-6 py-3.5 gap-4 shrink-0">
          <div className="flex items-center gap-2.5 font-mono text-xs">
            {/* Show geometry metrics only when on Tab 2/3 and dimensions have been entered */}
            {activeTab !== "drawing" && metrics.hasDimensions ? (
              <>
                <span className="rounded bg-muted px-2 py-0.5 font-semibold text-foreground">
                  {metrics.dimensions}
                </span>
                <span className="text-muted-foreground">·</span>
                <span className="text-foreground font-semibold">
                  Conc: {metrics.concreteVol} m³
                </span>
                <span className="text-muted-foreground">·</span>
                <span className="text-foreground font-semibold">
                  Steel: {metrics.totalSteelKg} kg
                </span>
                <span className="text-muted-foreground">·</span>
                <span className="text-foreground font-semibold">
                  Wt: {metrics.totalWeightTons} t
                </span>
              </>
            ) : (
              <span className="text-xs text-muted-foreground font-sans">
                {activeTab === "drawing"
                  ? "Step 1: Upload Drawing & Metadata"
                  : "Enter dimensions to calculate volume & weight"}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={onClose} className="cursor-pointer">
              Cancel
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => handleSaveAndOpen(false)}
              className="cursor-pointer font-semibold"
            >
              Save to Catalog Only
            </Button>
            <Button
              size="sm"
              onClick={() => handleSaveAndOpen(true)}
              className={cn(
                "gap-2 font-bold shadow-md cursor-pointer",
                creationMode === "customized"
                  ? "bg-amber-500 text-white hover:bg-amber-600"
                  : "bg-primary text-primary-foreground hover:bg-primary/90",
              )}
            >
              <Zap className="size-4" /> Save & Open in 3D Editor
            </Button>
          </div>
        </div>
      </div>

      {/* Custom Shape Code Add Modal */}
      {newShapeModalOpen && (
        <div className="fixed inset-0 z-60 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-sm rounded-xl border border-border bg-card p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h4 className="font-bold text-sm text-foreground flex items-center gap-2">
                <Plus className="size-4 text-primary" /> Add Custom Shape Code
              </h4>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => {
                  setNewShapeModalOpen(false);
                  setNewShapeCodeName("");
                }}
                className="size-7 cursor-pointer"
              >
                <X className="size-4" />
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Enter custom rebar shape identifier (e.g. <code>M_51</code>, <code>TIES_DIAMOND</code>
              , <code>CRANK_45</code>):
            </p>
            <Input
              value={newShapeCodeName}
              onChange={(e) => setNewShapeCodeName(e.target.value)}
              placeholder="e.g. M_51"
              autoFocus
              className="font-mono uppercase font-bold text-xs"
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleAddCustomShape();
                }
              }}
            />
            <div className="flex justify-end gap-2 pt-1">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setNewShapeModalOpen(false);
                  setNewShapeCodeName("");
                }}
                className="cursor-pointer"
              >
                Cancel
              </Button>
              <Button
                size="sm"
                onClick={handleAddCustomShape}
                className="cursor-pointer font-semibold"
              >
                Add Shape
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Visual Custom Shape Editor Modal */}
      <CustomRebarShapeEditor
        isOpen={customEditorOpen}
        onClose={() => setCustomEditorOpen(false)}
        onShapeSaved={(savedShape) => {
          setCustomEditorOpen(false);
          const targetRow = targetRowForNewShape || activeRowId;
          if (targetRow) {
            updateBbsRow(targetRow, { shape: savedShape.code });
          }
          toast.success(`Custom shape "${savedShape.name}" (${savedShape.code}) saved and active!`);
        }}
      />

      {/* CSV / Excel BBS Paste Modal */}
      {bbsPasteModalOpen && (
        <div className="fixed inset-0 z-60 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-lg rounded-xl border border-border bg-card p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h4 className="font-bold text-sm text-foreground flex items-center gap-2">
                <FileSpreadsheet className="size-4 text-primary" /> Paste BBS Schedule
              </h4>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setBbsPasteModalOpen(false)}
                className="size-7"
              >
                <X className="size-4" />
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              Paste comma-separated or tab-separated rebar rows (Mark, Dia, Qty, CutLength,
              Function):
            </p>
            <textarea
              value={bbsPasteText}
              onChange={(e) => setBbsPasteText(e.target.value)}
              placeholder="M1, 16, 8, 3340, Main rebar&#10;T1, 8, 22, 1440, Closed ties"
              rows={6}
              className="w-full rounded-md border border-input bg-background p-2.5 font-mono text-xs"
            />
            <div className="flex justify-end gap-2">
              <Button variant="outline" size="sm" onClick={() => setBbsPasteModalOpen(false)}>
                Cancel
              </Button>
              <Button size="sm" onClick={handleApplyPastedBbs}>
                Parse & Import
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
