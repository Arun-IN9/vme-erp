import { createFileRoute } from "@tanstack/react-router";
import { getElementDesignSteelKg } from "@/lib/steel-units";
import { useState, useMemo, useEffect, Fragment } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { reportLoadError } from "@/lib/db-errors";
import { DateRangePicker } from "@/components/ui/date-range-picker";
import { DateRange } from "react-day-picker";
import { format } from "date-fns";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { StatusBadge } from "@/components/StatusBadge";
import {
  FileSpreadsheet,
  Printer,
  Search,
  Layers,
  ChevronDown,
  ChevronRight,
  Box,
  Truck,
  Droplets,
  Building2,
  CheckCircle2,
  Clock,
  Filter,
  CalendarDays,
  Eye,
  EyeOff,
  Info,
} from "lucide-react";
import { exportRowsToExcel } from "@/lib/excel";
import { ProjectDesignMixProportion } from "@/routes/project-tracker";

export const Route = createFileRoute("/production-report")({
  head: () => ({ meta: [{ title: "Production Material Report · Precast ERP" }] }),
  component: ProductionReportPage,
});

// Master Hardcoded Standard Concrete Design Mix Proportions (Per M³) from IS 10262 / Plant Standards
export const DEFAULT_DESIGN_MIX_PROPORTIONS: ProjectDesignMixProportion[] = [
  {
    id: "dm-1",
    item: "12.5mm Aggregate",
    unit: "Tn",
    grades: { M30: 0.45, M35: 0.45, M40: 0.45, M50: 0.48, "M50-HCS": 0.85, M60: 0.85, M80: 0.85 },
  },
  {
    id: "dm-2",
    item: "20mm Aggregate",
    unit: "Tn",
    grades: { M30: 0.55, M35: 0.55, M40: 0.55, M50: 0.52, "M50-HCS": 0, M60: 0, M80: 0 },
  },
  {
    id: "dm-3",
    item: "Admixture",
    unit: "Ltrs",
    grades: { M30: 2.0, M35: 2.25, M40: 2.5, M50: 3.0, "M50-HCS": 3.5, M60: 4.0, M80: 5.0 },
  },
  {
    id: "dm-4",
    item: "Cement",
    unit: "Tn",
    grades: { M30: 0.35, M35: 0.365, M40: 0.38, M50: 0.4, "M50-HCS": 0.42, M60: 0.45, M80: 0.5 },
  },
  {
    id: "dm-5",
    item: "Flyash",
    unit: "Tn",
    grades: { M30: 0.05, M35: 0.065, M40: 0.08, M50: 0.1, "M50-HCS": 0.1, M60: 0.1, M80: 0.1 },
  },
  {
    id: "dm-6",
    item: "Metal Sand",
    unit: "Tn",
    grades: { M30: 0.8, M35: 0.81, M40: 0.82, M50: 0.82, "M50-HCS": 0.85, M60: 0.85, M80: 0.85 },
  },
];

// Helper: Normalize project codes to match variants like "PR-1009" and "1009"
function matchProjectCode(codeA?: string, codeB?: string): boolean {
  if (!codeA || !codeB) return false;
  const a = String(codeA).trim().toUpperCase();
  const b = String(codeB).trim().toUpperCase();
  if (a === b) return true;
  const normA = a.replace(/^PR-?/i, "");
  const normB = b.replace(/^PR-?/i, "");
  return normA.length > 0 && normA === normB;
}

// Helper: Normalize concrete grade string (e.g., "M40-12MM", "M40MIX" -> "M40", "M50-HCS" -> "M50-HCS")
function normalizeGrade(rawGrade?: string | null): string {
  if (!rawGrade) return "M40";
  const g = String(rawGrade).trim().toUpperCase();
  if (g.includes("M50-HCS") || (g.includes("HCS") && g.includes("50"))) return "M50-HCS";
  if (g.includes("M80")) return "M80";
  if (g.includes("M60")) return "M60";
  if (g.includes("M50")) return "M50";
  if (g.includes("M45")) return "M40";
  if (g.includes("M40")) return "M40";
  if (g.includes("M35")) return "M35";
  if (g.includes("M30")) return "M30";
  if (g.includes("M25")) return "M30";
  if (g.includes("M20")) return "M30";
  return "M40";
}

// Helper: Extract element volume in CUM (m3)
function getElementVolume(el: any): number {
  if (!el) return 0;
  if (el.volume !== undefined && el.volume !== null && el.volume !== "" && Number(el.volume) > 0) {
    return Number(el.volume);
  }
  const md = typeof el.mould_data === "string" ? JSON.parse(el.mould_data || "{}") : (el.mould_data || {});
  if (md?.actuals && Number(md.actuals["Concrete"]) > 0) {
    return Number(md.actuals["Concrete"]);
  }
  if (md?.info?.volume && Number(md.info.volume) > 0) {
    return Number(md.info.volume);
  }
  if (md?.dims?.vol && Number(md.dims.vol) > 0) {
    return Number(md.dims.vol);
  }
  if (md?.paramValues?.volume && Number(md.paramValues.volume) > 0) {
    return Number(md.paramValues.volume);
  }
  if (md?.matValues?.concrete_volume && Number(md.matValues.concrete_volume) > 0) {
    return Number(md.matValues.concrete_volume);
  }
  const l = Number(md?.info?.length || md?.dims?.l || md?.paramValues?.length || el.length || 0);
  const w = Number(md?.info?.width || md?.dims?.w || md?.paramValues?.width || el.width || 0);
  const t = Number(
    md?.info?.height ||
    md?.dims?.h ||
    md?.info?.thickness ||
    md?.dims?.t ||
    md?.paramValues?.thickness ||
    el.thickness ||
    0
  );
  if (l > 0 && w > 0 && t > 0) {
    return Math.round(((l * w * t) / 1e9) * 1000) / 1000;
  }
  return 1.72; // default standard element volume fallback
}

// Helper: Extract element steel weight in Tonnes (MT)
function getElementSteelMT(el: any): number {
  if (!el) return 0;
  // Design steel from fields with a fixed unit (see @/lib/steel-units)
  let steelKg = getElementDesignSteelKg(el);
  if (steelKg <= 0) {
    const vol = getElementVolume(el);
    if (vol > 0) {
      steelKg = vol * 145; // no steel recorded: ~145 kg/cum standard reinforcement estimate
    }
  }
  return steelKg / 1000;
}

// Helper: Extract element grade
function getElementGrade(el: any): string {
  if (el?.concrete_grade) return normalizeGrade(el.concrete_grade);
  if (el?.grade) return normalizeGrade(el.grade);
  const md = typeof el?.mould_data === "string" ? JSON.parse(el.mould_data || "{}") : (el?.mould_data || {});
  if (md?.info?.mixDesign) return normalizeGrade(md.info.mixDesign);
  if (md?.paramValues?.grade) return normalizeGrade(md.paramValues.grade);
  if (md?.info?.grade) return normalizeGrade(md.info.grade);
  return "M40";
}

// Helper: Determine if an element or order is considered Casted
function isElementCasted(status?: string | null): boolean {
  if (!status) return false;
  const s = status.toLowerCase().trim();
  return (
    s === "casted" ||
    s === "completed" ||
    s === "cured" ||
    s === "stacked" ||
    s === "dispatched" ||
    s === "erected"
  );
}

