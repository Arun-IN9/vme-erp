import { createFileRoute } from "@tanstack/react-router";
import { useState, useEffect, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { PageHeader } from "@/components/PageHeader";
import { StatusBadge } from "@/components/StatusBadge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { ClipboardList, Package, Layers, X, CheckCircle2, Truck, HardHat, Building2 } from "lucide-react";
import { STANDARD_PRODUCT_DIVISIONS, isStandardProductProject } from "./project-master";
import { parseElementTypeFromMark } from "@/lib/revit-sync";

type ProductionTrackingSearch = {
  project?: string;
  wo?: string;
};

export const Route = createFileRoute("/production-tracking")({
  validateSearch: (search: Record<string, unknown>): ProductionTrackingSearch => ({
    project: (search.project as string) || undefined,
    wo: (search.wo as string) || undefined,
  }),
  head: () => ({ meta: [{ title: "Production Tracking · Precast ERP" }] }),
  component: ProductionTrackingPage,
});

const STATUS_OPTIONS = ["Not Started", "In Production", "Casted", "Dispatched", "Erected"];

export function resolveExactElementType(e: any): string {
  const mark = (e?.mark || "").trim();
  const rawType = (e?.type || e?.element_type || "").trim();
  const rawSubType = (e?.sub_type || "").trim();

  // If sub_type exists and is not equal to mark or element id
  if (rawSubType && rawSubType.toLowerCase() !== mark.toLowerCase()) {
    return rawSubType;
  }

  // If type exists and does not match the element mark or a mark-like pattern (e.g. PW-GF-22)
  const isTypeMark = !rawType || 
    rawType.toLowerCase() === mark.toLowerCase() ||
    /^[A-Z0-9]+-[A-Z0-9]+-\d+$/i.test(rawType) ||
    /^[A-Z]{2,4}-[A-Z0-9]+-\d+/i.test(rawType);

  if (!isTypeMark) {
    return rawType;
  }

  // Fallback to accurate architectural precast category parsed from mark
  const parsed = parseElementTypeFromMark(mark);
  return parsed.sub_type || parsed.type || "Precast Wall";
}

function ProductionTrackingPage() {
  const search = Route.useSearch();
  const [selectedProject, setSelectedProject] = useState<string>(search.project || "all");
  const [selectedWorkOrder, setSelectedWorkOrder] = useState<string>(search.wo || "all");
  const [searchMark, setSearchMark] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");

  useEffect(() => {
    if (search.project) setSelectedProject(search.project);
    if (search.wo) setSelectedWorkOrder(search.wo);
  }, [search.project, search.wo]);

  // Fetch projects list
  const { data: projects = [], isLoading: loadingProjects } = useQuery({
    queryKey: ["project_master_list_tracking"],
    queryFn: async () => {
      const list: any[] = [];
      try {
        const { data, error } = await supabase.from("project_master").select("*").order("created_at", { ascending: false });
        if (!error && data && Array.isArray(data)) {
          list.push(...data);
        }
      } catch (err) {
        console.warn("Project list query notice:", err);
      }

      // Add standard umbrella product divisions if not already present
      STANDARD_PRODUCT_DIVISIONS.forEach((spd) => {
        if (!list.some(x => (x.project_code || "").toUpperCase() === spd.project_code.toUpperCase())) {
          list.push(spd);
        }
      });

      return list;
    }
  });

  // Fetch tracked elements comprehensively from project_elements + production_order_elements + localStorage
  const { data: elements = [], refetch, isLoading: loadingElements } = useQuery({
    queryKey: ["production_elements_all", selectedProject],
    queryFn: async () => {
      const uniqueElementsMap = new Map<string, any>();

      // 1. Direct query from project_elements
      try {
        let peQuery = (supabase as any)
          .from("project_elements")
          .select("*")
          .neq("mark", "__LAYOUT_3D__")
          .order("created_at", { ascending: false });

        if (selectedProject !== "all") {
          peQuery = peQuery.eq("project_code", selectedProject);
        }

        const { data: peData, error: peError } = await peQuery;
        if (!peError && peData && Array.isArray(peData)) {
          peData.forEach((el: any) => {
            if (el.id) uniqueElementsMap.set(el.id, el);
          });
        }
      } catch (err) {
        console.warn("Direct project_elements query notice:", err);
      }

      // 2. Fetch from production_order_elements
      try {
        let query = supabase
          .from("production_order_elements" as any)
          .select(`project_elements!inner(*)`);

        if (selectedProject !== "all") {
          query = query.eq("project_elements.project_code", selectedProject);
        }

        const { data, error } = await query;
        if (!error && data && Array.isArray(data)) {
          data.forEach((row: any) => {
            if (row.project_elements && row.project_elements.id) {
              uniqueElementsMap.set(row.project_elements.id, row.project_elements);
            }
          });
        }
      } catch (err) {
        console.warn("production_order_elements query notice:", err);
      }

      return Array.from(uniqueElementsMap.values()).sort((a: any, b: any) =>
        new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
      );
    }
  });

  // Extract all unique Work Orders under the current project
  const availableWorkOrders = useMemo(() => {
    const set = new Set<string>();
    elements.forEach((e: any) => {
      const wo = (e.wo || "").trim();
      if (wo) set.add(wo);
    });
    return Array.from(set).sort();
  }, [elements]);

  // Current project metadata
  const currentProjectObj = useMemo(() => {
    if (selectedProject === "all") return null;
    return projects.find((p: any) => (p.project_code || p.id) === selectedProject) || null;
  }, [projects, selectedProject]);

  const isCurrentStandardProduct = currentProjectObj ? isStandardProductProject(currentProjectObj) : false;

  const filteredElements = useMemo(() => {
    return elements.filter((e: any) => {
      if (selectedWorkOrder !== "all" && (e.wo || "").trim() !== selectedWorkOrder) return false;
      if (statusFilter !== "all" && e.status !== statusFilter) return false;
      if (searchMark && !e.mark?.toLowerCase().includes(searchMark.toLowerCase())) return false;
      return true;
    });
  }, [elements, selectedWorkOrder, statusFilter, searchMark]);

  // Elements under selected Work Order (unfiltered by status)
  const workOrderElements = useMemo(() => {
    if (selectedWorkOrder === "all") return [];
    return elements.filter((e: any) => (e.wo || "").trim() === selectedWorkOrder);
  }, [elements, selectedWorkOrder]);

  const workOrderStats = useMemo(() => {
    if (selectedWorkOrder === "all" || workOrderElements.length === 0) return null;
    const total = workOrderElements.length;
    const notStarted = workOrderElements.filter(e => e.status === "Not Started").length;
    const inProduction = workOrderElements.filter(e => e.status === "In Production").length;
    const casted = workOrderElements.filter(e => e.status === "Casted").length;
    const dispatched = workOrderElements.filter(e => e.status === "Dispatched").length;
    const erected = workOrderElements.filter(e => e.status === "Erected").length;
    const completed = casted + dispatched + erected;
    const percent = Math.round((completed / total) * 100);

    return { total, notStarted, inProduction, casted, dispatched, erected, percent };
  }, [selectedWorkOrder, workOrderElements]);

  // Filter cards based on current project and work order selection
  const basePool = selectedWorkOrder !== "all" ? workOrderElements : elements;

  const filterCards = [
    { status: "all", label: "All Elements", count: basePool.length, color: "bg-muted-foreground" },
    { status: "Not Started", label: "Not Started", count: basePool.filter((e: any) => e.status === "Not Started").length, color: "bg-[var(--status-grey)]" },
    { status: "In Production", label: "In Production", count: basePool.filter((e: any) => e.status === "In Production").length, color: "bg-[var(--status-blue)]" },
    { status: "Casted", label: "Casted", count: basePool.filter((e: any) => e.status === "Casted").length, color: "bg-[var(--status-yellow)]" },
    { status: "Dispatched", label: "Dispatched", count: basePool.filter((e: any) => e.status === "Dispatched").length, color: "bg-[var(--status-orange)]" },
    { status: "Erected", label: "Erected", count: basePool.filter((e: any) => e.status === "Erected").length, color: "bg-[var(--status-green)]" },
  ];

  return (
    <div>
      <PageHeader 
        title="Element Lifecycle Tracking" 
        actions={
          <div className="flex items-center gap-2.5 flex-wrap">
            {/* Project Selector */}
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-medium text-muted-foreground whitespace-nowrap">Project:</span>
              <Select value={selectedProject} onValueChange={(val) => {
                setSelectedProject(val);
                setSelectedWorkOrder("all");
              }}>
                <SelectTrigger className="w-[230px] h-9 text-xs">
                  <SelectValue placeholder="Select a project" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Projects</SelectItem>
                  {projects.map((p: any) => (
                    <SelectItem key={p.id} value={p.project_code || p.id}>
                      {p.project_name || p.project_code}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Work Order Drilldown Selector (Appears for all selected projects) */}
            {selectedProject !== "all" && (
              <div className="flex items-center gap-1.5">
                <span className="text-xs font-semibold text-purple-700 dark:text-purple-300 whitespace-nowrap flex items-center gap-1">
                  <ClipboardList className="h-3.5 w-3.5" /> Work Order:
                </span>
                <Select value={selectedWorkOrder} onValueChange={setSelectedWorkOrder}>
                  <SelectTrigger className="w-[200px] h-9 border-purple-400/50 bg-purple-50/40 dark:bg-purple-950/20 font-mono text-xs">
                    <SelectValue placeholder="All Work Orders" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">
                      All Work Orders {availableWorkOrders.length > 0 ? `(${availableWorkOrders.length})` : ""}
                    </SelectItem>
                    {availableWorkOrders.map(wo => (
                      <SelectItem key={wo} value={wo} className="font-mono">
                        {wo}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>
        }
      />

      <div className="p-6 space-y-5">
        {/* Work Order Drilldown Banner */}
        {selectedWorkOrder !== "all" && workOrderStats && (
          <div className="p-4 rounded-lg bg-purple-500/10 border border-purple-500/30 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <Badge className="bg-purple-600 text-white font-mono text-xs px-2 py-0.5">
                  Work Order: {selectedWorkOrder}
                </Badge>
                {currentProjectObj && (
                  <span className="text-xs font-semibold text-muted-foreground">
                    under {currentProjectObj.project_name} ({currentProjectObj.project_code})
                  </span>
                )}
                {isCurrentStandardProduct && (
                  <Badge variant="outline" className="text-[10px] bg-purple-100 text-purple-800 border-purple-300 dark:bg-purple-950/60 dark:text-purple-300">
                    Standard Product Order
                  </Badge>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                Drilled-down order lifecycle: {workOrderStats.total} elements tagged to this customer purchase order.
              </p>
            </div>

            <div className="flex items-center gap-4 w-full md:w-auto justify-between md:justify-end">
              <div className="text-right">
                <div className="text-xs font-bold text-foreground">
                  {workOrderStats.percent}% Complete
                </div>
                <div className="text-[11px] text-muted-foreground">
                  {workOrderStats.casted} Casted · {workOrderStats.dispatched} Dispatched
                </div>
              </div>
              <div className="w-28 hidden sm:block">
                <Progress value={workOrderStats.percent} className="h-2" />
              </div>
              <Button
                variant="outline"
                size="sm"
                className="h-8 gap-1 text-xs"
                onClick={() => setSelectedWorkOrder("all")}
              >
                <X className="h-3 w-3" /> All Orders
              </Button>
            </div>
          </div>
        )}

        {/* Status Filter Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3">
          {filterCards.map(card => {
            const isActive = statusFilter === card.status;
            return (
              <button
                key={card.status}
                onClick={() => setStatusFilter(card.status)}
                className={cn(
                  "border rounded-sm p-4 text-left transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md cursor-pointer",
                  isActive
                    ? "border-primary/80 bg-primary/[0.03] ring-1 ring-primary/20 shadow-sm"
                    : "border-border bg-card hover:bg-muted/10"
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold tracking-wider uppercase text-muted-foreground mono">
                    {card.label}
                  </span>
                  <span className={cn("w-2 h-2 rounded-full", card.color)} />
                </div>
                <div className={cn(
                  "mt-3 text-3xl font-extrabold tracking-tight tabular",
                  isActive ? "text-primary font-black" : "text-foreground"
                )}>
                  {card.count}
                </div>
              </button>
            );
          })}
        </div>
        
        {/* Main Elements Table */}
        <div className="border border-border rounded-sm bg-card overflow-hidden">
          <div className="flex flex-col sm:flex-row justify-between items-center p-4 border-b border-border gap-4 bg-muted/10">
            <div className="flex items-center gap-3 w-full sm:w-auto flex-wrap">
              <div className="flex items-center gap-2">
                <span className="text-[13px] font-medium text-muted-foreground whitespace-nowrap">Search Mark:</span>
                <Input 
                  className="h-8 w-full sm:w-[200px] bg-background text-xs" 
                  placeholder="Filter by Mark..." 
                  value={searchMark}
                  onChange={(e) => setSearchMark(e.target.value)}
                />
              </div>

              {selectedWorkOrder !== "all" && (
                <Badge variant="outline" className="bg-purple-500/10 text-purple-700 dark:text-purple-300 border-purple-300 font-mono text-xs">
                  WO: {selectedWorkOrder}
                </Badge>
              )}
            </div>

            {statusFilter !== "all" && (
              <Button
                variant="ghost"
                size="sm"
                className="text-xs h-8 text-muted-foreground hover:text-foreground"
                onClick={() => setStatusFilter("all")}
              >
                Filtered by <span className="font-semibold text-primary ml-1">{statusFilter}</span> (Clear)
              </Button>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/30 border-b border-border">
                <tr className="text-[10px] uppercase tracking-wider mono text-muted-foreground">
                  <th className="text-left px-4 py-2.5">Mark / Element ID</th>
                  <th className="text-left py-2.5">Work Order</th>
                  <th className="text-left py-2.5">Type</th>
                  <th className="text-left py-2.5">Floor</th>
                  <th className="text-left py-2.5">Project</th>
                  <th className="text-left px-4 py-2.5 w-[200px]">Production Status</th>
                </tr>
              </thead>
              <tbody>
                {loadingElements ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">Loading tracked elements...</td>
                  </tr>
                ) : filteredElements.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-muted-foreground">
                      No tracked elements found for the selected project and work order.
                    </td>
                  </tr>
                ) : (
                  filteredElements.map((e: any) => (
                    <tr key={e.id} className="border-b border-border/60 hover:bg-accent/5 transition-colors">
                      <td className="px-4 py-2.5 mono text-primary font-bold">{e.mark}</td>
                      <td className="py-2.5 font-mono text-xs">
                        {e.wo ? (
                          <button
                            type="button"
                            onClick={() => setSelectedWorkOrder(e.wo)}
                            className="px-2 py-0.5 rounded bg-purple-500/10 text-purple-700 dark:text-purple-300 font-bold border border-purple-300/30 hover:bg-purple-600 hover:text-white transition-all cursor-pointer"
                            title="Filter elements by this Work Order"
                          >
                            {e.wo}
                          </button>
                        ) : (
                          <span className="text-muted-foreground/40 font-sans italic text-xs">No WO</span>
                        )}
                      </td>
                      <td className="py-2.5 font-medium text-foreground">{resolveExactElementType(e)}</td>
                      <td className="mono text-xs py-2.5 text-muted-foreground">{e.floor || "-"}</td>
                      <td className="py-2.5 text-xs font-mono font-semibold text-muted-foreground">{e.project_code}</td>
                      <td className="px-4 py-2.5">
                        <StatusBadge status={e.status || "Planned"} />
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
