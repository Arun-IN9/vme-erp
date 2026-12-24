import { createFileRoute } from "@tanstack/react-router";
import { StatCard } from "@/components/PageHeader";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useState, useMemo } from "react";
import { FileSpreadsheet, Info, RefreshCw, Layers, CheckCircle2, AlertCircle } from "lucide-react";
import { fmtINR } from "@/lib/mock";
import { STEEL_MATERIAL_REQUIREMENTS } from "./element-drawings";

const MATERIAL_RATES: Record<string, number> = {
  "Cement OPC 53": 420,
  "Aggregate 20mm": 1100,
  "M-Sand": 980,
  "Steel Fe500 12mm": 62500,
  "Steel Fe500 16mm": 61800,
  "Insert M16": 145,
  "Corrugated Pipe Ø60": 95,
};

export const Route = createFileRoute("/mrp")({
  head: () => ({ meta: [{ title: "MRP · Precast ERP" }] }),
  component: MRPPage,
});

const MIX_DESIGNS: Record<string, { agg12: number; agg20: number; admix: number; cement: number; flyash: number; msand: number }> = {
  "M30": { agg12: 0.40, agg20: 0.50, admix: 2.00, cement: 0.35, flyash: 0, msand: 0.80 },
  "M40": { agg12: 0.45, agg20: 0.50, admix: 1.50, cement: 0.35, flyash: 0.23, msand: 0.85 },
  "M50": { agg12: 0.50, agg20: 0.53, admix: 3.00, cement: 0.30, flyash: 0.23, msand: 0.82 },
  "M50-HCS": { agg12: 0.92, agg20: 0, admix: 3.00, cement: 0.40, flyash: 0.23, msand: 0.98 },
  "M60": { agg12: 1.10, agg20: 0, admix: 3.00, cement: 0.45, flyash: 0.20, msand: 0.90 },
};

