import { createFileRoute } from "@tanstack/react-router";
import { PageHeader, StatCard } from "@/components/PageHeader";
import { useState, useMemo } from "react";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { HoverCard, HoverCardTrigger, HoverCardContent } from "@/components/ui/hover-card";
import { Button } from "@/components/ui/button";
import { calculateElementCost, DEFAULT_RATES, fetchDynamicRates, getRatesAsOf } from "@/utils/costingCalculator";
import { AlertCircle, Settings, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { sanitizeElementSteelMatValues } from "@/lib/inventory-service";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export const Route = createFileRoute("/costing")({
  head: () => ({ meta: [{ title: "Costing · Precast ERP" }] }),
  component: Page,
});

function formatINR(value: number): string {
  return "₹" + value.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function Page() {
  const [selectedProject, setSelectedProject] = useState<string>("");
  const [searchTerm, setSearchTerm] = useState("");
  const [mixFilter, setMixFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [zoneFilter, setZoneFilter] = useState("all");
  const [floorFilter, setFloorFilter] = useState("all");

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

  // Fetch all projects
  const { data: projects = [] } = useQuery({
    queryKey: ["project_master"],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("project_master").select("*").order("created_at", { ascending: false });
      if (error) throw error;
      return data || [];
    }
  });

  // Fetch elements based on selected project
  const { data: rawElements = [] } = useQuery({
    queryKey: ["project_elements_costing", selectedProject],
    queryFn: async () => {
      if (!selectedProject) return [];
      const { data, error } = await supabase
        .from("project_elements" as any)
        .select("*")
        .eq("project_code", selectedProject);
      if (error) throw error;
      return data || [];
    },
    enabled: !!selectedProject,
  });

  const { data: dprs = [] } = useQuery({
    queryKey: ["costing_dprs", selectedProject],
    queryFn: async () => {
      if (!selectedProject) return [];
      const { data, error } = await supabase
        .from("daily_progress_reports" as any)
        .select("*")
        .eq("project_code", selectedProject)
        .eq("status", "Approved");
      if (error) {
        console.warn("Error fetching DPRs:", error);
        return [];
      }
      return data || [];
    },
    enabled: !!selectedProject,
  });

  // Fetch Project Rate Analysis & Revisions
  const { data: projectRateAnalysisList = [] } = useQuery({
    queryKey: ["all_project_rate_analysis_costing"],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("project_rate_analysis").select("*");
      if (error) return [];
      return data || [];
    }
  });

  const { data: projectRateRevisionsList = [] } = useQuery({
    queryKey: ["all_project_rate_revisions_costing"],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("project_rate_revisions").select("*");
      if (error) return [];
      return data || [];
    }
  });

  const { data: salesQuotesList = [] } = useQuery({
    queryKey: ["all_sales_quotes_costing"],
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
            try { meta = JSON.parse(q.notes); } catch {}
          }
          return { ...q, meta };
        });
      } catch {
        return [];
      }
    }
  });

  const getTenderEstimateRatesForElement = (item: any, elementRates: any) => {
    const projCode = item.project_code || selectedProject || "";
    const cleanProjCode = projCode.replace(/_detached$/, "").trim();
    const proj = projects.find((p: any) => p.project_code === projCode || p.id === item.project_id);
    const projId = proj?.id || item.project_id;

    let revisionRows = (projectRateRevisionsList as any[]).filter((r: any) => 
      (projId && r.project_id === projId) || 
      (projCode && r.project_code === projCode)
    );

    let projectRows = (projectRateAnalysisList as any[]).filter((r: any) => 
      (projId && r.project_id === projId) || 
      (projCode && r.project_code === projCode)
    );

    const elTypeStr = (item.type || "").trim().toUpperCase();
    const elSubTypeStr = (item.sub_type || "").trim().toUpperCase();
    const elMarkStr = (item.mark || "").trim().toUpperCase();

    const isRowMatch = (rowName: string) => {
      const rName = (rowName || "").trim().toUpperCase();
      if (!rName) return false;
      if (rName === elTypeStr || rName === elSubTypeStr || rName === elMarkStr) return true;
      if (elTypeStr && (rName.includes(elTypeStr) || elTypeStr.includes(rName))) return true;
      if (elSubTypeStr && (rName.includes(elSubTypeStr) || elSubTypeStr.includes(rName))) return true;
      
      if ((elTypeStr.includes("WALL") || elSubTypeStr.includes("WALL") || elMarkStr.startsWith("PW-") || elMarkStr.startsWith("CW-")) && rName.includes("WALL")) return true;
      if ((elTypeStr.includes("SLAB") || elSubTypeStr.includes("SLAB") || elMarkStr.startsWith("S-") || elMarkStr.startsWith("SS-")) && rName.includes("SLAB")) return true;
      if ((elTypeStr.includes("BEAM") || elSubTypeStr.includes("BEAM") || elMarkStr.startsWith("B-")) && rName.includes("BEAM")) return true;
      if ((elTypeStr.includes("COLUMN") || elSubTypeStr.includes("COLUMN") || elMarkStr.startsWith("C-")) && rName.includes("COLUMN")) return true;
      if ((elTypeStr.includes("HCS") || elSubTypeStr.includes("HCS") || elMarkStr.startsWith("HCS-")) && rName.includes("HCS")) return true;
      if ((elTypeStr.includes("STAIR") || elSubTypeStr.includes("STAIR") || elMarkStr.startsWith("ST-")) && rName.includes("STAIR")) return true;
      if ((elTypeStr.includes("FOOTING") || elSubTypeStr.includes("FOOTING") || elMarkStr.startsWith("F-")) && rName.includes("FOOTING")) return true;
      return false;
    };

    let concreteRate: number | undefined;
    let steelRate: number | undefined;

    const matchedRevision = revisionRows.find((r: any) => isRowMatch(r.element_name || r.name || r.revisionName));
    if (matchedRevision) {
      if (matchedRevision.concrete_revised && Number(matchedRevision.concrete_revised) > 0) concreteRate = Number(matchedRevision.concrete_revised);
      else if (matchedRevision.concreteRate && Number(matchedRevision.concreteRate) > 0) concreteRate = Number(matchedRevision.concreteRate);

      if (matchedRevision.steel_revised && Number(matchedRevision.steel_revised) > 0) steelRate = Number(matchedRevision.steel_revised);
      else if (matchedRevision.steelRatePerTn && Number(matchedRevision.steelRatePerTn) > 0) steelRate = Number(matchedRevision.steelRatePerTn) / 1000;
      else if (matchedRevision.steelRate && Number(matchedRevision.steelRate) > 0) steelRate = Number(matchedRevision.steelRate) > 1000 ? Number(matchedRevision.steelRate) / 1000 : Number(matchedRevision.steelRate);
    }

    const matchedRow = projectRows.find((r: any) => isRowMatch(r.element_name));
    if (matchedRow) {
      if (!concreteRate && matchedRow.concrete_revised && Number(matchedRow.concrete_revised) > 0) concreteRate = Number(matchedRow.concrete_revised);
      if (!concreteRate && matchedRow.concrete && Number(matchedRow.concrete) > 0) concreteRate = Number(matchedRow.concrete);

      if (!steelRate && matchedRow.steel_revised && Number(matchedRow.steel_revised) > 0) steelRate = Number(matchedRow.steel_revised);
      if (!steelRate && matchedRow.steel && Number(matchedRow.steel) > 0) steelRate = Number(matchedRow.steel);
    }

    // Check Linked Sales Quote for project PO rates
    const linkedQuote = (salesQuotesList as any[]).find((q: any) => {
      const pCode = (cleanProjCode || "").toLowerCase().trim();
      const pName = (proj?.project_name || "").toLowerCase().trim();
      const qRef = (q.converted_ref_no || "").toLowerCase().trim();
      const qProj = (q.project_code || "").toLowerCase().trim();
      const qCust = (q.customer_name || q.meta?.customer_name || "").toLowerCase().trim();
      const qProd = (q.product_name || q.meta?.product_name || q.meta?.project_title || "").toLowerCase().trim();
      const qNo = (q.quote_no || "").toLowerCase().trim();

      if (qRef && pCode && (qRef === pCode || pCode.includes(qRef))) return true;
      if (qProj && pCode && (qProj === pCode || pCode.includes(qProj))) return true;
      if (qNo && pName && pName.includes(qNo)) return true;
      if (qCust && pName && pName.includes(qCust)) {
        if (qProd && pName.includes(qProd.split(/\s+/)[0])) return true;
        return true;
      }
      return false;
    });

    if (linkedQuote) {
      const qtb = linkedQuote.table_rate_breakdown || linkedQuote.meta?.table_rate_breakdown;
      const qConc = Number(qtb?.concreteRate || linkedQuote.concrete_rate_per_m3 || linkedQuote.meta?.concrete_rate_per_m3);
      if (!concreteRate && qConc > 0) concreteRate = qConc;

      const qSteelTn = Number(linkedQuote.meta?.raw_rates?.steelRatePerTn || (qtb?.steelRate ? qtb.steelRate * 1000 : 0));
      const qSteelKg = qSteelTn > 0 ? qSteelTn / 1000 : Number(qtb?.steelRate || linkedQuote.meta?.table_rate_breakdown?.steelRate);
      if (!steelRate && qSteelKg > 0) steelRate = qSteelKg;
    }

    if (steelRate && steelRate > 1000) steelRate = steelRate / 1000;

    const mixGrade = (typeof item.mould_data === 'string' ? JSON.parse(item.mould_data) : (item.mould_data || {}))?.info?.mixDesign || item.grade || "M40";
    const defaultConc = elementRates.mixRates[mixGrade] || 4538;
    const defaultSteel = (elementRates.steelBasicPerTonne || 55000) / 1000;

    return {
      concreteRate: concreteRate || defaultConc,
      steelRate: steelRate || defaultSteel,
    };
  };

  const processedElements = useMemo(() => {
    return rawElements.map((item: any) => {
      const mouldData = typeof item.mould_data === 'string' ? JSON.parse(item.mould_data) : (item.mould_data || {});
      const steelData = typeof item.steel_data === 'string' ? JSON.parse(item.steel_data) : (item.steel_data || {});
      
      const mixGrade = mouldData?.info?.mixDesign || "M40";
      const isHCS = item.type === "HCS" || item.sub_type === "HCS";
      const volumeStr = mouldData?.paramValues?.volume;
      const volume = volumeStr ? Number(volumeStr) : 0;
      
      let steelDensity = 0;
      let strandDensity = 0;
      let totalSteelKg = 0;
      let totalStrandKg = 0;

      if (volume > 0 && steelData?.matValues) {
        const mv = sanitizeElementSteelMatValues(steelData.matValues, steelData, item);
        const steelKeys = ["steel_06", "steel_08", "steel_10", "steel_12", "steel_16", "steel_20", "steel_25", "steel_32"];
        for (const k of steelKeys) {
            if (mv[k]) totalSteelKg += (Number(mv[k]) * 1000);
        }
        if (mv["welded_mesh_tmt"]) totalSteelKg += Number(mv["welded_mesh_tmt"]);

        const strandKeys = ["3mm_3ply_wire", "strands_12_9", "strands_15_2", "strands_9_5"];
        for (const k of strandKeys) {
            if (mv[k]) totalStrandKg += (Number(mv[k]) * 1000);
        }

        steelDensity = volume > 0 ? totalSteelKg / volume : 0;
        strandDensity = volume > 0 ? totalStrandKg / volume : 0;
      }

      const elementDate = item.casted_date || item.created_at;
      const elementRates = getRatesAsOf(rateHistory, elementDate);

      const costInput = { mixGrade, volume, steelDensity, strandDensity, isHCS };
      const result = calculateElementCost(costInput, elementRates);

      let actualVolume = null;
      let actualSteelKg = null;
      let actualCost = null;
      let netProfit = null;
      let actualDetails: any = null;

      const s = (item.status || "").trim().toLowerCase();
      if (["casted", "verified", "erected", "dispatched", "cast"].includes(s)) {
        actualVolume = Number(mouldData?.actuals?.Concrete || 0);
        actualSteelKg = Number(mouldData?.actuals?.Reinforcement || 0) * 1000;
        
        const tenderRates = getTenderEstimateRatesForElement(item, elementRates);
        const actConcRate = mouldData?.costing_rates?.concreteRate ?? tenderRates.concreteRate;
        const actSteelRate = mouldData?.costing_rates?.steelRate ?? tenderRates.steelRate;
        const actMouldLab = mouldData?.costing_rates?.mouldLab ?? 350;
        const actSteelLab = mouldData?.costing_rates?.steelLab ?? 5;
        const actConcLab = mouldData?.costing_rates?.concLab ?? 150;

        const nsDprs = dprs.filter((d: any) => d.element_id === item.mark && d.activity_type?.startsWith("Non_Standard"));
        const nsCost = nsDprs.reduce((acc: number, d: any) => acc + (Number(d.quantity) || 0), 0);

        const actualConcreteCost = actualVolume * actConcRate;
        const actualSteelCost = actualSteelKg * actSteelRate;
        
        // Mould labour is only applied if some actual production occurred
        const actMouldLabTotal = (actualVolume > 0 || actualSteelKg > 0) ? actMouldLab : 0;
        const steelLabTotal = actualSteelKg * actSteelLab;
        const concLabTotal = actualVolume * actConcLab;
        const actualLabourCost = actMouldLabTotal + steelLabTotal + concLabTotal;

        actualCost = actualConcreteCost + actualSteelCost + actualLabourCost + nsCost;
        if (result) {
          netProfit = result.totalBasicCost - actualCost;
        }

        actualDetails = {
          actConcRate,
          actSteelRate,
          actMouldLab,
          actSteelLab,
          actConcLab,
          actualConcreteCost,
          actualSteelCost,
          actMouldLabTotal,
          steelLabTotal,
          concLabTotal,
          actualLabourCost,
          nsCost,
          nsDprsCount: nsDprs.length,
        };
      }

      return { 
        ...costInput,
        totalSteelKg,
        totalStrandKg,
        el: item.mark || "Unknown",
        type: item.type || "Unknown",
        zone: item.zone || "Unknown",
        floor: item.floor || "Unknown",
        status: item.status || "Planned",
        actualVolume,
        actualSteelKg,
        actualCost,
        actualDetails,
        netProfit,
        result 
      };
    });
  }, [rawElements, rateHistory, dprs]);

  const uniqueMixGrades = useMemo(() => {
    return Array.from(new Set(processedElements.map(e => e.mixGrade as string))).sort();
  }, [processedElements]);

  const uniqueTypes = useMemo(() => {
    return Array.from(new Set(processedElements.map(e => e.type as string))).sort();
  }, [processedElements]);

  const uniqueZones = useMemo(() => {
    return Array.from(new Set(processedElements.map(e => e.zone as string).filter(z => z && z !== "Unknown"))).sort();
  }, [processedElements]);

  const uniqueFloors = useMemo(() => {
    return Array.from(new Set(processedElements.map(e => e.floor as string).filter(f => f && f !== "Unknown"))).sort();
  }, [processedElements]);

  const validElements = processedElements.filter(e => {
    if (!e.result) return false;
    if (searchTerm && !e.el.toLowerCase().includes(searchTerm.toLowerCase())) return false;
    if (mixFilter !== "all" && e.mixGrade !== mixFilter) return false;
    if (typeFilter !== "all" && e.type !== typeFilter) return false;
    if (zoneFilter !== "all" && e.zone !== zoneFilter) return false;
    if (floorFilter !== "all" && e.floor !== floorFilter) return false;
    return true;
  });

  const totalElements = validElements.length;
  const totalVolume = validElements.reduce((s, e) => s + e.volume, 0);
  const totalBasicCost = validElements.reduce((s, e) => s + e.result!.totalBasicCost, 0);
  const displayedGrandTotal = totalBasicCost;

  const castedElements = useMemo(() => {
    return validElements.filter(e => {
      const s = (e.status || "").trim().toLowerCase();
      return ["casted", "verified", "erected", "dispatched", "cast"].includes(s);
    });
  }, [validElements]);

  const notCastedElements = useMemo(() => {
    return validElements.filter(e => {
      const s = (e.status || "").trim().toLowerCase();
      return !["casted", "verified", "erected", "dispatched", "cast"].includes(s);
    });
  }, [validElements]);

  const castedBasicCost = castedElements.reduce((s, e) => s + e.result!.totalBasicCost, 0);
  const castedDisplayedCost = castedBasicCost;
  const castedCount = castedElements.length;

  const notCastedBasicCost = notCastedElements.reduce((s, e) => s + e.result!.totalBasicCost, 0);
  const notCastedDisplayedCost = notCastedBasicCost;
  const notCastedCount = notCastedElements.length;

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
  const displayTenderValue = (activeProj?.tender_amount && Number(activeProj.tender_amount) > 0) ? Number(activeProj.tender_amount) : boqTenderValue;

  const tableTotals = useMemo(() => {
    let tVol = 0;
    let aVol = 0;
    let tSteel = 0;
    let aSteel = 0;
    let tBasic = 0;
    let aCost = 0;
    let tProfit = 0;

    validElements.forEach(e => {
      if (!e.result) return;
      tVol += e.volume;
      if (e.actualVolume !== null) aVol += e.actualVolume;
      tSteel += e.totalSteelKg;
      if (e.actualSteelKg !== null) aSteel += e.actualSteelKg;
      
      tBasic += e.result.totalBasicCost;
      if (e.actualCost !== null) {
        aCost += e.actualCost;
        tProfit += (e.netProfit || 0);
      }
    });

    return { tVol, aVol, tSteel, aSteel, tBasic, aCost, tProfit };
  }, [validElements]);

  return (
    <div>
      <PageHeader 
        title="Costing Control" 
        actions={
          <div className="flex items-center space-x-3">
            <div className="w-[200px]">
              <Select value={selectedProject} onValueChange={setSelectedProject}>
                <SelectTrigger className="bg-background"><SelectValue placeholder="Select a project" /></SelectTrigger>
                <SelectContent>
                  {projects.map((p: any) => (
                    <SelectItem key={p.id} value={p.project_code}>{p.project_name} ({p.project_code})</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            
            <Button variant="outline" size="sm" className="shadow-sm" onClick={() => window.location.href = '/masters/rates'}>
              <Settings className="w-4 h-4 mr-2" />
              Manage Rates
            </Button>
          </div>
        }
      />
      <div className="p-6 space-y-5">
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-3 lg:grid-cols-3 xl:grid-cols-6 gap-3">
          <StatCard label="Tender Contract Value" value={formatINR(displayTenderValue)} accent="primary" />
          <StatCard label="Total Elements" value={totalElements.toString()} />
          <StatCard label="Total Volume / Actual" value={`${tableTotals.tVol.toFixed(2)} / ${tableTotals.aVol > 0 ? tableTotals.aVol.toFixed(2) : "—"} CUM`} />
          <StatCard label="Tendered Total Basic" value={formatINR(totalBasicCost)} />
          <StatCard 
            label="Casted Element Cost" 
            value={formatINR(tableTotals.aCost)} 
            hint={`${castedCount} elements casted`}
            accent="green"
          />
          <StatCard 
            label="Pending Element Cost" 
            value={formatINR(totalBasicCost - tableTotals.aCost)} 
            hint={`${notCastedCount} elements pending`}
            accent="accent"
          />
        </div>

        <div className="flex flex-wrap items-center gap-4 bg-card border border-border p-3 rounded-sm shadow-sm">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input 
              placeholder="Search by Element Mark..." 
              className="pl-9 h-9" 
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
            />
          </div>
          <div className="flex-1 min-w-[150px]">
            <Select value={zoneFilter} onValueChange={setZoneFilter}>
              <SelectTrigger className="h-9"><SelectValue placeholder="All Zones" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Zones</SelectItem>
                {uniqueZones.map((z: string) => (
                  <SelectItem key={z} value={z}>{z}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex-1 min-w-[150px]">
            <Select value={floorFilter} onValueChange={setFloorFilter}>
              <SelectTrigger className="h-9"><SelectValue placeholder="All Floors" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Floors</SelectItem>
                {uniqueFloors.map((f: string) => (
                  <SelectItem key={f} value={f}>{f}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex-1 min-w-[150px]">
            <Select value={typeFilter} onValueChange={setTypeFilter}>
              <SelectTrigger className="h-9"><SelectValue placeholder="All Element Types" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Element Types</SelectItem>
                {uniqueTypes.map((t: string) => (
                  <SelectItem key={t} value={t}>{t}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex-1 min-w-[150px]">
            <Select value={mixFilter} onValueChange={setMixFilter}>
              <SelectTrigger className="h-9"><SelectValue placeholder="All Mix Grades" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Mix Grades</SelectItem>
                {uniqueMixGrades.map((g: string) => (
                  <SelectItem key={g} value={g}>{g}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="border border-border rounded-sm bg-card overflow-x-auto overflow-y-auto max-h-[65vh]">
          <table className="w-full text-sm relative">
            <thead className="bg-muted/95 backdrop-blur-sm border-b border-border sticky top-0 z-10 shadow-sm">
              <tr className="text-[10px] uppercase tracking-wider mono text-muted-foreground">
                <th className="text-left px-4 py-2.5 whitespace-nowrap border-r border-border">Element</th>
                <th className="text-left px-4 py-2.5 whitespace-nowrap border-r border-border">Mix Grade</th>
                <th className="text-center px-4 py-2.5 whitespace-nowrap border-r border-border">
                  <div className="border-b border-border pb-1 mb-1">Volume (CUM)</div>
                  <div className="flex justify-center gap-6 px-2"><span className="w-16 text-center">Tender</span><span className="w-16 text-center">Actual</span></div>
                </th>
                <th className="text-center px-4 py-2.5 whitespace-nowrap border-r border-border">
                  <div className="border-b border-border pb-1 mb-1">Steel (kg)</div>
                  <div className="flex justify-center gap-6 px-2"><span className="w-16 text-center">Tender</span><span className="w-16 text-center">Actual</span></div>
                </th>
                <th className="text-right px-4 py-2.5 whitespace-nowrap border-r border-border">Tendered<br/>Basic/CUM</th>
                <th className="text-right px-4 py-2.5 whitespace-nowrap border-r border-border">Tendered<br/>Total Basic</th>
                <th className="text-right px-4 py-2.5 whitespace-nowrap border-r border-border">Actual<br/>Cost</th>
                <th className="text-right px-4 py-2.5 whitespace-nowrap">Net<br/>Profit</th>
              </tr>
            </thead>
            <tbody>
              {validElements.length === 0 && processedElements.length > 0 && (
                <tr><td colSpan={8} className="px-4 py-8 text-center text-muted-foreground">No elements match your filters.</td></tr>
              )}
              {processedElements.length === 0 && (
                <tr><td colSpan={8} className="px-4 py-8 text-center text-muted-foreground">{selectedProject ? "No elements found for this project." : "Please select a project to view element costing."}</td></tr>
              )}
              {validElements.map((e) => {
                if (!e.result) {
                  return (
                    <tr key={e.el} className="border-b border-border/60 bg-red-50 dark:bg-red-950/30/50">
                      <td className="px-4 py-2.5 mono text-red-600 dark:text-red-400 font-medium border-r border-border">{e.el}</td>
                      <td className="text-left px-4 font-medium text-red-600 dark:text-red-400 border-r border-border">{e.mixGrade}</td>
                      <td className="text-center px-4 tabular border-r border-border">
                        <div className="flex justify-center gap-6 px-2 text-red-600 dark:text-red-400">
                          <span className="w-16 text-center">{e.volume.toFixed(2)}</span>
                          <span className="w-16 text-center">{e.actualVolume !== null ? e.actualVolume.toFixed(2) : "—"}</span>
                        </div>
                      </td>
                      <td className="text-center px-4 tabular border-r border-border">
                        <div className="flex justify-center gap-6 px-2 text-red-600 dark:text-red-400">
                          <span className="w-16 text-center">{e.totalSteelKg.toFixed(3)}</span>
                          <span className="w-16 text-center">{e.actualSteelKg !== null ? e.actualSteelKg.toFixed(3) : "—"}</span>
                        </div>
                      </td>
                      <td colSpan={4} className="text-left px-4 text-red-500 dark:text-red-400 font-medium text-xs">
                        <div className="flex items-center gap-1.5"><AlertCircle className="w-3.5 h-3.5" /> Mix rate not configured for {e.mixGrade}</div>
                      </td>
                    </tr>
                  );
                }
                
                const res = e.result;
                const steelRate = e.totalSteelKg > 0 ? (res.steelCostPerCum * e.volume) / e.totalSteelKg : 0;
                const strandRate = e.totalStrandKg > 0 ? (res.strandCostPerCum * e.volume) / e.totalStrandKg : 0;

                return (
                  <tr key={e.el} className="border-b border-border/60 hover:bg-accent/5">
                    <td className="px-4 py-2.5 mono text-primary border-r border-border">
                      <HoverCard>
                        <HoverCardTrigger className="cursor-help underline decoration-dashed underline-offset-4">{e.el}</HoverCardTrigger>
                        <HoverCardContent className="w-[420px] p-4 text-xs font-mono tracking-tight" align="start">
                          <div className="font-bold text-xs uppercase text-primary mb-2 pb-1 border-b border-border flex justify-between items-center">
                            <span>Tender Cost Calculation</span>
                            <span className="text-[10px] text-muted-foreground font-normal">{e.mixGrade}</span>
                          </div>
                          <div className="space-y-1 mb-3">
                            <div className="flex justify-between items-center">
                              <span>Concrete ({e.mixGrade})</span>
                              <span className="text-muted-foreground">{e.volume.toFixed(2)} CUM × {formatINR(res.concreteCostPerCum)} = <span className="text-foreground font-medium">{formatINR(res.concreteCostPerCum * e.volume)}</span></span>
                            </div>
                            <div className="flex justify-between items-center">
                              <span>Steel</span>
                              <span className="text-muted-foreground">{e.totalSteelKg.toFixed(1)} kg × {formatINR(steelRate)} = <span className="text-foreground font-medium">{formatINR(res.steelCostPerCum * e.volume)}</span></span>
                            </div>
                            {e.totalStrandKg > 0 && (
                              <div className="flex justify-between items-center">
                                <span>Strands</span>
                                <span className="text-muted-foreground">{e.totalStrandKg.toFixed(1)} kg × {formatINR(strandRate)} = <span className="text-foreground font-medium">{formatINR(res.strandCostPerCum * e.volume)}</span></span>
                              </div>
                            )}
                            <div className="flex justify-between items-center">
                              <span>Labour{e.isHCS ? ' (HCS)' : ''}</span>
                              <span className="text-muted-foreground">{e.volume.toFixed(2)} CUM × {formatINR(res.labourPerCum)} = <span className="text-foreground font-medium">{formatINR(res.labourPerCum * e.volume)}</span></span>
                            </div>
                            <div className="flex justify-between items-center">
                              <span>Machineries</span>
                              <span className="text-muted-foreground">{e.volume.toFixed(2)} CUM × {formatINR(res.machineriesPerCum)} = <span className="text-foreground font-medium">{formatINR(res.machineriesPerCum * e.volume)}</span></span>
                            </div>
                            <div className="flex justify-between items-center">
                              <span>Consumables</span>
                              <span className="text-muted-foreground">{e.volume.toFixed(2)} CUM × {formatINR(res.consumablesPerCum)} = <span className="text-foreground font-medium">{formatINR(res.consumablesPerCum * e.volume)}</span></span>
                            </div>
                            <div className="border-t border-solid border-slate-300 dark:border-slate-700 pt-1.5 flex justify-between font-bold text-primary">
                              <span>Tendered Total</span><span>{formatINR(res.totalBasicCost)}</span>
                            </div>
                          </div>

                          {e.actualCost !== null && e.actualDetails && (
                            <div className="border-t border-dashed border-slate-300 dark:border-slate-700 pt-2 space-y-1">
                              <div className="font-bold text-xs uppercase text-indigo-600 dark:text-indigo-400 mb-1 pb-0.5 flex justify-between items-center">
                                <span>Actual Cost Done Detail</span>
                                <span className="text-[10px] text-muted-foreground font-normal">{e.status}</span>
                              </div>
                              <div className="flex justify-between items-center">
                                <span>Actual Concrete</span>
                                <span className="text-muted-foreground">{(e.actualVolume || 0).toFixed(2)} CUM × {formatINR(e.actualDetails.actConcRate)} = <span className="text-foreground font-medium">{formatINR(e.actualDetails.actualConcreteCost)}</span></span>
                              </div>
                              <div className="flex justify-between items-center">
                                <span>Actual Steel</span>
                                <span className="text-muted-foreground">{(e.actualSteelKg || 0).toFixed(1)} kg × {formatINR(e.actualDetails.actSteelRate)} = <span className="text-foreground font-medium">{formatINR(e.actualDetails.actualSteelCost)}</span></span>
                              </div>
                              <div className="flex justify-between items-center">
                                <span>Actual Labour</span>
                                <span className="text-muted-foreground">Mould {formatINR(e.actualDetails.actMouldLabTotal)} + Steel {formatINR(e.actualDetails.steelLabTotal)} + Conc {formatINR(e.actualDetails.concLabTotal)} = <span className="text-foreground font-medium">{formatINR(e.actualDetails.actualLabourCost)}</span></span>
                              </div>
                              {e.actualDetails.nsCost > 0 && (
                                <div className="flex justify-between items-center text-amber-600 dark:text-amber-400">
                                  <span>Non-Standard DPR Costs</span>
                                  <span className="font-medium">{formatINR(e.actualDetails.nsCost)}</span>
                                </div>
                              )}
                              <div className="border-t border-solid border-slate-300 dark:border-slate-700 pt-1.5 flex justify-between font-bold text-indigo-600 dark:text-indigo-400">
                                <span>Actual Total Cost</span><span>{formatINR(e.actualCost)}</span>
                              </div>
                              <div className={`flex justify-between font-bold pt-0.5 ${e.netProfit !== null && e.netProfit >= 0 ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400"}`}>
                                <span>Net Profit</span><span>{e.netProfit !== null ? formatINR(e.netProfit) : "—"}</span>
                              </div>
                            </div>
                          )}
                        </HoverCardContent>
                      </HoverCard>
                    </td>
                    <td className="text-left px-4 font-medium text-slate-700 dark:text-slate-300 border-r border-border">{e.mixGrade}</td>
                    <td className="text-center px-4 tabular border-r border-border">
                      <div className="flex justify-center gap-6 px-2">
                        <span className="w-16 text-center">{e.volume.toFixed(2)}</span>
                        <span className="w-16 text-center font-semibold text-slate-700 dark:text-slate-300">{e.actualVolume !== null ? e.actualVolume.toFixed(2) : "—"}</span>
                      </div>
                    </td>
                    <td className="text-center px-4 tabular border-r border-border">
                      <div className="flex justify-center gap-6 px-2">
                        <span className="w-16 text-center">{e.totalSteelKg.toFixed(3)}</span>
                        <span className="w-16 text-center font-semibold text-slate-700 dark:text-slate-300">{e.actualSteelKg !== null ? e.actualSteelKg.toFixed(3) : "—"}</span>
                      </div>
                    </td>
                    <td className="text-right px-4 tabular text-muted-foreground border-r border-border">{formatINR(res.basicCostPerCum)}</td>
                    <td className="text-right px-4 tabular font-semibold text-slate-800 dark:text-slate-200 border-r border-border">{formatINR(res.totalBasicCost)}</td>
                    <td className="text-right px-4 tabular font-bold text-indigo-600 dark:text-indigo-400 border-r border-border">
                      {e.actualCost !== null && e.actualDetails ? (
                        <HoverCard>
                          <HoverCardTrigger className="cursor-help underline decoration-dashed underline-offset-4">
                            {formatINR(e.actualCost)}
                          </HoverCardTrigger>
                          <HoverCardContent className="w-[380px] p-3 text-xs font-mono tracking-tight" align="end">
                            <div className="font-bold uppercase text-indigo-600 dark:text-indigo-400 mb-2 pb-1 border-b border-border flex justify-between items-center">
                              <span>Actual Cost Done Breakdown</span>
                              <span className="text-[10px] text-muted-foreground font-normal">{e.el} ({e.status})</span>
                            </div>
                            <div className="space-y-1.5">
                              <div className="flex justify-between items-center">
                                <span>Actual Concrete</span>
                                <span className="text-muted-foreground">{(e.actualVolume || 0).toFixed(2)} CUM × {formatINR(e.actualDetails.actConcRate)} = <span className="text-foreground font-medium">{formatINR(e.actualDetails.actualConcreteCost)}</span></span>
                              </div>
                              <div className="flex justify-between items-center">
                                <span>Actual Steel</span>
                                <span className="text-muted-foreground">{(e.actualSteelKg || 0).toFixed(1)} kg × {formatINR(e.actualDetails.actSteelRate)} = <span className="text-foreground font-medium">{formatINR(e.actualDetails.actualSteelCost)}</span></span>
                              </div>
                              <div className="flex justify-between items-center">
                                <span>Mould Labour</span>
                                <span className="text-foreground font-medium">{formatINR(e.actualDetails.actMouldLabTotal)}</span>
                              </div>
                              <div className="flex justify-between items-center">
                                <span>Steel Labour</span>
                                <span className="text-muted-foreground">{(e.actualSteelKg || 0).toFixed(1)} kg × {formatINR(e.actualDetails.actSteelLab)} = <span className="text-foreground font-medium">{formatINR(e.actualDetails.steelLabTotal)}</span></span>
                              </div>
                              <div className="flex justify-between items-center">
                                <span>Concrete Labour</span>
                                <span className="text-muted-foreground">{(e.actualVolume || 0).toFixed(2)} CUM × {formatINR(e.actualDetails.actConcLab)} = <span className="text-foreground font-medium">{formatINR(e.actualDetails.concLabTotal)}</span></span>
                              </div>
                              {e.actualDetails.nsCost > 0 && (
                                <div className="flex justify-between items-center text-amber-600 dark:text-amber-400">
                                  <span>Non-Standard DPR Costs ({e.actualDetails.nsDprsCount} DPRs)</span>
                                  <span className="font-medium">{formatINR(e.actualDetails.nsCost)}</span>
                                </div>
                              )}
                              <div className="border-t border-solid border-slate-300 dark:border-slate-700 pt-1.5 flex justify-between font-bold text-indigo-600 dark:text-indigo-400">
                                <span>Total Actual Cost</span>
                                <span>{formatINR(e.actualCost)}</span>
                              </div>
                            </div>
                          </HoverCardContent>
                        </HoverCard>
                      ) : (
                        <span>—</span>
                      )}
                    </td>
                    <td className={`text-right px-4 tabular font-bold ${e.netProfit !== null && e.netProfit >= 0 ? "text-green-600 dark:text-green-400" : e.netProfit !== null && e.netProfit < 0 ? "text-red-600 dark:text-red-400" : "text-muted-foreground"}`}>
                      {e.netProfit !== null && e.actualCost !== null ? (
                        <HoverCard>
                          <HoverCardTrigger className="cursor-help underline decoration-dashed underline-offset-4">
                            {formatINR(e.netProfit)}
                          </HoverCardTrigger>
                          <HoverCardContent className="w-[340px] p-3 text-xs font-mono tracking-tight" align="end">
                            <div className="font-bold uppercase text-foreground mb-2 pb-1 border-b border-border flex justify-between items-center">
                              <span>Net Profit Calculation</span>
                              <span className="text-[10px] text-muted-foreground font-normal">{e.el}</span>
                            </div>
                            <div className="space-y-1.5">
                              <div className="flex justify-between items-center">
                                <span>Tendered Basic Cost</span>
                                <span className="text-foreground font-medium">{formatINR(res.totalBasicCost)}</span>
                              </div>
                              <div className="flex justify-between items-center text-indigo-600 dark:text-indigo-400">
                                <span>(-) Total Actual Cost</span>
                                <span className="font-medium">{formatINR(e.actualCost)}</span>
                              </div>
                              <div className={`border-t border-solid border-slate-300 dark:border-slate-700 pt-1.5 flex justify-between font-bold ${e.netProfit >= 0 ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400"}`}>
                                <span>Net Profit / Loss</span>
                                <span>{formatINR(e.netProfit)}</span>
                              </div>
                            </div>
                          </HoverCardContent>
                        </HoverCard>
                      ) : (
                        <span>—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            {validElements.length > 0 && (
              <tfoot className="bg-muted/95 border-t-2 border-border sticky bottom-0 z-10 shadow-sm font-semibold">
                <tr className="text-right bg-muted text-primary">
                  <td colSpan={2} className="px-4 py-2.5 text-left border-r border-border font-bold">Grand Total</td>
                  <td className="text-center px-4 tabular border-r border-border">
                    <div className="flex justify-center gap-6 px-2">
                      <span className="w-16 text-center">{tableTotals.tVol.toFixed(2)}</span>
                      <span className="w-16 text-center">{tableTotals.aVol > 0 ? tableTotals.aVol.toFixed(2) : "—"}</span>
                    </div>
                  </td>
                  <td className="text-center px-4 tabular border-r border-border">
                    <div className="flex justify-center gap-6 px-2">
                      <span className="w-16 text-center">{tableTotals.tSteel.toFixed(3)}</span>
                      <span className="w-16 text-center">{tableTotals.aSteel > 0 ? tableTotals.aSteel.toFixed(3) : "—"}</span>
                    </div>
                  </td>
                  <td className="px-4 py-2.5 border-r border-border"></td>
                  <td className="px-4 py-2.5 tabular text-slate-800 dark:text-slate-200 border-r border-border">{formatINR(tableTotals.tBasic)}</td>
                  <td className="px-4 py-2.5 tabular text-indigo-600 dark:text-indigo-400 border-r border-border">{tableTotals.aCost > 0 ? formatINR(tableTotals.aCost) : "—"}</td>
                  <td className={`px-4 py-2.5 tabular ${tableTotals.aCost > 0 ? (tableTotals.tProfit >= 0 ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400") : "text-muted-foreground"}`}>
                    {tableTotals.aCost > 0 ? formatINR(tableTotals.tProfit) : "—"}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
    </div>
  );
}
