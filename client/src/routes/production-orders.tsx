import { createFileRoute, Link, Outlet, useMatchRoute, useNavigate } from "@tanstack/react-router";
import { PageHeader, StatCard } from "@/components/PageHeader";
import { StatusBadge } from "@/components/StatusBadge";
import { useState, useEffect, useMemo, Fragment } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Label } from "@/components/ui/label";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card";
import { PieChart, Pie, Cell, Tooltip as RechartsTooltip, ResponsiveContainer } from "recharts";
import { Plus, Edit, ExternalLink, Trash2, Presentation, ShoppingCart, ChevronDown, ChevronRight, FileText, Calendar, Printer, TrendingUp, Layers, Activity, Calculator, Search, Filter, ClipboardList, Building2, BadgePercent, RotateCcw, Lock, Save, ArrowLeft, Sparkles, SlidersHorizontal, Check } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { getAllProjectRates, saveAllProjectRates, getProjectRate, DEFAULT_PROJECT_RATES, DEFAULT_MOULD_RATE_TYPES, normalizeProjectRate, type ProjectProductionRate, type MouldRateType } from "@/lib/project-rates";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { supabase } from "@/integrations/supabase/client";
import { sanitizeElementSteelMatValues, isCorruptedActualReinMT } from "@/lib/inventory-service";
import { getElementDesignSteelKg } from "@/lib/steel-units";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { generateNextPoNumber } from "@/utils/poSequence";
import { DEFAULT_RATES, fetchDynamicRates, getRatesAsOf } from "@/utils/costingCalculator";
import { calculateElementActiveMargin } from "@/utils/marginSnapshot";
import { validateAndDeductCastingStock } from "@/lib/inventory-service";
import { safeUpdateProjectElement } from "./production-orders.$orderId";
import {
  ColumnFilterHeader,
  applyColumnFilters,
  emptyColumnFilterState,
  type ColumnFilterState,
} from "@/components/ui/column-filter";
function mapToPOStatus(status: string) {
  if (!status || status === "Planned" || status === "Not Started") return "Planned";
  if (status === "In Production" || status === "Mould Prepared" || status === "Steel Tied") return "In Production";
  return "Casted";
}
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { initialSubcontractors } from "@/routes/subcontractor-master";
export const Route = createFileRoute("/production-orders")({
  head: () => ({ meta: [{ title: "Production Orders · Precast ERP" }] }),
  component: ProductionOrdersPage,
});