export function ProductionReportPage() {
  const queryClient = useQueryClient();

  // Filters state
  const [selectedProjectCode, setSelectedProjectCode] = useState<string>("ALL");
  const [scopeFilter, setScopeFilter] = useState<"all" | "casted" | "planned">("all");
  const [selectedPOFilter, setSelectedPOFilter] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [dateRange, setDateRange] = useState<DateRange | undefined>(undefined);

  const startDate = useMemo(() => {
    return dateRange?.from ? format(dateRange.from, "yyyy-MM-dd") : "";
  }, [dateRange]);

  const endDate = useMemo(() => {
    return dateRange?.to ? format(dateRange.to, "yyyy-MM-dd") : "";
  }, [dateRange]);
  const [activeTab, setActiveTab] = useState("materials");
  const [expandedPOs, setExpandedPOs] = useState<Record<string, boolean>>({});
  const [showMixReference, setShowMixReference] = useState(false);

  // 1. Fetch active projects from DB + localStorage cache
  const { data: dbProjects = [], refetch: refetchProjects } = useQuery({
    queryKey: ["production_report_projects"],
    queryFn: async () => {
      let list: any[] = [];
      try {
        const { data, error } = await (supabase as any)
          .from("project_master")
          .select("*")
          .order("project_code");
        if (!error && data) list = data;
      } catch (err) {
        console.warn("project_master query:", err);
      }

      return list;
    },
  });

  // 2. Fetch all elements from project_elements + localStorage cache
  const { data: dbAllElements = [], refetch: refetchAllElements } = useQuery({
    queryKey: ["production_report_all_elements"],
    queryFn: async () => {
      let list: any[] = [];
      try {
        const { data, error } = await (supabase as any)
          .from("project_elements")
          .select("id, project_code, mark, type, sub_type, status, mould_data, steel_data, casted_date, created_at")
          .neq("mark", "__LAYOUT_3D__")
          .order("created_at", { ascending: false });
        if (!error && data) list = data;
      } catch (err) {
        console.warn("project_elements query:", err);
      }

      return list;
    },
  });

  // Map of all elements by ID for quick O(1) resolution
  const elementsById = useMemo(() => {
    const map = new Map<string, any>();
    dbAllElements.forEach((el: any) => {
      if (el?.id) {
        map.set(String(el.id).toLowerCase(), el);
      }
    });
    return map;
  }, [dbAllElements]);

  // 3. Fetch Production Orders with elements + localStorage cache
  const { data: dbProductionOrders = [], isLoading: poLoading, refetch: refetchPOs } = useQuery({
    queryKey: ["production_orders_with_elements_report"],
    queryFn: async () => {
      let list: any[] = [];
      try {
        const { data, error } = await (supabase as any)
          .from("production_orders")
          .select(`
            *,
            production_order_elements (
              id,
              element_id,
              project_elements (
                id,
                mark,
                type,
                sub_type,
                project_code,
                status,
                mould_data,
                steel_data,
                casted_date,
                created_at
              )
            )
          `)
          .order("created_at", { ascending: false });

        if (error) {
          console.warn("Error fetching production orders:", error);
        } else if (data) {
          list = data;
        }
      } catch (err) {
        console.warn("PO query error:", err);
      }

      return list.filter(
        (po: any) =>
          (po.project_code || "").toUpperCase() !== "PR-2601" &&
          !(po.po_no || "").toUpperCase().startsWith("PR-2601")
      );
    },
  });

  // 4. Fetch DPR Casted records for actual casting dates
  const { data: dbCastedDPRs = [] } = useQuery({
    queryKey: ["production_dpr_casted_dates"],
    queryFn: async () => {
      let list: any[] = [];
      try {
        const { data, error } = await (supabase as any)
          .from("daily_progress_reports")
          .select("element_id, activity_type, date")
          .eq("activity_type", "Casted");
        if (error) reportLoadError("casting dates (another date is used instead)", error);
        if (!error && data) list = data;
      } catch {}

      return list;
    },
  });

  // Map element_id -> exact casting date
  const elementCastingDatesMap = useMemo(() => {
    const map = new Map<string, string>();
    dbCastedDPRs.forEach((d: any) => {
      if (d.element_id && d.date) {
        map.set(String(d.element_id).toLowerCase(), d.date);
      }
    });
    return map;
  }, [dbCastedDPRs]);

  // 5. Fetch Project Design Mix Proportions (with project-specific / localStorage fallback)
  const { data: dbDesignMixList = [] } = useQuery({
    queryKey: ["project_design_mix_proportions_rep", selectedProjectCode],
    queryFn: async () => {
      try {
        let query = (supabase as any).from("project_design_mix_proportions").select("*");
        if (selectedProjectCode !== "ALL") {
          query = query.eq("project_code", selectedProjectCode);
        }
        const { data } = await query;
        if (data && data.length > 0) return data;
      } catch {}

      return DEFAULT_DESIGN_MIX_PROPORTIONS;
    },
  });

  // Active Design Mix Proportions list
  const activeMixProps: ProjectDesignMixProportion[] = useMemo(() => {
    if (dbDesignMixList && dbDesignMixList.length > 0) {
      return dbDesignMixList;
    }
    return DEFAULT_DESIGN_MIX_PROPORTIONS;
  }, [dbDesignMixList]);

  // Live listeners for real-time storage events
  useEffect(() => {
    const handleSync = () => {
      refetchProjects();
      refetchAllElements();
      refetchPOs();
      queryClient.invalidateQueries({ queryKey: ["production_report_projects"] });
      queryClient.invalidateQueries({ queryKey: ["production_report_all_elements"] });
      queryClient.invalidateQueries({ queryKey: ["production_orders_with_elements_report"] });
    };

    window.addEventListener("precast:project_elements_updated", handleSync);
    window.addEventListener("precast:project_master_updated", handleSync);
    window.addEventListener("precast:production_orders_updated", handleSync);
    window.addEventListener("storage", handleSync);

    return () => {
      window.removeEventListener("precast:project_elements_updated", handleSync);
      window.removeEventListener("precast:project_master_updated", handleSync);
      window.removeEventListener("precast:production_orders_updated", handleSync);
      window.removeEventListener("storage", handleSync);
    };
  }, [refetchProjects, refetchAllElements, refetchPOs, queryClient]);

  // Robust Material Name & Mix Proportion Resolver
  const getMixProportion = (itemName: string, grade: string): number => {
    const raw = (itemName || "").toLowerCase();
    const cleanItem = raw.replace(/[\(\)-]/g, " ").trim();

    const row = activeMixProps.find((m: any) => {
      const mItem = (m.item || "").toLowerCase();
      const cleanM = mItem.replace(/[\(\)-]/g, " ").trim();

      if (cleanM === cleanItem) return true;
      if (cleanItem.includes(cleanM) || cleanM.includes(cleanItem)) return true;

      // Specific raw material keyword mapping
      if ((raw.includes("sand") || raw.includes("m-sand")) && mItem.includes("sand")) return true;
      if (raw.includes("12.5") && mItem.includes("12.5")) return true;
      if (raw.includes("20") && mItem.includes("20")) return true;
      if (raw.includes("cement") && mItem.includes("cement")) return true;
      if (raw.includes("flyash") && mItem.includes("flyash")) return true;
      if (raw.includes("admixture") && mItem.includes("admixture")) return true;

      return false;
    });

    if (!row) return 0;
    const norm = normalizeGrade(grade);
    const val = row.grades?.[norm] ?? row.grades?.[norm as keyof typeof row.grades] ?? row.grades?.["M40"] ?? 0;
    return Number(val) || 0;
  };

  // Helper: Extract element's effective casting date
  const getElementDate = (el: any, po: any): string => {
    const elId = String(el?.id || "").toLowerCase();
    if (elementCastingDatesMap.has(elId)) {
      return elementCastingDatesMap.get(elId)!;
    }
    if (el?.casted_date) return el.casted_date;
    if (el?.created_at) return String(el.created_at).split("T")[0];
    if (po?.po_date) return po.po_date;
    if (po?.planned_date) return po.planned_date;
    if (po?.created_at) return String(po.created_at).split("T")[0];
    return new Date().toISOString().split("T")[0];
  };

  // Find currently selected Project object
  const selectedProject = useMemo(() => {
    if (selectedProjectCode === "ALL") return null;
    return dbProjects.find(
      (p: any) =>
        matchProjectCode(p.project_code, selectedProjectCode) ||
        (p.project_code && p.project_code.toLowerCase() === selectedProjectCode.toLowerCase()) ||
        (p.project_name && p.project_name.toLowerCase() === selectedProjectCode.toLowerCase()) ||
        p.id === selectedProjectCode
    );
  }, [dbProjects, selectedProjectCode]);

  // Helper: Match Production Order or its elements with selected Project
  const doesPOMatchProject = (po: any, targetCode: string, targetProj: any): boolean => {
    if (targetCode === "ALL") return true;

    const tCode = targetCode.toLowerCase().trim();
    const tNorm = tCode.replace(/^pr-?/i, "");
    const tName = (targetProj?.project_name || "").toLowerCase().trim();

    const poProj = (po.project || "").toLowerCase().trim();
    const poCode = (po.project_code || "").toLowerCase().trim();
    const poNorm = poProj.replace(/^pr-?/i, "");
    const poNo = (po.po_no || po.order_number || "").toLowerCase().trim();

    // Match direct PO project string or code
    if (poProj === tCode || poProj === tNorm || (tName && poProj === tName)) return true;
    if (poCode === tCode || poCode === tNorm || (tName && poCode === tName)) return true;
    if (poProj.includes(tCode) || poProj.includes(tNorm) || (tName && poProj.includes(tName))) return true;
    if (poNo.includes(tCode) || poNo.includes(tNorm) || (tName && poNo.includes(tName))) return true;

    // Match via elements project_code
    const rawElements = (po.production_order_elements || [])
      .map((pe: any) => pe.project_elements || (pe.element_id && elementsById.get(String(pe.element_id).toLowerCase())))
      .filter(Boolean);

    if (
      rawElements.some((el: any) => {
        const elProj = (el.project_code || "").toLowerCase().trim();
        const elNorm = elProj.replace(/^pr-?/i, "");
        return (
          elProj === tCode ||
          elNorm === tNorm ||
          (tName && elProj === tName) ||
          elProj.includes(tCode) ||
          (tName && elProj.includes(tName))
        );
      })
    ) {
      return true;
    }

    return false;
  };

  // Helper: Match an individual element with selected Project
  const doesElementMatchProject = (el: any, targetCode: string, targetProj: any): boolean => {
    if (targetCode === "ALL") return true;
    const tCode = targetCode.toLowerCase().trim();
    const tNorm = tCode.replace(/^pr-?/i, "");
    const tName = (targetProj?.project_name || "").toLowerCase().trim();
    const elProj = (el.project_code || "").toLowerCase().trim();
    const elNorm = elProj.replace(/^pr-?/i, "");
    return (
      elProj === tCode ||
      elNorm === tNorm ||
      (tName && elProj === tName) ||
      elProj.includes(tCode) ||
      (tName && elProj.includes(tName))
    );
  };

  // List of available PO numbers for dropdown filter based on selected project
  const availablePOsForDropdown = useMemo(() => {
    const list: string[] = [];
    dbProductionOrders.forEach((po: any) => {
      if (doesPOMatchProject(po, selectedProjectCode, selectedProject)) {
        const num = po.po_no || po.order_number;
        if (num && !list.includes(num)) list.push(num);
      }
    });
    return list;
  }, [dbProductionOrders, selectedProjectCode, selectedProject]);

  // ═════════════════════════════════════════════════════════════════════════
  // Core Data Processing: Filter & calculate BOM, POs, and Elements
  // ═════════════════════════════════════════════════════════════════════════
  const processedData = useMemo(() => {
    const poList: any[] = [];
    const elementsList: any[] = [];
    const matchedElementIds = new Set<string>();

    let totalConcreteVolume = 0;
    let totalSteelMT = 0;
    let totalElementsCount = 0;
    let totalCementMT = 0;
    let totalAgg12MT = 0;
    let totalAgg20MT = 0;
    let totalSandMT = 0;
    let totalFlyashMT = 0;
    let totalAdmixtureLtrs = 0;

    let totalCastedVolume = 0;
    let totalCastedElementsCount = 0;

    const gradeVolumeMap: Record<string, number> = {};
    const gradeSteelMap: Record<string, number> = {};

    // 1. Process Production Orders
    dbProductionOrders.forEach((po: any) => {
      const poNum = po.po_no || po.order_number || po.id;

      // Filter by Project
      if (!doesPOMatchProject(po, selectedProjectCode, selectedProject)) {
        return;
      }

      // Filter by PO dropdown
      if (selectedPOFilter !== "ALL" && poNum !== selectedPOFilter) {
        return;
      }

      const allPOE = po.production_order_elements || [];
      const linkedElements: any[] = allPOE
        .map((poe: any) => {
          let el = poe.project_elements;
          if (!el && poe.element_id) {
            el = elementsById.get(String(poe.element_id).toLowerCase());
          }
          return el;
        })
        .filter(Boolean);

      let poVolume = 0;
      let poSteelMT = 0;
      let poCementMT = 0;
      let poAgg12MT = 0;
      let poAgg20MT = 0;
      let poSandMT = 0;
      let poFlyashMT = 0;
      let poAdmixtureLtrs = 0;
      let poCastedCount = 0;

      const poElements: any[] = [];

      if (linkedElements.length > 0) {
        linkedElements.forEach((el: any) => {
          if (el.id) matchedElementIds.add(String(el.id).toLowerCase());

          const casted = isElementCasted(el.status);
          if (casted) {
            poCastedCount++;
          }

          // Scope Filter
          if (scopeFilter === "casted" && !casted) return;
          if (scopeFilter === "planned" && casted) return;

          // Date Filter
          const dateStr = getElementDate(el, po);
          if (startDate && dateStr < startDate) return;
          if (endDate && dateStr > endDate) return;

          // Search Filter (matches PO #, Project, Bay, Element Mark, Type, Grade)
          if (searchQuery) {
            const q = searchQuery.toLowerCase().trim();
            const matchPOFields =
              poNum.toLowerCase().includes(q) ||
              (po.project || "").toLowerCase().includes(q) ||
              (po.project_code || "").toLowerCase().includes(q) ||
              (po.bay || "").toLowerCase().includes(q) ||
              (selectedProject?.project_name || "").toLowerCase().includes(q);

            const matchEl =
              matchPOFields ||
              (el.mark || "").toLowerCase().includes(q) ||
              (el.type || el.sub_type || "").toLowerCase().includes(q) ||
              (el.project_code || "").toLowerCase().includes(q) ||
              getElementGrade(el).toLowerCase().includes(q);

            if (!matchEl) return;
          }

          const vol = getElementVolume(el);
          const steel = getElementSteelMT(el);
          const grade = getElementGrade(el);

          // Calculate mix constituents from mix ratio
          const cement = vol * getMixProportion("Cement", grade);
          const agg12 = vol * getMixProportion("12.5mm Aggregate", grade);
          const agg20 = vol * getMixProportion("20mm Aggregate", grade);
          const sand = vol * getMixProportion("Metal Sand", grade);
          const flyash = vol * getMixProportion("Flyash", grade);
          const admixture = vol * getMixProportion("Admixture", grade);

          const elItem = {
            ...el,
            order_number: poNum,
            po_id: po.id,
            effective_date: dateStr,
            is_casted: casted,
            volume_cum: vol,
            steel_mt: steel,
            grade,
            cement_mt: cement,
            agg_12_mt: agg12,
            agg_20_mt: agg20,
            sand_mt: sand,
            flyash_mt: flyash,
            admixture_ltrs: admixture,
          };

          poElements.push(elItem);
          elementsList.push(elItem);

          poVolume += vol;
          poSteelMT += steel;
          poCementMT += cement;
          poAgg12MT += agg12;
          poAgg20MT += agg20;
          poSandMT += sand;
          poFlyashMT += flyash;
          poAdmixtureLtrs += admixture;

          totalConcreteVolume += vol;
          totalSteelMT += steel;
          totalElementsCount += 1;
          totalCementMT += cement;
          totalAgg12MT += agg12;
          totalAgg20MT += agg20;
          totalSandMT += sand;
          totalFlyashMT += flyash;
          totalAdmixtureLtrs += admixture;

          if (casted) {
            totalCastedVolume += vol;
            totalCastedElementsCount += 1;
          }

          gradeVolumeMap[grade] = (gradeVolumeMap[grade] || 0) + vol;
          gradeSteelMap[grade] = (gradeSteelMap[grade] || 0) + steel;
        });
      } else {
        // PO has header-level concrete & steel entered directly on order
        const headerVol = Number(po.concrete) || 0;
        const headerSteel =
          Number(po.steel) || (headerVol > 0 ? (headerVol * 145) / 1000 : 0);
        const isCasted = isElementCasted(po.status);
        if (isCasted) poCastedCount = Number(po.elements) || 1;

        if (scopeFilter === "casted" && !isCasted) return;
        if (scopeFilter === "planned" && isCasted) return;

        const dateStr = po.po_date || po.planned_date || po.created_at?.split("T")[0] || "";
        if (startDate && dateStr && dateStr < startDate) return;
        if (endDate && dateStr && dateStr > endDate) return;

        if (searchQuery) {
          const q = searchQuery.toLowerCase().trim();
          const match =
            poNum.toLowerCase().includes(q) ||
            (po.project || "").toLowerCase().includes(q) ||
            (po.project_code || "").toLowerCase().includes(q) ||
            (po.bay || "").toLowerCase().includes(q) ||
            (selectedProject?.project_name || "").toLowerCase().includes(q);
          if (!match) return;
        }

        const grade = normalizeGrade(po.grade || po.concrete_grade || "M40");
        const cement = headerVol * getMixProportion("Cement", grade);
        const agg12 = headerVol * getMixProportion("12.5mm Aggregate", grade);
        const agg20 = headerVol * getMixProportion("20mm Aggregate", grade);
        const sand = headerVol * getMixProportion("Metal Sand", grade);
        const flyash = headerVol * getMixProportion("Flyash", grade);
        const admixture = headerVol * getMixProportion("Admixture", grade);

        poVolume = headerVol;
        poSteelMT = headerSteel;
        poCementMT = cement;
        poAgg12MT = agg12;
        poAgg20MT = agg20;
        poSandMT = sand;
        poFlyashMT = flyash;
        poAdmixtureLtrs = admixture;

        totalConcreteVolume += headerVol;
        totalSteelMT += headerSteel;
        totalElementsCount += Number(po.elements) || (headerVol > 0 ? 1 : 0);
        totalCementMT += cement;
        totalAgg12MT += agg12;
        totalAgg20MT += agg20;
        totalSandMT += sand;
        totalFlyashMT += flyash;
        totalAdmixtureLtrs += admixture;

        if (isCasted) {
          totalCastedVolume += headerVol;
          totalCastedElementsCount += Number(po.elements) || 1;
        }

        if (headerVol > 0) {
          gradeVolumeMap[grade] = (gradeVolumeMap[grade] || 0) + headerVol;
          gradeSteelMap[grade] = (gradeSteelMap[grade] || 0) + headerSteel;
        }
      }

      if (poElements.length > 0 || poVolume > 0 || poSteelMT > 0) {
        poList.push({
          ...po,
          order_number: poNum,
          effective_date: po.po_date || po.planned_date || po.created_at?.split("T")[0] || "—",
          elements: poElements,
          total_elements_in_po: allPOE.length || Number(po.elements) || poElements.length,
          casted_elements_in_po: poCastedCount,
          active_elements_count: poElements.length || Number(po.elements) || 1,
          volume_cum: poVolume,
          steel_mt: poSteelMT,
          cement_mt: poCementMT,
          agg_12_mt: poAgg12MT,
          agg_20_mt: poAgg20MT,
          sand_mt: poSandMT,
          flyash_mt: poFlyashMT,
          admixture_ltrs: poAdmixtureLtrs,
        });
      }
    });

    // 2. Also check direct Project Elements not yet linked to any PO
    if (selectedPOFilter === "ALL") {
      const directUnassignedElements: any[] = [];
      let directVolume = 0;
      let directSteelMT = 0;
      let directCementMT = 0;
      let directAgg12MT = 0;
      let directAgg20MT = 0;
      let directSandMT = 0;
      let directFlyashMT = 0;
      let directAdmixtureLtrs = 0;
      let directCastedCount = 0;

      dbAllElements.forEach((el: any) => {
        if (el.id && matchedElementIds.has(String(el.id).toLowerCase())) {
          return; // already processed in a PO
        }

        if (!doesElementMatchProject(el, selectedProjectCode, selectedProject)) {
          return;
        }

        const casted = isElementCasted(el.status);
        if (casted) directCastedCount++;

        if (scopeFilter === "casted" && !casted) return;
        if (scopeFilter === "planned" && casted) return;

        const dateStr = getElementDate(el, null);
        if (startDate && dateStr < startDate) return;
        if (endDate && dateStr > endDate) return;

        if (searchQuery) {
          const q = searchQuery.toLowerCase().trim();
          const matchEl =
            (el.mark || "").toLowerCase().includes(q) ||
            (el.type || el.sub_type || "").toLowerCase().includes(q) ||
            (el.project_code || "").toLowerCase().includes(q) ||
            getElementGrade(el).toLowerCase().includes(q) ||
            (selectedProject?.project_name || "").toLowerCase().includes(q);
          if (!matchEl) return;
        }

        const vol = getElementVolume(el);
        const steel = getElementSteelMT(el);
        const grade = getElementGrade(el);

        const cement = vol * getMixProportion("Cement", grade);
        const agg12 = vol * getMixProportion("12.5mm Aggregate", grade);
        const agg20 = vol * getMixProportion("20mm Aggregate", grade);
        const sand = vol * getMixProportion("Metal Sand", grade);
        const flyash = vol * getMixProportion("Flyash", grade);
        const admixture = vol * getMixProportion("Admixture", grade);

        const elItem = {
          ...el,
          order_number: "DIRECT-ELEMENTS",
          po_id: "direct-elements",
          effective_date: dateStr,
          is_casted: casted,
          volume_cum: vol,
          steel_mt: steel,
          grade,
          cement_mt: cement,
          agg_12_mt: agg12,
          agg_20_mt: agg20,
          sand_mt: sand,
          flyash_mt: flyash,
          admixture_ltrs: admixture,
        };

        directUnassignedElements.push(elItem);
        elementsList.push(elItem);

        directVolume += vol;
        directSteelMT += steel;
        directCementMT += cement;
        directAgg12MT += agg12;
        directAgg20MT += agg20;
        directSandMT += sand;
        directFlyashMT += flyash;
        directAdmixtureLtrs += admixture;

        totalConcreteVolume += vol;
        totalSteelMT += steel;
        totalElementsCount += 1;
        totalCementMT += cement;
        totalAgg12MT += agg12;
        totalAgg20MT += agg20;
        totalSandMT += sand;
        totalFlyashMT += flyash;
        totalAdmixtureLtrs += admixture;

        if (casted) {
          totalCastedVolume += vol;
          totalCastedElementsCount += 1;
        }

        gradeVolumeMap[grade] = (gradeVolumeMap[grade] || 0) + vol;
        gradeSteelMap[grade] = (gradeSteelMap[grade] || 0) + steel;
      });

      if (directUnassignedElements.length > 0) {
        poList.push({
          id: "direct-elements-group",
          po_no: "Direct Elements (Unassigned)",
          order_number: "Direct Elements (Unassigned)",
          project: selectedProject?.project_name || selectedProjectCode,
          effective_date: "—",
          status: directCastedCount === directUnassignedElements.length ? "Casted" : "Planned",
          bay: "Direct Project Scope",
          elements: directUnassignedElements,
          total_elements_in_po: directUnassignedElements.length,
          casted_elements_in_po: directCastedCount,
          active_elements_count: directUnassignedElements.length,
          volume_cum: directVolume,
          steel_mt: directSteelMT,
          cement_mt: directCementMT,
          agg_12_mt: directAgg12MT,
          agg_20_mt: directAgg20MT,
          sand_mt: directSandMT,
          flyash_mt: directFlyashMT,
          admixture_ltrs: directAdmixtureLtrs,
        });
      }
    }

    return {
      poList,
      elementsList,
      totals: {
        concreteVolume: totalConcreteVolume,
        steelMT: totalSteelMT,
        elementsCount: totalElementsCount,
        castedVolume: totalCastedVolume,
        castedCount: totalCastedElementsCount,
        cementMT: totalCementMT,
        cementBags: Math.round((totalCementMT * 1000) / 50),
        agg12MT: totalAgg12MT,
        agg20MT: totalAgg20MT,
        totalAggregatesMT: totalAgg12MT + totalAgg20MT,
        sandMT: totalSandMT,
        flyashMT: totalFlyashMT,
        admixtureLtrs: totalAdmixtureLtrs,
        posCount: poList.length,
      },
      gradeVolumeMap,
      gradeSteelMap,
    };
  }, [
    dbProductionOrders,
    dbAllElements,
    elementsById,
    selectedProjectCode,
    selectedProject,
    selectedPOFilter,
    scopeFilter,
    startDate,
    endDate,
    searchQuery,
    elementCastingDatesMap,
    activeMixProps,
  ]);

  // Master Material Summary Rows for BOM Reconciliation
  const materialSummaryRows = useMemo(() => {
    const t = processedData.totals;
    const grades = Object.keys(processedData.gradeVolumeMap).sort();

    const buildRow = (
      item: string,
      unit: string,
      totalQty: number,
      category: string,
      remarks?: string,
      isSubtotal?: boolean
    ) => {
      const gradeBreakdown: Record<string, number> = {};
      const ratePerGrade: Record<string, number> = {};

      grades.forEach((g) => {
        const vol = processedData.gradeVolumeMap[g] || 0;
        const prop = getMixProportion(item, g);
        gradeBreakdown[g] = vol * prop;
        ratePerGrade[g] = prop;
      });

      return {
        item,
        category,
        unit,
        totalQty,
        gradeBreakdown,
        ratePerGrade,
        remarks,
        isSubtotal: !!isSubtotal,
        isSteel: false,
      };
    };

    // Calculate sub-totals for Binder & Coarse Aggregates
    const binderBreakdown: Record<string, number> = {};
    const binderRate: Record<string, number> = {};
    const aggBreakdown: Record<string, number> = {};
    const aggRate: Record<string, number> = {};

    grades.forEach((g) => {
      const vol = processedData.gradeVolumeMap[g] || 0;
      const cRate = getMixProportion("Cement", g);
      const fRate = getMixProportion("Flyash", g);
      const agg12Rate = getMixProportion("12.5mm Aggregate", g);
      const agg20Rate = getMixProportion("20mm Aggregate", g);

      binderRate[g] = cRate + fRate;
      binderBreakdown[g] = vol * (cRate + fRate);

      aggRate[g] = agg12Rate + agg20Rate;
      aggBreakdown[g] = vol * (agg12Rate + agg20Rate);
    });

    return [
      {
        item: "TMT Reinforcement Steel",
        category: "Reinforcement",
        unit: "MT",
        totalQty: t.steelMT,
        gradeBreakdown: processedData.gradeSteelMap,
        ratePerGrade: {},
        remarks: "Fe 500D / Fe 550D TMT Rebar (BBS)",
        isSubtotal: false,
        isSteel: true,
      },
      buildRow(
        "Cement",
        "Tn",
        t.cementMT,
        "Binder",
        `~${t.cementBags.toLocaleString("en-IN")} Bags (50kg per bag)`
      ),
      buildRow(
        "Flyash",
        "Tn",
        t.flyashMT,
        "Supplementary Cementitious",
        `~${Math.round((t.flyashMT * 1000) / 50).toLocaleString("en-IN")} Bags eq.`
      ),
      {
        item: "Total Binder / Cementitious (Cement + Flyash)",
        category: "Total Binder",
        unit: "Tn",
        totalQty: t.cementMT + t.flyashMT,
        gradeBreakdown: binderBreakdown,
        ratePerGrade: binderRate,
        remarks: `Combined Cementitious Materials (${(t.cementMT + t.flyashMT).toFixed(2)} Tn)`,
        isSubtotal: true,
        isSteel: false,
      },
      buildRow(
        "12.5mm Aggregate",
        "Tn",
        t.agg12MT,
        "Coarse Aggregate",
        "12.5mm Crushed Granite Grit"
      ),
      buildRow(
        "20mm Aggregate",
        "Tn",
        t.agg20MT,
        "Coarse Aggregate",
        "20mm Crushed Granite Down (0 for HCS)"
      ),
      {
        item: "Total Coarse Aggregates (12.5mm + 20mm)",
        category: "Coarse Aggregate Subtotal",
        unit: "Tn",
        totalQty: t.totalAggregatesMT,
        gradeBreakdown: aggBreakdown,
        ratePerGrade: aggRate,
        remarks: `Combined Coarse Aggregates (${t.totalAggregatesMT.toFixed(2)} Tn)`,
        isSubtotal: true,
        isSteel: false,
      },
      buildRow(
        "Metal Sand (M-Sand)",
        "Tn",
        t.sandMT,
        "Fine Aggregate",
        "Zone II Manufactured Sand"
      ),
      buildRow(
        "Admixture",
        "Ltrs",
        t.admixtureLtrs,
        "Chemical Admixture",
        "PCE High-Range Superplasticizer (Liquid)"
      ),
    ];
  }, [processedData, activeMixProps]);

  // Toggle PO row expansion
  const togglePO = (orderNum: string) => {
    setExpandedPOs((prev) => ({ ...prev, [orderNum]: !prev[orderNum] }));
  };

  // Expand all / Collapse all
  const toggleAllPOs = () => {
    const allExpanded = Object.keys(expandedPOs).length === processedData.poList.length;
    if (allExpanded) {
      setExpandedPOs({});
    } else {
      const next: Record<string, boolean> = {};
      processedData.poList.forEach((po) => {
        next[po.order_number] = true;
      });
      setExpandedPOs(next);
    }
  };

  // Export to Excel
  const handleExportExcel = () => {
    const rows = processedData.elementsList.map((el, idx) => ({
      sno: idx + 1,
      po_number: el.order_number,
      casting_date: el.effective_date,
      mark: el.mark,
      type: el.type || el.sub_type || "Element",
      status: el.is_casted ? "Casted" : el.status || "Planned",
      grade: el.grade,
      volume_cum: Number(el.volume_cum.toFixed(3)),
      steel_kg: Math.round(el.steel_mt * 1000),
      steel_mt: Number(el.steel_mt.toFixed(4)),
      cement_mt: Number(el.cement_mt.toFixed(4)),
      cement_bags: Math.round((el.cement_mt * 1000) / 50),
      agg_12_mt: Number(el.agg_12_mt.toFixed(4)),
      agg_20_mt: Number(el.agg_20_mt.toFixed(4)),
      total_agg_mt: Number((el.agg_12_mt + el.agg_20_mt).toFixed(4)),
      sand_mt: Number(el.sand_mt.toFixed(4)),
      flyash_mt: Number(el.flyash_mt.toFixed(4)),
      admixture_ltrs: Number(el.admixture_ltrs.toFixed(2)),
    }));

    const cols = [
      { header: "S.No", key: "sno" },
      { header: "PO Number", key: "po_number" },
      { header: "Casting Date", key: "casting_date" },
      { header: "Element Mark", key: "mark" },
      { header: "Element Type", key: "type" },
      { header: "Status", key: "status" },
      { header: "Concrete Grade", key: "grade" },
      { header: "Volume (CUM)", key: "volume_cum" },
      { header: "Steel (kg)", key: "steel_kg" },
      { header: "Steel (Tn)", key: "steel_mt" },
      { header: "Cement (Tn)", key: "cement_mt" },
      { header: "Cement (Bags)", key: "cement_bags" },
      { header: "12.5mm Agg (Tn)", key: "agg_12_mt" },
      { header: "20mm Agg (Tn)", key: "agg_20_mt" },
      { header: "Total Agg (Tn)", key: "total_agg_mt" },
      { header: "M-Sand (Tn)", key: "sand_mt" },
      { header: "Flyash (Tn)", key: "flyash_mt" },
      { header: "Admixture (Ltrs)", key: "admixture_ltrs" },
    ];

    const projLabel = selectedProject
      ? `${selectedProject.project_code}_${selectedProject.project_name.replace(/\s+/g, "_")}`
      : selectedProjectCode !== "ALL"
      ? selectedProjectCode
      : "All_Projects";

    const dateSuffix = startDate || endDate ? `_${startDate || "Start"}_to_${endDate || "Today"}` : "_All_Time";
    exportRowsToExcel(rows as any[], cols as any[], `Production_Material_Report_${projLabel}${dateSuffix}.xlsx`);
  };

  return (
    <div className="flex flex-col min-h-screen">
      {/* ── UNIFIED SINGLE-LINE FILTER & ACTION TOOLBAR ── */}
      <div className="p-4 pb-2 space-y-3">
        <div className="bg-card border border-border p-2 sm:p-2.5 rounded-sm shadow-2xs flex flex-wrap items-center gap-2 text-xs">
          {/* Project Filter */}
          <div className="w-56 shrink-0">
            <Select value={selectedProjectCode} onValueChange={setSelectedProjectCode}>
              <SelectTrigger className="h-8 text-xs bg-background font-medium">
                <div className="flex items-center gap-1.5 truncate">
                  <Building2 className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                  <SelectValue placeholder="All Active Projects" />
                </div>
              </SelectTrigger>
              <SelectContent className="max-h-80">
                <SelectItem value="ALL" className="text-xs">All Active Projects</SelectItem>
                {dbProjects.map((p: any) => (
                  <SelectItem key={p.id || p.project_code} value={p.project_code || p.code || p.id} className="text-xs">
                    {p.project_code} - {p.project_name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Scope: All Scope vs Casted Actual vs In Progress */}
          <div className="w-48 shrink-0">
            <Select value={scopeFilter} onValueChange={(val: any) => setScopeFilter(val)}>
              <SelectTrigger className="h-8 text-xs bg-background font-medium">
                <div className="flex items-center gap-1.5 truncate">
                  <Filter className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                  <SelectValue />
                </div>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all" className="text-xs">
                  <div className="flex items-center gap-1.5">
                    <Layers className="h-3 w-3 text-blue-600" />
                    <span>All Scope (Planned & Casted)</span>
                  </div>
                </SelectItem>
                <SelectItem value="casted" className="text-xs">
                  <div className="flex items-center gap-1.5">
                    <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                    <span>Casted Till Now (Actual Only)</span>
                  </div>
                </SelectItem>
                <SelectItem value="planned" className="text-xs">
                  <div className="flex items-center gap-1.5">
                    <Clock className="h-3 w-3 text-amber-600" />
                    <span>Planned / In Production</span>
                  </div>
                </SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Specific PO Filter */}
          <div className="w-36 shrink-0">
            <Select value={selectedPOFilter} onValueChange={setSelectedPOFilter}>
              <SelectTrigger className="h-8 text-xs bg-background font-medium">
                <SelectValue placeholder="All Orders" />
              </SelectTrigger>
              <SelectContent className="max-h-72">
                <SelectItem value="ALL" className="text-xs">All Orders</SelectItem>
                {availablePOsForDropdown.map((num) => (
                  <SelectItem key={num} value={num} className="text-xs">
                    {num}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* HR Module Date Range Picker */}
          <div className="w-56 shrink-0">
            <DateRangePicker
              date={dateRange}
              setDate={setDateRange}
              placeholder="All Dates (Pick range)"
              className="w-full [&>button]:h-8 [&>button]:text-xs [&>button]:font-normal"
            />
          </div>

          {/* Search Input */}
          <div className="relative flex-1 min-w-[150px] max-w-xs">
            <Search className="absolute left-2.5 top-2 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              className="h-8 pl-8 text-xs bg-background"
              placeholder="Search PO#, Project, Mark..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          {/* Reset Button */}
          <Button
            variant="ghost"
            size="sm"
            className="h-8 text-xs font-semibold uppercase tracking-wider text-muted-foreground px-2 hover:bg-muted"
            onClick={() => {
              setDateRange(undefined);
              setSearchQuery("");
              setSelectedProjectCode("ALL");
              setSelectedPOFilter("ALL");
              setScopeFilter("all");
            }}
          >
            Reset
          </Button>

          {/* Action Buttons: Print Statement & Export Excel */}
          <div className="ml-auto flex items-center gap-2 shrink-0">
            <Button
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 font-medium text-xs tracking-wider"
              onClick={() => window.print()}
            >
              <Printer className="h-3.5 w-3.5" /> Print Statement
            </Button>
            <Button
              size="sm"
              className="h-8 gap-1.5 bg-primary text-primary-foreground font-medium text-xs tracking-wider px-3"
              onClick={handleExportExcel}
              disabled={processedData.elementsList.length === 0 && processedData.poList.length === 0}
            >
              <FileSpreadsheet className="h-3.5 w-3.5" /> Export Excel
            </Button>
          </div>
        </div>

        {/* ── SUMMARY KPI METRIC CARDS ── */}
        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-3">
          {/* Card 1: Concrete Volume */}
          <Card className="border-border shadow-xs bg-card">
            <CardContent className="p-4">
              <div className="flex items-center justify-between text-muted-foreground mb-1.5">
                <span className="text-[11px] font-bold uppercase tracking-wider mono">
                  {scopeFilter === "casted" ? "Volume Casted" : "Concrete Volume"}
                </span>
                <Box className="h-4 w-4 text-amber-500" />
              </div>
              <div className="text-xl font-bold font-mono tracking-tight text-foreground">
                {processedData.totals.concreteVolume.toFixed(2)}{" "}
                <span className="text-xs font-normal text-muted-foreground">CUM</span>
              </div>
              <div className="mt-1 text-[11px] text-muted-foreground truncate">
                {processedData.totals.elementsCount} elements total
                {scopeFilter === "all" && processedData.totals.castedCount > 0 && (
                  <span className="text-emerald-600 font-semibold ml-1">
                    ({processedData.totals.castedVolume.toFixed(1)} m³ casted)
                  </span>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Card 2: Reinforcement Steel */}
          <Card className="border-border shadow-xs bg-card">
            <CardContent className="p-4">
              <div className="flex items-center justify-between text-muted-foreground mb-1.5">
                <span className="text-[11px] font-bold uppercase tracking-wider mono">Steel Rebar</span>
                <Layers className="h-4 w-4 text-blue-500" />
              </div>
              <div className="text-xl font-bold font-mono tracking-tight text-foreground">
                {processedData.totals.steelMT.toFixed(2)}{" "}
                <span className="text-xs font-normal text-muted-foreground">Tn</span>
              </div>
              <div className="mt-1 text-[11px] text-muted-foreground truncate">
                {(processedData.totals.steelMT * 1000).toLocaleString("en-IN")} kg total
              </div>
            </CardContent>
          </Card>

          {/* Card 3: Cement */}
          <Card className="border-border shadow-xs bg-card">
            <CardContent className="p-4">
              <div className="flex items-center justify-between text-muted-foreground mb-1.5">
                <span className="text-[11px] font-bold uppercase tracking-wider mono">Cement (Mix)</span>
                <Building2 className="h-4 w-4 text-slate-500" />
              </div>
              <div className="text-xl font-bold font-mono tracking-tight text-foreground">
                {processedData.totals.cementMT.toFixed(2)}{" "}
                <span className="text-xs font-normal text-muted-foreground">Tn</span>
              </div>
              <div className="mt-1 text-[11px] text-muted-foreground truncate">
                ~{processedData.totals.cementBags.toLocaleString("en-IN")} bags (50kg)
              </div>
            </CardContent>
          </Card>

          {/* Card 4: Coarse Aggregates */}
          <Card className="border-border shadow-xs bg-card">
            <CardContent className="p-4">
              <div className="flex items-center justify-between text-muted-foreground mb-1.5">
                <span className="text-[11px] font-bold uppercase tracking-wider mono">Aggregates (12+20)</span>
                <Truck className="h-4 w-4 text-indigo-500" />
              </div>
              <div className="text-xl font-bold font-mono tracking-tight text-foreground">
                {processedData.totals.totalAggregatesMT.toFixed(2)}{" "}
                <span className="text-xs font-normal text-muted-foreground">Tn</span>
              </div>
              <div className="mt-1 text-[11px] text-muted-foreground truncate">
                12.5mm: {processedData.totals.agg12MT.toFixed(1)}T · 20mm: {processedData.totals.agg20MT.toFixed(1)}T
              </div>
            </CardContent>
          </Card>

          {/* Card 5: Fine Aggregate / M-Sand */}
          <Card className="border-border shadow-xs bg-card">
            <CardContent className="p-4">
              <div className="flex items-center justify-between text-muted-foreground mb-1.5">
                <span className="text-[11px] font-bold uppercase tracking-wider mono">M-Sand & Flyash</span>
                <Layers className="h-4 w-4 text-orange-500" />
              </div>
              <div className="text-xl font-bold font-mono tracking-tight text-foreground">
                {(processedData.totals.sandMT + processedData.totals.flyashMT).toFixed(2)}{" "}
                <span className="text-xs font-normal text-muted-foreground">Tn</span>
              </div>
              <div className="mt-1 text-[11px] text-muted-foreground truncate">
                Sand: {processedData.totals.sandMT.toFixed(1)}T · Flyash: {processedData.totals.flyashMT.toFixed(1)}T
              </div>
            </CardContent>
          </Card>

          {/* Card 6: Admixtures & POs */}
          <Card className="border-border shadow-xs bg-card">
            <CardContent className="p-4">
              <div className="flex items-center justify-between text-muted-foreground mb-1.5">
                <span className="text-[11px] font-bold uppercase tracking-wider mono">Admixtures</span>
                <Droplets className="h-4 w-4 text-cyan-500" />
              </div>
              <div className="text-xl font-bold font-mono tracking-tight text-foreground">
                {processedData.totals.admixtureLtrs.toFixed(1)}{" "}
                <span className="text-xs font-normal text-muted-foreground">Ltrs</span>
              </div>
              <div className="mt-1 text-[11px] text-muted-foreground truncate">
                Across {processedData.totals.posCount} Production Orders
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* ── MAIN REPORT CONTENT TABS ── */}
      <div className="p-4 pt-0">
        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full space-y-4">
          <TabsList className="bg-muted/60 p-1 border border-border/80 rounded-md">
            <TabsTrigger className="text-xs md:text-sm h-8" value="materials">
              Raw Materials Breakdown (BOM)
            </TabsTrigger>
            <TabsTrigger className="text-xs md:text-sm h-8" value="po_ledger">
              Production Order-Wise Details ({processedData.poList.length})
            </TabsTrigger>
            <TabsTrigger className="text-xs md:text-sm h-8" value="elements">
              Element Casting Register ({processedData.elementsList.length})
            </TabsTrigger>
          </TabsList>

          {/* ══════════════════════════════════════════════════════════════
              TAB 1: COMPLETE RAW MATERIALS BREAKDOWN (BOM RECONCILIATION)
              ══════════════════════════════════════════════════════════════ */}
          <TabsContent value="materials" className="space-y-4">
            <div className="border border-border rounded-sm bg-card overflow-hidden shadow-xs">
              <div className="p-4 bg-muted/20 border-b border-border flex flex-wrap justify-between items-center gap-3">
                <div>
                  <h3 className="text-sm font-bold text-foreground">
                    Project Material Consumption & Design Mix Reconciliation
                  </h3>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Calculated granular raw materials derived from concrete grade mix proportions (M30, M40, M50, etc.) and steel reinforcement.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="outline" className="font-mono text-xs">
                    Total Volume: {processedData.totals.concreteVolume.toFixed(2)} CUM
                  </Badge>
                  {selectedProject && (
                    <Badge variant="secondary" className="font-mono text-xs">
                      {selectedProject.project_code} - {selectedProject.project_name}
                    </Badge>
                  )}
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-7 text-xs gap-1.5 font-medium ml-2 border-border"
                    onClick={() => setShowMixReference(!showMixReference)}
                  >
                    {showMixReference ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                    <span>{showMixReference ? "Hide Ratio Spec" : "View Design Mix Ratio"}</span>
                  </Button>
                </div>
              </div>

              {/* ── EXPANDABLE DESIGN MIX REFERENCE CARD (Matches User Reference Table) ── */}
              {showMixReference && (
                <div className="p-4 bg-amber-50/20 dark:bg-amber-950/10 border-b border-border space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold uppercase tracking-wider text-amber-900 dark:text-amber-200 mono flex items-center gap-1.5">
                        <Info className="h-3.5 w-3.5 text-amber-600" />
                        Design Mix Proportions Reference (Per M³)
                      </span>
                      <Badge variant="outline" className="text-[10px] font-mono">
                        Standard Mix Ratio Master
                      </Badge>
                    </div>
                    <span className="text-[11px] text-muted-foreground">
                      Rates applied automatically based on element concrete grade
                    </span>
                  </div>

                  <div className="overflow-x-auto border border-border rounded-sm bg-background">
                    <table className="w-full text-xs text-left border-collapse">
                      <thead className="bg-amber-100/60 dark:bg-amber-950/40 text-amber-950 dark:text-amber-200 border-b border-border text-[11px] font-bold uppercase tracking-wider">
                        <tr>
                          <th className="px-4 py-2.5 border-r border-border">RAW MATERIALS</th>
                          <th className="px-4 py-2.5 border-r border-border text-center">UNIT</th>
                          <th className="px-4 py-2.5 border-r border-border text-right font-mono">M30</th>
                          <th className="px-4 py-2.5 border-r border-border text-right font-mono">M40</th>
                          <th className="px-4 py-2.5 border-r border-border text-right font-mono">M50</th>
                          <th className="px-4 py-2.5 border-r border-border text-right font-mono text-primary font-bold">
                            M50-HCS
                          </th>
                          <th className="px-4 py-2.5 border-r border-border text-right font-mono">M60</th>
                          <th className="px-4 py-2 text-right font-mono">M80</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border font-mono text-xs">
                        {DEFAULT_DESIGN_MIX_PROPORTIONS.map((dm) => (
                          <tr key={dm.id} className="hover:bg-muted/20">
                            <td className="px-4 py-2 border-r border-border font-sans font-semibold text-foreground">
                              {dm.item}
                            </td>
                            <td className="px-4 py-2 border-r border-border text-center font-bold text-muted-foreground">
                              {dm.unit}
                            </td>
                            <td className="px-4 py-2 border-r border-border text-right">{dm.grades.M30 ?? "—"}</td>
                            <td className="px-4 py-2 border-r border-border text-right font-bold text-foreground">
                              {dm.grades.M40 ?? "—"}
                            </td>
                            <td className="px-4 py-2 border-r border-border text-right">{dm.grades.M50 ?? "—"}</td>
                            <td className="px-4 py-2 border-r border-border text-right font-bold text-primary">
                              {dm.grades["M50-HCS"] === 0 ? "—" : dm.grades["M50-HCS"] ?? "—"}
                            </td>
                            <td className="px-4 py-2 border-r border-border text-right">
                              {dm.grades.M60 === 0 ? "—" : dm.grades.M60 ?? "—"}
                            </td>
                            <td className="px-4 py-2 text-right">
                              {dm.grades.M80 === 0 ? "—" : dm.grades.M80 ?? "—"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* ── BOM TABLE RECONCILIATION ── */}
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left border-collapse">
                  <thead className="bg-zinc-50 dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 font-bold uppercase tracking-wider text-[10px]">
                    <tr>
                      <th className="px-4 py-3 border-r border-border w-10 text-center">#</th>
                      <th className="px-4 py-3 border-r border-border">Raw Material Name</th>
                      <th className="px-4 py-3 border-r border-border">Category</th>
                      <th className="px-4 py-3 border-r border-border text-center">Unit</th>
                      {Object.keys(processedData.gradeVolumeMap).sort().map((g) => (
                        <th key={g} className="px-4 py-3 border-r border-border text-right min-w-[130px]">
                          <div>{g}</div>
                          <div className="text-[10px] font-normal text-muted-foreground font-mono">
                            ({processedData.gradeVolumeMap[g].toFixed(1)} m³)
                          </div>
                        </th>
                      ))}
                      <th className="px-4 py-3 text-right bg-primary/5 font-extrabold text-foreground min-w-[120px]">
                        Total Quantity
                      </th>
                      <th className="px-4 py-3 text-left border-l border-border min-w-[180px]">
                        Remarks / Packing Equivalent
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {materialSummaryRows.map((row, idx) => {
                      const isSub = row.isSubtotal;
                      return (
                        <tr
                          key={row.item}
                          className={`transition-colors ${
                            isSub
                              ? "bg-muted/40 font-bold border-t border-b border-border/80"
                              : "hover:bg-muted/30"
                          }`}
                        >
                          <td className="px-4 py-3 border-r border-border font-mono text-muted-foreground w-10 text-center">
                            {isSub ? "•" : idx + 1}
                          </td>
                          <td className={`px-4 py-3 border-r border-border ${isSub ? "font-bold text-foreground" : "font-semibold text-foreground"}`}>
                            {row.item}
                          </td>
                          <td className="px-4 py-3 border-r border-border text-muted-foreground">
                            <Badge
                              variant={isSub ? "default" : "secondary"}
                              className={`text-[10px] font-normal ${isSub ? "bg-primary/10 text-primary border-primary/20" : ""}`}
                            >
                              {row.category}
                            </Badge>
                          </td>
                          <td className="px-4 py-3 border-r border-border text-center font-mono font-bold text-muted-foreground">
                            {row.unit}
                          </td>

                          {/* Grade Breakdown Columns with Mix Proportion Rate Subtitle */}
                          {Object.keys(processedData.gradeVolumeMap).sort().map((g) => {
                            const val = row.gradeBreakdown[g];
                            const rate = row.ratePerGrade?.[g] ?? (row.isSteel ? null : getMixProportion(row.item, g));
                            const vol = processedData.gradeVolumeMap[g] || 0;

                            return (
                              <td key={g} className="px-4 py-3 border-r border-border text-right font-mono">
                                {val !== undefined && val > 0 ? (
                                  <div>
                                    <div className="font-semibold text-foreground">
                                      {val.toLocaleString("en-IN", {
                                        minimumFractionDigits: row.unit === "Ltrs" ? 1 : 3,
                                        maximumFractionDigits: row.unit === "Ltrs" ? 1 : 3,
                                      })}
                                    </div>
                                    <div className="text-[10px] text-muted-foreground font-sans">
                                      {row.isSteel
                                        ? `@ ${((val * 1000) / (vol || 1)).toFixed(1)} kg/m³`
                                        : rate !== null
                                        ? `@ ${Number(rate).toFixed(row.unit === "Ltrs" ? 1 : 3)} ${row.unit}/m³`
                                        : ""}
                                    </div>
                                  </div>
                                ) : (
                                  <span className="text-muted-foreground/60">—</span>
                                )}
                              </td>
                            );
                          })}

                          {/* Total Quantity */}
                          <td className="px-4 py-3 text-right font-mono font-bold bg-primary/5 text-foreground">
                            {row.totalQty.toLocaleString("en-IN", {
                              minimumFractionDigits: row.unit === "Ltrs" ? 1 : 3,
                              maximumFractionDigits: row.unit === "Ltrs" ? 1 : 3,
                            })}{" "}
                            <span className="text-[10px] text-muted-foreground">{row.unit}</span>
                          </td>

                          {/* Remarks / Packing Equivalent */}
                          <td className="px-4 py-3 text-left border-l border-border text-xs text-muted-foreground">
                            {row.remarks || "—"}
                          </td>
                        </tr>
                      );
                    })}

                    {materialSummaryRows.length === 0 && (
                      <tr>
                        <td colSpan={7} className="py-8 text-center text-muted-foreground">
                          No material consumption records found.
                        </td>
                      </tr>
                    )}
                  </tbody>
                  <tfoot className="bg-muted/50 font-bold border-t-2 border-border">
                    <tr>
                      <td colSpan={4} className="px-4 py-3 text-right uppercase tracking-wider text-[11px]">
                        Concrete Volume Total:
                      </td>
                      {Object.keys(processedData.gradeVolumeMap).sort().map((g) => (
                        <td key={g} className="px-4 py-3 text-right font-mono text-foreground font-bold">
                          {processedData.gradeVolumeMap[g].toFixed(2)} m³
                        </td>
                      ))}
                      <td className="px-4 py-3 text-right font-mono text-foreground text-sm font-extrabold bg-primary/10">
                        {processedData.totals.concreteVolume.toFixed(2)} CUM
                      </td>
                      <td className="px-4 py-3 text-left border-l border-border text-[11px] text-muted-foreground font-normal">
                        Total Casted Scope
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          </TabsContent>

          {/* ══════════════════════════════════════════════════════════════
              TAB 2: PRODUCTION ORDER-WISE DETAILED BREAKDOWN & DRILLDOWN
              ══════════════════════════════════════════════════════════════ */}
          <TabsContent value="po_ledger" className="space-y-4">
            <div className="flex justify-between items-center mb-1">
              <p className="text-xs text-muted-foreground">
                Showing {processedData.poList.length} Production Orders. Click on any PO row to expand the element-level breakdown.
              </p>
              <Button variant="outline" size="sm" className="h-7 text-xs" onClick={toggleAllPOs}>
                {Object.keys(expandedPOs).length === processedData.poList.length && processedData.poList.length > 0
                  ? "Collapse All"
                  : "Expand All"}
              </Button>
            </div>

            <div className="border border-border rounded-sm bg-card overflow-hidden shadow-xs">
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left border-collapse">
                  <thead className="bg-zinc-50 dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 font-bold uppercase tracking-wider text-[10px]">
                    <tr>
                      <th className="px-3 py-3 w-8 border-r border-border text-center"></th>
                      <th className="px-4 py-3 border-r border-border">Order Number</th>
                      <th className="px-4 py-3 border-r border-border">Date / Bay</th>
                      <th className="px-4 py-3 border-r border-border text-center">Status</th>
                      <th className="px-4 py-3 border-r border-border text-center">Elements</th>
                      <th className="px-4 py-3 border-r border-border text-right">Concrete (CUM)</th>
                      <th className="px-4 py-3 border-r border-border text-right">Steel (Tn)</th>
                      <th className="px-4 py-3 border-r border-border text-right">Cement (Tn)</th>
                      <th className="px-4 py-3 border-r border-border text-right">12.5mm Agg (Tn)</th>
                      <th className="px-4 py-3 border-r border-border text-right">20mm Agg (Tn)</th>
                      <th className="px-4 py-3 border-r border-border text-right">M-Sand (Tn)</th>
                      <th className="px-4 py-3 border-r border-border text-right">Flyash (Tn)</th>
                      <th className="px-4 py-3 text-right">Admixture (L)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {processedData.poList.map((po) => {
                      const isExpanded = !!expandedPOs[po.order_number];
                      const hasElements = po.elements && po.elements.length > 0;
                      return (
                        <Fragment key={po.id || po.order_number}>
                          <tr
                            className={`cursor-pointer transition-colors ${
                              isExpanded ? "bg-muted/50 font-medium" : "hover:bg-muted/30"
                            }`}
                            onClick={() => togglePO(po.order_number)}
                          >
                            <td className="px-3 py-3 w-8 border-r border-border text-center text-muted-foreground">
                              {hasElements ? (
                                isExpanded ? (
                                  <ChevronDown className="h-4 w-4 inline-block" />
                                ) : (
                                  <ChevronRight className="h-4 w-4 inline-block" />
                                )
                              ) : (
                                <span className="text-muted-foreground text-[10px]">•</span>
                              )}
                            </td>
                            <td className="px-4 py-3 border-r border-border font-bold text-foreground">
                              {po.order_number}
                              {po.project && (
                                <span className="block text-[10px] text-muted-foreground font-normal">
                                  {po.project}
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-3 border-r border-border text-muted-foreground font-mono">
                              <div>{po.effective_date}</div>
                              {po.bay && (
                                <span className="text-[10px] font-sans text-muted-foreground">
                                  {po.bay}
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-3 border-r border-border text-center">
                              <StatusBadge status={po.status || "Planned"} />
                            </td>
                            <td className="px-4 py-3 border-r border-border text-center font-mono">
                              <span className="font-bold text-foreground">{po.active_elements_count}</span>
                              <span className="text-muted-foreground"> / {po.total_elements_in_po}</span>
                            </td>
                            <td className="px-4 py-3 border-r border-border text-right font-mono font-bold text-foreground">
                              {po.volume_cum.toFixed(2)}
                            </td>
                            <td className="px-4 py-3 border-r border-border text-right font-mono text-foreground">
                              {po.steel_mt.toFixed(3)}
                            </td>
                            <td className="px-4 py-3 border-r border-border text-right font-mono text-muted-foreground">
                              {po.cement_mt.toFixed(3)}
                            </td>
                            <td className="px-4 py-3 border-r border-border text-right font-mono text-muted-foreground">
                              {po.agg_12_mt.toFixed(3)}
                            </td>
                            <td className="px-4 py-3 border-r border-border text-right font-mono text-muted-foreground">
                              {po.agg_20_mt.toFixed(3)}
                            </td>
                            <td className="px-4 py-3 border-r border-border text-right font-mono text-muted-foreground">
                              {po.sand_mt.toFixed(3)}
                            </td>
                            <td className="px-4 py-3 border-r border-border text-right font-mono text-muted-foreground">
                              {po.flyash_mt.toFixed(3)}
                            </td>
                            <td className="px-4 py-3 text-right font-mono text-muted-foreground">
                              {po.admixture_ltrs.toFixed(1)}
                            </td>
                          </tr>

                          {/* ── EXPANDED SUB-TABLE FOR PO ELEMENTS ── */}
                          {isExpanded && hasElements && (
                            <tr key={`${po.id || po.order_number}_sub`} className="bg-muted/20">
                              <td colSpan={13} className="p-4 border-b border-border">
                                <div className="border border-border/80 rounded bg-background p-3 shadow-2xs space-y-2">
                                  <div className="flex justify-between items-center text-xs font-semibold text-foreground pb-2 border-b border-border">
                                    <span>Elements in {po.order_number} ({po.elements.length} entries)</span>
                                    <span className="text-muted-foreground text-[11px] mono">
                                      Total Concrete: {po.volume_cum.toFixed(2)} m³ | Total Steel: {po.steel_mt.toFixed(3)} Tn
                                    </span>
                                  </div>
                                  <table className="w-full text-xs text-left">
                                    <thead className="bg-muted/40 text-[10px] uppercase font-bold text-muted-foreground">
                                      <tr>
                                        <th className="py-2 px-3">Mark</th>
                                        <th className="py-2 px-3">Type</th>
                                        <th className="py-2 px-3 text-center">Status</th>
                                        <th className="py-2 px-3 text-center">Grade</th>
                                        <th className="py-2 px-3 text-right">Vol (CUM)</th>
                                        <th className="py-2 px-3 text-right">Steel (kg)</th>
                                        <th className="py-2 px-3 text-right">Cement (kg)</th>
                                        <th className="py-2 px-3 text-right">Agg 12.5 (kg)</th>
                                        <th className="py-2 px-3 text-right">Agg 20 (kg)</th>
                                        <th className="py-2 px-3 text-right">M-Sand (kg)</th>
                                        <th className="py-2 px-3 text-right font-semibold text-foreground">Flyash (kg)</th>
                                        <th className="py-2 px-3 text-right">Admix (L)</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-border/60">
                                      {po.elements.map((el: any) => (
                                        <tr key={el.id} className="hover:bg-muted/30">
                                          <td className="py-1.5 px-3 font-bold font-mono text-foreground">{el.mark}</td>
                                          <td className="py-1.5 px-3 text-muted-foreground">{el.type || el.sub_type || "Element"}</td>
                                          <td className="py-1.5 px-3 text-center">
                                            <StatusBadge status={el.is_casted ? "Casted" : el.status || "Planned"} />
                                          </td>
                                          <td className="py-1.5 px-3 text-center font-mono">
                                            <Badge variant="outline" className="text-[10px]">{el.grade}</Badge>
                                          </td>
                                          <td className="py-1.5 px-3 text-right font-mono font-semibold">{el.volume_cum.toFixed(3)}</td>
                                          <td className="py-1.5 px-3 text-right font-mono">{Math.round(el.steel_mt * 1000)}</td>
                                          <td className="py-1.5 px-3 text-right font-mono text-muted-foreground">{Math.round(el.cement_mt * 1000)}</td>
                                          <td className="py-1.5 px-3 text-right font-mono text-muted-foreground">{Math.round(el.agg_12_mt * 1000)}</td>
                                          <td className="py-1.5 px-3 text-right font-mono text-muted-foreground">{Math.round(el.agg_20_mt * 1000)}</td>
                                          <td className="py-1.5 px-3 text-right font-mono text-muted-foreground">{Math.round(el.sand_mt * 1000)}</td>
                                          <td className="py-1.5 px-3 text-right font-mono text-foreground font-medium">{Math.round(el.flyash_mt * 1000)}</td>
                                          <td className="py-1.5 px-3 text-right font-mono text-muted-foreground">{el.admixture_ltrs.toFixed(2)}</td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      );
                    })}
                    {processedData.poList.length === 0 && (
                      <tr>
                        <td colSpan={13} className="py-12 text-center text-muted-foreground">
                          {poLoading
                            ? "Loading production orders and elements..."
                            : "No production orders found matching the selected project and filters."}
                        </td>
                      </tr>
                    )}
                  </tbody>
                  <tfoot className="bg-muted/40 font-bold border-t border-border">
                    <tr>
                      <td colSpan={4} className="px-4 py-3 text-right uppercase tracking-wider text-[11px]">
                        Overall Period Totals:
                      </td>
                      <td className="px-4 py-3 text-center font-mono text-foreground">
                        {processedData.totals.elementsCount}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-foreground font-extrabold text-sm">
                        {processedData.totals.concreteVolume.toFixed(2)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-foreground font-bold">
                        {processedData.totals.steelMT.toFixed(2)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-foreground">
                        {processedData.totals.cementMT.toFixed(2)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-foreground">
                        {processedData.totals.agg12MT.toFixed(2)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-foreground">
                        {processedData.totals.agg20MT.toFixed(2)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-foreground">
                        {processedData.totals.sandMT.toFixed(2)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-foreground">
                        {processedData.totals.flyashMT.toFixed(2)}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-foreground">
                        {processedData.totals.admixtureLtrs.toFixed(1)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          </TabsContent>

          {/* ══════════════════════════════════════════════════════════════
              TAB 3: ELEMENT CASTING LOG REGISTER
              ══════════════════════════════════════════════════════════════ */}
          <TabsContent value="elements" className="space-y-4">
            <div className="border border-border rounded-sm bg-card overflow-hidden shadow-xs">
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left border-collapse">
                  <thead className="bg-zinc-50 dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 font-bold uppercase tracking-wider text-[10px]">
                    <tr>
                      <th className="px-3 py-3 border-r border-border text-center">#</th>
                      <th className="px-4 py-3 border-r border-border">Casting Date</th>
                      <th className="px-4 py-3 border-r border-border">PO Reference</th>
                      <th className="px-4 py-3 border-r border-border">Element Mark</th>
                      <th className="px-4 py-3 border-r border-border">Element Type</th>
                      <th className="px-4 py-3 border-r border-border text-center">Status</th>
                      <th className="px-4 py-3 border-r border-border text-center">Grade</th>
                      <th className="px-4 py-3 border-r border-border text-right">Volume (CUM)</th>
                      <th className="px-4 py-3 border-r border-border text-right">Steel (kg)</th>
                      <th className="px-4 py-3 border-r border-border text-right">Cement (kg)</th>
                      <th className="px-4 py-3 border-r border-border text-right">Agg 12.5 (kg)</th>
                      <th className="px-4 py-3 border-r border-border text-right">Agg 20 (kg)</th>
                      <th className="px-4 py-3 border-r border-border text-right">M-Sand (kg)</th>
                      <th className="px-4 py-3 border-r border-border text-right font-bold text-foreground">Flyash (kg)</th>
                      <th className="px-4 py-3 text-right">Admixture (L)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {processedData.elementsList.map((el, idx) => (
                      <tr key={el.id || `${el.mark}_${idx}`} className="hover:bg-muted/30 transition-colors">
                        <td className="px-3 py-2.5 border-r border-border font-mono text-muted-foreground text-center">
                          {idx + 1}
                        </td>
                        <td className="px-4 py-2.5 border-r border-border font-mono text-foreground font-semibold">
                          {el.effective_date}
                        </td>
                        <td className="px-4 py-2.5 border-r border-border font-bold text-foreground">
                          {el.order_number}
                        </td>
                        <td className="px-4 py-2.5 border-r border-border font-mono font-bold text-foreground">
                          {el.mark}
                        </td>
                        <td className="px-4 py-2.5 border-r border-border text-muted-foreground">
                          {el.type || el.sub_type || "Element"}
                        </td>
                        <td className="px-4 py-2.5 border-r border-border text-center">
                          <StatusBadge status={el.is_casted ? "Casted" : el.status || "Planned"} />
                        </td>
                        <td className="px-4 py-2.5 border-r border-border text-center font-mono">
                          <Badge variant="outline" className="text-[10px]">{el.grade}</Badge>
                        </td>
                        <td className="px-4 py-2.5 border-r border-border text-right font-mono font-bold text-foreground">
                          {el.volume_cum.toFixed(3)}
                        </td>
                        <td className="px-4 py-2.5 border-r border-border text-right font-mono">
                          {Math.round(el.steel_mt * 1000)}
                        </td>
                        <td className="px-4 py-2.5 border-r border-border text-right font-mono text-muted-foreground">
                          {Math.round(el.cement_mt * 1000)}
                        </td>
                        <td className="px-4 py-2.5 border-r border-border text-right font-mono text-muted-foreground">
                          {Math.round(el.agg_12_mt * 1000)}
                        </td>
                        <td className="px-4 py-2.5 border-r border-border text-right font-mono text-muted-foreground">
                          {Math.round(el.agg_20_mt * 1000)}
                        </td>
                        <td className="px-4 py-2.5 border-r border-border text-right font-mono text-muted-foreground">
                          {Math.round(el.sand_mt * 1000)}
                        </td>
                        <td className="px-4 py-2.5 border-r border-border text-right font-mono text-foreground font-medium">
                          {Math.round(el.flyash_mt * 1000)}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono text-muted-foreground">
                          {el.admixture_ltrs.toFixed(2)}
                        </td>
                      </tr>
                    ))}
                    {processedData.elementsList.length === 0 && (
                      <tr>
                        <td colSpan={15} className="py-12 text-center text-muted-foreground">
                          No production elements match the selected project and date range filters.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}
