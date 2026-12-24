import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Tooltip as UiTooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { useState, useEffect, useMemo } from "react";
import { Info, Plus, Trash2, Edit2, Check, X, RefreshCw, Upload, Download, Copy, Eye, Lock, Unlock, ArrowRight, TrendingUp, TrendingDown, LayoutList, History, Layers, Calculator, Save, FileSpreadsheet, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { parseElementTypeFromMark, getCanonicalElementCategory, isElementMatchToCategory, matchElementToBOQName } from "@/lib/revit-sync";

const EMPTY_ARRAY: any[] = [];

export const Route = createFileRoute("/tender-estimate")({
  head: () => ({ meta: [{ title: "Tender Estimate · Precast ERP" }] }),
  component: TenderEstimatePage,
});

// Interfaces for Tender BOQ Line
interface BOQLine {
  id: string;
  name: string;
  unit: string;
  qty: number;
  billingRate: number;
  netAmount: number;
  materialCost: number;
  steelCost?: number;
  strandsCost?: number;
  consumableCost: number;
  labourCost: number;
  machineryCost?: number;
  actualQtyOverride?: number;
  actualMaterialCostOverride?: number;
  actualConsumableCostOverride?: number;
  actualLabourCostOverride?: number;
}

interface RawMaterialMixRow {
  id: string;
  name: string;
  rate: number;
  grades: Record<string, number>;
}

export interface ProjectRawMaterialRate {
  id: string;
  item: string;
  unit: string;
  rate: number;
}

export interface ProjectDesignMixProportion {
  id: string;
  item: string;
  unit: string;
  grades: Record<string, number>;
}

const DEFAULT_MIX_GRADES = ["M30", "M40", "M50", "M50-HCS", "M60", "M80"];

export const DEFAULT_PROJECT_RAW_MATERIAL_RATES: ProjectRawMaterialRate[] = [
  { id: "rm-1", item: "Cement", unit: "Tn", rate: 6800.00 },
  { id: "rm-2", item: "Steel", unit: "Tn", rate: 55000.00 },
  { id: "rm-3", item: "Strands", unit: "Tn", rate: 70000.00 },
  { id: "rm-4", item: "12.5mm Aggregate", unit: "Tn", rate: 950.00 },
  { id: "rm-5", item: "20mm Aggregate", unit: "Tn", rate: 950.00 },
  { id: "rm-6", item: "Admixture", unit: "Ltrs", rate: 30.00 },
  { id: "rm-7", item: "Flyash", unit: "Tn", rate: 2200.00 },
  { id: "rm-8", item: "Metal Sand", unit: "Tn", rate: 950.00 },
  { id: "rm-9", item: "RCC Labour", unit: "M3", rate: 2500.00 },
  { id: "rm-10", item: "HCS Labour", unit: "M3", rate: 1500.00 },
  { id: "rm-11", item: "Consumables", unit: "M3", rate: 500.00 },
  { id: "rm-12", item: "RCC Machinaries", unit: "M3", rate: 750.00 },
  { id: "rm-13", item: "HCS Machinaries", unit: "M3", rate: 1500.00 },
];

export const DEFAULT_PROJECT_DESIGN_MIX_PROPORTIONS: ProjectDesignMixProportion[] = [
  { id: "dm-1", item: "12.5mm Aggregate", unit: "Tn", grades: { M30: 0.45, M35: 0.45, M40: 0.45, M50: 0.48, "M50-HCS": 0.85, M60: 0.85, M80: 0.85 } },
  { id: "dm-2", item: "20mm Aggregate", unit: "Tn", grades: { M30: 0.55, M35: 0.55, M40: 0.55, M50: 0.52, "M50-HCS": 0, M60: 0, M80: 0 } },
  { id: "dm-3", item: "Admixture", unit: "Ltrs", grades: { M30: 2.00, M35: 2.25, M40: 2.50, M50: 3.00, "M50-HCS": 3.50, M60: 4.00, M80: 5.00 } },
  { id: "dm-4", item: "Cement", unit: "Tn", grades: { M30: 0.35, M35: 0.365, M40: 0.38, M50: 0.40, "M50-HCS": 0.42, M60: 0.45, M80: 0.50 } },
  { id: "dm-5", item: "Flyash", unit: "Tn", grades: { M30: 0.05, M35: 0.065, M40: 0.08, M50: 0.10, "M50-HCS": 0.10, M60: 0.10, M80: 0.10 } },
  { id: "dm-6", item: "Metal Sand", unit: "Tn", grades: { M30: 0.80, M35: 0.81, M40: 0.82, M50: 0.82, "M50-HCS": 0.85, M60: 0.85, M80: 0.85 } },
];

const DEFAULT_ANNALAKSHMI_BOQ: BOQLine[] = [
  { id: "boq-1", name: "Solid Slab", unit: "CUM", qty: 250, billingRate: 15450, netAmount: 3862500, materialCost: 8500, consumableCost: 500, labourCost: 2500 },
  { id: "boq-2", name: "Precast Wall", unit: "CUM", qty: 1200, billingRate: 16800, netAmount: 20160000, materialCost: 9200, consumableCost: 500, labourCost: 2500 },
  { id: "boq-3", name: "Precast Beam", unit: "CUM", qty: 350, billingRate: 17200, netAmount: 6020000, materialCost: 9500, consumableCost: 500, labourCost: 2500 },
  { id: "boq-4", name: "Precast Column", unit: "CUM", qty: 450, billingRate: 18500, netAmount: 8325000, materialCost: 10200, consumableCost: 500, labourCost: 2500 },
  { id: "boq-5", name: "Precast Staircase", unit: "CUM", qty: 120, billingRate: 16200, netAmount: 1944000, materialCost: 8900, consumableCost: 500, labourCost: 2500 },
  { id: "boq-6", name: "Precast HCS", unit: "CUM", qty: 600, billingRate: 14800, netAmount: 8880000, materialCost: 7800, consumableCost: 400, labourCost: 1500 },
];

const formatINR = (val: number) => {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(val);
};

function TenderEstimatePage() {
  const queryClient = useQueryClient();
  const [selectedProjectCode, setSelectedProjectCode] = useState<string>("");
  const [activeTab, setActiveTab] = useState<string>("raw-material-design-mix");
  const [selectedDetailedElement, setSelectedDetailedElement] = useState<string>("");
  const [tenderAmountInput, setTenderAmountInput] = useState<string>("");

  // Fetch Projects list from database
  const projectsQuery = useQuery({
    queryKey: ["project_master_for_tracker"],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("project_master").select("*").order("created_at", { ascending: false });
      if (error) throw error;
      return data || [];
    }
  });
  const projects = projectsQuery.data || EMPTY_ARRAY;

  // Selected project starts empty until chosen from dropdown
  const selectedProject = useMemo(() => {
    return projects.find((p: any) => p.project_code === selectedProjectCode);
  }, [projects, selectedProjectCode]);

  // Sync tender amount input when selected project changes
  useEffect(() => {
    if (selectedProject) {
      setTenderAmountInput(selectedProject.tender_amount ? String(selectedProject.tender_amount) : "");
    }
  }, [selectedProject]);

  const updateTenderAmountMutation = useMutation({
    mutationFn: async (amt: number) => {
      if (!selectedProject?.id) return;
      const { error } = await (supabase as any)
        .from("project_master")
        .update({ tender_amount: amt })
        .eq("id", selectedProject.id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["project_master_for_tracker"] });
      toast.success("Tender Contract Value updated successfully!");
    },
    onError: (err: any) => {
      toast.error("Error updating contract value: " + err.message);
    }
  });

  const handleUpdateTenderAmount = () => {
    const val = parseFloat(tenderAmountInput);
    if (isNaN(val) || val < 0) {
      toast.error("Please enter a valid contract amount.");
      return;
    }
    updateTenderAmountMutation.mutate(val);
  };

  // Tender BOQs map by project code
  const [projectBOQs, setProjectBOQs] = useState<Record<string, BOQLine[]>>({});
  const [editingBOQ, setEditingBOQ] = useState<BOQLine[]>([]);

  // Local state for Tender Analysis Grid editing
  const [editingRateAnalysisRows, setEditingRateAnalysisRows] = useState<any[]>([]);

  // State for Project Raw Material & Design Mix Tab
  const [projectRawRates, setProjectRawRates] = useState<ProjectRawMaterialRate[]>(DEFAULT_PROJECT_RAW_MATERIAL_RATES);
  const [projectDesignMixProportions, setProjectDesignMixProportions] = useState<ProjectDesignMixProportion[]>(DEFAULT_PROJECT_DESIGN_MIX_PROPORTIONS);

  // New BOQ Line form states
  const [newLineName, setNewLineName] = useState("");
  const [newLineUnit, setNewLineUnit] = useState("CUM");
  const [newLineQty, setNewLineQty] = useState("");
  const [newLineRate, setNewLineRate] = useState("");
  const [newLineNetAmt, setNewLineNetAmt] = useState("");
  const [newLineConcreteCost, setNewLineConcreteCost] = useState("");
  const [newLineSteelCost, setNewLineSteelCost] = useState("");
  const [newLineStrandsCost, setNewLineStrandsCost] = useState("");
  const [newLineCon, setNewLineCon] = useState("");
  const [newLineLab, setNewLineLab] = useState("");

  const calculatedGradeMaterialCosts = useMemo(() => {
    const totals: Record<string, number> = {};
    DEFAULT_MIX_GRADES.forEach(grade => {
      let sum = 0;
      projectDesignMixProportions.forEach(propRow => {
        const propQty = propRow.grades[grade] || 0;
        if (propQty > 0) {
          const propName = propRow.item.toLowerCase().replace(/[^a-z0-9]/g, "");
          const rateItem = projectRawRates.find(r => {
            const rawName = r.item.toLowerCase().replace(/[^a-z0-9]/g, "");
            return rawName === propName || rawName.includes(propName) || propName.includes(rawName);
          });
          const rateVal = rateItem ? rateItem.rate : 0;
          sum += propQty * rateVal;
        }
      });
      totals[grade] = sum;
    });
    return totals;
  }, [projectRawRates, projectDesignMixProportions]);

  // Auto-sync concrete rate in editingRateAnalysisRows based on element grade matching calculatedGradeMaterialCosts
  useEffect(() => {
    if (editingRateAnalysisRows.length === 0) return;

    let updated = false;
    const syncedRows = editingRateAnalysisRows.map(row => {
      const gradeKey = (row.grade || "M50").trim().toUpperCase();
      const normGrade = gradeKey === "M50_HCS" ? "M50-HCS" : gradeKey;

      if (normGrade && calculatedGradeMaterialCosts[normGrade] !== undefined && calculatedGradeMaterialCosts[normGrade] > 0) {
        if (row.concrete !== calculatedGradeMaterialCosts[normGrade]) {
          updated = true;
          return { ...row, concrete: calculatedGradeMaterialCosts[normGrade] };
        }
      }
      return row;
    });

    if (updated) {
      setEditingRateAnalysisRows(syncedRows);
    }
  }, [calculatedGradeMaterialCosts]);

  // Select default detailed element when editingRateAnalysisRows loads
  useEffect(() => {
    if (editingRateAnalysisRows.length > 0 && !selectedDetailedElement) {
      setSelectedDetailedElement(editingRateAnalysisRows[0].element_name || "");
    }
  }, [editingRateAnalysisRows, selectedDetailedElement]);

  // Reset local edit grids when switching projects to prevent data carry-over during loading
  useEffect(() => {
    setEditingRateAnalysisRows([]);
    setSelectedDetailedElement("");
  }, [selectedProjectCode]);

  // Fetch Raw Material Rates per project
  const projectRawRatesQuery = useQuery({
    queryKey: ["project_raw_material_rates", selectedProjectCode],
    queryFn: async () => {
      if (!selectedProjectCode) return [];
      const { data, error } = await (supabase as any)
        .from("project_raw_material_rates" as any)
        .select("*")
        .eq("project_code", selectedProjectCode);
      if (error) {
        console.warn("Error loading project_raw_material_rates, using fallback:", error);
        return [];
      }
      return data || [];
    },
    enabled: !!selectedProjectCode,
  });

  // Fetch Design Mix Proportions per project
  const projectDesignMixProportionsQuery = useQuery({
    queryKey: ["project_design_mix_proportions", selectedProjectCode],
    queryFn: async () => {
      if (!selectedProjectCode) return [];
      const { data, error } = await (supabase as any)
        .from("project_design_mix_proportions" as any)
        .select("*")
        .eq("project_code", selectedProjectCode);
      if (error) {
        console.warn("Error loading project_design_mix_proportions, using fallback:", error);
        return [];
      }
      return data || [];
    },
    enabled: !!selectedProjectCode,
  });

  // Sync projectRawRates
  useEffect(() => {
    if (!selectedProjectCode) return;

    if (projectRawRatesQuery.data && projectRawRatesQuery.data.length > 0) {
      const mapped = projectRawRatesQuery.data.map((r: any) => ({
        id: r.id || ("rm-" + r.item),
        item: r.item,
        unit: r.unit,
        rate: Number(r.rate) || 0
      }));
      setProjectRawRates(mapped);
    } else {
      setProjectRawRates(DEFAULT_PROJECT_RAW_MATERIAL_RATES);
    }
  }, [selectedProjectCode, projectRawRatesQuery.data]);

  // Sync projectDesignMixProportions
  useEffect(() => {
    if (!selectedProjectCode) return;

    if (projectDesignMixProportionsQuery.data && projectDesignMixProportionsQuery.data.length > 0) {
      const mapped = projectDesignMixProportionsQuery.data.map((r: any) => ({
        id: r.id || ("dm-" + r.item),
        item: r.item,
        unit: r.unit,
        grades: {
          M30: Number(r.m30) || 0,
          M40: Number(r.m40) || 0,
          M50: Number(r.m50) || 0,
          "M50-HCS": Number(r.m50_hcs) || 0,
          M60: Number(r.m60) || 0,
          M80: Number(r.m80) || 0,
        }
      }));
      setProjectDesignMixProportions(mapped);
    } else {
      setProjectDesignMixProportions(DEFAULT_PROJECT_DESIGN_MIX_PROPORTIONS);
    }
  }, [selectedProjectCode, projectDesignMixProportionsQuery.data]);

  const saveRawMaterialAndMixMutation = useMutation({
    mutationFn: async () => {
      if (!selectedProjectCode) throw new Error("No project selected");

      const rawRecords = projectRawRates.map(r => ({
        project_code: selectedProjectCode,
        item: r.item,
        unit: r.unit,
        rate: Number(r.rate) || 0,
        updated_at: new Date().toISOString()
      }));

      const mixRecords = projectDesignMixProportions.map(r => ({
        project_code: selectedProjectCode,
        item: r.item,
        unit: r.unit,
        m30: Number(r.grades["M30"]) || 0,
        m40: Number(r.grades["M40"]) || 0,
        m50: Number(r.grades["M50"]) || 0,
        m50_hcs: Number(r.grades["M50-HCS"]) || 0,
        m60: Number(r.grades["M60"]) || 0,
        m80: Number(r.grades["M80"]) || 0,
        updated_at: new Date().toISOString()
      }));

      try {
        const { error: err1 } = await (supabase as any)
          .from("project_raw_material_rates" as any)
          .upsert(rawRecords, { onConflict: "project_code,item" });

        const { error: err2 } = await (supabase as any)
          .from("project_design_mix_proportions" as any)
          .upsert(mixRecords, { onConflict: "project_code,item" });

        if (err1 && err1.code !== "42P01") console.warn("Supabase upsert project_raw_material_rates warning:", err1);
        if (err2 && err2.code !== "42P01") console.warn("Supabase upsert project_design_mix_proportions warning:", err2);
      } catch (e: any) {
        console.warn("Supabase save warning:", e?.message);
      }

      return true;
    },
    onSuccess: () => {
      toast.success(`Raw Material & Design Mix saved successfully for ${selectedProjectCode}!`);
      queryClient.invalidateQueries({ queryKey: ["project_raw_material_rates", selectedProjectCode] });
      queryClient.invalidateQueries({ queryKey: ["project_design_mix_proportions", selectedProjectCode] });
    },
    onError: (err: any) => {
      toast.error("Failed to save: " + err.message);
    }
  });

  const handleResetRawMaterialDefaults = () => {
    if (confirm("Reset raw material rates and design mix proportions to factory default settings?")) {
      setProjectRawRates(DEFAULT_PROJECT_RAW_MATERIAL_RATES);
      setProjectDesignMixProportions(DEFAULT_PROJECT_DESIGN_MIX_PROPORTIONS);
      toast.info("Reset to factory defaults. Click Save to persist.");
    }
  };

  const handleAddRawRateRow = () => {
    const newId = `rm-${Date.now()}`;
    setProjectRawRates(prev => [...prev, { id: newId, item: "New Material Item", unit: "Tn", rate: 0 }]);
  };

  const handleDeleteRawRateRow = (id: string) => {
    if (confirm("Remove this raw material rate item?")) {
      setProjectRawRates(prev => prev.filter(r => r.id !== id));
    }
  };

  const handleAddDesignMixPropRow = () => {
    const newId = `dm-${Date.now()}`;
    const defaultGrades: Record<string, number> = {};
    DEFAULT_MIX_GRADES.forEach(g => { defaultGrades[g] = 0; });
    setProjectDesignMixProportions(prev => [...prev, { id: newId, item: "New Material Item", unit: "Tn", grades: defaultGrades }]);
  };

  const handleDeleteDesignMixPropRow = (id: string) => {
    if (confirm("Remove this design mix material proportion row?")) {
      setProjectDesignMixProportions(prev => prev.filter(r => r.id !== id));
    }
  };

  const handleDesignMixPropCellChange = (rowId: string, field: string, val: any) => {
    setProjectDesignMixProportions(prev => prev.map(row => {
      if (row.id === rowId) {
        if (field === "item") {
          return { ...row, item: val };
        } else if (field === "unit") {
          return { ...row, unit: val };
        } else {
          return {
            ...row,
            grades: {
              ...row.grades,
              [field]: parseFloat(val) || 0
            }
          };
        }
      }
      return row;
    }));
  };

  const rateAnalysisQuery = useQuery<any[]>({
    queryKey: ["project_rate_analysis", selectedProjectCode],
    enabled: !!selectedProjectCode,
    queryFn: async () => {
      let data: any[] | null = null;
      if (selectedProject?.id) {
        const res = await (supabase as any)
          .from("project_rate_analysis")
          .select("*")
          .eq("project_id", selectedProject.id);
        data = res.data;
      }
      if (!data || data.length === 0) {
        const res = await (supabase as any)
          .from("project_rate_analysis")
          .select("*")
          .eq("project_code", selectedProjectCode);
        data = res.data;
      }
      return data || [];
    }
  });
  const refetchRateAnalysis = rateAnalysisQuery.refetch;

  useEffect(() => {
    if (rateAnalysisQuery.data && rateAnalysisQuery.data.length > 0) {
      const uniqueMap = new Map<string, any>();
      rateAnalysisQuery.data.forEach((r: any) => {
        const key = (r.element_name || "").trim().toUpperCase();
        if (key && !uniqueMap.has(key)) {
          uniqueMap.set(key, r);
        }
      });
      const rows = Array.from(uniqueMap.values());
      setEditingRateAnalysisRows(rows);
      if (rows.length > 0 && !selectedDetailedElement) {
        setSelectedDetailedElement(rows[0].element_name || "");
      }
    }
  }, [rateAnalysisQuery.data, selectedProjectCode]);

  const saveRateAnalysisMutation = useMutation({
    mutationFn: async (rows: any[]) => {
      if (!selectedProjectCode) return;

      const uniqueRowsMap = new Map<string, any>();
      rows.forEach(r => {
        const cleanName = (r.element_name || "").trim().toUpperCase();
        if (cleanName) {
          const item: any = {
            project_code: selectedProjectCode,
            ...(selectedProject?.id ? { project_id: selectedProject.id } : {}),
            element_name: cleanName,
            grade: r.grade || "M50",
            rebar_density: Number(r.rebar_density) || 0,
            strands_density: Number(r.strands_density) || 0,
            concrete: Number(r.concrete) || 0,
            steel: Number(r.steel) || 0,
            strands: Number(r.strands) || 0,
            labour: Number(r.labour) || 0,
            hcs_labour: Number(r.hcs_labour) || 0,
            consumables: Number(r.consumables) || 0,
            plant_machinery: Number(r.plant_machinery) || 0,
            hcs_machinery: Number(r.hcs_machinery) || 0,
            margin: Number(r.margin) || 0,
            additional_costs: r.additional_costs || []
          };
          uniqueRowsMap.set(cleanName, item);
        }
      });

      const payload = Array.from(uniqueRowsMap.values());

      try {
        if (selectedProject?.id) {
          await (supabase as any).from("project_rate_analysis").delete().eq("project_id", selectedProject.id);
        } else {
          await (supabase as any).from("project_rate_analysis").delete().eq("project_code", selectedProjectCode);
        }
        if (payload.length > 0) {
          await (supabase as any).from("project_rate_analysis").insert(payload);
        }
      } catch (e: any) {
        console.warn("Supabase project_rate_analysis save warning:", e?.message);
      }
    },
    onSuccess: () => {
      refetchRateAnalysis();
      toast.success(`Project Rate Analysis saved successfully for ${selectedProjectCode}!`);
    },
    onError: (err: any) => {
      toast.error("Error saving rate analysis: " + err.message);
    }
  });

  const handleRateAnalysisCellChange = (index: number, field: string, val: any) => {
    const next = [...editingRateAnalysisRows];
    const finalVal = field === "element_name" && typeof val === "string" ? val.toUpperCase() : val;
    next[index] = { ...next[index], [field]: finalVal };
    setEditingRateAnalysisRows(next);
  };

  const handleAddRateAnalysisRow = () => {
    const newName = `NEW ELEMENT ${editingRateAnalysisRows.length + 1}`;
    setEditingRateAnalysisRows([
      ...editingRateAnalysisRows,
      {
        id: undefined,
        element_name: newName,
        grade: "M50",
        rebar_density: 160,
        strands_density: 0,
        concrete: calculatedGradeMaterialCosts["M50"] || 4628,
        steel: 53,
        strands: 70,
        labour: 2500,
        hcs_labour: 0,
        consumables: 500,
        plant_machinery: 750,
        hcs_machinery: 0,
        margin: 500,
        additional_costs: []
      }
    ]);
    setSelectedDetailedElement(newName);
  };

  const handleAddNewElementRate = () => {
    handleAddRateAnalysisRow();
    setActiveTab("detailed-rate-analysis");
  };

  const handleDeleteRateAnalysisRow = (index: number) => {
    if (confirm("Are you sure you want to delete this element rate analysis row?")) {
      const next = editingRateAnalysisRows.filter((_, i) => i !== index);
      setEditingRateAnalysisRows(next);
      if (next.length > 0) {
        setSelectedDetailedElement(next[0].element_name);
      } else {
        setSelectedDetailedElement("");
      }
    }
  };

  // Helper function to derive rate and breakdown costs for BOQ line from Rate Analysis
  const getDerivedCostsForBoq = (name: string, qty: number) => {
    const match = editingRateAnalysisRows.find((r: any) => {
      return isElementMatchToCategory(name, r.element_name);
    });

    if (match) {
      const perUnitConcrete = Number(match.concrete) || 0;
      const perUnitSteel = (Number(match.steel) || 0) * (match.rebar_density || 160);
      const perUnitStrands = (Number(match.strands) || 0) * (match.strands_density || 0);
      const perUnitConsumables = Number(match.consumables) || 0;
      const perUnitLabour = (Number(match.labour) || 0) + (Number(match.hcs_labour) || 0);
      const perUnitMachinery = (Number(match.plant_machinery) || 0) + (Number(match.hcs_machinery) || 0);

      const perUnitAdditionalCost = (match.additional_costs || []).reduce((acc: number, curr: any) => {
        const q = curr.qty || 1;
        const rate = curr.estimate_rate ?? 0;
        return acc + (rate * q);
      }, 0);

      const perUnitTotalCost = perUnitConcrete + perUnitSteel + perUnitStrands + perUnitConsumables + perUnitLabour + perUnitMachinery + perUnitAdditionalCost;

      const concrete = perUnitConcrete * qty;
      const steel = perUnitSteel * qty;
      const strands = perUnitStrands * qty;
      const consumables = perUnitConsumables * qty;
      const labour = perUnitLabour * qty;
      const machinery = perUnitMachinery * qty;

      const totalCost = perUnitTotalCost * qty;
      const margin = Number(match.margin) || 0;
      const billingRate = perUnitTotalCost + margin;

      return {
        concrete,
        steel,
        strands,
        consumables,
        labour,
        machinery,
        totalCost,
        billingRate,
        margin
      };
    }
    return null;
  };

  const getBOQItemValues = (item: BOQLine) => {
    const derived = getDerivedCostsForBoq(item.name, item.qty);
    const isDerived = derived !== null;

    const billingRate = isDerived ? derived.billingRate : item.billingRate;
    const basicAmount = item.qty * billingRate;
    const gst = basicAmount * 0.18;
    const netAmount = basicAmount + gst;

    const concreteCost = isDerived ? derived.concrete : item.materialCost;
    const steelCost = isDerived ? derived.steel : (item.steelCost || 0);
    const strandsCost = isDerived ? derived.strands : (item.strandsCost || 0);
    const consumableCost = isDerived ? derived.consumables : item.consumableCost;
    const labourCost = isDerived ? derived.labour : item.labourCost;
    const machineryCost = isDerived ? derived.machinery : (item.machineryCost || 0);

    const totalCost = isDerived ? derived.totalCost : (concreteCost + steelCost + strandsCost + consumableCost + labourCost + machineryCost);
    const estProfit = isDerived ? (derived.margin * item.qty) : (basicAmount - totalCost);

    return {
      billingRate,
      basicAmount,
      gst,
      netAmount,
      concreteCost,
      steelCost,
      strandsCost,
      consumableCost,
      labourCost,
      machineryCost,
      totalCost,
      estProfit,
      isDerived
    };
  };

  const handleCellChange = (id: string, field: string, value: any) => {
    setEditingBOQ(prev => prev.map(item => {
      if (item.id === id) {
        const numericVal = parseFloat(value) || 0;
        const updated = { ...item, [field]: numericVal };

        if (field === "qty" || field === "billingRate") {
          const qty = field === "qty" ? numericVal : item.qty;
          const billingRate = field === "billingRate" ? numericVal : item.billingRate;
          updated.netAmount = qty * billingRate;
        }
        return updated;
      }
      return item;
    }));
  };

  // Sync / populate BOQ items directly from Rate Analysis
  const handleSyncBOQFromRateAnalysis = (showToast = true) => {
    if (!editingRateAnalysisRows || editingRateAnalysisRows.length === 0) {
      if (showToast) toast.info("No Rate Analysis records available to sync.");
      return;
    }

    const syncedLines: BOQLine[] = editingRateAnalysisRows.map((r, idx) => {
      const cleanName = (r.element_name || "").trim();
      const derived = getDerivedCostsForBoq(cleanName, 1);
      const quotedRate = derived ? derived.billingRate : 0;

      const existing = editingBOQ.find(b => isElementMatchToCategory(b.name, cleanName));
      const qty = existing ? existing.qty : 100;

      return {
        id: existing?.id || `boq-${Date.now()}-${idx}`,
        name: cleanName,
        unit: existing?.unit || "CUM",
        qty: qty,
        billingRate: quotedRate,
        netAmount: qty * quotedRate * 1.18,
        materialCost: (Number(r.concrete) || 0) + ((Number(r.steel) || 0) * (r.rebar_density || 160)),
        consumableCost: Number(r.consumables) || 0,
        labourCost: Number(r.labour) || 0
      };
    });

    setEditingBOQ(syncedLines);
    if (showToast) {
      toast.success(`Populated ${syncedLines.length} Tender BOQ items directly from Rate Analysis!`);
    }
  };

  // Load BOQs
  useEffect(() => {
    if (!selectedProjectCode) return;

    if (editingRateAnalysisRows.length > 0) {
      handleSyncBOQFromRateAnalysis(false);
    } else {
      setEditingBOQ(DEFAULT_ANNALAKSHMI_BOQ);
    }
  }, [selectedProjectCode]);

  const handleSaveBOQ = () => {
    if (!selectedProjectCode) return;

    setProjectBOQs(prev => ({
      ...prev,
      [selectedProjectCode]: editingBOQ
    }));
    toast.success("Tender BOQ saved & synchronized!");
  };

  const handleCreateBOQLine = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLineName.trim()) {
      toast.error("Please enter an element or line item name.");
      return;
    }

    const qty = parseFloat(newLineQty) || 0;
    const billingRate = parseFloat(newLineRate) || 0;
    const netAmount = parseFloat(newLineNetAmt) || (qty * billingRate * 1.18);
    const materialCost = parseFloat(newLineConcreteCost) || 0;
    const consumableCost = parseFloat(newLineCon) || 0;
    const labourCost = parseFloat(newLineLab) || 0;

    const newRow: BOQLine = {
      id: `boq-${Date.now()}`,
      name: newLineName.trim(),
      unit: newLineUnit || "CUM",
      qty,
      billingRate,
      netAmount,
      materialCost,
      consumableCost,
      labourCost
    };

    setEditingBOQ(prev => [...prev, newRow]);

    // Reset form
    setNewLineName("");
    setNewLineQty("");
    setNewLineRate("");
    setNewLineNetAmt("");
    setNewLineConcreteCost("");
    setNewLineCon("");
    setNewLineLab("");
    toast.success(`BOQ Item "${newRow.name}" added successfully!`);
  };

  const handleDeleteBOQLine = (id: string) => {
    if (confirm("Are you sure you want to remove this line from the tender BOQ?")) {
      setEditingBOQ(editingBOQ.filter(item => item.id !== id));
      toast.info("Line removed from draft.");
    }
  };

  const editingCumItems = useMemo(() => editingBOQ.filter(item => item.unit === "CUM"), [editingBOQ]);
  const editingOtherItems = useMemo(() => editingBOQ.filter(item => item.unit !== "CUM"), [editingBOQ]);

  const productionTotals = useMemo(() => {
    let qty = 0;
    let basicAmount = 0;
    let gst = 0;
    let netAmount = 0;
    let concreteCost = 0;
    let steelCost = 0;
    let strandsCost = 0;
    let consumableCost = 0;
    let labourCost = 0;
    let machineryCost = 0;
    let totalCost = 0;
    let estProfit = 0;

    editingCumItems.forEach(item => {
      const val = getBOQItemValues(item);
      const totalCostRow = val.concreteCost + val.steelCost + val.strandsCost + val.consumableCost + val.labourCost + val.machineryCost;

      qty += item.qty;
      basicAmount += val.basicAmount;
      gst += val.gst;
      netAmount += val.netAmount;
      concreteCost += val.concreteCost;
      steelCost += val.steelCost;
      strandsCost += val.strandsCost;
      consumableCost += val.consumableCost;
      labourCost += val.labourCost;
      machineryCost += val.machineryCost;
      totalCost += totalCostRow;
      estProfit += val.estProfit;
    });

    return {
      qty, basicAmount, gst, netAmount, concreteCost, steelCost, strandsCost, consumableCost, labourCost, machineryCost, totalCost, estProfit
    };
  }, [editingCumItems, editingRateAnalysisRows]);

  const editingTotals = useMemo(() => {
    let qty = 0;
    let basicAmount = 0;
    let gst = 0;
    let netAmount = 0;
    let concreteCost = 0;
    let steelCost = 0;
    let strandsCost = 0;
    let consumableCost = 0;
    let labourCost = 0;
    let machineryCost = 0;
    let totalCost = 0;
    let estProfit = 0;

    editingBOQ.forEach(item => {
      const val = getBOQItemValues(item);
      const totalCostRow = val.concreteCost + val.steelCost + val.strandsCost + val.consumableCost + val.labourCost + val.machineryCost;

      qty += item.qty;
      basicAmount += val.basicAmount;
      gst += val.gst;
      netAmount += val.netAmount;
      concreteCost += val.concreteCost;
      steelCost += val.steelCost;
      strandsCost += val.strandsCost;
      consumableCost += val.consumableCost;
      labourCost += val.labourCost;
      machineryCost += val.machineryCost;
      totalCost += totalCostRow;
      estProfit += val.estProfit;
    });

    return {
      qty, basicAmount, gst, netAmount, concreteCost, steelCost, strandsCost, consumableCost, labourCost, machineryCost, totalCost, estProfit
    };
  }, [editingBOQ, editingRateAnalysisRows]);

  return (
    <div className="min-h-screen bg-background text-foreground relative font-sans">
      <div
        className="absolute inset-0 pointer-events-none opacity-[0.03]"
        style={{
          backgroundImage: `
            linear-gradient(to right, #000 1px, transparent 1px),
            linear-gradient(to bottom, #000 1px, transparent 1px)
          `,
          backgroundSize: '20px 20px'
        }}
      />
      <div className="px-6 pt-4 pb-0">
        <h1 className="text-xl font-bold display text-foreground">Tender Estimate</h1>
      </div>
      <div className="p-6 w-full space-y-6 relative z-10">
        {/* Global Project Header Selector */}
        <div className="p-4 bg-card border border-border shadow-sm rounded-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="w-[360px]">
            <Select value={selectedProjectCode || undefined} onValueChange={setSelectedProjectCode}>
              <SelectTrigger className="bg-card border-border/80 h-10 font-semibold text-sm shadow-sm">
                <SelectValue placeholder="Select a project" />
              </SelectTrigger>
              <SelectContent>
                {projects.map((p: any) => (
                  <SelectItem key={p.id} value={p.project_code}>{p.project_name} ({p.project_code})</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {selectedProjectCode && (
            <div className="flex gap-6 items-center">
              <div>
                <span className="text-[10px] uppercase font-bold text-muted-foreground tracking-widest block mono text-right">Tender Contract Value</span>
                <div className="text-lg font-mono font-bold text-right text-primary mt-0.5">{formatINR(editingTotals.netAmount || selectedProject?.tender_amount || 0)}</div>
              </div>
            </div>
          )}
        </div>

        {!selectedProjectCode ? (
          <div className="text-center py-20 bg-card border border-border rounded-sm shadow-sm space-y-4">
            <Layers className="h-12 w-12 text-muted-foreground/60 mx-auto" />
            <div>
              <h3 className="text-base font-bold text-foreground uppercase tracking-wider font-mono text-primary">No Project Selected</h3>
              <p className="text-xs text-muted-foreground max-w-sm mx-auto mt-1">
                Please select a project reference from the top dropdown to query raw material rates, design mixes, and element rate analyses.
              </p>
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
              <TabsList className="bg-card/80 p-1 border border-border rounded-md grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-5 w-full shadow-sm gap-1 h-auto">
                <TabsTrigger value="raw-material-design-mix" className="h-9 text-[11px] font-semibold uppercase tracking-wider flex items-center justify-center gap-1.5 px-3 w-full text-center"><Layers className="w-3.5 h-3.5 shrink-0" /> Raw Material & Design Mix</TabsTrigger>
                <TabsTrigger value="mix-design" className="h-9 text-[11px] font-semibold uppercase tracking-wider flex items-center justify-center gap-1.5 px-3 w-full text-center"><Calculator className="w-3.5 h-3.5 shrink-0" /> Design Mix Rates</TabsTrigger>
                <TabsTrigger value="detailed-rate-analysis" className="h-9 text-[11px] font-semibold uppercase tracking-wider flex items-center justify-center gap-1.5 px-3 w-full text-center"><Eye className="w-3.5 h-3.5 shrink-0" /> Detailed Rate Analysis</TabsTrigger>
                <TabsTrigger value="rate-analysis" className="h-9 text-[11px] font-semibold uppercase tracking-wider flex items-center justify-center gap-1.5 px-3 w-full text-center"><Calculator className="w-3.5 h-3.5 shrink-0" /> Rate Analysis</TabsTrigger>
                <TabsTrigger value="rates" className="h-9 text-[11px] font-semibold uppercase tracking-wider flex items-center justify-center gap-1.5 px-3 w-full text-center"><Calculator className="w-3.5 h-3.5 shrink-0" /> Tender BOQ Setup</TabsTrigger>
              </TabsList>

              {/* ── TAB 1: RAW MATERIAL AND DESIGN MIX TAB ── */}
              <TabsContent value="raw-material-design-mix" className="space-y-6">
                <div className="bg-card border border-border rounded-sm shadow-sm p-4 space-y-6">
                  <div className="flex justify-between items-center flex-wrap gap-4 border-b border-border pb-4">
                    <div>
                      <h3 className="font-bold text-sm uppercase text-foreground tracking-wider font-mono flex items-center gap-2">
                        <Layers className="w-4 h-4 text-primary" /> Raw Material & Design Mix Rates - <span className="text-primary">{selectedProject?.project_name || selectedProjectCode}</span>
                      </h3>
                      <p className="text-[11px] text-muted-foreground mt-0.5 font-sans">
                        Configure project-specific raw material unit rates and concrete mix consumption proportions. Rates vary between projects.
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <Button variant="outline" size="sm" onClick={handleResetRawMaterialDefaults} className="h-8 font-mono text-[10px] uppercase tracking-wider font-bold border-amber-400/40 text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/30">
                        <RefreshCw className="w-3.5 h-3.5 mr-1" /> Reset Defaults
                      </Button>
                      <Button size="sm" onClick={() => saveRawMaterialAndMixMutation.mutate()} disabled={saveRawMaterialAndMixMutation.isPending} className="h-8 font-mono text-[10px] uppercase tracking-wider font-bold bg-primary hover:bg-primary/90 text-white">
                        <Save className="w-3.5 h-3.5 mr-1" /> {saveRawMaterialAndMixMutation.isPending ? "Saving..." : "Save Rates & Design Mix"}
                      </Button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                    {/* Table 1: Raw Material Rates */}
                    <div className="lg:col-span-5 border border-border rounded-md overflow-hidden bg-background">
                      <div className="p-3 bg-muted/40 border-b border-border flex justify-between items-center">
                        <h4 className="font-bold text-xs uppercase text-foreground tracking-wider font-mono">
                          Raw Material & Activity Rates
                        </h4>
                        <Button variant="outline" size="sm" onClick={handleAddRawRateRow} className="h-7 text-[10px] px-2 font-mono uppercase font-bold">
                          <Plus className="w-3 h-3 mr-1" /> Add Item
                        </Button>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs text-left border-collapse">
                          <thead className="bg-muted/50 border-b border-border uppercase tracking-wider mono text-[10px] text-muted-foreground">
                            <tr>
                              <th className="px-3 py-2 border-r border-border">#</th>
                              <th className="px-3 py-2 border-r border-border">Item / Material Description</th>
                              <th className="px-3 py-2 border-r border-border text-center">Unit</th>
                              <th className="px-3 py-2 text-right">Base Purchase Rate (₹)</th>
                              <th className="px-2 py-2 text-center w-[40px]">Action</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border/60 font-mono">
                            {projectRawRates.map((r, idx) => (
                              <tr key={r.id || idx} className="hover:bg-muted/20">
                                <td className="px-3 py-2 border-r border-border text-muted-foreground text-center font-bold">{idx + 1}</td>
                                <td className="p-0 border-r border-border">
                                  <Input
                                    value={r.item}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      setProjectRawRates(prev => prev.map((item, i) => i === idx ? { ...item, item: val } : item));
                                    }}
                                    className="w-full h-8 px-3 text-xs border-0 rounded-none focus-visible:ring-0 focus-visible:ring-offset-0 font-sans font-semibold text-foreground bg-transparent"
                                  />
                                </td>
                                <td className="p-0 border-r border-border text-center">
                                  <Input
                                    value={r.unit}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      setProjectRawRates(prev => prev.map((item, i) => i === idx ? { ...item, unit: val } : item));
                                    }}
                                    className="w-full h-8 px-1 text-xs border-0 rounded-none focus-visible:ring-0 focus-visible:ring-offset-0 text-center font-mono text-muted-foreground bg-transparent"
                                  />
                                </td>
                                <td className="p-0 text-right border-r border-border">
                                  <Input
                                    type="number"
                                    value={r.rate}
                                    onChange={(e) => {
                                      const val = parseFloat(e.target.value) || 0;
                                      setProjectRawRates(prev => prev.map((item, i) => i === idx ? { ...item, rate: val } : item));
                                    }}
                                    className="w-full h-8 px-3 text-xs border-0 rounded-none focus-visible:ring-0 focus-visible:ring-offset-0 text-right font-mono font-bold text-emerald-600 dark:text-emerald-400 bg-transparent"
                                  />
                                </td>
                                <td className="p-0 text-center">
                                  <Button variant="ghost" size="icon" onClick={() => handleDeleteRawRateRow(r.id)} className="h-7 w-7 text-muted-foreground hover:text-red-600 rounded-none mx-auto">
                                    <Trash2 className="w-3.5 h-3.5 text-red-600 dark:text-red-400" />
                                  </Button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    {/* Table 2: Design Mix Proportions Matrix */}
                    <div className="lg:col-span-7 border border-border rounded-md overflow-hidden bg-background">
                      <div className="p-3 bg-muted/40 border-b border-border flex justify-between items-center">
                        <h4 className="font-bold text-xs uppercase text-foreground tracking-wider font-mono">
                          Design Mix Proportions (per m³)
                        </h4>
                        <Button variant="outline" size="sm" onClick={handleAddDesignMixPropRow} className="h-7 text-[10px] px-2 font-mono uppercase font-bold">
                          <Plus className="w-3 h-3 mr-1" /> Add Material
                        </Button>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-xs text-left border-collapse font-mono">
                          <thead>
                            <tr className="bg-amber-100/60 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 border-b border-amber-200 dark:border-amber-900 uppercase tracking-wider text-[11px] font-bold">
                              <th className="px-3 py-2 border-r border-border font-sans">Raw materials</th>
                              <th className="px-3 py-2 border-r border-border text-center w-[60px]">Unit</th>
                              {DEFAULT_MIX_GRADES.map(grade => (
                                <th key={grade} className="px-3 py-2 border-r border-border text-center w-[85px]">{grade}</th>
                              ))}
                              <th className="px-3 py-2 text-center w-[45px]">Action</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border">
                            {projectDesignMixProportions.map((row) => (
                              <tr key={row.id} className="hover:bg-muted/30 transition-colors">
                                <td className="p-0 border-r border-border font-sans font-medium text-foreground">
                                  <Input
                                    value={row.item}
                                    onChange={(e) => handleDesignMixPropCellChange(row.id, "item", e.target.value)}
                                    className="w-full h-8 px-2.5 text-xs border-0 rounded-none focus-visible:ring-1 focus-visible:ring-primary focus:outline-none bg-transparent font-sans font-semibold"
                                  />
                                </td>
                                <td className="p-0 border-r border-border">
                                  <Input
                                    value={row.unit}
                                    onChange={(e) => handleDesignMixPropCellChange(row.id, "unit", e.target.value)}
                                    className="w-full h-8 px-1.5 text-xs border-0 rounded-none focus-visible:ring-1 focus-visible:ring-primary focus:outline-none bg-transparent text-center font-mono text-muted-foreground"
                                  />
                                </td>
                                {DEFAULT_MIX_GRADES.map(grade => (
                                  <td key={grade} className="p-0 border-r border-border">
                                    <Input
                                      type="number"
                                      step="any"
                                      value={row.grades[grade] !== undefined && row.grades[grade] !== 0 ? row.grades[grade] : ""}
                                      placeholder="-"
                                      onChange={(e) => handleDesignMixPropCellChange(row.id, grade, e.target.value)}
                                      className="w-full h-8 px-2 text-xs border-0 rounded-none focus-visible:ring-1 focus-visible:ring-primary focus:outline-none bg-transparent text-right font-mono font-medium"
                                    />
                                  </td>
                                ))}
                                <td className="p-0 text-center">
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    onClick={() => handleDeleteDesignMixPropRow(row.id)}
                                    className="h-7 w-7 text-muted-foreground hover:text-red-600 dark:hover:text-red-400 rounded-none mx-auto"
                                  >
                                    <Trash2 className="w-3.5 h-3.5 text-red-600 dark:text-red-400" />
                                  </Button>
                                </td>
                              </tr>
                            ))}

                            {/* Summary calculated row */}
                            <tr className="bg-slate-100 dark:bg-slate-800 font-bold border-t-2 border-border text-foreground">
                              <td className="px-3 py-2 border-r border-border font-sans uppercase tracking-wider text-xs">Calculated Mat Cost (₹/m³)</td>
                              <td className="px-3 py-2 border-r border-border text-center text-muted-foreground">-</td>
                              {DEFAULT_MIX_GRADES.map(grade => {
                                const amt = calculatedGradeMaterialCosts[grade] || 0;
                                return (
                                  <td key={grade} className="px-3 py-2 border-r border-border text-right text-primary font-bold text-xs bg-yellow-50 dark:bg-yellow-950/30">
                                    {amt > 0 ? amt.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "-"}
                                  </td>
                                );
                              })}
                              <td className="px-3 py-2"></td>
                            </tr>
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>
                </div>
              </TabsContent>

              {/* ── TAB 2: DESIGN MIX RATES TAB ── */}
              <TabsContent value="mix-design" className="space-y-6">
                <div className="bg-card border border-border rounded-sm shadow-sm overflow-hidden">
                  <div className="p-4 bg-muted/30 border-b border-border flex justify-between items-center flex-wrap gap-4">
                    <div>
                      <h4 className="font-bold text-xs uppercase text-foreground tracking-wider font-mono flex items-center gap-2">
                        <Calculator className="w-4 h-4 text-primary" /> Calculated Design Mix Rates per m³
                      </h4>
                      <p className="text-[11px] text-muted-foreground mt-0.5 font-sans">
                        Concrete rates per m³ are calculated automatically from Raw Material Rates × Design Mix Consumption Proportions. Updating raw material rates or mix proportions automatically recalculates these design mix rates across all element rate analysis.
                      </p>
                    </div>
                  </div>

                  {/* Summary KPI Cards per Concrete Grade */}
                  <div className="p-4 bg-muted/10 border-b border-border">
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                      {DEFAULT_MIX_GRADES.map(grade => {
                        const gradeRate = calculatedGradeMaterialCosts[grade] || 0;
                        return (
                          <div key={grade} className="bg-card border border-border p-3 rounded-sm shadow-sm font-mono">
                            <div className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider">{grade} Grade Rate</div>
                            <div className="text-base font-bold text-primary mt-1">₹{gradeRate.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</div>
                            <div className="text-[10px] text-muted-foreground mt-0.5">per m³ concrete</div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Matrix Table: Breakdown of Ingredient Contributions per Grade */}
                  <div className="overflow-x-auto p-4 space-y-4">
                    <div className="flex justify-between items-center">
                      <h5 className="font-bold text-xs uppercase text-foreground tracking-wider font-mono">
                        Ingredient Rate Contribution Matrix (₹/m³)
                      </h5>
                    </div>
                    <table className="w-full text-xs text-left border-collapse border border-border font-mono">
                      <thead>
                        <tr className="bg-amber-100/60 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 border-b border-amber-200 dark:border-amber-900 uppercase tracking-wider text-[11px] font-bold">
                          <th className="px-3 py-2.5 border-r border-border font-sans">Raw Material Item</th>
                          <th className="px-3 py-2.5 border-r border-border text-center w-[70px]">Unit</th>
                          <th className="px-3 py-2.5 border-r border-border text-right text-red-600 dark:text-red-400 w-[110px]">Unit Rate (₹)</th>
                          {DEFAULT_MIX_GRADES.map(grade => (
                            <th key={grade} className="px-3 py-2.5 border-r border-border text-center w-[120px]">{grade} (₹/m³)</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {projectDesignMixProportions.map(propRow => {
                          const propName = propRow.item.toLowerCase().replace(/[^a-z0-9]/g, "");
                          const rateItem = projectRawRates.find(r => {
                            const rawName = r.item.toLowerCase().replace(/[^a-z0-9]/g, "");
                            return rawName === propName || rawName.includes(propName) || propName.includes(rawName);
                          });
                          const unitRate = rateItem ? rateItem.rate : 0;

                          return (
                            <tr key={propRow.id} className="hover:bg-muted/30 transition-colors">
                              <td className="px-3 py-2 border-r border-border font-sans font-medium text-foreground">{propRow.item}</td>
                              <td className="px-3 py-2 border-r border-border text-center text-muted-foreground">{propRow.unit}</td>
                              <td className="px-3 py-2 border-r border-border text-right font-bold text-red-600 dark:text-red-400">
                                ₹{unitRate.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                              </td>
                              {DEFAULT_MIX_GRADES.map(grade => {
                                const propQty = propRow.grades[grade] || 0;
                                const costVal = propQty * unitRate;
                                return (
                                  <td key={grade} className="px-3 py-2 border-r border-border text-right">
                                    {costVal > 0 ? (
                                      <div>
                                        <span className="font-bold text-foreground">₹{costVal.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                                        <span className="text-[10px] text-muted-foreground block">({propQty} {propRow.unit})</span>
                                      </div>
                                    ) : (
                                      <span className="text-muted-foreground">-</span>
                                    )}
                                  </td>
                                );
                              })}
                            </tr>
                          );
                        })}

                        {/* Calculated Concrete Rate Summary Row */}
                        <tr className="bg-slate-100 dark:bg-slate-800 font-bold border-t-2 border-border text-foreground">
                          <td className="px-3 py-3 border-r border-border font-sans uppercase tracking-wider text-xs" colSpan={3}>
                            Total Calculated Concrete Rate (₹/m³)
                          </td>
                          {DEFAULT_MIX_GRADES.map(grade => {
                            const totalGradeRate = calculatedGradeMaterialCosts[grade] || 0;
                            return (
                              <td key={grade} className="px-3 py-3 border-r border-border text-right text-primary font-bold text-sm bg-yellow-50 dark:bg-yellow-950/30">
                                ₹{totalGradeRate.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                              </td>
                            );
                          })}
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>
              </TabsContent>

              {/* ── TAB 3: DETAILED RATE ANALYSIS TAB ── */}
              <TabsContent value="detailed-rate-analysis" className="space-y-6">
                <div className="bg-card border border-border rounded-sm shadow-sm overflow-hidden">
                  <div className="p-4 bg-muted/30 border-b border-border flex justify-between items-center flex-wrap gap-4">
                    <div>
                      <h4 className="font-bold text-xs uppercase text-foreground tracking-wider font-mono">Detailed Rate Analysis</h4>
                      <p className="text-[11px] text-muted-foreground mt-0.5 font-sans">View single canonical Perfect Rate breakdown for a specific precast element.</p>
                    </div>
                    <div className="flex items-center gap-3 flex-wrap">
                      <Button size="sm" variant="outline" onClick={() => handleAddNewElementRate()} className="h-8 font-mono text-[10px] uppercase tracking-wider font-bold border-primary/40 text-primary hover:bg-primary/10">
                        <Plus className="w-3.5 h-3.5 mr-1" /> Add Element Rate
                      </Button>
                      <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Select Element:</Label>
                      <select
                        value={selectedDetailedElement}
                        onChange={(e) => setSelectedDetailedElement(e.target.value)}
                        className="h-8 rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-ring min-w-[180px] font-bold"
                      >
                        <option value="">-- Choose Element --</option>
                        {editingRateAnalysisRows.map(r => (
                          <option key={r.element_name} value={r.element_name}>{r.element_name}</option>
                        ))}
                      </select>
                      <Button size="sm" onClick={() => saveRateAnalysisMutation.mutate(editingRateAnalysisRows)} className="h-8 font-mono text-[10px] uppercase tracking-wider font-bold bg-primary hover:bg-primary/90">
                        <Save className="w-3.5 h-3.5 mr-1" /> Save Analysis
                      </Button>
                    </div>
                  </div>

                  {(() => {
                    const el = editingRateAnalysisRows.find(r => r.element_name === selectedDetailedElement);
                    if (!el) {
                      return (
                        <div className="p-12 text-center text-sm text-muted-foreground font-mono space-y-4">
                          <p>{editingRateAnalysisRows.length === 0 ? "No element rate analysis found for this project." : "Please select an element from the dropdown above to view detailed analysis."}</p>
                          {editingRateAnalysisRows.length === 0 && (
                            <Button size="sm" onClick={() => handleAddNewElementRate()} className="bg-primary hover:bg-primary/90 font-mono text-xs font-bold">
                              <Plus className="w-4 h-4 mr-1.5" /> Add Your First Element Rate Analysis
                            </Button>
                          )}
                        </div>
                      );
                    }

                    const items = [
                      { key: "concrete", name: "Concrete", unit: "cum", qty: 1, qtyKey: null },
                      { key: "steel", name: "Steel", unit: "kgs", qty: el.rebar_density || 160, qtyKey: "rebar_density" },
                      { key: "strands", name: "Strands", unit: "kgs", qty: el.strands_density || 0, qtyKey: "strands_density" },
                      { key: "consumables", name: "Consumables", unit: "cum", qty: 1, qtyKey: null },
                      { key: "labour", name: "Labour", unit: "cum", qty: 1, qtyKey: null },
                      { key: "hcs_labour", name: "HCS Labours", unit: "cum", qty: 1, qtyKey: null },
                      { key: "plant_machinery", name: "Plant & Machinery", unit: "cum", qty: 1, qtyKey: null },
                      { key: "hcs_machinery", name: "HCS Machineries", unit: "cum", qty: 1, qtyKey: null },
                    ];

                    let totalDirectCost = 0;
                    const elIdx = editingRateAnalysisRows.findIndex(r => r.element_name === selectedDetailedElement);

                    return (
                      <div className="overflow-x-auto p-4 space-y-4">
                        <table className="w-full text-xs text-left border-collapse border border-border font-mono">
                          <thead>
                            <tr className="bg-muted/50 uppercase tracking-wider mono text-[10px] text-muted-foreground">
                              <th className="px-3 py-2.5 border border-border w-[220px] font-bold">Component Item</th>
                              <th className="px-3 py-2.5 border border-border text-center w-[70px] font-bold">Unit</th>
                              <th className="px-3 py-2.5 border border-border text-right w-[110px] font-bold">Quantity / Density</th>
                              <th className="px-3 py-2.5 border border-border text-right w-[130px] font-bold text-red-600 dark:text-red-400">Unit Rate (₹)</th>
                              <th className="px-3 py-2.5 border border-border text-right w-[140px] font-bold bg-primary/10 text-primary">Cost Amount (₹)</th>
                            </tr>
                          </thead>
                          <tbody>
                            {items.map(item => {
                              const qtyVal = item.qtyKey ? ((el as any)[item.qtyKey] ?? item.qty) : item.qty;
                              const rateVal = (el as any)[item.key] || 0;
                              const costAmt = rateVal * qtyVal;
                              totalDirectCost += costAmt;

                              const rowContent = (
                                <tr key={item.key} className="hover:bg-muted/30 transition-colors border-b border-border">
                                  <td className="px-3 py-2 font-sans font-semibold text-foreground border-r border-border flex items-center justify-between gap-2 flex-wrap">
                                    <span>{item.name}</span>
                                    {item.key === "concrete" && (
                                      <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                                        <span className="text-[10px] text-muted-foreground uppercase font-bold tracking-wider">Concrete Grade:</span>
                                        <select
                                          value={el.grade || "M50"}
                                          onChange={(e) => {
                                            const selectedGrade = e.target.value;
                                            const newConcRate = calculatedGradeMaterialCosts[selectedGrade] !== undefined ? calculatedGradeMaterialCosts[selectedGrade] : rateVal;
                                            setEditingRateAnalysisRows(prev => prev.map((r, i) => {
                                              if (i === elIdx) {
                                                return { ...r, grade: selectedGrade, concrete: newConcRate };
                                              }
                                              return r;
                                            }));
                                            toast.success(`Selected ${selectedGrade} Design Mix Rate: ₹${newConcRate.toLocaleString("en-IN")}`);
                                          }}
                                          className="h-7 text-xs font-mono font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-700 rounded px-2 py-0.5 shadow-sm outline-none focus:ring-1 focus:ring-emerald-500 cursor-pointer"
                                        >
                                          {DEFAULT_MIX_GRADES.map(g => (
                                            <option key={g} value={g}>
                                              {g} (₹{(calculatedGradeMaterialCosts[g] || 0).toLocaleString("en-IN")})
                                            </option>
                                          ))}
                                        </select>
                                      </div>
                                    )}
                                  </td>
                                  <td className="px-3 py-2 text-center text-muted-foreground border-r border-border">{item.unit}</td>
                                  <td className={item.qtyKey ? "p-0 border-r border-border" : "px-3 py-2 text-right font-mono border-r border-border font-bold"}>
                                    {item.qtyKey ? (
                                      <Input
                                        type="number"
                                        value={(el as any)[item.qtyKey] ?? ""}
                                        onChange={(e) => handleRateAnalysisCellChange(elIdx, item.qtyKey!, parseFloat(e.target.value) || 0)}
                                        className="w-full h-9 px-3 text-xs border-0 rounded-none focus-visible:ring-1 focus-visible:ring-primary focus:outline-none bg-transparent text-right font-mono font-bold text-primary"
                                      />
                                    ) : (
                                      item.qty
                                    )}
                                  </td>
                                  <td className="p-0 border-r border-border">
                                    <Input
                                      type="number"
                                      value={(el as any)[item.key] ?? ""}
                                      onChange={(e) => handleRateAnalysisCellChange(elIdx, item.key, parseFloat(e.target.value) || 0)}
                                      className="w-full h-9 px-3 text-xs border-0 rounded-none focus-visible:ring-1 focus-visible:ring-primary focus:outline-none bg-transparent text-right font-mono font-bold text-red-600 dark:text-red-400"
                                    />
                                  </td>
                                  <td className="px-3 py-2 text-right font-bold text-primary bg-primary/5 border-r border-border">
                                    {formatINR(costAmt)}
                                  </td>
                                </tr>
                              );

                              if (item.key === "concrete") {
                                const currentGrade = el.grade || "M50";
                                return (
                                  <TooltipProvider key={item.key}>
                                    <UiTooltip font-sans>
                                      <TooltipTrigger asChild>
                                        {rowContent}
                                      </TooltipTrigger>
                                      <TooltipContent side="top" className="bg-slate-900 text-slate-100 text-xs p-3 shadow-xl border border-slate-700 font-mono z-50 max-w-sm">
                                        <div className="font-bold text-emerald-400 mb-1 border-b border-slate-700 pb-1 flex justify-between gap-4">
                                          <span>Concrete Mix Breakdown ({selectedDetailedElement})</span>
                                          <span>Grade: {currentGrade}</span>
                                        </div>
                                        <div className="text-amber-300 font-bold mb-2">
                                          Concrete Rate = ₹{(calculatedGradeMaterialCosts[currentGrade] || 0).toLocaleString("en-IN")} / m³
                                        </div>
                                        <div className="text-[10px] text-slate-400 font-bold uppercase tracking-wider mb-1">Raw Material Proportions ({currentGrade}):</div>
                                        <div className="space-y-0.5 border-t border-b border-slate-800 py-1 font-mono text-[11px]">
                                          {projectDesignMixProportions.map(r => {
                                            const propQty = r.grades[currentGrade] || 0;
                                            const rateItem = projectRawRates.find(raw => raw.item.toLowerCase().trim() === r.item.toLowerCase().trim());
                                            const uRate = rateItem ? rateItem.rate : 0;
                                            const cAmt = propQty * uRate;
                                            return (
                                              <div key={r.id} className="flex justify-between gap-4">
                                                <span className="text-slate-300">{r.item} ({propQty} {r.unit}):</span>
                                                <span className="text-emerald-300 font-semibold">{cAmt > 0 ? formatINR(cAmt) : "-"}</span>
                                              </div>
                                            );
                                          })}
                                        </div>
                                      </TooltipContent>
                                    </UiTooltip>
                                  </TooltipProvider>
                                );
                              }

                              return rowContent;
                            })}

                            {/* Additional Costs Section */}
                            {(el.additional_costs || []).map((cost: any, cIdx: number) => {
                              const estRate = cost.estimate_rate || 0;
                              const qty = cost.qty || 1;
                              const costAmt = estRate * qty;
                              totalDirectCost += costAmt;

                              const updateCost = (field: string, val: any) => {
                                const newRows = [...editingRateAnalysisRows];
                                if (!newRows[elIdx].additional_costs) newRows[elIdx].additional_costs = [];
                                newRows[elIdx].additional_costs[cIdx] = { ...newRows[elIdx].additional_costs[cIdx], [field]: val };
                                setEditingRateAnalysisRows(newRows);
                              };

                              const removeCost = () => {
                                const newRows = [...editingRateAnalysisRows];
                                if (newRows[elIdx].additional_costs) {
                                  newRows[elIdx].additional_costs.splice(cIdx, 1);
                                  setEditingRateAnalysisRows(newRows);
                                }
                              };

                              return (
                                <tr key={`cost-${cIdx}`} className="hover:bg-muted/30 transition-colors border-b border-border">
                                  <td className="p-0 border-r border-border relative">
                                    <Input
                                      value={cost.name || ""}
                                      onChange={(e) => updateCost("name", e.target.value)}
                                      placeholder="Custom Cost Name"
                                      className="w-full h-9 px-3 text-xs border-0 rounded-none focus-visible:ring-1 focus-visible:ring-primary focus:outline-none bg-transparent font-sans"
                                    />
                                    <button onClick={removeCost} className="absolute right-1 top-1.5 p-1 text-muted-foreground hover:text-destructive"><Trash2 className="w-3 h-3 text-red-600 dark:text-red-400" /></button>
                                  </td>
                                  <td className="p-0 border-r border-border">
                                    <select
                                      value={cost.unit || "LS"}
                                      onChange={(e) => updateCost("unit", e.target.value)}
                                      className="w-full h-9 px-1 text-center text-xs border-0 rounded-none focus:outline-none bg-transparent text-muted-foreground"
                                    >
                                      <option value="LS">LS</option>
                                      <option value="cum">cum</option>
                                      <option value="sqm">sqm</option>
                                      <option value="kgs">kgs</option>
                                      <option value="mt">mt</option>
                                      <option value="nos">nos</option>
                                    </select>
                                  </td>
                                  <td className="p-0 border-r border-border">
                                    <Input
                                      type="number"
                                      value={cost.qty || ""}
                                      onChange={(e) => updateCost("qty", parseFloat(e.target.value) || 0)}
                                      className="w-full h-9 px-3 text-xs border-0 rounded-none focus-visible:ring-1 focus-visible:ring-primary focus:outline-none bg-transparent text-right font-mono"
                                    />
                                  </td>
                                  <td className="p-0 border-r border-border">
                                    <Input
                                      type="number"
                                      value={cost.estimate_rate || ""}
                                      onChange={(e) => updateCost("estimate_rate", parseFloat(e.target.value) || 0)}
                                      className="w-full h-9 px-3 text-xs border-0 rounded-none focus-visible:ring-1 focus-visible:ring-primary focus:outline-none bg-transparent text-right font-mono"
                                    />
                                  </td>
                                  <td className="px-3 py-2 text-right font-bold text-primary bg-primary/5 border-r border-border">
                                    {formatINR(costAmt)}
                                  </td>
                                </tr>
                              );
                            })}

                            <tr className="border-b border-border bg-muted/20">
                              <td colSpan={5} className="p-2">
                                <Button size="sm" variant="ghost" className="text-xs h-7 text-primary" onClick={() => {
                                  const newRows = [...editingRateAnalysisRows];
                                  if (!newRows[elIdx].additional_costs) newRows[elIdx].additional_costs = [];
                                  newRows[elIdx].additional_costs.push({ name: "", unit: "LS", qty: 1, estimate_rate: 0 });
                                  setEditingRateAnalysisRows(newRows);
                                }}>
                                  <Plus className="w-3 h-3 mr-1" /> Add Custom Component
                                </Button>
                              </td>
                            </tr>

                            <tr className="bg-slate-100 dark:bg-slate-800 font-bold text-foreground font-mono text-[11px] border-t-2 border-border">
                              <td colSpan={4} className="px-3 py-2.5 text-right uppercase tracking-wider font-sans border-r border-border">Total Production Direct Cost</td>
                              <td className="px-3 py-2.5 text-right bg-yellow-100 dark:bg-yellow-950 text-yellow-900 dark:text-yellow-200 border-r border-border font-bold text-xs">{formatINR(totalDirectCost)}</td>
                            </tr>
                            <tr className="bg-background font-mono text-[11px]">
                              <td colSpan={3} className="px-3 py-2 text-right uppercase tracking-wider font-sans text-muted-foreground border-r border-border">Expected Profit Margin</td>
                              <td className="p-0 border-r border-border">
                                <Input
                                  type="number"
                                  value={el.margin ?? ""}
                                  onChange={(e) => handleRateAnalysisCellChange(elIdx, "margin", parseFloat(e.target.value) || 0)}
                                  className="w-full h-9 px-3 text-xs border-0 rounded-none focus-visible:ring-1 focus-visible:ring-primary focus:outline-none bg-transparent text-right font-mono font-bold text-emerald-600 dark:text-emerald-400"
                                />
                              </td>
                              <td className="px-3 py-2 text-right font-bold text-emerald-600 dark:text-emerald-400 border-r border-border">{formatINR(Number(el.margin) || 0)}</td>
                            </tr>
                            <tr className="bg-emerald-50 dark:bg-emerald-950/40 font-mono text-xs border-t-2 border-border border-b-2">
                              <td colSpan={4} className="px-3 py-3 text-right uppercase tracking-wider font-sans font-bold text-emerald-900 dark:text-emerald-200 border-r border-border">Perfect Billing Quoted Rate</td>
                              <td className="px-3 py-3 text-right font-bold text-emerald-800 dark:text-emerald-300 text-sm bg-emerald-100 dark:bg-emerald-900/60 border-r border-border">{formatINR(totalDirectCost + (Number(el.margin) || 0))}</td>
                            </tr>
                          </tbody>
                        </table>
                      </div>
                    );
                  })()}
                </div>
              </TabsContent>

              {/* ── TAB 4: RATE ANALYSIS SHEET TAB ── */}
              <TabsContent value="rate-analysis" className="space-y-6">
                <div className="bg-card border border-border rounded-sm shadow-sm overflow-hidden">
                  <div className="p-4 bg-muted/30 border-b border-border flex justify-between items-center flex-wrap gap-4">
                    <div>
                      <h4 className="font-bold text-xs uppercase text-foreground tracking-wider font-mono">Project Rate Analysis Sheet</h4>
                      <p className="text-[11px] text-muted-foreground mt-0.5 font-sans">Configure component rates, densities, labor, and machinery costs per element type manually.</p>
                    </div>
                    <div className="flex gap-2">
                      <Button variant="outline" size="sm" onClick={handleAddRateAnalysisRow} className="h-8 font-mono text-[10px] uppercase tracking-wider font-bold">
                        <Plus className="w-3.5 h-3.5 mr-1" /> Add Row
                      </Button>
                      <Button size="sm" onClick={() => saveRateAnalysisMutation.mutate(editingRateAnalysisRows)} className="h-8 font-mono text-[10px] uppercase tracking-wider font-bold bg-primary hover:bg-primary/90">
                        <Save className="w-3.5 h-3.5 mr-1" /> Save Analysis
                      </Button>
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left border-collapse border border-border">
                      <thead className="bg-muted/50 uppercase tracking-wider mono text-[10px] text-muted-foreground">
                        <tr>
                          <th className="px-2 py-1.5 border border-border w-[180px] font-bold">Element</th>
                          <th className="px-2 py-1.5 border border-border text-center w-[80px] font-bold">Grade</th>
                          <th className="px-2 py-1.5 border border-border text-right w-[90px] font-bold">Rebar Density</th>
                          <th className="px-2 py-1.5 border border-border text-right w-[90px] font-bold">Strands Density</th>
                          <th className="px-2 py-1.5 border border-border text-right w-[100px] font-bold">Concrete</th>
                          <th className="px-2 py-1.5 border border-border text-right w-[100px] font-bold">Steel</th>
                          <th className="px-2 py-1.5 border border-border text-right w-[100px] font-bold">Strands</th>
                          <th className="px-2 py-1.5 border border-border text-right w-[100px] font-bold">Labour</th>
                          <th className="px-2 py-1.5 border border-border text-right w-[100px] font-bold">HCS Labours</th>
                          <th className="px-2 py-1.5 border border-border text-right w-[100px] font-bold">Consumables</th>
                          <th className="px-2 py-1.5 border border-border text-right w-[100px] font-bold">Plant & Machineries</th>
                          <th className="px-2 py-1.5 border border-border text-right w-[100px] font-bold">HCS machineries</th>
                          <th className="px-2 py-1.5 border border-border text-right w-[100px] font-bold text-primary">Additional Cost</th>
                          <th className="px-2 py-1.5 border border-border text-right w-[130px] font-bold bg-muted/50">Quoted Rate</th>
                          <th className="px-2 py-1.5 border border-border text-center w-[50px] font-bold">Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {editingRateAnalysisRows.map((row, idx) => {
                          const additionalCostTotal = (row.additional_costs || []).reduce((acc: number, curr: any) => {
                            const qty = curr.qty || 1;
                            const rate = curr.estimate_rate ?? 0;
                            return acc + (rate * qty);
                          }, 0);

                          const estTotalAmt =
                            ((Number(row.concrete) || 0) * 1) +
                            ((Number(row.steel) || 0) * (row.rebar_density || 160)) +
                            ((Number(row.strands) || 0) * (row.strands_density || 0)) +
                            ((Number(row.labour) || 0) * 1) +
                            ((Number(row.hcs_labour) || 0) * 1) +
                            ((Number(row.consumables) || 0) * 1) +
                            ((Number(row.plant_machinery) || 0) * 1) +
                            ((Number(row.hcs_machinery) || 0) * 1) +
                            additionalCostTotal;

                          const margin = Number(row.margin) || 0;
                          const quotedRate = estTotalAmt + margin;

                          return (
                            <tr key={idx} className="hover:bg-muted/20 transition-colors">
                              <td className="p-0 border border-border">
                                <Input
                                  value={row.element_name}
                                  onChange={(e) => handleRateAnalysisCellChange(idx, "element_name", e.target.value)}
                                  placeholder="New Element..."
                                  className="w-full h-8 px-2 text-xs border-0 rounded-none focus-visible:ring-0 focus-visible:ring-offset-0 focus:outline-none focus:bg-card bg-transparent text-left font-sans font-semibold"
                                />
                              </td>
                              <td className="p-0 border border-border">
                                <select
                                  value={row.grade || "M50"}
                                  onChange={(e) => {
                                    const selectedGrade = e.target.value;
                                    const newConcRate = calculatedGradeMaterialCosts[selectedGrade] !== undefined ? calculatedGradeMaterialCosts[selectedGrade] : Number(row.concrete || 0);
                                    setEditingRateAnalysisRows(prev => prev.map((r, i) => {
                                      if (i === idx) {
                                        return { ...r, grade: selectedGrade, concrete: newConcRate };
                                      }
                                      return r;
                                    }));
                                  }}
                                  className="w-full h-8 text-xs font-mono font-bold bg-transparent text-center border-0 outline-none focus:ring-1 focus:ring-emerald-500 cursor-pointer text-emerald-800 dark:text-emerald-300"
                                >
                                  {DEFAULT_MIX_GRADES.map(g => (
                                    <option key={g} value={g}>{g}</option>
                                  ))}
                                </select>
                              </td>
                              <td className="p-0 border border-border">
                                <Input
                                  type="number"
                                  value={row.rebar_density || ""}
                                  onChange={(e) => handleRateAnalysisCellChange(idx, "rebar_density", parseFloat(e.target.value) || 0)}
                                  className="w-full h-8 px-2 text-xs border-0 rounded-none focus-visible:ring-0 focus-visible:ring-offset-0 focus:outline-none focus:bg-card bg-transparent text-right font-mono"
                                />
                              </td>
                              <td className="p-0 border border-border">
                                <Input
                                  type="number"
                                  value={row.strands_density || ""}
                                  onChange={(e) => handleRateAnalysisCellChange(idx, "strands_density", parseFloat(e.target.value) || 0)}
                                  className="w-full h-8 px-2 text-xs border-0 rounded-none focus-visible:ring-0 focus-visible:ring-offset-0 focus:outline-none focus:bg-card bg-transparent text-right font-mono"
                                />
                              </td>
                              <td className="p-0 border border-border">
                                <Input
                                  type="number"
                                  value={row.concrete || ""}
                                  onChange={(e) => handleRateAnalysisCellChange(idx, "concrete", parseFloat(e.target.value) || 0)}
                                  className="w-full h-8 px-2 text-xs border-0 rounded-none focus-visible:ring-0 focus-visible:ring-offset-0 focus:outline-none focus:bg-card bg-transparent text-right font-mono font-bold text-amber-600 dark:text-amber-400"
                                />
                              </td>
                              <td className="p-0 border border-border">
                                <Input
                                  type="number"
                                  value={row.steel || ""}
                                  onChange={(e) => handleRateAnalysisCellChange(idx, "steel", parseFloat(e.target.value) || 0)}
                                  className="w-full h-8 px-2 text-xs border-0 rounded-none focus-visible:ring-0 focus-visible:ring-offset-0 focus:outline-none focus:bg-card bg-transparent text-right font-mono"
                                />
                              </td>
                              <td className="p-0 border border-border">
                                <Input
                                  type="number"
                                  value={row.strands || ""}
                                  onChange={(e) => handleRateAnalysisCellChange(idx, "strands", parseFloat(e.target.value) || 0)}
                                  className="w-full h-8 px-2 text-xs border-0 rounded-none focus-visible:ring-0 focus-visible:ring-offset-0 focus:outline-none focus:bg-card bg-transparent text-right font-mono"
                                />
                              </td>
                              <td className="p-0 border border-border">
                                <Input
                                  type="number"
                                  value={row.labour || ""}
                                  onChange={(e) => handleRateAnalysisCellChange(idx, "labour", parseFloat(e.target.value) || 0)}
                                  className="w-full h-8 px-2 text-xs border-0 rounded-none focus-visible:ring-0 focus-visible:ring-offset-0 focus:outline-none focus:bg-card bg-transparent text-right font-mono"
                                />
                              </td>
                              <td className="p-0 border border-border">
                                <Input
                                  type="number"
                                  value={row.hcs_labour || ""}
                                  onChange={(e) => handleRateAnalysisCellChange(idx, "hcs_labour", parseFloat(e.target.value) || 0)}
                                  className="w-full h-8 px-2 text-xs border-0 rounded-none focus-visible:ring-0 focus-visible:ring-offset-0 focus:outline-none focus:bg-card bg-transparent text-right font-mono"
                                />
                              </td>
                              <td className="p-0 border border-border">
                                <Input
                                  type="number"
                                  value={row.consumables || ""}
                                  onChange={(e) => handleRateAnalysisCellChange(idx, "consumables", parseFloat(e.target.value) || 0)}
                                  className="w-full h-8 px-2 text-xs border-0 rounded-none focus-visible:ring-0 focus-visible:ring-offset-0 focus:outline-none focus:bg-card bg-transparent text-right font-mono"
                                />
                              </td>
                              <td className="p-0 border border-border">
                                <Input
                                  type="number"
                                  value={row.plant_machinery || ""}
                                  onChange={(e) => handleRateAnalysisCellChange(idx, "plant_machinery", parseFloat(e.target.value) || 0)}
                                  className="w-full h-8 px-2 text-xs border-0 rounded-none focus-visible:ring-0 focus-visible:ring-offset-0 focus:outline-none focus:bg-card bg-transparent text-right font-mono"
                                />
                              </td>
                              <td className="p-0 border border-border">
                                <Input
                                  type="number"
                                  value={row.hcs_machinery || ""}
                                  onChange={(e) => handleRateAnalysisCellChange(idx, "hcs_machinery", parseFloat(e.target.value) || 0)}
                                  className="w-full h-8 px-2 text-xs border-0 rounded-none focus-visible:ring-0 focus-visible:ring-offset-0 focus:outline-none focus:bg-card bg-transparent text-right font-mono"
                                />
                              </td>
                              <td className="px-2 py-1.5 border border-border text-right font-mono font-bold text-primary">
                                {formatINR(additionalCostTotal)}
                              </td>
                              <td className="px-2 py-1.5 border border-border text-right font-mono font-bold text-foreground bg-muted/30">
                                {formatINR(quotedRate)}
                              </td>
                              <td className="p-1 border border-border text-center">
                                <Button variant="ghost" size="sm" onClick={() => handleDeleteRateAnalysisRow(idx)} className="h-6 w-6 p-0 text-destructive hover:bg-destructive/10">
                                  <Trash2 className="w-3.5 h-3.5 text-red-600 dark:text-red-400" />
                                </Button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              </TabsContent>

              {/* ── TAB 5: TENDER BOQ SETUP TAB ── */}
              <TabsContent value="rates" className="space-y-6">
                {/* Project Tender Settings */}
                <div className="p-4 bg-card border border-border rounded-sm shadow-sm">
                  <h4 className="font-bold text-sm uppercase text-foreground tracking-wider mb-4 font-mono">Tender Project settings</h4>
                  <div className="flex items-end gap-3 flex-wrap">
                    <div className="space-y-2 w-full max-w-sm">
                      <Label className="text-xs font-semibold text-muted-foreground uppercase">Tender Contract Value (₹)</Label>
                      <Input
                        type="number"
                        placeholder="0.00"
                        className="h-9 font-mono font-bold text-primary"
                        value={tenderAmountInput}
                        onChange={e => setTenderAmountInput(e.target.value)}
                      />
                    </div>
                    <Button
                      onClick={handleUpdateTenderAmount}
                      className="bg-primary hover:bg-primary/90 text-white h-9 font-semibold"
                      disabled={updateTenderAmountMutation.isPending}
                    >
                      {updateTenderAmountMutation.isPending ? "Updating..." : "Update Contract Value"}
                    </Button>
                    <Button variant="outline" onClick={() => handleSyncBOQFromRateAnalysis(true)} className="h-9 font-mono text-xs font-bold border-primary/40 text-primary hover:bg-primary/10 ml-auto">
                      <Sparkles className="w-4 h-4 mr-1.5" /> Sync All Items from Rate Analysis
                    </Button>
                  </div>
                </div>

                {/* Spreadsheet Input Ledger Table */}
                <div className="bg-card border border-border rounded-sm shadow-sm overflow-hidden">
                  <div className="p-4 bg-muted/10 border-b border-border flex justify-between items-center">
                    <div>
                      <h4 className="font-bold text-sm uppercase text-foreground tracking-wider font-mono">Tender BOQ Setup Ledger</h4>
                      <p className="text-xs text-muted-foreground">Detailed BOQ breakdown with GST 18%, material, consumable, and labour cost components synced directly from Rate Analysis.</p>
                    </div>
                    {selectedProjectCode && (
                      <Button size="sm" onClick={handleSaveBOQ} className="bg-primary hover:bg-primary/90 text-white h-8 font-semibold">
                        <Save className="w-4 h-4 mr-1.5" /> Save BOQ Setup
                      </Button>
                    )}
                  </div>
                  <div className="max-h-[500px] overflow-y-auto overflow-x-auto relative">
                    <table className="w-full text-xs text-left border-collapse whitespace-nowrap">
                      <thead className="bg-muted/30 border-b border-border uppercase tracking-wider mono text-[10px] text-muted-foreground">
                        <tr>
                          <th className="px-3 py-2 sticky left-0 top-0 z-30 bg-muted/30 border-r border-border shadow-[2px_0_5px_-2px_rgba(0,0,0,0.15)] font-bold">Element Type</th>
                          <th className="px-3 py-2 sticky top-0 z-20 bg-muted/30 border-b border-border shadow-[inset_0_-1px_0_rgba(0,0,0,0.1)] text-center">Unit</th>
                          <th className="px-3 py-2 sticky top-0 z-20 bg-muted/30 border-b border-border shadow-[inset_0_-1px_0_rgba(0,0,0,0.1)] text-right">Concrete Qty</th>
                          <th className="px-3 py-2 sticky top-0 z-20 bg-muted/30 border-b border-border shadow-[inset_0_-1px_0_rgba(0,0,0,0.1)] text-right">Billing Rate/cum</th>
                          <th className="px-3 py-2 sticky top-0 z-20 bg-muted/30 border-b border-border shadow-[inset_0_-1px_0_rgba(0,0,0,0.1)] text-right">Basic Amount</th>
                          <th className="px-3 py-2 sticky top-0 z-20 bg-muted/30 border-b border-border shadow-[inset_0_-1px_0_rgba(0,0,0,0.1)] text-right">GST 18%</th>
                          <th className="px-3 py-2 sticky top-0 z-20 bg-muted/30 border-b border-border shadow-[inset_0_-1px_0_rgba(0,0,0,0.1)] text-right text-primary">Net Amount</th>
                          <th className="px-3 py-2 sticky top-0 z-20 bg-muted/30 border-b border-border shadow-[inset_0_-1px_0_rgba(0,0,0,0.1)] text-right">Material Cost</th>
                          <th className="px-3 py-2 sticky top-0 z-20 bg-muted/30 border-b border-border shadow-[inset_0_-1px_0_rgba(0,0,0,0.1)] text-right">Consumable Cost</th>
                          <th className="px-3 py-2 sticky top-0 z-20 bg-muted/30 border-b border-border shadow-[inset_0_-1px_0_rgba(0,0,0,0.1)] text-right">Labour Cost</th>
                          <th className="px-3 py-2 sticky top-0 z-20 bg-muted/30 border-b border-border shadow-[inset_0_-1px_0_rgba(0,0,0,0.1)] text-right">Total Cost</th>
                          <th className="px-3 py-2 sticky top-0 z-20 bg-muted/30 border-b border-border shadow-[inset_0_-1px_0_rgba(0,0,0,0.1)] text-right text-emerald-600">Estimated Profit</th>
                          <th className="px-3 py-2 sticky top-0 z-20 bg-muted/30 border-b border-border shadow-[inset_0_-1px_0_rgba(0,0,0,0.1)] text-center">Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {editingBOQ.map(item => {
                          const val = getBOQItemValues(item);
                          const totalCost = val.concreteCost + val.steelCost + val.strandsCost + val.consumableCost + val.labourCost + val.machineryCost;
                          const estProfit = val.estProfit;

                          return (
                            <tr key={item.id} className="border-b border-border hover:bg-muted/30 font-mono text-[11px]">
                              <td className="px-3 py-2 font-semibold text-primary font-sans sticky left-0 z-10 bg-card border-r border-border shadow-[2px_0_5px_-2px_rgba(0,0,0,0.15)]">{item.name}</td>
                              <td className="px-3 py-2 text-center text-muted-foreground">{item.unit}</td>
                              <td className="px-3 py-2 text-right">
                                <input
                                  type="number"
                                  className="w-20 text-right bg-transparent border-b border-transparent hover:border-border focus:border-[#24476B] outline-none py-0.5 px-1 focus:bg-card rounded-sm font-mono font-bold text-foreground"
                                  value={item.qty}
                                  onChange={(e) => handleCellChange(item.id, "qty", e.target.value)}
                                />
                              </td>
                              <td className="px-3 py-2 text-right font-bold text-foreground">
                                {formatINR(val.billingRate)}
                              </td>
                              <td className="px-3 py-2 text-right text-muted-foreground font-bold">{formatINR(val.basicAmount)}</td>
                              <td className="px-3 py-2 text-right text-muted-foreground">{formatINR(val.gst)}</td>
                              <td className="px-3 py-2 text-right text-primary font-bold">{formatINR(val.netAmount)}</td>
                              <td className="px-3 py-2 text-right font-bold text-foreground bg-muted/10">
                                {formatINR(val.concreteCost + val.steelCost + val.strandsCost)}
                              </td>
                              <td className="px-3 py-2 text-right font-bold text-muted-foreground">
                                {formatINR(val.consumableCost)}
                              </td>
                              <td className="px-3 py-2 text-right font-bold text-foreground bg-muted/10">
                                {formatINR(val.labourCost)}
                              </td>
                              <td className="px-3 py-2 text-right font-bold text-foreground">{formatINR(totalCost)}</td>
                              <td className="px-3 py-2 text-right font-bold text-emerald-600 dark:text-emerald-400">{formatINR(estProfit)}</td>
                              <td className="px-3 py-2 text-center">
                                <Button size="sm" variant="ghost" onClick={() => handleDeleteBOQLine(item.id)} className="h-7 w-7 text-muted-foreground hover:text-red-600 dark:text-red-400 hover:bg-red-50 dark:bg-red-950/30 p-0 mx-auto">
                                  <Trash2 className="w-3.5 h-3.5 text-red-600 dark:text-red-400" />
                                </Button>
                              </td>
                            </tr>
                          );
                        })}

                        {/* Total Row */}
                        <tr className="bg-slate-100 dark:bg-slate-800 font-bold text-foreground border-t-2 border-border font-mono text-[11px]">
                          <td className="px-3 py-2.5 font-sans font-bold sticky left-0 z-10 bg-slate-100 dark:bg-slate-800 border-r border-border shadow-[2px_0_5px_-2px_rgba(0,0,0,0.15)] uppercase tracking-wider">Total Project Tender Contract</td>
                          <td className="px-3 py-2.5 text-center text-muted-foreground">-</td>
                          <td className="px-3 py-2.5 text-right font-bold">{editingTotals.qty.toFixed(2)}</td>
                          <td className="px-3 py-2.5 text-right text-muted-foreground">-</td>
                          <td className="px-3 py-2.5 text-right font-bold">{formatINR(editingTotals.basicAmount)}</td>
                          <td className="px-3 py-2.5 text-right">{formatINR(editingTotals.gst)}</td>
                          <td className="px-3 py-2.5 text-right text-primary font-bold text-sm">{formatINR(editingTotals.netAmount)}</td>
                          <td className="px-3 py-2.5 text-right font-bold">{formatINR(editingTotals.concreteCost + editingTotals.steelCost + editingTotals.strandsCost)}</td>
                          <td className="px-3 py-2.5 text-right">{formatINR(editingTotals.consumableCost)}</td>
                          <td className="px-3 py-2.5 text-right font-bold">{formatINR(editingTotals.labourCost)}</td>
                          <td className="px-3 py-2.5 text-right font-bold">{formatINR(editingTotals.totalCost)}</td>
                          <td className="px-3 py-2.5 text-right text-emerald-600 dark:text-emerald-400 font-bold">{formatINR(editingTotals.estProfit)}</td>
                          <td className="px-3 py-2.5"></td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Add new BOQ row form */}
                <div className="relative overflow-hidden rounded-xl border border-primary/20 bg-gradient-to-b from-card to-muted/20 shadow-md">
                  <div className="relative p-6">
                    <div className="flex items-center gap-2 mb-6">
                      <div className="p-2 rounded-lg bg-primary/10 text-primary">
                        <Plus className="w-4 h-4" />
                      </div>
                      <div>
                        <h4 className="font-bold text-sm text-foreground tracking-tight">Add Tender BOQ Line Item</h4>
                        <p className="text-xs text-muted-foreground">Insert a new manual line item to the BOQ setup ledger.</p>
                      </div>
                    </div>

                    <form onSubmit={handleCreateBOQLine} className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-12 gap-4 items-end">
                      <div className="lg:col-span-3 space-y-1.5">
                        <Label className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Element/Line Name</Label>
                        <Input
                          placeholder="e.g. Precast Beam"
                          className="h-10 bg-background/50 border-border/80 focus:bg-background transition-colors font-medium"
                          value={newLineName}
                          onChange={e => setNewLineName(e.target.value)}
                        />
                      </div>

                      <div className="lg:col-span-2 space-y-1.5">
                        <Label className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Unit</Label>
                        <Select value={newLineUnit} onValueChange={setNewLineUnit}>
                          <SelectTrigger className="h-10 bg-background/50 border-border/80 focus:bg-background transition-colors font-mono">
                            <SelectValue placeholder="Unit" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="CUM">CUM</SelectItem>
                            <SelectItem value="Tonne">Tonne</SelectItem>
                            <SelectItem value="Sqft">Sqft</SelectItem>
                            <SelectItem value="LumpS">LumpS</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="lg:col-span-2 space-y-1.5">
                        <Label className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Tender Qty</Label>
                        <Input
                          type="number"
                          step="any"
                          placeholder="0.00"
                          className="h-10 font-mono bg-background/50 border-border/80 focus:bg-background transition-colors"
                          value={newLineQty}
                          onChange={e => setNewLineQty(e.target.value)}
                        />
                      </div>

                      <div className="lg:col-span-2 space-y-1.5">
                        <Label className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Billing Rate (₹)</Label>
                        <Input
                          type="number"
                          step="any"
                          placeholder="0.00"
                          className="h-10 font-mono bg-background/50 border-border/80 focus:bg-background transition-colors"
                          value={newLineRate}
                          onChange={e => setNewLineRate(e.target.value)}
                        />
                      </div>

                      <div className="lg:col-span-3 space-y-1.5">
                        <Label className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Net Amount (₹)</Label>
                        <Input
                          type="number"
                          step="any"
                          placeholder="0.00"
                          className="h-10 font-mono bg-background/50 border-border/80 focus:bg-background transition-colors"
                          value={newLineNetAmt}
                          onChange={e => setNewLineNetAmt(e.target.value)}
                        />
                      </div>

                      <div className="lg:col-span-3 space-y-1.5">
                        <Label className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Material Cost</Label>
                        <Input
                          type="number"
                          step="any"
                          placeholder="0.00"
                          className="h-10 font-mono bg-background/50 border-border/80 focus:bg-background transition-colors"
                          value={newLineConcreteCost}
                          onChange={e => setNewLineConcreteCost(e.target.value)}
                        />
                      </div>

                      <div className="lg:col-span-3 space-y-1.5">
                        <Label className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Consumable Cost</Label>
                        <Input
                          type="number"
                          step="any"
                          placeholder="0.00"
                          className="h-10 font-mono bg-background/50 border-border/80 focus:bg-background transition-colors"
                          value={newLineCon}
                          onChange={e => setNewLineCon(e.target.value)}
                        />
                      </div>

                      <div className="lg:col-span-3 space-y-1.5">
                        <Label className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Labour Cost</Label>
                        <Input
                          type="number"
                          step="any"
                          placeholder="0.00"
                          className="h-10 font-mono bg-background/50 border-border/80 focus:bg-background transition-colors"
                          value={newLineLab}
                          onChange={e => setNewLineLab(e.target.value)}
                        />
                      </div>

                      <div className="lg:col-span-3 pt-2">
                        <Button type="submit" className="h-10 w-full px-6 font-semibold bg-primary hover:bg-primary/90 text-primary-foreground shadow-sm hover:shadow transition-all">
                          <Plus className="w-4 h-4 mr-2" /> Add BOQ Item
                        </Button>
                      </div>
                    </form>
                  </div>
                </div>
              </TabsContent>
            </Tabs>
          </div>
        )}
      </div>
    </div>
  );
}
