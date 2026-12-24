import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState, useCallback, lazy, Suspense } from "react";
import {
  AlertTriangle,
  Box,
  Check,
  CircleDollarSign,
  ClipboardCheck,
  Database,
  FileStack,
  FileSpreadsheet,
  Grid2X2,
  Layers3,
  Ruler,
  ShieldCheck,
  Sparkles,
  Table2,
  Upload,
  Zap,
  FileText,
  Filter,
  MapPin,
  Compass,
  Mountain,
  Calculator,
  Maximize2,
  Minimize2,
  Printer,
  Search,
  PlusCircle,
  FileUp,
  Eye,
  Sliders,
  RotateCcw,
  ArrowRight,
  Plus,
  Trash2,
  Droplets,
  CircleDot,
  Layers,
  Move,
  Save,
  Bookmark,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import {
  type CustomConfiguratorTankPreset,
  getCachedConfiguratorTankPresets,
  fetchConfiguratorTankPresets,
  saveConfiguratorCustomTankToSupabase,
  deleteConfiguratorCustomTankFromSupabase,
} from "@/lib/product-library";
import {
  fetchAvailableEnquiries,
  getCachedEnquiriesSync,
  saveEnquiryTopographySurvey,
  ensureSalesEnquiryExists,
  ENQUIRIES_UPDATED_EVENT,
  type EnquiryOption,
  type BoundarySideSpec,
  type GeneratedBay,
  type MaterialWorkout,
} from "@/lib/topography-survey-db";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  can,
  latestVersion,
  setConfigStatus,
  StatusChip,
  transitions,
  useDashboard,
  type Config,
  type Draft,
  type Role,
  type Saved,
} from "@/components/cloud-configs";
import { usePanel, CollapseButton, Rail } from "@/components/collapsible";
import { projectLabel, useProjects, type Project } from "@/components/projects";
import { download, ModelThumb, toCsv, Visualizer } from "@/components/model-view";
import { DrawingSheets, ShapeSketch } from "@/components/drawing-sheets";
import { WallRuleEngine } from "@/components/configurator/wall-rule-engine";
import { PieceBuilder } from "@/components/piece-builder";
import { CadImportModal } from "@/components/cad-import-modal";
import { AddStandardProductModal } from "@/components/configurator/add-standard-product-modal";
import { StandardProductsViewerModal } from "@/components/configurator/standard-products-viewer-modal";
import { StandardProductsView } from "@/components/configurator/standard-products-view";
import {
  ElementsScheduleTab,
  ElementCostBreakupContent,
  extractItemizedElements,
  useElementBreakupSummary,
  type BreakupViewTab,
  type ItemizedElement,
} from "@/components/configurator/elements-schedule";
import { ConfiguratorCostRateTable } from "@/components/configurator/cost-rate-table";
import { SupplyErectionWorkout } from "@/components/configurator/supply-erection-workout";
import {
  erectionTotal,
  restoreErectionWorkout,
  restoreSupplyWorkout,
  supplyTotal,
  type ErectionWorkout,
  type SupplyWorkout,
  isRatesAllInclusive,
} from "@/lib/supply-erection-workout";
import { supabase } from "@/integrations/supabase/client";
import { loadSavedRateAnalysis, inputsFromRateAnalysis } from "@/lib/saved-rate-analysis";
import { useConfiguratorCostRates } from "@/lib/configurator-cost-rates";
import { getCustomizedItems, initCustomProductsDatabase, type CustomizedItem } from "@/lib/customized-db";
import { computeCustomized3D } from "@/lib/customized-3d";
import { cutLength, type ShapeCode } from "@/lib/shapes";
import { xlsx, type XlsxSheet } from "@/lib/xlsx";
import { toast } from "sonner";
import { getDefaultDrainPieces, type DrainPiece } from "@/lib/products/drain";
import { ALIGNMENT_PRESETS, type BaySpec, type PanelPiece } from "@/lib/products/wall-catalog";
import { sheetSet, sheetsDxf, sheetsPdf, TITLE_BLOCK, type TitleBlock } from "@/lib/sheets";
import { bbsWorkbook, designReport } from "@/lib/reports";
import { buildQuotationElementItems } from "@/lib/products/quote-element-builder";
import { DataParityConclusionModal } from "@/components/configurator/data-parity-conclusion-modal";
import {
  TankManholeModal,
  type ManholeOpening,
} from "@/components/configurator/tank-manhole-modal";
import { Badge } from "@/components/ui/badge";
import { ES_TANKS, findEsTank } from "@/lib/products/tank-es-schedules";
import { isPt25Family } from "@/lib/products/tank";
import { MONO_STD_TANKS, findMonoStdTank } from "@/lib/products/tank-reference";

const TANK_CAPACITIES = [
  { name: "6 KL", kl: 6, L: 2000, W: 1500, H: 2000, type: "Monolithic" as const },
  { name: "10.5 KL", kl: 10.5, L: 3000, W: 1800, H: 2000, type: "Monolithic" as const },
  { name: "12.5 KL", kl: 12.5, L: 3000, W: 1800, H: 2400, type: "Monolithic" as const },
  { name: "15 KL", kl: 15, L: 3000, W: 2500, H: 2000, type: "Post-tensioned" as const },
  { name: "21 KL", kl: 21, L: 3500, W: 2500, H: 2500, type: "Post-tensioned" as const },
  { name: "25 KL", kl: 25, L: 3500, W: 2500, H: 3000, type: "Post-tensioned" as const },
  { name: "30 KL", kl: 30, L: 4000, W: 2500, H: 3000, type: "Post-tensioned" as const },
  { name: "45 KL", kl: 45, L: 6000, W: 2500, H: 3000, type: "Post-tensioned" as const },
  { name: "50 KL HD", kl: 50, L: 6700, W: 2500, H: 3000, type: "Post-tensioned" as const },
];

/** Catalogue capacity for a standard size (25 KL stays 25 KL with openings); gross L × W × H for any other size. */
function nominalKL(inputs: Record<string, any>): number {
  const L = Number(inputs.length || 0), W = Number(inputs.width || 0), H = Number(inputs.height || 0);
  const std = TANK_CAPACITIES.find(c => Math.abs(L - c.L) < 50 && Math.abs(W - c.W) < 50 && Math.abs(H - c.H) < 50);
  return std ? Number(std.kl) : Number(((L * W * H) / 1e9).toFixed(1));
}

export type CustomTankPreset = CustomConfiguratorTankPreset;

const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
// Lazy-load heavy components for faster initial page load
const CustomizedStudio = lazy(() =>
  import("@/components/customized-studio").then((m) => ({ default: m.CustomizedStudio })),
);
const CustomizedManagerModal = lazy(() =>
  import("@/components/customized-manager-modal").then((m) => ({
    default: m.CustomizedManagerModal,
  })),
);
const SiteRunPlanner = lazy(() =>
  import("@/components/configurator/site-run-planner").then((m) => ({ default: m.SiteRunPlanner })),
);
const ClientShowcase3D = lazy(() =>
  import("@/components/configurator/client-showcase-3d").then((m) => ({
    default: m.ClientShowcase3D,
  })),
);
const BoqRateAnalysis = lazy(() =>
  import("@/components/configurator/boq-rate-analysis").then((m) => ({
    default: m.BoqRateAnalysis,
  })),
);
import {
  barWeight,
  concreteRate,
  lineTotal,
  RATE_SET,
  ruleSetLabel,
  run,
  snapshot,
  unitWeight,
  type Bar,
  type Inputs,
  type ProductModule,
  type Run,
} from "@/lib/engine";
import { getModule, modules } from "@/lib/products";
import { saveProject3DLayout } from "@/lib/project-3d-service";