function ProductionOrdersPage() {
  const matchRoute = useMatchRoute();
  const navigate = useNavigate();
  const isRoot = matchRoute({ to: "/production-orders", fuzzy: false });

  const queryClient = useQueryClient();
  const [showNewPO, setShowNewPO] = useState(false);
  const [poNo, setPoNo] = useState("");
  const [poDate, setPoDate] = useState("");
  const [bay, setBay] = useState("");
  const [status, setStatus] = useState("Pending");

  // Table filter states
  const [tableSearch, setTableSearch] = useState("");
  const [tableStatusFilter, setTableStatusFilter] = useState("all");
  const [tableBayFilter, setTableBayFilter] = useState("all");
  const [colState, setColState] = useState<ColumnFilterState>(emptyColumnFilterState);

  // Order completion state
  const [showCompletionDialog, setShowCompletionDialog] = useState(false);
  const [selectedPO, setSelectedPO] = useState<any>(null);
  const [completionSelectedElements, setCompletionSelectedElements] = useState<string[]>([]);

  // WIP view state
  const [showWipView, setShowWipView] = useState(false);
  const [collapsedBacklogProjects, setCollapsedBacklogProjects] = useState<Record<string, boolean>>({});
  const [wipFilterDate, setWipFilterDate] = useState("");
  const [wipSearchElementId, setWipSearchElementId] = useState("");
  const [wipFilterProject, setWipFilterProject] = useState("");

  // DPR Logging state
  const [activityType, setActivityType] = useState("Mould_Prep");
  const [selectedSubcontractor, setSelectedSubcontractor] = useState("");

  // Report state
  const [showFullScreenReport, setShowFullScreenReport] = useState(false);
  const [reportDate, setReportDate] = useState(new Date().toLocaleDateString('en-CA'));

  const { data: subcontractors = [] } = useQuery({
    queryKey: ["subcontractor_master_active"],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("subcontractor_master").select("id, company_name, code").eq("status", "Active");
      if (error || !data || data.length === 0) {
        return initialSubcontractors.filter(s => s.status === "Active").map(s => ({
          id: s.id,
          company_name: s.companyName,
          code: s.code
        }));
      }
      return data || [];
    }
  });

  const { data: dprs = [] } = useQuery({
    queryKey: ["daily_progress_reports_po_list"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("daily_progress_reports" as any)
        .select("*")
        .eq("status", "Approved");
      if (error) {
        console.warn("Error fetching daily progress reports, using empty array:", error);
        return [];
      }
      return data || [];
    }
  });

  // Map element ID/mark to contractor names for each activity type
  const elementContractorsMap = useMemo(() => {
    const map: Record<string, { mouldDoneBy: string; steelDoneBy: string; concreteDoneBy: string }> = {};

    const allDprs = dprs || [];

    allDprs.forEach((d: any) => {
      const elKey = d.element_id;
      if (!elKey) return;

      if (!map[elKey]) {
        map[elKey] = { mouldDoneBy: "—", steelDoneBy: "—", concreteDoneBy: "—" };
      }

      const subcon = subcontractors.find((s: any) => s.id === d.subcontractor_id);
      const subconName = subcon ? (subcon.company_name || subcon.companyName || "Unknown") : "Unknown";

      if (d.activity_type === "Mould_Prep") {
        map[elKey].mouldDoneBy = subconName;
      } else if (d.activity_type === "Steel_Tied") {
        map[elKey].steelDoneBy = subconName;
      } else if (d.activity_type === "Casted") {
        map[elKey].concreteDoneBy = subconName;
      }
    });

    return map;
  }, [dprs, subcontractors]);

  const { data: projects = [] } = useQuery({
    queryKey: ["project_master_list"],
    queryFn: async () => {
      const { data, error } = await supabase.from("project_master").select("*");
      if (error) throw error;
      return data || [];
    }
  });

  // Project Rates Modal State
  const [showProjectRatesModal, setShowProjectRatesModal] = useState(false);
  const [projectRatesState, setProjectRatesState] = useState<Record<string, ProjectProductionRate>>(getAllProjectRates);

  // Sync project rates when modal opens or projects list updates
  useEffect(() => {
    if (!projects || projects.length === 0) return;
    const loaded = getAllProjectRates();
    let hasChanges = false;
    const updated: Record<string, ProjectProductionRate> = { ...loaded };

    projects.forEach((p: any) => {
      const code = (p.project_code || p.id || "").trim().toUpperCase();
      if (!code) return;
      if (!updated[code]) {
        updated[code] = {
          projectId: p.id,
          projectCode: code,
          projectName: p.project_name || code,
          steelRate: DEFAULT_PROJECT_RATES.steelRate,
          mouldRate: DEFAULT_PROJECT_RATES.mouldRate,
          concreteRate: DEFAULT_PROJECT_RATES.concreteRate,
          updatedAt: new Date().toISOString()
        };
        hasChanges = true;
      } else {
        if (!updated[code].projectName && p.project_name) {
          updated[code].projectName = p.project_name;
          hasChanges = true;
        }
        if (!updated[code].projectId && p.id) {
          updated[code].projectId = p.id;
          hasChanges = true;
        }
      }
    });

    if (hasChanges || showProjectRatesModal) {
      setProjectRatesState(prev => {
        const prevKeys = Object.keys(prev);
        const newKeys = Object.keys(updated);
        if (prevKeys.length !== newKeys.length) return updated;
        const isDifferent = newKeys.some(k =>
          prev[k]?.steelRate !== updated[k]?.steelRate ||
          prev[k]?.mouldRate !== updated[k]?.mouldRate ||
          prev[k]?.concreteRate !== updated[k]?.concreteRate ||
          prev[k]?.projectName !== updated[k]?.projectName
        );
        return isDifferent ? updated : prev;
      });
    }
  }, [projects, showProjectRatesModal]);

  // Listen for external project rate updates
  useEffect(() => {
    const handler = () => {
      const updated = getAllProjectRates();
      setProjectRatesState(prev => {
        const prevKeys = Object.keys(prev);
        const newKeys = Object.keys(updated);
        if (prevKeys.length !== newKeys.length) return updated;
        const isDifferent = newKeys.some(k =>
          prev[k]?.steelRate !== updated[k]?.steelRate ||
          prev[k]?.mouldRate !== updated[k]?.mouldRate ||
          prev[k]?.concreteRate !== updated[k]?.concreteRate
        );
        return isDifferent ? updated : prev;
      });
    };
    window.addEventListener("precast:project_rates_updated", handler);
    return () => {
      window.removeEventListener("precast:project_rates_updated", handler);
    };
  }, []);

  const [selectedProjectCode, setSelectedProjectCode] = useState<string>("");
  const [selectedProjectDetail, setSelectedProjectDetail] = useState<ProjectProductionRate | null>(null);

  // Sync selected project rates when modal opens or projects list updates
  useEffect(() => {
    if (showProjectRatesModal && projects && projects.length > 0) {
      const currentCode = selectedProjectCode || (projects[0]?.project_code || projects[0]?.id || "").trim().toUpperCase();
      if (currentCode) {
        setSelectedProjectCode(currentCode);
        const p = projects.find((proj: any) => (proj.project_code || proj.id || "").trim().toUpperCase() === currentCode) || projects[0];
        const existing = projectRatesState[currentCode] || getProjectRate(currentCode, p?.project_name || currentCode);
        setSelectedProjectDetail(normalizeProjectRate({
          ...existing,
          projectId: p?.id || existing.projectId,
          projectCode: currentCode,
          projectName: p?.project_name || existing.projectName || currentCode
        }));
      }
    }
  }, [showProjectRatesModal, projects]);

  const handleSelectProject = (newCode: string) => {
    // If current project was being edited, save it to in-memory state before switching
    if (selectedProjectDetail) {
      const normalized = normalizeProjectRate(selectedProjectDetail);
      setProjectRatesState(prev => ({
        ...prev,
        [normalized.projectCode]: normalized
      }));
    }
    setSelectedProjectCode(newCode);
    const p = projects.find((proj: any) => (proj.project_code || proj.id || "").trim().toUpperCase() === newCode);
    const existing = projectRatesState[newCode] || getProjectRate(newCode, p?.project_name || newCode);
    setSelectedProjectDetail(normalizeProjectRate({
      ...existing,
      projectId: p?.id || existing.projectId,
      projectCode: newCode,
      projectName: p?.project_name || existing.projectName || newCode
    }));
  };

  const updateDetailSteel = (val: number) => {
    if (!selectedProjectDetail) return;
    setSelectedProjectDetail({
      ...selectedProjectDetail,
      steelRate: val
    });
  };

  const updateDetailConcrete = (val: number) => {
    if (!selectedProjectDetail) return;
    setSelectedProjectDetail({
      ...selectedProjectDetail,
      concreteRate: val
    });
  };

  const updateMouldTypeName = (idx: number, name: string) => {
    if (!selectedProjectDetail?.mouldRates) return;
    const next = [...selectedProjectDetail.mouldRates];
    next[idx] = { ...next[idx], name };
    setSelectedProjectDetail({ ...selectedProjectDetail, mouldRates: next });
  };

  const updateMouldTypeRate = (idx: number, rate: number) => {
    if (!selectedProjectDetail?.mouldRates) return;
    const next = [...selectedProjectDetail.mouldRates];
    next[idx] = { ...next[idx], rate };
    const baseMould = next[idx].isDefault ? rate : selectedProjectDetail.mouldRate;
    setSelectedProjectDetail({ ...selectedProjectDetail, mouldRates: next, mouldRate: baseMould });
  };

  const setMouldTypeDefault = (idx: number) => {
    if (!selectedProjectDetail?.mouldRates) return;
    const next = selectedProjectDetail.mouldRates.map((m, i) => ({
      ...m,
      isDefault: i === idx
    }));
    const newBase = next[idx].rate;
    setSelectedProjectDetail({ ...selectedProjectDetail, mouldRates: next, mouldRate: newBase });
  };

  const deleteMouldRateType = (idx: number) => {
    if (!selectedProjectDetail?.mouldRates || selectedProjectDetail.mouldRates.length <= 1) {
      toast.warning("At least one mould rate type is required.");
      return;
    }
    const next = selectedProjectDetail.mouldRates.filter((_, i) => i !== idx);
    if (!next.some(m => m.isDefault)) {
      next[0].isDefault = true;
    }
    const newBase = next.find(m => m.isDefault)?.rate ?? selectedProjectDetail.mouldRate;
    setSelectedProjectDetail({ ...selectedProjectDetail, mouldRates: next, mouldRate: newBase });
  };

  const addMouldRateType = () => {
    if (!selectedProjectDetail) return;
    const currentList = selectedProjectDetail.mouldRates || [];
    const newType: MouldRateType = {
      id: `mould-${Date.now()}`,
      name: `Mould Type ${currentList.length + 1}`,
      rate: selectedProjectDetail.mouldRate || 350,
      isDefault: false
    };
    setSelectedProjectDetail({
      ...selectedProjectDetail,
      mouldRates: [...currentList, newType]
    });
  };

  const applyStandardMouldPreset = () => {
    if (!selectedProjectDetail) return;
    const preset: MouldRateType[] = [
      { id: "mould-flat", name: "Flat Surface Wall (Standard)", rate: 350, isDefault: true },
      { id: "mould-openings", name: "Critical with Windows / Openings", rate: 500, isDefault: false },
    ];
    setSelectedProjectDetail({
      ...selectedProjectDetail,
      mouldRate: 350,
      mouldRates: preset
    });
    toast.info("Applied standard preset: Flat Surface (₹350) + Windows/Openings (₹500)");
  };

  const handleSaveIndividualProjectRates = () => {
    if (!selectedProjectDetail) return;
    const normalized = normalizeProjectRate(selectedProjectDetail);
    setProjectRatesState(prev => {
      const next = {
        ...prev,
        [normalized.projectCode]: normalized
      };
      saveAllProjectRates(next);
      return next;
    });
    toast.success(`Saved rates for project ${normalized.projectCode}!`);
    setShowProjectRatesModal(false);
  };


  const { data: orders = [], refetch } = useQuery({
    queryKey: ["production_orders"],
    queryFn: async () => {
      let list: any[] = [];
      try {
        const { data, error } = await supabase
          .from("production_orders" as any)
          .select(`
            *,
            production_order_elements (
              project_elements (
                id,
                mark,
                type,
                sub_type,
                status,
                mould_data,
                steel_data,
                project_code
              )
            )
          `)
          .order("created_at", { ascending: false });
        if (!error && data) list = data;
        else if (error) console.error("production_orders query error:", error);
      } catch (err) {
        console.warn("production_orders query:", err);
      }

      // Filter out __LAYOUT_3D__ dummy rows and deduplicate junction rows directly from Cloud data
      if (Array.isArray(list)) {
        list.forEach((po: any) => {
          if (Array.isArray(po.production_order_elements)) {
            const seen = new Set<string>();
            po.production_order_elements = po.production_order_elements.filter((pe: any) => {
              const el = pe.project_elements;
              if (!el || el.mark === "__LAYOUT_3D__") return false;
              const key = el.id || `${el.project_code}_${el.mark}`;
              if (seen.has(key)) return false;
              seen.add(key);
              return true;
            });
          }
        });
      }

      return list.filter((po: any) => (po.project_code || "").toUpperCase() !== "PR-2601" && !(po.po_no || "").toUpperCase().startsWith("PR-2601"));
    }
  });

  // Live listener for newly generated production orders from configurator
  useEffect(() => {
    const handler = () => refetch();
    window.addEventListener("precast:project_elements_updated", handler);
    return () => {
      window.removeEventListener("precast:project_elements_updated", handler);
    };
  }, [refetch]);

  const uniqueBays = useMemo(() => {
    const set = new Set<string>();
    orders.forEach((o: any) => {
      if (o.bay) set.add(o.bay);
    });
    return Array.from(set).sort();
  }, [orders]);

  // Helpers for planned/actual volume and steel calculations
  const getPlannedVolume = (el: any) => {
    if (!el) return 0;
    if (el.volume !== undefined && el.volume !== null && el.volume !== "" && Number(el.volume) > 0) {
      return Number(el.volume);
    }
    const mouldData = typeof el.mould_data === 'string' ? JSON.parse(el.mould_data || '{}') : (el.mould_data || {});
    if (mouldData?.info?.volume) return Number(mouldData.info.volume);
    if (mouldData?.dims?.vol) return Number(mouldData.dims.vol);
    if (mouldData?.paramValues?.volume) return Number(mouldData.paramValues.volume);
    if (mouldData?.matValues?.concrete_volume) return Number(mouldData.matValues.concrete_volume);
    const l = Number(mouldData?.info?.length || mouldData?.dims?.l || el.length);
    const w = Number(mouldData?.info?.width || mouldData?.dims?.w || el.width);
    const h = Number(mouldData?.info?.height || mouldData?.dims?.h || el.height);
    if (l && w && h) return Math.round(((l * w * h) / 1000000000) * 100) / 100;
    return 0;
  };

  const getActualVolume = (el: any) => {
    const mouldData = typeof el.mould_data === 'string' ? JSON.parse(el.mould_data || '{}') : (el.mould_data || {});
    if (mouldData?.actuals && mouldData.actuals["Concrete"]) {
      return Number(mouldData.actuals["Concrete"] || 0);
    }
    return 0;
  };

  const getPlannedSteel = (el: any) => {
    if (!el) return 0;
    // Design steel in MT from fields with a fixed unit (see @/lib/steel-units); no guessing from the number's size
    return getElementDesignSteelKg(el) / 1000;
  };

  const getActualSteel = (el: any) => {
    const mouldData = typeof el.mould_data === 'string' ? JSON.parse(el.mould_data) : (el.mould_data || {});
    let actualSteelKg = 0;

    ["Reinforcement", "Strands", "Weldmesh"].forEach(cat => {
      if (mouldData?.actuals && mouldData.actuals[cat]) {
        const actVal = Number(mouldData.actuals[cat]);
        if (!isNaN(actVal) && actVal > 0) {
          if (cat === "Weldmesh") {
            actualSteelKg += actVal;
          } else {
            actualSteelKg += (actVal * 1000); // Convert Tonnes to kg
          }
        }
      }
    });

    return actualSteelKg / 1000; // Return in MT
  };

  const getDeduplicatedPOElements = (o: any) => {
    const rawList = (o?.production_order_elements?.map((e: any) => e.project_elements).filter(Boolean) || []).filter((el: any) => el.mark !== "__LAYOUT_3D__");
    const seen = new Set<string>();
    const deduped: any[] = [];
    for (const el of rawList) {
      const key = el.id || `${el.project_code}_${el.mark}`;
      if (!seen.has(key)) {
        seen.add(key);
        deduped.push(el);
      }
    }
    return deduped;
  };

  const orderAccessor = (o: any, key: string) => {
    const elementsList = getDeduplicatedPOElements(o);
    if (key === "total_elements") return String(elementsList.length > 0 ? elementsList.length : (o.elements || 0));
    if (key === "projects") {
      const codeSet = new Set<string>();
      elementsList.forEach((e: any) => {
        if (e.project_code) codeSet.add(e.project_code);
      });
      if (codeSet.size === 0 && o.project_code) codeSet.add(o.project_code);
      if (codeSet.size === 0 && o.project) {
        String(o.project).split(",").map((s: string) => s.trim()).filter(Boolean).forEach((c: string) => codeSet.add(c));
      }
      return Array.from(codeSet).map(c => {
        const p = projects.find((proj: any) => proj.project_code === c || proj.id === c);
        return p?.project_name ? `${c} - ${p.project_name}` : c;
      }).join(", ");
    }
    if (key === "planned_conc") {
      let totalVolume = 0;
      for (const el of elementsList) {
        totalVolume += getPlannedVolume(el);
      }
      return totalVolume > 0 ? totalVolume.toFixed(2) : (Number(o.concrete) > 0 ? Number(o.concrete).toFixed(2) : "0.00");
    }
    if (key === "planned_steel") {
      let totalSteel = 0;
      for (const el of elementsList) {
        totalSteel += getPlannedSteel(el);
      }
      return totalSteel > 0 ? totalSteel.toFixed(3) : (Number(o.steel) > 0 ? Number(o.steel).toFixed(3) : "0.000");
    }
    if (key === "status") {
      const presentCount = elementsList.length;
      const inProdCount = elementsList.filter((e: any) => mapToPOStatus(e.status) === "In Production").length;
      const completedCount = elementsList.filter((e: any) => mapToPOStatus(e.status) === "Casted").length;
      if (presentCount === 0) return o.status || "Planned";
      if (completedCount === presentCount) return "Casted";
      if (inProdCount > 0 || completedCount > 0 || o.status === "In Production") return "In Production";
      return "Planned";
    }
    return String(o[key] || "");
  };

  const filteredOrders = useMemo(() => {
    const base = orders.filter((o: any) => {
      const elementsList = getDeduplicatedPOElements(o);
      const presentCount = elementsList.length > 0 ? elementsList.length : (o.elements ? Number(o.elements) : 0);
      const plannedCount = elementsList.filter((e: any) => mapToPOStatus(e.status) === "Planned").length;
      const inProdCount = elementsList.filter((e: any) => mapToPOStatus(e.status) === "In Production").length;
      const completedCount = elementsList.filter((e: any) => mapToPOStatus(e.status) === "Casted").length;

      let displayStatus = o.status || "Planned";
      if (elementsList.length > 0) {
        if (completedCount === elementsList.length) {
          displayStatus = "Casted";
        } else if (inProdCount > 0 || completedCount > 0 || o.status === "In Production") {
          displayStatus = "In Production";
        } else {
          displayStatus = "Planned";
        }
      }

      const matchStatus = tableStatusFilter === "all" || displayStatus === tableStatusFilter || o.status === tableStatusFilter;
      const matchBay = tableBayFilter === "all" || o.bay === tableBayFilter;

      const q = tableSearch.trim().toLowerCase();
      const projectCodes = elementsList.map((e: any) => e.project_code).filter(Boolean);
      if (o.project_code) projectCodes.push(o.project_code);
      if (o.project) {
        String(o.project).split(",").map((s: string) => s.trim()).filter(Boolean).forEach((c: string) => projectCodes.push(c));
      }
      const projectNames = projectCodes.map((c: string) => {
        const p = projects.find((proj: any) => proj.project_code === c || proj.id === c);
        return p?.project_name || "";
      }).filter(Boolean);
      const matchSearch = !q || [o.po_no, o.bay, o.po_date, ...projectCodes, ...projectNames].filter(Boolean).some((v: string) => String(v).toLowerCase().includes(q));

      return matchStatus && matchBay && matchSearch;
    });

    return applyColumnFilters(base, colState, orderAccessor);
  }, [orders, tableSearch, tableStatusFilter, tableBayFilter, colState, projects]);

  const { data: dbRates = DEFAULT_RATES } = useQuery({
    queryKey: ["dynamic_rates"],
    queryFn: fetchDynamicRates,
  });

  const { data: projectRateRevisionsList = [] } = useQuery({
    queryKey: ["all_project_rate_revisions_for_po_main"],
    queryFn: async () => {
      const { data } = await supabase.from("project_rate_revisions").select("*");
      return data || [];
    }
  });

  const { data: projectRateAnalysisList = [] } = useQuery({
    queryKey: ["all_project_rate_analysis_for_po_main"],
    queryFn: async () => {
      const { data } = await supabase.from("project_rate_analysis").select("*");
      return data || [];
    }
  });

  const { data: projectRawRatesList = [] } = useQuery({
    queryKey: ["all_project_raw_material_rates_for_po_main"],
    queryFn: async () => {
      const { data } = await supabase.from("project_raw_material_rates").select("*");
      return data || [];
    }
  });

  const { data: projectDesignMixList = [] } = useQuery({
    queryKey: ["all_project_design_mix_proportions_for_po_main"],
    queryFn: async () => {
      const { data } = await supabase.from("project_design_mix_proportions").select("*");
      return data || [];
    }
  });

  const { data: salesQuotesList = [] } = useQuery({
    queryKey: ["sales_quotes_for_po_main"],
    queryFn: async () => {
      try {
        const { data, error } = await (supabase as any)
          .from("sales_quotes")
          .select("*")
          .order("quote_date", { ascending: false });
        if (error || !data) return [];
        return (data as any[]).map((q) => {
          let meta: any = {};
          if (q.notes && typeof q.notes === "string" && q.notes.trim().startsWith("{")) {
            try { meta = JSON.parse(q.notes); } catch { }
          }
          return { ...q, meta };
        });
      } catch {
        return [];
      }
    }
  });

  const { data: rateHistory = [] } = useQuery({
    queryKey: ["rate_history_list"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("rate_history" as any)
        .select("*")
        .order("effective_date", { ascending: false });
      if (error) throw error;
      return data || [];
    }
  });



  const reportOrders = useMemo(() => {
    return orders.filter((o: any) => o.po_date === reportDate);
  }, [orders, reportDate]);

  const reportStats = useMemo(() => {
    let totalElementsCount = 0;
    let totalCastedCount = 0;
    let totalConcreteVol = 0;
    let totalSteelMatCost = 0;
    let totalSteelLabCost = 0;
    let totalConcreteMatCost = 0;
    let totalConcreteLabCost = 0;
    let totalMouldLabCost = 0;
    let totalLabourCost = 0;

    const projectAgg: Record<string, {
      projectCode: string;
      projectName: string;
      totalElements: number;
      castedElements: number;
      concreteVol: number;
      steelKg: number;
      concreteCost: number;
      steelCost: number;
      mouldCost: number;
      labourCost: number;
      totalCost: number;
    }> = {};

    const details: any[] = [];

    reportOrders.forEach((o: any) => {
      const elementsList = getDeduplicatedPOElements(o);
      const poRates = getRatesAsOf(rateHistory, o.po_date || reportDate);

      elementsList.forEach((el: any) => {
        const status = el.status || "Planned";
        const isCasted = mapToPOStatus(status) === "Casted";

        const vol = getActualVolume(el) || getPlannedVolume(el) || 0;
        const steelKg = ((getActualSteel(el) || getPlannedSteel(el)) * 1000) || 0;

        const mouldData = typeof el.mould_data === 'string' ? JSON.parse(el.mould_data) : (el.mould_data || {});
        const mixGrade = mouldData?.info?.mixDesign || el.grade || "M40";
        const baseGrade = mixGrade.toUpperCase() in poRates.mixRates ? mixGrade.toUpperCase() : "M40";

        // Find linked project sales quote for project PO rates
        const elProjCode = (el.project_code || "").toLowerCase().trim();
        const linkedQuote = (salesQuotesList as any[]).find((q: any) => {
          const qRef = (q.converted_ref_no || "").toLowerCase().trim();
          const qProj = (q.project_code || "").toLowerCase().trim();
          return (qRef && elProjCode && (qRef === elProjCode || elProjCode.includes(qRef))) ||
            (qProj && elProjCode && (qProj === elProjCode || elProjCode.includes(qProj)));
        });

        const quoteConcRate = Number(linkedQuote?.table_rate_breakdown?.concreteRate || linkedQuote?.concrete_rate_per_m3 || linkedQuote?.meta?.table_rate_breakdown?.concreteRate);
        const quoteSteelRateTn = Number(linkedQuote?.meta?.raw_rates?.steelRatePerTn || (linkedQuote?.table_rate_breakdown?.steelRate ? linkedQuote.table_rate_breakdown.steelRate * 1000 : 0));
        const quoteSteelRateKg = quoteSteelRateTn > 0 ? quoteSteelRateTn / 1000 : Number(linkedQuote?.table_rate_breakdown?.steelRate || linkedQuote?.meta?.table_rate_breakdown?.steelRate);

        const defaultConc = quoteConcRate > 0 ? quoteConcRate : (poRates.mixRates[baseGrade] || 4538);
        const defaultSteel = quoteSteelRateKg > 0 ? quoteSteelRateKg : ((poRates.steelBasicPerTonne || 55000) / 1000);

        const concreteRate = mouldData?.costing_rates?.concreteRate !== undefined
          ? mouldData.costing_rates.concreteRate
          : defaultConc;

        const steelRate = mouldData?.costing_rates?.steelRate !== undefined
          ? mouldData.costing_rates.steelRate
          : defaultSteel;

        // Engineering Cost Calculations
        const concMat = vol * concreteRate;
        const steelMat = steelKg * steelRate; // Dynamic rate per kg

        const mouldLab = mouldData?.costing_rates?.mouldLab !== undefined
          ? mouldData.costing_rates.mouldLab
          : 350;
        const steelLab = steelKg * (mouldData?.costing_rates?.steelLab !== undefined
          ? mouldData.costing_rates.steelLab
          : 5);
        const concLab = vol * (mouldData?.costing_rates?.concLab !== undefined
          ? mouldData.costing_rates.concLab
          : 150);
        const labCost = mouldLab + steelLab + concLab;
        const totalCost = concMat + steelMat + labCost;

        totalElementsCount += 1;
        if (isCasted) totalCastedCount += 1;
        totalConcreteVol += vol;

        totalConcreteMatCost += concMat;
        totalConcreteLabCost += concLab;
        totalSteelMatCost += steelMat;
        totalSteelLabCost += steelLab;
        totalMouldLabCost += mouldLab;
        totalLabourCost += labCost;

        const pCode = el.project_code || "UNKNOWN";
        if (!projectAgg[pCode]) {
          const proj = projects.find((p: any) => p.project_code === pCode);
          projectAgg[pCode] = {
            projectCode: pCode,
            projectName: proj ? (proj.project_name || pCode) : pCode,
            totalElements: 0,
            castedElements: 0,
            concreteVol: 0,
            steelKg: 0,
            concreteCost: 0,
            steelCost: 0,
            mouldCost: 0,
            labourCost: 0,
            totalCost: 0
          };
        }

        const agg = projectAgg[pCode];
        agg.totalElements += 1;
        if (isCasted) agg.castedElements += 1;
        agg.concreteVol += vol;
        agg.steelKg += steelKg;
        agg.concreteCost += concMat;
        agg.steelCost += steelMat;
        agg.mouldCost += mouldLab;
        agg.labourCost += labCost;
        agg.totalCost += totalCost;

        details.push({
          elementMark: el.mark,
          projectCode: pCode,
          projectName: agg.projectName,
          poNo: o.po_no,
          bay: o.bay,
          mixGrade,
          status,
          isCasted,
          vol,
          steelKg,
          concMat,
          steelMat,
          mouldLab,
          steelLab,
          concLab,
          labCost,
          totalCost
        });
      });
    });

    return {
      totalElementsCount,
      totalCastedCount,
      totalConcreteVol,
      totalConcreteMatCost,
      totalConcreteLabCost,
      totalSteelMatCost,
      totalSteelLabCost,
      totalMouldLabCost,
      totalLabourCost,
      grandTotal: totalConcreteMatCost + totalSteelMatCost + totalLabourCost,
      projects: Object.values(projectAgg),
      details
    };
  }, [reportOrders, rateHistory, projects, dbRates]);

  const todayStr = new Date().toLocaleDateString('en-CA');
  const backlogElements = orders.flatMap((o: any) => {
    if (o.po_date >= todayStr) return [];
    const elementsList = getDeduplicatedPOElements(o);
    const pendingElements = elementsList.filter((el: any) => {
      return mapToPOStatus(el.status) !== "Casted";
    });
    return pendingElements.map((el: any) => ({
      ...el,
      po_no: o.po_no,
      po_date: o.po_date,
      bay: o.bay,
      po_id: o.id
    }));
  });

  const filteredBacklogElements = useMemo(() => {
    return backlogElements.filter((el: any) => {
      if (wipFilterDate && el.po_date !== wipFilterDate) {
        return false;
      }
      if (wipSearchElementId && !el.mark.toLowerCase().includes(wipSearchElementId.toLowerCase())) {
        return false;
      }
      if (wipFilterProject && wipFilterProject !== "ALL_PROJECTS" && el.project_code !== wipFilterProject) {
        return false;
      }
      return true;
    });
  }, [backlogElements, wipFilterDate, wipSearchElementId, wipFilterProject]);

  const backlogByProject = useMemo(() => {
    const groups: Record<string, {
      projectCode: string;
      projectName: string;
      elements: any[];
    }> = {};

    filteredBacklogElements.forEach((el: any) => {
      const code = el.project_code || "UNKNOWN";
      if (!groups[code]) {
        const proj = projects.find((p: any) => p.project_code === code);
        const name = proj ? (proj.project_name || code) : code;
        groups[code] = {
          projectCode: code,
          projectName: name,
          elements: []
        };
      }
      groups[code].elements.push(el);
    });

    return Object.values(groups).sort((a, b) => a.projectName.localeCompare(b.projectName));
  }, [filteredBacklogElements, projects]);

  const handleDeletePO = async (po: any, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!window.confirm(`Are you sure you want to delete Production Order "${po.po_no}"?`)) {
      return;
    }

    try {
      try {
        await (supabase as any)
          .from("production_order_elements")
          .delete()
          .eq("production_order_id", po.id);
      } catch (err) {
        console.warn("Delete production_order_elements err:", err);
      }

      try {
        await (supabase as any)
          .from("production_orders")
          .delete()
          .eq("id", po.id);
      } catch (err) {
        console.warn("Delete production_orders err:", err);
      }

      toast.success(`Production Order "${po.po_no}" deleted successfully.`);
      await refetch();
      queryClient.invalidateQueries({ queryKey: ["production_orders"] });
    } catch (err: any) {
      toast.error("Failed to delete order: " + err.message);
    }
  };

  const handleNewPOClick = () => {
    const nextPo = generateNextPoNumber(orders);
    setPoNo(nextPo);
    setPoDate(new Date().toISOString().split('T')[0]);
    setBay("");
    setStatus("Pending");
    setShowNewPO(true);
  };

  const handleCreateOrder = async () => {
    if (!bay || !status) {
      toast.error("Please fill all required fields");
      return;
    }

    // Check if a PO already exists for the same bay on the same date
    const { data: existingOrders, error: checkError } = await supabase
      .from("production_orders" as any)
      .select("id")
      .eq("bay", bay)
      .eq("po_date", poDate);

    if (checkError) {
      toast.error("Failed to check existing orders: " + checkError.message);
      return;
    }

    if (existingOrders && existingOrders.length > 0) {
      toast.error(`A production order already exists for ${bay} on ${poDate}.`);
      return;
    }

    const { error } = await supabase
      .from("production_orders" as any)
      .insert({
        po_no: poNo,
        bay,
        po_date: poDate,
        status,
      });

    if (error) {
      toast.error("Failed to create PO: " + error.message);
    } else {
      toast.success("Production Order created successfully!");
      setShowNewPO(false);
      await refetch();
    }
  };

  const handleLogActivity = async () => {
    if (!selectedPO) return;
    if (completionSelectedElements.length === 0) {
      toast.error("Please select at least one element");
      return;
    }
    if (!selectedSubcontractor) {
      toast.error("Please select a subcontractor");
      return;
    }

    try {
      // Find the elements to get their marks and project codes
      const allPOEls = getDeduplicatedPOElements(selectedPO);
      const elementsToLog = allPOEls.filter((el: any) => completionSelectedElements.includes(el.id));

      for (const el of elementsToLog) {
        const status = el.status || "Planned";

        if (activityType === "Mould_Prep") {
          if (status === "Mould Prepared" || status === "Steel Tied" || status === "Casted") {
            toast.error(`Element ${el.mark} already has Mould Prep completed.`);
            return;
          }
        } else if (activityType === "Steel_Tied") {
          if (status === "In Production" || status === "Planned") {
            toast.error(`Element ${el.mark} must complete Mould Prep first.`);
            return;
          }
          if (status === "Steel Tied" || status === "Casted") {
            toast.error(`Element ${el.mark} already has Steel Tied completed.`);
            return;
          }
        } else if (activityType === "Casted") {
          if (status === "In Production" || status === "Planned" || status === "Mould Prepared") {
            toast.error(`Element ${el.mark} must complete Mould Prep and Steel Tied first.`);
            return;
          }
          if (status === "Casted") {
            toast.error(`Element ${el.mark} already has Casted completed.`);
            return;
          }
        }
      }

      if (activityType === "Casted") {
        const invResult = await validateAndDeductCastingStock(
          elementsToLog,
          selectedPO?.po_no,
          projectDesignMixList
        );
        if (!invResult.ok) {
          toast.error(invResult.message, { duration: 8000 });
          return;
        }
        if (invResult.deductedMaterialsCount > 0) {
          toast.info(invResult.message);
        }
      }

      const dprRecords = elementsToLog.map((el: any) => {
        let unit = "Nos";
        let qty = 1;
        if (activityType === "Casted") {
          unit = "m3";
          let concVol = 2.8;
          try {
            const mouldData = typeof el.mould_data === 'string' ? JSON.parse(el.mould_data) : (el.mould_data || {});
            const volumeStr = mouldData?.paramValues?.volume;
            if (volumeStr) concVol = Number(volumeStr);
          } catch (err) {
            console.error("Error parsing mould_data in logger:", err);
          }
          qty = concVol;
        } else if (activityType === "Steel_Tied") {
          unit = "kg";
          let steelWt = 0.12;
          try {
            const steelData = typeof el.steel_data === 'string' ? JSON.parse(el.steel_data) : (el.steel_data || {});
            let totalSteelKg = 0;
            if (steelData?.matValues) {
              const mv = sanitizeElementSteelMatValues(steelData.matValues, steelData, el);
              const steelKeys = ["steel_06", "steel_08", "steel_10", "steel_12", "steel_16", "steel_20", "steel_25", "steel_32"];
              for (const k of steelKeys) {
                if (mv[k]) totalSteelKg += (Number(mv[k]) * 1000);
              }
              if (mv["welded_mesh_tmt"]) totalSteelKg += Number(mv["welded_mesh_tmt"]);
            }
            if (totalSteelKg > 0) steelWt = totalSteelKg / 1000;
          } catch (err) {
            console.error("Error parsing steel_data in logger:", err);
          }
          qty = steelWt; // stored as MT
        }

        return {
          project_code: el.project_code || "PR-2401",
          element_id: el.mark,
          activity_type: activityType,
          subcontractor_id: selectedSubcontractor,
          quantity: qty,
          unit: unit,
          status: "Approved",
          work_date: new Date().toISOString().split('T')[0]
        };
      });

      const { error: dprError } = await (supabase as any).from("daily_progress_reports").insert(dprRecords);
      if (dprError) {
        console.error("DPR Insert notice:", dprError);
      }

      // Update element status if needed
      let newStatus = "";
      if (activityType === "Mould_Prep") newStatus = "Mould Prepared";
      if (activityType === "Steel_Tied") newStatus = "Steel Tied";
      if (activityType === "Casted") newStatus = "Casted";

      if (newStatus) {
        if (newStatus === "Casted") {
          const todayStr = new Date().toISOString().split('T')[0];
          for (const elId of completionSelectedElements) {
            const el = elementsToLog.find((e: any) => e.id === elId);
            const updatePayload: any = { status: newStatus, casted_date: todayStr };
            if (el) {
              const mouldData = calculateElementActiveMargin(
                el,
                projectRateRevisionsList,
                projectRateAnalysisList,
                projectRawRatesList,
                projectDesignMixList,
                projects,
                dbRates
              );
              updatePayload.mould_data = mouldData;
            }
            if (el) {
              await safeUpdateProjectElement(supabase, el, updatePayload);
            }
          }
        } else {
          for (const elId of completionSelectedElements) {
            const el = elementsToLog.find((e: any) => e.id === elId);
            if (el) {
              await safeUpdateProjectElement(supabase, el, { status: newStatus });
            }
          }
        }
      }

      toast.success(`Logged ${activityType} for ${completionSelectedElements.length} elements`);
      setCompletionSelectedElements([]);
      setSelectedSubcontractor("");
      queryClient.invalidateQueries({ queryKey: ["daily_progress_reports_po_list"] });
      queryClient.invalidateQueries({ queryKey: ["project_elements_for_tracker"] });
      queryClient.invalidateQueries({ queryKey: ["daily_progress_reports_for_tracker"] });
      queryClient.invalidateQueries({ queryKey: ["inventory_raw_materials"] });
      queryClient.invalidateQueries({ queryKey: ["inventory_transactions"] });
      refetch();
    } catch (err: any) {
      toast.error("Failed to log activity: " + err.message);
    }
  };

  // Sync selectedPO with fresh orders data when refetched
  useEffect(() => {
    if (showCompletionDialog && selectedPO && orders.length > 0) {
      const freshPO = orders.find((o: any) => o.id === selectedPO.id);
      if (freshPO) {
        setSelectedPO(freshPO);
      }
    }
  }, [orders, showCompletionDialog]);

  const handleMarkCompleted = async () => {
    if (completionSelectedElements.length === 0) {
      toast.warning("Please select at least one element to mark as completed.");
      return;
    }

    const elementsToCast = completionSelectedElements
      .map((elId) => selectedPO?.production_order_elements?.find((poe: any) => poe.project_elements?.id === elId)?.project_elements)
      .filter(Boolean);

    const invResult = await validateAndDeductCastingStock(
      elementsToCast,
      selectedPO?.po_no,
      projectDesignMixList
    );
    if (!invResult.ok) {
      toast.error(invResult.message, { duration: 8000 });
      return;
    }
    if (invResult.deductedMaterialsCount > 0) {
      toast.info(invResult.message);
    }

    const todayStr = new Date().toISOString().split('T')[0];

    for (const elId of completionSelectedElements) {
      const el = selectedPO?.production_order_elements?.find((poe: any) => poe.project_elements?.id === elId)?.project_elements;
      const updatePayload: any = { status: "Casted", casted_date: todayStr };
      if (el) {
        const mouldData = calculateElementActiveMargin(
          el,
          projectRateRevisionsList,
          projectRateAnalysisList,
          projectRawRatesList,
          projectDesignMixList,
          projects,
          dbRates
        );
        updatePayload.mould_data = mouldData;
      }
      const { error } = await supabase
        .from("project_elements" as any)
        .update(updatePayload)
        .eq("id", elId);

      if (error) {
        toast.error("Failed to update elements: " + error.message);
        return;
      }
    }

    toast.success(`${completionSelectedElements.length} elements marked as casted!`);

    // Check if ALL elements for this PO are now completed
    if (selectedPO) {
      const allPOEls = getDeduplicatedPOElements(selectedPO);
      const allElementIds = allPOEls.map((m: any) => m.id).filter(Boolean);
      const previouslyCompletedIds = allPOEls
        .filter((m: any) => mapToPOStatus(m.status) === "Casted")
        .map((m: any) => m.id);

      const allCompletedNow = new Set([...previouslyCompletedIds, ...completionSelectedElements]);

      if (allCompletedNow.size === allElementIds.length && allElementIds.length > 0) {
        const { error: poError } = await (supabase as any).from("production_orders").update({ status: "Casted" }).eq("id", selectedPO.id);
        if (!poError) {
          toast.success(`Production Order ${selectedPO.po_no} status automatically changed to Casted!`);
        }
      }
    }

    setShowCompletionDialog(false);
    queryClient.invalidateQueries({ queryKey: ["project_elements_for_tracker"] });
    queryClient.invalidateQueries({ queryKey: ["daily_progress_reports_for_tracker"] });
    queryClient.invalidateQueries({ queryKey: ["daily_progress_reports_po_list"] });
    queryClient.invalidateQueries({ queryKey: ["inventory_raw_materials"] });
    queryClient.invalidateQueries({ queryKey: ["inventory_transactions"] });
    await refetch();
  };

  const handleMarkInProduction = async () => {
    if (completionSelectedElements.length === 0) {
      toast.warning("Please select at least one element to mark as in production.");
      return;
    }

    const { error } = await supabase
      .from("project_elements" as any)
      .update({ status: "In Production" })
      .in("id", completionSelectedElements);

    if (error) {
      toast.error("Failed to update elements: " + error.message);
      return;
    }

    toast.success(`${completionSelectedElements.length} elements marked as in production!`);

    if (selectedPO?.status === "Casted") {
      const { error: poError } = await (supabase as any).from("production_orders").update({ status: "Pending" }).eq("id", selectedPO.id);
      if (!poError) {
        toast.info(`Production Order ${selectedPO.po_no} reverted to Pending status.`);
      }
    }

    setShowCompletionDialog(false);
    await refetch();
  };

  if (!isRoot) {
    return <Outlet />;
  }

  if (showFullScreenReport) {
    return (
      <div className="bg-background min-h-screen print:absolute print:top-0 print:left-0 print:w-full print:bg-white dark:bg-slate-950 print:text-black print:z-[100] print:overflow-visible">
        <PageHeader
          title="Production Cost & Progress Engineering Report"
          actions={
            <div className="flex items-center gap-3 select-none">
              <div className="flex items-center gap-2 bg-muted/40 px-3 py-1.5 rounded-md border border-border">
                <Calendar className="h-4 w-4 text-muted-foreground" />
                <span className="text-xs font-medium text-muted-foreground mr-1">Date:</span>
                <input
                  type="date"
                  value={reportDate}
                  onChange={(e) => setReportDate(e.target.value)}
                  className="bg-transparent border-none text-sm font-semibold focus:outline-none text-foreground cursor-pointer"
                />
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => window.print()}
                className="gap-1.5 h-9"
              >
                <Printer className="h-4 w-4" /> Print
              </Button>
              <Button
                variant="default"
                size="sm"
                onClick={() => setShowFullScreenReport(false)}
                className="h-9"
              >
                Back to Orders
              </Button>
            </div>
          }
        />

        <div className="p-6 space-y-6">
          {reportOrders.length === 0 ? (
            <div className="text-center py-20 border border-dashed border-border rounded-lg bg-muted/20">
              <Calendar className="h-12 w-12 text-muted-foreground/45 mx-auto mb-3" />
              <h3 className="text-base font-semibold text-foreground">No Production Orders Found</h3>
              <p className="text-sm text-muted-foreground mt-1 max-w-sm mx-auto">
                There are no production orders created on {new Date(reportDate).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}. Try selecting a different date.
              </p>
            </div>
          ) : (
            <>
              {/* Stats cards grid */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-card border border-border rounded-lg p-4 shadow-xs relative overflow-hidden">
                  <div className="absolute top-0 right-0 h-16 w-16 bg-primary/5 rounded-bl-full flex items-center justify-center">
                    <Layers className="h-5 w-5 text-primary opacity-60" />
                  </div>
                  <span className="text-xs font-medium text-muted-foreground block">Casting Progress</span>
                  <span className="text-2xl font-bold text-foreground mt-1 block">
                    {reportStats.totalCastedCount} <span className="text-sm font-normal text-muted-foreground">/ {reportStats.totalElementsCount} Casted</span>
                  </span>
                  <div className="w-full bg-muted rounded-full h-1.5 mt-3">
                    <div
                      className="bg-primary h-1.5 rounded-full"
                      style={{ width: `${reportStats.totalElementsCount > 0 ? (reportStats.totalCastedCount / reportStats.totalElementsCount) * 100 : 0}%` }}
                    />
                  </div>
                </div>

                <div className="bg-card border border-border rounded-lg p-4 shadow-xs relative overflow-hidden">
                  <div className="absolute top-0 right-0 h-16 w-16 bg-green-50 dark:bg-green-950/300/5 rounded-bl-full flex items-center justify-center">
                    <Activity className="h-5 w-5 text-green-500 dark:text-green-400 opacity-60" />
                  </div>
                  <span className="text-xs font-medium text-muted-foreground block">Concrete Material Cost</span>
                  <span className="text-2xl font-bold text-foreground mt-1 block">
                    ₹{Math.round(reportStats.totalConcreteMatCost).toLocaleString('en-IN')}
                  </span>
                  <span className="text-[10px] text-muted-foreground mt-1.5 block">
                    Volume: <span className="font-semibold text-foreground">{reportStats.totalConcreteVol.toFixed(2)} m³</span>
                  </span>
                </div>

                <div className="bg-card border border-border rounded-lg p-4 shadow-xs relative overflow-hidden">
                  <div className="absolute top-0 right-0 h-16 w-16 bg-blue-50 dark:bg-blue-950/300/5 rounded-bl-full flex items-center justify-center">
                    <TrendingUp className="h-5 w-5 text-blue-500 dark:text-blue-400 opacity-60" />
                  </div>
                  <span className="text-xs font-medium text-muted-foreground block">Steel Material Cost</span>
                  <span className="text-2xl font-bold text-foreground mt-1 block">
                    ₹{Math.round(reportStats.totalSteelMatCost).toLocaleString('en-IN')}
                  </span>
                  <span className="text-[10px] text-muted-foreground mt-1.5 block">
                    Weight: <span className="font-semibold text-foreground">{(reportStats.details.reduce((sum, item) => sum + item.steelKg, 0) / 1000).toFixed(3)} MT</span>
                  </span>
                </div>

                <div className="bg-card border border-border rounded-lg p-4 shadow-xs relative overflow-hidden">
                  <div className="absolute top-0 right-0 h-16 w-16 bg-amber-500/5 rounded-bl-full flex items-center justify-center">
                    <Calculator className="h-5 w-5 text-amber-500 opacity-60" />
                  </div>
                  <span className="text-xs font-medium text-muted-foreground block">Total Labour & Mould Cost</span>
                  <span className="text-2xl font-bold text-foreground mt-1 block">
                    ₹{Math.round(reportStats.totalLabourCost).toLocaleString('en-IN')}
                  </span>
                  <span className="text-[10px] text-muted-foreground mt-1.5 block">
                    Mould prep: <span className="font-semibold text-foreground">₹{Math.round(reportStats.totalMouldLabCost).toLocaleString('en-IN')}</span> | Labour: <span className="font-semibold text-foreground">₹{Math.round(reportStats.totalLabourCost - reportStats.totalMouldLabCost).toLocaleString('en-IN')}</span>
                  </span>
                </div>
              </div>

              {/* Main Costing Info Alert */}
              <div className="bg-muted/45 rounded-lg p-4 border border-border flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-primary/10 text-primary rounded-md">
                    <TrendingUp className="h-5 w-5" />
                  </div>
                  <div>
                    <h4 className="text-sm font-semibold text-foreground">Engineering Grand Total Cost</h4>
                    <p className="text-xs text-muted-foreground">Includes concrete and steel materials, labour tying/casting, and mould setups.</p>
                  </div>
                </div>
                <div className="text-right">
                  <span className="text-xl font-bold text-primary font-mono">
                    ₹{Math.round(reportStats.grandTotal).toLocaleString('en-IN')}
                  </span>
                </div>
              </div>

              {/* Tabs for details */}
              <Tabs defaultValue="projects" className="w-full">
                <TabsList className="w-full justify-start border-b border-border bg-transparent p-0 rounded-none h-11 print:hidden">
                  <TabsTrigger
                    value="projects"
                    className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent px-4 py-2 text-sm font-medium text-muted-foreground data-[state=active]:text-foreground h-11"
                  >
                    Project Summary
                  </TabsTrigger>
                  <TabsTrigger
                    value="elements"
                    className="rounded-none border-b-2 border-transparent data-[state=active]:border-primary data-[state=active]:bg-transparent px-4 py-2 text-sm font-medium text-muted-foreground data-[state=active]:text-foreground h-11"
                  >
                    Element Cost Sheet ({reportStats.details.length})
                  </TabsTrigger>
                </TabsList>

                {/* Project Summary Tab Content */}
                <TabsContent value="projects" className="pt-4 mt-0 print:!block">
                  <div className="border border-border rounded-lg overflow-hidden bg-card shadow-xs">
                    <table className="w-full text-sm text-left">
                      <thead className="bg-muted/40 border-b border-border">
                        <tr className="text-[10px] uppercase tracking-wider mono text-muted-foreground font-semibold">
                          <th className="px-4 py-3">Project Code</th>
                          <th className="px-4 py-3">Project Name</th>
                          <th className="px-4 py-3 text-right">Elements (Casted / Total)</th>
                          <th className="px-4 py-3 text-right">Total Vol (m³)</th>
                          <th className="px-4 py-3 text-right">Total Steel (kg)</th>
                          <th className="px-4 py-3 text-right">Mould Cost</th>
                          <th className="px-4 py-3 text-right">Concrete Cost</th>
                          <th className="px-4 py-3 text-right">Steel Cost</th>
                          <th className="px-4 py-3 text-right">Labour Cost</th>
                          <th className="px-4 py-3 text-right font-bold text-foreground">Total Bill Cost</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {reportStats.projects.map((p: any) => (
                          <tr key={p.projectCode} className="hover:bg-accent/5 transition-colors">
                            <td className="px-4 py-3 font-semibold text-primary mono">{p.projectCode}</td>
                            <td className="px-4 py-3 font-medium text-foreground max-w-[200px] truncate">{p.projectName}</td>
                            <td className="px-4 py-3 text-right tabular text-muted-foreground">
                              <span className="font-semibold text-foreground">{p.castedElements}</span> / {p.totalElements}
                            </td>
                            <td className="px-4 py-3 text-right tabular">{p.concreteVol.toFixed(2)}</td>
                            <td className="px-4 py-3 text-right tabular">{Math.round(p.steelKg).toLocaleString('en-IN')}</td>
                            <td className="px-4 py-3 text-right tabular text-muted-foreground">₹{Math.round(p.mouldCost).toLocaleString('en-IN')}</td>
                            <td className="px-4 py-3 text-right tabular text-muted-foreground">₹{Math.round(p.concreteCost).toLocaleString('en-IN')}</td>
                            <td className="px-4 py-3 text-right tabular text-muted-foreground">₹{Math.round(p.steelCost).toLocaleString('en-IN')}</td>
                            <td className="px-4 py-3 text-right tabular text-muted-foreground">₹{Math.round(p.labourCost).toLocaleString('en-IN')}</td>
                            <td className="px-4 py-3 text-right tabular font-bold text-foreground">₹{Math.round(p.totalCost).toLocaleString('en-IN')}</td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot className="bg-muted/30 border-t-2 border-border font-bold text-foreground">
                        <tr className="text-[11px] uppercase tracking-wider mono">
                          <td colSpan={2} className="px-4 py-3">Total Summarized:</td>
                          <td className="px-4 py-3 text-right tabular">{reportStats.totalCastedCount} / {reportStats.totalElementsCount}</td>
                          <td className="px-4 py-3 text-right tabular">{reportStats.totalConcreteVol.toFixed(2)}</td>
                          <td className="px-4 py-3 text-right tabular">
                            {Math.round(reportStats.details.reduce((sum, item) => sum + item.steelKg, 0)).toLocaleString('en-IN')}
                          </td>
                          <td className="px-4 py-3 text-right tabular">₹{Math.round(reportStats.totalMouldLabCost).toLocaleString('en-IN')}</td>
                          <td className="px-4 py-3 text-right tabular">₹{Math.round(reportStats.totalConcreteMatCost).toLocaleString('en-IN')}</td>
                          <td className="px-4 py-3 text-right tabular">₹{Math.round(reportStats.totalSteelMatCost).toLocaleString('en-IN')}</td>
                          <td className="px-4 py-3 text-right tabular">₹{Math.round(reportStats.totalLabourCost).toLocaleString('en-IN')}</td>
                          <td className="px-4 py-3 text-right tabular text-primary">₹{Math.round(reportStats.grandTotal).toLocaleString('en-IN')}</td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </TabsContent>

                {/* Element Cost Sheet Tab Content */}
                <TabsContent value="elements" className="pt-4 mt-0 print:!block print:mt-10">
                  <div className="border border-border rounded-lg overflow-hidden bg-card shadow-xs max-h-[60vh] overflow-y-auto print:max-h-none print:overflow-visible print:border-none print:shadow-none">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-muted/40 border-b border-border text-[9px] uppercase tracking-wider text-muted-foreground mono font-semibold sticky top-0 z-10 bg-card">
                        <tr>
                          <th className="px-4 py-2.5">Element Mark</th>
                          <th className="px-4 py-2.5">PO #</th>
                          <th className="px-4 py-2.5">Project Code</th>
                          <th className="px-4 py-2.5">Mix</th>
                          <th className="px-4 py-2.5 text-right">Vol (m³)</th>
                          <th className="px-4 py-2.5 text-right">Steel (kg)</th>
                          <th className="px-4 py-2.5 text-right">Concrete Cost</th>
                          <th className="px-4 py-2.5 text-right">Steel Cost</th>
                          <th className="px-4 py-2.5 text-right">Mould Cost</th>
                          <th className="px-4 py-2.5 text-right">Labour Cost</th>
                          <th className="px-4 py-2.5 text-right font-bold text-foreground">Total Cost</th>
                          <th className="px-4 py-2.5">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {reportStats.details.map((item: any, idx: number) => (
                          <tr key={idx} className="hover:bg-accent/5 transition-colors">
                            <td className="px-4 py-2.5 font-bold text-foreground mono">{item.elementMark}</td>
                            <td className="px-4 py-2.5 font-medium text-primary mono">{item.poNo}</td>
                            <td className="px-4 py-2.5 mono text-muted-foreground">{item.projectCode}</td>
                            <td className="px-4 py-2.5 mono text-muted-foreground text-[10px]">{item.mixGrade}</td>
                            <td className="px-4 py-2.5 text-right tabular">{item.vol.toFixed(2)}</td>
                            <td className="px-4 py-2.5 text-right tabular">{Math.round(item.steelKg)}</td>
                            <td className="px-4 py-2.5 text-right tabular text-muted-foreground">₹{Math.round(item.concMat).toLocaleString('en-IN')}</td>
                            <td className="px-4 py-2.5 text-right tabular text-muted-foreground">₹{Math.round(item.steelMat).toLocaleString('en-IN')}</td>
                            <td className="px-4 py-2.5 text-right tabular text-muted-foreground">₹{Math.round(item.mouldLab).toLocaleString('en-IN')}</td>
                            <td className="px-4 py-2.5 text-right tabular text-muted-foreground">₹{Math.round(item.labCost).toLocaleString('en-IN')}</td>
                            <td className="px-4 py-2.5 text-right tabular font-bold text-foreground">₹{Math.round(item.totalCost).toLocaleString('en-IN')}</td>
                            <td className="px-4 py-2.5"><StatusBadge status={item.status} /></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </TabsContent>
              </Tabs>
            </>
          )}
        </div>
      </div>
    );
  }

  if (!isRoot) {
    return <Outlet />;
  }

  if (showWipView) {
    return (
      <div>
        <PageHeader
          title="WIP (Work In Progress) Elements"
          subtitle="Elements from past production orders that have not been casted yet."
          actions={
            <Button variant="outline" size="sm" onClick={() => setShowWipView(false)}>
              Back to Orders
            </Button>
          }
        />
        <div className="p-6 space-y-6">
          {/* WIP Filter options */}
          <div className="flex flex-wrap items-center gap-4 bg-card p-4 rounded-md border border-border shadow-xs">
            <div className="flex flex-col gap-1">
              <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Search Element ID</label>
              <Input
                placeholder="Search Mark..."
                value={wipSearchElementId}
                onChange={(e) => setWipSearchElementId(e.target.value)}
                className="h-9 w-44 text-xs font-medium"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Filter by Date</label>
              <Input
                type="date"
                value={wipFilterDate}
                onChange={(e) => setWipFilterDate(e.target.value)}
                className="h-9 w-40 text-xs font-medium"
              />
            </div>

            <div className="flex flex-col gap-1">
              <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Filter by Project</label>
              <Select value={wipFilterProject || "ALL_PROJECTS"} onValueChange={(val) => setWipFilterProject(val === "ALL_PROJECTS" ? "" : val)}>
                <SelectTrigger className="h-9 w-52 text-xs font-medium">
                  <SelectValue placeholder="All Projects" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL_PROJECTS">All Projects</SelectItem>
                  {projects.map((p: any) => (
                    <SelectItem key={p.project_code} value={p.project_code}>
                      {p.project_name || p.project_code}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {(wipSearchElementId || wipFilterDate || wipFilterProject) && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setWipSearchElementId("");
                  setWipFilterDate("");
                  setWipFilterProject("");
                }}
                className="h-9 text-xs text-red-600 dark:text-red-400 hover:text-red-700 dark:text-red-400 font-semibold self-end"
              >
                Clear Filters
              </Button>
            )}
          </div>

          <div className="flex-1 space-y-4">
            {backlogByProject.length === 0 ? (
              <div className="text-center py-12 text-muted-foreground italic border border-border rounded-md">
                No pending WIP elements found. All past orders are fully casted!
              </div>
            ) : (
              backlogByProject.map((projGroup) => {
                const isCollapsed = collapsedBacklogProjects[projGroup.projectCode] || false;
                return (
                  <div key={projGroup.projectCode} className="border border-border rounded-md overflow-hidden bg-card shadow-xs">
                    {/* Project Header with toggle */}
                    <div
                      className="px-4 py-3 border-b border-border bg-muted/40 flex items-center justify-between cursor-pointer hover:bg-muted/50 transition-colors select-none"
                      onClick={() => setCollapsedBacklogProjects(prev => ({ ...prev, [projGroup.projectCode]: !prev[projGroup.projectCode] }))}
                    >
                      <div className="flex items-center gap-2">
                        {isCollapsed ? <ChevronRight className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
                        <span className="font-semibold text-sm text-foreground">
                          {projGroup.projectName}
                        </span>
                        <span className="text-xs bg-muted text-muted-foreground px-2 py-0.5 rounded-full font-mono font-medium">
                          {projGroup.projectCode}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          ({projGroup.elements.length} pending WIP elements)
                        </span>
                      </div>
                    </div>

                    {!isCollapsed && (
                      <div className="overflow-x-auto">
                        <table className="w-full text-sm text-left">
                          <thead className="bg-muted/30 border-b border-border">
                            <tr className="text-[10px] uppercase tracking-wider mono text-muted-foreground">
                              <th className="px-4 py-2.5">PO / Element / Date</th>
                              <th className="px-4 py-2.5">Bay</th>
                              <th className="px-4 py-2.5">Type</th>
                              <th className="px-4 py-2.5">Mould Prep By</th>
                              <th className="px-4 py-2.5">Steel Tied By</th>
                              <th className="px-4 py-2.5">Concrete Casted By</th>
                              <th className="px-4 py-2.5">Status</th>
                            </tr>
                          </thead>
                          <tbody>
                            {projGroup.elements.map((el: any, index: number) => {
                              const contractors = elementContractorsMap[el.id] || elementContractorsMap[el.mark] || { mouldDoneBy: "—", steelDoneBy: "—", concreteDoneBy: "—" };
                              return (
                                <tr key={`${el.id}-${index}`} className="border-b border-border/60 hover:bg-accent/5">
                                  <td className="px-4 py-2.5 text-xs whitespace-nowrap">
                                    <div className="flex items-center gap-2">
                                      <Link
                                        to="/production-orders/$orderId"
                                        params={{ orderId: el.po_id }}
                                        className="hover:underline font-semibold text-primary"
                                      >
                                        {el.po_no}
                                      </Link>
                                      <span className="text-muted-foreground/50">|</span>
                                      <span className="font-bold text-foreground">{el.mark}</span>
                                      <span className="text-muted-foreground/50">|</span>
                                      <span className="mono text-muted-foreground">{el.po_date}</span>
                                    </div>
                                  </td>
                                  <td className="px-4 py-2.5 text-xs">{el.bay || "-"}</td>
                                  <td className="px-4 py-2.5 text-xs text-muted-foreground">{el.type || "-"}</td>
                                  <td className="px-4 py-2.5 text-xs text-muted-foreground font-medium">{contractors.mouldDoneBy}</td>
                                  <td className="px-4 py-2.5 text-xs text-muted-foreground font-medium">{contractors.steelDoneBy}</td>
                                  <td className="px-4 py-2.5 text-xs text-muted-foreground font-medium">{contractors.concreteDoneBy}</td>
                                  <td className="px-4 py-2.5">
                                    <StatusBadge status={el.status || "Planned"} />
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
          <div className="flex justify-between items-center mt-2 border-t border-border pt-4">
            <span className="text-xs text-muted-foreground font-medium">
              Total WIP Elements: <strong className="text-foreground">{backlogElements.length}</strong>
            </span>
            <Button variant="outline" size="sm" onClick={() => setShowWipView(false)}>
              Close
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Production Orders"
        actions={
          <div className="flex gap-2">
            <Button
              onClick={() => setShowWipView(true)}
              variant="outline"
              className="gap-2 border-amber-500/30 text-amber-600 hover:text-amber-700 hover:bg-amber-50/50 dark:text-amber-500 dark:hover:text-amber-400 dark:hover:bg-amber-950/20"
            >
              <Presentation className="h-4 w-4" /> WIP ({backlogElements.length})
            </Button>
            <Button
              onClick={() => setShowProjectRatesModal(true)}
              variant="outline"
              className="gap-2 border-indigo-500/30 text-indigo-600 hover:text-indigo-700 hover:bg-indigo-50/50 dark:text-indigo-400 dark:hover:text-indigo-300 dark:hover:bg-indigo-950/20"
              title="Configure unit-wise rates for Steel, Mould, and Concrete project-wise"
            >
              <BadgePercent className="h-4 w-4" /> Project Rate
            </Button>
            <Button onClick={handleNewPOClick} className="gap-2">
              <Plus className="h-4 w-4" /> NEW PO
            </Button>
            <Button
              onClick={() => setShowFullScreenReport(true)}
              variant="outline"
              className="gap-2 border-primary/20 text-primary hover:bg-primary/5"
            >
              <FileText className="h-4 w-4" /> Report
            </Button>
          </div>
        }
      />
      <div className="p-6 space-y-5">
        <Dialog open={showNewPO} onOpenChange={setShowNewPO}>
          <DialogContent className="max-w-2xl">
            <DialogHeader>
              <DialogTitle className="text-xl">Production Order</DialogTitle>
            </DialogHeader>
            <div className="grid grid-cols-4 gap-6 py-6">
              <div>
                <label className="text-xs text-muted-foreground mb-2 block">PO No</label>
                <Input value={poNo} onChange={(e) => setPoNo(e.target.value)} placeholder="e.g. PO-2026-001" className="font-mono font-bold" />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-2 block">Bay</label>
                <Select value={bay} onValueChange={setBay}>
                  <SelectTrigger><SelectValue placeholder="Select the bay" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="3rd Phase">3rd Phase</SelectItem>
                    <SelectItem value="4th Phase">4th Phase</SelectItem>
                    <SelectItem value="Column & Beam">Column & Beam</SelectItem>
                    <SelectItem value="HCS">HCS</SelectItem>
                    <SelectItem value="KPR Site">KPR Site</SelectItem>
                    <SelectItem value="Well Panel">Well Panel</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-2 block">PO Date</label>
                <Input type="date" value={poDate} readOnly className="bg-muted/30" />
              </div>
              <div>
                <label className="text-xs text-muted-foreground mb-2 block">Status</label>
                <Select value={status} onValueChange={setStatus}>
                  <SelectTrigger><SelectValue placeholder="Select status" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Approved">Approved</SelectItem>
                    <SelectItem value="Cancelled">Cancelled</SelectItem>
                    <SelectItem value="Closed">Closed</SelectItem>
                    <SelectItem value="Casted">Casted</SelectItem>
                    <SelectItem value="Pending">Pending</SelectItem>
                    <SelectItem value="Verified">Verified</SelectItem>
                    <SelectItem value="Planned">Planned</SelectItem>
                    <SelectItem value="Released">Released</SelectItem>
                    <SelectItem value="In Production">In Production</SelectItem>
                    <SelectItem value="Completed">Completed</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="flex justify-center pb-2">
              <Button onClick={handleCreateOrder} className="bg-[#4ade80] hover:bg-[#4ade80]/90 text-white min-w-[150px] font-medium">Create Order</Button>
            </div>
          </DialogContent>
        </Dialog>


        <div className="grid md:grid-cols-3 gap-3">
          <StatCard
            label="Planned"
            value={orders.reduce((sum: number, o: any) => {
              const els = getDeduplicatedPOElements(o);
              if (els.length > 0) {
                return sum + els.filter((e: any) => mapToPOStatus(e.status) === "Planned").length;
              }
              return sum + (mapToPOStatus(o.status) === "Planned" ? (Number(o.elements) || 0) : 0);
            }, 0)}
          />
          <StatCard
            label="In Production"
            value={orders.reduce((sum: number, o: any) => {
              const els = getDeduplicatedPOElements(o);
              if (els.length > 0) {
                return sum + els.filter((e: any) => mapToPOStatus(e.status) === "In Production").length;
              }
              return sum + (mapToPOStatus(o.status) === "In Production" ? (Number(o.elements) || 0) : 0);
            }, 0)}
          />
          <StatCard
            label="Casted"
            value={orders.reduce((sum: number, o: any) => {
              const els = getDeduplicatedPOElements(o);
              if (els.length > 0) {
                return sum + els.filter((e: any) => mapToPOStatus(e.status) === "Casted").length;
              }
              return sum + (mapToPOStatus(o.status) === "Casted" ? (Number(o.elements) || 0) : 0);
            }, 0)}
            accent="green"
          />
        </div>
        <div className="border border-border rounded-sm bg-card overflow-hidden shadow-xs">
          {/* Table Header Filter Toolbar */}
          <div className="px-4 py-3 border-b border-border bg-muted/20 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <ClipboardList className="h-4 w-4 text-primary" />
              <span className="font-semibold text-sm text-foreground">Production Orders</span>
              <span className="text-xs text-muted-foreground">({filteredOrders.length} of {orders.length})</span>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
              <div className="relative w-full sm:w-60">
                <Search className="h-3.5 w-3.5 absolute left-2.5 top-2.5 text-muted-foreground" />
                <Input
                  placeholder="Search PO #, bay, project..."
                  value={tableSearch}
                  onChange={(e) => setTableSearch(e.target.value)}
                  className="h-8 pl-8 text-xs bg-background"
                />
              </div>

              {uniqueBays.length > 0 && (
                <Select value={tableBayFilter} onValueChange={setTableBayFilter}>
                  <SelectTrigger className="h-8 w-28 text-xs bg-background">
                    <SelectValue placeholder="All Bays" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Bays</SelectItem>
                    {uniqueBays.map((b) => (
                      <SelectItem key={b} value={b}>Bay {b}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}

              <div className="flex items-center gap-1.5">
                <Filter className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                <Select value={tableStatusFilter} onValueChange={setTableStatusFilter}>
                  <SelectTrigger className="h-8 w-36 text-xs bg-background">
                    <SelectValue placeholder="All Statuses" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Statuses</SelectItem>
                    <SelectItem value="Planned">Planned</SelectItem>
                    <SelectItem value="In Production">In Production</SelectItem>
                    <SelectItem value="Casted">Casted</SelectItem>
                    <SelectItem value="Completed">Completed</SelectItem>
                    <SelectItem value="Pending">Pending</SelectItem>
                    <SelectItem value="Approved">Approved</SelectItem>
                    <SelectItem value="Released">Released</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>

          <table className="w-full text-sm">
            <thead className="bg-muted/30 border-b border-border">
              <tr className="text-[10px] uppercase tracking-wider mono text-muted-foreground">
                <th className="text-left px-4 py-2.5">
                  <ColumnFilterHeader label="PO #" columnKey="po_no" data={orders} accessor={orderAccessor} state={colState} onStateChange={setColState} />
                </th>
                <th className="text-left px-4 py-2.5">
                  <ColumnFilterHeader label="Date" columnKey="po_date" data={orders} accessor={orderAccessor} state={colState} onStateChange={setColState} />
                </th>
                <th className="text-left px-4 py-2.5">
                  <ColumnFilterHeader label="Bay" columnKey="bay" data={orders} accessor={orderAccessor} state={colState} onStateChange={setColState} />
                </th>
                <th className="text-left px-4 py-2.5">
                  <ColumnFilterHeader label="Projects" columnKey="projects" data={orders} accessor={orderAccessor} state={colState} onStateChange={setColState} />
                </th>
                <th className="text-right px-4 py-2.5">
                  <ColumnFilterHeader label="Total Elements" columnKey="total_elements" data={orders} accessor={orderAccessor} state={colState} onStateChange={setColState} className="justify-end" />
                </th>
                <th className="text-right px-4 py-2.5">
                  <ColumnFilterHeader label="Planned Conc. (m³)" columnKey="planned_conc" data={orders} accessor={orderAccessor} state={colState} onStateChange={setColState} className="justify-end" />
                </th>
                <th className="text-right px-4 py-2.5">
                  <ColumnFilterHeader label="Planned Steel (MT)" columnKey="planned_steel" data={orders} accessor={orderAccessor} state={colState} onStateChange={setColState} className="justify-end" />
                </th>
                <th className="text-left px-4 py-2.5">
                  <ColumnFilterHeader label="Status" columnKey="status" data={orders} accessor={orderAccessor} state={colState} onStateChange={setColState} />
                </th>
                <th className="w-12 px-2 py-2.5 text-center"></th>
              </tr>
            </thead>
            <tbody>{filteredOrders.length > 0 ? filteredOrders.map((o: any) => {
              const elementsList = getDeduplicatedPOElements(o);
              const presentCount = elementsList.length > 0 ? elementsList.length : (o.elements ? Number(o.elements) : 0);
              const plannedCount = elementsList.filter((e: any) => mapToPOStatus(e.status) === "Planned").length;
              const inProdCount = elementsList.filter((e: any) => mapToPOStatus(e.status) === "In Production").length;
              const completedCount = elementsList.filter((e: any) => mapToPOStatus(e.status) === "Casted").length;

              let totalVolume = 0;
              let totalSteelMT = 0;

              for (const el of elementsList) {
                totalVolume += getPlannedVolume(el);
                totalSteelMT += getPlannedSteel(el);
              }

              const displayVolume = totalVolume > 0 ? totalVolume.toFixed(2) : (Number(o.concrete) > 0 ? Number(o.concrete).toFixed(2) : "0.00");
              const displaySteel = totalSteelMT > 0 ? totalSteelMT.toFixed(3) : (Number(o.steel) > 0 ? Number(o.steel).toFixed(3) : "0.000");

              let displayStatus = o.status || "Planned";
              if (elementsList.length > 0) {
                if (completedCount === elementsList.length) {
                  displayStatus = "Casted";
                } else if (completedCount > 0 || inProdCount > 0 || o.status === "In Production") {
                  displayStatus = "In Production";
                } else {
                  displayStatus = "Planned";
                }
              } else {
                displayStatus = o.status || "Planned";
              }

              const chartData = [
                { name: 'In Production', value: inProdCount, color: '#007acc' },
                { name: 'Casted', value: completedCount, color: '#D9A700' },
                { name: 'Planned', value: plannedCount, color: '#64748B' }
              ].filter(d => d.value > 0);

              const projectCodesSet = new Set<string>();
              elementsList.forEach((e: any) => {
                if (e.project_code) projectCodesSet.add(e.project_code);
              });
              if (projectCodesSet.size === 0 && o.project_code) {
                projectCodesSet.add(o.project_code);
              }
              if (projectCodesSet.size === 0 && o.project) {
                String(o.project).split(",").map((s: string) => s.trim()).filter(Boolean).forEach((c: string) => projectCodesSet.add(c));
              }
              const poProjects = Array.from(projectCodesSet).map(code => {
                const proj = projects.find((p: any) => p.project_code === code || p.id === code);
                return {
                  code,
                  name: proj?.project_name || code
                };
              });

              const projectNames = poProjects.map(p => p.name);

              return (
                <tr
                  key={o.id}
                  className="border-b border-border/60 hover:bg-accent/5 cursor-pointer"
                  onClick={(e) => {
                    const target = e.target as HTMLElement;
                    if (target.closest('button') || target.closest('a')) {
                      return;
                    }
                    navigate({ to: "/production-orders/$orderId", params: { orderId: o.id } });
                  }}
                >
                  <td className="px-4 py-3 mono text-primary">
                    <HoverCard>
                      <HoverCardTrigger asChild>
                        <Link to="/production-orders/$orderId" params={{ orderId: o.id }} className="underline-offset-4 hover:underline font-medium">
                          {o.po_no}
                        </Link>
                      </HoverCardTrigger>
                      <HoverCardContent className="w-80 shadow-lg border-muted z-50 text-left font-sans">
                        <div className="space-y-4">
                          <div>
                            <h4 className="font-semibold text-sm mb-1.5 text-foreground">Projects in Order</h4>
                            <div className="text-xs text-muted-foreground flex flex-col gap-1.5">
                              {projectNames.length > 0 ? projectNames.map((name: any, i) => (
                                <span key={i} className="flex items-center gap-1.5"><span className="w-1.5 h-1.5 rounded-full bg-primary flex-shrink-0" /> <span className="truncate">{name as string}</span></span>
                              )) : <span>No projects attached</span>}
                            </div>
                          </div>
                          {chartData.length > 0 && (
                            <div>
                              <h4 className="font-semibold text-sm mb-2 text-foreground">Status Breakdown</h4>
                              <div className="h-32 w-full">
                                <ResponsiveContainer width="100%" height="100%">
                                  <PieChart>
                                    <Pie
                                      data={chartData}
                                      cx="50%"
                                      cy="50%"
                                      innerRadius={25}
                                      outerRadius={45}
                                      paddingAngle={2}
                                      dataKey="value"
                                    >
                                      {chartData.map((entry, index) => (
                                        <Cell key={`cell-${index}`} fill={entry.color} />
                                      ))}
                                    </Pie>
                                    <RechartsTooltip formatter={(value) => [`${value} elements`, 'Count']} contentStyle={{ fontSize: '12px' }} />
                                  </PieChart>
                                </ResponsiveContainer>
                              </div>
                              <div className="flex flex-wrap gap-2.5 mt-2 justify-center">
                                {chartData.map((entry, index) => (
                                  <div key={index} className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
                                    <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: entry.color }} />
                                    <span>{entry.name} <span className="font-medium text-foreground">({entry.value})</span></span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      </HoverCardContent>
                    </HoverCard>
                  </td>
                  <td className="mono text-xs text-muted-foreground">{o.po_date}</td>
                  <td className="mono text-xs">{o.bay || "-"}</td>
                  <td className="px-4 py-3" onClick={(e) => e.stopPropagation()}>
                    {poProjects.length > 0 ? (
                      <HoverCard openDelay={100} closeDelay={150}>
                        <HoverCardTrigger asChild>
                          <div className="flex items-center gap-1.5 cursor-pointer max-w-[200px]">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-primary/10 text-primary border border-primary/20 truncate">
                              <Building2 className="w-3 h-3 shrink-0" />
                              <span className="truncate">{poProjects[0].code}</span>
                            </span>
                            {poProjects.length > 1 && (
                              <span className="inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-muted text-muted-foreground border shrink-0">
                                +{poProjects.length - 1}
                              </span>
                            )}
                          </div>
                        </HoverCardTrigger>
                        <HoverCardContent className="w-80 shadow-xl border-border bg-card p-3 z-50 text-left font-sans" align="start">
                          <div className="space-y-2.5">
                            <div className="flex items-center justify-between border-b border-border pb-2">
                              <div className="flex items-center gap-1.5">
                                <Building2 className="w-4 h-4 text-primary" />
                                <span className="font-semibold text-xs text-foreground">Projects in Order</span>
                              </div>
                              <span className="text-[10px] font-mono bg-primary/10 text-primary px-1.5 py-0.5 rounded font-medium">
                                {poProjects.length} {poProjects.length === 1 ? "Project" : "Projects"}
                              </span>
                            </div>
                            <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                              {poProjects.map((proj, pIdx) => {
                                const elCount = elementsList.filter((e: any) => e.project_code === proj.code).length;
                                return (
                                  <div key={pIdx} className="p-2 rounded bg-muted/40 border border-border/50 text-xs space-y-0.5">
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="font-mono font-semibold text-primary">{proj.code}</span>
                                      {elCount > 0 && (
                                        <span className="text-[10px] font-mono text-muted-foreground bg-background px-1.5 py-0.5 rounded border border-border/50">
                                          {elCount} elements
                                        </span>
                                      )}
                                    </div>
                                    <div className="text-[11px] text-muted-foreground leading-snug line-clamp-2">
                                      {proj.name}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        </HoverCardContent>
                      </HoverCard>
                    ) : (
                      <span className="text-muted-foreground text-xs italic">—</span>
                    )}
                  </td>
                  <td className="text-right tabular">{presentCount}</td>
                  <td className="text-right tabular">{displayVolume}</td>
                  <td className="text-right tabular">{displaySteel}</td>
                  <td className="px-4"><StatusBadge status={displayStatus} /></td>
                  <td className="px-2 text-center" onClick={(e) => e.stopPropagation()}>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-7 text-muted-foreground hover:text-red-500 cursor-pointer"
                      title={`Delete ${o.po_no}`}
                      onClick={(e) => handleDeletePO(o, e)}
                    >
                      <Trash2 className="size-3.5" />
                    </Button>
                  </td>
                </tr>
              );
            }) : (
              <tr><td colSpan={10} className="px-4 py-8 text-center text-muted-foreground border-b border-border/60">No production orders found</td></tr>
            )}</tbody>
          </table>
        </div>
      </div>



      <Dialog open={showCompletionDialog} onOpenChange={setShowCompletionDialog}>
        <DialogContent className="max-w-5xl">
          <DialogHeader>
            <DialogTitle>Order Completion & Activity Logging - {selectedPO?.po_no}</DialogTitle>
          </DialogHeader>
          <div className="py-4 space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-sm font-medium">Activity Type</label>
                <Select value={activityType} onValueChange={setActivityType}>
                  <SelectTrigger><SelectValue placeholder="Select Activity" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Mould_Prep">Mould Prep Done</SelectItem>
                    <SelectItem value="Steel_Tied">Steel Tied</SelectItem>
                    <SelectItem value="Casted">Concrete Casted</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">Subcontractor</label>
                <Select value={selectedSubcontractor} onValueChange={setSelectedSubcontractor}>
                  <SelectTrigger><SelectValue placeholder="Select Subcontractor" /></SelectTrigger>
                  <SelectContent>
                    {subcontractors.map((s: any) => (
                      <SelectItem key={s.id} value={s.id}>{s.company_name} ({s.code})</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="border border-border rounded-md mt-4 max-h-[55vh] overflow-y-auto">
              {(() => {
                const selectedElementsList = getDeduplicatedPOElements(selectedPO);
                return (
                  <table className="w-full text-sm text-left">
                    <thead className="bg-muted sticky top-0">
                      <tr>
                        <th className="px-3 py-2 w-10">
                          <Checkbox
                            checked={selectedElementsList.length > 0 && completionSelectedElements.length === selectedElementsList.length}
                            onCheckedChange={(checked) => {
                              if (checked && selectedPO) {
                                setCompletionSelectedElements(selectedElementsList.map((el: any) => el.id));
                              } else {
                                setCompletionSelectedElements([]);
                              }
                            }}
                          />
                        </th>
                        <th className="px-3 py-2">Mark</th>
                        <th className="px-3 py-2">Type</th>
                        <th className="px-3 py-2">Mould Done By</th>
                        <th className="px-3 py-2">Steel Done By</th>
                        <th className="px-3 py-2">Concrete Done By</th>
                        <th className="px-3 py-2">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedElementsList.map((el: any) => {
                        if (!el) return null;
                        const contractors = elementContractorsMap[el.id] || elementContractorsMap[el.mark] || { mouldDoneBy: "—", steelDoneBy: "—", concreteDoneBy: "—" };
                        return (
                          <tr key={el.id} className="border-t border-border">
                            <td className="px-3 py-2">
                              <Checkbox
                                checked={completionSelectedElements.includes(el.id)}
                                onCheckedChange={(checked) => {
                                  if (checked) setCompletionSelectedElements(prev => [...prev, el.id]);
                                  else setCompletionSelectedElements(prev => prev.filter(id => id !== el.id));
                                }}
                              />
                            </td>
                            <td className="px-3 py-2 mono">{el.mark}</td>
                            <td className="px-3 py-2">{el.type}</td>
                            <td className="px-3 py-2 text-xs text-muted-foreground">{contractors.mouldDoneBy}</td>
                            <td className="px-3 py-2 text-xs text-muted-foreground">{contractors.steelDoneBy}</td>
                            <td className="px-3 py-2 text-xs text-muted-foreground">{contractors.concreteDoneBy}</td>
                            <td className="px-3 py-2"><StatusBadge status={el.status || "Planned"} /></td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                );
              })()}
            </div>
          </div>
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setShowCompletionDialog(false)}>Cancel</Button>
            <Button onClick={handleLogActivity} disabled={!selectedSubcontractor || completionSelectedElements.length === 0}>
              Log Activity
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Project Rates Configuration Modal */}
      <Dialog 
        open={showProjectRatesModal} 
        onOpenChange={(open) => {
          setShowProjectRatesModal(open);
        }}
      >
        <DialogContent className="max-w-4xl max-h-[90vh] flex flex-col p-6">
          <DialogHeader className="pb-3 border-b border-border">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400">
                <BadgePercent className="w-5 h-5" />
              </div>
              <div>
                <DialogTitle className="text-lg font-bold">Project Rates Configuration</DialogTitle>
                <DialogDescription className="sr-only">Project Rates Configuration</DialogDescription>
              </div>
            </div>
          </DialogHeader>

          {/* Project Dropdown Selector Bar */}
          <div className="flex items-center justify-between gap-3 p-3 bg-muted/30 rounded-lg border border-border">
            <div className="flex items-center gap-2.5 flex-1 min-w-0">
              <Label className="text-xs font-bold text-foreground uppercase tracking-wider whitespace-nowrap flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5 text-primary" /> Select Project:
              </Label>
              <Select value={selectedProjectCode} onValueChange={handleSelectProject}>
                <SelectTrigger className="w-full max-w-md h-9 text-xs font-medium bg-background shadow-2xs">
                  <SelectValue placeholder="Choose a project to configure rates..." />
                </SelectTrigger>
                <SelectContent className="max-h-72">
                  {projects.map((p: any) => {
                    const code = (p.project_code || p.id || "").trim().toUpperCase();
                    return (
                      <SelectItem key={p.id || code} value={code} className="text-xs">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-primary px-1.5 py-0.5 rounded bg-primary/10 border border-primary/20 text-[11px]">
                            {code}
                          </span>
                          <span className="truncate max-w-[280px] font-medium">{p.project_name || "—"}</span>
                        </div>
                      </SelectItem>
                    );
                  })}
                </SelectContent>
              </Select>
            </div>

            {selectedProjectDetail && (
              <Badge variant="secondary" className="text-[10px] bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border-indigo-200 shrink-0">
                Individual Project Rates
              </Badge>
            )}
          </div>

          {selectedProjectDetail ? (
            <>
              <div className="flex-1 overflow-y-auto space-y-4 pr-1 pt-1">
                {/* 1. Base Material Rates */}
                <div>
                  <h4 className="text-xs font-semibold text-foreground uppercase tracking-wider mb-2 flex items-center gap-1.5 text-muted-foreground">
                    <Building2 className="w-3.5 h-3.5 text-primary" /> Base Production Labour Rates
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 bg-muted/20 p-3.5 rounded-lg border border-border/70">
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-foreground">
                        Steel Labour Rate
                      </label>
                      <div className="relative">
                        <Input
                          type="number"
                          min="0"
                          step="0.01"
                          value={selectedProjectDetail.steelRate}
                          onChange={(e) => updateDetailSteel(Number(e.target.value))}
                          className="h-9 font-mono text-xs pr-10 bg-background"
                        />
                        <span className="absolute right-3 top-2.5 text-[11px] text-muted-foreground pointer-events-none">/kg</span>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-foreground">
                        Concrete Labour Rate
                      </label>
                      <div className="relative">
                        <Input
                          type="number"
                          min="0"
                          step="0.01"
                          value={selectedProjectDetail.concreteRate}
                          onChange={(e) => updateDetailConcrete(Number(e.target.value))}
                          className="h-9 font-mono text-xs pr-10 bg-background"
                        />
                        <span className="absolute right-3 top-2.5 text-[11px] text-muted-foreground pointer-events-none">/m³</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* 2. Multiple Mould Rates */}
                <div className="space-y-2.5 pt-1">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-xs font-semibold text-foreground uppercase tracking-wider flex items-center gap-1.5 text-muted-foreground">
                      <Layers className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                      Mould Labour Rates by Work Complexity
                      <Badge variant="secondary" className="text-[10px] font-mono ml-1 px-1.5 py-0">
                        {selectedProjectDetail.mouldRates?.length || 0} Defined
                      </Badge>
                    </h4>
                    <div className="flex items-center gap-2 shrink-0">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={applyStandardMouldPreset}
                        className="h-7 text-xs border-dashed gap-1 text-muted-foreground hover:text-foreground"
                        title="Reset to Flat Surface (₹350) + Critical with Openings (₹500)"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                        Standard Preset
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        onClick={addMouldRateType}
                        className="h-7 text-xs gap-1 bg-indigo-600 hover:bg-indigo-700 text-white"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Add Mould Rate Type
                      </Button>
                    </div>
                  </div>

                  <div className="border border-border rounded-lg overflow-hidden bg-card shadow-2xs">
                    <table className="w-full text-xs">
                      <thead className="bg-muted/50 border-b border-border text-[11px] font-semibold text-muted-foreground uppercase">
                        <tr>
                          <th className="text-left px-4 py-2.5">Work / Mould Complexity Type</th>
                          <th className="text-left px-3 py-2.5 w-44">Labour Rate (₹/pc)</th>
                          <th className="text-center px-3 py-2.5 w-28">Default Type</th>
                          <th className="text-center px-3 py-2.5 w-16">Remove</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/60">
                        {selectedProjectDetail.mouldRates?.map((mr, idx) => (
                          <tr key={mr.id || idx} className="hover:bg-muted/20 transition-colors">
                            <td className="px-4 py-2.5">
                              <Input
                                value={mr.name}
                                onChange={(e) => updateMouldTypeName(idx, e.target.value)}
                                placeholder="e.g. Flat Surface Wall / With Windows & Openings"
                                className="h-8 text-xs font-medium bg-background"
                              />
                            </td>
                            <td className="px-3 py-2.5">
                              <div className="relative">
                                <Input
                                  type="number"
                                  min="0"
                                  step="0.01"
                                  value={mr.rate}
                                  onChange={(e) => updateMouldTypeRate(idx, Number(e.target.value))}
                                  className="h-8 text-xs font-mono font-semibold pr-8 bg-background"
                                />
                                <span className="absolute right-2 top-2 text-[10px] text-muted-foreground pointer-events-none">/pc</span>
                              </div>
                            </td>
                            <td className="px-3 py-2.5 text-center">
                              <button
                                type="button"
                                onClick={() => setMouldTypeDefault(idx)}
                                className={cn(
                                  "px-2.5 py-1 rounded text-[11px] font-medium transition-colors border select-none",
                                  mr.isDefault 
                                    ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30 font-semibold shadow-2xs"
                                    : "bg-muted text-muted-foreground border-transparent hover:border-border hover:text-foreground"
                                )}
                                title={mr.isDefault ? "Current default mould rate for this project" : "Click to set as primary default"}
                              >
                                {mr.isDefault ? "✓ Default" : "Set Default"}
                              </button>
                            </td>
                            <td className="px-3 py-2.5 text-center">
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                                disabled={(selectedProjectDetail.mouldRates?.length || 0) <= 1}
                                onClick={() => deleteMouldRateType(idx)}
                                title={(selectedProjectDetail.mouldRates?.length || 0) <= 1 ? "At least one mould rate is required" : "Remove mould rate type"}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </Button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>

              {/* Modal Footer */}
              <div className="flex items-center justify-between pt-4 border-t border-border mt-3">
                <Button variant="outline" size="sm" onClick={() => setShowProjectRatesModal(false)}>
                  Cancel
                </Button>
                <Button 
                  size="sm" 
                  onClick={handleSaveIndividualProjectRates} 
                  disabled={!selectedProjectDetail}
                  className="bg-indigo-600 hover:bg-indigo-700 text-white gap-1.5 font-medium"
                >
                  <Save className="w-3.5 h-3.5" /> Save Rates for {selectedProjectDetail.projectCode}
                </Button>
              </div>
            </>
          ) : (
            <div className="py-12 text-center text-sm text-muted-foreground">
              Please select a project from the dropdown above to configure production rates.
            </div>
          )}

        </DialogContent>
      </Dialog>
    </div>
  );
}
