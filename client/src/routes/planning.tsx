
import { getElementDesignSteelKg } from "@/lib/steel-units";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { reportLoadError } from "@/lib/db-errors";
import { useState, useMemo, Fragment, useEffect } from "react";
import { format, addDays, subDays, eachDayOfInterval, parseISO, isValid } from "date-fns";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Download, Save, FileText, BarChart3, Grid3X3, ChevronDown, ChevronRight, Filter, CalendarPlus, Layers, MapPin, Check, History, AlertTriangle, X, ClipboardList, Eye, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverTrigger, PopoverContent } from "@/components/ui/popover";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import Papa from "papaparse";
import ExcelJS from "exceljs";
import { STEEL_MATERIAL_REQUIREMENTS } from "./element-drawings";
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip as RechartsTooltip, Legend, ResponsiveContainer } from "recharts";
import { parseElementTypeFromMark, parseFloorFromMark } from "@/lib/revit-sync";
import {
  fetchInventoryMaterials,
  fetchLocationStocks,
  getEffectiveMaterialStockAtLocation,
  computeElementRawMaterialRequirements,
  type InventoryRawMaterial,
} from "@/lib/inventory-service";

export const Route = createFileRoute("/planning")({
  head: () => ({ meta: [{ title: "Production Planning · Precast ERP" }] }),
  component: Page,
});

const getPlannedVolume = (el: any) => {
  const mouldData = typeof el.mould_data === "string" ? JSON.parse(el.mould_data) : (el.mould_data || {});

  // 1. Direct volume fields on element or mouldData
  const directVol = Number(
    el.concrete_volume ??
    el.volume ??
    el.volume_m3 ??
    mouldData?.info?.volume ??
    mouldData?.dims?.vol ??
    mouldData?.volume ??
    mouldData?.paramValues?.volume ??
    mouldData?.matValues?.concrete_volume
  );
  if (!isNaN(directVol) && directVol > 0) return directVol;

  // 2. Compute from dimensional bounding box if available (L * W * H in mm -> m3)
  const l = Number(el.length || mouldData?.info?.length || mouldData?.dims?.l || 0);
  const w = Number(el.width || mouldData?.info?.width || mouldData?.dims?.w || 200);
  const h = Number(el.height || mouldData?.info?.height || mouldData?.dims?.h || 0);
  if (l > 0 && h > 0) {
    const calcVol = Math.round(((l * w * h) / 1e9) * 100) / 100;
    if (calcVol > 0) return calcVol;
  }

  // 3. Realistic standard fallback for precast element (~1.72 m3 for standard precast wall)
  return 1.72;
};

const getPlannedSteel = (el: any) => {
  // Design steel from fields with a fixed unit (see @/lib/steel-units)
  const kg = getElementDesignSteelKg(el);
  if (kg > 0) return kg / 1000;

  // Standard precast wall rebar fallback (~180 kg = 0.18 MT)
  return 0.18;
};

// Normalize floor labels to consistent short codes (e.g. "Ground Floor" -> "GF", "First Floor" -> "1F")
const normalizeFloorLabel = (val: string): string => {
  const f = val.toUpperCase().trim();
  if (!f || f === "UNASSIGNED FLOOR") return "";
  if (f === "GF" || f === "0F" || f === "G" || f === "GROUND" || f === "GROUND FLOOR" || f === "GROUND LEVEL" || f === "LEVEL - 00") return "GF";
  if (f === "RF" || f === "ROOF" || f === "ROOF FLOOR" || f === "TERRACE") return "ROOF";
  const fMatch = f.match(/^(\d+)F$/);
  if (fMatch) return `${fMatch[1]}F`;
  const lMatch = f.match(/^L(\d+)$/);
  if (lMatch) return `${lMatch[1]}F`;
  const bMatch = f.match(/^B(\d+)$/);
  if (bMatch) return `B${bMatch[1]}`;
  const bWordMatch = f.match(/^BASEMENT[-\s]*0*(\d+)$/);
  if (bWordMatch) return `B${bWordMatch[1]}`;
  const ordMap: Record<string, string> = {
    FIRST: "1F", SECOND: "2F", THIRD: "3F", FOURTH: "4F", FIFTH: "5F",
    SIXTH: "6F", SEVENTH: "7F", EIGHTH: "8F", NINETH: "9F", NINTH: "9F", TENTH: "10F"
  };
  for (const [word, code] of Object.entries(ordMap)) {
    if (f.startsWith(word)) return code;
  }
  const numFloorMatch = f.match(/^(?:LEVEL|FLOOR)[-\s]*0*(\d+)$/);
  if (numFloorMatch) return numFloorMatch[1] === "0" ? "GF" : `${numFloorMatch[1]}F`;
  return val.trim();
};

// Floor Extraction Helper: always prefer floor encoded in element mark before falling back to el.floor
const getElementFloor = (el: any): string => {
  const mark = String(el.mark || "").toUpperCase().trim();
  if (mark) {
    const parts = mark.split("-").map(p => p.trim()).filter(Boolean);
    for (let i = 1; i < parts.length; i++) {
      const part = parts[i];
      if (/^(\d+F|GF|0F|G|B\d+|L\d+|RF|ROOF|TERRACE)$/i.test(part)) {
        return normalizeFloorLabel(part);
      }
    }
    const inlineMatch = mark.match(/(?:^|[-_\s])(\d+F|GF|0F|B\d+|L\d+|RF|ROOF|TERRACE)(?:[-_\s]|$)/i);
    if (inlineMatch) {
      return normalizeFloorLabel(inlineMatch[1]);
    }
  }

  const rawFloor = (el.floor || "").trim();
  if (rawFloor && rawFloor !== "Unassigned Floor") {
    return normalizeFloorLabel(rawFloor) || rawFloor;
  }

  const { floor } = parseFloorFromMark(el.mark, el.floor);
  if (floor && floor !== "Unassigned Floor") {
    return normalizeFloorLabel(floor) || floor;
  }
  return "GF";
};

// Natural floor ascending order comparator: B3 < B2 < B1 < GF < 1F < 2F ... < 7F < Roof
const floorOrderWeight = (floorName: string): number => {
  const f = floorName.toUpperCase().trim();
  if (f.startsWith("B3") || f.includes("BASEMENT-03") || f.includes("BASEMENT 3")) return 1;
  if (f.startsWith("B2") || f.includes("BASEMENT-02") || f.includes("BASEMENT 2")) return 2;
  if (f.startsWith("B1") || f.includes("BASEMENT-01") || f.includes("BASEMENT 1")) return 3;
  if (f === "GF" || f === "0F" || f.includes("GROUND") || f.includes("LEVEL - 00") || f.includes("GROUND LEVEL") || f.includes("GROUND FLOOR")) return 4;

  const matchNum = f.match(/(\d+)/);
  if (matchNum && (f.includes("F") || f.includes("FLOOR") || f.includes("LEVEL") || f.includes("ST") || f.includes("ND") || f.includes("RD") || f.includes("TH"))) {
    return 10 + parseInt(matchNum[1], 10);
  }

  const matchFloor = f.match(/^(FIRST|SECOND|THIRD|FOURTH|FIFTH|SIXTH|SEVENTH|EIGHTH|NINETH|TENTH)/i);
  if (matchFloor) {
    const map: Record<string, number> = {
      FIRST: 11, SECOND: 12, THIRD: 13, FOURTH: 14, FIFTH: 15,
      SIXTH: 16, SEVENTH: 17, EIGHTH: 18, NINETH: 19, TENTH: 20
    };
    return map[matchFloor[1].toUpperCase()] || 50;
  }

  if (f.includes("ROOF") || f.includes("TERRACE")) return 99;
  return 50;
};

// Element Type Prefix (e.g. PW from PW-1F-02, CW from CW-1F-02)
const getElementTypePrefix = (el: any): string => {
  const mark = String(el.mark || "").trim().toUpperCase();
  if (mark.includes("-")) {
    const parts = mark.split("-");
    if (parts[0] && parts[0].length <= 6) {
      return parts[0].trim();
    }
  }
  const match = mark.match(/^([A-Z]+)/);
  if (match && match[1].length <= 6) return match[1];

  const { type } = parseElementTypeFromMark(mark);
  if (type) return type;
  if (el.sub_type && el.sub_type !== "3D Layout") return el.sub_type;
  if (el.type && el.type !== "3D Layout") return el.type;
  return "Element";
};

// Floor Type Group (e.g. PW-1F, PW-GF, PC-1F)
const getFloorTypeGroup = (el: any, floor: string): string => {
  const pfx = getElementTypePrefix(el);
  return `${pfx}-${floor}`;
};

const ELEMENT_TYPE_FULL_NAMES: Record<string, string> = {
  PW: "Precast Wall",
  CW: "Cladding Wall",
  SS: "Solid Slab",
  SL: "Solid Slab",
  HCS: "Hollow Core Slab",
  HC: "Hollow Core Slab",
  ST: "Staircase",
  STR: "Staircase",
  PB: "Precast Beam",
  PC: "Precast Column",
  WB: "Window Band",
  LD: "Landing",
  FT: "Footing",
  FD: "Footing",
  W: "Precast Wall",
  B: "Precast Beam",
  C: "Precast Column",
};

const getFullElementTypeName = (prefix: string, el?: any): string => {
  const key = String(prefix || "").trim().toUpperCase();
  if (ELEMENT_TYPE_FULL_NAMES[key]) return ELEMENT_TYPE_FULL_NAMES[key];
  if (el?.sub_type && el.sub_type !== "3D Layout") return el.sub_type;
  if (el?.type && el.type !== "3D Layout") return el.type;
  if (el?.mark) {
    const parsed = parseElementTypeFromMark(el.mark);
    return parsed.sub_type || parsed.type || prefix;
  }
  return prefix;
};

// Uncasted status helper (elements that need casting/planning)
const isUncastedStatus = (status?: string): boolean => {
  const s = String(status || "Not Started").trim().toLowerCase();
  return !["casted", "demoulded", "yard", "dispatched", "erected", "completed"].includes(s);
};

function matchProjectCode(codeA?: string, codeB?: string): boolean {
  if (!codeA || !codeB) return false;
  const a = codeA.trim().toUpperCase();
  const b = codeB.trim().toUpperCase();
  if (a === b) return true;
  const normA = a.replace(/^PR-?/i, "");
  const normB = b.replace(/^PR-?/i, "");
  return normA.length > 0 && normA === normB;
}

const getElementPlannedDate = (el: any, pending?: Record<string, string | null>): string | null => {
  if (pending && pending[el.id] !== undefined) return pending[el.id];
  if (el.planned_cast_date) return el.planned_cast_date;
  const md = typeof el.mould_data === "string" ? JSON.parse(el.mould_data) : (el.mould_data || {});
  return md.planned_cast_date || null;
};

const RAW_MATERIALS = [
  { id: "Cement", label: "Cement", defaultStock: 10, perM3: 400, uom: "MT", color: "#10b981" },
  { id: "Steel", label: "Steel", defaultStock: 50, perM3: 0, uom: "MT", color: "#3b82f6" },
  { id: "12.5mm_Agg", label: "12.5mm Aggregate", defaultStock: 15, perM3: 500, uom: "MT", color: "#f59e0b" },
  { id: "20mm_Agg", label: "20mm Aggregate", defaultStock: 25, perM3: 700, uom: "MT", color: "#8b5cf6" },
  { id: "Admixture", label: "Admixture", defaultStock: 1, perM3: 5, uom: "Ltrs", color: "#ef4444" },
  { id: "Flyash", label: "Flyash", defaultStock: 5, perM3: 50, uom: "MT", color: "#6366f1" },
  { id: "Metal_Sand", label: "Metal Sand", defaultStock: 30, perM3: 800, uom: "MT", color: "#14b8a6" }
];

const MATERIAL_PALETTE = [
  "#10b981", "#3b82f6", "#f59e0b", "#8b5cf6", "#ef4444",
  "#6366f1", "#14b8a6", "#ec4899", "#0ea5e9", "#84cc16"
];

type SimulationMaterial = {
  id: string;
  label: string;
  uom: string;
  perM3: number;
  mixKey: string | null;
  steelKey: string | null;
  category: string;
  minLevel: number;
  color: string;
  raw?: InventoryRawMaterial;
};

const getConcreteMixPerM3 = (mat: Pick<InventoryRawMaterial, "material_name" | "mix_key" | "aliases">): number => {
  const key = (mat.mix_key || "").toLowerCase();
  const name = (mat.material_name || "").toLowerCase();
  const aliases = (mat.aliases || []).join(" ").toLowerCase();
  const text = `${key} ${name} ${aliases}`;

  if (text.includes("cement") || key === "cement") return 400;
  if (text.includes("12.5mm") || text.includes("12mm_agg") || text.includes("12.5_agg")) return 500;
  if (text.includes("20mm") || text.includes("20mm_agg") || text.includes("20_agg")) return 700;
  if (text.includes("admixture")) return 5;
  if (text.includes("flyash") || text.includes("fly ash")) return 50;
  if (text.includes("metal sand") || text.includes("m sand") || text.includes("m-sand") || text.includes("metal_sand")) return 800;
  return 0;
};

const isLiquidOrKgUnit = (uom: string): boolean => {
  const u = (uom || "").trim().toLowerCase();
  return u === "ltrs" || u === "ltr" || u === "l" || u === "liter" || u === "liters" || u === "kg" || u === "kgs";
};

type ProductionPlanRecord = {
  id: string;
  plan_code: string;
  revision: number;
  plan_id: string;
  location_name: string;
  project_codes: string[];
  start_date: string | null;
  end_date: string | null;
  total_elements: number;
  status: string;
  created_at: string;
  updated_at: string;
};

type ProductionPlanItemRecord = {
  id: string;
  plan_uuid: string;
  element_id: string;
  project_code: string;
  planned_cast_date: string;
  created_at: string;
};