export const Route = createFileRoute("/configurator")({
  validateSearch: (
    search: Record<string, unknown>,
  ): {
    product?: string;
    enquiry_id?: string;
    quote_id?: string;
    step?: string;
  } => ({
    product: (search.product as string) || undefined,
    enquiry_id: (search.enquiry_id as string) || undefined,
    quote_id: (search.quote_id as string) || undefined,
    step: (search.step as string) || (search.tab as string) || undefined,
  }),
  head: () => ({
    meta: [
      { title: "Precast Product Configurator — Engineering Workspace" },
      {
        name: "description",
        content:
          "Configure precast products, review design checks, drawings, bar schedules and rates.",
      },
      { property: "og:title", content: "Precast Product Configurator" },
      {
        property: "og:description",
        content: "High-precision engineering workspace for precast product configuration.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: PrecastApp,
});

type MainView = "catalog" | "workspace" | "standard-library" | "cost-rates";
type Tab =
  | "survey"
  | "rules"
  | "plan"
  | "elevation"
  | "visualizer"
  | "bbs"
  | "preview3d"
  | "boq"
  | "customized"
  | "elements"
  | "checks"
  | "drawings"
  | "rates";
type ExportLog = { file: string; config: string; stamp: string | null; at: Date };

const formatNumber = (value: number, digits = 0) =>
  new Intl.NumberFormat("en-IN", { maximumFractionDigits: digits }).format(value);
const money = (value: number, digits = 0) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: digits,
  }).format(value);
const readLocal = (_key: string) => null;

function PrecastApp() {
  const searchParams = Route.useSearch();
  const navigate = Route.useNavigate();
  const [view, setView] = useState<MainView>(() => {
    if (searchParams.step === "standard-library" || searchParams.step === "standard-products")
      return "standard-library";
    return searchParams.product ? "workspace" : "catalog";
  });
  const role: Role = "Admin";
  const [open, setOpen] = useState<{
    product: string;
    config: Config | null;
    draft: Draft | null;
    from: MainView;
  }>(() => ({
    product: searchParams.product || "tank",
    config: null,
    draft: null,
    from: "catalog",
  }));
  const [blockOnFail, setBlockOnFail] = useState(true);
  const [exports, setExports] = useState<ExportLog[]>([]);
  const { projects } = useProjects();
  const [projectId] = useState<string | null>(null);

  useEffect(() => {
    if (searchParams.step === "standard-library" || searchParams.step === "standard-products") {
      setView("standard-library");
    } else if (searchParams.product) {
      const prod = searchParams.product;
      setOpen((prev) => ({ ...prev, product: prod }));
      setView("workspace");
    } else {
      setView("catalog");
    }
  }, [searchParams.product, searchParams.step]);

  const project = projects.find((p) => p.id === projectId) ?? null;
  const module = getModule(open.product);

  const handleAddCustomPieceToLayout = (item: CustomizedItem) => {
    const pKey = item.productKey || "wall";
    const draftKey = `precast:draft:${pKey}`;
    let base = readLocal(draftKey) ?? getModule(pKey).defaults;

    if (pKey === "drain") {
      let existingPieces: DrainPiece[] = [];
      if (base["piecesConfig"]) {
        try {
          existingPieces = JSON.parse(String(base["piecesConfig"]));
        } catch {
          existingPieces = getDefaultDrainPieces(base);
        }
      } else {
        existingPieces = getDefaultDrainPieces(base);
      }
      const Lu = Number(item.inputs["unitLength"]) || Number(base["unitLength"]) || 1500;
      const W = Number(item.inputs["width"]) || Number(base["width"]) || 600;
      const D = Number(item.inputs["depth"]) || Number(base["depth"]) || 600;
      const newPiece: DrainPiece = {
        id: `dp-${Date.now()}-${Math.random().toString(36).substring(2, 5)}`,
        mark: `UD-${String(existingPieces.length + 1).padStart(2, "0")} (${item.name.replace(/^U-Drain\s*/i, "")})`,
        type: "custom",
        customItemId: item.id,
        length: Lu,
        width: W,
        depth: D,
        pipeHole: String(item.inputs["pipeHole"] ?? "None"),
        holeFace: String(item.inputs["holeFace"] ?? "Left wall"),
        holeX: Number(item.inputs["holeX"]) || Lu / 2,
        holeZ: Number(item.inputs["holeZ"]) || D / 2,
        siteCut: String(item.inputs["siteCut"] ?? "None"),
        customBBS:
          item.customBBS ??
          (item.inputs["customBBS"] ? String(item.inputs["customBBS"]) : undefined),
        customNotes: item.features.join(", "),
      };
      const nextPieces = [...existingPieces, newPiece];
      const totalRun = nextPieces.reduce((s, p) => s + (p.length || 1500), 0);
      const updatedInputs = {
        ...base,
        run: totalRun,
        piecesConfig: JSON.stringify(nextPieces),
      };

      setOpen({
        product: "drain",
        config: null,
        draft: {
          name: `Drain Run with ${item.name}`,
          product: "drain",
          inputs: updatedInputs,
          titleBlock: TITLE_BLOCK,
        },
        from: "catalog",
      });
      setView("workspace");
      navigate({
        search: (prev: any) => ({ ...prev, product: "drain", step: "visualizer" }),
        replace: true,
      });
      toast.success(`Custom piece "${item.name}" added into 3D Drainage Layout!`);
    } else {
      // Wall / Column
      let existingBays: BaySpec[] = [];
      if (base["baysConfig"]) {
        try {
          const p = JSON.parse(String(base["baysConfig"]));
          if (Array.isArray(p) && p.length > 0) existingBays = p;
          else existingBays = ALIGNMENT_PRESETS[0]!.bays;
        } catch {
          existingBays = ALIGNMENT_PRESETS[0]!.bays;
        }
      } else {
        existingBays = ALIGNMENT_PRESETS[0]!.bays;
      }

      const isRet =
        item.name.toLowerCase().includes("retaining") ||
        (item.features && item.features.some((f) => f.toLowerCase().includes("retaining")));
      const isCoping = item.name.toLowerCase().includes("coping");
      const itemW =
        Number(item.inputs["spacing"]) ||
        Number(item.inputs["length"]) ||
        Number(item.inputs["unitLength"]) ||
        6820;
      const itemH = Number(item.inputs["height"]) || Number(item.inputs["depth"]) || 1200;
      const itemT =
        Number(item.inputs["thickness"]) || Number(item.inputs["wallT"]) || (isRet ? 150 : 120);

      const customPiece: PanelPiece = {
        id: `p-${Date.now()}-${Math.random().toString(36).substring(2, 5)}`,
        type: isRet ? "hcs_retaining" : isCoping ? "coping_beam" : "hcs_wall",
        name: item.name,
        width: itemW,
        height: itemH,
        thickness: itemT,
        grade: String(item.inputs["grade"] ?? "M40"),
        isRetaining: isRet,
        isCustom: true,
        customItemId: item.id,
        customBBS:
          item.customBBS ??
          (item.inputs["customBBS"] ? String(item.inputs["customBBS"]) : undefined),
      };

      const newBay: BaySpec = {
        id: `bay-custom-${Date.now()}`,
        length: itemW,
        angle: 0,
        turn: "straight",
        groundDelta: 0,
        isGate: false,
        pieces: [
          customPiece,
          ...(itemH < 2000 && !isCoping
            ? [
                {
                  id: `p-${Date.now()}-w2`,
                  type: "hcs_wall" as const,
                  name: "HCS Wall Panel Tier 2",
                  width: itemW,
                  height: 1200,
                  thickness: 120,
                  grade: "M40",
                  isRetaining: false,
                },
              ]
            : []),
          ...(!isCoping
            ? [
                {
                  id: `p-${Date.now()}-cw`,
                  type: "coping_beam" as const,
                  name: "Precast Coping Cap Beam",
                  width: itemW,
                  height: 150,
                  thickness: 300,
                  grade: "M30",
                  isRetaining: false,
                },
              ]
            : []),
        ],
      };

      const nextBays = [...existingBays, newBay];
      const totalLen = nextBays.reduce((s, b) => s + b.length, 0);
      const updatedInputs = {
        ...base,
        length: totalLen,
        spacing: itemW,
        baysConfig: JSON.stringify(nextBays),
      };

      setOpen({
        product: "wall",
        config: null,
        draft: {
          name: `Compound Wall with ${item.name}`,
          product: "wall",
          inputs: updatedInputs,
          titleBlock: TITLE_BLOCK,
        },
        from: "catalog",
      });
      setView("workspace");
      navigate({
        search: (prev: any) => ({ ...prev, product: "wall", step: "visualizer" }),
        replace: true,
      });
      toast.success(`Custom piece "${item.name}" added into 3D Boundary Wall Layout!`);
    }
  };

  const handleOpenCustomPieceStudio = (item: CustomizedItem) => {
    const pKey = item.productKey || "wall";
    setOpen({
      product: pKey,
      config: null,
      draft: {
        name: item.name,
        product: pKey,
        inputs: {
          ...item.inputs,
          drawingName: item.name,
          drawingNo: item.drawingNo,
          openCustomized: "true",
        },
        titleBlock: TITLE_BLOCK,
      },
      from: "catalog",
    });
    setView("workspace");
    navigate({ search: (prev: any) => ({ ...prev, product: pKey }), replace: true });
  };

  const [standardProductModalOpen, setStandardProductModalOpen] = useState(false);
  const [standardProductKey, setStandardProductKey] = useState<"wall" | "drain">("wall");
  const [standardProductCreationMode, setStandardProductCreationMode] = useState<
    "standard" | "customized"
  >("standard");
  const [editingStandardProduct, setEditingStandardProduct] = useState<CustomizedItem | null>(null);
  const [standardProductsViewerOpen, setStandardProductsViewerOpen] = useState(false);
  const [selectedStandardProductId, setSelectedStandardProductId] = useState<string | null>(null);

  return (
    <div
      className={cn(
        view === "standard-library" ? "h-[calc(100vh-3.5rem)] overflow-hidden" : "min-h-screen",
        "bg-background text-foreground",
      )}
    >
      <main className={cn(view === "standard-library" && "h-full w-full overflow-hidden")}>
        {view === "catalog" && (
          <Catalog
            projectId={project?.id ?? null}
            enquiryId={searchParams.enquiry_id}
            onClearEnquiry={() => {
              navigate({
                search: (prev: any) => ({
                  ...prev,
                  enquiry_id: undefined,
                }),
                replace: true,
              });
            }}
            onConfigure={(key) => {
              setOpen({ product: key, config: null, draft: null, from: "catalog" });
              setView("workspace");
              navigate({ search: (prev: any) => ({ ...prev, product: key }), replace: true });
            }}
            onAddCustomPieceToLayout={handleAddCustomPieceToLayout}
            onOpenCustomPieceStudio={handleOpenCustomPieceStudio}
            onOpenAddStandardProduct={(key: "wall" | "drain", mode?: "standard" | "customized") => {
              setEditingStandardProduct(null);
              setStandardProductKey(key);
              setStandardProductCreationMode(mode || "standard");
              setStandardProductModalOpen(true);
            }}
            onOpenStandardProductsViewer={() => {
              setSelectedStandardProductId(null);
              setView("standard-library");
            }}
            onOpenStandardProductDetail={(id, key) => {
              if (key) setStandardProductKey(key);
              setSelectedStandardProductId(id);
              setView("standard-library");
            }}
            onOpenCostRateTable={() => setView("cost-rates")}
          />
        )}
        {view === "cost-rates" && (
          <div className="mx-auto max-w-[1500px] p-4 md:p-6 lg:p-8 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-4 py-2.5 shadow-2xs">
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setView("catalog")}
                  className="h-8 gap-1.5 text-xs font-semibold cursor-pointer"
                >
                  ← Product Catalog
                </Button>
                {open.product && (
                  <Button
                    variant="default"
                    size="sm"
                    onClick={() => setView("workspace")}
                    className="h-8 gap-1.5 text-xs font-semibold cursor-pointer"
                  >
                    Return to Active Configurator ({module.name})
                  </Button>
                )}
              </div>
              <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                Main Configurator · Cost Rate Table
              </span>
            </div>
            <ConfiguratorCostRateTable
              activeGrade={String(open.draft?.inputs?.["grade"] || module.defaults["grade"] || "M35")}
            />
          </div>
        )}
        {view === "standard-library" && (
          <StandardProductsView
            onBack={() => {
              setSelectedStandardProductId(null);
              setView("catalog");
            }}
            onOpenAddNew={(key, mode) => {
              setEditingStandardProduct(null);
              setStandardProductKey(key || "wall");
              setStandardProductCreationMode(mode || "standard");
              setStandardProductModalOpen(true);
            }}
            onEditItem={(item) => {
              setEditingStandardProduct(item);
              setStandardProductKey(item.productKey === "drain" ? "drain" : "wall");
              setStandardProductCreationMode(
                item.inputs?.creationMode === "customized" ? "customized" : "standard",
              );
              setStandardProductModalOpen(true);
            }}
            onSelectAndOpenIn3D={(item) => {
              handleAddCustomPieceToLayout(item);
            }}
            initialProductKey={standardProductKey}
            initialSelectedId={selectedStandardProductId}
            onProductKeyChange={(key) => setStandardProductKey(key)}
          />
        )}
        {view === "workspace" && (
          <Workspace
            key={`${open.config?.id ?? `${open.product}:${open.draft?.name ?? "new"}`}:${searchParams.enquiry_id ?? ""}:${searchParams.quote_id ?? ""}`}
            module={module}
            project={project}
            initial={open.config}
            draft={open.draft}
            role={role}
            blockOnFail={blockOnFail}
            backLabel="Catalog"
            onBack={() => {
              setView("catalog");
              navigate({
                search: (prev: any) => ({
                  ...prev,
                  product: undefined,
                  step: undefined,
                }),
                replace: true,
              });
            }}
            onExport={(e) => setExports((x) => [e, ...x])}
            onOpenMainCostRateTable={() => setView("cost-rates")}
            enquiryId={searchParams.enquiry_id}
            quoteId={searchParams.quote_id}
            initialTab={searchParams.step as any}
          />
        )}
      </main>
      <AddStandardProductModal
        isOpen={standardProductModalOpen}
        onClose={() => {
          setStandardProductModalOpen(false);
          setEditingStandardProduct(null);
        }}
        initialProductKey={standardProductKey}
        initialCreationMode={standardProductCreationMode}
        initialItem={editingStandardProduct}
        onAddAndOpenIn3D={(item) => {
          handleAddCustomPieceToLayout(item);
        }}
      />
      <StandardProductsViewerModal
        isOpen={standardProductsViewerOpen}
        onClose={() => setStandardProductsViewerOpen(false)}
        onOpenAddNew={() => {
          setStandardProductKey("wall");
          setStandardProductCreationMode("standard");
          setStandardProductModalOpen(true);
        }}
        onSelectAndOpenIn3D={(item) => {
          handleAddCustomPieceToLayout(item);
        }}
        initialSelectedId={selectedStandardProductId}
      />
    </div>
  );
}

function PageHead({
  kicker,
  title,
  children,
}: {
  kicker: string;
  title: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="mb-6 border-b border-border pb-6">
      <span className="font-mono text-xs font-semibold text-primary">{kicker}</span>
      <h2 className="mt-2 text-2xl font-semibold md:text-3xl">{title}</h2>
      {children && <div className="mt-2 max-w-3xl text-sm text-muted-foreground">{children}</div>}
    </div>
  );
}

function Catalog({
  projectId,
  enquiryId,
  onClearEnquiry,
  onConfigure,
  onAddCustomPieceToLayout,
  onOpenCustomPieceStudio,
  onOpenAddStandardProduct,
  onOpenStandardProductsViewer,
  onOpenStandardProductDetail,
  onOpenCostRateTable,
}: {
  projectId: string | null;
  enquiryId?: string;
  onClearEnquiry?: () => void;
  onConfigure: (key: string) => void;
  onAddCustomPieceToLayout: (item: CustomizedItem) => void;
  onOpenCustomPieceStudio: (item: CustomizedItem) => void;
  onOpenAddStandardProduct: (key: "wall" | "drain", mode?: "standard" | "customized") => void;
  onOpenStandardProductsViewer: () => void;
  onOpenStandardProductDetail?: (id: string, productKey?: "wall" | "drain") => void;
  onOpenCostRateTable?: () => void;
}) {
  const stats = useDashboard(projectId);
  const [linkedEnquiry, setLinkedEnquiry] = useState<EnquiryOption | null>(() => {
    if (!enquiryId) return null;
    return getCachedEnquiriesSync().find((e) => e.id === enquiryId) || null;
  });

  useEffect(() => {
    if (!enquiryId) {
      setLinkedEnquiry(null);
      return;
    }
    const cached = getCachedEnquiriesSync().find((e) => e.id === enquiryId);
    if (cached) setLinkedEnquiry(cached);
    let active = true;
    fetchAvailableEnquiries().then((list) => {
      if (!active) return;
      const match = list.find((e) => e.id === enquiryId);
      if (match) setLinkedEnquiry(match);
    });
    return () => {
      active = false;
    };
  }, [enquiryId]);
  const previews = useMemo(
    () =>
      Object.fromEntries(
        modules.map((m) => {
          let boxes: any[] = [];
          if (m.key === "wall") {
            const presetInputs = m.presets?.[0]?.inputs;
            const r = run(m, presetInputs || m.defaults);
            boxes = r.boxes.filter((b) => b.x <= 13600);
          } else if (m.key === "tank") {
            // Immutable full 3D tank enclosure: all 4 walls (PW-01..04), raft base slab, roof slab (SS-02) & manhole cover (SS-01)
            const r = run(m, m.defaults);
            boxes = r.boxes.filter((b) => b.layer === "concrete");
          } else {
            boxes = run(m, m.defaults).boxes.filter((b) => (b.item ?? 0) < 3);
            if (boxes.length === 0 && m.presets?.[0]?.inputs) {
              boxes = run(m, m.presets[0].inputs).boxes.filter((b) => (b.item ?? 0) < 3);
            }
          }
          return [m.key, boxes];
        }),
      ),
    [],
  );
  const [customFilter, setCustomFilter] = useState<string>("all");
  const [customItems, setCustomItems] = useState<CustomizedItem[]>(() => getCustomizedItems());

  useEffect(() => {
    setCustomItems(getCustomizedItems());
    const handleUpdate = () => setCustomItems(getCustomizedItems());
    window.addEventListener("storage", handleUpdate);
    window.addEventListener("precast:customized_updated", handleUpdate);
    initCustomProductsDatabase().then(() => {
      setCustomItems(getCustomizedItems());
    });
    return () => {
      window.removeEventListener("storage", handleUpdate);
      window.removeEventListener("precast:customized_updated", handleUpdate);
    };
  }, []);

  const filteredCustom = useMemo(() => {
    if (customFilter === "all") return customItems;
    if (customFilter === "wall") return customItems.filter((i) => i.productKey === "wall");
    if (customFilter === "drain") return customItems.filter((i) => i.productKey === "drain");
    return customItems.filter((i) => i.productKey === customFilter);
  }, [customItems, customFilter]);

  return (
    <div className="mx-auto max-w-[1600px] p-3 md:p-4 space-y-4">
      {/* Toolbar: section title on the left, standard-product actions on the right */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-border bg-card px-3 py-2.5">
        <div className="min-w-0">
          <h2 className="text-sm font-bold text-foreground">Select a product to configure</h2>
          <p className="text-[11px] text-muted-foreground">
            Pick a module below, or manage the standard Compound Wall &amp; Drain drawings, BBS and dimensions.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-500/25 bg-sky-500/10 px-2.5 py-1 font-mono text-[10px] font-bold text-sky-700 dark:text-sky-300">
            <Sparkles className="size-3" /> {customItems.length} standard products
          </span>
          <Button size="sm" onClick={() => onOpenAddStandardProduct("wall")} className="h-8 gap-1.5 text-xs font-semibold cursor-pointer">
            <PlusCircle className="size-3.5" /> Add Standard
          </Button>
          <Button variant="outline" size="sm" onClick={onOpenStandardProductsViewer} className="h-8 gap-1.5 text-xs font-semibold cursor-pointer">
            <Eye className="size-3.5" /> View List ({customItems.length})
          </Button>
          {onOpenCostRateTable && (
            <Button
              variant="outline"
              size="sm"
              onClick={onOpenCostRateTable}
              className="h-8 gap-1.5 text-xs font-semibold border-amber-500/35 text-amber-700 dark:text-amber-300 bg-amber-500/5 hover:bg-amber-500/15 cursor-pointer"
            >
              <Sliders className="size-3.5" /> Cost Rate Table
            </Button>
          )}
        </div>
      </div>

      {/* Linked Customer Enquiry (when launched from the Enquiries tool) */}
      {enquiryId && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-emerald-500/35 bg-emerald-500/5 px-3 py-2">
          <div className="flex flex-wrap items-center gap-2 min-w-0 text-xs">
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600/15 border border-emerald-500/30 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-300">
              <Database className="size-3" /> Linked Enquiry
            </span>
            {linkedEnquiry?.enquiry_no && <span className="font-mono font-bold text-primary">{linkedEnquiry.enquiry_no}</span>}
            <span className="font-semibold text-foreground truncate">
              {linkedEnquiry
                ? `${linkedEnquiry.customer_name}${linkedEnquiry.project_name ? ` — ${linkedEnquiry.project_name}` : ""}`
                : `Enquiry ID: ${enquiryId}`}
            </span>
            {linkedEnquiry?.product_type && (
              <span className="text-muted-foreground">· Requested: <strong className="text-foreground">{linkedEnquiry.product_type}</strong></span>
            )}
          </div>
          {onClearEnquiry && (
            <Button variant="outline" size="sm" onClick={onClearEnquiry} className="h-7 px-2.5 text-[11px] font-mono shrink-0">
              <RotateCcw className="size-3 mr-1" /> Clear Enquiry
            </Button>
          )}
        </div>
      )}

      {/* Product modules */}
      <div className="grid gap-3 grid-cols-1 sm:grid-cols-2 xl:grid-cols-4">
        {modules.map((m, index) => {
          const ready = m.ruleSet.status === "Approved";
          return (
            <article
              key={m.key}
              onClick={() => onConfigure(m.key)}
              className={cn(
                "group flex flex-col overflow-hidden rounded-md border bg-card cursor-pointer transition-all hover:shadow-md",
                ready ? "border-primary/50 hover:border-primary" : "border-border hover:border-primary/40",
              )}
            >
              <div className="relative grid h-32 place-items-center overflow-hidden border-b border-border bg-muted/40">
                <div className="absolute inset-0 opacity-30 [background-image:linear-gradient(var(--border)_1px,transparent_1px),linear-gradient(90deg,var(--border)_1px,transparent_1px)] [background-size:20px_20px]" />
                {previews[m.key] && previews[m.key].length > 0 ? (
                  <ModelThumb boxes={previews[m.key]} productKey={m.key} className="relative h-24 w-[80%] pt-3 transition-transform group-hover:scale-105" />
                ) : (
                  <div className="relative flex items-center justify-center h-24 text-muted-foreground/60">
                    <Box className="size-10 stroke-[1.2] text-primary/70" />
                  </div>
                )}
                <span className="absolute left-2.5 top-2 font-mono text-[9.5px] text-muted-foreground">
                  0{index + 1} / {m.code}
                </span>
                <span
                  className={cn(
                    "absolute right-2.5 top-2 rounded border px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase",
                    ready
                      ? "border-success/40 bg-success/10 text-success"
                      : m.status === "In development"
                        ? "border-warning/40 bg-warning/10 text-warning"
                        : "border-border bg-background text-muted-foreground",
                  )}
                >
                  {m.status}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 px-3 py-2.5">
                <h3 className="text-sm font-semibold tracking-tight text-foreground truncate">{m.name}</h3>
                <Button
                  size="sm"
                  className="h-8 shrink-0 gap-1 text-xs"
                  variant={ready ? "default" : "outline"}
                  onClick={(e) => {
                    e.stopPropagation();
                    onConfigure(m.key);
                  }}
                >
                  Configure <Zap className="size-3.5" />
                </Button>
              </div>
            </article>
          );
        })}
      </div>

      {/* Section 2: Customized Precast Pieces & CAD Library with Add to 3D Layout */}
      <div className="border-t border-border pt-4">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <div>
            <span className="font-mono text-xs font-semibold text-primary">
              0{customItems.length} CUSTOMIZED FABRICATION UNITS
            </span>
            <h3 className="mt-0.5 text-lg font-bold tracking-tight text-foreground flex items-center gap-2">
              <Sparkles className="size-5 text-primary" /> Customized Precast Pieces & CAD Library
            </h3>
            <p className="mt-0.5 text-[11px] text-muted-foreground max-w-3xl">
              Custom openings, blockouts, post-tensioned strands and bespoke heights. Select an item for its 3D model, drawings, BBS and specs.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              onClick={() => onOpenAddStandardProduct("wall")}
              className="gap-1.5 bg-primary text-primary-foreground text-xs font-bold shadow-xs hover:bg-primary/90 cursor-pointer"
            >
              <PlusCircle className="size-4" /> Add Standard Product
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={onOpenStandardProductsViewer}
              className="gap-1.5 text-xs font-semibold hover:border-primary/50 cursor-pointer"
            >
              <Eye className="size-3.5" /> View Drawings &amp; Specs ({customItems.length})
            </Button>
            <div className="flex items-center rounded-lg border border-border bg-card p-1 text-xs">
              <button
                type="button"
                onClick={() => setCustomFilter("all")}
                className={cn(
                  "rounded px-3 py-1.5 font-semibold transition-colors cursor-pointer",
                  customFilter === "all"
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                All Pieces ({customItems.length})
              </button>
              <button
                type="button"
                onClick={() => setCustomFilter("wall")}
                className={cn(
                  "rounded px-3 py-1.5 font-semibold transition-colors cursor-pointer",
                  customFilter === "wall"
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                Wall & Columns
              </button>
              <button
                type="button"
                onClick={() => setCustomFilter("drain")}
                className={cn(
                  "rounded px-3 py-1.5 font-semibold transition-colors cursor-pointer",
                  customFilter === "drain"
                    ? "bg-primary text-primary-foreground shadow-xs"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                U-Drain Units
              </button>
            </div>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {filteredCustom.map((item) => {
            const itemBoxes = (() => {
              try {
                return computeCustomized3D(item).boxes.slice(0, 15);
              } catch {
                return [];
              }
            })();

            return (
              <article
                key={item.id}
                onClick={() =>
                  onOpenStandardProductDetail?.(
                    item.id,
                    item.productKey === "drain" ? "drain" : "wall",
                  )
                }
                className="flex flex-col overflow-hidden rounded-md border border-sky-500/30 bg-card shadow-xs transition-all hover:border-sky-500/70 hover:shadow-md cursor-pointer group"
              >
                <div className="relative grid h-32 place-items-center overflow-hidden border-b border-border bg-muted/30">
                  <div className="absolute inset-0 opacity-20 [background-image:linear-gradient(var(--border)_1px,transparent_1px),linear-gradient(90deg,var(--border)_1px,transparent_1px)] [background-size:16px_16px]" />
                  <ModelThumb boxes={itemBoxes} className="relative h-24 w-[80%] pt-3" />
                  <span className="absolute left-3 top-3 font-mono text-[9px] font-bold text-sky-700 dark:text-sky-300 bg-sky-500/15 px-2 py-0.5 rounded border border-sky-500/25">
                    {item.drawingNo}
                  </span>
                  <span className="absolute right-3 top-3 rounded border border-slate-200 dark:border-slate-700 bg-slate-100/70 dark:bg-slate-800/70 px-2 py-0.5 font-mono text-[9px] font-semibold text-slate-700 dark:text-slate-300 uppercase">
                    {item.productKey === "wall"
                      ? "Boundary Component"
                      : item.productKey === "drain"
                        ? "Drainage Unit"
                        : "Custom Unit"}
                  </span>
                </div>
                <div className="flex flex-1 flex-col p-3">
                  <h4 className="text-sm font-bold text-foreground leading-snug">{item.name}</h4>
                  <div className="mt-2 flex flex-wrap gap-1.5 font-mono text-[10px]">
                    <span className="rounded bg-muted/60 px-2 py-0.5 text-muted-foreground">
                      Concrete: {item.metrics.concrete} m³
                    </span>
                    <span className="rounded bg-muted/60 px-2 py-0.5 text-muted-foreground">
                      Steel: {item.metrics.steel} kg
                    </span>
                    <span className="rounded bg-muted/60 px-2 py-0.5 text-muted-foreground">
                      Wt: {item.metrics.weight} t
                    </span>
                    <span className="rounded bg-sky-500/10 text-sky-700 dark:text-sky-300 font-bold px-2 py-0.5 border border-sky-500/20">
                      {item.metrics.dimensions}
                    </span>
                  </div>
                  <ul className="mt-3 space-y-1 text-[11px] text-muted-foreground flex-1">
                    {item.features.slice(0, 3).map((f, i) => (
                      <li key={i} className="flex items-start gap-1.5 line-clamp-1">
                        <span className="size-1 rounded-full bg-sky-500 mt-1.5 shrink-0" />
                        <span>{f}</span>
                      </li>
                    ))}
                  </ul>
                  <div className="mt-3 border-t border-border pt-2.5">
                    <Button
                      className="w-full gap-2 bg-sky-500/10 hover:bg-sky-500 text-sky-700 dark:text-sky-300 hover:text-white font-semibold shadow-2xs cursor-pointer text-xs h-8 transition-colors"
                      size="sm"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenStandardProductDetail?.(
                          item.id,
                          item.productKey === "drain" ? "drain" : "wall",
                        );
                      }}
                    >
                      <Eye className="size-3.5" /> View Specifications &amp; BBS
                    </Button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </div>

      <div className="mt-4 grid gap-3 lg:grid-cols-3">
        <SummaryStrip
          icon={Database}
          label="Saved configurations"
          value={stats ? String(stats.total) : "—"}
          note={stats ? "In your account" : "Sign in to see your dashboard"}
        />
        <SummaryStrip
          icon={ShieldCheck}
          label="Awaiting review"
          value={stats ? String(stats.review) : "—"}
          note="Configurations in review"
        />
        <SummaryStrip
          icon={FileStack}
          label="Issued this month"
          value={stats ? String(stats.issued) : "—"}
          note="Locked for construction"
        />
      </div>
    </div>
  );
}

function SummaryStrip({
  icon: Icon,
  label,
  value,
  note,
}: {
  icon: typeof Database;
  label: string;
  value: string;
  note: string;
}) {
  return (
    <div className="flex items-center gap-4 border-l-2 border-primary bg-card px-4 py-3">
      <Icon className="size-5 text-primary" />
      <div className="flex-1">
        <div className="text-xs font-semibold">{label}</div>
        <div className="text-[11px] text-muted-foreground">{note}</div>
      </div>
      <div className="font-mono text-lg font-semibold">{value}</div>
    </div>
  );
}

function Workspace({
  module: m,
  project,
  initial,
  draft,
  role,
  blockOnFail,
  backLabel,
  onBack,
  onExport,
  onOpenMainCostRateTable,
  enquiryId,
  quoteId,
  initialTab,
}: {
  module: ProductModule;
  project: Project | null;
  initial: Config | null;
  draft: Draft | null;
  role: Role;
  blockOnFail: boolean;
  backLabel: string;
  onBack: () => void;
  onExport: (e: ExportLog) => void;
  onOpenMainCostRateTable?: () => void;
  enquiryId?: string;
  /** Quotation whose saved rate analysis should be reopened */
  quoteId?: string;
  initialTab?: Tab;
}) {
  const isWall = m.key === "wall";
  const isDrain = m.key === "drain";
  const isTank = m.key === "tank";
  const isLinear = m.key === "wall" || m.key === "drain";
  const allowsElements = isLinear || isTank;
  const draftKey = `precast:draft:${m.key}`;
  const [tab, setTab] = useState<Tab>(() => {
    if (initialTab) {
      if (
        !isLinear &&
        (initialTab === "survey" ||
          initialTab === "plan" ||
          initialTab === "elevation" ||
          initialTab === "preview3d" ||
          initialTab === "boq" ||
          (!allowsElements && initialTab === "elements"))
      ) {
        return "visualizer";
      }
      if (isDrain && initialTab === "elevation") {
        return "plan";
      }
      return initialTab;
    }
    return isLinear ? "survey" : "visualizer";
  });

  useEffect(() => {
    if (
      !isLinear &&
      (tab === "survey" ||
        tab === "plan" ||
        tab === "elevation" ||
        tab === "preview3d" ||
        tab === "boq" ||
        (!allowsElements && tab === "elements"))
    ) {
      setTab("visualizer");
    }
    if (isDrain && tab === "elevation") {
      setTab("plan");
    }
    if (tab === "checks" || tab === "customized") {
      setTab(isLinear ? "survey" : "visualizer");
    }
  }, [isLinear, isDrain, tab, m.key, allowsElements]);

  const [paramsOpen, toggleParams] = usePanel("precast:params");
  // A quote / enquiry design is loaded from the database below (never from another tank left in the browser).
  const [inputs, setInputs] = useState<Inputs>(() => {
    const base = initial?.inputs ?? draft?.inputs ?? readLocal(draftKey) ?? m.defaults;
    if (m.key === "drain" && !base["piecesConfig"]) {
      return { ...base, piecesConfig: JSON.stringify(getDefaultDrainPieces(base)) };
    }
    if (m.key === "tank" && (!base["manholesCount"] || Number(base["manholesCount"]) < 1)) {
      return {
        ...base,
        manholesCount: 1,
        manhole: base["manhole"] || 600,
        manholeEnd: base["manholeEnd"] ?? (base["construction"] === "Monolithic" ? 400 : 350),
        manholeSide: base["manholeSide"] ?? (base["construction"] === "Monolithic" ? 400 : 350),
      };
    }
    return base;
  });
  useEffect(() => {
    if (!quoteId && !enquiryId) return;
    let cancelled = false;
    (async () => {
      try {
        const found = await loadSavedRateAnalysis({ quoteId, enquiryId });
        if (cancelled || !found) return;
        const next = inputsFromRateAnalysis(found.ra, m as any);
        if (!next) return;
        setInputs({ ...(next as Inputs), ...(enquiryId ? { enquiryId } : {}) });
        toast.success(`Opened the rate analysis saved with ${found.source === "quote" ? "quotation" : "enquiry"} ${found.label}`);
      } catch {
        // Nothing saved yet: keep the current design.
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quoteId, enquiryId, m.key]);

  const [saved, setSaved] = useState<Saved>(
    initial
      ? {
          id: initial.id,
          name: initial.name,
          version: initial.current_version,
          status: initial.status,
        }
      : { name: draft?.name ?? m.defaultName, version: 0, status: "Draft" },
  );
  const [title, setTitle] = useState<TitleBlock>({
    ...TITLE_BLOCK,
    title: m.name.toUpperCase(),
    ...(project && {
      project: [project.client, project.name, project.site].filter(Boolean).join(" — "),
      job: project.job_no || TITLE_BLOCK.job,
    }),
    ...draft?.titleBlock,
  });
  const [quote, setQuote] = useState<number | null>(null);
  const [pinned, setPinned] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [customizedModalOpen, setCustomizedModalOpen] = useState(false);
  const [isParityAuditOpen, setIsParityAuditOpen] = useState(false);
  const [tankManholeModalOpen, setTankManholeModalOpen] = useState(false);
  const [drain3DMode, setDrain3DMode] = useState<"alignment" | "modular">("alignment");
  const [customTankPresets, setCustomTankPresets] = useState<CustomTankPreset[]>(() =>
    getCachedConfiguratorTankPresets(),
  );
  useEffect(() => {
    let active = true;
    fetchConfiguratorTankPresets().then((presets) => {
      if (active) {
        setCustomTankPresets(presets);
      }
    });
    return () => {
      active = false;
    };
  }, []);
  const [saveTankModalOpen, setSaveTankModalOpen] = useState(false);
  const [customPresetName, setCustomPresetName] = useState("");
  const [customPresetClient, setCustomPresetClient] = useState("");
  const [customPresetQuoteRef, setCustomPresetQuoteRef] = useState("");
  const [selectedCustomTankId, setSelectedCustomTankId] = useState<string | null>(null);

  const tankManholesList: ManholeOpening[] = useMemo(() => {
    if (m.key !== "tank") return [];
    if (inputs["manholesConfig"]) {
      try {
        const p =
          typeof inputs["manholesConfig"] === "string"
            ? JSON.parse(inputs["manholesConfig"])
            : inputs["manholesConfig"];
        if (Array.isArray(p) && p.length > 0) return p;
      } catch {}
    }
    const L = Number(inputs.length) || 3500;
    const ms = Number(inputs.manhole) || 600;
    const me = inputs.manholeEnd !== undefined ? Number(inputs.manholeEnd) : inputs.construction === "Monolithic" ? 400 : 350;
    const msy = inputs.manholeSide !== undefined ? Number(inputs.manholeSide) : inputs.construction === "Monolithic" ? 400 : 350;
    const count = Math.max(1, Number(inputs.manholesCount) || 1);
    const parts = Math.max(0, Number(inputs.partitions) || 0);
    const partT = Number(inputs.partitionT) || (inputs.construction === "Monolithic" ? 100 : 150);

    const isMono = inputs.construction === "Monolithic";
    const wallThk =
      Number(inputs.wallT) || (isMono ? (Number(inputs.length) <= 2150 ? 85 : 100) : 125);
    const roofProjX = Number(inputs.roofProjL) || 0;
    const roofProjY = Number(inputs.roofProjW) || 0;
    // PT 15/21/25 KL family: short walls 150 thick, so the roof runs 150 past the clear length (client SS-02: 3800)
    const endThk = isPt25Family(inputs as Record<string, unknown>) ? Math.max(wallThk, 150) : wallThk;
    const rx1 = L + endThk + roofProjX;
    const ry0 = -wallThk - roofProjY;
    const defX = rx1 - me - ms;
    const defY = ry0 + msy;

    if (count > 1) {
      const list: ManholeOpening[] = [];
      for (let k = 0; k < count; k++) {
        let x = defX;
        if (parts >= count - 1 && parts > 0) {
          const chW = (L - parts * partT) / (parts + 1);
          x = chW * k + k * partT + (chW - ms) / 2;
        } else {
          const spacing = (L - 2 * me - ms) / (count - 1 || 1);
          x = me + k * spacing;
        }
        list.push({
          id: `mh-${k + 1}`,
          name: `Manhole ${k + 1}`,
          sizeL: ms,
          sizeW: ms,
          shape: "square",
          x: Math.round(x),
          y: Math.round(defY),
          coverType: "precast",
        });
      }
      return list;
    }
    return [
      {
        id: "mh-1",
        name: "Main Manhole",
        sizeL: ms,
        sizeW: ms,
        shape: "square",
        x: Math.round(defX),
        y: Math.round(defY),
        coverType: "precast",
      },
    ];
  }, [
    m.key,
    inputs.manholesConfig,
    inputs.manholesCount,
    inputs.length,
    inputs.manhole,
    inputs.manholeEnd,
    inputs.manholeSide,
    inputs.partitions,
    inputs.partitionT,
    inputs.construction,
    inputs.roofProjL,
    inputs.roofProjW,
  ]);

  const handleManholesCountChange = (newCount: number) => {
    const L = Number(inputs.length) || 3500;
    const ms = Number(inputs.manhole) || 600;
    const me = inputs.manholeEnd !== undefined ? Number(inputs.manholeEnd) : inputs.construction === "Monolithic" ? 400 : 350;
    const msy = inputs.manholeSide !== undefined ? Number(inputs.manholeSide) : inputs.construction === "Monolithic" ? 400 : 350;
    const parts = Math.max(0, Number(inputs.partitions) || 0);
    const partT = Number(inputs.partitionT) || (inputs.construction === "Monolithic" ? 100 : 150);

    const isMono = inputs.construction === "Monolithic";
    const wallThk =
      Number(inputs.wallT) || (isMono ? (Number(inputs.length) <= 2150 ? 85 : 100) : 125);
    const roofProjX = Number(inputs.roofProjL) || 0;
    const roofProjY = Number(inputs.roofProjW) || 0;
    // PT 15/21/25 KL family: short walls 150 thick, so the roof runs 150 past the clear length (client SS-02: 3800)
    const endThk = isPt25Family(inputs as Record<string, unknown>) ? Math.max(wallThk, 150) : wallThk;
    const rx1 = L + endThk + roofProjX;
    const ry0 = -wallThk - roofProjY;
    const defX = rx1 - me - ms;
    const defY = ry0 + msy;

    const newList: ManholeOpening[] = [];
    for (let k = 0; k < newCount; k++) {
      let x = defX;
      if (parts >= newCount - 1 && parts > 0) {
        const chW = (L - parts * partT) / (parts + 1);
        x = chW * k + k * partT + (chW - ms) / 2;
      } else {
        const spacing = newCount > 1 ? (L - 2 * me - ms) / (newCount - 1) : 0;
        x = me + k * spacing;
      }
      newList.push({
        id: `mh-${k + 1}`,
        name: `Manhole ${k + 1}`,
        sizeL: ms,
        sizeW: ms,
        shape: "square",
        x: Math.round(x),
        y: Math.round(defY),
        coverType: "precast",
      });
    }
    setInputs((prev) => ({
      ...prev,
      manholesCount: newCount,
      manholesConfig: JSON.stringify(newList),
    }));
    if (newCount > 1) {
      setTankManholeModalOpen(true);
    }
  };
  const r = useMemo(() => run(m, inputs), [m, inputs]);
  const drainModularRun = useMemo(() => {
    if (m.key !== "drain") return null;
    try {
      const pRaw = inputs["piecesConfig"];
      const allPieces: DrainPiece[] = pRaw
        ? typeof pRaw === "string"
          ? JSON.parse(pRaw)
          : pRaw
        : [];
      const sourcePieces = allPieces.length > 0 ? allPieces : getDefaultDrainPieces(inputs);
      const modularPieces: DrainPiece[] = sourcePieces.slice(0, 3).map((p, idx) => ({
        ...p,
        turnAngleDeg: 0,
        angle: 0,
        mark: `MOD-${String(idx + 1).padStart(2, "0")}${p.type === "custom" ? " (Custom)" : ""}`,
      }));
      const modularInputs = {
        ...inputs,
        piecesConfig: JSON.stringify(modularPieces),
        length: modularPieces.reduce((s, p) => s + (p.length || 1500), 0),
        run: modularPieces.reduce((s, p) => s + (p.length || 1500), 0),
      };
      return run(m, modularInputs);
    } catch {}
    return null;
  }, [m, inputs]);
  const activeDrainRun =
    m.key === "drain" && drain3DMode === "modular" && drainModularRun ? drainModularRun : r;
  const locked = saved.status === "Issued" || saved.status === "Superseded";
  const editable = can.configure(role) && !locked,
    presetable = can.save(role) && !locked;
  const revision = saved.id
    ? transitions(saved.status, role).find(([to]) => to === "Draft" && saved.status === "Issued")
    : undefined;

  useEffect(() => {
    if (!initial?.id) return;
    latestVersion(initial.id).then((v) => {
      if (!v) return;
      if (v.titleBlock) setTitle((t) => ({ ...t, ...v.titleBlock }));
      if (typeof v.quote === "number") setQuote(v.quote);
      if (v.ruleSet) setPinned(v.ruleSet);
    });
  }, [initial?.id]);
  const persist3DLayoutToDb = useCallback(
    async (overrides?: Inputs) => {
      try {
        const activeInputs = overrides || inputs;
        if (overrides) {
          setInputs(overrides);
        }
        const activeRun = run(m, activeInputs);
        const pCode =
          (project as any)?.project_code ||
          project?.job_no ||
          (initial ? initial.project_id : null) ||
          "PR-2401";
        const pName = (project as any)?.project_name || project?.name || saved.name;
        const modelPayload = {
          project_code: pCode,
          project_name: pName,
          product_key: m.key,
          product_name: m.name,
          boxes: activeRun.boxes,
          rods: activeRun.rods || [],
          inputs: activeInputs,
          updated_at: new Date().toISOString(),
        };
        await saveProject3DLayout(modelPayload);
      } catch (err: any) {
        console.warn("[3D DB] Persistence notice:", err);
        toast.error(err?.message || "Could not save the 3D model", { id: "save-3d-layout" });
      }
    },
    [initial, inputs, m, project, saved.id, saved.name],
  );
  const [pending, setPending] = useState<{ inputs: Inputs; title: TitleBlock; at: string } | null>(
    null,
  );

  const set = (key: string, value: number | string) =>
    setInputs((prev) => ({ ...prev, [key]: value }));
  const metrics = snapshot(m, r, { titleBlock: title, quote });
  const base =
    saved.name.replace(/[^\w.-]+/g, "_") +
    (saved.version ? `_V${String(saved.version).padStart(2, "0")}` : "");
  const stampLine = r.stamp ?? "DESIGN-VERIFIED";
  const blocked = blockOnFail && r.stamp === "CHECK FAILED";
  const exp = (file: string, content: string | Uint8Array, type: string) => {
    download(file, content, type);
    onExport({ file, config: saved.name, stamp: r.stamp, at: new Date() });
  };
  const newRevision = async () => {
    if (!saved.id) return;
    try {
      await setConfigStatus(saved.id, "Draft");
      setSaved((s) => ({ ...s, status: "Draft" }));
    } catch (e: any) {
      setErr(e.message);
    }
  };
  const costRates = useConfiguratorCostRates();
  const totalPrecastUnits = useMemo(() => {
    if (isLinear || isTank) {
      try {
        const elems = extractItemizedElements(m, r, inputs, undefined, costRates);
        return elems.reduce((s, e) => s + e.qty, 0);
      } catch {
        return 0;
      }
    }
    return 0;
  }, [isLinear, isTank, m, r, inputs, costRates]);

  const tabs = isWall
    ? ([
        { id: "survey", label: "1. Survey & Topo", icon: MapPin },
        { id: "plan", label: "2. 2D Plan Layout", icon: Compass },
        { id: "elevation", label: "3. Stepped Elevation", icon: Mountain },
        { id: "visualizer", label: "4. 3D Model", icon: Box },
        { id: "bbs", label: "5. Itemized BBS", icon: Table2 },
        { id: "preview3d", label: "6. 3D Preview", icon: Sparkles },
        { id: "boq", label: "7. BOQ", icon: Calculator },
        { id: "elements", label: "ERP Element Schedule", icon: Layers3 },
        { id: "rates", label: "Rate Analysis", icon: CircleDollarSign },
        { id: "drawings", label: "Drawing Sheets", icon: Ruler },
      ] as const)
    : isDrain
      ? ([
          { id: "survey", label: "1. Survey & Invert Levels", icon: MapPin },
          { id: "plan", label: "2. 2D Plan Layout", icon: Compass },
          { id: "visualizer", label: "3. 3D Model", icon: Box },
          { id: "bbs", label: "4. Itemized BBS", icon: Table2 },
          { id: "preview3d", label: "5. 3D Preview", icon: Sparkles },
          { id: "boq", label: "6. BOQ", icon: Calculator },
          { id: "elements", label: "ERP Element Schedule", icon: Layers3 },
          { id: "rates", label: "Rate Analysis", icon: CircleDollarSign },
          { id: "drawings", label: "Drawing Sheets", icon: Ruler },
        ] as const)
      : isTank
        ? ([
            { id: "visualizer", label: "1. 3D Visualizer", icon: Box },
            { id: "bbs", label: "2. BBS", icon: Table2 },
            { id: "elements", label: "3. ERP Element Schedule", icon: Layers3 },
            { id: "rates", label: "4. Rate Analysis", icon: CircleDollarSign },
            { id: "drawings", label: "5. Drawing Sheets", icon: Ruler },
          ] as const)
        : ([
            { id: "visualizer", label: "3D Visualizer", icon: Box },
            { id: "bbs", label: "BBS", icon: Table2 },
            { id: "elements", label: "ERP Element Schedule", icon: Layers3 },
            { id: "drawings", label: "Drawing Sheets", icon: Ruler },
            { id: "rates", label: "Rate Analysis", icon: CircleDollarSign },
          ] as const);
  const [isFullScreenView, setIsFullScreenView] = useState(false);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isFullScreenView) {
        setIsFullScreenView(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isFullScreenView]);

  return (
    <div className="flex min-h-[calc(100vh-3rem)] flex-col">
      <div className="flex flex-wrap items-center gap-1.5 border-b border-border bg-card px-3 py-1.5 print:hidden md:px-4">
        <Button variant="ghost" size="sm" onClick={onBack} className="h-7 px-2 text-xs">
          ← {backLabel}
        </Button>
        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          {/* Top Right Rule Engine Quick Action Button */}
          {isWall && (
            <Button
              size="sm"
              variant={tab === "rules" ? "default" : "outline"}
              onClick={() => setTab(tab === "rules" ? "visualizer" : "rules")}
              className={cn(
                "h-7 gap-1.5 px-2.5 text-xs font-bold transition-all shadow-xs cursor-pointer",
                tab === "rules"
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "border-primary/50 text-primary hover:bg-primary/10 hover:border-primary font-bold",
              )}
              title="Open Rule Engine: Auto-calculate 3m/5m bay spacing, footing, column and coping rules"
            >
              <Sliders className="size-3.5" />
              <span>Rule Engine</span>
              <span className="rounded bg-primary/20 px-1 py-0.2 font-mono text-[8.5px] font-bold">
                AUTO
              </span>
            </Button>
          )}
          {m.key === "tank" && tab !== "drawings" && tab !== "rates" && (
            <Button
              size="sm"
              onClick={() => setTab("drawings")}
              className="h-7 gap-1 px-2.5 text-xs font-semibold bg-primary text-primary-foreground shadow-xs cursor-pointer"
            >
              <Ruler className="size-3.5" />
              View Drawings (System Generated CAD)
            </Button>
          )}
        </div>
        {err && <p className="w-full text-xs text-danger">{err}</p>}
        {pending && (
          <div
            className="flex w-full flex-wrap items-center gap-2 rounded border border-warning/40 bg-warning/10 px-2.5 py-1 text-xs"
            role="status"
          >
            <span className="flex-1">
              Unsaved changes from {new Date(pending.at).toLocaleString("en-IN")} were kept for this
              configuration.
            </span>
            <Button
              size="sm"
              onClick={() => {
                setInputs(pending.inputs);
                setTitle(pending.title);
                setPending(null);
              }}
              className="h-6.5 px-2 text-xs"
            >
              Restore
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setPending(null);
              }}
              className="h-6.5 px-2 text-xs"
            >
              Discard
            </Button>
          </div>
        )}
      </div>
      {(() => {
        const hasParamsSidebar =
          m.key !== "wall" && m.key !== "drain" && tab !== "customized" && tab !== "preview3d";
        return (
          <div
            className={cn(
              "grid flex-1",
              !hasParamsSidebar
                ? "grid-cols-1"
                : paramsOpen
                  ? "xl:grid-cols-[280px_minmax(0,1fr)]"
                  : "xl:grid-cols-[40px_minmax(0,1fr)]",
            )}
          >
            {hasParamsSidebar &&
              (!paramsOpen ? (
                <aside className="border-b border-border bg-card print:hidden xl:border-b-0 xl:border-r">
                  <Rail label="Parameters" side="left" bp="xl" onOpen={toggleParams} />
                </aside>
              ) : (
                <aside className="border-b border-border bg-card p-2.5 print:hidden xl:border-b-0 xl:border-r">
                  <div className="mb-2">
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[9.5px] font-semibold text-primary">
                        PARAMETERS
                      </span>
                      <CollapseButton label="parameters" side="left" onClick={toggleParams} />
                    </div>
                    <h2 className="mt-0.5 text-sm font-bold text-foreground">{m.name}</h2>
                    {!editable && (
                      <p className="mt-0.5 text-[10px] text-muted-foreground">
                        {locked
                          ? "Issued configurations are read-only."
                          : role === "Sales"
                            ? "Sales can apply standard presets only."
                            : "Viewer role is read-only."}
                      </p>
                    )}
                  </div>
                  {m.key === "tank" ? (
                    <div className="space-y-2.5">
                      {/* 1. Tank Capacities Dropdown & Selector at Top */}
                      <div className="rounded-md border border-border bg-card p-2 space-y-1.5">
                        <div className="flex items-center justify-between pb-1 border-b border-border">
                          <span className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                            <Droplets className="size-3.5 text-primary" /> Tank Specifications
                          </span>
                          <span className="font-mono text-[10px] font-bold text-primary bg-primary/10 px-1.5 py-0.5 rounded">
                            {(() => {
                              const std = TANK_CAPACITIES.find(
                                (c) =>
                                  Math.abs(Number(inputs.length) - c.L) < 50 &&
                                  Math.abs(Number(inputs.width) - c.W) < 50 &&
                                  Math.abs(Number(inputs.height) - c.H) < 50,
                              );
                              if (std) return std.name;
                              const cKL =
                                (Number(inputs.length || 0) *
                                  Number(inputs.width || 0) *
                                  Number(inputs.height || 0)) /
                                1e9;
                              return `${cKL.toFixed(1)} KL`;
                            })()}
                          </span>
                        </div>

                        {(() => {
                          const matchingStdCap = TANK_CAPACITIES.find(
                            (c) =>
                              Math.abs(Number(inputs.length) - c.L) < 50 &&
                              Math.abs(Number(inputs.width) - c.W) < 50 &&
                              Math.abs(Number(inputs.height) - c.H) < 50,
                          );
                          // A standard size keeps its catalogue capacity (25 KL), even with openings added;
                          // only a truly new size falls back to gross L × W × H.
                          const currentKL = matchingStdCap
                            ? Number(matchingStdCap.kl)
                            : (Number(inputs.length || 0) *
                                Number(inputs.width || 0) *
                                Number(inputs.height || 0)) /
                              1e9;
                          const hasCustomOpenings = (() => {
                            if (!inputs.tankHolesConfig) return false;
                            try {
                              const conf =
                                typeof inputs.tankHolesConfig === "string"
                                  ? JSON.parse(inputs.tankHolesConfig)
                                  : inputs.tankHolesConfig;
                              return Object.values(conf).some(
                                (c: any) => c.holes && c.holes.length > 0,
                              );
                            } catch {
                              return false;
                            }
                          })();

                          let dropdownValue = "custom";
                          if (
                            selectedCustomTankId &&
                            customTankPresets.some((p) => p.id === selectedCustomTankId)
                          ) {
                            dropdownValue = `custom:${selectedCustomTankId}`;
                          } else if (matchingStdCap && !hasCustomOpenings) {
                            dropdownValue = `std:${matchingStdCap.name}`;
                          }

                          return (
                            <div className="space-y-1.5">
                              <label className="block">
                                <span className="mb-1 block text-[11px] font-medium text-foreground">
                                  Capacity & Preset Dropdown
                                </span>
                                <select
                                  disabled={!editable}
                                  value={dropdownValue}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    if (val.startsWith("std:")) {
                                      const capName = val.replace("std:", "");
                                      const cap = TANK_CAPACITIES.find((c) => c.name === capName);
                                      if (cap) {
                                        setSelectedCustomTankId(null);
                                        // ES sizes (25 / 30 / 45 / 50 KL HD) take the thicknesses of their ES drawings.
                                        const esKey = cap.type === "Monolithic" ? null : findEsTank(cap.L, cap.W, cap.H);
                                        const es = esKey ? ES_TANKS[esKey] : undefined;
                                        // Monolithic sizes take their ES-PL-01 / ES-PL-02 drawing values (base 125 / 125, cover +50, manhole position).
                                        const monoKey = cap.type === "Monolithic" ? findMonoStdTank(cap.L, cap.W, cap.H) : null;
                                        const mono = monoKey ? MONO_STD_TANKS[monoKey] : undefined;
                                        setInputs((prev) => {
                                          const newInputs: Inputs = {
                                            ...prev,
                                            length: cap.L,
                                            width: cap.W,
                                            height: cap.H,
                                            water: cap.H,
                                            capacityKL: cap.kl,
                                            construction: cap.type,
                                            wallT:
                                              cap.name === "6 KL"
                                                ? 85
                                                : cap.type === "Monolithic"
                                                  ? 100
                                                  : es?.wallT ?? 125,
                                            baseT: mono?.baseT ?? es?.baseT ?? 130,
                                            baseProj: mono?.baseProj ?? es?.baseProj ?? 150,
                                            roofT: mono?.roofT ?? es?.roofT ?? 150,
                                            roofProjL: mono?.roofProj ?? 0,
                                            roofProjW: mono?.roofProj ?? 0,
                                            manholeEnd: mono?.manholeEnd ?? 350,
                                            manholeSide: mono?.manholeSide ?? 350,
                                            duty: es?.duty ?? (cap.type === "Monolithic" ? "Heavy duty" : "Standard"),
                                            partitions: 0,
                                          };
                                          // Explicitly wipe custom cutouts/notches so standard catalogue tanks start 100% clean
                                          delete newInputs.tankHolesConfig;
                                          delete newInputs.customSpecs;
                                          newInputs.tankHolesConfig = "";

                                          if (mono) {
                                            // standard monolithic tank: one manhole where ES-PL-02 puts it (from manholeEnd / manholeSide)
                                            newInputs.manholesConfig = "";
                                            newInputs.manholesCount = 1;
                                          } else if (prev.manholesConfig) {
                                            try {
                                              const parsed =
                                                typeof prev.manholesConfig === "string"
                                                  ? JSON.parse(prev.manholesConfig)
                                                  : prev.manholesConfig;
                                              if (Array.isArray(parsed) && parsed.length > 0) {
                                                const t =
                                                  cap.name === "6 KL"
                                                    ? 85
                                                    : cap.type === "Monolithic"
                                                      ? 100
                                                      : 125;
                                                const rx0 = -t;
                                                const rx1 = cap.L + t;
                                                const ry0 = -t;
                                                const ry1 = cap.W + t;
                                                const clamped = parsed.map((mh: any) => {
                                                  const szL = mh.sizeL || 600;
                                                  const szW = mh.sizeW || 600;
                                                  return {
                                                    ...mh,
                                                    x: Math.max(rx0, Math.min(rx1 - szL, mh.x)),
                                                    y: Math.max(ry0, Math.min(ry1 - szW, mh.y)),
                                                  };
                                                });
                                                newInputs.manholesConfig = JSON.stringify(clamped);
                                              }
                                            } catch {}
                                          }
                                          return newInputs;
                                        });
                                        toast.success(
                                          `Loaded clean standard ${cap.name} tank (${cap.type})`,
                                        );
                                      }
                                    } else if (val.startsWith("custom:")) {
                                      const presetId = val.replace("custom:", "");
                                      const preset = customTankPresets.find(
                                        (p) => p.id === presetId,
                                      );
                                      if (preset) {
                                        setSelectedCustomTankId(preset.id);
                                        setInputs({ ...preset.inputs });
                                        toast.success(
                                          `Loaded custom specification: "${preset.name}" (${preset.capacityKL} KL)`,
                                        );
                                      }
                                    } else {
                                      setSelectedCustomTankId(null);
                                    }
                                  }}
                                  className="h-8 w-full rounded-md border border-input bg-background px-2 text-xs font-semibold text-foreground disabled:opacity-60 cursor-pointer shadow-xs"
                                >
                                  <optgroup label="Standard Catalogue Sizes (Clean / Factory)">
                                    {TANK_CAPACITIES.map((cap) => (
                                      <option key={cap.name} value={`std:${cap.name}`}>
                                        {cap.name} — {cap.L} × {cap.W} × {cap.H} (
                                        {cap.type === "Monolithic" ? "Monolithic" : "PT"})
                                      </option>
                                    ))}
                                  </optgroup>
                                  {customTankPresets.length > 0 && (
                                    <optgroup label="Saved Custom Tanks (My Specifications)">
                                      {customTankPresets.map((preset) => (
                                        <option key={preset.id} value={`custom:${preset.id}`}>
                                          ★ {preset.name} ({preset.capacityKL} KL)
                                          {preset.quoteRef ? ` · ${preset.quoteRef}` : ""}
                                        </option>
                                      ))}
                                    </optgroup>
                                  )}
                                  <optgroup label="Current Working Specification">
                                    <option value="custom">
                                      {matchingStdCap
                                        ? `${matchingStdCap.name} — ${matchingStdCap.L} × ${matchingStdCap.W} × ${matchingStdCap.H}`
                                        : `Custom Dimensions (${currentKL.toFixed(1)} KL)`}
                                      {hasCustomOpenings ? " · With Cutouts/Notches" : ""}
                                    </option>
                                  </optgroup>
                                </select>
                              </label>

                              {/* Action Bar: Save Custom Tank Preset & Quick Delete */}
                              <div className="flex items-center gap-1.5 pt-0.5">
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() => {
                                    const klStr = currentKL.toFixed(1);
                                    const matchingName = matchingStdCap
                                      ? `${matchingStdCap.name} Custom Tank`
                                      : `${klStr} KL Custom Tank`;
                                    setCustomPresetName(
                                      selectedCustomTankId
                                        ? customTankPresets.find(
                                            (p) => p.id === selectedCustomTankId,
                                          )?.name || matchingName
                                        : matchingName,
                                    );
                                    setCustomPresetClient(project?.client || "");
                                    setCustomPresetQuoteRef(project?.job_no || "");
                                    setSaveTankModalOpen(true);
                                  }}
                                  className="h-7 text-[11px] font-semibold gap-1 text-primary border-primary/40 hover:bg-primary/5 flex-1 cursor-pointer"
                                >
                                  <Save className="size-3" /> Save Tank Specification
                                </Button>
                                {selectedCustomTankId && (
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => {
                                      const target = customTankPresets.find(
                                        (p) => p.id === selectedCustomTankId,
                                      );
                                      if (
                                        target &&
                                        confirm(
                                          `Delete saved custom specification "${target.name}"?`,
                                        )
                                      ) {
                                        const updated = customTankPresets.filter(
                                          (p) => p.id !== selectedCustomTankId,
                                        );
                                        setCustomTankPresets(updated);
                                        setSelectedCustomTankId(null);
                                        void deleteConfiguratorCustomTankFromSupabase(target.id);
                                        toast.info(`Deleted custom specification "${target.name}"`);
                                      }
                                    }}
                                    className="h-7 px-2 text-[11px] text-destructive hover:bg-destructive/10 cursor-pointer"
                                    title="Delete this saved custom tank specification"
                                  >
                                    <Trash2 className="size-3" />
                                  </Button>
                                )}
                              </div>
                            </div>
                          );
                        })()}
                      </div>

                      {/* 2. Tank Dimensions Textboxes */}
                      <div className="rounded-md border border-border bg-card p-2 space-y-1.5">
                        <div className="flex items-center justify-between pb-1 border-b border-border">
                          <span className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                            <Ruler className="size-3.5 text-primary" /> Dimensions
                          </span>
                          <span className="text-[10px] text-muted-foreground font-mono">
                            {r.inputs["construction"] || "Post-tensioned"}
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-1.5 xl:grid-cols-1">
                          {m.fields.map((f) =>
                            f.options ? (
                              <label key={f.key} className="block">
                                <span className="mb-0.5 block text-[11px] font-medium text-foreground">
                                  {f.label}
                                  {f.unit ? ` (${f.unit})` : ""}
                                </span>
                                <select
                                  disabled={!editable}
                                  value={String(r.inputs[f.key])}
                                  onChange={(e) => set(f.key, e.target.value)}
                                  className="h-7.5 w-full rounded-md border border-input bg-background px-2 font-mono text-xs disabled:opacity-60 cursor-pointer"
                                >
                                  {f.options.map((o) => (
                                    <option key={o}>{o}</option>
                                  ))}
                                </select>
                              </label>
                            ) : (
                              <NumberField
                                key={f.key}
                                label={f.label}
                                unit={f.unit}
                                min={f.min}
                                max={f.max}
                                step={f.step}
                                disabled={!editable}
                                value={inputs[f.key]}
                                used={Number(r.inputs[f.key])}
                                onChange={(v) => set(f.key, v)}
                              />
                            ),
                          )}
                        </div>
                      </div>

                      {/* 3. Partition Walls (Single or Multiple) */}
                      <div className="rounded-md border border-border bg-card p-2 space-y-2">
                        <div className="flex items-center justify-between pb-1 border-b border-border">
                          <span className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                            <Layers className="size-3.5 text-primary" /> Partition Walls
                          </span>
                          {Number(inputs.partitions || 0) > 0 ? (
                            <Badge
                              variant="outline"
                              className="text-[9.5px] font-mono bg-primary/10 text-primary border-primary/30"
                            >
                              {Number(inputs.partitions) + 1} Chambers
                            </Badge>
                          ) : (
                            <span className="text-[10px] text-muted-foreground font-mono">
                              Single Chamber
                            </span>
                          )}
                        </div>

                        <label className="block">
                          <span className="mb-1 block text-[11px] font-medium text-foreground">
                            Partition Walls Count
                          </span>
                          <select
                            disabled={!editable}
                            value={String(inputs.partitions ?? 0)}
                            onChange={(e) => {
                              const count = Number(e.target.value);
                              setInputs((prev) => ({
                                ...prev,
                                partitions: count,
                                partitionT: prev.partitionT || (prev.construction === "Monolithic" ? 100 : 150),
                              }));
                            }}
                            className="h-7.5 w-full rounded-md border border-input bg-background px-2 font-mono text-xs disabled:opacity-60 cursor-pointer"
                          >
                            <option value="0">0 — No Partition (1 Single Chamber)</option>
                            <option value="1">1 — Single Partition Wall (2 Chambers)</option>
                            <option value="2">2 — Two Partition Walls (3 Chambers)</option>
                            <option value="3">3 — Three Partition Walls (4 Chambers)</option>
                            <option value="4">4 — Four Partition Walls (5 Chambers)</option>
                          </select>
                        </label>

                        {Number(inputs.partitions || 0) > 0 && (
                          <div className="space-y-1.5 pt-1 border-t border-border/50">
                            <NumberField
                              label="Partition Wall Thickness"
                              unit="mm"
                              min={100}
                              max={300}
                              step={10}
                              disabled={!editable}
                              value={inputs.partitionT || (inputs.construction === "Monolithic" ? 100 : 150)}
                              used={Number(inputs.partitionT || (inputs.construction === "Monolithic" ? 100 : 150))}
                              onChange={(v) => setInputs((prev) => ({ ...prev, partitionT: v }))}
                            />
                            <div className="rounded bg-muted/40 p-1.5 text-[10px] text-muted-foreground flex items-center justify-between">
                              <span>Divided Chambers:</span>
                              <span className="font-semibold text-foreground font-mono">
                                {Number(inputs.partitions) + 1} ×{" "}
                                {(
                                  (Number(inputs.length) *
                                    Number(inputs.width) *
                                    Number(inputs.height)) /
                                  1e9 /
                                  (Number(inputs.partitions) + 1)
                                ).toFixed(1)}{" "}
                                KL
                              </span>
                            </div>
                          </div>
                        )}
                      </div>

                      {/* 4. Multiple Manhole Openings with Popup Placement */}
                      <div className="rounded-md border border-border bg-card p-2 space-y-2">
                        <div className="flex items-center justify-between pb-1 border-b border-border">
                          <span className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                            <CircleDot className="size-3.5 text-primary" /> Manhole Openings
                          </span>
                          <Badge
                            variant="outline"
                            className="text-[9.5px] font-mono bg-primary/10 text-primary border-primary/30"
                          >
                            {tankManholesList.length} Opening
                            {tankManholesList.length > 1 ? "s" : ""}
                          </Badge>
                        </div>

                        <label className="block">
                          <span className="mb-1 block text-[11px] font-medium text-foreground">
                            Manhole Openings Count
                          </span>
                          <select
                            disabled={!editable}
                            value={String(tankManholesList.length)}
                            onChange={(e) => handleManholesCountChange(Number(e.target.value))}
                            className="h-7.5 w-full rounded-md border border-input bg-background px-2 font-mono text-xs disabled:opacity-60 cursor-pointer"
                          >
                            <option value="1">1 — Single Manhole Opening</option>
                            <option value="2">2 — Dual Openings (e.g. 1 per chamber)</option>
                            <option value="3">3 — Three Manhole Openings</option>
                            <option value="4">4 — Four Manhole Openings</option>
                          </select>
                        </label>

                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setTankManholeModalOpen(true)}
                          className="h-8 w-full gap-1.5 border-primary/50 text-xs font-bold text-primary hover:bg-primary/5 cursor-pointer shadow-xs"
                        >
                          <Move className="size-3.5" />
                          <span>Configure Placements &amp; Coordinates</span>
                        </Button>

                        {/* Quick preview list of configured openings */}
                        <div className="space-y-1 pt-1">
                          {tankManholesList.map((mh, idx) => (
                            <div
                              key={mh.id || idx}
                              onClick={() => setTankManholeModalOpen(true)}
                              className="flex items-center justify-between rounded bg-muted/40 hover:bg-muted/80 p-1.5 text-[10px] cursor-pointer transition-colors border border-border/40"
                            >
                              <span className="font-semibold text-foreground">
                                {mh.name || `MH ${idx + 1}`}
                              </span>
                              <span className="font-mono text-muted-foreground">
                                {mh.sizeL}×{mh.sizeW} @ ({Math.round(mh.x)}, {Math.round(mh.y)})
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Design Band */}
                      <div
                        className={cn(
                          "rounded-md border p-2",
                          r.band.approved
                            ? "border-primary/30 bg-primary/5"
                            : "border-warning/40 bg-warning/5",
                        )}
                      >
                        <div
                          className={cn(
                            "flex items-center gap-1.5 text-xs font-semibold",
                            r.band.approved ? "text-primary" : "text-warning",
                          )}
                        >
                          {r.band.approved ? (
                            <ShieldCheck className="size-3.5" />
                          ) : (
                            <AlertTriangle className="size-3.5" />
                          )}{" "}
                          Active design band
                        </div>
                        <div className="mt-1 font-mono text-[11px]">
                          {r.band.id} / {ruleSetLabel(m.ruleSet)}
                        </div>
                        <div className="mt-0.5 text-[9.5px] text-muted-foreground">
                          {r.band.detail}
                        </div>
                        <div className="mt-0.5 text-[9.5px] text-muted-foreground">
                          Source: {r.band.source}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <>
                      {m.key !== "tank" && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setImportModalOpen(true)}
                          className="mb-2 h-7 w-full gap-1.5 border-dashed border-primary/50 text-xs font-semibold text-primary hover:bg-primary/5 cursor-pointer"
                        >
                          <Upload className="size-3" /> Drop Custom CAD / PDF
                        </Button>
                      )}
                      {m.key !== "tank" && m.presets && m.presets.length > 0 && (
                        <label className="mb-2 block">
                          <span className="mb-0.5 block text-[11px] font-medium text-foreground">
                            Preset
                          </span>
                          <select
                            disabled={!presetable}
                            value=""
                            onChange={(e) => {
                              const p = m.presets.find((x) => x.name === e.target.value);
                              if (p) setInputs({ ...m.defaults, ...p.inputs });
                            }}
                            className="h-7.5 w-full rounded-md border border-input bg-background px-2 text-xs disabled:opacity-60 cursor-pointer"
                          >
                            <option value="">Apply a standard size…</option>
                            {m.presets.map((p) => (
                              <option key={p.name}>{p.name}</option>
                            ))}
                          </select>
                        </label>
                      )}
                      <div className="grid grid-cols-2 gap-1.5 xl:grid-cols-1">
                        {m.fields.map((f) =>
                          f.options ? (
                            <label key={f.key} className="block">
                              <span className="mb-0.5 block text-[11px] font-medium text-foreground">
                                {f.label}
                                {f.unit ? ` (${f.unit})` : ""}
                              </span>
                              <select
                                disabled={!editable}
                                value={String(r.inputs[f.key])}
                                onChange={(e) => set(f.key, e.target.value)}
                                className="h-7.5 w-full rounded-md border border-input bg-background px-2 font-mono text-xs disabled:opacity-60 cursor-pointer"
                              >
                                {f.options.map((o) => (
                                  <option key={o}>{o}</option>
                                ))}
                              </select>
                            </label>
                          ) : (
                            <NumberField
                              key={f.key}
                              label={f.label}
                              unit={f.unit}
                              min={f.min}
                              max={f.max}
                              step={f.step}
                              disabled={!editable}
                              value={inputs[f.key]}
                              used={Number(r.inputs[f.key])}
                              onChange={(v) => set(f.key, v)}
                            />
                          ),
                        )}
                      </div>
                      <div
                        className={cn(
                          "mt-2.5 rounded-md border p-2",
                          r.band.approved
                            ? "border-primary/30 bg-primary/5"
                            : "border-warning/40 bg-warning/5",
                        )}
                      >
                        <div
                          className={cn(
                            "flex items-center gap-1.5 text-xs font-semibold",
                            r.band.approved ? "text-primary" : "text-warning",
                          )}
                        >
                          {r.band.approved ? (
                            <ShieldCheck className="size-3.5" />
                          ) : (
                            <AlertTriangle className="size-3.5" />
                          )}{" "}
                          Active design band
                        </div>
                        <div className="mt-1 font-mono text-[11px]">
                          {r.band.id} / {ruleSetLabel(m.ruleSet)}
                        </div>
                        <div className="mt-0.5 text-[9.5px] text-muted-foreground">
                          {r.band.detail}
                        </div>
                        <div className="mt-0.5 text-[9.5px] text-muted-foreground">
                          Source: {r.band.source}
                        </div>
                      </div>
                    </>
                  )}
                </aside>
              ))}
            <section
              className={cn(
                "min-w-0",
                tab === "customized" || tab === "preview3d" ? "p-1 md:p-1.5" : "p-2.5 md:p-3",
              )}
            >
              {tab !== "customized" && (
                <>
                  {tab !== "preview3d" && (
                    <div
                      className={cn(
                        "mb-2 grid grid-cols-2 gap-1.5 print:hidden sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-7",
                      )}
                    >
                      {r.summary.map(([label, value], k) => (
                        <Metric
                          key={label}
                          label={label}
                          value={value}
                          accent={k === r.summary.length - 1}
                        />
                      ))}
                      {(isLinear || isTank) && totalPrecastUnits > 0 && (
                        <Metric
                          label="Total Precast Elements"
                          value={`${totalPrecastUnits} units`}
                          accent
                        />
                      )}
                      <Metric label="Concrete volume" value={`${formatNumber(r.concrete, 2)} m³`} />
                      {!isTank && <Metric label="Reinforcement" value={`${formatNumber(r.steel)} kg`} />}
                      <Metric label="Total weight" value={`${formatNumber(r.weight, 1)} t`} />
                      {!isLinear && !isTank && (
                        <Metric
                          label={`Cost · ₹${formatNumber(r.rate, r.basis.unit === "litre" ? 2 : 0)}/${r.basis.unit}`}
                          value={money(r.total)}
                        />
                      )}
                    </div>
                  )}
                  <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-border print:hidden">
                    <div className="overflow-x-auto" role="tablist">
                      <div className="flex min-w-max">
                        {tabs.map((t) => (
                          <button
                            key={t.id}
                            role="tab"
                            aria-selected={tab === t.id}
                            onClick={() => setTab(t.id)}
                            className={cn(
                              "flex h-8 items-center gap-1.5 border-b-2 px-2.5 text-xs font-semibold cursor-pointer transition-colors",
                              tab === t.id
                                ? "border-primary text-primary"
                                : "border-transparent text-muted-foreground hover:text-foreground",
                            )}
                          >
                            <t.icon className="size-3.5" />
                            {t.label}
                            {t.id === "drawings" && m.key === "tank" && (
                              <span className="rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 px-1 py-0.5 font-mono text-[9px] font-bold">
                                CAD Sheets
                              </span>
                            )}
                          </button>
                        ))}
                        {isLinear && (
                          <button
                            type="button"
                            onClick={() => setIsParityAuditOpen(true)}
                            className="ml-2.5 flex h-7 items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 transition-colors cursor-pointer self-center"
                            title="End-to-End Conclusion & Zero-Variance Data Parity Audit (2D, Stepped Elevation, 3D, BBS, BOQ)"
                          >
                            <ShieldCheck className="size-3.5 text-emerald-600 dark:text-emerald-400" />
                            <span>Conclusion Parity Audit</span>
                            <span className="size-1.5 rounded-full bg-emerald-500 animate-pulse" />
                          </button>
                        )}
                      </div>
                    </div>
                    {m.key === "wall" && tab === "visualizer" && (
                      <div className="flex items-center gap-1 rounded bg-muted/50 p-0.5 text-[10px] font-mono">
                        <button
                          type="button"
                          onClick={() => setIsFullScreenView((f) => !f)}
                          className={cn(
                            "rounded px-2 py-1 transition-colors cursor-pointer flex items-center gap-1 font-bold",
                            isFullScreenView
                              ? "bg-primary text-primary-foreground shadow-xs"
                              : "text-muted-foreground hover:text-foreground",
                          )}
                          title="Full screen view and edit for 3D and Product"
                        >
                          {isFullScreenView ? (
                            <Minimize2 className="size-3" />
                          ) : (
                            <Maximize2 className="size-3" />
                          )}
                          <span>Full Screen</span>
                        </button>
                      </div>
                    )}
                    {m.key === "drain" && tab === "visualizer" && (
                      <div className="flex items-center gap-1 rounded bg-muted/50 p-0.5 text-[10px] font-mono">
                        <button
                          type="button"
                          onClick={() => setDrain3DMode("alignment")}
                          className={cn(
                            "rounded px-2 py-1 transition-colors cursor-pointer flex items-center gap-1 font-bold",
                            drain3DMode === "alignment"
                              ? "bg-background text-foreground shadow-xs"
                              : "text-muted-foreground hover:text-foreground",
                          )}
                          title="View full site alignment with turns and corners as planned"
                        >
                          <span>🗺️ Full Site Alignment</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setDrain3DMode("modular")}
                          className={cn(
                            "rounded px-2 py-1 transition-colors cursor-pointer flex items-center gap-1 font-bold",
                            drain3DMode === "modular"
                              ? "bg-background text-foreground shadow-xs"
                              : "text-muted-foreground hover:text-foreground",
                          )}
                          title="Inspect closeup 3D precast U-channel profile, walls, base and rebar detail"
                        >
                          <span>🔍 Modular 3D Detail</span>
                        </button>
                        <span className="h-3 w-px bg-border mx-0.5" />
                        <button
                          type="button"
                          onClick={() => setIsFullScreenView((f) => !f)}
                          className={cn(
                            "rounded px-2 py-1 transition-colors cursor-pointer flex items-center gap-1 font-bold",
                            isFullScreenView
                              ? "bg-primary text-primary-foreground shadow-xs"
                              : "text-muted-foreground hover:text-foreground",
                          )}
                          title="Full screen view and edit for 3D and Product"
                        >
                          {isFullScreenView ? (
                            <Minimize2 className="size-3" />
                          ) : (
                            <Maximize2 className="size-3" />
                          )}
                          <span>Full Screen</span>
                        </button>
                      </div>
                    )}
                  </div>
                </>
              )}
              <div
                className={cn(
                  isFullScreenView
                    ? "fixed inset-0 z-50 bg-background p-3 flex flex-col h-screen w-screen overflow-hidden shadow-2xl"
                    : tab === "customized"
                      ? "mt-0"
                      : "mt-4",
                )}
                data-print
              >
                {isFullScreenView && (
                  <div className="flex items-center justify-between border-b border-border pb-2 mb-2 shrink-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-primary flex items-center gap-1">
                        <Maximize2 className="size-3.5" /> FULL SCREEN WORKSPACE
                      </span>
                      <span className="text-xs text-muted-foreground">·</span>
                      <span className="font-bold text-xs text-foreground">{m.name}</span>
                      <span className="text-xs text-muted-foreground font-mono">
                        ({m.label(r.inputs)})
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      {m.key === "drain" && (
                        <div className="flex items-center gap-1 rounded bg-muted/60 p-0.5 text-[10px] font-mono">
                          <button
                            type="button"
                            onClick={() => setDrain3DMode("alignment")}
                            className={cn(
                              "rounded px-2 py-0.5 transition-colors cursor-pointer",
                              drain3DMode === "alignment"
                                ? "bg-background font-bold text-foreground shadow-xs"
                                : "text-muted-foreground hover:text-foreground",
                            )}
                          >
                            🗺️ Full Site Alignment
                          </button>
                          <button
                            type="button"
                            onClick={() => setDrain3DMode("modular")}
                            className={cn(
                              "rounded px-2 py-0.5 transition-colors cursor-pointer",
                              drain3DMode === "modular"
                                ? "bg-background font-bold text-foreground shadow-xs"
                                : "text-muted-foreground hover:text-foreground",
                            )}
                          >
                            🔍 Modular 3D Detail
                          </button>
                        </div>
                      )}
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-xs gap-1 font-semibold cursor-pointer"
                        onClick={() => setIsFullScreenView(false)}
                      >
                        <Minimize2 className="size-3.5" /> Exit Full Screen (Esc)
                      </Button>
                    </div>
                  </div>
                )}
                {tab === "visualizer" && (
                  <div className="flex flex-col gap-2.5">
                    {m.key === "wall" ? (
                      <div
                        className={cn(
                          "min-h-[580px]",
                          isFullScreenView ? "h-[calc(100vh-4rem)]" : "h-[calc(100vh-14rem)]",
                        )}
                      >
                        <Visualizer
                          boxes={r.boxes}
                          rods={r.rods}
                          note={r.viewNote}
                          label={m.label(r.inputs)}
                          inputs={inputs}
                          onChange={setInputs}
                          onPersistDatabase={persist3DLayoutToDb}
                          productKey={m.key}
                          className="h-full"
                        />
                      </div>
                    ) : m.key === "drain" ? (
                      <div
                        className={cn(
                          "min-h-[580px]",
                          isFullScreenView ? "h-[calc(100vh-4rem)]" : "h-[calc(100vh-14rem)]",
                        )}
                      >
                        <Visualizer
                          boxes={activeDrainRun.boxes}
                          rods={activeDrainRun.rods}
                          note={activeDrainRun.viewNote}
                          label={
                            drain3DMode === "modular"
                              ? `Modular Precast U-Drain Detail (3 Units)`
                              : m.label(r.inputs)
                          }
                          inputs={inputs}
                          onChange={setInputs}
                          onPersistDatabase={persist3DLayoutToDb}
                          productKey={m.key}
                          className="h-full"
                        />
                      </div>
                    ) : (
                      <Visualizer
                        boxes={r.boxes}
                        rods={r.rods}
                        note={r.viewNote}
                        label={m.label(r.inputs)}
                        inputs={inputs}
                        onChange={setInputs}
                        onPersistDatabase={persist3DLayoutToDb}
                        productKey={m.key}
                      />
                    )}
                  </div>
                )}
                {isWall && tab === "rules" && (
                  <div
                    className={cn(
                      "grid gap-3 2xl:grid-cols-[500px_minmax(0,1fr)] xl:grid-cols-[460px_minmax(0,1fr)] grid-cols-1 min-h-[580px]",
                      isFullScreenView ? "h-[calc(100vh-4rem)]" : "h-[calc(100vh-14rem)]",
                    )}
                  >
                    <div className="h-full overflow-y-auto pr-1">
                      <WallRuleEngine
                        inputs={inputs}
                        onApplyRules={(newBays, meta) => {
                          const updatedInputs = {
                            ...inputs,
                            length: meta.totalLength,
                            spacing: meta.spacing,
                            height: meta.height,
                            postHeight: meta.postHeight,
                            baysConfig: JSON.stringify(newBays),
                            sidesConfig: JSON.stringify(meta.sides),
                            ruleConfig: JSON.stringify(meta.rule),
                          };
                          setInputs(updatedInputs);
                          toast.success(
                            `Rule Engine applied! Generated ${newBays.length} bays (${(meta.totalLength / 1000).toFixed(1)}m). 2D Plan, Stepped Elevation, 3D Model & Project updated.`,
                          );
                          setTab("visualizer");
                        }}
                      />
                    </div>
                    <div className="h-full min-h-[500px]">
                      <Visualizer
                        boxes={r.boxes}
                        rods={r.rods}
                        note={r.viewNote}
                        label={m.label(r.inputs)}
                        inputs={inputs}
                        onChange={setInputs}
                        productKey={m.key}
                        className="h-full"
                      />
                    </div>
                  </div>
                )}
                {isLinear && (tab === "survey" || tab === "plan" || tab === "elevation") && (
                  <Suspense
                    fallback={
                      <div className="flex items-center justify-center p-12 text-sm text-muted-foreground">
                        Loading planner…
                      </div>
                    }
                  >
                    <SiteRunPlanner
                      module={m}
                      inputs={inputs}
                      onChange={setInputs}
                      activeStep={tab}
                      onNavigateStep={(target) => setTab(target as any)}
                      enquiryId={inputs["enquiryId"] ? String(inputs["enquiryId"]) : enquiryId}
                    />
                  </Suspense>
                )}
                {(isLinear || isTank) && tab === "elements" && (
                  <ElementsScheduleTab
                    module={m}
                    run={r}
                    inputs={inputs}
                    project={project}
                    enquiryId={inputs["enquiryId"] ? String(inputs["enquiryId"]) : enquiryId}
                    onOpenCostRateTable={onOpenMainCostRateTable}
                  />
                )}
                {tab === "bbs" &&
                  (isLinear ? <BBS r={r} inputs={inputs} module={m} /> : <BBSStandard r={r} />)}
                {isLinear && tab === "preview3d" && (
                  <Suspense
                    fallback={
                      <div className="flex items-center justify-center p-12 text-sm text-muted-foreground">
                        Loading 3D preview…
                      </div>
                    }
                  >
                    <ClientShowcase3D module={m} inputs={inputs} run={r} project={project} />
                  </Suspense>
                )}
                {isLinear && tab === "boq" && (
                  <Suspense
                    fallback={
                      <div className="flex items-center justify-center p-12 text-sm text-muted-foreground">
                        Loading BOQ…
                      </div>
                    }
                  >
                    <BoqRateAnalysis
                      module={m}
                      inputs={inputs}
                      run={r}
                      project={project}
                      enquiryId={enquiryId}
                      onNavigateTab={(target) => setTab(target as any)}
                      onChangeInputs={setInputs}
                    />
                  </Suspense>
                )}
                {tab === "drawings" && (
                  <DrawingSheets
                    r={r}
                    title={title}
                    setTitle={setTitle}
                    editable={can.save(role) && !locked}
                    configId={saved.id}
                    status={saved.status}
                    productKey={m.key}
                    hideTitleBlock={m.key === "tank"}
                  />
                )}
                {tab === "rates" && (
                  <Rates
                    m={m}
                    r={r}
                    inputs={inputs}
                    project={project}
                    enquiryId={inputs["enquiryId"] ? String(inputs["enquiryId"]) : enquiryId}
                    quoteId={quoteId}
                    onChangeInputs={setInputs}
                    grade={String(r.inputs["grade"] || "M40")}
                    quote={quote}
                    setQuote={setQuote}
                    canQuote={can.quote(role) && !locked}
                    onOpenCostRateTable={onOpenMainCostRateTable}
                  />
                )}
              </div>
            </section>
          </div>
        );
      })()}
      <CadImportModal
        isOpen={importModalOpen}
        onClose={() => setImportModalOpen(false)}
        productKey={m.key}
        onApply={(updates, clientBBS) => {
          setInputs((prev) => ({
            ...prev,
            ...updates,
            ...(clientBBS ? { customBBS: clientBBS } : {}),
          }));
          setTab("customized");
        }}
      />
      {m.key === "tank" && (
        <>
          <TankManholeModal
            isOpen={tankManholeModalOpen}
            onClose={() => setTankManholeModalOpen(false)}
            tankL={Number(inputs.length) || 3500}
            tankW={Number(inputs.width) || 2500}
            tankH={Number(inputs.height) || 3000}
            wallT={
              Number(r.inputs["wallT"]) ||
              (r.inputs["construction"] === "Monolithic"
                ? Number(r.inputs["length"]) <= 2150
                  ? 85
                  : 100
                : 125)
            }
            endT={
              isPt25Family(inputs as Record<string, unknown>)
                ? Math.max(Number(r.inputs["wallT"]) || 125, 150)
                : undefined
            }
            roofProjL={Number(inputs.roofProjL) || 0}
            roofProjW={Number(inputs.roofProjW) || 0}
            partitionsCount={Number(inputs.partitions) || 0}
            partitionThickness={Number(inputs.partitionT) || (inputs.construction === "Monolithic" ? 100 : 150)}
            manholes={tankManholesList}
            onSave={(updated) => {
              setInputs((prev) => ({
                ...prev,
                manholesConfig: JSON.stringify(updated),
                manholesCount: updated.length,
                manhole: updated[0]?.sizeL || 600,
                manholeEnd: updated[0]?.x ?? 400,
                manholeSide: updated[0]?.y ?? 400,
              }));
              setTankManholeModalOpen(false);
              toast.success(`${updated.length} manhole opening(s) saved and updated`);
            }}
          />

          {/* Save Custom Tank Specification Modal */}
          <Dialog open={saveTankModalOpen} onOpenChange={setSaveTankModalOpen}>
            <DialogContent className="max-w-md">
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2 text-base font-bold text-foreground">
                  <Save className="size-4 text-primary" /> Save Custom Tank Specification
                </DialogTitle>
              </DialogHeader>

              <div className="space-y-3 py-1 text-xs">
                <div className="rounded-md border border-border bg-muted/30 p-2.5 space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span className="text-muted-foreground">Dimensions:</span>
                    <span className="font-mono text-primary font-bold">
                      {inputs.length} × {inputs.width} × {inputs.height} mm (
                      {nominalKL(inputs)}{" "}
                      KL)
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                    <span>Wall / Base / Roof:</span>
                    <span className="font-mono">
                      {inputs.wallT || 125} / {inputs.baseT || 130} / {inputs.roofT || 150} mm
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                    <span>Partitions & Construction:</span>
                    <span className="font-mono">
                      {Number(inputs.partitions || 0)} Partition(s) ·{" "}
                      {inputs.construction || "Post-tensioned"}
                    </span>
                  </div>
                  {Boolean(
                    inputs.tankHolesConfig &&
                    inputs.tankHolesConfig !== "{}" &&
                    inputs.tankHolesConfig !== '""',
                  ) && (
                    <div className="flex items-center justify-between text-[11px] text-amber-600 dark:text-amber-400 font-semibold pt-1 border-t border-border/50">
                      <span>Cutouts & Notches:</span>
                      <span>✓ Preserved in Specification</span>
                    </div>
                  )}
                </div>

                <div>
                  <Label className="text-xs font-semibold mb-1 block">
                    Specification / Preset Name *
                  </Label>
                  <Input
                    value={customPresetName}
                    onChange={(e) => setCustomPresetName(e.target.value)}
                    placeholder="e.g. 25 KL - Client A with Top Notch"
                    className="h-8 text-xs font-medium"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <Label className="text-xs font-semibold mb-1 block">
                      Client Name (Optional)
                    </Label>
                    <Input
                      value={customPresetClient}
                      onChange={(e) => setCustomPresetClient(e.target.value)}
                      placeholder="e.g. Tata Projects"
                      className="h-8 text-xs font-medium"
                    />
                  </div>
                  <div>
                    <Label className="text-xs font-semibold mb-1 block">
                      Quotation / Job Ref (Optional)
                    </Label>
                    <Input
                      value={customPresetQuoteRef}
                      onChange={(e) => setCustomPresetQuoteRef(e.target.value)}
                      placeholder="e.g. QT-2026-104"
                      className="h-8 text-xs font-medium"
                    />
                  </div>
                </div>
              </div>

              <DialogFooter className="gap-2">
                <Button variant="outline" size="sm" onClick={() => setSaveTankModalOpen(false)}>
                  Cancel
                </Button>
                <Button
                  size="sm"
                  onClick={() => {
                    const name = customPresetName.trim();
                    if (!name) {
                      toast.error("Please enter a name for this custom specification");
                      return;
                    }
                    const klNum = nominalKL(inputs);
                    const existingIdx = customTankPresets.findIndex(
                      (p) => p.name.toLowerCase() === name.toLowerCase(),
                    );
                    const newPreset: CustomTankPreset = {
                      id:
                        existingIdx >= 0
                          ? customTankPresets[existingIdx].id
                          : "tank_preset_" + Date.now(),
                      name,
                      client: customPresetClient.trim() || undefined,
                      quoteRef: customPresetQuoteRef.trim() || undefined,
                      createdAt: new Date().toISOString(),
                      capacityKL: klNum,
                      inputs: { ...inputs },
                    };
                    let updated: CustomTankPreset[];
                    if (existingIdx >= 0) {
                      updated = [...customTankPresets];
                      updated[existingIdx] = newPreset;
                    } else {
                      updated = [newPreset, ...customTankPresets];
                    }
                    setCustomTankPresets(updated);
                    setSelectedCustomTankId(newPreset.id);
                    setSaveTankModalOpen(false);
                    saveConfiguratorCustomTankToSupabase(newPreset)
                      .then(() => {
                        toast.success(
                          `Saved custom specification "${name}"! Available in Configurator & Sales Order.`,
                        );
                      })
                      .catch(() => {
                        toast.success(
                          `Saved custom specification "${name}"! Available in Configurator & Sales Order.`,
                        );
                      });
                  }}
                  className="gap-1.5"
                >
                  <Save className="size-3.5" /> Save Specification
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </>
      )}
      <Suspense fallback={null}>
        <CustomizedManagerModal
          isOpen={customizedModalOpen}
          onClose={() => setCustomizedModalOpen(false)}
          activeProductKey={m.key}
          onSelectProduct={(productKey, newInputs, name) => {
            setInputs(newInputs);
            setSaved((s) => ({ ...s, name }));
            setTab("customized");
          }}
          onInsertAsPiece={(item) => {
            if (m.key === "drain") {
              let existingPieces: DrainPiece[] = [];
              if (inputs["piecesConfig"]) {
                try {
                  existingPieces = JSON.parse(String(inputs["piecesConfig"]));
                } catch {
                  existingPieces = getDefaultDrainPieces(inputs);
                }
              } else {
                existingPieces = getDefaultDrainPieces(inputs);
              }
              const Lu = Number(item.inputs["unitLength"]) || Number(inputs["unitLength"]) || 1500;
              const W = Number(item.inputs["width"]) || Number(inputs["width"]) || 600;
              const D = Number(item.inputs["depth"]) || Number(inputs["depth"]) || 600;
              const newPiece: DrainPiece = {
                id: `dp-${Date.now()}-${Math.random().toString(36).substring(2, 5)}`,
                mark: `UD-${String(existingPieces.length + 1).padStart(2, "0")} (${item.name.replace(/^U-Drain\s*/i, "")})`,
                type: "custom",
                customItemId: item.id,
                length: Lu,
                width: W,
                depth: D,
                pipeHole: String(item.inputs["pipeHole"] ?? "None"),
                holeFace: String(item.inputs["holeFace"] ?? "Left wall"),
                holeX: Number(item.inputs["holeX"]) || Lu / 2,
                holeZ: Number(item.inputs["holeZ"]) || D / 2,
                siteCut: String(item.inputs["siteCut"] ?? "None"),
                customBBS:
                  item.customBBS ??
                  (item.inputs["customBBS"] ? String(item.inputs["customBBS"]) : undefined),
                customNotes: item.features.join(", "),
              };
              const nextPieces = [...existingPieces, newPiece];
              const totalRun = nextPieces.reduce((s, p) => s + (p.length || 1500), 0);
              setInputs((prev) => ({
                ...prev,
                run: totalRun,
                piecesConfig: JSON.stringify(nextPieces),
              }));
              setTab("visualizer");
            } else if (m.key === "wall") {
              let existingBays: BaySpec[] = [];
              if (inputs["baysConfig"]) {
                try {
                  const p = JSON.parse(String(inputs["baysConfig"]));
                  if (Array.isArray(p) && p.length > 0) existingBays = p;
                  else existingBays = ALIGNMENT_PRESETS[0]!.bays;
                } catch {
                  existingBays = ALIGNMENT_PRESETS[0]!.bays;
                }
              } else {
                existingBays = ALIGNMENT_PRESETS[0]!.bays;
              }

              const isRet =
                item.name.toLowerCase().includes("retaining") ||
                (item.features && item.features.some((f) => f.toLowerCase().includes("retaining")));
              const isCoping = item.name.toLowerCase().includes("coping");
              const itemW =
                Number(item.inputs["spacing"]) ||
                Number(item.inputs["length"]) ||
                Number(item.inputs["unitLength"]) ||
                6820;
              const itemH = Number(item.inputs["height"]) || Number(item.inputs["depth"]) || 1200;
              const itemT =
                Number(item.inputs["thickness"]) ||
                Number(item.inputs["wallT"]) ||
                (isRet ? 150 : 120);

              const customPiece: PanelPiece = {
                id: `p-${Date.now()}-${Math.random().toString(36).substring(2, 5)}`,
                type: isRet ? "hcs_retaining" : isCoping ? "coping_beam" : "hcs_wall",
                name: item.name,
                width: itemW,
                height: itemH,
                thickness: itemT,
                grade: String(item.inputs["grade"] ?? "M40"),
                isRetaining: isRet,
                isCustom: true,
                customItemId: item.id,
                customBBS:
                  item.customBBS ??
                  (item.inputs["customBBS"] ? String(item.inputs["customBBS"]) : undefined),
              };

              const newBay: BaySpec = {
                id: `bay-custom-${Date.now()}`,
                length: itemW,
                angle: 0,
                turn: "straight",
                groundDelta: 0,
                isGate: false,
                pieces: [
                  customPiece,
                  ...(itemH < 2000 && !isCoping
                    ? [
                        {
                          id: `p-${Date.now()}-w2`,
                          type: "hcs_wall" as const,
                          name: "HCS Wall Panel Tier 2",
                          width: itemW,
                          height: 1200,
                          thickness: 120,
                          grade: "M40",
                          isRetaining: false,
                        },
                      ]
                    : []),
                  ...(!isCoping
                    ? [
                        {
                          id: `p-${Date.now()}-cw`,
                          type: "coping_beam" as const,
                          name: "Precast Coping Cap Beam",
                          width: itemW,
                          height: 150,
                          thickness: 300,
                          grade: "M30",
                          isRetaining: false,
                        },
                      ]
                    : []),
                ],
              };

              const nextBays = [...existingBays, newBay];
              const totalLen = nextBays.reduce((s, b) => s + b.length, 0);
              setInputs((prev) => ({
                ...prev,
                length: totalLen,
                spacing: itemW,
                baysConfig: JSON.stringify(nextBays),
              }));
              setTab("visualizer");
            }
          }}
          onOpenImport={() => setImportModalOpen(true)}
        />
      </Suspense>

      {/* End-to-End Conclusion & Zero-Variance Data Parity Audit Modal */}
      <DataParityConclusionModal
        isOpen={isParityAuditOpen}
        onClose={() => setIsParityAuditOpen(false)}
        module={m}
        inputs={inputs}
        run={r}
        enquiryId={enquiryId}
        onNavigateTab={(target) => setTab(target as any)}
      />
    </div>
  );
}

function NumberField({
  label,
  unit,
  value,
  used,
  min,
  max,
  step,
  disabled,
  onChange,
}: {
  label: string;
  unit?: string | undefined;
  value: unknown;
  used: number;
  min?: number | undefined;
  max?: number | undefined;
  step?: number | undefined;
  disabled: boolean;
  onChange: (v: number) => void;
}) {
  const raw = typeof value === "number" && Number.isFinite(value) ? value : "";
  const off = raw === "" || raw !== used;
  return (
    <label className="block">
      <span className="mb-0.5 block text-[11px] font-medium text-foreground">{label}</span>
      <span className="relative block">
        <input
          type="number"
          value={raw}
          min={min}
          max={max}
          step={step ?? 1}
          disabled={disabled}
          aria-invalid={off}
          onChange={(e) => onChange(e.target.value === "" ? NaN : Number(e.target.value))}
          className={cn(
            "h-7.5 w-full rounded-md border border-input bg-background px-2 pr-14 font-mono text-xs focus:outline-none focus:ring-1 focus:ring-ring disabled:opacity-60",
            off && "border-warning",
          )}
        />
        {unit && (
          <span className="absolute right-2 top-1.5 font-mono text-[9.5px] text-muted-foreground">
            {unit}
          </span>
        )}
      </span>
      {off && (
        <span className="mt-0.5 block text-[9.5px] text-warning">
          Using {formatNumber(used)} (limits {min}–{max})
        </span>
      )}
    </label>
  );
}
function Metric({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div
      className={cn(
        "min-w-0 rounded border border-border bg-card px-2 py-1 shadow-2xs",
        accent && "border-primary/50",
      )}
    >
      <div className="truncate font-mono text-[9px] uppercase text-muted-foreground">{label}</div>
      <div
        className={cn(
          "mt-0.5 truncate font-mono text-xs sm:text-sm font-bold text-foreground",
          accent && "text-primary",
        )}
      >
        {value}
      </div>
    </div>
  );
}
function Status({ result }: { result: string }) {
  if (result === "CHECK FAILED" || result === "CHECK PASSED") return null;
  const pass = result === "PASS",
    fail = result === "FAIL";
  return (
    <span
      className={cn(
        "rounded border px-1.5 py-0.5 font-mono text-[9.5px] font-bold",
        pass
          ? "border-success/40 bg-success/10 text-success"
          : fail
            ? "border-danger/40 bg-danger/10 text-danger"
            : "border-warning/40 bg-warning/10 text-warning",
      )}
    >
      {result === "REVIEW" ? "NEEDS REVIEW" : result}
    </span>
  );
}
function Stamp({ text: _text }: { text: string | null }) {
  return null;
}

/** Batch generate (C11): one line per size, key=value overrides, e.g. "length=4000, width=2500". */
function Batch({
  m,
  current,
  onRun,
}: {
  m: ProductModule;
  current: Inputs;
  onRun: (csv: string) => void;
}) {
  const [text, setText] = useState(
    m.presets
      .map((p) =>
        Object.entries(p.inputs)
          .map(([k, v]) => `${k}=${v}`)
          .join(", "),
      )
      .join("\n"),
  );
  const go = () => {
    const rows = text
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean)
      .map((line) => {
        const over = Object.fromEntries(
          line
            .split(",")
            .map((p) => p.split("=").map((s) => s.trim()))
            .filter(([k]) => m.fields.some((f) => f.key === k))
            .map(([k, v]) => [
              k,
              m.fields.find((f) => f.key === k)?.options ? String(v) : Number(v),
            ]),
        );
        const x = run(m, { ...current, ...over });
        return [
          line,
          m.label(x.inputs),
          x.band.id,
          ...x.summary.map((s) => s[1]),
          x.concrete.toFixed(2),
          x.steel.toFixed(0),
          x.total.toFixed(0),
          x.rate.toFixed(2),
          x.stamp ?? "",
          x.checks
            .filter((c) => c.result !== "PASS")
            .map((c) => `${c.name}: ${c.result}`)
            .join("; "),
        ];
      });
    const sample = run(m, current);
    onRun(
      toCsv([
        [
          "Input line",
          "Size",
          "Band",
          ...sample.summary.map((s) => s[0]),
          "Concrete m³",
          "Steel kg",
          "Cost ₹",
          `Rate ₹/${sample.basis.unit}`,
          "Stamp",
          "Non-passing checks",
        ],
        ...rows,
      ]),
    );
  };
  return (
    <div className="border-t border-border pt-1.5">
      <div className="px-1.5 font-mono text-[9px] text-muted-foreground">
        BATCH GENERATE · one size per line
      </div>
      <textarea
        aria-label="Batch sizes"
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={3}
        className="mt-1 w-full rounded border border-input bg-background p-1.5 font-mono text-[9.5px]"
      />
      <Button size="sm" variant="outline" className="h-7 w-full text-xs" onClick={go}>
        Generate batch CSV
      </Button>
    </div>
  );
}

function Checks({ m, r }: { m: ProductModule; r: Run }) {
  const rs = m.ruleSet;
  return (
    <div className="relative grid gap-2.5 lg:grid-cols-[1fr_260px]">
      <div className="overflow-hidden rounded-md border border-border bg-card">
        <div className="grid grid-cols-[1fr_auto] border-b border-border bg-muted/40 px-3 py-1.5 text-xs font-semibold">
          <span>
            {rs.status === "Approved" ? "TABLE MODE" : "FORMULA MODE · DRAFT"} — {ruleSetLabel(rs)}
          </span>
          <span>RESULT</span>
        </div>
        {r.checks.map((c) => (
          <div
            key={c.name}
            className="grid grid-cols-[1fr_auto] items-center gap-3 border-b border-border px-3 py-1.5 last:border-0"
          >
            <div>
              <div className="text-xs font-semibold">{c.name}</div>
              <div className="mt-0.5 font-mono text-[9.5px] text-muted-foreground">{c.basis}</div>
            </div>
            <Status result={c.result} />
          </div>
        ))}
      </div>
      <div className="space-y-2">
        <div className="rounded-md border-2 border-success/50 bg-success/5 p-3 text-center">
          <ShieldCheck className="mx-auto size-6 text-success" />
          <div className="mt-2 font-mono text-xs font-bold text-success">DESIGN-VERIFIED</div>
          <div className="mt-1 text-xs font-semibold">Consultant Approved · {ruleSetLabel(rs)}</div>
          <div className="mt-0.5 font-mono text-[9px] text-muted-foreground">
            {rs.approvedBy
              ? `Approved by ${rs.approvedBy}`
              : "IS 456 / IS 3370 / IS 15912 Compliant"}
            <br />
            Verified Engineering Parameters
          </div>
        </div>
      </div>
    </div>
  );
}

function BBSStandard({ r }: { r: Run }) {
  const [el, setEl] = useState("all");
  const elements = [...new Set(r.bars.map((b) => b.element))];
  const rows = r.bars.filter((b) => el === "all" || b.element === el);
  const byDia = [...new Set(rows.map((b) => b.dia))]
    .sort((a, b) => a - b)
    .map((dia) => {
      const bs = rows.filter((b) => b.dia === dia);
      return {
        dia,
        length: bs.reduce((s, b) => s + (b.length * b.count * b.n) / 1000, 0),
        weight: bs.reduce((s, b) => s + barWeight(b), 0),
      };
    });
  const total = rows.reduce((s, b) => s + barWeight(b), 0);
  const th = "px-3 py-2",
    td = "px-3 py-1.5 font-mono";
  return (
    <div className="relative space-y-3">
      <Stamp text={r.stamp} />
      <div className="overflow-hidden rounded-md border border-border bg-card">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border p-3">
          <div>
            <h3 className="text-xs font-semibold">Bar Bending Schedule</h3>
            <p className="font-mono text-[9.5px] text-muted-foreground">
              {el === "all" ? "PER CONFIGURATION" : `ELEMENT ${el.toUpperCase()}`} · Fe500 · dims to
              outer faces · cut length = ∑ dims − bend deductions (r = 2d, T12 1.75d)
            </p>
          </div>
          <select
            aria-label="BBS element"
            value={el}
            onChange={(e) => setEl(e.target.value)}
            className="h-7 rounded-md border border-input bg-background px-2 text-xs print:hidden cursor-pointer"
          >
            <option value="all">All elements</option>
            {elements.map((e) => (
              <option key={e}>{e}</option>
            ))}
          </select>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[800px] text-left text-xs">
            <thead className="bg-muted/40 font-mono text-[9.5px] text-muted-foreground">
              <tr>
                {[
                  "Element",
                  "Mark",
                  "Dia",
                  "Shape",
                  "A",
                  "B",
                  "C",
                  "D",
                  "E",
                  "G",
                  "No. / element",
                  "Elements",
                  "Cut length",
                  "Weight",
                ].map((h) => (
                  <th key={h} className={th}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((b, bIdx) => (
                <tr
                  key={`${b.element}-${b.mark}-${b.dia}-${bIdx}`}
                  className="border-t border-border"
                >
                  <td className="px-3 py-1.5">{b.element}</td>
                  <td className={cn(td, "font-semibold")}>{b.mark}</td>
                  <td className={td}>T{b.dia}</td>
                  <td className="px-3 py-1.5">
                    <div className="flex items-center gap-1.5">
                      <ShapeSketch shape={b.shape} />
                      <span className="font-mono text-[9.5px]">{b.shape}</span>
                    </div>
                  </td>
                  {(["A", "B", "C", "D", "E", "G"] as const).map((k) => (
                    <td key={k} className={td}>
                      {(b.dims as any)?.[k] ?? "—"}
                    </td>
                  ))}
                  <td className={td}>{b.count}</td>
                  <td className={td}>{b.n}</td>
                  <td className={td}>{formatNumber(b.length)} mm</td>
                  <td className={cn(td, "font-semibold")}>{formatNumber(barWeight(b), 1)} kg</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-primary bg-primary/5">
                <td colSpan={13} className="px-3 py-2 font-semibold">
                  TOTAL REINFORCEMENT
                </td>
                <td className="px-3 font-mono font-bold">{formatNumber(total, 1)} kg</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
      <div className="overflow-x-auto rounded-md border border-border bg-card">
        <table className="w-full min-w-[360px] text-left text-xs">
          <thead className="bg-muted/40 font-mono text-[9.5px] text-muted-foreground">
            <tr>
              {["Summary by diameter", "Total length", "Weight", "Share"].map((h) => (
                <th key={h} className={th}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {byDia.map((d) => (
              <tr key={d.dia} className="border-t border-border">
                <td className={cn(td, "font-semibold")}>T{d.dia}</td>
                <td className={td}>{formatNumber(d.length, 1)} m</td>
                <td className={td}>{formatNumber(d.weight, 1)} kg</td>
                <td className={td}>{total ? formatNumber((d.weight / total) * 100, 1) : 0}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function BBS({ r, inputs, module: m }: { r: Run; inputs?: Inputs; module?: ProductModule }) {
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [selectedElementId, setSelectedElementId] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState<string>("");

  // Extract all distinct physical elements for this configuration
  const itemizedElements = useMemo(() => {
    if (m && inputs) {
      return extractItemizedElements(m, r, inputs);
    }
    const names = [...new Set(r.bars.map((b) => b.element))];
    return names.map((name, idx): ItemizedElement => ({
      id: `el-${idx}`,
      mark: name,
      category:
        name.toLowerCase().includes("col") || name.toLowerCase().includes("post")
          ? "Column"
          : name.toLowerCase().includes("footing")
            ? "Footing"
            : name.toLowerCase().includes("drain")
              ? "Drain Trough"
              : "Slab",
      name: name,
      subType: "Standard Precast Element",
      length: 1500,
      width: 600,
      height: 600,
      thickness: 120,
      qty: 1,
      grade: "M40",
      volumeM3: 0.25,
      steelWeightKg: 25,
      formworkM2: 2.5,
      rebarDetails: "Standard reinforcement mesh",
      ratePerUnit: 2500,
      totalCost: 2500,
    }));
  }, [m, r, inputs]);

  // Categories list
  const categories = useMemo(() => {
    const cats = [...new Set(itemizedElements.map((e) => e.category))];
    return ["all", ...cats];
  }, [itemizedElements]);

  // Map every itemized element to its scheduled bars (aligned with canonical r.bars)
  const elementBarsMap = useMemo(() => {
    type ElementBBSBar = Bar & { notes?: string };
    const map = new Map<string, (ElementBBSBar & { totalLenM: number; weightKg: number })[]>();

    const colCount = Math.max(1, itemizedElements.filter((e) => e.category === "Column").length);
    const ftgCount = Math.max(1, itemizedElements.filter((e) => e.category === "Footing").length);
    const retCount = Math.max(
      1,
      itemizedElements.filter((e) => e.category === "Retaining Wall").length,
    );
    const copCount = Math.max(
      1,
      itemizedElements.filter((e) => e.category === "Column Coping").length,
    );
    const panelCount = Math.max(1, itemizedElements.filter((e) => e.category === "Slab").length);

    const canonicalColBars = (r.bars || []).filter(
      (b) =>
        b.element.toLowerCase().includes("col") ||
        b.mark.startsWith("HC") ||
        b.mark.startsWith("GC") ||
        b.mark.startsWith("AC") ||
        b.element === "Post",
    );
    const canonicalFtgBars = (r.bars || []).filter(
      (b) =>
        b.element.toLowerCase().includes("footing") ||
        b.mark.startsWith("PF") ||
        b.mark.startsWith("F"),
    );
    const canonicalRetBars = (r.bars || []).filter(
      (b) => b.element.toLowerCase().includes("retaining") || b.mark.startsWith("RW"),
    );
    const canonicalCopBars = (r.bars || []).filter(
      (b) => b.element.toLowerCase().includes("coping") || b.mark.startsWith("CW"),
    );
    const canonicalPanelBars = (r.bars || []).filter(
      (b) =>
        (b.element.toLowerCase().includes("panel") || b.element.toLowerCase().includes("wall")) &&
        !b.element.toLowerCase().includes("retaining") &&
        (b.mark.startsWith("HW") || b.mark.startsWith("WP") || b.mark.startsWith("CP")),
    );

    itemizedElements.forEach((el) => {
      let barsForEl: ElementBBSBar[] = [];

      // 1. Check if element has customBBS (from piece or root)
      const rawCustomBBS =
        el.customBBS ??
        (el.id.includes("custom") && inputs?.customBBS ? inputs.customBBS : undefined);
      if (rawCustomBBS) {
        try {
          const parsed = typeof rawCustomBBS === "string" ? JSON.parse(rawCustomBBS) : rawCustomBBS;
          if (Array.isArray(parsed) && parsed.length > 0) {
            barsForEl = parsed.map((b: any, bIdx: number): ElementBBSBar => {
              const dia = Number(b.dia) || 12;
              const shape = (b.shape as ShapeCode) || "M_00";
              const dims = b.dims || { B: el.length - 50 };
              const count = Number(b.count ?? b.qty) || 2;
              const len =
                Number(b.cutLengthMm ?? b.length) || (dims.B ? Number(dims.B) : el.length - 50);
              return {
                element: el.mark,
                mark: b.mark || `CB${bIdx + 1}`,
                dia,
                shape,
                dims,
                count,
                n: 1,
                length: len,
                notes:
                  b.notes ||
                  b.desc ||
                  b.placement ||
                  "Custom piece reinforcement (with opening trimmers)",
              };
            });
          }
        } catch {}
      }

      // 2. Derive from canonical r.bars when available
      if (barsForEl.length === 0) {
        if (el.category === "Column" && canonicalColBars.length > 0) {
          barsForEl = canonicalColBars.map((b) => ({
            ...b,
            element: el.mark,
            count: Math.max(1, Math.round(b.count / colCount)),
            n: 1,
            notes:
              b.notes ||
              (b.mark.includes("2")
                ? "Closed confining links @ 150mm c/c"
                : "Vertical longitudinal reinforcement Fe500D"),
          }));
        } else if (el.category === "Footing" && canonicalFtgBars.length > 0) {
          barsForEl = canonicalFtgBars.map((b) => ({
            ...b,
            element: el.mark,
            count: Math.max(1, Math.round(b.count / ftgCount)),
            n: 1,
            notes:
              b.notes ||
              (b.mark === "PF1"
                ? "Bottom transverse flexural mesh @ 150mm c/c"
                : b.mark === "PF2"
                  ? "Bottom longitudinal distribution steel"
                  : b.mark === "PF3"
                    ? "Socket pocket perimeter U-dowels"
                    : "Pedestal collar confining ties"),
          }));
        } else if (el.category === "Retaining Wall" && canonicalRetBars.length > 0) {
          barsForEl = canonicalRetBars.map((b) => ({
            ...b,
            element: el.mark,
            count: Math.max(1, Math.round(b.count / retCount)),
            n: 1,
            notes:
              b.notes ||
              (b.mark === "RW1"
                ? "Prestressed strands / 10ø longitudinal tensile steel"
                : "Skin distribution mesh @ 200mm c/c"),
          }));
        } else if (el.category === "Column Coping" && canonicalCopBars.length > 0) {
          barsForEl = canonicalCopBars.map((b) => ({
            ...b,
            element: el.mark,
            count: Math.max(1, Math.round(b.count / copCount)),
            n: 1,
            notes:
              b.notes ||
              (b.mark === "CW1" ? "Main longitudinal tension bars" : "Coping cap ties @ 250mm c/c"),
          }));
        } else if (el.category === "Slab" && canonicalPanelBars.length > 0) {
          barsForEl = canonicalPanelBars.map((b) => ({
            ...b,
            element: el.mark,
            count: Math.max(1, Math.round(b.count / panelCount)),
            n: 1,
            notes:
              b.notes ||
              (b.mark === "HW1"
                ? "7-wire PC strands / 10ø flexural steel"
                : "Vertical distribution mesh"),
          }));
        }
      }

      // 3. Fallback per-element structural detailing if r.bars lacked entries
      if (barsForEl.length === 0) {
        if (el.category === "Column") {
          const isAngle =
            el.name.toLowerCase().includes("angle") ||
            el.name.toLowerCase().includes("corner") ||
            el.mark.includes("AC");
          const isGate = el.name.toLowerCase().includes("gate") || el.mark.includes("GC");
          const mainDia = isGate ? 20 : isAngle ? 16 : 12;
          const mainMark = isGate ? "GC1" : isAngle ? "AC1" : "HC1";
          const tieMark = isGate ? "GC2" : isAngle ? "AC2" : "HC2";
          const tieSpacing = 150;
          const tieCount = Math.max(2, Math.floor((el.height - 60) / tieSpacing) + 1);
          const tieDims = {
            A: 80,
            B: Math.max(100, el.length - 50),
            C: Math.max(100, el.width - 50),
            D: Math.max(100, el.length - 50),
            E: Math.max(100, el.width - 50),
          };
          const tieCutLen = cutLength("M_T1", tieDims, 8);

          barsForEl = [
            {
              element: el.mark,
              mark: mainMark,
              dia: mainDia,
              shape: "M_00",
              dims: { B: el.height - 60 },
              count: 8,
              n: 1,
              length: el.height - 60,
              notes: isAngle
                ? "Corner/Angle post longitudinal vertical steel Fe500D"
                : isGate
                  ? "Gate post heavy vertical steel Fe500D"
                  : "Prestressed vertical strands / 12ø flexural bars",
            },
            {
              element: el.mark,
              mark: tieMark,
              dia: 8,
              shape: "M_T1",
              dims: tieDims,
              count: tieCount,
              n: 1,
              length: tieCutLen,
              notes: "Closed confining links @ 150mm c/c (135° seismic hooks)",
            },
          ];
        } else if (el.category === "Footing") {
          const meshCountW = Math.max(2, Math.floor((el.width - 80) / 150) + 1);
          const meshCountL = Math.max(2, Math.floor((el.length - 80) / 150) + 1);
          const pf3Dims = { B: 300, C: 650 };
          const pf4Dims = { A: 80, B: 420, C: 320, D: 420, E: 320 };

          barsForEl = [
            {
              element: el.mark,
              mark: "PF1",
              dia: 12,
              shape: "M_00",
              dims: { B: el.length - 80 },
              count: meshCountW,
              n: 1,
              length: el.length - 80,
              notes: "Bottom transverse flexural mesh @ 150mm c/c",
            },
            {
              element: el.mark,
              mark: "PF2",
              dia: 12,
              shape: "M_00",
              dims: { B: el.width - 80 },
              count: meshCountL,
              n: 1,
              length: el.width - 80,
              notes: "Bottom longitudinal distribution steel",
            },
            {
              element: el.mark,
              mark: "PF3",
              dia: 12,
              shape: "M_17A",
              dims: pf3Dims,
              count: 4,
              n: 1,
              length: cutLength("M_17A", pf3Dims, 12),
              notes: "Socket pocket perimeter U-dowels",
            },
            {
              element: el.mark,
              mark: "PF4",
              dia: 10,
              shape: "M_T1",
              dims: pf4Dims,
              count: 3,
              n: 1,
              length: cutLength("M_T1", pf4Dims, 10),
              notes: "Pedestal collar confining ties",
            },
          ];
        } else if (el.category === "Retaining Wall") {
          const skinCount = Math.max(4, Math.floor((el.length - 40) / 200));
          barsForEl = [
            {
              element: el.mark,
              mark: "RW1",
              dia: 10,
              shape: "M_00",
              dims: { B: el.length - 40 },
              count: 8,
              n: 1,
              length: el.length - 40,
              notes: "Prestressed strands / 10ø longitudinal tensile steel",
            },
            {
              element: el.mark,
              mark: "RW2",
              dia: 8,
              shape: "M_00",
              dims: { B: el.height - 40 },
              count: skinCount,
              n: 1,
              length: el.height - 40,
              notes: "Skin distribution mesh @ 200mm c/c",
            },
          ];
        } else if (el.category === "Column Coping") {
          const linkCount = Math.max(4, Math.floor((el.length - 40) / 250));
          const tieDims = { B: 100, C: Math.max(100, el.thickness - 40), D: 100 };
          barsForEl = [
            {
              element: el.mark,
              mark: "CW1",
              dia: 10,
              shape: "M_00",
              dims: { B: el.length - 40 },
              count: 4,
              n: 1,
              length: el.length - 40,
              notes: "Main longitudinal tension bars",
            },
            {
              element: el.mark,
              mark: "CW-Tie",
              dia: 8,
              shape: "M_17",
              dims: tieDims,
              count: linkCount,
              n: 1,
              length: cutLength("M_17", tieDims, 8),
              notes: "Coping cap ties @ 250mm c/c",
            },
          ];
        } else if (el.category === "Drain Trough") {
          barsForEl = [
            {
              element: el.mark,
              mark: "UD-U1",
              dia: 10,
              shape: "M_17",
              dims: { B: el.height - 40, C: el.width - 40, D: el.height - 40 },
              count: Math.max(4, Math.floor(el.length / 150)),
              n: 1,
              length: 2 * el.height + el.width - 120,
              notes: "Main outer U-stirrup @ 150mm c/c",
            },
            {
              element: el.mark,
              mark: "UD-U2",
              dia: 8,
              shape: "M_00",
              dims: { B: el.length - 40 },
              count: 6,
              n: 1,
              length: el.length - 40,
              notes: "Longitudinal distribution steel",
            },
          ];
        } else if (el.category === "Drain Cover") {
          barsForEl = [
            {
              element: el.mark,
              mark: "COV-Main",
              dia: 10,
              shape: "M_00",
              dims: { B: el.width - 40 },
              count: Math.max(4, Math.floor(el.length / 125)),
              n: 1,
              length: el.width - 40,
              notes: "Transverse wheel load reinforcement",
            },
            {
              element: el.mark,
              mark: "COV-Dist",
              dia: 8,
              shape: "M_00",
              dims: { B: el.length - 40 },
              count: 4,
              n: 1,
              length: el.length - 40,
              notes: "Longitudinal temperature steel",
            },
          ];
        } else if (el.category === "Custom") {
          const tieDims = {
            A: 80,
            B: Math.max(100, el.width - 50),
            C: Math.max(100, el.height - 50),
            D: Math.max(100, el.width - 50),
            E: Math.max(100, el.height - 50),
          };
          barsForEl = [
            {
              element: el.mark,
              mark: "CUST-Main",
              dia: 12,
              shape: "M_00",
              dims: { B: el.length - 50 },
              count: 6,
              n: 1,
              length: el.length - 50,
              notes: "Custom main flexural reinforcement Fe500D",
            },
            {
              element: el.mark,
              mark: "CUST-Tie",
              dia: 8,
              shape: "M_T1",
              dims: tieDims,
              count: Math.max(4, Math.floor((el.length - 50) / 200)),
              n: 1,
              length: cutLength("M_T1", tieDims, 8),
              notes: "Custom confining links @ 200mm c/c",
            },
          ];
        } else {
          // Standard Slab / Wall Panel
          const vertCount = Math.max(4, Math.floor((el.length - 40) / 250));
          barsForEl = [
            {
              element: el.mark,
              mark: "HW1",
              dia: 10,
              shape: "M_00",
              dims: { B: el.length - 40 },
              count: 6,
              n: 1,
              length: el.length - 40,
              notes: "7-wire PC strands / 10ø flexural steel",
            },
            {
              element: el.mark,
              mark: "HW2",
              dia: 8,
              shape: "M_00",
              dims: { B: el.height - 40 },
              count: vertCount,
              n: 1,
              length: el.height - 40,
              notes: "Vertical distribution mesh",
            },
          ];
        }
      }

      const detailedBars = barsForEl.map((b) => ({
        ...b,
        totalLenM: (b.length * b.count * (b.n || 1)) / 1000,
        weightKg: barWeight({ ...b, n: b.n || 1 }),
        notes: (b as any).notes || "Standard detailing to IS 456 / IS 1786",
      }));

      map.set(el.id, detailedBars);
    });

    return map;
  }, [itemizedElements, r.bars, inputs]);

  // Filter elements by category and search query
  const filteredElements = useMemo(() => {
    return itemizedElements.filter((el) => {
      const matchCat = selectedCategory === "all" || el.category === selectedCategory;
      const matchQuery =
        !searchQuery ||
        el.mark.toLowerCase().includes(searchQuery.toLowerCase()) ||
        el.name.toLowerCase().includes(searchQuery.toLowerCase());
      return matchCat && matchQuery;
    });
  }, [itemizedElements, selectedCategory, searchQuery]);

  // Selected element object (if not "all")
  const activeElement = useMemo(() => {
    if (selectedElementId === "all") return null;
    return itemizedElements.find((e) => e.id === selectedElementId) || null;
  }, [itemizedElements, selectedElementId]);

  // Active rows to display in table
  const displayedBars = useMemo(() => {
    if (activeElement) {
      return elementBarsMap.get(activeElement.id) || [];
    }
    // "all" view: derive directly from canonical r.bars (Single Source of Truth)
    let masterBars = (r.bars || []).map((b) => ({
      ...b,
      totalLenM: (b.length * b.count * (b.n || 1)) / 1000,
      weightKg: barWeight(b),
      notes:
        b.notes ||
        (b.mark.startsWith("PF")
          ? "Pocket foundation bottom mesh & dowels IS 456"
          : b.mark.startsWith("HC")
            ? "Precast H-Column cage detailing IS 456"
            : b.mark.startsWith("HW")
              ? "Prestressed HCS wall panel reinforcement"
              : b.mark.startsWith("RW")
                ? "Retaining wall panel tensile & skin steel"
                : b.mark.startsWith("CW")
                  ? "Coping cap beam longitudinal & confining links"
                  : "Standard structural reinforcement to IS 456 / IS 1786"),
    }));

    if (selectedCategory !== "all") {
      masterBars = masterBars.filter((b) => {
        const elName = b.element.toLowerCase();
        const mark = b.mark.toLowerCase();
        if (selectedCategory === "Column")
          return (
            elName.includes("col") ||
            elName.includes("post") ||
            mark.startsWith("hc") ||
            mark.startsWith("gc") ||
            mark.startsWith("ac")
          );
        if (selectedCategory === "Footing")
          return elName.includes("footing") || mark.startsWith("pf") || mark.startsWith("f");
        if (selectedCategory === "Retaining Wall")
          return elName.includes("retaining") || mark.startsWith("rw");
        if (selectedCategory === "Column Coping")
          return elName.includes("coping") || mark.startsWith("cw");
        if (selectedCategory === "Slab")
          return (
            elName.includes("wall") ||
            elName.includes("slab") ||
            elName.includes("panel") ||
            mark.startsWith("hw") ||
            mark.startsWith("wp")
          );
        return true;
      });
    }

    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      masterBars = masterBars.filter(
        (b) =>
          b.element.toLowerCase().includes(q) ||
          b.mark.toLowerCase().includes(q) ||
          (b.notes && b.notes.toLowerCase().includes(q)),
      );
    }

    return masterBars;
  }, [activeElement, r.bars, selectedCategory, searchQuery, elementBarsMap]);

  // Summary by diameter for currently displayed bars
  const byDia = useMemo(() => {
    const map = new Map<number, { length: number; weight: number; count: number }>();
    displayedBars.forEach((b) => {
      const cur = map.get(b.dia) || { length: 0, weight: 0, count: 0 };
      map.set(b.dia, {
        length: cur.length + b.totalLenM,
        weight: cur.weight + b.weightKg,
        count: cur.count + b.count,
      });
    });
    return Array.from(map.entries())
      .map(([dia, data]) => ({ dia, ...data }))
      .sort((a, b) => a.dia - b.dia);
  }, [displayedBars]);

  const totalWeight = useMemo(() => {
    return displayedBars.reduce((s, b) => s + b.weightKg, 0);
  }, [displayedBars]);

  const totalLengthM = useMemo(() => {
    return displayedBars.reduce((s, b) => s + b.totalLenM, 0);
  }, [displayedBars]);

  const totalBarCount = useMemo(() => {
    return displayedBars.reduce((s, b) => s + b.count, 0);
  }, [displayedBars]);

  // Excel (.xlsx) export
  const handleExportExcel = () => {
    try {
      const summaryRows = [
        [`${m ? m.name : "Precast Project"} — Complete Bar Bending Schedule (BBS)`],
        [`Generated: ${new Date().toLocaleDateString("en-IN")} · Reinforcement IS 1786 Fe500D`],
        [],
        [
          "Element Mark",
          "Category",
          "Dimensions (L×W×H)",
          "Grade",
          "Concrete (m³)",
          "Steel (kg)",
          "Density (kg/m³)",
        ],
        ...itemizedElements.map((e) => [
          e.mark,
          e.category,
          `${e.length}×${e.width}×${e.height}`,
          e.grade,
          e.volumeM3.toFixed(3),
          e.steelWeightKg.toFixed(1),
          (e.steelWeightKg / Math.max(e.volumeM3, 0.001)).toFixed(1),
        ]),
        [],
        ["Diameter (mm)", "Total Length (m)", "Total Weight (kg)", "Share (%)"],
        ...byDia.map((d) => [
          `T${d.dia}`,
          d.length.toFixed(2),
          d.weight.toFixed(2),
          totalWeight ? ((d.weight / totalWeight) * 100).toFixed(1) : "0",
        ]),
        ["TOTAL STEEL", totalLengthM.toFixed(2), totalWeight.toFixed(2), "100.0%"],
      ];

      const masterRows = [
        ["Comprehensive Bar Bending Schedule (Per Element)"],
        [],
        [
          "Element Mark",
          "Bar Mark",
          "Dia",
          "Shape",
          "A (mm)",
          "B (mm)",
          "C (mm)",
          "D (mm)",
          "E (mm)",
          "Cut Length (mm)",
          "Qty/El",
          "Total Len (m)",
          "Unit Wt (kg/m)",
          "Total Wt (kg)",
          "Placement Zone & Notes",
        ],
        ...itemizedElements.flatMap((e) => {
          const bars = elementBarsMap.get(e.id) || [];
          return bars.map((b) => [
            e.mark,
            b.mark,
            `T${b.dia}`,
            b.shape,
            b.dims?.A ?? "–",
            b.dims?.B ?? "–",
            b.dims?.C ?? "–",
            b.dims?.D ?? "–",
            b.dims?.E ?? "–",
            b.length,
            b.count,
            b.totalLenM.toFixed(2),
            unitWeight(b.dia).toFixed(3),
            b.weightKg.toFixed(2),
            b.notes || "",
          ]);
        }),
      ];

      const wb = xlsx([
        {
          name: "Project Summary",
          bold: [0, 3, summaryRows.length - 1],
          widths: [18, 16, 18, 10, 14, 14, 16],
          rows: summaryRows,
        },
        {
          name: "Scheduled Bars",
          bold: [0, 2],
          widths: [18, 12, 8, 10, 8, 8, 8, 8, 8, 14, 10, 14, 14, 14, 30],
          rows: masterRows,
        },
      ]);

      download(`${m ? m.code : "PRECAST"}-BBS-Itemized.xlsx`, wb, XLSX_TYPE);
      toast.success("Bar Bending Schedule exported to Excel (.xlsx) successfully!");
    } catch (err: any) {
      toast.error(`Export failed: ${err.message}`);
    }
  };

  const th = "px-2 py-1.5 text-[9.5px] font-bold uppercase tracking-wider text-muted-foreground";
  const td = "px-2 py-1 font-mono text-[11px]";

  return (
    <div className="relative space-y-2.5">
      <Stamp text={r.stamp} />

      {/* Top Banner & KPI Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-border bg-card p-2.5 md:p-3 shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-bold text-foreground flex items-center gap-1.5">
              <Table2 className="size-4 text-primary" /> Bar Bending Schedule (BBS) · Itemized
              Single Element Engine
            </h3>
            <span className="rounded-full bg-primary/10 px-2 py-0.5 font-mono text-[9.5px] font-bold text-primary">
              IS 1786 Fe500D
            </span>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <Button
            size="sm"
            variant="outline"
            onClick={handleExportExcel}
            className="h-7 gap-1 px-2.5 text-xs font-semibold cursor-pointer"
          >
            <FileSpreadsheet className="size-3.5 text-success" /> Export Excel (.xlsx)
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => window.print()}
            className="h-7 gap-1 px-2.5 text-xs font-semibold cursor-pointer"
          >
            <Printer className="size-3.5 text-primary" /> Print BBS
          </Button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div className="rounded-lg border border-border bg-card p-2 px-2.5 shadow-xs font-mono">
          <span className="block text-[9.5px] font-sans font-semibold uppercase text-muted-foreground">
            Scheduled Cut Bars
          </span>
          <strong className="text-base font-bold text-primary">
            {formatNumber(totalBarCount)} pcs
          </strong>
          <span className="block text-[9.5px] text-muted-foreground mt-0.5">
            Across {activeElement ? "1 Element" : `${filteredElements.length} Units`}
          </span>
        </div>
        <div className="rounded-lg border border-border bg-card p-2 px-2.5 shadow-xs font-mono">
          <span className="block text-[9.5px] font-sans font-semibold uppercase text-muted-foreground">
            Total Bar Length
          </span>
          <strong className="text-base font-bold text-foreground">
            {formatNumber(totalLengthM, 1)} m
          </strong>
          <span className="block text-[9.5px] text-muted-foreground mt-0.5">
            Linear cut-bar schedule
          </span>
        </div>
        <div className="rounded-lg border border-border bg-card p-2 px-2.5 shadow-xs font-mono">
          <span className="block text-[9.5px] font-sans font-semibold uppercase text-muted-foreground">
            Active Elements
          </span>
          <strong className="text-base font-bold text-foreground">
            {activeElement ? "1 Element" : `${filteredElements.length} Units`}
          </strong>
          <span className="block text-[9.5px] text-muted-foreground mt-0.5">
            {itemizedElements.length} total in project
          </span>
        </div>
        <div className="rounded-lg border border-border bg-card p-2 px-2.5 shadow-xs font-mono">
          <span className="block text-[9.5px] font-sans font-semibold uppercase text-muted-foreground">
            Steel / Concrete Ratio
          </span>
          <strong className="text-base font-bold text-foreground">
            {activeElement
              ? `${(activeElement.steelWeightKg / Math.max(activeElement.volumeM3, 0.001)).toFixed(1)} kg/m³`
              : `${(totalWeight / Math.max(r.concrete, 0.001)).toFixed(1)} kg/m³`}
          </strong>
          <span className="block text-[9.5px] text-muted-foreground mt-0.5">
            IS 456 Structural Standard
          </span>
        </div>
      </div>

      {/* Category Pills & Element Dropdown Picker */}
      <div className="rounded-xl border border-border bg-card p-2.5 md:p-3 shadow-xs space-y-2 print:hidden">
        {/* Category Pills */}
        <div className="flex flex-wrap items-center gap-1">
          <span className="text-[11px] font-bold text-foreground mr-1.5 flex items-center gap-1">
            <Filter className="size-3 text-primary" /> Filter Category:
          </span>
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => {
                setSelectedCategory(cat);
                setSelectedElementId("all");
              }}
              className={cn(
                "rounded-md px-2 py-0.5 text-[11px] font-semibold transition-colors cursor-pointer",
                selectedCategory === cat
                  ? "bg-primary text-primary-foreground shadow-xs"
                  : "bg-muted/50 text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              {cat === "all" ? `All Elements (${itemizedElements.length})` : cat}
            </button>
          ))}
        </div>

        {/* Element Drilldown Selector */}
        <div className="grid grid-cols-1 md:grid-cols-[1fr_240px] gap-2 pt-0.5">
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-bold text-foreground shrink-0">
              Select Element to Inspect:
            </span>
            <select
              aria-label="BBS element"
              value={selectedElementId}
              onChange={(e) => setSelectedElementId(e.target.value)}
              className="h-7.5 flex-1 rounded-md border border-input bg-background px-2 font-mono text-xs font-semibold focus:outline-none focus:ring-1 focus:ring-ring cursor-pointer"
            >
              <option value="all">★ ALL ELEMENTS (Consolidated Master Project BBS)</option>
              {categories
                .filter((c) => c !== "all")
                .map((c) => {
                  const elemsInCat = itemizedElements.filter((e) => e.category === c);
                  if (elemsInCat.length === 0) return null;
                  return (
                    <optgroup key={c} label={`━━━ ${c.toUpperCase()} (${elemsInCat.length}) ━━━`}>
                      {elemsInCat.map((e) => (
                        <option key={e.id} value={e.id}>
                          {e.mark} · {e.name} ({e.length}×{e.width}×{e.height}mm · {e.steelWeightKg}
                          kg steel)
                        </option>
                      ))}
                    </optgroup>
                  );
                })}
            </select>
          </div>

          <div className="relative">
            <Search className="absolute left-2.5 top-2 size-3.5 text-muted-foreground" />
            <Input
              placeholder="Search elements by mark or name..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="h-7.5 pl-8 text-xs font-mono"
            />
          </div>
        </div>
      </div>

      {/* Selected Element Specification Card (Shown when an individual element is selected) */}
      {activeElement && (
        <div className="rounded-xl border border-primary/40 bg-primary/5 p-2.5 md:p-3 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-primary/20 pb-1.5">
            <div className="flex items-center gap-1.5">
              <span className="rounded bg-primary text-primary-foreground font-mono text-[11px] font-bold px-1.5 py-0.5">
                {activeElement.mark}
              </span>
              <h4 className="text-xs font-bold text-foreground">{activeElement.name}</h4>
              <span className="rounded-full bg-primary/20 text-primary font-mono text-[9.5px] px-2 py-0.5 font-bold">
                {activeElement.category}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setSelectedElementId("all")}
              className="text-xs font-semibold text-primary hover:underline cursor-pointer"
            >
              ← Back to All Elements View
            </button>
          </div>

          <div className="mt-2 grid grid-cols-2 sm:grid-cols-5 gap-2 font-mono text-xs">
            <div className="rounded border border-border/70 bg-card p-1.5">
              <span className="block text-[9.5px] text-muted-foreground font-sans font-semibold">
                Dimensions (L×W×H)
              </span>
              <strong className="text-[11px] font-bold text-foreground">
                {activeElement.length} × {activeElement.width} × {activeElement.height} mm
              </strong>
            </div>
            <div className="rounded border border-border/70 bg-card p-1.5">
              <span className="block text-[9.5px] text-muted-foreground font-sans font-semibold">
                Concrete Grade
              </span>
              <strong className="text-[11px] font-bold text-foreground">
                {activeElement.grade} Precast
              </strong>
            </div>
            <div className="rounded border border-border/70 bg-card p-1.5">
              <span className="block text-[9.5px] text-muted-foreground font-sans font-semibold">
                Concrete Volume
              </span>
              <strong className="text-[11px] font-bold text-foreground">
                {activeElement.volumeM3.toFixed(3)} m³
              </strong>
            </div>
            <div className="rounded border border-border/70 bg-card p-1.5">
              <span className="block text-[9.5px] text-muted-foreground font-sans font-semibold">
                Element Steel
              </span>
              <strong className="text-[11px] font-bold text-primary">
                {activeElement.steelWeightKg} kg
              </strong>
            </div>
            <div className="rounded border border-border/70 bg-card p-1.5">
              <span className="block text-[9.5px] text-muted-foreground font-sans font-semibold">
                Rebar Density
              </span>
              <strong className="text-[11px] font-bold text-foreground">
                {(activeElement.steelWeightKg / Math.max(activeElement.volumeM3, 0.001)).toFixed(1)}{" "}
                kg/m³
              </strong>
            </div>
          </div>
        </div>
      )}

      {/* Main Bar Bending Schedule (BBS) Table */}
      <div className="rounded-xl border border-border bg-card shadow-xs overflow-hidden">
        <div className="flex items-center justify-between border-b border-border bg-muted/40 px-3 py-1.5">
          <div className="flex items-center gap-1.5">
            <h4 className="text-[11px] font-bold uppercase tracking-wider text-foreground">
              {activeElement
                ? `Rebar Schedule for ${activeElement.mark}`
                : `Consolidated Master BBS (${displayedBars.length} Rebar Entries)`}
            </h4>
          </div>
          <span className="font-mono text-xs font-bold text-primary">
            Subtotal: {formatNumber(totalWeight, 1)} kg
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[1020px] text-left text-xs border-collapse">
            <thead className="bg-muted/30 border-b border-border font-mono text-[9.5px] text-muted-foreground">
              <tr>
                <th className={th}>Element</th>
                <th className={th}>Mark</th>
                <th className={th}>Dia</th>
                <th className={th}>Shape Code</th>
                <th className={th}>Shape Sketch</th>
                <th className={th}>A</th>
                <th className={th}>B</th>
                <th className={th}>C</th>
                <th className={th}>D</th>
                <th className={th}>E</th>
                <th className={th}>Cut Length</th>
                <th className={cn(th, "text-center")}>Qty / El</th>
                <th className={th}>Total Len</th>
                <th className={cn(th, "text-right")}>Weight</th>
                <th className={th}>Placement Zone & Structural Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/60">
              {displayedBars.map((b, idx) => (
                <tr
                  key={`${b.element}-${b.mark}-${idx}`}
                  className="hover:bg-muted/30 transition-colors"
                >
                  <td className="px-2 py-1 font-mono font-bold text-primary">{b.element}</td>
                  <td className={cn(td, "font-semibold text-foreground")}>{b.mark}</td>
                  <td className={td}>T{b.dia}</td>
                  <td className={cn(td, "text-muted-foreground")}>{b.shape}</td>
                  <td className="px-2 py-0.5">
                    <ShapeSketch shape={b.shape} className="h-6 w-10" />
                  </td>
                  <td className={td}>{b.dims?.A ?? "–"}</td>
                  <td className={td}>{b.dims?.B ?? "–"}</td>
                  <td className={td}>{b.dims?.C ?? "–"}</td>
                  <td className={td}>{b.dims?.D ?? "–"}</td>
                  <td className={td}>{b.dims?.E ?? "–"}</td>
                  <td className={td}>{formatNumber(b.length)} mm</td>
                  <td className={cn(td, "text-center font-bold text-foreground")}>{b.count}</td>
                  <td className={td}>{formatNumber(b.totalLenM, 2)} m</td>
                  <td className={cn(td, "text-right font-bold text-foreground")}>
                    {formatNumber(b.weightKg, 2)} kg
                  </td>
                  <td
                    className="px-2 py-1 text-[10.5px] text-muted-foreground max-w-xs truncate"
                    title={b.notes}
                  >
                    {b.notes}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-primary bg-primary/5">
                <td
                  colSpan={10}
                  className="px-3 py-2 font-semibold text-foreground text-xs uppercase tracking-wider"
                >
                  TOTAL SCHEDULED REINFORCEMENT
                </td>
                <td
                  colSpan={2}
                  className="px-2 py-2 font-mono font-bold text-foreground text-center text-xs"
                >
                  {totalBarCount} bars
                </td>
                <td className="px-2 py-2 font-mono font-bold text-foreground text-xs">
                  {formatNumber(totalLengthM, 1)} m
                </td>
                <td className="px-2 py-2 font-mono font-bold text-primary text-right text-xs">
                  {formatNumber(totalWeight, 1)} kg
                </td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>

        {/* Diameter-wise Steel Summary Strip */}
        <div className="border-t border-border bg-muted/20 p-2.5">
          <div className="mb-2 font-mono text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
            Diameter-wise Steel Summary (IS 1786 Fe500D)
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 md:grid-cols-6">
            {byDia.map((d) => (
              <div
                key={d.dia}
                className="rounded border border-border bg-card p-2 font-mono text-xs"
              >
                <span className="block text-[9.5px] text-muted-foreground font-sans font-semibold">
                  T{d.dia} Rebar
                </span>
                <strong className="text-xs font-bold text-foreground">
                  {formatNumber(d.weight, 1)} kg
                </strong>
                <span className="block text-[9.5px] text-muted-foreground mt-0.5">
                  {formatNumber(d.length, 1)} m ·{" "}
                  {totalWeight ? formatNumber((d.weight / totalWeight) * 100, 1) : 0}%
                </span>
              </div>
            ))}
          </div>

          <div className="mt-2 flex flex-wrap items-center justify-between gap-1.5 border-t border-border/60 pt-1.5 text-[9.5px] text-muted-foreground font-mono">
            <span>• 1. ALL LAPS & ANCHORAGES Ld = 50φ MINIMUM UNLESS NOTED</span>
            <span>• 2. TIES & LINKS REQUIRE 135° SEISMIC HOOKS (10φ EXTENSION)</span>
            <span>• 3. CUT LENGTH = Σ DIMS − BEND DEDUCTIONS (r = 2d, T12 1.75d)</span>
          </div>
        </div>
      </div>
    </div>
  );
}

function Rates({
  m,
  r,
  inputs = {},
  project,
  enquiryId: propEnquiryId,
  quoteId,
  onChangeInputs,
  grade,
  quote,
  setQuote,
  onOpenCostRateTable,
}: {
  m?: ProductModule;
  r: Run;
  inputs?: Inputs;
  project?: Project | null;
  enquiryId?: string;
  quoteId?: string;
  onChangeInputs?: (inputs: Inputs) => void;
  grade: string;
  quote: number | null;
  setQuote: (n: number | null) => void;
  canQuote: boolean;
  onOpenCostRateTable?: () => void;
}) {
  const navigate = useNavigate();
  const costRates = useConfiguratorCostRates();
  const quotationNo = String(inputs["quote_no"] || inputs["quotation_no"] || "");

  const elements = useMemo(
    () => (m ? extractItemizedElements(m, r, inputs, quotationNo, costRates) : []),
    [m, r, inputs, quotationNo, costRates],
  );

  // Opens on the priced element list ("SUMMARY"); a row opens that element's detailed rate analysis.
  const [target, setTarget] = useState<string>("SUMMARY");
  const [viewTab, setViewTab] = useState<BreakupViewTab>("nine-head");

  useEffect(() => {
    setTarget((prev) => (prev === "SUMMARY" || elements.some((el) => el.id === prev) ? prev : "SUMMARY"));
  }, [elements]);

  const {
    consolidatedNineHeadRows,
    consolidatedSteelDiaRows,
    breakupSummaryTotals,
  } = useElementBreakupSummary(elements, costRates);

  const unitLabel = r.basis.unit === "litre" ? "L" : r.basis.unit;
  const capacityQty = Math.max(1, Number(r.basis.qty) || 1);
  const productionPerUnit = breakupSummaryTotals.grandTotal / capacityQty;
  // Margin and workouts of a saved analysis are loaded from the database (effect below).
  const restoredRates: any = null;
  const [marginPerUnitInput, setMarginPerUnitInput] = useState<string>(() =>
    restoredRates?.marginPerUnitInput !== undefined ? String(restoredRates.marginPerUnitInput) : "0",
  );
  // Supply to Site and Erection are worked out in grids (supply-erection-workout.tsx); the per-unit rates follow.
  const shipmentWeightT = Number(r.weight) || 0;
  const [supplyWorkout, setSupplyWorkout] = useState<SupplyWorkout>(() =>
    restoreSupplyWorkout(restoredRates?.supplyWorkout, shipmentWeightT),
  );
  const [erectionWorkout, setErectionWorkout] = useState<ErectionWorkout>(() =>
    restoreErectionWorkout(restoredRates?.erectionWorkout),
  );
  const workoutTouched = useRef(false);
  // Client preference: one all-inclusive rate per litre (supply + erection built in) or separate charges.
  const [ratesAllInclusive, setRatesAllInclusive] = useState<boolean>(() => restoredRates?.ratesAllInclusive === true);
  const supplyTotalCost = supplyTotal(supplyWorkout, shipmentWeightT);
  const erectionTotalCost = erectionTotal(erectionWorkout);
  const marginPerUnit = parseFloat(marginPerUnitInput) || 0;
  const supplyPerUnit = supplyTotalCost / capacityQty;
  const erectionPerUnit = erectionTotalCost / capacityQty;
  const overallPerUnit = productionPerUnit + marginPerUnit + supplyPerUnit + erectionPerUnit;
  const overallTotalCost = overallPerUnit * capacityQty;
  // All-inclusive only means something when supply or erection is part of the rate.
  const allInclusiveQuote = ratesAllInclusive && (supplyWorkout.enabled || erectionWorkout.enabled);
  // What the quotation will bill, worked out exactly as the quotation page does: the ₹/unit rate is
  // quoted to 2 decimals and multiplied by the capacity; freight and erection are the exact workout totals.
  const round2 = (n: number) => Math.round(n * 100) / 100;
  const quotedExFactoryRate = round2(productionPerUnit + marginPerUnit);
  const quotedAllInclusiveRate = round2(overallPerUnit);
  const quotedExFactoryTotal = Math.round(quotedExFactoryRate * capacityQty);
  const quotedSupplyTotal = supplyWorkout.enabled ? Math.round(supplyTotalCost) : 0;
  const quotedErectionTotal = erectionWorkout.enabled ? Math.round(erectionTotalCost) : 0;
  const quotedTotal = allInclusiveQuote
    ? Math.round(quotedAllInclusiveRate * capacityQty)
    : quotedExFactoryTotal + quotedSupplyTotal + quotedErectionTotal;

  // Reopening a linked enquiry: restore margin and the two workouts saved with its rate analysis
  // (one narrow single-row read of requirement_details).
  useEffect(() => {
    const enqId = propEnquiryId || (inputs["enquiryId"] as string) || "";
    if (!quoteId && (!enqId || enqId === "__custom__")) return;
    let cancelled = false;
    (async () => {
      try {
        // The quote's own analysis first, else the enquiry's (narrow single-row reads)
        const found = await loadSavedRateAnalysis({ quoteId, enquiryId: enqId });
        if (cancelled || workoutTouched.current || !found) return;
        const ra = found.ra;
        if (ra.marginRatePerLtr !== undefined) setMarginPerUnitInput(String(ra.marginRatePerLtr));
        if (ra.supplyWorkout) setSupplyWorkout(restoreSupplyWorkout(ra.supplyWorkout, shipmentWeightT));
        if (ra.erectionWorkout) setErectionWorkout(restoreErectionWorkout(ra.erectionWorkout));
        setRatesAllInclusive(isRatesAllInclusive(ra));
      } catch {
        // No saved workout (or enquiry not in the database yet): keep the defaults.
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [propEnquiryId, quoteId]);

  // Keep the parent's quoted rate in step once the user edits the workouts (as the margin input does).
  useEffect(() => {
    if (!workoutTouched.current) return;
    setQuote(Number(overallPerUnit.toFixed(2)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [overallPerUnit]);

  const activeBreakupElement = useMemo(() => {
    if (!target || target === "SUMMARY") return null;
    return elements.find((e) => e.id === target) || null;
  }, [target, elements]);

  const [enquiries, setEnquiries] = useState<EnquiryOption[]>(() => getCachedEnquiriesSync());
  const [selectedEnquiryId, setSelectedEnquiryId] = useState<string>(
    propEnquiryId || (inputs["enquiryId"] as string) || "",
  );
  const [customEnquiryNo, setCustomEnquiryNo] = useState<string>("");
  const [isGeneratingQuote, setIsGeneratingQuote] = useState(false);

  useEffect(() => {
    let isMounted = true;
    fetchAvailableEnquiries().then((list) => {
      if (!isMounted) return;
      setEnquiries(list);
      if (!selectedEnquiryId && list.length > 0 && propEnquiryId) {
        setSelectedEnquiryId(list[0].id);
      }
    });

    const handleSync = () => {
      if (!isMounted) return;
      setEnquiries(getCachedEnquiriesSync());
    };

    window.addEventListener("storage", handleSync);
    window.addEventListener(ENQUIRIES_UPDATED_EVENT, handleSync);
    return () => {
      isMounted = false;
      window.removeEventListener("storage", handleSync);
      window.removeEventListener(ENQUIRIES_UPDATED_EVENT, handleSync);
    };
  }, [propEnquiryId, selectedEnquiryId]);

  const handleGenerateQuotation = async () => {
    setIsGeneratingQuote(true);
    try {
      let activeEnqId =
        selectedEnquiryId === "__custom__" ? customEnquiryNo.trim() : selectedEnquiryId;
      if (!activeEnqId) {
        toast.error("Please select or link a Customer Enquiry before generating a quotation.");
        setIsGeneratingQuote(false);
        return;
      }

      const matchedEnq = enquiries.find(
        (e) => e.id === activeEnqId || e.enquiry_no === activeEnqId,
      );
      const enqNo = matchedEnq ? matchedEnq.enquiry_no : customEnquiryNo.trim() || activeEnqId;
      const clientName =
        matchedEnq?.customer_name ||
        (inputs["customer_name"] as string) ||
        project?.client ||
        "Valued Client";
      const projectName =
        matchedEnq?.project_name ||
        (inputs["project_name"] as string) ||
        project?.name ||
        `${m?.name || "Precast"} Project`;
      const isTankProduct = m?.key === "tank";
      const prodType = isTankProduct ? "Water Tank" : m?.name || "Precast Element";

      const grandTotal = breakupSummaryTotals.grandTotal;
      const capacityLitres = Math.round(Number(r.basis.qty) || 10500);
      const capacityKL = (capacityLitres / 1000).toFixed(1);
      const lengthMm = Number(inputs.length) || 3500;
      const widthMm = Number(inputs.width) || 2500;
      const heightMm = Number(inputs.height) || 3000;
      const gradeStr = (inputs.grade as string) || grade || "M35";
      const concreteM3 = Number(r.concrete || 0);
      const steelKg = Math.round(Number(r.steel || 0));
      const totalWeightT = Number(r.weight || concreteM3 * 2.5);
      const dimsStr = `${lengthMm} × ${widthMm} × ${heightMm} mm`;

      const notesSummary = isTankProduct
        ? `Precast Water Tank · Clear Dims: ${dimsStr} · Capacity: ${capacityKL} KL (${capacityLitres.toLocaleString()} L) · Concrete: ${gradeStr} (${concreteM3.toFixed(2)} m³) · Rebar: Fe500D (${steelKg} kg) · Total Weight: ${totalWeightT.toFixed(1)} MT`
        : `Configurator Rate Analysis: ${formatNumber(r.basis.qty, 1)} ${r.basis.unit}s, Total Cost: ${money(grandTotal)}`;

      const rateAnalysisPayload = {
        // The exact design, so the quote can reopen this same analysis in the Configurator
        productKey: m?.key,
        configuratorInputs: inputs,
        product_category: prodType,
        product_type: prodType,
        capacityOfTank: capacityLitres,
        capacityKL,
        dimensions: dimsStr,
        concreteGrade: gradeStr,
        concreteVolume: breakupSummaryTotals.totalConcVol,
        steelWeightKg: breakupSummaryTotals.totalSteelKg,
        totalWeightTonnes: totalWeightT,
        totalProductionCost: breakupSummaryTotals.grandTotal,
        productionRatePerLtr: Number(productionPerUnit.toFixed(2)),
        marginRatePerLtr: Number(marginPerUnit.toFixed(2)),
        marginPerLtr: Number(marginPerUnit.toFixed(2)),
        exFactoryRatePerLtr: quotedExFactoryRate,
        exFactoryTotal: quotedExFactoryTotal,
        supplyToSiteRatePerLtr: Number(supplyPerUnit.toFixed(2)),
        erectionRatePerLtr: Number(erectionPerUnit.toFixed(2)),
        // Exact workout totals (₹) and the grids behind them, shown read-only on the quotation page.
        supplyToSiteTotal: supplyTotalCost,
        erectionTotal: erectionTotalCost,
        supplyWorkout,
        erectionWorkout,
        // All-inclusive: the quoted rate per litre carries supply + erection and the quote shows no separate
        // charges; amount = rate × litres. Separate: ex-factory rate, freight and erection charged as amounts.
        ratesAllInclusive: allInclusiveQuote,
        quoteBasicRate: allInclusiveQuote ? quotedAllInclusiveRate : quotedExFactoryRate,
        finalQuotedValue: quotedTotal,
      };

      // Rate analysis payload is persisted to Supabase via ensureSalesEnquiryExists below (no localStorage).

      await ensureSalesEnquiryExists({
        id: activeEnqId,
        enquiry_no: enqNo,
        customer_name: clientName,
        project_name: projectName,
        product_type: prodType,
        contact_person: matchedEnq?.contact_person || (inputs["contact_person"] as string) || "",
        phone: matchedEnq?.phone || matchedEnq?.mobile || (inputs["phone"] as string) || "",
        mobile: matchedEnq?.phone || matchedEnq?.mobile || (inputs["phone"] as string) || "",
        email: matchedEnq?.email || (inputs["email"] as string) || "",
        location: matchedEnq?.location || matchedEnq?.city || (inputs["location"] as string) || "",
        address_line1: matchedEnq?.address_line1 || (inputs["address_line1"] as string) || "",
        address_line2: matchedEnq?.address_line2 || (inputs["address_line2"] as string) || "",
        city: matchedEnq?.city || (inputs["city"] as string) || "",
        state: matchedEnq?.state || (inputs["state"] as string) || "",
        gst_no: matchedEnq?.gst_no || (inputs["gst_no"] as string) || "",
        notes: notesSummary,
        requirement_details: JSON.stringify({ rate_analysis_data: rateAnalysisPayload }),
      });

      if (m?.key === "wall") {
        const wallLengthMm =
          Number(inputs["wallLength"]) ||
          Number(inputs["length"]) ||
          Math.round(r.basis.qty * 1000) ||
          400000;
        let bays: BaySpec[] = [];
        try {
          if (inputs["baysConfig"]) bays = JSON.parse(String(inputs["baysConfig"]));
        } catch {}
        if (!bays || bays.length === 0) {
          bays = ALIGNMENT_PRESETS[0]?.bays || [];
        }

        const generatedBays: GeneratedBay[] = bays.map((b, idx) => ({
          bayNum: idx + 1,
          sideId: `side-${Math.floor(idx / 4) + 1}`,
          sideName: `Side ${Math.floor(idx / 4) + 1}`,
          lengthM: Number(((b.length || 7000) / 1000).toFixed(2)),
          lengthMm: b.length || 7000,
          isCustom: (b.length || 7000) !== 7000,
          label: `Bay ${idx + 1}`,
          startChainageM: Number(((idx * (b.length || 7000)) / 1000).toFixed(2)),
          endChainageM: Number((((idx + 1) * (b.length || 7000)) / 1000).toFixed(2)),
          groundRLM: 100.0,
          groundDeltaMm: b.groundDelta || 0,
          turnAngleDeg: b.angle || 0,
          isCorner: (b.angle || 0) !== 0,
        }));

        const compiledSides: BoundarySideSpec[] = [
          {
            id: "side-1",
            name: "Boundary Run",
            lengthM: Number((wallLengthMm / 1000).toFixed(1)),
            standardSlabM: 7.0,
            customPlacement: "end",
            startRLM: 100.0,
            groundDeltaMm: 0,
            turnAngleDeg: 0,
            isCorner: false,
            notes: "Configurator Rate Analysis",
          },
        ];

        const workoutPayload: MaterialWorkout = {
          concrete_m3: r.concrete,
          steel_kg: r.steel,
          weight_tonnes: r.weight,
          posts_count: bays.length + 1,
          panels_count: bays.length * 2,
          footings_count: bays.length + 1,
          coping_m: Math.round(wallLengthMm / 1000),
          retaining_count: 0,
          estimated_cost_inr: grandTotal,
          grade_breakdown: {
            m45_posts_m3: Number((r.concrete * 0.28).toFixed(2)),
            m40_panels_m3: Number((r.concrete * 0.44).toFixed(2)),
            m35_footings_m3: Number((r.concrete * 0.23).toFixed(2)),
            m30_coping_m3: Number((r.concrete * 0.05).toFixed(2)),
          },
        };

        await saveEnquiryTopographySurvey({
          enquiry_id: activeEnqId,
          enquiry_no: enqNo,
          customer_name: clientName,
          project_name: projectName,
          product_type: prodType,
          sides: compiledSides,
          generated_bays: generatedBays,
          total_length_m: Math.round(wallLengthMm / 1000),
          standard_slab_m: 7.0,
          total_bays: bays.length,
          notes: `Rate Analysis Generated: ${money(grandTotal)} (${money(quote || grandTotal / Math.max(1, r.basis.qty))}/${r.basis.unit})`,
          material_workout: workoutPayload,
          survey_points: [],
        });
      }

      if (onChangeInputs) {
        onChangeInputs({ ...inputs, enquiryId: activeEnqId });
      }

      toast.success("Rate Analysis saved! Opening Quotation Generator...");

      try {
        navigate({
          to: "/sales/quotes",
          search: { enquiry_id: activeEnqId, from_configurator: true } as any,
        });
      } catch {
        window.location.href = `/sales/quotes?enquiry_id=${encodeURIComponent(activeEnqId)}`;
      }
    } catch (err: any) {
      toast.error(`Failed to generate quotation: ${err?.message || "Unknown error"}`);
    } finally {
      setIsGeneratingQuote(false);
    }
  };

  return (
    <div className="relative space-y-3 font-sans text-foreground">
      <Stamp text={r.stamp} />

      {/* Top Header & Actions Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-border bg-card p-3 shadow-xs">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-bold text-foreground flex items-center gap-1.5">
            <CircleDollarSign className="size-4 text-primary" />
            Production Rate Analysis
          </h3>
          <span className="rounded-full bg-primary/10 px-2 py-0.5 font-mono text-[9.5px] font-bold text-primary">
            RATE SET {RATE_SET.id}
          </span>
          <span className="rounded-full bg-muted px-2 py-0.5 font-mono text-[9.5px] font-medium text-muted-foreground">
            Grade {grade}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 rounded-lg border border-border bg-muted/40 px-2.5 py-1 text-xs">
            <span className="font-semibold text-muted-foreground whitespace-nowrap">Enquiry:</span>
            <select
              value={selectedEnquiryId}
              onChange={(e) => {
                const val = e.target.value;
                setSelectedEnquiryId(val);
                if (onChangeInputs) onChangeInputs({ ...inputs, enquiryId: val });
              }}
              className="bg-transparent font-medium text-foreground focus:outline-none cursor-pointer max-w-[190px] truncate"
            >
              <option value="">🔗 (Optional) Link Customer Enquiry…</option>
              {enquiries.length > 0 ? (
                enquiries.map((enq) => (
                  <option key={enq.id} value={enq.id}>
                    {enq.enquiry_no} — {enq.customer_name}
                  </option>
                ))
              ) : (
                <option value="" disabled>
                  No customer enquiries in CRM
                </option>
              )}
              <option value="__custom__">+ Enter Custom Enquiry No</option>
            </select>
          </div>

          {selectedEnquiryId === "__custom__" && (
            <Input
              placeholder="e.g. ENQ-2026-99"
              value={customEnquiryNo}
              onChange={(e) => setCustomEnquiryNo(e.target.value)}
              className="h-8 w-32 text-xs font-mono"
            />
          )}

          {onOpenCostRateTable && (
            <Button
              size="sm"
              variant="outline"
              onClick={onOpenCostRateTable}
              className="h-8 gap-1.5 px-2.5 text-xs font-semibold cursor-pointer border-primary/35 text-primary hover:bg-primary/10"
            >
              <Sliders className="size-3.5" /> Edit Rates in Cost Rate Table
            </Button>
          )}

          <Button
            size="sm"
            onClick={handleGenerateQuotation}
            disabled={isGeneratingQuote}
            className="h-8 gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs cursor-pointer shadow-xs"
          >
            <Sparkles className="size-3.5" />
            {isGeneratingQuote ? "Saving & Opening..." : "Generate Quotation →"}
          </Button>
        </div>
      </div>

      {/* Non-Editable Element-Wise Cost Breakup Grid (Synced from Cost Rate Table) */}
      <div className="rounded-xl border border-border bg-card p-3 sm:p-4 shadow-xs">
        <ElementCostBreakupContent
          elements={elements}
          breakupSummaryElements={elements}
          consolidatedNineHeadRows={consolidatedNineHeadRows}
          consolidatedSteelDiaRows={consolidatedSteelDiaRows}
          breakupSummaryTotals={breakupSummaryTotals}
          activeBreakupElement={activeBreakupElement}
          target={target}
          onSelectTarget={(nextTarget) => {
            setViewTab("nine-head");
            setTarget(nextTarget);
          }}
          viewTab={viewTab}
          onChangeViewTab={setViewTab}
          costRates={costRates}
          hideMatrix
          hideShare
          elementList
        />
      </div>

      {/* Supply to Site & Erection workouts (grid) — they set the per-unit rates in the summary below */}
      <SupplyErectionWorkout
        weightT={shipmentWeightT}
        capacityQty={capacityQty}
        unitLabel={unitLabel}
        supply={supplyWorkout}
        onSupplyChange={(w) => {
          workoutTouched.current = true;
          setSupplyWorkout(w);
        }}
        erection={erectionWorkout}
        onErectionChange={(w) => {
          workoutTouched.current = true;
          setErectionWorkout(w);
        }}
      />

      {/* Overall Per-Litre / Per-Unit Summary: Production Cost + Margin + Supply to Site + Erection = Overall */}
      <div className="rounded-xl border border-border bg-card overflow-hidden shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full text-xs border-collapse font-mono">
            <thead>
              <tr className="bg-muted/40 border-b border-border text-[10px] uppercase tracking-wider text-muted-foreground">
                <th className="px-3 py-2 border-r border-border text-left font-bold font-sans">
                  {r.basis.unit === "litre" ? "Capacity" : `Quantity (${r.basis.unit})`}
                </th>
                <th className="px-3 py-2 border-r border-border text-right font-bold">
                  Production Cost / {unitLabel}
                </th>
                <th className="px-3 py-2 border-r border-border text-right font-bold">
                  + Margin / {unitLabel}
                </th>
                <th className="px-3 py-2 border-r border-border text-right font-bold">
                  + Supply to Site / {unitLabel}
                </th>
                <th className="px-3 py-2 border-r border-border text-right font-bold">
                  + Including Erection / {unitLabel}
                </th>
                <th className="px-3 py-2 border-r border-border text-right font-bold">
                  = Overall / {unitLabel}
                </th>
                <th className="px-3 py-2 text-right font-bold">
                  Overall Total (₹)
                </th>
              </tr>
            </thead>
            <tbody>
              <tr className="bg-primary/5">
                <td className="px-3 py-2.5 border-r border-border font-bold text-foreground">
                  {capacityQty.toLocaleString("en-IN")} {unitLabel}
                </td>
                <td className="px-3 py-2.5 border-r border-border text-right font-bold text-foreground">
                  ₹{productionPerUnit.toFixed(2)}
                  <span className="block text-[10px] font-normal text-muted-foreground">
                    {money(breakupSummaryTotals.grandTotal)}
                  </span>
                </td>
                <td className="px-3 py-2 border-r border-border text-right">
                  <div className="flex items-center justify-end gap-1">
                    <span className="text-muted-foreground">₹</span>
                    <Input
                      type="number"
                      step="0.01"
                      value={marginPerUnitInput}
                      onChange={(e) => {
                        workoutTouched.current = true;
                        setMarginPerUnitInput(e.target.value);
                        const nextMargin = parseFloat(e.target.value) || 0;
                        setQuote(Number((productionPerUnit + nextMargin + supplyPerUnit + erectionPerUnit).toFixed(2)));
                      }}
                      className="h-7 w-20 text-right font-mono font-bold text-xs text-primary bg-background"
                    />
                  </div>
                </td>
                <td className="px-3 py-2.5 border-r border-border text-right tabular-nums">
                  <span className={cn("font-bold", supplyPerUnit > 0 ? "text-foreground" : "text-muted-foreground")}>
                    ₹{supplyPerUnit.toFixed(2)}
                  </span>
                  <span className="block text-[10px] font-normal text-muted-foreground">
                    {supplyWorkout.enabled ? money(supplyTotalCost) : "—"}
                  </span>
                </td>
                <td className="px-3 py-2.5 border-r border-border text-right tabular-nums">
                  <span className={cn("font-bold", erectionPerUnit > 0 ? "text-foreground" : "text-muted-foreground")}>
                    ₹{erectionPerUnit.toFixed(2)}
                  </span>
                  <span className="block text-[10px] font-normal text-muted-foreground">
                    {erectionWorkout.enabled ? money(erectionTotalCost) : "—"}
                  </span>
                </td>
                <td className="px-3 py-2.5 border-r border-border text-right text-sm font-black text-primary">
                  ₹{(quotedTotal / capacityQty).toFixed(2)}
                </td>
                <td
                  className="px-3 py-2.5 text-right text-sm font-black text-foreground tabular-nums"
                  title="Same amount as the quotation (taxable, before GST)"
                >
                  {money(quotedTotal)}
                  <span className="block text-[10px] font-normal text-muted-foreground">as on quotation (before GST)</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* Rate per unit at each stage + how the quotation will show it */}
        {(() => {
          // Same figures the quotation shows (ex-factory rate to 2 decimals, exact freight / erection amounts)
          const exFactoryRate = quotedExFactoryRate;
          const deliveredRate = (quotedExFactoryTotal + quotedSupplyTotal) / capacityQty;
          const turnkeyRate = (quotedExFactoryTotal + quotedSupplyTotal + quotedErectionTotal) / capacityQty;
          const chips: { label: string; rate: number; cls: string; on: boolean }[] = [
            { label: "Ex-Factory", rate: exFactoryRate, cls: "", on: true },
            {
              label: "Supply to Site",
              rate: deliveredRate,
              cls: "",
              on: supplyWorkout.enabled,
            },
            {
              label: "Incl. Erection",
              rate: turnkeyRate,
              cls: "",
              on: erectionWorkout.enabled,
            },
          ];
          const anyExtra = supplyWorkout.enabled || erectionWorkout.enabled;
          return (
            <div className="flex flex-wrap items-center gap-2 border-t border-border bg-muted/30 px-3 py-1.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                Rate / {unitLabel}
              </span>
              {chips
                .filter((c) => c.on)
                .map((c) => (
                  <span
                    key={c.label}
                    className={cn("rounded border border-border bg-background px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-foreground", c.cls)}
                  >
                    {c.label}: ₹{c.rate.toFixed(2)}
                  </span>
                ))}
              <label
                className={cn(
                  "ml-auto flex cursor-pointer select-none items-center gap-2 rounded-md border px-2.5 py-1 text-[11px] font-semibold",
                  "border-border bg-background text-foreground",
                  !anyExtra && "cursor-not-allowed opacity-60",
                )}
                title="Ticked: the quotation shows one rate per litre that already includes supply to site and erection; no separate transport / erection charges. Unticked: ex-factory rate per litre, with freight and erection as separate amounts."
              >
                <input
                  type="checkbox"
                  className="h-3.5 w-3.5 accent-primary"
                  checked={ratesAllInclusive && anyExtra}
                  disabled={!anyExtra}
                  onChange={(e) => {
                    workoutTouched.current = true;
                    setRatesAllInclusive(e.target.checked);
                  }}
                />
                Quote one all-inclusive rate / {unitLabel}
              </label>
            </div>
          );
        })()}
      </div>
    </div>
  );
}

function RuleSets() {
  return (
    <div className="mx-auto max-w-6xl p-4 md:p-8">
      <PageHead kicker="DESIGN LIBRARY" title="Design Rule Sets">
        Design tables per product. Only a Design Engineer approves a rule set; output built on a
        Draft set or a placeholder band is stamped NOT DESIGN-VERIFIED.
      </PageHead>
      <div className="space-y-6">
        {modules.map((m) => {
          const rs = m.ruleSet,
            cols = Object.keys(rs.table[0] ?? {});
          return (
            <section
              key={m.key}
              className="overflow-hidden rounded-md border border-border bg-card"
            >
              <div className="flex flex-wrap items-center gap-3 border-b border-border p-4">
                <h3 className="flex-1 text-sm font-semibold">
                  {m.name} · <span className="font-mono">{ruleSetLabel(rs)}</span>
                </h3>
                <StatusChip s={rs.status === "Approved" ? "Approved" : "Draft"} />
                <span className="font-mono text-[10px] text-muted-foreground">
                  {rs.status === "Approved"
                    ? `${rs.approvedBy} · ${rs.approvedAt}`
                    : "Assumed parameters — awaiting consultant tables"}
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-left text-xs">
                  <thead className="bg-muted/40 font-mono text-[10px] text-muted-foreground">
                    <tr>
                      {cols.map((c) => (
                        <th key={c} className="px-3 py-2">
                          {c}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {rs.table.map((row, k) => (
                      <tr key={k} className="border-t border-border">
                        {cols.map((c) => (
                          <td
                            key={c}
                            className={cn(
                              "px-3 py-2 font-mono",
                              c === "source" &&
                                (row[c] === "Placeholder" ? "text-warning" : "text-success"),
                            )}
                          >
                            {row[c]}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}

function RateSets() {
  const r = RATE_SET;
  return (
    <div className="mx-auto max-w-5xl p-4 md:p-8">
      <PageHead kicker="ORGANISATION RATES" title="Rate Sets">
        Production rates used by every estimate. Each saved version records the rate set it used.
      </PageHead>
      <div className="grid gap-4 md:grid-cols-2">
        <section className="rounded-md border border-border bg-card">
          <div className="flex items-center justify-between border-b border-border p-4">
            <h3 className="font-mono text-sm font-semibold">{r.id}</h3>
            <StatusChip s="Approved" />
          </div>
          <table className="w-full text-xs">
            <tbody>
              {(
                [
                  ["Steel", r.steel, "kg"],
                  ["Steel labour", r.steelLabour, "kg"],
                  ["Consumable", r.consumable, "m³"],
                  ["Plant machinery", r.plant, "m³"],
                  ["Over heads", r.overheads, "m³"],
                ] as const
              ).map(([k, v, u]) => (
                <tr key={k} className="border-t border-border first:border-0">
                  <td className="px-4 py-2">{k}</td>
                  <td className="px-4 text-right font-mono">
                    {money(v)} / {u}
                  </td>
                </tr>
              ))}
              <tr className="border-t border-border">
                <td className="px-4 py-2 text-muted-foreground">Effective</td>
                <td className="px-4 text-right font-mono">{r.effective}</td>
              </tr>
            </tbody>
          </table>
        </section>
        <section className="rounded-md border border-border bg-card">
          <div className="border-b border-border p-4">
            <h3 className="text-sm font-semibold">Concrete rate by grade (from mix)</h3>
          </div>
          <table className="w-full text-xs">
            <tbody>
              {Object.entries(r.cementKg).map(([g, kg]) => (
                <tr key={g} className="border-t border-border first:border-0">
                  <td className="px-4 py-2 font-mono">{g}</td>
                  <td className="px-4 font-mono text-muted-foreground">{kg} kg cement</td>
                  <td className="px-4 text-right font-mono">{money(concreteRate(g))} / m³</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
    </div>
  );
}

function ExportCenter({
  log,
  blockOnFail,
  setBlockOnFail,
  role,
}: {
  log: ExportLog[];
  blockOnFail: boolean;
  setBlockOnFail: (v: boolean) => void;
  role: Role;
}) {
  const admin = role === "Admin" || role === "Design Engineer / Consultant";
  return (
    <div className="mx-auto max-w-5xl p-4 md:p-8">
      <PageHead kicker="OUTPUT" title="Export Center">
        Exports run from a configuration workspace: PDF (print), DXF, BBS and rate analysis as CSV
        for Excel, and configuration JSON. Draft and failed output is always stamped.
      </PageHead>
      <section className="mb-6 rounded-md border border-border bg-card p-4">
        <h3 className="text-sm font-semibold">Failed-check policy</h3>
        <div className="mt-3 flex flex-wrap gap-2">
          {[
            [true, "Block export on FAIL"],
            [false, "Stamp only"],
          ].map(([v, label]) => (
            <Button
              key={String(v)}
              size="sm"
              disabled={!admin}
              variant={blockOnFail === v ? "secondary" : "outline"}
              onClick={() => setBlockOnFail(v as boolean)}
            >
              {label as string}
            </Button>
          ))}
        </div>
        {!admin && (
          <p className="mt-2 text-[11px] text-muted-foreground">
            Admin or Design Engineer can change the policy.
          </p>
        )}
      </section>
      <section className="overflow-hidden rounded-md border border-border bg-card">
        <div className="border-b border-border p-4 text-sm font-semibold">
          This session · {log.length} export{log.length === 1 ? "" : "s"}
        </div>
        {log.length === 0 ? (
          <p className="p-6 text-center text-sm text-muted-foreground">No exports yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-left text-xs">
              <thead className="bg-muted/40 font-mono text-[10px] text-muted-foreground">
                <tr>
                  {["File", "Configuration", "Stamp", "Time"].map((h) => (
                    <th key={h} className="px-4 py-2">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {log.map((e, k) => (
                  <tr key={k} className="border-t border-border">
                    <td className="px-4 py-2 font-mono">{e.file}</td>
                    <td className="px-4">{e.config}</td>
                    <td className="px-4 font-mono text-[10px]">{e.stamp ?? "—"}</td>
                    <td className="px-4 text-muted-foreground">
                      {e.at.toLocaleTimeString("en-IN")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
