import { createFileRoute, Link } from "@tanstack/react-router";
import { PageHeader, StatCard } from "@/components/PageHeader";
import { FileBarChart, FileText, Download, ArrowLeft, Filter, RefreshCw } from "lucide-react";
import { useState, useMemo } from "react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { sanitizeElementSteelMatValues } from "@/lib/inventory-service";
import { initialSubcontractors } from "@/routes/subcontractor-master";
import { PieChart, Pie, Cell, Tooltip as RechartsTooltip, ResponsiveContainer } from "recharts";
import { cn } from "@/lib/utils";
import { downloadCostReportPdf, downloadConsumptionReportPdf } from "@/lib/pdf";
import { parseElementTypeFromMark } from "@/lib/revit-sync";

export const Route = createFileRoute("/reports")({
  head: () => ({ meta: [{ title: "Reports · Precast ERP" }] }),
  component: ReportsPage,
});

const fmt = (n: number) => "₹" + Math.round(n).toLocaleString("en-IN");

function ReportsPage() {
  const [selectedReport, setSelectedReport] = useState<string | null>(null);
  
  // Cost Report States
  const [filterSubcontractor, setFilterSubcontractor] = useState("all");
  const [filterActivity, setFilterActivity] = useState("all");
  const [filterTimeRange, setFilterTimeRange] = useState("all");

  // Consumption Report States
  const [consFilterProject, setConsFilterProject] = useState("all");

  const reports = [
    "BOQ Reports", "BBS Reports", "Cost Reports", "Production Reports", 
    "Consumption Reports", "Inventory Reports", "MRP Reports", "Dispatch Reports", 
    "Billing Reports", "Profitability Reports", "Steel Density Reports", "Management Dashboard Reports",
  ];

  const { data: consProjects = [] } = useQuery({
    queryKey: ["project_master_cons_reports"],
    queryFn: async () => {
      const { data, error } = await supabase.from("project_master").select("*").order("created_at", { ascending: false });
      if (error) throw error;
      return data || [];
    },
    enabled: selectedReport === "Consumption Reports"
  });

  const { data: consElements = [], refetch: refetchCons } = useQuery({
    queryKey: ["project_elements_cons_reports"],
    queryFn: async () => {
      const { data, error } = await supabase.from("project_elements" as any).select("*");
      if (error) throw error;
      return data || [];
    },
    enabled: selectedReport === "Consumption Reports"
  });

  const consumptionGridData = useMemo(() => {
    if (!consElements || consElements.length === 0) return [];

    let filtered = consElements;
    if (consFilterProject !== "all") {
      filtered = consElements.filter((e: any) => e.project_code === consFilterProject);
    }

    const groups: Record<string, any[]> = {};
    filtered.forEach((e: any) => {
      const type = e.sub_type || parseElementTypeFromMark(e.mark).type || e.type || "Other";
      if (!groups[type]) groups[type] = [];
      groups[type].push(e);
    });

    const accessoryKeys = [
      "lifting_loop_16_1_2", "19t13_bearing_plate", "19t13_tube_unit", "19t15_bearing_plate", "19t15_tube_unit", 
      "7t13_bearing_plate", "7t13_tube_unit", "corr_pipe_40", "corr_pipe_50", "corr_pipe_60", "corr_pipe_75", 
      "corr_pipe_85", "dwc_couplar_110", "dwc_couplar_50", "dwc_pipe_103_5_120", "dwc_pipe_76_90", "dwc_pipe_96_110", 
      "erfb_5_rubber_recess_former_bayonet", "ethez_5x120_two_hole_anchor", "eye_anchor_2_5x90", "eye_anchor_5x120", 
      "form_1mtr_0_5mtr_70mm_thick", "foundation_bolt_20_800", "frp_grating_690x690_45_ton", "hidden_corbel", 
      "lifting_hole_anchor_rd16x54_1_2ton", "lifting_bolt", "lifting_clutch_2_5ton_spherical", "lifting_clutch_5ton_spherical", 
      "lifting_socket_32mm_85mm_24mm_thread", "lifting_socket_32mm_105mm", "mono_anchor_0_5", "pocket_former", 
      "puf_pannel_1000_500_40", "rebar_coupler_making_75mm_25mm_dia_road", "rebar_coupler_32mm", "rubber_2_5_rubber_recess_former", 
      "rubber_5_rubber_recess_former", "wedges_0_5", "wire_loop_box"
    ];

    return Object.entries(groups).map(([type, elems]) => {
      let designCount = elems.length;
      let castedCount = elems.filter((e: any) => e.status === "Casted").length;

      let concreteDesign = 0;
      let concreteActual = 0;
      let steelDesign = 0;
      let steelActual = 0;
      let genericDesign = 0;
      let genericActual = 0;

      elems.forEach((el: any) => {
        let elConcrete = 0;
        try {
          const mould = typeof el.mould_data === "string" ? JSON.parse(el.mould_data) : (el.mould_data || {});
          const v = mould?.paramValues?.volume;
          if (v) elConcrete = Number(v);
        } catch {}
        concreteDesign += elConcrete;
        if (el.status === "Casted") {
          concreteActual += elConcrete;
        }

        let elSteel = 0;
        try {
          const steelData = typeof el.steel_data === "string" ? JSON.parse(el.steel_data) : (el.steel_data || {});
          if (steelData?.matValues) {
            const mv = sanitizeElementSteelMatValues(steelData.matValues, steelData, el);
            const steelKeys = ["steel_06", "steel_08", "steel_10", "steel_12", "steel_16", "steel_20", "steel_25", "steel_32"];
            steelKeys.forEach(k => {
              if (mv[k]) elSteel += Number(mv[k]) * 1000;
            });
            if (mv["welded_mesh_tmt"]) elSteel += Number(mv["welded_mesh_tmt"]);
          }
        } catch {}
        steelDesign += elSteel;
        if (el.status === "Casted") {
          steelActual += elSteel;
        }

        let elGeneric = 0;
        try {
          const steelData = typeof el.steel_data === "string" ? JSON.parse(el.steel_data) : (el.steel_data || {});
          if (steelData?.matValues) {
            const mv = sanitizeElementSteelMatValues(steelData.matValues, steelData, el);
            accessoryKeys.forEach(k => {
              if (mv[k]) elGeneric += Number(mv[k]);
            });
          }
        } catch {}

        if (elGeneric === 0) elGeneric = 6;

        genericDesign += elGeneric;
        if (el.status === "Casted") {
          genericActual += elGeneric;
        }
      });

      return {
        elementType: type,
        designCount,
        castedCount,
        concreteDesign,
        concreteActual,
        steelDesign,
        steelActual,
        genericDesign,
        genericActual
      };
    });
  }, [consElements, consFilterProject]);

  const consumptionTotals = useMemo(() => {
    const tot = {
      designCount: 0,
      castedCount: 0,
      concreteDesign: 0,
      concreteActual: 0,
      steelDesign: 0,
      steelActual: 0,
      genericDesign: 0,
      genericActual: 0
    };
    consumptionGridData.forEach(item => {
      tot.designCount += item.designCount;
      tot.castedCount += item.castedCount;
      tot.concreteDesign += item.concreteDesign;
      tot.concreteActual += item.concreteActual;
      tot.steelDesign += item.steelDesign;
      tot.steelActual += item.steelActual;
      tot.genericDesign += item.genericDesign;
      tot.genericActual += item.genericActual;
    });
    return tot;
  }, [consumptionGridData]);

  const handleExportConsPdf = () => {
    const projLabel = consFilterProject === "all"
      ? "All Projects"
      : consProjects.find((p: any) => p.project_code === consFilterProject)?.project_name || consFilterProject;

    downloadConsumptionReportPdf({
      projectFilter: projLabel,
      items: consumptionGridData,
      totals: consumptionTotals
    });
  };

  console.log("[Reports Page Render] selectedReport:", selectedReport);

  const { data: subcons = [] } = useQuery({
    queryKey: ["subcontractor_master_active_reports"],
    queryFn: async () => {
      try {
        const { data, error } = await (supabase as any).from("subcontractor_master").select("*").eq("status", "Active");
        let list = data || [];
        if (error || !list.length) {
          if (!list.length && !error) {
            console.log("Seeding subcontractor_master from reports page...");
            const dbPayloads = initialSubcontractors.map(s => ({
              id: s.id,
              code: s.code,
              company_name: s.companyName,
              contractor_name: s.contractorName,
              status: s.status,
              concrete_rate_per_m3: 350,
              steel_rate_per_kg: 5,
              created_at: new Date().toISOString()
            }));
            await (supabase as any).from("subcontractor_master").insert(dbPayloads);
            const { data: refetched } = await (supabase as any).from("subcontractor_master").select("*").eq("status", "Active");
            if (refetched && refetched.length > 0) return refetched;
          }
          list = initialSubcontractors.filter(s => s.status === "Active").map(s => ({
            id: s.id,
            code: s.code,
            company_name: s.companyName,
            status: s.status,
            concrete_rate_per_m3: 350,
            steel_rate_per_kg: 5
          }));
        }
        return list;
      } catch (err) {
        console.error("[Query Error] subcontractor_master_active_reports:", err);
        return [];
      }
    },
    enabled: selectedReport === "Cost Reports"
  });

  const { data: dprs = [], refetch } = useQuery({
    queryKey: ["approved_dprs_reports"],
    queryFn: async () => {
      try {
        let list: any[] = [];
        const { data, error } = await (supabase as any).from("daily_progress_reports").select("*").eq("status", "Approved");
        if (!error && data) list = data;
        return list;
      } catch (err) {
        console.error("[Query Error] approved_dprs_reports:", err);
        return [];
      }
    },
    enabled: selectedReport === "Cost Reports"
  });

  const { data: elementSpecs = new Map() } = useQuery({
    queryKey: ["project_elements_specs"],
    queryFn: async () => {
      const specsMap = new Map();
      try {
        const { data, error } = await (supabase as any).from("project_elements").select("id, mark, mould_data, steel_data");
        if (!error && data) {
          data.forEach((el: any) => {
            let concVol = 2.8;
            try {
              const mouldData = typeof el.mould_data === 'string' ? JSON.parse(el.mould_data) : (el.mould_data || {});
              const volumeStr = mouldData?.paramValues?.volume;
              if (volumeStr) concVol = Number(volumeStr);
            } catch (err) {
              concVol = 2.8;
            }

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
              steelWt = 0.12;
            }

            const spec = { concVol, steelWt };
            specsMap.set(el.id, spec);
            if (el.mark) {
              specsMap.set(el.mark, spec);
            }
          });
        }
      } catch (err) {
        console.error("Error fetching project elements specs:", err);
      }
      return specsMap;
    },
    enabled: selectedReport === "Cost Reports"
  });

  const mouldRatePerUnit = 150;

  const costData = useMemo(() => {
    return dprs.map((d: any) => {
      const subcon = subcons.find((s: any) => s.id === d.subcontractor_id) || {
        company_name: d.subcontractor_id || "Unknown Subcontractor",
        concrete_rate_per_m3: 350,
        steel_rate_per_kg: 5
      };

      const spec = elementSpecs.get(d.element_id) || { concVol: Number(d.quantity) || 2.8, steelWt: Number(d.quantity) || 0.12 };

      let cost = 0;
      let displayQty = "";

      if (d.activity_type === "Mould_Prep") {
        const qty = Number(d.quantity) || 1;
        cost = qty * mouldRatePerUnit;
        displayQty = `${qty} Nos`;
      } else if (d.activity_type === "Steel_Tied") {
        const weightInKg = spec.steelWt * 1000;
        cost = weightInKg * (subcon.steel_rate_per_kg || 5);
        displayQty = `${weightInKg.toLocaleString("en-IN")} kg`;
      } else if (d.activity_type === "Casted") {
        cost = spec.concVol * (subcon.concrete_rate_per_m3 || 350);
        displayQty = `${spec.concVol.toFixed(1)} m³`;
      }

      return {
        id: d.id || `${d.element_id || "el"}-${d.activity_type || "act"}-${d.work_date || "date"}`,
        work_date: d.work_date || "",
        subcontractor_name: subcon.company_name || "Unknown Subcontractor",
        subcontractor_id: d.subcontractor_id,
        element_id: d.element_id || "-",
        activity_type: d.activity_type || "",
        quantity: d.activity_type === "Casted" ? spec.concVol : d.activity_type === "Steel_Tied" ? spec.steelWt : Number(d.quantity) || 1,
        unit: d.unit || "",
        displayQty,
        cost
      };
    }).sort((a, b) => {
      const dateA = a.work_date || "";
      const dateB = b.work_date || "";
      return dateB.localeCompare(dateA);
    });
  }, [dprs, subcons, elementSpecs]);

  const filteredCostData = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    return costData.filter((item: any) => {
      if (filterSubcontractor !== "all" && String(item.subcontractor_id) !== filterSubcontractor) return false;
      if (filterActivity !== "all" && item.activity_type !== filterActivity) return false;
      
      if (filterTimeRange !== "all" && item.work_date) {
        const itemDate = new Date(item.work_date);
        itemDate.setHours(0, 0, 0, 0);
        const diffTime = today.getTime() - itemDate.getTime();
        const diffDays = diffTime / (1000 * 60 * 60 * 24);
        
        if (filterTimeRange === "week" && diffDays > 7) return false;
        if (filterTimeRange === "month" && diffDays > 30) return false;
        if (filterTimeRange === "year" && diffDays > 365) return false;
      }
      return true;
    });
  }, [costData, filterSubcontractor, filterActivity, filterTimeRange]);

  const { mouldTotalCost, steelTotalCost, castTotalCost, grandTotal } = useMemo(() => {
    let mould = 0;
    let steel = 0;
    let cast = 0;
    filteredCostData.forEach((item: any) => {
      if (item.activity_type === "Mould_Prep") mould += item.cost;
      else if (item.activity_type === "Steel_Tied") steel += item.cost;
      else if (item.activity_type === "Casted") cast += item.cost;
    });
    return {
      mouldTotalCost: mould,
      steelTotalCost: steel,
      castTotalCost: cast,
      grandTotal: mould + steel + cast
    };
  }, [filteredCostData]);

  const pieChartData = useMemo(() => {
    return [
      { name: "Mould Prep done", value: mouldTotalCost, color: "#007acc" },
      { name: "Steel Tied done", value: steelTotalCost, color: "#3b82f6" },
      { name: "Concrete Casted", value: castTotalCost, color: "#D9A700" }
    ].filter(d => d.value > 0);
  }, [mouldTotalCost, steelTotalCost, castTotalCost]);

  const handleExportPdf = () => {
    const subconLabel = filterSubcontractor === "all" 
      ? "All Subcontractors" 
      : subcons.find((s: any) => String(s.id) === filterSubcontractor)?.company_name || filterSubcontractor;
      
    const actLabel = filterActivity === "all" 
      ? "All Activities" 
      : filterActivity === "Mould_Prep" 
        ? "Mould Done" 
        : filterActivity === "Steel_Tied" 
          ? "Steel Tied" 
          : "Cast Done";

    const timeLabel = filterTimeRange === "all" 
      ? "All Time" 
      : filterTimeRange === "week" 
        ? "This Week" 
        : filterTimeRange === "month" 
          ? "This Month" 
          : "This Year";

    downloadCostReportPdf({
      subcontractorFilter: subconLabel,
      activityFilter: actLabel,
      timeRangeFilter: timeLabel,
      items: filteredCostData,
      totals: {
        mouldTotalCost,
        steelTotalCost,
        castTotalCost,
        grandTotal
      }
    });
  };

  if (selectedReport === "Cost Reports") {
    return (
      <div>
        <PageHeader 
          title="Cost Analysis Report" 
          actions={
            <div className="flex gap-2">
              <Button onClick={handleExportPdf} variant="outline" size="sm" className="gap-1.5 h-9 text-rose-600 dark:text-rose-400 border-rose-200 dark:border-rose-900 bg-rose-50/30">
                <FileText className="h-3.5 w-3.5" /> Export PDF
              </Button>
              <Button onClick={() => refetch()} variant="outline" size="sm" className="gap-1.5 h-9">
                <RefreshCw className="h-3.5 w-3.5" /> Refresh
              </Button>
              <Button onClick={() => setSelectedReport(null)} variant="outline" size="sm" className="gap-1.5 h-9">
                <ArrowLeft className="h-3.5 w-3.5" /> Back to Library
              </Button>
            </div>
          } 
        />
        
        <div className="p-6 space-y-6">
          {/* Summary Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <StatCard label="Mould Prep Cost" value={fmt(mouldTotalCost)} hint="Paid at ₹150/unit" accent="primary" />
            <StatCard label="Steel Tied Cost" value={fmt(steelTotalCost)} hint="Paid by kg weight" accent="accent" />
            <StatCard label="Concrete Cast Cost" value={fmt(castTotalCost)} hint="Paid by m³ volume" accent="green" />
            <StatCard label="Grand Total Cost" value={fmt(grandTotal)} hint="Consolidated activities" accent="green" />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Detailed Table (Left 2/3) */}
            <div className="lg:col-span-2 space-y-3">
              <div className="border border-border rounded-sm bg-card overflow-hidden">
                <div className="px-4 py-3 border-b border-border flex justify-between items-center bg-muted/20">
                  <div className="font-semibold text-foreground text-sm">Activity Progress Log</div>
                  <div className="text-[10px] text-muted-foreground uppercase tracking-wider mono font-medium">
                    Showing {filteredCostData.length} records
                  </div>
                </div>
                <div className="overflow-x-auto max-h-[50vh] overflow-y-auto">
                  <table className="w-full text-sm text-left">
                    <thead className="bg-muted/30 border-b border-border">
                      <tr className="text-[10px] uppercase tracking-wider mono text-muted-foreground">
                        <th className="px-4 py-2.5">Date</th>
                        <th className="px-4 py-2.5">Subcontractor</th>
                        <th className="px-4 py-2.5">Element ID</th>
                        <th className="px-4 py-2.5">Activity</th>
                        <th className="px-4 py-2.5 text-right">Quantity</th>
                        <th className="px-4 py-2.5 text-right">Cost</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredCostData.length > 0 ? (
                        filteredCostData.map((item: any) => (
                          <tr key={item.id} className="border-b border-border/60 hover:bg-accent/5">
                            <td className="px-4 py-2.5 text-xs mono text-muted-foreground">{item.work_date}</td>
                            <td className="px-4 py-2.5 text-xs font-medium">{item.subcontractor_name}</td>
                            <td className="px-4 py-2.5 text-xs mono font-semibold">{item.element_id}</td>
                            <td className="px-4 py-2.5 text-xs">
                              <span className={cn(
                                "inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold tracking-wide uppercase border",
                                item.activity_type === "Mould_Prep" && "bg-cyan-50/50 text-cyan-700 border-cyan-200/50 dark:bg-cyan-950/20 dark:text-cyan-400 dark:border-cyan-900/30",
                                item.activity_type === "Steel_Tied" && "bg-blue-50 dark:bg-blue-950/30/50 text-blue-700 dark:text-blue-400 border-blue-200/50 dark:bg-blue-950/20 dark:text-blue-400 dark:border-blue-900/30",
                                item.activity_type === "Casted" && "bg-teal-50/50 text-teal-700 border-teal-200/50 dark:bg-teal-950/20 dark:text-teal-400 dark:border-teal-900/30"
                              )}>
                                {item.activity_type === "Mould_Prep" ? "Mould Done" : item.activity_type === "Steel_Tied" ? "Steel Tied" : "Cast Done"}
                              </span>
                            </td>
                            <td className="px-4 py-2.5 text-xs text-right tabular mono">{item.displayQty}</td>
                            <td className="px-4 py-2.5 text-xs text-right tabular font-bold text-foreground">{fmt(item.cost)}</td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground italic">
                            No matching progress records found.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            {/* Filters & PieChart (Right 1/3) */}
            <div className="space-y-4">
              {/* Filters Box */}
              <div className="border border-border rounded-sm bg-card p-4 space-y-4">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground border-b border-border/60 pb-2">
                  <Filter className="h-3.5 w-3.5 text-muted-foreground" /> Filters
                </div>
                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <label className="text-[10px] uppercase tracking-wider mono text-muted-foreground">Subcontractor</label>
                    <Select value={filterSubcontractor} onValueChange={setFilterSubcontractor}>
                      <SelectTrigger className="w-full text-xs h-9">
                        <SelectValue placeholder="All Subcontractors" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Subcontractors</SelectItem>
                        {subcons.map((s: any) => (
                          <SelectItem key={s.id} value={String(s.id)}>{s.company_name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[10px] uppercase tracking-wider mono text-muted-foreground">Activity Type</label>
                    <Select value={filterActivity} onValueChange={setFilterActivity}>
                      <SelectTrigger className="w-full text-xs h-9">
                        <SelectValue placeholder="All Activities" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Activities</SelectItem>
                        <SelectItem value="Mould_Prep">Mould Done</SelectItem>
                        <SelectItem value="Steel_Tied">Steel Tied</SelectItem>
                        <SelectItem value="Casted">Cast Done</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[10px] uppercase tracking-wider mono text-muted-foreground">Time Range</label>
                    <Select value={filterTimeRange} onValueChange={setFilterTimeRange}>
                      <SelectTrigger className="w-full text-xs h-9">
                        <SelectValue placeholder="All Time" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Time</SelectItem>
                        <SelectItem value="week">This Week</SelectItem>
                        <SelectItem value="month">This Month</SelectItem>
                        <SelectItem value="year">This Year</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </div>

              {/* PieChart Distribution */}
              {pieChartData.length > 0 && (
                <div className="border border-border rounded-sm bg-card p-4 text-center">
                  <div className="text-xs font-semibold text-foreground border-b border-border/60 pb-2 text-left">
                    Cost Distribution
                  </div>
                  <div className="h-44 w-full mt-2">
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={pieChartData}
                          cx="50%"
                          cy="50%"
                          innerRadius={35}
                          outerRadius={55}
                          paddingAngle={3}
                          dataKey="value"
                        >
                          {pieChartData.map((entry, index) => (
                            <Cell key={`cell-${index}`} fill={entry.color} />
                          ))}
                        </Pie>
                        <RechartsTooltip formatter={(value) => [fmt(Number(value)), 'Cost']} contentStyle={{ fontSize: '11px' }} />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="flex flex-col gap-2 mt-2 max-w-[200px] mx-auto text-left">
                    {pieChartData.map((entry, index) => (
                      <div key={index} className="flex items-center justify-between text-[11px] text-muted-foreground">
                        <span className="flex items-center gap-1.5">
                          <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: entry.color }} />
                          <span>{entry.name}</span>
                        </span>
                        <span className="font-bold text-foreground tabular">{fmt(entry.value)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (selectedReport === "Consumption Reports") {
    return (
      <div>
        <PageHeader 
          title="Material Consumption Report" 
          actions={
            <div className="flex gap-2">
              <Button onClick={handleExportConsPdf} variant="outline" size="sm" className="gap-1.5 h-9 text-rose-600 dark:text-rose-400 border-rose-200 dark:border-rose-900 bg-rose-50/30">
                <FileText className="h-3.5 w-3.5" /> Export PDF
              </Button>
              <Button onClick={() => refetchCons()} variant="outline" size="sm" className="gap-1.5 h-9">
                <RefreshCw className="h-3.5 w-3.5" /> Refresh
              </Button>
              <Button onClick={() => setSelectedReport(null)} variant="outline" size="sm" className="gap-1.5 h-9">
                <ArrowLeft className="h-3.5 w-3.5" /> Back to Library
              </Button>
            </div>
          } 
        />
        
        <div className="p-6 space-y-6">
          {/* Summary Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <StatCard label="Total Design Elements" value={consumptionTotals.designCount + " Nos"} hint="Across selected type" accent="primary" />
            <StatCard label="Concrete Consumed" value={consumptionTotals.concreteActual.toFixed(1) + " m³"} hint={`Design: ${consumptionTotals.concreteDesign.toFixed(1)} m³`} accent="green" />
            <StatCard label="Steel Consumed" value={(consumptionTotals.steelActual / 1000).toFixed(2) + " MT"} hint={`Design: ${(consumptionTotals.steelDesign / 1000).toFixed(2)} MT`} accent="accent" />
            <StatCard label="Generic Modules Consumed" value={consumptionTotals.genericActual.toLocaleString() + " Nos"} hint={`Design: ${consumptionTotals.genericDesign.toLocaleString()}`} accent="green" />
          </div>

          <div className="border border-border rounded-sm bg-card overflow-hidden">
            <div className="px-4 py-3 border-b border-border flex flex-wrap justify-between items-center bg-muted/20 gap-3">
              <div className="font-semibold text-foreground text-sm">Material Consumption by Element Type</div>
              <div className="flex items-center gap-3">
                <label className="text-[10px] uppercase tracking-wider mono text-muted-foreground whitespace-nowrap">Project Filter</label>
                <Select value={consFilterProject} onValueChange={setConsFilterProject}>
                  <SelectTrigger className="w-56 text-xs h-8 bg-background border-border">
                    <SelectValue placeholder="All Projects" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Projects</SelectItem>
                    {consProjects.map((p: any) => (
                      <SelectItem key={p.id} value={p.project_code}>{p.project_name} ({p.project_code})</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-muted/30 border-b border-border">
                  <tr className="text-[10px] uppercase tracking-wider mono text-muted-foreground">
                    <th className="px-4 py-2.5">Element Type</th>
                    <th className="px-4 py-2.5 text-right">Design Qty</th>
                    <th className="px-4 py-2.5 text-right">Casted Qty</th>
                    <th className="px-4 py-2.5 text-right">Conc Design</th>
                    <th className="px-4 py-2.5 text-right">Conc Consumed</th>
                    <th className="px-4 py-2.5 text-right">Steel Design</th>
                    <th className="px-4 py-2.5 text-right">Steel Consumed</th>
                    <th className="px-4 py-2.5 text-right">Generic Design</th>
                    <th className="px-4 py-2.5 text-right">Generic Consumed</th>
                  </tr>
                </thead>
                <tbody>
                  {consumptionGridData.length > 0 ? (
                    consumptionGridData.map((item) => (
                      <tr key={item.elementType} className="border-b border-border/60 hover:bg-accent/5">
                        <td className="px-4 py-2.5 text-xs font-semibold text-foreground">{item.elementType}</td>
                        <td className="px-4 py-2.5 text-xs text-right tabular mono">{item.designCount} Nos</td>
                        <td className="px-4 py-2.5 text-xs text-right tabular mono font-medium text-amber-600 dark:text-amber-400">{item.castedCount} Nos</td>
                        <td className="px-4 py-2.5 text-xs text-right tabular mono text-muted-foreground">{item.concreteDesign.toFixed(2)} m³</td>
                        <td className="px-4 py-2.5 text-xs text-right tabular mono font-bold text-emerald-600 dark:text-emerald-400">{item.concreteActual.toFixed(2)} m³</td>
                        <td className="px-4 py-2.5 text-xs text-right tabular mono text-muted-foreground">{item.steelDesign.toLocaleString()} kg</td>
                        <td className="px-4 py-2.5 text-xs text-right tabular mono font-bold text-sky-600 dark:text-sky-400">{item.steelActual.toLocaleString()} kg</td>
                        <td className="px-4 py-2.5 text-xs text-right tabular mono text-muted-foreground">{item.genericDesign} Nos</td>
                        <td className="px-4 py-2.5 text-xs text-right tabular mono font-bold text-teal-600 dark:text-teal-400">{item.genericActual} Nos</td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={9} className="px-4 py-8 text-center text-muted-foreground italic">
                        No elements or consumption records found.
                      </td>
                    </tr>
                  )}
                </tbody>
                {consumptionGridData.length > 0 && (
                  <tfoot className="bg-muted/50 border-t border-border font-bold text-foreground">
                    <tr className="text-xs">
                      <td className="px-4 py-2.5 font-bold">TOTALS</td>
                      <td className="px-4 py-2.5 text-right tabular mono">{consumptionTotals.designCount} Nos</td>
                      <td className="px-4 py-2.5 text-right tabular mono text-amber-600 dark:text-amber-400">{consumptionTotals.castedCount} Nos</td>
                      <td className="px-4 py-2.5 text-right tabular mono text-muted-foreground">{consumptionTotals.concreteDesign.toFixed(2)} m³</td>
                      <td className="px-4 py-2.5 text-right tabular mono text-emerald-600 dark:text-emerald-400">{consumptionTotals.concreteActual.toFixed(2)} m³</td>
                      <td className="px-4 py-2.5 text-right tabular mono text-muted-foreground">{consumptionTotals.steelDesign.toLocaleString()} kg</td>
                      <td className="px-4 py-2.5 text-right tabular mono text-sky-600 dark:text-sky-400">{consumptionTotals.steelActual.toLocaleString()} kg</td>
                      <td className="px-4 py-2.5 text-right tabular mono text-muted-foreground">{consumptionTotals.genericDesign} Nos</td>
                      <td className="px-4 py-2.5 text-right tabular mono text-teal-600 dark:text-teal-400">{consumptionTotals.genericActual} Nos</td>
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (selectedReport !== null) {
    return (
      <div>
        <PageHeader 
          title={selectedReport} 
          actions={
            <Button onClick={() => setSelectedReport(null)} variant="outline" size="sm" className="gap-2 h-9">
              <ArrowLeft className="h-4 w-4" /> Back to Library
            </Button>
          } 
        />
        <div className="p-6 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <StatCard label="Total Records" value="128" />
            <StatCard label="Last Updated" value="Today, 10:14 AM" />
            <StatCard label="Execution Status" value="Sync Complete" accent="green" />
          </div>
          
          <div className="border border-border bg-card rounded-sm p-8 text-center max-w-xl mx-auto space-y-4 my-8">
            <FileBarChart className="h-12 w-12 text-muted-foreground mx-auto" />
            <h3 className="text-lg font-bold">Standard PDF / Excel Report Export</h3>
            <p className="text-sm text-muted-foreground">
              This report compiles data from ERP tables. You can download the report in either XLSX spreadsheet or PDF format directly.
            </p>
            <div className="flex gap-3 justify-center pt-2">
              <Button className="gap-2"><Download className="h-4 w-4"/> Download Excel (XLSX)</Button>
              <Button variant="outline" className="gap-2"><FileText className="h-4 w-4"/> Export PDF Document</Button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div>
      <PageHeader title="Reports Library" actions={null as any} />
      <div className="p-6 grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
        {reports.map(r=>(
          <div 
            key={r} 
            onClick={() => {
              console.log("[Reports Page] Card Clicked:", r);
              setSelectedReport(r);
            }}
            className="border border-border bg-card rounded-sm p-4 hover:border-primary/60 transition-colors group cursor-pointer"
          >
            <div className="flex items-start justify-between">
              <div className="h-9 w-9 grid place-items-center rounded-sm bg-primary/10 text-primary">
                <FileBarChart className="h-4 w-4"/>
              </div>
              <div 
                className="opacity-0 group-hover:opacity-100 flex gap-1.5 transition-opacity"
                onClick={(e) => e.stopPropagation()}
              >
                <button className="h-7 px-2 rounded-sm border border-border bg-background text-[10px] mono uppercase tracking-wider flex items-center gap-1"><Download className="h-3 w-3"/>XLS</button>
                <button className="h-7 px-2 rounded-sm border border-border bg-background text-[10px] mono uppercase tracking-wider flex items-center gap-1"><FileText className="h-3 w-3"/>PDF</button>
              </div>
            </div>
            <div className="mt-3 display text-base">{r}</div>
            <div className="mt-1 text-xs text-muted-foreground mono">Filter · Drill-down · Export</div>
          </div>
        ))}
      </div>
    </div>
  );
}
