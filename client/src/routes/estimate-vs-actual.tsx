import { createFileRoute } from "@tanstack/react-router";
import { PageHeader, StatCard } from "@/components/PageHeader";
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend } from "recharts";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { sanitizeElementSteelMatValues } from "@/lib/inventory-service";
import { MOULD_MATERIAL_REQUIREMENTS, STEEL_MATERIAL_REQUIREMENTS } from "./element-drawings";
import { useMemo, useState } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { calculateElementCost, DEFAULT_RATES, CostingRates, fetchDynamicRates, getRatesAsOf } from "@/utils/costingCalculator";
import { parseElementTypeFromMark } from "@/lib/revit-sync";
import { Settings } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { useEffect } from "react";

export const Route = createFileRoute("/estimate-vs-actual")({
  head: () => ({ meta: [{ title: "Estimate vs Actual · Precast ERP" }] }),
  component: EstimateVsActualPage,
});

const CATEGORIES = [
  "Concrete",
  "FRP Rod",
  "Mould & Fabrication",
  "Precast Accessories",
  "Reinforcement",
  "Strands",
  "Weldmesh"
];

function formatINR(value: number): string {
  return "₹" + value.toLocaleString("en-IN", {
    maximumFractionDigits: 0,
  });
}

function EstimateVsActualPage() {
  const [selectedProject, setSelectedProject] = useState<string>("all");
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [selectedElementType, setSelectedElementType] = useState<string>("all");

  const { data: rateHistory = [] } = useQuery({
    queryKey: ["rate_history_list"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("rate_history" as any)
        .select("*")
        .order("effective_date", { ascending: false })
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data || [];
    }
  });

  const { data: projects = [] } = useQuery({
    queryKey: ["project_master_estimate"],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("project_master").select("*").order("created_at", { ascending: false });
      if (error) throw error;
      return data || [];
    }
  });

  const { data: elements = [], isLoading } = useQuery({
    queryKey: ["project_elements_all"],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("project_elements").select("id, mould_data, steel_data, project_code, mark, status, type, casted_date");
      if (error) throw error;
      return data || [];
    }
  });

  const { data: dprCastedDates = {} } = useQuery({
    queryKey: ["dpr_casted_dates"],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("daily_progress_reports")
        .select("element_id, work_date")
        .eq("activity_type", "Casted")
        .eq("status", "Approved");
      if (error) {
        console.error("Error fetching DPR casted dates:", error);
        return {};
      }
      
      const mapping: Record<string, string> = {};
      data.forEach((r: any) => {
        if (r.element_id && r.work_date) {
          mapping[r.element_id] = r.work_date;
        }
      });
      return mapping;
    }
  });

  const dataMemo = useMemo(() => {
    if (!elements.length) return { chartData: [], elementBreakdown: [], typeBreakdown: [] };

    const categories = selectedCategory === "all" ? CATEGORIES : [selectedCategory];

    const allReqs = [...MOULD_MATERIAL_REQUIREMENTS, ...STEEL_MATERIAL_REQUIREMENTS];

    const elementBreakdown: any[] = [];

    const summary = categories.map(cat => {
      const catReqs = allReqs.filter(r => r.type === cat);
      let designSum = 0;
      let actualSum = 0;

      const filteredElements = selectedProject === "all"
        ? elements
        : elements.filter((el: any) => el.project_code === selectedProject);

      filteredElements.forEach((el: any) => {
        const mouldData = typeof el.mould_data === 'string' ? JSON.parse(el.mould_data) : (el.mould_data || {});
        const steelData = typeof el.steel_data === 'string' ? JSON.parse(el.steel_data) : (el.steel_data || {});
        const matValues = { ...(mouldData?.matValues || {}), ...(steelData?.matValues || {}) };

        let elDesign = 0;
        let elActual = 0;

        if (cat === "Concrete") {
          const volVal = el.volume !== undefined && el.volume !== null ? Number(el.volume) : Number(mouldData?.paramValues?.volume || 0);
          if (!isNaN(volVal) && volVal > 0) elDesign = volVal;
        } else {
          // Sum theoretical
          catReqs.forEach(req => {
            const val = Number(matValues[req.id]);
            if (!isNaN(val) && val > 0) elDesign += val;
          });
        }

        // Sum actuals
        if (mouldData?.actuals && mouldData.actuals[cat]) {
          const actVal = Number(mouldData.actuals[cat]);
          if (!isNaN(actVal) && actVal > 0) elActual += actVal;
        }

        // Align tiny rounding discrepancies (less than 0.001 units)
        if (elActual > 0 && Math.abs(elActual - elDesign) < 0.001) {
          elActual = elDesign;
        }

        designSum += elDesign;
        actualSum += elActual;

        if (elDesign > 0 || elActual > 0) {
          elementBreakdown.push({
            mark: el.mark,
            project: el.project_code,
            category: cat,
            design: Number(elDesign.toFixed(4)),
            actual: Number(elActual.toFixed(4))
          });
        }
      });

      return {
        item: cat,
        design: Number(designSum.toFixed(2)),
        actual: Number(actualSum.toFixed(2))
      };
    });

    const typeBreakdownMap: Record<string, { type: string; concDesign: number; concActual: number; steelDesign: number; steelActual: number }> = {};
    const filteredElements = selectedProject === "all"
        ? elements
        : elements.filter((el: any) => el.project_code === selectedProject);

    filteredElements.forEach((el: any) => {
        const type = el.sub_type || parseElementTypeFromMark(el.mark).type || el.type || "Other";
        if (!typeBreakdownMap[type]) {
            typeBreakdownMap[type] = { type, concDesign: 0, concActual: 0, steelDesign: 0, steelActual: 0 };
        }

        const mouldData = typeof el.mould_data === 'string' ? JSON.parse(el.mould_data) : (el.mould_data || {});
        const steelData = typeof el.steel_data === 'string' ? JSON.parse(el.steel_data) : (el.steel_data || {});
        const matValues = { ...(mouldData?.matValues || {}), ...(steelData?.matValues || {}) };
        
        let elConcDesign = 0;
        const volVal = el.volume !== undefined && el.volume !== null ? Number(el.volume) : Number(mouldData?.paramValues?.volume || 0);
        if (!isNaN(volVal) && volVal > 0) elConcDesign = volVal;
        
        let elConcActual = 0;
        if (mouldData?.actuals && mouldData.actuals["Concrete"]) {
            const actVal = Number(mouldData.actuals["Concrete"]);
            if (!isNaN(actVal) && actVal > 0) elConcActual = actVal;
        }

        let elSteelDesign = 0;
        const steelReqs = allReqs.filter(r => r.type === "Reinforcement" || r.type === "Strands" || r.type === "Weldmesh");
        steelReqs.forEach(req => {
            const val = Number(matValues[req.id]);
            if (!isNaN(val) && val > 0) {
              if (req.type === "Weldmesh") {
                elSteelDesign += val;
              } else {
                elSteelDesign += (val * 1000); // Convert Tonnes to kg
              }
            }
        });

        let elSteelActual = 0;
        ["Reinforcement", "Strands", "Weldmesh"].forEach(cat => {
            if (mouldData?.actuals && mouldData.actuals[cat]) {
                const actVal = Number(mouldData.actuals[cat]);
                if (!isNaN(actVal) && actVal > 0) {
                  if (cat === "Weldmesh") {
                    elSteelActual += actVal;
                  } else {
                    elSteelActual += (actVal * 1000); // Convert Tonnes to kg
                  }
                }
            }
        });

        typeBreakdownMap[type].concDesign += elConcDesign;
        typeBreakdownMap[type].concActual += elConcActual;
        typeBreakdownMap[type].steelDesign += elSteelDesign;
        typeBreakdownMap[type].steelActual += elSteelActual;
    });

    const typeBreakdown = Object.values(typeBreakdownMap).sort((a, b) => a.type.localeCompare(b.type));

    return { chartData: summary, elementBreakdown, typeBreakdown };
  }, [elements, selectedProject, selectedCategory]);

  const elementTypesList = useMemo(() => {
    const filtered = selectedProject === "all"
      ? elements
      : elements.filter((el: any) => el.project_code === selectedProject);
    const types = new Set<string>();
    filtered.forEach((el: any) => {
      if (el.type) {
        types.add(el.type);
      }
    });
    return Array.from(types).sort();
  }, [elements, selectedProject]);

  const castedElementsList = useMemo(() => {
    return elements
      .filter((el: any) => {
        const isCasted = el.status && ["casted", "verified", "erected", "dispatched", "cast"].includes(el.status.toLowerCase().trim());
        if (!isCasted) return false;

        const matchesProject = selectedProject === "all" || el.project_code === selectedProject;
        const matchesType = selectedElementType === "all" || el.type === selectedElementType;

        return matchesProject && matchesType;
      })
      .map((el: any) => {
        const mouldData = typeof el.mould_data === 'string' ? JSON.parse(el.mould_data) : (el.mould_data || {});
        const steelData = typeof el.steel_data === 'string' ? JSON.parse(el.steel_data) : (el.steel_data || {});
        const matValues = { ...(mouldData?.matValues || {}), ...(steelData?.matValues || {}) };

        const designVolume = Number(mouldData?.paramValues?.volume || 0);

        let actualVolume = 0;
        if (mouldData?.actuals && mouldData.actuals["Concrete"]) {
          actualVolume = Number(mouldData.actuals["Concrete"]);
        }

        let designSteel = 0;
        const cleanMat = sanitizeElementSteelMatValues(matValues, steelData, el);
        const steelKeys = ["steel_06", "steel_08", "steel_10", "steel_12", "steel_16", "steel_20", "steel_25", "steel_32"];
        steelKeys.forEach(k => {
          if (cleanMat[k]) designSteel += (Number(cleanMat[k]) * 1000);
        });
        if (cleanMat["welded_mesh_tmt"]) designSteel += Number(cleanMat["welded_mesh_tmt"]);

        const strandKeys = ["3mm_3ply_wire", "strands_12_9", "strands_15_2", "strands_9_5"];
        strandKeys.forEach(k => {
          if (matValues[k]) designSteel += (Number(matValues[k]) * 1000);
        });

        let actualSteel = 0;
        ["Reinforcement", "Strands", "Weldmesh"].forEach(cat => {
          if (mouldData?.actuals && mouldData.actuals[cat]) {
            const actVal = Number(mouldData.actuals[cat]);
            if (!isNaN(actVal) && actVal > 0) {
              if (cat === "Weldmesh") {
                actualSteel += actVal;
              } else {
                actualSteel += (actVal * 1000); // convert Tonnes to kg
              }
            }
          }
        });

        let castedDate = el.casted_date;
        if (!castedDate && dprCastedDates[el.mark]) {
          castedDate = dprCastedDates[el.mark];
        }

        return {
          id: el.id,
          mark: el.mark,
          project: el.project_code,
          type: el.type || "Other",
          status: el.status,
          designVolume,
          actualVolume,
          designSteel,
          actualSteel,
          castedDate: castedDate || "-"
        };
      });
  }, [elements, selectedProject, selectedElementType, dprCastedDates]);

  const projectMetrics = useMemo(() => {
    if (!elements.length || selectedProject === "all") return null;

    const projElements = elements.filter((el: any) => el.project_code === selectedProject);

    let totalConcreteM3 = 0;
    let totalSteelKg = 0;
    let castedConcreteM3 = 0;
    let castedSteelKg = 0;

    let castedElementsCount = 0;
    let pendingElementsCount = 0;

    let totalTenderCost = 0;
    let finishedCost = 0;
    let pendingCost = 0;

    projElements.forEach((el: any) => {
      const mouldData = typeof el.mould_data === 'string' ? JSON.parse(el.mould_data) : (el.mould_data || {});
      const steelData = typeof el.steel_data === 'string' ? JSON.parse(el.steel_data) : (el.steel_data || {});

      const mixGrade = mouldData?.info?.mixDesign || "M40";
      const isHCS = el.type === "HCS" || el.sub_type === "HCS";
      const volume = Number(mouldData?.paramValues?.volume || 0);

      let totalSteelKgForEl = 0;
      let totalStrandKgForEl = 0;

      if (volume > 0 && steelData?.matValues) {
        const mv = sanitizeElementSteelMatValues(steelData.matValues, steelData, el);
        const steelKeys = ["steel_06", "steel_08", "steel_10", "steel_12", "steel_16", "steel_20", "steel_25", "steel_32"];
        steelKeys.forEach(k => {
          if (mv[k]) totalSteelKgForEl += (Number(mv[k]) * 1000);
        });
        if (mv["welded_mesh_tmt"]) totalSteelKgForEl += Number(mv["welded_mesh_tmt"]);

        const strandKeys = ["3mm_3ply_wire", "strands_12_9", "strands_15_2", "strands_9_5"];
        strandKeys.forEach(k => {
          if (mv[k]) totalStrandKgForEl += (Number(mv[k]) * 1000);
        });
      }

      const steelDensity = volume > 0 ? Math.round(totalSteelKgForEl / volume) : 0;
      const strandDensity = volume > 0 ? Math.round(totalStrandKgForEl / volume) : 0;

      const costInput = {
        mixGrade,
        volume,
        steelDensity,
        strandDensity,
        isHCS
      };

      const elementDate = el.casted_date || el.created_at || dprCastedDates[el.mark];
      const elementRates = getRatesAsOf(rateHistory, elementDate);
      const costResult = calculateElementCost(costInput, elementRates);
      const cost = costResult ? costResult.totalCostInclGST : 0;

      totalConcreteM3 += volume;
      totalSteelKg += (totalSteelKgForEl + totalStrandKgForEl);
      totalTenderCost += cost;

      const isCasted = el.status && ["casted", "verified", "erected", "dispatched", "cast"].includes(el.status.toLowerCase());

      if (isCasted) {
        castedElementsCount++;
        castedConcreteM3 += volume;
        castedSteelKg += (totalSteelKgForEl + totalStrandKgForEl);
        finishedCost += cost;
      } else {
        pendingElementsCount++;
        pendingCost += cost;
      }
    });

    const activeProj = projects.find((p: any) => p.project_code === selectedProject);
    let boqTenderValue = 0;
    if (activeProj?.boq_setup) {
      try {
        const boq = typeof activeProj.boq_setup === 'string' ? JSON.parse(activeProj.boq_setup) : activeProj.boq_setup;
        if (Array.isArray(boq)) {
          boqTenderValue = boq.reduce((sum: number, item: any) => sum + (Number(item.netAmount) || 0), 0);
        }
      } catch (e) {}
    }

    const projectTenderValue = (activeProj?.tender_amount && Number(activeProj.tender_amount) > 0)
      ? Number(activeProj.tender_amount)
      : (boqTenderValue > 0 ? boqTenderValue : totalTenderCost * 1.15);

    const remainingBudget = projectTenderValue - finishedCost;

    return {
      totalConcreteM3,
      totalSteelKg,
      castedConcreteM3,
      castedSteelKg,
      castedElementsCount,
      pendingElementsCount,
      totalTenderCost,
      finishedCost,
      pendingCost,
      projectTenderValue,
      remainingBudget
    };
  }, [elements, selectedProject, rateHistory, dprCastedDates, projects]);

  const { chartData, elementBreakdown, typeBreakdown } = dataMemo || { chartData: [], elementBreakdown: [], typeBreakdown: [] };

  let totalDesign = 0;
  let totalActual = 0;
  let reinforcementDesign = 0;
  let reinforcementActual = 0;

  chartData.forEach(d => {
    totalDesign += d.design;
    totalActual += d.actual;
    if (d.item === "Reinforcement") {
      reinforcementDesign = d.design;
      reinforcementActual = d.actual;
    }
  });

  const overallVar = totalDesign > 0 ? ((totalActual - totalDesign) / totalDesign * 100) : 0;
  const reinfVar = reinforcementDesign > 0 ? ((reinforcementActual - reinforcementDesign) / reinforcementDesign * 100) : 0;

  return (
    <div>
      <PageHeader
        title="Estimate vs Actual"
        actions={
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-2">
              <span className="text-sm text-muted-foreground whitespace-nowrap">Filter by Project:</span>
              <Select 
                value={selectedProject} 
                onValueChange={(val) => {
                  setSelectedProject(val);
                  setSelectedElementType("all");
                }}
              >
                <SelectTrigger className="w-[200px] bg-background">
                  <SelectValue placeholder="All Projects" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Projects</SelectItem>
                  {projects.map((p: any) => (
                    <SelectItem key={p.id} value={p.project_code}>{p.project_name} ({p.project_code})</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-sm text-muted-foreground whitespace-nowrap">Filter by Element Type:</span>
              <Select value={selectedElementType} onValueChange={setSelectedElementType}>
                <SelectTrigger className="w-[180px] bg-background">
                  <SelectValue placeholder="All Element Types" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Element Types</SelectItem>
                  {elementTypesList.map((type) => (
                    <SelectItem key={type} value={type}>{type}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-sm text-muted-foreground whitespace-nowrap">Filter by Category:</span>
              <Select value={selectedCategory} onValueChange={setSelectedCategory}>
                <SelectTrigger className="w-[200px] bg-background">
                  <SelectValue placeholder="All Categories" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Categories</SelectItem>
                  {CATEGORIES.map((cat) => (
                    <SelectItem key={cat} value={cat}>{cat}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        }
      />
      {isLoading ? (
        <div className="p-12 text-center text-muted-foreground">Loading data...</div>
      ) : (
        <div className="p-6 space-y-5">
          {selectedProject !== "all" && projectMetrics ? (
            <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
              <StatCard
                label="Baseline Materials"
                value={`${projectMetrics.totalConcreteM3.toFixed(1)} m³`}
                hint={`Steel: ${projectMetrics.totalSteelKg > 1000 ? `${(projectMetrics.totalSteelKg / 1000).toFixed(1)}T` : `${projectMetrics.totalSteelKg.toFixed(1)}kg`}`}
              />
              <StatCard
                label="Total Tender Cost"
                value={formatINR(projectMetrics.totalTenderCost)}
                hint={`Tender value: ${formatINR(projectMetrics.projectTenderValue)}`}
                accent="primary"
              />
              <StatCard
                label="Cost Finished To Date"
                value={formatINR(projectMetrics.finishedCost)}
                hint={`Cast: ${projectMetrics.castedConcreteM3.toFixed(1)} m³, ${projectMetrics.castedSteelKg > 1000 ? `${(projectMetrics.castedSteelKg / 1000).toFixed(1)}T` : `${projectMetrics.castedSteelKg.toFixed(1)}kg`} steel (${projectMetrics.castedElementsCount} els)`}
                accent="accent"
              />
              <StatCard
                label="Remaining Cost/Budget"
                value={formatINR(projectMetrics.projectTenderValue - projectMetrics.finishedCost)}
                accent={(projectMetrics.projectTenderValue - projectMetrics.finishedCost) < 0 ? "destructive" : "green"}
                hint="Quoted balance budget"
              />
              <StatCard
                label="Elements Still to Cast"
                value={`${projectMetrics.pendingElementsCount} elements`}
                hint={`Pending Conc: ${(projectMetrics.totalConcreteM3 - projectMetrics.castedConcreteM3).toFixed(1)} m³ | Steel: ${(projectMetrics.totalSteelKg - projectMetrics.castedSteelKg) > 1000 ? `${((projectMetrics.totalSteelKg - projectMetrics.castedSteelKg) / 1000).toFixed(1)}T` : `${Math.max(0, projectMetrics.totalSteelKg - projectMetrics.castedSteelKg).toFixed(1)}kg`}`}
              />
              <StatCard
                label="Pending Elements Cost"
                value={formatINR(projectMetrics.pendingCost)}
                accent={projectMetrics.pendingCost > 0 ? "accent" : "green"}
              />
            </div>
          ) : (
            <div className="grid md:grid-cols-3 gap-3">
              <StatCard
                label="Overall Variance"
                value={`${overallVar > 0 ? '+' : ''}${overallVar.toFixed(1)}%`}
                accent={overallVar > 0 ? "destructive" : "green"}
              />
              <StatCard
                label="Reinforcement Variance"
                value={`${reinfVar > 0 ? '+' : ''}${reinfVar.toFixed(1)}%`}
                accent={reinfVar > 0 ? "destructive" : "green"}
              />
              <StatCard label="Tracked Categories" value={chartData.length} />
            </div>
          )}
          {chartData.length > 0 ? (
            <>
              <div className="border border-border rounded-sm bg-card p-4">
                <div className="display text-lg mb-2">Design vs Actual</div>
                <div className="h-72">
                  <ResponsiveContainer>
                    <BarChart data={chartData}>
                      <CartesianGrid stroke="oklch(0.32 0.018 250)" strokeDasharray="2 4" vertical={false} />
                      <XAxis dataKey="item" stroke="oklch(0.68 0.02 250)" fontSize={11} />
                      <YAxis stroke="oklch(0.68 0.02 250)" fontSize={11} />
                      <Tooltip contentStyle={{ background: "oklch(0.22 0.014 250)", border: "1px solid oklch(0.32 0.018 250)", fontSize: 12 }} />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      <Bar dataKey="design" name="Design Qty" fill="oklch(0.62 0.14 220)" radius={[2, 2, 0, 0]} />
                      <Bar dataKey="actual" name="Actual Qty" fill="oklch(0.72 0.19 48)" radius={[2, 2, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
              <div className="border border-border rounded-sm bg-card overflow-hidden">
                <table className="w-full text-sm">
                  <thead className="bg-muted/30 border-b border-border"><tr className="text-[10px] uppercase tracking-wider mono text-muted-foreground">
                    <th className="text-left px-4 py-2.5">Category</th><th className="text-right">Design Qty</th><th className="text-right">Actual Qty</th><th className="text-right">Variance</th><th className="text-right px-4">%</th>
                  </tr></thead>
                  <tbody>{chartData.map(d => {
                    const v = d.actual - d.design;
                    const pct = d.design > 0 ? (v / d.design * 100).toFixed(1) : "0.0";
                    return (
                      <tr key={d.item} className="border-b border-border/60 hover:bg-accent/5">
                        <td className="px-4 py-2.5 font-medium">{d.item}</td>
                        <td className="text-right tabular">{d.design}</td>
                        <td className="text-right tabular">{d.actual}</td>
                        <td className={`text-right tabular ${v > 0 ? "text-destructive" : "text-[color:var(--status-green)]"}`}>{v > 0 ? "+" : ""}{v.toFixed(2)}</td>
                        <td className={`text-right tabular px-4 ${v > 0 ? "text-destructive" : "text-[color:var(--status-green)]"}`}>{v > 0 ? "+" : ""}{pct}%</td>
                      </tr>
                    );
                  })}</tbody>
                </table>
              </div>
              <div className="border border-border rounded-sm bg-card p-4 mt-6">
                <div className="display text-lg mb-2">Element Register — by Type</div>
                <div className="overflow-auto max-h-[400px]">
                  <table className="w-full text-sm relative">
                    <thead className="bg-muted/30 border-b border-border sticky top-0 backdrop-blur-md">
                      <tr className="text-[10px] uppercase tracking-wider mono text-muted-foreground">
                        <th className="text-left px-4 py-2.5">Element</th>
                        <th className="text-right">Conc Design (m³)</th>
                        <th className="text-right">Conc Actual (m³)</th>
                        <th className="text-right">Steel Design (kg)</th>
                        <th className="text-right px-4">Steel Actual (kg)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {typeBreakdown.length > 0 ? typeBreakdown.map((d, i) => {
                        return (
                          <tr key={i} className="border-b border-border/60 hover:bg-accent/5">
                            <td className="px-4 py-2.5 font-medium">{d.type}</td>
                            <td className="text-right tabular">{d.concDesign.toFixed(1)}</td>
                            <td className="text-right tabular">{d.concActual.toFixed(1)}</td>
                            <td className="text-right tabular">{d.steelDesign.toLocaleString("en-IN", { maximumFractionDigits: 1 })}</td>
                            <td className="text-right tabular px-4">{d.steelActual.toLocaleString("en-IN", { maximumFractionDigits: 1 })}</td>
                          </tr>
                        );
                      }) : (
                        <tr>
                          <td colSpan={5} className="text-center py-6 text-muted-foreground">No element breakdowns available</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="border border-border rounded-sm bg-card p-4 mt-6">
                <div className="display text-lg mb-2">Casted Element Details Register</div>
                <div className="overflow-auto max-h-[500px]">
                  <table className="w-full text-sm relative">
                    <thead className="bg-muted/30 border-b border-border sticky top-0 backdrop-blur-md">
                      <tr className="text-[10px] uppercase tracking-wider mono text-muted-foreground text-left">
                        <th className="px-4 py-2.5 font-medium">Element ID</th>
                        <th className="px-4 py-2.5 font-medium">Project</th>
                        <th className="px-4 py-2.5 font-medium">Element Type</th>
                        <th className="px-4 py-2.5 font-medium">Casted Date</th>
                        <th className="text-right px-4 py-2.5 font-medium">Conc Design (m³)</th>
                        <th className="text-right px-4 py-2.5 font-medium">Conc Actual (m³)</th>
                        <th className="text-right px-4 py-2.5 font-medium">Steel Design (kg)</th>
                        <th className="text-right px-4 py-2.5 font-medium">Steel Actual (kg)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {castedElementsList.length > 0 ? castedElementsList.map((d: any) => {
                        return (
                          <tr key={d.id} className="border-b border-border/60 hover:bg-accent/5">
                            <td className="px-4 py-2.5 font-medium text-primary mono">{d.mark}</td>
                            <td className="px-4 py-2.5 text-muted-foreground">{d.project}</td>
                            <td className="px-4 py-2.5 text-slate-700 dark:text-slate-300">{d.type}</td>
                            <td className="px-4 py-2.5 text-muted-foreground">{d.castedDate}</td>
                            <td className="text-right tabular px-4 py-2.5">{d.designVolume.toFixed(2)}</td>
                            <td className="text-right tabular px-4 py-2.5">{d.actualVolume.toFixed(2)}</td>
                            <td className="text-right tabular px-4 py-2.5">{d.designSteel.toLocaleString("en-IN", { maximumFractionDigits: 1 })}</td>
                            <td className="text-right tabular px-4 py-2.5">{d.actualSteel.toLocaleString("en-IN", { maximumFractionDigits: 1 })}</td>
                          </tr>
                        );
                      }) : (
                        <tr>
                          <td colSpan={8} className="text-center py-6 text-muted-foreground">No casted elements found matching the filters</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          ) : (
            <div className="text-center p-12 bg-card border border-border rounded-sm text-muted-foreground">
              No material estimates or actuals found. Link materials to elements in the system first.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