function Page() {
  const qc = useQueryClient();
  const [startingStocks, setStartingStocks] = useState<Record<string, number>>(
    RAW_MATERIALS.reduce((acc, m) => ({ ...acc, [m.id]: m.defaultStock }), {})
  );
  const [selectedStockLocations, setSelectedStockLocations] = useState<string[]>([]);
  const [matrixLocation, setMatrixLocation] = useState<string>("");
  const [locationPopoverOpen, setLocationPopoverOpen] = useState(false);
  const [planPopoverOpen, setPlanPopoverOpen] = useState(false);
  const [zonePopoverOpen, setZonePopoverOpen] = useState(false);
  const [floorPopoverOpen, setFloorPopoverOpen] = useState(false);
  const [typePopoverOpen, setTypePopoverOpen] = useState(false);
  const [pendingPlan, setPendingPlan] = useState<Record<string, string | null>>({});
  const [isSaving, setIsSaving] = useState(false);
  const [simulationView, setSimulationView] = useState<"chart" | "table">("table");
  const [editingPlan, setEditingPlan] = useState<ProductionPlanRecord | null>(null);
  const [viewingPlan, setViewingPlan] = useState<ProductionPlanRecord | null>(null);
  const [selectedPlanUuid, setSelectedPlanUuid] = useState<string>("");
  const [matrixDaysCount, setMatrixDaysCount] = useState<number>(45);
  const [deleteBatchTarget, setDeleteBatchTarget] = useState<{ plan: ProductionPlanRecord; projectCode: string } | null>(null);
  const [isDeletingBatch, setIsDeletingBatch] = useState(false);

  // Filters State
  const [selectedProject, setSelectedProject] = useState<string>("");
  const [selectedReportProjects, setSelectedReportProjects] = useState<string[]>([]);
  const [projectPopoverOpen, setProjectPopoverOpen] = useState(false);
  const [selectedZone, setSelectedZone] = useState<string>("All");
  const [selectedFloor, setSelectedFloor] = useState<string>("All");
  const [selectedType, setSelectedType] = useState<string>("All");
  const [expandedNodes, setExpandedNodes] = useState<Record<string, boolean>>({});
  const [expandedReportProjects, setExpandedReportProjects] = useState<Record<string, boolean>>({});
  const [expandedMoreElements, setExpandedMoreElements] = useState<Record<string, boolean>>({});
  const [isReportOpen, setIsReportOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<string>("matrix");
  const [isMasterPlanCreated, setIsMasterPlanCreated] = useState<boolean>(false);


  const toggleNode = (nodeId: string) => {
    setExpandedNodes(prev => ({ ...prev, [nodeId]: !prev[nodeId] }));
  };

  const today = new Date();
  const todayStr = format(today, "yyyy-MM-dd");
  const dateColumns = Array.from({ length: 20 }).map((_, i) => addDays(today, i));

  // Previous Planned Date Range (default: last 20 days before today)
  const [prevFromDate, setPrevFromDate] = useState<string>(() => format(subDays(new Date(), 20), "yyyy-MM-dd"));
  const [prevToDate, setPrevToDate] = useState<string>(() => format(subDays(new Date(), 1), "yyyy-MM-dd"));

  const { data: elements = [], isLoading } = useQuery({
    queryKey: ["project_elements_planning"],
    staleTime: 0,
    refetchOnMount: "always",
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("project_elements")
        .select("*")
        .neq("mark", "__LAYOUT_3D__")
        .limit(5000)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data || []).filter((e: any) => e && e.mark !== "__LAYOUT_3D__" && e.type !== "3D Layout");
    },
  });

  const { data: inventoryMaterials = [] } = useQuery({
    queryKey: ["inventory_raw_materials"],
    queryFn: fetchInventoryMaterials,
    staleTime: 3 * 60 * 1000,
  });

  const { data: productionPlans = [] } = useQuery<ProductionPlanRecord[]>({
    queryKey: ["production_plans"],
    queryFn: async () => {
      try {
        const { data, error } = await (supabase as any)
          .from("production_plans")
          .select("*")
          .order("created_at", { ascending: true });
        if (error) return [];
        return (data || []) as ProductionPlanRecord[];
      } catch {
        return [];
      }
    },
  });

  const { data: productionPlanItems = [] } = useQuery<ProductionPlanItemRecord[]>({
    queryKey: ["production_plan_items"],
    queryFn: async () => {
      try {
        const { data, error } = await (supabase as any)
          .from("production_plan_items")
          .select("*");
        if (error) return [];
        return (data || []) as ProductionPlanItemRecord[];
      } catch {
        return [];
      }
    },
  });

  const blockedMatrixDates = useMemo(() => {
    const blocked = new Set<string>();
    if (editingPlan || viewingPlan || !selectedProject || !matrixLocation) return blocked;
    const locLower = matrixLocation.trim().toLowerCase();
    const matchingPlanIds = new Set(
      productionPlans
        .filter(
          (p) =>
            p.location_name.trim().toLowerCase() === locLower &&
            (p.project_codes || []).some((c) => matchProjectCode(c, selectedProject))
        )
        .map((p) => p.id)
    );
    productionPlanItems.forEach((item) => {
      if (matchingPlanIds.has(item.plan_uuid) && matchProjectCode(item.project_code, selectedProject)) {
        blocked.add(item.planned_cast_date);
      }
    });
    return blocked;
  }, [editingPlan, viewingPlan, selectedProject, matrixLocation, productionPlans, productionPlanItems]);

  const matrixDateColumns = useMemo(() => {
    const base = Array.from({ length: matrixDaysCount }).map((_, i) => addDays(today, i));
    if (blockedMatrixDates.size === 0) return base;
    return base.filter((d) => !blockedMatrixDates.has(format(d, "yyyy-MM-dd")));
  }, [matrixDaysCount, blockedMatrixDates, todayStr]);

  const selectedPlan = useMemo(
    () => productionPlans.find((p) => p.id === selectedPlanUuid) || null,
    [productionPlans, selectedPlanUuid]
  );

  const savedPlanElementIds = useMemo(() => {
    const ids = new Set<string>();
    productionPlanItems.forEach((item) => {
      if (editingPlan && item.plan_uuid === editingPlan.id) return;
      ids.add(item.element_id);
    });
    return ids;
  }, [productionPlanItems, editingPlan]);

  const activeMatrixPlanInfo = useMemo(() => {
    if (editingPlan) {
      const nextRev = (editingPlan.revision || 1) + 1;
      return {
        isEditing: true,
        planCode: editingPlan.plan_code,
        revision: nextRev,
        planId: `${editingPlan.plan_code}-R${nextRev}`,
        currentPlanId: editingPlan.plan_id,
      };
    }
    if (!selectedProject || !matrixLocation) return null;
    const locClean = matrixLocation.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
    const locPrefix = (locClean.slice(0, 3) || "LOC").padEnd(3, "X");
    const yearMonth = format(today, "yyyy-MM");
    const basePrefix = `${locPrefix}-${yearMonth}-`;
    let maxSeq = 0;
    productionPlans.forEach((p) => {
      if (p.plan_code && p.plan_code.startsWith(basePrefix)) {
        const seqPart = Number(p.plan_code.slice(basePrefix.length));
        if (!isNaN(seqPart) && seqPart > maxSeq) maxSeq = seqPart;
      }
    });
    const nextSeq = String(maxSeq + 1).padStart(3, "0");
    const planCode = `${basePrefix}${nextSeq}`;
    return {
      isEditing: false,
      planCode,
      revision: 1,
      planId: `${planCode}-R1`,
      currentPlanId: `${planCode}-R1`,
    };
  }, [editingPlan, selectedProject, matrixLocation, productionPlans, today]);

  const { data: projectDesignMixList = [] } = useQuery({
    queryKey: ["project_design_mix_planning"],
    queryFn: async () => {
      try {
        const { data, error } = await (supabase as any).from("project_design_mix").select("*");
        if (error) {
          reportLoadError("project design mixes (default mixes are used)", error);
          return [];
        }
        return data || [];
      } catch {
        return [];
      }
    },
    staleTime: 5 * 60 * 1000,
  });

  const { data: locationStocks = [] } = useQuery({
    queryKey: ["inventory_location_stock"],
    queryFn: fetchLocationStocks,
    staleTime: 0,
    refetchOnMount: "always",
  });

  const { data: dbLocations = [] } = useQuery<
    Array<{ id: number; location_code: string; location_name: string; status: string | null }>
  >({
    queryKey: ["locations_master_all"],
    queryFn: async () => {
      try {
        const { data, error } = await (supabase as any)
          .from("locations")
          .select("id, location_code, location_name, status")
          .order("location_name", { ascending: true });
        if (error) return [];
        return (data || []).filter((l: any) => String(l.status || "").toLowerCase() !== "inactive");
      } catch {
        return [];
      }
    },
  });

  const storageLocations = useMemo(() => {
    const locMap = new Map<string, string>();
    dbLocations.forEach((loc) => {
      const name = String(loc.location_name || "").trim();
      if (name && !locMap.has(name.toLowerCase())) locMap.set(name.toLowerCase(), name);
    });
    return Array.from(locMap.values()).sort((a, b) => a.localeCompare(b));
  }, [dbLocations]);

  const simulationMaterials = useMemo<SimulationMaterial[]>(() => {
    const active = (inventoryMaterials || []).filter((m) => m.is_active !== false);
    if (active.length === 0) {
      return RAW_MATERIALS.map((m) => ({
        id: m.id,
        label: m.label,
        uom: m.uom,
        perM3: m.perM3,
        mixKey: m.id,
        steelKey: m.id === "Steel" ? "Steel" : null,
        category: m.id === "Steel" ? "Reinforcement" : "Concrete",
        minLevel: 0,
        color: m.color,
      }));
    }
    return active.map((m, idx) => ({
      id: m.id,
      label: m.material_name,
      uom: m.uom || "MT",
      perM3: getConcreteMixPerM3(m),
      mixKey: m.mix_key || null,
      steelKey: m.steel_key || null,
      category: m.category || "Concrete",
      minLevel: Number(m.min_level) || 0,
      color: MATERIAL_PALETTE[idx % MATERIAL_PALETTE.length],
      raw: m,
    }));
  }, [inventoryMaterials]);

  useEffect(() => {
    if (inventoryMaterials.length === 0) return;
    const nextStocks: Record<string, number> = {};
    simulationMaterials.forEach((sm) => {
      if (sm.raw) {
        if (selectedStockLocations.length === 0 || selectedStockLocations.includes("__ALL__")) {
          nextStocks[sm.id] = getEffectiveMaterialStockAtLocation(sm.raw, locationStocks, "All");
        } else {
          nextStocks[sm.id] = selectedStockLocations.reduce(
            (sum, loc) => sum + getEffectiveMaterialStockAtLocation(sm.raw!, locationStocks, loc),
            0
          );
        }
      } else {
        nextStocks[sm.id] = 0;
      }
    });
    setStartingStocks(nextStocks);
  }, [inventoryMaterials, locationStocks, selectedStockLocations, simulationMaterials]);

  const { data: projectMasterList = [] } = useQuery({
    queryKey: ["project_master_planning_lookup"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("project_master")
        .select("project_code, project_name");
      if (error) return [];
      return data || [];
    },
  });

  const projectMap = useMemo(() => {
    const map: Record<string, string> = {};
    projectMasterList.forEach((p: any) => {
      if (p.project_code) {
        map[p.project_code] = p.project_name || p.project_code;
      }
    });
    return map;
  }, [projectMasterList]);

  const computeSimulationForPlan = (planMap: Record<string, string | null>) => {
    const currentBalances: Record<string, number> = {};
    simulationMaterials.forEach((m) => {
      currentBalances[m.id] = Number(startingStocks[m.id] ?? 0);
    });
    const simDays: any[] = [];
    const primarySteelMat =
      simulationMaterials.find((m) => m.id === "Steel" || m.steelKey === "Steel") ||
      simulationMaterials.find((m) => (m.category || "").toLowerCase() === "reinforcement" || m.label.toLowerCase().includes("steel"));

    const aggregateDemandForElements = (els: any[]) => {
      let concreteVol = 0;
      let fallbackSteelMT = 0;
      const steelDemandByKey: Record<string, number> = {};

      els.forEach((el: any) => {
        concreteVol += getPlannedVolume(el);
        const steelData = typeof el.steel_data === "string" ? JSON.parse(el.steel_data || "{}") : (el.steel_data || {});
        let matchedKeyWeight = false;
        if (steelData?.matValues && typeof steelData.matValues === "object") {
          Object.entries(steelData.matValues).forEach(([k, val]) => {
            const v = Number(val);
            if (!isNaN(v) && v > 0) {
              const req = STEEL_MATERIAL_REQUIREMENTS.find((r: any) => r.id === k);
              const mt = req && req.name.includes("(Tonnes)") ? v : v / 1000;
              steelDemandByKey[k] = (steelDemandByKey[k] || 0) + mt;
              matchedKeyWeight = true;
            }
          });
        }
        if (!matchedKeyWeight) {
          fallbackSteelMT += getPlannedSteel(el);
        }
      });

      const demandMap: Record<string, number> = {};
      simulationMaterials.forEach((mat) => {
        let demand = 0;
        if (mat.perM3 > 0) {
          demand = isLiquidOrKgUnit(mat.uom)
            ? concreteVol * mat.perM3
            : (concreteVol * mat.perM3) / 1000;
        } else if (mat.steelKey && steelDemandByKey[mat.steelKey] !== undefined) {
          const mt = steelDemandByKey[mat.steelKey];
          demand = isLiquidOrKgUnit(mat.uom) ? mt * 1000 : mt;
        } else if (primarySteelMat && mat.id === primarySteelMat.id && fallbackSteelMT > 0) {
          demand = isLiquidOrKgUnit(mat.uom) ? fallbackSteelMT * 1000 : fallbackSteelMT;
        }
        demandMap[mat.id] = demand;
      });

      return { concreteVol, demandMap };
    };

    dateColumns.forEach(d => {
      const dateStr = format(d, "yyyy-MM-dd");

      // Current selected project's planned elements (both saved and newly selected)
      const currentPlannedToday = reportFilteredElements.filter((el: any) => {
        return getElementPlannedDate(el, planMap) === dateStr;
      });

      // Other projects' planned elements (so their consumed stock reduces Open for this project)
      const otherProjectsPlannedToday = selectedProject && selectedProject !== "All"
        ? elements.filter((el: any) => {
          if (!el || el.mark === "__LAYOUT_3D__" || el.type === "3D Layout") return false;
          if (!isUncastedStatus(el.status)) return false;
          if (matchProjectCode(el.project_code, selectedProject)) return false;
          return getElementPlannedDate(el, planMap) === dateStr;
        })
        : (!selectedProject
          ? elements.filter((el: any) => {
            if (!el || el.mark === "__LAYOUT_3D__" || el.type === "3D Layout") return false;
            if (!isUncastedStatus(el.status)) return false;
            return getElementPlannedDate(el, planMap) === dateStr;
          })
          : []);

      const currentAgg = aggregateDemandForElements(currentPlannedToday);
      const otherAgg = aggregateDemandForElements(otherProjectsPlannedToday);

      const dayMats: Record<string, { open: number, demand: number, close: number }> = {};

      simulationMaterials.forEach(mat => {
        const open = (currentBalances[mat.id] ?? 0) - (otherAgg.demandMap[mat.id] ?? 0);
        const demand = currentAgg.demandMap[mat.id] ?? 0;
        const close = open - demand;
        currentBalances[mat.id] = close;
        dayMats[mat.id] = { open, demand, close };
      });

      simDays.push({
        date: dateStr,
        elementsCount: currentPlannedToday.length,
        concreteVol: currentAgg.concreteVol,
        mats: dayMats
      });
    });

    return simDays;
  };

  const togglePlannedDate = (el: any, dateStr: string) => {
    if (viewingPlan) return;
    setPendingPlan(prev => {
      const currentPlannedDate = getElementPlannedDate(el, prev);
      const savedDate = getElementPlannedDate(el);
      const nextDate = currentPlannedDate === dateStr ? null : dateStr;
      const newMap = { ...prev };
      // If deselecting back to saved state OR element's saved date is a historical date (< today), restore saved state
      if (nextDate === savedDate || (nextDate === null && savedDate && savedDate < todayStr)) {
        delete newMap[el.id];
      } else {
        newMap[el.id] = nextDate;
      }
      return newMap;
    });
  };

  const batchAssignDate = (els: any[], dateStr: string) => {
    if (viewingPlan) return;
    setPendingPlan(prev => {
      const allAssigned = els.every((el) => getElementPlannedDate(el, prev) === dateStr);
      const newMap = { ...prev };
      els.forEach((el) => {
        const savedDate = getElementPlannedDate(el);
        const nextDate = allAssigned ? null : dateStr;
        if (nextDate === savedDate || (nextDate === null && savedDate && savedDate < todayStr)) {
          delete newMap[el.id];
        } else {
          newMap[el.id] = nextDate;
        }
      });
      return newMap;
    });
  };

  const handleSavePlan = async () => {
    const keys = Object.keys(pendingPlan);
    if (!editingPlan && keys.length === 0) {
      toast.info("No changes to save.");
      return;
    }
    if (!matrixLocation && !editingPlan) {
      toast.error("Please select a Location before saving the plan.");
      return;
    }
    if (!activeMatrixPlanInfo) {
      toast.error("Please select Project and Location to generate a Plan ID.");
      return;
    }

    // Build final element -> date map for this plan
    const finalPlanMap: Record<string, string> = {};
    const removedIds: string[] = [];
    if (editingPlan) {
      productionPlanItems
        .filter((it) => it.plan_uuid === editingPlan.id)
        .forEach((it) => {
          finalPlanMap[it.element_id] = it.planned_cast_date;
        });
    }
    keys.forEach((id) => {
      const val = pendingPlan[id];
      if (val) {
        finalPlanMap[id] = val;
      } else {
        delete finalPlanMap[id];
        removedIds.push(id);
      }
    });

    const finalElementIds = Object.keys(finalPlanMap);
    if (finalElementIds.length === 0) {
      toast.info("No scheduled elements in this plan.");
      return;
    }

    setIsSaving(true);
    try {
      const projectCodesSet = new Set<string>();
      const datesList: string[] = [];
      const itemRows: Array<{ element_id: string; project_code: string; planned_cast_date: string }> = [];

      finalElementIds.forEach((elId) => {
        const el = elements.find((e: any) => e.id === elId);
        const pCode = el?.project_code || selectedProject || "Unassigned";
        projectCodesSet.add(pCode);
        const dStr = finalPlanMap[elId];
        datesList.push(dStr);
        itemRows.push({
          element_id: elId,
          project_code: pCode,
          planned_cast_date: dStr,
        });
      });

      datesList.sort();
      const startDate = datesList[0] || null;
      const endDate = datesList[datesList.length - 1] || null;
      const projectCodes = Array.from(projectCodesSet).sort();

      let savedPlanUuid = editingPlan?.id || "";

      if (editingPlan) {
        const { error: planErr } = await (supabase as any)
          .from("production_plans")
          .update({
            revision: activeMatrixPlanInfo.revision,
            plan_id: activeMatrixPlanInfo.planId,
            project_codes: projectCodes,
            start_date: startDate,
            end_date: endDate,
            total_elements: itemRows.length,
            updated_at: new Date().toISOString(),
          })
          .eq("id", editingPlan.id);

        if (planErr) throw planErr;

        const { error: delErr } = await (supabase as any)
          .from("production_plan_items")
          .delete()
          .eq("plan_uuid", editingPlan.id);
        if (delErr) throw delErr;
      } else {
        const { data: insertedPlan, error: planErr } = await (supabase as any)
          .from("production_plans")
          .insert({
            plan_code: activeMatrixPlanInfo.planCode,
            revision: 1,
            plan_id: activeMatrixPlanInfo.planId,
            location_name: matrixLocation,
            project_codes: projectCodes,
            start_date: startDate,
            end_date: endDate,
            total_elements: itemRows.length,
            status: "Active",
          })
          .select()
          .single();

        if (planErr) throw planErr;
        savedPlanUuid = insertedPlan.id;
      }

      const { error: itemsErr } = await (supabase as any)
        .from("production_plan_items")
        .insert(itemRows.map((r) => ({ ...r, plan_uuid: savedPlanUuid })));
      if (itemsErr) throw itemsErr;

      // Sync planned_cast_date back to project_elements so existing Production / Daily Report logic works unchanged
      let successCount = 0;
      for (const id of keys) {
        const el = elements.find((e: any) => e.id === id);
        if (!el) continue;
        const dateVal = pendingPlan[id];
        const currentMouldData = typeof el.mould_data === "string" ? JSON.parse(el.mould_data) : (el.mould_data || {});
        const mouldData = {
          ...currentMouldData,
          planned_cast_date: dateVal
        };

        const { error } = await (supabase as any)
          .from("project_elements")
          .update({
            mould_data: mouldData,
            planned_cast_date: dateVal
          })
          .eq("id", id);

        if (!error) successCount++;
      }

      const wasEditing = Boolean(editingPlan);
      toast.success(`Saved ${activeMatrixPlanInfo.planId} (${itemRows.length} elements, ${successCount} updated)`);
      setPendingPlan({});
      setEditingPlan(null);
      qc.invalidateQueries({ queryKey: ["project_elements_planning"] });
      qc.invalidateQueries({ queryKey: ["production_plans"] });
      qc.invalidateQueries({ queryKey: ["production_plan_items"] });
      if (wasEditing) {
        setActiveTab("plans");
      }
    } catch (err: any) {
      toast.error(err?.message || "Failed to save plan. Ensure production_plans tables exist in Supabase.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleProjectBatchAction = async (mode: "delete_project" | "delete_elements") => {
    if (!deleteBatchTarget) return;
    const { plan, projectCode } = deleteBatchTarget;
    setIsDeletingBatch(true);
    try {
      const itemsToRemove = productionPlanItems.filter(
        (it) => it.plan_uuid === plan.id && matchProjectCode(it.project_code, projectCode)
      );
      const remainingItems = productionPlanItems.filter(
        (it) => !(it.plan_uuid === plan.id && matchProjectCode(it.project_code, projectCode))
      );

      // Delete items for this project from production_plan_items
      for (const it of itemsToRemove) {
        await (supabase as any)
          .from("production_plan_items")
          .delete()
          .eq("id", it.id);

        const el = elements.find((e: any) => e.id === it.element_id);
        if (el && isUncastedStatus(el.status)) {
          const currentMouldData = typeof el.mould_data === "string" ? JSON.parse(el.mould_data) : (el.mould_data || {});
          await (supabase as any)
            .from("project_elements")
            .update({
              mould_data: { ...currentMouldData, planned_cast_date: null },
              planned_cast_date: null,
            })
            .eq("id", it.element_id);
        }
      }

      // Clear any pending changes for this project's elements
      setPendingPlan((prev) => {
        const next = { ...prev };
        elements.forEach((el: any) => {
          if (matchProjectCode(el.project_code, projectCode)) {
            delete next[el.id];
          }
        });
        return next;
      });

      const remainingDates = remainingItems.map((it) => it.planned_cast_date).sort();
      const updatedProjectCodes =
        mode === "delete_project"
          ? (plan.project_codes || []).filter((c) => !matchProjectCode(c, projectCode))
          : (plan.project_codes || []);

      const { data: updatedPlan, error: updErr } = await (supabase as any)
        .from("production_plans")
        .update({
          project_codes: updatedProjectCodes,
          total_elements: remainingItems.length,
          start_date: remainingDates[0] || null,
          end_date: remainingDates[remainingDates.length - 1] || null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", plan.id)
        .select()
        .single();

      if (updErr) throw updErr;

      if (updatedPlan) {
        setEditingPlan(updatedPlan as ProductionPlanRecord);
      }
      if (mode === "delete_project" && matchProjectCode(selectedProject, projectCode)) {
        setSelectedProject(updatedProjectCodes[0] || "");
      }

      toast.success(
        mode === "delete_project"
          ? `Removed project ${projectCode} from ${plan.plan_id}`
          : `Cleared all scheduled elements for ${projectCode} in ${plan.plan_id}`
      );
      setDeleteBatchTarget(null);
      qc.invalidateQueries({ queryKey: ["project_elements_planning"] });
      qc.invalidateQueries({ queryKey: ["production_plans"] });
      qc.invalidateQueries({ queryKey: ["production_plan_items"] });
    } catch (err: any) {
      toast.error(err?.message || "Failed to update project in plan.");
    } finally {
      setIsDeletingBatch(false);
    }
  };

  const handleDeletePlan = async (plan: ProductionPlanRecord) => {
    if (!window.confirm(`Delete plan ${plan.plan_id}? Its uncasted elements will return to the Planning Matrix.`)) {
      return;
    }
    try {
      const itemsToClear = productionPlanItems.filter((it) => it.plan_uuid === plan.id);
      const { error } = await (supabase as any)
        .from("production_plans")
        .delete()
        .eq("id", plan.id);
      if (error) throw error;

      // Clear planned_cast_date for uncasted elements that belonged to this plan
      for (const it of itemsToClear) {
        const el = elements.find((e: any) => e.id === it.element_id);
        if (!el || !isUncastedStatus(el.status)) continue;
        const currentMouldData = typeof el.mould_data === "string" ? JSON.parse(el.mould_data) : (el.mould_data || {});
        const mouldData = { ...currentMouldData, planned_cast_date: null };
        await (supabase as any)
          .from("project_elements")
          .update({ mould_data: mouldData, planned_cast_date: null })
          .eq("id", it.element_id);
      }

      if (selectedPlanUuid === plan.id) setSelectedPlanUuid("");
      if (editingPlan?.id === plan.id) {
        setEditingPlan(null);
        setPendingPlan({});
      }
      toast.success(`Deleted plan ${plan.plan_id}`);
      qc.invalidateQueries({ queryKey: ["project_elements_planning"] });
      qc.invalidateQueries({ queryKey: ["production_plans"] });
      qc.invalidateQueries({ queryKey: ["production_plan_items"] });
    } catch (err: any) {
      toast.error(err?.message || "Failed to delete plan.");
    }
  };

  const handleExportCSV = async (planOverride?: ProductionPlanRecord | null) => {
    const activePlanForExport = planOverride !== undefined ? planOverride : (viewingPlan || editingPlan || selectedPlan);
    const planItemIds = activePlanForExport
      ? new Set(
          productionPlanItems
            .filter((it) => it.plan_uuid === activePlanForExport.id)
            .map((it) => it.element_id)
        )
      : null;

    const sourceElements = planItemIds
      ? elements.filter((el: any) => planItemIds.has(el.id))
      : reportFilteredElements.length > 0
      ? reportFilteredElements
      : elements;

    const exportDateCols = (() => {
      if (activePlanForExport?.start_date && activePlanForExport?.end_date) {
        const s = parseISO(activePlanForExport.start_date);
        const e = parseISO(activePlanForExport.end_date);
        if (isValid(s) && isValid(e) && s <= e) {
          return eachDayOfInterval({ start: s, end: e });
        }
      }
      return dateColumns;
    })();

    const projectCodesToExport = (() => {
      if (activePlanForExport?.project_codes && activePlanForExport.project_codes.length > 0) {
        return activePlanForExport.project_codes;
      }
      const set = new Set<string>();
      sourceElements.forEach((el: any) => {
        if (el.project_code) set.add(el.project_code);
      });
      return set.size > 0 ? Array.from(set).sort() : ["ALL"];
    })();

    const workbook = new ExcelJS.Workbook();
    const usedSheetNames = new Set<string>();
    const makeSafeSheetName = (raw: string) => {
      const cleaned = raw.replace(/[\\/?*[\]:]/g, "-").trim() || "Sheet";
      let candidate = cleaned.slice(0, 31);
      let idx = 2;
      while (usedSheetNames.has(candidate.toLowerCase())) {
        const suffix = `_${idx++}`;
        candidate = `${cleaned.slice(0, 31 - suffix.length)}${suffix}`;
      }
      usedSheetNames.add(candidate.toLowerCase());
      return candidate;
    };

    const styleBorderAll = {
      top: { style: "thin" as const, color: { argb: "FFE2E8F0" } },
      bottom: { style: "thin" as const, color: { argb: "FFE2E8F0" } },
      left: { style: "thin" as const, color: { argb: "FFE2E8F0" } },
      right: { style: "thin" as const, color: { argb: "FFE2E8F0" } },
    };
    const headerBorder = {
      top: { style: "thin" as const, color: { argb: "FFCBD5E1" } },
      bottom: { style: "thin" as const, color: { argb: "FFCBD5E1" } },
      left: { style: "thin" as const, color: { argb: "FFCBD5E1" } },
      right: { style: "thin" as const, color: { argb: "FFCBD5E1" } },
    };

    const todayLabel = format(new Date(), "yyyy-MM-dd");
    const shortDateLabel = format(new Date(), "dd-MM-yy");
    const planLabel = activePlanForExport?.plan_id || "Production_Plan";
    const locationLabel =
      activePlanForExport?.location_name ||
      matrixLocation ||
      (selectedStockLocations.length > 0 ? selectedStockLocations.join(", ") : "-");

    projectCodesToExport.forEach((projCode) => {
      const projElements =
        projCode === "ALL"
          ? sourceElements
          : sourceElements.filter((el: any) => matchProjectCode(el.project_code, projCode));
      const projTitle = projectMap[projCode] ? `${projCode} — ${projectMap[projCode]}` : projCode;

      // 1) Planning Matrix Sheet (no Zone / Floor rows, grouped by Full Type - Floor)
      const matrixSheetName = makeSafeSheetName(
        projectCodesToExport.length === 1
          ? `${planLabel}_${shortDateLabel}`
          : `${projCode}_${planLabel}`
      );
      const wsMatrix = workbook.addWorksheet(matrixSheetName);

      const dateHeaders = exportDateCols.map((d) => format(d, "d-MMM"));
      const dateStrs = exportDateCols.map((d) => format(d, "yyyy-MM-dd"));
      const totalMatrixCols = 2 + dateStrs.length; // Date col + date columns + Total col

      // Info Banner Row
      wsMatrix.mergeCells(1, 1, 1, totalMatrixCols);
      const mInfoCell = wsMatrix.getCell(1, 1);
      mInfoCell.value = `${projTitle} — Production Plan (${planLabel} | ${locationLabel} | ${todayLabel})`;
      mInfoCell.font = { bold: true, size: 11 };
      mInfoCell.alignment = { horizontal: "center", vertical: "middle" };
      mInfoCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE2E8F0" } };
      wsMatrix.getRow(1).height = 24;

      // Table Header Row: Date | <Date 1> | ... | Total
      const mHeaderRow = wsMatrix.addRow(["Date", ...dateHeaders, "Total"]);
      mHeaderRow.height = 24;
      mHeaderRow.eachCell((cell, colNum) => {
        cell.font = { bold: true, size: 11 };
        cell.alignment = { horizontal: "center", vertical: "middle" };
        cell.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: colNum >= 2 ? "FFE8F2E6" : "FFF1F5F9" },
        };
        cell.border = headerBorder;
      });

      // Group elements by Full Type Name (e.g. Precast Wall, Cladding Wall, Solid Slab, Precast Beam, Staircase)
      const typeGroups: Record<string, any[]> = {};
      projElements.forEach((el: any) => {
        const fullType = getFullElementTypeName(getElementTypePrefix(el), el);
        if (!typeGroups[fullType]) typeGroups[fullType] = [];
        typeGroups[fullType].push(el);
      });

      const grandTotalsByDate: Record<string, number> = {};
      dateStrs.forEach((ds) => { grandTotalsByDate[ds] = 0; });
      let overallGrandTotal = 0;

      Object.entries(typeGroups)
        .sort(([a], [b]) => a.localeCompare(b))
        .forEach(([typeLabel, groupEls]) => {
          // Bucket elements by date column
          const elsByDate: Record<string, any[]> = {};
          dateStrs.forEach((ds) => { elsByDate[ds] = []; });
          groupEls
            .slice()
            .sort((a: any, b: any) => (a.mark || "").localeCompare(b.mark || "", undefined, { numeric: true }))
            .forEach((el: any) => {
              const pd = getElementPlannedDate(el, pendingPlan);
              if (pd && elsByDate[pd]) {
                elsByDate[pd].push(el);
              }
            });

          const maxStack = Math.max(1, ...dateStrs.map((ds) => elsByDate[ds].length));
          const typeTotalCount = dateStrs.reduce((sum, ds) => sum + elsByDate[ds].length, 0);
          overallGrandTotal += typeTotalCount;

          const startBlockRow = wsMatrix.rowCount + 1;

          for (let rIdx = 0; rIdx < maxStack; rIdx++) {
            const rowValues = [
              rIdx === 0 ? typeLabel : "",
              ...dateStrs.map((ds) => elsByDate[ds][rIdx]?.mark || ""),
              rIdx === 0 ? typeTotalCount : "",
            ];
            const addedRow = wsMatrix.addRow(rowValues);
            addedRow.height = 20;
            addedRow.eachCell((cell, colNumber) => {
              cell.alignment = { horizontal: "center", vertical: "middle" };
              cell.border = styleBorderAll;
              if (colNumber === 1 || colNumber === totalMatrixCols) {
                cell.font = { bold: true, size: 10 };
              } else if (colNumber >= 2 && colNumber < totalMatrixCols) {
                const elObj = elsByDate[dateStrs[colNumber - 2]]?.[rIdx];
                if (elObj && !isUncastedStatus(elObj.status)) {
                  cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFEF3C7" } };
                  cell.font = { bold: true, size: 10, color: { argb: "FFB45309" } };
                }
              }
            });
          }

          const endBlockRow = wsMatrix.rowCount;
          if (endBlockRow > startBlockRow) {
            wsMatrix.mergeCells(startBlockRow, 1, endBlockRow, 1);
            wsMatrix.mergeCells(startBlockRow, totalMatrixCols, endBlockRow, totalMatrixCols);
          }

          // Total Planned sub-row for this Type
          const typeDailyCounts = dateStrs.map((ds) => {
            const cnt = elsByDate[ds].length;
            grandTotalsByDate[ds] = (grandTotalsByDate[ds] || 0) + cnt;
            return cnt > 0 ? cnt : "-";
          });
          const tpRow = wsMatrix.addRow(["Total Planned", ...typeDailyCounts, ""]);
          tpRow.height = 20;
          tpRow.eachCell((cell) => {
            cell.font = { bold: true, size: 10 };
            cell.alignment = { horizontal: "center", vertical: "middle" };
            cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF8FAFC" } };
            cell.border = headerBorder;
          });
        });

      // Grand Total Planned Row
      const gtRow = wsMatrix.addRow([
        "Grand Total Planned",
        ...dateStrs.map((ds) => (grandTotalsByDate[ds] > 0 ? grandTotalsByDate[ds] : "-")),
        overallGrandTotal,
      ]);
      gtRow.height = 22;
      gtRow.eachCell((cell) => {
        cell.font = { bold: true, size: 11 };
        cell.alignment = { horizontal: "center", vertical: "middle" };
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEFF6FF" } };
        cell.border = headerBorder;
      });

      wsMatrix.columns.forEach((col, i) => {
        let maxLen = i === 0 ? 18 : i === totalMatrixCols - 1 ? 10 : 14;
        col.eachCell?.({ includeEmpty: true }, (cell, rowNum) => {
          if (rowNum === 1) return; // skip merged banner width
          const len = String(cell.value ?? "").length;
          if (len > maxLen) maxLen = len;
        });
        col.width = Math.max(maxLen + 4, 10);
      });

      // 2) Visual Simulation Sheet (for this project)
      const simData = buildPlanForDateColumns(
        exportDateCols,
        projCode === "ALL" ? ["__ALL__"] : [projCode],
        activePlanForExport || null
      );
      const simSheetName = makeSafeSheetName(
        projectCodesToExport.length === 1
          ? `Sim_${planLabel}_${shortDateLabel}`
          : `Sim_${projCode}_${planLabel}`
      );
      const wsSim = workbook.addWorksheet(simSheetName);
      const simDateHeaders = simData.days.map((d) => `${d.dayNum} ${format(parseISO(d.date), "MMM")} (${d.weekday})`);
      const totalSimCols = 3 + simData.days.length;

      wsSim.mergeCells(1, 1, 1, totalSimCols);
      const sInfoCell = wsSim.getCell(1, 1);
      sInfoCell.value = `Visual Simulation  |  Plan ID: ${planLabel}  |  Location: ${locationLabel}  |  Project: ${projTitle}`;
      sInfoCell.font = { bold: true, size: 11 };
      sInfoCell.alignment = { horizontal: "center", vertical: "middle" };
      sInfoCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE2E8F0" } };
      wsSim.getRow(1).height = 24;

      const sHeaderRow = wsSim.addRow(["Material", "Line", "Period total", ...simDateHeaders]);
      sHeaderRow.height = 22;
      sHeaderRow.eachCell((cell) => {
        cell.font = { bold: true, size: 11 };
        cell.alignment = { horizontal: "center", vertical: "middle" };
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1F5F9" } };
        cell.border = headerBorder;
      });

      const castHdr = wsSim.addRow([projCode === "ALL" ? "ALL PROJECTS" : projCode, "Casting plan", "", ...simData.days.map(() => "")]);
      castHdr.height = 20;
      castHdr.eachCell((cell) => {
        cell.font = { bold: true, size: 10 };
        cell.alignment = { horizontal: "center", vertical: "middle" };
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF1F5F9" } };
        cell.border = styleBorderAll;
      });

      const elPlannedRow = wsSim.addRow([
        "",
        "Elements planned",
        simData.totalElements,
        ...simData.days.map((d) => (d.elementsCount > 0 ? d.elementsCount : "")),
      ]);
      elPlannedRow.height = 20;
      elPlannedRow.eachCell((cell) => {
        cell.alignment = { horizontal: "center", vertical: "middle" };
        cell.border = styleBorderAll;
      });

      const concRow = wsSim.addRow([
        "",
        "Concrete (m³)",
        Number(simData.totalVol.toFixed(2)),
        ...simData.days.map((d) => (d.concreteVol > 0 ? Number(d.concreteVol.toFixed(2)) : "")),
      ]);
      concRow.height = 20;
      concRow.eachCell((cell) => {
        cell.alignment = { horizontal: "center", vertical: "middle" };
        cell.border = styleBorderAll;
      });

      simData.usedMaterials.forEach((mat) => {
        const sum = simData.materialSummaries[mat.id];
        const statusText =
          sum.status === "short"
            ? `SHORT ${sum.shortfall.toFixed(2)} ${mat.uom}${sum.runsOutDate ? ` · out ${format(new Date(sum.runsOutDate), "d MMM")}` : ""}`
            : sum.status === "low"
            ? "Low stock"
            : "OK";

        const matHdrRow = wsSim.addRow([
          `${mat.label} (${mat.uom})`,
          statusText,
          "",
          ...simData.days.map((d) => (sum.runsOutDate === d.date ? "OUT" : "")),
        ]);
        matHdrRow.height = 20;
        matHdrRow.eachCell((cell) => {
          cell.font = { bold: true, size: 10 };
          cell.alignment = { horizontal: "center", vertical: "middle" };
          cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFECFDF5" } };
          cell.border = styleBorderAll;
        });

        const openRow = wsSim.addRow([
          "",
          "Opening stock",
          Number(sum.openingDay1.toFixed(2)),
          ...simData.days.map((d) => Number((d.mats[mat.id]?.open ?? 0).toFixed(2))),
        ]);
        openRow.height = 20;
        openRow.eachCell((cell) => {
          cell.alignment = { horizontal: "center", vertical: "middle" };
          cell.border = styleBorderAll;
        });

        simData.projects.forEach((p) => {
          const pPeriodDem = simData.days.reduce(
            (acc, d) => acc + (d.byProject[p.projectCode]?.demandByMat[mat.id] ?? 0),
            0
          );
          const pDemRow = wsSim.addRow([
            "",
            `Demand · ${p.projectCode}`,
            pPeriodDem > 0 ? Number(pPeriodDem.toFixed(2)) : "-",
            ...simData.days.map((d) => {
              const v = d.byProject[p.projectCode]?.demandByMat[mat.id] ?? 0;
              return v > 0 ? Number(v.toFixed(2)) : "";
            }),
          ]);
          pDemRow.height = 20;
          pDemRow.eachCell((cell) => {
            cell.alignment = { horizontal: "center", vertical: "middle" };
            cell.border = styleBorderAll;
          });
        });

        const totDemRow = wsSim.addRow([
          "",
          "Total demand",
          Number(sum.periodTotalDemand.toFixed(2)),
          ...simData.days.map((d) => {
            const v = d.mats[mat.id]?.demand ?? 0;
            return v > 0 ? Number(v.toFixed(2)) : "";
          }),
        ]);
        totDemRow.height = 20;
        totDemRow.eachCell((cell) => {
          cell.font = { bold: true, size: 10 };
          cell.alignment = { horizontal: "center", vertical: "middle" };
          cell.border = styleBorderAll;
        });

        const closeRow = wsSim.addRow([
          "",
          "Closing stock",
          Number(sum.periodClosing.toFixed(2)),
          ...simData.days.map((d) => Number((d.mats[mat.id]?.close ?? 0).toFixed(2))),
        ]);
        closeRow.height = 20;
        closeRow.eachCell((cell, colNum) => {
          cell.font = { bold: true, size: 10 };
          cell.alignment = { horizontal: "center", vertical: "middle" };
          cell.border = styleBorderAll;
          if (colNum >= 3) {
            const val = Number(cell.value ?? 0);
            if (val < 0) {
              cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFEE2E2" } };
              cell.font = { bold: true, size: 10, color: { argb: "FFB91C1C" } };
            } else if (mat.minLevel > 0 && val <= mat.minLevel) {
              cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFEF3C7" } };
              cell.font = { bold: true, size: 10, color: { argb: "FFB45309" } };
            }
          }
        });
      });

      wsSim.columns.forEach((col, i) => {
        let maxLen = i === 0 ? 24 : i === 1 ? 22 : 12;
        col.eachCell?.({ includeEmpty: true }, (cell, rowNum) => {
          if (rowNum === 1) return;
          const len = String(cell.value ?? "").length;
          if (len > maxLen) maxLen = len;
        });
        col.width = Math.max(maxLen + 4, 10);
      });
    });

    const buffer = await workbook.xlsx.writeBuffer();
    const blob = new Blob([buffer], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = activePlanForExport
      ? `${activePlanForExport.plan_id}_${todayLabel}.xlsx`
      : `Production_Plan_${todayLabel}.xlsx`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const { uniqueZones, uniqueFloors, uniqueTypes, uniqueProjects } = useMemo(() => {
    const zones = new Set<string>();
    const floors = new Set<string>();
    const types = new Set<string>();
    const projects = new Set<string>();
    elements.forEach((el: any) => {
      if (!el || el.mark === "__LAYOUT_3D__" || el.type === "3D Layout") return;
      if (isUncastedStatus(el.status)) {
        zones.add(el.zone || "Unassigned Zone");
        floors.add(getElementFloor(el));
        types.add(getElementTypePrefix(el));
      }
      if (el.project_code) projects.add(el.project_code);
    });
    projectMasterList.forEach((p: any) => {
      if (p.project_code) projects.add(p.project_code);
    });
    return {
      uniqueZones: Array.from(zones).sort(),
      uniqueFloors: Array.from(floors).sort((a, b) => floorOrderWeight(a) - floorOrderWeight(b)),
      uniqueTypes: Array.from(types).sort(),
      uniqueProjects: Array.from(projects).sort()
    };
  }, [elements, projectMasterList]);

  const reportFilteredElements = useMemo(() => {
    if (!selectedProject) return [];
    return elements.filter((el: any) => {
      if (!el || el.mark === "__LAYOUT_3D__" || el.type === "3D Layout") return false;
      const zone = el.zone || "Unassigned Zone";
      const floor = getElementFloor(el);
      const typePrefix = getElementTypePrefix(el);
      if (selectedProject !== "All" && !matchProjectCode(el.project_code, selectedProject)) return false;
      if (selectedZone !== "All" && zone !== selectedZone) return false;
      if (selectedFloor !== "All" && floor !== selectedFloor) return false;
      if (selectedType !== "All" && typePrefix !== selectedType && el.type !== selectedType) return false;
      return true;
    });
  }, [elements, selectedZone, selectedFloor, selectedType, selectedProject]);

  const matrixFilteredElements = useMemo(() => {
    if (viewingPlan) {
      const viewIds = new Set(
        productionPlanItems
          .filter((it) => it.plan_uuid === viewingPlan.id)
          .map((it) => it.element_id)
      );
      return reportFilteredElements.filter((el: any) => viewIds.has(el.id));
    }
    if (!selectedProject || (!matrixLocation && !editingPlan)) return [];
    return reportFilteredElements.filter((el: any) => {
      if (!isUncastedStatus(el.status)) return false;
      if (savedPlanElementIds.has(el.id)) return false;
      return true;
    });
  }, [reportFilteredElements, selectedProject, matrixLocation, editingPlan, viewingPlan, productionPlanItems, savedPlanElementIds]);

  const groupedElements = useMemo(() => {
    const groups: Record<string, Record<string, Record<string, any[]>>> = {};
    matrixFilteredElements.forEach((el: any) => {
      const zone = el.zone || "Unassigned Zone";
      const floor = getElementFloor(el);
      const typeGroup = getFloorTypeGroup(el, floor);

      if (!groups[zone]) groups[zone] = {};
      if (!groups[zone][floor]) groups[zone][floor] = {};
      if (!groups[zone][floor][typeGroup]) groups[zone][floor][typeGroup] = [];

      groups[zone][floor][typeGroup].push(el);
    });
    return groups;
  }, [matrixFilteredElements]);

  const plannedReportElements = useMemo(() => {
    const startStr = dateColumns.length > 0 ? format(dateColumns[0], "yyyy-MM-dd") : todayStr;
    const endStr = dateColumns.length > 0 ? format(dateColumns[dateColumns.length - 1], "yyyy-MM-dd") : todayStr;
    return reportFilteredElements
      .filter((el: any) => {
        const plannedDate = getElementPlannedDate(el, pendingPlan);
        return Boolean(plannedDate && plannedDate >= startStr && plannedDate <= endStr);
      })
      .sort((a: any, b: any) => (a.mark || "").localeCompare(b.mark || "", undefined, { numeric: true }));
  }, [reportFilteredElements, pendingPlan, dateColumns, todayStr]);

  const dailyTotals = useMemo(() => {
    const totals: Record<string, number> = {};
    matrixDateColumns.forEach(d => {
      const dateStr = format(d, "yyyy-MM-dd");
      totals[dateStr] = matrixFilteredElements.filter((el: any) => {
        const plannedDate = getElementPlannedDate(el, pendingPlan);
        return plannedDate === dateStr;
      }).length;
    });
    return totals;
  }, [matrixFilteredElements, pendingPlan, matrixDateColumns]);

  const totalPlannedElements = Object.values(dailyTotals).reduce((a, b) => a + b, 0);
  const pendingChangesCount = Object.keys(pendingPlan).length;

  const previousDateColumns = useMemo(() => {
    const start = parseISO(prevFromDate);
    const end = parseISO(prevToDate);
    if (!isValid(start) || !isValid(end) || start > end) return [];
    const days = eachDayOfInterval({ start, end });
    return days.slice(0, 90);
  }, [prevFromDate, prevToDate]);

  const previousPlannedElements = useMemo(() => {
    if (!prevFromDate || !prevToDate) return [];
    const base = selectedProject
      ? reportFilteredElements
      : elements.filter((el: any) => {
          if (!el || el.mark === "__LAYOUT_3D__" || el.type === "3D Layout") return false;
          const zone = el.zone || "Unassigned Zone";
          const floor = getElementFloor(el);
          const typePrefix = getElementTypePrefix(el);
          if (selectedZone !== "All" && zone !== selectedZone) return false;
          if (selectedFloor !== "All" && floor !== selectedFloor) return false;
          if (selectedType !== "All" && typePrefix !== selectedType && el.type !== selectedType) return false;
          return true;
        });
    return base
      .filter((el: any) => {
        const plannedDate = getElementPlannedDate(el, pendingPlan);
        return Boolean(plannedDate && plannedDate >= prevFromDate && plannedDate <= prevToDate);
      })
      .sort((a: any, b: any) => (a.mark || "").localeCompare(b.mark || "", undefined, { numeric: true }));
  }, [elements, reportFilteredElements, selectedProject, selectedZone, selectedFloor, selectedType, pendingPlan, prevFromDate, prevToDate]);

  const previousDailyTotals = useMemo(() => {
    const totals: Record<string, number> = {};
    previousDateColumns.forEach(d => {
      const dateStr = format(d, "yyyy-MM-dd");
      totals[dateStr] = previousPlannedElements.filter((el: any) => {
        return getElementPlannedDate(el, pendingPlan) === dateStr;
      }).length;
    });
    return totals;
  }, [previousPlannedElements, pendingPlan, previousDateColumns]);

  const previousTotalPlanned = Object.values(previousDailyTotals).reduce((a, b) => a + b, 0);

  const buildMonthGroups = (cols: Date[]) => {
    const groups: Array<{ label: string; count: number }> = [];
    cols.forEach((d) => {
      const label = format(d, "MMM yyyy");
      if (groups.length > 0 && groups[groups.length - 1].label === label) {
        groups[groups.length - 1].count += 1;
      } else {
        groups.push({ label, count: 1 });
      }
    });
    return groups;
  };

  const dateMonthGroups = useMemo(() => buildMonthGroups(dateColumns), [dateColumns]);
  const previousDateMonthGroups = useMemo(() => buildMonthGroups(previousDateColumns), [previousDateColumns]);

  const buildPlanForDateColumns = (cols: Date[], projFilters: string[], overridePlan?: ProductionPlanRecord | null) => {
    const activePlanRef = overridePlan !== undefined ? overridePlan : selectedPlan;
    const primarySteelMat =
      simulationMaterials.find((m) => m.id === "Steel" || m.steelKey === "Steel") ||
      simulationMaterials.find((m) => (m.category || "").toLowerCase() === "reinforcement" || m.label.toLowerCase().includes("steel"));

    const computeAggForElements = (els: any[]) => {
      let concreteVol = 0;
      const demandByMat: Record<string, number> = {};

      if (inventoryMaterials.length > 0) {
        els.forEach((el: any) => {
          const req = computeElementRawMaterialRequirements(el, inventoryMaterials, projectDesignMixList);
          concreteVol += req.concreteVol > 0 ? req.concreteVol : getPlannedVolume(el);
          req.lines.forEach((line) => {
            demandByMat[line.material.id] = (demandByMat[line.material.id] || 0) + line.quantity;
          });
        });
        return { concreteVol, demandByMat };
      }

      let fallbackSteelMT = 0;
      const steelDemandByKey: Record<string, number> = {};

      els.forEach((el: any) => {
        concreteVol += getPlannedVolume(el);
        const steelData = typeof el.steel_data === "string" ? JSON.parse(el.steel_data || "{}") : (el.steel_data || {});
        let matchedKeyWeight = false;
        if (steelData?.matValues && typeof steelData.matValues === "object") {
          Object.entries(steelData.matValues).forEach(([k, val]) => {
            const v = Number(val);
            if (!isNaN(v) && v > 0) {
              const req = STEEL_MATERIAL_REQUIREMENTS.find((r: any) => r.id === k);
              const mt = req && req.name.includes("(Tonnes)") ? v : v / 1000;
              steelDemandByKey[k] = (steelDemandByKey[k] || 0) + mt;
              matchedKeyWeight = true;
            }
          });
        }
        if (!matchedKeyWeight) {
          fallbackSteelMT += getPlannedSteel(el);
        }
      });

      simulationMaterials.forEach((mat) => {
        let demand = 0;
        if (mat.perM3 > 0) {
          demand = isLiquidOrKgUnit(mat.uom) ? concreteVol * mat.perM3 : (concreteVol * mat.perM3) / 1000;
        } else if (mat.steelKey && steelDemandByKey[mat.steelKey] !== undefined) {
          const mt = steelDemandByKey[mat.steelKey];
          demand = isLiquidOrKgUnit(mat.uom) ? mt * 1000 : mt;
        } else if (primarySteelMat && mat.id === primarySteelMat.id && fallbackSteelMT > 0) {
          demand = isLiquidOrKgUnit(mat.uom) ? fallbackSteelMT * 1000 : fallbackSteelMT;
        }
        demandByMat[mat.id] = demand;
      });
      return { concreteVol, demandByMat };
    };

    // Cascading carry-forward: if a Plan is selected, deduct uncasted demand from earlier plans at the same location
    let selectedPlanElementIds: Set<string> | null = null;
    let priorPlansDemand: Record<string, number> = {};
    if (activePlanRef) {
      selectedPlanElementIds = new Set(
        productionPlanItems
          .filter((it) => it.plan_uuid === activePlanRef.id)
          .map((it) => it.element_id)
      );
      const sameLocPlans = productionPlans.filter(
        (p) => p.location_name.trim().toLowerCase() === activePlanRef.location_name.trim().toLowerCase()
      );
      const selIdx = sameLocPlans.findIndex((p) => p.id === activePlanRef.id);
      if (selIdx > 0) {
        const earlierPlanUuids = new Set(sameLocPlans.slice(0, selIdx).map((p) => p.id));
        const earlierElementIds = new Set(
          productionPlanItems
            .filter((it) => earlierPlanUuids.has(it.plan_uuid))
            .map((it) => it.element_id)
        );
        const earlierUncastedElements = elements.filter(
          (el: any) => earlierElementIds.has(el.id) && isUncastedStatus(el.status)
        );
        priorPlansDemand = computeAggForElements(earlierUncastedElements).demandByMat;
      }
    }

    const currentBalances: Record<string, number> = {};
    const openingDay1: Record<string, number> = {};
    const periodTotalDemand: Record<string, number> = {};
    const runsOutDate: Record<string, string | null> = {};
    simulationMaterials.forEach((m) => {
      const start = Number(startingStocks[m.id] ?? 0) - (priorPlansDemand[m.id] ?? 0);
      currentBalances[m.id] = start;
      openingDay1[m.id] = start;
      periodTotalDemand[m.id] = 0;
      runsOutDate[m.id] = null;
    });

    const startStr = cols.length > 0 ? format(cols[0], "yyyy-MM-dd") : todayStr;
    const endStr = cols.length > 0 ? format(cols[cols.length - 1], "yyyy-MM-dd") : todayStr;

    const allHorizonElements = elements.filter((el: any) => {
      if (!el || el.mark === "__LAYOUT_3D__" || el.type === "3D Layout") return false;
      if (!activePlanRef && !isUncastedStatus(el.status)) return false;
      if (selectedPlanElementIds && !selectedPlanElementIds.has(el.id)) return false;
      const zone = el.zone || "Unassigned Zone";
      const floor = getElementFloor(el);
      const typePrefix = getElementTypePrefix(el);
      if (projFilters.length > 0 && !projFilters.includes("__ALL__") && !projFilters.some(p => matchProjectCode(el.project_code, p))) return false;
      if (selectedZone !== "All" && zone !== selectedZone) return false;
      if (selectedFloor !== "All" && floor !== selectedFloor) return false;
      if (selectedType !== "All" && typePrefix !== selectedType && el.type !== selectedType) return false;
      const pd = getElementPlannedDate(el, pendingPlan);
      return Boolean(pd && pd >= startStr && pd <= endStr);
    });

    const projectSet = new Set<string>();
    const projectElementsMap: Record<string, any[]> = {};
    allHorizonElements.forEach((el: any) => {
      const pCode = el.project_code || "Unassigned";
      projectSet.add(pCode);
      if (!projectElementsMap[pCode]) projectElementsMap[pCode] = [];
      projectElementsMap[pCode].push(el);
    });

    const projectCodes = Array.from(projectSet).sort();
    const projectColors: Record<string, string> = {};
    projectCodes.forEach((code, idx) => {
      projectColors[code] = MATERIAL_PALETTE[idx % MATERIAL_PALETTE.length];
    });

    const projects = projectCodes.map((code) => {
      const els = (projectElementsMap[code] || []).sort((a: any, b: any) =>
        (a.mark || "").localeCompare(b.mark || "", undefined, { numeric: true })
      );
      return {
        projectCode: code,
        projectName: projectMap[code] || code,
        color: projectColors[code],
        elements: els,
        totalCount: els.length,
      };
    });

    const days: any[] = [];
    let totalElements = 0;
    let totalVol = 0;
    type StockoutInfo = {
      dateStr: string;
      materialLabel: string;
      uom: string;
      close: number;
      projectCode: string;
      mark: string;
    };
    let firstStockout: StockoutInfo | null = null;

    cols.forEach((d) => {
      const dateStr = format(d, "yyyy-MM-dd");
      const plannedToday = allHorizonElements.filter((el: any) => getElementPlannedDate(el, pendingPlan) === dateStr);
      const uncastedToday = plannedToday.filter((el: any) => isUncastedStatus(el.status));
      const totalAgg = computeAggForElements(uncastedToday);

      const byProject: Record<string, { elements: any[]; count: number; demandByMat: Record<string, number> }> = {};
      projectCodes.forEach((pCode) => {
        const pEls = plannedToday.filter((el: any) => (el.project_code || "Unassigned") === pCode);
        const pUncastedEls = pEls.filter((el: any) => isUncastedStatus(el.status));
        const pAgg = computeAggForElements(pUncastedEls);
        byProject[pCode] = {
          elements: pEls,
          count: pEls.length,
          demandByMat: pAgg.demandByMat,
        };
      });

      totalElements += plannedToday.length;
      totalVol += totalAgg.concreteVol;

      const dayMats: Record<string, { open: number; demand: number; close: number }> = {};
      let hasStockout = false;

      simulationMaterials.forEach((mat) => {
        const open = currentBalances[mat.id] ?? 0;
        const demand = totalAgg.demandByMat[mat.id] ?? 0;
        const close = open - demand;
        currentBalances[mat.id] = close;
        periodTotalDemand[mat.id] = (periodTotalDemand[mat.id] ?? 0) + demand;
        if (close < 0 && demand > 0) {
          hasStockout = true;
          if (!runsOutDate[mat.id]) runsOutDate[mat.id] = dateStr;
          if (!firstStockout && plannedToday.length > 0) {
            const lastEl = plannedToday[plannedToday.length - 1];
            firstStockout = {
              dateStr,
              materialLabel: mat.label,
              uom: mat.uom,
              close,
              projectCode: lastEl.project_code || "Unassigned",
              mark: lastEl.mark || "-",
            };
          }
        } else if (close < 0 && !runsOutDate[mat.id]) {
          runsOutDate[mat.id] = dateStr;
        }
        dayMats[mat.id] = { open, demand, close };
      });

      days.push({
        date: dateStr,
        dayNum: format(d, "d"),
        weekday: format(d, "EEE"),
        isSunday: d.getDay() === 0,
        elementsCount: plannedToday.length,
        concreteVol: totalAgg.concreteVol,
        byProject,
        mats: dayMats,
        hasStockout,
      });
    });

    const materialSummaries: Record<string, {
      openingDay1: number;
      periodTotalDemand: number;
      periodClosing: number;
      runsOutDate: string | null;
      shortfall: number;
      status: "short" | "low" | "ok";
    }> = {};

    simulationMaterials.forEach((mat) => {
      const closing = currentBalances[mat.id] ?? 0;
      const totalDem = periodTotalDemand[mat.id] ?? 0;
      const isShort = closing < 0;
      const isLow = !isShort && mat.minLevel > 0 && closing <= mat.minLevel;
      materialSummaries[mat.id] = {
        openingDay1: openingDay1[mat.id] ?? 0,
        periodTotalDemand: totalDem,
        periodClosing: closing,
        runsOutDate: runsOutDate[mat.id],
        shortfall: isShort ? Math.abs(closing) : 0,
        status: isShort ? "short" : isLow ? "low" : "ok",
      };
    });

    const usedMaterials = simulationMaterials.filter((m) => (materialSummaries[m.id]?.periodTotalDemand ?? 0) > 0);
    const shortageMaterials = usedMaterials.filter((m) => materialSummaries[m.id]?.status === "short");
    const stockCheckMaterial = shortageMaterials[0] || usedMaterials[0] || null;

    return {
      days,
      projects,
      projectCodes,
      totalElements,
      totalVol,
      usedMaterials,
      shortageMaterials,
      materialSummaries,
      firstStockout: firstStockout as StockoutInfo | null,
      stockCheckMaterial,
    };
  };

  const multiProjectPlan = useMemo(
    () => buildPlanForDateColumns(dateColumns, selectedReportProjects),
    [elements, pendingPlan, dateColumns, startingStocks, simulationMaterials, inventoryMaterials, projectDesignMixList, projectMap, todayStr, selectedReportProjects, selectedZone, selectedFloor, selectedType, selectedPlan, productionPlans, productionPlanItems]
  );

  const previousMultiProjectPlan = useMemo(
    () => buildPlanForDateColumns(previousDateColumns, selectedReportProjects),
    [elements, pendingPlan, previousDateColumns, startingStocks, simulationMaterials, inventoryMaterials, projectDesignMixList, projectMap, todayStr, selectedReportProjects, selectedZone, selectedFloor, selectedType, selectedPlan, productionPlans, productionPlanItems]
  );
  const handleCreatePlan = () => {
    if (pendingChangesCount > 0) {
      toast.warning(`You have ${pendingChangesCount} unsaved change(s). Please click "Save Plan" first.`);
      return;
    }
    if (multiProjectPlan.totalElements === 0) {
      toast.info("No saved planned elements found in the 20-day horizon. Select dates and click Save Plan first.");
      return;
    }
    setIsMasterPlanCreated(true);
    setActiveTab("report");
    toast.success(`Plan created for ${multiProjectPlan.totalElements} element(s) across ${multiProjectPlan.projectCodes.length} project(s).`);
  };
  const simulationData = multiProjectPlan.days;
  const usedChartMaterials = multiProjectPlan.usedMaterials;

  const chartData = useMemo(() => {
    return simulationData.map(day => {
      const point: any = {
        date: format(new Date(day.date), "dd MMM")
      };
      usedChartMaterials.forEach(mat => {
        point[mat.label] = day.mats[mat.id]?.close ?? 0;
      });
      return point;
    });
  }, [simulationData, usedChartMaterials]);

  const renderMultiProjectReportTable = (
    planData: ReturnType<typeof buildPlanForDateColumns>,
    cols: Date[],
    monthGroups: Array<{ label: string; count: number }>,
    emptyMessage: string
  ) => (
    <div className="space-y-2.5">
      {planData.firstStockout && (
        <div className="rounded-sm border border-destructive/40 bg-destructive/10 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs text-destructive space-y-0.5">
            <div className="font-bold flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>
                Stock Shortage Alert: {planData.firstStockout.projectCode} · {planData.firstStockout.mark} on {format(new Date(planData.firstStockout.dateStr), "d MMM yyyy")}
              </span>
            </div>
            <div className="text-[11px] opacity-90">
              {planData.firstStockout.materialLabel} closes the day at{" "}
              <strong>
                {planData.firstStockout.close.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {planData.firstStockout.uom}
              </strong>{" "}
              across all projects.
            </div>
          </div>
          <Button
            variant="outline"
            size="sm"
            className="h-7 text-xs bg-card border-destructive/30 text-destructive hover:bg-destructive/10"
            onClick={() => setActiveTab("simulation")}
          >
            Open Simulation
          </Button>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-4 text-[11px] text-muted-foreground px-1">
        <span className="flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-[2px] bg-emerald-500/25 border border-emerald-500/60 inline-block" />
          Planned (1 element)
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-[2px] bg-[var(--status-yellow)]/25 border border-[var(--status-yellow)] inline-block" />
          Casted
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-[2px] bg-destructive/20 border border-destructive/50 inline-block" />
          Cannot be cast: a material runs out
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-[2px] bg-muted border border-border inline-block" />
          Sunday
        </span>
        <span className="text-[11px] opacity-80">
          Project rows count every element planned that day, including collapsed elements.
        </span>
      </div>

      <div className="border border-border rounded-sm bg-white dark:bg-slate-950 overflow-x-auto shadow-sm">
        <table className="table-fixed w-max text-xs border-collapse">
          <colgroup>
            <col className="w-[110px]" />
            <col className="w-[230px]" />
            <col className="w-[70px]" />
            {planData.days.map((day) => (
              <col key={day.date} className="w-[46px]" />
            ))}
          </colgroup>
          <thead className="bg-muted/40 border-b border-border">
            <tr className="text-[11px] font-semibold text-muted-foreground">
              <th rowSpan={2} className="text-left px-3 py-2 border-r border-border w-[110px] min-w-[110px] max-w-[110px] sticky left-0 bg-slate-100 dark:bg-slate-900 z-20">Project</th>
              <th rowSpan={2} className="text-left px-3 py-2 border-r border-border w-[230px] min-w-[230px] max-w-[230px] sticky left-[110px] bg-slate-100 dark:bg-slate-900 z-20">Element</th>
              <th rowSpan={2} className="text-right px-3 py-2 border-r border-border w-[70px] min-w-[70px] max-w-[70px] sticky left-[340px] bg-slate-100 dark:bg-slate-900 z-20">Total</th>
              {monthGroups.map((mg) => (
                <th key={mg.label} colSpan={mg.count} className="text-left px-2 py-1 border-r border-b border-border/60 font-semibold text-foreground">
                  {mg.label}
                </th>
              ))}
            </tr>
            <tr className="text-[10px] text-muted-foreground">
              {planData.days.map((day) => (
                <th
                  key={day.date}
                  className={cn(
                    "px-1.5 py-1 text-center border-r border-border/40 min-w-[44px]",
                    day.isSunday && "bg-muted/50 text-destructive/80"
                  )}
                >
                  <div className="font-bold text-foreground text-[11px]">{day.dayNum}</div>
                  <div className="text-[9px] font-normal">{day.weekday}</div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {planData.projects.length === 0 ? (
              <tr>
                <td colSpan={cols.length + 3} className="text-center py-8 text-muted-foreground">
                  {emptyMessage}
                </td>
              </tr>
            ) : (
              planData.projects.map((proj) => {
                const isProjExpanded = expandedReportProjects[proj.projectCode] !== false;
                const showAllElems = expandedMoreElements[proj.projectCode] === true;
                const visibleElems = showAllElems ? proj.elements : proj.elements.slice(0, 5);
                const hiddenCount = Math.max(0, proj.elements.length - visibleElems.length);

                return (
                  <Fragment key={proj.projectCode}>
                    {/* Project Summary Header Row */}
                    <tr
                      className="bg-emerald-500/10 dark:bg-emerald-950/25 border-b border-border/60 cursor-pointer hover:bg-emerald-500/15 transition-colors"
                      onClick={() => setExpandedReportProjects(prev => ({ ...prev, [proj.projectCode]: !isProjExpanded }))}
                    >
                      <td className="px-3 py-1.5 font-mono font-bold text-foreground border-r border-border/50 w-[110px] min-w-[110px] max-w-[110px] sticky left-0 bg-emerald-50 dark:bg-emerald-950 z-10 truncate">
                        <div className="flex items-center gap-1.5">
                          <span className="w-2.5 h-2.5 rounded-[2px] shrink-0" style={{ backgroundColor: proj.color }} />
                          {isProjExpanded ? <ChevronDown className="w-3 h-3 shrink-0" /> : <ChevronRight className="w-3 h-3 shrink-0" />}
                          <span className="truncate">{proj.projectCode}</span>
                        </div>
                      </td>
                      <td className="px-3 py-1.5 font-semibold text-foreground border-r border-border/50 w-[230px] min-w-[230px] max-w-[230px] sticky left-[110px] bg-emerald-50 dark:bg-emerald-950 z-10 truncate" title={proj.projectName}>
                        {proj.projectName}
                      </td>
                      <td className="px-3 py-1.5 text-right font-mono font-bold text-foreground border-r border-border/50 w-[70px] min-w-[70px] max-w-[70px] sticky left-[340px] bg-emerald-50 dark:bg-emerald-950 z-10">
                        {proj.totalCount}
                      </td>
                      {planData.days.map((day) => {
                        const dayCount = day.byProject[proj.projectCode]?.count || 0;
                        return (
                          <td
                            key={day.date}
                            className={cn(
                              "px-1.5 py-1.5 text-center font-mono font-bold border-r border-border/40",
                              day.isSunday && "bg-muted/40"
                            )}
                          >
                            {dayCount > 0 ? dayCount : ""}
                          </td>
                        );
                      })}
                    </tr>

                    {/* Element Rows */}
                    {isProjExpanded && visibleElems.map((el: any) => {
                      const pd = getElementPlannedDate(el, pendingPlan);
                      return (
                        <tr key={el.id} className="border-b border-border/30 hover:bg-muted/20">
                          <td className="px-3 py-1 border-r border-border/30 w-[110px] min-w-[110px] max-w-[110px] sticky left-0 bg-white dark:bg-slate-950 z-10" />
                          <td className="px-3 py-1 font-mono text-xs text-foreground border-r border-border/30 w-[230px] min-w-[230px] max-w-[230px] sticky left-[110px] bg-white dark:bg-slate-950 z-10 truncate">
                            {el.mark}
                          </td>
                          <td className="px-3 py-1 text-right font-mono text-muted-foreground border-r border-border/30 w-[70px] min-w-[70px] max-w-[70px] sticky left-[340px] bg-white dark:bg-slate-950 z-10">
                            1
                          </td>
                          {planData.days.map((day) => {
                            const isPlannedHere = pd === day.date;
                            return (
                              <td
                                key={day.date}
                                className={cn(
                                  "p-0.5 text-center border-r border-border/30",
                                  day.isSunday && "bg-muted/40"
                                )}
                              >
                                {isPlannedHere && (
                                  <div
                                    className={cn(
                                      "h-5 rounded-[2px] flex items-center justify-center font-mono font-bold text-[11px]",
                                      !isUncastedStatus(el.status)
                                        ? "bg-[var(--status-yellow)]/25 text-amber-700 dark:text-amber-400 border border-[var(--status-yellow)]"
                                        : day.hasStockout
                                        ? "bg-destructive/20 text-destructive border border-destructive/40"
                                        : "bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 border border-emerald-500/40"
                                    )}
                                  >
                                    1
                                  </div>
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}

                    {/* "+ more elements" / "Show less" Row */}
                    {isProjExpanded && proj.elements.length > 5 && (
                      <tr className="border-b border-border/40 bg-muted/10">
                        <td className="px-3 py-1 border-r border-border/30 sticky left-0 bg-white dark:bg-slate-950 z-10" />
                        <td colSpan={2} className="px-3 py-1 border-r border-border/30 sticky left-[110px] bg-white dark:bg-slate-950 z-10">
                          <button
                            type="button"
                            onClick={() => setExpandedMoreElements(prev => ({ ...prev, [proj.projectCode]: !showAllElems }))}
                            className="text-[11px] font-semibold text-primary hover:underline"
                          >
                            {showAllElems ? "Show less" : `+ ${hiddenCount} more elements`}
                          </button>
                        </td>
                        {planData.days.map((day) => (
                          <td key={day.date} className={cn("border-r border-border/30", day.isSunday && "bg-muted/40")} />
                        ))}
                      </tr>
                    )}

                    {!isProjExpanded && (
                      <tr className="border-b border-border/40">
                        <td className="px-3 py-1 border-r border-border/30 sticky left-0 bg-white dark:bg-slate-950 z-10" />
                        <td colSpan={2} className="px-3 py-1 border-r border-border/30 sticky left-[110px] bg-white dark:bg-slate-950 z-10">
                          <button
                            type="button"
                            onClick={() => setExpandedReportProjects(prev => ({ ...prev, [proj.projectCode]: true }))}
                            className="text-[11px] font-semibold text-primary hover:underline"
                          >
                            + {proj.totalCount} elements (collapsed)
                          </button>
                        </td>
                        {planData.days.map((day) => (
                          <td key={day.date} className={cn("border-r border-border/30", day.isSunday && "bg-muted/40")} />
                        ))}
                      </tr>
                    )}
                  </Fragment>
                );
              })
            )}

            {/* Bottom STOCK CHECK Section */}
            <tr className="bg-slate-100 dark:bg-slate-900 border-t-2 border-b border-border">
              <td className="px-3 py-1.5 font-bold uppercase tracking-wider text-[10px] text-foreground border-r border-border w-[110px] min-w-[110px] max-w-[110px] sticky left-0 bg-slate-100 dark:bg-slate-900 z-10">
                STOCK CHECK
              </td>
              <td colSpan={2} className="px-3 py-1.5 text-[11px] font-semibold text-muted-foreground border-r border-border w-[300px] min-w-[300px] max-w-[300px] sticky left-[110px] bg-slate-100 dark:bg-slate-900 z-10 truncate">
                All projects, shared stock
              </td>
              <td colSpan={cols.length} />
            </tr>

            <tr className="border-b border-border/40 bg-white dark:bg-slate-950">
              <td className="px-3 py-1.5 border-r border-border/30 w-[110px] min-w-[110px] max-w-[110px] sticky left-0 bg-white dark:bg-slate-950 z-10" />
              <td className="px-3 py-1.5 font-medium text-foreground border-r border-border/30 w-[230px] min-w-[230px] max-w-[230px] sticky left-[110px] bg-white dark:bg-slate-950 z-10 truncate">
                Elements planned
              </td>
              <td className="px-3 py-1.5 text-right font-mono font-bold border-r border-border/30 w-[70px] min-w-[70px] max-w-[70px] sticky left-[340px] bg-white dark:bg-slate-950 z-10">
                {planData.totalElements}
              </td>
              {planData.days.map((day) => (
                <td key={day.date} className={cn("px-1.5 py-1.5 text-center font-mono font-semibold border-r border-border/30", day.isSunday && "bg-muted/40")}>
                  {day.elementsCount > 0 ? day.elementsCount : ""}
                </td>
              ))}
            </tr>

            <tr className="border-b border-border/40 bg-white dark:bg-slate-950">
              <td className="px-3 py-1.5 border-r border-border/30 w-[110px] min-w-[110px] max-w-[110px] sticky left-0 bg-white dark:bg-slate-950 z-10" />
              <td className="px-3 py-1.5 font-medium text-foreground border-r border-border/30 w-[230px] min-w-[230px] max-w-[230px] sticky left-[110px] bg-white dark:bg-slate-950 z-10 truncate">
                Concrete (m³)
              </td>
              <td className="px-3 py-1.5 text-right font-mono font-bold border-r border-border/30 w-[70px] min-w-[70px] max-w-[70px] sticky left-[340px] bg-white dark:bg-slate-950 z-10">
                {planData.totalVol.toFixed(1)}
              </td>
              {planData.days.map((day) => (
                <td key={day.date} className={cn("px-1.5 py-1.5 text-center font-mono border-r border-border/30", day.isSunday && "bg-muted/40")}>
                  {day.concreteVol > 0 ? day.concreteVol.toFixed(1) : ""}
                </td>
              ))}
            </tr>

            {planData.usedMaterials.map((scMat) => {
              const scSummary = planData.materialSummaries[scMat.id];
              return (
                <Fragment key={`sc-${scMat.id}`}>
                  <tr className="border-b border-border/40 bg-white dark:bg-slate-950">
                    <td className="px-3 py-1.5 border-r border-border/30 w-[110px] min-w-[110px] max-w-[110px] sticky left-0 bg-white dark:bg-slate-950 z-10" />
                    <td className="px-3 py-1.5 font-medium text-muted-foreground border-r border-border/30 w-[230px] min-w-[230px] max-w-[230px] sticky left-[110px] bg-white dark:bg-slate-950 z-10 truncate" title={`${scMat.label} opening (${scMat.uom})`}>
                      {scMat.label} opening ({scMat.uom})
                    </td>
                    <td className="px-3 py-1.5 text-right font-mono font-bold border-r border-border/30 w-[70px] min-w-[70px] max-w-[70px] sticky left-[340px] bg-white dark:bg-slate-950 z-10">
                      {scSummary.openingDay1.toFixed(1)}
                    </td>
                    {planData.days.map((day) => (
                      <td key={day.date} className={cn("px-1.5 py-1.5 text-center font-mono text-muted-foreground border-r border-border/30", day.isSunday && "bg-muted/40")}>
                        {(day.mats[scMat.id]?.open ?? 0).toFixed(1)}
                      </td>
                    ))}
                  </tr>
                  <tr className="border-b border-border/40 bg-white dark:bg-slate-950">
                    <td className="px-3 py-1.5 border-r border-border/30 w-[110px] min-w-[110px] max-w-[110px] sticky left-0 bg-white dark:bg-slate-950 z-10" />
                    <td className="px-3 py-1.5 font-medium text-muted-foreground border-r border-border/30 w-[230px] min-w-[230px] max-w-[230px] sticky left-[110px] bg-white dark:bg-slate-950 z-10 truncate" title={`${scMat.label} demand (${scMat.uom})`}>
                      {scMat.label} demand ({scMat.uom})
                    </td>
                    <td className="px-3 py-1.5 text-right font-mono font-bold border-r border-border/30 w-[70px] min-w-[70px] max-w-[70px] sticky left-[340px] bg-white dark:bg-slate-950 z-10">
                      {scSummary.periodTotalDemand.toFixed(1)}
                    </td>
                    {planData.days.map((day) => {
                      const dem = day.mats[scMat.id]?.demand ?? 0;
                      return (
                        <td key={day.date} className={cn("px-1.5 py-1.5 text-center font-mono border-r border-border/30", day.isSunday && "bg-muted/40")}>
                          {dem > 0 ? dem.toFixed(1) : ""}
                        </td>
                      );
                    })}
                  </tr>
                  <tr className="border-b border-border bg-white dark:bg-slate-950">
                    <td className="px-3 py-1.5 border-r border-border/30 w-[110px] min-w-[110px] max-w-[110px] sticky left-0 bg-white dark:bg-slate-950 z-10" />
                    <td className="px-3 py-1.5 font-bold text-foreground border-r border-border/30 w-[230px] min-w-[230px] max-w-[230px] sticky left-[110px] bg-white dark:bg-slate-950 z-10 truncate" title={`${scMat.label} closing (${scMat.uom})`}>
                      {scMat.label} closing ({scMat.uom})
                    </td>
                    <td className={cn(
                      "px-3 py-1.5 text-right font-mono font-bold border-r border-border/30 w-[70px] min-w-[70px] max-w-[70px] sticky left-[340px] z-10",
                      scSummary.periodClosing < 0 ? "bg-red-50 dark:bg-red-950 text-destructive" : scSummary.status === "low" ? "bg-amber-50 dark:bg-amber-950 text-amber-700" : "bg-white dark:bg-slate-950"
                    )}>
                      {scSummary.periodClosing.toFixed(1)}
                    </td>
                    {planData.days.map((day) => {
                      const cls = day.mats[scMat.id]?.close ?? 0;
                      const isNeg = cls < 0;
                      const isLow = !isNeg && scMat.minLevel > 0 && cls <= scMat.minLevel;
                      return (
                        <td
                          key={day.date}
                          className={cn(
                            "px-1.5 py-1.5 text-center font-mono font-bold border-r border-border/30",
                            isNeg ? "bg-destructive/15 text-destructive" : isLow ? "bg-amber-500/15 text-amber-700" : "",
                            day.isSunday && !isNeg && !isLow && "bg-muted/40"
                          )}
                        >
                          {cls.toFixed(1)}
                        </td>
                      );
                    })}
                  </tr>
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );

  return (
    <div>
      {/* Compact Top Action Bar - Title is in Topbar beside collapse menu */}
      <div className="border-b border-border bg-card/40 px-3 py-1.5 flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold mono uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
            <Grid3X3 className="w-3.5 h-3.5 text-primary" /> Master Schedule
          </span>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <Link to="/element-material-summary">
            <Button variant="outline" size="sm" className="h-7 text-xs border-emerald-600 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30">
              <Layers className="w-3.5 h-3.5 mr-1.5 text-emerald-600" /> Element Quantities
            </Button>
          </Link>
          <Button variant="outline" size="sm" onClick={() => setIsReportOpen(true)} className="h-7 text-xs border-primary text-primary hover:bg-primary/5">
            <FileText className="w-3.5 h-3.5 mr-1.5" /> Daily Report
          </Button>
          <Button size="sm" onClick={handleSavePlan} disabled={isSaving || pendingChangesCount === 0} className="h-7 text-xs">
            <Save className="w-3.5 h-3.5 mr-1.5" /> {isSaving ? "Saving..." : editingPlan ? `Update Plan (${pendingChangesCount})` : `Save Plan (${pendingChangesCount})`}
          </Button>
        </div>
      </div>

      <div className="p-1.5 sm:p-2 space-y-1.5">

        {/* Compact Advanced Filters */}
        <div className={cn("bg-muted/20 px-2.5 py-1.5 rounded-sm border border-border space-y-1.5", activeTab === "plans" && "hidden")}>
          <div className="flex items-center gap-2.5 flex-wrap">
            {activeTab !== "matrix" && (
              <div className="flex items-center gap-1.5">
                <ClipboardList className="h-3.5 w-3.5 text-primary" />
                <Label className="text-[11px] font-semibold mono uppercase tracking-wider text-muted-foreground">Plan:</Label>
                <Popover open={planPopoverOpen} onOpenChange={setPlanPopoverOpen}>
                  <PopoverTrigger asChild>
                    <Button
                      variant="outline"
                      role="combobox"
                      className="w-[240px] sm:w-[300px] h-7 justify-between bg-card text-xs font-normal px-2.5"
                    >
                      <span className={cn("truncate", !selectedPlan && "text-muted-foreground")}>
                        {selectedPlan
                          ? `${selectedPlan.plan_id} — ${(selectedPlan.project_codes || []).map((c) => projectMap[c] || c).join(", ")}`
                          : "Select Plan"}
                      </span>
                      <ChevronDown className="ml-1.5 h-3.5 w-3.5 shrink-0 opacity-50" />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-[360px] p-1" align="start">
                    <div className="max-h-64 overflow-y-auto space-y-0.5">
                      {productionPlans.length === 0 ? (
                        <div className="px-2 py-1.5 text-xs text-muted-foreground">No saved plans</div>
                      ) : (
                        productionPlans.map((plan) => {
                          const isSelected = selectedPlanUuid === plan.id;
                          const projNames = (plan.project_codes || [])
                            .map((c) => (projectMap[c] ? `${c} (${projectMap[c]})` : c))
                            .join(", ");
                          return (
                            <button
                              key={plan.id}
                              type="button"
                              onClick={() => {
                                if (isSelected) {
                                  setSelectedPlanUuid("");
                                  setSelectedReportProjects([]);
                                  setSelectedStockLocations([]);
                                } else {
                                  setSelectedPlanUuid(plan.id);
                                  setSelectedReportProjects(plan.project_codes.length > 0 ? plan.project_codes : []);
                                  setSelectedStockLocations([plan.location_name]);
                                }
                                setPlanPopoverOpen(false);
                              }}
                              className={cn(
                                "w-full flex items-center justify-between gap-2 px-2 py-1.5 text-xs rounded-sm text-left transition-colors",
                                isSelected ? "bg-primary/10 text-primary font-semibold" : "hover:bg-accent text-foreground"
                              )}
                            >
                              <div className="truncate">
                                <span className="font-mono font-semibold">{plan.plan_id}</span>
                                {projNames ? <span className="text-muted-foreground"> — {projNames}</span> : null}
                              </div>
                              {isSelected && <Check className="h-3.5 w-3.5 shrink-0 text-primary" />}
                            </button>
                          );
                        })
                      )}
                    </div>
                  </PopoverContent>
                </Popover>
              </div>
            )}

            {activeTab === "matrix" ? (
              <div className="flex items-center gap-1.5">
                <Label className="text-[11px] font-semibold mono uppercase tracking-wider text-muted-foreground">Project:</Label>
                <Popover open={projectPopoverOpen} onOpenChange={setProjectPopoverOpen}>
                  <PopoverTrigger asChild>
                    <Button
                      variant="outline"
                      role="combobox"
                      className="w-[220px] sm:w-[320px] max-w-[380px] h-7 justify-between bg-card text-xs font-normal px-2.5"
                    >
                      <span className={cn("truncate", !selectedProject && "text-muted-foreground")}>
                        {!selectedProject
                          ? "Select Project"
                          : (projectMap[selectedProject] ? `${selectedProject} — ${projectMap[selectedProject]}` : selectedProject)}
                      </span>
                      <ChevronDown className="ml-1.5 h-3.5 w-3.5 shrink-0 opacity-50" />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-[360px] p-1" align="start">
                    <div className="max-h-64 overflow-y-auto space-y-0.5">
                      {uniqueProjects.map((p) => {
                        const isSelected = selectedProject === p;
                        return (
                          <button
                            key={p}
                            type="button"
                            onClick={() => {
                              setSelectedProject(isSelected ? "" : p);
                              setProjectPopoverOpen(false);
                            }}
                            className={cn(
                              "w-full flex items-center justify-between gap-2 px-2 py-1.5 text-xs rounded-sm text-left transition-colors",
                              isSelected ? "bg-primary/10 text-primary font-semibold" : "hover:bg-accent text-foreground"
                            )}
                          >
                            <div className="flex items-center gap-1.5 truncate">
                              <span className="font-semibold shrink-0">{p}</span>
                              {projectMap[p] && <span className="text-muted-foreground truncate text-[11px]">— {projectMap[p]}</span>}
                            </div>
                            {isSelected && <Check className="h-3.5 w-3.5 shrink-0 text-primary" />}
                          </button>
                        );
                      })}
                    </div>
                  </PopoverContent>
                </Popover>
              </div>
            ) : (
              <div className="flex items-center gap-1.5">
                <Label className="text-[11px] font-semibold mono uppercase tracking-wider text-muted-foreground">Projects:</Label>
                <Popover open={projectPopoverOpen} onOpenChange={setProjectPopoverOpen}>
                  <PopoverTrigger asChild>
                    <Button
                      variant="outline"
                      role="combobox"
                      className="w-[210px] sm:w-[260px] h-7 justify-between bg-card text-xs font-normal px-2.5"
                    >
                      <span className={cn("truncate", selectedReportProjects.length === 0 && "text-muted-foreground")}>
                        {selectedReportProjects.length === 0
                          ? "Select Project"
                          : selectedReportProjects.includes("__ALL__")
                            ? "All Projects"
                            : `${selectedReportProjects.length} Project${selectedReportProjects.length > 1 ? "s" : ""} Selected`}
                      </span>
                      <ChevronDown className="ml-1.5 h-3.5 w-3.5 shrink-0 opacity-50" />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-[360px] p-1" align="start">
                    <div className="max-h-64 overflow-y-auto space-y-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedReportProjects(prev => prev.includes("__ALL__") ? [] : ["__ALL__"]);
                        }}
                        className={cn(
                          "w-full flex items-center justify-between gap-2 px-2 py-1.5 text-xs rounded-sm text-left transition-colors",
                          selectedReportProjects.includes("__ALL__") ? "bg-primary/10 text-primary font-semibold" : "hover:bg-accent text-foreground"
                        )}
                      >
                        <span className="font-semibold">All Projects</span>
                        {selectedReportProjects.includes("__ALL__") && <Check className="h-3.5 w-3.5 shrink-0 text-primary" />}
                      </button>
                      {(selectedPlan
                        ? uniqueProjects.filter((p) => (selectedPlan.project_codes || []).some((pc) => matchProjectCode(pc, p)))
                        : uniqueProjects
                      ).map((p) => {
                        const isSelected = selectedReportProjects.includes(p);
                        return (
                          <button
                            key={p}
                            type="button"
                            onClick={() => {
                              setSelectedReportProjects(prev => {
                                const withoutAll = prev.filter(item => item !== "__ALL__");
                                return isSelected ? withoutAll.filter(item => item !== p) : [...withoutAll, p];
                              });
                            }}
                            className={cn(
                              "w-full flex items-center justify-between gap-2 px-2 py-1.5 text-xs rounded-sm text-left transition-colors",
                              isSelected ? "bg-primary/10 text-primary font-semibold" : "hover:bg-accent text-foreground"
                            )}
                          >
                            <div className="flex items-center gap-1.5 truncate">
                              <span className="font-semibold shrink-0">{p}</span>
                              {projectMap[p] && <span className="text-muted-foreground truncate text-[11px]">— {projectMap[p]}</span>}
                            </div>
                            {isSelected && <Check className="h-3.5 w-3.5 shrink-0 text-primary" />}
                          </button>
                        );
                      })}
                    </div>
                  </PopoverContent>
                </Popover>
              </div>
            )}

            <div className="w-px h-5 bg-border mx-0.5 hidden md:block"></div>

            <div className="flex items-center gap-1.5">
              <MapPin className="h-3.5 w-3.5 text-primary" />
              <Label className="text-[11px] font-semibold mono uppercase tracking-wider text-muted-foreground">Location:</Label>
              {activeTab === "matrix" ? (
                <Popover open={locationPopoverOpen} onOpenChange={setLocationPopoverOpen}>
                  <PopoverTrigger asChild>
                    <Button
                      variant="outline"
                      role="combobox"
                      disabled={Boolean(editingPlan || viewingPlan)}
                      className="w-[180px] h-7 justify-between bg-card text-xs font-normal px-2.5 disabled:opacity-75"
                    >
                      <span className={cn("truncate", !matrixLocation && "text-muted-foreground")}>
                        {matrixLocation || "Select Location"}
                      </span>
                      <ChevronDown className="ml-1.5 h-3.5 w-3.5 shrink-0 opacity-50" />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-[210px] p-1" align="start">
                    <div className="max-h-60 overflow-y-auto space-y-0.5">
                      {storageLocations.length === 0 ? (
                        <div className="px-2 py-1.5 text-xs text-muted-foreground">No locations found</div>
                      ) : (
                        storageLocations.map((loc) => {
                          const isSelected = matrixLocation === loc;
                          return (
                            <button
                              key={loc}
                              type="button"
                              onClick={() => {
                                setMatrixLocation(isSelected ? "" : loc);
                                setLocationPopoverOpen(false);
                              }}
                              className={cn(
                                "w-full flex items-center justify-between px-2 py-1.5 text-xs rounded-sm text-left transition-colors",
                                isSelected ? "bg-primary/10 text-primary font-semibold" : "hover:bg-accent text-foreground"
                              )}
                            >
                              <span className="truncate">{loc}</span>
                              {isSelected && <Check className="h-3.5 w-3.5 shrink-0 text-primary" />}
                            </button>
                          );
                        })
                      )}
                    </div>
                  </PopoverContent>
                </Popover>
              ) : (
                <Popover open={locationPopoverOpen} onOpenChange={setLocationPopoverOpen}>
                  <PopoverTrigger asChild>
                    <Button
                      variant="outline"
                      role="combobox"
                      disabled={Boolean(selectedPlan)}
                      className="w-[180px] h-7 justify-between bg-card text-xs font-normal px-2.5 disabled:opacity-75"
                    >
                      <span className={cn("truncate", selectedStockLocations.length === 0 && "text-muted-foreground")}>
                        {selectedPlan
                          ? selectedPlan.location_name
                          : selectedStockLocations.length === 0
                            ? "Select Location"
                            : `${selectedStockLocations.length} Location${selectedStockLocations.length > 1 ? "s" : ""}`}
                      </span>
                      <ChevronDown className="ml-1.5 h-3.5 w-3.5 shrink-0 opacity-50" />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-[210px] p-1" align="start">
                    <div className="max-h-60 overflow-y-auto space-y-0.5">
                      {storageLocations.length === 0 ? (
                        <div className="px-2 py-1.5 text-xs text-muted-foreground">No locations found</div>
                      ) : (
                        storageLocations.map((loc) => {
                          const isSelected = selectedStockLocations.includes(loc);
                          return (
                            <button
                              key={loc}
                              type="button"
                              onClick={() => {
                                setSelectedStockLocations(prev =>
                                  isSelected ? prev.filter(item => item !== loc) : [...prev, loc]
                                );
                              }}
                              className={cn(
                                "w-full flex items-center justify-between px-2 py-1.5 text-xs rounded-sm text-left transition-colors",
                                isSelected ? "bg-primary/10 text-primary font-semibold" : "hover:bg-accent text-foreground"
                              )}
                            >
                              <span className="truncate">{loc}</span>
                              {isSelected && <Check className="h-3.5 w-3.5 shrink-0 text-primary" />}
                            </button>
                          );
                        })
                      )}
                    </div>
                  </PopoverContent>
                </Popover>
              )}
            </div>

            {activeTab === "matrix" && (
              <>
                <div className="w-px h-5 bg-border mx-0.5 hidden md:block"></div>
                <div className="flex items-center gap-1.5">
                  <Label className="text-[11px] font-semibold mono uppercase tracking-wider text-muted-foreground">Plan ID:</Label>
                  <div className={cn(
                    "h-7 px-2.5 rounded-sm border text-xs font-mono font-semibold flex items-center gap-1.5",
                    viewingPlan || activeMatrixPlanInfo
                      ? "bg-primary/10 border-primary/30 text-primary"
                      : "bg-muted/40 border-border text-muted-foreground font-normal"
                  )}>
                    <span>{viewingPlan ? `${viewingPlan.plan_id} (View)` : activeMatrixPlanInfo ? activeMatrixPlanInfo.planId : "Auto-generated"}</span>
                    {viewingPlan && (
                      <button
                        type="button"
                        onClick={() => {
                          setViewingPlan(null);
                          setPendingPlan({});
                        }}
                        className="ml-1 text-[10px] text-destructive hover:underline font-sans"
                        title="Exit plan view"
                      >
                        Close View
                      </button>
                    )}
                    {editingPlan && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingPlan(null);
                          setPendingPlan({});
                        }}
                        className="ml-1 text-[10px] text-destructive hover:underline font-sans"
                        title="Cancel editing this plan"
                      >
                        Cancel
                      </button>
                    )}
                  </div>
                </div>
              </>
            )}

            <div className="w-px h-5 bg-border mx-0.5 hidden md:block"></div>

            <div className="flex items-center gap-1.5">
              <Filter className="h-3.5 w-3.5 text-muted-foreground" />
              <Label className="text-[11px] font-semibold mono uppercase tracking-wider text-muted-foreground">Zone:</Label>
              <Popover open={zonePopoverOpen} onOpenChange={setZonePopoverOpen}>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    role="combobox"
                    className="w-[150px] h-7 justify-between bg-card text-xs font-normal px-2.5"
                  >
                    <span className="truncate">{selectedZone === "All" ? "All Zones" : selectedZone}</span>
                    <ChevronDown className="ml-1.5 h-3.5 w-3.5 shrink-0 opacity-50" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-[180px] p-1" align="start">
                  <div className="max-h-60 overflow-y-auto space-y-0.5">
                    {["All", ...uniqueZones].map((z) => {
                      const isSelected = selectedZone === z;
                      return (
                        <button
                          key={z}
                          type="button"
                          onClick={() => {
                            setSelectedZone(z);
                            setZonePopoverOpen(false);
                          }}
                          className={cn(
                            "w-full flex items-center justify-between px-2 py-1.5 text-xs rounded-sm text-left transition-colors",
                            isSelected ? "bg-primary/10 text-primary font-semibold" : "hover:bg-accent text-foreground"
                          )}
                        >
                          <span className="truncate">{z === "All" ? "All Zones" : z}</span>
                          {isSelected && <Check className="h-3.5 w-3.5 shrink-0 text-primary" />}
                        </button>
                      );
                    })}
                  </div>
                </PopoverContent>
              </Popover>
            </div>

            <div className="flex items-center gap-1.5">
              <Label className="text-[11px] font-semibold mono uppercase tracking-wider text-muted-foreground">Floor:</Label>
              <Popover open={floorPopoverOpen} onOpenChange={setFloorPopoverOpen}>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    role="combobox"
                    className="w-[150px] h-7 justify-between bg-card text-xs font-normal px-2.5"
                  >
                    <span className="truncate">{selectedFloor === "All" ? "All Floors" : selectedFloor}</span>
                    <ChevronDown className="ml-1.5 h-3.5 w-3.5 shrink-0 opacity-50" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-[180px] p-1" align="start">
                  <div className="max-h-60 overflow-y-auto space-y-0.5">
                    {["All", ...uniqueFloors].map((f) => {
                      const isSelected = selectedFloor === f;
                      return (
                        <button
                          key={f}
                          type="button"
                          onClick={() => {
                            setSelectedFloor(f);
                            setFloorPopoverOpen(false);
                          }}
                          className={cn(
                            "w-full flex items-center justify-between px-2 py-1.5 text-xs rounded-sm text-left transition-colors",
                            isSelected ? "bg-primary/10 text-primary font-semibold" : "hover:bg-accent text-foreground"
                          )}
                        >
                          <span className="truncate">{f === "All" ? "All Floors" : f}</span>
                          {isSelected && <Check className="h-3.5 w-3.5 shrink-0 text-primary" />}
                        </button>
                      );
                    })}
                  </div>
                </PopoverContent>
              </Popover>
            </div>

            <div className="flex items-center gap-1.5">
              <Label className="text-[11px] font-semibold mono uppercase tracking-wider text-muted-foreground">Type:</Label>
              <Popover open={typePopoverOpen} onOpenChange={setTypePopoverOpen}>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    role="combobox"
                    className="w-[175px] h-7 justify-between bg-card text-xs font-normal px-2.5"
                  >
                    <span className="truncate">
                      {selectedType === "All" ? "All Types" : getFullElementTypeName(selectedType)}
                    </span>
                    <ChevronDown className="ml-1.5 h-3.5 w-3.5 shrink-0 opacity-50" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-[210px] p-1" align="start">
                  <div className="max-h-60 overflow-y-auto space-y-0.5">
                    {["All", ...uniqueTypes].map((t) => {
                      const isSelected = selectedType === t;
                      return (
                        <button
                          key={t}
                          type="button"
                          onClick={() => {
                            setSelectedType(t);
                            setTypePopoverOpen(false);
                          }}
                          className={cn(
                            "w-full flex items-center justify-between px-2 py-1.5 text-xs rounded-sm text-left transition-colors",
                            isSelected ? "bg-primary/10 text-primary font-semibold" : "hover:bg-accent text-foreground"
                          )}
                        >
                          <span className="truncate">{t === "All" ? "All Types" : getFullElementTypeName(t)}</span>
                          {isSelected && <Check className="h-3.5 w-3.5 shrink-0 text-primary" />}
                        </button>
                      );
                    })}
                  </div>
                </PopoverContent>
              </Popover>
            </div>
          </div>

          {/* Selected Multi-Select Filter Chips with × */}
          {((activeTab !== "matrix" && selectedReportProjects.length > 0) || selectedStockLocations.length > 0) && (
            <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-border/50">
              {activeTab !== "matrix" && selectedReportProjects.map((p) => (
                <span
                  key={`proj-chip-${p}`}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-sm bg-primary/10 text-primary border border-primary/25 text-[11px] font-medium"
                >
                  <span className="font-mono font-bold">{p === "__ALL__" ? "All Projects" : p}</span>
                  {p !== "__ALL__" && projectMap[p] && <span className="truncate max-w-[140px] opacity-80">— {projectMap[p]}</span>}
                  <button
                    type="button"
                    onClick={() => setSelectedReportProjects(prev => prev.filter(item => item !== p))}
                    className="ml-0.5 hover:bg-primary/20 rounded-full p-0.5"
                    title={`Remove ${p === "__ALL__" ? "All Projects" : p}`}
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
              {selectedStockLocations.map((loc) => (
                <span
                  key={`loc-chip-${loc}`}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-sm bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/25 text-[11px] font-medium"
                >
                  <MapPin className="w-3 h-3 shrink-0" />
                  <span>{loc}</span>
                  {!selectedPlan && (
                    <button
                      type="button"
                      onClick={() => setSelectedStockLocations(prev => prev.filter(item => item !== loc))}
                      className="ml-0.5 hover:bg-emerald-500/20 rounded-full p-0.5"
                      title={`Remove ${loc}`}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  )}
                </span>
              ))}
            </div>
          )}
        </div>

        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList className="h-8 flex-wrap">
            <TabsTrigger value="matrix" className="text-xs py-1 px-3"><Grid3X3 className="w-3.5 h-3.5 mr-1.5" /> Planning Matrix</TabsTrigger>
            <TabsTrigger value="report" className="text-xs py-1 px-3"><FileText className="w-3.5 h-3.5 mr-1.5" /> Plan Report</TabsTrigger>
            <TabsTrigger value="simulation" className="text-xs py-1 px-3"><BarChart3 className="w-3.5 h-3.5 mr-1.5" /> Visual Simulation</TabsTrigger>
            <TabsTrigger value="previous" className="text-xs py-1 px-3"><History className="w-3.5 h-3.5 mr-1.5" /> Previous Planned</TabsTrigger>
            <TabsTrigger value="plans" className="text-xs py-1 px-3"><ClipboardList className="w-3.5 h-3.5 mr-1.5" /> Plans List</TabsTrigger>
          </TabsList>

          <TabsContent value="matrix" className="mt-2.5 space-y-2">
            {(viewingPlan || editingPlan) && (() => {
              const bannerPlan = (viewingPlan || editingPlan)!;
              const isViewOnly = Boolean(viewingPlan);
              return (
              <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-sm border border-primary/30 bg-primary/5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-primary">
                    {isViewOnly ? `Viewing ${bannerPlan.plan_id} Projects:` : `Projects in ${bannerPlan.plan_id}:`}
                  </span>
                  {(bannerPlan.project_codes || []).length === 0 ? (
                    <span className="text-xs text-muted-foreground">No projects in this plan</span>
                  ) : (
                    (bannerPlan.project_codes || []).map((code) => {
                      const isActive = matchProjectCode(selectedProject, code);
                      return (
                        <div
                          key={code}
                          className={cn(
                            "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-sm border text-xs transition-colors",
                            isActive
                              ? "bg-primary text-primary-foreground border-primary font-semibold shadow-xs"
                              : "bg-card text-foreground border-border hover:bg-accent"
                          )}
                        >
                          <button
                            type="button"
                            onClick={() => setSelectedProject(code)}
                            className="flex items-center gap-1.5 text-left"
                            title={`Switch to ${code}`}
                          >
                            <span className="font-mono font-bold">{code}</span>
                            {projectMap[code] && <span className="opacity-85 truncate max-w-[160px]">— {projectMap[code]}</span>}
                          </button>
                          {!isViewOnly && editingPlan && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setDeleteBatchTarget({ plan: editingPlan, projectCode: code });
                              }}
                              className={cn(
                                "ml-1 p-0.5 rounded transition-colors",
                                isActive
                                  ? "hover:bg-primary-foreground/20 text-primary-foreground"
                                  : "hover:bg-destructive/15 text-destructive"
                              )}
                              title={`Delete ${code} or clear its elements`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
              );
            })()}

            {selectedProject && (matrixLocation || editingPlan) && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-sm border border-border bg-muted/20 text-xs">
                <div className="flex items-center gap-2 text-muted-foreground">
                  <span>
                    Showing <span className="font-mono font-semibold text-foreground">{matrixDateColumns.length}</span> available date{matrixDateColumns.length === 1 ? "" : "s"}
                  </span>
                  {blockedMatrixDates.size > 0 && (
                    <span className="text-[11px] text-amber-700 dark:text-amber-400">
                      ({blockedMatrixDates.size} already-planned date{blockedMatrixDates.size === 1 ? "" : "s"} hidden for {selectedProject} @ {matrixLocation})
                    </span>
                  )}
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-6 px-2.5 text-[11px]"
                  onClick={() => setMatrixDaysCount((prev) => prev + 15)}
                >
                  + 15 Days
                </Button>
              </div>
            )}

            <div className="border border-border rounded-sm bg-card overflow-auto max-h-[650px] shadow-sm relative">
              <table className="w-full text-sm min-w-max border-collapse">
                <thead className="border-b border-border sticky top-0 z-20 bg-muted/95 shadow-sm">
                  <tr className="text-[10px] uppercase tracking-wider mono text-muted-foreground">
                    <th className="text-left px-3 py-2 sticky left-0 top-0 bg-muted/95 z-30 border-r border-b border-border min-w-[170px]">Element Type & Mark</th>
                    {matrixDateColumns.map(d => (
                      <th key={d.toISOString()} className="text-center px-1 py-2 border-r border-b border-border/40 min-w-[70px] shrink-0 sticky top-0 z-20 bg-muted/95">
                        <div className="flex flex-col items-center">
                          <span className="text-[9px] font-normal">{format(d, "MMM")}</span>
                          <span className="text-xs font-bold text-foreground">{format(d, "dd")}</span>
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {Object.keys(groupedElements).length === 0 ? (
                    <tr>
                      <td colSpan={matrixDateColumns.length + 1} className="text-center py-12 text-xs text-muted-foreground">
                        {!selectedProject || (!matrixLocation && !editingPlan)
                          ? "Please select both a Project and a Location above to generate a Plan ID and schedule elements."
                          : "No uncasted, unplanned elements match the current filters."}
                      </td>
                    </tr>
                  ) : (
                    Object.entries(groupedElements).map(([zone, floorsObj]) => {
                      const zoneElements = Object.values(floorsObj).flatMap(typeGroups => Object.values(typeGroups).flat());
                      const isZoneExpanded = expandedNodes[`zone-${zone}`] !== false;

                      return (
                        <Fragment key={zone}>
                          {/* Zone Header */}
                          <tr className="bg-muted/30 border-b border-border/40 group">
                            <td
                              className="px-3 py-1.5 text-xs font-bold text-foreground sticky left-0 z-10 border-r border-border cursor-pointer select-none bg-muted/95"
                              onClick={() => toggleNode(`zone-${zone}`)}
                            >
                              <div className="flex items-center gap-1.5">
                                {isZoneExpanded ? <ChevronDown className="w-3.5 h-3.5 text-muted-foreground" /> : <ChevronRight className="w-3.5 h-3.5 text-muted-foreground" />}
                                <span>{zone}</span>
                                <span className="text-[9px] bg-background/60 px-1.5 py-0.2 rounded-full text-muted-foreground font-normal border border-border/40">
                                  {zoneElements.length} elements
                                </span>
                              </div>
                            </td>
                            {matrixDateColumns.map(d => {
                              const dateStr = format(d, "yyyy-MM-dd");
                              const count = zoneElements.filter(el => {
                                const plannedDate = getElementPlannedDate(el, pendingPlan);
                                return plannedDate === dateStr;
                              }).length;

                              return (
                                <td key={dateStr} className="border-r border-border/40 p-0.5 text-center relative group-hover:bg-accent/5">
                                  {count > 0 ? (
                                    <div className="text-[10px] font-bold text-foreground/80">{count}</div>
                                  ) : (
                                    <div className="text-[10px] text-muted-foreground/30">-</div>
                                  )}
                                  <button
                                    onClick={() => batchAssignDate(zoneElements, dateStr)}
                                    className="absolute inset-1 flex items-center justify-center opacity-0 group-hover:opacity-100 hover:bg-emerald-500/10 rounded transition-all z-20 border hover:border-emerald-500/50"
                                    title={`Batch assign ${zoneElements.length} elements to ${dateStr}`}
                                  >
                                    <CalendarPlus className="w-3.5 h-3.5 text-emerald-600 drop-shadow-sm" />
                                  </button>
                                </td>
                              );
                            })}
                          </tr>

                          {isZoneExpanded && Object.entries(floorsObj)
                            .sort(([floorA], [floorB]) => floorOrderWeight(floorA) - floorOrderWeight(floorB))
                            .map(([floor, typeGroups]) => {
                              const floorElements = Object.values(typeGroups).flat();
                              const floorId = `floor-${zone}-${floor}`;
                              const isFloorExpanded = expandedNodes[floorId] !== false;

                              return (
                                <Fragment key={floorId}>
                                  {/* Floor Header (Ascending Order) */}
                                  <tr className="bg-muted/15 border-b border-border/20 group">
                                    <td
                                      className="px-3 py-1.5 pl-6 text-xs font-semibold text-foreground/90 sticky left-0 z-10 border-r border-border cursor-pointer select-none bg-muted/90"
                                      onClick={() => toggleNode(floorId)}
                                    >
                                      <div className="flex items-center gap-1.5">
                                        {isFloorExpanded ? <ChevronDown className="w-3.5 h-3.5 text-muted-foreground" /> : <ChevronRight className="w-3.5 h-3.5 text-muted-foreground" />}
                                        <span>{floor}</span>
                                        <span className="text-[9px] text-muted-foreground font-normal">({floorElements.length})</span>
                                      </div>
                                    </td>
                                    {matrixDateColumns.map(d => {
                                      const dateStr = format(d, "yyyy-MM-dd");
                                      const count = floorElements.filter(el => {
                                        const plannedDate = getElementPlannedDate(el, pendingPlan);
                                        return plannedDate === dateStr;
                                      }).length;

                                      return (
                                        <td key={dateStr} className="border-r border-border/20 p-0.5 text-center relative group-hover:bg-accent/5">
                                          {count > 0 ? (
                                            <div className="text-[10px] font-bold text-foreground/70">{count}</div>
                                          ) : null}
                                          <button
                                            onClick={() => batchAssignDate(floorElements, dateStr)}
                                            className="absolute inset-1 flex items-center justify-center opacity-0 group-hover:opacity-100 hover:bg-emerald-500/10 rounded transition-all z-20 border hover:border-emerald-500/50"
                                            title={`Batch assign ${floorElements.length} elements to ${dateStr}`}
                                          >
                                            <CalendarPlus className="w-3.5 h-3.5 text-emerald-600 drop-shadow-sm" />
                                          </button>
                                        </td>
                                      );
                                    })}
                                  </tr>

                                  {isFloorExpanded && Object.entries(typeGroups)
                                    .sort(([a], [b]) => a.localeCompare(b))
                                    .map(([typeGroup, typeElements]) => {
                                      const typeId = `type-${zone}-${floor}-${typeGroup}`;
                                      const isTypeExpanded = expandedNodes[typeId] !== false;

                                      return (
                                        <Fragment key={typeId}>
                                          {/* Type Header (e.g. PW-1F with counts) */}
                                          <tr className="bg-muted/5 border-b border-border/10 group">
                                            <td
                                              className="px-3 py-1 pl-10 text-[11px] font-semibold text-primary sticky left-0 z-10 border-r border-border cursor-pointer select-none bg-card hover:bg-muted/10 transition-colors"
                                              onClick={() => toggleNode(typeId)}
                                            >
                                              <div className="flex items-center gap-1.5">
                                                {isTypeExpanded ? <ChevronDown className="w-3 h-3 text-primary" /> : <ChevronRight className="w-3 h-3 text-primary" />}
                                                <span className="font-semibold">
                                                  {typeElements[0]
                                                    ? `${getFullElementTypeName(getElementTypePrefix(typeElements[0]), typeElements[0])} - ${floor}`
                                                    : typeGroup}
                                                </span>
                                                <span className="text-[9px] text-muted-foreground opacity-80">({typeElements.length})</span>
                                              </div>
                                            </td>
                                            {matrixDateColumns.map(d => {
                                              const dateStr = format(d, "yyyy-MM-dd");
                                              const count = typeElements.filter((el: any) => {
                                                const plannedDate = getElementPlannedDate(el, pendingPlan);
                                                return plannedDate === dateStr;
                                              }).length;

                                              return (
                                                <td key={dateStr} className="border-r border-border/20 p-0.5 text-center relative group-hover:bg-accent/5">
                                                  {count > 0 ? (
                                                    <div className="text-[10px] font-bold text-primary/80">{count}</div>
                                                  ) : null}
                                                  <button
                                                    onClick={() => batchAssignDate(typeElements, dateStr)}
                                                    className="absolute inset-1 flex items-center justify-center opacity-0 group-hover:opacity-100 hover:bg-emerald-500/10 rounded transition-all z-20 border hover:border-emerald-500/50"
                                                    title={`Batch assign ${typeElements.length} elements to ${dateStr}`}
                                                  >
                                                    <CalendarPlus className="w-3.5 h-3.5 text-emerald-600 drop-shadow-sm" />
                                                  </button>
                                                </td>
                                              );
                                            })}
                                          </tr>

                                          {/* Individual Element Rows (No dropdown, clean row) */}
                                          {isTypeExpanded && typeElements
                                            .slice()
                                            .sort((a: any, b: any) => (a.mark || "").localeCompare(b.mark || "", undefined, { numeric: true }))
                                            .map((el: any) => {
                                              const plannedDate = getElementPlannedDate(el, pendingPlan);
                                              const hasPendingChange = pendingPlan[el.id] !== undefined;

                                              return (
                                                <tr key={el.id} className="border-b border-border/10 hover:bg-accent/5">
                                                  <td className="px-3 py-1 pl-14 mono text-[11px] sticky left-0 bg-card z-10 border-r border-border group-hover:bg-accent/5 text-foreground transition-colors">
                                                    <div className="flex items-center gap-2">
                                                      <span className="font-medium text-slate-800 dark:text-slate-200">{el.mark}</span>
                                                      {hasPendingChange && <div className="w-1.5 h-1.5 rounded-full bg-orange-400 shadow-sm" title="Unsaved change" />}
                                                    </div>
                                                  </td>
                                                  {matrixDateColumns.map(d => {
                                                    const dateStr = format(d, "yyyy-MM-dd");
                                                    const isPlanned = plannedDate === dateStr;
                                                    return (
                                                      <td
                                                        key={dateStr}
                                                        className="border-r border-border/20 p-0.5 text-center cursor-pointer relative"
                                                        onClick={() => togglePlannedDate(el, dateStr)}
                                                      >
                                                        <div className={cn(
                                                          "w-full h-6 rounded-[3px] transition-all flex items-center justify-center border",
                                                          isPlanned
                                                            ? !isUncastedStatus(el.status)
                                                              ? "bg-[var(--status-yellow)]/25 border-[var(--status-yellow)] text-amber-700 dark:text-amber-400 shadow-xs font-semibold"
                                                              : "bg-emerald-500/20 border-emerald-500/80 text-emerald-700 dark:text-emerald-400 shadow-xs font-semibold"
                                                            : "bg-transparent border-transparent hover:bg-accent/30"
                                                        )}>
                                                          {isPlanned && <span className="text-[9px] mono font-bold truncate px-1" title={el.mark}>{el.mark}</span>}
                                                        </div>
                                                      </td>
                                                    );
                                                  })}
                                                </tr>
                                              );
                                            })}
                                        </Fragment>
                                      );
                                    })}
                                </Fragment>
                              );
                            })}
                        </Fragment>
                      );
                    })
                  )}
                </tbody>
                <tfoot className="bg-primary/5 border-t border-primary/20 sticky bottom-0 z-20">
                  <tr>
                    <td className="px-3 py-2 font-bold text-xs text-right sticky left-0 z-10 border-r border-border bg-card shadow-sm">Grand Total Planned</td>
                    {dateColumns.map(d => {
                      const dateStr = format(d, "yyyy-MM-dd");
                      return (
                        <td key={dateStr} className="text-center font-bold text-xs py-2 border-r border-border/40 text-primary">
                          {dailyTotals[dateStr] > 0 ? dailyTotals[dateStr] : "-"}
                        </td>
                      );
                    })}
                  </tr>
                </tfoot>
              </table>
            </div>
          </TabsContent>

          <TabsContent value="report" className="mt-1.5 space-y-2">
            {selectedReportProjects.length === 0 || selectedStockLocations.length === 0 ? (
              <div className="border border-border rounded-sm bg-card p-8 text-center text-xs text-muted-foreground">
                Please select at least one Project (or choose &quot;All&quot;) and at least one Location in the filter bar above to view the Plan Report.
              </div>
            ) : (
              renderMultiProjectReportTable(
                multiProjectPlan,
                dateColumns,
                dateMonthGroups,
                "No elements currently scheduled in this 20-day horizon."
              )
            )}
          </TabsContent>

          <TabsContent value="simulation" className="mt-2.5">
            <div className="border border-border rounded-sm bg-card p-3 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="text-xs font-semibold mono uppercase tracking-wider text-muted-foreground">
                  {selectedStockLocations.length > 0
                    ? `Material Projection (All Planned Projects) — ${selectedStockLocations.join(", ")}`
                    : "Material Projection (All Planned Projects) — Select Location"}
                </div>
                <div className="flex bg-muted p-0.5 rounded-sm shrink-0">
                  <Button variant={simulationView === "chart" ? "default" : "ghost"} size="sm" className="h-7 text-xs px-2.5" onClick={() => setSimulationView("chart")}>Chart View</Button>
                  <Button variant={simulationView === "table" ? "default" : "ghost"} size="sm" className="h-7 text-xs px-2.5" onClick={() => setSimulationView("table")}>Data Table</Button>
                </div>
              </div>

              {selectedReportProjects.length === 0 || selectedStockLocations.length === 0 ? (
                <div className="border border-border rounded-sm bg-white dark:bg-slate-950 p-8 text-center text-xs text-muted-foreground">
                  Please select at least one Project (or choose &quot;All&quot;) and at least one Location in the filter bar above to view the Visual Simulation.
                </div>
              ) : simulationView === "chart" ? (
                <div className="h-[460px] w-full border rounded-sm p-3 bg-white dark:bg-slate-950 shadow-sm">
                  {usedChartMaterials.length === 0 ? (
                    <div className="h-full flex items-center justify-center text-xs text-muted-foreground">
                      No raw material demand scheduled across projects in this 20-day horizon.
                    </div>
                  ) : (
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={chartData} margin={{ top: 15, right: 25, left: 15, bottom: 5 }}>
                        <CartesianGrid strokeDasharray="3 3" opacity={0.5} />
                        <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                        <YAxis tick={{ fontSize: 11 }} tickFormatter={(val) => val.toLocaleString()} />
                        <RechartsTooltip
                          formatter={(value: number) => [`${value.toLocaleString(undefined, { maximumFractionDigits: 2 })}`, undefined]}
                          contentStyle={{ borderRadius: "6px", border: "1px solid #e2e8f0" }}
                        />
                        <Legend wrapperStyle={{ paddingTop: "15px" }} />
                        {usedChartMaterials.map(mat => (
                          <Line
                            key={mat.id}
                            type="monotone"
                            dataKey={mat.label}
                            stroke={mat.color}
                            strokeWidth={2}
                            dot={{ r: 3, strokeWidth: 1.5 }}
                            activeDot={{ r: 5 }}
                          />
                        ))}
                      </LineChart>
                    </ResponsiveContainer>
                  )}
                </div>
              ) : (
                <div className="space-y-2.5">
                  {/* Legend */}
                  <div className="flex flex-wrap items-center gap-4 text-[11px] text-muted-foreground">
                    <span className="flex items-center gap-1.5">
                      <span className="w-3 h-3 rounded-[2px] bg-destructive/20 border border-destructive/50 inline-block" />
                      Closing below zero (stock out)
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span className="w-3 h-3 rounded-[2px] bg-amber-500/20 border border-amber-500/50 inline-block" />
                      Closing at or below safety stock
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span className="w-3 h-3 rounded-[2px] bg-muted border border-border inline-block" />
                      Sunday, no casting
                    </span>
                  </div>

                  {/* Image 3 Vertical Material-by-Material Table */}
                  <div className="overflow-x-auto border rounded-sm border-border bg-white dark:bg-slate-950">
                    <table className="table-fixed w-max text-xs border-collapse">
                      <colgroup>
                        <col className="w-[195px]" />
                        <col className="w-[155px]" />
                        <col className="w-[85px]" />
                        {multiProjectPlan.days.map((day) => (
                          <col key={day.date} className="w-[54px]" />
                        ))}
                      </colgroup>
                      <thead className="bg-muted/40 border-b border-border">
                        <tr className="text-[11px] font-semibold text-muted-foreground">
                          <th rowSpan={2} className="text-left px-3 py-2 border-r border-border w-[195px] min-w-[195px] max-w-[195px] sticky left-0 bg-slate-100 dark:bg-slate-900 z-20">Material</th>
                          <th rowSpan={2} className="text-left px-3 py-2 border-r border-border w-[155px] min-w-[155px] max-w-[155px] sticky left-[195px] bg-slate-100 dark:bg-slate-900 z-20">Line</th>
                          <th rowSpan={2} className="text-right px-3 py-2 border-r border-border w-[85px] min-w-[85px] max-w-[85px] sticky left-[350px] bg-slate-100 dark:bg-slate-900 z-20">Period total</th>
                          {dateMonthGroups.map((mg) => (
                            <th key={mg.label} colSpan={mg.count} className="text-left px-2 py-1 border-r border-b border-border/60 font-semibold text-foreground">
                              {mg.label}
                            </th>
                          ))}
                        </tr>
                        <tr className="text-[10px] text-muted-foreground">
                          {multiProjectPlan.days.map((day) => (
                            <th
                              key={day.date}
                              className={cn(
                                "px-2 py-1 text-center border-r border-border/40 min-w-[52px]",
                                day.isSunday && "bg-muted/50 text-destructive/80"
                              )}
                            >
                              <div className="font-bold text-foreground text-[11px]">{day.dayNum}</div>
                              <div className="text-[9px] font-normal">{day.weekday}</div>
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {/* ALL PROJECTS | Casting plan */}
                        <tr className="bg-slate-100 dark:bg-slate-900 border-b border-border/50">
                          <td className="px-3 py-1.5 font-bold uppercase text-[10px] tracking-wider border-r border-border/50 w-[195px] min-w-[195px] max-w-[195px] sticky left-0 bg-slate-100 dark:bg-slate-900 z-10 truncate">ALL PROJECTS</td>
                          <td colSpan={2} className="px-3 py-1.5 font-semibold text-muted-foreground border-r border-border/50 w-[240px] min-w-[240px] max-w-[240px] sticky left-[195px] bg-slate-100 dark:bg-slate-900 z-10 truncate">Casting plan</td>
                          <td colSpan={dateColumns.length} />
                        </tr>
                        <tr className="border-b border-border/30 bg-white dark:bg-slate-950">
                          <td className="px-3 py-1.5 border-r border-border/30 w-[195px] min-w-[195px] max-w-[195px] sticky left-0 bg-white dark:bg-slate-950 z-10" />
                          <td className="px-3 py-1.5 font-medium border-r border-border/30 w-[155px] min-w-[155px] max-w-[155px] sticky left-[195px] bg-white dark:bg-slate-950 z-10 truncate">Elements planned</td>
                          <td className="px-3 py-1.5 text-right font-mono font-bold border-r border-border/30 w-[85px] min-w-[85px] max-w-[85px] sticky left-[350px] bg-white dark:bg-slate-950 z-10">{multiProjectPlan.totalElements}</td>
                          {multiProjectPlan.days.map((day) => (
                            <td key={day.date} className={cn("px-2 py-1.5 text-right font-mono font-semibold border-r border-border/30", day.isSunday && "bg-muted/40")}>
                              {day.elementsCount > 0 ? day.elementsCount : ""}
                            </td>
                          ))}
                        </tr>
                        <tr className="border-b border-border bg-white dark:bg-slate-950">
                          <td className="px-3 py-1.5 border-r border-border/30 w-[195px] min-w-[195px] max-w-[195px] sticky left-0 bg-white dark:bg-slate-950 z-10" />
                          <td className="px-3 py-1.5 font-medium border-r border-border/30 w-[155px] min-w-[155px] max-w-[155px] sticky left-[195px] bg-white dark:bg-slate-950 z-10 truncate">Concrete (m³)</td>
                          <td className="px-3 py-1.5 text-right font-mono font-bold border-r border-border/30 w-[85px] min-w-[85px] max-w-[85px] sticky left-[350px] bg-white dark:bg-slate-950 z-10">{multiProjectPlan.totalVol.toFixed(2)}</td>
                          {multiProjectPlan.days.map((day) => (
                            <td key={day.date} className={cn("px-2 py-1.5 text-right font-mono border-r border-border/30", day.isSunday && "bg-muted/40")}>
                              {day.concreteVol > 0 ? day.concreteVol.toFixed(2) : ""}
                            </td>
                          ))}
                        </tr>

                        {/* Per-Material Sections */}
                        {multiProjectPlan.usedMaterials.length === 0 ? (
                          <tr>
                            <td colSpan={dateColumns.length + 3} className="text-center py-8 text-muted-foreground">
                              No raw material demand scheduled across projects in this 20-day horizon.
                            </td>
                          </tr>
                        ) : (
                          multiProjectPlan.usedMaterials.map((mat) => {
                            const summary = multiProjectPlan.materialSummaries[mat.id];
                            return (
                              <Fragment key={mat.id}>
                                {/* Material Header Row */}
                                <tr className="bg-emerald-50 dark:bg-emerald-950 border-b border-border/60">
                                  <td className="px-3 py-1.5 font-bold text-foreground border-r border-border/50 w-[195px] min-w-[195px] max-w-[195px] sticky left-0 bg-emerald-50 dark:bg-emerald-950 z-10 truncate" title={`${mat.label} (${mat.uom})`}>
                                    {mat.label} <span className="text-[10px] font-normal text-muted-foreground">({mat.uom})</span>
                                  </td>
                                  <td colSpan={2} className="px-3 py-1.5 border-r border-border/50 w-[240px] min-w-[240px] max-w-[240px] sticky left-[195px] bg-emerald-50 dark:bg-emerald-950 z-10 truncate">
                                    {summary.status === "short" ? (
                                      <span className="font-bold text-destructive text-[11px]">
                                        SHORT {summary.shortfall.toFixed(2)} {mat.uom}
                                        {summary.runsOutDate ? ` · out ${format(new Date(summary.runsOutDate), "d MMM")}` : ""}
                                      </span>
                                    ) : summary.status === "low" ? (
                                      <span className="font-bold text-amber-700 dark:text-amber-400 text-[11px]">Low stock</span>
                                    ) : (
                                      <span className="font-bold text-emerald-700 dark:text-emerald-400 text-[11px]">OK</span>
                                    )}
                                  </td>
                                  {multiProjectPlan.days.map((day) => {
                                    const isFirstOut = summary.runsOutDate === day.date;
                                    return (
                                      <td key={day.date} className={cn("px-1 py-1 text-center border-r border-border/40", day.isSunday && "bg-muted/40")}>
                                        {isFirstOut && (
                                          <span className="px-1.5 py-0.5 rounded bg-destructive/20 text-destructive font-bold text-[9px] uppercase">
                                            OUT
                                          </span>
                                        )}
                                      </td>
                                    );
                                  })}
                                </tr>

                                {/* Opening stock */}
                                <tr className="border-b border-border/30 bg-white dark:bg-slate-950">
                                  <td className="px-3 py-1 border-r border-border/30 w-[195px] min-w-[195px] max-w-[195px] sticky left-0 bg-white dark:bg-slate-950 z-10" />
                                  <td className="px-3 py-1 text-muted-foreground border-r border-border/30 w-[155px] min-w-[155px] max-w-[155px] sticky left-[195px] bg-white dark:bg-slate-950 z-10 truncate">Opening stock</td>
                                  <td className="px-3 py-1 text-right font-mono font-semibold border-r border-border/30 w-[85px] min-w-[85px] max-w-[85px] sticky left-[350px] bg-white dark:bg-slate-950 z-10">
                                    {summary.openingDay1.toFixed(2)}
                                  </td>
                                  {multiProjectPlan.days.map((day) => (
                                    <td key={day.date} className={cn("px-2 py-1 text-right font-mono tabular-nums text-muted-foreground border-r border-border/30", day.isSunday && "bg-muted/40")}>
                                      {(day.mats[mat.id]?.open ?? 0).toFixed(2)}
                                    </td>
                                  ))}
                                </tr>

                                {/* Per-Project Demand Rows */}
                                {multiProjectPlan.projects.map((proj) => {
                                  const projPeriodDemand = multiProjectPlan.days.reduce(
                                    (sum, d) => sum + (d.byProject[proj.projectCode]?.demandByMat[mat.id] ?? 0),
                                    0
                                  );
                                  return (
                                    <tr key={`${mat.id}-${proj.projectCode}`} className="border-b border-border/20 bg-white dark:bg-slate-950">
                                      <td className="px-3 py-1 border-r border-border/30 w-[195px] min-w-[195px] max-w-[195px] sticky left-0 bg-white dark:bg-slate-950 z-10" />
                                      <td className="px-3 py-1 border-r border-border/30 w-[155px] min-w-[155px] max-w-[155px] sticky left-[195px] bg-white dark:bg-slate-950 z-10 truncate">
                                        <div className="flex items-center gap-1.5">
                                          <span className="w-2 h-2 rounded-[2px] shrink-0" style={{ backgroundColor: proj.color }} />
                                          <span className="text-foreground truncate">Demand &middot; {proj.projectCode}</span>
                                        </div>
                                      </td>
                                      <td className="px-3 py-1 text-right font-mono font-semibold border-r border-border/30 w-[85px] min-w-[85px] max-w-[85px] sticky left-[350px] bg-white dark:bg-slate-950 z-10">
                                        {projPeriodDemand > 0 ? projPeriodDemand.toFixed(2) : "-"}
                                      </td>
                                      {multiProjectPlan.days.map((day) => {
                                        const pdem = day.byProject[proj.projectCode]?.demandByMat[mat.id] ?? 0;
                                        return (
                                          <td key={day.date} className={cn("px-2 py-1 text-right font-mono tabular-nums border-r border-border/30", day.isSunday && "bg-muted/40")}>
                                            {pdem > 0 ? pdem.toFixed(2) : ""}
                                          </td>
                                        );
                                      })}
                                    </tr>
                                  );
                                })}

                                {/* Total demand */}
                                <tr className="border-b border-border/40 bg-white dark:bg-slate-950">
                                  <td className="px-3 py-1 border-r border-border/30 w-[195px] min-w-[195px] max-w-[195px] sticky left-0 bg-white dark:bg-slate-950 z-10" />
                                  <td className="px-3 py-1 font-semibold text-foreground border-r border-border/30 w-[155px] min-w-[155px] max-w-[155px] sticky left-[195px] bg-white dark:bg-slate-950 z-10 truncate">Total demand</td>
                                  <td className="px-3 py-1 text-right font-mono font-bold border-r border-border/30 w-[85px] min-w-[85px] max-w-[85px] sticky left-[350px] bg-white dark:bg-slate-950 z-10">
                                    {summary.periodTotalDemand.toFixed(2)}
                                  </td>
                                  {multiProjectPlan.days.map((day) => {
                                    const dem = day.mats[mat.id]?.demand ?? 0;
                                    return (
                                      <td key={day.date} className={cn("px-2 py-1 text-right font-mono font-semibold tabular-nums border-r border-border/30", day.isSunday && "bg-muted/40")}>
                                        {dem > 0 ? dem.toFixed(2) : ""}
                                      </td>
                                    );
                                  })}
                                </tr>

                                {/* Closing stock */}
                                <tr className="border-b border-border bg-white dark:bg-slate-950">
                                  <td className="px-3 py-1.5 border-r border-border/30 w-[195px] min-w-[195px] max-w-[195px] sticky left-0 bg-white dark:bg-slate-950 z-10" />
                                  <td className="px-3 py-1.5 font-bold text-foreground border-r border-border/30 w-[155px] min-w-[155px] max-w-[155px] sticky left-[195px] bg-white dark:bg-slate-950 z-10 truncate">Closing stock</td>
                                  <td className={cn(
                                    "px-3 py-1.5 text-right font-mono font-bold border-r border-border/30 w-[85px] min-w-[85px] max-w-[85px] sticky left-[350px] z-10",
                                    summary.status === "short" ? "bg-red-50 dark:bg-red-950 text-destructive" : summary.status === "low" ? "bg-amber-50 dark:bg-amber-950 text-amber-700 dark:text-amber-400" : "bg-white dark:bg-slate-950"
                                  )}>
                                    {summary.periodClosing.toFixed(2)}
                                  </td>
                                  {multiProjectPlan.days.map((day) => {
                                    const cls = day.mats[mat.id]?.close ?? 0;
                                    const isOut = cls < 0;
                                    const isLow = !isOut && mat.minLevel > 0 && cls <= mat.minLevel;
                                    return (
                                      <td
                                        key={day.date}
                                        className={cn(
                                          "px-2 py-1.5 text-right font-mono font-bold tabular-nums border-r border-border/30",
                                          isOut ? "bg-destructive/15 text-destructive" : isLow ? "bg-amber-500/15 text-amber-700" : "",
                                          day.isSunday && !isOut && !isLow && "bg-muted/40"
                                        )}
                                      >
                                        {cls.toFixed(2)}
                                      </td>
                                    );
                                  })}
                                </tr>
                              </Fragment>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          </TabsContent>

          <TabsContent value="previous" className="mt-2.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2.5 bg-muted/20 px-3 py-2 rounded-sm border border-border">
              <div className="flex items-center gap-3 flex-wrap">
                <span className="text-xs font-semibold mono uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                  <History className="w-3.5 h-3.5 text-primary" /> Date Range:
                </span>
                <div className="flex items-center gap-1.5">
                  <Label className="text-[11px] font-semibold mono uppercase text-muted-foreground">From:</Label>
                  <input
                    type="date"
                    value={prevFromDate}
                    onChange={(e) => setPrevFromDate(e.target.value)}
                    className="h-7 rounded-sm border border-input bg-card px-2 text-xs font-mono"
                  />
                </div>
                <div className="flex items-center gap-1.5">
                  <Label className="text-[11px] font-semibold mono uppercase text-muted-foreground">To:</Label>
                  <input
                    type="date"
                    value={prevToDate}
                    onChange={(e) => setPrevToDate(e.target.value)}
                    className="h-7 rounded-sm border border-input bg-card px-2 text-xs font-mono"
                  />
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs"
                  onClick={() => {
                    setPrevFromDate(format(subDays(today, 20), "yyyy-MM-dd"));
                    setPrevToDate(format(subDays(today, 1), "yyyy-MM-dd"));
                  }}
                >
                  Last 20 Days
                </Button>
              </div>
              <div className="text-xs text-muted-foreground font-mono">
                Showing {previousDateColumns.length} day{previousDateColumns.length === 1 ? "" : "s"} · {previousMultiProjectPlan.totalElements} planned
              </div>
            </div>

            {selectedReportProjects.length === 0 || selectedStockLocations.length === 0 ? (
              <div className="border border-border rounded-sm bg-card p-8 text-center text-xs text-muted-foreground">
                Please select at least one Project (or choose &quot;All&quot;) and at least one Location in the filter bar above to view Previous Planned elements.
              </div>
            ) : (
              renderMultiProjectReportTable(
                previousMultiProjectPlan,
                previousDateColumns,
                previousDateMonthGroups,
                "No elements planned in the selected previous date range."
              )
            )}
          </TabsContent>

          <TabsContent value="plans" className="mt-2.5">
            <div className="border border-border rounded-sm bg-card shadow-sm overflow-x-auto">
              <table className="w-full text-xs border-collapse">
                <thead className="bg-muted/40 border-b border-border">
                  <tr className="text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
                    <th className="text-left px-3 py-2.5 border-r border-border/50">Plan ID</th>
                    <th className="text-center px-3 py-2.5 border-r border-border/50">Rev</th>
                    <th className="text-left px-3 py-2.5 border-r border-border/50">Location</th>
                    <th className="text-left px-3 py-2.5 border-r border-border/50">Projects</th>
                    <th className="text-right px-3 py-2.5 border-r border-border/50">Elements</th>
                    <th className="text-left px-3 py-2.5 border-r border-border/50">Schedule Window</th>
                    <th className="text-left px-3 py-2.5 border-r border-border/50">Updated</th>
                    <th className="text-center px-3 py-2.5">Action</th>
                  </tr>
                </thead>
                <tbody>
                  {productionPlans.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="text-center py-10 text-xs text-muted-foreground">
                        No saved plans yet. Select a Project &amp; Location in Planning Matrix, schedule elements, and click Save Plan.
                      </td>
                    </tr>
                  ) : (
                    productionPlans.map((plan) => (
                      <tr key={plan.id} className="border-b border-border/40 hover:bg-muted/20">
                        <td className="px-3 py-2 font-mono font-bold text-primary border-r border-border/30 whitespace-nowrap">
                          {plan.plan_id}
                        </td>
                        <td className="px-3 py-2 text-center border-r border-border/30">
                          <span className="px-1.5 py-0.5 rounded bg-primary/10 text-primary font-mono font-semibold text-[10px]">
                            R{plan.revision}
                          </span>
                        </td>
                        <td className="px-3 py-2 font-medium border-r border-border/30 whitespace-nowrap">
                          {plan.location_name}
                        </td>
                        <td className="px-3 py-2 border-r border-border/30">
                          <div className="flex flex-wrap gap-1">
                            {(plan.project_codes || []).map((code) => (
                              <span key={code} className="px-1.5 py-0.5 rounded bg-muted text-foreground text-[11px]">
                                <span className="font-mono font-semibold">{code}</span>
                                {projectMap[code] ? ` — ${projectMap[code]}` : ""}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="px-3 py-2 text-right font-mono font-bold border-r border-border/30 whitespace-nowrap">
                          {(() => {
                            const pItems = productionPlanItems.filter((it) => it.plan_uuid === plan.id);
                            const castedCount = pItems.filter((it) => {
                              const el = elements.find((e: any) => e.id === it.element_id);
                              return el && !isUncastedStatus(el.status);
                            }).length;
                            return (
                              <div className="flex items-center justify-end gap-1.5">
                                <span>{plan.total_elements}</span>
                                {castedCount > 0 && (
                                  <span className="px-1.5 py-0.5 rounded bg-[var(--status-yellow)]/25 text-amber-700 dark:text-amber-400 border border-[var(--status-yellow)] text-[10px] font-semibold">
                                    {castedCount} Casted
                                  </span>
                                )}
                              </div>
                            );
                          })()}
                        </td>
                        <td className="px-3 py-2 font-mono text-muted-foreground border-r border-border/30 whitespace-nowrap">
                          {plan.start_date && plan.end_date
                            ? `${format(parseISO(plan.start_date), "dd MMM")} → ${format(parseISO(plan.end_date), "dd MMM yyyy")}`
                            : "-"}
                        </td>
                        <td className="px-3 py-2 font-mono text-muted-foreground border-r border-border/30 whitespace-nowrap">
                          {plan.updated_at ? format(new Date(plan.updated_at), "dd MMM yyyy HH:mm") : "-"}
                        </td>
                        <td className="px-3 py-2">
                          <div className="flex items-center justify-center gap-1.5">
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-6 px-2 text-[11px]"
                              onClick={() => {
                                setViewingPlan(plan);
                                setEditingPlan(null);
                                setMatrixLocation(plan.location_name);
                                setSelectedProject(plan.project_codes?.[0] || "");
                                setSelectedPlanUuid(plan.id);
                                setSelectedReportProjects(plan.project_codes.length > 0 ? plan.project_codes : []);
                                setSelectedStockLocations([plan.location_name]);
                                setPendingPlan({});
                                setActiveTab("matrix");
                              }}
                              title="View Plan in Planning Matrix, Plan Report & Visual Simulation"
                            >
                              <Eye className="w-3 h-3 mr-1" /> View
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-6 px-2 text-[11px]"
                              onClick={() => {
                                setViewingPlan(null);
                                setEditingPlan(plan);
                                setMatrixLocation(plan.location_name);
                                setSelectedProject(plan.project_codes?.[0] || "");
                                setPendingPlan({});
                                setActiveTab("matrix");
                              }}
                              title="Edit Plan (creates next Revision on save)"
                            >
                              <Pencil className="w-3 h-3 mr-1" /> Edit
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-6 px-2 text-[11px]"
                              onClick={() => handleExportCSV(plan)}
                              title="Export Plan to Excel"
                            >
                              <Download className="w-3 h-3 mr-1" /> Export
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-6 px-2 text-[11px] text-destructive border-destructive/30 hover:bg-destructive/10"
                              onClick={() => handleDeletePlan(plan)}
                              title="Delete Plan"
                            >
                              <Trash2 className="w-3 h-3 mr-1" /> Delete
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </TabsContent>
        </Tabs>
      </div>

      {/* Project Batch Delete Confirmation Dialog */}
      <Dialog open={Boolean(deleteBatchTarget)} onOpenChange={(open) => { if (!open) setDeleteBatchTarget(null); }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base">
              Remove {deleteBatchTarget?.projectCode} from {deleteBatchTarget?.plan.plan_id}?
            </DialogTitle>
            <DialogDescription className="text-xs">
              Choose whether to remove this project completely from the plan, or only delete its scheduled elements while keeping the project in the plan.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="flex flex-wrap gap-2 sm:justify-end">
            <Button
              variant="outline"
              size="sm"
              disabled={isDeletingBatch}
              onClick={() => setDeleteBatchTarget(null)}
            >
              Cancel
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={isDeletingBatch}
              className="border-amber-500/50 text-amber-700 hover:bg-amber-500/10 dark:text-amber-400"
              onClick={() => handleProjectBatchAction("delete_elements")}
            >
              Delete All Elements
            </Button>
            <Button
              variant="destructive"
              size="sm"
              disabled={isDeletingBatch}
              onClick={() => handleProjectBatchAction("delete_project")}
            >
              Delete Project
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Daily Production Report Dialog */}
      <Dialog open={isReportOpen} onOpenChange={setIsReportOpen}>
        <DialogContent className="max-w-4xl max-h-[85vh] flex flex-col">
          <DialogHeader className="border-b pb-4">
            <DialogTitle className="text-xl">Daily Production Report</DialogTitle>
            <DialogDescription>
              Overview of elements planned for cast today ({format(today, "dd MMM yyyy")}) and their actual production status.
            </DialogDescription>
          </DialogHeader>
          <div className="flex-1 overflow-y-auto py-4">
            {(() => {
              const todayStr = format(today, "yyyy-MM-dd");
              const plannedToday = reportFilteredElements.filter((el: any) => {
                const plannedDate = getElementPlannedDate(el, pendingPlan);
                return plannedDate === todayStr;
              });
              const castedToday = plannedToday.filter((el: any) => el.status === "Casted");
              const remainingToday = plannedToday.filter((el: any) => el.status !== "Casted");

              return (
                <div className="space-y-6">
                  <div className="grid grid-cols-3 gap-4">
                    <div className="bg-muted/30 p-4 rounded-lg border text-center">
                      <div className="text-sm font-medium text-muted-foreground mb-1">Planned for Today</div>
                      <div className="text-3xl font-bold font-mono text-primary">{plannedToday.length}</div>
                    </div>
                    <div className="bg-emerald-500/10 border-emerald-500/30 p-4 rounded-lg border text-center">
                      <div className="text-sm font-medium text-emerald-700 mb-1">Actually Casted</div>
                      <div className="text-3xl font-bold font-mono text-emerald-600">{castedToday.length}</div>
                    </div>
                    <div className="bg-orange-500/10 border-orange-500/30 p-4 rounded-lg border text-center">
                      <div className="text-sm font-medium text-orange-700 mb-1">Remaining to Cast</div>
                      <div className="text-3xl font-bold font-mono text-orange-600">{remainingToday.length}</div>
                    </div>
                  </div>

                  <div className="border rounded-md overflow-hidden">
                    <table className="w-full text-sm">
                      <thead className="bg-muted/50 border-b">
                        <tr>
                          <th className="text-left py-2 px-4 font-semibold text-muted-foreground text-xs uppercase tracking-wider">Mark</th>
                          <th className="text-left py-2 px-4 font-semibold text-muted-foreground text-xs uppercase tracking-wider">Type</th>
                          <th className="text-left py-2 px-4 font-semibold text-muted-foreground text-xs uppercase tracking-wider">Project</th>
                          <th className="text-center py-2 px-4 font-semibold text-muted-foreground text-xs uppercase tracking-wider">Vol (m³)</th>
                          <th className="text-right py-2 px-4 font-semibold text-muted-foreground text-xs uppercase tracking-wider">Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {plannedToday.length === 0 ? (
                          <tr><td colSpan={5} className="text-center py-8 text-muted-foreground">No elements planned for today.</td></tr>
                        ) : plannedToday.map((el: any) => (
                          <tr key={el.id} className="border-b last:border-0 hover:bg-muted/10">
                            <td className="py-2.5 px-4 font-mono font-medium text-xs">{el.mark}</td>
                            <td className="py-2.5 px-4 text-muted-foreground text-xs">{el.type || "-"}</td>
                            <td className="py-2.5 px-4 text-muted-foreground text-xs">{el.project_code || "-"}</td>
                            <td className="py-2.5 px-4 text-center text-xs tabular-nums">{getPlannedVolume(el).toFixed(2)}</td>
                            <td className="py-2.5 px-4 text-right">
                              <span className={cn("inline-flex items-center px-2 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wider", el.status === "Casted" ? "bg-emerald-500/15 text-emerald-700" : "bg-orange-500/15 text-orange-700")}>
                                {el.status === "Casted" ? "Casted" : el.status || "Pending"}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            })()}
          </div>
          <DialogFooter className="border-t pt-4">
            <Button onClick={() => setIsReportOpen(false)}>Close</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