function MRPPage() {
  // "all" defaults to company-wide MRP across all projects in Project Master
  const [selectedFilter, setSelectedFilter] = useState<string>("all");
  const [isBreakdownOpen, setIsBreakdownOpen] = useState(false);

  // Fetch rates dynamically from rate_masters
  const { data: dbRates = [] } = useQuery({
    queryKey: ["rate_masters_for_mrp"],
    queryFn: async () => {
      const { data, error } = await supabase.from("rate_masters").select("*");
      if (error) throw error;
      return data || [];
    },
    staleTime: 5 * 60 * 1000,
  });

// Dynamic rate lookup using rate_masters or fallback
const getMaterialRate = (matName: string): number => {
  if (!dbRates || dbRates.length === 0) {
    const nameLower = matName.toLowerCase();
    if (nameLower.includes("cement")) return 5650;
    if (nameLower.includes("12.5mm")) return 1250;
    if (nameLower.includes("20mm")) return 1250;
    if (nameLower.includes("sand")) return 1250;
    if (nameLower.includes("flyash")) return 1000;
    if (nameLower.includes("admixture")) return 130;
    if (nameLower.includes("steel")) return 61000;
    if (nameLower.includes("strand") || nameLower.includes("wire")) return 70000;
    if (nameLower.includes("insert")) return 145;
    return MATERIAL_RATES[matName] || 0;
  }

  const nameLower = matName.toLowerCase();

  // 1. Raw Materials
  if (nameLower.includes("cement")) {
    const row = dbRates.find(r => r.category === "Raw Material" && r.name.toLowerCase().includes("cement"));
    if (row) return Number(row.rate);
  }
  if (nameLower.includes("12.5mm")) {
    const row = dbRates.find(r => r.category === "Raw Material" && r.name.toLowerCase().includes("12.5mm"));
    if (row) return Number(row.rate);
  }
  if (nameLower.includes("20mm")) {
    const row = dbRates.find(r => r.category === "Raw Material" && r.name.toLowerCase().includes("20mm"));
    if (row) return Number(row.rate);
  }
  if (nameLower.includes("sand")) {
    const row = dbRates.find(r => r.category === "Raw Material" && r.name.toLowerCase().includes("sand"));
    if (row) return Number(row.rate);
  }
  if (nameLower.includes("flyash")) {
    const row = dbRates.find(r => r.category === "Raw Material" && r.name.toLowerCase().includes("flyash"));
    if (row) return Number(row.rate);
  }
  if (nameLower.includes("admixture")) {
    const row = dbRates.find(r => r.category === "Raw Material" && r.name.toLowerCase().includes("admixture"));
    if (row) return Number(row.rate);
  }

  // 2. Steel (Reinforcement)
  if (nameLower.includes("steel")) {
    const row = dbRates.find(r => r.category === "Steel" && r.name.toLowerCase().includes("steel basic"));
    if (row) return Number(row.rate);
  }

  // 3. Strands (HTS-LRPC etc.)
  if (nameLower.includes("strand") || nameLower.includes("wire")) {
    const row = dbRates.find(r => r.category === "Steel" && r.name.toLowerCase().includes("strand basic"));
    if (row) return Number(row.rate);
  }

  // 4. Exact name match in dbRates
  const exactMatch = dbRates.find(r => r.name.toLowerCase() === nameLower);
  if (exactMatch) return Number(exactMatch.rate);

  // 5. Hardcoded fallback
  if (nameLower.includes("insert")) return 145;
  return MATERIAL_RATES[matName] || 0;
};

// Fetch projects from Supabase database project_master
const { data: dbProjects = [] } = useQuery({
  queryKey: ["project_master_list"],
  queryFn: async () => {
    const { data, error } = await supabase
      .from("project_master")
      .select("id, project_code, project_name")
      .order("project_code", { ascending: true });
    if (error) throw error;
    return data || [];
  },
  staleTime: 5 * 60 * 1000,
  });

const allProjects = useMemo(() => {
  return dbProjects.map(p => ({
    code: p.project_code,
    name: p.project_name,
    id: p.id
  }));
}, [dbProjects]);

// Selected project metadata
const selectedProjectObj = useMemo(() => {
  if (selectedFilter === "all") return null;
  return allProjects.find(p => p.id === selectedFilter || p.code === selectedFilter) || null;
}, [allProjects, selectedFilter]);

const selectedProjectCode = selectedProjectObj?.code || "";

// Fetch project elements from Supabase project_elements
const { data: dbElements = [], isLoading: isLoadingElements } = useQuery({
  queryKey: ["mrp_elements", selectedFilter, selectedProjectCode],
  queryFn: async () => {
    let query = supabase
      .from("project_elements")
      .select("id, mark, mould_data, steel_data, status, project_code")
      .neq("mark", "__LAYOUT_3D__");

    if (selectedFilter !== "all" && selectedProjectCode) {
      query = query.eq("project_code", selectedProjectCode);
    }

    const { data, error } = await query;
    if (error) throw error;
    return data || [];
  },
  staleTime: 5 * 60 * 1000,
});

// Robust calculation engine supporting multiple schema formats
const calculateProjectStats = (elements: any[]) => {
  let dbConcrete = 0;
  let dbSteel = 0; // MT
  let dbGeneric = 0;

  let castedConcrete = 0;
  let castedSteel = 0;

  const volumeByGrade: Record<string, { total: number; casted: number }> = {};
  const steelByCat = { total: {} as Record<string, number>, casted: {} as Record<string, number> };

  elements.forEach(el => {
    const mouldData = typeof el.mould_data === 'string' ? JSON.parse(el.mould_data) : (el.mould_data || {});
    const steelData = typeof el.steel_data === 'string' ? JSON.parse(el.steel_data) : (el.steel_data || {});

    // Robust volume extraction across multiple schemas
    const vol = Number(
      mouldData?.info?.volume ??
      mouldData?.dims?.vol ??
      mouldData?.paramValues?.volume ??
      0
    );

    const mixGrade = mouldData?.info?.mixDesign ?? mouldData?.paramValues?.mixDesign ?? "M40";
    const normalizedGrade = String(mixGrade).toUpperCase() in MIX_DESIGNS ? String(mixGrade).toUpperCase() : "M40";

    if (!volumeByGrade[normalizedGrade]) {
      volumeByGrade[normalizedGrade] = { total: 0, casted: 0 };
    }

    // Robust steel extraction across multiple schemas
    let steelMT = 0;
    if (steelData?.matValues && Object.keys(steelData.matValues).length > 0) {
      Object.entries(steelData.matValues).forEach(([k, val]) => {
        const v = Number(val);
        if (!isNaN(v)) {
          const req = STEEL_MATERIAL_REQUIREMENTS.find(r => r.id === k);
          if (req) {
            if (req.name.includes("(Tonnes)")) steelMT += v;
            else if (req.name.includes("(kgs)")) steelMT += (v / 1000);
          } else {
            steelMT += (v / 1000);
          }
          steelByCat.total[k] = (steelByCat.total[k] || 0) + v;
        }
      });
    } else if (steelData?.totalWeightKg) {
      const w = Number(steelData.totalWeightKg);
      if (!isNaN(w) && w > 0) {
        steelMT = w / 1000;
        steelByCat.total["steel_rebar"] = (steelByCat.total["steel_rebar"] || 0) + steelMT;
      }
    } else if (steelData?.summary) {
      const matches = String(steelData.summary).match(/([0-9.]+)\s*kg/g);
      if (matches) {
        matches.forEach(m => {
          const num = parseFloat(m);
          if (!isNaN(num)) {
            steelMT += (num / 1000);
            steelByCat.total["steel_rebar"] = (steelByCat.total["steel_rebar"] || 0) + (num / 1000);
          }
        });
      }
    }

    dbConcrete += vol;
    dbSteel += steelMT;
    dbGeneric += 1;
    volumeByGrade[normalizedGrade].total += vol;

    // Status completion check
    const isCompleted = ["Casted", "Demoulded", "Yard", "Dispatched", "Erected"].includes(el.status || "");
    if (isCompleted) {
      castedConcrete += vol;
      castedSteel += steelMT;
      volumeByGrade[normalizedGrade].casted += vol;

      if (steelData?.matValues && Object.keys(steelData.matValues).length > 0) {
        Object.entries(steelData.matValues).forEach(([k, val]) => {
          const v = Number(val);
          if (!isNaN(v)) {
            steelByCat.casted[k] = (steelByCat.casted[k] || 0) + v;
          }
        });
      } else if (steelMT > 0) {
        steelByCat.casted["steel_rebar"] = (steelByCat.casted["steel_rebar"] || 0) + steelMT;
      }
    }
  });

  return {
    dbConcrete,
    dbSteel,
    dbGeneric,
    castedConcrete,
    castedSteel,
    remConcrete: Math.max(0, dbConcrete - castedConcrete),
    remSteel: Math.max(0, dbSteel - castedSteel),
    volumeByGrade,
    steelByCat,
  };
};

const projectStats = useMemo(() => calculateProjectStats(dbElements), [dbElements]);

// Fetch elements scheduled for today
const { data: todayElements = [] } = useQuery({
  queryKey: ["mrp_today_elements", selectedFilter, selectedProjectCode],
  queryFn: async () => {
    const today = new Date().toISOString().split('T')[0];

    // Fetch POs for today that are Pending or In Production
    const { data: pos, error: poError } = await supabase
      .from("production_orders" as any)
      .select(`
          id,
          production_order_elements (
            element_id
          )
        `)
      .eq("po_date", today)
      .in("status", ["Pending", "In Production"]);

    if (poError || !pos || pos.length === 0) return [];

    const elementIds = (pos as any[]).flatMap(po => po.production_order_elements?.map((e: any) => e.element_id) || []);
    if (elementIds.length === 0) return [];

    let elQuery = supabase
      .from("project_elements")
      .select("id, mark, mould_data, steel_data, status, project_code")
      .in("id", elementIds);

    if (selectedFilter !== "all" && selectedProjectCode) {
      elQuery = elQuery.eq("project_code", selectedProjectCode);
    }

    const { data, error } = await elQuery;
    if (error) throw error;
    return data || [];
  },
  staleTime: 5 * 60 * 1000,
});

const todayStats = useMemo(() => calculateProjectStats(todayElements), [todayElements]);

// Determine current items and metrics based on selected view
const generateTableItems = (stats: ReturnType<typeof calculateProjectStats>) => {
  let totalAgg12 = 0, totalAgg20 = 0, totalAdmix = 0, totalCement = 0, totalFlyash = 0, totalMsand = 0;
  let castedAgg12 = 0, castedAgg20 = 0, castedAdmix = 0, castedCement = 0, castedFlyash = 0, castedMsand = 0;

  // Apply accurate Mix Design formulas across all concrete volumes
  Object.entries(stats.volumeByGrade).forEach(([grade, vols]) => {
    const mix = MIX_DESIGNS[grade] || MIX_DESIGNS["M40"];

    totalAgg12 += vols.total * mix.agg12;
    totalAgg20 += vols.total * mix.agg20;
    totalAdmix += vols.total * mix.admix;
    totalCement += vols.total * mix.cement;
    totalFlyash += vols.total * mix.flyash;
    totalMsand += vols.total * mix.msand;

    castedAgg12 += vols.casted * mix.agg12;
    castedAgg20 += vols.casted * mix.agg20;
    castedAdmix += vols.casted * mix.admix;
    castedCement += vols.casted * mix.cement;
    castedFlyash += vols.casted * mix.flyash;
    castedMsand += vols.casted * mix.msand;
  });

  const insertTotal = stats.dbGeneric * 10;
  const insertConsumed = Math.round(stats.dbGeneric * (stats.castedConcrete / (stats.dbConcrete || 1)) * 10);

  const calcValues = (rem: number, cons: number) => ({
    remaining: Math.round(rem * 100) / 100,
    consumed: Math.round(cons * 100) / 100,
    total: Math.round((rem + cons) * 100) / 100,
  });

  const baseItems = [
    { mat: "Cement", unit: "Tn", ...calcValues(Math.max(0, totalCement - castedCement), castedCement) },
    { mat: "12.5mm Aggregate", unit: "Tn", ...calcValues(Math.max(0, totalAgg12 - castedAgg12), castedAgg12) },
    { mat: "20mm Aggregate", unit: "Tn", ...calcValues(Math.max(0, totalAgg20 - castedAgg20), castedAgg20) },
    { mat: "Metal Sand", unit: "Tn", ...calcValues(Math.max(0, totalMsand - castedMsand), castedMsand) },
    { mat: "Flyash", unit: "Tn", ...calcValues(Math.max(0, totalFlyash - castedFlyash), castedFlyash) },
    { mat: "Admixture", unit: "Ltrs", ...calcValues(Math.max(0, totalAdmix - castedAdmix), castedAdmix) },
    { mat: "Insert M16", unit: "Nos", ...calcValues(Math.max(0, insertTotal - insertConsumed), insertConsumed) },
  ];

  // Add dynamic steel items
  let hasExplicitSteel = false;
  STEEL_MATERIAL_REQUIREMENTS.forEach(req => {
    const valTotal = stats.steelByCat.total[req.id] || 0;
    const valCasted = stats.steelByCat.casted[req.id] || 0;

    if (valTotal > 0) {
      hasExplicitSteel = true;
      const cleanName = req.name.replace(/ \((Tonnes|kgs|Sqm|Metre)\)/, "");

      let actualTot = valTotal;
      let actualCast = valCasted;
      let unit = "MT";

      if (req.name.includes("(Tonnes)")) {
        unit = "MT";
      } else if (req.name.includes("(kgs)")) {
        unit = "MT";
        actualTot = valTotal / 1000;
        actualCast = valCasted / 1000;
      } else if (req.name.includes("(Sqm)")) {
        unit = "Sqm";
      } else if (req.name.includes("(Metre)")) {
        unit = "Mtr";
      }

      baseItems.push({
        mat: cleanName,
        unit: unit,
        ...calcValues(Math.max(0, actualTot - actualCast), actualCast)
      });
    }
  });

  // Fallback if rebar steel wasn't split by individual dia
  if (!hasExplicitSteel && stats.dbSteel > 0) {
    baseItems.push({
      mat: "Steel Rebar (Fe500)",
      unit: "MT",
      ...calcValues(stats.remSteel, stats.castedSteel)
    });
  }

  return baseItems;
};

const currentItems = useMemo(() => {
  if (dbElements.length === 0) return [];
  return generateTableItems(projectStats);
}, [dbElements, projectStats]);

const todayItems = useMemo(() => {
  if (todayElements.length === 0) return [];
  return generateTableItems(todayStats);
}, [todayElements, todayStats]);

const unifiedItems = useMemo(() => {
  if (currentItems.length === 0) return [];
  return currentItems.map(item => {
    const todayMatch = todayItems.find(t => t.mat === item.mat);
    return {
      mat: item.mat,
      unit: item.unit,
      todayTarget: todayMatch ? todayMatch.remaining : 0,
      total: item.total,
      consumed: item.consumed,
      remaining: item.remaining,
    };
  });
}, [currentItems, todayItems]);

const stats = useMemo(() => {
  const calculateCost = (col: "remaining" | "consumed" | "total") => {
    return currentItems.reduce((sum, item) => {
      const rate = getMaterialRate(item.mat);
      return sum + (item[col] * rate);
    }, 0);
  };

  return {
    remaining: fmtINR(calculateCost("remaining")),
    consumed: fmtINR(calculateCost("consumed")),
    total: fmtINR(calculateCost("total")),
  };
}, [currentItems, dbRates]);

const detailedBreakdown = useMemo(() => {
  if (currentItems.length === 0) return [];
  return currentItems.map(item => {
    const rate = getMaterialRate(item.mat);
    const todayMatch = todayItems.find(t => t.mat === item.mat);
    const todayTarget = todayMatch ? todayMatch.remaining : 0;
    return {
      mat: item.mat,
      unit: item.unit,
      rate,
      todayTarget,
      todayCost: todayTarget * rate,
      totalQty: item.total,
      totalCost: item.total * rate,
      consumedQty: item.consumed,
      consumedCost: item.consumed * rate,
      remainingQty: item.remaining,
      remainingCost: item.remaining * rate,
    };
  });
}, [currentItems, todayItems, dbRates]);

return (
    <>
                  <div className="p-3 sm:p-4 space-y-3">
                    {/* View Selection & Live Status */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-muted/20 px-3 py-2 rounded-sm border border-border">
                      <div className="flex items-center gap-2 flex-wrap">
                        <Label htmlFor="projectView" className="text-[11px] font-semibold mono uppercase tracking-wider text-muted-foreground">
                          Project View:
                        </Label>
                        <Select value={selectedFilter} onValueChange={setSelectedFilter}>
                          <SelectTrigger id="projectView" className="w-[280px] sm:w-[340px] h-7 bg-card text-xs">
                            <SelectValue placeholder="Select Project View" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="all" className="font-semibold text-primary cursor-pointer py-1.5 text-xs">
                              ★ All Projects (Company Overall MRP)
                            </SelectItem>
                            {allProjects.map(p => (
                              <SelectItem key={p.id} value={p.id} className="cursor-pointer py-1.5 text-xs">
                                {p.name} ({p.code})
                              </SelectItem>
                ))}
                    </SelectContent>
                  </Select>
                </div>

                  <div className="flex items-center gap-4 text-xs text-muted-foreground flex-wrap">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-mono">
                      <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                      Auto-sync (10s)
                    </span>
                    <div className="flex items-center gap-1.5 text-xs">
                      <Layers className="h-3.5 w-3.5 text-primary shrink-0" />
                      <span>
                        Active Elements in Scope: <strong className="text-foreground tabular mono">{dbElements.length}</strong> Nos
                      </span>
                    </div>
                  </div>
                </div>

                    {/* Top Live Engineering Summary Cards */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                      <div className="bg-primary/5 border border-primary/20 rounded-md p-2.5 sm:p-3">
                        <div className="flex items-center gap-1.5 mb-1.5">
                          <Info className="h-3.5 w-3.5 text-primary shrink-0" />
                          <h3 className="font-semibold text-xs text-foreground">Total Engineering Requirement</h3>
                        </div>
                          <div className="grid grid-cols-2 gap-2 text-xs">
                            <div>Concrete: <strong className="tabular font-mono text-xs sm:text-sm text-foreground ml-1">{projectStats.dbConcrete.toLocaleString("en-IN", { maximumFractionDigits: 1 })} m³</strong></div>
                            <div>Steel: <strong className="tabular font-mono text-xs sm:text-sm text-foreground ml-1">{projectStats.dbSteel.toLocaleString("en-IN", { maximumFractionDigits: 1 })} MT</strong></div>
                          </div>
                        </div>

                          <div className="bg-emerald-500/5 border border-emerald-500/20 rounded-md p-2.5 sm:p-3">
                            <div className="flex items-center gap-1.5 mb-1.5">
                              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                              <h3 className="font-semibold text-xs text-emerald-700 dark:text-emerald-400">Already Casted / Consumed</h3>
                            </div>
                            <div className="grid grid-cols-2 gap-2 text-xs text-emerald-700/90 dark:text-emerald-400/90">
                              <div>Concrete: <strong className="tabular font-mono text-xs sm:text-sm text-emerald-700 dark:text-emerald-400 ml-1">{projectStats.castedConcrete.toLocaleString("en-IN", { maximumFractionDigits: 1 })} m³</strong></div>
                              <div>Steel: <strong className="tabular font-mono text-xs sm:text-sm text-emerald-700 dark:text-emerald-400 ml-1">{projectStats.castedSteel.toLocaleString("en-IN", { maximumFractionDigits: 1 })} MT</strong></div>
                            </div>
                          </div>

                            <div className="bg-accent/5 border border-accent/20 rounded-md p-2.5 sm:p-3">
                              <div className="flex items-center gap-1.5 mb-1.5">
                                <AlertCircle className="h-3.5 w-3.5 text-accent shrink-0" />
                                <h3 className="font-semibold text-xs text-accent">Remaining Balance to Procure</h3>
                              </div>
                              <div className="grid grid-cols-2 gap-2 text-xs text-accent">
                                <div>Concrete: <strong className="tabular font-mono text-xs sm:text-sm text-accent ml-1">{projectStats.remConcrete.toLocaleString("en-IN", { maximumFractionDigits: 1 })} m³</strong></div>
                                <div>Steel: <strong className="tabular font-mono text-xs sm:text-sm text-accent ml-1">{projectStats.remSteel.toLocaleString("en-IN", { maximumFractionDigits: 1 })} MT</strong></div>
                              </div>
                            </div>
                          </div>

                              {/* KPI Cost Stats */}
                              <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                                <button
                                  onClick={() => setIsBreakdownOpen(true)}
                                  className="text-left w-full focus:outline-none transition-transform hover:scale-[1.01] active:scale-[0.99] group cursor-pointer"
                                  title="Click to view detailed itemized cost breakdown"
                                >
                                  <div className="group-hover:border-primary/40 transition-colors h-full w-full">
                                    <StatCard label="Total Project Cost" value={stats.total} hint={<span className="text-[10px] text-primary/80 font-medium group-hover:underline flex items-center gap-1">Click to view details</span>} />
                                  </div>
                                </button>
                                <button
                                  onClick={() => setIsBreakdownOpen(true)}
                                  className="text-left w-full focus:outline-none transition-transform hover:scale-[1.01] active:scale-[0.99] group cursor-pointer"
                                  title="Click to view detailed itemized cost breakdown"
                                >
                                  <div className="group-hover:border-primary/40 transition-colors h-full w-full">
                                    <StatCard label="Cost Consumed" value={stats.consumed} hint={<span className="text-[10px] text-primary/80 font-medium group-hover:underline flex items-center gap-1">Click to view details</span>} />
                                  </div>
                                </button>
                                <button
                                  onClick={() => setIsBreakdownOpen(true)}
                                  className="text-left w-full focus:outline-none transition-transform hover:scale-[1.01] active:scale-[0.99] group cursor-pointer"
                                  title="Click to view detailed itemized cost breakdown"
                                >
                                  <div className="group-hover:border-primary/40 transition-colors h-full w-full">
                                    <StatCard label="Remaining Cost" value={stats.remaining} accent="accent" hint={<span className="text-[10px] text-accent/80 font-medium group-hover:underline flex items-center gap-1">Click to view details</span>} />
                                  </div>
                                </button>
                              </div>

                              {/* Material Requirement Sheet */}
                              <div className="space-y-2">
                                <div className="flex items-center justify-between">
                                  <h2 className="text-sm font-semibold text-foreground flex items-center gap-1.5">
                                    <FileSpreadsheet className="h-4 w-4 text-primary" /> Material Requirement Sheet
                                  </h2>
                                </div>
                                <MRPUnifiedTable items={unifiedItems} isLoading={isLoadingElements} />
                              </div>
                            </div>

                            {/* Dialog: Cost Breakdown */}
                            <Dialog open={isBreakdownOpen} onOpenChange={setIsBreakdownOpen}>
                              <DialogContent className="max-w-5xl overflow-y-auto max-h-[85vh]">
                                <DialogHeader className="pb-4 border-b border-border/40">
                                  <DialogTitle className="text-2xl display font-bold flex items-center gap-2">
                                    <FileSpreadsheet className="h-5 w-5 text-primary" /> Detailed Material Cost Breakdown
                                  </DialogTitle>
                                  <DialogDescription className="text-sm">
                                    Itemized calculation showing: Quantity × Unit Rate = Estimated Material Cost.
                                  </DialogDescription>
                                </DialogHeader>

                                <div className="py-4 overflow-x-auto">
                                  <table className="w-full text-sm">
                                    <thead className="bg-muted/30 border-b border-border">
                                      <tr className="text-[10px] uppercase tracking-wider mono text-muted-foreground">
                                        <th className="text-left px-4 py-3">Material</th>
                                        <th className="text-left py-3">Unit</th>
                                        <th className="text-right py-3">Rate (₹)</th>
                                        <th className="text-right py-3 bg-muted/10">Total Qty</th>
                                        <th className="text-right py-3 pr-4 bg-muted/20 font-semibold text-foreground">Total Cost</th>
                                        <th className="text-right py-3 bg-emerald-500/5">Consumed Qty</th>
                                        <th className="text-right py-3 pr-4 bg-emerald-500/10 font-semibold text-emerald-700">Consumed Cost</th>
                                        <th className="text-right py-3 bg-accent/5">Remaining Qty</th>
                                        <th className="text-right px-4 py-3 bg-accent/10 font-semibold text-accent">Remaining Cost</th>
                                      </tr>
                                    </thead>
                                    <tbody>
                                      {detailedBreakdown.length === 0 ? (
                                        <tr>
                                          <td colSpan={9} className="text-center py-8 text-muted-foreground">
                                            No material cost data available.
                                          </td>
                                        </tr>
                                      ) : (
                                        <>
                                          {detailedBreakdown.map(i => (
                                            <tr key={i.mat} className="border-b border-border/60 hover:bg-accent/5 transition-colors">
                                              <td className="px-4 py-2.5 font-medium text-foreground">{i.mat}</td>
                                              <td className="mono text-xs text-muted-foreground">{i.unit}</td>
                                              <td className="text-right tabular mono text-xs">
                                                {i.rate % 1 === 0 ? i.rate.toLocaleString("en-IN") : i.rate.toLocaleString("en-IN", { minimumFractionDigits: 1, maximumFractionDigits: 2 })}
                                              </td>
                                              <td className="text-right tabular mono text-xs bg-muted/5">
                                                {i.totalQty.toLocaleString("en-IN", { maximumFractionDigits: 2 })}
                                              </td>
                                              <td className="text-right tabular pr-4 mono text-xs bg-muted/10 font-semibold text-foreground">
                                                {fmtINR(i.totalCost)}
                                              </td>
                                              <td className="text-right tabular mono text-xs bg-emerald-500/5">
                                                {i.consumedQty.toLocaleString("en-IN", { maximumFractionDigits: 2 })}
                                              </td>
                                              <td className="text-right tabular pr-4 mono text-xs bg-emerald-500/10 font-semibold text-emerald-700">
                                                {fmtINR(i.consumedCost)}
                                              </td>
                                              <td className="text-right tabular mono text-xs bg-accent/5">
                                                {i.remainingQty.toLocaleString("en-IN", { maximumFractionDigits: 2 })}
                                              </td>
                                              <td className="text-right tabular px-4 mono text-xs bg-accent/10 font-semibold text-accent">
                                                {fmtINR(i.remainingCost)}
                                              </td>
                                            </tr>
                                          ))}

                                          {/* Summary Row */}
                                          <tr className="bg-muted/40 font-bold border-t border-border">
                                            <td colSpan={3} className="px-4 py-3 text-left uppercase text-xs mono tracking-wider text-muted-foreground">Grand Total</td>
                                            <td className="bg-muted/5"></td>
                                            <td className="text-right tabular pr-4 mono text-xs bg-muted/10 text-foreground">
                                              {fmtINR(detailedBreakdown.reduce((sum, i) => sum + i.totalCost, 0))}
                                            </td>
                                            <td className="bg-emerald-500/5"></td>
                                            <td className="text-right tabular pr-4 mono text-xs bg-emerald-500/10 text-emerald-700">
                                              {fmtINR(detailedBreakdown.reduce((sum, i) => sum + i.consumedCost, 0))}
                                            </td>
                                            <td className="bg-accent/5"></td>
                                            <td className="text-right tabular px-4 mono text-xs bg-accent/10 text-accent">
                                              {fmtINR(detailedBreakdown.reduce((sum, i) => sum + i.remainingCost, 0))}
                                            </td>
                                          </tr>
                                        </>
                                      )}
                                    </tbody>
                                  </table>
                                </div>

                                <DialogFooter className="pt-4 border-t border-border/40">
                                  <Button onClick={() => setIsBreakdownOpen(false)}>Close</Button>
                                </DialogFooter>
                              </DialogContent>
                            </Dialog>
                          </>
                          );
}

                          function MRPUnifiedTable({items, isLoading}: {items: any[]; isLoading?: boolean }) {
  return (
                          <div className="border border-border rounded-sm bg-card overflow-hidden">
                            <div className="overflow-x-auto">
                                <table className="w-full text-xs">
                                  <thead className="bg-muted/30 border-b border-border">
                                    <tr className="text-[10px] uppercase tracking-wider mono text-muted-foreground">
                                      <th className="text-left px-3 py-2">Material</th>
                                      <th className="text-left px-3 py-2">Unit</th>
                                      <th className="text-right px-3 py-2">Today's Target</th>
                                      <th className="text-right px-3 py-2">Total Requirement</th>
                                      <th className="text-right px-3 py-2 text-emerald-700 dark:text-emerald-400">Already Consumed</th>
                                      <th className="text-right px-3 py-2 font-semibold text-accent">Remaining to Procure</th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {isLoading ? (
                                      <tr>
                                          <td colSpan={6} className="text-center py-8 text-muted-foreground">
                                            <div className="flex flex-col items-center justify-center gap-2">
                                              <RefreshCw className="h-5 w-5 text-primary animate-spin" />
                                              <span>Loading material requirements from Project Master...</span>
                                            </div>
                                          </td>
                                      </tr>
                                    ) : items.length === 0 ? (
                                      <tr>
                                          <td colSpan={6} className="text-center py-8 text-muted-foreground">
                                            <div className="flex flex-col items-center justify-center gap-2">
                                              <Info className="h-5 w-5 text-muted-foreground/60" />
                                              <span>No elements found for this selection in Project Master.</span>
                                            </div>
                                          </td>
                                      </tr>
                                    ) : (
                                      items.map(i => (
                                        <tr key={i.mat} className="border-b border-border/60 hover:bg-accent/5 transition-colors">
                                            <td className="px-3 py-2 font-medium text-foreground">{i.mat}</td>
                                            <td className="px-3 py-2 mono text-muted-foreground">{i.unit}</td>
                                            <td className="px-3 py-2 text-right tabular mono">
                                              {i.todayTarget % 1 === 0 ? i.todayTarget.toLocaleString("en-IN") : i.todayTarget.toLocaleString("en-IN", { minimumFractionDigits: 1, maximumFractionDigits: 2 })}
                                            </td>
                                              <td className="px-3 py-2 text-right tabular mono">
                                                {i.total % 1 === 0 ? i.total.toLocaleString("en-IN") : i.total.toLocaleString("en-IN", { minimumFractionDigits: 1, maximumFractionDigits: 2 })}
                                              </td>
                                                <td className="px-3 py-2 text-right tabular mono text-emerald-700 dark:text-emerald-400 font-medium">
                                                  {i.consumed % 1 === 0 ? i.consumed.toLocaleString("en-IN") : i.consumed.toLocaleString("en-IN", { minimumFractionDigits: 1, maximumFractionDigits: 2 })}
                                                </td>
                                                  <td className="px-3 py-2 text-right tabular font-semibold text-accent">
                                                    {i.remaining % 1 === 0 ? i.remaining.toLocaleString("en-IN") : i.remaining.toLocaleString("en-IN", { minimumFractionDigits: 1, maximumFractionDigits: 2 })}
                                                  </td>
                                                </tr>
                                                ))
            )}
                                              </tbody>
                                            </table>
                                          </div>
                                        </div>
                                      );
}
